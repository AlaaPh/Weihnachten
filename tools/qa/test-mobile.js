/* The result of a module can be seen together with its picture, on a phone and on a wide screen.
 *
 *   node tools/qa/test-mobile.js            (from any folder; needs playwright)
 *
 * What a reviewer once found wrong and must stay right (review astra-6, finding 15): at 390 × 844
 * the 3D stage, the sliders and the player's buttons filled the screen, and the sentence that says
 * what the job gives (#voxel-state in module 3, #r-result in folders 08, 10, 11 and 13) lay far below
 * them. Now the player repeats that sentence right under the picture whenever the page puts it too
 * far below (assets/lab/player.js, .pl-verdict), and caps the stage in a low window
 * (assets/style.css). For every module and window: scroll the stage to just below the sticky
 * header, then the bottom of the picture and the bottom of a visible copy of the result must both
 * lie inside the window, and that copy must say what the page's own line says, also after a slider
 * moved. One line per check, then the count; the exit code is 1 when a check failed.
 */
const { chromium } = require("playwright");
const path = require("path");

const ROOT = path.resolve(__dirname, "..", "..");
const URL_OF = (rel) => "file://" + path.join(ROOT, rel).split(path.sep).join("/");
let passed = 0, failed = 0;
function check(name, ok, detail) {
  if (ok) { passed++; console.log("ok    " + name); }
  else { failed++; console.log("FAIL  " + name + (detail !== undefined ? "   -> " + (typeof detail === "string" ? detail : JSON.stringify(detail)) : "")); }
}

// the module, its result line, and a slider with a value that changes that line
const MODULES = [
  { dir: "03-voxel", verdict: "#voxel-state", slider: "#power", value: "10" },
  { dir: "08-slicing-hatching", verdict: "#r-result", slider: "#hatch", value: "0.5" },
  { dir: "10-proximity-dose", verdict: "#r-result", slider: "#pitch", value: "150" },
  { dir: "11-development", verdict: "#r-result", slider: "#power", value: "25" },
  { dir: "13-resolution", verdict: "#r-result", slider: "#pitch", value: "150" },
];
const WINDOWS = [
  { name: "390 × 844", width: 390, height: 844, phone: true },
  { name: "1280 × 900", width: 1280, height: 900 },
  { name: "844 × 390 (a phone held sideways)", width: 844, height: 390 },
];

// in the page: the stage just below the sticky header, then where the picture and the result are
function measure(sel) {
  const head = document.querySelector("header.site");
  const top = head && /sticky|fixed/.test(getComputedStyle(head).position) ? head.getBoundingClientRect().height : 0;
  const view = document.querySelector(".pl-view"), canvas = view && view.querySelector("canvas"), src = document.querySelector(sel);
  if (!view || !src) return { missing: true };
  window.scrollTo(0, view.getBoundingClientRect().top + window.scrollY - top);
  const copy = view.querySelector(".pl-verdict");
  const shown = !!copy && !copy.hidden && copy.getClientRects().length > 0;
  const r = src.getBoundingClientRect(), c = canvas.getBoundingClientRect();
  const inside = (b) => b.top >= top - 1 && b.bottom <= window.innerHeight + 1;
  const pageLine = inside(r), copyLine = shown && inside(copy.getBoundingClientRect());
  const text = (src.textContent || "").replace(/\s+/g, " ").trim();
  return {
    top: Math.round(top), height: window.innerHeight, canvas: [Math.round(c.top), Math.round(c.bottom)], line: [Math.round(r.top), Math.round(r.bottom)],
    canvasInside: inside(c), pageLine, copyLine, shown, text, copyText: shown ? copy.textContent : "",
    aria: copy ? copy.getAttribute("aria-hidden") : null,
  };
}

(async () => {
  const browser = await chromium.launch();
  for (const w of WINDOWS) {
    const context = await browser.newContext({ viewport: { width: w.width, height: w.height }, deviceScaleFactor: 1 });
    for (const m of MODULES) {
      const page = await context.newPage(), errors = [];
      page.on("pageerror", (e) => errors.push("pageerror: " + e.message));
      page.on("console", (c) => { if (c.type() === "error") errors.push("console: " + c.text()); });
      await page.goto(URL_OF("modules/" + m.dir + "/index.html"));
      const ready = await page.waitForFunction((sel) => {
        const v = document.querySelector(".pl-view"), s = document.querySelector(sel);
        return !!(v && s && s.textContent.trim());
      }, m.verdict, { timeout: 20000 }).then(() => true, () => false);
      await page.waitForTimeout(400);
      const a = ready ? await page.evaluate(measure, m.verdict) : { missing: true };
      const label = m.dir + ", " + w.name;
      check(label + ": the stage and its result line exist", ready && !a.missing, a);
      if (!ready || a.missing) { await page.close(); continue; }
      check(label + ": with the stage scrolled to the top, the whole picture is in the window", a.canvasInside, a);
      check(label + ": ... and so is the result, the page's own line or the copy under the picture", a.pageLine || a.copyLine, a);
      if (a.shown) check(label + ": the copy says what the page's line says, and is hidden from screen readers", a.copyText === a.text && a.aria === "true", [a.copyText, a.text, a.aria]);
      if (w.phone) check(label + ": on a phone the result is repeated under the picture", a.shown && a.copyLine, a);
      if (w.width === 1280) check(label + ": on a wide screen the page's own line is in view, and no copy is shown", a.pageLine && !a.shown, a);
      // a slider moves: the copy follows the page's line
      const before = a.text;
      await page.evaluate(({ slider, value }) => { const s = document.querySelector(slider); s.value = value; s.dispatchEvent(new Event("input", { bubbles: true })); }, m);
      const changed = await page.waitForFunction(({ sel, before }) => {
        const s = document.querySelector(sel), t = (s.textContent || "").replace(/\s+/g, " ").trim();
        const c = document.querySelector(".pl-view .pl-verdict");
        return t && t !== before && (!c || c.hidden || c.textContent === t);
      }, { sel: m.verdict, before }, { timeout: 20000 }).then(() => true, () => false);
      await page.waitForTimeout(300);
      const b = await page.evaluate(measure, m.verdict);
      check(label + ": after a slider moved the result is still in view, with the new text", changed && b.canvasInside && (b.pageLine || b.copyLine) && (!b.shown || b.copyText === b.text), { changed, b });
      check(label + ": no script errors", errors.length === 0, errors.slice(0, 3));
      await page.close();
    }
    await context.close();
  }
  await browser.close();
  console.log("\n" + passed + " passed, " + failed + " failed");
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
