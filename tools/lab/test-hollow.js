// node tools/lab/test-hollow.js [--quick] [--browser]
// Tests of the block with open channels (assets/lab/channels.js): is it really hollow?
//
//  1. the design: numbers of the paper, numbering, neighbours, ranges, the script against the design;
//  2. the simulator: for the paper's two sets and for parameters at the ends of the stated ranges
//     the GWL job is printed (GWL.run, PrintSim.plan, PrintSim.field) and developed, and the net
//     dose is searched: every channel open at both ends, no way from one channel to another or
//     out through a wall, one piece that stands on the glass, no bubble in the polymer, the radius
//     within the stated tolerance;
//  3. an independent look at some points: the axis of every channel is empty all the way, the
//     middle of every wall is hard all the way (without DLWChannels.check);
//  4. the check itself: a plug, a hole in a wall and a loose piece are found;
//  5. the drawn shape passes the same check as the simulated one;
//  6. with --browser: the 3D view (choose, fill, cut away, dispose) from file://;
//  7. the channel search of the lessons (tools.hollow, tools.feet and tools.rooms of
//     assets/lab/waveguide-lessons.js): its budget of samples, and what counts as a way out for a liquid.
// Final line: "N passed, 0 failed".
"use strict";
const path = require("path");
const ROOT = path.resolve(__dirname, "..", "..");
const C = require(path.join(ROOT, "assets", "lab", "channels.js"));
const GWL = require(path.join(ROOT, "assets", "lab", "gwl.js"));
const FACTS = require(path.join(ROOT, "data", "facts.json")).papers;
const QUICK = process.argv.includes("--quick"), BROWSER = process.argv.includes("--browser");

let passed = 0, failed = 0;
function ok(cond, name, extra) {
  if (cond) passed++; else failed++;
  console.log((cond ? "ok      " : "FAILED  ") + name + (extra === undefined ? "" : "   " + (typeof extra === "string" ? extra : JSON.stringify(extra))));
}
const near = (a, b, tol) => Math.abs(a - b) <= tol;

/* ---- 1. the design */
{
  const paper = FACTS.find((p) => p.id === C.source.paper);
  ok(paper && paper.doi.toLowerCase() === C.source.doi, "the source is the paper of data/facts.json", C.source.doi);
  [["weak", /weak-modulation/], ["strong", /strong-modulation/]].forEach(([key, has]) => {
    const s = C.sets[key], st = paper.structures.find((q) => has.test(q.name)), v = st.dimensions[0].value, num = (n) => +v.match(new RegExp("(?:^|[ ,])" + n + " = ([\\d.]+)"))[1];
    ok(num("a") === s.spacing && num("R") === s.helixRadius && num("Z") === s.helixPitch && num("r") === s.radius, key + " set: the numbers of the paper", v);
    ok(st.dimensions.some((d) => d.value === s.turns + "Z"), key + " set: the real height in pitches", s.turns + "Z");
  });
  const d = C.design();
  ok(d.count === 12 && d.channels.every((c, i) => c.number === i + 1) && d.channels[1].x > d.channels[0].x && d.channels[4].y > d.channels[0].y, "numbers run along x, then row by row");
  const nn = [];
  d.channels.forEach((a) => a.neighbours.forEach((n) => { const b = d.channels[n - 1]; nn.push(Math.hypot(a.x - b.x, a.y - b.y)); }));
  ok(nn.length && nn.every((v) => near(v, d.params.spacing, 1e-9)) && d.channels.every((c) => c.neighbours.length <= 3) && d.channels.some((c) => c.neighbours.length === 3), "honeycomb: neighbours one spacing away, at most three");
  ok(d.channels.every((a) => d.channels.every((b) => a === b || Math.hypot(a.x - b.x, a.y - b.y) > d.params.spacing - 1e-9)), "no two channels nearer than the spacing");
  ok(C.design({ set: "strong", radius: 0.6 }).problems.length > 0 && C.design({ height: 40 }).problems.length > 0 && d.ok, "a design outside the tested ranges says so");
  const text = C.script();
  ok(["spacing", "radius", "height", "cols", "rows", "helixR", "pitch"].every((v) => new RegExp("^var \\$" + v + " = ", "m").test(text)), "the script has its numbers as $variables");
  // the outline and the rings of the script lie where the design says
  const run = GWL.run(text, { machine: { referencePowerMw: 50, fieldDiameter: 200, configuration: "dip-in" } });
  const rings = run.events.filter((e) => e.type === "path" && e.points.length === 25), layers = rings.length / d.count;
  let worst = 0;
  rings.forEach((e, i) => {
    const q = d.channels[i % d.count], c = q.at(e.points[0][2]), x = (e.points[0][0] + e.points[12][0]) / 2, y = (e.points[6][1] + e.points[18][1]) / 2;
    worst = Math.max(worst, Math.hypot(x - c[0], y - c[1]));
  });
  ok(run.ok && !run.problems.some((p) => p.level === "error") && layers === Math.round(d.params.height / d.params.slice) && worst < 1e-4, "the script writes channel n where the design has it, in every layer", { rings: rings.length, worst });
  const edited = GWL.run(text.replace("var $rows = 3", "var $rows = 2").replace("var $helixR = 0.36", "var $helixR = 0"), { machine: { referencePowerMw: 50, fieldDiameter: 200, configuration: "dip-in" } });
  ok(edited.ok && edited.events.filter((e) => e.type === "path" && e.points.length === 25).length === 8 * layers, "changing a $variable in the script changes the block");
}

