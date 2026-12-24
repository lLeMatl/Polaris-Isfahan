import test from "node:test";
import assert from "node:assert/strict";
import jsQR from "jsqr";
import { QR, qrSvg } from "../../src/shared/qr.js";
import { BUSINESSES } from "../../src/shared/menu-catalog.js";

function decodeMatrix(matrix) {
  const quiet = 4;
  const scale = 8;
  const size = (matrix.length + quiet * 2) * scale;
  const pixels = new Uint8ClampedArray(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const mx = Math.floor(x / scale) - quiet;
      const my = Math.floor(y / scale) - quiet;
      const dark = my >= 0 && mx >= 0 && my < matrix.length && mx < matrix.length && matrix[my][mx];
      const i = (y * size + x) * 4;
      pixels[i] = pixels[i + 1] = pixels[i + 2] = dark ? 0 : 255;
      pixels[i + 3] = 255;
    }
  }
  return jsQR(pixels, size, size)?.data ?? null;
}

test("shared ECC-M QR codes scan back to exact GitHub Pages menu and club URLs", () => {
  for (const business of BUSINESSES) {
    for (const prefix of ["#menu/", "#club?sid="]) {
      const url = `https://mrosram.github.io/Isfahan-Project/${prefix}${business.id}`;
      assert.equal(decodeMatrix(QR(url)), url);
    }
  }
});

test("qrSvg renders crisp SVG and overlong payloads fail predictably", () => {
  const svg = qrSvg("https://mrosram.github.io/Isfahan-Project/#menu/cafe1");
  assert.match(svg, /^<svg viewBox="0 0 \d+ \d+"/);
  assert.match(svg, /shape-rendering="crispEdges"/);
  assert.equal(qrSvg("x".repeat(500)), "");
  assert.throws(() => QR("x".repeat(500)), /too long/);
});
