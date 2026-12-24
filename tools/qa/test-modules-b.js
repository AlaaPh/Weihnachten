// The 3D animations of the course modules in folders 07, 08, 10 and 11 (modules 8, 9, 11 and 12
// since Safety moved to module 7; the numbers below are folder numbers): every page from disk, wide and narrow,
// light and dark, with reduced motion and with WebGL taken away.
//
//     node tools/qa/test-modules-b.js            all four modules
//     node tools/qa/test-modules-b.js 10         only the modules whose folder name contains "10"
//     node tools/qa/test-modules-b.js --shots    also one small picture per module into os.tmpdir()
//
// What is asserted: no script errors, no failed requests, no sideways scroll; every canvas has a
// name; every control changes the numbers it should, and those numbers equal what PrintSim (or the
// formula, computed here) gives for the values of the controls; the link to the print lab decodes
// to a script that GWL.run accepts. Expected numbers are never copied from the pages: they are
// computed in the page's own copy of PrintSim from the slider values and from the script the link
// carries. Needs playwright (pre-installed in the cloud sessions). Last line: "N passed, 0 failed".
const { chromium } = require("playwright");
const path = require("path");
const os = require("os");
const root = path.resolve(__dirname, "..", "..") + path.sep;
const args = process.argv.slice(2);
const shots = args.includes("--shots");
const only = args.filter((a) => !a.startsWith("--"));

let passed = 0, failed = 0;
function check(where, what, ok, detail) {
  if (ok) { passed++; return; }
  failed++;
  console.log("FAIL  " + where + ": " + what + (detail !== undefined ? "   [" + String(typeof detail === "string" ? detail : JSON.stringify(detail)).slice(0, 400) + "]" : ""));
}
const near = (a, b, tol) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= tol;
const num = (text) => parseFloat(String(text).replace(/^[^0-9+-]*/, ""));      // the first number in a text

/* ------------------------------------------------------------------ helpers that run in the page --- */
// Set a slider as a visitor would (value, then the input event).
async function slide(page, id, value) {
  await page.evaluate(([id, value]) => { const el = document.getElementById(id); el.value = value; el.dispatchEvent(new Event("input", { bubbles: true })); }, [id, value]);
}
const text = (page, id) => page.evaluate((id) => document.getElementById(id).textContent, id);
// The script the lab link carries, decoded here (base64url of UTF-8, as assets/lab/lab.js reads it), and what GWL.run says to it.
async function labJob(page) {
  return page.evaluate(() => {
    const a = document.getElementById("lab-link"), hash = (a.getAttribute("href") || "").split("#")[1] || "", q = {};
    hash.split("&").forEach((part) => { const i = part.indexOf("="); if (i > 0) q[part.slice(0, i)] = part.slice(i + 1); });
    let script = null;
    try {
      const b64 = (q.script || "").replace(/-/g, "+").replace(/_/g, "/"), bin = atob(b64 + "===".slice((b64.length + 3) % 4));
      script = new TextDecoder("utf-8", { fatal: true }).decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
    } catch (e) { script = null; }
    const out = { href: a.getAttribute("href"), script, objective: q.objective, resist: q.resist, ok: false, errors: [], paths: 0 };
    if (script == null) return out;
    const run = GWL.run(script);
    out.ok = run.ok !== false;
    out.errors = (run.problems || []).filter((p) => p.level === "error").map((p) => p.message);
    out.paths = run.events.filter((e) => e.type === "path").length;
    out.knownMachine = !!PrintSim.objectives[q.objective] && !!PrintSim.resists[q.resist];
    return out;
  });
}
// Plan the script of the link with PrintSim; optionally develop it with the options the player uses.
async function simulate(page, develop) {
  return page.evaluate((develop) => {
    const a = document.getElementById("lab-link"), hash = a.getAttribute("href").split("#")[1], q = {};
    hash.split("&").forEach((part) => { const i = part.indexOf("="); q[part.slice(0, i)] = part.slice(i + 1); });
    const b64 = q.script.replace(/-/g, "+").replace(/_/g, "/"), bin = atob(b64 + "===".slice((b64.length + 3) % 4));
    const script = new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
    const job = PrintSim.plan(GWL.run(script).events, { objective: q.objective, resist: q.resist });
    const out = { script, duration: job.duration, writeTime: job.writeTime, length: job.length, segments: job.segments.length,
      warnings: job.findings.filter((f) => f.level === "warning" || f.level === "error").map((f) => f.message),
      first: job.segments[0] ? { a: job.segments[0].a, b: job.segments[0].b, power: job.segments[0].power, speed: job.segments[0].speed, width: job.segments[0].width, height: job.segments[0].height, ratio: job.segments[0].ratio } : null,
      heights: Array.from(new Set(job.segments.map((g) => g.a[2].toFixed(4)))).length };
    const strokes = {};
    job.segments.forEach((g) => { strokes[g.event] = (strokes[g.event] || 0) + 1; });
    out.single = Object.keys(strokes).filter((k) => strokes[k] === 1).length;
    if (develop) {
      const f = PrintSim.field(job, { box: job.fieldBox, maxCells: 400000, maxSide: 400 });
      f.addUntil(Infinity, 1e9);
      out.stats = PrintSim.develop(f).stats;
    }
    return out;
  }, develop);
}
const waitDone = (page) => page.waitForFunction(() => document.getElementById("r-result").dataset.state === "done", null, { timeout: 20000 });
// With WebGL the 3D picture is named anew when its job changed: wait until the name of the first canvas says so.
async function named(page, where, fragment, webgl) {
  if (!webgl) return;
  const ok = await page.waitForFunction((fragment) => (document.querySelector(".animation canvas").getAttribute("aria-label") || "").indexOf(fragment) >= 0, fragment, { timeout: 15000 }).then(() => true, () => false);
  check(where, "the 3D picture is named after the new job (\"" + fragment + "\")", ok, await page.evaluate(() => document.querySelector(".animation canvas").getAttribute("aria-label")));
}
// A slider answers to the keyboard: an arrow key moves it by one step and its number follows.
async function keyboard(page, where, id, valueId) {
  const before = await page.evaluate(([id, valueId]) => { const el = document.getElementById(id); el.focus(); return [el.value, document.getElementById(valueId).textContent, document.getElementById(valueId).closest("label") === el.closest("label")]; }, [id, valueId]);
  await page.keyboard.press("ArrowRight");
  const after = await page.evaluate(([id, valueId]) => [document.getElementById(id).value, document.getElementById(valueId).textContent], [id, valueId]);
  check(where, "slider #" + id + " moves with the arrow key and its number, a <span> in its <label>, follows", before[2] && after[0] !== before[0] && after[1] !== before[1], [before, after]);
  await page.keyboard.press("ArrowLeft");
}