/* ---- 2. the simulator */
const TOL = { min: 0.035, mean: 0.015, max: 0.035 };       // µm, between the stated and the printed radius of a channel
const cases = [
  ["the default block: weak set", {}],
  ["strong set", { set: "strong" }],
  ["straight channels", { helix: false, cols: 3, rows: 2 }],
  ["one row, low", { rows: 1, cols: 2, height: 2 }],
  ["fine channels", { radius: 0.3, cols: 3, rows: 2 }],
  ["wide channels, wide spacing", { radius: 0.8, spacing: 3, cols: 3, rows: 2, height: 3 }],
  ["thinnest wall", { radius: 0.5, spacing: 1.4, cols: 3, rows: 2 }],
  ["largest helix, shortest pitch", { helixRadius: 1, helixPitch: 40, cols: 3, rows: 2 }],
  ["lowest power", { power: 46, cols: 3, rows: 2, height: 3 }],
  ["highest power", { power: 52, cols: 3, rows: 2, height: 3 }],
  ["low grid", { gridHeight: 1.2, cols: 3, rows: 2, height: 3 }],
  ["high grid", { gridHeight: 3, cols: 3, rows: 2, height: 3 }],
  ["tall block", { height: 12, cols: 3, rows: 2 }],
  ["five columns", { cols: 5, rows: 4, height: 2 }],
  ["the largest block", { cols: 6, rows: 4, height: 3 }],
];
let kept = null;
(QUICK ? cases.slice(0, 2) : cases).forEach(([name, params]) => {
  const d = C.design(params), s = C.simulate(d, { cell: 0.07 });
  s.field.addUntil(Infinity, Infinity);
  const dev = s.develop(), r = C.check(d, s.field), rad = d.params.radius, f3 = (v) => v.toFixed(3);
  if (!kept) kept = { d, s };
  ok(d.ok, name + ": inside the stated ranges", d.problems.join("; "));
  ok(r.channels.length === d.count && r.open, name + ": all " + d.count + " channels open from end to end");
  ok(r.closed, name + ": no way through a wall");
  ok(r.onePiece && dev.stats.washedParts === 0 && dev.stats.keptVolume > 0, name + ": one piece, standing on the glass", dev.stats.keptVolume.toFixed(0) + " µm³");
  ok(r.voids === 0 && s.job.counts.over === 0 && s.job.counts.under === 0, name + ": no bubble in the polymer, no line too weak or too strong", r.voids.toFixed(3));
  ok(r.radius.min > rad - TOL.min && r.radius.max < rad + TOL.max && near(r.radius.mean, rad, TOL.mean), name + ": radius " + rad + " µm printed", [r.radius.min, r.radius.mean, r.radius.max].map(f3).join(" / "));
});

/* ---- 3. an independent look at the field */
{
  const { d, s } = kept, f = s.field, z0 = d.block[0][2], z1 = d.block[1][2];
  let axis = 0, wall = Infinity, n = 0;
  for (let z = z0 - 0.1; z <= z1 + 0.3; z += 0.05) d.channels.forEach((c) => { const q = c.at(z); axis = Math.max(axis, f.sample(q[0], q[1], z)); });
  for (let z = z0 + 0.1; z <= z1 - 0.1; z += 0.05) d.channels.forEach((a) => a.neighbours.forEach((m) => {
    const p = a.at(z), q = d.channels[m - 1].at(z); wall = Math.min(wall, f.sample((p[0] + q[0]) / 2, (p[1] + q[1]) / 2, z)); n++;
  }));
  ok(axis < 0.5, "the net dose on the axis of every channel stays far below what hardens (1)", axis.toFixed(3));
  ok(wall >= 1, "the net dose in the middle of every wall reaches what hardens at every height", wall.toFixed(2) + " in " + n + " places");
}

