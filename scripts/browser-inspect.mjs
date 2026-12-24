#!/usr/bin/env node
// Open the running project in real Chromium, report console/runtime/network
// errors, and save a full-page screenshot for visual review.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const url = process.argv[2] || process.env.SITE_URL || "http://127.0.0.1:4173/Isfahan-Project/";
const output = path.resolve(process.argv[3] || path.join(ROOT, ".browser", "isfahan-home.png"));
const errors = [];
const badResponses = [];
const browser = await chromium.launch({
  headless: true,
  args: ["--no-sandbox", "--disable-dev-shm-usage", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
});

try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1, locale: "fa-IR" });
  page.on("pageerror", (error) => errors.push(`pageerror: ${error.message}`));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(`console.error: ${message.text()}`);
  });
  page.on("response", (response) => {
    if (response.status() >= 400 && new URL(response.url()).origin === new URL(url).origin) {
      badResponses.push(`${response.status()} ${response.url()}`);
    }
  });
  const response = await page.goto(url, { waitUntil: "networkidle", timeout: 45_000 });
  if (!response || !response.ok()) throw new Error(`Page failed to load: ${response?.status() ?? "no response"} ${url}`);
  await page.screenshot({ path: output, fullPage: true, animations: "disabled" });
  console.log(`URL: ${url}`);
  console.log(`Title: ${await page.title()}`);
  console.log(`Viewport: ${JSON.stringify(page.viewportSize())}`);
  console.log(`Screenshot: ${output}`);
  console.log(`Console/runtime errors: ${errors.length}`);
  for (const error of errors) console.error(`  ${error}`);
  console.log(`HTTP errors: ${badResponses.length}`);
  for (const responseError of badResponses) console.error(`  ${responseError}`);
  if (errors.length || badResponses.length) process.exitCode = 1;
} finally {
  await browser.close();
}
