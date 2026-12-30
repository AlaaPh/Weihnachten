/* Tests of the print player (assets/lab/player.js) in headless Chromium, from file://.
 *
 *   node tools/lab/test-player.js            (from any folder; needs playwright)
 *
 * Headless Chromium draws WebGL with a slow software renderer, so the canvases of the fixture are
 * small and every wait is for a condition, never for a fixed time. One line per check, then the
 * count; the exit code is 1 when a check failed.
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
function watch(page, errors) {
  page.on("console", (m) => { if (m.type() === "error") errors.push("console: " + m.text()); });
  page.on("pageerror", (e) => errors.push("pageerror: " + e.message));
  page.on("requestfailed", (r) => errors.push("request failed: " + r.url()));
}

// a page with nothing but the scripts, for players made by the tests
function fixture(extraHead) {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "printlab-")), "fixture.html");
  fs.writeFileSync(file, [
    "<!doctype html><html lang=en><head><meta charset=utf-8><title>player fixture</title>",
    '<link rel="stylesheet" href="' + URL_OF("assets/style.css") + '">', extraHead || "",
    "<style>.animation{width:340px;margin:8px}</style></head><body><main id=main></main>",
    '<script src="' + URL_OF("assets/common.js") + '"></script>',
    '<script src="' + URL_OF("assets/lab/player.js") + '"></script>',     // the player loads stage3d.js, gwl.js and sim.js itself
    "</body></html>",
  ].join("\n"));
  return file;
}

const LINE = "LaserPower 50\nScanSpeed 10000\n-3 0 0.2\n3 0 0.2\nWrite\n";
const FLOATING = "LaserPower 50\nScanSpeed 10000\n-2.5 1 1.5\n2.5 1 1.5\nWrite\n";
// a right-handed helix: the angle grows with z (two turns, 1.5 µm radius, 4.5 µm high)
const HELIX = ["LaserPower 46", "ScanSpeed 10000", "var $phi = 0", "var $x = 0", "var $y = 0", "var $z = 0", "for $i = 0 to 96",
  "  set $phi = 6.2831853 * 2 * $i / 96", "  set $x = 1.5 * cos($phi)", "  set $y = 1.5 * sin($phi)", "  set $z = 0.1 + 4.5 * $i / 96", "  $x $y $z", "end", "Write", ""].join("\n");

(async () => {
  /* ------------------------------------------- the words of the Dose view (version 1.2) --- */
  // since version 1.2 the field holds the highest net dose (MODEL.md, section 5.3), not a sum of doses:
  // the hint, the key and the guide must not describe the old summed-dose surface
  {
    const src = fs.readFileSync(path.join(ROOT, "assets", "lab", "player.js"), "utf8");
    const doc = fs.readFileSync(path.join(ROOT, "assets", "lab", "PLAYER.md"), "utf8");
    const stale = /added up, reaches|half the threshold dose|summed dose reaches|equals the threshold\s+dose/;
    check("Dose view words: no summed-dose wording left in player.js or PLAYER.md", !stale.test(src) && !stale.test(doc),
      (src.match(stale) || doc.match(stale) || [""])[0]);
    check("Dose view words: the key says the shell is half the net dose that hardens", src.includes('"shell: half the net dose that hardens"'));
    check("Dose view words: the hint speaks of the net dose", /dose: "The surface inside which the net dose/.test(src));
    // a decision made for this simulator on 2026-12-18: the default memory is "fade" (300 ms, a teaching value); the guide must say so
    const flat = doc.replace(/\s+/g, " ");
    check("Dose view words: the guide names the default memory \"fade\" and its 300 ms as a teaching value",
      /memory `"fade"` \(the default\)/.test(flat) && /300 ms \(a teaching value\)/.test(flat) && !/`"recover"` \(the default\)/.test(flat));
  }

  const browser = await chromium.launch();

  /* ---------------------------------------------------------------- the demo page --- */
  for (const run of [{ name: "1280 px", width: 1280, height: 800 }, { name: "390 px", width: 390, height: 780 }, { name: "reduced motion", width: 900, height: 700, reduced: true }]) {
    const context = await browser.newContext({ viewport: { width: run.width, height: run.height }, reducedMotion: run.reduced ? "reduce" : "no-preference" });
    const page = await context.newPage(), errors = [];
    watch(page, errors);
    await page.goto(URL_OF("tools/demo/player.html"));
    await page.evaluate(() => window.demoReady);
    const info = await page.evaluate(async () => {
      const ids = Object.keys(window.demoPlayers);
      await new Promise((r) => setTimeout(r, 400));
      return {
        count: ids.length,
        webgl: ids.every((id) => window.demoPlayers[id].stage && window.demoPlayers[id].stage.webgl),
        jobs: ids.map((id) => window.demoPlayers[id].job ? window.demoPlayers[id].job.segments.length : -1),
        problems: ids.map((id) => window.demoPlayers[id].result.problems.filter((p) => p.level !== "note").length),
        overflow: document.documentElement.scrollWidth - window.innerWidth,
        states: ids.map((id) => { const p = window.demoPlayers[id]; return [p.playing, p.fraction, p.phase, p.button && p.button.dataset.state]; }),
        cards: document.querySelectorAll(".pl-msg:not([hidden])").length,
      };
    });
    check("demo page, " + run.name + ": six players, all with WebGL", info.count === 6 && info.webgl, info);
    check("demo page, " + run.name + ": every job runs without errors or warnings", info.jobs.every((n) => n > 0) && info.problems.every((n) => n === 0) && info.cards === 0, info);
    check("demo page, " + run.name + ": no console errors, no failed requests", errors.length === 0, errors.slice(0, 4));
    check("demo page, " + run.name + ": no sideways scrolling", info.overflow <= 0, info.overflow);
    if (run.reduced) check("reduced motion: every player starts paused on the developed print", info.states.every((s) => s[0] === false && s[1] === 1 && s[2] === "developed" && s[3] === "paused"), info.states);
    else check("demo page, " + run.name + ": the players start by themselves", info.states.some((s) => s[0] === true), info.states);
    if (run.width === 1280) {
      // the jobs of the brief: (a) stays, the floating bar of (e) does not
      const r = await page.evaluate(async () => {
        const a = window.demoPlayers["job-a"], e = window.demoPlayers["job-e"], d = window.demoPlayers["job-d"], b = window.demoPlayers["job-b"], out = {};
        a.pause(); await a.seek(1); await a.setPhase("developed");
        out.a = { triangles: a.iso.triangles, kept: a.developed.stats.keptVolume, washed: a.developed.stats.washedParts, phase: a.phase, pressed: a.chips.developed.getAttribute("aria-pressed") };
        e.pause(); await e.seek(1); await e.setPhase("developed");
        const f = e.field, dev = e.developed;
        out.e = {
          stats: dev.stats, triangles: e.iso.triangles, washedTriangles: e.isoWashed ? e.isoWashed.triangles : 0,
          floatingKept: dev.kept[f.indexAt(0, 1, 1.5)], floatingWashed: dev.washed[f.indexAt(0, 1, 1.5)], standingKept: dev.kept[f.indexAt(1.5, -1, 1.5)],
          report: e.report.map((x) => x.title),
        };
        d.pause(); await d.seek(1); await d.setPhase("dose");
        out.d = { triangles: d.iso.triangles, resolved: d.field.resolved, sub: d.subBox, segments: d.job.segments.length };
        out.b = { under: b.P.under, over: b.P.over, key: b.hudKey.textContent };
        return out;
      });
      check("(a) seek(1), Developed: a surface that is not empty stays on the glass", r.a.triangles > 100 && r.a.kept > 0 && r.a.washed === 0 && r.a.phase === "developed" && r.a.pressed === "true", r.a);
      check("(e) the bar on the post stays, the floating bar is washed away", r.e.standingKept >= 1 && r.e.floatingKept === 0 && r.e.floatingWashed >= 1 && r.e.stats.washedParts === 1 && r.e.washedTriangles > 0, r.e);
      check("(e) the report names the loose part", r.e.report.indexOf("Loose parts") >= 0, r.e.report);
      check("(d) the woodpile has 30 rods and a dose surface", r.d.segments === 30 && r.d.triangles > 1000 && r.d.sub === false, r.d);
      check("(b) the dose series has one line below the threshold and one over-exposed, and says so", r.b.under === 1 && r.b.over === 1 && /below threshold/.test(r.b.key) && /over-exposed/.test(r.b.key), r.b);
    }
    await context.close();
  }

  /* ------------------------------------------------------------------- the player --- */
  {
    const page = await browser.newPage({ viewport: { width: 760, height: 620 } }), errors = [];
    watch(page, errors);
    await page.goto("file://" + fixture());
    const r = await page.evaluate(async ({ LINE, FLOATING }) => {
      const main = document.getElementById("main"), out = {};
      const wait = (test, ms) => new Promise((resolve) => { const t0 = performance.now(); (function again() { if (test()) resolve(true); else if (performance.now() - t0 > (ms || 8000)) resolve(false); else setTimeout(again, 20); })(); });
      const box = (id) => { const d = document.createElement("div"); d.className = "animation"; d.id = id; main.appendChild(d); return d; };

      // the parts are loaded by the player itself; two players on one page
      const one = await PrintLab.player(box("one"), { script: LINE, height: 200, controls: ["play", "time", "views", "speed", "open"], openHref: "../../lab/index.html", caption: "One line." });
      const two = await PrintLab.player(box("two"), { script: FLOATING, height: 200, autoplay: false });
      out.loaded = !!(window.Stage3D && window.GWL && window.PrintSim);
      out.api = ["load", "play", "pause", "seek", "setPhase", "setView", "on", "dispose"].every((m) => typeof one[m] === "function") && !!one.result && !!one.job && Array.isArray(one.report) && !!one.stage;
      const seen = { time: 0, line: [], phase: [], last: null };
      one.on("time", (e) => { seen.time++; seen.last = e; }).on("line", (l) => seen.line.push(l)).on("phase", (e) => seen.phase.push(e.phase + "/" + e.view));
      out.autoplay = [one.playing, two.playing, one.button.dataset.state, two.button.dataset.state];
      out.moved = await wait(() => one.fraction > 0.02);
      out.twoStill = two.fraction === 0;
      two.play();
      out.twoRuns = await wait(() => two.fraction > 0.02) && one.playing;
      two.pause();
      const at = two.fraction;
      await new Promise((r) => setTimeout(r, 150));
      out.paused = two.fraction === at && two.button.dataset.state === "paused" && two.button.textContent === "Play";
      out.events = { time: seen.time, line: seen.line.slice(0, 3), last: seen.last && Object.keys(seen.last).sort().join(",") };

      // the slider scrubs, the chips choose the view, the space bar plays
      one.slider.value = "500"; one.slider.dispatchEvent(new Event("input", { bubbles: true }));
      out.scrub = [one.fraction, one.playing, one.clock.textContent];
      one.chips.dose.click();
      await one.setPhase("dose");
      out.dose = { view: one.root.dataset.view, phase: one.phase, pressed: one.chips.dose.getAttribute("aria-pressed"), triangles: one.iso ? one.iso.triangles : 0, fieldTime: one.field.time, jobTime: one.time };
      await one.seek(1);
      out.doseEnd = one.iso.triangles;
      await one.seek(0.2);
      out.doseBack = { triangles: one.iso.triangles, fieldTime: one.field.time, jobTime: one.time };
      one.canvas.focus();
      one.canvas.dispatchEvent(new KeyboardEvent("keydown", { key: " ", bubbles: true, cancelable: true }));
      out.space = one.playing;
      one.pause();
      out.tab = [one.button, one.slider, one.chips.writing, one.select, one.open, one.canvas].every((n) => n && n.tabIndex >= 0);
      out.open = one.open.getAttribute("href");
      out.link = PrintLab.readLink(new URL(one.open.href).hash);
      out.caption = one.caption.textContent;
      out.label = one.canvas.getAttribute("aria-label");

      // the whole story: writing, then development, then it stops
      await one.setPhase("write"); await one.seek(0.9);
      one.speed = 4; one.play();
      out.story = await wait(() => one.phase === "developed" && one.dev >= 1 && !one.playing, 15000);
      out.storyPhases = seen.phase.join(" ");
      out.status = document.querySelector("#one .s3d-status").textContent;
      one.play();
      out.again = await wait(() => one.phase === "write" && one.fraction < 0.9 && one.playing, 4000);
      one.pause();

      // a floating line alone: nothing stays, and the report says so
      await two.seek(1); await two.setPhase("developed");
      out.floating = { triangles: two.iso.triangles, kept: two.developed.stats.keptVolume, washedParts: two.developed.stats.washedParts, report: two.report.filter((x) => x.title === "Development").map((x) => x.level + ": " + x.text)[0] };
      // going back in the developed view: what would stay if the job stopped here
      await one.setPhase("developed"); await one.seek(0.5);
      const half = one.developed.stats.keptVolume;
      await one.seek(1);
      out.partial = [half, one.developed.stats.keptVolume];

      // load() replaces the job; an error is shown with its line
      let err = null;
      two.on("error", (p) => { err = p; });
      await two.load("LaserPower 50\nScanSpeed 10000\n0 0 0\n5 0 0\nWritte\n");
      const card = document.querySelector("#two .pl-msg:not([hidden]) .pl-card");
      out.error = { event: err && err.line, card: card ? card.textContent : null, job: two.job, stage: two.stage, disabled: two.button.disabled };
      // (a dip-in job says InvertZAxis 1; without it the player turns x and z of the script, as the lab does: see "a script is run on the machine of the objective")
      await two.load("InvertZAxis 1\n" + LINE, { objective: "63x-dill" });
      out.reload = { job: !!two.job, flip: two.flip, cardGone: !document.querySelector("#two .pl-msg:not([hidden])"), webgl: two.stage.webgl, halfAngle: Math.round(two.job.optics.halfAngle) };
      await two.seek(1); await two.setPhase("developed");
      out.dip = { kept: two.developed.stats.keptVolume, triangles: two.iso.triangles, z: two.P.A[2], scaleZ: two.iso.object.scale.z };

      // dispose() frees the player; the element can take a new one
      const canvases = document.querySelectorAll("canvas").length;
      two.dispose();
      out.disposed = { canvases: canvases - document.querySelectorAll("canvas").length, empty: document.getElementById("two").children.length, stage: two.stage };
      const three = await PrintLab.player("two", { script: LINE, height: 200, autoplay: false, phase: "developed", controls: [] });
      await three.setPhase("developed");
      out.startDeveloped = { phase: three.phase, fraction: three.fraction, kept: three.developed && three.developed.stats.keptVolume, controls: three.controls.hidden };
      three.dispose(); one.dispose();
      // loop: after the development the story starts again; develop: false: it stops when the writing ends
      const loop = await PrintLab.player(box("loop"), { script: LINE, height: 160, loop: true, speed: 8, duration: 2, controls: [] });
      let wasDeveloped = false;
      loop.on("phase", (e) => { if (e.phase === "developed") wasDeveloped = true; });
      out.loop = await wait(() => wasDeveloped && loop.phase === "write" && loop.fraction > 0 && loop.playing, 15000);
      loop.dispose();
      const plain = await PrintLab.player(box("plain"), { script: LINE, height: 160, develop: false, speed: 8, duration: 2, controls: ["play"] });
      out.plain = await wait(() => plain.fraction === 1 && !plain.playing, 8000) && plain.phase === "write";
      plain.dispose();
      out.allGone = document.querySelectorAll("canvas, .pl, .s3d").length;
      return out;
    }, { LINE, FLOATING });
    check("the player loads Stage3D, GWL and PrintSim itself", r.loaded && r.api, r);
    check("autoplay starts one player and leaves the other paused", r.autoplay[0] === true && r.autoplay[1] === false && r.autoplay[2] === "playing" && r.autoplay[3] === "paused", r.autoplay);
    check("two players on one page run independently", r.moved && r.twoStill && r.twoRuns, r);
    check("pause() stops the clock and the button says Play", r.paused, r);
    check("events: time carries t, fraction, line and phase; line gives the source line", r.events.time > 2 && /fraction/.test(r.events.last) && /phase/.test(r.events.last) && /\bt\b/.test(r.events.last) && r.events.line[0] === 5, r.events);
    check("the slider scrubs and pauses", Math.abs(r.scrub[0] - 0.5) < 1e-9 && r.scrub[1] === false && /µs|ms/.test(r.scrub[2]), r.scrub);
    check("the Dose chip shows the dose surface up to the present moment", r.dose.view === "dose" && r.dose.phase === "write" && r.dose.pressed === "true" && r.dose.triangles > 50 && Math.abs(r.dose.fieldTime - r.dose.jobTime) < 1e-9, r.dose);
    check("the dose surface grows with time and shrinks when going back", r.doseEnd > r.dose.triangles && r.doseBack.triangles < r.dose.triangles && Math.abs(r.doseBack.fieldTime - r.doseBack.jobTime) < 1e-9, [r.dose.triangles, r.doseEnd, r.doseBack]);
    check("the space bar plays; every control can be reached with the keyboard", r.space && r.tab, r);
    check("the link to the print lab carries the script, objective and resist", /^\.\.\/\.\.\/lab\/index\.html#gwl=/.test(r.open) && r.link.script === LINE && r.link.objective === "63x" && r.link.resist === "ip-dip", [r.open, r.link]);
    check("the caption says that this is a teaching simulation", /^One line\./.test(r.caption) && /teaching simulation/.test(r.caption) && /not Nanoscribe/.test(r.caption), r.caption);
    check("the canvas has a description", /print job/.test(r.label || ""), r.label);
    check("Play runs the story: writing, development, stop", r.story && /developed\/developed/.test(r.storyPhases) && /developed/.test(r.status), [r.story, r.storyPhases, r.status]);
    check("Play at the end starts again from the beginning", r.again, r);
    check("a line written into the liquid alone: the developed surface is empty", r.floating.triangles === 0 && r.floating.kept === 0 && r.floating.washedParts === 1 && /^error: Nothing stays/.test(r.floating.report || ""), r.floating);
    check("the developed view follows the time: half the line, then all of it", r.partial[0] > 0 && r.partial[1] > 1.6 * r.partial[0], r.partial);
    check("an error in the script is shown with its line, not as a picture", r.error.event === 5 && /Line 5/.test(r.error.card || "") && /Writte/.test(r.error.card || "") && r.error.job === null && r.error.stage === null && r.error.disabled === true, r.error);
    // (`flip` only says "dip-in configuration"; the sample is drawn glass-down, see the block "which way is up")
    check("load() after an error draws the new job; a dip-in objective is flagged (player.flip) and the print stands on the glass", r.reload.job && r.reload.flip === true && r.reload.cardGone && r.reload.webgl && r.reload.halfAngle === 67 && r.dip.kept > 0 && r.dip.triangles > 100 && r.dip.z > 0 && r.dip.scaleZ === 1, [r.reload, r.dip]);
    check("dispose() removes the player and frees the element", r.disposed.canvases === 1 && r.disposed.empty === 0 && r.disposed.stage === null && r.allGone === 0, [r.disposed, r.allGone]);
    check("phase: \"developed\" starts on the finished print; controls: [] shows none", r.startDeveloped.phase === "developed" && r.startDeveloped.fraction === 1 && r.startDeveloped.kept > 0 && r.startDeveloped.controls === true, r.startDeveloped);
    check("loop: true starts again after the development; develop: false stops when the writing ends", r.loop && r.plain, [r.loop, r.plain]);
    check("the player page: no console errors, no failed requests", errors.length === 0, errors.slice(0, 4));
    await page.close();
  }

  /* --------------------------------------------- large jobs, stage moves, the box --- */
  {
    const page = await browser.newPage({ viewport: { width: 520, height: 520 } }), errors = [];
    watch(page, errors);
    await page.goto("file://" + fixture());
    const r = await page.evaluate(async () => {
      const main = document.getElementById("main"), out = {};
      const box = () => { const d = document.createElement("div"); d.className = "animation"; main.appendChild(d); return d; };
      // 50 000 segments: 500 polylines of 100 segments each
      const big = ["LaserPower 45", "ScanSpeed 10000", "var $x = 0", "var $y = 0", "var $z = 0",
        "for $j = 0 to 499", "  set $y = $j * 0.5 - 125", "  set $z = 0.2 + mod($j, 5) * 0.3", "  for $i = 0 to 100", "    set $x = $i * 2.5 - 125", "    $x $y $z", "  end", "  Write", "end"].join("\n");
      let t0 = performance.now();
      const p = await PrintLab.player(box(), { script: big, height: 180, autoplay: false });
      out.load = performance.now() - t0;
      out.segments = p.job.segments.length;
      t0 = performance.now();
      for (let i = 0; i < 20; i++) { p.u = i / 20; p._apply(0); }
      out.apply = (performance.now() - t0) / 20;                    // the JavaScript of one frame, without drawing
      out.meshes = 0; p.stage.scene.traverse((o) => { if (o.isMesh || o.isLine) out.meshes++; });
      out.sub = p.subBox; out.frame = !!p.frame; out.dims = p.field.dims; out.resolved = p.field.resolved;
      out.box = [p.field.box[1][0] - p.field.box[0][0], p.field.box[1][1] - p.field.box[0][1]];
      out.caption = p.caption.textContent;
      t0 = performance.now();
      await p.seek(1); await p.setPhase("developed");
      out.develop = performance.now() - t0;
      out.kept = p.developed.stats.keptVolume;
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      out.calls = p.stage.renderer.info.render.calls;
      p.dispose();

      // a job that moves the stage: the sample slides under the beam
      const moved = await PrintLab.player(box(), { script: "LaserPower 50\nScanSpeed 10000\nfor $k = 0 to 2\n  -2 0 0.2\n  2 0 0.2\n  Write\n  MoveStageX 10\n  FindInterfaceAt 0\nend\n", height: 180, autoplay: false });
      out.moves = moved.P.moves;
      await moved.seek(0); const x0 = moved.substrate.object.position.x;
      await moved.seek(1); const x1 = moved.substrate.object.position.x;
      out.slide = x0 - x1;
      out.fit = [moved.fit.size[0], moved.fitAll.size[0], moved.P.envelope[0][0], moved.P.envelope[1][0]];
      const kinds = {}; moved.job.timeline.forEach((e) => { kinds[e.kind] = (kinds[e.kind] || 0) + 1; });
      out.kinds = kinds;
      // the status line names the stage move and the interface finder
      const said = {};
      for (let i = 0; i <= 400; i++) { moved.u = i / 400; moved._apply(0); said[moved._said] = 1; }
      out.said = Object.keys(said).join(" | ");
      moved.dispose();

      // a box given by the page, and no box at all
      const boxed = await PrintLab.player(box(), { script: "LaserPower 50\nScanSpeed 10000\n-6 0 0.2\n6 0 0.2\nWrite\n-6 3 0.2\n6 3 0.2\nWrite\n", height: 180, autoplay: false, box: [[-1, -1, 0], [1, 1, 1.2]] });
      await boxed.seek(1); await boxed.setPhase("developed");
      out.boxed = { sub: boxed.subBox, frame: !!boxed.frame, kept: boxed.developed.stats.keptVolume, washed: boxed.developed.stats.washedParts };
      boxed.dispose();
      const tubes = await PrintLab.player(box(), { script: "LaserPower 50\nScanSpeed 10000\n-2 0 0.2\n2 0 0.2\nWrite\n", height: 180, autoplay: false, box: false });
      await tubes.seek(1); await tubes.setPhase("developed");
      out.tubes = { field: tubes.field, phase: tubes.phase, dose: tubes.chips.dose.disabled, developed: tubes.developed };
      tubes.dispose();
      // a job that exposes nothing
      const empty = await PrintLab.player(box(), { script: "LaserPower 50\nScanSpeed 10000\nMessageOut \"nothing\"\n", height: 180, autoplay: false });
      await empty.seek(1); await empty.setPhase("developed");
      out.empty = { job: !!empty.job, n: empty.P.n, status: empty._said };
      empty.dispose();
      return out;
    });
    check("50 000 segments load in a few seconds (" + Math.round(r.load) + " ms)", r.segments === 50000 && r.load < 6000, r.load);
    check("50 000 segments: one frame costs " + r.apply.toFixed(2) + " ms of JavaScript and the scene has " + r.meshes + " objects", r.apply < 4 && r.meshes < 16 && r.calls < 40, [r.apply, r.meshes, r.calls]);
    check("a job too large for a fine field gets a framed box, and the caption says so", r.sub === true && r.frame && r.resolved !== false && r.box[0] < 30 && /framed box/.test(r.caption) && r.kept > 0, [r.sub, r.frame, r.resolved, r.dims, r.box, r.kept, r.develop]);
    check("a stage move slides the sample under the beam, and what was written stays in view", r.moves === true && Math.abs(r.slide - 20) < 1e-6 && r.fit[0] > 24 && r.fit[2] < -22 && r.fit[3] > 2, [r.moves, r.slide, r.fit]);
    check("the status line names stage moves and the interface finder", /stage moves the sample by 10 µm/.test(r.said) && /finding the interface/.test(r.said) && /writing · line 6/.test(r.said), r.said);
    check("box: [[..], [..]] is used as given; polymer that leaves it counts as attached", r.boxed.sub === true && r.boxed.frame && r.boxed.kept > 0 && r.boxed.washed === 0, r.boxed);
    check("box: false draws tubes only and switches the Dose view off", r.tubes.field === null && r.tubes.phase === "developed" && r.tubes.dose === true, r.tubes);
    check("a job that exposes nothing still gives a picture", r.empty.job && r.empty.n === 0, r.empty);
    check("large jobs: no console errors", errors.length === 0, errors.slice(0, 4));
    await page.close();
  }

  /* ------------------------------------------------------------------ without WebGL --- */
  {
    const page = await browser.newPage({ viewport: { width: 520, height: 520 } }), errors = [];
    watch(page, errors);
    await page.addInitScript(() => {
      const real = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (type) { return /webgl/.test(type) ? null : real.apply(this, arguments); };
    });
    await page.goto("file://" + fixture());
    const r = await page.evaluate(async (LINE) => {
      const d = document.createElement("div"); document.getElementById("main").appendChild(d);
      const p = await PrintLab.player(d, { script: LINE, height: 200 });
      p.play(); await p.seek(0.5); await p.setPhase("developed");
      const card = d.querySelector(".pl-msg:not([hidden]) .pl-card");
      const out = { made: d.firstElementChild.className, webgl: p.stage.webgl, card: card ? card.textContent : null, disabled: p.button.disabled, report: p.report.length, job: !!p.job };
      p.dispose();
      out.gone = d.children.length;
      return out;
    }, LINE);
    check("without WebGL: a note in words instead of the picture, controls off", r.webgl === false && /needs WebGL/.test(r.card || "") && /The job/.test(r.card || "") && r.disabled === true && r.report > 0 && r.job, r);
    check("a target that is not an .animation gets one, and dispose() takes it away", r.made === "animation" && r.gone === 0, r);
    check("without WebGL: no console errors", errors.length === 0, errors.slice(0, 4));
    await page.close();
  }

  /* ------------------------------------------- a job that exposes nothing, and many jobs --- */
  {
    const page = await browser.newPage({ viewport: { width: 760, height: 620 } }), errors = [], warnings = [];
    watch(page, errors);
    page.on("console", (m) => { if (m.type() === "warning" && !/GL Driver Message/.test(m.text())) warnings.push(m.text()); });
    await page.goto("file://" + fixture());
    const r = await page.evaluate(async (LINE) => {
      const main = document.getElementById("main"), out = {};
      const wait = (test, ms) => new Promise((resolve) => { const t0 = performance.now(); (function again() { if (test()) resolve(true); else if (performance.now() - t0 > (ms || 8000)) resolve(false); else setTimeout(again, 20); })(); });
      const box = (id) => { const d = document.createElement("div"); d.className = "animation"; d.id = id; main.appendChild(d); return d; };
      // the starter of lesson 1: two points and no Write
      const idle = await PrintLab.player(box("idle"), { script: "LaserPower 50\nScanSpeed 10000\n-3 0 0.2\n3 0 0.2\n", height: 160, controls: ["play", "time"] });
      await wait(() => /job clock/.test(idle.hudClock.textContent));
      idle.play(); await new Promise((r) => setTimeout(r, 300)); idle.pause();
      out.clock = idle.hudClock.textContent; out.value = idle.slider ? idle.slider.getAttribute("aria-valuetext") : ""; out.small = idle.hudSmall.textContent;
      out.label = idle.canvas.getAttribute("aria-label"); out.role = idle.canvas.getAttribute("role");
      // one player loads job after job: every stage it drops gives its WebGL context back
      const many = await PrintLab.player(box("many"), { script: LINE, height: 120, controls: [] });
      // ... and it keeps its stage from job to job: a new stage would mean a new WebGL context and every shader compiled again
      await wait(() => many.stage && many.stage._shown);
      const first = many.stage, gl = first.renderer.getContext(), counts = [], lists = [];
      // The shader programs the stage holds, by the key under which each is kept. Which of them exist at a moment
      // depends on what has been drawn: the program of the tubes and that of the hardened surface are made when a
      // picture first shows them and given back with the job, and the quality step for slow pictures (at any moment on
      // a busy computer) puts one plain pass, "s3d-copy", in place of the two of the shade in crevices. So every job
      // here is drawn in both views, the step is taken before the first one, and then the whole list must repeat.
      const paint = () => { first._content = true; first._render(); };
      const held = () => first.renderer.info.programs.map((p) => p.name + "|" + p.cacheKey).sort();
      const name = (key) => key.slice(0, key.indexOf("|"));
      paint();
      const had = held();
      first._level = Math.max(1, first._level); paint();
      const step = held();
      out.step = { added: step.filter((k) => had.indexOf(k) < 0).map(name), lost: had.filter((k) => step.indexOf(k) < 0).map(name), copies: step.map(name).filter((k) => k === "s3d-copy").length, early: had.some((k) => name(k) === "s3d-copy") };
      let made = 0; const create = Stage3D.create; Stage3D.create = function () { made++; return create.apply(this, arguments); };
      out.sameStage = true;
      for (let i = 0; i < 18; i++) {
        await many.load(LINE.replace("50", String(40 + i)));
        out.sameStage = out.sameStage && many.stage === first && many.stage.renderer.getContext() === gl;
        paint();
        if (i % 4 === 1) {
          await many.setPhase("developed"); await many.seek(1); paint();
          await wait(() => !(many.stage._trash || []).length, 4000);
          const info = many.stage.renderer.info;
          counts.push([many.stage.scene.children.length, info.programs.length, info.memory.geometries, many.stage._labels.length]);
          lists.push(held());
        }
      }
      Stage3D.create = create;
      out.repeats = lists.map((l) => JSON.stringify(l) === JSON.stringify(lists[0]) && new Set(l).size === l.length);
      out.differ = lists.map((l) => l.filter((k) => lists[0].indexOf(k) < 0).concat(lists[0].filter((k) => l.indexOf(k) < 0)).map(name));
      out.kinds = lists[0].map((k) => name(k) + (/pl-paths/.test(k) ? " pl-paths" : /pl-solid/.test(k) ? " pl-solid" : ""));
      out.made = made; out.counts = counts; out.power = many.job.segments[0].power;
      await wait(() => many.stage && many.stage._shown);
      out.manyAlive = !!many.stage && many.stage.webgl === true && !many.stage.renderer.getContext().isContextLost();
      out.idleAlive = !!idle.stage && idle.stage.webgl === true && !idle.stage.renderer.getContext().isContextLost();
      return out;
    }, LINE);
    check("a job that exposes nothing: the clock reads 0 s, never an exponent", /^job clock 0 s of 0 s$/.test(r.clock) && !/e-\d/.test(r.clock + r.value + r.small), r);
    check("the canvas is a named image that tells the keys", r.role === "img" && /print job/.test(r.label || "") && /Arrow keys turn it/.test(r.label || ""), r.label);
    check("18 jobs loaded one after the other: both players keep their WebGL context", r.manyAlive && r.idleAlive, r);
    check("a new job on the same player uses its stage again: no new stage, the same WebGL context", r.sameStage === true && r.made === 0 && Math.abs(r.power - 57) < 1e-6, [r.sameStage, r.made, r.power]);
    check("job after job nothing piles up on the stage: objects, shader programs, geometries and labels stay the same", r.counts.length >= 4 && r.counts.every((c) => JSON.stringify(c) === JSON.stringify(r.counts[0])) && r.counts[0][1] > 0, r.counts);
    check("... and they are the same shader programs, each held once, with those of the tubes, of the hardened surface and of the quality step among them (" + r.kinds.length + ")",
      r.repeats.length >= 4 && r.repeats.every((x) => x) && ["pl-paths", "pl-solid", "s3d-copy", "s3d-shade", "s3d-combine"].every((k) => r.kinds.filter((x) => x.split(" ").indexOf(k) >= 0).length === 1), [r.kinds, r.differ]);
    check("the quality step for slow pictures adds one shader program and no more: the plain pass, once", r.step.copies === 1 && r.step.lost.length === 0 && r.step.added.join() === (r.step.early ? "" : "s3d-copy"), r.step);
    check("no 'Too many active WebGL contexts' warning, no console errors", !warnings.some((w) => /Too many active WebGL contexts|Stage3D/.test(w)) && errors.length === 0, warnings.concat(errors).slice(0, 4));
    await page.close();
  }

  /* ------------------------------------------- the result line under the picture --- */
  // A page's own result line ([data-verdict], #r-result, #voxel-state) that sits too far below the
  // picture to be seen with it is repeated under the picture; it follows the page's line as it changes.
  {
    const page = await browser.newPage({ viewport: { width: 390, height: 700 } }), errors = [];
    watch(page, errors);
    await page.goto("file://" + fixture());
    const r = await page.evaluate(async (LINE) => {
      const main = document.getElementById("main"), out = {};
      const tick = () => new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res)));
      const make = (id, far, attr) => {
        const d = document.createElement("div"); d.className = "animation"; d.id = id;
        const pad = document.createElement("div"); pad.style.height = far + "px"; d.appendChild(pad);
        const v = document.createElement("span"); v.id = id + "-v"; if (attr) v.setAttribute("data-verdict", ""); v.textContent = "First result of " + id + ".";
        d.appendChild(v); main.appendChild(d); return { box: d, src: v, pad: pad };
      };
      const far = make("far", 900, true), near = make("near", 0, true), off = make("off", 900, true);
      const pFar = await PrintLab.player(far.box, { script: LINE, height: 200, controls: [], autoplay: false });
      const pNear = await PrintLab.player(near.box, { script: LINE, height: 200, controls: [], autoplay: false });
      const pOff = await PrintLab.player(off.box, { script: LINE, height: 200, controls: [], autoplay: false, verdict: false });
      // the picture first, then the spacer, then the page's line (as the modules arrange it)
      [far, near, off].forEach((o) => { o.box.appendChild(o.pad); o.box.appendChild(o.src); });
      await tick();
      const line = (p) => p.view.querySelector(".pl-verdict");
      out.far = { shown: !line(pFar).hidden, text: line(pFar).textContent, aria: line(pFar).getAttribute("aria-hidden") };
      // the marks on the picture (x/y/z, the map of the sample) belong to the canvas, not to the line under it
      out.far.under = parseFloat(pFar.view.style.getPropertyValue("--pl-under")) || 0;
      out.far.axesOnCanvas = pFar.axes.getBoundingClientRect().bottom <= pFar.canvas.getBoundingClientRect().bottom + 0.5 && pFar.axes.getBoundingClientRect().height > 20;
      out.near = { shown: !line(pNear).hidden };
      out.off = { shown: !line(pOff).hidden };
      far.src.textContent = "Second result.";
      await tick(); await tick();
      out.updated = line(pFar).textContent;
      // inside the stage, right under the canvas
      const c = pFar.canvas.getBoundingClientRect(), l = line(pFar).getBoundingClientRect();
      out.under = Math.abs(l.top - c.bottom) < 2 && l.bottom <= pFar.view.getBoundingClientRect().bottom + 0.5;
      pFar.dispose();
      far.src.textContent = "After dispose.";
      await tick();
      out.disposed = !document.querySelector("#far .pl-verdict");
      return out;
    }, LINE);
    check("result line: a page line far below the picture is repeated under the picture, hidden from screen readers", r.far.shown && r.far.text === "First result of far." && r.far.aria === "true", r.far);
    check("result line: it follows the page's line when that changes", r.updated === "Second result.", r.updated);
    check("result line: it sits inside the stage, right under the canvas", r.under === true, r);
    check("result line: not repeated when the page line is close enough to be seen with the picture", r.near.shown === false, r.near);
    check("result line: verdict: false turns it off", r.off.shown === false, r.off);
    check("result line: dispose removes it and stops watching; no console errors", r.disposed && errors.length === 0, errors.slice(0, 4));
    check("result line: the x/y/z mark stays on the picture, above the repeated line", r.far.under > 10 && r.far.axesOnCanvas === true, r.far);
    await page.close();
  }

  /* ----------------------------------- which way is up (every objective glass-down) --- */
  // Since the repair of the print lab every configuration is drawn with the glass at the bottom and z
  // up, in the right-handed frame of the script: dip-in is not mirrored and not seen from below.
  {
    const page = await browser.newPage({ viewport: { width: 760, height: 620 } }), errors = [];
    watch(page, errors);
    await page.goto("file://" + fixture());
    const r = await page.evaluate(async ({ HELIX, LINE }) => {
      const main = document.getElementById("main"), out = { flag: PrintLab.player.GLASS_DOWN, by: {} };
      const box = (id) => { const d = document.createElement("div"); d.className = "animation"; d.id = id; main.appendChild(d); return d; };
      const tick = () => new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res)));
      const players = {};
      for (const objective of ["63x", "63x-dill"]) {
        // (each job as it is written for its machine: InvertZAxis 1 for dip-in, nothing for oil immersion)
        const p = players[objective] = await PrintLab.player(box("h-" + objective), { script: (objective === "63x-dill" ? "InvertZAxis 1\n" : "") + HELIX, objective: objective, height: 240, autoplay: false, phase: "developed" });
        await p.setPhase("developed"); await tick();
        const st = p.stage, T = st.THREE, P = p.P, cam = st.camera.position, o = out.by[objective] = {};
        o.flip = p.flip; o.elevation = st.view.elevation; o.eyeAbove = cam.z > 0;
        o.from = p.laser.dir;                                   // 1: the light cone comes from above
        // what is drawn: the ends of the segments as the line batch holds them, moved as the batch is moved
        const world = p.paths.object.matrixWorld, at = (k, X) => new T.Vector3(X[3 * k], X[3 * k + 1], X[3 * k + 2]).applyMatrix4(world);
        const px = (v) => { const s = st.project([v.x, v.y, v.z]); return [s.x, -s.y]; };      // y up
        let zMin = Infinity, zMax = -Infinity;
        for (let k = 0; k < P.n; k++) { zMin = Math.min(zMin, at(k, P.A).z, at(k, P.B).z); zMax = Math.max(zMax, at(k, P.A).z, at(k, P.B).z); }
        o.z = [zMin, zMax];
        // the glass: a slab below z = 0, and below the part in the picture
        const slab = new T.Box3().setFromObject(p.substrate.object), liquid = new T.Box3().setFromObject(p.liquid.object);
        o.slab = [slab.min.z, slab.max.z]; o.liquid = [liquid.min.z, liquid.max.z];
        const c = p.sampleCentre, foot = st.project([c[0], c[1], 0]), head = st.project([c[0], c[1], zMax]);
        o.glassBelowOnScreen = foot.y - head.y;                  // pixels: the top of the part is higher in the picture
        // the turning sense on screen, at the strand nearest to the eye: the axis points up the
        // picture; a right-handed helix then runs from the lower left to the upper right in front
        const crosses = [];
        for (let k = 0; k < P.n; k++) {
          const a = at(k, P.A), b = at(k, P.B), m = a.clone().add(b).multiplyScalar(0.5);
          const near = ((m.x - c[0]) * (cam.x - c[0]) + (m.y - c[1]) * (cam.y - c[1])) / (Math.hypot(m.x - c[0], m.y - c[1]) * Math.hypot(cam.x - c[0], cam.y - c[1]));
          if (near < 0.9) continue;
          const A = px(a), B = px(b), X0 = px(new T.Vector3(c[0], c[1], a.z)), X1 = px(new T.Vector3(c[0], c[1], a.z + 1));
          const up = [X1[0] - X0[0], X1[1] - X0[1]], run = [B[0] - A[0], B[1] - A[1]];
          crosses.push((up[0] * run[1] - up[1] * run[0]) / (Math.hypot(up[0], up[1]) * Math.hypot(run[0], run[1])));
        }
        o.crosses = [crosses.length, Math.min.apply(null, crosses), Math.max.apply(null, crosses)];
        // nothing in the scene is mirrored: no object with a negative scale
        o.mirrored = 0;
        st.scene.traverse((node) => { if (node.matrixWorld.determinant() < 0) o.mirrored++; });
        // the script's own frame in the scene: the angle of the helix grows with z (right-handed)
        let turn = 0;
        for (let k = 0; k < P.n; k++) turn += (P.A[3 * k] * P.B[3 * k + 1] - P.A[3 * k + 1] * P.B[3 * k]) * Math.sign(P.B[3 * k + 2] - P.A[3 * k + 2]);
        o.turn = turn;
        o.caption = p.caption.textContent;
        // the word "glass" on the slab in all three views, and the x/y/z mark
        o.glass = [];
        for (const mode of ["write", "dose", "developed"]) {
          await p.setPhase(mode); await tick();
          const n = p.glassLabel && p.glassLabel.node;
          o.glass.push(!!n && n.textContent === "glass" && p.glassLabel.visible && n.style.display !== "none" && st.project([p.glassLabel.point.x, p.glassLabel.point.y, p.glassLabel.point.z]).visible && p.glassLabel.point.z <= 0);
        }
        const arm = (i) => [+p.axis[i].line.getAttribute("x2"), +p.axis[i].line.getAttribute("y2")];       // SVG: y down
        const ax = arm(0), ay = arm(1), az = arm(2);
        o.axes = { shown: !p.axes.hasAttribute("hidden"), names: p.axis.map((a) => a.text.textContent).join(""), zUp: az[1] < -5 && Math.abs(az[0]) < 2,
          rightHanded: ax[0] * ay[1] - ax[1] * ay[0] < 0, onCanvas: p.axes.getBoundingClientRect().bottom <= p.canvas.getBoundingClientRect().bottom + 0.5 };
        // the arm for x lies along the picture of the x axis itself
        const s0 = st.project([c[0], c[1], 0]), s1 = st.project([c[0] + 1, c[1], 0]), dx = [s1.x - s0.x, s1.y - s0.y];
        o.axes.xTrue = (ax[0] * dx[0] + ax[1] * dx[1]) / (Math.hypot(ax[0], ax[1]) * Math.hypot(dx[0], dx[1]));
        o.label = p.canvas.getAttribute("aria-label");
      }
      // a page written for the hanging picture of before may still ask for a view from below: it gets the same angle from above
      const old = await PrintLab.player(box("old"), { script: "InvertZAxis 1\n" + LINE, objective: "63x-dill", height: 160, autoplay: false, view: { azimuth: 30, elevation: -25 } });
      out.old = [old.stage.goal.azimuth, old.stage.goal.elevation, old.stage.home.elevation];
      // ... and the angle the visitor has chosen is kept from job to job, between the two 63x objectives as well
      old.stage.setView({ azimuth: 50, elevation: 40 }, true);
      await old.load(LINE, { objective: "63x", view: null });
      out.kept = [old.stage.goal.azimuth, old.stage.goal.elevation, old.flip];
      return out;
    }, { HELIX, LINE });
    const oil = r.by["63x"], dip = r.by["63x-dill"];
    check("glass down: PrintLab.player.GLASS_DOWN is true; player.flip still says \"dip-in\"", r.flag === true && oil.flip === false && dip.flip === true, [r.flag, oil.flip, dip.flip]);
    check("glass down: the same job has the same heights in the scene with both 63x objectives, all above the glass",
      oil.z[0] > 0 && Math.abs(oil.z[0] - dip.z[0]) < 1e-6 && Math.abs(oil.z[1] - dip.z[1]) < 1e-6 && oil.z[1] > 4, [oil.z, dip.z]);
    check("glass down, dip-in: the glass slab lies below z = 0, the resist above it, and the glass is below the part in the picture",
      dip.slab[1] < 0.01 && dip.slab[0] < -0.1 && dip.liquid[0] >= -1e-6 && dip.glassBelowOnScreen > 40 && dip.eyeAbove && dip.elevation > 0, dip);      // (the grid on the glass is drawn a hair above it)
    check("glass down, oil immersion: the same (glass below, eye above)", oil.slab[1] < 0.01 && oil.slab[0] < -0.1 && oil.glassBelowOnScreen > 40 && oil.eyeAbove && oil.elevation > 0, oil);
    check("the light cone comes from above for dip-in and from below, through the glass, for oil immersion", dip.from === 1 && oil.from === -1, [dip.from, oil.from]);
    check("a right-handed helix turns the same way on screen with both 63x objectives, and that way is right-handed",
      oil.crosses[0] > 3 && dip.crosses[0] > 3 && oil.crosses[2] < -0.05 && dip.crosses[2] < -0.05 && oil.turn > 0 && dip.turn > 0, [oil.crosses, dip.crosses, oil.turn, dip.turn]);
    check("nothing in the scene is mirrored (no negative scale), dip-in included", oil.mirrored === 0 && dip.mirrored === 0, [oil.mirrored, dip.mirrored]);
    const NOTE = "Dip-in: on the machine this hangs under the glass with the objective below it. Drawn here glass-down, as you look at the sample after development.";
    check("the caption says once how a dip-in sample hangs on the machine; an oil picture does not say it",
      dip.caption.split(NOTE).length === 2 && oil.caption.indexOf("Dip-in:") < 0 && !/glass is at the top|hangs from the glass/.test(dip.caption + oil.caption), dip.caption);
    check("the glass carries the word \"glass\" in all three views, on the slab", oil.glass.every(Boolean) && dip.glass.every(Boolean) && oil.glass.length === 3, [oil.glass, dip.glass]);
    check("the x/y/z mark: shown on the picture, z up, right-handed, x along the x of the scene, for both objectives",
      [oil, dip].every((o) => o.axes.shown && o.axes.names === "xyz" && o.axes.zUp && o.axes.rightHanded && o.axes.xTrue > 0.98 && o.axes.onCanvas), [oil.axes, dip.axes]);
    check("the description of the picture says where the glass is", /glass is at the bottom and z points up/.test(dip.label || ""), dip.label);
    check("a stored view from below (elevation -25) becomes the same angle from above", r.old[0] === 30 && r.old[1] === 25 && r.old[2] === 25, r.old);
    check("the visitor's own angle is kept when the objective changes between oil and dip-in", r.kept[0] === 50 && r.kept[1] === 40 && r.kept[2] === false, r.kept);
    check("which way is up: no console errors", errors.length === 0, errors.slice(0, 4));
    await page.close();
  }

  /* ------------------------------------------------ what the eye sees in the picture --- */
  // Exposures inside the glass, the shadow of what washed away, the glow behind the focus, the words
  // about the playback and the z-drive, the zoom buttons and the map of the sample.
  {
    const page = await browser.newPage({ viewport: { width: 760, height: 620 } }), errors = [];
    watch(page, errors);
    await page.goto("file://" + fixture());
    const r = await page.evaluate(async ({ LINE, FLOATING }) => {
      const main = document.getElementById("main"), out = {};
      const box = (id) => { const d = document.createElement("div"); d.className = "animation"; d.id = id; main.appendChild(d); return d; };
      const tick = () => new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res)));
      // the picture as it is now, as pixels: drawn and read in one task, on the dark ground the page gives it
      // (the canvas itself is clear where nothing is drawn)
      const shot = (p) => {
        const st = p.stage; st._content = true; st._render();
        const c = document.createElement("canvas"); c.width = st.canvas.width; c.height = st.canvas.height;
        const g = c.getContext("2d"); g.fillStyle = "#0c111c"; g.fillRect(0, 0, c.width, c.height); g.drawImage(st.canvas, 0, 0);
        return g.getImageData(0, 0, c.width, c.height);
      };
      const differ = (a, b) => {       // how many pixels differ clearly; -1: the pictures have different sizes
        if (a.width !== b.width || a.height !== b.height) return -1;
        let n = 0;
        for (let i = 0; i < a.data.length; i += 4) if (Math.abs(a.data[i] - b.data[i]) + Math.abs(a.data[i + 1] - b.data[i + 1]) + Math.abs(a.data[i + 2] - b.data[i + 2]) > 30) n++;
        return n;
      };
      const sayings = (p, steps) => { const said = []; for (let i = 0; i <= steps; i++) { p.u = i / steps; p._apply(0); if (said.indexOf(p._said) < 0) said.push(p._said); } return said; };

      // ---- a line wholly inside the glass, and one above it
      const SUNK = "LaserPower 50\nScanSpeed 10000\n-3 0 -1\n3 0 -1\nWrite\n";
      const sunk = await PrintLab.player(box("sunk"), { script: SUNK, height: 220, autoplay: false });
      const above = await PrintLab.player(box("above"), { script: LINE, height: 160, autoplay: false });
      out.sunk = { n: sunk.P.n, sunk: sunk.P.sunk, glass: sunk.P.glass[0], deep: sunk.P.deep, below: sunk.below, bottom: sunk.fit.target[2] - sunk.fit.size[1] / 2, slab: sunk.slab.thick,
        trace: !!sunk.paths._trace, passes: sunk.paths.object.children.length, key: sunk.hudKey.textContent, said: sayings(sunk, 40).join(" | "),
        focus: [sunk.P.vox[0], 2 * sunk.P.dim[0]], width: sunk.job.segments[0].width };
      out.above = { sunk: above.P.sunk, deep: above.P.deep, below: above.below, trace: !!above.paths._trace, passes: above.paths.object.children.length, key: above.hudKey.textContent, said: sayings(above, 40).join(" | ") };
      // the dashes are drawn: the picture with the pass for the glass differs from the one without it
      sunk.u = 1; sunk._apply(0);
      const withTrace = shot(sunk); sunk.paths.object.children[0].visible = false;
      const noTrace = shot(sunk); sunk.paths.object.children[0].visible = true;
      out.sunk.dashes = differ(withTrace, noTrace);
      // ... and the tubes themselves draw nothing below the surface
      sunk.paths.object.children[0].visible = false; const a0 = shot(sunk); sunk.paths.object.visible = false; const a1 = shot(sunk);
      sunk.paths.object.visible = true; sunk.paths.object.children[0].visible = true;
      out.sunk.tube = differ(a0, a1);
      sunk.dispose(); above.dispose();

      // ---- a line that washes away throws no shadow in the Developed view
      const loose = await PrintLab.player(box("loose"), { script: FLOATING, height: 220, autoplay: false, phase: "developed" });
      await loose.setPhase("developed"); await tick();
      loose._apply(0);
      const tubes = loose.paths.object, un = loose.paths.uniforms;
      const s0 = shot(loose); tubes.castShadow = false; const s1 = shot(loose); tubes.castShadow = true;
      out.shadow = { washed: loose.developed.stats.washedParts, kept: loose.developed.stats.keptVolume, cast: [true, loose.iso.object.castShadow], boxOn: un.uBoxOn.value, differs: differ(s0, s1) };
      // the control: without the rule of the box the tube is drawn and throws its shadow, so the method sees a shadow when there is one
      un.uBoxOn.value = 0; un.uWash.value = 0;
      loose.paths.material.visible = true;       // (the player does not draw the batch at all when the dose surface replaces every tube)
      const c0 = shot(loose); tubes.castShadow = false; const c1 = shot(loose); tubes.castShadow = true;
      out.shadow.control = differ(c0, c1);
      loose.dispose();

      // ---- the glow follows time and the size of the focus, not the length of the segment
      const LONG = "LaserPower 50\nScanSpeed 10000\n-50 0 0.2\n50 0 0.2\nWrite\n";
      const long = await PrintLab.player(box("long"), { script: LONG, height: 200, autoplay: false, labels: false });
      await long.seek(0.8); await tick();
      long._apply(0);
      const st = long.stage, e0 = st.project([-50, 0, 0.2]), e1 = st.project([30, 0, 0.2]);     // the written part of the line in the picture
      const run = Math.hypot(e1.x - e0.x, e1.y - e0.y), ux = (e1.x - e0.x) / run, uy = (e1.y - e0.y) / run;
      const hotLength = () => {        // along how many pixels of the written line the picture is white-hot
        long.laser.show(false);        // (the focus itself is hidden: only what the written line still glows)
        const img = shot(long), f = long.canvas.clientWidth / img.width, seen = new Uint8Array(Math.ceil(run) + 40);
        for (let i = 0, k = 0; i < img.data.length; i += 4, k++) {
          if (!(img.data[i] > 235 && img.data[i + 1] > 200 && img.data[i + 2] > 200)) continue;
          const x = (k % img.width + 0.5) * f - e0.x, y = (Math.floor(k / img.width) + 0.5) * f - e0.y, along = x * ux + y * uy, off = Math.abs(x * uy - y * ux);
          if (off < 6 && along > -20 && along < run + 20) seen[Math.round(along) + 20] = 1;
        }
        let n = 0; for (let x = 0; x < seen.length; x++) n += seen[x];
        return n;
      };
      out.glow = { line: run, hot: hotLength(), tail: long.paths.uniforms.uTail.value };
      // the control: without the limit in line widths the glow lasts its time, as far as the focus went in it
      long.paths.uniforms.uTail.value = 1e6; long.paths.uniforms.uHot.value = 0.5;
      out.glow.control = hotLength();
      long.paths.uniforms.uTail.value = out.glow.tail;
      long._apply(0);
      out.glow.voxel = [long._voxel[0], long._voxel[1], long.job.segments[0].width, long.job.segments[0].height, long.laser.voxel[0], long.laser.voxel[1]];
      out.cone = { beam: long.laser.beam, length: long.laser.length, reach: long.reach, width: long.fit.size[0] };

      // ---- the playback: the factor against the machine, and the name of the control
      out.pace = { slow: long.hudPace.textContent };
      long.dispose();
      const one = await PrintLab.player(box("one"), { script: LINE, height: 160, autoplay: false, controls: ["play", "time", "views", "speed"] });
      one._apply(0); out.pace.line = one.hudPace.textContent; out.pace.D = one.D; out.pace.duration = one.job.duration;
      one.select.value = "4"; one.select.dispatchEvent(new Event("change", { bubbles: true })); one._apply(0);
      out.pace.fast4 = one.hudPace.textContent;
      one.select.value = "1"; one.select.dispatchEvent(new Event("change", { bubbles: true }));
      out.pace.names = Array.from(one.controls.querySelectorAll("label")).map((l) => (l.querySelector("span") || {}).textContent + ": " + (l.title || ""));
      const wait = await PrintLab.player(box("wait"), { script: "LaserPower 50\nScanSpeed 10000\n-3 0 0.2\n3 0 0.2\nWrite\nWait 60\n-3 1 0.2\n3 1 0.2\nWrite\n", height: 160, autoplay: false });
      wait._apply(0); out.pace.wait = wait.hudPace.textContent; out.pace.waitJob = wait.job.duration;
      wait.dispose();

      // ---- zoom: three buttons on the picture and a line of hint
      await tick();
      const zb = one.zoomButtons, z = () => one.stage.goal.zoom;
      out.zoom = { names: zb.map((b) => b.getAttribute("aria-label")), inside: zb.every((b) => one.view.contains(b) && b.tabIndex >= 0 && b.type === "button"), z0: z() };
      // the hint is no line of the caption, and a picture as low as this one has no room for it
      out.zoom.hintInCaption = !!one.caption.querySelector(".pl-hint") || /to zoom|double-click/.test(one.caption.textContent);
      out.zoom.hintLow = [one.root.classList.contains("pl-low"), one.hudHint.getBoundingClientRect().height];
      zb[0].click(); out.zoom.z1 = z(); zb[0].click(); out.zoom.z2 = z(); zb[1].click(); out.zoom.z3 = z();
      one.stage.setView({ azimuth: 80 }, true); zb[2].click(); out.zoom.reset = [z(), one.stage.goal.azimuth, one.stage.home.azimuth];
      for (let i = 0; i < 30; i++) zb[0].click(); out.zoom.max = [z(), one.stage.orbit.maxZoom];
      zb[2].click();
      // in a low picture the buttons lie in a row, clear of the x/y/z mark and inside the picture
      const zr = zb[0].parentNode.getBoundingClientRect(), ar = one.axes.getBoundingClientRect(), cr = one.canvas.getBoundingClientRect();
      out.zoom.clear = (zr.bottom <= ar.top || zr.left >= ar.right || zr.right <= ar.left) && zr.top >= cr.top && zr.right <= cr.right && zr.bottom <= cr.bottom && zr.width > 2 * zr.height;
      // a narrow picture has its scale bar at the top right: the buttons stand under it, with a gap that keeps them apart
      const bar = (p) => p.root.querySelector(".s3d-bar").getBoundingClientRect();
      out.zoom.underBarLow = zr.top - bar(one).bottom;
      const tall = await PrintLab.player(box("tall"), { script: LINE, height: 320, autoplay: false });
      await tick();
      // the hint: a line on the picture, above the status line, until the visitor takes hold of the picture
      const hr = tall.hudHint.getBoundingClientRect(), sr = tall.root.querySelector(".s3d-status").getBoundingClientRect();
      out.zoom.hint = tall.hudHint.textContent; out.zoom.hintOnPicture = tall.view.contains(tall.hudHint) && hr.height > 0 && hr.bottom <= sr.top;
      const tr = tall.zoomButtons[0].parentNode.getBoundingClientRect(), ta = tall.axes.getBoundingClientRect(), tb = bar(tall);
      out.zoom.narrow = { narrow: tall.root.classList.contains("pl-narrow"), low: tall.root.classList.contains("pl-low"), barAtTop: tb.top - tall.canvas.getBoundingClientRect().top < 40,
        gap: tr.top - tb.bottom, row: tr.width > 2 * tr.height, clearOfMark: tr.bottom <= ta.top, overlapX: tr.left < tb.right && tr.right > tb.left };
      tall.zoomButtons[0].click(); out.zoom.hintAfter = tall.hudHint.textContent + "|" + tall.hudHint.getBoundingClientRect().height;
      tall.dispose();
      await one.load("LaserPower 50\n0 0 0\n5 0 0\nWritte\n");
      out.zoom.offOnError = zb.every((b) => b.disabled);
      one.dispose();

      // ---- the z-drive in words: the number the script wrote, and the way in the picture
      await PrintLab.player(box("z"), { script: LINE, height: 120, controls: [] }).then((p) => p.dispose());     // (GWL is loaded now)
      const ZJOB = "InvertZAxis 0\nFindInterfaceAt 0\nLaserPower 50\nScanSpeed 10000\n-1 0 0\n1 0 0\nWrite\nAddZDrivePosition 0.5\n-1 0 0\n1 0 0\nWrite\nAddZDrivePosition -1.5\n-1 0 0\n1 0 0\nWrite\n";
      const result = GWL.run(ZJOB, { machine: { referencePowerMw: 50, configuration: "dip-in" } });
      out.z = { events: result.events.filter((e) => e.type === "zdrive").map((e) => ({ by: e.by, written: e.written, away: e.away })) };
      const zp = await PrintLab.player(box("zp"), { job: result, objective: "63x-dill", height: 200, autoplay: false });
      out.z.said = sayings(zp, 600).filter((s) => /z-drive/.test(s));
      out.z.glass = Array.from(zp.P.glass);
      // an interpreter that does not give `written` and `away`: the words come from `by`
      const bare = JSON.parse(JSON.stringify(result));
      bare.events.forEach((e) => { if (e.type === "zdrive") { delete e.written; delete e.away; } });
      await zp.load(bare, { objective: "63x-dill" });
      out.z.bare = sayings(zp, 600).filter((s) => /z-drive/.test(s));
      zp.dispose();

      // ---- a job whose picture stays with the beam while the stage carries the sample away: a map of the sample
      const far = await PrintLab.player(box("far"), { script: "LaserPower 50\nScanSpeed 10000\nfor $k = 0 to 2\n  -1 0 0.2\n  1 0 0.2\n  Write\n  MoveStageX 30\n  FindInterfaceAt 0\nend\n", height: 220, autoplay: false });
      const rects = () => Array.from(far.mapBox.querySelectorAll("rect")).map((n) => n.getAttribute("class") || "-").join(" ");
      out.map = { stays: far.fit !== far.fitAll, shown: !far.mapBox.hidden, hiddenFromReaders: far.mapBox.getAttribute("aria-hidden") };
      far.u = 0; far._apply(0); out.map.start = rects(); const x0 = +far.mapDot.getAttribute("cx");
      far.u = 0.5; far._apply(0); out.map.half = rects();
      far.u = 1; far._apply(0); out.map.end = rects(); out.map.travel = +far.mapDot.getAttribute("cx") - x0;
      out.map.onCanvas = far.mapBox.getBoundingClientRect().bottom <= far.canvas.getBoundingClientRect().bottom && far.mapBox.getBoundingClientRect().height > 20;
      await far.setPhase("developed"); far._apply(0);
      out.map.developed = far.mapBox.hidden;
      far.dispose();
      const near = await PrintLab.player(box("near"), { script: "LaserPower 50\nScanSpeed 10000\nfor $k = 0 to 2\n  -2 0 0.2\n  2 0 0.2\n  Write\n  MoveStageX 10\n  FindInterfaceAt 0\nend\n", height: 160, autoplay: false });
      out.map.near = near.mapBox.hidden;
      near.dispose();
      return out;
    }, { LINE, FLOATING });
    check("in the glass: a line wholly below the surface is known as such (" + r.sunk.deep.toFixed(2) + " µm deep); a line above it is not",
      r.sunk.n === 1 && r.sunk.sunk === 1 && r.sunk.glass === 1 && r.sunk.deep > 1 && r.above.sunk === 0 && r.above.deep === 0, [r.sunk, r.above]);
    check("in the glass: the status line says so while it is written and at the end",
      /writing · line 5 · 50 % · 10000 µm\/s · inside the glass: nothing hardens here/.test(r.sunk.said) && /written: 1 segment, all inside the glass: nothing hardened/.test(r.sunk.said) &&
      !/inside the glass/.test(r.above.said) && /written: 1 segment, still in the liquid/.test(r.above.said), [r.sunk.said, r.above.said]);
    check("in the glass: the camera fit and the glass slab reach down to the path, and the key explains the dashes",
      r.sunk.below >= r.sunk.deep && r.sunk.bottom <= -r.sunk.deep && r.sunk.slab >= r.sunk.deep && /inside the glass: nothing hardens/.test(r.sunk.key) && r.above.below === 0 && !/inside the glass/.test(r.above.key), [r.sunk, r.above]);
    check("in the glass: the path is drawn by a pass of its own (faint dashes, " + r.sunk.dashes + " pixels), the tubes draw nothing there; a job above the glass has no such pass",
      r.sunk.trace && r.sunk.passes === 1 && r.sunk.dashes > 15 && r.sunk.tube === 0 && !r.above.trace && r.above.passes === 0, [r.sunk, r.above]);
    check("in the glass: the dashes are thin, the focus keeps the size the line would have", r.sunk.focus[0] > 1.5 * r.sunk.focus[1] && Math.abs(r.sunk.focus[0] - r.sunk.width) < 1e-6, r.sunk.focus);
    check("a line that washed away throws no shadow in the Developed view (" + r.shadow.differs + " pixels differ with its shadow off; the control sees " + r.shadow.control + ")",
      r.shadow.washed === 1 && r.shadow.kept === 0 && r.shadow.boxOn === 1 && r.shadow.differs === 0 && r.shadow.control > 40, r.shadow);
    check("the glow behind the focus is a spot, not a rod: " + r.glow.hot.toFixed(1) + " px on a line of " + Math.round(r.glow.line) + " px (without the limit: " + r.glow.control.toFixed(1) + " px)",
      r.glow.line > 100 && r.glow.hot < 0.04 * r.glow.line && r.glow.control > 0.08 * r.glow.line && r.glow.tail === 3, r.glow);
    check("the focus is drawn with the width and height of the line it writes",
      Math.abs(r.glow.voxel[0] - r.glow.voxel[2]) < 1e-6 && Math.abs(r.glow.voxel[1] - r.glow.voxel[3]) < 1e-6 && Math.abs(r.glow.voxel[4] - r.glow.voxel[2]) < 1e-6 && Math.abs(r.glow.voxel[5] - r.glow.voxel[3]) < 1e-6, r.glow.voxel);
    check("the light cone is faint and ends inside the picture", r.cone.beam <= 1.2 && r.cone.length === r.cone.reach && r.cone.length < r.cone.width, r.cone);
    check("playback: the picture says the factor against the machine (" + r.pace.line + "; " + r.pace.wait + ")",
      /^shown 6700× slower than real time$/.test(r.pace.line) && /^shown 1700× slower than real time$/.test(r.pace.fast4) && /^shown 1[0-9]× faster than real time$/.test(r.pace.wait) && /^shown \d+× slower than real time$/.test(r.pace.slow), r.pace);
    check("playback: the control is called Playback, and the slider says that jumps and stage moves are shortened",
      r.pace.names.some((n) => /^Playback: How fast the job is played/.test(n)) && r.pace.names.some((n) => /jumps with the laser off, stage moves, the interface finder and waiting are shortened/.test(n)) && !r.pace.names.some((n) => /^Speed/.test(n)), r.pace.names);
    check("zoom: three buttons on the picture (in, out, reset), reachable with the keyboard",
      r.zoom.names.join("|") === "Zoom in|Zoom out|Reset the view" && r.zoom.inside && r.zoom.z0 === 1, r.zoom);
    check("zoom: + and − change the zoom by a quarter, within the limits of the stage; reset goes back to the first view",
      Math.abs(r.zoom.z1 - 1.25) < 1e-9 && Math.abs(r.zoom.z2 - 1.5625) < 1e-9 && Math.abs(r.zoom.z3 - 1.25) < 1e-9 && r.zoom.reset[0] === 1 && r.zoom.reset[1] === r.zoom.reset[2] && r.zoom.max[0] === r.zoom.max[1], r.zoom);
    // (changed on purpose: the hint was a line of the caption, which pushed a page's own result line out of the window; it is a line on the picture now)
    check("zoom: one line of hint on the picture until the visitor takes hold of it, none in the caption and none in a low picture; the buttons are off while an error is shown",
      r.zoom.hint === "drag to turn · wheel or pinch to zoom · double-click to reset" && r.zoom.hintOnPicture && !r.zoom.hintInCaption && r.zoom.hintAfter === "|0" &&
      r.zoom.hintLow[0] === true && r.zoom.hintLow[1] === 0 && r.zoom.offOnError, r.zoom);
    check("zoom: in a narrow picture the buttons stand " + r.zoom.narrow.gap + " px under the scale bar, not right on it; in a narrow and low one " + r.zoom.underBarLow + " px",
      r.zoom.narrow.narrow && !r.zoom.narrow.low && r.zoom.narrow.barAtTop && r.zoom.narrow.overlapX && r.zoom.narrow.gap >= 10 && r.zoom.narrow.row && r.zoom.narrow.clearOfMark && r.zoom.underBarLow >= 4, r.zoom);
    check("zoom: in a low picture the buttons lie in a row, inside the picture and clear of the x/y/z mark", r.zoom.clear === true, r.zoom);
    // the interpreter's part: with InvertZAxis 0 on a dip-in objective the axis is turned, +0.5 leads into the glass
    check("z-drive (interface of the interpreter): the events carry written and away", r.z.events.length === 2 && r.z.events[0].written === 0.5 && r.z.events[0].away === false && r.z.events[1].written === -1.5 && r.z.events[1].away === true, r.z.events);
    check("z-drive: the status gives the number the script wrote and the direction in words",
      r.z.said.length === 2 && /^z-drive: 0\.5 µm deeper into the glass \(script: 0\.5\) · line 8$/.test(r.z.said[0]) && /^z-drive: 1\.5 µm away from the glass \(script: -1\.5\) · line 12$/.test(r.z.said[1]) && r.z.glass.join("") === "010", r.z);
    check("z-drive: events without written and away are read from by",
      r.z.bare.length === 2 && /^z-drive: 0\.5 µm deeper into the glass · line 8$/.test(r.z.bare[0]) && /^z-drive: 1\.5 µm away from the glass · line 12$/.test(r.z.bare[1]), r.z.bare);
    check("a stage move that carries the sample out of the picture: a map of the whole sample shows what is written and where the beam is",
      r.map.stays && r.map.shown && r.map.hiddenFromReaders === "true" && r.map.start === "now - -" && r.map.half === "done now -" && r.map.end === "done done now" && Math.abs(r.map.travel - 60) < 1e-6 && r.map.onCanvas, r.map);
    check("the map goes in the Developed view (which shows the whole sample) and is not made when everything stays in view", r.map.developed === true && r.map.near === true, r.map);
    check("what the eye sees: no console errors", errors.length === 0, errors.slice(0, 4));
    await page.close();
  }

  /* ------------------------- what stays: the page's result, thin lines, the detail view --- */
  {
    const page = await browser.newPage({ viewport: { width: 760, height: 620 } }), errors = [];
    watch(page, errors);
    await page.goto("file://" + fixture());
    const r = await page.evaluate(async ({ LINE }) => {
      const main = document.getElementById("main"), out = {};
      const box = (id) => { const d = document.createElement("div"); d.className = "animation"; d.id = id; main.appendChild(d); return d; };
      const tick = () => new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res)));
      const said = (p) => (p.root.querySelector(".s3d-status") || {}).textContent || "";
      const settled = async (p) => { await p.seek(1); await tick(); return said(p); };       // the whole job, its result worked out
      const fates = (p) => Array.from(p.P.kind).filter((v, i) => i % 2 === 1).join("");      // per exposure: 1 = drawn as washed away
      const own = (p) => ({ kept: p.developed.stats.keptVolume, washed: p.developed.stats.washedVolume, parts: p.developed.stats.washedParts });
      const shot = (p) => {
        const st = p.stage; st._content = true; st._render();
        const c = document.createElement("canvas"); c.width = st.canvas.width; c.height = st.canvas.height;
        const g = c.getContext("2d"); g.fillStyle = "#0c111c"; g.fillRect(0, 0, c.width, c.height); g.drawImage(st.canvas, 0, 0);
        return g.getImageData(0, 0, c.width, c.height);
      };
      const differ = (a, b) => { let n = 0; for (let i = 0; i < a.data.length; i += 4) if (Math.abs(a.data[i] - b.data[i]) + Math.abs(a.data[i + 1] - b.data[i + 1]) + Math.abs(a.data[i + 2] - b.data[i + 2]) > 30) n++; return n; };
      const tubesSeen = (p) => { p._apply(0); const a = shot(p); p.paths.object.visible = false; const b = shot(p); p.paths.object.visible = true; return differ(a, b); };
      // What a page finds when it studies a job itself: one dose field, one development (as the lab does).
      const study = (job) => {
        const f = PrintSim.field(job, { box: job.fieldBox, maxCells: 1200000, maxSide: 400 });
        f.addUntil(Infinity, Infinity);
        const dev = PrintSim.develop(f, {}), nx = f.dims[0], ny = f.dims[1], nz = f.dims[2], kept = dev.kept;
        return { keptVolume: dev.stats.keptVolume, washedVolume: dev.stats.washedVolume, washedParts: dev.stats.washedParts, resolved: f.resolved !== false, fates: null,
          keptAt: (x, y, z) => {
            const i = Math.round((x - f.box[0][0]) / f.cell[0]), j = Math.round((y - f.box[0][1]) / f.cell[1]), k = Math.round((z - f.box[0][2]) / f.cell[2]);
            for (let c = -1; c <= 1; c++) for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
              const ii = i + a, jj = j + b, kk = k + c;
              if (ii >= 0 && jj >= 0 && kk >= 0 && ii < nx && jj < ny && kk < nz && kept[ii + nx * (jj + ny * kk)] > 0) return true;
            }
            return false;
          } };
      };

      // ---- the numbers under the picture: the player's own, then the page's
      const BRIDGE = "LaserPower 50\nScanSpeed 10000\n-2 -1 0\n-2 -1 1.5\nWrite\n2 -1 0\n2 -1 1.5\nWrite\n-2.5 -1 1.5\n2.5 -1 1.5\nWrite\n-2.5 1 1.5\n2.5 1 1.5\nWrite\n";
      const a = await PrintLab.player(box("a"), { script: BRIDGE, height: 200, autoplay: false });
      await a.setPhase("developed");
      out.own = { said: await settled(a), fates: fates(a), sub: a.subBox, outcome: a.outcome };
      a.setOutcome({ keptVolume: 1.234, washedVolume: 0.5, washedParts: 3, resolved: true, fates: null, keptAt: null });
      out.page = { atOnce: said(a), said: await settled(a) };
      a.setOutcome({ keptVolume: 0.61, washedVolume: 0.44, washedParts: 1, resolved: true, fates: new Uint8Array([1, 1, 1, 0]), keptAt: null });
      out.fates = { atOnce: fates(a), said: await settled(a) };
      a.setOutcome({ keptVolume: 0.61, washedVolume: 0.44, washedParts: 1, resolved: true, fates: new Uint8Array([0, 0]), keptAt: null });
      await settled(a); out.fates.wrongLength = fates(a);
      // a page whose field cannot follow the lines: an estimate, no verdict, and its keptAt is not taken
      a.setOutcome({ keptVolume: 0.61, washedVolume: 0, washedParts: 5, resolved: false, fates: null, keptAt: () => false });
      out.estimate = { said: await settled(a), fates: fates(a), kept: own(a).kept };
      a.setOutcome({ keptVolume: 0, washedVolume: 0, washedParts: 0, resolved: false, fates: null, keptAt: null });
      out.estimate.none = await settled(a);
      // the page is still working
      a.setOutcome({ pending: true });
      out.pending = await settled(a);
      // an outcome that names another job is not used; null returns to the player's own numbers
      a.setOutcome({ job: { segments: [] }, keptVolume: 99, washedVolume: 0, washedParts: 0, resolved: true, fates: null, keptAt: null });
      out.other = await settled(a);
      a.setOutcome({ keptVolume: 99, washedVolume: 0, washedParts: 0, resolved: true, fates: null, keptAt: null });
      out.ninetyNine = await settled(a);
      out.chained = a.setOutcome(null) === a;
      out.back = { said: await settled(a), fates: fates(a) };
      // load() forgets what was found out about the job before
      a.setOutcome({ keptVolume: 99, washedVolume: 0, washedParts: 0, resolved: true, fates: null, keptAt: null });
      await a.load(LINE); await a.setPhase("developed");
      out.afterLoad = { outcome: a.outcome, said: await settled(a) };
      // given while the next job is still being loaded, it is kept for that job
      const loading = a.load(BRIDGE);
      a.setOutcome({ keptVolume: 42, washedVolume: 0, washedParts: 0, resolved: true, fates: new Uint8Array([1, 1, 1, 0]), keptAt: null });
      await loading; await a.setPhase("developed");
      out.whileLoading = { said: await settled(a), fates: fates(a) };
      a.dispose();

      // ---- nothing stays: eight lines in the liquid, shown in a detail box (a small budget makes one)
      const LIQUID = "ScanSpeed 10000\nvar $i = 0\nfor $i = 0 to 7\nLaserPower 20 + 10*$i\n0 $i 0.5\n10 $i 0.5\nWrite\nend\n";
      const b = await PrintLab.player(box("b"), { script: LIQUID, height: 220, autoplay: false, maxCells: 30000 });
      await b.setPhase("developed");
      out.liquid = { alone: await settled(b), sub: b.subBox, ownAlone: own(b), fatesAlone: fates(b), tubesAlone: tubesSeen(b), noteAlone: b._notes.textContent, key: b.hudKey.textContent };
      const found = study(b.job);
      out.liquid.study = { kept: found.keptVolume, parts: found.washedParts, resolved: found.resolved };
      b.setOutcome(found);
      out.liquid.page = await settled(b);
      Object.assign(out.liquid, { own: own(b), fates: fates(b), triangles: b.iso ? b.iso.triangles : 0, tubes: tubesSeen(b), note: b._notes.textContent });
      // (the same without keptAt: a job that keeps nothing is never "rescued")
      b.setOutcome({ keptVolume: 0, washedVolume: found.washedVolume, washedParts: found.washedParts, resolved: true, fates: null, keptAt: null });
      out.liquid.bare = await settled(b); out.liquid.ownBare = own(b); out.liquid.fatesBare = fates(b);
      b.dispose();

      // ---- the box "rescues" only what the page's result confirms: a bar in the liquid that crosses the box
      const CROSS = "LaserPower 50\nScanSpeed 10000\n-6 0 0.2\n6 0 0.2\nWrite\n-6 0.8 2\n6 0.8 2\nWrite\n-6 4 2\n6 4 2\nWrite\n-6 -4 0.2\n6 -4 0.2\nWrite\n";
      const c = await PrintLab.player(box("c"), { script: CROSS, height: 220, autoplay: false, maxCells: 30000 });
      await c.setPhase("developed");
      out.cross = { alone: await settled(c), sub: c.subBox, box: c.field.box, ownAlone: own(c), fatesAlone: fates(c) };
      const found2 = study(c.job);
      c.setOutcome(found2);
      out.cross.page = await settled(c);
      Object.assign(out.cross, { own: own(c), fates: fates(c), study: { kept: found2.keptVolume, parts: found2.washedParts, resolved: found2.resolved } });
      // before the end of the job the sentence is the player's own, about the box
      await c.seek(0.3); await tick(); out.cross.partial = said(c);
      c.dispose();

      // ---- one fragile line does not force the box; lines too thin for the field are drawn as tubes
      const FRAGILE = "ScanSpeed 10000\nLaserPower 50\n-3 -1 0.2\n3 -1 0.2\nWrite\n-3 0 0.2\n3 0 0.2\nWrite\nLaserPower 36\n-3 1 0\n3 1 0\nWrite\n-3 2 2\n3 2 2\nWrite\n";
      const d = await PrintLab.player(box("d"), { script: FRAGILE, height: 220, autoplay: false });
      await d.setPhase("developed");
      out.fragile = { said: await settled(d), sub: d.subBox, cells: d.field.data.length, cell: Math.max(d.field.cell[0], d.field.cell[1]), fine: d.fine, w0: d.job.optics.w0, thin: d.P.thin,
        tube: Array.from(d.P.tube).join(""), tubes: d.P.tubes, fates: fates(d), held: d.developed.thinHeld, washed: d.developed.thinWashed, note: d._notes.textContent, seen: tubesSeen(d) };
      // with a page's result the thin lines follow it
      d.setOutcome({ keptVolume: 1, washedVolume: 0, washedParts: 0, resolved: true, fates: new Uint8Array([1, 1, 0, 1]), keptAt: null });
      await settled(d); out.fragile.pageFates = fates(d);
      d.dispose();

      // ---- the budget: 400 000 samples where they are enough, 1.2 million where they are needed, then the box
      const WIDE = "LaserPower 50\nScanSpeed 10000\n-12 -12 0.2\n12 -12 0.2\nWrite\n-12 12 0.2\n12 12 0.2\nWrite\n";
      const e = await PrintLab.player(box("e"), { script: WIDE, height: 200, autoplay: false });
      await e.setPhase("developed");
      out.wide = { said: await settled(e), sub: e.subBox, dims: Array.from(e.field.dims), cells: e.field.data.length, resolved: e.field.resolved !== false, key: e.hudKey.textContent };
      await e.load(WIDE, { maxCells: 400000 }); await e.setPhase("developed");
      out.narrow = { said: await settled(e), sub: e.subBox, cells: e.field.data.length, key: e.hudKey.textContent, note: e._notes.textContent };
      await e.load(LINE, { maxCells: 1200000 });
      out.small = { sub: e.subBox, cells: e.field.data.length };
      e.dispose();
      return out;
    }, { LINE });
    const figures = (text) => (text.match(/\d+(?:\.\d+)?(?= (?:× 10⁻³ )?µm³)/g) || []).every((n) => String(+(+n).toPrecision(2)) === n);
    check("alone, the status gives the player's own result, to two figures: " + r.own.said,
      /^developed: 0\.6\d? µm³ of polymer stay, 1 loose part washed away$/.test(r.own.said) && figures(r.own.said) && r.own.sub === false && r.own.outcome === null && r.own.fates === "0000", r.own);
    check("setOutcome: the status prints the page's numbers, in the figures of the print report, and says that it is working until they are applied",
      r.page.atOnce === "working out what hardened…" && r.page.said === "developed: 1.23 µm³ of polymer stay, 3 loose parts washed away", r.page);
    check("setOutcome: fates mark the lines that stay (1) and those that wash away (0), one entry per segment; an array of another length is not used",
      r.fates.atOnce === "0001" && r.fates.said === "developed: 0.61 µm³ of polymer stay, 1 loose part washed away" && r.fates.wrongLength === "0000", r.fates);
    check("setOutcome with resolved: false: the numbers are called an estimate, there is no loose-part verdict and no \"nothing stays\", and its keptAt is not taken",
      r.estimate.said === "developed: about 0.61 µm³ of polymer stay (an estimate: the dose field is too coarse for these lines)" && r.estimate.fates === "0000" && r.estimate.kept > 0.5 &&
      r.estimate.none === "developed: the dose field is too coarse for these lines to say what stays", r.estimate);
    check("setOutcome({ pending: true }): the status says that the result is being worked out", r.pending === "working out what hardened…", r.pending);
    check("an outcome for another job is not used; setOutcome(null) returns to the player's own numbers and can be chained; load() forgets the outcome",
      r.other === r.own.said && r.ninetyNine === "developed: 99.0 µm³ of polymer stay" && r.chained && r.back.said === r.own.said && r.back.fates === "0000" && r.afterLoad.outcome === null && /^developed: 0\.\d+ µm³ of polymer stay$/.test(r.afterLoad.said), [r.other, r.ninetyNine, r.back, r.afterLoad]);
    check("setOutcome right after load(), before the picture is made, holds for the job that is being loaded",
      r.whileLoading.said === "developed: 42.0 µm³ of polymer stay · 1 line segment washed away" && r.whileLoading.fates === "0001", r.whileLoading);
    check("a detail box alone: the words say \"detail view\" and \"inside the framed box\", polymer that leaves the box counts as attached (" + r.liquid.alone + ")",
      r.liquid.sub === true && /^developed, detail view: (about )?[\d.]+ µm³ of polymer stay inside the framed box/.test(r.liquid.alone) && figures(r.liquid.alone) && r.liquid.ownAlone.kept > 0 && r.liquid.tubesAlone > 40 &&
      /^Detail view: inside the framed box \(/.test(r.liquid.noteAlone) && /polymer that leaves the box counts as attached/.test(r.liquid.noteAlone) && /detail view: framed box/.test(r.liquid.key) && !/too large for the picture|The job is too large/.test(r.liquid.noteAlone), r.liquid);
    check("a job that keeps nothing: with the page's result the box rescues nothing, the status gives the whole job, and no line is drawn as standing (" + r.liquid.tubes + " pixels of tubes, alone " + r.liquid.tubesAlone + ")",
      r.liquid.study.kept === 0 && r.liquid.study.resolved === true && r.liquid.study.parts > 0 && r.liquid.page === "developed, whole job: nothing stays on the glass" &&
      r.liquid.own.kept === 0 && r.liquid.triangles === 0 && r.liquid.fates === "11111111" && r.liquid.tubes === 0 && /what becomes of each is taken from the result for the whole job/.test(r.liquid.note) &&
      r.liquid.bare === r.liquid.page && r.liquid.ownBare.kept === 0 && r.liquid.fatesBare === "11111111", r.liquid);
    check("the box rescues only what keptAt confirms: a bar in the liquid that crosses the box washes away there, and so does the one outside it",
      r.cross.sub === true && r.cross.box[0][1] < 0.8 && r.cross.box[1][1] > 0.8 && r.cross.fatesAlone === "0000" && r.cross.ownAlone.washed === 0 &&
      r.cross.study.resolved === true && r.cross.study.parts === 2 && r.cross.fates === "0110" && r.cross.own.kept < 0.75 * r.cross.ownAlone.kept && r.cross.own.kept > 0 && r.cross.own.washed > 0 &&
      r.cross.page === "developed, whole job: " + r.cross.study.kept.toFixed(2) + " µm³ of polymer stay, 2 loose parts washed away" && /^had the job stopped at [\d.]+ ms: /.test(r.cross.partial) && /inside the framed box/.test(r.cross.partial), r.cross);
    check("one fragile line does not force the box: the cells follow max(thinnest line, half of w0) (" + r.fragile.cells + " samples, no box)",
      r.fragile.sub === false && r.fragile.thin < 0.5 * r.fragile.w0 && Math.abs(r.fragile.fine - 0.5 * r.fragile.w0) < 1e-9 && r.fragile.cell <= r.fragile.fine / 2 + 1e-9 && r.fragile.cells <= 400000, r.fragile);
    check("lines thinner than two cells are drawn as tubes over the surface (" + r.fragile.seen + " pixels); alone, one on the glass holds and one in the liquid washes away",
      r.fragile.tube === "0011" && r.fragile.tubes === 2 && r.fragile.seen > 15 && r.fragile.fates === "0001" && r.fragile.held === 1 && r.fragile.washed === 1 &&
      /^developed: about [\d.]+ µm³ of polymer stay, 1 thin line washed away$/.test(r.fragile.said) && figures(r.fragile.said) && /too thin for the samples of the dose field/.test(r.fragile.note) && r.fragile.pageFates === "0010", r.fragile);
    check("the budget: a job that needs more than 400 000 samples gets up to 1.2 million and no box (" + r.wide.dims.join(" × ") + "); a small job keeps the small field",
      r.wide.sub === false && r.wide.cells > 400000 && r.wide.cells <= 1200000 && Math.max.apply(null, r.wide.dims) <= 400 && r.wide.resolved && /^developed: [\d.]+ µm³ of polymer stay$/.test(r.wide.said) && !/framed box/.test(r.wide.key) &&
      r.small.sub === false && r.small.cells <= 400000, [r.wide, r.small]);
    check("with maxCells: 400000 the same job is a detail view: " + r.narrow.said,
      r.narrow.sub === true && r.narrow.cells <= 300000 && /^developed, detail view: [\d.]+ µm³ of polymer stay inside the framed box$/.test(r.narrow.said) && /detail view: framed box/.test(r.narrow.key) && /^Detail view: /.test(r.narrow.note), r.narrow);
    check("what stays: no console errors", errors.length === 0, errors.slice(0, 4));
    await page.close();
  }

  /* --------------- Developed pressed early, a job that stops, a problem over the picture, speed --- */
  {
    const page = await browser.newPage({ viewport: { width: 760, height: 620 } }), errors = [];
    watch(page, errors);
    await page.goto("file://" + fixture());
    const r = await page.evaluate(async ({ LINE }) => {
      const main = document.getElementById("main"), out = {};
      const box = (id) => { const d = document.createElement("div"); d.className = "animation"; d.id = id; main.appendChild(d); return d; };
      const frame = () => new Promise((res) => requestAnimationFrame(res));
      const tick = () => frame().then(frame);
      const said = (p) => (p.root.querySelector(".s3d-status") || {}).textContent || "";
      const settled = async (p) => { await p.seek(1); await tick(); return said(p); };
      const chip = (p, name) => Array.from(p.root.querySelectorAll(".pl-chips button")).filter((b) => b.textContent.trim() === name)[0];
      // every sentence the status shows from now until the result is ready
      const watchWords = async (p) => { const seen = [said(p)]; for (let i = 0; i < 400 && !(p._devReady && p.dev >= 1); i++) { await frame(); seen.push(said(p)); } await tick(); seen.push(said(p)); return seen.filter((s, i) => seen.indexOf(s) === i); };

      // ---- "Developed" pressed while the job is still being written
      const BRIDGE = "LaserPower 50\nScanSpeed 10000\n-2 -1 0\n-2 -1 1.5\nWrite\n2 -1 0\n2 -1 1.5\nWrite\n-2.5 -1 1.5\n2.5 -1 1.5\nWrite\n-2.5 1 1.5\n2.5 1 1.5\nWrite\n";
      const a = await PrintLab.player(box("a"), { script: BRIDGE, height: 200, autoplay: false });
      await a.seek(0.3);
      chip(a, "Developed").click();
      out.early = { u: a.u, mode: a.mode, pressed: chip(a, "Developed").getAttribute("aria-pressed"), words: await watchWords(a) };
      const whole = out.early.whole = said(a);
      // the time slider in the Developed view: "had the job stopped here", and never the sentence of before
      const jump = a.seek(0.5);
      out.half = { atOnce: said(a), words: await watchWords(a) }; await jump; await tick();
      out.half.said = said(a);
      // ... also with a page's result: its numbers are for the whole job only
      a.setOutcome({ keptVolume: 99, washedVolume: 0, washedParts: 0, resolved: true, fates: null, keptAt: null });
      await a.seek(0.5); await tick(); out.half.withPage = said(a);
      out.half.end = await settled(a);
      a.setOutcome(null); await a.seek(0.5); await tick();
      const back = a.seek(1); out.half.backAtOnce = said(a); await back; await tick(); out.half.back = said(a);
      // (a jump to where the picture already is has nothing to work out: the sentence stays)
      a.seek(1); out.half.same = said(a); await tick();
      // the method setPhase keeps its meaning: it does not move the time
      await a.setPhase("writing"); await a.seek(0.3); await a.setPhase("developed"); await a.seek(0.3); await tick();
      out.api = { u: a.u, said: said(a) };
      a.dispose();

      // ---- a job that stops at a late line is drawn up to there
      const STOP = "LaserPower 50\nScanSpeed 10000\n-3 0 0.2\n3 0 0.2\nWrite\n-3 1 0.2\n3 1 0.2\nWrite\nWibble 3\n-3 2 0.2\n3 2 0.2\nWrite\n";
      const c = await PrintLab.player(box("c"), { script: LINE, height: 200, autoplay: false });
      const heard = []; c.on("error", (e) => heard.push(e.line));
      await c.load(STOP); await tick();
      out.stop = { ok: c.result.ok, at: c.result.stoppedAt, segments: c.job ? c.job.segments.length : -1, stage: !!c.stage, card: !c.msg.hidden, stopped: c.stopped, heard: heard.slice(), hud: c.hudStop.textContent,
        caption: c.caption.textContent, disabled: c.button.disabled, end: await settled(c) };
      await c.setPhase("developed"); out.stop.developed = await settled(c);
      // a limit of the simulator: a warning, the job so far is kept (the result is ok)
      const limited = GWL.run(LINE, {});
      limited.stoppedAt = { line: 4, file: null, mainLine: 4, code: "step-limit" };
      limited.problems.push({ level: "warning", code: "step-limit", line: 4, message: "The simulator stopped after its limit of steps." });
      heard.length = 0;
      await c.load(limited); await tick();
      out.limit = { stopped: c.stopped, hud: c.hudStop.textContent, heard: heard.slice(), caption: c.caption.textContent };
      await c.load(LINE); await tick();
      out.whole = { stopped: c.stopped, hud: c.hudStop.textContent, caption: c.caption.textContent };

      // ---- a script of which nothing was exposed: the card, and no dead canvas showing
      await c.load("LaserPower 50\nWritte\n");
      out.broken = { job: c.job, stage: c.stage, canvas: getComputedStyle(c.canvas).visibility, card: !c.msg.hidden, over: c.msg.classList.contains("pl-over") };
      await c.load(LINE); await c.seek(1); await tick();
      out.mended = { canvas: getComputedStyle(c.canvas).visibility, card: !c.msg.hidden, stage: !!c.stage };

      // ---- showProblem: a card over the picture that is there; nothing is given back
      const stage = c.stage, job = c.job, u = c.u;
      out.problem = { chained: c.showProblem({ level: "error", line: 3, title: "Line 3: unknown command", text: "Wibble is not a command of this lab.", hint: "Did you mean Write?", code: "Wibble 3" }) === c };
      const card = c.msg.querySelector(".pl-card");
      Object.assign(out.problem, { card: !c.msg.hidden, role: card.getAttribute("role"), level: card.className, text: c.msg.textContent, sameStage: c.stage === stage, sameJob: c.job === job, u: c.u === u,
        lost: stage.renderer.getContext().isContextLost(), dim: c.root.classList.contains("pl-dim"), opacity: +getComputedStyle(c.canvas).opacity, canvas: getComputedStyle(c.canvas).visibility,
        disabled: c.button.disabled, zoom: c.zoomButtons.some((b) => b.disabled), state: c.problem, through: getComputedStyle(c.msg).pointerEvents });
      await c.setPhase("developed"); out.problem.developed = await settled(c); out.problem.stays = !c.msg.hidden;      // the controls go on working behind the card
      out.problem.cleared = c.clearProblem() === c;
      Object.assign(out.problem, { after: { card: !c.msg.hidden, dim: c.root.classList.contains("pl-dim"), opacity: +getComputedStyle(c.canvas).opacity, state: c.problem } });
      c.showProblem({ level: "warning", title: "About this job", text: "The job is long." });
      const warn = c.msg.querySelector(".pl-card");
      out.warning = { role: warn.getAttribute("role"), level: warn.className, text: c.msg.textContent };
      await c.load(LINE);
      out.warning.afterLoad = { card: !c.msg.hidden, dim: c.root.classList.contains("pl-dim"), state: c.problem };
      c.dispose();

      // ---- speed: less detail per tube for many tubes, no mirror image of a large batch, the work follows the frame time
      const pace = PrintLab.player.pace;
      const many = (n) => "LaserPower 50\nScanSpeed 100000\nvar $y = 0\nfor $i = 1 to " + n + "\nset $y = $i * 0.01\n0 $y 0.2\n1 $y 0.2\nWrite\nend\n";
      out.detail = [];
      const d = await PrintLab.player(box("d"), { script: many(100), height: 120, autoplay: false, controls: [], box: false });
      // how often the batch of tubes is drawn for one picture of the developed print (the glass is dry then, and shows a mirror image)
      const drawn = (p) => {
        let n = 0; const st = p.stage, o = p.paths.object, was = o.onBeforeRender, level = st._level;
        o.onBeforeRender = function () { n++; return was.apply(this, arguments); };
        st._level = 0; p.substrate.mirror = 0.4; st._content = true; st._render();
        st._level = level; o.onBeforeRender = was; return n;
      };
      for (const n of [100, 3500, 9000]) {
        if (n > 100) await d.load(many(n));
        await d.setPhase("developed"); await d.seek(1); await tick();
        out.detail.push({ n: d.P.n, sides: d.paths.near.sides, rings: d.paths.near.rings, far: d.paths.far ? d.paths.far.triangles : 0, noMirror: d.paths.object.userData.noMirror === true, shadows: d.paths.object.receiveShadow, drawn: drawn(d) });
      }
      // a computer that draws slowly: no mirror image at all
      await d.load(many(100));
      pace.slow = false; d.substrate.mirror = 0.4; d._apply(0); const fast = d.substrate.mirror;
      pace.slow = true; d._apply(0); out.slow = { fast: fast, slow: d.substrate.mirror };
      await d.load(many(100)); out.slow.built = d.substrate.mirror;
      pace.slow = false; pace.ms = 0;
      // the slice of time for the dose field follows what a frame costs (12 to 250 ms)
      await d.load(LINE, { box: "auto" });
      const budgets = [], work = d._work.bind(d); d._work = (b) => { budgets.push(b); return work(b); };
      const after = (ms, own) => { d._chain = true; d._lastFrame = performance.now() - ms; d._workMs = own || 0; d._frame(0); return budgets[budgets.length - 1]; };
      out.budget = { slow: after(400), middle: after(60), fast: after(3), ownWork: after(400, 300) };
      d._chain = false; d._lastFrame = performance.now() - 400; d._frame(0); out.budget.unchained = budgets[budgets.length - 1];
      pace.slow = false; pace.ms = 0;
      out.pace = typeof pace.ms === "number" && typeof pace.slow === "boolean";
      d.dispose();
      return out;
    }, { LINE });
    check("Developed pressed while the job is being written: the writing goes to its end first, and the status says that it is working (never an old sentence)",
      r.early.u === 1 && r.early.mode === "developed" && r.early.pressed === "true" && r.early.words[0] === "working out what hardened…" &&
      r.early.words.every((w) => /^(working out what hardened…|developing: the liquid resist is washed out|developed: 0\.6\d? µm³ of polymer stay, 1 loose part washed away)$/.test(w)) && /^developed: 0\.6/.test(r.early.whole), r.early);
    check("the time slider in the Developed view: \"" + r.half.said + "\"; the sentence of the whole job is never shown for another time",
      r.half.atOnce === "working out what hardened…" && r.half.words.indexOf(r.early.whole) < 0 && r.half.words.length === 2 && /^had the job stopped at [\d.]+ ms: [\d.]+ µm³ would stay$/.test(r.half.said) &&
      r.half.backAtOnce === "working out what hardened…" && r.half.back === r.early.whole && r.half.same === r.early.whole, r.half);
    check("before the end of the job the sentence is the player's own, also with a page's result; at the end it gives the page's numbers",
      r.half.withPage === r.half.said && !/99/.test(r.half.withPage) && r.half.end === "developed: 99.0 µm³ of polymer stay", r.half);
    check("setPhase(\"developed\") itself does not move the time: " + r.api.said, Math.abs(r.api.u - 0.3) < 1e-9 && /^had the job stopped at [\d.]+ ms: /.test(r.api.said), r.api);
    check("a job that stops at a late line is drawn up to there: two lines, a picture, no card, \"error\" still sent",
      r.stop.ok === false && r.stop.at && r.stop.at.mainLine === 9 && r.stop.segments === 2 && r.stop.stage && !r.stop.card && !r.stop.disabled && r.stop.stopped && r.stop.stopped.line === 9 && r.stop.stopped.level === "error" &&
      r.stop.heard.join() === "9", r.stop);
    check("... and says so: on the picture, in the status (\"" + r.stop.end + "\") and below",
      r.stop.hud === "the job stops at line 9: shown up to there" && /^written: 2 segments, still in the liquid · the job stops here, line 9$/.test(r.stop.end) &&
      /^developed: [\d.]+ µm³ of polymer stay · the job stops at line 9$/.test(r.stop.developed) && /The job stops at line 9: 'Wibble' is not a GWL command the simulator knows\. The picture shows what was written up to there\./.test(r.stop.caption), r.stop);
    check("a limit of the simulator (stoppedAt on a result that is ok) is shown the same way, without an error; a job that ran to its end says nothing",
      r.limit.stopped && r.limit.stopped.line === 4 && r.limit.stopped.level === "warning" && r.limit.hud === "the job stops at line 4: shown up to there" && r.limit.heard.length === 0 && /The job stops at line 4: The simulator stopped after its limit of steps\./.test(r.limit.caption) &&
      r.whole.stopped === null && r.whole.hud === "" && !/The job stops/.test(r.whole.caption), [r.limit, r.whole]);
    check("a script of which nothing was exposed: the card as before, and the canvas whose stage was given back is hidden (no white panel); the next job shows it again",
      r.broken.job === null && r.broken.stage === null && r.broken.card && !r.broken.over && r.broken.canvas === "hidden" && r.mended.canvas === "visible" && !r.mended.card && r.mended.stage, [r.broken, r.mended]);
    check("showProblem: a card over the dimmed picture; the stage, the job and the time stay, and the controls go on working",
      r.problem.chained && r.problem.card && r.problem.role === "alert" && /error/.test(r.problem.level) && /^Line 3: unknown commandWibble is not a command of this lab\.Did you mean Write\?3Wibble 3The picture behind this note shows the last job that ran\.$/.test(r.problem.text) &&
      r.problem.sameStage && r.problem.sameJob && r.problem.u && r.problem.lost === false && r.problem.dim && r.problem.opacity < 0.6 && r.problem.canvas === "visible" && !r.problem.disabled && !r.problem.zoom && r.problem.through === "none" &&
      r.problem.state && r.problem.state.level === "error" && r.problem.state.line === 3 && /^the last job that ran · developed: /.test(r.problem.developed) && r.problem.stays, r.problem);      // (changed on purpose: under the card the status says whose picture this is)
    check("clearProblem takes the card and the dimming away; a warning is a note, not an alert; the next load() clears it too",
      r.problem.cleared && !r.problem.after.card && !r.problem.after.dim && r.problem.after.opacity === 1 && r.problem.after.state === null &&
      r.warning.role === "note" && /warning/.test(r.warning.level) && /^About this jobThe job is long\./.test(r.warning.text) && !r.warning.afterLoad.card && !r.warning.afterLoad.dim && r.warning.afterLoad.state === null, [r.problem.after, r.warning]);
    check("speed: 12 sides and 3 rings per tube up to 2 000 segments, 8 and 2 up to 8 000, 6 and 1 above; above 2 000 a prism of 16 triangles besides, for tubes that are tiny on the screen; above 8 000 the tubes take no shadows",
      r.detail.map((d) => [d.n, d.sides, d.rings, d.far, d.shadows].join("/")).join(" ") === "100/12/3/0/true 3500/8/2/16/true 9000/6/1/16/false", r.detail);
    check("speed: a batch of several thousand tubes is left out of the mirror image in the glass (drawn " + r.detail.map((d) => d.drawn).join(", ") + " times a picture)",
      r.detail.map((d) => d.noMirror + "/" + d.drawn).join(" ") === "false/2 true/1 true/1", r.detail);
    check("speed: where a picture takes long there is no mirror image at all (PrintLab.player.pace.slow)", r.slow.fast === 0.4 && r.slow.slow === 0 && r.slow.built === 0 && r.pace, r.slow);
    check("speed: the work on the dose field gets as long as a picture takes to draw, 12 to 250 ms (" + [r.budget.fast, Math.round(r.budget.middle), r.budget.slow].join(", ") + " ms)",
      r.budget.slow === 250 && r.budget.middle >= 55 && r.budget.middle <= 110 && r.budget.fast === 12 && r.budget.ownWork >= 95 && r.budget.ownWork <= 150 && r.budget.unchained === r.budget.ownWork, r.budget);
    check("Developed early, stopped jobs, problems, speed: no console errors", errors.length === 0, errors.slice(0, 4));
    await page.close();
  }

  /* ------- the machine of the objective, the words of the status, the first labels, the film under a card --- */
  {
    const page = await browser.newPage({ viewport: { width: 900, height: 700 } }), errors = [];
    watch(page, errors);
    await page.goto("file://" + fixture());
    const r = await page.evaluate(async ({ LINE, FLOATING }) => {
      const main = document.getElementById("main"), out = {};
      const box = (id, w) => { const d = document.createElement("div"); d.className = "animation"; d.id = id; if (w) d.style.width = w + "px"; main.appendChild(d); return d; };
      const tick = () => new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res)));
      const sleep = (ms) => new Promise((res) => setTimeout(res, ms));
      const until = async (f, ms) => { const t = performance.now(); while (!f()) { if (performance.now() - t > (ms || 8000)) return false; await sleep(25); } return true; };
      const said = (p) => (p.root.querySelector(".s3d-status") || {}).textContent || "";
      // the status at the end of the job in a view, when the dose field is filled
      const atEnd = async (p, mode) => { await p.setPhase(mode); await p.seek(1); await until(() => !p._pending); p._apply(0); return said(p); };

      // ---- a script is run on the machine of the objective: its InvertZAxis is read as the print lab reads it
      const m = await PrintLab.player(box("m"), { script: FLOATING, objective: "63x-dill", height: 160, autoplay: false });
      const lab = GWL.run(FLOATING, { machine: { referencePowerMw: 50, configuration: "dip-in", fieldDiameter: PrintSim.objectives["63x-dill"].field } });
      const zs = (p) => p.job.segments.map((s) => s.a[2]), xs = (p) => p.job.segments.map((s) => s.a[0] + ">" + s.b[0]).join(), mark = (p) => p.axis.map((a) => a.text.textContent).join();
      out.machine = { x: xs(m), mark: mark(m), turned: m.result.axisTurned === true, z: zs(m), labZ: PrintSim.plan(lab.events, { objective: "63x-dill", resist: "ip-dip" }).segments.map((s) => s.a[2]),
        sunk: m.P.sunk, n: m.P.n, status: await atEnd(m, "write"), caption: m.caption.textContent };
      await m.load("InvertZAxis 1\n" + FLOATING);
      out.machine.fits = { x: xs(m), mark: mark(m), turned: !!m.result.axisTurned, z: zs(m), sunk: m.P.sunk, caption: m.caption.textContent };
      await m.load("InvertZAxis 1\n" + FLOATING, { objective: "63x" });
      out.machine.oil = { turned: !!m.result.axisTurned, z: zs(m), caption: m.caption.textContent };
      await m.load(FLOATING, { objective: "63x" });
      out.machine.oilBare = { turned: !!m.result.axisTurned, z: zs(m), caption: m.caption.textContent };
      // a page that passes the result of its own run has decided this itself: the player adds no sentence
      await m.load(lab, { objective: "63x-dill" });
      out.machine.own = { z: zs(m), caption: m.caption.textContent };
      // the run knows the scan field of the objective
      await m.load("LaserPower 50\nScanSpeed 10000\n150 0 0.2\n155 0 0.2\nWrite\n", { objective: "63x" });
      out.machine.field = m.result.problems.filter((q) => q.code === "galvo-field").length;
      m.dispose();

      // ---- the time on the picture: the unit is chosen for the rounded number
      const clock = async (script, id) => {
        const p = await PrintLab.player(box(id), { script: script, height: 120, autoplay: false, controls: [], box: false });
        p._apply(0); const s = p.hudSmall.textContent, t = p.job.writeTime; p.dispose(); return [s, t];
      };
      out.time = {
        ms: await clock("LaserPower 40\nScanSpeed 10000\n0 0 0.2\n10 0 0.2\nWrite\n", "t1"),                 // 1 ms, as a sum just under it
        s: await clock("LaserPower 40\nScanSpeed 10\n0 0 0.2\n9.996 0 0.2\nWrite\n", "t2"),                   // 0.9996 s
        us: await clock("LaserPower 40\nScanSpeed 10000\n0 0 0.2\n2.5 0 0.2\nWrite\n", "t3"),                 // 250 µs
        min: await clock("LaserPower 40\nScanSpeed 10\n0 0 0.2\n1197 0 0.2\nWrite\n", "t4"),                  // 119.7 s
      };

      // ---- the Dose view at the end of the job counts what reaches the threshold
      const FIVE = "ScanSpeed 10000\nvar $i = 0\nfor $i = 0 to 4\n LaserPower 30 + $i * 2\n 0 $i 0.2\n 6 $i 0.2\n Write\nend\n";
      const TWO = (p) => "LaserPower " + p + "\nScanSpeed 10000\n0 0 0.2\n6 0 0.2\nWrite\n0 1 0.2\n6 1 0.2\nWrite\n";
      let DENSE = "LaserPower 31\nScanSpeed 10000\n";
      for (let i = 0; i < 12; i++) DENSE += "0 " + (i * 0.1).toFixed(2) + " 0.1\n6 " + (i * 0.1).toFixed(2) + " 0.1\nWrite\n";
      const d = await PrintLab.player(box("d", 600), { script: FIVE, height: 200, autoplay: false });
      out.dose = { states: d.job.segments.map((s) => s.state).join(","), own: d.P.own, five: await atEnd(d, "dose"), fiveWritten: await atEnd(d, "write") };
      await d.load(TWO(20)); out.dose.none = await atEnd(d, "dose"); out.dose.noneWritten = await atEnd(d, "write");
      await d.load(TWO(50)); out.dose.all = await atEnd(d, "dose");
      await d.load(DENSE); out.dose.together = await atEnd(d, "dose"); out.dose.togetherState = d.job.segments[0].state;
      await d.load("LaserPower 50\nScanSpeed 10000\n0 0 -2\n6 0 -2\nWrite\n"); out.dose.glass = await atEnd(d, "dose");
      await d.load("LaserPower 50\nScanSpeed 10000\n0 0 -2\n6 0 -2\nWrite\n0 1 0.2\n6 1 0.2\nWrite\n"); out.dose.partGlass = await atEnd(d, "dose");
      await d.load("LaserPower 50\nScanSpeed 10000\n0 0 0.3\n1 0 0.3\nWrite\nPulsedMode\nExposureTime 0.01\nLaserPower 20\n3 0 0.3\nWrite\n");
      out.dose.kinds = [d.job.segments.length, d.job.dots.length, await atEnd(d, "dose")];
      // a job that exposes nothing (power 0 is "laser off")
      await d.load("LaserPower 0\nScanSpeed 10000\n0 0 0.2\n6 0 0.2\nWrite\n");
      out.dose.empty = { n: d.P.n, written: await atEnd(d, "write"), dose: await atEnd(d, "dose") };
      await d.setPhase("developed"); await until(() => /^developed/.test(said(d)), 12000); out.dose.empty.developed = said(d);

      // ---- the first labels ("liquid photoresist", "light cone ..."): shown while the writing begins, never left over
      await d.load(LINE, { phase: "write" }); await tick();
      const labels = () => d.labels.map((l) => (l.visible ? 1 : 0) + (l.node.style.display !== "none" ? "s" : "h")).join(" ");
      out.labels = { count: d.labels.length, start: labels() };
      await d.seek(1); await tick(); out.labels.end = labels();
      // the next job arrives without playing and is shown at its end (a typed change on the lab page), in each view
      await d.load(TWO(50), { autoplay: false, phase: "developed" }); await tick(); await tick(); out.labels.developed = labels();      // (a job that starts on the finished print makes none)
      await d.load(TWO(45), { autoplay: false, phase: "dose" }); await d.seek(1); await tick(); out.labels.dose = labels();
      await d.load(TWO(40), { autoplay: false, phase: "write" }); await d.seek(1); await tick(); out.labels.written = labels();
      await d.setPhase("developed"); await tick(); out.labels.thenDeveloped = labels();
      // ... and a job that starts at its beginning shows them again
      await d.load(LINE, { autoplay: false, phase: "write" }); await tick(); await tick(); out.labels.again = labels();
      d.dispose();

      // ---- a card over the picture stops the film of the job before
      const c = await PrintLab.player(box("c", 600), { script: TWO(50), height: 200, autoplay: false, duration: 6 });
      c.play(); await until(() => c.playing && c.fraction > 0, 6000);
      const before = { playing: c.playing, button: c.button.textContent };
      c.showProblem({ level: "error", line: 3, title: "Line 3: unknown command", text: "Wibble is not a command of this lab." });
      const u0 = c.fraction;
      await sleep(400); await tick();
      out.card = { before: before, playing: c.playing, button: c.button.textContent, moved: c.fraction - u0, status: said(c), mode: c.mode };
      // Play goes on working behind the card, for a visitor who wants it
      c.play(); await until(() => c.fraction > u0, 6000); out.card.playsOn = c.playing && c.fraction > u0; c.pause();
      c.clearProblem(); await tick(); out.card.after = said(c);
      // a development that was under way is shown finished, and the status does not stay at "developing"
      await c.seek(1); c.setPhase("developed"); await until(() => c.mode === "developed" && c._devReady && c.dev > 0 && c.dev < 1, 6000);
      out.card.devBefore = [c.dev > 0 && c.dev < 1, said(c)];
      c.showProblem({ level: "error", line: 3, title: "Line 3: unknown command", text: "Wibble is not a command of this lab." });
      await tick();
      out.card.dev = { dev: c.dev, playing: c.playing, button: c.button.textContent, status: said(c) };
      c.dispose();

      // ---- the caption under an embedded picture is short: no line about turning and zooming, one short sentence about the scale
      const e = await PrintLab.player(box("e"), { script: LINE, height: 160, autoplay: false });
      out.caption = { text: e.caption.textContent, small: e.caption.querySelectorAll("small").length };
      e.dispose();
      return out;
    }, { LINE, FLOATING });
    const TURN = "InvertZAxis is not set (0) and the objective is dip-in, which expects 1: x and z of this script count the other way round together, so positive z leads into the glass (an inference from the geometry of the machine).";
    check("a script without InvertZAxis on a dip-in objective has its x and z turned in an embedded picture as in the print lab: it lies in the glass (" + r.machine.status + ")",
      r.machine.turned && r.machine.z.join() === "-1.5" && r.machine.labZ.join() === r.machine.z.join() && r.machine.sunk === 1 && r.machine.n === 1 &&
      r.machine.status === "written: 1 segment, all inside the glass: nothing hardened", r.machine);
    check("... and the caption says why, once, as an inference; with InvertZAxis 1 the same script stands on the glass and nothing is said",
      r.machine.caption.split(TURN).length === 2 && !r.machine.fits.turned && r.machine.fits.z.join() === "1.5" && r.machine.fits.sunk === 0 && !/InvertZAxis/.test(r.machine.fits.caption), [r.machine.caption, r.machine.fits]);
    // x turns with z (half a turn about y, no mirror image), and the small mark names the arms as the script counts them
    check("the picture turns x with z, and the axis mark says -x and -z for the turned script and x and z for one that fits",
      r.machine.x === "2.5>-2.5" && r.machine.mark === "\u2212x,y,\u2212z" && r.machine.fits.x === "-2.5>2.5" && r.machine.fits.mark === "x,y,z", [r.machine.x, r.machine.mark, r.machine.fits.x, r.machine.fits.mark]);
    check("oil immersion expects InvertZAxis 0: a script that sets 1 is turned there and the caption says so; a script without the command is left alone",
      r.machine.oil.turned && r.machine.oil.z.join() === "-1.5" && /InvertZAxis is 1 and the objective is oil immersion, which expects 0: x and z of this script count the other way round together/.test(r.machine.oil.caption) &&
      !r.machine.oilBare.turned && r.machine.oilBare.z.join() === "1.5" && !/InvertZAxis/.test(r.machine.oilBare.caption), [r.machine.oil, r.machine.oilBare]);
    check("a page that passes the result of its own run decides the machine itself: the picture follows it and adds no sentence; a script run by the player knows the scan field of its objective",
      r.machine.own.z.join() === "-1.5" && !/InvertZAxis/.test(r.machine.own.caption) && r.machine.field === 1, [r.machine.own, r.machine.field]);
    check("the time on the picture is rounded before its unit is chosen: \"" + [r.time.ms[0], r.time.s[0], r.time.us[0], r.time.min[0]].join("\", \"") + "\"",
      r.time.ms[1] < 0.001 + 1e-12 && /^laser on 1 ms · 10 µm path$/.test(r.time.ms[0]) && /^laser on 1 s · /.test(r.time.s[0]) && /^laser on 250 µs · /.test(r.time.us[0]) && /^laser on 2 min 0 s · /.test(r.time.min[0]) &&
      !/1000 (µs|ms)| 60 s/.test([r.time.ms[0], r.time.s[0], r.time.min[0]].join(" ")), r.time);
    check("Dose view, job written: it counts the exposures that reach the threshold on their own (" + r.dose.five + ")",
      r.dose.states === "under,under,under,ok,ok" && r.dose.own === 2 && r.dose.five === "dose above the threshold: 2 of 5 segments on their own, still in the liquid" &&
      r.dose.fiveWritten === "written: 5 segments, still in the liquid" && r.dose.all === "dose above the threshold: 2 segments, still in the liquid", r.dose);
    check("Dose view: lines that are all below the threshold are not counted as above it (" + r.dose.none + "); where they harden together it says that",
      r.dose.none === "dose above the threshold: 0 of 2 segments, nothing hardens" && r.dose.noneWritten === "written: 2 segments, still in the liquid" && r.dose.togetherState === "under" &&
      r.dose.together === "dose above the threshold: 0 of 12 segments on their own, but together they reach it in places, still in the liquid", r.dose);
    check("Dose view: exposures inside the glass are not counted either, and a job of segments and points says \"exposures\"",
      r.dose.glass === "no dose above the threshold: 1 segment, all inside the glass, where nothing hardens" &&
      r.dose.partGlass === "dose above the threshold: 1 of 2 segments on its own, still in the liquid (1 inside the glass: nothing hardened there)" &&
      r.dose.kinds[0] === 1 && r.dose.kinds[1] === 1 && r.dose.kinds[2] === "dose above the threshold: 1 of 2 exposures on its own, still in the liquid", r.dose);
    check("a job that exposes nothing says so in every view (" + r.dose.empty.developed + ")",
      r.dose.empty.n === 0 && r.dose.empty.written === "nothing is exposed in this job: the glass stays empty" && r.dose.empty.dose === r.dose.empty.written &&
      r.dose.empty.developed === "developed: nothing was exposed, the glass is empty", r.dose.empty);
    check("the first labels are shown while the writing begins and are gone at its end",
      r.labels.count === 2 && r.labels.start === "1s 1s" && r.labels.end === "0h 0h", r.labels);
    check("a job that arrives without playing and is shown at its end has no labels left over, in the Developed, Dose and Writing views; a job at its beginning shows them again",
      !/1|s/.test(r.labels.developed) && r.labels.dose === "0h 0h" && r.labels.written === "0h 0h" && r.labels.thenDeveloped === "0h 0h" && r.labels.again === "1s 1s", r.labels);
    check("showProblem stops the film of the last job: the button reads Play, the time stands, the status is headed \"the last job that ran\"; Play still works, and clearProblem takes the heading away",
      r.card.before.playing && r.card.before.button === "Pause" && !r.card.playing && r.card.button === "Play" && r.card.moved === 0 && /^the last job that ran · /.test(r.card.status) &&
      r.card.playsOn && !/the last job that ran/.test(r.card.after) && r.card.after.length > 0, r.card);
    check("showProblem during the development: it is shown finished, not left at \"developing\" (" + r.card.dev.status + ")",
      r.card.devBefore[0] && /^developing/.test(r.card.devBefore[1]) && r.card.dev.dev === 1 && !r.card.dev.playing && r.card.dev.button === "Play" && /^the last job that ran · developed: [\d.]+ µm³ of polymer stay$/.test(r.card.dev.status), r.card);
    check("the caption under the picture: one paragraph without a line about turning and zooming, and one short sentence on what is not to scale (" + r.caption.text.length + " characters)",
      r.caption.small === 1 && !/[Dd]rag|zoom|double-click/.test(r.caption.text) && /To scale, except the brightness of the light cone; glass and drop of resist are far wider and thicker than drawn\.$/.test(r.caption.text) &&
      r.caption.text.length < 240, r.caption);
    check("machine, words, labels, card: no console errors", errors.length === 0, errors.slice(0, 4));
    await page.close();
  }

  /* ------- a job the page's field cannot follow: the report's verdict, line by line, hatched fills; the detail box --- */
  {
    const page = await browser.newPage({ viewport: { width: 760, height: 620 } }), errors = [];
    watch(page, errors);
    await page.goto("file://" + fixture());
    const r = await page.evaluate(async () => {
      const main = document.getElementById("main"), out = {};
      const box = (id) => { const d = document.createElement("div"); d.className = "animation"; d.id = id; main.appendChild(d); return d; };
      const tick = () => new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res)));
      const said = (p) => (p.root.querySelector(".s3d-status") || {}).textContent || "";
      const settled = async (p) => { await p.seek(1); await tick(); return said(p); };       // the whole job, its result worked out
      const fates = (p) => Array.from(p.P.kind).filter((v, i) => i % 2 === 1).join("");      // per exposure: 0 stays, 1 washed away, 2 not known to be attached
      const kinds = (p) => Array.from(p.P.kind).filter((v, i) => i % 2 === 0).join("");      // per exposure: 0 solid, 1 dashed (below the threshold), 2 over-exposed
      const tally = (s) => [0, 1, 2].map((c) => s.split(String(c)).length - 1).join("/");
      const keyOf = (p) => Array.from(p.hudKey.children).map((n) => n.className + ":" + n.textContent + ":" + (getComputedStyle(n).display !== "none" ? "shown" : "hidden"));
      const shot = (p) => {
        const st = p.stage; st._content = true; st._render();
        const c = document.createElement("canvas"); c.width = st.canvas.width; c.height = st.canvas.height;
        const g = c.getContext("2d"); g.fillStyle = "#0c111c"; g.fillRect(0, 0, c.width, c.height); g.drawImage(st.canvas, 0, 0);
        return g.getImageData(0, 0, c.width, c.height);
      };
      const differ = (a, b) => { let n = 0; for (let i = 0; i < a.data.length; i += 4) if (Math.abs(a.data[i] - b.data[i]) + Math.abs(a.data[i + 1] - b.data[i + 1]) + Math.abs(a.data[i + 2] - b.data[i + 2]) > 30) n++; return n; };
      const tubesSeen = (p) => { p._apply(0); const a = shot(p); p.paths.object.visible = false; const b = shot(p); p.paths.object.visible = true; return differ(a, b); };
      const ROUGH = { resolved: false, keptVolume: null, washedVolume: null, washedParts: 0, fates: null, keptAt: null };

      // ---- the verdict of the report in the status (two posts, a bar on them, a bar in the liquid)
      const BRIDGE = "LaserPower 50\nScanSpeed 10000\n-2 -1 0\n-2 -1 1.5\nWrite\n2 -1 0\n2 -1 1.5\nWrite\n-2.5 -1 1.5\n2.5 -1 1.5\nWrite\n-2.5 1 1.5\n2.5 1 1.5\nWrite\n";
      const a = await PrintLab.player(box("a"), { script: BRIDGE, height: 200, autoplay: false });
      await a.setPhase("developed");
      const own = { said: await settled(a), fates: fates(a) };
      const tell = async (o) => { a.setOutcome(Object.assign({}, ROUGH, o)); return settled(a); };
      out.verdict = {
        boxes: await tell({ keptVolume: 44, verdict: "stands", basis: "boxes" }),
        lines: await tell({ keptVolume: 44, verdict: "part", basis: "lines" }),
        nothing: await tell({ keptVolume: 0, verdict: "nothing", basis: "lines" }),
        words: await tell({ verdict: "stands", basis: "read from the size of the lines and a fine box" }),
        bare: await tell({ verdict: "stands" }),
        unknown: await tell({ keptVolume: 44, verdict: "unknown", basis: "none" }),
        unknownBare: await tell({ verdict: "unknown" }),
        without: await tell({ keptVolume: 44 }),
      };
      // where the page's field follows the lines: the same short verdict, with the numbers of that field and without "about" or a basis
      a.setOutcome({ keptVolume: 1.2, washedVolume: 0, washedParts: 0, resolved: true, fates: null, keptAt: null, verdict: "part", basis: "field" });
      out.verdict.resolved = await settled(a);
      // ---- the page's estimate line by line: stays, washes away, not known to be attached
      a.setOutcome(Object.assign({}, ROUGH, { keptVolume: 3, verdict: "part", basis: "lines", fates: new Uint8Array([1, 1, 0, 2]) }));
      out.lines = { said: await settled(a), fates: fates(a), unknown: a._unknown, key: keyOf(a).filter((k) => /maybe/.test(k)), own: own };
      a.setOutcome(Object.assign({}, ROUGH, { keptVolume: 3, fates: new Uint8Array([0, 0]) }));      // a list of another length is ignored
      out.lines.wrong = { said: await settled(a), fates: fates(a), key: keyOf(a).filter((k) => /maybe/.test(k)).length };
      a.setOutcome(null); out.lines.back = { said: await settled(a), fates: fates(a) };
      a.dispose();
      // ... and in the picture: a line that is not known to be attached is drawn see-through, one that washes away not at all
      const TWO = "LaserPower 50\nScanSpeed 10000\n-3 -0.5 0.2\n3 -0.5 0.2\nWrite\n-3 0.5 0.2\n3 0.5 0.2\nWrite\n";
      const t = await PrintLab.player(box("t"), { script: TWO, height: 200, autoplay: false, box: false });
      await t.setPhase("developed"); await t.seek(1); await tick();
      const seen = (list) => { t.setOutcome(Object.assign({}, ROUGH, { fates: new Uint8Array(list) })); t.dev = 1; return tubesSeen(t); };
      t.paths.object.castShadow = false;
      out.pixels = { solid: seen([1, 1]), maybe: seen([2, 2]), gone: seen([0, 0]), mixed: seen([1, 2]) };
      t.dispose();

      // ---- a hatched fill whose lines are each below the threshold: the page says that it closes
      let DENSE = "LaserPower 31\nScanSpeed 10000\n";
      for (let i = 0; i < 12; i++) DENSE += "0 " + (i * 0.1).toFixed(2) + " 0.1\n6 " + (i * 0.1).toFixed(2) + " 0.1\nWrite\n";
      const f = await PrintLab.player(box("f"), { script: DENSE, height: 200, autoplay: false });
      const n = f.job.segments.length, all = new Uint8Array(n).fill(1);
      await f.setPhase("developed");
      const look = async () => ({ said: await settled(f), fates: tally(fates(f)), kinds: tally(kinds(f)), merged: f.P.mergedCount, half: [f.P.dim[0], f.P.dim0[0], f.P.dim[1], f.P.dim0[1]], key: keyOf(f), note: f._notes.textContent });
      out.fill = { n: n, state: f.job.segments[0].state, alone: await look() };
      f.setOutcome(Object.assign({}, ROUGH, { keptVolume: 0.5, verdict: "stands", basis: "boxes", fills: [{ flags: all, hatch: 0.1, layer: 0.3, closes: true, attached: true }] }));
      out.fill.closes = await look(); out.fill.under = f.P.mergedUnder;
      await f.setPhase("write"); await tick(); out.fill.writing = { kinds: tally(kinds(f)), half: [f.P.dim[0], f.P.dim0[0]], key: keyOf(f) };
      await f.setPhase("dose"); await tick(); out.fill.dose = { kinds: tally(kinds(f)), half: [f.P.dim[0], f.P.dim0[0]] };
      await f.setPhase("developed");
      f.setOutcome(Object.assign({}, ROUGH, { fills: [{ flags: all, hatch: 0.1, closes: true, attached: false }] }));
      out.fill.loose = await look();
      f.setOutcome(Object.assign({}, ROUGH, { fills: [{ flags: all, hatch: 0.1, closes: false }] }));
      out.fill.open = await look();
      f.setOutcome(Object.assign({}, ROUGH, { fills: [{ flags: new Uint8Array(3), hatch: 0.1, closes: true }, { flags: all, closes: true }] }));      // flags of another length, no hatch: ignored
      out.fill.wrong = await look();
      // fates and fills together: the list says what stays, the fill how it is drawn
      const half = new Uint8Array(n); for (let i = 0; i < n; i++) half[i] = i < 6 ? 1 : 0;
      f.setOutcome(Object.assign({}, ROUGH, { fates: half, fills: [{ flags: all, hatch: 0.1, closes: true, attached: false }] }));
      out.fill.both = await look();
      f.dispose();

      // ---- the same without a word about fills from the page: the player reads its own framed box
      // (a block 8 × 8 µm, two layers, lines 0.1 µm apart at a power below the threshold of a single line; maxCells forces the box)
      let BLOCK = "LaserPower 31\nScanSpeed 10000\n";
      for (const z of [0, 0.25]) for (let i = 0; i <= 80; i++) { const y = (-4 + i * 0.1).toFixed(2); BLOCK += "-4 " + y + " " + z + "\n4 " + y + " " + z + "\nWrite\n"; }
      const g = await PrintLab.player(box("g"), { script: BLOCK, height: 220, autoplay: false, maxCells: 8000 });
      await g.setPhase("developed");
      const lookG = async () => ({ said: await settled(g), fates: tally(fates(g)), kinds: tally(kinds(g)), merged: g.P.mergedCount, half: [g.P.dim[0], g.P.dim0[0], g.P.dim[1], g.P.dim0[1]], note: g._notes.textContent });
      out.own = { n: g.P.n, under: g.P.under, sub: g.subBox, alone: await lookG() };
      await g.setPhase("write"); await tick(); out.own.writing = tally(kinds(g)); await g.setPhase("developed");
      g.setOutcome(ROUGH); out.own.rough = await lookG();
      g.setOutcome(Object.assign({}, ROUGH, { fills: [] })); out.own.pageSaysNone = await lookG();      // the page has looked at the fills itself: its list replaces the player's reading
      g.setOutcome(null); out.own.back = await lookG();
      g.dispose();

      // ---- layers that cannot touch (lines 0.5 µm apart, 1 µm from layer to layer), in a detail view
      let SHEETS = "LaserPower 50\nScanSpeed 10000\n";
      for (const z of [0.1, 1.1, 2.1]) for (let i = 0; i <= 16; i++) { const y = (-4 + i * 0.5).toFixed(1); SHEETS += "-6 " + y + " " + z + "\n6 " + y + " " + z + "\nWrite\n"; }
      const h = await PrintLab.player(box("h"), { script: SHEETS, height: 220, autoplay: false, maxCells: 8000 });
      await h.setPhase("developed");
      const lookH = async () => ({ said: await settled(h), fates: fates(h), key: keyOf(h).filter((k) => /maybe/.test(k)), note: h._notes.textContent });
      out.sheets = { sub: h.subBox, size: [h.job.segments[0].height, h.P.n], alone: await lookH() };
      h.setOutcome(Object.assign({}, ROUGH, { keptVolume: 4.4 })); out.sheets.rough = await lookH();
      const list = new Uint8Array(h.job.segments.length); for (let i = 0; i < list.length; i++) list[i] = i < 17 ? 1 : i < 34 ? 2 : 0;
      h.setOutcome(Object.assign({}, ROUGH, { keptVolume: 4.4, verdict: "part", basis: "lines", fates: list })); out.sheets.told = await lookH();
      h.dispose();

      // ---- where the detail box goes: on the structure, not on a label beside it, and never on the empty space between lines
      const centre = (p) => { const b = p.field.box; return [(b[0][0] + b[1][0]) / 2, (b[0][1] + b[1][1]) / 2, b[1][0] - b[0][0]]; };
      let HATCH = "LaserPower 50\nScanSpeed 10000\n";
      for (let i = 0; i <= 60; i++) { const y = (-6 + i * 0.2).toFixed(1); HATCH += "-6 " + y + " 0.2\n6 " + y + " 0.2\nWrite\n"; }
      const b = await PrintLab.player(box("b"), { script: HATCH + "MoveStageX 30\nWriteText \"P 60\"\n", height: 200, autoplay: false, maxCells: 8000 });
      let strokes = 0, tx = [Infinity, -Infinity];
      for (let k = 0; k < b.P.n; k++) if (b.P.text[k]) { strokes++; tx = [Math.min(tx[0], b.P.A[3 * k], b.P.B[3 * k]), Math.max(tx[1], b.P.A[3 * k], b.P.B[3 * k])]; }
      out.place = { sub: b.subBox, strokes: strokes, text: tx, label: centre(b) };
      await b.load(HATCH); out.place.block = centre(b);
      await b.load("LaserPower 50\nScanSpeed 10000\nWriteText \"P 60\"\n"); out.place.textOnly = { sub: b.subBox, strokes: Array.from(b.P.text).reduce((s, v) => s + v, 0), c: b.subBox ? centre(b) : null, x: [b.P.sample[0][0], b.P.sample[1][0]] };
      // two lines 24 µm apart: the box holds one of them
      await b.load("LaserPower 50\nScanSpeed 10000\n-12 -12 0.2\n12 -12 0.2\nWrite\n-12 12 0.2\n12 12 0.2\nWrite\n");
      const fb = b.field.box; out.place.far = { sub: b.subBox, y: [fb[0][1], fb[1][1]], holds: (fb[0][1] < -12 && fb[1][1] > -12) || (fb[0][1] < 12 && fb[1][1] > 12) };
      b.dispose();
      return out;
    });
    const COARSE = "the dose field is too coarse for these lines";
    check("a job the page's field cannot follow: the status repeats the report's verdict with what it rests on (" + r.verdict.boxes + ")",
      r.verdict.boxes === "developed: the print stands, about 44 µm³ of polymer (estimated from the size of each line and from fine boxes of the dose field)" &&
      r.verdict.lines === "developed: the print stands in part, about 44 µm³ of polymer (read from the size of each line)" &&
      r.verdict.nothing === "developed: nothing stays on the glass (read from the size of each line)" &&
      r.verdict.words === "developed: the print stands (read from the size of the lines and a fine box)" &&
      r.verdict.bare === "developed: the print stands (the report's reading: " + COARSE + ")", r.verdict);
    check("... where the report has no verdict the status says \"not judged\", and never \"the print stands\" or \"nothing stays\" (" + r.verdict.unknownBare + ")",
      r.verdict.unknown === "developed: not judged: " + COARSE + " to say what stays · 4 line segments not known to be attached (drawn see-through)" && r.verdict.unknownBare === r.verdict.unknown &&
      r.verdict.without === "developed: about 44 µm³ of polymer stay (an estimate: " + COARSE + ")", r.verdict);
    check("... and where the page's field follows the lines: the same short verdict with the numbers of the field", r.verdict.resolved === "developed: the print stands in part, 1.20 µm³ of polymer", r.verdict.resolved);
    check("outcome.fates for such a job: stays, washes away, not known to be attached, line by line; the status counts them and the key names what is drawn see-through",
      r.lines.fates === "0012" && r.lines.unknown === 1 && r.lines.key.length === 1 && /^maybe:not known to be attached:shown$/.test(r.lines.key[0]) &&
      r.lines.said === "developed: the print stands in part, about 3.0 µm³ of polymer (read from the size of each line) · 1 line segment washed away · 1 line segment not known to be attached (drawn see-through)", r.lines);
    check("... a list of another length is ignored, and setOutcome(null) returns to the player's own picture",
      r.lines.wrong.fates === r.lines.own.fates && r.lines.wrong.key === 0 && !/not known/.test(r.lines.wrong.said) && r.lines.back.fates === r.lines.own.fates && r.lines.back.said === r.lines.own.said, [r.lines.wrong, r.lines.back, r.lines.own]);
    check("in the picture a line that is not known to be attached is see-through (" + r.pixels.maybe + " of " + r.pixels.solid + " pixels), one that washes away is not drawn",
      r.pixels.solid > 200 && r.pixels.maybe > 0.3 * r.pixels.solid && r.pixels.maybe < 0.7 * r.pixels.solid && r.pixels.gone === 0 && r.pixels.mixed > r.pixels.maybe && r.pixels.mixed < r.pixels.solid, r.pixels);
    const fl = r.fill;
    check("a fill of lines below the threshold, alone: every line is dashed and washes away as a line (the dose surface shows what they harden together)",
      fl.state === "under" && fl.alone.kinds === "0/" + fl.n + "/0" && fl.alone.fates === "0/" + fl.n + "/0" && fl.alone.merged === 0 && fl.alone.key.some((k) => /^under:below threshold:shown$/.test(k)), fl.alone);
    check("outcome.fills with closes: true: the lines stay and are one body, at least 1.1 hatch wide and 1.1 layer tall, and the caption says that they harden together (the surface of the whole job shows the fill itself)",
      fl.closes.kinds === fl.n + "/0/0" && fl.closes.fates === fl.n + "/0/0" && fl.closes.merged === fl.n && fl.under === fl.n &&
      Math.abs(fl.closes.half[0] - 0.055) < 1e-6 && fl.closes.half[0] > fl.closes.half[1] && Math.abs(fl.closes.half[2] - 0.165) < 1e-6 && fl.closes.half[2] > fl.closes.half[3] &&
      /The lines of the hatched fill harden together, though each alone is below the threshold\. /.test(fl.closes.note) && !/is drawn at least as wide/.test(fl.closes.note) &&
      fl.closes.said === "developed: the print stands, about 0.50 µm³ of polymer (estimated from the size of each line and from fine boxes of the dose field)", fl.closes);
    check("... in the Writing view each line is what its own dose makes of it (dashed, thin), in the Dose view the body; the key \"below threshold\" belongs to the Writing view then",
      fl.writing.kinds === "0/" + fl.n + "/0" && fl.writing.half[0] === fl.writing.half[1] && fl.dose.kinds === fl.n + "/0/0" && fl.dose.half[0] > fl.dose.half[1] &&
      fl.writing.key.some((k) => /^under alone:below threshold:shown$/.test(k)) && fl.closes.key.some((k) => /^under alone:below threshold:hidden$/.test(k)), [fl.writing, fl.dose, fl.closes.key]);
    check("outcome.fills: attached: false draws the fill see-through; closes: false and a fill of the wrong shape change nothing",
      fl.loose.fates === "0/0/" + fl.n && / · 12 line segments not known to be attached \(drawn see-through\)$/.test(fl.loose.said) && fl.open.fates === fl.alone.fates && fl.open.kinds === fl.alone.kinds && fl.open.merged === 0 &&
      fl.wrong.fates === fl.alone.fates && fl.wrong.merged === 0, [fl.loose, fl.open, fl.wrong]);
    check("fates and fills together: the list says which lines stay, the fill how they are drawn", fl.both.fates === "6/6/0" && fl.both.kinds === fl.n + "/0/0" && fl.both.merged === fl.n, fl.both);
    const ow = r.own;
    check("a dense fill below the single-line threshold in a detail view, player alone: the box shows that the lines harden together, and the whole fill is drawn as one body that stays (" + ow.alone.said + ")",
      ow.sub && ow.under === ow.n && ow.n === 162 && ow.alone.merged === ow.n && ow.alone.fates === ow.n + "/0/0" && ow.alone.kinds === ow.n + "/0/0" && ow.alone.half[0] > ow.alone.half[1] && ow.alone.half[2] > ow.alone.half[3] &&
      /^developed, detail view: about [\d.]+ µm³ of polymer stay inside the framed box$/.test(ow.alone.said) && /The lines of the hatched fill harden together, though each alone is below the threshold: outside the Writing view each is drawn at least as wide as the hatch distance and as tall as the layer distance\./.test(ow.alone.note) && ow.writing === "0/" + ow.n + "/0", ow);
    check("... with a page's result the player reads no fill for itself: with a list from the page (also an empty one) and without one the lines are separate lines, and nothing is claimed of them",
      ow.rough.merged === 0 && ow.rough.fates === "0/" + ow.n + "/0" && ow.rough.said === "developed, whole job: " + COARSE + " to say what stays" && ow.rough.half[0] === ow.rough.half[1] &&
      !/harden together|holds/.test(ow.rough.note + ow.pageSaysNone.note) &&
      ow.pageSaysNone.merged === 0 && ow.pageSaysNone.fates === "0/" + ow.n + "/0" && ow.back.merged === ow.n && ow.back.said === ow.alone.said, [ow.rough, ow.pageSaysNone, ow.back]);
    const sh = r.sheets, count = (s) => [0, 1, 2].map((c) => s.split(String(c)).length - 1).join("/");
    check("layers that cannot touch, in a detail view: alone the player draws the lines outside its box as standing and says that this is assumed",
      sh.sub && sh.size[0] < 0.9 && sh.size[1] === 51 && count(sh.alone.fates) === "51/0/0" && /polymer that leaves the box counts as attached/.test(sh.alone.note) && sh.alone.key.length === 0, sh.alone);
    check("... told that the page's field cannot follow the job, only the layer whose own size reaches the glass stands; the others are see-through and counted (" + sh.rough.said + ")",
      sh.rough.fates === "0".repeat(17) + "2".repeat(34) && sh.rough.key.length === 1 &&
      sh.rough.said === "developed, whole job: about 4.4 µm³ of polymer stay (an estimate: " + COARSE + ") · 34 line segments not known to be attached (drawn see-through)" &&
      /solid where its own size reaches the glass, see-through where nothing says that it is attached\./.test(sh.rough.note) && !/counts as attached/.test(sh.rough.note), sh.rough);
    check("... and with the page's list line by line the picture is that list",
      sh.told.fates === "0".repeat(17) + "2".repeat(17) + "1".repeat(17) && / · 17 line segments washed away · 17 line segments not known to be attached \(drawn see-through\)$/.test(sh.told.said) &&
      /what becomes of each is taken from the result for the whole job/.test(sh.told.note), sh.told);
    const pl = r.place;
    check("the detail box sits on the structure, not on a label beside it (box at x = " + pl.label[0].toFixed(1) + ", the label at x = " + pl.text.map((v) => v.toFixed(0)).join(" to ") + ")",
      pl.sub && pl.strokes > 5 && Math.min(Math.abs(pl.text[0]), Math.abs(pl.text[1])) > 20 && Math.abs(pl.label[0]) < 6 && Math.abs(pl.label[1]) < 6, pl);
    check("... in the middle of an evenly hatched block, on the text when the job is text only, and on one of two lines far apart (never on the space between them)",
      Math.abs(pl.block[0]) < 0.6 * pl.block[2] && Math.abs(pl.block[1]) < 0.6 * pl.block[2] &&
      (!pl.textOnly.sub || (pl.textOnly.c[0] >= pl.textOnly.x[0] && pl.textOnly.c[0] <= pl.textOnly.x[1])) && pl.textOnly.strokes > 5 && pl.far.sub && pl.far.holds, pl);
    check("verdict, lines, fills, detail box: no console errors", errors.length === 0, errors.slice(0, 4));
    await page.close();
  }

  /* ------- the verdict of the page's report, line by line: the status, the lines and the surface follow it --- */
  {
    const page = await browser.newPage({ viewport: { width: 760, height: 620 } }), errors = [];
    watch(page, errors);
    await page.goto("file://" + fixture());
    const r = await page.evaluate(async () => {
      const main = document.getElementById("main"), out = {};
      const box = (id) => { const d = document.createElement("div"); d.className = "animation"; d.id = id; main.appendChild(d); return d; };
      const tick = () => new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res)));
      const said = (p) => (p.root.querySelector(".s3d-status") || {}).textContent || "";
      const settled = async (p) => { await p.seek(1); await tick(); return said(p); };       // the whole job, its result worked out
      const fates = (p) => Array.from(p.P.kind).filter((v, i) => i % 2 === 1).join("");      // per exposure: 0 stays, 1 washed away, 2 not known to be attached
      const kinds = (p) => Array.from(p.P.kind).filter((v, i) => i % 2 === 0).join("");      // per exposure: 0 solid, 1 dashed (below the threshold), 2 over-exposed
      const own = (p) => ({ kept: p.developed.stats.keptVolume, washed: p.developed.stats.washedVolume });
      const keyOf = (p) => Array.from(p.hudKey.children).map((n) => n.className + ":" + n.textContent + ":" + (getComputedStyle(n).display !== "none" ? "shown" : "hidden"));
      // the verdict item of a report, as PrintSim.inspect hands it out: verdict, basis and the fates of the line segments (1 stays, 0 washes away, 2 not known)
      const told = (verdict, list, more) => Object.assign({ resolved: true, verdict: verdict, basis: "field", fates: new Uint8Array(list), keptVolume: 0.61, washedVolume: 0.44, washedParts: 0, keptAt: null }, more || {});

      // ---- a job the page's field follows: two posts, a bar on them, a bar in the liquid
      const BRIDGE = "LaserPower 50\nScanSpeed 10000\n-2 -1 0\n-2 -1 1.5\nWrite\n2 -1 0\n2 -1 1.5\nWrite\n-2.5 -1 1.5\n2.5 -1 1.5\nWrite\n-2.5 1 1.5\n2.5 1 1.5\nWrite\n";
      const a = await PrintLab.player(box("a"), { script: BRIDGE, height: 200, autoplay: false });
      await a.setPhase("developed");
      const tell = async (o) => { a.setOutcome(o); const text = await settled(a); return { said: text, fates: fates(a), own: own(a), key: keyOf(a).filter((k) => /maybe/.test(k)).length }; };
      out.alone = { said: await settled(a), fates: fates(a), own: own(a) };
      // the report of this very job, from the model (what a page hands over)
      const f = PrintSim.field(a.job, { box: a.job.fieldBox, maxCells: 400000, maxSide: 400 }); f.addUntil(Infinity, Infinity);
      const facts = PrintSim.inspect(a.job, PrintSim.develop(f, {}))[0].facts;
      out.model = { verdict: facts.verdict, fates: facts.fates ? Array.from(facts.fates).join("") : null };
      out.part = await tell(told("part", [1, 1, 1, 0], { washedParts: 1 }));
      out.partNoParts = await tell(told("part", [1, 1, 1, 0]));                               // the report names what washes away and counts no loose parts
      out.stands = await tell(told("stands", [1, 1, 1, 1], { keptVolume: 1.1, washedVolume: 0 }));
      out.nothing = await tell(told("nothing", [0, 0, 0, 0], { keptVolume: 0.00006, washedVolume: 1.1 }));       // (a film on the glass that the report does not count)
      out.nothingBare = await tell({ resolved: true, verdict: "nothing", keptVolume: 1.2, washedVolume: 0, washedParts: 0, fates: null, keptAt: null });
      out.open = await tell(told("part", [1, 2, 0, 2]));
      out.unknown = await tell(told("unknown", [2, 2, 2, 2], { basis: "none", keptVolume: 0.5 }));
      out.wrongLength = await tell(told("part", [0, 0]));
      out.pending = await tell({ pending: true, verdict: "nothing", fates: new Uint8Array(4) });
      a.setOutcome(null); out.back = { said: await settled(a), fates: fates(a), own: own(a) };
      a.dispose();

      // ---- layers that cannot touch, in a detail view, on a page whose field cannot follow the job: the report
      // says "stands in part", and its list washes the upper layers away
      let SHEETS = "LaserPower 50\nScanSpeed 10000\n";
      for (const z of [0.1, 1.1, 2.1]) for (let i = 0; i <= 16; i++) { const y = (-4 + i * 0.5).toFixed(1); SHEETS += "-6 " + y + " " + z + "\n6 " + y + " " + z + "\nWrite\n"; }
      const h = await PrintLab.player(box("h"), { script: SHEETS, height: 220, autoplay: false, maxCells: 8000 });
      await h.setPhase("developed");
      const list = new Uint8Array(h.job.segments.length); for (let i = 0; i < list.length; i++) list[i] = i < 17 ? 1 : 0;
      h.setOutcome({ resolved: false, verdict: "part", basis: "lines", fates: list, keptVolume: 4.4, washedVolume: null, washedParts: 0, keptAt: null });
      out.sheets = { sub: h.subBox, said: await settled(h), fates: fates(h), key: keyOf(h).filter((k) => /maybe/.test(k)).length, note: h._notes.textContent, own: own(h) };
      // ... and the other way round: a list that lets every line stay keeps, inside the box, the sheets that do not touch the glass there
      h.setOutcome({ resolved: false, verdict: "stands", basis: "boxes", fates: new Uint8Array(list.length).fill(1), keptVolume: 13, washedVolume: null, washedParts: 0, keptAt: null });
      out.sheetsAll = { said: await settled(h), fates: fates(h), own: own(h) };
      h.dispose();

      // ---- a line the verdict lets stay is never the dashed ghost of a line below the threshold
      let DENSE = "LaserPower 31\nScanSpeed 10000\n";
      for (let i = 0; i < 12; i++) DENSE += "0 " + (i * 0.1).toFixed(2) + " 0.1\n6 " + (i * 0.1).toFixed(2) + " 0.1\nWrite\n";
      const d = await PrintLab.player(box("d"), { script: DENSE, height: 200, autoplay: false });
      const n = d.job.segments.length;
      await d.setPhase("developed");
      const look = async () => ({ said: await settled(d), fates: fates(d), kinds: kinds(d), key: keyOf(d).filter((k) => /under/.test(k)) });
      out.dense = { n: n, state: d.job.segments[0].state, alone: await look() };
      d.setOutcome({ resolved: false, verdict: "stands", basis: "boxes", fates: new Uint8Array(n).fill(1), keptVolume: 0.5, washedVolume: null, washedParts: 0, keptAt: null });
      out.dense.stays = await look();
      await d.setPhase("dose"); await tick(); out.dense.dose = kinds(d);
      await d.setPhase("write"); await tick(); out.dense.writing = { kinds: kinds(d), key: keyOf(d).filter((k) => /under/.test(k)) };
      await d.setPhase("developed");
      const halfList = new Uint8Array(n); for (let i = 0; i < n; i++) halfList[i] = i < 6 ? 1 : 0;
      d.setOutcome({ resolved: false, verdict: "part", basis: "boxes", fates: halfList, keptVolume: 0.2, washedVolume: null, washedParts: 0, keptAt: null });
      out.dense.half = await look();
      d.dispose();

      // ---- the point exposures have a list of their own
      const DOTS = "LaserPower 60\nPulsedMode\nExposureTime 2\n0 0 0.2\nWrite\n2 0 0.2\nWrite\nContinuousMode\nScanSpeed 10000\n-3 2 0.2\n3 2 0.2\nWrite\n";
      const q = await PrintLab.player(box("q"), { script: DOTS, height: 200, autoplay: false, box: false });
      await q.setPhase("developed");
      out.dots = { segs: q.job.segments.length, dots: q.job.dots.length, order: Array.from(q.P.seg).join(",") };
      q.setOutcome({ resolved: false, verdict: "part", basis: "lines", fates: new Uint8Array([2]), dotFates: new Uint8Array([1, 0]), keptVolume: null });
      out.dots.said = await settled(q); out.dots.fates = fates(q);
      q.dispose();
      return out;
    });
    const COARSE = "the dose field is too coarse for these lines";
    check("the model's own report of the bridge hands out the list that the picture reads: 1 stays, 0 washes away (" + r.model.fates + ")", r.model.verdict === "part" && r.model.fates === "1110", r.model);
    check("outcome.fates is the verdict line by line (1 stays, 0 washes away): the bar in the liquid is gone, and the status is the report's verdict with its numbers (" + r.part.said + ")",
      r.part.fates === "0001" && r.part.said === "developed: the print stands in part, 0.61 µm³ of polymer, 1 loose part washed away", r.part);
    check("... where the report counts no loose parts (washedParts 0) the status counts none: it names the line segments that the list washes away",
      r.partNoParts.said === "developed: the print stands in part, 0.61 µm³ of polymer · 1 line segment washed away" && !/loose/.test(r.partNoParts.said), r.partNoParts);
    check("verdict \"stands\": every line stays, in the lines and in the surface (the player's own field alone would wash the bar in the liquid away)",
      r.stands.said === "developed: the print stands, 1.10 µm³ of polymer" && r.stands.fates === "0000" && r.alone.own.washed > 0.1 && r.stands.own.washed === 0 && r.stands.own.kept > r.alone.own.kept, [r.stands, r.alone]);
    check("verdict \"nothing\": no kept volume, no loose part that the report does not count, no line and no surface left standing (" + r.nothing.said + ")",
      r.nothing.said === "developed: nothing stays on the glass" && r.nothing.fates === "1111" && r.nothing.own.kept === 0 &&
      r.nothingBare.said === "developed: nothing stays on the glass" && r.nothingBare.fates === "1111" && r.nothingBare.own.kept === 0, [r.nothing, r.nothingBare]);
    check("not known (2) is drawn see-through and counted beside what washes away, in line segments as the report counts",
      r.open.fates === "0212" && r.open.key === 1 && r.open.said === "developed: the print stands in part, 0.61 µm³ of polymer · 1 line segment washed away · 2 line segments not known to be attached (drawn see-through)", r.open);
    check("verdict \"unknown\": the status says \"not judged\", never \"stands\" or \"nothing stays\", and gives no volume that stays",
      r.unknown.said === "developed: not judged: see the print report · 4 line segments not known to be attached (drawn see-through)" && r.unknown.fates === "2222", r.unknown);
    check("a list of another length is not used, a pending outcome neither, and setOutcome(null) returns to the player's own picture",
      r.wrongLength.fates === r.alone.fates && !/line segment/.test(r.wrongLength.said) && r.pending.said === "working out what hardened…" && r.back.said === r.alone.said && r.back.fates === r.alone.fates &&
      Math.abs(r.back.own.kept - r.alone.own.kept) < 1e-9, [r.wrongLength, r.pending, r.back, r.alone]);
    const sh = r.sheets;
    check("a job the page's field cannot follow, report \"stands in part\": the layers its list washes away are gone, not \"not known to be attached\" (" + sh.said + ")",
      sh.sub && sh.fates === "0".repeat(17) + "1".repeat(34) && sh.key === 0 && !/not known/.test(sh.said) &&
      sh.said === "developed, whole job: the print stands in part, about 4.4 µm³ of polymer (read from the size of each line) · 34 line segments washed away" &&
      /what becomes of each is taken from the result for the whole job/.test(sh.note), sh);
    check("... and inside the framed box the surface follows the same list: sheets that the list lets stay are kept there too",
      r.sheetsAll.fates === "0".repeat(51) && r.sheetsAll.own.kept > 1.5 * sh.own.kept && r.sheetsAll.own.washed === 0 && sh.own.washed > 0 &&
      r.sheetsAll.said === "developed, whole job: the print stands, about 13 µm³ of polymer (estimated from the size of each line and from fine boxes of the dose field)", [r.sheetsAll, sh.own]);
    const dn = r.dense;
    check("lines below the threshold that the verdict lets stay are not dashed in the Dose and Developed views (in the Writing view each is what its own dose makes of it)",
      dn.state === "under" && dn.alone.kinds === "1".repeat(dn.n) && dn.alone.fates === "1".repeat(dn.n) &&
      dn.stays.kinds === "0".repeat(dn.n) && dn.stays.fates === "0".repeat(dn.n) && dn.dose === "0".repeat(dn.n) && dn.writing.kinds === "1".repeat(dn.n) &&
      dn.stays.key.some((k) => /^under alone:below threshold:hidden$/.test(k)) && dn.writing.key.some((k) => /^under alone:below threshold:shown$/.test(k)), dn);
    check("... those it washes away stay dashed and are not counted as washed-away polymer (they hardened nothing on their own)",
      dn.half.kinds === "0".repeat(6) + "1".repeat(6) && dn.half.fates === "0".repeat(6) + "1".repeat(6) && !/washed away/.test(dn.half.said) && dn.half.key.some((k) => /^under:below threshold:shown$/.test(k)), dn.half);
    check("outcome.dotFates: the same for point exposures, counted as points (" + r.dots.said + ")",
      r.dots.segs === 1 && r.dots.dots === 2 && r.dots.fates === "012" && / · 1 point washed away · 1 line segment not known to be attached \(drawn see-through\)$/.test(r.dots.said), r.dots);
    check("the verdict line by line: no console errors", errors.length === 0, errors.slice(0, 4));
    await page.close();
  }

  /* ------- one page, one answer: fills, weak lines, "not judged", "nothing stays", the volume and the points as the report has them --- */
  {
    const page = await browser.newPage({ viewport: { width: 760, height: 620 } }), errors = [];
    watch(page, errors);
    await page.goto("file://" + fixture());
    const r = await page.evaluate(async () => {
      const main = document.getElementById("main"), out = { all: [] };
      const box = (id) => { const d = document.createElement("div"); d.className = "animation"; d.id = id; main.appendChild(d); return d; };
      const tick = () => new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res)));
      const said = (p) => (p.root.querySelector(".s3d-status") || {}).textContent || "";
      const settled = async (p) => { await p.seek(1); await tick(); out.all.push(said(p), p._notes.textContent); return said(p); };
      const fates = (p) => Array.from(p.P.kind).filter((v, i) => i % 2 === 1).join("");      // per exposure: 0 stays, 1 gone, 2 not known to be attached
      const tally = (t) => [0, 1, 2].map((c) => t.split(String(c)).length - 1).join("/");
      const own = (p) => ({ kept: p.developed.stats.keptVolume, washed: p.developed.stats.washedVolume });
      const keyOf = (p) => Array.from(p.hudKey.children).filter((n) => getComputedStyle(n).display !== "none").map((n) => n.textContent).join("|");
      const shot = (p) => {
        const st = p.stage; st._content = true; st._render();
        const c = document.createElement("canvas"); c.width = st.canvas.width; c.height = st.canvas.height;
        const g = c.getContext("2d"); g.fillStyle = "#0c111c"; g.fillRect(0, 0, c.width, c.height); g.drawImage(st.canvas, 0, 0);
        return g.getImageData(0, 0, c.width, c.height);
      };
      const differ = (a, b) => { let n = 0; for (let i = 0; i < a.data.length; i += 4) if (Math.abs(a.data[i] - b.data[i]) + Math.abs(a.data[i + 1] - b.data[i + 1]) + Math.abs(a.data[i + 2] - b.data[i + 2]) > 30) n++; return n; };
      const tubesSeen = (p) => { p._apply(0); const a = shot(p); p.paths.object.visible = false; const b = shot(p); p.paths.object.visible = true; return differ(a, b); };
      // the facts of the first item of a report, handed on as they are (one shape in every case)
      const facts = (job, o) => Object.assign({ job: job, resolved: false, estimate: true, verdict: "stands", basis: "boxes", fates: new Uint8Array(job.segments.length).fill(1), dotFates: new Uint8Array(job.dots.length).fill(1),
        fills: [], keptVolume: null, lineVolume: null, washedVolume: null, washedParts: null, partsCounted: false, keptAt: null }, o);
      // ... and those the model itself finds for a job
      const model = (job) => {
        const f = PrintSim.field(job, { box: job.fieldBox, maxCells: 1200000, maxSide: 400 }); f.addUntil(Infinity, Infinity);
        const rep = PrintSim.inspect(job, PrintSim.develop(f, {})), x = rep[0].facts;
        return { rep: rep, o: { job: job, resolved: x.resolved, estimate: x.estimate, verdict: x.verdict, basis: x.basis, fates: x.fates, dotFates: x.dotFates, fills: x.fills, keptVolume: x.keptVolume, washedVolume: x.washedVolume, washedParts: x.washedParts, partsCounted: x.partsCounted, keptAt: null } };
      };

      // ---- a plate with a square hole, hatched 0.25 µm by 0.5 µm: its lines do not harden through (a detail view)
      let PLATE = "LaserPower 45\nScanSpeed 10000\n";
      for (const z of [0.1, 0.6, 1.1]) for (let i = 0; i <= 32; i++) {
        const y = -4 + i * 0.25, at = " " + y.toFixed(2) + " " + z + "\n";
        PLATE += Math.abs(y) < 1.6 ? "-4" + at + "-1.6" + at + "Write\n1.6" + at + "4" + at + "Write\n" : "-4" + at + "4" + at + "Write\n";
      }
      const p = await PrintLab.player(box("p"), { script: PLATE, height: 260, autoplay: false, maxCells: 8000 });
      await p.setPhase("developed");
      const n = p.job.segments.length, flags = new Uint8Array(n).fill(1);
      const fill = (o) => Object.assign({ flags: flags, closes: false, share: 0.52, joins: true, attached: true, hatch: 0.25, layer: 0.5, power: 45, closesAt: 59 }, o);
      const look = async () => ({ said: await settled(p), note: p._notes.textContent, merged: p.P.mergedCount, tall: p.P.tallCount || 0, fates: tally(fates(p)), half: [p.P.dim[0], p.P.dim0[0], p.P.dim[1], p.P.dim0[1]] });
      out.plate = { n: n, sub: p.subBox, alone: await look() };
      p.setOutcome({ job: p.job, pending: true }); await p.seek(1); await tick(); out.plate.pending = { merged: p.P.mergedCount, half: [p.P.dim[0], p.P.dim0[0]], note: p._notes.textContent }; out.all.push(said(p));
      p.setOutcome(facts(p.job, { fills: [fill({})], keptVolume: 71.24 })); out.plate.open = await look();
      out.plate.dose = await p.setPhase("dose").then(tick).then(() => [p.P.dim[0], p.P.dim[1]]); out.plate.writing = await p.setPhase("write").then(tick).then(() => [p.P.dim[0], p.P.dim[1]]); await p.setPhase("developed");
      p.setOutcome(facts(p.job, { fills: [fill({ joins: false })], keptVolume: 71.24 })); out.plate.threads = await look();
      p.setOutcome(facts(p.job, { fills: [fill({ closes: null, joins: null, share: null })], keptVolume: 71.24 })); out.plate.unlooked = await look();
      p.setOutcome(facts(p.job, { fills: undefined, keptVolume: 71.24 })); out.plate.silent = await look();
      p.setOutcome(facts(p.job, { fills: [fill({ closes: true, share: 1 })], keptVolume: 71.24 })); out.plate.closed = await look();
      // several fills in one job: the caption says which of them it speaks of
      const first = Uint8Array.from(flags, (v, i) => i < n / 2 ? 1 : 0), second = Uint8Array.from(flags, (v, i) => i < n / 2 ? 0 : 1), a = (o) => fill(Object.assign({ flags: first }, o)), b = (o) => fill(Object.assign({ flags: second }, o));
      out.plate.two = {};
      for (const [k, list] of Object.entries({ power: [a({ closes: true, power: 70 }), b({ power: 38 })], speed: [a({ closes: true, speed: 5000 }), b({ speed: 20000 })], alike: [a({ closes: true }), b({})], closed: [a({ closes: true }), b({ closes: true })], open: [a({}), b({ power: 50 })],
        unlooked: [a({ closes: true, power: 70 }), b({ closes: null, joins: null, power: 38 })] })) { p.setOutcome(facts(p.job, { fills: list, keptVolume: 71.24 })); out.plate.two[k] = await look(); }
      // (a job small enough for a surface of the whole: the caption speaks of the fill, not of lines that are not drawn)
      const small = await PrintLab.player(box("s"), { script: PLATE, height: 160, autoplay: false }); await small.setPhase("developed");
      small.setOutcome(facts(small.job, { resolved: true, estimate: false, basis: "field", fills: [fill({})], keptVolume: 71.24 })); out.plate.small = { said: await settled(small), note: small._notes.textContent, sub: small.subBox, tubes: small.P.tubes }; small.dispose();
      // the hole is empty: seen from above, its middle shows what is there without any line
      p.setOutcome(facts(p.job, { fills: [fill({})], keptVolume: 71.24 })); await settled(p);
      p.setView({ azimuth: 0, elevation: 89, zoom: 1 }, true); await tick(); p._apply(0);
      const withLines = shot(p); p.paths.object.visible = false; const bare = shot(p); p.paths.object.visible = true;
      let x0 = 1e9, x1 = -1, y0 = 1e9, y1 = -1; const W = withLines.width, H = withLines.height, seen = new Uint8Array(W * H);
      for (let i = 0; i < W * H; i++) if (Math.abs(withLines.data[4 * i] - bare.data[4 * i]) > 24) { seen[i] = 1; const x = i % W, y = (i / W) | 0; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      const share = (fx0, fx1, fy0, fy1) => { let a = 0, b = 0; for (let y = Math.round(y0 + fy0 * (y1 - y0)); y < y0 + fy1 * (y1 - y0); y++) for (let x = Math.round(x0 + fx0 * (x1 - x0)); x < x0 + fx1 * (x1 - x0); x++) { a++; b += seen[y * W + x]; } return a ? b / a : -1; };
      out.plate.hole = share(0.42, 0.58, 0.42, 0.58); out.plate.body = share(0.03, 0.25, 0.8, 0.97); out.plate.px = [x1 - x0, y1 - y0];

      // ---- the report does not judge the job: see-through, the surface in the box too, no volume, nothing "washes away"
      p.setView({ azimuth: 34, elevation: 19, zoom: 1 }, true);
      const some = new Uint8Array(n).fill(2); some[0] = 0;
      p.setOutcome(facts(p.job, { verdict: "unknown", basis: "none", fates: some, keptVolume: 55, lineVolume: 71, washedParts: 4, fills: [fill({ closes: null, joins: null })] }));
      out.unknown = await look(); Object.assign(out.unknown, { own: own(p), surface: [p.solid.transparent, p.solid.opacity], key: keyOf(p) });
      p.setOutcome(facts(p.job, { verdict: "unknown", basis: "none", fates: null, dotFates: null, fills: undefined })); out.unknown.bare = { said: await settled(p), fates: tally(fates(p)) };
      p.setOutcome(facts(p.job, { fills: [fill({})], keptVolume: 71.24 })); await settled(p); out.unknown.after = [p.solid.transparent, p.solid.opacity];
      p.dispose();

      // ---- strong lines on the glass and weak single lines beside them: the weak ones are empty glass, and they washed nothing away
      let WEAK = "ScanSpeed 10000\n";
      for (let i = 0; i < 6; i++) WEAK += "LaserPower " + (i < 2 ? 50 : 20) + "\n-6 " + (i * 2 - 5) + " 0.2\n6 " + (i * 2 - 5) + " 0.2\nWrite\n";
      const w = await PrintLab.player(box("w"), { script: WEAK, height: 200, autoplay: false, box: false });
      await w.setPhase("developed");
      w.setOutcome(facts(w.job, { verdict: "part", basis: "lines", fates: new Uint8Array([1, 1, 0, 0, 0, 0]), keptVolume: 1.43 }));
      out.weak = { said: await settled(w), fates: fates(w), key: keyOf(w), states: w.job.segments.map((q) => q.state).join() };
      w.paths.object.castShadow = false; out.weak.pixels = tubesSeen(w);
      w.setOutcome(facts(w.job, { verdict: "part", basis: "lines", fates: new Uint8Array([1, 1, 2, 2, 2, 2]), keptVolume: 1.43 })); await settled(w); out.weak.open = tubesSeen(w);
      w.setOutcome(facts(w.job, { verdict: "nothing", basis: "lines", fates: new Uint8Array(6), keptVolume: 0, washedParts: 6, partsCounted: true })); out.weak.nothing = { said: await settled(w), pixels: tubesSeen(w) };
      // a line just above the threshold whose flat cross-section ends below the surface: in the glass, as the report counts it
      await w.load("ScanSpeed 10000\nLaserPower 50\n-3 -1 0.2\n3 -1 0.2\nWrite\nLaserPower 35.4\n-3 1 -0.08\n3 1 -0.08\nWrite\n"); await w.setPhase("developed");
      const wm = model(w.job); w.setOutcome(wm.o);
      out.flat = { said: await settled(w), glass: w.job.segments.map((q) => [q.state, q.glass, q.height]), fates: Array.from(wm.o.fates).join(""), sunk: Array.from(w.P.glass).join(""), tube: w.P.vox[3] };
      w.dispose();

      // ---- layers that the samples of the box show as touching, and that the report knows not to: the surface follows the report
      let LAYERS = "LaserPower 50\nScanSpeed 10000\n";
      for (let k = 0; k < 4; k++) for (let i = 0; i <= 16; i++) LAYERS += "-4 " + (i * 0.5 - 4) + " " + (0.1 + 0.6 * k).toFixed(1) + "\n4 " + (i * 0.5 - 4) + " " + (0.1 + 0.6 * k).toFixed(1) + "\nWrite\n";
      const y = await PrintLab.player(box("y"), { script: LAYERS, height: 200, autoplay: false, maxCells: 30000 });
      await y.setPhase("developed"); await settled(y);
      const heights = () => { const g = y.field, d = y.developed, nxy = g.dims[0] * g.dims[1], top = { kept: 0, washed: 1e9 }; for (let c = 0; c < g.data.length; c++) { const z = g.box[0][2] + ((c / nxy) | 0) * g.cell[2]; if (d.kept[c] > 0 && z > top.kept) top.kept = z; if (d.washed[c] > 0 && z < top.washed) top.washed = z; } return top; };
      out.layers = { sub: y.subBox, alone: heights() };
      const bottom = Uint8Array.from(y.job.segments, (q, i) => i < 17 ? 1 : 0);
      y.setOutcome(facts(y.job, { verdict: "part", fates: bottom, keptVolume: 10 })); await settled(y); out.layers.told = heights();
      y.setOutcome(facts(y.job, { keptVolume: 40 })); await settled(y); out.layers.all = heights();
      // the caption is written once, also when the page's result comes before the picture is made
      const coming = y.load(LAYERS); y.setOutcome({ resolved: false, estimate: true, verdict: "part", basis: "boxes", fates: bottom, dotFates: new Uint8Array(0), fills: [], keptVolume: 10, partsCounted: false }); await coming;
      await y.setPhase("developed"); await settled(y); out.layers.note = y._notes.textContent;
      y.dispose();

      // ---- "nothing stays" stands alone; the volume in the figures of the report; the surface follows the points
      const FLOAT = "LaserPower 50\nScanSpeed 10000\n-2.5 1 1.5\n2.5 1 1.5\nWrite\n-2.5 -1 1.5\n2.5 -1 1.5\nWrite\n";
      const f = await PrintLab.player(box("f"), { script: FLOAT, height: 200, autoplay: false });
      await f.setPhase("developed");
      out.nothing = { alone: await settled(f), parts: f.developed.stats.washedParts };
      const fm = model(f.job); fm.o.partsCounted = undefined; fm.o.washedParts = 2;
      f.setOutcome(fm.o); out.nothing.page = await settled(f); out.nothing.verdict = fm.o.verdict;
      f.setOutcome({ resolved: true, keptVolume: 0, washedVolume: 1, washedParts: 2, fates: null, keptAt: null }); out.nothing.numbers = await settled(f);
      const LINES = "LaserPower 50\nScanSpeed 10000\n-3 0 0.2\n3 0 0.2\nWrite\n-3 1 0.2\n3 1 0.2\nWrite\n-3 1 2.2\n3 1 2.2\nWrite\n";
      await f.load(LINES); await f.setPhase("developed");
      const lm = model(f.job), dev = lm.rep.filter((q) => q.title === "Development")[0].text;
      f.setOutcome(lm.o); out.volume = { report: (/[\d.]+ µm³/.exec(dev) || [""])[0], status: await settled(f), all: [] };
      f.setOutcome(Object.assign({}, lm.o, { verdict: "part", washedParts: 5, partsCounted: false })); out.volume.uncounted = await settled(f);
      for (const v of [[1234.4, 0], [112.4, 0], [37.26, 0], [1.236, 0], [0.0061, 0], [0.0000023, 0], [1234.4, 1], [112.4, 1], [37.26, 1], [1.236, 1], [0.126, 1]]) {
        f.setOutcome(facts(f.job, { resolved: !v[1], estimate: !!v[1], basis: v[1] ? "lines" : "field", keptVolume: v[0] })); out.volume.all.push((/stands, (.*µm³)/.exec(await settled(f)) || ["", said(f)])[1]);
      }
      // a line whose end misses the surface by a rounding remainder does not run inside the glass; one that ends 50 nm below it does
      out.deep = []; for (const z of ["-0.00004", "-0.05"]) { await f.load("LaserPower 50\nScanSpeed 10000\n-3 0 0.2\n3 0 " + z + "\nWrite\n"); await f.setPhase("developed"); await settled(f); out.deep.push([f.P.deep > 0, /inside the glass/.test(keyOf(f))]); }
      // a structure that names its ground (a mirror): the word on the slab and in the key; the part of a line below the surface is drawn while it is written, not in the finished print
      const ground = async (z0, z1, word) => { await f.load("LaserPower 50\nScanSpeed 10000\n-3 0 " + z0 + "\n3 0 " + z1 + "\nWrite\n", { ground: word }); const at = {};
        for (const p of ["write", "dose", "developed"]) { await f.setPhase(p); await settled(f); at[p] = [!!f.paths.below && f.paths.below.visible, /inside the mirror: nothing hardens/.test(keyOf(f)), /inside the glass/.test(keyOf(f))].map(Number).join(""); }
        return [f.glassLabel.node.textContent, at.write, at.dose, at.developed].join(" "); };
      out.ground = { mirror: await ground("0.2", "-0.05", "mirror"), within: await ground("-1", "-1.5", "mirror"), glass: await ground("0.2", "-0.05", null) };
      // three points in PulsedMode: two on the glass, one 3 µm above it
      const DOTS = "LaserPower 60\nPulsedMode\nExposureTime 2\n0 0 0.2\nWrite\n2 0 0.2\nWrite\n1 1 3\nWrite\n";
      await f.load(DOTS); await f.setPhase("developed");
      const alone = await settled(f); out.dots = { alone: { fates: fates(f), own: own(f), said: alone } };
      const dm = model(f.job); out.dots.list = Array.from(dm.o.dotFates || []).join("");
      f.setOutcome(dm.o); out.dots.model = { said: await settled(f), fates: fates(f) };
      f.setOutcome(facts(f.job, { verdict: "part", basis: "lines", dotFates: new Uint8Array([1, 0, 0]), keptVolume: 0.1 })); out.dots.told = { said: await settled(f), fates: fates(f), own: own(f) };
      f.setOutcome(facts(f.job, { verdict: "stands", basis: "lines", keptVolume: 0.3 })); out.dots.stands = { said: await settled(f), fates: fates(f), own: own(f) };
      f.dispose();
      return out;
    });
    const pl = r.plate, EPS = 1e-6, CLAIM = /harden together|holds together|holds\b|one body/i;
    check("while the page still works out its result nothing is said of a hatched fill, and its lines are separate lines (" + pl.n + " segments, a detail view)",
      pl.sub && pl.pending.merged === 0 && pl.pending.half[0] === pl.pending.half[1] && !CLAIM.test(pl.pending.note) && !/wash/.test(pl.pending.note), pl.pending);
    check("outcome.fills with closes: false: the lines are separate lines, each as wide as alone; as tall as the layer distance where the layers join; the caption says so and never that they harden together",
      pl.open.merged === 0 && pl.open.tall === pl.n && pl.open.half[0] === pl.open.half[1] && 2 * pl.open.half[0] < 0.25 && Math.abs(pl.open.half[2] - 0.275) < EPS && pl.open.half[2] > pl.open.half[3] && pl.open.fates === pl.n + "/0/0" &&
      /The hatched fill is no solid body: its layers join, its lines do not\. Outside the Writing view each line is drawn with its own width/.test(pl.open.note) && !CLAIM.test(pl.open.note + pl.open.said) && /^developed, whole job: the print stands, about 71 µm³ of polymer \(/.test(pl.open.said), pl.open);
    check("... where the surface shows the whole job the caption says it of the fill alone", pl.small.sub === false && pl.small.tubes === 0 && /^The hatched fill is no solid body: its layers join, its lines do not\. 63/.test(pl.small.note) && pl.small.said === "developed: the print stands, 71.2 µm³ of polymer", pl.small);
    check("... in the Dose view too, while the Writing view shows each line as its own dose makes it",
      pl.dose[0] === pl.open.half[1] && Math.abs(pl.dose[1] - 0.275) < EPS && pl.writing[0] === pl.open.half[1] && pl.writing[1] === pl.open.half[3], [pl.dose, pl.writing]);
    check("... a hole in the plate is seen as a hole, and the lines around it as lines that stand (" + (100 * pl.body).toFixed(0) + " % of the pixels beside it, " + (100 * pl.hole).toFixed(0) + " % in it)", pl.body > 0.6 && pl.hole >= 0 && pl.hole < 0.05, pl);
    check("layers that do not join (joins: false), a fill nobody looked at (closes: null) and no list of fills: separate lines, and nothing is claimed",
      [pl.threads, pl.unlooked, pl.silent].every((q) => q.merged === 0 && q.tall === 0 && q.half[0] === q.half[1] && q.half[2] === q.half[3] && !CLAIM.test(q.note + q.said) && !/no solid body/.test(q.note)), [pl.threads, pl.unlooked, pl.silent]);
    check("closes: true: one body, and the caption says that the lines harden together",
      pl.closed.merged === pl.n && pl.closed.tall === 0 && Math.abs(pl.closed.half[0] - 0.1375) < EPS && /The lines of the hatched fill harden together: outside the Writing view each is drawn at least as wide/.test(pl.closed.note), pl.closed);
    const tw = pl.two, half = pl.n / 2;
    check("several fills: the caption says which of them harden together and which do not, by power or else by speed, and claims nothing of one that nobody looked at",
      tw.power.merged === half && tw.power.tall === half && /The lines of 1 of the 2 hatched fills harden together \(the one at 70 %\): outside/.test(tw.power.note) && /1 of the 2 hatched fills is no solid body \(the one at 38 %\): its layers join, its lines do not\./.test(tw.power.note) &&
      /1 of the 2 hatched fills harden together \(the one at 5000 µm\/s\): /.test(tw.speed.note) && /1 of the 2 hatched fills harden together: /.test(tw.alike.note) &&
      tw.closed.merged === pl.n && /The lines of the hatched fills harden together: /.test(tw.closed.note) && !/no solid/.test(tw.closed.note) &&
      tw.open.tall === pl.n && /The hatched fills are no solid bodies: their layers join, their lines do not\. /.test(tw.open.note) && !CLAIM.test(tw.open.note) &&
      /1 of the 2 hatched fills harden together \(the one at 70 %\): /.test(tw.unlooked.note) && !/no solid/.test(tw.unlooked.note), Object.keys(tw).map((k) => k + ": " + tw[k].note.slice(0, 420)));
    const uk = r.unknown;
    check("verdict \"unknown\": no volume that stays, nothing washes away, what may harden is not known (" + uk.said + ")",
      /^developed, whole job: not judged: the dose field is too coarse for these lines to say what stays · \d+ line segments not known to be attached \(drawn see-through\)$/.test(uk.said) && uk.said.indexOf(" " + (pl.n - 1) + " line segments") > 0 &&
      !/µm³|wash/.test(uk.said) && !/wash/.test(uk.note) && /The print report does not judge this job/.test(uk.note) && uk.fates === "0/1/" + (pl.n - 1) && uk.bare.fates === "0/0/" + pl.n && !/µm³|wash/.test(uk.bare.said), uk);
    check("... and the surface inside the framed box is seen through as well, with nothing taken away; it is solid again for the next result",
      uk.surface[0] === true && uk.surface[1] < 0.5 && uk.own.kept > 0 && uk.own.washed === 0 && uk.after[0] === false && uk.after[1] === 1, uk);
    const wk = r.weak;
    check("weak single lines are empty glass: not drawn (" + wk.pixels + " pixels against " + wk.open + " were they not known), not \"not known to be attached\", and nothing of them is counted as washed away",
      wk.states === "ok,ok,under,under,under,under" && wk.fates === "001111" && wk.said === "developed: the print stands in part, about 1.4 µm³ of polymer (read from the size of each line)" && !/not known/.test(wk.key) && wk.pixels > 100 && wk.open > 1.2 * wk.pixels, wk);
    check("verdict \"nothing\": an empty glass and no loose part, whatever the numbers beside it say", wk.nothing.said === "developed: nothing stays on the glass (read from the size of each line)" && wk.nothing.pixels === 0, wk.nothing);
    check("a height that misses 0 by less than half a nanometre is a rounding remainder: the key does not speak of a path inside the glass", r.deep.join("|") === "false,false|true,true", r.deep);
    check("a print on a mirror: the ground is called so, and a line that dips into it leaves no trace under the finished print; a line wholly inside it, and a print on glass, stay as they were",
      r.ground.mirror === "mirror 110 110 000" && r.ground.within === "mirror 110 110 110" && r.ground.glass === "glass 101 101 101", r.ground);
    const fg = r.flat;
    check("a line just above the threshold that ends below the surface lies in the glass, as the report counts it: it hardened nothing and is not counted as washed away",
      fg.glass[1][0] === "ok" && fg.glass[1][1] === true && fg.glass[1][2] / 2 < 0.08 && fg.tube / 2 > 0.08 && fg.sunk === "01" && fg.fates === "10" && /^developed: the print stands in part, /.test(fg.said) && !/washed away/.test(fg.said), fg);
    const ly = r.layers;
    check("inside the framed box the surface ends where the lines that stay end, also where the samples of the box show the next layer as touching (kept up to " + ly.told.kept.toFixed(2) + " µm; alone " + ly.alone.kept.toFixed(2) + " µm)",
      ly.sub && ly.alone.kept > 0.7 && ly.told.kept > 0.2 && ly.told.kept <= 0.45 && ly.told.washed >= 0.35 && ly.all.kept > 1.9 && ly.all.washed === 1e9, ly);
    check("the caption is written once, also when the page's result came before the picture was made", ly.note.split("Detail view:").length === 2 && ly.note.split("A teaching simulation").length === 2, ly.note);
    const no = r.nothing;
    check("beside \"nothing stays\" no loose part is counted: with the report's facts, with the numbers alone, and by the player on its own (" + no.alone + ")",
      no.verdict === "nothing" && no.parts === 2 && no.alone === "developed: nothing stays on the glass" && no.page === no.alone && no.numbers === no.alone, no);
    const vo = r.volume;
    check("the status prints the volume as the report prints it (" + vo.report + ")", vo.report.length > 5 && vo.status.indexOf(" " + vo.report + " of polymer") > 0, vo);
    check("... in the figures of the report for any size: whole numbers from 100, one decimal from 10, two below; an estimate with \"about\" and two figures",
      vo.all.join("|") === "1234 µm³|112 µm³|37.3 µm³|1.24 µm³|0.0061 µm³|2.3 × 10⁻⁶ µm³|about 1200 µm³|about 110 µm³|about 37 µm³|about 1.2 µm³|about 0.13 µm³", vo.all);
    check("partsCounted: false: the number of loose parts is not printed, the line segments that wash away are named", !/loose/.test(vo.uncounted) && / · 1 line segment washed away$/.test(vo.uncounted), vo.uncounted);
    const dt = r.dots;
    check("outcome.dotFates from the report of a job of points: two stay, the one in the liquid is gone (" + dt.model.said + ")",
      dt.list === "110" && dt.model.fates === "001" && /^developed: the print stands in part, /.test(dt.model.said) && dt.alone.own.washed > 0, dt);
    check("... and the hardened surface follows that list where the page gives no field of its own",
      dt.told.fates === "011" && / · 2 points washed away$/.test(dt.told.said) && dt.told.own.kept > 0 && dt.told.own.kept < 0.7 * dt.alone.own.kept && dt.stands.fates === "000" && dt.stands.own.washed === 0 && dt.stands.own.kept > 1.2 * dt.alone.own.kept, dt);
    const odd = r.all.filter((t) => /NaN|Infinity|undefined|null|\(\s*\)|\[\s*\]/.test(t));
    check("no status and no caption of this block prints NaN, Infinity, undefined, null or an empty bracket (" + r.all.length + " texts)", r.all.length > 60 && !odd.length, odd);
    check("one page, one answer: no console errors", errors.length === 0, errors.slice(0, 4));
    await page.close();
  }

  /* ------- places in included files; a job that the report calls empty; the keys of the picture --- */
  {
    const page = await browser.newPage({ viewport: { width: 760, height: 620 } }), errors = [];
    watch(page, errors);
    await page.goto("file://" + fixture());
    const r = await page.evaluate(async () => {
      const main = document.getElementById("main"), out = {};
      const box = (id) => { const d = document.createElement("div"); d.className = "animation"; d.id = id; main.appendChild(d); return d; };
      const tick = () => new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res)));
      const said = (p) => (p.root.querySelector(".s3d-status") || {}).textContent || "";
      const settled = async (p) => { await p.seek(1); await tick(); return said(p); };
      // what the status says at the moment t of the job clock
      const at = async (p, t) => { let lo = 0, hi = 1; for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (p.map.tOf(m) < t) lo = m; else hi = m; } await p.seek(hi); await tick(); return said(p); };
      const mid = (e) => (e.t0 + e.t1) / 2;

      // ---- the place of an exposure: the line inside the included file with its name, not the line of the include
      const PART = "% a part\n-3 0 0.2\n3 0 0.2\nWrite\nWait 0.5\nMoveStageX 10\n-3 1 0.2\n3 1 0.2\nWrite\n";
      const JOB = "LaserPower 50\nScanSpeed 10000\ninclude parts\\my-part.gwl\n-3 2 0.2\n3 2 0.2\nWrite\n";
      const a = await PrintLab.player(box("a"), { script: JOB, files: { "my-part.gwl": PART }, height: 200, autoplay: false });
      const segs = a.job.segments, waits = a.job.timeline.filter((e) => e.kind === "wait")[0], stage = a.job.timeline.filter((e) => e.kind === "stage")[0];
      out.place = { segments: segs.length, own: [segs[0].line, segs[0].file], part: await at(a, mid(segs[0])), second: await at(a, mid(segs[1])), main: await at(a, mid(segs[2])), wait: waits ? await at(a, mid(waits)) : "", stage: stage ? await at(a, mid(stage)) : "" };
      // the event "line" goes on naming the line of the main script, which the page marks in its editor
      await at(a, mid(segs[2]));
      const heard = []; a.on("line", (l) => heard.push(l));
      await at(a, mid(segs[0])); await at(a, mid(segs[2])); out.place.heard = heard.slice();
      // a plan without the events of the interpreter (a page that hands over only the job): the segment names its file itself
      const b = await PrintLab.player(box("b"), { script: a.job, height: 200, autoplay: false });
      out.place.planOnly = await at(b, mid(b.job.segments[0])); out.place.planMain = await at(b, mid(b.job.segments[2]));
      b.dispose();

      // ---- a job that stops inside an included file
      const BAD = "-3 0 0.2\n3 0 0.2\nWrite\nWibble 3\n-3 1 0.2\n3 1 0.2\nWrite\n";
      a.options.files = { "my-part.gwl": BAD };
      await a.load(JOB); await tick();
      out.stop = { stopped: a.stopped, hud: a.hudStop.textContent, caption: a.caption.textContent, end: await settled(a) };
      await a.setPhase("developed"); out.stop.developed = await settled(a);
      // ... with nothing exposed before the error: the card instead of the picture names the same place
      a.options.files = { "my-part.gwl": "% nothing yet\nWibble 3\n" };
      await a.load("LaserPower 50\ninclude parts\\my-part.gwl\n"); await tick();
      out.stop.card = a.msg.hidden ? "" : (a.msg.querySelector("h3") || {}).textContent; out.stop.label = a.canvas.getAttribute("aria-label");
      a.dispose();

      // ---- a job that its own report calls empty: lines in the glass that leave a film on it
      const FILM = "0 0 0.2\n3 0 0.2\nWrite\n0 2 0.2\n3 2 0.2\n3 4 0.2\nWrite\n";
      const c = await PrintLab.player(box("c"), { script: FILM, objective: "63x-dill", resist: "ip-dip", height: 200, autoplay: false });
      await c.setPhase("developed");
      out.film = { said: await settled(c), raw: c.developed ? c.developed.stats.keptVolume : -1, verdict: c.report[0].facts.verdict, film: c.report[0].facts.film };
      const lines = c.job.segments.length;
      c.setOutcome({ job: c.job, resolved: true, verdict: "nothing", basis: "field", fates: new Uint8Array(lines), keptVolume: out.film.raw, washedVolume: 0, washedParts: 0, keptAt: null });
      out.film.page = await settled(c);
      // ... an older page that hands over only the numbers of its report
      c.setOutcome({ resolved: true, keptVolume: 0, washedVolume: 0, washedParts: 0, fates: null, keptAt: null });
      out.film.numbers = await settled(c);
      c.dispose();

      // ---- the hint on the picture
      const LINE = "LaserPower 50\nScanSpeed 10000\n-3 0 0.2\n3 0 0.2\nWrite\n";
      const k = await PrintLab.player(box("k"), { script: LINE, height: 320, autoplay: false });
      await tick(); k.canvas.scrollIntoView(); await tick();
      window.k = k; window.hint = () => k.hudHint.textContent;
      return out;
    });
    const p = r.place, MOUSE = "drag to turn · wheel or pinch to zoom · double-click to reset", KEYS = /^arrow keys turn · \+ and − zoom · 0 or Home resets · Space plays and pauses$/;
    check("a line of an included file is named with its file while it is written: \"" + p.part.split(" · ").slice(0, 2).join(" · ") + "\", and one of the main script by its number alone",
      p.segments === 3 && /^writing · line 4 of my-part\.gwl · 50 % · 10 ?000 µm\/s/.test(p.part.replace(/[  ]/g, " ")) && /^writing · line 9 of my-part\.gwl · /.test(p.second) && /^writing · line 6 · 50 %/.test(p.main), p);
    check("... a wait and a stage move inside the file too, and a plan that came without its events", /^waiting .* · line 5 of my-part\.gwl$/.test(p.wait) && /^the stage moves the sample .* · line 6 of my-part\.gwl$/.test(p.stage) &&
      /^writing · line 4 of my-part\.gwl · /.test(p.planOnly) && /^writing · line 6 · /.test(p.planMain), p);
    check("... while the event \"line\" goes on naming the line of the main script", p.heard.join() === "3,6", p.heard);
    const st = r.stop;
    check("a job that stops inside an included file: the label, the status and the caption name the line of that file (" + st.hud + ")",
      st.stopped.line === 3 && st.stopped.file && st.stopped.where === "line 4 of my-part.gwl" && st.hud === "the job stops at line 4 of my-part.gwl: shown up to there" &&
      /^written: 1 segment, still in the liquid · the job stops here, line 4 of my-part\.gwl$/.test(st.end) && / · the job stops at line 4 of my-part\.gwl$/.test(st.developed) && /The job stops at line 4 of my-part\.gwl: /.test(st.caption), st);
    check("... and the card of a job that wrote nothing before the error", st.card === "Line 2 of my-part.gwl" && /has an error in line 2 of my-part\.gwl: /.test(st.label), st);
    const f = r.film;
    check("a job that the report calls empty gets no kept volume in the status, with a page's result and without one (" + f.said + ")",
      f.verdict === "nothing" && f.raw > 0 && f.film > 0 && f.said === "developed: nothing stays on the glass" && f.page === f.said && f.numbers === f.said, f);

    // the keyboard comes to the picture, and leaves it
    const before = await page.evaluate(() => hint());
    await page.evaluate(() => { const b = document.createElement("button"); b.id = "before"; b.textContent = "before"; k.root.parentNode.insertBefore(b, k.root); b.focus(); });
    await page.keyboard.press("Tab");
    const tab = await page.evaluate(() => ({ at: document.activeElement === k.canvas, hint: hint() }));
    await page.keyboard.press("ArrowLeft");
    const turned = await page.evaluate(() => hint());
    const fits = await page.evaluate(() => { const h = k.hudHint.getBoundingClientRect(), v = k.view.getBoundingClientRect(); return h.width > 0 && h.left >= v.left && h.right <= v.right && h.bottom <= v.bottom; });
    await page.evaluate(() => document.getElementById("before").focus());
    const left = await page.evaluate(() => hint());
    check("the hint on the picture names the mouse, and the keys while the picture has the keyboard focus (" + tab.hint + ")", before === MOUSE && tab.at && KEYS.test(tab.hint) && KEYS.test(turned) && fits, [before, tab, turned, fits]);
    const spot = await page.evaluate(() => { const c = k.canvas.getBoundingClientRect(); return [c.left + c.width / 2, c.top + c.height * 0.6]; });
    await page.mouse.click(spot[0], spot[1]);
    const clicked = await page.evaluate(() => ({ at: document.activeElement === k.canvas, hint: hint() }));
    await page.keyboard.press("ArrowRight");
    const typed = await page.evaluate(() => hint());
    await page.mouse.click(spot[0], spot[1]);
    const again = await page.evaluate(() => hint());
    check("... it goes when the focus leaves, a click into the picture does not bring the keys, a key pressed after it does", !KEYS.test(left) && !KEYS.test(clicked.hint) && KEYS.test(typed) && !KEYS.test(again), [left, clicked, typed, again]);
    check("places, empty jobs, keys: no console errors", errors.length === 0, errors.slice(0, 4));
    await page.close();
  }

  /* ------- large jobs and slow computers: a picture only when it changed, work in slices, the film by the clock --- */
  {
    const page = await browser.newPage({ viewport: { width: 760, height: 620 } }), errors = [];
    watch(page, errors);
    await page.goto("file://" + fixture());
    const r = await page.evaluate(async ({ LINE }) => {
      const main = document.getElementById("main"), out = {};
      const box = (id) => { const d = document.createElement("div"); d.className = "animation"; d.id = id; main.appendChild(d); return d; };
      const tick = () => new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res)));
      const sleep = (ms) => new Promise((res) => setTimeout(res, ms));
      const until = async (f, ms) => { const t = performance.now(); while (!f()) { if (performance.now() - t > (ms || 8000)) return false; await sleep(20); } return true; };
      const said = (p) => (p.root.querySelector(".s3d-status") || {}).textContent || "";
      const many = (n) => "LaserPower 50\nScanSpeed 10000\nvar $y = 0\nfor $i = 1 to " + n + "\nset $y = $i * 0.01\n0 $y 0.2\n1 $y 0.2\nWrite\nend\n";
      // how many pictures the stage draws from now on
      const count = (p) => { const st = p.stage, draw = st._render, c = { n: 0 }; st._render = function () { c.n++; return draw.apply(this, arguments); }; c.stop = () => { st._render = draw; }; return c; };
      // the stage has come to rest: no picture for 300 ms
      const rest = async (p) => { const c = count(p); let last = -1; while (last !== c.n) { last = c.n; await sleep(300); } c.stop(); };

      // a computer on which a picture takes `ms` milliseconds to draw (and the one before it `before`)
      const slow = (p, ms, before) => {
        Object.defineProperty(p.stage, "drawMs", { get: () => ms, set: () => {}, configurable: true });
        Object.defineProperty(p.stage, "drawMsBefore", { get: () => (before === undefined ? ms : before), set: () => {}, configurable: true });
      };

      // ---- a picture is drawn only when something in it changed
      const a = await PrintLab.player(box("a"), { script: LINE, height: 160, autoplay: false, intro: false });
      await a.setPhase("developed"); await a.seek(1); await until(() => a.dev >= 1 && !a.playing && !a._pending); await rest(a);
      const c = count(a);
      await sleep(400); out.still = { rest: c.n };
      for (let i = 0; i < 30; i++) a._apply(0); await sleep(300); out.still.sameAgain = c.n;      // (what the timer of the work does again and again)
      // where a picture takes long, asking for a frame draws none either while nothing changed, and other words under the picture need none
      slow(a, 500);
      for (let i = 0; i < 5; i++) a._kick(); await sleep(300); out.still.kicked = c.n;
      a.setOutcome({ pending: true }); await sleep(300); out.still.words = [c.n, said(a)];
      a.setOutcome(null); await until(() => !a._pending && a._devReady); await sleep(400); out.still.result = [c.n, said(a)];      // the result is there again: now a picture
      const before = c.n; await a.seek(0.4); await until(() => !a._pending && a._devReady); await sleep(400); out.still.moved = c.n - before;
      c.stop(); a.dispose();

      // ---- the work on the dose field: in slices on a timer while the picture rests, and the page answers in between
      // (a block 20 × 20 µm of 3 015 lines 0.1 µm apart in 15 layers: its dose field takes a while)
      let BLOCK = "LaserPower 50\nScanSpeed 10000\n";
      for (let l = 0; l < 15; l++) for (let i = 0; i <= 200; i++) { const y = (-10 + i * 0.1).toFixed(1), z = (l * 0.25).toFixed(2); BLOCK += "-10 " + y + " " + z + "\n10 " + y + " " + z + "\nWrite\n"; }
      const w = await PrintLab.player(box("w"), { script: BLOCK, height: 160, autoplay: false, intro: false });
      await w.seek(1); await rest(w);
      const cw = count(w), work = w._work, slices = [];
      w._work = function (b) { slices.push(b); return work.call(this, b); };
      let beats = 0, longest = 0, lastBeat = performance.now();
      const beat = setInterval(() => { const t = performance.now(); longest = Math.max(longest, t - lastBeat); lastBeat = t; beats++; }, 5);
      // the timers of the work (4 and 16 ms): how many wait at the same time
      const realTimeout = window.setTimeout; let live = 0, most = 0, armed = 0;
      window.setTimeout = function (fn, ms) {
        if (ms !== 4 && ms !== 16) return realTimeout.apply(window, arguments);
        live++; armed++; most = Math.max(most, live);
        return realTimeout.call(window, function () { live--; fn(); }, ms);
      };
      const t0 = performance.now();
      w._mode("developed", false); w._apply(0);
      const first = said(w);
      await until(() => !w._pending && w._devReady, 20000);
      const took = performance.now() - t0, during = cw.n;
      clearInterval(beat);
      await sleep(300);
      window.setTimeout = realTimeout;
      out.work = { exposures: w.field.exposures, cells: w.field.data.length, sub: w.subBox, first: first, took: Math.round(took), slices: slices.length, budget: [Math.min.apply(null, slices.filter((b) => b >= 1)), Math.max.apply(null, slices)],
        beats: beats, longest: Math.round(longest), timers: [armed, most, live], picturesDuring: during, picturesAfter: cw.n, said: said(w) };
      cw.stop();
      // ... and the status says how far it is, once the work has taken 0.4 s (here the clock is set back by hand, and the slices are short)
      await w.load(BLOCK); await w.seek(1); w.pause();
      w._mode("developed", false);
      const seen = [];
      for (let i = 0; i < 4000; i++) {
        work.call(w, 2);
        if (w._pending) w._busyAt = performance.now() - 1000;
        w._apply(0); if (seen[seen.length - 1] !== said(w)) seen.push(said(w));
        if (!w._pending && w._devReady) break;
      }
      out.share = seen;

      // ---- Developed is pressed before the result is there
      // Where one picture costs more than a second, none is drawn until the result is there: not for the new view,
      // and not for the objects of the stage that the new view moves (the light, the resist), which ask for one themselves.
      const h = await PrintLab.player(box("h"), { script: BLOCK, height: 160, autoplay: false, intro: false });
      await h.seek(0.3); await until(() => !(h.stage._glide > 0) && !h.stage._moving, 6000); await rest(h);      // (the view has glided in)
      slow(h, 1500);
      const ch = count(h); let held = 0;
      h.chips.developed.click();
      const busy = await until(() => h._pending, 2000);
      await until(() => { if (h._pending) held = ch.n; return !h._pending && h._devReady; }, 20000);
      await sleep(600);
      out.hold = { busy: busy, film: h.playing, during: held, after: ch.n, said: said(h) };
      ch.stop(); h.dispose();
      // Where pictures are fast as far as the player knows, the developer is animated and the film runs: while the
      // result is still worked out its frames only do the work, they are not drawn (nothing in the picture moves).
      const g = await PrintLab.player(box("g"), { script: BLOCK, height: 160, autoplay: false, intro: false });
      await g.seek(0.3); await until(() => !(g.stage._glide > 0) && !g.stage._moving, 6000); await rest(g);
      slow(g, 50);
      const cg = count(g), frame = g._frame; let frames = 0, drawn = 0, from = -1;
      g._frame = function (dt) { const waits = this._waits(); if (waits) { frames++; if (from < 0) from = cg.n; } const back = frame.call(this, dt); if (waits) drawn = cg.n - from; return back; };
      g.chips.developed.click();
      const film = g.playing;
      await until(() => g._devReady, 20000);
      out.waits = { film: film, frames: frames, drawn: drawn };
      await until(() => !g.playing, 15000); out.waits.said = said(g);
      g._frame = frame; cg.stop(); g.dispose();
      w.dispose();

      // ---- a computer on which one picture takes more than a second: no film, the job is shown written
      const f = await PrintLab.player(box("f"), { script: LINE, height: 160, autoplay: false, duration: 6, loop: true, intro: false });
      out.film = { heavy: [f._heavy(1000)] };
      // one slow picture alone says nothing (a shader was made for it): the film plays
      slow(f, 1500, 20); out.film.heavy.push(f._heavy(1000));
      f.play(); await until(() => f.fraction > 0, 4000); await sleep(150);
      out.film.one = { fraction: f.fraction < 1 && f.fraction > 0, cut: !!f._tooSlow, hint: f.hudHint.textContent }; f.pause();
      // the film moves by the clock: a picture that took 0.3 s moves it by 0.3 s, one that took 3 s by a twelfth of the writing
      const step = (gapMs, chain) => { f.u = 0; f._chain = chain; f._lastFrame = performance.now() - gapMs; f.stage.play(); f._frame(0.1); f.stage.pause(); return f.u * f.D; };
      out.film.clock = { D: f.D, short: step(300, true), long: step(3000, true), alone: step(300, false) };
      // two slow pictures in a row: the writing is not played, the developer is not animated, and the story is not played again and again
      await f.seek(0); slow(f, 1500); out.film.heavy.push(f._heavy(1000));
      const words = []; f.on("time", () => { if (words[words.length - 1] !== said(f)) words.push(said(f)); });
      f.play(); await until(() => f.mode === "developed" && f.dev >= 1 && !f.playing && !f._pending, 12000); await tick();
      out.film.cut = { fraction: f.fraction, tooSlow: f._tooSlow, hint: f.hudHint.textContent, mode: f.mode, playing: f.playing, hold: f._hold || 0, words: words.concat([said(f)]), hintShown: getComputedStyle(f.hudHint).display };
      await sleep(400); out.film.cut.later = [f.fraction, f.mode, f.playing];
      // the next job starts afresh: the note is gone
      await f.load(LINE); out.film.next = { tooSlow: f._tooSlow, hint: f.hudHint.textContent };
      // from 0.4 s a picture the developer is not animated
      slow(f, 500); await f.seek(1); f.pause(); f._mode("developed", true); out.film.dev = { dev: f.dev, playing: f.playing };
      f.dispose();

      // ---- many tubes: a first pass for the depth alone above 4 000, prisms without caps above 40 000
      const shot = (p) => {
        const st = p.stage; st._content = true; st._render();
        const cv = document.createElement("canvas"); cv.width = st.canvas.width; cv.height = st.canvas.height;
        const g = cv.getContext("2d"); g.fillStyle = "#0c111c"; g.fillRect(0, 0, cv.width, cv.height); g.drawImage(st.canvas, 0, 0);
        return g.getImageData(0, 0, cv.width, cv.height);
      };
      const differ = (x, y) => { let n = 0; for (let i = 0; i < x.data.length; i += 4) if (Math.abs(x.data[i] - y.data[i]) + Math.abs(x.data[i + 1] - y.data[i + 1]) + Math.abs(x.data[i + 2] - y.data[i + 2]) > 30) n++; return n; };
      out.tubes = [];
      const d = await PrintLab.player(box("d"), { script: many(3500), height: 120, autoplay: false, controls: [], box: false, intro: false });
      for (const n of [3500, 4500, 40001]) {
        if (n > 3500) await d.load(many(n));
        const t1 = performance.now();
        await d.setPhase("developed"); await d.seek(1); await tick(); d._apply(0);
        const pre = d.paths.object.children.filter((m) => m.material === d.paths._first)[0] || null, e = { n: d.P.n, shape: [d.paths.near || d.paths.far].map((s) => [s.sides, s.rings, s.triangles].join("/"))[0], first: !!pre, shadow: d.paths.object.castShadow };
        if (pre && n < 10000) {
          const withPass = shot(d); pre.visible = false; const without = shot(d); pre.visible = true;
          d.paths.object.visible = false; const none = shot(d); d.paths.object.visible = true;
          e.same = differ(withPass, without); e.tubes = differ(withPass, none); e.noMirror = pre.userData.noMirror === true;
        }
        e.ms = Math.round(performance.now() - t1);
        out.tubes.push(e);
      }

      // ---- the shape of a tube follows the view: a prism where the tubes are thinner than three pixels, round when the view comes near
      const view = (p, zoom) => { p.stage.view.zoom = p.stage.goal.zoom = zoom; p.stage._zoomed = true; shot(p); const s = p.paths; return { sides: s.sides, triangles: s.triangles, pixels: s.pixels, range: s.geometry.drawRange.count / 3 }; };
      await d.load(many(4500)); await d.setPhase("developed"); await d.seek(1); await tick(); d._apply(0);
      const home = d.stage.view.zoom;
      out.shape = { far: view(d, home / 3), near: view(d, home * 12) };
      // ... in every pass of one picture the same one
      { const used = [], draw = d.stage.renderer.renderBufferDirect; d.stage.renderer.renderBufferDirect = function (cam, scene, g, m) { if (g === d.paths.geometry) used.push(m.customProgramCacheKey() + ":" + g.drawRange.count); return draw.apply(this, arguments); };
        out.shape.passes = [home / 3, home * 12].map((z) => { used.length = 0; view(d, z); view(d, z); return used.slice(used.length / 2).join(" "); }); delete d.stage.renderer.renderBufferDirect; if (d.stage.renderer.renderBufferDirect !== draw) d.stage.renderer.renderBufferDirect = draw; }
      view(d, home);

      // ---- a large job with tubes that are not known to be attached: they are drawn in passes of their own, and what is solid is seen through them
      await d.load("LaserPower 50\nScanSpeed 10000\nvar $y = 0\nvar $z = 0\nfor $z = 0.2 to 22.4 step 0.3\n  for $y = -6 to 5.8 step 0.2\n    -6 $y $z\n    6 $y $z\n    Write\n  end\nend\n");      // (a block of 75 layers of 60 lines)
      await d.setPhase("developed"); await d.seek(1); await tick(); d._apply(0);
      const segs = d.job.segments, top = Math.max.apply(null, segs.map((s) => s.a[2])), low = segs.map((s) => s.a[2] < top / 2);
      const told = (f) => { d.setOutcome({ job: d.job, resolved: false, verdict: "part", basis: "boxes", fates: Uint8Array.from(segs, (s, i) => f(i)), keptVolume: 1, washedParts: 0, keptAt: null }); d.mode = "developed"; d.dev = 1; d._fates(); d._apply(0); };
      const tubesSeen = () => { const x = shot(d); d.paths.object.visible = false; const y = shot(d); d.paths.object.visible = true; return differ(x, y); };
      told(() => 1); out.clear = { low: low.filter((x) => x).length, all: segs.length, off: [d.paths._clear.map((m) => m.visible), d.paths.uniforms.uPart.value], solid: tubesSeen() };
      told(() => 2); out.clear.on = [d.paths._clear.map((m) => m.visible), d.paths.uniforms.uPart.value]; out.clear.maybe = tubesSeen();
      told((i) => (low[i] ? 1 : 2)); out.clear.both = tubesSeen(); const own = shot(d);
      // (the same picture in one pass, as a small job is drawn; both without the glass and without the shade in crevices, the two things that see the depth of the see-through tubes also in their gaps)
      const level = d.stage._level; d.stage._level = 1; d.substrate.object.visible = false; shot(d); const bareOwn = shot(d);
      d.paths._clear.forEach((m) => { m.visible = false; }); d.paths.uniforms.uPart.value = 0; const one = shot(d); d.substrate.object.visible = true; d.stage._level = level; d._apply(0); out.clear.differ = differ(bareOwn, one);
      told((i) => (low[i] ? 0 : 2)); const bare = shot(d); out.clear.through = differ(own, bare);
      told((i) => (low[i] ? 1 : 0)); out.clear.lowAlone = tubesSeen();
      d.setOutcome(null);

      // ---- where pictures are slow: no shadow of more than 8 000 tubes, and a film that would end in pictures of seconds is cut early
      await d.load(many(9000)); await d.setPhase("developed"); await d.seek(1); await tick(); slow(d, 100); d._apply(0);
      out.plain = [d.paths.object.castShadow]; slow(d, 350); d._apply(0); out.plain.push(d.paths.object.castShadow); slow(d, 100); d._apply(0); out.plain.push(d.paths.object.castShadow);
      out.film.early = [100, 450].map((ms) => { slow(d, ms); return [300, 4000, 9000].map((begun) => { d._next = begun; return d._slowFilm(); }).join(); });
      delete d.stage.drawMs; delete d.stage.drawMsBefore;
      await d.load(many(3500)); slow(d, 450); d._next = 1; out.film.early.push(d._slowFilm()); slow(d, 1100); out.film.early.push(d._slowFilm());

      // ---- points: they have no length, and a job of more than 40 000 of them is seen all the same
      delete d.stage.drawMs; delete d.stage.drawMsBefore;
      await d.load("LaserPower 60\nPulsedMode\nExposureTime 1\nvar $x = 0\nvar $y = 0\nfor $y = 0 to 40 step 0.2\n  for $x = 0 to 40 step 0.2\n    $x $y 0.2\n    Write\n  end\nend\n");
      await d.setPhase("write"); await d.seek(1); await tick(); d._apply(0);
      out.points = { n: d.P.n, dots: d.job.dots.length, triangles: d.paths.triangles, seen: tubesSeen() };

      // ---- a beam that is off for good has no power: it does not go out slowly behind the finished picture, which would be drawn again for it
      await d.load(LINE); await d.setPhase("developed"); await d.seek(1); await tick(); d._power = 0.6; d._apply(0.016); const shown = d._shows; d._apply(0);
      out.beam = [d._power, d.laser.power, d._shows === shown];
      d.dispose();
      return out;
    }, { LINE });
    check("at rest no picture is drawn, and none when the same picture is worked on again (" + [r.still.rest, r.still.sameAgain].join(", ") + " pictures)", r.still.rest === 0 && r.still.sameAgain === 0, r.still);
    check("where a picture takes long, asking for one draws none while nothing changed; a result that is worked out again and a move of the time draw one each",
      r.still.kicked === 0 && r.still.words[0] <= 1 && r.still.words[1] === "working out what hardened…" && r.still.result[0] - r.still.words[0] === 1 && /^developed: /.test(r.still.result[1]) && r.still.moved >= 1 && r.still.moved <= 2, r.still);
    check("the dose field of " + r.work.exposures + " exposures is worked out in slices on a timer while the picture rests (" + r.work.slices + " slices in " + r.work.took + " ms), and the page answers between them",
      r.work.exposures > 2000 && r.work.first === "working out what hardened…" && r.work.slices >= 4 && r.work.budget[1] <= 250 && r.work.beats >= r.work.slices - 2 && /^developed/.test(r.work.said), r.work);
    check("... by one chain of timers: never two wait at the same time (" + r.work.timers[0] + " timers for " + r.work.slices + " slices, at most " + r.work.timers[1] + " at once)",
      r.work.timers[1] === 1 && r.work.timers[2] === 0 && r.work.timers[0] <= r.work.slices + 2, r.work.timers);
    check("... and the picture rests while the result is worked out: " + r.work.picturesDuring + " pictures during the work, " + r.work.picturesAfter + " with the result",
      r.work.picturesDuring <= 2 && r.work.picturesAfter >= 1 && r.work.picturesAfter <= r.work.picturesDuring + 3, r.work);
    const shares = r.share.map((s) => (/^working out what hardened… (\d+) %$/.exec(s) || [])[1]).filter((s) => s !== undefined).map(Number);
    check("the status of a large job says how far the work is (" + r.share.slice(0, 4).join(" | ") + " ...), in steps of 5 %, never backwards, and ends with the result",
      r.share[0] === "working out what hardened…" && shares.length >= 2 && shares.every((s, i) => s % 5 === 0 && s <= 95 && (i === 0 || s > shares[i - 1])) && /^developed/.test(r.share[r.share.length - 1]) &&
      r.share.every((s) => /^(working out what hardened…( \d+ %)?|developed.*)$/.test(s)), r.share);
    const fm = r.film;
    check("slow pictures: nothing is known before two pictures were drawn, and one slow picture alone does not cut the film",
      fm.heavy.join() === "false,false,true" && fm.one.fraction && !fm.one.cut && fm.one.hint !== "this computer draws too slowly to play this job as a film: it is shown written", fm);
    check("the film moves by the clock: by " + fm.clock.short.toFixed(2) + " s of screen time after a picture of 0.3 s, by a twelfth of the writing at most (" + fm.clock.long.toFixed(2) + " of " + fm.clock.D + " s)",
      Math.abs(fm.clock.short - 0.3) < 0.02 && Math.abs(fm.clock.long - fm.clock.D / 12) < 0.02 && Math.abs(fm.clock.alone - 0.1) < 1e-6, fm.clock);
    check("two pictures in a row of more than a second: the job is shown written, the picture says so, the developer is not animated and the story is not played again",
      fm.cut.fraction === 1 && fm.cut.tooSlow === true && fm.cut.hint === "this computer draws too slowly to play this job as a film: it is shown written" && fm.cut.mode === "developed" && !fm.cut.playing && fm.cut.hold === 0 &&
      !fm.cut.words.some((s) => /^developing/.test(s)) && /^developed: /.test(fm.cut.words[fm.cut.words.length - 1]) && fm.cut.later.join() === "1,developed,false" && fm.next.tooSlow === false && !/too slowly/.test(fm.next.hint), [fm.cut, fm.next]);
    check("from 0.4 s a picture the developer is not animated when Developed is chosen", fm.dev.dev === 1 && fm.dev.playing === false, fm.dev);
    check("many tubes: up to 4 000 one pass; above it a first pass for the depth alone that changes no pixel of the picture (" + r.tubes[1].same + " of " + r.tubes[1].tubes + " pixels) and has no mirror image",
      r.tubes[0].n === 3500 && r.tubes[0].first === false && r.tubes[1].n === 4500 && r.tubes[1].first === true && r.tubes[1].same === 0 && r.tubes[1].tubes > 200 && r.tubes[1].noMirror === true, r.tubes);
    check("many tubes: above 40 000 a tube is a prism of 8 triangles without caps that throws no shadow of its own (" + r.tubes[2].n + " tubes built and shown in " + r.tubes[2].ms + " ms here)",
      r.tubes[2].n === 40001 && r.tubes[2].shape === "4/0/8" && r.tubes[2].first === true && r.tubes[2].shadow === false &&
      r.tubes[1].shape === "8/2/80" && r.tubes[1].shadow === true, r.tubes);
    const sp = r.shape;
    check("many tubes: a tube thinner than three pixels is drawn as a prism of 16 triangles (" + sp.far.pixels.toFixed(1) + " pixels), and round when the view comes near (" + sp.near.pixels.toFixed(1) + " pixels)",
      sp.far.pixels < 3 && sp.far.sides === 4 && sp.far.triangles === 16 && sp.far.range === 16 && sp.near.pixels > 3 && sp.near.sides === 8 && sp.near.triangles === 80 && sp.near.range === 80, sp);
    check("... the same shape in every pass (shadow, depth, colours)", sp.passes[0] === "pl-paths-depth:48 pl-paths-first:48 pl-paths:48" && sp.passes[1] === "pl-paths-depth:240 pl-paths-first:240 pl-paths:240", sp.passes);
    const cl = r.clear;
    check("many tubes, some not known to be attached: these are drawn after the others in passes of their own, and only then",
      cl.off[0].join() === "false,false" && cl.off[1] === 0 && cl.on[0].join() === "true,true" && cl.on[1] === 1 && cl.low > 1000 && cl.low < cl.all - 1000, cl);
    check("... every second pixel of them is drawn (" + cl.maybe + " of " + cl.solid + " pixels), what is solid is seen through the others (" + cl.through + " pixels change with it), and but for the glass and the shade in crevices the picture is that of one pass (" + cl.differ + " pixels differ)",
      cl.maybe > 0.35 * cl.solid && cl.maybe < 0.65 * cl.solid && cl.through > 0.35 * cl.lowAlone && cl.differ < 0.05 * cl.both, cl);
    check("slow pictures: more than 8 000 tubes throw no shadow from then on; a film whose last pictures would take more than two seconds is cut early, one of a smaller job only when its pictures take a second",
      r.plain.join() === "true,false,false" && fm.early[0] === "false,false,false" && fm.early[1] === "true,false,false" && fm.early[2] === false && fm.early[3] === true, [r.plain, fm.early]);
    check("more than 40 000 point exposures are seen (" + r.points.seen + " pixels): a point has no length, so its prism keeps its ends", r.points.n === 40401 && r.points.dots === 40401 && r.points.triangles === 16 && r.points.seen > 500, r.points);
    check("a beam that is off for good has no power left that would ask for another picture", r.beam[0] === 0 && r.beam[1] === 0 && r.beam[2] === true, r.beam);
    check("Developed pressed where a picture takes 1.5 s: no picture until the result is there (" + r.hold.during + " during the work, " + r.hold.after + " with the result), and the developer is not animated",
      r.hold.busy && r.hold.film === false && r.hold.during === 0 && r.hold.after >= 1 && /^developed/.test(r.hold.said), r.hold);
    check("Developed pressed while the film may run: the " + r.waits.frames + " frames that wait for the result only do the work (" + r.waits.drawn + " pictures: the new view, and the stage's quality steps)",
      r.waits.film === true && r.waits.frames >= 6 && r.waits.drawn <= 3 && /^developed/.test(r.waits.said), r.waits);
    check("large jobs and slow computers: no console errors", errors.length === 0, errors.slice(0, 4));
    await page.close();
  }

  await browser.close();
  console.log("\n" + passed + " passed, " + failed + " failed");
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
