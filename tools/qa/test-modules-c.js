// The 3D animations of course modules 12, 13, 14 and 15: every page from disk, wide and narrow,
// light and dark, with reduced motion and with WebGL taken away.
//
//     node tools/qa/test-modules-c.js            all four modules
//     node tools/qa/test-modules-c.js 13         only the modules whose folder name contains "13"
//     node tools/qa/test-modules-c.js --shots    also one small picture per module into os.tmpdir()
//
// What is asserted: no script errors, no failed requests, no sideways scroll; every canvas has a
// name; every control changes the numbers it should, and those numbers equal what PrintSim (or the
// formula, computed here) gives for the values of the controls; the link to the print lab decodes
// to a script that GWL.run accepts. Expected numbers are never copied from the pages: they are
// computed here from the slider values, or in the page's own copy of PrintSim from the script the
// link carries. Needs playwright (pre-installed in the cloud sessions). Last line: "N passed, 0 failed".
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
const num = (text) => parseFloat(String(text).replace(/−/g, "-").replace(/^[^0-9+-]*/, ""));      // the first number in a text

/* ------------------------------------------------------------------ helpers that run in the page --- */
// Set a slider as a visitor would (value, then the input event).
async function slide(page, id, value) {
  await page.evaluate(([id, value]) => { const el = document.getElementById(id); el.value = value; el.dispatchEvent(new Event("input", { bubbles: true })); }, [id, value]);
}
// Tick or untick a box as a visitor would.
async function tick(page, id, on) {
  await page.evaluate(([id, on]) => { const el = document.getElementById(id); if (el.checked !== on) el.click(); }, [id, on]);
}
const text = (page, id) => page.evaluate((id) => document.getElementById(id).textContent, id);
const data = (page, id, key) => page.evaluate(([id, key]) => document.getElementById(id).dataset[key], [id, key]);
const canvasName = (page) => page.evaluate(() => document.querySelector(".animation canvas").getAttribute("aria-label") || "");
const stageText = (page) => page.evaluate(() => { const s = document.querySelector(".animation .s3d"); return s ? s.innerText : ""; });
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
    out.lab = /^\.\.\/\.\.\/lab\/index\.html#script=/.test(out.href);
    return out;
  });
}
// With WebGL the 3D picture is named anew when its content changed: wait until the name of the first canvas says so.
async function named(page, where, fragment) {
  const ok = await page.waitForFunction((fragment) => (document.querySelector(".animation canvas").getAttribute("aria-label") || "").indexOf(fragment) >= 0, fragment, { timeout: 15000 }).then(() => true, () => false);
  check(where, "the 3D picture is named after the new state (\"" + fragment + "\")", ok, await canvasName(page));
}
// A slider answers to the keyboard: an arrow key moves it by one step and its number follows.
async function keyboard(page, where, id, valueId) {
  const before = await page.evaluate(([id, valueId]) => { const el = document.getElementById(id); el.focus(); return [el.value, document.getElementById(valueId).textContent, document.getElementById(valueId).closest("label") === el.closest("label")]; }, [id, valueId]);
  await page.keyboard.press("ArrowLeft");
  const after = await page.evaluate(([id, valueId]) => [document.getElementById(id).value, document.getElementById(valueId).textContent], [id, valueId]);
  check(where, "slider #" + id + " moves with the arrow key and its number, a <span> in its <label>, follows", before[2] && after[0] !== before[0] && after[1] !== before[1], [before, after]);
  await page.keyboard.press("ArrowRight");
}