/* ------------------------------------------------------------------------------ the four modules --- */
const MODULES = {
  /* ---- 07: galvo or piezo ---- */
  "07-scanning": async function (page, where, run) {
    await keyboard(page, where, "field", "field-val");
    const pressed = () => page.evaluate(() => ["mode-galvo", "mode-piezo"].map((id) => document.getElementById(id).getAttribute("aria-pressed")).join());
    check(where, "starts with the galvo", (await pressed()) === "true,false");
    for (const size of [140, 300, 80]) {
      await slide(page, "field", size);
      const w = where + " size " + size;
      check(w, "the slider shows its number", num(await text(page, "field-val")) === size);
      const jobs = {};
      for (const mode of ["piezo", "galvo"]) {
        await page.click("#mode-" + mode);
        check(w, mode + " button is pressed", (await pressed()) === (mode === "galvo" ? "true,false" : "false,true"));
        const link = await labJob(page);
        check(w, mode + ": the lab link decodes to a script GWL.run accepts", link.ok && !link.errors.length && link.paths === 7 && link.knownMachine, link);
        check(w, mode + ": the script uses " + (mode === "galvo" ? "GalvoScanMode" : "PiezoScanMode"), new RegExp("^" + (mode === "galvo" ? "Galvo" : "Piezo") + "ScanMode$", "m").test(link.script || ""));
        jobs[mode] = await simulate(page, false);
        const j = jobs[mode];
        // the formula: seven lines of the pattern's width, each at the scan speed of the script
        check(w, mode + ": laser-on time of the job is 7 x size / speed", near(j.writeTime, 7 * size / j.first.speed, 1e-9), j.writeTime);
        check(w, mode + ": path length shown = 7 x size", num(await text(page, "r-length")) === Math.round(7 * size) && near(j.length, 7 * size, 1e-6));
        check(w, mode + ": the result sentence names the mode", (await page.evaluate(() => document.getElementById("r-result").dataset.mode)) === mode);
        // the fine print: the line width is the simulator's for the job that is shown, and the two powers are those of the two scripts
        const fine = await text(page, "fineprint");
        check(w, mode + ": the fine print gives the line width of this job as PrintSim does", num((fine.match(/simulator gives lines (\d+)\s*nm wide/) || [])[1]) === Math.round(j.first.width * 1000) && fine.indexOf("for this " + mode + " job") >= 0, fine.slice(150, 330));
        check(w, mode + ": no line width in the fine print that the simulator did not give", !/a real line is about/.test(fine));
        if (mode === "piezo") {
          // the picture draws the pattern in the middle of the square of the piezo travel: the script must write it there
          const range = await page.evaluate(() => PrintSim.machine.piezoRange);
          check(w, "piezo: the script writes the pattern in the middle of the piezo travel, where the picture draws it", near((j.first.a[0] + j.first.b[0]) / 2, range / 2, 1e-9) && near(Math.min(j.first.a[0], j.first.b[0]), range / 2 - size / 2, 1e-9) && near(j.first.a[1], range / 2 - size / 2 + size / 14, 1e-9), j.first);
        }
        if (run.webgl) {
          const said = await page.waitForFunction((mode) => { const s = document.querySelector(".animation .s3d"); return s && s.innerText.indexOf(mode + ":") >= 0; }, mode, { timeout: 8000 }).then(() => true, () => false);
          check(w, mode + ": the status line of the picture says which mode is drawn", said);
        }
      }
      check(w, "galvo time shown = job clock of PrintSim", near(num(await text(page, "r-galvo")), jobs.galvo.duration, 0.0006), [await text(page, "r-galvo"), jobs.galvo.duration]);
      check(w, "piezo time shown = job clock of PrintSim", near(num(await text(page, "r-piezo")), jobs.piezo.duration, jobs.piezo.duration < 10 ? 0.006 : 0.06), [await text(page, "r-piezo"), jobs.piezo.duration]);
      check(w, "factor shown = ratio of the two job clocks", num(await text(page, "r-factor")) === Math.round(jobs.piezo.duration / jobs.galvo.duration));
      check(w, "the piezo is slower by about the ratio of the speeds", jobs.piezo.duration / jobs.galvo.duration > 50 && near(jobs.galvo.first.speed / jobs.piezo.first.speed, 100, 1e-9));
      // inside the writing field? The page's answer against the findings of the simulator for the galvo job
      const inside = await page.evaluate(() => document.getElementById("r-result").dataset.inside);
      const warns = jobs.galvo.warnings.some((m) => /writing field/.test(m));
      check(w, "\"inside the writing field\" agrees with PrintSim's finding for the galvo job", (inside === "no") === warns, [inside, jobs.galvo.warnings]);
      check(w, "the piezo job stays inside the piezo range (no warning of PrintSim)", jobs.piezo.warnings.length === 0, jobs.piezo.warnings);
      const powers = (await text(page, "fineprint")).match(/piezo job uses (\d+)\s*% laser power instead of (\d+)\s*%: its focus stays (\d+) times longer/) || [];
      check(w, "the fine print says that the piezo job runs at another power, with the powers and speeds of the two scripts", +powers[1] === jobs.piezo.first.power && +powers[2] === jobs.galvo.first.power && +powers[3] === Math.round(jobs.galvo.first.speed / jobs.piezo.first.speed) && jobs.piezo.first.power !== jobs.galvo.first.power, powers);
      // why the half power: power² × time gives the piezo job far more dose; the floor of the model resist (module 3) takes it back.
      // Every number is computed here from the two scripts and the ratios PrintSim gives their segments.
      const fine = await text(page, "fineprint"), G = jobs.galvo.first, P = jobs.piezo.first;
      const optical = (P.power * P.power / P.speed) / (G.power * G.power / G.speed), need = optical * G.ratio / P.ratio;
      const fmt = (v) => (v >= 10 ? String(Math.round(v)) : v.toFixed(1));
      check(w, "the fine print gives the power² × time factor of the two scripts", fine.indexOf("Under power² × time alone the piezo job would get " + fmt(optical) + " times the dose of the galvo job") >= 0 && near(optical, 25, 1e-9), [optical, fine.slice(-700)]);
      check(w, "the fine print gives how far over the dose it needs the piezo job would be without the floor", fine.indexOf("would then be " + fmt(optical * G.ratio) + " times over") >= 0, fine.slice(-700));
      check(w, "the fine print gives how much more dose the model resist needs for the slow job (floor of module 3)", fine.indexOf("the piezo job needs " + fmt(need) + " times the dose the galvo job needs") >= 0 && fine.indexOf("times as much") < 0 && /floor power of module 3/.test(fine) && need > 1, [need, fine.slice(-700)]);
      check(w, "the fine print gives the two ratios of the planned jobs", fine.indexOf("end up at " + G.ratio.toFixed(2) + " (galvo) and " + P.ratio.toFixed(2) + " (piezo) times the dose they need") >= 0, [G.ratio, P.ratio, fine.slice(-500)]);
      check(w, "the fine print calls the powers model values and names the dose matrix of a real lab", /not a recipe for a real machine/.test(fine) && /dose matrix/.test(fine) && /grid of laser powers and speeds/.test(fine), fine.slice(-700));
    }
    const body = await page.evaluate(() => document.querySelector("main").innerText);
    check(where, "the text says that the piezo job still gets more dose under power² × time, and points under the picture", /dose grows with power² × time, so the piezo job still gets far more dose/.test(body) && /under the\s+picture/.test(body));
    await named(page, where, "80 µm across", true);          // the name is renewed without WebGL too (the stub keeps it)
  },

  /* ---- 08: slicing and hatching ---- */
  "08-slicing-hatching": async function (page, where, run) {
    await keyboard(page, where, "thick", "thick-val");
    await keyboard(page, where, "hatch", "hatch-val");
    const lengths = {};                                             // slice 0.3: the line length per hatch
    // Times in a planned job, worked out here from its clock: neighbouring hatch lines of one layer (one-segment
    // strokes at one height, all written the same way: the time between the middles of two neighbours, the middle
    // value), and from the line through the middle of the lowest layer (y = 0) to the one above it.
    const timesOf = (page) => page.evaluate(() => {
      const a = document.getElementById("lab-link").getAttribute("href").split("#")[1].split("&")[0].slice(7).replace(/-/g, "+").replace(/_/g, "/");
      const job = PrintSim.plan(GWL.run(new TextDecoder().decode(Uint8Array.from(atob(a + "===".slice((a.length + 3) % 4)), (c) => c.charCodeAt(0)))).events, { objective: "63x", resist: "ip-dip" });
      const count = {}; job.segments.forEach((g) => { count[g.event] = (count[g.event] || 0) + 1; });
      const lines = job.segments.filter((g) => count[g.event] === 1), mid = (g) => (g.t0 + g.t1) / 2, gaps = [];
      for (let i = 1; i < lines.length; i++) if (lines[i].a[2] === lines[i - 1].a[2]) gaps.push(mid(lines[i]) - mid(lines[i - 1]));
      gaps.sort((x, y) => x - y);
      const middle = lines.filter((g) => g.a[1] === 0).sort((x, y) => x.a[2] - y.a[2]);
      return { neighbours: gaps[Math.floor(gaps.length / 2)], above: middle[1] ? mid(middle[1]) - mid(middle[0]) : null };
    });
    // the text: memory "fade" (the net dose fades between exposures with a chosen memory time), the size of one line, and
    // the starting recipe (layers 0.3 µm, lines 0.2 µm apart): its times and what two of its lines add up to halfway.
    // Every number is the simulator's, computed here.
    const start = await page.evaluate(() => ({ hatch: +document.getElementById("hatch").value, slice: +document.getElementById("thick").value }));
    check(where, "the page starts with the recommended starting values of data/gwl.json: layers 0.3 µm, lines 0.2 µm apart", start.slice === 0.3 && start.hatch === 0.2, start);
    const t = await timesOf(page);
    const told = await page.evaluate((t) => {
      const m = PrintSim.model({ objective: "63x", resist: "ip-dip" }), line = m.lineSize(40, 10000, 0);
      const r = m.lineRatio(40, 10000, 0), q = m.lineQ(10000, 0), n = m.optics.lineNetAt(r, q, 0.1, 0);
      return { width: line.width * 1000, height: line.height * 1000, memory: m.memory, memoryTime: m.memoryTime,
        sum: Math.max(n, n * Math.exp(-t.neighbours / m.memoryTime) + n), left: Math.exp(-t.above / m.memoryTime), second: Math.exp(-1 / m.memoryTime), one: n,
        spans: ["t-line", "t-tall", "t-mem", "k-mem", "t-gap", "t-sum", "t-layer", "t-layer-left", "t-second"].reduce((o, id) => { o[id] = document.getElementById(id).textContent; return o; }, {}),
        body: document.querySelector("main").innerText };
    }, t);
    const sp = told.spans, ms = (x) => num(x) / (/µs/.test(x) ? 1e6 : /ms/.test(x) ? 1000 : 1);
    check(where, "the simulator's resist remembers with memory \"fade\", as the text says", told.memory === "fade" && near(told.memoryTime, 0.3, 1e-12), [told.memory, told.memoryTime]);
    check(where, "the memory time in the text and the key point = PrintSim memoryTime", near(ms(sp["t-mem"]), told.memoryTime, 1e-9) && sp["k-mem"] === sp["t-mem"], [sp["t-mem"], sp["k-mem"]]);
    check(where, "the size of one line in the text = PrintSim lineSize (net contour) at the recipe", sp["t-line"].split("×").map(num).join() === [Math.round(told.width), Math.round(told.height)].join() && num(sp["t-tall"]) === Math.round(told.height), [sp["t-line"], sp["t-tall"], told.width, told.height]);
    check(where, "the time between neighbouring lines of the recipe = the job clock", near(ms(sp["t-gap"]), t.neighbours, 0.00006) && t.neighbours > 0.001 && t.neighbours < 0.01, [sp["t-gap"], t.neighbours]);
    check(where, "what two recipe lines add up to halfway = 2 × lineNetAt, the first faded by the memory (about 1: right at the edge)", sp["t-sum"] === told.sum.toFixed(2) && told.one < 1 && near(told.sum, 1, 0.02), [sp["t-sum"], told.sum, told.one]);
    check(where, "the time from a line to the line above it, and what is left of a net dose then = the job clock and e^(-t/memoryTime)", near(ms(sp["t-layer"]), t.above, 0.0006) && num(sp["t-layer-left"]) === Math.round(100 * told.left) && num(sp["t-second"]) === Math.round(100 * told.second), [sp["t-layer"], t.above, sp["t-layer-left"], told.left, sp["t-second"]]);
    check(where, "the text says that neighbouring lines add up while the resist remembers, with a chosen memory time inside the measured range, and that layers 1 µm apart come apart",
      /memory time/.test(told.body) && /chosen for the model inside the several hundred milliseconds measured by Waller and von\s+Freymann/.test(told.body) && /net doses of neighbouring lines add up/.test(told.body) &&
      /sits right at\s+the edge/.test(told.body) && /Layers 1\s*µm apart come apart/.test(told.body) && /teaching value chosen inside the measured several hundred milliseconds/.test(told.body), told.body.slice(0, 300));
    check(where, "the text says what the model leaves out (the rise over milliseconds, diffusion over micrometres), and that it is about touching, not holding",
      /rises over a few milliseconds/.test(told.body) && /several micrometres/.test(told.body) && /only a test print/.test(told.body) && /not how firmly they hold together/.test(told.body) && /module 11/.test(told.body), told.body.slice(0, 300));
    check(where, "the text names the recommended starting values", /starting values for printing parts in IP-Dip/.test(told.body) && /layers 0\.3\s*µm and\s+lines 0\.2\s*µm apart/.test(told.body));
    check(where, "no wording of the old memory (forgets within microseconds, separate lines never add up, the workaround of 0.1 µm)",
      !/forgets a dose|forgetting within|within microseconds|doses of separate lines do not add up|lines this close can join|That is why the page starts with lines/.test(told.body) && !/overstates/.test(told.body) && !/Take this with care/.test(told.body), told.body.slice(0, 300));
    for (const [slice, hatch] of [[0.3, 0.2], [0.3, 0.4], [1, 0.5], [0.2, 0.1], [1, 0.2], [0.3, 0.25], [0.4, 0.2], [0.1, 0.3]]) {
      await slide(page, "thick", slice); await slide(page, "hatch", hatch);
      const w = where + " slice " + slice + " hatch " + hatch;
      check(w, "the sliders show their numbers", num(await text(page, "thick-val")) === slice && num(await text(page, "hatch-val")) === hatch);
      const link = await labJob(page);
      check(w, "the lab link decodes to a script GWL.run accepts", link.ok && !link.errors.length && link.paths > 0 && link.knownMachine, link);
      const v = (name) => num(((link.script || "").match(new RegExp("var \\$" + name + " = ([0-9.]+)")) || [])[1]);
      check(w, "the script carries the two slider values", v("slice") === slice && v("hatch") === hatch, [v("slice"), v("hatch")]);
      // the formula, computed here from the numbers of the script: layers, and hatch lines per layer
      const H = v("height"), R = v("radius"), z0 = num((link.script.match(/for \$z = ([0-9.]+) to/) || [])[1]);
      let layers = 0, lines = 0;
      for (let k = 0; z0 + k * slice <= H + 1e-9; k++) {
        const r = R * (1 - (z0 + k * slice) / H);
        if (r <= 0.05) continue;
        layers++;
        const n = Math.floor((r - hatch / 2) / hatch + 1e-9);     // lines at y = j x hatch that keep half a hatch away from the outline
        for (let j = -n; j <= n; j++) if (Math.sqrt(r * r - j * hatch * j * hatch) - hatch / 2 > 0) lines++;
      }
      await waitDone(page);
      const sim = await simulate(page, true);
      check(w, "layers shown = layers of the formula = heights in the PrintSim job", num(await text(page, "r-layers")) === layers && sim.heights === layers, [await text(page, "r-layers"), layers, sim.heights]);
      check(w, "hatch lines shown = hatch lines of the formula = one-segment strokes in the job", num(await text(page, "r-lines")) === lines && sim.single === lines, [await text(page, "r-lines"), lines, sim.single]);
      check(w, "length shown = path length of PrintSim", num(await text(page, "r-length")) === Math.round(sim.length), [await text(page, "r-length"), sim.length]);
      const sec = (x) => (/ms/.test(x) ? num(x) / 1000 : num(x));
      check(w, "laser-on time shown = PrintSim (= length / speed)", near(sec(await text(page, "r-laser")), sim.writeTime, 0.0006) && near(sim.writeTime, sim.length / sim.first.speed, 1e-9), [await text(page, "r-laser"), sim.writeTime]);
      check(w, "job clock shown = PrintSim", near(sec(await text(page, "r-clock")), sim.duration, sim.duration < 1 ? 0.0006 : 0.006), [await text(page, "r-clock"), sim.duration]);
      const line = (await text(page, "r-line")).split("×").map(num);
      check(w, "size of one line shown = PrintSim", line[0] === Math.round(sim.first.width * 1000) && line[1] === Math.round(sim.first.height * 1000), line);
      const res = await page.evaluate(() => Object.assign({ text: document.getElementById("r-result").textContent }, document.getElementById("r-result").dataset));
      check(w, "what is left after development = PrintSim.develop of the script", near(+res.kept, sim.stats.keptVolume, 1e-6) && +res.washed === sim.stats.washedParts, [res, sim.stats]);
      check(w, "the sentence carries the volume", res.text.indexOf(sim.stats.keptVolume.toFixed(1)) >= 0 || sim.stats.keptVolume === 0, res.text);
      // the field of the job, computed here: its highest net dose, and the inside of the cone (0.35 µm in from the drawn
      // surface, above 0.25 µm and 0.8 µm below the tip): how many samples there stay below what hardens, and the lowest
      const f = await page.evaluate(([H, R]) => { const a = document.getElementById("lab-link").getAttribute("href").split("#")[1].split("&")[0].slice(7).replace(/-/g, "+").replace(/_/g, "/");
        const script = new TextDecoder().decode(Uint8Array.from(atob(a + "===".slice((a.length + 3) % 4)), (c) => c.charCodeAt(0)));
        const job = PrintSim.plan(GWL.run(script).events, { objective: "63x", resist: "ip-dip" }), f = PrintSim.field(job, { box: job.fieldBox, maxCells: 400000, maxSide: 400 });
        f.addUntil(Infinity, 1e9); let peak = 0, inside = 0, soft = 0, low = Infinity; const [nx, ny, nz] = f.dims;
        for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
          const v = f.data[i + nx * (j + ny * k)]; if (v > peak) peak = v;
          const x = f.box[0][0] + i * f.cell[0], y = f.box[0][1] + j * f.cell[1], z = f.box[0][2] + k * f.cell[2];
          if (z < 0.25 || z > H - 0.8 || Math.sqrt(x * x + y * y) > R * (1 - z / H) - 0.35) continue;
          inside++; if (v < 1) soft++; if (v < low) low = v;
        }
        return { peak, inside, soft, low }; }, [H, R]);
      check(w, "the inside of the cone the page reports = PrintSim's field (samples, soft samples, lowest)", +res.inside === f.inside && +res.soft === f.soft && near(+res.low, f.low, 1e-9), [res.inside, res.soft, res.low, f]);
      const tj = await timesOf(page), sum = await page.evaluate(([h, gap]) => {
        const m = PrintSim.model({ objective: "63x", resist: "ip-dip" }), n = m.optics.lineNetAt(m.lineRatio(40, 10000, 0), m.lineQ(10000, 0), h / 2, 0);
        return Math.max(n, n * Math.exp(-gap / m.memoryTime) + n); }, [hatch, tj.neighbours]);
      check(w, "what two neighbouring lines add up to halfway (dataset) = 2 × lineNetAt, the first faded over the job's time between them", near(+res.sum, sum, 1e-9), [res.sum, sum, tj]);
      const drawn = Math.PI * R * R * H / 3, share = f.soft / f.inside;
      // the verdict follows the simulator: loose pieces, a solid piece, an almost solid piece (under 1 % of the inside soft), or one piece that is not solid
      if (sim.stats.washedParts > 0) check(w, "loose pieces: the sentence names both spacings and says that parts are not joined to the layer below",
        /washed away/.test(res.text) && res.text.indexOf("layers " + slice.toFixed(1) + " µm apart and lines " + hatch.toFixed(2) + " µm apart") >= 0 && /not joined to the layer below/.test(res.text) &&
        (slice * 1000 > sim.first.height * 1000 ? res.text.indexOf("further apart than one line is tall (" + Math.round(sim.first.height * 1000) + " nm)") >= 0 : true), res.text);
      else if (sim.stats.keptVolume > 0 && f.soft === 0) check(w, "no soft sample inside: one solid piece", /It is one solid piece/.test(res.text), res.text);
      else if (sim.stats.keptVolume > 0 && share < 0.01) check(w, "a few soft samples inside: almost solid, with their number and the lowest value, and the recipe at the edge",
        res.text.indexOf("almost solid: inside it " + f.soft + " of the " + f.inside + " points") >= 0 && res.text.indexOf("lowest " + f.low.toFixed(2)) >= 0 && res.text.indexOf("add up to " + sum.toFixed(2)) >= 0, res.text);
      else if (sim.stats.keptVolume > 0) check(w, "one piece, not solid: the count of soft samples, and as cause the gaps between the lines (their net doses halfway below 1) or the seams between the layers",
        res.text.indexOf("not solid: inside it " + f.soft + " of the " + f.inside + " points") >= 0 &&
        (sum < 1 ? /walls with gaps/.test(res.text) && (sum < 0.005 ? /neither line leaves any net dose/.test(res.text) : res.text.indexOf("add up to only " + sum.toFixed(2) + " (1 hardens)") >= 0)
          : /soft seams stay/.test(res.text) && !/walls with gaps/.test(res.text)), [res.text, sum]);
      if (slice === 0.3 && hatch === 0.2) check(w, "the starting recipe: one piece, larger than drawn, almost solid (fewer than 1 % of the inside samples soft, the lowest above 0.95)",
        sim.stats.washedParts === 0 && sim.stats.keptVolume > drawn && share < 0.01 && f.low > 0.95, [sim.stats, f]);
      if (slice === 0.2 && hatch === 0.1) check(w, "fine layers and a fine hatch: solid", sim.stats.washedParts === 0 && f.soft === 0, f);
      if (slice === 0.3 && hatch === 0.25) check(w, "a hatch a little wider than the recipe leaves walls with gaps", sim.stats.washedParts === 0 && sum < 1 && share > 0.1 && /walls with gaps/.test(res.text), [f, sum]);
      if (slice === 1) check(w, "layers 1 µm apart come apart, as the text says", sim.stats.washedParts > 0 && /washed away/.test(res.text), [sim.stats, res.text]);
      if (slice === 1 && hatch === 0.5) check(w, "layers and lines both far apart: loose pieces are washed away", sim.stats.washedParts > 0 && slice > sim.first.height, res.text);
      check(w, "the highest net dose of the job is shown, as PrintSim's field gives it", near(num((res.text.match(/highest net dose in the job is ([0-9.]+) times what the resist needs/) || [])[1]), f.peak, 0.051) && near(+res.peak, f.peak, 1e-6), [res.text.slice(-260), f.peak]);
      const centre = await page.evaluate(() => PrintSim.model({ objective: "63x", resist: "ip-dip" }).lineNet(40, 10000, 0));
      check(w, "the middle of one line alone is given as PrintSim lineNet, and a higher peak is explained by net doses that add up", res.text.indexOf("middle of one line alone " + (f.peak > centre + 0.05 ? "(" : "reaches ") + centre.toFixed(1)) >= 0 &&
        (f.peak > centre + 0.05) === /net doses of neighbouring lines and layers add up/.test(res.text) && !/before the resist had forgotten/.test(res.text), [res.text.slice(-260), f.peak, centre]);
      check(w, "larger than drawn: the sentence says the outer lines stick out (not that a dense fill needs less power)", !(sim.stats.keptVolume > drawn) || /stick out beyond the drawn surface/.test(res.text) && !/harden with less than/.test(res.text), res.text);
      if (slice === 0.3) lengths[hatch] = sim.length;
      await named(page, w, layers + " layers", run.webgl);
    }
    check(where, "a wider hatch needs less line length (layers 0.3 µm apart)", lengths[0.2] > lengths[0.25] && lengths[0.25] > lengths[0.4], lengths);
    // every position of the two sliders: the script of the lab link runs without a warning (near the tip the hatch loop must not run backwards)
    const range = (el) => page.evaluate((id) => { const e = document.getElementById(id), out = []; for (let v = +e.min; v <= +e.max + 1e-9; v += +e.step) out.push(Math.round(v * 100) / 100); return out; }, el);
    const complaints = [];
    for (const slice of await range("thick")) for (const hatch of await range("hatch")) {
      await slide(page, "thick", slice); await slide(page, "hatch", hatch);
      const got = await page.evaluate(() => { const a = document.getElementById("lab-link").getAttribute("href").split("#")[1].split("&")[0].slice(7).replace(/-/g, "+").replace(/_/g, "/");
        const run = GWL.run(new TextDecoder().decode(Uint8Array.from(atob(a + "===".slice((a.length + 3) % 4)), (c) => c.charCodeAt(0))));
        return { ok: run.ok !== false, problems: (run.problems || []).filter((p) => p.level === "warning" || p.level === "error").map((p) => p.message), paths: run.events.filter((e) => e.type === "path").length }; });
      if (!got.ok || got.problems.length || !got.paths) complaints.push([slice, hatch, got.problems[0]]);
    }
    check(where, "the script runs without a warning at every position of the two sliders", complaints.length === 0, [complaints.length, complaints[0]]);
    if (run.webgl) {
      // after a slider moved the player shows the developed print at once
      const view = await page.waitForFunction(() => { const b = document.querySelector(".pl-chips [data-view=developed]"); return b && b.getAttribute("aria-pressed") === "true"; }, null, { timeout: 15000 }).then(() => true, () => false);
      check(where, "after a slider moved the player shows the Developed view", view);
    }
  },

  /* ---- 10: dose and the proximity effect ---- */
  "10-proximity-dose": async function (page, where, run) {
    await keyboard(page, where, "pitch", "pitch-val");
    await keyboard(page, where, "power", "power-val");
    await keyboard(page, where, "speed", "speed-val");
    await keyboard(page, where, "pause", "pause-val");
    const start = await page.evaluate(() => ({ power: +document.getElementById("power").defaultValue, speed: +document.getElementById("speed").defaultValue }));
    const PAUSES = [0, 0.001, 0.003, 0.01, 0.03, 0.1, 0.3, 1, 2];            // s: the positions of the pause slider, as the page states them
    const seen = [];
    // [spacing nm, power %, speed µm/s, position of the pause slider]; none of them on the edge of hardening
    for (const [pitch, power, speed, at] of [[180, 40, 10000, 0], [180, 40, 10000, 7], [150, 30, 10000, 0], [300, 40, 20000, 0], [300, 80, 10000, 0], [400, 25, 5000, 0], [100, 40, 10000, 0], [180, 40, 10000, 4], [300, 40, 10000, 0], [150, 40, 10000, 8]]) {
      await slide(page, "pitch", pitch); await slide(page, "power", power); await slide(page, "speed", speed); await slide(page, "pause", at);
      const pause = PAUSES[at], w = where + " " + pitch + " nm " + power + " % " + speed + " µm/s pause " + pause + " s";
      check(w, "the sliders show their numbers", num(await text(page, "pitch-val")) === pitch && num(await text(page, "power-val")) === power && num(await text(page, "speed-val")) === speed / 1000 &&
        (pause === 0 ? (await text(page, "pause-val")) === "none" : near(num(await text(page, "pause-val")) / (/ms/.test(await text(page, "pause-val")) ? 1000 : 1), pause, 1e-12)), await text(page, "pause-val"));
      const link = await labJob(page);
      check(w, "the lab link decodes to a script GWL.run accepts", link.ok && !link.errors.length && link.paths === 7 && link.knownMachine, link);
      const waits = ((link.script || "").match(/^\s*Wait ([0-9.e-]+)/gm) || []).map((l) => +l.trim().split(/\s+/)[1]);
      check(w, "the script carries the pause as a Wait before every line but the first", pause === 0 ? waits.length === 0 : waits.length === 1 && waits[0] === pause, waits);
      const sim = await simulate(page, false);
      check(w, "the script carries power, speed and spacing", sim.first.power === power && sim.first.speed === speed && near(sim.first.a[1], -3 * pitch / 1000, 1e-9), sim.first);
      // The expectation, computed here from the model of the print lab, the slider values and the job clock. The light: the
      // sum of the seven line profiles. What hardens: memory "fade" (MODEL.md 5.3). The seven lines come one after the other,
      // all the same way, so at every spot the time between two lines is the same: that of the job (the pause included). Each
      // line adds its own net dose there (lineNetAt); before it, what was there fades by e^(-gap / memoryTime). A spot hardens
      // when the highest value it reaches is 1.
      const want = await page.evaluate(([pitch, power, speed, objective, resist, script]) => {
        const m = PrintSim.model({ objective, resist }), ratio = m.lineRatio(power, speed, 0), size = m.lineSize(power, speed, 0), q = m.lineQ(speed, 0);
        const job = PrintSim.plan(GWL.run(script).events, { objective, resist }), gap = job.segments[1].t0 - job.segments[0].t0;
        const bare = PrintSim.plan(GWL.run(script.replace(/^\s*if \$i > 0\n\s*Wait .*\n\s*end\n/m, "")).events, { objective, resist }), fastest = bare.segments[1].t0 - bare.segments[0].t0;
        const sum = (x) => { let d = 0; for (let i = 0; i < 7; i++) d += m.optics.lineDoseAt(ratio, (x - (i - 3) * pitch) / 1000, 0); return d; };
        const fade = (x, g) => x * Math.exp(-g / m.memoryTime);
        const peakAt = (x, p, g) => { let X = 0, top = 0; for (let i = 0; i < 7; i++) { X = fade(X, g) + m.optics.lineNetAt(ratio, q, (x - (i - 3) * p) / 1000, 0); top = Math.max(top, X); } return top; };
        const lowest = (p, g) => { let low = Infinity; for (let y = 0; y <= p + 1e-9; y += 0.25) low = Math.min(low, peakAt(y, p, g)); return low; };
        let pieces = 0, above = false;
        for (let x = -1600; x <= 1600; x += 0.5) { const now = peakAt(x, pitch, gap) >= 1; if (now && !above) pieces++; above = now; }
        let lo = 50, hi = 1000, merge = null;
        if (lowest(lo, gap) >= 1) { for (let it = 0; it < 30; it++) { const mid = (lo + hi) / 2; if (lowest(mid, gap) >= 1) lo = mid; else hi = mid; } merge = lo; }
        return { ratio, width: size ? size.width * 1000 : null, mid: sum(pitch / 2), low: lowest(pitch, gap), pieces, memory: m.memory, memoryTime: m.memoryTime, gap, fastest,
          left: Math.exp(-gap / m.memoryTime), merge, atMemory: lowest(pitch, m.memoryTime), longLeft: Math.exp(-2 / m.memoryTime), atMicro: lowest(pitch, 1e-6), atLong: lowest(pitch, 3) };
      }, [pitch, power, speed, link.objective, link.resist, link.script]);
      const tol = (v) => (v >= 10 ? 0.051 : 0.0051);
      check(w, "the model's memory is \"fade\" with its memory time", want.memory === "fade" && near(want.memoryTime, 0.3, 1e-12), [want.memory, want.memoryTime]);
      check(w, "dose of one line shown = PrintSim lineRatio (= the ratio of the job's segments)", near(num(await text(page, "r-ratio")), want.ratio, tol(want.ratio)) && near(sim.first.ratio, want.ratio, 1e-9), [await text(page, "r-ratio"), want.ratio]);
      const wide = await text(page, "r-width");
      check(w, "width of one line shown = PrintSim lineSize", want.width == null ? !/\d/.test(wide) : num(wide) === Math.round(want.width), [wide, want.width]);
      // (a value just below 1 shows as 0.99, never 1.00, so there it may be up to 0.01 below)
      check(w, "light between two lines shown = the sum of the seven line profiles", near(num(await text(page, "r-mid")), want.mid, want.mid < 1 && want.mid >= 0.995 ? 0.0101 : tol(want.mid)) &&
        (want.mid < 1) === (num(await text(page, "r-mid")) < 1), [await text(page, "r-mid"), want.mid]);
      const sec = (x) => num(x) / (/µs/.test(x) ? 1e6 : /ms/.test(x) ? 1000 : 1);
      check(w, "time from one line to the next shown = the job clock (the pause included)", near(sec(await text(page, "r-apart")), want.gap, Math.max(0.00006, want.gap * 0.006)) && near(want.gap - want.fastest, pause, 1e-9), [await text(page, "r-apart"), want.gap, want.fastest]);
      check(w, "what is left of a line's net dose when the next comes = e^(-time / memoryTime)", near(num(await text(page, "r-left")) / 100, want.left, want.left < 0.1 ? 0.0006 : 0.006), [await text(page, "r-left"), want.left]);
      const res = await page.evaluate(() => Object.assign({ text: document.getElementById("r-result").textContent }, document.getElementById("r-result").dataset));
      check(w, "the lowest net dose between two lines (readout and dataset, from the page's field) = the rule worked out here", near(num(await text(page, "r-net")), want.low, 0.0051 + 0.015 * want.low) && near(+res.net, want.low, 0.005 + 0.015 * want.low), [await text(page, "r-net"), res.net, want.low]);
      check(w, "number of hardened pieces on the cut = where the highest net dose reaches 1", +res.pieces === want.pieces, [res.pieces, want.pieces, res.text]);
      check(w, "the lower chart at this job's time (dataset) = the rule worked out here", near(+res.curve, want.low, 0.002 + 0.002 * want.low) && near(+res.apart, want.gap, 1e-12), [res.curve, res.apart, want]);
      check(w, "the merge spacing in the text = the rule worked out here", want.merge == null ? /none/.test(await text(page, "t-merge")) : near(num(await text(page, "t-merge")), want.merge, 1.01), [await text(page, "t-merge"), want.merge]);
      check(w, "lines too weak to harden alone: the merge spacing is named as that of the middle lines", want.width != null || want.merge == null || /for the middle lines/.test(await text(page, "t-merge")), await text(page, "t-merge"));
      const times = await page.evaluate(() => ["t-mem", "k-mem", "t-mem-left", "t-apart", "t-long", "t-long-left", "t-fastest"].map((id) => document.getElementById(id).textContent));
      check(w, "the memory time in the text and the key points = PrintSim memoryTime; after it 37 % is left", near(sec(times[0]), want.memoryTime, 1e-9) && times[1] === times[0] && num(times[2]) === Math.round(100 * Math.exp(-1)), times);
      check(w, "the time between the lines in the text = the job clock; the shortest this job allows = the job without the pause", near(sec(times[3]), want.gap, Math.max(0.00006, want.gap * 0.006)) && near(sec(times[6]), want.fastest, 0.00006) && want.fastest > 0.002, [times, want.gap, want.fastest]);
      check(w, "what is left after the longest pause = e^(-2 s / memoryTime)", sec(times[4]) === 2 && near(num(times[5]) / 100, want.longLeft, 0.0006), times);
      const timeName = await page.evaluate(() => document.getElementById("chart-time").getAttribute("aria-label") || "");
      check(w, "the lower chart is named with its values at a microsecond, at the memory time and at three seconds",
        timeName.indexOf(want.atMicro.toFixed(2) + " at a microsecond") >= 0 && timeName.indexOf((want.atMemory >= 10 ? want.atMemory.toFixed(1) : want.atMemory.toFixed(2)) + " at the memory time") >= 0, [timeName.slice(0, 400), want.atMicro, want.atMemory]);
      const pv = (power * power / speed) / (start.power * start.power / start.speed);
      check(w, "power² ÷ speed shown = the formula", near(num(await text(page, "r-pv")), pv, tol(pv)), [await text(page, "r-pv"), pv]);
      seen.push(Object.assign({ pv, pause, text: res.text, blocks: +res.blocks }, want));
      await named(page, w, pitch + " nm apart, at " + power + " %", run.webgl);
    }
    // the time effect of diffusion: worded as Waller and von Freymann (2016) measured it (data/facts.json), and what of it is not in the simulator
    const body = await page.evaluate(() => document.querySelector("main").innerText);
    check(where, "no claim about acrylate resists (not in the facts of Waller and von Freymann)", !/acrylate/i.test(body));
    check(where, "the widening is largest a few milliseconds after the first line and fades within several hundred milliseconds, in radical-initiated IP-L and IP-G; hardly any in SU-8 50",
      /Waller and von Freymann \(2016\)/.test(body) && /radical-initiated resists\s+IP-L and IP-G/.test(body) && /largest value within a few milliseconds/.test(body) && /several hundred milliseconds/.test(body) && /SU-8 50 they saw hardly any/.test(body), body.slice(0, 200));
    check(where, "the page says the memory time is chosen inside the measured several hundreds of milliseconds, and that the rise over milliseconds and diffusion over micrometres are not in the model",
      /memory time of/.test(body) && /chosen for the\s+model, inside the .several hundreds of milliseconds. that Waller and von Freymann\s+measured/.test(body) && /not in the model/.test(body) &&
      /rises to its largest value over a\s+few milliseconds/.test(body) && /several micrometres, because radicals and quenchers diffuse/.test(body) && /nothing\s+moves/.test(body), body.slice(0, 200));
    check(where, "the old wording is gone (the resist forgets within microseconds, separate lines never add up, the simulator only adds doses)",
      !/forgets at a steady rate|forgets within|doses of separate\s+lines never add up|has forgotten one line before/.test(body) && !/only adds the doses/.test(body) && !/time and order change nothing|their order change nothing/.test(body));
    // and the claim is true of the page's simulator: at 180 nm and 40 % the seven lines run together with memory "fade" (the
    // page's), stay apart with "recover" (forgotten in microseconds), and stay apart after a pause of 1 s
    await slide(page, "pitch", 180); await slide(page, "power", 40); await slide(page, "speed", 10000); await slide(page, "pause", 0);
    const memo = await page.evaluate(() => {
      const a = document.getElementById("lab-link").getAttribute("href").split("#")[1].split("&")[0].slice(7).replace(/-/g, "+").replace(/_/g, "/");
      const job = PrintSim.plan(GWL.run(new TextDecoder().decode(Uint8Array.from(atob(a + "===".slice((a.length + 3) % 4)), (c) => c.charCodeAt(0)))).events, { objective: "63x", resist: "ip-dip" });
      const box = [[-0.05, -0.5, 0], [0.05, 0.5, 0.1]], at = (memory) => { const f = PrintSim.field(job, { box, cells: [2, 201, 3], memory }); f.addUntil(Infinity, 1e9); let low = Infinity; for (let y = 0; y <= 0.18 + 1e-9; y += 0.005) low = Math.min(low, f.sample(0, y, 0)); return low; };
      return { fade: at("fade"), recover: at("recover"), keep: at("keep"), shown: +document.getElementById("r-result").dataset.net };
    });
    check(where, "180 nm, 40 %: between two lines the page's field (memory fade) hardens; with \"recover\" it would not; \"keep\" a little more than fade", near(memo.shown, memo.fade, 0.02) && memo.fade >= 1 && memo.recover < 1 && memo.keep >= memo.fade, memo);
    // a value just below 1 is never shown as "1.00" next to "(1 hardens)": 180 nm with a pause of 0.1 s and 200 nm without a pause
    // leave the lines apart with a lowest net dose a hair below 1 (about 0.99 and 0.9997)
    for (const [pitch, at] of [[180, 5], [200, 0]]) {
      await slide(page, "pitch", pitch); await slide(page, "power", 40); await slide(page, "speed", 10000); await slide(page, "pause", at);
      const edge = await page.evaluate(() => ({ net: +document.getElementById("r-result").dataset.net, pieces: +document.getElementById("r-result").dataset.pieces,
        shown: document.getElementById("r-net").textContent, text: document.getElementById("r-result").textContent }));
      check(where + " " + pitch + " nm pause " + PAUSES[at] + " s", "a lowest net dose below 1 shows below 1 (readout and sentence), never 1.00",
        edge.net < 1 && edge.pieces > 1 && num(edge.shown) < 1 && !/\b1\.00\b/.test(edge.text), edge);
    }
    const s = seen;
    check(where, "start: seven lines 180 nm apart, each narrower than the gap, run together into one block, and the sentence says why", s[0].width < 180 && s[0].pieces === 1 && s[0].low > 1 && /One solid block/.test(s[0].text) && /would leave a gap of/.test(s[0].text) && /net doses add up/.test(s[0].text), s[0]);
    check(where, "the same lines with a pause of 1 s: seven separate lines; only a few % of a line's net dose is left when the next comes", s[1].pieces === 7 && s[1].low < 1 && s[1].left < 0.05 && /Seven separate lines/.test(s[1].text) && /only \d+(\.\d+)?\s%/.test(s[1].text), s[1]);
    check(where, "lines too weak to harden alone do not harden together here either", s[2].width == null && s[2].pieces === 0 && /Nothing hardens/.test(s[2].text), s[2]);
    check(where, "lines closer than one line is wide overlap and run together into one block", s[6].width > 100 && s[6].pieces === 1 && /overlap/.test(s[6].text), s[6]);
    check(where, "a pause of 30 ms keeps most of the memory: still one block", s[7].pieces === 1 && s[7].left > 0.85, s[7]);
    check(where, "300 nm at 40 %: no net dose between the lines, seven separate lines", s[8].pieces === 7 && s[8].low === 0 && /Seven separate lines/.test(s[8].text), s[8]);
    check(where, "the longer the pause, the lower the lowest net dose between two lines (180 nm: none, 30 ms, 1 s)", s[0].low > s[7].low && s[7].low > s[1].low, [s[0].low, s[7].low, s[1].low]);
    check(where, "the lower chart: flat from a microsecond to the fastest job, and falling towards three seconds", s.every((x) => x.atMicro >= x.low - 1e-9 && x.low >= x.atLong - 1e-9));
    check(where, "twice the speed halves power² ÷ speed; twice the power quadruples it", near(s[3].pv, s[8].pv / 2, 1e-12) && near(s[4].pv, 4 * s[8].pv, 1e-12));
    check(where, "faster writing lowers the dose of a line, more power raises it", s[3].ratio < s[8].ratio && s[4].ratio > s[8].ratio);
    if (run.webgl) {
      const view = await page.waitForFunction(() => { const b = document.querySelector(".pl-chips [data-view=dose]"); return b && b.getAttribute("aria-pressed") === "true"; }, null, { timeout: 15000 }).then(() => true, () => false);
      check(where, "after a slider moved the player shows the Dose view", view);
    }
  },

  /* ---- 11: development ---- */
  "11-development": async function (page, where, run) {
    await keyboard(page, where, "power", "power-val");
    await keyboard(page, where, "lift", "lift-val");
    const seen = [];
    for (const [power, lift] of [[50, 0.1], [30, 0.1], [50, 0.8], [75, 0], [36, 0.3]]) {
      await slide(page, "power", power); await slide(page, "lift", lift);
      const w = where + " " + power + " % lift " + lift;
      check(w, "the sliders show their numbers", num(await text(page, "power-val")) === power && num(await text(page, "lift-val")) === lift);
      const link = await labJob(page);
      check(w, "the lab link decodes to a script GWL.run accepts", link.ok && !link.errors.length && link.paths === 6 && link.knownMachine, link);
      await waitDone(page);
      const sim = await simulate(page, true);
      check(w, "the script carries power and height", sim.first.power === power && near(sim.first.a[2], lift, 1e-9), sim.first);
      const want = await page.evaluate(([power, speed, objective, resist]) => {
        const m = PrintSim.model({ objective, resist }), size = m.lineSize(power, speed, 0);
        return { ratio: m.lineRatio(power, speed, 0), width: size ? size.width * 1000 : null, height: size ? size.height * 1000 : null, threshold: m.window(speed, 0).threshold };
      }, [power, sim.first.speed, link.objective, link.resist]);
      check(w, "dose shown = PrintSim lineRatio", near(num(await text(page, "r-ratio")), want.ratio, 0.0051), [await text(page, "r-ratio"), want.ratio]);
      const size = await text(page, "r-size");
      check(w, "size of a line shown = PrintSim lineSize", want.width == null ? !/\d/.test(size) : size.split("×").map(num).join() === [Math.round(want.width), Math.round(want.height)].join(), [size, want]);
      const res = await page.evaluate(() => Object.assign({ text: document.getElementById("r-result").textContent, low: document.getElementById("r-foot").dataset.low }, document.getElementById("r-result").dataset));
      check(w, "what is left after development = PrintSim.develop of the script", near(+res.kept, sim.stats.keptVolume, 1e-6) && +res.washed === sim.stats.washedParts, [res, sim.stats]);
      if (want.width != null) check(w, "the foot of a line = height above the glass - half its height", near(+res.low, lift - want.height / 2000, 1e-9), [res.low, lift, want.height]);
      // the height is that of free resist; beside it, the part above the glass (no polymer in the glass)
      const above = await page.evaluate(() => ({ text: document.getElementById("r-above").textContent, value: document.getElementById("r-above").dataset.value, hidden: document.getElementById("r-above-wrap").hidden, shown: document.getElementById("r-above-wrap").offsetParent !== null }));
      if (want.width != null && lift - want.height / 2000 < 0) {
        const h = Math.max(0, Math.min(want.height, 1000 * lift + want.height / 2));
        check(w, "the line reaches into the glass: the height above the glass is shown beside the full height (= height above the glass of the focus + half the height)",
          !above.hidden && above.shown && num(above.text) === Math.round(h) && near(+above.value * 1000, h, 1e-6) && num(above.text) < Math.round(want.height), [above, h]);
      } else check(w, "no part of the line in the glass (or nothing hardens): no separate height above the glass", above.hidden && !above.shown, above);
      seen.push({ power, lift, want, stats: sim.stats, text: res.text });
      await named(page, w, "at " + power + " % laser power", run.webgl);
    }
    check(where, "start: all six lines stay", seen[0].stats.keptVolume > 0 && seen[0].stats.washedParts === 0 && /All six lines stand/.test(seen[0].text), seen[0]);
    check(where, "below the threshold nothing is left", seen[1].power < seen[1].want.threshold && seen[1].stats.keptVolume === 0 && /Under-exposed/.test(seen[1].text), seen[1]);
    check(where, "hardened lines that do not touch the glass float away", seen[2].want.width != null && seen[2].stats.keptVolume === 0 && seen[2].stats.washedParts === 6 && /float away/.test(seen[2].text), seen[2]);
    check(where, "more dose: wider lines, narrower gaps", seen[3].want.width > seen[0].want.width && seen[3].stats.keptVolume > seen[0].stats.keptVolume);
    if (run.webgl) {
      const view = await page.waitForFunction(() => { const b = document.querySelector(".pl-chips [data-view=developed]"); return b && b.getAttribute("aria-pressed") === "true"; }, null, { timeout: 15000 }).then(() => true, () => false);
      check(where, "after a slider moved the player shows the Developed view", view);
    }
  },
};