/* ---- 4. the check finds what is wrong */
{
  const d = C.design({ cols: 2, rows: 2, height: 3 }), good = C.drawn(d), P = good.dims;
  const paint = (lo, hi, v) => {
    const f = { data: Float32Array.from(good.data), dims: P, box: good.box, cell: good.cell };
    for (let k = 0; k < P[2]; k++) for (let j = 0; j < P[1]; j++) for (let i = 0; i < P[0]; i++) {
      const q = [i, j, k].map((m, a) => good.box[0][a] + m * good.cell[a]);
      if (q.every((w, a) => w >= lo[a] && w <= hi[a])) f.data[i + P[0] * (j + P[1] * k)] = v;
    }
    return C.check(d, f);
  };
  const c = d.channels[1].at(3), e = d.channels[0].at(3);
  ok(C.check(d, good).ok, "the drawn block passes the check");
  const plug = paint([c[0] - 0.5, c[1] - 0.5, 2.9], [c[0] + 0.5, c[1] + 0.5, 3.2], 2);
  ok(!plug.ok && !plug.channels[1].open && plug.channels[0].open, "a plug in channel 2 is found, and only there");
  const under = paint([c[0] - 0.6, c[1] - 0.6, 1.0], [c[0] + 0.6, c[1] + 0.6, 1.7], 2);
  ok(!under.channels[1].bottom && under.channels[1].top, "a closed lower end is found");
  const hole = paint([Math.min(c[0], e[0]), Math.min(c[1], e[1]) - 0.1, 3], [Math.max(c[0], e[0]), Math.max(c[1], e[1]) + 0.1, 3.3], 0);
  ok(!hole.closed, "a hole in the wall between channels 1 and 2 is found");
  const loose = paint([c[0] - 0.1, c[1] - 0.1, 3], [c[0] + 0.1, c[1] + 0.1, 3.3], 2);
  ok(loose.parts === 2 && !loose.onePiece, "a loose piece is found");
  const bubble = paint([d.block[1][0] - 0.4, 0, 3], [d.block[1][0] - 0.2, 0.2, 3.3], 0);
  ok(bubble.voids > 0 && !bubble.ok, "a bubble in the polymer is found");
}

/* ---- 5. the drawn shape */
[["weak", {}], ["strong", { set: "strong" }]].forEach(([name, params]) => {
  const d = C.design(params), r = C.check(d, C.drawn(d));
  ok(r.ok && near(r.radius.mean, d.params.radius, 0.005), "drawn shape, " + name + " set: open, closed, one piece", r.radius.mean.toFixed(3));
});