/* ------------------------------------------------------------------------------ the four modules --- */
const MODULES = {
  /* ---- 12: shrinkage of a free and of an anchored cube (hand-made scene, no print job) ---- */
  "12-shrinkage": {
    result: "r-result",
    async controls(page, where, run) {
      await keyboard(page, where, "shrink", "shrink-val");
      // the design is the cube of the page's own text
      const side = await page.evaluate(() => parseFloat((document.querySelector(".lead").textContent.match(/([\d.]+)\s*µm cubes/) || [])[1]));
      check(where, "the design shown is the cube of the lead text", side > 0 && num(await text(page, "r-design")) === side, [side, await text(page, "r-design")]);
      for (const pre of [false, true]) {
        await tick(page, "prescale", pre);
        for (const percent of [0, 5, 12, 20]) {
          await slide(page, "shrink", percent);
          const w = where + " shrinkage " + percent + " %" + (pre ? ", pre-scaled" : "");
          const s = percent / 100, written = pre ? side / (1 - s) : side, dry = written * (1 - s);     // the formulas
          check(w, "the slider shows its number", num(await text(page, "shrink-val")) === percent);
          check(w, "written size = design" + (pre ? " / (1 - s)" : ""), near(num(await text(page, "r-written")), written, 0.0051), await text(page, "r-written"));
          check(w, "the free cube is written x (1 - s) on every side", near(num(await text(page, "r-free")), dry, 0.0051), await text(page, "r-free"));
          check(w, "the anchored cube keeps the base it was written with", near(num(await text(page, "r-base")), written, 0.0051), await text(page, "r-base"));
          check(w, "its top is written x (1 - s) wide and high", near(num(await text(page, "r-top")), dry, 0.0051) && near(num(await text(page, "r-height")), dry, 0.0051));
          check(w, "the top is design - height too low", near(parseFloat(await data(page, "r-result", "low")), side - dry, 1e-3), await data(page, "r-result", "low"));
          if (pre) check(w, "pre-scaled: the top lands on the design", near(dry, side, 1e-9) && (percent === 0 || /designed height/.test(await text(page, "r-result"))), await text(page, "r-result"));
          if (run.webgl) await named(page, w, percent + " % shrinkage" + (pre ? ", written larger" : ""));
        }
      }
      // the sentence of the text about 12 %: the number it gives is the number the page computes
      await tick(page, "prescale", false); await slide(page, "shrink", 12);
      const said = await page.evaluate(() => parseFloat((document.querySelector("main").textContent.match(/at 12\s*% the anchored\s+top sits ([\d.]+)\s*µm too low/) || [])[1]));
      check(where, "the text's \"too low\" at 12 % is what the page shows", near(said, num((await text(page, "r-result")).match(/sits ([\d.]+)/)[1]), 0.0051) && near(said, side * 0.12, 1e-9), said);
      if (run.webgl) {
        const dry = await page.waitForFunction(() => /dry: shrunk by 12 %/.test(document.querySelector(".animation .s3d").innerText), null, { timeout: 8000 }).then(() => true, () => false);
        check(where, "after a slider moved the picture shows the dry state at once", dry, await stageText(page));
      }
      // the box answers to the keyboard
      await page.focus("#prescale"); await page.keyboard.press("Space");
      check(where, "the pre-scale box is ticked with the space bar", near(num(await text(page, "r-written")), side / 0.88, 0.0051), await text(page, "r-written"));
      await page.keyboard.press("Space");
    },
  },

  /* ---- 13: two lines, feature size against resolution (a print job in the player, and a chart) ---- */
  "13-resolution": {
    result: "r-result", player: true,
    async controls(page, where, run) {
      for (const [id, val] of [["pitch", "pitch-val"], ["power", "power-val"], ["wavelength", "wl-val"], ["na", "na-val"]]) await keyboard(page, where, id, val);
      const cases = [                       // spacing nm, power in % of the threshold power, wavelength nm, NA
        [260, 110, 780, 1.4], [150, 110, 780, 1.4], [400, 140, 780, 1.4], [100, 95, 780, 1.4], [400, 95, 780, 1.4],
        [300, 110, 1000, 1.0], [300, 120, 520, 1.4], [600, 110, 1100, 0.8], [200, 105, 780, 1.2],
      ];
      for (const [pitch, power, wl, na] of cases) {
        await slide(page, "pitch", pitch); await slide(page, "power", power); await slide(page, "wavelength", wl); await slide(page, "na", na);
        const w = where + " " + pitch + " nm, " + power + " %, " + wl + " nm, NA " + na;
        check(w, "the sliders show their numbers", num(await text(page, "pitch-val")) === pitch && near(num(await text(page, "power-val")), power / 100, 1e-9) &&
          num(await text(page, "wl-val")) === wl && near(num(await text(page, "na-val")), na, 1e-9));
        const link = await labJob(page);
        check(w, "the lab link decodes to a script GWL.run accepts, for the lab's machine", link.ok && !link.errors.length && link.paths === 2 && link.knownMachine && link.lab, link);
        // what the simulator says, computed apart from the page's own route: the script of the link on the lab's
        // machine gives the dose ratio; the focus of another machine is PrintSim.optics with the sliders' values
        const sim = await page.evaluate(([pitch, wl, na]) => {
          const a = document.getElementById("lab-link"), q = {};
          a.getAttribute("href").split("#")[1].split("&").forEach((part) => { const i = part.indexOf("="); q[part.slice(0, i)] = part.slice(i + 1); });
          const b64 = q.script.replace(/-/g, "+").replace(/_/g, "/"), bin = atob(b64 + "===".slice((b64.length + 3) % 4));
          const script = new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
          const job = PrintSim.plan(GWL.run(script).events, { objective: q.objective, resist: q.resist });
          const g = job.segments, ratio = g[0].ratio, model = PrintSim.model({ objective: q.objective, resist: q.resist });
          const op = PrintSim.optics({ na: na, n: PrintSim.resists[q.resist].n, wavelength: wl / 1000 });
          const size = op.lineSize(ratio), mid = 2 * op.lineDoseAt(ratio, pitch / 2000, 0);
          return { ratio, threshold: model.window(g[0].speed, 0).threshold, percent: g[0].power, n: op.n, halfAngle: op.halfAngle,
            spacing: Math.abs(g[1].a[1] - g[0].a[1]) * 1000, length: Math.abs(g[0].b[0] - g[0].a[0]), z: g[0].a[2],
            width: size ? size.width * 1000 : null, height: size ? size.height * 1000 : null, mid,
            pieces: mid >= 1 ? 1 : ratio > 1 ? 2 : 0, labMachine: Math.round(PrintSim.machine.wavelength * 1000) === wl && PrintSim.objectives[q.objective].na === na };
        }, [pitch, wl, na]);
        check(w, "the job: two lines at the spacing of the slider, on the glass", near(sim.spacing, pitch, 1.01) && sim.z === 0 && sim.length > 1, sim);
        check(w, "the power of the script is the slider's factor times the threshold power of PrintSim", near(sim.percent / sim.threshold, power / 100, 2e-4) && near(sim.ratio, power * power / 1e4, 2e-3), [sim.percent, sim.threshold, sim.ratio]);
        // the formulas of the text, computed here
        check(w, "focus width shown = wavelength / (2 NA)", num(await text(page, "r-spot")) === Math.round(wl / (2 * na)), await text(page, "r-spot"));
        check(w, "its square shown = wavelength / (2 sqrt(2) NA)", num(await text(page, "r-two")) === Math.round(wl / (2 * Math.SQRT2 * na)), await text(page, "r-two"));
        check(w, "half angle shown = asin(NA / n)", near(num(await text(page, "r-angle")), Math.asin(na / sim.n) * 180 / Math.PI, 0.51) && near(sim.halfAngle, Math.asin(na / sim.n) * 180 / Math.PI, 1e-6), await text(page, "r-angle"));
        // the numbers of the simulator
        const width = await text(page, "r-width");
        if (sim.width == null) check(w, "below the threshold power a line alone does not harden", /too little/.test(width) && power < 100, width);
        else check(w, "width and height of one line = PrintSim.optics(...).lineSize(ratio)", near(num(width), sim.width, 1.01) && near(num(width.split(",")[1]), sim.height, 1.01), [width, sim.width, sim.height]);
        check(w, "dose between the lines = the two line doses of PrintSim added", near(num(await text(page, "r-mid")), sim.mid, 0.0051 + sim.mid * 0.002), [await text(page, "r-mid"), sim.mid]);
        check(w, "merged or apart, as the dose between the lines says", +(await data(page, "r-result", "pieces")) === sim.pieces, [await data(page, "r-result", "pieces"), sim.pieces, await text(page, "r-result")]);
        check(w, "the note about the lab's machine appears only for another machine", ((await text(page, "lab-note")).length > 20) === !sim.labMachine, await text(page, "lab-note"));
        if (run.webgl) {
          await named(page, w, pitch + " nm apart, at " + (power / 100).toFixed(2) + " times the threshold power, with " + wl + " nm light and NA " + na.toFixed(2));
          if (!sim.labMachine) {
            const said = await page.waitForFunction(([wl, na]) => document.querySelector(".animation .pl-caption").textContent.indexOf("NA " + na.toFixed(2) + " at " + wl + " nm") >= 0, [wl, na], { timeout: 15000 }).then(() => true, () => false);
            check(w, "the player names the what-if machine in its caption", said, await page.evaluate(() => document.querySelector(".animation .pl-caption").textContent.slice(0, 300)));
          }
        }
      }
      // feature size against resolution, the point of the page: a line far narrower than the smallest distance
      await slide(page, "wavelength", 780); await slide(page, "na", 1.4); await slide(page, "power", 104);
      const limit = 780 / (2 * Math.SQRT2 * 1.4);
      await slide(page, "pitch", Math.floor(limit / 10) * 10 - 10);
      const narrow = num(await text(page, "r-width"));
      check(where, "just above the threshold one line is far narrower than wavelength / (2 sqrt(2) NA), yet two lines closer than that merge", narrow < limit / 2 && (await data(page, "r-result", "pieces")) === "1", [narrow, limit, await text(page, "r-result")]);
      await slide(page, "pitch", Math.ceil(limit / 10) * 10 + 30);
      check(where, "and two lines a little further apart than that stay apart", (await data(page, "r-result", "pieces")) === "2", await text(page, "r-result"));
      if (run.webgl) {
        // the player is in step: its job is the one of the sliders
        await named(page, where, (Math.ceil(limit / 10) * 10 + 30) + " nm apart");
        const chips = await page.evaluate(() => Array.from(document.querySelectorAll(".animation .pl-chips button")).map((b) => b.textContent.trim() + ":" + b.getAttribute("aria-pressed")));
        check(where, "after a slider moved the player shows the dose", chips.some((c) => /^Dose:true/.test(c)), chips);
      }
    },
  },

  /* ---- 14: four structures (hand-made scenes; the woodpile is a real job with a link to the lab) ---- */
  "14-structures": {
    result: "note",
    async controls(page, where, run) {
      const state = () => page.evaluate(() => ({
        pressed: Array.from(document.querySelectorAll(".pick")).map((b) => b.getAttribute("aria-pressed")).join(),
        figure: document.getElementById("readout").dataset.figure, drawn: document.querySelector(".animation canvas").dataset.figure,
        link: !document.getElementById("lab-link").hidden && document.getElementById("lab-link").offsetParent !== null,
        pull: !document.getElementById("pull-label").hidden && document.getElementById("pull-label").offsetParent !== null,
        numbers: Array.from(document.querySelectorAll("#readout b")).reduce((o, b) => { o[b.dataset.key] = b.textContent; return o; }, {}),
        note: document.getElementById("note").textContent, fine: document.getElementById("fineprint").textContent, name: document.querySelector(".animation canvas").getAttribute("aria-label") || "",
      }));
      const drawn = (id) => page.waitForFunction((id) => document.querySelector(".animation canvas").dataset.figure === id, id, { timeout: 20000 }).then(() => true, () => false);
      // ---- the woodpile is there at the start, and it is a real job
      let s = await state();
      check(where, "starts with the woodpile, its link shown, the pull slider hidden", s.pressed === "true,false,false,false" && s.figure === "woodpile" && s.link && !s.pull, s);
      const link = await labJob(page);
      check(where, "the lab link decodes to a script GWL.run accepts", link.ok && !link.errors.length && link.paths > 0 && link.knownMachine && link.lab, link);
      const sim = await page.evaluate(() => {
        const a = document.getElementById("lab-link"), q = {};
        a.getAttribute("href").split("#")[1].split("&").forEach((part) => { const i = part.indexOf("="); q[part.slice(0, i)] = part.slice(i + 1); });
        const b64 = q.script.replace(/-/g, "+").replace(/_/g, "/"), bin = atob(b64 + "===".slice((b64.length + 3) % 4));
        const job = PrintSim.plan(GWL.run(new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)))).events, { objective: q.objective, resist: q.resist });
        const g = job.segments, zs = Array.from(new Set(g.map((x) => x.a[2].toFixed(4)))).map(Number).sort((a, b) => a - b);
        const f = PrintSim.field(job, { box: job.fieldBox, maxCells: 400000, maxSide: 400 });
        f.addUntil(Infinity, 1e9);
        const along = (x) => Math.abs(x.b[0] - x.a[0]) > Math.abs(x.b[1] - x.a[1]) ? "x" : "y";
        const layer = (z) => g.filter((x) => Math.abs(x.a[2] - z) < 1e-6);
        return { rods: g.length, layers: zs.length, width: g[0].width * 1000, height: g[0].height * 1000, length: job.length, writeTime: job.writeTime * 1000,
          dz: zs[1] - zs[0], turned: zs.every((z, i) => layer(z).every((x) => along(x) === (i % 2 ? "y" : "x"))),
          shifted: Math.abs(Math.abs(layer(zs[2])[0].a[1] - layer(zs[0])[0].a[1]) - 0.5) < 1e-6,
          pitch: Math.abs(layer(zs[0])[1].a[1] - layer(zs[0])[0].a[1]), warnings: job.findings.filter((x) => x.level !== "note").map((x) => x.message), stats: PrintSim.develop(f).stats };
      });
      check(where, "rods and layers shown = the job of PrintSim", num(s.numbers.Rods) === sim.rods && num(s.numbers.Rods.split("in")[1]) === sim.layers, [s.numbers.Rods, sim.rods, sim.layers]);
      const rod = s.numbers["One rod, from the simulator"];
      check(where, "rod width and height shown = PrintSim's line", near(num(rod), sim.width, 0.51) && near(num(rod.split(",")[1]), sim.height, 0.51), [rod, sim.width, sim.height]);
      check(where, "path and laser-on time shown = the job of PrintSim", near(num(s.numbers.Path), sim.length, 0.051) && near(num(s.numbers["Laser on for"]), sim.writeTime, 0.051), [s.numbers, sim.length, sim.writeTime]);
      check(where, "the job is the woodpile of the text: layers turned by 90 degrees, every second pair shifted by half the rod distance", sim.turned && sim.shifted && near(sim.pitch, 1, 1e-9), sim);
      check(where, "each layer reaches into the next (layer distance below the height of a rod), no warnings", sim.dz * 1000 < sim.height && sim.warnings.length === 0, [sim.dz, sim.height, sim.warnings]);
      check(where, "developed in PrintSim the whole woodpile stays on the glass", sim.stats.keptVolume > 0 && sim.stats.washedParts === 0 && sim.stats.overVolume === 0, sim.stats);
      check(where, "the note says what the job is", s.note.indexOf(sim.rods + " rods in " + sim.layers + " layers") >= 0, s.note);
      if (run.webgl && !run.reduced) {
        const writes = await page.waitForFunction(() => /writing rod \d+ of \d+/.test(document.querySelector(".animation .s3d").innerText), null, { timeout: 8000 }).then(() => true, () => false);
        check(where, "the woodpile is written rod by rod", writes, await stageText(page));
      }
      if (run.webgl && run.reduced) check(where, "reduced motion: the still picture is the developed woodpile", /developed/.test(await stageText(page)), await stageText(page));

      // ---- the four buttons
      const expect = { woodpile: /woodpile/i, lens: /lens/i, metamaterial: /lattice/i, scaffold: /scaffold|cells/i };
      const ids = Object.keys(expect);
      for (const i of [1, 2, 3, 0, 2]) {
        const id = ids[i], w = where + " " + id;
        await page.evaluate((i) => document.querySelectorAll(".pick")[i].click(), i);
        check(w, "the picture is made for this structure", await drawn(id));
        s = await state();
        check(w, "its button, and only it, is pressed", s.pressed === ids.map((x, k) => String(k === i)).join(), s.pressed);
        check(w, "note, numbers and picture name are about it", s.figure === id && expect[id].test(s.note) && expect[id].test(s.name) && Object.keys(s.numbers).length >= 2 && s.fine.length > 40, s);
        check(w, "the lab link shows for the woodpile only, the pull slider for the lattice only", s.link === (id === "woodpile") && s.pull === (id === "metamaterial"), [s.link, s.pull]);
        if (id !== "woodpile") check(w, "sizes that have no source are called chosen for the picture", /chosen for the picture/.test(s.fine), s.fine);
        if (run.webgl) {
          const scale = await page.evaluate(() => (document.querySelector(".animation .s3d-bar") || {}).innerText || "");
          check(w, "the picture carries a scale bar", /\d+\s*(nm|µm|mm)/.test(scale), scale);
        }
      }
      // ---- the pull slider of the lattice (the last button pressed)
      const w = where + " lattice";
      await keyboard(page, w, "pull", "pull-val");
      const size = async (p) => { await slide(page, "pull", p); const t = await state(); return { p, width: num(t.numbers.Width), height: num(t.numbers.Height), note: t.note, shown: num(await text(page, "pull-val")) }; };
      const rest = await size(0), out = [await size(-6), await size(-3), rest, await size(3), await size(6)];
      check(w, "at rest the note says so", /at rest/.test(rest.note), rest.note);
      for (const m of out) {
        check(w + " " + m.p + " %", "the slider shows its number and the width follows it: rest width x (1 + pull)", near(m.shown, m.p, 1e-9) && near(m.width, rest.width * (1 + m.p / 100), 0.0051), m);
        if (m.p === 0) continue;
        const wide = (m.width / rest.width - 1) * 100, tall = (m.height / rest.height - 1) * 100;
        check(w + " " + m.p + " %", "auxetic: wider means taller, narrower means shorter", tall * m.p > 0, m);
        const said = (m.note.match(/[\d.]+(?= %)/g) || []).map(Number);
        check(w + " " + m.p + " %", "the percentages of the note are those of the two sizes shown", said.length === 2 && near(said[0], Math.abs(wide), 0.11) && near(said[1], Math.abs(tall), 0.11), [m.note, wide, tall]);
      }
      check(w, "the height grows all the way with the pull", out.every((m, i) => i === 0 || m.height > out[i - 1].height), out.map((m) => m.height));
      if (run.webgl) {
        await named(page, w, "pulled 6.0 % wider");
        const said = await page.waitForFunction(() => /wider and taller/.test(document.querySelector(".animation .s3d").innerText), null, { timeout: 8000 }).then(() => true, () => false);
        check(w, "the status line of the picture says what the pull does", said, await stageText(page));
      }
    },
  },

  /* ---- 15: stitching (hand-made scene: the simulator has a perfect stage) ---- */
  "15-stitching": {
    result: "r-result",
    async controls(page, where, run) {
      await keyboard(page, where, "err", "err-val");
      await keyboard(page, where, "ov", "ov-val");
      for (const tilt of [false, true]) {
        await tick(page, "tilt", tilt);
        for (const [err, ov] of [[1.5, 1], [0, 0], [0, 3], [3, 0], [1, 2], [2, 2], [2.5, 0.5], [0.5, 6]]) {
          await slide(page, "err", err); await slide(page, "ov", ov);
          const w = where + " error " + err + ", overlap " + ov + (tilt ? ", tilted" : "");
          const gap = Math.max(0, err - ov);                 // the rule of the text: a gap stays when the error is larger than the overlap
          check(w, "the sliders show their numbers", near(num(await text(page, "err-val")), err, 1e-9) && near(num(await text(page, "ov-val")), ov, 1e-9));
          check(w, "the readout repeats error and overlap", near(num(await text(page, "r-miss")), err, 1e-9) && near(num(await text(page, "r-ov")), ov, 1e-9));
          const shown = await text(page, "r-gap");
          check(w, "gap shown = error - overlap, or none", gap > 0 ? near(num(shown), gap, 0.051) : /none/.test(shown), shown);
          check(w, "gap in the data of the result", near(parseFloat(await data(page, "r-result", "gap")), gap, 1e-3));
          const open = +(await data(page, "r-result", "open"));
          check(w, "borders with a gap: at least one exactly when there is a gap, never all four", gap > 0 ? open >= 1 && open < 4 : open === 0, open);
          check(w, "\"n of 4\" shown agrees", num(await text(page, "r-open")) === open && /of 4/.test(await text(page, "r-open")));
          const result = await text(page, "r-result");
          check(w, "the sentence says gap, no gap or no error", err === 0 ? /No stage error/.test(result) : gap > 0 ? /a gap of/.test(result) : /no gap/.test(result), result);
          check(w, "the sentence names the borders as they are", err === 0 || (tilt ? /tilted borders/.test(result) : /straight borders/.test(result)), result);
          if (run.webgl) await named(page, w, (tilt ? "tilted" : "straight") + " borders. Stage error " + err.toFixed(1) + " µm, overlap " + ov.toFixed(1) + " µm");
        }
      }
      await page.focus("#tilt"); await page.keyboard.press("Space");
      check(where, "the tilt box is switched with the space bar", !(await page.evaluate(() => document.getElementById("tilt").checked)));
      // ---- the two views
      await slide(page, "err", 2); await slide(page, "ov", 0.5);
      const pressed = () => page.evaluate(() => ["view-whole", "view-close"].map((id) => document.getElementById(id).getAttribute("aria-pressed")).join());
      const bar = () => page.evaluate(() => (document.querySelector(".animation .s3d-bar") || {}).innerText || "");
      const metres = (t) => num(t) * (/nm/.test(t) ? 1e-3 : /mm/.test(t) ? 1e3 : 1);
      check(where, "starts with the whole pattern", (await pressed()) === "true,false");
      const wide = await bar();
      await page.click("#view-close");
      check(where, "the close-up button is pressed", (await pressed()) === "false,true");
      if (run.webgl) {
        // the view glides there: wait until the bar has stopped changing
        let close = await bar(), same = 0;
        for (let i = 0; i < 60 && same < 5; i++) { await page.waitForTimeout(250); const next = await bar(); same = next === close && next !== wide ? same + 1 : 0; close = next; }
        const closer = same >= 5;
        check(where, "the close-up is closer: its scale bar is shorter, a few micrometres", closer && metres(close) < metres(wide) && metres(close) <= 5, [wide, close]);
        check(where, "the close-up holds the finished pattern", /done: gap of 1\.5 µm/.test(await stageText(page)) && (await page.evaluate(() => document.querySelector(".animation [data-play]").dataset.state)) === "paused", await stageText(page));
      }
      await page.click("#view-whole");
      check(where, "back to the whole pattern", (await pressed()) === "true,false");
      if (run.webgl) {
        const back = await page.waitForFunction((before) => document.querySelector(".animation .s3d-bar").innerText === before, wide, { timeout: 8000 }).then(() => true, () => false);
        check(where, "the scale bar is the one of the whole pattern again", back, [wide, await bar()]);
        if (!run.reduced) await page.click(".animation [data-play]");          // the close-up paused it
      }
    },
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

(async () => {
  const browser = await chromium.launch();
  const names = Object.keys(MODULES).filter((m) => !only.length || only.some((o) => m.indexOf(o) >= 0));
  for (const mod of names) {
    const before = failed, t0 = Date.now(), spec = MODULES[mod];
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
      const start = await page.evaluate((resultId) => ({
        numbers: Array.from(document.querySelectorAll(".readout b")).map((b) => b.textContent),
        result: document.getElementById(resultId).textContent,
        template: ["h1", ".lead", ".animation", ".keypoints"].map((s) => !!document.querySelector("main " + s)).join(),
        order: (function () { const at = (s) => Array.from(document.querySelectorAll("main *")).indexOf(document.querySelector("main " + s)); return at("h1") < at(".lead") && at(".lead") < at(".animation") && at(".animation") < at(".keypoints"); })(),
        stages: document.querySelectorAll(".animation .s3d").length,
        canvases: Array.from(document.querySelectorAll(".animation canvas")).map((c) => ({ role: c.getAttribute("role"), name: c.getAttribute("aria-label") || "", touch: getComputedStyle(c).touchAction })),
        play: Array.from(document.querySelectorAll(".animation [data-play]")).map((b) => b.dataset.state),
        stageDark: getComputedStyle(document.querySelector(".animation")).colorScheme,
        labels: Array.from(document.querySelectorAll(".animation .controls label")).filter((l) => l.querySelector("input[type=range]")).map((l) => !!l.querySelector("span")),
        last: (function () { const s = Array.from(document.querySelectorAll("script[src]")).map((x) => x.getAttribute("src")); return s[0]; })(),
      }), spec.result);
      check(where, "the numbers are filled in at the start", start.numbers.length > 0 && start.numbers.every((n) => /\d/.test(n)) && start.result.length > 20, [start.numbers, start.result]);
      check(where, "the parts of the template are there, in their order", start.template === "true,true,true,true" && start.order);
      check(where, "every canvas is an image with a name", start.canvases.length >= 1 && start.canvases.every((c) => c.role === "img" && c.name.length > 40), start.canvases);
      check(where, "every slider has its number in a <span> inside its <label>", start.labels.length > 0 && start.labels.every(Boolean));
      check(where, "the stage is dark in both themes", /dark/.test(start.stageDark), start.stageDark);
      check(where, "one 3D stage on the page, not more", start.stages === (run.webgl ? 1 : 0), start.stages);
      if (run.webgl) check(where, "a vertical swipe over a picture scrolls the page (touch-action: pan-y)", start.canvases.every((c) => /pan-y/.test(c.touch)), start.canvases.map((c) => c.touch));
      if (run.reduced || !run.webgl) check(where, (run.reduced ? "reduced motion" : "no WebGL") + ": nothing plays by itself", start.play.every((s) => s === "paused"), start.play);
      else check(where, "it plays by itself", start.play.length === 1 && start.play[0] === "playing", start.play);
      if (!run.webgl) {
        const notice = await page.evaluate(() => document.querySelector(".animation").innerText + " " + document.querySelector(".animation canvas").getAttribute("aria-label"));
        check(where, "without WebGL the picture says so, and the numbers and words are still there", /WebGL/.test(notice) && start.numbers.length > 0, notice.slice(0, 160));
        if (spec.player) {
          const report = await page.evaluate(() => (document.querySelector(".animation .pl-view") || document.body).innerText);
          check(where, "without WebGL the player gives its report in words", /WebGL/.test(report) && /threshold|job/i.test(report), report.slice(0, 160));
        }
      }

      // ---- the controls
      await spec.controls(page, where, run);

      // ---- the play button (with WebGL)
      if (run.webgl) {
        await page.waitForTimeout(500);                      // a picture that was just made settles first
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
        const file = path.join(os.tmpdir(), "modules-c-" + mod + ".jpg");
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
