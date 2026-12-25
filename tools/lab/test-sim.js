#!/usr/bin/env node
/* Tests of assets/lab/sim.js (PrintSim), the physics of the print lab.
 * Run:  node tools/lab/test-sim.js
 * Node's assert only. One line per group, then "N passed, 0 failed"; exits non-zero on failure.
 *
 * Three references, written out here once more without the simulator's tables or closed forms:
 * (1) the focus: a direct quadrature of the scalar Debye integral (below), against which the
 *     simulator's tables are checked; (2) the dose: the sum over short time steps of
 *     P^2 * dt * (two-photon rate of the focus at the distance to it), over the dose a pass needs;
 *     for a resist without a floor (pure P^2 t) the field is exactly the sum of these doses;
 *     (3) the net dose of version 1.2 (MODEL.md, section 5.3): for one exposure the dose D of (2) in
 *     burn doses, delivered in a window at the peak rate a the point sees, so the net is
 *     D - floor rate * D / a; between exposures the net falls at the floor rate. For (2) and (3)
 *     the rate of the focus is optics().pointProfile, which (1) checks.
 * The Gaussian beam of module 3 (version 1.1's focus) is kept as optics().gauss; its own groups
 * still check it to the last digit.
 */
"use strict";
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const ROOT = path.join(__dirname, "..", "..");
// PRINTSIM=/path/to/sim.js tests another copy of the simulator (used while it is being changed)
const S = require(process.env.PRINTSIM || path.join(ROOT, "assets", "lab", "sim.js"));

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

/* ---- the Gaussian approximation of module 3 (w0 = 238 nm, zR = 416 nm), written out independently ---- */
const W0 = 0.238, ZR = 0.416;
// The far field: within 2 zR of the focal plane the Gaussian beam of module 3; beyond, the beam widens
// towards the cone of the objective, NA 1.4 in index 1.52: half angle asin(1.4 / 1.52) = 67 degrees.
const HALF_ANGLE = Math.asin(1.4 / 1.52), KFAR = Math.tan(HALF_ANGLE) * ZR / W0;
const FAR_START = 2, FAR_WIDTH = 2;
// (w / w0)² at the distance dz from the focal plane
function spreadOf(dz) {
  const u = Math.abs(dz) / ZR;
  if (u <= FAR_START) return 1 + u * u;
  const t = (u - FAR_START) / FAR_WIDTH;
  return 1 + u * u * (1 + (KFAR * KFAR - 1) * t * t / (1 + t * t));
}

/* ---- the diffraction focus, written out independently: the scalar Debye integral by direct quadrature ----
 * E(r, z) = integral from 0 to the half angle of sqrt(cos th) sin th J0(k r sin th) exp(i k z cos th) dth
 * (aplanatic, scalar), k = 2 pi n / lambda; P = |E|^4 / |E(0,0)|^4. Simpson's rule in th; J0 by its
 * integral (1 / pi) * integral from 0 to pi of cos(x sin u) du, whose integrand is periodic, so the
 * midpoint rule converges fast. Nothing here is shared with sim.js (which uses Gauss-Legendre in
 * cos th, a rational J0 and tables). */
const KWAVE = 2 * Math.PI * 1.52 / 0.78;
function j0ref(x) { const n = 40; let s = 0; for (let i = 0; i < n; i++) s += Math.cos(x * Math.sin((i + 0.5) * Math.PI / n)); return s / n; }
function debyeE(r, z) {
  const M = 200, h = HALF_ANGLE / M; let re = 0, im = 0;
  for (let i = 0; i <= M; i++) {
    const th = i * h, c = Math.cos(th), s = Math.sin(th), w = i === 0 || i === M ? 1 : i % 2 ? 4 : 2;
    const a = w * Math.sqrt(c) * s * (r ? j0ref(KWAVE * r * s) : 1);
    re += a * Math.cos(KWAVE * z * c); im += a * Math.sin(KWAVE * z * c);
  }
  return [re * h / 3, im * h / 3];
}
const E00 = debyeE(0, 0)[0];
function Pref(r, z) { const e = debyeE(r, z), I = (e[0] * e[0] + e[1] * e[1]) / (E00 * E00); return I * I; }
// the integral of P along a line through (0, y, z), x from -X to X (Simpson); lEff = that integral at y = z = 0
function lineIntegralRef(y, z) { const X = 2.2, M = 440, h = X / M; let s = 0; for (let i = 0; i <= M; i++) s += (i === 0 || i === M ? 1 : i % 2 ? 4 : 2) * Pref(Math.hypot(i * h, y), z); return 2 * s * h / 3; }
const LEFF = lineIntegralRef(0, 0);
// the two-photon rate of the simulator's focus (checked against Pref in group 2): the dose references below use it
const FOCUS = S.optics({ na: 1.4, n: 1.52, wavelength: 0.78 });
function I2(dx, dy, dz) { return FOCUS.pointProfile(Math.sqrt(dx * dx + dy * dy), dz); }
// IP-Dip with the 63x objective: a long line at 35 % and 10000 µm/s just reaches the threshold,
// and below 18 % nothing hardens however long the exposure. The dose a pass needs, in units of
// percent² × seconds (the constant in front of P² cancels): BURN + FLOOR² × its exposure time.
// The exposure time of a level line is lEff / v (the integral of P along the line, over the speed;
// the simulator's lEff, which group 2 checks against the quadrature LEFF to 1e-4).
const TH_PERCENT = 35, TH_SPEED = 10000, FLOOR = 18, DAMAGE = 85;
const TAU_REF = FOCUS.lEff / TH_SPEED;
const BURN = (TH_PERCENT * TH_PERCENT - FLOOR * FLOOR) * TAU_REF;
const needOf = (tau) => BURN + FLOOR * FLOOR * tau;
// the effective exposure time of a long straight line: the time integral of P at a point on its path
const tauCache = new Map();
function tauOfLine(d, L, speed) {
  const sin = Math.abs(d[2]) / L;
  if (sin < 1e-12) return FOCUS.lEff / speed;
  const key = sin.toFixed(9);
  if (!tauCache.has(key)) {
    const cos = Math.sqrt(1 - sin * sin), H = 6, n = 24000, h = 2 * H / n; let sum = 0;
    for (let m = 0; m < n; m++) { const x = -H + (m + 0.5) * h; sum += I2(x * cos, 0, x * sin) * h; }
    tauCache.set(key, sum);
  }
  return tauCache.get(key) / speed;
}
// exposures: { a, b, power, speed } (a moving focus) or { at, power, ms } (a resting one).
// pure: the resist without a floor (dose = P² t), whose need is the same for every pass: TH² × TAU_REF
const BURN0 = TH_PERCENT * TH_PERCENT * TAU_REF;
function bruteDose(exposures, p, stepUm, pure) {
  let total = 0;
  for (const e of exposures) {
    if (e.at) { total += e.power * e.power * (e.ms / 1000) * I2(p[0] - e.at[0], p[1] - e.at[1], p[2] - e.at[2]) / (pure ? BURN0 : needOf(e.ms / 1000)); continue; }
    const d = [e.b[0] - e.a[0], e.b[1] - e.a[1], e.b[2] - e.a[2]], L = Math.hypot(d[0], d[1], d[2]);
    const n = Math.max(50, Math.ceil(L / (stepUm || 0.004))), dt = L / e.speed / n;
    let sum = 0;
    for (let m = 0; m < n; m++) {
      const f = (m + 0.5) / n;
      sum += e.power * e.power * dt * I2(p[0] - e.a[0] - d[0] * f, p[1] - e.a[1] - d[1] * f, p[2] - e.a[2] - d[2] * f);
    }
    total += sum / (pure ? BURN0 : needOf(tauOfLine(d, L, e.speed)));
  }
  return total;
}
// (3) the net dose of ONE exposure at p (IP-Dip, 63×), in burn doses: the dose D in burn doses (a plain
// time sum), the peak rate a the point sees (a resting focus: its rate at p; a moving one: the largest
// rate along the straight line it moves on, sampled every 2.5 nm), net = D - f D / a.
const FB = FLOOR * FLOOR / BURN;                          // burn doses forgotten per second (1 / floor time)
function envRef(r, z) {                                    // the largest P at the height z, at r or further out
  let m = 0;
  for (let x = Math.abs(r); x < 2.3; x += 0.0025) m = Math.max(m, FOCUS.pointProfile(x, z));
  return m;
}
function peakAlong(w, u) {                                 // the largest P at the offsets w - s u, for all s
  let m = 0;
  const s0 = w[0] * u[0] + w[1] * u[1] + w[2] * u[2];
  for (let s = s0 - 3; s <= s0 + 3; s += 0.0025) m = Math.max(m, FOCUS.pointProfile(Math.hypot(w[0] - s * u[0], w[1] - s * u[1]), w[2] - s * u[2]));
  return m;
}
function netRef(e, p, stepUm) {
  if (e.at) {
    const P = I2(p[0] - e.at[0], p[1] - e.at[1], p[2] - e.at[2]), a = e.power * e.power * P / BURN, D = a * e.ms / 1000;
    return a > 0 ? Math.max(0, D - FB * D / a) : 0;
  }
  const d = [e.b[0] - e.a[0], e.b[1] - e.a[1], e.b[2] - e.a[2]], L = Math.hypot(d[0], d[1], d[2]);
  const n = Math.max(50, Math.ceil(L / (stepUm || 0.004))), dt = L / e.speed / n;
  let D = 0;
  for (let m = 0; m < n; m++) {
    const f = (m + 0.5) / n;
    D += e.power * e.power * dt * I2(p[0] - e.a[0] - d[0] * f, p[1] - e.a[1] - d[1] * f, p[2] - e.a[2] - d[2] * f);
  }
  D /= BURN;
  const u = [d[0] / L, d[1] / L, d[2] / L], w = [p[0] - e.a[0], p[1] - e.a[1], p[2] - e.a[2]];
  const a = e.power * e.power * (d[2] === 0 ? envRef(Math.hypot(w[0] * u[1] - w[1] * u[0]), w[2]) : peakAlong(w, u)) / BURN;
  return a > 0 ? Math.max(0, D - FB * D / a) : 0;
}
function toEvents(exposures) {
  return exposures.map((e, i) => e.at
    ? { type: "dot", index: i, line: e.line || i + 1, at: e.at, power: e.power, exposure: e.ms, stage: e.stage || [0, 0] }
    : { type: "path", index: i, line: e.line || i + 1, points: e.points || [e.a, e.b], power: e.power, speed: e.speed, scan: e.scan || "galvo", stage: e.stage || [0, 0], text: false });
}
function fieldOf(exposures, box, cells, extra, planOpts) {
  const job = S.plan(toEvents(exposures), planOpts || {});
  const f = S.field(job, Object.assign({ box, cells }, extra || {}));
  assert.deepStrictEqual(f.addUntil(Infinity).done, true);
  return f;
}
function maxError(f, exposures, floor, pure) {
  const [nx, ny, nz] = f.dims; let worst = 0, checked = 0;
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const v = f.data[i + nx * (j + ny * k)];
    const p = [f.box[0][0] + i * f.cell[0], f.box[0][1] + j * f.cell[1], f.box[0][2] + k * f.cell[2]];
    const b = bruteDose(exposures, p, undefined, pure);
    if (b < (floor || 0)) continue;
    worst = Math.max(worst, Math.abs(v - b)); checked++;
  }
  return { worst, checked };
}
// the threshold power (percent) of a level line at a speed, the dose ratio of a line, and the power for a ratio
const thresholdAt = (speed) => Math.sqrt(FLOOR * FLOOR + (TH_PERCENT * TH_PERCENT - FLOOR * FLOOR) * speed / TH_SPEED);
const ratioOf = (power, speed) => (power / thresholdAt(speed)) ** 2;
const powerFor = (ratio, speed) => thresholdAt(speed || TH_SPEED) * Math.sqrt(ratio);
// the same resist without reciprocity failure: pure dose = P² × t. Without a floor nothing is
// forgotten and the net dose is the dose: its field is the plain sum of the doses of all passes.
const NO_FLOOR = Object.assign({}, S.resists["ip-dip"], { floorPercent: 0 });
const PURE = { resist: NO_FLOOR };

/* ------------------------------------------------------------------------------------------- */

group("module 3: the Gaussian approximation (optics().gauss), to the last digit", () => {
  const top = S.optics({ na: 1.4, n: 1.52, wavelength: 0.78 }), o = top.gauss;
  assert.strictEqual(top.focusModel, "debye", "the simulator's focus is the diffraction focus");
  assert.strictEqual(o.focusModel, "gauss");
  assert.strictEqual(o.w0, 0.238);
  assert.strictEqual(o.zR, 0.416);
  // the deprecated aliases at the top level are the Gaussian's (kept so that no page breaks)
  for (const f of ["w0", "zR", "spread", "reach", "farFactor", "farStart", "farWidth", "axialLine", "axialPoint"]) assert.strictEqual(top[f], o[f], "alias " + f);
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
  assert.deepStrictEqual([d.gauss.w0, d.gauss.zR], [0.238, 0.416]);
  assert.deepStrictEqual([S.model({}).optics.gauss.w0, S.model({}).optics.gauss.zR], [0.238, 0.416]);
  // NA = n sin(half angle): 67 degrees; the squared focus is about 2.7 times longer than wide
  close(o.halfAngle, 67, 0.2, "half angle");
  const fwhm = o.voxel(2);
  close(fwhm.length / fwhm.width, 2.7, 0.05, "aspect of the squared focus");
  close(o.voxelDoseAt(3, 0, 0), 3, 1e-12);
  close(o.voxelDoseAt(3, o.voxel(3).width / 2, 0), 1, 1e-12, "the dose on the edge of the voxel is the threshold");
  close(o.voxelDoseAt(3, 0, o.voxel(3).length / 2), 1, 1e-12);
  // module 3's formulas hold exactly while the hardened region stays within 2 zR of the focal plane:
  // a voxel up to 25 × the threshold dose, a line up to 5^1.5 = 11.2 ×
  for (const ratio of [6, 10, 16, 24.9]) assert.strictEqual(o.voxel(ratio).length, 2 * 0.416 * Math.sqrt(Math.sqrt(ratio) - 1));
  for (const ratio of [1.3, 2, 5, 10, 11.1]) {
    assert.strictEqual(o.lineSize(ratio).height, 2 * 0.416 * Math.sqrt(Math.cbrt(ratio * ratio) - 1));
    assert.strictEqual(o.lineSize(ratio).width, 0.238 * Math.sqrt(Math.log(ratio)));
  }
  rel(o.mergeSpacing(1.5), 0.238 * Math.sqrt(Math.log(3)), 1e-12, "the Gaussian's merge spacing w0 sqrt(ln 2 rho)");
  return "5 × threshold: " + Math.round(b.width * 1000) + " nm × " + Math.round(b.length * 1000) + " nm";
});

group("the diffraction focus: the tables against a direct quadrature, and the reference numbers", () => {
  const o = FOCUS;
  // E(0, 0) = integral of sqrt(t) dt from cos(a) to 1 = (2/3)(1 - cos(a)^1.5)
  const ca = Math.cos(HALF_ANGLE);
  rel(E00, 2 / 3 * (1 - Math.pow(ca, 1.5)), 1e-9, "E(0, 0) of the quadrature");
  close(o.halfAngle, 67.0805, 1e-4, "half angle");
  rel(o.k, KWAVE, 1e-12, "k = 2 pi n / lambda");
  // lEff: the integral of P along a line through the focus. The quadrature, and the number of the
  // independent reference of the design (0.2075577 µm, numpy/scipy with 800 nodes)
  rel(o.lEff, LEFF, 1e-4, "lEff against the quadrature"); close(o.lEff, 0.2075577, 2e-6, "lEff");
  // aEff = integral of |E|^2 over the focal plane / |E(0,0)|^2. In sin th = s, E(r, 0) is the Hankel
  // transform of t^-1/2 (t = cos th); by Parseval the integral of |E|^2 over the plane is
  // (2 pi / k^2) times the integral of s ds / t = (2 pi / k^2)(1 - cos a). So aEff = 2 pi (1 - cos a) / (k E00)^2.
  rel(o.aEff, 2 * Math.PI * (1 - ca) / (KWAVE * KWAVE * E00 * E00), 1e-8, "aEff (Parseval)"); close(o.aEff, 0.1004791, 2e-6);
  // P at points around the focus: tables against the quadrature, and against the values of the
  // independent references of the design and its check (data/ has none: these are computed numbers)
  const P = [[0.05, 0, 0.84221], [0.1, 0, 0.49486], [0.15, 0, 0.19128], [0, 0.1, 0.91271], [0, 0.2, 0.69052], [0, 0.3, 0.42605], [0.1, 0.2, 0.34358], [0.2, 0.4, 0.015504]];
  let worstP = 0;
  for (const [r, z, v] of P) {
    const t = o.pointProfile(r, z), q = Pref(r, z);
    close(t, q, 1e-4, "P(" + r + ", " + z + ") against the quadrature"); close(t, v, 2e-4, "P(" + r + ", " + z + ") against the reference");
    worstP = Math.max(worstP, Math.abs(t - q));
  }
  const L = [[0.05, 0, 0.83553], [0.1, 0, 0.478651], [0.15, 0, 0.176535], [0, 0.1, 0.91464], [0, 0.2, 0.69740], [0, 0.3, 0.43879], [0.1, 0.2, 0.338907], [0.2, 0.5, 0.023496], [0.5, 0.5, 0.0021341]];
  let worstL = 0;
  for (const [y, z, v] of L) {
    const t = o.lineProfile(y, z), q = lineIntegralRef(y, z) / LEFF;
    close(t, q, 1e-4, "Lt(" + y + ", " + z + ") against the quadrature"); close(t, v, 2e-4, "Lt(" + y + ", " + z + ") against the reference");
    worstL = Math.max(worstL, Math.abs(t - q));
  }
  close(o.pointProfile(0, 0), 1, 1e-6); close(o.lineProfile(0, 0), 1, 1e-6);
  assert.ok(o.pointProfile(0.1, -0.2) === o.pointProfile(0.1, 0.2) && o.pointProfile(-0.1, 0.2) === o.pointProfile(0.1, 0.2), "even in r and z");
  assert.strictEqual(o.pointProfile(3, 0), 0, "zero beyond the table"); assert.strictEqual(o.lineProfile(0, 4), 0);
  // full widths at half maximum, of the intensity (P = 1/4) and of its square (P = 1/2), by bisection on the quadrature
  const half = (f, level) => { let lo = 0, hi = 0.05; while (f(hi) >= level) { lo = hi; hi += 0.05; } for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (f(m) >= level) lo = m; else hi = m; } return 2 * (lo + hi) / 2; };
  const fw = { il: half((r) => Pref(r, 0), 0.25), ia: half((z) => Pref(0, z), 0.25), sl: half((r) => Pref(r, 0), 0.5), sa: half((z) => Pref(0, z), 0.5) };
  close(o.fwhm.intensity.lateral, fw.il, 2e-4); close(o.fwhm.intensity.axial, fw.ia, 2e-4);
  close(o.fwhm.squared.lateral, fw.sl, 2e-4); close(o.fwhm.squared.axial, fw.sa, 2e-4);
  close(o.fwhm.intensity.lateral, 0.2764, 5e-4); close(o.fwhm.intensity.axial, 0.7547, 5e-4);
  close(o.fwhm.squared.lateral, 0.1986, 5e-4); close(o.fwhm.squared.axial, 0.5429, 5e-4);
  assert.deepStrictEqual(o.voxel(2), { width: o.fwhm.squared.lateral, length: o.fwhm.squared.axial }, "voxel(2) is the squared focus at half its peak");
  // sizes: the contours P = 1 / ratio (voxel) and ratio Lt = 1 (line), against the design's reference table (nm, ± 1)
  const sizes = { 1.1: [74.6, 204.3, 72.9, 206.6], 1.3: [123.4, 337.6, 120.6, 341.9], 2: [198.6, 542.9, 194.2, 551.6], 2.94: [245.5, 670.8, 240.1, 683.8],
    5: [296.2, 808.6, 289.8, 829.2], 11.2: [356.0, 970.4, 348.6, 1008.8], 25: [402.9, 1096.9, 395.0, 1167.2] };
  for (const key in sizes) {
    const r = Number(key), v = o.voxel(r), l = o.lineSize(r), want = sizes[key];
    close(v.width * 1000, want[0], 1, "voxel width at " + r); close(v.length * 1000, want[1], 1, "voxel length at " + r);
    close(l.width * 1000, want[2], 1, "line width at " + r); close(l.height * 1000, want[3], 1, "line height at " + r);
    close(o.voxelDoseAt(r, v.width / 2, 0), 1, 1e-6); close(o.voxelDoseAt(r, 0, v.length / 2), 1, 1e-6);
    close(o.lineDoseAt(r, l.width / 2, 0), 1, 1e-6); close(o.lineDoseAt(r, 0, l.height / 2), 1, 1e-6);
    // AGENTS.md: a voxel is taller than wide (about 0.2 × 0.6 µm at NA 1.4)
    assert.ok(v.length / v.width > 2.7 && v.length / v.width < 2.75, "voxel aspect at " + r + ": " + v.length / v.width);
  }
  assert.strictEqual(o.voxel(1), null); assert.strictEqual(o.lineSize(0.99), null);
  // the Gaussian approximation against the diffraction focus, at the recipe's ratio: widths within 2 %,
  // its voxel 8 % too short and its line 6 % too tall (MODEL.md, section 2)
  const rr = S.model({}).lineRatio(40, 10000), gv = o.gauss.voxel(rr), gl = o.gauss.lineSize(rr), dv = o.voxel(rr), dl = o.lineSize(rr);
  close(dv.width / gv.width - 1, 0.012, 0.003); close(dv.length / gv.length - 1, 0.083, 0.003);
  close(dl.width / gl.width - 1, -0.011, 0.003); close(dl.height / gl.height - 1, -0.061, 0.003);
  // module 2's numbers: on the axis 1 µm from the focus I is 2.27 % and I² 0.052 % of the focus (Gaussian: 9.6 % and 0.92 %)
  close(Math.sqrt(o.pointProfile(0, 1)), 0.0227, 2e-4); close(o.pointProfile(0, 1), 0.000516, 1e-5);
  close(Math.sqrt(Pref(0, 1)), Math.sqrt(o.pointProfile(0, 1)), 1e-4);
  // the integral of P over a plane 0.5 µm from the focus, against the focal plane: 0.154 (Gaussian with far field: 0.409)
  const planeP = (z) => { let s = 0; const n = 2000, h = 2.1 / n; for (let i = 0; i < n; i++) { const r = (i + 0.5) * h; s += o.pointProfile(r, z) * r * h; } return s; };
  close(planeP(0.5) / planeP(0), 0.154, 0.002, "plane integral at 0.5 µm");
  // the tables: built once per half angle (cached), within the time a page can afford
  assert.strictEqual(S.optics({ na: 1.4, n: 1.52 })._tab.T, o._tab.T, "a second call with the same half angle reuses the tables");
  let tBuild = Infinity, tHit = Infinity;                // (other work on the machine can slow one try: up to eight, each with a half angle of its own)
  for (let i = 0; i < 8 && !(tBuild < 100 && tHit < tBuild); i++) {
    const na = 1.3 - 0.01 * i, t0 = ms(); S.optics({ na, n: 1.52 }); tBuild = ms() - t0;
    const t1 = ms(); S.optics({ na, n: 1.52 }); tHit = ms() - t1;
  }
  assert.ok(tBuild < 100 && tHit < tBuild, "table build " + tBuild.toFixed(1) + " ms, cached " + tHit.toFixed(1) + " ms");
  return "largest difference to the quadrature: P " + worstP.toExponential(1) + ", Lt " + worstL.toExponential(1) + "; FWHM of I² " + (o.fwhm.squared.lateral * 1000).toFixed(1) + " × " +
    (o.fwhm.squared.axial * 1000).toFixed(1) + " nm; tables built in " + tBuild.toFixed(0) + " ms";
});

group("other objectives: the diffraction focus of each, the Gaussian's scaling rule, and presets with a source for every number", () => {
  const ref = S.optics({ na: 1.4, n: 1.52, wavelength: 0.78 });
  const o = S.optics({ na: 0.8, n: 1.52, wavelength: 0.78 });
  // the Gaussian approximation is scaled by a rule (MODEL.md, section 3)
  rel(o.gauss.w0, 0.238 * 1.4 / 0.8, 1e-12, "w0 scales with 1 / NA");
  const ax = (na, n) => n - Math.sqrt(n * n - na * na);
  rel(o.gauss.zR, 0.416 * ax(1.4, 1.52) / ax(0.8, 1.52), 1e-12, "zR scales with 1 / (n - sqrt(n² - NA²))");
  assert.ok(o.gauss.zR / o.gauss.w0 > ref.gauss.zR / ref.gauss.w0, "a lower NA gives a more stretched focus");
  const green = S.optics({ na: 1.4, n: 1.52, wavelength: 0.52 });
  rel(green.gauss.w0, 0.238 * 520 / 780, 1e-12); rel(green.gauss.zR, 0.416 * 520 / 780, 1e-12);
  rel(S.optics({ na: 1.4, n: 1.52, wavelength: 780 }).gauss.w0, 0.238, 1e-12, "a wavelength in nanometres is understood");
  // the diffraction focus needs no rule: its shape depends on the half angle only, its lengths on 1 / k = lambda / (2 pi n)
  rel(green.lEff, ref.lEff * 520 / 780, 1e-9, "the same half angle at another wavelength: every length scales with it");
  rel(green.fwhm.squared.axial, ref.fwhm.squared.axial * 520 / 780, 1e-9); rel(green.lineSize(2).height, ref.lineSize(2).height * 520 / 780, 1e-9);
  rel(S.optics({ na: 1.4, n: 1.52, wavelength: 780 }).lEff, ref.lEff, 1e-12);
  assert.ok(o.fwhm.squared.axial / o.fwhm.squared.lateral > ref.fwhm.squared.axial / ref.fwhm.squared.lateral, "a lower NA gives a more stretched focus");
  // the 25× objective: in IP-S (n 1.48) lEff 0.37383 µm (independent reference of the design); with the same resist
  // the effective area is 3.0132 times that of the 63× (the Gaussian rule: (1.4 / 0.8)² = 3.0625)
  close(S.optics({ na: 0.8, n: 1.48 }).lEff, 0.37383, 2e-5, "25× in IP-S");
  close(o.aEff / ref.aEff, 3.0132, 2e-4, "25× against 63×, both in index 1.52");
  rel(o.gauss.w0 * o.gauss.w0 / (ref.gauss.w0 * ref.gauss.w0), 3.0625, 1e-12);
  const impossible = S.optics({ na: 1.4, n: 1.33 });
  assert.ok(impossible.clamped && isFinite(impossible.lEff) && impossible.na < 1.33 && isFinite(impossible.gauss.zR), "the NA cannot exceed the index of the medium");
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
    for (const f of ["n", "thresholdPercent", "referenceSpeed", "floorPercent", "damagePercent", "damageExponent", "shrink"]) assert.ok(typeof r.sources[f] === "string" && r.sources[f].length > 10, "source of " + key + "." + f);
    assert.ok(r.floorPercent > 0 && r.floorPercent < r.thresholdPercent, key + ": the floor lies below the threshold of the reference line");
    assert.strictEqual(r.damageExponent, 0, key + ": the damage limit is a plain power limit");
    assert.ok(/teaching/.test(r.sources.floorPercent) && /teaching/.test(r.sources.damageExponent));
    assert.ok(r.shrink >= 0.05 && r.shrink <= 0.2, "shrinkage inside the range the course gives");
    assert.ok(S.objectives[r.objective], key + " names its objective");
    // the starting recipe of the resist lies inside its own writing window
    const M = S.model({ objective: r.objective, resist: key }), w = M.window(r.recipe.speed);
    assert.ok(r.recipe.power > w.threshold && r.recipe.power < w.damage, key + ": recipe inside the window");
  }
  assert.strictEqual(S.machine.referencePowerMw, 50);
  // numbers that are in the verified data say so; the others are marked as not read at the source
  const facts = fs.readFileSync(path.join(ROOT, "data", "facts.json"), "utf8");
  assert.ok(facts.includes("n = 1.52") && facts.includes("360 µm (Plan-Apochromat 63×/1.4 Oil DIC, Zeiss)"), "data/facts.json carries the index of IP-Dip and the 360 µm");
  assert.ok(/data\/facts\.json/.test(S.resists["ip-dip"].sources.n) && /data\/facts\.json/.test(S.objectives["63x-dill"].sources.workingDistance));
  assert.ok(/not read at the source/.test(S.resists["ip-s"].sources.n) && /not read at the source/.test(S.objectives["25x"].sources.workingDistance));
  const m25 = S.model({ objective: "25x", resist: "ip-s" });
  return "25× in IP-S: lEff " + m25.optics.lEff.toFixed(4) + " µm, FWHM of I² " + (m25.optics.fwhm.squared.lateral * 1000).toFixed(0) + " × " + (m25.optics.fwhm.squared.axial * 1000).toFixed(0) +
    " nm, half angle " + m25.optics.halfAngle.toFixed(1) + "° (Gaussian rule: w0 " + m25.optics.gauss.w0.toFixed(3) + " µm, zR " + m25.optics.gauss.zR.toFixed(3) + " µm)";
});

group("a long line: the line profile against the plain time sum", () => {
  const o = S.optics(), M = S.model({});
  let worst = 0;
  for (const [power, speed] of [[45, 10000], [60, 10000], [30, 2500], [80, 40000]]) {
    const ratio = ratioOf(power, speed);
    rel(M.lineRatio(power, speed), ratio, 1e-12, "lineRatio");
    const line = [{ a: [-30, 0, 0], b: [30, 0, 0], power, speed }];        // long against the table (P is zero beyond 2.1 µm from the focus)
    for (const [y, z] of [[0, 0], [0.05, 0], [0.12, 0], [0, 0.2], [0, 0.5], [0.1, 0.3], [0.2, 0.6], [0.3, 1.0], [0.5, 1.4], [1.2, 2.5]]) {
      const numeric = bruteDose(line, [0, y, z]), formula = o.lineDoseAt(ratio, y, z);
      worst = Math.max(worst, Math.abs(numeric - formula) / ratio);
      // the line table is built from the point table by its own sum (Catmull-Rom in r): they agree to 1e-4 of the peak
      close(numeric, formula, 1e-4 * ratio, "dose at y " + y + ", z " + z + " for " + power + " % at " + speed);
    }
    // the hardened line: where the numeric dose crosses the threshold
    if (ratio > 1) {
      const cross = (f) => { let lo = 0, hi = 0.05; while (f(hi) >= 1) { lo = hi; hi += 0.05; } for (let i = 0; i < 40; i++) { const mid = (lo + hi) / 2; if (f(mid) >= 1) lo = mid; else hi = mid; } return 2 * lo; };
      const size = o.lineSize(ratio);
      close(cross((y) => bruteDose(line, [0, y, 0])), size.width, 5e-4, "width");
      close(cross((z) => bruteDose(line, [0, 0, z])), size.height, 5e-4, "height");
      // the hardened line of plan(): the contour of the net dose of this one line (section 5.3), which
      // differs from the dose contour by about a nanometre at these speeds
      const seg = S.plan(toEvents(line), {}).segments[0], netSize = M.lineSize(power, speed);
      rel(seg.ratio, ratio, 1e-12); rel(seg.width, netSize.width, 1e-9); rel(seg.height, netSize.height, 1e-9);
      rel(netSize.width, size.width, 0.03, "net against dose contour, width"); rel(netSize.height, size.height, 0.03, "height");
      assert.strictEqual(seg.state, power > DAMAGE ? "over" : "ok");
    }
  }
  assert.strictEqual(o.lineSize(0.99), null);
  // a line is taller than a voxel of the same peak dose, and a little narrower: integrating along the
  // track widens the profile in z more than across it (Gaussian: the same width, exponent 2/3 against 1/2)
  assert.ok(o.lineSize(2).height > o.voxel(2).length && o.lineSize(2).width < o.voxel(2).width);
  return "largest difference as a share of the peak " + worst.toExponential(1);
});

