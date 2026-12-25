// node tools/lab/test-export.js             tests of the files for a real machine (assets/lab/export.js)
// node tools/lab/test-export.js --quick     without the runs of the whole simulator (sections 9 and 10, in part)
//
// The files are read here by a reader of this test's own (read(), below). It knows nothing of gwl.js or export.js: it takes a
// print file as plain statements, adds up the stage and the z-drive, and turns the whole by half a turn about y when
// InvertZAxis is not the value the objective needs. So a mistake that the interpreter and the writer share would show.
//
//  1. every lesson and every example, with both z settings: the proof holds, and this reader finds the same part
//  2. jobs of our own, worked out by hand: loops, offsets, z-drive, four columns, points, text, include, stage, piezo
//  3. no mirror image: a helix keeps its hand, a letter F its arms, with both settings and for a job written for InvertZAxis 0
//  4. the dose test: seven copies, their powers, their bars, their distance
//  5. the ladder, and that it measures what the calibration box asks for
//  6. the form of a file: ASCII, CR LF, one statement a line, the header, the names
//  7. the script and the .zip (opened by python and by unzip)
//  8. what is refused, the checks, and a writer that is wrong on purpose
//  9. what a person at a machine would trip over: the lens, the names, the bars, the visitor's own numbers, the advice
// 10. the simulator judges the print file as it judges the job
// Final line: "N passed, 0 failed".
"use strict";
const fs = require("fs"), path = require("path"), os = require("os"), { spawnSync } = require("child_process");
const at = (f) => path.resolve(__dirname, "..", "..", "assets", "lab", f);
const X = require(at("export.js")), G = require(at("gwl.js")), Sim = require(at("sim.js")), L = require(at("lessons.js"));

let passed = 0, failed = 0;
function ok(cond, name, extra) {
  if (cond) passed++; else failed++;
  console.log((cond ? "ok      " : "FAILED  ") + name + (extra === undefined ? "" : "   " + (typeof extra === "string" ? extra : JSON.stringify(extra))));
}
const near = (a, b, tol) => Math.abs(a - b) <= (tol === undefined ? 1e-6 : tol);
const quick = process.argv.includes("--quick");

/* ---- a reader of print files, from the public descriptions of the commands alone ---- */
const KNOWN = /^(InvertZAxis|GalvoScanMode|PiezoScanMode|ContinuousMode|PulsedMode|PiezoSettlingTime|GalvoAcceleration|StageVelocity|XOffset|YOffset|ZOffset|PowerScaling|PowerValuesOn|PowerValuesOff|LineNumber|LaserPower|ScanSpeed|ExposureTime|FindInterfaceAt|AddZDrivePosition|MoveStageX|MoveStageY|MessageOut|Write|Wait|Pause)$/;
function read(text, native) {
  // toward: how far (µm) the lens goes towards the glass past the place where it stands when the focus is on the glass: by a
  // FindInterfaceAt value before the glass is looked for (the piezo stands at 0 before), and by points and drive after it
  const out = { list: [], finds: [], marks: [], errors: [], commands: {}, header: [], z: [Infinity, -Infinity], drives: [], moves: [], toward: 0 };
  const s = { inv: null, mode: null, dots: false, p: null, v: null, ms: null, four: null, sx: 0, sy: 0, drive: 0, glass: null };
  let pts = [], wrote = false;
  text.split("\r\n").forEach((l, i) => {
    const bad = (why) => out.errors.push("line " + (i + 1) + ": " + why + ": " + l);
    if (l === "" || l[0] === "%") { const m = /^% ---- (.*)$/.exec(l); if (m) out.marks.push({ text: m[1], n: out.list.length }); return; }
    if (/^-?[\d.]/.test(l)) {
      const v = l.split(" ").map(Number);
      if (v.some((q) => !isFinite(q)) || v.length !== (s.four ? 4 : 3)) return bad("not " + (s.four ? 4 : 3) + " numbers");
      if (s.mode === null || s.glass === null || s.inv === null) bad("a point before the header is complete");
      out.z = [Math.min(out.z[0], v[2]), Math.max(out.z[1], v[2])];
      return pts.push(v);
    }
    const w = l.split(" "), c = w[0], v = Number(w[1]);
    if (!KNOWN.test(c)) return bad("unknown command");
    out.commands[c] = (out.commands[c] || 0) + 1;
    if (!wrote && !pts.length) out.header.push(l);
    if (pts.length && c !== "Write") bad("a command between points");
    if (c === "InvertZAxis") { if (s.inv !== null) bad("said twice"); s.inv = v; }
    else if (c === "GalvoScanMode" || c === "PiezoScanMode") { if (s.mode) bad("the scan mode changes"); s.mode = c; }
    else if (c === "ContinuousMode") s.dots = false; else if (c === "PulsedMode") s.dots = true;
    else if (c === "LaserPower") { if (!(v >= 0 && v <= 100)) bad("power"); s.p = v; }
    else if (c === "ScanSpeed") s.v = v; else if (c === "ExposureTime") s.ms = v;
    else if (c === "PowerValuesOn") s.four = true; else if (c === "PowerValuesOff") s.four = false;
    else if (c === "PowerScaling") { if (w[1] !== "1.0") bad("PowerScaling"); }
    else if (/Offset$|^LineNumber$/.test(c)) { if (v !== (c === "LineNumber" ? 1 : 0)) bad("a value that shifts the job"); }
    else if (c === "MoveStageX") { s.sx += v; out.moves.push(l); } else if (c === "MoveStageY") { s.sy += v; out.moves.push(l); }
    else if (c === "AddZDrivePosition") { s.drive += v; out.drives.push(v); }
    else if (c === "FindInterfaceAt") { if (v < 0) bad("negative"); s.glass = v; s.drive = 0; out.finds.push({ n: out.list.length, x: s.inv === native ? s.sx : -s.sx, y: s.sy, v }); out.toward = Math.max(out.toward, s.inv === native ? 0 : v); }
    else if (c === "Write") {
      wrote = true;
      if (!pts.length) return bad("a Write without a point");
      if (!s.dots && pts.length < 2) bad("a stroke of one point");
      const turn = s.inv !== native, piezo = s.mode === "PiezoScanMode";
      const place = (q) => { const r = [s.sx + q[0], s.sy + q[1], q[2] + s.drive - s.glass]; return turn ? [piezo ? 300 - q[0] - s.sx : -r[0], r[1], -r[2]] : r; };
      pts.forEach((q) => { out.toward = Math.max(out.toward, -place(q)[2]); });
      if (s.dots) pts.forEach((q) => out.list.push({ p: [place(q)], w: [s.p], ms: s.ms, raw: [q] }));
      else out.list.push({ p: pts.map(place), w: pts.map((q) => (s.four ? q[3] : s.p)), v: s.v, raw: pts });
      pts = [];
    }
  });
  if (pts.length) out.errors.push("points without a Write at the end");
  if (s.four) out.errors.push("PowerValuesOn is left on");
  return out;
}
// may z stand like this? With the setting the objective needs between 0 and 300 (the piezo); with the other one it may count
// below 0. And on a dip-in machine (native 1) nothing takes the lens more than 5 µm towards the glass.
function zBad(r, z, native) {
  const range = z === native ? r.z[0] < 0 || r.z[1] > 300 : r.z[0] < -300 || r.z[1] > 300;
  return range ? "z of the file " + r.z : native === 1 && r.toward > 5 ? "the lens goes " + r.toward + " µm towards the glass" : "";
}
// how far two readings are apart: "" when they are the same (2 nm), else what differs
function differ(a, b, tol) {
  if (a.length !== b.length) return a.length + " strokes against " + b.length;
  for (let i = 0; i < a.length; i++) {
    if (a[i].p.length !== b[i].p.length) return "stroke " + i + ": " + a[i].p.length + " points against " + b[i].p.length;
    for (let j = 0; j < a[i].p.length; j++) {
      if (Math.hypot(...a[i].p[j].map((q, k) => q - b[i].p[j][k])) > (tol || 0.002)) return "stroke " + i + " point " + j + ": " + a[i].p[j] + " against " + b[i].p[j];
      if (Math.abs(a[i].w[j] - b[i].w[j]) > 0.0011) return "stroke " + i + ": power " + a[i].w[j] + " against " + b[i].w[j];
    }
    if (Math.abs((a[i].v || 0) - (b[i].v || 0)) > 0.00051 || Math.abs((a[i].ms || 0) - (b[i].ms || 0)) > 0.00051) return "stroke " + i + ": speed or time";
  }
  return "";
}
// the exposures of a run of the lab as the reader gives them, for a job written for the InvertZAxis value its objective needs
function ofLab(events) {
  const out = [];
  events.forEach((e) => {
    if (e.type === "path" && [].concat(e.power).some((w) => w > 0) && e.points.some((p) => Math.hypot(...p.map((q, k) => q - e.points[0][k])) > 0.0015))
      out.push({ p: e.points.map((p) => [p[0] + e.stage[0], p[1] + e.stage[1], p[2]]), w: e.points.map((p, i) => (typeof e.power === "number" ? e.power : e.power[i])), v: e.speed });
    if (e.type === "dot" && e.power > 0) out.push({ p: [[e.at[0] + e.stage[0], e.at[1] + e.stage[1], e.at[2]]], w: [e.power], ms: e.exposure });
  });
  return out;
}
const DIP = { objective: "63x-dill", resist: "ip-dip" }, OIL = { objective: "63x", resist: "ip-dip" }, BIG = { objective: "25x", resist: "ip-s" };
function job(script, m, more) {
  m = m || DIP;
  const o = Sim.objectives[m.objective];
  const result = G.run(script, { files: (more || {}).files, lenient: true, machine: { referencePowerMw: 50, fieldDiameter: o.field, configuration: o.immersion === "oil" ? "oil" : "dip-in" } });
  return Object.assign({ result, job: Sim.plan(result.events, m), report: null, script, name: "job" }, m, more || {});
}
const HEAD = "InvertZAxis 1\nGalvoScanMode\nContinuousMode\nLaserPower 50\nScanSpeed 10000\nFindInterfaceAt 0.5\n";
const HEAD0 = HEAD.replace("InvertZAxis 1", "InvertZAxis 0");

