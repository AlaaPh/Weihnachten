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
      const a = L.grade(l, L.study(l.starter, l.machine)), b = L.grade(l, L.study(l.solution, l.machine));
      assert(!a.pass, "the starter script passes its own check");
      assert(b.pass, "the stored solution does not pass: " + b.steps.filter((q) => !q.ok).map((q) => q.text).join(" | "));
      assert(a.steps.length >= 3 && b.steps.length === a.steps.length, "the check gives no list of steps");
      const errs = (s) => GWL.run(s).problems.filter((p) => p.level === "error");
      assert(!errs(l.starter).length && !errs(l.solution).length, "a lesson script has an error");
      for (const key of ["title", "goal", "physics", "next"]) assert(typeof l[key] === "string" && l[key].length > 10, "no " + key);
      assert(l.hints.length >= 2, "fewer than two hints");
      assert(fs.existsSync(path.join(ROOT, l.module.href)), "the module " + l.module.href + " does not exist");
      ok("node: " + l.track + " lesson " + l.number + " (" + l.id + "): starter fails, solution passes");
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
  try {   // the sizes the hints name, and what lessons 4, 6, 7 and 10 say about adding doses (PrintSim 1.2: net dose, memory "fade")
    const byId = (id) => L.lessons.find((q) => q.id === id), Sim = require(path.join(ROOT, "assets", "lab", "sim.js"));
    const M = Sim.model({ objective: "63x", resist: "ip-dip" });
    assert(M.memory === "fade", "the default memory of the model is no longer \"fade\": lessons 4, 6, 7 and 10 say that the resist remembers net doses for a fraction of a second; adapt them");
    const said = (re, text, what) => { const m = re.exec(text); assert(m, what + ": the sentence is gone, adapt this test"); return Number(m[1]); };
    const p = byId("proximity"), lp = byId("loop"), wp = byId("woodpile"), cv = byId("curves"), sw = byId("stitching");
    const k4 = L.study(p.starter).strokes[0], k7 = L.study(wp.starter).strokes[0];
    const helix = L.study(cv.solution).strokes.reduce((a, b) => (a.points.length > b.points.length ? a : b));
    const w4 = said(/about ([\d.]+) µm wide/, p.hints.join(" "), "lesson 4's hint on the line width");
    assert(Math.abs(w4 - k4.width) <= 0.01, "lesson 4 says a line is about " + w4 + " µm wide, the model gives " + k4.width.toFixed(3));
    const h7 = said(/A rod is about ([\d.]+) µm tall/, wp.hints.join(" "), "lesson 7's hint on the rod height");
    assert(Math.abs(h7 - k7.height) <= 0.0051, "lesson 7 says a rod is about " + h7 + " µm tall, the model gives " + k7.height.toFixed(3));
    const h8 = said(/A line here is about ([\d.]+) µm tall/, cv.hints.join(" "), "lesson 8's hint on the line height");
    assert(Math.abs(h8 - helix.height) <= 0.0051, "lesson 8 says a line is about " + h8 + " µm tall, the model gives " + helix.height.toFixed(3));
    // the memory time lesson 4 names is the model's, and it is called a teaching value inside the measured range
    const tm = said(/memory time of ([\d.]+) ms, a teaching value chosen inside the "several hundreds of milliseconds"/, p.physics, "lesson 4's memory time");
    assert(Math.abs(tm - M.memoryTime * 1000) < 0.5, "lesson 4 says the memory time is " + tm + " ms, the model's is " + M.memoryTime * 1000 + " ms");
    assert(/Waller and von Freymann \(2016\)/.test(p.physics), "lesson 4 no longer names the measurement the memory time is chosen in");
    // Lesson 4's answer, from the closed form and not from the lesson's own code: the second line passes the middle g after the
    // first (from the plan), and the lines join while every point between them reaches 1, where the first line's net dose
    // has faded by memoryAfter. Every point counts, not only the middle (physics check of "fade", finding 1).
    const d = said(/var \$d = ([\d.]+)/, p.solution, "lesson 4's solution"), j4 = L.study(p.solution).job, g4 = j4.segments[1].t0 - j4.segments[0].t0;
    assert(g4 > 0.001 && g4 < 0.01, "lesson 4's lines are no longer written a few milliseconds apart (" + g4 + " s): adapt its text");
    const r50 = M.lineRatio(50, 10000), q50 = M.lineQ(10000), one = M.lineSize(50, 10000).width;
    const joined = (s, g) => {
      for (let i = 0; i <= 64; i++) {
        const y = s * i / 64; let best = 0;
        for (let z = -0.8; z <= 0.8 && best < 1; z += 0.005) {
          const n1 = M.optics.lineNetAt(r50, q50, y, z), n2 = M.optics.lineNetAt(r50, q50, s - y, z);
          best = Math.max(best, n1, M.memoryAfter(n1, g) + n2);
        }
        if (best < 1) return false;
      }
      return true;
    };
    const merge = (g) => { let lo = 0.05, hi = 1; for (let i = 0; i < 30; i++) { const m = (lo + hi) / 2; if (joined(m, g)) lo = m; else hi = m; } return hi; };
    const m4 = merge(g4), m1 = merge(g4 + 1);
    assert(m4 > one + 0.03, "lesson 4 says the lines grow together while there is still room between them, but they join only " + (m4 - one).toFixed(3) + " µm beyond one line width");
    assert(d > m4 && d - m4 <= 0.04 - 0.005, "lesson 4's solution (" + d + " µm) is not within 0.035 µm above the smallest spacing (" + m4.toFixed(3) + " µm)");
    assert(L.study(p.starter).dev.stats.keptVolume > 0, "lesson 4's starter keeps nothing");
    // lesson 4's next step: Wait 1 between the lines leaves 4 % of the first, and the lines can go closer, down to about one line width
    assert(/put a line  Wait 1  between the two lines/.test(p.next), "lesson 4's next step changed: adapt this test");
    const left1 = said(/only ([\d.]+) % of the first line's net dose is left/, p.next, "lesson 4's next step");
    assert(Math.abs(left1 - 100 * M.memoryAfter(1, 1)) <= 0.5, "lesson 4 says " + left1 + " % is left after one second, the model gives " + (100 * M.memoryAfter(1, 1)).toFixed(2));
    assert(m1 < m4 - 0.03 && m1 - one < 0.015, "with Wait 1 the smallest spacing is " + m1.toFixed(3) + " µm, against " + m4.toFixed(3) + " µm without and one line width " + one.toFixed(3));
    const wait4 = p.solution.replace("Write\n\nset $y", "Write\nWait 1\n\nset $y");
    assert(wait4 !== p.solution, "lesson 4's solution no longer has the place for Wait 1: adapt this test");
    const closer = wait4.replace("var $d = " + d, "var $d = " + (Math.ceil((one + 0.025) * 100) / 100).toFixed(2));
    assert(L.grade(p, L.study(closer)).steps[1].ok, "with Wait 1 two lines " + (Math.ceil((one + 0.025) * 100) / 100).toFixed(2) + " µm apart do not leave a gap the page can show");
    // the old sentences that said the resist forgets, or that doses of separate lines add up whenever written, are gone
    const all = L.lessons.map((q) => [q.goal, q.physics, q.next].concat(q.hints).join(" ")).join(" ") + " " + L.examples.map((x) => x.note).join(" ");
    for (const old of ["doses add and weld", "their doses add up in between", "twice the dose there and comes out thicker", "every line gets dose from all its neighbours", "Where two lines are close their tails add up",
      "forgets", "forgotten", "do not add their doses", "long before the next", "stay apart until they touch", "walls with gaps", "µs"])
      assert(!all.includes(old), "a lesson or example still says \"" + old + "\"");
    // lesson 6: only next neighbours add, so the grating's middle gap gets what two lines give; and lines join before they touch
    const per = (P, period, n) => lp.solution.replace("LaserPower 45", "LaserPower " + P).replace("var $period = 0.5 ", "var $period = " + period + " ").replace("var $lines = 10", "var $lines = " + n);
    assert(per(45, 0.21, 10) !== lp.solution, "lesson 6's solution changed: adapt this test");
    // the net dose of a line reaches less far sideways, at any height, than 1.5 line widths: so a point between two lines of a
    // grating whose lines do not overlap gets nothing from the lines beyond its two neighbours
    const w45 = M.lineSize(45, 10000).width, r45 = M.lineRatio(45, 10000), q45 = M.lineQ(10000);
    let reach45 = 0;
    for (let z = -1; z <= 1; z += 0.01) for (let y = 0; y < 1; y += 0.002) if (M.optics.lineNetAt(r45, q45, y, z) > 0) reach45 = Math.max(reach45, y);
    assert(/only next neighbours add/.test(lp.physics) && reach45 < 1.5 * w45, "lesson 6 says only next neighbours add, but a line's net dose reaches " + reach45.toFixed(3) + " µm sideways, a line is " + w45.toFixed(3) + " µm wide");
    const tight = L.grade(lp, L.study(per(45, (w45 + 0.02).toFixed(3), 10)));
    assert(/grow together while there is still room between them/.test(lp.next) && !tight.steps[3].ok, "lesson 6 says the lines grow together while there is still room, but at a period of one line width + 0.02 µm they do not: " + tight.steps[3].text);
    // lesson 7's next step: pitch 0.5 keeps the holes open; 42 % keeps all layers; with Wait 1 after each layer outer rods of upper layers wash away
    const sol7 = wp.solution;
    assert(/\$pitch to 0\.5: the holes stay open/.test(wp.next) && /LaserPower to 42/.test(wp.next) && /but all layers still stay/.test(wp.next) && /put a line  Wait 1  before the last end/.test(wp.next), "lesson 7's next step changed: adapt this test");
    const reach = said(/ends within about ([\d.]+) µm of its axis/, wp.next, "lesson 7's reach of the net dose");
    assert(reach < 0.25 && M.optics.lineNetAt(M.lineRatio(46, 10000), M.lineQ(10000), reach + 0.005, 0) === 0 && M.optics.lineNetAt(M.lineRatio(46, 10000), M.lineQ(10000), reach - 0.01, 0) > 0, "lesson 7 says a rod's net dose ends within " + reach + " µm, the model disagrees");
    const a7 = L.grade(wp, L.study(sol7.replace("var $pitch = 1.25", "var $pitch = 0.5 ")));
    assert(a7.steps[2].ok, "lesson 7 says the holes stay open at pitch 0.5, but: " + a7.steps[2].text);
    const b7 = L.study(sol7.replace("LaserPower 46", "LaserPower 42"), { maxCells: 1200000 });
    assert(b7.dev.stats.washedParts === 0 && b7.strokes.every((k) => k.stays === true), "lesson 7 says all layers stay at 42 %, but some wash away");
    const left7 = said(/has faded to ([\d.]+) % when the next comes/, wp.next, "lesson 7's next step");
    assert(Math.abs(left7 - 100 * M.memoryAfter(1, 1)) <= 0.5, "lesson 7 says " + left7 + " % is left, the model gives " + (100 * M.memoryAfter(1, 1)).toFixed(2));
    // physics review 1.2, finding 7: with the layers a second apart the rods still overlap where they cross in their middles
    // (lineNetAt >= 1 for both rods over a stretch of height), and what washes away are outer rods of upper layers, never a middle rod
    assert(/still overlap where they cross in their middles, but not at the ends of the rods/.test(wp.next) && /outer rods of the upper layers wash away/.test(wp.next), "lesson 7's next step no longer says where the rods stop overlapping");
    const dz7 = said(/var \$dz = ([\d.]+)/, sol7, "lesson 7's solution"), rho42 = M.lineRatio(42, 10000, 0), q42 = M.lineQ(10000, 0);
    let both = 0;
    for (let z = 0; z <= dz7 + 1e-9; z += 0.005) if (M.optics.lineNetAt(rho42, q42, 0, z) >= 1 && M.optics.lineNetAt(rho42, q42, 0, dz7 - z) >= 1) both++;
    assert(both >= 5, "at 42 % two crossing rods " + dz7 + " µm apart no longer overlap in their middles (" + both + " heights)");
    const rest7 = sol7.replace("LaserPower 46", "LaserPower 42").replace("    Write\n  end\nend", "    Write\n  end\n  Wait 1\nend");
    assert(rest7.includes("  Wait 1\nend"), "lesson 7's solution no longer ends with the two ends of its loops: adapt this test");
    const fine7 = L.study(rest7, { maxCells: 1200000 });
    const rods7 = fine7.strokes.filter((k) => k.level !== false && k.points.length >= 2), five = 5;
    assert(rods7.length % five === 0, "lesson 7's solution no longer has five rods per layer: adapt this test");
    for (let i = five; i < rods7.length; i += five) {
      const layer = rods7.slice(i, i + five);
      assert(layer.slice(1, five - 1).every((k) => k.stays === true), "a middle rod of layer " + (i / five + 1) + " washes away at 42 % with Wait 1");
    }
    assert(rods7.some((k, i) => i >= five && (i % five === 0 || i % five === five - 1) && k.stays !== true), "no outer rod of an upper layer washes away at 42 % with Wait 1");
    // lesson 10's next step: the times and what is left are the simulator's, and the overlap is wider only without the interface finder
    const s10 = L.study(sw.solution), segs = s10.job.segments, x10 = (segs[0].b[0] + segs[1].a[0]) / 2;
    const gap10 = (segs[1].t0 + Math.abs(x10 - segs[1].a[0]) / segs[1].speed) - (segs[0].t0 + Math.abs(x10 - segs[0].a[0]) / segs[0].speed);
    const t10 = said(/lie between the two exposures, ([\d.]+) s in this model/, sw.next, "lesson 10's time with the interface finder");
    const p10 = said(/only the stage move lies between them, ([\d.]+) s: /, sw.next, "lesson 10's time without it"), k10 = said(/ s: ([\d.]+) % is left/, sw.next, "lesson 10's share left");
    assert(Math.abs(t10 - gap10) <= 0.051 && M.memoryAfter(1, gap10) < 0.005 && /almost nothing of the first exposure/.test(sw.next), "lesson 10 says " + t10 + " s with almost nothing left; the plan gives " + gap10.toFixed(3) + " s, " + (100 * M.memoryAfter(1, gap10)).toFixed(3) + " %");
    const plain10 = gap10 - Sim.machine.interfaceSeconds;
    assert(Math.abs(p10 - plain10) <= 0.051 && Math.abs(k10 - 100 * M.memoryAfter(1, plain10)) <= 0.5, "lesson 10 says " + p10 + " s and " + k10 + " % without the interface finder; the model gives " + plain10.toFixed(3) + " s and " + (100 * M.memoryAfter(1, plain10)).toFixed(1) + " %");
    const halfWidth = (k) => { let y = 0; while (M.optics.lineNetAt(r50, q50, y, 0) * (1 + k) >= 1) y += 0.0005; return y; };
    assert(halfWidth(M.memoryAfter(1, plain10)) > halfWidth(0) + 0.003 && halfWidth(M.memoryAfter(1, gap10)) - halfWidth(0) < 0.0006, "lesson 10 says only the overlap without the interface finder comes out wider, the closed form disagrees");
    ok("node: hints name the model's sizes (" + [w4, h7, h8].join(", ") + " µm); lesson 4 names the memory time (" + tm + " ms) and its answer is " + (d - m4).toFixed(3) + " µm above the smallest spacing " + m4.toFixed(3) + " µm (one line " + one.toFixed(3) + ", with Wait 1 " + m1.toFixed(3) + "); lessons 6, 7 and 10 hold");
  } catch (e) { bad("node: hints and the net-dose texts against the model", e.message); }
  try {
    assert(L.lessons.length >= 10, "fewer than ten lessons");
    for (const x of L.examples) {
      const s = L.study(x.script, x);
      assert(s.result.ok, "example " + x.id + " has an error: " + JSON.stringify(s.result.problems[0]));
      assert(s.job.segments.length + s.job.dots.length > 0, "example " + x.id + " exposes nothing");
    }
    // the block example says that the small block hardens solid: every sample inside the drawn block (0.3 µm in from its
    // sides, from the glass to its top layer) reaches the net dose that hardens
    const bx = L.examples.find((x) => x.id === "block"), bs = L.study(bx.script);
    assert(/this small block hardens solid/.test(bx.note), "the block example no longer says that it hardens solid: adapt this test");
    let inside = 0, soft = 0;
    for (let x = -1.2; x <= 1.2001; x += 0.05) for (let y = -1.2; y <= 1.2001; y += 0.05) for (let z = 0; z <= 1.2001; z += 0.05) { inside++; if (bs.field.sample(x, y, z) < 1) soft++; }
    assert(bs.fine && soft === 0, "the block example says it hardens solid, but " + soft + " of " + inside + " samples inside it stay below 1");
    // an empty job, an error, and a large job must not throw
    L.study(""); L.study("Nonsense 1 2\n");
    const big = L.study("LaserPower 50\nScanSpeed 10000\nvar $i = 0\nfor $i = 0 to 400\n  -90 $i 0.2\n  90 $i 0.2\n  Write\nend\n");
    assert(big.done && big.strokes.length === 401, "the large job was not studied");
    ok("node: " + L.examples.length + " examples run; empty, broken and large jobs are studied without throwing");
  } catch (e) { bad("node: examples and odd jobs", e.message); }
}

