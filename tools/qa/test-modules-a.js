/* Tests of the course modules 1, 3, 4 and 5 (their 3D pictures and controls) in headless Chromium,
 * from file://.
 *
 *   node tools/qa/test-modules-a.js        (from any folder; needs playwright)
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
const SHOTS = process.argv[2] === "--shots" ? fs.mkdtempSync(path.join(os.tmpdir(), "modules-a-")) : null;   // pictures only on request, only in the temp folder
const MODULES = { m01: "modules/01-what-is-dlw/index.html", m03: "modules/03-voxel/index.html", m04: "modules/04-threshold/index.html", m05: "modules/05-photoresists/index.html" };
// modules 2 and 6 have their own suite (test-modules-d.js); here only the jobs their lab links carry are developed
const OTHERS = { m02: "modules/02-two-photon-absorption/index.html", m06: "modules/06-setup/index.html" };
const PLAYER = ["m01", "m03", "m04"];                    // the modules whose picture is a print job in the player
const OBJECTIVE = "63x", RESIST = "ip-dip";

let passed = 0, failed = 0;
function check(name, ok, detail) {
  if (ok) { passed++; console.log("ok    " + name); }
  else { failed++; console.log("FAIL  " + name + (detail !== undefined ? "   -> " + (typeof detail === "string" ? detail : JSON.stringify(detail)) : "")); }
}
const near = (a, b, tol) => Math.abs(a - b) <= (tol === undefined ? 1e-9 : tol);
const num = (text, re) => { const m = String(text).replace(/\u00a0/g, " ").match(re); return m ? Number(m[1]) : NaN; };
const plain = (text) => String(text).replace(/\u00a0/g, " ");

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
  await page.goto(URL_OF(MODULES[key] || OTHERS[key]));
  // the page is ready when its picture is: the player has loaded its job, or the stage exists
  await page.waitForFunction(() => window.DLWModule && (window.DLWModule.stage || (window.DLWModule.player && document.getElementById("stage").dataset.loads)), null, { timeout: 30000 });
  return { ctx, page, log, close: () => ctx.close() };
}
const sideways = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
// the names of the pictures: every canvas of the .animation box must be an image with a name
const names = (page) => page.evaluate(() => Array.from(document.querySelectorAll("main .animation canvas")).map((c) => ({
  role: c.getAttribute("role"), name: c.getAttribute("aria-label") || "", described: (c.getAttribute("aria-describedby") || "").split(/\s+/).filter(Boolean)
    .map((id) => (document.getElementById(id) || { textContent: "" }).textContent).join(" "), touch: getComputedStyle(c).touchAction })));
// set a range input as a visitor does (the page listens to "input")
const slide = (page, id, value) => page.evaluate(([id, value]) => { const s = document.getElementById(id); s.value = value; s.dispatchEvent(new Event("input", { bubbles: true })); }, [id, value]);
const text = (page, id) => page.evaluate((id) => document.getElementById(id).textContent, id).then(plain);
// the link to the print lab, decoded as assets/lab/lab.js decodes it, and run by the interpreter of the page
const labJob = (page) => page.evaluate(() => {
  const a = document.getElementById("open-lab"), href = a.getAttribute("href"), hash = href.slice(href.indexOf("#") + 1), q = {};
  hash.split("&").forEach((part) => { const i = part.indexOf("="); if (i > 0) q[part.slice(0, i)] = part.slice(i + 1); });
  const b64 = (q.script || "").replace(/-/g, "+").replace(/_/g, "/"), bin = atob(b64 + "===".slice((b64.length + 3) % 4));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const script = new TextDecoder("utf-8", { fatal: true }).decode(bytes), result = window.GWL.run(script);
  const job = window.PrintSim.plan(result.events, { objective: q.objective, resist: q.resist });
  return { path: href.slice(0, href.indexOf("#")), script, objective: q.objective, resist: q.resist, ok: result.ok !== false,
    problems: (result.problems || []).filter((p) => p.level === "error" || p.level === "warning").map((p) => p.level + " line " + p.line + ": " + p.message),
    segments: job.segments.length, dots: job.dots.length, shownScript: (document.getElementById("gwl") || {}).textContent,
    first: job.segments[0] ? { power: job.segments[0].power, speed: job.segments[0].speed } : job.dots[0] ? { power: job.dots[0].power, exposure: job.dots[0].exposure } : null };
});
async function checkLab(page, label, objective = OBJECTIVE) {
  const lab = await labJob(page);
  check(label + ": the lab link leads to lab/index.html with objective and resist", /lab\/index\.html$/.test(lab.path) && fs.existsSync(path.join(ROOT, "lab", "index.html")) && lab.objective === objective && lab.resist === RESIST, lab.path);
  check(label + ": the script of the lab link runs in GWL.run without errors or warnings", lab.ok && lab.problems.length === 0 && lab.segments + lab.dots > 0, lab.problems);
  check(label + ": the script shown on the page is the script of the link", lab.shownScript === lab.script);
  return lab;
}
// wait until the player shows the script the page asked for
const playerShows = (page) => page.waitForFunction(() => { const m = window.DLWModule; return m.player && m.player.script === m.script && m.player.job; }, null, { timeout: 30000 });
// what the developer leaves of a script, computed in the page with the simulator on a grid as fine as the player's
const develops = (page, script) => page.evaluate(([objective, resist, script]) => {
  const S = window.PrintSim, job = S.plan(window.GWL.run(script).events, { objective, resist });
  const f = S.field(job, { box: job.fieldBox, maxCells: 400000, maxSide: 400 }); f.addUntil(Infinity);
  return S.develop(f).stats;
}, [OBJECTIVE, RESIST, script]);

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
      check(label + ": every canvas is an image with a name", canvases.length >= 1 && canvases.every((c) => c.role === "img" && c.name.length > 20), canvases);
      check(label + ": a vertical swipe over a picture scrolls the page (touch-action: pan-y)", canvases.every((c) => /pan-y/.test(c.touch)), canvases.map((c) => c.touch));
      const box = await v.page.evaluate(() => { const b = document.querySelector("main .animation"), s = getComputedStyle(b); return { scheme: s.colorScheme, fits: b.scrollWidth <= b.clientWidth + 1 }; });
      check(label + ": the stage is dark and nothing sticks out of it", /dark/.test(box.scheme) && box.fits, box);
      if (SHOTS && scheme === "dark") await (await v.page.$("main .animation")).screenshot({ path: path.join(SHOTS, key + "-" + width + ".jpg"), type: "jpeg", quality: 50 });
      await v.close();
    }
  }
}

/* ---------------------------------------------------------------------- reduced motion --- */
async function reduced(browser) {
  for (const key of Object.keys(MODULES)) {
    const v = await open(browser, key, { reduced: true });
    await v.page.waitForTimeout(600);
    const s = await v.page.evaluate(() => {
      const m = window.DLWModule;
      if (m.player) return { playing: m.player.playing, mode: m.player.mode, fraction: m.player.fraction, button: document.querySelector("[data-play]").dataset.state };
      return { playing: m.stage.playing, clock: m.clock, end: m.end, slider: Number(document.getElementById("develop").value), button: document.querySelector("[data-play]").dataset.state, note: document.getElementById("note").textContent };
    });
    if (s.mode) check(key + " reduced motion: nothing plays, the still picture is the developed print", !s.playing && s.mode === "developed" && s.fraction === 1 && s.button === "paused", s);
    else check(key + " reduced motion: nothing plays, the still picture is the developed result", !s.playing && s.clock === s.end && s.slider === 100 && s.button === "paused" && /^Developed/.test(s.note), s);
    check(key + " reduced motion: no console errors, no failed requests", v.log.length === 0, v.log);
    if (key === "m05") {
      await v.page.click("#again");
      const after = await v.page.evaluate(() => ({ playing: window.DLWModule.stage.playing, develop: window.DLWModule.develop, note: document.getElementById("note").textContent }));
      check("m05 reduced motion: Expose again shows the exposed samples without playing", !after.playing && after.develop === 0 && /^Exposed/.test(after.note), after);
    }
    await v.close();
  }
}

