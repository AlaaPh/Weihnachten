#!/usr/bin/env node
/* Tests of assets/lab/sim.js (PrintSim), the physics of the print lab.
 * Run:  node tools/lab/test-sim.js
 * Node's assert only. One line per group, then "N passed, 0 failed"; exits non-zero on failure.
 *
 * The reference in most groups is the plain definition of the model, written out here once more
 * without any closed form: dose = sum over short time steps of P^2 * dt * I^2(distance to the focus).
 */
"use strict";
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const ROOT = path.join(__dirname, "..", "..");
const S = require(path.join(ROOT, "assets", "lab", "sim.js"));

let passed = 0, failed = 0;
function group(name, fn) {
  try {
    const info = fn();
    passed++;
    console.log("ok    " + name + (info ? "   [" + info + "]" : ""));
  } catch (e) {
    failed++;
    console.log("FAIL  " + name + "\n      " + String((e && e.message) || e).split("\n").join("\n      "));
  }
}
function close(actual, expected, tol, what) {
  assert.ok(Math.abs(actual - expected) <= tol, (what || "value") + ": " + actual + " is not within " + tol + " of " + expected);
}
function rel(actual, expected, tol, what) {
  assert.ok(Math.abs(actual - expected) <= tol * Math.abs(expected), (what || "value") + ": " + actual + " differs from " + expected + " by more than " + tol * 100 + " %");
}
const ms = () => Number(process.hrtime.bigint()) / 1e6;

/* ---- the model, written out independently (module 3: w0 = 238 nm, zR = 416 nm) ---- */
const W0 = 0.238, ZR = 0.416;
// the squared intensity of the focus, 1 in the centre
function I2(dx, dy, dz) {
  const s = 1 + dz * dz / (ZR * ZR);
  return Math.exp(-4 * (dx * dx + dy * dy) / (W0 * W0 * s)) / (s * s);
}
// IP-Dip with the 63x objective: a long line at 35 % and 10000 µm/s just reaches the threshold.
// The threshold dose in units of percent² × seconds (the constant in front of P² cancels):
const TH_PERCENT = 35, TH_SPEED = 10000;
const DOSE_TH = TH_PERCENT * TH_PERCENT * (Math.sqrt(Math.PI) / 2) * W0 / TH_SPEED;
// exposures: { a, b, power, speed } (a moving focus) or { at, power, ms } (a resting one)
function bruteDose(exposures, p, stepUm) {
  let sum = 0;
  for (const e of exposures) {
    if (e.at) { sum += e.power * e.power * (e.ms / 1000) * I2(p[0] - e.at[0], p[1] - e.at[1], p[2] - e.at[2]); continue; }
    const d = [e.b[0] - e.a[0], e.b[1] - e.a[1], e.b[2] - e.a[2]], L = Math.hypot(d[0], d[1], d[2]);
    const n = Math.max(50, Math.ceil(L / (stepUm || 0.004))), dt = L / e.speed / n;
    for (let m = 0; m < n; m++) {
      const f = (m + 0.5) / n;
      sum += e.power * e.power * dt * I2(p[0] - e.a[0] - d[0] * f, p[1] - e.a[1] - d[1] * f, p[2] - e.a[2] - d[2] * f);
    }
  }
  return sum / DOSE_TH;
}
function toEvents(exposures) {
  return exposures.map((e, i) => e.at
    ? { type: "dot", index: i, line: e.line || i + 1, at: e.at, power: e.power, exposure: e.ms, stage: e.stage || [0, 0] }
    : { type: "path", index: i, line: e.line || i + 1, points: e.points || [e.a, e.b], power: e.power, speed: e.speed, scan: e.scan || "galvo", stage: e.stage || [0, 0], text: false });
}
function fieldOf(exposures, box, cells, extra) {
  const job = S.plan(toEvents(exposures), {});
  const f = S.field(job, Object.assign({ box, cells }, extra || {}));
  assert.deepStrictEqual(f.addUntil(Infinity).done, true);
  return f;
}
function maxError(f, exposures, floor) {
  const [nx, ny, nz] = f.dims; let worst = 0, checked = 0;
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const v = f.data[i + nx * (j + ny * k)];
    const p = [f.box[0][0] + i * f.cell[0], f.box[0][1] + j * f.cell[1], f.box[0][2] + k * f.cell[2]];
    const b = bruteDose(exposures, p);
    if (b < (floor || 0)) continue;
    worst = Math.max(worst, Math.abs(v - b)); checked++;
  }
  return { worst, checked };
}
const ratioOf = (power, speed) => (power / TH_PERCENT) ** 2 * (TH_SPEED / speed);
const powerFor = (ratio, speed) => TH_PERCENT * Math.sqrt(ratio * (speed || TH_SPEED) / TH_SPEED);

/* ------------------------------------------------------------------------------------------- */

group("module 3: the voxel of the reference objective, to the last digit", () => {
  const o = S.optics({ na: 1.4, n: 1.52, wavelength: 0.78 });
  assert.strictEqual(o.w0, 0.238);
  assert.strictEqual(o.zR, 0.416);
  // the function of modules/03-voxel/index.html, in nanometres
  const mod3 = (ratio) => ratio <= 1 ? { lateral: 0, axial: 0 } : { lateral: 238 * Math.sqrt(Math.log(ratio)), axial: 2 * 416 * Math.sqrt(Math.sqrt(ratio) - 1) };
  for (const ratio of [1.0001, 1.05, 1.2, 1.44, 2, 3.2, 5]) {
    const v = o.voxel(ratio), m = mod3(ratio);
    close(v.width * 1000, m.lateral, 1e-9, "width at ratio " + ratio);
    close(v.length * 1000, m.axial, 1e-9, "length at ratio " + ratio);
    assert.ok(v.length > v.width || ratio < 1.01, "a voxel is longer than wide");
  }
  // what the page shows: GAIN 5, 60 % and 8 ms -> ratio 1.44; 100 % and 10 ms -> ratio 5
  const a = o.voxel(5 * 0.6 * 0.6 * 0.8), b = o.voxel(5);
  assert.deepStrictEqual([Math.round(a.width * 1000), Math.round(a.length * 1000)], [144, 372]);
  assert.deepStrictEqual([Math.round(b.width * 1000), Math.round(b.length * 1000)], [302, 925]);
  assert.strictEqual(o.voxel(1), null);
  assert.strictEqual(o.voxel(0.4), null);
  // the default of the model is this very objective
  const d = S.optics();
  assert.deepStrictEqual([d.w0, d.zR], [0.238, 0.416]);
  assert.deepStrictEqual([S.model({}).optics.w0, S.model({}).optics.zR], [0.238, 0.416]);
  // NA = n sin(half angle): 67 degrees; the squared focus is about 2.7 times longer than wide
  close(o.halfAngle, 67, 0.2, "half angle");
  const fwhm = o.voxel(2);
  close(fwhm.length / fwhm.width, 2.7, 0.05, "aspect of the squared focus");
  close(o.voxelDoseAt(3, 0, 0), 3, 1e-12);
  close(o.voxelDoseAt(3, o.voxel(3).width / 2, 0), 1, 1e-12, "the dose on the edge of the voxel is the threshold");
  close(o.voxelDoseAt(3, 0, o.voxel(3).length / 2), 1, 1e-12);
  return "5 × threshold: " + Math.round(b.width * 1000) + " nm × " + Math.round(b.length * 1000) + " nm";
});