const plainText = (t) => t.replace(/\r\n% +/g, " ");
const PLAIN0 = HEAD + "0 0 0.5\n1 0 0.5\nWrite\n";

/* ---------------------------------------------------------------- 1 the lessons and the examples */
const TRY = L.lessons.map((l) => ({ id: l.id, script: l.solution, m: l.machine })).concat(L.examples.map((e) => ({ id: "example " + e.id, script: e.script, m: { objective: e.objective, resist: e.resist } })));
let nFiles = 0, wrong = [], worst = 0;
TRY.forEach((t) => {
  const c = job(t.script, { objective: t.m.objective, resist: t.m.resist }, { name: t.id }), truth = ofLab(c.result.events), native = Sim.objectives[t.m.objective].immersion === "oil" ? 0 : 1;
  [0, 1].forEach((z) => ["print", "series"].forEach((kind) => {
    const f = X[kind](c, { invertZ: z }); nFiles++;
    if (!f.ok || !f.proof.same) { wrong.push(t.id + " " + kind + " " + z + ": " + f.why); return; }
    worst = Math.max(worst, f.proof.worst);
    const r = read(f.text, native);
    if (r.errors.length) wrong.push(t.id + " " + kind + " " + z + ": " + r.errors[0]);
    if (zBad(r, z, native)) wrong.push(t.id + " " + kind + " " + z + ": " + zBad(r, z, native));
    if (kind === "print") { const d = differ(truth, r.list); if (d) wrong.push(t.id + " print " + z + ": " + d); }
  }));
});
ok(!wrong.length, TRY.length + " lessons and examples, print file and dose test, InvertZAxis 0 and 1: " + nFiles + " files are the same part for the proof and for the reader of this test", wrong.slice(0, 5).join(" | ") || "largest distance " + worst + " nm");
ok(worst > 0 && worst <= 2, "the places are kept within 2 nm", worst + " nm");

/* ---------------------------------------------------------------- 2 jobs worked out by hand */
// expected: strokes [[x, y, height above the glass], ..], power(s), speed or { ms }
function hand(name, script, expected, m, more, zs) {
  const c = job(script, m, more), native = c.objective === "63x" ? 0 : 1, want = expected.map((e) => ({ p: e[0], w: e[0].map((q, i) => (Array.isArray(e[1]) ? e[1][i] : e[1])), v: typeof e[2] === "number" ? e[2] : undefined, ms: e[2] && e[2].ms }));
  const res = (zs || [1, 0]).map((z) => {
    const f = X.print(c, { invertZ: z });
    if (!f.ok) return f.why;
    const r = read(f.text, native);
    return r.errors[0] || differ(want, r.list) || zBad(r, z, native);
  });
  ok(res.every((q) => q === ""), name, res.filter(Boolean).join(" | ") || undefined);
  return c;
}
hand("a plain line: FindInterfaceAt 0.5 puts z = 0.5 on the glass", HEAD + "-5 1 0.5\n5 2 0.8\nWrite\n", [[[[-5, 1, 0], [5, 2, 0.3]], 50, 10000]]);
hand("loop, variable, offsets, PowerScaling", HEAD + "var $h = 0.5\nXOffset 10\nYOffset -2\nAddZOffset 1\nPowerScaling 0.5\nfor $i = 1 to 3\n0 $i $h\n1 $i $h\nWrite\nend\n",
  [1, 2, 3].map((i) => [[[10, i - 2, 1], [11, i - 2, 1]], 25, 10000]));
hand("z-drive steps: +2 lifts by 2, and FindInterfaceAt ends them", HEAD + "0 0 0.5\n1 0 0.5\nWrite\nAddZDrivePosition 2\n0 0 0.5\n1 0 0.5\nWrite\nAddZDrivePosition 1.5\n0 0 0.5\n1 0 0.5\nWrite\nMoveStageX 40\nFindInterfaceAt 0.5\n0 0 0.5\n1 0 0.5\nWrite\n",
  [[[[0, 0, 0], [1, 0, 0]], 50, 10000], [[[0, 0, 2], [1, 0, 2]], 50, 10000], [[[0, 0, 3.5], [1, 0, 3.5]], 50, 10000], [[[40, 0, 0], [41, 0, 0]], 50, 10000]]);
hand("four columns where the power changes, three where it does not", HEAD + "PowerValuesOn\n0 0 0.5 30\n1 0 0.5 40\n2 0 0.5 0\nWrite\n0 1 0.5 35\n1 1 0.5 35\nWrite\nPowerValuesOff\n0 2 0.5\n1 2 0.5\nWrite\n",
  [[[[0, 0, 0], [1, 0, 0], [2, 0, 0]], [30, 40, 0], 10000], [[[0, 1, 0], [1, 1, 0]], 35, 10000], [[[0, 2, 0], [1, 2, 0]], 50, 10000]]);
hand("PulsedMode: points with their own times and powers", HEAD + "PulsedMode\nExposureTime 5\n1 2 0.7\nWrite\nLaserPower 60\nExposureTime 0.1\n2 2 0.7\nWrite\nContinuousMode\n0 0 0.5\n1 0 0.5\nWrite\n",
  [[[[1, 2, 0.2]], 50, { ms: 5 }], [[[2, 2, 0.2]], 60, { ms: 0.1 }], [[[0, 0, 0], [1, 0, 0]], 60, 10000]]);
hand("include, with an offset and a local loop", HEAD + "XOffset 3\ninclude part.gwl\nXOffset 0\ninclude part.gwl\n", [[[[3, 0, 0], [4, 0, 0]], 50, 10000], [[[0, 0, 0], [1, 0, 0]], 50, 10000]], DIP, { files: { "part.gwl": "0 0 0.5\n1 0 0.5\nWrite\n" } });
hand("stage moves there and back, StageGoto and CenterStage", HEAD + "MoveStageX 30\nMoveStageY -20\nFindInterfaceAt 0.5\n0 0 0.5\n1 0 0.5\nWrite\nMoveStageX -90.0004\nFindInterfaceAt 0.5\n0 0 0.5\n1 0 0.5\nWrite\nCenterStage\nFindInterfaceAt 0.5\n0 0 0.5\n1 0 0.5\nWrite\n",
  [[[[30, -20, 0], [31, -20, 0]], 50, 10000], [[[-60, -20, 0], [-59, -20, 0]], 50, 10000], [[[0, 0, 0], [1, 0, 0]], 50, 10000]]);
ok(/less than 1\.5 um/.test(X.print(job(PLAIN0 + "MoveStageX 30\nFindInterfaceAt 0.5\n0 0 0.5\n1 0 0.5\nWrite\n"), {}).text.replace(/\r\n% +/g, " ")) && !/repeatability/.test(X.print(job(PLAIN0), {}).text), "a job that moves the stage says how well the stage comes back, another does not");
hand("several powers and speeds, lines at power 0 left out", HEAD + "0 0 0.5\n1 0 0.5\nWrite\nLaserPower 0\n1 0 0.5\n5 5 0.5\nWrite\nLaserPower 33.3\nScanSpeed 5000\n5 5 0.5\n6 5 0.5\nWrite\n", [[[[0, 0, 0], [1, 0, 0]], 50, 10000], [[[5, 5, 0], [6, 5, 0]], 33.3, 5000]]);
hand("a job that starts below 0 (z = -0.4 with FindInterfaceAt 0) keeps its depth", HEAD.replace("At 0.5", "At 0") + "0 0 -0.4\n1 0 -0.4\nWrite\n", [[[[0, 0, -0.4], [1, 0, -0.4]], 50, 10000]]);
hand("three lines for one (LineNumber) are written out", HEAD + "LineNumber 3\nLineDistance 200\n0 0 0.5\n10 0 0.5\nWrite\n", [-0.2, 0, 0.2].map((y) => [[[0, y, 0], [10, y, 0]], 50, 10000]));
hand("oil immersion: InvertZAxis 0 fits, and 1 gives the same part", HEAD0 + "-5 1 0.5\n5 2 1.5\nWrite\n", [[[[-5, 1, 0], [5, 2, 1]], 50, 10000]], OIL);
hand("PiezoScanMode: x counts from the corner of the piezo, the other setting takes 300 - x", HEAD.replace("GalvoScanMode", "PiezoScanMode").replace("10000", "100") + "100 50 0.5\n110 50 0.7\nWrite\n", [[[[100, 50, 0], [110, 50, 0.2]], 50, 100]]);
hand("a real way to build with InvertZAxis 0: every layer at z = 0, ZOffset 1.5 into the glass, the drive steps -0.5; x is turned as the machine turns it",
  HEAD0.replace("At 0.5", "At 0") + "ZOffset 1.5\nfor $i = 1 to 5\n0 $i 0\n4 $i 0\nWrite\nAddZDrivePosition -0.5\nend\nAddZDrivePosition 2.5\n", [1, 2, 3, 4, 5].map((i) => [[[0, i, -1.5 + 0.5 * (i - 1)], [-4, i, -1.5 + 0.5 * (i - 1)]], 50, 10000]));
