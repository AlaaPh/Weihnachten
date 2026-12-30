#!/usr/bin/env node
/* Tests of the print lab page (lab/index.html with assets/lab/lab.js, lab.css, lessons.js).
 * Run:  node tools/lab/test-lab.js            (add --quick to skip the two repository-wide checks)
 *       node tools/lab/test-lab.js --only "print it for real"      only the page checks whose name fits (a regular expression)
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
const STORE_FROM = "file://" + path.join(ROOT, "assets", "lab", "lab.css");      // (a small file of the site, only to write into the store of file://: see open)
const PAGE = "file://" + path.join(ROOT, "lab", "index.html");
const QUICK = process.argv.includes("--quick");
const ONLY = process.argv.includes("--only") ? new RegExp(process.argv[process.argv.indexOf("--only") + 1] || "") : null;
const SHOTS = process.argv.includes("--shots") ? fs.mkdtempSync(path.join(os.tmpdir(), "dlw-lab-")) : null;

let passed = 0, failed = 0;
function ok(name, info) { passed++; console.log("ok    " + name + (info ? "   [" + info + "]" : "")); }
function bad(name, why) { failed++; console.log("FAIL  " + name + "\n      " + String(why).split("\n").join("\n      ")); }
async function check(name, fn) {
  if (ONLY !== null && !ONLY.test(name)) return;
  try { const info = await fn(); ok(name, info); } catch (e) { bad(name, (e && e.message) || e); }
}
function assert(cond, what) { if (!cond) throw new Error(what); }
// the time this process has worked, in ms: other programs on a busy machine do not count, so they cannot fail a test of speed
// The slowest of many jobs, and its time. When it took too long it is run twice more and the best time counts: a busy
// processor does the same work in two or three times the time.
const slowestOf = () => {
  let most = 0, what = null;
  return { took: (ms, name, again) => { if (ms > most) { most = ms; what = { name: name, again: again }; } },
    within: (limit) => { let best = most; for (let i = 0; i < 2 && best >= limit; i++) best = Math.min(best, what.again()); assert(best < limit, "the slowest variant, " + what.name + ", took " + best + " ms"); return "slowest variant " + best + " ms: " + what.name; } };
};
const worked = () => { const u = process.cpuUsage(); return Math.round((u.user + u.system) / 1000); };

/* ---- 1. the lessons, in node: the model as it is now must fail every starter and pass every solution ---- */
const L = require(path.join(ROOT, "assets", "lab", "lessons.js"));
const GWL = require(path.join(ROOT, "assets", "lab", "gwl.js"));
// the structures of the group, the other list in the menu of free play. Their own tests are test-group-waveguides.js,
// test-group-others.js and test-group-view.js; here they matter where a lesson, a link or the first visit meets them.
const GROUP = (() => {
  const file = (name) => path.join(ROOT, "assets", "lab", name), g = require(file("group.js"));
  ["group-waveguides.js", "group-others.js"].forEach((name) => { if (fs.existsSync(file(name))) require(file(name)); });
  return g;
})();
const FIRST = GROUP.get("honeycomb-block");                       // what a first visit to free play opens
const firstJob = () => (FIRST ? FIRST.script : L.examples[0].script);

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
    const l = L.lessons[0], parts = (s) => L.study(s, l.machine).dev.stats.washedParts;
    const one = l.solution.replace("\n3 0 0.2\n", "\n3 0 1\n"), both = one.replace("\n-3 0 0.2\n", "\n-3 0 1\n");
    assert(one !== l.solution && both !== one, "the first line of lesson 1 is no longer -3 0 0.2 to 3 0 0.2: adapt this test");
    assert(/both points of the first line up to z = 1/.test(l.next), "lesson 1 no longer says to move both points of the first line to z = 1: adapt this test");
    assert(parts(one) === 0, "one raised point already washes the line away (then the text may say so)");
    assert(parts(both) >= 1, "with both points at z = 1 the line still stays, but the text says it no longer reaches the glass");
    let sizes = 0;
    for (const q of L.lessons) {
      const m = /about ([\d.]+) × ([\d.]+) µm at this dose/.exec(q.physics);
      if (!m) continue;
      const k = L.study(q.starter, q.machine).strokes[0];
      assert(Math.abs(k.width - Number(m[1])) <= 0.0051 && Math.abs(k.height - Number(m[2])) <= 0.0051,
        "lesson " + q.number + " says a line is " + m[1] + " × " + m[2] + " µm, the model gives " + k.width.toFixed(3) + " × " + k.height.toFixed(3));
      sizes++;
    }
    assert(sizes >= 1, "no lesson states a line size any more: adapt this test");
    ok("node: lesson 1's next step washes the line away as announced; " + sizes + " stated line size(s) agree with the model");
  } catch (e) { bad("node: lesson texts against the model", e.message); }
  try {   // the sizes the hints name, and what lessons 4, 6, 7 and 10 say about adding doses (PrintSim 1.2: net dose, memory "fade")
    const byId = (id) => L.lessons.find((q) => q.id === id), Sim = require(path.join(ROOT, "assets", "lab", "sim.js"));
    const BASICS = byId("proximity").machine, study = (s, o) => L.study(s, Object.assign({}, BASICS, o || {}));   // the basics are graded on their own machine
    const M = Sim.model(BASICS);
    assert(M.memory === "fade", "the default memory of the model is no longer \"fade\": lessons 4, 6, 7 and 10 say that the resist remembers net doses for a fraction of a second; adapt them");
    const said = (re, text, what) => { const m = re.exec(text); assert(m, what + ": the sentence is gone, adapt this test"); return Number(m[1]); };
    const p = byId("proximity"), lp = byId("loop"), wp = byId("woodpile"), sw = byId("stitching");
    const k4 = study(p.starter).strokes[0], k7 = study(wp.starter).strokes[0];
    const w4 = said(/about ([\d.]+) µm wide/, p.hints.join(" "), "lesson 4's hint on the line width");
    assert(Math.abs(w4 - k4.width) <= 0.01, "lesson 4 says a line is about " + w4 + " µm wide, the model gives " + k4.width.toFixed(3));
    const h7 = said(/A rod is about ([\d.]+) µm tall at this power/, wp.hints.join(" "), "lesson 7's hint on the rod height");
    assert(Math.abs(h7 - k7.height) <= 0.0051, "lesson 7 says a rod is about " + h7 + " µm tall, the model gives " + k7.height.toFixed(3));
    // the memory time lesson 4 names is the model's, and it is called a teaching value inside the measured range
    const tm = said(/memory time of ([\d.]+) ms, a teaching value chosen inside the "several hundreds of milliseconds"/, p.physics, "lesson 4's memory time");
    assert(Math.abs(tm - M.memoryTime * 1000) < 0.5, "lesson 4 says the memory time is " + tm + " ms, the model's is " + M.memoryTime * 1000 + " ms");
    assert(/Waller and von Freymann \(2016\)/.test(p.physics), "lesson 4 no longer names the measurement the memory time is chosen in");
    // Lesson 4's answer, from the closed form and not from the lesson's own code: the second line passes the middle g after the
    // first (from the plan), and the lines join while every point between them reaches 1, where the first line's net dose
    // has faded by memoryAfter. Every point counts, not only the middle.
    const d = said(/var \$d = ([\d.]+)/, p.solution, "lesson 4's solution"), j4 = study(p.solution).job, g4 = j4.segments[1].t0 - j4.segments[0].t0;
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
    assert(study(p.starter).dev.stats.keptVolume > 0, "lesson 4's starter keeps nothing");
    // lesson 4's next step: Wait 1 between the lines leaves 4 % of the first, and the lines can go closer, down to about one line width
    assert(/put a line  Wait 1  between the two lines/.test(p.next), "lesson 4's next step changed: adapt this test");
    const left1 = said(/only ([\d.]+) % of the first line's net dose is left/, p.next, "lesson 4's next step");
    assert(Math.abs(left1 - 100 * M.memoryAfter(1, 1)) <= 0.5, "lesson 4 says " + left1 + " % is left after one second, the model gives " + (100 * M.memoryAfter(1, 1)).toFixed(2));
    assert(m1 < m4 - 0.03 && m1 - one < 0.015, "with Wait 1 the smallest spacing is " + m1.toFixed(3) + " µm, against " + m4.toFixed(3) + " µm without and one line width " + one.toFixed(3));
    const wait4 = p.solution.replace("Write\n\nset $y", "Write\nWait 1\n\nset $y");
    assert(wait4 !== p.solution, "lesson 4's solution no longer has the place for Wait 1: adapt this test");
    const closer = wait4.replace("var $d = " + d, "var $d = " + (Math.ceil((one + 0.025) * 100) / 100).toFixed(2));
    // The check shows the gap that the page's dose field shows. The page has a finer field (about 1.2 million samples, up to
    // 400 a side); until L.begin asks for it, the gap of 0.23 µm is looked for in that field here (see `finer` in the result line).
    const page4 = (s) => { const st = L.begin(s, BASICS); st.field = Sim.field(st.job, { box: st.job.fieldBox, maxCells: 1200000, maxSide: 400 }); st.fine = st.field.resolved !== false; st.field.addUntil(Infinity, Infinity); return L.finish(st); };
    const finer = !L.grade(p, study(closer)).steps[1].ok;
    assert(L.grade(p, finer ? page4(closer) : study(closer)).steps[1].ok, "with Wait 1 two lines " + (Math.ceil((one + 0.025) * 100) / 100).toFixed(2) + " µm apart do not leave a gap the page can show");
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
    const tight = L.grade(lp, study(per(45, (w45 + 0.02).toFixed(3), 10)));
    assert(/grow together while there is still room between them/.test(lp.next) && !tight.steps[3].ok, "lesson 6 says the lines grow together while there is still room, but at a period of one line width + 0.02 µm they do not: " + tight.steps[3].text);
    // lesson 7's next step: the lattice of the text at 0.45 µm keeps its proportions, and the rods of this model fill its windows
    const sol7 = wp.solution, small = /Set \$pitch to ([\d.]+), the rod distance of the Kaiserslautern crystals, and \$dz to ([\d.]+), so that the proportions stay the same\. Now the rods of this model are too tall: they fill the windows in the sides, and the list says so/.exec(wp.next);
    assert(small, "lesson 7's next step changed: adapt this test");
    const pitch7 = said(/var \$pitch = ([\d.]+)/, sol7, "lesson 7's solution"), dz7 = said(/var \$dz = ([\d.]+)/, sol7, "lesson 7's solution");
    assert(Math.abs(small[2] / small[1] - dz7 / pitch7) < 0.01, "lesson 7: " + small[2] + " to " + small[1] + " are not the proportions of the solution, " + dz7 + " to " + pitch7);
    const a7 = L.grade(wp, study(sol7.replace("var $pitch = 1 ", "var $pitch = " + small[1] + " ").replace("var $dz = 0.354", "var $dz = " + small[2])));
    assert(a7.steps[0].ok && a7.steps[1].ok && a7.steps[2].ok && !a7.steps[3].ok, "lesson 7's next step: only the line on the open lattice should fail: " + a7.steps.map((q) => (q.ok ? "[x] " : "[ ] ") + q.text).join(" | "));
    // where the text says that crossing rods still hold: their net doses add up between two layers
    assert(/Crossing rods add their net doses, and here they still hold at a distance of about 0\.6 µm/.test(wp.physics) && 0.6 > k7.height + 0.05, "lesson 7 no longer says that the net doses of crossing rods add");
    // lesson 10's next step: the times and what is left are the simulator's, and the overlap is wider only without the interface finder
    const s10 = study(sw.solution), segs = s10.job.segments, x10 = (segs[0].b[0] + segs[1].a[0]) / 2;
    const gap10 = (segs[1].t0 + Math.abs(x10 - segs[1].a[0]) / segs[1].speed) - (segs[0].t0 + Math.abs(x10 - segs[0].a[0]) / segs[0].speed);
    const t10 = said(/lie between the two exposures, ([\d.]+) s in this model/, sw.next, "lesson 10's time with the interface finder");
    const p10 = said(/only the stage move lies between them, ([\d.]+) s: /, sw.next, "lesson 10's time without it"), k10 = said(/ s: ([\d.]+) % is left/, sw.next, "lesson 10's share left");
    assert(Math.abs(t10 - gap10) <= 0.051 && M.memoryAfter(1, gap10) < 0.005 && /almost nothing of the first exposure/.test(sw.next), "lesson 10 says " + t10 + " s with almost nothing left; the plan gives " + gap10.toFixed(3) + " s, " + (100 * M.memoryAfter(1, gap10)).toFixed(3) + " %");
    const plain10 = gap10 - Sim.machine.interfaceSeconds;
    assert(Math.abs(p10 - plain10) <= 0.051 && Math.abs(k10 - 100 * M.memoryAfter(1, plain10)) <= 0.5, "lesson 10 says " + p10 + " s and " + k10 + " % without the interface finder; the model gives " + plain10.toFixed(3) + " s and " + (100 * M.memoryAfter(1, plain10)).toFixed(1) + " %");
    const halfWidth = (k) => { let y = 0; while (M.optics.lineNetAt(r50, q50, y, 0) * (1 + k) >= 1) y += 0.0005; return y; };
    assert(halfWidth(M.memoryAfter(1, plain10)) > halfWidth(0) + 0.003 && halfWidth(M.memoryAfter(1, gap10)) - halfWidth(0) < 0.0006, "lesson 10 says only the overlap without the interface finder comes out wider, the closed form disagrees");
    ok("node: hints name the model's sizes (" + [w4, h7].join(", ") + " µm); lesson 4 names the memory time (" + tm + " ms) and its answer is " + (d - m4).toFixed(3) + " µm above the smallest spacing " + m4.toFixed(3) + " µm (one line " + one.toFixed(3) + ", with Wait 1 " + m1.toFixed(3) + (finer ? "; its gap shows only in the finer field of the page, not yet in the one L.begin makes" : "") + "); lessons 6, 7 and 10 hold");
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
    const bx = L.examples.find((x) => x.id === "block"), bs = L.study(bx.script, bx);
    assert(/this small block hardens solid/.test(bx.note), "the block example no longer says that it hardens solid: adapt this test");
    let inside = 0, soft = 0;
    for (let x = -1.2; x <= 1.2001; x += 0.05) for (let y = -1.2; y <= 1.2001; y += 0.05) for (let z = 0; z <= 1.2001; z += 0.05) { inside++; if (bs.field.sample(x, y, z) < 1) soft++; }
    assert(bs.fine && soft === 0, "the block example says it hardens solid, but " + soft + " of " + inside + " samples inside it stay below 1");
    // an empty job, an error, and a large job must not throw
    L.study(""); L.study("Nonsense 1 2\n");
    const big = L.study("LaserPower 50\nScanSpeed 10000\nvar $i = 0\nfor $i = 0 to 400\n  -90 $i 0.2\n  90 $i 0.2\n  Write\nend\n");
    assert(big.done && big.strokes.length === 401, "the large job was not studied");
    ok("node: " + L.examples.length + " practice pieces run; empty, broken and large jobs are studied without throwing");
  } catch (e) { bad("node: practice pieces and odd jobs", e.message); }
  try {   // the menu of free play: four practice pieces from the lessons, everything else from DLWGroup
    assert(L.examples.map((x) => x.id).join() === "dose-series,merge,block,dots", "the practice pieces are " + L.examples.map((x) => x.id).join());
    assert(GROUP.list.length >= 1 && FIRST && FIRST.id === "honeycomb-block", "the list of the group holds no honeycomb-block, which the first visit opens");
    const ids = GROUP.list.map((x) => x.id), names = Object.keys(GROUP.aliases);
    L.examples.forEach((x) => assert(!ids.includes(x.id) && !names.includes(x.id), "the id " + x.id + " stands in both lists: a link to it has two meanings"));
    // a link to an example that was taken out leads to the structure that took its place
    ["woodpile", "helix", "wg-bend", "wg-row", "wg-helix", "wg-honeycomb", "wg-block"].forEach((id) => assert(GROUP.get(id) && ids.includes(GROUP.get(id).id), "a link to the old example " + id + " leads nowhere"));
    ok("node: the menu of free play: four practice pieces and " + ids.length + " structures of the group, no id twice, and the old links lead to one of them");
  } catch (e) { bad("node: the menu of free play", e.message); }
  studyChecks();
  basicsChecks();
}

/* ---- 1a. the basics: the dip-in machine and its header, lines that fit the editor, checks with one
        condition each (an item that cannot be judged yet is pending), and texts that say what the model shows ---- */
const basic = (id) => L.tracks[0].lessons.find((l) => l.id === id);
const STAPLE = (s) => variant(s, [["-3 0 2\n3 0 2\nWrite\n", "-3 0 0\n-3 0 2\n3 0 2\n3 0 0\nWrite\n"]]);
// one single helix that stands on one point: what lesson 8 built before
const ONE_HELIX = "InvertZAxis 1\nFindInterfaceAt 0\nLaserPower 50\nScanSpeed 10000\nvar $a = 0\nvar $x = 0\nvar $y = 0\nvar $z = 0\nvar $i = 0\nfor $i = 0 to 144\n  set $a = $i * 0.13089969\n  set $x = 2 * cos($a)\n  set $y = 2 * sin($a)\n  set $z = 0.1 + $i * 0.03125\n  $x $y $z\nend\nWrite\n";
// [lesson, what is wrong, from, pairs of text or a function, what an open item must say, what else must hold for the items q (and the study)]
// the surface of "curves" as one long spiral per layer, with n points per turn; last: a closed ring around it
const SPIRAL = (n, last) => (s) => { const at = s.indexOf("% ring after ring"); assert(at > 0 && s.includes("$n = 48"), "adapt this test");
  const ring = (r) => "    set $x = $r * cos($a)\n    set $y = $r * sin($a)\n    $x $y $z\n  end\n";
  return s.slice(0, at).replace("$n = 48", "$n = " + n) + "for $l = 0 to 4\n  for $i = 0 to 25 * $n\n    set $r = 0.1 + 0.2 * $i / $n\n    set $a = 2 * $pi * $r / $wave\n    set $top = $mid - $high / 2 * sin($a)\n    set $z = 0.1 + ($top - 0.1) * $l / 4\n    set $a = 2 * $pi * mod($i, $n) / $n\n" + ring() +
    (last ? "  for $i = 0 to $n\n    set $a = 2 * $pi * $i / $n\n" + ring() : "") + "  Write\nend\n"; };
const BASICS_WRONG = [
  ["line", "five points and one Write", "starter", (s) => s + "-3 1 0.2\n0 2.5 0.2\n3 1 0.2\nWrite\n", /two trajectories are needed: now one, with 5 points/, (q) => q[0].ok && q[2].ok && !q[2].pending],
  ["line", "two lines without a corner", "starter", (s) => s + "Write\n-3 1 0.2\n3 1 0.2\nWrite\n", /now none has more than two points/, (q) => q[0].ok && q[2].ok],
  // three points on one straight line are no corner, and neither is a turn of five degrees
  ["line", "three points in one straight line", "starter", (s) => s + "Write\n-3 1 0.2\n0 1 0.2\n3 1 0.2\nWrite\n", /A second trajectory with a corner: three or more points, not in one line \(now its points lie in one straight line, or nearly: move the middle point further to one side\)/, (q) => q[0].ok && q[2].ok],
  ["line", "a turn of five degrees", "starter", (s) => s + "Write\n-3 1 0.2\n0 1 0.2\n3 1.26 0.2\nWrite\n", /now its points lie in one straight line, or nearly/, (q) => q[0].ok && q[2].ok],
  ["line", "the first line written at z = 1", "solution", [["-3 0 0.2\n3 0 0.2\n", "-3 0 1\n3 0 1\n"]], /stays on the glass \(now 1 washes away\)/, (q) => q[0].ok && q[1].ok],
  ["threshold", "steps of ten percent from 30", "starter", [["40 + $i * 10", "30 + $i * 10"]], /between 30 % and 40 % \(too wide a step\)/, (q) => q[1].ok && !q[2].pending],
  ["speed", "both lines at one speed and one power", "solution", [["ScanSpeed 20000", "ScanSpeed 10000"], ["LaserPower 65.9", "LaserPower 50"]], /now both at one speed/, (q) => q[1].ok && q[2].ok && /Equal width: 198 nm and 198 nm$/.test(q[2].text)],
  ["speed", "the fast line below the threshold", "starter", [["LaserPower 50\nScanSpeed 20000", "LaserPower 40\nScanSpeed 20000"]], /now one does not harden/, (q) => q[0].ok && q[2].pending && !q[2].ok],
  ["proximity", "a third line", "solution", (s) => s + "-3 1 0.2\n3 1 0.2\nWrite\n", /both above the threshold \(now 3 straight level lines\)/, (q) => q[1].pending && q[2].pending],
  ["proximity", "the second line across the first", "solution", [["set $y = -$d / 2\n-3 $y 0.2\n3 $y 0.2", "set $y = -$d / 2\n-3 $y 0.2\n3 1 0.2"]], /now they are not parallel/, (q) => q[1].pending && q[2].pending],
  ["proximity", "the second line below the threshold", "solution", [["set $y = -$d / 2\n", "set $y = -$d / 2\nLaserPower 30\n"]], /both above the threshold \(now one does not harden\)/, (q) => q[1].pending && q[2].pending],
  ["proximity", "the lines 0.5 µm apart", "solution", [["$d = 0.26", "$d = 0.5"]], /The smallest such spacing: at 0\.5 µm there is still room, go closer/, (q) => q[0].ok && q[1].ok && !q[2].pending],
  ["support", "posts that end 1 µm short of the bar", "solution", [["-2.5 0 2\n", "-2.5 0 1\n"], ["2.5 0 0\n2.5 0 2\n", "2.5 0 0\n2.5 0 1\n"]], /The bar stays \(now it washes away\).*now 1 loose part/, (q) => q[0].ok && q[1].ok && q[4].ok],
  ["support", "the bar laid on the glass", "starter", [["-3 0 2\n3 0 2\n", "-3 0 0.2\n3 0 0.2\n"]], /A level bar at least 4 µm long, 1\.5 µm or more above the glass/, (q) => q[1].pending && q[2].pending && q[3].ok],
  ["support", "too much power", "solution", [["LaserPower 50", "LaserPower 90"]], /No line is over-exposed/, (q) => q[0].ok && q[1].ok],
  // the order of writing is a line of its own; everything else is ticked for a bar that is written first
  ["support", "the posts typed below the bar, as hints 1 and 2 alone would have it", "starter", (s) => s + "-2.5 0 0\n-2.5 0 2\nWrite\n2.5 0 0\n2.5 0 2\nWrite\n", /^What carries is written before what is carried \(now the bar is written before anything holds it: on the machine it would drift away in the liquid\. The simulator does not show that\)$/, (q) => q.length === 6 && q.slice(0, 5).every((k) => k.ok) && !q[5].pending],
  ["support", "one trajectory that begins with the bar and ends with its post", "starter", [["-3 0 2\n3 0 2\nWrite\n", "3 0 2\n-3 0 2\n-3 0 0\nWrite\n"]], /^What carries is written before what is carried \(now the bar is written before anything holds it/, (q) => q.slice(0, 5).every((k) => k.ok)],
  ["support", "the bar first, then a wall of lines under it", "starter", (s) => s + "var $z = 0\nfor $z = 0.1 to 1.8 step 0.3\n  -1 0 $z\n  1 0 $z\n  Write\nend\n", /^What carries is written before what is carried \(now the bar is written before anything holds it/, (q) => q.slice(0, 5).every((k) => k.ok)],
  ["loop", "Write after the loop", "solution", [["  Write\nend\n", "end\nWrite\n"]], /one trajectory has 20 points: Write stands outside the loop/, (q) => q[0].ok && q[2].pending && q[3].pending],
  ["loop", "a period of 1 µm", "solution", [["$period = 0.5 ", "$period = 1 "]], /0\.5 µm or less \(now 1 µm\)/, (q) => q[1].ok && q[3].ok && q[4].ok],
  ["loop", "a period of one line width", "solution", [["$period = 0.5 ", "$period = 0.17 "]], /they grow together/, (q) => q[1].ok && q[2].ok],
  // where the condition "without the lines growing together" begins to bite, as hint 3 says
  ["loop", "a period of 0.22 µm", "solution", [["$period = 0.5 ", "$period = 0.22 "]], /^Gaps are left between the lines \(now the net dose between two lines is 1\.\d+ × the threshold: they grow together\)$/, (q) => q[1].ok && q[2].ok && q[4].ok],
  ["woodpile", "layers 0.65 µm apart", "solution", [["$dz = 0.354", "$dz = 0.65 "]], /^All layers stay on the glass \(now \d+ of 40 rods wash away or do not harden\)$/],
  ["woodpile", "no half shift: only a stack of crossed rods", "solution", [["set $c = $c + $pitch / 2", "set $c = $c"]], /^A woodpile: every second pair of layers is shifted by half the distance of the rods \(now layer 3 lies exactly above layer 1\)$/],
  ["woodpile", "every second layer shifted, not every second pair", "solution", [["mod($l, 4) >= 2", "mod($l, 2) == 1"]], /\(now layer 3 lies exactly above layer 1\)$/],
  ["woodpile", "shifted by a quarter", "solution", [["$c + $pitch / 2", "$c + $pitch / 4"]], /\(now layer 3 is shifted against layer 1 by 0\.25 µm; half the distance is 0\.5 µm\)$/],
  ["woodpile", "each pair a quarter further: the pattern never comes back", "solution", [["    if mod($l, 4) >= 2\n      set $c = $c + $pitch / 2\n    end", "    set $c = $c + floor($l / 2) * $pitch / 4"]], /now layer 3 is shifted against layer 1 by 0\.25 µm/],
  ["woodpile", "six layers", "solution", [["$layers = 8", "$layers = 6"]], /^Eight or more layers of parallel rods, each layer across the one before \(now 6 layers\)$/],
  ["woodpile", "layers 0.15 µm apart: the windows close", "solution", [["$dz = 0.354", "$dz = 0.15 "]], /^The lattice is open: \d+ of 232 holes between the rods are free of polymer$/],
  ["woodpile", "too much power", "solution", [["LaserPower 46", "LaserPower 90"]], /Nothing is over-exposed/],
  // 6 nm apart is refused, and the number printed is the one that is judged
  ["speed", "the fast line 6 nm thinner", "solution", [["LaserPower 65.9", "LaserPower 64.6"]], /^Equal width: 198 nm and 192 nm \(6 nm apart\)$/, (q) => q[0].ok && q[1].ok],
  ["curves", "sixteen points per turn", "solution", [["$n = 48", "$n = 16"]], /^The rings are round: the edge is equally far from the middle all round, to 0\.05 µm \(now to 0\.07 µm: raise the number of points\)$/],
  // more points do not close a spiral: its edge moves out by one ring per turn, however many there are
  ["curves", "one long spiral in place of rings", "solution", SPIRAL(48), /^The rings are round: the edge is equally far from the middle all round, to 0\.05 µm \(now to 0\.2 µm: this is one long spiral, its edge moves outwards all the way round\. Close every ring, or write one last ring around it\)$/, (q) => q[1].ok && q[2].ok],
  ["curves", "a spiral with 24 points per turn", "solution", SPIRAL(24), /: this is one long spiral, /, (q) => q[1].ok],
  ["curves", "eight points per turn", "solution", [["$n = 48", "$n = 8"]], /\(now to 0\.3\d? µm: raise the number of points\)$/],
  ["curves", "round, but flat", "solution", [["$high / 2 * sin($a)", "0"]], /^The height is a sine of the radius: 4 µm from top to top, 1\.2 µm from valley to top \(now the surface is flat, 1\.7 µm high\)$/],
  ["curves", "the sine without 2 pi", "solution", [["set $a = 2 * $pi * $r / $wave", "set $a = $r / $wave"]], /valley to top \(now (?!4 µm)[\d.]+ µm from top to top/],
  ["curves", "the sine without the wave length", "solution", [["set $a = 2 * $pi * $r / $wave", "set $a = 2 * $pi * $r"]], /^The height is a sine of the radius: 4 µm from top to top, 1\.2 µm from valley to top \(now /],
  ["curves", "twice the height", "solution", [["$high / 2", "$high"]], /\(now 4 µm from top to top and 2\.[34] µm from valley to top\)$/],
  ["curves", "waves of 2 µm, as its next step says", "solution", [["$wave = 4 ", "$wave = 2 "]], /\(now 2 µm from top to top and 1\.\d µm from valley to top\)$/],
  ["curves", "the sine along the angle, not along the radius", "solution", [["      $x $y $z\n", "      set $z = 0.1 + ($mid - 0.1) * $l / 4\n      set $z = $z + 0.15 * $l * sin(3 * $a)\n      $x $y $z\n"]], /now the height changes along one and the same ring, by up to 1\.\d µm\)$/],
  ["curves", "one ring only", "solution", [["for $r = 0.1 to 5 step 0.2", "for $r = 4.9 to 4.9 step 0.2"]], /The height is a sine of the radius/],
  ["curves", "written 1 µm above the glass", "solution", [["set $z = 0.1 + ($top - 0.1)", "set $z = 1 + ($top - 0.1)"]], /It stands on the glass, and all of it stays/],
  ["curves", "one single helix, not a surface", "solution", () => ONE_HELIX, /The rings are round.*The height is a sine of the radius/],
  // the label is part of "nothing is over-exposed"
  ["array", "the label written at 100 %", "solution", [["TextLaserPower 50", "TextLaserPower 100"]], /^Everything lies inside the writing field and nothing is over-exposed \(now the label is over-exposed: lower TextLaserPower\)$/, (q) => q.slice(0, 4).every((k) => k.ok)],
  ["array", "a row of the test written at 95 %", "solution", [["TextLaserPower 50", "TextLaserPower 50\nLaserPower 95\n-1 -3 0.2\n1 -3 0.2\nWrite"]], /nothing is over-exposed \(now a line is over-exposed\)$/, (q) => q[3].ok],
  ["stitching", "three pieces that only touch", "solution", [["-51 0 0.2", "-50 0 0.2"], ["51 0 0.2", "50 0 0.2"]], /overlap by 2 µm or more \(now 0 µm\)/, (q) => q[0].ok && q[1].ok && q[2].ok],
  ["stitching", "three pieces with gaps", "solution", [["-51 0 0.2", "-45 0 0.2"], ["51 0 0.2", "45 0 0.2"]], /with a gap\).*now a gap of 10 µm/, (q) => q[0].ok && q[1].ok],
  ["sweep", "steps of half a percent below the limit", "solution", [["$first = 25\n", "$first = 35\n"], ["$step = 5\n", "$step = 0.5\n"]], /now 0 of 6 solid;.*go on to more power/, (q) => q[0].ok && /now 6: 35, 35\.5, 36, 36\.5, 37, 37\.5 %/.test(q[0].text) && q[1].ok && q[2].ok && q[4].ok],
  ["zdrive", "steps towards the glass, and back at the end", "solution", [["AddZDrivePosition $slice", "AddZDrivePosition -$slice"], ["-$layers * $slice", "$layers * $slice"]], /the steps lead into the glass/, (q) => q[2].ok && q[3].pending && !q[3].ok],
];
const BASICS_RIGHT = [
  ["line", "the corner first, then the line", "solution", (s) => { const a = s.indexOf("-3 0 0.2"), b = s.indexOf("% three points"); assert(a > 0 && b > a, "adapt this test"); return s.slice(0, a) + s.slice(b) + s.slice(a, b); }],
  ["threshold", "steps of a quarter percent", "solution", [["30 + $i * 2", "34.5 + $i * 0.25"]]],
  ["support", "post, bar and post in one trajectory", "starter", STAPLE],
  ["support", "the bar on three posts", "solution", [["2.5 0 0\n2.5 0 2\nWrite\n", "2.5 0 0\n2.5 0 2\nWrite\n0 0 0\n0 0 2\nWrite\n"]]],
  // one post that stands already holds the bar while it is written; what comes later may come later
  ["support", "one post before the bar and one after it", "starter", [["-3 0 2\n3 0 2\nWrite\n", "-2.5 0 0\n-2.5 0 2\nWrite\n-3 0 2\n3 0 2\nWrite\n2.5 0 0\n2.5 0 2\nWrite\n"]]],
  ["support", "a third post written after the bar", "solution", (s) => s + "0 0 0\n0 0 2\nWrite\n"],
  // a turn of 15 degrees is a corner
  ["line", "a corner of 15 degrees", "starter", (s) => s + "Write\n-3 1 0.2\n0 1 0.2\n3 1.8 0.2\nWrite\n"],
  // 198 nm and 193 nm are 5 nm apart as the list prints them, and the goal says "to within 5 nm"
  ["speed", "the fast line 5 nm thinner", "solution", [["LaserPower 65.9", "LaserPower 64.7"]]],
  // what lesson 6 says about its limit
  ["loop", "a period of 0.24 µm, just above where the lines grow together", "solution", [["$period = 0.5 ", "$period = 0.24 "]]],
  ["woodpile", "layers 0.6 µm apart, as its text says", "solution", [["$dz = 0.354", "$dz = 0.6  "]]],
  ["woodpile", "shifted the other way", "solution", [["$c + $pitch / 2", "$c - $pitch / 2"]]],
  ["curves", "24 points per turn", "solution", [["$n = 48", "$n = 24"]]],
  ["curves", "a spiral with one last ring around it", "solution", SPIRAL(48, true)],
  ["curves", "the wave begins with a cosine", "solution", [["$high / 2 * sin($a)", "$high / 2 * cos($a)"]]],
  ["curves", "the wave upside down", "solution", [["$mid - $high", "$mid + $high"]]],
  ["loop", "twelve lines, counted from the first", "solution", [["$lines = 10", "$lines = 12"], ["$y0 + $i * $period", "$i * $period - 2.75"]]],
  ["loop", "mirrored with a minus before the variable", "solution", [["  -3 $y 0.2\n  3 $y 0.2\n", "  -$x $y 0.2\n  $x $y 0.2\n"], ["var $y = 0", "var $y = 0\nvar $x = 3"]]],
  ["stitching", "four pieces of 77 µm", "solution", [["MoveStageX -100", "MoveStageX -112.5"], ["for $i = 0 to 2", "for $i = 0 to 3"], ["-51 0 0.2", "-38.5 0 0.2"], ["51 0 0.2", "38.5 0 0.2"], ["MoveStageX 100", "MoveStageX 75"]]],
];
// what the hints of lessons 1 to 10 say, typed into the starter (lessons 11 and 12: BASE_HINTS)
const BASICS_HINTS = {
  line: (s) => variant(s, [["\n3 0 0.2\n", "\n3 0 0.2\nWrite\n"]]) + "-3 1 0.2\n0 2.5 0.2\n3 1 0.2\nWrite\n",
  threshold: [["40 + $i * 10", "30 + $i * 2"]],
  speed: [["LaserPower 50\nScanSpeed 20000", "LaserPower 65.9\nScanSpeed 20000"]],
  proximity: [["$d = 0.15", "$d = 0.26"]],
  support: [["\n-3 0 2\n", "\n-2.5 0 0\n-2.5 0 2\nWrite\n2.5 0 0\n2.5 0 2\nWrite\n-3 0 2\n"]],
  loop: (s) => { const i = s.indexOf("-3 -1 0.2"); assert(i > 0, "adapt this test"); return s.slice(0, i) + "var $period = 0.5\nvar $y = 0\nvar $i = 0\nfor $i = 0 to 9\n  set $y = $i * $period\n  -3 $y 0.2\n  3 $y 0.2\n  Write\nend\n"; },
  woodpile: [["$dz = 1.1 ", "$dz = 0.35 "], ["    set $c = ($i - 2) * $pitch\n", "    set $c = ($i - 2) * $pitch\nif mod($l, 4) >= 2\nset $c = $c + $pitch / 2\nend\n"]],
  curves: [["$n = 8 ", "$n = 48 "], ["  set $top = $mid\n", "set $top = $mid - 0.6 * sin(2 * $pi * $r / $wave)\n"]],
  array: (s) => variant(s, [["\nXOffset 0\nYOffset 0\n", "\nvar $speed = 0\nvar $j = 0\nTextPositionX -2\nTextPositionY -5\nTextPositionZ 0.1\nTextFontSize 2\nTextLaserPower 50\nTextScanSpeed 10000\nWriteText \"P30-60\"\nYOffset 0\nfor $j = 0 to 2\n  set $speed = 5000 * pow(2, $j)\n  ScanSpeed $speed\n  XOffset 0\n"]]) + "  AddYOffset 4\nend\n",
  stitching: [["-150 0 0.2\n150 0 0.2\nWrite\n", "MoveStageX -100\n-51 0 0.2\n51 0 0.2\nWrite\nMoveStageX 100\n-51 0 0.2\n51 0 0.2\nWrite\nMoveStageX 100\n-51 0 0.2\n51 0 0.2\nWrite\n"]],
};
function basicsChecks() {
  const Sim = require(path.join(ROOT, "assets", "lab", "sim.js")), basics = L.tracks[0].lessons;
  const make = (from, how) => typeof how === "function" ? how(from) : variant(from, how);
  const items = (id, s) => { const l = basic(id), st = L.study(s, l.machine); assert(st.result.ok, id + ": the script has an error: " + JSON.stringify(st.result.problems.filter((p) => p.level === "error")[0])); return { l, st, q: l.check(st), g: L.grade(l, st) }; };
  const open = (q) => q.filter((k) => !k.ok).map((k) => k.text).join(" | ");
  const run = (name, fn) => { try { ok("node: " + name, fn()); } catch (e) { bad("node: " + name, e.message); } };
  const mine = L.examples;
  run("basics: every lesson and every example of the basics is a dip-in job on the 63× dip-in objective with IP-Dip, with InvertZAxis 1 and the interface finder in its header", () => {
    assert(mine.map((x) => x.id).join() === "dose-series,merge,block,dots", "the practice pieces are no longer the four that were there: " + mine.map((x) => x.id).join());
    const scripts = [];
    for (const l of basics) { assert(l.machine.objective === "63x-dill" && l.machine.resist === "ip-dip", "lesson " + l.number + " is made for " + JSON.stringify(l.machine)); scripts.push([l.id + " starter", l.starter, l.machine], [l.id + " solution", l.solution, l.machine]); }
    for (const x of mine) { assert(x.objective === "63x-dill" && x.resist === "ip-dip", "the example " + x.id + " opens on " + x.objective + " with " + x.resist); scripts.push(["example " + x.id, x.script, x]); }
    assert(Sim.objectives["63x-dill"].immersion === "dip-in", "63x-dill is no longer the dip-in objective");
    const allowed = { "line starter": /never followed by Write/, "stitching starter": /outside the scan field/ };
    for (const [name, s, machine] of scripts) {
      const code = s.split("\n").map((t) => t.replace(/%.*$/, "").trim()).filter(Boolean);
      assert(code[0] === "InvertZAxis 1" && code.filter((t) => /^InvertZAxis\b/.test(t)).length === 1, name + ": the first command is not the one InvertZAxis 1 of the header");
      const first = code.findIndex((t) => /^(-?[\d.$]|Write\b|MoveStage|for\b)/.test(t)), find = code.findIndex((t) => /^FindInterfaceAt\b/.test(t));
      assert(find > 0 && find < first, name + ": FindInterfaceAt does not stand in the header, before anything is written");
      const st = L.study(s, machine), loud = st.result.problems.filter((p) => p.level !== "note" && !(allowed[name] && allowed[name].test(p.message)));
      assert(st.result.ok && !loud.length, name + ": " + JSON.stringify(loud[0] || st.result.problems[0]));
      assert(!st.result.problems.some((p) => /InvertZAxis/.test(p.message)), name + " earns a message about InvertZAxis: " + JSON.stringify(st.result.problems.find((p) => /InvertZAxis/.test(p.message))));
      // nothing is written into the glass, except by the block example, which starts 0.3 µm inside it on purpose
      const glass = st.job.findings.filter((f) => /in(side)? the glass|below the interface/.test(f.message || ""));
      assert(name === "example block" ? glass.every((f) => f.level === "note") : !glass.length, name + " writes into the glass: " + JSON.stringify(glass[0]));
    }
    const block = mine.find((x) => x.id === "block").script;
    assert((block.match(/^FindInterfaceAt/gm) || []).length === 1 && /^FindInterfaceAt 0\.3$/m.test(block), "the block example no longer has its one FindInterfaceAt 0.3");
    const words = basics.map((l) => [l.title, l.goal, l.physics, l.next, l.starter, l.solution].concat(l.hints).join(" ")).join(" ") + " " + mine.map((x) => x.title + " " + x.note + " " + x.script).join(" ");
    assert(!/\boil\b/i.test(words), "a text of the basics still speaks of oil");
    assert(/on the machine the part hangs under the glass/.test(basic("line").physics) && /glass-down/.test(basic("line").physics) && /mean away from the glass/.test(basic("line").physics), "lesson 1 no longer says how the picture and the machine differ");
    return scripts.length + " scripts";
  });
  run("basics: no line of a script is longer than the editor shows (41 columns at 1280 px), and no comment behind a command is longer than 20 characters", () => {
    let longest = 0, comment = 0;
    for (const [name, s] of basics.flatMap((l) => [[l.id + " starter", l.starter], [l.id + " solution", l.solution]]).concat(mine.map((x) => ["example " + x.id, x.script]))) s.split("\n").forEach((t, i) => {
      const m = /^\s*[^%\s][^%]*?\s*(%.*)$/.exec(t), c = m ? m[1].length : 0;
      assert(t.length <= 41, name + ", line " + (i + 1) + " has " + t.length + " characters: " + t);
      assert(c <= 20, name + ", line " + (i + 1) + ": the comment behind the command has " + c + " characters; put it on a line of its own: " + t);
      longest = Math.max(longest, t.length); comment = Math.max(comment, c);
    });
    return "longest line " + longest + ", longest comment behind a command " + comment;
  });
  run("basics: an item of a check is ticked, open or pending; a pending one is never ticked, a stored solution has none, and every starter has an open one", () => {
    let pending = 0;
    for (const l of basics) {
      const a = l.check(L.study(l.starter, l.machine)), b = l.check(L.study(l.solution, l.machine));
      for (const q of a.concat(b)) { assert(typeof q.text === "string" && q.text.length > 10, l.id + ": an item without text"); assert(!(q.pending && q.ok), l.id + ": a pending item is ticked: " + q.text); if (q.pending) pending++; }
      assert(b.every((q) => q.ok && !q.pending), l.id + ": the solution leaves an item open or pending");
      assert(a.some((q) => !q.ok && !q.pending), l.id + ": the starter has no open item, only pending ones");
    }
    return pending + " pending items in the twelve starters";
  });
  for (const [id, name, from, how, says, also] of BASICS_WRONG) run(id + ", wrong: " + name, () => {
    const { q, g, st } = items(id, make(basic(id)[from], how));
    assert(!g.pass && q.length, "it passes: " + g.message);
    assert(says.test(open(q)), "the message does not help: " + open(q));
    assert(!also || also(q, st), "the other items are not as they should be: " + q.map((k) => (k.ok ? "[x] " : k.pending ? "[.] " : "[ ] ") + k.text).join(" | "));
  });
  for (const [id, name, from, how] of BASICS_RIGHT) run(id + ", another right way: " + name, () => { const { q, g } = items(id, make(basic(id)[from], how)); assert(g.pass, open(q) || g.message); });
  for (const id of Object.keys(BASICS_HINTS)) run(id + ": following the hints passes", () => { const { q, g } = items(id, make(basic(id).starter, BASICS_HINTS[id])); assert(g.pass, open(q) || g.message); });
  run("lesson 2: the goal sends the learner to the checklist and to Numbers of the job, and the checklist names the two powers with two decimals", () => {
    const l = basic("threshold");
    assert(!/from the report/.test(l.goal) && /read from the checklist between which two powers/.test(l.goal) && /Window under Numbers of the job/.test(l.goal), "the goal: " + l.goal);
    assert(/lesson 6 explains/.test(l.goal), "the goal does not say that the loop is explained later");
    const { q, g } = items("threshold", variant(l.solution, [["30 + $i * 2", "34.5 + $i * 0.25"]]));
    // The two powers are neighbours of the series (0.25 % apart), the model's threshold lies between them, and they are
    // printed with their two decimals. Which pair it is depends on whether a line written exactly at the threshold
    // counts as hardened: "34.75 % and 35 %" if it does, "35 % and 35.25 %" if it does not (the model's choice, sim.js).
    const m = /between ([\d.]+) % and ([\d.]+) %$/.exec(q[2].text), th = Sim.model(l.machine).window(10000).threshold;
    assert(g.pass && m && Math.abs(m[2] - m[1] - 0.25) < 1e-9 && Number(m[1]) <= th + 1e-9 && th <= Number(m[2]) + 1e-9 && /\d\.\d\d %/.test(q[2].text), q[2].text + " (threshold of the model: " + th + " %)");
    return q[2].text;
  });
  run("lesson 3: in the starter the fast line is thinner and stays; the next step names the power and the window the model gives", () => {
    const l = basic("speed"), { st, q } = items("speed", l.starter), [a, b] = st.strokes, M = Sim.model(l.machine);
    assert(/comes out thinner/.test(l.goal), "the goal no longer says that the fast line comes out thinner: adapt this test");
    assert(a.stays === true && b.stays === true && st.dev.stats.washedParts === 0, "a line of the starter washes away: " + JSON.stringify([a.stays, b.stays, st.dev.stats.washedParts]));
    assert(b.width < a.width - 0.05 && b.width > 0.05, "the fast line is not thinner: " + a.width + " and " + b.width);
    assert(q[0].ok && q[1].ok && !q[2].ok && !q[2].pending && /Equal width: 198 nm and 95 nm \(103 nm apart\)/.test(q[2].text), "the starter does not fail on the width alone: " + open(q));
    const m = /you would need about (\d+) %, above the damage limit of (\d+) %: at this speed the window \((\d+) to (\d+) %\) has no room/.exec(l.next);
    assert(m, "the next step of lesson 3 changed: adapt this test");
    const w = M.window(40000), same = M.lineSize(Number(m[1]), 40000).width, ref = M.lineSize(50, 10000).width;
    assert(Math.abs(w.threshold - m[3]) <= 0.5 && Math.abs(w.damage - m[4]) <= 0.5 && m[2] === m[4], "the window at 40 000 µm/s is " + w.threshold.toFixed(1) + " to " + w.damage.toFixed(1) + " %");
    assert(Math.abs(same - ref) < 0.002 && Number(m[1]) > w.damage, "at " + m[1] + " % and 40 000 µm/s a line is " + same.toFixed(4) + " µm wide, the reference " + ref.toFixed(4));
    assert(M.lineSize(w.damage, 40000).width < ref - 0.005 && !/window has closed/.test(l.next), "the window at 40 000 µm/s has room for the reference line after all, or the text still says that it has closed");
    return "fast line " + Math.round(b.width * 1000) + " nm, " + m[1] + " % against a window of " + m[3] + " to " + m[4] + " %";
  });
  run("lesson 5: the pieces of a trajectory are judged, so a bar written in one go with its posts passes, and the starter's open items name what is wrong", () => {
    const l = basic("support"), a = items("support", l.starter).q, b = items("support", STAPLE(l.starter));
    // six items since the order of writing has a line of its own: it waits until the bar stays
    assert(a.length === 6 && a[0].ok && !a[1].ok && !a[1].pending && /The bar stays \(now it washes away\)/.test(a[2].text) && !a[3].ok && /^Nothing washes away \(now the print report says “Nothing stays”: /.test(items("support", l.starter).g.steps[3].text) && a[4].ok, "the starter: " + open(a));
    assert(!a[5].ok && a[5].pending === true && /^What carries is written before what is carried$/.test(a[5].text), "the order of writing is judged for a bar that washes away: " + a[5].text);
    assert(/Write what carries before what is carried/.test(l.physics) && /The simulator does not show that drift/.test(l.physics) && /Put the posts before the bar/.test(l.hints[2]), "lesson 5 no longer states the rule that its last line checks: adapt this test");
    assert(b.st.strokes.length === 1 && b.g.pass && b.st.dev.stats.washedParts === 0, "post, bar and post in one trajectory: " + open(b.q));
    assert(/hangs from it/.test(l.physics) && /path of polymer to the glass/.test(l.physics), "lesson 5 no longer says that the part hangs on the machine");
  });
  run("lesson 6: what holds for the three lines of the starter is ticked; the hints declare the counter and earn no note; a minus before a variable is accepted as the text says", () => {
    const l = basic("loop"), a = items("loop", l.starter).q;
    assert(!a[0].ok && !a[1].ok && /now 3 lines, period 1 µm/.test(a[1].text) && !a[2].ok && !a[2].pending && /now 1 µm/.test(a[2].text), "the starter: " + open(a));
    assert(a[3].ok && /Gaps are left between the lines: the net dose between two lines is 0 × the threshold/.test(a[3].text) && a[4].ok && /Every line hardens and stays on the glass/.test(a[4].text), "what holds for the starter's lines is not ticked: " + a.slice(3).map((k) => (k.ok ? "[x] " : "[ ] ") + k.text).join(" | "));
    assert(/var \$i = 0 {2}\(the counter\)/.test(l.hints[0]), "hint 1 does not declare the counter: " + l.hints[0]);
    const h = items("loop", make(l.starter, BASICS_HINTS.loop));
    const said = h.st.result.problems.filter((k) => !k.routine || /counter/.test(k.message));
    assert(!said.length, "the hints, typed in, earn a message: " + JSON.stringify(said[0]));
    assert(/numbers or variables \(a minus in front is fine\); anything longer is worked out with set first/.test(l.physics), "the text on point lines changed: adapt this test");
    const r = GWL.run("InvertZAxis 1\nGalvoScanMode\nContinuousMode\nLaserPower 50\nScanSpeed 10000\nvar $x = 3\n-$x 0 0.2\n$x 0 0.2\nWrite\n", { machine: { referencePowerMw: 50, fieldDiameter: 200, configuration: "dip-in" } });
    const p = r.events.filter((e) => e.type === "path")[0];
    assert(r.ok && !r.problems.some((k) => k.level === "error" || k.level === "warning") && p && p.points[0][0] === -3 && p.points[1][0] === 3, "a minus before a variable in a point line is not accepted: " + JSON.stringify(r.problems[0]));
    const long = GWL.run("InvertZAxis 1\nLaserPower 50\nScanSpeed 10000\nvar $x = 3\n$x*2 0 0.2\n$x 0 0.2\nWrite\n", { machine: { referencePowerMw: 50, fieldDiameter: 200, configuration: "dip-in" } });
    assert(!long.ok, "a calculation in a point line runs, but the text says that anything longer is worked out with set first");
  });
  // the text on the crystal: it repeats after four layers, layers 3 and 4 stand half a rod distance aside, and the numbers have their sources
  run("lesson 7: the solution is the woodpile of the text: the pattern comes back after four layers, and the second pair stands half a rod distance aside", () => {
    const l = basic("woodpile"), zs = {};
    L.study(l.solution, l.machine).strokes.forEach((k) => { const key = k.z.toFixed(3); (zs[key] = zs[key] || []).push(k); });
    const layers = Object.keys(zs).sort((a, b) => a - b).map((k) => zs[k].map((r) => (Math.abs(r.points[0][1] - r.points[1][1]) < 1e-9 ? r.points[0][1] : r.points[0][0])).sort((a, b) => a - b));
    const shift = (a, b) => { const d = layers[b][0] - layers[a][0]; return Math.abs(d - Math.round(d)); };
    assert(layers.length === 8 && [0, 1, 2, 3].every((i) => shift(i, i + 4) < 1e-6) && [0, 1, 4, 5].every((i) => Math.abs(shift(i, i + 2) - 0.5) < 1e-6), "the layers of lesson 7: " + layers.map((a) => a.join(" ")).join(" | "));
    assert(/It repeats after four layers/.test(l.physics) && /shifted by half the distance of the rods, so each rod lies over a gap/.test(l.physics) && /Without that shift it is only a stack of crossed rods/.test(l.physics), "lesson 7 no longer says what makes a woodpile: " + l.physics);
    assert(/1\.0 µm apart, as in a crystal of 24 layers that was printed in Karlsruhe \(Deubel, von Freymann and others, Nature Materials 3, 444, 2004\)/.test(l.physics) && /J\. Hering, doctoral thesis, 2020, p\. \d+/.test(l.physics), "lesson 7 no longer names where its numbers come from: " + l.physics);
    assert(/var \$pitch = 1 /.test(l.solution), "the rods of lesson 7 are no longer 1.0 µm apart, as the text says");
  });
  run("lesson 8: the surface has the shape its text names, a small copy of the one the group prints, 1 : 2.5", () => {
    const l = basic("curves"), m = /The real one measures (\d+) µm from top to top and (\d+) µm from valley to top \(J\. Hering, doctoral thesis, 2020, p\. 97; Eifler, Hering, von Freymann and Seewig, Optics Express 26, 16609, 2018\)/.exec(l.physics), g = /4 µm from top to top, 1\.2 µm from valley to top/.exec(l.goal);
    assert(m && g && +m[1] === 10 && +m[2] === 3 && /1 : 2\.5/.test(l.physics), "the real size or the scale is gone: " + l.physics);
    assert(/^var \$wave = 4 /m.test(l.solution) && /^var \$high = 1\.2 /m.test(l.solution) && 4 * 2.5 === +m[1] && 1.2 * 2.5 === +m[2], "the solution is not the real surface at 1 : 2.5");
    const q = items("curves", l.solution).q;
    assert(/\(now 4 µm from top to top and 1\.\d µm from valley to top\)$/.test(q[1].text), "the list of the solution: " + q[1].text);
    return q[1].text.replace(/^.*\(now /, "(now ");
  });
  run("lessons 6 and 7: the texts name the limits the model has: lines grow together below about 0.23 µm, crossed rods hold up to about 0.6 µm", () => {
    const lp = basic("loop"), wp = basic("woodpile");
    const m = /stay well apart: the list shows a net dose of 0 between them\. They grow together only when you go on to much smaller periods, at this power below about ([\d.]+) µm/.exec(lp.hints[2]);
    assert(m, "hint 3 of lesson 6 changed: adapt this test");
    // the goal asks for what the list checks, and says where the condition on the gaps begins to matter: at 0.5 µm it cannot fail
    assert(/bring the period down to 0\.5 µm or less\. The list also asks that gaps stay between the lines\. At 0\.5 µm they do, with room to spare\. Then go on to smaller periods/.test(lp.goal) && lp.goal.includes("the lines grow together below about " + m[1] + " µm") && !/without the lines growing together/.test(lp.goal), "the goal of lesson 6: " + lp.goal);
    const at = (v) => items("loop", variant(lp.solution, [["$period = 0.5 ", "$period = " + v + " "]])).q[3];
    assert(/the net dose between two lines is 0 × the threshold$/.test(at("0.5").text) && at("0.5").ok, "at 0.5 µm the list does not show a net dose of 0: " + at("0.5").text);
    assert(at(m[1]).ok && !at((m[1] - 0.01).toFixed(2)).ok, "at " + m[1] + " µm the lines have grown together, or 0.01 µm below they have not");
    const w = /Crossing rods add their net doses, and here they still hold at a distance of about ([\d.]+) µm/.exec(wp.physics);
    assert(w, "the text of lesson 7 changed: adapt this test");
    const dz = (v) => items("woodpile", variant(wp.solution, [["$dz = 0.354", "$dz = " + v + " "]]));
    assert(dz(w[1]).g.pass && !dz((Number(w[1]) + 0.05).toFixed(2)).q[1].ok, "with layers " + w[1] + " µm apart the woodpile does not stay, or 0.05 µm further it still does");
    const tall = /about ([\d.]+) × ([\d.]+) µm at this dose/.exec(wp.physics);
    assert(tall && Number(w[1]) > Number(tall[2]), "the distance named is not more than the height of a line named in the same text");
    return "lines apart from " + m[1] + " µm, layers joined up to " + w[1] + " µm";
  });
  run("lesson 4: the hint names the card as the page titles it", () => {
    const html = fs.readFileSync(path.join(ROOT, "lab", "index.html"), "utf8");
    assert(/<h3 id="chart-h">Dose along a cut<\/h3>/.test(html) && /Cut along/.test(html), "the page no longer has a card titled Dose along a cut: adapt the hint of lesson 4 and this test");
    assert(/^Look at the card Dose along a cut, further down the page, and put the cut across the lines \(Cut along y\)/.test(basic("proximity").hints[0]) && !/Open the Dose chart/.test(basic("proximity").hints[0]), "hint 1 of lesson 4: " + basic("proximity").hints[0]);
  });
  run("lesson 9: the next step asks only what the page shows, and says how labels are placed", () => {
    const l = basic("array");
    assert(!/merged/.test(l.next) && /which fields are empty/.test(l.next) && /TextPositionX and TextPositionY anew before every WriteText/.test(l.next), "the next step: " + l.next);
    const r = GWL.run("InvertZAxis 1\nGalvoScanMode\nContinuousMode\nTextLaserPower 50\nTextScanSpeed 10000\nTextFontSize 2\nTextPositionX -2\nTextPositionY -5\nTextPositionZ 0.1\nWriteText \"A\"\nXOffset 6\nYOffset 4\nWriteText \"A\"\n", { machine: { referencePowerMw: 50, fieldDiameter: 200, configuration: "dip-in" } });
    const t = r.events.filter((e) => e.type === "path" && e.text);
    assert(r.ok && t.length >= 2 && t.length % 2 === 0 && JSON.stringify(t[0].points) === JSON.stringify(t[t.length / 2].points), "XOffset moves text in the simulator, but lesson 9 says that it does not: adapt the text");
    const empty = L.study(l.solution, l.machine).strokes.filter((k) => !k.hardens).length;
    assert(empty > 0, "no field of the solution's array stays empty, but the next step asks which are");
  });
  run("lesson 10: the next step gives the widths of the overlap as the model has them, and says that this page cannot show so small a difference", () => {
    const l = basic("stitching"), M = Sim.model(l.machine), m = /a little wider: about ([\d.]+) µm against ([\d.]+) µm, by the model's formula for a line\. The first overlap lies around x = (-?\d+)\. On a line of 300 µm a difference this small is finer than the picture and the dose field of this page can show/.exec(l.next);
    assert(m, "the next step of lesson 10 changed: adapt this test");
    const st = L.study(l.solution, l.machine), g = st.job.segments, x = (Math.max(g[0].a[0], g[0].b[0]) + Math.min(g[1].a[0], g[1].b[0])) / 2;
    assert(Math.abs(x - m[3]) < 0.5, "the first overlap lies at x = " + x);
    const none = variant(l.solution, [["  FindInterfaceAt 0\n", ""]]), s2 = L.study(none, l.machine);
    assert(/^FindInterfaceAt 0\b/m.test(none) && s2.result.ok, "the finder of the header went with the one of the loop");
    // the model's own answer: a dose field of the overlap alone, fine enough for a line (samples about 14 nm apart)
    const seen = (s) => { const f = Sim.field(s.job, { box: [[x - 2, -0.6, 0], [x + 2, 0.6, 0.9]], maxCells: 1200000, maxSide: 400 }); f.addUntil(Infinity, Infinity); let lo = null, hi = null; for (let y = -0.5; y <= 0.5; y += 0.0005) if (f.sample(x, y, 0.2) >= 1) { if (lo == null) lo = y; hi = y; } return hi - lo; };
    const wide = seen(s2), plain = seen(st);
    assert(Math.abs(M.lineSize(50, 10000).width - plain) < 0.004, "with the finder the overlap is " + plain.toFixed(3) + " µm wide, a line alone " + M.lineSize(50, 10000).width.toFixed(3));
    assert(wide > plain + 0.01 && Math.abs(wide - m[1]) < 0.006 && Math.abs(plain - m[2]) < 0.006, "a fine dose field of the overlap gives " + wide.toFixed(3) + " µm without the finder and " + plain.toFixed(3) + " µm with it; the text says " + m[1] + " and " + m[2]);
    // and the page's own field of this 300 µm job does not resolve a line: when it does, send the learner to "Dose along a cut" again
    assert(st.fine === false && st.field.cell[1] > 0.1, "the page's dose field now resolves the line of lesson 10 (cells " + st.field.cell[1].toFixed(3) + " µm across): its next step may say where the wider overlap can be seen");
    return "a fine dose field of the overlap: " + wide.toFixed(3) + " µm against " + plain.toFixed(3) + " µm; the page's field has cells of " + st.field.cell[1].toFixed(2) + " µm across the line";
  });
  run("lesson 10: hints 1 to 3, typed in, earn the note on the interface that hint 4 explains; with the finder before each piece it is gone", () => {
    const l = basic("stitching"), note = /written without finding the interface again/;
    assert(l.hints.length === 4 && /written without finding the interface again/.test(l.hints[3]) && /FindInterfaceAt 0 {2}before the points of each piece/.test(l.hints[3]), "hint 4 of lesson 10 changed: adapt this test");
    const three = items("stitching", make(l.starter, BASICS_HINTS.stitching)), notes = three.st.result.problems.filter((p) => !p.routine);
    assert(three.g.pass && notes.length >= 1 && notes.every((p) => p.level === "note" && note.test(p.message)), "hints 1 to 3: " + JSON.stringify(notes.map((p) => p.level + ": " + p.message.slice(0, 80))));
    const four = items("stitching", variant(make(l.starter, BASICS_HINTS.stitching), [["\n-51 0 0.2\n", "\nFindInterfaceAt 0\n-51 0 0.2\n"]]));
    assert(four.g.pass && !four.st.result.problems.some((p) => !p.routine), "with the finder before each piece: " + JSON.stringify(four.st.result.problems.filter((p) => !p.routine).map((p) => p.message.slice(0, 80))));
  });
  run("lesson 11: the check says what is measured (solid, not 'stays'), with or without the new fields of tools.series; the half-percent series and the frames are shown with their real numbers", () => {
    const l = basic("sweep"), series = L.tools.series;
    assert(/Find and repair both/.test(l.goal) && /in steps of half a percent/.test(l.physics), "the goal or the text on half a percent changed: adapt this test");
    assert(/read from the list which block is the first solid one/.test(l.next) && /The print report lists every fill under “The fills of this job”/.test(l.next) && l.view && l.view.axis === "y" && l.view.z > 0.2 && l.view.z < 0.5, "the next step does not send the learner to the list and the report, or the lesson does not show the two cuts");
    assert(/%\.1f/.test(l.starter) && /%\.1f/.test(l.solution) && l.solution !== l.starter, "the label does not print a decimal, or the solution is the starter");
    assert(/1\.25 × 25 = 31\.25 %/.test(l.hints[0]), "hint 1 no longer names the power of the frames");
    const at = (first, step) => variant(l.solution, [["$first = 25\n", "$first = " + first + "\n"], ["$step = 5\n", "$step = " + step + "\n"]]);
    const now = items("sweep", l.solution).q[3], fine = items("sweep", at(35, 1)).q[3];
    assert(now.ok && /weak blocks stay liquid or come out as separate lines, strong ones are solid \(now 3 of 6 solid: 40, 45, 50 %/.test(now.text) && !/wash away|\bstays?\b/.test(now.text.replace("stay liquid", "")), now.text);
    // the series of the next step finds the limit too. Solid is what the print report calls solid, in every series, and what looks
    // closed only in the level cut is named with the reason why it does not count
    assert(fine.ok, "the series of the next step: " + fine.text);
    let cutOnly = 0;
    for (const [first, step] of [[25, 5], [35, 1], [37.5, 0.5], [30, 2]]) {
      const { st, q } = items("sweep", at(first, step)), item = Sim.inspect(st.job, st.dev).find((x) => x.code === "fills"), m = /\(now (\d) of 6 solid(?:: ([\d., ]+) %)?/.exec(q[3].text);
      assert(item && item.fills.length === 6 && m, "from " + first + " %: the report lists " + (item ? item.fills.length : "no") + " fills; the list says " + q[3].text);
      const solid = item.fills.filter((x) => x.closed).map((x) => x.power).sort((x, y) => x - y);
      assert((m[2] || "") === solid.join(", ") && +m[1] === solid.length, "from " + first + " % in steps of " + step + ": the report calls " + (solid.join(", ") || "none") + " solid, the list " + (m[2] || "none"));
      const looks = series(st).blocks.filter((x) => x.solid && solid.indexOf(x.power) < 0).map((x) => x.power);
      cutOnly += looks.length;
      assert(looks.length ? q[3].text.includes("at " + looks.join(", ") + " % the level cut looks closed, but liquid channels stay between the lines of a layer: the print report lists every fill") : !/looks closed/.test(q[3].text), "from " + first + " %: closed in the level cut only: " + (looks.join() || "none") + "; the list says " + q[3].text);
    }
    assert(cutOnly > 0, "no block looks closed in the level cut alone any more: the words for it in the check and in the next step can go");
    // the same job on the finer field that the page has (about 1.2 million samples, up to 400 a side): it resolves the lines
    const page = (s) => { const st = L.begin(s, l.machine); st.field = Sim.field(st.job, { box: st.job.fieldBox, maxCells: 1200000, maxSide: 400 }); st.fine = st.field.resolved !== false; st.field.addUntil(Infinity, Infinity); return L.finish(st); };
    const sharp = page(l.solution), text = (st) => l.check(st)[3].text;
    assert(sharp.fine === true && L.grade(l, sharp).pass, "on the finer field the solution does not pass, or the field does not resolve its lines: " + text(sharp));
    try {
      // an older tools.series: only "stays" (which means solid)
      L.tools.series = (s) => { const r = series(s); r.blocks.forEach((b) => { if (b.solid != null) b.stays = b.solid; delete b.solid; delete b.stands; }); return r; };
      const old = items("sweep", l.solution);
      assert(old.g.pass && /now 3 of 6 solid: 40, 45, 50 %\)$/.test(old.q[3].text), "with 'stays' alone: " + old.q[3].text);
      assert(/now 3 of 6 solid: 40, 45, 50 %\)$/.test(text(sharp)), "with 'stays' alone, on the finer field: " + text(sharp));
      // the new one: solid, and stands (anything attached). What stands without being solid is named, but only from a field that
      // resolves the lines: a coarse one catches a thin frame in one block and misses it in the next
      L.tools.series = (s) => { const r = series(s); r.blocks.forEach((b) => { const solid = b.solid != null ? b.solid : b.stays; b.solid = solid; b.stays = solid; b.stands = solid || Math.abs(b.power - 35) < 0.01; }); return r; };
      const both = items("sweep", l.solution);
      assert(both.g.pass && (both.st.fine === false ? /now 3 of 6 solid: 40, 45, 50 %\)$/ : /now 3 of 6 solid: 40, 45, 50 %; at 35 % lines or the frame stand, but no solid block\)$/).test(both.q[3].text), "with solid and stands, field " + (both.st.fine === false ? "coarse: " : "fine: ") + both.q[3].text);
      assert(/now 3 of 6 solid: 40, 45, 50 %; at 35 % lines or the frame stand, but no solid block\)$/.test(text(sharp)), "with solid and stands, on the finer field: " + text(sharp));
      // "stays" is not read when "solid" is there
      L.tools.series = (s) => { const r = series(s); r.blocks.forEach((b) => { b.solid = b.solid != null ? b.solid : b.stays; b.stays = true; }); return r; };
      assert(/now 3 of 6 solid/.test(items("sweep", l.solution).q[3].text), "the check reads 'stays' although 'solid' is there");
    } finally { L.tools.series = series; }
    // and with tools.series as it is now: on the finer field nothing that stands is missed between two that are named
    const real = series(sharp).blocks, named = real.map((b) => b.stands === true);
    if (real[0].solid == null) return "tools.series gives only stays";
    assert(named.indexOf(true) >= 0 && named.slice(named.indexOf(true)).every(Boolean), "on the finer field a weaker block stands where a stronger one does not: " + real.map((b) => b.power + (b.stands ? " stands" : " not")).join(", "));
    return "tools.series gives solid and stands; on the finer field of the page: " + text(sharp).replace(/^.*\(now /, "(now ");
  });
  run("lesson 12: the words are those of the picture and of the machine: away from the glass, glass-down in the picture, hanging on the machine", () => {
    const l = basic("zdrive"), text = [l.title, l.goal, l.physics, l.next].concat(l.hints).join(" ");
    assert(!/\b(higher|lower|moves up|lift it|high up)\b/i.test(text), "lesson 12 still says higher, lower or up where it means away from the glass: " + (/[^.]*\b(higher|lower|moves up|lift it|high up)\b[^.]*/i.exec(text) || [""])[0]);
    assert(/a positive step leads away from it/.test(l.physics) && /On the machine the part hangs under the glass, and that way is down, towards the objective/.test(l.physics) && /glass-down/.test(l.physics), "the text on the direction: " + l.physics);
    assert(/stands in the header, before the loop, never in it/.test(l.physics) && (l.starter.match(/^\s*FindInterfaceAt/gm) || []).length === 1, "the finder is not the one of the header");
    assert(/InvertZAxis 0; then x and z count the other way/.test(l.next) && /test the sign on your machine/.test(l.next), "the next step: " + l.next);
    const q = items("zdrive", l.starter).q;
    assert(!q[0].ok && !q[1].ok && q[2].ok && q[3].pending && !q[3].ok, "the starter: the drive never moved, so it is where it started, and a plate is no block to be judged: " + q.map((k) => (k.ok ? "[x] " : k.pending ? "[.] " : "[ ] ") + k.text).join(" | "));
  });
}

/* ---- 1b. the track "Build waveguides", in node: other right ways pass, wrong ways fail with a message that helps ---- */
const track = L.tracks.find((t) => t.id === "waveguides");
const wg = (id) => track.lessons.find((l) => l.id === id);
// the two dose fields a lesson can have: the common one of the page, and the coarser one of before (300 000 samples, at
// most 160 a side) for a lesson named in OLD_FIELD of lessons.js. That list is empty now; wg-cross and wg-stoptip stood in
// it, and what is said about them must hold on both fields. (The upright coupler of wg-bend is 25 µm long: the old field
// is too coarse for its lines, and says so.)
const BOTH_FIELDS = [["the field of before", { maxCells: 300000, maxSide: 160 }], ["the common field", { maxCells: undefined, maxSide: undefined }]];
const onField = (l, script, field) => { const st = L.study(script, Object.assign({}, l.machine, field)); return { st, g: L.grade(l, st) }; };
// the solution (or the starter) of a lesson with some pieces of its text replaced; every piece must be there
function variant(from, pairs) {
  let s = from;
  for (const [a, b] of pairs) { assert(s.includes(a), "the script no longer contains " + JSON.stringify(a) + ": adapt this test"); s = s.split(a).join(b); }
  return s;
}
// the two comment lines at the top of every script of the two building tracks (two, because the editor shows 41 columns)
const WHOSE = /^% Power and speed are simulator values:\n% test every recipe on your machine\.$/m;
// solid cores that stand free in the liquid, one at every place: what three of these lessons built before. The group writes the block around them
const CORES = (at, h) => "InvertZAxis 1\nFindInterfaceAt 0\nLaserPower 50\nScanSpeed 10000\nvar $z = 0\nvar $i = 0\nvar $a = 0\nvar $q = 0\nvar $x = 0\nvar $y = 0\n" + at.map(([x, y]) => "for $z = 0.1 to " + h + " step 0.3\n  for $q = 0 to 2\n    for $i = 0 to 16\n      set $a = $i * 0.392699\n      set $x = " + x + " + 0.13 * $q * cos($a)\n      set $y = " + y + " + 0.13 * $q * sin($a)\n      $x $y $z\n    end\n    Write\n  end\nend\n").join("");
// a script in the parts that these comment lines begin: [before the first, first, second, ..]
const parts = (s, marks) => { const at = marks.map((m) => s.indexOf(m)); at.forEach((i, k) => assert(i > 0 && (!k || i > at[k - 1]), "the script is no longer marked " + marks[k] + ": adapt this test")); return [s.slice(0, at[0])].concat(at.map((i, k) => s.slice(i, k + 1 < at.length ? at[k + 1] : s.length))); };
const GRID = "% ---- the grid, written first.", BLOCK = "% ---- the block, layer by layer";
const BAR_ALONG_Y = "  for $k = 0 to $cols step 2\n";
// [lesson, what is wrong, from, pairs of text or a function, what the open lines must say]
const WRONG = [
  ["wg-line", "lines 0.3 µm apart", "solution", [["$hatch = 0.2", "$hatch = 0.3"]], /do not join/],
  ["wg-line", "two layers only", "solution", [["$layers = 3", "$layers = 2"]], /wide and 0\.\d+ µm high/],
  ["wg-line", "layers 0.8 µm apart", "solution", [["$slice = 0.3", "$slice = 0.8"]], /do not join|away/],
  ["wg-line", "too short", "solution", [["$length = 10", "$length = 6"]], /now 6\.\d µm/],
  ["wg-line", "written 1 µm above the glass", "solution", [["0.1 + $l", "1 + $l"]], /The core stays on the glass, and nothing is over-exposed \(now the print report says “Nothing stays”: /],
  ["wg-line", "too much power", "solution", [["LaserPower 50", "LaserPower 90"]], /lower LaserPower/],
  ["wg-line", "too little power", "solution", [["LaserPower 50", "LaserPower 34"]], /more power/],
  // negative z is in the glass, also in a dip-in job, and the check says so
  ["wg-line", "the layers at negative z", "solution", [["set $z = 0.1 + $l * $slice", "set $z = -0.1 - $l * $slice"]], /15 of 15 lines were written into the glass, at z below 0\. z counts away from the glass, so use positive z/],
  // the bend stands upright: x and z change along it. Lying flat, as chips have their other bends, it is no coupler
  ["wg-bend", "four pieces", "solution", [["$n = 24", "$n = 4"]], /^Smooth: the middle of the core leaves the circle by 0\.05 µm or less \(now 0\.09 µm: more points make shorter pieces\)$/],
  ["wg-bend", "a half circle", "solution", [["$pi / 2 * $p / $n", "$pi * $p / $n"]], /^Behind the arch the core runs down to the glass in one piece, 25 µm from end to end \(now it is interrupted\)$/],
  ["wg-bend", "the angle in degrees", "solution", [["$pi / 2 * $p / $n", "90 * $p / $n"]], /the points do not lie on one circle\. cos and sin count in radians, a quarter circle ends at \$pi \/ 2\)/],
  ["wg-bend", "a radius of 4 µm", "solution", [["$bend = 5 ", "$bend = 4 "]], /^A quarter ring that stands upright on the glass, with a radius of 5 µm \(4\.7 to 5\.3\) \(now (?:3\.99|4) µm\)$/],
  ["wg-bend", "lines 0.4 µm apart", "solution", [["$hatch = 0.2", "$hatch = 0.4"]], /^(?!.*radians).*now the lines do not join: put them closer together/],
  ["wg-bend", "one line in place of five", "solution", [["for $i = 0 to 4", "for $i = 2 to 2"]], /0\.8 to 1\.3 µm thick both ways \(now 0\.\d+ to 1\.\d+ µm and 0\.2\d* µm\)$/],
  ["wg-bend", "the foot 1 µm above the glass", "solution", [["    $x $y 0\n", ""], ["0.5 + $r * sin($a)", "1.5 + $r * sin($a)"], ["0.5 + $o", "1.5 + $o"]], /but its foot does not reach the glass\).*its end does not reach the glass.*“Nothing stays”/],
  ["wg-bend", "the bend lying flat on the glass", "solution", [["    $x $y 0\n", ""], ["      $x $y $z\n    end\n    % the way down", "      $x $z $a\n    end\n    % the way down"], ["      set $a = $pi / 2 * $p / $n\n      set $x = $bend - $r * cos($a)\n      set $z = 0.5 + $r * sin($a)\n", "      set $a = $pi / 2 * $p / $n\n      set $x = $bend - $r * cos($a)\n      set $z = 0.5 + $r * sin($a)\n      set $a = $y + 0.5\n"], ["      set $z = $z + 0.5 + $o\n      $x $y $z\n", "      set $z = $z + 0.5 + $o\n      set $a = $y + 0.5\n      $x $z $a\n"]], /now the core lies flat, only 1(?:\.\d)? µm high: x and z have to change along the bend, not x and y/],
  ["wg-channel", "a square hole", "solution", [["sqrt($d)", "$r"]], /not round/],
  ["wg-channel", "the second part is missing", "solution", [["      $a $y $z\n      $x1 $y $z\n      Write\n    else", "    else"]], /no closed ring/],
  ["wg-channel", "a solid core in place of the channel", "solution", [["      $x0 $y $z\n      $a $y $z\n      Write\n      set $a = sqrt($d)\n      $a $y $z\n      $x1 $y $z\n      Write\n    else\n      % it passes outside: one part\n      $x0 $y $z\n      $x1 $y $z\n      Write\n", "      set $x = sqrt($d)\n      $a $y $z\n      $x $y $z\n      Write\n"], ["var $y = 0", "var $y = 0\nvar $x = 0"]], /now there is no closed ring of polymer around an empty place/],
  ["wg-channel", "too narrow", "solution", [["$r = 0.5 ", "$r = 0.3 "]], /now 0\.2\d µm/],
  ["wg-channel", "layers too far apart", "solution", [["$slice = 0.3 ", "$slice = 0.7 "]], /away|bubbles/],
  ["wg-channel", "one closed layer in the middle", "solution", [["for $l = 0 to 6", "for $l = 0 to 6\n if $l == 3\n set $r = 0\n else\n set $r = 0.5\n end"]], /polymer/],
  // a channel closed at the top is a room full of liquid itself: the line on the walls waits, without advice on lines and layers
  ["wg-channel", "closed at the top by a whole layer", "solution", [["for $l = 0 to 6", "for $l = 0 to 6\n if $l == 6\n set $r = 0\n else\n set $r = 0.5\n end"]], /now at the top: polymer closes the end\).* \| The polymer around it is solid \(judged when the channel is open: closed, it holds liquid itself\)(?!.*closer together)/],
  // the goal says "in its middle"
  ["wg-channel", "the channel 0.6 µm beside the middle", "solution", [["$r * $r - $y * $y", "$r * $r - ($y - 0.6) * ($y - 0.6)"]], /^One channel in the middle of the block, empty from the glass to the open top \(now it lies 0\.[67] µm beside the middle\)$/],
  // the same distance everywhere is a row, but no chain of pairs. Solid cores in the liquid are the thing itself, not its inverse
  ["wg-row", "all distances the same", "solution", [["$short = 1.42", "$short = 1.55"], ["$long = 1.69", "$long = 1.55"]], /\(now all distances are 1\.55 µm\)$/],
  ["wg-row", "the pairs too wide", "solution", [["$short = 1.42", "$short = 1.5 "]], /^One row of pairs: 1\.42 µm and 1\.69 µm in turn, from middle to middle \(now 1\.5, 1\.69, 1\.5, 1\.69, 1\.5 µm\)$/],
  ["wg-row", "the walls too thin, as its next step says", "solution", [["$short = 1.42", "$short = 1.2 "]], /now at 6 of 6 channels: two channels run together/],
  ["wg-row", "one distance grows from pair to pair", "solution", [["* $pair\n", "* ($pair + 0.1)\n"]], /\(now 1\.42, 1\.79, 1\.42, 1\.79, 1\.42 µm\)$/],
  ["wg-row", "only four channels", "solution", [["for $k = 0 to 5", "for $k = 0 to 3"], ["$mid = $pair + $short / 2", "$mid = ($pair + $short) / 2"]], /\(now 4\)$/],
  ["wg-row", "six solid cores in the liquid, not channels", "solution", ()=>CORES([-3.82,-2.4,-0.71,0.71,2.4,3.82].map(x=>[x,0]),2.2), /now 6 single cores stand there: write the block around them, not the cores/],
  ["wg-honeycomb", "no zigzag", "solution", [["$zig = $spacing / 4", "$zig = 0"]], /now some directions do not fit: check the zigzag/],
  ["wg-honeycomb", "every row starts the same way", "solution", [["mod($k + $m, 2)", "mod($k, 2)"]], /^At most three neighbours, 120 degrees apart \(now a channel has 2 at most\)$/],
  ["wg-honeycomb", "the rows too close", "solution", [["$spacing * 1.5", "$spacing * 1.2"]], /nearest neighbour 1\.65 µm away \(now 1\.1\d to 1\.65 µm\)/],
  ["wg-honeycomb", "spacing 2", "solution", [["$spacing = 1.65", "$spacing = 2   "]], /nearest neighbour 1\.65 µm away \(now 2 µm\)/],
  ["wg-honeycomb", "twelve solid cores in the liquid, not channels", "solution", ()=>{const a=[];for(let m=0;m<3;m++)for(let k=0;k<4;k++)a.push([(k-1.5)*1.4289,(m-1)*2.475+(1-2*((k+m)%2))*0.4125]);return CORES(a.map(([x,y])=>[x.toFixed(4),y.toFixed(4)]),1.9);}, /now 12 single cores stand there: write the block around them, not the cores/],
  // the lean is measured in the middle of every channel at every height: a straight lean is no helix, and neither is another pitch
  ["wg-helix", "half the lean: a pitch of 170 µm", "solution", [["$pitch = 85 ", "$pitch = 170"]], /^They lean by 0\.066 µm per µm of height \(now 0\.03\d µm\)/],
  ["wg-helix", "the numbers of the other set, as its next step says", "solution", [["$spacing = 1.4 ", "$spacing = 1.65"], ["$r = 0.49 ", "$r = 0.37 "], ["$turn = 0.89 ", "$turn = 0.36 "], ["$pitch = 85 ", "$pitch = 72 "]], /now 6 channels, 0\.37 µm and 1\.65 µm.*They lean by 0\.066 µm per µm of height \(now 0\.031 µm\)/],
  ["wg-helix", "the angle in degrees", "solution", [["2 * $pi * $z", "360 * $z"]], /now a channel ends or runs into another one/],
  ["wg-helix", "a straight lean, no part of a circle", "solution", [["$turn * cos($f) - $turn", "0"]], /^They follow the helix: the direction turns by about 4 degrees per µm \(now they lean along a straight line\)$/],
  // the channels then stand 0.89 µm too far along x, and the outer ones are closed by their ring line only
  ["wg-helix", "the cosine without minus $turn", "solution", [["$turn * cos($f) - $turn", "$turn * cos($f)"]], /^The block is one solid piece, with a wall of at least 0\.3 µm outside every channel \(now only 0\.2\d µm: all channels stand too far to one side\. A cosine begins at 1, not at 0: take \$turn away from \$ox\)$/, (q) => q.filter((k) => !k.ok).length === 1],
  // a right helix in a block with a thin edge: the number says that it is too thin, and nothing is said of one side
  ["wg-helix", "the edge of the block too thin", "solution", [["$edge = 0.8\n", "$edge = 0.5\n"]], /^The block is one solid piece, with a wall of at least 0\.3 µm outside every channel \(now only 0\.2\d µm: the edge of the block is thin, make \$edge larger\)$/, (q) => q.filter((k) => !k.ok).length === 1],
  ["wg-helix", "every second row leans the other way", "solution", [["($m - $mc) * $dy + $oy", "($m - $mc) * $dy + (1 - 2 * $m) * $oy"]], /All channels lean together, so the walls between them keep their thickness \(now one leaves the way of the others by 0\.1\d µm\)/],
  // the order of writing: a block begun before its grid would be written into liquid
  ["wg-block", "lifted, but nothing below", "solution", s=>{const p=parts(s,[GRID,BLOCK]);return p[0]+p[2];}, /Everything stays on the glass, and nothing is over-exposed \(now the print report says “Nothing stays”: /],
  // the first hint asks for just this, and then no posts stand there
  ["wg-block", "the first hint alone: lifted, and nothing below", "starter", [["$grid = 0 ", "$grid = 1.6 "]], /^Under the block lie bars in both directions, and a liquid can leave to all four sides \(now nothing stands under the block\) \|/],
  ["wg-block", "only the bars along x, in the air", "solution", [[BAR_ALONG_Y,"  for $k = 9 to $cols step 2\n"]], /“Nothing stays”/],
  ["wg-block", "bars under the channels", "solution", [["set $cy = ($m - $rows / 2) * $dy\n    set $cy = min", "set $cy = ($m - $rows / 2) * $dy + 0.6\n    set $cy = min"]], /^The channels keep their radius of about 0\.37 µm over at least 2 µm of height \(now 0\.\d+ to 0\.\d+ µm over 2\.\d µm: a bar lies under channels 2, 3 and covers a part of the lower end, even where a way out is left beside it\. Put the bars between the channels\)$/],
  ["wg-block", "the grid written after the block", "solution", s=>{const p=parts(s,[GRID,BLOCK]);return p[0]+p[2]+"\n"+p[1];}, /^The grid is written before the block \(now the block is begun before its grid is finished\. On the machine it would be written into liquid and drift away; the simulator does not show that\)$/],
  ["wg-block", "a grid only 0.4 µm high", "solution", [["var $grid = 1.6", "var $grid = 0.4"], ["set $z = 0.1 + $l * 0.25", "set $z = 0.1"], ["$grid / 2 + $l * 0.25", "0.3"]], /open below and above, with a way out at least 0\.3 µm wide and high \(now channels 1, 2, 3, 4: /],
  ["wg-block", "a closed wall around the grid", "solution", [[BLOCK,"for $l = 0 to 5\n set $z = 0.1 + $l * $grid / 6\n $x0 $y0 $z\n $x1 $y0 $z\n $x1 $y1 $z\n $x0 $y1 $z\n $x0 $y0 $z\n Write\nend\n"+BLOCK]], /now channels 1, 2, 3, 4: the space under the block has no way out to the side/],
  ["wg-block", "nine separate posts in place of the bars", "solution", s=>{const p=parts(s,[GRID,BLOCK]);return p[0]+"for $l = 0 to 6\n set $z = 0.1 + $l * 0.25\n for $k = -1 to 1\n for $m = -1 to 1\n for $i = -2 to 2\n set $y = $m * ($y1 - 0.3) + $i * 0.12\n set $a = $k * ($x1 - 0.3) - 0.25\n set $b = $a + 0.5\n $a $y $z\n $b $y $z\n Write\n end\n end\n end\nend\n"+p[2];}, /^Under the block lie bars in both directions, and a liquid can leave to all four sides \(now separate posts stand there: a grid is made of bars that run through from side to side\)$/, (q) => q.filter((k) => !k.ok).length === 1],
  ["wg-block", "too little power", "solution", [["LaserPower 50", "LaserPower 40"]], /bubbles/],
  ["wg-block", "channels too narrow", "solution", [["$r = 0.37 ", "$r = 0.2 "]], /^(?!.*a bar lies under).*now 0\.1\d to 0\.2\d µm/],
  ["wg-block", "one row only", "solution", [["$rows = 2 ", "$rows = 1 "]], /now 2\)/],
  // a plug in the lowest layers, which this lesson asked for before, leaves a channel that no picture from above tells apart
  ["wg-select", "none left out", "solution", [["$miss = 2 ", "$miss = 0 "]], /^Channel 2, and only channel 2, is missing: its place is solid \(now all 6 channels are there\)$/],
  ["wg-select", "channel 5 left out", "solution", [["$miss = 2 ", "$miss = 5 "]], /\(now missing: channel 5\)$/],
  ["wg-select", "shut in two layers only, as a plug", "solution", [["        if $n == $miss\n", "        if $n == $miss and $l < 2\n"], ["      if $n != $miss\n", "      if $n != 99\n"]], /now all 6 channels are there\).*now channel 2: polymer closes the end/],
  ["wg-select", "no mark", "solution", [["    $x $y $z\n    $x0 $y $z\n    Write\n", ""]], /^A mark sticks out at the corner of channel 1 \(now the outline has no mark\)$/],
  ["wg-select", "the mark at the corner of channel 6", "solution", [["set $y = $y0 + $i * 0.15", "set $y = $y1 - $i * 0.15"], ["set $x = $x0 - 0.5", "set $x = $x1 + 0.5"], ["    $x $y $z\n    $x0 $y $z\n", "    $x $y $z\n    $x1 $y $z\n"]], /now it is at the corner with large x and large y/],
  // the common mistake: the cores written on top of the finished block. The dose tells it, not the script
  ["wg-twopower", "the block first and then all cores: the same mistake in another order", "starter", [["  % the cores, once more on top of it\n", "end\nfor $l = 0 to 6\n  set $z = 0.1 + $l * $slice\n"]], /^Every place is written once \(now 2 times as much path lies in the cores as around them: they are written on top of the block\)$/],
  ["wg-twopower", "one power for all, as its next step says", "solution", [["$high = 75", "$high = 45"]], /now the light is the same everywhere/],
  ["wg-twopower", "the powers the wrong way round", "solution", [["$low = 45", "$low = 75"], ["$high = 75", "$high = 45"]], /^At least three cores with more light, 1\.3 µm in radius, 4 µm from one to the next \(now 1, .*not round\)$/],
  ["wg-twopower", "the cores left out", "solution", [["        $b $y $z\n        $a $y $z\n        Write\n", ""]], /now it has 3 channels: the cores are left out instead of written/],
  ["wg-twopower", "the block too weak to close", "solution", [["$low = 45", "$low = 40"]], /now liquid is shut in: the low power does not close the block/],
  ["wg-twopower", "cores that burn", "solution", [["$high = 75", "$high = 90"]], /now a line is: lower LaserPower/],
  ["wg-twopower", "cores 3 µm apart", "solution", [["4 * cos", "3 * cos"]], /2\.98 µm apart\)$/],
  ["wg-twopower", "cores alone, without the block", "solution", [["        $a $y $z\n        $b $y $z\n        Write\n", ""], ["    $a $y $z\n    $x1 $y $z\n    Write\n", ""]], /now there are 3 pieces/],
];
const RIGHT = [
  ["wg-line", "along y instead of x", "solution", [["$x0 $y $z", "$y $x0 $z"], ["$x1 $y $z", "$y $x1 $z"]]],
  ["wg-line", "there and back in one trajectory per layer", "solution", [["    $x0 $y $z\n    $x1 $y $z\n    Write\n  end", "    if mod($i, 2) == 0\n      $x0 $y $z\n      $x1 $y $z\n    else\n      $x1 $y $z\n      $x0 $y $z\n    end\n  end\n  Write"]]],
  ["wg-line", "without any loop", null, "InvertZAxis 1\nLaserPower 50\nScanSpeed 10000\n" + [0.1, 0.4, 0.7].map((z) => [-0.4, -0.2, 0, 0.2, 0.4].map((y) => "-5 " + y + " " + z + "\n5 " + y + " " + z + "\nWrite\n").join("")).join("")],
  ["wg-bend", "an arch of six pieces", "solution", [["$n = 24", "$n = 6"]]],
  ["wg-bend", "along y in place of x", "solution", [["      $x $y $z", "      $y $x $z"], ["    $x $y 0", "    $y $x 0"]]],
  ["wg-channel", "the split made a little larger", "solution", [["$r * $r -", "($r + 0.05) * ($r + 0.05) -"]]],
  // "in its middle" has 0.3 µm of room
  ["wg-channel", "the channel 0.15 µm beside the middle", "solution", [["$r * $r - $y * $y", "$r * $r - ($y - 0.15) * ($y - 0.15)"]]],
  ["wg-row", "the long distance first", "solution", [["floor($k / 2) * $pair", "floor(($k + 1) / 2) * $long"], ["        if mod($k, 2) == 1\n          set $cx = $cx + $short\n        end\n", "        set $cx = $cx + floor($k / 2) * $short\n"]]],
  ["wg-row", "holes a little wider", "solution", [["$r = 0.52", "$r = 0.56"]]],
  ["wg-honeycomb", "larger", "solution", [["$cols = 4 ", "$cols = 6 "]]],
  ["wg-helix", "turning the other way", "solution", [["set $oy = $turn * sin($f)", "set $oy = -$turn * sin($f)"]]],
  ["wg-block", "three by two channels", "solution", [["$cols = 2 ", "$cols = 3 "]]],
  ["wg-block", "four by two channels, as its next step says", "solution", [["$cols = 2 ", "$cols = 4 "]]],
  ["wg-block", "the block of channels.js, on its two-layer grid", null, require(path.join(ROOT, "assets", "lab", "channels.js")).script({ cols: 2, rows: 2, height: 2.4 })],
  ["wg-select", "the ring around channel 2 still written", "solution", [["      if $n != $miss\n", "      if $n != 99\n"]]],
  ["wg-select", "a missing corner as the mark", "solution", [["  for $i = 0 to 2\n    set $y = $y0 + $i * 0.15\n    set $x = $x0 - 0.5\n    $x $y $z\n    $x0 $y $z\n    Write\n  end\n", ""], ["    set $a = $x0\n", "    set $a = $x0\n    if $y < $y0 + 0.45\n      set $a = $x0 + 0.45\n    end\n"]]],
  ["wg-twopower", "less power for the cores", "solution", [["$high = 75", "$high = 60"]]],
  ["wg-twopower", "turned to 40 degrees, as its next step says", "solution", [["4 * cos(3.14159265 / 4)", "4 * cos(3.14159265 / 4.5)\nvar $dy = 4 * sin(3.14159265 / 4.5)"], ["(mod($k, 2) - 0.5) * $dx", "(mod($k, 2) - 0.5) * $dy"]]],
];
// what the last hints say, typed in: a learner who follows them must arrive
const HINTS = {
  "wg-line": [["$hatch = 0.4", "$hatch = 0.2"], ["$lines = 3", "$lines = 5"], ["var $i = 0\n", "var $i = 0\nvar $l = 0\n"], ["for $i = 0 to $lines - 1", "for $l = 0 to 2\nset $z = 0.1 + $l * 0.3\nfor $i = 0 to $lines - 1"], ["  Write\nend", "  Write\nend\nend"]],
  "wg-bend": [["    set $a = $r * 0.7071\n    set $x = $bend - $a\n    set $z = 0.5 + $a\n    $x $y $z\n    set $z = 0.5 + $r\n    $bend $y $z\n", ""], ["    $x $y 0.5\n", "    for $p = 0 to 24\nset $a = $pi / 2 * $p / 24\nset $x = $bend - $r * cos($a)\nset $z = 0.5 + $r * sin($a)\n$x $y $z\nend\n"]],
  "wg-channel": [["    $x0 $y $z\n    $x1 $y $z\n    Write\n", "set $d = $r * $r - $y * $y\nif $d > 0\nset $a = -sqrt($d)\n$x0 $y $z\n$a $y $z\nWrite\nset $a = sqrt($d)\n$a $y $z\n$x1 $y $z\nWrite\nelse\n$x0 $y $z\n$x1 $y $z\nWrite\nend\n"]],
  "wg-row": [["set $cx = ($k - 2.5) * 1.6\n", "set $cx = floor($k / 2) * 3.11\nif mod($k, 2) == 1\nset $cx = $cx + $short\nend\nset $cx = $cx - 3.82\n"]],
  "wg-honeycomb": [["var $dx = $spacing  %", "var $dx = $spacing * sqrt(3) / 2 %"], ["var $dy = $spacing  %", "var $dy = $spacing * 1.5 %"], ["var $zig = 0 ", "var $zig = $spacing / 4 "]],
  "wg-helix": [["var $ox = 0\n", "var $f = 0\nvar $ox = 0\n"], ["  set $ox = 0\n  set $oy = 0\n", "set $f = 2 * $pi * $z / $pitch\nset $oy = $turn * sin($f)\nset $ox = $turn * cos($f) - $turn\n"]],
  "wg-block": [["$grid = 0 ", "$grid = 1.6 "],[BLOCK,"for $l = 0 to 2\nfor $k = 0 to 2 step 2\nfor $i = 0 to 2\nset $z = 0.1 + $l * 0.25\nset $x = ($k - $cols / 2) * $dx + ($i - 1) * 0.12\n$x $y0 $z\n$x $y1 $z\nWrite\nend\nend\nend\nfor $l = 0 to 3\nset $z = 0.8 + $l * 0.25\nfor $m = 0 to 2\nset $cy = ($m - $rows / 2) * $dy\nif $m == 0\nset $cy = $y0 + 0.2\nend\nif $m == 2\nset $cy = $y1 - 0.2\nend\nfor $i = 0 to 2\nset $y = $cy + ($i - 1) * 0.12\n$x0 $y $z\n$x1 $y $z\nWrite\nend\nend\nend\n"+BLOCK]],
  "wg-select": [["  % a ring around", "for $i = 0 to 2\nset $y = $y0 + $i * 0.15\nset $x = $x0 - 0.5\n$x $y $z\n$x0 $y $z\nWrite\nend\n  % a ring around"], ["        if $d > 0", "set $n = $m * $cols + $k + 1\nif $n == 2\nset $d = 0\nend\n        if $d > 0"], ["      for $i = 0 to 24\n", "set $n = $m * $cols + $k + 1\nif $n != 2\n      for $i = 0 to 24\n"], ["        $x $y $z\n      end\n      Write\n", "        $x $y $z\n      end\n      Write\nend\n"]],
  "wg-twopower": s=>{const a=s.indexOf("  % the whole block\n"),b=s.lastIndexOf("end");assert(a>0,"adapt this test");return s.slice(0,a)+"for $j = 0 to 34\nset $y = $j * $hatch - $y1\nset $a = $x0\nfor $k = 0 to 2\nset $cx = ($k - 1) * $dx\nset $cy = (mod($k, 2) - 0.5) * $dx\nset $v = $y - $cy\nset $d = $r * $r - $v * $v\nif $d > 0\nset $b = $cx - sqrt($d)\nLaserPower $low\n$a $y $z\n$b $y $z\nWrite\nset $a = $cx + sqrt($d)\nLaserPower $high\n$b $y $z\n$a $y $z\nWrite\nend\nend\nLaserPower $low\n$a $y $z\n$x1 $y $z\nWrite\nend\n"+s.slice(b);},
};
function waveguideChecks() {
  const study = (id, s) => { const l = wg(id), t = worked(), st = L.study(s, l.machine); const g = L.grade(l, st); return { g, st, ms: worked() - t }; };
  const open = (g) => g.steps.filter((q) => !q.ok).map((q) => q.text).join(" | ") || g.message;
  const slowest = slowestOf();
  const run = (name, fn) => { try { ok("node: " + name, fn()); } catch (e) { bad("node: " + name, e.message); } };
  run("three tracks: the basics, then nine lessons that build waveguides, then the base, each with its own numbers", () => {
    assert(L.tracks.length === 3 && L.tracks[0].id === "basics" && L.tracks[0].lessons.length === 12, "the basics are not the twelve that were there");
    assert(L.tracks[0].lessons.map((l) => l.id).join() === "line,threshold,speed,proximity,support,loop,woodpile,curves,array,stitching,sweep,zdrive", "the basics changed");
    assert(track.lessons.map((l) => l.id).join() === "wg-line,wg-bend,wg-channel,wg-row,wg-honeycomb,wg-helix,wg-block,wg-select,wg-twopower", "the ids of the track changed: modules link to them");
    for (const t of L.tracks) t.lessons.forEach((l, i) => assert(l.number === i + 1 && L.lessons.includes(l), "wrong number of " + l.id));
    const ids = L.lessons.map((l) => l.id);
    assert(new Set(ids).size === ids.length, "an id is used twice");
    track.lessons.forEach((l) => assert(l.needs.length && l.needs.every((n) => ids.indexOf(n) >= 0 && ids.indexOf(n) < ids.indexOf(l.id)), l.id + " needs a lesson that comes later or does not exist"));
    // the key idea, everything but the core, comes before every lesson that uses it
    ["wg-row", "wg-honeycomb", "wg-helix", "wg-block", "wg-select"].forEach((id) => assert(ids.indexOf("wg-channel") < ids.indexOf(id), id + " comes before wg-channel"));
    track.lessons.forEach((l) => assert(l.hints.length >= 3, l.id + " has fewer than three hints"));
  });
  const make = (from, how) => typeof how === "function" ? how(from) : variant(from, how);
  for (const [id, name, from, how, says] of WRONG) run(id + ", wrong: " + name, () => {
    const { g, ms } = study(id, make(wg(id)[from], how)); slowest.took(ms, id + ", " + name, () => study(id, make(wg(id)[from], how)).ms);
    assert(!g.pass && g.steps.length, "it passes, or has an error: " + g.message);
    assert(says.test(open(g)), "the message does not help: " + open(g));
  });
  for (const [id, name, from, pairs] of RIGHT) run(id + ", another right way: " + name, () => {
    const { g, ms } = study(id, from ? make(wg(id)[from], pairs) : pairs); slowest.took(ms, id + ", " + name, () => study(id, from ? make(wg(id)[from], pairs) : pairs).ms);
    assert(g.pass, open(g));
  });
  for (const id of Object.keys(HINTS)) run(id + ": following the hints passes", () => { const { g } = study(id, make(wg(id).starter, HINTS[id])); assert(g.pass, open(g)); });
  run("waveguide lessons: every one is tried with at least four mistakes, one other right way and its own hints", () => {
    track.lessons.forEach((l) => assert(WRONG.filter((w) => w[0] === l.id).length >= 4 && RIGHT.some((r) => r[0] === l.id) && HINTS[l.id], l.id + " is tried too little"));
  });
  run("waveguide lessons: every script uses only commands the reference lists, declares its variables and says that power and speed are the simulator's", () => {
    const known = new Set(GWL.reference.map((r) => r.name.toLowerCase()));
    for (const l of track.lessons) for (const s of [l.starter, l.solution]) {
      const r = GWL.run(s, { machine: { referencePowerMw: 50, fieldDiameter: 200, configuration: "dip-in" } });
      assert(!r.problems.length, l.id + ": " + JSON.stringify(r.problems[0]));
      GWL.tokenize(s).forEach((line) => line.forEach((t) => { if (t.kind === "command" || t.kind === "keyword" || t.kind === "function") assert(known.has(t.text.toLowerCase()), l.id + " uses " + t.text); assert(t.kind !== "unknown", l.id + ": unknown word " + t.text); }));
      assert(WHOSE.test(s), l.id + " does not say whose numbers these are");
    }
    assert(track.lessons.some((l) => /tested on your machine/.test(l.next)), "no text says that a recipe must be tested on the machine");
  });
  // the editor shows about 41 columns and does not wrap, so no line of a script may be cut off
  run("both building tracks: no line of a starter or a solution is longer than 40 characters, and no comment behind a command longer than 20", () => {
    const scripts = [];
    for (const l of L.lessons.filter((q) => q.track !== "basics")) scripts.push([l.id + " starter", l.starter], [l.id + " solution", l.solution]);
    assert(scripts.length === 28, scripts.length + " scripts");
    let lines = 0, longest = 0;
    for (const [name, text] of scripts) text.split("\n").forEach((t, i) => {
      lines++; longest = Math.max(longest, t.length);
      const c = /^(\s*[^%\s"][^%"]*(?:"[^"]*"[^%"]*)*)(%.*)$/.exec(t);
      assert(t.length <= 40, name + ", line " + (i + 1) + " has " + t.length + " characters: " + t);
      assert(!c || c[2].length <= 20, name + ", line " + (i + 1) + ": the comment behind the command has " + (c && c[2].length) + " characters: " + t);
    });
    return lines + " lines, the longest has " + longest + " characters";
  });
  // a real dip-in header, in every script of both tracks
  run("both building tracks: every script sets InvertZAxis 1 and finds the glass with FindInterfaceAt 0 before the first line is written, each with a comment", () => {
    for (const l of L.lessons.filter((q) => q.track !== "basics")) for (const s of [l.starter, l.solution]) {
      const lines = s.split("\n"), inv = lines.indexOf("InvertZAxis 1"), find = lines.indexOf("FindInterfaceAt 0"), first = lines.findIndex((t) => /^\s*Write\s*$/.test(t));
      assert(inv > 0 && find > inv && first > find, l.id + ": the header is not complete");
      assert(/^% Dip-in: z counts away from the glass\.$/.test(lines[inv - 1]) && /^% Find the glass: its surface is z = 0\.$/.test(lines[find - 1]), l.id + ": a header line has no comment");
      const r = L.study(s, l.machine).result;
      assert(r.events.findIndex((e) => e.type === "interface") >= 0 && r.events.findIndex((e) => e.type === "interface") < r.events.findIndex((e) => e.type === "path"), l.id + ": the interface is not found before the first path");
    }
    assert(/more than the piezo reaches \(about 300 µm\), so a real job of that height needs the z-drive of basic lesson 12/.test(wg("wg-block").physics), "wg-block no longer says that the real height needs the z-drive");
    assert(/^In galvo writing the piezo moves the focus along z, and it reaches only about 300 µm/.test(L.lessons.find((q) => q.id === "zdrive").physics) && L.tracks[0].lessons[11].id === "zdrive", "basic lesson 12 no longer says what the piezo reaches");
    // the sizes of the coupler are the paper's, and the way down behind it is named as chosen
    assert(/Its ring has a radius of 5 µm, its way down is 20 µm long, and the core is about 1 µm × 1 µm \(Landowski, Zepp, Wingerter, von Freymann and Widera, APL Photonics 2, 2017, doi 10\.1063\/1\.4994806\)/.test(wg("wg-bend").physics) && /our dip-in job are chosen for the simulator/.test(wg("wg-bend").physics), "wg-bend no longer says where its sizes come from: " + wg("wg-bend").physics);
  });
  // one way of speaking about up and down, and none of it for directions in the plane
  run("both building tracks: the texts speak glass-down, as the pictures are drawn, and keep up and down for z", () => {
    const p = wg("wg-line").physics;
    assert(/on the machine the print hangs under the glass/.test(p) && /glass-down/.test(p) && /below means at the glass, up and above mean away from the glass/.test(p), "lesson 1 of the track does not say how it speaks: " + p);
    for (const l of L.lessons.filter((q) => q.track !== "basics")) {
      const text = [l.goal, l.physics, l.next, l.note || "", l.starter, l.solution].concat(l.hints).join(" ");
      const m = /upside down|from below|hangs from|upper arm|lower arm|moves up|moves down|step up and down|move all channels up|the glass is above/.exec(text);
      assert(!m, l.id + " says \"" + (m && m[0]) + "\"");
    }
  });
  // the limits a check works with stand in its line
  run("both building tracks: a check line that prints a measured number also prints the limits it is judged by", () => {
    const line = (id, i) => { const l = L.lessons.find((q) => q.id === id); return L.grade(l, L.study(l.solution, l.machine)).steps[i].text; };
    const want = [["wg-line", 2, /^0\.8 to 1\.2 µm wide and high, measured above the glass \(now [\d.]+ µm wide and [\d.]+ µm high\)$/], ["wg-bend", 0, /, with a radius of 5 µm \(4\.7 to 5\.3\) \(now 5\.0\d? µm\)$/], ["wg-bend", 2, /, 0\.8 to 1\.3 µm thick both ways \(now 0\.8\d to 1\.1\d? µm and 1(?:\.0\d)? to 1\.\d+ µm\)$/],
      ["wg-row", 2, /^The channels are round, with a radius of 0\.47 to 0\.57 µm \(now 0\.\d+(?: to 0\.\d+)? µm\)$/], ["feet", 1, /, 2 to 3 µm wide and as high as the ring \(now 2\.5 and 2\.5 µm wide, 1\.8 and 1\.8 µm high\)$/],
      ["wg-channel", 2, /^It is round, with a radius of 0\.45 to 0\.55 µm \(now 0\.\d+ µm, round\)$/], ["wg-stoptip", 1, /^One end is a ramp about 4 µm long: 2\.8 to 5 µm on the print \(now 3\.[56] µm\)$/], ["wg-joint", 2, /reaches 0\.1 to 2 µm into it at every height \(now 1\.3 µm\)$/]];
    for (const [id, i, says] of want) assert(says.test(line(id, i)), id + ": " + line(id, i));
    // the ramp of the stop tip's solution, as each dose field measures it: 3.6 µm on the field of before, 3.5 µm on the common one
    const tip = L.lessons.find((q) => q.id === "wg-stoptip"), ramps = BOTH_FIELDS.map((f) => (/\(now ([\d.]+) µm\)$/.exec(onField(tip, tip.solution, f[1]).g.steps[1].text) || [])[1]);
    assert(ramps.join() === "3.6,3.5", "the ramp of the stop tip's solution on the two dose fields: " + ramps.join(" and ") + " µm");
    // lesson 1: a single layer is lower than the 0.56 µm of one line, and the line says why
    const low = study("wg-line", wg("wg-line").starter).g.steps[2].text;
    assert(/0\.3\d µm high: the lowest lines are written at z = 0\.1 µm, and the part of them that lies in the glass does not count\)$/.test(low), low);
  });
  // the search for channels has a budget, so that a large job cannot freeze the page
  run("the channel search has a budget of 8 million samples: every script of the lab stays below it, and a job that is too large gets null at once and a line that says so", () => {
    const T = L.tools; let most = 0, who = "";
    assert(T.hollowBudget === 8e6 && typeof T.hollowCost === "function", "the budget is " + T.hollowBudget);
    const all = L.lessons.filter((q) => q.solution).map((q) => [q.id, q.solution, q.machine]).concat(L.examples.filter((x) => x.script).map((x) => ["example " + x.id, x.script, { objective: x.objective, resist: x.resist }]));
    for (const [name, script, machine] of all) { const c = T.hollowCost(L.study(script, machine)); if (c > most) { most = c; who = name; } }
    assert(most > 0 && most < 0.6 * T.hollowBudget, who + " needs " + most + " samples");
    // a wall 160 µm long: 504 lines, a job that would keep the page busy for seconds
    const wall = "InvertZAxis 1\nFindInterfaceAt 0\nLaserPower 50\nScanSpeed 10000\nvar $y = 0\nvar $z = 0\nfor $z = 0.2 to 18 step 0.3\n  for $y = -4 to 4.1 step 1\n    -80 $y $z\n    80 $y $z\n    Write\n  end\nend\n";
    const st = L.study(wall, wg("wg-channel").machine), t = worked(), h = T.hollow(st), ms = worked() - t;
    assert(st.field && st.strokes.length > 400 && T.hollowCost(st) > 20 * T.hollowBudget, "the wall is no longer a large job: " + T.hollowCost(st) + " samples");
    assert(h === null && ms < 200, "hollow gave " + (h === null ? "null" : "a result") + " after " + ms + " ms");
    const own = wg("wg-channel").check(st), g = L.grade(wg("wg-channel"), st);
    assert(!own[0].ok && /too large for the channel search of this page: \d+ million samples, and it stops at 8\. That is a limit of the page/.test(own[0].text), own[0].text);
    // its lines are too far beyond the dose field of the page too, and the page says that first: the list is not judged
    assert(!g.pass && g.judged === false && g.reason === "coarse" && !g.steps.some((q) => q.ok), "the list of the wall is judged: " + g.steps.map((q) => q.text).join(" | "));
    // the budget can be set for one call, and a study keeps its result
    const small = L.study(wg("wg-channel").solution, wg("wg-channel").machine);
    assert(T.hollow(small, { budget: 1000 }) === null && T.hollow(L.study(wg("wg-channel").solution, wg("wg-channel").machine)).channels.length === 1, "the budget of one call does not hold, or a small block is refused");
    return "largest script: " + who + " with " + (most / 1e6).toFixed(1) + " million samples; the wall: " + (T.hollowCost(st) / 1e6).toFixed(0) + " million, null after " + ms + " ms";
  });
  // lines that cannot be judged yet wait: they are neither ticked nor failed (the check gives pending: true)
  run("both building tracks: a line that cannot be judged yet waits", () => {
    const items = (id, s) => { const l = L.lessons.find((q) => q.id === id); return l.check(L.study(s, l.machine)); };
    const b = items("wg-block", wg("wg-block").starter), s = items("wg-block", wg("wg-block").solution);
    assert(/^The grid is written before the block$/.test(b[5].text) && b[5].pending === true && !b[5].ok && s[5].ok && !s[5].pending, "wg-block: the order of writing is judged before anything lies under the block");
    // the way of the channels: how far they lean is asked when they lean together, and whether they turn when the lean is right
    const h = items("wg-helix", wg("wg-helix").starter), h2 = items("wg-helix", variant(wg("wg-helix").solution, [["$pitch = 85 ", "$pitch = 170"]]));
    assert(h[1].ok && !h[2].ok && !h[2].pending && h[3].pending === true && h2[1].ok && !h2[2].ok && h2[3].pending === true && /^They follow the helix: the direction turns by about 4 degrees per µm$/.test(h2[3].text), "wg-helix: the turning is judged before the lean is right: " + h2.map((q) => q.text).join(" | "));
    // lines that do not join are no core yet: nothing is said about its middle or its way down
    const w = items("wg-bend", variant(wg("wg-bend").solution, [["$hatch = 0.2", "$hatch = 0.4"]]));
    assert(w[1].pending && !w[2].ok && !w[2].pending && w[3].pending, "wg-bend: " + w.map((q) => q.ok ? "x" : q.pending ? "." : "-").join(""));
    // the walls of a block whose channel is closed at the top are not judged by the liquid in that channel
    const shut = items("wg-channel", variant(wg("wg-channel").solution, [["for $l = 0 to 6", "for $l = 0 to 6\n if $l == 6\n set $r = 0\n else\n set $r = 0.5\n end"]]));
    assert(!shut[1].ok && !shut[1].pending && !shut[3].ok && shut[3].pending === true, "wg-channel: " + shut.map((q) => q.ok ? "x" : q.pending ? "." : "-").join(""));
    const c = items("wg-cross", variant(L.lessons.find((q) => q.id === "wg-cross").solution, [["$x -1 $z", "$x -1.6 $z"], ["$x 1 $z", "$x 1.6 $z"]]));
    assert(!c[0].ok && !c[0].pending && c[1].pending && c[2].pending && c[3].pending && !c[4].pending, "wg-cross: " + c.map((q) => q.ok ? "x" : q.pending ? "." : "-").join(""));
    const j = items("wg-joint", variant(L.lessons.find((q) => q.id === "wg-joint").solution, [["$over = 1.3 ", "$over = 5 "]]));
    assert(!j[0].ok && !j[0].pending && j[1].pending && j[2].pending && j[3].pending, "wg-joint: " + j.map((q) => q.ok ? "x" : q.pending ? "." : "-").join(""));
    for (const l of L.lessons.filter((q) => q.track !== "basics")) for (const q of items(l.id, l.solution)) assert(q.ok && !q.pending, l.id + ": a line of the solution waits or fails: " + q.text);
  });
  // what is left of a block has two answers: a closed solid, or anything at all that stays joined to the glass
  run("tools.series: every block says whether it is a closed solid (solid) and whether anything of it stands (stands); stays is the old name of solid", () => {
    const part = (x, hatch, z, power) => "LaserPower " + power + "\nfor $y = -1 to 1.01 step " + hatch + "\n  " + x + " $y " + z + "\n  " + (x + 2) + " $y " + z + "\n  Write\nend\n";
    // a solid block, a grating of lines 0.4 µm apart, one single line, and a block written 2.5 µm above the glass
    const job = "InvertZAxis 1\nFindInterfaceAt 0\nScanSpeed 10000\nvar $y = 0\n" + part(-6, 0.2, 0.2, 50) + part(-1, 0.4, 0.2, 45) + "LaserPower 50\n4 0 0.2\n6 0 0.2\nWrite\n" + part(9, 0.2, 2.5, 50);
    const b = L.tools.series(L.study(job, { objective: "63x-dill", resist: "ip-dip" })).blocks;
    assert(b.length === 4, b.length + " blocks");
    b.forEach((q) => assert(typeof q.solid === "boolean" && typeof q.stands === "boolean" && q.stays === q.solid && (!q.solid || q.stands), "a block lacks an answer: " + JSON.stringify([q.solid, q.stands, q.stays])));
    assert(b.map((q) => (q.solid ? "solid" : "open") + (q.stands ? "+stands" : "+gone")).join() === "solid+stands,open+stands,open+stands,open+gone", "solid block, grating, single line, floating block: " + b.map((q) => [q.solid, q.stands]).join(" | "));
  });
  // a cut through the middle of the ring meets two gaps and shows a block with nothing under it
  // a lesson of the building tracks opens with a level cut that meets its starter, and its hints call the card by its title
  run("both building tracks: the level cut a lesson opens with shows polymer of its starter and of its solution; hints name the card Two cuts through the print", () => {
    const html = fs.readFileSync(path.join(ROOT, "lab", "index.html"), "utf8");
    assert(/<h3 id="sections-h">Two cuts through the print<\/h3>/.test(html), "the page no longer has a card titled Two cuts through the print: adapt the texts and this test");
    let seen = 0;
    for (const l of L.lessons.filter((q) => q.track !== "basics" && q.view)) for (const key of ["starter", "solution"]) {
      const f = L.study(l[key], l.machine).field; let hard = 0;
      for (let j = 0; j < f.dims[1] && !hard; j++) for (let i = 0; i < f.dims[0]; i++) if (f.sample(f.box[0][0] + i * f.cell[0], f.box[0][1] + j * f.cell[1], l.view.z) >= 1) { hard++; break; }
      assert(hard, l.id + ": the level cut at " + l.view.z + " µm is empty for the " + key);
      seen++;
    }
    assert(seen === 28, "only " + seen + " scripts were looked at");
    assert(wg("wg-line").view.z === 0.2 && /Look at the card Two cuts through the print, under the picture: the upright cut shows the core cut across, and the level cut shows it from above, 0\.2 µm above the glass/.test(wg("wg-line").hints[0]), "hint 1 of wg-line: " + wg("wg-line").hints[0]);
    for (const l of L.lessons) for (const t of [l.goal, l.physics, l.next].concat(l.hints)) assert(!/section picture|Dose chart/.test(t || ""), l.id + " names a card that the page does not have: " + t);
    return seen + " scripts";
  });
  run("feet: the upright cut of the lesson runs through both openings, and the level cut lies in the ring", () => {
    const l = L.lessons.find((q) => q.id === "feet"), v = l.view, st = L.study(l.solution, l.machine), a = L.study(l.starter, l.machine);
    const hard = (s, y, z) => s.field.sample(v.at, y, z) >= 1;
    assert(v.axis === "x" && v.z === 1 && hard(a, 4.5, 1) && hard(a, -4.5, 1) && !hard(st, 4.5, 1) && !hard(st, -4.5, 1) && hard(st, 4.5, 3) && hard(st, -4.5, 3), "the cut at x = " + v.at + " does not show the closed ring of the starter and the two openings of the solution");
    return "at x = " + v.at + " µm";
  });
  // the table shows the real reach beside the one of the lesson, and the solution has it
  run("wg-joint: the reach of the second part into the first is the real one at 1 : 10, in the table, the solution, the goal and the hint", () => {
    const l = L.lessons.find((q) => q.id === "wg-joint"), row = l.sizes[3], B = require(path.join(ROOT, "assets", "lab", "base.js")), real = B.sizes("V4").find((q) => q.key === "jointOverlap");
    assert(row[1] === real.value && row[1] === 13 && row[2] === 1.3 && /^var \$over = 1\.3 /m.test(l.solution), "table: " + JSON.stringify(row));
    assert(/reaches 0\.1 to 2 µm into it at every height/.test(l.goal) && /13 to 19 µm into each other; at 1 : 10 that is 1\.3 µm/.test(l.hints[3]), "goal or hint: " + l.goal);
  });
  run("waveguide lessons: the numbers in the texts are those of the paper and of the model", () => {
    const C = require(path.join(ROOT, "assets", "lab", "channels.js")).sets.weak, text = (id) => { const l = wg(id); return [l.goal, l.physics, l.next].concat(l.hints).join(" "); };
    assert(new RegExp("var \\$spacing = " + C.spacing + " ").test(wg("wg-block").solution) && new RegExp("var \\$r = " + C.radius + " ").test(wg("wg-block").solution), "the block does not have the spacing and radius of the paper");
    // the helix: the numbers of the set that leans more, which are the ones of channels.js too, and the way they lean, worked out here
    const D = require(path.join(ROOT, "assets", "lab", "channels.js")).sets, strong = D[Object.keys(D).find((q) => D[q].spacing === 1.4)], v = (n) => +new RegExp("var \\$" + n + " = ([\\d.]+)").exec(wg("wg-helix").solution)[1];
    assert(strong && v("spacing") === strong.spacing && v("r") === strong.radius && v("turn") === strong.helixRadius && v("pitch") === strong.helixPitch, "the helix does not have the numbers of the paper");
    const lean = 2 * Math.PI * v("turn") / v("pitch");
    assert(Math.abs(lean - 0.066) < 0.0005 && /0\.066 µm to the side for every µm of height, and this direction turns by 4\.2 degrees per µm/.test(text("wg-helix")) && Math.abs(360 / v("pitch") - 4.2) < 0.05, "the lean is " + lean.toFixed(4) + " µm per µm");
    assert(Math.abs(strong.turns * strong.helixPitch - 467.5) < 0.6 && /467\.5 µm high \(5\.5 turns\)/.test(text("wg-helix")) && Math.abs(C.turns * C.helixPitch - 468) < 0.5 && /468 µm/.test(text("wg-block")), "the height of the real block is not the paper's");
    assert(new RegExp("\\$spacing " + C.spacing + ", \\$r " + C.radius + ", \\$turn " + C.helixRadius + " and \\$pitch " + C.helixPitch).test(wg("wg-helix").next), "the second set in the next step is not the paper's: " + wg("wg-helix").next);
    // the walls that the texts name are what is left between two channels
    // what the real blocks are like stands with its source, and nothing is told about pictures that no source describes
    assert(!/microscope picture/.test(text("wg-helix")) && /Under the blocks of the group the grid is 20 µm high \(C\. Jörg, doctoral thesis, TU Kaiserslautern, 2019, p\. 40\)/.test(wg("wg-block").physics), "the height of the block or of its grid is told without its source");
    // the angle of Schulz et al. is that of the zigzag; the light still comes to the second neighbour by way of the first
    assert(/zigzag chains different angles\. Near 40 degrees the direct link to the second neighbour is zero: light gets there only by way of the first one\./.test(wg("wg-twopower").next) && !/no longer reaches/.test(wg("wg-twopower").next), "the next step of wg-twopower on the angle of the zigzag");
    // the channels are written with finished sizes, and every file made of such a lesson says so
    L.lessons.forEach((l) => { const hollow = ["wg-channel", "wg-row", "wg-honeycomb", "wg-helix", "wg-block", "wg-select"].includes(l.id);
      assert(hollow ? /^These are finished sizes.*does not shrink.*90 % is left sideways and 85 % in height.*1\.2 µm wide in the file \(C\. Jörg, doctoral thesis, TU Kaiserslautern, 2019, p\. 40\)\.$/.test(l.finished || "") : l.finished === undefined, l.id + " on finished sizes: " + l.finished); });
    assert(/walls of only 0\.42 µm/.test(wg("wg-helix").physics) && Math.abs(v("spacing") - 2 * v("r") - 0.42) < 1e-9, "the wall between two channels of the helix lesson");
    // the row of pairs: its numbers, its hints, and what happens when the pairs come closer
    const row = wg("wg-row"), short = 1.42, long = 1.69;
    assert(/radius of 0\.52 µm, 1\.42 µm and 1\.69 µm apart, in a block 833 µm high/.test(row.physics) && /doi 10\.1038\/s41377-019-0172-8/.test(row.physics) && /var \$r = 0\.52 /.test(row.solution) && /var \$short = 1\.42 /.test(row.solution) && /var \$long = 1\.69 /.test(row.solution), "the row does not have the numbers of the paper");
    assert(/3\.11 is one short and one long distance, 3\.82 is half the way from the first channel to the last/.test(row.hints[3]) && Math.abs(short + long - 3.11) < 1e-9 && Math.abs((3 * short + 2 * long) / 2 - 3.82) < 1e-9 && /a wall of only 0\.38 µm is left/.test(row.next) && Math.abs(short - 2 * 0.52 - 0.38) < 1e-9, "the sums in wg-row");
    // the two powers: the paper's percent stand with their reference, and the simulator's own beside them
    const two = wg("wg-twopower");
    assert(/The laser runs with 75 % in the cores and 32 % around them, where 100 % is 55 mW in front of the objective and 30 % is the threshold/.test(two.physics) && /cores of 1\.3 µm radius, 4 µm apart/.test(two.physics) && /doi 10\.1364\/OE\.447921/.test(two.physics) && /The percent of the simulator are not those of the machine: here the block takes 45 % to close/.test(two.physics) && /the simulator knows no refractive index/.test(two.physics), "wg-twopower gives a power without its reference, or no longer says what the simulator does not know");
    const low = (p) => study("wg-twopower", variant(two.solution, [["$low = 45", "$low = " + p]])).g.steps[0];
    assert(low(45).ok && !low(40).ok, "the block of wg-twopower closes below 45 % too, or not at 45 %");
    const k = L.study(wg("wg-line").starter, wg("wg-line").machine).strokes[0], m = /about ([\d.]+) µm wide and ([\d.]+) µm high at this dose/.exec(text("wg-line"));
    assert(m && Math.abs(k.width - m[1]) < 0.005 && Math.abs(k.height - m[2]) < 0.005, "lesson 1 says " + (m && m[0]) + ", the model gives " + k.width.toFixed(3) + " and " + k.height.toFixed(3));
    const line = (h) => study("wg-line", variant(wg("wg-line").solution, [["$hatch = 0.2", "$hatch = " + h]])).g;
    assert(line(0.25).pass && !line(0.3).pass, "lesson 1's next step says that lines 0.25 µm apart join and lines 0.3 µm apart do not");
    // the next step names the numbers the list shows, and no rule that the list does not show. They hold on the field the
    // lesson has now and on both fields it can have (the one of before, and the common one of the page)
    const nb = wg("wg-bend").next;
    assert(/Set \$n to 4, 6 and 8 and read the number in the list: about 0\.09, 0\.04 and 0\.02 µm/.test(nb), "the next step of lesson 2 changed: " + nb);
    let e4, e6, e8;
    for (const [name, field] of [["the common field", {}], ["300 000 samples", { maxCells: 300000 }]]) {
      const off = (n) => { const l = wg("wg-bend"), q = L.grade(l, L.study(variant(l.solution, [["$n = 24", "$n = " + n]]), Object.assign({}, l.machine, field))).steps[1]; return { v: +/now ([\d.]+) µm/.exec(q.text)[1], ok: q.ok }; };
      const a = off(4), b = off(6), c = off(8), d = off(24);
      assert(Math.abs(a.v - 0.09) < 0.011 && !a.ok && Math.abs(b.v - 0.04) < 0.011 && b.ok && Math.abs(c.v - 0.02) < 0.011 && c.ok && d.v <= 0.02 && d.ok, "lesson 2 names 0.09, 0.04 and 0.02 µm for 4, 6 and 8 pieces; on " + name + " the model gives " + [a.v, b.v, c.v, d.v].join(", "));
      if (!e4) { e4 = a.v; e6 = b.v; e8 = c.v; }
    }
    return "error of the bend " + e4 + ", " + e6 + " and " + e8 + " µm";
  });
  run("the note on the selective step says what the needle and the base do, and where to go on", () => {
    const notes = L.lessons.filter((l) => l.note);
    assert(notes.map((l) => l.id).join() === "wg-select,wg-twobase", "the notes stand in " + notes.map((l) => l.id));
    assert(notes[0].note.includes("The needle does not reach single channels. It is far too big, and it only brings a drop to the base.") && notes[0].note.includes("(A. Bayazeed, bachelor thesis, TU Kaiserslautern, 2020, p. 31 to 40)") && /next track builds the base/.test(notes[0].note), "the note changed: " + notes[0].note);
    const rest = L.lessons.filter((l) => l.track !== "base" && l.id !== "sweep").map((l) => [l.goal, l.physics, l.next, l.starter, l.solution].concat(l.hints).join(" ")).join(" ");
    assert(!/needle|Bayazeed|bachelor/i.test(rest), "another text speaks of the needle or of the thesis on the base");
    (rest.match(/[^.(]*thesis[^.]*/g) || []).forEach((q) => assert(/doctoral thesis|of the thesis/.test(q), "a thesis without its kind: " + q));
  });
  run("the results come fast enough", () => { return slowest.within(4000) + ", simulator and check together"; });
}

/* ---- 1c. the track "Build the infiltration base" and the lessons "sweep" and "zdrive" ---- */
const base = L.tracks.find((t) => t.id === "base");
const lesson = (id) => L.lessons.find((l) => l.id === id);
const WALL = (a, b) => (s) => variant(s, [["$wall = 0.6\n", "$wall = 0\n"]]) +"for $z = 0.1 to 2 step 0.3\nfor $y = -0.5 to 0.5 step 0.2\n" + a + " $y $z\n" + b + " $y $z\nWrite\nend\nend\n";
const jointParts = (s) => { const a = s.indexOf("% ---- part 1"), b = s.indexOf("% ---- part 2"); assert(a > 0 && b > a, "the parts of wg-joint are no longer marked: adapt this test"); return [s.slice(0, a), s.slice(a, b), s.slice(b)]; };
const LABEL = "  MessageOut \"block %d: %.1f\" # ($i, $p)\n", POWER = "  set $p = $first + $step * ($i - 1)\n";   // lesson 11: the label, and the line that sets the power
// [lesson, what is wrong, from, pairs of text or a function, what the message must say]
const BASE_WRONG = [
  ["wg-stoptip", "the ramp the wrong way round", "solution", [["$part = 1 - $z / $h", "$part = $z / $h"]], /end hangs over: the layers get longer/],
  // what the next step announces for $ramp = 1; the length of a ramp is judged in one line, its shape in the next
  // the length is what the next step announces, on either dose field. Whether the line "falls evenly" is open too
  // depends on the field (the coarser one of before reads the steep end as a tip 0.8 µm high): the test below says which.
  ["wg-stoptip", "too steep, as its next step says", "solution", [["$ramp = 4 ", "$ramp = 1 "]], /^One end is a ramp about 4 µm long: 2\.8 to 5 µm on the print \(now 0\.9 µm\)(?: \| It falls evenly, down to the glass \(now its tip is still 0\.[5-9] µm high\))?$/],
  ["wg-stoptip", "too long", "solution", [["$ramp = 4 ", "$ramp = 8 "]], /^One end is a ramp about 4 µm long: 2\.8 to 5 µm on the print \(now 7\.2 µm\)$/],
  ["wg-stoptip", "a little too long", "solution", [["$ramp = 4 ", "$ramp = 6 "]], /^One end is a ramp about 4 µm long: 2\.8 to 5 µm on the print \(now 5\.4 µm\)$/],
  ["wg-stoptip", "every layer longer, but upright", "starter", [["set $end = $full\n", "set $end = 5\n"]], /now the end is upright/],
  ["wg-stoptip", "one large step", "starter", [["  set $end = $full\n", "if $z < 1\nset $end = 5\nelse\nset $end = 1\nend\n"]], /large steps/],
  ["wg-stoptip", "lines 0.4 µm apart", "solution", [["$hatch = 0.2", "$hatch = 0.4"]], /lines do not join/],
  ["wg-joint", "closed, but upright", "starter", [["= -0.5\n", "= 0.1\n"], ["= 0.5\n", "= -0.1\n"]], /looks up.*now it is upright/],
  ["wg-joint", "slanted, with a gap", "solution", [["$over = 1.3 ", "$over = -0.8 "]], /now a gap of 0\.\d µm/],
  ["wg-joint", "slanted, the lines only touch", "solution", [["$over = 1.3 ", "$over = 0 "]], /only touch/],
  // the 1 : 10 values of the real joint (1.3 to 1.9 µm) pass; the line fails only above 2 µm and says what the real one has
  ["wg-joint", "more overlap than the joint needs", "solution", [["$over = 1.3 ", "$over = 2.6 "]], /^The second part lies on it and reaches 0\.1 to 2 µm into it at every height \(now up to 2\.6 µm: more than the joint needs\. The real one has 13 to 19 µm, which is 1\.3 to 1\.9 µm here\)$/],
  ["wg-joint", "the first part hangs over", "solution", [["$foot - $slope * $z", "$slope * $z - $foot"]], /hangs over, so the second part has to be written in its shadow/],
  ["wg-joint", "the right shape in the wrong order", "solution", (s) => { const p = jointParts(s); return p[0] + p[2] + "\n" + p[1]; }, /hangs over, so the second part has to be written in its shadow/],
  ["wg-joint", "both parts in one loop", "solution", (s) => { const r = s.replace(/ {2}end\nend\n\n% ---- part 2[^\n]*\nfor[^\n]*\n/, "  end\n"); assert(r !== s, "adapt this test"); return r; }, /take turns, or it is one part/],
  ["wg-joint", "too steep", "solution", [["$slope = 1.5 ", "$slope = 0.7 "]], /now 0\.7 µm sideways/],
  ["wg-cross", "the arms run through the middle", "solution", [["    $x -1 $z\n    Write\n    $x 1 $z\n", ""]], /now 2 times as much path/],
  ["wg-cross", "upright arms", "solution", [["$x $low $z", "$x -5 $z"], ["$x $tip $z", "$x 5 $z"]], /2 arms end upright/],
  ["wg-cross", "one arm", "solution", [["    $x $low $z\n    $x -1 $z\n    Write\n", ""]], /now 2; one arm is missing/],
  // arms that do not touch the bar are named as that, with the gap that was measured
  ["wg-cross", "a gap beside the bar", "solution", [["$x -1 $z", "$x -1.6 $z"], ["$x 1 $z", "$x 1.6 $z"]], /now the arms do not touch the bar: 2 pieces lie beside it, the nearest about 0\.[4-6] µm away\. Let the arms begin at the bar/],
  ["wg-cross", "the arms written later", "solution", (s) => { const a = s.indexOf("  % the two side arms"), e = s.lastIndexOf("end"); assert(a > 0, "adapt this test"); return s.slice(0, a) + "end\nfor $z = 0.1 to $h step $slice\n  set $tip = $flat + $ramp * (1 - $z / $h)\n  set $low = -$tip\n" + s.slice(a, e) + "end\n"; }, /goes back down to the glass/],
  ["wg-cross", "a ramp on the fourth side too", "solution", [["-6 $y $z", "$low $y $z"]], /now 4\).*a ramp on this side too/],
  ["feet", "openings too narrow, as its next step says", "solution", [["$open = 1.25", "$open = 0.5"]], /2 to 3 µm wide and as high as the ring \(now 1 and 1 µm wide, 1\.8 and 1\.8 µm high\)$/],
  ["feet", "openings too wide", "solution", [["$open = 1.25", "$open = 2.2"]], /\(now 4(?:\.\d)? and 4(?:\.\d)? µm wide/],
  ["feet", "one opening only", "solution", [["    if $xi < $open\n", "    if $xi < $open and $y > 0\n"]], /\(now 1 opening\)/],
  ["feet", "openings only in the lowest layer", "solution", [["    if $xi < $open\n", "    if $xi < $open and $z < 0.3\n"]], /now none that counts: lower than 0\.3 µm\).*now the room under the block has no way out to the side/],
  ["feet", "six feet with six gaps, not two openings", "solution", s=>{const a=s.indexOf("% ---- the ring"),b=s.indexOf("% ---- the block");assert(a>0&&b>a,"adapt this test");return s.slice(0,a)+"var $r = 0\nvar $k = 0\nvar $i = 0\nvar $pi = 3.14159265\nfor $z = 0.1 to $room step $slice\n  for $k = 0 to 5\n    for $r = 4.1 to 4.95 step 0.2\n      for $i = 0 to 12\n        set $a = $k * $pi / 3 + 0.12 + $i * ($pi / 3 - 0.24) / 12\n        set $x = $r * cos($a)\n        set $y = $r * sin($a)\n        $x $y $z\n      end\n      Write\n    end\n  end\nend\n"+s.slice(b);}, /\(now 6 openings\)/],
  ["feet", "the wall of the next lesson: each opening reaches two channels only", "solution", [["    if $xi < $open\n", "    if abs($y) < 0.6\n      set $xi = 0\n    elif $xi < $open\n"]], /^From each opening a way at least 0\.3 µm wide leads to every channel \(now not to channels 1, 2, 3, 4\)$/],
  ["feet", "no ring at all", "solution", [["    if $xi < $xo\n", "    if $xi > 99\n"]], /“Nothing stays”/],
  ["wg-twobase", "the wall is too short", "solution", WALL("-3", "3"), /still a way through, at x = -?3\.\d, y = -?0/],
  ["wg-twobase", "the wall is too low", "solution", [["abs($y) < $wall\n", "abs($y) < $wall and $z < 1.2\n"]], /still a way through.*z = 1\.\d/],
  ["wg-twobase", "a hole in the wall", "solution", [["      $xo $y $z\n      Write\n    elif", "      0 $y $z\n      Write\n      0.8 $y $z\n      $xo $y $z\n      Write\n    elif"]], /still a way through, at x = 0\.\d, y = -?0/],
  ["wg-twobase", "the wall from opening to opening", "solution", [["    if abs($y) < $wall\n      set $a = -$xo\n      $a $y $z\n      $xo $y $z\n      Write\n    elif $xi < $xo", "    -0.4 $y $z\n    0.4 $y $z\n    Write\n    if $xi < $xo"]], /does a wall divide an opening/],
  // the two numbers of the last open line have their names: which opening leads to how many channels
  ["wg-twobase", "the wall under a row of channels", "solution", [["abs($y) < $wall\n", "abs($y - 2) < 0.7\n"]], /now not channels 3, 4: polymer closes the lower end\) \| Each opening leads to at least two channels, and no channel is reached by both liquids \(now the opening at \+y leads to no channel, the one at -y to 2 channels \(1, 2\)\)$/],
  ["wg-twobase", "no openings", "solution", [["$open = 1.25\n", "$open = 0\n"]], /now 0 openings/],
  // openings that exist only in the lowest layer are lower than 0.3 µm and do not count as ways in
  ["wg-twobase", "openings only in the lowest layer", "solution", [["    if $xi < $open\n", "    if $xi < $open and $z < 0.3\n"]], /at least 1\.2 µm wide and 0\.3 µm high \(now 0 openings; 2 more are lower than 0\.3 µm and do not count\)/],
  ["wg-twobase", "a row of channels on the wall, as its next step says", "solution", [["abs($y) - $py\n", "abs($y - 1) - 1\n"]], /now not channels 1, 2: polymer closes the lower end/],
  ["sweep", "only the label repaired", "starter", [[LABEL + POWER, POWER + LABEL]], /block 2 has 30 %, its frame 31\.25 %/],
  ["sweep", "only the frame repaired", "starter", [["  set $x0 =", "  set $frame = 1.25 * $p\n  set $x0 ="]], /block 2 has 30 %, but its label says 25/],
  ["sweep", "no labels", "solution", [[LABEL, ""]], /25 %, but no label/],
  ["sweep", "every block is strong", "solution", [["$first = 25\n", "$first = 45\n"], ["$step = 5\n", "$step = 2\n"]], /now 6 of 6 solid: 45, 47, 49, 51, 53, 55 %; start with less power/],
  ["sweep", "every block is weak", "solution", [["$first = 25\n", "$first = 20\n"], ["$step = 5\n", "$step = 2\n"]], /now 0 of 6 solid;.*go on to more power/],
  ["sweep", "up to burning", "solution", [["$step = 5\n", "$step = 10\n"]], /No line is over-exposed \(now at least one is/],
  ["zdrive", "no way back", "solution", [["% back, for the next part\nAddZDrivePosition -$layers * $slice\n", ""]], /now it stands 2\.1 µm away from the glass: the next part would begin in the liquid/],
  ["zdrive", "the wrong sign", "solution", [["AddZDrivePosition $slice", "AddZDrivePosition -$slice"], ["-$layers * $slice", "$layers * $slice"]], /the steps lead into the glass.*now it moves towards the glass/],
  ["zdrive", "the finder in the loop", "solution", [["for $i = 1 to $layers\n", "for $i = 1 to $layers\nFindInterfaceAt 0\n"]], /FindInterfaceAt goes back to the glass every time/],
  ["zdrive", "the heights in the points", "starter", [["$y 0\n    1.5 $y 0", "$y $z\n    1.5 $y $z"], ["  for $y", "  set $z = 0.3 * $i - 0.3\n  for $y"], ["var $i = 0", "var $i = 0\nvar $z = 0"]], /the points have heights of their own/],
  ["zdrive", "a step after every line", "solution", [["    Write\n  end\n  AddZDrivePosition $slice\n", "    Write\n    AddZDrivePosition $slice\n  end\n"]], /now 3\d(\.\d)? µm/],
];
const BASE_RIGHT = [
  ["wg-stoptip", "a ramp at both ends, as its next step says", "solution", [["    -5 $y $z", "    $x $y $z"], ["  for $y", "  set $x = -$end\n  for $y"]]],
  ["wg-stoptip", "lines across the bar", "solution", [["  for $y = -$side to $side step $hatch\n    -5 $y $z\n    $end $y $z", "  for $x = -5 to $end step $hatch\n    $x -0.9 $z\n    $x 0.9 $z"]]],
  ["wg-joint", "along y", "solution", [["-5 $y $z", "$y -5 $z"], ["$end $y $z", "$y $end $z"], ["$begin $y $z", "$y $begin $z"], ["    5 $y $z", "    $y 5 $z"]]],
  ["wg-joint", "the first part on the right, the larger overlap of the real joint", "solution", [["    5 $y", "    @ $y"], ["    -5 $y", "    5 $y"], ["    @ $y", "    -5 $y"], ["$foot - $slope * $z", "$slope * $z - $foot"], ["- $over", "+ $over"], ["$over = 1.3 ", "$over = 1.9 "]]],
  // the overlap the lesson asked for before (0.3 µm) still passes; the lines lie on each other
  ["wg-joint", "a small overlap of 0.3 µm", "solution", [["$over = 1.3 ", "$over = 0.3 "]]],
  ["wg-cross", "the arms run through and the bar stops", "solution", [["    -6 $y $z\n", "    -6 $y $z\n    -1 $y $z\n    Write\n    1 $y $z\n"], ["    $x -1 $z\n    Write\n    $x 1 $z\n", ""]]],
  // "higher and wider, as its next step says" is tried on both dose fields in a test of its own, below
  // a ramp that the list prints as 5 µm lies inside "2.8 to 5 µm"
  ["wg-stoptip", "a ramp of 5 µm on the print", "solution", [["$ramp = 4 ", "$ramp = 5.5 "]]],
  ["feet", "openings a little narrower", "solution", [["$open = 1.25", "$open = 1.1"]]],
  // the goal names +y and -y as an example only
  ["feet", "openings at +x and -x", "solution", [["    if $xi < $open\n      set $xi = $open\n    end\n", ""], ["    if $xi < $xo\n", "    if $xi < $xo and abs($y) > $open\n"]]],
  ["feet", "turned by 90 degrees", "solution", s=>s.replace(/^(\s*)(\$\w+|-?[\d.]+) \$y \$z/gm,"$1$y $2 $z")],
  ["wg-twobase", "turned by 90 degrees", "solution", (s) => s.replace(/^(\s*)(\$\w+|-?[\d.]+) \$y \$z/gm, "$1$y $2 $z")],
  ["wg-twobase", "the wall as a part of its own", "solution", WALL("-4.6", "4.6")],
  ["wg-twobase", "six channels", "solution", [["step 2 * $px", "step $px"]]],
  ["sweep", "the label written beside the block", "solution", [[LABEL, "  TextPositionX $x0\n  TextPositionY -4\n  TextFontSize 1.5\n  WriteText \"%d\" # $p\n"]]],
  ["sweep", "eight blocks in finer steps", "solution", [["for $i = 1 to 6", "for $i = 1 to 8"], ["$step = 5\n", "$step = 3\n"]]],
  ["sweep", "steps of half a percent around the limit, as its text says the thesis did", "solution", [["$first = 25\n", "$first = 37\n"], ["$step = 5\n", "$step = 0.5\n"]]],
  ["zdrive", "InvertZAxis 0 and the other sign", "solution", [["InvertZAxis 1 ", "InvertZAxis 0 "], ["AddZDrivePosition $slice", "AddZDrivePosition -$slice"], ["-$layers * $slice", "$layers * $slice"]]],
];
const BASE_HINTS = {
  "wg-stoptip": [["var $end = 0", "var $ramp = 4\nvar $part = 0\nvar $end = 0"], ["  set $end = $full\n", "  set $part = 1 - $z / $h\n  set $end = $full + $ramp * $part\n"]],
  "wg-joint": [["set $end = -0.5", "set $end = 1.5 - 1.5 * $z"], ["set $begin = 0.5", "set $begin = 1.5 - 1.5 * $z - 1.3"]],
  "wg-cross": [["var $x = 0", "var $x = 0\nvar $low = 0"], ["  % here the two side arms are missing\n", "set $low = -$tip\nfor $x = -0.9 to 0.9 step $hatch\n$x 1 $z\n$x $tip $z\nWrite\n$x $low $z\n$x -1 $z\nWrite\nend\n"]],
  feet: [["      set $xi = sqrt($ri * $ri - $q)\n    end\n", "      set $xi = sqrt($ri * $ri - $q)\n    end\nif $xi < 1.3\nset $xi = 1.3\nend\n"]],
  "wg-twobase": [["    if $xi < $xo\n", "if abs($y) < 0.6\nset $a = -$xo\n$a $y $z\n$xo $y $z\nWrite\nelif $xi < $xo\n"]],
  sweep: [[LABEL + POWER, POWER + "  set $frame = 1.25 * $p\n" + LABEL]],
  zdrive: [["    Write\n  end\nend\n", "    Write\n  end\nAddZDrivePosition $slice\nend\nAddZDrivePosition -$layers * $slice\n"]],
};
function baseChecks() {
  const make = (from, how) => typeof how === "function" ? how(from) : variant(from, how);
  const study = (id, s) => { const l = lesson(id), t = worked(), g = L.grade(l, L.study(s, l.machine)); return { g, ms: worked() - t }; };
  const open = (g) => g.steps.filter((q) => !q.ok).map((q) => q.text).join(" | ") || g.message;
  const slowest = slowestOf();
  const run = (name, fn) => { try { ok("node: " + name, fn()); } catch (e) { bad("node: " + name, e.message); } };
  run("the base track has five lessons, each after those it needs; every new lesson is tried with at least four mistakes and one other right way", () => {
    assert(base && L.tracks.indexOf(base) === 2 && base.title === "Build the infiltration base", "the track is missing or stands elsewhere");
    assert(base.lessons.map((l) => l.id).join() === "wg-stoptip,wg-joint,wg-cross,feet,wg-twobase", "the ids of the track changed: other pages link to them");
    const ids = L.lessons.map((l) => l.id), fresh = base.lessons.map((l) => l.id).concat("sweep", "zdrive");
    base.lessons.forEach((l) => assert(l.machine.objective === "63x-dill" && l.needs.length && l.needs.every((n) => ids.indexOf(n) >= 0 && ids.indexOf(n) < ids.indexOf(l.id)), l.id + " needs a lesson that comes later or does not exist"));
    fresh.forEach((id) => assert(BASE_WRONG.filter((w) => w[0] === id).length >= 4 && BASE_RIGHT.some((r) => r[0] === id) && BASE_HINTS[id] && lesson(id).hints.length >= 3, id + " is tried too little"));
  });
  for (const [id, name, from, how, says] of BASE_WRONG) run(id + ", wrong: " + name, () => {
    const { g, ms } = study(id, make(lesson(id)[from], how)); slowest.took(ms, id + ", " + name, () => study(id, make(lesson(id)[from], how)).ms);
    assert(!g.pass && g.steps.length, "it passes, or has an error: " + g.message);
    assert(says.test(open(g)), "the message does not help: " + open(g));
  });
  for (const [id, name, from, how] of BASE_RIGHT) run(id + ", another right way: " + name, () => {
    const { g, ms } = study(id, make(lesson(id)[from], how)); slowest.took(ms, id + ", " + name, () => study(id, make(lesson(id)[from], how)).ms);
    assert(g.pass, open(g));
  });
  for (const id of Object.keys(BASE_HINTS)) run(id + ": following the hints passes", () => { const { g } = study(id, variant(lesson(id).starter, BASE_HINTS[id])); assert(g.pass, open(g)); });
  // the two lessons that had the dose field of before until their texts and checks were tuned again. Everything above
  // tried them on the field they have now; here every one of those scripts is tried on the other field, with the same
  // answer asked for.
  run("wg-cross and wg-stoptip: the solution, every wrong way, every right way and the hints get the same answer on the other dose field", () => {
    const ids = ["wg-cross", "wg-stoptip"], seen = {};
    let n = 0, name = "";
    const tryIt = (id, what, script, says) => {
      const l = lesson(id), [field, o] = BOTH_FIELDS[l.machine.maxCells ? 1 : 0], { g, st } = onField(l, script, o); n++; name = field; seen[id] = st.field.dims.join("x");
      if (says) assert(!g.pass && g.steps.length && says.test(open(g)), id + ", wrong: " + what + ", on " + field + ": " + open(g));
      else assert(g.pass, id + ", right: " + what + ", on " + field + ": " + open(g));
    };
    for (const id of ids) tryIt(id, "the stored solution", lesson(id).solution);
    for (const [id, what, from, how, says] of BASE_WRONG) if (ids.includes(id)) tryIt(id, what, make(lesson(id)[from], how), says);
    for (const [id, what, from, how] of BASE_RIGHT) if (ids.includes(id)) tryIt(id, what, make(lesson(id)[from], how));
    for (const id of Object.keys(BASE_HINTS)) if (ids.includes(id)) tryIt(id, "the hints", variant(lesson(id).starter, BASE_HINTS[id]));
    assert(n >= 20, "only " + n + " scripts were tried");
    return n + " scripts on " + name + ": " + ids.map((id) => id + " " + seen[id]).join(", ");
  });
  // the cross of the lesson and of its next step, on both dose fields
  run("wg-cross: the arms begin 0.1 µm beside the bar and leave no slit on either dose field; the next step passes where the field can follow it, and is not judged where it cannot", () => {
    const l = lesson("wg-cross"), from = (s, v) => variant(s, [["$x -1 $z", "$x -" + v + " $z"], ["$x 1 $z", "$x " + v + " $z"]]);
    assert(/The arm on the \+y side runs from y = 1 to \$tip\. The last line of the bar lies at y = 0\.9, so the arm begins 0\.1 µm beside it/.test(l.hints[2]) && /\$x \$low \$z ,  \$x -1 \$z  and Write/.test(l.hints[3]), "hints 3 and 4 no longer say where the arms begin: " + l.hints[2]);
    const m = /set \$h to 3 and make the arms 3 µm wide \(their lines then run from x = -1\.4 to 1\.4\)\. The bar keeps its width, so the arms still begin at y = 1 and -1\. If you widen the bar as well \(y from -1\.4 to 1\.4\), move the beginning of the arms with it, to 1\.5 and -1\.5: from 1\.6 a slit stays between arm and bar/.test(l.next);
    assert(m, "the next step of wg-cross changed: adapt this test: " + l.next);
    const high = variant(l.solution, [["$h = 2 ", "$h = 3 "], ["$x = -0.9 to 0.9", "$x = -1.4 to 1.4"]]), wide = variant(high, [["$y = -0.9 to 0.9", "$y = -1.4 to 1.4"]]);
    const [before, common] = BOTH_FIELDS.map((f) => f[1]);
    // the lesson as it is stored: one solid part on both fields; with the arms from 1.1, as before, the finer field shows the slit
    for (const [name, o] of BOTH_FIELDS) { const { g, st } = onField(l, l.solution, o); assert(g.pass && st.fine === true, "the solution on " + name + ": " + open(g)); }
    const slit = onField(l, from(l.solution, "1.1"), common).g;
    assert(!slit.pass && /^It is one solid part that grows layer by layer \(now there is a gap or a hole\)$/.test(open(slit)), "arms that begin at 1.1 leave no slit on the common field: " + open(slit));
    // the next step on the common field: followed, and judged
    const a = onField(l, high, common), b = onField(l, from(wide, "1.5"), common), c = onField(l, from(wide, "1.6"), common);
    assert(a.st.fine === true && a.g.pass, "$h = 3 with arms 3 µm wide, on the common field: " + open(a.g));
    assert(b.st.fine === true && b.g.pass, "bar and arms 3 µm wide, the arms from 1.5, on the common field: " + open(b.g));
    assert(!c.g.pass && /now there is a gap or a hole/.test(open(c.g)), "bar and arms 3 µm wide, the arms from 1.6: " + open(c.g));
    // the same job on the field of before is too coarse for its lines: then nothing is ticked, and the first line says why.
    // The common field has that limit too, only later: a cross 4 µm high with ramps of 12 µm is not followed there either
    const huge = variant(l.solution, [["$h = 2 ", "$h = 4 "], ["$ramp = 4 ", "$ramp = 12 "], ["    -6 $y $z", "    -16 $y $z"]]);
    for (const [name, d] of [["the field of before, the cross of the next step", onField(l, high, before)], ["the common field, a cross with ramps of 12 µm", onField(l, huge, common)]]) {
      assert(d.st.fine === false, name + ": the field follows this cross after all: adapt this test");
      assert(!d.g.pass && d.g.steps.length === 5 && d.g.steps.every((q) => !q.ok) && !d.g.steps[0].pending && d.g.steps.slice(1).every((q) => q.pending) &&
        /^Three ramps leave the middle, each about 4 µm long and even \(not judged: for a cross of this size the dose field is too coarse to follow its single lines\. A smaller cross is judged\)$/.test(d.g.steps[0].text), name + ": a cross that the field cannot follow is judged: " + d.g.steps.map((q) => (q.ok ? "[x] " : q.pending ? "[~] " : "[ ] ") + q.text).join(" | "));
    }
    return "solution " + onField(l, l.solution, common).st.field.dims.join("x") + ", next step " + a.st.field.dims.join("x") + " on the common field";
  });
  // the stop tip on both dose fields
  run("wg-stoptip: what the next step says about $ramp = 1 holds on both dose fields, and a ramp printed as 5 µm passes on both", () => {
    const l = lesson("wg-stoptip"), ramp = (v, o) => onField(l, variant(l.solution, [["$ramp = 4 ", "$ramp = " + v + " "]]), o).g;
    assert(/try \$ramp = 1\. Then the ramp is under 1 µm long, and the list says so: that is a steep end, no longer the long ramp of a stop tip/.test(l.next) && !/its tip is still most of a micrometre high/.test(l.next), "the next step of wg-stoptip changed: " + l.next);
    const out = [];
    for (const [name, o] of BOTH_FIELDS) {
      const steep = ramp(1, o), long = ramp(5.5, o), sol = onField(l, l.solution, o).g;
      assert(sol.pass, "the solution on " + name + ": " + open(sol));
      assert(!steep.pass && !steep.steps[1].ok && /\(now 0\.9 µm\)$/.test(steep.steps[1].text) && steep.steps[0].ok && steep.steps[3].ok && steep.steps[4].ok, "$ramp = 1 on " + name + ": " + open(steep));
      assert(long.pass && /2\.8 to 5 µm on the print \(now (?:4\.9|5) µm\)$/.test(long.steps[1].text), "$ramp = 5.5 on " + name + ": " + long.steps[1].text);
      out.push(name + ": " + (steep.steps[2].ok ? "falls evenly" : "tip read as high"));
    }
    // on the common field the steep end is followed down to the glass: only its length is open
    assert(ramp(1, BOTH_FIELDS[1][1]).steps[2].ok, "on the common field the steep ramp is no longer read as falling down to the glass");
    return out.join("; ");
  });
  run("the new lessons: scripts without a warning, and every script says whose power and speed these are", () => {
    for (const l of base.lessons.concat(lesson("sweep"), lesson("zdrive"))) for (const s of [l.starter, l.solution]) {
      const st = L.study(s, l.machine);
      assert(!st.result.problems.length, l.id + ": " + JSON.stringify(st.result.problems[0]));
      assert(l.track !== "base" || WHOSE.test(s), l.id + " does not say whose numbers these are");
    }
  });
  run("the sizes in the lessons and in the drawings are those of assets/lab/base.js, with the same marks and pages", () => {
    const B = require(path.join(ROOT, "assets", "lab", "base.js")), of = (v) => { const o = {}; B.sizes(v).forEach((s) => { o[s.key] = s; }); return o; };
    const a = of("V3a"), c = of("V4"), d = of("V4b"), slope = { value: Math.round(10 * d.flank.value / d.flankRise.value) / 10, status: d.flank.status, page: d.flank.page };
    const want = { "wg-stoptip": [a.barWidth, a.barHeight, a.barRamp], "wg-joint": [c.barWidth, c.barHeight, slope, c.jointOverlap], "wg-cross": [c.crossLength, c.crossWidth, c.crossHeight, c.crossRamp], feet: [c.ringOuter, c.ringInner, c.ringHeight, c.opening], "wg-twobase": [c.ringOuter, c.ringInner, c.ringHeight, c.opening, c.wall] };
    let n = 0;
    for (const id of Object.keys(want)) { const rows = lesson(id).sizes; assert(rows.length === want[id].length, id + ": other rows"); rows.forEach((r, i) => { const w = want[id][i]; n++; assert(r[1] === w.value && r[3] === w.status && (r[3] === "chosen" || r[4] === w.page), id + ", " + r[0] + ": " + JSON.stringify([w.value, w.status, w.page])); }); }
    const P = L.basePlan || {};
    Object.keys(P).forEach((k) => { n++; assert(d[k] && d[k].value === P[k], "the drawing has " + k + " = " + P[k] + ", base.js has " + (d[k] && d[k].value)); });
    assert(Object.keys(P).length > 10, "the drawing gives no sizes");
    return n + " sizes";
  });
  run("the shares of light in the drawing of the shadow are those of a cone of straight rays", () => {
    const T = Math.asin(1.4 / 1.52), share = (deg) => { const b = deg * Math.PI / 180; let c = 0, a = 0; for (let i = 0; i < 300; i++) { const t = (i + 0.5) * T / 300; for (let j = 0; j < 360; j++) { const w = Math.sin(t); a += w; if (Math.sin(t) * Math.cos((j + 0.5) * Math.PI / 180) * Math.sin(b) + Math.cos(t) * Math.cos(b) < 0) c += w; } } return c / a; };
    const flat = share(34), up = share(90), text = lesson("wg-joint").figure.panels.map((p) => p.svg).join(" ");
    assert(Math.abs(T * 180 / Math.PI - 67) < 0.5 && /67 degrees/.test(lesson("wg-joint").figure.caption), "the cone is " + T * 180 / Math.PI);
    assert(Math.abs(up - 0.5) < 0.01 && /half of the light/.test(text) && Math.abs(flat - 0.05) < 0.01 && /about 5 % of the light/.test(text), "the shares are " + up + " and " + flat);
    assert(/own estimate/.test(lesson("wg-joint").figure.caption) && /does not compute the shadow/.test(lesson("wg-joint").physics), "it is not said that this is an estimate and not simulated");
    return (100 * flat).toFixed(1) + " % and " + (100 * up).toFixed(0) + " %";
  });
  run("what is said about the thesis has its source: author, university, year and page; success rates come with the missing number of samples", () => {
    for (const l of L.lessons) {
      const text = [l.goal, l.physics, l.next, l.note || "", l.figure ? l.figure.caption : ""].concat(l.hints).join(" ");
      // a published doctoral thesis stands with its author, its year and the page
      for (const q of text.match(/[^.;(]*\. [^.;(]*doctoral thesis[^;)]*/g) || []) assert(/[A-Z]\. [A-Z][a-z\u00f6]+, doctoral thesis,(?: TU Kaiserslautern,)? 20\d\d, p\. \d+/.test(q), l.id + " names a doctoral thesis without author, year and page: " + q);
      if (!/Bayazeed|bachelor/.test(text) && l.track !== "base") continue;
      if (!/thesis|Bayazeed/.test(text)) continue;
      assert(/p\. \d/.test(text), l.id + " speaks of the thesis without a page");
      assert(l.track === "base" || /bachelor thesis/.test(text) && /Bayazeed/.test(text) && /TU Kaiserslautern, 2020/.test(text), l.id + " does not name the source");
      if (/\d0 %/.test(l.physics) && l.track === "base") assert(/samples/.test(l.physics), l.id + " gives a success rate without a word on the number of samples");
    }
    assert(/A\. Bayazeed, bachelor thesis, TU Kaiserslautern, 2020/.test(base.note), "the track does not name its source");
  });
  run("LESSONS.md gives the number of the lessons, their machine and the lessons with a dose field of their own as the lesson files have them; no lesson file and no document of the lessons cites a number of a working paper", () => {
    const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), "utf8"), doc = read("assets", "lab", "LESSONS.md");
    const m = /\(all (\d+) lessons are dip-in jobs: `63x-dill`, `ip-dip`\)/.exec(doc);
    assert(m && +m[1] === L.lessons.length && L.lessons.every((l) => l.machine.objective === "63x-dill" && l.machine.resist === "ip-dip"), "LESSONS.md on the machine of the lessons: " + (m ? m[0] : "the sentence is gone") + "; the files hold " + L.lessons.length + " lessons");
    const pinned = L.lessons.filter((q) => q.machine.maxCells || q.machine.maxSide).map((q) => q.id);
    assert(/Every lesson is studied on the common dose field of the page/.test(doc) === !pinned.length && /the list is empty/.test(doc) === !pinned.length, "LESSONS.md, Two dose fields: the lessons with a field of their own are " + (pinned.join() || "none"));
    // what a working paper called a finding or a decision (letters with a number) means nothing to a reader of the repository
    const PAPER = /\b(?:LB|LT2?|ST|CN|CR|OW|RJ|PIC|V)-\d{1,2}\b|\bO1[0-6]\b|\(D\d{1,2}\)|\bD1[0-8]\b/;
    const files = [["assets", "lab", "LESSONS.md"], ["assets", "lab", "BASE.md"], ["assets", "lab", "CHANNELS.md"], ["assets", "lab", "lessons.js"], ["assets", "lab", "waveguide-lessons.js"], ["tools", "lab", "test-hollow.js"]];
    for (const f of files) { const lines = read(...f).split("\n"), i = lines.findIndex((s) => PAPER.test(s)); assert(i < 0, f.join("/") + ", line " + (i + 1) + ", cites a number of a working paper: " + (lines[i] || "").trim().slice(0, 120)); }
    // the same for the checks of the lessons in this file (everything before the checks of the page), also in the short form, several in one pair of brackets
    const INNER = /\((?:[A-Z]{1,3}-?\d{1,2}(?:, |\)))+|\bthe (?:owner|audit|reviewer)\b/, whole = read("tools", "lab", "test-lab.js"), end = whole.indexOf("\n/* ---- 2. the page ---- */\n");
    assert(end > 0, "the part of the page is no longer headed as it was: adapt this test");
    const mine = whole.slice(0, end).split("\n"), k = mine.findIndex((s) => (PAPER.test(s) || INNER.test(s)) && !/const (?:PAPER|INNER) = /.test(s));
    assert(k < 0, "tools/lab/test-lab.js, line " + (k + 1) + ", cites a working paper: " + (mine[k] || "").trim().slice(0, 160));
    return L.lessons.length + " lessons, " + files.length + " files and the lesson part of this one";
  });
  run("what the next steps of sweep and zdrive announce is what the model shows", () => {
    const s = lesson("sweep"), m = /set \$first to (\d+) and \$step to (\d+)/.exec(s.next);
    assert(m && L.grade(s, L.study(variant(s.solution, [["$first = 25\n", "$first = " + m[1] + "\n"], ["$step = 5\n", "$step = " + m[2] + "\n"]]), s.machine)).pass, "the finer series does not find the limit");
    const z = lesson("zdrive"), more = z.solution.replace(/AddZDrivePosition -.*\n/, "") + "for $y = -1 to 1 step 0.2\n5 $y 0\n7 $y 0\nWrite\nend\n";
    assert(more !== z.solution && L.study(more, z.machine).dev.stats.washedParts === 1, "a block written with the drive still high does not float");
  });
  run("the new lessons come fast enough", () => { return slowest.within(4000); });
}

/* ---- 1d. begin(), finish() and grade(): what the page asks of them (free play's own rules, jobs that stop early, jobs that
        are not judged, the budget of the dose field). Every script here is written for this test. ---- */
const RUNAWAY = "InvertZAxis 1\nFindInterfaceAt 0\nLaserPower 50\nScanSpeed 10000\nvar $i = 0\nfor $i = 1 to 300000\n  -3 0 0.2\n  3 0 0.2\n  Write\nend\n";
function studyChecks() {
  const run = (name, fn) => { try { ok("node: study: " + name, fn()); } catch (e) { bad("node: study: " + name, e.message); } };
  const l = L.lessons[0], whole = L.study(l.solution, l.machine), lines = (s) => s.split("\n").length - 1;
  run("a job that stops at an error on a late line is studied up to there, and never passes", () => {
    assert(L.grade(l, whole).pass && !whole.partial && whole.stoppedAt === null, "the stored solution of lesson 1 no longer passes: adapt this test");
    const late = l.solution + "-3 2 0.2\n3 2\n", s = L.study(late, l.machine), g = L.grade(l, s);
    assert(!s.result.ok && s.partial === true && s.stoppedAt && s.stoppedAt.line === lines(late), "the study does not say where the job stopped: " + JSON.stringify(s.stoppedAt));
    assert(s.job && s.job.segments.length === whole.job.segments.length && s.dev && Math.abs(s.dev.stats.keptVolume - whole.dev.stats.keptVolume) < 1e-6, "what was written before the error is not planned and developed");
    assert(!g.pass && !g.steps.length && new RegExp("error in line " + lines(late)).test(g.message) && /written before that line/.test(g.message), "the grade of the stopped job: " + JSON.stringify(g));
    const early = L.study("LaserPower 50\n3 2\n-3 0 0.2\n3 0 0.2\nWrite\n", l.machine);
    assert(!early.job && !early.partial && early.done && !L.grade(l, early).pass, "a job with an error before its first exposure has something to show");
    return "stops at line " + s.stoppedAt.line + ", " + s.job.segments.length + " segments kept";
  });
  run("a job that the simulator stops at one of its limits is shown but never passes", () => {
    const s = L.study(l.solution + "var $k = 0\nvar $q = 0\nfor $k = 1 to 30000000\n  set $q = $k\nend\n", l.machine), g = L.grade(l, s);
    assert(s.result.ok && s.partial && s.stoppedAt && s.stoppedAt.code === "step-limit", "the step limit no longer ends a job with a warning: " + JSON.stringify(s.stoppedAt));
    assert(s.dev && Math.abs(s.dev.stats.keptVolume - whole.dev.stats.keptVolume) < 1e-6, "the job is not developed up to the limit");
    assert(!g.pass && /stopped this job at line \d+ before its end/.test(g.message) && /runs to its end/.test(g.message), "a job that did not run to its end passes, or the message does not say why: " + JSON.stringify(g));
  });
  run("free play is lenient, takes included files and a calibration; a lesson gets none of it unasked", () => {
    const odd = "LaserPower 50\nScanSpeed 10000\nMysteryCommand 3\n-3 0 0.2\n3 0 0.2\nWrite\n";
    const a = L.study(odd, Object.assign({ lenient: true }, l.machine)), b = L.study(odd, l.machine);
    assert(a.result.ok && a.strokes.length === 1 && a.result.problems.some((p) => p.level === "warning" && p.line === 3), "with lenient: true the unknown command is not skipped with a warning");
    assert(!b.result.ok && !b.job && b.result.problems.some((p) => p.level === "error" && p.line === 3), "without it the unknown command is no error");
    const inc = "LaserPower 50\nScanSpeed 10000\ninclude Parts/a.gwl\n";
    const f = L.study(inc, Object.assign({ files: { "a.gwl": "-3 0 0.2\n3 0 0.2\nWrite\n" } }, l.machine)), g = L.study(inc, l.machine);
    assert(f.result.ok && f.strokes.length === 1, "the included file was not read");
    assert(!g.result.ok && g.result.problems.some((p) => p.code === "include-missing" && p.wanted === "a.gwl"), "a missing file is not named (the page asks for it by this name)");
    const c = L.study(l.solution, Object.assign({ thresholdPercent: 45, damagePercent: 70 }, l.machine)), cal = c.job.model.calibration;
    assert(cal && cal.thresholdPercent === 45 && cal.damagePercent === 70 && c.strokes[0].width < whole.strokes[0].width, "the calibration does not reach the model");
    assert(!whole.job.model.calibration, "a study without a calibration has one");
  });
  run("the dose field has the budget of the picture, and finish() says what became of every piece of the job", () => {
    const bx = L.examples.find((x) => x.id === "block"), fine = L.study(bx.script, bx), old = L.study(bx.script, Object.assign({}, bx, { maxCells: 300000, maxSide: 160 }));
    const n = (s) => s.field.dims[0] * s.field.dims[1] * s.field.dims[2];
    assert(n(fine) > 900000 && n(fine) <= 1200000 && Math.max.apply(null, fine.field.dims) <= 400, "the field of the block example has " + n(fine) + " samples, " + Array.from(fine.field.dims).join(" x "));
    assert(n(old) <= 300000 && Math.max.apply(null, old.field.dims) <= 160, "maxCells and maxSide do not reach the field: " + Array.from(old.field.dims).join(" x "));
    const ds = L.examples.find((x) => x.id === "dose-series"), d = L.study(ds.script, ds);
    assert(d.fine && d.fates && d.fates.length === d.job.segments.length, "no fates for the segments of the dose series");
    const gone = d.strokes.filter((k) => k.stays === false).length, washed = Array.from(d.fates).filter((v) => v === 1).length;
    assert(gone >= 1 && gone < d.strokes.length && washed === gone, "the fates (" + washed + " washed) disagree with the strokes (" + gone + " do not stay): the picture and the table would differ");
    assert(d.strokes.every((k) => k.glass === false), "a line of the dose series counts as written into the glass");
    // no lesson keeps a coarser field of its own (see OLD_FIELD in lessons.js): every lesson is studied on the field that the picture has too
    const pinned = L.lessons.filter((q) => q.machine.maxCells || q.machine.maxSide).map((q) => q.id).sort().join();
    assert(pinned === "", "a lesson is pinned to a dose field of its own again: " + pinned);
    for (const id of ["wg-cross", "wg-stoptip"]) {
      const q = L.lessons.find((x) => x.id === id), s = L.study(q.solution, q.machine);
      assert(s.fine && s.cells === 1200000 && L.grade(q, s).pass && !L.grade(q, L.study(q.starter, q.machine)).pass, id + " on the common field: its solution does not pass, or its starter does");
    }
    return n(fine) + " samples (" + Array.from(fine.field.dims).join(" x ") + "), before " + n(old);
  });
  run("the work budget of free play: a loop that writes the same line again and again is cut to its first exposures; no script of the lab is touched", () => {
    const t0 = worked(), s = L.begin(RUNAWAY, { objective: "63x-dill", resist: "ip-dip", lenient: true, work: 6e7 });
    assert(s.result.ok && s.stoppedAt && s.stoppedAt.code === "event-limit", "the loop no longer reaches the limit of the simulator: adapt this test");
    assert(s.cut && s.cut.of > 150000 && s.cut.shown >= 1 && s.cut.shown < 1000 && s.partial && s.job.segments.length === s.cut.shown, "the job is not cut: " + JSON.stringify(s.cut));
    s.field.addUntil(Infinity, Infinity); L.finish(s);
    const took = worked() - t0;
    assert(s.dev && s.dev.stats.keptVolume > 0 && took < 8000, "the cut job took " + took + " ms");
    assert(!L.grade(l, s).pass, "a cut job passes a lesson");
    const all = L.lessons.map((q) => [q.id, q.solution, q.machine]).concat(L.examples.map((x) => ["example " + x.id, x.script, x]));
    for (const [id, script, m] of all) {
      const b = L.begin(script, { objective: m.objective, resist: m.resist, lenient: true, work: 6e7 });
      assert(!b.cut && !b.partial && b.cells === 1200000, id + " is cut or gets a coarser field under the budget of free play (" + b.cells + " samples)");
    }
    return "the first " + s.cut.shown + " of " + s.cut.of + " exposures, " + took + " ms; " + all.length + " scripts untouched";
  });

  /* A checklist says no more than the print report on the same page. */
  const SAYS = /stays? on the glass|and all of it stays|Nothing washes away|Every(?:thing| line) hardens|Both harden|both above the threshold|All layers stay/;
  // the report of a study as the page prints it, made anew here
  const verdictOf = (s) => require(path.join(ROOT, "assets", "lab", "sim.js")).inspect(s.job, s.dev)[0];
  // does the report let every line stay that hardens (facts.fates: 1 stays, 0 washes away, 2 not known), and is none of the
  // job centred in the glass?
  const allStay = (s) => { const f = verdictOf(s).facts; return f.sunk !== true && f.verdict !== "nothing" && f.verdict !== "unknown" && s.job.segments.every((g, i) => !(g.width > 0) || g.glass || f.fates[i] === 1); };
  run("a job written without the InvertZAxis line of the header never gets a tick on a line that says it hardens or stays, where the report says that its lines are centred in the glass", () => {
    const g1 = L.grade(l, L.study(variant(l.solution, [["InvertZAxis 1       % dip-in\n", ""]]), l.machine));
    assert(!g1.pass && g1.steps[0].ok && g1.steps[1].ok && !g1.steps[2].ok && !g1.steps[2].pending, "lesson 1 without the line: " + JSON.stringify(g1));
    assert(/^Everything hardens and stays on the glass \(now the print report says “The print stands in part”: Only the tops of the lines are written in resist.* is the line InvertZAxis 1 of the header missing\?\)$/.test(g1.steps[2].text), g1.steps[2].text);
    let sunk = 0, asked = 0;
    for (const q of L.lessons) {
      const script = q.solution.replace(/^InvertZAxis[^\n]*\n/m, ""), s = L.study(script, q.machine), g = L.grade(q, s), f = verdictOf(s).facts;
      assert(script !== q.solution, q.id + ": the header no longer sets InvertZAxis");
      if (f.sunk === true) { sunk++; assert(!g.pass, q.id + " passes although every line of the job is centred in the glass"); }
      for (const t of g.steps) if (t.ok && SAYS.test(t.text)) { asked++; assert(allStay(s), q.id + ": ticked against the report (" + verdictOf(s).title + "): " + t.text); }
    }
    assert(sunk >= 4, "only " + sunk + " lessons have all their lines centred in the glass without the line: adapt this test");
    return sunk + " lessons with every line centred in the glass, " + asked + " ticked line(s) that the report supports";
  });
  run("weak jobs: a line that says something stays is ticked only where the report lets every line that hardens stay, and it is not judged where the report cannot tell", () => {
    let ticked = 0, open = 0;
    const weak = [["loop", 36], ["woodpile", 38], ["support", 36], ["zdrive", 36.5], ["wg-line", 37], ["wg-bend", 42], ["wg-channel", 37], ["wg-block", 35.8], ["wg-block", 36.5], ["wg-select", 37.5], ["wg-joint", 37], ["wg-row", 36], ["wg-stoptip", 36], ["wg-honeycomb", 36], ["wg-helix", 37], ["feet", 42]];
    for (const [id, p] of weak) {
      const q = L.lessons.find((x) => x.id === id), script = q.solution.replace(/^(\s*LaserPower )\d+(?:\.\d+)?/gm, (m, a) => a + p), s = L.study(script, q.machine), g = L.grade(q, s), v = verdictOf(s);
      assert(script !== q.solution && s.fine, id + " at " + p + " %: the job is not changed, or its field does not follow the lines");
      for (const t of g.steps) {
        if (!SAYS.test(t.text) || t.pending) continue;
        if (t.ok) { ticked++; assert(allStay(s), id + " at " + p + " %: ticked against the report (" + v.title + "): " + t.text); }
        else { open++; assert(/\((?:now|not judged)\b|\(not ticked, for the same reason/.test(t.text), id + " at " + p + " %: a line is open and does not say why: " + t.text); if (v.facts.verdict === "unknown") assert(/\(not judged: the print report says “/.test(t.text) || /over-exposed \(now|do not harden\)/.test(t.text), id + " at " + p + " %: the report cannot tell, the list says: " + t.text); }
        // a number of loose parts stands in the list only where the report counts them
        const n = /now (\d+) (?:parts?|loose parts?)\b/.exec(t.text);
        if (n) assert(v.facts.washedParts === +n[1] && v.facts.partsCounted !== false, id + " at " + p + " %: the list counts " + n[1] + " loose parts, the report " + v.facts.washedParts + (v.facts.partsCounted === false ? " (not counted)" : ""));
      }
    }
    // the rule itself, with a report put in the place of the real one
    const wb = L.lessons.find((x) => x.id === "wg-block"), last = (facts, title) => {
      const s = L.study(wb.solution, wb.machine); s._report = [{ code: "verdict", level: "warning", title: title, text: "First sentence of the report. Second one.", facts: facts }];
      const g = L.grade(wb, s); return Object.assign({ pass: g.pass }, g.steps[g.steps.length - 1]);
    };
    const a = last({ verdict: "unknown", resolved: false, basis: "none" }, "Too coarse for a verdict"), b = last({ verdict: "part", resolved: false, basis: "lines", keptShare: null }, "The print stands in part"),
      c = last({ verdict: "part", resolved: true, basis: "field", washedVolume: 0, washedParts: 0, keptShare: 1 }, "The print stands in part"), d = last({ verdict: "part", resolved: true, basis: "field", washedVolume: 0.3, washedParts: 4, keptShare: 0.8 }, "The print stands in part");
    assert(!a.pass && !a.ok && /nothing is over-exposed \(not judged: the print report says “Too coarse for a verdict”: First sentence of the report\.\)$/.test(a.text), "a report that cannot tell: " + a.text);
    assert(!b.ok && /\(now the print report says “The print stands in part”: First sentence of the report\.\)$/.test(b.text) && !d.ok && /\(now 4 parts wash away: /.test(d.text), "a report that lets a part wash away (four parts, by its count): " + b.text + " | " + d.text);
    assert(c.ok && c.pass, "a report that lets everything stay that hardened: " + c.text);
    return weak.length + " weak jobs: " + ticked + " lines ticked, " + open + " open";
  });
  /* What a list says of a job that is spoiled in one place: nothing passes of which the report says that nothing hardens or
     stays, and no line shows a number that could not be worked out. */
  const BROKEN = /\b(?:Infinity|NaN|undefined|null)\b|\((?:now)?\s*[),;]/;      // (also an empty bracket)
  const SPOILED = [
    ["without InvertZAxis", (t) => t.replace(/^InvertZAxis[^\n]*\n/m, "")],
    ["with ZOffset 1", (t) => t.replace(/^FindInterfaceAt[^\n]*$/m, "$&\nZOffset 1")],
    ["with FindInterfaceAt 0.5", (t) => t.replace(/^(\s*FindInterfaceAt) [^\n]*$/gm, "$1 0.5")],
    ["at 20 %", (t) => t.replace(/^(\s*(?:Text)?LaserPower )\S+/gm, "$1" + "20")],
    ["without its Write lines", (t) => t.replace(/^\s*Write *\n/gm, "")],
  ];
  run("every solution without InvertZAxis, with ZOffset 1, with FindInterfaceAt 0.5, at 20 % and without Write: nothing passes where the report says that nothing hardens or stays, the message quotes the report, and no text shows a number that could not be worked out", () => {
    const passed = [], seen = {}, quoted = [];
    for (const q of L.lessons) for (const [name, change] of SPOILED) {
      // (on the field of 300 000 samples, the coarsest one the checks were tried on; a layer in the glass is a real way to begin, so the building lessons are not asked for it here)
      if (name === "with FindInterfaceAt 0.5" && q.track !== "basics") continue;
      const script = change(q.solution), s = L.study(script, Object.assign({}, q.machine, { maxCells: 300000 })), g = L.grade(q, s), rep = L.report(s), v = rep[0], f = v.facts, what = q.id + " " + name;
      assert(script !== q.solution, what + ": the job is not changed");
      const exposes = s.job.segments.length + s.job.dots.length > 0, none = exposes && f.verdict === "nothing";
      seen[name] = seen[name] || { nothing: 0, all: 0 }; seen[name].all++; if (none) seen[name].nothing++;
      if (g.pass) passed.push(what);
      if (none) {
        assert(!g.pass, what + " passes, and the report says “" + v.title + "”");
        assert(g.steps.some((t) => !t.ok), what + ": every line is ticked, and the report says “" + v.title + "”");
        assert(g.message.toLowerCase().indexOf("the print report says “" + v.title.toLowerCase() + "”") >= 0, what + ": the message does not quote the report: " + g.message);
        for (const t of g.steps) assert(!(t.ok && SAYS.test(t.text)), what + ": ticked, and the report says “" + v.title + "”: " + t.text);
        for (const t of g.steps) assert(!/\d+ loose parts?\b|\d+ parts? wash/.test(t.text), what + ": loose parts are counted, and the report says “" + v.title + "”: " + t.text);
        quoted.push(q.id);
      }
      // the texts of the check itself, and what grade() makes of them
      for (const t of (q.check(s) || []).concat(g.steps, [{ text: g.message }], rep.map((x) => ({ text: x.title + " " + x.text })))) assert(!BROKEN.test(t.text), what + ": " + t.text);
    }
    assert(seen["with ZOffset 1"].nothing >= 20 && seen["at 20 %"].nothing >= 20 && seen["with FindInterfaceAt 0.5"].nothing >= 5, "the spoiled jobs still leave something on the glass: adapt this test: " + JSON.stringify(seen));
    return Object.keys(seen).map((n) => seen[n].nothing + " of " + seen[n].all + " leave nothing " + n).join("; ") + "; still pass: " + (passed.join(", ") || "none");
  });
  run("what a list has no number for it says in words: a job at 20 %, a helix, a stop tip and a cross written into the glass, a bar that does not harden", () => {
    // rods that lie in the glass are named as that, not as rods that wash away: the report lets the others stand
    const wood = basic("woodpile"), sunk = L.study(wood.solution.replace(/^FindInterfaceAt 0 /m, "FindInterfaceAt 0.5 "), wood.machine), rods = L.grade(wood, sunk);
    assert(L.report(sunk)[0].facts.verdict === "stands" && !rods.pass && rods.steps.some((q) => !q.ok && /^All layers stay on the glass \(now 5 of 40 rods lie in the glass, where nothing hardens\)$/.test(q.text)), "the woodpile half a micrometre lower: " + rods.steps.map((q) => q.text).join(" | "));
    const first = (id, change) => { const q = L.lessons.find((x) => x.id === id); return L.grade(q, L.study(change(q.solution), q.machine)).steps; };
    const weak = SPOILED[3][1], turned = SPOILED[0][1];
    for (const id of ["wg-line", "wg-bend", "wg-channel", "wg-row", "wg-honeycomb", "wg-helix", "wg-block", "wg-select", "wg-twopower", "wg-stoptip", "wg-joint", "feet"]) assert(/ \(now nothing hardens\)$/.test(first(id, weak)[0].text), id + " at 20 %: " + first(id, weak)[0].text);
    const h = first("wg-helix", turned), t = first("wg-stoptip", turned)[0].text, c = first("wg-cross", turned)[0].text, b = first("support", weak)[2].text;
    assert(/open at the top \(now it is only 0\.\d µm high: \d+ of \d+ lines were written into the glass, at z below 0\./.test(h[0].text) && h[2].pending && h[3].pending && !/\(/.test(h[2].text + h[3].text), "the helix in the glass: " + h.map((q) => q.text).join(" | "));
    assert(/over at least 2 µm \(now no polymer lies on the glass around its middle, so there is no width to measure: \d+ of \d+ lines were written into the glass/.test(t), "the stop tip in the glass: " + t);
    assert(/long and even \(now no polymer lies 0\.3 µm above the glass, where the arms are looked for: /.test(c), "the cross in the glass: " + c);
    assert(/^The bar stays \(now it does not harden: raise LaserPower\)$/.test(b), "the bar at 20 %: " + b);
    // a check that has a number it could not work out after all: its remark is left out, the line stays open
    const s = whole, g = L.grade({ id: "test", check: () => [{ ok: false, text: "A wall of 2 µm (now Infinity to -Infinity µm wide (all of it))" }, { ok: false, text: "A core about 8 µm tall (now )" }, { ok: true, text: "It is 2 (µm) wide" }] }, s).steps.map((q) => q.text);
    assert(g[0] === "A wall of 2 µm (now there is nothing to measure)" && g[1] === "A core about 8 µm tall (now there is nothing to measure)" && g[2] === "It is 2 (µm) wide", g.join(" | "));
  });
  run("the verdict of the report is the judge: a list whose own lines are all ticked does not pass a job of which nothing stays, and what a line of a job becomes is read from the fates of the report", () => {
    // the report of a study with other facts in it, as the rule reads them
    const told = (s, change) => { const r = L.report(s), v = r[0], f = Object.assign({}, v.facts, { fates: v.facts.fates, dotFates: v.facts.dotFates }); s._report = [Object.assign({}, v, { facts: f })].concat(r.slice(1)); change(f, s._report[0]); return s; };
    const mine = { id: "test", next: "", check: () => [{ ok: true, text: "One line is written" }, { ok: true, text: "No line is over-exposed" }] }, fresh = () => L.study(l.solution, l.machine);
    assert(L.grade(mine, fresh()).pass && L.grade(mine, fresh()).steps.length === 2, "a job that stands does not pass");
    const g = L.grade(mine, told(fresh(), (f, v) => { f.verdict = "nothing"; f.fates = new Uint8Array(f.fates.length); v.title = "Nothing stays"; v.text = "What hardened floats at 1.2 µm. Lower it."; }));
    assert(!g.pass && g.steps.length === 3 && g.steps[2].text === "Something of the print stays on the glass (now the print report says “Nothing stays”: What hardened floats at 1.2 µm.)" && /^Not yet: the print report says “Nothing stays”: What hardened floats at 1\.2 µm\. 1 of 3 still open\.$/.test(g.message), JSON.stringify(g));
    // one of the two trajectories of lesson 1 is not there after development, or its fate is not known
    const one = (fate) => L.grade(l, told(fresh(), (f, v) => { f.verdict = "part"; f.fates = Uint8Array.from(f.fates); f.fates[0] = fate; v.title = "The print stands in part"; v.text = "Most of it stays. 1 line washes away."; })), a = one(0), b = one(2);
    assert(!a.pass && /^Everything hardens and stays on the glass \(now 1 washes away\)$/.test(a.steps[2].text), "a line that the report lets wash away: " + a.steps[2].text);
    assert(!b.pass && /^Everything hardens and stays on the glass \(now the print report says “The print stands in part”: 1 line washes away\.\)$/.test(b.steps[2].text), "a line whose fate the report does not know: " + b.steps[2].text);
    // and a job that stands in part only because some lines never harden keeps its tick (the dose test of lesson 9 has weak fields)
    const q = basic("array"), s = L.study(q.solution, q.machine), f = L.report(s)[0].facts, d = L.grade(q, s);
    assert(d.pass && s.job.segments.some((k, i) => !(k.width > 0) && f.fates[i] === 0) && s.job.segments.every((k, i) => !(k.width > 0) || f.fates[i] === 1), "the dose test of lesson 9: " + d.steps.map((x) => x.text).join(" | "));
  });
  run("lesson 9 asks that the lines stay on the glass, lesson 10 that the whole line lies there: neither passes a job that floats, that lies in the glass, or that is centred in it", () => {
    const q = basic("array"), p = basic("stitching"), at = (x, script) => { const s = L.study(script, x.machine); return { g: L.grade(x, s), v: L.report(s)[0] }; };
    for (const [name, change] of SPOILED.slice(0, 3)) {
      const a = at(q, change(q.solution)), b = at(p, change(p.solution)), line = a.g.steps.find((t) => /^Every line that hardens stays on the glass/.test(t.text));
      assert(!a.g.pass && line && !line.ok && /\(now the print report says “/.test(line.text), "lesson 9 " + name + " (" + a.v.title + "): " + a.g.steps.map((t) => (t.ok ? "[x] " : "[ ] ") + t.text).join(" | "));
      assert(!b.g.pass && !b.g.steps[2].ok, "lesson 10 " + name + " (" + b.v.title + "): " + b.g.steps[2].text);
    }
    // the fields float, the label does not (ZOffset does not move text): the list quotes what washes away, not what stays
    assert(/ washes? away/.test(at(q, SPOILED[1][1](q.solution)).g.steps.find((t) => /^Every line that hardens/.test(t.text)).text), "lesson 9 with ZOffset 1 does not say that the lines wash away");
    // three pieces, the last one 1.5 µm above the glass: together they are no line on the sample
    const piece = (z) => "-51 0 " + z + "\n51 0 " + z + "\nWrite\n", three = (z) => "InvertZAxis 1\nFindInterfaceAt 0\nLaserPower 50\nScanSpeed 10000\nMoveStageX -100\n" + piece(0.2) + "MoveStageX 100\n" + piece(0.2) + "MoveStageX 100\n" + piece(z);
    const flat = at(p, three(0.2)), up = at(p, three(1.5));
    assert(flat.g.pass, "three pieces on the glass do not pass: " + flat.g.message);
    assert(!up.g.pass && !up.g.steps[2].ok && /\(now the print report says “/.test(up.g.steps[2].text), "a piece 1.5 µm above the glass (" + up.v.title + "): " + up.g.steps[2].text);
  });
  run("lesson 11: a block is solid when the report says that its filling is closed and that its lines stay; a closed block that floats is named", () => {
    const q = basic("sweep"), at = (change) => { const s = L.study(change(q.solution), q.machine); return { s, q: L.grade(q, s).steps[3] }; };
    for (const [name, change] of [["with ZOffset 1", SPOILED[1][1]], ["with its first layer at 0.8 µm", (t) => t.replace("for $z = 0.1 to 1.2", "for $z = 0.8 to 1.9")]]) {
      const x = at(change).q; assert(!x.ok && /\(now 0 of 6 solid; at 40, 45, 50 % the filling is closed, but the block washes away: nothing holds it on the glass\)$/.test(x.text), "the series " + name + ": " + x.text);
    }
    const deep = at(SPOILED[0][1]).q; assert(!deep.ok && /\(now 0 of 6 solid;.*; most of every block lies in the glass: z has to lead away from it\)$/.test(deep.text), "the series without InvertZAxis: " + deep.text);
    // only the strongest block floats: the others are judged as before, and the series does not end with a solid block
    const last = at((t) => t.replace("      $x0 $y $z\n", "      if $i == 6\n        ZOffset 1\n      end\n      $x0 $y $z\n")).q;
    assert(!last.ok && /\(now 2 of 6 solid: 40, 45 %;.*; at 50 % the filling is closed, but the block washes away: nothing holds it on the glass\)$/.test(last.text), "one block that floats: " + last.text);
    // the list is the one in the facts of the verdict: closes false is not solid, null is not judged
    const facts = (closes) => { const s = L.study(q.solution, q.machine), r = L.report(s), f = r[0].facts; const old = f.fills || r.find((x) => x.code === "fills").fills;
      f.fills = old.map((x) => Object.assign({}, x, { closes: x.power > 47 ? closes : x.closes === undefined ? x.closed : x.closes })); return L.grade(q, s).steps[3]; };
    assert(facts(true).ok && /now 3 of 6 solid: 40, 45, 50 %/.test(facts(true).text), "the fills of the facts: " + facts(true).text);
    assert(!facts(false).ok && /now 2 of 6 solid: 40, 45 %/.test(facts(false).text) && !facts(null).ok && /not judged at 50 %/.test(facts(null).text), "a filling that does not close, or was not looked at: " + facts(false).text + " | " + facts(null).text);
  });
  run("a list that is not judged gives the distance of the samples as the report beside it does", () => {
    const w = wg("wg-line"), out = [];
    for (const [q, change] of [[w, [["$length = 10 ", "$length = 190 "]]], [w, [["$length = 10 ", "$length = 120 "]]], [L.lessons.find((x) => x.id === "wg-stoptip"), []]]) {
      const s = L.study(variant(q.solution, change), Object.assign({}, q.machine, change.length ? {} : { maxCells: 9000 })), g = L.grade(q, s), far = /its samples lie ([\d.]+ (?:nm|µm)) apart/.exec(g.message), all = L.report(s).map((x) => x.text).join(" ");
      const said = Array.from(all.matchAll(/samples(?: of the simulated volume)?(?: lie)? ([\d.]+ (?:nm|µm)) apart/g)).map((m) => m[1]);
      assert(far && said.length, q.id + ": the list or the report no longer gives the distance: adapt this test: " + g.message);
      assert(said.every((x) => x === far[1]), q.id + ": the list says " + far[1] + ", the report " + said.join(", "));
      out.push(far[1]);
    }
    return out.join(", ");
  });
  run("where the dose field cannot follow the single lines no lesson judges from it: the first line says why, the others wait, and nothing passes; the lessons that do without the field are judged at any size", () => {
    const free = L.lessons.filter((q) => q.coarse === true).map((q) => q.id).join();
    assert(free === "array,stitching,sweep", "the lessons that are judged without the dose field: " + free);
    for (const q of L.lessons) {
      // the solution on a field of 1500 samples
      const s = L.study(q.solution, Object.assign({}, q.machine, { maxCells: 1500 })), g = L.grade(q, s), full = q.check(L.study("% nothing\n", q.machine));
      assert(s.fine === false, q.id + ": 1500 samples follow its lines?");
      if (q.coarse === true) { assert(g.judged === true && g.pass, q.id + " is not judged, or its solution fails, on a coarse field: " + g.steps.filter((t) => !t.ok).map((t) => t.text).join(" | ")); continue; }
      assert(!g.pass && g.judged === false && g.reason === "coarse" && /^Not judged: /.test(g.message), q.id + " is judged from a field that cannot follow its lines: " + g.message);
      assert(g.steps.length === full.length && g.steps.every((t) => !t.ok) && / \(not judged: /.test(g.steps[0].text) && !g.steps[0].pending && g.steps.slice(1).every((t) => t.pending === true && !/\(/.test(t.text.replace(/\((?:channel|µm)[^)]*\)/, ""))), q.id + ": " + g.steps.map((t) => (t.ok ? "[x] " : t.pending ? "[.] " : "[ ] ") + t.text).join(" | "));
    }
    // a straight core 190 µm long (its length is a variable of the script): a field of 1.2 million samples has samples half a micrometre apart there
    const w = wg("wg-line"), s = L.study(variant(w.solution, [["$length = 10 ", "$length = 190 "]]), w.machine), g = L.grade(w, s);
    assert(!s.fine && g.judged === false && /the dose field is too coarse to follow its single lines: its samples lie \d+ nm apart\. A smaller job is judged\)$/.test(g.steps[0].text), g.steps[0].text);
    // a row of eight blocks is too long for the field, and is judged all the same: its fills are read from the report. A block that the report does not list is not judged
    const p = basic("sweep"), row = (n) => { const r = L.study(variant(p.solution, [["for $i = 1 to 6", "for $i = 1 to " + n], ["$first = 25\n", "$first = 30\n"], ["$step = 5\n", "$step = 1.5\n"]]), p.machine); return { r, g: L.grade(p, r) }; };
    const eight = row(8), many = row(14);
    assert(eight.r.fine === false && eight.g.pass, "eight blocks: " + eight.g.steps.map((t) => t.text).join(" | "));
    assert(many.r.fine === false && !many.g.pass && /not judged at [\d., ]+ %: the print report does not say whether the filling is closed there, or whether it stays\)$/.test(many.g.steps[3].text), "fourteen blocks: " + many.g.steps[3].text);
    return "judged without the field: " + free;
  });
  run("a job that is too large for a lesson is not judged: the list says how many lines it has and how many a lesson judges, for each limit of the page", () => {
    const HEAD = "InvertZAxis 1\nFindInterfaceAt 0\nLaserPower 50\nScanSpeed 10000\nvar $i = 0\nvar $j = 0\nvar $x = 0\nvar $x1 = 0\nvar $y = 0\n", asPage = { work: 6e7, lesson: true };
    const same = (n) => HEAD + "for $i = 1 to " + n + "\n  -3 0 0.2\n  3 0 0.2\n  Write\nend\n", grid = (a, b) => HEAD + "for $i = 1 to " + a + "\n  set $x = $i * 0.3 - 90\n  set $x1 = $x + 0.2\n  for $j = 1 to " + b + "\n    set $y = $j * 0.3 - 75\n    $x $y 0.2\n    $x1 $y 0.2\n    Write\n  end\nend\n";
    const go = (script, o) => { const s = L.begin(script, Object.assign({}, l.machine, asPage, o || {})); if (s.field) s.field.addUntil(Infinity, Infinity); L.finish(s); return { s, g: L.grade(l, s) }; };
    const shape = (g, what) => assert(!g.pass && g.judged === false && g.reason === "large" && g.steps.length === 3 && g.steps.every((t) => !t.ok) && !g.steps[0].pending && g.steps[1].pending && g.steps[2].pending && /^A line of at least 2 µm is exposed \(not judged: this job is too l/.test(g.steps[0].text) && /^Not judged: this job is too l/.test(g.message), what + ": " + JSON.stringify(g));
    const digits = (t) => +t.replace(/\D/g, "");
    // more lines than the simulator keeps
    const a = go(grid(450, 500)); shape(a.g, "225 000 lines");
    const m = /^A line of at least 2 µm is exposed \(not judged: this job is too large for a lesson \(([\d ]+) lines; a lesson judges up to about ([\d ]+)\)\)$/.exec(a.g.steps[0].text);
    assert(a.s.stoppedAt && a.s.stoppedAt.code === "event-limit" && m && digits(m[1]) === 225000 && Math.abs(digits(m[2]) / (a.s.result.stats.paths) - 1) < 0.06, "225 000 lines: " + a.g.steps[0].text);
    // the same place written again and again: beyond the budget of the dose field
    const b = go(same(1000)); shape(b.g, "one line 1000 times");
    const k = /too large for a lesson \(([\d ]+) line segments; a lesson judges up to about ([\d ]+) that lie as close to each other as these\)/.exec(b.g.steps[0].text);
    assert(b.s.cut && !b.s.stoppedAt && k && digits(k[1]) === 1000, "one line 1000 times: " + b.g.steps[0].text);
    // and that number is true: a tenth fewer are judged, a tenth more are not
    const begin = (n) => L.begin(same(n), Object.assign({}, l.machine, asPage)), most = digits(k[2]);
    assert(!begin(Math.round(0.9 * most)).cut && begin(Math.round(1.1 * most)).cut, "a lesson does not judge up to about " + most + " such lines");
    assert(begin(Math.round(0.9 * most)).cells >= 300000 && L.begin(same(1000), Object.assign({ work: 6e7 }, l.machine)).cells < 300000, "a lesson gets a coarser field than its checks were tried on, or free play stops where a lesson does");
    // a loop that does not end
    const c = go(l.solution + "var $k = 0\nvar $q = 0\nfor $k = 1 to 30000000\n  set $q = $k\nend\n"); shape(c.g, "a loop without end");
    assert(/this job is too long for a lesson \(the simulator stopped this job at line \d+ before its end, with 2 lines written; a lesson judges a job that runs to its end\)/.test(c.g.steps[0].text) && /Look at the loops of the script/.test(c.g.message), "a loop without end: " + c.g.message);
    // no starter and no solution comes near any of it, and an error in the script still has no list
    for (const q of L.lessons) for (const script of [q.starter, q.solution]) { const s = L.begin(script, Object.assign({}, q.machine, asPage)); assert(!s.cut && !s.partial && s.cells === 1200000, q.id + " is cut or gets a coarser field as a lesson of the page"); }
    const e = L.grade(l, L.study(l.solution + "3 2\n", l.machine)); assert(!e.pass && !e.steps.length && e.judged === undefined && /error in line/.test(e.message), "a script with an error: " + JSON.stringify(e));
    return "225 000 lines: " + m[0].replace(/^.*lesson \(/, "(") + "; " + k[0].replace(/^.*lesson \(/, "(");
  });

  // What became of a line (study.strokes of finish) where the glass is in the way.
  run("finish: a line written into the glass hardens nothing and does not stay, whatever stands above it; a line centred below the surface says how far its top reaches into the resist; a line of an included file knows its file", () => {
    const HEAD = "InvertZAxis 1\nGalvoScanMode\nContinuousMode\nFindInterfaceAt 0\nLaserPower 50\nScanSpeed 10000\n", on = { objective: "63x-dill", resist: "ip-dip" };
    // two lines one above the other: the first 3 µm inside the glass, the second in the resist above it
    const s = L.study(HEAD + "-3 0 -3\n3 0 -3\nWrite\n-3 0 0.2\n3 0 0.2\nWrite\n", on), a = s.strokes[0], b = s.strokes[1];
    assert(s.strokes.length === 2 && s.fine, "the study of the two lines: " + s.strokes.length + " strokes, fine " + s.fine);
    assert(a.glass === true && a.hardens === false && a.stays === false && a.washes === false && a.kept === 0 && a.inGlass === 1 && a.pieces === 1, "the line in the glass: " + JSON.stringify({ glass: a.glass, hardens: a.hardens, stays: a.stays, washes: a.washes, kept: a.kept, inGlass: a.inGlass }));
    assert(b.glass === false && b.hardens === true && b.stays === true && b.inGlass === 0 && b.above === 0, "the line above it: " + JSON.stringify({ glass: b.glass, hardens: b.hardens, stays: b.stays, above: b.above }));
    assert(s.fates && s.fates[0] === 1 && s.fates[1] === 0, "the fates of the two pieces: " + Array.from(s.fates || []).join());
    // a line centred 0.2 µm below the surface (a job without InvertZAxis on a dip-in objective): only its top is in the resist
    const t = L.study(HEAD.replace("InvertZAxis 1\n", "") + "-3 0 0.2\n3 0 0.2\nWrite\n", on), c = t.strokes[0];
    assert(c && c.glass === false && c.sunk === 1 && c.above > 0.02 && c.above < c.height / 2, "the line centred in the glass: " + JSON.stringify(c && { glass: c.glass, sunk: c.sunk, above: c.above, height: c.height }));
    // a line of an included file: its own line number, the file, and the line of the job that includes it
    const u = L.study(HEAD + "include part.gwl\n-3 1 0.2\n3 1 0.2\nWrite\n", { objective: "63x-dill", resist: "ip-dip", files: { "part.gwl": "% a part\n-3 0 0.2\n3 0 0.2\nWrite\n" } });
    assert(u.strokes.length === 2 && u.strokes[0].line === 4 && u.strokes[0].file === "part.gwl" && u.strokes[0].mainLine === 7 && u.strokes[1].line === 10 && u.strokes[1].file === null && u.strokes[1].mainLine === null,
      "the places of the strokes: " + JSON.stringify(u.strokes.map((k) => [k.line, k.file, k.mainLine])));
    // the block example anchors its first layer in the glass: those lines are not said to stay, the rest are
    const x = L.study(L.examples.filter((q) => q.id === "block")[0].script, on), inGlass = x.strokes.filter((k) => k.glass);
    assert(inGlass.length > 0 && inGlass.every((k) => !k.hardens && k.stays === false) && x.strokes.filter((k) => !k.glass).every((k) => k.stays === true), "the block example: " + inGlass.length + " of " + x.strokes.length + " lines in the glass");
    return "in the glass: hardens " + a.hardens + ", stays " + a.stays + "; centred below the surface: " + Math.round(c.above * 1000) + " nm of " + Math.round(c.height * 1000) + " nm in the resist; block example " + inGlass.length + " of " + x.strokes.length + " lines in the glass";
  });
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
  // o.store: what an earlier visit left in this browser. It is put there from another file of the site (all files of
  // file:// share one store), before the page is opened. NOT from an init script: that runs at the very start of a
  // document, before the browser has taken up the new document of a file, and a store that is touched then is never
  // connected to the browser: what the page writes stays in its own copy, and after a reload the store is empty (in
  // 9 of 21 runs; 0 of 41 when nothing touches it that early, as on a visit).
  if (o.store !== undefined) {
    await page.goto(STORE_FROM);
    await page.evaluate((v) => localStorage.setItem("dlw-print-lab", v), typeof o.store === "string" ? o.store : JSON.stringify(o.store));
  }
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
        // in a lesson: free play skips a command it does not know and runs the job (see "free play skips a command ..." below)
        const r = await runIn(page, L.lessons[0].id, "LaserPower 50\nScanSpeed 10000\n0 0 0.2\nWrte\n3 0 0.2\nWrite\n");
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
        // (the search also lists the commands that are accepted without effect, see the check of the command list below: here the commands of the subset are counted)
        const n = await page.locator("#command-list button[data-kind=reference]").count();
        assert(n >= 6 && n < 20, "the search for 'offset' gives " + n + " commands of the subset");
      });
      await check("page: report findings jump to their line; the dose chart follows its sliders; variables and log are filled", async () => {
        await runIn(page, null, "LaserPower 50\nScanSpeed 10000\nvar $d = 0.6\nMessageOut \"hello\"\n-3 0 0.2\n3 0 0.2\nWrite\n-3 $d 0.2\n3 $d 0.2\nWrite\n-3 3 2\n3 3 2\nWrite\n");
        const m = await page.evaluate(() => ({ vars: document.getElementById("variables").textContent, log: document.getElementById("log").textContent, settings: document.getElementById("settings").textContent,
          note: document.getElementById("chart-note").textContent, jump: [...document.querySelectorAll("#report button")].map((b) => b.textContent) }));
        assert(/\$d/.test(m.vars) && /0\.6/.test(m.vars) && /hello/.test(m.log) && /assumed/.test(m.settings), "variables, state or log are not filled");
        assert(/2 hardened stretches/.test(m.note), "the default cut does not cross the two lines: " + m.note);
        // (an arch: the cut across the middle of its path at the height of its feet meets nothing, so the chart opens where the net dose is highest)
        await runIn(page, null, "InvertZAxis 1\nLaserPower 50\nScanSpeed 5000\nvar $x = 0\nvar $z = 0\nfor $a = 0 to 3.1416 step 0.2618\n  set $x = 4 * cos($a)\n  set $z = 4 * sin($a)\n  $x 0 $z\nend\nWrite\n");
        const arch = await page.evaluate(() => document.getElementById("chart-note").textContent);
        assert(/On this cut: 1 hardened stretch, /.test(arch), "the chart of an arch opens where nothing hardens: " + arch);
        await runIn(page, null, "LaserPower 50\nScanSpeed 10000\nvar $d = 0.6\nMessageOut \"hello\"\n-3 0 0.2\n3 0 0.2\nWrite\n-3 $d 0.2\n3 $d 0.2\nWrite\n-3 3 2\n3 3 2\nWrite\n");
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
    await check("link #example=block opens that practice piece in free play, the old #example=woodpile the structure that took its place; a changed address opens the next job", async () => {
      const { ctx, page, errs } = await open(browser, { hash: "#example=block" });
      const x = L.examples.find((e) => e.id === "block");
      const m = await page.evaluate(() => ({ lesson: window.PrintLabPage.state.lesson, script: window.PrintLabPage.getScript(), examples: document.querySelectorAll("#examples button").length, structures: document.querySelectorAll("#structures button").length, hidden: document.getElementById("free-examples").hidden }));
      assert(m.lesson === "free" && m.script === x.script && m.examples === L.examples.length && m.structures === GROUP.list.length && !m.hidden, "the practice piece did not open, or the menu is not complete: " + JSON.stringify([m.lesson, m.examples, m.structures, m.hidden]));
      await page.evaluate(() => { location.hash = "#example=woodpile"; });
      await page.waitForFunction((s) => window.PrintLabPage.getScript() === s, GROUP.get("woodpile").script, { timeout: 30000 });
      // an old piece that no structure took the place of: what a first visit shows
      await page.evaluate(() => { location.hash = "#example=text"; });
      await page.waitForFunction((s) => window.PrintLabPage.getScript() === s, GROUP.get("honeycomb-block").script, { timeout: 30000 });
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

    // free play after the repair of the lab: its own machine, included files, jobs that stop early, errors that keep the last
    // picture, one result for report and picture, and what is not on the way to the first picture. Every job is written here.
    const NEWCOMER = "LaserPower 50\nScanSpeed 10000\nvar $z = 0\nvar $y = 0\nfor $z = 0.2 to 1.4 step 0.3\n  for $y = -1 to 1 step 0.2\n    -3 $y $z\n    3 $y $z\n    Write\n  end\nend\n";
    const TWO = "InvertZAxis 1\nFindInterfaceAt 0\nLaserPower 50\nScanSpeed 10000\n-3 0 0.2\n3 0 0.2\nWrite\n-3 1 0.2\n3 1 0.2\nWrite\n";
    const b64 = (text) => Buffer.from(text, "utf8").toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    const isDone = (page, what) => page.waitForFunction(what, null, { timeout: 20000 });
    // what free play shows of its machine and of the job that ran
    const freeNow = (page) => page.evaluate(() => {
      const P = window.PrintLabPage, c = document.getElementById("machine-choice"), s = P.study, text = (id) => document.getElementById(id).textContent.replace(/\s+/g, " ").trim();
      return { lesson: P.state.lesson, objective: s.objective, resist: s.resist, menu: document.getElementById("objective").value, why: c.hidden ? "" : c.dataset.why, choice: c.hidden ? "" : text("machine-choice"),
        kept: s.dev ? s.dev.stats.keptVolume : 0, script: P.getScript(), run: text("run-state"), machine: text("machine-note") };
    });
    // the cards of the page and the picture, for a job that ran, stopped early, or did not run at all
    const cardsNow = (page) => page.evaluate(() => {
      const P = window.PrintLabPage, p = P.player, rs = document.getElementById("run-state"), all = (q) => [...document.querySelectorAll(q)].map((e) => e.textContent.replace(/\s+/g, " ").trim());
      return { run: rs.textContent, bad: rs.classList.contains("bad"), script: rs.dataset.script, print: rs.dataset.print, report: all("#report li"), first: (document.querySelector("#report li") || {}).className || "",
        numbers: all("#numbers > div"), rows: document.querySelectorAll("#lines tbody tr").length, stale: all(".lab-stale").length, marked: document.querySelectorAll("[data-stale='1']").length,
        card: (all("#stage .pl-card")[0] || ""), canvas: !!document.querySelector("#stage canvas"), drawn: !!(p && p.job), stopped: p && p.stopped ? p.stopped.line : 0, status: all("#stage .s3d-status")[0] || "",
        shownIsStudy: P.shown === P.study, shownScript: P.shown ? P.shown.script : null, staleLine: P.stale ? P.stale.line : 0, held: P.held ? P.held.line : 0,
        partial: !!(P.study && P.study.partial), ok: !!(P.study && P.study.result.ok), marks: [...document.getElementById("ed-gutter").children].map((d, i) => (d.dataset.level ? d.dataset.level + (i + 1) : "")).filter(Boolean).join(" ") };
    });

    await check("free play: a first visit runs on 63× dip-in with IP-Dip; the job chooses the objective and one line says why; a choice by hand stays; links and examples", async () => {
      const { ctx, page, errs } = await open(browser, { hash: "#lesson=free" });
      let m = await freeNow(page);
      assert(m.lesson === "free" && m.objective === "63x-dill" && m.resist === "ip-dip" && m.menu === "63x-dill" && m.script === firstJob(), "the first visit: " + JSON.stringify(m).slice(0, 300));
      // The machine of free play is its base: 63× dip-in, or what the visitor chose in the menu. A job chooses for one
      // run only. A job as a newcomer writes it (no header, z counted upwards from the glass) would lie in the glass
      // when read as a dip-in job: it is shown with oil immersion, for this job only, and the line says what a
      // dip-in user does. The base stays, in the page and in the store, and the link names no objective.
      const base = (p) => (p || page).evaluate(() => { const P = window.PrintLabPage, f = (JSON.parse(localStorage.getItem("dlw-print-lab") || "{}").free) || {};
        return { free: P.state.free.objective, hand: P.state.free.hand, stored: f.objective, storedHand: f.hand || null, storedResist: f.resist, link: P.link().replace(/#script=[^&]*/, "#script=…").replace(/^.*#/, "#"),
          button: [...document.querySelectorAll("#machine-choice button")].map((x) => x.id + ": " + x.textContent).join(" | ") }; });
      await runIn(page, null, NEWCOMER); m = await freeNow(page); let k = await base();
      assert(m.objective === "63x" && m.menu === "63x" && m.why === "glass" && /no InvertZAxis line/.test(m.choice) && /44 of its 55 line segments lie in the glass/.test(m.choice) && /for this job only/.test(m.choice) &&
        /For a dip-in machine add InvertZAxis 1 at the top\.$/.test(m.choice) && m.kept > 0, "a job without header: " + JSON.stringify(m).slice(0, 600));
      assert(k.free === "63x-dill" && k.hand === null && k.stored === "63x-dill" && k.storedHand === null && !/objective=/.test(k.link) && /resist=ip-dip/.test(k.link), "the job's choice was written into the base, or into the link: " + JSON.stringify(k));
      // the next job starts from the base again: one that states InvertZAxis 0 stays there, although most of it then
      // lies in the glass; the line says where to read why, and offers the other objective
      await runIn(page, null, "InvertZAxis 0\n" + NEWCOMER); m = await freeNow(page); k = await base();
      assert(m.objective === "63x-dill" && m.menu === "63x-dill" && m.why === "stated" && /InvertZAxis 0 in line 1/.test(m.choice) && /lie in the glass/.test(m.choice) && /print report says why/.test(m.choice) && /machine-other: Show it with 63× oil immersion/.test(k.button),
        "a job that states InvertZAxis 0 does not stay on the base: " + JSON.stringify([m, k]).slice(0, 700));
      // a bare job that fits a dip-in machine stays there too: the objective of the job before it is not kept
      await runIn(page, null, "LaserPower 50\nScanSpeed 10000\n-3 0 0\n3 0 0\nWrite\n"); m = await freeNow(page);
      assert(m.objective === "63x-dill" && m.why === "none" && m.kept > 0, "a bare job at z = 0 after one that was shown with oil immersion: " + JSON.stringify(m).slice(0, 400));
      await runIn(page, null, "InvertZAxis 1\n" + NEWCOMER); m = await freeNow(page);
      assert(m.objective === "63x-dill" && m.why === "invert" && /InvertZAxis 1 in line 1/.test(m.choice) && m.kept > 0, "the same job with InvertZAxis 1: " + JSON.stringify(m).slice(0, 400));
      // what counts is the value where the job first writes: the last of two lines before it; a line after it comes too late
      await runIn(page, null, "InvertZAxis 0\nInvertZAxis 1\n" + NEWCOMER); m = await freeNow(page);
      assert(m.objective === "63x-dill" && m.why === "invert" && /InvertZAxis 1 in line 2/.test(m.choice), "InvertZAxis 0, then 1, before the first exposure: " + JSON.stringify(m).slice(0, 400));
      await runIn(page, null, "LaserPower 50\nScanSpeed 10000\n-3 0 0.2\n3 0 0.2\nWrite\nInvertZAxis 1\n-3 1 0.2\n3 1 0.2\nWrite\n"); m = await freeNow(page);
      assert(m.objective === "63x-dill" && m.why === "stated" && /writes before its InvertZAxis line \(line 6\)/.test(m.choice), "InvertZAxis 1 after the first exposure: " + JSON.stringify(m).slice(0, 400));
      // a choice in the menu is the visitor's own: it is stored, holds against the job, and is given back with the button
      await runIn(page, null, "InvertZAxis 1\n" + NEWCOMER);
      await page.selectOption("#objective", "63x");
      await isDone(page, () => window.PrintLabPage.study.done && window.PrintLabPage.study.objective === "63x");
      await page.evaluate(async () => { await window.PrintLabPage.run({ play: false }); }); m = await freeNow(page); k = await base();
      assert(m.objective === "63x" && m.why === "hand" && /You chose the objective/.test(m.choice) && k.stored === "63x" && k.storedHand && k.storedHand.by === "hand" && /objective=63x&/.test(k.link), "a choice by hand does not stay: " + JSON.stringify([m, k]).slice(0, 600));
      await page.click("#machine-auto");
      await isDone(page, () => window.PrintLabPage.study.done && window.PrintLabPage.study.objective === "63x-dill");
      // an objective that is not one of the two 63×: the line never says that the job chose it, says that the resist
      // came along, and the button leads back to the machine of free play
      await page.selectOption("#objective", "25x");
      await isDone(page, () => window.PrintLabPage.study.done && window.PrintLabPage.study.objective === "25x");
      await page.evaluate(async () => { await window.PrintLabPage.run({ play: false }); }); m = await freeNow(page); k = await base();
      assert(m.objective === "25x" && m.resist === "ip-s" && m.why === "hand" && /You chose the objective \(25× dip-in\)/.test(m.choice) && /a job chooses only between the two 63× objectives/.test(m.choice) && /The resist changed to IP-S, which belongs to this objective/.test(m.choice) &&
        !/job chose|The job sets|job only/.test(m.choice) && /machine-auto: Back to 63× dip-in/.test(k.button), "25× chosen by hand: " + JSON.stringify([m, k]).slice(0, 700));
      await runIn(page, null, NEWCOMER); m = await freeNow(page);
      assert(m.objective === "25x" && m.why === "hand" && !/job chose|job only/.test(m.choice), "25× by hand does not hold against a bare job: " + JSON.stringify(m).slice(0, 400));
      await page.click("#machine-auto");
      await isDone(page, () => window.PrintLabPage.study.done && window.PrintLabPage.study.objective === "63x");
      m = await freeNow(page); k = await base();
      assert(m.resist === "ip-dip" && m.why === "glass" && k.stored === "63x-dill" && k.storedHand === null && k.storedResist === "ip-dip", "back from 25×: " + JSON.stringify([m, k]).slice(0, 600));
      // after a reload the job chooses again, with the same sentence: nothing of its choice was kept
      await page.reload(); await page.waitForFunction(() => window.PrintLabPage, null, { timeout: 30000 }); await page.evaluate(() => window.PrintLabPage.ready);
      m = await freeNow(page); k = await base();
      assert(m.objective === "63x" && m.why === "glass" && /for this job only/.test(m.choice) && k.free === "63x-dill" && k.stored === "63x-dill", "after a reload: " + JSON.stringify([m, k]).slice(0, 600));
      await ctx.close();
      // A link that names an objective keeps it, one that names none follows the job; an example keeps its own. What
      // a link or an example brings holds for the visit: it is never stored as the visitor's own machine.
      const a = await open(browser, { hash: "#script=" + b64("InvertZAxis 1\n" + NEWCOMER) + "&objective=25x&resist=ip-s" }), ma = await freeNow(a.page), ka = await base(a.page);
      assert(ma.objective === "25x" && ma.resist === "ip-s" && ma.why === "link" && /holds for this visit and is not stored/.test(ma.choice) && ka.stored === "63x-dill" && ka.storedHand === null && ka.storedResist === "ip-dip" && /machine-auto: Use my own machine/.test(ka.button),
        "a link that names the objective does not keep it, or it was stored: " + JSON.stringify([ma, ka]).slice(0, 700));
      // (the same browser without the link: the visitor's own machine)
      const a2 = await a.ctx.newPage();
      await a2.goto(a.page.url().replace(/#.*$/, "#lesson=free")); await a2.waitForFunction(() => window.PrintLabPage, null, { timeout: 30000 }); await a2.evaluate(() => window.PrintLabPage.ready);
      const mo = await freeNow(a2);
      await a.ctx.close();
      assert(mo.objective === "63x-dill" && mo.resist === "ip-dip", "the machine of a link became the visitor's own: " + JSON.stringify(mo).slice(0, 300));
      const b = await open(browser, { hash: "#script=" + b64(NEWCOMER) }), mb = await freeNow(b.page);
      await b.ctx.close();
      assert(mb.objective === "63x" && mb.why === "glass", "a link that names no objective does not follow the job: " + JSON.stringify(mb).slice(0, 300));
      const c = await open(browser, { hash: "#example=block" }), mc = await freeNow(c.page), kc = await base(c.page);
      await c.ctx.close();
      assert(mc.objective === "63x-dill" && mc.why === "example" && kc.storedHand === null, "an example does not keep its objective: " + JSON.stringify([mc, kc]).slice(0, 400));
      assert(!errs.length && !a.errs.length && !b.errs.length && !c.errs.length, errs.concat(a.errs, b.errs, c.errs).join("\n"));
    });

    await check("free play: for a job without an InvertZAxis line the centre of each exposure decides: bare lines at z = 0.2 and a bare block are both shown with oil immersion, a job at z = 0 stays on the dip-in machine", async () => {
      const { ctx, page, errs } = await open(browser, { hash: "#lesson=free" });
      const HEAD = "LaserPower 50\nScanSpeed 10000\n", at = (z) => "-3 0 " + z + "\n3 0 " + z + "\nWrite\n-3 1 " + z + "\n3 1 " + z + "\nWrite\n";
      const glass = () => page.evaluate(() => { const c = window.PrintLabPage.choice; return c ? { why: c.why, below: c.below, left: c.left } : null; });
      // two single lines 0.2 µm above the glass: read as a dip-in job both are centred 0.2 µm below the surface, with
      // their tops in the resist. That counts as in the glass here, as a line that lies in it altogether does.
      await runIn(page, null, HEAD + at(0.2)); let m = await freeNow(page), c = await glass();
      assert(m.objective === "63x" && m.menu === "63x" && m.why === "glass" && c.below.n === 0 && c.below.sunk === 2 && c.left === 0, "bare lines at z = 0.2: " + JSON.stringify([m.objective, m.why, c]));
      assert(/no InvertZAxis line/.test(m.choice) && /both of its line segments are centred in the glass, with only the top in the resist; with 63× oil immersion none would/.test(m.choice) && /for this job only/.test(m.choice) &&
        /For a dip-in machine add InvertZAxis 1 at the top\.$/.test(m.choice) && m.kept > 0, "the sentence for bare lines at z = 0.2: " + m.choice);
      // the bare block of the newcomer gets the same machine, by the same rule
      await runIn(page, null, NEWCOMER); m = await freeNow(page); c = await glass();
      assert(m.objective === "63x" && m.why === "glass" && c.below.n === 44 && c.below.sunk === 11 && /44 of its 55 line segments lie in the glass and 11 more are centred in it/.test(m.choice), "the bare block: " + JSON.stringify([m.objective, m.why, c]) + " " + m.choice);
      // a job at z = 0 is centred ON the surface with either objective: it stays on the base
      await runIn(page, null, HEAD + at(0)); m = await freeNow(page); c = await glass();
      assert(m.objective === "63x-dill" && m.why === "none" && c.below.n === 0 && c.below.sunk === 0 && /this one is not/.test(m.choice) && m.kept > 0, "bare lines at z = 0: " + JSON.stringify([m.objective, m.why, c]) + " " + m.choice);
      // half of the lines at 0.2 and half at 0: half of the centres are below the surface, so the rule holds
      await runIn(page, null, HEAD + "-3 0 0.2\n3 0 0.2\nWrite\n-3 1 0\n3 1 0\nWrite\n"); m = await freeNow(page);
      assert(m.objective === "63x" && m.why === "glass" && /1 of its 2 line segments is centred in the glass/.test(m.choice), "one line of two at z = 0.2: " + m.choice);
      // fewer than half: the job stays, and the line says so
      await runIn(page, null, HEAD + at(0) + "-3 2 0.2\n3 2 0.2\nWrite\n"); m = await freeNow(page);
      assert(m.objective === "63x-dill" && m.why === "none" && /of this one fewer than half are/.test(m.choice), "one line of three at z = 0.2: " + m.choice);
      // a job that states InvertZAxis 0 stays on the base as before, whatever its lines do
      await runIn(page, null, "InvertZAxis 0\n" + HEAD + at(0.2)); m = await freeNow(page);
      assert(m.objective === "63x-dill" && m.why === "stated" && /centred in the glass/.test(m.choice), "InvertZAxis 0 with lines at z = 0.2: " + m.choice);
      await ctx.close();
      assert(!errs.length, errs.join("\n"));
    });

    await check("free play keeps its own machine: a lesson does not get it and does not change it, and it is there again after a reload; older and broken stored data are read", async () => {
      const { ctx, page, errs } = await open(browser, { hash: "#lesson=free" });
      await runIn(page, null, TWO + "% mine\n");
      await page.selectOption("#objective", "25x");
      await isDone(page, () => window.PrintLabPage.study.done && window.PrintLabPage.study.objective === "25x");
      const inLesson = await page.evaluate(async () => { const P = window.PrintLabPage; await P.openLesson("speed");
        return { objective: P.study.objective, resist: P.study.resist, hidden: ["machine-choice", "calibration", "files"].every((id) => document.getElementById(id).hidden) }; });
      assert(inLesson.objective === "63x-dill" && inLesson.resist === "ip-dip" && inLesson.hidden, "the lesson runs on free play's machine, or shows free play's controls: " + JSON.stringify(inLesson));
      const back = await page.evaluate(async () => { const P = window.PrintLabPage; await P.openFree(); return { objective: P.study.objective, resist: P.study.resist, script: P.getScript() }; });
      assert(back.objective === "25x" && back.resist === "ip-s" && /% mine/.test(back.script), "free play lost its machine or its job in the lesson: " + JSON.stringify(back).slice(0, 300));
      const reopen = async () => { await page.reload(); await page.waitForFunction(() => window.PrintLabPage, null, { timeout: 30000 }); await page.evaluate(() => window.PrintLabPage.ready);
        return page.evaluate(() => { const P = window.PrintLabPage; return { lesson: P.state.lesson, objective: P.study.objective, resist: P.study.resist, script: P.getScript(), done: !!P.state.done.line, free: JSON.stringify(P.state.free), cal: JSON.stringify(P.state.cal) }; }); };
      const again = await reopen(), stored = await page.evaluate(() => JSON.parse(localStorage.getItem("dlw-print-lab")));
      assert(again.lesson === "free" && again.objective === "25x" && again.resist === "ip-s" && stored.v === 4 && stored.free.objective === "25x" && stored.free.hand.by === "hand", "after a reload: " + JSON.stringify(again).slice(0, 300));
      // what the page stored before the repair (no machine of free play), then data with broken parts, then no JSON at all
      const put = (value) => page.evaluate((v) => localStorage.setItem("dlw-print-lab", v), value);
      await put(JSON.stringify({ lesson: "free", scripts: { free: TWO }, done: { line: true } }));
      const old = await reopen();
      assert(old.lesson === "free" && old.script === TWO && old.done && old.objective === "63x-dill" && old.resist === "ip-dip", "older stored data: " + JSON.stringify(old).slice(0, 300));
      await put(JSON.stringify({ v: 2, lesson: 7, scripts: "x", done: [1], free: { objective: "nonsense", resist: 5, hand: "yes", threshold: -3, damage: "a", files: [1, 2] } }));
      const odd = await reopen();
      assert(odd.lesson === "free" && odd.script === firstJob() && !odd.done && odd.objective === "63x-dill" && odd.free === JSON.stringify({ objective: "63x-dill", resist: "ip-dip", hand: null, files: {} }) && odd.cal === "{}",
        "stored data with broken parts: " + JSON.stringify([odd.lesson, odd.done, odd.objective, odd.free, odd.cal]));
      await put("{{{ no JSON");
      const none = await reopen();
      assert(none.lesson === "free" && none.script === firstJob() && none.objective === "63x-dill", "stored data that is no JSON: " + JSON.stringify([none.lesson, none.objective]));
      await ctx.close();
      assert(!errs.length, errs.join("\n"));
    });

    await check("free play: an included file can be added, looked at and removed, is stored and travels in the link; a link too long says that it holds the main job only", async () => {
      const { ctx, page, errs } = await open(browser, { hash: "#lesson=free" });
      const main = "InvertZAxis 1\nFindInterfaceAt 0\nLaserPower 50\nScanSpeed 10000\ninclude Parts\\Post.gwl\n", post = "-3 0 0.2\n3 0 0.2\nWrite\n";
      const read = (p) => (p || page).evaluate(() => { const P = window.PrintLabPage; return { ok: P.study.result.ok, lines: P.study.strokes.length, note: document.getElementById("files-note").textContent,
        list: [...document.querySelectorAll("#files-list li")].map((li) => li.textContent), view: document.getElementById("files-view").hidden ? null : document.getElementById("files-view").textContent,
        shown: !document.getElementById("files").hidden, stored: Object.keys((JSON.parse(localStorage.getItem("dlw-print-lab") || "{}").free || {}).files || {}).join(), said: document.getElementById("copy-state").textContent }; });
      await runIn(page, null, main);
      let m = await read();
      assert(m.shown && !m.ok && /'Post\.gwl'/.test(m.note) && !m.list.length, "the missing file is not asked for by its name: " + JSON.stringify(m));
      await page.setInputFiles("#files-input", { name: "post.GWL", mimeType: "text/plain", buffer: Buffer.from(post) });   // another spelling of the same name
      await isDone(page, () => window.PrintLabPage.study.done && window.PrintLabPage.study.result.ok);
      m = await read();
      assert(m.lines === 1 && m.list.length === 1 && /post\.GWL/.test(m.list[0]) && /3 lines/.test(m.list[0]) && m.stored === "post.GWL" && /1 file, kept/.test(m.note), "the added file: " + JSON.stringify(m));
      await page.click("#files-list button[data-act=look]");
      assert((await read()).view === post, "Look does not show the file");
      await page.click("#copy-link");
      // (what the page says about the link comes when the clipboard has answered)
      const says = (what) => page.waitForFunction((what) => document.getElementById("copy-state").textContent.indexOf(what) >= 0, what, { timeout: 10000 }).then(() => true, () => false);
      await says("with its 1 file.");
      const url = await page.inputValue("#link"); m = await read();
      assert(/&files=[A-Za-z0-9_-]+$/.test(url) && /with its 1 file\./.test(m.said), "the link does not carry the file, or does not say so: " + url.slice(-80) + " | " + m.said);
      const two = await open(browser, { hash: url.slice(url.indexOf("#")) }), got = await read(two.page);
      await two.ctx.close();
      assert(got.ok && got.lines === 1 && got.list.length === 1, "the link did not bring the file along: " + JSON.stringify(got));
      // a file too large for an address stays out of the link, and the page says so
      await page.evaluate(async (big) => { await window.PrintLabPage.addFiles({ "Big.gwl": big }); }, "% a long file\n" + "0 0 0.2\n".repeat(2500));
      await page.click("#copy-link");
      await says("holds the main job only");
      const url2 = await page.inputValue("#link"); m = await read();
      assert(!/&files=/.test(url2) && /holds the main job only/.test(m.said) && /2 files/.test(m.said), "a link too long: " + url2.slice(-60) + " | " + m.said);
      await page.evaluate(async () => { await window.PrintLabPage.addFiles({ "blocks.bin": "ab\u0000cd" }); });
      assert(/not a text file/.test((await read()).note), "a binary file is taken, or refused without a word");
      await page.click("#files-list li[data-file='post.GWL'] button[data-act=remove]");
      await isDone(page, () => window.PrintLabPage.study.done && !window.PrintLabPage.study.result.ok);
      m = await read();
      assert(/'Post\.gwl'/.test(m.note) && m.stored === "Big.gwl", "after Remove: " + JSON.stringify(m));
      await ctx.close();
      assert(!errs.length && !two.errs.length, errs.concat(two.errs).join("\n"));
    });

    await check("free play skips a command it does not know with a warning and runs the job; a lesson stops at it", async () => {
      const { ctx, page, errs } = await open(browser, { hash: "#lesson=free" });
      const odd = "InvertZAxis 1\nFindInterfaceAt 0\nLaserPower 50\nScanSpeed 10000\nMysteryCommand 3\n-3 0 0.2\n3 0 0.2\nWrite\n";
      const r = await runIn(page, null, odd), m = await cardsNow(page);
      assert(r.ok === true && r.rows === 1 && m.marks === "warning5 note8" && !m.bad && m.script === "warning" && !m.card && m.drawn, "free play: " + JSON.stringify(m).slice(0, 500));
      assert(/^1 line written · script: 1 warning, 1 note · print: 0 warnings · \d+ ms$/.test(m.run), "the line above the editor: " + m.run);
      const s = await runIn(page, L.lessons[0].id, odd), n = await cardsNow(page);
      assert(s.ok === false && s.pass === false && /error5/.test(n.marks) && n.bad, "a lesson: " + JSON.stringify(n).slice(0, 500));
      await ctx.close();
      assert(!errs.length, errs.join("\n"));
    });

    await check("a job that stops before its end is drawn, developed and reported up to there, and the report says where and why; in a lesson it does not pass", async () => {
      const { ctx, page, errs } = await open(browser, { hash: "#lesson=free" });
      await runIn(page, null, TWO); const whole = await cardsNow(page);
      const r = await runIn(page, null, TWO + "-3 2 0.2\n3 2\n"), m = await cardsNow(page);
      assert(r.ok === false && m.partial && m.drawn && m.stopped === 12 && !m.card && !m.stale, "the job is not drawn up to its error: " + JSON.stringify(m).slice(0, 500));
      assert(/^stops at line 12 · 2 lines written · script: 1 error, /.test(m.run) && m.bad && m.script === "error", "the line above the editor: " + m.run);
      assert(m.first === "lab-stop" && /^The job stops at line 12\. That line has an error: /.test(m.report[0]) && /developed as if the job had ended at that line/.test(m.report[0]), "the report does not begin with where and why the job stopped: " + m.report[0]);
      // (the sums of a job that is shown in part say so: "Shown: polymer that stays")
      const stays = (c) => (c.numbers.filter((t) => /^(Shown: p|P)olymer that stays/.test(t))[0] || "").replace(/^Shown: p/, "P");
      assert(m.numbers.filter((t) => /^Shown: /.test(t)).length >= 5 && !m.numbers.some((t) => /^(Whole job|Laser on for|Path length|Polymer)/.test(t)) && !whole.numbers.some((t) => /^Shown: /.test(t)) && whole.numbers.some((t) => /^Whole job\d/.test(t)),
        "the numbers of a stopped job do not say that they are of the part that is shown: " + JSON.stringify([m.numbers, whole.numbers]).slice(0, 600));
      assert(/^The part that is shown\. .*this part of the job takes/.test(m.report.filter((t) => /line segments?, /.test(t))[0] || "") && !m.report.some((t) => /the whole job takes/.test(t)), "the report calls the part the whole job: " + JSON.stringify(m.report).slice(0, 600));
      const status = await page.evaluate(async () => { const p = window.PrintLabPage.player; p.pause(); await p.seek(1); await new Promise((r) => setTimeout(r, 200)); return document.querySelector("#stage .s3d-status").textContent; });
      assert(stays(m) && stays(m) === stays(whole) && m.rows === 2 && /the job stops (here, |at )line 12/.test(status), "numbers and picture of the stopped job: " + JSON.stringify([stays(m), stays(whole), m.rows, status]));
      // a simulator limit: a warning, and the job up to there
      await runIn(page, null, TWO + "var $k = 0\nvar $q = 0\nfor $k = 1 to 30000000\n  set $q = $k\nend\n"); const lim = await cardsNow(page);
      // (one sentence says where: the simulator's own, with "stops" once and one place)
      assert(lim.ok && lim.partial && lim.stopped === 13 && /^Only a part of this job is shown\. The simulator stops here, in the loop that starts on line 13: /.test(lim.report[0]) && (lim.report[0].match(/stops/g) || []).length === 1 &&
        /^stops at line 13 · 2 lines written · /.test(lim.run) && stays(lim) === stays(whole) && !lim.bad, "a job at the step limit: " + JSON.stringify(lim).slice(0, 700));
      // in a lesson: the picture shows the job up to the error, and the lesson says that it does not count
      const l = L.lessons[0], g = await runIn(page, l.id, l.solution + "-3 2 0.2\n3 2\n"), n = await cardsNow(page);
      const verdict = await page.evaluate(() => document.getElementById("lesson-verdict").textContent);
      assert(g.pass === false && g.shown === "0" && n.partial && n.drawn && n.stopped > 0 && /written before that line/.test(verdict), "the stopped job in a lesson: " + JSON.stringify([g, verdict]).slice(0, 400));
      await ctx.close();
      assert(!errs.length, errs.join("\n"));
    });

    await check("an error that leaves nothing to draw keeps the last picture, report and numbers, each marked as the last job that ran; they come back clean with the next good job", async () => {
      const { ctx, page, errs } = await open(browser, { hash: "#lesson=free" });
      await runIn(page, null, TWO); const good = await cardsNow(page);
      // the job is changed in the editor (opening another job, by a link or an example, starts clean)
      const edit = (script) => page.evaluate(async (script) => { const P = window.PrintLabPage; P.setScript(script); const s = await P.run({ play: false }); return s.result.ok; }, script);
      assert(await edit(TWO.replace("LaserPower 50", "LaserPower")) === false, "the job without a power ran: adapt this test");
      await page.waitForFunction(() => document.querySelector("#stage .pl-card"), null, { timeout: 10000 });
      const m = await cardsNow(page);
      assert(m.canvas && m.drawn && /error in line 3/.test(m.card) && /LaserPower/.test(m.card) && /last job that ran/.test(m.card), "the picture of the last job does not stay under the message: " + JSON.stringify(m).slice(0, 500));
      assert(!m.shownIsStudy && m.shownScript === TWO && m.staleLine === 3 && m.stale === 4 && m.marked === 4, "the cards are not marked as those of the last job that ran: " + JSON.stringify([m.shownScript === TWO, m.staleLine, m.stale, m.marked]));
      assert(m.report.join("|") === good.report.join("|") && m.numbers.join("|") === good.numbers.join("|") && m.rows === good.rows, "report or numbers of the last job are gone");
      assert(/^1 error, the first in line 3 · the picture and the numbers show the last job that ran$/.test(m.run) && m.bad && m.marks.indexOf("error3") >= 0, "the line above the editor: " + m.run + " | " + m.marks);
      await edit(TWO + "% again\n"); const back = await cardsNow(page);
      assert(!back.card && !back.stale && !back.marked && back.shownIsStudy && !back.bad, "after the next good job: " + JSON.stringify(back).slice(0, 400));
      // a first visit to a job that is broken from its first line has nothing to keep
      const a = await open(browser, { hash: "#script=" + b64("LaserPower\n-3 0 0.2\n3 0 0.2\nWrite\n") }), first = await cardsNow(a.page);
      await a.ctx.close();
      assert(/^1 error, the first in line 1$/.test(first.run) && !first.stale && !first.rows, "a broken job on a first visit: " + JSON.stringify(first).slice(0, 400));
      await ctx.close();
      assert(!errs.length && !a.errs.length, errs.concat(a.errs).join("\n"));
    });

    await check("while a line is being typed only that line is marked; the job runs when the caret leaves the line; after a longer pause the line's message comes as a remark and nothing runs", async () => {
      const { ctx, page, errs } = await open(browser, { hash: "#lesson=free" });
      await runIn(page, null, TWO); const good = await cardsNow(page);
      await page.evaluate(() => { const t = document.getElementById("ed-text"); t.focus(); t.setSelectionRange(t.value.length, t.value.length); });
      await page.keyboard.type("-3 2", { delay: 40 });
      await page.waitForFunction(() => window.PrintLabPage.held, null, { timeout: 10000 });
      let m = await cardsNow(page);
      const open11 = await page.evaluate(() => document.getElementById("ed-gutter").children[10].dataset.level);
      assert(m.held === 11 && open11 === "open" && /^line 11 is not finished/.test(m.run) && !m.bad && !m.card && !m.stale && m.shownScript === TWO, "the unfinished line: " + JSON.stringify(m).slice(0, 500) + " | " + open11);
      assert(m.report.join("|") === good.report.join("|") && m.numbers.join("|") === good.numbers.join("|"), "report or numbers changed while the line was typed");
      await page.keyboard.press("ArrowUp");
      await isDone(page, () => { const P = window.PrintLabPage; return !P.held && P.study.done && P.study.partial; });
      m = await cardsNow(page);
      assert(/^stops at line 11/.test(m.run) && m.stopped === 11 && /error11/.test(m.marks), "the job did not run when the caret left the line: " + JSON.stringify(m).slice(0, 400));
      // back in the line: it waits again. After the longer pause its message stands under the editor as a remark;
      // the job has still not run with the half line, and nothing on the page calls it an error
      await page.keyboard.press("ArrowDown"); await page.keyboard.press("End"); await page.keyboard.type(" ", { delay: 40 });
      await page.waitForFunction(() => window.PrintLabPage.held, null, { timeout: 10000 });
      const before = await page.evaluate(() => window.PrintLabPage.study.script);
      const t0 = Date.now();
      await page.waitForFunction(() => document.querySelector("#problems > li[data-level=open]"), null, { timeout: 12000 });
      const waited = Date.now() - t0;
      const quiet = await page.evaluate(() => { const P = window.PrintLabPage, li = document.querySelector("#problems > li"), rs = document.getElementById("run-state");
        return { first: li.dataset.level, text: li.textContent, held: P.held, ran: P.study.script, run: rs.textContent, bad: rs.classList.contains("bad"), card: !!document.querySelector("#stage .pl-card") && document.querySelector("#stage .pl-card").textContent !== "" }; });
      assert(waited > 1500 && waited < 9000, "the longer pause was " + waited + " ms");
      assert(quiet.first === "open" && /^Line 11, not run yet/.test(quiet.text) && quiet.held && quiet.held.line === 11 && !quiet.held.block && quiet.ran === before && /^line 11 is not finished/.test(quiet.run) && !quiet.bad,
        "after the longer pause the half line ran, or its message is missing: " + JSON.stringify(quiet).slice(0, 500));
      await page.keyboard.type("0.2\n3 2 0.2\nWrite", { delay: 40 });
      await isDone(page, () => { const P = window.PrintLabPage; return !P.held && P.study.done && P.study.strokes.length === 3; });
      assert(!(await page.evaluate(() => document.querySelector("#problems > li[data-level=open]"))), "the remark about the half line stays after the job ran");
      // the half line also runs when the editor loses the cursor
      await page.keyboard.type("\n1 2", { delay: 40 });
      await page.waitForFunction(() => window.PrintLabPage.held, null, { timeout: 10000 });
      await page.evaluate(() => document.getElementById("ed-text").blur());
      await isDone(page, () => { const P = window.PrintLabPage; return !P.held && P.study.done && P.study.partial; });
      await ctx.close();
      assert(!errs.length, errs.join("\n"));
      return "the remark came after " + waited + " ms";
    });

    await check("a loop is typed from top to bottom: until its end is typed the page waits, keeps the check and the picture of the job before, and shows no error", async () => {
      const { ctx, page, errs } = await open(browser, { hash: "#lesson=loop" });
      await isDone(page, () => window.PrintLabPage.study && window.PrintLabPage.study.done);
      const now = () => page.evaluate(() => { const P = window.PrintLabPage, rs = document.getElementById("run-state"), g = document.getElementById("ed-gutter");
        return { held: P.held, run: rs.textContent, bad: rs.classList.contains("bad"), script: rs.dataset.script, steps: document.querySelectorAll("#lesson-steps li").length, verdict: document.getElementById("lesson-verdict").textContent,
          stale: !!P.stale, card: [...document.querySelectorAll("#stage .pl-card")].map((e) => e.textContent).join(""), ran: P.study.script, lines: P.editor.lines,
          open: [...g.children].map((d, i) => (d.dataset.level === "open" ? i + 1 : 0)).filter(Boolean).join(), errors: [...g.children].filter((d) => d.dataset.level === "error").length,
          title: (g.querySelector("[data-level=open]") || {}).title || "", list: [...document.querySelectorAll("#problems > li")].map((li) => li.dataset.level).join() }; });
      const start = await now();
      assert(start.steps >= 2 && !start.held, "lesson 6 does not open with its list: " + JSON.stringify(start).slice(0, 300));
      await page.evaluate(() => { const t = document.getElementById("ed-text"); t.focus(); t.setSelectionRange(t.value.length, t.value.length); });
      const at = start.lines + 1;                                     // the line that the 'for' will stand in
      await page.keyboard.type("\nfor $k = 0 to 3", { delay: 30 });
      await page.keyboard.press("Enter");
      await page.waitForFunction(() => window.PrintLabPage.held && window.PrintLabPage.held.block, null, { timeout: 10000 });
      let m = await now();
      const quiet = (q) => q.held && q.held.block && q.held.mark === at && q.open === String(at) && !q.errors && !q.bad && !q.stale && !q.card && q.steps === start.steps && q.verdict === start.verdict && q.ran === start.ran && q.script === "typing";
      assert(quiet(m) && /^the block that begins in line \d+ is not closed yet/.test(m.run) && /Not closed yet: type its end/.test(m.title), "after 'for' and Enter: " + JSON.stringify(m).slice(0, 700));
      // the body, line by line; a line that is not finished yet is held as a line, and the block is held again after it
      await page.keyboard.type("  $k 0 0.3", { delay: 30 }); await page.keyboard.press("Enter");
      await page.keyboard.type("  $k 4 0.3", { delay: 30 }); await page.keyboard.press("Enter");
      await page.keyboard.type("  Write", { delay: 30 }); await page.keyboard.press("Enter");
      await page.waitForFunction((n) => { const h = window.PrintLabPage.held; return h && h.block && h.line === n; }, at + 4, { timeout: 10000 });
      m = await now();
      assert(quiet(m), "inside the body the page shows an error, or lost the check of the job before: " + JSON.stringify(m).slice(0, 700));
      // the longer pause changes nothing but a remark under the editor
      await page.waitForFunction(() => document.querySelector("#problems > li[data-level=open]"), null, { timeout: 12000 });
      m = await now();
      assert(quiet(m) && /^open/.test(m.list), "after the longer pause: " + JSON.stringify(m).slice(0, 700));
      // the end is typed: now the job runs, with the loop
      await page.keyboard.type("end", { delay: 30 });
      await isDone(page, () => { const P = window.PrintLabPage; return !P.held && P.study.done && P.study.result.ok && /for \$k/.test(P.study.script); });
      m = await now();
      assert(!m.held && !m.bad && !m.open && !/open/.test(m.list) && m.ran !== start.ran, "the closed loop did not run: " + JSON.stringify(m).slice(0, 500));
      // a block left open is an error once the cursor goes above it
      await page.keyboard.press("Enter"); await page.keyboard.type("while $k < 9", { delay: 30 }); await page.keyboard.press("Enter");
      await page.waitForFunction(() => window.PrintLabPage.held && window.PrintLabPage.held.block, null, { timeout: 10000 });
      await page.keyboard.press("Control+Home");
      await isDone(page, () => { const P = window.PrintLabPage; return !P.held && !P.study.result.ok; });
      m = await now();
      assert(m.bad && m.errors === 1 && /1 error, the first in line/.test(m.run), "an open block that the cursor left is not reported: " + JSON.stringify(m).slice(0, 500));
      await ctx.close();
      assert(!errs.length, errs.join("\n"));
      return "the loop of line " + at + " waited for its end";
    });

    await check("one result for page and picture: the picture's status prints the numbers of the report, and its Developed view drops what the report washes away", async () => {
      const { ctx, page, errs } = await open(browser, { hash: "#example=dose-series" });
      const t0 = Date.now();
      const m = await page.evaluate(async () => {
        const P = window.PrintLabPage, p = P.player;
        await P.run({ play: false });
        p.pause(); await p.setPhase("developed"); await p.seek(1);
        await new Promise((r) => setTimeout(r, 300));
        const s = P.study, o = P.outcome, f = s.field.dims, all = (q) => [...document.querySelectorAll(q)].map((e) => e.textContent.replace(/\s+/g, " ").trim());
        return { status: all("#stage .s3d-status")[0], numbers: all("#numbers > div"), verdict: all("#report li")[0], samples: f[0] * f[1] * f[2], side: Math.max(f[0], f[1], f[2]), fine: s.fine, times: s.times,
          kept: s.dev.stats.keptVolume, parts: s.dev.stats.washedParts, outcome: { job: o.job === s.job, resolved: o.resolved, kept: o.keptVolume, parts: o.washedParts, fates: o.fates ? Array.from(o.fates).join("") : null, verdict: o.verdict, basis: o.basis },
          gone: s.strokes.filter((k) => k.stays === false).length, strokes: s.strokes.length, table: all("#lines tbody tr td:last-child") };
      });
      const took = Date.now() - t0;
      await ctx.close();
      assert(m.fine && m.samples > 600000 && m.samples <= 1200000 && m.side <= 400, "the page's dose field has " + m.samples + " samples, " + m.side + " a side");
      assert(m.outcome.job && m.outcome.resolved === true && m.outcome.kept === m.kept && m.outcome.parts === m.parts && m.outcome.fates && m.outcome.fates.length === m.strokes, "the picture was not told what the study found: " + JSON.stringify(m.outcome));
      // (the list that the picture gets is the verdict's own: 1 stays, 0 washes away or never hardened, 2 not known)
      assert(m.gone >= 1 && m.outcome.fates.split("0").length - 1 === m.gone && !/2/.test(m.outcome.fates) && m.table.filter((t) => /washes away|stays liquid/.test(t)).length === m.gone, "picture, strokes and table disagree about the lines that wash away: " + JSON.stringify([m.outcome.fates, m.gone, m.table]));
      assert(m.outcome.verdict === "part" && m.outcome.basis === "field", "the picture was not told the verdict of the report and what it rests on: " + JSON.stringify(m.outcome));
      // (the status begins with the verdict of the report in words, then the volume that stays and the loose parts)
      const vol = /Polymer that stays([\d.]+) µm³/.exec(m.numbers.join("|")), said = /^developed: the print stands in part, ([\d.]+) µm³ of polymer\b[^·]*?\b(\d+) loose part/.exec(m.status);
      assert(vol && said && Math.abs(+vol[1] - +said[1]) <= 0.051 * +vol[1] && +said[2] === m.parts && new RegExp("in " + m.parts + " part").test(m.numbers.join("|")), "status and numbers disagree: " + m.status + " | " + m.numbers.join(" | "));
      assert(took < 15000 && m.times && m.times.begin + m.times.finish < 12000, "the result took " + took + " ms");
      assert(!errs.length, errs.join("\n"));
      return m.samples + " samples, " + m.status + " (study " + (m.times.begin + m.times.finish) + " ms)";
    });

    await check("free play: the channel finder is not on the way to the first picture, runs after it for a hollow job, and is left out for a job too large for it", async () => {
      const { ctx, page, errs } = await open(browser, { hash: "#lesson=free" });
      const hollow = wg("wg-block").solution + "% in free play\n";
      const big = "InvertZAxis 1\nFindInterfaceAt 0\nLaserPower 65\nScanSpeed 20000\nvar $i = 0\nvar $j = 0\nvar $y = 0\nvar $z = 0\nfor $j = 0 to 49\n  set $z = 0.2 + $j * 0.6\n  for $i = 0 to 99\n    set $y = $i * 0.5 - 25\n    -50 $y $z\n    50 $y $z\n    Write\n  end\nend\n";
      const go = (script) => page.evaluate(async (script) => {
        const P = window.PrintLabPage, t0 = performance.now(), before = P.channels.key;
        const s = await P.openFree(script);
        const at = { ms: Math.round(performance.now() - t0), waiting: P.channels.key === before, skipped: !!P.channels.skipped, n: s.job.segments.length, cost: P.lessons.tools.hollowCost(s), budget: P.lessons.tools.hollowBudget };
        // The finder waits until the picture rests, and then up to 1.75 s for a moment in which the browser is idle (laterChannels in
        // lab.js). So its time counts from the rest of the picture. A job that it leaves out is looked at for 1.5 s.
        const from = performance.now(); let rest = P.player.resting ? from : 0;
        while (performance.now() - from < (at.skipped ? 1500 : 15000) && (at.skipped || P.channels.key === before)) { await new Promise((r) => setTimeout(r, 50)); if (!rest && P.player.resting) rest = performance.now(); }
        return Object.assign(at, { later: P.channels.key !== before, afterRest: rest ? Math.round(performance.now() - rest) : -1, tags: P.channels.tags.length, finder: P.channels.ms, skippedLater: !!P.channels.skipped });
      }, script);
      const a = await go(hollow);
      assert(a.waiting && !a.skipped && a.later && a.tags >= 2 && a.afterRest < 5000, "the hollow block: " + JSON.stringify(a));
      const b = await go(big);
      assert(b.n === 5000 && b.cost > b.budget && b.skipped && b.skippedLater && b.tags === 0, "the job of 5000 lines: " + JSON.stringify(b));
      assert(b.ms < 20000, "the job of 5000 lines took " + b.ms + " ms to its picture and report");
      await ctx.close();
      assert(!errs.length, errs.join("\n"));
      return "hollow block: " + a.tags + " channels, found in " + a.finder + " ms, " + a.afterRest + " ms after the picture came to rest; 5000 lines of 100 µm: " + b.ms + " ms, finder left out";
    });

    await check("free play: a calibration of the resist is used by report, numbers and picture, is stored and travels in the link; the lessons keep the teaching values", async () => {
      const { ctx, page, errs } = await open(browser, { hash: "#lesson=free" });
      await runIn(page, null, TWO);
      const read = (p) => (p || page).evaluate(() => { const P = window.PrintLabPage, all = (q) => [...document.querySelectorAll(q)].map((e) => e.textContent.replace(/\s+/g, " ").trim());
        return { cal: P.study.job.model.calibration || null, note: all("#machine-note")[0], set: document.getElementById("machine-note").dataset.calibrated || "", hidden: document.getElementById("calibration").hidden,
          window: all("#numbers > div").filter((t) => /^Window/.test(t))[0], report: all("#report li").filter((t) => /^Calibration/.test(t)).length, width: P.study.strokes[0].width,
          fields: [document.getElementById("calib-threshold").value, document.getElementById("calib-damage").value], clear: !document.getElementById("calib-clear").hidden, free: P.state.free, mine: P.state.cal,
          pair: document.getElementById("calib-pair").textContent, fromLink: document.getElementById("calib-link").hidden ? "" : document.getElementById("calib-link").textContent, stored: JSON.parse(localStorage.getItem("dlw-print-lab") || "{}").cal || {} }; });
      const set = async (id, v) => { await page.fill(id, v); await page.dispatchEvent(id, "change"); await page.waitForTimeout(200); await isDone(page, () => window.PrintLabPage.study.done); };
      const plain = await read();
      assert(!plain.hidden && !plain.cal && /\(teaching values\)/.test(plain.note) && !plain.report && /35 % to 85 %/.test(plain.window) && !plain.clear, "without a calibration: " + JSON.stringify(plain).slice(0, 500));
      await set("#calib-threshold", "45");
      let m = await read();
      assert(m.cal && m.cal.thresholdPercent === 45 && !m.cal.damagePercent && /hardens from 45 %/.test(m.note) && /the first from your calibration; the teaching values of IP-Dip with this objective are 35 % and 85 %/.test(m.note), "the machine note: " + m.note);
      // (the numbers belong to the resist with the lens in the menus, and are kept under that pair; free play's machine holds none)
      assert(m.report === 1 && /45 % to 85 %/.test(m.window) && m.width < plain.width && m.clear && m.mine["ip-dip|63x"].threshold === 45 && !("threshold" in m.free) && /for IP-Dip with the 63× NA 1.4 objective/.test(m.pair),
        "report, numbers or lines do not follow the calibration: " + JSON.stringify(m).slice(0, 700));
      await set("#calib-damage", "70");
      await page.click("#copy-link");
      const url = await page.inputValue("#link");
      assert(/&threshold=45&damage=70$/.test(url), "the link does not carry the calibration: " + url.slice(-70));
      const two = await open(browser, { hash: url.slice(url.indexOf("#")) }), got = await read(two.page);
      await two.ctx.close();
      // (where the link opens, the numbers are the link's: in use, named as such, and not stored as the visitor's own)
      assert(got.cal && got.cal.thresholdPercent === 45 && got.cal.damagePercent === 70 && got.fields.join() === "45,70" && /both from the calibration that came with the link/.test(got.note) &&
        /These numbers came with the link \(hardens from 45 %, burns above 70 %\)/.test(got.fromLink) && !Object.keys(got.stored).length && !Object.keys(got.mine).length, "the link did not bring the calibration: " + JSON.stringify(got).slice(0, 600));
      const inLesson = await page.evaluate(async () => { const P = window.PrintLabPage; await P.openLesson("speed"); return { cal: P.study.job.model.calibration || null, hidden: document.getElementById("calibration").hidden, note: document.getElementById("machine-note").textContent }; });
      assert(!inLesson.cal && inLesson.hidden && /\(teaching values\)/.test(inLesson.note), "a lesson uses the calibration: " + JSON.stringify(inLesson).slice(0, 300));
      await page.evaluate(async () => { await window.PrintLabPage.openFree(); });
      await page.reload(); await page.waitForFunction(() => window.PrintLabPage, null, { timeout: 30000 }); await page.evaluate(() => window.PrintLabPage.ready);
      m = await read();
      assert(m.cal && m.cal.thresholdPercent === 45 && m.cal.damagePercent === 70 && m.fields.join() === "45,70", "the calibration is not stored with free play: " + JSON.stringify(m).slice(0, 300));
      await set("#calib-threshold", "900");
      m = await read();
      assert((!m.cal || !m.cal.thresholdPercent) && /is not used/.test(await page.evaluate(() => document.getElementById("calib-note").textContent)), "a number that is no power is used, or dropped without a word");
      await page.click("#calib-clear");
      await page.waitForTimeout(200); await isDone(page, () => window.PrintLabPage.study.done);
      m = await read();
      assert(!m.cal && m.fields.join() === "," && /\(teaching values\)/.test(m.note) && /35 % to 85 %/.test(m.window), "back to the teaching values: " + JSON.stringify(m).slice(0, 300));
      await ctx.close();
      assert(!errs.length && !two.errs.length, errs.concat(two.errs).join("\n"));
    });

    await check("free play: a calibration belongs to one resist with one objective; with another objective box, note and numbers name the same power; a link's calibration is used for the visit and stored only when it is kept", async () => {
      const store = { v: 3, lesson: "free", scripts: { free: TWO }, done: {}, cal: { "ip-dip|63x": { threshold: 30, damage: 70 } } };
      const { ctx, page, errs } = await open(browser, { hash: "#lesson=free", store: store });
      await isDone(page, () => window.PrintLabPage.study && window.PrintLabPage.study.done);
      const read = () => page.evaluate(() => { const P = window.PrintLabPage, id = (x) => document.getElementById(x), all = (q) => [...document.querySelectorAll(q)].map((e) => e.textContent.replace(/\s+/g, " ").trim());
        return { model: P.study.job.model.calibration || null, fields: [id("calib-threshold").value, id("calib-damage").value].join(), holds: [id("calib-threshold").placeholder, id("calib-damage").placeholder].join(), pair: id("calib-pair").textContent,
          speed: id("calib-speed").textContent, box: id("calib-note").textContent, note: id("machine-note").textContent, link: id("calib-link").hidden ? "" : id("calib-link").textContent.replace(/\s+/g, " "),
          window: all("#numbers > div").filter((t) => /^Window/.test(t))[0], mine: JSON.stringify(P.state.cal), stored: JSON.stringify(JSON.parse(localStorage.getItem("dlw-print-lab")).cal || {}), objective: P.state.objective, resist: P.state.resist,
          at: P.study.job.model.window(P.lessons.Sim ? 0 : +id("calib-speed").textContent.replace(/\s/g, ""), 0) }; });
      const wait = async () => { await page.waitForTimeout(200); await isDone(page, () => window.PrintLabPage.study.done); };
      const set = async (id, v) => { await page.fill(id, v); await page.dispatchEvent(id, "change"); await wait(); };
      let m = await read();
      assert(m.fields === "30,70" && m.model.thresholdPercent === 30 && /30 % to 70 %/.test(m.window) && /for IP-Dip with the 63× NA 1.4 objective \(oil immersion or dip-in: one lens\)/.test(m.pair), "the stored calibration of the pair: " + JSON.stringify(m).slice(0, 600));
      // the two 63× objectives are one lens: the numbers hold for both
      await page.selectOption("#objective", "63x"); await wait(); m = await read();
      assert(m.objective === "63x" && m.fields === "30,70" && m.model && m.model.thresholdPercent === 30, "the other 63× objective lost the numbers of the lens: " + JSON.stringify(m).slice(0, 400));
      // another resist: empty fields, the teaching values, and the numbers of IP-Dip are not read as those of IP-S
      await page.selectOption("#resist", "ip-s"); await wait(); m = await read();
      assert(m.resist === "ip-s" && m.fields === "," && !m.model && /50 000/.test(m.speed) && /for IP-S with the 63× NA 1.4 objective/.test(m.pair) && /Numbers you entered for another resist or another lens are kept for that pair/.test(m.box) && /\(teaching values\)/.test(m.note),
        "IP-S took the numbers of IP-Dip: " + JSON.stringify(m).slice(0, 700));
      // IP-S is made for the 25× objective. A number typed for the 63× is the power of a level line with the 63×:
      // the box, the note under the menus and the model say the same power
      const teach = m.holds.split(",").map(Number);
      assert(teach[0] > 15 && teach[0] < 30 && teach[1] > teach[0], "the teaching values of IP-S with the 63× objective: " + m.holds);
      await set("#calib-threshold", "30"); m = await read();
      assert(m.fields === "30," && /hardens from 30 %/.test(m.note) && Math.abs(m.at.threshold - 30) < 0.01 && m.model.thresholdPercent > 60 && m.model.thresholdPercent < 80, "30 % typed for IP-S with the 63× objective: " + JSON.stringify(m).slice(0, 700));
      assert(new RegExp("there yours are " + m.model.thresholdPercent.toFixed(1).replace(".", "\\.") + " %, and the print report names that").test(m.box), "the box does not give the power that the report names: " + m.box);
      assert(JSON.parse(m.stored)["ip-s|63x"].threshold === 30 && JSON.parse(m.stored)["ip-dip|63x"].threshold === 30 && JSON.parse(m.stored)["ip-dip|63x"].damage === 70, "the two pairs are not stored apart: " + m.stored);
      // back to IP-Dip: its own numbers again
      await page.selectOption("#resist", "ip-dip"); await wait(); m = await read();
      assert(m.fields === "30,70" && m.model.thresholdPercent === 30 && m.model.damagePercent === 70, "back to IP-Dip: " + JSON.stringify(m).slice(0, 400));
      // a link that brings another calibration: used, named, not stored; the visitor's own is one click away
      await page.evaluate((t) => { location.hash = "#script=" + btoa(t).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "") + "&resist=ip-dip&threshold=20"; }, TWO);
      await page.waitForFunction(() => !document.getElementById("calib-link").hidden, null, { timeout: 15000 }); await wait(); m = await read();
      assert(m.fields === "20," && m.model.thresholdPercent === 20 && !m.model.damagePercent && /These numbers came with the link \(hardens from 20 %\)\. They are used for this visit and are not stored\./.test(m.link) && /Use mine \(hardens from 30 %, burns above 70 %\)/.test(m.link) &&
        /the first from the calibration that came with the link/.test(m.note) && JSON.parse(m.stored)["ip-dip|63x"].threshold === 30, "a link's calibration: " + JSON.stringify(m).slice(0, 800));
      await page.click("#calib-mine"); await wait(); m = await read();
      assert(m.fields === "30,70" && m.model.thresholdPercent === 30 && !m.link && JSON.parse(m.stored)["ip-dip|63x"].threshold === 30, "'Use mine' did not bring the visitor's own numbers back: " + JSON.stringify(m).slice(0, 400));
      // the same link again, and this time the visitor keeps its numbers
      await page.evaluate((t) => { location.hash = "#script=" + btoa(t).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "") + "&resist=ip-dip&threshold=20&damage=60"; }, TWO);
      await page.waitForFunction(() => !document.getElementById("calib-link").hidden, null, { timeout: 15000 }); await wait();
      await page.click("#calib-keep"); await wait(); m = await read();
      assert(m.fields === "20,60" && !m.link && JSON.parse(m.stored)["ip-dip|63x"].threshold === 20 && JSON.parse(m.stored)["ip-dip|63x"].damage === 60 && /both from your calibration/.test(m.note), "'Keep them as mine' did not store the link's numbers: " + JSON.stringify(m).slice(0, 500));
      // a store of the version before had one pair of numbers for whatever resist: it is read as that resist's
      const old = await open(browser, { hash: "#lesson=free", store: { v: 2, lesson: "free", scripts: { free: TWO }, done: {}, free: { objective: "63x-dill", resist: "ip-dip", hand: null, threshold: 40, damage: 80, files: {} } } });
      await isDone(old.page, () => window.PrintLabPage.study && window.PrintLabPage.study.done);
      const kept = await old.page.evaluate(() => ({ cal: window.PrintLabPage.state.cal, fields: [document.getElementById("calib-threshold").value, document.getElementById("calib-damage").value].join(), model: window.PrintLabPage.study.job.model.calibration || null }));
      await old.ctx.close();
      assert(kept.fields === "40,80" && kept.cal["ip-dip|63x"].threshold === 40 && kept.model && kept.model.thresholdPercent === 40, "the calibration of the store before is lost: " + JSON.stringify(kept));
      await ctx.close();
      assert(!errs.length && !old.errs.length, errs.concat(old.errs).join("\n"));
      return "teaching values of IP-S with the 63× objective: " + teach.join(" and ") + " %";
    });

    // ---- what an earlier visit left, the learner's own answer, the messages, the editor, the keyboard ----
    await check("a store of the version before: the kept jobs of all lessons give way to the new starters, passed marks and the free-play job stay, and one sentence says so until it is closed", async () => {
      const mine = "% my own job, written for oil immersion\nLaserPower 50\nScanSpeed 10000\n0 0 0.2\n5 0 0.2\nWrite\n";
      const byId = (id) => L.lessons.find((q) => q.id === id), wood = byId("woodpile"), cross = byId("wg-cross"), wg = byId("wg-line").starter + "% mine\n";
      // a job for the stop cross as a visitor may have kept it: the side arms begin 1.1 µm from the middle, as the
      // lesson asked then. The lesson asks for 1 µm now, and this job no longer passes its check.
      const oldCross = cross.solution.replace("    $x -1 $z\n", "    $x -1.1 $z\n").replace("    $x 1 $z\n", "    $x 1.1 $z\n");
      assert(oldCross !== cross.solution && !L.grade(cross, L.study(oldCross, cross.machine)).pass, "the stop cross job of before passes the lesson of today: it is no test of the move");
      // as the page wrote it before the lessons were revised: { v: 1, lesson, scripts, done }
      const before = { v: 1, lesson: "woodpile", scripts: { woodpile: mine, line: mine, "wg-line": wg, zdrive: byId("zdrive").solution, "wg-cross": oldCross, speed: byId("speed").starter, free: mine }, done: { woodpile: true, line: true, "wg-cross": true } };
      const { ctx, page, errs } = await open(browser, { store: before });
      await isDone(page, () => window.PrintLabPage.study && window.PrintLabPage.study.done);
      const read = (p) => (p || page).evaluate(() => { const P = window.PrintLabPage, n = document.getElementById("store-note"), jobs = document.getElementById("store-note-old");
        // (note: the sentence and the button that closes it; jobs: the line between them about the jobs that went, with its own button)
        return { lesson: P.state.lesson, job: P.getScript(), note: n.hidden ? "" : Array.from(n.childNodes).filter((q) => q !== jobs).map((q) => q.textContent).join("").replace(/\s+/g, " ").trim(),
          jobs: n.hidden || jobs.hidden ? "" : jobs.textContent.replace(/\s+/g, " ").trim(), done: Object.keys(P.state.done).sort().join(), ticks: document.querySelectorAll(".lab-steps button.done").length,
          given: Object.keys(P.state.given).join(), objective: P.study.objective, turned: P.study.result.problems.some((q) => q.code === "axis-turned"), stored: JSON.parse(localStorage.getItem("dlw-print-lab")),
          verdict: document.getElementById("lesson-verdict").textContent }; });
      // (a reload; the page writes its store as it starts, so what it finds is asked of another file of the site first)
      const text = () => page.evaluate(() => localStorage.getItem("dlw-print-lab"));
      const again = async () => { const wrote = await text(); await page.goto(STORE_FROM); assert(await text() === wrote && wrote, "the browser does not keep what the page wrote: " + String(wrote).slice(0, 120));
        await page.goto(PAGE); await page.waitForFunction(() => window.PrintLabPage, null, { timeout: 30000 }); await page.evaluate(() => window.PrintLabPage.ready);
        await page.reload(); await page.waitForFunction(() => window.PrintLabPage, null, { timeout: 30000 }); await page.evaluate(() => window.PrintLabPage.ready); };
      let m = await read();
      assert(m.lesson === "woodpile" && m.job === wood.starter && /InvertZAxis 1/.test(m.job) && m.objective === "63x-dill" && !m.turned, "the kept oil-immersion job is run on the dip-in lesson: " + JSON.stringify(m).slice(0, 400));
      // (the woodpile asks for something else since version 4: its mark was earned for another task and goes)
      assert(m.done === "line,wg-cross" && m.ticks === 2, "the passed marks did not stay: " + m.done + " (" + m.ticks + " ticks)");
      // one sentence: the lessons were revised and are dip-in jobs, the jobs of before were set back, the marks stay
      // (five jobs: the starter of lesson 3, which the visitor never changed, is the starter of today and is not counted)
      assert(/^The lessons were revised, and all of them are jobs for the dip-in machine now/.test(m.note) && /the jobs this browser kept for 5 lessons were set back to the new starters/.test(m.note) && /1 lesson that you had passed asks for something else now and waits to be passed again, the other marks stay, and the job of free play is kept\. Close this note$/.test(m.note) &&
        (m.note.replace(/ Close this note$/, "").match(/[.!?](\s|$)/g) || []).length === 1, "the sentence about the jobs of before: " + m.note);
      assert(m.stored.v === 4 && m.stored.notice && m.stored.notice.moved === 5 && m.stored.scripts.free === mine && !("wg-line" in m.stored.scripts) && !("wg-cross" in m.stored.scripts) && !("zdrive" in m.stored.scripts) && !("line" in m.stored.scripts) && m.given === "",
        "the store after the move: " + JSON.stringify(m.stored).slice(0, 500) + " | given: " + m.given);
      assert(m.jobs === "Your old jobs are here until you close this note. Save them as a text file" && m.stored.old.map((q) => q.id).sort().join() === "line,wg-cross,wg-line,woodpile,zdrive" && m.stored.old.every((q) => q.text === before.scripts[q.id]),
        "the jobs that went are not offered: " + JSON.stringify([m.jobs, (m.stored.old || []).map((q) => q.id)]));
      // the lesson of another track: its kept job is gone too, so the stop cross opens with its starter and is not
      // told "nearly" for a job that passed before the lesson changed; the mark of the passed lesson is still there
      await page.evaluate(() => window.PrintLabPage.openLesson("wg-cross")); m = await read();
      assert(m.lesson === "wg-cross" && m.job === cross.starter && m.job !== oldCross && /wg-cross/.test(m.done), "the kept job of the stop cross survived the move, or its mark went: " + JSON.stringify([m.lesson, m.done, m.verdict, m.job === oldCross]));
      // the note stays over a reload (the learner went on to lesson 1 meanwhile), and goes for good when it is closed
      await page.evaluate(() => window.PrintLabPage.openLesson("line"));
      await again(); m = await read();
      assert(m.lesson === "line" && /kept for 5 lessons/.test(m.note) && m.job === byId("line").starter, "after a reload the note is gone, or the page forgot where the learner was: " + JSON.stringify(m).slice(0, 300));
      await page.click("#store-note-close"); m = await read();
      assert(!m.note && !m.jobs && !m.stored.notice && !m.stored.old, "Close did not take the note away");
      await again(); m = await read();
      assert(!m.note && m.done === "line,wg-cross", "the note came back, or the marks went, after it was closed");
      const free = await page.evaluate(async () => { const P = window.PrintLabPage; await P.openFree(); return P.getScript(); });
      assert(free === mine, "the job of free play was not kept");
      // the version between wrote v 2: the same holds, also for the 'Back to my job' copy; one job gives the singular
      const two = await open(browser, { store: { v: 2, lesson: "line", scripts: { line: mine }, own: { line: mine }, done: {} } });
      await isDone(two.page, () => window.PrintLabPage.study && window.PrintLabPage.study.done);
      const m2 = await read(two.page), own2 = await two.page.evaluate(() => Object.keys(window.PrintLabPage.state.own).length);
      await two.ctx.close();
      assert(m2.job === byId("line").starter && /the job this browser kept for one lesson was set back to the new starter of that lesson/.test(m2.note) && own2 === 0, "a store of version 2: " + JSON.stringify(m2).slice(0, 300) + " own " + own2);
      // nothing but starters of today in the old store: nothing was lost, and no note is shown
      const same = await open(browser, { store: { v: 1, lesson: "speed", scripts: { speed: byId("speed").starter }, done: { line: true } } });
      await isDone(same.page, () => window.PrintLabPage.study && window.PrintLabPage.study.done);
      const m4 = await read(same.page);
      await same.ctx.close();
      assert(m4.job === byId("speed").starter && !m4.note && m4.done === "line", "an old store that holds only a starter of today: " + JSON.stringify(m4).slice(0, 300));
      // a store of this version is left alone
      const kept = wood.starter + "% my change\n";
      const now = await open(browser, { store: { v: 4, lesson: "woodpile", scripts: { woodpile: kept, "wg-cross": oldCross }, done: {} } });
      await isDone(now.page, () => window.PrintLabPage.study && window.PrintLabPage.study.done);
      const m3 = await read(now.page);
      await now.ctx.close();
      assert(m3.job === kept && !m3.note && m3.stored.scripts["wg-cross"] === oldCross, "a job of this version was dropped, or a note is shown: " + JSON.stringify(m3).slice(0, 300));
      await ctx.close();
      assert(!errs.length && !two.errs.length && !same.errs.length && !now.errs.length, errs.concat(two.errs, same.errs, now.errs).join("\n"));
    });

    await check("a lesson: a learner's own job that equals the stored solution counts; the solution that 'Show a solution' loaded does not, also after a reload, until the learner types in it", async () => {
      const l = L.lessons.find((q) => q.id === "woodpile");
      const { ctx, page, errs } = await open(browser, { hash: "#lesson=woodpile" });
      await isDone(page, () => window.PrintLabPage.study && window.PrintLabPage.study.done);
      const read = () => page.evaluate(() => { const P = window.PrintLabPage; return { verdict: document.getElementById("lesson-verdict").textContent, pass: document.getElementById("lesson-verdict").dataset.pass, done: !!P.state.done.woodpile, given: !!P.state.given.woodpile, job: P.getScript() }; });
      const ran = (text) => page.waitForFunction((t) => { const P = window.PrintLabPage; return !P.held && P.study && P.study.done && P.study.script === t && P.grade; }, text, { timeout: 20000 });
      // 'Show a solution': it passes, and it is not the learner's own
      await page.click("#lesson-solution"); await ran(l.solution);
      let m = await read();
      assert(/^This is the stored solution, and it passes/.test(m.verdict) && !m.done && m.given, "the loaded solution: " + JSON.stringify(m).slice(0, 300));
      await page.reload(); await page.waitForFunction(() => window.PrintLabPage, null, { timeout: 30000 }); await page.evaluate(() => window.PrintLabPage.ready); await ran(l.solution);
      m = await read();
      assert(/^This is the stored solution/.test(m.verdict) && !m.done && m.given, "after a reload the loaded solution counts as the learner's own: " + JSON.stringify(m).slice(0, 300));
      // 'Start this lesson again', then the learner writes the same lines themselves (typed or pasted: the editor gets input)
      await page.click("#lesson-reset"); await ran(l.starter);
      await page.evaluate(() => { const t = document.getElementById("ed-text"); t.focus(); t.select(); });
      await page.keyboard.insertText(l.solution); await ran(l.solution);
      m = await read();
      assert(m.job === l.solution && m.verdict === "Passed." && m.pass === "1" && m.done && !m.given, "the learner's own job that equals the stored solution does not count: " + JSON.stringify(m).slice(0, 300));
      await ctx.close();
      assert(!errs.length, errs.join("\n"));
    });

    await check("messages under the editor: the long part of a message waits behind 'More about this' and stays open; the same message for many lines is one entry; on a phone a long list is cut and opens on demand", async () => {
      // (a dip-in job that states InvertZAxis 0: free play keeps it on the dip-in objective and says that its x and z are turned)
      const support = L.lessons.find((q) => q.id === "support"), bare = support.solution.replace(/^InvertZAxis.*$/m, "InvertZAxis 0");
      assert(bare !== support.solution, "the solution of the lesson has no InvertZAxis line to change");
      const { ctx, page, errs } = await open(browser, { hash: "#lesson=free" });
      const list = (p) => (p || page).evaluate(() => { const ul = document.getElementById("problems"), all = document.getElementById("problems-all"), ed = document.getElementById("editor").getBoundingClientRect(), pic = document.getElementById("picture").getBoundingClientRect();
        return { items: [...ul.querySelectorAll(":scope > li")].map((li) => { const d = li.querySelector("details"), b = li.querySelector("button");
            return { level: li.dataset.level, code: li.dataset.code || "", times: li.dataset.times || "", more: !!d, open: d ? d.open : null, words: b ? b.textContent.trim().split(/\s+/).length : 0, moreWords: d ? d.querySelector("p").textContent.trim().split(/\s+/).length : 0, text: b ? b.textContent : "", height: Math.round(li.getBoundingClientRect().height) }; }),
          height: Math.round(ul.getBoundingClientRect().height), capped: ul.classList.contains("capped"), all: all.hidden ? "" : all.textContent, gap: Math.round(pic.top - ed.bottom), caret: window.PrintLabPage.editor.caret().line }; });
      // (1) the note about the turned axes: two sentences in view, the rest on demand
      await runIn(page, null, bare);
      let m = await list(), a = m.items[0];
      assert(a && a.code === "axis-turned" && a.more && a.open === false && a.words <= 45 && a.moreWords > 60 && a.height < 110, "the axis note is not short with its long part folded: " + JSON.stringify(a));
      await page.click("#problems details.lab-more summary");
      await page.evaluate(() => window.PrintLabPage.run({ play: false })); m = await list();
      assert(m.items[0].open === true, "what the visitor opened closes again with the next run");
      // (2) the same warning for forty lines is one entry that names the lines and leads to the first
      let many = "InvertZAxis 1\nLaserPower 50\nScanSpeed 10000\n";
      for (let i = 0; i < 40; i++) many += i + " 0 1\n" + i + " 5 1\nWrite\n" + i + " 6 1\nWrite\n";
      await runIn(page, null, many); m = await list();
      const g = m.items.filter((q) => q.code === "single-point");
      assert(g.length === 1 && g[0].times === "40" && /\(40 times: lines 8, 13, 18 and more\)/.test(g[0].text) && m.items.length <= 3, "forty equal warnings are not one entry: " + JSON.stringify(m.items).slice(0, 500));
      await page.click("#problems li[data-code=single-point] > button"); m = await list();
      assert(m.caret === 8, "the entry does not lead to the first of its lines (" + m.caret + ")");
      assert(!m.capped && !m.all, "on a wide screen the list is cut");
      await ctx.close();
      // (3) a phone: the picture stays near the editor
      const phone = await open(browser, { hash: "#lesson=free", width: 390, height: 844 });
      await runIn(phone.page, null, bare); let p = await list(phone.page);
      assert(p.items[0].code === "axis-turned" && p.items[0].height < 190 && p.gap < 300, "390 px: the axis note pushes the picture away: note " + p.items[0].height + " px, picture " + p.gap + " px under the editor");
      // four commands the simulator does not know give four different warnings: more than a hand's height of messages
      await runIn(phone.page, null, "Abcd 1\nEfgh 2\nIjkl 3\nMnop 4\n" + bare); p = await list(phone.page);
      assert(p.items.length >= 5 && p.capped && p.height <= 150 && new RegExp("^Show all messages \\(" + p.items.length + "\\)$").test(p.all) && p.gap < 300, "390 px: a long list is not cut: " + JSON.stringify({ n: p.items.length, capped: p.capped, height: p.height, all: p.all, gap: p.gap }));
      await phone.page.click("#problems-all"); const full = await list(phone.page);
      assert(!full.capped && full.height > p.height + 80 && full.all === "Show fewer messages", "'Show all messages' does not open the list: " + JSON.stringify({ capped: full.capped, height: full.height, all: full.all }));
      await phone.page.evaluate(() => window.PrintLabPage.run({ play: false })); const stays = await list(phone.page);
      assert(!stays.capped, "the opened list is cut again with the next run");
      await phone.ctx.close();
      assert(!errs.length && !phone.errs.length, errs.concat(phone.errs).join("\n"));
      return "axis note " + a.words + " words in view, " + a.moreWords + " behind 'More about this'; 390 px: picture " + p.gap + " px under the editor";
    });

    await check("a job that is no text (a compiled file chosen by mistake) is not interpreted: one message says what it is, and a text with odd letters is still a job", async () => {
      let bin = ""; for (let i = 0; i < 400; i++) bin += String.fromCharCode((i * 7919) % 256 || 1);
      bin = bin.replace(/\r/g, "\n");
      const { ctx, page, errs } = await open(browser, { hash: "#lesson=free" });
      await runIn(page, null, TWO);
      const read = () => page.evaluate(() => { const P = window.PrintLabPage; return { items: [...document.querySelectorAll("#problems > li")].map((li) => li.dataset.level + ":" + (li.dataset.code || "") + ":" + li.textContent), errors: P.study.result.problems.filter((q) => q.level === "error").length,
        job: !!P.study.job, run: document.getElementById("run-state").textContent, shown: P.shown ? P.shown.script : null, files: Object.keys(P.state.free.files).join(), said: (document.getElementById("files-note") || { textContent: "" }).textContent }; });
      await page.evaluate((b) => { const P = window.PrintLabPage; P.setScript(b); return P.run({ play: false }); }, bin);
      let m = await read();
      assert(m.items.length === 1 && /^error:not-text:/.test(m.items[0]) && /This is not a text job/.test(m.items[0]) && /Choose the \.gwl text file/.test(m.items[0]) && m.errors === 1 && !m.job && /^1 error/.test(m.run) && m.shown === TWO,
        "bytes that are no text: " + JSON.stringify(m).slice(0, 500));
      await page.evaluate((b) => { const P = window.PrintLabPage; P.setScript("\u0000\u0001GWLC" + b.slice(0, 20)); return P.run({ play: false }); }, TWO); m = await read();
      assert(m.items.length === 1 && /not-text/.test(m.items[0]), "a file with NUL bytes is read as a job: " + m.items.join(" | "));
      // a text job with a tab, umlauts and a sign outside Latin-1 in its remarks is a job
      await runIn(page, null, "% Größe: 5 µm\t(→ prüfen)\n" + TWO); m = await read();
      assert(m.job && !m.errors && !/not-text/.test(m.items.join()), "a text with odd letters is refused: " + m.items.join(" | "));
      // the same holds for a file that a job includes
      await page.evaluate((b) => window.PrintLabPage.addFiles({ "part.gwlc": b }), bin);
      const said = await page.evaluate(() => document.getElementById("files").textContent);
      m = await read();
      assert(!m.files && /'part\.gwlc' is not a text file/.test(said), "a binary file is taken as an included file, or refused without a word: " + said.slice(0, 200));
      await ctx.close();
      assert(!errs.length, errs.join("\n"));
    });

    await check("free play without a calibration: the first finding about a power that is too weak says whose powers these are and leads to the calibration box; with a calibration, and in a lesson, it does not", async () => {
      const weak = "InvertZAxis 1\nLaserPower 30\nScanSpeed 10000\nvar $y = 0\nfor $i = 0 to 40\n0 $y 0.3\n10 $y 0.3\nWrite\nset $y = $y + 0.2\nend\n";
      const { ctx, page, errs } = await open(browser, { hash: "#lesson=free" });
      await runIn(page, null, weak);
      const read = () => page.evaluate(() => { const own = [...document.querySelectorAll("#report .lab-own")]; return { n: own.length, text: own[0] ? own[0].textContent : "", in: own[0] ? own[0].parentNode.dataset.code + ":" + own[0].parentNode.dataset.level : "",
        first: (document.querySelector("#report li[data-code=under], #report li[data-code=fill], #report li[data-code=over], #report li[data-code=damaged]") || { dataset: {} }).dataset.code || "", verdict: (document.querySelector("#report .lab-result b") || {}).textContent, active: document.activeElement.id }; });
      let m = await read();
      assert(m.n === 1 && m.in.split(":")[0] === m.first && /^(under|fill):(warning|error)$/.test(m.in) && /These powers are the teaching values of the model for IP-Dip, not those of your machine\. If this recipe prints on your machine, enter your own numbers: Your own calibration/.test(m.text),
        "no pointer to the calibration in the first dose finding: " + JSON.stringify(m));
      await page.click("#to-calibration"); m = await read();
      assert(m.active === "calib-threshold", "the pointer does not lead to the field (" + m.active + ")");
      // with the visitor's own threshold the same job is judged with it, and nothing points to the box any more
      await page.fill("#calib-threshold", "20"); await page.dispatchEvent("#calib-threshold", "change"); await page.waitForTimeout(200); await isDone(page, () => window.PrintLabPage.study.done);
      const mine = await read();
      assert(mine.n === 0 && mine.verdict !== m.verdict, "with a calibration: " + JSON.stringify(mine));
      // a lesson keeps the teaching values, and its report does not send the learner to a box that is not there
      await runIn(page, "line", weak); const lesson = await read();
      assert(lesson.n === 0 && lesson.first, "a lesson points to the calibration: " + JSON.stringify(lesson));
      await ctx.close();
      assert(!errs.length, errs.join("\n"));
    });

    await check("the editor draws a long job only around the lines in view: 30 000 lines cost a few hundred elements, marks and numbers stay on their lines, and a key costs no more than the browser's own text box", async () => {
      const { ctx, page, errs } = await open(browser, { hash: "#lesson=free" });
      const r = await page.evaluate(async () => {
        const P = window.PrintLabPage, ta = document.getElementById("ed-text"), g = document.getElementById("ed-gutter"), paint = document.getElementById("ed-paint"), out = {};
        const N = 30000, lines = ["InvertZAxis 1", "LaserPower 50", "ScanSpeed 10000"];
        for (let i = lines.length; i < N; i++) lines.push(i === 19999 ? "Write 1 2 3 nonsense $" : "% line " + (i + 1) + " of a long job");
        const text = lines.join("\n");
        const frame = () => new Promise((ok) => setTimeout(ok, 30));
        const rows = () => [...g.children].filter((d) => !d.classList.contains("pad"));
        const state = () => ({ rows: rows().length, painted: paint.querySelectorAll(".l").length, first: rows().length ? +rows()[0].textContent : 0, last: rows().length ? +rows()[rows().length - 1].textContent : 0, window: P.editor.window, digits: g.dataset.digits });
        P.setScript(text); await P.run({ play: false });
        out.top = state(); out.lines = P.editor.lines;
        out.scroll = [ta.scrollHeight, paint.scrollHeight, g.scrollHeight];
        // the line with a message, far down: its mark and its number are drawn where the visitor looks
        out.errors = P.study.result.problems.filter((q) => q.level !== "note").map((q) => q.line).join();
        P.editor.jump(20000); ta.dispatchEvent(new Event("scroll")); await frame();
        out.at = state();
        const row = rows().find((d) => d.textContent === "20000"), line = paint.querySelectorAll(".l")[20000 - out.at.first];
        out.mark = row ? row.dataset.level : "none"; out.painted = line ? line.className + "|" + line.textContent : "none";
        // the number in the gutter stands beside its line of the text
        const lh = parseFloat(getComputedStyle(document.getElementById("editor")).getPropertyValue("--lh")) || 20;
        out.rowY = row ? Math.round(row.getBoundingClientRect().top - g.getBoundingClientRect().top + ta.scrollTop) : -1; out.textY = Math.round(10 + 19999 * lh);
        // the end of the job
        ta.scrollTop = ta.scrollHeight; ta.dispatchEvent(new Event("scroll")); await frame();
        out.end = state();
        // one key at the end: the lab's own work, and for comparison the same key in a bare text box of the same text
        ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length);
        const key = (el, fire) => { const t = performance.now(); el.setRangeText("x", el.value.length, el.value.length, "end"); if (fire) el.dispatchEvent(new Event("input", { bubbles: true })); void el.scrollHeight; void paint.getBoundingClientRect().height; return performance.now() - t; };
        key(ta, true); out.key = Math.round(Math.min(key(ta, true), key(ta, true), key(ta, true)));
        const bare = document.createElement("textarea"); bare.wrap = "off"; bare.style.cssText = "position:fixed;left:0;top:0;width:500px;height:300px;font:13.5px monospace"; document.body.append(bare); bare.value = text; void bare.scrollHeight;
        key(bare, false); out.bare = Math.round(Math.min(key(bare, false), key(bare, false), key(bare, false))); bare.remove();
        out.after = state();
        // a short job is drawn whole again
        P.setScript("InvertZAxis 1\n0 0 1\n5 0 1\nWrite\n"); await P.run({ play: false });
        out.small = { rows: g.children.length, painted: paint.querySelectorAll(".l").length, window: P.editor.window, pads: g.querySelectorAll(".pad").length + paint.querySelectorAll(".pad").length };
        return out;
      });
      assert(r.lines === 30000 && r.top.window && r.top.rows < 300 && r.top.painted === r.top.rows && r.top.first === 1 && r.top.digits === "5", "the top of a long job: " + JSON.stringify(r.top) + " lines " + r.lines);
      assert(Math.abs(r.scroll[0] - r.scroll[1]) <= 2 && Math.abs(r.scroll[0] - r.scroll[2]) <= 40, "text, painted copy and gutter are not equally high: " + r.scroll.join(" "));
      assert(r.errors === "20000" && r.at.first <= 20000 && r.at.last >= 20000 && /^(warning|error)$/.test(r.mark) && new RegExp("^l " + r.mark + "\\|").test(r.painted) && /nonsense/.test(r.painted) && Math.abs(r.rowY - r.textY) <= 2,
        "line 20000 after a jump: " + JSON.stringify({ errors: r.errors, at: r.at, mark: r.mark, painted: r.painted, rowY: r.rowY, textY: r.textY }));
      assert(r.end.last === 30000 && r.end.rows < 300 && r.after.last === 30000 && r.after.rows < 300, "the end of a long job: " + JSON.stringify(r.end) + " " + JSON.stringify(r.after));
      // (the browser needs its own time for a key in a text box of this size: the page may add a part of that, not multiples)
      assert(r.key <= 2 * r.bare + 150, "one key in a job of 30 000 lines costs " + r.key + " ms; a bare text box with the same text " + r.bare + " ms");
      assert(r.small.rows === 5 && r.small.painted === 5 && !r.small.window && !r.small.pads, "a short job after a long one: " + JSON.stringify(r.small));
      await ctx.close();
      assert(!errs.length, errs.join("\n"));
      return "one key: " + r.key + " ms (a bare text box: " + r.bare + " ms), " + r.top.rows + " rows drawn of 30 000";
    });

    await check("an error while the film runs: the film of the last job stops, its status says whose it is, and Play stays usable", async () => {
      const slow = "InvertZAxis 1\nLaserPower 50\nScanSpeed 100\nvar $y = 0\nfor $i = 0 to 30\n0 $y 0.3\n10 $y 0.3\nWrite\nset $y = $y + 0.5\nend\n";
      const { ctx, page, errs } = await open(browser, { hash: "#lesson=free" });
      await runIn(page, null, slow);
      await page.evaluate(() => window.PrintLabPage.run({ play: true }));
      await page.waitForFunction(() => window.PrintLabPage.player && window.PrintLabPage.player.playing, null, { timeout: 20000 });
      await page.waitForTimeout(600);
      await page.evaluate(() => { const P = window.PrintLabPage; P.setScript(P.getScript().replace(/end\n$/, "")); return P.run({ play: false }); });
      await page.waitForFunction(() => { const c = document.querySelector("#stage .pl-card"); return c && /The job has an error/.test(c.textContent); }, null, { timeout: 20000 });
      const read = () => page.evaluate(() => { const P = window.PrintLabPage; return { playing: !!P.player.playing, status: (document.querySelector("#stage .s3d-status") || { textContent: "" }).textContent.replace(/\s+/g, " ").trim(), buttons: [...document.querySelectorAll("#stage button")].map((b) => b.textContent.trim()).join("|"), stale: !!P.stale }; });
      const a = await read();
      await page.waitForTimeout(900);
      const b = await read();
      assert(!a.playing && !b.playing && a.stale && /^the last job that ran/.test(a.status) && a.status === b.status && /\|Play\|/.test("|" + a.buttons + "|") && !/\|Pause\|/.test("|" + a.buttons + "|"),
        "the film of the job before goes on behind the error: " + JSON.stringify(a) + " then " + JSON.stringify(b));
      await ctx.close();
      assert(!errs.length, errs.join("\n"));
    });

    await check("keyboard: the table of lines is one tab stop with the arrow keys between its rows and a label per row; the picture names its keys while it has the focus", async () => {
      const { ctx, page, errs } = await open(browser, { hash: "#lesson=array" });
      await isDone(page, () => window.PrintLabPage.study && window.PrintLabPage.study.done);
      const table = () => page.evaluate(() => { const b = [...document.querySelectorAll("#lines tbody button")], a = document.activeElement;
        return { n: b.length, stops: b.filter((x) => x.tabIndex === 0).map((x) => x.dataset.row).join(), labels: b.map((x) => x.getAttribute("aria-label")), at: a && a.dataset ? a.dataset.row || "" : "", inTable: !!(a && a.closest && a.closest("#lines")), note: document.getElementById("lines-note").textContent }; });
      let t = await table();
      assert(t.n >= 4 && t.stops === "0" && new Set(t.labels).size === t.n && /^Row 1 of \d+, line \d+: /.test(t.labels[0]) && /Go to this line of the job\.$/.test(t.labels[0]) && /With the keyboard the table is one stop/.test(t.note),
        "the table of lines: " + JSON.stringify({ n: t.n, stops: t.stops, first: t.labels[0], distinct: new Set(t.labels).size }));
      await page.focus("#lines tbody button");
      await page.keyboard.press("ArrowDown"); await page.keyboard.press("ArrowDown"); t = await table();
      assert(t.at === "2" && t.stops === "2", "two times arrow down: row " + t.at + ", tab stop " + t.stops);
      await page.keyboard.press("End"); t = await table();
      assert(t.at === String(t.n - 1), "End does not go to the last row (" + t.at + ")");
      await page.keyboard.press("Home"); await page.keyboard.press("ArrowDown"); await page.keyboard.press("Tab"); t = await table();
      assert(!t.inTable && t.stops === "1", "Tab does not leave the table, or the table forgot its row: " + JSON.stringify({ inTable: t.inTable, stops: t.stops }));
      await page.keyboard.press("Shift+Tab"); t = await table();
      assert(t.inTable && t.at === "1", "Shift+Tab does not come back to the row that was left (" + t.at + ")");
      const line = await page.evaluate(() => { document.activeElement.click(); return [window.PrintLabPage.editor.caret().line, +document.querySelectorAll("#lines tbody tr")[1].querySelector("button").textContent]; });
      assert(line[0] === line[1], "the row does not lead to its line: " + line.join(" and "));
      // the picture: reached with the keyboard, it says which keys turn, zoom and play it
      const keys = () => page.evaluate(() => { const k = document.getElementById("stage-keys"), a = document.activeElement; return { shown: !k.hidden, text: k.textContent.replace(/\s+/g, " "), canvas: a.tagName === "CANVAS", by: a.getAttribute("aria-describedby") || "" }; });
      assert(!(await keys()).shown, "the keys of the picture are listed while it has no focus");
      await page.evaluate(() => [...document.querySelectorAll("#stage button")].find((b) => b.textContent.trim() === "Zoom in" || b.getAttribute("aria-label") === "Zoom in").focus());
      await page.keyboard.press("Shift+Tab");
      let k = await keys();
      assert(k.canvas && k.shown && k.by === "stage-keys" && /arrow keys turn it/.test(k.text) && /zoom/.test(k.text) && /Space plays and pauses/.test(k.text), "the picture with the keyboard focus: " + JSON.stringify(k));
      await page.keyboard.press("Tab"); k = await keys();
      assert(!k.shown, "the keys stay listed after the focus left the picture");
      await ctx.close();
      assert(!errs.length, errs.join("\n"));
    });

    await check("a lesson that takes seconds says what it works on: the dose with its share, then the development; meanwhile its list is marked as that of the job before", async () => {
      const l = L.lessons.find((q) => q.id === "wg-helix");
      const { ctx, page, errs } = await open(browser, { hash: "#lesson=wg-helix" });
      await isDone(page, () => window.PrintLabPage.study && window.PrintLabPage.study.done && window.PrintLabPage.grade);
      await page.evaluate(() => { window.__said = []; const rs = document.getElementById("run-state"), ul = document.getElementById("lesson-steps"), v = document.getElementById("lesson-verdict");
        const note = () => { const t = rs.textContent + " #" + (rs.dataset.working || "") + " #" + (ul.dataset.before || "") + " #" + v.textContent; if (window.__said[window.__said.length - 1] !== t) window.__said.push(t); };
        window.__mo = new MutationObserver(note); [rs, ul, v].forEach((e) => window.__mo.observe(e, { childList: true, characterData: true, subtree: true, attributes: true })); });
      await page.click("#lesson-solution");
      await page.waitForFunction((t) => { const P = window.PrintLabPage; return P.study && P.study.done && P.study.script === t && P.grade && /ms$/.test(document.getElementById("run-state").textContent); }, l.solution, { timeout: 30000 });
      const r = await page.evaluate(() => { window.__mo.disconnect(); const rs = document.getElementById("run-state"), ul = document.getElementById("lesson-steps");
        return { said: window.__said, working: rs.dataset.working || "", before: ul.dataset.before || "", verdict: document.getElementById("lesson-verdict").textContent, times: window.PrintLabPage.study.times }; });
      const dose = r.said.filter((t) => /^working out the dose of \d[^#]* lines?[^#]* … \d+ % done #dose/.test(t)), dev = r.said.filter((t) => /is worked out · working out what stays after development … #development/.test(t));
      // (the dose field of this lesson takes more than a second on any machine: the lines must have been said)
      assert(r.times.begin < 500 || (dose.length >= 1 && dev.length >= 1), "the run line of a slow lesson says only 'running': " + JSON.stringify(r.said).slice(0, 900));
      assert(r.times.begin < 500 || dose.every((t) => / #1 #Checking this job …/.test(t)), "while the dose is worked out the list is not marked as that of the job before: " + JSON.stringify(dose).slice(0, 500));
      assert(!r.working && !r.before && !/Checking this job/.test(r.verdict), "after the run the page still says that it works: " + JSON.stringify({ working: r.working, before: r.before, verdict: r.verdict }));
      await ctx.close();
      assert(!errs.length, errs.join("\n"));
      return dose.length + " lines about the dose, the run took " + r.times.begin + " ms to the development";
    });

    await check("the share of the dose field that the run line gives is the share of the line segments that are worked out: from 0 in even steps, whatever the clock of the job does meanwhile", async () => {
      const { ctx, page, errs } = await open(browser, { hash: "#lesson=free" });
      await isDone(page, () => window.PrintLabPage.study && window.PrintLabPage.study.done);
      // 40 lines; the interface finder and a wait at the start take most of the job's clock and are no work at all.
      // The dose field is worked out here in slices of two lines that take 40 ms each, so the shares are known.
      const said = await page.evaluate(async () => {
        const S = window.PrintSim, field = S.field, N = 40, rows = ["InvertZAxis 1", "LaserPower 50", "ScanSpeed 10000", "FindInterfaceAt 0", "Wait 20"], said = [];
        for (let i = 0; i < N; i++) rows.push("0 " + i * 0.5 + " 0.2", "4 " + i * 0.5 + " 0.2", "Write");
        S.field = function (job) {
          const f = field.apply(this, arguments), add = f.addUntil; let k = 0;
          f.addUntil = function () { const t = performance.now(); k += 2; const r = add.call(f, k >= N ? Infinity : job.segments[k - 1].t1, 1e6); while (performance.now() - t < 40) { /* a slow machine */ } return { done: k >= N, changed: r.changed }; };
          return f;
        };
        const rs = document.getElementById("run-state"), mo = new MutationObserver(() => { const m = /working out the dose of 40 lines … (\d+) % done$/.exec(rs.textContent); if (m && said[said.length - 1] !== +m[1]) said.push(+m[1]); });
        mo.observe(rs, { childList: true, characterData: true, subtree: true });
        try { await window.PrintLabPage.openFree(rows.join("\n") + "\n"); } finally { S.field = field; mo.disconnect(); }
        return said;
      });
      assert(said.length >= 17 && said[0] <= 10 && said.every((v, i) => v % 5 === 0 && (!i || v === said[i - 1] + 5)) && said[said.length - 1] <= 95, "the shares that the run line gave, two of 40 lines at a time: " + JSON.stringify(said));
      await ctx.close();
      assert(!errs.length, errs.join("\n"));
    });

    await check("a long job never leaves the page silent: a paste of 24 000 lines says 'reading N lines' before the text is in (Ctrl+Z takes it back), and a lesson job whose loop writes 20 000 lines says so, is shown in part and is 'not judged: too large'", async () => {
      const { ctx, page, errs } = await open(browser, { hash: "#lesson=free" });
      await isDone(page, () => window.PrintLabPage.study && window.PrintLabPage.study.done);
      // what stands in the run line in each frame that is drawn, with the length of the text in the editor
      await page.evaluate(() => { window.__drawn = []; const rs = document.getElementById("run-state"), ed = document.getElementById("ed-text");
        (function frame() { const d = window.__drawn, last = d[d.length - 1], now = [rs.textContent, ed.value.length]; if (!last || last[0] !== now[0] || last[1] !== now[1]) d.push(now); requestAnimationFrame(frame); })(); });
      const drawn = () => page.evaluate(() => window.__drawn.splice(0));
      const before = await page.inputValue("#ed-text"); await drawn();
      const at = await page.evaluate(() => {
        const rows = ["InvertZAxis 1", "LaserPower 50", "ScanSpeed 10000"], ed = document.getElementById("ed-text");
        for (let i = 0; i < 8000; i++) { const y = ((i % 400) * 0.3).toFixed(2), z = (Math.floor(i / 400) * 0.3 + 0.2).toFixed(2); rows.push("-10.000 " + y + " " + z, "10.000 " + y + " " + z, "Write"); }
        const dt = new DataTransfer(); dt.setData("text/plain", rows.join("\n") + "\n");
        ed.focus(); ed.select(); const old = ed.value.length;
        ed.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
        return { run: document.getElementById("run-state").textContent, old: old, now: ed.value.length, want: rows.join("\n").length + 1 };
      });
      assert(/^reading 24 004 lines …$/.test(at.run) && at.now === at.old, "right after the paste: " + JSON.stringify(at));
      await page.waitForFunction(() => { const P = window.PrintLabPage; return P.study && P.study.done && P.study.result.stats.paths === 8000 && /ms$/.test(document.getElementById("run-state").textContent); }, null, { timeout: 60000 });
      let d = await drawn();
      const said = d.map((q) => q[0]), first = (re) => said.findIndex((t) => re.test(t));
      assert(d.some((q) => /^reading 24 004 lines/.test(q[0]) && q[1] === at.old), "the page was not drawn with 'reading …' before the text went in: " + JSON.stringify(d.slice(0, 4)));
      assert(first(/^reading 24 004 lines …$/) >= 0 && first(/^drawing the path of 8 000 lines …$/) > first(/^reading /) && first(/^8 000 lines written /) > first(/^drawing /) && !said.some((t) => /^…$/.test(t)), "what the run line said, frame by frame: " + JSON.stringify(said).slice(0, 700));
      assert(await page.evaluate((n) => document.getElementById("ed-text").value.length === n, at.want), "the text that was pasted did not come in whole");
      await page.focus("#ed-text"); await page.keyboard.press("Control+z");
      assert(await page.inputValue("#ed-text") === before, "Ctrl+Z does not take the long paste back");
      // a lesson: a loop of three lines that writes 20 000 lines on one place
      await page.evaluate(() => window.PrintLabPage.openLesson("line")); await drawn();
      const t0 = Date.now();
      await page.evaluate(() => { const ed = document.getElementById("ed-text"); ed.focus(); ed.value = "InvertZAxis 1\nLaserPower 50\nScanSpeed 10000\nvar $i = 0\nfor $i = 1 to 20000\n  -3 0 0.2\n  3 0 0.2\n  Write\nend\n"; ed.dispatchEvent(new Event("input", { bubbles: true })); });
      await page.waitForFunction(() => { const P = window.PrintLabPage; return P.study && P.study.done && P.study.cut && P.grade && /ms$/.test(document.getElementById("run-state").textContent); }, null, { timeout: 60000 });
      const took = Date.now() - t0; d = (await drawn()).map((q) => q[0]);
      const r = await page.evaluate(() => { const P = window.PrintLabPage, v = document.getElementById("lesson-verdict");
        return { run: document.getElementById("run-state").textContent, judged: P.grade.judged, message: P.grade.message, verdict: v.textContent, pass: v.dataset.pass, cut: P.study.cut, all: P.study.result.stats.paths, marked: P.state.done.line,
          list: [...document.querySelectorAll("#lesson-steps li")].map((li) => li.className + "|" + li.textContent.replace(/\s+/g, " ")), want: document.getElementById("lesson-steps").children.length }; });
      assert(d.some((t) => /^running the job: its loops have many passes …$/.test(t)), "the run line of the loop, frame by frame: " + JSON.stringify(d).slice(0, 600));
      assert(took < 40000, "the page worked for " + took + " ms on a lesson job of which it can show a part only");
      assert(/^shown: the first [\d ]+ of 20 000 line segments · /.test(r.run) && r.cut.shown < 20000 && r.all === 20000, "the run line of a lesson job that is shown in part: " + JSON.stringify({ run: r.run, cut: r.cut }));
      assert(r.judged === false && /^Not judged: this job is too large for a lesson \(20 000 line segments/.test(r.message) && r.verdict === r.message && r.pass !== "1" && !r.marked, "the verdict of a job that is too large for its lesson: " + JSON.stringify(r).slice(0, 700));
      assert(r.list.length > 1 && /not judged: this job is too large for a lesson/.test(r.list[0]) && r.list.every((t) => !/^ok/.test(t)) && r.list.slice(1).every((t) => /^wait\|.*not judged$/.test(t)), "the list of a job that is not judged: " + JSON.stringify(r.list));
      await ctx.close();
      assert(!errs.length, errs.join("\n"));
      return "the loop took " + took + " ms";
    });

    await check("only lines written with the laser on are counted as written: at power 0 the run line, the numbers and the empty glass say that nothing is exposed", async () => {
      const { ctx, page, errs } = await open(browser, { hash: "#lesson=free" });
      const H = "InvertZAxis 1\nScanSpeed 10000\n", dark = "LaserPower 0\n0 2 0\n5 2 0\nWrite\n";
      const read = () => page.evaluate(() => { const n = {}; document.querySelectorAll("#numbers div").forEach((d) => { n[d.querySelector("dt").textContent] = d.querySelector("dd").textContent; }); const e = document.getElementById("stage-empty");
        return { run: document.getElementById("run-state").textContent, written: n.Written, empty: e.hidden ? "" : e.textContent, report: document.getElementById("report").textContent }; });
      await runIn(page, null, H + dark); let m = await read();
      assert(/^nothing written: the laser power is 0 along all of it · /.test(m.run) && /^nothing\b/.test(m.written) && /^Nothing is exposed\. The laser power is 0 /.test(m.empty) && /Nothing is exposed/.test(m.report), "a job whose only line is at power 0: " + JSON.stringify(m).slice(0, 500));
      await runIn(page, null, H + "LaserPower 50\n0 0 0\n5 0 0\nWrite\n" + dark); m = await read();
      assert(/^1 line written · /.test(m.run) && m.written === "1 line" && !m.empty, "one line at 50 % and one at 0 %: " + JSON.stringify(m).slice(0, 300));
      await runIn(page, null, H + "LaserPower 50\n0 0 0\n5 0 0\n"); m = await read();
      assert(/^nothing written · /.test(m.run) && m.written === "nothing" && /^Nothing is written yet\. Points only collect/.test(m.empty), "points without a Write: " + JSON.stringify(m).slice(0, 400));
      await ctx.close();
      assert(!errs.length, errs.join("\n"));
    });

    await check("cuts: of lines that are centred below the surface only the tops are polymer, and the level cut opens where that polymer is", async () => {
      const { ctx, page, errs } = await open(browser, { hash: "#lesson=free" });
      const hatch = (z, inv) => "InvertZAxis " + inv + "\nLaserPower 45\nScanSpeed 10000\nvar $y = 0\nfor $y = -4 to 4 step 0.3\n  -4 $y " + z + "\n  4 $y " + z + "\n  Write\nend\n";
      const read = () => page.evaluate(() => { const c = document.getElementById("sec-level"), d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data; let amber = 0; for (let i = 0; i < d.length; i += 4) if (d[i] > 180 && d[i + 1] > 110 && d[i + 1] < 210 && d[i + 2] < 120) amber++;
        const P = window.PrintLabPage, f = P.study.field, n = f.dims[0] * f.dims[1]; let top = 0; P.study.dev.kept.forEach((v, i) => { if (v) top = Math.floor(i / n) * f.cell[2]; });
        return { amber: amber, all: c.width * c.height, z: P.sections.z, top: top, slider: document.getElementById("sec-z").value, note: document.getElementById("sections-field").textContent, empty: !document.getElementById("sections-empty").hidden }; });
      await runIn(page, null, hatch(0.2, 0)); let m = await read();
      assert(!m.empty && m.amber > 0.01 * m.all, "the level cut of lines centred 0.2 µm deep in the glass opens at " + m.z + " µm with " + m.amber + " of " + m.all + " points in polymer");
      assert(/Every line of this job is centred below the surface of the glass, and at most the top \d+ nm of it stands in the resist/.test(m.note), "the words under the cuts: " + m.note);
      await runIn(page, null, hatch(0.2, 1)); m = await read();
      assert(m.amber > 0.01 * m.all && Math.abs(m.z - m.top / 2) < 0.03 && !/centred below/.test(m.note), "an ordinary flat print no longer opens at half its height: " + JSON.stringify(m).slice(0, 300));
      // a thin post on a wide plate: half the height is in the post, not in the plate with its much larger area
      let plate = "InvertZAxis 1\nLaserPower 50\nScanSpeed 10000\nvar $y = 0\nfor $y = -4 to 4 step 0.2\n  -4 $y 0.2\n  4 $y 0.2\n  Write\nend\n"; for (let i = 0; i < 12; i++) plate += "-0.2 0 " + (0.5 + 0.3 * i).toFixed(1) + "\n0.2 0 " + (0.5 + 0.3 * i).toFixed(1) + "\nWrite\n";
      await runIn(page, null, plate); m = await read();
      assert(m.top > 3 && Math.abs(m.z - m.top / 2) < 0.06 && m.amber > 0 && m.amber < 0.02 * m.all, "a post on a plate no longer opens at half its height: " + JSON.stringify(m).slice(0, 300));
      await ctx.close();
      assert(!errs.length, errs.join("\n"));
    });

    await check("a line of an included file keeps its place: the picture names the file and the line in it, and for a job that stops in a file the run line does", async () => {
      const { ctx, page, errs } = await open(browser, { hash: "#lesson=free" });
      const part = Array(17).fill("% a header").join("\n") + "\n-3 0 0.2\n3 0 0.2\nWrite\n", main = "InvertZAxis 1\nLaserPower 50\nScanSpeed 10000\ninclude my-part.gwl\n-3 3 0.2\n3 3 0.2\nWrite\n";
      const go = (p) => page.evaluate(async ([m, p]) => { const P = window.PrintLabPage; await P.openFree(m, { files: { "my-part.gwl": p } }); while (!P.player) await new Promise((r) => setTimeout(r, 50)); const pl = P.player, out = []; pl.pause(); await pl.setPhase("write");
        for (const g of P.study.job.segments) { pl.seek((g.t0 + g.t1) / 2 / P.study.job.duration); await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 60))); out.push(pl._said); }
        return { said: out, from: P.study.job.segments.map((g) => [g.file, g.line, g.mainLine]), run: document.getElementById("run-state").textContent }; }, [main, p]);
      let r = await go(part);
      assert(JSON.stringify(r.from) === JSON.stringify([["my-part.gwl", 20, 4], [null, 7, null]]), "where the line segments come from: " + JSON.stringify(r.from));
      assert(/line 20 of my-part\.gwl/.test(r.said[0]) && /line 7\b(?! of)/.test(r.said[1]), "the picture names the lines as: " + JSON.stringify(r.said));
      r = await go(part + "LaserPower fifty\n");
      assert(/^stops at line 21 of my-part\.gwl · 1 line written · /.test(r.run), "the run line of a job that stops in a file: " + r.run);
      await ctx.close();
      assert(!errs.length, errs.join("\n"));
    });

    await check("cuts: the base with two liquids shows the channel numbers that its check names, both cuts carry their axes, and a job that exposes nothing leaves no sentence about the samples of the job before", async () => {
      const l = L.lessons.find((q) => q.id === "wg-twobase");
      const { ctx, page, errs } = await open(browser, { hash: "#lesson=wg-twobase" });
      await runIn(page, "wg-twobase", l.solution);
      const want = (() => { const s = L.study(l.solution, l.machine); return L.tools.numbered(L.tools.hollow(s).channels).map((c) => c.number + ":" + c.x.toFixed(1) + ":" + c.y.toFixed(1)).join(" "); })();
      const read = () => page.evaluate(() => { const P = window.PrintLabPage, a = document.getElementById("sec-level"), b = document.getElementById("sec-upright");
        return { tags: P.sections.tags.map((c) => c.number + ":" + c.x.toFixed(1) + ":" + c.y.toFixed(1)).join(" "), level: a.dataset.axes, upright: b.dataset.axes, axis: P.sections.axis, labels: [a.getAttribute("aria-label"), b.getAttribute("aria-label")],
          field: document.getElementById("sections-field").textContent, empty: !document.getElementById("sections-empty").hidden, checks: [...document.querySelectorAll("#lesson-steps li")].map((li) => li.textContent).join(" | ") }; });
      let m = await read();
      assert(/channels 3, 4/.test(m.checks) && /channels 1, 2/.test(m.checks), "the check of the lesson no longer names channels by number: " + m.checks);
      assert(m.tags === want && m.tags.split(" ").length === 4, "the level cut does not number the channels as the check does: " + m.tags + " | wanted " + want);
      assert(m.level === "xy" && m.upright === (m.axis === "x" ? "yz" : "xz") && /x runs to the right, y upward/.test(m.labels[0]) && /The channels are numbered 1 to 4/.test(m.labels[0]) && /z upward/.test(m.labels[1]), "the axes of the cuts: " + JSON.stringify(m).slice(0, 500));
      assert(/whose samples are \d+ nm apart sideways/.test(m.field), "the sentence about the samples: " + m.field);
      await page.selectOption("#sec-axis", m.axis === "x" ? "y" : "x");
      const turned = await read();
      assert(turned.upright === (m.axis === "x" ? "xz" : "yz"), "the upright cut does not name the axis it runs along: " + turned.upright);
      // points without a Write: nothing is exposed
      await runIn(page, "wg-twobase", "InvertZAxis 1\nLaserPower 50\n0 0 1\n1 0 1\n"); m = await read();
      assert(m.empty && !/whose samples are/.test(m.field) && m.field === "The cuts come from the dose field of the job.", "after a job that exposes nothing: " + JSON.stringify({ empty: m.empty, field: m.field }));
      // a basic lesson with a view of its own keeps its cuts without numbers (its lines have gaps, not channels)
      const sweep = L.lessons.find((q) => q.id === "sweep");
      await runIn(page, "sweep", sweep.solution); m = await read();
      assert(m.tags === "", "the gaps between the lines of lesson 11 are numbered as channels: " + m.tags);
      await ctx.close();
      assert(!errs.length, errs.join("\n"));
    });

    await check("on a phone every lesson of every track is on the screen without swiping a row sideways, each track shows its count, the numbers and the buttons of the lesson are large enough to hit, and the list takes no more than a quarter of the screen", async () => {
      const { ctx, page, errs } = await open(browser, { hash: "#lesson=array", width: 390, height: 844 });
      const nav = await page.evaluate(() => [...document.querySelectorAll(".lab-steps .lab-track")].map((g) => { const b = [...g.querySelectorAll("button")].map((x) => x.getBoundingClientRect()), c = g.querySelector(".lab-count").getBoundingClientRect(), t = g.querySelector("b").getBoundingClientRect();
        return { title: g.querySelector("b").textContent, n: b.length, scrolls: g.scrollWidth > g.clientWidth + 1, inView: b.every((q) => q.left >= 0 && q.right <= innerWidth && q.width > 0), count: c.width > 0 && c.left >= 0 && c.right <= innerWidth, countWithTitle: Math.abs(c.top - t.top) < 12 && t.right <= c.left + 1, clear: b.every((q) => q.top >= Math.max(t.bottom, c.bottom) - 1),
          small: b.filter((q) => q.width < 40 || q.height < 40).length, overlap: b.some((q, i) => b.some((o, j) => j > i && q.left < o.right - 1 && o.left < q.right - 1 && q.top < o.bottom - 1 && o.top < q.bottom - 1)) }; }));
      assert(nav.length === 3 && nav[0].n === 12, "the tracks: " + JSON.stringify(nav).slice(0, 300));
      for (const t of nav) assert(!t.scrolls && t.inView && t.count && t.countWithTitle && t.clear && !t.small && !t.overlap, "390 px, " + t.title + ": " + JSON.stringify(t));
      const list = await page.evaluate(() => { const n = document.getElementById("steps").getBoundingClientRect(), high = (id) => Math.round(document.getElementById(id).getBoundingClientRect().height);
        return { high: Math.round(n.height), buttons: ["lesson-hint", "lesson-reset", "lesson-solution"].map(high), free: Math.round(document.querySelector("#steps .free").getBoundingClientRect().height), sideways: document.documentElement.scrollWidth }; });
      assert(list.high <= 844 / 4 + 4 && list.free >= 40 && list.sideways <= 390, "390 px, the list of lessons: " + JSON.stringify(list));
      assert(list.buttons.every((v) => v >= 40), "390 px, the three buttons under the check are " + list.buttons.join(", ") + " px high");
      const wide = await open(browser, { hash: "#lesson=array", width: 1280, height: 900 });
      const rows = await wide.page.evaluate(() => [...document.querySelectorAll(".lab-steps .lab-track")].map((g) => new Set([...g.querySelectorAll("button")].map((x) => Math.round(x.getBoundingClientRect().top))).size).join());
      await wide.ctx.close();
      assert(rows === "1,1,1", "on a wide screen a track is broken into rows: " + rows);
      await ctx.close();
      assert(!errs.length && !wide.errs.length, errs.concat(wide.errs).join("\n"));
    });

    await check("the line above the editor counts script messages and print messages apart, is red when the print has an error, and says what was written: lines, with the line segments of the report beside them where the two numbers differ", async () => {
      const { ctx, page, errs } = await open(browser, { hash: "#lesson=free" });
      await runIn(page, null, "InvertZAxis 1\nGalvoScanMode\nContinuousMode\nFindInterfaceAt 0\nLaserPower 50\nScanSpeed 10000\n-3 0 0.2\n3 0 0.2\nWrite\n");
      let m = await cardsNow(page);
      assert(/^1 line written · script: 0 warnings · print: 0 warnings · \d+ ms$/.test(m.run) && !m.bad && m.script === "ok" && m.print === "ok", "a clean job of one line: " + m.run);
      const numbers = m.numbers.join("|");
      assert(/Written1 line(\||$)/.test(numbers), "the numbers do not say '1 line': " + numbers.slice(0, 200));
      // One word per thing. A line is one trajectory of a Write; the report counts line segments. A helix of one
      // Write with 145 points is 1 line of 144 line segments: both numbers stand side by side, with their names.
      await runIn(page, null, ONE_HELIX);
      m = await cardsNow(page);
      const segs = await page.evaluate(() => window.PrintLabPage.study.job.segments.length);
      assert(segs > 100 && new RegExp("^1 line written \\(" + segs + " line segments\\) · ").test(m.run) && m.numbers.some((t) => t === "Written1 line (" + segs + " line segments)") && m.report.some((t) => new RegExp("^The job\\. " + segs + " line segments, ").test(t)) &&
        !/exposure/.test(m.run), "a helix of one Write: " + JSON.stringify([m.run, m.numbers.slice(0, 5), m.report.filter((t) => /^The job/.test(t))]).slice(0, 600));
      // a job whose script is fine and whose print is not: the line floats above the glass
      await runIn(page, null, "InvertZAxis 1\nGalvoScanMode\nContinuousMode\nFindInterfaceAt 0\nLaserPower 50\nScanSpeed 10000\n-3 0 3\n3 0 3\nWrite\n");
      m = await cardsNow(page);
      assert(/script: 0 warnings · print: 1 error/.test(m.run) && m.bad && m.script === "ok" && m.print === "error", "a job whose print fails: " + m.run + " " + m.script + " " + m.print);
      const href = await page.evaluate(() => { const a = document.querySelector("#run-state a"); return a ? a.getAttribute("href") + " " + a.textContent : ""; });
      assert(/^#report-h print: 1 error/.test(href), "the print messages are no link to the report: " + href);
      // The verdict of the report counts when it alone carries its rating. A wall written too coarsely to hold (lines
      // 0.5 µm apart, layers 1 µm apart) "stands in part": a warning, with no warning among the items below it.
      const levels = () => page.evaluate(() => [...document.querySelectorAll("#report > li")].map((li) => li.dataset.level + ":" + (li.dataset.code || "")));
      await runIn(page, null, "var $p = 50\nScanSpeed 10000\nPowerValuesOn\nlocal $y = 0\nlocal $z = 0\nfor $z = 0 to 10 step 1\n  for $y = -8 to 8 step 0.5\n    -10 $y 0 $p\n    10 $y 0 $p\n    Write\n  end\n  AddZDrivePosition -1\nend\n");
      m = await cardsNow(page);
      const lv = await levels(), alone = lv[0] === "warning:verdict" && !lv.slice(1).some((t) => /^(warning|error):/.test(t));
      if (alone) assert(/ · print: 1 warning · /.test(m.run) && m.print === "warning" && !m.bad, "the verdict is the only warning of the report, and the line says: " + m.run + " (" + m.print + ")");
      else assert(!/print: 0 warnings/.test(m.run) || !/^(warning|error):verdict/.test(lv[0]), "the verdict is rated " + lv[0] + " and the line says: " + m.run);
      // the rule itself, with the ratings of a report given: the verdict first, then the items below it
      const rated = (verdict, items) => page.evaluate(async ([verdict, items]) => {
        const S = window.PrintSim, real = S.inspect;
        S.inspect = function (job, dev) {
          const r = real.call(S, job, dev);
          if (!dev) return r;
          let k = 0;
          return r.map((it) => it.code === "verdict" ? Object.assign({}, it, { level: verdict }) : it.code === "about" ? it : Object.assign({}, it, { level: items[k++] || "note" }));
        };
        try { await window.PrintLabPage.run({ play: false }); } finally { S.inspect = real; }
        const rs = document.getElementById("run-state");
        return (rs.textContent.match(/print: [^·]*/) || [""])[0].trim() + " | " + rs.dataset.print + (rs.classList.contains("bad") ? " | red" : "");
      }, [verdict, items]);
      await runIn(page, null, "InvertZAxis 1\nGalvoScanMode\nContinuousMode\nFindInterfaceAt 0\nLaserPower 50\nScanSpeed 10000\n-3 0 0.2\n3 0 0.2\nWrite\n");
      const counts = [await rated("warning", ["note", "good"]), await rated("error", ["note", "good"]), await rated("warning", ["warning", "warning"]), await rated("error", ["warning", "warning"]), await rated("error", ["error", "warning"]), await rated("good", ["note", "good"])];
      assert(counts.join(" ; ") === "print: 1 warning | warning ; print: 1 error, 0 warnings | error | red ; print: 2 warnings | warning ; print: 1 error, 2 warnings | error | red ; print: 1 error, 1 warning | error | red ; print: 0 warnings | ok",
        "the count of the print messages with the verdict: " + counts.join(" ; "));
      await ctx.close();
      assert(!errs.length, errs.join("\n"));
    });

    // the page reads a store again (as after closing the browser)
    const reread = async (page) => { await page.reload(); await page.waitForFunction(() => window.PrintLabPage, null, { timeout: 30000 }); await page.evaluate(() => window.PrintLabPage.ready); return freeNow(page); };
    const developedStatus = (page) => page.evaluate(async () => { const p = window.PrintLabPage.player; p.pause(); await p.setPhase("developed"); await p.seek(1);
      for (let i = 0; i < 40 && !/^(the last job that ran · )?developed/.test(document.querySelector("#stage .s3d-status").textContent); i++) await new Promise((r) => setTimeout(r, 100));
      return document.querySelector("#stage .s3d-status").textContent; });

    await check("free play: an older store that holds a machine which a job or a link chose gives 63× dip-in back; a choice that it recorded as made by hand is kept, with its resist", async () => {
      const { ctx, page, errs } = await open(browser, { hash: "#lesson=free" });
      const put = (free) => page.evaluate((v) => localStorage.setItem("dlw-print-lab", v), JSON.stringify({ v: 2, lesson: "free", scripts: { free: TWO }, done: {}, free: free }));
      // the page of before wrote the objective that a job had chosen into the machine of free play, without a mark
      await put({ objective: "63x", resist: "ip-s", hand: null });
      let m = await reread(page);
      assert(m.objective === "63x-dill" && m.resist === "ip-dip" && m.menu === "63x-dill" && m.why === "invert", "a machine that a job chose came back from an older store: " + JSON.stringify(m).slice(0, 300));
      await put({ objective: "63x", resist: "ip-dip", hand: { invert: "1", by: "link" } });
      m = await reread(page);
      assert(m.objective === "63x-dill" && m.why === "invert", "a machine that a link named came back from an older store: " + JSON.stringify(m).slice(0, 300));
      await put({ objective: "25x", resist: "ip-s", hand: { invert: "1", by: "hand" } });
      m = await reread(page);
      assert(m.objective === "25x" && m.resist === "ip-s" && m.why === "hand", "a choice by hand of an older store is lost: " + JSON.stringify(m).slice(0, 300));
      await ctx.close();
      assert(!errs.length, errs.join("\n"));
    });

    await check("free play: a message, the run line, the report, the table of lines and the log name the line of an included file and the line of the job that includes it; a click goes to both, and the file is shown with its line numbers", async () => {
      const { ctx, page, errs } = await open(browser, { hash: "#lesson=free" });
      const head = "% my header\nInvertZAxis 1\nGalvoScanMode\nContinuousMode\nFindInterfaceAt 0\nLaserPower 50\nScanSpeed 10000\nMysteryThing 4\nMessageOut \"header read\"\n";
      const part = (bad) => "% my part\n-3 0 0.2\n3 0 0.2\nWrite\nLaserPower 20\n-3 1 0.2\n3 1 0.2\nWrite\n" + (bad ? "LaserPower $nope\n" : "") + "-3 2 0.2\n3 2 0.2\nWrite\n";
      const main = "% main\ninclude my-header.gwl\ninclude parts\\my-part.gwl\n-3 -1 0.2\n3 -1 0.2\nWrite\n";
      const add = (files) => page.evaluate(async (f) => { await window.PrintLabPage.addFiles(f); }, files);
      const read = () => page.evaluate(() => { const all = (q) => [...document.querySelectorAll(q)].map((e) => e.textContent.replace(/\s+/g, " ").trim()), v = document.getElementById("files-view"), at = v.querySelector(".l.at");
        return { run: document.getElementById("run-state").textContent, problems: all("#problems > li"), report: all("#report > li"), rows: all("#lines tbody tr"), log: all("#log li"), stale: all(".lab-stale")[0] || "", card: all("#stage .pl-card")[0] || "",
          view: v.hidden ? null : { file: v.dataset.file, at: v.dataset.at, marked: at ? at.dataset.n + "|" + at.textContent.trim() : "", numbered: v.querySelectorAll(".l[data-n]").length }, caret: window.PrintLabPage.editor.caret().line }; });
      await runIn(page, null, main); await add({ "my-header.gwl": head, "my-part.gwl": part(false) });
      let m = await read();
      // a warning in line 8 of the header, which line 2 of the job includes
      assert(m.problems.some((t) => /^Warning, line 8 of my-header\.gwl \(included in line 2\)'MysteryThing'/.test(t)) && !m.problems.some((t) => /line 2 \(in my-header/.test(t)), "the message does not name the line of the file: " + JSON.stringify(m.problems).slice(0, 500));
      assert(m.rows.length === 4 && /^4 of my-part\.gwl50 %/.test(m.rows[0]) && /^8 of my-part\.gwl20 %/.test(m.rows[1]) && /^620 %/.test(m.rows[3]), "the table of lines does not name the file of a line: " + JSON.stringify(m.rows));
      assert(m.log.some((t) => /^line 9 of my-header\.gwlheader read$/.test(t)), "the log does not name the file of a line: " + JSON.stringify(m.log));
      // a click on the message: the include line in the editor, and the file opened at its line 8, which is marked
      await page.evaluate(() => { [...document.querySelectorAll("#problems > li button")].filter((b) => /^Warning, line 8 of my-header/.test(b.textContent))[0].click(); });
      m = await read();
      assert(m.caret === 2 && m.view && m.view.file === "my-header.gwl" && m.view.at === "8" && m.view.marked === "8|MysteryThing 4" && m.view.numbered === 9, "the click does not lead to the line of the file: " + JSON.stringify([m.caret, m.view]));
      // an error in line 9 of the part, after two lines were written: the job stops THERE, says the run line and the report
      await add({ "my-part.gwl": part(true) });
      m = await read();
      assert(/^stops at line 9 of my-part\.gwl · 2 lines written · script: 1 error/.test(m.run), "the run line of a job that stops in a file: " + m.run);
      assert(m.problems.some((t) => /^Error, line 9 of my-part\.gwl \(included in line 3\)The variable \$nope/.test(t)), "the error does not name the line of the file: " + JSON.stringify(m.problems).slice(0, 400));
      assert(/^The job stops at line 9 of my-part\.gwl \(included in line 3\)\. That line has an error: /.test(m.report[0]) && /line 9 of my-part\.gwl$/.test(m.report[0]), "the report of a job that stops in a file: " + m.report[0]);
      await page.evaluate(() => { document.querySelector("#report > li.lab-stop button").click(); });
      m = await read();
      assert(m.caret === 3 && m.view && m.view.file === "my-part.gwl" && m.view.marked === "9|LaserPower $nope", "the button of the report does not lead to the line of the file: " + JSON.stringify([m.caret, m.view]));
      // an error in the first line of a file, so that nothing is written: the run line, the note on the cards and the
      // card over the picture name line 1 of that file, and the card shows that line of the file
      await add({ "my-header.gwl": "LaserPower $nope\n" + head });
      m = await read();
      assert(/^1 error, the first in line 1 of my-header\.gwl \(included in line 2\) · the picture and the numbers show the last job that ran$/.test(m.run), "the run line of an error in a file: " + m.run);
      assert(/error in line 1 of my-header\.gwl \(included in line 2\), so it did not run/.test(m.stale) && /^The job has an error in line 1 of my-header\.gwl \(included in line 2\)/.test(m.card) && /1LaserPower \$nope/.test(m.card) && !/include my-header/.test(m.card),
        "the cards of an error in a file: " + JSON.stringify([m.stale, m.card]).slice(0, 500));
      // two files of one name from two folders: free play holds one per name and says so, when they are added and where the job includes both
      await runIn(page, null, "InvertZAxis 1\nFindInterfaceAt 0\nLaserPower 50\nScanSpeed 10000\ninclude a\\slice.gwl\nMoveStageX 20\ninclude b\\slice.gwl\n");
      await add({ "a/slice.gwl": "-5 0 0.2\n5 0 0.2\nWrite\n", "b/slice.gwl": "0 -5 0.2\n0 5 0.2\nWrite\n0 -5 1\n0 5 1\nWrite\n" });
      const two = await page.evaluate(() => ({ note: document.getElementById("files-note").textContent, twice: document.getElementById("files").dataset.twice, kept: Object.keys(window.PrintLabPage.state.free.files).filter((n) => /slice/.test(n)).length }));
      assert(two.kept === 1 && /'slice\.gwl' is there twice \(a, b\): free play holds one file per name, so only the first was added/.test(two.note) && /The job includes 'a\\slice\.gwl' and 'b\\slice\.gwl'/.test(two.note) && /load the same 'slice\.gwl'/.test(two.note) && two.twice === "slice.gwl",
        "two files of one name: " + JSON.stringify(two));
      await add({ "slice.gwl": "0 0 0.2\n1 0 0.2\nWrite\n" });
      const again = await page.evaluate(() => document.getElementById("files-note").textContent);
      assert(/'slice\.gwl' replaced the file of that name that was here\./.test(again), "a file that replaces another does not say so: " + again);
      await ctx.close();
      assert(!errs.length, errs.join("\n"));
    });

    await check("a job larger than the page keeps is shown up to the limit and counted whole: the run line, the report and the numbers say which number is of the part that is shown and which of the whole job", async () => {
      const { ctx, page, errs } = await open(browser, { hash: "#lesson=free" });
      // six blocks side by side, each 300 layers of 201 lines: 361 800 lines, more than the 200 000 events that are kept
      const BIG = "InvertZAxis 1\nGalvoScanMode\nContinuousMode\nPowerScaling 1.0\nLaserPower 45\nScanSpeed 20000\nvar $s = 0\nvar $l = 0\nvar $y = 0\nfor $s = 1 to 6\n  FindInterfaceAt 0.5\n  for $l = 0 to 299\n    for $y = -10 to 10 step 0.1\n      -10 $y 0\n      10 $y 0\n      Write\n    end\n    AddZDrivePosition 0.3\n  end\n  AddZDrivePosition -90\n  MoveStageX 60\nend\n";
      await runIn(page, null, BIG);
      const m = await cardsNow(page), w = await page.evaluate(() => { const r = window.PrintLabPage.study.result; return r.whole ? { all: r.whole.paths, shown: r.stats.paths, complete: r.whole.complete, positions: r.whole.stagePositions, line: r.stoppedAt.line } : null; });
      const plain = (t) => t.replace(/[^\x21-\x7e·]/g, "");                 // (without the spaces of any kind inside the numbers)
      assert(w && w.all === 361800 && w.shown < w.all && w.shown > 150000 && w.complete, "the job is not counted whole: " + JSON.stringify(w));
      assert(plain(m.run).indexOf("shown:" + w.shown + "ofthe" + w.all + "linesofthewholejob·script:") === 0, "the run line: " + m.run);
      const stop = m.report[0];
      assert(m.first === "lab-stop" && /^Only a part of this job is shown\. The simulator stops here, at line \d+, in pass 4 of 6 of the loop that starts on line 10/.test(stop) && (stop.match(/stops/g) || []).length === 1 && /% of the job by path length/.test(stop) &&
        plain(stop).indexOf("Thewholejobwrites" + w.all + "lines") > 0 && /a number of the whole job says so\.line \d+$/.test(stop), "the stop sentence: " + stop);
      const numbers = m.numbers.map(plain);
      assert(numbers.indexOf("Shown:written" + w.shown + "lines") >= 0 && numbers.indexOf("Wholejob:written" + w.all + "linesat" + w.positions + "stagepositions") >= 0 && numbers.some((t) => /^Wholejob:laseronfor\d/.test(t)) && numbers.some((t) => /^Wholejob:pathlength7[.,]24m$/.test(t)) &&
        numbers.some((t) => /^Shown:laseronfor/.test(t)) && numbers.some((t) => /^Shown:withjumpsandmoves/.test(t)) && !numbers.some((t) => /^(Wholejob\d|Laseronfor|Pathlength|Written|Polymer)/.test(t)),
        "the numbers do not say which is which: " + JSON.stringify(m.numbers));
      assert(!m.report.some((t) => /the whole job takes/.test(t)), "the report gives the time of the part as the whole job's: " + JSON.stringify(m.report.filter((t) => /whole job/.test(t))).slice(0, 500));
      await ctx.close();
      assert(!errs.length, errs.join("\n"));
    });

    await check("one verdict: where the dose field cannot follow the lines, the status under the picture, the table of lines and the numbers repeat the verdict of the report; a line in the glass reads 'in the glass' and has no size", async () => {
      const { ctx, page, errs } = await open(browser, { hash: "#lesson=free" });
      const HEAD = "InvertZAxis 1\nGalvoScanMode\nContinuousMode\nPowerScaling 1.0\nFindInterfaceAt 0\n";
      const read = async () => { const status = await developedStatus(page), c = await cardsNow(page);
        const x = await page.evaluate(() => { const P = window.PrintLabPage, o = P.outcome, rows = [...document.querySelectorAll("#lines tbody tr")];
          return { fine: P.study.fine, verdict: o ? o.verdict || null : null, basis: o ? o.basis || null : null, resolved: o ? o.resolved : null, fates: o && o.fates ? Array.from(new Set(o.fates)).sort().join() : null,
            rows: rows.map((tr) => [...tr.children].map((td) => td.textContent).join(";")), states: rows.map((tr) => tr.dataset.state).join() }; });
        return Object.assign(x, { status: status, report: c.report, numbers: c.numbers }); };
      // a block of 20 × 20 × 3 µm at 45 %: an ordinary job, and more lines than the samples of the field can follow
      await runIn(page, null, HEAD + "LaserPower 45\nScanSpeed 10000\nvar $y = 0\nvar $z = 0\nfor $z = 0 to 3 step 0.3\n  for $y = -10 to 10 step 0.2\n    -10 $y $z\n    10 $y $z\n    Write\n  end\nend\n");
      let m = await read();
      assert(m.fine === false && /^The print stands\./.test(m.report[0]) && m.verdict === "stands" && m.resolved === false && m.fates === "1", "the block is no job that the field cannot follow, or the report does not say that it stands: " + JSON.stringify([m.fine, m.report[0], m.verdict, m.fates]).slice(0, 500));
      assert(/^developed, whole job: the print stands, about [\d\s  ]+µm³ of polymer \(/.test(m.status) && !/too coarse|cannot/.test(m.status), "the status under the picture does not repeat the verdict: " + m.status);
      assert(m.rows.length === 1 && /;stays \(the estimate of the print report\)$/.test(m.rows[0]) && !/too fine|cannot|not judged/.test(m.rows[0]), "the table of lines does not repeat the verdict: " + JSON.stringify(m.rows));
      assert(m.numbers.some((t) => /^Polymer that staysabout .* µm³ \(estimate\)$/.test(t)) && !m.numbers.some((t) => /^Polymer that hardens/.test(t)), "the numbers do not repeat the verdict: " + JSON.stringify(m.numbers.filter((t) => /olymer/.test(t))));
      // long lines far apart, written 3 µm above the glass: the report says that nothing stays, and so do the others
      await runIn(page, null, HEAD + "LaserPower 50\nScanSpeed 10000\nvar $y = 0\nfor $y = -60 to 60 step 4\n  -60 $y 3\n  60 $y 3\n  Write\nend\n");
      m = await read();
      assert(m.fine === false && /^Nothing stays\./.test(m.report[0]) && m.verdict === "nothing" && m.fates === "0" && /^developed, whole job: nothing stays on the glass/.test(m.status) && /;hardens, but washes away \(the estimate of the print report\)$/.test(m.rows[0]) &&
        m.numbers.some((t) => /^Polymer that staysnone \(the estimate of the print report\)$/.test(t)) && m.numbers.some((t) => /^Polymer that hardensabout /.test(t)), "a job of which nothing stays: " + JSON.stringify([m.report[0], m.status, m.rows, m.numbers.filter((t) => /olymer/.test(t))]).slice(0, 900));
      // two lines one above the other, the first 3 µm inside the glass: it is not said to stay, and it has no width and no height
      await runIn(page, null, HEAD + "LaserPower 50\nScanSpeed 10000\n-3 0 -3\n3 0 -3\nWrite\n-3 0 0.2\n3 0 0.2\nWrite\n");
      m = await read();
      assert(m.rows.length === 2 && /;–;–;in the glass: nothing hardens$/.test(m.rows[0]) && /nm;\d+ nm;stays$/.test(m.rows[1]) && m.states === "glass,ok", "a line in the glass and a line above it: " + JSON.stringify([m.rows, m.states]));
      // a block that starts 2 µm inside the glass: the lines of one line of the job are counted apart, in the glass and in the resist
      await runIn(page, null, HEAD.replace("FindInterfaceAt 0", "FindInterfaceAt 2") + "LaserPower 50\nScanSpeed 10000\nvar $y = 0\nvar $z = 0\nfor $z = 0 to 4 step 0.4\n  for $y = -2 to 2 step 0.3\n    -2 $y $z\n    2 $y $z\n    Write\n  end\nend\n");
      m = await read();
      const inGlass = m.rows.filter((t) => /in the glass: nothing hardens$/.test(t)), above = m.rows.filter((t) => /;stays$/.test(t));
      assert(m.rows.length === 2 && inGlass.length === 1 && above.length === 1 && /^14 × \d+;/.test(inGlass[0]) && /^14 × \d+;/.test(above[0]) && /lies? in the glass|in the glass/.test(m.report.join(" ")), "a block that starts in the glass: " + JSON.stringify(m.rows));
      // the writing window at every speed of the job
      await runIn(page, null, HEAD + "LaserPower 50\nScanSpeed 10000\n-3 0 0.2\n3 0 0.2\nWrite\nScanSpeed 40000\n-3 1 0.2\n3 1 0.2\nWrite\n");
      const windows = (await cardsNow(page)).numbers.filter((t) => /^Window at /.test(t));
      assert(windows.length === 2 && /^Window at 10.?000 µm\/s/.test(windows[0]) && /^Window at 40.?000 µm\/s/.test(windows[1]), "the windows of a job with two speeds: " + JSON.stringify(windows));
      await ctx.close();
      assert(!errs.length, errs.join("\n"));
    });

    await check("one verdict, line by line: where the print stands in part and the field cannot follow the lines, every row of the table says what the report decided for that line and the picture gets the same list; a job that the report calls empty has no polymer that stays", async () => {
      const { ctx, page, errs } = await open(browser, { hash: "#lesson=free" });
      const read = async () => { const status = await developedStatus(page), c = await cardsNow(page);
        const x = await page.evaluate(() => { const P = window.PrintLabPage, o = P.outcome || {}, s = P.study, rows = [...document.querySelectorAll("#lines tbody tr")], n = [0, 0, 0];
          const facts = s._report && s._report[0] && s._report[0].facts;
          if (o.fates) o.fates.forEach((v) => { n[v]++; });
          return { fine: s.fine, verdict: o.verdict || null, basis: o.basis || null, resolved: o.resolved, kept: o.keptVolume, fates: o.fates ? n : null, same: !!(facts && o.fates === facts.fates), segments: s.job.segments.length,
            raw: s.dev ? s.dev.stats.keptVolume : null, film: facts ? facts.film || 0 : 0, keptAt: typeof o.keptAt === "function" ? [o.keptAt(1, 0, 0), o.keptAt(1, 2, 0)] : null,
            rows: rows.map((tr) => [...tr.children].map((td) => td.textContent).join(";")), states: rows.map((tr) => tr.dataset.state).join(), note: document.getElementById("lines-note").textContent }; });
        return Object.assign(x, { status: status, report: c.report, numbers: c.numbers }); };
      // A wall written too coarsely to hold: lines 0.5 µm apart in layers 1 µm apart, 20 × 16 × 10 µm. The lines of the
      // first layer reach the glass and stay; the layers above it have no hold. More lines than the field can follow.
      await runIn(page, null, "var $p = 50\nScanSpeed 10000\nPowerValuesOn\nlocal $y = 0\nlocal $z = 0\nfor $z = 0 to 10 step 1\n  for $y = -8 to 8 step 0.5\n    -10 $y 0 $p\n    10 $y 0 $p\n    Write\n  end\n  AddZDrivePosition -1\nend\n");
      let m = await read();
      assert(m.fine === false && m.resolved === false && /^The print stands in part\./.test(m.report[0]) && m.verdict === "part", "the wall is no job that stands in part on a field that cannot follow it: " + JSON.stringify([m.fine, m.verdict, m.report[0]]).slice(0, 400));
      assert(m.same && m.fates && m.fates[1] === 33 && m.fates[0] === 330 && m.fates[2] === 0, "the picture did not get the list of the verdict (33 stay, 330 wash away): " + JSON.stringify([m.same, m.fates, m.segments]));
      assert(m.rows.length === 2 && /^10 × 33;.*;stays \(the estimate of the print report\)$/.test(m.rows[0]) && /^10 × 330;.*;hardens, but washes away \(the estimate of the print report\)$/.test(m.rows[1]) && m.states === "ok,washed" &&
        !/see the print report/.test(m.rows.join(" ")) && /says what the print report estimates for each line/.test(m.note), "the rows of a print that stands in part: " + JSON.stringify([m.rows, m.states]));
      assert(/^developed, whole job: the print stands in part/.test(m.status) && !/not known/.test(m.status), "the status under the picture: " + m.status);
      const table = await page.evaluate(() => { const b = document.getElementById("lines").parentNode; return [b.clientWidth, b.scrollWidth]; });
      assert(table[1] <= table[0], "the words of the last column push the table out of its frame on a wide screen: " + table.join(" < "));
      // a row of several pieces that do not share one fate: a spiral staircase of one line, of which the report lets
      // the foot stay and leaves the rest open or lets it wash away, is told in numbers
      const mixed = await page.evaluate(() => {
        const P = window.PrintLabPage, S = window.PrintSim, real = S.inspect, done = (r) => { S.inspect = real; return r; };
        // (the list of the report for this run: the first 4 line segments stay, 3 wash away, the others are open)
        S.inspect = function (job, dev) {
          const r = real.call(S, job, dev);
          if (!dev || !r[0] || !r[0].facts) return r;
          const facts = Object.assign({}, r[0].facts, { verdict: "part", resolved: false, basis: "lines" }), list = new Uint8Array(job.segments.length).fill(2);
          list.fill(1, 0, 4); list.fill(0, 4, 7);
          Object.defineProperty(facts, "fates", { value: list, enumerable: false });
          return [Object.assign({}, r[0], { facts: facts })].concat(r.slice(1));
        };
        return P.openFree("InvertZAxis 1\nFindInterfaceAt 0\nLaserPower 50\nScanSpeed 10000\n0 0 0\n1 0 0.3\n2 0 0.6\n3 0 0.9\n4 0 1.2\n5 0 1.5\n6 0 1.8\n7 0 2.1\n8 0 2.4\n9 0 2.7\nWrite\n").then(() => done([...document.querySelectorAll("#lines tbody tr td:last-child")].map((td) => td.textContent)), (e) => done(String(e)));
      });
      assert(mixed.length === 1 && mixed[0] === "of its 9 pieces that harden, 4 stay, 3 wash away, 2 are not known to be attached (the estimate of the print report)", "a line whose pieces do not share one fate: " + JSON.stringify(mixed));
      // A job that the report calls empty: a weak line and a weak corner of a job that states InvertZAxis 0 lie in the
      // glass on the dip-in machine. At the corner the light of two lines adds up, and the samples of the surface
      // plane show a film there; the report does not count it, and neither do the numbers.
      await runIn(page, null, "InvertZAxis 0\n0 0 0.2\n3 0 0.2\nWrite\n0 2 0.2\n3 2 0.2\n3 4 0.2\nWrite\n");
      m = await read();
      assert(/^Nothing hardens\./.test(m.report[0]) && m.verdict === "nothing" && m.resolved === true && m.film > 0 && m.raw > 0, "two lines in the glass are no job that leaves only a film: " + JSON.stringify([m.report[0], m.verdict, m.film, m.raw]).slice(0, 400));
      assert(m.kept === 0 && m.numbers.some((t) => t === "Polymer that staysnone") && m.numbers.some((t) => t === "Washed awaynothing") && !m.numbers.some((t) => /^Polymer that stays.*µm³/.test(t)),
        "the numbers give a volume that stays for a job the report calls empty: " + JSON.stringify([m.kept, m.numbers.filter((t) => /olymer|Washed/.test(t))]));
      assert(m.keptAt && m.keptAt[0] === false && m.keptAt[1] === false && m.fates && m.fates[1] === 0 && !/µm³ of polymer stay/.test(m.status), "the picture is told that polymer stays where the report says the substrate is empty: " + JSON.stringify([m.keptAt, m.fates, m.status]));
      // the same for a job that the samples cannot follow: 61 lines that hang 6 µm above the glass
      await runIn(page, null, "InvertZAxis 1\nLaserPower 50\nScanSpeed 10000\nvar $y = 0\nfor $y = -30 to 30 step 1\n  -30 $y 6\n  30 $y 6\n  Write\nend\n");
      m = await read();
      assert(m.verdict === "nothing" && m.resolved === false && m.numbers.some((t) => /^Polymer that staysnone/.test(t)) && !m.numbers.some((t) => /^Polymer that stays.*\b0 µm³/.test(t)), "a job that hangs above the glass: " + JSON.stringify([m.verdict, m.resolved, m.numbers.filter((t) => /olymer|Washed/.test(t))]));
      await ctx.close();
      assert(!errs.length, errs.join("\n"));
    });

    await check("one page, one answer: the facts of the verdict go to the picture as they are; every row of the table, also of a point and of a line below the threshold, reads the fate that the report gives it", async () => {
      const { ctx, page, errs } = await open(browser, { hash: "#lesson=free" });
      const HEAD = "InvertZAxis 1\nFindInterfaceAt 0\nScanSpeed 10000\n", EST = " (the estimate of the print report)";
      const read = async (script) => { await runIn(page, null, script); return page.evaluate(() => { const P = window.PrintLabPage, o = P.outcome, s = P.study, x = P.lessons.report(s)[0].facts, all = (q) => [...document.querySelectorAll(q)].map((e) => e.textContent.replace(/\s+/g, " ").trim());
        return { fine: s.fine && x.resolved !== false, verdict: o.verdict, same: ["verdict", "basis", "fates", "dotFates", "fills"].filter((k) => o[k] !== x[k]).join(), lineVolume: [o.lineVolume, x.lineVolume], estimate: [o.estimate, x.estimate], counted: [o.partsCounted, x.partsCounted], fills: x.fills ? x.fills.map((f) => f.closes) : null,
          fates: Array.from(x.fates).join(""), dots: Array.from(x.dotFates).join(""), rows: all("#lines tbody tr").length, says: all("#lines tbody tr td:last-child"), size: [...document.querySelectorAll("#lines tbody tr")].map((r) => r.children[4].textContent), states: [...document.querySelectorAll("#lines tbody tr")].map((r) => r.dataset.state).join() }; }); };
      const handed = (m, what) => assert(m.same === "" && (m.lineVolume[0] === m.lineVolume[1] || (m.lineVolume[0] === null && m.lineVolume[1] === undefined)) && m.estimate[0] === m.estimate[1] && m.counted[0] === m.counted[1], what + ": the picture was not told the facts of the report: " + JSON.stringify(m).slice(0, 500));
      // a dense block of lines that are all below the threshold on their own: they harden together, and it stands
      const HATCH = (p, n) => HEAD + "LaserPower " + p + "\nvar $z = 0\nvar $y = 0\nfor $z = 0.1 to " + n + " step 0.2\n  for $y = 0 to 6 step 0.1\n    0 $y $z\n    6 $y $z\n    Write\n  end\nend\n";
      let m = await read(HATCH(34, 0.75)); handed(m, "a dense block at 34 %");
      assert(m.verdict === "stands" && m.fills && m.fills.length === 1 && /^1+$/.test(m.fates) && m.says.length === 1 && m.says[0] === "stays: hardened together with its neighbours" && m.states === "ok", "weak lines that harden together: " + JSON.stringify([m.verdict, m.fills, m.says, m.states]));
      // ten long lines from 20 to 65 %, too fine for the samples of their field: the weak ones have nothing near them
      const series = (len, gap) => HEAD + "var $p = 0\nvar $y = 0\nfor $p = 20 to 65 step 5\n  set $y = ($p - 20) * " + gap + "\n  LaserPower $p\n  0 $y 0.2\n  " + len + " $y 0.2\n  Write\nend\n";
      m = await read(series(40, 0.8)); handed(m, "a dose series of 40 µm");
      const want = (f) => (f === "1" ? "stays" + EST : "hardens, but washes away" + EST);
      assert(!m.fine && m.verdict === "part" && /^0000/.test(m.fates) && m.says.length === 10 && m.says.slice(0, 4).every((t) => t === "below the threshold: stays liquid") && m.says.slice(4).every((t, i) => t === want(m.fates[4 + i])), "the rows of a long dose series: " + JSON.stringify([m.fine, m.verdict, m.fates, m.says]));
      // points: on the glass, floating, in the glass, and one too weak
      m = await read(HEAD + "PulsedMode\nExposureTime 1\nLaserPower 50\n0 0 0.2\n2 0 0.2\n4 0 3\n2 2 -4\nWrite\nLaserPower 5\n0 2 0.2\nWrite\n"); handed(m, "five points");
      assert(m.dots === "11000" && m.says.join("|") === "stays|stays|hardens, but washes away|in the glass: nothing hardens|below the threshold: stays liquid" && m.states === "ok,ok,washed,glass,under" && m.size[3] === "–", "the rows of the points: " + JSON.stringify([m.dots, m.says, m.states, m.size]));
      await ctx.close();
      assert(!errs.length, errs.join("\n"));
    });

    await check("one page, one answer: without a verdict the numbers, the table and the two cuts say what hardens and that the rest is not judged, and no card says that a line stays or washes away", async () => {
      const { ctx, page, errs } = await open(browser, { hash: "#lesson=free" });
      const m = await page.evaluate(async () => {
        const P = window.PrintLabPage, S = window.PrintSim, real = S.inspect;
        // (a report that reaches no verdict, whatever the job: lines that harden are open, the volume is counted line by line)
        S.inspect = function (job, dev) {
          const r = real.call(S, job, dev);
          if (!dev) return r;
          const facts = Object.assign({}, r[0].facts, { verdict: "unknown", basis: "none", resolved: false, estimate: true, keptVolume: null, lineVolume: 1234.5, washedVolume: null, washedParts: null, partsCounted: false });
          Object.defineProperty(facts, "fates", { value: Uint8Array.from([2, 0, 2]) }); Object.defineProperty(facts, "dotFates", { value: new Uint8Array(job.dots.length) });
          return [{ level: "note", code: "verdict", title: "Too coarse for a verdict", text: "A test.", facts: facts }];
        };
        try { await P.openFree("InvertZAxis 1\nFindInterfaceAt 0\nScanSpeed 10000\nLaserPower 50\n0 0 0.2\n6 0 0.2\nWrite\nLaserPower 25\n0 1 0.2\n6 1 0.2\nWrite\n0 2 0.2\n6 2 0.2\nWrite\n"); } finally { S.inspect = real; }
        const all = (q) => [...document.querySelectorAll(q)].map((e) => e.textContent.replace(/\s+/g, " ").trim()), c = document.getElementById("sec-level"), d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data, n = { amber: 0, grey: 0, open: 0 };
        for (let i = 0; i < d.length; i += 4) { const k = d[i] + "," + d[i + 1] + "," + d[i + 2]; if (k === "236,172,74") n.amber++; else if (k === "110,118,150") n.grey++; else if (k === "132,190,204") n.open++; }
        return { kept: P.outcome.keptVolume, verdict: P.outcome.verdict, numbers: all("#numbers > div").filter((t) => /olymer|Washed/.test(t)), rows: all("#lines tbody tr td:last-child"), note: all("#lines-note")[0], key: all("#sections-key")[0] || "", label: c.getAttribute("aria-label"), n: n, shown: String(P.sections.shown) };
      });
      await ctx.close();
      assert(m.kept === null && m.verdict === "unknown" && m.numbers.join("|") === "Polymer that hardensabout 1 200 µm³|Polymer that staysnot judged: see the print report", "the numbers of a job without a verdict: " + JSON.stringify([m.kept, m.numbers]));
      assert(m.rows[0] === "hardens; not known whether it is attached (see the print report)" && m.rows[1] === "below the threshold: stays liquid" && m.rows[2] === "below the threshold on its own; not known whether it hardens together with its neighbours (see the print report)" && /the print report does not judge which of them stay/.test(m.note), "the table of a job without a verdict: " + JSON.stringify([m.rows, m.note]));
      assert(m.n.open > 100 && !m.n.amber && !m.n.grey && m.shown === "3" && /^Pale blue: what hardens; whether it stays is not known \(see the print report\)\. Dark: what does not harden\.$/.test(m.key) && /Pale blue: what hardens/.test(m.label), "the cuts of a job without a verdict: " + JSON.stringify([m.n, m.shown, m.key, m.label]));
      assert(!/wash(es|ed)? away|that stays\./.test(m.rows.join(" ") + m.key + m.label), "a card says what the report does not know: " + JSON.stringify(m));
      assert(!errs.length, errs.join("\n"));
    });

    await check("one page, one answer: the two cuts give polymer the colour of the verdict (all of a print that stands, the lines that stay of one that stands in part, none where nothing stays), and their key names what they show; the numbers print the volume of the report", async () => {
      const { ctx, page, errs } = await open(browser, { hash: "#lesson=free" });
      const HEAD = "InvertZAxis 1\nFindInterfaceAt 0\nScanSpeed 10000\n";
      const plate = (p, w, n, h, l, z) => HEAD + "LaserPower " + p + "\nvar $n = 0\nvar $z = 0\nvar $y = 0\nfor $n = 0 to " + (n - 1) + "\n  set $z = " + (z || 0.1) + " + $n * " + l + "\n  for $y = 0 to " + w + " step " + h + "\n    0 $y $z\n    " + w + " $y $z\n    Write\n  end\nend\n";
      const read = async (script) => { await runIn(page, null, script); return page.evaluate(() => { const P = window.PrintLabPage, all = (q) => [...document.querySelectorAll(q)].map((e) => e.textContent.replace(/\s+/g, " ").trim());
        const count = (id) => { const c = document.getElementById(id), d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data, n = [0, 0, 0]; for (let i = 0; i < d.length; i += 4) { const k = d[i] + "," + d[i + 1] + "," + d[i + 2]; if (k === "236,172,74") n[0]++; else if (k === "110,118,150") n[1]++; else if (k === "132,190,204") n[2]++; } return n; };
        const level = count("sec-level"), upright = count("sec-upright"), z = document.getElementById("sec-z"); z.value = 990; z.dispatchEvent(new Event("input"));
        return { fine: P.study.fine, verdict: P.outcome.verdict, washed: P.study.dev.stats.washedVolume, level: level, upright: upright, key: (P.sections.shown || [1]).length ? all("#sections-key")[0] || "" : "", above: count("sec-level"), numbers: all("#numbers > div"), report: all("#report > li").join(" "), field: P.study.field.box[1][2] }; }); };
      const first = (m) => { const q = m.numbers.filter((t) => /^Polymer that stays/.test(t))[0] || "", v = /([\d ]*\d(?:\.\d+)?) µm³/.exec(q); return { q: q, v: v ? v[1].replace(/ /g, "") : "" }; };
      const told = (m, what) => { const f = first(m); assert(f.v && new RegExp("(^|[^\\d.])" + f.v.replace(".", "\\.") + " µm³").test(m.report), what + ": the numbers print another volume than the report: " + f.q + " | " + (m.report.match(/[\d.]+ µm³/g) || []).join(", ")); return f.v; };
      // a plate of 20 µm with a square hole that stands, on a field too coarse for its lines (whose own development calls a
      // large part of them loose: half of the level cut was grey)
      let m = await read(HEAD + "LaserPower 45\nvar $n = 0\nvar $z = 0\nvar $y = 0\nfor $n = 0 to 11\n  set $z = $n * 0.5\n  for $y = -10 to 10 step 0.25\n    if abs($y) < 4\n      -10 $y $z\n      -4 $y $z\n      Write\n      4 $y $z\n      10 $y $z\n      Write\n    else\n      -10 $y $z\n      10 $y $z\n      Write\n    end\n  end\nend\n");
      assert(m.fine === false && m.washed > 1 && m.verdict === "stands" && m.level[0] > 500 && m.upright[0] > 200 && m.level[1] + m.level[2] + m.upright[1] + m.upright[2] === 0, "the cuts of a plate with a hole that stands: " + JSON.stringify([m.fine, m.verdict, m.washed, m.level, m.upright]));
      assert(/^Amber: polymer that stays\. Dark: empty after development\.$/.test(m.key), "the key under the cuts of a plate that stands: " + m.key);
      const a = told(m, "a plate with a hole");
      // layers too far apart to hold each other: the first one stays, the others wash away
      m = await read(plate(50, 20, 5, 0.5, 1.2, 0.2));
      assert(m.verdict === "part" && m.level[0] + m.level[1] > 0 && m.upright[0] > 50 && m.upright[1] > 3 * m.upright[0] && m.upright[2] === 0 && /^Amber: polymer that stays\. Grey: polymer that washes away\. Dark:/.test(m.key), "the cuts of layers of which the first stays: " + JSON.stringify([m.verdict, m.level, m.upright, m.key]));
      const b = told(m, "layers of which the first stays");
      // the same job a little higher: nothing stays, and nothing has the colour of polymer that stays
      m = await read(plate(50, 20, 5, 0.5, 1.2, 1.5));
      assert(m.verdict === "nothing" && m.level[0] + m.upright[0] + m.level[2] + m.upright[2] === 0 && m.upright[1] > 200 && /^Grey: polymer that washes away\. Dark: empty after development\.$/.test(m.key), "the cuts of a job of which nothing stays: " + JSON.stringify([m.verdict, m.level, m.upright, m.key]));
      assert(m.numbers.some((t) => /^Polymer that staysnone/.test(t)), "the numbers of a job of which nothing stays: " + JSON.stringify(m.numbers));
      // four posts and a roof of lines too weak to harden: nothing washes away, and the cuts do not say so of the tips of the posts, which lie nearer to the weak lines
      m = await read(HEAD + "LaserPower 50\n" + [[-6, -3], [6, -3], [-6, 3], [6, 3]].map((q) => q.join(" ") + " 0\n" + q.join(" ") + " 4\nWrite\n").join("") + "LaserPower 32\nvar $y = 0\nfor $y = -3 to 3 step 0.15\n  -6 $y 4\n  6 $y 4\n  Write\nend\n");
      assert(m.verdict === "part" && m.upright[0] > 50 && m.level[1] + m.upright[1] === 0 && !/washes away/.test(m.key) && !/of it stay on the glass, and .* wash away/.test(m.report), "the cuts of a roof that does not harden: " + JSON.stringify([m.verdict, m.level, m.upright, m.key, m.report.slice(0, 300)]));
      // two short lines on a field that follows them: the figure of the report, with its two decimals
      m = await read(HEAD + "LaserPower 45\n0 0 0.2\n3 0 0.2\nWrite\n0 1 0.2\n3 1 0.2\nWrite\n");
      const c = told(m, "two short lines");
      assert(m.fine && /^0\.\d\d$/.test(c), "the volume of two short lines: " + c);
      await ctx.close();
      assert(!errs.length, errs.join("\n"));
      return "volumes " + [a, b, c].join(", ") + " µm³";
    });

    await check("one page, one answer: where the report says that nothing stays, the line under the list of a lesson says so too, and never that the lesson is nearly done", async () => {
      const { ctx, page, errs } = await open(browser, { hash: "#lesson=free" });
      const read = async (script) => { await runIn(page, "support", script); return page.evaluate(() => ({ line: document.getElementById("lesson-verdict").textContent, report: document.querySelector("#report > li").textContent.replace(/\s+/g, " ").trim(), open: [...document.querySelectorAll("#lesson-steps > li")].filter((e) => e.dataset.ok === "0" && !e.dataset.pending).length, wait: document.querySelectorAll("#lesson-steps > li[data-pending]").length, all: document.querySelectorAll("#lesson-steps > li").length })); };
      const own = await page.evaluate(() => { const l = window.LabLessons.lessons.filter((q) => q.id === "support")[0]; return [l.starter, l.solution]; });
      const a = await read(own[0]), b = await read(own[1].replace("InvertZAxis 1", "InvertZAxis 1\nZOffset 3")), c = await read(own[1]);
      for (const m of [a, b]) assert(/^Nothing stays/.test(m.report) && m.open > 0 && m.line === "Not yet: the print report says “Nothing stays”. " + m.open + " of " + m.all + " still open" + (m.wait ? ", " + m.wait + " of " + m.all + " not judged yet" : "") + ".", JSON.stringify(m));
      assert(!/^Nothing/.test(c.report) && !/Not yet|Nearly/.test(c.line), JSON.stringify(c));
      await ctx.close();
      assert(!errs.length, errs.join("\n"));
      return a.line;
    });

    await check("a run that a job with an error overtakes does not leave its picture waiting: the last job that ran comes back, with its picture, its report and its numbers", async () => {
      const { ctx, page, errs } = await open(browser, { hash: "#lesson=free" });
      await runIn(page, null, TWO);
      const B = "InvertZAxis 1\nGalvoScanMode\nContinuousMode\nFindInterfaceAt 0\nLaserPower 45\nScanSpeed 10000\nvar $y = 0\nvar $z = 0\nfor $z = 0 to 6 step 0.3\n  for $y = -10 to 10 step 0.2\n    -10 $y $z\n    10 $y $z\n    Write\n  end\nend\n";
      // the large job starts and is not waited for; a moment later the text has an error in its first line
      const mid = await page.evaluate(([b]) => new Promise((done) => { const P = window.PrintLabPage; P.setScript(b); P.run({ play: false });
        setTimeout(() => { const before = { shownIsStudy: P.shown === P.study, pending: !!(P.outcome && P.outcome.pending) }; P.setScript("LaserPower $nope\n" + b); Promise.resolve(P.run({ play: false })).then(() => setTimeout(() => done(before), 1500)); }, 150); }), [B]);
      const m = await cardsNow(page), x = await page.evaluate(() => { const P = window.PrintLabPage, o = P.outcome; return { shown: P.shown ? P.shown.job.segments.length : 0, picture: P.player && P.player.job ? P.player.job.segments.length : 0, pending: !!(o && o.pending), kept: o ? o.keptVolume : null }; });
      assert(mid.shownIsStudy === false, "the large job had run to its end before the error came: this test needs a larger job (" + JSON.stringify(mid) + ")");
      assert(x.shown === 2 && x.picture === 2 && !x.pending && x.kept > 0, "the picture is not that of the last job that ran, or it still waits: " + JSON.stringify(x));
      assert(m.stale === 4 && /^The print stands\./.test(m.report[0]) && !m.report.some((t) => /Not developed yet|Working out/.test(t)) && m.numbers.some((t) => /^Written2 lines$/.test(t)) && m.numbers.some((t) => /^Polymer that stays/.test(t)) && m.rows === 2 &&
        /^the last job that ran · /.test(m.status) && !/working out/.test(m.status) && /^The job has an error in line 1/.test(m.card), "the cards are not those of the last job that ran: " + JSON.stringify([m.stale, m.report.slice(0, 2), m.numbers.slice(0, 5), m.rows, m.status, m.card]).slice(0, 900));
      await ctx.close();
      assert(!errs.length, errs.join("\n"));
    });

    await check("free play: a loop that writes the same line again and again does not hang the page: its first line segments are shown, and the run line, the report and the numbers say so, with the count of the whole job", async () => {
      const { ctx, page, errs } = await open(browser, { hash: "#lesson=free" });
      const t0 = Date.now();
      await runIn(page, null, RUNAWAY);
      const took = Date.now() - t0, m = await cardsNow(page);
      const cut = await page.evaluate(() => { const s = window.PrintLabPage.study; return s.cut ? { shown: s.cut.shown, of: s.cut.of, segments: s.job.segments.length, caption: (document.querySelector("#stage .pl-caption") || document.getElementById("stage")).textContent } : null; });
      await ctx.close();
      assert(cut && cut.of > 150000 && cut.shown < 1000 && cut.segments === cut.shown, "the job was not cut: " + JSON.stringify(cut).slice(0, 200));
      assert(took < 30000, "the page took " + took + " ms");
      // (the loop has 300 000 passes: the interpreter keeps the first 200 000 events and counts the rest, so the whole job is known)
      const first = "the first \\d+ line segments of a job that writes 300.?000 lines";
      assert(new RegExp("^shown: " + first + " · ").test(m.run) && new RegExp("^Shown: " + first + "\\.").test(m.report[0]) && /line 9/.test(m.report[0]) && (m.report[0].match(/stops|stopped/g) || []).length === 1 && !/exposures/.test(m.run + m.report[0]),
        "run line or report do not say that the job is cut: " + m.run + " | " + m.report[0]);
      assert(new RegExp("The picture shows " + first + "\\.").test(cut.caption) && m.drawn && m.stopped === 9, "the picture does not say that it shows the first line segments only");
      assert(m.numbers.some((t) => new RegExp("^Shown: written" + first + "$").test(t)) && !m.numbers.some((t) => /^(Whole job\d|Laser on for|Path length)/.test(t)), "the numbers do not say that they are those of the first line segments: " + m.numbers.join(" | ").slice(0, 300));
      assert(!errs.length, errs.join("\n"));
      return "the first " + cut.shown + " line segments (of " + cut.of + " that the interpreter kept) after " + took + " ms";
    });

    // messages, lesson controls, layout and words: the second step of the page's repair. Every job is written here.
    const HEADER = "InvertZAxis 1\nGalvoScanMode\nContinuousMode\nPowerScaling 1.0\nUpdateRate 1000\nPointDistance 100\nSettlingTime 1\nGalvoSettlingTime 1\nAccelerationTime 0.02\nDecelerationTime 0.04\nPiezoGotoX 150\nPiezoGotoY 150\nFindInterfaceAt 0\nLaserPower 50\nScanSpeed 10000\n";
    // the list of messages under the editor, as it stands on the page, and the problems of the run it shows
    const listNow = (page) => page.evaluate(() => {
      const ul = document.getElementById("problems"), one = (li) => (li.classList.contains("lab-fold") ? "fold" : li.dataset.more ? "more" : li.dataset.level + ":" + li.dataset.code);
      const fold = ul.querySelector(":scope > li.lab-fold"), b = fold && fold.querySelector("button");
      return { items: [...ul.children].map(one), run: document.getElementById("run-state").textContent, height: Math.round(ul.getBoundingClientRect().height),
        fold: fold ? { n: +fold.dataset.count, open: b.getAttribute("aria-expanded"), inner: fold.querySelectorAll(".lab-fold-in li").length, hidden: fold.querySelector(".lab-fold-in").hidden, text: b.textContent.replace(/\s+/g, " ") } : null,
        all: window.PrintLabPage.study.result.problems.map((p) => p.level + ":" + p.code + (p.routine ? ":routine" : "")), marks: [...document.getElementById("ed-gutter").children].filter((d) => d.dataset.level).map((d) => d.textContent + (d.dataset.routine ? "r" : "")).join(" ") };
    });
    // what the lesson panel shows
    const lessonNow = (page) => page.evaluate(() => {
      const P = window.PrintLabPage, id = (x) => document.getElementById(x), shown = (x) => !id(x).hidden;
      return { verdict: id("lesson-verdict").textContent, after: shown("lesson-after") ? id("lesson-after").textContent : "", next: shown("lesson-next"), back: shown("lesson-back"),
        hints: document.querySelectorAll("#lesson-hints li").length, open: document.querySelectorAll("#lesson-hints details[open]").length, hintButton: id("lesson-hint").textContent,
        forget: shown("forget-box") && shown("forget"), said: id("forget-said").textContent, marks: document.querySelectorAll("#steps button.done").length,
        steps: [...document.querySelectorAll("#lesson-steps li")].map((li) => (li.dataset.ok === "1" ? "x" : li.dataset.pending ? "." : "o")).join(""),
        grade: P.grade ? P.grade.steps.map((q) => (q.ok ? "x" : q.pending ? "." : "o")).join("") : "", waitText: [...document.querySelectorAll("#lesson-steps li[data-pending] .lab-pending")].map((e) => e.textContent).join("|"),
        script: P.getScript(), done: Object.keys(P.state.done).sort().join(",") };
    });

    await check("messages under the editor: the routine notes of an ordinary header are one line that opens on demand; messages about geometry come first, and no warning hides behind 'more'", async () => {
      const { ctx, page, errs } = await open(browser, { hash: "#lesson=free" });
      await runIn(page, null, HEADER + "-3 0 0.2\n3 0 0.2\nWrite\n-3 1 0.2\n3 1 0.2\nWrite\n");
      let m = await listNow(page);
      const routine = m.all.filter((p) => /:routine$/.test(p)).length;
      assert(routine >= 7 && m.all.length === routine, "the header job is expected to give routine notes only: " + m.all.join(" "));
      assert(m.items.length === 1 && m.items[0] === "fold" && m.fold.n === routine && m.fold.open === "false" && m.fold.hidden && m.fold.inner === 0, "the routine notes are not one closed line: " + JSON.stringify(m).slice(0, 400));
      assert(new RegExp("^▸?\\s*" + routine + " routine notes ").test(m.fold.text) && /6 settings have no effect in the simulation \(UpdateRate, PointDistance, SettlingTime, GalvoSettlingTime, …\)/.test(m.fold.text) && /Show them$/.test(m.fold.text), "the line does not say what it holds: " + m.fold.text);
      assert(m.height < 150, "the closed list is " + m.height + " px high");
      assert(new RegExp("script: 0 warnings, " + routine + " notes").test(m.run), "the line above the editor does not count the notes: " + m.run);
      assert(/^5r 6r 7r 8r 9r 10r 11r/.test(m.marks), "the lines of the routine notes are not marked, or not faintly: " + m.marks);
      await page.click("#problems li.lab-fold > button"); m = await listNow(page);
      assert(m.fold.open === "true" && !m.fold.hidden && m.fold.inner === routine && /Hide them$/.test(m.fold.text), "the line does not open: " + JSON.stringify(m.fold));
      const line = await page.evaluate(() => { document.querySelector("#problems .lab-fold-in li button").click(); const t = document.getElementById("ed-text"); return t.value.slice(0, t.selectionStart).split("\n").length; });
      assert(line === 5, "a routine note does not lead to its line (" + line + ")");
      await page.evaluate(() => window.PrintLabPage.run({ play: false })); m = await listNow(page);
      assert(m.fold.open === "true" && m.fold.inner === routine, "the opened line closes at the next run of the same job");
      await ctx.close();
      // six warnings, a routine note, and two notes about geometry (the axes are turned; z leaves the range of the piezo): geometry first, every warning shown
      const job = "InvertZAxis 1\nFindInterfaceAt 0\nLaserPower 50\nScanSpeed 10000\nFooOne 1\nFooTwo 2\nFooThree 3\nFooFour 4\nFooFive 5\nFooSix 6\nUpdateRate 1000\n-3 0 -0.2\n3 0 -0.2\nWrite\n";
      const b = await open(browser, { hash: "#script=" + b64(job) + "&objective=63x&resist=ip-dip" }), mb = await listNow(b.page);
      await b.ctx.close();
      const warnings = mb.all.filter((p) => /^warning:/.test(p)).length;
      assert(warnings === 6 && mb.all.includes("note:axis-turned"), "the job is expected to give six warnings and the note on the turned axis: " + mb.all.join(" "));
      assert(mb.items[0] === "note:axis-turned" && mb.items.indexOf("note:axis-turned") < mb.items.indexOf("warning:unknown-command-skipped"), "the note on the direction of z does not come first: " + mb.items.join(" "));
      assert(mb.items.filter((p) => /^warning:/.test(p)).length === 6 && !mb.items.includes("more"), "a warning is hidden: " + mb.items.join(" "));
      assert(mb.items[mb.items.length - 1] === "fold" && mb.fold.open === "false", "the routine notes do not come last, folded: " + mb.items.join(" "));
      assert(!errs.length && !b.errs.length, errs.concat(b.errs).join("\n"));
      return routine + " routine notes in one line, " + m.height + " px when open";
    });

    await check("the report begins with the verdict, rated in a word; routine findings are one line; 'About this simulation' is short and links to the section of the page", async () => {
      const { ctx, page, errs } = await open(browser, { hash: "#lesson=free" });
      const read = () => page.evaluate(() => {
        const ul = document.getElementById("report"), top = [...ul.children], v = top[0], last = top[top.length - 1], a = last.querySelector("a"), fold = ul.querySelector(":scope > li.lab-fold");
        return { first: v.className + " " + v.dataset.code + " " + v.dataset.level, rated: (v.querySelector(".lab-rated") || {}).textContent || "", title: v.querySelector("b").textContent, size: parseFloat(getComputedStyle(v.querySelector("b")).fontSize),
          other: parseFloat(getComputedStyle(top[1].querySelector("b")).fontSize), last: last.dataset.code, words: last.textContent.split(/\s+/).length, href: a ? a.getAttribute("href") : "", link: a ? a.textContent : "",
          target: !!document.querySelector("#about #about-h"), codes: top.map((li) => (li.classList.contains("lab-fold") ? "fold" : li.dataset.code)).join(" "),
          fold: fold ? { n: +fold.dataset.count, text: fold.querySelector("button").textContent, inner: fold.querySelectorAll(".lab-fold-in li").length } : null };
      });
      await runIn(page, null, TWO); let m = await read();
      assert(m.first === "lab-result verdict good" && m.rated === "good" && /^The print stands\.$/.test(m.title) && m.size > m.other, "the verdict is not first, or not rated in a word: " + JSON.stringify(m).slice(0, 300));
      assert(m.last === "about" && m.href === "#about" && /What this is, and what it leaves out/.test(m.link) && m.target && m.words < 60, "'About this simulation' is long or has no link to the section: " + JSON.stringify(m).slice(0, 300));
      // a line that floats: the verdict is an error and says so in a word; a stretch at power 0 is routine and folds
      await runIn(page, null, "InvertZAxis 1\nGalvoScanMode\nContinuousMode\nFindInterfaceAt 0\nLaserPower 50\nScanSpeed 10000\n-3 0 3\n3 0 3\nWrite\n"); m = await read();
      assert(/^lab-result verdict error$/.test(m.first) && m.rated === "error", "a print that is lost is not rated as an error: " + m.first + " " + m.rated);
      await runIn(page, null, "InvertZAxis 1\nGalvoScanMode\nContinuousMode\nFindInterfaceAt 0\nLaserPower 50\nScanSpeed 10000\n-3 0 0.2\n3 0 0.2\nWrite\nLaserPower 0\n-3 1 0.2\n3 1 0.2\nWrite\n"); m = await read();
      assert(m.fold && m.fold.n === 1 && /1 routine note/.test(m.fold.text) && /Laser off/.test(m.fold.text) && m.fold.inner === 0 && / fold about$/.test(m.codes), "the routine finding is not folded: " + JSON.stringify(m).slice(0, 300));
      await page.click("#report li.lab-fold > button"); m = await read();
      assert(m.fold.inner === 1, "the folded finding does not open");
      await ctx.close();
      assert(!errs.length, errs.join("\n"));
    });

    await check("a lesson: items that cannot be judged yet say so; once it is passed its next step and the Next button stay, and the verdict speaks of the present run only", async () => {
      const { ctx, page, errs } = await open(browser, { hash: "#lesson=line" });
      const l = L.lessons[0];
      let m = await lessonNow(page);
      assert(/\./.test(m.grade) && m.steps === m.grade && m.waitText.split("|").every((t) => t === "not judged yet") && m.waitText.length > 0, "the starter of lesson 1 shows no item as not judged yet: " + JSON.stringify(m).slice(0, 300));
      assert(!/Passed/.test(m.verdict) && !m.after && !m.next, "the starter: " + m.verdict);
      const ticks = await page.evaluate(() => [...document.querySelectorAll("#lesson-steps li")].map((li) => li.className).join(","));
      assert(!/ok/.test(ticks) && /wait/.test(ticks), "an item that is not judged is ticked: " + ticks);
      // every lesson: what the page shows is what the check says, item by item
      for (const q of [L.lessons[5], L.lessons[11]]) {
        await runIn(page, q.id, q.starter); m = await lessonNow(page);
        assert(m.steps === m.grade && /o/.test(m.steps), q.id + ": the list (" + m.steps + ") is not that of the check (" + m.grade + ")");
        if (/\./.test(m.steps)) assert(/not judged yet\.$/.test(m.verdict), q.id + ": the verdict does not count the items that are not judged: " + m.verdict);
      }
      await runIn(page, l.id, l.solution + "% my own\n"); m = await lessonNow(page);
      assert(m.verdict === "Passed." && m.steps === "xxx" && m.next, "an own solution: " + JSON.stringify(m).slice(0, 300));
      assert(m.after.includes(l.next) && /Try this next/.test(m.after), "the next step has no place of its own: " + m.after);
      // doing what the next step says breaks the pass: the text and the button stay
      await runIn(page, l.id, l.starter); m = await lessonNow(page);
      assert(!/Passed/.test(m.verdict) && !m.verdict.includes(l.next.slice(0, 30)), "the verdict does not speak of this run: " + m.verdict);
      assert(m.after.includes(l.next) && /You have passed this lesson/.test(m.after) && m.next && m.done === "line", "the next step or the button left with the pass: " + JSON.stringify(m).slice(0, 300));
      // and after a reload
      const p2 = await ctx.newPage();
      await p2.goto(PAGE + "#lesson=line"); await p2.waitForFunction(() => window.PrintLabPage, null, { timeout: 30000 }); await p2.evaluate(() => window.PrintLabPage.ready);
      m = await lessonNow(p2);
      assert(m.after.includes(l.next) && m.next && !/Passed/.test(m.verdict), "after a reload: " + JSON.stringify(m).slice(0, 300));
      await ctx.close();
      assert(!errs.length, errs.join("\n"));
    });

    await check("a lesson: 'Start this lesson again' and 'Show a solution' keep the learner's job for 'Back to my job', the hints fold back, and 'Forget my progress' clears the marks", async () => {
      const { ctx, page, errs } = await open(browser, { hash: "#lesson=line" });
      const l = L.lessons[0], mine = l.solution + "% my own\n";
      let m = await lessonNow(page);
      assert(!m.forget && !m.back, "a first visit offers to forget, or a way back: " + JSON.stringify(m).slice(0, 200));
      await runIn(page, l.id, mine);
      await page.click("#lesson-hint"); await page.click("#lesson-hint"); m = await lessonNow(page);
      assert(m.hints === 2 && m.open === 1 && !m.back && m.forget && m.marks === 1, "before: " + JSON.stringify(m).slice(0, 300));
      const tick = await page.evaluate(() => { const s = getComputedStyle(document.querySelector("#steps button.done"), "::after"); return s.backgroundColor + " " + s.borderBottomWidth; });
      assert(/rgba\(0, 0, 0, 0\) 2px/.test(tick), "the mark of a passed lesson is not a tick: " + tick);
      await page.click("#lesson-reset"); await isDone(page, () => window.PrintLabPage.study.done); m = await lessonNow(page);
      assert(m.script === l.starter && m.back && m.hints === 0 && m.hintButton === "Give me a hint", "Start this lesson again: " + JSON.stringify(m).slice(0, 300));
      await page.click("#lesson-solution"); await isDone(page, () => window.PrintLabPage.study.done); m = await lessonNow(page);
      assert(m.script === l.solution && m.back, "Show a solution: " + JSON.stringify(m).slice(0, 300));
      const kept = await page.evaluate(() => JSON.parse(localStorage.getItem("dlw-print-lab")).own.line);
      assert(kept === mine, "the learner's job is not in the browser's store");
      await page.click("#lesson-back"); await isDone(page, () => window.PrintLabPage.study.done); m = await lessonNow(page);
      assert(m.script === mine && !m.back && m.verdict === "Passed.", "Back to my job: " + JSON.stringify(m).slice(0, 300));
      // the starter and the solution themselves are nobody's own job
      await page.click("#lesson-reset"); await isDone(page, () => window.PrintLabPage.study.done);
      await page.click("#lesson-solution"); await isDone(page, () => window.PrintLabPage.study.done);
      await page.click("#lesson-back"); await isDone(page, () => window.PrintLabPage.study.done); m = await lessonNow(page);
      assert(m.script === mine, "the way back was overwritten by the starter or the solution");
      // forget: asks first
      await page.click("#forget");
      assert(await page.isVisible("#forget-yes") && await page.isVisible("#forget-no"), "Forget my progress does not ask");
      await page.click("#forget-no"); m = await lessonNow(page);
      assert(m.marks === 1 && m.done === "line" && !(await page.isVisible("#forget-yes")), "'No, keep them' forgot something");
      await page.click("#forget"); await page.click("#forget-yes"); await isDone(page, () => window.PrintLabPage.study.done); m = await lessonNow(page);
      const store = await page.evaluate(() => { const v = JSON.parse(localStorage.getItem("dlw-print-lab")); return { done: Object.keys(v.done).length, own: Object.keys(v.own).length, free: !!v.free, v: v.v }; });
      assert(m.marks === 0 && m.done === "" && m.script === l.starter && !m.after && !m.next && !m.back && !m.forget && /^Forgotten/.test(m.said), "after forgetting: " + JSON.stringify(m).slice(0, 400));
      assert(store.done === 0 && store.own === 0 && store.free && store.v === 4, "the store after forgetting: " + JSON.stringify(store));
      await ctx.close();
      assert(!errs.length, errs.join("\n"));
    });

    await check("the editor shows 56 columns and more at 1280 px; marks, numbers and the line being written sit on their lines, also in a job of 1200 lines; hints stand under the editor and fold", async () => {
      const { ctx, page, errs } = await open(browser, { width: 1280, height: 900, hash: "#lesson=line" });
      // the columns: the width of the text area over the width of a character of its own font
      const cols = () => page.evaluate(() => {
        const t = document.getElementById("ed-text"), paint = document.getElementById("ed-paint"), cs = getComputedStyle(t), ps = getComputedStyle(paint), s = document.createElement("span");
        s.textContent = "0".repeat(100); s.style.cssText = "position:absolute;visibility:hidden;white-space:pre"; paint.appendChild(s);
        const cw = s.getBoundingClientRect().width / 100; s.remove();
        const same = ["fontFamily", "fontSize", "lineHeight", "letterSpacing", "paddingLeft", "paddingTop", "tabSize", "whiteSpace"].filter((k) => cs[k] !== ps[k]);
        return { cols: Math.floor((t.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight)) / cw), cw, same: same.join(","), gutter: document.getElementById("ed-gutter").getBoundingClientRect().width,
          stage: document.getElementById("stage").getBoundingClientRect().width, wrap: t.getAttribute("wrap"), over: document.documentElement.scrollWidth - document.documentElement.clientWidth };
      });
      let c = await cols();
      assert(c.cols >= 56, "the editor shows " + c.cols + " columns at 1280 px");
      assert(c.same === "" && c.wrap === "off", "the typed text and its painted copy differ in " + c.same + " (the caret would not sit on the letters)");
      assert(c.stage >= 560 && c.over <= 0, "the picture beside the editor is " + c.stage + " px wide");
      // a line of 56 characters fits without scrolling sideways; the caret keeps its place while typing at its end
      const long = "% " + "abcdefghi ".repeat(5) + "1234";
      await runIn(page, "line", L.lessons[0].starter + long + "\n");
      const fit = await page.evaluate((n) => { const t = document.getElementById("ed-text"); t.focus(); const at = t.value.length - 1; t.setSelectionRange(at, at); return { len: n, over: t.scrollWidth - t.clientWidth, at: t.selectionStart === at }; }, long.length);
      assert(fit.len === 56 && fit.over <= 0 && fit.at, "a line of 56 characters scrolls sideways: " + JSON.stringify(fit));
      // marks: an error on line 4, a warning further down; each mark, its number and its painted line have the same top
      const geo = () => page.evaluate(() => {
        const g = document.getElementById("ed-gutter"), lines = document.querySelectorAll("#ed-paint .l"), out = [];
        [...g.children].forEach((d, i) => { if (d.dataset.level || d.classList.contains("now")) out.push({ n: i + 1, level: d.dataset.level || "", now: d.classList.contains("now"), d: Math.abs(d.getBoundingClientRect().top - lines[i].getBoundingClientRect().top) }); });
        const now = document.getElementById("ed-now"), k = out.filter((o) => o.now)[0];
        return { marks: out, nowLine: k ? k.n : 0, nowOff: k && !now.hidden ? Math.abs(now.getBoundingClientRect().top - lines[k.n - 1].getBoundingClientRect().top) : -1, digits: g.dataset.digits, width: g.getBoundingClientRect().width };
      });
      await runIn(page, "line", "LaserPower 50\nScanSpeed 10000\n0 0 0.2\nWrte\n3 0 0.2\nWrite\n");
      let g = await geo();
      assert(g.marks.some((o) => o.n === 4 && o.level === "error") && g.marks.every((o) => o.d < 1.5), "a mark is not on its line: " + JSON.stringify(g.marks));
      // the line that is being written
      await runIn(page, "line", L.lessons[0].solution);
      g = await page.evaluate(async () => { await window.PrintLabPage.player.seek(0.5); await new Promise((r) => setTimeout(r, 400)); return null; }).then(geo);
      assert(g.nowLine > 4 && g.nowOff >= 0 && g.nowOff < 1.5, "the mark of the line being written is not on its line: " + JSON.stringify(g));
      // a job of 1200 lines: the gutter grows, so that the numbers do not run into the marks, and the columns stay
      await runIn(page, "line", L.lessons[0].solution + "% a remark\n".repeat(1200) + "Wrte\n");
      g = await geo(); c = await cols();
      const room = await page.evaluate(() => { const d = document.getElementById("ed-gutter").lastElementChild.previousElementSibling, r = document.createRange(); r.selectNodeContents(d); return r.getBoundingClientRect().left - d.getBoundingClientRect().left; });
      assert(g.digits === "4" && g.width > 50 && room >= 15 && c.cols >= 54, "the gutter of a long job: " + JSON.stringify({ digits: g.digits, width: g.width, room, cols: c.cols }));
      // hints: under the editor, the newest open, the others folded; with four of them the editor is still on the first screen
      await runIn(page, "wg-block", wg("wg-block").starter);
      for (let i = 0; i < 4; i++) await page.click("#lesson-hint");
      const h = await page.evaluate(() => {
        const ed = document.getElementById("editor"), ol = document.getElementById("lesson-hints"), e = ed.getBoundingClientRect(), all = [...ol.querySelectorAll("details")], last = all[all.length - 1].getBoundingClientRect();
        return { n: ol.children.length, open: all.map((d) => (d.open ? 1 : 0)).join(""), after: !!(ed.compareDocumentPosition(ol) & Node.DOCUMENT_POSITION_FOLLOWING), top: Math.round(e.top), bottom: Math.round(e.bottom), lastTop: Math.round(last.top), lastBottom: Math.round(last.bottom),
          h: window.innerHeight, folded: Math.round(all[0].getBoundingClientRect().height), text: all[3].querySelector("p").textContent.length, button: document.getElementById("lesson-hint").textContent };
      });
      assert(h.n === 4 && h.open === "0001" && h.after && h.button === "No more hints", "the hints: " + JSON.stringify(h));
      assert(h.top >= 60 && h.bottom <= h.h && h.lastTop >= h.bottom && h.lastBottom <= h.h + 1 && h.folded < 50 && h.text > 40, "with four hints the editor or the newest hint is off the first screen: " + JSON.stringify(h));
      await page.click("#lesson-hints li:first-child summary");
      assert(await page.evaluate(() => document.querySelector("#lesson-hints details").open), "a folded hint does not open again");
      await ctx.close();
      assert(!errs.length, errs.join("\n"));
      return c.cols + " columns with a gutter of four digits, " + Math.round(c.stage) + " px of picture";
    });

    await check("on a phone the picture stands right under the editor and its messages, before the files, the help and the command list; on a wide screen it stands beside the editor", async () => {
      const { ctx, page, errs } = await open(browser, { width: 390, height: 844, hash: "#lesson=free" });
      await runIn(page, null, HEADER + "-3 0 0.2\n3 0 0.2\nWrite\n-3 1 0.2\n3 1 0.2\nWrite\n");
      const where = () => page.evaluate(() => {
        const top = (id) => { const e = document.getElementById(id); return e.hidden ? null : Math.round(e.getBoundingClientRect().top + window.scrollY); }, r = (id) => document.getElementById(id).getBoundingClientRect();
        const order = ["editor", "problems", "stage", "files", "help", "commands", "machine", "report"].filter((id) => top(id) !== null).sort((a, b) => top(a) - top(b));
        const dom = ["editor", "problems", "stage", "files", "help", "commands", "machine"].every((id, i, all) => !i || !!(document.getElementById(all[i - 1]).compareDocumentPosition(document.getElementById(id)) & Node.DOCUMENT_POSITION_FOLLOWING));
        return { parent: document.getElementById("picture").parentNode.id, order: order.join(" "), dom, gap: Math.round(r("stage").top - r("editor").bottom), beside: r("stage").left > r("editor").right, canvas: document.querySelectorAll("#stage canvas").length,
          job: !!window.PrintLabPage.player.job, over: document.documentElement.scrollWidth - document.documentElement.clientWidth, view: r("stage").top + window.scrollY - (r("editor").top + window.scrollY) + Math.min(400, r("stage").height) };
      });
      let m = await where();
      assert(m.parent === "picture-near" && m.order === "editor problems stage files help commands machine report" && m.dom, "the order on a phone: " + JSON.stringify(m));
      assert(m.gap > 0 && m.gap < 260 && m.over <= 0 && m.job, "the picture is " + m.gap + " px below the editor");
      const canvas = await page.evaluateHandle(() => document.querySelector("#stage canvas"));
      await page.setViewportSize({ width: 1280, height: 900 }); await page.waitForTimeout(300); m = await where();
      assert(m.parent === "picture-far" && m.beside && m.job && m.over <= 0, "on a wide screen: " + JSON.stringify(m));
      assert(await page.evaluate((c) => c === document.querySelector("#stage canvas") && c.width > 0, canvas), "the picture was built anew when it moved");
      await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(300); m = await where();
      assert(m.parent === "picture-near" && m.order.indexOf("problems stage files") > 0, "back on a phone: " + JSON.stringify(m));
      await runIn(page, null, TWO);
      const kept = await page.evaluate(() => window.PrintLabPage.study.dev.stats.keptVolume > 0 && !!window.PrintLabPage.player.job && window.PrintLabPage.player.job === window.PrintLabPage.study.job);
      assert(kept, "after moving, the picture no longer follows the job");
      await ctx.close();
      assert(!errs.length, errs.join("\n"));
      return "the picture begins " + m.gap + " px under the editor";
    });

    await check("the machine state begins with what decides the height, names the z-drive in words and marks start values; the level cut opens inside the print", async () => {
      const { ctx, page, errs } = await open(browser, { hash: "#lesson=free" });
      const rows = () => page.evaluate(() => [...document.querySelectorAll("#settings tr[data-key]")].map((tr) => ({ key: tr.dataset.key, text: tr.cells[1].textContent, start: tr.dataset.start === "1", z: tr.classList.contains("z") })));
      await runIn(page, null, "InvertZAxis 1\nGalvoScanMode\nContinuousMode\nFindInterfaceAt 0.5\nLaserPower 50\nScanSpeed 10000\nPiezoGotoX 150\nvar $i = 0\nfor $i = 0 to 3\n  -3 0 0.5\n  3 0 0.5\n  Write\n  AddZDrivePosition 0.5\nend\n");
      let r = await rows(), by = Object.fromEntries(r.map((q) => [q.key, q]));
      assert(r.slice(0, 4).map((q) => q.key).join(" ") === "InvertZAxis InterfaceAt ZDrive ZOffset" && r.slice(0, 4).every((q) => q.z), "the rows about the height do not come first: " + r.map((q) => q.key).join(" "));
      assert(/^1dip-in writing/.test(by.InvertZAxis.text) && /^0\.5 µm/.test(by.InterfaceAt.text) && /^2 µm away from the glass/.test(by.ZDrive.text), "the z rows: " + JSON.stringify(r.slice(0, 4)));
      assert(by.ZOffset.start && /^start value0 µm$/.test(by.ZOffset.text) && !by.LaserPower.start && !by.InterfaceAt.start && !by.ZDrive.start && !by.PiezoX.start && by.PiezoY.start, "start values are not marked, or a value of the job is: " + JSON.stringify(r).slice(0, 600));
      assert(["GalvoXOffset", "GalvoYOffset", "PiezoX", "PiezoY", "PiezoZ", "StageX"].every((k) => by[k]) && /^150 µm/.test(by.PiezoX.text) && /nm/.test(by.LineDistance.text), "galvo offsets, piezo or units are missing: " + r.map((q) => q.key).join(" "));
      const whole = await page.evaluate(() => { const b = document.getElementById("settings").parentNode; return { over: b.scrollHeight - b.clientHeight, caption: document.querySelector("#settings caption").textContent }; });
      assert(whole.over <= 1 && /start value: the job did not set it/.test(whole.caption), "the table of the machine state scrolls in a box of its own, or does not say what a start value is: " + JSON.stringify(whole));
      // the level cut: inside what stays, with polymer in it
      const cutOf = () => page.evaluate(() => {
        const P = window.PrintLabPage, s = P.study, f = s.field, n = f.dims[0] * f.dims[1]; let top = -1;
        for (let k = f.dims[2] - 1; k >= 0 && top < 0; k--) for (let i = 0; i < n; i++) if (s.dev.kept[k * n + i] > 0) { top = f.box[0][2] + k * f.cell[2]; break; }
        const c = document.getElementById("sec-level"), d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data; let amber = 0;
        for (let i = 0; i < d.length; i += 4) if (d[i] > 200 && d[i + 1] > 140 && d[i + 1] < 200 && d[i + 2] < 110) amber++;
        const u = document.getElementById("sec-upright"), e = u.getContext("2d").getImageData(0, 0, u.width, u.height).data; let side = 0;
        for (let i = 0; i < e.length; i += 4) if (e[i] > 200 && e[i + 1] > 140 && e[i + 1] < 200 && e[i + 2] < 110) side++;
        return { z: P.sections.z, at: P.sections.at, top, amber: amber / (c.width * c.height), side: side / (u.width * u.height), text: document.getElementById("sec-z-value").textContent, note: document.getElementById("sections-field").textContent };
      });
      await isDone(page, () => window.PrintLabPage.study.done);
      let cut = await cutOf();
      assert(cut.top > 1.5 && cut.z > 0.2 * cut.top && cut.z < 0.8 * cut.top && cut.amber > 0.01, "the level cut of a wall: " + JSON.stringify(cut));
      await runIn(page, null, TWO); await isDone(page, () => window.PrintLabPage.study.done); cut = await cutOf();
      assert(cut.top > 0.2 && cut.top < 1 && cut.z > 0 && cut.z < cut.top && cut.amber > 0.005, "the level cut of two flat lines opens outside them: " + JSON.stringify(cut));
      assert(cut.side > 0.001 && (Math.abs(cut.at) < 0.15 || Math.abs(cut.at - 1) < 0.15), "the upright cut of two lines at y = 0 and y = 1 runs between them: " + JSON.stringify(cut));
      assert(/samples are \d+ nm apart sideways and \d+ nm in height\.$/.test(cut.note), "the note under the cuts does not name the spacing of this job's samples: " + cut.note);
      // the job says InvertZAxis 1, the objective looks through the glass: the row says that z is turned
      await ctx.close();
      const b = await open(browser, { hash: "#script=" + b64(TWO) + "&objective=63x&resist=ip-dip" });
      const turned = await b.page.evaluate(() => document.querySelector('#settings tr[data-key="InvertZAxis"]').textContent);
      await b.ctx.close();
      assert(/expects 0: x and z count the other way round in this job/.test(turned), "the turned axes are not in the table: " + turned);
      assert(!errs.length && !b.errs.length, errs.concat(b.errs).join("\n"));
    });

    await check("the command search finds what is accepted without effect and marks it, matches where words begin, and every command has an example line that the help shows and can put into the job", async () => {
      const { ctx, page, errs } = await open(browser, { hash: "#lesson=free" });
      await runIn(page, null, TWO);
      const find = (q) => page.evaluate((q) => {
        document.getElementById("commands").open = true; const s = document.getElementById("command-search"); s.value = q; s.dispatchEvent(new Event("input"));
        return [...document.querySelectorAll("#command-list button")].map((b) => ({ name: b.dataset.name, kind: b.dataset.kind, off: !!b.querySelector(".g.off"), small: (b.querySelector("small") || {}).textContent || "" }));
      }, q);
      const names = (list) => list.map((b) => b.name);
      let r = await find("UpdateRate");
      assert(r.length >= 1 && r[0].name === "UpdateRate" && r[0].off && r[0].small.length > 20, "UpdateRate is not found, or not marked as without effect: " + JSON.stringify(r.slice(0, 2)));
      r = await find("DefocusFactor");
      assert(r.length >= 1 && r[0].name === "DefocusFactor" && r[0].off, "DefocusFactor is not found: " + JSON.stringify(r.slice(0, 2)));
      r = await find("if");
      assert(r[0].name === "if" && !names(r).includes("XOffset") && !names(r).includes("LineSpacingY") && r.length < 10, "'if' finds " + names(r).join(" "));
      r = await find("offset");
      assert(names(r).slice(0, 3).join(" ") === "XOffset YOffset ZOffset" && r[0].small === "XOffset 0" && r.some((b) => b.off) && r.length < 40, "'offset' finds " + names(r).join(" "));
      for (const [q, want] of [["loop", "for"], ["layer", "AddZDrivePosition"], ["label", "WriteText"], ["hatch", "for"], ["power", "LaserPower"]]) {
        r = await find(q);
        assert(names(r).includes(want), "'" + q + "' does not find " + want + ": " + names(r).join(" "));
      }
      r = await find("zzzz");
      assert(r.length === 0 && /Nothing the simulator knows matches/.test(await page.textContent("#command-list")), "a search without a match says nothing");
      // without a search word: the commands of the subset, each with an example line that the strict interpreter runs
      r = await find("");
      assert(r.length === GWL.reference.length && r.every((b) => b.kind === "reference"), "the list without a search word has " + r.length + " entries");
      const ex = await page.evaluate(() => [...document.querySelectorAll("#command-list button")].map((b) => { b.click(); const c = document.querySelector("#help .example code"); return [b.dataset.name, c ? c.textContent : ""]; }));
      const pre = "var $i = 1\nvar $z = 6\nvar $y = 1\nvar $x = 1\nvar $r = 2\nvar $phi = 0.5\nvar $d = 1\nvar $a = 0.3\nvar $size = 4\nvar $hatch = 0.2\nvar $half = 2\nvar $height = 1\nvar $h = 0\nvar $w = 0\nvar $t = 0\nvar $odd = 0\nvar $n = 0\n";
      const alone = { else: "if $i == 0\nelse\nend\n", break: "for $i = 0 to 1\nbreak\nend\n", continue: "for $i = 0 to 1\ncontinue\nend\n", end: "if $i == 0\nend\n", local: "local $r = 6\n" };
      for (const [name, line] of ex) {
        assert(line, name + " has no example line");
        const job = alone[name] ? (name === "local" ? "" : pre) + alone[name] : pre + (/^(for|if|while)\b/.test(line) ? line + (/^while/.test(line) ? "\nset $i = $i + 1" : "") + "\nend\n" : /^elif/.test(line) ? "if $i == 0\n" + line + "\nend\n" : line + "\n");
        const res = GWL.run(job, { files: { "Marker_63x.gwl": "0 0 1\n5 0 1\nWrite\n" } }), err = res.problems.filter((p) => p.level === "error")[0];
        assert(!err, "the example of " + name + " (" + line + ") does not run: " + (err && err.message));
      }
      // the help of a command shows the example; the button puts it into the job, on a line of its own, and the job runs
      r = await find("laserpower");
      const put = await page.evaluate(async () => {
        const P = window.PrintLabPage, t = document.getElementById("ed-text");
        t.focus(); t.setSelectionRange(t.value.length, t.value.length);
        document.querySelector('#command-list button[data-name="LaserPower"]').click();
        const p = document.querySelector("#help .example"), text = p.querySelector("code").textContent;
        p.querySelector("button").click();
        await new Promise((r) => setTimeout(r, 900));
        return { text, lines: P.getScript().split("\n"), power: P.study.result.settings.LaserPower };
      });
      assert(put.text === "LaserPower 40" && put.lines.filter((x) => x === "LaserPower 40").length === 1 && put.power === 40, "the example did not go into the job: " + JSON.stringify(put).slice(0, 300));
      await ctx.close();
      assert(!errs.length, errs.join("\n"));
      return ex.length + " commands with an example";
    });

    await check("the machine note does not give away the threshold in the lesson that asks for it; the words of the page say how free play works now", async () => {
      const { ctx, page, errs } = await open(browser, { hash: "#lesson=threshold" });
      const note = () => page.evaluate(() => ({ text: document.getElementById("machine-note").textContent, state: document.getElementById("machine-note").dataset.threshold }));
      let n = await note();
      assert(n.state === "asked" && !/hardens from/.test(n.text) && !/\b35\b/.test(n.text) && /what this lesson asks you to find/.test(n.text), "lesson 2 before it is passed: " + n.text);
      await runIn(page, "threshold", L.lessons[1].solution); n = await note();
      assert(n.state === "asked", "the stored solution opened the note: " + n.text);
      await runIn(page, "threshold", L.lessons[1].solution + "% my own\n"); n = await note();
      assert(n.state === "shown" && /hardens from 35 %/.test(n.text), "lesson 2 after it is passed: " + n.text);
      await runIn(page, "line", L.lessons[0].starter); n = await note();
      assert(n.state === "shown" && /hardens from 35 %/.test(n.text), "another lesson: " + n.text);
      // the words
      const w = await page.evaluate(() => { const t = (q) => (document.querySelector(q) || { textContent: "" }).textContent.replace(/\s+/g, " "), title = (q) => (document.querySelector(q) || { title: "" }).title;
        return { about: t("#about"), lead: t(".lab-top .lead"), cuts: t("#sections > .lab-fine"), objective: title('label:has(#objective)'), resist: title('label:has(#resist)'), th: title('label:has(#calib-threshold)'), dm: title('label:has(#calib-damage)'),
          fine: t("#command-fine"), hintsAfterEditor: !!(document.getElementById("editor").compareDocumentPosition(document.getElementById("lesson-hints")) & Node.DOCUMENT_POSITION_FOLLOWING) }; });
      for (const re of [/Dip-in: on the machine this hangs under the glass with the objective below it\. Drawn here glass-down, as you look at the sample after development\./, /The machine of free play/, /no job changes it/, /for that job only/, /InvertZAxis 1 means dip-in writing/, /holds for that visit and is not stored as yours/, /Included files/,
        /nothing is uploaded/, /Your own calibration/, /the detail view/, /framed box/, /an inference/, /skipped with a warning/, /Messages under the editor/, /More about this/, /kept for that pair/, /stored only if you keep them/, /a compiled or binary file/,
        /centred below the surface of the glass/, /Large jobs in a lesson/, /says .not judged. with the reason/, /the line above the editor says what the page is doing/, /the table of lines and the picture follow it, line by line/]) assert(re.test(w.about), "the section 'What this is, and what it leaves out' does not say: " + re);
      // (what the page did before: an exposure had to lie in the glass as a whole, and a large job had no verdict)
      for (const re of [/would be written into the glass/, /in place of a verdict/]) assert(!re.test(w.about), "the section 'What this is, and what it leaves out' still says: " + re);
      assert(/bring your own/.test(w.lead) && /also for a dip-in job/.test(w.cuts) && !/0\.05 to 0\.1/.test(w.cuts), "lead or the note under the cuts: " + w.lead + " | " + w.cuts);
      assert(w.objective.length > 40 && w.resist.length > 40 && w.th.length > 40 && w.dm.length > 40 && /no effect/.test(w.fine), "a control of the machine has no hint");
      await ctx.close();
      assert(!errs.length, errs.join("\n"));
    });

    // the two tracks
    await check("tracks: each has its own progress; the basics to do first are named and can be opened; a lesson by id opens dip-in", async () => {
      const { ctx, page, errs } = await open(browser, { hash: "#lesson=wg-block" });
      const read = () => page.evaluate(() => ({ lesson: window.PrintLabPage.state.lesson, objective: window.PrintLabPage.study.objective, kicker: document.getElementById("lesson-kicker").textContent,
        counts: [...document.querySelectorAll(".lab-track")].map((t) => t.dataset.track + " " + t.querySelectorAll("button").length + " " + t.querySelector(".lab-count").textContent),
        needs: document.getElementById("lesson-needs").hidden ? [] : [...document.querySelectorAll("#lesson-needs button")].map((b) => b.dataset.lesson + (b.classList.contains("done") ? "+" : "")),
        cuts: !document.getElementById("sections").hidden, next: document.getElementById("lesson-next").hidden ? "" : document.getElementById("lesson-next").textContent }));
      let m = await read();
      assert(m.lesson === "wg-block" && m.objective === "63x-dill" && m.kicker === "Build waveguides, lesson 7 of 9", JSON.stringify(m));
      assert(m.counts.join("|") === "basics 12 0 of 12|waveguides 9 0 of 9|base 5 0 of 5" && m.needs.join() === "wg-honeycomb" && m.cuts, JSON.stringify(m));
      await runIn(page, "wg-honeycomb", wg("wg-honeycomb").solution + "% mine\n");
      await runIn(page, "wg-block", wg("wg-block").starter);
      m = await read();
      assert(m.counts.join("|") === "basics 12 0 of 12|waveguides 9 1 of 9|base 5 0 of 5" && m.needs.join() === "wg-honeycomb+", "progress of the tracks: " + JSON.stringify(m));
      await page.click("#lesson-needs button[data-lesson=wg-honeycomb]");
      await page.waitForFunction(() => window.PrintLabPage.state.lesson === "wg-honeycomb");
      await runIn(page, "stitching", L.tracks[0].lessons[9].solution);
      m = await read();
      assert(m.objective === "63x-dill" && !m.cuts && m.next === "Next lesson", "after lesson 10: " + JSON.stringify(m));
      await runIn(page, "zdrive", lesson("zdrive").solution);
      m = await read();
      assert(m.objective === "63x-dill" && m.cuts && !m.needs.length && m.next === "Go on: Build waveguides", "after the last basic lesson: " + JSON.stringify(m));
      await page.click("#lesson-next");
      await page.waitForFunction(() => window.PrintLabPage.state.lesson === "wg-line");
      await runIn(page, "wg-select", wg("wg-select").solution);
      m = await page.evaluate(() => ({ next: document.getElementById("lesson-next").hidden, note: document.getElementById("lesson-note").textContent, log: document.querySelectorAll("#log li").length }));
      // the list of the channels is written with three short MessageOut lines (number, x, y), so six channels give 18 lines
      assert(!m.next && /A\. Bayazeed/.test(m.note) && m.log === 18, "the lesson with the numbered channels: " + JSON.stringify(m));
      await runIn(page, "wg-twopower", wg("wg-twopower").solution);
      m = await page.evaluate(() => ({ next: document.getElementById("lesson-next").hidden ? "" : document.getElementById("lesson-next").textContent, note: document.getElementById("lesson-note").hidden }));
      assert(/^Go on: Build the infiltration base/.test(m.next) && m.note, "the last waveguide lesson: " + JSON.stringify(m));
      await page.click("#lesson-next");
      await page.waitForFunction(() => window.PrintLabPage.state.lesson === "wg-stoptip");
      m = await page.evaluate(() => ({ kicker: document.getElementById("lesson-kicker").textContent, drawings: document.querySelectorAll("#lesson-figure svg").length, rows: document.querySelectorAll("#lesson-sizes tbody tr").length, marks: [...document.querySelectorAll("#lesson-sizes [data-mark]")].map((e) => e.textContent), cuts: !document.getElementById("sections").hidden }));
      assert(m.kicker === "Build the infiltration base, lesson 1 of 5" && m.drawings === 2 && m.rows === 3 && m.cuts && m.marks.every((t) => t === "read from a figure, p. 34"), "the first lesson of the base: " + JSON.stringify(m));
      await runIn(page, "wg-twobase", lesson("wg-twobase").solution);
      m = await page.evaluate(() => ({ next: document.getElementById("lesson-next").hidden }));
      assert(m.next, "the last lesson of all still names a next one");
      await page.evaluate(() => window.PrintLabPage.openLesson("line"));
      assert(await page.evaluate(() => document.getElementById("lesson-figure").hidden && document.getElementById("lesson-sizes").hidden), "the drawing of another lesson stays");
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
        set("sec-z", 150); out.grid = amber("sec-level"); out.z = [z, document.getElementById("sec-z-value").textContent];
        set("sec-z", 1000); out.top = amber("sec-level");
        out.y = amber("sec-upright"); set("sec-axis", "x"); out.x = amber("sec-upright"); set("sec-at", 0); out.edge = amber("sec-upright");
        return out;
      });
      await ctx.close();
      assert(m.block > 0.2 && m.grid < 0.6 * m.block && m.grid > 0.02 && m.top < 0.005, "the level cut: " + JSON.stringify(m));
      assert(m.y > 0.05 && m.x > 0.05 && m.edge < 0.005 && m.z[0] !== m.z[1], "the upright cut: " + JSON.stringify(m));
      assert(!errs.length, errs.join("\n"));
    });

    // the player in the page
    // a bar on two posts, and one more bar high in the liquid that nothing holds: it washes away
    const LOOSE = "InvertZAxis 1\nGalvoScanMode\nContinuousMode\nFindInterfaceAt 0\nLaserPower 50\nScanSpeed 10000\n-2 0 0\n-2 0 2\nWrite\n2 0 0\n2 0 2\nWrite\n-3 0 2\n3 0 2\nWrite\n-3 2 3\n3 2 3\nWrite\n";
    await check("the player plays the job, marks the line being written, and shows what is left after development", async () => {
      const { ctx, page, errs } = await open(browser, { width: 1100, height: 800, hash: "#script=" + b64(LOOSE) });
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

    /* print it for real: the card that makes files for a real machine. What stands in a file is the matter of
       tools/lab/test-export.js; here every button gives the file it names, and the page says so. */
    const NAME = /^[A-Za-z0-9_-]+\.gwl$/;
    const openCard = async (page) => { if (!await page.evaluate(() => document.getElementById("real-box").open)) await page.click("#to-real"); await page.waitForTimeout(100); };
    // click a button and take the file that the browser saves: { name, bytes, text }
    const download = async (page, selector) => {
      const [d] = await Promise.all([page.waitForEvent("download", { timeout: 30000 }), page.click(selector)]);
      const bytes = fs.readFileSync(await d.path());
      return { name: d.suggestedFilename(), bytes, text: bytes.toString("latin1") };
    };
    // a file that a machine PC can read, that the interpreter runs without an error, and that says what it is
    const fits = (f, what, inv) => {
      assert(NAME.test(f.name), what + ": the file name is \"" + f.name + "\"");
      assert(!f.bytes.some((b) => b > 126 || (b < 32 && b !== 13 && b !== 10 && b !== 9)), what + ": the file holds bytes that are not plain ASCII");
      assert(!/[^\r]\n/.test(f.text) && /\r\n$/.test(f.text), what + ": the lines do not all end with CR LF");
      assert(/^\s*%/.test(f.text) && /DeScribe/.test(f.text), what + ": the file does not say at its top what to do first");
      const r = GWL.run(f.text.replace(/\r\n/g, "\n"));
      assert(r.ok && r.events.some((e) => e.type === "path" || e.type === "dot"), what + ": the file has an error or writes nothing");
      const z = r.events.filter((e) => e.type === "setting" && e.name === "InvertZAxis");
      assert(z.length >= 1 && z.every((e) => e.value === inv), what + ": InvertZAxis is not " + inv + " in the file");
      assert(!/^[ \t]*(for|while|include|set|var|local|if)\b/im.test(f.text), what + ": the file is not made of plain points");
      const heights = f.text.split("\r\n").filter((l) => /^-?\d/.test(l)).map((l) => Number(l.split(" ")[2]));
      assert(heights.length > 1 && heights.every((v) => v >= 0 && v <= 300), what + ": a z lies outside 0 to 300");
      return r;
    };
    const said = (page, id) => page.evaluate((id) => document.querySelector("#" + id + " .lab-real-said").textContent, id);
    await check("print it for real: the card is closed at first and short; every button gives a file with the right name and content", async () => {
      const { ctx, page, errs } = await open(browser, { hash: "#lesson=curves" });
      const first = await page.evaluate(() => ({ open: document.getElementById("real-box").open, h: document.getElementById("real").getBoundingClientRect().height, after: document.getElementById("report").parentNode.nextElementSibling.id }));
      assert(!first.open && first.h < 90 && first.after === "real", "the card is not one closed line under the print report: " + JSON.stringify(first));
      await openCard(page);
      const steps = await page.evaluate(() => [...document.querySelectorAll("#real-steps>li h4")].map((h) => h.textContent));
      assert(steps.length === 5, "not five steps: " + steps.join(" | "));
      const words = await page.evaluate(() => document.getElementById("real").innerText);
      assert(/Nobody has printed one of these files yet/.test(words) && /DeScribe/.test(words) && /person in charge/.test(words), "the card does not say that the files are not tried");
      assert(!/\b(safe|ready to print|guarantee\w*|tested on a machine)\b/i.test(words), "the card promises something");
      const out = [];
      for (const [kind, what] of [["ladder", "the power ladder"], ["series", "the dose test"], ["print", "the print file"]]) {
        const f = await download(page, "#real-" + kind + " [data-do=save]");
        fits(f, what, 1);
        const made = await page.evaluate(() => { const m = window.PrintLabPage.real.made; return { name: m.name, text: m.text, marks: m.marks }; });
        assert(made.name === f.name && made.text === f.text, what + ": the saved file is not the one that was made");
        const t = await said(page, "real-" + kind);
        assert(t.includes(f.name) && /by the model/.test(t), what + ": the page does not say what it saved: " + t);
        if (kind !== "print") assert(made.marks.length >= 3 && /[Bb]ars and their powers/.test(t) && made.marks.every((q) => !(q.power < 100) || t.includes(q.n + " = " + String(q.power))) && (kind !== "ladder" || /Long bars: 1 = 10 000 µm\/s/.test(t)), what + ": the page does not say what the bars mean: " + t);
        out.push(f.name);
      }
      assert(new Set(out).size === 3, "two files have one name: " + out.join(", "));
      const s = await download(page, "#save-script");
      const mine = await page.evaluate(() => window.PrintLabPage.getScript());
      assert(NAME.test(s.name) && !out.includes(s.name), "the script has the name " + s.name);
      assert((await page.evaluate(() => document.getElementById("save-state").textContent)).includes(s.name), "the page does not name the saved script");
      const lines = (t) => t.replace(/\r\n/g, "\n").split("\n").filter((l) => l.trim() && !/^\s*%/.test(l)).map((l) => l.replace(/%.*$/, "").trim());
      assert(lines(s.text).join("\n") === lines(mine).join("\n"), "the saved script is not what stands in the editor");
      await ctx.close();
      assert(!errs.length, errs.join("\n"));
      return out.join(", ");
    });
    await check("print it for real: the z setting is asked once and kept; the files follow it; oil immersion asks nothing", async () => {
      const { ctx, page, errs } = await open(browser, { hash: "#lesson=curves" });
      await openCard(page);
      const auto = await page.evaluate(() => [document.querySelector("input[name=real-z]:checked").value, document.getElementById("real-z-auto").textContent]);
      assert(auto[0] === "" && /^1, as this job does/.test(auto[1]), "without an answer the job's own setting is not taken: " + JSON.stringify(auto));
      await page.check("input[name=real-z][value='0']");
      assert(/check it on your machine/.test(await page.evaluate(() => document.getElementById("real-z-note").textContent)), "the card does not say that dip-in with 0 has no public source");
      fits(await download(page, "#real-print [data-do=save]"), "the print file with 0", 0);
      fits(await download(page, "#real-ladder [data-do=save]"), "the ladder with 0", 0);
      await page.reload(); await page.waitForFunction(() => window.PrintLabPage); await page.evaluate(() => window.PrintLabPage.ready);
      await openCard(page);
      assert(await page.evaluate(() => document.querySelector("input[name=real-z]:checked").value) === "0", "the answer is forgotten after a reload");
      fits(await download(page, "#real-series [data-do=save]"), "the dose test with 0", 0);
      await page.check("input[name=real-z][value='']");
      assert(await page.evaluate(() => !("real" in JSON.parse(localStorage.getItem("dlw-print-lab")))), "the answer cannot be taken back");
      fits(await download(page, "#real-print [data-do=save]"), "the print file with the setting of the job", 1);
      await page.check("input[name=real-z][value='1']");
      await page.evaluate(() => window.PrintLabPage.openFree("InvertZAxis 0\nLaserPower 50\nScanSpeed 10000\nFindInterfaceAt 0.2\n-3 0 0.3\n3 0 0.3\nWrite\n", { objective: "63x", resist: "ip-dip" }));
      assert(await page.evaluate(() => document.getElementById("real-z").hidden && /Oil immersion/.test(document.getElementById("real-z-note").textContent)), "with oil immersion the question stays");
      fits(await download(page, "#real-print [data-do=save]"), "the print file for oil immersion", 0);
      await ctx.close();
      assert(!errs.length, errs.join("\n"));
    });
    await check("print it for real: a job with an error can be saved as a script, but gives no print file, and the card says why and where", async () => {
      const { ctx, page, errs } = await open(browser, { hash: "#lesson=line" });
      await openCard(page);
      const broken = "InvertZAxis 1\nLaserPower 50\nScanSpeed 10000\nFindInterfaceAt 0.2\n-3 0 0.2\n3 0 0.2\nWrite\nWrte\n-3 1 0.2\n3 1 0.2\nWrite\n";
      await runIn(page, "line", broken);
      const m = await page.evaluate(() => ({ off: [...document.querySelectorAll("#real-print [data-make],#real-series [data-make]")].map((b) => b.disabled), ladder: document.querySelector("#real-ladder [data-make]").disabled,
        why: document.querySelector("#real-print .lab-real-off").textContent, stop: (document.querySelector("#real-checks li[data-level=error]") || {}).textContent, go: !!document.querySelector("#real-checks li[data-level=error] button") }));
      assert(m.off.every(Boolean) && !m.ladder, "the buttons are not switched off, or the ladder is, which needs no job: " + JSON.stringify(m));
      assert(/Switched off: /.test(m.why) && /error/i.test(m.why) && /Save my script/.test(m.why), "the step does not say why, or what still works: " + m.why);
      assert(/^stop/.test(m.stop || "") && m.go, "the checks do not name the error with its line: " + m.stop);
      await page.click("#real-checks li[data-level=error] button");
      const sel = await page.evaluate(() => { const t = document.getElementById("ed-text"); return t.value.slice(t.selectionStart, t.selectionEnd); });
      assert(sel === "Wrte", "Show line does not lead to the line of the error: " + JSON.stringify(sel));
      const f = await download(page, "#save-script");
      assert(/Wrte/.test(f.text), "the script with the error was not saved as it is");
      // repaired by typing: the card follows, and a click right after a key waits for the run of what stands in the editor
      await page.evaluate(() => { const t = document.getElementById("ed-text"); t.focus(); });
      await page.keyboard.type("% ok");
      await page.waitForFunction(() => !document.querySelector("#real-print [data-make]").disabled, null, { timeout: 15000 });
      await page.evaluate(() => { const t = document.getElementById("ed-text"), at = t.value.indexOf("LaserPower 50") + 11; t.focus(); t.setSelectionRange(at, at + 2); });
      await page.keyboard.type("44");
      const g = await download(page, "#real-print [data-do=save]");
      assert(/^LaserPower 44\r$/m.test(g.text) && !/^LaserPower 50\r$/m.test(g.text), "the file was made of the job before the last key");
      // a job too weak to leave anything: no print file, but the dose test is what helps then
      await runIn(page, "line", broken.replace("Wrte\n", "").replace("LaserPower 50", "LaserPower 20"));
      const weak = await page.evaluate(() => ({ print: document.querySelector("#real-print [data-make]").disabled, series: document.querySelector("#real-series [data-make]").disabled, why: document.querySelector("#real-print .lab-real-off").textContent }));
      assert(weak.print && !weak.series && /Nothing stays/.test(weak.why), "a job of which nothing stays: " + JSON.stringify(weak));
      await ctx.close();
      assert(!errs.length, errs.join("\n"));
    });
    await check("print it for real: a job with included files is saved as one .zip, and its print file is one plain file", async () => {
      const { ctx, page, errs } = await open(browser, { hash: "#lesson=free" });
      await page.evaluate(() => { window.PrintLabPage.setScript("InvertZAxis 1\nLaserPower 50\nScanSpeed 10000\nFindInterfaceAt 0.2\ninclude part.gwl\nAddYOffset 2\ninclude part.gwl\n");
        return window.PrintLabPage.addFiles({ "part.gwl": "-3 0 0.2\n3 0 0.2\nWrite\n" }); });
      const z = await download(page, "#save-script");
      assert(/^[A-Za-z0-9_-]+\.zip$/.test(z.name), "the script with its file is saved as " + z.name);
      const tmp = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "dlw-zip-")), "x.zip"); fs.writeFileSync(tmp, z.bytes);
      const list = spawnSync("python3", ["-I", "-c", "import sys,zipfile\nz=zipfile.ZipFile(sys.argv[1])\nassert z.testzip() is None\nfor n in z.namelist(): print(n, len(z.read(n)))", tmp], { encoding: "utf8" });
      fs.rmSync(path.dirname(tmp), { recursive: true, force: true });
      assert(list.status === 0 && /^part\.gwl \d+$/m.test(list.stdout) && list.stdout.trim().split("\n").length === 2, "the .zip does not open, or does not hold the job and its file: " + list.stdout + list.stderr);
      await openCard(page);
      const f = await download(page, "#real-print [data-do=save]"), r = fits(f, "the print file", 1);
      assert(r.events.filter((e) => e.type === "path").length === 2, "the print file does not hold the lines of both includes");
      await ctx.close();
      assert(!errs.length, errs.join("\n"));
      return z.name + ": " + list.stdout.trim().split("\n").join(", ");
    });
    await check("print it for real: look at a file in the lab and go back, from free play with its files and from a lesson, also after a reload", async () => {
      const { ctx, page, errs } = await open(browser, { hash: "#lesson=free" });
      const mine = "InvertZAxis 1\nLaserPower 47\nScanSpeed 10000\nFindInterfaceAt 0.2\ninclude part.gwl\n";
      await page.evaluate((mine) => { window.PrintLabPage.setScript(mine); return window.PrintLabPage.addFiles({ "part.gwl": "-3 0 0.2\n3 0 0.2\nWrite\n" }); }, mine);
      await openCard(page);
      await page.click("#real-series .lab-real-set summary"); await page.fill("#series-powers", "40, 50 60"); await page.keyboard.press("Tab");
      const look = async (kind) => { await page.click("#real-" + kind + " [data-do=look]"); await page.waitForFunction((kind) => (window.PrintLabPage.state.look || {}).from === kind, kind); await page.evaluate(() => window.PrintLabPage.real.settle()); };
      const here = () => page.evaluate(() => ({ lesson: window.PrintLabPage.state.lesson, script: window.PrintLabPage.getScript(), files: Object.keys(window.PrintLabPage.state.free.files).join(), box: document.getElementById("look-box").hidden ? "" : document.getElementById("look-text").textContent,
        focus: document.activeElement.id || document.activeElement.dataset.make, powers: document.getElementById("series-powers").value, look: !!window.PrintLabPage.state.look }));
      await look("series");
      const a = await here(), made = await page.evaluate(() => window.PrintLabPage.real.made);
      assert(a.lesson === "free" && a.script === made.text.replace(/\r\n/g, "\n") && a.box.includes(made.name) && a.focus === "look-back" && a.files === "", "the made file does not stand in free play: " + JSON.stringify(a).slice(0, 400));
      assert(made.marks.map((q) => q.power).join() === "40,50,60", "the powers that were typed are not those of the copies: " + JSON.stringify(made.marks));
      assert(await page.evaluate(() => window.PrintLabPage.study.result.ok && document.querySelector("#real-print [data-make]").disabled && /made file/.test(document.querySelector("#real-print .lab-real-off").textContent)), "a made file is offered to be made into a file again");
      await page.focus("#ed-text"); await page.keyboard.type("% x"); await page.evaluate(() => window.PrintLabPage.real.settle());
      assert(/You changed it: /.test((await here()).box), "the line does not say what becomes of a made file that is changed: " + (await here()).box);
      const kept = await download(page, "#save-script");
      assert(kept.name === made.name.replace(".gwl", "-changed.gwl") && /^% x/.test(kept.text), "a made file that was changed is not saved under a name of its own: " + kept.name);
      // the ladder on top of it, and a reload: one way back, to the visitor's own job
      await look("ladder");
      await page.reload(); await page.waitForFunction(() => window.PrintLabPage); await page.evaluate(() => window.PrintLabPage.ready);
      const b = await here();
      assert(b.look && b.box.length > 10, "after a reload the page does not know that a made file is looked at");
      await page.click("#look-back"); await page.evaluate(() => window.PrintLabPage.real.settle());
      const c = await here();
      assert(c.lesson === "free" && c.script === mine && c.files === "part.gwl" && !c.box && !c.look, "the job from before is not back: " + JSON.stringify(c));
      assert(c.powers === "40, 50 60" && c.focus === "ladder", "back does not lead to the step it came from: " + JSON.stringify(c));
      // from a lesson
      await runIn(page, "curves", L.lessons.find((l) => l.id === "curves").solution + "% mine\n");
      await openCard(page); await look("print");
      await page.click("#look-back"); await page.evaluate(() => window.PrintLabPage.real.settle());
      const d = await here();
      assert(d.lesson === "curves" && /% mine\n$/.test(d.script), "the job of the lesson is not back: " + JSON.stringify(d).slice(0, 200));
      await page.click('#steps button[data-lesson="free"]'); await page.evaluate(() => window.PrintLabPage.real.settle());
      assert((await here()).script === mine, "the job of free play was lost by looking at a file from a lesson");
      // another job in place of the made file ends the look; the files of free play stay
      await openCard(page); await look("ladder");
      await page.click('#examples button[data-example="dots"]'); await page.evaluate(() => window.PrintLabPage.real.settle());
      const e = await here();
      assert(!e.look && !e.box && e.files === "part.gwl", "an example that is opened over a made file: " + JSON.stringify(e).slice(0, 300));
      await ctx.close();
      assert(!errs.length, errs.join("\n"));
    });
    await check("print it for real: from a lesson to the calibration box and back; the small model names the real sizes", async () => {
      const { ctx, page, errs } = await open(browser, { hash: "#lesson=wg-cross" });
      await openCard(page);
      const note = await page.evaluate(() => { const n = document.getElementById("real-model"); return n.hidden ? "" : n.textContent; }), size = lesson("wg-cross").sizes[0];
      assert(/small teaching model/.test(note) && note.includes(size[1] + " µm (here " + size[2] + " µm)"), "the card does not say how large the real part is: " + note);
      const mine = await page.evaluate(() => window.PrintLabPage.getScript());
      await page.click("#real-to-calib"); await page.evaluate(() => window.PrintLabPage.real.settle());
      let m = await page.evaluate(() => ({ lesson: window.PrintLabPage.state.lesson, script: window.PrintLabPage.getScript(), focus: document.activeElement.id, box: document.getElementById("look-text").textContent, model: document.getElementById("real-model").hidden }));
      assert(m.lesson === "free" && m.script === mine && m.focus === "calib-threshold" && /job of the lesson/.test(m.box) && !m.model, "the job of the lesson does not stand in free play with the two fields at hand: " + JSON.stringify(m).slice(0, 400));
      await page.keyboard.type("30"); await page.keyboard.press("Tab"); await page.keyboard.type("70"); await page.keyboard.press("Tab");
      await page.evaluate(() => window.PrintLabPage.real.settle());
      m = await page.evaluate(() => ({ cal: document.getElementById("real-cal").textContent, on: !document.querySelector("#real-print [data-make]").disabled }));
      assert(/yours now/.test(m.cal) && /30\u00a0%/.test(m.cal) && /70\u00a0%/.test(m.cal), "step 2 does not say that the lab uses the visitor's numbers: " + m.cal);
      await page.click("#look-back"); await page.evaluate(() => window.PrintLabPage.real.settle());
      assert(await page.evaluate((mine) => window.PrintLabPage.state.lesson === "wg-cross" && window.PrintLabPage.getScript() === mine, mine), "the lesson is not back as it was");
      // what was changed in free play goes home with the job
      await page.click("#real-to-calib"); await page.focus("#ed-text"); await page.keyboard.type("% changed"); await page.keyboard.press("Enter");
      await page.click("#look-back"); await page.evaluate(() => window.PrintLabPage.real.settle());
      assert(await page.evaluate((mine) => window.PrintLabPage.state.lesson === "wg-cross" && window.PrintLabPage.getScript() === "% changed\n" + mine, mine), "a change that was made in free play is lost on the way back to the lesson");
      await runIn(page, "curves", L.lessons.find((l) => l.id === "curves").starter);
      assert(await page.evaluate(() => document.getElementById("real-model").hidden), "a basic lesson is called a small model of something");
      await ctx.close();
      assert(!errs.length, errs.join("\n"));
    });
    await check("print it for real: powers that cannot be are refused in words, and nothing is saved", async () => {
      const { ctx, page, errs } = await open(browser, { hash: "#lesson=curves" });
      let got = 0; page.on("download", () => got++);
      await openCard(page);
      await page.click("#real-series .lab-real-set summary"); await page.fill("#series-powers", "40, 120");
      await page.click("#real-series [data-do=save]"); await page.waitForTimeout(700);
      assert(/^The powers are up to/.test(await page.evaluate(() => document.getElementById("real-powers").textContent)), "the step still names copies while the list cannot be used");
      assert(/^No file: The powers are up to/.test(await said(page, "real-series")) && await page.evaluate(() => document.getElementById("series-powers").getAttribute("aria-invalid")) === "true", "a power of 120 % is taken: " + await said(page, "real-series"));
      await page.fill("#series-powers", "35,5 40");
      await page.click("#real-series [data-do=save]"); await page.waitForTimeout(400);
      assert(/^No file: The powers have to rise/.test(await said(page, "real-series")), "35,5 40 is read as 5, 35 and 40: " + await said(page, "real-series"));
      await page.click("#real-ladder .lab-real-set summary"); await page.fill("#ladder-from", "60"); await page.fill("#ladder-to", "30");
      await page.click("#real-ladder [data-do=save]"); await page.waitForTimeout(400);
      assert(/^No file: The first power/.test(await said(page, "real-ladder")), "a ladder that goes down is taken: " + await said(page, "real-ladder"));
      assert(got === 0, "a file was saved all the same");
      await ctx.close();
      assert(!errs.length, errs.join("\n"));
    });
    await check("print it for real: the visitor's own two numbers choose the powers of the dose test, and copies outside them are named", async () => {
      const { ctx, page, errs } = await open(browser, { hash: "#lesson=line" });
      await runIn(page, "line", L.lessons.find((l) => l.id === "line").solution);
      await openCard(page); await page.click("#real-to-calib");
      await page.fill("#calib-threshold", "8"); await page.fill("#calib-damage", "20"); await page.keyboard.press("Tab");
      await page.evaluate(() => window.PrintLabPage.real.settle());
      const step = (id) => page.evaluate((id) => document.getElementById(id).textContent, id);
      assert(/from 8\u00a0% to 20\u00a0%, chosen by your own numbers/.test(await step("real-powers")), "step 3 does not follow the two numbers: " + await step("real-powers"));
      let f = await download(page, "#real-series [data-do=save]"), marks = await page.evaluate(() => window.PrintLabPage.real.made.marks.map((m) => m.power));
      assert(marks.length === 7 && marks.every((p) => p >= 8 && p <= 20) && /_dip-in_dose_test_job\.gwl$/.test(f.name), "the copies lie outside the numbers of the visitor: " + marks);
      // the job itself is far above the second number: the step says so before the save, the page after it, and the file too
      assert(/too strong/.test(await step("real-print")) && /Show the checks/.test(await step("real-print")), "step 4 does not name the open check: " + await step("real-print"));
      f = await download(page, "#real-print [data-do=save]");
      assert(/Look at this before you print: .*too strong/.test(await said(page, "real-print")) && /still ask about: [^.]*too strong/.test(f.text.replace(/\r\n% +/g, " ")), "a save with open checks does not say so: " + await said(page, "real-print"));
      await page.click("#real-print .lab-real-open button");
      assert(await page.evaluate(() => { const h = document.getElementById("real-checks-h"), t = h.getBoundingClientRect().top; return document.activeElement === h && t >= 0 && t < innerHeight; }), "Show the checks does not lead there");
      await page.click("#real-series .lab-real-set summary"); await page.fill("#series-powers", "15, 30, 40"); await page.keyboard.press("Tab"); await page.waitForTimeout(600);
      assert(/Copies outside your two numbers/.test(await step("real-series")) && /Copies 2 and 3 of the dose test: too strong/.test(await step("real-checks")), "typed powers above the visitor's own limit pass in silence: " + await step("real-series"));
      await ctx.close();
      assert(!errs.length, errs.join("\n"));
    });
    await check("print it for real: oil and dip-in files differ in name; a job that does not say which is asked about; several powers are explained", async () => {
      const { ctx, page, errs } = await open(browser, { hash: "#lesson=free" });
      const job = "GalvoScanMode\nLaserPower 50\nScanSpeed 10000\nFindInterfaceAt 0\n0 0 0.1\n0 5 0.1\nWrite\n0 0 0.4\n0 5 0.4\nWrite\n0 0 0.7\n0 5 0.7\nWrite\n";
      await page.evaluate((job) => window.PrintLabPage.openFree(job), job); await openCard(page); await page.evaluate(() => window.PrintLabPage.real.settle()); await page.waitForTimeout(200);
      const oil = await page.evaluate(() => ({ machine: window.PrintLabPage.study.objective, note: document.getElementById("real-z-note").textContent, step: document.getElementById("real-print").textContent, checks: document.getElementById("real-checks").textContent }));
      assert(oil.machine === "63x" && /does not say whether it is for oil or dip-in/.test(oil.note) && /Dip-in or oil\?/.test(oil.step) && /no InvertZAxis line/.test(oil.checks), "a job without InvertZAxis becomes a file for oil in silence: " + JSON.stringify(oil).slice(0, 500));
      const a = await download(page, "#real-ladder [data-do=save]"), b = await download(page, "#real-print [data-do=save]");
      await page.evaluate((job) => window.PrintLabPage.openFree("InvertZAxis 1\n" + job), job); await page.evaluate(() => window.PrintLabPage.real.settle()); await page.waitForTimeout(200);
      const c = await download(page, "#real-ladder [data-do=save]"), d = await download(page, "#real-print [data-do=save]");
      assert(/_oil_/.test(a.name) && /_oil_/.test(b.name) && /_dip-in_/.test(c.name) && /_dip-in_/.test(d.name) && /^InvertZAxis 0\r$/m.test(a.text) && /^InvertZAxis 1\r$/m.test(c.text), "the names do not tell oil and dip-in apart: " + [a.name, b.name, c.name, d.name].join(", "));
      assert(/“Invert Z-Axis” of NanoWrite/.test(await page.evaluate(() => document.getElementById("real-z-note").textContent)), "the card does not name the button of NanoWrite");
      await runIn(page, "sweep", L.lessons.find((l) => l.id === "sweep").solution); await openCard(page); await page.waitForTimeout(200);
      const best = await page.evaluate(() => document.getElementById("real-best").textContent), made = await page.evaluate(() => window.GWLExport.defaults({ objective: "63x-dill", resist: "ip-dip", job: window.PrintLabPage.study.result }).main);
      assert(/several powers/.test(best) && best.includes("divided by " + made), "step 4 does not say what to do with a job of several powers: " + best);
      await ctx.close();
      assert(!errs.length, errs.join("\n"));
      return [a.name, c.name].join(", ");
    });
    await check("print it for real: a file saved for another z setting or another machine is not left standing as if it fitted", async () => {
      const { ctx, page, errs } = await open(browser, { hash: "#lesson=line" });
      await runIn(page, "line", L.lessons.find((l) => l.id === "line").solution); await openCard(page);
      const names = {}; for (const kind of ["ladder", "series", "print"]) names[kind] = (await download(page, "#real-" + kind + " [data-do=save]")).name;
      await page.check("input[name=real-z][value='0']"); await page.waitForTimeout(300);
      for (const kind of ["ladder", "series", "print"]) {
        const t = await said(page, "real-" + kind);
        assert(t.includes(names[kind]) && /was made for InvertZAxis 1/.test(t) && /Save it again/.test(t) && !/Given to your browser/.test(t), kind + ": after the answer 0 the step still shows the file for 1 as good: " + t);
      }
      const f = await download(page, "#real-print [data-do=save]"), t = await said(page, "real-print");
      assert(/^InvertZAxis 0\r$/m.test(f.text) && f.name !== names.print && /Given to your browser/.test(t) && !/was made for/.test(t), "the file saved again is not announced as the one in force: " + t);
      await page.check("input[name=real-z][value='1']"); await page.waitForTimeout(300);
      assert(/was made for InvertZAxis 0/.test(await said(page, "real-print")), "back at 1 the file for 0 is not marked: " + await said(page, "real-print"));
      const row = await page.evaluate(() => { const r = document.createRange(), n = document.getElementById("real-speed"); r.selectNodeContents(n); return r.getClientRects().length; });
      assert(row === 1 && await page.evaluate(() => getComputedStyle(document.getElementById("real-speed")).whiteSpace) === "nowrap", "the speed of the row may break in the middle of the number");
      await ctx.close();
      assert(!errs.length, errs.join("\n"));
    });
    await check("print it for real on a phone: a made file comes into view with its line and the way back; the focus is never lost", async () => {
      const { ctx, page, errs } = await open(browser, { width: 390, height: 844, hash: "#lesson=line" });
      await runIn(page, "line", L.lessons.find((l) => l.id === "line").solution);
      await openCard(page);
      for (const kind of ["ladder", "series", "print"]) {
        await page.focus("#real-" + kind + " [data-do=look]"); await page.keyboard.press("Enter");
        await page.waitForFunction((kind) => (window.PrintLabPage.state.look || {}).from === kind, kind); await page.evaluate(() => window.PrintLabPage.real.settle()); await page.waitForTimeout(500);
        const m = await page.evaluate(() => { const r = document.getElementById("look-box").getBoundingClientRect(); return { top: Math.round(r.top), bottom: Math.round(r.bottom), h: innerHeight, focus: document.activeElement.id, text: document.getElementById("look-text").textContent }; });
        assert(m.top >= 0 && m.bottom <= m.h && m.focus === "look-back", kind + ": the line with the way back is not in sight, or has not the focus: " + JSON.stringify(m));
        assert(kind === "print" ? !/It is a test/.test(m.text) : /It is a test/.test(m.text) && (kind !== "ladder" || /as it should be/.test(m.text)), kind + ": the line does not say what to expect: " + m.text);
        await page.keyboard.press("Enter"); await page.waitForFunction(() => document.getElementById("look-box").hidden); await page.evaluate(() => window.PrintLabPage.real.settle()); await page.waitForTimeout(500);
        const b = await page.evaluate(() => { const a = document.activeElement, li = a.closest("li"), r = a.getBoundingClientRect(); return { at: a.tagName, step: li && li.id, seen: r.top >= 0 && r.bottom <= innerHeight }; });
        assert(b.step === "real-" + kind && b.seen, kind + ": the way back ends on " + JSON.stringify(b));
      }
      await ctx.close();
      assert(!errs.length, errs.join("\n"));
    });
    /* the cuts and the table of a job whose InvertZAxis does not fit the objective: turned by half a turn about y */
    await check("a turned job: the cuts name their arms −x and −z, the upright cut across x is named by the x of the job, and the table says where a stage move goes in the picture", async () => {
      const job = "InvertZAxis 0\nGalvoScanMode\nContinuousMode\nLaserPower 45\nScanSpeed 10000\nFindInterfaceAt 5\nMoveStageX 3\n0 0 5\n6 0 5\nWrite\n0 0.4 5\n6 0.4 5\nWrite\n6 0 4.6\n6 0.4 4.6\nWrite\n";
      const look = async (text) => {
        const { ctx, page, errs } = await open(browser, { hash: "#script=" + b64(text) + "&objective=63x-dill&resist=ip-dip" });
        await page.evaluate(() => window.PrintLabPage.run({ play: false })); await page.selectOption("#sec-axis", "x"); await page.waitForTimeout(300);
        const m = await page.evaluate(() => { const c = [...document.querySelectorAll("canvas[data-axes]")], P = window.PrintLabPage, e = document.getElementById("sec-at"); e.value = 0; e.dispatchEvent(new Event("input"));
          return { turned: c.map((q) => q.dataset.turned), says: c.map((q) => q.getAttribute("aria-label")), at: parseFloat(document.getElementById("sec-at-value").textContent.replace("−", "-")), low: P.study.field.box[0][0], stage: document.querySelector("#settings tr[data-key=StageX]").innerText.replace(/\s+/g, " "),
            axis: [...document.querySelectorAll("#stage *")].filter((n) => !n.children.length && !n.closest("button") && /^−?[xz]$/.test(n.textContent.trim())).map((n) => n.textContent.trim()).sort().join() }; });
        await ctx.close(); assert(!errs.length, errs.join("\n")); return m;
      };
      const a = await look(job), b = await look(job.replace("InvertZAxis 0", "InvertZAxis 1"));
      assert(a.turned.every((t) => t === "x and z") && /x runs to the left/.test(a.says[0]) && /z downward/.test(a.says[1]) && Math.abs(a.at + a.low) < 0.01 && a.at > 5 && /in the picture this is −3 µm/.test(a.stage) && a.axis === "−x,−z", "the turned job: " + JSON.stringify(a));
      assert(b.turned.every((t) => !t) && /x runs to the right/.test(b.says[0]) && /z upward/.test(b.says[1]) && Math.abs(b.at - b.low) < 0.01 && !/in the picture/.test(b.stage) && b.axis === "x,z", "the job that fits: " + JSON.stringify(b));
    });
    await check("a turned job: the chart of the dose along a cut counts x as the job does, like the upright cut beside it", async () => {
      // two lines beside each other along x, from 0 to 6, and one across at x = 5: nothing of it is at a negative x
      const job = "InvertZAxis 0\nGalvoScanMode\nContinuousMode\nLaserPower 60\nScanSpeed 20000\nFindInterfaceAt 0\n0 0 0\n6 0 0\nWrite\n5 -2 0\n5 2 0\nWrite\n", N = (t) => parseFloat(t.replace("−", "-"));
      const look = async (text) => {
        const { ctx, page, errs } = await open(browser, { hash: "#script=" + b64(text) + "&objective=63x-dill&resist=ip-dip" });
        await page.evaluate(() => window.PrintLabPage.run({ play: false }));
        const slide = (id, v) => page.evaluate(([id, v]) => { const e = document.getElementById(id); e.value = v; e.dispatchEvent(new Event("input")); }, [id, v]);
        await page.selectOption("#cut-axis", "x"); await page.waitForTimeout(300);
        const along = await page.evaluate(() => ({ label: document.getElementById("chart").getAttribute("aria-label"), note: document.getElementById("chart-note").textContent, range: window.PrintLabPage.cut.range, hard: window.PrintLabPage.cut.hard }));
        await page.selectOption("#cut-axis", "y"); await page.selectOption("#sec-axis", "x"); await slide("cut-a", 0); await slide("sec-at", 0); await page.waitForTimeout(200);
        const at = await page.evaluate(() => [document.getElementById("cut-a-value").textContent, document.getElementById("sec-at-value").textContent, document.getElementById("cut-a").getAttribute("aria-valuetext"), document.getElementById("chart-note").textContent]);
        await ctx.close(); assert(!errs.length, errs.join("\n"));
        return { along, a: N(at[0]), sec: N(at[1]), says: at[2], from0to6: along.hard.length === 1 && Math.abs(along.hard[0][0]) < 0.3 && Math.abs(along.hard[0][1] - 6) < 0.3 && along.range[0] < along.range[1] && along.range[0] > -2, noteY: at[3] };
      };
      const a = await look(job), b = await look(job.replace("InvertZAxis 0", "InvertZAxis 1"));
      assert(a.a === a.sec && a.a > 5 && a.says.indexOf(String(a.a)) > 0, "the slider at x and the upright cut across x name one place in two ways: " + JSON.stringify(a));
      assert(a.from0to6 && /x of this chart is the one of your job/.test(a.along.note) && !/x of this chart/.test(a.noteY), "the chart along x does not run over the x of the job: " + JSON.stringify(a));
      assert(b.a === b.sec && b.a < 0 && b.from0to6 && !/x of this chart/.test(b.along.note), "the job that fits: " + JSON.stringify(b));
    });

    /* the header of the visitor's own job (written for this test, it is nobody's file) */
    const OWN = "% written by Jane Example, 3. März\r\nInvertZAxis 0\r\nGalvoScanMode\r\nContinuousMode\r\nPiezoSettlingTime 15 % ms\r\nvar $acc = 0.5 * 2.5\r\nGalvoAcceleration $acc\r\nPowerValuesOn\r\nPowerScaling 1.2\r\nLaserTurboMode 3\r\nLaserPower 33\r\nScanSpeed 9000\r\nFindInterfaceAt 0.5\r\n0 0 0.5 33\r\n10 0 0.5 33\r\nWrite\r\n";
    const pasteHeader = async (page, text) => { await openCard(page); if (!await page.evaluate(() => document.getElementById("real-paste").open)) await page.click("#real-paste summary"); await page.fill("#real-header", text); await page.click("#real-header-use"); await page.waitForTimeout(200); };
    const headBox = (page) => page.evaluate(() => ({ shown: !document.getElementById("real-head").hidden, text: document.getElementById("real-head").innerText.replace(/\s+/g, " "), asks: !document.getElementById("real-z").hidden, note: document.getElementById("real-z-note").textContent, open: document.getElementById("real-paste").open, field: document.getElementById("real-header").value, said: document.getElementById("real-header-said").textContent, kept: localStorage.getItem("dlw-print-lab") || "" }));
    await check("print it for real with the header of an own job: what was taken and left out is shown, every file begins with it, a reload keeps it, no link holds it, and one click removes it", async () => {
      const { ctx, page, errs } = await open(browser, { hash: "#lesson=curves" });
      await openCard(page);
      let m = await headBox(page);
      assert(!m.shown && !m.open && m.asks && !(await page.evaluate(() => document.getElementById("real-header").checkVisibility({ contentVisibilityAuto: true }))), "the field for the paste is not closed at first: " + JSON.stringify(m));
      const before = await download(page, "#real-print [data-do=save]"); fits(before, "the print file", 1);
      await pasteHeader(page, OWN); m = await headBox(page);
      assert(m.shown && !m.asks && !m.open && !m.field && /InvertZAxis 0 stands in your header/.test(m.note), "the header does not answer the question: " + JSON.stringify(m));
      assert(/stay in this browser and are in no link/.test(m.text) && /Taken: InvertZAxis 0, GalvoScanMode, ContinuousMode, PiezoSettlingTime 15, GalvoAcceleration 1\.25, PowerValuesOn\./.test(m.text) && /PowerScaling 1\.0 in place of 1\.2/.test(m.text) && /Left out: .*LaserPower, ScanSpeed .*FindInterfaceAt.*LaserTurboMode \(not known/.test(m.text), "what was taken and left out: " + m.text);
      assert(!/Jane|März|\$acc/.test(m.kept) && /GalvoAcceleration 1\.25/.test(m.kept), "the store holds more than the settings: " + m.kept);
      assert(/was made for InvertZAxis 1/.test(await said(page, "real-print")), "the file saved before still stands as good: " + await said(page, "real-print"));
      const all = async (what) => { for (const kind of ["ladder", "series", "print"]) {
        const f = await download(page, "#real-" + kind + " [data-do=save]"), lines = f.text.split("\r\n"); fits(f, kind + what, 0);
        for (const l of ["InvertZAxis 0", "PiezoSettlingTime 15", "GalvoAcceleration 1.25", "PowerValuesOn", "PowerScaling 1.0"]) assert(lines.includes(l), kind + what + ": the line " + l + " is missing");
        assert(/Not taken over from it: 1 word that the lab does not know\./.test(f.text.replace(/\r\n% +/g, " ")) && !/LaserTurboMode/.test(f.text) && /_own/.test(f.name), kind + what + ": the file does not say that a word was left out, or repeats it, or has the name of a file without the header");
        assert(!lines.some((l) => /^(StageVelocity|LineNumber|PowerValuesOff|LaserTurboMode)\b/.test(l)) && lines.filter((l) => /^-?\d/.test(l)).every((l) => l.split(" ").length === 4) && !/Jane|M.rz/.test(f.text), kind + what + ": the file holds what the paste has not, or a remark of it");
      } };
      await all("");
      await page.reload(); await page.waitForFunction(() => window.PrintLabPage); await page.evaluate(() => window.PrintLabPage.ready); await openCard(page);
      const again = await headBox(page); assert(again.shown && again.text === m.text && !again.asks, "after a reload the header is not the same: " + again.text);
      await all(" after a reload");
      // no link holds it: neither that of the job nor that of a made file that is looked at
      const copy = async () => { await page.click("#copy-link"); await page.waitForTimeout(200); return page.evaluate(() => ({ url: document.getElementById("link").hidden ? "" : document.getElementById("link").value, here: location.href, says: document.getElementById("copy-state").textContent })); };
      const bare = (u) => Buffer.from((/script=([^&]*)/.exec(u) || ["", ""])[1].replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8") + decodeURIComponent(u);
      let c = await copy(); assert(c.url && !/PiezoSettlingTime 15|GalvoAcceleration 1\.25|header|real/.test(bare(c.url)), "the link of the job holds the header: " + c.url);
      await page.click("#real-print [data-do=look]"); await page.waitForFunction(() => window.PrintLabPage.state.look); await page.evaluate(() => window.PrintLabPage.real.settle());
      c = await copy(); assert(!c.url && !/GalvoAcceleration 1\.25/.test(bare(c.here)) && /No link of this one/.test(c.says), "a link with the header can be copied: " + JSON.stringify(c));
      await page.click("#look-back"); await page.waitForFunction(() => document.getElementById("look-box").hidden); await page.evaluate(() => window.PrintLabPage.real.settle());
      await openCard(page); await page.click("#real-head-off"); await page.waitForTimeout(200); m = await headBox(page);
      assert(!m.shown && m.asks && !/"real"/.test(m.kept) && !/GalvoAcceleration/.test(m.kept) && await page.evaluate(() => document.activeElement.id === "real-paste-word"), "one click does not remove the header, or the focus is lost: " + JSON.stringify(m));
      const f = await download(page, "#real-print [data-do=save]"); assert(f.text === before.text && f.name === before.name, "without the header the file is not the one of before");
      await ctx.close(); assert(!errs.length, errs.join("\n"));
    });
    await check("print it for real with the header of an own job: 0 asks whether that job was for oil; only the scan mode of the file is called taken; what the header sets is not said to be missing in the file", async () => {
      const { ctx, page, errs } = await open(browser, { hash: "#script=" + b64("InvertZAxis 1\nGalvoScanMode\nContinuousMode\nPointDistance 50\nUpdateRate 900\nLaserPower 50\nScanSpeed 10000\nFindInterfaceAt 0.5\n0 0 0.2\n6 0 0.2\nWrite\n0 0 0.5\n6 0 0.5\nWrite\n") + "&objective=63x-dill&resist=ip-dip" });
      await page.evaluate(() => window.PrintLabPage.run({ play: false })); await openCard(page);
      const checks = () => page.evaluate(() => document.getElementById("real-checks").textContent);
      assert(/PointDistance, UpdateRate/.test(await checks()), "the job is expected to have lines that the lab does not use");
      await pasteHeader(page, "InvertZAxis 0\nPiezoScanMode\nPulsedMode\nPointDistance 100\nUpdateRate 1000\n"); await page.evaluate(() => window.PrintLabPage.real.settle());
      const m = await headBox(page), c = await checks(), f = await download(page, "#real-print [data-do=save]"); fits(f, "the print file", 0);
      assert(/Did that job print with oil\? Then choose the oil objective/.test(m.note) && /\(was that an oil job\?\)\. /.test(c) && !/\?\./.test(c + await page.evaluate(() => document.getElementById("real-print").textContent)) && /OIL IMMERSION/.test(f.text), "nobody asks whether the header is from an oil job: " + m.note);
      assert(/Taken: InvertZAxis 0, PointDistance 100, UpdateRate 1000\. Changed, .*PiezoScanMode \(the mode is that of the job\), PulsedMode \(the mode is that of the job\)/.test(m.text) && /^GalvoScanMode\r$/m.test(f.text) && !/^P(iezoScan|ulsed)Mode/m.test(f.text), "the card names a mode that the file does not have: " + m.text);
      assert(!/not in the print file/.test(c) && /^PointDistance 100\r$/m.test(f.text), "the checks say that PointDistance is not in the file: " + c);
      await ctx.close(); assert(!errs.length, errs.join("\n"));
    });
    await check("print it for real: where the script is offered in place of a file, and after it was saved, the page says that the answer for the machine and the pasted header are not in it", async () => {
      const { ctx, page, errs } = await open(browser, { hash: "#script=" + b64("InvertZAxis 1\nGalvoScanMode\nContinuousMode\nLaserPower 50\nScanSpeed 10000\nFindInterfaceAt 0.5\nvar $z = 0\nfor $z = 0 to 60 step 0.5\n0 0 $z\n6 0 $z\nWrite\nend\n") + "&objective=63x-dill&resist=ip-dip" });
      await page.evaluate(() => window.PrintLabPage.run({ play: false })); await openCard(page);
      const off = () => page.evaluate(() => document.querySelector("#real-print .lab-real-off").textContent), saved = async (sel) => { const f = await download(page, sel); return { f, says: await page.evaluate(() => document.getElementById("save-state").textContent) }; };
      let s = await saved("#save-script"); assert(!/saved as it stands/.test(s.says), "a script that fits is spoken of: " + s.says);
      await page.check("input[name=real-z][value='0']"); await page.waitForTimeout(300);
      const o = await off(); assert(/Too tall for InvertZAxis 0/.test(o) && /still works\. The script is saved as it stands: it says InvertZAxis 1, and your answer for the machine is 0\. Do not print it as it is on that machine\./.test(o), "the way out does not say what it leads to: " + o);
      s = await saved("#real-print .lab-real-off button"); assert(/^InvertZAxis 1\r$/m.test(s.f.text) && /it says InvertZAxis 1, and your answer for the machine is 0\./.test(s.says), "after the save: " + s.says);
      await page.check("input[name=real-z][value='1']"); await pasteHeader(page, "InvertZAxis 1\nGalvoScanMode\n"); s = await saved("#save-script");
      assert(/it says InvertZAxis 1; your pasted header is not in it\.$/.test(s.says), "with a pasted header: " + s.says);
      await ctx.close(); assert(!errs.length, errs.join("\n"));
    });
    await check("print it for real with the header of an own job: without InvertZAxis the question stays; rubbish is refused; a dip-in header with an oil objective gives no file and says why", async () => {
      const { ctx, page, errs } = await open(browser, { hash: "#lesson=line" });
      await runIn(page, "line", L.lessons.find((l) => l.id === "line").solution);
      for (const t of ["", "Dear all,\nthe report is attached.\n", "0 0 0\n1 0 0\nWrite\n"]) { await pasteHeader(page, t); const m = await headBox(page); assert(!m.shown && m.open && m.said && m.field === t && await page.evaluate(() => document.activeElement.id === "real-header" && document.activeElement.getAttribute("aria-invalid") === "true"), "a text without a setting is not refused in words: " + JSON.stringify(m)); }
      await page.check("input[name=real-z][value='0']");
      await pasteHeader(page, "GalvoScanMode\nContinuousMode\nGalvoAcceleration 1\n"); let m = await headBox(page);
      assert(m.shown && m.asks && !m.said && await page.evaluate(() => document.querySelector("input[name=real-z]:checked").value) === "0", "a header without InvertZAxis takes the question away: " + JSON.stringify(m));
      let f = await download(page, "#real-print [data-do=save]"); fits(f, "the print file", 0); assert(/^GalvoAcceleration 1\r$/m.test(f.text) && !/^PiezoSettlingTime/m.test(f.text), "the header is not in the file");
      await page.click("#real-paste summary"); await page.fill("#real-header", "InvertZAxis 1\nGalvoScanMode\nContinuousMode\nGalvoAcceleration 2\n"); await page.click("#real-header-use"); await page.waitForTimeout(200);
      assert(/was made for InvertZAxis 0/.test(await said(page, "real-print")), "another header leaves the saved file as good");
      fits(await download(page, "#real-print [data-do=save]"), "the print file with the second header", 1);
      await pasteHeader(page, "InvertZAxis 1\nGalvoAcceleration 3\n"); assert(/was made with another header/.test(await said(page, "real-print")), "a header with other values leaves the saved file as good: " + await said(page, "real-print"));
      await page.evaluate(() => window.PrintLabPage.openFree("InvertZAxis 0\nLaserPower 50\nScanSpeed 10000\nFindInterfaceAt 0.2\n-3 0 0.3\n3 0 0.3\nWrite\n", { objective: "63x", resist: "ip-dip" })); await page.evaluate(() => window.PrintLabPage.real.settle());
      const oil = await page.evaluate(() => ({ off: ["series", "print"].map((k) => document.querySelector("#real-" + k + " [data-make]").disabled), stop: (document.querySelector("#real-checks li[data-level=error]") || {}).textContent || "", note: document.getElementById("real-z-note").textContent }));
      assert(oil.off.every(Boolean) && /header/.test(oil.stop) && /no file is made/.test(oil.note), "a dip-in header with oil immersion: " + JSON.stringify(oil));
      let saved = false; page.on("download", () => { saved = true; });
      if (!await page.evaluate(() => document.querySelector("#real-ladder [data-do=save]").disabled)) { await page.click("#real-ladder [data-do=save]"); await page.waitForTimeout(500); assert(!saved && /header/.test(await said(page, "real-ladder")), "the ladder: " + await said(page, "real-ladder")); }
      await page.click("#real-head-off"); await page.waitForTimeout(300); f = await download(page, "#real-print [data-do=save]"); fits(f, "the print file for oil immersion", 0);
      await ctx.close(); assert(!errs.length, errs.join("\n"));
    });
    for (const [width, scheme] of [[390, "light"], [1280, "dark"]]) await check("print it for real with the header of an own job at " + width + " px, " + scheme + ": paste, use and remove with the keyboard alone, in sight, nothing scrolls sideways", async () => {
      const { ctx, page, errs } = await open(browser, { width, scheme, height: 844, hash: "#lesson=curves" });
      await openCard(page); await page.focus("#real-paste-word"); await page.keyboard.press("Enter"); await page.keyboard.press("Tab");
      const at = () => page.evaluate(() => { const a = document.activeElement, r = a.getBoundingClientRect(); return { id: a.id, seen: r.bottom > 0 && r.top < innerHeight, h: r.height, over: document.documentElement.scrollWidth - document.documentElement.clientWidth }; });
      assert((await at()).id === "real-header", "Tab does not lead from the line into the field: " + JSON.stringify(await at()));
      await page.keyboard.insertText(OWN.replace(/\r/g, "") + "GalvoSettlingTime 2\n".repeat(3)); await page.keyboard.press("Tab");
      let a = await at(); assert(a.id === "real-header-use" && a.h >= (width < 500 ? 40 : 32) && a.over <= 0, "the button: " + JSON.stringify(a));
      if (SHOTS) await page.locator(".lab-real-machine").screenshot({ path: path.join(SHOTS, "lab-header-paste-" + width + "-" + scheme + ".png") });
      await page.keyboard.press("Enter"); await page.waitForTimeout(300); a = await at();
      assert(a.id === "real-head" && a.seen && a.over <= 0, "after the click the focus is not on what was taken: " + JSON.stringify(a));
      if (SHOTS) await page.locator(".lab-real-machine").screenshot({ path: path.join(SHOTS, "lab-header-used-" + width + "-" + scheme + ".png") });
      await page.keyboard.press("Tab"); a = await at(); assert(a.id === "real-head-off" && a.seen && a.h >= (width < 500 ? 36 : 28), "the button that removes it: " + JSON.stringify(a));
      await page.keyboard.press("Enter"); await page.waitForTimeout(200); a = await at();
      assert(a.id === "real-paste-word" && a.seen && await page.evaluate(() => document.getElementById("real-head").hidden && !window.PrintLabPage.state.real.header), "the header is not removed: " + JSON.stringify(a));
      await ctx.close(); assert(!errs.length, errs.join("\n"));
    });
    for (const [width, scheme] of [[1280, "light"], [390, "dark"]]) {
      await check("print it for real at " + width + " px, " + scheme + ": with the keyboard alone, nothing scrolls sideways, and no request leaves the page", async () => {
        const { ctx, page, errs } = await open(browser, { width, scheme, height: 844, hash: "#lesson=curves" });
        const sent = []; page.on("request", (r) => { if (!/^(file|blob|data):/.test(r.url())) sent.push(r.url()); });
        await page.focus("#to-real"); await page.keyboard.press("Enter");
        const at = () => page.evaluate(() => { const a = document.activeElement; return a.id || (a.dataset.make ? a.dataset.make + "-" + a.dataset.do : a.name || a.getAttribute("aria-label") || a.tagName + " " + a.textContent.slice(0, 30)); });
        assert(/SUMMARY Print it for real/.test(await at()), "the way to the card does not end on the card: " + await at());
        await page.keyboard.press("Enter"); assert(!await page.evaluate(() => document.getElementById("real-box").open), "Enter does not close the card");
        await page.keyboard.press("Space"); assert(await page.evaluate(() => document.getElementById("real-box").open), "Space does not open the card");
        await page.waitForTimeout(200);
        const seen = [];
        for (let i = 0; i < 24 && !seen.includes("real-developed"); i++) { await page.keyboard.press("Tab"); seen.push(await at()); }
        for (const w of ["real-z", "ladder-save", "ladder-look", "real-to-calib", "series-save", "series-look", "print-save", "print-look", "real-developed"]) assert(seen.includes(w), "Tab does not reach " + w + ": " + seen.join(", "));
        const nameless = await page.evaluate(() => [...document.querySelectorAll("#real button,#real input,#real summary,#look-box button,#save-script")].filter((n) => !((n.labels && n.labels.length) || n.getAttribute("aria-label") || n.textContent.trim())).map((n) => n.outerHTML.slice(0, 80)));
        assert(!nameless.length, "controls without a name: " + nameless.join(" | "));
        await page.focus("#real-ladder [data-do=save]");
        const [d] = await Promise.all([page.waitForEvent("download"), page.keyboard.press("Enter")]);
        assert(NAME.test(d.suggestedFilename()), "the file is called " + d.suggestedFilename());
        await page.evaluate(() => document.querySelectorAll("#real details").forEach((q) => { q.open = true; }));
        await page.waitForTimeout(200);
        const m = await page.evaluate(() => ({ over: document.documentElement.scrollWidth - document.documentElement.clientWidth, wide: [...document.querySelectorAll("#real *")].filter((n) => n.getClientRects().length && !n.closest("pre") && n.getBoundingClientRect().right > document.documentElement.clientWidth + 1).length,
          low: Math.min(...[...document.querySelectorAll(".lab-real-go button")].map((b) => b.getBoundingClientRect().height)) }));
        if (SHOTS) await page.locator("#real").screenshot({ path: path.join(SHOTS, "lab-real-" + width + "-" + scheme + ".png") });
        await page.focus("#real-print [data-do=look]"); await page.keyboard.press("Enter");
        await page.waitForFunction(() => document.activeElement.id === "look-back"); await page.evaluate(() => window.PrintLabPage.real.settle());
        const line = await page.evaluate(() => { const r = document.getElementById("look-box").getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; });
        await page.keyboard.press("Enter"); await page.waitForFunction(() => document.getElementById("look-box").hidden);
        await ctx.close();
        assert(m.over <= 0 && m.wide === 0, "the open card is wider than the page: " + JSON.stringify(m));
        assert(m.low >= (width < 500 ? 40 : 32), "the buttons are only " + m.low + " px high");
        assert(line, "the line that says what is looked at is not in sight");
        assert(!sent.length, "requests left the page: " + sent.join(", "));
        assert(!errs.length, errs.join("\n"));
      });
    }
  } finally { await browser.close(); }
}

/* ---- 3. the repository's own checks ---- */
function repoChecks() {
  // The files of the page and its checks are read by strangers: a number that a working paper gave to a finding or to
  // a decision means nothing to them, nor does a word about who asked for what.
  const text = (...p) => fs.readFileSync(path.join(ROOT, ...p), "utf8"), own = text("tools", "lab", "test-lab.js"), from = own.indexOf("\n/* ---- 2. the page ---- */\n");
  const NUMBER = /\((?:[A-Z]{1,3}-?\d{1,2}(?:, |\)))+|\b(?:RJ|PIC|OW|RG|LB|CN|CR|LT2?|ST)-\d{1,2}\b|\bthe (?:owner|audit|reviewer)\b/, hits = [];
  [["lab/index.html", text("lab", "index.html")], ["assets/lab/lab.js", text("assets", "lab", "lab.js")], ["assets/lab/lab.css", text("assets", "lab", "lab.css")], ["tools/qa/test-mobile.js", text("tools", "qa", "test-mobile.js")], ["tools/lab/test-lab.js", own.slice(from)]]
    .forEach(([name, t]) => t.split("\n").forEach((l, i) => { if (NUMBER.test(l) && !/const NUMBER = /.test(l)) hits.push(name + (from > 0 && name === "tools/lab/test-lab.js" ? ", line " + (i + own.slice(0, from).split("\n").length) : ", line " + (i + 1)) + ": " + l.trim().slice(0, 120)); }));
  if (from > 0 && !hits.length) ok("the files of the page and its checks cite no number of a working paper"); else bad("the files of the page and its checks cite no number of a working paper", hits.slice(0, 6).join("\n") || "the part of the page is no longer headed as it was: adapt this test");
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
  if (ONLY === null) { nodeChecks(); waveguideChecks(); baseChecks(); }
  try { await pageChecks(); } catch (e) { bad("the page tests could not run", (e && e.stack) || e); }
  if (ONLY === null) repoChecks();
  if (SHOTS) console.log("pictures: " + SHOTS);
  console.log(passed + " passed, " + failed + " failed");
  process.exit(failed ? 1 : 0);
})();