group("other objectives: the scaling rule, and presets with a source for every number", () => {
  const ref = S.optics({ na: 1.4, n: 1.52, wavelength: 0.78 });
  const o = S.optics({ na: 0.8, n: 1.52, wavelength: 0.78 });
  rel(o.w0, 0.238 * 1.4 / 0.8, 1e-12, "w0 scales with 1 / NA");
  const ax = (na, n) => n - Math.sqrt(n * n - na * na);
  rel(o.zR, 0.416 * ax(1.4, 1.52) / ax(0.8, 1.52), 1e-12, "zR scales with 1 / (n - sqrt(n² - NA²))");
  assert.ok(o.zR / o.w0 > ref.zR / ref.w0, "a lower NA gives a more stretched focus");
  const green = S.optics({ na: 1.4, n: 1.52, wavelength: 0.52 });
  rel(green.w0, 0.238 * 520 / 780, 1e-12); rel(green.zR, 0.416 * 520 / 780, 1e-12);
  rel(S.optics({ na: 1.4, n: 1.52, wavelength: 780 }).w0, 0.238, 1e-12, "a wavelength in nanometres is understood");
  const impossible = S.optics({ na: 1.4, n: 1.33 });
  assert.ok(impossible.clamped && isFinite(impossible.zR) && impossible.na < 1.33, "the NA cannot exceed the index of the medium");
  close(S.optics({ na: 0.8, n: 1.48 }).halfAngle, Math.asin(0.8 / 1.48) * 180 / Math.PI, 1e-9);
  // presets
  assert.ok(S.objectives["63x"] && S.resists["ip-dip"]);
  for (const key in S.objectives) {
    const ob = S.objectives[key];
    for (const f of ["name", "na", "immersion", "n", "field", "workingDistance"]) assert.ok(ob[f] !== undefined && ob[f] !== null, key + "." + f);
    for (const f of ["na", "n", "field", "workingDistance"]) assert.ok(typeof ob.sources[f] === "string" && ob.sources[f].length > 10, "source of " + key + "." + f);
  }
  for (const key in S.resists) {
    const r = S.resists[key];
    for (const f of ["name", "note", "n", "thresholdPercent", "referenceSpeed", "damagePercent", "shrink"]) assert.ok(r[f] !== undefined, key + "." + f);
    for (const f of ["n", "thresholdPercent", "referenceSpeed", "damagePercent", "damageExponent", "shrink"]) assert.ok(typeof r.sources[f] === "string" && r.sources[f].length > 10, "source of " + key + "." + f);
    assert.ok(r.shrink >= 0.05 && r.shrink <= 0.2, "shrinkage inside the range the course gives");
    assert.ok(S.objectives[r.objective], key + " names its objective");
    // the starting recipe of the resist lies inside its own writing window
    const M = S.model({ objective: r.objective, resist: key }), w = M.window(r.recipe.speed);
    assert.ok(r.recipe.power > w.threshold && r.recipe.power < w.damage, key + ": recipe inside the window");
  }
  assert.strictEqual(S.machine.referencePowerMw, 50);
  const m25 = S.model({ objective: "25x", resist: "ip-s" });
  return "25× in IP-S: w0 " + m25.optics.w0.toFixed(3) + " µm, zR " + m25.optics.zR.toFixed(3) + " µm, half angle " + m25.optics.halfAngle.toFixed(1) + "°";
});

group("a long line: the closed form against the plain time sum", () => {
  const o = S.optics(), M = S.model({});
  let worst = 0;
  for (const [power, speed] of [[45, 10000], [60, 10000], [30, 2500], [80, 40000]]) {
    const ratio = ratioOf(power, speed);
    rel(M.lineRatio(power, speed), ratio, 1e-12, "lineRatio");
    const line = [{ a: [-6, 0, 0], b: [6, 0, 0], power, speed }];
    for (const [y, z] of [[0, 0], [0.05, 0], [0.12, 0], [0, 0.2], [0, 0.5], [0.1, 0.3], [0.2, 0.6], [0.3, 1.0]]) {
      const numeric = bruteDose(line, [0, y, z]), formula = o.lineDoseAt(ratio, y, z);
      worst = Math.max(worst, Math.abs(numeric - formula) / formula);
      rel(numeric, formula, 2e-4, "dose at y " + y + ", z " + z + " for " + power + " % at " + speed);
    }
    // the hardened line: where the numeric dose crosses the threshold
    if (ratio > 1) {
      const cross = (f) => { let lo = 0, hi = 3; for (let i = 0; i < 50; i++) { const mid = (lo + hi) / 2; if (f(mid) >= 1) lo = mid; else hi = mid; } return 2 * lo; };
      const size = o.lineSize(ratio);
      close(cross((y) => bruteDose(line, [0, y, 0])), size.width, 2e-4, "width");
      close(cross((z) => bruteDose(line, [0, 0, z])), size.height, 2e-4, "height");
      rel(size.width, W0 * Math.sqrt(Math.log(ratio)), 1e-12);
      rel(size.height, 2 * ZR * Math.sqrt(Math.pow(ratio, 2 / 3) - 1), 1e-12);
      const seg = S.plan(toEvents(line), {}).segments[0];
      rel(seg.ratio, ratio, 1e-12); rel(seg.width, size.width, 1e-12); rel(seg.height, size.height, 1e-12);
      assert.strictEqual(seg.state, power > 85 * Math.pow(speed / 10000, 0.1) ? "over" : "ok");
    }
  }
  assert.strictEqual(o.lineSize(0.99), null);
  // a line is taller than a voxel of the same peak dose (exponent 2/3 against 1/2), and as wide
  assert.ok(o.lineSize(2).height > o.voxel(2).length);
  assert.strictEqual(o.lineSize(2).width, o.voxel(2).width);
  return "largest relative difference " + worst.toExponential(1);
});

group("dose goes with P² / v: twice the speed and √2 times the power write the same line", () => {
  const a = S.plan(toEvents([{ a: [-3, 0, 0.3], b: [3, 0.4, 0.3], power: 42, speed: 8000 }]), {});
  const b = S.plan(toEvents([{ a: [-3, 0, 0.3], b: [3, 0.4, 0.3], power: 42 * Math.SQRT2, speed: 16000 }]), {});
  rel(b.segments[0].ratio, a.segments[0].ratio, 1e-12);
  rel(b.segments[0].width, a.segments[0].width, 1e-12);
  rel(b.segments[0].height, a.segments[0].height, 1e-12);
  rel(b.duration, a.duration / 2, 1e-12, "and it takes half the time");
  const box = [[-3.5, -0.6, 0], [3.5, 1, 1.4]], cells = [71, 33, 29];
  const fa = S.field(a, { box, cells }), fb = S.field(b, { box, cells });
  fa.addUntil(Infinity); fb.addUntil(Infinity);
  let worst = 0, peak = 0;
  for (let i = 0; i < fa.data.length; i++) { worst = Math.max(worst, Math.abs(fa.data[i] - fb.data[i])); peak = Math.max(peak, fa.data[i]); }
  assert.ok(peak > 1 && worst < 1e-5, "the two dose fields agree (difference " + worst + ")");
  // and the two factors on their own
  const M = S.model({});
  rel(M.lineRatio(80, 10000), 4 * M.lineRatio(40, 10000), 1e-12, "twice the power: four times the dose");
  rel(M.lineRatio(40, 20000), M.lineRatio(40, 10000) / 2, 1e-12, "twice the speed: half the dose");
  rel(M.dotRatio(40, 2), 2 * M.dotRatio(40, 1), 1e-12, "a resting exposure: dose goes with the time");
  rel(M.dotRatio(80, 1), 4 * M.dotRatio(40, 1), 1e-12);
  // a resting exposure against the definition: P² t over the threshold dose
  rel(M.dotRatio(50, 0.02), 50 * 50 * 0.00002 / DOSE_TH, 1e-12);
  return "ratio " + a.segments[0].ratio.toFixed(4) + " both times, fields differ by " + worst.toExponential(1);
});