hand("a job that builds with negative z: InvertZAxis 0, FindInterfaceAt -0.5 and z from 0 down to -5 (the lab keeps the negative value there); the files write FindInterfaceAt 0 and no negative value", HEAD0.replace("At 0.5", "At -0.5") + "0 0 0\n2 0 0\nWrite\n0 0 -5\n2 0 -5\nWrite\n", [[[[0, 0, -0.5], [-2, 0, -0.5]], 50, 10000], [[[0, 0, 4.5], [-2, 0, 4.5]], 50, 10000]]);
{
  const c = job(HEAD0.replace("At 0.5", "At 0") + "ZOffset 1.5\nfor $i = 1 to 3\n0 $i 0\n4 $i 0\nWrite\nAddZDrivePosition -0.5\nend\nAddZDrivePosition 1.5\n"), t = X.print(c, { invertZ: 0 }).text, u = X.print(c, { invertZ: 1 }).text;
  ok(/FindInterfaceAt 0\r\n0 1 1\.5\r\n4 1 1\.5\r\nWrite\r\nAddZDrivePosition -0\.5\r\n0 2 1\.5/.test(t), "  written for its own setting it keeps its numbers: x 4, z 1.5, AddZDrivePosition -0.5");
  ok(/FindInterfaceAt 1\.5\r\n0 1 0\r\n-4 1 0\r\nWrite\r\nAddZDrivePosition 0\.5\r\n0 2 0/.test(u), "  for InvertZAxis 1: x -4, z 0 with FindInterfaceAt 1.5, AddZDrivePosition 0.5");
  ok((t.match(/^AddZDrivePosition/gm) || []).length === 2, "  the last step of the drive, with nothing behind it, is left out", (t.match(/^AddZDrivePosition.*$/gm) || []).join(","));
  ok(X.defaults({ objective: "63x-dill", resist: "ip-dip", job: c.result }).invertZ === 0 && X.defaults({ objective: "63x-dill" }).invertZ === 1 && X.defaults({ objective: "63x" }).invertZ === 0, "the setting that is taken: what the job says, else 1 for dip-in and 0 for oil");
}
{
  const c = job(HEAD + "0 0 0.5\n1 0 10.5\nWrite\nMoveStageX 30\nFindInterfaceAt 0.5\nAddZDrivePosition 3\n0 0 0.5\n1 0 0.5\nWrite\n"), t = X.print(c, { invertZ: 0 }).text, k = t.slice(t.indexOf("FindInterfaceAt"));
  ok(k.replace(/\r\n/g, "|") === "FindInterfaceAt 0|0 0 0|-1 0 -10|Write|MoveStageX -30|FindInterfaceAt 0|AddZDrivePosition -3|0 0 0|-1 0 0|Write|", "InvertZAxis 0, by hand: FindInterfaceAt 0 and z = -height, x, MoveStageX and the drive with the other sign", k.replace(/\r\n/g, "|"));
  ok(/goes below 0/.test(plainText(t)), "  and the file says that z goes below 0");
  const n = X.print(c, { invertZ: 0, zBelowZero: false }).text;
  ok(/FindInterfaceAt 10\r\n0 0 10\r\n-1 0 0\r\n/.test(n) && /closer to the glass/.test(plainText(n)), "  zBelowZero false: z = 10 - height with FindInterfaceAt 10, and a remark about the lens");
}
{
  const s = HEAD + "PiezoSettlingTime 20\nGalvoAcceleration 2\nMoveStageX 10\nWait 0.5\n0 0 0.5\n1 0 0.5\nWrite\nStageVelocity 100\nPause\n0 1 0.5\n1 1 0.5\nWrite\nMoveStageX -10\n", t = X.print(job(s), {}).text;
  ok(/PiezoSettlingTime 20\r\nGalvoAcceleration 2\r\nStageVelocity 200/.test(t) && /Write\r\nStageVelocity 100\r\nPause\r\n/.test(t) && /Wait 0\.5/.test(t), "settling time, acceleration, stage speed, Wait and Pause of the job are kept");
  ok((t.match(/MoveStageX/g) || []).length === 1, "a stage move with nothing behind it is left out");
}

{
  // 400 random jobs, half of them written for the InvertZAxis value that does not fit their objective: there x is turned, as the machine turns it
  let seed = 20261225, made = 0; const wrong = [], rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, int = (a, b) => a + Math.floor(rnd() * (b - a + 1)), f = (a, b) => (a + rnd() * (b - a)).toFixed(int(0, 5));
  for (let k = 0; k < 400; k++) {
    const m = [DIP, OIL, BIG][int(0, 2)], native = m === OIL ? 0 : 1, inv = int(0, 1), minus = inv === native ? "" : "-", find = () => "FindInterfaceAt " + f(0, 2) + "\n";
    let s = "InvertZAxis " + inv + "\nGalvoScanMode\nContinuousMode\nLaserPower " + f(5, 90) + "\nScanSpeed " + int(1000, 60000) + "\n" + (rnd() < 0.8 ? find() : "");
    for (let i = int(2, 12); i > 0; i--) {
      const q = rnd(), four = rnd() < 0.2;
      if (q < 0.5) { for (let j = int(2, 6); j > 0; j--) s += f(-40, 40) + " " + f(-40, 40) + " " + minus + f(0, 20) + (four ? " " + f(0, 90) : "") + "\n"; s += "Write\n"; }
      else if (q < 0.6) s += "MoveStage" + "XY"[int(0, 1)] + " " + f(-200, 200) + "\n" + (rnd() < 0.8 ? find() : "");
      else if (q < 0.68) s += "AddZDrivePosition " + minus + f(0, 9) + "\n"; else if (q < 0.74) s += "LaserPower " + f(1, 90) + "\n"; else if (q < 0.8) s += "XYZ"[int(0, 1)] + "Offset " + f(-5, 5) + "\n";
      else if (q < 0.86) s += "PulsedMode\nExposureTime " + f(1, 9) + "\n" + f(-9, 9) + " " + f(-9, 9) + " " + minus + f(0, 9) + "\nWrite\nContinuousMode\n"; else if (q < 0.92) s += "LineNumber " + int(1, 3) + "\nLineDistance 200\n"; else s += "ZOffset " + minus + f(0, 5) + "\n";
    }
    const c = job(s, m), truth = ofLab(c.result.events);
    if (!truth.length) continue;
    if (inv !== native && !X.labTurnsX) truth.forEach((e) => e.p.forEach((p) => { p[0] = -p[0]; }));
    [0, 1].forEach((z) => { const g = X.print(c, { invertZ: z }), r = g.ok ? read(g.text, native) : null, d = g.ok ? r.errors[0] || differ(truth, r.list) || zBad(r, z, native) : g.why; made++; if (d) wrong.push(d); });
  }
  ok(made > 700 && !wrong.length, made + " files of 400 random jobs (stage, drive, offsets, points, four columns, both settings of the job and of the file) are the same part for the reader of this test", wrong.slice(0, 3).join(" | ") || undefined);
}

/* ---------------------------------------------------------------- 3 no mirror image */
// the sum of the triple products of the steps of a curve: above 0 for a right-handed one
function hand3(p) { let h = 0; for (let i = 3; i < p.length; i++) { const d = [1, 2, 3].map((k) => p[i - 3 + k].map((q, n) => q - p[i - 4 + k][n])), [a, b, c] = d; h += (a[1] * b[2] - a[2] * b[1]) * c[0] + (a[2] * b[0] - a[0] * b[2]) * c[1] + (a[0] * b[1] - a[1] * b[0]) * c[2]; } return h; }
{
  const HELIX = "for $a = 0 to 12.5 step 0.25\nset $x = 5 * cos($a)\nset $y = 5 * sin($a)\nset $z = 0.5 + $a * 0.6\n$x $y $z\nend\nWrite\n", pre = "var $x = 0\nvar $y = 0\nvar $z = 0\n";
  const c = job(HEAD + pre + HELIX), n = read(X.print(c, { invertZ: 1 }).text, 1).list[0].p, t = read(X.print(c, { invertZ: 0 }).text, 1).list[0].p;
  ok(c.result.ok && hand3(ofLab(c.result.events)[0].p) > 0 && hand3(n) > 0 && hand3(t) > 0, "a right-handed helix stays right-handed with InvertZAxis 1 and 0", [hand3(n), hand3(t)].map((q) => +q.toFixed(4)));
  // the raw numbers of the two files are half a turn apart, and that turn is no mirror
  const raw = (z) => { const g = read(X.print(c, { invertZ: z }).text, 1).list[0].raw; return hand3(g); };
  ok(raw(1) > 0 && raw(0) > 0, "the numbers of both files have the same hand (x and z change sign together; z alone would turn it round)");
  // the same script written for InvertZAxis 0: the machine turns x and z, so what it prints has the hand of the numbers, not of the lab's picture
  const w = job((HEAD0 + pre + HELIX).replace("0.5 + $a * 0.6", "9 - $a * 0.6").replace("At 0.5", "At 9")), a = read(X.print(w, { invertZ: 0 }).text, 1).list[0], b = read(X.print(w, { invertZ: 1 }).text, 1).list[0];
  const plain = []; for (let q = 0; q <= 12.5; q += 0.25) plain.push([5 * Math.cos(q), 5 * Math.sin(q), 9 - q * 0.6]);
  ok(Math.sign(hand3(plain)) === Math.sign(hand3(a.p)) && !differ([a], [b]) && a.raw.every((q, i) => Math.hypot(...q.map((v, k) => v - plain[i][k])) < 0.002), "a helix written for InvertZAxis 0 is saved with its own numbers, and the file for 1 is the same part");
  const chk = X.check(w, { invertZ: 0 });
  ok(X.labTurnsX || (chk.some((q) => q.id === "mirror") && /mirror image/.test(X.print(w, { invertZ: 0 }).text)), "  the visitor is told that the lab's picture of such a job is the mirror image");
}
{
  const F = "0 0 0.5\n0 10 0.5\n6 10 0.5\nWrite\n0 5 0.5\n4 5 0.5\nWrite\n", c = job(HEAD + F);
  [1, 0].forEach((z) => { const f = X.print(c, { invertZ: z }), r = read(f.text, 1).list; ok(near(r[0].p[2][0], 6, 0.002) && near(r[0].p[2][1], 10, 0.002) && near(r[1].p[1][0], 4, 0.002), "a letter F keeps its arms to the right: InvertZAxis " + z); });
  const t = job(HEAD + "TextFontSize 8\nTextLaserPower 45\nTextScanSpeed 9000\nTextPositionX -10\nTextPositionZ 0.5\nWriteText \"FR7\"\n"), d = [1, 0].map((z) => read(X.print(t, { invertZ: z }).text, 1)), truth = ofLab(t.result.events);
  ok(truth.length > 3 && !differ(truth, d[0].list) && !differ(truth, d[1].list) && d[0].list[0].w[0] === 45 && d[0].list[0].v === 9000, "WriteText is written out as strokes, at its own power and speed, readable with both settings", truth.length + " strokes");
}

