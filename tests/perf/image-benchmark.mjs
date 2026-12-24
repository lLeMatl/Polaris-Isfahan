/*
 * Cold-cache throttled mobile image benchmark (CDP wire-byte accurate).
 *
 * Usage:
 *   CHROMIUM_PATH=/path/to/chrome LD_LIBRARY_PATH=... node tests/perf/image-benchmark.mjs <distDir> <outJson> [seedJson]
 *
 * Emulates a mid-range mobile device: 412x915 @ DPR 2, 1.6 Mbps down / 750 Kbps up,
 * 150 ms RTT, 4x CPU throttling, HTTP cache disabled, Service Workers blocked (pure network cost).
 * Attributes every request to the step in which it STARTED (via CDP requestWillBeSent) and measures
 * actual wire bytes via Network.loadingFinished.encodedDataLength, plus LCP, CLS and image decode time.
 */
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import zlib from "node:zlib";
import crypto from "node:crypto";
import { chromium } from "playwright-core";
import { fresh } from "../../src/state/store.js";

const root = path.resolve(process.argv[2] || "dist");
const outFile = process.argv[3] || "/tmp/isfahan-perf/after-cdp.json";
const PORT = Number(process.env.BENCH_PORT || 4197);
const executablePath = process.env.CHROMIUM_PATH || undefined;

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".webp": "image/webp",
  ".avif": "image/avif",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json",
};

// Deterministic gzip cache so synchronous compression never skews server response timing.
const gzipCache = new Map();
const server = http.createServer((req, res) => {
  let u = decodeURIComponent(new URL(req.url, "http://bench").pathname);
  if (u.startsWith("/Isfahan-Project")) u = u.slice("/Isfahan-Project".length) || "/";
  if (u.endsWith("/")) u += "index.html";
  const file = path.resolve(root, "." + u);
  if (!file.startsWith(root) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
    res.writeHead(404, { "content-type": "text/plain" });
    res.end("not found");
    return;
  }
  const type = MIME[path.extname(file)] || "application/octet-stream";
  const raw = fs.readFileSync(file);
  const hashed = /-[A-Za-z0-9_-]{8}\.(js|css|webp|avif|png|svg)$/.test(file) || file.includes(`${path.sep}opt${path.sep}`);
  const cacheControl = hashed ? "public, max-age=31536000, immutable" : "public, max-age=600";
  if (/\btext\/|javascript|json|svg|manifest/.test(type) && /\bgzip\b/.test(req.headers["accept-encoding"] || "")) {
    let gz = gzipCache.get(file);
    if (!gz) {
      gz = zlib.gzipSync(raw, { level: 6 });
      gzipCache.set(file, gz);
    }
    res.writeHead(200, { "content-type": type, "content-encoding": "gzip", "cache-control": cacheControl });
    res.end(gz);
  } else {
    res.writeHead(200, { "content-type": type, "cache-control": cacheControl });
    res.end(raw);
  }
});

function defaultSeed() {
  if (process.argv[4] && fs.existsSync(process.argv[4])) return fs.readFileSync(process.argv[4], "utf8");
  const s = fresh();
  s.onboarded = true;
  s.name = "آزمون کارایی";
  return JSON.stringify(s);
}

await new Promise((resolve) => server.listen(PORT, "127.0.0.1", resolve));
const browser = await chromium.launch({
  executablePath,
  headless: true,
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
});
const ctx = await browser.newContext({
  viewport: { width: 412, height: 915 },
  deviceScaleFactor: 2,
  locale: "fa-IR",
  serviceWorkers: "block",
});
const page = await ctx.newPage();
const cdp = await ctx.newCDPSession(page);
await cdp.send("Network.enable");
await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
await cdp.send("Network.emulateNetworkConditions", {
  offline: false,
  latency: 150,
  downloadThroughput: (1.6 * 1024 * 1024) / 8,
  uploadThroughput: (750 * 1024) / 8,
});
await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });

