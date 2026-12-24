import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { A, CA } from "../src/data/assets.js";
import { BUILDING_ART } from "../src/data/building-art.js";
import { SIEGE_RUINS } from "../src/data/rules.js";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = path.join(ROOT, "assets/opt");
const CACHE_DIR = path.join(ROOT, ".cache");
const ARCHIVE_DIR = path.join(CACHE_DIR, "opt-archive");
const STAMP_FILE = path.join(CACHE_DIR, "image-pipeline.json");
const MANIFEST_FILE = path.join(ROOT, "src/data/image-manifest.js");
const LADDER = [96, 192, 384, 768];

const hash8 = (buf) => crypto.createHash("sha256").update(buf).digest("hex").slice(0, 8);
const originalRel = (absPath) => path.relative(ROOT, absPath).split(path.sep).join("/");

/**
 * Perceptual PSNR on a 0.7px Gaussian-filtered, alpha-weighted RGBA pair.
 * Sub-pixel grain below display acuity is ignored, while structural/chroma edge bleed is penalized.
 */
function makeScorer(refData, width, height) {
  const rawOpts = { raw: { width, height, channels: 4 } };
  let refPromise = null;
  const refBlurred = () => (refPromise ||= sharp(refData, rawOpts).blur(0.7).raw().toBuffer());
  return async function score(buf) {
    const [ref, dec] = await Promise.all([
      refBlurred(),
      sharp(buf).ensureAlpha().blur(0.7).raw().toBuffer(),
    ]);
    const pixels = ref.length / 4;
    let se = 0;
    let weight = 0;
    for (let i = 0; i < pixels; i++) {
      const o = i * 4;
      const a = ref[o + 3] / 255;
      for (let c = 0; c < 3; c++) {
        const d = (ref[o + c] - dec[o + c]) * a;
        se += d * d;
      }
      weight += 3 * a * a;
    }
    const mse = se / Math.max(1, weight);
    return mse <= 0.005 ? 99 : 10 * Math.log10((255 * 255) / mse);
  };
}

function collectSources() {
  const sources = new Map();
  const add = (id, rel) => {
    const abs = path.join(ROOT, rel);
    if (!fs.existsSync(abs)) throw new Error(`Missing source image: ${rel}`);
    sources.set(id, abs);
  };
  for (const [key, rel] of Object.entries(A)) add(`art:${key}`, rel);
  for (const [key, rel] of Object.entries(CA)) add(`card:${key}`, rel);
  for (const [type, set] of Object.entries(BUILDING_ART)) {
    for (let lv = 1; lv <= set.max; lv++) {
      add(`bld:${type}:${lv}`, `${set.path}${String(lv).padStart(2, "0")}.webp`);
    }
  }
  add("ruin:common", "assets/combat/siege-ruins/common.webp");
  for (const name of Object.values(SIEGE_RUINS)) add(`ruin:${name}`, `assets/combat/siege-ruins/${name}.webp`);
  add("ruin:watchtower", "assets/combat/rubble-watchtower.webp");
  add("ruin:ruler-hall", "assets/combat/rubble-ruler-hall.webp");
  add("chop:kick", "assets/chop/karate-kick.webp");
  add("chop:man", "assets/chop/karate-man.webp");
  add("chop:card", "assets/chop/chop-card.webp");
  for (const name of ["tree", "sun", "moon-cloud", "grass"]) {
    add(`svg:chop-${name}`, `assets/chop/${name}.svg`);
  }
  return sources;
}

async function resizeRaw(sourceBuffer, meta, width) {
  const height = Math.max(1, Math.round((meta.height * width) / meta.width));
  const { data, info } = await sharp(sourceBuffer)
    .rotate()
    .resize({ width, height, fit: "fill", withoutEnlargement: true })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height };
}

async function encodeWebp(resized, hasAlpha, score) {
  const { data, width, height } = resized;
  const fromRaw = () => sharp(data, { raw: { width, height, channels: 4 } });
  const target = hasAlpha ? 38 : 36.5;
  const lossy = await fromRaw().webp({ quality: 86, alphaQuality: 100, smartSubsample: true, exact: true, effort: 4 }).toBuffer();
  const lossyPsnr = await score(lossy);
  if (lossyPsnr >= target) return { buf: lossy, psnr: lossyPsnr };
  if (!hasAlpha) {
    const hq = await fromRaw().webp({ quality: 93, smartSubsample: true, exact: true, effort: 4 }).toBuffer();
    const hqPsnr = await score(hq);
    if (hqPsnr >= 34.5 || hqPsnr >= lossyPsnr) return { buf: hq, psnr: hqPsnr };
    return { buf: lossy, psnr: lossyPsnr };
  }
  // Teal/gold complementary edges bleed under 4:2:0; 4:4:4 near-lossless keeps edges crisp.
  const nl = await fromRaw().webp({ nearLossless: true, quality: 55, effort: 4 }).toBuffer();
  const nlPsnr = await score(nl);
  if (nlPsnr >= target) return { buf: nl, psnr: nlPsnr };
  const nl72 = await fromRaw().webp({ nearLossless: true, quality: 74, effort: 4 }).toBuffer();
  return { buf: nl72, psnr: await score(nl72) };
}