/* ---------------------------------------------------------------- 4 the dose test */
const PART = HEAD + "for $k = 0 to 2\nset $z = 0.2 + $k * 0.3\nfor $i = 0 to 5\nset $y = $i * 0.4\n0 $y $z\n8 $y $z\nWrite\nend\nend\nLaserPower 40\n0 0 1.1\n8 2 1.1\nWrite\n", PRE = "var $z = 0\nvar $y = 0\n";
function copies(f, native) {          // the strokes of each copy, bars and part apart, by the remarks of the file
  const r = read(f.text, native), out = [], cuts = r.marks.filter((m) => /^copy/.test(m.text));
  cuts.forEach((m, i) => out.push({ text: m.text, all: r.list.slice(m.n, i + 1 < cuts.length ? cuts[i + 1].n : r.list.length), finds: r.finds.filter((q) => q.n >= m.n && (i + 1 >= cuts.length || q.n < cuts[i + 1].n)) }));
  return { r, copies: out };
}
[1, 0].forEach((z) => {
  const c = job(PRE + PART), f = X.series(c, { invertZ: z }), truth = ofLab(c.result.events), q = copies(f, 1), bad = [];
  ok(f.ok && f.marks.length === 7 && f.stats.copies === 7 && q.copies.length === 7, "dose test, InvertZAxis " + z + ": seven copies", f.marks.map((m) => m.power).join(", ") + (f.why || ""));
  ok(JSON.stringify(f.marks.map((m) => m.power)) === "[35,40,45,50,55,60,65]" && f.marks.every((m, i) => m.n === i + 1 && m.speed === 10000), "  the powers go up around the one of the job (50)");
  let last = -Infinity;
  q.copies.forEach((k, i) => {
    const bars = k.all.slice(0, 6 * (i + 1)), part = k.all.slice(6 * (i + 1)), x0 = i * f.pitch[0], g = f.marks[i].power / 50;
    const want = truth.map((e) => ({ p: e.p.map((p) => [p[0] + x0, p[1], p[2]]), w: e.w.map((w) => w * g), v: e.v }));
    const d = differ(want, part); if (d) bad.push("copy " + (i + 1) + ": " + d);
    const xs = new Set(bars.map((b) => Math.round((b.p[0][0]) * 2) + "|" + Math.round(b.p[0][1])));
    if (bars.length !== 6 * (i + 1) || new Set(bars.map((b) => b.w[0])).size !== 1) bad.push("bars of copy " + (i + 1));
    if (Math.min(...bars.flatMap((b) => b.p.map((p) => p[2]))) > -0.29 || Math.max(...bars.flatMap((b) => b.p.map((p) => p[1]))) > -4) bad.push("bars: place " + xs.size);
    if (!k.finds.length || k.finds[0].n > q.r.marks.filter((m) => /^copy/.test(m.text))[i].n) bad.push("the glass is not looked for before copy " + (i + 1));
    // the place where the glass is looked for is clear of every copy before, and so is the copy itself
    const x = k.all.flatMap((e) => e.p.map((p) => p[0])).concat(k.finds.map((h) => h.x));
    if (Math.min(...x) - last < 20 - 1e-6) bad.push("copy " + (i + 1) + " is only " + (Math.min(...x) - last) + " µm from the one before");
    last = Math.max(...x);
  });
  ok(!bad.length, "  each copy is the same part at its power, with as many bars as its number, in the glass, clear of the copy before", bad.slice(0, 3).join(" | ") || "pitch " + f.pitch.join(" x ") + " µm");
  ok(f.marks.every((m) => f.text.includes("MessageOut \"copy " + m.n + " of 7, power " + m.power + " per cent\"")) && /1 = 35, 2 = 40/.test(f.remarks.join(" ").replace(/\s+/g, " ")), "  the list of powers stands in the remarks and in MessageOut");
});
{
  const c = job(PRE + PART), f = X.series(c, { powers: [80, 90, 100, 60, 90] }), h = X.series(c, { powers: [40, 50, 60], copies: 9 });
  ok(f.ok && f.powers.join() === "60,80,90,100" && h.powers.join() === "40,50,60", "a list of powers of the visitor: sorted, each once", f.powers.join());
  const two = job(HEAD + "0 0 0.5\n9 0 0.5\nWrite\nLaserPower 80\n0 1 0.5\n1 1 0.5\nWrite\n"), g = X.series(two, { powers: [40, 50, 60, 70] });
  ok(g.ok && g.powers.join() === "40,50,60" && g.left.join() === "70" && /above 100: 70/.test(g.text.replace(/\r\n% +/g, " ")), "a copy in which some line would pass 100 % is left out, and the file says so");
  ok(Math.max(...X.defaults({ objective: "63x-dill", resist: "ip-dip", job: job(HEAD.replace("50", "90") + "0 0 0.5\n9 0 0.5\nWrite\n").result }).powers) === 100, "the powers that are proposed end at 100");
  const wide = job(HEAD + "-90 -20 0.5\n90 -20 0.5\nWrite\n-90 20 0.5\n90 20 0.5\nWrite\nMoveStageX 150\nFindInterfaceAt 0.5\n-60 0 0.5\n60 0 0.5\nWrite\n"), w = X.series(wide, { invertZ: 0, copies: 12 }), q = copies(w, 1);
  const field = q.r.list.every((e) => e.raw.every((p) => Math.hypot(p[0], p[1]) <= 100));
  ok(w.ok && q.copies.length === 12 && field && w.pitch[0] >= 320 && /MoveStageY/.test(w.text), "a part with a stage move of its own: twelve copies in two rows, everything inside the field", w.why || w.pitch.join(" x ") + " µm");
  const drive = job(HEAD + "for $i = 1 to 4\n0 0 0.5\n5 0 0.5\nWrite\nAddZDrivePosition 0.5\nend\n"), dr = read(X.series(drive, {}).text, 1), sums = []; let sum = 0;
  X.series(drive, {}).text.split("\r\n").forEach((l) => { const m = /^AddZDrivePosition (.*)$/.exec(l); if (m) sum += +m[1]; if (/^FindInterfaceAt/.test(l)) sums.push(sum); });
  ok(!dr.errors.length && sums.every((s) => near(s, 0)), "the z-drive goes back by what it was stepped before the glass is looked for again");
}

