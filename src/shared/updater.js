/*
 * Silent, atomic, multi-tab coordinated auto-update coordinator.
 *
 * Zero UI by contract: no toast, banner, dialog, button, badge or console prompt is ever rendered.
 * - Leader-only network probing (Web Locks API with a localStorage lease fallback for Safari <15.4).
 * - Cross-tab fan-out over BroadcastChannel + `storage` events (iOS Safari fallback).
 * - Reloads ONLY after the new Service Worker has verified every shell file's SHA-256, activated,
 *   claimed this client, and acknowledged its Build ID over MessageChannel.
 * - Per-tab safety gates: active combat/chop, onboarding, open dialogs with unsaved/dirty fields,
 *   file selections, focused text editing, and a 1.4s quiet window after the last user gesture.
 * - Session-scoped reload loop guard: at most one reload attempt per target Build ID per 3 minutes.
 * - No-Service-Worker fallback (e.g. Firefox Private Browsing): verifies fresh HTML carries the new
 *   Build ID with `cache: 'reload'` before applying the exact same safety gates.
 */

const BUS_NAME = "isfahan-update-v1";
const BUS_KEY = "isfahan.update.bus";
const LEASE_KEY = "isfahan.update.lease";
const GUARD_KEY = "isfahan.update.reloadGuard";
const RESUME_EVENT = "isfahan:before-silent-reload";
const PROBE_INTERVAL_MS = 60_000;
const VISIBILITY_MIN_GAP_MS = 20_000;
const GESTURE_QUIET_MS = 1_400;
const RELOAD_BLOCK_MS = 180_000;
const LEASE_TTL_MS = 20_000;

const guards = new Map();
const dirtyFields = new Set();

export function registerUpdateGuard(name, isBusy) {
  guards.set(name, isBusy);
  return () => guards.delete(name);
}

export function markFieldClean(el) {
  if (el) dirtyFields.delete(el);
}

export function markAllFieldsClean() {
  dirtyFields.clear();
}

function isTextField(el) {
  if (!el || el.disabled || el.readOnly) return false;
  if (el.isContentEditable) return true;
  const tag = el.tagName;
  if (tag === "TEXTAREA") return true;
  if (tag !== "INPUT") return false;
  return !["checkbox", "radio", "button", "submit", "reset", "hidden", "file", "range", "color"].includes(el.type);
}

function isTransientFilter(el) {
  return !!(el && el.closest && el.closest('[data-transient-input], .search, .map-filters, .filters'));
}

function activeReason() {
  for (const [name, fn] of guards) {
    try {
      if (fn()) return name;
    } catch (_) {
      return `guard-error:${name}`;
    }
  }
  for (const el of dirtyFields) if (!el.isConnected) dirtyFields.delete(el);
  for (const el of dirtyFields) {
    if (!el.closest("[hidden], .hidden") && !isTransientFilter(el)) return "dirty-field";
  }
  const files = document.querySelector('input[type="file"]');
  if (files && files.files && files.files.length > 0) return "file-selected";
  const ae = document.activeElement;
  if (ae && isTextField(ae) && String(ae.value || ae.textContent || "").length > 0 && ae.getAttribute("aria-hidden") !== "true") {
    // Hidden shell search fields that remain focused after tab switches must not block updates forever.
    if (ae.offsetParent !== null) return "editing";
  }
  return null;
}

