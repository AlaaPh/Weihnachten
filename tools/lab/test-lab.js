#!/usr/bin/env node
/* Tests of the print lab page (lab/index.html with assets/lab/lab.js, lab.css, lessons.js).
 * Run:  node tools/lab/test-lab.js            (add --quick to skip the two repository-wide checks)
 * Needs playwright (in the cloud sessions it is pre-installed). The page is opened from file://.
 * Pictures, when asked for with --shots, go into the system's temporary folder only.
 * One line per check, then "N passed, 0 failed"; exits non-zero on failure.
 */
"use strict";
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawnSync } = require("child_process");
const ROOT = path.join(__dirname, "..", "..");
const PAGE = "file://" + path.join(ROOT, "lab", "index.html");
const QUICK = process.argv.includes("--quick");
const SHOTS = process.argv.includes("--shots") ? fs.mkdtempSync(path.join(os.tmpdir(), "dlw-lab-")) : null;

let passed = 0, failed = 0;
function ok(name, info) { passed++; console.log("ok    " + name + (info ? "   [" + info + "]" : "")); }
function bad(name, why) { failed++; console.log("FAIL  " + name + "\n      " + String(why).split("\n").join("\n      ")); }
async function check(name, fn) {
  try { const info = await fn(); ok(name, info); } catch (e) { bad(name, (e && e.message) || e); }
}
function assert(cond, what) { if (!cond) throw new Error(what); }

/* ---- 1. the lessons, in node: the model as it is now must fail every starter and pass every solution ---- */
const L = require(path.join(ROOT, "assets", "lab", "lessons.js"));
const GWL = require(path.join(ROOT, "assets", "lab", "gwl.js"));

