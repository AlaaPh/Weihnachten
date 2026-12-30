// The 3D animations of the course modules in folders 12, 13, 14 and 15 (modules 13 to 16 since
// Safety moved to module 7; the numbers below are folder numbers): every page from disk, wide and narrow,
// light and dark, with reduced motion and with WebGL taken away.
// Also one question about module 10 (the rest of it: test-modules-b.js): lines apart at the glass, joined above it
// (the readout must say what the model gives; since the memory "fade" the net doses of the seven lines add up).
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
    if (q.gwl !== undefined) script = PrintLab.readLink("#" + hash).script;   // the player's own kind of link: the text, URL-encoded
    const out = { href: a.getAttribute("href"), script, objective: q.objective, resist: q.resist, ok: false, errors: [], paths: 0 };
    if (script == null) return out;
    const run = GWL.run(script);
    out.ok = run.ok !== false;
    out.errors = (run.problems || []).filter((p) => p.level === "error").map((p) => p.message);
    out.paths = run.events.filter((e) => e.type === "path").length;
    out.knownMachine = !!PrintSim.objectives[q.objective] && !!PrintSim.resists[q.resist];
    out.lab = /^\.\.\/\.\.\/lab\/index\.html#(script|gwl)=/.test(out.href);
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
      // the words in the picture: one word for one thing (anchored), a dark plate under them, and the two over the cubes clear of the dashed frame
      if (run.webgl) {
        const tags = await page.evaluate(() => Array.from(document.querySelectorAll(".animation .s3d-label")).filter((n) => n.textContent && n.offsetParent).map((n) => { const r = n.getBoundingClientRect(), s = document.querySelector(".animation .s3d").getBoundingClientRect(); return { text: n.textContent, plate: getComputedStyle(n).backgroundColor, inside: r.left >= s.left - 1 && r.right <= s.right + 1 && r.top >= s.top - 1 }; }));
        check(where, "the labels say \"on a grid\" and \"anchored\", stand on a dark plate and inside the picture", tags.some((t) => /^on a grid: 4\.40 µm on every side$/.test(t.text)) && tags.some((t) => /^anchored: top 0\.60 µm too low$/.test(t.text)) && tags.every((t) => /rgba\(8, 11, 24, 0?\.8/.test(t.plate) && t.inside), tags);
      }
      const said12 = await page.evaluate(() => document.querySelector("main").textContent.replace(/\s+/g, " "));
      check(where, "one word for the cube on the glass, and the key points name the group's own two numbers", !/attached/.test(said12) && /The group in Kaiserslautern took 20 % and 32 % \(Hering, p\. 94 and 88\)/.test(said12));
      // what is computed and what is chosen: the width of the anchored top is marked as chosen, beside the number and in the fine print
      const marks = await page.evaluate(() => ({ note: (document.getElementById("r-top-note") || {}).textContent || "", holdsTop: !!(document.getElementById("r-top-note") || document.body).parentNode.querySelector("#r-top"), fine: document.querySelector(".animation .fineprint").textContent }));
      check(where, "the top width of the anchored cube is marked as chosen for the picture, at the number and in the fine print", /chosen for the picture/.test(marks.note) && marks.holdsTop && /top of the anchored cube shrinks fully sideways[^.]*chosen for the picture/.test(marks.fine) && !/Height, base and top[^.]*follow from the shrinkage alone/.test(marks.fine), marks);
      // Play while the dry cubes rest (under reduced motion the picture starts there): the drying starts at once
      if (run.webgl) {
        const moved = await page.evaluate(async () => {
          const b = document.querySelector(".animation [data-play]"), words = () => document.querySelector(".animation .s3d").innerText;
          if (b.dataset.state === "playing") b.click();
          document.getElementById("shrink").dispatchEvent(new Event("input", { bubbles: true }));      // shows the dry state
          await new Promise((r) => setTimeout(r, 300));
          const before = words(); b.click();
          let after = before;
          for (let i = 0; i < 15 && !/drying: shrunk by/.test(after); i++) { await new Promise((r) => setTimeout(r, 100)); after = words(); }
          const state = b.dataset.state;
          return { before, after, state };
        });
        check(where, "Play pressed while the dry cubes rest starts the drying within 1.5 s", /dry: shrunk by 12 %/.test(moved.before) && /drying: shrunk by/.test(moved.after) && moved.state === "playing", moved);
        if (run.reduced) await page.click(".animation [data-play]");            // back to the paused start of this layout
      }
      // shrinkage is calibrated at a fixed resist, dose and geometry, not measured once; the percentages are sourced or marked as chosen
      const words12 = await page.evaluate(() => document.querySelector("main").textContent.replace(/\s+/g, " "));
      check(where, "the text does not promise that one measurement corrects the design, and says what calibration is held fixed", !/measure it once|repeats well|predictable, so it can be designed away/.test(words12) &&
        /fixed resist, dose and geometry/.test(words12) && /calibrate on shapes like the real part/.test(words12) && /sideways and along the axis separately/.test(words12), words12.slice(0, 400));
      check(where, "no unsourced range of percentages; the slider's limits and start value are called chosen for the picture", !/typically 5 to\s*10|5–10 %|about 20 percent/.test(words12) &&
        /from 0 to 20\s*%; these limits and its start value of 12\s*% are chosen for the picture/.test(words12) && /Frenzel et al\. 2021/.test(words12), words12.match(/shrinkage\. How much[^]*?picture\./));
      // review of the Astra 6 fixes, finding 2: no direction of the dose effect (no source gives one), no "soft" ink
      check(where, "the text says that shrinkage changes with the dose but not which way, and does not call the ink soft", /Shrinkage changes with the dose/.test(words12) &&
        !/lower the dose, the more|shrinks less|raising the dose|more for weakly exposed|soft liquid-crystal|soft ink/i.test(words12), words12.match(/[^.]*(dose)[^.]*\./g));
      // review of the Astra 6 fixes, finding 3: every paper module 12 cites stands in the home page's source list
      const home = require("fs").readFileSync(path.join(__dirname, "..", "..", "index.html"), "utf8");
      const list = (home.match(/<ol>[^]*?<\/ol>/) || [""])[0];
      for (const [name, doi] of [["Frenzel et al. 2021", "10.1038/s43246-020-00107-w"], ["Gräfe et al. 2018", "10.1038/s41467-018-05234-0"], ["Hsu et al. 2022", "10.1002/admt.202200801"], ["Qu et al. 2017", "10.1038/srep40643"]])
        check(where, name + " is cited and listed under \"Where the numbers come from\"", words12.replace(/&auml;/g, "ä").includes(name) && list.includes("doi.org/" + doi), name);
      check(where, "the source list holds no project history (dates, \"on 18 December\")", !/on \d+ December 2026/.test(list), list.match(/on \d+ December 2026[^<]*/));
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
        [190, 97, 780, 1.4],                // below lambda / (2 sqrt2 NA), below the threshold: their light would hold them up (astra-6, finding 8), their net doses do not
        [140, 97, 780, 1.4],                // closer, below the threshold: held up only by each other's net dose, no margin
        [200, 100, 780, 1.4], [150, 100, 780, 1.4], // exactly at the threshold power: each line alone just reaches the threshold (review of the fixes, finding 7)
        [100, 110, 780, 1.4], [190, 145, 780, 1.4], // closer than one line is wide: merged
        [170, 104, 780, 1.4], [180, 104, 780, 1.4], // narrow lines: merged by their net doses added though their edges are apart; apart though their light adds past 1
      ];
      for (const [pitch, power, wl, na] of cases) {
        await slide(page, "pitch", pitch); await slide(page, "power", power); await slide(page, "wavelength", wl); await slide(page, "na", na);
        const w = where + " " + pitch + " nm, " + power + " %, " + wl + " nm, NA " + na;
        check(w, "the sliders show their numbers", num(await text(page, "pitch-val")) === pitch && near(num(await text(page, "power-val")), power / 100, 1e-9) &&
          num(await text(page, "wl-val")) === wl && near(num(await text(page, "na-val")), na, 1e-9));
        const link = await labJob(page);
        check(w, "the lab link decodes to a script GWL.run accepts, for the lab's machine", link.ok && !link.errors.length && link.paths === 2 && link.knownMachine && link.lab, link);
        // what the simulator says, computed apart from the page's own route: the script of the link on the lab's machine gives
        // the dose ratio and the times; the machine of the sliders is PrintSim.model with the lab's objective at the sliders' NA
        // and wavelength. Its resist keeps the net dose of each line and lets it fade between exposures (memory "fade", the
        // default, MODEL.md 5.3): at a spot the second line adds its net dose to what is left of the first one,
        // memoryAfter(n1, apart) + n2, and the field reports the peak. So the net dose across the lines at the glass is
        // max(n1, memoryAfter(n1, apart) + n2), with n = optics.lineNetAt of each line; computed here on a fine grid.
        const sim = await page.evaluate(([pitch, wl, na]) => {
          const a = document.getElementById("lab-link"), q = {};
          a.getAttribute("href").split("#")[1].split("&").forEach((part) => { const i = part.indexOf("="); q[part.slice(0, i)] = part.slice(i + 1); });
          const b64 = q.script.replace(/-/g, "+").replace(/_/g, "/"), bin = atob(b64 + "===".slice((b64.length + 3) % 4));
          const script = new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
          const job = PrintSim.plan(GWL.run(script).events, { objective: q.objective, resist: q.resist });
          const g = job.segments, ratio = g[0].ratio, lab = PrintSim.model({ objective: q.objective, resist: q.resist });
          const model = PrintSim.model({ objective: Object.assign({}, PrintSim.objectives[q.objective], { na: na }), resist: q.resist, wavelength: wl / 1000 });
          const op = model.optics, qq = model.lineQ(g[0].speed, 0), size = op.lineSize(ratio, qq), apart = g[1].t0 - g[0].t0;
          let lo = 0, hi = 1;                // the spacing at which the summed doses halfway reach 1: bisection on lineDoseAt
          if (2 * op.lineDoseAt(ratio, 0, 0) < 1) hi = 0; else for (let i = 0; i < 50; i++) { const mid = (lo + hi) / 2; if (2 * op.lineDoseAt(ratio, mid / 2, 0) >= 1) lo = mid; else hi = mid; }
          // the net dose at the glass across two lines s µm apart, y measured from halfway between them
          const netAt = (s, y) => { const n1 = op.lineNetAt(ratio, qq, y + s / 2, 0); return Math.max(n1, model.memoryAfter(n1, apart) + op.lineNetAt(ratio, qq, y - s / 2, 0)); };
          const s = Math.abs(g[1].a[1] - g[0].a[1]), y0 = -s / 2 - 0.7, y1 = s / 2 + 0.7, pieces = [];
          let start = null;
          for (let i = 0; i <= 2 * (y1 - y0) * 1000; i++) {   // 0.5 nm steps; stretches narrower than 1 nm are not counted (the page's rule)
            const y = y0 + i / 2000, v = netAt(s, y);
            if (v >= 1 && start === null) start = y;
            if ((v < 1 || i === 2 * (y1 - y0) * 1000) && start !== null) { if (y - start >= 0.001) pieces.push([start * 1000, y * 1000]); start = null; }
          }
          let low = Infinity;
          for (let i = 0; i <= 200; i++) low = Math.min(low, netAt(s, -s / 2 + s * i / 200));
          // two lines merge below this spacing: what hardens at the glass is one piece (bisection over the spacing; 0.4 nm samples)
          const joined = (sp) => { let n = 0, was = false; for (let i = -1500; i <= 1500; i++) { const y = (sp / 2 + 0.6) * i / 1500, on = netAt(sp, y) >= 1; if (on && !was) n++; was = on; } return n === 1; };
          let merge = 0;
          if (joined(1e-6)) { let a0 = 0, a1 = 0.005; while (joined(a1) && a1 < 3) { a0 = a1; a1 += 0.005; } for (let i = 0; i < 40; i++) { const m = (a0 + a1) / 2; if (joined(m)) a0 = m; else a1 = m; } merge = (a0 + a1) / 2 * 1000; }
          return { ratio, q: qq, memory: model.memory, memoryTime: model.memoryTime, kept: model.memoryAfter(1, apart), threshold: lab.window(g[0].speed, 0).threshold, percent: g[0].power, n: op.n, halfAngle: op.halfAngle,
            spacing: s * 1000, length: Math.abs(g[0].b[0] - g[0].a[0]), z: g[0].a[2],
            width: size ? size.width * 1000 : null, height: size ? size.height * 1000 : null,
            mid: 2 * op.lineDoseAt(ratio, pitch / 2000, 0), net: netAt(s, 0), pieces, low, centres: [netAt(s, -s / 2), netAt(s, s / 2)], merge, sumMerge: hi * 1000,
            apart,
            labMachine: Math.round(PrintSim.machine.wavelength * 1000) === wl && PrintSim.objectives[q.objective].na === na };
        }, [pitch, wl, na]);
        check(w, "the job: two lines at the spacing of the slider, on the glass", near(sim.spacing, pitch, 1.01) && sim.z === 0 && sim.length > 1, sim);
        check(w, "the power of the script is the slider's factor times the threshold power of PrintSim", near(sim.percent / sim.threshold, power / 100, 2e-4) && near(sim.ratio, power * power / 1e4, 2e-3), [sim.percent, sim.threshold, sim.ratio]);
        check(w, "the resist's net dose fades between the lines (memory fade, the default): the first line keeps e^(-apart / memory time), most of it, when the second comes",
          sim.memory === "fade" && near(sim.kept, Math.exp(-sim.apart / sim.memoryTime), 1e-12) && sim.apart > 1e-3 && sim.apart < 0.01 && sim.kept > 0.9, [sim.memory, sim.apart, sim.memoryTime, sim.kept]);
        // the formulas of the text, computed here
        check(w, "focus width shown = wavelength / (2 NA)", num(await text(page, "r-spot")) === Math.round(wl / (2 * na)), await text(page, "r-spot"));
        check(w, "its square shown = wavelength / (2 sqrt(2) NA)", num(await text(page, "r-two")) === Math.round(wl / (2 * Math.SQRT2 * na)), await text(page, "r-two"));
        check(w, "half angle shown = asin(NA / n)", near(num(await text(page, "r-angle")), Math.asin(na / sim.n) * 180 / Math.PI, 0.51) && near(sim.halfAngle, Math.asin(na / sim.n) * 180 / Math.PI, 1e-6), await text(page, "r-angle"));
        // the numbers of the simulator
        const width = await text(page, "r-width");
        if (sim.width == null && power === 100) check(w, "at the threshold power one line just reaches the threshold: not called too weak", /just at the threshold/.test(width) && !/too little/.test(width) && sim.ratio > 1 - 1e-6, [width, sim.ratio]);
        else if (sim.width == null) check(w, "below the threshold power a line alone does not harden", /too little/.test(width) && power < 100, width);
        else {
          check(w, "width and height of one line = the net-dose contour of PrintSim, optics.lineSize(ratio, q)", near(num(width), sim.width, 1.01) && near(num(width.split(",")[1]), sim.height, 1.01), [width, sim.width, sim.height]);
          // the lines are written at the height of the job; only the part above the glass exists (astra-6, finding 10)
          const above = Math.min(sim.height, Math.max(0, sim.z * 1000 + sim.height / 2));
          check(w, "the height is called the height in free resist, and the part above the glass = job height + half of it", /tall in free resist/.test(width) && near(num((width.match(/,\s*(\d+) nm of it above the glass/) || [])[1]), above, 1.01), [width, above]);
        }
        check(w, "the light between the lines = the two line doses of PrintSim added", near(num(await text(page, "r-mid")), sim.mid, 0.0051 + sim.mid * 0.002), [await text(page, "r-mid"), sim.mid]);
        const res = await page.evaluate(() => Object.assign({ text: document.getElementById("r-result").textContent }, document.getElementById("r-result").dataset));
        check(w, "the net dose between the lines (from the page's field) = both lines' net doses, the first faded: memoryAfter(n, apart) + n", near(num(await text(page, "r-net")), sim.net, 0.0051 + 0.02 * sim.net) && near(+res.net, sim.net, 0.005 + 0.02 * sim.net), [await text(page, "r-net"), res.net, sim.net]);
        // merged or apart: where the net dose of both lines (the first faded) reaches 1 on the cut at the glass
        const merge = await text(page, "r-merge");
        const pieces = sim.pieces.length, clear = Math.abs(sim.low - 1) > 0.02 && sim.centres.every((v) => Math.abs(v - 1) > 0.02);
        // (not model.mergeSpacing: it tests only the point halfway, while the weakest point lies a little towards the faded first line)
        check(w, "the merge spacing shown = the largest spacing at which what hardens at the glass is one piece", sim.merge === 0 ? /never/.test(merge) : near(num(merge), sim.merge, 1.01), [merge, sim.merge]);
        check(w, "the merge spacing if the resist added up all the light = where the summed doses halfway reach 1", near(num(await text(page, "r-merge-sum")), sim.sumMerge, 1.01), [await text(page, "r-merge-sum"), sim.sumMerge]);
        if (clear) check(w, "merged, apart or nothing, as the net dose of both lines says", +res.pieces === pieces, [res.pieces, pieces, res.text]);
        const gap = pieces === 2 ? sim.pieces[1][0] - sim.pieces[0][1] : null;
        if (clear && pieces === 2) {
          const said = res.text.match(/each (\d+) nm wide, with (\d+) nm of liquid resist/);
          check(w, "the gap (field) and the width of each line = those of the net dose of both lines", near(+res.gap, gap, 3 + 0.02 * gap) && !!said && near(+said[1], sim.pieces[0][1] - sim.pieces[0][0], 3) && near(+said[2], gap, 3 + 0.02 * gap), [res.gap, gap, said && said.slice(1), sim.pieces]);
          if (sim.width != null) check(w, "apart: the verdict gives the net dose halfway of both lines, what is left of the first, the time between them, and the light only where it passes 1",
            res.text.indexOf("net doses of both lines add up to " + (await text(page, "r-net"))) >= 0 && res.text.indexOf(Math.round(sim.kept * 100) + "\u00a0% of its own") >= 0 &&
            res.text.indexOf((sim.apart * 1000).toFixed(1) + "\u00a0ms later") >= 0 && /although their light adds up to/.test(res.text) === (sim.mid >= 1), res.text);
        }
        if (clear && pieces === 1 && sim.width != null) check(w, "merged: the verdict says why, overlap or the net doses added halfway",
          pitch < sim.width ? /closer than one line is wide/.test(res.text) : /although each line alone is only \d+ nm wide, because halfway between them the net doses of both lines add up to/.test(res.text), res.text);
        if (clear && pieces >= 1) check(w, "held up only by each other's dose (no margin) exactly when no line hardens alone", /held up only by each other's dose/.test(res.text) === (sim.width == null) && /no margin/.test(res.text) === (sim.width == null), res.text);
        if (clear && pieces === 0) check(w, "nothing hardens, and the verdict gives the net dose of both lines halfway", /^Nothing hardens/.test(res.text) && res.text.indexOf("add up to only " + (await text(page, "r-net"))) >= 0, res.text);
        check(w, "no verdict says the resist forgets or that the lines do not add up", !/forget|do not add up|stays liquid/.test(res.text), res.text);
        if (power === 100) check(w, "at the threshold power the verdict does not say that a line alone would not harden", !/neither (line )?alone would harden|stays below the threshold/.test(res.text) && /only just reach(es)? the threshold/.test(res.text), res.text);
        // the magnified cut: named after the state, its caption and the verdict tell the same gap, drawn to a scale
        const cut = await page.evaluate(() => { const c = document.getElementById("cut"); return { name: c.getAttribute("aria-label") || "", role: c.getAttribute("role"), title: document.getElementById("cut-title").textContent, scale: +c.dataset.scale, h: c.clientHeight, w: c.clientWidth }; });
        const gapSaid = (cut.title.match(/gap (\d+) nm/) || [])[1];
        check(w, "the magnified cut is an image named after this state, to a scale, readable in size", cut.role === "img" && cut.name.indexOf(pitch + " nm apart") >= 0 && cut.scale > 0 && cut.h >= 170 && cut.h <= 301 && cut.w > 250, cut);
        check(w, "the cut's caption gives the gap of the verdict, or says merged / nothing hardens", +res.pieces === 2 ? near(+gapSaid, +res.gap, 1) : +res.pieces === 1 ? /merged/.test(cut.title) : /nothing hardens/.test(cut.title), [cut.title, res.gap, res.pieces]);
        check(w, "the cut's caption gives the net dose halfway of the readout", cut.title.indexOf("net dose halfway " + (await text(page, "r-net"))) >= 0, [cut.title, await text(page, "r-net")]);
        // the drawing itself (code review of 1.2, finding 8): the accent colour of hardened resist must be on the canvas where
        // the simulator says the resist hardened, and nowhere where it did not. Columns of pixels just above the glass, at both
        // line centres and halfway between them, placed with the canvas's own scale (px per nm).
        if (clear) {
          const aboveNm = sim.width == null ? (pieces ? 30 : 0) : Math.min(sim.height, Math.max(0, sim.z * 1000 + sim.height / 2));
          const px = await page.evaluate(([pitch, aboveNm]) => {
            const c = document.getElementById("cut"), sc = +c.dataset.scale, dpr = c.width / c.clientWidth, w = c.clientWidth, gy = c.clientHeight - 30;
            const acc = (Anim.color("--accent").match(/[\d.]+/g) || []).slice(0, 3).map(Number), g = c.getContext("2d");
            // 3 to 8 px above the glass: below the labels the page writes over the cut (their halo reaches down to 10 px)
            const share = (yNm) => {
              let n = 0, hit = 0;
              for (let zp = 3; zp <= 8; zp++) {
                const d = g.getImageData(Math.round((w / 2 + yNm * sc) * dpr), Math.round((gy - zp) * dpr), 1, 1).data;
                n++;
                if (d[3] > 150 && Math.abs(d[0] - acc[0]) < 30 && Math.abs(d[1] - acc[1]) < 30 && Math.abs(d[2] - acc[2]) < 30) hit++;
              }
              return hit / n;
            };
            return { left: share(-pitch / 2), right: share(pitch / 2), mid: share(0), accent: acc, scale: sc, abovePx: aboveNm * sc };
          }, [pitch, aboveNm]);
          const want = pieces === 0 ? px.left === 0 && px.right === 0 && px.mid === 0
            : px.abovePx < 12 || sim.width == null ? true                // too little of the line above the glass to sample
            : pieces === 1 ? px.left > 0.5 && px.right > 0.5 && px.mid > 0
            : px.left > 0.5 && px.right > 0.5 && (gap < 30 || px.mid === 0);
          check(w, "the magnified cut draws hardened resist (accent colour) exactly where the simulator says it hardened", want, [pieces, aboveNm, gap, px]);
        }
        check(w, "the note about the lab's machine appears only for another machine", ((await text(page, "lab-note")).length > 20) === !sim.labMachine, await text(page, "lab-note"));
        if (run.webgl) {
          await named(page, w, pitch + " nm apart, at " + (power / 100).toFixed(2) + " times the threshold power, with " + wl + " nm light and NA " + na.toFixed(2));
          if (!sim.labMachine) {
            const said = await page.waitForFunction(([wl, na]) => document.querySelector(".animation .pl-caption").textContent.indexOf("NA " + na.toFixed(2) + " at " + wl + " nm") >= 0, [wl, na], { timeout: 15000 }).then(() => true, () => false);
            check(w, "the player names the what-if machine in its caption", said, await page.evaluate(() => document.querySelector(".animation .pl-caption").textContent.slice(0, 300)));
          }
        }
      }
      // feature size against resolution, the point of the page: a line far narrower than the smallest distance of the light;
      // two such lines closer than that, whose light adds up past the threshold between them, still stay apart in the
      // simulator (light below the floor of the resist counts for nothing), and they merge where their net doses added reach 1
      await slide(page, "wavelength", 780); await slide(page, "na", 1.4); await slide(page, "power", 104);
      const limit = 780 / (2 * Math.SQRT2 * 1.4);
      await slide(page, "pitch", Math.floor(limit / 10) * 10 - 10);
      const narrow = num(await text(page, "r-width"));
      check(where, "just above the threshold one line is far narrower than wavelength / (2 sqrt(2) NA); two lines closer than that, whose light adds up past 1 halfway, stay apart in the simulator, and the verdict says why",
        narrow < limit / 2 && num(await text(page, "r-mid")) > 1 && num(await text(page, "r-merge-sum")) > Math.floor(limit / 10) * 10 - 10 && (await data(page, "r-result", "pieces")) === "2" &&
        /although their light adds up to [\d.]+: light below the floor of the resist counts for nothing/.test(await text(page, "r-result")),
        [narrow, limit, await text(page, "r-mid"), await text(page, "r-result")]);
      await slide(page, "pitch", Math.ceil(limit / 10) * 10 + 30);
      check(where, "and two lines a little further apart than that stay apart", (await data(page, "r-result", "pieces")) === "2", await text(page, "r-result"));
      const story = await page.evaluate(() => document.querySelector("main").textContent.replace(/\s+/g, " "));
      // the setting near the threshold that the text names: its numbers are the simulator's, and the page shows them
      const near1 = story.match(/at ([\d.]+) × the threshold it is (\d+) nm wide\. Now bring two such lines together: they merge when closer than (\d+) nm, when their edges are still (\d+) nm apart/);
      check(where, "the text names a line near the threshold, the spacing below which two of them merge and the distance of their edges then", !!near1, story.slice(2600, 3600));
      // the time between the two lines at a spot, and the simulator's merge spacing there, on the lab's machine
      const labGap = await page.evaluate(() => {           // from the script the lab link carries now (780 nm, NA 1.4)
        const q = {}; document.getElementById("lab-link").getAttribute("href").split("#")[1].split("&").forEach((part) => { const i = part.indexOf("="); q[part.slice(0, i)] = part.slice(i + 1); });
        const b64 = q.script.replace(/-/g, "+").replace(/_/g, "/"), bin = atob(b64 + "===".slice((b64.length + 3) % 4));
        const g = PrintSim.plan(GWL.run(new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)))).events, { objective: q.objective, resist: q.resist }).segments;
        return g[1].t0 - g[0].t0;
      });
      const mergeOn = (f) => page.evaluate(([f, gap]) => {
        const m = PrintSim.model({ objective: "63x", resist: "ip-dip" }), op = m.optics, pc = m.window(10000, 0).threshold * f, r = m.lineRatio(pc, 10000, 0), q = m.lineQ(10000, 0);
        const netAt = (sp, y) => { const n1 = op.lineNetAt(r, q, y + sp / 2, 0); return Math.max(n1, m.memoryAfter(n1, gap) + op.lineNetAt(r, q, y - sp / 2, 0)); };
        const joined = (sp) => { let n = 0, was = false; for (let i = -1500; i <= 1500; i++) { const on = netAt(sp, (sp / 2 + 0.6) * i / 1500) >= 1; if (on && !was) n++; was = on; } return n === 1; };
        let a0 = 0, a1 = 0.005; while (joined(a1)) { a0 = a1; a1 += 0.005; } for (let i = 0; i < 40; i++) { const h = (a0 + a1) / 2; if (joined(h)) a0 = h; else a1 = h; }
        return { wide: (m.lineSize(pc, 10000) || {}).width * 1000, merge: (a0 + a1) / 2 * 1000, sum: op.mergeSpacing(r) * 1000 }; }, [f, labGap]);
      if (near1) {
        const want = await mergeOn(+near1[1]);
        check(where, "the numbers of that setting are the simulator's", near(+near1[2], want.wide, 0.51) && near(+near1[3], want.merge, 0.6) && near(+near1[4], want.merge - want.wide, 1.01) && +near1[4] > 50, [near1.slice(1), want]);
        await slide(page, "power", Math.round(+near1[1] * 100));
        await slide(page, "pitch", Math.floor((want.merge - 3) / 10) * 10);
        const joined = await data(page, "r-result", "pieces");
        await slide(page, "pitch", Math.ceil((want.merge + 3) / 10) * 10);
        const apart = await data(page, "r-result", "pieces");
        check(where, "on the page those lines merge just below that spacing and stay apart just above it", joined === "1" && apart === "2", [joined, apart, want]);
      }
      // what the text says about 1.45 x is what the page shows
      const told = story.match(/Try ([\d.]+) × the threshold: each line is then (\d+) nm wide, lines (\d+) nm apart run together, in the simulator below (\d+) nm, and their added light alone would join them below (\d+) nm/);
      check(where, "the text names a setting to try, says the smallest distance of the added light holds only near the threshold, and the key point says so too", !!told &&
        /would be reached only near the threshold; with more power the lines would merge sooner/.test(story) && /reached only near the threshold and with little process margin/.test(await page.evaluate(() => document.querySelector(".keypoints").textContent)), story.slice(-1600, -700));
      // lambda / (2 sqrt2 NA) is a reference for a resist adding up the light, not a universal limit; STED is one way below it (astra-6, finding 8)
      check(where, "the smallest distance is that of a resist adding up the light, slightly closer is possible in a marginal window, STED is one way", /If the resist adds up the light of both exposures/.test(story) && /Two lines then stay separate down to/.test(story) &&
        /not a hard limit/.test(story) && /neither line would harden alone/.test(story) && /One way to go clearly below it is borrowed from STED/.test(story) && !/Going below that takes a trick/.test(story) && !/In this threshold model two lines stay separate/.test(story), story.slice(1200, 2600));
      // the memory of the simulator's resist (the owner's decision of 2026-12-18: memory "fade", a memory time chosen inside the
      // measured several hundred milliseconds), with its own numbers; what the model leaves out; that a real resist must be tested
      const told2 = await page.evaluate(() => {
        const m = PrintSim.model({ objective: "63x", resist: "ip-dip" }), t = (id) => document.getElementById(id).textContent;
        return { mem: t("t-mem"), kmem: t("k-mem"), fmem: t("f-mem"), apart: t("t-apart"), kept: t("t-kept"), second: t("t-second"), memoryTime: m.memoryTime, memory: m.memory, afterSecond: m.memoryAfter(1, 1) };
      });
      const keyText = await page.evaluate(() => document.querySelector(".keypoints").textContent.replace(/\s+/g, " "));
      check(where, "the text says that the simulator's resist adds up the two lines, with its memory time (a chosen teaching value inside the measured range), the time between the lines and what is left, and what the model leaves out",
        told2.memory === "fade" && near(num(told2.mem), told2.memoryTime * 1000, 0.51) && told2.kmem === told2.mem && told2.fmem === told2.mem &&
        /a teaching value chosen inside that measured range, not measured itself/.test(story) && /so in the simulator the two lines add up/.test(story) &&
        near(num(told2.second), told2.afterSecond * 100, 0.51) && /After a second only [\d.]+ % would be left/.test(story) &&
        /Left out of the model: the measured effect rises to its maximum within a few milliseconds/.test(story) && /spreads over micrometres/.test(story) &&
        /test print of line pairs/.test(story) && /chosen inside the measured several hundred milliseconds/.test(keyText) &&
        !/forgets|cannot show resolution|microseconds/.test(story), told2);
      const timing = await page.evaluate(() => ({ apart: document.getElementById("r-result").textContent, shown: document.getElementById("t-apart").textContent, kept: document.getElementById("t-kept").textContent }));
      check(where, "the time between the lines and the share kept in the text are those of the verdict (two lines 230 nm apart at 1.04 × the threshold)", timing.apart.indexOf(timing.shown + " later") >= 0 && timing.apart.indexOf(timing.kept + " of its own") >= 0, timing);
      const axial = await page.evaluate(() => { const f = PrintSim.model({ objective: "63x", resist: "ip-dip" }).optics.fwhm.squared; return { shown: document.getElementById("t-axial").textContent, want: (f.axial / f.lateral).toFixed(1) }; });
      check(where, "the axial factor of the squared focus is the simulator's (about 2.7, not 2.5)", axial.shown === axial.want && /about 2\.7 times more along the optical axis/.test(story), axial);
      const order = await page.evaluate(() => { const r = document.getElementById("readout").innerHTML; return [r.indexOf('id="r-merge-sum"'), r.indexOf('id="r-merge"')]; });
      check(where, "the readout names the merge spacing of the added light first, as the reference for resolution (physics review 1.2, finding 1)", order[0] > 0 && order[0] < order[1] && /the reference for resolution/.test(await text(page, "readout")), order);
      check(where, "the fine print says that the lower half of each line lies in the glass, the focus is computed, not scaled with wavelength / NA, and the memory time is chosen",
        /lower half of each line lies in the glass/.test(await text(page, "fineprint")) && !/scales the focus/.test(await text(page, "fineprint")) && /memory time chosen for the model, not measured/.test(await text(page, "fineprint")));
      if (told) {
        const want = await mergeOn(+told[1]);
        await slide(page, "power", Math.round(+told[1] * 100)); await slide(page, "pitch", +told[3]);
        const joined = (await data(page, "r-result", "pieces")) === "1", wideHere = num(await text(page, "r-width")), sumHere = num(await text(page, "r-merge-sum")), mergeHere = num(await text(page, "r-merge"));
        await slide(page, "pitch", +told[3] + 20);
        const apart = await page.evaluate(() => [document.getElementById("r-result").dataset.pieces, document.getElementById("r-mid").textContent]);
        check(where, "at the setting the text names the two lines have merged although they are further apart than one line is wide, the numbers of the text are the page's, and 20 nm further apart they stay apart although their light adds past 1",
          joined && near(+told[2], want.wide, 0.51) && near(wideHere, want.wide, 1.01) && near(+told[4], want.merge, 0.6) && near(mergeHere, want.merge, 1.01) && near(+told[5], want.sum, 0.51) && near(sumHere, want.sum, 1.01) &&
          +told[3] > +told[2] + 20 && +told[3] < +told[4] && +told[3] + 20 > +told[4] && apart[0] === "2" && num(apart[1]) > 1,
          [told.slice(1), want, joined, wideHere, mergeHere, sumHere, apart]);
        await slide(page, "power", 104); await slide(page, "pitch", Math.ceil(limit / 10) * 10 + 30);
      }
      if (run.webgl) {
        // the player is in step: its job is the one of the sliders
        await named(page, where, (Math.ceil(limit / 10) * 10 + 30) + " nm apart");
        const chips = await page.evaluate(() => Array.from(document.querySelectorAll(".animation .pl-chips button")).map((b) => b.textContent.trim() + ":" + b.getAttribute("aria-pressed")));
        check(where, "after a slider moved the player shows the dose", chips.some((c) => /^Dose:true/.test(c)), chips);
      }
    },
  },

  /* ---- 14: four structures, each a print job in the player: the woodpile of the page, and three of the lab's list DLWGroup ---- */
  "14-structures": {
    result: "note", player: true,
    async controls(page, where, run) {
      const loaded = () => page.evaluate(async () => { await window.DLWModule.running; return document.getElementById("stage").dataset.figure || ""; });
      const state = () => page.evaluate(() => ({
        pressed: Array.from(document.querySelectorAll(".pick")).map((b) => b.getAttribute("aria-pressed")).join(), shown: Array.from(document.querySelectorAll(".pick")).every((b) => b.offsetParent !== null),
        figure: document.getElementById("about").dataset.figure, title: document.getElementById("name").textContent, note: document.getElementById("note").textContent, fine: document.getElementById("fineprint").textContent,
        paper: { text: document.getElementById("paper").textContent, href: (document.querySelector("#paper a") || {}).href || "" }, link: document.getElementById("lab-link").getAttribute("href"),
        rows: Array.from(document.querySelectorAll("#sizes b")).map((b) => [b.previousElementSibling.firstChild.textContent, b.textContent, b.previousElementSibling.querySelector("i").textContent]),
        script: window.DLWModule.player && window.DLWModule.player.script, mode: window.DLWModule.player && window.DLWModule.player.mode,
      }));
      // ---- the woodpile is there at the start: the crystal of 2004, checked against the paper's numbers, not the page's
      check(where, "the first job is loaded", (await loaded()) === "woodpile");
      let s = await state();
      check(where, "four buttons, the woodpile first", s.shown && s.pressed === "true,false,false,false" && s.figure === "woodpile", s);
      const link = await labJob(page);
      check(where, "the lab link decodes to a script GWL.run accepts, the one in the picture", link.ok && !link.errors.length && link.paths > 0 && link.knownMachine && link.lab && link.script === s.script, link.href);
      const sim = await page.evaluate((script) => {
        const job = PrintSim.plan(GWL.run(script).events, { objective: "63x", resist: "ip-dip" });
        const g = job.segments, zs = Array.from(new Set(g.map((x) => x.a[2].toFixed(4)))).map(Number).sort((a, b) => a - b);
        const f = PrintSim.field(job, { box: job.fieldBox, maxCells: 400000, maxSide: 400 });
        f.addUntil(Infinity, 1e9);
        const along = (x) => Math.abs(x.b[0] - x.a[0]) > Math.abs(x.b[1] - x.a[1]) ? "x" : "y";
        const layer = (z) => g.filter((x) => Math.abs(x.a[2] - z) < 1e-6);
        return { rods: g.length, layers: zs.length, width: g[0].width * 1000, height: g[0].height * 1000, dz: zs[1] - zs[0], turned: zs.every((z, i) => layer(z).every((x) => along(x) === (i % 2 ? "y" : "x"))),
          shifted: Math.abs(Math.abs(layer(zs[2])[0].a[1] - layer(zs[0])[0].a[1]) - 0.5) < 1e-6,
          pitch: Math.abs(layer(zs[0])[1].a[1] - layer(zs[0])[0].a[1]), warnings: job.findings.filter((x) => x.level !== "note").map((x) => x.message), stats: PrintSim.develop(f).stats };
      }, link.script);
      check(where, "the note says what the job is", s.note.indexOf(sim.rods + " rods in " + sim.layers + " layers") >= 0, s.note);
      check(where, "rod width and height in the fine print = PrintSim's line", near(num((s.fine.match(/One rod is (\d+) nm wide/) || [])[1]), sim.width, 0.51) && near(num((s.fine.match(/(\d+) nm tall/) || [])[1]), sim.height, 0.51), [s.fine, sim.width, sim.height]);
      check(where, "the job is the crystal of Deubel et al. 2004: rods 1.0 µm apart, layers turned by 90 degrees, every second pair shifted by half, four layers = 1.414 rod distances", sim.turned && sim.shifted && near(sim.pitch, 1, 1e-9) && near(4 * sim.dz, Math.SQRT2 * sim.pitch, 0.003), sim);
      check(where, "each layer reaches into the next, no warnings, and developed the whole woodpile stays", sim.dz * 1000 < sim.height && !sim.warnings.length && sim.stats.keptVolume > 0 && !sim.stats.washedParts && !sim.stats.overVolume, sim);
      check(where, "the paper is named and linked", /Deubel, G\. von Freymann/.test(s.paper.text) && s.paper.href === "https://doi.org/10.1038/nmat1155", s.paper);
      if (run.webgl && !run.reduced) check(where, "the woodpile is written, then developed", await page.waitForFunction(() => window.DLWModule.player.mode === "developed", null, { timeout: 40000 }).then(() => true, () => false));

      // ---- the four buttons: job, words, sizes and link are those of the lab's list
      const ids = ["woodpile", "honeycomb-block", "photon-ssh", "radial-sine"];
      for (const i of run.name === "1280 dark" ? [1, 2, 3, 0] : [1, 0]) {
        const id = ids[i], w = where + " " + id;
        const seen = await page.evaluate((i) => {
          const b = document.querySelectorAll(".pick")[i]; b.scrollIntoView({ block: "center", behavior: "instant" });
          const before = document.getElementById("stage").getBoundingClientRect().top; b.click();
          const after = document.getElementById("stage").getBoundingClientRect().top, bar = document.querySelector("header.site").getBoundingClientRect();
          return { before: before, after: after, bar: getComputedStyle(document.querySelector("header.site")).position === "static" ? 0 : bar.bottom, high: innerHeight };
        }, i);
        check(w, "a card below the picture brings the picture back into sight at once, clear of the bar at the top", seen.after >= seen.bar - 1 && seen.after < seen.high / 3, seen);
        check(w, "the picture is made for this structure", (await loaded()) === id);
        s = await state();
        check(w, "its button, and only it, is pressed", s.pressed === ids.map((x, k) => String(k === i)).join() && s.figure === id, s.pressed);
        check(w, "every size shown carries its mark", s.rows.length >= 3 && s.rows.every((r) => r[0] && r[1] && /^(stated|computed from stated numbers|read from a picture|chosen for this site)(: \S|$)/.test(r[2])), s.rows);
        if (i) {
          const g = await page.evaluate((id) => { const x = DLWGroup.get(id), r = GWL.run(x.script, { machine: { referencePowerMw: 50, configuration: PrintSim.objectives[x.objective].immersion === "dip-in" ? "dip-in" : "oil" } }); return { id: x.id, title: x.title, what: x.what, section: x.section, url: x.paper.url, script: x.script, ok: r.ok, loud: r.problems.filter((p) => p.level !== "note").length }; }, id);
          check(w, "script, title, words, what is left out and paper come from the lab's list", g.id === id && s.script === g.script && s.title === g.title && s.note === g.what && s.fine === g.section && s.paper.href === g.url, [g.title, s.title, g.url, s.paper.href]);
          check(w, "the job runs without an error or a warning", g.ok && !g.loud, g.loud);
          check(w, "the lab link opens this structure", s.link === "../../lab/index.html#example=" + id, s.link);
          if (run.webgl) {
            const kept = await page.waitForFunction(() => { const d = window.DLWModule.player.developed; return d && d.stats; }, null, { timeout: 60000 }).then((h) => h.jsonValue(), () => null);
            const words = await page.evaluate((id) => ({ want: (DLWGroup.get(id).labels || []).map((l) => l.text), got: window.DLWModule.player.tags.length }), id);
            check(w, "the words that the lab's list has for the picture are put into it", words.got === words.want.length, words);
            check(w, "it is shown developed, nothing is washed away or burnt", s.mode === "developed" && !!kept && kept.keptVolume > 0 && !kept.washedParts && !kept.overVolume, [s.mode, kept]);
          }
        }
        if (run.webgl) {
          const scale = await page.evaluate(() => (document.querySelector(".animation .s3d-bar") || {}).innerText || "");
          check(w, "the picture carries a scale bar", /\d+\s*(nm|µm|mm)/.test(scale), scale);
        }
      }
      // quick changes end with the last one
      check(where, "quick changes end with the last one", await page.evaluate(async () => { const M = window.DLWModule; M.choose(1); M.choose(2); M.choose(0); await M.running; return M.player.script === M.woodpile && document.getElementById("stage").dataset.figure === "woodpile"; }));
      if (run.webgl) check(where, "the last picture comes to rest, developed", await page.waitForFunction(() => window.DLWModule.player.mode === "developed" && window.DLWModule.player.developed && !window.DLWModule.player.playing, null, { timeout: 40000 }).then(() => true, () => false));
      const words14 = await page.evaluate(() => document.querySelector("main").textContent.replace(/\s+/g, " "));
      check(where, "the text names the paper of every part it explains, and no polymer woodpile gets a complete band gap", /Deubel et al\./.test(words14) && /Bückmann et al\. 2012/.test(words14) && /A complete band gap, for all directions at once, needs a material of much higher refractive index/.test(words14));
    },
  },

  /* ---- 15: stitching (hand-made scene: the simulator has a perfect stage) ---- */
  "15-stitching": {
    result: "r-result",
    async controls(page, where, run) {
      await keyboard(page, where, "err", "err-val");
      await keyboard(page, where, "ov", "ov-val");
      // the layout of the text: a design of D µm in four fields of B µm, borders tilted by the angle of the fine print. Turned by
      // that angle, the corner of the design reaches D / 2 (cos + sin) from the middle; the 2 x 2 fields reach B (astra-6, finding 5)
      const words15 = await page.evaluate(() => document.querySelector("main").textContent.replace(/\s+/g, " "));
      const fine15 = await page.evaluate(() => document.querySelector(".animation .fineprint").textContent);
      const layout = words15.match(/a (\d+) µm pattern in four (\d+) µm fields/), tiltDeg = +(fine15.match(/tilt of the borders, (\d+)°/) || [])[1];
      const reach = layout ? +layout[1] / 2 * (Math.cos(tiltDeg * Math.PI / 180) + Math.sin(tiltDeg * Math.PI / 180)) : NaN;
      check(where, "the four fields of the text cover the design of the text, with the borders tilted", !!layout && tiltDeg > 0 && reach <= +layout[2], [layout && layout[0], tiltDeg, reach]);
      // absolute against relative error; the 1.5 µm is the bound of one manual (data/gwl.json); no unsourced 100 nm (astra-6, finding 14)
      check(where, "the text tells absolute from relative error and gives 1.5 µm only as one manual's bound", /absolute/.test(words15) && /relative/.test(words15) && /better than 1\.5 µm/.test(words15) &&
        !/typical repeatability|about 100 nm|off by about a micrometre/.test(words15), words15.slice(0, 300));
      check(where, "no unsourced cause of drift; the fine print names the slider by its name", !/from temperature/.test(words15) && /To scale, the shift between blocks included/.test(fine15) && !/stage error included/.test(fine15), fine15.slice(0, 120));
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
          check(w, "the sentence says gap, no gap or no shift", err === 0 ? /No shift between the blocks/.test(result) : gap > 0 ? /a gap of/.test(result) : /no gap/.test(result), result);
          // the fields cover the whole design, tilted or not: the live coverage check finds nothing missing (astra-6, finding 5)
          check(w, "no line of the design lies outside every field", /^0\.0 µm$/.test(await text(page, "r-cover")) && parseFloat(await data(page, "r-result", "uncovered")) === 0 && !/outside every field/.test(result), [await text(page, "r-cover"), await data(page, "r-result", "uncovered")]);
          check(w, "the sentence names the borders as they are", err === 0 || (tilt ? /tilted borders/.test(result) : /straight borders/.test(result)), result);
          if (run.webgl) await named(page, w, (tilt ? "tilted borders (" + tiltDeg + "°)" : "straight borders") + ". Shift between blocks " + err.toFixed(1) + " µm, overlap " + ov.toFixed(1) + " µm");
        }
      }
      // review of the Astra 6 fixes, finding 7: the coverage check can find a cut. The 2 x 2 fields reach B from the middle
      // along their own axes; a design wider than 2 B pokes out of them, and one tilted against them already when D / 2 (cos + sin) > B
      {
        const B = +layout[2], c = Math.cos(tiltDeg * Math.PI / 180) + Math.sin(tiltDeg * Math.PI / 180), big = Math.ceil(2 * B / c) + 10;
        await tick(page, "tilt", false);
        const cov = await page.evaluate((sizes) => sizes.map((d) => window.Stitching.coverage(d, { ov: 0 })), [+layout[1], 2 * B + 20]);
        await tick(page, "tilt", true);
        const covTilt = await page.evaluate((d) => [window.Stitching.coverage(d[0], { ov: 0 }), window.Stitching.coverage(d[1], { ov: 0 })], [+layout[1], big]);
        check(where, "coverage() finds lines outside every field for a design larger than the fields, and none for the design of the page",
          cov[0] < 1e-6 && cov[1] > 1 && covTilt[0] < 1e-6 && covTilt[1] > 1, [cov, covTilt, big]);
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

/* ---- 10: lines that are apart on the cut at the glass and joined above it (the rest of module 10: test-modules-b.js) ---- */
// Since the owner's decision of 2026-12-18 the resist of PrintSim keeps the net dose of each line and lets it fade between
// exposures (memory "fade", the default, MODEL.md 5.3): at a spot every pass adds its net dose (optics.lineNetAt) to what is
// left of the earlier ones, memoryAfter(sum, time since the last pass), and hardening counts the peak. Seven lines written
// milliseconds apart therefore add up. At a high dose two lines can merge first above their plane (assets/lab/MODEL.md,
// section 6). The readout counts pieces on the cut at the glass and over all heights; it must not call lines separate that
// the 3D picture shows as one block. The expectation is computed here, apart from the page: from the job the page's lab link
// carries, the net dose halfway between every two neighbouring lines, at the glass and at every height.
async function joinedAbove(browser) {
  const where = "10-proximity-dose [joined above the glass]", t0 = Date.now(), before = failed;
  const context = await browser.newContext({ viewport: { width: 1280, height: 860 } }), page = await context.newPage(), errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto("file://" + root + "modules/10-proximity-dose/index.html");
  await page.waitForFunction(() => /\d/.test(document.getElementById("r-mid").textContent), null, { timeout: 20000 });
  if (await page.$("#pause")) await slide(page, "pause", 0);
  let above = 0, apart = 0, block = 0;
  for (const [pitch, power, speed] of [[300, 40, 10000], [380, 80, 10000], [390, 80, 10000], [360, 75, 10000], [400, 60, 2500], [390, 70, 5000], [400, 40, 2500], [180, 40, 10000], [220, 40, 10000], [100, 40, 10000], [250, 70, 10000], [600, 40, 10000], [500, 60, 10000]]) {
    await slide(page, "pitch", pitch); await slide(page, "power", power); await slide(page, "speed", speed);
    const w = where + " " + pitch + " nm " + power + " % " + speed + " µm/s";
    const want = await page.evaluate(() => {
      const q = {}; document.getElementById("lab-link").getAttribute("href").split("#")[1].split("&").forEach((part) => { const i = part.indexOf("="); q[part.slice(0, i)] = part.slice(i + 1); });
      const b64 = q.script.replace(/-/g, "+").replace(/_/g, "/"), bin = atob(b64 + "===".slice((b64.length + 3) % 4));
      const job = PrintSim.plan(GWL.run(new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)))).events, { objective: q.objective, resist: q.resist });
      const m = job.model, op = m.optics, g = job.segments, ratio = g[0].ratio, qq = m.lineQ(g[0].speed, 0);
      // when each line passes x = 0 (the middle of the lines), and where it lies across
      const pass = g.map((s) => ({ y: s.a[1], t: s.t0 + (s.t1 - s.t0) * (0 - s.a[0]) / (s.b[0] - s.a[0]) })).sort((a, b) => a.t - b.t);
      const X = (y, z) => { let sum = 0, peak = 0; pass.forEach((p, k) => { sum = (k ? m.memoryAfter(sum, p.t - pass[k - 1].t) : 0) + op.lineNetAt(ratio, qq, y - p.y, z); peak = Math.max(peak, sum); }); return peak; };
      const ys = pass.map((p) => p.y).sort((a, b) => a - b), gaps = [];
      for (let j = 0; j + 1 < ys.length; j++) {
        const y = (ys[j] + ys[j + 1]) / 2;
        let best = 0, at = 0;
        for (let z = 0; z <= op.tableExtent.z; z += 0.0025) { const d = X(y, z); if (d > best) { best = d; at = z; } }
        gaps.push({ glass: X(y, 0), best, at: at * 1000 });
      }
      return { memory: m.memory, lines: ys.length, centres: ys.map((y) => X(y, 0)), gaps };
    });
    const res = await page.evaluate(() => Object.assign({ text: document.getElementById("r-result").textContent }, document.getElementById("r-result").dataset));
    check(w, "the model's resist adds the net doses of lines written milliseconds apart (memory fade, the default)", want.memory === "fade", want.memory);
    if (want.gaps.some((x) => Math.abs(x.glass - 1) < 0.01 || Math.abs(x.best - 1) < 0.01) || want.centres.some((c) => c < 1.01)) { check(w, "this setting is too close to the threshold to test: choose another", false, want); continue; }
    const atGlass = want.gaps.filter((x) => x.glass >= 1).length, onlyAbove = want.gaps.filter((x) => x.glass < 1 && x.best >= 1).length;
    const pieces = want.lines - atGlass, blocks = pieces - onlyAbove;
    check(w, "pieces at the glass, gaps joined only above it and blocks over all heights are those of the net doses added (" + pieces + ", " + onlyAbove + ", " + blocks + ")",
      +res.pieces === pieces && +res.joinedAbove === onlyAbove && +res.blocks === blocks, [res, want.gaps.map((x) => [+x.glass.toFixed(3), +x.best.toFixed(3)])]);
    if (onlyAbove) {
      above++;
      check(w, "apart at the glass and joined above it: the readout says so and does not call the lines separate", /^Separate at the glass, joined above it/.test(res.text) && !/Seven separate lines/.test(res.text), res.text);
    } else if (pieces === want.lines) {
      apart++;
      check(w, "below a net dose of 1 between the lines at every height: seven separate lines", /^Seven separate lines/.test(res.text), res.text);
    } else if (pieces === 1) { block++; check(w, "joined at the glass already: one block, nothing said about a join above", /^One solid block/.test(res.text), res.text); }
  }
  check(where, "the settings tried: some are apart at every height, some are one block", apart >= 2 && block >= 1, [above, apart, block]);
  console.log("      settings joined only above the glass: " + above + ", apart at every height: " + apart + ", one block: " + block);
  // the rule of the key point is the one of the readout "Power² ÷ speed"; the dose of a line is not said to follow it exactly
  const key = await page.evaluate(() => document.querySelector(".keypoints li").textContent);
  await slide(page, "pitch", 300); await slide(page, "power", 40); await slide(page, "speed", 10000);
  const r1 = [num(await text(page, "r-pv")), num(await text(page, "r-ratio"))];
  await slide(page, "speed", 20000);
  const r2 = [num(await text(page, "r-pv")), num(await text(page, "r-ratio"))];
  check(where, "twice the speed halves power² ÷ speed; where \"One line alone\" does not halve with it, the key point says that it does not follow the rule exactly",
    near(r2[0], r1[0] / 2, 0.0051) && (near(r2[1], r1[1] / 2, 0.011) || /does not follow this rule exactly/.test(key)), [r1, r2, key]);
  check(where, "no script errors", errors.length === 0, errors);
  await context.close();
  console.log((failed === before ? "ok    " : "FAIL  ") + "10-proximity-dose, joined above the glass  (" + ((Date.now() - t0) / 1000).toFixed(0) + " s)");
}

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