group("the dose field equals the time sum: short, slanted, climbing and vertical lines, corners, dots", () => {
  const cases = {
    "short slanted line": [{ a: [-0.3, -0.2, 0.5], b: [0.45, 0.25, 0.5], power: 55, speed: 10000 }],
    "line climbing at 30°": [{ a: [-0.8, -0.1, 0.2], b: [0.8, 0.2, 0.2 + 1.628 * Math.tan(Math.PI / 6)], power: 50, speed: 10000 }],
    "line climbing at 80°": [{ a: [-0.1, 0, 0.2], b: [0.1, 0.05, 0.2 + 0.2062 * Math.tan(80 * Math.PI / 180)], power: 30, speed: 10000 }],
    "vertical line": [{ a: [0.1, -0.05, 0.1], b: [0.1, -0.05, 1.3], power: 30, speed: 10000 }],
    "corner": [{ points: [[-0.6, -0.3, 0.4], [0.2, -0.3, 0.4], [0.2, 0.5, 0.7]], a: [-0.6, -0.3, 0.4], b: [0.2, -0.3, 0.4], power: 48, speed: 12000 },
      { skip: true, a: [0.2, -0.3, 0.4], b: [0.2, 0.5, 0.7], power: 48, speed: 12000 }],
    "resting exposures": [{ at: [0.1, 0.05, 0.6], power: 40, ms: 0.04 }, { at: [-0.3, 0.2, 0.9], power: 25, ms: 0.2 }]
  };
  // curves made of very short pieces: a level circle (40 nm pieces) and a rising spiral (80 nm pieces)
  for (const [name, step, rise] of [["circle of short pieces", 0.08, 0], ["climbing curve of short pieces", 0.16, 0.12]]) {
    const pts = [];
    for (let a = 0; a <= 2 * Math.PI + 1e-9; a += step) pts.push([0.5 * Math.cos(a), 0.5 * Math.sin(a), 0.5 + rise * a]);
    cases[name] = pts.slice(1).map((p, i) => ({ a: pts[i], b: p, power: 45, speed: 10000, skip: i > 0, points: i ? undefined : pts }));
  }
  const box = [[-1, -0.6, 0], [1, 0.6, 1.6]], cells = [21, 13, 17];
  let report = [];
  for (const name in cases) {
    const all = cases[name], events = toEvents(all.filter((e) => !e.skip));
    const job = S.plan(events, {}), f = S.field(job, { box, cells, cut: 1e-7 });
    f.addUntil(Infinity);
    const err = maxError(f, all, 0);
    let peak = 0; for (const v of f.data) peak = Math.max(peak, v);
    assert.ok(peak > 0.5, name + ": something is exposed");
    // level lines and dots are exact; a climbing line is a staircase or a row of dots, good to 0.5 % of its peak
    const tol = /climbing|corner|vertical|circle/.test(name) ? 0.005 * Math.max(1, peak) : 0.0005;
    assert.ok(err.worst < tol, name + ": largest difference " + err.worst + " at a peak of " + peak);
    report.push((err.worst / peak * 100).toFixed(2) + " %");
  }
  // with the default cut-off (1 % of the threshold per pass) every field stays within about that 1 %
  let cutWorst = 0;
  for (const name in cases) {
    const all = cases[name], f = fieldOf(all.filter((e) => !e.skip), box, cells);
    assert.strictEqual(f.cut, 0.01);
    let peak = 0; for (const v of f.data) peak = Math.max(peak, v);
    const err = maxError(f, all, 0).worst, passes = all.filter((e) => !e.skip).length;
    cutWorst = Math.max(cutWorst, err);
    // A straight pass is off by at most the cut-off. A curve is cut piece by piece: where the far
    // tails of many pieces meet (above and below the middle of a small circle) more is missing.
    const allowed = /short pieces/.test(name) ? 0.06 : 0.0101 * passes + (/climbing|corner/.test(name) ? 0.005 * peak : 0);
    assert.ok(err <= allowed, name + ": error with the cut-off " + err);
  }
  // the peak dose of a climbing line: the model's slope factor against the time sum
  const M = S.model({});
  for (const deg of [15, 30, 60, 80, 90]) {
    const c = Math.cos(deg * Math.PI / 180), s = Math.sin(deg * Math.PI / 180), H = 40;
    const numeric = bruteDose([{ a: [-H * c, 0, -H * s], b: [H * c, 0, H * s], power: 40, speed: 10000 }], [0, 0, 0], 0.01);
    rel(M.lineRatio(40, 10000, deg), numeric, deg === 90 ? 2e-3 : 1e-3, "peak dose of a line climbing at " + deg + "°");
  }
  rel(M.lineRatio(40, 10000, 90) / M.lineRatio(40, 10000, 0), Math.sqrt(Math.PI) * ZR / W0, 1e-9, "vertical against horizontal: √π zR / w0");
  return "largest differences, as a share of the peak dose: " + report.join(", ") + "; with the 1 % cut-off at most " + cutWorst.toFixed(4) + " threshold doses";
});