function nodeChecks() {
  for (const l of L.lessons) {
    try {
      const a = L.grade(l, L.study(l.starter)), b = L.grade(l, L.study(l.solution));
      assert(!a.pass, "the starter script passes its own check");
      assert(b.pass, "the stored solution does not pass: " + b.steps.filter((q) => !q.ok).map((q) => q.text).join(" | "));
      assert(a.steps.length >= 3 && b.steps.length === a.steps.length, "the check gives no list of steps");
      const errs = (s) => GWL.run(s).problems.filter((p) => p.level === "error");
      assert(!errs(l.starter).length && !errs(l.solution).length, "a lesson script has an error");
      for (const key of ["title", "goal", "physics", "next"]) assert(typeof l[key] === "string" && l[key].length > 10, "no " + key);
      assert(l.hints.length >= 2, "fewer than two hints");
      assert(fs.existsSync(path.join(ROOT, l.module.href)), "the module " + l.module.href + " does not exist");
      ok("node: lesson " + l.number + " (" + l.id + "): starter fails, solution passes");
    } catch (e) { bad("node: lesson " + l.number + " (" + l.id + ")", e.message); }
  }
  try {   // what a lesson text announces must be what the model shows
    const l = L.lessons[0], parts = (s) => L.study(s).dev.stats.washedParts;
    const one = l.solution.replace("\n3 0 0.2\n", "\n3 0 1\n"), both = one.replace("\n-3 0 0.2\n", "\n-3 0 1\n");
    assert(one !== l.solution && both !== one, "the first line of lesson 1 is no longer -3 0 0.2 to 3 0 0.2: adapt this test");
    assert(/both points of the first line up to z = 1/.test(l.next), "lesson 1 no longer says to move both points of the first line to z = 1: adapt this test");
    assert(parts(one) === 0, "one raised point already washes the line away (then the text may say so)");
    assert(parts(both) >= 1, "with both points at z = 1 the line still stays, but the text says it no longer reaches the glass");
    let sizes = 0;
    for (const q of L.lessons) {
      const m = /about ([\d.]+) × ([\d.]+) µm at this dose/.exec(q.physics);
      if (!m) continue;
      const k = L.study(q.starter).strokes[0];
      assert(Math.abs(k.width - Number(m[1])) <= 0.0051 && Math.abs(k.height - Number(m[2])) <= 0.0051,
        "lesson " + q.number + " says a line is " + m[1] + " × " + m[2] + " µm, the model gives " + k.width.toFixed(3) + " × " + k.height.toFixed(3));
      sizes++;
    }
    assert(sizes >= 1, "no lesson states a line size any more: adapt this test");
    ok("node: lesson 1's next step washes the line away as announced; " + sizes + " stated line size(s) agree with the model");
  } catch (e) { bad("node: lesson texts against the model", e.message); }
  try {   // the sizes the hints name, and what lessons 4, 6, 7 and 10 say about adding doses (PrintSim 1.2: net dose, memory "recover")
    const byId = (id) => L.lessons.find((q) => q.id === id), Sim = require(path.join(ROOT, "assets", "lab", "sim.js"));
    const M = Sim.model({ objective: "63x", resist: "ip-dip" });
    assert(M.memory === "recover", "the default memory of the model is no longer \"recover\": the lessons 4, 6, 7 and 10 say that the resist forgets; adapt them");
    const said = (re, text, what) => { const m = re.exec(text); assert(m, what + ": the sentence is gone, adapt this test"); return Number(m[1]); };
    const p = byId("proximity"), wp = byId("woodpile"), cv = byId("curves");
    const k4 = L.study(p.starter).strokes[0], k7 = L.study(wp.starter).strokes[0];
    const helix = L.study(cv.solution).strokes.reduce((a, b) => (a.points.length > b.points.length ? a : b));
    const w4 = said(/about ([\d.]+) µm wide/, p.hints.join(" "), "lesson 4's hint on the line width");
    assert(Math.abs(w4 - k4.width) <= 0.01, "lesson 4 says a line is about " + w4 + " µm wide, the model gives " + k4.width.toFixed(3));
    const h7 = said(/A rod is about ([\d.]+) µm tall/, wp.hints.join(" "), "lesson 7's hint on the rod height");
    assert(Math.abs(h7 - k7.height) <= 0.0051, "lesson 7 says a rod is about " + h7 + " µm tall, the model gives " + k7.height.toFixed(3));
    const h8 = said(/A line here is about ([\d.]+) µm tall/, cv.hints.join(" "), "lesson 8's hint on the line height");
    assert(Math.abs(h8 - helix.height) <= 0.0051, "lesson 8 says a line is about " + h8 + " µm tall, the model gives " + helix.height.toFixed(3));
    const t = said(/within about ([\d.]+) µs/, p.physics, "lesson 4's forgetting time");
    assert(Math.abs(t - M.floorTime * 1e6) <= 0.5, "lesson 4 says the resist forgets within " + t + " µs, the model's floor time is " + (M.floorTime * 1e6).toFixed(1) + " µs");
    // with memory "recover" two lines are separate as soon as they do not touch: the smallest spacing is the width of one line
    const d = said(/var \$d = ([\d.]+)/, p.solution, "lesson 4's solution");
    const one = M.mergeSpacing(50, 10000);
    assert(Math.abs(one - M.lineSize(50, 10000).width) < 1e-9, "model.mergeSpacing is no longer the width of one line");
    assert(d > one && d - one <= 0.04, "lesson 4's solution (" + d + " µm) is not within 0.04 µm above the width of one line (" + one.toFixed(3) + " µm)");
    assert(L.study(p.starter).dev.stats.keptVolume > 0, "lesson 4's starter keeps nothing");
    // the old sentences that said doses of separate lines add up are gone
    const all = L.lessons.map((q) => [q.goal, q.physics, q.next].concat(q.hints).join(" ")).join(" ");
    for (const old of ["doses add and weld", "their doses add up in between", "twice the dose there and comes out thicker", "every line gets dose from all its neighbours", "Where two lines are close their tails add up"])
      assert(!all.includes(old), "a lesson still says \"" + old + "\"");
    // lesson 7's next step: pitch 0.5 keeps the holes open, 42 % lets layers wash away
    const sol7 = wp.solution;
    const a7 = L.grade(wp, L.study(sol7.replace("var $pitch = 1.25", "var $pitch = 0.5 "))), b7 = L.study(sol7.replace("LaserPower 46", "LaserPower 42"));
    assert(/\$pitch to 0\.5: the holes stay open/.test(wp.next) && /LaserPower to 42/.test(wp.next), "lesson 7's next step changed: adapt this test");
    assert(a7.steps[2].ok, "lesson 7 says the holes stay open at pitch 0.5, but: " + a7.steps[2].text);
    assert(b7.dev.stats.washedParts > 0 || b7.strokes.some((k) => k.stays !== true), "lesson 7 says layers wash away at 42 %, but all stay");
    // physics review 1.2, finding 7: at 42 % the rods still overlap where they cross in their middles (lineNetAt >= 1 for both
    // rods over a stretch of height), and what washes away are outer rods of upper layers, never a middle rod
    assert(/still overlap where they cross in their middles, but not at the ends of the rods/.test(wp.next) && /outer rods of the upper layers wash away/.test(wp.next) && !/no longer overlap where they cross, and layers wash away/.test(wp.next), "lesson 7's next step no longer says where the rods stop overlapping");
    const dz7 = said(/var \$dz = ([\d.]+)/, sol7, "lesson 7's solution"), rho42 = M.lineRatio(42, 10000, 0), q42 = M.lineQ(10000, 0);
    let both = 0;
    for (let z = 0; z <= dz7 + 1e-9; z += 0.005) if (M.optics.lineNetAt(rho42, q42, 0, z) >= 1 && M.optics.lineNetAt(rho42, q42, 0, dz7 - z) >= 1) both++;
    assert(both >= 5, "at 42 % two crossing rods " + dz7 + " µm apart no longer overlap in their middles (" + both + " heights)");
    const fine7 = L.study(sol7.replace("LaserPower 46", "LaserPower 42"), { maxCells: 1200000 });
    const rods7 = fine7.strokes.filter((k) => k.level !== false && k.points.length >= 2), per = 5;
    assert(rods7.length % per === 0, "lesson 7's solution no longer has five rods per layer: adapt this test");
    for (let i = per; i < rods7.length; i += per) {
      const layer = rods7.slice(i, i + per);
      assert(layer.slice(1, per - 1).every((k) => k.stays === true), "a middle rod of layer " + (i / per + 1) + " washes away at 42 %");
    }
    assert(rods7.some((k, i) => i >= per && (i % per === 0 || i % per === per - 1) && k.stays !== true), "no outer rod of an upper layer washes away at 42 %");
    ok("node: hints name the model's sizes (" + [w4, h7, h8].join(", ") + " µm); lesson 4 forgets within " + t + " µs and its answer is one line width + " + (d - one).toFixed(3) + " µm; lesson 7's next step holds");
  } catch (e) { bad("node: hints and the net-dose texts against the model", e.message); }
  try {
    assert(L.lessons.length >= 10, "fewer than ten lessons");
    for (const x of L.examples) {
      const s = L.study(x.script);
      assert(s.result.ok, "example " + x.id + " has an error: " + JSON.stringify(s.result.problems[0]));
      assert(s.job.segments.length + s.job.dots.length > 0, "example " + x.id + " exposes nothing");
    }
    // an empty job, an error, and a large job must not throw
    L.study(""); L.study("Nonsense 1 2\n");
    const big = L.study("LaserPower 50\nScanSpeed 10000\nvar $i = 0\nfor $i = 0 to 400\n  -90 $i 0.2\n  90 $i 0.2\n  Write\nend\n");
    assert(big.done && big.strokes.length === 401, "the large job was not studied");
    ok("node: " + L.examples.length + " examples run; empty, broken and large jobs are studied without throwing");
  } catch (e) { bad("node: examples and odd jobs", e.message); }
}

