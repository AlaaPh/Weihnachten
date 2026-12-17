/* Tests of the chart helper (assets/plot.js) in headless Chromium, from file://.
 *
 *   node tools/qa/test-plot.js            (from any folder; needs playwright)
 *
 * What a reviewer once found wrong and must stay right: the automatic aria-label gives the ranges
 * the chart shows, a finger that scrolls the page over a chart leaves no crosshair behind,
 * destroy() takes back its listeners and what it put on the canvas, the chrome follows the tokens
 * of assets/style.css, and a table of one row holds numbers.
 * One line per check, then the count; the exit code is 1 when a check failed.
 */
const { chromium } = require("playwright");
const fs = require("fs"), os = require("os"), path = require("path");

const ROOT = path.resolve(__dirname, "..", "..");
const URL_OF = (rel) => "file://" + path.join(ROOT, rel).split(path.sep).join("/");
let passed = 0, failed = 0;
function check(name, ok, detail) {
  if (ok) { passed++; console.log("ok    " + name); }
  else { failed++; console.log("FAIL  " + name + (detail !== undefined ? "   -> " + (typeof detail === "string" ? detail : JSON.stringify(detail)) : "")); }
}
function watch(page, log) {
  page.on("console", (m) => { if (m.type() === "error" || m.type() === "warning") log.push(m.type() + ": " + m.text()); });
  page.on("pageerror", (e) => log.push("pageerror: " + e.message));
  page.on("requestfailed", (r) => log.push("request failed: " + r.url()));
}
function fixture(extraHead) {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "plot-")), "fixture.html");
  fs.writeFileSync(file, [
    "<!doctype html><html lang=en><head><meta charset=utf-8><title>plot fixture</title>",
    '<link rel="stylesheet" href="' + URL_OF("assets/style.css") + '">', extraHead || "",
    "</head><body><main id=main style='width:640px'></main>",
    '<script src="' + URL_OF("assets/common.js") + '"></script>',
    '<script src="' + URL_OF("assets/plot.js") + '"></script>',
    "</body></html>",
  ].join("\n"));
  return "file://" + file.split(path.sep).join("/");
}
const HELPERS = `
  window.wait = (ms) => new Promise((r) => setTimeout(r, ms));
  window.until = async (f, ms) => { const end = performance.now() + (ms || 6000); while (performance.now() < end) { if (f()) return true; await wait(20); } return false; };
  window.fresh = (attrs) => { const c = document.createElement("canvas"); Object.keys(attrs || {}).forEach((k) => c.setAttribute(k, attrs[k])); document.getElementById("main").appendChild(c); return c; };
  window.drawn = (p) => until(() => p._layout().plot);
`;

