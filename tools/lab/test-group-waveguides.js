/* Tests of assets/lab/group-waveguides.js: node tools/lab/test-group-waveguides.js [id] [--quick]
 *
 * The waveguide blocks of the group and the base for two liquids.
 *  1. the list: ids, order, fields, marks; the first line of every job is its own (the page knows a structure by it);
 *  2. the numbers: SOURCES below holds the numbers of the papers and theses once more, typed in by hand. The table of
 *     real sizes, the $variables of the job and the way to the real size are compared with them;
 *  3. every job runs clean, stands, burns nothing, and its verdict comes from the field, not from a rough estimate;
 *  4. the developed field is measured: every channel is open from the space under the block to the top, in all its
 *     height, round, at its place, with its radius, and closed against its neighbours; the cores are stronger, round,
 *     at their places, and the block between them has no hole;
 *  5. the switches ($wave, $angle, $in and $out, $half, $block) and the larger values of `full` give what the text says;
 *  6. the print file is written and read back the same.
 * --quick leaves out 5. Final line: "N passed, 0 failed".
 */
"use strict";
const path = require("path");
const lab = path.join(__dirname, "..", "..", "assets", "lab");
const GWL = require(path.join(lab, "gwl.js")), L = require(path.join(lab, "lessons.js")), Export = require(path.join(lab, "export.js"));
const G = require(path.join(lab, "group-waveguides.js"));
const args = process.argv.slice(2), QUICK = args.includes("--quick"), only = args.filter((a) => a[0] !== "-")[0] || null;

let passed = 0, failed = 0;
function ok(cond, name, extra) {
  if (cond) passed++; else failed++;
  console.log((cond ? "ok      " : "FAILED  ") + name + (extra === undefined ? "" : "   " + (typeof extra === "string" ? extra : JSON.stringify(extra))));
}
const near = (a, b, tol) => Math.abs(a - b) <= tol;
const fix = (v) => (Math.round(v * 1000) / 1000).toString();

/* ---------------------------------------------------------------- what the sources say
   real: the value in the table and its mark, in the order of the table; vars: a $variable of the job and its value;
   full: the value that leads to the real sample. NJP 19 083003 and thesis Jörg 2019 (p. 36 to 40, 79, 80, 113);
   LSA 8 63 and thesis Jörg p. 96, 97; Nat. Commun. 13 6597, its supplement, thesis Schulz 2025 p. 31;
   OE 30(6) 9869, thesis Schulz p. 42; LSA 9 150; bachelor thesis Bayazeed 2020. */
const SOURCES = {
  "honeycomb-block": {
    family: "waveguides", how: "holes", doi: "10.1088/1367-2630/aa7c82", year: 2017,
    real: [["1.40 ± 0.03", "stated"], ["0.49 ± 0.03", "stated"], [0.42, "computed"], ["0.89 ± 0.01", "stated"], ["85 ± 3", "stated"], ["467.5", "computed"], ["435 = 15 rows of 29", "read"], ["about 45 × 45", "read"], ["SU8, another resist", "stated"], ["1.59 and 1.54", "stated"], [0.05, "computed"], [20, "stated"], [0.5, "chosen"], ["0.1 and 0.25", "stated"], [20000, "stated"], ["threshold + 2 % of full power", "stated"], [1.2, "stated"], ["90 % sideways, 85 % in height", "stated"], ["right-handed", "chosen"]],
    vars: { a: 1.4, rc: 0.49, rs: 0.89, turn: 85, hatch: 0.1, slice: 0.25 }, speed: 20000, full: { cols: 29, rows: 15, height: 468, edge: 5, gridh: 20 }, finished: /90 % .*85 % .*1\.2 µm/,
  },
  "ssh-chain": {
    family: "waveguides", how: "holes", doi: "10.1038/s41377-019-0172-8", year: 2019,
    real: [["0.52 ± 0.03", "stated"], ["1.42 ± 0.02", "stated"], ["1.69 ± 0.01", "stated"], [0.38, "computed"], ["1.36 ± 0.04", "stated"], ["979, 783, 588, 392 and 200", "stated"], [833, "stated"], [29, "read"], [9, "read"], ["about 52 × 53", "read"], ["SU8, another resist", "stated"], ["1.59 and 1.54", "stated"], [0.05, "computed"], [20, "stated"], [0.5, "chosen"], ["0.1 and 0.25", "stated"], [20000, "stated"], ["threshold + 2 % of full power", "stated"]],
    vars: { d1: 1.42, d2: 1.69, rc: 0.52, amp: 1.36, length: 200, hatch: 0.1, slice: 0.25 }, speed: 20000, full: { side: 14, height: 833, length: 979, gridh: 20 }, finished: /90 % .*85 % .*1\.2 µm/,
  },
  "quadrupole": {
    family: "waveguides", how: "holes", doi: "10.1038/s41467-022-33894-6", year: 2022,
    real: [[0.5, "stated"], ["1.3 and 0.6", "stated"], ["2.1 and 1.6", "stated"], [3.7, "computed"], [0.23, "computed"], ["5 × 5", "stated"], [1000, "stated"], [2.1, "stated"], ["about 100 and 88", "read"], ["SU8, another resist", "stated"], ["1.59 and 1.54", "stated"], [0.05, "computed"], ["more than the inside", "stated"], ["0.1 and 0.25", "stated"], ["eight openings and a post under each cell", "chosen"]],
    vars: { in: 2.1, out: 1.6, rc: 0.5, long: 1.3, short: 0.6, hatch: 0.1, slice: 0.25 }, speed: 20000, full: { cells: 5, height: 1000, ri: 44, ro: 50 }, finished: /does not say by how much/,
  },
  "zigzag-cores": {
    family: "waveguides", how: "cores", doi: "10.1364/OE.447921", year: 2022,
    real: [[1.3, "stated"], [4, "stated"], ["45, 30, 0, 40 and 50", "stated"], [6.13, "computed"], [2000, "stated"], [36, "read"], ["about 15", "read"], ["75 %", "stated"], ["32 %", "stated"], [0.006, "stated"], [20000, "stated"], ["0.1 and 0.25", "stated"], ["top dipped into PGMEA for 1 minute, then 60 s of UV light", "stated"]],
    vars: { angle: 40, d: 4, rc: 1.3, hatch: 0.1, slice: 0.25 }, speed: 5000, full: { guides: 36, height: 2000 },
  },
  "diamond-chain": {
    family: "waveguides", how: "cores", doi: "10.1038/s41377-020-00385-6", year: 2020,
    real: [[1.9, "stated"], [5.5, "stated"], [1.7, "computed"], [7.78, "computed"], [21, "stated"], ["250, 500, 750 and 1000", "stated"], ["60 % and 35 %", "stated"], [0.008, "stated"], [20000, "stated"], ["0.1 and 0.25", "stated"], ["none", "stated"]],
    vars: { d: 5.5, rc: 1.9, hatch: 0.1, slice: 0.25 }, speed: 5000, full: { diamonds: 6, height: 1000 },
  },
  "test-block": {
    family: "waveguides", how: "holes", doi: null, year: 2020,
    real: [["1, 2, 3, 4 and 5", "stated"], [13, "read"], ["about 5 and 10", "read"], ["about 100 and 80", "read"], ["at least 175", "read"], ["37 %", "stated"], ["40 to 70 %", "stated"], [20000, "stated"], ["0.1 and 0.25", "stated"], ["2 to 5 µm filled, 1 µm not", "stated"], [1.5, "chosen"]],
    vars: { first: 1, more: 1, dx: 5, hatch: 0.1, slice: 0.25 }, speed: 10000, full: { rows: 5, holes: 13, dy: 10, ri: 40, ro: 50, height: 175 },
  },
  "infiltration-base": {
    family: "base", how: "solid", doi: null, year: 2020,
    real: [[20, "stated"], ["about 100", "read"], [80, "chosen"], ["about 11", "read"], ["about 25", "read"], ["30 and 30", "stated"], ["about 250", "read"], ["about 100", "read"], ["20 and 20", "read"], ["about 15 and 10", "read"], ["about 230", "read"], [20, "chosen"], ["about 600 × 460", "read"], ["at least 175", "read"], ["90 %", "stated"]],
    vars: { scale: 0.1 }, speed: 250, full: { scale: 1, half: 0, bt: 192 },
  },
};
const ORDER = Object.keys(SOURCES);