/* ---- 7. the channel search of the lessons: the budget, and what counts as a way out */
{
  const L = require(path.join(ROOT, "assets", "lab", "lessons.js")), T = L.tools;
  const les = (id) => L.lessons.find((q) => q.id === id), sol = (id) => L.study(les(id).solution, les(id).machine);
  const vary = (id, a, b) => {
    const s = les(id).solution;
    if (!s.includes(a)) throw new Error("the solution of " + id + " no longer contains " + JSON.stringify(a) + ": adapt this test");
    return L.study(s.split(a).join(b), les(id).machine);
  };
  const line = (id, st, i) => L.grade(les(id), st).steps[i].text, own = (id, st, i) => les(id).check(st)[i].text;
  const wall = (len, high) => L.study("InvertZAxis 1\nFindInterfaceAt 0\nLaserPower 50\nScanSpeed 10000\nvar $y = 0\nvar $z = 0\nfor $z = 0.2 to " + high + " step 0.3\n  for $y = -4 to 4.1 step 0.5\n    -" + len + " $y $z\n    " + len + " $y $z\n    Write\n  end\nend\n", les("wg-channel").machine);

  // 7a. the budget. The search takes a cut every 0.1 µm of height with a sample every 0.04 µm
  ok(T.hollowBudget === 8e6 && typeof T.hollowCost === "function", "lessons: the channel search stops at 8 million samples", T.hollowBudget);
  let most = 0, who = "", off = 0, slow = 0;
  ["wg-channel", "wg-block", "wg-select", "feet", "wg-twobase"].forEach((id) => {
    const s = sol(id), f = s.field, old = f.sample, cost = T.hollowCost(s); let n = 0;
    f.sample = function () { n++; return old.apply(this, arguments); };
    const t = Date.now(), h = T.hollow(s, { ways: false }); slow = Math.max(slow, Date.now() - t);
    f.sample = old;
    if (cost > most) { most = cost; who = id; }
    off = Math.max(off, Math.abs(n - cost) / cost);
    ok(!!h && h.ref.step === 0.04 && !s._hollowSkipped, id + ": below the budget the search is done, with a sample every 0.04 µm", (cost / 1e6).toFixed(2) + " million samples, " + n + " counted");
  });
  ok(off < 0.05, "lessons: hollowCost says how many samples the search really takes", "largest difference " + (100 * off).toFixed(1) + " %");
  ok(most > 1e6 && most < T.hollowBudget / 2, "lessons: the largest stored solution needs less than half the budget", who + ": " + (most / 1e6).toFixed(2) + " million, slowest search " + slow + " ms");
  if (!QUICK) {
    let top = 0, which = "";
    L.lessons.map((q) => [q.id, q.solution, q.machine]).concat(L.examples.filter((x) => x.script).map((x) => ["example " + x.id, x.script, { objective: x.objective, resist: x.resist }])).forEach(([name, script, machine]) => {
      const c = T.hollowCost(L.study(script, machine)); if (c > top) { top = c; which = name; }
    });
    ok(top < 0.6 * T.hollowBudget, "lessons: no solution and no example of the lab comes near the budget", which + ": " + (top / 1e6).toFixed(2) + " million");
  }
  {
    // a wall 160 µm long: the kind of job that froze the page for seconds
    const s = wall(80, 18), t = Date.now(), h = T.hollow(s), ms = Date.now() - t, k = s._hollowSkipped;
    ok(h === null && ms < 100 && k && k.samples === T.hollowCost(s) && k.samples > 20 * T.hollowBudget && k.budget === T.hollowBudget, "lessons: above the budget hollow() answers null at once, and the study says why", (k ? (k.samples / 1e6).toFixed(0) : "?") + " million samples, " + ms + " ms");
    ok(T.rooms(s) === null, "lessons: rooms() gives null for the same job");
    const said = ["wg-channel", "wg-block", "wg-select", "wg-twobase"].map((id) => own(id, s, 0));
    ok(said.every((t2) => /too large for the channel search of this page: \d+ million samples, and it stops at 8\. That is a limit of the page; the lesson needs only a small block\)$/.test(t2)), "lessons: every check that needs the search says that the print is too large for it", said[0]);
    // the dose field of the page cannot follow the lines of this wall either: then the page does not judge the list at all
    const g = L.grade(les("wg-channel"), s);
    ok(g.judged === false && g.reason === "coarse" && /\(not judged: /.test(g.steps[0].text) && !g.steps.some((q) => q.ok), "lessons: the list of the wall is not judged, with the reason", g.steps[0].text);
    // a job just below the budget is still searched, and in a time the page can wait for
    const near8 = wall(13, 4), c = T.hollowCost(near8), t3 = Date.now(), h8 = T.hollow(near8), ms8 = Date.now() - t3;
    ok(c > 0.75 * T.hollowBudget && c < T.hollowBudget && h8 !== null && ms8 < 5000, "lessons: just below the budget the search is still done", (c / 1e6).toFixed(2) + " million samples, " + ms8 + " ms");
    // the budget of one call
    ok(T.hollow(sol("wg-channel"), { budget: 1000 }) === null && T.hollow(sol("wg-channel")).channels.length === 1, "lessons: a call can set a budget of its own");
  }

  // 7b. a way out counts when a ball of 0.3 µm passes it: in hollow(), feet() and rooms() alike
  ok(T.room === 0.3, "lessons: a way out for a liquid is at least 0.3 µm wide and high", T.room);
  {
    const ends = (v) => T.hollow(vary("wg-block", "var $feet = 1.6", "var $feet = " + v)).channels.map((c) => [c.down, c.room]);
    const good = T.hollow(sol("wg-block")).channels.map((c) => [c.down, c.room]), low = ends("0.3"), mid = ends("0.4"), enough = ends("0.5");
    ok(good.length === 4 && good.every((c) => c[0] === "open" && c[1] === T.room), "wg-block: under feet of 1.6 µm every lower end is open, with room for 0.3 µm", JSON.stringify(good));
    ok(low.length === 4 && low.every((c) => c[0] === "tight" && c[1] >= 0.05 && c[1] <= 0.2 + 1e-9), "wg-block: under feet of 0.3 µm every lower end is tight, and the room is measured", JSON.stringify(low));
    ok(mid.every((c) => c[0] === "tight" && c[1] < T.room) && enough.every((c) => c[0] === "open"), "wg-block: feet of 0.4 µm are still too low, feet of 0.5 µm are enough", JSON.stringify(mid.map((c) => c[1])));
    const st = vary("wg-block", "var $feet = 1.6", "var $feet = 0.3"), g = L.grade(les("wg-block"), st);
    ok(!g.pass && /way out at least 0\.3 µm wide and high \(now channels 1, 2, 3, 4: the way out under the block is only about 0\.1\d? µm wide or high\)$/.test(g.steps[1].text), "wg-block: the check fails a slit of 0.1 µm and prints what it measured", g.steps[1].text);
    ok(L.grade(les("wg-block"), sol("wg-block")).pass && /^Every channel is open below, with a way out at least 0\.3 µm wide and high$/.test(line("wg-block", sol("wg-block"), 1)), "wg-block: the stored solution passes");
  }
  {
    const f = (v) => T.feet(vary("feet", "$gap = 0.7\n", "$gap = " + v + "\n")), a = f("0.3"), b = f("0.4"), c = f("0.5"), d = T.feet(sol("feet"));
    ok(d.ways === 6 && d.slits.length === 0 && d.shut < 0.01 && d.gap.lo >= T.room, "feet: six gaps of the solution count as ways out", d.gap.lo.toFixed(2) + " to " + d.gap.hi.toFixed(2) + " µm wide");
    ok(a.ways === 0 && a.slits.length === 6 && a.gap.hi < T.room && a.shut > 20 && b.ways === 0 && b.slits.length === 6, "feet: gaps of 0.2 µm do not count, and the room under the block is shut", a.gap.hi.toFixed(2) + " µm wide, " + a.shut.toFixed(0) + " µm³ shut in");
    ok(c.ways === 6 && c.slits.length === 0 && c.gap.lo >= T.room && c.shut < 0.01, "feet: gaps of 0.3 µm and more count", c.gap.lo.toFixed(2) + " µm wide");
    // gaps that exist only in the lowest layer of the ring: wide enough, but too low
    const flat = vary("feet", "      set $arc = $to - $from\n", "      if $z > 0.2\n        set $from = $k * $turn\n        set $to = ($k + 1) * $turn\n      end\n      set $arc = $to - $from\n"), q = T.feet(flat), g = L.grade(les("feet"), flat);
    ok(q.ways === 0 && q.slits.length === 6 && q.high.hi < T.room && q.gap.lo >= T.room && q.shut > 20, "feet: gaps only in the lowest layer are wide enough but too low", q.high.hi.toFixed(2) + " µm high");
    ok(!g.steps[1].ok && !g.steps[3].ok && /none that counts/.test(g.steps[1].text) && /No liquid is shut in \(now about \d+ µm³: the room under the block has no way out that is wide and high enough\)/.test(g.steps[3].text), "feet: the lines on the ways out and on the liquid that is shut in agree", g.steps[3].text);
  }
  {
    const r = (v) => T.rooms(vary("wg-twobase", "    if $xi < $open\n", "    if $xi < $open and $z < " + v + "\n")), flat = r("0.3"), two = r("0.5"), d = T.rooms(sol("wg-twobase"));
    const sorted = (q) => q.channels.map((c) => c.from.join("")).sort().join();
    ok(d.openings.length === 2 && sorted(d) === "0,0,1,1" && d.openings.every((o) => o.high >= 1 && o.wide >= 1.2), "wg-twobase: two openings, each leads to two channels", d.openings.map((o) => o.wide.toFixed(1) + " × " + o.high.toFixed(1)).join(", "));
    ok(flat.openings.length === 0 && flat.low === 2 && flat.channels.every((c) => !c.from.length), "wg-twobase: openings only in the lowest layer are lower than 0.3 µm and do not count", "low: " + flat.low);
    ok(two.openings.length === 2 && two.openings.every((o) => o.high >= T.room) && sorted(two) === "0,0,1,1", "wg-twobase: openings two layers high count", two.openings.map((o) => o.high.toFixed(1)).join(", "));
  }
}

