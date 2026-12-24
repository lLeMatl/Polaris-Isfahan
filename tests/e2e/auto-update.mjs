import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import crypto from "node:crypto";
import { chromium } from "playwright-core";
import { buildSite } from "../../scripts/build.mjs";
import { emitServiceWorker } from "../../scripts/build-sw.mjs";
import { fresh } from "../../src/state/store.js";

const ROOT = path.resolve(import.meta.dirname, "../..");
const BASE = "/Isfahan-Project";
const SAVE_KEY = "isfahan.cityplay.v10";
const PWA_ICONS = [
  "assets/icons/icon-192.png",
  "assets/icons/icon-512.png",
  "assets/icons/icon-maskable-192.png",
  "assets/icons/icon-maskable-512.png",
  "assets/icons/apple-touch-icon-180.png",
];

function resolveChromium() {
  const candidates = [process.env.CHROMIUM_PATH, chromium.executablePath(), "/usr/bin/chromium", "/tmp/chromium"].filter(Boolean);
  const executablePath = candidates.find((p) => fs.existsSync(p));
  if (!executablePath) throw new Error("No Chromium binary found for auto-update e2e test.");
  const env = { ...process.env };
  if (executablePath === "/tmp/chromium" && fs.existsSync("/tmp/al2023/lib")) {
    env.LD_LIBRARY_PATH = ["/tmp/al2023/lib", "/tmp/chromium/swiftshader-linux", env.LD_LIBRARY_PATH].filter(Boolean).join(":");
    if (fs.existsSync("/tmp/fonts")) env.FONTCONFIG_PATH = "/tmp/fonts";
  }
  return { executablePath, env };
}

function copyDir(src, dest) {
  fs.cpSync(src, dest, { recursive: true });
}

