import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import * as esbuild from "esbuild";

const ROOT = path.resolve(import.meta.dirname, "../..");
// SHA-256 of the approved esbuild-minified stylesheet (excluding @font-face URLs).
const EXPECTED_CASCADE_SHA256 = "d1be3eeb4bc2de92cdbb031cb89e85a79afea524ee4242694f96d9a220d77bbd";

function inlineImports(file, stack = new Set()) {
  if (stack.has(file)) throw new Error(`Circular CSS import: ${file}`);
  stack.add(file);
  const source = fs.readFileSync(file, "utf8");
  const result = source.replace(/@import\s+["']([^"']+)["'];?/g, (_, rel) =>
    inlineImports(path.resolve(path.dirname(file), rel), stack),
  );
  stack.delete(file);
  return result;
}

test("split CSS preserves the reviewed rule order and cascade", async () => {
  const combined = inlineImports(path.join(ROOT, "src/styles/index.css")).replace(/@font-face\{[^}]+\}\s*/g, "");
  const { code } = await esbuild.transform(combined, { loader: "css", minify: true });
  const hash = crypto.createHash("sha256").update(code).digest("hex");
  assert.equal(hash, EXPECTED_CASCADE_SHA256, "CSS rules or cascade order drifted from the reviewed build");
});

test("font partial keeps swap rendering and shared WOFF2 files", () => {
  const fonts = fs.readFileSync(path.join(ROOT, "src/styles/fonts.css"), "utf8");
  assert.equal((fonts.match(/@font-face/g) || []).length, 3);
  assert.equal((fonts.match(/font-display:swap/g) || []).length, 3);
  assert.ok(!fonts.includes("base64,"));
});