(async () => {
  const browser = await chromium.launch();

  /* ------------------------------------------------ the automatic aria-label --- */
  {
    const page = await browser.newPage({ viewport: { width: 900, height: 700 } }), log = [];
    watch(page, log);
    await page.goto(fixture());
    await page.evaluate(HELPERS);
    const r = await page.evaluate(async () => {
      const out = {};
      // ranges found from the data
      const c1 = fresh(), p1 = Plot.create(c1, { x: { label: "Time", unit: "ms" }, y: { label: "Height", unit: "nm" } });
      p1.curve([[0, -3], [5, 12], [40, 900]], { label: "h" });
      out.auto0 = c1.getAttribute("aria-label");                    // before the first picture
      await drawn(p1); await wait(80);
      out.auto = c1.getAttribute("aria-label"); out.autoShown = [p1._layout().x, p1._layout().y];
      // a logarithmic axis from 0, a range given upside down
      const c2 = fresh(), p2 = Plot.create(c2, { x: { log: true, min: 0, max: 20 }, y: { min: 5, max: 1 } });
      p2.curve([[1, 1], [10, 4], [20, 5]], { label: "a" });
      out.log0 = c2.getAttribute("aria-label");
      await drawn(p2); await wait(80);
      out.log = c2.getAttribute("aria-label"); out.logShown = [p2._layout().x, p2._layout().y];
      // the data change: the label follows, and the range still glides
      const seen = [];
      p1.set("h", [[0, 0], [5, 12], [80, 90]]);
      const end = performance.now() + 1500;
      while (performance.now() < end) { seen.push(p1._layout().y[1]); await new Promise((f) => requestAnimationFrame(f)); }
      out.glide = seen.filter((v) => v > 100.5 && v < 999.5).length; out.later = c1.getAttribute("aria-label"); out.laterShown = [p1._layout().x, p1._layout().y];
      // the page's own words stay
      p1.describe("In my words."); p1.set("h", [[0, 0], [1, 1]]); await wait(500); out.own = c1.getAttribute("aria-label");
      // names of unnamed parts, and a table of one row
      const c3 = fresh(), p3 = Plot.create(c3, { x: { min: 0, max: 4 }, y: { min: 0, max: 4 } });
      p3.curve((x) => x, { name: "first", label: "first" }).area((x) => 1, { name: "shade" }).curve((x) => 2, {}).hline(1, {});
      const known = (n) => { let warned = false; const w = console.warn; console.warn = () => { warned = true; }; p3.set(n, null, {}); console.warn = w; return !warned; };
      out.names = ["curve1", "curve2", "curve3", "hline1"].map(known);
      out.table1 = Array.from(p3.table(1).tBodies[0].rows).map((row) => Array.from(row.cells).map((c) => c.textContent).join("|"));
      out.table3 = Array.from(p3.table(3).tBodies[0].rows).map((row) => row.cells[0].textContent);
      out.version = Plot.version;
      return out;
    });
    check("ranges found from the data are in the label, also before the first picture",
      /Time from 0 to 40(\.0)? ms/.test(r.auto0) && /Height from −200 to 1000 nm/.test(r.auto0) && r.auto === r.auto0 && JSON.stringify(r.autoShown) === "[[0,40],[-200,1000]]", r);
    check("a logarithmic axis from 0 and a range given upside down are named as shown",
      /from 0\.02(00)? to 20(\.0)?, logarithmic/.test(r.log) && /from 1(\.00)? to 5(\.00)?\./.test(r.log) && r.log0 === r.log && JSON.stringify(r.logShown) === "[[0.02,20],[1,5]]", r);
    check("new data: the label follows the picture", /Time from 0 to 80(\.0)? ms/.test(r.later) && /Height from 0 to 100 nm/.test(r.later) && JSON.stringify(r.laterShown) === "[[0,80],[0,100]]", r);
    check("writing the label does not stop the range from gliding", r.glide >= 3, r.glide);
    check("plot.describe: the page's own words stay", r.own === "In my words.", r.own);
    check("an unnamed part is the kind and its running number among all parts of that kind (an area counts as a curve)", JSON.stringify(r.names) === "[false,false,true,true]", r.names);
    check("plot.table(1) holds numbers, not dashes", r.table1.length === 1 && /^0\|0/.test(r.table1[0]) && JSON.stringify(r.table3) === '["0","2.00","4.00"]', [r.table1, r.table3]);
    check("Plot.version is a string", r.version === "1.0", r.version);
    check("no errors or warnings", log.length === 0, log);
    await page.close();
  }

  /* ------------------------------------------------ destroy --- */
  {
    const page = await browser.newPage({ viewport: { width: 900, height: 700 } }), log = [];
    watch(page, log);
    await page.addInitScript(() => {
      window.__listeners = 0;
      const add = MediaQueryList.prototype.addEventListener, remove = MediaQueryList.prototype.removeEventListener;
      MediaQueryList.prototype.addEventListener = function () { window.__listeners++; return add.apply(this, arguments); };
      MediaQueryList.prototype.removeEventListener = function () { window.__listeners--; return remove.apply(this, arguments); };
    });
    await page.goto(fixture());
    await page.evaluate(HELPERS);
    const r = await page.evaluate(async () => {
      const state = (c) => ["role", "aria-roledescription", "aria-label", "tabindex"].map((n) => c.getAttribute(n));
      const out = {}, base = window.__listeners;
      const c = fresh(); out.before = state(c);
      for (let i = 0; i < 12; i++) { const p = Plot.create(c, { x: { min: 0, max: 1 } }); p.curve((x) => x, { label: "a" }); if (i === 0) { await drawn(p); out.alive = state(c); } p.destroy(); }
      out.listeners = window.__listeners - base; out.after = state(c); out.live = document.querySelectorAll(".plot-live").length;
      const own = fresh({ tabindex: "-1", "aria-label": "Mine." }), q = Plot.create(own, {}); q.destroy(); out.own = state(own);
      let calls = 0; const p = Plot.create(fresh(), { x: { min: 0, max: 1 } }); p.curve((x) => x, { label: "a" }).onHover(() => calls++); await drawn(p); p.destroy();
      p.canvas.dispatchEvent(new PointerEvent("pointermove", { pointerType: "mouse", clientX: 200, clientY: 200 }));
      p.canvas.dispatchEvent(new PointerEvent("pointerup", { pointerType: "touch", pointerId: 3, clientX: 200, clientY: 200 }));
      out.calls = calls;
      return out;
    });
    check("a living chart is a named image and a keyboard stop", r.alive[0] === "img" && r.alive[1] === "chart" && /^Chart\./.test(r.alive[2]) && r.alive[3] === "0", r.alive);
    check("12 times create and destroy: no listener on the reduced-motion query is left", r.listeners === 0, r.listeners);
    check("destroy() takes role, aria-roledescription, aria-label and tabindex away again", JSON.stringify(r.after) === JSON.stringify(r.before) && r.live === 0, r);
    check("destroy() gives back what the page had set itself", JSON.stringify(r.own) === '[null,null,"Mine.","-1"]', r.own);
    check("after destroy() the canvas no longer reacts to a pointer", r.calls === 0, r.calls);
    check("no errors or warnings", log.length === 0, log);
    await page.close();
  }

  /* ------------------------------------------------ the tokens of the look --- */
  {
    const page = await browser.newPage({ viewport: { width: 900, height: 700 } }), log = [];
    watch(page, log);
    await page.goto(fixture("<style>:root{--stage:#003300;--stage-line:#004400;--laser:#00ff00;--accent:#00dd00}</style>"));
    await page.evaluate(HELPERS);
    const r = await page.evaluate(async () => {
      const c = fresh(), p = Plot.create(c, { x: { min: 0, max: 1 } }); p.curve((x) => x, { label: "a" }); await drawn(p);
      const cs = getComputedStyle(c);
      c.focus(); const key = new KeyboardEvent("keydown", { key: "Tab", bubbles: true }); document.dispatchEvent(key);
      return { alone: c.classList.contains("plot-alone"), background: cs.backgroundImage, shadow: cs.boxShadow, colors: ["laser", "polymer", "white", "teal", "sea"].map((n) => Plot.color(n)) };
    });
    await page.keyboard.press("Tab"); await page.keyboard.press("Shift+Tab");
    const ring = await page.evaluate(() => { const c = document.querySelector("canvas.plot"); c.focus(); return [c.matches(":focus-visible"), getComputedStyle(c).outlineColor, getComputedStyle(c).outlineStyle]; });
    check("a chart that stands alone takes its stage from --stage and --stage-line", r.alone && /rgb\(0, 51, 0\)/.test(r.background) && /rgb\(0, 68, 0\)/.test(r.shadow), r);
    check("the focus ring is the site's: --laser", ring[1] === "rgb(0, 255, 0)" && ring[2] === "solid", ring);
    check("laser and polymer follow the tokens; white, teal and sea are defined in plot.js", /0, 255, 0|#00ff00/.test(r.colors[0]) && /0, 221, 0|#00dd00/.test(r.colors[1]) && r.colors.slice(2).join() === "#e8ebff,#4ad0ba,#1d97a2", r.colors);
    check("no errors or warnings", log.length === 0, log);
    await page.close();
  }

  /* ------------------------------------------------ a finger on a chart (360 px, real touch events) --- */
  {
    const context = await browser.newContext({ viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
    const page = await context.newPage(), log = [];
    watch(page, log);
    await page.goto(URL_OF("tools/demo/plot.html"));
    await page.waitForTimeout(2500);
    const cdp = await context.newCDPSession(page);
    const touch = async (points) => {
      await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: points[0][0], y: points[0][1], id: 1 }] });
      for (let i = 1; i < points.length; i++) { await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: points[i][0], y: points[i][1], id: 1 }] }); await page.waitForTimeout(16); }
      await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      await page.waitForTimeout(500);
    };
    const path12 = (x0, y0, x1, y1) => Array.from({ length: 13 }, (_, i) => [x0 + (x1 - x0) * i / 12, y0 + (y1 - y0) * i / 12]);
    await page.evaluate(() => {
      const c = document.getElementById("layer-plot"), r = c.getBoundingClientRect();
      scrollTo(0, scrollY + r.top - 200);
      window.__ev = []; ["pointerdown", "pointerup", "pointercancel"].forEach((t) => c.addEventListener(t, () => window.__ev.push(t)));
    });
    await page.waitForTimeout(500);
    const state = () => page.evaluate(() => ({ y: Math.round(scrollY), line: document.getElementById("layer-hover").textContent, ev: window.__ev.splice(0).join(",") }));
    const middle = () => page.evaluate(() => { const r = document.getElementById("layer-plot").getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; });
    const idle = /^Point at the chart/, told = /^plot\.onHover/;
    const s0 = await state();
    let m = await middle();
    await touch(path12(m[0], m[1] + 60, m[0], m[1] - 60));
    const s1 = await state();
    check("a finger scrolls the page over a chart: no crosshair, plot.onHover silent", idle.test(s0.line) && s1.y - s0.y > 40 && /pointercancel/.test(s1.ev) && idle.test(s1.line), [s0, s1]);
    m = await middle();
    await touch([[m[0] - 40, m[1]]]);
    const s2 = await state();
    check("a tap sets the crosshair", /pointerup/.test(s2.ev) && told.test(s2.line), s2);
    m = await middle();
    await touch(path12(m[0] - 40, m[1], m[0] + 60, m[1]));
    const s3 = await state();
    check("a horizontal drag moves it, and the page stays", told.test(s3.line) && s3.line !== s2.line && s3.y === s2.y, [s2, s3]);
    m = await middle();
    await touch(path12(m[0], m[1] + 60, m[0], m[1] - 60));
    const s4 = await state();
    check("scrolling again leaves the crosshair where the finger had put it", s4.y - s3.y > 40 && s4.line === s3.line, [s3, s4]);
    check("the demo page on a phone: no errors or warnings", log.length === 0, log);
    await context.close();
  }

  await browser.close();
  console.log("\n" + passed + " passed, " + failed + " failed");
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
