// node tools/lab/test-export.js             tests of the files for a real machine (assets/lab/export.js)
// node tools/lab/test-export.js --quick     without the runs of the whole simulator (sections 9 and 12, in part)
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
// 10. z between 0 and 300 in every made file, and what a FindInterfaceAt value does with InvertZAxis 0
// 11. the header of the visitor's own job
// 12. the simulator judges the print file as it judges the job
// Final line: "N passed, 0 failed".
"use strict";
const fs = require("fs"), path = require("path"), os = require("os"), { spawnSync } = require("child_process");
const at = (f) => path.resolve(__dirname, "..", "..", "assets", "lab", f);
const X = require(at("export.js")), G = require(at("gwl.js")), Sim = require(at("sim.js")), L = require(at("lessons.js")), GROUP = require(at("group.js"));
["group-waveguides.js", "group-others.js"].forEach((f) => require(at(f)));

let passed = 0, failed = 0;
function ok(cond, name, extra) {
  if (cond) passed++; else failed++;
  console.log((cond ? "ok      " : "FAILED  ") + name + (extra === undefined ? "" : "   " + (typeof extra === "string" ? extra : JSON.stringify(extra))));
}
const near = (a, b, tol) => Math.abs(a - b) <= (tol === undefined ? 1e-6 : tol);
const quick = process.argv.includes("--quick");

