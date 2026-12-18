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
    let lastLength = null;
    // the text: the resist of the simulator forgets (floor time), so separate lines do not add up and layers join only
    // while they are closer than one line is tall. Every number is the simulator's, computed here.
    const told = await page.evaluate(() => {
      const m = PrintSim.model({ objective: "63x", resist: "ip-dip" }), line = m.lineSize(40, 10000, 0);
      return { forget: m.floorTime * 1e6, width: line.width * 1000, height: line.height * 1000, memory: m.memory,
        spans: ["t-forget", "t-line", "t-tall"].map((id) => document.getElementById(id).textContent),
        body: document.querySelector("main").innerText };
    });
    check(where, "the simulator's resist forgets (memory \"recover\"), as the text assumes", told.memory === "recover", told.memory);
    check(where, "the time in which the resist forgets = PrintSim floorTime", num(told.spans[0]) === Math.round(told.forget) && /µs/.test(told.spans[0]), [told.spans[0], told.forget]);
    check(where, "the size of one line in the text = PrintSim lineSize (net contour) at the recipe", told.spans[1].split("×").map(num).join() === [Math.round(told.width), Math.round(told.height)].join(), [told.spans[1], told.width, told.height]);
    check(where, "the layer distance up to which layers join = the height of one line", num(told.spans[2]) === Math.round(told.height), [told.spans[2], told.height]);
    check(where, "the text says that separate lines do not add up in the model, at a chosen rate, and that layers 1 µm apart come apart",
      /forgets a dose that did not harden it/.test(told.body) && /chosen for the model/.test(told.body) && /doses of separate lines do not add up/.test(told.body) &&
      /join only while they are closer\s+than one line is tall/.test(told.body) && /layers 1\s*µm\s+apart come apart/.test(told.body) && told.height < 1000, told.body.slice(0, 300));
    check(where, "the text says what the model leaves out, and that it is about touching, not holding", /only a test print/.test(told.body) && /not how firmly they hold together/.test(told.body) && /module 11/.test(told.body));
    // physics and code review of 1.2: the default must not show a defective part, and the text says why the recommended
    // starting hatch (data/gwl.json: slicing 0.3 µm, hatching 0.2 µm) stands apart in the simulator
    const start = await page.evaluate(() => ({ hatch: +document.getElementById("hatch").value, slice: +document.getElementById("thick").value }));
    check(where, "the default hatch is narrower than one line, so the default cone comes out solid in the simulator", start.hatch * 1000 < told.width && start.slice * 1000 < told.height, [start, told.width, told.height]);
    check(where, "the text names the recommended starting values and says why their lines stand apart in the simulator",
      /starting values for printing parts in IP-Dip/.test(told.body) && /layers 0\.3\s*µm and lines 0\.2\s*µm apart/.test(told.body) && /one line alone is narrower than 0\.2\s*µm/.test(told.body) && told.width < 200, told.body.slice(0, 300));
    check(where, "the old warning (the model overstates the dose between layers) is gone", !/overstates/.test(told.body) && !/Take this with care/.test(told.body) && !/doses of (the |close )?lines add up/.test(told.body));
    for (const [slice, hatch] of [[0.3, 0.2], [0.3, 0.4], [1, 0.5], [0.2, 0.1], [1, 0.2]]) {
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
      const ms = (t) => (/ms/.test(t) ? num(t) / 1000 : num(t));
      check(w, "laser-on time shown = PrintSim (= length / speed)", near(ms(await text(page, "r-laser")), sim.writeTime, 0.0006) && near(sim.writeTime, sim.length / sim.first.speed, 1e-9), [await text(page, "r-laser"), sim.writeTime]);
      check(w, "job clock shown = PrintSim", near(ms(await text(page, "r-clock")), sim.duration, sim.duration < 1 ? 0.0006 : 0.006), [await text(page, "r-clock"), sim.duration]);
      const line = (await text(page, "r-line")).split("×").map(num);
      check(w, "size of one line shown = PrintSim", line[0] === Math.round(sim.first.width * 1000) && line[1] === Math.round(sim.first.height * 1000), line);
      const res = await page.evaluate(() => Object.assign({ text: document.getElementById("r-result").textContent }, document.getElementById("r-result").dataset));
      check(w, "what is left after development = PrintSim.develop of the script", near(+res.kept, sim.stats.keptVolume, 1e-6) && +res.washed === sim.stats.washedParts, [res, sim.stats]);
      check(w, "the sentence carries the volume", res.text.indexOf(sim.stats.keptVolume.toFixed(1)) >= 0 || sim.stats.keptVolume === 0, res.text);
      if (slice === 1 && hatch === 0.5) check(w, "layers and lines both far apart: loose pieces are washed away", sim.stats.washedParts > 0 && slice > sim.first.height && /washed away/.test(res.text), res.text);
      // the cause the sentence gives must be the simulator's: separate lines do not add up, so lines join only where they overlap
      const far = slice > sim.first.height;
      check(w, "loose pieces: the sentence names both spacings and the cause (layers further apart than one line is tall, or parts that touch no line below)",
        sim.stats.washedParts === 0 || res.text.indexOf("layers " + slice.toFixed(1) + " µm apart and lines " + hatch.toFixed(2) + " µm apart") >= 0 &&
          (far ? res.text.indexOf("further apart than one line is tall (" + Math.round(sim.first.height * 1000) + " nm)") >= 0 : /touch no line below them/.test(res.text) && /join only where they overlap/.test(res.text)), res.text);
      check(w, "layers further apart than one line is tall never stand as one piece (separate lines do not add up)", !(far && sim.stats.washedParts === 0 && sim.stats.keptVolume > 0), [sim.stats, sim.first.height]);
      if (slice === 1) check(w, "layers 1 µm apart come apart, as the text says (the case of the review: 1 µm layers, 0.2 µm hatch, no longer joins)", sim.stats.washedParts > 0 && /washed away/.test(res.text), [sim.stats, res.text]);
      check(w, "the sentence never says that the doses of lines add up", !/doses of (the |close )?lines add up/.test(res.text), res.text);
      if (sim.stats.washedParts === 0 && sim.stats.keptVolume > 0 && sim.stats.keptVolume < Math.PI * R * R * H / 3 && hatch > sim.first.width)
        check(w, "one piece with gaps: the lines are further apart than one line is wide and stand as walls; at the recommended hatch or closer the sentence says a real resist can join them",
          res.text.indexOf("further apart than one line is wide (" + Math.round(sim.first.width * 1000) + " nm)") >= 0 && /walls with gaps/.test(res.text) && /In a real resist lines this close can join/.test(res.text) === (hatch <= 0.2), res.text);
      const peak = await page.evaluate(() => { const a = document.getElementById("lab-link").getAttribute("href").split("#")[1].split("&")[0].slice(7).replace(/-/g, "+").replace(/_/g, "/");
        const script = new TextDecoder().decode(Uint8Array.from(atob(a + "===".slice((a.length + 3) % 4)), (c) => c.charCodeAt(0)));
        const job = PrintSim.plan(GWL.run(script).events, { objective: "63x", resist: "ip-dip" }), f = PrintSim.field(job, { box: job.fieldBox, maxCells: 400000, maxSide: 400 });
        f.addUntil(Infinity, 1e9); let m = 0; for (const v of f.data) if (v > m) m = v; return m; });
      check(w, "the highest net dose of the job is shown, as PrintSim's field gives it", near(num((res.text.match(/highest net dose in the job is ([0-9.]+) times what the resist needs/) || [])[1]), peak, 0.051) && near(+res.peak, peak, 1e-6), [res.text.slice(-260), peak]);
      const centre = await page.evaluate(() => PrintSim.model({ objective: "63x", resist: "ip-dip" }).lineNet(40, 10000, 0));
      check(w, "the middle of one line alone is given as PrintSim lineNet, and a higher peak is explained", res.text.indexOf("middle of one line alone " + (peak > centre + 0.05 ? "(" : "reaches ") + centre.toFixed(1)) >= 0 &&
        (peak > centre + 0.05) === /passed the same spot again before the resist had forgotten/.test(res.text), [res.text.slice(-260), peak, centre]);
      check(w, "larger than drawn: the sentence says the outer lines stick out (not that a dense fill needs less power)", !(sim.stats.keptVolume > Math.PI * R * R * H / 3) || /stick out beyond the drawn surface/.test(res.text) && !/harden with less than/.test(res.text), res.text);
      if (lastLength != null && slice === 0.3) check(w, "a wider hatch needs less line length", sim.length < lastLength);
      lastLength = sim.length;
      await named(page, w, layers + " layers", run.webgl);
    }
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
    const start = await page.evaluate(() => ({ power: +document.getElementById("power").defaultValue, speed: +document.getElementById("speed").defaultValue }));
    const seen = {};
    for (const [pitch, power, speed] of [[300, 40, 10000], [200, 40, 10000], [150, 30, 10000], [300, 40, 20000], [300, 80, 10000], [400, 25, 5000], [100, 40, 10000]]) {
      await slide(page, "pitch", pitch); await slide(page, "power", power); await slide(page, "speed", speed);
      const w = where + " " + pitch + " nm " + power + " % " + speed + " µm/s";
      check(w, "the sliders show their numbers", num(await text(page, "pitch-val")) === pitch && num(await text(page, "power-val")) === power && num(await text(page, "speed-val")) === speed / 1000);
      const link = await labJob(page);
      check(w, "the lab link decodes to a script GWL.run accepts", link.ok && !link.errors.length && link.paths === 7 && link.knownMachine, link);
      const sim = await simulate(page, false);
      check(w, "the script carries power, speed and spacing", sim.first.power === power && sim.first.speed === speed && near(sim.first.a[1], -3 * pitch / 1000, 1e-9), sim.first);
      // the expectation, from the model of the print lab and the slider values. The light: the sum of the seven line
      // profiles. What hardens: the resist forgets between lines written milliseconds apart (memory "recover"), so the
      // net dose at a point is that of the one line that gives most there (optics.lineNetAt), not the field the page reads.
      const want = await page.evaluate(([pitch, power, speed, objective, resist]) => {
        const m = PrintSim.model({ objective, resist }), ratio = m.lineRatio(power, speed, 0), size = m.lineSize(power, speed, 0), q = m.lineQ(speed, 0);
        const sum = (x) => { let d = 0; for (let i = 0; i < 7; i++) d += m.optics.lineDoseAt(ratio, (x - (i - 3) * pitch) / 1000, 0); return d; };
        const net = (x) => { let d = 0; for (let i = 0; i < 7; i++) d = Math.max(d, m.optics.lineNetAt(ratio, q, (x - (i - 3) * pitch) / 1000, 0)); return d; };
        let pieces = 0, above = false;
        for (let x = -1600; x <= 1600; x += 0.25) { const now = net(x) >= 1; if (now && !above) pieces++; above = now; }
        return { ratio, width: size ? size.width * 1000 : null, mid: sum(pitch / 2), net: net(pitch / 2), pieces, memory: m.memory, forget: m.floorTime * 1e6 };
      }, [pitch, power, speed, link.objective, link.resist]);
      const tol = (v) => (v >= 10 ? 0.051 : 0.0051);
      check(w, "dose of one line shown = PrintSim lineRatio (= the ratio of the job's segments)", near(num(await text(page, "r-ratio")), want.ratio, tol(want.ratio)) && near(sim.first.ratio, want.ratio, 1e-9), [await text(page, "r-ratio"), want.ratio]);
      const wide = await text(page, "r-width");
      check(w, "width of one line shown = PrintSim lineSize", want.width == null ? !/\d/.test(wide) : num(wide) === Math.round(want.width), [wide, want.width]);
      check(w, "light between two lines shown = the sum of the seven line profiles", near(num(await text(page, "r-mid")), want.mid, tol(want.mid)), [await text(page, "r-mid"), want.mid]);
      check(w, "net dose between two lines shown = that of the strongest single line there (the resist forgets between lines)", want.memory === "recover" && near(num(await text(page, "r-net")), want.net, 0.0051 + 0.01 * want.net), [await text(page, "r-net"), want.net]);
      const pv = (power * power / speed) / (start.power * start.power / start.speed);
      check(w, "power² ÷ speed shown = the formula", near(num(await text(page, "r-pv")), pv, tol(pv)), [await text(page, "r-pv"), pv]);
      const res = await page.evaluate(() => Object.assign({ text: document.getElementById("r-result").textContent }, document.getElementById("r-result").dataset));
      check(w, "number of hardened pieces = where the net dose of one line alone reaches 1", +res.pieces === want.pieces, [res, want.pieces]);
      check(w, "the net dose behind the readout is the field's (dataset) and agrees with lineNetAt", near(+res.net, want.net, 0.005 + 0.01 * want.net), [res.net, want.net]);
      // the times in the text: how fast the resist forgets (floor time), and how far apart the lines are written (job clock)
      const times = await page.evaluate(() => ["t-forget", "k-forget", "t-apart", "t-wide"].map((id) => document.getElementById(id).textContent));
      check(w, "the time in which the resist forgets = PrintSim floorTime, in the text and in the key points", num(times[0]) === Math.round(want.forget) && times[1] === times[0] && /µs/.test(times[0]), [times, want.forget]);
      const apart = await page.evaluate(() => {
        const a = document.getElementById("lab-link").getAttribute("href").split("#")[1].split("&")[0].slice(7).replace(/-/g, "+").replace(/_/g, "/");
        const job = PrintSim.plan(GWL.run(new TextDecoder().decode(Uint8Array.from(atob(a + "===".slice((a.length + 3) % 4)), (c) => c.charCodeAt(0)))).events, { objective: "63x", resist: "ip-dip" });
        return job.segments[1].t0 - job.segments[0].t0; });
      check(w, "the lines are written as far apart in time as the text says (job clock), far longer than the resist remembers", near(num(times[2]), apart * 1000, 0.051) && /ms/.test(times[2]) && apart * 1e6 > 10 * want.forget, [times[2], apart]);
      check(w, "the width named in the text = PrintSim lineSize", want.width == null ? !/\d/.test(times[3]) : num(times[3]) === Math.round(want.width), [times[3], want.width]);
      seen[w] = Object.assign({ pv, text: res.text }, want);
      await named(page, w, pitch + " nm apart, at " + power + " %", run.webgl);
    }
    // the time effect of diffusion: worded as Waller and von Freymann (2016) measured it (data/facts.json), and said plainly to be missing from the simulator
    const body = await page.evaluate(() => document.querySelector("main").innerText);
    check(where, "no claim about acrylate resists (not in the facts of Waller and von Freymann)", !/acrylate/i.test(body));
    check(where, "the widening is largest a few milliseconds after the first line and fades within several hundred milliseconds, in radical-initiated IP-L and IP-G; hardly any in SU-8 50",
      /Waller and von Freymann \(2016\)/.test(body) && /radical-initiated resists\s+IP-L and IP-G/.test(body) && /largest value within a few milliseconds/.test(body) && /several hundred milliseconds/.test(body) && /SU-8 50 they saw hardly any/.test(body), body.slice(0, 200));
    check(where, "the page says the simulator's resist forgets at a chosen rate, so separate lines never add up, and that nothing in it diffuses",
      /forgets at a steady rate/.test(body) && /chosen for the model, not measured/.test(body) && /doses of separate\s+lines never add up/.test(body) && /join only\s+where they overlap/.test(body) &&
      /radicals and quenchers do\s+not diffuse/.test(body) && /shows neither the widening Waller and von Freymann\s+measured/.test(body), body.slice(0, 200));
    check(where, "the old wording (the simulator only adds doses; time and order change nothing) is gone", !/only adds the doses/.test(body) && !/time and order change nothing|their order change nothing/.test(body) && !/each finished line adds\s+its dose/.test(body));
    // and the claim is true of the page's simulator: the same job with memory "keep" (nothing forgotten) hardens between the
    // lines where the simulator's own memory, which forgets, does not: it is the forgetting that keeps the lines apart
    await slide(page, "pitch", 200); await slide(page, "power", 40); await slide(page, "speed", 10000);
    const memo = await page.evaluate(() => {
      const a = document.getElementById("lab-link").getAttribute("href").split("#")[1].split("&")[0].slice(7).replace(/-/g, "+").replace(/_/g, "/");
      const job = PrintSim.plan(GWL.run(new TextDecoder().decode(Uint8Array.from(atob(a + "===".slice((a.length + 3) % 4)), (c) => c.charCodeAt(0)))).events, { objective: "63x", resist: "ip-dip" });
      const box = [[-0.05, -0.5, 0], [0.05, 0.5, 0.1]], at = (memory) => { const f = PrintSim.field(job, { box, cells: [2, 201, 3], memory }); f.addUntil(Infinity, 1e9); return f.sample(0, 0.1, 0); };
      return { recover: at("recover"), keep: at("keep"), shown: +document.getElementById("r-result").dataset.net };
    });
    check(where, "200 nm, 40 %: the net dose halfway is that of one line (the resist forgot the other); kept for ever it would be twice that and harden", near(memo.shown, memo.recover, 0.005) && memo.recover < 1 && near(memo.keep, 2 * memo.recover, 0.01) && memo.keep >= 1, memo);
    const s = Object.values(seen);
    check(where, "start: seven separate lines; their light reaches between them although nothing was written there, but no net dose is left there", s[0].pieces === 7 && s[0].mid > 0.2 && s[0].mid < 1 && s[0].net < 1, s[0]);
    check(where, "closer lines: more light between them than one line needs, but still seven lines: the simulator's resist forgot each line before the next; the dose of one line is unchanged",
      s[1].mid > 1 && s[1].pieces === 7 && s[1].net < 1 && near(s[1].ratio, s[0].ratio, 1e-12) && /yet nothing hardens there/.test(s[1].text), s[1]);
    check(where, "lines too weak to harden alone do not harden together, however close", s[2].width == null && s[2].pieces === 0 && /Nothing hardens/.test(s[2].text) && /do not add up/.test(s[2].text), s[2]);
    check(where, "lines closer than one line is wide overlap and run together into one block", s[6].width > 100 && s[6].pieces === 1 && /overlap/.test(s[6].text), s[6]);
    check(where, "twice the speed halves power² ÷ speed; twice the power quadruples it", near(s[3].pv, s[0].pv / 2, 1e-12) && near(s[4].pv, 4 * s[0].pv, 1e-12));
    check(where, "faster writing lowers the dose of a line, more power raises it", s[3].ratio < s[0].ratio && s[4].ratio > s[0].ratio);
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
  check("words", "glossary, Proximity effect: says doses add up only while the resist remembers, and that the print lab's resist forgets", /while the resist still remembers/.test(entry("Proximity effect")) && /forgets too fast/.test(entry("Proximity effect")), entry("Proximity effect"));
  check("words", "glossary and module 13 (shrinkage): about 10 % in two papers, the two of data/facts.json", /about 10 % in two papers/.test(entry("Shrinkage")) && /about 10 % in two papers/.test(read("modules/12-shrinkage/index.html")) && !/several papers/.test(gloss + read("modules/12-shrinkage/index.html")));
  check("words", "quiz: the proximity effect needs a resist that still remembers, and the print lab's forgets", /a resist that still remembers one line when the next comes adds these doses up/.test(quiz) && /forgets too fast/.test(quiz));
  check("words", "the home card of folder 10 no longer says that exposures add up", !/add up and harden more than you intended/.test(common) && /How neighbouring exposures interact, and what the simulator leaves out/.test(common));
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