let step = "init";
const requests = new Map();
const pageErrors = [];
page.on("pageerror", (err) => pageErrors.push(`${step}: ${err.message}`));
cdp.on("Network.requestWillBeSent", (e) => {
  if (e.type !== "Image") return;
  requests.set(e.requestId, {
    step,
    url: e.request.url.replace(`http://127.0.0.1:${PORT}`, ""),
    t0: Date.now(),
    bytes: 0,
    status: e.response?.status ?? null,
  });
});
cdp.on("Network.responseReceived", (e) => {
  const r = requests.get(e.requestId);
  if (r) r.status = e.response.status;
});
cdp.on("Network.loadingFinished", (e) => {
  const r = requests.get(e.requestId);
  if (r) {
    r.bytes = e.encodedDataLength;
    r.ms = Date.now() - r.t0;
  }
});
cdp.on("Network.loadingFailed", (e) => {
  const r = requests.get(e.requestId);
  if (r && !e.canceled) r.error = e.errorText;
});

await page.addInitScript((raw) => {
  localStorage.setItem("isfahan.cityplay.v10", raw);
  window.__bench = { lcp: 0, cls: 0 };
  try {
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) window.__bench.lcp = Math.max(window.__bench.lcp, entry.startTime);
    }).observe({ type: "largest-contentful-paint", buffered: true });
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) if (!entry.hadRecentInput) window.__bench.cls += entry.value;
    }).observe({ type: "layout-shift", buffered: true });
  } catch (_) {}
}, defaultSeed());

const base = `http://127.0.0.1:${PORT}/Isfahan-Project/`;
const report = {};

async function waitVisibleImagesDecoded(frame, scopeSel = "") {
  await frame.evaluate(async (scope) => {
    const imgs = [...document.querySelectorAll(`${scope} img`)].filter((im) => {
      if (im.closest(".hidden,[hidden]") || im.classList.contains("hidden")) return false;
      const r = im.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < innerHeight && getComputedStyle(im).visibility !== "hidden";
    });
    await Promise.race([
      Promise.allSettled(imgs.map((im) => (im.complete ? im.decode?.().catch(() => {}) : new Promise((res) => { im.onload = im.onerror = res; })))),
      new Promise((res) => setTimeout(res, 6000)),
    ]);
  }, scopeSel);
}

