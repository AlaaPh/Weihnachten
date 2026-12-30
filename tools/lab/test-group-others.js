/* Tests of assets/lab/group-others.js: node tools/lab/test-group-others.js [id]
 *
 * The structures of the group that are not waveguide blocks: guides on glass, photonic crystals, potentials for
 * light, calibration surfaces. Every job is run by the real interpreter (gwl.js), written and developed by the real
 * simulator (sim.js) with the same number of cells as the player uses, measured, and turned into a print file and
 * read back (export.js). The numbers of the sources are written down once more in SOURCES below, by hand: the test
 * compares the texts, the variables of the job and the developed part with them.
 */
"use strict";
const path = require("path");
const lab = path.join(__dirname, "..", "..", "assets", "lab");
const GWL = require(path.join(lab, "gwl.js")), Sim = require(path.join(lab, "sim.js")), Export = require(path.join(lab, "export.js"));
const G = require(path.join(lab, "group-others.js"));
const only = process.argv[2] || null;
let passed = 0, failed = 0;
function ok(cond, what) { if (cond) passed++; else { failed++; console.log("  FAILED  " + what); } }
function near(is, want, tol, what) { ok(Math.abs(is - want) <= tol, what + ": " + (typeof is === "number" ? is.toFixed(3) : is) + ", wanted " + want + " ± " + tol); }

// ------------------------------------------------------------------ what the sources say
// vars: a variable of the job and its value; real: a number that must stand in the list of real sizes, with its mark
// (first: the source that gives the numbers stands first; for the four surfaces that is the thesis, and the paper follows, as in the showcase)
const THESIS = "https://d-nb.info/1205735437/34";
const SOURCES = {
  "coupler": { family: "chip", doi: "10.1063/1.4994806", vars: { r: 5, down: 20, size: 1 },
    real: [["1 x 1", "stated"], [5, "stated"], [20, "stated"], [6, "stated"], [25, "stated"], [4, "stated"], [50, "stated"], [3800, "stated"]] },
  "y-splitter": { family: "chip", doi: "10.1063/1.4994806", vars: { long: 25, apart: 10 },
    real: [["1 x 1", "stated"], [10, "stated"], ["33.9, 18.1, 8.8, 4.5", "stated"], ["25, 50, 100, 200", "read"], [50, "stated"]] },
  "chiral-woodpile": { family: "crystals", doi: "10.1002/lpor.202100452", vars: { a: 2.1 },
    real: [[2.1, "stated"], [45, "stated"], [0.525, "computed"], [1.485, "computed"], [0.2, "stated"], ["0.22 to 0.45", "stated"], [1.05, "computed"], [20, "stated"], [20000, "stated"]] },
  "slab-in-woodpile": { family: "crystals", doi: "10.1126/sciadv.abk1117", vars: { a: 1 },
    real: [[1, "stated"], ["0.5 x 1.4", "stated"], [0.8, "stated"], [2, "computed"], ["1.4; 4", "stated"], [10, "computed"], [20000, "stated"]] },
  "woodpile-wall": { family: "crystals", doi: null, vars: { d: 0.45, layers: 12, stretch: 1.32 },
    real: [[0.45, "stated"], [0.425, "stated"], [0.159, "computed"], [32, "stated"], [0.21, "computed"], [12, "stated"], [30, "stated"], [20000, "stated"], ["about 10", "read"]] },
  "photon-paraboloid": { family: "potentials", doi: "10.48550/arXiv.2510.21444", vars: { step: 0.23, high1: 1.5, high2: 1.06, wide1: 70, wide2: 60, line: 0.1 },
    real: [[0.23, "stated"], ["1.5; 1.06", "read"], ["about 70; 60", "read"], [0.1, "stated"], [100, "stated"], [1.5, "stated"], ["counted from the top", "chosen"]] },
  "photon-double-well": { family: "potentials", doi: "10.48550/arXiv.2510.21444", vars: { r: 0.6, high: 0.6, line: 0.1 },
    real: [[0.6, "stated"], [0.8, "stated"], ["1.5; 2.0", "read"], [0.1, "stated"], [100, "stated"], [1.5, "stated"]] },
  "photon-ssh": { family: "potentials", doi: "10.48550/arXiv.2510.21444", vars: { pairs: 10, r: 0.6, short: 1, long0: 1.6, long1: 1.45, line: 0.1 },
    real: [[20, "stated"], [0.6, "stated"], ["1.0 and 1.6", "read"], ["1.0 and 1.45", "read"], [0.1, "stated"], [100, "stated"]] },
  "cross-grating": { family: "surfaces", first: THESIS, also: "10.1364/OE.26.016609", vars: { pit: 6, deep: 3, rib: 4, slice: 0.5 },
    real: [[6, "stated"], [3, "stated"], [4, "stated"], [10, "stated"], [100, "stated"], ["0.2; 0.125", "stated"], ["0.5; 0.05", "stated"], [20000, "stated"], [1, "chosen"]] },
  "radial-sine": { family: "surfaces", first: THESIS, also: "10.1364/OE.26.016609", vars: { wave: 10, high: 3 },
    real: [[10, "stated"], [3, "stated"], [43, "stated"], [2, "read"], [100, "stated"], ["0.95; 0.91", "stated"], [20000, "stated"]] },
  "siemens-star": { family: "surfaces", first: THESIS, also: "10.1364/OE.26.016609", vars: { half: 20, steps: 16, high: 1 },
    real: [[16, "stated"], [1, "stated"], [11.25, "computed"], [40, "stated"], [4, "stated"], [0.125, "stated"], [0.05, "stated"], ["1 to 2", "stated"]] },
  "chirp": { family: "surfaces", first: THESIS, also: "10.1364/OE.26.016609", vars: { high: 1, first: 5.2, last: 0.4, waves: 20 },
    real: [["5.20; 0.40", "stated"], [1, "stated"], [4, "stated"], [40, "read"], ["about 20", "read"], ["each 0.874 times the one before", "chosen"], [0.125, "stated"], [0.1, "stated"], [20000, "stated"]] },
};
const ORDER = ["coupler", "y-splitter", "chiral-woodpile", "slab-in-woodpile", "woodpile-wall", "photon-paraboloid", "photon-double-well", "photon-ssh", "cross-grating", "radial-sine", "siemens-star", "chirp"];