group("proximity: doses add, and two lines merge below the spacing the model gives", () => {
  const o = S.optics(), ratio = 1.5, power = powerFor(ratio), dc = o.mergeSpacing(ratio);
  rel(dc, W0 * Math.sqrt(Math.log(2 * ratio)), 1e-12);
  // the same number from the dose itself: the spacing at which the dose halfway between the lines is the threshold
  let lo = 0.05, hi = 1;
  for (let i = 0; i < 60; i++) { const mid = (lo + hi) / 2; if (2 * o.lineDoseAt(ratio, mid / 2, 0) >= 1) lo = mid; else hi = mid; }
  close(lo, dc, 1e-9, "merge spacing");
  const box = [[-0.2, -0.5, -0.7], [0.2, 0.5, 0.7]], cells = [5, 201, 71];
  const pair = (d) => [{ a: [-4, -d / 2, 0], b: [4, -d / 2, 0], power, speed: 10000 }, { a: [-4, d / 2, 0], b: [4, d / 2, 0], power, speed: 10000 }];
  // count the separate hardened regions in the cross-section through the middle of the lines
  function regions(f) {
    const [nx, ny, nz] = f.dims, i = (nx - 1) / 2, seen = new Uint8Array(ny * nz); let count = 0;
    const hard = (j, k) => f.data[i + nx * (j + ny * k)] >= 1;
    for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) {
      if (seen[j + ny * k] || !hard(j, k)) continue;
      count++;
      const stack = [[j, k]]; seen[j + ny * k] = 1;
      while (stack.length) {
        const [a, b] = stack.pop();
        for (const [da, db] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const c = a + da, e = b + db;
          if (c < 0 || e < 0 || c >= ny || e >= nz || seen[c + ny * e] || !hard(c, e)) continue;
          seen[c + ny * e] = 1; stack.push([c, e]);
        }
      }
    }
    return count;
  }
  const near = fieldOf(pair(0.92 * dc), box, cells, { substrateZ: null }), far = fieldOf(pair(1.08 * dc), box, cells, { substrateZ: null });
  assert.strictEqual(regions(near), 1, "8 % closer than the merge spacing: one hardened region");
  assert.strictEqual(regions(far), 2, "8 % further apart: two separate lines");
  assert.ok(near.sample(0, 0, 0) > 1 && far.sample(0, 0, 0) < 1, "the dose halfway between the lines");
  rel(far.sample(0, 0, 0), 2 * o.lineDoseAt(ratio, 1.08 * dc / 2, 0), 2e-3, "is the sum of the two skirts");
  // each line alone is narrower than the gap it bridges together with its neighbour
  assert.ok(o.lineSize(ratio).width < 0.92 * dc);
  // superposition, sample by sample, and no dependence on the order or the time between the lines
  const both = pair(0.3), fa = fieldOf([both[0]], box, cells, { substrateZ: null }), fb = fieldOf([both[1]], box, cells, { substrateZ: null });
  const fab = fieldOf(both, box, cells, { substrateZ: null }), fba = fieldOf([both[1], both[0]], box, cells, { substrateZ: null });
  let worst = 0;
  for (let i = 0; i < fab.data.length; i++) worst = Math.max(worst, Math.abs(fab.data[i] - fa.data[i] - fb.data[i]), Math.abs(fab.data[i] - fba.data[i]));
  assert.ok(worst < 1e-6, "doses of separate exposures add (difference " + worst + ")");
  // a dense row hardens although every line alone is below the threshold
  const weak = [], p = powerFor(0.8);
  for (let i = -4; i <= 4; i++) weak.push({ a: [-4, i * 0.15, 0], b: [4, i * 0.15, 0], power: p, speed: 10000 });
  const dense = fieldOf(weak, box, cells, { substrateZ: null });
  assert.ok(S.plan(toEvents(weak), {}).segments.every((s) => s.state === "under" && s.width === 0));
  assert.ok(dense.sample(0, 0, 0) > 1, "nine weak lines 150 nm apart harden together");
  return "at " + ratio + " × threshold the lines merge below " + Math.round(dc * 1000) + " nm";
});

group("development: what stands on the substrate stays, what floats is washed away", () => {
  const power = powerFor(2), box = [[-3, -1.5, 0], [3, 1.5, 3]], cells = [61, 31, 31];
  const standing = { a: [-2, -0.8, 0], b: [2, -0.8, 0], power, speed: 10000 };
  const floating = { a: [-2, 0.6, 2], b: [2, 0.6, 2], power, speed: 10000 };
  let f = fieldOf([standing], box, cells), d = S.develop(f, { substrateZ: 0 });
  assert.ok(d.stats.keptVolume > 0 && d.stats.washedVolume === 0 && d.stats.washedParts === 0, "a line on the substrate stays");
  assert.ok(d.kept instanceof Float32Array && d.washed instanceof Float32Array && d.kept.length === f.data.length && d.washed.length === f.data.length);
  f = fieldOf([floating], box, cells); d = S.develop(f, { substrateZ: 0 });
  assert.ok(d.stats.keptVolume === 0 && d.stats.washedVolume > 0 && d.stats.washedParts === 1, "a line floating above it is washed away");
  assert.ok(d.kept.every((v) => v === 0));
  // both, and a second floating piece
  const far = { a: [-2, -0.8, 2.2], b: [-1, -0.8, 2.2], power, speed: 10000 };
  f = fieldOf([standing, floating, far], box, cells); d = S.develop(f);
  assert.strictEqual(d.stats.washedParts, 2);
  const vol = f.cell[0] * f.cell[1] * f.cell[2]; let hard = 0, kept = 0, washed = 0;
  for (let i = 0; i < f.data.length; i++) {
    if (f.data[i] >= 1) hard++;
    if (d.kept[i] > 0) { kept++; assert.strictEqual(d.kept[i], f.data[i]); assert.strictEqual(d.washed[i], 0); }
    if (d.washed[i] > 0) { washed++; assert.strictEqual(d.washed[i], f.data[i]); }
  }
  assert.strictEqual(kept + washed, hard, "every hardened cell is either kept or washed");
  close(d.stats.keptVolume, kept * vol, 1e-9); close(d.stats.washedVolume, washed * vol, 1e-9);
  assert.ok(d.kept[f.indexAt(0, -0.8, 0)] > 1 && d.washed[f.indexAt(0, 0.6, 2)] > 1);
  // a pillar from the standing line up to the floating one connects it: now it stays
  const bridge = [{ a: [0, -0.8, 0], b: [0, -0.8, 2], power: powerFor(1.2), speed: 10000 }, { a: [0, -0.8, 2], b: [0, 0.6, 2], power, speed: 10000 }];
  f = fieldOf([standing, floating, far].concat(bridge), box, cells); d = S.develop(f);
  assert.strictEqual(d.stats.washedParts, 1, "only the far piece is still loose");
  assert.ok(d.kept[f.indexAt(1.5, 0.6, 2)] > 1, "the bridged line is kept");
  // below the interface is glass: no resist, no dose, nothing kept
  f = fieldOf([{ a: [-2, 0, -0.2], b: [2, 0, -0.2], power, speed: 10000 }], [[-3, -1, -1], [3, 1, 1]], [61, 21, 21]);
  assert.strictEqual(f.firstLayer, 10);
  for (let i = 0; i < 61 * 21 * 10; i++) assert.strictEqual(f.data[i], 0);
  d = S.develop(f);
  assert.ok(d.stats.keptVolume > 0, "a line written 200 nm into the glass is anchored");
  // a box that does not reach the substrate cannot keep anything
  f = fieldOf([floating], [[-3, -1.5, 1], [3, 1.5, 3]], [61, 31, 21]); d = S.develop(f);
  assert.ok(!d.reachesSubstrate && d.stats.keptVolume === 0 && d.stats.washedVolume > 0);
  // over-exposed polymer is counted
  f = fieldOf([{ a: [-2, 0, 0], b: [2, 0, 0], power: 95, speed: 10000 }], box, cells); d = S.develop(f);
  assert.ok(f.over instanceof Uint8Array && d.stats.overVolume > 0 && d.stats.overVolume <= d.stats.keptVolume);
  // shrinkage is a display parameter: a smaller box around the foot of the structure
  const sb = S.shrunkBox([[-2, -1, 0], [2, 1, 4]], 0.1, 0);
  assert.deepStrictEqual(sb.map((p) => p.map((v) => Math.round(v * 1000) / 1000)), [[-1.8, -0.9, 0], [1.8, 0.9, 3.6]]);
  return "a floating line is washed away whole; a pillar to the substrate saves it";
});

