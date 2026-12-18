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
    // the owner's decision of 2026-12-18: the default memory is "fade" (300 ms, a teaching value); the guide must say so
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
      await two.load(LINE, { objective: "63x-dill" });
      out.reload = { job: !!two.job, flip: two.flip, cardGone: !document.querySelector("#two .pl-msg:not([hidden])"), webgl: two.stage.webgl, halfAngle: Math.round(two.job.optics.halfAngle) };
      await two.seek(1); await two.setPhase("developed");
      out.dip = { kept: two.developed.stats.keptVolume, triangles: two.iso.triangles };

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
    check("load() after an error draws the new job; dip-in turns the sample over", r.reload.job && r.reload.flip === true && r.reload.cardGone && r.reload.webgl && r.reload.halfAngle === 67 && r.dip.kept > 0 && r.dip.triangles > 100, [r.reload, r.dip]);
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
      const first = many.stage, gl = first.renderer.getContext(), counts = [];
      let made = 0; const create = Stage3D.create; Stage3D.create = function () { made++; return create.apply(this, arguments); };
      out.sameStage = true;
      for (let i = 0; i < 18; i++) {
        await many.load(LINE.replace("50", String(40 + i)));
        out.sameStage = out.sameStage && many.stage === first && many.stage.renderer.getContext() === gl;
        if (i % 4 === 1) {
          await many.setPhase("developed");
          await wait(() => !(many.stage._trash || []).length, 4000);
          const info = many.stage.renderer.info;
          counts.push([many.stage.scene.children.length, info.programs.length, info.memory.geometries, many.stage._labels.length]);
        }
      }
      Stage3D.create = create;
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
    await page.close();
  }

  await browser.close();
  console.log("\n" + passed + " passed, " + failed + " failed");
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
