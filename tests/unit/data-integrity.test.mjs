import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { A, CA } from "../../src/data/assets.js";
import { PLACES, PL, QUESTS, CITY, CATS, OFFERS, FEED, BADGE_IDS } from "../../src/data/content.js";
import { BUILDING_ART } from "../../src/data/building-art.js";
import { SIEGE_RUINS, SIEGE_GENERIC_RUIN, CARDS } from "../../src/data/rules.js";
import { BUSINESSES, DEFAULT_MENU_PRODUCTS, DEFAULT_MENU_CONFIG, MENU_PLANS } from "../../src/shared/menu-catalog.js";

const ROOT = path.resolve(import.meta.dirname, "../..");

test("content references and partner catalog stay consistent from one source of truth", () => {
  assert.equal(new Set(PLACES.map((p) => p.id)).size, PLACES.length);
  for (const p of PLACES) {
    assert.ok(CATS[p.cat], `Unknown category for ${p.id}`);
    assert.ok(p.x >= 0 && p.x <= CITY.w && p.y >= 0 && p.y <= CITY.h, `Out-of-map place ${p.id}`);
    if (p.img) assert.ok(A[p.img], `Missing place art ${p.img}`);
  }
  for (const q of QUESTS) {
    for (const step of q.steps) if (step.pl) assert.ok(PL[step.pl], `Unknown quest place ${step.pl}`);
  }
  for (const id of Object.keys(OFFERS)) assert.ok(PL[id], `Unknown offer place ${id}`);
  for (const item of FEED) assert.ok(PL[item.pl] && A[item.img]);

  const bizIds = PLACES.filter((p) => p.biz).map((p) => p.id);
  assert.deepEqual(BUSINESSES.map((b) => b.id), bizIds);
  for (const b of BUSINESSES) {
    assert.ok(b.name && b.phone && b.address && b.hours);
    assert.ok(DEFAULT_MENU_CONFIG[b.id]);
    const products = DEFAULT_MENU_PRODUCTS[b.id];
    assert.ok(products.length > 0);
    assert.equal(new Set(products.map((p) => p.id)).size, products.length);
    for (const p of products) {
      assert.ok(p.title && p.sec);
      assert.ok(Number.isFinite(p.price) && p.price >= 0);
    }
  }
  assert.equal(new Set(MENU_PLANS.map((p) => p.id)).size, 3);

  const mainSource = fs.readFileSync(path.join(ROOT, "src/app/main.js"), "utf8");
  const badgeStart = mainSource.indexOf("const BADGES=[");
  const badgeBlock = mainSource.slice(badgeStart, mainSource.indexOf("\n];", badgeStart));
  const badgeIds = [...badgeBlock.matchAll(/\{id:'([^']+)'/g)].map((m) => m[1]);
  assert.deepEqual(badgeIds, BADGE_IDS);
});

test("every referenced image, building level, ruin and font exists with a valid header", () => {
  const assertWebp = (rel) => {
    const buf = fs.readFileSync(path.join(ROOT, rel));
    assert.equal(buf.subarray(0, 4).toString("ascii"), "RIFF", rel);
    assert.equal(buf.subarray(8, 12).toString("ascii"), "WEBP", rel);
  };
  for (const rel of [...Object.values(A), ...Object.values(CA)]) assertWebp(rel);
  for (const card of Object.values(CARDS)) assert.ok(CA[card.art], `Missing card art ${card.art}`);
  for (const set of Object.values(BUILDING_ART)) {
    for (let lv = 1; lv <= set.max; lv++) {
      assertWebp(`${set.path}${String(lv).padStart(2, "0")}.webp`);
    }
  }
  assertWebp(SIEGE_GENERIC_RUIN);
  for (const name of Object.values(SIEGE_RUINS)) assertWebp(`assets/combat/siege-ruins/${name}.webp`);
  for (const file of fs.readdirSync(path.join(ROOT, "assets/fonts")).filter((f) => f.endsWith(".woff2"))) {
    const buf = fs.readFileSync(path.join(ROOT, "assets/fonts", file));
    assert.equal(buf.subarray(0, 4).toString("ascii"), "wOF2");
  }
});

test("source modules never re-introduce large base64 payloads", () => {
  const visit = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) visit(full);
      else if (/\.(js|css|html)$/.test(entry.name)) {
        const text = fs.readFileSync(full, "utf8");
        const heavy = text.match(/base64,[A-Za-z0-9+/=]{4000,}/);
        assert.equal(heavy, null, `Large inline base64 payload in ${path.relative(ROOT, full)}`);
      }
    }
  };
  visit(path.join(ROOT, "src"));
});