async function encodeAvif(resized, hasAlpha, score) {
  const { data, width, height } = resized;
  const fromRaw = () => sharp(data, { raw: { width, height, channels: 4 } });
  const chromaSubsampling = hasAlpha ? "4:4:4" : "4:2:0";
  const target = hasAlpha ? 37 : 36;
  let best = null;
  for (const quality of [hasAlpha ? 62 : 58, 68, 76]) {
    const buf = await fromRaw().avif({ quality, chromaSubsampling, effort: 4 }).toBuffer();
    const psnr = await score(buf);
    best = { buf, psnr };
    if (psnr >= target) break;
  }
  return best;
}

async function processRaster(id, absPath, usedFiles, report) {
  const sourceBuffer = fs.readFileSync(absPath);
  const meta = await sharp(sourceBuffer).metadata();
  if (!meta.width || !meta.height) throw new Error(`Unreadable dimensions: ${absPath}`);
  const hasAlpha = !!meta.hasAlpha;
  const baseSlug = id.replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").toLowerCase();

  const widths = [...new Set([...LADDER.filter((w) => w < meta.width), meta.width])].sort((a, b) => a - b);
  const webp = [];
  const avif = [];
  const sizedWebp = [];
  let minPsnr = 99;
  let fullResized = null;

  for (const width of widths) {
    const isFull = width === meta.width;
    const resized = isFull ? null : await resizeRaw(sourceBuffer, meta, width);
    const score = makeScorer((resized || (fullResized ||= await resizeRaw(sourceBuffer, meta, width))).data, width, Math.max(1, Math.round((meta.height * width) / meta.width)));

    if (isFull) {
      // Reference the original lossy WebP bitstream at full resolution (no generation loss, no duplicate file).
    } else {
      const { buf, psnr } = await encodeWebp(resized, hasAlpha, score);
      minPsnr = Math.min(minPsnr, psnr);
      const name = `${baseSlug}-${width}w-${hash8(buf)}.webp`;
      fs.writeFileSync(path.join(OUT_DIR, name), buf);
      usedFiles.add(name);
      webp.push([width, name]);
      sizedWebp.push([width, buf.length]);
    }

    if (width <= 96) continue; // AVIF container overhead does not pay off at <=96w.
    const rawForAvif = resized || fullResized;
    const { buf, psnr } = await encodeAvif(rawForAvif, hasAlpha, score);
    const webpLen = isFull ? sourceBuffer.length : sizedWebp[sizedWebp.length - 1][1];
    if (buf.length < webpLen * 0.88 && psnr >= (hasAlpha ? 33 : 32)) {
      minPsnr = Math.min(minPsnr, psnr);
      const name = `${baseSlug}-${width}w-${hash8(buf)}.avif`;
      fs.writeFileSync(path.join(OUT_DIR, name), buf);
      usedFiles.add(name);
      avif.push([width, name]);
    }
  }

  report.push({
    id,
    dim: `${meta.width}x${meta.height}`,
    origBytes: sourceBuffer.length,
    thumbBytes: sizedWebp[0]?.[1] ?? sourceBuffer.length,
    midBytes: (avif.find(([w]) => w >= 192) ? fs.statSync(path.join(OUT_DIR, avif.find(([w]) => w >= 192)[1])).size : null) ?? sizedWebp.find(([w]) => w >= 192)?.[1] ?? sourceBuffer.length,
    minPsnr: Number(minPsnr.toFixed(1)),
  });
  return { o: originalRel(absPath), w: meta.width, h: meta.height, p: webp, a: avif };
}