// ------------------------------------------------------------------ the list
{
  const ids = G.list.map((x) => x.id);
  ok(JSON.stringify(ids.filter((id) => SOURCES[id])) === JSON.stringify(ORDER), "the twelve structures, in the order of the families: " + ids.join(" "));
  ok(ids.every((id) => SOURCES[id]), "this file alone adds nothing else");
  ok(!G.get("line-pair"), "the pair of lines is left out: the simulator has no diffusion");
  ok(G.get("woodpile") === G.get("woodpile-wall") && G.get("helix") === G.get("radial-sine") && G.get("wg-bend") === G.get("coupler"), "old names open the structures that took their place");
}

// ------------------------------------------------------------------ help for measuring a developed part
/** The job as the player computes it: 0.4 million cells, or 1.2 million when a cell is wider than half the thinnest line. */
function study(x, script) {
  const run = GWL.run(script || x.script, { machine: { referencePowerMw: 50, fieldDiameter: Sim.objectives[x.objective].field, configuration: "dip-in" } });
  const job = Sim.plan(run.events, { objective: x.objective, resist: x.resist, whole: run.whole });
  const thin = Math.min(...job.segments.filter((s) => s.state === "ok" && !s.glass).map((s) => s.width));
  const wide = (f) => Math.max(f.cell[0], f.cell[1]) > thin / 2;
  const t = Date.now();
  let field = Sim.field(job, { box: job.fieldBox, maxCells: 400000, maxSide: 400 });
  if (wide(field)) field = Sim.field(job, { box: job.fieldBox, maxCells: 1200000, maxSide: 400 });
  field.addUntil(Infinity, Infinity);
  const ms = Date.now() - t, dev = Sim.develop(field);
  return { run, job, field, dev, report: Sim.inspect(job, dev), coarse: wide(field), ms };
}
const hard = (f, x, y, z) => f.sample(x, y, z) >= 1;
/** height of the surface over (x, y); 0 where nothing is */
function top(f, x, y) { for (let z = f.box[1][2]; z > 0; z -= 0.005) if (hard(f, x, y, z)) return z; return 0; }
/** from a point along a direction: how far the state (hard or not) stays the same */
function run(f, p, d, max) { const s0 = hard(f, p[0], p[1], p[2]); for (let s = 0.005; s < max; s += 0.005) if (hard(f, p[0] + d[0] * s, p[1] + d[1] * s, p[2] + d[2] * s) !== s0) return s; return max; }
/** the hard pieces on a line: [[middle, length], ...]. at(s) gives a point */
function pieces(f, from, to, at) {
  const out = []; let on = null;
  for (let s = from; s <= to + 1e-9; s += 0.01) {
    const p = at(s), h = hard(f, p[0], p[1], p[2]);
    if (h && on === null) on = s;
    if (!h && on !== null) { out.push([(on + s) / 2, s - on]); on = null; }
  }
  if (on !== null) out.push([(on + to) / 2, to - on]);
  return out;
}
const lengths = (a) => a.map((q) => q[1]), middles = (a) => a.map((q) => q[0]);
const steps = (a) => a.slice(1).map((v, i) => v - a[i]);
const all = (a, want, tol, what) => ok(a.length > 0 && a.every((v) => Math.abs(v - want) <= tol), what + ": " + a.map((v) => v.toFixed(2)).join(" ") + ", wanted " + want + " ± " + tol);