/* ---------------------------------------------------------------- help */
/** The value of a $variable, as written in its first line. */
function value(script, name) { const m = new RegExp("^var \\$" + name + " = ([-\\d.]+)(?= |$)", "m").exec(script); return m ? +m[1] : NaN; }
/** The job with other values. */
function change(script, set) {
  return Object.keys(set).reduce(function (t, name) {
    const n = t.replace(new RegExp("^(var \\$" + name + " = )[-\\d.]+", "m"), "$1" + set[name]);
    if (n === t && value(t, name) !== set[name]) throw new Error("no line for $" + name);
    return n;
  }, script);
}
/** Run, write and develop a job as the lab does: the same cells, the same report. */
function study(x, script) {
  const s = L.begin(script, { objective: x.objective, resist: x.resist, work: 6e7 });
  if (!s.field) throw new Error(x.id + ": " + JSON.stringify(s.result.problems[0]));
  s.field.addUntil(Infinity, Infinity);
  L.finish(s);
  s.report = L.report(s);
  s.facts = (s.report[0] && s.report[0].facts) || {};
  return s;
}
function stands(s) { return s.facts.verdict === "stands" && s.dev.stats.washedParts === 0 && s.dev.stats.washedVolume === 0 && s.dev.stats.overVolume === 0; }
/** The hole round a place: walk outwards until the polymer begins. The middle is the middle of its area. */
function hole(f, x, y, z) {
  const n = 32, rs = [];
  for (let q = 0; q < n; q++) {
    const c = Math.cos(2 * Math.PI * q / n), d = Math.sin(2 * Math.PI * q / n);
    let t = 0;
    while (t < 4 && f.sample(x + t * c, y + t * d, z) < 1) t += 0.005;
    rs.push([t, c, d]);
  }
  const area = rs.reduce((a, r) => a + r[0] * r[0], 0), at = (i) => rs.reduce((a, r) => a + r[0] * r[0] * r[0] * r[i], 0) / area * 2 / 3;
  return { r: Math.sqrt(area / n), min: Math.min.apply(null, rs.map((r) => r[0])), max: Math.max.apply(null, rs.map((r) => r[0])), x: x + at(1), y: y + at(2) };
}
/** Half the way through a hole along x and along y. */
function halves(f, x, y, z) {
  const go = (dx, dy) => { let t = 0; while (t < 4 && f.sample(x + t * dx, y + t * dy, z) < 1) t += 0.005; return t; };
  return [(go(1, 0) + go(-1, 0)) / 2, (go(0, 1) + go(0, -1)) / 2];
}
/** All the heights at which the walls of a block are measured. */
function heights(z0, z1, step) { const out = []; for (let z = z0; z <= z1 + 1e-9; z += step) out.push(z); return out; }
/** Fill the empty (or the solid) samples from some seeds, where `free` allows it; returns the marks. */
function flood(f, seeds, solid, free) {
  const nx = f.dims[0], ny = f.dims[1], nz = f.dims[2], XY = nx * ny, mark = new Uint8Array(nx * ny * nz), stack = [];
  const push = function (p) {
    if (mark[p] || (f.data[p] >= 1) !== solid) return;
    if (free) { const i = p % nx, j = (p / nx | 0) % ny, k = p / XY | 0; if (!free(f.box[0][0] + i * f.cell[0], f.box[0][1] + j * f.cell[1], f.box[0][2] + k * f.cell[2])) return; }
    mark[p] = 1; stack.push(p);
  };
  seeds.forEach(push);
  while (stack.length) {
    const p = stack.pop(), i = p % nx, j = (p / nx | 0) % ny, k = p / XY | 0;
    if (i > 0) push(p - 1); if (i < nx - 1) push(p + 1);
    if (j > 0) push(p - nx); if (j < ny - 1) push(p + nx);
    if (k > 0) push(p - XY); if (k < nz - 1) push(p + XY);
  }
  return mark;
}
function node(f, x, y, z) {
  const u = [x, y, z].map((v, a) => Math.max(0, Math.min(f.dims[a] - 1, Math.round((v - f.box[0][a]) / f.cell[a]))));
  return u[0] + f.dims[0] * (u[1] + f.dims[1] * u[2]);
}
/** One solid piece, and no closed bubble in it. */
function onePiece(f) {
  const N = f.data.length, seen = new Uint8Array(N);
  let parts = 0;
  for (let p = 0; p < N; p++) if (f.data[p] >= 1 && !seen[p]) { parts++; const m = flood(f, [p], true); for (let q = 0; q < N; q++) if (m[q]) seen[q] = 1; }
  const XY = f.dims[0] * f.dims[1], rim = [];
  for (let p = N - XY; p < N; p++) rim.push(p);
  const out = flood(f, rim, false);
  let bubbles = 0;
  for (let p = 0; p < N; p++) if (f.data[p] < 1 && !out[p]) bubbles++;
  return { parts, bubbles };
}