function processSvg(id, absPath, usedFiles, report) {
  const raw = fs.readFileSync(absPath);
  const text = raw.toString("utf8");
  const vb = text.match(/viewBox=["']\s*[\d.-]+[\s,]+[\d.-]+[\s,]+([\d.-]+)[\s,]+([\d.-]+)["']/);
  const wAttr = Number(text.match(/\bwidth=["']([\d.]+)/)?.[1] || 0);
  const hAttr = Number(text.match(/\bheight=["']([\d.]+)/)?.[1] || 0);
  const w = Math.round(wAttr || Number(vb?.[1] || 100));
  const h = Math.round(hAttr || Number(vb?.[2] || 100));
  const slug = id.replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").toLowerCase();
  const name = `${slug}-${hash8(raw)}.svg`;
  fs.writeFileSync(path.join(OUT_DIR, name), raw);
  usedFiles.add(name);
  report.push({ id, dim: `${w}x${h}`, origBytes: raw.length, thumbBytes: raw.length, midBytes: raw.length, minPsnr: 99 });
  return { o: originalRel(absPath), w, h, s: name, p: [], a: [] };
}

async function buildPwaIcons() {
  const src = path.join(ROOT, "assets/icons/icon-512.png");
  const fg = await sharp(src).resize(320, 320, { fit: "contain" }).png().toBuffer();
  await sharp({ create: { width: 512, height: 512, channels: 4, background: "#0e9c93" } })
    .composite([{ input: fg, gravity: "center" }])
    .png({ compressionLevel: 9 })
    .toFile(path.join(ROOT, "assets/icons/icon-maskable-512.png"));
  await sharp({ create: { width: 192, height: 192, channels: 4, background: "#0e9c93" } })
    .composite([{ input: await sharp(src).resize(120, 120, { fit: "contain" }).png().toBuffer(), gravity: "center" }])
    .png({ compressionLevel: 9 })
    .toFile(path.join(ROOT, "assets/icons/icon-maskable-192.png"));
  await sharp({ create: { width: 180, height: 180, channels: 4, background: "#0e9c93" } })
    .composite([{ input: await sharp(src).resize(124, 124, { fit: "contain" }).png().toBuffer(), gravity: "center" }])
    .flatten({ background: "#0e9c93" })
    .png({ compressionLevel: 9 })
    .toFile(path.join(ROOT, "assets/icons/apple-touch-icon-180.png"));
}

function writeManifest(entries) {
  fs.writeFileSync(
    MANIFEST_FILE,
    `// Generated by scripts/optimize-images.mjs — do not edit manually.\nexport default ${JSON.stringify({ v: 1, entries })};\n`,
  );
}

function computeStamp(sources) {
  const h = crypto.createHash("sha256");
  h.update(fs.readFileSync(fileURLToPath(import.meta.url)));
  h.update(String(sharp.versions.vips));
  for (const file of ["assets/icons/icon-512.png"]) h.update(fs.readFileSync(path.join(ROOT, file)));
  for (const [id, absPath] of [...sources.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    h.update(id);
    h.update(fs.readFileSync(absPath));
  }
  return h.digest("hex");
}

function canReuseStamp(stamp) {
  try {
    const saved = JSON.parse(fs.readFileSync(STAMP_FILE, "utf8"));
    if (saved.stamp !== stamp || !fs.existsSync(MANIFEST_FILE)) return false;
    return saved.files.every((name) => fs.existsSync(path.join(OUT_DIR, name)));
  } catch {
    return false;
  }
}

export async function optimizeImages({ quiet = false, force = false } = {}) {
  const sources = collectSources();
  const stamp = computeStamp(sources);
  if (!force && canReuseStamp(stamp)) {
    if (!quiet) console.log(`Image pipeline up to date (${fs.readdirSync(OUT_DIR).length} hashed files).`);
    return { cached: true };
  }

  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.mkdirSync(CACHE_DIR, { recursive: true });
  const usedFiles = new Set();
  const entries = {};
  const report = [];
  const byContentHash = new Map();

  for (const [id, absPath] of sources) {
    const contentHash = crypto.createHash("sha256").update(fs.readFileSync(absPath)).digest("hex");
    if (byContentHash.has(contentHash)) {
      entries[id] = byContentHash.get(contentHash);
      continue;
    }
    const entry = absPath.endsWith(".svg")
      ? processSvg(id, absPath, usedFiles, report)
      : await processRaster(id, absPath, usedFiles, report);
    entries[id] = entry;
    byContentHash.set(contentHash, entry);
  }

  // Retain superseded content-hashed variants in .cache/opt-archive so CI builds can keep serving
  // images to older tabs mid-battle even after GitHub Pages replaces the whole site atomically.
  fs.mkdirSync(ARCHIVE_DIR, { recursive: true });
  for (const file of fs.readdirSync(OUT_DIR)) {
    if (!usedFiles.has(file)) fs.renameSync(path.join(OUT_DIR, file), path.join(ARCHIVE_DIR, file));
  }

  await buildPwaIcons();
  writeManifest(entries);
  fs.writeFileSync(STAMP_FILE, JSON.stringify({ stamp, files: [...usedFiles] }));

  if (!quiet) {
    const totalOrig = report.reduce((s, r) => s + r.origBytes, 0);
    const totalMid = report.reduce((s, r) => s + r.midBytes, 0);
    const top = [...report]
      .sort((a, b) => b.origBytes - a.origBytes)
      .slice(0, 12)
      .map((r) => ({
        id: r.id,
        dim: r.dim,
        "orig KiB": (r.origBytes / 1024).toFixed(1),
        "≤192w best KiB": (r.midBytes / 1024).toFixed(1),
        "min perceptual PSNR": r.minPsnr,
      }));
    console.table(top);
    const lowest = [...report].sort((a, b) => a.minPsnr - b.minPsnr).slice(0, 5);
    console.log("Lowest perceptual PSNR variants:", lowest.map((r) => `${r.id}=${r.minPsnr}dB`).join(", "));
    console.log(
      `Optimized ${report.length} unique images (${Object.keys(entries).length} IDs, ${usedFiles.size} hashed files). ` +
      `Full-res ${(totalOrig / 1024).toFixed(1)} KiB -> ≤192w ${(totalMid / 1024).toFixed(1)} KiB (-${Math.round((1 - totalMid / totalOrig) * 100)}%).`,
    );
  }
  return { cached: false, entries };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  optimizeImages({ force: process.argv.includes("--force") }).catch((err) => {
    console.error(err);
    process.exitCode = 1;
  });
}