/* ------------------------------------------------------------------------ without WebGL --- */
async function noWebgl(browser) {
  for (const key of Object.keys(MODULES)) {
    const v = await open(browser, key, { noWebgl: true });
    await v.page.waitForTimeout(500);
    const s = await v.page.evaluate(() => ({
      webgl: window.DLWModule.player ? window.DLWModule.player.stage.webgl : window.DLWModule.stage.webgl,
      // the player says it in a card; the stage draws its notice on the canvas and adds it to the name of the picture
      notice: (document.querySelector("main .animation .pl-card") || { textContent: document.querySelector("main .animation canvas").getAttribute("aria-label") || "" }).textContent,
      numbers: (document.getElementById("numbers") || document.getElementById("sizes")).textContent,
      note: (document.getElementById("note") || document.getElementById("voxel-state") || document.getElementById("summary")).textContent,
    }));
    check(key + " without WebGL: a notice stands in place of the picture", s.webgl === false && /WebGL/.test(s.notice), s);
    check(key + " without WebGL: the numbers and the words are there", /\d/.test(s.numbers) && s.note.length > 20, s);
    const canvases = await names(v.page);
    check(key + " without WebGL: the canvases still have names", canvases.every((c) => c.role === "img" && c.name.length > 20), canvases);
    // a control still changes the words
    if (key === "m04") { await slide(v.page, "power", 20); check("m04 without WebGL: the slider still changes the words", /^Below the threshold/.test(await text(v.page, "note"))); }
    if (key === "m03") { await slide(v.page, "power", 10); check("m03 without WebGL: the slider still changes the words", /no voxel/.test(await text(v.page, "sizes"))); }
    if (key === "m05") { await slide(v.page, "develop", 0); check("m05 without WebGL: the slider still changes the words", /^Exposed/.test(await text(v.page, "note")) && /^0 %/.test(await text(v.page, "develop-val"))); }
    await v.page.waitForTimeout(400);
    check(key + " without WebGL: no console errors, no failed requests", v.log.length === 0, v.log);
    check(key + " without WebGL: no sideways scroll", (await sideways(v.page)) <= 0);
    await v.close();
  }
}

/* -------------------------------------------------------------------- module 1: a hollow block --- */
async function module01(browser) {
  const OBJECTIVE = "63x-dill", v = await open(browser, "m01"), page = v.page;       // dip-in, as the block of the group
  const lab = await checkLab(page, "m01", OBJECTIVE);
  // the block: twelve open channels of the published sample, on a grid, in one piece (assets/lab/channels.js measures them)
  const GWL = require("../../assets/lab/gwl.js"), Channels = require("../../assets/lab/channels.js"), paper = { set: "strong", cols: 4, rows: 3, height: 5 };
  const run = GWL.run(lab.script, { machine: { configuration: "dip-in" } }), read = (name) => num(lab.script, new RegExp("var \\$" + name + " = ([-0-9.eE]+)"));
  check("m01: the job runs without an error, a warning or a note", run.ok && run.problems.length === 0, run.problems);
  check("m01: distance, radius and winding are those of the published block", read("spacing") === 1.4 && read("radius") === 0.49 && read("helixR") === 0.89 && read("pitch") === 85 && read("cols") * read("rows") === 12);
  check("m01: no fin is written beside the block", !/marker/.test(lab.script) && Math.min.apply(null, run.events.filter((e) => e.type === "path").map((e) => Math.min.apply(null, e.points.map((q) => q[0])))) >= Channels.design(paper).block[0][0] - 1e-3);
  const plan = Channels.design(paper), print = Channels.simulate(Object.assign({}, plan, { script: () => lab.script })); print.field.addUntil(Infinity, 1e9);
  const hollow = Channels.check(plan, print.field);
  check("m01: all twelve channels are open from end to end, about 0.49 µm in radius, and the block is one piece", hollow.ok && hollow.channels.length === 12 && near(hollow.radius.mean, 0.49, 0.02), hollow.radius);
  // the numbers, against the points of the script (added up here) and against PrintSim
  const speed = num(lab.script, /ScanSpeed ([0-9.]+)/);
  let length = 0;
  run.events.forEach((e) => { if (e.type === "path") e.points.forEach((q, i) => { if (i) { const o = e.points[i - 1]; length += Math.hypot(q[0] - o[0], q[1] - o[1], q[2] - o[2]); } }); });
  const sim = await page.evaluate(([objective, resist, script]) => {
    const job = window.PrintSim.plan(window.GWL.run(script).events, { objective, resist }), o = window.PrintSim.objectives[objective];
    const widths = job.segments.map((s) => s.width), heights = job.segments.map((s) => s.height);
    return { na: o.na, n: o.n, wMin: Math.min.apply(null, widths), wMax: Math.max.apply(null, widths), hMin: Math.min.apply(null, heights), hMax: Math.max.apply(null, heights), under: job.counts.under, over: job.counts.over };
  }, [OBJECTIVE, RESIST, lab.script]);
  const numbers = await text(page, "numbers");
  check("m01: the cone angle shown is asin(NA / n) of the objective", num(numbers, /light cone ±(\d+)°/) === Math.round(Math.asin(sim.na / sim.n) * 180 / Math.PI) && num(numbers, /NA ([0-9.]+)/) === sim.na, numbers);
  check("m01: the path length shown is the length of all lines of the script", near(num(numbers, /path ([0-9.]+) mm/) * 1000, length, 5.1), [numbers, length]);
  check("m01: the time with the laser on is path length / scan speed", near(num(numbers, /laser on for ([0-9.]+) ms/), length / speed * 1000, 0.51), [numbers, length / speed * 1000]);
  const w = num(numbers, /line (\d+) nm wide/), h = num(numbers, /(\d+) nm tall/);
  check("m01: the line size shown is what PrintSim plans for the lines", w >= Math.floor(sim.wMin * 1000) && w <= Math.ceil(sim.wMax * 1000) && h >= Math.floor(sim.hMin * 1000) && h <= Math.ceil(sim.hMax * 1000) && h > w && sim.under === 0 && sim.over === 0, [numbers, sim]);

  // the three views, with the film at rest: it goes by the clock, and a busy machine could reach its end (which shows
  // Developed) between the press on a button and the look at what it did
  await page.evaluate(() => window.DLWModule.player.pause());
  for (const view of ["dose", "developed", "writing"]) {
    await page.click('#stage button[data-view="' + view + '"]');
    // (Read in the moment the view is shown. The film goes by the clock: pressed near its end, the chosen view is
    // followed by Developed within a second, as the story of the player has it, and a second call would read that.)
    const s = await (await page.waitForFunction((view) => window.DLWModule.player.mode === view && document.getElementById("stage").dataset.view === view &&
      { summary: document.getElementById("summary").textContent, pressed: Array.from(document.querySelectorAll("#stage button[aria-pressed=true]")).map((b) => b.dataset.view) }, view, { timeout: 30000 })).jsonValue();
    check("m01: the button " + view + " shows that view and the words follow", s.pressed.length === 1 && s.pressed[0] === view && s.summary.toLowerCase().indexOf(view) === 0, s);
    if (view === "dose") {
      // PrintSim 1.2, memory "fade" (the default): the steady loss only while lit, a slow fade between passes with the chosen memory time
      const mem = await page.evaluate(([objective, resist]) => { const m = window.PrintSim.model({ objective, resist }); return { ms: m.memoryTime * 1000, memory: m.memory, after: m.memoryAfter(1, 1e-3) }; }, [OBJECTIVE, RESIST]);
      check("m01: the Dose view says the resist loses dose only while lit and fades slowly between passes, with the simulator's memory time called a teaching value",
        num(plain(s.summary), /memory time (\d+) ms, a teaching value/) === Math.round(mem.ms) && /steady rate while it is lit/.test(s.summary) && /between passes what is left fades slowly/.test(s.summary) &&
        !/recovers a little all the time/.test(s.summary) && mem.memory === "fade" && mem.after > 0.99, [s.summary, mem]);
    }
  }
  // development: what stays, against PrintSim.develop of the player
  await page.evaluate(() => window.DLWModule.player.setPhase("developed"));
  await page.waitForFunction(() => /µm³/.test(document.getElementById("result").textContent), null, { timeout: 30000 });
  const dev = await page.evaluate(() => ({ result: document.getElementById("result").textContent, stats: window.DLWModule.player.developed.stats }));
  check("m01: after development the volume shown is the one PrintSim.develop keeps, and nothing is washed away", near(num(dev.result, /([0-9.]+) µm³ of polymer stay/), dev.stats.keptVolume, 0.0051) && dev.stats.keptVolume > 0.5 && dev.stats.washedParts === 0, dev);
  // the time slider and the play button
  await page.evaluate(() => { const s = document.querySelector("#stage .pl-time input"); s.value = 500; s.dispatchEvent(new Event("input", { bubbles: true })); });
  await page.waitForFunction(() => Math.abs(window.DLWModule.player.fraction - 0.5) < 0.01, null, { timeout: 30000 });
  check("m01: the time slider scrubs the writing and pauses it", await page.evaluate(() => !window.DLWModule.player.playing && Math.abs(window.DLWModule.player.fraction - 0.5) < 0.01));
  await page.click("#stage button[data-play]");
  await page.waitForFunction(() => window.DLWModule.player.playing, null, { timeout: 10000 });
  await page.waitForFunction(() => window.DLWModule.player.fraction > 0.52 || window.DLWModule.player.mode === "developed", null, { timeout: 30000 });
  await page.focus("#stage button[data-play]"); await page.keyboard.press("Enter");
  check("m01: Play goes on writing, and the button pauses it from the keyboard", await page.evaluate(() => !window.DLWModule.player.playing && document.querySelector("#stage button[data-play]").dataset.state === "paused"));
  const canvases = await names(page);
  check("m01: the picture is described in words (aria-describedby)", canvases[0].described.length > 60, canvases[0]);
  check("m01: the key and the page use no picture file", await page.evaluate(() => document.querySelectorAll("#key svg").length === 4 && document.querySelectorAll("main img").length === 0));
  check("m01: no console errors during the interaction", v.log.length === 0, v.log);
  await v.close();
}