/* ---------------------------------------------------------------- 5 the ladder */
[["63x-dill", "ip-dip", 1, 10000], ["63x-dill", "ip-dip", 0, 10000], ["25x", "ip-s", 1, 50000], ["63x", "ip-dip", 0, 10000]].forEach(([objective, resist, z, ref]) => {
  const f = X.ladder({ objective, resist, invertZ: z }), native = objective === "63x" ? 0 : 1, r = f.ok ? read(f.text, native) : null, R = Sim.objectives[objective].field / 2, name = objective + " " + resist + " InvertZAxis " + z;
  ok(f.ok && !r.errors.length && f.marks.length === 38 && r.finds.length === 2, "ladder " + name + ": two rows of 19 steps, the glass is looked for in each", f.why || r.errors[0] || f.stats);
  if (!f.ok) return;
  const thin = r.list.filter((e) => e.v === ref && e.p[0][0] === e.p[1][0] && Math.abs(e.p[1][1] - e.p[0][1]) > 20), ps = thin.map((e) => e.w[0]);
  ok(thin.length === 57 && ps.every((p, i) => i === 0 || p >= ps[i - 1]) && ps[0] === 10 && ps[56] === 100, "  the first row is at the speed that the calibration box names (" + ref + "), 10 to 100 %, rising", thin.length);
  ok(new Set(thin.map((e) => e.p[0][2].toFixed(2))).size === 3 && thin.some((e) => near(e.p[0][2], 0, 1e-6)), "  three heights in each step: in the glass, on it, above it", [...new Set(thin.map((e) => e.p[0][2].toFixed(2)))]);
  ok(r.list.every((e) => e.raw.every((p) => Math.hypot(p[0], p[1]) <= R)), "  everything lies inside the field");
});
ok(!X.ladder({ from: 10, to: 100, step: 1 }).ok && !X.ladder({ from: 10, to: 120, step: 10 }).ok && !X.ladder({ from: 0, to: 50, step: 10 }).ok && X.ladder({ from: 30, to: 40, step: 1, speeds: [10000] }).ok, "a ladder that cannot be: too many steps, above 100 %, from 0");
{
  // read as the remarks say, a ladder on a machine with the numbers 35 and 85 gives them back
  const f = X.ladder({ objective: "63x-dill", resist: "ip-dip", from: 32, to: 38, step: 1, speeds: [10000] }), c = job(f.text), segs = c.job.segments.filter((s) => s.speed === 10000 && Math.abs(s.b[1] - s.a[1]) > 20);
  const stands = {}; segs.forEach((s) => { if (s.width > 0 && Math.abs(s.a[2]) < 1e-6) stands[s.power] = 1; });
  ok(Object.keys(stands).map(Number).sort((a, b) => a - b)[0] === 36, "in the lab the first step that hardens is the one above 35 %, the threshold of the model", Object.keys(stands).join());
  const g = X.ladder({ objective: "63x-dill", resist: "ip-dip" }), d = job(g.text), over = d.job.segments.filter((s) => s.speed === 10000 && Math.abs(s.b[1] - s.a[1]) > 20 && s.state === "over").map((s) => s.power);
  ok(Math.min(...over) === 90, "  and the highest clean step is 85 %, its damage limit", Math.min(...over));
  const bars = d.job.segments.filter((s) => s.speed === 5000 && s.power === 39);
  ok(bars.length > 100 && bars.every((s) => s.state === "ok"), "  the bars harden and do not burn in the model", bars.length + " pieces");
}

/* ---------------------------------------------------------------- 6 the form of a file */
{
  const c = job(PRE + PART, DIP, { name: "Mein Teil \u00e4\u00b5: 1/2" }), all = [X.print(c, {}), X.print(c, { invertZ: 0 }), X.series(c, {}), X.ladder({})];
  ok(all.every((f) => f.ok && /^[\x20-\x7e\r\n]*$/.test(f.text) && !/[^\r]\n/.test(f.text) && !/\r[^\n]/.test(f.text) && /\r\n$/.test(f.text) && f.text.split("\r\n").every((l) => l.length <= 100)), "plain ASCII, CR LF, no line above 100 characters");
  ok(all.every((f) => /^[A-Za-z0-9_-]+_job\.gwl$/.test(f.name)), "the names: letters, digits, _ and -, and the ending that NanoWrite users look for", all.map((f) => f.name).join(", "));
  const HEADER = ["InvertZAxis 1", "GalvoScanMode", "ContinuousMode", "PiezoSettlingTime 10", "GalvoAcceleration 1", "StageVelocity 200", "XOffset 0", "YOffset 0", "ZOffset 0", "PowerScaling 1.0", "PowerValuesOff", "LineNumber 1"];
  ok(all.every((f, i) => { const h = read(f.text, 1).header; return HEADER.every((l, k) => h[k] === (i === 1 && k === 0 ? "InvertZAxis 0" : l)) && /^LaserPower/.test(h[12]) && /^ScanSpeed/.test(h[13]) && h.some((l) => /^FindInterfaceAt/.test(l)); }), "every file starts with the whole header, before anything moves");
  const graded = {}; G.reference.forEach((r) => { graded[r.name] = r.grade; });
  const used = new Set(all.concat(X.print(job(HEAD + "PulsedMode\nExposureTime 5\n1 2 0.7\nWrite\n"), {}), X.print(job(HEAD + "0 0 0.5 30\n1 0 0.5 40\nWrite\nAddZDrivePosition 1\n0 0 0.5\n1 0 0.5\nWrite\nMoveStageY 5\nWait 1\nPause\n0 0 0.5\n1 0 0.5\nWrite\n"), {})).flatMap((f) => Object.keys(read(f.text, 1).commands)));
  ok([...used].every((n) => graded[n] === "A" || n === "LineNumber" || n === "ExposureTime"), "only commands of evidence A, but for LineNumber and ExposureTime, which have a remark", [...used].filter((n) => graded[n] !== "A").join());
  ok(!/InterfaceMin|InterfaceMax|ResetInterface|Recalibrate|ChooseObjective|ManualControl|ReloadIni|include|var /.test(all.map((f) => f.text.replace(/^%.*$/gm, "")).join("")), "nothing that touches the settings of the machine, no include, no variable");
  const words = all.map((f) => f.text.replace(/\r\n%\s+/g, " ")).join(" ");
  ok(all.every((f) => /NOT TRIED ON A MACHINE/.test(f.text) && /DeScribe/.test(f.text) && /Ask the person in charge/.test(f.text)) && !/\bsafe\b|ready to print|tested on a machine/i.test(words), "every file says that nobody tried it, and none says safe or ready");
  ok(all.every((f) => { const m = /% (?:.*\s)?(\d+) lines, (\d+) points\. Time/.exec(f.text.replace(/\r\n%\s+(?=\d+ lines)/g, " ")); return m && +m[1] === f.text.split("\r\n").length - 1 && +m[1] === f.stats.lines && f.stats.bytes === f.text.length && +m[2] === f.stats.points && f.stats.seconds > 0; }), "the numbers in the remarks are those of the file", all.map((f) => f.stats.lines).join());
  const t = X.print(job(HEAD + "0.00004 0 0.5\n1.23456 2e-5 0.5\n-0.0001 1 0.5\nWrite\n"), {}).text;
  ok(/\r\n0 0 0\.5\r\n1\.235 0 0\.5\r\n0 1 0\.5\r\nWrite\r\n/.test(t), "numbers: three decimals at most, no exponent, no minus zero");
}

/* ---------------------------------------------------------------- 7 the script and the .zip */
{
  const s = "% a 2 \u00b5m \u00d7 3 \u00b5m part \u2013 \u201cfirst\u201d\nInvertZAxis 1\n  LaserPower 40   % \u2248 20 mW\nFindInterfaceAt 0.5\n0 0 0.5\r\n1 0 0.5\nWrite", f = X.script({ script: s, name: "my part" });
  ok(f.ok && f.name === "my_part.gwl" && f.text === "% a 2 um x 3 um part - \"first\"\r\nInvertZAxis 1\r\n  LaserPower 40   % ~ 20 mW\r\nFindInterfaceAt 0.5\r\n0 0 0.5\r\n1 0 0.5\r\nWrite\r\n" && f.proof.same, "the script: as it stands, only odd signs become plain ones", f.name);
  ok(X.script({ script: "this is no GWL\n", name: "" }).ok && X.script({ script: "", name: "\u00e4\u00f6\u00fc" }).name === "aeoeue.gwl", "a script with errors can be saved");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gwl-export-")), z = X.script({ script: HEAD + "include parts\\layer.gwl\ninclude \"C:\\Users\\x\\Block 1.gwl\"\ninclude L2.gwl\n", files: { "layer.gwl": "0 0 0.5\n1 0 0.5\nWrite\n", "Block 1.gwl": "% \u00b5\n0 1 0.5\n1 1 0.5\nWrite\n", "l2.gwl": "0 2 0.5\n1 2 0.5\nWrite" }, name: "with-files" });
  fs.writeFileSync(path.join(dir, "a.zip"), Buffer.from(z.bytes));
  const py = spawnSync("python3", ["-I", "-c", "import zipfile,sys\nz=zipfile.ZipFile(sys.argv[1])\nassert z.testzip() is None\nfor n in z.namelist(): print(n, len(z.read(n)), z.read(n).decode('ascii').count('\\r\\n'))", path.join(dir, "a.zip")], { encoding: "utf8" });
  ok(z.ok && z.type === "application/zip" && z.name === "with-files.zip" && py.status === 0 && py.stdout.replace(/\r/g, "") === "with-files.gwl 174 9\nparts/layer.gwl 25 3\nBlock 1.gwl 30 4\nL2.gwl 25 3\n", "a job with included files is a .zip that python opens, each file where its include line looks for it", (py.stdout + py.stderr).trim().split("\n").join(" | "));
  ok(z.remarks.some((r) => /another PC/.test(r)) && z.proof.same, "  an include line with the folder of another PC is named");
  const un = spawnSync("unzip", ["-t", path.join(dir, "a.zip")], { encoding: "utf8" });
  if (un.error) console.log("        (unzip is not installed here)"); else ok(un.status === 0 && /No errors detected/.test(un.stdout), "  unzip -t finds no error in it");
  fs.rmSync(dir, { recursive: true, force: true });
}

