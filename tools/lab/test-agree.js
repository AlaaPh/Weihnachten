#!/usr/bin/env node
/* One page, one answer: does every part of the print lab page say the same of one and the same job?
 *
 * Run:  node tools/lab/test-agree.js                 all jobs, in one browser (several minutes)
 *       node tools/lab/test-agree.js --only rules    the self-test alone (no browser, under a second)
 *       node tools/lab/test-agree.js --only plates,fills      groups; a slash names a job: --only plates/20
 *       options: --list (the jobs, nothing runs)   --root DIR (another copy of the site)   --minutes 12 (the watchdog)
 *                --dump FILE (what was read of every job, as JSON)   --replay FILE (judge such a file, no browser)
 * Needs playwright, as test-lab.js does. The page is opened from file://. One line per job; a job that disagrees is
 * named with the sentences that contradict each other. Exits non-zero when one does.
 *
 * Each job is run in the real page. Read are: the print report, the numbers of the job, the table of lines, the status
 * and the caption of the picture, the key of the picture, how each line is drawn in the Developed view (the arrays of
 * the player), the level cut with its legend, and in a lesson its list and its verdict. The verdict of the report
 * (its first item; for programs: its `facts`, see assets/lab/MODEL.md) is the only source. The rules:
 *
 *   C1  Nothing stays: every line and point has the fate 0, the volume that stays is 0, no loose parts are counted; the
 *       table, the numbers ("none"), the status and the picture (an empty glass) say so, and no lesson passes.
 *   C2  The print stands: no exposure that hardens has the fate 0 or 2 (what lies in the glass or never hardens has 0
 *       and is named as that), and the chart of the dose opens on a cut that meets polymer.
 *   C3  No verdict ("unknown"): every line that hardens has the fate 2, there is no volume that stays, the numbers say what
 *       hardens and "not judged", nothing "washes away" or "stays", and the picture draws the lines see-through.
 *   C4  The print stands in part: at least one exposure has the fate 1, and the volume that stays is that of the lines with
 *       the fate 1 (their own volume, within a third), or there is none, and the volume counted line by line is given.
 *   C5  A line below the threshold with nothing near it that could add to it has the fate 0 in a job of any size: empty glass
 *       in the picture, "below the threshold: stays liquid" in the table. One with the fate 1 is said to have hardened
 *       together with its neighbours.
 *   C6  The report's list of fills is there for every job with a hatched fill. A fill that did not close is drawn as its
 *       separate lines, and nothing says that it hardens together; where that was not looked at, nothing is claimed.
 *   C7  One volume, one figure: report, numbers and status print the same number, and the same count of loose parts.
 *   C8  Nothing prints NaN, Infinity, undefined, null, an empty bracket or a number with the digits of a rounding remainder;
 *       a sentence of the report begins with a capital, and passes that add up are named only where there is more than one.
 */
"use strict";
const fs = require("fs");
const path = require("path");

const arg = {};
for (let i = 2; i < process.argv.length; i++) {
  const m = /^--([a-z]+)$/.exec(process.argv[i]);
  if (!m) { console.error("not understood: " + process.argv[i]); process.exit(2); }
  const v = process.argv[i + 1];
  if (v === undefined || /^--/.test(v)) arg[m[1]] = true; else { arg[m[1]] = v; i++; }
}
const ROOT = path.resolve(typeof arg.root === "string" ? arg.root : path.join(__dirname, "..", ".."));
const PAGE = "file://" + path.join(ROOT, "lab", "index.html");
const L = require(path.join(ROOT, "assets", "lab", "lessons.js")), GROUP = require(path.join(ROOT, "assets", "lab", "group.js"));
["group-waveguides.js", "group-others.js"].forEach((f) => require(path.join(ROOT, "assets", "lab", f)));

/* ------------------------------------------------------------------------ the jobs --- */
const HEAD = "InvertZAxis 1\nGalvoScanMode\nContinuousMode\nPowerScaling 1.0\nFindInterfaceAt 0\n";
const r3 = (v) => String(Math.round(v * 1000) / 1000);
const line = (...p) => p.map((q) => q.map(r3).join(" ")).join("\n") + "\nWrite\n";
const at = (power, speed) => "LaserPower " + power + "\nScanSpeed " + (speed || 10000) + "\n";
/* a hatched plate or block, as a loop: o.x, o.y size; o.hatch, o.layer; o.n layers; o.z height of the first; o.cx, o.cy its middle;
   o.cross: every second layer is hatched along y; o.k makes the names of the variables its own */
function plate(o) {
  const k = o.k || "", hx = o.x / 2, hy = (o.y || o.x) / 2, cx = o.cx || 0, cy = o.cy || 0, z = o.z == null ? 0.2 : o.z;
  const rows = (o.cross ? "  if ($n" + k + " / 2) == floor($n" + k + " / 2)\n" : "") +
    "  for $y" + k + " = " + r3(cy - hy) + " to " + r3(cy + hy + 1e-4) + " step " + o.hatch + "\n    " + r3(cx - hx) + " $y" + k + " $z" + k + "\n    " + r3(cx + hx) + " $y" + k + " $z" + k + "\n    Write\n  end\n" +
    (o.cross ? "  else\n  for $y" + k + " = " + r3(cx - hx) + " to " + r3(cx + hx + 1e-4) + " step " + o.hatch + "\n    $y" + k + " " + r3(cy - hy) + " $z" + k + "\n    $y" + k + " " + r3(cy + hy) + " $z" + k + "\n    Write\n  end\n  end\n" : "");
  return at(o.power, o.speed) + "var $z" + k + " = 0\nvar $y" + k + " = 0\nvar $n" + k + " = 0\nfor $n" + k + " = 0 to " + (o.n - 1) + "\n  set $z" + k + " = " + z + " + $n" + k + " * " + o.layer + "\n" + rows + "end\n";
}
// single level lines along x: [y, power, z] each
const lines = (half, list) => list.map((q) => at(q[1], q[3]) + line([-half, q[0], q[2] == null ? 0.2 : q[2]], [half, q[0], q[2] == null ? 0.2 : q[2]])).join("");
const points = (list) => "PulsedMode\nExposureTime 1\n" + list.map((q) => "LaserPower " + q[3] + "\n" + line([q[0], q[1], q[2]])).join("") + "ContinuousMode\n";
const helix = (o) => at(o.power || 50, 5000) + "var $a = 0\nvar $hx = 0\nvar $hy = 0\nvar $hz = 0\nfor $a = 0 to " + r3(o.turns * 2 * Math.PI) + " step 0.1745\n  set $hx = " + (o.cx || 0) + " + " + o.r + " * cos($a)\n  set $hy = " + o.r +
  " * sin($a)\n  set $hz = " + o.z + " + $a * " + r3(o.pitch / (2 * Math.PI)) + "\n  $hx $hy $hz\nend\nWrite\n";

const jobs = [];
const job = (group, name, script, o) => jobs.push(Object.assign({ group, name, script }, o || {}));
const fill = { fill: true };