/* -------------------------------------------------------------------- module 3: the voxel --- */
async function module03(browser) {
  const v = await open(browser, "m03"), page = v.page;
  // what the simulator says for a power in percent and an exposure time in µs: asked through the model, not through a script
  const simOf = (power, us) => page.evaluate(([objective, resist, power, us]) => {
    const S = window.PrintSim, m = S.model({ objective, resist }), ratio = m.dotRatio(power, us / 1000), size = m.optics.voxel(ratio), win = m.dotWindow(us / 1000), r = S.resists[resist];
    // size: the simulator's voxel (the diffracted focus); gauss: the Gaussian beam of the formulas the page teaches
    return { ratio, size, win, mw: power / 100 * S.machine.referencePowerMw, w0: m.optics.gauss.w0, zR: m.optics.gauss.zR, gaussLength: ratio > 1 ? m.optics.gauss.voxel(ratio).length : 0,
      threshold: r.thresholdPercent, floor: r.floorPercent, tauRef: m.tauRef };
  }, [OBJECTIVE, RESIST, power, us]);
  const usOf = (step) => Number((2 * Math.pow(10, step / 10)).toPrecision(2));           // the logarithmic slider: 2 µs times ten per ten steps
  const cases = [[60, 10], [30, 10], [60, 16], [20, 27], [100, 27], [90, 4], [0, 10], [37, 10]];
  for (const [power, step] of cases) {
    await slide(page, "power", power); await slide(page, "exposure", step);
    const us = usOf(step), sim = await simOf(power, us), label = "m03 " + power + " % for " + us + " µs";
    const shown = { power: await text(page, "power-val"), time: await text(page, "exposure-val"), sizes: await text(page, "sizes"), state: await text(page, "voxel-state"), rule: await text(page, "rule") };
    check(label + ": power in percent and in milliwatts, exposure time in µs", num(shown.power, /^(\d+) %/) === power && near(num(shown.power, /([0-9.]+) mW/), sim.mw, 0.006) && num(shown.time, /^([0-9.]+) µs/) === us, shown);
    check(label + ": the dose shown is PrintSim's ratio", near(num(shown.sizes, /dose ([0-9.]+) × threshold/), sim.ratio, 0.0051), [shown.sizes, sim.ratio]);
    if (sim.size) {
      // the voxel shown is the simulator's (the diffracted focus of the picture); beside it the Gaussian formulas of the chart,
      // width = w0 sqrt(ln ratio) and length = 2 zR sqrt(sqrt(ratio) - 1), computed here (up to ratio 25; beyond it PrintSim's gauss.voxel)
      const width = sim.w0 * Math.sqrt(Math.log(sim.ratio)), length = sim.ratio <= 25 ? 2 * sim.zR * Math.sqrt(Math.sqrt(sim.ratio) - 1) : sim.gaussLength;
      const w = num(shown.sizes, /voxel (\d+) nm wide/), l = num(shown.sizes, /(\d+) nm long/);
      check(label + ": width and length are the simulator's voxel, taller than wide", near(w, sim.size.width * 1000, 0.51) && near(l, sim.size.length * 1000, 0.51) && l > w, [shown.sizes, sim.size]);
      check(label + ": the aspect ratio shown is length / width", near(num(shown.sizes, /([0-9.]+) times longer/), sim.size.length / sim.size.width, 0.051), shown.sizes);
      check(label + ": beside it, the Gaussian formulas of the chart", near(num(shown.sizes, /formulas of the chart give (\d+) ×/), width * 1000, 0.51) && near(num(shown.sizes, /formulas of the chart give \d+ × (\d+) nm/), length * 1000, 0.51) && near(length, sim.gaussLength, 1e-6), [shown.sizes, width, length]);
      // the markers of the chart sit on its curves (the formulas), and their labels say so
      const read = () => page.evaluate(() => window.DLWModule.plot._layout().labels.filter((L) => /^dot-/.test(L.name)).map((L) => [L.name, L.text]));
      const back = await page.evaluate(() => { const y = window.scrollY; document.getElementById("chart").scrollIntoView({ block: "center" }); window.DLWModule.plot.redraw(); return y; });
      await page.waitForFunction((want) => { const L = window.DLWModule.plot._layout().labels; return want.every((w) => L.some((x) => x.text.replace(/\u00a0/g, " ") === w + " nm")); },
        [Math.round(width * 1000), Math.round(length * 1000)], { timeout: 3000 }).catch(() => null);      // the chart draws its labels with its next picture
      const marks = await read();
      await page.evaluate((y) => window.scrollTo(0, y), back);
      const mark = (name) => { const m = marks.find((x) => x[0] === name); return m ? num(plain(m[1]), /(\d+) nm/) : NaN; };
      check(label + ": the chart's markers carry the formula sizes", mark("dot-width") === Math.round(width * 1000) && mark("dot-length") === Math.round(length * 1000), [marks, width, length]);
      // the focus height the page chose, and the part of the voxel above the glass (Astra 6, finding 10): from the job of the page's script
      const job = await page.evaluate(([objective, resist]) => { const d = window.PrintSim.plan(window.GWL.run(window.DLWModule.script).events, { objective, resist }).dots[0]; return { z: d.at[2], length: d.length }; }, [OBJECTIVE, RESIST]);
      const above = Math.min(job.length, Math.max(0, job.z + job.length / 2));
      check(label + ": the readout gives the focus height of the job and the part of the voxel above the glass and in it",
        near(num(shown.sizes, /focus set (\d+) nm above the glass/), job.z * 1000, 0.51) && near(num(shown.sizes, /so (\d+) nm of the voxel stands above it/), above * 1000, 0.51)
        && near(num(shown.sizes, /and (\d+) nm lies in the glass/), (job.length - above) * 1000, 1.01) && above > 0 && above <= job.length, [shown.sizes, job]);
      // review of the Astra 6 fixes, finding 7: the two parts shown add up to the length shown
      check(label + ": above the glass + in the glass = the length shown", num(shown.sizes, /so (\d+) nm of the voxel stands above it/) + num(shown.sizes, /and (\d+) nm lies in the glass/) === l, shown.sizes);
      const over = power > sim.win.damage;
      check(label + ": the words say " + (over ? "damaged" : "hardened"), over ? /damage/.test(shown.state) : /Above the threshold|Barely above/.test(shown.state), shown.state);
    } else {
      check(label + ": below the threshold there is no voxel", /no voxel/.test(shown.sizes) && /^Below the threshold/.test(shown.state) && power < sim.win.threshold, shown);
    }
    // dose = P² t alone: the short-exposure limit of the model, from the numbers of the resist preset
    // (tauRef: the effective exposure time of the reference line, lEff / v_ref of the diffracted focus, MODEL.md, section 5.1)
    const tauRef = sim.tauRef, simple = power * power * (us * 1e-6) / ((sim.threshold * sim.threshold - sim.floor * sim.floor) * tauRef);
    check(label + ": 'P² · t alone' is the short-exposure limit of the model, and never below the model", near(num(shown.rule, /alone: ([0-9.]+) ×/), simple, 0.0051) && simple >= sim.ratio - 1e-9, [shown.rule, simple, sim.ratio]);
  }
  // where the rule stops: the readout gives the gap to the model and says what sets it
  {
    await slide(page, "power", 60); await slide(page, "exposure", 10);
    const sim = await simOf(60, 20), rule = await text(page, "rule"), gap = (us) => page.evaluate(([objective, resist, us]) => { const S = window.PrintSim, m = S.model({ objective, resist }); return m.dotK * Math.pow(0.5 * m.referencePowerMw, 2) * us * 1e-6 / m.dotRatio(50, us / 1000); }, [OBJECTIVE, RESIST, us]);
    const alone = num(rule, /alone: ([0-9.]+) ×/);
    check("m03: the readout gives how far P² · t alone lies above the model at this setting", near(num(rule, /threshold, ([0-9.]+) times the dose of the model/), alone / sim.ratio, 0.011), [rule, sim.ratio]);
    check("m03: it gives the gap at both ends of the exposure slider, as PrintSim does", near(num(rule, /at 2 µs the rule gives ([0-9.]+) times the model's dose/), await gap(2), 0.0051) && near(num(rule, /at 1000 µs ([0-9.]+) times\)/), await gap(1000), 0.51), [rule, await gap(2), await gap(1000)]);
    check("m03: it names the floor power of the preset as the cause, and as a chosen value", num(rule, /floor power of the model, ([0-9.]+) %/) === sim.floor && /chosen for the model, not measured/.test(rule), rule);
    const prose = plain(await page.evaluate(() => document.querySelector("main").textContent)).replace(/\s+/g, " ");
    check("m03: the text says that the gap belongs to the model and is not measured", /floor power, and not by a measurement/.test(prose) && /Yang et al\. 2019/.test(prose), "");
    // F1 (PrintSim 1.2, the net dose): the departure from P² t is the recovery of the resist during the exposure, and below the floor power nothing hardens
    const floorUs = await page.evaluate(([objective, resist]) => { const m = window.PrintSim.model({ objective, resist }); return { below: m.dotRatio(m.floorPercent - 0.5, 1e6), win: m.dotWindow(1e6).threshold, floor: m.floorPercent }; }, [OBJECTIVE, RESIST]);
    check("m03: the text explains the departure by the recovery of the resist (the net dose), with nothing hardening below the floor power, as PrintSim does",
      /the resist recovers while it is exposed/.test(prose) && /below one power, the floor power, the light never gets ahead of the recovery and nothing hardens/.test(prose) && floorUs.below < 1 && near(floorUs.win, floorUs.floor, 0.01), floorUs);
    // the damage rule and the sizes the text gives, against every setting of the sliders
    const all = await page.evaluate(([objective, resist]) => {
      const S = window.PrintSim, m = S.model({ objective, resist }), damage = S.resists[resist].damagePercent, out = { damage, minA: 9, maxA: 0, minG: 9, maxG: 0, maxW: 0, maxL: 0, inRange: 0 };
      for (let p = 0; p <= damage; p++) for (let step = 0; step <= 27; step++) {
        const us = Number((2 * Math.pow(10, step / 10)).toPrecision(2)), ratio = m.dotRatio(p, us / 1000), v = ratio >= 1 ? m.optics.voxel(ratio) : null;
        if (!v || !(v.width > 0)) continue;
        const a = v.length / v.width, f = m.optics.gauss.voxel(ratio);
        out.minA = Math.min(out.minA, a); out.maxA = Math.max(out.maxA, a); out.maxW = Math.max(out.maxW, v.width); out.maxL = Math.max(out.maxL, v.length);
        out.minG = Math.min(out.minG, f.length / f.width); out.maxG = Math.max(out.maxG, f.length / f.width);
        if (ratio >= 1.2 && ratio <= 5 && (v.width < 0.095 || v.width > 0.305 || v.length < 0.27 || v.length > 0.83)) out.inRange++;
      }
      // the Gaussian formulas against the diffracted focus: dose ratios 1.1 to 2 in steps of 0.005, and at 5
      let dw = 0, dl = 0;
      for (let r = 1.1; r <= 2 + 1e-9; r += 0.005) { const v = m.optics.voxel(r), f = m.optics.gauss.voxel(r); dw = Math.max(dw, Math.abs(f.width / v.width - 1)); dl = Math.max(dl, 1 - f.length / v.length); }
      out.nearWidth = dw; out.nearLength = dl; out.farLength = m.optics.gauss.voxel(5).length / m.optics.voxel(5).length - 1;
      return out;
    }, [OBJECTIVE, RESIST]);
    check("m03: the largest undamaged voxel named in the text is the model's", plain(await text(page, "largest")) === all.maxW.toFixed(1) + " × " + all.maxL.toFixed(1) + " µm", [await text(page, "largest"), all]);
    check("m03: the aspect ratios named in the text are those of the formulas and of the diffracted focus over every undamaged voxel of the sliders",
      plain(await text(page, "gauss-aspect")) === all.minG.toFixed(1) + " to " + all.maxG.toFixed(1) && all.maxG / all.minG > 1.3
      && plain(await text(page, "aspect")) === (all.minA.toFixed(1) === all.maxA.toFixed(1) ? all.minA.toFixed(1) : all.minA.toFixed(1) + " to " + all.maxA.toFixed(1)) && all.maxA - all.minA < 0.1
      && /stays about [0-9.]+( to [0-9.]+)? times longer than wide at every dose/.test(prose), all);
    const kpAspect = num(await page.evaluate(() => document.querySelector(".keypoints").textContent), /ellipsoid, about ([0-9.]+) times longer than wide/);
    check("m03: the key point gives the aspect of the diffracted focus over the sliders (about 2.7, physics review 1.2, finding 6)", kpAspect >= all.minA - 0.05 && kpAspect <= all.maxA + 0.05, [kpAspect, all.minA, all.maxA]);
    check("m03: '100 to 300 nm across, 300 to 800 nm long' holds from just above the threshold to five times the threshold dose", all.inRange === 0 && /100 to 300 nm across but 300 to 800 nm long/.test(prose) && /just above the threshold to about five times the threshold/.test(prose), all);
    // F2 (PrintSim 1.2): the page says that the simulator computes the diffracted focus, and how far the Gaussian formulas lie from it
    check("m03: the text says that the picture uses the diffracted focus, and gives how far the Gaussian formulas differ, as PrintSim computes it",
      /does not use the Gaussian beam: it computes the focus that diffraction gives/.test(prose) && plain(await text(page, "near-from")) === "1.1" && plain(await text(page, "near-to")) === "2"
      && num(await text(page, "near-width"), /^(\d+) %/) === Math.ceil(100 * all.nearWidth) && num(await text(page, "near-length"), /^(\d+) %/) === Math.round(100 * all.nearLength)
      && num(await text(page, "far-length"), /^(\d+) %/) === Math.round(100 * all.farLength) && all.nearLength > 0.05 && all.farLength > 0.05, all);
    await slide(page, "power", 100); await slide(page, "exposure", 0);
    const state = await text(page, "voxel-state");
    check("m03: above the damage limit the words give the rule as it is: a limit on power at any exposure time, a teaching rule", num(state, /above ([0-9.]+) % power/) === all.damage && /whatever the exposure time/.test(state) && /teaching rule/.test(state), state);
    // the caption of the picture follows the state
    const caption = () => page.evaluate(() => document.querySelector("#stage .pl-caption").textContent);
    await slide(page, "power", 0);
    const none = await caption();
    await slide(page, "power", 60); await slide(page, "exposure", 10);
    const some = await caption();
    check("m03: below the threshold the caption says that nothing hardens", /nothing hardens/.test(none) && !/a single voxel hardens/.test(none), none);
    check("m03: above the threshold the caption says that a voxel hardens", /a single voxel hardens/.test(some) && !/nothing hardens/.test(some), some);
    await slide(page, "power", 0); await playerShows(page);
    check("m03: the caption stays right after the player loaded the job", /nothing hardens/.test(await caption()) && /teaching simulation/i.test(await caption()), await caption());
    // 0 % is "laser off": such a job exposes nothing and has no voxel to read. The page says so in its words, in the
    // caption and in the picture, and the readout still gives the dose of the model (none).
    await page.waitForFunction(() => /nothing was exposed/.test((document.querySelector("#stage .s3d-status") || {}).textContent || ""), null, { timeout: 30000 }).catch(() => null);
    const off = await page.evaluate(() => ({ state: document.getElementById("voxel-state").textContent, sizes: document.getElementById("sizes").textContent, caption: document.querySelector("#stage .pl-caption").textContent,
      dots: window.DLWModule.player.job.dots.length, status: (document.querySelector("#stage .s3d-status") || {}).textContent }));
    check("m03: at 0 % the laser is off: the words, the caption and the picture say that nothing is exposed, and the readout gives dose 0 and no voxel",
      /the laser is off, so nothing is exposed and nothing hardens/.test(off.state) && /^At 0 % the laser is off: the job exposes nothing/.test(off.caption) && !/Dose: the surface/.test(off.caption) &&
      off.dots === 0 && /^developed: nothing was exposed, the glass is empty/.test(off.status) && /^dose 0\.00 × threshold · no voxel/.test(plain(off.sizes)), off);
    await slide(page, "power", 1); await playerShows(page);
    const low = { state: await text(page, "voxel-state"), caption: await caption(), dots: await page.evaluate(() => window.DLWModule.player.job.dots.length) };
    check("m03: at 1 % the laser is on: one exposure below the threshold, with the words of a dose that is too small",
      low.dots === 1 && /nothing hardens, the resist stays liquid/.test(low.state) && !/laser is off/.test(low.state + low.caption) && /the dose stays below the threshold/.test(low.caption), low);
  }
  // the focus moves with the exposure, and the page says so (finding 10)
  {
    await slide(page, "power", 80); await slide(page, "exposure", 5); const short = num(await text(page, "sizes"), /focus set (\d+) nm/);
    await slide(page, "exposure", 27); const long = num(await text(page, "sizes"), /focus set (\d+) nm/);
    const prose = plain(await page.evaluate(() => document.querySelector("main").textContent)).replace(/\s+/g, " ");
    check("m03: a longer exposure moves the focus higher, and the text says that the script moves the focus with the voxel", long > short && /it moves the focus with the size of the voxel/.test(prose) && /how much of the voxel stands above the glass/.test(prose), [short, long]);
  }
  // the rule of the text: twice the power, four times the dose (at any exposure time)
  await slide(page, "exposure", 10); await slide(page, "power", 30); const d30 = num(await text(page, "sizes"), /dose ([0-9.]+)/);
  await slide(page, "power", 60); const d60 = num(await text(page, "sizes"), /dose ([0-9.]+)/);
  check("m03: doubling the power gives four times the dose", near(d60 / d30, 4, 0.06), [d30, d60]);
  // four times the exposure time does the same only for short exposures (the simple rule), less in the model
  await slide(page, "power", 30); await slide(page, "exposure", 16);
  const r4 = num(await text(page, "rule"), /alone: ([0-9.]+)/), m4 = num(await text(page, "sizes"), /dose ([0-9.]+)/);
  await slide(page, "exposure", 10);
  const r1 = num(await text(page, "rule"), /alone: ([0-9.]+)/);
  check("m03: with P² · t alone, " + usOf(16) / usOf(10) + " times the exposure time gives that factor in dose; the model gives less", near(r4 / r1, usOf(16) / usOf(10), 0.05) && m4 < r4, [r1, r4, m4]);

  // the keyboard, and the print job behind the picture
  await slide(page, "power", 60); await slide(page, "exposure", 10);
  await page.focus("#power"); await page.keyboard.press("ArrowRight");
  check("m03: the arrow key on the power slider changes the numbers at once", /^61 %/.test(await text(page, "power-val")) && num(await text(page, "sizes"), /dose ([0-9.]+)/) > d60);
  await page.focus("#exposure"); await page.keyboard.press("ArrowRight");
  check("m03: the arrow key on the time slider changes the exposure time", num(await text(page, "exposure-val"), /^([0-9.]+) µs/) === usOf(11));
  const lab = await checkLab(page, "m03");
  check("m03: the script carries the power and the exposure time of the sliders (in ms)", lab.first && lab.first.power === 61 && near(lab.first.exposure, usOf(11) / 1000, 1e-9) && lab.dots === 1, lab.first);
  await playerShows(page);
  const p = await page.evaluate(() => { const pl = window.DLWModule.player, d = pl.job.dots[0]; return { script: pl.script, wanted: window.DLWModule.script, power: d.power, exposure: d.exposure, z: d.at[2], length: d.length, mode: pl.mode, playing: pl.playing, sizes: document.getElementById("sizes").textContent }; });
  check("m03: the player shows the job of the sliders, developed and at rest", p.script === lab.script && p.power === 61 && p.mode === "developed" && !p.playing, p);
  check("m03: the size shown is the size of the voxel in the player's job", num(plain(p.sizes), /(\d+) nm long/) === Math.round(p.length * 1000), p);
  check("m03: the voxel stands on the glass (its lower end is just below the surface)", p.z - p.length / 2 < 0 && p.z - p.length / 2 > -0.2 * p.length, p);
  await page.evaluate(() => window.DLWModule.player.setPhase("developed"));
  await page.waitForFunction(() => window.DLWModule.player.developed, null, { timeout: 30000 });
  check("m03: after development the voxel stays on the glass", await page.evaluate(() => { const s = window.DLWModule.player.developed.stats; return s.keptVolume > 0 && s.washedParts === 0; }));
  const canvases = await names(page);
  check("m03: picture and chart have names, the picture is described in words", canvases.length === 2 && canvases[0].described.length > 40 && /61 percent/.test(canvases[1].name), canvases);
  check("m03: no console errors during the interaction", v.log.length === 0, v.log);
  check("m03: no sideways scroll after the interaction", (await sideways(page)) <= 0);
  await v.close();
}

/* ---------------------------------------------------------------- module 4: the threshold --- */
async function module04(browser) {
  const v = await open(browser, "m04"), page = v.page;
  const SPEED = num((await labJob(page)).script, /ScanSpeed ([0-9.]+)/), Z = num((await labJob(page)).script, /^3 0 ([0-9.]+)$/m);
  const simOf = (power) => page.evaluate(([objective, resist, power, speed]) => {
    const S = window.PrintSim, m = S.model({ objective, resist });
    const ratio = m.lineRatio(power, speed), dose = ratio > 1 ? m.optics.lineSize(ratio) : null;     // dose: where the dose of the pass (the chart's curve) crosses the threshold
    return { ratio, size: m.lineSize(power, speed), dose, next: m.lineSize(power + 1, speed), win: m.window(speed), mw: power / 100 * S.machine.referencePowerMw, focus: m.optics.fwhm.intensity.lateral,
      curve: [0, 0.05, 0.1, 0.2].map((y) => m.optics.lineDoseAt(ratio, y, 0)) };
  }, [OBJECTIVE, RESIST, power, SPEED]);
  for (const power of [45, 20, 35, 36, 60, 85, 86, 100, 1]) {
    await slide(page, "power", power);
    const sim = await simOf(power), label = "m04 " + power + " %";
    const shown = { power: await text(page, "power-val"), note: await text(page, "note"), numbers: await text(page, "numbers"), window: await text(page, "window") };
    check(label + ": power in percent and milliwatts, and the dose of PrintSim", num(shown.power, /^(\d+) %/) === power && near(num(shown.power, /([0-9.]+) mW/), sim.mw, 0.006) && near(num(shown.numbers, /dose in the middle ([0-9.]+) ×/), sim.ratio, 0.0051), [shown, sim.ratio]);
    check(label + ": the writing window is called the model's, teaching values that do not carry over between machines (finding 3)", /^writing window of the model at/.test(shown.window) && /teaching values, not a recipe/.test(shown.window) && /differs from machine to machine/.test(shown.window), shown.window);
    check(label + ": the writing window shown is PrintSim's at this speed", near(num(shown.window, /: ([0-9.]+) % to/), sim.win.threshold, 0.051) && near(num(shown.window, /to ([0-9.]+) %/), sim.win.damage, 0.051) && near(num(shown.window, /at ([0-9.]+) mm\/s/), SPEED / 1000), shown.window);
    const hard = power > sim.win.threshold && sim.size;
    if (hard) {
      const width = sim.size.width;                                                     // the simulator's line (the net-dose contour of PrintSim 1.2)
      check(label + ": the line is as wide and as tall as PrintSim says", near(num(shown.numbers, /line (\d+) nm wide/), width * 1000, 0.51) && near(num(shown.numbers, /(\d+) nm tall/), sim.size.height * 1000, 0.51) && sim.size.height > sim.size.width, [shown.numbers, sim.size]);
      // the chart: the dose across the line is PrintSim's line profile, and the band marked lies where it crosses the threshold (within 2 nm)
      const drawn = await page.evaluate((edge) => [0, 50, 100, 200, edge].map((x) => window.DLWModule.doseAt(x)), sim.size.width * 500);
      check(label + ": the chart's curve is PrintSim's dose across the line, and the width marked lies where it crosses the threshold (within 2 nm)",
        [0, 1, 2, 3].every((i) => near(drawn[i], sim.curve[i], 1e-9)) && near(drawn[0], sim.ratio, 1e-6) && sim.dose && Math.abs(sim.dose.width - sim.size.width) < 0.002 && Math.abs(drawn[4] - 1) < 0.03, [drawn, sim.curve, sim.dose, sim.size]);
      const focus = sim.focus, over = power > sim.win.damage;
      check(label + ": the height of the line in free resist and the part above the glass, from the focus height of the script (finding 10)",
        Z > 0 && near(num(shown.numbers, /(\d+) nm tall in free resist/), sim.size.height * 1000, 0.51) && near(num(shown.numbers, /(\d+) nm of it above the glass/), Math.min(sim.size.height, Z + sim.size.height / 2) * 1000, 0.51), [shown.numbers, Z, sim.size.height]);
      if (over) check(label + ": above the damage limit the words say so, as the model's limit, not as a fact about a real resist", /^Above the damage limit of the model/.test(shown.note) && /depends on the resist, the machine and the speed/.test(shown.note) && !/micro-explosions damage the resist/.test(shown.note), shown.note);
      else check(label + ": the share of the focus width is width / the width of the diffracted focus at half its peak intensity", /^Inside the writing window/.test(shown.note) && near(num(shown.note, /line is (\d+) %/), 100 * width / focus, 0.51) && near(num(shown.note, /focus is (\d+) nm/), focus * 1000, 0.51), [shown.note, width, focus]);
      if (power === 45) check(label + ": at the start setting the line is narrower than the focus", width < focus && num(shown.note, /line is (\d+) %/) < 100, shown.note);
      if (power < 100) check(label + ": one percent more power widens the line by what PrintSim says", near(num(shown.numbers, /more power: (\d+) nm wider/), (sim.next.width - sim.size.width) * 1000, 0.51), [shown.numbers, sim.next.width - sim.size.width]);
    } else check(label + ": below the threshold nothing is written", /^Below the threshold/.test(shown.note) && /no line/.test(shown.numbers), shown);
  }
  // the percentages are teaching values; what 100 % means is the model's reference power, and another system's differs
  {
    const prose = plain(await page.evaluate(() => document.querySelector("main").textContent)).replace(/\s+/g, " ");
    const ref = await page.evaluate(() => window.PrintSim.machine.referencePowerMw);
    // review of the Astra 6 fixes, finding 5: the measured thresholds carry their speed and the source's own term
    const speedSaid = prose.match(/20\s*% in dip-in writing and at 35\s*% in their immersion configuration, both at a writing speed of 100\s*µm\/s, while this page writes at ([\d.]+)\s*mm\/s/);
    // finding 3: the paper stands in the home page's source list
    check("m04: Schulz et al. 2025 is listed under \"Where the numbers come from\"", ((fs.readFileSync(path.join(ROOT, "index.html"), "utf8").match(/<ol>[^]*?<\/ol>/) || [""])[0]).includes("arXiv.2510.21444"));
    const pageSpeed = (await page.evaluate(() => window.PrintSim.resists["ip-dip"].referenceSpeed)) / 1000;
    check("m04: the Schulz thresholds are given with their speed (100 µm/s) beside the page's own speed, in the source's term", !!speedSaid && +speedSaid[1] === pageSpeed && !/through the substrate/.test(prose), [(prose.match(/The same group[^.]*\./) || [])[0], pageSpeed]);
    check("m04: the text calls the percentages teaching values, gives the model's 100 % in mW and a measured other calibration", num(prose, /here 100 % stands for ([0-9.]+) mW/) === ref && /100 % is 68 mW/.test(prose) && /Schulz et al\. 2025/.test(prose) && /teaching values of the simulator/.test(prose) && /teaching values, not a recipe/.test(prose), ref);
    // PrintSim 1.2, memory "fade": how close two lines can be also depends on how much of the first the resist remembers when the second comes
    check("m04: the resolution paragraph names the memory of the resist beside the light each line puts beside it", /how much of the first line the resist still remembers when the second one comes/.test(prose) && !/forgets/.test(prose));
  }
  // the point of the text: just above the threshold the width reacts strongly, far above it weakly
  await slide(page, "power", 37); const near1 = num(await text(page, "numbers"), /more power: (\d+) nm/);
  await slide(page, "power", 80); const far1 = num(await text(page, "numbers"), /more power: (\d+) nm/);
  check("m04: one percent of power changes the width far more just above the threshold than high in the window", near1 > 3 * far1, [near1, far1]);

  await slide(page, "power", 45);
  await page.focus("#power"); await page.keyboard.press("ArrowRight");
  check("m04: the arrow key on the slider changes the numbers at once", /^46 %/.test(await text(page, "power-val")));
  const lab = await checkLab(page, "m04");
  check("m04: the script carries the power of the slider", lab.first && lab.first.power === 46 && lab.segments === 1, lab.first);
  await playerShows(page);
  const p = await page.evaluate(() => { const pl = window.DLWModule.player, s = pl.job.segments[0]; return { script: pl.script, power: s.power, width: s.width, state: s.state, mode: pl.mode, playing: pl.playing, numbers: document.getElementById("numbers").textContent }; });
  check("m04: the player shows the job of the slider, developed and at rest", p.script === lab.script && p.power === 46 && p.mode === "developed" && !p.playing && p.state === "ok", p);
  check("m04: the width shown is the width of the line in the player's job", num(plain(p.numbers), /line (\d+) nm wide/) === Math.round(p.width * 1000), p);
  // too little and too much, in the player
  for (const [power, state] of [[20, "under"], [95, "over"]]) {
    await slide(page, "power", power); await playerShows(page);
    check("m04: at " + power + " % the line of the player's job is '" + state + "'", await page.evaluate((state) => window.DLWModule.player.job.segments[0].state === state, state));
  }
  await page.evaluate(() => window.DLWModule.player.setPhase("developed"));
  await page.waitForFunction(() => window.DLWModule.player.developed, null, { timeout: 30000 });
  await slide(page, "power", 20); await playerShows(page);
  await page.evaluate(() => window.DLWModule.player.setPhase("developed"));
  await page.waitForFunction(() => window.DLWModule.player.developed, null, { timeout: 30000 });
  check("m04: at 20 % nothing is left after development", await page.evaluate(() => window.DLWModule.player.developed.stats.keptVolume === 0));
  // every line the page calls written must stand on the glass: a line that floats is washed away (module 12, folder 11-development)
  const lost = [];
  for (let power = Math.floor((await simOf(45)).win.threshold) + 1; power <= 100; power++) {
    await slide(page, "power", power);
    const said = await text(page, "note"), d = await develops(page, await page.evaluate(() => window.DLWModule.script));
    if (/^Below/.test(said) || !(d.keptVolume > 0) || d.washedParts !== 0) lost.push([power, said.slice(0, 20), d]);
  }
  check("m04: from the threshold to 100 % the written line stays on the glass after development", lost.length === 0, lost.slice(0, 3));
  for (const power of [36, 40]) {
    await slide(page, "power", power); await playerShows(page);
    await page.evaluate(() => window.DLWModule.player.setPhase("developed"));
    await page.waitForFunction(() => window.DLWModule.player.developed, null, { timeout: 30000 });
    check("m04: at " + power + " % the player keeps the line on the glass", await page.evaluate(() => { const s = window.DLWModule.player.developed.stats; return s.keptVolume > 0 && s.washedParts === 0; }), await page.evaluate(() => window.DLWModule.player.developed.stats));
  }
  await slide(page, "power", 20); await playerShows(page);
  // Play tells the story again
  await page.click("#stage button[data-play]");
  await page.waitForFunction(() => window.DLWModule.player.playing && window.DLWModule.player.mode === "writing", null, { timeout: 10000 });
  check("m04: Play tells the story of the job again, from the writing", true);
  const canvases = await names(page);
  check("m04: picture and chart have names, the picture is described in words", canvases.length === 2 && canvases[0].described.length > 40 && /20 percent/.test(canvases[1].name), canvases);
  check("m04: no console errors during the interaction", v.log.length === 0, v.log);
  check("m04: no sideways scroll after the interaction", (await sideways(page)) <= 0);
  await v.close();
}

/* ------------------------------------------------------------- module 5: the two resists --- */
async function module05(browser) {
  const v = await open(browser, "m05"), page = v.page;
  // the story plays by itself once: exposure, then development, then it stops
  await page.waitForFunction(() => window.DLWModule.clock > 0.2 && window.DLWModule.stage.playing, null, { timeout: 30000 });
  check("m05: the exposure starts by itself, with the slider at 0 %", /^0 %/.test(await text(page, "develop-val")) && /^Exposing/.test(await text(page, "note")));
  const numbers = await text(page, "numbers");
  const sim = await page.evaluate(([objective, resist, power, speed]) => window.PrintSim.model({ objective, resist }).lineSize(power, speed), [OBJECTIVE, RESIST, num(numbers, /(\d+) % power/), num(numbers, /([0-9.]+) mm\/s/) * 1000]);
  check("m05: the line size shown is PrintSim's for the power and the speed named beside it", near(num(numbers, /lines (\d+) nm wide/), sim.width * 1000, 0.51) && near(num(numbers, /and (\d+) nm tall/), sim.height * 1000, 0.51), [numbers, sim]);
  check("m05: what is chosen for the picture is called so", /chosen for the picture/.test(numbers));
  check("m05: the trench of the positive resist is labelled: the same cross-section, chosen for the picture", /trench in the positive resist is drawn with the same cross-section: chosen for the picture, a positive resist has its own threshold/.test(numbers), numbers);
  const state = () => page.evaluate(() => { const m = window.DLWModule; return { develop: m.develop, clock: m.clock, playing: m.stage.playing, film: m.film.triangles, marks: m.marks.triangles,
    value: document.getElementById("develop-val").textContent, slider: Number(document.getElementById("develop").value), note: document.getElementById("note").textContent, name: document.getElementById("scene").getAttribute("aria-label") }; });
  const settle = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const seen = {};
  for (const percent of [0, 50, 100]) {
    await slide(page, "develop", percent); await settle();
    const s = seen[percent] = await state();
    check("m05 development " + percent + " %: the number, the state and the words follow the slider", /^(\d+)/.exec(plain(s.value))[1] == percent && near(s.develop, percent / 100, 1e-9) && !s.playing &&
      (percent === 0 ? /^Exposed/ : percent === 100 ? /^Developed/ : /^Developing/).test(s.note) && s.name.indexOf(s.note) >= 0, s);
  }
  check("m05: before development the exposed lines are marked in the film and the film is whole", seen[0].marks > 0 && seen[0].film < seen[100].film, seen);
  check("m05: after development the exposed lines are gone from the positive film: trenches", seen[100].marks === 0 && seen[50].marks > 0 && seen[50].marks < seen[0].marks, [seen[0].marks, seen[50].marks, seen[100].marks]);
  await page.focus("#develop"); await page.keyboard.press("ArrowLeft"); await settle();
  check("m05: the arrow key on the slider changes the development", /^99 %/.test(await text(page, "develop-val")) && near((await state()).develop, 0.99, 1e-9));
  await page.click("#again");
  await page.waitForFunction(() => window.DLWModule.stage.playing && window.DLWModule.clock > 0.1 && window.DLWModule.clock < 3, null, { timeout: 10000 });
  const again = await state();
  check("m05: Expose again starts the exposure anew, with nothing developed", again.develop === 0 && /^Exposing/.test(again.note) && again.slider === 0, again);
  await page.click("button[data-play]");
  check("m05: the Pause button stops it", await page.evaluate(() => !window.DLWModule.stage.playing && document.querySelector("button[data-play]").dataset.state === "paused"));
  await slide(page, "develop", 100); await settle();
  await page.focus("button[data-play]"); await page.keyboard.press("Enter");
  await page.waitForFunction(() => window.DLWModule.stage.playing && window.DLWModule.clock < 3, null, { timeout: 10000 });
  check("m05: Play after the end tells the story again from the exposure", true);
  check("m05: no console errors during the interaction", v.log.length === 0, v.log);
  check("m05: no sideways scroll after the interaction", (await sideways(page)) <= 0);
  await v.close();
}

/* ------------------------------------ the lab links of modules 2 and 6: nothing is washed away --- */
async function labLinks(browser) {
  for (const key of Object.keys(OTHERS)) {
    const v = await open(browser, key), page = v.page;
    // these pages draw by hand and do not load the interpreter or the simulator: the test brings what is missing
    for (const [name, file] of [["GWL", "gwl.js"], ["PrintSim", "sim.js"]]) if (!(await page.evaluate((name) => !!window[name], name))) await page.addScriptTag({ path: path.join(ROOT, "assets", "lab", file) });
    const lab = await labJob(page);
    check(key + ": the script of the lab link runs without errors or warnings", lab.ok && lab.problems.length === 0 && lab.segments + lab.dots > 0, lab.problems);
    const d = await page.evaluate(([objective, resist, script]) => {
      const S = window.PrintSim, job = S.plan(window.GWL.run(script).events, { objective, resist });
      const f = S.field(job, { box: job.fieldBox, maxCells: 2400000, maxSide: 400 }); f.addUntil(Infinity);
      const hard = job.segments.concat(job.dots).filter((x) => x.state !== "under");
      return { stats: S.develop(f).stats, hard: hard.length, floating: hard.filter((x) => (x.at ? x.at[2] - x.length / 2 : Math.min(x.a[2], x.b[2]) - x.height / 2) > 0).length,
        findings: S.inspect(job, null).filter((r) => r.level === "error" || r.level === "warning").map((r) => r.title) };
    }, [lab.objective, lab.resist, lab.script]);
    check(key + ": every exposure of the lab job that hardens reaches the glass", d.hard > 0 && d.floating === 0, d);
    check(key + ": after development the lab job leaves polymer on the glass and no loose part", d.stats.keptVolume > 0 && d.stats.washedParts === 0, d.stats);
    check(key + ": the simulator has no warning about anchoring or development", !d.findings.some((t) => /anchor|Development|Loose/i.test(t)), d.findings);
    if (key === "m02") {
      // above the damage limit of the model the words say so, as modules 3 and 4 do
      const damage = await page.evaluate(() => window.PrintSim.model({ objective: "63x", resist: "ip-dip" }).dotWindow(0.02).damage);
      await slide(page, "power", 100);
      const over = await text(page, "voxel-state");
      await slide(page, "power", Math.floor(damage));
      const under = await text(page, "voxel-state");
      check("m02: above the damage limit of the model the words name it as the model's teaching value, not as a fact about a real resist", /One voxel hardens/.test(over) && num(over, /damage limit of the model \(([0-9.]+) % power\)/) === Math.round(damage) && /model counts the resist as damaged/.test(over) && !/would be damaged/.test(over), over);
      check("m02: at the damage limit and below there is no such word", /One voxel hardens/.test(under) && !/damage/.test(under), under);
    }
    check(key + ": no console errors", v.log.length === 0, v.log);
    await v.close();
  }
}

(async () => {
  const browser = await chromium.launch();
  try {
    for (const part of [layouts, reduced, noWebgl, module01, module03, module04, module05, labLinks]) {
      try { await part(browser); } catch (e) { check(part.name + ": ran to its end", false, String(e && e.stack || e).split("\n").slice(0, 3).join(" | ")); }
    }
  } finally { await browser.close(); }
  if (SHOTS) console.log("pictures: " + SHOTS);
  console.log(passed + " passed, " + failed + " failed");
  process.exit(failed ? 1 : 0);
})();