/* ---------------------------------------------------------------- 8 refusals, checks, wrong writers */
const PLAIN = HEAD + "0 0 0.5\n1 0 0.5\nWrite\n";
function refused(name, script, id, word, m, kinds) {
  const c = job(script, m), list = X.check(c, {}), stop = list.find((q) => q.level === "stop" && q.id === id), fs2 = (kinds || ["print", "series"]).map((k) => X[k](c, {}));
  ok(stop && fs2.every((f) => !f.ok && f.text === "" && word.test(f.why) && f.stats.lines === 0), "refused: " + name, stop ? stop.title + (stop.line ? " (line " + stop.line + ")" : "") : JSON.stringify(list.map((q) => q.id)) + fs2.map((f) => f.why));
  return stop;
}
ok(refused("a job with an error", PLAIN + "LaserPwer = 3\n", "error", /error|Repair/).line === 10, "  it names the line");
refused("nothing written", HEAD, "no-steps", /writes nothing/);
refused("laser power 0 all along", PLAIN.replace("LaserPower 50", "LaserPower 0"), "no-steps", /writes nothing/);
ok(refused("a point outside the field", PLAIN + "0 0 0.5\n101 0 0.5\nWrite\n", "field", /field/).line === 12, "  it names the line");
refused("more than 100 % through PowerScaling", "PowerScaling 2.5\n" + PLAIN, "power", /100 %/);
refused("an exposure time that three decimals would write as 0", HEAD + "PulsedMode\nExposureTime 0.0004\n1 2 0.7\nWrite\n", "small-number", /three decimals/);
refused("an exposure time that rounding would change by a third", HEAD + "PulsedMode\nExposureTime 0.0015\n1 2 0.7\nWrite\n", "small-number", /three decimals/);
refused("higher than the piezo", PLAIN + "0 0 310\n1 0 310\nWrite\n", "tall", /piezo/i);
refused("oil immersion above 190 µm", (HEAD0 + "0 0 0.5\n1 0 0.5\nWrite\n0 0 200\n1 0 200\nWrite\n"), "distance", /oil/i, OIL);
refused("a z-drive step into the glass", HEAD + "AddZDrivePosition -20\n0 0 0.5\n1 0 0.5\nWrite\n", "drive", /glass/);
{
  // InvertZAxis 0 on dip-in: there a positive step leads towards the glass
  refused("the same with InvertZAxis 0, where +20 leads towards the glass", HEAD0 + "AddZDrivePosition 20\n0 0 0.5\n1 0 0.5\nWrite\n", "drive", /glass/);
  const tower = "for $i = 1 to 3\n0 0 0.5\n1 0 0.5\nWrite\nAddZDrivePosition 150\nend\n0 0 0.5\n1 0 0.5\nWrite\n";
  ok(refused("a second part beside one of 450 µm", HEAD + tower + "MoveStageX 100\nFindInterfaceAt 0.5\n0 0 0.5\n1 0 0.5\nWrite\n", "lens", /lens could touch/).line > 0, "  it names the line");
  const one = job(HEAD + tower), p = X.print(one, {}), s = X.series(one, {});
  ok(p.ok && X.check(one, {}).some((q) => q.id === "high-part" && q.level === "look") && !s.ok && /300/.test(s.why), "one part of 450 µm in z-drive steps: print file yes, dose test no", s.why);
}
refused("InvertZAxis changes on the way", PLAIN + "InvertZAxis 0\n0 0 0.5\n1 0 0.5\nWrite\n", "no-steps", /InvertZAxis changes/);
refused("both scan modes in one job", PLAIN + "PiezoScanMode\n0 0 0.5\n1 0 0.5\nWrite\n", "no-steps", /PiezoScanMode/);
{
  const big = G.run(HEAD + "for $i = 1 to 60\n0 $i 0.5\n1 $i 0.5\nWrite\nend\n", { limits: { maxEvents: 40 }, machine: { configuration: "dip-in" } }), c = Object.assign({ result: big, job: null }, DIP);
  ok(X.check(c, {})[0].id === "too-long" && !X.print(c, {}).ok, "refused: a job of which the lab keeps only the first part");
  const c2 = job(PLAIN); c2.report = [{ code: "verdict", facts: { verdict: "nothing" } }];
  c2.lesson = L.lessons[0]; const q = X.check(c2, {})[0];
  ok(q.id === "nothing" && q.level === "stop" && q.only === "print" && !X.print(c2, {}).ok && X.series(c2, {}).ok, "nothing stays in the lab: no print file, but the dose test can be made");
}
{
  const ids = (s, m, more, o) => X.check(job(s, m, more), o || {}).filter((q) => q.level === "look").map((q) => q.id), has = (name, id, s, m, more, o) => { const g = ids(s, m, more, o); ok(g.includes(id), "check: " + name, g.join()); };
  has("no calibration", "calibration", PLAIN);
  ok(!ids(PLAIN, DIP, { calibration: { threshold: 30, damage: 70 } }).includes("calibration") && X.check(job(PLAIN, DIP, { calibration: { thresholdPercent: 30 } }), {}).some((q) => q.id === "calibration" && q.level === "fine"), "check: with a calibration that one is fine");
  has("the part starts on the glass", "start", PLAIN); ok(!ids(HEAD + "0 0 0.1\n1 0 0.1\nWrite\n0 0 0.8\n1 0 0.8\nWrite\n").includes("start"), "check: a part that starts 0.4 µm inside is fine");
  has("no FindInterfaceAt", "no-interface", PLAIN.replace("FindInterfaceAt 0.5\n", ""));
  has("a stage move without FindInterfaceAt", "stage-interface", PLAIN + "MoveStageX 20\n0 0 0.5\n1 0 0.5\nWrite\n");
  has("too fast", "speed", PLAIN.replace("10000", "150000")); has("fast for 63x", "speed", PLAIN.replace("10000", "50000")); ok(!ids(PLAIN.replace("10000", "50000"), BIG).includes("speed"), "check: 50000 is fine with the 25x");
  has("resist and objective", "pair", PLAIN, { objective: "25x", resist: "ip-dip" }); has("the glass", "glass", PLAIN);
  has("too weak", "weak", PLAIN.replace("50", "20")); has("too strong", "strong", PLAIN.replace("50", "95"));
  has("a stroke that climbs", "z-stroke", HEAD + "0 0 0.5\n1 0 5\nWrite\n"); has("four columns", "four", HEAD + "0 0 0.5 30\n1 0 0.5 50\nWrite\n");
  has("a command the lab does not know", "skipped", "TiltCorrectionOff\nFooBar 3\n" + PLAIN);
  has("InvertZAxis 0 on dip-in", "z-setting", PLAIN, DIP, {}, { invertZ: 0 }); has("a job with a high FindInterfaceAt", "find-high", HEAD.replace("At 0.5", "At 60") + "0 0 60\n1 0 60\nWrite\n", DIP);
  has("points without a Write", "no-line", PLAIN + "3 3 0.5\n"); has("StageGoto", "stage-goto", HEAD + "StageGotoX 100\nFindInterfaceAt 0.5\n0 0 0.5\n1 0 0.5\nWrite\n");
  const every = [PLAIN, PRE + PART, PLAIN + "x\n"].flatMap((s) => X.check(job(s), {}));
  ok(every.every((q) => /^(stop|look|fine)$/.test(q.level) && q.title && q.text && "line" in q && "file" in q && !/\bsafe\b|ready to print/i.test(q.title + q.text)), "every check has a level, a title, a text, a place, and none says safe or ready");
  const inc = X.check(job(HEAD + "include p.gwl\n", DIP, { files: { "p.gwl": "0 0 0.5\n150 0 0.5\nWrite\n" } }), {}).find((q) => q.id === "field");
  ok(inc.line === 3 && inc.file === "p.gwl" && inc.mainLine === 7, "a check of a line in an included file names both places", inc);
}
{
  // a writer that is wrong on purpose: the proof has to see it
  const c = job(HEAD + "0 0 0.5\n4 1 0.5\nWrite\nLaserPower 30\n0 0 0.8\n4 1 0.8\nWrite\nMoveStageX 20\nFindInterfaceAt 0.5\nAddZDrivePosition 1\n0 0 0.5\n4 1 0.5\nWrite\nScanSpeed 5000\n0 2 0.5\n4 2 0.5\nWrite\n");
  const points = (fn) => (t) => t.replace(/^(-?[\d.]+) (-?[\d.]+) (-?[\d.]+)(?=\r)/gm, (m, x, y, z) => fn(+x, +y, +z).join(" "));
  const bad = [["x with the wrong sign", points((x, y, z) => [-x || 0, y, z])], ["y with the wrong sign", points((x, y, z) => [x, -y || 0, z])], ["z in the wrong direction", points((x, y, z) => [x, y, +(1.3 - z).toFixed(3)])],
    ["two powers swapped", (t) => t.replace(/^LaserPower 50/m, "LaserPower @").replace(/^LaserPower 30/m, "LaserPower 50").replace("@", "30")], ["a speed that stays", (t) => t.replace(/^ScanSpeed 5000\r\n/m, "")], ["MoveStageX the wrong way", (t) => t.replace(/^MoveStageX (-?)/m, (m, s) => "MoveStageX " + (s ? "" : "-"))],
    ["the z-drive the wrong way", (t) => t.replace(/^AddZDrivePosition (-?)/m, (m, s) => "AddZDrivePosition " + (s ? "" : "-"))], ["another FindInterfaceAt value", (t) => t.replace(/^FindInterfaceAt [\d.]+/m, "FindInterfaceAt 0.7")], ["micrometres taken for nanometres", points((x, y, z) => [x / 1000, y / 1000, z])],
    ["a speed of 0", (t) => t.replace(/^ScanSpeed 10000/m, "ScanSpeed 0")], ["a stroke left out", (t) => t.replace(/0 2 [\d.]+\r\n-?4 2 [\d.]+\r\nWrite\r\n/, "")], ["two strokes in the other order", (t) => { const m = /(LaserPower 30\r\n.*?Write\r\n)/s.exec(t); return t.replace(m[1], "") + m[1]; }],
    ["a sign that is not ASCII", (t) => t.replace("% Size", "% Gr\u00f6\u00dfe")], ["line ends without CR", (t) => t.replace(/\r\n/g, "\n")], ["a command that no print file has", (t) => t.replace(/^LineNumber 1/m, "InterfaceMin 1")], ["the wrong InvertZAxis", (t) => t.replace(/^InvertZAxis (\d)/m, (m, v) => "InvertZAxis " + (1 - v))]];
  [1, 0].forEach((z) => { const got = bad.filter(([, fn]) => { const f = X.print(c, { invertZ: z, tamper: fn }); return f.ok || f.text || !/not the same as the job/.test(f.why); }); ok(X.print(c, { invertZ: z }).ok && !got.length, "a wrong writer is refused by the proof, InvertZAxis " + z + ": " + bad.length + " kinds of mistake", got.map((g) => g[0]).join(", ") || undefined); });
  // the mistake that would print a mirror image: z turned, x not
  const m = X.print(c, { invertZ: 0, tamper: (t) => t.replace(/^(-?)([\d.]+)( -?[\d.]+ -?[\d.]+)(?=\r)/gm, (q, s, x, rest) => (s || +x === 0 ? "" : "-") + x + rest).replace(/MoveStageX -/, "MoveStageX ") });
  ok(!m.ok && /lies/.test(m.why), "a file that turns z but not x (a mirror image) is refused", m.why);
}