group("field layout: data[x + nx * (y + ny * z)], first and last sample on the box (Stage3D.isosurface)", () => {
  // the reference of the 3D stage still says so
  const engine = fs.readFileSync(path.join(ROOT, "assets", "ENGINE.md"), "utf8");
  assert.ok(engine.includes("field[x + nx * (y + ny * z)]"), "ENGINE.md documents x running fastest");
  assert.ok(/bounds.*where the first and the last sample are/.test(engine), "ENGINE.md: bounds are the first and the last sample");
  const box = [[-2, -3, 0], [3, 2, 2.5]], cells = [51, 41, 26];            // steps 0.1, 0.125, 0.1
  const dot = { at: [1.3, -0.75, 0.9], power: 40, ms: 0.05 };              // on sample 33, 18, 9
  const f = fieldOf([dot], box, cells);
  assert.ok(f.data instanceof Float32Array);
  assert.strictEqual(f.data.length, 51 * 41 * 26);
  assert.deepStrictEqual(f.dims, cells);
  assert.deepStrictEqual(f.box, box);
  close(f.cell[0], 0.1, 1e-12); close(f.cell[1], 0.125, 1e-12); close(f.cell[2], 0.1, 1e-12);
  let best = 0;
  for (let i = 1; i < f.data.length; i++) if (f.data[i] > f.data[best]) best = i;
  assert.strictEqual(best, 33 + 51 * (18 + 41 * 9), "the peak sits at x index 33, y index 18, z index 9");
  assert.strictEqual(f.indexAt(1.3, -0.75, 0.9), best);
  const ratio = S.model({}).dotRatio(40, 0.05), o = S.optics();
  rel(f.data[best], ratio, 1e-5);
  // one step along each axis, read with the documented index order
  rel(f.data[best + 1], o.voxelDoseAt(ratio, 0.1, 0), 1e-4, "x + 1");
  rel(f.data[best + 51], o.voxelDoseAt(ratio, 0.125, 0), 1e-4, "y + 1");
  rel(f.data[best + 51 * 41], o.voxelDoseAt(ratio, 0, 0.1), 1e-4, "z + 1");
  assert.ok(f.data[best + 51 * 41] > f.data[best + 1], "the focus is longer along z than across");
  // the corners of the box are the first and the last sample
  const corners = fieldOf([{ at: [-2, -3, 0], power: 40, ms: 0.05 }, { at: [3, 2, 2.5], power: 40, ms: 0.1 }], box, cells);
  rel(corners.data[0], ratio, 1e-5); rel(corners.data[corners.data.length - 1], 2 * ratio, 1e-5);
  // maxCells: the grid fits the budget, with cells of one size sideways
  const g = S.field(S.plan(toEvents([dot]), {}), { box: [[0, 0, 0], [12, 12, 6]], maxCells: 120 * 120 * 60 });
  assert.ok(g.dims[0] * g.dims[1] * g.dims[2] <= 120 * 120 * 60 && g.dims[0] === g.dims[1] && g.dims[0] > 100);
  close(g.cell[0], g.cell[1], 1e-12);
  return "peak at index " + best + " of " + f.data.length;
});

group("addUntil: incremental, exact in time, within its budget; reset", () => {
  const ex = [];
  for (let l = 0; l < 4; l++) for (let r = -3; r <= 3; r++) {
    const c = r * 0.5, z = l * 0.4;
    ex.push(l % 2 ? { a: [c, -2, z], b: [c, 2, z + 0.1], power: 45, speed: 10000 } : { a: [-2, c, z], b: [2, c, z], power: 45, speed: 10000 });
  }
  ex.push({ at: [0.2, 0.3, 0.2], power: 50, ms: 0.5 });
  const job = S.plan(toEvents(ex), {}), box = [[-2.5, -2.5, 0], [2.5, 2.5, 2.2]], cells = [51, 51, 23];
  const whole = S.field(job, { box, cells });
  assert.deepStrictEqual(whole.addUntil(Infinity), { done: true, changed: true });
  assert.strictEqual(whole.time, job.duration);
  const before = Float32Array.from(whole.data);
  assert.deepStrictEqual(whole.addUntil(Infinity), { done: true, changed: false }, "what is in is never added again");
  assert.deepStrictEqual(whole.addUntil(job.duration / 2), { done: true, changed: false });
  assert.deepStrictEqual(Array.from(whole.data.subarray(0, 2000)), Array.from(before.subarray(0, 2000)));
  // the same job in 61 steps of time, each with a tiny budget
  const stepped = S.field(job, { box, cells });
  let calls = 0, unfinished = 0;
  for (let n = 1; n <= 61; n++) {
    const t = job.duration * n / 61;
    for (;;) { const r = stepped.addUntil(t, 0.02); calls++; if (r.done) break; unfinished++; assert.ok(calls < 100000); }
    assert.ok(Math.abs(stepped.time - t) < 1e-12, "time follows");
  }
  let worst = 0;
  for (let i = 0; i < before.length; i++) worst = Math.max(worst, Math.abs(before[i] - stepped.data[i]));
  assert.ok(worst < 1e-4, "stepping through time gives the same field (difference " + worst + ")");
  // everything at once, but in slices of 20 µs: many calls, the same field
  const sliced = S.field(job, { box, cells });
  let slices = 0, r0 = sliced.addUntil(Infinity, 0.02);
  assert.ok(!r0.done && r0.changed, "a budget of 20 µs is not enough for one go: done is false");
  assert.ok(sliced.time > 0 && sliced.time < job.duration, "and the field says how far it got");
  while (!sliced.addUntil(Infinity, 0.02).done) assert.ok(++slices < 100000);
  let worst2 = 0;
  for (let i = 0; i < before.length; i++) worst2 = Math.max(worst2, Math.abs(before[i] - sliced.data[i]));
  assert.ok(worst2 < 1e-4 && slices > 3, "slices of the budget give the same field (difference " + worst2 + ", " + slices + " slices)");
  // half-way through one line: the first half is written, the second is not
  const one = S.plan(toEvents([{ a: [-2, 0, 0.3], b: [2, 0, 0.3], power: 50, speed: 10000 }]), {});
  const half = S.field(one, { box, cells });
  half.addUntil(one.duration / 2);
  const full = S.optics().lineDoseAt(one.segments[0].ratio, 0, 0);
  rel(half.sample(-1, 0, 0.3), full, 2e-3, "behind the focus"); rel(half.sample(0, 0, 0.3), full / 2, 2e-3, "at the focus");
  assert.strictEqual(half.sample(1, 0, 0.3), 0, "ahead of the focus");
  half.addUntil(one.duration);
  rel(half.sample(1, 0, 0.3), full, 2e-3); rel(half.sample(0, 0, 0.3), full, 2e-3, "the two halves join without a seam");
  // reset
  half.reset();
  assert.ok(half.data.every((v) => v === 0) && half.time === 0);
  half.addUntil(Infinity);
  rel(half.sample(0.5, 0, 0.3), full, 2e-3);
  // a budget stops a large job early
  const big = [];
  for (let i = 0; i < 400; i++) big.push({ a: [-2, -2 + i * 0.01, 0.2 + (i % 20) * 0.1], b: [2, -2 + i * 0.01, 0.2 + (i % 20) * 0.1], power: 60, speed: 10000 });
  const bf = S.field(S.plan(toEvents(big), {}), { box, cells: [101, 101, 45] });
  const t0 = ms(), r = bf.addUntil(Infinity, 2), took = ms() - t0;
  assert.ok(!r.done && r.changed && took < 60, "stopped after its budget (took " + took.toFixed(1) + " ms)");
  assert.ok(bf.time > 0 && bf.time < 400 * 4 / 10000);
  return "61 time steps: difference " + worst.toExponential(1) + "; " + slices + " slices of 20 µs: " + worst2.toExponential(1) + "; a 2 ms budget returned after " + took.toFixed(1) + " ms";
});