group("the far field of the Gaussian approximation; the hatched block with the diffraction focus", () => {
  const o = S.optics().gauss, tan = Math.tan(o.halfAngle * Math.PI / 180);
  rel(o.farFactor, tan * ZR / W0, 1e-12, "K = tan(half angle) zR / w0");
  close(o.farFactor * o.farFactor, 17.09, 0.01, "K² for the reference objective");
  assert.deepStrictEqual([o.farStart, o.farWidth], [FAR_START, FAR_WIDTH]);
  // the squared intensity and the intensity, summed over a plane at the height z (a plain sum over rings)
  function plane(z, power) {
    const rmax = 6 * W0 * Math.sqrt(spreadOf(z)), n = 4000, h = rmax / n; let sum = 0;
    for (let i = 0; i < n; i++) { const r = (i + 0.5) * h, v = o.voxelDoseAt(1, r, z); sum += (power === 1 ? Math.sqrt(v) : v) * 2 * Math.PI * r * h; }
    return sum;
  }
  let last = Infinity, lastW = 0, report = [];
  for (const u of [0, 0.5, 1, 1.5, 2, 2.5, 3, 4, 6, 10, 20, 50]) {
    const z = u * ZR, q = plane(z, 2), s = o.spread(z);
    rel(s, spreadOf(z), 1e-12, "spread at " + u + " zR");
    rel(q, Math.PI * W0 * W0 / (4 * s), 1e-6, "a normalised Gaussian in the plane at " + u + " zR");
    rel(plane(z, 1), Math.PI * W0 * W0 / 2, 1e-6, "the power through the plane at " + u + " zR is conserved");
    assert.ok(q < last && s > lastW, "further from the focus the beam is wider and the summed dose smaller");
    last = q; lastW = s;
    rel(o.reach(s), z, 1e-9, "reach() is the inverse of spread()");
    if (u <= 2) rel(q, Math.PI * W0 * W0 / (4 * (1 + u * u)), 1e-6, "within 2 zR: the Gaussian beam of module 3");
    else {
      // a uniformly lit cone of the same power: P² / (π z² tan²) against the P² / (π w0²) of the focal plane
      const cone = Math.PI * W0 * W0 / 4 * W0 * W0 / (z * z * tan * tan), ratio = q / cone, gauss = s / (1 + u * u);
      assert.ok(ratio > 1, "never below the uniform cone");
      if (u >= 4) report.push(u + " zR: " + ratio.toFixed(2) + " (Gaussian beam: " + (ratio * gauss).toFixed(1) + ")");
      if (u >= 10) assert.ok(ratio < 1.06, "at " + u + " zR within 6 % of the uniform cone: " + ratio);
      if (u >= 20) assert.ok(ratio < 1.015, "at " + u + " zR within 1.5 %: " + ratio);
      if (u >= 50) assert.ok(ratio < 1.003);
    }
  }
  // the beam never becomes wider than the cone
  for (let u = 0.5; u < 80; u += 0.25) assert.ok(W0 * Math.sqrt(o.spread(u * ZR)) < u * ZR * tan, "inside the cone at " + u + " zR");
  // beyond 2 zR a hardened region is shorter than the Gaussian beam would make it
  const big = o.lineSize(50), vox = o.voxel(100);
  assert.ok(big.height < 2 * ZR * Math.sqrt(Math.pow(50, 2 / 3) - 1) && vox.length < 2 * ZR * Math.sqrt(Math.sqrt(100) - 1));
  close(o.lineDoseAt(50, 0, big.height / 2), 1, 1e-9); close(o.voxelDoseAt(100, 0, vox.length / 2), 1, 1e-9);
  close(big.height, 2.09, 0.01, "a line at 50 × the threshold: 2.09 µm tall (2.95 µm with the Gaussian beam)");
  // the two axial integrals, by a plain sum
  let a1 = 0, a2 = 0;
  for (let i = 0; i < 400000; i++) { const u = (i + 0.5) * 0.001, s = spreadOf(u * ZR); a1 += 0.001 / s; a2 += 0.001 / (s * s); }
  a1 += 1 / (KFAR * KFAR * 400);                           // the rest of 1 / (K u)² beyond 400 zR
  rel(o.axialLine, 2 * a1, 1e-5); rel(o.axialPoint, 2 * a2, 1e-5);
  assert.ok(o.axialLine < Math.PI && o.axialLine > 2 * Math.atan(2) && o.axialPoint < Math.PI / 2);
  // the same rule for the other objective: its own cone
  const o25 = S.optics({ na: 0.8, n: 1.48 }), tan25 = Math.tan(Math.asin(0.8 / 1.48));
  rel(o25.farFactor, tan25 * o25.zR / o25.w0, 1e-12);
  rel(o25.spread(60 * o25.zR), Math.pow(60 * o25.zR * tan25 / o25.w0, 2), 0.01, "25×: the cone far away");
  assert.strictEqual(o25.spread(1.7 * o25.zR), 1 + 1.7 * 1.7);
  // the middle of a hatched block with the starting recipe (40 %, hatching 0.2 µm, slicing 0.3 µm, 4 × 4 × 3 µm),
  // on the line in its middle, summing the DOSE of all lines (the resist without a floor, whose net dose is
  // the dose; at 10 000 µm/s its ratio is the same 1.306): 5.16 × the threshold with the Gaussian beam of module 3,
  // 4.6 × with its far field (version 1.1, which added the ratios of all passes), 2.9 × with the diffraction
  // focus (3.2 without the cut-off); the numbers stand in MODEL.md. (The net dose of the real preset: group "net dose".)
  const lines = [];
  for (let k = 0; k <= 10; k++) for (let j = 0; j <= 20; j++) lines.push({ a: [-2, -2 + j * 0.2, k * 0.3], b: [2, -2 + j * 0.2, k * 0.3], power: 40, speed: 10000 });
  const f = fieldOf(lines, [[-0.5, -0.5, 0], [0.5, 0.5, 3]], [11, 11, 31], {}, PURE);
  const middle = f.sample(0, 0, 1.5);
  // the same without the cut-off is the plain sum of the line profiles of all 231 lines (each 2 µm long on either side)
  const fine = fieldOf(lines, [[-0.5, -0.5, 0], [0.5, 0.5, 3]], [11, 11, 31], { cut: 1e-5 }, PURE).sample(0, 0, 1.5);
  const rho = ratioOf(40, 10000); let sum = 0;
  for (const e of lines) sum += FOCUS.lineDoseAt(rho, e.a[1], 1.5 - e.a[2]);
  close(fine, sum, 0.005, "the block's middle without the cut-off is the sum of the line profiles");
  close(middle, 2.94, 0.03, "dose in the middle of the block, default cut-off"); close(fine, 3.17, 0.02);
  let gaussMiddle = 0;                                     // the same sum with the Gaussian beam of module 3 everywhere
  for (const e of lines) { const s = 1 + Math.pow((1.5 - e.a[2]) / ZR, 2); gaussMiddle += rho * Math.pow(s, -1.5) * Math.exp(-4 * e.a[1] * e.a[1] / (W0 * W0 * s)); }
  close(gaussMiddle, 5.16, 0.02, "the same block with the Gaussian beam, no cut-off");
  const doc = fs.readFileSync(path.join(ROOT, "assets", "lab", "MODEL.md"), "utf8");
  assert.ok(/4\.6 times the threshold[^.]*2\.9 times/.test(doc.replace(/\s+/g, " ")), "MODEL.md gives the block's middle with the Gaussian far field and with the diffraction focus");
  return "Gaussian: summed dose against the uniform cone at " + report.join(", ") + "; middle of the block " + middle.toFixed(2) + " × threshold (no cut-off " + fine.toFixed(2) + "; Gaussian beam: " + gaussMiddle.toFixed(2) + ")";
});

group("short exposures: dose goes with P² / v (twice the speed and √2 times the power write the same line)", () => {
  // without the floor the rule is exact at every speed
  const pure = { resist: NO_FLOOR };
  const a = S.plan(toEvents([{ a: [-3, 0, 0.3], b: [3, 0.4, 0.3], power: 42, speed: 8000 }]), pure);
  const b = S.plan(toEvents([{ a: [-3, 0, 0.3], b: [3, 0.4, 0.3], power: 42 * Math.SQRT2, speed: 16000 }]), pure);
  rel(a.segments[0].ratio, (42 / 35) ** 2 * (10000 / 8000), 1e-12);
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
  const P = S.model(pure);
  rel(P.lineRatio(80, 10000), 4 * P.lineRatio(40, 10000), 1e-12, "twice the power: four times the dose");
  rel(P.lineRatio(40, 20000), P.lineRatio(40, 10000) / 2, 1e-12, "twice the speed: half the dose");
  rel(P.dotRatio(40, 2), 2 * P.dotRatio(40, 1), 1e-12, "a resting exposure: dose goes with the time");
  rel(P.dotRatio(50, 0.02), 50 * 50 * 0.00002 / (35 * 35 * TAU_REF), 1e-12, "P² t over the threshold dose");
  rel(P.window(40000).threshold, 70, 1e-12, "four times the speed: twice the threshold power");
  assert.strictEqual(P.floorMw, 0); assert.strictEqual(P.floorTime, Infinity);
  // with the floor of the preset: the power always enters squared, at every exposure time
  const M = S.model({});
  rel(M.lineRatio(80, 10000), 4 * M.lineRatio(40, 10000), 1e-12);
  rel(M.dotRatio(80, 1), 4 * M.dotRatio(40, 1), 1e-12);
  // and the dose ratio is (power / threshold power at that exposure time)²
  for (const v of [300, 3000, 10000, 60000]) rel(M.lineRatio(50, v), (50 / M.window(v).threshold) ** 2, 1e-12);
  for (const t of [0.01, 0.1, 5, 250]) rel(M.dotRatio(30, t), (30 / M.dotWindow(t).threshold) ** 2, 1e-12);
  rel(M.dotRatio(50, 0.02), 50 * 50 * 0.00002 / needOf(0.00002), 1e-12, "against the definition");
  // for exposures much shorter than the floor time the P² t rule comes back
  rel(M.dotRatio(40, 0.0002) / M.dotRatio(40, 0.0001), 2, 0.004);
  rel(M.lineRatio(60, 800000) / M.lineRatio(60, 1600000), 2, 0.004);
  // the same line at twice the speed: the power rises by the ratio of the two threshold powers (less than √2).
  // The ratio is the same; the hardened line is not quite: the net dose of the line alone depends on its exposure
  // time too (section 5.3), and its contour moves by a few tenths of a percent.
  const c = S.plan(toEvents([{ a: [-3, 0, 0.3], b: [3, 0.4, 0.3], power: 42, speed: 8000 }]), {});
  const d = S.plan(toEvents([{ a: [-3, 0, 0.3], b: [3, 0.4, 0.3], power: 42 * thresholdAt(16000) / thresholdAt(8000), speed: 16000 }]), {});
  rel(d.segments[0].ratio, c.segments[0].ratio, 1e-12); rel(d.segments[0].height, c.segments[0].height, 0.005); rel(d.segments[0].width, c.segments[0].width, 0.005);
  assert.ok(thresholdAt(16000) / thresholdAt(8000) < Math.SQRT2);
  return "without the floor: ratio " + a.segments[0].ratio.toFixed(4) + " both times, fields differ by " + worst.toExponential(1) + "; with it the power rises by " + (thresholdAt(16000) / thresholdAt(8000)).toFixed(3) + " instead of 1.414";
});

group("reciprocity failure: the threshold power against the speed, and real jobs inside their windows", () => {
  const M = S.model({}), mw = (percent) => percent / 100 * 50;
  // four decades of speed: monotone, through the reference point, P²/v at the fast end, flat at the slow end
  let last = 0; const curve = [];
  for (let e = 2; e <= 6.0001; e += 0.25) {
    const v = Math.pow(10, e), th = M.window(v).threshold;
    rel(th, thresholdAt(v), 1e-12, "threshold power at " + v.toFixed(0) + " µm/s");
    assert.ok(th > last, "the threshold power rises with the speed"); last = th;
    if (Math.abs(e - Math.round(e)) < 1e-9) curve.push(th.toFixed(1));
  }
  close(M.window(10000).threshold, 35, 1e-9, "the reference point of the preset");
  const slope = (v) => Math.log(M.window(v * 1.01).threshold / M.window(v / 1.01).threshold) / Math.log(1.01 * 1.01);
  assert.ok(slope(1e6) > 0.495 && slope(1e6) < 0.5, "fast: the threshold power goes with √v, slope " + slope(1e6));
  assert.ok(slope(100) < 0.02, "slow: the threshold power no longer falls, slope " + slope(100));
  assert.ok(slope(10000) > 0.3 && slope(10000) < 0.45, "the reference speed lies in the crossover");
  close(M.window(0.001).threshold, FLOOR, 0.001, "however slowly: never below the floor");
  close(M.dotWindow(1e7).threshold, FLOOR, 0.001);
  close(M.floorPercent, FLOOR, 1e-9); close(M.floorMw, 9, 1e-9);
  rel(M.floorTime, BURN / (FLOOR * FLOOR), 1e-12);
  assert.strictEqual(M.lineRatio(17.9, 0.01) < 1, true); assert.strictEqual(M.dotRatio(17.9, 1e7) < 1, true);
  rel(M.thresholdMw(TAU_REF), 17.5, 1e-12); rel(M.ratioAt(20, TAU_REF), (40 / 35) ** 2, 1e-12);
  // a longer exposure never gives less, and it saturates at (P / floor)²
  let prev = 0;
  for (const t of [0.001, 0.01, 0.1, 1, 10, 100, 1000]) { const r = M.dotRatio(30, t); assert.ok(r > prev); prev = r; }
  assert.ok(prev < (30 / FLOOR) ** 2 && prev > 0.999 * (30 / FLOOR) ** 2);
  // the floor is an intensity: with another objective the same resist needs more power in the wider focus
  const wide = S.model({ objective: "25x", resist: "ip-dip" });
  // (the peak intensity is P / aEff: the factor is the ratio of the effective areas, 3.0132 here; the Gaussian rule gave 3.0625)
  rel(wide.floorMw / M.floorMw, wide.optics.aEff / M.optics.aEff, 1e-12); close(wide.floorMw / M.floorMw, 3.0132, 2e-4);
  // ---- real values of data/gwl.json (typical_values, examples), IP-Dip with the 63× objective ----
  const inside = (power, w, what) => assert.ok(power > w.threshold && power < w.damage, what + ": " + power + " % is not inside " + w.threshold.toFixed(1) + " to " + w.damage.toFixed(1) + " %");
  inside(40, M.window(10000), "EPFL starting recipe");
  inside(35, M.window(3000), "KIT pedestal"); inside(40, M.window(3000), "KIT beams");
  inside(34.65, M.dotWindow(0.1), "KIT springs, PulsedMode 0.1 ms");
  for (const [p, v] of [[50, 10000], [75, 10000], [50, 20000], [75, 20000]]) inside(p, M.window(v), "published set " + p + " % at " + v);
  inside(55, M.window(1000), "hand-written pattern, 55 % at 1000 µm/s");
  inside(20, M.dotWindow(250), "marker voxel, 20 % for 250 ms");
  // the first builder's third doubt: that voxel was 0.68 × 6.5 µm. Now it is a voxel.
  const marker = M.optics.voxel(M.dotRatio(20, 250));
  assert.ok(marker.width > 0.05 && marker.width < 0.2 && marker.length > 0.1 && marker.length < 0.7, "the marker voxel: " + JSON.stringify(marker));
  const mj = S.plan(toEvents([{ at: [0, 0, 0], power: 20, ms: 250 }]), {});
  assert.strictEqual(mj.dots[0].state, "ok"); rel(mj.dots[0].length, marker.length, 1e-12);
  assert.ok(!mj.findings.some((x) => /50 ×/.test(x.message)), "no longer flagged as unbelievable");
  assert.ok(M.dotRatio(100, 1e6) < 50, "no exposure of this resist reaches 50 × the threshold any more");
  // one group's measured threshold at 100 µm/s: 20 % of 68 mW = 13.6 mW. The model: within a factor of two (it was 1.75 mW)
  const piezo = mw(M.window(100).threshold);
  assert.ok(piezo > 13.6 / 2 && piezo < 13.6, "threshold at 100 µm/s: " + piezo + " mW");
  rel(mw(S.model({ resist: NO_FLOOR }).window(100).threshold), 1.75, 1e-9, "P²/v alone gave 1.75 mW");
  // ---- IP-S with the 25× objective ----
  const B = S.model({ objective: "25x", resist: "ip-s" });
  close(B.window(50000).threshold, 50, 1e-9); close(B.floorPercent, 26, 1e-9);
  inside(70, B.window(50000), "EPFL starting recipe"); inside(100, B.window(60000), "fast printing at 100 %");
  inside(40, B.dotWindow(500), "marker voxel, 40 % for 500 ms");
  const marker25 = B.optics.voxel(B.dotRatio(40, 500));
  assert.ok(marker25.width < 0.6 && marker25.length < 3, "inside the voxel size of the EPFL table: " + JSON.stringify(marker25));
  // a published dose test (20 / 40 / 60 % at 20 / 40 / 60 mm/s) straddles the threshold of a single line
  assert.ok(B.lineRatio(20, 60000) < 1 && B.lineRatio(60, 20000) > 1 && 60 < B.window(20000).damage);
  return "IP-Dip threshold at 10², 10³, 10⁴, 10⁵, 10⁶ µm/s: " + curve.join(", ") + " %; at 100 µm/s " + piezo.toFixed(1) + " mW (measured by one group: 13.6 mW); marker voxel " +
    Math.round(marker.width * 1000) + " × " + Math.round(marker.length * 1000) + " nm";
});

group("the dose field equals the time sum (no floor): short, slanted, climbing and vertical lines, corners, dots", () => {
  // Without a floor the net dose is the dose and nothing is forgotten, so the field must be the plain
  // time sum of the doses of all passes: a check of the geometry of the field (the net dose with the
  // floor is checked against its own reference in the group "net dose").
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
    const job = S.plan(events, PURE), f = S.field(job, { box, cells, cut: 1e-7 });
    f.addUntil(Infinity);
    const err = maxError(f, all, 0, true);
    let peak = 0; for (const v of f.data) peak = Math.max(peak, v);
    assert.ok(peak > 0.5, name + ": something is exposed");
    // Resting exposures are exact. A level line is exact away from its ends; near them the profile along the
    // track is a Gaussian of the right peak and integral, not the true one: within 0.6 % of the peak (measured
    // 0.49 %). A climbing line or a curve is a row of resting exposures (or, below about 5 degrees, a staircase):
    // within 0.2 % here (measured at most 0.05 % for the climbing cases, 0.13 % for the circle).
    const tol = /resting/.test(name) ? 1e-6 * peak : /short slanted|corner/.test(name) ? 0.006 * peak : 0.002 * peak;
    assert.ok(err.worst < tol, name + ": largest difference " + err.worst + " at a peak of " + peak);
    report.push((err.worst / peak * 100).toFixed(2) + " %");
  }
  // with the default cut-off (1 % of the threshold per pass) every field stays within about that 1 %
  let cutWorst = 0;
  for (const name in cases) {
    const all = cases[name], f = fieldOf(all.filter((e) => !e.skip), box, cells, {}, PURE);
    assert.strictEqual(f.cut, 0.01);
    let peak = 0; for (const v of f.data) peak = Math.max(peak, v);
    const err = maxError(f, all, 0, true).worst, passes = all.filter((e) => !e.skip).length;
    cutWorst = Math.max(cutWorst, err);
    // A straight pass is off by at most the cut-off. A curve is cut piece by piece: where the far
    // tails of many pieces meet (above and below the middle of a small circle) more is missing.
    const allowed = /short pieces/.test(name) ? 0.06 : 0.0101 * passes + (/short slanted|corner/.test(name) ? 0.006 * peak : 0.002 * peak);
    assert.ok(err <= allowed, name + ": error with the cut-off " + err);
  }
  // the peak dose of a climbing line: the model's slope factor against the time sum
  const M = S.model({});
  for (const deg of [15, 30, 60, 80, 90]) {
    const c = Math.cos(deg * Math.PI / 180), s = Math.sin(deg * Math.PI / 180), H = 40;
    const numeric = bruteDose([{ a: [-H * c, 0, -H * s], b: [H * c, 0, H * s], power: 40, speed: 10000 }], [0, 0, 0], 0.01);
    rel(M.lineRatio(40, 10000, deg), numeric, deg === 90 ? 2e-3 : 1e-3, "peak dose of a line climbing at " + deg + "°");
  }
  // vertical against horizontal, without the floor: the integral of P along the axis over the integral of P
  // across it (lEff), 2.737 (the Gaussian beam of module 3: √π zR / w0 = 3.10; with its far field 3.018)
  const P = S.model({ resist: NO_FLOOR }), vertical = P.lineRatio(40, 10000, 90) / P.lineRatio(40, 10000, 0);
  let axis = 0; for (let i = 0; i < 32000; i++) axis += 2 * FOCUS.pointProfile(0, (i + 0.5) * 1e-4) * 1e-4;
  rel(vertical, axis / FOCUS.lEff, 2e-4, "vertical against horizontal"); rel(vertical, FOCUS.pointAxis / FOCUS.lEff, 2e-4);
  close(vertical, 2.737, 0.002); assert.ok(vertical < Math.sqrt(Math.PI) * ZR / W0);
  // with the floor a vertical line gains less: it dwells three times longer, and long exposures need more dose
  assert.ok(M.lineRatio(40, 10000, 90) / M.lineRatio(40, 10000, 0) < vertical);
  return "largest differences, as a share of the peak dose: " + report.join(", ") + "; with the 1 % cut-off at most " + cutWorst.toFixed(4) + " threshold doses";
});

group("proximity: doses add, net doses only as the resist remembers them; when two lines merge", () => {
  const o = S.optics(), ratio = 1.5, power = powerFor(ratio), dc = o.mergeSpacing(ratio);
  // THE DOSE (optics().mergeSpacing): the summed dose halfway between the two lines is the threshold;
  // 242.2 nm (the Gaussian of module 3: 249.5 nm)
  close(2 * o.lineDoseAt(ratio, dc / 2, 0), 1, 1e-6); close(dc * 1000, 242.2, 0.5);
  for (const [r, nm] of [[1.21, 218.3], [1.306122, 227.2], [2.1025, 274.9]]) close(o.mergeSpacing(r) * 1000, nm, 0.5, "merge spacing at " + r);
  assert.strictEqual(o.mergeSpacing(0.5), 0);
  // in the diffraction focus the summed dose halfway is highest in the plane of the lines up to about
  // 21 × the threshold (the Gaussian beam: only up to 2.24), so the in-plane spacing is the one that matters
  for (const r of [2, 5, 10, 20]) {
    const y = o.mergeSpacing(r) / 2;
    for (let z = 0.01; z < 1.5; z += 0.01) assert.ok(2 * o.lineDoseAt(r, y, z) <= 1 + 1e-6, "at " + r + " × threshold the gap closes first in the plane (z " + z.toFixed(2) + ")");
  }
  // the same number from the dose itself: the spacing at which the dose halfway between the lines is the threshold
  let lo = 0.05, hi = 1;
  for (let i = 0; i < 60; i++) { const mid = (lo + hi) / 2; if (2 * o.lineDoseAt(ratio, mid / 2, 0) >= 1) lo = mid; else hi = mid; }
  close(lo, dc, 1e-9, "merge spacing");
  const box = [[-0.2, -0.5, -0.7], [0.2, 0.5, 0.7]], cells = [5, 201, 71];
  const pair = (d, p) => [{ a: [-4, -d / 2, 0], b: [4, -d / 2, 0], power: p || power, speed: 10000 }, { a: [-4, d / 2, 0], b: [4, d / 2, 0], power: p || power, speed: 10000 }];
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
  const NF = { substrateZ: null };
  // the resist without a floor: the field is the dose, and the lines merge at optics().mergeSpacing
  const near = fieldOf(pair(0.92 * dc), box, cells, NF, PURE), far = fieldOf(pair(1.08 * dc), box, cells, NF, PURE);
  assert.strictEqual(regions(near), 1, "8 % closer than the merge spacing: one hardened region");
  assert.strictEqual(regions(far), 2, "8 % further apart: two separate lines");
  assert.ok(near.sample(0, 0, 0) > 1 && far.sample(0, 0, 0) < 1, "the dose halfway between the lines");
  rel(far.sample(0, 0, 0), 2 * o.lineDoseAt(ratio, 1.08 * dc / 2, 0), 2e-3, "is the sum of the two skirts");
  assert.ok(o.lineSize(ratio).width < 0.92 * dc, "each line alone is narrower than the gap it bridges together with its neighbour");
  // superposition of doses, sample by sample, and no dependence on the order
  const both = pair(0.3), fa = fieldOf([both[0]], box, cells, NF, PURE), fb = fieldOf([both[1]], box, cells, NF, PURE);
  const fab = fieldOf(both, box, cells, NF, PURE), fba = fieldOf([both[1], both[0]], box, cells, NF, PURE);
  let worst = 0;
  for (let i = 0; i < fab.data.length; i++) worst = Math.max(worst, Math.abs(fab.data[i] - fa.data[i] - fb.data[i]), Math.abs(fab.data[i] - fba.data[i]));
  assert.ok(worst < 1e-6, "doses of separate exposures add (difference " + worst + ")");
  // THE NET DOSE of the preset (IP-Dip; section 5.3). The second line comes at least the galvo settling time
  // (2 ms) after the first. With memory "recover" the net dose of a sample that has not hardened is below one
  // burn dose and is forgotten within one floor time (58 µs), so the value of two separate lines is the larger
  // of their two values, sample by sample, in either order: they merge only where they touch, at the width of
  // one line (122.3 nm at the recipe). With memory "keep" their net doses add, in either order, and they merge
  // below 200.3 nm. With memory "fade" (the default, memory time 300 ms) the first line's net dose has faded
  // by e^(-gap / 300 ms) when the second comes: 2 ms later they merge below 200.1 nm.
  const M = S.model({ memory: "recover" }), K = S.model({ memory: "keep" }), F = S.model({}), rp = 40, rRho = M.lineRatio(rp, 10000);
  assert.strictEqual(F.memory, "fade", "fade is the default memory"); close(F.memoryTime, 0.3, 1e-15, "the memory time of IP-Dip");
  close(M.mergeSpacing(rp, 10000) * 1000, 122.4, 0.5, "recover: the width of one line"); rel(M.mergeSpacing(rp, 10000), M.lineSize(rp, 10000).width, 1e-12);
  close(K.mergeSpacing(rp, 10000) * 1000, 200.3, 0.5, "keep: where the net doses halfway add to one");
  close(2 * o.lineNetAt(rRho, M.lineQ(10000), K.mergeSpacing(rp, 10000) / 2, 0), 1, 1e-6);
  const fGap = 0.002, fShare = Math.exp(-fGap / 0.3), dF = F.mergeSpacing(rp, 10000);
  // (2 ms apart the weakest point lies a hair nearer the first line than halfway, so halfway is a few 1e-5 above one)
  close((1 + fShare) * o.lineNetAt(rRho, M.lineQ(10000), dF / 2, 0), 1, 5e-5, "fade: where n (1 + e^(-2 ms / 300 ms)) halfway reaches one");
  assert.ok(dF < K.mergeSpacing(rp, 10000) && dF > K.mergeSpacing(rp, 10000) - 0.001, "fade, 2 ms: just below keep (" + dF + ")");
  close(F.mergeSpacing(rp, 10000, 1e-9), K.mergeSpacing(rp, 10000), 1e-6, "fade without a pause: keep");
  assert.ok(F.mergeSpacing(rp, 10000, 1) < 0.13 && F.mergeSpacing(rp, 10000, 1) > M.mergeSpacing(rp, 10000), "fade, 1 s apart: " + F.mergeSpacing(rp, 10000, 1));
  // with a long pause the first line has faded more, so the weakest point lies nearer to it, not halfway: mergeSpacing tests
  // every point between the line centres, max(n1, memoryAfter(n1, gap) + n2) (as module 11 does). The midpoint alone would
  // give 196.4 / 164.8 / 128.0 nm at 30 ms / 0.3 s / 1 s; every point gives 195.7 / 151.1 / 125.3 nm
  const lowBetween = (d, gap) => { let low = Infinity; for (let j = 0; j <= 2000; j++) { const y = d * j / 2000, n1 = o.lineNetAt(rRho, M.lineQ(10000), y, 0), n2 = o.lineNetAt(rRho, M.lineQ(10000), d - y, 0); low = Math.min(low, Math.max(n1, F.memoryAfter(n1, gap) + n2)); } return low; };
  for (const [gap, nm] of [[0.03, 195.7], [0.3, 151.1], [1, 125.3]]) {
    const d = F.mergeSpacing(rp, 10000, gap);
    close(d * 1000, nm, 0.3, "fade, " + gap + " s apart: every point between the lines");
    assert.ok(lowBetween(0.999 * d, gap) >= 1 && lowBetween(1.001 * d, gap) < 1, "fade, " + gap + " s: joined just below, apart just above (" + lowBetween(0.999 * d, gap) + ", " + lowBetween(1.001 * d, gap) + ")");
  }
  assert.ok(lowBetween(F.mergeSpacing(rp, 10000, 0.3), 0.3) < (1 + Math.exp(-1)) * o.lineNetAt(rRho, M.lineQ(10000), F.mergeSpacing(rp, 10000, 0.3) / 2, 0), "fade, 0.3 s: the weakest point is not halfway");
  // an endless memory time may be asked for: then "fade" gives "keep"'s numbers
  const FI = S.model({ memoryMs: Infinity });
  assert.strictEqual(FI.memoryTime, Infinity, "memoryMs: Infinity is accepted"); assert.strictEqual(FI.memoryAfter(0.5, 9), 0.5);
  close(FI.mergeSpacing(rp, 10000, 1), K.mergeSpacing(rp, 10000), 1e-9, "fade with an endless memory: keep");
  close(F.memoryAfter(0.5, 0.3), 0.5 / Math.E, 1e-12); close(M.memoryAfter(0.5, 20e-6), 0.5 - 20e-6 / M.floorTime, 1e-12); assert.strictEqual(K.memoryAfter(0.5, 9), 0.5);
  const RECOVER = { memory: "recover" };
  const ga = fieldOf([both[0]], box, cells, NF, RECOVER), gb = fieldOf([both[1]], box, cells, NF, RECOVER), gab = fieldOf(both, box, cells, NF, RECOVER), gba = fieldOf([both[1], both[0]], box, cells, NF, RECOVER);
  const ka = fieldOf([both[0]], box, cells, NF, { memory: "keep" }), kb = fieldOf([both[1]], box, cells, NF, { memory: "keep" });
  const kab = fieldOf(both, box, cells, NF, { memory: "keep" }), kba = fieldOf([both[1], both[0]], box, cells, NF, { memory: "keep" });
  let wr = 0, wk = 0;
  for (let i = 0; i < gab.data.length; i++) {
    wr = Math.max(wr, Math.abs(gab.data[i] - Math.max(ga.data[i], gb.data[i])), Math.abs(gab.data[i] - gba.data[i]));
    wk = Math.max(wk, Math.abs(kab.data[i] - ka.data[i] - kb.data[i]), Math.abs(kab.data[i] - kba.data[i]));
  }
  assert.ok(wr < 1e-6, "recover: two separate lines give the larger of the two values (difference " + wr + ")");
  assert.ok(wk < 1e-6, "keep: their net doses add (difference " + wk + ")");
  // fade: between the two (never below the larger value, never above the sum) and within a few 1e-4 of keep
  const fdab = fieldOf(both, box, cells, NF), fa1 = fieldOf([both[0]], box, cells, NF), fb1 = fieldOf([both[1]], box, cells, NF);
  let fLo = 0, fHi = 0, fK = 0;
  for (let i = 0; i < fdab.data.length; i++) {
    fLo = Math.min(fLo, fdab.data[i] - Math.max(fa1.data[i], fb1.data[i])); fHi = Math.max(fHi, fdab.data[i] - fa1.data[i] - fb1.data[i]); fK = Math.max(fK, Math.abs(kab.data[i] - fdab.data[i]));
  }
  assert.ok(fLo > -1e-6 && fHi < 1e-6 && fK < 2e-3, "fade: between recover and keep, close to keep (" + fLo + ", " + fHi + ", " + fK + ")");
  for (const [d, n, mem] of [[0.92 * 0.2003, 1, "keep"], [1.08 * 0.2003, 2, "keep"], [0.92 * 0.1223, 1, "recover"], [1.08 * 0.1223, 2, "recover"], [0.92 * dc, 2, "recover"],
    [0.92 * dF, 1, "fade"], [1.08 * dF, 2, "fade"]])
    assert.strictEqual(regions(fieldOf(pair(d, rp), box, cells, NF, { memory: mem })), n, mem + ", recipe lines " + (d * 1000).toFixed(0) + " nm apart: " + n + " region(s)");
  // a dense row of weak lines (each alone below the threshold): the dose of all of them reaches the
  // threshold (no floor), the net dose does not with "recover", nor with "keep" at 0.8 × the threshold:
  // outside the core of a line its light is below the floor rate and adds no net dose (MODEL.md, section 6)
  const row = (r) => { const w = []; for (let i = -4; i <= 4; i++) w.push({ a: [-4, i * 0.15, 0], b: [4, i * 0.15, 0], power: powerFor(r), speed: 10000 }); return w; };
  assert.ok(S.plan(toEvents(row(0.8)), {}).segments.every((x) => x.state === "under" && x.width === 0));
  assert.ok(fieldOf(row(0.8), box, cells, NF, PURE).sample(0, 0, 0) > 1, "no floor: nine weak lines 150 nm apart harden together");
  const peakOf = (f) => { let m = 0; for (const v of f.data) m = Math.max(m, v); return m; };
  const rec08 = peakOf(fieldOf(row(0.8), box, cells, NF, RECOVER)), keep08 = peakOf(fieldOf(row(0.8), box, cells, NF, { memory: "keep" })), fade08 = peakOf(fieldOf(row(0.8), box, cells, NF));
  const keep097 = fieldOf(row(0.97), box, cells, NF, { memory: "keep" }), fade097 = fieldOf(row(0.97), box, cells, NF);
  assert.ok(rec08 < 1 && keep08 < 1 && keep08 < 0.76 && fade08 <= keep08, "with the floor they do not (recover " + rec08 + ", keep " + keep08 + ", fade " + fade08 + ")");
  assert.ok(keep097.sample(0, 0.075, 0) > 1 && fade097.sample(0, 0.075, 0) > 1 && peakOf(fieldOf(row(0.97), box, cells, NF, RECOVER)) < 1, "at 0.97 × the threshold they join with keep and fade, not with recover");
  assert.ok(fade097.sample(0, 0.075, 0) < keep097.sample(0, 0.075, 0), "fade a little below keep");
  return "dose: at " + ratio + " × threshold the lines merge below " + Math.round(dc * 1000) + " nm; net dose of recipe lines: " + (M.mergeSpacing(rp, 10000) * 1000).toFixed(1) +
    " nm (recover), " + (K.mergeSpacing(rp, 10000) * 1000).toFixed(1) + " nm (keep), " + (dF * 1000).toFixed(1) + " nm (fade, 2 ms); nine weak lines at 0.8: " + rec08.toFixed(3) + " / " + keep08.toFixed(3) + " / " + fade08.toFixed(3) +
    "; at 0.97 halfway: keep " + keep097.sample(0, 0.075, 0).toFixed(3) + ", fade " + fade097.sample(0, 0.075, 0).toFixed(3);
});