async function measure(name, nav, { frame = page, scope = "", mapReady = false } = {}) {
  step = name;
  const t0 = Date.now();
  await nav();
  if (mapReady) {
    await page.waitForFunction(() => {
      const st = document.querySelector("#mapStage");
      return st && /scale\(/.test(st.style.transform || "");
    }, { timeout: 8000 }).catch(() => {});
  }
  await waitVisibleImagesDecoded(frame, scope);
  const screenReadyMs = Date.now() - t0;
  // Allow in-flight requests already started in this step to finish (cap 8s; never hang on cancelled lazy loads).
  await page.waitForLoadState("networkidle", { timeout: 8000 }).catch(() => {});
  const settledMs = Date.now() - t0;

  const mine = [...requests.values()].filter((r) => r.step === name);
  const audit = await frame.evaluate(() => {
    const dpr = window.devicePixelRatio || 1;
    return [...document.querySelectorAll("img")]
      .filter((im) => im.offsetParent !== null && im.naturalWidth > 0)
      .map((im) => {
        const r = im.getBoundingClientRect();
        return {
          src: im.currentSrc.split("/").pop(),
          naturalWidth: im.naturalWidth,
          cssWidth: Math.round(r.width),
          density: +(im.naturalWidth / Math.max(1, r.width * dpr)).toFixed(2),
        };
      })
      .filter((x) => x.density > 1.25);
  });

  report[name] = {
    screenReadyMs,
    settledMs,
    imageRequests: mine.length,
    imageWireBytes: mine.reduce((s, r) => s + r.bytes, 0),
    oversizedImages: audit,
    images: mine.map((r) => ({ file: r.url.split("/").pop(), bytes: r.bytes, status: r.status, error: r.error || null })),
  };
  if (name === "home-cold") {
    report[name].webVitals = await page.evaluate(() => ({
      lcpMs: Math.round(window.__bench?.lcp || 0),
      cls: +(window.__bench?.cls || 0).toFixed(5),
      fcpMs: Math.round(performance.getEntriesByName("first-contentful-paint")[0]?.startTime || 0),
    }));
  }
  console.log(
    `${name.padEnd(13)} ready=${String(screenReadyMs).padStart(5)}ms settled=${String(settledMs).padStart(5)}ms ` +
    `imgReq=${String(mine.length).padStart(2)} wire=${(report[name].imageWireBytes / 1024).toFixed(1).padStart(6)} KiB ` +
    `oversized(>1.25x DPR)=${audit.length}`,
  );
}

await measure("home-cold", () => page.goto(base, { waitUntil: "domcontentloaded" }), { scope: "#scr-home" });
await measure("city", () => page.click('.tab[data-tab="city"]'), { scope: "#scr-city", mapReady: true });
await measure("base", () => page.click('.tab[data-tab="base"]'), { scope: "#scr-base" });
await measure("battle", () => page.click('.tab[data-tab="battle"]'), { scope: "#scr-battle" });
await measure("menu", () => page.evaluate(() => window.IsfahanApp.go("menu")), { scope: "#scr-menu" });
await measure("digitalMenu", async () => {
  await page.click('#scr-menu [data-act="viewMenu"][data-id="cafe1"]');
  await page.waitForSelector("#digitalMenuOverlay:not([hidden])");
}, { scope: "#digitalMenuOverlay" });
await page.click("#dmCloseFsBtn");
await measure("chop", async () => {
  await page.evaluate(() => window.IsfahanApp.go("battle"));
  await page.click('[data-act="chop"]');
  await page.frameLocator(".chop-fr").locator("#karateMan").waitFor({ state: "attached" });
  const frame = page.frames().find((f) => f.url().includes("chop.html"));
  await waitVisibleImagesDecoded(frame, "#gameStage");
});
await page.click(".chop-x");
await measure("arena-start", async () => {
  await page.click('#scr-battle [data-act="battle"][data-mode="arena"]');
  await page.waitForSelector("#battle #combatCanvas");
});

await page.click('[data-combat-action="home"]').catch(() => {});
await page.waitForLoadState("networkidle", { timeout: 6000 }).catch(() => {});
for (const [name, entry] of Object.entries(report)) {
  const mine = [...requests.values()].filter((r) => r.step === name);
  entry.imageRequests = mine.length;
  entry.imageWireBytes = mine.reduce((sum, r) => sum + r.bytes, 0);
  entry.images = mine.map((r) => ({ file: r.url.split("/").pop(), bytes: r.bytes, status: r.status, error: r.error || null }));
  console.log(`FINAL ${name.padEnd(13)} ready=${String(entry.screenReadyMs).padStart(5)}ms imgReq=${String(mine.length).padStart(2)} wire=${(entry.imageWireBytes / 1024).toFixed(1).padStart(6)} KiB`);
}
const totalWire = [...requests.values()].reduce((s, r) => s + r.bytes, 0);
const totalReq = requests.size;
const totalOversized = Object.values(report).reduce((s, r) => s + r.oversizedImages.length, 0);
const allImageErrors = Object.values(report).flatMap((r) => r.images.filter((i) => i.error || (i.status && i.status >= 400)));
report.summary = {
  totalImageRequests: totalReq,
  totalImageWireBytes: totalWire,
  totalImageWireKiB: +(totalWire / 1024).toFixed(1),
  totalOversizedChecks: totalOversized,
  failedImages: allImageErrors.length,
  pageErrors,
  distSha256: crypto.createHash("sha256").update(fs.readFileSync(path.join(root, "index.html"))).digest("hex").slice(0, 12),
};
console.log("SUMMARY", JSON.stringify(report.summary));
fs.mkdirSync(path.dirname(outFile), { recursive: true });
fs.writeFileSync(outFile, JSON.stringify(report, null, 2));
await browser.close();
server.close();
