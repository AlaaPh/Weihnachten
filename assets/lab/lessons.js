/* The lessons and examples of the print lab (lab/index.html), and the function that studies a
 * script for them.
 *
 *   LabLessons.tracks    [{ id, title, note, lessons: [..] }]: "Basics" (written here), "Build
 *                           waveguides" and "Build the infiltration base" (both in
 *                           assets/lab/waveguide-lessons.js, loaded before this file)
 *   LabLessons.lessons   the lessons of all tracks in one list, the basics first:
 *                        [{ id, track, number (in its track), title, goal, physics, module: { href, title },
 *                           starter, solution, hints: [..], check(study) -> [{ ok, text }], next,
 *                           machine: { objective, resist } it is made for, needs: [ids of the lessons to do
 *                           first], note (a marked remark), view (the places of the two cuts), look (the first
 *                           viewing angle), figure (a drawing: { svg, caption }), sizes (what the real part
 *                           measures: [name, µm, µm in the lesson, mark, page]) }]; from needs on all may be missing
 *   LabLessons.examples  [{ id, title, note, script, objective, resist }]
 *   LabLessons.study(script, { objective, resist, maxCells })   -> study, everything done at once
 *   LabLessons.begin(script, options) -> study without the dose field filled in; the page fills
 *                           study.field in slices (field.addUntil) and then calls
 *   LabLessons.finish(study)            development, and what became of every written line
 *   LabLessons.grade(lesson, study)  -> { pass, steps: [{ ok, text }], message }
 *
 * A study: { script, result (GWL.run), job (PrintSim.plan), field, dev (PrintSim.develop),
 *            fine (is the dose field fine enough to trust what it says about single lines?),
 *            strokes: one per exposed polyline that is not text:
 *              { line, points (on the sample, µm), power, speed, length, level, z, ratio, state,
 *                width, height, t0, t1 (when it is written, s), hardens,
 *                stays (true, false, or null when the field cannot say) } }
 *
 * Pure logic: no DOM. Works under node too (tools/lab/test-lab.js tunes the lessons with it).
 * Every number in a lesson text is what the model of assets/lab/sim.js gives (MODEL.md); the
 * lessons say so. Nothing here is a measured value of a real print.
 */
