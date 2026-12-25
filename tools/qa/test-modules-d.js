/* Tests of the course modules in folders 02, 06 and 09 (modules 2, 6 and 10; the numbers below are
 * folder numbers) (their hand-made 3D scenes and controls) in headless
 * Chromium, from file://.
 *
 *   node tools/qa/test-modules-d.js            (from any folder; needs playwright)
 *   node tools/qa/test-modules-d.js --shots    also writes small pictures into the temp folder
 *
 * For every module: 1280 and 390 px wide, light and dark, with reduced motion, and with WebGL
 * taken away: no console errors, no failed requests, no sideways scroll, the pictures have names.
 * Then every control: the numbers the page shows are compared with PrintSim (asked in the page,
 * by another path than the page's own script takes) or with a formula computed here, never with
 * numbers copied from the page. The link to the print lab must decode to a script that GWL.run
 * accepts. One line per check, then the count; the exit code is 1 when a check failed.
 * Headless Chromium draws WebGL in software, so every wait is for a condition.
 */
const { chromium } = require("playwright");
const fs = require("fs"), os = require("os"), path = require("path");

const ROOT = path.resolve(__dirname, "..", "..");
const URL_OF = (rel) => "file://" + path.join(ROOT, rel).split(path.sep).join("/");
const SHOTS = process.argv[2] === "--shots" ? fs.mkdtempSync(path.join(os.tmpdir(), "modules-d-")) : null;   // pictures only on request, only in the temp folder
const MODULES = { m02: "modules/02-two-photon-absorption/index.html", m06: "modules/06-setup/index.html", m09: "modules/09-immersion/index.html" };
const GWL_JS = path.join(ROOT, "assets", "lab", "gwl.js"), SIM_JS = path.join(ROOT, "assets", "lab", "sim.js");

let passed = 0, failed = 0;
function check(name, ok, detail) {
  if (ok) { passed++; console.log("ok    " + name); }
  else { failed++; console.log("FAIL  " + name + (detail !== undefined ? "   -> " + (typeof detail === "string" ? detail : JSON.stringify(detail)) : "")); }
}
const near = (a, b, tol) => Math.abs(a - b) <= (tol === undefined ? 1e-9 : tol);
const plain = (text) => String(text).replace(/\u00a0/g, " ");
const num = (text, re) => { const m = plain(text).match(re); return m ? Number(m[1]) : NaN; };
const deg = (x) => (Math.asin(x) * 180) / Math.PI;

function watch(page, log) {
  // (the software renderer of headless Chromium complains about its own speed: not ours)
  page.on("console", (m) => { if (m.type() === "error" && !/GL Driver Message/.test(m.text())) log.push("console: " + m.text()); });
  page.on("pageerror", (e) => log.push("pageerror: " + e.message));
  page.on("requestfailed", (r) => log.push("request failed: " + r.url()));
}
// WebGL taken away, as in a browser that has none
const NO_WEBGL = () => {
  const real = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (kind) { return /webgl/i.test(String(kind)) ? null : real.apply(this, arguments); };
  window.WebGLRenderingContext = undefined; window.WebGL2RenderingContext = undefined;
};
async function open(browser, key, o) {
  o = o || {};
  const ctx = await browser.newContext({ viewport: { width: o.width || 1280, height: 900 }, colorScheme: o.scheme || "dark",
    reducedMotion: o.reduced ? "reduce" : "no-preference", hasTouch: !!o.touch });
  if (o.noWebgl) await ctx.addInitScript(NO_WEBGL);
  const page = await ctx.newPage(), log = [];
  watch(page, log);
  await page.goto(URL_OF(MODULES[key]));
  await page.waitForFunction(() => window.DLWModule && window.DLWModule.stage, null, { timeout: 30000 });
  // the simulator and the interpreter, for the numbers this test asks for itself (a page may not load them)
  if (!(await page.evaluate(() => !!window.PrintSim))) await page.addScriptTag({ path: SIM_JS });
  if (!(await page.evaluate(() => !!window.GWL))) await page.addScriptTag({ path: GWL_JS });
  return { ctx, page, log, close: () => ctx.close() };
}
const sideways = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const names = (page) => page.evaluate(() => Array.from(document.querySelectorAll("main .animation canvas")).map((c) => ({
  id: c.id, role: c.getAttribute("role"), name: c.getAttribute("aria-label") || "", touch: getComputedStyle(c).touchAction })));
// set a range input as a visitor does (the page listens to "input")
const slide = (page, id, value) => page.evaluate(([id, value]) => { const s = document.getElementById(id); s.value = value; s.dispatchEvent(new Event("input", { bubbles: true })); }, [id, value]);
const text = (page, id) => page.evaluate((id) => document.getElementById(id).textContent, id).then(plain);
// one picture has been drawn after the last change (the stage draws on demand)
const drawn = (page) => page.evaluate(() => new Promise((done) => { window.DLWModule.stage.invalidate(); requestAnimationFrame(() => requestAnimationFrame(() => done())); }));
// show the moment t of the animation, paused
const moment = async (page, t) => { await page.evaluate((t) => { const s = window.DLWModule.stage; s.pause(); s.setTime(t); }, t); await drawn(page); await drawn(page); };
// the link to the print lab, decoded as assets/lab/lab.js decodes it, and run by the interpreter
const labJob = (page) => page.evaluate(() => {
  const a = document.getElementById("open-lab"), href = a.getAttribute("href"), hash = href.slice(href.indexOf("#") + 1), q = {};
  hash.split("&").forEach((part) => { const i = part.indexOf("="); if (i > 0) q[part.slice(0, i)] = part.slice(i + 1); });
  const b64 = (q.script || "").replace(/-/g, "+").replace(/_/g, "/"), bin = atob(b64 + "===".slice((b64.length + 3) % 4));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const script = new TextDecoder("utf-8", { fatal: true }).decode(bytes), result = window.GWL.run(script);
  const job = window.PrintSim.plan(result.events, { objective: q.objective, resist: q.resist });
  return { path: href.slice(0, href.indexOf("#")), script, objective: q.objective, resist: q.resist, ok: result.ok !== false, same: script === window.DLWModule.script,
    problems: (result.problems || []).filter((p) => p.level === "error" || p.level === "warning").map((p) => p.level + " line " + p.line + ": " + p.message),
    segments: job.segments.length, dots: job.dots.length, counts: job.counts, findings: job.findings.map((f) => f.level + ": " + f.message),
    dotPowers: job.dots.map((d) => d.power), dotExposure: job.dots[0] ? job.dots[0].exposure : null, scans: result.events.filter((e) => e.type === "path").map((e) => e.scan), speeds: job.segments.map((s) => s.speed), powers: job.segments.map((s) => s.power) };
});
async function checkLab(page, label, objective) {
  const lab = await labJob(page);
  check(label + ": the lab link leads to lab/index.html with objective and resist", /lab\/index\.html$/.test(lab.path) && fs.existsSync(path.join(ROOT, "lab", "index.html")) && lab.objective === objective && lab.resist === "ip-dip", [lab.path, lab.objective, lab.resist]);
  check(label + ": the script of the lab link runs in GWL.run without errors or warnings", lab.ok && lab.problems.length === 0 && lab.segments + lab.dots > 0 && lab.same, lab.problems);
  return lab;
}

