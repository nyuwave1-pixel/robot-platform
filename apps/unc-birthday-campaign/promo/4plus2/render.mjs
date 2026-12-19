// node render.mjs <name> <w> <h> <fps> <outDir> [stillsCsv]
// Frame-exact capture: the page exposes __render(t); we step time and screenshot each frame.
import { createRequire } from "node:module"; const { chromium } = createRequire(import.meta.url)("playwright");
import fs from "node:fs"; import path from "node:path";
const [name, W, H, FPS, OUT, STILLS] = process.argv.slice(2);
const w = +W, h = +H, fps = +FPS; fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: +(process.env.DSF ?? 1) });
await page.goto("file://" + path.resolve(`build/${name}.html`) + "?capture");
await page.evaluate(async () => { await document.fonts.ready; await Promise.all([...document.images].map((i) => i.decode().catch(() => {}))); });
await page.waitForTimeout(300);
const D = await page.evaluate(() => window.__D);
if (STILLS) {
  for (const t of STILLS.split(",").map(Number)) { await page.evaluate((t) => __render(t), t); await page.screenshot({ path: `${OUT}/still_${t}.png`, clip: { x: 0, y: 0, width: w, height: h } }); }
} else {
  const n = Math.round(D * fps);
  for (let i = 0; i < n; i++) {
    await page.evaluate((t) => __render(t), i / fps);
    await page.screenshot({ path: `${OUT}/f${String(i).padStart(4, "0")}.png`, clip: { x: 0, y: 0, width: w, height: h } });
  }
  console.log(`${name}: ${n} frames`);
}
await browser.close();