group("plan: world coordinates, times, the timeline, per-point power", () => {
  const events = [
    { type: "setting", index: 0, line: 1, name: "ScanSpeed", value: 10000 },
    { type: "path", index: 1, line: 5, points: [[0, 0, 0], [10, 0, 0], [10, 10, 0]], power: 40, powerMw: 20, speed: 10000, scan: "galvo", stage: [0, 0], text: false },
    { type: "path", index: 2, line: 6, points: [[0, 5, 0.3], [4, 5, 0.3]], power: 40, powerMw: 20, speed: 10000, scan: "galvo", stage: [0, 0], text: false },
    { type: "path", index: 3, line: 7, points: [[0, 6, 0.3], [4, 6, 0.3]], power: 40, powerMw: 20, speed: 5000, scan: "galvo", stage: [0, 0], text: false },
    { type: "stage", index: 4, line: 8, from: [0, 0], to: [100, -50] },
    { type: "interface", index: 5, line: 9, at: 0.5 },
    { type: "wait", index: 6, line: 10, seconds: 2 },
    { type: "message", index: 7, line: 11, text: "second field" },
    { type: "path", index: 8, line: 12, points: [[1, 2, 0], [1, 5, 0]], power: 40, powerMw: 20, speed: 10000, scan: "galvo", stage: [100, -50], text: true },
    { type: "dot", index: 9, line: 13, at: [3, 3, 0.2], power: 60, powerMw: 30, exposure: 1, stage: [100, -50] }
  ];
  const job = S.plan(events, { objective: "63x", resist: "ip-dip", referencePowerMw: 50 });
  assert.strictEqual(job.segments.length, 5);
  assert.deepStrictEqual(job.segments.map((s) => s.line), [5, 5, 6, 7, 12]);
  assert.deepStrictEqual(job.segments.map((s) => s.event), [1, 1, 2, 3, 8]);
  assert.deepStrictEqual(job.segments[4].a, [101, -48, 0], "the stage position is added to x and y");
  assert.deepStrictEqual(job.segments[4].b, [101, -45, 0]);
  assert.deepStrictEqual(job.dots[0].at, [103, -47, 0.2]);
  for (const s of job.segments) { assert.strictEqual(s.power, 40); close(s.t1 - s.t0, Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1], s.b[2] - s.a[2]) / s.speed, 1e-15); }
  assert.deepStrictEqual(job.timeline.map((x) => x.kind), ["write", "jump", "write", "jump", "write", "stage", "interface", "wait", "write", "jump", "write"]);
  const tl = job.timeline, dur = (i) => tl[i].t1 - tl[i].t0;
  close(dur(0), 20 / 10000, 1e-12, "writing time = length / speed");
  close(dur(1), Math.hypot(10, 5, 0.3) / 10000 + 0.010, 1e-12, "a jump with a step in z: travel at the scan speed + the piezo settling time");
  close(dur(3), Math.hypot(4, 1) / 5000 + 0.002, 1e-12, "a jump in the plane: travel at the next scan speed + the galvo settling time");
  close(dur(4), 4 / 5000, 1e-12);
  close(dur(5), Math.hypot(100, 50) / 200, 1e-12, "stage move at 200 µm/s");
  const quick = S.plan([{ type: "stage", from: [0, 0], to: [100, 0], velocity: 50 }], {});
  close(quick.duration, 2, 1e-12, "a stage event may carry its own velocity");
  close(dur(6), S.machine.interfaceSeconds, 1e-12); close(dur(7), 2, 1e-12);
  close(dur(10), 0.001, 1e-12, "a point is exposed for its exposure time");
  for (let i = 1; i < tl.length; i++) close(tl[i].t0, tl[i - 1].t1, 1e-12, "the timeline has no gaps");
  close(job.duration, tl[tl.length - 1].t1, 1e-12);
  close(job.length, 20 + 4 + 4 + 3, 1e-12);
  close(job.writeTime, 20 / 10000 + 4 / 10000 + 4 / 5000 + 3 / 10000 + 0.001, 1e-12);
  assert.deepStrictEqual(job.bounds, [[0, -48, 0], [103, 10, 0.3]]);
  for (let i = 1; i < job.segments.length; i++) assert.ok(job.segments[i].t0 >= job.segments[i - 1].t1 - 1e-15);
  rel(job.dots[0].ratio, S.model({}).dotRatio(60, 1), 1e-12);
  assert.ok(job.dots[0].t0 >= job.segments[4].t1); close(job.dots[0].t1 - job.dots[0].t0, 0.001, 1e-12);
  // settings change the times
  const slow = S.plan([{ type: "setting", name: "StageVelocity", value: 100 }, { type: "setting", name: "PiezoSettlingTime", value: 300 }].concat(events), {});
  close(slow.timeline[5].t1 - slow.timeline[5].t0, Math.hypot(100, 50) / 100, 1e-12);
  close(slow.timeline[1].t1 - slow.timeline[1].t0, Math.hypot(10, 5, 0.3) / 10000 + 0.3, 1e-12);
  // the reference power: without powerMw the percent is turned into milliwatts
  const pc = S.plan([{ type: "path", points: [[0, 0, 0], [5, 0, 0]], power: 40, speed: 10000, scan: "galvo", stage: [0, 0] }], { referencePowerMw: 50 });
  rel(pc.segments[0].ratio, job.segments[0].ratio, 1e-12);
  const weakLaser = S.plan([{ type: "path", points: [[0, 0, 0], [5, 0, 0]], power: 40, speed: 10000, scan: "galvo", stage: [0, 0] }], { referencePowerMw: 20 });
  rel(weakLaser.segments[0].ratio, job.segments[0].ratio * (20 / 50) ** 2, 1e-12, "a 20 mW machine delivers less at the same percent");
  // per-point power: the dose follows the power along the line
  const ramp = S.plan([{ type: "path", line: 3, points: [[0, 0, 0], [8, 0, 0], [16, 0, 0]], power: [30, 60, 60], speed: 10000, scan: "galvo", stage: [0, 0] }], {});
  assert.ok(ramp.segments.length > 3, "the ramp is cut into pieces");
  for (let i = 1; i < ramp.segments.length; i++) assert.ok(ramp.segments[i].power >= ramp.segments[i - 1].power && ramp.segments[i].a[0] === ramp.segments[i - 1].b[0]);
  const lastSeg = ramp.segments[ramp.segments.length - 1];
  assert.strictEqual(lastSeg.power, 60); close(lastSeg.b[0], 16, 1e-12); close(ramp.length, 16, 1e-12);
  assert.ok(ramp.segments[0].power > 30 && ramp.segments[0].power < 36);
  // an empty job
  const empty = S.plan([], {});
  assert.deepStrictEqual([empty.segments.length, empty.duration, empty.length], [0, 0, 0]);
  assert.deepStrictEqual(empty.bounds, [[0, 0, 0], [0, 0, 0]]);
  assert.strictEqual(empty.findings[0].level, "note");
  assert.ok(S.field(empty, {}).addUntil(Infinity).done);
  return "duration " + job.duration.toFixed(3) + " s, of which writing " + (job.writeTime * 1000).toFixed(1) + " ms";
});