/* ------------------------------------------------------------------ layouts and themes --- */
async function layouts(browser) {
  for (const key of Object.keys(MODULES)) {
    for (const [width, scheme] of [[1280, "light"], [1280, "dark"], [390, "light"], [390, "dark"]]) {
      const label = key + " " + width + " " + scheme, v = await open(browser, key, { width, scheme, touch: width < 500 });
      await v.page.waitForTimeout(700);
      check(label + ": no console errors, no failed requests", v.log.length === 0, v.log);
      const over = await sideways(v.page);
      check(label + ": no sideways scroll", over <= 0, over);
      const canvases = await names(v.page);
      check(label + ": every canvas is an image with a name", canvases.length >= 1 && canvases.every((c) => c.role === "img" && c.name.length > 40), canvases);
      check(label + ": a vertical swipe over a picture scrolls the page (touch-action: pan-y)", canvases.every((c) => /pan-y/.test(c.touch)), canvases.map((c) => c.touch));
      const box = await v.page.evaluate(() => { const b = document.querySelector("main .animation"), s = getComputedStyle(b); return { scheme: s.colorScheme, fits: b.scrollWidth <= b.clientWidth + 1, stages: document.querySelectorAll("main .s3d").length }; });
      check(label + ": the stage is dark, nothing sticks out of it, and the page has one 3D stage", /dark/.test(box.scheme) && box.fits && box.stages === 1, box);
      // the labels of the picture stay inside it and do not lie on each other
      await v.page.evaluate(() => { const s = window.DLWModule.stage; s.pause(); s.setTime(window.DLWModule.data ? window.DLWModule.data.end : 0); });
      await drawn(v.page); await v.page.waitForTimeout(250);
      const labels = await v.page.evaluate(() => {
        const wrap = document.querySelector("main .s3d"), box = wrap.getBoundingClientRect();
        const seen = (e) => { for (let x = e; x && x !== wrap; x = x.parentElement) { const s = getComputedStyle(x); if (s.display === "none" || s.visibility === "hidden" || Number(s.opacity) < 0.1) return false; } return e.getBoundingClientRect().width > 0; };
        const rects = Array.from(wrap.querySelectorAll(".s3d-label")).filter(seen).map((e) => ({ t: e.textContent.trim(), r: e.getBoundingClientRect() }));
        const out = [], hit = [];
        rects.forEach((a, i) => { if (a.r.left < box.left - 1 || a.r.right > box.right + 1 || a.r.top < box.top - 1 || a.r.bottom > box.bottom + 1) out.push(a.t);
          rects.forEach((c, j) => { if (j > i && a.r.left < c.r.right && c.r.left < a.r.right && a.r.top < c.r.bottom && c.r.top < a.r.bottom) hit.push(a.t + " <> " + c.t); }); });
        return { n: rects.length, out, hit };
      });
      check(label + ": the labels in the picture are inside it and do not overlap", labels.n >= 1 && labels.out.length === 0 && labels.hit.length === 0, labels);
      if (SHOTS && scheme === "dark") await (await v.page.$("main .animation")).screenshot({ path: path.join(SHOTS, key + "-" + width + ".jpg"), type: "jpeg", quality: 50 });
      await v.close();
    }
  }
}

/* ---------------------------------------------------------------------- reduced motion --- */
async function reduced(browser) {
  for (const key of Object.keys(MODULES)) {
    const v = await open(browser, key, { reduced: true });
    await drawn(v.page); await v.page.waitForTimeout(500);
    const t0 = await v.page.evaluate(() => window.DLWModule.stage.time);
    await v.page.waitForTimeout(500);
    const s = await v.page.evaluate(() => ({ playing: window.DLWModule.stage.playing, time: window.DLWModule.stage.time, button: document.querySelector("[data-play]").dataset.state, shown: window.DLWModule.shown }));
    check(key + " reduced motion: nothing plays by itself", !s.playing && s.button === "paused" && s.time === t0, s);
    if (key === "m02") {
      const want = await v.page.evaluate(() => ({ one: Number(document.getElementById("numbers").dataset.one), two: Number(document.getElementById("numbers").dataset.two) }));
      check("m02 reduced motion: the still picture shows the finished exposure, all dots and the voxel", s.shown.one === want.one && s.shown.two === want.two && want.one > want.two && want.two > 0 && s.shown.voxel === true, [s.shown, want]);
    }
    if (key === "m06") check("m06 reduced motion: the still picture shows the written pattern and the stages at rest", s.shown.rows === 6 && s.shown.piezo[0] === 0 && s.shown.motor[0] === 0, s.shown);
    if (key === "m09") {
      const wd = await v.page.evaluate(() => window.PrintSim.objectives["63x"].workingDistance);
      check("m09 reduced motion: the still picture shows the pillar stuck at the working distance", near(s.shown, wd, 1e-6) && /stops at/.test(await text(v.page, "reached")), s.shown);
    }
    check(key + " reduced motion: no console errors, no failed requests", v.log.length === 0, v.log);
    await v.close();
  }
}