/* ---- 1b. the track "Build waveguides", in node: other right ways pass, wrong ways fail with a message that helps ---- */
const track = L.tracks.find((t) => t.id === "waveguides");
const wg = (id) => track.lessons.find((l) => l.id === id);
// the solution (or the starter) of a lesson with some pieces of its text replaced; every piece must be there
function variant(from, pairs) {
  let s = from;
  for (const [a, b] of pairs) { assert(s.includes(a), "the script no longer contains " + JSON.stringify(a) + ": adapt this test"); s = s.split(a).join(b); }
  return s;
}
const WRONG = [
  ["wg-line", "lines 0.3 µm apart", [["$hatch = 0.2", "$hatch = 0.3"]], /do not join/],
  ["wg-line", "two layers only", [["$layers = 3", "$layers = 2"]], /wide and 0\.\d+ µm high/],
  ["wg-line", "layers 0.8 µm apart", [["$slice = 0.3", "$slice = 0.8"]], /do not join|away/],
  ["wg-line", "too short", [["$length = 10", "$length = 6"]], /now 6\.\d µm/],
  ["wg-line", "written 1 µm above the glass", [["0.1 + $l", "1 + $l"]], /washes away/],
  ["wg-line", "too much power", [["LaserPower 50", "LaserPower 90"]], /lower LaserPower/],
  ["wg-line", "too little power", [["LaserPower 50", "LaserPower 34"]], /more power/],
  ["wg-bend", "four pieces", [["$n = 24", "$n = 4"]], /more points/],
  ["wg-bend", "a half circle", [["/ 2 * $p", "* $p"]], /now 18\d degrees/],
  ["wg-bend", "lines moved sideways, not each with its own radius", [["$x = $r * cos($a)", "$x = $bend * cos($a) + $r - $bend"], ["$y = $r * sin($a)", "$y = $bend * sin($a)"]], /now 0\.\d+ to/],
  ["wg-row", "spacing 1.2", [["1.65", "1.2"]], /now 1\.2 µm/],
  ["wg-row", "spacing 1: the cores merge", [["1.65", "1.0"]], /now 1\)/],
  ["wg-row", "four cores", [["$cores = 5", "$cores = 4"]], /now 4\)/],
  ["wg-helix", "half the radius", [["$radius = 1 ", "$radius = 0.5 "]], /now 0\.5 µm/],
  ["wg-helix", "half a turn", [["$pitch = 8 ", "$pitch = 16 "]], /now 0\.5\d turns/],
  ["wg-helix", "sideways only", [["$cy = $radius * sin($a)", "$cy = 0"]], /to and fro/],
  ["wg-honeycomb", "no zigzag", [["(1 - 2 * mod($k + $m, 2)) * $spacing / 4", "0"]], /zigzag/],
  ["wg-honeycomb", "every row starts the same way", [["mod($k + $m, 2)", "mod($k, 2)"]], /at most/],
  ["wg-honeycomb", "spacing 2", [["1.65", "2"]], /now 2 µm/],
  ["wg-channel", "a square hole", [["sqrt($d)", "$r"]], /not round/],
  ["wg-channel", "the second part is missing", [["      $a $y $z\n      $x1 $y $z\n      Write\n    else", "    else"]], /no closed ring/],
  ["wg-channel", "too narrow", [["$r = 0.5 ", "$r = 0.3 "]], /now 0\.2\d µm/],
  ["wg-channel", "layers too far apart", [["$slice = 0.3 ", "$slice = 0.7 "]], /away|bubbles/],
  ["wg-channel", "one closed layer in the middle", [["for $l = 0 to 6", "for $l = 0 to 6\n if $l == 3\n set $r = 0\n else\n set $r = 0.5\n end"]], /polymer/],
  ["wg-block", "lifted, but without feet", [["for $l = 0 to 5", "for $l = 0 to -1"]], /washes away/],
  ["wg-block", "feet under the channels", [["($k - $cols / 2) * $dx + ($i - 1) * 0.12", "($k - ($cols - 1) / 2) * $dx + ($i - 1) * 0.12"]], /half shut by a foot/],
  ["wg-block", "a closed wall around the feet", [["% ---- the block, layer", "for $l = 0 to 5\n set $z = 0.1 + $l * $feet / 6\n $x0 $y0 $z\n $x1 $y0 $z\n $x1 $y1 $z\n $x0 $y1 $z\n $x0 $y0 $z\n Write\nend\n% ---- the block, layer"]], /no way out to the side/],
  ["wg-block", "too little power", [["LaserPower 50", "LaserPower 40"]], /bubbles/],
  ["wg-block", "channels too narrow", [["$r = 0.37 ", "$r = 0.2 "]], /now 0\.1\d to/],
  ["wg-block", "one row only", [["$rows = 2 ", "$rows = 1 "]], /now 2\)/],
  ["wg-select", "no end closed", [["$closed = 3 ", "$closed = 0 "]], /none is closed/],
  ["wg-select", "channel 4 closed", [["$closed = 3 ", "$closed = 4 "]], /now closed: channel 4/],
  ["wg-select", "the upper end closed", [["and $l < 2", "and $l > 5"]], /channel 3: polymer closes the end/],
  ["wg-select", "closed all the way up", [["and $l < 2", "and $l < 9"]], /now 5\)/],
  ["wg-select", "the mark at channel 3", [["$x0 - 0.5", "$x1 + 0.5"], ["$x $y $z\n    $x0 $y $z", "$x $y $z\n    $x1 $y $z"]], /corner of channel 3/],
  ["wg-select", "the mark at channel 4", [["$y = $y0 + $i * 0.15", "$y = $y1 - $i * 0.15"]], /corner of channel 4/],
];
const RIGHT = [
  ["wg-line", "along y instead of x", "solution", [["$x0 $y $z", "$y $x0 $z"], ["$x1 $y $z", "$y $x1 $z"]]],
  ["wg-line", "there and back in one trajectory per layer", "solution", [["    $x0 $y $z\n    $x1 $y $z\n    Write\n  end", "    if mod($i, 2) == 0\n      $x0 $y $z\n      $x1 $y $z\n    else\n      $x1 $y $z\n      $x0 $y $z\n    end\n  end\n  Write"]]],
  ["wg-line", "without any loop", null, "InvertZAxis 1\nLaserPower 50\nScanSpeed 10000\n" + [0.1, 0.4, 0.7].map((z) => [-0.4, -0.2, 0, 0.2, 0.4].map((y) => "-5 " + y + " " + z + "\n5 " + y + " " + z + "\nWrite\n").join("")).join("")],
  ["wg-bend", "somewhere else, eight pieces", "solution", [["$n = 24", "$n = 8"], ["$x = $r * cos($a)", "$x = 3 - $r * cos($a)"]]],
  ["wg-row", "along y, seven cores", "solution", [["$cores = 5", "$cores = 7"], ["$x0 $y $z", "$y $x0 $z"], ["$x1 $y $z", "$y $x1 $z"]]],
  ["wg-helix", "turning the other way", "solution", [["$a = 2 *", "$a = -2 *"]]],
  ["wg-helix", "written as seven rising curves, not in layers", null, "InvertZAxis 1\nLaserPower 50\nScanSpeed 10000\nvar $x = 0\nvar $y = 0\nvar $z = 0\nvar $u = 0\nvar $v = 0\nvar $q = 0\nvar $i = 0\nfor $q = 0 to 6\n  if $q == 0\n    set $u = 0\n    set $v = 0\n  else\n    set $u = 0.17 * cos($q * 1.0471976)\n    set $v = 0.17 * sin($q * 1.0471976)\n  end\n  for $i = 0 to 80\n    set $z = 0.1 * $i + 0.05\n    set $x = cos(0.785398 * $z) + $u\n    set $y = sin(0.785398 * $z) + $v\n    $x $y $z\n  end\n  Write\nend\n"],
  ["wg-honeycomb", "larger", "solution", [["$cols = 4 ", "$cols = 6 "], ["$rows = 3 ", "$rows = 4 "]]],
  ["wg-channel", "the split made a little larger", "solution", [["$r * $r -", "($r + 0.05) * ($r + 0.05) -"]]],
  ["wg-block", "three by three channels", "solution", [["$cols = 2 ", "$cols = 3 "], ["$rows = 2 ", "$rows = 3 "]]],
  ["wg-block", "the block of channels.js, on its two-layer grid", null, require(path.join(ROOT, "assets", "lab", "channels.js")).script({ cols: 2, rows: 2, height: 2.4 })],
  ["wg-select", "a missing corner as the mark", "solution", [["  for $i = 0 to 2\n    set $y = $y0 + $i * 0.15\n    set $x = $x0 - 0.5\n    $x $y $z\n    $x0 $y $z\n    Write\n  end\n", ""], ["    set $a = $x0 ", "    set $a = $x0\n    if $y < $y0 + 0.45\n      set $a = $x0 + 0.45\n    end\n"]]],
];
// what the last hints say, typed in: a learner who follows them must arrive
const HINTS = {
  "wg-line": [["$hatch = 0.4", "$hatch = 0.2"], ["$lines = 3", "$lines = 5"], ["var $i = 0\n", "var $i = 0\nvar $l = 0\n"], ["for $i = 0 to $lines - 1", "for $l = 0 to 2\nset $z = 0.1 + $l * 0.3\nfor $i = 0 to $lines - 1"], ["  Write\nend", "  Write\nend\nend"]],
  "wg-bend": [["var $c = 0", "var $p = 0\nvar $a = 0\nvar $x = 0\nvar $y = 0"], ["    set $c = $r * 0.7071\n    $r 0 $z\n    $c $c $z\n    0 $r $z\n", "for $p = 0 to 24\nset $a = 3.14159265 / 2 * $p / 24\nset $x = $r * cos($a)\nset $y = $r * sin($a)\n$x $y $z\nend\n"]],
  "wg-row": [["var $hatch", "var $spacing = 1.65\nvar $c = 0\nvar $k = 0\nvar $hatch"], ["for $l = 0 to 2", "for $k = 0 to 4\nset $c = $k * $spacing\nfor $l = 0 to 2"], ["$y = ($i", "$y = $c + ($i"], ["  end\nend", "  end\nend\nend"]],
  "wg-helix": [["var $cx = 0", "var $radius = 1\nvar $pitch = 8\nvar $a = 0\nvar $cx = 0"], ["set $cx = 0", "set $a = 2 * $pi * $z / $pitch\nset $cx = $radius * cos($a)"], ["set $cy = 0", "set $cy = $radius * sin($a)"]],
  "wg-honeycomb": [["set $cx = $k * $spacing", "set $cx = $k * $spacing * sqrt(3) / 2"], ["set $cy = $m * $spacing", "set $cy = $m * 1.5 * $spacing + (1 - 2 * mod($k + $m, 2)) * $spacing / 4"]],
  "wg-channel": [["    $x0 $y $z\n    $x1 $y $z\n    Write\n", "set $d = $r * $r - $y * $y\nif $d > 0\nset $a = -sqrt($d)\n$x0 $y $z\n$a $y $z\nWrite\nset $a = sqrt($d)\n$a $y $z\n$x1 $y $z\nWrite\nelse\n$x0 $y $z\n$x1 $y $z\nWrite\nend\n"]],
  "wg-block": [["$feet = 0 ", "$feet = 1.6 "], ["% ---- the block, layer", "for $l = 0 to 5\nset $z = 0.1 + $l * $feet / 6\nfor $k = 0 to $cols\nfor $i = 0 to 2\nset $x = ($k - $cols / 2) * $dx + ($i - 1) * 0.12\n$x $y0 $z\n$x $y1 $z\nWrite\nend\nend\nend\n% ---- the block, layer"]],
  "wg-select": [["  % a ring around", "for $i = 0 to 2\nset $y = $y0 + $i * 0.15\nset $x = $x0 - 0.5\n$x $y $z\n$x0 $y $z\nWrite\nend\n  % a ring around"], ["        if $d > 0", "set $n = $m * $cols + $k + 1\nif $n == 3 and $l < 2\nset $d = 0\nend\n        if $d > 0"]],
};
function waveguideChecks() {
  const study = (id, s) => { const l = wg(id), t = Date.now(), st = L.study(s, l.machine); const g = L.grade(l, st); return { g, st, ms: Date.now() - t }; };
  const open = (g) => g.steps.filter((q) => !q.ok).map((q) => q.text).join(" | ") || g.message;
  let slowest = 0;
  const run = (name, fn) => { try { ok("node: " + name, fn()); } catch (e) { bad("node: " + name, e.message); } };
  run("two tracks: ten basics, then eight lessons that build waveguides, each with its own numbers", () => {
    assert(L.tracks.length === 2 && L.tracks[0].id === "basics" && L.tracks[0].lessons.length === 10, "the basics are not the ten that were there");
    assert(L.tracks[0].lessons.map((l) => l.id).join() === "line,threshold,speed,proximity,support,loop,woodpile,curves,array,stitching", "the basics changed");
    assert(track.lessons.map((l) => l.id).join() === "wg-line,wg-bend,wg-row,wg-helix,wg-honeycomb,wg-channel,wg-block,wg-select", "the ids of the track changed: modules link to them");
    for (const t of L.tracks) t.lessons.forEach((l, i) => assert(l.number === i + 1 && L.lessons.includes(l), "wrong number of " + l.id));
    const ids = L.lessons.map((l) => l.id);
    assert(new Set(ids).size === ids.length, "an id is used twice");
    track.lessons.forEach((l) => assert(l.needs.length && l.needs.every((n) => ids.indexOf(n) >= 0 && ids.indexOf(n) < ids.indexOf(l.id)), l.id + " needs a lesson that comes later or does not exist"));
    track.lessons.forEach((l) => assert(l.hints.length >= 3, l.id + " has fewer than three hints"));
  });
  for (const [id, name, pairs, says] of WRONG) run(id + ", wrong: " + name, () => {
    const { g, ms } = study(id, variant(wg(id).solution, pairs)); slowest = Math.max(slowest, ms);
    assert(!g.pass && g.steps.length, "it passes, or has an error: " + g.message);
    assert(says.test(open(g)), "the message does not help: " + open(g));
  });
  for (const [id, name, from, pairs] of RIGHT) run(id + ", another right way: " + name, () => {
    const { g, ms } = study(id, from ? variant(wg(id)[from], pairs) : pairs); slowest = Math.max(slowest, ms);
    assert(g.pass, open(g));
  });
  for (const id of Object.keys(HINTS)) run(id + ": following the hints passes", () => { const { g } = study(id, variant(wg(id).starter, HINTS[id])); assert(g.pass, open(g)); });
  run("waveguide lessons: every script uses only commands the reference lists, declares its variables and says that power and speed are the simulator's", () => {
    const known = new Set(GWL.reference.map((r) => r.name.toLowerCase()));
    for (const l of track.lessons) for (const s of [l.starter, l.solution]) {
      const r = GWL.run(s, { machine: { referencePowerMw: 50, fieldDiameter: 200, configuration: "dip-in" } });
      assert(!r.problems.length, l.id + ": " + JSON.stringify(r.problems[0]));
      GWL.tokenize(s).forEach((line) => line.forEach((t) => { if (t.kind === "command" || t.kind === "keyword" || t.kind === "function") assert(known.has(t.text.toLowerCase()), l.id + " uses " + t.text); assert(t.kind !== "unknown", l.id + ": unknown word " + t.text); }));
      assert(/Power and speed are values of the simulator: test every recipe on your machine/.test(s), l.id + " does not say whose numbers these are");
    }
    assert(track.lessons.some((l) => /tested on your machine/.test(l.next)), "no text says that a recipe must be tested on the machine");
  });
  run("waveguide lessons: the numbers in the texts are those of the paper and of the model", () => {
    const C = require(path.join(ROOT, "assets", "lab", "channels.js")).sets.weak, text = (id) => { const l = wg(id); return [l.goal, l.physics, l.next].concat(l.hints).join(" "); };
    assert(new RegExp("var \\$spacing = " + C.spacing + " ").test(wg("wg-block").solution) && new RegExp("var \\$r = " + C.radius + " ").test(wg("wg-block").solution), "the block does not have the spacing and radius of the paper");
    assert(text("wg-helix").includes("radius of " + C.helixRadius + " µm and a pitch of " + C.helixPitch + " µm") && Math.abs(C.turns * C.helixPitch - 468) < 0.5 && /468 µm/.test(text("wg-block")), "the helix or the height is not the paper's");
    const k = L.study(wg("wg-line").starter, wg("wg-line").machine).strokes[0], m = /about ([\d.]+) µm wide and ([\d.]+) µm high at this dose/.exec(text("wg-line"));
    assert(m && Math.abs(k.width - m[1]) < 0.005 && Math.abs(k.height - m[2]) < 0.005, "lesson 1 says " + (m && m[0]) + ", the model gives " + k.width.toFixed(3) + " and " + k.height.toFixed(3));
    const line = (h) => study("wg-line", variant(wg("wg-line").solution, [["$hatch = 0.2", "$hatch = " + h]])).g;
    assert(line(0.25).pass && !line(0.3).pass, "lesson 1's next step says that lines 0.25 µm apart join and lines 0.3 µm apart do not");
    const off = (n) => +/now ([\d.]+) µm/.exec(study("wg-bend", variant(wg("wg-bend").solution, [["$n = 24", "$n = " + n]])).g.steps[1].text)[1];
    const e4 = off(4), e8 = off(8);
    assert(e4 / e8 > 3 && e4 / e8 < 5, "lesson 2 says that half the length makes a quarter of the error; the model gives " + e4 + " and " + e8);
    assert(/now 5\)/.test(study("wg-row", variant(wg("wg-row").solution, [["1.65", "1.1"]])).g.steps[0].text), "lesson 3 says that cores 1.1 µm apart nearly touch; they are no longer five");
    return "error of the bend " + e4 + " and " + e8 + " µm";
  });
  run("the announcement of the selective step: one marked place with exactly what is known", () => {
    const notes = L.lessons.filter((l) => l.note);
    assert(notes.length === 1 && notes[0].id === "wg-select", "the note stands in " + notes.length + " lessons");
    assert(notes[0].note.includes("This was done in the bachelor thesis of A. Bayazeed, from the bottom, with a fine needle. The details follow."), "the note changed: " + notes[0].note);
    const rest = L.lessons.map((l) => [l.goal, l.physics, l.next, l.starter, l.solution].concat(l.hints).join(" ")).join(" ");
    assert(!/needle|Bayazeed|thesis/i.test(rest), "another text speaks of the needle or the thesis");
  });
  run("the results come fast enough", () => { assert(slowest < 4000, "the slowest variant took " + slowest + " ms"); return "slowest variant " + slowest + " ms, simulator and check together"; });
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
        await check("page: " + l.track + " lesson " + l.number + " (" + l.id + "): starter fails, solution passes", async () => {
          const a = await runIn(page, l.id, l.starter);
          assert(a.pass === false && a.shown === "0", "the starter passes in the page");
          assert(a.steps >= 3, "no list of steps is shown");
          const t0 = Date.now(), b = await runIn(page, l.id, l.solution), took = Date.now() - t0;
          assert(took < 15000, "the result took " + took + " ms, on this machine without a graphics card");
          assert(b.pass === true, "the solution does not pass in the page (" + b.okSteps + " of " + b.steps + " steps)");
          assert(b.okSteps === b.steps && b.report >= 3 && b.numbers >= 6 && b.rows >= 1, "report, numbers or table are empty");
          return b.steps + " steps, " + took + " ms";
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
      await check("page: 'The model in short' takes its focus size and memory time from the simulator, and no longer says that the resist forgets within microseconds", async () => {
        const m = await page.evaluate(() => ({ focus: document.getElementById("about-focus").textContent, memory: document.getElementById("about-memory").textContent, left: document.getElementById("about-left").textContent, about: document.getElementById("about").textContent,
          note: document.getElementById("chart-note").textContent }));
        const Sim = require(path.join(ROOT, "assets", "lab", "sim.js")), o = Sim.objectives["63x"], f = Sim.optics({ na: o.na, n: o.n, wavelength: Sim.machine.wavelength }).fwhm.squared;
        assert(m.focus === Math.round(f.lateral * 1000) + " × " + Math.round(f.axial * 1000) + " nm", "the focus size is not the simulator's: " + m.focus);
        const M = Sim.model({ objective: "63x", resist: "ip-dip" });
        assert(m.memory === Math.round(M.memoryTime * 1000) + " ms (IP-Dip)", "the memory time is not the simulator's: " + m.memory);
        assert(m.left === Math.round(100 * M.memoryAfter(1, 1)) + " %", "what is left after a second is not the simulator's: " + m.left);
        assert(!/add up, whenever they were written|doses of separate exposures add up|Gaussian beam with the numbers/.test(m.about), "the page still describes the model of version 1.1");
        assert(!/forgets|microsecond|µs|no proximity effect/.test(m.about), "the page still says that the resist forgets within microseconds");
        assert(/teaching value, chosen inside the "several hundreds of milliseconds"/.test(m.about) && /within a few milliseconds/.test(m.about) && /several micrometres \(diffusion\)/.test(m.about),
          "the Memory item does not call the memory time a chosen teaching value, or does not name the rise and the reach it leaves out");
        assert(/net dose/.test(m.note), "the chart note does not say it shows the net dose: " + m.note);
        const labSrc = fs.readFileSync(path.join(ROOT, "assets", "lab", "lab.js"), "utf8");
        assert(/label: "Net dose, in units of the net dose that hardens"/.test(labSrc) && !/in units of the threshold dose/.test(labSrc), "the chart's y axis does not say it shows the net dose");
        return m.focus + ", " + m.memory + ", " + m.left + " left after 1 s";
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

    // the two tracks
    await check("tracks: each has its own progress; the basics to do first are named and can be opened; a lesson by id opens dip-in", async () => {
      const { ctx, page, errs } = await open(browser, { hash: "#lesson=wg-block" });
      const read = () => page.evaluate(() => ({ lesson: window.PrintLabPage.state.lesson, objective: window.PrintLabPage.study.objective, kicker: document.getElementById("lesson-kicker").textContent,
        counts: [...document.querySelectorAll(".lab-track")].map((t) => t.dataset.track + " " + t.querySelectorAll("button").length + " " + t.querySelector(".lab-count").textContent),
        needs: document.getElementById("lesson-needs").hidden ? [] : [...document.querySelectorAll("#lesson-needs button")].map((b) => b.dataset.lesson + (b.classList.contains("done") ? "+" : "")),
        cuts: !document.getElementById("sections").hidden, next: document.getElementById("lesson-next").hidden ? "" : document.getElementById("lesson-next").textContent }));
      let m = await read();
      assert(m.lesson === "wg-block" && m.objective === "63x-dill" && m.kicker === "Build waveguides, lesson 7 of 8", JSON.stringify(m));
      assert(m.counts.join("|") === "basics 10 0 of 10|waveguides 8 0 of 8" && m.needs.join() === "wg-honeycomb,wg-channel" && m.cuts, JSON.stringify(m));
      await runIn(page, "wg-channel", wg("wg-channel").solution + "% mine\n");
      await runIn(page, "wg-block", wg("wg-block").starter);
      m = await read();
      assert(m.counts.join("|") === "basics 10 0 of 10|waveguides 8 1 of 8" && m.needs.join() === "wg-honeycomb,wg-channel+", "progress of the tracks: " + JSON.stringify(m));
      await page.click("#lesson-needs button[data-lesson=wg-honeycomb]");
      await page.waitForFunction(() => window.PrintLabPage.state.lesson === "wg-honeycomb");
      await runIn(page, "stitching", L.tracks[0].lessons[9].solution);
      m = await read();
      assert(m.objective === "63x" && !m.cuts && !m.needs.length && m.next === "Go on: Build waveguides", "after the last basic lesson: " + JSON.stringify(m));
      await page.click("#lesson-next");
      await page.waitForFunction(() => window.PrintLabPage.state.lesson === "wg-line");
      await runIn(page, "wg-select", wg("wg-select").solution);
      m = await page.evaluate(() => ({ next: document.getElementById("lesson-next").hidden, note: document.getElementById("lesson-note").textContent, log: document.querySelectorAll("#log li").length }));
      assert(m.next && /A\. Bayazeed/.test(m.note) && m.log === 6, "the last lesson: " + JSON.stringify(m));
      await ctx.close();
      assert(!errs.length, errs.join("\n"));
    });
    await check("cuts: polymer and empty channels are drawn where the field has them; the sliders and the axis work; numbers mark the channels", async () => {
      const { ctx, page, errs } = await open(browser, { hash: "#lesson=wg-line" });
      await runIn(page, "wg-select", wg("wg-select").solution);
      const m = await page.evaluate(() => {
        const set = (id, v) => { const e = document.getElementById(id); e.value = v; e.dispatchEvent(new Event(e.tagName === "SELECT" ? "change" : "input")); };
        const amber = (id) => { const c = document.getElementById(id), d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] > 200 && d[i + 1] > 140 && d[i + 1] < 200 && d[i + 2] < 110) n++; return n / (c.width * c.height); };
        const out = { block: amber("sec-level") }, z = document.getElementById("sec-z-value").textContent;
        set("sec-z", 150); out.feet = amber("sec-level"); out.z = [z, document.getElementById("sec-z-value").textContent];
        set("sec-z", 1000); out.top = amber("sec-level");
        out.y = amber("sec-upright"); set("sec-axis", "x"); out.x = amber("sec-upright"); set("sec-at", 0); out.edge = amber("sec-upright");
        return out;
      });
      await ctx.close();
      assert(m.block > 0.2 && m.feet < 0.6 * m.block && m.feet > 0.02 && m.top < 0.005, "the level cut: " + JSON.stringify(m));
      assert(m.y > 0.05 && m.x > 0.05 && m.edge < 0.005 && m.z[0] !== m.z[1], "the upright cut: " + JSON.stringify(m));
      assert(!errs.length, errs.join("\n"));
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
  waveguideChecks();
  try { await pageChecks(); } catch (e) { bad("the page tests could not run", (e && e.stack) || e); }
  repoChecks();
  if (SHOTS) console.log("pictures: " + SHOTS);
  console.log(passed + " passed, " + failed + " failed");
  process.exit(failed ? 1 : 0);
})();
