// node tools/lab/make-pictures.js            makes the small pictures of all structures of the group that are missing or old
// node tools/lab/make-pictures.js --all      makes all of them again
// node tools/lab/make-pictures.js id id ...  makes these
//
// The pictures come from the print lab itself: lab/index.html#example=<id>, the finished print with its own cut and view, as
// the page draws it, without the words over it. Each becomes assets/lab/pictures/<id>.webp (640 pixels wide, some 10 to 20 kB), and
// assets/lab/pictures/list.js names them with the key of the job, the cut and the view they were made from
// (lab.js, pictureKey). The page shows them in the menu, and over the stage while a structure is worked out.
// After a change of a job, a cut or a view of a structure, run this tool again: tools/lab/test-group-view.js says so.
// Needs Playwright with Chromium. Without a graphics card one picture takes some ten to thirty seconds.
"use strict";
const fs = require("fs"), path = require("path"), url = require("url"), { chromium } = require("playwright");
const ROOT = path.resolve(__dirname, "..", ".."), OUT = path.join(ROOT, "assets", "lab", "pictures"), LIST = path.join(OUT, "list.js");
const WIDTH = 640, HEIGHT = 612, QUALITY = 0.8;
const args = process.argv.slice(2), all = args.includes("--all"), named = args.filter((a) => a[0] !== "-");

function readList() {
  try { const w = {}; new Function("window", fs.readFileSync(LIST, "utf8"))(w); return w.LabPictures || {}; } catch (e) { return {}; }
}
function writeList(list, order) {
  const ids = order.filter((id) => list[id]);
  fs.writeFileSync(LIST, "/* Made by tools/lab/make-pictures.js: the small pictures of the structures of the group, each with the key of the job, the\n   cut and the view it was made from (lab.js, pictureKey). Do not write in it by hand. */\nwindow.LabPictures = {\n" +
    ids.map((id) => "  " + JSON.stringify(id) + ": " + JSON.stringify(list[id])).join(",\n") + (ids.length ? "\n" : "") + "};\n");
}
(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch(), base = url.pathToFileURL(path.join(ROOT, "lab", "index.html")).href;
  let list = readList(), keys = null, order = [], bad = 0;
  {
    const p = await browser.newPage(); await p.goto(base + "#lesson=line"); await p.waitForFunction(() => window.PrintLabPage);
    keys = await p.evaluate(() => { const out = {}; window.DLWGroup.list.forEach((x) => { out[x.id] = PrintLabPage.pictureKey(x); }); return out; });
    order = Object.keys(keys); await p.close();
  }
  for (const id of Object.keys(list)) if (!keys[id]) { delete list[id]; fs.rmSync(path.join(OUT, id + ".webp"), { force: true }); console.log(id, "is no structure any more: picture removed"); }
  const todo = order.filter((id) => (named.length ? named.includes(id) : all || list[id] !== keys[id] || !fs.existsSync(path.join(OUT, id + ".webp"))));
  console.log(todo.length + " of " + order.length + " to make");
  for (const id of todo) {
    const t0 = Date.now(), ctx = await browser.newContext({ viewport: { width: 1400, height: 1000 }, deviceScaleFactor: 1.25, reducedMotion: "reduce" }), p = await ctx.newPage();
    p.setDefaultTimeout(150000);
    try {
      await p.goto(base + "#example=" + id);
      await p.waitForFunction((want) => window.PrintLabPage && PrintLabPage.structure && PrintLabPage.structure.id === want, id);
      await p.evaluate(() => PrintLabPage.ready); await p.evaluate(() => PrintLabPage.real.settle());
      await p.waitForFunction(() => { const q = PrintLabPage.player; return q && q.standing && q.resting && !(q.section && !q.cutFine && q._fineBusy); });
      await p.addStyleTag({ content: "header.site,.lab-still{display:none!important}#picture .pl-view *:not(canvas){visibility:hidden!important}#picture canvas{visibility:visible!important}" });
      const canvas = p.locator("#picture canvas").first(); await canvas.scrollIntoViewIfNeeded(); await p.waitForTimeout(1200);
      const png = (await canvas.screenshot()).toString("base64");
      const webp = await p.evaluate(async ([png, w, h, q]) => {
        const m = new Image(); m.src = "data:image/png;base64," + png; await m.decode();
        const c = document.createElement("canvas"); c.width = w; c.height = h; const k = Math.max(w / m.width, h / m.height), g = c.getContext("2d");
        g.imageSmoothingQuality = "high"; g.drawImage(m, (w - k * m.width) / 2, (h - k * m.height) / 2, k * m.width, k * m.height);
        return c.toDataURL("image/webp", q).split(",");
      }, [png, WIDTH, HEIGHT, QUALITY]);
      if (!/webp/.test(webp[0])) throw new Error("this browser makes no webp");
      fs.writeFileSync(path.join(OUT, id + ".webp"), Buffer.from(webp[1], "base64"));
      list = Object.assign(readList(), { [id]: keys[id] }); writeList(list, order);
      console.log(id, Math.round(fs.statSync(path.join(OUT, id + ".webp")).size / 102.4) / 10 + " kB", Math.round((Date.now() - t0) / 1000) + " s");
    } catch (e) { bad++; console.log(id, "FAILED", String(e && e.message || e).split("\n")[0]); }
    await ctx.close();
  }
  await browser.close();
  process.exit(bad ? 1 : 0);
})();