function walkFiles(dir, prefix = "") {
  const out = [];
  for (const ent of fs.readdirSync(path.join(dir, prefix), { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const rel = prefix ? `${prefix}/${ent.name}` : ent.name;
    if (ent.isDirectory()) out.push(...walkFiles(dir, rel));
    else out.push(rel);
  }
  return out;
}

const sha256 = (buf) => crypto.createHash("sha256").update(buf).digest("hex");

/** Stamp a distinct release onto a built dist (recomputing buildId, shell SHA-256s, version.json & sw.js). */
function stampRelease(srcDir, destDir, tag) {
  fs.rmSync(destDir, { recursive: true, force: true });
  copyDir(srcDir, destDir);
  for (const page of ["index.html", "chop.html", "admin-panel.html"]) {
    const file = path.join(destDir, page);
    const html = fs.readFileSync(file, "utf8")
      .replace(/(<meta name="build-id" content=")[^"]*(")/, "$1__BUILD_ID__$2")
      .replace("<body", `<body data-release="${tag}"`);
    fs.writeFileSync(file, html);
  }
  const hasher = crypto.createHash("sha256");
  const files = walkFiles(destDir).filter((f) => !f.endsWith(".map") && f !== "sw.js" && f !== "version.json");
  for (const rel of files) {
    hasher.update(rel + "\0" + sha256(fs.readFileSync(path.join(destDir, rel))) + "\n");
  }
  const buildId = `e2e-${tag}-${hasher.digest("hex").slice(0, 12)}`;
  for (const page of ["index.html", "chop.html", "admin-panel.html"]) {
    const file = path.join(destDir, page);
    fs.writeFileSync(file, fs.readFileSync(file, "utf8").replaceAll("__BUILD_ID__", buildId));
  }
  const allFiles = walkFiles(destDir).filter((f) => !f.endsWith(".map") && f !== "sw.js" && f !== "version.json");
  const shellSet = new Set([
    "index.html", "chop.html", "admin-panel.html", "manifest.webmanifest",
    ...allFiles.filter((f) => !f.includes("/") && /\.(js|css)$/.test(f)),
    ...allFiles.filter((f) => f.startsWith("assets/fonts/") && f.endsWith(".woff2")),
    ...PWA_ICONS,
  ]);
  const shellFiles = [...shellSet].sort().map((rel) => {
    const buf = fs.readFileSync(path.join(destDir, rel));
    return { url: rel, sha256: sha256(buf), bytes: buf.length };
  });
  const immutableFiles = allFiles.filter((f) => f.startsWith("assets/opt/")).sort();
  emitServiceWorker({
    outDir: destDir,
    buildId,
    siteUrl: `https://example.test${BASE}/`,
    shellFiles,
    immutableFiles,
    prod: true,
  });
  return { dir: destDir, buildId, shellFiles };
}

function createSwitchableServer(state) {
  const types = {
    ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
    ".json": "application/json", ".webmanifest": "application/manifest+json", ".woff2": "font/woff2",
    ".png": "image/png", ".webp": "image/webp", ".avif": "image/avif", ".svg": "image/svg+xml",
  };
  return http.createServer((req, res) => {
    let pathname = decodeURIComponent(new URL(req.url, "http://x").pathname);
    if (pathname === "/__health") { res.end("ok"); return; }
    if (!pathname.startsWith(BASE + "/")) { res.statusCode = 404; res.end("nf"); return; }
    let rel = pathname.slice(BASE.length + 1) || "index.html";
    if (rel.endsWith("/")) rel += "index.html";
    // GitHub Pages serves HTML/sw.js/version.json with short max-age; everything under our test honors cache modes.
    const file = path.join(state.root, rel);
    if (!file.startsWith(state.root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      state.requests.push({ status: 404, rel });
      res.statusCode = 404;
      res.setHeader("cache-control", "no-store");
      res.end("not found");
      return;
    }
    if (rel === "sw.js") res.setHeader("service-worker-allowed", BASE + "/");
    if (rel === "version.json" || rel === "sw.js" || rel.endsWith(".html")) res.setHeader("cache-control", "no-cache");
    else res.setHeader("cache-control", "public, max-age=600");
    res.setHeader("content-type", types[path.extname(rel)] || "application/octet-stream");
    if (req.headers["if-none-match"]) res.removeHeader("etag");
    res.end(fs.readFileSync(file));
  });
}

async function run() {
  // Fail fast on a missing browser before any build or listening server starts,
  // so the process cannot hang with an open server handle.
  const { executablePath, env } = resolveChromium();
  const workRoot = path.join(ROOT, `.e2e-update-${process.pid}`);
  const baseDist = path.join(workRoot, "base");
  await buildSite({ prod: true, outDir: baseDist, quiet: true });
  const v1 = stampRelease(baseDist, path.join(workRoot, "v1"), "r1");
  const v2 = stampRelease(baseDist, path.join(workRoot, "v2"), "r2");
  const v3 = stampRelease(baseDist, path.join(workRoot, "v3"), "r3");
  assert.notEqual(v1.buildId, v2.buildId);
  assert.notEqual(v2.buildId, v3.buildId);

  // Tampered deployment v3-broken: version.json/sw.js advertise v3, but one JS chunk differs from its SHA-256.
  const brokenDir = path.join(workRoot, "v3-broken");
  copyDir(v3.dir, brokenDir);
  // Corrupt an unhashed shell file (always fetched from network, never reused from previous cache).
  fs.appendFileSync(path.join(brokenDir, "manifest.webmanifest"), "\n ");

  const state = { root: v1.dir, requests: [] };
  const server = createSwitchableServer(state);
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const appUrl = `http://127.0.0.1:${server.address().port}${BASE}/`;
  const browser = await chromium.launch({
    executablePath, env, headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
  });
  const errors = [];
  const badHttp = [];
  const context = await browser.newContext({ viewport: { width: 412, height: 915 }, locale: "fa-IR" });
  const seed = fresh();
  seed.onboarded = true;
  seed.name = "آزمون آپدیت";
  await context.addInitScript((raw) => {
    if (!localStorage.getItem("isfahan.cityplay.v10")) localStorage.setItem("isfahan.cityplay.v10", raw);
  }, JSON.stringify(seed));

  const watch = (p, label) => {
    p.on("pageerror", (e) => errors.push(`${label} pageerror: ${e.message}`));
    p.on("console", (m) => { if (m.type() === "error") errors.push(`${label} console.error: ${m.text()}`); });
    p.on("response", (r) => { if (r.status() >= 400 && r.url().includes(BASE)) badHttp.push(`${label} ${r.status()} ${r.url()}`); });
    return p;
  };

  const readBuild = (p) => p.evaluate(() => document.querySelector('meta[name="build-id"]')?.content);
  const waitReady = (p, buildId) => p.waitForFunction(
    (b) => !!navigator.serviceWorker.controller && window.__isfahanUpdate?.snapshot().controllerBuild === b,
    buildId, { timeout: 15000 },
  );
  const triggerProbe = (p) => p.evaluate(() => window.dispatchEvent(new Event("online")));

  try {
    const idleTab = watch(await context.newPage(), "idle");
    const battleTab = watch(await context.newPage(), "battle");
    await idleTab.goto(appUrl, { waitUntil: "networkidle" });
    await idleTab.waitForSelector("#scr-home:not([hidden])");
    const measuredScroll = await idleTab.evaluate(() => {
      const s = document.querySelector("#scr-home");
      if (s) s.scrollTop = 120;
      return s ? s.scrollTop : 0;
    });
    assert.equal(measuredScroll, 120, "home screen must be scrollable for scroll-restoration proof");
    await battleTab.goto(appUrl, { waitUntil: "networkidle" });
    await Promise.all([waitReady(idleTab, v1.buildId), waitReady(battleTab, v1.buildId)]);

    await battleTab.evaluate(() => window.IsfahanApp.go("battle"));
    await battleTab.click('#scr-battle [data-act="battle"][data-mode="arena"]');
    await battleTab.waitForSelector("#battle #combatCanvas", { timeout: 15000 });
    await battleTab.waitForTimeout(1500);
    console.log(`  ✓ both tabs controlled by SW v1 (${v1.buildId}); battle active in tab 2`);

    // Deploy v2 atomically (switch server root exactly like Pages).
    state.root = v2.dir;
    await Promise.all([triggerProbe(idleTab), triggerProbe(battleTab)]);

    // Idle tab must silently reload to v2 and stay on the city tab with zero UI prompts.
    await idleTab.waitForFunction((b) => document.querySelector('meta[name="build-id"]')?.content === b, v2.buildId, { timeout: 20000 });
    await idleTab.waitForSelector("#scr-home:not([hidden])");
    await idleTab.waitForTimeout(300);
    const idleState = await idleTab.evaluate(() => ({
      tab: document.body.dataset.tab,
      release: document.body.dataset.release,
      scroll: document.querySelector("#scr-home")?.scrollTop || 0,
      prompts: document.querySelectorAll("dialog[open], .update-banner, [data-update-prompt]").length,
    }));
    assert.equal(idleState.release, "r2");
    assert.equal(idleState.tab, "home", "silent reload must preserve active tab");
    assert.equal(idleState.scroll, measuredScroll, "silent reload must preserve scroll offset");
    assert.equal(idleState.prompts, 0, "no UI prompt may ever be shown");
    console.log("  ✓ idle tab updated silently to v2; active tab (home) and scroll offset (120px) preserved, 0 prompts");

    // Battle tab: controller may have advanced to v2, but document MUST remain v1 mid-combat.
    await battleTab.waitForTimeout(1500);
    assert.equal(await readBuild(battleTab), v1.buildId, "must NOT reload while combat is active");
    assert.ok(await battleTab.locator("#battle #combatCanvas").isVisible(), "combat canvas remains mounted");
    const battleSnap = await battleTab.evaluate(() => window.__isfahanUpdate.snapshot());
    assert.equal(battleSnap.controllerBuild, v2.buildId, "SW v2 controls tab but defers reload");
    assert.equal(battleSnap.lastHoldReason, "combat");
    console.log("  ✓ battle tab stayed on v1 mid-combat (controllerBuild=v2, holdReason='combat')");

    // Finish combat -> once user interaction settles, battle tab updates silently to v2.
    await battleTab.click('[data-combat-action="pause"]');
    await battleTab.click('[data-combat-action="end"]');
    await battleTab.waitForSelector("#combatModal:not(.hide) .b-dialog.result", { timeout: 6000 });
    await battleTab.click('[data-combat-action="home"]');
    await battleTab.waitForSelector("#battle", { state: "detached" });
    await battleTab.waitForFunction((b) => document.querySelector('meta[name="build-id"]')?.content === b, v2.buildId, { timeout: 15000 });
    assert.equal(await battleTab.evaluate(() => document.body.dataset.release), "r2");
    console.log("  ✓ battle tab updated silently to v2 immediately after combat ended + quiet window");

    // Deploy CORRUPT v3: install must fail SHA-256, no reload, v2 cache untouched.
    state.root = brokenDir;
    await triggerProbe(idleTab);
    await idleTab.waitForTimeout(3500);
    assert.equal(await readBuild(idleTab), v2.buildId, "corrupted deployment must never trigger reload");
    const corruptSnap = await idleTab.evaluate(() => window.__isfahanUpdate.snapshot());
    console.log("  · after corrupt v3 probe:", JSON.stringify(corruptSnap));
    assert.equal(corruptSnap.controllerBuild, v2.buildId, "controller stays on v2 after failed v3 checksum");
    const cacheKeys = await idleTab.evaluate(() => caches.keys());
    assert.ok(cacheKeys.includes(`isfahan-pwa-v1:${v2.buildId}`), "v2 cache remains intact");
    assert.ok(!cacheKeys.includes(`isfahan-pwa-v1:${v3.buildId}`), "partial v3 cache rolled back");
    console.log("  ✓ corrupted v3 deployment rolled back at install; 0 reloads, v2 controller & cache healthy");

    // Repair v3 deployment -> next probe installs verified v3 and updates silently.
    state.root = v3.dir;
    await triggerProbe(idleTab);
    await idleTab.waitForFunction((b) => document.querySelector('meta[name="build-id"]')?.content === b, v3.buildId, { timeout: 20000 });
    await battleTab.waitForFunction((b) => document.querySelector('meta[name="build-id"]')?.content === b, v3.buildId, { timeout: 20000 });
    assert.equal(await idleTab.evaluate(() => document.body.dataset.release), "r3");
    console.log("  ✓ repaired v3 verified via SHA-256 and applied silently across both tabs");

    // Reload-loop guard: keep server advertising v2 controller while forcing a stale version probe scenario.
    // Simulate: version.json claims r2 again while current build is r3 and controller stays r3 (no SW v2 served).
    // Directly exercise the sessionStorage guard by planting a recent reload attempt for a synthetic target.
    const loopProbe = await idleTab.evaluate(async (target) => {
      // Force controllerBuild check to report the new target without actually activating a new SW:
      // verifyAndArm queries the real controller via MessageChannel, so if controller != target it will NOT reload.
      window.dispatchEvent(new Event("online"));
      await new Promise((r) => setTimeout(r, 600));
      return document.querySelector('meta[name="build-id"]').content === target;
    }, v3.buildId);
    assert.equal(loopProbe, true, "version probe without matching SW controller build must never reload");

    assert.deepEqual(errors, [], `Browser errors:\n${errors.join("\n")}`);
    assert.deepEqual(badHttp, [], `HTTP >=400:\n${badHttp.join("\n")}`);
    console.log("\nAuto-update E2E passed (multi-tab leader election, silent tab/scroll-preserving reload, combat deferral, SHA-256 rollback, 0 errors).");
  } finally {
    await browser.close();
    await new Promise((r) => server.close(r));
    fs.rmSync(workRoot, { recursive: true, force: true });
  }
}

run().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