group("the writing window and the findings of plan", () => {
  const M = S.model({});
  const w = M.window(10000);
  close(w.threshold, 35, 1e-9); close(w.damage, 85, 1e-9);
  rel(M.window(40000).threshold, 70, 1e-9, "four times the speed: twice the threshold power");
  rel(M.window(20000).damage, 85 * Math.pow(2, 0.1), 1e-9, "the damage power depends on the speed only weakly");
  assert.ok(M.window(80000).threshold < M.window(80000).damage && M.window(120000).threshold > M.window(120000).damage, "at high speed the window closes");
  const run = (exposures, opts) => S.plan(toEvents(exposures), opts || {});
  const has = (job, level, re) => job.findings.some((f) => f.level === level && re.test(f.message));
  const good = run([{ a: [-5, 0, 0], b: [5, 0, 0], power: 50, speed: 10000, line: 4 }]);
  assert.strictEqual(good.segments[0].state, "ok");
  assert.deepStrictEqual(good.findings, [], "a sound line has no findings");
  // below the threshold: named with its source line, and with a way out
  let job = run([{ a: [-5, 0, 0], b: [5, 0, 0], power: 50, speed: 10000, line: 4 }, { a: [-5, 3, 0], b: [5, 3, 0], power: 20, speed: 10000, line: 7 }]);
  assert.deepStrictEqual(job.segments.map((s) => s.state), ["ok", "under"]);
  assert.deepStrictEqual([job.segments[1].width, job.segments[1].height], [0, 0]);
  let f = job.findings.find((x) => /below the threshold/.test(x.message));
  assert.ok(f && f.level === "warning" && f.line === 7 && /wash away/.test(f.message) && /source line 7/.test(f.message) && /35/.test(f.hint), JSON.stringify(f));
  job = run([{ a: [-5, 3, 0], b: [5, 3, 0], power: 20, speed: 10000, line: 7 }]);
  assert.ok(has(job, "error", /Every exposure is below the threshold/));
  // over-exposed
  job = run([{ a: [-5, 0, 0], b: [5, 0, 0], power: 95, speed: 10000, line: 9 }]);
  assert.strictEqual(job.segments[0].state, "over");
  f = job.findings.find((x) => /damage limit/.test(x.message));
  assert.ok(f && f.level === "error" && f.line === 9 && /85/.test(f.message), JSON.stringify(f));
  assert.deepStrictEqual(job.counts, { ok: 0, under: 0, over: 1 });
  assert.strictEqual(run([{ at: [0, 0, 0], power: 95, ms: 0.02 }]).dots[0].state, "over");
  // inside the glass, and anchored a little below the interface
  job = run([{ a: [-5, 0, -3], b: [5, 0, -3], power: 50, speed: 10000, line: 2 }]);
  assert.ok(has(job, "warning", /Everything is written below the interface, inside the glass/));
  // the usual anchor (FindInterfaceAt 0.5): the first layers are lost in the glass, which is a note, not a fault
  job = run([-0.5, -0.2, 0.1, 0.4].map((z, i) => ({ a: [-5, 0, z], b: [5, 0, z], power: 50, speed: 10000, line: 2 + i })));
  assert.ok(has(job, "note", /1 exposure \(source line 2\) lies entirely below the interface/) && !job.findings.some((x) => x.level !== "note"), JSON.stringify(job.findings));
  job = run([{ a: [-5, 0, -0.1], b: [5, 0, -0.1], power: 50, speed: 10000, line: 2 }]);
  assert.ok(!has(job, "warning", /inside the glass/) && !has(job, "warning", /does not touch/), "100 nm below the interface is an anchor, not a fault");
  // a first layer that does not touch the substrate
  job = run([{ a: [-5, 0, 1.5], b: [5, 0, 1.5], power: 50, speed: 10000, line: 3 }]);
  f = job.findings.find((x) => /does not touch the substrate/.test(x.message));
  assert.ok(f && f.level === "warning" && f.line === 3 && /washed away/.test(f.message));
  close(job.lowest, 1.5 - job.segments[0].height / 2, 1e-12);
  // outside the writing field of the objective (200 µm across for the 63x), fine for the 25x (400 µm)
  const wide = [{ a: [0, 0, 0], b: [130, 0, 0], power: 50, speed: 10000, line: 11 }];
  assert.ok(has(run(wide), "warning", /outside the writing field/));
  assert.ok(!has(run(wide, { objective: "25x", resist: "ip-s" }), "warning", /outside the writing field/));
  // the piezo: coordinates from 0 to 300 µm, and slow
  job = run([{ a: [-5, 10, 0], b: [50, 10, 0], power: 4, speed: 100, scan: "piezo", line: 12 }]);
  assert.ok(has(job, "warning", /outside the range of the piezo/));
  assert.ok(has(job, "note", /ten times away/), "far from the calibrated speed: the P²/v rule is flagged");
  assert.ok(!has(run([{ a: [5, 10, 0], b: [50, 10, 0], power: 4, speed: 100, scan: "piezo" }]), "warning", /outside the range of the piezo/));
  assert.ok(has(run([{ a: [0, 0, 0], b: [0, 0, 320], power: 30, speed: 10000 }]), "warning", /piezo can travel/));
  assert.ok(has(run([{ a: [0, 0, 0], b: [0, 0, 200], power: 30, speed: 10000 }]), "warning", /working distance/), "oil immersion: 190 µm");
  assert.ok(!has(run([{ a: [0, 0, 0], b: [0, 0, 200], power: 30, speed: 10000 }], { objective: "63x-dill" }), "warning", /working distance/));
  // a fragile line, a very long exposure, a very long job
  assert.ok(has(run([{ a: [-5, 0, 0], b: [5, 0, 0], power: powerFor(1.05), speed: 10000 }]), "note", /barely above/));
  assert.ok(has(run([{ at: [0, 0, 0], power: 20, ms: 250 }]), "note", /50 × the threshold/));
  const long = [];
  for (let i = 0; i < 40; i++) long.push({ a: [0, i, 0], b: [90, i, 0], power: 12, speed: 500 });
  job = run(long);
  assert.ok(job.duration > 3600 / 500 && !has(job, "note", /long print/));
  const veryLong = S.plan(toEvents(long).concat([{ type: "wait", seconds: 4000 }]), {});
  assert.ok(has(veryLong, "note", /long print/));
  assert.ok(has(S.plan(toEvents(long).concat([{ type: "wait", seconds: 90000 }]), {}), "warning", /takes about/));
  for (const x of veryLong.findings) assert.ok(["error", "warning", "note"].includes(x.level) && typeof x.message === "string" && typeof x.hint === "string" && "line" in x);
  return "window at 10000 µm/s: " + w.threshold.toFixed(0) + " % to " + w.damage.toFixed(0) + " %; at 40000 µm/s: " + M.window(40000).threshold.toFixed(0) + " % to " + M.window(40000).damage.toFixed(0) + " %";
});