// ------------------------------------------------------------------ what each developed part must look like
// one upright column of the dose, with a sample every 0.02 µm; and where its polymer begins and ends
const COLUMNS = new Map();
function column(job, x, y) {
  const key = x + "," + y, mine = COLUMNS.get(job) || new Map(); COLUMNS.set(job, mine);
  if (!mine.has(key)) { const n = 351, f = Sim.field(job, { box: [[x - 0.01, y - 0.01, 0], [x + 0.01, y + 0.01, (n - 1) * 0.02]], cells: [2, 2, n] }); f.addUntil(Infinity, Infinity); mine.set(key, (z) => f.sample(x, y, z)); }
  return mine.get(key);
}
function ends(job, x, y) { const at = column(job, x, y); let a = 0, b = 7; while (a < 7 && at(a) < 1) a += 0.02; while (b > 0 && at(b) < 1) b -= 0.02; return [a, b]; }
const LOOK = {
  // height 6, foot upright on the glass, guide 1 x 1, closed all the way, air under the arch
  "coupler"(f, v, s) {
    near(top(f, 5, 0), 6, 0.12, "height of the arch");
    const foot = pieces(f, -2, 3, (s) => [s, 0, 2]);
    ok(foot.length === 1, "one leg at z = 2: " + foot.length);
    near(foot[0][1], 1, 0.15, "the leg is as thick as the guide");
    const low = pieces(f, -2, 3, (s) => [s, 0, 0.8]);
    near(foot[0][0] - low[0][0], 5 - Math.sqrt(25 - 1.5 * 1.5) - 0.01, 0.12, "the leg stands upright: it moves only as much as a circle of 5 µm between z = 0.8 and z = 2");
    near(run(f, [27, 0, 0.5], [0, 1, 0], 2) + run(f, [27, 0, 0.5], [0, -1, 0], 2), 1, 0.12, "width of the guide");
    near(top(f, 27, 0), 1, 0.08, "height of the guide");
    ok(hard(f, 27, 0, 0.05), "the guide lies on the glass");
    // the same on samples 0.02 µm apart: the picture's own are too far apart to show a gap of 0.1 µm under the guide
    const [low1, high1] = ends(s.job, 27, 0), [, arch] = ends(s.job, 5, 0);
    ok(low1 <= 0.02 && high1 > 0.95 && high1 < 1.06 && arch > 5.95 && arch < 6.08, "the guide goes from the glass to 1 µm, the arch to 6 µm: " + [low1, high1, arch].map((q) => q.toFixed(2)).join(", "));
    ok(!hard(f, 10, 0, 1) && !hard(f, 5, 0, 3), "air under the arch");
    let gaps = 0;
    for (let t = 0; t <= 90; t += 1) { const a = t * Math.PI / 180; for (const k of [-0.3, 0, 0.3]) for (const y of [-0.3, 0, 0.3]) if (!hard(f, 5 - (5 + k) * Math.cos(a), y, 0.5 + (5 + k) * Math.sin(a))) gaps++; }
    for (let u = 0; u <= 20; u += 0.25) { const z = 0.5 + 5 * Math.cos(Math.PI * u / 40) ** 2; for (const k of [-0.25, 0, 0.25]) if (!hard(f, 5 + u, 0, z + k)) gaps++; }
    ok(gaps === 0, "no hole inside the arch and the way down (" + gaps + ")");
  },
  // one guide becomes two, 10 apart; closed at the fork, open behind it
  "y-splitter"(f, v, s) {
    const arm = (x) => 5 * Math.sin(Math.PI * Math.min(Math.max(x, 0), 25) / 50) ** 2;
    const at = (x) => pieces(f, -6, 6, (s) => [x, s, 0.5]);
    ok(at(-1).length === 1, "one guide before the fork"); near(at(-1)[0][1], 1, 0.15, "its width");
    ok(at(26).length === 2, "two guides behind it"); near(at(26)[1][0] - at(26)[0][0], 10, 0.08, "they are 10 µm apart");
    all(lengths(at(26)), 1, 0.15, "their widths"); all(lengths(at(15)), 1.05, 0.2, "and in the middle of the fork");
    near(at(12.5)[1][0], 2.5, 0.1, "sine squared: half way after half the length");
    near(top(f, 26, 5), 1, 0.1, "height of a guide");
    // no liquid between the lines, right down to the glass (samples 0.02 µm apart)
    let shut = 0; for (const x of [-1, 20, 26]) for (const o of [-0.44, -0.35, -0.26, -0.09, 0.09, 0.26, 0.35, 0.44]) for (let z = 0; z <= 0.8; z += 0.02) { const y = x < 0 ? 0 : arm(x); if (column(s.job, x, y + o)(z) < 1) shut++; }
    ok(shut === 0, "the lines close at the glass too (" + shut + " open places)"); const [, high2] = ends(s.job, 26, 5); near(high2, 0.97, 0.07, "height of a guide, finely");
    let gaps = 0;
    for (let x = -2.8; x < 25; x += 0.1) for (const m of [-1, 1]) for (const o of [-0.35, -0.1, 0.1, 0.35]) for (const z of [0.25, 0.5, 0.75]) if (!hard(f, x, m * arm(x) + o, z)) gaps++;
    ok(gaps === 0, "no hole inside the guides and the fork (" + gaps + ")");
    const open = []; for (let x = 0; x < 12; x += 0.05) if (!hard(f, x, 0, 0.5)) open.push(x);
    ok(open.length && open[open.length - 1] > 11.9 && steps(open).every((s) => s < 0.06), "the gap opens once and stays open");
    near(open[0], 5.1, 0.6, "it opens where the arms are 1 µm wide each and 1 µm apart");
  },
  // rods 2.1 and 1.485 apart, 45 degrees from layer to layer, every fourth layer thick
  "chiral-woodpile"(f, v) {
    const z = (l) => 0.25 + l * 2.1 / 4, r = Math.SQRT1_2;
    // across the rods of each layer, half way between the crossings with the layers above and below
    const a = pieces(f, -5, 5, (s) => [0.52, s, z(4)]).filter((q) => q[1] > 0.1), c = pieces(f, -5, 5, (s) => [s, 0.52, z(6)]).filter((q) => q[1] > 0.1);
    all(steps(middles(a)), 2.1, 0.08, "rods along x, 2.1 µm apart"); all(steps(middles(c)), 2.1, 0.08, "rods along y, 2.1 µm apart");
    ok(lengths(a).every((w) => w > 0.32 && w < 0.44) && lengths(c).every((w) => w < 0.3), "the rods along x are the thick ones: " + lengths(a).map((w) => w.toFixed(2)) + " against " + lengths(c).map((w) => w.toFixed(2)));
    const d = pieces(f, -4, 4, (s) => [s * -r + 0.37 * r, s * r + 0.37 * r, z(5)]).filter((q) => q[1] > 0.1), e = pieces(f, -4, 4, (s) => [s * r + 0.37 * r, s * r - 0.37 * r, z(7)]).filter((q) => q[1] > 0.1);
    all(steps(middles(d)), 1.485, 0.08, "rods at 45 degrees, 1.485 µm apart"); all(steps(middles(e)), 1.485, 0.08, "rods at 135 degrees, 1.485 µm apart");
    ok(hard(f, 1, 1, z(5)) && hard(f, 1.4, 1.4, z(5)) && !hard(f, 1.7, -1.0, z(5)), "the second layer runs along y = x");
    ok(hard(f, 0.8, -0.8, z(7)), "the fourth layer runs along y = -x");
    near(top(f, 0, 0), v.layers * 2.1 / 4 + 0.1, 0.25, "height");
    ok(!hard(f, 1.05, 0.4, z(4)), "the crystal is open between the rods");
  },
  // slab 1 µm, rods 0.5 x 1.4 crossed, gratings 0.8 wide every 2 µm, whole height 10 µm
  "slab-in-woodpile"(f) {
    near(top(f, 0.5, 2), 10, 0.1, "height of the whole crystal"); ok(top(f, 0.5, 1) < 8.2, "gaps between the upper bars");
    const p = pieces(f, 5, 7.6, (s) => [0.5, 0.5, s]); near(p[0][1], 1, 0.15, "thickness of the slab"); near(p[0][0], 6.3, 0.08, "its place");
    ok([-5.5, -2.5, 0, 2.5, 5.5].every((x) => [-5.5, -2.5, -1.2, 0, 2.5, 5.5].every((y) => hard(f, x, y, 6.3))), "the slab has no hole");
    const x1 = pieces(f, -6.3, 6.3, (s) => [0.5, s, 5.2]), x2 = pieces(f, -6.3, 6.3, (s) => [s, 0.5, 4.3]);
    all(steps(middles(x2)), 1, 0.05, "rods 1 µm apart"); all(lengths(x2).slice(1, -1), 0.5, 0.08, "rods 0.5 µm wide");
    ok(x1.length > 9 && x2.length === 13, "thirteen rods side by side: " + x2.length);
    const g = pieces(f, -6.5, 6.5, (s) => [0.5, s, 2]); all(steps(middles(g)), 2, 0.05, "bars of the lower grating 2 µm apart"); all(lengths(g), 0.8, 0.08, "bars 0.8 µm wide");
    const t = pieces(f, -6.5, 6.5, (s) => [0.5, s, 9.8]); all(steps(middles(t)), 2, 0.05, "bars of the upper grating 2 µm apart"); all(lengths(t), 0.8, 0.08, "bars 0.8 µm wide");
  },
  // rods 0.45 apart, layers crossed, the last two of four moved by half a step, touching; a wall
  "woodpile-wall"(f) {
    const dz = 1.32 * Math.SQRT2 * 0.45 / 4, z = (l) => 0.15 + l * dz;
    near(dz, 0.21, 0.001, "layer distance as written");
    // rods of a layer: across them, half way between two rods of the crossed layers
    const across = (l) => [0, 0.1125, 0.225, 0.3375].map((o) => pieces(f, -2.6, 2.6, (s) => (l % 2 === 0 ? [o, s, z(l)] : [s, o, z(l)]))).sort((a, b) => b.length - a.length)[0];
    // the shift is read from the dose: the place of the highest dose within one step
    const shift = (l) => { let c = 0, s = 0; for (let u = -2.25; u < 2.25 - 1e-9; u += 0.01) { let d = 0; for (let o = 0; o < 0.45; o += 0.05) d += l % 2 === 0 ? f.sample(o, u, z(l)) : f.sample(u, o, z(l)); c += d * Math.cos(2 * Math.PI * u / 0.45); s += d * Math.sin(2 * Math.PI * u / 0.45); } return ((Math.atan2(s, c) / (2 * Math.PI)) + 1) % 1; };
    const half = (v) => Math.abs(v - 0.5) < 0.08, none = (v) => v < 0.08 || v > 0.92;
    // (the rods of layer 0 lie at c = i * 0.45 - 3.15: a multiple of 0.45)
    const sh = [4, 5, 6, 7].map(shift);
    ok(none(sh[0]) && none(sh[1]) && half(sh[2]) && half(sh[3]), "half shift of the last two of four layers: " + sh.map((v) => v.toFixed(2)).join(" "));
    const rods = across(11); ok(rods.length >= 11, "single rods are seen in the top layer: " + rods.length); all(steps(middles(rods)), 0.45, 0.04, "0.45 µm apart");
    ok([0, 0.45, 0.9].every((x) => hard(f, x + 0.225, x + 0.225, z(10.5))), "crossed rods touch");
    const wall = pieces(f, 2.9, 5.5, (s) => [s, 0.1, 1.2]); near(wall[wall.length - 1][0] + wall[wall.length - 1][1] / 2, 5.15 + 0.05, 0.12, "outer side of the wall");
    ok([0.2, 0.8, 1.6, 2.4].every((h) => [3.4, 4, 4.8].every((d) => hard(f, d, 0, h) && hard(f, 0, -d, h))), "the wall is solid"); near(top(f, 3.6, 0), 2.8, 0.25, "height of the wall");
    ok(top(f, 0, 0) < top(f, 3.6, 0) + 0.02, "the wall is not lower than the crystal");
  },
  // two hills 1.5 and 1.06 high: the left one in steps of 0.23 counted from the top, the right one a smooth paraboloid
  "photon-paraboloid"(f, v) {
    const n = v.narrow, r1 = 35 / n, r2 = 30 / n, x1 = -r1 - 0.75, x2 = r2 + 0.75;
    near(top(f, x1, 0), 1.5, 0.05, "height of the hill with steps"); near(top(f, x2, 0), 1.06, 0.07, "height of the smooth hill");      // (the samples are 0.13 µm apart in z here)
    const at = (k) => r1 * Math.sqrt((k + 0.5) * 0.23 / 1.5);       // the middle of step k: there the paraboloid lies half a step under it
    for (const k of [1, 2, 3, 4]) for (const a of [0.4, 2, 3.5, 5]) near(top(f, x1 + at(k) * Math.cos(a), at(k) * Math.sin(a)), 1.5 - 0.23 * k, 0.09, "step " + k + " at " + a);
    let flat = 0, all = 0; for (let x = 0; x < at(2) - 0.15; x += 0.05) { all++; if (Math.min(...[0, 1, 2].map((k) => Math.abs(top(f, x1 + x, 0) - 1.5 + 0.23 * k))) < 0.05) flat++; }
    ok(flat / all > 0.75, "most of it is flat, at the heights of the steps: " + (flat / all).toFixed(2));
    for (const q of [0.2, 0.4, 0.6, 0.8]) for (const a of [0.4, 2, 3.5, 5]) near(top(f, x2 + q * r2 * Math.cos(a), q * r2 * Math.sin(a)), 1.06 * (1 - q * q), 0.09, "smooth hill at " + q + " of its radius");
    ok(top(f, 0, 0) === 0, "bare mirror between the two");
  },
  "photon-double-well"(f) {
    for (const [n, d] of [[-1, 0.8], [0, 1.5], [1, 2]]) {
      const y = n * 3, q = pieces(f, -2, 2, (s) => [s, y, 0.3]);
      near(top(f, d / 2, y), 0.6, 0.03, "height at distance " + d);
      ok(q.length === (d < 1.2 ? 1 : 2), "at " + d + " µm the pillars " + (d < 1.2 ? "overlap" : "stand apart") + ": " + q.length);
      if (d < 1.2) near(q[0][1], d + 1.2, 0.12, "length of the pair"); else { near(q[1][0] - q[0][0], d, 0.04, "distance of the middles"); all(lengths(q), 1.2, 0.1, "diameter along x"); }
      near(run(f, [d / 2, y, 0.3], [0, 1, 0], 1) + run(f, [d / 2, y, 0.3], [0, -1, 0], 1), 1.2, 0.12, "diameter along y");
    }
  },
  "photon-ssh"(f) {
    for (const [y, long] of [[-2.5, 1.6], [2.5, 1.45]]) {
      const x = []; for (let n = 0; n < 20; n++) x.push((Math.floor(n / 2) - 4.5) * (1 + long) + (n % 2 - 0.5) * (y < 0 ? 1 : long));
      ok(x.every((c) => Math.abs(top(f, c, y) - 0.6) < 0.05), "20 pillars, 0.6 µm high, at y = " + y);
      const d = steps(x); ok(d.every((s, i) => Math.abs(s - ((i % 2 === 0) === (y < 0) ? 1 : long)) < 1e-9), "short and long distances take turns");
      const q = pieces(f, -14, 14, (s) => [s, y, 0.3]);
      ok(q.length === (y < 0 ? 10 : 11), "bodies: " + q.length);
      all(lengths(y < 0 ? q : q.slice(1, -1)), 2.2, 0.12, "pairs of pillars");
      if (y > 0) all([q[0][1], q[10][1]], 1.2, 0.12, "the end pillars stand alone");
      near(q[q.length - 1][0] + q[q.length - 1][1] / 2 - q[0][0] + q[0][1] / 2, y < 0 ? 25.6 : 24.6, 0.35, "length of the chain");
    }
  },
  "cross-grating"(f) {
    near(top(f, 5, -5), 4, 0.08, "top of a rib"); near(top(f, 0, -15), 4, 0.08, "top of the border");
    for (const c of [[0, 0], [-10, 0], [10, 10]]) {
      near(top(f, c[0] + 0.3, c[1] - 0.4), 1, 0.08, "floor of pit " + c);
      near(run(f, [c[0], c[1], 2.5], [1, 0, 0], 6) + run(f, [c[0], c[1], 2.5], [-1, 0, 0], 6), 6, 0.2, "pit along x"); near(run(f, [c[0], c[1], 2.5], [0, 1, 0], 6) + run(f, [c[0], c[1], 2.5], [0, -1, 0], 6), 6, 0.2, "pit along y");
    }
    const r = pieces(f, -16, 16, (s) => [s, 0, 2.5]); ok(r.length === 4, "four ribs"); all(steps(middles(r).slice(1, 3)), 10, 0.1, "10 µm from rib to rib");
  },
  "radial-sine"(f) {
    const want = (r) => 2.5 - 1.5 * Math.sin(2 * Math.PI * r / 10);
    let worst = 0;
    for (let r = 0; r <= 15.4; r += 0.35) for (const a of [0.02, Math.PI / 4, Math.PI / 2 - 0.02, 2.4, -2]) { const x = r * Math.cos(a), y = r * Math.sin(a); if (Math.abs(x) < 15.5 && Math.abs(y) < 15.5) worst = Math.max(worst, Math.abs(top(f, x, y) - want(r))); }
    ok(worst < 0.2, "the wave follows the sine within 0.2 µm everywhere: " + worst.toFixed(2));
    near(top(f, 7.5, 0) - top(f, 2.5, 0), 3, 0.1, "from valley to top"); near(top(f, 2.5, 0), 1, 0.08, "height of the first valley");
    // roughness of the real shape: mean and square mean of the distance from the middle height, over whole waves
    let n = 0, m = 0; const h = []; for (let x = -10; x < 10; x += 0.5) for (let y = -10; y < 10; y += 0.5) { h.push(top(f, x, y)); n++; } m = h.reduce((a, b) => a + b, 0) / n;
    near(h.reduce((a, b) => a + Math.abs(b - m), 0) / n, 0.95, 0.05, "roughness Sa (thesis, planned: 0.95)");
  },
  "siemens-star"(f) {
    const edges = (r) => { let on = null, c = 0, w = 0; for (let i = 0; i <= 3600; i++) { const a = 2 * Math.PI * i / 3600, h = hard(f, r * Math.cos(a), r * Math.sin(a), 1.6); if (on !== null && h !== on) c++; on = h; if (h) w++; } return [c, w / 3601]; };
    near(top(f, -15, 1.5), 1, 0.05, "height of the base"); near(top(f, 15, 1.5), 2, 0.08, "height of a wedge");
    for (const r of [3, 8, 15]) { const e = edges(r); ok(e[0] === 32, "16 wedges at r = " + r + ": " + e[0] / 2); near(e[1], 0.5, 0.06, "wedges and gaps are equally wide"); }
    ok(edges(0.6)[0] < 32, "in the very middle they flow together");
    for (let i = 0; i < 16; i++) { const a = (i + 0.25) * Math.PI / 8, g = (i + 0.75) * Math.PI / 8; ok(hard(f, 12 * Math.cos(a), 12 * Math.sin(a), 1.6) && !hard(f, 12 * Math.cos(g), 12 * Math.sin(g), 1.6), "wedge " + i + " lies between " + i * 22.5 + " and " + (i * 22.5 + 11.25) + " degrees"); }
  },
  "chirp"(f) {
    const q = Math.pow(0.4 / 5.2, 1 / 19), waves = []; for (let i = 0; i < 20; i++) waves.push(5.2 * Math.pow(q, i));
    const long = waves.reduce((a, b) => a + b, 0); let x = -long / 2; const height = [], valley = [], crest = [];
    near(q, 0.874, 0.0005, "each wave against the one before, as in the table"); near(long, 38.4, 0.05, "length of all waves, as in the table");
    for (const w of waves) { const c = top(f, x + w / 2, 0), v = top(f, x + w, 0); crest.push(c); valley.push(v); height.push(c - v); x += w; }
    near(crest[0], 1.5, 0.05, "first top"); near(valley[0], 0.5, 0.05, "first valley"); near(height[0], 1, 0.06, "height of the longest wave");
    ok(height[17] < 0.9 && height[17] > 0.3, "the short waves lose height: " + height.map((h) => h.toFixed(2)).join(" "));
    ok(valley[17] - valley[0] > (crest[0] - crest[17]) * 1.5, "and more in the valleys than at the tops (thesis, page 110)");
    ok(Math.min(...valley) > 0.4, "no hole under a valley");
    near(run(f, [-long / 2 + 2.6, 0, 1], [0, 1, 0], 6) + run(f, [-long / 2 + 2.6, 0, 1], [0, -1, 0], 6), 8.1, 0.2, "width of the plate");
  },
};