group("the diffraction focus in the model: calibration kept, the recipe line, two hatched layers 1 µm apart", () => {
  const M = S.model({}), o = M.optics;
  // the line law in percent does not depend on the focus: ratio = P² (v_ref / v) / ((P_ref² - P_floor²) + P_floor² v_ref / v)
  close(M.lineRatio(40, 10000), 40 * 40 / (35 * 35), 1e-9, "the recipe's ratio is still (40 / 35)² = 1.3061224");
  close(M.window(10000).threshold, 35, 1e-9); close(M.floorPercent, 18, 1e-9);
  let lo = 60000, hi = 100000;
  for (let i = 0; i < 50; i++) { const m = (lo + hi) / 2, w = M.window(m); if (w.threshold < w.damage) lo = m; else hi = m; }
  close(lo, 76600, 1000, "the window still closes at 77 mm/s");
  // what moved with the focus: the exposure time of the reference line, lEff / v_ref = 20.76 µs (Gaussian: 21.09 µs), and with it
  // the floor time tau_ref (P_ref² - P_floor²) / P_floor² and every dot ratio
  rel(M.tauRef, o.lEff / 10000, 1e-12); close(M.tauRef * 1e6, 20.7558, 1e-3);
  rel(M.floorTime, M.tauRef * (35 * 35 - 18 * 18) / (18 * 18), 1e-12); close(M.floorTime * 1e6, 57.719, 2e-3);
  close(M.dotRatio(60, 0.02), 2.8593, 1e-4, "60 % for 20 µs (Gaussian: 2.8253)"); close(M.dotWindow(0.02).threshold, 35.483, 1e-3);
  rel(M.intensityK, 1 / (o.aEff * o.aEff), 1e-12, "peak intensity = P / aEff");
  // the recipe line (40 % at 10 000 µm/s): the contour of its dose 121.7 nm × 344.9 nm (Gaussian: 123.0 × 367.3 nm), the contour
  // of its net dose (what hardens, section 5.3) 122.4 × 343.7 nm; its dose falls below 1 % of the threshold 0.817 µm above its
  // plane (Gaussian with far field: 1.161 µm)
  const doseC = o.lineSize(M.lineRatio(40, 10000)), rec = M.lineSize(40, 10000);
  close(doseC.width * 1000, 121.7, 0.5); close(doseC.height * 1000, 344.9, 0.5);
  close(rec.width * 1000, 122.39, 0.5); close(rec.height * 1000, 343.73, 0.5);
  const one = o.lineSize(100 * M.lineRatio(40, 10000));
  close(one.height / 2, 0.8172, 0.002, "1 % of the threshold above a recipe line");
  // Two hatched layers (31 lines 0.2 µm apart, the recipe), the summed DOSE in the plane halfway between them, across the hatch
  // (the resist without a floor; at 10 000 µm/s its ratio is the recipe's). Reference (independent quadrature, infinite layers):
  // 1 µm apart 0.398 to 0.420 (Gaussian with far field: 1.127, so the layers joined in version 1.1); they stop joining (minimum 1)
  // at 0.668 µm, and no bridge is left (maximum 1) from 0.707 µm. The net dose of the preset follows below.
  function midplane(spacing, cut, planOpts) {
    const ex = [];
    for (const z of [1, 1 + spacing]) for (let j = -15; j <= 15; j++) ex.push({ a: [-8, j * 0.2, z], b: [8, j * 0.2, z], power: 40, speed: 10000 });
    const f = fieldOf(ex, [[-0.1, -0.2, 1 + spacing / 2], [0.1, 0.2, 1 + spacing / 2 + 1e-3]], [3, 41, 2], { substrateZ: null, cut }, planOpts || PURE);
    let mn = Infinity, mx = 0;
    for (let j = 0; j < 41; j++) { const v = f.data[1 + 3 * j]; mn = Math.min(mn, v); mx = Math.max(mx, v); }
    return [mn, mx];
  }
  const m10 = midplane(1.0, 1e-5), m07 = midplane(0.7, 1e-5);
  close(m10[0], 0.398, 0.01); close(m10[1], 0.420, 0.01); close(m07[0], 0.920, 0.01); close(m07[1], 1.019, 0.01);
  assert.ok(midplane(0.65, 1e-5)[0] > 1 && midplane(0.69, 1e-5)[0] < 1, "the minimum crosses 1 between 0.65 and 0.69 µm");
  assert.ok(midplane(0.69, 1e-5)[1] > 1 && midplane(0.72, 1e-5)[1] < 1, "the maximum crosses 1 between 0.69 and 0.72 µm");
  const md = midplane(1.0, 0.01);                          // with the default cut-off the far tails of distant lines are left out
  assert.ok(md[0] < m10[0] && md[0] > m10[0] - 0.03, "default cut-off: " + md[0]);
  // the net dose (IP-Dip, section 5.3): with "keep" the net doses of the lines add, only the light above the floor rate
  // counts. Reference (independent script, infinite layers): 0.35 µm apart 1.200 to 1.973, 0.4 µm 0.989 to 1.751, 1 µm 0.
  // With "recover" the layers are written milliseconds apart and nothing adds: 1 µm apart 0, and 0.3 µm
  // apart the value is that of the nearest line, above 1 only in the column right above each line (a recipe line is
  // 0.344 µm tall), 0.349 between the columns. With "fade" (the default) a line of 16 µm takes 5.2 ms with its jump
  // and settling time, a layer of 31 lines 161 ms, so where a line of the second layer is written the line below it has
  // faded by about e^(-161 ms / 300 ms) = 0.58: halfway between the layers about (1 + 0.58) / 2 = 0.79 of keep.
  // Light at or below the floor rate counts as darkness for "fade" (section 5.3): so the value does not depend on the
  // cut-off, and with an endless memory time it is that of keep.
  const keep = { memory: "keep" }, k35 = midplane(0.35, 1e-5, keep), k40 = midplane(0.4, 1e-5, keep), k10 = midplane(1.0, 1e-5, keep);
  close(k35[0], 1.200, 0.01); close(k35[1], 1.973, 0.01); close(k40[0], 0.989, 0.01); close(k40[1], 1.751, 0.01); assert.strictEqual(k10[1], 0);
  const f35 = midplane(0.35, 1e-5, {}), f10 = midplane(1.0, 1e-5, {}), f35c = midplane(0.35, 0.01, {}), fInf = midplane(0.35, 1e-5, { memoryMs: 1e15 });
  assert.ok(f35[0] > 0.74 * k35[0] && f35[0] < 0.82 * k35[0] && f35[1] > 0.74 * k35[1] && f35[1] < 0.82 * k35[1], "fade, 0.35 µm apart: " + f35 + " (keep " + k35 + ")");
  close(f35c[0], f35[0], 1e-3, "fade: the cut-off changes nothing (minimum)"); close(f35c[1], f35[1], 1e-3, "fade: the cut-off changes nothing (maximum)");
  close(fInf[0], k35[0], 1e-6, "fade with an endless memory time is keep"); close(fInf[1], k35[1], 1e-6);
  assert.strictEqual(f10[1], 0, "fade, 1 µm apart: nothing (the light there is below the floor rate)");
  const r10 = midplane(1.0, 1e-5, { memory: "recover" }), r03 = midplane(0.3, 1e-5, { memory: "recover" });
  assert.strictEqual(r10[1], 0); assert.ok(r03[0] < 1 && r03[1] > 1, "recover, 0.3 µm: " + r03);
  rel(r03[1], o.lineNetAt(M.lineRatio(40, 10000), M.lineQ(10000), 0, 0.15), 2e-3, "the net dose of one line 0.15 µm above it");
  rel(r03[0], o.lineNetAt(M.lineRatio(40, 10000), M.lineQ(10000), 0.1, 0.15), 2e-3, "between the columns: that of one line 0.1 µm aside");
  return "recipe line " + (rec.width * 1000).toFixed(1) + " × " + (rec.height * 1000).toFixed(1) + " nm (net), " + (doseC.width * 1000).toFixed(1) + " × " + (doseC.height * 1000).toFixed(1) + " nm (dose); summed dose of layers 1 µm apart: " + m10[0].toFixed(3) + " to " + m10[1].toFixed(3) +
    " (default cut-off " + md[0].toFixed(3) + " to " + md[1].toFixed(3) + "), 0.7 µm apart: " + m07[0].toFixed(3) + " to " + m07[1].toFixed(3) +
    "; net dose 0.35 µm apart: keep " + k35[0].toFixed(3) + " to " + k35[1].toFixed(3) + ", fade " + f35[0].toFixed(3) + " to " + f35[1].toFixed(3);
});