function writeJobs() {
  /* plates, 3 to 60 µm (an ordinary plate must get a verdict: `judged`) */
  [[30, 30, 0.5, 0.6, 5, 50], [30, 30, 0.5, 0.5, 5, 45], [25, 25, 0.5, 0.65, 5, 55], [40, 40, 0.5, 0.6, 5, 50], [20, 20, 0.25, 0.5, 4, 45], [12, 12, 0.3, 0.5, 6, 60], [10, 10, 0.2, 0.3, 4, 40], [6, 6, 0.2, 0.3, 5, 55],
    [3, 3, 0.2, 0.2, 5, 80], [60, 60, 0.5, 0.7, 2, 65], [15, 15, 0.4, 0.5, 1, 50], [30, 8, 0.35, 0.4, 3, 38]]
    .forEach((q) => job("plates", q[0] + " x " + q[1] + ", hatch " + q[2] + ", " + q[4] + " layers " + q[3] + " apart, " + q[5] + " %", HEAD + plate({ x: q[0], y: q[1], hatch: q[2], layer: q[3], n: q[4], power: q[5], z: q[5] < 45 ? 0.1 : 0.2 }), { fill: q[2] <= 0.36, judged: true }));
  /* blocks: taller, and those that a beginner gets wrong */
  job("blocks", "5 x 5 x 3, 0.2 x 0.3, 45 %", HEAD + plate({ x: 5, hatch: 0.2, layer: 0.3, n: 10, power: 45 }), { fill: true, judged: true });
  job("blocks", "10 x 10 x 3, 0.25 x 0.4, 50 %", HEAD + plate({ x: 10, hatch: 0.25, layer: 0.4, n: 8, power: 50 }), { fill: true, judged: true });
  job("blocks", "8 x 8, 0.3 x 0.6, 36 %, seven layers", HEAD + plate({ x: 8, hatch: 0.3, layer: 0.6, n: 7, power: 36, z: 0.1 }), fill);
  job("blocks", "layers 1.2 µm apart do not hold each other", HEAD + plate({ x: 10, hatch: 0.3, layer: 1.2, n: 4, power: 45 }), fill);
  job("blocks", "the first layer 1.5 µm above the glass", HEAD + plate({ x: 15, hatch: 0.3, layer: 0.4, n: 4, power: 50, z: 1.5 }), fill);
  job("blocks", "a small one that floats", HEAD + plate({ x: 4, hatch: 0.3, layer: 0.4, n: 4, power: 50, z: 2 }), fill);
  /* fills: a hole, a contour, crossed layers, too weak alone, several recipes */
  const hole = ["ZOffset 0.2", "ScanSpeed 10000", "LaserPower 100", "PowerValuesOn", "var $p = 45", "var $y = 0", "var $z = 0", "for $z = 0 to 5.6 step 0.5", "  for $y = -10 to 10 step 0.25", "    -10 $y $z $p",
    "    if abs($y) < 4", "      -4 $y $z $p", "      -4 $y $z 0", "      4 $y $z 0", "      4 $y $z $p", "    end", "    10 $y $z $p", "    Write", "  end", "end", ""].join("\n");
  job("fills", "a plate of 20 µm with a square hole, 0.25 x 0.5, 45 %", HEAD + hole, { fill: true, judged: true });
  const contour = (h, power, n, layer) => at(power) + "var $c = 0\nfor $c = 0.2 to " + r3(0.2 + (n - 1) * layer + 1e-3) + " step " + layer + "\n  " + [[-h, -h], [h, -h], [h, h], [-h, h], [-h, -h]].map((q) => q.join(" ") + " $c").join("\n  ") + "\n  Write\nend\n";
  job("fills", "a plate of 20 µm with a contour, 0.25 x 0.5, 45 %", HEAD + plate({ x: 20, hatch: 0.25, layer: 0.5, n: 4, power: 45 }) + contour(10.2, 45, 4, 0.5), fill);
  job("fills", "a plate of 8 µm with a contour, 0.2 x 0.3, 50 %", HEAD + plate({ x: 8, hatch: 0.2, layer: 0.3, n: 4, power: 50 }) + contour(4.1, 50, 4, 0.3), fill);
  job("fills", "crossed hatch, 8 µm, 0.25 x 0.4, 50 %", HEAD + plate({ x: 8, hatch: 0.25, layer: 0.4, n: 6, power: 50, cross: true }), fill);
  job("fills", "crossed hatch, 24 µm, 0.35 x 0.5, 45 %", HEAD + plate({ x: 24, hatch: 0.35, layer: 0.5, n: 4, power: 45, cross: true }), fill);
  job("fills", "dense, each line below the threshold, 34 %, 0.1 x 0.2", HEAD + plate({ x: 4, hatch: 0.1, layer: 0.2, n: 6, power: 34, z: 0 }), fill);
  job("fills", "dense, each line below the threshold, 20 µm, 34 %, 0.1 x 0.2", HEAD + plate({ x: 20, y: 10, hatch: 0.1, layer: 0.2, n: 3, power: 34, z: 0 }), fill);
  job("fills", "too weak, 24 %, 0.3 x 0.4", HEAD + plate({ x: 10, hatch: 0.3, layer: 0.4, n: 4, power: 24 }), fill);
  job("fills", "two blocks, one closes (70 %), one does not (38 %)", HEAD + plate({ x: 6, hatch: 0.25, layer: 0.4, n: 4, power: 70, cx: -6, k: "a" }) + plate({ x: 6, hatch: 0.25, layer: 0.4, n: 4, power: 38, cx: 6, z: 0.1, k: "b" }), fill);
  /* single lines, strong and weak, in small and in large fields */
  job("lines", "one line on the glass", HEAD + lines(4, [[0, 50]]));
  job("lines", "one upright line of 30 µm, slowly", HEAD + at(60, 5000) + line([0, 0, -0.5], [0, 0, 30]));
  job("lines", "one line below the threshold", HEAD + lines(4, [[0, 25]]));
  job("lines", "a weak line beside a strong one, 3 µm away", HEAD + lines(4, [[0, 50], [3, 28]]));
  job("lines", "strong and weak lines in a field of 120 µm", HEAD + lines(60, [[-40, 50], [-20, 28], [0, 45], [20, 33], [40, 60]]));
  job("lines", "only weak lines in a field of 100 µm", HEAD + lines(50, [[-30, 30], [0, 28], [30, 25]]));
  job("lines", "a grating of 40 lines, 1 µm apart, 40 µm long", HEAD + at(45) + "var $y = 0\nfor $y = 0 to 39\n  -20 $y 0.2\n  20 $y 0.2\n  Write\nend\n");
  job("lines", "two lines 0.2 µm apart, both at 33 %", HEAD + lines(4, [[-0.1, 33], [0.1, 33]]));
  job("lines", "one line at 90 %, over-exposed", HEAD + lines(4, [[0, 90], [2, 50]]));
  /* dose series */
  job("doses", "five lines, 30 to 94 %", HEAD + lines(5, [[-4, 30], [-2, 46], [0, 62], [2, 78], [4, 94]]));
  job("doses", "five lines, 25 to 45 %, 80 µm long", HEAD + lines(40, [[-8, 25], [-4, 30], [0, 34], [4, 38], [8, 45]]));
  job("doses", "three blocks at 30, 45 and 65 %", HEAD + plate({ x: 4, hatch: 0.25, layer: 0.4, n: 4, power: 30, cx: -7, k: "a" }) + plate({ x: 4, hatch: 0.25, layer: 0.4, n: 4, power: 45, k: "b" }) + plate({ x: 4, hatch: 0.25, layer: 0.4, n: 4, power: 65, cx: 7, k: "c" }), fill);
  job("doses", "upright lines, power along x and speed along y", HEAD + [30, 38, 46, 54, 62].map((p, i) => [2000, 6000, 18000, 54000].map((v, k) => at(p, v) + line([8 * i - 16, 8 * k - 12, 0], [8 * i - 16, 8 * k - 12, 5])).join("")).join(""));
  job("doses", "one plate whose power rises along each line, 30 to 70 %", HEAD + "PowerValuesOn\n" + at(100) + "var $y = 0\nfor $y = -3 to 3 step 0.2\n  -8 $y 0.2 30\n  -4 $y 0.2 40\n  0 $y 0.2 50\n  4 $y 0.2 60\n  8 $y 0.2 70\n  Write\nend\n", fill);
  job("doses", "a block at 100 % and 1 000 µm/s, over-exposed", HEAD + plate({ x: 8, hatch: 0.2, layer: 0.3, n: 7, power: 100, speed: 1000 }), fill);
  job("doses", "speeds from 2 000 to 60 000 µm/s at 45 %", HEAD + lines(5, [[-4, 45, 0.2, 2000], [-2, 45, 0.2, 10000], [0, 45, 0.2, 25000], [2, 45, 0.2, 60000]]));
  /* point exposures */
  job("points", "five on the glass", HEAD + points([-2, -1, 0, 1, 2].map((x) => [x, 0, 0.2, 40])));
  job("points", "one on the glass, one in the liquid", HEAD + points([[-1, 0, 0.2, 40], [1, 0, 3, 40]]));
  job("points", "all in the liquid", HEAD + points([[-1, 0, 3, 40], [1, 0, 3, 40]]));
  job("points", "too weak", HEAD + points([[-1, 0, 0.2, 5], [1, 0, 0.2, 5]]));
  job("points", "points and lines, far apart", HEAD + lines(20, [[-10, 50], [10, 28]]) + points([[0, 0, 0.2, 40], [3, 0, 4, 40], [6, 0, 0.2, 4]]));
  /* bridges and what floats */
  const post = (x, y, z, p) => at(p || 50, 5000) + line([x, y, 0], [x, y, z]);
  job("bridges", "a bar on two posts, and a loose one", HEAD + post(-2, -1, 1.5) + post(2, -1, 1.5) + lines(2.5, [[-1, 50, 1.5], [1, 50, 1.5]]));
  job("bridges", "one bar in the liquid", HEAD + lines(4, [[0, 50, 3]]));
  job("bridges", "a bar on two posts 40 µm apart", HEAD + post(-20, 0, 2) + post(20, 0, 2) + lines(20.5, [[0, 50, 2]]));
  job("bridges", "a plate that stands and a plate that floats beside it", HEAD + plate({ x: 12, hatch: 0.3, layer: 0.4, n: 3, power: 55, cx: -8, k: "a" }) + plate({ x: 12, hatch: 0.3, layer: 0.4, n: 3, power: 55, cx: 8, z: 3, k: "b" }), fill);
  job("bridges", "loose lines above a grating, 30 µm", HEAD + lines(15, [[-6, 50], [-3, 50], [0, 50], [3, 50], [6, 50], [-4.5, 50, 4], [1.5, 50, 4]]));
  job("bridges", "a roof that is too weak, on four posts", HEAD + [[-6, -3], [6, -3], [-6, 3], [6, 3]].map((q) => post(q[0], q[1], 4)).join("") + at(32) + "var $y = 0\nfor $y = -3 to 3 step 0.15\n  -6 $y 4\n  6 $y 4\n  Write\nend\n", fill);
  job("bridges", "lines at five powers between two blocks", HEAD + "var $s = 0\nvar $z = 0\nvar $y = 0\nvar $a = 0\nvar $b = 0\n" + at(50) + "for $s = -1 to 1 step 2\n  set $a = $s * 8 - 1.5\n  set $b = $s * 8 + 1.5\n  for $z = 0.1 to 4 step 0.3\n    for $y = -5 to 5 step 0.2\n      $a $y $z\n      $b $y $z\n      Write\n    end\n  end\nend\n" +
    lines(8, [[-4, 36, 3], [-2, 42, 3], [0, 50, 3], [2, 65, 3], [4, 28, 3]]), fill);
  job("bridges", "a post with a cap that is hatched too wide", HEAD + plate({ x: 2, hatch: 0.2, layer: 0.3, n: 17, power: 45, z: 0.1, k: "a" }) + plate({ x: 10, hatch: 0.5, layer: 0.6, n: 2, power: 45, z: 5, k: "b" }), fill);
  job("bridges", "an arch whose feet miss the glass by a rounding remainder", HEAD + at(50, 5000) + "var $a = 0\nvar $x = 0\nvar $z = 0\nfor $a = 0 to 3.1416 step 0.1309\n  set $x = 6 * cos($a)\n  set $z = 6 * sin($a)\n  $x 0 $z\nend\nWrite\n");
  /* helices */
  job("helices", "on a foot", HEAD + plate({ x: 10, hatch: 0.3, layer: 0.4, n: 1, power: 50 }) + helix({ r: 4, turns: 3, pitch: 3, z: 0.4 }), fill);
  job("helices", "from the glass up, without a foot", HEAD + helix({ r: 2, turns: 2, pitch: 2, z: 0.2 }));
  job("helices", "lifted off the glass", HEAD + helix({ r: 2, turns: 2, pitch: 2, z: 2 }));
  job("helices", "three on 40 µm, the last one lifted", HEAD + helix({ r: 3, turns: 2, pitch: 2, z: 0.2, cx: -20 }) + helix({ r: 3, turns: 2, pitch: 2, z: 0.2 }).replace(/var [^\n]*\n/g, "") + helix({ r: 3, turns: 2, pitch: 2, z: 3, cx: 20 }).replace(/var [^\n]*\n/g, ""));
  /* where the glass is */
  const small = (z) => plate({ x: 5, hatch: 0.3, layer: 0.4, n: 4, power: 50, z });
  job("glass", "a block written 5 µm into the glass", HEAD + small(-5), fill);
  job("glass", "a block that starts 0.6 µm in the glass", HEAD + small(-0.6), fill);
  job("glass", "a block lifted by ZOffset 3", HEAD.replace("FindInterfaceAt 0", "ZOffset 3\nFindInterfaceAt 0") + small(0.2), fill);
  job("glass", "FindInterfaceAt 0.5 with lines at 0.2", HEAD.replace("FindInterfaceAt 0", "FindInterfaceAt 0.5") + lines(4, [[-1, 50], [0, 50], [1, 50]]));
  job("glass", "InvertZAxis 0 on a dip-in objective", HEAD.replace("InvertZAxis 1", "InvertZAxis 0") + small(0.2), fill);
  // the same wedge of lines written for 0: x and z turned together, the glass at z = 20 (it stands as if written for 1)
  const wedge = (t, k) => [0, 1, 2, 3].map((n) => line([t * -3, n * 0.3, k + t * 0.2], [t * (n - 1), n * 0.3, k + t * 0.2])).join("");
  job("glass", "a wedge written for InvertZAxis 1", HEAD + at(50) + wedge(1, 0));
  job("glass", "the same wedge written for InvertZAxis 0, counted down from FindInterfaceAt 20", HEAD.replace("InvertZAxis 1", "InvertZAxis 0").replace("FindInterfaceAt 0", "FindInterfaceAt 20") + at(50) + wedge(-1, 20));
  job("glass", "a plate of 30 µm lifted by the z-drive", HEAD + "AddZDrivePosition 4\n" + plate({ x: 30, hatch: 0.5, layer: 0.5, n: 3, power: 50 }));
  /* large, and above the limits */
  const field = "var $x = 0\nvar $y = 0\nvar $e = 0\nfor $x = 0 to 59\n  set $e = $x + 0.7\n  for $y = 0 to 99\n    $x $y 0.2\n    $e $y 0.2\n    Write\n  end\nend\n";
  job("limits", "a field of 6 000 lines", HEAD + at(50) + field);
  job("limits", "6 000 lines, all lifted", HEAD + "ZOffset 4\n" + at(50) + field);
  job("limits", "a plate of 100 µm, hatch 0.5, in eight layers", HEAD + plate({ x: 100, hatch: 0.5, layer: 0.6, n: 8, power: 50 }));
  // (too much for a look at each line: this one may stay without a verdict, and then nothing on the page may give one)
  const wide = HEAD + plate({ x: 200, hatch: 0.5, layer: 0.6, n: 8, power: 50 });
  job("limits", "a plate of 200 µm, hatch 0.5, in eight layers", wide);
  job("limits", "the same plate in a lesson", wide, { lesson: "stitching" });
  job("limits", "the same line in a loop that does not end", HEAD + at(50) + "var $n = 0\nwhile $n < 1\n  -3 0 0.2\n  3 0 0.2\n  Write\nend\n", { stops: true });
  /* files, and jobs that stop */
  job("files", "a job with an included file", HEAD + at(50) + "include cross.gwl\nAddXOffset 6\ninclude cross.gwl\n", { files: { "cross.gwl": line([-2, 0, 0.2], [2, 0, 0.2]) + line([0, -2, 0.2], [0, 2, 0.2]) } });
  job("files", "an included file that is too weak", HEAD + "include weak.gwl\n", { files: { "weak.gwl": at(20) + line([-2, 0, 0.2], [2, 0, 0.2]) } });
  job("files", "an error on a late line", HEAD + lines(4, [[0, 50], [2, 50]]) + "-4 4 0.2\n4 4\nWrite\n", { stops: true });
  job("files", "an error in the included file, after a floating line", HEAD + at(50) + "include part.gwl\n", { files: { "part.gwl": line([-2, 0, 4], [2, 0, 4]) + "LaserPower\n" }, stops: true });
  /* a beginner's jobs, and other machines */
  job("beginner", "a block without InvertZAxis", "% my first job\nLaserPower 45\nScanSpeed 10000\nvar $z = 0\nvar $y = 0\nfor $z = 0.2 to 3 step 0.4\n  for $y = -4 to 4 step 0.3\n    -4 $y $z\n    4 $y $z\n    Write\n  end\nend\n", fill);
  job("beginner", "three lines at z = 0, nothing else", "-3 0 0\n3 0 0\nWrite\n-3 1 0\n3 1 0\nWrite\n-3 2 0\n3 2 0\nWrite\n");
  job("beginner", "nothing is written", HEAD + at(50) + "-3 0 0.2\n3 0 0.2\n");
  job("beginner", "laser power 0", HEAD + lines(4, [[0, 0], [2, 0]]));
  job("beginner", "a label", HEAD + at(50) + "TextFontSize 4\nTextLaserPower 50\nTextScanSpeed 10000\nTextPositionX -6\nTextPositionY 0\nTextPositionZ 0.2\nWriteText \"LAB\"\n" + line([-7, -2, 0.2], [7, -2, 0.2]));
  job("machines", "a plate with the 25x objective and IP-S", "InvertZAxis 1\nFindInterfaceAt 0\n" + plate({ x: 40, hatch: 0.6, layer: 1.2, n: 4, power: 70, z: 0.8, speed: 40000 }), { machine: { objective: "25x", resist: "ip-s" } });
  job("machines", "a grating with oil immersion", "InvertZAxis 0\nFindInterfaceAt 0\n" + lines(6, [[-2, 50], [0, 50], [2, 30]]), { machine: { objective: "63x", resist: "ip-dip" } });
  /* the page's own examples, the structures of the group, and the lessons */
  L.examples.forEach((x) => job("examples", x.id, x.script, { machine: { objective: x.objective, resist: x.resist, by: "example" } }));
  GROUP.list.forEach((x) => job("structures", x.id, x.script, { machine: { objective: x.objective, resist: x.resist, by: "structure" } }));
  L.lessons.forEach((l) => {
    job("starters", l.id, l.starter, { lesson: l.id });
    job("solutions", l.id, l.solution, { lesson: l.id, passes: true });
    const up = l.solution.replace(/^FindInterfaceAt [^\n]*\n/m, (m) => "ZOffset 1\n" + m), bare = l.solution.replace(/^InvertZAxis[^\n]*\n/m, "");
    if (up !== l.solution) job("lifted", l.id + ", with ZOffset 1", up, { lesson: l.id });
    if (bare !== l.solution) job("turned", l.id + ", without InvertZAxis", bare, { lesson: l.id });
  });
}