/** Channels of a block between z0 and z1. at: one function of z per channel -> [x, y]; r: the radius the source gives.
    pairs: [i, j, distance]. */
function channels(id, s, at, r, z0, z1, pairs, tol) {
  const f = s.field, zs = heights(z0 + 0.2, z1 - 0.2, 0.25), all = at.map((c) => zs.map((z) => hole(f, c(z)[0], c(z)[1], z)));
  const flat = [].concat.apply([], all), mean = flat.reduce((a, h) => a + h.r, 0) / flat.length;
  ok(flat.every((h) => near(h.r, r, tol)), id + ": radius of all " + at.length + " channels, over the whole height", fix(mean) + " µm, wanted " + r + " ± " + tol);
  ok(flat.every((h) => h.min > r - 0.06 && h.max < r + 0.06), id + ": round", { min: +fix(Math.min.apply(null, flat.map((h) => h.min))), max: +fix(Math.max.apply(null, flat.map((h) => h.max))) });
  let off = 0;
  all.forEach((hs, i) => hs.forEach((h, k) => { const c = at[i](zs[k]); off = Math.max(off, Math.hypot(h.x - c[0], h.y - c[1])); }));
  ok(off < 0.05, id + ": every channel at its place at every height", "worst " + fix(off) + " µm");
  if (pairs.length) {
    let worst = 0, thin = Infinity;
    pairs.forEach((p) => zs.forEach((z, k) => {
      const a = all[p[0]][k], b = all[p[1]][k], d = Math.hypot(a.x - b.x, a.y - b.y);
      worst = Math.max(worst, Math.abs(d - p[2]));
      thin = Math.min(thin, f.sample((a.x + b.x) / 2, (a.y + b.y) / 2, z));
    }));
    ok(worst < 0.03, id + ": distances of " + pairs.length + " pairs of neighbours", "worst " + fix(worst) + " µm away");
    ok(thin > 1.2, id + ": a hard wall in the middle between neighbours, at every height", "weakest place " + fix(thin) + " × the dose that hardens");
  }
  open(id, s, at, z0, z1);
}
/** Open below and above: the space under the block is reached from the side, every channel from that space and from above;
    inside the block no channel leads to another one or out through a side. */
function open(id, s, at, z0, z1) {
  const f = s.field, low = [], nx = f.dims[0], ny = f.dims[1];
  for (let k = 0; f.box[0][2] + k * f.cell[2] < z0 - 0.4; k++) for (let i = 0; i < nx; i++) low.push(i + nx * ny * k, i + nx * (ny - 1 + ny * k));
  const below = flood(f, low, false, (x, y, z) => z < z1 - 0.3), top = [];
  for (let p = f.data.length - nx * ny; p < f.data.length; p++) top.push(p);
  const above = flood(f, top, false, (x, y, z) => z > z0 + 0.3), zm = (z0 + z1) / 2;
  ok(at.every((c) => below[node(f, c(zm)[0], c(zm)[1], zm)] && above[node(f, c(zm)[0], c(zm)[1], zm)]), id + ": all " + at.length + " channels open below, through the feet, and above");
  const inside = (x, y, z) => z > z0 + 0.3 && z < z1 - 0.3, met = at.map((c) => { const m = flood(f, [node(f, c(zm)[0], c(zm)[1], zm)], false, inside); return at.map((d) => m[node(f, d(zm)[0], d(zm)[1], zm)]).reduce((a, b) => a + b, 0) + m[node(f, f.box[0][0], 0, zm)]; });
  ok(met.every((n) => n === 1), id + ": no channel leads into another one or out through a side");
}
/** Cores in a weaker block. at: [x, y] of each core. */
function cores(id, s, at, r, z1, weakBox) {
  const f = s.field, zs = heights(0.5, z1 - 0.3, 0.5), nx = f.dims[0];
  const inCore = at.map((c) => Math.min.apply(null, zs.map((z) => f.sample(c[0], c[1], z))));
  let least = Infinity, most = 0, n = 0;
  const steps = (a, b) => heights(a, b, 0.2);
  steps(-weakBox[0], weakBox[0]).forEach((x) => steps(-weakBox[1], weakBox[1]).forEach((y) => {
    if (at.some((c) => Math.hypot(x - c[0], y - c[1]) < r + 0.35)) return;
    zs.forEach((z) => { const v = f.sample(x, y, z); least = Math.min(least, v); most = Math.max(most, v); n++; });
  }));
  ok(least > 2, id + ": the weaker block is solid everywhere", "weakest of " + n + " places " + fix(least) + " × the dose that hardens");
  const ratio = Math.min.apply(null, inCore) / most;
  ok(ratio > 2.5, id + ": every core got clearly more than the block", "at least " + fix(ratio) + " times");
  // the edge of a core: half way between the two doses
  const edge = (least + most) / 2, half = (Math.min.apply(null, inCore) + edge) / 2;
  let lo = Infinity, hi = 0, off = 0;
  at.forEach((c) => zs.forEach(function (z) {
    const p = heights(0, 23, 1).map(function (q) { const a = q * Math.PI / 12; let t = 0; while (t < 4 && f.sample(c[0] + t * Math.cos(a), c[1] + t * Math.sin(a), z) > half) t += 0.01; return [t, Math.cos(a), Math.sin(a)]; });
    const m = p.reduce((a, q) => a + q[0], 0) / 24;
    lo = Math.min(lo, m); hi = Math.max(hi, m);
    off = Math.max(off, Math.hypot(p.reduce((a, q) => a + q[0] * q[1], 0) / 12, p.reduce((a, q) => a + q[0] * q[2], 0) / 12));
  }));
  ok(near(lo, r, 0.1) && near(hi, r, 0.1), id + ": radius of the cores", fix(lo) + " to " + fix(hi) + " µm, wanted " + r);
  ok(off < 0.05, id + ": every core at its place", "worst " + fix(off) + " µm");
  const one = onePiece(f);
  ok(one.parts === 1 && one.bubbles === 0, id + ": one piece without a bubble", one);
}