/* ------------------------------------------------------------------------ without WebGL --- */
async function noWebgl(browser) {
  const words = (page) => page.evaluate(() => Array.from(document.querySelectorAll("main .animation .controls > span, main .animation .controls label span")).map((e) => e.textContent).join(" | "));
  for (const key of Object.keys(MODULES)) {
    const w = await open(browser, key), withGl = plain(await words(w.page));
    await w.close();
    const v = await open(browser, key, { noWebgl: true });
    await v.page.waitForTimeout(500);
    const s = await v.page.evaluate(() => ({ webgl: window.DLWModule.stage.webgl, notice: document.getElementById("scene").getAttribute("aria-label") || "" }));
    check(key + " without WebGL: a notice stands in place of the picture", s.webgl === false && /WebGL/.test(s.notice), s);
    const without = plain(await words(v.page));
    check(key + " without WebGL: the words and the numbers are the same as with the picture", without === withGl && /\d/.test(without) && without.length > 200, [without.slice(0, 200), withGl.slice(0, 200)]);
    const canvases = await names(v.page);
    check(key + " without WebGL: the canvases still have names", canvases.every((c) => c.role === "img" && c.name.length > 40), canvases);
    // a control still changes the words
    if (key === "m02") { await slide(v.page, "power", 20); check("m02 without WebGL: the slider still changes the words", /nothing hardens/.test(await text(v.page, "voxel-state")) && /^20 %/.test(await text(v.page, "power-val"))); }
    if (key === "m06") { await v.page.click("#next"); await slide(v.page, "power", 0); check("m06 without WebGL: the controls still change the words", /^Femtosecond laser/.test(await text(v.page, "note")) && /nothing is written/.test(await text(v.page, "light"))); }
    if (key === "m09") { await v.page.click('#choice button[data-config="dip"]'); check("m09 without WebGL: the buttons still change the words", /^Dip-in/.test(await text(v.page, "reached"))); }
    await v.page.waitForTimeout(400);
    check(key + " without WebGL: no console errors, no failed requests", v.log.length === 0, v.log);
    check(key + " without WebGL: no sideways scroll", (await sideways(v.page)) <= 0);
    await v.close();
  }
}