group("inspect: the print report in plain words", () => {
  const shape = (items) => { for (const x of items) { assert.ok(["good", "note", "warning", "error"].includes(x.level), x.level); assert.ok(x.title && x.text && "line" in x); } };
  const good = [{ a: [-3, 0, 0], b: [3, 0, 0], power: 50, speed: 10000, line: 4 }, { a: [-3, 0.5, 0], b: [3, 0.5, 0], power: 50, speed: 10000, line: 5 }];
  let job = S.plan(toEvents(good), {}), f = S.field(job, { cells: [81, 41, 31] });
  f.addUntil(Infinity);
  let rep = S.inspect(job, S.develop(f));
  shape(rep);
  assert.ok(rep.some((x) => x.level === "good" && /writing window/.test(x.text)), "it says what is good");
  assert.ok(rep.some((x) => x.level === "good" && /stay on the substrate/.test(x.text)));
  assert.ok(!rep.some((x) => x.level === "error" || x.level === "warning"));
  assert.ok(/not Nanoscribe's software/.test(rep[rep.length - 1].text), "it says what it is");
  assert.ok(/nm wide/.test(rep.map((x) => x.text).join(" ")), "it names sizes");
  shape(S.inspect(job, null));
  assert.ok(S.inspect(job, null).some((x) => x.title === "Anchored"));
  // a floating structure: nothing stays
  job = S.plan(toEvents([{ a: [-3, 0, 2], b: [3, 0, 2], power: 50, speed: 10000, line: 8 }]), {});
  f = S.field(job, { cells: [81, 21, 41] }); f.addUntil(Infinity);
  rep = S.inspect(job, S.develop(f));
  assert.ok(rep.some((x) => x.level === "error" && /Nothing stays/.test(x.text) && x.line === 8));
  assert.ok(rep.some((x) => x.level === "warning" && x.line === 8), "a finding keeps its source line");
  // a loose part next to a sound one
  job = S.plan(toEvents(good.concat([{ a: [-1, 0.25, 1.6], b: [1, 0.25, 1.6], power: 50, speed: 10000, line: 9 }])), {});
  f = S.field(job, { cells: [81, 41, 41] }); f.addUntil(Infinity);
  rep = S.inspect(job, S.develop(f));
  assert.ok(rep.some((x) => x.level === "warning" && /1 part/.test(x.text) && /washed away/.test(x.text) && x.line === 9 && /source line 9/.test(x.text)), "the loose part is traced to its source line");
  // weak lines that harden together: the proximity effect is named
  const weak = [];
  for (let i = -6; i <= 6; i++) weak.push({ a: [-2, i * 0.15, 0], b: [2, i * 0.15, 0], power: powerFor(0.8), speed: 10000, line: 20 + i });
  job = S.plan(toEvents(weak), {});
  assert.ok(job.findings.some((x) => x.level === "warning" && /below the threshold/.test(x.message)), "dense and weak: a warning, not an error");
  f = S.field(job, { cells: [61, 61, 21] }); f.addUntil(Infinity);
  rep = S.inspect(job, S.develop(f));
  assert.ok(rep.some((x) => x.title === "Proximity effect"));
  // over-exposure
  job = S.plan(toEvents([{ a: [-3, 0, 0], b: [3, 0, 0], power: 95, speed: 10000, line: 2 }]), {});
  f = S.field(job, { cells: [81, 21, 31] }); f.addUntil(Infinity);
  rep = S.inspect(job, S.develop(f));
  assert.ok(rep.some((x) => x.level === "error" && x.title === "Over-exposed" && x.line === 2) && rep.some((x) => x.title === "Damaged polymer"));
  // a grid too coarse for the lines says so
  job = S.plan(toEvents(good), {}); f = S.field(job, { cells: [21, 9, 9] }); f.addUntil(Infinity);
  assert.strictEqual(f.resolved, false);
  assert.ok(S.inspect(job, S.develop(f)).some((x) => x.title === "Coarse 3D view"));
  return rep.length + " sentences for the over-exposed line";
});

group("timings: plan for 200 000 segments, a 120 × 120 × 60 field of 2 mm of path, develop", () => {
  // 200 000 segments in 2000 polylines
  const events = [];
  for (let i = 0; i < 2000; i++) {
    const pts = [];
    for (let j = 0; j <= 100; j++) pts.push([j * 0.1 - 5, (i % 100) * 0.1 - 5, Math.floor(i / 100) * 0.3]);
    events.push({ type: "path", index: i, line: i + 1, points: pts, power: 40, speed: 10000, scan: "galvo", stage: [0, 0], text: false });
  }
  S.plan(events.slice(0, 50), {});                         // warm up
  let t0 = ms();
  const big = S.plan(events, {});
  const tPlan = ms() - t0;
  assert.strictEqual(big.segments.length, 200000);
  assert.ok(tPlan < 1000, "plan took " + tPlan.toFixed(0) + " ms");
  // a woodpile: 10 layers of 19 rods, 11 µm long: 2.09 mm of path, in a 12 × 12 × 6 µm box
  const rods = [];
  for (let l = 0; l < 10; l++) for (let r = 0; r < 19; r++) {
    const c = -5.4 + r * 0.6 + ((l >> 1) % 2 ? 0.3 : 0), z = l * 0.5;
    rods.push(l % 2 ? { a: [c, -5.5, z], b: [c, 5.5, z], power: 50, speed: 10000 } : { a: [-5.5, c, z], b: [5.5, c, z], power: 50, speed: 10000 });
  }
  const job = S.plan(toEvents(rods), {});
  assert.ok(job.length > 2000 && job.length < 2200);
  const f = S.field(job, { box: [[-6, -6, 0], [6, 6, 6]], cells: [120, 120, 60] });
  t0 = ms();
  assert.ok(f.addUntil(Infinity).done);
  const tField = ms() - t0;
  assert.ok(tField < 3000, "the field took " + tField.toFixed(0) + " ms");
  // the same in slices of 8 ms, as a page would do it
  f.reset();
  let slices = 0, longest = 0;
  t0 = ms();
  for (;;) { const s0 = ms(), r = f.addUntil(Infinity, 8); longest = Math.max(longest, ms() - s0); slices++; if (r.done) break; }
  const tSliced = ms() - t0;
  assert.ok(tSliced < 3000 && longest < 100, "slices: " + tSliced.toFixed(0) + " ms in total, the longest " + longest.toFixed(1) + " ms");
  t0 = ms();
  const d = S.develop(f);
  const tDev = ms() - t0;
  assert.ok(tDev < 200, "develop took " + tDev.toFixed(0) + " ms");
  assert.ok(d.stats.keptVolume > 50 && d.stats.washedParts === 0, "the woodpile stands");
  return "plan " + tPlan.toFixed(0) + " ms; field " + tField.toFixed(0) + " ms (" + slices + " slices of 8 ms, longest " + longest.toFixed(1) + " ms); develop " + tDev.toFixed(0) + " ms";
});

console.log(passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