/* ---------------------------------------------------------- what the page says of a job --- */
/* Runs in the page: opens the job as a link or a lesson would, waits for the study and for the Developed view, and
   reads the cards as a visitor sees them (the text of what is shown), the facts of the report, and how the player
   draws each exposure. */
async function readPage(job) {
  const P = window.PrintLabPage, wait = (ms) => new Promise((r) => setTimeout(r, ms)), $ = (id) => document.getElementById(id);
  for (const k of Object.keys((P.state.free && P.state.free.files) || {})) P.removeFile(k);
  if (job.files) await P.addFiles(job.files);
  const s = await (job.lesson ? P.openLesson(job.lesson, job.script) : P.openFree(job.script, job.machine || {}));
  const out = { objective: P.state.objective, stopped: !!(s && s.result && s.result.stoppedAt) };
  if (!s || !s.job) { out.error = "the job did not run: " + $("run-state").textContent; return out; }
  const pl = P.player, end = performance.now() + 25000;
  if (pl && pl.job) {
    const soon = (q) => Promise.race([q, wait(Math.max(0, end - performance.now()))]);
    pl.pause();
    if (pl.mode !== "developed") await soon(pl.setPhase("developed"));
    await soon(pl.seek(1));
    // (the status is written with the picture: until then it says that it waits or works)
    while (performance.now() < end && s.job.segments.length + s.job.dots.length && !/^developed\b/.test((document.querySelector("#stage .s3d-status") || {}).textContent || "")) await wait(40);
  }
  const said = (n) => (n ? n.textContent.replace(/[\s\u00a0\u202f\u2009]+/g, " ").trim() : "");
  // the text of a card without what is hidden (a closed fold counts as shown: one click opens it)
  const text = (n) => { if (!n || n.closest("[hidden]")) return ""; const c = n.cloneNode(true); c.querySelectorAll("[hidden], input, select, canvas, script").forEach((x) => x.remove()); return said(c); };
  // an item of the report: its rating and its button stand apart from the sentence
  const item = (li) => { const c = li.cloneNode(true); c.querySelectorAll(".lab-rated, button").forEach((x) => { x.textContent = " [" + x.textContent + "] "; }); return said(c); };
  const all = (sel) => Array.from(document.querySelectorAll(sel));
  out.report = all("#report > li").map((li) => ({ code: li.dataset.code || "", level: li.dataset.level || "", title: said(li.querySelector("b")).replace(/\.$/, ""), text: item(li) }));
  out.numbers = all("#numbers > div").map((d) => [said(d.querySelector("dt")), said(d.querySelector("dd"))]);
  out.rows = all("#lines tbody tr").map((tr) => {
    const c = Array.from(tr.children).map(said), n = /× ([\d ]+)$/.exec(c[0]);
    return { line: c[0], n: n ? +n[1].replace(/ /g, "") : 1, power: c[1], says: c[c.length - 1] };
  });
  out.status = said(document.querySelector("#stage .s3d-status"));
  out.caption = said(document.querySelector("#stage .pl-caption"));
  out.key = all("#stage .pl-key > span").map(said);
  out.empty = text($("stage-empty"));
  out.legend = text($("sections")); out.others = { "run line": text($("run-state")), messages: text($("problems")), "table note": text($("lines-note")), machine: text($("machine")), chart: text($("chart-note")), lesson: text($("lesson-after")), log: text($("log")) };
  if (job.lesson) {
    out.lesson = { pass: P.grade ? P.grade.pass : null, verdict: said($("lesson-verdict")),
      steps: all("#lesson-steps li").map((li) => ({ ok: li.dataset.ok === "1", wait: li.dataset.pending === "1", text: said(li) })) };
  }
  // the facts of the verdict, and what the picture was given of them
  const first = (L => (L.report ? L.report(s) : window.PrintSim.inspect(s.job, s.dev)))(P.lessons)[0], f = (first && first.facts) || {};
  const list = (a) => (a ? Array.from(a) : null), plain = (v) => (v === undefined ? "absent" : typeof v === "number" && !isFinite(v) ? String(v) : v);
  const fills = (a) => (Array.isArray(a) ? a.map((q) => ({ closes: plain(q.closes), share: plain(q.share), joins: plain(q.joins), attached: plain(q.attached), hatch: plain(q.hatch), layer: plain(q.layer), power: plain(q.power), closesAt: plain(q.closesAt),
    of: q.flags ? q.flags.length : -1, lines: q.flags ? Array.from(q.flags).reduce((l, v, i) => { if (v) l.push(i); return l; }, []) : [] })) : null);
  const facts = (o) => ({ verdict: plain(o.verdict), keptVolume: plain(o.keptVolume), lineVolume: plain(o.lineVolume), washedParts: plain(o.washedParts), partsCounted: plain(o.partsCounted), fates: list(o.fates), dotFates: list(o.dotFates), fills: fills(o.fills) });
  out.facts = facts(f); out.outcome = P.outcome ? facts(P.outcome) : null;
  out.cell = s.field ? Array.from(s.field.cell) : null;
  // the exposures: segments, then points
  const r = (v) => Math.round(v * 1e5) / 1e5;
  out.segs = s.job.segments.map((g) => ({ a: g.a.map(r), b: g.b.map(r), w: r(g.width || 0), h: r(g.height || 0), dose: r(g.ratio), glass: !!g.glass, under: g.state === "under", ev: g.event }));
  out.dots = s.job.dots.map((d) => ({ a: d.at.map(r), b: d.at.map(r), w: r(d.width || 0), h: r(d.length || 0), dose: r(d.ratio), glass: !!d.glass, under: d.state === "under", ev: d.event }));
  out.strokes = (s.strokes || []).map((k) => k.event);
  // how the Developed view draws them: gone 0 drawn, 1 not there, 2 see-through; dashed: the ghost of a line below the threshold
  const D = pl && pl.job === s.job && pl.P;
  if (D) {
    const blank = () => ({ gone: -1 }), segs = out.segs.map(blank), dots = out.dots.map(blank);
    for (let k = 0; k < D.n; k++) (D.seg[k] >= 0 ? segs : dots)[D.seg[k] >= 0 ? D.seg[k] : -1 - D.seg[k]] =
      { gone: D.kind[2 * k + 1], dashed: D.kind[2 * k] === 1, inGlass: !!D.glass[k], w: r(2 * D.dim[4 * k]), h: r(2 * D.dim[4 * k + 1]), one: !!(D.merged && D.merged[2 * k] > 0) };
    let solid = 0;
    if (pl.developed && pl.developed.kept) { const K = pl.developed.kept; for (let i = 0; i < K.length; i++) if (K[i] > 0) solid++; }
    out.drawn = { mode: pl.mode, segs, dots, solid };
  }
  // the level cut: how much of it has the colour of polymer that stays, and of polymer that washes away
  const c = $("sec-level");
  if (c && c.width > 1 && !$("sections").hidden && !$("sections-pair").hidden) {
    const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data; let stays = 0, washes = 0;
    for (let i = 0; i < d.length; i += 4) { if (d[i] === 236 && d[i + 1] === 172 && d[i + 2] === 74) stays++; else if (d[i] === 110 && d[i + 1] === 118 && d[i + 2] === 150) washes++; }
    out.cut = { stays, washes };
  }
  return out;
}