/* --------------------------------------------- module 2: one photon against two photons --- */
async function module02(browser) {
  const v = await open(browser, "m02"), page = v.page;
  const D = await page.evaluate(() => window.DLWModule.data);
  // what the model says, asked here by another path than the page's script: one call per state
  const model = (power, na) => page.evaluate(([power, na, D]) => {
    const preset = window.PrintSim.objectives["63x"], objective = { name: "test", na: na, immersion: preset.immersion, n: preset.n, field: preset.field, workingDistance: preset.workingDistance };
    const m = window.PrintSim.model({ objective: objective, resist: D.resist }), ref = window.PrintSim.optics({ na: preset.na, n: window.PrintSim.resists[D.resist].n });
    const ratio = m.dotRatio(power, D.ms), voxel = ratio >= 1 ? m.optics.voxel(ratio) : null;
    // PrintSim 1.2: the diffracted focus. The two-photon absorption of a plane is ∫ I² dA ∝ ∫ P dA / aEff² (P = pointProfile, the
    // squared intensity over its peak; aEff the effective area of the focus), here by the midpoint rule in r out to the end of the
    // simulator's table, and summed over the film with Simpson's rule (the page uses Simpson in r, the trapezoid rule in z, other steps)
    const plane = (o, z) => { const R = o.tableExtent.r, n = 300, h = R / n; let s = 0; for (let i = 0; i < n; i++) { const r = (i + 0.5) * h; s += o.pointProfile(r, z) * r; } return 2 * Math.PI * s * h / (o.aEff * o.aEff); };
    const simpson = (o, a, b, n) => { const h = (b - a) / n; let s = 0; for (let i = 0; i <= n; i++) s += (i === 0 || i === n ? 1 : i % 2 ? 4 : 2) * plane(o, a + i * h); return s * h / 3; };
    const sum = (o) => simpson(o, -D.focusHeight, D.film - D.focusHeight, 500);
    const half = m.optics.fwhm.intensity.axial / 2;                 // half the length of the focus of the light (the intensity at half its peak)
    return { ratio, voxel, threshold: m.dotWindow(D.ms).threshold, damage: m.dotWindow(D.ms).damage, axis: Math.sqrt(m.optics.pointProfile(0, D.axis)), focus: m.optics.fwhm.intensity.lateral,
      half, n: preset.n, film: sum(m.optics) / sum(ref), nearFocus: simpson(m.optics, -half, half, 200) / sum(m.optics) };
  }, [power, na, D]);
  const read = () => page.evaluate(() => { const d = document.getElementById("numbers").dataset, o = {}; Object.keys(d).forEach((k) => { o[k] = Number(d[k]); }); return o; });

  check("m02: the start state already shows the point: a voxel has hardened in the two-photon focus only", /One voxel hardens/.test(await text(page, "voxel-state")) && (await read()).ratio > 1);
  for (const power of [10, 30, 50, 80, 100]) {
    await slide(page, "power", power);
    const m = await model(power, 1.4), d = await read(), absorbed = await text(page, "absorbed"), state = await text(page, "voxel-state"), p = power / 100;
    check("m02 power " + power + " %: one-photon absorption follows the power, two-photon absorption the power squared",
      num(await text(page, "power-val"), /^(\d+) %/) === power && near(num(absorbed, /one-photon absorption ([0-9.]+) %/), p * 100, 0.5) && near(num(absorbed, /two-photon absorption ([0-9.]+) %/), p * p * 100, p * p < 0.1 ? 0.05 : 0.5), absorbed);
    check("m02 power " + power + " %: the dose in the focus is PrintSim's, and a voxel hardens exactly when it reaches the threshold",
      near(d.ratio, m.ratio, 1e-9) && near(num(state, /dose in the focus is ([0-9.]+) times/), m.ratio, 0.0051) && /One voxel hardens/.test(state) === (m.ratio >= 1) && /nothing hardens/.test(state) === (m.ratio < 1), [state, m.ratio]);
    if (m.voxel) check("m02 power " + power + " %: the size of the voxel is PrintSim's, and it is taller than wide",
      near(d.width, m.voxel.width, 1e-9) && near(d.length, m.voxel.length, 1e-9) && near(num(state, /hardens, ([0-9.]+) ×/), m.voxel.width, 0.0051) && near(num(state, /× ([0-9.]+) µm/), m.voxel.length, 0.0051) && m.voxel.length > m.voxel.width, [state, m.voxel]);
    check("m02 power " + power + " %: the numbers of dots follow the power and the power squared",
      d.one === Math.round(D.dots * p) && Math.abs(d.two - D.dots * p * p * m.film) <= 1.5 && near(m.film, 1, 1e-9), [d.one, d.two, D.dots * p * p]);
    await moment(page, D.end);
    const shown = await page.evaluate(() => window.DLWModule.shown);
    check("m02 power " + power + " %: the picture shows these dots, and the voxel only above the threshold", shown.one === d.one && shown.two === d.two && shown.voxel === (m.ratio >= 1), shown);
  }
  // doubling the power: twice the one-photon absorption, four times the two-photon absorption
  await slide(page, "power", 40); const a = await read();
  await slide(page, "power", 80); const b = await read();
  check("m02: doubling the power doubles the one-photon dots and makes four times the two-photon dots", b.one === 2 * a.one && Math.abs(b.two - 4 * a.two) <= 3, [a.one, b.one, a.two, b.two]);
  // the threshold power: just below nothing hardens, just above a voxel does
  const thr = (await model(50, 1.4)).threshold;
  check("m02: the threshold power shown is PrintSim's for this exposure", near(num(await text(page, "numbers"), /threshold power (\d+) %/), thr, 0.5) && near((await read()).threshold, thr, 1e-9), thr);
  await slide(page, "power", Math.floor(thr)); const below = await text(page, "voxel-state");
  await slide(page, "power", Math.ceil(thr)); const above = await text(page, "voxel-state");
  check("m02: one percent below the threshold power nothing hardens, one percent above a voxel does", /nothing hardens/.test(below) && /One voxel hardens/.test(above), [below, above]);

  // local intensity is not the absorption of a plane (Astra 6, finding 6): on the axis the one-photon intensity falls
  // away from the focus as 1 / w(z)², two-photon as its square, while every plane absorbs the same one-photon light
  for (const na of [1.4, 1.0]) {
    await slide(page, "power", 50); await slide(page, "na", na);
    const m = await model(50, na), local = await text(page, "local"), d = await read();
    check("m02 NA " + na + ": the local intensity on the axis, " + D.axis + " µm from the focus, is that of the model's diffracted focus, its square for two photons",
      num(local, /^On the axis, ([0-9.]+) µm from the focus/) === D.axis && near(num(local, /intensity is ([0-9.]+) %/), 100 * m.axis, m.axis < 0.1 ? 0.051 : 0.51) && near(num(local, /its square ([0-9.]+) %/), 100 * m.axis * m.axis, m.axis * m.axis < 0.1 ? 0.051 : 0.51)
      && near(d.localOne, m.axis, 1e-9) && m.axis < 1 && /the one-photon absorption there is the same as in the focal plane/.test(local), [local, m.axis]);
  }
  await slide(page, "na", 1.4); await slide(page, "power", 50);
  {
    const prose = plain(await page.evaluate(() => document.querySelector("main").textContent)).replace(/\s+/g, " "), state = await text(page, "voxel-state");
    check("m02: the text no longer says that one-photon absorption hardens the whole light path; it gives the build-up when many points are written",
      !/harden the whole light path/.test(prose) && !/no single spot stands out/.test(state) && /as soon as many points are written/.test(prose) && /when many points are written the resist above and below the focus collects as much dose as the focus itself/.test(prose)
      && /builds up out of focus as soon as many points are written/.test(state), state);
    check("m02: two 780 nm photons supply the energy of one 390 nm photon, in a process of its own (not the same absorption)",
      /two photons absorbed together supply the energy of one 390 nm ultraviolet photon, in a process with its own rules and strength/.test(prose) && !/the molecule can absorb it/.test(prose), "");
    const m = await model(100, 1.4);
    await slide(page, "power", 100); const over = await text(page, "voxel-state");
    check("m02: above the model's damage limit the words call it a teaching value and do not claim that a real resist is damaged there (finding 3)",
      100 > m.damage && num(over, /damage limit of the model \(([0-9.]+) % power\)/) === Math.round(m.damage) && /teaching value/.test(over) && /depends on the resist, the machine and the speed/.test(over) && !/a real resist would be damaged/.test(over), over);
    await slide(page, "power", 50);
  }

  // the numerical aperture: cone, focus, and the threshold that follows
  for (const na of [1.4, 1.2, 1.0, 0.8]) {
    await slide(page, "power", 50);
    await slide(page, "na", na);
    const m = await model(50, na), d = await read(), numbers = await text(page, "numbers"), state = await text(page, "voxel-state");
    check("m02 NA " + na + ": the cone is asin(NA / n) and the focus is as wide as the model's diffracted focus at half its peak intensity",
      near(d.half, deg(na / m.n), 1e-6) && num(numbers, /cone ±(\d+)°/) === Math.round(deg(na / m.n)) && near(d.focus, m.focus, 1e-9) && near(num(numbers, /focus (\d+) nm/), m.focus * 1000, 0.5) && near(num(await text(page, "na-val"), /^([0-9.]+)/), na, 1e-9), numbers);
    check("m02 NA " + na + ": dose and threshold follow PrintSim; a wider focus needs more power", near(d.ratio, m.ratio, 1e-9) && near(d.threshold, m.threshold, 1e-9) && /One voxel hardens/.test(state) === (m.ratio >= 1), [state, m.ratio, m.threshold]);
    check("m02 NA " + na + ": the number of two-photon dots is the absorption of the whole film", Math.abs(d.two - D.dots * 0.25 * m.film) <= 1.5 && d.one === Math.round(D.dots * 0.5), [d.two, D.dots * 0.25 * m.film]);
    // where the dots are: one photon evenly over the film, two photons near the focal plane, as the integral says
    // (at full power, where the most dots are shown; the tolerance is 3.5 standard deviations of such a random sample)
    await slide(page, "power", 100);
    const z = await page.evaluate(() => window.DLWModule.heights());
    const within = (list) => list.filter((h) => Math.abs(h - D.focusHeight) <= m.half).length / list.length;
    const one = within(z.one), two = within(z.two), evenly = Math.min(1, 2 * m.half / D.film);
    const chance = (p, n) => 3.5 * Math.sqrt(p * (1 - p) / n) + 0.005;
    check("m02 NA " + na + ": the one-photon dots are spread evenly over the film, the two-photon dots crowd around the focal plane",
      z.one.length === D.dots && z.two.length > 100 && near(one, evenly, chance(evenly, z.one.length)) && near(two, m.nearFocus, chance(m.nearFocus, z.two.length)) && z.one.every((h) => h >= 0 && h <= D.film) && z.two.every((h) => h >= 0 && h <= D.film) && two > one + 0.08, [one, evenly, two, m.nearFocus]);
  }
  await slide(page, "power", 50);
  const names2 = await names(page);
  check("m02: the name of the picture follows the controls", /cone of 32 degrees/.test(names2.find((c) => c.id === "scene").name) && /Nothing has hardened/.test(names2.find((c) => c.id === "scene").name), names2[0].name);
  // keyboard: the slider is a keyboard stop and an arrow key moves it
  await slide(page, "na", 1.4); await slide(page, "power", 50);
  await page.focus("#power"); await page.keyboard.press("ArrowRight");
  check("m02: an arrow key moves the power slider and the words follow", num(await text(page, "power-val"), /^(\d+) %/) === 51 && near((await read()).ratio, (await model(51, 1.4)).ratio, 1e-9));
  // the play button, and the rest out of view
  await page.evaluate(() => window.DLWModule.stage.pause());
  await page.focus("[data-play]"); await page.keyboard.press("Enter");
  check("m02: the play button starts the animation from the keyboard", await page.evaluate(() => window.DLWModule.stage.playing && document.querySelector("[data-play]").dataset.state === "playing"));
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await page.waitForTimeout(700);
  const t1 = await page.evaluate(() => window.DLWModule.stage.time); await page.waitForTimeout(600);
  const t2 = await page.evaluate(() => window.DLWModule.stage.time);
  check("m02: nothing runs while the picture is out of view", t2 === t1, [t1, t2]);
  // the lab link: five exposures, those below the threshold power stay under-exposed
  const lab = await checkLab(page, "m02", "63x");
  check("m02: the job of the lab link is five exposures of the page's exposure time; PrintSim finds under-exposed exactly those below the threshold power",
    lab.dots === 5 && near(lab.dotExposure, D.ms, 1e-12) && lab.counts.under === lab.dotPowers.filter((p) => p < thr).length && lab.counts.under >= 1 && lab.counts.ok >= 1 && lab.counts.over === 0, [lab.dotPowers, lab.counts, lab.dotExposure]);
  check("m02 controls: no console errors, no failed requests", v.log.length === 0, v.log);
  await v.close();
}