/* --------------------------------------------------------------------------------------- the runs --- */
const RUNS = [
  { name: "1280 light", width: 1280, scheme: "light", webgl: true },
  { name: "1280 dark", width: 1280, scheme: "dark", webgl: true },
  { name: "390 light", width: 390, scheme: "light", webgl: true, touch: true },
  { name: "390 dark", width: 390, scheme: "dark", webgl: true, touch: true },
  { name: "1280 dark, reduced motion", width: 1280, scheme: "dark", webgl: true, reduced: true },
  { name: "390 light, no WebGL", width: 390, scheme: "light", webgl: false, touch: true },
  { name: "1280 dark, no WebGL, reduced motion", width: 1280, scheme: "dark", webgl: false, reduced: true },
];

// Words on other pages that must agree with the simulator and with data/ (physics and code review of version 1.2):
// checked in the files, with the simulator loaded in node.
(function words() {
  const fs = require("fs"), read = (f) => fs.readFileSync(root + f, "utf8"), Sim = require(root + "assets/lab/sim.js");
  const f = Sim.model({ objective: "63x", resist: "ip-dip" }).optics.fwhm.squared, aspect = (f.axial / f.lateral).toFixed(1);
  const gloss = read("modules/17-glossary/index.html"), quiz = read("modules/18-quiz/index.html"), common = read("assets/common.js");
  const entry = (term) => ((gloss.match(new RegExp('term: "' + term + '", def: "([^"]*)"')) || [])[1] || "");
  check("words", "glossary, Voxel: the aspect of the simulator's squared focus (" + aspect + ")", entry("Voxel").indexOf("about " + aspect + " times longer") >= 0 && !/2\.5 to 3\.5/.test(entry("Voxel")), entry("Voxel"));
  check("words", "glossary, Proximity effect: doses add up while the resist remembers; in the print lab the memory fades with a chosen memory time inside the measured range",
    /while the resist still remembers/.test(entry("Proximity effect")) && /memory time chosen inside the several hundred milliseconds measured/.test(entry("Proximity effect")) && !/forgets too fast/.test(entry("Proximity effect")), entry("Proximity effect"));
  check("words", "glossary and module 13 (shrinkage): about 10 % in two papers, the two of data/facts.json", /about 10 % in two papers/.test(entry("Shrinkage")) && /about 10 % in two papers/.test(read("modules/12-shrinkage/index.html")) && !/several papers/.test(gloss + read("modules/12-shrinkage/index.html")));
  check("words", "quiz: the proximity effect needs a resist that still remembers; the print lab's memory time is chosen in the measured range", /a resist that still remembers one line when the next comes adds these doses up/.test(quiz) && /memory time chosen in the measured range/.test(quiz) && !/forgets too fast/.test(quiz));
  check("words", "the home card of folder 10 says that doses add up while the resist remembers them", !/add up and harden more than you intended/.test(common) && /\["10-proximity-dose", "[^"]*", \d, "How the doses of neighbouring lines add up while the resist remembers them\."\]/.test(common));
  // facts added on 2026-12-23 from theses (each with its page), and sentences that were too general before
  const flat = (t) => t.replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").replace(/&deg;/g, "°").replace(/&micro;/g, "µ").replace(/\s+/g, " ");
  const text = (m) => flat(read("modules/" + m + "/index.html"));
  check("words", "resists: AZ is a brand, with positive and negative resists", /a brand, not a type/.test(text("05-photoresists")) && !/the common AZ|for example AZ resists\)/.test(text("05-photoresists")));
  check("words", "development: four recipes for hollow blocks side by side, each with its source", (read("modules/11-development/index.html").match(/<th scope="row">/g) || []).length === 4 &&
    /Bayazeed, bachelor thesis, TU Kaiserslautern, 2020, p\. 23 ?20 to 30 min ?20 to 30 min/.test(text("11-development")) && !/attacks the structure itself/.test(text("11-development")));
  check("words", "shrinkage: a stretched design is not called shrinkage", /Do not read these numbers as shrinkage/.test(text("12-shrinkage")));
  check("words", "galvo field: the same size on every page", ["06-setup", "07-scanning", "17-glossary"].every((m) => /about 400 µm across/.test(text(m))));
  check("words", "glossary: the four words of the base, in the order of the alphabet", ["Infiltration base", "Slanted joint", "Stop tip", "Tunnel"].every((t) => gloss.includes('term: "' + t + '"')) &&
    (function () { const t = Array.from(gloss.matchAll(/term: "([^"]+)"/g)).map((m) => m[1].toLowerCase()); return t.every((x, i) => !i || t[i - 1].localeCompare(x, "en") <= 0); })());
  check("words", "quiz: as many questions as the page and its card say", (quiz.match(/\bq: "/g) || []).length === 16 && /Sixteen questions/.test(quiz) && /Sixteen questions/.test(common));
  check("words", "no glossary, quiz or card text says that the print lab's resist forgets too fast or within microseconds", !/forgets too fast|forgets within|within microseconds/.test(gloss + quiz + common));
  const m10 = read("modules/10-proximity-dose/index.html"), l = read("assets/lab/lessons.js");
  check("words", "no unsourced claim that dense patterns need a lower dose or less power", !/may need a lower dose than a\s+single line/.test(m10) && !/close spacing can force a lower dose/.test(m10) && !/dense lattices need less power than single rods/.test(l));
})();

(async () => {
  const browser = await chromium.launch();
  const names = Object.keys(MODULES).filter((m) => !only.length || only.some((o) => m.indexOf(o) >= 0));
  for (const mod of names) {
    const before = failed, t0 = Date.now();
    for (const run of RUNS) {
      const where = mod + " [" + run.name + "]";
      const context = await browser.newContext({ viewport: { width: run.width, height: 860 }, colorScheme: run.scheme, hasTouch: !!run.touch,
        reducedMotion: run.reduced ? "reduce" : "no-preference" });
      const page = await context.newPage();
      const errors = [];
      page.on("pageerror", (e) => errors.push(String(e)));
      page.on("console", (c) => { if (c.type() === "error") errors.push(c.text()); });
      page.on("requestfailed", (r) => errors.push("failed: " + r.url()));
      if (!run.webgl) await page.addInitScript(() => {
        const real = HTMLCanvasElement.prototype.getContext;
        HTMLCanvasElement.prototype.getContext = function (type) { return /webgl/.test(type) ? null : real.apply(this, arguments); };
      });
      await page.goto("file://" + root + "modules/" + mod + "/index.html");
      // the picture is there: with WebGL the stage has wrapped its canvas, without it the canvas carries the notice in its name
      const up = await page.waitForFunction((webgl) => {
        const c = document.querySelector(".animation canvas");
        return c && (c.getAttribute("aria-label") || "").length > 20 && (webgl ? !!c.closest(".s3d") : /WebGL/.test(c.getAttribute("aria-label")));
      }, run.webgl, { timeout: 20000 }).then(() => true, () => false);
      check(where, run.webgl ? "the 3D stage starts" : "without WebGL the stage says so in the name of the picture", up);
      await page.waitForTimeout(700);

      // ---- the start state already shows the point: numbers are there before anything is touched
      const start = await page.evaluate(() => ({
        numbers: Array.from(document.querySelectorAll(".readout b")).map((b) => b.textContent),
        result: document.getElementById("r-result").textContent,
        template: ["h1", ".lead", ".animation", ".keypoints"].map((s) => !!document.querySelector("main " + s)).join(),
        canvases: Array.from(document.querySelectorAll(".animation canvas")).map((c) => ({ role: c.getAttribute("role"), name: c.getAttribute("aria-label") || "", touch: getComputedStyle(c).touchAction })),
        play: Array.from(document.querySelectorAll(".animation [data-play]")).map((b) => b.dataset.state),
        stage: (document.querySelector(".animation").closest("html").getAttribute("data-theme") || ""),
        stageDark: getComputedStyle(document.querySelector(".animation")).colorScheme,
        labels: Array.from(document.querySelectorAll(".animation .controls label")).map((l) => !!l.querySelector("input") && !!l.querySelector("span")),
      }));
      check(where, "the numbers are filled in at the start", start.numbers.length > 0 && start.numbers.every((n) => /\d/.test(n)) && start.result.length > 20, start.numbers);
      check(where, "the parts of the template are there", start.template === "true,true,true,true");
      check(where, "every canvas is an image with a name", start.canvases.length >= 1 && start.canvases.every((c) => c.role === "img" && c.name.length > 40), start.canvases);
      check(where, "every slider has its number in a <span> inside its <label>", start.labels.length > 0 && start.labels.every(Boolean));
      check(where, "the stage is dark in both themes", /dark/.test(start.stageDark), start.stageDark);
      if (run.webgl) check(where, "a vertical swipe over a picture scrolls the page (touch-action: pan-y)", start.canvases.every((c) => /pan-y/.test(c.touch)), start.canvases.map((c) => c.touch));
      if (run.reduced || !run.webgl) check(where, (run.reduced ? "reduced motion" : "no WebGL") + ": nothing plays by itself", start.play.every((s) => s === "paused"), start.play);
      else check(where, "it plays by itself", start.play.length === 1 && start.play[0] === "playing", start.play);
      if (!run.webgl && mod !== "07-scanning") {
        const notice = await page.evaluate(() => (document.querySelector(".animation .pl-view") || document.body).innerText);
        check(where, "without WebGL the player gives its report in words", /WebGL/.test(notice) && /threshold|job/i.test(notice), notice.slice(0, 120));
      }

      // ---- the controls
      await MODULES[mod](page, where, run);

      // ---- the play button (with WebGL)
      if (run.webgl) {
        await page.waitForTimeout(500);                      // a job that was just loaded settles first
        const states = await page.evaluate(async () => {
          const b = document.querySelector(".animation [data-play]"), out = [b.dataset.state];
          for (let i = 0; i < 2; i++) { b.click(); await new Promise((r) => setTimeout(r, 250)); out.push(b.dataset.state); }
          return out;
        });
        check(where, "the play button switches between playing and paused", states[1] !== states[0] && states[2] === states[0], states);
      }
      const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      check(where, "no sideways scroll", over <= 0, over);
      check(where, "no script errors, no failed requests", errors.length === 0, errors);
      if (shots && run.name === "1280 dark") {
        const file = path.join(os.tmpdir(), "modules-b-" + mod + ".jpg");
        await (await page.$(".animation")).screenshot({ path: file, type: "jpeg", quality: 55 });
        console.log("      picture: " + file);
      }
      await context.close();
    }
    console.log((failed === before ? "ok    " : "FAIL  ") + mod + "  (" + RUNS.length + " layouts, " + ((Date.now() - t0) / 1000).toFixed(0) + " s)");
  }
  await browser.close();
  console.log(passed + " passed, " + failed + " failed");
  process.exit(failed ? 1 : 0);
})();