/* ---- a reader of print files, from the public descriptions of the commands alone ---- */
const KNOWN = /^(InvertZAxis|GalvoScanMode|PiezoScanMode|ContinuousMode|PulsedMode|PiezoSettlingTime|GalvoAcceleration|StageVelocity|XOffset|YOffset|ZOffset|PowerScaling|PowerValuesOn|PowerValuesOff|LineNumber|LaserPower|ScanSpeed|ExposureTime|FindInterfaceAt|AddZDrivePosition|MoveStageX|MoveStageY|MessageOut|Write|Wait|Pause)$/;
function read(text, native, pasted) {       // pasted: the names of the settings of a pasted header, which this reader lets pass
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
    if (!KNOWN.test(c) && !(pasted && pasted.has(c))) return bad("unknown command");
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
  if (s.four && !(pasted && pasted.has("PowerValuesOn"))) out.errors.push("PowerValuesOn is left on");
  return out;
}
// may z stand like this? Never outside 0 to 300, the range of the piezo. And on a dip-in machine (native 1) nothing takes the lens and the
// glass more than 5 µm nearer to each other, but for the FindInterfaceAt value of the other setting: that one ends at 50.
function zBad(r, z, native) {
  return r.z[0] < 0 || r.z[1] > 300 ? "z of the file " + r.z : native === 1 && r.toward > (z === native ? 5 : 50) ? "the lens goes " + r.toward + " µm towards the glass" : "";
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
// the structures of the group: thousands of lines each. The print file has to be the same part; a dose test of several copies may be
// refused for its length, but only with a reason
{
  const bad = [], refused = []; let far = 0, n = 0;
  GROUP.list.forEach((x) => {
    const c = job(x.script, { objective: x.objective, resist: x.resist }, { name: x.id }), truth = ofLab(c.result.events);
    [0, 1].forEach((z) => {
      const f = X.print(c, { invertZ: z }); n++;
      if (!f.ok || !f.proof.same) { bad.push(x.id + " print " + z + ": " + f.why); return; }
      far = Math.max(far, f.proof.worst);
      const r = read(f.text, 1), d = r.errors[0] || zBad(r, z, 1) || differ(truth, r.list);
      if (d) bad.push(x.id + " print " + z + ": " + d);
    });
    const s = X.series(c, { invertZ: 1 });
    if (s.ok) { n++; const r = read(s.text, 1); if (!s.proof.same || r.errors.length || zBad(r, 1, 1)) bad.push(x.id + " dose test: " + (r.errors[0] || s.why)); }
    else if (!s.why) bad.push(x.id + ": no dose test, and no reason"); else refused.push(x.id);
  });
  ok(!bad.length && far <= 2, GROUP.list.length + " structures of the group: " + n + " files are the same part for the proof and for the reader of this test" + (refused.length ? "; no dose test, with the reason: " + refused.join(", ") : ""), bad.slice(0, 5).join(" | ") || "largest distance " + far + " nm");
}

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
hand("a job that builds with negative z: InvertZAxis 0, FindInterfaceAt -0.5 and z from 0 down to -5 (the lab keeps the negative value there); the files move it above 0", HEAD0.replace("At 0.5", "At -0.5") + "0 0 0\n2 0 0\nWrite\n0 0 -5\n2 0 -5\nWrite\n", [[[[0, 0, -0.5], [-2, 0, -0.5]], 50, 10000], [[[0, 0, 4.5], [-2, 0, 4.5]], 50, 10000]]);
{
  const c = job(HEAD0.replace("At 0.5", "At 0") + "ZOffset 1.5\nfor $i = 1 to 3\n0 $i 0\n4 $i 0\nWrite\nAddZDrivePosition -0.5\nend\nAddZDrivePosition 1.5\n"), t = X.print(c, { invertZ: 0 }).text, u = X.print(c, { invertZ: 1 }).text;
  ok(/FindInterfaceAt 0\r\n0 1 1\.5\r\n4 1 1\.5\r\nWrite\r\nAddZDrivePosition -0\.5\r\n0 2 1\.5/.test(t), "  written for its own setting it keeps its numbers: x 4, z 1.5, AddZDrivePosition -0.5");
  ok(/FindInterfaceAt 1\.5\r\n0 1 0\r\n-4 1 0\r\nWrite\r\nAddZDrivePosition 0\.5\r\n0 2 0/.test(u), "  for InvertZAxis 1: x -4, z 0 with FindInterfaceAt 1.5, AddZDrivePosition 0.5");
  ok((t.match(/^AddZDrivePosition/gm) || []).length === 2, "  the last step of the drive, with nothing behind it, is left out", (t.match(/^AddZDrivePosition.*$/gm) || []).join(","));
  ok(X.defaults({ objective: "63x-dill", resist: "ip-dip", job: c.result }).invertZ === 0 && X.defaults({ objective: "63x-dill" }).invertZ === 1 && X.defaults({ objective: "63x" }).invertZ === 0, "the setting that is taken: what the job says, else 1 for dip-in and 0 for oil");
}
{
  const c = job(HEAD + "0 0 0.5\n1 0 10.5\nWrite\nMoveStageX 30\nFindInterfaceAt 0.5\nAddZDrivePosition 3\n0 0 0.5\n1 0 0.5\nWrite\n"), t = X.print(c, { invertZ: 0 }).text, k = t.slice(t.indexOf("\r\nInvertZAxis"));
  ok(k.slice(k.indexOf("\r\nFindInterfaceAt") + 2).replace(/\r\n/g, "|") === "FindInterfaceAt 10|0 0 10|-1 0 0|Write|MoveStageX -30|FindInterfaceAt 10|AddZDrivePosition -3|0 0 10|-1 0 10|Write|", "InvertZAxis 0, by hand: FindInterfaceAt 10 and z = 10 - height, x, MoveStageX and the drive with the other sign", k.replace(/\r\n/g, "|"));
  ok(/z counts down here: FindInterfaceAt 10 gives the glass the z 10/.test(plainText(t)) && !/below 0\. What a machine/.test(plainText(t)), "  and the file says how its z counts");
}
{
  const s = HEAD + "PiezoSettlingTime 20\nGalvoAcceleration 2\nMoveStageX 10\nWait 0.5\n0 0 0.5\n1 0 0.5\nWrite\nStageVelocity 100\nPause\n0 1 0.5\n1 1 0.5\nWrite\nMoveStageX -10\n", t = X.print(job(s), {}).text;
  ok(/PiezoSettlingTime 20\r\nGalvoAcceleration 2\r\nStageVelocity 200/.test(t) && /Write\r\nStageVelocity 100\r\nPause\r\n/.test(t) && /Wait 0\.5/.test(t), "settling time, acceleration, stage speed, Wait and Pause of the job are kept");
  ok((t.match(/MoveStageX/g) || []).length === 1, "a stage move with nothing behind it is left out");
}

{
  // 400 random jobs, half of them written for the InvertZAxis value that does not fit their objective: there x and z are turned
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
  // the same script written for InvertZAxis 0: x and z are turned, so what is printed has the hand of the numbers
  const w = job((HEAD0 + pre + HELIX).replace("0.5 + $a * 0.6", "9 - $a * 0.6").replace("At 0.5", "At 9")), a = read(X.print(w, { invertZ: 0 }).text, 1).list[0], b = read(X.print(w, { invertZ: 1 }).text, 1).list[0];
  const plain = []; for (let q = 0; q <= 12.5; q += 0.25) plain.push([5 * Math.cos(q), 5 * Math.sin(q), 9 - q * 0.6]);
  ok(Math.sign(hand3(plain)) === Math.sign(hand3(a.p)) && !differ([a], [b]) && a.raw.every((q, i) => Math.hypot(...q.map((v, k) => v - plain[i][k])) < 0.002), "a helix written for InvertZAxis 0 is saved with its own numbers, and the file for 1 is the same part");
  ok(!differ(ofLab(w.result.events), [a]) && Math.sign(hand3(ofLab(w.result.events)[0].p)) === Math.sign(hand3(plain)) && !X.check(w, { invertZ: 0 }).some((q) => /mirror image/i.test(q.id + q.text)) && !/mirror image/i.test(X.print(w, { invertZ: 0 }).text), "  and the picture of the lab is that part too: no text speaks of a mirror image");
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
{
  // the main power of a job whose power changes along its lines: the way at each power counts, not the strongest point of a line
  const main = (body) => { const c = job(HEAD + "PowerValuesOn\n" + body); return X.defaults({ objective: "63x-dill", resist: "ip-dip", job: c.result }).main; };
  const row = "0 0 0.5 45\n6 0 0.5 45\n6 0 0.5 70\n8 0 0.5 70\n8 0 0.5 45\n12 0 0.5 45\nWrite\n";
  ok(main(row) === 45, "powers along a line: 10 µm at 45 and 2 µm at 70 in one line make 45 the main power", String(main(row)));
  ok(main("0 0 0.5 0\n20 0 0.5 0\n20 0 0.5 52\n24 0 0.5 52\n24 0 0.5 0\n40 0 0.5 0\nWrite\n") === 52, "... and the way with the laser off is no power");
  const f = X.series(job(HEAD + "PowerValuesOn\n" + row), {}), top = f.marks.filter((m) => m.power * 70 / 45 > 100);
  ok(f.ok && !top.length && Math.max(...f.powers) <= 45 * 100 / 70 + 0.1, "... the copies of its dose test go around that power, and no line of them passes 100 %", f.powers.join(" "));
  const mains = { "test-block": 52, quadrupole: 64, "zigzag-cores": 40, "diamond-chain": 42 }, said = [];
  Object.keys(mains).forEach((id) => { const x = GROUP.get(id); if (!x) return; const r = G.run(x.script, { machine: { configuration: "dip-in" } }), m = X.defaults({ objective: x.objective, resist: x.resist, job: r }).main, fills = Math.max(...r.events.flatMap((e) => (e.points || []).map((q) => q.power || 0)).concat(0)); said.push(id + " " + m); if (!(m > 0) || (fills && m > fills + 1e-6)) said.push("WRONG"); });
  ok(said.indexOf("WRONG") < 0, "... the structures of the group with several powers have one", said.join(", "));
}
{
  // what a structure or a lesson says about sizes that the group wrote larger stands in the head of both files, and in no other's
  const c = job(PRE + PART), word = "These are the finished sizes. The group wrote larger ones: 90 % stay.", flat = (f) => f.text.replace(/\r\n% +/g, " ");
  c.finished = word; const p = X.print(c, {}), d = X.series(c, {}); delete c.finished;
  ok(p.ok && d.ok && flat(p).includes(word) && flat(d).includes(word) && !flat(X.print(c, {})).includes("finished sizes"), "the note on finished sizes stands in the head of the print file and of the dose test, only when there is one");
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
ok(!/[Rr]epair/.test(refused("a loop that is too long for the lab", PLAIN + "var $i = 0\nfor $i = 0 to 90000000\nset $i = $i + 0\nend\n", "too-long", /limit of the lab/).text), "  and nobody is told to repair it");
refused("laser power 0 all along", PLAIN.replace("LaserPower 50", "LaserPower 0"), "no-steps", /writes nothing/);
ok(refused("a point far outside the field", PLAIN + "0 0 0.5\n201 0 0.5\nWrite\n", "field", /field/).line === 12, "  it names the line");
refused("a point outside the piezo", PLAIN.replace("GalvoScanMode", "PiezoScanMode") + "0 0 0.5\n301 0 0.5\nWrite\n", "field", /300/);
{
  const c = job(PLAIN + "0 0 0.5\n143 0 0.5\nWrite\n"), q = X.check(c, {}).find((t) => t.id === "field"), f = X.print(c, {}), s = X.series(c, {});
  ok(q.level === "look" && q.line === 12 && /143/.test(q.text) && f.ok && f.proof.same && s.ok && s.proof.same && /Outside the good field/.test(f.text.replace(/\r\n% +/g, " ")), "outside the good field the lab asks, and the file says so", q.title);
  ok(X.check(job(PLAIN + "0 0 0.5\n100 0 0.5\nWrite\n"), {}).find((t) => t.id === "field").level === "fine", "at the edge of the field it is fine");
}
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
  ok(!f.ok && !t.ok && /Too tall for InvertZAxis 0/.test(f.why) && /AddZDrivePosition/.test(f.why) && X.print(tower, { invertZ: 1 }).ok, "a part of 250 µm: no file for InvertZAxis 0, a file for 1", f.why);
  refused("a job for InvertZAxis 0 that looks for the glass at 120", HEAD0.replace("At 0.5", "At 120") + "0 0 120\n1 0 120\nWrite\n0 0 0\n1 0 0\nWrite\n", "find-lens", /lens/);
  const k = job(HEAD0.replace("At 0.5", "At 20") + "0 0 20\n1 0 20\nWrite\n0 0 0\n1 0 0\nWrite\n");
  ok(one(k, "find-lens").level === "look" && /20 um nearer to the lens/.test(plainText(X.print(k, {}).text)) && /\r\nFindInterfaceAt 20\r\n/.test(X.print(k, {}).text), "  at 20 it keeps the value of the job, and check and file name the lens");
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
    ok([1, 0].every((z) => { const l = read(X.print(into, { invertZ: z }).text, 1).list; return l.length === 2 && l[1].p.every((p, i) => Math.abs(p[2] + 0.3) < 1e-6 && Math.abs(p[0] + [0, 10, 10][i]) < 1e-6); }), "and both files hold what the picture shows: x and z turned, 0.3 um inside the glass");
  }
  [1, 0].forEach((z) => { const f = X.print(dip, { invertZ: z }), d = differ(ofLab(dip.result.events), read(f.text, 1).list); ok(f.ok && !d && !/mirror|written for InvertZAxis/.test(plainText(f.text)) && one(dip, "no-invert"), "a dip-in job without InvertZAxis: the file for " + z + " gives the part of the picture, not its mirror image", d || undefined); });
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


/* ---------------------------------------------------------------- 10 z between 0 and 300 */
{
  // FindInterfaceAt K, z = K - height: K is the smallest step of 0.5 that keeps every z at or above 0
  const rod = (h) => HEAD + "0 0 0.2\n4 0 0.2\nWrite\n0 0 " + (0.5 + h) + "\n4 0 " + (0.5 + h) + "\nWrite\n", k = (h, z) => { const f = X.print(job(rod(h)), { invertZ: z === undefined ? 0 : z }), r = f.ok ? read(f.text, 1) : null; return r ? r.finds[0].v : f.why; }, lens = (h) => one(job(rod(h)), "find-lens", { invertZ: 0 });
  ok(k(9.5) === 9.5 && k(9.51) === 10 && k(10) === 10 && k(10.2) === 10.5 && k(49.9) === 50 && k(0.1) === 0.5 && k(49.9, 1) === 0.5, "InvertZAxis 0 on dip-in: the glass gets the smallest z, in steps of 0.5, that keeps the part above 0", [9.5, 9.51, 10, 10.2, 49.9, 0.1].map((h) => h + ": " + k(h)).join(", "));
  ok(!lens(10) && lens(10.2).level === "look" && /10\.5 µm nearer to the lens/.test(lens(10.2).text) && /360 µm/.test(lens(10.2).text) && lens(49.9).level === "look" && lens(50.1).level === "stop" && /AddZDrivePosition/.test(lens(50.1).text) && /save your script/.test(lens(50.1).text), "  fine up to 10, asked about from there to 50 with the reason, no file above 50", lens(50.1).text);
  ok(/380 µm/.test(one(job(rod(20), BIG), "find-lens", { invertZ: 0 }).text), "  the working distance is that of the objective");
  ok(["print", "series"].every((q) => !X[q](job(rod(60)), { invertZ: 0 }).ok && X[q](job(rod(60)), { invertZ: 1 }).ok) && X.script({ script: rod(60) }).ok, "  a part of 60 µm: nothing for 0, both files for 1, and the script can be saved");
  // z-drive steps only when the job has them: they stay, with the other sign
  const steps = job(HEAD + "for $i = 1 to 8\n0 0 0.2\n4 0 0.2\nWrite\n0 0 20.5\n4 0 20.5\nWrite\nAddZDrivePosition 20\nend\n"), t = X.print(steps, { invertZ: 0 }), r = read(t.text, 1);
  ok(t.ok && r.finds[0].v === 20 && r.drives.length === 7 && r.drives.every((d) => d === -20) && !differ(ofLab(steps.result.events), r.list) && !/AddZDrive/.test(X.print(job(rod(30)), { invertZ: 0 }).text.replace(/^%.*$/gm, "")), "  160 µm in z-drive steps of the job: made, the steps keep their size and turn their sign; no file gets steps of ours", t.why || r.z);
  // a job that is itself written for 0
  const keep = job(HEAD0.replace("At 0.5", "At 30") + "ZOffset 1\n0 0 29.5\n4 0 29.5\nWrite\n0 0 9\n4 0 9\nWrite\nAddZDrivePosition -20\n0 0 29\n4 0 29\nWrite\n"), kf = X.print(keep, { invertZ: 0 }), body = (f) => f.text.slice(f.text.search(/^FindInterfaceAt/m)).replace(/\r\n/g, "|");
  ok(body(kf) === "FindInterfaceAt 30|0 0 30.5|4 0 30.5|Write|0 0 10|4 0 10|Write|AddZDrivePosition -20|0 0 30|4 0 30|Write|" && !one(keep, "own-z"), "a job written for InvertZAxis 0 with all z in 0 to 300 keeps its FindInterfaceAt, z and z-drive steps", body(kf));
  const low = job(HEAD0.replace("At 0.5", "At 0") + "0 0 0.3\n4 0 0.3\nWrite\n0 0 -7.2\n4 0 -7.2\nWrite\n"), lf = X.print(low, {}), s7 = X.series(low, { copies: 2 });
  ok(body(lf) === "FindInterfaceAt 7.5|0 0 7.8|4 0 7.8|Write|0 0 0.3|4 0 0.3|Write|" && one(low, "own-z").level === "look" && /z of the job itself go from -7\.2 to 0\.3/.test(plainText(lf.text)) && s7.ok && !zBad(read(s7.text, 1), 0, 1), "  one that counts below 0 is moved, by as much for every z, and check and file say so", body(lf));
  const deep1 = job(HEAD.replace("At 0.5", "At 0") + "0 0 -0.4\n4 0 -0.4\nWrite\n0 0 1\n4 0 1\nWrite\n"), oil1 = job(HEAD0.replace("At 0.5", "At 0") + "0 0 -0.4\n4 0 -0.4\nWrite\n0 0 1\n4 0 1\nWrite\n", OIL);
  ok([deep1, oil1].every((c) => body(X.print(c, {})) === "FindInterfaceAt 0.4|0 0 0|4 0 0|Write|0 0 1.4|4 0 1.4|Write|" && one(c, "own-z").level === "look"), "a part that starts at z = -0.4 with the setting that fits, dip-in and oil: FindInterfaceAt goes up by 0.4");
  const high = one(job(HEAD0.replace("At 0.5", "At 120") + "0 0 120\n4 0 120\nWrite\n0 0 110\n4 0 110\nWrite\n"), "find-lens");
  ok(high.level === "stop" && /write FindInterfaceAt 10 and make every z 110 smaller/.test(high.text), "a FindInterfaceAt of the job above 50 is a stop, with the number that is enough", high.text);
  // the proof itself refuses a z that the piezo does not have
  const c = job(PLAIN), up1 = (d) => (t) => t.replace(/^FindInterfaceAt ([\d.]+)/m, (m, v) => "FindInterfaceAt " + (+v + d)).replace(/^(-?[\d.]+ -?[\d.]+) (-?[\d.]+)(?=\r)/gm, (m, a, z) => a + " " + +(+z + d).toFixed(3));
  ok(X.print(c, { tamper: up1(5) }).ok && !X.print(c, { tamper: up1(300) }).ok && /outside the 0 to 300/.test(X.print(c, { tamper: up1(300) }).why), "the same part at another height of the piezo is the same part; one that leaves the 300 µm is refused", X.print(c, { tamper: up1(300) }).why);
}
{
  // everything that is made, for both settings
  let seed = 7, n = 0; const bad = [], rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, f = (a, b) => (a + rnd() * (b - a)).toFixed(3), look = (g, z, native, name) => { if (!g.ok) return; n++; const r = read(g.text, native), d = r.errors[0] || zBad(r, z, native); if (d) bad.push(name + ": " + d); };
  for (let k = 0; k < 300; k++) {
    const m = [DIP, OIL, BIG][k % 3], native = m === OIL ? 0 : 1, inv = rnd() < 0.5 ? 0 : 1, sign = inv === native ? 1 : -1, a = [0, 0.5, +f(0, 30)][Math.floor(rnd() * 3)], tall = +f(0.5, 60);
    let s = "InvertZAxis " + inv + "\nGalvoScanMode\nContinuousMode\nLaserPower 40\nScanSpeed 9000\nFindInterfaceAt " + a + "\n";
    for (let i = 0; i < 5; i++) { const z = +(a + sign * (rnd() * tall - 2)).toFixed(3); s += f(-20, 20) + " " + f(-20, 20) + " " + z + "\n" + f(-20, 20) + " " + f(-20, 20) + " " + z + "\nWrite\n" + (rnd() < 0.2 ? "MoveStageX 60\nFindInterfaceAt " + a + "\n" : ""); }
    const c = job(s, m);
    [0, 1].forEach((z) => { const g = X.print(c, { invertZ: z }); look(g, z, native, "job " + k + " z" + z); if (!g.ok && !/Too tall|deep into|too much/.test(g.why)) bad.push("job " + k + ": " + g.why); if (k % 3 === 0 || k % 10 === 0) look(X.series(c, { invertZ: z, copies: 2 }), z, native, "dose test " + k + " z" + z); });
  }
  [["63x-dill", "ip-dip"], ["25x", "ip-s"], ["63x", "ip-dip"]].forEach(([objective, resist]) => [0, 1].forEach((z) => look(X.ladder({ objective, resist, invertZ: z }), z, objective === "63x" ? 0 : 1, "ladder " + objective + " z" + z)));
  ok(n > 700 && !bad.length, n + " print files, dose tests and ladders of 300 random jobs, both settings: no z outside 0 to 300, nothing nearer to the lens than allowed", bad.slice(0, 4).join(" | ") || undefined);
}

/* ---------------------------------------------------------------- 11 the header of the visitor's own job */
{
  const data = JSON.parse(fs.readFileSync(path.resolve(__dirname, "..", "..", "data", "gwl.json"), "utf8")), rows = {}; data.commands.forEach((c) => { rows[c.name] = c; });
  // written for this test; none of them is a file of somebody
  const LONG = "% made by Jane Example\r\n% System initialization\r\nInvertZAxis 1\r\nGalvoScanMode\r\nContinuousMode\r\nConnectPointsOff\r\nPerfectShapeOff\r\nInterfaceAccuracyHigh\r\nPiezoSettlingTime 15\r\nGalvoSettlingTime 2\r\nGalvoAcceleration 1.5\r\nStageVelocity 100\r\nXOffset 0\r\nYOffset 0\r\nZOffset 0\r\nPowerScaling 1.0\r\nPowerValuesOff\r\nTimeStampOn\r\n";
  const HEADERS = {
    short: ["InvertZAxis 1\nGalvoScanMode\nContinuousMode\nLaserPower 35\nScanSpeed 10000\n", "InvertZAxis 1|GalvoScanMode|ContinuousMode", 1],
    long: [LONG, "InvertZAxis 1|GalvoScanMode|ContinuousMode|ConnectPointsOff|PerfectShapeOff|InterfaceAccuracyHigh|PiezoSettlingTime 15|GalvoSettlingTime 2|GalvoAcceleration 1.5|StageVelocity 100|XOffset 0|YOffset 0|ZOffset 0|PowerScaling 1.0|PowerValuesOff|TimeStampOn", 1],
    variables: ["var $dill = 1\nlocal $acc = 0.5\nset $acc = 2 * $acc + 0.25\nvar $part = 4\nInvertZAxis $DiLL\nGalvoAcceleration $acc\nStageVelocity 10 * 20\nPowerScaling $nowhere\nLaserPower $part\n", "InvertZAxis 1|GalvoAcceleration 1.25|StageVelocity 200", 1],
    german: ["% Versuch vom 3. M\u00e4rz, Gr\u00f6\u00dfe 5 \u00b5m, f\u00fcr Frau Muster\nInvertZAxis 0 % Eint\u00e4uchen, 100 % sicher?\n\tGalvoScanMode\t% schnell\ncontinuousmode\npiezosettlingtime   10%ms\nGalvoAcceleration 1,5\n", "InvertZAxis 0|GalvoScanMode|ContinuousMode|PiezoSettlingTime 10", 0],
    unknown: ["InvertZAxis 0\nLaserTurboMode 3\nFastWarmup\nGalvoScanMode\nHeadTemperature $t\nInterfaceMin 200.005\npsPowerSlope 0.01\nTiltCorrectionOn\nStageVelocity 200\n", "InvertZAxis 0|GalvoScanMode|StageVelocity 200", 0],
    four: ["InvertZAxis 1\nGalvoScanMode\nContinuousMode\nPowerValuesOn % the fourth number\nGalvoAcceleration 1\n", "InvertZAxis 1|GalvoScanMode|ContinuousMode|PowerValuesOn|GalvoAcceleration 1", 1],
    shifts: ["InvertZAxis 0\nPiezoScanMode\nPulsedMode\nLineNumber 3\nLineDistance 200\nPolyLineMode 2\nPowerScaling 1.5\nXOffset 12\nYOffset -3\nZOffset 20\nGalvoXOffset 4\nPiezoZOffset 1\nDefocusFactor 1.05\n", "InvertZAxis 0|PiezoScanMode|PulsedMode|LineNumber 3|LineDistance 200|PolyLineMode 2|PowerScaling 1.5|XOffset 12|YOffset -3|ZOffset 20|GalvoXOffset 4|PiezoZOffset 1|DefocusFactor 1.05", 0],
    only: ["InvertZAxis 0", "InvertZAxis 0", 0],
    none: ["GalvoScanMode\nContinuousMode\nGalvoAcceleration 1\n", "GalvoScanMode|ContinuousMode|GalvoAcceleration 1", null],
    whole: [LONG + "FindInterfaceAt 0.5\r\nMoveStageX 50\r\nCenterStage\r\nReloadIni\r\nResetInterface\r\nWait 2\r\nMessageOut \"by Jane Example\"\r\ninclude \"C:\\Users\\Jane\\part.gwl\"\r\nLaserPower 40\r\nScanSpeed 20000\r\n0 0 0.5\r\n10 0 0.5\r\nWrite\r\nGalvoAcceleration 9\r\nInvertZAxis 0\r\n0 1 0.5\r\n10 1 0.5\r\nWrite\r\n", null, 1],
    branches: ["var $oil = 0\nInvertZAxis 1\nGalvoAcceleration 2\nStageVelocity 100\nif $oil == 1\nInvertZAxis 0\nset $v = 3\nelse\nfor $i = 1 to 2\nStageVelocity 300\nend\nend\nrepeat 2\nPiezoSettlingTime 7\nGalvoScanMode\nLineStartMode $v\n", "GalvoAcceleration 2|GalvoScanMode", null]
  };
  HEADERS.whole[1] = HEADERS.long[1];
  const wrong = [], names = Object.keys(HEADERS);
  names.forEach((n) => { const h = X.header(HEADERS[n][0]), again = X.header(h.text); if (!h.ok || h.text.replace(/\n/g, "|") !== HEADERS[n][1] || h.invertZ !== HEADERS[n][2]) wrong.push(n + ": " + h.text.replace(/\n/g, "|") + " " + h.invertZ); else if (again.text !== h.text || again.invertZ !== h.invertZ || again.left.length) wrong.push(n + ": not the same when it is read again"); });
  ok(!wrong.length, names.length + " headers of our own: the settings are taken, with variables worked out, and nothing else", wrong.join(" || ") || names.join(", "));
  const left = (n) => X.header(HEADERS[n][0]).left.join("; ");
  ok(/^LaserPower, ScanSpeed \(the job here has its own\)$/.test(left("short")) && /LaserTurboMode, FastWarmup, HeadTemperature \(not known to the lab\)/.test(left("unknown")) && /InterfaceMin, psPowerSlope, TiltCorrectionOn/.test(left("unknown")) && /GalvoAcceleration \(no value that can be read\)/.test(left("german")) && /PowerScaling \(no value/.test(left("variables")) &&
    /FindInterfaceAt, MoveStageX, CenterStage, Wait, MessageOut, include/.test(left("whole")) && /ReloadIni, ResetInterface/.test(left("whole")) && /from the first point on \(8 lines\)/.test(left("whole")) && /loops and conditions/.test(left("branches")), "  what is left out is said in a few words", [left("whole"), left("unknown"), left("branches")]);
  ok(["", "Dear all,\nplease find the report of Anna Muster attached.\n3D print of a tower\n", "<html><body><p>InvertZAxis=1</p></body></html>", "%PDF-1.4\n\u0000\u0001\u0002", "0 0 0\n1 0 0\nWrite\nInvertZAxis 1\n", "LaserPower 30\nFooBar\n", "InvertZAxis 7\nGalvoScanMode on\n", "{\"a\": [1, 2, 3]}", "$x $y $z\n".repeat(20000)].every((t) => { const h = X.header(t), f = X.ladder({ header: t || " " }), p = X.print(job(PLAIN), { header: t || " " }); return !h.ok && /No setting/.test(h.why) && h.invertZ === null && !f.ok && !p.ok && f.text === "" && /pasted header/.test(p.why) && X.check(job(PLAIN), { header: t || " " })[0].level === "stop"; }), "rubbish: no header, no file, and the reason");
  ok(!/Anna|Muster|report/.test(X.header("InvertZAxis 1\nAnna Muster\nMuster\nreport by Anna\n").left.join() + X.header("InvertZAxis 1\nAnna Muster\nMuster\n").missed.join()), "a word that is no command is counted, not repeated");
  // which commands may stand in it: from data/gwl.json, spelled as there; nothing that moves, writes, looks for the glass or changes the machine
  const value = (n) => (n === "PolyLineMode" || n === "LineStartMode" || n === "InvertZAxis" || n === "PerfectShape" ? " 1" : /Off$|On$|Mode$|High$|Low$|Default$|Quality$|Fast$|Intermediate$/.test(n) ? "" : " 3"), taken = data.commands.map((c) => c.name).filter((n) => X.header(n + value(n) + "\n").ok || X.header(n + "\n").ok || X.header(n + " 1\n").ok);
  ok(taken.length === 50 && taken.every((n) => /^(mode|exposure|position|interface|logging)$/.test(rows[n].group)) && !taken.some((n) => /^(Write|FindInterfaceAt|MoveStage|StageGoto|Goto|PiezoGoto|CenterStage|AddZ|ZDrive|SamplePosition|ChooseObjective|InterfaceM|InterfacePos|ResetInterface|MeasureTilt|TiltCorrectionOn|ManualTilt|ps|Recalibrate|ManualControl|ReloadIni|Start|Stop|include|repeat|Wait|Pause|Text|Add|Mult|StageScan|LogMode|LaserPower|ScanSpeed|ExposureTime|MessageOut|SaveMessages|CapturePhoto|PowerValues$)/.test(n)) && ["Recalibrate", "ChooseObjective 2", "MoveStageX 5", "FindInterfaceAt 0.5", "include a.gwl"].every((l) => !X.header(l).ok), taken.length + " commands of data/gwl.json may be taken, none of them moves, writes or looks for the glass", taken.join(" "));
  ok(taken.every((n) => { const f = X.ladder({ header: n + value(n) }); return f.ok && f.proof.same; }), "  each of them alone gives a ladder that passes the proof");

  // the files: every kind, for jobs of every kind. The part is the same, the header holds what was pasted and only what the file needs besides
  const JOBS = { lines: PRE + PART, columns: HEAD + "0 0 0.5 30\n3 0 0.5 45\nWrite\n0 1 0.5 40\n3 1 0.5 40\nWrite\nPowerValuesOff\n0 2 0.8\n3 2 0.8\nWrite\n", dots: HEAD + "PulsedMode\nExposureTime 2\n1 1 0.5\nWrite\nLaserPower 60\n1 2 0.5\nWrite\nContinuousMode\n0 0 0.5\n3 0 0.8\nWrite\n", moves: HEAD + "PiezoSettlingTime 20\n0 0 0.5\n3 0 0.5\nWrite\nMoveStageX 40\nFindInterfaceAt 0.5\nAddZDrivePosition 2\n0 0 0.5\n3 0 0.5\nWrite\n", piezo: HEAD.replace("GalvoScanMode", "PiezoScanMode").replace("10000", "100") + "100 50 0.5\n110 50 0.7\nWrite\n", other: HEAD0.replace("At 0.5", "At 5") + "0 0 5\n4 0 5\nWrite\n0 0 2\n4 1 2\nWrite\n" };
  const NEEDS = /^(InvertZAxis|GalvoScanMode|PiezoScanMode|ContinuousMode|PulsedMode|XOffset|YOffset|ZOffset|PowerScaling|LaserPower|ScanSpeed|ExposureTime|FindInterfaceAt|AddZDrivePosition|MoveStageX|MoveStageY|MessageOut|Write)$/, bad = []; let n = 0;
  names.forEach((h) => Object.keys(JOBS).concat("ladder").forEach((j) => (j === "ladder" ? ["ladder"] : j === "piezo" ? ["print"] : ["print", "series"]).forEach((kind) => [0, 1].forEach((z) => {
    const head = X.header(HEADERS[h][0]), o = { header: HEADERS[h][0], invertZ: z, copies: 2 }, c = j === "ladder" ? null : job(JOBS[j]), f = c ? X[kind](c, o) : X.ladder(o), want = head.invertZ === null ? z : head.invertZ, name = h + " " + j + " " + kind + " " + z;
    if (!f.ok || !f.proof.same) return bad.push(name + ": " + f.why);
    n++;
    const pasted = head.settings.map((g) => (j === "piezo" && g.name === "ConnectPointsOff" ? "ConnectPointsOn" : g.name)), r = read(f.text, 1, new Set(pasted)), top = r.header;
    if (r.errors.length) bad.push(name + ": " + r.errors[0]); else if (zBad(r, want, 1)) bad.push(name + ": " + zBad(r, want, 1));
    if (!top.includes("InvertZAxis " + want)) bad.push(name + ": InvertZAxis");
    if (kind === "print") { const d = differ(ofLab(c.result.events), r.list); if (d) bad.push(name + ": " + d); }
    Object.keys(r.commands).forEach((w) => { if (!NEEDS.test(w) && !pasted.includes(w) && !(j === "columns" && /^PowerValues/.test(w))) bad.push(name + ": " + w + " does not stand in the paste"); });
    pasted.forEach((w) => { if (!top.some((l) => l.split(" ")[0] === w) && !/^(Piezo|Galvo)ScanMode$|^PulsedMode$/.test(w)) bad.push(name + ": " + w + " is missing"); });
    if (head.four !== f.text.split("\r\n").filter((l) => /^-?\d/.test(l)).every((l) => l.split(" ").length === 4)) bad.push(name + ": columns");
    if (/Jane|Muster|M.rz|nowhere/.test(f.text)) bad.push(name + ": a remark of the paste stands in the file");
    if (/[^\x20-\x7e\r\n]/.test(f.text) || !/pasted into the lab/.test(plainText(f.text)) || !/NOT TRIED ON A MACHINE/.test(f.text)) bad.push(name + ": form");
  }))));
  ok(n > 240 && !bad.length, n + " files with these headers (print file, dose test, ladder): the same part, the pasted settings, and nothing else but what the file needs", bad.slice(0, 5).join(" | ") || undefined);
  const c = job(PRE + PART), f = X.print(c, { header: HEADERS.shifts[0] }), t = plainText(f.text), top = read(f.text, 1, new Set(["LineDistance", "PolyLineMode", "GalvoXOffset", "PiezoZOffset", "DefocusFactor"])).header;
  ok(["LineNumber 1", "PowerScaling 1.0", "XOffset 0", "YOffset 0", "ZOffset 0", "GalvoXOffset 0", "PiezoZOffset 0", "DefocusFactor 1", "GalvoScanMode", "ContinuousMode", "LineDistance 200"].every((l) => top.includes(l)) && /PowerScaling 1\.0 in place of 1\.5/.test(t) && /LineNumber 1 in place of 3/.test(t) && /XOffset 0 in place of 12/.test(t) && /PulsedMode \(the mode is that of the job\)/.test(t) && one(c, "header", { header: HEADERS.shifts[0] }).level === "look", "what would shift the part or change its dose is overruled, and the file says what", top.join("|"));
  const s = plainText(X.print(c, { header: HEADERS.only[0] }).text), own = plainText(X.print(c, {}).text);
  ok(/does not say PiezoSettlingTime, GalvoAcceleration, StageVelocity, PowerValuesOff, LineNumber, so this file does not either/.test(s) && /Does NanoWrite not know a line of the header\? Paste the top of a job/.test(own) && !/Does NanoWrite not know/.test(s) && !/LineNumber 1 stands/.test(s), "what our own header has and the paste has not is not written, and one remark says so; with our own header one sentence points to the paste");
  const u = one(c, "header", { header: HEADERS.unknown[0] });
  ok(u.level === "look" && /InterfaceMin, psPowerSlope, TiltCorrectionOn, 3 words that the lab does not know/.test(u.text) && /Not taken over from it: .*TiltCorrectionOn, 3 words that the lab does not know\./.test(plainText(X.print(c, { header: HEADERS.unknown[0] }).text)) && one(c, "header", { header: HEADERS.long[0] }).level === "fine", "a setting that was left out is named in the check and in the file, a word that the lab does not know is counted there (it may be a name); a plain header is fine", u.text);
  const keptHead = X.header(HEADERS.unknown[0]), later = X.print(c, { header: { text: keptHead.text, missed: keptHead.missed } });
  ok(later.ok && later.text === X.print(c, { header: HEADERS.unknown[0] }).text && !/Jane|2 words/.test(X.print(c, { header: { text: keptHead.text, missed: ["2 words of Jane", 5, null] } }).text), "a header that was kept as clean lines, with the names of what was left out, gives the same file");
  ok(X.defaults(Object.assign({ header: "InvertZAxis 0" }, DIP)).invertZ === 0 && X.print(c, { header: "InvertZAxis 0", invertZ: 1 }).name === "job_dip-in_z0_own_job.gwl" && X.print(c, { header: HEADERS.none[0], invertZ: 0 }).name === "job_dip-in_z0_own_job.gwl", "InvertZAxis in the paste answers the question about the z setting; without it the answer of the visitor counts");
  const oil = job(HEAD0 + LAYERS, OIL);
  ok(X.check(oil, { header: "InvertZAxis 1" })[0].id === "header" && ["print", "series"].every((k) => !X[k](oil, { header: "InvertZAxis 1" }).ok) && !X.ladder({ objective: "63x", header: "InvertZAxis 1" }).ok && X.print(oil, { header: "InvertZAxis 0" }).ok, "a dip-in header with an oil objective is refused", X.print(oil, { header: "InvertZAxis 1" }).why);
  ok(one(c, "settings", { header: "GalvoAcceleration 50" }).text.includes("The pasted header sets GalvoAcceleration 50") && !one(c, "settings", { header: "GalvoAcceleration 1" }), "unusual values of the paste are asked about");
  const wrongs = [(t) => t.replace("PiezoSettlingTime 15", "PiezoSettlingTime 16"), (t) => t.replace("PowerScaling 1.0", "PowerScaling 1.5"), (t) => t.replace("PerfectShapeOff", "InterfaceMin 1"), (t) => t.replace(/^XOffset 0/m, "XOffset 3")];
  ok(wrongs.every((fn) => !X.print(c, { header: LONG, tamper: fn }).ok) && !X.prove(X.print(c, { header: LONG }).text, X.exposures(c.result.events), DIP).same && X.prove(X.print(c, { header: LONG }).text, X.exposures(c.result.events), DIP, X.header(LONG)).same, "the proof knows the pasted lines and refuses any other");
}

{
  // what a second reader found in these files: every sentence of a file has to hold for that file
  const c = job(PRE + PART), LIFT = HEAD0.replace("At 0.5", "At 0"), top = (g) => plainText(g.text).split("\r\n%\r\n")[0];
  // a header of an oil job, pasted while a dip-in lens is chosen
  const q = one(c, "z-setting", { header: "InvertZAxis 0\nGalvoScanMode\n" }), q0 = one(c, "z-setting", { invertZ: 0 });
  ok(q && /^The header you pasted says 0\. .*0 for oil immersion.*Did that job print with oil\? Then choose the oil objective/.test(q.text) && /oil/.test(q0.text) && ["ladder", "print", "series"].every((k) => /OIL IMMERSION\. Did the job of the pasted header print with oil\? Then this file is wrong/.test(top(k === "ladder" ? X.ladder({ header: "InvertZAxis 0" }) : X[k](c, { header: "InvertZAxis 0" })))) &&
    /OIL IMMERSION/.test(top(X.print(c, { invertZ: 0 }))) && !/OIL IMMERSION/.test(top(X.print(c, {}))) && !/OIL IMMERSION/.test(top(X.print(job(HEAD0 + LAYERS, OIL), {}))), "InvertZAxis 0 with a dip-in objective: check and files ask whether that job was for oil", q && q.text);
  // the remark on z, held against the numbers of the file: glass K, height h, and what the z-drive has gone up
  const zTrue = (g) => { const t = top(g), m = /FindInterfaceAt (\S+) gives the glass the z (\S+),/.exec(t), r = read(g.text, 1), hi = Math.max(...r.list.map((e) => Math.max(...e.p.map((p) => p[2])))), ks = [...new Set(r.finds.map((f) => f.v))]; return !/z counts down here/.test(t) ? "no remark" : ks.length > 1 !== /K is not the same/.test(t) ? "several values" : r.drives.some(Boolean) !== /plus all that the z-drive has gone up by then/.test(t) ? "the z-drive" : m && (+m[1] !== ks[0] || ks.length > 1) ? "the number" : !r.drives.some(Boolean) && ks.length === 1 && hi > ks[0] + 1e-9 ? "a line above K" : ""; };
  const flat = "0 0 0\n4 0 0\nWrite\n0 0 -0.3\n4 0 -0.3\nWrite\n", drive = job(LIFT + "ZOffset 0.5\nfor $i = 1 to 5\n" + flat + "AddZDrivePosition -3\nend\n"), two = job(HEAD0.replace("At 0.5", "At 5") + "0 0 5.3\n5 0 5.3\nWrite\n0 0 4.7\n5 0 4.7\nWrite\nMoveStageX 50\nFindInterfaceAt 20\n0 0 20\n5 0 20\nWrite\n0 0 19.7\n5 0 19.7\nWrite\n"), said0 = [drive, two, c, job(HEAD + "AddZDrivePosition 10\n" + LAYERS)].map((j) => [X.print(j, { invertZ: 0 }), X.series(j, { invertZ: 0, copies: 2 })]).flat().concat(X.ladder({ invertZ: 0 })).map((g) => (g.ok ? zTrue(g) : g.why));
  ok(said0.every((t) => t === ""), "the remark on the z of a file for InvertZAxis 0 holds for that file: with z-drive steps, and with several FindInterfaceAt values", said0.join(" | "));
  // settings that act on the lines of a PiezoScanMode job, and that the proof cannot see
  const pz = job(HEAD.replace("GalvoScanMode", "PiezoScanMode").replace("10000", "100") + "100 50 0.5\n110 50 0.5\nWrite\n"), PZ = "InvertZAxis 1\nPiezoScanMode\nConnectPointsOff\nPointDistance 1000\nUpdateRate 1000\nAccelerationTime 5\nPerfectShapeOff\n", pf = X.print(pz, { header: PZ }), pq = one(pz, "header-piezo", { header: PZ });
  ok(pf.ok && /^ConnectPointsOn\r$/m.test(pf.text) && !/^ConnectPointsOff/m.test(pf.text) && /ConnectPointsOn in place of ConnectPointsOff/.test(top(pf)) && /PointDistance, UpdateRate, AccelerationTime set how the piezo goes along a line/.test(top(pf)) && pq && pq.level === "look" && /^PointDistance, UpdateRate, AccelerationTime stand in/.test(pq.text) && one(pz, "header", { header: PZ }).level === "look" &&
    !one(c, "header-piezo", { header: PZ }) && /^ConnectPointsOff\r$/m.test(X.print(c, { header: PZ }).text) && /ConnectPointsOn/.test(top(X.print(pz, {}))), "a PiezoScanMode job with a pasted header: ConnectPointsOff would write only the ends of a line and is overruled; what else the lab cannot work out is asked about, in check and file", pq && pq.text);
  // what the check says about names, against the file
  const own = job(HEAD.replace("ContinuousMode", "ContinuousMode\nPointDistance 50\nUpdateRate 900\nSettlingTime 4") + LAYERS), PD = { header: "InvertZAxis 1\nPointDistance 100\nUpdateRate 1000\n" }, sk = one(own, "skipped", PD), all = one(own, "skipped", { header: PD.header + "SettlingTime 4\n" });
  ok(/PointDistance, UpdateRate, SettlingTime/.test(one(own, "skipped").text) && sk && /print file: SettlingTime\./.test(sk.text) && !all && /^PointDistance 100\r$/m.test(X.print(own, PD).text), "the check \"not in the print file\" does not name a setting that the pasted header puts there", sk && sk.text);
  const says = X.headerSays || (() => ({ taken: [], changed: [] })), modes = (h, piezo) => says(X.header(h), piezo), hq = one(c, "header", { header: PZ });
  ok(!/begin with its settings: [^.]*PiezoScanMode/.test(hq.text) && /Changed: PiezoScanMode \(the mode is that of the job\)/.test(hq.text) && modes(PZ, false).changed.some((t) => /^PiezoScanMode/.test(t)) && modes(PZ, true).taken.includes("PiezoScanMode") && modes("GalvoScanMode", false).taken.includes("GalvoScanMode"), "a scan mode that the file does not have is not named as taken", hq.text);
  // two z settings with an included file between them, and a variable that such a file may change
  const inc = (h) => X.header(h), twoZ = inc("InvertZAxis 1\ninclude settings.gwl\nInvertZAxis 0\nGalvoScanMode\n"), varZ = inc("var $a = 1\ninclude settings.gwl\nInvertZAxis $a\nGalvoScanMode\nvar $b = 1\nGalvoAcceleration $b\n");
  ok(twoZ.invertZ === null && /InvertZAxis \(no value/.test(twoZ.left.join()) && varZ.invertZ === null && /GalvoAcceleration 1/.test(varZ.text) && inc("InvertZAxis 1\ninclude settings.gwl\nInvertZAxis 1\n").invertZ === 1 && inc("InvertZAxis 1\ninclude settings.gwl\nPiezoSettlingTime 20\n").invertZ === 1, "an included file between two different InvertZAxis lines, or before a variable is used: the question about z stays");
  // the remarks about what is left as it was
  const t1 = top(X.print(c, { header: "InvertZAxis 1\nGalvoScanMode\n" })), t2 = top(X.print(c, { header: "InvertZAxis 1\nDefocusFactor 1\n" + ["X", "Y", "Z"].map((a) => "Piezo" + a + "Offset 0\nGalvo" + a + "Offset 0\n").join("") }));
  ok(/Not reset here, because that job does not say it: DefocusFactor, the offsets of piezo and galvo/.test(t1) && !/Not reset here/.test(t2) && /DefocusFactor and the offsets of piezo and galvo/.test(top(X.print(c, {}))), "a pasted header that says nothing of DefocusFactor and the offsets: the file says that they are not reset");
  const col = job(HEAD + "PowerValuesOn\n0 0 0.5 30\n3 0 0.5 45\nWrite\n"), t3 = top(X.print(col, { header: "InvertZAxis 1\n" })), t4 = top(X.print(c, { header: "InvertZAxis 1\nif $x == 1\nPiezoSettlingTime 20\nend\nStageVelocity 100\n" }));
  ok(!/does not say [^.]*PowerValuesOff, LineNumber/.test(t3) && /does not say PowerValuesOn and PowerValuesOff, and this file needs them/.test(t3) && /Not taken over from it: PiezoSettlingTime\./.test(t4) && /does not say GalvoAcceleration, PowerValuesOff, LineNumber,/.test(t4), "what \"that job does not say\" is neither in the file nor among what was left out of the paste");
  const nm = X.header("Smith 12\nJohnSmith\nInvertZAxis 1\nend\nelse\nGalvoScanMode on\nSamplePosition 3\n"), t5 = top(X.print(c, { header: nm.text ? { text: nm.text, missed: nm.missed } : "" }));
  ok(!/Smith/.test(t5) && !/\bend\b[^.]*Ask|else/.test(nm.left.join()) && !/end \(|, end/.test(nm.left.join()) && !/Not taken over from it: [^.]*GalvoScanMode/.test(t5) && /Not taken over from it: SamplePosition, 2 words that the lab does not know\./.test(t5) && /go to the right sample yourself before Start/.test(t5), "a word that may be a name is not in the file, \"end\" is no setting, and SamplePosition of the paste is named", nm.missed.join(", ") + " | " + nm.left.join("; "));
  // names and words
  const n0 = X.print(c, {}).name, n1 = X.print(c, { header: "InvertZAxis 1" }).name, l1 = X.ladder({ header: "InvertZAxis 1" }).name, d1 = X.series(c, { header: "InvertZAxis 0" }).name;
  ok(n0 === "job_dip-in_job.gwl" && n1 === "job_dip-in_own_job.gwl" && l1 === "power_ladder_63x_ip-dip_dip-in_own_job.gwl" && d1 === "job_dip-in_z0_own_dose_test_job.gwl", "a file with a pasted header has a name of its own", [n1, l1, d1].join(" "));
  ok(/divide its number by 50 and multiply every power of the job by the result/.test(top(X.series(c, {}))), "a dose test of a job with several powers says by what to divide");
  const tall = one(job(HEAD + "0 0 0.5\n4 0 0.5\nWrite\n0 0 60\n4 0 60\nWrite\n"), "find-lens", { invertZ: 0 });
  ok(/our own rule/.test(tall.text) && /quote from a public job is 20\.3/.test(tall.text) && /save your script: it stays written for InvertZAxis 1/.test(tall.text), "the limit of 50 is called our own, and the way out says for which setting the script is written", tall.text);
}

/* ---------------------------------------------------------------- 12 the simulator, and the time it takes */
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
