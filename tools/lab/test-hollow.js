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
//  7. the channel search of the lessons (tools.hollow, tools.waysOut and tools.rooms of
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
  // the block of wg-block with another height of its grid: the lower bars in the lower half, the upper ones in the upper half
  const grid = (v) => {
    let s = les("wg-block").solution;
    [["var $grid = 1.6", "var $grid = " + v], ["set $z = 0.1 + $l * 0.25", "set $z = 0.1 + $l * " + ((v / 2 - 0.1) / 3).toFixed(4)], ["set $z = $grid / 2 + $l * 0.25", "set $z = $grid / 2 + $l * " + (v / 8).toFixed(4)]].forEach(([a, b]) => {
      if (!s.includes(a)) throw new Error("the solution of wg-block no longer contains " + JSON.stringify(a) + ": adapt this test"); s = s.split(a).join(b);
    });
    return L.study(s, les("wg-block").machine);
  };
  const line = (id, st, i) => L.grade(les(id), st).steps[i].text, own = (id, st, i) => les(id).check(st)[i].text;
  const wall = (len, high) => L.study("InvertZAxis 1\nFindInterfaceAt 0\nLaserPower 50\nScanSpeed 10000\nvar $y = 0\nvar $z = 0\nfor $z = 0.2 to " + high + " step 0.3\n  for $y = -4 to 4.1 step 0.5\n    -" + len + " $y $z\n    " + len + " $y $z\n    Write\n  end\nend\n", les("wg-channel").machine);

  // 7a. the budget. The search takes a cut every 0.1 µm of height with a sample every 0.04 µm
  ok(T.hollowBudget === 8e6 && typeof T.hollowCost === "function", "lessons: the channel search stops at 8 million samples", T.hollowBudget);
  let most = 0, who = "", off = 0, slow = 0;
  ["wg-channel", "wg-row", "wg-honeycomb", "wg-helix", "wg-block", "wg-select", "feet", "wg-twobase"].forEach((id) => {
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
    ok(top < 0.6 * T.hollowBudget, "lessons: no solution and no practice piece of the lab comes near the budget", which + ": " + (top / 1e6).toFixed(2) + " million");
  }
  {
    // a wall 160 µm long: the kind of job that froze the page for seconds
    const s = wall(80, 18), t = Date.now(), h = T.hollow(s), ms = Date.now() - t, k = s._hollowSkipped;
    ok(h === null && ms < 100 && k && k.samples === T.hollowCost(s) && k.samples > 20 * T.hollowBudget && k.budget === T.hollowBudget, "lessons: above the budget hollow() answers null at once, and the study says why", (k ? (k.samples / 1e6).toFixed(0) : "?") + " million samples, " + ms + " ms");
    ok(T.rooms(s) === null, "lessons: rooms() gives null for the same job");
    const said = ["wg-channel", "wg-row", "wg-honeycomb", "wg-helix", "wg-block", "wg-select", "feet", "wg-twobase"].map((id) => own(id, s, 0));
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

  // 7b. a way out counts when a ball of 0.3 µm passes it: in hollow(), waysOut() and rooms() alike
  ok(T.room === 0.3, "lessons: a way out for a liquid is at least 0.3 µm wide and high", T.room);
  {
    const ends = (v) => T.hollow(grid(v)).channels.map((c) => [c.down, c.room]);
    const good = T.hollow(sol("wg-block")).channels.map((c) => [c.down, c.room]), low = ends(0.8), enough = ends(1.4);
    ok(good.length === 4 && good.every((c) => c[0] === "open" && c[1] === T.room), "wg-block: over a grid of 1.6 µm every lower end is open, with room for 0.3 µm", JSON.stringify(good));
    ok(low.length === 4 && low.every((c) => c[0] === "tight" && c[1] >= 0.05 && c[1] < T.room), "wg-block: over a grid of 0.8 µm every lower end is tight, and the room is measured", JSON.stringify(low));
    ok(enough.length === 4 && enough.every((c) => c[0] === "open"), "wg-block: a grid of 1.4 µm is enough for the liquid", JSON.stringify(enough));
    const g = L.grade(les("wg-block"), grid(0.8));
    ok(!g.pass && /way out at least 0\.3 µm wide and high \(now channels 1, 2, 3, 4: the way out under the block is only about 0\.[012]\d? µm wide or high\)$/.test(g.steps[1].text), "wg-block: the check fails ways of 0.1 µm between the bars and prints what it measured", g.steps[1].text);
    ok(L.grade(les("wg-block"), sol("wg-block")).pass && /^Every channel is open below and above, with a way out at least 0\.3 µm wide and high$/.test(line("wg-block", sol("wg-block"), 1)), "wg-block: the stored solution passes");
  }
  {
    // the sides to which a liquid can leave from under the block: all four between crossed bars, two between bars of one direction
    const ways = (s) => T.waysOut(s, T.hollow(s)), all = ways(sol("wg-block"));
    ok(all.all && all.sides.length === 4, "wg-block: between the crossed bars the liquid leaves to all four sides", all.sides.join());
    let s = les("wg-block").solution;
    [["for $l = 0 to 2\n  set $z = 0.1 + $l * 0.25", "for $l = 0 to 6\n  set $z = 0.1 + $l * 0.25"], ["  for $m = 0 to $rows\n    set $cy = ($m - $rows / 2) * $dy", "  for $m = 9 to $rows\n    set $cy = ($m - $rows / 2) * $dy"]].forEach(([a, b]) => { if (!s.includes(a)) throw new Error("the bars of wg-block are written in another way: adapt this test"); s = s.split(a).join(b); });
    const one = L.study(s, les("wg-block").machine), w = ways(one), g = L.grade(les("wg-block"), one);
    ok(!w.all && w.sides.length === 2 && !g.steps[2].ok && /\(now only to .+ and .+: bars in two directions, one kind on top of the other, leave all sides open\)$/.test(g.steps[2].text), "wg-block: between bars of one direction it leaves to two sides, and the check says so", g.steps[2].text);
    ok(ways(L.study(les("wg-block").starter, les("wg-block").machine)) === null, "wg-block: a block that stands flat on the glass has no space below it");
  }
  {
    // the ring of the base: two openings that every channel is reached from; closed, narrow and low ones
    const r = (s) => T.rooms(s), f = (v) => r(vary("feet", "var $open = 1.25", "var $open = " + v)), d = r(sol("feet")), shut = r(L.study(les("feet").starter, les("feet").machine));
    ok(d.openings.length === 2 && d.channels.length === 4 && d.channels.every((c) => c.from.length === 2), "feet: two openings, and each leads to all four channels", d.openings.map((o) => o.wide.toFixed(1) + " × " + o.high.toFixed(1)).join(", "));
    ok(shut.openings.length === 0 && shut.channels.every((c) => !c.from.length), "feet: the ring of the starter is closed, and no channel is reached");
    const flat = vary("feet", "    if $xi < $open\n", "    if $xi < $open and $z < 0.3\n"), q = r(flat), g = L.grade(les("feet"), flat);
    ok(q.openings.length === 0 && q.low === 2 && !g.steps[1].ok && /none that counts: lower than 0\.3 µm/.test(g.steps[1].text), "feet: openings only in the lowest layer are lower than 0.3 µm and do not count", g.steps[1].text);
    // the width in the list is that of the opening itself: measured along x, half way through the ring
    [["1.25", 2.5], ["0.8", 1.6], ["1.7", 3.4]].forEach(([v, want]) => {
      const st = vary("feet", "var $open = 1.25", "var $open = " + v), q = r(st), free = (y) => { let a = 0, b = 0; while (st.field.sample(a, y, 1) < 1) a += 0.005; while (st.field.sample(-b, y, 1) < 1) b += 0.005; return a + b; };
      ok(q.openings.length === 2 && q.openings.every((o) => near(o.wide, (free(4.5) + free(-4.5)) / 2, 0.15) && near(o.wide, want, 0.15)), "feet: paths " + want + " µm apart leave an opening of this width, and the list says so", q.openings.map((o) => o.wide.toFixed(2)).join(" and ") + ", along x " + free(4.5).toFixed(2));
    });
    const L2 = les("feet"), hint = L2.hints.join(" "), row = (id) => les(id).sizes.find((z) => z[0] === "Width of an opening");
    ok(/about 2\.5 µm wide/.test(L2.goal) && row("feet")[2] === 2.5 && row("wg-twobase")[2] === 2.5 && /set \$xi = 1\.25 /.test(hint) && /var \$open = 1\.25\n/.test(L2.solution), "feet: goal, table, hint and solution name one width, 2.5 µm");
    const narrow = f("0.5"), n = L.grade(les("feet"), vary("feet", "var $open = 1.25", "var $open = 0.5"));
    ok(narrow.openings.length === 2 && narrow.openings.every((o) => o.wide >= T.room && o.wide < 2) && !n.pass && n.steps[2].ok, "feet: an opening of 1 µm lets a liquid pass, and the lesson asks for more", n.steps[1].text);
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