// The second picture of folder 15: how much of the light cone passes through the finished part. Counted again here, ray by ray.
async function slantedJoint(browser) {
  const where = "15-stitching joint", page = await browser.newPage({ viewport: { width: 390, height: 800 } }), errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto("file://" + root + "modules/15-stitching/index.html");
  const half = Math.asin(1.4 / 1.52) * 180 / Math.PI;
  const share = (a) => { let inside = 0, n = 200000; for (let i = 0; i < n; i++) { const fromAxis = -half + 2 * half * (i + 0.5) / n; if (fromAxis < 0 && 90 + fromAxis < a) inside++; } return inside / n; };
  for (const a of [24, 34, 50, 70, 90]) {
    const got = await page.evaluate((a) => { const s = document.getElementById("j-angle"); s.value = a; s.dispatchEvent(new Event("input")); return { share: +document.getElementById("j-share").dataset.share, title: document.getElementById("j-light-t").textContent }; }, a);
    check(where, "the share of the cone at " + a + " degrees is the counted one", Math.abs(got.share - share(a)) < 1e-4 && got.title.includes(a + " degrees"), [got, share(a)]);
  }
  await page.click("#j-slant"); check(where, "the slanted joint is said to lie on the first part", /lies on the first/.test(await page.textContent("#j-say")) && (await page.getAttribute("#j-slant", "aria-pressed")) === "true");
  await page.click("#j-up"); check(where, "upright: half of the cone is in the way", (await page.textContent("#j-share")) === "50 %" && /side by side/.test(await page.textContent("#j-say")));
  const words = await page.evaluate(() => document.querySelector("main").textContent.replace(/\s+/g, " "));
  check(where, "both reasons and the source with its pages are there", /Less shadow/.test(words) && /No straight weak line/.test(words) && /Bayazeed, bachelor thesis, TU Kaiserslautern, 2020, p\. 36 to 37/.test(words));
  check(where, "390 px: no sideways scroll, no script errors", (await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)) <= 0 && !errors.length, errors);
  await page.close();
}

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
  if (!only.length || only.some((o) => "10-proximity-dose".indexOf(o) >= 0)) await joinedAbove(browser);
  if (!only.length || only.some((o) => "15-stitching".indexOf(o) >= 0)) await slantedJoint(browser);
  await browser.close();
  console.log(passed + " passed, " + failed + " failed");
  process.exit(failed ? 1 : 0);
})();
