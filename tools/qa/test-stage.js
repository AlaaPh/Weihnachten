/* Tests of the 3D stage (assets/stage3d.js) in headless Chromium, from file://.
 *
 *   node tools/qa/test-stage.js            (from any folder; needs playwright)
 *
 * What a reviewer once found wrong and must stay right: dispose() gives the WebGL context back
 * (a page may hold about 16), the canvas has a name for screen readers, the stub without WebGL
 * carries the documented properties, reduced motion means no gliding, dispose() leaves the canvas
 * as it was found, and the colours of the overlay follow the tokens of assets/style.css.
 * Headless Chromium draws WebGL in software, so the canvases are small and every wait is for a
 * condition. One line per check, then the count; the exit code is 1 when a check failed.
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
  // (the software renderer of headless Chromium complains about its own speed: not ours)
  page.on("console", (m) => { if ((m.type() === "error" || m.type() === "warning") && !/GL Driver Message/.test(m.text())) log.push(m.type() + ": " + m.text()); });
  page.on("pageerror", (e) => log.push("pageerror: " + e.message));
  page.on("requestfailed", (r) => log.push("request failed: " + r.url()));
}
function fixture(extraHead) {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "stage-")), "fixture.html");
  fs.writeFileSync(file, [
    "<!doctype html><html lang=en><head><meta charset=utf-8><title>stage fixture</title>",
    '<link rel="stylesheet" href="' + URL_OF("assets/style.css") + '">', extraHead || "",
    "<style>.animation{width:300px;margin:6px}canvas{height:120px}</style></head><body><main id=main>",
    '<div class="animation"><canvas id="scene"></canvas></div><div id="spare"></div></main>',
    '<script src="' + URL_OF("assets/common.js") + '"></script>',
    '<script src="' + URL_OF("assets/stage3d.js") + '"></script>',
    "</body></html>",
  ].join("\n"));
  return "file://" + file.split(path.sep).join("/");
}
// helpers that run inside the page
const HELPERS = `
  window.wait = (ms) => new Promise((r) => setTimeout(r, ms));
  window.until = async (f, ms) => { const end = performance.now() + (ms || 8000); while (performance.now() < end) { if (f()) return true; await wait(20); } return false; };
  window.fresh = (attrs) => { const box = document.createElement("div"); box.className = "animation"; const c = document.createElement("canvas"); Object.keys(attrs || {}).forEach((k) => c.setAttribute(k, attrs[k])); box.appendChild(c); document.getElementById("spare").appendChild(box); return c; };
  window.state = (c) => ({ role: c.getAttribute("role"), label: c.getAttribute("aria-label"), tab: c.getAttribute("tabindex"), aspect: c.style.aspectRatio, cls: c.className, parent: c.parentNode.className });
`;

(async () => {
  const browser = await chromium.launch();

  /* ------------------------------------------------ the WebGL context is given back --- */
  {
    const page = await browser.newPage({ viewport: { width: 900, height: 700 } }), log = [];
    watch(page, log);
    await page.goto(fixture());
    await page.evaluate(HELPERS);
    const r = await page.evaluate(async () => {
      const out = {};
      const A = await Stage3D.create("scene", {}); A.substrate();
      let lostA = 0; A.canvas.addEventListener("webglcontextlost", () => lostA++);
      await until(() => A._shown);
      const gls = [];
      for (let i = 0; i < 20; i++) {                       // twenty stages on canvases that stay in the page
        const s = await Stage3D.create(fresh(), {}); s.substrate();
        await until(() => s._shown, 4000);
        gls.push(s.renderer.getContext());
        s.dispose();
        await wait(10);
      }
      await wait(300);
      out.lostA = lostA; out.aLost = A.renderer.getContext().isContextLost();
      out.given = gls.filter((gl) => gl.isContextLost()).length;

      // the same canvas again and again, also without waiting after dispose()
      const c = fresh(); out.reuse = [];
      for (let i = 0; i < 4; i++) {
        const s = await Stage3D.create(c, {}); s.substrate();
        out.reuse.push(s.webgl === true && !s.renderer.getContext().isContextLost() && await until(() => s._shown, 6000));
        s.dispose();
        if (i === 1) await wait(200);                      // once with a pause, otherwise at once
      }
      out.afterReuse = state(c);
      out.aStill = !A.renderer.getContext().isContextLost();
      return out;
    });
    check("20 stages made and disposed on other canvases: the live stage keeps its context", r.lostA === 0 && r.aLost === false && r.aStill, r);
    check("dispose() gives the WebGL context back (20 of 20 lost on purpose)", r.given === 20, r.given);
    check("no 'Too many active WebGL contexts' warning", !log.some((l) => /Too many active WebGL contexts/.test(l)), log);
    check("a new stage can be made on a disposed canvas, four times, with a picture", r.reuse.length === 4 && r.reuse.every(Boolean), r.reuse);
    check("no errors or warnings on the way", log.length === 0, log);
    await page.close();
  }

  /* ------------------------------------------------ the name of the picture, and dispose --- */
  {
    const page = await browser.newPage({ viewport: { width: 900, height: 700 } }), log = [];
    watch(page, log);
    await page.goto(fixture());
    await page.evaluate(HELPERS);
    const r = await page.evaluate(async () => {
      const out = {};
      const c1 = fresh(); out.before = state(c1);
      const s1 = await Stage3D.create(c1, {}); out.plain = state(c1);
      s1.describe("A woodpile of eight layers."); out.described = state(c1).label;
      s1.dispose(); out.after = state(c1);

      const c2 = fresh(); const s2 = await Stage3D.create(c2, { label: "Two lines that merge", orbit: false }); out.fixed = state(c2);
      s2.dispose(); out.fixedAfter = state(c2);

      const c3 = fresh({ "aria-label": "Given by the page.", tabindex: "-1", role: "figure", style: "aspect-ratio: 3 / 1" });
      const s3 = await Stage3D.create(c3, {}); out.own = state(c3);
      s3.dispose(); out.ownAfter = state(c3);

      // a canvas used with orbit, then again without: no focus stop is left behind
      const c4 = fresh(); (await Stage3D.create(c4, {})).dispose();
      const s4 = await Stage3D.create(c4, { orbit: false }); out.second = state(c4); s4.dispose();
      return out;
    });
    check("a stage is an image with a name that tells the keys", r.plain.role === "img" && /^3D picture\. Arrow keys turn it, \+ and - zoom, 0 resets\.$/.test(r.plain.label) && r.plain.tab === "0", r.plain);
    check("stage.describe(text) names it, keys added", r.described === "A woodpile of eight layers. Arrow keys turn it, + and - zoom, 0 resets.", r.described);
    check("options.label names it; without orbit no keys and no focus stop", r.fixed.role === "img" && r.fixed.label === "Two lines that merge" && r.fixed.tab === null, r.fixed);
    check("an aria-label and a tabindex of the page are kept", /^Given by the page\. Arrow keys/.test(r.own.label) && r.own.tab === "-1" && r.own.aspect === "3 / 1", r.own);
    const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    check("dispose() leaves the canvas as it was found (role, aria-label, tabindex, shape, class, parent)", same(r.after, r.before) && same(r.fixedAfter, r.before), [r.before, r.after, r.fixedAfter]);
    check("dispose() gives back what the page had set itself", r.ownAfter.role === "figure" && r.ownAfter.label === "Given by the page." && r.ownAfter.tab === "-1" && r.ownAfter.aspect === "3 / 1", r.ownAfter);
    check("re-used with orbit: false, the canvas is no focus stop", r.second.tab === null, r.second);
    check("no errors or warnings", log.length === 0, log);
    await page.close();
  }

  /* ------------------------------------------------ gliding, and reduced motion --- */
  for (const reduced of [false, true]) {
    const context = await browser.newContext({ viewport: { width: 900, height: 700 }, reducedMotion: reduced ? "reduce" : "no-preference" });
    const page = await context.newPage(), log = [];
    watch(page, log);
    await page.goto(fixture());
    await page.evaluate(HELPERS);
    const r = await page.evaluate(async () => {
      const s = await Stage3D.create("scene", { azimuth: 30 }); s.substrate();
      await until(() => s._shown);
      const seen = [];
      s.onDraw(() => seen.push(+s.view.azimuth.toFixed(2)));
      s.setView({ azimuth: 120, size: 20 });
      const atOnce = s.view.azimuth;
      await until(() => Math.abs(s.view.azimuth - 120) < 1e-6 && !s._moving, 6000);
      await wait(100);
      const fromSet = seen.slice(); seen.length = 0;
      s.canvas.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true, cancelable: true }));
      await until(() => Math.abs(s.view.azimuth - 128) < 1e-6 && !s._moving, 6000);
      await wait(100);
      return { atOnce, fromSet, fromKey: seen.slice(), end: s.view.azimuth, paused: !s.playing };
    });
    const between = (list, a, b) => list.filter((v) => v > a + 0.01 && v < b - 0.01);
    if (reduced) {
      check("reduced motion: setView jumps (no picture in between)", r.atOnce === 120 && between(r.fromSet, 30, 120).length === 0, r);
      check("reduced motion: a key turns the scene in one step", r.end === 128 && between(r.fromKey, 120, 128).length === 0, r.fromKey);
    } else {
      check("normally setView glides", r.atOnce === 30 && between(r.fromSet, 30, 120).length > 0 && r.end === 128, r);
    }
    check((reduced ? "reduced motion" : "normal motion") + ": no errors or warnings", log.length === 0, log);
    await context.close();
  }

  /* ------------------------------------------------ zoomBy: zoom buttons of a page --- */
  // (what the wheel and the + and - keys do, for a page that draws its own buttons: the print player)
  {
    const page = await browser.newPage({ viewport: { width: 900, height: 700 } }), log = [];
    watch(page, log);
    await page.goto(fixture());
    await page.evaluate(HELPERS);
    const r = await page.evaluate(async () => {
      const s = await Stage3D.create("scene", { azimuth: 30, orbit: { minZoom: 0.5, maxZoom: 3 } }); s.substrate();
      await until(() => s._shown && !s._moving);
      const out = { returns: s.zoomBy(1.25) === s, goal: s.goal.zoom, atOnce: s.view.zoom };
      await until(() => Math.abs(s.view.zoom - 1.25) < 1e-6 && !s._moving, 6000);
      out.glided = s.view.zoom; out.azimuth = s.view.azimuth;
      s.zoomBy(0.8); out.back = s.goal.zoom;
      for (let i = 0; i < 12; i++) s.zoomBy(1.25); out.max = s.goal.zoom;
      for (let i = 0; i < 24; i++) s.zoomBy(0.8); out.min = s.goal.zoom;
      s.zoomBy(0); s.zoomBy(-2); s.zoomBy(NaN); s.zoomBy(); out.nonsense = s.goal.zoom;      // nothing happens
      s.resetView(); out.reset = s.goal.zoom;
      // a stage without orbit has no limits of its own: the default ones hold
      const fixed = await Stage3D.create(fresh(), { orbit: false }); fixed.substrate();
      for (let i = 0; i < 20; i++) fixed.zoomBy(2); out.fixedMax = fixed.goal.zoom;
      fixed.dispose();
      return out;
    });
    check("zoomBy(1.25) sets the goal to 1.25 times the zoom, glides there and returns the stage", r.returns && r.goal === 1.25 && r.atOnce === 1 && Math.abs(r.glided - 1.25) < 1e-6 && r.azimuth === 30, r);
    check("zoomBy stays inside the zoom limits of the orbit (0.5 to 3 here) and ignores a factor that is no positive number",
      Math.abs(r.back - 1) < 1e-9 && r.max === 3 && r.min === 0.5 && r.nonsense === 0.5 && r.reset === 1 && r.fixedMax === 8, r);
    check("zoomBy: no errors or warnings", log.length === 0, log);
    await page.close();
  }

  /* ------------------------------------------------ slow pictures: the cost of one, and the quality steps --- */
  // (a scene that takes seconds to draw must step down after one or two pictures, not never)
  {
    const page = await browser.newPage({ viewport: { width: 900, height: 700 } }), log = [];
    watch(page, log);
    await page.goto(fixture());
    await page.evaluate(HELPERS);
    const r = await page.evaluate(async () => {
      const s = await Stage3D.create("scene", { azimuth: 30 }); s.substrate();
      await until(() => s._shown && !s._moving);
      const out = {};
      await until(() => s.drawMs > 0, 4000);
      await new Promise((res) => setTimeout(res, 250));           // (the stage rests: the cost of its last picture is known)
      // (every later picture is written down as it is measured: a stage may draw more than one after invalidate())
      const first = out.cost = s.drawMs, seen = []; let cur = first;
      Object.defineProperty(s, "drawMs", { configurable: true, get() { return cur; }, set(v) { seen.push([v, s.drawMsBefore]); cur = v; } });
      s.invalidate(); await until(() => seen.length > 0, 4000);
      out.two = [seen.length > 0 && seen.every((e) => e[0] > 0), seen.length > 0 && seen.every((e, i) => e[1] === (i ? seen[i - 1][0] : first))];
      delete s.drawMs; s.drawMs = cur;
      // rest(): a request for a picture that was not drawn yet is taken back; the next request is drawn
      // (first the stage comes to rest: its view has glided in, and no picture is drawn for a while)
      let pictures = 0; const draw = s._render; s._render = function () { pictures++; return draw.apply(this, arguments); };
      await until(() => !(s._glide > 0) && !s._moving, 6000);
      for (let last = -1; last !== pictures;) { last = pictures; await new Promise((res) => setTimeout(res, 300)); }
      pictures = 0;
      s.invalidate(); const same = s.rest() === s; await new Promise((res) => setTimeout(res, 300)); const held = pictures;
      // ... and with what asked() gave before, also the redraw that a label asked for since then
      const before = s.asked(), note = s.label([0, 0, 0], "a label"); note.show(false);
      const wanted = s.asked(); s.rest(before); await new Promise((res) => setTimeout(res, 300)); const heldToo = pictures;
      s.invalidate(); await until(() => pictures > heldToo, 3000); out.rest = [same, held, pictures, before, wanted, heldToo];
      s._render = draw;
      // the rule of _pace, fed with times: twelve pictures of 60 ms, or two of 1.5 s, or one of 3 s, take one step down
      const steps = (list) => { s._level = 0; s._slow = 0; let n = 0; for (const ms of list) { n++; s._pace(ms); if (s._level > 0) break; } const got = [s._level, n]; s._level = 0; s._slow = 0; return got; };
      out.sixty = steps(new Array(20).fill(60)); out.fast = steps(new Array(40).fill(16));
      out.slow = steps([1500, 1500, 1500]); out.verySlow = steps([3000, 3000]);
      out.mixed = steps([60, 16, 60, 16, 60, 16, 60, 16, 60, 16, 60, 16, 60, 16, 60, 16, 60, 16, 60, 16, 60, 16]);
      // quality "high" never steps down
      const hi = await Stage3D.create(fresh(), { quality: "high" }); hi.substrate(); await until(() => hi._shown);
      hi._pace(5000); hi._pace(5000); out.high = hi._level;
      hi.drawMs = hi.drawMsBefore = 5000; hi._weigh(); hi.smooth(false); out.highRough = hi._rough; hi.dispose();
      // a step alone asks for no picture: the next one that is drawn anyway is the simpler one
      s._redraw = s._dirty = false; s._level = 0; s._slow = 0; s._pace(5000); out.quiet = [s._level, s._redraw, s._dirty];
      s._level = 0; s._slow = 0;
      // the smooth edges: left out for a scene of which two pictures in a row took more than a second each, and back with the next scene
      const edges = async (before, last) => { s.drawMsBefore = before; s.drawMs = last; s._weigh(); const said = s._rough; let drew = false; s.onDraw(() => { drew = true; }); await until(() => drew, 4000); return [said, s.pipeline.main.samples]; };
      out.full = s.pipeline.samples; out.edges = [await edges(5000, 900), await edges(1100, 1200), await edges(20, 20)];
      s.reset({}); s.substrate(); out.edges.push(await edges(5000, 20));
      // ... and a page can ask for it (stage.smooth)
      const same2 = s.smooth(false) === s, off = await edges(20, 20); s.smooth(true); out.asked = [same2, off, await edges(20, 20)];
      // a page that was hidden: the gap is not the time of a picture
      s._last = 123; s._onHidden(); out.hidden = s._last;
      s.dispose();
      return out;
    });
    check("stage.drawMs is what the last picture cost (" + Math.round(r.cost) + " ms here), and with every new picture drawMsBefore takes the number of the one before",
      r.cost > 0 && r.cost < 60000 && r.two[0] && r.two[1], r);
    check("stage.rest() takes back a request for a picture that was not drawn yet and returns the stage; the next request is drawn", r.rest[0] && r.rest[1] === 0 && r.rest[2] >= 1, r.rest);
    check("... and with what stage.asked() gave before the changes, also the redraw that a label asked for since then", r.rest[3] === false && r.rest[4] === true && r.rest[5] === 0, r.rest);
    check("a dozen pictures of 60 ms take one quality step down; fast pictures and a mix of fast and slow ones none",
      r.sixty[0] === 1 && r.sixty[1] === 12 && r.fast[0] === 0 && r.mixed[0] === 0, [r.sixty, r.fast, r.mixed]);
    check("pictures that take seconds step down after one or two (a quarter of a second counts as one picture of the dozen), quality \"high\" never",
      r.slow[0] === 1 && r.slow[1] === 2 && r.verySlow[0] === 1 && r.verySlow[1] === 1 && r.high === 0, [r.slow, r.verySlow, r.high]);
    check("a quality step alone asks for no picture (a scene that rests was drawn already, and for a slow one a second picture costs seconds)",
      r.quiet[0] === 1 && r.quiet[1] === false && r.quiet[2] === false, r.quiet);
    const smooth = [false, r.full];
    check("two pictures in a row of more than a second each: the scene goes on without smooth edges, until the next scene; one slow picture alone changes nothing, quality \"high\" never does (" + r.full + " samples)",
      JSON.stringify(r.edges) === JSON.stringify([smooth, [true, 0], [true, 0], smooth]) && r.highRough === false, [r.edges, r.full, r.highRough]);
    check("stage.smooth(false) does the same on demand, smooth(true) takes it back", JSON.stringify(r.asked) === JSON.stringify([true, [true, 0], smooth]), r.asked);
    check("a page that was hidden does not count the gap as a slow picture", r.hidden === null, r.hidden);
    check("slow pictures: no errors or warnings", log.length === 0, log);
    await page.close();
  }

  /* ------------------------------------------------ without WebGL --- */
  {
    const page = await browser.newPage({ viewport: { width: 900, height: 700 } }), log = [];
    watch(page, log);
    await page.addInitScript(() => {
      const real = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (type) { return /webgl/.test(type) ? null : real.apply(this, arguments); };
    });
    await page.goto(fixture());
    await page.evaluate(HELPERS);
    const r = await page.evaluate(async () => {
      const out = {}, T = (k, f) => { try { out[k] = f(); } catch (e) { out[k] = "THROWS " + e.message; } };
      const c = fresh(); out.before = state(c);
      const s = await Stage3D.create(c, { label: "A woodpile.", target: [1, 2, 3] });
      out.webgl = s.webgl; out.named = state(c);
      T("over", () => { const mark = document.createElement("i"); s.over.appendChild(mark); return s.over.tagName + " " + s.over.isConnected + " " + s.over.children.length; });
      T("wrap", () => s.wrap);
      T("px", () => s.pxPerUnit);
      T("view", () => [s.view.azimuth, s.view.zoom, s.view.target, s.home.elevation, s.look.bloom, s.units, typeof s.options]);
      T("overlay", () => { s.onDraw(() => {}); const at = s.project([0, 0, 0]); return at.visible === false && at.x * s.pxPerUnit === 0; });
      T("kit", () => { const l = s.lines({}); l.add([0, 0, 0], [1, 0, 0]).toString; s.laser().focusAt(l.pointAt(1)).setPower(1); s.label([0, 0, 0], "x").set("y"); return s.setView({ zoom: 2 }) === s && s.zoomBy(1.25) === s && s.describe("Now a lattice.") === s; });
      out.described = state(c).label;
      T("dispose", () => { s.dispose(); return true; });
      out.after = state(c);
      return out;
    });
    check("without WebGL: a stub, the canvas named with the page's sentence and the notice", r.webgl === false && r.named.role === "img" && /^A woodpile\. This picture is drawn in 3D with WebGL/.test(r.named.label), r.named);
    check("the stub has stage.over (a <div> in no page), wrap null, pxPerUnit 0", r.over === "DIV false 1" && r.wrap === null && r.px === 0, r);
    check("the stub has view, home, look, units and options", JSON.stringify(r.view) === JSON.stringify([30, 1, [1, 2, 3], 22, 0, "µm", "object"]), r.view);
    check("an overlay written for the real stage runs through", r.overlay === true && r.kit === true, r);
    check("stub.describe names the canvas", /^Now a lattice\. This picture is drawn in 3D/.test(r.described), r.described);
    check("stub.dispose leaves the canvas as it was found", r.dispose === true && JSON.stringify(r.after) === JSON.stringify(r.before), [r.before, r.after]);
    check("without WebGL: no errors or warnings", log.length === 0, log);
    await page.close();
  }

  /* ------------------------------------------------ colours from the tokens, and the numbers --- */
  {
    const page = await browser.newPage({ viewport: { width: 900, height: 700 } }), log = [];
    watch(page, log);
    await page.goto(fixture("<style>:root{--ink:#00ff00;--mute:#00ee00;--accent:#00dd00;--stage:#003300}</style>"));
    await page.evaluate(HELPERS);
    const r = await page.evaluate(async () => {
      const s = await Stage3D.create("scene", {}); s.substrate();
      const l = s.label([0, 0, 0], "a label"); s.status("status");
      const small = document.createElement("small"); l.node.appendChild(small);
      await until(() => s._shown);
      const cs = (n, pseudo) => getComputedStyle(n, pseudo);
      const laser = s.laser(), lines = s.lines();
      return { label: cs(l.node).color, shadow: cs(l.node).textShadow, small: cs(small).color, status: cs(s._status).color, dot: cs(s._status, "::before").backgroundColor,
        voxel14: Stage3D.voxelSize({ na: 1.4, n: 1.52 }), voxel05: Stage3D.voxelSize({ na: 0.5, n: 1.52 }), laser: laser.voxel, lines: [lines.width, lines.height],
        cone: [Stage3D.coneAngle(1.4, 1.52), Stage3D.coneAngle(0.5, 1)], version: Stage3D.version };
    });
    check("labels, status and scale bar take --ink, --mute, --accent and --stage from the page",
      /^(rgba?\(0, 255, 0|color\(srgb 0 1 0)/.test(r.label) && /^(rgba?\(0, 255, 0|color\(srgb 0 1 0)/.test(r.status) && /rgb\(0, 51, 0\)/.test(r.shadow) && r.small === "rgb(0, 238, 0)" && r.dot === "rgb(0, 221, 0)", r);
    const near = (a, b, tol) => Math.abs(a - b) <= tol;
    check("Stage3D.voxelSize: 0.22 x 0.53 um at NA 1.4, 0.59 x 5.8 um at NA 0.5 (n = 1.52, 780 nm)",
      near(r.voxel14[0], 0.22, 0.005) && near(r.voxel14[1], 0.53, 0.005) && near(r.voxel05[0], 0.59, 0.005) && near(r.voxel05[1], 5.8, 0.05), [r.voxel14, r.voxel05]);
    check("the drawing default of laser and lines is unchanged: 0.26 x 0.62, taller than wide", r.laser[0] === 0.26 && r.laser[1] === 0.62 && r.lines[0] === 0.26 && r.lines[1] === 0.62, r);
    check("the cone is real: 67 degrees for NA 1.4 in n = 1.52, 30 degrees for NA 0.5 in air", near(r.cone[0], 67.08, 0.01) && near(r.cone[1], 30, 1e-9), r.cone);
    check("Stage3D.version is a string", r.version === "1.0", r.version);
    check("no errors or warnings", log.length === 0, log);
    await page.close();
  }

  /* ------------------------------------------------ reset(): another scene on the same stage --- */
  {
    const page = await browser.newPage({ viewport: { width: 700, height: 500 } }), log = [];
    watch(page, log);
    await page.goto(fixture());
    const r = await page.evaluate(async () => {
      const wait = (test, ms) => new Promise((resolve) => { const t0 = performance.now(); (function again() { if (test()) resolve(true); else if (performance.now() - t0 > (ms || 8000)) resolve(false); else setTimeout(again, 20); })(); });
      const c = document.getElementById("scene"), out = {};
      const s = await Stage3D.create(c, { size: 4, label: "First scene.", paused: true });
      const gl = s.renderer.getContext(); let lost = 0, frames = 0;
      c.addEventListener("webglcontextlost", () => lost++);
      const build = (n) => { s.substrate({ size: 4 }); const l = s.lines({}); for (let i = 0; i < n; i++) l.add([-1, i * 0.3, 0.3], [1, i * 0.3, 0.3]); s.laser({}); s.label([0, 0, 1], "a label"); s.onFrame(() => { frames++; }); };
      build(3);
      await wait(() => s._shown && frames > 0);
      const info = () => [s.scene.children.length, s.renderer.info.programs.length, s.renderer.info.memory.geometries, s._labels.length, s._frame.length, s.over.querySelectorAll(".s3d-label").length];
      const before = info(); let programs = null;
      out.counts = [];
      for (let k = 0; k < 4; k++) {
        const was = frames;
        s.reset({ size: [6 + k, 2], target: [1, 0, 0.5], azimuth: 10 + k, elevation: 30, zoom: 1.5, label: "Scene " + k + "." });
        out.emptyAtOnce = (out.emptyAtOnce !== false) && s.scene.children.length === 2 && s._labels.length === 0 && s._frame.length === 0;
        build(3);
        await wait(() => frames > was && !(s._trash || []).length);
        out.counts.push(info());
        if (k === 1) programs = s.renderer.info.programs.slice();       // (the very first scene may use one more variant of the depth shader)
      }
      out.before = before;
      out.samePrograms = s.renderer.info.programs.length === programs.length && s.renderer.info.programs.every((p) => programs.indexOf(p) >= 0);
      out.sameContext = s.renderer.getContext() === gl && lost === 0 && !gl.isContextLost();
      out.view = [s.home.azimuth, s.home.elevation, s.home.zoom, s.home.target.toArray(), s.view.azimuth, s.goal.azimuth, s.radius, s.key.target.position.toArray()];
      out.label = c.getAttribute("aria-label"); out.time = s.time; out.playing = s.playing;
      s.dispose();
      out.disposed = c.getAttribute("aria-label");
      return out;
    });
    check("reset() empties the stage at once: only the lamp is left, no labels, no callbacks", r.emptyAtOnce === true, r);
    check("the same scene built again after reset(): as many objects, geometries, labels and callbacks as before, nothing piles up", r.counts.every((c, k) => c.every((n, i) => n === r.before[i] || (i === 1 && k === 0 && n <= r.before[i] + 1))), [r.before, r.counts]);
    check("reset() keeps the WebGL context and the compiled shader programs", r.sameContext && r.samePrograms, [r.sameContext, r.samePrograms]);
    check("reset() takes the new view: size, target, azimuth, elevation, zoom, and the lamp follows the target", r.view[0] === 13 && r.view[1] === 30 && r.view[2] === 1.5 && r.view[3][0] === 1 && r.view[4] === 13 && r.view[5] === 13 && Math.abs(r.view[6] - Math.hypot(4.5, 1)) < 1e-9 && r.view[7][0] === 1, r.view);
    check("reset() names the picture anew and starts the clock at 0, still paused", /^Scene 3\./.test(r.label || "") && r.time === 0 && r.playing === false, [r.label, r.time, r.playing]);
    check("reset(): no errors or warnings", log.length === 0, log);
    await page.close();
  }

  /* ------------------------------------------------ the demo page --- */
  {
    const page = await browser.newPage({ viewport: { width: 1100, height: 800 } }), log = [];
    watch(page, log);
    await page.goto(URL_OF("tools/demo/stage3d.html"));
    await page.waitForFunction(() => window.demo && ["woodpile", "objectives", "dose", "lattice", "helices"].every((k) => window.demo[k]), null, { timeout: 60000 });
    const r = await page.evaluate(() => Array.from(document.querySelectorAll("main canvas")).map((c) => ({ id: c.id, role: c.getAttribute("role"), label: c.getAttribute("aria-label"), tab: c.getAttribute("tabindex") })));
    check("the five demo scenes are named images", r.length === 5 && r.every((c) => c.role === "img" && c.label.length > 60 && !/^3D picture/.test(c.label) && /Arrow keys turn it/.test(c.label) && c.tab === "0"), r);
    const text = await page.evaluate(() => document.querySelector("main").innerText);
    check("the demo says which numbers were not read at a source", /2 mm[^.]*not read at a source/.test(text) && /not read at the source: the lattice constant \(2 µm\), the pitch/.test(text), "");
    check("the demo page: no errors or warnings", log.length === 0, log);
    await page.close();
  }

  await browser.close();
  console.log("\n" + passed + " passed, " + failed + " failed");
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