(function (root, factory) {
  "use strict";
  if (typeof module === "object" && module.exports) module.exports = factory(require("./gwl.js"), require("./sim.js"), require("./waveguide-lessons.js"));
  else root.LabLessons = factory(root.GWL, root.PrintSim, root.WaveguideLessons);
})(typeof self !== "undefined" ? self : this, function (GWL, Sim, waveguideLessons) {
  "use strict";

  /* ------------------------------------------------------------------ studying a script --- */

  function begin(script, o) {
    o = o || {};
    var resist = o.resist && Sim.resists[o.resist] ? o.resist : null;
    var objective = o.objective && Sim.objectives[o.objective] ? o.objective : null;
    if (!resist && !objective) { objective = "63x"; resist = "ip-dip"; }
    if (!objective) objective = Sim.resists[resist].objective || "63x";
    if (!resist) resist = Object.keys(Sim.resists).filter(function (k) { return Sim.resists[k].objective === objective; })[0] || "ip-dip";
    var obj = Sim.objectives[objective];
    var study = { script: String(script == null ? "" : script), objective: objective, resist: resist,
      result: null, job: null, field: null, dev: null, fine: false, strokes: [], done: false };
    study.result = GWL.run(study.script, { files: o.files || undefined,
      machine: { referencePowerMw: 50, fieldDiameter: obj.field, configuration: obj.immersion === "dip-in" ? "dip-in" : "oil" } });
    if (!study.result.ok) { study.done = true; return study; }
    study.job = Sim.plan(study.result.events, { objective: objective, resist: resist });
    var job = study.job;
    if (job.segments.length || job.dots.length) {
      study.field = Sim.field(job, { box: job.fieldBox, maxCells: o.maxCells || 300000 });
      study.fine = study.field.resolved !== false;
    }
    return study;
  }

  // Is there hardened, attached polymer at this point? Looks at the samples around it, because
  // the middle of a thin line can fall between two samples.
  function around(f, arr, x, y, z) {
    var nx = f.dims[0], ny = f.dims[1], nz = f.dims[2];
    var i = Math.round((x - f.box[0][0]) / f.cell[0]), j = Math.round((y - f.box[0][1]) / f.cell[1]), k = Math.round((z - f.box[0][2]) / f.cell[2]);
    for (var c = -1; c <= 1; c++) for (var b = -1; b <= 1; b++) for (var a = -1; a <= 1; a++) {
      var ii = i + a, jj = j + b, kk = k + c;
      if (ii < 0 || jj < 0 || kk < 0 || ii >= nx || jj >= ny || kk >= nz) continue;
      if (arr[ii + nx * (jj + ny * kk)] > 0) return true;
    }
    return false;
  }

  function finish(study) {
    if (study.done) return study;
    var job = study.job, f = study.field;
    if (f) study.dev = Sim.develop(f);
    var byEvent = {}, events = study.result.events, i, s;
    for (i = 0; i < job.segments.length; i++) { s = job.segments[i]; (byEvent[s.event] = byEvent[s.event] || []).push(s); }
    for (i = 0; i < events.length; i++) {
      var e = events[i];
      if (e.type !== "path" || e.text) continue;
      var segs = byEvent[e.index] || [];
      if (!segs.length) continue;
      var st = { event: e.index, line: e.line, firstLine: e.firstLine, power: e.power, speed: e.speed, stage: e.stage,
        points: e.points.map(function (p) { return [p[0] + e.stage[0], p[1] + e.stage[1], p[2]]; }),
        local: e.points, length: e.length, ratio: Infinity, width: Infinity, height: 0, state: "ok", level: true };
      var z0 = st.points[0][2], zmin = z0, zmax = z0;
      st.points.forEach(function (p) { zmin = Math.min(zmin, p[2]); zmax = Math.max(zmax, p[2]); });
      st.level = zmax - zmin < 1e-6; st.z = (zmin + zmax) / 2; st.zmin = zmin; st.zmax = zmax;
      var under = 0, over = 0;
      st.t0 = Infinity; st.t1 = -Infinity;
      segs.forEach(function (g) {
        st.t0 = Math.min(st.t0, g.t0); st.t1 = Math.max(st.t1, g.t1);
        st.ratio = Math.min(st.ratio, g.ratio); st.width = Math.min(st.width, g.width); st.height = Math.max(st.height, g.height);
        if (g.state === "under") under++; else if (g.state === "over") over++;
      });
      st.state = over ? "over" : under ? "under" : "ok";
      st.hardens = under < segs.length;
      st.stays = null; st.washes = null;
      if (study.dev && study.fine) {
        var kept = 0, washed = 0, n = 0;
        segs.forEach(function (g) {
          var len = Math.hypot(g.b[0] - g.a[0], g.b[1] - g.a[1], g.b[2] - g.a[2]);
          var m = Math.max(2, Math.min(40, Math.ceil(len / (2 * f.cell[0]))));
          for (var q = 0; q <= m; q++) {
            var u = q / m, x = g.a[0] + u * (g.b[0] - g.a[0]), y = g.a[1] + u * (g.b[1] - g.a[1]), z = Math.max(0, g.a[2] + u * (g.b[2] - g.a[2]));
            n++;
            if (around(f, study.dev.kept, x, y, z)) kept++; else if (around(f, study.dev.washed, x, y, z)) washed++;
          }
        });
        st.kept = n ? kept / n : 0; st.washed = n ? washed / n : 0;
        st.stays = st.kept > 0.9; st.washes = st.washed > 0.5;
      }
      study.strokes.push(st);
    }
    study.done = true;
    return study;
  }

  function study(script, o) {
    var s = begin(script, o);
    if (s.field) s.field.addUntil(Infinity, Infinity);
    return finish(s);
  }

  /* ----------------------------------------------------------------- helpers for checks --- */

  function fmt(v, d) {
    var t = (+v).toFixed(d == null ? 2 : d);
    if (t.indexOf(".") >= 0) t = t.replace(/0+$/, "").replace(/\.$/, "");
    return t === "-0" ? "0" : t;
  }
  function nm(um) { return Math.round(um * 1000) + " nm"; }
  function uses(study, word) {
    var lines = GWL.tokenize(study.script), w = word.toLowerCase();
    for (var i = 0; i < lines.length; i++) for (var j = 0; j < lines[i].length; j++) {
      var t = lines[i][j];
      if (t.kind !== "comment" && t.kind !== "space" && t.kind !== "string" && t.text.toLowerCase() === w) return true;
    }
    return false;
  }
  function straight(st) { return st.points.length === 2; }
  function dir(st) {
    var a = st.points[0], b = st.points[st.points.length - 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
  }
  // distance between two parallel straight lines in the plane, or null when they are not parallel
  function spacing(p, q) {
    var d = dir(p), e = dir(q);
    if (Math.abs(d[0] * e[1] - d[1] * e[0]) > 1e-3) return null;
    var a = p.points[0], b = q.points[0];
    return Math.abs((b[0] - a[0]) * d[1] - (b[1] - a[1]) * d[0]);
  }
  // when the focus passes the middle of a straight stroke (s)
  function midTime(k) { return k.t0 + k.length / 2 / k.speed; }
  // The net dose that several long parallel level lines leave at a point (MODEL.md, section 5.3): each
  // line's net dose alone from the closed form, added in the order in which the lines pass the point;
  // between two passes what is there fades as the model's memory says (memoryAfter: with the default
  // memory "fade" a net dose written a few milliseconds before is almost all still there, one written
  // a second before almost gone). The highest value reached counts. lines: [{ ratio, speed, z, at, t }],
  // at: the distance of the point from the line in the plane, t: when the line passes it (s).
  function netOfLines(study, lines, z) {
    var M = study.job.model, op = M.optics, order = lines.slice().sort(function (a, b) { return a.t - b.t; });
    var x = 0, peak = 0, t = 0;
    for (var j = 0; j < order.length; j++) {
      var k = order[j];
      if (j) x = M.memoryAfter(x, k.t - t);
      x += op.lineNetAt(k.ratio, M.lineQ(k.speed), k.at, z - k.z);
      t = k.t;
      if (x > peak) peak = x;
    }
    return peak;
  }
  // Two long parallel lines p and q, d apart, q passing g seconds after p: across the gap between
  // them, the lowest value of the highest net dose at any height. Below 1 a gap is left. (The weakest
  // point lies halfway only while the first line has hardly faded when the second comes.) seen(y), if
  // given, is what the dose field shows at the distance y from p; the larger of the two counts.
  function across(study, p, q, d, g, seen) {
    var zc = (p.z + q.z) / 2, worst = Infinity;
    for (var i = 0; i <= 32; i++) {
      var y = d * i / 32, best = seen ? seen(y) : 0;
      var two = [{ ratio: p.ratio, speed: p.speed, z: p.z, at: y, t: 0 }, { ratio: q.ratio, speed: q.speed, z: q.z, at: d - y, t: g }];
      for (var z = Math.max(0, zc - 1); z <= zc + 1 && best < worst; z += 0.01) {
        var v = netOfLines(study, two, z);
        if (v > best) best = v;
      }
      if (best < worst) worst = best;
    }
    return worst;
  }
  // the smallest distance at which two such lines leave a gap
  function smallestGap(study, p, q, g) {
    var lo = 0.02, hi = 1.5;
    for (var i = 0; i < 30; i++) { var mid = (lo + hi) / 2; if (across(study, p, q, mid, g) >= 1) lo = mid; else hi = mid; }
    return hi;
  }
  // how far beside a level line its net dose reaches (µm), from the closed form
  function netReach(model, percent, speed) {
    var r = model.lineRatio(percent, speed), q = model.lineQ(speed), y = 0;
    while (y < 2 && model.optics.lineNetAt(r, q, y, 0) > 0) y += 0.001;
    return y;
  }
  function noError(study) { return study.result && study.result.ok; }
  function nothingBurnt(study) { return study.strokes.every(function (s) { return s.state !== "over"; }); }
  function washedParts(study) { return study.dev ? study.dev.stats.washedParts : 0; }
  function keptVolume(study) { return study.dev ? study.dev.stats.keptVolume : 0; }
  function distinct(list, tol) {
    var out = [];
    list.slice().sort(function (a, b) { return a - b; }).forEach(function (v) { if (!out.length || v - out[out.length - 1] > (tol || 1e-6)) out.push(v); });
    return out;
  }

  var HEAD = "GalvoScanMode\nContinuousMode\nPowerScaling 1.0\n";
  // the memory of the standard resist (MODEL.md, section 5.3), from the model: the memory time in ms,
  // and how much of a net dose is left after a pause of one second, in percent
  var STD = Sim.model({ objective: "63x", resist: "ip-dip" });
  var MEMORY = fmt(STD.memoryTime * 1000, 0), LEFT1 = fmt(100 * STD.memoryAfter(1, 1), 0);
  function left(gap) { var v = 100 * STD.memoryAfter(1, gap); return v < 0.5 ? "almost nothing" : fmt(v, 0) + " %"; }
  function M(folder, title) { return { href: "modules/" + folder + "/index.html", title: title }; }

  /* --------------------------------------------------------------------------- lessons --- */

  var lessons = [];

  // 1 ---------------------------------------------------------------------------------------
  lessons.push({
    id: "line", title: "A point and a line",
    goal: "Expose the line that the two points describe. Then add a second trajectory with three points, so that it has a corner.",
    physics: "A GWL job is a list of points, x y z in micrometres, and settings. Points only collect. Write sends the focus along them with the laser on and empties the list. z is the height of the middle of the focus above the glass; a line is about three times taller than wide, like the focus (module 3), so at z = 0.2 its lower part reaches the glass and it sticks.",
    module: M("03-voxel", "The voxel: size and shape"),
    starter: [
      "% Lesson 1: a point and a line",
      "% The header every job starts with: how the focus moves, laser on between points",
      HEAD + "LaserPower 50          % percent of the reference power",
      "ScanSpeed 10000        % micrometres per second",
      "",
      "% two points: x y z in micrometres",
      "-3 0 0.2",
      "3 0 0.2",
      "% nothing is exposed yet: what is missing?",
      "",
    ].join("\n"),
    solution: [
      "% Lesson 1: a point and a line",
      HEAD + "LaserPower 50          % percent of the reference power",
      "ScanSpeed 10000        % micrometres per second",
      "",
      "% two points: x y z in micrometres",
      "-3 0 0.2",
      "3 0 0.2",
      "Write",
      "",
      "% three points: a line with a corner",
      "-3 1 0.2",
      "0 2.5 0.2",
      "3 1 0.2",
      "Write",
      "",
    ].join("\n"),
    hints: [
      "Points do nothing by themselves. Put a line with the single word Write after the second point.",
      "For the second trajectory write three point lines and then Write again. A trajectory with three points is two lines joined at the middle point.",
      "Keep z at 0.2 so that the new line also touches the glass.",
    ],
    check: function (s) {
      var st = s.strokes, corner = st.filter(function (k) { return k.points.length >= 3; });
      return [
        { ok: st.length >= 1 && st.some(function (k) { return k.length >= 2; }), text: "A line of at least 2 µm is exposed" + (st.length ? "" : ": the points are there, but no Write follows them") },
        { ok: corner.length >= 1, text: "A second trajectory with three or more points" },
        { ok: st.length >= 2 && st.every(function (k) { return k.stays !== false && k.hardens; }) && washedParts(s) === 0, text: "Everything hardens and stays on the glass" },
      ];
    },
    next: "Move both points of the first line up to z = 1 and look at the Developed view: the line no longer reaches the glass and washes away. Lesson 5 is about that.",
  });

  // 2 ---------------------------------------------------------------------------------------
  lessons.push({
    id: "threshold", title: "Find the threshold",
    goal: "Change the power series so that it brackets the threshold: the weakest line must not harden, the strongest must, and no two neighbouring powers may differ by more than 2 %. Then read the threshold from the report.",
    physics: "Resist hardens only where the dose reaches a threshold. In two-photon writing the dose grows with the square of the laser power, so a line appears suddenly as the power rises, and grows quickly after that. Every real resist and every machine has its own threshold; finding it with a series like this one is the first thing to do with a new resist. The number you find here is that of the model, not of a real print.",
    module: M("04-threshold", "The polymerization threshold"),
    starter: [
      "% Lesson 2: a power series",
      HEAD + "ScanSpeed 10000",
      "var $power = 0",
      "var $y = 0",
      "",
      "for $i = 0 to 4",
      "  set $power = 40 + $i * 10     % 40, 50, 60, 70, 80 percent",
      "  set $y = $i * 1.5 - 3",
      "  LaserPower $power",
      "  -3 $y 0                       % z = 0: the middle of the focus on the glass,",
      "  3 $y 0                        % so that even the thinnest line touches it",
      "  Write",
      "end",
      "",
    ].join("\n"),
    solution: [
      "% Lesson 2: a power series around the threshold",
      HEAD + "ScanSpeed 10000",
      "var $power = 0",
      "var $y = 0",
      "",
      "for $i = 0 to 6",
      "  set $power = 30 + $i * 2      % 30, 32, ... 42 percent",
      "  set $y = $i * 1.2 - 3.6",
      "  LaserPower $power",
      "  -3 $y 0",
      "  3 $y 0",
      "  Write",
      "end",
      "",
    ].join("\n"),
    hints: [
      "All five lines of the starter harden: the threshold is below 40 %. Start the series lower.",
      "Change the line that sets $power: a lower start value and a smaller step, for example 30 + $i * 2.",
      "Lines below the threshold are drawn as dashed ghosts in the Writing view and are gone in the Developed view. The table under the picture lists the dose of every line.",
    ],
    check: function (s) {
      var st = s.strokes.filter(function (k) { return straight(k) && typeof k.power === "number"; });
      var speeds = distinct(st.map(function (k) { return k.speed; }), 1e-3);
      st.sort(function (a, b) { return a.power - b.power; });
      var powers = distinct(st.map(function (k) { return k.power; }), 1e-6);
      var lastUnder = null, firstOk = null;
      st.forEach(function (k) { if (!k.hardens) lastUnder = lastUnder == null ? k.power : Math.max(lastUnder, k.power); });
      st.forEach(function (k) { if (k.hardens && (firstOk == null || k.power < firstOk)) firstOk = k.power; });
      var bracket = lastUnder != null && firstOk != null && lastUnder < firstOk;
      var steps = [
        { ok: powers.length >= 5 && speeds.length === 1, text: "At least five lines, each with another power, all at one speed" + (powers.length ? " (" + powers.length + " powers)" : "") },
        { ok: bracket, text: lastUnder == null ? "The weakest line does not harden (now every line hardens: start lower)" : firstOk == null ? "The strongest line hardens (now none does: go higher)" : "The weakest line does not harden and the strongest does" },
        { ok: bracket && firstOk - lastUnder <= 2 + 1e-9, text: bracket ? "The threshold is bracketed to 2 %: it lies between " + fmt(lastUnder, 1) + " % and " + fmt(firstOk, 1) + " %" + (firstOk - lastUnder > 2 + 1e-9 ? " (too wide a step)" : "") : "The two powers on either side of the threshold differ by 2 % or less" },
        { ok: st.length > 0 && nothingBurnt(s), text: "No line is over-exposed" },
      ];
      return steps;
    },
    next: "Change ScanSpeed to 40000 and find the threshold again. It is higher: the next lesson says why, and by how much.",
  });

  // 3 ---------------------------------------------------------------------------------------
  lessons.push({
    id: "speed", title: "Speed against power",
    goal: "The second line is written twice as fast as the first and comes out thinner. Raise its power until both lines are equally wide (to within 5 nm).",
    physics: "A fast focus stays at each place for a shorter time, so less dose arrives. With pure two-photon absorption the dose of a line goes with P² / v: twice the speed needs √2 times the power, 70.7 % instead of 50 %. Real resists deviate from that rule, because inhibitor flows back in during a slow exposure (reciprocity failure). The model includes a simple form of this, so the power it asks for here is somewhat lower than 70.7 %. How much lower in a real resist has to be measured.",
    module: M("10-proximity-dose", "Dose and the proximity effect"),
    starter: [
      "% Lesson 3: the same line at two speeds",
      HEAD,
      "% the reference line",
      "LaserPower 50",
      "ScanSpeed 10000",
      "-3 -1 0.2",
      "3 -1 0.2",
      "Write",
      "",
      "% twice as fast: which power gives the same line?",
      "LaserPower 50",
      "ScanSpeed 20000",
      "-3 1 0.2",
      "3 1 0.2",
      "Write",
      "",
    ].join("\n"),
    solution: [
      "% Lesson 3: the same line at two speeds",
      HEAD,
      "% the reference line",
      "LaserPower 50",
      "ScanSpeed 10000",
      "-3 -1 0.2",
      "3 -1 0.2",
      "Write",
      "",
      "% twice as fast, with more power: the same dose relative to the threshold",
      "LaserPower 65.9",
      "ScanSpeed 20000",
      "-3 1 0.2",
      "3 1 0.2",
      "Write",
      "",
    ].join("\n"),
    hints: [
      "The table under the picture lists width and height of both lines. Change the second LaserPower and watch its row.",
      "The rule P² / v says 50 × √2 = 70.7 %. Try it: the second line is then a little wider than the first.",
      "Go down from 70.7 % in steps of 1 %, then of 0.1 %. Powers may have decimals.",
    ],
    check: function (s) {
      var st = s.strokes.filter(straight);
      var a = st[0], b = st[st.length - 1], two = st.length >= 2 && a && b && a !== b;
      var fast = two && Math.max(a.speed, b.speed) / Math.min(a.speed, b.speed) >= 1.999;
      var dw = two ? Math.abs(a.width - b.width) : NaN;
      return [
        { ok: !!fast, text: "Two lines, one written at least twice as fast as the other" },
        { ok: two && a.hardens && b.hardens && nothingBurnt(s), text: "Both harden and neither is over-exposed" },
        { ok: !!fast && a.hardens && b.hardens && dw <= 0.005, text: two && a.hardens && b.hardens ? "Equal width: " + nm(a.width) + " and " + nm(b.width) + (dw <= 0.005 ? "" : " (" + nm(dw) + " apart)") : "Both lines are equally wide, to within 5 nm" },
      ];
    },
    next: "Try four times the speed (40000). The power you need is now above the damage limit of the model: the writing window has closed. Fast writing needs a resist made for it.",
  });

  // 4 ---------------------------------------------------------------------------------------
  lessons.push({
    id: "proximity", title: "Two lines too close",
    goal: "The two lines are 0.15 µm apart and harden into one. Find the smallest spacing $d at which they stay two lines, to within 0.04 µm.",
    physics: "The dose of an exposure does not end at the edge of the hardened line: it falls off smoothly, so two close lines put light on the same resist. Whether that light adds up depends on how long the resist remembers it. The resist of this simulator keeps the net dose of a point that has not hardened for a while: it fades with a memory time of " + MEMORY + " ms, a teaching value chosen inside the \"several hundreds of milliseconds\" over which Waller and von Freymann (2016) saw a new line come out wider when its neighbour had been written shortly before, in other resists. The second line comes a few milliseconds after the first, when nearly all of the first line's net dose is still there, so the tails of the two lines add up and harden the resist between them although neither line alone would: the proximity effect (module 11). So here two lines grow together while there is still room between them.",
    module: M("10-proximity-dose", "Dose and the proximity effect"),
    starter: [
      "% Lesson 4: two parallel lines, $d apart",
      HEAD + "LaserPower 50",
      "ScanSpeed 10000",
      "var $d = 0.15           % spacing in micrometres",
      "var $y = $d / 2",
      "",
      "-3 $y 0.2",
      "3 $y 0.2",
      "Write",
      "",
      "set $y = -$d / 2",
      "-3 $y 0.2",
      "3 $y 0.2",
      "Write",
      "",
    ].join("\n"),
    solution: [
      "% Lesson 4: two parallel lines, $d apart",
      HEAD + "LaserPower 50",
      "ScanSpeed 10000",
      "var $d = 0.26           % the smallest spacing that leaves a gap, to 0.01 µm",
      "var $y = $d / 2",
      "",
      "-3 $y 0.2",
      "3 $y 0.2",
      "Write",
      "",
      "set $y = -$d / 2",
      "-3 $y 0.2",
      "3 $y 0.2",
      "Write",
      "",
    ].join("\n"),
    hints: [
      "Open the Dose chart and put the cut across the lines: where the curve between the two peaks is above the threshold line, the lines are joined.",
      "Each line alone is about 0.2 µm wide. At $d = 0.15 they overlap; at 0.5 they are clearly apart. The answer lies between.",
      "Change $d in steps of 0.01. The check tells you the lowest net dose between the lines, as the Dose view shows it; it must be below 1. Right at the edge the gap is narrower than the samples of the field, so the picture needs a few nanometres more.",
    ],
    check: function (s) {
      var st = s.strokes.filter(function (k) { return straight(k) && k.level; });
      var a = st[0], b = st[1], d = a && b ? spacing(a, b) : null;
      var two = st.length === 2 && d != null && d > 1e-6 && a.hardens && b.hardens;
      // q passes the middle g seconds after p (the strokes come in the order they are written)
      var p = two && midTime(b) < midTime(a) ? b : a, q = p === a ? b : a, g = two ? Math.abs(midTime(b) - midTime(a)) : 0, seen = null;
      // what the learner sees: the field across the gap, through the middle of the two lines, at every
      // height (its samples are about 0.03 µm apart, so a gap narrower than that does not show)
      if (two && s.field && s.fine) {
        var mp = p.points[0].map(function (v, i) { return (v + p.points[1][i]) / 2; }), mq = q.points[0].map(function (v, i) { return (v + q.points[1][i]) / 2; });
        var u = dir(p), nx = -u[1], ny = u[0];
        if ((mq[0] - mp[0]) * nx + (mq[1] - mp[1]) * ny < 0) { nx = -nx; ny = -ny; }
        var x0 = (mp[0] + mq[0]) / 2 - nx * d / 2, y0 = (mp[1] + mq[1]) / 2 - ny * d / 2, zc = (p.z + q.z) / 2;
        seen = function (y) {
          var m = 0;
          for (var z = Math.max(0, zc - 1); z <= zc + 1; z += 0.005) m = Math.max(m, s.field.sample(x0 + nx * y, y0 + ny * y, z));
          return m;
        };
      }
      var low = two ? across(s, p, q, d, g, seen) : NaN, least = two ? smallestGap(s, p, q, g) : NaN;
      return [
        { ok: !!two, text: "Two parallel lines at one height, both above the threshold" },
        { ok: two && low < 1, text: two ? (low < 1 ? "A gap is left: between the lines the net dose falls to " + fmt(low, 2) + " × the threshold" : "A gap is left between them: now the net dose stays at " + fmt(low, 2) + " × the threshold or more all the way across, so they harden into one") : "A gap is left between them" },
        { ok: two && low < 1 && d <= least + 0.04, text: two && low < 1 && d > least + 0.04 ? "The smallest such spacing: at " + fmt(d, 3) + " µm there is still room, go closer" : "It is the smallest such spacing, to within 0.04 µm" },
      ];
    },
    next: "Now put a line  Wait 1  between the two lines: the job rests one second, and only " + LEFT1 + " % of the first line's net dose is left when the second comes. Look for the smallest spacing again: the lines can go closer, down to about the width of one line. So in this model how close two lines can be depends on when they are written, not only on the light, and the width of a line (the feature size) is not the resolution (modules 11 and 14). Real resists also show a rise of the effect within milliseconds and a reach of micrometres (diffusion); the model leaves both out.",
  });

  // 5 ---------------------------------------------------------------------------------------
  lessons.push({
    id: "support", title: "It must stand on something",
    goal: "The bar is written 2 µm above the glass, into liquid resist, and washes away. Keep the bar where it is and make it stay.",
    physics: "During writing the hardened parts sit in liquid resist. In the developer the liquid is washed out, and with it everything that is not connected to the substrate through hardened material (module 12). So every part needs a path of polymer down to the glass. A vertical line is written by moving z between two points; real jobs begin a little below the surface (DeScribe writes FindInterfaceAt 0.5) so that the first layer is anchored. Write what carries before what is carried: a part with nothing under it is loose in the liquid until something holds it. The simulator does not show that drift.",
    module: M("11-development", "Development"),
    starter: [
      "% Lesson 5: a bar in mid-air",
      HEAD + "LaserPower 50",
      "ScanSpeed 10000",
      "",
      "% the bar, 2 µm above the glass",
      "-3 0 2",
      "3 0 2",
      "Write",
      "",
    ].join("\n"),
    solution: [
      "% Lesson 5: a bar on two posts",
      HEAD + "LaserPower 50",
      "ScanSpeed 10000",
      "",
      "% two posts, from the glass straight up (first what carries)",
      "-2.5 0 0",
      "-2.5 0 2",
      "Write",
      "2.5 0 0",
      "2.5 0 2",
      "Write",
      "",
      "% the bar, 2 µm above the glass",
      "-3 0 2",
      "3 0 2",
      "Write",
      "",
    ].join("\n"),
    hints: [
      "Look at the Developed view: the bar drifts away. It needs a connection to the glass.",
      "A post is a line whose two points differ only in z: for example  -2.5 0 0  and  -2.5 0 2 , then Write.",
      "Put the posts before the bar in the script, and let them end at the height of the bar so that they join it.",
    ],
    check: function (s) {
      var bars = s.strokes.filter(function (k) { return k.level && k.z >= 1.5 && k.length >= 4; });
      return [
        { ok: bars.length >= 1, text: "A level bar at least 4 µm long, 1.5 µm or more above the glass" },
        { ok: bars.length >= 1 && s.strokes.length > bars.length, text: "Something else is written to carry it" },
        { ok: bars.length >= 1 && bars.every(function (k) { return k.stays === true; }) && washedParts(s) === 0 && nothingBurnt(s), text: washedParts(s) ? "Nothing washes away (now " + washedParts(s) + " loose part" + (washedParts(s) > 1 ? "s" : "") + ")" : "The bar stays, and nothing washes away" },
      ];
    },
    next: "Make the bar 12 µm long on the same two posts. In the model it stays; a real bar of that length sags or sticks to the glass when the developer dries. The model has no mechanics.",
  });

  // 6 ---------------------------------------------------------------------------------------
  lessons.push({
    id: "loop", title: "Variables and a for loop",
    goal: "Three lines were typed by hand. Write a grating of at least ten lines with a for loop, with the period in a variable, and make the period as small as 0.5 µm without the lines growing together.",
    physics: "Nobody types a thousand lines. GWL has variables (var, set), arithmetic and loops, and real jobs are written with them or generated by a program. A point line takes numbers or variables, not calculations: work the value out with set first. Every line of a grating also puts light on its neighbours, and they are written milliseconds apart, while the resist still remembers their net doses (lesson 4): close lines add up. The net dose of a line ends a short way beside it, so only next neighbours add, and a period that works for two lines works for ten.",
    module: M("08-slicing-hatching", "Slicing and hatching"),
    starter: [
      "% Lesson 6: a grating, typed by hand",
      HEAD + "LaserPower 45",
      "ScanSpeed 10000",
      "",
      "-3 -1 0.2",
      "3 -1 0.2",
      "Write",
      "-3 0 0.2",
      "3 0 0.2",
      "Write",
      "-3 1 0.2",
      "3 1 0.2",
      "Write",
      "",
    ].join("\n"),
    solution: [
      "% Lesson 6: a grating from a loop",
      HEAD + "LaserPower 45",
      "ScanSpeed 10000",
      "var $period = 0.5       % micrometres",
      "var $lines = 10",
      "var $y = 0",
      "",
      "for $i = 0 to $lines - 1",
      "  set $y = ($i - ($lines - 1) / 2) * $period",
      "  -3 $y 0.2",
      "  3 $y 0.2",
      "  Write",
      "end",
      "",
    ].join("\n"),
    hints: [
      "Declare the variables first:  var $period = 1  and  var $y = 0 . Then  for $i = 0 to 9  ...  end  repeats what stands between.",
      "Inside the loop work out the position with  set $y = $i * $period , then write the two point lines with $y in place of the number, then Write.",
      "When the lines grow together at a small period, lower LaserPower a little: thinner lines leave more room. A thinner line is also lower: if it washes away, write it closer to the glass (a smaller z).",
    ],
    check: function (s) {
      var st = s.strokes.filter(function (k) { return straight(k) && k.level; });
      var d0 = st.length ? dir(st[0]) : [1, 0];
      st.forEach(function (k) { k.across = k.points[0][0] * d0[1] - k.points[0][1] * d0[0]; });
      st.sort(function (a, b) { return a.across - b.across; });
      var pos = st.map(function (k) { return k.across; });
      var gaps = []; for (var i = 1; i < pos.length; i++) gaps.push(pos[i] - pos[i - 1]);
      var period = gaps.length ? gaps.reduce(function (a, b) { return a + b; }, 0) / gaps.length : NaN;
      var even = gaps.length >= 9 && gaps.every(function (g) { return Math.abs(g - period) < 1e-3; }) && st.every(function (k) { return spacing(st[0], k) != null; });
      // the net dose halfway between two lines in the middle of the grating, from all lines in the
      // order they pass it
      var mid = NaN;
      if (even) {
        var c = (pos[Math.floor(pos.length / 2)] + pos[Math.floor(pos.length / 2) - 1]) / 2; mid = 0;
        var all = st.map(function (k, j) { return { ratio: k.ratio, speed: k.speed, z: k.z, at: pos[j] - c, t: midTime(k) }; });
        for (var z = Math.max(0, st[0].z - 1.5); z <= st[0].z + 1.5; z += 0.01) {
          var v = netOfLines(s, all, z);
          if (v > mid) mid = v;
        }
      }
      return [
        { ok: uses(s, "for") && uses(s, "var"), text: "The script uses var and a for loop" },
        { ok: even, text: "At least ten parallel lines with one period" + (st.length ? " (" + st.length + " lines" + (isFinite(period) ? ", period " + fmt(period, 3) + " µm" : "") + ")" : "") },
        { ok: even && period <= 0.5 + 1e-6, text: "The period is 0.5 µm or less" },
        { ok: even && mid < 1 && st.every(function (k) { return k.hardens; }) && nothingBurnt(s), text: even ? "Every line hardens and gaps are left: the net dose between two lines is " + fmt(mid, 2) + " × the threshold" : "Every line hardens and gaps are left between them" },
        { ok: even && st.every(function (k) { return k.hardens && k.stays !== false; }) && washedParts(s) === 0, text: "Every line stays on the glass" + (washedParts(s) ? " (now " + washedParts(s) + " wash away: a thin line is also a low one, and no longer reaches down from z = 0.2)" : "") },
      ];
    },
    next: "How small can the period get? Lower the power and the period together and watch the net dose between the lines. The lines grow together while there is still room between them, because the net doses of neighbours add up (lesson 4); near the threshold the lines become too thin to reach the glass. The model's numbers are not those of a real grating (modules 11 and 14).",
  });

  // 7 ---------------------------------------------------------------------------------------
  lessons.push({
    id: "woodpile", title: "Layers: a woodpile",
    goal: "This woodpile falls apart: its layers are too far apart to touch, and all but the first wash away. Change $dz (and, if you like, $pitch or the power) until all six layers stay and the lattice is still open.",
    physics: "A 3D structure is written layer by layer. A line is much taller than wide (about 0.17 × 0.49 µm at this dose), so layers connect only if their distance is clearly less than the height of a line, and they fuse into a block if it is much less. The woodpile, rods crossing at right angles, is the classic test structure of direct laser writing and a photonic crystal (module 15). Where rods cross they must overlap, or nearly: a layer follows the one below within tens of milliseconds, while the resist still remembers most of its net dose, so where the light of both rods reaches, their net doses add up.",
    module: M("14-structures", "What people build with DLW"),
    starter: [
      "% Lesson 7: a woodpile",
      HEAD + "LaserPower 46",
      "ScanSpeed 10000",
      "var $rods = 4            % a layer has $rods + 1 rods",
      "var $pitch = 1.25        % distance between rods, µm",
      "var $layers = 6",
      "var $dz = 1.1            % distance between layers, µm",
      "var $hi = $rods * $pitch / 2",
      "var $lo = -$hi",
      "var $z = 0",
      "var $c = 0",
      "",
      "for $l = 0 to $layers - 1",
      "  set $z = 0.15 + $l * $dz",
      "  for $i = 0 to $rods",
      "    set $c = $lo + $i * $pitch",
      "    if mod($l, 2) == 0",
      "      $lo $c $z            % even layers: rods along x",
      "      $hi $c $z",
      "    else",
      "      $c $lo $z            % odd layers: rods along y",
      "      $c $hi $z",
      "    end",
      "    Write",
      "  end",
      "end",
      "",
    ].join("\n"),
    solution: null, // set below from the starter
    hints: [
      "In the Developed view only the first layer is left. A rod is about 0.49 µm tall at this power; the layers are 1.1 µm apart.",
      "Set $dz to about two thirds of the height of a rod. Then the rods of each layer reach well into the next where they cross.",
      "If the windows in the sides close (a rod grows into the rod two layers above or below it), $dz is too small or the power too high.",
    ],
    check: function (s) {
      var st = s.strokes.filter(function (k) { return straight(k) && k.level; });
      var zs = distinct(st.map(function (k) { return k.z; }), 1e-4);
      var layers = zs.map(function (z) { return st.filter(function (k) { return Math.abs(k.z - z) < 1e-4; }); });
      var crossed = layers.length >= 2 && layers.every(function (L, i) {
        if (L.length < 2 || !L.every(function (k) { return spacing(L[0], k) != null; })) return false;
        return i === 0 || spacing(L[0], layers[i - 1][0]) == null;
      });
      // pores: between two neighbouring rods of a layer and two of the next, at the height between
      var open = 0, pores = 0;
      if (crossed && s.field && s.fine) {
        for (var i = 0; i + 1 < layers.length; i++) {
          var A = layers[i], B = layers[i + 1], da = dir(A[0]);
          var pa = distinct(A.map(function (k) { return k.points[0][0] * da[1] - k.points[0][1] * da[0]; }), 1e-4);
          var db = dir(B[0]);
          var pb = distinct(B.map(function (k) { return k.points[0][0] * db[1] - k.points[0][1] * db[0]; }), 1e-4);
          var a, b, u, v, x, y;
          for (a = 0; a + 1 < pa.length; a++) for (b = 0; b + 1 < pb.length; b++) {
            u = (pa[a] + pa[a + 1]) / 2; v = (pb[b] + pb[b + 1]) / 2;
            // a point with offset u across A's rods and v across B's rods
            x = u * da[1] + v * db[1]; y = -u * da[0] - v * db[0];
            pores++;
            if (s.field.sample(x, y, A[0].z) < 1 && s.field.sample(x, y, B[0].z) < 1) open++;
          }
          // the windows in the sides: on a rod of this layer, between two rods of the next layer,
          // at the height of the next layer. Free unless the rod two layers up has grown down to it.
          if (i + 2 < layers.length) for (a = 0; a < pa.length; a++) for (b = 0; b + 1 < pb.length; b++) {
            u = pa[a]; v = (pb[b] + pb[b + 1]) / 2;
            x = u * da[1] + v * db[1]; y = -u * da[0] - v * db[0];
            pores++;
            if (s.field.sample(x, y, B[0].z) < 1) open++;
          }
        }
      }
      var stay = st.length > 0 && st.every(function (k) { return k.stays === true; }) && washedParts(s) === 0;
      var loose = st.filter(function (k) { return k.stays !== true; }).length;
      return [
        { ok: crossed && layers.length >= 6, text: "Six or more layers of parallel rods, each layer across the one below" + (zs.length ? " (" + zs.length + " layers)" : "") },
        { ok: stay, text: stay ? "All layers stay on the glass" : "All layers stay on the glass" + (st.length ? " (now " + loose + " of " + st.length + " rods wash away or do not harden)" : "") },
        { ok: pores > 0 && open >= 0.9 * pores, text: pores ? "The lattice is open: " + open + " of " + pores + " holes between the rods are free of polymer" : "The lattice is open: the holes between the rods are free of polymer" },
        { ok: st.length > 0 && nothingBurnt(s), text: "Nothing is over-exposed" },
      ];
    },
    next: "Set $pitch to 0.5: the holes stay open, because the net dose of a rod ends within about " + fmt(netReach(STD, 46, 10000), 2) + " µm of its axis, so rods 0.5 µm apart do not add up. Then lower LaserPower to 42 with the old pitch: the rods get thinner and lower, but all layers still stay, because where rods cross the net doses of the two layers add up. Now let the job rest after each layer: put a line  Wait 1  before the last end. The layer below has faded to " + LEFT1 + " % when the next comes; the rods still overlap where they cross in their middles, but not at the ends of the rods, where a rod's dose falls off, so the outer rods of the upper layers wash away.",
  });
  lessons[6].solution = lessons[6].starter.replace("var $dz = 1.1 ", "var $dz = 0.33");

  // 8 ---------------------------------------------------------------------------------------
  lessons.push({
    id: "curves", title: "Curves with sin and cos",
    goal: "The loop draws a ring with eight corners, flat on the glass. Make it round (at least 32 points per turn) and then make it a helix: three turns, each rising enough that the turns do not grow together.",
    physics: "The machine only knows straight pieces between points; a curve is many short ones. With sin and cos a loop computes them (angles are in radians, and GWL has no built-in pi: define it). A trajectory that changes z from point to point rises as it goes. A helix stands on its own first turn, so it must start on the glass. Because a line is three times taller than wide, the turns of a helix need more distance in z than two lines side by side need in the plane.",
    module: M("07-scanning", "Galvo or piezo: moving the focus"),
    starter: [
      "% Lesson 8: a ring from a loop",
      HEAD + "LaserPower 50",
      "ScanSpeed 10000",
      "var $pi = 3.14159265",
      "var $r = 1.5             % radius, µm",
      "var $n = 8               % points per turn",
      "var $a = 0",
      "var $x = 0",
      "var $y = 0",
      "var $z = 0.1",
      "",
      "for $i = 0 to $n",
      "  set $a = 2 * $pi * $i / $n",
      "  set $x = $r * cos($a)",
      "  set $y = $r * sin($a)",
      "  $x $y $z",
      "end",
      "Write",
      "",
    ].join("\n"),
    solution: [
      "% Lesson 8: a helix from a loop",
      HEAD + "LaserPower 50",
      "ScanSpeed 10000",
      "var $pi = 3.14159265",
      "var $r = 1.5             % radius, µm",
      "var $n = 48              % points per turn",
      "var $turns = 3",
      "var $rise = 1.5          % µm per turn",
      "var $a = 0",
      "var $x = 0",
      "var $y = 0",
      "var $z = 0",
      "",
      "for $i = 0 to $n * $turns",
      "  set $a = 2 * $pi * $i / $n",
      "  set $x = $r * cos($a)",
      "  set $y = $r * sin($a)",
      "  set $z = 0.1 + $rise * $i / $n",
      "  $x $y $z",
      "end",
      "Write",
      "",
    ].join("\n"),
    hints: [
      "For a rounder ring raise $n. For more turns let the loop run further: for $i = 0 to $n * 3.",
      "For the rise add a line inside the loop that sets $z from $i, for example  set $z = 0.1 + 1.5 * $i / $n  (1.5 µm per turn).",
      "If the turns grow into a tube in the Dose view, the rise per turn is too small. A line here is about 0.56 µm tall, and the turns need a little more than that between them, or they touch.",
    ],
    check: function (s) {
      var best = null;
      s.strokes.forEach(function (k) { if (!best || k.points.length > best.points.length) best = k; });
      var turns = 0, perTurn = 0, rise = 0, mono = true, startsLow = false, apart = false, midDose = NaN;
      if (best && best.points.length >= 4) {
        var P = best.points, cx = 0, cy = 0, i;
        P.forEach(function (p) { cx += p[0]; cy += p[1]; }); cx /= P.length; cy /= P.length;
        var total = 0;
        for (i = 1; i < P.length; i++) {
          var a0 = Math.atan2(P[i - 1][1] - cy, P[i - 1][0] - cx), a1 = Math.atan2(P[i][1] - cy, P[i][0] - cx), da = a1 - a0;
          while (da > Math.PI) da -= 2 * Math.PI; while (da < -Math.PI) da += 2 * Math.PI;
          total += da;
          if (P[i][2] < P[i - 1][2] - 1e-9) mono = false;
        }
        turns = Math.abs(total) / (2 * Math.PI);
        perTurn = turns > 0 ? (P.length - 1) / turns : 0;
        rise = turns > 0 ? (P[P.length - 1][2] - P[0][2]) / turns : 0;
        startsLow = P[0][2] <= 0.25;
        // halfway (in height) between one turn and the next, on the helix radius
        if (s.field && s.fine && turns >= 1.9 && rise > 0) {
          var per = Math.round(perTurn), worst = 0;
          for (i = 0; i + per < P.length; i += Math.max(1, Math.floor(per / 8))) {
            var q = P[i], r = P[i + per];
            worst = Math.max(worst, s.field.sample((q[0] + r[0]) / 2, (q[1] + r[1]) / 2, (q[2] + r[2]) / 2));
          }
          midDose = worst; apart = worst < 1;
        }
      }
      return [
        { ok: perTurn >= 32 - 1e-6, text: "Round: at least 32 points per turn" + (best ? " (now " + fmt(perTurn, 0) + ")" : "") },
        { ok: turns >= 3 - 0.02 && mono && rise > 0.05, text: "A helix: three turns in one trajectory, rising all the way" + (best ? " (now " + fmt(turns, 1) + " turn" + (Math.abs(turns - 1) < 0.05 ? "" : "s") + ", " + fmt(Math.max(0, rise), 2) + " µm per turn)" : "") },
        { ok: apart, text: isFinite(midDose) ? "The turns stay apart: between two turns the net dose is at most " + fmt(midDose, 2) + " × the threshold" : "The turns stay apart" },
        { ok: !!best && startsLow && best.stays === true && washedParts(s) === 0 && nothingBurnt(s), text: "It starts on the glass, and all of it stays" },
      ];
    },
    next: "Let the radius shrink with $i (set $r = 1.5 - $i / 200) for a cone, or write two helices with the second turned by half a turn.",
  });

  // 9 ---------------------------------------------------------------------------------------
  lessons.push({
    id: "array", title: "Arrays and offsets: a dose test",
    goal: "This script writes one small test pattern four times along x, each with more power. Make it a real dose test: at least four powers along x and three speeds along y (twelve fields), with a label written by WriteText.",
    physics: "Before a real print one writes a dose test: the same small pattern at many powers and speeds, side by side, and looks at it under a microscope. XOffset and YOffset shift everything that follows inside the scan field, so the pattern itself is written once, around (0, 0). Labels tell the fields apart later. How WriteText places and shapes its letters on a real machine is not public: the simulator draws its own simple letters. Check this on your machine.",
    module: M("04-threshold", "The polymerization threshold"),
    starter: [
      "% Lesson 9: a row of test fields",
      HEAD + "ScanSpeed 10000",
      "var $power = 0",
      "",
      "XOffset 0",
      "YOffset 0",
      "for $i = 0 to 3",
      "  set $power = 30 + $i * 10",
      "  LaserPower $power",
      "  % the test pattern: three lines, written around (0, 0)",
      "  -2 -0.6 0.1",
      "  2 -0.6 0.1",
      "  Write",
      "  -2 0 0.1",
      "  2 0 0.1",
      "  Write",
      "  -2 0.6 0.1",
      "  2 0.6 0.1",
      "  Write",
      "  AddXOffset 6             % the next field, 6 µm further",
      "end",
      "",
    ].join("\n"),
    solution: [
      "% Lesson 9: a dose test: power along x, speed along y",
      HEAD,
      "var $power = 0",
      "var $speed = 0",
      "",
      "% a label below the array (letters of the simulator: check on your machine)",
      "TextFontSize 2",
      "TextLaserPower 50",
      "TextScanSpeed 10000",
      "TextPositionX -2",
      "TextPositionY -5",
      "TextPositionZ 0.1",
      "WriteText \"P30-60\"",
      "",
      "YOffset 0",
      "for $j = 0 to 2",
      "  set $speed = 5000 * pow(2, $j)      % 5000, 10000, 20000 µm/s",
      "  ScanSpeed $speed",
      "  XOffset 0",
      "  for $i = 0 to 3",
      "    set $power = 30 + $i * 10         % 30 to 60 percent",
      "    LaserPower $power",
      "    % the test pattern: three lines, written around (0, 0)",
      "    -2 -0.6 0.1",
      "    2 -0.6 0.1",
      "    Write",
      "    -2 0 0.1",
      "    2 0 0.1",
      "    Write",
      "    -2 0.6 0.1",
      "    2 0.6 0.1",
      "    Write",
      "    AddXOffset 6",
      "  end",
      "  AddYOffset 4",
      "end",
      "",
    ].join("\n"),
    hints: [
      "Put a second loop around the first: it sets ScanSpeed, puts XOffset back to 0 before the inner loop, and ends with AddYOffset 4.",
      "Speeds that double are a good choice: 5000, 10000, 20000. With  set $speed = 5000 * pow(2, $j)  the loop computes them.",
      "A label:  TextPositionX -2 ,  TextPositionY -5 ,  TextPositionZ 0.1 ,  TextFontSize 2 , then  WriteText \"P30-60\" . Text has its own power and speed: TextLaserPower, TextScanSpeed.",
    ],
    check: function (s) {
      var st = s.strokes, powers = distinct(st.map(function (k) { return typeof k.power === "number" ? k.power : NaN; }).filter(isFinite), 1e-6);
      var speeds = distinct(st.map(function (k) { return k.speed; }), 1e-3);
      var combos = {}, places = {};
      st.forEach(function (k) {
        var key = fmt(k.power, 3) + "@" + fmt(k.speed, 1);
        var cx = (k.points[0][0] + k.points[k.points.length - 1][0]) / 2, cy = (k.points[0][1] + k.points[k.points.length - 1][1]) / 2;
        (combos[key] = combos[key] || []).push([cx, cy]);
      });
      // every combination of power and speed must have a place of its own
      var keys = Object.keys(combos), own = keys.length >= 1;
      keys.forEach(function (key) {
        var c = combos[key], x = 0, y = 0; c.forEach(function (p) { x += p[0]; y += p[1]; }); x /= c.length; y /= c.length;
        var cell = Math.round(x / 2) + "," + Math.round(y / 2);
        if (places[cell]) own = false; places[cell] = true;
      });
      var texts = s.result.events.filter(function (e) { return e.type === "path" && e.text; }).length;
      var offs = s.result.events.filter(function (e) { return e.type === "setting" && /^[XY]Offset$/.test(e.name); });
      var usedX = offs.some(function (e) { return e.name === "XOffset" && e.value !== 0; }), usedY = offs.some(function (e) { return e.name === "YOffset" && e.value !== 0; });
      var inField = !s.job.findings.some(function (f) { return /outside the writing field/.test(f.message); });
      return [
        { ok: powers.length >= 4 && speeds.length >= 3, text: "At least four powers and three speeds (now " + powers.length + " and " + speeds.length + ")" },
        { ok: keys.length >= 12 && own, text: "Twelve or more fields, each combination of power and speed at its own place (now " + keys.length + ")" },
        { ok: usedX && usedY, text: "The fields are placed with XOffset and YOffset" },
        { ok: texts >= 1, text: "A label written with WriteText" },
        { ok: st.length > 0 && inField && nothingBurnt(s), text: "Everything lies inside the writing field and nothing is over-exposed" },
      ];
    },
    next: "Read your array like a real one: which fields are empty, which lines have merged? Add a row at 40000 µm/s. Real dose tests often have a hundred fields and a label on each.",
  });

  // 10 --------------------------------------------------------------------------------------
  lessons.push({
    id: "stitching", title: "Larger than the field",
    goal: "This line is 300 µm long, but the objective writes well only within about 200 µm. Write it in pieces: move the stage with MoveStageX between them, keep every piece inside the field, and let neighbouring pieces overlap by at least 2 µm.",
    physics: "The galvo mirrors move the focus only inside the field of the objective, about 200 µm across for the 63× one; towards its edge the focus gets weaker and less sharp. Anything larger is written block by block, with the motorised stage moving the sample in between (module 18). After MoveStageX everything lands displaced by that distance, so each block is written around (0, 0) again. A stage is accurate to micrometres, not nanometres (one manual gives a repeatability better than 1.5 µm), so blocks are made to overlap; the seam stays visible. The stage of the simulator is perfect, and its substrate flat: a real job finds the interface again after every move.",
    module: M("15-stitching", "Stitching"),
    starter: [
      "% Lesson 10: one long line",
      HEAD + "LaserPower 50",
      "ScanSpeed 10000",
      "",
      "-150 0 0.2",
      "150 0 0.2",
      "Write",
      "",
    ].join("\n"),
    solution: [
      "% Lesson 10: one long line, stitched from three pieces",
      HEAD + "LaserPower 50",
      "ScanSpeed 10000",
      "",
      "var $i = 0",
      "MoveStageX -100          % go to the first block",
      "for $i = 0 to 2",
      "  FindInterfaceAt 0      % a real substrate is tilted: find the surface for every block",
      "  -51 0 0.2              % 102 µm, written around the axis:",
      "  51 0 0.2               % 2 µm more than the step, so neighbours overlap",
      "  Write",
      "  MoveStageX 100         % the next block",
      "end",
      "",
    ].join("\n"),
    hints: [
      "Split the line into three pieces of about 100 µm. Each piece is written with x from about -50 to 50, wherever the stage is.",
      "MoveStageX 100 moves on by 100 µm. Start with MoveStageX -100 so that the three pieces together are centred where the long line was.",
      "Make each piece 2 µm longer than the step (from -51 to 51): then neighbours overlap. A loop saves typing.",
    ],
    check: function (s) {
      var st = s.strokes, field = Sim.objectives[s.objective].field / 2;
      var far = 0; st.forEach(function (k) { k.local.forEach(function (p) { far = Math.max(far, Math.hypot(p[0], p[1])); }); });
      var moves = s.result.events.filter(function (e) { return e.type === "stage" && (e.to[0] !== e.from[0] || e.to[1] !== e.from[1]); }).length;
      // the pieces on the sample, along x
      var iv = st.filter(function (k) { return k.hardens; }).map(function (k) {
        var xs = k.points.map(function (p) { return p[0]; });
        return [Math.min.apply(null, xs), Math.max.apply(null, xs)];
      }).sort(function (a, b) { return a[0] - b[0]; });
      var total = 0, joined = iv.length > 0, least = Infinity;
      if (iv.length) {
        total = iv[iv.length - 1][1] - iv[0][0];
        var reach = iv[0][1];
        for (var i = 1; i < iv.length; i++) {
          var ov = reach - iv[i][0];
          if (ov < 0) joined = false;
          least = Math.min(least, ov);
          reach = Math.max(reach, iv[i][1]);
        }
        total = reach - iv[0][0];
      }
      var flat = st.every(function (k) { return k.points.every(function (p) { return Math.abs(p[1] - st[0].points[0][1]) < 0.01; }); });
      return [
        { ok: st.length > 0 && far <= field + 1e-6, text: "Every point lies inside the field (now up to " + fmt(far, 0) + " µm from the axis; the field reaches " + fmt(field, 0) + " µm)" },
        { ok: moves >= 1 && st.length >= 2, text: "The stage moves between the pieces" },
        { ok: joined && flat && total >= 300 - 1e-6, text: "Together the pieces are one straight line of 300 µm or more on the sample" + (iv.length ? " (now " + fmt(total, 0) + " µm" + (joined ? "" : ", with a gap") + ")" : "") },
        { ok: joined && iv.length >= 2 && least >= 2 - 1e-6, text: "Neighbouring pieces overlap by 2 µm or more" + (iv.length >= 2 && isFinite(least) && joined ? " (now " + fmt(least, 1) + " µm)" : "") },
      ];
    },
    next: null, // set below from the simulator's plan of the solution
  });

  // 11 --------------------------------------------------------------------------------------
  lessons.push({
    id: "sweep", title: "A power series you can trust",
    goal: "Six test blocks, each with a frame around it. The power rises from 25 to 50 percent, and the frame gets 1.25 times the power of its block. The log says which block had which power. But two faults are hidden in the script: the labels are wrong, and so are the frames. Find both.",
    physics: "A new resist, objective or shape needs its own test: the same block again and again, with one number that changes. Below the window the block does not hold, above it the resist burns. The test is only worth something if the label of every block is true. So set the value first, then use it, then report it. And what depends on the value has to be worked out inside the loop, or it keeps its first value for ever. A weak inside with a strong frame is a real recipe: the bachelor thesis of A. Bayazeed (TU Kaiserslautern, 2020, p. 25 to 28 and 41) wrote its hollow blocks so, with less power around the fine channels and more in the ring outside, and it tested the power in steps of half a percent. The percent of one machine are not those of another, and not those of this simulator.",
    module: M("04-threshold", "The polymerization threshold"),
    starter: [
      "% Lesson 11: a power series, with two faults",
      HEAD + "ScanSpeed 10000",
      "",
      "var $first = 25         % power of the first block, percent",
      "var $step = 5           % from block to block",
      "var $p = $first         % power of a block",
      "var $frame = 1.25 * $p  % power of its frame",
      "var $x0 = 0",
      "var $x1 = 0",
      "var $y = 0",
      "var $z = 0",
      "var $i = 0",
      "",
      "for $i = 0 to 5",
      "  MessageOut \"block %d: power %.0f\" # ($i + 1, $p)",
      "  set $p = $first + $step * $i",
      "  set $x0 = 4 * $i - 11",
      "  set $x1 = $x0 + 2",
      "  for $z = 0.1 to 1.2 step 0.3",
      "    LaserPower $p       % the block",
      "    for $y = -0.8 to 0.8 step 0.2",
      "      $x0 $y $z",
      "      $x1 $y $z",
      "      Write",
      "    end",
      "    LaserPower $frame   % its frame",
      "    $x0 -1 $z",
      "    $x1 -1 $z",
      "    $x1 1 $z",
      "    $x0 1 $z",
      "    $x0 -1 $z",
      "    Write",
      "  end",
      "end",
      "",
    ].join("\n"),
    solution: null,
    hints: [
      "Read the log and the table of lines side by side. The log says 25 for the first two blocks. And look at the power of the frames in the table: it is always 31.25.",
      "A script does one line after the other. When MessageOut stands in front of  set $p = ... , it still prints the power of the block before.",
      "$frame is worked out once, at the top. A variable is a number, not a formula: it does not follow when $p changes.",
      "At the start of the loop, in this order:  set $p = $first + $step * $i , then  set $frame = 1.25 * $p , then MessageOut.",
    ],
    check: function (s) {
      var q = more.tools.series(s), b = q.blocks, n = b.length, i;
      var rising = n >= 6 && b.every(function (c, k) { return !k || c.power > b[k - 1].power + 0.5; });
      var wrong = -1, frame = -1;
      for (i = 0; i < n && wrong < 0; i++) if (!q.labels[i] || !q.labels[i].some(function (v) { return Math.abs(v - b[i].power) < 0.051; })) wrong = i;
      for (i = 0; i < n && frame < 0; i++) if (Math.abs(b[i].frame / b[i].power - 1.25) > 0.02 || b[i].round < 0.9) frame = i;
      var loose = b.filter(function (c) { return !c.stays; }).length;
      return [
        { ok: rising, text: "At least six blocks, each with more power than the one before (now " + n + (n ? ": " + b.map(function (c) { return fmt(c.power, 1); }).join(", ") + " %" : "") + ")" },
        { ok: n > 0 && wrong < 0, text: "The log or a written label gives every block its real power" + (n && wrong >= 0 ? " (now block " + (wrong + 1) + " has " + fmt(b[wrong].power, 1) + " %, but " + (q.labels[wrong] ? "its label says " + fmt(q.labels[wrong][q.labels[wrong].length - 1], 1) : "no label") + ")" : "") },
        { ok: n > 0 && frame < 0, text: "Every frame has 1.25 times the power of its own block" + (n && frame >= 0 ? " (now block " + (frame + 1) + " has " + fmt(b[frame].power, 1) + " %" + (b[frame].round < 0.9 ? " and no whole frame" : ", its frame " + fmt(b[frame].frame, 1) + " %") + ")" : "") },
        { ok: loose > 0 && loose < n && b[n - 1].stays && nothingBurnt(s), text: "The series finds the limit: weak blocks wash away, strong ones stay, and nothing burns" + (n ? " (now " + (n - loose) + " of " + n + " stay" + (nothingBurnt(s) ? "" : ", but a line is over-exposed") + ")" : "") },
      ];
    },
    next: "The limit lies between two of your blocks. Zoom in: set $first to 35 and $step to 1 and look for the first block that stays. In a real test add a row with another speed, and print the whole series twice.",
  });
  lessons[10].solution = lessons[10].starter.replace("with two faults", "label and frame follow the power").replace("  MessageOut \"block %d: power %.0f\" # ($i + 1, $p)\n  set $p = $first + $step * $i\n", "  set $p = $first + $step * $i\n  set $frame = 1.25 * $p\n  MessageOut \"block %d: power %.0f\" # ($i + 1, $p)\n");

  // 12 --------------------------------------------------------------------------------------
  lessons.push({
    id: "zdrive", title: "Higher with the z-drive",
    goal: "In this job every point lies at z = 0, so all seven layers land on the same place. Leave the points at z = 0 and let the z-drive make the height: one step of 0.3 µm after each layer, until the block is 1.9 to 2.4 µm high. At the end bring the drive back to where it started.",
    physics: "In galvo writing the piezo moves the focus up and down, and it reaches only about 300 µm. Higher parts need the z-drive of the microscope: AddZDrivePosition moves the whole writing position by a distance, and it stays there until the next move. So a script can keep one flat layer at z = 0 and lift it again and again. Three things go wrong easily. The direction: this is a dip-in job with InvertZAxis 1, so a positive step leads away from the glass. The order: FindInterfaceAt goes back to the glass and drops all steps, so it stands before the loop, never in it. The end: a drive that is not brought back lets the next part begin high up in the liquid.",
    module: M("09-immersion", "Oil immersion, dip-in and air objectives"), view: { z: 1, axis: "y", at: 0 }, machine: { objective: "63x-dill", resist: "ip-dip" }, look: { azimuth: 24, elevation: -20 },
    starter: [
      "% Lesson 12: seven layers on the same place",
      "InvertZAxis 1           % dip-in: a positive step leads away from the glass",
      HEAD + "LaserPower 50",
      "ScanSpeed 10000",
      "",
      "var $slice = 0.3        % height of one step, micrometres",
      "var $layers = 7",
      "var $y = 0",
      "var $i = 0",
      "",
      "FindInterfaceAt 0       % the glass is z = 0",
      "for $i = 1 to $layers",
      "  for $y = -1.4 to 1.4 step 0.2",
      "    -1.5 $y 0",
      "    1.5 $y 0",
      "    Write",
      "  end",
      "end",
      "",
    ].join("\n"),
    solution: null,
    hints: [
      "The upright cut shows a flat plate: all layers lie on each other. Nothing in the script moves up.",
      "The command is  AddZDrivePosition  with a distance in micrometres. It belongs into the loop over the layers, after the  end  of the lines.",
      "So write  AddZDrivePosition $slice  just before the last  end .",
      "After seven steps the drive stands 2.1 µm higher. The last line of the job takes it back:  AddZDrivePosition -$layers * $slice .",
    ],
    check: function (s) {
      var d = more.tools.drive(s), q = s.dev && s.field ? more.tools.stopTip(s) : null, high = 0, f = s.field;
      if (f) for (var p = 0; p < f.data.length; p++) if (f.data[p] >= 1) high = Math.max(high, f.box[0][2] + Math.floor(p / (f.dims[0] * f.dims[1])) * f.cell[2]);
      var flat = isFinite(d.own.lo) && d.own.hi - d.own.lo < 1e-6, up = d.steps.length > 0 && d.steps[0] > 0;
      return [
        { ok: high >= 1.85 && high <= 2.45, text: "A block 1.9 to 2.4 µm high" + (high ? " (now " + fmt(high, 1) + " µm" + (d.reset > 1 && high < 1.5 ? ": FindInterfaceAt goes back to the glass every time" : !up && d.steps.length ? ": the steps lead into the glass" : "") + ")" : "") },
        { ok: flat && up, text: "All points lie at one height, and the z-drive makes the layers" + (!flat ? " (now the points have heights of their own)" : !d.steps.length ? " (now the z-drive never moves)" : !up ? " (now it moves the wrong way)" : "") },
        { ok: up && Math.abs(d.end) < 1e-6, text: "At the end the z-drive is back where it started" + (Math.abs(d.end) >= 1e-6 ? " (now it stands " + fmt(Math.abs(d.end), 1) + " µm " + (d.end > 0 ? "higher: the next part would begin in the liquid" : "lower: inside the glass") + ")" : "") },
        { ok: !!q && !q.fault && washedParts(s) === 0 && nothingBurnt(s), text: "The block is solid and stays on the glass" + (q && q.fault ? " (now " + q.fault + ")" : washedParts(s) ? " (now a part washes away)" : nothingBurnt(s) ? "" : " (now a line is over-exposed)") },
      ];
    },
    next: "Leave out the last line and write a second block at another x: it floats, because the drive still stands high. A dip-in job can also be written with InvertZAxis 0; then both signs turn round. Test the sign on your machine with a small, low print first.",
  });
  lessons[11].solution = lessons[11].starter.replace("seven layers on the same place", "the z-drive makes the height").replace(/  end\nend\n$/, "  end\n  AddZDrivePosition $slice\nend\nAddZDrivePosition -$layers * $slice     % back, for the next part\n");

  // Real jobs declare a loop counter before the loop (what the machine does with an undeclared
  // one is not documented), so every script here does too: the declarations are put in once, here.
  function declare(script) {
    var lines = script.split("\n"), need = [], firstFor = -1, lastVar = -1, i, m;
    for (i = 0; i < lines.length; i++) {
      if ((m = /^\s*for\s+(\$\w+)/i.exec(lines[i]))) {
        if (firstFor < 0) firstFor = i;
        var known = new RegExp("^\\s*(var|local)\\s+\\" + m[1] + "\\b", "im").test(script);
        if (!known && need.indexOf(m[1]) < 0) need.push(m[1]);
      } else if (firstFor < 0 && /^var\s/i.test(lines[i])) lastVar = i;
    }
    if (!need.length) return script;
    var add = need.map(function (n) { return "var " + n + " = 0"; });
    if (lastVar >= 0) lines.splice.apply(lines, [lastVar + 1, 0].concat(add));
    else lines.splice.apply(lines, [firstFor, 0].concat(add, [""]));
    return lines.join("\n");
  }
  lessons.forEach(function (l, i) { l.number = i + 1; l.track = "basics"; l.machine = l.machine || { objective: "63x", resist: "ip-dip" }; l.starter = declare(l.starter); l.solution = declare(l.solution); });

  // Lesson 10's next step: how long lies between the two exposures of an overlap, with the interface
  // finder before every block and without it, from the simulator's plan of the stored solution (its
  // times for the stage and the interface finder are teaching values).
  (function () {
    var l = lessons[9], obj = Sim.objectives["63x"];
    function gapOf(script) {
      var r = GWL.run(script, { machine: { referencePowerMw: 50, fieldDiameter: obj.field, configuration: "oil" } });
      var g = r.ok ? Sim.plan(r.events, { objective: "63x", resist: "ip-dip" }).segments : [];
      if (g.length < 2) return NaN;
      // the first two pieces, in the middle of their overlap
      var a = g[0], b = g[1], x = (Math.max(a.a[0], a.b[0]) + Math.min(b.a[0], b.b[0])) / 2;
      var at = function (k) { return k.t0 + Math.abs(x - k.a[0]) / k.speed; };
      return at(b) - at(a);
    }
    var found = gapOf(l.solution), plain = gapOf(l.solution.replace(/^\s*FindInterfaceAt.*\n/m, ""));
    l.next = "In the overlap the line is exposed twice. With FindInterfaceAt before every block, as in the solution, the stage move and the interface finder lie between the two exposures, " +
      fmt(found, 1) + " s in this model (teaching values): " + left(found) + " of the first exposure's net dose is left (memory time " + MEMORY + " ms), and the overlap comes out like the rest of the line. " +
      "Without FindInterfaceAt only the stage move lies between them, " + fmt(plain, 1) + " s: " + left(plain) + " is left, and the overlap comes out a little wider. " +
      "Real stitching also shows a step where the stage did not land exactly; the simulator's stage is perfect, a real one is not.";
  })();

  // The two other tracks. Their lessons join the list after the basics; their numbers start at 1 again.
  var more = waveguideLessons({ fmt: fmt, module: M, washedParts: washedParts, keptVolume: keptVolume, nothingBurnt: nothingBurnt });
  var waves = more.lessons.filter(function (l) { return l.track === "waveguides"; }), base = more.lessons.filter(function (l) { return l.track === "base"; });
  [waves, base].forEach(function (list) { list.forEach(function (l, i) { l.number = i + 1; }); });
  var tracks = [
    { id: "basics", title: "Basics", note: "GWL and the printing model, from the first line on.", lessons: lessons.slice() },
    { id: "waveguides", title: "Build waveguides", note: "From a straight core to a hollow block with numbered channels.", lessons: waves },
    { id: "base", title: "Build the infiltration base", note: "The parts of the printed base that leads two liquids to different channels, after A. Bayazeed, bachelor thesis, TU Kaiserslautern, 2020.", lessons: base },
  ];
  lessons = lessons.concat(waves, base);

  /** Grade a study against a lesson: { pass, steps, message } */
  function grade(lesson, st) {
    if (!st.result || !st.result.ok) {
      var p = (st.result ? st.result.problems : []).filter(function (q) { return q.level === "error"; })[0];
      return { pass: false, steps: [], message: "The script has an error" + (p && p.line ? " in line " + p.line : "") + ". Fix it first; the message next to the line says what is wrong." };
    }
    var steps;
    try { steps = lesson.check(st) || []; } catch (e) { return { pass: false, steps: [], message: "This script could not be checked. Run it once more, or load the lesson again." }; }
    steps = steps.map(function (q) { return { ok: !!q.ok, text: q.text }; });
    var pass = steps.length > 0 && steps.every(function (q) { return q.ok; }), left = steps.filter(function (q) { return !q.ok; }).length;
    return { pass: pass, steps: steps,
      message: pass ? "Passed. " + (lesson.next || "") : left === steps.length ? "Not yet. The list shows what the lesson asks for." : (left === 1 ? "Nearly: " : "") + left + " of " + steps.length + " still open." };
  }

  /* -------------------------------------------------------------------------- examples --- */

  var examples = [
    { id: "dose-series", title: "A dose series", note: "The same line at five powers, from too little to too much.",
      script: ["% the same line at five powers", HEAD + "ScanSpeed 10000", "var $power = 0", "var $y = 0", "",
        "for $i = 0 to 4", "  set $power = 30 + $i * 16", "  set $y = ($i - 2) * 1.2", "  LaserPower $power", "  -2.5 $y 0.25", "  2.5 $y 0.25", "  Write", "end", ""].join("\n") },
    { id: "merge", title: "Two lines that merge", note: "Two lines 1 µm apart at one end and 0.1 µm at the other.",
      script: ["% two lines that approach each other", HEAD + "LaserPower 50", "ScanSpeed 10000", "", "-3 0.5 0.2", "3 0.05 0.2", "Write", "", "-3 -0.5 0.2", "3 -0.05 0.2", "Write", ""].join("\n") },
    { id: "woodpile", title: "A woodpile", note: "Six layers of rods, alternately along x and y.", script: null },
    { id: "bridge", title: "A bridge and a loose bar", note: "One bar stands on posts, the other was written into the liquid.",
      script: ["% a bar on two posts, and the same bar with nothing below it", HEAD + "LaserPower 50", "ScanSpeed 10000", "",
        "% the posts: from the glass straight up", "-2 -1 0", "-2 -1 1.5", "Write", "2 -1 0", "2 -1 1.5", "Write",
        "% the bar on top of them", "-2.5 -1 1.5", "2.5 -1 1.5", "Write", "",
        "% the same bar, alone", "-2.5 1 1.5", "2.5 1 1.5", "Write", ""].join("\n") },
    { id: "helix", title: "A helix", note: "One trajectory of 145 points from sin and cos.", script: null },
    { id: "block", title: "A block: slicing and hatching", note: "Lines 0.2 µm apart in layers 0.3 µm apart, the starting recipe for IP-Dip. Neighbouring lines are written milliseconds apart and each layer soon after the one below, while the resist still remembers their net doses, so they add up and this small block hardens solid (course module 9).",
      script: ["% a block of 3 x 3 x 1.5 µm, filled with lines (hatching) in layers (slicing)", HEAD + "LaserPower 40          % the starting recipe: 40 % at 10000 µm/s", "ScanSpeed 10000",
        "var $hatch = 0.2         % distance between lines, µm", "var $slice = 0.3         % distance between layers, µm", "var $size = 3", "var $half = $size / 2", "var $lo = -$half",
        "var $y = 0", "var $z = 0", "", "FindInterfaceAt 0.3      % start 0.3 µm inside the glass, so that the block sticks", "",
        "for $l = 0 to 5", "  set $z = $l * $slice", "  for $i = 0 to $size / $hatch", "    set $y = $lo + $i * $hatch", "    $lo $y $z", "    $half $y $z", "    Write", "  end", "end", ""].join("\n") },
    { id: "text", title: "A label", note: "WriteText with the simulator's own letters: check on your machine.",
      script: ["% a label and a frame", HEAD + "LaserPower 50", "ScanSpeed 10000", "", "TextFontSize 3", "TextLaserPower 50", "TextScanSpeed 10000",
        "TextPositionX -6", "TextPositionY -1.5", "TextPositionZ 0.2", "WriteText \"DLW 1\"", "", "% a frame around it: one trajectory, closed", "-8 -3.5 0.2", "8 -3.5 0.2", "8 3.5 0.2", "-8 3.5 0.2", "-8 -3.5 0.2", "Write", ""].join("\n") },
    { id: "dots", title: "Single exposures", note: "PulsedMode: the focus rests at each point. Longer exposure, taller voxel.",
      script: ["% single exposures at rest: a row of voxels with rising exposure time", HEAD.replace("ContinuousMode", "PulsedMode") + "LaserPower 40", "var $t = 0", "var $x = 0", "",
        "for $i = 0 to 5", "  set $t = 0.02 * pow(2, $i)     % 0.02 to 0.64 ms", "  set $x = ($i - 2.5) * 1", "  ExposureTime $t", "  $x 0 0.1", "  Write", "end", ""].join("\n") },
  ];
  examples[2].script = lessons[6].solution.replace("% Lesson 7: a woodpile", "% a woodpile: layers of rods, alternately along x and y");
  examples[4].script = lessons[7].solution.replace("% Lesson 8: a helix from a loop", "% a helix: one trajectory computed with sin and cos");
  examples = examples.concat(more.examples);
  examples.forEach(function (x) { x.script = declare(x.script); });

  return { tracks: tracks, lessons: lessons, tools: more.tools, examples: examples, basePlan: more.plan, begin: begin, finish: finish, study: study, grade: grade, version: "1.0" };
});