/* ---- 2. the page ---- */
async function open(browser, o) {
  const ctx = await browser.newContext({ viewport: { width: o.width || 1280, height: o.height || 900 }, colorScheme: o.scheme || "light", reducedMotion: o.reduced ? "reduce" : "no-preference" });
  if (o.noStorage) await ctx.addInitScript(() => {
    const boom = () => { throw new DOMException("blocked", "SecurityError"); };
    try { Object.defineProperty(window, "localStorage", { configurable: true, get: boom }); } catch (e) { /* fall through */ }
    Storage.prototype.getItem = boom; Storage.prototype.setItem = boom; Storage.prototype.removeItem = boom;
  });
  const page = await ctx.newPage();
  const errs = [];
  page.on("pageerror", (e) => errs.push("script error: " + e));
  page.on("console", (c) => { if (c.type() === "error") errs.push("console: " + c.text()); });
  page.on("requestfailed", (r) => errs.push("failed request: " + r.url()));
  await page.goto(PAGE + (o.hash || ""));
  await page.waitForFunction(() => window.PrintLabPage, null, { timeout: 30000 });
  await page.evaluate(() => window.PrintLabPage.ready);
  return { ctx, page, errs };
}
// run a script in the page as a lesson (or in free play) and return what the page shows
const runIn = (page, lesson, script) => page.evaluate(async ([lesson, script]) => {
  const P = window.PrintLabPage;
  const s = lesson ? await P.openLesson(lesson, script) : await P.openFree(script);
  return { pass: P.grade ? P.grade.pass : null, shown: document.getElementById("lesson-verdict").dataset.pass, steps: document.querySelectorAll("#lesson-steps li").length,
    okSteps: document.querySelectorAll("#lesson-steps li.ok").length, ok: s.result.ok, report: document.querySelectorAll("#report li").length,
    rows: document.querySelectorAll("#lines tbody tr").length, numbers: document.querySelectorAll("#numbers dd").length };
}, [lesson, script]);