/* ---- 6. the view */
async function browser() {
  const { chromium } = require("playwright"), url = require("url");
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 900, height: 700 } }), errs = [];
  p.on("pageerror", (e) => errs.push(String(e))); p.on("console", (m) => { if (m.type() === "error") errs.push(m.text()); });
  await p.goto(url.pathToFileURL(path.join(ROOT, "modules", "_template", "index.html")).href);
  await p.setContent('<div class="animation"><canvas id="c" style="height:420px"></canvas><div class="controls" id="k"></div></div>');
  for (const f of ["common.js", "stage3d.js", "lab/gwl.js", "lab/sim.js", "lab/channels.js"]) await p.addScriptTag({ url: url.pathToFileURL(path.join(ROOT, "assets", ...f.split("/"))).href });
  const r = await p.evaluate(async () => {
    const out = {}, stage = await Stage3D.create("c", { size: [8.5, 6.8], target: [0, 0, 3.2], intro: false, elevation: 50 });
    const v = DLWChannels.create(stage, { params: { cols: 3, rows: 2, height: 3 } }), said = [], aims = [];
    v.on("select", (l) => said.push(l.join())); v.buttons("k");
    v.setNeedle({ aim: (l) => aims.push(l) });
    out.first = v.source;
    await v.ready;
    out.source = v.source; out.report = v.report && v.report.ok;
    await new Promise((q) => setTimeout(q, 600));
    const top = v.channel(5).top, at = stage.project(top), box = stage.canvas.getBoundingClientRect();
    out.at = [box.left + at.x, box.top + at.y];
    v.select([2, 3]); out.list = v.selected.join(); out.side = aims[aims.length - 1].map((a) => a.side + a.direction[2] + a.opening[2]).join();
    v.setSide(3, "top"); v.fill("selected", 0.5); out.fills = v.fills().join();
    const col = v.columns[1], zs = Array.from(col.position).filter((q, i) => i % 3 === 2);
    out.level = [Math.min(...zs), Math.max(...zs)]; out.want = [v.channel(2).bottom[2], v.channel(2).bottom[2] + 1.5];
    const col3 = Array.from(v.columns[2].position).filter((q, i) => i % 3 === 2); out.fromTop = Math.max(...col3) === v.channel(3).top[2] || Math.abs(Math.max(...col3) - v.channel(3).top[2]) < 1e-5;
    const whole = v._iso.triangles; v.cutAway({ col: 2 }); out.cut = [whole, v._iso.triangles]; out.hidden = [1, 2, 3, 4, 5, 6].filter((n) => v.channel(n).hidden).join();
    v.cutAway(null); out.back = v._iso.triangles === whole;
    v.setClear(0.7); v.harden("selected", 1); v.select([]); out.none = v.selected.length;
    window.v = v; window.said = said; window.stage = stage;
    return out;
  });
  ok(r.first === "drawn" && r.source === "simulator" && r.report, "view: the drawn shape first, then the simulator's, which passes the check");
  ok(r.list === "2,3" && r.fills === "0,0.5,0.5,0,0,0", "view: channels chosen and filled one by one", r.fills);
  ok(near(r.level[0], r.want[0], 1e-4) && near(r.level[1], r.want[1], 1e-4) && r.fromTop, "view: the liquid stands at half height, from the chosen side", r.level);
  ok(r.side === "bottom11.6,bottom11.6", "view: the needle hook gets the opening and the direction, and draws nothing", r.side);
  ok(r.cut[1] !== r.cut[0] && r.hidden === "3,6" && r.back, "view: cut away and closed again", { triangles: r.cut, hidden: r.hidden });
  await p.mouse.click(r.at[0], r.at[1]);
  ok(await p.evaluate(() => v.selected.join()) === "5", "view: a click on an opening chooses the channel", await p.evaluate(() => v.selected.join()));
  await p.focus('.ch-pick button[aria-label="Channel 4"]'); await p.keyboard.press("Enter");
  ok(await p.evaluate(() => v.selected.join() + "|" + document.querySelectorAll('.ch-pick [aria-pressed="true"]').length) === "4,5|2", "view: the buttons work with the keyboard");
  const gone = await p.evaluate(() => { const kids = stage.scene.children.length; v.dispose(); return [kids, stage.scene.children.length, document.querySelectorAll(".ch-pick, .ch-num").length]; });
  ok(gone[1] < gone[0] && gone[2] === 0, "view: dispose takes everything out", gone);
  ok(!errs.length, "view: no errors", errs);
  await b.close();
}
(BROWSER ? browser() : Promise.resolve()).then(() => {
  console.log(passed + " passed, " + failed + " failed");
  process.exit(failed ? 1 : 0);
});