function readJson(storage, key) {
  try {
    const raw = storage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch (_) {
    return null;
  }
}

function writeJson(storage, key, value) {
  try {
    if (value === null) storage.removeItem(key);
    else storage.setItem(key, JSON.stringify(value));
  } catch (_) {}
}

export function initAutoUpdate({ page = "app" } = {}) {
  if (typeof window === "undefined" || !/^https?:$/.test(location.protocol)) return null;
  const currentBuild = document.querySelector('meta[name="build-id"]')?.getAttribute("content") || "dev";
  if (!currentBuild || currentBuild === "dev" || currentBuild.includes("__BUILD_ID__")) return null;

  const tabId = `${Math.random().toString(36).slice(2, 10)}-${Date.now().toString(36)}`;
  const state = {
    page,
    currentBuild,
    latestBuild: currentBuild,
    controllerBuild: null,
    pendingTarget: null,
    swMode: "registering",
    lastProbeAt: 0,
    probeCount: 0,
    reloadScheduledFor: null,
    reloadAttempts: 0,
    lastHoldReason: null,
    loopGuardBlocked: false,
  };
  let lastGestureAt = 0;
  let stopped = false;
  let registration = null;
  let bc = null;
  let leaseTimer = null;
  let reloadTimer = null;
  let probeInFlight = false;

  // Clear a successful reload guard once the new HTML is actually running.
  const bootGuard = readJson(sessionStorage, GUARD_KEY);
  if (bootGuard) {
    state.reloadAttempts = bootGuard.count || 0;
    if (bootGuard.target === currentBuild) writeJson(sessionStorage, GUARD_KEY, null);
    else if (Date.now() - (bootGuard.at || 0) < RELOAD_BLOCK_MS) state.loopGuardBlocked = true;
  }

  const postBus = (msg) => {
    const packet = { ...msg, from: tabId, sentAt: Date.now() };
    try { bc?.postMessage(packet); } catch (_) {}
    // `storage` events reach other tabs even when BroadcastChannel is unavailable (Safari <=15.3).
    if (!bc) writeJson(localStorage, BUS_KEY, packet);
  };

  function queryWorkerBuild(worker, timeoutMs = 1500) {
    if (!worker) return Promise.resolve(null);
    return new Promise((resolve) => {
      let settled = false;
      const finish = (val) => { if (!settled) { settled = true; clearTimeout(timer); resolve(val); } };
      const timer = setTimeout(() => finish(null), timeoutMs);
      try {
        const ch = new MessageChannel();
        ch.port1.onmessage = (e) => finish(e.data?.buildId || null);
        worker.postMessage({ type: "GET_BUILD" }, [ch.port2]);
      } catch (_) {
        finish(null);
      }
    });
  }

  function canReloadNow() {
    const reason = activeReason();
    state.lastHoldReason = reason;
    if (reason) return false;
    if (Date.now() - lastGestureAt < GESTURE_QUIET_MS) return false;
    return true;
  }

  function performReload(target) {
    const g = readJson(sessionStorage, GUARD_KEY);
    if (g && g.target === target && g.count >= 1 && Date.now() - g.at < RELOAD_BLOCK_MS) {
      state.loopGuardBlocked = true;
      state.reloadScheduledFor = null;
      return false;
    }
    const count = g && g.target === target ? (g.count || 0) + 1 : 1;
    state.reloadAttempts = count;
    writeJson(sessionStorage, GUARD_KEY, { target, from: currentBuild, count, at: Date.now() });
    try { window.dispatchEvent(new CustomEvent(RESUME_EVENT, { detail: { target } })); } catch (_) {}
    state.reloadScheduledFor = target;
    location.reload();
    return true;
  }

  function trySafeReload() {
    if (stopped || state.reloadScheduledFor || !state.pendingTarget || state.pendingTarget === currentBuild) return;
    if (!canReloadNow()) return;
    const target = state.pendingTarget;
    // Yield to any in-flight click handler before navigating away.
    clearTimeout(reloadTimer);
    reloadTimer = setTimeout(() => {
      if (!canReloadNow() || state.pendingTarget !== target) return;
      performReload(target);
    }, 120);
  }

  function armTarget(buildId) {
    if (!buildId || buildId === currentBuild) return;
    state.pendingTarget = buildId;
    trySafeReload();
  }

  async function verifyAndArm(buildId) {
    if (!buildId || buildId === currentBuild) return;
    if (state.swMode === "unavailable") {
      // No SW: confirm the network actually serves the new HTML so location.reload() cannot loop on a cached page.
      try {
        const res = await fetch("index.html", { cache: "reload", credentials: "same-origin" });
        if (!res.ok) return;
        const html = await res.text();
        if (html.includes(`name="build-id" content="${buildId}"`)) armTarget(buildId);
      } catch (_) {}
      return;
    }
    const ctrlBuild = await queryWorkerBuild(navigator.serviceWorker?.controller);
    state.controllerBuild = ctrlBuild;
    if (ctrlBuild === buildId) armTarget(buildId);
  }

  function onBusMessage(packet) {
    if (!packet || packet.from === tabId || typeof packet.type !== "string") return;
    if (packet.type === "observed" && typeof packet.buildId === "string") {
      if (packet.buildId !== currentBuild && registration?.waiting) requestSkipWaiting();
      state.latestBuild = packet.buildId;
    } else if (packet.type === "activated" && typeof packet.buildId === "string") {
      verifyAndArm(packet.buildId);
    }
  }

  try {
    if (typeof BroadcastChannel !== "undefined") {
      bc = new BroadcastChannel(BUS_NAME);
      bc.onmessage = (e) => onBusMessage(e.data);
    }
  } catch (_) { bc = null; }
  window.addEventListener("storage", (e) => {
    if (e.key === BUS_KEY && e.newValue) {
      try { onBusMessage(JSON.parse(e.newValue)); } catch (_) {}
    }
  });

  function requestSkipWaiting() {
    try { registration?.waiting?.postMessage({ type: "SKIP_WAITING" }); } catch (_) {}
  }

  function watchInstalling(worker) {
    if (!worker) return;
    worker.addEventListener("statechange", () => {
      if (worker.state === "installed" && navigator.serviceWorker?.controller) requestSkipWaiting();
      if (worker.state === "redundant" && !stopped) {
        // Failed checksum/network install leaves the old healthy worker active; retry on next probe cycle.
        state.lastHoldReason = "install-failed";
      }
    });
  }

  async function leaderWork() {
    if (stopped || probeInFlight || !navigator.onLine) return;
    probeInFlight = true;
    state.probeCount += 1;
    state.lastProbeAt = Date.now();
    try {
      let remoteBuild = null;
      try {
        const res = await fetch(`version.json?_=${Date.now()}`, { cache: "no-store", credentials: "same-origin" });
        if (res.ok) {
          const doc = await res.json();
          if (doc && typeof doc.buildId === "string") remoteBuild = doc.buildId;
        }
      } catch (_) {}
      if (remoteBuild) {
        state.latestBuild = remoteBuild;
        postBus({ type: "observed", buildId: remoteBuild });
      }
      if (registration) {
        try { await registration.update(); } catch (_) {}
        if (registration.installing) watchInstalling(registration.installing);
        if (registration.waiting && remoteBuild && remoteBuild !== currentBuild) requestSkipWaiting();
      } else if (remoteBuild && remoteBuild !== currentBuild) {
        verifyAndArm(remoteBuild);
      }
      // If our controller already matches the latest build but our HTML is older (e.g. BFCache/tab opened
      // mid-deploy before claiming), arm immediately once verified.
      if (remoteBuild && remoteBuild !== currentBuild && state.swMode === "active") {
        await verifyAndArm(remoteBuild);
      }
      if (state.loopGuardBlocked) {
        const g = readJson(sessionStorage, GUARD_KEY);
        if (!g || g.target !== state.latestBuild || Date.now() - g.at >= RELOAD_BLOCK_MS) {
          state.loopGuardBlocked = false;
          if (state.pendingTarget) trySafeReload();
        }
      }
    } finally {
      probeInFlight = false;
    }
  }

  function renewLease() {
    const cur = readJson(localStorage, LEASE_KEY);
    if (!cur || cur.id !== tabId) { clearInterval(leaseTimer); leaseTimer = null; return; }
    writeJson(localStorage, LEASE_KEY, { id: tabId, exp: Date.now() + LEASE_TTL_MS });
  }

  async function runAsLeader() {
    if (!navigator.locks) {
      // Lease fallback with randomized contention window.
      await new Promise((r) => setTimeout(r, Math.floor(Math.random() * 35)));
      const cur = readJson(localStorage, LEASE_KEY);
      if (cur && cur.exp > Date.now() && cur.id !== tabId) return;
      writeJson(localStorage, LEASE_KEY, { id: tabId, exp: Date.now() + LEASE_TTL_MS });
      const check = readJson(localStorage, LEASE_KEY);
      if (!check || check.id !== tabId) return;
      leaseTimer = setInterval(renewLease, 5000);
      try { await leaderWork(); } finally {
        clearInterval(leaseTimer);
        leaseTimer = null;
        const own = readJson(localStorage, LEASE_KEY);
        if (own && own.id === tabId) writeJson(localStorage, LEASE_KEY, null);
      }
      return;
    }
    try {
      await navigator.locks.request("isfahan-update-leader", { ifAvailable: true, mode: "exclusive" }, async (lock) => {
        if (!lock) return;
        const keepAlive = setInterval(() => {}, 5000);
        try { await leaderWork(); } finally { clearInterval(keepAlive); }
      });
    } catch (_) {
      await leaderWork();
    }
  }

  function requestProbe({ force = false } = {}) {
    if (stopped) return;
    if (!force && Date.now() - state.lastProbeAt < VISIBILITY_MIN_GAP_MS) return;
    runAsLeader();
  }

  // User activity & safety re-evaluation hooks (passive; zero UI).
  const noteGesture = () => { lastGestureAt = Date.now(); };
  window.addEventListener("pointerdown", noteGesture, { passive: true, capture: true });
  window.addEventListener("keydown", noteGesture, { capture: true });
  window.addEventListener("touchstart", noteGesture, { passive: true, capture: true });

  document.addEventListener("input", (e) => {
    const el = e.target;
    if (isTextField(el) && !isTransientFilter(el)) dirtyFields.add(el);
    if (state.pendingTarget) trySafeReload();
  }, true);
  document.addEventListener("click", (e) => {
    const t = e.target.closest?.("#saveStoreInfoBtn, [data-save-form]");
    if (t) setTimeout(() => {
      const scope = t.closest("section, form, .card") || document;
      scope.querySelectorAll("input, textarea").forEach(markFieldClean);
    }, 50);
  }, true);

  const reevaluate = () => { if (state.pendingTarget) trySafeReload(); };
  window.addEventListener("pointerup", () => setTimeout(reevaluate, 50), { passive: true });
  window.addEventListener("keyup", () => setTimeout(reevaluate, 50));
  document.addEventListener("change", () => setTimeout(reevaluate, 50), true);

  window.addEventListener("online", () => requestProbe({ force: true }));
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) {
      requestProbe();
      setTimeout(reevaluate, 100);
    }
  });
  window.addEventListener("pageshow", (e) => {
    // BFCache restore (common on iOS Safari & Android back/forward): revalidate immediately.
    requestProbe({ force: !!e.persisted });
    setTimeout(reevaluate, 150);
  });

  const periodic = setInterval(() => {
    if (!document.hidden) requestProbe({ force: true });
  }, PROBE_INTERVAL_MS);

  // Read-only diagnostics for automated verification (never rendered in UI).
  Object.defineProperty(window, "__isfahanUpdate", {
    configurable: true,
    value: Object.freeze({
      snapshot: () => ({ ...state, guards: [...guards.keys()], dirtyCount: dirtyFields.size }),
    }),
  });

  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.addEventListener("controllerchange", async () => {
      const ctrlBuild = await queryWorkerBuild(navigator.serviceWorker.controller);
      state.controllerBuild = ctrlBuild;
      if (ctrlBuild) {
        state.swMode = "active";
        if (ctrlBuild !== currentBuild) {
          postBus({ type: "activated", buildId: ctrlBuild });
          armTarget(ctrlBuild);
        }
      }
    });
    navigator.serviceWorker.register("sw.js", { scope: "./", updateViaCache: "none" }).then((reg) => {
      registration = reg;
      state.swMode = navigator.serviceWorker.controller ? "active" : "installing";
      if (reg.installing) watchInstalling(reg.installing);
      if (reg.waiting) {
        queryWorkerBuild(reg.waiting).then((wb) => { if (wb && wb !== currentBuild) requestSkipWaiting(); });
      }
      reg.addEventListener("updatefound", () => watchInstalling(reg.installing));
      queryWorkerBuild(navigator.serviceWorker.controller).then((cb) => {
        state.controllerBuild = cb;
        // First-ever install: check shortly after idle so LCP image fetches never compete with precache.
        const start = () => requestProbe({ force: true });
        if (window.requestIdleCallback) window.requestIdleCallback(start, { timeout: 3000 });
        else setTimeout(start, 1800);
      });
    }).catch(() => {
      // Private browsing / storage-disabled contexts: still update silently via verified HTML reload.
      state.swMode = "unavailable";
      setTimeout(() => requestProbe({ force: true }), 2500);
    });
  } else {
    state.swMode = "unavailable";
    setTimeout(() => requestProbe({ force: true }), 2500);
  }

  const safetyPoll = setInterval(() => { if (state.pendingTarget) trySafeReload(); }, 1000);

  return () => {
    stopped = true;
    clearInterval(periodic);
    clearInterval(safetyPoll);
    clearTimeout(reloadTimer);
    if (leaseTimer) clearInterval(leaseTimer);
    try { bc?.close(); } catch (_) {}
  };
}