/* --------------------------------------------------------------------- module 6: the setup --- */
async function module06(browser) {
  const v = await open(browser, "m06"), page = v.page;
  const parts = await page.evaluate(() => window.DLWModule.parts.map((p) => ({ name: p.name, at: p.at || null }))), N = parts.length - 1;
  check("m06: the start state shows the whole setup, with the galvo mirrors writing at half power", /^The whole setup/.test(await text(page, "note")) && /^50 %/.test(await text(page, "power-val")) && (await page.evaluate(() => window.DLWModule.mover)) === "galvo");
  const stillNamed = ["laser", "AOM", "beam expander", "galvo mirrors", "beam splitter", "objective", "cover slip", "resist", "piezo stage", "motor stage", "camera", "not to scale"];
  const name = (await names(page))[0].name;
  check("m06: the name of the picture tells the beam path in words", stillNamed.every((w) => name.toLowerCase().indexOf(w.toLowerCase()) >= 0), name);

  // the power slider: the AOM lets P pass, the two-photon effect in the focus follows P squared
  for (const power of [0, 25, 50, 100]) {
    await slide(page, "power", power);
    const light = await text(page, "light"), p = power / 100;
    check("m06 power " + power + " %: light after the AOM is P, two-photon absorption in the focus is P squared",
      num(await text(page, "power-val"), /^([0-9.]+) %/) === power && near(num(light, /Light after the AOM: ([0-9.]+) %/), p * 100, 0.5) && near(num(light, /in the focus: ([0-9.]+) %/), p * p * 100, p * p < 0.1 ? 0.05 : 0.5) && /nothing is written/.test(light) === (power === 0), light);
    await moment(page, 5);
    const rows = (await page.evaluate(() => window.DLWModule.shown)).rows;
    check("m06 power " + power + " %: " + (power ? "lines are written" : "without light nothing is written"), power ? rows >= 3 : rows === 0, rows);
  }
  await slide(page, "power", 50);

  // follow the beam: next, previous, the list; the view goes to the part
  const target = () => page.evaluate(() => { const t = window.DLWModule.stage.goal.target; return Array.isArray(t) ? t : [t.x, t.y, t.z]; });
  for (let i = 1; i <= N; i++) {
    await page.click("#next");
    const note = await text(page, "note"), at = await target();
    check("m06 part " + i + " (" + parts[i].name + "): the arrow goes to it, the words explain it, the view looks at it",
      note.indexOf(parts[i].name + ": ") === 0 && note.length > parts[i].name.length + 30 && (await text(page, "part-val")) === i + " of " + N && (await page.evaluate(() => Number(document.getElementById("part").value))) === i
      && at.every((x, k) => near(x, parts[i].at[k], 1e-6)), [note, at, parts[i].at]);
  }
  await page.click("#next");
  check("m06: after the last part the arrow returns to the whole setup", /^The whole setup/.test(await text(page, "note")) && (await text(page, "part-val")) === "");
  await page.click("#prev");
  check("m06: the back arrow goes to the last part", (await text(page, "note")).indexOf(parts[N].name + ": ") === 0);
  await page.selectOption("#part", "2");
  check("m06: the list chooses a part", (await text(page, "note")).indexOf(parts[2].name + ": ") === 0 && (await page.evaluate(() => window.DLWModule.part)) === 2);
  await page.focus("#next"); await page.keyboard.press("Enter");
  check("m06: the arrows work from the keyboard", (await text(page, "note")).indexOf(parts[3].name + ": ") === 0);
  check("m06: the words of the parts carry the numbers of the text", /100 fs/.test(await page.evaluate(() => window.DLWModule.parts[1].what)) && /780 nm/.test(await page.evaluate(() => window.DLWModule.parts[1].what)) && /100 to 300 µm/.test(await page.evaluate(() => window.DLWModule.parts[9].what)));
  await page.selectOption("#part", "0");

  // who moves the focus: in every mode the focus is where the pattern says, relative to the sample
  const total = await page.evaluate(() => window.DLWModule.total);
  const times = [0.4, 1.7, 3.1, 4.3, 5.9, 6.6, 7.3];
  const poses = await page.evaluate((times) => { const o = {}; ["galvo", "piezo", "motor"].forEach((m) => { o[m] = times.map((t) => window.DLWModule.pose(t, m)); }); return o; }, times);
  for (const mover of ["galvo", "piezo", "motor"]) {
    const list = poses[mover];
    check("m06 " + mover + ": focus minus sample is the place in the pattern (galvo − piezo − motor = p), at every moment",
      list.every((s) => near(s.galvo[0] - s.piezo[0] - s.motor[0], s.p[0], 1e-9) && near(s.galvo[1] - s.piezo[1] - s.motor[1], s.p[1], 1e-9)), list.map((s) => [s.galvo, s.piezo, s.motor, s.p]));
  }
  const moves = (list, key) => list.some((s) => Math.abs(s[key][0]) + Math.abs(s[key][1]) > 1e-6);
  check("m06 galvo: only the mirrors move the focus, the stages rest", moves(poses.galvo, "galvo") && !moves(poses.galvo, "piezo") && !moves(poses.galvo, "motor"));
  check("m06 piezo: only the piezo stage moves, the beam rests", !moves(poses.piezo, "galvo") && moves(poses.piezo, "piezo") && !moves(poses.piezo, "motor"));
  check("m06 piezo and galvo write the same pattern", poses.galvo.every((s, i) => near(s.p[0], poses.piezo[i].p[0], 1e-12) && near(s.p[1], poses.piezo[i].p[1], 1e-12) && s.written.join() === poses.piezo[i].written.join()));
  const first = poses.motor[0], last = poses.motor[poses.motor.length - 1], moving = await page.evaluate(() => { const m = window.DLWModule, list = []; for (let t = 0; t < m.total; t += 0.05) { const s = m.pose(t, "motor"); if (s.moving) list.push(s); } return list.map((s) => ({ light: s.light, galvo: s.galvo, motor: s.motor })); });
  check("m06 motor: the stage rests while a field is written, carries the sample on between two fields, and the light is off during the move",
    !near(first.motor[0], last.motor[0], 1e-6) && first.segs[0].field === 0 && last.segs[last.segs.length - 1].field === 1 && moves(poses.motor, "galvo") && !moves(poses.motor, "piezo")
    && moving.length > 5 && moving.every((s) => s.light === false && s.galvo[0] === 0 && s.galvo[1] === 0), [first.motor, last.motor, moving.length]);
  check("m06 motor: the two fields join into one pattern (the second starts where the first ends)", near(Math.max(first.segs[0].a[0], first.segs[0].b[0]), Math.min(last.segs[6].a[0], last.segs[6].b[0]), 1e-9), [first.segs[0], last.segs[6]]);
  for (const mover of ["piezo", "motor", "galvo"]) {
    await page.click('#mover button[data-mover="' + mover + '"]');
    const t = mover === "motor" ? 6.6 : 3.1, want = poses[mover][times.indexOf(t)];
    await moment(page, t);
    const s = await page.evaluate(() => ({ shown: window.DLWModule.shown, note: document.getElementById("mover-note").textContent, pressed: Array.from(document.querySelectorAll("#mover button[aria-pressed=true]")).map((b) => b.dataset.mover), name: document.getElementById("scene").getAttribute("aria-label") }));
    check("m06 " + mover + ": the button chooses it, the words and the name of the picture follow, and the picture moves that part",
      s.pressed.join() === mover && s.note.toLowerCase().indexOf(mover) === 0 && s.name.indexOf(s.note) >= 0
      && near(s.shown.piezo[0], want.piezo[0], 1e-6) && near(s.shown.piezo[1], want.piezo[1], 1e-6) && near(s.shown.motor[0], want.motor[0], 1e-6) && s.shown.rows === want.written.filter((f) => f > 0).length, [s.shown, want.piezo, want.motor, s.note]);
  }
  const notes = await page.evaluate(() => { const o = {}; document.querySelectorAll("#mover button").forEach((b) => { b.click(); o[b.dataset.mover] = document.getElementById("mover-note").textContent; }); return o; });
  check("m06: the words of the three movers carry the numbers of the text", /centimetres per second/.test(notes.galvo) && /few hundred micrometres/.test(notes.galvo) && /nanometre precision/.test(notes.piezo) && /100 to 300 µm/.test(notes.piezo) && /millimetres/.test(notes.motor), notes);
  check("m06: the cycle of the animation closes (the pose repeats after one cycle)", JSON.stringify(await page.evaluate(() => window.DLWModule.pose(2.3, "galvo").p)) === JSON.stringify(await page.evaluate((total) => window.DLWModule.pose(2.3 + total, "galvo").p, total)));
  await page.focus("#power"); await page.keyboard.press("ArrowLeft");
  check("m06: an arrow key moves the power slider and the words follow", num(await text(page, "power-val"), /^(\d+) %/) === 49 && near(num(await text(page, "light"), /in the focus: ([0-9.]+) %/), 0.49 * 0.49 * 100, 0.5));

  // the lab link: one line per mover
  const lab = await checkLab(page, "m06", "63x");
  check("m06: the job of the lab link writes with the galvo mirrors, with the piezo stage and after a stage move",
    lab.segments === 3 && lab.scans.join() === "galvo,piezo,galvo" && lab.powers.every((p) => p === lab.powers[0]) && /MoveStageX/.test(lab.script) && lab.counts.over === 0, [lab.scans, lab.powers, lab.counts, lab.findings]);
  check("m06 controls: no console errors, no failed requests", v.log.length === 0, v.log);
  await v.close();
}