/* ------------------------------------------------------------------------ the rules --- */
const RULE_OF = { nothing: "C1", none: "C1", stands: "C2", unknown: "C3", part: "C4" };
const LONG = 260;
const short = (t) => (t.length > LONG ? t.slice(0, LONG - 2) + " …" : t);
const say = (who, t) => who + ": “" + short(String(t)) + "”";
const some = (list, n) => list.slice(0, n || 3).join(", ") + (list.length > (n || 3) ? " and " + (list.length - (n || 3)) + " more" : "");

// which verdict a visitor reads in the headline of the report
function readVerdict(title) {
  if (/^The print stands in part\b/i.test(title)) return "part";
  if (/^The print stands\b/i.test(title)) return "stands";
  if (/^(Nothing (stays|hardens|to print)|Probably nothing)\b/i.test(title)) return "nothing";
  if (/\btoo coarse\b|\bnot judged\b|^No verdict\b/i.test(title)) return "unknown";
  return "";
}
// what a row of the table of lines says that became of the line
function readRow(t) {
  if (/in the glass: nothing hardens/.test(t)) return "glass";
  if (/stays liquid/.test(t)) return "liquid";
  if (/\d[\d ]* (stays?|wash(es)? away|(is|are) not known)\b.*\d[\d ]* (stays?|wash(es)? away|(is|are) not known)\b/.test(t) || /only in part/.test(t)) return "mixed";
  if (/not known|not judged/.test(t)) return "open";
  if (/wash(es|ed)? away|not attached/.test(t)) return "washes";
  if (/\bstays?\b/.test(t)) return "stays";
  return "silent";
}
const ROW = { glass: "it lies in the glass", liquid: "it stays liquid", mixed: "its pieces have different fates", open: "not known", washes: "it washes away", stays: "it stays", silent: "(nothing about what becomes of it)" };
const FATE = ["not there after development (0)", "stays (1)", "not known (2)"];
// every volume of a text, as printed ("1 234", "0.49"), without its spaces (and "2.10" is the number "2.1")
const same = (v) => { const t = v.replace(/(\d) (?=\d)/g, "$1").trim(); return /^\d+\.\d+$/.test(t) ? t.replace(/\.?0+$/, "") : t; };
const volumes = (t) => { const out = [], re = /(\d[\d ]*(?:\.\d+)?(?: × 10[⁻⁰¹²³⁴⁵⁶⁷⁸⁹]+)?) ?µm³/g; let m; while ((m = re.exec(t))) out.push(same(m[1])); return out; };
const partsIn = (t) => { const out = [], re = /(\d[\d ]*) loose parts?\b|\bin (\d[\d ]*) parts?\b|(?:^|[.:] )(\d[\d ]*) parts? \(/g; let m; while ((m = re.exec(t))) out.push(+(m[1] || m[2] || m[3]).replace(/ /g, "")); return out; };

/* The volume of a list of lines and points taken together, each with the cross-section it has alone and only above the
   glass: random places in each of them, weighted with the number of lines that a place lies in (so that what overlaps
   counts once). The random numbers are always the same. */
function ownVolume(list) {
  let seed = 12345;
  const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const E = list.filter((e) => e.w > 0 && e.h > 0 && !e.glass).map((e) => {
    const r = e.w / 2, s = e.h / 2, dx = e.b[0] - e.a[0], dy = e.b[1] - e.a[1], dz = e.b[2] - e.a[2], flat = Math.hypot(dx, dy), steep = flat < 0.05 * Math.abs(dz), dot = flat + Math.abs(dz) < 1e-9;
    const half = steep || dot ? 0 : Math.sqrt(s * s + (r * dz / flat) * (r * dz / flat));
    return { a: e.a, dx, dy, dz, r, s, half, flat, steep, dot, v: dot ? 4 / 3 * Math.PI * r * r * s : steep ? Math.PI * r * r * Math.abs(dz) : Math.PI * r * half * flat };
  });
  const total = E.reduce((v, e) => v + e.v, 0);
  if (!(total > 0)) return 0;
  const N = E.length > 3000 ? 800 : 2500;
  const holds = (e, x, y, z) => {
    const ux = e.dx / e.r, uy = e.dy / e.r, uz = e.dz / e.s, px = (x - e.a[0]) / e.r, py = (y - e.a[1]) / e.r, pz = (z - e.a[2]) / e.s, uu = ux * ux + uy * uy + uz * uz;
    const t = uu > 0 ? Math.max(0, Math.min(1, (px * ux + py * uy + pz * uz) / uu)) : 0, qx = px - t * ux, qy = py - t * uy, qz = pz - t * uz;
    return qx * qx + qy * qy + qz * qz <= 1;
  };
  let sum = 0;
  for (let i = 0, k = 0, upto = E[0].v; i < N; i++) {
    const w = (i + rnd()) / N * total;
    while (w > upto && k < E.length - 1) upto += E[++k].v;
    const e = E[k];
    let x, y, z, c, d, g;
    do { c = 2 * rnd() - 1; d = 2 * rnd() - 1; g = 2 * rnd() - 1; } while (c * c + d * d + (e.dot ? g * g : 0) > 1);
    if (e.dot) { x = e.a[0] + c * e.r; y = e.a[1] + d * e.r; z = e.a[2] + g * e.s; }
    else {
      const t = rnd();
      x = e.a[0] + t * e.dx; y = e.a[1] + t * e.dy; z = e.a[2] + t * e.dz;
      if (e.steep) { x += c * e.r; y += d * e.r; } else { x -= c * e.r * e.dy / e.flat; y += c * e.r * e.dx / e.flat; z += d * e.half; }
    }
    if (z < 0) continue;
    let n = 0;
    for (const o of E) if (o === e || holds(o, x, y, z)) n++;
    sum += 1 / n;
  }
  return total * sum / N;
}
// how close two exposures come to each other, sideways and in height (sampled along the shorter one); wide: the larger focus of the 25x
function apart(p, q, wide) {
  const lp = Math.hypot(p.b[0] - p.a[0], p.b[1] - p.a[1], p.b[2] - p.a[2]), lq = Math.hypot(q.b[0] - q.a[0], q.b[1] - q.a[1], q.b[2] - q.a[2]);
  if (lp > lq) return apart(q, p, wide);
  const m = Math.min(40, Math.ceil(lp / 0.3)), d = [q.b[0] - q.a[0], q.b[1] - q.a[1], q.b[2] - q.a[2]], dd = lq * lq;
  let best = Infinity;
  for (let i = 0; i <= m; i++) {
    const u = m ? i / m : 0, x = p.a[0] + u * (p.b[0] - p.a[0]), y = p.a[1] + u * (p.b[1] - p.a[1]), z = p.a[2] + u * (p.b[2] - p.a[2]);
    const t = dd > 0 ? Math.max(0, Math.min(1, ((x - q.a[0]) * d[0] + (y - q.a[1]) * d[1] + (z - q.a[2]) * d[2]) / dd)) : 0;
    const up = Math.abs(z - q.a[2] - t * d[2]);
    best = Math.min(best, Math.max(Math.hypot(x - q.a[0] - t * d[0], y - q.a[1] - t * d[1]) / (up < 0.15 ? 0.8 : 1.5), up / 4));
  }
  return best / (wide ? 2.5 : 1);                      // (below 1: closer than 0.8 µm at the same height, or than 1.5 µm sideways and 4 µm in height, where the light is a wide cone)
}

/** What of the page contradicts what: [{ rule, say: [sentence, ...] }]. `s` is what readPage() returned; `job` the entry of the list. */
function disagreements(s, job) {
  const out = [], bad = (rule, ...t) => { if (out.filter((o) => o.rule === rule).length < 6) out.push({ rule, say: t }); };
  if (s.error) { bad("run", s.error); return out; }
  const f = s.facts, head = s.report.filter((r) => r.code === "verdict")[0];
  if (!head) { bad("run", "the print report has no verdict", say("the report begins with", (s.report[0] || {}).text || "")); return out; }
  const title = say("report", head.title), read = readVerdict(head.title), V = f.verdict, R = RULE_OF[V] || "run";
  const segs = s.segs, dots = s.dots, n = segs.length + dots.length;
  const number = (name) => s.numbers.filter((q) => q[0].replace(/^Shown: p/, "P").replace(/^Shown: w/, "W") === name)[0] || null;
  const stays = number("Polymer that stays"), hardens = number("Polymer that hardens"), washed = number("Washed away");
  const spoken = s.report.filter((r) => /^(verdict|development|loose)$/.test(r.code)).map((r) => r.text).join(" ");

  /* ---- the headline and the facts */
  if (!RULE_OF[V]) bad("run", title, "facts: the verdict is “" + V + "”");
  else if (read !== V && !(read === "nothing" && V === "none") && !(V === "none" && !n)) bad(R, title, "facts: the verdict is “" + V + "”");
  if (job && job.judged && V === "unknown") bad("C3", say("report", head.text), "this is an ordinary job: it must get a verdict");
  if (f.partsCounted !== true && f.partsCounted !== false && n) bad(R, title, "facts: partsCounted is " + f.partsCounted + ", so nobody knows whether the pieces are counted");

  /* ---- fates: one entry per exposure, the same in the facts and in what the picture was told */
  const fs1 = f.fates || [], fd = f.dotFates || [];
  if (segs.length && fs1.length !== segs.length) bad(R, title, "facts: fates has " + (f.fates ? fs1.length : "no") + " entries for " + segs.length + " line segments");
  if (dots.length && fd.length !== dots.length) bad(R, title, "facts: dotFates has " + (f.dotFates ? fd.length : "no") + " entries for " + dots.length + " points");
  const o = s.outcome;
  if (n && !o) bad(R, title, "the picture was told nothing (PrintLabPage.outcome is empty)");
  if (n && o) {
    if (o.verdict !== V) bad(R, title, "the picture was told “" + o.verdict + "”");
    const same = (a, b) => !b || !b.length || (!!a && a.length === b.length && a.every((v, i) => v === b[i]));
    if (!same(o.fates, f.fates)) bad(R, title, "the picture was told other fates of the line segments than the report has" + (o.fates ? "" : " (none)"));
    if (!same(o.dotFates, f.dotFates)) bad(R, title, "the picture was told other fates of the points than the report has" + (o.dotFates ? "" : " (none)"));
    if (f.fills && (!o.fills || JSON.stringify(o.fills) !== JSON.stringify(f.fills))) bad("C6", "the report has " + f.fills.length + " hatched fill(s)", "the picture was told " + (o.fills ? "something else about them" : "of none"));
  }
  const E = segs.map((g, i) => Object.assign({ name: "line segment " + (i + 1), seg: i, fate: fs1[i], drawn: s.drawn ? s.drawn.segs[i] : null }, g))
    .concat(dots.map((d, i) => Object.assign({ name: "point " + (i + 1), seg: -1, fate: fd[i], drawn: s.drawn ? s.drawn.dots[i] : null }, d)));
  E.forEach((e) => { e.hard = !e.glass && !e.under && e.w > 0; });
  const hard = E.filter((e) => e.hard), count = (list, v) => list.filter((e) => e.fate === v), names = (list) => some(list.map((e) => e.name)) + (list.length > 1 ? " (" + list.length + " of " + n + ")" : "");
  const odd = E.filter((e) => e.fate !== undefined && e.fate !== 0 && e.fate !== 1 && e.fate !== 2);
  if (odd.length) bad(R, title, "facts: the fate of " + names(odd) + " is " + odd[0].fate);
  const inGlass = E.filter((e) => e.glass && (e.fate === 1 || e.fate === 2));
  if (inGlass.length) bad(R === "run" ? "C2" : R, names(inGlass) + ": wholly in the glass, where nothing hardens", "facts: " + FATE[inGlass[0].fate]);

  if (V === "nothing") {
    const wrong = E.filter((e) => e.fate !== undefined && e.fate !== 0);
    if (wrong.length) bad("C1", title, "facts: " + names(wrong) + " " + FATE[wrong[0].fate]);
    if (n && f.keptVolume !== 0) bad("C1", title, "facts: the volume that stays is " + f.keptVolume);
    if (f.partsCounted === true && f.washedParts > 0) bad("C1", title, "facts: " + f.washedParts + " loose parts are counted");
  }
  if (V === "stands") {
    const wrong = hard.filter((e) => e.fate !== 1);
    if (wrong.length) bad("C2", title, "facts: " + names(wrong) + " hardens and is " + FATE[wrong[0].fate]);
    const both = E.filter((e) => !e.hard && e.fate === 2);
    if (both.length) bad("C2", title, "facts: " + names(both) + " is " + FATE[2]);
  }
  if (V === "unknown") {
    const wrong = hard.filter((e) => e.fate !== 2);
    if (wrong.length) bad("C3", title, "facts: " + names(wrong) + " " + FATE[wrong[0].fate]);
    if (f.keptVolume !== null) bad("C3", title, "facts: the volume that stays is " + f.keptVolume);
  }
  if (V === "part") {
    const st = count(E, 1), wa = count(hard, 0);
    if (!st.length) bad("C4", title, "facts: no exposure stays (fate 1)");
    if (f.keptVolume === null || f.keptVolume === "absent") { if (!(f.lineVolume > 0)) bad("C4", title, "facts: neither a volume that stays nor one counted line by line"); }
    else if (st.length) {
      const own = ownVolume(st.filter((e) => e.hard)), inFill = {};
      (f.fills || []).forEach((q) => { if (q.hatch > 0 && q.layer > 0) q.lines.forEach((i) => { inFill[i] = q.hatch * q.layer; }); });
      const len = (e) => Math.hypot(e.b[0] - e.a[0], e.b[1] - e.a[1], e.b[2] - e.a[2]), filled = st.filter((e) => inFill[e.seg]);
      // (of a line centred below the surface only the top is in the resist, a strip some tens of nanometres high: the field knows
      // it to one sample in height and on each side, so that much is allowed on it; and a few nanometres of its height are a large part of so little.
      // A line that leads down into the glass leaves the round end of its cross-section above it.)
      const top = st.filter((e) => e.hard && Math.min(e.a[2], e.b[2]) < 0), tall = (k) => ownVolume(st.filter((e) => e.hard).map((e) => Object.assign({}, e, { h: e.h * k }))), strip = top.reduce((v, e) => v + (s.cell ? (e.w + 2 * s.cell[0]) * len(e) * s.cell[2] : 0) + (Math.max(e.a[2], e.b[2]) > -e.h / 2 && e.a[2] !== e.b[2] ? Math.PI / 12 * e.w * e.w * e.h : 0), 0);
      const least = top.length ? tall(0.85) : own, most = Math.max(top.length ? tall(1.15) + strip : own, filled.reduce((v, e) => v + inFill[e.seg] * len(e), 0) + ownVolume(st.filter((e) => e.hard && !inFill[e.seg])));
      // (lines too weak alone that hardened together, and are in no fill of the list, have no size of their own to add up)
      const unsized = st.some((e) => !e.hard && !inFill[e.seg]);
      if (!(f.keptVolume >= least / 1.34 && (unsized || f.keptVolume <= most * 1.34))) bad("C4", title, "facts: " + f.keptVolume.toPrecision(3) + " µm³ stay",
        "the " + st.length + " exposures that stay have " + own.toPrecision(3) + (most > 1.05 * own ? " to " + most.toPrecision(3) : "") + " µm³ of their own; " + wa.length + " others harden and wash away" + (wa.length ? " (" + ownVolume(wa).toPrecision(3) + " µm³)" : ""));
    }
    const share = /([\d.]+) % of the written path hardens without a hold/.exec(head.text);
    if (share && !dots.length) {
      const len = (l) => l.reduce((v, e) => v + Math.hypot(e.b[0] - e.a[0], e.b[1] - e.a[1], e.b[2] - e.a[2]), 0), is = 100 * len(wa) / len(E);
      if (Math.abs(is - share[1]) > 1.5) bad("C4", say("report", share[0] + " and washes away"), "facts: the line segments with the fate 0 are " + is.toFixed(1) + " % of the path");
    }
  }

  /* ---- C5: lines below the threshold */
  const weak = E.filter((e) => !e.glass && !e.hard && e.dose > 0 && e.dose < 0.95);
  const lonely = weak.length * E.length > 2e7 ? [] : weak.filter((e) => !E.some((q) => q !== e && !(q.ev === e.ev && Math.abs(q.seg - e.seg) <= 6) && apart(e, q, s.objective === "25x") < 1));
  const alone = {}; lonely.forEach((e) => { alone[e.name] = 1; });
  if (lonely.length) {
    const wrong = lonely.filter((e) => e.fate !== 0), seen = lonely.filter((e) => e.drawn && e.drawn.gone !== 1);
    if (wrong.length) bad("C5", names(wrong) + ": below the threshold (" + wrong[0].dose.toFixed(2) + " ×) with nothing near", "facts: " + FATE[wrong[0].fate]);
    if (seen.length) bad("C5", names(seen) + ": below the threshold (" + seen[0].dose.toFixed(2) + " ×) with nothing near", "picture: drawn " + (seen[0].drawn.gone === 2 ? "see-through" : "as standing") + " in the Developed view");
  }

  /* ---- the table of lines: a row per written line (equal neighbours share one), then the points */
  const byEvent = {}; E.forEach((e) => { if (e.seg >= 0) (byEvent[e.ev] = byEvent[e.ev] || []).push(e); });
  const check = (row, list) => {
    const says = readRow(row.says), H = list.filter((e) => e.hard), W = list.filter((e) => !e.hard && !e.glass), who = "line " + row.line + " at " + row.power;
    const T = say("table", who + ": " + row.says), whole = title + ", facts: ";
    if (!list.length) return true;
    let want, together = false;
    const kinds = (l) => l.map((e) => e.fate).filter((v, i, a) => a.indexOf(v) === i);
    if (!H.length && !W.length) want = ["glass"];
    else if (H.length) { const k = kinds(H); want = k.length > 1 ? ["mixed"] : [["washes", "stays", "open"][k[0]]]; if (k.length > 1 && V === "stands") want.push("stays"); }
    else { const k = kinds(W); together = k.length === 1 && k[0] === 1; want = k.length > 1 ? ["mixed"] : k[0] === 0 ? ["liquid", "washes"] : [["", "stays", "open"][k[0]]]; }      // (washes: hardened together, and without a hold)
    if (together && !W.every((e) => alone[e.name]) && !/hardened together with its neighbours/.test(row.says)) { bad("C5", T, whole + "below the threshold alone, and it stays: it hardened together with its neighbours"); return false; }
    const lone = !H.length && W.length > 0 && W.every((e) => alone[e.name]);
    if (lone) want = ["liquid"];                         // (whatever the facts say of it)
    if (want.indexOf(says) >= 0) return true;
    bad(lone ? "C5" : R, T, lone ? "below the threshold with nothing near: it stays liquid" : whole + ROW[want[0]]);
    return false;
  };
  let p = 0, d = 0, wrong = 0;
  if (n && !s.rows.length && (s.strokes.length || dots.length)) bad(R, title, "the table of lines is empty");
  s.rows.forEach((row) => {
    if (wrong > 2) return;
    if (p < s.strokes.length && d === 0) { for (let i = 0; i < row.n && p < s.strokes.length; i++, p++) if (!check(row, byEvent[s.strokes[p]] || [])) { wrong++; p += row.n - i; break; } }
    else if (d < dots.length) { if (!check(row, [E[segs.length + d++]])) wrong++; }
  });

  /* ---- the numbers of the job */
  if (n && (V === "nothing" || V === "stands" || V === "part" || V === "unknown")) {
    const N = stays ? say("numbers", stays.join(": ")) : "numbers: no line “Polymer that stays”";
    if (!stays) bad(R, title, N);
    else if (V === "nothing" ? !/^none\b/.test(stays[1]) : V === "unknown" ? !/not judged/.test(stays[1]) || volumes(stays[1]).length : V === "stands" ? !volumes(stays[1]).length : !volumes(stays[1]).length && !/\bpart\b/.test(stays[1])) bad(R, title, N);
    if (V === "unknown" && hard.length && !(hardens && volumes(hardens[1]).length)) bad("C3", title, "numbers: no line “Polymer that hardens” with a volume");
    if (V === "unknown" && washed) bad("C3", title, say("numbers", washed.join(": ")));
    if (V === "stands" && washed && !/^nothing\b/.test(washed[1])) bad("C2", title, say("numbers", washed.join(": ")));
  }

  /* ---- the picture: its status, and what is drawn */
  const status = say("status", s.status);
  if (n && !s.drawn) bad("run", title, "the picture does not show this job");
  if (n && s.drawn && V !== "none") {
    const good = { nothing: /\bnothing (stays|hardens|hardened|was exposed)\b/, stands: /\bthe print stands\b(?! in part)/, part: /\bthe print stands in part\b/, unknown: /\bnot judged\b/ }[V];
    if (good && !good.test(s.status)) bad(R, title, status);
    if ((V === "nothing" || V === "unknown") && /µm³ of polymer(?! that hardens)/.test(s.status)) bad(R, title, status);
    if ((V === "unknown" || V === "stands") && /wash(ed|es)? away/.test(s.status)) bad(R, title, status);
    if (V === "stands" && /not known/.test(s.status)) bad("C2", title, status);
    const nums = (re) => { const m = re.exec(s.status); return m ? (+(m[1] || "0").replace(/ /g, "")) + (+(m[2] || m[3] || "0").replace(/ /g, "")) : null; };
    const gone = nums(/(\d[\d ]*) line segments?(?: and (\d[\d ]*) points?)? washed away/), pts = nums(/· (\d[\d ]*) points? washed away/), open = nums(/(\d[\d ]*) line segments?(?: and (\d[\d ]*) points?)? not known/);
    const told = gone !== null ? gone : pts, W = hard.filter((e) => e.fate === 0).length, near = E.filter((e) => !e.hard && !e.glass && e.fate === 0).length;
    if (told !== null && told !== W) bad(near && told > W ? "C5" : R, status, "facts: " + W + " of the exposures that harden wash away" + (near ? ", " + near + " never hardened" : ""));
    if (open !== null && open !== count(E, 2).length) bad(R, status, "facts: " + count(E, 2).length + " are not known");
    // the drawing: 1 is drawn, 0 is not there, 2 is see-through (a path in the glass keeps its faint trace)
    if (s.drawn.mode !== "developed") bad("run", "the picture did not come to the Developed view");
    const off = E.filter((e) => !e.glass && !alone[e.name] && e.drawn && e.fate !== undefined && e.drawn.gone !== [1, 0, 2][e.fate]);
    if (off.length) bad(R, title + ", facts: " + names(off) + " " + FATE[off[0].fate], "picture: " + ["drawn as standing", "not drawn", "drawn see-through"][off[0].drawn.gone] + " in the Developed view");
    const ghost = E.filter((e) => !e.glass && e.fate === 1 && e.drawn && e.drawn.dashed);
    if (ghost.length) bad(R, "facts: " + names(ghost) + " " + FATE[1], "picture: drawn as the dashed trace of a line that did not harden");
    if (V === "nothing" && s.drawn.solid > 0) bad("C1", title, "picture: polymer is drawn on the glass (" + s.drawn.solid + " samples)");
    const maybe = s.key.filter((k) => /not known/.test(k));
    if (maybe.length && !count(E, 2).length) bad(R, say("key of the picture", maybe[0]), "facts: every line has a fate that is known");
  }

  /* ---- the level cut */
  if (s.cut && n) {
    const c = s.cut, sum = c.stays + c.washes, cut = "level cut: " + c.stays + " picture points have the colour of polymer that stays, " + c.washes + " that of polymer that washes away";
    if (V === "nothing" && c.stays > 0) bad("C1", title, cut);
    if (V === "stands" && c.washes > 0.05 * sum) bad("C2", title, cut);
    if (V === "unknown" && sum > 0) bad("C3", title, cut);
    if (V === "part" && !hard.some((e) => e.fate === 0) && c.washes > 0.05 * sum) bad("C4", title + ", facts: no line that hardens washes away", cut);
  }
  // (the legend names polymer that washes away: then something washes away by the table, the numbers or the status too)
  if ((V === "stands" || V === "part") && /polymer that washes away/i.test(s.legend) && s.rows.length < 60 && !hard.some((e) => e.fate === 0) && !s.rows.some((r) => /^(washes|mixed)$/.test(readRow(r.says))) &&
    !(washed && volumes(washed[1]).length) && !/washed away/.test(s.status)) bad(R, title + ": in the table, the numbers and the status nothing washes away", say("legend of the cuts", (/[^.]*polymer that washes away/i.exec(s.legend) || [""])[0].trim()));
  if (V !== "unknown" && n) {
    const m = /[^.:]*\bcannot tell\b[^.]*/i.exec(spoken);
    if (m) bad(R, title, say("report", m[0].trim()));
  }
  if (V === "unknown") {
    const m = /[^.:]*\bpolymer that (stays|washes away)\b[^.]*/i.exec(s.legend);
    if (m) bad("C3", title, say("legend of the cuts", m[0].trim()));
    const w = /[^.]*\bwash(es|ed)? away\b[^.]*/i.exec(spoken);
    if (w) bad("C3", title, say("report", w[0].trim()));
  }

  /* ---- C1 and C7: loose parts are counted in the same way everywhere, or nowhere */
  const partsBy = [["report", spoken], ["numbers", washed ? washed[1] : ""], ["status", s.status]].map((q) => [q[0], partsIn(q[1]), q[1]]);
  const counted = partsBy.filter((q) => q[1].length);
  if (counted.length) {
    if (V === "nothing") bad("C1", title, "loose parts are counted all the same: " + counted.map((q) => q[0] + " " + q[1].join(", ")).join("; "));
    else if (f.partsCounted === false) bad("C7", "facts: the pieces are not counted", counted.map((q) => q[0] + ": " + q[1].join(", ") + " loose part(s)").join("; "));
    else if (counted.some((q) => q[1].some((v) => v !== counted[0][1][0]))) bad("C7", counted.map((q) => q[0] + ": " + q[1].join(", ") + " loose part(s)").join("; "));
  }

  /* ---- C7: the volume that stays */
  if (stays && V !== "nothing" && volumes(stays[1]).length) {
    const v = volumes(stays[1])[0], inReport = s.report.reduce((l, r) => l.concat(volumes(r.text)), []), st = /([^·,]*µm³ of polymer(?! that hardens))/.exec(s.status), inStatus = st ? volumes(st[1]) : [];
    if (typeof f.keptVolume === "number" && !/×/.test(v) && Math.abs(+v - f.keptVolume) > Math.max(0.06 * f.keptVolume, 0.0051)) bad("C7", say("numbers", stays.join(": ")), "facts: the volume that stays is " + f.keptVolume.toPrecision(3) + " µm³");
    if (inReport.indexOf(v) < 0) bad("C7", say("numbers", stays.join(": ")), say("report", (s.report.filter((r) => r.code === "development")[0] || head).text));
    if (inStatus.length && inStatus[0] !== v) bad("C7", say("numbers", stays.join(": ")), status);
    if (!inStatus.length && s.drawn && (V === "stands" || V === "part")) bad("C7", say("numbers", stays.join(": ")), status + " (no volume)");
  } else if (stays && /µm³ of polymer(?! that hardens)/.test(s.status) && V !== "nothing" && V !== "unknown") bad("C7", say("numbers", stays.join(": ")), status);
  if (hardens && volumes(hardens[1]).length && s.report.reduce((l, r) => l.concat(volumes(r.text)), []).indexOf(volumes(hardens[1])[0]) < 0) bad("C7", say("numbers", hardens.join(": ")), say("report", (s.report.filter((r) => r.code === "development")[0] || head).text));

  /* ---- C6: hatched fills */
  if (job && job.fill && !E.every((e) => e.glass)) {
    if (!f.fills) bad("C6", "this job has a hatched fill", "facts: no list of fills");
    else if (!f.fills.length) bad("C6", "this job has a hatched fill", "facts: the list of fills is empty");
  }
  const F = f.fills || [], closed = F.filter((q) => q.closes === true), openFills = F.filter((q) => q.closes !== true);
  F.forEach((q, i) => {
    if (q.of !== segs.length) bad("C6", "facts: fill " + (i + 1) + " has flags for " + q.of + " of " + segs.length + " line segments");
    if (q.closes !== true && q.closes !== false && q.closes !== null) bad("C6", "facts: fill " + (i + 1) + " says closes: " + q.closes);
    if (!q.lines.length) bad("C6", "facts: fill " + (i + 1) + " has no lines");
  });
  const did = s.report.filter((r) => r.code === "fill" && /did not close/.test(r.title))[0];
  if (did && f.fills && !F.some((q) => q.closes === false)) bad("C6", say("report", did.title), "facts: no fill of the list says that it did not close");
  if (!did && F.length && !s.report.some((r) => /^fills?$/.test(r.code)) && F.some((q) => q.closes === false) && V !== "nothing" && V !== "unknown") bad("C6", "facts: a fill did not close", "the report says nothing about it");
  const claim = /[^.·]*\b(harden(s|ed)? together|holds? together|as one body|one solid body)\b[^.·]*/i;
  [["status", s.status], ["caption", s.caption]].forEach((q) => {
    const m = claim.exec(q[1]);
    if (m && !closed.length) bad("C6", say(q[0], m[0].trim()), F.length ? "facts: " + (openFills[0].closes === null ? "whether the fill closes was not looked at" : "the fill did not close (" + (openFills[0].share > 0 ? Math.round(100 * openFills[0].share) + " % of its volume hardens" : "nothing hardens between its lines") + ")") : "facts: no fill that closes");
    // (one closed and one did not: a sentence on "the hatched fill" as if there were one only is true of the first and false of the second)
    else if (m && openFills.length && /\bthe hatched fill\b/i.test(m[0])) bad("C6", say(q[0], m[0].trim()), "facts: " + closed.length + " of " + F.length + " fills closed; which one is meant?");
  });
  if (s.drawn) {
    const isClosed = {}; closed.forEach((q) => q.lines.forEach((i) => { isClosed[i] = 1; }));
    openFills.forEach((q) => {
      const list = q.lines.filter((i) => !isClosed[i] && s.drawn.segs[i] && s.drawn.segs[i].gone === 0 && !segs[i].glass), one = list.filter((i) => s.drawn.segs[i].one), wide = list.filter((i) => E[i].hard && s.drawn.segs[i].w > 1.15 * Math.max(E[i].w, 0.06) && s.drawn.segs[i].w > 0.9 * q.hatch);
      if (one.length || wide.length) bad("C6", "facts: " + (q.closes === null ? "whether the fill closes was not looked at" : "the fill did not close"), "picture: " + (one.length || wide.length) + " of its lines are drawn as one closed body, " + s.drawn.segs[(one.length ? one : wide)[0]].w.toFixed(2) + " µm wide (hatch " + q.hatch + ")");
    });
    if (!f.fills) { const one = s.drawn.segs.filter((g) => g.one && g.gone === 0).length; if (one) bad("C6", "facts: no list of fills", "picture: " + one + " lines are drawn as one closed body"); }
  }

  /* ---- the lesson */
  if (s.lesson) {
    if (V === "nothing" && n && s.lesson.pass) bad("C1", say("report", head.text), say("lesson", s.lesson.verdict));
    if (V === "nothing" && n && /\bnearly\b/i.test(s.lesson.verdict)) bad("C1", title, say("lesson", s.lesson.verdict));
    if (job && job.passes && !s.lesson.pass) bad("run", "the stored solution does not pass", say("lesson", s.lesson.verdict + " " + s.lesson.steps.filter((q) => !q.ok).map((q) => q.text).join(" | ")));
    // (a line of the list that speaks of what stays on the glass; "the turns stay apart" does not)
    const holds = /\b(stays?|stands?|holds?)\b(?! (apart|in|inside|within|between|below|above|under|liquid|open|empty|clear|hollow|free)\b)/i, denied = /\bnot\b|nothing|washes away|too weak/i;
    if ((V === "nothing" || V === "unknown") && n) s.lesson.steps.filter((q) => q.ok && holds.test(q.text) && !denied.test(q.text)).slice(0, 2).forEach((q) => bad(R, title, say("lesson, ticked", q.text)));
    if (V === "stands") s.lesson.steps.filter((q) => !q.ok && /\((?:now )?(?:it|they|a part of it|all of it|\d+ parts?) wash(?:es)? away/.test(q.text)).slice(0, 2).forEach((q) => bad("C2", title, say("lesson, open", q.text)));
  }

  /* ---- C8: nothing that no reader can read */
  const JUNK = /\bNaN\b|\bInfinity\b|\bundefined\b|\bnull\b|\[object |\(\s*\)|\((?:now|about|from|at)\s*\)|(?:^|[\s(])(?:about|now) (?:µm|%|nm)|\d\.\d{7,}/;
  const texts = s.report.map((r) => ["report", r.text]).concat(s.numbers.map((q) => ["numbers", q.join(": ")]), s.rows.map((r) => ["table", r.line + " " + r.power + " " + r.says]), [["status", s.status], ["caption", s.caption], ["key of the picture", s.key.join(", ")], ["cuts", s.legend], ["empty stage", s.empty]],
    Object.keys(s.others || {}).map((k) => [k, s.others[k]]), s.lesson ? s.lesson.steps.map((q) => ["lesson", q.text]).concat([["lesson", s.lesson.verdict]]) : []);
  if ((V === "stands" || V === "part") && /On this cut nothing reaches the threshold/.test((s.others || {}).chart || "")) bad(R, title, say("dose along a cut", "On this cut nothing reaches the threshold."));
  const small = /[.!?] ([a-zµ][^.]*)/;
  s.report.forEach((r) => { const m = small.exec(r.text); if (m) bad("C8", "a sentence begins with a small letter", say("report", m[1])); });
  if (E.filter((e) => !e.glass).length === 1) { const p = s.report.filter((r) => /passes fall on the same place/i.test(r.text))[0]; if (p) bad("C8", "only one exposure of this job is in the resist", say("report", p.text)); }
  let junk = 0;
  texts.forEach((q) => { const m = JUNK.exec(q[1]); if (m && junk++ < 3) bad("C8", say(q[0], (m.index > 90 ? "… " : "") + q[1].slice(Math.max(0, m.index - 90), m.index + 60))); });
  return out;
}
module.exports = { disagreements, ownVolume, readRow, readVerdict };

/* -------------------------------------------------------------- do the rules see anything? --- */
/* Hand-made pages of small jobs that agree with themselves, and the same pages with one sentence, fact or line of the
   picture changed. The first must pass, and each of the others must be found, under the rule that it breaks. */
function selfTest() {
  const seg = (y, o) => Object.assign({ a: [-5, y, 0.2], b: [5, y, 0.2], w: 0.23, h: 0.7, dose: 2, glass: false, under: false, ev: y }, o || {});
  const drawnAs = (g, fate) => ({ gone: [1, 0, 2][fate], dashed: !!g.under && fate !== 1, inGlass: g.glass, w: g.under ? 0.07 : g.w, h: g.under ? 0.3 : g.h, one: false });
  const says = (g, fate) => (g.under ? (fate === 1 ? "stays: hardened together with its neighbours" : fate === 2 ? "below the threshold alone; not known whether its neighbours harden it" : "below the threshold: stays liquid") : ["hardens, but washes away", "stays", "hardens; not judged: see the print report"][fate]);
  function page(o) {
    const segs = o.segs, st = segs.filter((g, i) => o.fates[i] === 1 && !g.under), kept = o.kept !== undefined ? o.kept : ownVolume(st), v = kept ? kept.toFixed(1) : "", V = o.verdict;
    const facts = { verdict: V, keptVolume: V === "unknown" ? null : +v || 0, lineVolume: V === "unknown" ? 9.5 : "absent", washedParts: 0, partsCounted: V === "part", fates: o.fates, dotFates: null, fills: o.fills || [] };
    if (V === "part") facts.washedParts = 1;
    const head = { stands: "The print stands", part: "The print stands in part", nothing: "Nothing stays", unknown: "Too coarse for a verdict" }[V];
    const develop = { stands: v + " µm³ of polymer stay on the substrate.", part: v + " µm³ of polymer stay on the substrate.", nothing: "Nothing that hardened is connected to the substrate.", unknown: "Counted line by line, about 9.5 µm³ harden." }[V];
    const s = {
      report: [{ code: "verdict", level: "good", title: head, text: head + ". One sentence on why." }, { code: "development", level: "note", title: "Development", text: "Development. " + develop }]
        .concat(V === "part" ? [{ code: "loose", level: "warning", title: "Loose parts", text: "Loose parts. 1 part (1.2 µm³) hardened without a hold and washes away." }] : []).concat(o.items || []),
      numbers: (V === "unknown" ? [["Polymer that hardens", "about 9.5 µm³"], ["Polymer that stays", "not judged: see the print report"]] :
        [["Polymer that stays", V === "nothing" ? "none" : v + " µm³"], ["Washed away", V === "part" ? "1.2 µm³ in 1 part" : V === "nothing" ? "3.4 µm³" : "nothing"]]),
      rows: segs.map((g, i) => ({ line: String(i + 7), n: 1, power: "50 %", says: says(g, o.fates[i]) })),
      status: "developed: " + { stands: "the print stands, " + v + " µm³ of polymer", part: "the print stands in part, " + v + " µm³ of polymer, 1 loose part washed away", nothing: "nothing stays on the glass", unknown: "not judged · " + o.fates.filter((x) => x === 2).length + " line segments not known to be attached (drawn see-through)" }[V],
      caption: "63× dip-in, IP-Dip.", key: V === "unknown" ? ["not known to be attached"] : [], empty: "", legend: "Two cuts through the print", others: {},
      facts, outcome: JSON.parse(JSON.stringify(facts)), segs, dots: [], strokes: segs.map((g) => g.ev),
      drawn: { mode: "developed", segs: segs.map((g, i) => drawnAs(g, o.fates[i])), dots: [], solid: V === "nothing" ? 0 : 400 },
      cut: { stays: V === "stands" || V === "part" ? 900 : 0, washes: V === "part" ? 300 : 0 },
      lesson: { pass: V === "stands", verdict: V === "stands" ? "Passed." : "Not yet.", steps: [{ ok: V === "stands", wait: false, text: "Every line stays on the glass" }] },
    };
    return s;
  }
  const three = [seg(0), seg(3), seg(6)], weak = seg(9, { under: true, w: 0, h: 0, dose: 0.6 }), hatch = [];
  for (let i = 0; i < 8; i++) hatch.push(seg(0.3 * i));
  const together = hatch.map((g) => Object.assign({}, g, { under: true, w: 0, h: 0, dose: 0.9 }));
  const list = (closes, share) => [{ closes, share, joins: true, attached: true, hatch: 0.3, layer: 0.4, power: 40, closesAt: 55, of: 8, lines: [0, 1, 2, 3, 4, 5, 6, 7] }];
  const make = {
    stands: () => page({ verdict: "stands", segs: three.concat([weak]), fates: [1, 1, 1, 0] }),
    nothing: () => page({ verdict: "nothing", segs: three, fates: [0, 0, 0] }),
    unknown: () => page({ verdict: "unknown", segs: three.concat([weak]), fates: [2, 2, 2, 0] }),
    part: () => page({ verdict: "part", segs: three, fates: [1, 1, 0] }),
    "open fill": () => page({ verdict: "stands", segs: hatch, fates: hatch.map(() => 1), fills: list(false, 0.6), items: [{ code: "fill", level: "warning", title: "The fill did not close", text: "The fill did not close. 60 % of its volume hardens." }] }),
    "fill not looked at": () => page({ verdict: "stands", segs: hatch, fates: hatch.map(() => 1), fills: list(null, null) }),
    "closed fill of weak lines": () => { const s = page({ verdict: "stands", segs: together, fates: together.map(() => 1), fills: list(true, 1), kept: 9.6 }); s.drawn.segs.forEach((g) => { g.one = true; g.w = 0.33; g.h = 0.4; g.dashed = false; }); s.caption = "The lines of the hatched fill harden together."; return s; },
  };
  const J = { fill: true }, jobOf = (k) => (/fill/.test(k) ? J : {});
  let good = 0, bad = 0;
  const tell = (ok, name, why) => { if (ok) good++; else { bad++; console.log("FAIL  rules: " + name + "\n      " + why); } };
  Object.keys(make).forEach((k) => { const d = disagreements(make[k](), jobOf(k)); tell(!d.length, "a page that agrees with itself (" + k + ")", JSON.stringify(d)); });
  const cell = (s, name) => s.numbers.filter((q) => q[0] === name)[0];
  const cases = [
    ["C1", "nothing", "a line has the fate 1", (s) => { s.facts.fates[1] = s.outcome.fates[1] = 1; }],
    ["C1", "nothing", "the numbers give a volume that stays", (s) => { cell(s, "Polymer that stays")[1] = "0.4 µm³"; }],
    ["C1", "nothing", "a row of the table stays", (s) => { s.rows[0].says = "stays"; }],
    ["C1", "nothing", "the status counts a loose part", (s) => { s.status += ", 1 loose part washed away"; }],
    ["C1", "nothing", "the picture draws a line", (s) => { s.drawn.segs[2].gone = 0; }],
    ["C1", "nothing", "the picture keeps polymer on the glass", (s) => { s.drawn.solid = 12; }],
    ["C1", "nothing", "the lesson passes", (s) => { s.lesson.pass = true; s.lesson.verdict = "Passed."; }],
    ["C1", "nothing", "the lesson says that it is nearly done", (s) => { s.lesson.verdict = "Nearly: 1 of 4 still open."; }],
    ["C1", "nothing", "the lesson ticks that a line stays", (s) => { s.lesson.steps[0].ok = true; }],
    ["C2", "stands", "a line that hardens has the fate 2", (s) => { s.facts.fates[1] = s.outcome.fates[1] = 2; }],
    ["C2", "stands", "the chart of the dose opens beside the polymer", (s) => { s.others.chart = "On this cut nothing reaches the threshold."; }],
    ["C2", "stands", "a row of the table washes away", (s) => { s.rows[1].says = "hardens, but washes away"; }],
    ["C2", "stands", "a line is drawn see-through", (s) => { s.drawn.segs[0].gone = 2; }],
    ["C2", "stands", "the level cut paints it as washed away", (s) => { s.cut.washes = 800; }],
    ["C2", "stands", "the status says in part", (s) => { s.status = s.status.replace("stands", "stands in part"); }],
    ["C2", "stands", "the picture was told other fates", (s) => { s.outcome.fates[2] = 0; }],
    ["C3", "unknown", "some lines have a fate", (s) => { s.facts.fates[0] = s.outcome.fates[0] = 0; }],
    ["C3", "unknown", "there is a volume that stays", (s) => { s.facts.keptVolume = s.outcome.keptVolume = 660; cell(s, "Polymer that stays")[1] = "about 660 µm³ (estimate)"; }],
    ["C3", "unknown", "the status gives a volume and what washed away", (s) => { s.status = "developed: not judged, about 660 µm³ of polymer stay · 242 line segments washed away"; }],
    ["C3", "unknown", "a row of the table washes away", (s) => { s.rows[0].says = "hardens, but washes away"; }],
    ["C3", "unknown", "the picture draws a line as standing", (s) => { s.drawn.segs[1].gone = 0; }],
    ["C3", "unknown", "the legend names polymer that washes away", (s) => { s.legend = "Amber: polymer that stays. Grey: polymer that washes away."; }],
    ["C4", "part", "nothing has the fate 1", (s) => { s.facts.fates = [0, 0, 0]; s.outcome.fates = [0, 0, 0]; }],
    ["C4", "part", "the volume is that of all lines, also of those that wash away", (s) => { const v = ownVolume(three.concat([seg(9), seg(12)])); s.facts.keptVolume = s.outcome.keptVolume = +v.toFixed(1); s.report[1].text = s.report[1].text.replace(/[\d.]+ µm³/, v.toFixed(1) + " µm³"); cell(s, "Polymer that stays")[1] = v.toFixed(1) + " µm³"; s.status = s.status.replace(/[\d.]+ µm³/, v.toFixed(1) + " µm³"); }],
    ["C4", "part", "the line that washes away is said to stay", (s) => { s.rows[2].says = "stays"; }],
    ["C4", "part", "the report cannot tell what its verdict says", (s) => { s.report[1].text += " The samples cannot tell whether the rest touches polymer that stays."; }],
    ["C5", "stands", "a weak line far from the others is not known", (s) => { s.facts.fates[3] = s.outcome.fates[3] = 2; }],
    ["C5", "unknown", "a weak line far from the others is drawn see-through", (s) => { s.drawn.segs[3].gone = 2; }],
    ["C5", "stands", "a weak line far from the others is said to wash away", (s) => { s.rows[3].says = "hardens, but washes away"; }],
    ["C5", "closed fill of weak lines", "lines that hardened together are said to stay liquid", (s) => { s.rows[4].says = "below the threshold: stays liquid"; }],
    ["C6", "open fill", "the list of fills is missing", (s) => { s.facts.fills = s.outcome.fills = null; }],
    ["C6", "open fill", "it is drawn as one closed body", (s) => { s.drawn.segs.forEach((g) => { g.one = true; g.w = 0.33; }); }],
    ["C6", "open fill", "the caption says that it hardens together", (s) => { s.caption += " The lines of the hatched fill harden together: each is drawn as wide as the hatch distance."; }],
    ["C6", "fill not looked at", "the status says that it holds together", (s) => { s.status += " · the hatched fill holds together"; }],
    ["C6", "closed fill of weak lines", "a second fill that did not close is not told apart from the first", (s) => { const q = Object.assign({}, s.facts.fills[0], { closes: false, share: 0.4, lines: [6, 7] }); s.facts.fills[0].lines = [0, 1, 2, 3, 4, 5]; s.facts.fills.push(q); s.outcome.fills = JSON.parse(JSON.stringify(s.facts.fills)); [6, 7].forEach((i) => { s.drawn.segs[i].one = false; s.drawn.segs[i].w = 0.1; }); }],
    ["C6", "open fill", "the list says that it closed", (s) => { s.facts.fills[0].closes = s.outcome.fills[0].closes = true; }],
    ["C7", "stands", "the status rounds the volume in its own way", (s) => { s.status = s.status.replace(/([\d.]+) µm³/, (m, v) => Math.round(+v + 0.6) + " µm³"); }],
    ["C7", "stands", "the numbers print another volume than the report", (s) => { cell(s, "Polymer that stays")[1] = "2.9 µm³"; }],
    ["C7", "stands", "all of them print another volume than the facts", (s) => { s.facts.keptVolume = s.outcome.keptVolume = s.facts.keptVolume * 1.5; }],
    ["C7", "part", "the status counts other loose parts", (s) => { s.status = s.status.replace("1 loose part", "3 loose parts"); }],
    ["C7", "part", "pieces that the report does not count are counted", (s) => { s.facts.partsCounted = s.outcome.partsCounted = false; }],
    ["C8", "stands", "Infinity in a lesson", (s) => { s.lesson.steps[0].text += " (now Infinity to -Infinity µm wide)"; }],
    ["C8", "stands", "an empty bracket in a lesson", (s) => { s.lesson.steps[0].text += " (now )"; }],
    ["C8", "part", "NaN in the status", (s) => { s.status += ", NaN µm³ damaged"; }],
    ["C8", "stands", "a rounding remainder with all its digits", (s) => { s.others.messages = "z is -0.000044078461 µm here."; }],
    ["C8", "stands", "a sentence that begins with a small letter", (s) => { s.report[0].text += " more than 99 % of it was written above the damage limit."; }],
    ["C4", "part", "the legend of the cuts names polymer that washes away, and nothing else does", (s) => { s.facts.fates[2] = s.outcome.fates[2] = 1; s.segs[2] = Object.assign({}, weak); s.facts.fates[2] = s.outcome.fates[2] = 0; s.drawn.segs[2] = drawnAs(weak, 0); s.rows[2].says = says(weak, 0);
      s.facts.washedParts = s.outcome.washedParts = 0; s.report = s.report.slice(0, 2); cell(s, "Washed away")[1] = "nothing"; s.status = s.status.replace(/, 1 loose.*/, ""); s.cut.washes = 0; s.legend = "Amber: polymer that stays. Grey: polymer that washes away."; }],
    ["C8", "nothing", "undefined in the report", (s) => { s.report[0].text += " At line undefined."; }],
  ];
  cases.forEach(([rule, k, what, change]) => { const s = make[k](); change(s); const d = disagreements(s, jobOf(k)); tell(d.some((q) => q.rule === rule), rule + " does not see: " + what, "found instead: " + (JSON.stringify(d) || "nothing")); });
  const three4 = ownVolume([seg(0)]), exact = Math.PI / 4 * 0.23 * 0.7 * 10 * (0.5 + (4 / 7 * Math.sqrt(1 - 16 / 49) + Math.asin(4 / 7)) / Math.PI);
  tell(Math.abs(three4 / exact - 1) < 0.03, "the volume of one line on the glass", three4 + " instead of " + exact);
  tell(Math.abs(ownVolume([seg(0), seg(0)]) / exact - 1) < 0.03, "a line written twice counts once", ownVolume([seg(0), seg(0)]) + " instead of " + exact);
  tell(["C1", "C2", "C3", "C4", "C5", "C6", "C7", "C8"].every((r) => cases.some((c) => c[0] === r)), "every rule has a case", "");
  console.log((bad ? "FAIL  " : "ok    ") + "rules: " + (good + bad) + " hand-made pages and sums, " + cases.length + " of them with one contradiction each" + (bad ? ": " + bad + " wrong" : ": all seen"));
  return bad;
}

/* ------------------------------------------------------------------------ the run --- */
function wanted(j) {
  if (typeof arg.only !== "string") return true;
  return arg.only.split(",").some((w) => { const [g, k] = w.split("/"); return j.group === g.trim() && (k === undefined || j.name.toLowerCase().indexOf(k.trim().toLowerCase()) >= 0); });
}
async function main() {
  writeJobs();
  const list = jobs.filter(wanted), groups = jobs.map((j) => j.group).filter((g, i, a) => a.indexOf(g) === i);
  if (arg.list) { groups.forEach((g) => console.log(g + ": " + jobs.filter((j) => j.group === g).map((j) => j.name).join("; "))); console.log(jobs.length + " jobs, and the group rules (the self-test)"); return 0; }
  const self = typeof arg.only !== "string" || arg.only.split(",").some((w) => w.trim() === "rules");
  if (!self && !list.length) { console.error("no job is called " + arg.only + "; the groups: rules, " + groups.join(", ")); return 2; }
  let failed = self && selfTest() ? 1 : 0, passed = self && !failed ? 1 : 0;
  const tally = {}, read = [];
  const judge = (j, s, ms) => {
    const d = disagreements(s, j), name = j.group + "/" + j.name, f = s.facts || {};
    if (!d.length) { passed++; console.log("ok    " + name + "   [" + f.verdict + (f.keptVolume > 0 ? ", " + (+f.keptVolume.toPrecision(3)) + " µm³" : "") + (ms ? ", " + ms + " ms" : "") + "]"); return; }
    failed++;
    d.forEach((q) => { tally[q.rule] = (tally[q.rule] || 0) + 1; });
    console.log("FAIL  " + name + "   " + d.map((q) => "\n      " + q.rule + ": " + q.say.join("  <>  ")).join(""));
  };
  if (typeof arg.replay === "string") JSON.parse(fs.readFileSync(arg.replay, "utf8")).forEach((q) => { const j = jobs.filter((x) => x.group === q.group && x.name === q.name)[0]; if (j && wanted(j)) judge(j, q.said, 0); });
  else if (list.length) {
    const { chromium } = require("playwright");
    const browser = await chromium.launch();
    let over = false;
    const minutes = +arg.minutes > 0 ? +arg.minutes : 12;
    const dog = setTimeout(() => { over = true; console.log("WATCHDOG: " + minutes + " minutes are over; the jobs after this line were not run"); browser.close().catch(() => {}); setTimeout(() => process.exit(3), 4000).unref(); }, minutes * 60000);
    let page = null, errs = [];
    const open = async () => {
      if (page) await page.context().close().catch(() => {});
      // (a small picture: what is read of it does not depend on its size, and this is drawn without a graphics card)
      const ctx = await browser.newContext({ viewport: { width: 1000, height: 700 }, colorScheme: "light", reducedMotion: "reduce" });
      page = await ctx.newPage();
      page.on("pageerror", (e) => errs.push("script error: " + e.message));
      page.on("console", (c) => { if (c.type() === "error") errs.push("console: " + c.text()); });
      await page.goto(PAGE + "#lesson=free");
      await page.waitForFunction(() => window.PrintLabPage, null, { timeout: 30000 });
      await page.evaluate(() => window.PrintLabPage.ready);
    };
    try {
      for (const j of list) {
        if (over) break;
        if (!page) await open();
        errs = [];
        const t0 = Date.now();
        let s, timer = null;
        try { s = await Promise.race([page.evaluate(readPage, j), new Promise((r, no) => { timer = setTimeout(() => no(new Error("no answer within 60 s")), 60000); })]); }
        catch (e) { if (over) break; s = { error: "the page did not answer: " + e.message.split("\n")[0] }; await open().catch(() => { page = null; }); }
        clearTimeout(timer);
        if (errs.length && !s.error) s.error = errs.slice(0, 3).join("; ");
        read.push({ group: j.group, name: j.name, said: s });
        judge(j, s, Date.now() - t0);
      }
    } finally { clearTimeout(dog); await browser.close().catch(() => {}); }
    if (over) { failed++; }
    // (the colours of the level cut are looked for as the page paints them: when no job shows any, this file is out of date)
    const cuts = read.filter((q) => q.said.cut);
    if (read.length === jobs.length && !over) ["stays", "washes"].forEach((c) => { if (!cuts.some((q) => q.said.cut[c] > 0)) { failed++; console.log("FAIL  level cut: no job shows the colour of polymer that " + c + (c === "stays" ? "" : " away") + "; has the page changed its colours? Adapt readPage()"); } });
    const verdicts = {}; read.forEach((q) => { const v = (q.said.facts || {}).verdict || "no answer"; verdicts[v] = (verdicts[v] || 0) + 1; });
    console.log("note  verdicts of the reports: " + Object.keys(verdicts).map((v) => verdicts[v] + " " + v).join(", ") + (read.length === jobs.length && !verdicts.unknown ? ". No job is left without a verdict: the rule C3 was tried by the self-test only" : ""));
    if (typeof arg.dump === "string") fs.writeFileSync(arg.dump, JSON.stringify(read));
  }
  const rules = Object.keys(tally).sort();
  console.log(passed + " passed, " + failed + " failed" + (rules.length ? "   (" + rules.map((r) => r + ": " + tally[r]).join(", ") + ")" : ""));
  return failed ? 1 : 0;
}
if (require.main === module) main().then((c) => process.exit(c), (e) => { console.error("FAILED " + ((e && e.stack) || e)); process.exit(1); });