/* ---------------------------------------------------------------- 1. the list */
{
  const ids = G.list.filter((x) => SOURCES[x.id]).map((x) => x.id);
  ok(JSON.stringify(ids) === JSON.stringify(ORDER) && G.list.length === ORDER.length, "seven structures in the order of the menu", ids.join(" "));
  ok(G.list[0].id === "honeycomb-block", "the first structure of the list is the block that a visitor sees first");
  const first = G.list.map((x) => x.script.split("\n")[0]);
  ok(first.every((t, i) => /^% \S.{8,}/.test(t) && first.indexOf(t) === i), "the first line of every job is a comment of its own");
  ok(["wg-row", "wg-helix", "wg-honeycomb", "wg-block"].every((id) => G.get(id) && G.get(id).family === "waveguides"), "the old names of the practice pieces open a waveguide block");
}

/* ---------------------------------------------------------------- 2. the numbers and the texts */
G.list.forEach(function (x) {
  const S = SOURCES[x.id];
  if (!S || (only && x.id !== only)) return;
  ok(x.family === S.family && x.how === S.how && x.paper.year === S.year && x.objective === "63x-dill" && x.resist === "ip-dip", x.id + ": family, kind, year and machine");
  ok(S.doi ? x.paper.url === "https://doi.org/" + S.doi : x.paper.url === "", x.id + ": link of the source", x.paper.url || "a bachelor thesis without a public address");
  ok(JSON.stringify(x.real.map((r) => [r.value, r.mark])) === JSON.stringify(S.real), x.id + ": the " + S.real.length + " real sizes and their marks, as in the sources", x.real.map((r, i) => [r.value, r.mark, S.real[i]]).filter((q) => JSON.stringify(q.slice(0, 2)) !== JSON.stringify(q[2])));
  ok(x.real.every((r) => r.what && r.where && typeof r.unit === "string" && (r.mark === "chosen" || /p\. \d|figure|table|minus|times|turns|apart|\+|cos/.test(r.where))), x.id + ": every number says where it stands or how it is worked out");
  const wrong = Object.keys(S.vars).filter((n) => value(x.script, n) !== S.vars[n]);
  ok(!wrong.length && new RegExp("^ScanSpeed " + S.speed + "(?= |$)", "m").test(x.script), x.id + ": the job has these sizes in its $variables", wrong);
  ok(JSON.stringify(x.full.map((f) => [f.name, f.value])) === JSON.stringify(Object.keys(S.full).map((n) => ["$" + n, S.full[n]])) && x.full.every((f) => f.note && !isNaN(value(x.script, f.name.slice(1)))), x.id + ": the values that lead to the real sample");
  const lines = x.script.split("\n"), wide = lines.filter((l) => l.length > 44);
  ok(!wide.length && lines.length < 360, x.id + ": readable: " + lines.length + " lines, none longer than 44 characters", wide);
  ok(/^var \$/m.test(x.script) && x.script.split("\n").filter((l) => /^var \$\w+ = [\d.]+ /.test(l)).length >= 3 && /chosen/.test(x.script), x.id + ": the sizes stand at the top, with their origin");
  const text = [x.title, x.note, x.what, x.section, x.script].concat(x.real.map((r) => r.what + " " + r.where), x.full.map((f) => f.note)).join("\n");
  ok(!/\b(safe|tested|ready to print|perfect|guarantee)|[‘’“”—–]|\.gwl/i.test(text), x.id + ": no promise in the texts, plain characters");
  // the hollow blocks are written with the finished sizes: the group wrote larger ones, and the page and the print file say so
  ok(S.finished ? S.finished.test(x.finished || "") && /shrink/.test(x.finished) : !x.finished, x.id + ": says whether its sizes are the finished ones");
  ok(S.finished ? /SU8/.test(x.script) : !/SU8/.test(x.script), x.id + ": names the resist that fills the channels");
  ok(/^FindInterfaceAt 0 .*\n% \(for a print 0\.5/m.test(x.script), x.id + ": says why z starts at the glass and what a print takes");
  ok(x.note.length < 130 && /\.$/.test(x.note) && x.what.length < 520 && x.section.length < 560, x.id + ": short texts", [x.note.length, x.what.length, x.section.length]);
});

/* ---------------------------------------------------------------- 3, 4 and 6. run, develop, measure, print file */
function basics(x) {
  const s = study(x, x.script), bad = s.result.problems, warn = s.report.filter((r) => /^(bad|warn|error)/.test(r.level));
  ok(s.result.ok && !bad.length && !warn.length, x.id + ": runs without a problem, the report has no warning", bad.concat(warn).map((p) => p.code).join(" "));
  ok(stands(s), x.id + ": stands, no loose part, nothing burnt", { kept: Math.round(s.dev.stats.keptVolume), washed: s.dev.stats.washedParts, over: s.dev.stats.overVolume });
  ok(s.fine && s.facts.basis === "field", x.id + ": the cells are fine enough for the verdict", "cell " + fix(s.field.cell[0]) + " µm, " + s.field.data.length + " cells");
  if (x.cut) {
    const a = "xyz".indexOf(x.cut.axis);
    ok(a >= 0 && x.cut.at > s.field.box[0][a] && x.cut.at < s.field.box[1][a], x.id + ": the cut goes through the print", x.cut);
  }
  // a word in the picture points at polymer
  (x.labels || []).forEach((q) => ok(x.labels.length <= 3 && q.text.length <= 24 && /^(left|right)$/.test(q.side) && [-0.3, -0.15, 0, 0.15, 0.3].some((a) => [-0.3, -0.15, 0, 0.15, 0.3].some((b) => [-0.3, -0.15, 0, 0.15, 0.3].some((c) => s.field.sample(q.at[0] + a, q.at[1] + b, q.at[2] + c) >= 1))), x.id + ": the word “" + q.text + "” points at the print", q.at));
  ok(x.view && x.view.elevation > 10 && x.view.elevation < 80, x.id + ": a view of its own");
  const file = Export.print({ result: s.result, job: s.job, report: s.report, objective: x.objective, resist: x.resist }, { name: x.id });
  ok(file.ok && file.proof && file.proof.same && file.proof.worst < 1, x.id + ": print file, read back the same", file.ok ? { lines: file.stats.lines, worst: file.proof.worst } : file.why);
  return s;
}
/** The size of a job without its field: many seconds are saved for the large ones. */
function runs(x, set, name) {
  const r = GWL.run(change(x.script, set));
  ok(r.ok && !r.problems.length, x.id + ": " + name, { paths: r.events.length });
  return r;
}
/** How many holes one layer has: the pieces with the laser off, put together over the lines. */
function holesIn(r, z) {
  const found = [];
  r.events.forEach(function (e) {
    if (e.type !== "path" || !Array.isArray(e.power) || !near(e.points[0][2], z, 1e-6)) return;
    for (let i = 1; i < e.points.length; i++) if (e.power[i] === 0 && e.power[i - 1] === 0) {
      const p = [e.points[i - 1][0], e.points[i][0], e.points[i][1]], old = found.filter((q) => p[2] - q[2] < 0.11 && p[0] < q[1] && p[1] > q[0])[0];
      if (old) { old[0] = p[0]; old[1] = p[1]; old[2] = p[2]; } else found.push(p);
    }
  });
  return found.length;
}
const TESTS = {
  "honeycomb-block": function (x) {
    const s = basics(x), a = 1.4, dx = a * Math.sqrt(3) / 2, dy = 1.5 * a, z0 = value(x.script, "gridh"), high = value(x.script, "height"), z1 = z0 + high, cols = 5, rows = 4;
    // at half height all channels go straight up; from there the screw turns 360 degrees in 85 µm, first towards x
    const my = 0.89 * (1 - Math.cos(Math.PI * high / 85)) / 2;
    const at = [], where = [], pairs = [];
    for (let m = 0; m < rows; m++) for (let i = 0; i < cols; i++) {
      const cx = (i - 2) * dx, cy = (m - 1.5) * dy + ((i + m) % 2 ? -1 : 1) * a / 4 - my;
      where.push([cx, cy]);
      at.push(function (z) { const t = 2 * Math.PI * (z - z0 - high / 2) / 85; return [cx + 0.89 * Math.sin(t), cy + 0.89 * (1 - Math.cos(t))]; });
    }
    where.forEach((p, i) => where.forEach((q, j) => { if (j > i && Math.hypot(p[0] - q[0], p[1] - q[1]) < 1.41) pairs.push([i, j, 1.4]); }));
    const near3 = where.map((p, i) => pairs.filter((q) => q[0] === i || q[1] === i).length);
    ok(Math.max.apply(null, near3) === 3 && Math.min.apply(null, near3) >= 1, x.id + ": a honeycomb: at most three neighbours", pairs.length + " pairs");
    channels(x.id, s, at, 0.49, z0, z1, pairs, 0.02);
    const low = hole(s.field, at[7](z0 + 0.2)[0], at[7](z0 + 0.2)[1], z0 + 0.2), top = hole(s.field, at[7](z1 - 0.2)[0], at[7](z1 - 0.2)[1], z1 - 0.2);
    ok(near(top.x - low.x, 2 * 0.89 * Math.sin(Math.PI * (high - 0.4) / 85), 0.05) && Math.abs(top.y - low.y) < 0.03, x.id + ": the channels lean along x, so the cut along x shows it", fix(top.x - low.x) + " µm from bottom to top");
    ok(x.labels[0].text === "leans " + (2 * 0.89 * Math.sin(Math.PI * high / 85)).toFixed(1) + " µm over " + high + " µm", x.id + ": the word in the picture gives the computed lean", x.labels[0].text);
    // the wall of a cut channel is smooth: along x a line can end anywhere, so the wall follows the round channel without steps
    const edge = heights(z0 + 0.5, z1 - 0.5, 0.05).map((z) => { const c = at[12](z); let t = c[0]; while (s.field.sample(t, x.cut.at, z) < 1) t += 0.002; return t - c[0] - Math.sqrt(0.49 * 0.49 - (x.cut.at - c[1]) * (x.cut.at - c[1])); });
    ok(x.cut.axis === "y" && Math.max.apply(null, edge) - Math.min.apply(null, edge) < 0.03, x.id + ": smooth walls in the cut", fix(Math.max.apply(null, edge) - Math.min.apply(null, edge)) + " µm between its farthest and nearest place, seen from a straight tube that leans");
    const one = onePiece(s.field);
    ok(one.parts === 1 && one.bubbles === 0, x.id + ": one piece without a bubble", one);
    if (QUICK) return;
    const r = runs(x, { cols: 29, rows: 15, edge: 5, height: 0.5 }, "one layer of the whole block runs");
    ok(holesIn(r, value(x.script, "gridh")) === 435, x.id + ": with 435 channels");
    // $miss 1: the paper changes "an outer waveguide at the zigzag edge" (figure 1): of the zigzag of the last row one that stands out
    // and has two neighbours, not one between them that has three
    const q = study(x, change(x.script, { miss: 1 })), gone = at[18](z0 + 4.5);
    ok(near3[18] === 2 && near3[17] === 3 && where[18][1] === Math.max.apply(null, where.map((p) => p[1])) && where[18][1] - where[17][1] > 0.69, x.id + ": the channel that $miss 1 leaves out is an outer one: two neighbours, and none lies further out");
    ok(stands(q) && q.fine && holesIn(q.result, z0 + 4.5) === 19 && q.field.sample(gone[0], gone[1], z0 + 4.5) > 1.2 && [16, 17].every((i) => near(hole(q.field, at[i](z0 + 4.5)[0], at[i](z0 + 4.5)[1], z0 + 4.5).r, 0.49, 0.02)), x.id + ": $miss 1 leaves out one channel at the edge and no other");
    runs(x, { cols: 2, rows: 2, height: 90 }, "a whole turn runs");
  },
  "ssh-chain": function (x) {
    const s = basics(x), z0 = value(x.script, "gridh"), z1 = z0 + 9;
    const places = [-6.22, -4.8, -3.11, -1.69, 0, 1.69, 3.11, 4.8, 6.22];        // 1.69, + 1.42, + 1.69, + 1.42
    const at = places.map((p) => (z) => [p, p ? 0 : 1.36 * Math.sin(2 * Math.PI * (0.04 + (z - z0 - 4.5) / 200))]);
    const pairs = [[0, 1, 1.42], [1, 2, 1.69], [2, 3, 1.42], [5, 6, 1.42], [6, 7, 1.69], [7, 8, 1.42]];
    channels(x.id, s, at, 0.52, z0, z1, pairs, 0.02);
    const f = s.field, zm = z0 + 4.5;
    const low = hole(f, 0, at[4](z0 + 0.3)[1], z0 + 0.3).y, high = hole(f, 0, at[4](z1 - 0.3)[1], z1 - 0.3).y;
    ok(near(low, 0.15, 0.05) && near(high, 0.52, 0.05) && f.sample(0, 0, z0 + 1) < 1 && x.cut.at === 0, x.id + ": the middle channel stands in the row below and has left it above", { low: +fix(low), high: +fix(high) });
    const one = onePiece(f);
    ok(one.parts === 1 && one.bubbles === 0, x.id + ": one piece without a bubble", one);
    if (QUICK) return;
    [0, 0.25, 0.75].forEach(function (w) {
      const t = study(x, change(x.script, { wave: w })), y = 1.36 * Math.sin(2 * Math.PI * w), h = hole(t.field, 0, y, zm);
      ok(stands(t) && t.fine && near(h.r, 0.52, 0.02) && near(h.y, y, 0.03) && near(h.x, 0, 0.03), x.id + ": $wave " + w + " puts the middle channel to y = " + fix(y), { r: +fix(h.r), y: +fix(h.y) });
    });
    ok(holesIn(runs(x, { side: 14, height: 0.5 }, "one layer of a whole chain runs"), z0) === 29, x.id + ": with 29 channels");
  },
  "quadrupole": function (x) {
    const s = basics(x), z0 = value(x.script, "foot"), z1 = z0 + value(x.script, "height"), q = Math.SQRT1_2, h = 3.7 * q, c = 2.1 * q;
    // four cells round the middle; the lattice stands on its corner and is moved up by 0.35
    const cells = [[-h, 0], [h, 0], [0, -h], [0, h]].map((p) => [p[0], p[1] + 0.35]), round = [];
    cells.forEach((p) => { round.push([p[0] - c, p[1]], [p[0] + c, p[1]]); });
    channels(x.id, s, round.map((p) => () => p), 0.5, z0, z1, [], 0.02);
    const lie = cells.map((p) => [p[0], p[1] + c]), stand = cells.map((p) => [p[0], p[1] - c]), zs = heights(z0 + 0.2, z1 - 0.2, 0.5), f = s.field;
    const size = (list) => { const all = [].concat.apply([], list.map((p) => zs.map((z) => halves(f, p[0], p[1], z)))); return [0, 1].map((i) => all.reduce((a, v) => a + v[i], 0) / all.length); };
    const a = size(lie), b = size(stand);
    ok(near(a[0], 1.3, 0.05) && near(a[1], 0.6, 0.05), x.id + ": the lying ovals, half axes", a.map(fix).join(" and ") + " µm, wanted 1.3 and 0.6");
    ok(near(b[0], 0.6, 0.05) && near(b[1], 1.3, 0.05), x.id + ": the standing ovals, half axes", b.map(fix).join(" and ") + " µm, wanted 0.6 and 1.3");
    // (the upper and lower edge of a hole lie on lines 0.1 µm apart, so a half axis is right to 0.05)
    // distances: 2.1 inside a cell, 1.6 to the next cell
    const ovals = lie.concat(stand), d = [];
    round.forEach((p) => ovals.forEach((o) => { const v = Math.hypot(p[0] - o[0], p[1] - o[1]); if (v < 2.2) d.push([v, p, o]); }));
    ok(d.length === 24 && d.every((e) => near(e[0], 2.1, 1e-6) || near(e[0], 1.6, 1e-6)) && d.filter((e) => e[0] < 1.7).length === 8, x.id + ": 16 links of 2.1 µm inside the cells, 8 of 1.6 µm between them");
    // the thinnest wall: along the line from a round channel to the oval, some place must be hard
    let thin = Infinity;
    d.forEach((e) => zs.forEach((z) => { let m = 0; for (let t = 0.2; t < 0.8; t += 0.02) m = Math.max(m, f.sample(e[1][0] + t * (e[2][0] - e[1][0]), e[1][1] + t * (e[2][1] - e[1][1]), z)); thin = Math.min(thin, m); }));
    ok(thin > 1.2, x.id + ": a hard wall between every round channel and its ovals", "weakest wall " + fix(thin) + " × the dose that hardens");
    open(x.id + ", ovals", s, ovals.map((p) => () => p), z0, z1);
    const ring = f.sample(5.85, 0, z0 + 2), block = f.sample(3.6, 3.6, z0 + 2);
    ok(ring > 1.4 * block, x.id + ": the ring got more than the inside", { ring: +fix(ring), inside: +fix(block) });
    const one = onePiece(f);
    ok(one.parts === 1 && one.bubbles === 0, x.id + ": one piece without a bubble", one);
    if (QUICK) return;
    const t = study(x, change(x.script, { in: 1.6, out: 2.1 }));
    ok(stands(t) && t.fine && [[-h - 1.6 * q, 0.35], [h + 1.6 * q, 0.35]].every((p) => near(hole(t.field, p[0], p[1], z0 + 2).r, 0.5, 0.03)), x.id + ": with $in and $out swapped it is the other sample, and it stands too");
    const many = holesIn(runs(x, { cells: 5, ri: 44, ro: 50, height: 0.5 }, "one layer with the large ring runs"), z0 + 0.25);
    ok(many === 100, x.id + ": with 25 cells of four channels", many + " holes");
  },
  "zigzag-cores": function (x) {
    const s = basics(x), deg = Math.PI / 180, place = (angle) => [-2, -1, 0, 1, 2].map((i) => [i * 4 * Math.cos(angle * deg), (Math.abs(i) % 2 ? -0.5 : 0.5) * 4 * Math.sin(angle * deg)]);
    const at = place(40);
    ok(near(Math.hypot(at[0][0] - at[1][0], at[0][1] - at[1][1]), 4, 1e-9) && near(at[2][0] - at[0][0], 6.13, 0.005), x.id + ": 4 µm to the next core, 6.13 µm to the second one");
    cores(x.id, s, at, 1.3, 6.5, [at[4][0] + 1.4, at[0][1] + 1.4]);
    ok(x.cut.axis === "y" && near(x.cut.at, at[1][1], 0.002), x.id + ": the cut goes through the middles of the two cores in front");
    if (QUICK) return;
    [50].forEach(function (w) {
      const t = study(x, change(x.script, { angle: w })), p = place(w), v = p.map((c) => t.field.sample(c[0], c[1], 2));
      ok(stands(t) && t.fine && Math.min.apply(null, v) > 15 && t.field.sample((p[2][0] + p[3][0]) / 2, (p[2][1] + p[3][1]) / 2, 2) < 10, x.id + ": $angle " + w + " stands, with the cores at their places", { core: +fix(Math.min.apply(null, v)) });
    });
    runs(x, { guides: 36, height: 0.5 }, "36 cores run");
  },
  "diamond-chain": function (x) {
    const s = basics(x), h = 5.5 * Math.SQRT1_2, at = [[-h, 0], [0, h], [0, -h], [h, 0]];
    const links = [];
    at.forEach((a, i) => at.forEach((b, j) => { const d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (j > i && d < 5.6) links.push(d); }));
    ok(links.length === 4 && links.every((d) => near(d, 5.5, 1e-9)), x.id + ": one diamond, four sides of 5.5 µm");
    cores(x.id, s, at, 1.9, 8, [h + 2, h + 2]);
    ok(x.cut.axis === "y" && near(x.cut.at, -h, 0.002), x.id + ": the cut goes through the middle of the core in front");
    if (QUICK) return;
    const t = study(x, change(x.script, { diamonds: 2, height: 4 })), two = [[-2 * h, 0], [-h, h], [-h, -h], [0, 0], [h, h], [h, -h], [2 * h, 0]];
    ok(stands(t) && t.fine && two.every((c) => t.field.sample(c[0], c[1], 2) > 12) && [-h, h].every((c) => t.field.sample(c, 0, 2) < 8), x.id + ": two diamonds, 4 µm high, stand, with seven cores at their places");
    runs(x, { diamonds: 6, height: 0.5 }, "six diamonds run");
  },
  "test-block": function (x) {
    const s = basics(x), z0 = value(x.script, "foot"), z1 = z0 + 4, rows = [[3.6, 1], [0.3, 2], [-3, 3]], f = s.field;
    const wide = (t, y) => { const all = [].concat.apply([], [-5, 0, 5].map((c) => heights(z0 + 0.3, z1 - 0.3, 0.4).map((z) => hole(t.field, c, y, z)))); return { d: 2 * all.reduce((a, h) => a + h.r, 0) / all.length, all }; };
    rows.forEach(function (r) {
      const w = wide(s, r[0]);
      ok(w.d < r[1] && w.d > r[1] - 0.2 && w.all.every((h) => h.min > r[1] / 2 - 0.13 && h.max - h.min < 0.07 && Math.hypot(h.y - r[0]) < 1e9 && near(h.y, r[0], 0.03)), x.id + ": the holes of " + r[1] + " µm are round, at their place and a little narrower", fix(w.d) + " µm wide");
    });
    ok(fix(Math.round(wide(s, 3.6).d * 100) / 100) === "0.83" && /come out 0\.83 µm wide/.test(x.section), x.id + ": the width in the text is the measured one");
    const at = [].concat.apply([], rows.map((r) => [-5, 0, 5].map((c) => () => [c, r[0]])));
    open(x.id, s, at, z0, z1);
    ok(f.sample(7.9, 0, z0 + 2) > 1.4 * f.sample(2.5, 0.3, z0 + 2), x.id + ": the ring got more than the inside", { ring: +fix(f.sample(7.9, 0, z0 + 2)), inside: +fix(f.sample(2.5, 0.3, z0 + 2)) });
    const one = onePiece(f);
    ok(one.parts === 1 && one.bubbles === 0, x.id + ": one piece without a bubble", one);
    if (QUICK) return;
    const t = study(x, change(x.script, { block: 80 })), w = rows.map((r) => wide(t, r[0]).d), less = rows.map((r, i) => wide(s, r[0]).d - w[i]);
    ok(stands(t) && t.fine && w[0].toFixed(2) === "0.73" && /they are 0\.73 µm wide/.test(x.section) && less.every((d) => d > 0.05 && d < 0.15), x.id + ": with $block 80 every hole is about 0.1 µm narrower, as the text says", { wide: w.map((v) => +fix(v)), less: less.map((v) => +fix(v)) });
    const many = holesIn(runs(x, { rows: 5, holes: 13, dy: 10, ri: 40, ro: 50, height: 0.5 }, "one layer with the large ring runs"), z0 + 0.25);
    ok(many === 65, x.id + ": with five rows of 13 holes", many + " holes");
  },
  "infiltration-base": function (x) {
    const s = basics(x), f = s.field, hard = (a, b, z) => f.sample(a, b, z) >= 1, k = 0.1;
    // sizes on the glass and above it, in the units of the job: the real ones divided by ten
    const reach = (from, dir, z, solid) => { let t = 0; while (t < 40 && (f.sample(from[0] + t * dir[0], from[1] + t * dir[1], z) >= 1) === solid) t += 0.01; return t; };
    const low = 1.2;
    [["wall in the ring", 11 * k, () => 2 * reach([1, 0], [0, 1], low, true), 0.1],
      ["inside of the ring", 80 * k, () => { const d = [Math.SQRT1_2, Math.SQRT1_2]; return 2 * (reach([1.5 * d[0], 1.5 * d[1]], d, low, false) + 1.5); }, 0.15],
      ["outside of the ring", 100 * k, () => { const d = [Math.SQRT1_2, Math.SQRT1_2]; return 2 * (reach([4.5 * d[0], 4.5 * d[1]], d, low, true) + 4.5); }, 0.15],
      ["gap of a tunnel", 15 * k, () => reach([0, 15], [1, 0], low, false) + reach([0, 15], [-1, 0], low, false), 0.12],
      ["wall of a tunnel", 10 * k, () => { const g = reach([0, 15], [1, 0], low, false); return reach([g + 0.05, 15], [1, 0], low, true) + 0.05; }, 0.15],
      ["bar", 20 * k, () => reach([15, 0], [0, 1], low, true) + reach([15, 0], [0, -1], low, true), 0.15],
      ["cross, along the bar at the top", 30 * k, () => reach([25, 0], [1, 0], 2.8, true) + reach([25, 0], [-1, 0], 2.8, true), 0.7],
      ["height of a cross", 30 * k, () => { let z = 0.3; while (hard(25, 0, z)) z += 0.01; return z; }, 0.15],
      ["height of the ring", 20 * k, () => { let z = 0.3; const d = 4.5 * Math.SQRT1_2; while (hard(d, d, z)) z += 0.01; return z; }, 0.15],
      ["end of a tunnel", 230 * k, () => 15 + reach([1.2, 15], [0, 1], low, true), 0.15],
      ["whole length of the bars at the glass", 600 * k, () => 25 + 25 + reach([25, 0], [1, 0], 0.2, true) + reach([-25, 0], [-1, 0], 0.2, true), 1.5],
    ].forEach(function (m) { const v = m[2](); ok(near(v, m[1], m[3]), x.id + ": " + m[0], fix(v) + " µm, wanted " + fix(m[1])); });
    ok([[0, 4.5], [0, -4.5]].every((p) => !hard(p[0], p[1], low)) && [[0.9, 4.5], [-0.9, 4.5]].every((p) => !hard(p[0], p[1], low)), x.id + ": the two openings of the ring are open");
    // the way of the two liquids: in a tunnel, in the ring, and up the channels; not across the open space beside them
    // (beside the half block the ring has no lid: there the liquid is looked at only below the top of the wall)
    const way = (g, y0, lid) => flood(g, [node(g, 0, y0, low)], false, (a, b, z) => (Math.abs(b) < 24 && z < 1.8 && Math.abs(a) < 1.6) || (Math.hypot(a, b) < 4.4 && z < (a < 0 || lid ? 3.6 : 1.8)));
    const channel = [[-2.55, 1.9], [-0.85, 1.9], [-2.55, -1.9], [-0.85, -1.9]], up = way(f, 20), down = way(f, -20);
    ok(channel.every((c) => (up[node(f, c[0], c[1], 3)] === 1) === (c[1] > 0) && (down[node(f, c[0], c[1], 3)] === 1) === (c[1] < 0)), x.id + ": the liquid of one tunnel reaches the channels of its half and no other one");
    ok(channel.every((c) => heights(2.1, 3.7, 0.2).every((z) => near(hole(f, c[0], c[1], z).r, 0.5, 0.1))), x.id + ": four open channels in the half block", heights(2.1, 3.7, 0.4).map((z) => +fix(hole(f, -2.55, 1.9, z).r)));
    const one = onePiece(f);
    ok(one.parts <= 4, x.id + ": the parts stand on the glass", one);
    if (QUICK) return;
    const t = study(x, change(x.script, { half: 0 })), g = t.field, all = channel.concat(channel.map((c) => [-c[0], c[1]])), u = way(g, 20, true), d = way(g, -20, true);
    ok(stands(t) && t.fine && all.every((c) => (u[node(g, c[0], c[1], 3)] === 1) === (c[1] > 0) && (d[node(g, c[0], c[1], 3)] === 1) === (c[1] < 0)), x.id + ": the whole block stands, eight channels, four for each liquid");
    runs(x, { scale: 1 }, "at the real size it runs");
  },
};
ORDER.forEach(function (id) { if (!only || only === id) TESTS[id](G.get(id)); });

console.log(passed + " passed, " + failed + " failed");
process.exitCode = failed ? 1 : 0;