async function pageChecks() {
  const { chromium } = require("playwright");
  const browser = await chromium.launch();
  try {
    // no errors, no failed requests, no sideways scroll: two widths, two themes
    for (const [width, scheme] of [[1280, "light"], [1280, "dark"], [390, "light"], [390, "dark"]]) {
      await check("page at " + width + " px, " + scheme + ": no errors, no failed requests, no sideways scroll", async () => {
        const { ctx, page, errs } = await open(browser, { width, scheme, height: width < 500 ? 800 : 900 });
        await page.waitForTimeout(1200);
        const m = await page.evaluate(() => ({ over: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          nav: !!document.querySelector("header.site nav"), canvas: !!document.querySelector("#stage canvas"), ed: document.getElementById("ed-text").clientHeight,
          gutter: document.getElementById("ed-gutter").children.length, lines: document.getElementById("ed-text").value.split("\n").length,
          steps: document.querySelectorAll("#steps button").length, commands: document.querySelectorAll("#command-list button").length, uns: document.querySelectorAll("#unsupported-list li").length }));
        if (SHOTS) await page.screenshot({ path: path.join(SHOTS, "lab-" + width + "-" + scheme + ".png"), fullPage: true });
        await ctx.close();
        assert(!errs.length, errs.join("\n"));
        assert(m.over <= 0, "the page scrolls sideways by " + m.over + " px");
        assert(m.nav && m.canvas, "the navigation or the player is missing");
        assert(m.ed >= 200, "the editor is only " + m.ed + " px high");
        assert(m.gutter === m.lines, "line numbers (" + m.gutter + ") do not match the lines (" + m.lines + ")");
        assert(m.steps === L.lessons.length + 1 && m.commands > 80 && m.uns > 50, "lesson buttons, command list or the list of unsupported commands is incomplete");
        return "editor " + m.ed + " px";
      });
    }

    // every lesson in the page: starter fails, solution passes
    {
      const { ctx, page, errs } = await open(browser, { width: 1280 });
      for (const l of L.lessons) {
        await check("page: lesson " + l.number + " (" + l.id + "): starter fails, solution passes", async () => {
          const a = await runIn(page, l.id, l.starter);
          assert(a.pass === false && a.shown === "0", "the starter passes in the page");
          assert(a.steps >= 3, "no list of steps is shown");
          const b = await runIn(page, l.id, l.solution);
          assert(b.pass === true, "the solution does not pass in the page (" + b.okSteps + " of " + b.steps + " steps)");
          assert(b.okSteps === b.steps && b.report >= 3 && b.numbers >= 6 && b.rows >= 1, "report, numbers or table are empty");
          return b.steps + " steps";
        });
      }
      await check("page: a passed lesson is remembered only for the learner's own job, and the next lesson is offered", async () => {
        const l = L.lessons[0];
        await runIn(page, l.id, l.solution);
        let st = await page.evaluate(() => ({ done: !!window.PrintLabPage.state.done.line, next: !document.getElementById("lesson-next").hidden }));
        assert(!st.done && st.next, "the stored solution was counted as the learner's own, or no next lesson is offered");
        await runIn(page, l.id, l.solution + "% my own\n");
        st = await page.evaluate(() => ({ done: !!window.PrintLabPage.state.done.line, mark: document.querySelector('#steps button[data-lesson="line"]').classList.contains("done"),
          kept: JSON.parse(localStorage.getItem("dlw-print-lab")).done.line === true }));
        assert(st.done && st.mark && st.kept, "the pass was not marked or not kept");
      });
      await check("page: hints appear one by one; start again and the solution load their scripts", async () => {
        const l = L.lessons[4];
        await runIn(page, l.id, l.starter);
        await page.click("#lesson-hint"); await page.click("#lesson-hint");
        assert(await page.locator("#lesson-hints li").count() === 2, "two clicks did not give two hints");
        await page.click("#lesson-solution");
        assert((await page.evaluate(() => window.PrintLabPage.getScript())) === l.solution, "the solution was not loaded");
        await page.click("#lesson-reset");
        assert((await page.evaluate(() => window.PrintLabPage.getScript())) === l.starter, "the starter was not loaded");
      });
      await check("page: a syntax error shows its marker on its line, a message, and the player says so", async () => {
        const r = await runIn(page, null, "LaserPower 50\nScanSpeed 10000\n0 0 0.2\nWrte\n3 0 0.2\nWrite\n");
        assert(r.ok === false, "the broken job ran");
        await page.waitForTimeout(300);
        const m = await page.evaluate(() => ({ level: document.getElementById("ed-gutter").children[3].dataset.level, others: [...document.getElementById("ed-gutter").children].filter((d) => d.dataset.level === "error").length,
          painted: document.querySelectorAll("#ed-paint .l")[3].className, problem: document.querySelector("#problems li[data-level=error]").textContent, state: document.getElementById("run-state").textContent,
          card: !!document.querySelector("#stage .pl-card") }));
        assert(m.level === "error" && m.others === 1, "the error marker is not on line 4 alone");
        assert(/error/.test(m.painted) && /line 4/.test(m.problem) && /line 4/.test(m.state), "the message does not name line 4");
        assert(m.card, "the player shows no message");
        await page.click("#problems li[data-level=error] button");
        const sel = await page.evaluate(() => { const t = document.getElementById("ed-text"); return t.value.slice(t.selectionStart, t.selectionEnd); });
        assert(sel === "Wrte", "clicking the message did not select line 4 (selected: " + JSON.stringify(sel) + ")");
      });
      await check("page: typing keeps the caret, runs by itself, Tab indents, Ctrl+Enter runs", async () => {
        await runIn(page, null, "LaserPower 50\nScanSpeed 10000\n-3 0 0.2\n3 0 0.2\nWrite\n");
        await page.evaluate(() => { const t = document.getElementById("ed-text"); t.focus(); t.setSelectionRange(11, 11); });   // after "LaserPower "
        await page.keyboard.press("Delete"); await page.keyboard.press("Delete");
        await page.keyboard.type("44", { delay: 30 });
        const mid = await page.evaluate(() => { const t = document.getElementById("ed-text"); return [t.selectionStart, t.selectionEnd, t.value.split("\n")[0], document.activeElement === t]; });
        assert(mid[0] === 13 && mid[1] === 13 && mid[2] === "LaserPower 44" && mid[3], "the caret moved or the focus was lost: " + JSON.stringify(mid));
        await page.waitForFunction(() => window.PrintLabPage.study && window.PrintLabPage.study.done && window.PrintLabPage.study.strokes[0] && window.PrintLabPage.study.strokes[0].power === 44, null, { timeout: 15000 });
        const after = await page.evaluate(() => { const t = document.getElementById("ed-text"); return [t.selectionStart, document.activeElement === t, document.querySelector("#ed-paint .l").textContent]; });
        assert(after[0] === 13 && after[1] && after[2] === "LaserPower 44", "after the automatic run the caret or the painted text is wrong: " + JSON.stringify(after));
        await page.keyboard.press("End"); await page.keyboard.press("Enter"); await page.keyboard.press("Tab"); await page.keyboard.type("% note");
        const line2 = await page.evaluate(() => document.getElementById("ed-text").value.split("\n")[1]);
        assert(line2 === "  % note", "Tab did not indent: " + JSON.stringify(line2));
        await page.keyboard.press("Control+Enter");
        await page.waitForFunction(() => window.PrintLabPage.study && window.PrintLabPage.study.done && /% note/.test(window.PrintLabPage.study.script), null, { timeout: 15000 });
        await page.keyboard.press("Escape"); await page.keyboard.press("Tab");
        assert(await page.evaluate(() => document.activeElement !== document.getElementById("ed-text")), "Esc then Tab does not leave the editor");
      });
      await check("page: help for the command under the cursor, with 'check this on your machine' where the research is unsure", async () => {
        await runIn(page, null, "LaserPower 50\nLineNumber 3\nWriteText \"A\"\nrepeat 3\n0 0 0.2\n3 0 0.2\nWrite\n");
        const at = (pos) => page.evaluate((pos) => { const t = document.getElementById("ed-text"); t.focus(); t.setSelectionRange(pos, pos); t.dispatchEvent(new Event("keyup")); return document.getElementById("help").textContent; }, pos);
        const a = await at(3), b = await at(16), c = await at(28), d = await at(43), e = await at(52);
        assert(/LaserPower <value>/.test(a) && /%/.test(a), "no help for LaserPower: " + a);
        assert(/LineNumber/.test(b) && /check this on your machine/i.test(b), "LineNumber (grade B) does not say 'check this on your machine'");
        assert(/WriteText/.test(c) && /check this on your machine/i.test(c), "WriteText (grade B) does not say 'check this on your machine'");
        assert(/repeat/.test(d) && /not simulated/.test(d) && /check this on your machine/i.test(d), "repeat (not simulated) is presented without the warning: " + d);
        assert(/<x> <y> <z>/.test(e), "no help for a point line: " + e);
        await page.evaluate(() => { document.getElementById("commands").open = true; const s = document.getElementById("command-search"); s.value = "offset"; s.dispatchEvent(new Event("input")); });
        const n = await page.locator("#command-list button").count();
        assert(n >= 6 && n < 20, "the search for 'offset' gives " + n + " commands");
      });
      await check("page: report findings jump to their line; the dose chart follows its sliders; variables and log are filled", async () => {
        await runIn(page, null, "LaserPower 50\nScanSpeed 10000\nvar $d = 0.6\nMessageOut \"hello\"\n-3 0 0.2\n3 0 0.2\nWrite\n-3 $d 0.2\n3 $d 0.2\nWrite\n-3 3 2\n3 3 2\nWrite\n");
        const m = await page.evaluate(() => ({ vars: document.getElementById("variables").textContent, log: document.getElementById("log").textContent, settings: document.getElementById("settings").textContent,
          note: document.getElementById("chart-note").textContent, jump: [...document.querySelectorAll("#report button")].map((b) => b.textContent) }));
        assert(/\$d/.test(m.vars) && /0\.6/.test(m.vars) && /hello/.test(m.log) && /assumed/.test(m.settings), "variables, state or log are not filled");
        assert(/2 hardened stretches/.test(m.note), "the default cut does not cross the two lines: " + m.note);
        assert(m.jump.includes("line 13"), "the loose bar of line 13 is not in the report: " + m.jump);
        await page.click("#report button:text('line 13')");
        assert(await page.evaluate(() => window.PrintLabPage.editor.caret().line) === 13, "the finding did not jump to line 13");
        await page.evaluate(() => { const s = document.getElementById("cut-b"); s.value = "1000"; s.dispatchEvent(new Event("input")); });
        const high = await page.evaluate(() => document.getElementById("chart-note").textContent);
        assert(/nothing reaches the threshold/.test(high), "the chart did not follow the height slider: " + high);
        await page.selectOption("#cut-axis", "z");
        assert(/at x/.test(await page.evaluate(() => document.getElementById("cut-a-name").textContent)), "the cut along z has the wrong sliders");
      });
      await check("page: 'The model in short' takes its focus size and forgetting time from the simulator, and no longer says that doses of separate passes add up", async () => {
        const m = await page.evaluate(() => ({ focus: document.getElementById("about-focus").textContent, forget: document.getElementById("about-forget").textContent, about: document.getElementById("about").textContent,
          note: document.getElementById("chart-note").textContent }));
        const Sim = require(path.join(ROOT, "assets", "lab", "sim.js")), o = Sim.objectives["63x"], f = Sim.optics({ na: o.na, n: o.n, wavelength: Sim.machine.wavelength }).fwhm.squared;
        assert(m.focus === Math.round(f.lateral * 1000) + " × " + Math.round(f.axial * 1000) + " nm", "the focus size is not the simulator's: " + m.focus);
        assert(m.forget === "about " + Math.round(Sim.model({ objective: "63x", resist: "ip-dip" }).floorTime * 1e6) + " µs (IP-Dip)", "the forgetting time is not the simulator's: " + m.forget);
        assert(!/add up, whenever they were written|doses of separate exposures add up|Gaussian beam with the numbers/.test(m.about), "the page still describes the model of version 1.1");
        assert(/net dose/.test(m.note), "the chart note does not say it shows the net dose: " + m.note);
        const labSrc = fs.readFileSync(path.join(ROOT, "assets", "lab", "lab.js"), "utf8");
        assert(/label: "Net dose, in units of the net dose that hardens"/.test(labSrc) && !/in units of the threshold dose/.test(labSrc), "the chart's y axis does not say it shows the net dose");
        return m.focus + ", " + m.forget;
      });
      await check("page: objective and resist change the job, and the lessons say that they are made for the standard pair", async () => {
        const l = L.lessons[2];
        await runIn(page, l.id, l.solution + "% mine\n");
        await page.selectOption("#objective", "25x");
        await page.waitForFunction(() => window.PrintLabPage.study && window.PrintLabPage.study.done && window.PrintLabPage.study.objective === "25x", null, { timeout: 15000 });
        const m = await page.evaluate(() => ({ resist: window.PrintLabPage.study.resist, verdict: document.getElementById("lesson-verdict").textContent, shown: document.getElementById("lesson-verdict").dataset.pass }));
        assert(m.resist === "ip-s", "the resist did not follow the objective");
        assert(m.shown === "0", "a lesson passed with another objective");
      });
      await check("page: Copy link puts the job into the address, and the address opens it again", async () => {
        const text = "% grüße, µm & 100 %\nLaserPower 50\nScanSpeed 10000\n-3 0 0.2\n3 0 0.2\nWrite\n";
        await runIn(page, null, text);
        await page.selectOption("#objective", "63x");
        await page.selectOption("#resist", "ip-s");
        await page.click("#copy-link");
        const url = await page.inputValue("#link");
        assert(/#script=[A-Za-z0-9_-]+&objective=63x&resist=ip-s$/.test(url), "the link has the wrong form: " + url);
        assert(await page.evaluate(() => location.href) === url, "the address bar does not show the link");
        const two = await ctx.newPage();
        await two.goto(url);
        await two.waitForFunction(() => window.PrintLabPage, null, { timeout: 30000 });
        await two.evaluate(() => window.PrintLabPage.ready);
        const got = await two.evaluate(() => ({ script: window.PrintLabPage.getScript(), lesson: window.PrintLabPage.state.lesson, resist: window.PrintLabPage.state.resist }));
        await two.close();
        assert(got.script === text && got.lesson === "free" && got.resist === "ip-s", "the link did not bring the job back: " + JSON.stringify(got));
      });
      await check("page: no errors during all of the above", async () => { assert(!errs.length, errs.join("\n")); });
      await ctx.close();
    }

    // links
    await check("link #lesson=4 opens lesson 4 with its starter", async () => {
      const { ctx, page, errs } = await open(browser, { hash: "#lesson=4" });
      const m = await page.evaluate(() => ({ lesson: window.PrintLabPage.state.lesson, script: window.PrintLabPage.getScript(), title: document.getElementById("lesson-title").textContent, cur: document.querySelector("#steps [aria-current]").textContent }));
      await ctx.close();
      assert(m.lesson === L.lessons[3].id && m.script === L.lessons[3].starter && m.title === L.lessons[3].title && m.cur === "4", JSON.stringify(m).slice(0, 200));
      assert(!errs.length, errs.join("\n"));
    });
    await check("link #example=woodpile opens that example in free play; a changed address opens the next job", async () => {
      const { ctx, page, errs } = await open(browser, { hash: "#example=woodpile" });
      const x = L.examples.find((e) => e.id === "woodpile");
      const m = await page.evaluate(() => ({ lesson: window.PrintLabPage.state.lesson, script: window.PrintLabPage.getScript(), examples: document.querySelectorAll("#examples button").length, hidden: document.getElementById("free-examples").hidden }));
      assert(m.lesson === "free" && m.script === x.script && m.examples === L.examples.length && !m.hidden, "the example did not open");
      await page.evaluate(() => { location.hash = "#lesson=curves"; });
      await page.waitForFunction(() => window.PrintLabPage.state.lesson === "curves", null, { timeout: 10000 });
      await ctx.close();
      assert(!errs.length, errs.join("\n"));
    });
    await check("link #script=<base64url> opens that text; the player's own #gwl= link works too", async () => {
      const text = "% ein Stäbchen, 3 µm\nLaserPower 55\nScanSpeed 10000\n0 0 0.2\n3 0 0.2\nWrite\n";
      const code = Buffer.from(text, "utf8").toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
      const a = await open(browser, { hash: "#script=" + code });
      const got = await a.page.evaluate(() => ({ script: window.PrintLabPage.getScript(), lesson: window.PrintLabPage.state.lesson, power: window.PrintLabPage.study.strokes[0].power }));
      await a.ctx.close();
      assert(got.script === text && got.lesson === "free" && got.power === 55, "the script did not open: " + JSON.stringify(got));
      const b = await open(browser, { hash: "#gwl=" + encodeURIComponent(text) + "&objective=63x&resist=ip-dip" });
      const got2 = await b.page.evaluate(() => window.PrintLabPage.getScript());
      await b.ctx.close();
      assert(got2 === text, "the #gwl= link did not open");
      assert(!a.errs.length && !b.errs.length, a.errs.concat(b.errs).join("\n"));
    });

    // the player in the page
    await check("the player plays the job, marks the line being written, and shows what is left after development", async () => {
      const { ctx, page, errs } = await open(browser, { width: 1100, height: 800, hash: "#example=bridge" });
      await page.evaluate(() => window.PrintLabPage.run({ play: false }));
      const m = await page.evaluate(async () => {
        const P = window.PrintLabPage, p = P.player;
        await p.seek(0.5);
        await new Promise((r) => setTimeout(r, 400));
        const now = document.querySelector("#ed-gutter .now");
        await p.seek(1); await p.setPhase("developed");
        return { now: now ? now.textContent : null, kept: p.developed && p.developed.stats.keptVolume, washed: p.developed && p.developed.stats.washedParts, mine: P.study.dev.stats.washedParts,
          chips: document.querySelectorAll("#stage button[data-view]").length, play: !!document.querySelector("#stage button[data-play]") };
      });
      await ctx.close();
      assert(m.play && m.chips === 3, "the player has no controls");
      assert(m.now && +m.now > 4, "no line of the job is marked while it is written (" + m.now + ")");
      assert(m.kept > 0 && m.washed === 1 && m.mine === 1, "player and report disagree about what washes away: " + JSON.stringify(m));
      assert(!errs.length, errs.join("\n"));
    });

    // without storage, with reduced motion, on a phone
    await check("the page works when localStorage throws", async () => {
      const { ctx, page, errs } = await open(browser, { noStorage: true });
      const l = L.lessons[1];
      const a = await runIn(page, l.id, l.solution + "% own\n");
      const m = await page.evaluate(() => { let threw = false; try { window.localStorage.getItem("x"); } catch (e) { threw = true; } return { threw, done: !!window.PrintLabPage.state.done.threshold, count: document.querySelector(".lab-count").textContent }; });
      await ctx.close();
      assert(m.threw, "the test did not block localStorage");
      assert(a.pass === true && m.done && /^1 of/.test(m.count), "the lesson does not work without storage");
      assert(!errs.length, errs.join("\n"));
    });
    await check("reduced motion, 390 px: the editor is usable, a lesson can be passed, nothing scrolls sideways", async () => {
      const { ctx, page, errs } = await open(browser, { width: 390, height: 800, reduced: true, hash: "#lesson=5" });
      const l = L.lessons[4];
      const b = await runIn(page, l.id, l.solution);
      const m = await page.evaluate(() => { const t = document.getElementById("ed-text").getBoundingClientRect(), s = document.getElementById("stage").getBoundingClientRect();
        return { over: document.documentElement.scrollWidth - document.documentElement.clientWidth, w: t.width, h: t.height, below: s.top > t.bottom, playing: window.PrintLabPage.player.playing }; });
      if (SHOTS) await page.screenshot({ path: path.join(SHOTS, "lab-390-lesson5.png"), fullPage: true });
      await ctx.close();
      assert(b.pass === true, "the solution does not pass on a phone");
      assert(m.over <= 0 && m.w >= 280 && m.h >= 200 && m.below, "layout on a phone: " + JSON.stringify(m));
      assert(!m.playing, "the player plays although reduced motion was asked for");
      assert(!errs.length, errs.join("\n"));
    });
  } finally { await browser.close(); }
}

/* ---- 3. the repository's own checks ---- */
function repoChecks() {
  const py = spawnSync("python3", [path.join(ROOT, "tools", "check.py"), "lab"], { cwd: ROOT, encoding: "utf8" });
  const out = (py.stdout || "") + (py.stderr || "");
  if (py.status === 0) ok("python3 tools/check.py lab", out.trim().split("\n").pop()); else bad("python3 tools/check.py lab", out.trim());
  if (QUICK) { console.log("skip  node tools/qa/pages.js (--quick)"); return; }
  const qa = spawnSync("node", [path.join(ROOT, "tools", "qa", "pages.js")], { cwd: ROOT, encoding: "utf8", timeout: 900000 });
  const lines = ((qa.stdout || "") + (qa.stderr || "")).trim().split("\n");
  const mine = lines.filter((l) => /^PROBLEM/.test(l) && /lab\/index\.html/.test(l)), others = lines.filter((l) => /^PROBLEM/.test(l) && !/lab\/index\.html/.test(l));
  if (mine.length || qa.status === null) bad("node tools/qa/pages.js: the print lab in four layouts", mine.join("\n") || "the check did not finish");
  else ok("node tools/qa/pages.js: the print lab in four layouts", lines[lines.length - 1]);
  if (others.length) console.log("note  tools/qa/pages.js reports problems on other pages (not part of this test):\n      " + others.join("\n      ").slice(0, 1500));
}

(async () => {
  nodeChecks();
  try { await pageChecks(); } catch (e) { bad("the page tests could not run", (e && e.stack) || e); }
  repoChecks();
  if (SHOTS) console.log("pictures: " + SHOTS);
  console.log(passed + " passed, " + failed + " failed");
  process.exit(failed ? 1 : 0);
})();
