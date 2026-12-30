#!/usr/bin/env node
// Make the preview pictures the home page shows for the modules: assets/thumbs/<folder>.jpg.
//
//     node tools/thumbs.js                          every module
//     node tools/thumbs.js 07-scanning              only this one (after you changed its animation)
//     node tools/thumbs.js --renders /tmp/out       also take new Blender pictures from that folder
//
// Needs Playwright for Node (npm install playwright, then npx playwright install chromium).
// A preview is a picture and nothing else: no controls, no labels, no status line. There are three kinds:
//   - a 3D stage of the module (STAGES): opened in a headless browser, its overlay hidden, the camera
//     moved close to the subject, at a moment that shows the point;
//   - a Blender picture of the print job the module opens with (BLENDER), made as tools/blender/README.md
//     says. Without --renders the picture that is there stays;
//   - a picture the showcase already has (SHARED), for a module without a 3D stage of its own.
// A module that is in none of the lists gets its stage in the module's own view.
const fs = require("fs");
const path = require("path");
const { pathToFileURL } = require("url");
const { chromium } = require("playwright");

const W = 960, H = 480;
const BLENDER = ["03-voxel", "04-threshold", "08-slicing-hatching", "10-proximity-dose", "11-development", "13-resolution", "14-structures", "19-waveguides", "20-infiltration"];
const SHARED = { "17-glossary": "waveguide-couplers", "18-quiz": "omega-antenna" };
// page: another module whose stage is used; view: as in stage.setView; time: seconds; wait: ms the page runs before;
// run: what the page does after that, for a print job in the player (see assets/lab/PLAYER.md)
const STAGES = {
  "01-what-is-dlw": { run: "DLWModule.player.pause(); DLWModule.player.seek(0.72)", view: { zoom: 1.2 } },
  "02-two-photon-absorption": { view: { zoom: 1.5, elevation: 8, target: [0, 0, 1.9] } },
  "05-photoresists": { wait: 9000, view: { zoom: 1.65 } },
  "06-setup": { view: { zoom: 2.1, elevation: 14, target: [-0.6, 0, 2.5] } },
  "07-scanning": { view: { zoom: 2.1, elevation: 34 } },
  "09-immersion": { view: { zoom: 1.6, elevation: 9, target: [0, 0, -40] } },
  "12-shrinkage": { wait: 9500, view: { zoom: 1.16, target: [0, 0, 2.9] } },
  "15-stitching": { wait: 15000, view: { zoom: 1.5, elevation: 40 } },
  "16-safety": { page: "06-setup", view: { zoom: 4.2, elevation: 10, azimuth: 38, target: [-6, 0, 1.6] } },
};

const root = path.resolve(__dirname, "..");
const out = path.join(root, "assets", "thumbs");
const args = process.argv.slice(2);
const at = args.indexOf("--renders");
const renders = at < 0 ? null : path.resolve(args.splice(at, 2)[1]);
const folders = fs.readdirSync(path.join(root, "modules"), { withFileTypes: true })
  .filter((d) => d.isDirectory() && !d.name.startsWith("_"))
  .map((d) => d.name)
  .filter((name) => !args.length || args.includes(name))
  .sort();

// a finished picture, cut to 2:1 and saved as a JPEG
async function convert(context, from, file) {
  const page = await context.newPage();
  await page.goto(pathToFileURL(from).href);
  await page.addStyleTag({ content: `html,body{margin:0;background:#02051a}img{position:fixed!important;inset:0!important;width:${W}px!important;height:${H}px!important;object-fit:cover!important;transform:none!important;margin:0!important}` });
  await page.waitForTimeout(200);
  await page.screenshot({ path: file, type: "jpeg", quality: 88 });
  await page.close();
}

async function stage(context, folder, file) {
  const o = STAGES[folder] || {}, page = await context.newPage();
  await page.addInitScript(() => {              // keep hold of the stage the page makes, in full quality
    let kit;
    Object.defineProperty(window, "Stage3D", { configurable: true, get() { return kit; }, set(v) {
      const create = v.create;
      v.quality = "high";
      v.create = function () { return Promise.resolve(create.apply(this, arguments)).then((s) => { window.__stage = s; return s; }); };
      kit = v;
    } });
  });
  await page.goto(pathToFileURL(path.join(root, "modules", o.page || folder, "index.html")).href);
  const found = await page.waitForFunction(() => window.__stage, null, { timeout: 30000 }).then(() => true, () => false);
  if (!found) { await page.close(); return false; }
  await page.waitForTimeout(o.wait || 3000);
  if (o.run) await page.evaluate(o.run);
  // the canvas alone, as large as the picture, on the plain dark of the stage
  await page.evaluate(({ W, H }) => {
    const s = window.__stage, c = s.wrap.querySelector("canvas");
    s.over.style.visibility = "hidden";
    let n = s.wrap;
    document.body.append(n);
    for (const kid of Array.from(document.body.children)) if (kid !== n) kid.style.display = "none";
    document.documentElement.style.background = "#02051a"; document.body.style.cssText = "background:#02051a;margin:0;overflow:hidden";
    n.style.cssText = `position:fixed;inset:0;width:${W}px;height:${H}px;border-radius:0`;
    c.style.cssText += `;width:${W}px;height:${H}px;border-radius:0;aspect-ratio:auto;max-height:none;background:none`;
  }, { W, H });
  await page.waitForTimeout(600);
  await page.evaluate((o) => {
    const s = window.__stage;
    s.pause();
    if (o.time !== undefined) s.setTime(o.time);
    if (o.view) s.setView(o.view, true);
    s.over.style.visibility = "hidden";
    s.invalidate();
  }, o);
  await page.waitForTimeout(1800);
  await page.screenshot({ path: file, type: "jpeg", quality: 88 });
  await page.close();
  return true;
}

(async () => {
  fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1, colorScheme: "dark" });
  for (const folder of folders) {
    const file = path.join(out, folder + ".jpg");
    if (SHARED[folder]) {
      await convert(context, path.join(root, "assets", "renders", SHARED[folder] + "-1600.webp"), file);
      console.log("ok       " + folder + " (from assets/renders)");
    } else if (BLENDER.includes(folder)) {
      const png = renders && path.join(renders, folder + ".png");
      if (png && fs.existsSync(png)) { await convert(context, png, file); console.log("ok       " + folder + " (Blender)"); }
      else console.log("kept     " + folder + " (a Blender picture; see tools/blender/README.md)");
    } else console.log((await stage(context, folder, file) ? "ok       " : "no stage ") + folder);
  }
  await browser.close();
})();