/* ---------------------------------------------------------------- 9 what a person at a machine would trip over */
const looks = (c, o) => X.check(c, o || {}), one = (c, id, o) => looks(c, o).find((q) => q.id === id), LAYERS = "0 0 0.5\n4 0 0.5\nWrite\n0 0 1.5\n4 0 1.5\nWrite\n";
{
  // the lens and the glass
  const down = "for $z = 0 to -290 step -5\n-5 0 $z\n5 0 $z\nWrite\nend\n", s = refused("a part that goes 290 µm into the glass, by z alone", "var $z = 0\n" + HEAD.replace("At 0.5", "At 0.2") + down, "deep", /into the glass/);
  ok(/290/.test(s.text) && /sign of z/.test(s.text) && s.line > 0, "  it says how deep, and to look at the sign of z", s.text);
  [0, 1].forEach((z) => ok(!X.print(job("var $z = 0\n" + HEAD + down), { invertZ: z }).ok, "  also with InvertZAxis " + z));
  refused("one line 250 µm inside among good ones", PLAIN + "0 0 -249.5\n1 0 -249.5\nWrite\n", "deep", /into the glass/);
  refused("3 µm by the z-drive and 3 more by z", HEAD + "0 0 0.5\n1 0 0.5\nWrite\nAddZDrivePosition -3\n0 0 -2.5\n1 0 -2.5\nWrite\n", "deep", /into the glass/);
  ok(X.print(job(HEAD + "0 0 -4\n1 0 -4\nWrite\n" + LAYERS), {}).ok && one(job(HEAD + "0 0 -4\n1 0 -4\nWrite\n" + LAYERS), "start").level === "look", "4.5 µm inside: made, but asked about");
  const tower = job(HEAD.replace("At 0.5", "At 0") + "for $i = 0 to 250\n0 0 $i\n4 0 $i\nWrite\nend\n"), f = X.print(tower, { invertZ: 0 }), t = X.series(tower, { invertZ: 0, copies: 2 });
  ok(f.ok && read(f.text, 1).toward <= 5 && t.ok && read(t.text, 1).toward <= 5, "a part of 250 µm for InvertZAxis 0: nothing in the file takes the lens to the glass", [read(f.text, 1).toward, read(f.text, 1).finds[0].v, read(f.text, 1).z]);
  refused("a job for InvertZAxis 0 that looks for the glass at 120", HEAD0.replace("At 0.5", "At 120") + "0 0 120\n1 0 120\nWrite\n0 0 0\n1 0 0\nWrite\n", "find-lens", /lens/);
  const k = job(HEAD0.replace("At 0.5", "At 20") + "0 0 20\n1 0 20\nWrite\n0 0 0\n1 0 0\nWrite\n");
  ok(one(k, "find-lens").level === "look" && /closer to the glass/.test(plainText(X.print(k, {}).text)) && /\r\nFindInterfaceAt 20\r\n/.test(X.print(k, {}).text), "  at 20 it keeps the value of the job, and check and file name the lens");
}
{
  // the setting of the machine, and jobs that do not say theirs
  const c = job(PLAIN), files = [X.print(c, {}), X.print(c, { invertZ: 0 }), X.series(c, {}), X.ladder({}), X.ladder({ invertZ: 0 })];
  ok(files.every((f, i) => plainText(f.text).includes("\"Invert Z-Axis\" of NanoWrite") && plainText(f.text).includes("matches InvertZAxis " + (i === 1 || i === 4 ? 0 : 1) + " of this file")), "every file says that the button of NanoWrite has to match it");
  const bare = HEAD.replace("InvertZAxis 1\n", ""), oil = job(bare + LAYERS, OIL), F = "0 0 0.4\n0 10 0.4\n6 10 0.4\nWrite\n0 5 -0.4\n4 5 -0.4\nWrite\n", dip = job(bare + F);
  ok(one(oil, "no-invert").level === "look" && /oil/.test(one(oil, "no-invert").text) && !one(c, "no-invert"), "a job without InvertZAxis on the oil objective: the check says that the file is for oil", one(oil, "no-invert").text);
  {
    // on dip-in the lab reads such a job as InvertZAxis 0: its larger z leads into the glass. That is what is drawn and what the files hold,
    // but a machine whose button stands on 1 would print the script itself the other way up: the check and the file have to say it
    const into = job(bare.replace("FindInterfaceAt 0.5", "FindInterfaceAt 0") + "0 0 0\n10 0 0\nWrite\n0 0 0.3\n10 0 0.3\n10 2 0.3\nWrite\n"), q = one(into, "no-invert"), f = X.print(into, { invertZ: 1 });
    ok(q && /larger z leads into the glass/.test(q.text) && /InvertZAxis 1/.test(q.text) && /larger z leads into the glass/.test(plainText(f.text)), "a dip-in job without InvertZAxis: the check and the file say that its larger z leads into the glass", q && q.text);
    ok([1, 0].every((z) => { const l = read(X.print(into, { invertZ: z }).text, 1).list; return l.length === 2 && l[1].p.every((p, i) => Math.abs(p[2] + 0.3) < 1e-6 && Math.abs(p[0] - [0, 10, 10][i]) < 1e-6); }), "and both files hold what the picture shows: x as written, 0.3 um inside the glass");
  }
  [1, 0].forEach((z) => { const f = X.print(dip, { invertZ: z }), d = differ(ofLab(dip.result.events), read(f.text, 1).list); ok(f.ok && !d && !/mirror image|written for InvertZAxis/.test(plainText(f.text).replace(/its picture of this file is the mirror image of the part/, "")) && !one(dip, "mirror", { invertZ: z }) && one(dip, "no-invert"), "a dip-in job without InvertZAxis: the file for " + z + " gives the part of the picture, not its mirror image", d || undefined); });
  const names = [["63x-dill", "ip-dip"], ["63x", "ip-dip"], ["25x", "ip-s"], ["63x-dill", "ip-s"], ["63x", "ip-s"]].flatMap(([objective, resist]) => [0, 1].map((z) => X.ladder({ objective, resist, invertZ: z }).name)).concat(X.ladder({ from: 20, to: 30, step: 1 }).name, X.ladder({ from: 20.5, to: 30, step: 1 }).name);
  ok(new Set(names).size === names.length && names.every((n) => /_(oil|dip-in)[_a-z0-9-]*_job\.gwl$/.test(n)), "no two ladders have the same name: oil or dip-in, z setting and powers stand in it", names.join(" "));
  ok(X.print(oil, {}).name === "job_oil_job.gwl" && X.print(c, {}).name === "job_dip-in_job.gwl" && X.print(c, { invertZ: 0 }).name === "job_dip-in_z0_job.gwl" && X.series(c, {}).name === "job_dip-in_dose_test_job.gwl", "  the same for print file and dose test");
}
{
  // the glass is looked for on clean ground: at least 20 µm from everything that the same copy has written, but for what the job itself wrote
  const at = (y0) => HEAD + "for $i = 0 to 5\nset $y = " + y0 + " + 2 * $i\n-5 $y 0.5\n5 $y 0.5\nWrite\nend\n", bad = [];
  const st = TRY.find((t) => t.id === "stitching");
  [["part from y = 0", at(0)], ["2", at(2)], ["5", at(5)], ["7", at(7)], ["-20", at(-20)], ["stitching", st.script], ["a second field above", at(0) + "MoveStageY -30\nFindInterfaceAt 0.5\n0 0 0.5\n5 0 0.5\nWrite\n"]].forEach(([name, script]) => [1, 0].forEach((z) => {
    const f = X.series(job("var $y = 0\n" + script), { invertZ: z }), q = copies(f, 1), own = f.ok ? q.copies.map((k, i) => k.all.slice(0, 6 * (i + 1))) : [];
    if (!f.ok) return bad.push(name + ": " + f.why);
    q.r.finds.forEach((g) => own.forEach((bars, i) => { const start = q.copies[i].all.length && q.r.list.indexOf(q.copies[i].all[0]); if (g.n > start) bars.forEach((b) => { const d = Math.hypot(b.p[0][0] - g.x, Math.max(b.p[1][1] - g.y, g.y - b.p[0][1], 0)); if (d < 19.9) bad.push(name + " z" + z + ": " + d.toFixed(1) + " µm from the bars of copy " + (i + 1)); }); }));
  }));
  ok(!bad.length, "dose test: the glass is never looked for within 20 µm of bars that are written already", bad.slice(0, 3).join(" | ") || undefined);
}
{
  // the stage
  const far = (d) => job(PLAIN + "MoveStageX " + d + "\nFindInterfaceAt 0.5\n0 0 0.5\n1 0 0.5\nWrite\n"), c = far(50000);
  ok(one(c, "stage-far").level === "look" && /50 mm/.test(one(c, "stage-far").text) && X.print(c, {}).ok && !X.series(c, {}).ok && one(c, "series-far").level === "stop" && one(c, "series-far").only === "series", "a stage move of 50 mm: asked about; its dose test would need 350 mm and is refused", X.series(c, {}).why);
  refused("a stage move of 200 mm", PLAIN + "MoveStageY 200000\nFindInterfaceAt 0.5\n0 0 0.5\n1 0 0.5\nWrite\n", "stage-range", /100 mm/);
  ok(!one(far(300), "stage-far") && !one(far(300), "series-far"), "  300 µm is no question");
  ok(one(job(PLAIN.replace("LaserPower", "GalvoAcceleration 500\nStageVelocity 100000\nPiezoSettlingTime 0\nLaserPower")), "settings").text.includes("GalvoAcceleration 500") && !one(job(PLAIN.replace("LaserPower", "GalvoAcceleration 1\nStageVelocity 200\nPiezoSettlingTime 10\nLaserPower")), "settings"), "settings that no public job has are named");
}
{
  // the visitor's own two numbers
  const own = (t, d, script, m) => job(script || PRE + PART, m, { calibration: { threshold: t, damage: d } }), p = (c, o) => X.series(c, o || {}).powers;
  ok(p(own(22, 60)).join() === "22,28.3,34.6,41,47.3,53.6,60" && p(own(8, 20)).every((q) => q >= 8 && q <= 20) && p(own(60, 95)).every((q) => q >= 60 && q <= 95) && p(own(22, 60)).length === 7, "with two numbers of the visitor the dose test goes from the one to the other", [p(own(22, 60)), p(own(8, 20)), p(own(60, 95))]);
  ok(JSON.stringify(X.defaults(Object.assign({ job: own(8, 20).result }, DIP, { calibration: { threshold: 8, damage: 20 } })).powers) === JSON.stringify(p(own(8, 20))), "  defaults() proposes the same powers");
  const slow = p(own(22, 60, (PRE + PART).replace("10000", "40000"))), only = [p(own(20, null)), p(own(null, 60))];
  ok(slow[0] > 30 && slow[0] < 45 && slow[6] === 60 && only[0][0] === 20 && only[0][6] > 30 && only[1][6] === 60 && only[1][0] > 25, "  at another speed the first one moves along; one number alone gives one end", [slow, only]);
  const c = own(22, 60), f = X.series(c, { powers: [15, 20, 30, 50, 65, 70] }), w = one(c, "series-powers", { powers: [15, 20, 30, 50, 65, 70] });
  ok(w && w.only === "series" && /Copies 1 and 2 .*too weak.*Copies 5 and 6 .*too strong/.test(w.text) && /Copies 1 and 2 lie below/.test(plainText(f.text)) && /Copies 5 and 6 lie above/.test(plainText(f.text)) && !one(c, "series-powers"), "  copies outside them are named in the checks and in the file", w && w.text);
  ok(one(own(90, 30), "numbers") && p(own(90, 30)).join() === "35,40,45,50,55,60,65", "  two numbers in the wrong order are named and not used");
  ok(X.series(Object.assign(own(8, 20), { lesson: L.lessons[0] }), {}).powers.join() === "35,40,45,50,55,60,65", "  a lesson keeps the teaching values");
  const label = job(HEAD + "TextLaserPower 60\nTextFontSize 9\nWriteText \"POWER TEST\"\nLaserPower 30\n0 -5 0.5\n4 -5 0.5\nWrite\n");
  ok(X.series(label, {}).marks.map((m) => m.power).join() === "21,24,27,30,33,36,39", "the main power is that of the part, not of a label", X.series(label, {}).marks.map((m) => m.power));
}
{
  // what the lab says when nothing stays: a stop in a lesson and with the visitor's numbers, a question where it rests on teaching values alone
  const gone = [{ code: "verdict", facts: { verdict: "nothing" } }], c = (more) => Object.assign(job(PLAIN + LAYERS), { report: gone }, more), lesson = c({ lesson: L.lessons[0] }), mine = c({ calibration: { threshold: 60, damage: 90 } }), free = c();
  ok(one(lesson, "nothing").level === "stop" && one(mine, "nothing").level === "stop" && !X.print(lesson, {}).ok && !X.print(mine, {}).ok && !/type your own/.test(one(mine, "nothing").text) && X.series(mine, {}).ok, "nothing stays: a stop in a lesson and with the visitor's own numbers", one(mine, "nothing").text);
  ok(one(free, "nothing").level === "look" && /teaching values/.test(one(free, "nothing").text) && /Nothing stays on the glass/.test(plainText(X.print(free, {}).text)), "  in free play without numbers it is a question, and the file repeats it");
  ok(/The checks of the lab still ask about: .*Some lines are too strong/.test(plainText(X.print(job(PLAIN.replace("50", "95")), {}).text)), "the file names the open checks");
  ok(/inside the glass/.test(one(job(HEAD + "0 0 0.4\n1 0 0.4\nWrite\n"), "start").text) && !/-0\.1 u?µ?m above/.test(plainText(X.print(job(HEAD + "0 0 0.4\n1 0 0.4\nWrite\n"), {}).text)), "no text speaks of a negative height above the glass");
  const three = X.print(job(HEAD + "LineNumber 3\nLineDistance 200\n0 0 0.5\n9 0 0.5\nWrite\n"), {}), early = X.print(job("InvertZAxis 1\nAddZDrivePosition 100\n" + PLAIN), {});
  ok(/no public source says where a machine puts them/.test(plainText(three.text)) && /z-drive step before the first FindInterfaceAt was left out/.test(plainText(early.text)) && !/^AddZDrive/m.test(early.text) && /DefocusFactor/.test(plainText(three.text)), "lines of LineNumber, a z-drive step that is dropped, and what is not reset have a remark");
}
if (!quick) {
  // the advice of the check "start", followed: the part is still there
  const verdict = (s, m) => L.report(L.study(s, m))[0].facts.verdict, bad = [], said = [];
  L.lessons.filter((l) => l.track === "basics" || !l.track).forEach((l) => {
    const c = job(l.solution, l.machine), q = one(c, "start");
    if (!q || q.level !== "look") return;
    const m = /write FindInterfaceAt (\d+(?:\.\d+)?)( in every FindInterfaceAt line)?(.*ZOffset (\d+(?:\.\d+)?))?/i.exec(q.text);
    if (!m) return bad.push(l.id + ": no number in the advice");
    said.push(l.id + " " + m[1] + (m[4] ? " and a layer" : ""));
    let s = l.solution.replace(/(FindInterfaceAt)\s+[\d.]+/g, "$1 " + m[1]);
    if (m[4]) {
      // every line written twice: as it stands, and once more higher
      const lines = s.split("\n"), out = []; let pts = [];
      lines.forEach((x) => { if (/^\s*[-$\d]/.test(x)) pts.push(x); out.push(x); if (/^\s*Write\s*(%.*)?$/.test(x)) { out.push("ZOffset " + m[4], ...pts, "Write", "ZOffset 0"); pts = []; } });
      s = out.join("\n");
    }
    const v = verdict(s, l.machine), was = verdict(l.solution, l.machine);
    if (v === "nothing" || (v === "part" && was !== "part")) bad.push(l.id + ": " + was + " became " + v);
  });
  ok(!bad.length && said.length > 5, "the advice \"start inside the glass\", followed in every basic lesson, leaves the part on the glass", bad.join(" | ") || said.join(", "));
}