// ------------------------------------------------------------------ every structure
const WORDS = /\b(safe|tested|ready to print)\b/i;
for (const id of ORDER) {
  if (only && only !== id) continue;
  const x = G.get(id), src = SOURCES[id], before = failed;
  if (!x) { ok(false, id + " is in the list"); continue; }
  const say = (s) => id + ": " + s;

  // -- the entry
  ok(x.family === src.family && x.how === "solid", say("family and kind"));
  ok(x.objective === "63x-dill" && x.resist === "ip-dip", say("machine"));
  const papers = [x.paper].concat(x.paper.more || []);
  ok(papers.every((p) => p.names && p.title && p.venue && p.year > 2000 && /^https:\/\//.test(p.url) && /von Freymann|Hering/.test(p.names)), say("complete papers of the group"));
  if (src.doi) ok(x.paper.url === "https://doi.org/" + src.doi, say("address of the paper"));
  if (src.first) ok(x.paper.url === src.first && x.paper.more.some((p) => p.url === "https://doi.org/" + src.also) && x.real.filter((r) => r.mark === "stated").every((r) => /^thesis, /.test(r.where)), say("the source of the numbers stands first, the paper after it"));
  ok((x.ground === "mirror") === (x.family === "potentials"), say("the picture calls the ground what it is: " + (x.ground || "glass")));
  ok(x.real.every((r) => r.what && r.value !== undefined && r.value !== null && typeof r.unit === "string" && ["stated", "computed", "read", "chosen"].includes(r.mark) && r.where), say("every real size has a mark and a place"));
  ok(x.real.filter((r) => r.mark === "stated").every((r) => /(section|page|figure|methods|results|table)/i.test(r.where)), say("every stated size names its place in the source"));
  for (const [value, mark] of src.real) ok(x.real.some((r) => r.value === value && r.mark === mark), say("real size " + value + " (" + mark + ")"));
  const texts = [x.title, x.note, x.what, x.section].concat(x.real.map((r) => r.what + " " + r.where), x.full.map((q) => q.note)).join(" ");
  ok(!WORDS.test(texts), say("no promise in the texts")); ok(!/\bum\b|[—–]/.test(texts), say("units and dashes"));
  ok(x.note.length <= 110 && x.title.length <= 40, say("title and note are short"));
  ok(/simulat|chosen|here|not |instead|but |real|thesis/.test(x.section), say("the section says what is different"));
  if (!/^photon-/.test(id)) ok(/^FindInterfaceAt 0 .*\n% \(for a print 0\.5/m.test(x.script), say("why z starts at the glass and what a print takes"));
  ok(x.view && [x.view.azimuth, x.view.elevation, x.view.zoom].every(Number.isFinite), say("a view"));
  ok(x.cut === null || (["x", "y", "z"].includes(x.cut.axis) && Number.isFinite(x.cut.at)), say("a cut or none"));

  // -- the script
  const lines = x.script.split("\n");
  ok(lines.length <= 100, say("at most 100 lines: " + lines.length)); ok(lines.every((l) => l.length <= 48), say("short lines: " + Math.max(...lines.map((l) => l.length))));
  ok(/^% /.test(lines[0]) && /After|after|of Schulz/.test(lines.slice(0, 9).join(" ")), say("the head names the source")); ok(!/[^\x00-\x7fµöüäß]/.test(x.script), say("plain letters"));
  const vars = {}; x.script.replace(/^var \$(\w+) = (-?[\d.]+)\s*(%.*)?$/gm, (_, k, v) => { vars[k] = +v; });
  for (const k in src.vars) ok(vars[k] === src.vars[k], say("$" + k + " = " + vars[k] + ", source " + src.vars[k]));
  for (const q of x.full) ok(q.name[0] === "$" && vars[q.name.slice(1)] !== undefined && q.value !== vars[q.name.slice(1)] && typeof q.note === "string", say("full size " + q.name));

  // -- the job runs, stands, and nothing is burnt
  const s = study(x), f = s.field;
  ok(s.run.ok && s.run.problems.length === 0, say("runs without a word: " + s.run.problems.map((p) => p.message.slice(0, 80)).join(" | ")));
  ok(s.job.counts.under === 0 && s.job.counts.over === 0, say("no line too weak or burnt: " + JSON.stringify(s.job.counts)));
  ok(s.dev.stats.washedParts === 0 && s.dev.stats.washedVolume < 1e-3 && s.dev.stats.keptVolume > 1, say("no loose part"));
  ok(!s.report.some((r) => r.level === "bad" || r.level === "warn" || r.level === "warning" || r.level === "error"), say("the report has no warning: " + s.report.filter((r) => r.level !== "good" && r.level !== "note").map((r) => r.title).join(" | ")));
  ok(s.report.some((r) => r.level === "good" && /stands/.test(r.title)), say("the print stands"));
  ok(!s.coarse, say("the whole part fits into one picture")); ok(f.dims[0] * f.dims[1] * f.dims[2] <= 1.21e6, say("cells"));
  ok(s.ms < 8000, say("computed in " + s.ms + " ms"));
  for (const q of x.labels || []) ok(x.labels.length <= 3 && q.text.length <= 24 && /^(left|right)$/.test(q.side) && [-0.3, -0.15, 0, 0.15, 0.3].some((a) => [-0.3, -0.15, 0, 0.15, 0.3].some((b) => [-0.3, -0.15, 0, 0.15, 0.3].some((c) => f.sample(q.at[0] + a, q.at[1] + b, q.at[2] + c) >= 1))), say("the word “" + q.text + "” points at the print"));
  LOOK[id](f, vars, s);

  // -- the values of the real sample run too (only the script: such a job is far too large for a picture)
  if (x.full.length) {
    let big = x.script;
    for (const q of x.full) big = big.replace(new RegExp("^(var \\" + q.name + " = )-?[\\d.]+", "m"), "$1" + q.value);
    const r = GWL.run(big, { machine: { referencePowerMw: 50, fieldDiameter: 200, configuration: "dip-in" } });
    ok(big !== x.script && r.ok && !r.problems.some((p) => p.level === "error") && r.events.length >= s.run.events.length, say("the job with the real values runs"));
  }

  // -- the print file, read back
  const file = Export.print({ result: s.run, job: s.job, report: s.report, objective: x.objective, resist: x.resist }, {});
  ok(file.ok && file.proof && file.proof.same, say("print file, read back the same"));
  ok(file.ok && !(file.checks || []).some((c) => c.level === "stop" || c.level === "bad"), say("no check stops the print file"));
  console.log((failed === before ? "ok      " : "        ") + id + "  (" + s.job.segments.length + " lines, " + (f.dims[0] * f.dims[1] * f.dims[2] / 1e6).toFixed(2) + " M cells, " + s.ms + " ms)");
}
console.log(passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
