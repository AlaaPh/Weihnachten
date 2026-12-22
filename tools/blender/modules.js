// Writes the print job a course module opens with, for tools/blender/field.js --job.
//   node tools/blender/modules.js 03-voxel [...]     -> tools/blender/cache/<folder>.job.json
// The job is read from the open page, so a preview picture shows what the module itself shows.
// Needs Playwright for Node, as tools/thumbs.js does.
"use strict";
const fs = require("fs"), path = require("path"), { pathToFileURL } = require("url");
const { chromium } = require("playwright");
const root = path.resolve(__dirname, "..", ".."), out = path.join(__dirname, "cache");

(async () => {
  fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch();
  for (const folder of process.argv.slice(2)) {
    const page = await browser.newPage();
    await page.addInitScript(() => {                      // remember every job that is handed to the simulator
      let sim;
      Object.defineProperty(window, "GWL", { configurable: true, get() { return sim; }, set(v) {
        const run = v.run;
        v.run = function (script) { window.__script = script; return run.apply(this, arguments); };
        sim = v;
      } });
    });
    await page.goto(pathToFileURL(path.join(root, "modules", folder, "index.html")).href);
    await page.waitForFunction(() => window.__script, null, { timeout: 30000 });
    await page.waitForTimeout(1500);
    const script = await page.evaluate(() => window.__script);
    fs.writeFileSync(path.join(out, folder + ".job.json"), JSON.stringify({ id: folder, title: folder, script, sim: { objective: "63x", resist: "ip-dip" } }));
    console.log(folder, script.split("\n").length + " lines");
    await page.close();
  }
  await browser.close();
})();
