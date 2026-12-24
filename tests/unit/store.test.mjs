import test from "node:test";
import assert from "node:assert/strict";
import { fresh, normalize, configureStore, save, load, setState, S, KEY } from "../../src/state/store.js";
import { DEFAULT_MENU_CONFIG } from "../../src/shared/menu-catalog.js";
import { START_CARDS } from "../../src/data/rules.js";

function memoryStorage(initial = {}, { failWrites = false } = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => {
      if (failWrites) throw new Error("QuotaExceededError");
      map.set(k, String(v));
    },
    removeItem: (k) => map.delete(k),
    clear: () => map.clear(),
    key: (i) => [...map.keys()][i] ?? null,
    get length() { return map.size; },
    dump: () => Object.fromEntries(map),
  };
}

test("fresh() creates a complete v10 profile without sharing nested defaults", () => {
  const a = fresh();
  const b = fresh();
  assert.equal(a.v, 10);
  assert.equal(a.coins, 500);
  assert.equal(a.gems, 30);
  assert.deepEqual(a.deck, START_CARDS);
  assert.equal(a.chests.length, 4);
  a.menuProducts.cafe1[0].price = 1;
  a.menuConfig.food1.acc = "#000000";
  assert.notEqual(b.menuProducts.cafe1[0].price, 1);
  assert.equal(b.menuConfig.food1.acc, DEFAULT_MENU_CONFIG.food1.acc);
});

test("normalize() repairs malformed saves and keeps store-specific menu defaults", () => {
  const normalized = normalize({
    v: 9,
    coins: -500,
    xp: Number.NaN,
    trophies: 1e12,
    name: "x".repeat(80),
    deck: ["guard", "guard"],
    base: { lv: { th: 99, vault: -3 } },
    badges: ["first", "not-a-badge"],
    posts: [
      { pl: "sio", t: "تجربه", st: "ok", img: "javascript:alert(1)" },
      { pl: "missing", t: "bad", st: "ok" },
    ],
    menuProducts: { cafe1: "broken" },
    menuConfig: { cafe1: { tpl: "dark", acc: "#123456" } },
  });
  assert.equal(normalized.v, 10);
  assert.equal(normalized.coins, 0);
  assert.equal(normalized.xp, 0);
  assert.equal(normalized.trophies, 1e7);
  assert.equal(normalized.name.length, 20);
  assert.deepEqual(normalized.deck, START_CARDS);
  assert.equal(normalized.base.lv.th, 8);
  assert.equal(normalized.base.lv.vault, 1);
  assert.deepEqual(normalized.badges, ["first"]);
  assert.equal(normalized.posts.length, 1);
  assert.equal(normalized.posts[0].img, null);
  assert.ok(Array.isArray(normalized.menuProducts.cafe1));
  assert.deepEqual(normalized.menuConfig.cafe1, { tpl: "dark", acc: "#123456" });
  // Regression: old normalize() overwrote missing food1/cafe2 defaults with modern/#0e9c93.
  assert.deepEqual(normalized.menuConfig.food1, DEFAULT_MENU_CONFIG.food1);
  assert.deepEqual(normalized.menuConfig.cafe2, DEFAULT_MENU_CONFIG.cafe2);
});

test("load() survives corrupted JSON and save() reports quota errors without crashing", (t) => {
  const originalStorage = globalThis.localStorage;
  t.after(() => {
    if (originalStorage === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = originalStorage;
    configureStore({ onSaveError: null });
  });

  globalThis.localStorage = memoryStorage({ [KEY]: "{broken json" });
  load();
  assert.equal(S.v, 10);
  assert.equal(S.coins, 500);

  let warning = "";
  configureStore({ onSaveError: (msg) => { warning = msg; } });
  globalThis.localStorage = memoryStorage({}, { failWrites: true });
  assert.doesNotThrow(() => save());
  assert.match(warning, /ذخیره‌سازی/);

  globalThis.localStorage = memoryStorage();
  setState({ v: 10, coins: 777, onboarded: true });
  save();
  assert.equal(JSON.parse(globalThis.localStorage.getItem(KEY)).coins, 777);
});

test("notification center survives old saves and repairs malformed entries", () => {
  assert.deepEqual(fresh().notifs, []);
  // Older saves predate the notification center: they must not crash on normalize.
  const legacy = normalize({ v: 10, coins: 10 });
  assert.deepEqual(legacy.notifs, []);
  const normalized = normalize({
    v: 10,
    notifs: [
      { t: "پاداش روزانه رسید", k: "ok", at: 1_700_000_000_000, read: true },
      { t: "   ", k: "ok", at: 1 },
      null,
      { t: "هشدار", k: "nope", at: 1_700_000_000_500 },
      { t: "بدون زمان", k: "warn" },
      ...Array.from({ length: 60 }, (_, i) => ({ t: `اعلان ${i}`, k: "info", at: 1_700_000_000_000 + i })),
    ],
  });
  assert.equal(normalized.notifs.length, 40, "history is capped at 40 entries");
  assert.equal(normalized.notifs[0].t, "پاداش روزانه رسید", "history keeps stored (newest-first) order");
  assert.ok(normalized.notifs.some((n) => n.t === "اعلان 0"), "overflow is trimmed from the tail only");
  assert.ok(!normalized.notifs.some((n) => n.t === "اعلان 59"), "the oldest entries beyond the cap are dropped");
  assert.equal(normalized.notifs.find((n) => n.t === "هشدار").k, "info", "unknown kinds fall back to info");
  assert.equal(normalized.notifs.find((n) => n.t === "هشدار").read, false);
  assert.ok(normalized.notifs.every((n) => typeof n.t === "string" && n.t.trim() && Number.isFinite(n.at)));
  // Round-trip: the sanitised history is what actually lands in storage.
  assert.doesNotThrow(() => setState({ ...normalized, notifs: normalized.notifs.slice(0, 5) }));
  assert.equal(S.notifs.length, 5);
});