group("net dose (section 5.3): one exposure as before, cutting and playing change nothing, pauses forget, corners, memory", () => {
  const M = S.model({}), o = M.optics, rho = M.lineRatio(40, 10000), q = M.lineQ(10000);
  // the constants: q of the recipe line = tau_ref / floor time = 0.3596 (with any focus: P_floor² / (P_ref² - P_floor²))
  close(q, FLOOR * FLOOR / (TH_PERCENT * TH_PERCENT - FLOOR * FLOOR), 1e-12); close(q, 0.359600, 1e-6);
  rel(M.lineNet(40, 10000), rho * (1 + q) - q, 1e-12); close(M.lineNet(40, 10000), 1.41620, 2e-5);
  close(M.lineNet(35, 10000), 1, 1e-9, "a single line starts to harden at the threshold of 1.1: one isolated exposure needs exactly burn + floor rate × time");
  for (const [p, v] of [[25, 100], [30, 1000], [60, 40000], [19, 200]]) close(M.lineNet(p, v) >= 1 ? 1 : 0, M.lineRatio(p, v) >= 1 ? 1 : 0, 0, "net and ratio agree on hardening at " + p + " % and " + v + " µm/s");
  // the recipe line in the field: 1.4162 at its centre, and the contour of its net dose (122.4 × 343.7 nm) within one cell
  const recipe = [{ a: [-4, 0, 0], b: [4, 0, 0], power: 40, speed: 10000 }];
  const job = S.plan(toEvents(recipe), {});
  rel(job.segments[0].ratio, 40 * 40 / (35 * 35), 1e-12, "segment.ratio stays the single-pass ratio");
  const fr = fieldOf(recipe, [[-0.1, -0.25, -0.5], [0.1, 0.25, 0.5]], [3, 101, 101], { substrateZ: null });
  close(fr.sample(0, 0, 0), 1.4162, 2e-3, "centre");
  let w = 0, h = 0;
  for (let j = 0; j < 101; j++) if (fr.data[1 + 3 * (j + 101 * 50)] >= 1) w++;
  for (let k = 0; k < 101; k++) if (fr.data[1 + 3 * (50 + 101 * k)] >= 1) h++;
  const size = M.lineSize(40, 10000);
  assert.ok(Math.abs((w - 1) * 0.005 - size.width) <= 0.0051 && Math.abs((h - 1) * 0.01 - size.height) <= 0.0101, "contour in the field: " + w + " × " + h + " samples");
  // one exposure against the reference (3): a level line with its ends, a line climbing at 30°, a vertical line, a point
  const cases = {
    "level line": [{ a: [-0.4, -0.1, 0.5], b: [0.5, 0.2, 0.5], power: 55, speed: 10000 }],
    "line climbing at 30°": [{ a: [-0.6, 0, 0.3], b: [0.6, 0, 0.3 + 1.2 * Math.tan(Math.PI / 6)], power: 50, speed: 10000 }],
    "vertical line": [{ a: [0.05, -0.05, 0.1], b: [0.05, -0.05, 1.3], power: 30, speed: 10000 }],
    "point": [{ at: [0.1, 0.05, 0.6], power: 40, ms: 0.04 }]
  };
  const box = [[-0.8, -0.5, 0], [0.8, 0.5, 1.4]], cells = [17, 11, 15], errs = [];
  for (const name in cases) {
    const ex = cases[name], f = fieldOf(ex, box, cells, { cut: 1e-7, substrateZ: null });
    let peak = 0, worst = 0;
    for (const v of f.data) peak = Math.max(peak, v);
    assert.ok(peak > 0.5, name + ": something is there");
    for (let k = 0; k < cells[2]; k++) for (let j = 0; j < cells[1]; j++) for (let i = 0; i < cells[0]; i++) {
      const p = [box[0][0] + i * f.cell[0], box[0][1] + j * f.cell[1], box[0][2] + k * f.cell[2]];
      worst = Math.max(worst, Math.abs(f.data[i + cells[0] * (j + cells[1] * k)] - netRef(ex[0], p)));
    }
    // a point is exact; a level line is exact away from its ends (there the profile along the track is a
    // Gaussian of the right peak and integral); a line that is not level is a row of resting exposures
    const tol = name === "point" ? 1e-5 * peak : name === "level line" ? 0.01 * peak : 0.01 * peak;
    assert.ok(worst <= tol, name + ": largest difference " + worst + " at a peak of " + peak);
    errs.push(name + " " + (worst / peak * 100).toFixed(2) + " %");
  }
  // Cutting a pass changes nothing (section 5.3): played at once or in slices of 1 µs, 37 µs and 1 ms of job time, a level
  // line, a climbing line (rows of resting exposures) and a gently climbing slow one (a staircase); the level line also
  // given as 2 and 5 collinear pieces. (Given as 60 pieces, the level line's pieces are shorter than half w0 and are written
  // as rows of resting exposures, with the true profile along the track instead of error-function ends: that changes the
  // field near the ends by the error of section 4.4, here 0.63 % of the peak. A climbing line given as pieces gets its
  // steps or stairs at other places; at slow speeds the net dose near the edge of a line is the small difference of two
  // large numbers and follows such changes strongly, so those are not compared here.)
  const cbox = [[-1.2, -0.4, 0], [1.2, 0.4, 1.2]], ccells = [25, 9, 13];
  const pathOf = (pts, power, speed) => [{ type: "path", index: 0, line: 1, points: pts, power, speed, scan: "galvo", stage: [0, 0] }];
  const cut = (a, b, n) => { const pts = []; for (let i = 0; i <= n; i++) pts.push([a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n, a[2] + (b[2] - a[2]) * i / n]); return pts; };
  let invWorst = 0;
  for (const [a, b, power, speed] of [[[-1, -0.1, 0.4], [1, 0.1, 0.4], 45, 10000], [[-0.6, 0, 0.2], [0.6, 0.1, 1.0], 30, 1000], [[-1, 0, 0.4], [1, 0, 0.43], 27, 200]]) {
    const whole = S.field(S.plan(pathOf([a, b], power, speed), {}), { box: cbox, cells: ccells, substrateZ: null }); whole.addUntil(Infinity);
    let peak = 0; for (const v of whole.data) peak = Math.max(peak, v);
    assert.ok(peak > 1, "a pass that hardens: " + peak);
    const tries = [];
    if (a[2] === b[2]) {
      for (const n of [2, 5]) { const fj = S.plan(pathOf(cut(a, b, n), power, speed), {}), ff = S.field(fj, { box: cbox, cells: ccells, substrateZ: null }); ff.addUntil(Infinity); tries.push(ff); }
      const f60 = S.field(S.plan(pathOf(cut(a, b, 60), power, speed), {}), { box: cbox, cells: ccells, substrateZ: null }); f60.addUntil(Infinity);
      let w60 = 0; for (let i = 0; i < whole.data.length; i++) w60 = Math.max(w60, Math.abs(f60.data[i] - whole.data[i]) / peak);
      assert.ok(w60 < 0.01, "60 pieces: " + w60);
    }
    const pj = S.plan(pathOf([a, b], power, speed), {});
    for (const dt of [1e-6, 37e-6, 1e-3]) {
      const ff = S.field(pj, { box: cbox, cells: ccells, substrateZ: null });
      for (let t = dt; t < pj.duration + dt; t += dt) ff.addUntil(t);
      tries.push(ff);
    }
    for (const ff of tries) for (let i = 0; i < whole.data.length; i++) invWorst = Math.max(invWorst, Math.abs(ff.data[i] - whole.data[i]) / peak);
  }
  assert.ok(invWorst < 1e-6, "the same field however the pass is cut or played (largest difference " + invWorst + " of the peak)");
  // a corner of one path (two long recipe lines meeting at 90°): inside the corner, 0.1 µm from both lines, the light of the
  // second follows that of the first with a pause of 4.2 µs; within one path such a pause shorter than the window of the
  // sample does not count (the corner rule): 0.898. With the default "fade" a pause of 4.2 µs changes nothing either way, so the
  // rule is tested with memory "recover", where the pause would cost the net dose of 4.2 µs at the floor rate (0.826 if it counted)
  const cornerOf = (mem) => {
    const f = S.field(S.plan([{ type: "path", points: [[-6, 0, 0], [0, 0, 0], [0, 6, 0]], power: 40, speed: 10000, scan: "galvo", stage: [0, 0] }], { memory: mem }),
      { box: [[-0.2, -0.2, -0.05], [0.2, 0.2, 0.05]], cells: [5, 5, 3], substrateZ: null });
    f.addUntil(Infinity); return f;
  };
  const corner = cornerOf(undefined), cornerR = cornerOf("recover");
  close(corner.sample(-0.1, 0.1, 0), 0.898, 5e-3, "inside the corner");
  close(cornerR.sample(-0.1, 0.1, 0), 0.898, 5e-3, "inside the corner, recover: the corner rule (0.826 without it)");
  // One exposure does not depend on the memory: a single line at the threshold power (35 % at 10 000 µm/s) reaches exactly 1 at
  // its centre with "fade", "recover" and "keep", and the three fields of the recipe line are the same, sample by sample
  const atTh = [{ a: [-4, 0, 0], b: [4, 0, 0], power: 35, speed: 10000 }], thBox = [[-0.1, -0.25, -0.5], [0.1, 0.25, 0.5]];
  const thF = fieldOf(atTh, thBox, [3, 51, 51], { substrateZ: null }), thR = fieldOf(atTh, thBox, [3, 51, 51], { substrateZ: null }, { memory: "recover" });
  const thK = fieldOf(atTh, thBox, [3, 51, 51], { substrateZ: null }, { memory: "keep" });
  close(thF.sample(0, 0, 0), 1, 2e-3, "a single line at the threshold power, fade");
  const frR = fieldOf(recipe, [[-0.1, -0.25, -0.5], [0.1, 0.25, 0.5]], [3, 101, 101], { substrateZ: null }, { memory: "recover" });
  const frK = fieldOf(recipe, [[-0.1, -0.25, -0.5], [0.1, 0.25, 0.5]], [3, 101, 101], { substrateZ: null }, { memory: "keep" });
  let oneWorst = 0;
  for (let i = 0; i < fr.data.length; i++) oneWorst = Math.max(oneWorst, Math.abs(fr.data[i] - frR.data[i]), Math.abs(fr.data[i] - frK.data[i]));
  for (let i = 0; i < thF.data.length; i++) oneWorst = Math.max(oneWorst, Math.abs(thF.data[i] - thR.data[i]), Math.abs(thF.data[i] - thK.data[i]));
  assert.strictEqual(oneWorst, 0, "one exposure: the same field with every memory");
  // memory: two recipe lines 0.2 µm apart, the second 3.6 ms after the first (0.8 ms of writing, a jump of 0.8 ms and the settling
  // time of 2 ms): halfway 0.502 with "recover" (one line's net dose; they do not merge), 1.004 with "keep" (the sum; they merge).
  // With "fade" (the default) the first line's 0.502 has faded by e^(-3.6 ms / 300 ms) when the second adds its 0.502: 0.998,
  // a little below keep (they just fail to merge at 0.2 µm). Written 1 s apart: 0.502 (1 + e^(-1 s / 300 ms)) = 0.520.
  const pairJob = (mem, wait) => S.plan(toEvents([{ a: [-4, -0.1, 0], b: [4, -0.1, 0], power: 40, speed: 10000 }]).concat(wait ? [{ type: "wait", seconds: wait }] : [],
    toEvents([{ a: [-4, 0.1, 0], b: [4, 0.1, 0], power: 40, speed: 10000 }])), { memory: mem });
  const pairAt = (mem, wait) => { const job = pairJob(mem, wait), f = S.field(job, { box: [[-0.2, -0.2, -0.05], [0.2, 0.2, 0.05]], cells: [5, 5, 3], substrateZ: null }); f.addUntil(Infinity); return [f.sample(0, 0, 0), job]; };
  const [pr] = pairAt("recover"), [pk] = pairAt("keep"), [pf, pj] = pairAt("fade"), [pf1, pj1] = pairAt(undefined, 1);
  close(pr, 0.502, 2e-3); close(pk, 1.004, 2e-3);
  const passGap = (job) => (job.segments[1].t0 + job.segments[1].t1) / 2 - (job.segments[0].t0 + job.segments[0].t1) / 2;
  close(passGap(pj) * 1000, 3.6, 1e-3, "the second line passes the middle 3.6 ms after the first");
  close(pf, pr * (1 + Math.exp(-passGap(pj) / 0.3)), 1e-3, "fade, 3.6 ms apart: n (1 + e^(-gap / 300 ms))");
  assert.ok(pf < pk && pf > pk - 0.01, "fade a little below keep: " + pf);
  close(pf1, pr * (1 + Math.exp(-passGap(pj1) / 0.3)), 1e-3, "fade, 1 s apart"); close(pf1, 0.520, 2e-3);
  assert.strictEqual(S.field(S.plan([], { memory: "keep" }), {}).memory, "keep"); assert.strictEqual(S.field(S.plan([], {}), {}).memory, "fade");
  assert.strictEqual(S.field(S.plan([], {}), { memory: "keep" }).memory, "keep", "field() may override the memory of the job");
  assert.strictEqual(S.field(S.plan([], { memory: "recover" }), {}).memory, "recover"); assert.strictEqual(S.plan([], {}).memory, "fade"); close(S.plan([], {}).memoryTime, 0.3, 1e-15);
  assert.ok(S.field(S.plan([], {}), {}).memoryTime === 0.3 && S.model({ memoryMs: 50 }).memoryTime === 0.05, "the memory time travels with the job and can be chosen");
  // a hatched block (hatching 0.2 µm, slicing 0.3 µm, 10 000 µm/s): the lowest value in a unit cell in its middle, at 40 %:
  // 0.349 with "recover" (one line's net dose: walls with gaps between them), 1.087 with "keep", 0.998 with "fade" (the
  // block takes 35 lines × 2.8 ms; the lines around the middle are written up to about 40 ms apart, so their net doses fade by
  // up to 13 %). It hardens through from 55.6 % (recover), 39.5 % (keep) and 40.0 % (fade); without the floor (the dose) from
  // 23 % (group 5's block)
  function blockLow(power, mem) {
    const ex = [];
    for (let k = 0; k < 5; k++) for (let j = 0; j < 7; j++) ex.push({ a: [-2, -0.6 + j * 0.2, k * 0.3], b: [2, -0.6 + j * 0.2, k * 0.3], power, speed: 10000 });
    const f = fieldOf(ex, [[-0.1, 0, 0.6], [0.1, 0.2, 0.9]], [3, 21, 31], { substrateZ: null }, { memory: mem });
    let mn = Infinity; for (const v of f.data) mn = Math.min(mn, v);
    return mn;
  }
  close(blockLow(40, "recover"), 0.349, 3e-3); close(blockLow(40, "keep"), 1.087, 5e-3); close(blockLow(40, "fade"), 0.998, 5e-3);
  assert.ok(blockLow(54.5, "recover") < 1 && blockLow(56.7, "recover") > 1, "recover: the block hardens through from about 55.6 %");
  assert.ok(blockLow(38.7, "keep") < 1 && blockLow(40.3, "keep") > 1, "keep: from about 39.5 %");
  assert.ok(blockLow(39.7, "fade") < 1 && blockLow(40.3, "fade") > 1, "fade: from about 40.0 %");
  // larger blocks (5 layers, the same recipe): each layer takes longer, so a line has faded more when the line above it comes,
  // and the recipe leaves soft seams between the layers. Lines L µm long, N per layer, timing from plan:
  // 4 µm, 7: 2.8 ms to the next line, 27.6 ms to the one above, lowest 0.998, through from 40.0 %;
  // 10 µm, 51: 4.0 / 212 ms, 0.882, 41.2 %; 20 µm, 51: 6.0 / 314 ms, 0.825, 42.0 %; 50 µm, 101: 12.0 / 1220 ms, 0.696, 44.1 %.
  // With "keep" every one of them gives 1.087 (MODEL.md, section 6)
  function bigLow(L, N, power, mem) {
    const ev = []; let li = 0;
    for (let k = 0; k < 5; k++) for (let j = 0; j < N; j++) ev.push({ type: "path", index: li, line: ++li, points: [[-L / 2, (j - (N - 1) / 2) * 0.2, 0.3 * k], [L / 2, (j - (N - 1) / 2) * 0.2, 0.3 * k]], power, speed: 10000, scan: "galvo", stage: [0, 0] });
    const job = S.plan(ev, { memory: mem }), f = S.field(job, { box: [[-0.1, 0, 0.6], [0.1, 0.2, 0.9]], cells: [3, 21, 31], substrateZ: null }); f.addUntil(Infinity);
    let mn = Infinity; for (const v of f.data) mn = Math.min(mn, v);
    const at = (g) => g.t0 + (0 - g.a[0]) / g.speed;
    return { low: mn, next: at(job.segments[1]) - at(job.segments[0]), above: at(job.segments[N]) - at(job.segments[0]) };
  }
  for (const [L, N, next, above, low, from] of [[10, 51, 4.0, 212.4, 0.882, 41.2], [20, 51, 6.0, 314.2, 0.825, 42.0], [50, 101, 12.0, 1220.4, 0.696, 44.1]]) {
    const b = bigLow(L, N, 40);
    close(b.next * 1000, next, 0.05, L + " µm block: to the next line"); close(b.above * 1000, above, 0.5, L + " µm block: to the line above");
    close(b.low, low, 3e-3, L + " µm block: lowest at 40 %"); close(bigLow(L, N, 40, "keep").low, 1.087, 5e-3, L + " µm block, keep");
    assert.ok(bigLow(L, N, from - 0.15).low < 1 && bigLow(L, N, from + 0.15).low > 1, L + " µm block: hardens through from about " + from + " %");
  }
  // texts: the 1.1 limitation is gone from the simulator, and MODEL.md describes the rule
  const src = fs.readFileSync(path.join(ROOT, "assets", "lab", "sim.js"), "utf8"), doc = fs.readFileSync(path.join(ROOT, "assets", "lab", "MODEL.md"), "utf8").replace(/\s+/g, " ");
  assert.ok(!/one isolated exposure only|simply add up/.test(src), "sim.js no longer says that the floor holds for one isolated exposure only, or that doses simply add up");
  assert.ok(/### 5\.3 The net dose/.test(doc) && /1\.232/.test(doc) && /0\.502/.test(doc) && /55\.6 %/.test(doc), "MODEL.md, section 5.3");
  // the memory "fade": named, chosen and sourced in MODEL.md and on the preset, with the quote as data/facts.json has it
  const quote = "we notice a quick rise to a maximum value within a few milliseconds (Figure 2b) and a slow decay within several hundreds of milliseconds";
  assert.ok(fs.readFileSync(path.join(ROOT, "data", "facts.json"), "utf8").includes(quote), "the quote is in data/facts.json");
  for (const k of ["ip-dip", "ip-s"]) {
    const r = S.resists[k];
    assert.ok(r.memoryMs === 300 && /teaching value, chosen/.test(r.sources.memoryMs) && r.sources.memoryMs.includes(quote) && /data\/facts\.json/.test(r.sources.memoryMs) &&
      /rise within a few milliseconds and the spread over micrometres \(diffusion\) are left out of the model/.test(r.sources.memoryMs), "the source of " + k + ".memoryMs");
  }
  assert.ok(doc.includes(quote) && /memory `"fade"`/.test(doc) && /300 ms/.test(doc) && /teaching value/.test(doc) && /few milliseconds/.test(doc) && /micromet/.test(doc), "MODEL.md names fade, 300 ms, the quote and what is left out");
  return "recipe centre " + fr.sample(0, 0, 0).toFixed(4) + "; against the reference: " + errs.join(", ") + "; cut or played: " + invWorst.toExponential(1) +
    " of the peak; corner " + corner.sample(-0.1, 0.1, 0).toFixed(3) + "; recipe pair halfway " + pr.toFixed(3) + " / " + pk.toFixed(3) + " / " + pf.toFixed(3) + " (recover / keep / fade; fade 1 s apart " + pf1.toFixed(3) +
    "); block at 40 %: " + blockLow(40, "recover").toFixed(3) + " (recover), " + blockLow(40, "keep").toFixed(3) + " (keep), " + blockLow(40, "fade").toFixed(3) + " (fade)";
});

// A decision made for this simulator on 2026-12-18 (memory "fade"): the starting recipe (40 %, 10 mm/s, slicing 0.3 µm, hatching 0.2 µm)
// should fill solid parts. Checked on the job of course module 9 (folder 08-slicing-hatching): its own GWL script, taken from
// the page, planned and developed as the page does it.
group("memory fade: the recipe fills the small cone of module 9 nearly solid (slicing 0.3 µm, hatching 0.2 and 0.1 µm)", () => {
  const html = fs.readFileSync(path.join(ROOT, "modules", "08-slicing-hatching", "index.html"), "utf8");
  const src = html.match(/function script\(slice, hatch\) \{[\s\S]*?\.join\("\\n"\);\n  \}/);
  assert.ok(src, "the page's script() was not found: adapt this test to the page");
  const consts = html.match(/const POWER = (\d+), SPEED = (\d+);/), shape = html.match(/const RADIUS = ([\d.]+), HEIGHT = ([\d.]+), FIRST = ([\d.]+);/);
  assert.ok(consts && shape, "the page's recipe and cone were not found");
  const G = require(path.join(ROOT, "assets", "lab", "gwl.js"));
  const RADIUS = +shape[1], HEIGHT = +shape[2], DRAWN = Math.PI * RADIUS * RADIUS * HEIGHT / 3;
  assert.ok(+consts[1] === 40 && +consts[2] === 10000, "the page writes the recipe, 40 % at 10 000 µm/s");
  const run = (slice, hatch, power, mem) => {
    // the page's script, with its constants (FIRST is the height of the first layer)
    const script = new Function("POWER", "SPEED", "HEIGHT", "RADIUS", "FIRST", "return (" + src[0] + ");")(power, +consts[2], HEIGHT, RADIUS, +shape[3]);
    const job = S.plan(G.run(script(slice, hatch)).events, { objective: "63x", resist: "ip-dip", memory: mem });
    const f = S.field(job, { box: job.fieldBox, maxCells: 400000, maxSide: 400 }); f.addUntil(Infinity);
    const d = S.develop(f), [nx, ny, nz] = f.dims;
    // the inside of the cone, 0.35 µm in from its surface (the outermost lines harden a band around their paths)
    let inside = 0, soft = 0, low = Infinity;
    for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const x = f.box[0][0] + i * f.cell[0], y = f.box[0][1] + j * f.cell[1], z = f.box[0][2] + k * f.cell[2];
      if (z < 0.25 || z > HEIGHT - 0.8 || Math.hypot(x, y) > RADIUS * (1 - z / HEIGHT) - 0.35) continue;
      const v = f.data[i + nx * (j + ny * k)]; inside++; if (v < 1) soft++; low = Math.min(low, v);
    }
    return { kept: d.stats.keptVolume, loose: d.stats.washedParts, inside, soft, low };
  };
  const a = run(0.3, 0.2, 40), b = run(0.3, 0.1, 40), c = run(0.3, 0.2, 41), r = run(0.3, 0.2, 40, "recover");
  for (const [name, x] of [["0.3 / 0.2 at 40 %", a], ["0.3 / 0.1 at 40 %", b], ["0.3 / 0.2 at 41 %", c]]) {
    assert.ok(x.loose === 0 && x.kept > DRAWN && x.inside > 10000, name + ": one piece, larger than drawn " + JSON.stringify(x));
  }
  // at 40 % with hatching 0.2 µm a few samples between the lowest layers, where the layers are largest and take longest,
  // stay just below the net dose needed (0.98); the page's own default is hatching 0.2 µm; hatching 0.1 µm and 41 % are solid throughout
  assert.ok(a.soft / a.inside < 0.005 && a.low > 0.95, "fade, the recipe: nearly solid inside (" + a.soft + " of " + a.inside + " samples below 1, lowest " + a.low.toFixed(3) + ")");
  assert.ok(b.soft === 0 && c.soft === 0, "fade: solid at hatching 0.1 µm and at 41 % (" + b.soft + ", " + c.soft + ")");
  assert.ok(r.soft / r.inside > 0.3 && r.kept < a.kept, "recover: walls with gaps (" + r.soft + " of " + r.inside + " below 1)");
  return "fade at 40 %: " + (100 * a.kept / DRAWN).toFixed(0) + " % of the drawn volume stands, " + a.soft + " of " + a.inside + " inside samples below 1 (lowest " + a.low.toFixed(3) + "); hatching 0.1: lowest " + b.low.toFixed(2) +
    "; 41 %: lowest " + c.low.toFixed(3) + "; recover at 40 %: " + (100 * r.kept / DRAWN).toFixed(0) + " %, " + r.soft + " below 1";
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
  // the value is the net dose over the dose needed (section 5.3): for a point exposure of the time t,
  // ratio (1 + q) P - q with q = t / floor time
  const Md = S.model({}), ratio = Md.dotRatio(40, 0.05), q = 50e-6 / Md.floorTime, o = S.optics();
  rel(f.data[best], ratio * (1 + q) - q, 1e-5);
  // one step along each axis, read with the documented index order
  rel(f.data[best + 1], o.voxelNetAt(ratio, q, 0.1, 0), 1e-4, "x + 1");
  rel(f.data[best + 51], o.voxelNetAt(ratio, q, 0.125, 0), 1e-4, "y + 1");
  rel(f.data[best + 51 * 41], o.voxelNetAt(ratio, q, 0, 0.1), 1e-4, "z + 1");
  assert.ok(f.data[best + 51 * 41] > f.data[best + 1], "the focus is longer along z than across");
  // the corners of the box are the first and the last sample
  const corners = fieldOf([{ at: [-2, -3, 0], power: 40, ms: 0.05 }, { at: [3, 2, 2.5], power: 40, ms: 0.1 }], box, cells);
  const q1 = 100e-6 / Md.floorTime;
  rel(corners.data[0], ratio * (1 + q) - q, 1e-5); rel(corners.data[corners.data.length - 1], Md.dotRatio(40, 0.1) * (1 + q1) - q1, 1e-5);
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
  assert.ok(worst < 2e-6 * (1 + Math.max(...before)), "stepping through time gives the same field (difference " + worst + ")");
  // everything at once, but in slices of 20 µs: many calls, the same field
  const sliced = S.field(job, { box, cells });
  let slices = 0, r0 = sliced.addUntil(Infinity, 0.02);
  assert.ok(!r0.done && r0.changed, "a budget of 20 µs is not enough for one go: done is false");
  assert.ok(sliced.time > 0 && sliced.time < job.duration, "and the field says how far it got");
  while (!sliced.addUntil(Infinity, 0.02).done) assert.ok(++slices < 100000);
  let worst2 = 0;
  for (let i = 0; i < before.length; i++) worst2 = Math.max(worst2, Math.abs(before[i] - sliced.data[i]));
  assert.ok(worst2 < 2e-6 * (1 + Math.max(...before)) && slices > 3, "slices of the budget give the same field (difference " + worst2 + ", " + slices + " slices)");
  // half-way through one line: the first half is written, the second is not. At the focus a sample has had half of
  // its dose in half of its window, so half of its net dose (section 5.3)
  const one = S.plan(toEvents([{ a: [-2, 0, 0.3], b: [2, 0, 0.3], power: 50, speed: 10000 }]), {});
  const half = S.field(one, { box, cells });
  half.addUntil(one.duration / 2);
  const full = S.model({}).lineNet(50, 10000);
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
  let r, took = Infinity;                                // (the quickest of up to eight tries: other work on the machine can hold one up)
  for (let i = 0; i < 8 && took >= 60; i++) { bf.reset(); const t0 = ms(); r = bf.addUntil(Infinity, 2); took = ms() - t0; }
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
  rel(M.window(40000).threshold, thresholdAt(40000), 1e-9, "four times the speed: 1.8 times the threshold power (2 without the floor)");
  for (const v of [100, 3000, 20000, 200000]) close(M.window(v).damage, 85, 1e-9, "the damage power is a plain power limit");
  close(M.dotWindow(250).damage, 85, 1e-9);
  assert.ok(M.window(60000).threshold < M.window(60000).damage && M.window(90000).threshold > M.window(90000).damage, "at high speed the window closes");
  // the limit is one of intensity: a wider focus takes more power
  const wideFocus = S.model({ objective: "25x", resist: "ip-dip" });
  rel(wideFocus.window(10000).damage / 85, wideFocus.optics.aEff / M.optics.aEff, 1e-12);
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
  assert.ok(has(job, "error", /^The line segment is below the threshold/), "one line: not \"every\"");
  // over-exposed
  job = run([{ a: [-5, 0, 0], b: [5, 0, 0], power: 95, speed: 10000, line: 9 }]);
  assert.strictEqual(job.segments[0].state, "over");
  f = job.findings.find((x) => /damage limit/.test(x.message));
  assert.ok(f && f.level === "error" && f.line === 9 && /85/.test(f.message), JSON.stringify(f));
  assert.deepStrictEqual(job.counts, { ok: 0, under: 0, over: 1 });
  // the hint names ONE limit, the one of the message, and says that its own number is a margin below it
  var limits = (f.message + " " + f.hint).match(/\d+(\.\d+)? %/g);
  assert.ok(/a tenth below that limit of 85(\.0)? %/.test(f.hint) && /to about 7[67] %/.test(f.hint) && !/below 76\.5 %/.test(f.hint), f.hint);
  assert.deepStrictEqual(limits.filter(function (v, i) { return limits.indexOf(v) === i; }).length, 3, "95 %, the limit, and the margin: " + limits.join(", "));
  // the pause after a galvo jump is a teaching value of the machine; no setting event changes it
  var jump = [{ type: "path", points: [[0, 0, 0], [1, 0, 0]], power: 50, speed: 10000, line: 1 }, { type: "path", points: [[5, 0, 0], [6, 0, 0]], power: 50, speed: 10000, line: 2 }];
  assert.strictEqual(S.plan(jump, {}).duration, S.plan([{ type: "setting", name: "GalvoSettlingTime", value: 50 }].concat(jump), {}).duration, "a GalvoSettlingTime event is not part of the model");
  assert.strictEqual(run([{ at: [0, 0, 0], power: 95, ms: 0.02 }]).dots[0].state, "over");
  // inside the glass, and anchored a little below the interface
  job = run([{ a: [-5, 0, -3], b: [5, 0, -3], power: 50, speed: 10000, line: 2 }]);
  assert.ok(has(job, "warning", /Everything is written below the interface, inside the glass/));
  // the usual anchor (FindInterfaceAt 0.5): the first layers are lost in the glass, which is a note, not a fault
  job = run([-0.5, -0.2, 0.1, 0.4].map((z, i) => ({ a: [-5, 0, z], b: [5, 0, z], power: 50, speed: 10000, line: 2 + i })));
  assert.ok(has(job, "note", /1 line segment \(source line 2\) lies entirely below the interface/) && !job.findings.some((x) => x.level !== "note"), JSON.stringify(job.findings));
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
  assert.ok(has(job, "note", /ten times away/), "far from the calibrated speed: the threshold is flagged as less certain");
  f = job.findings.find((x) => /below the threshold/.test(x.message));
  assert.ok(f && /does not help/.test(f.hint) && /18/.test(f.hint) && /however long/.test(f.hint), "below the floor no speed is slow enough: " + JSON.stringify(f));
  f = run([{ a: [5, 10, 0], b: [50, 10, 0], power: 19, speed: 5000, line: 3 }]).findings.find((x) => /below the threshold/.test(x.message));
  assert.ok(f && /write more slowly than/.test(f.hint), "above the floor a slower speed does it: " + JSON.stringify(f));
  rel(S.model({}).lineRatio(19, Number(/more slowly than ([\d.]+)/.exec(f.hint)[1])), 1, 0.02, "and the speed named is the right one");
  assert.ok(!has(run([{ a: [5, 10, 0], b: [50, 10, 0], power: 4, speed: 100, scan: "piezo" }]), "warning", /outside the range of the piezo/));
  assert.ok(has(run([{ a: [0, 0, 0], b: [0, 0, 320], power: 30, speed: 10000 }]), "warning", /piezo can travel/));
  assert.ok(has(run([{ a: [0, 0, 0], b: [0, 0, 200], power: 30, speed: 10000 }]), "warning", /working distance/), "oil immersion: 190 µm");
  assert.ok(!has(run([{ a: [0, 0, 0], b: [0, 0, 200], power: 30, speed: 10000 }], { objective: "63x-dill" }), "warning", /working distance/));
  // a fragile line, a very long exposure, a very long job
  assert.ok(has(run([{ a: [-5, 0, 0], b: [5, 0, 0], power: powerFor(1.05), speed: 10000 }]), "note", /barely above/));
  assert.ok(has(run([{ at: [0, 0, 0], power: 20, ms: 250 }]), "note", /exposing longer changes almost nothing/), "a very long point exposure: its size is set by the power");
  assert.ok(!has(run([{ at: [0, 0, 0], power: 34.65, ms: 0.1 }]), "note", /exposing longer/));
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
  // weak lines 0.12 µm apart. With memory "recover" separate lines do not add up: every line is below the threshold, that
  // is an error, and nothing hardens
  const weakAt = (r) => { const w = []; for (let i = -6; i <= 6; i++) w.push({ a: [-2, i * 0.12, 0], b: [2, i * 0.12, 0], power: powerFor(r), speed: 10000, line: 20 + i }); return w; };
  job = S.plan(toEvents(weakAt(0.97)), { memory: "recover" });
  assert.ok(job.findings.some((x) => x.level === "error" && /Every line segment is below the threshold/.test(x.message) && /Separate lines do not add up/.test(x.message)), JSON.stringify(job.findings));
  f = S.field(job, { cells: [61, 61, 21] }); f.addUntil(Infinity);
  rep = S.inspect(job, S.develop(f));
  assert.ok(!rep.some((x) => x.title === "Proximity effect") && rep.some((x) => /Nothing reached the threshold/.test(x.text)));
  assert.ok(rep.some((x) => x.title === "About this simulation" && /forgets/.test(x.text) && /58 µs/.test(x.text)), "the report says how the resist forgets");
  // with memory "fade" (the default) the net doses of lines written milliseconds apart add, a little less than with "keep":
  // dense and weak is a warning, the block hardens, and the report names the proximity effect and the memory time
  job = S.plan(toEvents(weakAt(0.97)), {});
  assert.ok(job.findings.some((x) => x.level === "warning" && /below the threshold/.test(x.message) && /net dose/.test(x.message)) && !job.findings.some((x) => /Separate lines do not add up/.test(x.message)),
    "fade: dense and weak is a warning " + JSON.stringify(job.findings));
  f = S.field(job, { cells: [61, 61, 21] }); f.addUntil(Infinity);
  rep = S.inspect(job, S.develop(f));
  assert.ok(rep.some((x) => x.title === "Proximity effect" && /memory time of 300 ms \(a teaching value\)/.test(x.text)), "fade: the proximity effect");
  // "About this simulation" is one sentence that points to the section of the page (the memory rule of the default
  // run stands there and in the item on the proximity effect, no longer in eleven lines at the end of every report)
  const about = rep.find((x) => x.title === "About this simulation");
  assert.ok(about && about === rep[rep.length - 1] && about.code === "about" && about.href === "#about" && /What this is, and what it leaves out/.test(about.text) && /Print lab page/.test(about.text) &&
    !/58 µs/.test(about.text) && about.text.split(". ").length <= 2 && about.text.length < 260, about && about.text);
  // with memory "keep" their net doses add: dense and weak is a warning, and the proximity effect is named
  job = S.plan(toEvents(weakAt(0.97)), { memory: "keep" });
  assert.ok(job.findings.some((x) => x.level === "warning" && /below the threshold/.test(x.message) && /net dose/.test(x.message)), "dense and weak: a warning, not an error");
  f = S.field(job, { cells: [61, 61, 21] }); f.addUntil(Infinity);
  rep = S.inspect(job, S.develop(f));
  assert.ok(rep.some((x) => x.title === "Proximity effect"));
  assert.ok(rep.some((x) => x.title === "About this simulation" && /never forgotten/.test(x.text)));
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

group("a point exposure played in time; weak passes at one place: what the net dose remembers", () => {
  // Astra 6, finding 1: what is in at a moment depends only on the light up to that moment. A 60 % point sampled at
  // 20 µs has the net dose ratio (1 + q) - q of a 20 µs exposure (q = 20 µs / floor time): 3.504, whatever its programmed end.
  const M = S.model({});
  const box = [[-1, -1, -1], [1, 1, 1]], cells = [21, 21, 21];
  const short = S.plan(toEvents([{ at: [0, 0, 0], power: 60, ms: 0.02 }]), {});
  const long = S.plan(toEvents([{ at: [0, 0, 0], power: 60, ms: 1 }]), {});
  const fs = S.field(short, { box, cells }), fl = S.field(long, { box, cells });
  fs.addUntil(20e-6); fl.addUntil(20e-6);
  const rho = M.dotRatio(60, 0.02), q20 = 20e-6 / M.floorTime, want = rho * (1 + q20) - q20;
  close(want, 3.5036, 2e-3, "60 % for 20 µs: the net dose at the centre");
  rel(fs.sample(0, 0, 0), want, 1e-5, "the job that ends at 20 µs");
  rel(fl.sample(0, 0, 0), want, 1e-5, "the job that ends at 1 ms, sampled at 20 µs");
  for (const end of [0.05, 0.2, 5]) {
    const other = S.field(S.plan(toEvents([{ at: [0, 0, 0], power: 60, ms: end }]), {}), { box, cells });
    other.addUntil(20e-6);
    rel(other.sample(0, 0, 0), want, 1e-5, "the job that ends at " + end + " ms, sampled at 20 µs");
  }
  // the whole field is the same, not only the centre (where the short job is cut off at 1 % of the threshold
  // dose the longer one is cut further out, but there the light is below the floor rate and adds nothing)
  let worst = 0;
  for (let i = 0; i < fs.data.length; i++) worst = Math.max(worst, Math.abs(fs.data[i] - fl.data[i]));
  assert.ok(worst < 1e-5 * want, "equal histories give equal fields (difference " + worst + ")");
  // a point exposure hardens where its net dose reaches one, which is the voxel of section 4.2: P = 1 / ratio
  const vox = S.optics().voxel(rho);
  assert.ok(S.optics().voxelNetAt(rho, q20, 0.999 * vox.width / 2, 0) > 1 && S.optics().voxelNetAt(rho, q20, 1.001 * vox.width / 2, 0) < 1);
  // the end state: the parts add up to the whole exposure, in 37 steps of time as at once
  const parts = S.field(long, { box, cells });
  for (let n = 1; n <= 37; n++) parts.addUntil(long.duration * n / 37);
  fl.addUntil(Infinity);
  const q1 = 1e-3 / M.floorTime;
  rel(fl.sample(0, 0, 0), M.dotRatio(60, 1) * (1 + q1) - q1, 1e-5, "the whole exposure");
  let worst2 = 0;
  for (let i = 0; i < fl.data.length; i++) worst2 = Math.max(worst2, Math.abs(fl.data[i] - parts.data[i]));
  assert.ok(worst2 < 1e-6 * (1 + fl.sample(0, 0, 0)), "37 steps in time give the same end state (difference " + worst2 + ")");
  // and a job rebuilt without its packed exposures (opsOf) plays the same way
  const copy = Object.assign({}, long), fc = S.field(copy, { box, cells });
  fc.addUntil(20e-6);
  rel(fc.sample(0, 0, 0), want, 1e-5, "a rebuilt job");
  // Weak passes at one place, below the floor (15 % against 18 %): one 2 ms exposure, two of 1 ms and twenty of 0.1 ms
  // at the same place, one right after the other (no settling pause between them: machine.galvoSettlingMs 0). The
  // light there is below the floor rate, so the net dose never grows: nothing hardens, however the exposure is cut.
  // (Version 1.1 added the ratios of the passes: 0.675, 1.313 and 8.754, and the last two hardened.)
  const NOPAUSE = { machine: { galvoSettlingMs: 0 } };
  const dotsOf = (n, ms, gapS, power, lineOf) => { const ev = []; for (let i = 0; i < n; i++) { if (i && gapS) ev.push({ type: "wait", seconds: gapS }); ev.push(toEvents([{ at: [0, 0, 0], power, ms, line: lineOf ? lineOf(i) : 3 + i }])[0]); } return ev; };
  const one = S.plan(dotsOf(1, 2, 0, 15), NOPAUSE), two = S.plan(dotsOf(2, 1, 0, 15), NOPAUSE), twenty = S.plan(dotsOf(20, 0.1, 0, 15), NOPAUSE);
  close(one.duration, 0.002, 1e-12); close(two.duration, 0.002, 1e-12); close(twenty.duration, 0.002, 1e-12);
  const dotRho = (p, t) => p * p / (FLOOR * FLOOR + (TH_PERCENT * TH_PERCENT - FLOOR * FLOOR) * TAU_REF / t);
  rel(one.dots[0].ratio, dotRho(15, 0.002), 1e-9); close(one.dots[0].ratio, 0.675, 0.002, "one 2 ms point at 15 %: the ratio of 1.1");
  for (const [name, job] of [["one of 2 ms", one], ["two of 1 ms", two], ["twenty of 0.1 ms", twenty]]) {
    const ft = S.field(job, { box, cells }); ft.addUntil(Infinity);
    let mx = 0; for (const v of ft.data) mx = Math.max(mx, v);
    assert.strictEqual(mx, 0, name + " at 15 %: nothing");
    assert.ok(!job.findings.some((x) => /same place/.test(x.message)), name + ": nothing adds");
    const u = job.findings.find((x) => /below the threshold/.test(x.message));
    assert.ok(u && u.level === "error" && /below about 18(\.0)? %/.test(u.hint) && /however long/.test(u.hint) && /however often/.test(u.hint), name + ": " + JSON.stringify(u));
    for (const mem of ["keep", "recover"]) { const fk = S.field(S.plan(job === one ? dotsOf(1, 2, 0, 15) : job === two ? dotsOf(2, 1, 0, 15) : dotsOf(20, 0.1, 0, 15), Object.assign({ memory: mem }, NOPAUSE)), { box, cells }); fk.addUntil(Infinity); assert.strictEqual(fk.sample(0, 0, 0), 0, name + ", " + mem); }
  }
  // Above the floor (30 %): cutting an exposure without a pause changes nothing, with every memory. Reference: 1.232 for
  // 40 µs in one, in four or in forty pieces. A pause: with "recover" it costs the floor rate times its length (four of 10 µs
  // 5 µs apart 0.972, does not harden; 20 µs apart 0.308; two of 20 µs 10 µs apart 1.059); with "fade" (the default) a pause
  // of g scales the net dose by e^(-g / 300 ms), so two exposures of net n give n (1 + e^(-g / 300 ms)) (the closed form).
  const RECOVER = { memory: "recover" };
  const peakOf = (ev, o) => { const job = S.plan(ev, Object.assign({}, NOPAUSE, o || {})), f = S.field(job, { box, cells }); f.addUntil(Infinity); return [f.sample(0, 0, 0), job, f]; };
  const v1 = peakOf(dotsOf(1, 0.04, 0, 30))[0], v4 = peakOf(dotsOf(4, 0.01, 0, 30))[0], v40 = peakOf(dotsOf(40, 0.001, 0, 30))[0];
  close(v1, 1.232, 2e-3); close(v4, v1, 1e-6, "four pieces"); close(v40, v1, 1e-6, "forty pieces");
  for (const o of [RECOVER, { memory: "keep" }]) { close(peakOf(dotsOf(4, 0.01, 0, 30), o)[0], v1, 1e-6, o.memory + ": four pieces"); close(peakOf(dotsOf(40, 0.001, 0, 30), o)[0], v1, 1e-6, o.memory + ": forty pieces"); }
  close(peakOf(dotsOf(4, 0.01, 5e-6, 30), RECOVER)[0], 0.972, 2e-3, "recover: four of 10 µs, 5 µs apart"); close(peakOf(dotsOf(4, 0.01, 20e-6, 30), RECOVER)[0], 0.308, 2e-3, "recover: 20 µs apart");
  close(peakOf(dotsOf(2, 0.02, 10e-6, 30), RECOVER)[0], 1.059, 2e-3, "recover: two of 20 µs, 10 µs apart");
  const n20 = (() => { const r = M.dotRatio(30, 0.02), q = 20e-6 / M.floorTime; return r * (1 + q) - q; })();
  close(n20, v1 / 2, 1e-3, "one 20 µs exposure: half the net dose of one of 40 µs");
  const gapRows = [];
  for (const g of [10e-6, 1e-3, 30e-3, 0.3, 1, 3]) {
    const got = peakOf(dotsOf(2, 0.02, g, 30))[0], want = n20 * (1 + Math.exp(-g / 0.3));
    close(got, want, 1e-5 * want, "fade: two of 20 µs, " + g * 1000 + " ms apart");
    gapRows.push(g * 1000 + " ms " + got.toFixed(4));
  }
  close(peakOf(dotsOf(2, 0.02, 0.3, 30))[0] - n20, n20 / Math.E, 1e-5, "after one memory time 1 / e is left");
  const four = peakOf(dotsOf(4, 0.01, 5e-6, 30))[0];
  close(four, (v1 / 4) * (1 + Math.exp(-5e-6 / 0.3) * (1 + Math.exp(-5e-6 / 0.3) * (1 + Math.exp(-5e-6 / 0.3)))), 1e-5, "fade: four of 10 µs, 5 µs apart: they harden");
  // the same exposures, each alone below the threshold (30 % for 10 µs: ratio 0.31): with "recover" plan names the four that
  // follow on without a pause as hardening together at one place, and does not when they are 20 µs apart
  const [vt, tog, ftog] = peakOf(dotsOf(4, 0.01, 0, 30, (i) => 3 + i), RECOVER);
  assert.ok(tog.dots.every((d) => d.state === "under"));
  const tw = tog.findings.find((x) => /fall on the same place/.test(x.message));
  assert.ok(tw && tw.level === "warning" && /source lines 3, 4, 5/.test(tw.message) && /within 40 µs/.test(tw.message) && /forgets it at the floor rate/.test(tw.message) &&
    !/one isolated exposure/.test(tw.message), JSON.stringify(tog.findings));
  assert.ok(vt > 1, "and the field hardens there");
  const rep = S.inspect(tog, S.develop(ftog));
  assert.ok(rep.some((x) => x.title === "Weak passes that add up" && x.level === "warning"), "inspect names it");
  assert.ok(rep.some((x) => x.title === "Weak exposures that add up" && /58 µs/.test(x.text)), "and the developed view confirms it");
  assert.ok(!peakOf(dotsOf(4, 0.01, 20e-6, 30), RECOVER)[1].findings.some((x) => /same place/.test(x.message)), "recover, 20 µs apart: they do not harden together");
  // with "fade" four weak exposures 20 ms apart still harden together, and plan and field agree on how far: the peak plan
  // names is the field's value at the centre (both run the rule of section 5.3 over the same windows)
  const [vf, fj, ff] = peakOf(dotsOf(4, 0.01, 0.02, 30, (i) => 3 + i));
  const fw = fj.findings.find((x) => /fall on the same place/.test(x.message));
  const wantF = (v1 / 4) * (1 + Math.exp(-0.02 / 0.3) * (1 + Math.exp(-0.02 / 0.3) * (1 + Math.exp(-0.02 / 0.3))));
  close(vf, wantF, 1e-5, "fade: four of 10 µs, 20 ms apart");
  assert.ok(fw && /within 60 ms/.test(fw.message) && /memory time of 300 ms/.test(fw.message) && /teaching value/.test(fw.message), "fade: plan names it " + JSON.stringify(fw));
  const planPeak = +fw.message.match(/together they reach ([0-9.]+) ×/)[1];
  close(planPeak, vf, 0.006, "plan's peak (" + planPeak + ") and the field's (" + vf.toFixed(4) + ")");
  assert.ok(S.inspect(fj, S.develop(ff)).some((x) => x.title === "Weak exposures that add up" && /memory time of 300 ms \(a teaching value\)/.test(x.text)), "fade: the developed view confirms it");
  // plan and field agree that four 30 % exposures of 10 µs, 1 s apart, do not harden together with fade (0.308 (1 + e^-3.3 + ...) < 1)
  const [vs, sj] = peakOf(dotsOf(4, 0.01, 1, 30, (i) => 3 + i));
  assert.ok(vs < 1 && !sj.findings.some((x) => /same place/.test(x.message)), "fade, 1 s apart: " + vs);
  // light at or below the floor rate counts as darkness for "fade", in plan as in the field: two 30 % exposures of 20 µs with
  // 2 ms of 10 % (below the floor of 18 %) between them at the same place add as if the 2 ms were dark, and plan names the same
  // peak as the field (without the rule the weak light would take the first net dose away and nothing would harden)
  const darkEv = [toEvents([{ at: [0, 0, 0], power: 30, ms: 0.02, line: 3 }])[0], toEvents([{ at: [0, 0, 0], power: 10, ms: 2, line: 4 }])[0], toEvents([{ at: [0, 0, 0], power: 30, ms: 0.02, line: 5 }])[0]];
  const [vd, dj] = peakOf(darkEv);
  close(vd, n20 * (1 + Math.exp(-0.002 / 0.3)), 1e-4, "fade: weak light below the floor between two exposures counts as darkness (field)");
  const dw = dj.findings.find((x) => /fall on the same place/.test(x.message));
  assert.ok(dw, "fade: plan names the two exposures that harden together across weak light " + JSON.stringify(dj.findings));
  close(+dw.message.match(/together they reach ([0-9.]+) ×/)[1], vd, 0.006, "plan's peak across weak light and the field's (" + vd.toFixed(4) + ")");
  // the same line written twice below the threshold, once each way, as two paths: 2 ms apart (the settling time), so with
  // "recover" nothing adds; with "keep" the net doses add (0.59 + 0.59) and plan says so; with "fade" nearly as much
  const twice = toEvents([{ a: [-2, 0, 0], b: [2, 0, 0], power: powerFor(0.7), speed: 10000, line: 5 }, { a: [2, 0, 0], b: [-2, 0, 0], power: powerFor(0.7), speed: 10000, line: 6 }]);
  assert.ok(!S.plan(twice, RECOVER).findings.some((x) => /same place/.test(x.message)), "two weak lines 2 ms apart: recover forgets");
  const kw = S.plan(twice, { memory: "keep" }).findings.find((x) => /fall on the same place/.test(x.message));
  assert.ok(kw && /never forgets/.test(kw.message) && /memory "keep"/.test(kw.message), "keep: " + JSON.stringify(kw));
  const fw2 = S.plan(twice, {}).findings.find((x) => /fall on the same place/.test(x.message));
  assert.ok(fw2 && /memory time of 300 ms/.test(fw2.message), "fade: " + JSON.stringify(fw2));
  // review of the Astra 6 fixes, finding 1: one line given as points 10 nm apart and written once is
  // one pass, not many; the same fine path written there and back in one event comes back to the turning point
  // within microseconds, and there the two passes harden together
  const fine = [], back = [];
  for (let i = 0; i <= 100; i++) fine.push([i * 0.01, 0, 0.2]);
  for (let i = 99; i >= 0; i--) back.push([i * 0.01, 0, 0.2]);
  const pathEv = (points) => [{ type: "path", index: 0, line: 105, points, power: powerFor(0.7), speed: 10000, scan: "galvo", stage: [0, 0] }];
  const once = S.plan(pathEv(fine), {});
  assert.ok(once.segments.length === 100 && once.segments[0].ratio < 1, "100 weak pieces");
  assert.ok(!once.findings.some((x) => /same place/.test(x.message)), "a finely sampled line written once: " + JSON.stringify(once.findings.map((x) => x.message)));
  const G = require(path.join(ROOT, "assets", "lab", "gwl.js"));
  const gtxt = "PowerScaling 1\nLaserPower 30\nScanSpeed 10000\n" + fine.map((p) => p[0].toFixed(3) + " 0 0.2").join("\n") + "\nWrite\n";
  const gjob = S.plan(G.run(gtxt).events, {});
  assert.ok(gjob.segments[0].ratio < 1 && !gjob.findings.some((x) => /same place/.test(x.message)), "the GWL line in 10 nm steps at 30 %");
  const there = S.plan(pathEv(fine.concat(back)), {});
  assert.ok(there.findings.some((x) => /fall on the same place/.test(x.message)), "there and back in one event: the turning point");
  // the field, with "recover": the two passes harden together 0.1 to 0.2 µm before the turning point, where they come back
  // within about one window of the line (40 µs); right at the turning point each pass gives only half of its dose (a line's
  // end), and further away the first pass is forgotten before the second comes. With "fade" the first pass is still there
  // (the second comes within 0.2 ms): the line hardens along its whole length, except at its ends
  const ftb = S.field(S.plan(pathEv(fine.concat(back)), RECOVER), { box: [[0, -0.2, 0], [1.2, 0.2, 0.4]], cells: [121, 3, 3] }); ftb.addUntil(Infinity);
  let nearTurn = 0; for (let x = 0.75; x <= 1.0001; x += 0.01) nearTurn = Math.max(nearTurn, ftb.sample(x, 0, 0.2));
  assert.ok(nearTurn > 1 && ftb.sample(0.5, 0, 0.2) < 1 && ftb.sample(1.0, 0, 0.2) < 1, "recover: the field hardens near the turning point only (" + nearTurn + ", " + ftb.sample(0.5, 0, 0.2) + ")");
  const ftf = S.field(there, { box: [[0, -0.2, 0], [1.2, 0.2, 0.4]], cells: [121, 3, 3] }); ftf.addUntil(Infinity);
  assert.ok(ftf.sample(0.5, 0, 0.2) > 1 && ftf.sample(0.2, 0, 0.2) > 1, "fade: the line written there and back hardens along its length (" + ftf.sample(0.5, 0, 0.2) + ")");
  // Astra 6, findings 3 and 11: the damage limit is the model's, and the 360 µm is read as the course reads it
  const over = S.plan(toEvents([{ a: [-3, 0, 0], b: [3, 0, 0], power: 95, speed: 10000 }]), {});
  const of = over.findings.find((x) => /damage limit/.test(x.message));
  assert.ok(/damage limit of the model/.test(of.message) && /teaching value/.test(of.message) && /depends on the resist, the machine and the speed/.test(of.message), of.message);
  const fo = S.field(over, { cells: [81, 21, 31] }); fo.addUntil(Infinity);
  const dmg = S.inspect(over, S.develop(fo)).find((x) => x.title === "Damaged polymer");
  assert.ok(dmg && /teaching value/.test(dmg.text) && !/in a real print that polymer is/.test(dmg.text), dmg && dmg.text);
  // review of the Astra 6 fixes, finding 2: no source in data/ says which dose shrinks more
  const shrinkWords = Object.keys(S.resists).map((k) => S.resists[k].sources.shrink).join(" ") + " " + require("fs").readFileSync(path.join(ROOT, "assets", "lab", "MODEL.md"), "utf8").replace(/\s+/g, " ");
  assert.ok(!/more for weakly exposed|lower the dose, the more|shrinks? less/.test(shrinkWords) && /changes with the dose \(Qu et al\. 2017\)/.test(shrinkWords), "shrinkage sources give no direction");
  const wd = S.objectives["63x-dill"].sources.workingDistance;
  assert.ok(!/used for dip-in writing/.test(wd) && /course's reading/.test(wd) && /300 µm/.test(wd), wd);
  return "60 % dot at 20 µs: " + fl.data.length + " samples equal, centre " + want.toFixed(3) + " × the net dose needed; 30 % for 40 µs: " + v1.toFixed(3) + " in 1, 4 or 40 pieces; " +
    "fade, two of 20 µs: " + gapRows.join(", ") + "; four weak ones 20 ms apart: field " + vf.toFixed(3) + ", plan " + planPeak;
});

// Timings against a baseline measured on the machine this suite was written on (2026-12-18, Node 22, the container of the
// build; each the fastest of three runs). A check fails at three times its baseline, so a slowdown of 3× is caught (the
// code review of 1.2 found field() up to 4× slower than 1.1 on steep and vertical jobs, which the old limits of 1 to 3 s let
// pass). Other work on the machine makes single runs slow, but not all of them: a check that is not yet within its limit
// after three runs goes on, up to 60 runs or 3 s, and takes the fastest. Code that has really become slower is slow in
// every run. On a slower machine set PRINTSIM_TIMING_SCALE (for example 2) rather than loosening the baselines.
const TIMING_SCALE = Number(process.env.PRINTSIM_TIMING_SCALE) > 0 ? Number(process.env.PRINTSIM_TIMING_SCALE) : 1;
const BASELINE_MS = {
  plan200k: 125,     // plan() of 200 000 level segments in 2000 polylines
  woodpile: 100,     // field() of a woodpile, 2.15 mm of level rods, 120 × 120 × 60 samples (1.1, the same job: 68 ms)
  posts: 66,         // field() of 36 vertical posts 4 µm tall, 70 × 70 × 50 samples (1.1: 28 ms; 1.2 before its rows were remembered: 74 ms)
  steepHelix: 37,    // field() of a helix of radius 0.5 µm and pitch 3 µm, 4 turns, 40 × 40 × 120 samples (1.1: 11 ms)
  develop: 10,       // develop() of the woodpile
  helixPlan: 5       // plan() of a steep helix of 4000 segments, each ratio differing by rounding (without remembered sizes: 220 ms)
};
const limitOf = (name) => 3 * BASELINE_MS[name] * TIMING_SCALE;
function fastest(name, fn) {
  const began = ms(); let best = Infinity, out;
  for (let i = 0; i < 3 || (best >= limitOf(name) && i < 60 && ms() - began < 3000); i++) { const t0 = ms(); out = fn(); best = Math.min(best, ms() - t0); }
  return [best, out];
}
function inTime(name, t) { assert.ok(t < limitOf(name), name + " took " + t.toFixed(1) + " ms, more than 3 × its baseline of " + BASELINE_MS[name] + " ms" + (TIMING_SCALE !== 1 ? " × " + TIMING_SCALE : "")); return name + " " + t.toFixed(0) + " ms (baseline " + BASELINE_MS[name] + ")"; }
group("timings: plan for 200 000 segments, fields of a woodpile, posts and a steep helix, develop; each within 3 × its baseline", () => {
  const out = [];
  // 200 000 segments in 2000 polylines
  const events = [];
  for (let i = 0; i < 2000; i++) {
    const pts = [];
    for (let j = 0; j <= 100; j++) pts.push([j * 0.1 - 5, (i % 100) * 0.1 - 5, Math.floor(i / 100) * 0.3]);
    events.push({ type: "path", index: i, line: i + 1, points: pts, power: 40, speed: 10000, scan: "galvo", stage: [0, 0], text: false });
  }
  S.plan(events.slice(0, 50), {});                         // warm up
  const [tPlan, big] = fastest("plan200k", () => S.plan(events, {}));
  assert.strictEqual(big.segments.length, 200000);
  out.push(inTime("plan200k", tPlan));
  // a woodpile: 10 layers of 19 rods, 11.3 µm long: 2.15 mm of path, in a 12 × 12 × 6 µm box. Every second
  // pair of layers is shifted by 0.3 µm, so the rods reach from -5.5 to 5.8 µm and the outermost shifted rod
  // (at 5.7 µm) lies on the rods below it. (With rods to 5.5 µm it hung 0.2 µm beyond their ends: in the
  // diffraction focus such a rod does not join them (the dose in the gap stays below the threshold) and washes away;
  // the Gaussian beam of version 1.1 joined it through its long tail.)
  const rods = [];
  for (let l = 0; l < 10; l++) for (let r = 0; r < 19; r++) {
    const c = -5.4 + r * 0.6 + ((l >> 1) % 2 ? 0.3 : 0), z = l * 0.5;
    rods.push(l % 2 ? { a: [c, -5.5, z], b: [c, 5.8, z], power: 50, speed: 10000 } : { a: [-5.5, c, z], b: [5.8, c, z], power: 50, speed: 10000 });
  }
  const job = S.plan(toEvents(rods), {});
  assert.ok(job.length > 2000 && job.length < 2200);
  const box = [[-6, -6, 0], [6, 6, 6]], cells = [120, 120, 60];
  const [tField, f] = fastest("woodpile", () => { const g = S.field(job, { box, cells }); assert.ok(g.addUntil(Infinity).done); return g; });
  out.push(inTime("woodpile", tField));
  // the same in slices of 8 ms, as a page would do it: the same field, no slice much longer than asked
  const whole = Float32Array.from(f.data);
  let slices = 0, longest = Infinity;                    // (the best of up to five rounds: other work on the machine can hold a slice up)
  for (let i = 0; i < 5 && longest >= 100; i++) {
    f.reset(); slices = 0; longest = 0;
    for (;;) { const s0 = ms(), r = f.addUntil(Infinity, 8); longest = Math.max(longest, ms() - s0); slices++; if (r.done) break; }
  }
  assert.ok(longest < 100, "the longest slice took " + longest.toFixed(1) + " ms");
  let sliceDiff = 0; for (let i = 0; i < whole.length; i++) sliceDiff = Math.max(sliceDiff, Math.abs(whole[i] - f.data[i]));
  assert.strictEqual(sliceDiff, 0, "slices give the same field");
  const [tDev, d] = fastest("develop", () => S.develop(f));
  out.push(inTime("develop", tDev));
  assert.ok(d.stats.keptVolume > 50 && d.stats.washedParts === 0, "the woodpile stands");
  // 36 vertical posts and a steep helix: rows of resting exposures (the slow case of the review)
  const posts = [];
  for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) posts.push({ a: [i - 2.5, j - 2.5, 0], b: [i - 2.5, j - 2.5, 4], power: 40, speed: 10000 });
  const pj = S.plan(toEvents(posts), {});
  const [tPosts, fp] = fastest("posts", () => { const g = S.field(pj, { box: [[-3.5, -3.5, 0], [3.5, 3.5, 5]], cells: [70, 70, 50] }); g.addUntil(Infinity); return g; });
  out.push(inTime("posts", tPosts));
  assert.ok(S.develop(fp).stats.washedParts === 0 && fp.sample(0.5, 0.5, 2) >= 1, "the posts stand");
  const hp = [];
  for (let i = 0; i <= 4 * 48; i++) { const a = 2 * Math.PI * i / 48; hp.push([0.5 * Math.cos(a), 0.5 * Math.sin(a), 0.1 + 3 * i / 48]); }
  const hj = S.plan([{ type: "path", index: 0, line: 1, points: hp, power: 50, speed: 10000, scan: "galvo", stage: [0, 0], text: false }], {});
  const [tSteep] = fastest("steepHelix", () => { const g = S.field(hj, { box: [[-1.5, -1.5, 0], [1.5, 1.5, 13]], cells: [40, 40, 120] }); g.addUntil(Infinity); return g; });
  out.push(inTime("steepHelix", tSteep));
  return out.join("; ") + "; " + slices + " slices of 8 ms, the longest " + longest.toFixed(1) + " ms";
});

// code review of 1.2, finding 10: the cells an over-exposed line damages are the ones it hardens by itself, the contour of
// its net dose (segment.width and height), not that of its dose; at 100 µm/s the two differ by 67 nm in height
group("over-exposure: the damaged cells of a slow line follow the net-dose contour of the segment", () => {
  const ev = [{ type: "path", index: 0, line: 1, points: [[-0.6, 0, 1.0], [0.6, 0, 1.0]], power: 89.3, speed: 100, scan: "galvo", stage: [0, 0], text: false }];
  const job = S.plan(ev, { objective: "63x", resist: "ip-dip" }), sg = job.segments[0];
  assert.strictEqual(sg.state, "over");
  const M = S.model({ objective: "63x", resist: "ip-dip" }), dose = M.optics.lineSize(sg.ratio);
  assert.ok(dose.height - sg.height > 0.04, "the dose and net-dose contours no longer differ here: adapt this test");
  const f = S.field(job, { box: [[-0.2, -0.3, 0.3], [0.2, 0.3, 1.7]], cells: [5, 61, 141], substrateZ: null });
  f.addUntil(Infinity, Infinity);
  const [nx, ny, nz] = f.dims; let ys = 0, zs = 0;
  for (let j = 0; j < ny; j++) if (f.over[2 + nx * (j + ny * 70)]) ys++;
  for (let k = 0; k < nz; k++) if (f.over[2 + nx * (30 + ny * k)]) zs++;
  close(zs * f.cell[2], sg.height, 0.021, "height of the damaged region");
  close(ys * f.cell[1], sg.width, 0.021, "width of the damaged region");
  return "damaged " + (ys * f.cell[1]).toFixed(2) + " × " + (zs * f.cell[2]).toFixed(2) + " µm; segment " + sg.width.toFixed(3) + " × " + sg.height.toFixed(3) + " µm (dose contour " + dose.height.toFixed(3) + " tall)";
});

// code review of 1.2, finding 2: with the net dose the size of a line costs about 0.06 ms, and on a curve the ratio of
// every segment differs by rounding, so plan() of curved jobs had become 10 to 100 times slower. Sizes are remembered.
group("timings: the size of a line is remembered (same numbers, a copy each time); plan of a 4000-segment helix is quick", () => {
  const o = S.objectives["63x"], op = S.optics({ na: o.na, n: o.n, wavelength: S.machine.wavelength });
  const M = S.model({ objective: "63x", resist: "ip-dip" }), rho = M.lineRatio(46, 10000, 0), q = M.lineQ(10000, 0);
  const a = op.lineSize(rho, q), b = op.lineSize(rho, q);
  assert.ok(a !== b && a.width === b.width && a.height === b.height, "lineSize does not return equal copies");
  a.width = 99;
  assert.strictEqual(op.lineSize(rho, q).width, b.width, "a caller's change reached the remembered size");
  // the remembered size is the computed one: a fresh optics() (an empty memory) gives the same numbers
  const fresh = S.optics({ na: o.na, n: o.n, wavelength: S.machine.wavelength }).lineSize(rho, q);
  assert.ok(fresh.width === b.width && fresh.height === b.height);
  assert.strictEqual(op.lineSize(rho).width, S.optics({ na: o.na, n: o.n, wavelength: S.machine.wavelength }).lineSize(rho).width, "the dose contour (no q) changed");
  // a steep helix, 4000 segments, every one with a slightly different ratio from rounding
  const pts = [];
  for (let i = 0; i <= 4000; i++) { const a2 = 2 * Math.PI * i / 48; pts.push([0.5 * Math.cos(a2), 0.5 * Math.sin(a2), 0.1 + 3 * i / 48]); }
  const ev = [{ type: "path", index: 0, line: 1, points: pts, power: 50, speed: 10000, scan: "galvo", stage: [0, 0], text: false }];
  S.plan(ev.map((e) => Object.assign({}, e, { points: e.points.slice(0, 50) })), { objective: "63x", resist: "ip-dip" });
  const t0 = ms(), job = S.plan(ev, { objective: "63x", resist: "ip-dip" }), tPlan = ms() - t0;
  assert.strictEqual(job.segments.length, 4000);
  const ws = job.segments.map((g) => g.width);
  assert.ok(Math.max.apply(null, ws) - Math.min.apply(null, ws) < 1e-9, "the segments of one helix got different sizes");
  const want = M.optics.lineSize(job.segments[0].ratio, M.lineQ(10000, Math.atan2(3 / 48, 2 * Math.PI * 0.5 / 48) * 180 / Math.PI));
  assert.ok(Math.abs(ws[0] - want.width) < 1e-6, "the helix's line is " + ws[0] + " µm wide, lineSize gives " + want.width);
  const [tBest] = fastest("helixPlan", () => S.plan(ev, { objective: "63x", resist: "ip-dip" }));
  return "plan of 4000 helix segments " + tPlan.toFixed(0) + " ms (first run); " + inTime("helixPlan", tBest) + "; without the remembered sizes it took about 220 ms";
});

/* ---- one truth about what stays, power 0 as the laser off, and plain words where the samples cannot follow the lines ---- */
const pathOf = (points, power, line, speed) => ({ type: "path", line: line || 1, points, power, speed: speed || 10000, scan: "galvo", stage: [0, 0] });
function developedOf(job, fieldOpts, devOpts) {
  const f = S.field(job, fieldOpts || {});
  f.addUntil(Infinity);
  return { f, dev: S.develop(f, devOpts) };
}
const reportOf = (job, fieldOpts) => S.inspect(job, developedOf(job, fieldOpts).dev);
// a block hatched 0.2 µm by 0.3 µm: n lines of length L in each of `layers` layers, back and forth
function hatched(power, L, n, layers) {
  const ev = [];
  for (let k = 0; k < layers; k++) for (let j = 0; j < n; j++) ev.push(pathOf(j % 2 ? [[L, j * 0.2, k * 0.3], [0, j * 0.2, k * 0.3]] : [[0, j * 0.2, k * 0.3], [L, j * 0.2, k * 0.3]], power, 10 + k));
  return ev;
}

group("power 0 is the laser off: a move, not an exposure; one routine note", () => {
  // a path whose middle piece is written with power 0 at both of its ends
  let job = S.plan([pathOf([[0, 0, 0], [4, 0, 0], [4, 0, 0], [6, 0, 0], [6, 0, 0], [10, 0, 0]], [50, 50, 0, 0, 50, 50], 5)], {});
  assert.strictEqual(job.segments.length, 2, "the dark piece is no segment");
  assert.deepStrictEqual(job.counts, { ok: 2, under: 0, over: 0 }, "and it is not counted as below the threshold");
  close(job.length, 8, 1e-9, "written length"); close(job.writeTime, 8e-4, 1e-12, "laser-on time"); close(job.duration, 1e-3, 1e-12, "the focus still travels the dark piece");
  assert.ok(job.ratios.min > 2, "no dose ratio of 0: " + job.ratios.min);
  assert.deepStrictEqual(job.timeline.map((e) => [e.kind, !!e.off]), [["write", false], ["jump", true], ["write", false]]);
  close(job.timeline[1].t1 - job.timeline[1].t0, 2e-4, 1e-12, "2 µm at 10000 µm/s");
  assert.deepStrictEqual(job.findings.map((x) => [x.level, x.code, x.routine, x.line]), [["note", "laser-off", true, 5]], JSON.stringify(job.findings));
  assert.ok(/the laser is off there, over 2\.00 µm of path/.test(job.findings[0].message) && /a move, not an exposure/.test(job.findings[0].message), job.findings[0].message);
  assert.deepStrictEqual([job.off.n, job.off.points], [1, 0]); close(job.off.length, 2, 1e-9); close(job.off.time, 2e-4, 1e-12); close(job.times.off, 2e-4, 1e-12); close(job.times.write, 8e-4, 1e-12);
  // nothing hardens on the dark piece
  const f = S.field(job, { box: [[0, -0.5, 0], [10, 0.5, 0.5]], cells: [101, 11, 6] });
  f.addUntil(Infinity);
  assert.ok(f.data[20 + 101 * 5] >= 1 && f.data[80 + 101 * 5] >= 1 && f.data[50 + 101 * 5] < 0.05, "the field at x = 2, 8 and 5: " + [f.data[20 + 101 * 5], f.data[80 + 101 * 5], f.data[50 + 101 * 5]]);
  // the report: no warning, no error, the note under its own title and after the notes that are not routine
  let rep = reportOf(job);
  assert.ok(!rep.some((x) => x.level === "warning" || x.level === "error"), JSON.stringify(rep.map((x) => [x.level, x.title])));
  const off = rep.find((x) => x.code === "laser-off");
  assert.ok(off && off.title === "Laser off (power 0)" && off.level === "note" && off.routine === true && rep.indexOf(off) > rep.findIndex((x) => x.code === "job"));
  // a job that is dark all through: nothing is exposed, and nothing is "below the threshold"
  job = S.plan([pathOf([[0, 0, 0], [4, 0, 0]], 0, 3)], {});
  assert.strictEqual(job.segments.length, 0);
  assert.deepStrictEqual(job.findings.map((x) => [x.level, x.code]), [["note", "nothing"], ["note", "laser-off"]]);
  assert.deepStrictEqual(job.timeline.map((e) => [e.kind, e.off]), [["jump", true]]);
  rep = S.inspect(job, null);
  assert.ok(rep[0].code === "verdict" && rep[0].title === "Nothing to print" && rep[0].level === "note" && rep[0].facts.verdict === "nothing", JSON.stringify(rep[0]));
  // a point with power 0: the focus rests there, the time passes like a wait
  job = S.plan([{ type: "dot", line: 2, at: [0, 0, 0], power: 0, exposure: 5, stage: [0, 0] }, { type: "dot", line: 3, at: [1, 0, 0], power: 50, exposure: 0.02, stage: [0, 0] }], {});
  assert.strictEqual(job.dots.length, 1);
  assert.deepStrictEqual([job.timeline[0].kind, job.timeline[0].off, job.off.points], ["wait", true, 1]); close(job.timeline[0].t1, 5e-3, 1e-12);
  assert.ok(job.findings.some((x) => x.code === "laser-off" && /1 point with power 0/.test(x.message)));
  // only an exact 0 is "off": a ramp down to 0 is exposed, in pieces of falling power
  job = S.plan([pathOf([[0, 0, 0], [8, 0, 0]], [50, 0], 3)], {});
  assert.ok(job.segments.length === 8 && !job.findings.some((x) => x.code === "laser-off") && job.off.n === 0);
  return "2 segments, 8 µm written, 2 µm dark";
});

group("exposures in the glass: a note for a thin start that anchors, else a warning with count, depth and cause", () => {
  const run = (zs) => S.plan(toEvents(zs.map((z, i) => ({ a: [-5, 0, z], b: [5, 0, z], power: 50, speed: 10000, line: 2 + i }))), {});
  // a thin start: quiet
  let job = run([-0.5, -0.2, 0.1, 0.4]);
  assert.deepStrictEqual([job.glass.n, job.glass.of, job.glass.kind, job.glass.byDrive], [1, 4, "start", 0]); close(job.glass.depth, 0.5, 1e-9);
  assert.deepStrictEqual(job.findings.map((x) => [x.level, x.code]), [["note", "glass-start"]]);
  assert.deepStrictEqual(job.segments.map((s) => s.glass), [true, false, false, false]);
  let rep = reportOf(job);
  assert.ok(rep.some((x) => x.code === "glass-start" && x.title === "First layers in the glass" && x.level === "note") && rep[0].level === "good", JSON.stringify(rep.map((x) => [x.level, x.title])));
  // a large part: a warning that counts, gives the depth and a likely cause
  job = run([-2, -1, 0, 0.3, 0.6]);
  let g = job.findings[0];
  assert.ok(g.level === "warning" && g.code === "part-in-glass" && g.line === 2 && /^2 of 5 line segments \(source lines 2, 3\), the lowest 2\.00 µm of the job, are written into the glass/.test(g.message) &&
    /Likely cause: the z direction of this job/.test(g.message) && /InvertZAxis/.test(g.message) && /oil immersion or dip-in/.test(g.message) && /positive z/.test(g.hint), JSON.stringify(g));
  assert.strictEqual(job.glass.kind, "part");
  // most of the job
  job = run([-3, -2, -1, 0]);
  g = job.findings[0];
  assert.ok(g.level === "warning" && g.code === "most-in-glass" && /^3 of 4 line segments/.test(g.message) && /lowest 3\.00 µm/.test(g.message), JSON.stringify(g));
  rep = reportOf(job);
  assert.ok(rep[0].code === "verdict" && rep[0].level === "warning" && /75 % lies in the glass/.test(rep[0].text), rep[0].text);
  assert.ok(rep[1].title === "Most of the job is in the glass" && rep[1].level === "warning", rep[1].title);
  assert.ok(!rep.some((x) => x.code === "not-anchored"), "the lowest line that hardens is the one at z = 0: no second warning");
  close(job.lowest, -job.segments[3].height / 2, 1e-12, "job.lowest is the lowest line that is not lost in the glass");
  // all of it
  job = run([-3, -2]);
  g = job.findings[0];
  assert.ok(g.level === "warning" && g.code === "all-in-glass" && /Everything is written below the interface, inside the glass/.test(g.message) && /down to 3\.00 µm below the surface/.test(g.message) && job.lowest === null, JSON.stringify(g));
  // led there by the z-drive: the cause is the sign of the z-drive steps, even when it is a small share
  const zd = [];
  for (let i = 0; i < 5; i++) { zd.push(pathOf([[-5, 0, 0], [5, 0, 0]], 50, 10 + 2 * i)); zd.push({ type: "zdrive", by: -1, line: 11 + 2 * i }); }
  job = S.plan(zd, { applyZDrive: true });
  g = job.findings[0];
  assert.ok(g.code === "most-in-glass" && /^4 of 5 line segments/.test(g.message) && /The z-drive steps of this job lead into the glass/.test(g.message) && /AddZDrivePosition/.test(g.message) && /Turn the sign of the AddZDrivePosition steps/.test(g.hint) && job.glass.byDrive === 4, JSON.stringify(g));
  const thin = [];
  for (let i = 0; i < 8; i++) { thin.push(pathOf([[-5, 0, 0], [5, 0, 0]], 50, 10 + 2 * i)); thin.push({ type: "zdrive", by: i === 0 ? -1 : 0.5, line: 11 + 2 * i }); }
  job = S.plan(thin, { applyZDrive: true });
  assert.deepStrictEqual([job.glass.n, job.glass.of, job.glass.kind, job.findings[0].level], [2, 8, "part", "warning"], "2 of 8, but by z-drive steps: not the quiet note");
  return "start: note; part, most, all, z-drive: warnings";
});

group("calibration: thresholdPercent and damagePercent as options of model and plan; the texts say relative to what", () => {
  const M = S.model({}), C = S.model({ thresholdPercent: 25, damagePercent: 95 });
  assert.deepStrictEqual([M.calibrated, M.thresholdPercent, M.damagePercent, M.calibration], [false, 35, 85, null]);
  assert.deepStrictEqual([C.calibrated, C.thresholdPercent, C.damagePercent], [true, 25, 95]);
  assert.deepStrictEqual(C.calibration, { thresholdPercent: 25, damagePercent: 95, referenceSpeed: 10000, resistThresholdPercent: 35, resistDamagePercent: 85 });
  close(C.window(10000).threshold, 25, 1e-9); close(C.window(10000).damage, 95, 1e-9); close(C.lineRatio(25, 10000), 1, 1e-9);
  // everything else scales as before: the floor moves in proportion with the threshold, so the law of the speed keeps its shape
  rel(C.window(40000).threshold / C.window(10000).threshold, M.window(40000).threshold / M.window(10000).threshold, 1e-9, "the threshold against the speed");
  rel(C.lineSize(25 * 1.2, 10000).width, M.lineSize(35 * 1.2, 10000).width, 1e-9, "the same dose ratio writes the same line");
  // the numbers of the model itself are untouched, and a value that is no positive number is ignored
  assert.deepStrictEqual([S.resists["ip-dip"].thresholdPercent, S.resists["ip-dip"].damagePercent, S.resists["ip-dip"].floorPercent], [35, 85, 18]);
  for (const bad of [0, -3, "x", NaN, null]) assert.strictEqual(S.model({ thresholdPercent: bad }).calibrated, false, "thresholdPercent " + bad);
  // plan: a line at 30 % is below the resist's threshold and above the calibrated one
  assert.strictEqual(S.plan([pathOf([[-5, 0, 0], [5, 0, 0]], 30, 4)], {}).segments[0].state, "under");
  let job = S.plan([pathOf([[-5, 0, 0], [5, 0, 0]], 30, 4), pathOf([[-5, 3, 0], [5, 3, 0]], 20, 5)], { thresholdPercent: 25 });
  assert.ok(job.model.calibrated === true && job.segments[0].state === "ok" && job.segments[1].state === "under");
  close(job.segments[0].ratio, 1.44, 1e-9);
  const under = job.findings.find((x) => x.code === "under");
  assert.ok(/of your calibration \(a single line hardens from 25 % at 10000 µm\/s\)/.test(under.message) && /above 25\.0 %/.test(under.hint), JSON.stringify(under));
  const rep = reportOf(job), cal = rep.find((x) => x.code === "calibration");
  assert.ok(cal && cal.level === "note" && /judged against your calibration, not against the teaching values of the resist/.test(cal.text) && /hardens from 25 % at 10000 µm\/s \(the resist's value: 35 %\)/.test(cal.text) &&
    /floor power moves in proportion/.test(cal.text), cal && cal.text);
  assert.ok(!reportOf(S.plan([pathOf([[-5, 0, 0], [5, 0, 0]], 50, 4)], {})).some((x) => x.code === "calibration"), "no such item without a calibration");
  // the damage limit alone
  job = S.plan([pathOf([[-5, 0, 0], [5, 0, 0]], 90, 4)], { damagePercent: 95 });
  assert.ok(job.model.calibrated && job.segments[0].state === "ok" && job.model.calibration.thresholdPercent === null);
  job = S.plan([pathOf([[-5, 0, 0], [5, 0, 0]], 97, 4)], { damagePercent: 95 });
  assert.ok(job.segments[0].state === "over" && /97\.0 % where the model counts the resist as damaged above about 95\.0 %/.test(job.findings[0].message) && /the one of your calibration/.test(job.findings[0].message), job.findings[0].message);
  return "25 % and 95 % in place of 35 % and 85 %";
});

group("the grid and what it can follow: equal cells sideways, lines judged across, a floor of half of w0", () => {
  // a job longer than the side limit: the cells grow for x and y alike (they were stretched along the length only)
  let job = S.plan([pathOf([[0, 0, 0], [40, 0, 0]], 50, 4), pathOf([[0, 6, 0], [40, 6, 0]], 50, 5)], {});
  for (const o of [{}, { maxCells: 300000 }, { maxCells: 1200000, maxSide: 400 }]) {
    const g = S.field(job, o);
    assert.ok(g.dims[0] === (o.maxSide || 160) && Math.abs(g.cell[0] - g.cell[1]) < 0.02 * g.cell[0], JSON.stringify(o) + ": cells " + g.cell + " of " + g.dims);
    rel(g.cell[2], 1.5 * g.cell[0], 0.25, "z is 1.5 times the cell sideways");
    assert.strictEqual(g.resolved, g.cell[1] * 2 <= job.segments[0].width, JSON.stringify(o) + ": resolved");
  }
  // a short job: fine cells, equal sideways
  job = S.plan([pathOf([[0, 0, 0], [4, 0, 0]], 50, 4)], {});
  let f = S.field(job, {});
  assert.ok(f.resolved === true && f.cell[0] < 0.04 && Math.abs(f.cell[0] - f.cell[1]) < 0.02 * f.cell[0], "cells " + f.cell);
  close(f.finest, job.segments[0].width, 1e-12); close(f.finestLine, job.segments[0].width, 1e-12);
  // across, not along: samples far apart ALONG a line follow it, samples far apart ACROSS it do not
  job = S.plan([pathOf([[0, 0, 0], [10, 0, 0]], 50, 4)], {});
  f = S.field(job, { cells: [21, 41, 31] });
  assert.ok(f.cell[0] > 0.5 && f.resolved === true, "0.56 µm along the line, 30 nm across: followed");
  close(f.across, f.cell[1], 1e-12);
  f = S.field(job, { cells: [201, 5, 31] });
  assert.ok(f.cell[0] < 0.06 && f.resolved === false, "56 nm along the line, 0.3 µm across: not followed");
  close(f.across, f.cell[1], 1e-12); close(f.hardest, job.segments[0].width, 1e-12);
  // a line along y, and a slanted one
  const up = S.plan([pathOf([[0, 0, 0], [0, 10, 0]], 50, 4)], {});
  assert.strictEqual(S.field(up, { cells: [41, 21, 31] }).resolved, true);
  assert.strictEqual(S.field(up, { cells: [5, 201, 31] }).resolved, false);
  // the floor: a line just above the threshold is as thin as one likes; it is taken to be half of w0 wide
  const w0 = S.model({}).optics.gauss.w0;
  job = S.plan([pathOf([[0, 0, 0], [4, 0, 0]], powerFor(1.02), 4)], {});
  assert.ok(job.segments[0].width > 0 && job.segments[0].width < 0.5 * w0, "the line is " + job.segments[0].width + " µm wide");
  f = S.field(job, { cells: [81, 25, 21] });
  close(f.finest, 0.5 * w0, 1e-12); close(f.hardest, 0.5 * w0, 1e-12); close(f.finestLine, job.segments[0].width, 1e-12);
  assert.strictEqual(f.resolved, 2 * f.cell[1] <= 0.5 * w0);
  assert.strictEqual(S.field(job, { cells: [81, 13, 21] }).resolved, false, "cells of 99 nm across do not follow 119 nm");
  // lines below the threshold: alone they leave nothing to follow; a dense job of them is compared with half of w0,
  // so a fill in which no line hardens alone is no longer "resolved" whatever the cells
  job = S.plan([pathOf([[0, 0, 0], [10, 0, 0]], 20, 4)], {});
  f = S.field(job, { cells: [41, 9, 9] });
  assert.ok(f.resolved === true && f.finestLine === null, "a single weak line");
  job = S.plan(hatched(33, 12, 30, 4), {});
  assert.ok(job.counts.under === 120 && job.meanNet > 0.1, "a dense job of weak lines: meanNet " + job.meanNet);
  assert.strictEqual(S.field(job, { maxCells: 20000 }).resolved, false);
  // points count too
  job = S.plan([{ type: "dot", line: 2, at: [0, 0, 0], power: 50, exposure: 0.1, stage: [0, 0] }], {});
  f = S.field(job, { cells: [9, 9, 9] });
  assert.ok(f.resolved === false && Math.abs(f.finest - job.dots[0].width) < 1e-12);
  return "40 µm at 160 a side: cells " + S.field(S.plan([pathOf([[0, 0, 0], [40, 0, 0]], 50, 4)], {}), {}).cell.map((x) => x.toFixed(3)).join(" × ");
});

group("develop: a line that reaches the glass by its own size stays, whatever the samples at the glass say", () => {
  // the lower end of the line lies 8 nm in the glass; the samples next to the glass did not show it
  let job = S.plan([pathOf([[0, 0, 0.27], [10, 0, 0.27]], 50, 4)], {});
  assert.ok(job.lowest < 0 && job.lowest > -0.02, "lowest " + job.lowest);
  let a = developedOf(job), b = developedOf(job, {}, { analytic: false });
  assert.ok(a.dev.seeded > 0 && a.dev.stats.keptVolume > 0.5 && a.dev.stats.washedParts === 0, JSON.stringify(a.dev.stats));
  assert.ok(b.dev.seeded === 0 && b.dev.stats.keptVolume === 0 && b.dev.stats.washedParts === 1, "from the samples alone it was washed away: " + JSON.stringify(b.dev.stats));
  rel(a.dev.stats.keptVolume, b.dev.stats.washedVolume, 1e-9, "the same polymer, only its fate differs");
  assert.ok(S.inspect(job, a.dev)[0].title === "The print stands" && !job.findings.some((x) => x.code === "not-anchored"));
  // 12 nm above the glass: it does not touch, by its size and in the volume alike; finding and development agree
  job = S.plan([pathOf([[0, 0, 0.29], [10, 0, 0.29]], 50, 4)], {});
  a = developedOf(job);
  assert.ok(job.lowest > 0.005 && a.dev.seeded === 0 && a.dev.stats.keptVolume === 0 && job.findings.some((x) => x.code === "not-anchored"), job.lowest + " " + JSON.stringify(a.dev.stats));
  let rep = S.inspect(job, a.dev);
  assert.ok(rep[0].title === "Nothing stays" && rep[0].level === "error" && rep.some((x) => x.title === "Not anchored" && /ends 12 nm above the glass/.test(x.text)), JSON.stringify(rep.slice(0, 3).map((x) => [x.title, x.text])));
  // a line on the glass keeps its volume with or without the seeds (they only decide the contact)
  job = S.plan([pathOf([[0, 0, 0], [10, 0, 0]], 50, 4)], {});
  rel(developedOf(job).dev.stats.keptVolume, developedOf(job, {}, { analytic: false }).dev.stats.keptVolume, 1e-12);
  // a field that cannot follow the line: no verdict from its samples; the contact is decided from the size of the line
  job = S.plan([pathOf([[0, 0, 0.1], [30, 0, 0.1]], 50, 4)], {});
  a = developedOf(job, { cells: [40, 4, 4] });
  assert.ok(a.f.resolved === false && a.dev.stats.keptVolume === 0, "no sample lies on the line: " + JSON.stringify(a.dev.stats));
  rep = S.inspect(job, a.dev);
  assert.ok(rep[0].code === "verdict" && rep[0].level === "good" && rep[0].title === "The print stands" && /reaches the glass by its own size, so it stays/.test(rep[0].text) && /cannot follow lines 198 nm wide/.test(rep[0].text), rep[0].text);
  assert.deepStrictEqual([rep[0].facts.verdict, rep[0].facts.resolved, rep[0].facts.estimate, rep[0].facts.keptVolume, rep[0].facts.washedParts], ["stands", false, true, null, null]);
  rel(rep[0].facts.lineVolume, Math.PI / 4 * job.segments[0].width * job.segments[0].height * 30, 0.35, "the estimate: cross-section × length");
  const d = rep.find((x) => x.code === "development");
  assert.ok(d.level === "note" && d.estimate === true && /No volume is read from the samples/.test(d.text) && /about 1\.\d µm³ harden/.test(d.text), d.text);
  assert.ok(!rep.some((x) => x.code === "loose" || x.title === "Loose parts") && rep.some((x) => x.code === "coarse" && /would have to lie at most 99 nm apart/.test(x.text)));
  // the same floating: by its size it does not touch, and the report says so without counting parts
  job = S.plan([pathOf([[0, 0, 2], [30, 0, 2]], 50, 4)], {});
  rep = S.inspect(job, developedOf(job, { cells: [40, 4, 4] }).dev);
  assert.ok(rep[0].facts.resolved === false && rep[0].facts.verdict === "nothing" && rep[0].level === "error" && rep[0].title === "Nothing stays" &&
    /The line that hardens does not reach the glass: the lowest ends 1\.72 µm above it, more than the line is tall \(557 nm\)/.test(rep[0].text) && !rep.some((x) => x.code === "loose"), JSON.stringify(rep[0]));
  // a gap smaller than a line is tall: the samples of the whole job cannot tell, so a fine box of the dose field under
  // the line decides (it does not reach the glass), and the verdict says where that box was taken
  job = S.plan([pathOf([[0, 0, 0.5], [30, 0, 0.5]], 50, 4)], {});
  rep = S.inspect(job, developedOf(job, { cells: [40, 4, 4] }).dev);
  assert.ok(rep[0].title === "Nothing stays" && rep[0].level === "error" && rep[0].facts.verdict === "nothing" && rep[0].facts.resolved === false && rep[0].line === 4 &&
    /does not reach the glass by its own size\. 100 % of the written path hardens without a hold and washes away \(the first at source line 4\)/.test(rep[0].text) &&
    /Estimated from the size of each line and from a fine box of the dose field, at \(15\.0, 0\.0, 0\.4\) µm/.test(rep[0].text), JSON.stringify(rep[0]));
  assert.deepStrictEqual([rep[0].facts.basis, rep[0].facts.boxes.length, rep[0].facts.boxes[0].what, rep[0].facts.boxes[0].joins], ["boxes", 1, "anchor", false]);
  return "a line ending 8 nm in the glass stays; one ending 12 nm above it does not";
});

group("the report: the verdict first, with the share that stays; Development warns when more washes than stays", () => {
  const order = (rep) => rep.map((x) => x.level + ":" + x.code);
  // stands
  let job = S.plan([pathOf([[0, 0, 0], [1, 0, 0]], 40, 4)], {});
  let rep = reportOf(job);
  assert.ok(rep[0].code === "verdict" && rep[0].level === "good" && rep[0].title === "The print stands" && /Everything that hardened is connected to the substrate and stays/.test(rep[0].text), JSON.stringify(rep[0]));
  assert.deepStrictEqual([rep[0].facts.verdict, rep[0].facts.resolved, rep[0].facts.keptShare, rep[0].facts.estimate, rep[0].facts.partsCounted], ["stands", true, 1, false, true]);
  assert.strictEqual(rep.filter((x) => x.code === "verdict").length, 1);
  // short times in µs, the volume of one short line is not "0.00"
  const jobItem = rep.find((x) => x.code === "job"), d = rep.find((x) => x.code === "development");
  assert.ok(/The laser is on for 100 µs; the whole job takes 100 µs\./.test(jobItem.text), jobItem.text);
  assert.ok(d.level === "good" && /^0\.0\d+ µm³ of polymer stay/.test(d.text) && !/^0\.00 /.test(d.text), d.text);
  // stands in part: a post on the glass and two lines that float; more washes away than stays
  job = S.plan([pathOf([[0, 0, 0], [2, 0, 0]], 50, 4), pathOf([[0, 3, 2], [8, 3, 2]], 50, 7), pathOf([[0, 4, 2], [8, 4, 2]], 50, 8)], {});
  rep = reportOf(job);
  assert.ok(rep[0].code === "verdict" && rep[0].level === "warning" && rep[0].title === "The print stands in part" && rep[0].line === 7 &&
    /^Only 7 % of the polymer that hardened stays on the substrate; the rest washes away as 2 loose parts\./.test(rep[0].text), JSON.stringify(rep[0]));
  close(rep[0].facts.keptShare, rep[0].facts.keptVolume / (rep[0].facts.keptVolume + rep[0].facts.washedVolume), 1e-12);
  assert.deepStrictEqual([rep[0].facts.verdict, rep[0].facts.washedParts], ["part", 2]);
  const dw = rep.find((x) => x.code === "development");
  assert.ok(dw.level === "warning" && /^Only 0\.10 µm³ of polymer stay on the substrate: more washes away \(1\.37 µm³\) than stays\./.test(dw.text), dw.text);
  assert.ok(rep.some((x) => x.code === "loose" && x.level === "warning" && /^2 parts/.test(x.text) && /source lines 7, 8/.test(x.text)));
  // the order: the verdict, then errors, warnings, the job, good news, notes, and the pointer to the page last
  const rank = { error: 0, warning: 1 };
  const lv = rep.slice(1).map((x) => (x.level in rank ? rank[x.level] : 2));
  assert.deepStrictEqual(lv, lv.slice().sort(), order(rep).join(" "));
  assert.strictEqual(rep[rep.length - 1].code, "about");
  // when less washes away than stays, Development is good news
  job = S.plan([pathOf([[0, 0, 0], [8, 0, 0]], 50, 4), pathOf([[0, 1, 0], [8, 1, 0]], 50, 5), pathOf([[0, 3, 2], [2, 3, 2]], 50, 7)], {});
  rep = reportOf(job);
  assert.ok(rep[0].title === "The print stands in part" && /^8\d % of the polymer that hardened stays/.test(rep[0].text) && rep.find((x) => x.code === "development").level === "good", rep[0].text);
  // nothing stays
  job = S.plan([pathOf([[0, 3, 2], [8, 3, 2]], 50, 7)], {});
  rep = reportOf(job);
  assert.ok(rep[0].level === "error" && rep[0].title === "Nothing stays" && rep[0].facts.verdict === "nothing" && rep[0].facts.keptShare === 0, JSON.stringify(rep[0]));
  // before the development the verdict says that it is still open
  rep = S.inspect(job, null);
  assert.ok(rep[0].code === "verdict" && rep[0].title === "Not developed yet" && rep[0].facts.verdict === "none");
  // "About this simulation": one sentence that points to the section of the page; a second one only for a memory rule that is not the default
  const about = rep[rep.length - 1];
  assert.ok(about.title === "About this simulation" && about.href === "#about" && /^This is a teaching simulation, not Nanoscribe's software/.test(about.text) && /section “What this is, and what it leaves out” of the Print lab page\.$/.test(about.text), about.text);
  const aboutKeep = S.inspect(S.plan([pathOf([[0, 3, 0], [8, 3, 0]], 50, 7)], { memory: "keep" }), null).pop();
  assert.ok(aboutKeep.text.length > about.text.length && /never forgotten/.test(aboutKeep.text) && aboutKeep.text.length < 2 * about.text.length, aboutKeep.text);
  // a dose above what the reference speed allows is the model's window, not good news
  job = S.plan([pathOf([[0, 0, 0], [5, 0, 0]], 60, 4, 100)], {});
  rep = reportOf(job);
  const dose = rep.find((x) => x.code === "dose");
  assert.ok(dose.level === "note" && /inside the model's window: 10\.8 × the threshold dose/.test(dose.text) && /does not depend on the time \(a teaching rule\)/.test(dose.text) && /A real resist burns earlier at such a dose/.test(dose.text), dose.text);
  assert.strictEqual(reportOf(S.plan([pathOf([[0, 0, 0], [5, 0, 0]], 60, 4)], {})).find((x) => x.code === "dose").level, "good");
  // passes on the same place add up beyond what one pass at the damage limit leaves; the damage rule does not see it
  const many = [];
  for (let i = 0; i < 6; i++) many.push(pathOf([[0, 0, 0], [5, 0, 0]], 80, 4 + i));
  job = S.plan(many, {});
  rep = reportOf(job);
  const again = rep.find((x) => x.code === "repeat");
  assert.ok(again && again.level === "note" && again.title === "Passes on the same place" && /where a single exposure of this job leaves 6\.74 ×/.test(again.text) && /looks at single passes only/.test(again.text) &&
    /A real resist may burn there/.test(again.text) && !rep.some((x) => x.code === "damaged"), again && again.text);
  assert.ok(!reportOf(S.plan(many.slice(0, 1), {})).some((x) => x.code === "repeat"), "one pass: no such note");
  // ... nor for one slow line that climbs, which stays longer on a place than a level one; written twice it is a repeat
  const upright = pathOf([[0, 0, 0], [0, 0, 10]], 60, 4, 5000), slant = pathOf([[0, 0, 0], [8, 0, 8]], 70, 4, 2000);
  assert.ok([upright, slant].every((e) => !reportOf(S.plan([e], {})).some((x) => x.code === "repeat")), "one climbing line: no such note");
  const twice = reportOf(S.plan([upright, Object.assign({}, upright, { line: 5 })], {})).find((x) => x.code === "repeat"), says = twice && /reaches ([\d.]+) × the threshold in the simulated volume, where a single exposure of this job leaves ([\d.]+) ×/.exec(twice.text);
  assert.ok(says && says[1] / says[2] > 1.6 && says[1] / says[2] <= 2.001, twice && twice.text);
  // the job item names what the time is spent on; the sizes in "Dose" are those of the job's segments
  job = S.plan([{ type: "interface", line: 1 }, pathOf([[0, 0, 0], [4, 0, 0]], 40, 3), { type: "wait", seconds: 2, line: 5 }, pathOf([[0, 1, 0], [4, 1, 0]], 40, 6)], {});
  rep = reportOf(job);
  assert.ok(/The laser is on for 800 µs; the whole job takes 5\.0 s, with 3\.0 s for the interface finder and 2\.0 s for waiting\./.test(rep.find((x) => x.code === "job").text), rep.find((x) => x.code === "job").text);
  close(job.times.interface, 3, 1e-12); close(job.times.wait, 2, 1e-12); close(job.times.write, 8e-4, 1e-9);
  close(job.times.write + job.times.jump + job.times.off + job.times.stage + job.times.zdrive + job.times.interface + job.times.wait, job.duration, 1e-9, "the parts of job.times add up to the duration");
  const sizeText = /hardens about (\d+) nm wide and (\d+) nm tall/.exec(rep.find((x) => x.code === "dose").text);
  assert.deepStrictEqual([Number(sizeText[1]), Number(sizeText[2])], [Math.round(job.segments[0].width * 1000), Math.round(job.segments[0].height * 1000)], "the report and the segments give one size");
  // a volume below 0.01 µm³ keeps two digits that say something (it was "0.00 µm³")
  job = S.plan([{ type: "dot", line: 2, at: [0, 0, 0], power: 20, exposure: 250, stage: [0, 0] }], {});
  rep = reportOf(job);
  assert.ok(/^0\.00[1-9]\d µm³ of polymer stay on the substrate\.$/.test(rep.find((x) => x.code === "development").text), rep.find((x) => x.code === "development").text);
  return order(reportOf(S.plan([pathOf([[0, 0, 0], [2, 0, 0]], 50, 4), pathOf([[0, 3, 2], [8, 3, 2]], 50, 7)], {}))).join(" ");
});

group("fills: a fill that does not close is named, with the power from which it closes; its crumbs are not counted", () => {
  // a small block written well: a solid, nothing to say
  let job = S.plan(hatched(50, 6, 30, 6), {});
  let rep = reportOf(job, { maxCells: 300000 });
  assert.ok(rep[0].title === "The print stands" && rep[0].facts.resolved === true && !rep.some((x) => x.code === "fill" || x.code === "loose" || x.code === "coarse"), JSON.stringify(rep.map((x) => x.title)));
  // the same block 40 µm long, written a little above the threshold: its lines stay threads, and the samples of the
  // volume (0.26 µm apart) cannot follow them. No count of loose parts, no volume from the samples. In the fine box the
  // layers just touch, so every line holds on the glass: the print stands, and the verdict says that it is no solid
  job = S.plan(hatched(36, 40, 30, 6), {});
  const got = developedOf(job, { maxCells: 300000 });
  rep = S.inspect(job, got.dev);
  assert.strictEqual(got.f.resolved, false);
  assert.ok(rep[0].level === "warning" && rep[0].title === "The print stands, but the fill did not close" && /The hatched fill holds together in a fine box in its middle and starts on the glass, so its lines stay too\. It is not a solid: only (39|4\d) % of the volume of the fill hardens, and between its lines the resist stays liquid \(see below\)\./.test(rep[0].text), rep[0].text);
  assert.ok(Array.from(rep[0].facts.fates).every((x) => x === 1), "every line of it is told to stay");
  const fill = rep.find((x) => x.code === "fill");
  assert.ok(fill.level === "warning" && fill.title === "The fill did not close" && /only (39|4\d) % of the volume hardens/.test(fill.text) &&
    /In this model a fill hatched 200 nm by 300 nm \(lines 200 nm apart, layers 300 nm apart\) closes from about 4[01] % at 10000 µm\/s/.test(fill.text) && /here it is written at 36 %/.test(fill.text) &&
    /not the threshold of a single line \(35 % at this speed\) that asks for so much, but two other rules of the model/.test(fill.text) && /if all light simply added up, this fill would close from about 2[45] %/.test(fill.text) &&
    /a memory time of 300 ms, while the line above it is written 189 ms later \(if nothing were forgotten, it would close from about 3[89] %\)/.test(fill.text) &&
    /teaching values of the model/.test(fill.text) && /on a machine a hatched solid can fill at a lower power/.test(fill.text), fill.text);
  assert.ok(!rep.some((x) => x.code === "loose" || /loose part/.test(x.text) && x.code !== "coarse"), "no loose parts are counted: " + JSON.stringify(rep.filter((x) => /loose part/.test(x.text)).map((x) => x.title)));
  const d = rep.find((x) => x.code === "development");
  assert.ok(d.level === "note" && d.estimate === true && /No volume is read from the samples/.test(d.text) && /beats with the hatch of the fill/.test(d.text) && /about 1[678]0 µm³ harden/.test(d.text), d.text);
  assert.deepStrictEqual([rep[0].facts.estimate, rep[0].facts.keptVolume, rep[0].facts.washedParts, rep[0].facts.verdict], [true, null, null, "stands"]);
  // the power named does close the fill
  const at = Number(/closes from about (\d+) %/.exec(fill.text)[1]);
  rep = reportOf(S.plan(hatched(at + 1, 40, 30, 6), {}), { maxCells: 300000 });
  assert.ok(!rep.some((x) => x.code === "fill" && x.level === "warning"), "at " + (at + 1) + " % the fill still did not close");
  // the samples of the volume, taken as they are, would beat with the hatch: that is what is no longer printed
  assert.ok(got.dev.stats.keptVolume > 1.1 * rep[0].facts.lineVolume || got.dev.stats.keptVolume > 150, "the point samples give " + got.dev.stats.keptVolume + " µm³");
  // lines 0.5 µm apart are a grating, not a fill, and a woodpile is not one either: the developed volume speaks
  const grating = [];
  for (let j = 0; j < 12; j++) grating.push(pathOf([[0, j * 0.5, 0], [6, j * 0.5, 0]], 50, 20));
  rep = reportOf(S.plan(grating, {}));
  assert.ok(rep[0].title === "The print stands" && rep[0].facts.resolved === true && !rep.some((x) => x.code === "fill"));
  // a dose test: blocks at several powers, each with its own fill. One fill is named, with its power and source line
  const test = [];
  [33, 36, 50].forEach((pw, b) => hatched(pw, 6, 20, 4).forEach((e) => { e.points = e.points.map((p) => [p[0], p[1] + 7 * b, p[2]]); e.line = 30 + b; test.push(e); }));
  job = S.plan(test, {});
  rep = reportOf(job, { maxCells: 1200000, maxSide: 400 });
  const one = rep.find((x) => x.code === "fill");
  // (the one that hardens least without closing: here the block at 33 %, whose layers do not hold each other)
  assert.ok(one && one.title === "A fill did not close" && one.level === "warning" && one.line === 30 && /^The hatch lines of the fill written at 33 % \(source line 30\) did not merge into a solid/.test(one.text) &&
    /closes from about (39|40) %/.test(one.text) && /not counted as loose parts/.test(one.text), JSON.stringify(one));      // (6 µm lines, 20 a layer: a sum by hand over the unit cell gives 39.4 %)
  assert.ok(rep[0].title === "The print stands in part" && /the rest washes away, because one of the fills did not close\./.test(rep[0].text) && rep[0].facts.partsCounted === false && rep[0].facts.resolved === true, JSON.stringify(rep[0]));
  assert.ok(!rep.some((x) => x.code === "loose" && /^\d+ parts/.test(x.text) && Number(/^(\d+)/.exec(x.text)[1]) > 20), "no crumbs counted as loose parts: " + JSON.stringify(rep.filter((x) => x.code === "loose").map((x) => x.text)));
  return "closes from about " + at + " %";
});

/* ---- the second repair of the print lab: one rule for "hardens", the glass, files, counts, fills, verdicts from fine boxes ---- */

group("one rule for \"hardens\": a line at exactly the threshold has no width, so it does not harden, and every text says the same", () => {
  let job = S.plan([pathOf([[0, 0, 0], [10, 0, 0]], TH_PERCENT, 6, TH_SPEED)], {});
  const s = job.segments[0];
  close(s.ratio, 1, 1e-9, "the ratio at the threshold power");
  assert.deepStrictEqual([s.state, s.width, s.height, job.counts.under, job.counts.ok], ["under", 0, 0, 1, 0]);
  assert.deepStrictEqual(job.findings.map((x) => x.code), ["under"], "no \"fragile\", no \"not anchored\" for a line that does not harden");
  const u = job.findings[0];
  assert.ok(u.level === "error" && u.atThreshold === true && /^The line segment is at the threshold, not above it \(source line 6\): it gets 1\.00 × the threshold dose\. At the threshold a line has no width yet, so nothing hardens/.test(u.message), u.message);
  const rep = reportOf(job);
  assert.ok(rep[0].title === "Nothing hardens" && /at the threshold, not above it/.test(rep[0].text) && !rep.some((x) => x.code === "dose" || x.code === "fragile" || x.code === "not-anchored"), JSON.stringify(rep.map((x) => [x.code, x.title])));
  assert.strictEqual(rep.find((x) => x.code === "under").title, "At the threshold", "the item is not called \"Below the threshold\" for a line at 1.00 x");
  assert.strictEqual(reportOf(S.plan([pathOf([[0, 0, 0], [10, 0, 0]], TH_PERCENT * 0.9, 6, TH_SPEED)], {})).find((x) => x.code === "under").title, "Below the threshold");
  // a hundredth above it: a line with a width, in every count
  job = S.plan([pathOf([[0, 0, 0], [10, 0, 0]], TH_PERCENT * 1.01, 6, TH_SPEED)], {});
  assert.ok(job.segments[0].state === "ok" && job.segments[0].width > 0 && job.counts.ok === 1 && !job.findings.some((x) => x.code === "under"));
  // a point exposure at the threshold power of its time: the same rule
  const ms = 0.1, pc = S.model({}).thresholdMw(ms / 1000) / S.model({}).referencePowerMw * 100;
  job = S.plan([{ type: "dot", line: 3, at: [0, 0, 0], power: pc, exposure: ms, stage: [0, 0] }], {});
  assert.ok(job.dots[0].state === "under" && job.dots[0].width === 0 && /^The point exposure is at the threshold/.test(job.findings[0].message) && /At the threshold a point has no width yet/.test(job.findings[0].message), JSON.stringify(job.findings[0]));
  return "35 % at the reference speed: under, width 0";
});

group("a line that leads into the glass is cut where it is lost: the part below counts as written into the glass, by path length", () => {
  // an upright line from 3 µm above the surface to 5 µm below it
  const job = S.plan([pathOf([[0, 0, 3], [0, 0, -5]], 50, 6)], {});
  const h = job.segments[0].height, cut = -h / 2;
  let below = 0, above = 0;
  for (const s of job.segments) {
    const hi = Math.max(s.a[2], s.b[2]), lo = Math.min(s.a[2], s.b[2]), len = hi - lo;
    if (s.glass) { below += len; assert.ok(hi + s.height / 2 < 0, "a piece in the glass lies below the surface with its whole height (the picture uses the same test): " + hi); }
    else { above += len; assert.ok(lo >= cut - 2e-6, "a piece that is not in the glass ends at the cut: " + lo); }
  }
  close(below, 5 - h / 2, 1e-4, "the path in the glass"); close(above, 3 + h / 2, 1e-4, "the path above it");
  close(job.length, 8, 1e-9, "cutting changes no length");
  const g = job.glass, f = job.findings.find((x) => x.code === "most-in-glass");
  close(g.length, below, 1e-9); close(g.lengthShare, below / 8, 1e-9); close(g.depth, 5, 1e-9);
  assert.ok(g.kind === "most" && g.cause === "direction" && f && f.level === "warning" && /of the written path, 4\.\d\d µm of 8\.00 µm \(source line 6\), the lowest 5\.00 µm of the job, are written into the glass/.test(f.message), JSON.stringify([g, f]));
  const rep = reportOf(job, { maxCells: 300000 });
  assert.ok(rep[0].title === "The print stands in part" && rep[0].level === "warning" && /Of the written path, \d\d % lies in the glass/.test(rep[0].text), rep[0].title + ": " + rep[0].text);
  // a line that stays above the cut is one piece as before
  assert.strictEqual(S.plan([pathOf([[0, 0, 0], [10, 0, 0]], 50, 6)], {}).segments.length, 1);
  return below.toFixed(2) + " µm of 8 µm in the glass";
});

group("lines centred in the glass: all of them below the reach of their own height is \"nothing hardens\"; with their tops in the resist the report says that only the tops harden", () => {
  const rows = (z, power, extra) => [0, 1, 2, 3, 4].map((j) => Object.assign(pathOf([[0, j, z], [10, j, z]], power, 3 + 3 * j), extra || {}));
  // (1) the tops reach the resist
  let job = S.plan(rows(-0.2, 60), {});
  const s = job.segments[0];
  assert.ok(s.height / 2 > 0.2 && s.glass === false && s.sunk === true, "a line 0.2 µm below the surface, " + s.height + " µm tall");
  close(s.above, s.height / 2 - 0.2, 1e-12);
  assert.deepStrictEqual([job.glass.n, job.glass.kind, job.glass.sunk.n, job.glass.sunk.all, job.glass.cause], [0, "sunk", 5, true, "direction"]);
  let f = job.findings.find((x) => x.code === "sunk");
  assert.ok(f && f.level === "note" && /^Every line segment that hardens is centred below the surface of the glass \(source lines 3, 6, 9 and more\), up to 200 nm deep: only the top of each reaches into the resist, at most \d+ nm/.test(f.message), JSON.stringify(f));
  let rep = reportOf(job);
  assert.ok(rep[0].title === "The print stands" && /What hardened is only the top of each line, at most \d+ nm high: every line is centred below the surface of the glass/.test(rep[0].text), rep[0].text);
  assert.ok(rep.find((x) => x.code === "sunk").title === "Lines centred in the glass" && /These sizes are those of a line in free resist/.test(rep.find((x) => x.code === "dose").text));
  // the same written with the axes of the job turned (the events of GWL.run say so): a warning, and the advice is InvertZAxis, never "use positive z"
  job = S.plan(rows(-0.2, 60, { turned: true, invertZAxis: 0 }), {});
  f = job.findings.find((x) => x.code === "sunk");
  assert.ok(job.glass.cause === "turned" && job.glass.turned === true && f.level === "warning" && /Positive z leads into the glass in this job: x and z of this job are turned/.test(f.message) &&
    /write InvertZAxis 1 at the top of the script/.test(f.hint) && !/Use positive z/.test(f.hint), JSON.stringify(f));
  rep = reportOf(job);
  // led there by the turned axes, the tops of the lines are not the print that was written: the verdict is "in part"
  // (and facts.verdict "part", facts.sunk true), so that no place of the page says "stays" for these lines
  assert.ok(rep[0].level === "warning" && rep[0].title === "The print stands in part" && !/But see/.test(rep[0].text) &&
    /^Only the tops of the lines are written in resist: every line is centred below the surface of the glass, up to 200 nm deep, and at most the top \d+ nm of each hardens\. That part is connected to the substrate and stays\.$/.test(rep[0].text), rep[0].level + " " + rep[0].text);
  assert.deepStrictEqual([rep[0].facts.verdict, rep[0].facts.sunk, rep[0].facts.basis], ["part", true, "field"]);
  assert.deepStrictEqual([reportOf(S.plan(rows(-0.2, 60), {}))[0].facts.verdict, reportOf(S.plan(rows(-0.2, 60), {}))[0].facts.sunk], ["stands", undefined], "asked for by the script itself (negative z on an axis that fits): the print stands, with the note");
  // among lines that stand above the surface a sunk first layer is the usual anchor: no finding
  job = S.plan(rows(-0.2, 60).concat(rows(0.3, 60)), {});
  assert.ok(job.glass.kind === "none" && job.glass.sunk.all === false && job.findings.length === 0, JSON.stringify(job.findings));
  // (2) lower power: the lines are shorter than 0.4 µm, so nothing of them reaches the resist
  job = S.plan(rows(-0.2, 40, { turned: true, invertZAxis: 0 }), {});
  assert.ok(job.segments.every((x) => x.glass === true && x.height < 0.4) && job.glass.kind === "all" && job.glass.cause === "turned");
  rep = reportOf(job);
  assert.ok(rep[0].title === "Nothing hardens" && rep[0].level === "error" && /^The whole job lies inside the glass, where there is no resist\.$/.test(rep[0].text) && rep[0].facts.keptVolume === 0, JSON.stringify(rep[0]));
  const dose = rep.find((x) => x.code === "dose"), all = rep.find((x) => x.code === "all-in-glass");
  assert.ok(dose.level === "note" && /^In resist every line segment would be inside the writing window/.test(dose.text) && !/hardens about/.test(dose.text), dose.text);
  assert.ok(/write InvertZAxis 1 at the top of the script \(the header of the lessons does that\)/.test(all.text) && !/Use positive z|Likely cause/.test(all.text), all.text);
  assert.ok(!rep.some((x) => x.level === "good"), "nothing is good in a job that lies in the glass: " + JSON.stringify(rep.map((x) => [x.level, x.code])));
  return "tops in the resist: stands, with a note (in part when the turned axes led there); out of reach: nothing hardens";
});

group("the cause of exposures in the glass is told as far as the job tells it: ZOffset, the turned axes, the z-drive, or a guess about the z direction", () => {
  // a layer job written for the turned axes: ZOffset 3 starts it 3 µm in the glass, the layers follow 0.25 µm apart
  const layers = (zo, n) => { const ev = []; for (let k = 0; k < n; k++) for (let j = 0; j < 3; j++) ev.push(Object.assign(pathOf([[0, j * 0.2, -zo + 0.25 * k], [6, j * 0.2, -zo + 0.25 * k]], 60, 19), { turned: true, invertZAxis: 0, zOffset: zo })); return ev; };
  let job = S.plan(layers(3, 20), {});
  let g = job.glass, f = job.findings.find((x) => /in-glass$/.test(x.code));
  assert.deepStrictEqual([g.kind, g.cause, g.setting, g.settingDepth, g.bySetting === g.n, g.turned], ["most", "setting", "ZOffset 3", 3, true, true]);
  assert.ok(f.level === "warning" && /ZOffset 3 puts the start of this job 3\.00 µm below the surface of the glass \(x and z of this job are turned, see the note on InvertZAxis in the check of the script\)/.test(f.message) &&
    !/Likely cause|does not fit the objective/.test(f.message) && /^That is what the script asks for\. To keep more of the part, bring ZOffset closer to 0/.test(f.hint) && !/positive z/.test(f.hint), JSON.stringify(f));
  // ... and what is left of the job: its layers run from 3 µm below the surface to 1.75 µm above it
  assert.ok(/: of the 4\.75 µm between its lowest and its highest line, 1\.75 µm lie above the surface\. A job that starts a little below the surface is anchored/.test(f.message), f.message);
  // a thin start of the same kind: the quiet note, with the setting named
  job = S.plan(layers(0.5, 20), {});
  f = job.findings.find((x) => x.code === "glass-start");
  assert.ok(job.glass.kind === "start" && f && f.level === "note" && /Here ZOffset 0\.5 puts the start 500 nm below the surface/.test(f.message), JSON.stringify(job.findings));
  // FindInterfaceAt with axes that are not turned
  job = S.plan([0, 1, 2, 3].map((k) => Object.assign(pathOf([[0, 0, -1 + 0.5 * k], [6, 0, -1 + 0.5 * k]], 60, 9), { interfaceAt: 1 })), {});
  assert.deepStrictEqual([job.glass.cause, job.glass.setting, job.glass.turned], ["setting", "FindInterfaceAt 1", false]);
  // the turned axes alone (positive z of the script leads down), deeper than any setting explains
  job = S.plan([0, 1, 2, 3].map((k) => Object.assign(pathOf([[0, 0, -k], [6, 0, -k]], 60, 9), { turned: true, invertZAxis: 0, zOffset: 0.2 })), {});
  f = job.findings.find((x) => /in-glass$/.test(x.code));
  assert.ok(job.glass.cause === "turned" && job.glass.setting === null && /Positive z leads into the glass in this job/.test(f.message) && /If the job is written for the turned axes, heights are negative z or negative z-drive steps there/.test(f.hint), JSON.stringify(f));
  // on an oil-immersion job the other value is the one to write
  job = S.plan([0, 1, 2, 3].map((k) => Object.assign(pathOf([[0, 0, -k], [6, 0, -k]], 60, 9), { turned: true, invertZAxis: 1 })), {});
  assert.ok(/write InvertZAxis 0 at the top/.test(job.findings.find((x) => /in-glass$/.test(x.code)).hint));
  // nothing said by the job: the guess, as before
  job = S.plan([0, 1, 2, 3].map((k) => pathOf([[0, 0, -k], [6, 0, -k]], 60, 9)), {});
  f = job.findings.find((x) => /in-glass$/.test(x.code));
  assert.ok(job.glass.cause === "direction" && /Likely cause: the z direction of this job/.test(f.message) && /Use positive z/.test(f.hint));
  return "setting, turned, direction";
});

group("a line of an included file is named with its file: in the segments, the findings of plan and the items of the report", () => {
  const inFile = (ev, line) => Object.assign(ev, { line, file: "parts/my-part.gwl", mainLine: 5 });
  const job = S.plan([pathOf([[0, 0, 0], [5, 0, 0]], 50, 7), inFile(pathOf([[0, 2, 0], [5, 2, 0]], 20, 0), 3), inFile(pathOf([[0, 4, 3], [5, 4, 3]], 50, 0), 28)], {});
  assert.deepStrictEqual(job.segments.map((s) => [s.line, s.file || null, s.mainLine || null]), [[7, null, null], [3, "parts/my-part.gwl", 5], [28, "parts/my-part.gwl", 5]]);
  const u = job.findings.find((x) => x.code === "under"), na = job.findings.find((x) => x.code === "not-anchored");
  assert.ok(u.line === 3 && u.file === "parts/my-part.gwl" && u.mainLine === 5 && /\(source line 3 of my-part\.gwl\)/.test(u.message), JSON.stringify(u));
  assert.ok(na === undefined || na.file === "parts/my-part.gwl");
  const rep = reportOf(job), loose = rep.find((x) => x.code === "loose"), under = rep.find((x) => x.code === "under");
  assert.deepStrictEqual([under.line, under.file, under.mainLine], [3, "parts/my-part.gwl", 5]);
  assert.ok(loose && loose.line === 28 && loose.file === "parts/my-part.gwl" && loose.mainLine === 5 && /It was written at source line 28 of my-part\.gwl\./.test(loose.text), JSON.stringify(loose));
  assert.ok(rep[0].line === 28 && rep[0].file === "parts/my-part.gwl" && rep[0].mainLine === 5, "the verdict points at the loose line: " + JSON.stringify([rep[0].line, rep[0].file]));
  // lines of the main script carry no file, and lines of two files are told apart
  const two = S.plan([inFile(pathOf([[0, 0, 0], [5, 0, 0]], 20, 0), 3), Object.assign(pathOf([[0, 1, 0], [5, 1, 0]], 20, 3), { file: "b.gwl", mainLine: 6 }), pathOf([[0, 2, 0], [5, 2, 0]], 20, 3)], {});
  assert.ok(/\(source lines 3 of my-part\.gwl, 3 of b\.gwl, 3\)/.test(two.findings[0].message) && rep.find((x) => x.code === "job").file === undefined, two.findings[0].message);
  return "source line 28 of my-part.gwl";
});

group("the report counts every segment: a job above 40 000 segments whose even and odd lines differ", () => {
  // 40 002 short lines on the glass, every second one below the threshold
  const ev = [];
  for (let k = 0; k < 40002; k++) ev.push(pathOf([[2 * (k % 201), 2 * Math.floor(k / 201), 0], [2 * (k % 201) + 1, 2 * Math.floor(k / 201), 0]], k % 2 ? 20 : 50, 2 + (k % 2)));
  const job = S.plan(ev, {});
  assert.deepStrictEqual([job.segments.length, job.counts.ok, job.counts.under], [40002, 20001, 20001]);
  const f = S.field(job, { cells: [40, 40, 4] });
  f.addUntil(Infinity);
  const rep = S.inspect(job, S.develop(f));
  // (a report that looked at every second segment saw only the lines that harden, and called this print sound)
  assert.ok(rep[0].title === "The print stands in part" && rep[0].level === "warning" && /^Every one of the 20001 line segments that harden on their own reaches the glass by its own size, so they stay\./.test(rep[0].text) &&
    /Of the written path, 50 % does not harden\./.test(rep[0].text) && job.segments.every((e, k) => rep[0].facts.fates[k] === (e.width > 0 ? 1 : 0)), rep[0].title + ": " + rep[0].text);      // (a weak line with no other near enough to add to it stays liquid, in a job of any size)
  assert.ok(/^20001 of 40002 line segments are below the threshold \(source line 3\)/.test(rep.find((x) => x.code === "under").text));
  return "20 001 of 40 002 below the threshold, and the verdict says so";
});

group("a fill is a run of five or more neighbouring lines: the rods of a woodpile and bundles of three lines are no fill", () => {
  // rods of three lines 0.25 µm apart, the rods 2 µm apart, layers 0.4 µm apart and turned by 90 degrees: a woodpile
  const rods = (per) => { const ev = []; for (let k = 0; k < 6; k++) for (let r = 0; r < 4; r++) for (let j = 0; j < per; j++) { const c = 2 * r + 0.25 * j; ev.push(pathOf(k % 2 ? [[c, 0, 0.4 * k], [c, 8, 0.4 * k]] : [[0, c, 0.4 * k], [8, c, 0.4 * k]], 55, 10 + k)); } return ev; };
  let job = S.plan(rods(3), {});
  let rep = reportOf(job, { maxCells: 600000, maxSide: 300 });
  assert.ok(job._fill === null && !rep.some((x) => x.code === "fill" || x.code === "fills") && rep[0].title === "The print stands", JSON.stringify(rep.map((x) => [x.code, x.title])));
  // the same rods six lines wide are fills, and the layer distance of the box is that of the next layer over its place (0.8 µm: every second layer runs the same way)
  job = S.plan(rods(6), {});
  rep = reportOf(job, { maxCells: 600000, maxSide: 300 });
  assert.ok(job._fill && Math.abs(job._fill.a - 0.25) < 1e-9 && Math.abs(job._fill.b - 0.4) < 1e-9, JSON.stringify(job._fill && [job._fill.a, job._fill.b]));
  // one bundle of three lines beside a block: the block is the fill, the bundle is not flagged
  const ev = hatched(50, 6, 12, 3).concat([0, 1, 2].map((j) => pathOf([[0, 5 + 0.2 * j, 0], [6, 5 + 0.2 * j, 0]], 50, 40)));
  job = S.plan(ev, {});
  reportOf(job);
  assert.ok(job._fill && Array.from(job._fill.flags).slice(36).every((x) => x === 0) && Array.from(job._fill.flags).slice(0, 36).every((x) => x === 1), "flags: " + Array.from(job._fill.flags).join(""));
  return "three lines: no fill; six: a fill";
});

group("a job the samples of the whole job cannot follow gets its verdict from the lines and from fine boxes of the dose field (facts.basis, facts.boxes)", () => {
  const coarse = (job, cells) => { const f = S.field(job, { cells: cells || [30, 30, 8] }); f.addUntil(Infinity); assert.strictEqual(f.resolved, false, "this field is meant to be too coarse for the lines"); return S.inspect(job, S.develop(f)); };
  // (1) a wall block with lines 0.5 µm apart and layers 1 µm apart: only the first layer holds
  let ev = [];
  for (let k = 0; k < 4; k++) for (let j = 0; j < 9; j++) ev.push(pathOf([[0, 0.5 * j, k], [8, 0.5 * j, k]], 50, 10 + k));
  let job = S.plan(ev, {}), rep = coarse(job), v = rep[0];
  assert.ok(v.title === "The print stands in part" && v.level === "warning" && v.line === 11 && /^9 of the 36 line segments that harden on their own reach the glass by their own size, so they stay\. 75 % of the written path hardens without a hold and washes away \(the first at source line 11\)/.test(v.text) &&
    /where it comes closest to what stays, the hardened lines do not join in a fine box of the dose field \(they lie 1\.00 µm apart there, centre to centre; each is \d+ nm wide and \d+ nm tall\); parts with the same gap or a wider one are taken not to join either\./.test(v.text) &&
    /Estimated from the size of each line and from a fine box of the dose field, at \(4\.0, \d\.\d, 0\.\d\) µm/.test(v.text), v.text);
  assert.deepStrictEqual([v.facts.verdict, v.facts.resolved, v.facts.basis, v.facts.boxes.length, v.facts.boxes[0].what, v.facts.boxes[0].joins], ["part", false, "boxes", 1, "join", false]);
  // the same wall written for the other InvertZAxis value, 12 µm to the side: the place is said with the x of the job (GWL.run counts it the other way round on the sample), in PiezoScanMode from 300
  [[undefined, -12], ["piezo", 188]].forEach(([scan, from]) => {
    const j = S.plan(ev.map((e) => Object.assign({}, e, { points: e.points.map((p) => [from - p[0], p[1], p[2]]), turned: true, invertZAxis: 0 }, scan ? { scan } : {})), {}), t = coarse(j)[0].text, box = coarse(j)[0].facts.boxes[0];
    const m = /at \((-?[\d.]+), \d\.\d, 0\.\d\) µm \(x and y as the job counts them, and the height above the glass\)/.exec(t);
    assert.ok(m && Math.abs(+m[1] - ((scan ? 300 : 0) - box.at[0])) < 0.051 && j.turnedX === (scan ? 300 : 0) && +m[1] > 0, scan + ": " + t);
  });
  assert.strictEqual(job.turnedX, null);
  // the box says how far apart the two lines are there and how large the thinner one is: the layer distance against the height of a line
  close(v.facts.boxes[0].gap, 1, 1e-9); close(v.facts.boxes[0].size[0], job.segments[0].width, 1e-9); close(v.facts.boxes[0].size[1], job.segments[0].height, 1e-9);
  assert.ok(v.facts.boxes[0].gap > v.facts.boxes[0].size[1], "the layers are further apart than a line is tall");
  // the fate of every line segment as the verdict takes it, for a picture and a table that show the same: 1 stays, 0 washes away, 2 not known
  // (facts.fates, one entry for each of job.segments; the reason behind it in facts.fateCodes: 1 stays, 2 hardened without a hold; neither is listed when the facts are printed)
  assert.strictEqual(v.facts.fates.length, 36);
  assert.deepStrictEqual(Array.from(v.facts.fates), job.segments.map((e) => (e.a[2] === 0 ? 1 : 0)));
  assert.deepStrictEqual(Array.from(v.facts.fateCodes), job.segments.map((e) => (e.a[2] === 0 ? 1 : 2)));
  assert.ok(!/fates|fateCodes/.test(JSON.stringify(v.facts)) && Object.keys(v.facts).indexOf("fates") < 0 && Object.keys(v.facts).indexOf("dotFates") < 0 && Object.keys(v.facts).indexOf("fateCodes") < 0);
  { // and with a field that follows the lines it is read from the developed volume: a line on the glass stays (1), one above it and one in the glass wash away (0); the reasons: 1 stays, 2 without a hold, 3 in the glass
    const j2 = S.plan([pathOf([[0, 0, 0], [3, 0, 0]], 50, 4), pathOf([[0, 2, 1.5], [3, 2, 1.5]], 50, 5), pathOf([[0, 4, -2], [3, 4, -2]], 50, 6)], {}), f2 = S.field(j2, {}); f2.addUntil(Infinity);
    const v2 = S.inspect(j2, S.develop(f2))[0];
    assert.strictEqual(f2.resolved, true); assert.deepStrictEqual(Array.from(v2.facts.fates), [1, 0, 0]); assert.deepStrictEqual(Array.from(v2.facts.fateCodes), [1, 2, 3]);
  }
  // (2) a woodpile whose rods rest on the rods below (their own cross-sections overlap): one piece, read from the lines alone
  ev = [];
  for (let k = 0; k < 5; k++) for (let r = 0; r < 5; r++) ev.push(pathOf(k % 2 ? [[2 * r, 0, 0.35 * k], [2 * r, 8, 0.35 * k]] : [[0, 2 * r, 0.35 * k], [8, 2 * r, 0.35 * k]], 50, 10 + k));
  job = S.plan(ev, {}); rep = coarse(job); v = rep[0];
  assert.ok(v.title === "The print stands" && v.level === "good" && /^5 of the 25 line segments that harden on their own reach the glass by their own size, so they stay\. 20 more hold on them: they follow each other in one path, or their own cross-sections overlap\./.test(v.text) &&
    /This is read from the size of each line/.test(v.text), v.text);
  assert.deepStrictEqual([v.facts.verdict, v.facts.basis, v.facts.boxes.length], ["stands", "lines", 0]);
  // (3) a spiral that climbs from the glass in one path: its pieces follow each other
  const pts = [];
  for (let i = 0; i <= 60; i++) pts.push([3 * Math.cos(i / 5), 3 * Math.sin(i / 5), 0.1 * i]);
  job = S.plan([pathOf(pts, 60, 4)], {}); rep = coarse(job); v = rep[0];
  assert.ok(v.title === "The print stands" && v.facts.basis === "lines" && /more hold on them: they follow each other in one path/.test(v.text), v.title + ": " + v.text);
  // (4) a line that floats 3 µm above everything else: nothing within reach, no box needed
  job = S.plan([pathOf([[0, 0, 0], [8, 0, 0]], 50, 4), pathOf([[0, 0, 3], [8, 0, 3]], 50, 7)], {}); rep = coarse(job, [30, 4, 4]); v = rep[0];
  assert.ok(v.title === "The print stands in part" && v.line === 7 && v.facts.basis === "lines" && /50 % of the written path hardens without a hold and washes away \(the first at source line 7\): nothing lies within 2\.5 times its own size of it\./.test(v.text), v.text);
  // (5) a line just above a line on the glass, a little further than their own sizes reach: the fine box between them decides
  const h = S.plan([pathOf([[0, 0, 0], [8, 0, 0]], 60, 4)], {}).segments[0].height;
  for (const [gap, joins] of [[1.1, true], [1.8, false]]) {
    job = S.plan([pathOf([[0, 0, 0], [8, 0, 0]], 60, 4), pathOf([[0, 0, gap * h], [8, 0, gap * h]], 60, 7)], {}); rep = coarse(job, [30, 4, 4]); v = rep[0];
    assert.deepStrictEqual([v.facts.basis, v.facts.boxes.length, v.facts.boxes[0].what, v.facts.boxes[0].joins, v.facts.verdict], ["boxes", 1, "join", joins, joins ? "stands" : "part"], "a gap of " + gap + " heights: " + v.text);
    if (joins) assert.ok(/1 more holds on them: they follow each other in one path, their own cross-sections overlap, or they join in a fine box of the dose field\./.test(v.text), v.text);
  }
  // (6) a dense hatched block whose first layer ends a few nanometres above the glass: the fill holds together in its
  // fine box, so it is ONE part, and one fine box under its lowest line says whether it holds on the glass. (Before,
  // every line was a part of its own, the boxes were used up between the layers, and the verdict was "Too coarse".)
  const hh = S.plan([pathOf([[0, 0, 0], [8, 0, 0]], 55, 4, 20000)], {}).segments[0].height, z0 = hh / 2 + 0.003;
  ev = [];
  for (let k = 0; k < 4; k++) for (let j = 0; j < 30; j++) ev.push(pathOf([[0, 0.2 * j, z0 + 0.4 * k], [8, 0.2 * j, z0 + 0.4 * k]], 55, 10 + k, 20000));
  job = S.plan(ev, {}); rep = coarse(job, [20, 20, 6]); v = rep[0];
  assert.deepStrictEqual([v.title, v.level, v.facts.verdict, v.facts.basis, v.facts.boxes.map((b) => b.what + ":" + b.joins).join(" ")], ["Nothing stays", "error", "nothing", "boxes", "fill:true anchor:false"], v.text);
  assert.ok(/^None of the 120 line segments that harden on their own reaches the glass by its own size\. 100 % of the written path hardens without a hold and washes away \(the first at source line 10\): under its lowest line the hardened polymer does not reach the glass in a fine box of the dose field \(the line is centred \d+ nm above the glass and is \d+ nm wide and \d+ nm tall\)\./.test(v.text) &&
    /Estimated from the size of each line and from 2 fine boxes of the dose field/.test(v.text), v.text);
  close(v.facts.boxes[1].gap, z0, 1e-9);
  // the same block followed by its samples says the same: nothing stays
  v = reportOf(job)[0];
  assert.deepStrictEqual([v.facts.resolved, v.facts.basis, v.facts.verdict], [true, "field", "nothing"], v.title + ": " + v.text);
  // a field that follows the lines keeps its own verdict: basis "field"
  v = reportOf(S.plan([pathOf([[0, 0, 0], [8, 0, 0]], 50, 4)], {}))[0];
  assert.deepStrictEqual([v.facts.basis, v.facts.resolved, v.facts.boxes], ["field", true, undefined]);
  assert.strictEqual(S.inspect(S.plan([pathOf([[0, 0, 0], [8, 0, 0]], 50, 4)], {}), null)[0].facts.basis, "none");
  return "wall: first layer only; woodpile and spiral: one piece; gaps decided in fine boxes; a block that floats: one box at the glass";
});

group("a job with several fills lists each with what its fine box found; a job that exposes nothing says so once; points are called points", () => {
  // three blocks at three powers, side by side
  const ev = [];
  [30, 36, 50].forEach((p, b) => hatched(p, 4, 12, 3).forEach((e) => { e.points = e.points.map((q) => [q[0] + 6 * b, q[1], q[2]]); e.line = 20 + b; ev.push(e); }));
  let job = S.plan(ev, {}), rep = reportOf(job, { maxCells: 1200000, maxSide: 400 });
  const fills = rep.find((x) => x.code === "fills");
  assert.ok(fills && fills.level === "note" && fills.title === "The fills of this job" && fills.fills.length === 3 && /^3 hatched fills, each looked at in a fine box of the dose field in its middle: at 30 % \(source line 20\) nothing hardens; at 36 % \(source line 21\) \d+ % of the volume hardens/.test(fills.text) &&
    /at 50 % \(source line 22\) solid\./.test(fills.text), JSON.stringify(fills));
  assert.deepStrictEqual(fills.fills.map((q) => [q.power, q.closed, q.line]), [[30, false, 20], [36, false, 21], [50, true, 22]]);
  // nothing exposed: one item says it, with what a line needs
  job = S.plan([{ type: "wait", line: 2, seconds: 1 }], {});
  rep = S.inspect(job, null);
  assert.ok(rep.filter((x) => x.title === "Nothing to print").length === 1 && rep[0].code === "verdict" && /^Nothing is exposed: the job writes no line and no point\. A line needs at least two points followed by Write\. The job exposes nothing, so nothing can stay\.$/.test(rep[0].text), JSON.stringify(rep.map((x) => [x.title, x.text])));
  // point exposures: "point exposure", "such a point", and "close" only where another exposure is within two widths of the focus
  const dot = (x, power, line) => ({ type: "dot", line, at: [x, 0, 0], power, exposure: 0.1, stage: [0, 0] });
  job = S.plan([dot(0, 20, 3), dot(5, 20, 4), dot(10, 60, 5)], {});
  let u = job.findings.find((x) => x.code === "under");
  assert.ok(/^2 of 3 point exposures are below the threshold \(source lines 3, 4\)/.test(u.message) && /On its own such a point stays liquid/.test(u.message) && !/line/.test(u.message.replace(/source lines?/g, "")) && !/lie within/.test(u.message), u.message);
  const w0 = S.model({}).optics.gauss.w0;
  const near = []; for (let i = 0; i < 12; i++) for (let j = 0; j < 12; j++) near.push({ type: "dot", line: 3 + i, at: [i * w0 / 2, j * w0 / 2, 0], power: 20, exposure: 0.1, stage: [0, 0] });
  job = S.plan(near, {});
  u = job.findings.find((x) => x.code === "under");
  assert.ok(/here other exposures lie within \d+ nm: the developed view shows whether they harden together/.test(u.message), u.message);
  return "3 fills listed; nothing to print once; points are points";
});

group("a job larger than the interpreter keeps: the report says which numbers are those of the part that is shown and which those of the whole job (job.whole)", () => {
  const ev = [0, 1, 2, 3].map((j) => pathOf([[0, 0.5 * j, 0], [10, 0.5 * j, 0]], 50, 5));
  // without a count nothing changes
  let job = S.plan(ev, {}), rep = reportOf(job), it = rep.find((x) => x.code === "job");
  assert.strictEqual(job.whole, null);
  assert.ok(/^4 line segments, 40\.0 µm of path\. The laser is on for .*; the whole job takes /.test(it.text) && it.shown === undefined && rep[0].facts.shown === undefined && !/shown/.test(rep[0].text), it.text);
  // the count of GWL.run (result.whole), given as an option of plan: every number of the item says what it counts
  const whole = { complete: true, paths: 40, dots: 0, points: 80, pathLength: 400, writeSeconds: 0.04, stagePositions: 10, bounds: [[0, 0, 0], [910, 1.5, 0]],
    drawn: { paths: 4, dots: 0, points: 8, pathLength: 40, writeSeconds: 0.004, stagePositions: 1, top: 0, height: 0, share: 0.1, loops: [] }, error: null };
  job = S.plan(ev, { whole }); rep = reportOf(job); it = rep.find((x) => x.code === "job");
  assert.strictEqual(job.whole, whole);
  assert.ok(/^Shown here, and judged in this report, is the first 10 % of the job by path length: 4 line segments, 40\.0 µm of path\. The laser is on for .*; this part takes .*\. The whole job writes 40 lines \(400 µm of path\) at 10 stage positions, with the laser on for 40 ms \(counted without jumps, stage moves and waiting\)\. Objective: /.test(it.text), it.text);
  assert.ok(!/the whole job takes/.test(it.text), "the time of the part is not called the time of the whole job");
  { // a path of a metre and more is given in metres, for the part and for the whole job alike
    const long = S.plan([0, 1].map((j) => pathOf([[0, 0.5 * j, 0], [600000, 0.5 * j, 0]], 50, 5)), { whole: Object.assign({}, whole, { pathLength: 2.5e6 }) });
    const t = S.inspect(long, null).find((x) => x.code === "job").text;
    assert.ok(/: 2 line segments, 1\.20 m of path\./.test(t) && /The whole job writes 40 lines \(2\.50 m of path\)/.test(t), t);
  }
  assert.deepStrictEqual(it.shown, { share: 0.1, complete: true }); assert.deepStrictEqual(rep[0].facts.shown, { share: 0.1, complete: true });
  assert.ok(rep[0].title === "The print stands" && /^In the part of the job that is shown: Everything that hardened is connected to the substrate and stays\./.test(rep[0].text), rep[0].text);
  // a count that ended early gives lower bounds, and says so
  job = S.plan(ev, { whole: Object.assign({}, whole, { complete: false, pathLength: 2.5e6, paths: 250000, writeSeconds: 250 }) }); it = reportOf(job).find((x) => x.code === "job");
  assert.ok(/^Shown here, and judged in this report, is at most the first 10 % of the job by path length: /.test(it.text) &&
    /The whole job writes at least 250000 lines \(2\.50 m of path\) at 10 or more stage positions, with the laser on for at least 4\.2 min /.test(it.text), it.text);
  // the events of GWL.run carry the count themselves (events.whole), so a page that plans them needs no extra step
  const marked = ev.slice(); Object.defineProperty(marked, "whole", { value: whole, enumerable: false });
  assert.strictEqual(S.plan(marked, {}).whole, whole);
  // point exposures
  job = S.plan([{ type: "dot", line: 3, at: [0, 0, 0], power: 60, exposure: 0.1, stage: [0, 0] }], { whole: Object.assign({}, whole, { paths: 0, pathLength: 0, dots: 30, drawn: Object.assign({}, whole.drawn, { share: 1 / 30 }) }) });
  it = S.inspect(job, null).find((x) => x.code === "job");
  assert.ok(/^Shown here, and judged in this report, is the first 3 % of the job: 1 point exposure\./.test(it.text) && /The whole job writes 30 points at 10 stage positions/.test(it.text), it.text);
  return "shown: the first 10 %; whole job: 40 lines at 10 stage positions";
});

group("the fate of every line as the verdict takes it (facts.fates): one entry per segment for every basis, 1 stays, 0 washes away, 2 not known", () => {
  const verdictOf = (job, fieldOpts) => { const f = S.field(job, fieldOpts || {}); f.addUntil(Infinity); return [S.inspect(job, S.develop(f))[0], f]; };
  const shape = (v, job) => {
    assert.ok(v.facts.fates instanceof Uint8Array && v.facts.fates.length === job.segments.length, "one entry per segment");
    assert.ok(v.facts.dotFates instanceof Uint8Array && v.facts.dotFates.length === job.dots.length, "one entry per point");
    assert.ok(Array.from(v.facts.fates).concat(Array.from(v.facts.dotFates)).every((x) => x === 0 || x === 1 || x === 2), "only 0, 1 and 2");
    assert.ok(Object.keys(v.facts).every((k) => !/fate/i.test(k)) && !/fate/i.test(JSON.stringify(v.facts)), "not listed when the facts are printed");
  };
  const lengthOf = (e) => Math.hypot(e.b[0] - e.a[0], e.b[1] - e.a[1], e.b[2] - e.a[2]);
  // the share of the written path that hardens on its own and is marked 0
  const washedShare = (v, job) => { let w = 0, all = 0; job.segments.forEach((e, k) => { all += lengthOf(e); if (v.facts.fates[k] === 0 && e.width > 0 && !e.glass) w += lengthOf(e); }); return w / all; };
  const saidShare = (v) => { const m = /(\d+) % of the written path hardens without a hold and washes away/.exec(v.text); assert.ok(m, "no share in: " + v.text); return +m[1] / 100; };
  const said = [];
  // walls 0.5 µm apart in layers 1 µm apart: the first layer stays, the three above it wash away
  let ev = [];
  for (let k = 0; k < 4; k++) for (let j = 0; j < 9; j++) ev.push(pathOf([[0, 0.5 * j, k], [8, 0.5 * j, k]], 50, 10 + k));
  { // basis "boxes": the sentence "75 % ... washes away" and the segments marked 0 are the same lines
    const job = S.plan(ev, {}), [v, f] = verdictOf(job, { cells: [30, 30, 8] });
    assert.deepStrictEqual([f.resolved, v.facts.verdict, v.facts.basis], [false, "part", "boxes"]); shape(v, job);
    close(washedShare(v, job), saidShare(v), 1e-9, "the share marked 0");
    assert.deepStrictEqual(Array.from(v.facts.fates), job.segments.map((e) => (e.a[2] === 0 ? 1 : 0)));
    said.push("boxes: " + Math.round(100 * saidShare(v)) + " % marked 0");
  }
  { // basis "field": the same lines from the developed volume
    const job = S.plan(ev, {}), [v, f] = verdictOf(job);
    assert.deepStrictEqual([f.resolved, v.facts.verdict, v.facts.basis], [true, "part", "field"]); shape(v, job);
    assert.ok(/the rest washes away as 27 loose parts\.$/.test(v.text), v.text);
    assert.deepStrictEqual(Array.from(v.facts.fates), job.segments.map((e) => (e.a[2] === 0 ? 1 : 0)));
  }
  { // basis "lines": a line 3 µm above everything else; half of the path washes away
    const job = S.plan([pathOf([[0, 0, 0], [8, 0, 0]], 50, 4), pathOf([[0, 0, 3], [8, 0, 3]], 50, 7)], {}), [v, f] = verdictOf(job, { cells: [30, 4, 4] });
    assert.deepStrictEqual([f.resolved, v.facts.verdict, v.facts.basis], [false, "part", "lines"]); shape(v, job);
    assert.deepStrictEqual(Array.from(v.facts.fates), [1, 0]); close(washedShare(v, job), saidShare(v), 1e-9);
    said.push("lines: 10");
  }
  { // "the print stands" (read from the lines alone): every line 1
    const rods = [];
    for (let k = 0; k < 5; k++) for (let r = 0; r < 5; r++) rods.push(pathOf(k % 2 ? [[2 * r, 0, 0.35 * k], [2 * r, 8, 0.35 * k]] : [[0, 2 * r, 0.35 * k], [8, 2 * r, 0.35 * k]], 50, 10 + k));
    const job = S.plan(rods, {}), [v] = verdictOf(job, { cells: [30, 30, 8] });
    assert.deepStrictEqual([v.facts.verdict, v.facts.basis], ["stands", "lines"]); shape(v, job);
    assert.ok(Array.from(v.facts.fates).every((x) => x === 1), Array.from(v.facts.fates).join(""));
  }
  // "nothing stays": every line 0, from the lines alone and from the developed volume
  for (const cells of [[30, 4, 4], null]) {
    const job = S.plan([pathOf([[0, 0, 3], [8, 0, 3]], 50, 4), pathOf([[0, 1, 3], [8, 1, 3]], 50, 7)], {}), [v, f] = verdictOf(job, cells ? { cells } : {});
    assert.deepStrictEqual([f.resolved, v.title, v.facts.verdict, v.facts.basis], cells ? [false, "Nothing stays", "nothing", "lines"] : [true, "Nothing stays", "nothing", "field"]); shape(v, job);
    assert.deepStrictEqual(Array.from(v.facts.fates), [0, 0]);
  }
  { // a line below the threshold with no other near enough to add to it, and a line in the glass: both are gone (0), from a volume that
    // follows the lines and from one that cannot; the reasons are in fateCodes
    const three = () => S.plan([pathOf([[0, 0, 0], [8, 0, 0]], 50, 4), pathOf([[0, 1, 0], [8, 1, 0]], 30, 7), pathOf([[0, 2, -2], [8, 2, -2]], 50, 8)], {});
    let job = three(), [v, f] = verdictOf(job);
    assert.strictEqual(f.resolved, true); shape(v, job);
    assert.deepStrictEqual([Array.from(v.facts.fates), Array.from(v.facts.fateCodes)], [[1, 0, 0], [1, 0, 3]]);
    job = three(); [v, f] = verdictOf(job, { cells: [30, 6, 4] });
    assert.strictEqual(f.resolved, false); shape(v, job);
    assert.deepStrictEqual([Array.from(v.facts.fates), Array.from(v.facts.fateCodes)], [[1, 0, 0], [1, 0, 3]]);
  }
  { // points have a list of their own (facts.dotFates); without a development nothing is known
    const job = S.plan([pathOf([[0, 0, 0], [8, 0, 0]], 50, 4), { type: "dot", line: 9, at: [1, 1, 0], power: 60, exposure: 0.1, stage: [0, 0] }, { type: "dot", line: 10, at: [1, 2, 3], power: 60, exposure: 0.1, stage: [0, 0] }], {});
    const [v] = verdictOf(job); shape(v, job);
    assert.deepStrictEqual([Array.from(v.facts.fates), Array.from(v.facts.dotFates)], [[1], [1, 0]]);
    const v0 = S.inspect(job, null)[0]; shape(v0, job);
    assert.deepStrictEqual([v0.title, Array.from(v0.facts.fates), Array.from(v0.facts.dotFates)], ["Not developed yet", [2], [2, 2]]);
  }
  { // two layers 0.6 µm apart, 40 lines each: the fine boxes decide between them, and every line of a layer has the same fate
    const far = [];
    for (let k = 0; k < 2; k++) for (let j = 0; j < 40; j++) far.push(pathOf([[0, 0.5 * j, 0.6 * k], [8, 0.5 * j, 0.6 * k]], 50, 10 + k));
    const job = S.plan(far, {}), [v, f] = verdictOf(job, { cells: [30, 30, 4] });
    assert.strictEqual(f.resolved, false); shape(v, job);
    assert.deepStrictEqual([v.facts.verdict, Array.from(v.facts.fates).join("")], ["stands", "1".repeat(80)], v.title + ": " + v.text);
  }
  return said.join("; ");
});

group("a hatched plate with a hole: a hatch line in two pieces is one line, the fine box stands inside the fill, and the report gives a verdict with its reason", () => {
  // 0.25 µm between the lines, 0.5 µm between the layers, 45 %; a square hole where the laser is off (power 0) in the middle of the line
  const plate = (power, half, hole, layers) => {
    const ev = [];
    for (let k = 0; k < layers; k++) for (let j = 0; j <= Math.round(2 * half / 0.25); j++) {
      const y = -half + 0.25 * j, z = 0.5 * k;
      ev.push(Math.abs(y) < hole ? pathOf([[-half, y, z], [-hole, y, z], [-hole, y, z], [hole, y, z], [hole, y, z], [half, y, z]], [power, power, 0, 0, power, power], 29) : pathOf([[-half, y, z], [half, y, z]], power, 32));
    }
    return ev;
  };
  const opts = { maxCells: 300000 };
  const job = S.plan(plate(45, 8, 4, 8), {}), whole = S.plan(plate(45, 8, 0, 8), {}), got = developedOf(job, opts), rep = S.inspect(job, got.dev), v = rep[0], fill = job._fill;
  reportOf(whole, opts);
  assert.strictEqual(got.f.resolved, false, "this field is meant to be too coarse for the lines");
  assert.ok(v.title !== "Too coarse for a verdict" && v.facts.verdict === "stands" && v.facts.basis === "boxes" && /The hatched fill holds together in a fine box in its middle and starts on the glass/.test(v.text) && /It is not a solid: only 5\d % of the volume of the fill hardens/.test(v.text), v.title + ": " + v.text);
  assert.ok(v.facts.boxes.length === 1 && Array.from(v.facts.fates).every((x) => x === 1), "one look is enough, and every line stays: " + v.facts.boxes.length + " boxes");
  // every piece of every line belongs to the fill; a line in two pieces counts once
  assert.ok(Array.from(fill.flags).every((x) => x === 1) && fill.lines === 65 * 8, fill.lines + " lines");
  // the box lies inside the fill: the two lines beside it and the next ones pass there, none of them ends at the hole
  const c = [0, 1].map((i) => (fill.box[0][i] + fill.box[1][i]) / 2);
  assert.ok(Math.abs(c[1]) > 4.3 || Math.abs(c[0]) > 4.3, "the box stands at the rim of the hole: " + c.join(", "));
  // so the hole changes nothing about the fill: the same share, and the same power that closes it
  close(fill.share, whole._fill.share, 0.02, "the share"); close(fill.closeAt, whole._fill.closeAt, 0.6, "the closing power");
  { // The value at the weakest place, halfway between two lines and between two layers, by hand from the rules of MODEL.md (sections 4.3 and 5.3), with this file's own focus.
    // Four passes reach it, each 0.125 µm beside and 0.25 µm above or below: one leaves n = L (rho (1 + q) - q / P); two of them follow each other after the line time, the two of the next layer after the layer time.
    const d = 0.125, z = 0.25, L = lineIntegralRef(d, z) / LEFF, P = Pref(d, z), rho = (45 / 35) ** 2, tau = LEFF / 10000, q = tau * FB;
    const n = L * (rho * (1 + q) - q / P), left = (g) => Math.exp(-g / 0.3), pair = n * (1 + left(whole._fill.lineGap)), byHand = pair * left(whole._fill.layerGap - whole._fill.lineGap) + pair;
    close(whole._fill.lowest, byHand, 0.02, "the net dose at the weakest place");
    assert.ok(byHand < 0.2, "far from closed: " + byHand);
    // the plain sum of the doses there reaches the threshold already at this power: it is the floor and the memory that keep the fill open
    assert.ok(4 * rho * L > 1.1 && whole._fill.closeSum < 45 && whole._fill.closeSum < whole._fill.closeKeep - 5 && whole._fill.closeKeep < whole._fill.closeAt - 2, JSON.stringify([4 * rho * L, whole._fill.closeSum, whole._fill.closeKeep, whole._fill.closeAt]));
  }
  // a fill that is only a part of the job (a foot under a post line): the words are about the fill, not about the job
  const foot = []; for (let j = 0; j <= 40; j++) foot.push(pathOf([[0, 0.3 * j, 0.2], [10, 0.3 * j, 0.2]], 45, 5)); foot.push(pathOf([[5, 6, 0.2], [5, 6, 120]], 60, 6));
  const fv = reportOf(S.plan(foot, {}))[0];
  assert.ok(fv.facts.verdict === "stands" && / Its hatched fill is not a solid: only \d+ % of the volume of the fill hardens/.test(fv.text) && !/It is not a solid/.test(fv.text), fv.title + ": " + fv.text);
  // one measure for "closed" and for the power that closes: just above the named power the fill is closed, just below it is not
  const at = (p) => { const j = S.plan(plate(p, 8, 0, 8), {}); reportOf(j, opts); return j._fill.closed; };
  assert.deepStrictEqual([at(whole._fill.closeAt + 0.3), at(whole._fill.closeAt - 0.7)], [true, false]);
  const text = rep.find((x) => x.code === "fill").text;
  assert.ok(new RegExp("closes from about " + Math.round(fill.closeAt) + " % at 10000").test(text) && /while the line above it is written \d+ ms later/.test(text), text);
  return "stands, " + Math.round(100 * fill.share) + " % solid, closes from " + fill.closeAt.toFixed(1) + " %";
});

group("a job of any size whose lowest line ends above the glass gets \"Nothing stays\"; a large fill whose layers do not touch keeps its first layer only", () => {
  const h = S.plan([pathOf([[0, 0, 0], [8, 0, 0]], 50, 4)], {}).segments[0].height;
  const field = (n, L, z) => { const ev = [], per = Math.ceil(Math.sqrt(n)); for (let i = 0; i < n; i++) { const x = (i % per) * (L + 1), y = 0.5 * Math.floor(i / per); ev.push(pathOf([[x, y, z], [x + L, y, z]], 50, 9)); } return ev; };
  // 9 999 short lines, looked at one by one, and 60 500 (more than that look takes) and 4 000 very long ones (more path than it takes): there the lowest lines decide
  for (const [n, L] of [[9999, 3.5], [60500, 3.5], [4000, 600]]) {
    const job = S.plan(field(n, L, h / 2 + 0.003), {}), rep = reportOf(job, { cells: [40, 40, 4] }), v = rep[0];
    assert.ok(v.title === "Nothing stays" && v.level === "error" && v.facts.verdict === "nothing" && v.facts.basis === "boxes" && v.line === 9 &&
      (n === 9999 ? /under its lowest line the hardened polymer does not reach the glass in a fine box of the dose field/ : /The lowest ends 3 nm above it, and where doses add up under the lowest lines the hardened polymer does not reach the glass in a fine box of the dose field either/).test(v.text), n + " lines: " + v.title + ": " + v.text);
    assert.ok(rep.some((x) => x.code === "not-anchored") && Array.from(v.facts.fates).every((x) => x === 0), "every line washes away");
  }
  // the same lines at the glass stand
  assert.strictEqual(reportOf(S.plan(field(9999, 3.5, 0.1), {}), { cells: [40, 40, 4] })[0].facts.verdict, "stands");
  // a wide block just above the threshold: its layers do not touch, so the first one stays and the others go, also when there are too many lines for a look at each
  const ev = [];
  for (let k = 0; k < 6; k++) for (let j = 0; j < 150; j++) ev.push(pathOf([[0, 0.2 * j, 0.3 * k], [150, 0.2 * j, 0.3 * k]], 36, 10 + k));
  const job = S.plan(ev, {}), v = reportOf(job, { cells: [60, 60, 6] })[0];
  assert.ok(v.title === "The print stands in part" && v.line === 11 && /^150 of the 900 line segments that harden on their own reach the glass by their own size, so they stay\. 83 % of the written path hardens without a hold and washes away \(the first at source line 11\): the layers of the hatched fill do not touch each other in the fine box in its middle\./.test(v.text), v.title + ": " + v.text);
  assert.deepStrictEqual(Array.from(v.facts.fates), job.segments.map((e) => (e.a[2] === 0 ? 1 : 0)));
  return "nothing stays at 9 999, 60 500 and 4 000 lines; a block of 900 lines keeps its first layer";
});

group("a job that does not touch the glass: the finding names what lifted it (ZOffset, the z-drive, its own z) and advises that; hung far above the glass, nothing of it stays", () => {
  const G = require(path.join(ROOT, "assets", "lab", "gwl.js"));
  const HEAD = "GalvoScanMode\nContinuousMode\nPowerScaling 1.0\nLaserPower 50\nScanSpeed 10000\n";
  const run = (head, tail, objective) => {
    const dip = objective !== "63x", r = G.run(head + HEAD + "FindInterfaceAt 0\n" + tail, { machine: { referencePowerMw: 50, fieldDiameter: 200, configuration: dip ? "dip-in" : "oil" } });
    assert.ok(r.ok, JSON.stringify(r.problems));
    const job = S.plan(r.events, { objective: objective || "63x-dill" }), rep = reportOf(job);
    return { job, rep, v: rep[0], f: rep.find((x) => x.code === "not-anchored") };
  };
  const LINE = "0 0 0\n10 0 0\nWrite\n";
  // the header of a dip-in job on oil immersion: ZOffset 3 moves the first layer, which is at z = 0, away from the glass
  let a = run("InvertZAxis 0\nZOffset 3\n", LINE, "63x");
  assert.ok(a.job.lowest > 2.6 && /ZOffset 3 puts z = 0 of this job 3\.00 µm above the surface of the glass \(on this objective, 63× NA 1\.4, oil immersion, it moves the job away from the glass\)\. Set ZOffset to 0 for this objective, or choose the configuration the job was written for\.$/.test(a.f.text), a.f.text);
  assert.ok(!/first layer at z = 0/.test(a.f.text), "the first layer is at z = 0 already: " + a.f.text);
  // the same header on dip-in anchors the job: nothing to say
  assert.strictEqual(run("InvertZAxis 0\nZOffset 3\n", "0 0 3\n10 0 3\nWrite\n").f, undefined);
  // with the axes turned it is a negative ZOffset that lifts
  assert.ok(/ZOffset -3 puts z = 0 of this job 3\.00 µm above the surface/.test(run("InvertZAxis 0\nZOffset -3\n", LINE).f.text));
  // the z value of the line itself: the old advice fits
  a = run("InvertZAxis 1\n", "0 0 2\n10 0 2\nWrite\n");
  assert.ok(/washed away\. Write the first layer at z = 0, or a few hundred nanometres into the substrate/.test(a.f.text), a.f.text);
  // both
  a = run("InvertZAxis 1\nZOffset 3\n", "0 0 2\n10 0 2\nWrite\n");
  assert.ok(/ZOffset 3 puts z = 0/.test(a.f.text) && /and start the first layer at z = 0 \(the z value of the line lifts it as well\)\.$/.test(a.f.text), a.f.text);
  // a z-drive step before the first layer
  a = run("InvertZAxis 1\n", "AddZDrivePosition 4\n" + LINE);
  assert.ok(/The z-drive \(AddZDrivePosition\) had moved the focus 4\.00 µm away from the glass before this line was written\. Write the first layer before the first AddZDrivePosition step\.$/.test(a.f.text), a.f.text);
  // the glass at another z of the script: FindInterfaceAt 10 with InvertZAxis 0 on dip-in, heights counted down from it. The line stands 1.5 µm
  // above the glass by its own z; "set FindInterfaceAt to 0" would put the whole part 10 µm into the glass, and z = 0 is 10 µm above it
  const down = (head, tail) => { const r = G.run(head + HEAD + tail, { machine: { referencePowerMw: 50, fieldDiameter: 200, configuration: "dip-in" } }); const job = S.plan(r.events, { objective: "63x-dill" }); return reportOf(job); };
  let f = down("InvertZAxis 0\nFindInterfaceAt 10\n", "0 0 8.5\n10 0 8.5\nWrite\n").find((x) => x.code === "not-anchored");
  assert.ok(/washed away\. Write the first layer at z = 10 \(that is where this job has the surface of the glass: ZOffset and FindInterfaceAt say so\), or a few hundred/.test(f.text) && !/FindInterfaceAt to 0/.test(f.text), f.text);
  f = down("InvertZAxis 0\nFindInterfaceAt 10\n", "AddZDrivePosition -2\n0 0 10\n10 0 10\nWrite\n").find((x) => x.code === "not-anchored");
  assert.ok(/The z-drive \(AddZDrivePosition\) had moved the focus 2\.00 µm away/.test(f.text) && !/FindInterfaceAt/.test(f.text), f.text);
  f = down("InvertZAxis 1\nFindInterfaceAt 5\n", "0 0 7\n10 0 7\nWrite\n").find((x) => x.code === "not-anchored");
  assert.ok(/Write the first layer at z = 5 \(that is/.test(f.text), f.text);
  assert.strictEqual(down("InvertZAxis 0\nFindInterfaceAt 10\n", "0 0 9.8\n10 0 9.8\nWrite\n").find((x) => x.code === "not-anchored"), undefined);
  f = down("InvertZAxis 0\nFindInterfaceAt 10\n", "0 0 12\n10 0 12\nWrite\n").find((x) => /glass$/.test(x.code));
  assert.ok(/heights are z values below 10 or negative z-drive steps there/.test(f.text), f.text);
  // so far above the glass that the volume of the job starts above the surface: still a verdict, and the same one
  for (const up of [6, 12, 40]) {
    a = run("InvertZAxis 1\n", "AddZDrivePosition " + up + "\n" + LINE + "0 2 0\n0 6 0\nWrite\n");
    assert.deepStrictEqual([up, a.v.title, a.v.facts.verdict, Array.from(a.v.facts.fates).join("")], [up, "Nothing stays", "nothing", "00"]);
  }
  assert.ok(a.job.fieldBox[0][2] > 5, "the volume of this job is meant to start above the glass");
  // a box that somebody chose above a job that stands is no verdict
  const stands = S.plan([pathOf([[0, 0, 0], [0, 0, 9]], 50)], {}), v = reportOf(stands, { box: [[-1, -1, 4], [1, 1, 8]] })[0];
  assert.deepStrictEqual([v.title, v.facts.verdict, v.facts.fates[0]], ["No verdict", "none", 2]);
  return "ZOffset, z-drive and own z told apart";
});

group("the report speaks in one set of numbers and words: a calibration in the powers of the job's objective, the lines below the threshold counted by kind as in the item on the job, a fill by its line and file", () => {
  // IP-S is made for the 25x objective. A visitor who gives 25 % and 60 % for the 63x objective gets those numbers; what the model keeps for the 25x is said once
  const ref = S.resists["ip-s"].referenceSpeed, plain = S.model({ objective: "63x-dill", resist: "ip-s" }), w = plain.window(ref);
  const o = { objective: "63x-dill", resist: "ip-s", thresholdPercent: 25 * plain.thresholdPercent / w.threshold, damagePercent: 60 * plain.damagePercent / w.damage };
  const line = (y, power, n) => pathOf([[0, y, 0], [10, y, 0]], power, n, ref);
  let job = S.plan([line(0, 20, 4), line(2, 65, 5), line(4, 40, 6)], o), rep = reportOf(job);
  const cal = rep.find((x) => x.code === "calibration").text, pc = (v) => (Math.abs(v - Math.round(v)) < 0.05 ? v.toFixed(0) : v.toFixed(1)).replace(".", "\\.") + " %";
  assert.ok(o.thresholdPercent > 50 && o.damagePercent > 150, "the numbers of the model are meant to be far from those the visitor gave");
  assert.ok(new RegExp("a single line hardens from 25 % at " + ref + " µm/s \\(the resist's value: " + pc(w.threshold) + "\\) and the damage limit is 60 % \\(the resist's value: " + pc(w.damage) + "\\), all of it with the objective of this job \\(63× NA 1\\.4, dip-in \\(DiLL\\)\\)\\. " +
    "For the objective IP-S is made for \\(25× NA 0\\.8, dip-in \\(DiLL\\)\\), whose focus has another size, the model carries your numbers over to " + pc(o.thresholdPercent) + " and " + pc(o.damagePercent) + "\\. ").test(cal), cal);
  const under = rep.find((x) => x.code === "under").text, over = rep.find((x) => x.code === "over").text;
  assert.ok(new RegExp("calibration \\(a single line hardens from 25 % at " + ref + " µm/s with this objective\\)").test(under) && /above 25\.0 % at this speed/.test(under), under);
  assert.ok(new RegExp("the one of your calibration \\(60 % with this objective in place of the resist's teaching value of " + pc(w.damage) + "\\)").test(over), over);
  // with the resist's own objective there is nothing to carry over
  assert.ok(!/with this objective|carries your/.test(reportOf(S.plan([line(0, 20, 4)], { objective: "25x", resist: "ip-s", thresholdPercent: 45 })).map((x) => x.text).join(" ")));

  // lines and points: each kind is counted for itself, in the words of "The job"
  const point = (x, power, n) => ({ type: "dot", line: n, at: [x, 8, 0], power, exposure: 1, scan: "galvo", stage: [0, 0] });
  job = S.plan([pathOf([[0, 0, 0], [10, 0, 0], [10, 5, 0]], 50, 4), pathOf([[0, 2, 0], [8, 2, 0], [8, 4, 0]], 30, 5), point(0, 30, 6), point(3, 5, 7), point(6, 95, 8)], {}); rep = reportOf(job);
  assert.ok(/^4 line segments, .* and 3 point exposures\./.test(rep.find((x) => x.code === "job").text), rep.find((x) => x.code === "job").text);
  assert.ok(/^2 of 4 line segments and 1 of 3 point exposures are below the threshold \(source lines 5, 7\)/.test(rep.find((x) => x.code === "under").text), rep.find((x) => x.code === "under").text);
  assert.ok(/^1 of 3 point exposures is above the damage limit of the model \(source line 8\)/.test(rep.find((x) => x.code === "over").text), rep.find((x) => x.code === "over").text);
  assert.ok(/^Every line segment and every point exposure is below the threshold/.test(S.plan([pathOf([[0, 0, 0], [10, 0, 0]], 20, 4), point(3, 5, 7)], {}).findings.find((x) => x.code === "under").message));

  // a fill among several, written in an included file: the text and the place of the finding name that file
  const ev = [];
  [36, 60].forEach((power, b) => { for (let k = 0; k < 4; k++) for (let j = 0; j < 20; j++) ev.push(Object.assign(pathOf([[12 * b, j * 0.2, k * 0.3], [12 * b + 6, j * 0.2, k * 0.3]], power, 20 + b), { file: "tower.gwl", mainLine: 3 })); });
  const open = reportOf(S.plan(ev, {})).find((x) => x.code === "fill");
  assert.ok(open && /written at 36 % \(source line 20 of tower\.gwl\)/.test(open.text) && open.line === 20 && open.file === "tower.gwl" && open.mainLine === 3, JSON.stringify(open));
  return "25 % and 60 % are named, " + o.thresholdPercent.toFixed(1) + " % and " + o.damagePercent.toFixed(1) + " % once";
});

/* One report, one answer: what the verdict item hands to a page, a picture and a lesson (its facts) says the same as its words. */
const PAGE = { maxCells: 1200000, maxSide: 400 };                 // the volume of the lab page
const areaOf = (e) => { const L = Math.hypot(e.b[0] - e.a[0], e.b[1] - e.a[1], e.b[2] - e.a[2]), r = Math.abs(e.b[2] - e.a[2]) / L, u = Math.max(-1, Math.min(1, (e.a[2] + e.b[2]) / e.height));
  return Math.PI / 4 * e.width * Math.hypot(e.height * Math.sqrt(1 - r * r), e.width * r) * (0.5 + (u * Math.sqrt(1 - u * u) + Math.asin(u)) / Math.PI) * L; };   // the volume of one line alone, above the glass
const plateOf = (power, w, layers, hatch, step, z0) => { const ev = []; for (let k = 0; k < layers; k++) for (let j = 0; j <= Math.round(w / hatch); j++) ev.push(pathOf([[0, hatch * j, (z0 === undefined ? 0.1 : z0) + step * k], [w, hatch * j, (z0 === undefined ? 0.1 : z0) + step * k]], power, 10 + k)); return ev; };
function agrees(name, job, rep) {
  const v = rep[0], f = v.facts, all = job.segments.map((e, k) => [e, f.fates[k]]).concat(job.dots.map((e, k) => [e, f.dotFates[k]])), hard = all.filter(([e]) => e.width > 0 && !e.glass), at = name + ": " + v.title + ": ";
  assert.ok(["stands", "part", "nothing", "unknown", "none"].indexOf(f.verdict) >= 0 && typeof f.partsCounted === "boolean" && f.fates.length === job.segments.length && f.dotFates.length === job.dots.length, at + "the shape of the facts");
  if (f.verdict === "nothing") assert.ok(all.every((x) => x[1] === 0) && f.keptVolume === 0 && f.partsCounted === false && !(f.washedParts > 0), at + "nothing stays, so no line does, and no volume, and no part is counted: " + JSON.stringify(f));
  if (f.verdict === "stands") assert.ok(hard.every((x) => x[1] === 1) && (f.keptVolume > 0 || (f.keptVolume === null && f.lineVolume > 0)), at + "every exposure that hardens stays");
  if (f.verdict === "unknown") assert.ok(hard.every((x) => x[1] === 2) && f.keptVolume === null && f.lineVolume > 0 && !/washes away|wash away|stay on the glass/.test(rep.find((x) => x.code === "development").text), at + "not judged, so nothing is said of any line that hardens");
  if (f.verdict === "part") assert.ok(all.some((x) => x[1] === 1) && (f.keptVolume > 0 || (f.keptVolume === null && f.lineVolume > 0)), at + "something stays, and has a volume");
  if (f.resolved === false) assert.ok(f.partsCounted === false && f.washedParts === null, at + "no parts are counted from samples that cannot follow the lines");
  if (f.fills) f.fills.forEach((q) => assert.ok(q.flags.length === job.segments.length && [true, false, null].indexOf(q.closes) >= 0 && [true, false, null].indexOf(q.attached) >= 0 && q.hatch > 0, at + JSON.stringify(q)));
  rep.forEach((x) => {
    assert.ok(!/NaN|Infinity|undefined|\bnull\b|\(\s*\)|  /.test(x.title + " " + x.text), at + "a hole in the text: " + x.text);
    assert.ok(/^[A-Z0-9]/.test(x.text) && !/[.!?] [a-z]/.test(x.text), at + "a sentence begins with a small letter: " + x.text);
    assert.ok(!/(^|[^\d.])0 % of/.test(x.text), at + "counts what is not there: " + x.text);
    assert.ok(!/cannot tell/.test(x.text), at + "says that it cannot tell what the verdict decides: " + x.text);
  });
  return f;
}

group("one report, one answer: the fates, the volumes and the texts of a report say what its verdict says, for a job that the samples follow and for one that they cannot follow", () => {
  const line = (y, z, p, L, n) => pathOf([[0, y, z], [L, y, z]], p, n), series = (d, L) => Array.from({ length: 12 }, (_, i) => line(i * d, 0.1, 20 + 5 * i, L, 3 + i)), dot = (x, y, z, p, n) => ({ type: "dot", line: n, at: [x, y, z], power: p, exposure: 0.1, stage: [0, 0] });
  const dots = (p, z) => { const ev = []; for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) ev.push(dot(i, j, z, p, 4)); return ev; };
  const jobs = {
    "a series of single lines": series(2, 10), "the same in a large field": series(8, 90), "one weak line": [line(0, 0.1, 25, 10, 3)], "one weak long line": [line(0, 0.1, 25, 120, 3)], "one strong long line": [line(0, 0.1, 50, 120, 3)],
    "a floating line": [line(0, 2, 50, 10, 3)], "a floating long line": [line(0, 2, 50, 120, 3)], "a line just above the threshold": [line(0, 0.1, 35.3, 10, 3)], "lines in the glass": [line(0, -2, 50, 10, 3), line(2, -2, 50, 10, 4)],
    "a line and a floating line": [line(0, 0, 50, 8, 3), line(0, 3, 50, 8, 4)], "points": dots(60, 0), "weak points": dots(20, 0), "floating points": dots(60, 3), "nothing": [],
    "a bridge": [pathOf([[0, 0, 0], [0, 0, 3], [90, 0, 3], [90, 0, 0]], 50, 3), line(20, 3, 50, 90, 4)],
    "a plate": plateOf(50, 8, 4, 0.2, 0.3), "a weak plate": plateOf(33, 8, 4, 0.2, 0.3), "an open plate": plateOf(45, 20, 5, 0.25, 0.5), "a plate half in the glass": plateOf(50, 8, 8, 0.3, 0.3, -1.2),
    "a lifted plate": plateOf(45, 8, 4, 0.25, 0.5, 2), "a lifted wide plate": plateOf(45, 40, 3, 0.4, 0.5, 2), "a wide plate of weak lines": plateOf(30, 40, 3, 0.4, 0.5), "a plate above the damage limit": plateOf(95, 8, 4, 0.3, 0.3)
  };
  const seen = {};
  for (const name of Object.keys(jobs)) {
    const job = S.plan(jobs[name], {}), rep = jobs[name].length ? reportOf(job, PAGE) : S.inspect(job, null), f = agrees(name, job, rep);
    seen[f.verdict] = (seen[f.verdict] || 0) + 1;
    if (jobs[name].length) assert.ok(Array.isArray(f.fills) && f.fills.length === (/plate/.test(name) && !/wide/.test(name) ? 1 : 0), name + ": fills " + JSON.stringify(f.fills));
  }
  assert.ok(seen.stands >= 5 && seen.part >= 5 && seen.nothing >= 10, JSON.stringify(seen));
  // lines and points far apart, one point floats: each is counted in its own measure, and the volume is that of what stays, also from samples that fall in step with the lines
  for (const L of [15, 20, 25, 30, 40]) {
    const mix = S.plan([line(-10, 0.2, 50, L, 3), line(10, 0.2, 28, L, 4), dot(L / 2, 0, 0.2, 40, 6), dot(L / 2 + 3, 0, 4, 40, 7), dot(L / 2 + 6, 0, 0.2, 4, 8)], {}), rm = reportOf(mix, PAGE), fm = agrees("lines and points, " + L + " µm", mix, rm), d = mix.dots[0], u = Math.min(1, 2 * d.at[2] / d.length);
    assert.deepStrictEqual([fm.verdict, Array.from(fm.fates), Array.from(fm.dotFates)], ["part", [1, 0], [1, 0, 0]]);
    rel(fm.keptVolume, areaOf(mix.segments[0]) + Math.PI / 6 * d.width * d.width * d.length * (2 + 3 * u - u * u * u) / 4, 0.33, L + " µm: the volume that stays");
    if (fm.resolved === false) assert.ok(/ 1 point exposure hardens without a hold and washes away \(the first at source line 7\)/.test(rm[0].text), rm[0].text);
  }
  // the fill as the picture and a lesson read it
  const f = reportOf(S.plan(jobs["an open plate"], {}), PAGE)[0].facts, q = f.fills[0];
  assert.deepStrictEqual([q.closes, q.joins, q.attached, q.hatch.toFixed(2), q.layer.toFixed(2), q.power, q.line, Array.from(q.flags).every((x) => x === 1), Object.keys(q).indexOf("flags")], [false, true, true, "0.25", "0.50", 45, 10, true, -1]);
  assert.ok(q.share > 0.45 && q.share < 0.6 && q.closesAt > 55 && q.closesAt < 63, JSON.stringify(q));
  const solid = reportOf(S.plan(jobs["a plate"], {}), PAGE)[0].facts.fills[0]; assert.deepStrictEqual([solid.closes, solid.attached, solid.closesAt], [true, true, null]);
  assert.strictEqual(reportOf(S.plan(jobs["a lifted plate"], {}), PAGE)[0].facts.fills[0].attached, false);
  // several fills: each with its own lines
  const two = [30, 50].flatMap((p, b) => plateOf(p, 4, 3, 0.2, 0.3).map((e) => { e.points = e.points.map((c) => [c[0] + 6 * b, c[1], c[2]]); e.line = 20 + b; return e; })), j2 = S.plan(two, {}), f2 = agrees("two blocks", j2, reportOf(j2, PAGE)).fills;
  assert.deepStrictEqual(f2.map((x) => [x.power, x.closes, x.attached, x.line, Array.from(x.flags).every((v, k) => v === (j2.segments[k].line === x.line ? 1 : 0))]).sort((a, b) => a[0] - b[0]), [[30, false, false, 20, true], [50, true, true, 21, true]]);
  // the distance of the samples, for a page that names it too: the number the report prints
  const wide = S.plan(jobs["one strong long line"], {}), wr = reportOf(wide, PAGE);
  assert.ok(wr[0].text.indexOf("lie " + S.lengthText(wr[0].facts.sampleAcross) + " apart") > 0 && wr.find((x) => x.code === "coarse").text.indexOf(S.lengthText(wr[0].facts.sampleHeight) + " in height") > 0, wr[0].text);
  // not judged: a job too large for a look at its lines that no fine box decides, with weak lines beside it. What the report leaves open is 2 for every line that hardens, what surely stays liquid is 0
  const big = []; for (let i = 0; i < 30100; i++) for (const z of [0.1, 0.7]) big.push(pathOf([[2 * (i % 170), Math.floor(i / 170), z], [2 * (i % 170) + 1, Math.floor(i / 170), z]], 50, z < 0.5 ? 5 : 6));
  for (let i = 0; i < 20; i++) big.push(pathOf([[400 + 3 * i, 0, 0.1], [401 + 3 * i, 0, 0.1]], 25, 9));
  const jb = S.plan(big, {}), rb = reportOf(jb, { cells: [40, 40, 4] }), fb = agrees("60 220 lines", jb, rb);
  assert.ok(fb.verdict === "unknown" && jb.segments.every((e, k) => fb.fates[k] === (e.line === 9 ? 0 : 2)), rb[0].title + ": " + rb[0].text);
  assert.ok(/harden\. What of it stays is not judged\.$/.test(rb.find((x) => x.code === "development").text), rb.find((x) => x.code === "development").text);
  return Object.keys(jobs).length + " jobs: " + JSON.stringify(seen) + "; one job of 60 220 lines not judged";
});

group("an ordinary plate gets a verdict that follows the net dose in the neck between its layers, whatever its width; what stays of it has the volume of the lines that stay", () => {
  // the lowest net dose on the way from a line in the middle of the plate to the one above it, from a needle of samples 4 nm apart
  const neck = (job, w, hatch, step) => { const n = Math.round(step / 0.004) + 1, y = hatch * Math.round(w / hatch / 2), g = S.field(job, { box: [[w / 2 - 0.02, y - 0.02, 0.1 + step], [w / 2 + 0.02, y + 0.02, 0.1 + 2 * step]], cells: [3, 3, n] }); g.addUntil(Infinity, Infinity); let low = Infinity; for (let k = 0; k < n; k++) low = Math.min(low, g.data[4 + 9 * k]); return low; };
  const rows = [];
  // (the middle ones are close to a tie, and the first one is a volume that follows its lines and misses the necks)
  for (const [p, w, n, h, l] of [[50, 20, 5, 0.5, 0.6], [50, 25, 5, 0.5, 0.6], [50, 30, 5, 0.5, 0.6], [50, 40, 5, 0.5, 0.6], [45, 30, 6, 0.5, 0.5], [55, 30, 5, 0.5, 0.65], [45, 30, 5, 0.4, 0.7], [60, 30, 4, 0.5, 0.35]]) {
    const job = S.plan(plateOf(p, w, n, h, l), {}), low = neck(job, w, h, l), rep = reportOf(job, PAGE), f = agrees(p + " %, " + w + " µm", job, rep), text = rep.find((x) => x.code === "development").text;
    const own = (fate) => job.segments.reduce((s, e, k) => s + (f.fates[k] === fate ? areaOf(e) : 0), 0);
    assert.strictEqual(f.verdict, low >= 1 ? "stands" : "part", p + " %, " + w + " µm, " + h + " × " + l + ": the neck reaches " + low.toFixed(3) + ", the report says " + rep[0].title + ": " + rep[0].text);
    assert.ok(job.segments.every((e, k) => f.fates[k] === (low >= 1 || e.line === 10 ? 1 : 0)), "the first layer stays, the others with it or not at all");
    assert.ok((f.boxes || []).length <= 4, JSON.stringify(f.boxes));
    rel(f.keptVolume, own(1), 0.3, p + " %, " + w + " µm: the volume that stays against the lines that stay");
    if (low < 1) { rel(f.washedVolume, own(0), 0.3); assert.ok(/: about [\d.]+ µm³ of it stay on the glass, and about [\d.]+ µm³ wash away\.$/.test(text), text); }
    else if (f.resolved === false) assert.ok(/ harden, and all of it stays on the glass\.$/.test(text), text);
    rows.push(w + " µm " + low.toFixed(2) + " " + f.verdict + " " + Math.round(f.keptVolume));
  }
  return rows.join("; ");
});

group("what joins a contour, a weak line or a lifted job is looked at where it happens, and the report names the cause", () => {
  // a plate with a contour, 0.2 µm outside its hatch: the pieces of the contour hold on each other exactly as the lines of the hatch do (a near miss at 45 %)
  const rim = plateOf(45, 20, 6, 0.25, 0.5, 0.1); const a = -0.2, b = 20.2;
  for (let k = 0; k < 6; k++) rim.push(pathOf([[a, a], [b, a], [b, b], [a, b], [a, a]].map((c) => [c[0], c[1], 0.1 + 0.5 * k]), 45, 30));
  rim.sort((p, q) => p.points[0][2] - q.points[0][2] || (p.line === 30 ? 0 : 1) - (q.line === 30 ? 0 : 1));       // each layer: the contour, then the hatch
  let job = S.plan(rim, {}), rep = reportOf(job, PAGE), f = agrees("a plate with a contour", job, rep);
  assert.ok(f.verdict === "stands" && job.segments.filter((e) => e.line === 30).length === 24, rep[0].title + ": " + rep[0].text);
  // weak lines and samples further apart than such a line is wide: alone they stay liquid; three of them 0.1 µm apart harden together, and hold on the glass or float
  const three = (z, d) => [0, 1, 2].map((i) => pathOf([[0, d * i, z], [100, d * i, z]], 33, 4 + i)).concat([pathOf([[0, 5, 0.1], [100, 5, 0.1]], 33, 9)]);
  const weak = (z, d) => { job = S.plan(three(z, d), {}); rep = reportOf(job, PAGE); f = agrees("weak lines", job, rep); assert.strictEqual(f.resolved, d > 0.5); return [f.verdict, Array.from(f.fates).join("")]; };
  assert.deepStrictEqual([weak(0.1, 0.1), weak(0.9, 0.1), weak(0.1, 1)], [["part", "1110"], ["nothing", "0000"], ["nothing", "0000"]]);
  assert.ok(/^Every line segment is below the threshold, and (neighbours do not add enough to harden it|together they do not reach it) either\./.test(rep[0].text) && rep[0].title === "Nothing hardens", rep[0].title + ": " + rep[0].text);
  // a job that ZOffset or the z-drive lifted: the verdict names that, and not the fill that did not close either
  const G = require(path.join(ROOT, "assets", "lab", "gwl.js"));
  const lift = (head, w) => { const r = G.run("InvertZAxis 1\n" + head + "PowerScaling 1.0\nLaserPower 40\nScanSpeed 10000\nvar $z = 0\nvar $y = 0\nfor $z = 0 to 1.01 step 0.5\n for $y = 0 to " + w + " step 0.25\n  0 $y $z\n  " + w + " $y $z\n  Write\n end\nend\n", { machine: { referencePowerMw: 50, fieldDiameter: 200, configuration: "dip-in" } });
    const j = S.plan(r.events, { objective: "63x-dill" }), q = reportOf(j, PAGE); agrees(head + w, j, q); assert.strictEqual(q[0].title, "Nothing stays"); return q[0].text; };
  for (const w of [6, 40]) {
    assert.ok(/ZOffset 3 puts z = 0 of this job 3\.00 µm above the surface of the glass/.test(lift("ZOffset 3\n", w)) && !/fill did not close/.test(lift("ZOffset 3\n", w)), lift("ZOffset 3\n", w));
    assert.ok(/The z-drive \(AddZDrivePosition\) had moved the focus 3\.00 µm away from the glass before the lowest line was written\./.test(lift("AddZDrivePosition 3\n", w)), lift("AddZDrivePosition 3\n", w));
  }
  // exactly a third of a job in the glass is a start like any other, also when the sum of many lengths misses the third in the last digit
  const disc = []; for (let k = 0; k < 12; k++) for (let j = 0; j < 32; j++) { const y = -3.875 + 0.25 * j, c = Math.sqrt(16 - y * y); disc.push(pathOf([[-c, y, -2 + 0.5 * k], [c, y, -2 + 0.5 * k]], 60, 5 + k)); }
  const third = S.plan(disc, {}); assert.ok(Math.abs(third.glass.lengthShare - 1 / 3) < 1e-9 && third.glass.kind === "start" && third.findings.some((x) => x.code === "glass-start"), JSON.stringify(third.glass));
  // the feet of two posts a little below the surface are a start (2 % of the path, though two of the five pieces); lines that the z-drive leads into the glass are a warning whose title fits the amount
  const posts = S.plan([pathOf([[0, 0, -0.5], [0, 0, 2]], 50, 3), pathOf([[5, 0, -0.5], [5, 0, 2]], 50, 4), pathOf([[0, 0, 2], [5, 0, 2]], 50, 5)], {}), pr = reportOf(posts);
  assert.ok(posts.glass.share === 0.4 && posts.glass.lengthShare < 0.1 && pr[0].facts.verdict === "stands" && pr.some((x) => x.title === "First layers in the glass" && x.level === "note") && !pr.some((x) => /large part/.test(x.title)), JSON.stringify(pr.map((x) => [x.level, x.title])));
  const driven = (n) => { const ev = []; for (let i = 0; i < 10; i++) ev.push(pathOf([[0, i, 0], [10, i, 0]], 50, 5)); ev.push({ type: "zdrive", line: 6, by: -3, to: -3, seconds: 0.01 }); for (let i = 0; i < n; i++) ev.push(pathOf([[0, i, 0], [10, i, 0]], 50, 7)); const j = S.plan(ev, { applyZDrive: true }), x = j.findings.find((q) => /-in-glass$/.test(q.code)); return [j.glass.kind, reportOf(j).find((q) => q.code === x.code).title]; };
  assert.deepStrictEqual([driven(1), driven(7), driven(20)], [["part", "A part of the job is in the glass"], ["part", "A large part of the job is in the glass"], ["most", "Most of the job is in the glass"]]);
  return "a contour of 24 pieces stays; weak lines alone, together and lifted; ZOffset and z-drive named; a third is a start";
});

group("small words of the report: every sentence of the verdict begins with a capital, what all stays is not counted twice, and a page can print a volume as the report does", () => {
  // a block written above the damage limit: nearly all of it, but not all, was hardened by such passes
  const block = []; for (let k = 0; k < 4; k++) for (let i = 0; i <= 15; i++) block.push(pathOf([[-1.5, 0.2 * i, 0.2 + 0.3 * k], [1.5, 0.2 * i, 0.2 + 0.3 * k]], 100, 5, 1000));
  let rep = reportOf(S.plan(block, {}));
  assert.ok(rep[0].title === "The print stands, with damage" && / (More than 99|\d\d) % of it was written above the damage limit\.$/.test(rep[0].text), rep[0].text);
  rep.forEach((x) => assert.ok(!/[.!?] [a-z]/.test(x.text), x.text));
  // upright lines, some too weak: a part of what was written hardened, and all of that stays
  const posts = []; for (let i = 0; i < 5; i++) for (let k = 0; k < 4; k++) posts.push(pathOf([[8 * i, 8 * k, 0], [8 * i, 8 * k, 5]], 30 + 8 * i, 5, [2000, 6000, 18000, 54000][k]));
  rep = reportOf(S.plan(posts, {}), { maxCells: 1200000, maxSide: 400 });
  const dev = rep.find((x) => x.code === "development").text, f = rep[0].facts;
  assert.ok(f.verdict === "part" && f.keptVolume > 0 && !(f.washedVolume > 0) && / harden, and all of it stays on the glass\.$/.test(dev), dev);
  // the figures of a volume, in one place for the report, the numbers and the picture
  assert.deepStrictEqual([1344.4, 112.4, 37.26, 1.244, 0.0042, 3.2e-5].map((v) => S.volumeText(v)), ["1344 µm³", "112 µm³", "37.3 µm³", "1.24 µm³", "0.0042 µm³", "3.2 × 10⁻⁵ µm³"]);
  assert.deepStrictEqual([1344.4, 112.4, 37.26, 1.244, 0.126, 0.0042].map((v) => S.volumeText(v, true)), ["1300 µm³", "110 µm³", "37 µm³", "1.2 µm³", "0.13 µm³", "0.0042 µm³"]);
  assert.ok(dev.indexOf("about " + S.volumeText(f.keptVolume, true) + " harden") > 0, dev);
  return rep[0].text.slice(0, 80);
});

console.log(passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
