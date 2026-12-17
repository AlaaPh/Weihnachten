#!/usr/bin/env node
// Make the preview pictures the home page shows for the modules: assets/thumbs/<folder>.jpg.
//
//     node tools/thumbs.js               every module
//     node tools/thumbs.js 03-voxel      only this one (after you changed its animation)
//
// Needs Playwright for Node (npm install playwright, then npx playwright install chromium).
// It opens each module in a headless browser, lets the animation run for a few seconds, and
// saves a picture of its stage. A module without a picture still works: the home page shows
// the plain stage with the module's number.
const fs = require("fs");
const path = require("path");
const { pathToFileURL } = require("url");
const { chromium } = require("playwright");

const root = path.resolve(__dirname, "..");
const out = path.join(root, "assets", "thumbs");
const wanted = process.argv.slice(2);
const folders = fs.readdirSync(path.join(root, "modules"), { withFileTypes: true })
  .filter((d) => d.isDirectory() && !d.name.startsWith("_"))
  .map((d) => d.name)
  .filter((name) => !wanted.length || wanted.includes(name))
  .sort();

(async () => {
  fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 800, height: 900 }, deviceScaleFactor: 1, colorScheme: "dark" });
  for (const folder of folders) {
    const page = await context.newPage();
    await page.goto(pathToFileURL(path.join(root, "modules", folder, "index.html")).href);
    await page.waitForTimeout(4000);
    // The picture is the stage without its controls: the first thing inside .animation.
    // A module without a stage (the glossary) marks another part with data-thumb; its top is shown.
    const stage = page.locator(".animation > :first-child").first();
    const other = page.locator("[data-thumb]").first();
    const file = path.join(out, folder + ".jpg");
    if (await stage.count()) {
      await stage.screenshot({ path: file, type: "jpeg", quality: 84 });
      console.log("ok       " + folder);
    } else if (await other.count()) {
      const box = await other.boundingBox();
      await page.screenshot({ path: file, type: "jpeg", quality: 84, fullPage: true,
        clip: { x: box.x - 18, y: box.y - 10, width: box.width + 36, height: Math.min(box.height + 10, (box.width + 36) / 2) } });
      console.log("ok       " + folder + " (the part marked data-thumb)");
    } else {
      console.log("no stage " + folder);
    }
    await page.close();
  }
  await browser.close();
})();