/* ---------------------------------------------------------------- 10 the simulator, and the time it takes */
if (!quick) {
  const v = (s, m) => { const st = L.study(s, m), r = L.report(st); return r[0].facts.verdict + " " + r[0].title + " " + JSON.stringify(st.job.counts); };
  [["woodpile", 0], ["curves", 0], ["zdrive", 1], ["array", 1], ["support", 0]].forEach(([id, z]) => {
    const l = L.lessons.find((q) => q.id === id), a = v(l.solution, l.machine), b = v(X.print(job(l.solution, l.machine), { invertZ: z }).text, l.machine);
    ok(a === b, "the simulator says the same of the job and of its print file: " + id + ", InvertZAxis " + z, a === b ? a : a + " | " + b);
  });
}
{
  const d = job("var $y = 0\n" + HEAD + "for $i = 1 to 60000\nset $y = 9 * sin($i)\n0 $y 0.5\n5 $y 0.5\nWrite\nend\n"), t1 = Date.now(), f = X.print(d, {}), t2 = Date.now();
  const s7 = X.series(d, {}), s20 = X.series(d, { copies: 20 });
  ok(s7.ok && s7.stats.lines > 1260000 && /very long file/.test(s7.text.slice(0, 6000).replace(/\r\n% +/g, " ")) && !s20.ok && /too much/.test(s20.why), "  its dose test with seven copies is made, one with twenty is not", (Date.now() - t2) + " ms");
  ok(f.ok && f.stats.points === 120000, "a job of 60000 lines", (t2 - t1) + " ms, " + Math.round(f.stats.bytes / 1000) + " kB" + (f.why || ""));
}
console.log("\n" + passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