/* ------------------------------------------------- module 9: oil, dip-in, air objectives --- */
async function module09(browser) {
  const v = await open(browser, "m09"), page = v.page;
  const D = await page.evaluate(() => window.DLWModule.data);
  const S = await page.evaluate((naAir) => {
    const o = window.PrintSim.objectives, oil = o["63x"], dill = o["63x-dill"];
    const high = window.PrintSim.optics({ na: oil.na, n: oil.n }).voxel(2), air = window.PrintSim.optics({ na: naAir, n: oil.n }).voxel(2);
    return { na: oil.na, n: oil.n, wd: oil.workingDistance, reach: dill.workingDistance, high, air, piezo: window.PrintSim.machine.piezoRange };
  }, D.naAir);
  const MAX = { oil: S.wd, dip: Infinity, air: Infinity };
  check("m09: the start state already shows the point: oil immersion, stuck at the working distance", /^Oil immersion: the pillar stops at/.test(await text(page, "reached")) && num(await text(page, "reached"), /stops at (\d+) µm/) === S.wd && num(await text(page, "target-val"), /^(\d+) µm/) > S.wd);
  check("m09: the working distance of the text (about 0.2 mm) is the one the picture uses", Math.abs(S.wd - 200) <= 20 && /about 0\.2\s*mm/.test(plain(await page.evaluate(() => document.querySelector("main").textContent)).replace(/\s+/g, " ")), S.wd);
  for (const config of ["oil", "dip", "air"]) {
    await page.click('#choice button[data-config="' + config + '"]');
    const pressed = await page.evaluate(() => Array.from(document.querySelectorAll("#choice button[aria-pressed=true]")).map((b) => b.dataset.config));
    const numbers = await text(page, "numbers"), name = (await names(page))[0].name;
    check("m09 " + config + ": the button chooses the configuration", pressed.join() === config && (await page.evaluate(() => window.DLWModule.config)) === config, pressed);
    if (config === "air") {
      check("m09 air: the cone is asin(NA) in air and asin(NA / n) inside glass and resist", num(numbers, /NA ([0-9.]+)/) === D.naAir && num(numbers, /cone ±(\d+)° in air/) === Math.round(deg(D.naAir)) && num(numbers, /±(\d+)° in glass/) === Math.round(deg(D.naAir / S.n))
        && name.indexOf(Math.round(deg(D.naAir)) + " degrees") > 0 && name.indexOf(Math.round(deg(D.naAir / S.n)) + " degrees") > 0 && /chosen for the picture/.test(numbers), numbers);
      check("m09 air: the focus is PrintSim's estimate: several times wider and much longer than at NA 1.4",
        near(num(numbers, /two-photon focus \(the squared intensity at half its peak\) about ([0-9.]+) ×/), S.air.width, 0.0051) && near(num(numbers, /× ([0-9.]+) µm/), S.air.length, 0.051) && near(num(numbers, /([0-9.]+) times wider/), S.air.width / S.high.width, 0.051) && near(num(numbers, /(\d+) times longer/), S.air.length / S.high.length, 0.5)
        && S.air.width / S.high.width > 2 && S.air.length / S.high.length > S.air.width / S.high.width, numbers);
    } else {
      check("m09 " + config + ": NA, index and the cone asin(NA / n) are those of PrintSim's objective", num(numbers, /NA ([0-9.]+)/) === S.na && num(numbers, /cone ±(\d+)°/) === Math.round(deg(S.na / S.n)) && num(numbers, /n = ([0-9.]+)/) === S.n && name.indexOf(Math.round(deg(S.na / S.n)) + " degrees") > 0, numbers);
      check("m09 " + config + ": the focus is PrintSim's estimate, taller than wide", near(num(numbers, /two-photon focus \(the squared intensity at half its peak\) about ([0-9.]+) ×/), S.high.width, 0.0051) && near(num(numbers, /× ([0-9.]+) µm/), S.high.length, 0.0051) && S.high.length > S.high.width, numbers);
      if (config === "oil") check("m09 oil: the tallest pillar is the working distance", num(numbers, /tallest pillar (\d+) µm/) === S.wd, numbers);
      else check("m09 dip: the resist between lens and focus is the dip-in working distance", num(numbers, /(\d+) µm of resist between lens and focus/) === S.reach, numbers);
    }
    for (const want of [0, 100, S.wd, S.wd + 10, 270, 360]) {
      await slide(page, "target", want);
      const h = Math.min(want, MAX[config]), reached = await text(page, "reached");
      const said = await page.evaluate(() => Number(document.getElementById("reached").dataset.height));
      await drawn(page); await drawn(page);
      const shown = await page.evaluate(() => window.DLWModule.shown), stageTime = await page.evaluate(() => window.DLWModule.stage.time);
      check("m09 " + config + " " + want + " µm asked: " + h + " µm are written, in the words and at once in the picture",
        said === h && num(await text(page, "target-val"), /^(\d+) µm/) === want && near(shown, h, 0.5) && stageTime >= D.end - 1e-6 && stageTime < D.end + 3
        && (config === "oil" ? (want > S.wd ? num(reached, /stops at (\d+) µm/) === S.wd && num(reached, /(\d+) µm were asked/) === want : num(reached, /: (\d+) µm written/) === h && num(reached, /(\d+) µm are left/) === S.wd - h) : num(reached, /: (\d+) µm written/) === h),
        [reached, shown, stageTime]);
    }
    // the link: the oil objective for oil and air, the dip-in objective for dip-in
    const lab = await checkLab(page, "m09 " + config, config === "dip" ? "63x-dill" : "63x");
    // the print lab runs the script with the configuration of the chosen objective (assets/lab/lessons.js): it must
    // have nothing to say, not even a note about settings it had to assume (InvertZAxis, scan mode, exposure mode)
    const strict = await page.evaluate(([script, objective]) => {
      const obj = window.PrintSim.objectives[objective], configuration = obj.immersion === "dip-in" ? "dip-in" : "oil";
      const result = window.GWL.run(script, { machine: { referencePowerMw: 50, fieldDiameter: obj.field, configuration } });
      return { configuration, problems: (result.problems || []).map((p) => p.level + " line " + p.line + ": " + p.message),
        invert: (script.match(/^InvertZAxis (\d)/m) || [])[1], paths: result.events.filter((e) => e.type === "path").length };
    }, [lab.script, lab.objective]);
    check("m09 " + config + ": the print lab, set to the objective of the link, has no warning and no note about the script (InvertZAxis " + (config === "dip" ? 1 : 0) + ", scan and exposure mode are set)",
      strict.problems.length === 0 && strict.paths === 1 && strict.configuration === (config === "dip" ? "dip-in" : "oil") && strict.invert === (config === "dip" ? "1" : "0"), strict);
    const tall = num(lab.script, /^0 0 ([1-9]\d*)$/m), beyond = lab.findings.filter((f) => /working distance/.test(f));
    check("m09 " + config + ": the line of the lab link is taller than the working distance; PrintSim " + (config === "dip" ? "accepts it with the dip-in objective" : "warns with the oil objective"),
      tall > S.wd && tall < S.reach + 1 && (config === "dip" ? beyond.length === 0 : beyond.length === 1), [tall, lab.findings]);
    if (config !== "dip") {
      // The comment of this job says what the print lab does by itself: a job that sets InvertZAxis 1 is a dip-in job, and
      // the lab changes to that objective. (Choosing the objective by hand first would turn the z axis of this job.)
      const after = await page.evaluate(([script]) => {
        const S = window.PrintSim, text = script.replace(/^InvertZAxis 0/m, "InvertZAxis 1"), obj = S.objectives["63x-dill"];
        const result = window.GWL.run(text, { machine: { referencePowerMw: 50, fieldDiameter: obj.field, configuration: "dip-in" } });
        const job = S.plan(result.events, { objective: "63x-dill", resist: "ip-dip" });
        return { changed: text !== script, problems: (result.problems || []).length, beyond: job.findings.filter((f) => /working distance/.test(f.message)).length, segments: job.segments.length };
      }, [lab.script]);
      check("m09 " + config + ": the comment of the lab job says what the print lab does (write InvertZAxis 1 and it changes to the dip-in objective), and with that the warning about the working distance is gone",
        /Then write InvertZAxis 1 below/.test(lab.script) && /the print lab changes to the dip-in objective/.test(lab.script) && !/choose the dip-in objective/.test(lab.script) &&
        after.changed && after.problems === 0 && after.beyond === 0 && after.segments === 1, [after, lab.script.split("\n").slice(0, 4)]);
    }
  }
  // working distance is not usable height (Astra 6, finding 11): no configuration claims that nothing limits the height
  {
    await page.click('#choice button[data-config="air"]'); await slide(page, "target", 360);
    const air = await text(page, "reached"), airName = (await names(page))[0].name;
    check("m09 air: the words do not say that nothing limits the height; the lens distance is the chosen one and the aberrations are named",
      !/nothing limits/.test(air + airName) && /does not limit the height/.test(air) && /chosen for the picture/.test(air) && /aberrations/.test(air) && /aberrations/.test(airName), [air, airName]);
    await page.click('#choice button[data-config="dip"]');
    const tallest = await page.evaluate(() => Number(document.getElementById("target").max));
    for (const want of [270, 360]) {
      await slide(page, "target", want);
      const dip = await text(page, "reached");
      check("m09 dip " + want + " µm: the working distance does not limit the height, the piezo travel of PrintSim's machine (" + S.piezo + " µm) does" + (want > S.piezo ? ": the z-drive must take over" : ""),
        num(dip, /about (\d+) µm in z/) === S.piezo && /working distance does not limit the height/.test(dip) && (want > S.piezo ? /beyond the piezo/.test(dip) && /z-drive/.test(dip) : !/beyond the piezo/.test(dip)), dip);
    }
    check("m09: the slider reaches beyond the piezo travel, so the z-drive sentence can be seen", tallest > S.piezo, tallest);
    const prose = plain(await page.evaluate(() => document.querySelector("main").textContent)).replace(/\s+/g, " "), dipName = (await names(page))[0].name;
    check("m09: the text and the key points give the other limits of dip-in writing, with the piezo travel of PrintSim's machine",
      !/no substrate height limit/.test(prose) && !/nothing stops it/.test(dipName) && num(prose, /moves about (\d+) µm in z/) === S.piezo && /z-drive, with stitching/.test(prose) && /stage travel, the resist supply and the room around the objective/.test(prose), prose.slice(0, 80));
    const chosen = await text(page, "chosen");
    check("m09: the " + S.reach + " µm are the working distance one group gives (Schulz et al.), and its use as lens-to-focus distance is called our reading",
      new RegExp(S.reach + " µm of resist between lens and focus: the working distance one group gives").test(chosen) && /Schulz et al\. 2025/.test(chosen) && /is our reading of the numbers; no source states it/.test(chosen) && !/as in dip-in use/.test(chosen), chosen);
  }
  // while it plays, the pillar grows and, in oil immersion, never passes the working distance
  await page.click('#choice button[data-config="oil"]'); await slide(page, "target", 360);
  const climb = [];
  for (const t of [0.5, 1.5, 2.5, 3.5, 4.5, 5.5, 6.5]) { await moment(page, D.end + 3.5 + t); climb.push(await page.evaluate(() => window.DLWModule.shown)); }
  check("m09 oil: the pillar grows with time and stops at the working distance", climb.every((h, i) => h <= S.wd + 1e-6 && (i === 0 || h >= climb[i - 1])) && climb[0] < 30 && near(climb[climb.length - 1], S.wd, 1e-6), climb);
  await page.click('#choice button[data-config="dip"]'); await page.evaluate(() => window.DLWModule.stage.pause());
  await page.focus("#target"); await page.keyboard.press("ArrowLeft");
  check("m09: an arrow key moves the height slider and the words follow", num(await text(page, "target-val"), /^(\d+) µm/) === 350 && num(await text(page, "reached"), /: (\d+) µm written/) === 350);
  await page.focus('#choice button[data-config="air"]'); await page.keyboard.press("Enter");
  check("m09: the buttons work from the keyboard", /^Air objective/.test(await text(page, "reached")));
  check("m09: the page says what is chosen for the picture", /Chosen for the picture/.test(await text(page, "chosen")) && new RegExp("NA of " + D.naAir).test(await text(page, "chosen")) && /40 times too large/.test(await text(page, "scale-note")));
  check("m09 controls: no console errors, no failed requests", v.log.length === 0, v.log);
  await v.close();
}

(async () => {
  const browser = await chromium.launch();
  try {
    await layouts(browser);
    await reduced(browser);
    await noWebgl(browser);
    await module02(browser);
    await module06(browser);
    await module09(browser);
  } catch (e) { check("the test ran to its end", false, e.stack || String(e)); }
  await browser.close();
  if (SHOTS) console.log("pictures: " + SHOTS);
  console.log(passed + " passed, " + failed + " failed");
  process.exit(failed ? 1 : 0);
})();
