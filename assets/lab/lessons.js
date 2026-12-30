/* The lessons and examples of the print lab (lab/index.html), and the function that studies a
 * script for them.
 *
 *   LabLessons.tracks    [{ id, title, note, lessons: [..] }]: "Basics" (written here), "Build
 *                           waveguides" and "Build the infiltration base" (both in
 *                           assets/lab/waveguide-lessons.js, loaded before this file)
 *   LabLessons.lessons   the lessons of all tracks in one list, the basics first:
 *                        [{ id, track, number (in its track), title, goal, physics, module: { href, title },
 *                           starter, solution, hints: [..], check(study) -> [{ ok, text, pending, says }], next,
 *                           coarse (true: the check reads the lines of the job, or the fine boxes of the print
 *                           report, never the dose field, so the lesson is judged at any size; else a job that
 *                           the field cannot follow is not judged),
 *                           machine: { objective, resist } it is made for, needs: [ids of the lessons to do
 *                           first], note (a marked remark), view (the places of the two cuts), look (the first
 *                           viewing angle), figure (a drawing: { svg, caption }), sizes (what the real part
 *                           measures: [name, µm, µm in the lesson, mark, page]) }]; from needs on all may be missing
 *   LabLessons.examples  [{ id, title, note, script, objective, resist }]
 *   LabLessons.study(script, { objective, resist, maxCells, maxSide })   -> study, everything done at once
 *   LabLessons.begin(script, options) -> study without the dose field filled in; the page fills
 *                           study.field in slices (field.addUntil) and then calls
 *                           (options also: files, lenient, thresholdPercent, damagePercent, work, lesson; see begin)
 *   LabLessons.finish(study)            development, and what became of every written line
 *   LabLessons.grade(lesson, study)  -> { pass, steps: [{ ok, text, pending }], message, judged, reason }
 *                           (never a pass for a job that stopped before its end, or of which the report says that
 *                           nothing is left on the glass. judged: false with the reason
 *                           "large" or "coarse" for a job that a lesson does not judge: see grade)
 *   LabLessons.report(study)         the print report of the study (PrintSim.inspect), made once and kept on it
 *
 * A study: { script, result (GWL.run), job (PrintSim.plan), field, dev (PrintSim.develop),
 *            fine (is the dose field fine enough to trust what it says about single lines?),
 *            partial (true: the job stopped before its end, and this is what it wrote up to
 *            there), stoppedAt (of GWL.run: { line, file, mainLine, code }, or null),
 *            cells (the samples its dose field may have), cut ({ shown, of, most }: only with the option
 *            work, when the job is so dense that only its first exposures are studied),
 *            fates (when fine: one entry per job.segments, 1 where that piece washes away or lies
 *            in the glass altogether; a sum of the samples along each piece, which strokes is made from. What the
 *            page, the picture and the lists of the lessons say of a line is the report's own list: facts.fates of
 *            the first item of LabLessons.report, where 1 stays, 0 is not there and 2 is not known),
 *            strokes: one per exposed polyline that is not text:
 *              { line, file, mainLine (file: null for the main job; else the name of the included
 *                file that `line` is a line of, and mainLine the line of the job that includes it),
 *                points (on the sample, µm), power, speed, length, level, z, ratio, state,
 *                width, height, t0, t1 (when it is written, s),
 *                pieces, inGlass, sunk (how many line segments it has; how many of them lie in the
 *                glass altogether; how many are centred below its surface with the top in the resist),
 *                above (µm that the top of a line reaches into the resist when it is centred below
 *                the surface over its whole length; else 0),
 *                glass (true: all of it was written into the glass; then hardens and stays are false),
 *                hardens, stays (true, false, or null when the field cannot say) } }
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

  // The dose field of a study: about 1.2 million samples and at most 400 a side. The picture of the page
  // (assets/lab/player.js) has the same budget, so that the report, the checks and the picture can follow the
  // same lines. options.maxCells and options.maxSide name another one. least: the coarsest field that a work
  // budget may leave to free play; lesson: the coarsest one for a lesson, which is the coarsest field that the
  // checks of the lessons were tried on (tools/lab/test-lab.js tries every variant on 300 000 and on 1.2 million).
  var FIELD = { maxCells: 1200000, maxSide: 400, least: 40000, lesson: 300000 };
  function exposes(result) {
    var ev = result.events || [];
    for (var i = 0; i < ev.length; i++) if (ev[i].type === "path" || ev[i].type === "dot") return true;
    return false;
  }
  // The work of a dose field: every exposure is added to all samples within reach of its path, so the number of
  // sample visits is about (samples of the field) x density(job), where the density says how often the same place
  // is written over: the volume within reach of all exposures (each taken alone) over the volume of the field's box.
  // A dense block has about 15, a finely sampled curve some hundreds, a loop that writes one line 200 000 times
  // tens of thousands. (The reach, 0.8 x the height of the focus, was fitted to times measured with the 63x objective.)
  function density(job) {
    var b = job.fieldBox, V = b ? (b[1][0] - b[0][0]) * (b[1][1] - b[0][1]) * (b[1][2] - b[0][2]) : 0, R = 0.45;
    try { R = 0.8 * job.model.optics.fwhm.squared.axial; } catch (e) { R = 0.45; }
    return V > 0 ? ((job.segments.length + job.dots.length) * 8 * R * R * R + (job.length || 0) * 4 * R * R) / V : 0;
  }
  // the events of a run up to its first `keep` exposures (a path of n points counts as n - 1), whole paths only
  function firstExposures(events, keep) {
    for (var i = 0, n = 0; i < events.length; i++) {
      var e = events[i];
      if (e.type === "path") n += Math.max(1, (e.points ? e.points.length : 2) - 1); else if (e.type === "dot") n++; else continue;
      if (n >= keep) return events.slice(0, i + 1);
    }
    return events;
  }

  /* begin(script, { objective, resist, files, lenient, thresholdPercent, damagePercent, maxCells, maxSide })
     files: { name: text } for include lines. lenient: true skips a well-formed line whose command the simulator does
     not know, with a warning (free play; the lessons stay strict). thresholdPercent, damagePercent: a calibration
     of the resist (PrintSim.model), for free play only.
     A job that stopped before its end (an error on a late line, or a limit of the simulator) has written what came
     before: that is planned and developed like any other job. Its study has partial: true and stoppedAt (of
     GWL.run), and grade() never passes it. Only a script that exposed nothing before its error has nothing to study.
     work (free play and the lessons of the page; the tests of the stored scripts pass none): the most sample visits
     the dose field may cost, see density(). The field then gets fewer samples for a job that needs more (never
     fewer than FIELD.least; study.cells says how many), and of a job that would still cost more only the first
     exposures are studied: study.cut = { shown, of, most }, and partial is true.
     lesson: true (the page, for a lesson): the field is never made coarser than FIELD.lesson, the coarsest one the
     checks were tried on, so a lesson job is either studied on a field its checks know or cut, and grade() then
     says "not judged: this job is too large for a lesson". No stored starter or solution comes near the budget of
     the page (they cost 33 million visits at most, of 60 million). */
  function begin(script, o) {
    o = o || {};
    var resist = o.resist && Sim.resists[o.resist] ? o.resist : null;
    var objective = o.objective && Sim.objectives[o.objective] ? o.objective : null;
    if (!resist && !objective) { objective = "63x"; resist = "ip-dip"; }
    if (!objective) objective = Sim.resists[resist].objective || "63x";
    if (!resist) resist = Object.keys(Sim.resists).filter(function (k) { return Sim.resists[k].objective === objective; })[0] || "ip-dip";
    var obj = Sim.objectives[objective];
    var study = { script: String(script == null ? "" : script), objective: objective, resist: resist,
      result: null, job: null, field: null, dev: null, fine: false, strokes: [], fates: null, done: false, partial: false, stoppedAt: null };
    study.result = GWL.run(study.script, { files: o.files || undefined, lenient: o.lenient === true,
      machine: { referencePowerMw: 50, fieldDiameter: obj.field, configuration: obj.immersion === "dip-in" ? "dip-in" : "oil" } });
    var res = study.result;
    if (!res.ok && !(res.stoppedAt && exposes(res))) { study.done = true; return study; }
    if (res.stoppedAt) { study.partial = true; study.stoppedAt = res.stoppedAt; }
    var how = { objective: objective, resist: resist };
    if (o.thresholdPercent > 0) how.thresholdPercent = +o.thresholdPercent;
    if (o.damagePercent > 0) how.damagePercent = +o.damagePercent;
    study.job = Sim.plan(res.events, how);
    var cells = o.maxCells || FIELD.maxCells, least = Math.min(cells, o.lesson === true ? FIELD.lesson : FIELD.least);
    if (o.work > 0 && (study.job.segments.length || study.job.dots.length)) {
      var q = density(study.job);
      if (q * least > o.work) {
        // even the coarsest field would take minutes: the same place is written thousands of times (a loop that
        // does not end?). Only the first exposures are studied, as many as a third of the budget pays for at
        // full fineness: such a job is most often a mistake, and its writer should see that soon.
        var all = study.job.segments.length + study.job.dots.length, most = Math.max(1, Math.floor(all * o.work / (q * least))), pay = o.work / 3, keep = Math.max(1, Math.floor(all * pay / (q * cells))), cutJob, tries = 0;
        do { cutJob = Sim.plan(firstExposures(res.events, keep), how); q = density(cutJob); if (q * cells <= pay) break; keep = Math.max(1, keep >> 1); } while (++tries < 10);
        study.job = cutJob; study.partial = true;
        // most: about how many exposures as close to each other as these the coarsest allowed field could follow
        study.cut = { shown: cutJob.segments.length + cutJob.dots.length, of: all, most: most };
      }
      cells = Math.max(least, Math.min(cells, Math.floor(o.work / Math.max(q, 1e-9))));
    }
    study.cells = cells;
    var job = study.job;
    if (job.segments.length || job.dots.length) {
      study.field = Sim.field(job, { box: job.fieldBox, maxCells: cells, maxSide: o.maxSide || FIELD.maxSide });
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

  /* finish(study): the development, and what became of every written line (study.strokes).
     study.fates, only when the dose field can follow the lines (study.fine): one entry per job.segments, 1 where
     that piece washes away, that is where fewer than a tenth of the samples along it lie in polymer that stays.
     (The fate that the page shows is facts.fates of the print report, see the head of this file.) */
  function finish(study) {
    if (study.done) return study;
    var job = study.job, f = study.field;
    if (f) study.dev = Sim.develop(f);
    var byEvent = {}, events = study.result.events, all = job.segments, i, s;
    for (i = 0; i < all.length; i++) { s = all[i]; (byEvent[s.event] = byEvent[s.event] || []).push(i); }
    // along every piece: how many samples lie in polymer that stays, and how many in polymer that washes away
    var told = !!(study.dev && study.fine), nKept = null, nWashed = null, nAll = null;
    if (told) {
      nKept = new Uint16Array(all.length); nWashed = new Uint16Array(all.length); nAll = new Uint16Array(all.length);
      study.fates = new Uint8Array(all.length);
      for (i = 0; i < all.length; i++) {
        var g0 = all[i], len0 = Math.hypot(g0.b[0] - g0.a[0], g0.b[1] - g0.a[1], g0.b[2] - g0.a[2]);
        // A piece that lies in the glass altogether hardens nothing and is not sampled: lifted to the surface (as
        // the samples of a piece that crosses it are, below) it would find the polymer of whatever stands above it.
        if (g0.glass) { study.fates[i] = 1; continue; }
        var m0 = Math.max(2, Math.min(40, Math.ceil(len0 / (2 * f.cell[0])))), k0 = 0, w0 = 0;
        for (var q0 = 0; q0 <= m0; q0++) {
          var u0 = q0 / m0, x0 = g0.a[0] + u0 * (g0.b[0] - g0.a[0]), y0 = g0.a[1] + u0 * (g0.b[1] - g0.a[1]), z0s = Math.max(0, g0.a[2] + u0 * (g0.b[2] - g0.a[2]));
          if (around(f, study.dev.kept, x0, y0, z0s)) k0++; else if (around(f, study.dev.washed, x0, y0, z0s)) w0++;
        }
        nKept[i] = k0; nWashed[i] = w0; nAll[i] = m0 + 1;
        if (10 * k0 < m0 + 1) study.fates[i] = 1;
      }
    }
    for (i = 0; i < events.length; i++) {
      var e = events[i];
      if (e.type !== "path" || e.text) continue;
      var ids = byEvent[e.index] || [], segs = ids.map(function (id) { return all[id]; });
      if (!segs.length) continue;
      var st = { event: e.index, line: e.line, firstLine: e.firstLine, power: e.power, speed: e.speed, stage: e.stage,
        points: e.points.map(function (p) { return [p[0] + e.stage[0], p[1] + e.stage[1], p[2]]; }),
        local: e.points, length: e.length, ratio: Infinity, width: Infinity, height: 0, state: "ok", level: true };
      var z0 = st.points[0][2], zmin = z0, zmax = z0;
      st.points.forEach(function (p) { zmin = Math.min(zmin, p[2]); zmax = Math.max(zmax, p[2]); });
      st.level = zmax - zmin < 1e-6; st.z = (zmin + zmax) / 2; st.zmin = zmin; st.zmax = zmax;
      var under = 0, over = 0, glass = 0, sunk = 0, above = 0;
      st.t0 = Infinity; st.t1 = -Infinity;
      segs.forEach(function (g) {
        st.t0 = Math.min(st.t0, g.t0); st.t1 = Math.max(st.t1, g.t1);
        st.ratio = Math.min(st.ratio, g.ratio); st.width = Math.min(st.width, g.width); st.height = Math.max(st.height, g.height);
        if (g.state === "under") under++; else if (g.state === "over") over++;
        if (g.glass) glass++; else if (g.sunk) { sunk++; if (g.above > above) above = g.above; }
        // where the line stands in the job: its own line, and for a line of an included file the file and the
        // line of the main job that includes it (PrintSim.plan)
        if (st.file === undefined) { st.file = g.file == null ? null : g.file; st.mainLine = g.file == null ? null : g.mainLine == null ? null : g.mainLine; }
      });
      st.state = over ? "over" : under ? "under" : "ok";
      st.pieces = segs.length; st.inGlass = glass; st.sunk = sunk;     // of its pieces: in the glass altogether; centred below the surface, with the top in the resist
      st.glass = glass === segs.length;        // written into the glass, all of it: there is no resist there
      st.above = sunk && sunk + glass === segs.length ? above : 0;      // every piece centred below the surface: how far its top reaches into the resist (µm)
      st.hardens = !st.glass && under < segs.length;
      st.stays = null; st.washes = null;
      if (st.glass) { st.stays = false; st.washes = false; st.kept = 0; st.washed = 0; }     // nothing is there that could stay or wash away
      else if (told) {
        var kept = 0, washed = 0, n = 0;
        ids.forEach(function (id) { kept += nKept[id]; washed += nWashed[id]; n += nAll[id]; });      // (pieces in the glass have no samples)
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
  // How many parts wash away, as the print report counts them. Where it takes nothing from the development of the
  // whole job (facts.resolved === false: a weak fill hardens in threads that the samples break into crumbs, say) and
  // where nothing stays at all, no loose part is counted here either: what the list says then is the report's verdict,
  // see agreed(). 1 where the report names what washes away and does not count its pieces (facts.partsCounted).
  function washedParts(study) {
    var v = study.dev ? verdict(study) : null, f = v ? v.facts : null;
    if (!f) return study.dev ? study.dev.stats.washedParts : 0;
    if (f.resolved === false || f.verdict === "nothing") return 0;
    return f.partsCounted === false ? (f.washedVolume > 0 ? 1 : 0) : f.washedParts > 0 ? f.washedParts : 0;
  }
  // the same in words: "2 parts wash", "1 part washes", and "a part washes" where the pieces are not counted
  function washedWords(study) {
    var n = washedParts(study), v = n ? verdict(study) : null;
    return !n ? "" : v && v.facts.partsCounted === false ? "a part washes" : n + (n > 1 ? " parts wash" : " part washes");
  }
  /* What the verdict of the print report says of some pieces of the job (entries of job.segments; without a list: of
     every line segment and point exposure), counted: { stay, gone, open }. Its facts.fates and facts.dotFates name
     every exposure: 1 stays, 0 is not there after development, 2 not known. A piece in the glass counts as nothing:
     there is no resist that could stay or go. all: true also counts the pieces that are below the threshold, which
     may harden together with their neighbours; else only what hardens by itself counts. null without a verdict. */
  function fatesOf(study, list, all) {
    var v = verdict(study), f = v ? v.facts : null, seg = study.job ? study.job.segments : [], dots = study.job ? study.job.dots : [], n = { stay: 0, gone: 0, open: 0 }, chosen = null;
    if (!f || !f.fates || f.fates.length !== seg.length) return null;
    if (list) { chosen = new Set(); list.forEach(function (g) { chosen.add(g); }); }
    function add(e, fate) { if (!e.glass && (all || e.width > 0) && (!chosen || chosen.has(e))) n[fate === 1 ? "stay" : fate === 0 ? "gone" : "open"]++; }
    for (var i = 0; i < seg.length; i++) add(seg[i], f.fates[i]);
    if (f.dotFates && f.dotFates.length === dots.length) for (i = 0; i < dots.length; i++) add(dots[i], f.dotFates[i]);
    return n;
  }
  /* Does this written line (an entry of study.strokes) stay on the glass? As the report says it of its pieces: true when
     every piece outside the glass stays, false when one of them is not there after development, null when the report
     does not know. (The pieces of all lines are gone through once and kept on the study.) */
  function staying(study, k) {
    if (k.glass) return false;
    var v = verdict(study), F = v ? v.facts.fates : null, seg = study.job.segments, by = study._staying;
    if (!F || F.length !== seg.length) return k.stays;
    if (!by) {
      by = study._staying = {};
      for (var i = 0; i < seg.length; i++) if (!seg[i].glass) { var n = by[seg[i].event] || (by[seg[i].event] = [0, 0, 0]); n[F[i]]++; }
    }
    var q = by[k.event];
    return !q ? false : q[0] ? false : q[2] ? null : true;
  }
  /* The hatched fills that the print report looked at, each in a fine box in its middle: power, speed and closes (true,
     false, or null when it was not looked at). They stand in the facts of its verdict. */
  function fillsOf(study) {
    var v = verdict(study);
    return v && Array.isArray(v.facts.fills) ? v.facts.fills : [];
  }
  // is anything left on the glass at all? (what of it, and whether the report can tell, is the matter of agreed())
  function keeps(study) {
    var v = study.dev ? verdict(study) : null;
    return !!study.dev && (v ? v.facts.verdict !== "nothing" : study.dev.stats.keptVolume > 0);
  }
  function distinct(list, tol) {
    var out = [];
    list.slice().sort(function (a, b) { return a - b; }).forEach(function (v) { if (!out.length || v - out[out.length - 1] > (tol || 1e-6)) out.push(v); });
    return out;
  }

  // The header of every script of the basics and of the examples: a dip-in job with the 63× objective in
  // IP-Dip (the machine of every basic lesson, see BASICS below). InvertZAxis 1 is what a dip-in job sets, so
  // that z counts away from the glass; FindInterfaceAt 0 puts z = 0 on the glass before anything is written.
  var HEAD = "InvertZAxis 1       % dip-in\nGalvoScanMode\nContinuousMode\nPowerScaling 1.0\nFindInterfaceAt 0   % glass: z = 0\n";
  var BASICS = { objective: "63x-dill", resist: "ip-dip" };
  // the memory of the standard resist (MODEL.md, section 5.3), from the model: the memory time in ms,
  // and how much of a net dose is left after a pause of one second, in percent
  var STD = Sim.model(BASICS);
  var MEMORY = fmt(STD.memoryTime * 1000, 0), LEFT1 = fmt(100 * STD.memoryAfter(1, 1), 0);
  function left(gap) { var v = 100 * STD.memoryAfter(1, gap); return v < 0.5 ? "almost nothing" : fmt(v, 0) + " %"; }
  function M(folder, title) { return { href: "modules/" + folder + "/index.html", title: title }; }

  /* --------------------------------------------------------------------------- lessons --- */

  var lessons = [];

  // 1 ---------------------------------------------------------------------------------------
  lessons.push({
    id: "line", title: "A point and a line",
    goal: "Expose the line that the two points describe. Then add a second trajectory with three points, so that it has a corner.",
    physics: "A GWL job is a list of points, x y z in micrometres, and settings. Points only collect. Write sends the focus along them with the laser on and empties the list. These lessons print dip-in, with the 63× objective in IP-Dip: on the machine the part hangs under the glass, with the objective below it. The picture shows it glass-down, as you look at the sample after development, and the lessons speak in the same way: above the glass, up and higher mean away from the glass. That is the way z counts with InvertZAxis 1, the first line of the header. FindInterfaceAt 0 finds the glass and calls its surface z = 0. So z is the height of the middle of the focus above the glass; a line is about three times taller than wide, like the focus (module 3), so at z = 0.2 it still reaches the glass and sticks.",
    module: M("03-voxel", "The voxel: size and shape"),
    starter: [
      "% Lesson 1: a point and a line",
      "% The header of every job here: dip-in,",
      "% the mirrors move the focus, laser on",
      "% between points, the glass is found",
      HEAD + "% percent of the reference power",
      "LaserPower 50",
      "ScanSpeed 10000     % µm per second",
      "",
      "% two points: x y z in micrometres",
      "-3 0 0.2",
      "3 0 0.2",
      "% nothing is exposed yet:",
      "% what is missing?",
      "",
    ].join("\n"),
    solution: [
      "% Lesson 1: a point and a line",
      HEAD + "% percent of the reference power",
      "LaserPower 50",
      "ScanSpeed 10000     % µm per second",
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
      "For the second trajectory write three point lines and then Write again. A trajectory with three points is two lines joined at the middle point. Put the middle point to one side of the straight way between the other two: that makes the corner.",
      "Keep z at 0.2 so that the new line also touches the glass.",
    ],
    check: function (s) {
      // a corner: two pieces of a trajectory that follow each other and whose directions differ by more than 10 degrees
      // (three points on one straight line are no corner)
      function turns(k) {
        for (var i = 2; i < k.points.length; i++) {
          var a = k.points[i - 2], b = k.points[i - 1], c = k.points[i], u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - b[0], c[1] - b[1], c[2] - b[2]];
          var lu = Math.hypot(u[0], u[1], u[2]), lv = Math.hypot(v[0], v[1], v[2]);
          if (lu > 1e-6 && lv > 1e-6 && (u[0] * v[0] + u[1] * v[1] + u[2] * v[2]) / (lu * lv) < Math.cos(10 * Math.PI / 180)) return true;
        }
        return false;
      }
      var st = s.strokes, many = st.filter(function (k) { return k.points.length >= 3; }), corner = many.filter(turns);
      // (lines are counted; parts, in the words of the report, only where no line is loose as a whole)
      var soft = st.filter(function (k) { return !k.hardens; }).length, loose = st.filter(function (k) { return k.hardens && staying(s, k) === false; }).length, part = washedWords(s);
      return [
        { ok: st.length >= 1 && st.some(function (k) { return k.length >= 2; }), text: "A line of at least 2 µm is exposed" + (st.length ? "" : " (now the points are there, but no Write follows them)") },
        // two trajectories are asked for: one Write after all the points makes one
        { ok: st.length >= 2 && corner.length >= 1, text: "A second trajectory with a corner: three or more points, not in one line" + (st.length === 1 ? " (two trajectories are needed: now one, with " + st[0].points.length + " points)" :
          st.length >= 2 && !many.length ? " (now none has more than two points)" : st.length >= 2 && !corner.length ? " (now its points lie in one straight line, or nearly: move the middle point further to one side)" : "") },
        // everything that is exposed, however many trajectories there are; nothing to judge before the first Write.
        // says: the line follows the verdict of the print report (see agreed): lines that are centred in the glass,
        // as without the InvertZAxis line of the header, harden only at their tops, and the report says so
        { ok: st.length >= 1 && !soft && !loose && !part, pending: !st.length, says: "stays", text: "Everything hardens and stays on the glass" + (soft ? " (now " + soft + " of " + st.length + " do not harden)" : !loose && part ? " (now " + part + " away)" : loose ? " (now " + loose + " wash" + (loose === 1 ? "es" : "") + " away)" : "") },
      ];
    },
    next: "Move both points of the first line up to z = 1 and look at the Developed view: the line no longer reaches the glass and washes away. Lesson 5 is about that.",
  });

  // 2 ---------------------------------------------------------------------------------------
  lessons.push({
    id: "threshold", title: "Find the threshold",
    goal: "Change the power series so that it brackets the threshold: the weakest line must not harden, the strongest must, and no two neighbouring powers may differ by more than 2 %. The script uses a loop, which lesson 6 explains: here change only its numbers. Then read from the checklist between which two powers the threshold lies, and compare with Window under Numbers of the job.",
    physics: "Resist hardens only where the dose reaches a threshold. In two-photon writing the dose grows with the square of the laser power, so a line appears suddenly as the power rises, and grows quickly after that. Every real resist and every machine has its own threshold; finding it with a series like this one is the first thing to do with a new resist. The number you find here is that of the model, not of a real print.",
    module: M("04-threshold", "The polymerization threshold"),
    starter: [
      "% Lesson 2: a power series",
      HEAD + "ScanSpeed 10000",
      "var $power = 0",
      "var $y = 0",
      "",
      "for $i = 0 to 4",
      "  % 40, 50, 60, 70, 80 percent",
      "  set $power = 40 + $i * 10",
      "  set $y = $i * 1.5 - 3",
      "  LaserPower $power",
      "  % z = 0: the middle of the focus on",
      "  % the glass, so that even the",
      "  % thinnest line touches it",
      "  -3 $y 0",
      "  3 $y 0",
      "  Write",
      "end",
      "",
    ].join("\n"),
    solution: [
      "% Lesson 2: a series at the threshold",
      HEAD + "ScanSpeed 10000",
      "var $power = 0",
      "var $y = 0",
      "",
      "for $i = 0 to 6",
      "  % 30, 32, ... 42 percent",
      "  set $power = 30 + $i * 2",
      "  set $y = $i * 1.2 - 3.6",
      "  LaserPower $power",
      "  % z = 0: the middle of the focus on",
      "  % the glass, so that even the",
      "  % thinnest line touches it",
      "  -3 $y 0",
      "  3 $y 0",
      "  Write",
      "end",
      "",
    ].join("\n"),
    hints: [
      "All five lines of the starter harden: the threshold is below 40 %. Start the series lower.",
      "Change the line that sets $power: a lower start value and a smaller step, for example 30 + $i * 2.",
      "Lines below the threshold are drawn as dashed ghosts in the Writing view and are gone in the Developed view. The table under Numbers of the job lists the dose of every line.",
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
        { ok: powers.length >= 5 && speeds.length === 1, text: "At least five lines, each with another power, all at one speed" + (powers.length ? " (" + powers.length + " powers" + (speeds.length > 1 ? ", " + speeds.length + " speeds" : "") + ")" : "") },
        { ok: bracket, says: "hardens", text: !st.length ? "The weakest line does not harden and the strongest does" : lastUnder == null ? "The weakest line does not harden (now every line hardens: start lower)" : firstOk == null ? "The strongest line hardens (now none does: go higher)" : bracket ? "The weakest line does not harden and the strongest does" : "The weakest line does not harden and the strongest does (now a line of " + fmt(lastUnder, 2) + " % does not harden although one of " + fmt(firstOk, 2) + " % does: use one speed and one height)" },
        // the two powers next to the threshold, with two decimals: 34.75 is not 34.8. Not to be judged before the series brackets it.
        { ok: bracket && firstOk - lastUnder <= 2 + 1e-9, pending: !bracket, text: bracket ? "The threshold is bracketed to 2 %: it lies between " + fmt(lastUnder, 2) + " % and " + fmt(firstOk, 2) + " %" + (firstOk - lastUnder > 2 + 1e-9 ? " (too wide a step)" : "") : "The two powers on either side of the threshold differ by 2 % or less" },
        { ok: st.length > 0 && nothingBurnt(s), pending: !st.length, text: "No line is over-exposed" },
      ];
      return steps;
    },
    next: "Change ScanSpeed to 40000 and find the threshold again. It is higher: the next lesson says why, and by how much.",
  });

  // 3 ---------------------------------------------------------------------------------------
  // For the next step of lesson 3, from the model: the power that gives the line of 50 % at 10 000 µm/s
  // its width again at another speed, and the writing window at that speed.
  function sameWidthPower(speed) {
    var w = STD.lineSize(50, 10000).width, lo = 35, hi = 400;
    for (var i = 0; i < 50; i++) { var mid = (lo + hi) / 2; if (STD.lineSize(mid, speed).width >= w) hi = mid; else lo = mid; }
    return hi;
  }
  var FAST = STD.window(40000);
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
      "-3 -1 0.1",
      "3 -1 0.1",
      "Write",
      "",
      "% twice as fast: which power gives",
      "% the same line?",
      "LaserPower 50",
      "ScanSpeed 20000",
      "-3 1 0.1",
      "3 1 0.1",
      "Write",
      "",
    ].join("\n"),
    solution: [
      "% Lesson 3: the same line at two speeds",
      HEAD,
      "% the reference line",
      "LaserPower 50",
      "ScanSpeed 10000",
      "-3 -1 0.1",
      "3 -1 0.1",
      "Write",
      "",
      "% twice as fast, with more power: the",
      "% same dose, counted in thresholds",
      "LaserPower 65.9",
      "ScanSpeed 20000",
      "-3 1 0.1",
      "3 1 0.1",
      "Write",
      "",
    ].join("\n"),
    hints: [
      "The table under Numbers of the job lists width and height of both lines. Change the second LaserPower and watch its row.",
      "The rule P² / v says 50 × √2 = 70.7 %. Try it: the second line is then a little wider than the first.",
      "Go down from 70.7 % in steps of 1 %, then of 0.1 %. Powers may have decimals.",
    ],
    check: function (s) {
      var st = s.strokes.filter(straight);
      var a = st[0], b = st[st.length - 1], two = st.length >= 2 && a && b && a !== b;
      var fast = two && Math.max(a.speed, b.speed) / Math.min(a.speed, b.speed) >= 1.999;
      // the difference of the two widths as the list prints them, in whole nanometres: what is shown is what is judged
      var dw = two ? Math.abs(Math.round(a.width * 1000) - Math.round(b.width * 1000)) : NaN;
      var both = two && a.hardens && b.hardens;
      return [
        { ok: !!fast, text: "Two lines, one written at least twice as fast as the other" + (two && !fast ? (Math.abs(a.speed - b.speed) < 1e-6 ? " (now both at one speed)" : " (now " + fmt(Math.max(a.speed, b.speed) / Math.min(a.speed, b.speed), 2) + " times as fast)") : "") },
        { ok: both && nothingBurnt(s), pending: !two, says: "hardens", text: "Both harden and neither is over-exposed" + (!two || both ? (two && !nothingBurnt(s) ? " (now a line is over-exposed)" : "") : " (now " + (a.hardens || b.hardens ? "one does" : "both do") + " not harden)") },
        // the widths alone: the speeds are the matter of the first item
        { ok: both && dw <= 5, pending: !both, says: "hardens", text: both ? "Equal width: " + nm(a.width) + " and " + nm(b.width) + (dw <= 5 ? "" : " (" + dw + " nm apart)") : "Both lines are equally wide, to within 5 nm" },
      ];
    },
    next: "Try four times the speed (40000). For the same width you would need about " + fmt(sameWidthPower(40000), 0) + " %, above the damage limit of " + fmt(FAST.damage, 0) + " %: at this speed the window (" + fmt(FAST.threshold, 0) + " to " + fmt(FAST.damage, 0) + " %) has no room for a line this thick. Fast writing needs a resist made for it.",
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
      "% the spacing of the two lines, µm",
      "var $d = 0.15",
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
      "% the smallest spacing that leaves",
      "% a gap, to 0.01 µm",
      "var $d = 0.26",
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
      "Look at the card Dose along a cut, further down the page, and put the cut across the lines (Cut along y): where the curve between the two peaks is above the threshold line, the lines are joined.",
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
        // why it is open is said in words: the number of lines, their direction, or the one that does not harden
        { ok: !!two, says: "hardens", text: "Two parallel lines at one height, both above the threshold" + (two ? "" : st.length !== 2 ? " (now " + st.length + " straight level line" + (st.length === 1 ? "" : "s") + ")" :
          d == null ? " (now they are not parallel)" : d <= 1e-6 ? " (now one lies on the other)" : " (now " + (a.hardens || b.hardens ? "one does not harden" : "neither hardens") + ")") },
        { ok: two && low < 1, pending: !two, text: two ? (low < 1 ? "A gap is left: between the lines the net dose falls to " + fmt(low, 2) + " × the threshold" : "A gap is left between them: now the net dose stays at " + fmt(low, 2) + " × the threshold or more all the way across, so they harden into one") : "A gap is left between them" },
        // which spacing is the smallest can only be said of a spacing that leaves a gap
        { ok: two && low < 1 && d <= least + 0.04, pending: !(two && low < 1), text: two && low < 1 && d > least + 0.04 ? "The smallest such spacing: at " + fmt(d, 3) + " µm there is still room, go closer" : "It is the smallest such spacing, to within 0.04 µm" },
      ];
    },
    next: "Now put a line  Wait 1  between the two lines: the job rests one second, and only " + LEFT1 + " % of the first line's net dose is left when the second comes. Look for the smallest spacing again: the lines can go closer, down to about the width of one line. So in this model how close two lines can be depends on when they are written, not only on the light, and the width of a line (the feature size) is not the resolution (modules 11 and 14). Real resists also show a rise of the effect within milliseconds and a reach of micrometres (diffusion); the model leaves both out.",
  });

  // 5 ---------------------------------------------------------------------------------------
  lessons.push({
    id: "support", title: "It must stand on something",
    goal: "The bar is written 2 µm above the glass, into liquid resist, and washes away. Keep the bar where it is and make it stay.",
    physics: "During writing the hardened parts sit in liquid resist. In the developer the liquid is washed out, and with it everything that is not connected to the substrate through hardened material (module 12). So every part needs a path of polymer to the glass. That holds whichever way up you look at it: in the picture the part stands on the glass, on the dip-in machine it hangs from it. A post is a line that leads straight away from the glass: its two points differ only in z. Real jobs begin a little inside the glass (DeScribe writes FindInterfaceAt 0.5 where these lessons write 0) so that the first layer is anchored. Write what carries before what is carried: a part with nothing between it and the glass is loose in the liquid until something holds it. The simulator does not show that drift.",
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
      "% first what carries: two posts,",
      "% from the glass (z = 0) to z = 2",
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
      // The pieces of every trajectory, one by one: a bar with its posts may be one trajectory (post, bar, post
      // and one Write). A bar is a run of level pieces at one height, 1.5 µm or more above the glass, that
      // reaches 4 µm or more from end to end; every other piece may be what carries it.
      var f = s.field, kept = s.dev && s.fine ? s.dev.kept : null, bars = [], others = 0, run = null;
      function close() { if (run && Math.hypot(run.b[0] - run.a[0], run.b[1] - run.a[1]) >= 4 - 1e-9) bars.push(run); else if (run) others += run.n; run = null; }
      (s.job ? s.job.segments : []).forEach(function (g) {
        if (s.result.events[g.event] && s.result.events[g.event].text) return;
        var level = Math.abs(g.a[2] - g.b[2]) < 1e-6 && g.a[2] >= 1.5 - 1e-9;
        if (run && (!level || g.event !== run.event || Math.abs(g.a[2] - run.z) > 1e-6)) close();
        if (!level) { others++; return; }
        if (!run) run = { event: g.event, z: g.a[2], a: g.a, b: g.b, n: 0, pieces: [] };
        run.b = g.b; run.n++; run.pieces.push(g);
      });
      close();
      // is there attached polymer at this point? (the samples around it count: the middle of a thin line can fall between two)
      // was: what is attached; without it, what stays of the whole job
      function held(x, y, z, was) {
        var arr = was || kept;
        var i = Math.round((x - f.box[0][0]) / f.cell[0]), j = Math.round((y - f.box[0][1]) / f.cell[1]), k = Math.round((z - f.box[0][2]) / f.cell[2]);
        for (var c = -1; c <= 1; c++) for (var b = -1; b <= 1; b++) for (var a = -1; a <= 1; a++) {
          var ii = i + a, jj = j + b, kk = k + c;
          if (ii >= 0 && jj >= 0 && kk >= 0 && ii < f.dims[0] && jj < f.dims[1] && kk < f.dims[2] && arr[ii + f.dims[0] * (jj + f.dims[1] * kk)] > 0) return true;
        }
        return false;
      }
      // a bar stays when the print report lets all of its pieces stay (without a report: when nine tenths of it are held)
      var stays = kept ? bars.filter(function (bar) {
        var n = 0, on = 0, told = fatesOf(s, bar.pieces, true);
        if (told) return told.stay > 0 && !told.gone && !told.open;
        bar.pieces.forEach(function (g) { for (var q = 0; q <= 20; q++) { n++; if (held(g.a[0] + q / 20 * (g.b[0] - g.a[0]), g.a[1] + q / 20 * (g.b[1] - g.a[1]), g.a[2])) on++; } });
        return on > 0.9 * n;
      }).length : 0;
      var dry = bars.length > 0 && bars.every(function (bar) { return bar.pieces.every(function (g) { return !(g.width > 0); }); });      // no piece of a bar hardens by itself
      var loose = washedParts(s);
      // The order of writing. The model has no drift: a bar written into the liquid waits there until its posts come,
      // and stays. On the machine it would be gone by then. So a job whose bar stays in the end is developed once more
      // as it stood when the bar had just been written, without anything that came later: does the bar stay then?
      // One post that stands already is enough to hold it. early: how many bars are held at that moment, or null
      // when there is nothing to judge yet.
      var early = null;
      if (kept && bars.length && stays === bars.length) {
        early = 0;
        bars.forEach(function (bar) {
          var until = -Infinity;
          bar.pieces.forEach(function (g) { until = Math.max(until, g.t0); });
          var then = { model: s.job.model, segments: s.job.segments.filter(function (g) { return g.t0 <= until + 1e-9; }), dots: (s.job.dots || []).filter(function (d) { return d.t0 <= until + 1e-9; }) };
          // the same box and the same samples as the field of the whole job, so held() can read it
          var f2 = Sim.field(then, { box: f.box, cells: [f.dims[0], f.dims[1], f.dims[2]] });
          f2.addUntil(Infinity, Infinity);
          var k2 = Sim.develop(f2).kept, n = 0, on = 0;
          bar.pieces.forEach(function (g) { for (var q = 0; q <= 20; q++) { n++; if (held(g.a[0] + q / 20 * (g.b[0] - g.a[0]), g.a[1] + q / 20 * (g.b[1] - g.a[1]), g.a[2], k2)) on++; } });
          if (on > 0.9 * n) early++;
        });
      }
      return [
        { ok: bars.length >= 1, text: "A level bar at least 4 µm long, 1.5 µm or more above the glass" },
        { ok: bars.length >= 1 && others > 0, pending: !bars.length, text: "Something else is written to carry it" },
        { ok: bars.length >= 1 && stays === bars.length, pending: !bars.length, text: "The bar stays" + (bars.length && stays < bars.length ? (kept ? dry ? " (now it does not harden: raise LaserPower)" : " (now it washes away)" : " (the simulation is too coarse here to tell: make the job smaller)") : "") },
        { ok: !!s.dev && loose === 0 && keeps(s), pending: !s.dev, says: "stays", text: "Nothing washes away" + (!loose ? "" : /^a part/.test(washedWords(s)) ? " (now a part does)" : " (now " + loose + " loose part" + (loose > 1 ? "s" : "") + ")") },
        { ok: s.strokes.length > 0 && nothingBurnt(s), pending: !s.strokes.length, text: "No line is over-exposed" },
        // the order can only be judged for a bar that stays in the end
        { ok: early != null && early === bars.length, pending: early == null, text: "What carries is written before what is carried" +
          (early != null && early < bars.length ? " (now the bar is written before anything holds it: on the machine it would drift away in the liquid. The simulator does not show that)" : "") },
      ];
    },
    next: "Make the bar 12 µm long on the same two posts. In the model it stays; a real bar of that length sags or sticks to the glass when the developer dries. The model has no mechanics.",
  });

  // 6 ---------------------------------------------------------------------------------------
  lessons.push({
    id: "loop", title: "Variables and a for loop",
    // (the goal names what the list checks. At the period it asks for, the gaps cannot fail; so it says that, and
    // sends the learner on to the periods where they do: the number is the one of hint 3, from the model)
    goal: "Three lines were typed by hand. Write a grating of at least ten lines with a for loop, with the period in a variable, and bring the period down to 0.5 µm or less. The list also asks that gaps stay between the lines. At 0.5 µm they do, with room to spare. Then go on to smaller periods and watch that line of the list: at this power the lines grow together below about 0.23 µm.",
    physics: "Nobody types a thousand lines. GWL has variables (var, set), arithmetic and loops, and real jobs are written with them or generated by a program. A point line takes numbers or variables (a minus in front is fine); anything longer is worked out with set first. Every line of a grating also puts light on its neighbours, and they are written milliseconds apart, while the resist still remembers their net doses (lesson 4): close lines add up. The net dose of a line ends a short way beside it, so only next neighbours add, and a period that works for two lines works for ten.",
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
      "% the first line: half the grating",
      "% to one side of the middle",
      "var $y0 = -($lines - 1) * $period / 2",
      "var $y = 0",
      "",
      "for $i = 0 to $lines - 1",
      "  set $y = $y0 + $i * $period",
      "  -3 $y 0.2",
      "  3 $y 0.2",
      "  Write",
      "end",
      "",
    ].join("\n"),
    hints: [
      "Declare the variables first:  var $period = 1 ,  var $y = 0  and  var $i = 0  (the counter). Then  for $i = 0 to 9  ...  end  repeats what stands between.",
      "Inside the loop work out the position with  set $y = $i * $period , then write the two point lines with $y in place of the number, then Write.",
      "At a period of 0.5 µm these lines stay well apart: the list shows a net dose of 0 between them. They grow together only when you go on to much smaller periods, at this power below about 0.23 µm. Then lower LaserPower a little: thinner lines leave more room. A thinner line is also less tall: if it washes away, write it closer to the glass (a smaller z).",
    ],
    check: function (s) {
      var st = s.strokes.filter(function (k) { return straight(k) && k.level; });
      var d0 = st.length ? dir(st[0]) : [1, 0];
      st.forEach(function (k) { k.across = k.points[0][0] * d0[1] - k.points[0][1] * d0[0]; });
      st.sort(function (a, b) { return a.across - b.across; });
      var pos = st.map(function (k) { return k.across; });
      var gaps = []; for (var i = 1; i < pos.length; i++) gaps.push(pos[i] - pos[i - 1]);
      var period = gaps.length ? gaps.reduce(function (a, b) { return a + b; }, 0) / gaps.length : NaN;
      // one period: the lines are parallel and equally far apart (two lines are enough to have one); ten make the grating
      var grid = gaps.length >= 1 && period > 1e-6 && gaps.every(function (g) { return Math.abs(g - period) < 1e-3; }) && st.every(function (k) { return spacing(st[0], k) != null; });
      var even = grid && gaps.length >= 9;
      // the net dose halfway between two lines in the middle of the grating, from all lines in the
      // order they pass it
      var mid = NaN;
      if (grid) {
        var c = (pos[Math.floor(pos.length / 2)] + pos[Math.floor(pos.length / 2) - 1]) / 2; mid = 0;
        var all = st.map(function (k, j) { return { ratio: k.ratio, speed: k.speed, z: k.z, at: pos[j] - c, t: midTime(k) }; });
        for (var z = Math.max(0, st[0].z - 1.5); z <= st[0].z + 1.5; z += 0.01) {
          var v = netOfLines(s, all, z);
          if (v > mid) mid = v;
        }
      }
      // Write after the loop instead of in it: all its points land in one trajectory, a zigzag
      var zig = null;
      s.strokes.forEach(function (k) { if (k.points.length >= 4 && (!zig || k.points.length > zig.points.length)) zig = k; });
      var soft = st.filter(function (k) { return !k.hardens; }).length, loose = st.filter(function (k) { return k.hardens && staying(s, k) === false; }).length, part = washedWords(s), burnt = !nothingBurnt(s);
      return [
        { ok: uses(s, "for") && uses(s, "var"), text: "The script uses var and a for loop" },
        { ok: even, text: "At least ten parallel lines with one period" + (st.length ? " (now " + st.length + " line" + (st.length > 1 ? "s" : "") + (grid ? ", period " + fmt(period, 3) + " µm" : st.length > 1 ? ", not parallel or not equally far apart" : "") + ")" : "") +
          (!even && zig ? " (one trajectory has " + zig.points.length + " points: Write stands outside the loop, so its points are joined into one zigzag. Put Write into the loop, after the two points of a line)" : "") },
        // each of the next three is judged for the lines that are there, few or many
        { ok: grid && period <= 0.5 + 1e-6, pending: !grid, text: "The period is 0.5 µm or less" + (grid && period > 0.5 + 1e-6 ? " (now " + fmt(period, 3) + " µm)" : "") },
        { ok: grid && mid < 1, pending: !grid, text: !grid ? "Gaps are left between the lines" : mid < 1 ? "Gaps are left between the lines: the net dose between two lines is " + fmt(mid, 2) + " × the threshold" : "Gaps are left between the lines (now the net dose between two lines is " + fmt(mid, 2) + " × the threshold: they grow together)" },
        { ok: st.length > 0 && !soft && !loose && !part && !burnt, pending: !st.length, says: "stays", text: "Every line hardens and stays on the glass, and none is over-exposed" +
          (soft ? " (now " + soft + " of " + st.length + " do not harden)" : !loose && part ? " (now " + part + " away)" : loose ? " (now " + loose + " wash" + (loose === 1 ? "es" : "") + " away: a thin line is also less tall, and no longer reaches the glass from its z)" : burnt ? " (now a line is over-exposed)" : "") },
      ];
    },
    next: "How small can the period get? Lower the power and the period together and watch the net dose between the lines. The lines grow together while there is still room between them, because the net doses of neighbours add up (lesson 4); near the threshold the lines become too thin to reach the glass. The model's numbers are not those of a real grating (modules 11 and 14).",
  });

  // 7 ---------------------------------------------------------------------------------------
  lessons.push({
    id: "woodpile", title: "Layers: a woodpile",
    goal: "This stack of crossed rods falls apart: its layers do not touch, and all but the first wash away. Bring them closer together until all eight stay, and then make it a real woodpile: shift every second pair of layers by half the distance of the rods.",
    physics: "A 3D structure is written layer by layer. A line is much taller than wide (about 0.17 × 0.49 µm at this dose), so layers connect when their distance is about the height of a line. Crossing rods add their net doses, and here they still hold at a distance of about 0.6 µm.\n\nThe woodpile is a photonic crystal: a lattice of rods that stops light of some colours. It repeats after four layers. The first two layers lie along x and along y. The next two lie the same way, but shifted by half the distance of the rods, so each rod lies over a gap. Without that shift it is only a stack of crossed rods.\n\nThe rods here are 1.0 µm apart, as in a crystal of 24 layers that was printed in Karlsruhe (Deubel, von Freymann and others, Nature Materials 3, 444, 2004). The group in Kaiserslautern printed woodpiles with rods 0.45 µm apart in twelve layers, with a solid wall around them so that the lattice is not pulled askew (J. Hering, doctoral thesis, 2020, p. 88 and 89). Yours has eight layers and no wall.",
    module: M("14-structures", "What people build with DLW"), view: { z: 0.33, axis: "y", at: 0.25 },
    starter: [
      "% Lesson 7: a woodpile",
      HEAD + "LaserPower 46",
      "ScanSpeed 10000",
      "var $pitch = 1      % between rods, µm",
      "var $layers = 8",
      "var $dz = 1.1       % between layers, µm",
      "var $z = 0",
      "var $c = 0",
      "",
      "for $l = 0 to $layers - 1",
      "  set $z = 0.15 + $l * $dz",
      "  for $i = 0 to 4",
      "    set $c = ($i - 2) * $pitch",
      "    if mod($l, 2) == 0",
      "      % even layers: rods along x",
      "      -3 $c $z",
      "      3 $c $z",
      "    else",
      "      % odd layers: rods along y",
      "      $c -3 $z",
      "      $c 3 $z",
      "    end",
      "    Write",
      "  end",
      "end",
      "",
    ].join("\n"),
    solution: null, // set below from the starter
    hints: [
      "In the Developed view only the first layer is left. A rod is about 0.49 µm tall at this power, and the layers are 1.1 µm apart. Make $dz smaller than the height of a rod, for example 0.35.",
      "Now count the layers from 0. Layers 0 and 1 stay as they are, layers 2 and 3 move by half a $pitch, layers 4 and 5 stay, layers 6 and 7 move. That is every layer for which  mod($l, 4) >= 2 .",
      "Right after the line that sets $c, ask for these layers:  if mod($l, 4) >= 2 , then  set $c = $c + $pitch / 2 , then  end .",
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
      // the places of the rods of a layer, across their own direction
      var offsets = function (L) { var d = dir(L[0]); return distinct(L.map(function (k) { return k.points[0][0] * d[1] - k.points[0][1] * d[0]; }), 1e-4); };
      // pores: between two neighbouring rods of a layer and two of the next, at the height between
      var open = 0, pores = 0;
      if (crossed && s.field && s.fine) {
        for (var i = 0; i + 1 < layers.length; i++) {
          var A = layers[i], B = layers[i + 1], da = dir(A[0]), db = dir(B[0]), pa = offsets(A), pb = offsets(B);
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
      // the half shift. Two layers with rods along the same direction: how far are the rods of the upper one from those
      // of the lower one, in parts of the rod distance (0: exactly above, 0.5: above the gaps)? The next line of the list
      // then looks into the gaps, in the dose field.
      var shift = null, wrong = null;
      if (crossed && layers.length >= 4) {
        shift = true;
        for (var j = 0; j + 2 < layers.length && shift; j++) for (var up = 2; up <= 4 && shift; up += 2) if (j + up < layers.length) {
          var P = layers[j], Q = layers[j + up], p = offsets(P), q = offsets(Q), step = (p[p.length - 1] - p[0]) / (p.length - 1), dp = dir(P[0]), dq = dir(Q[0]);
          var turn = dp[0] * dq[0] + dp[1] * dq[1] < 0 ? -1 : 1, part = Math.abs(dp[0] * dq[1] - dp[1] * dq[0]) > 1e-3 ? NaN : (turn * q[0] - p[0]) / step, off = Math.abs(part - Math.round(part));
          if (!(up === 2 ? off > 0.4 : off < 0.1)) { shift = false; wrong = { low: j + 1, high: j + up + 1, off: off * step, up: up, half: step / 2 }; }
        }
      }
      var stay = st.length > 0 && st.every(function (k) { return staying(s, k) === true; }) && washedParts(s) === 0;
      // (a rod inside the glass is named as that: it neither washes away nor is it too weak)
      var deep = st.filter(function (k) { return k.glass; }).length, loose = st.filter(function (k) { return !k.glass && staying(s, k) !== true; }).length;
      return [
        { ok: crossed && layers.length >= 8, text: "Eight or more layers of parallel rods, each layer across the one before" + (zs.length ? " (now " + zs.length + " layer" + (zs.length > 1 ? "s" : "") + (crossed ? "" : ", not each across the one before") + ")" : "") },
        { ok: stay, pending: !st.length, says: "stays", text: stay ? "All layers stay on the glass" : "All layers stay on the glass" + (!st.length ? "" : deep ? " (now " + deep + " of " + st.length + " rods lie in the glass, where nothing hardens" + (loose ? ", and " + loose + " wash away or do not harden)" : ")") : " (now " + loose + " of " + st.length + " rods wash away or do not harden)") },
        { ok: shift === true, pending: shift == null, text: "A woodpile: every second pair of layers is shifted by half the distance of the rods" + (!wrong ? "" :
          wrong.up === 4 ? " (now layer " + wrong.high + " does not lie exactly above layer " + wrong.low + ": the pattern repeats after four layers)" :
          !(wrong.off > 0.02 * wrong.half) ? " (now layer " + wrong.high + " lies exactly above layer " + wrong.low + ")" :
          wrong.off > 0 ? " (now layer " + wrong.high + " is shifted against layer " + wrong.low + " by " + fmt(wrong.off, 2) + " µm; half the distance is " + fmt(wrong.half, 2) + " µm)" : " (now layers " + wrong.low + " and " + wrong.high + " are not parallel)") },
        // the holes can only be counted in a lattice of crossed layers
        { ok: pores > 0 && open >= 0.9 * pores, pending: !pores, text: pores ? "The lattice is open: " + open + " of " + pores + " holes between the rods are free of polymer" : "The lattice is open: the holes between the rods are free of polymer" },
        { ok: st.length > 0 && nothingBurnt(s), pending: !st.length, text: "Nothing is over-exposed" },
      ];
    },
    next: "Set $pitch to 0.45, the rod distance of the Kaiserslautern crystals, and $dz to 0.16, so that the proportions stay the same. Now the rods of this model are too tall: they fill the windows in the sides, and the list says so. A smaller lattice needs smaller voxels. That is why the real crystals are so hard to print.",
  });
  lessons[6].solution = lessons[6].starter.replace("var $dz = 1.1  ", "var $dz = 0.354").replace("* $pitch\n", "* $pitch\n    % every second pair of layers:\n    % half a rod distance aside\n    if mod($l, 4) >= 2\n      set $c = $c + $pitch / 2\n    end\n");

  // 8 ---------------------------------------------------------------------------------------
  lessons.push({
    id: "curves", title: "Curves with sin and cos",
    goal: "The loops draw flat rings with eight corners. Make the rings round, with at least 24 points per turn, and let a sine set the height of each ring, so that a wave runs outwards: 4 µm from top to top, 1.2 µm from valley to top.",
    physics: "The machine only knows straight pieces between points. A curve is many short pieces. With sin and cos a loop works out the points; the angles are in radians, and GWL has no built-in pi, so the script sets it.\n\nThe same sine can set a height. When the height of a ring goes up and down with its radius, the rings make a wave like the one around a stone that fell into water.\n\nThe group in Kaiserslautern prints this surface to test microscopes: its waves are known, so a microscope that shows other ones is wrong. The real one measures 10 µm from top to top and 3 µm from valley to top (J. Hering, doctoral thesis, 2020, p. 97; Eifler, Hering, von Freymann and Seewig, Optics Express 26, 16609, 2018). They printed it, measured it and corrected it several times until the shape was right. Yours is a small one, 1 : 2.5.",
    module: M("07-scanning", "Galvo or piezo: moving the focus"), view: { z: 1.4, axis: "y", at: 0 }, look: { azimuth: 30, elevation: 38 },
    starter: [
      "% Lesson 8: rings from loops",
      HEAD + "LaserPower 50",
      "ScanSpeed 10000",
      "var $pi = 3.14159265",
      "var $n = 8          % points per turn",
      "var $wave = 4       % top to top, µm",
      "var $mid = 1.4      % middle height, µm",
      "var $top = 0",
      "var $a = 0",
      "var $x = 0",
      "var $y = 0",
      "var $z = 0",
      "",
      "% ring after ring, 0.2 µm apart",
      "for $r = 0.1 to 5 step 0.2",
      "  % the height of this ring",
      "  set $top = $mid",
      "  % five turns, from the glass to $top",
      "  for $l = 0 to 4",
      "    set $z = 0.1 + ($top - 0.1) * $l / 4",
      "    for $i = 0 to $n",
      "      set $a = 2 * $pi * $i / $n",
      "      set $x = $r * cos($a)",
      "      set $y = $r * sin($a)",
      "      $x $y $z",
      "    end",
      "    Write",
      "  end",
      "end",
      "",
    ].join("\n"),
    solution: null, // set below from the starter
    hints: [
      "For a rounder ring raise $n, the number of points per turn: 8 points give a ring with eight corners. 48 is a good number here.",
      "The height of a ring is the line  set $top = $mid . It has to change with the radius $r. A sine goes through one whole wave while its angle grows by 2 * $pi, and here that has to happen while $r grows by $wave. So the angle is  2 * $pi * $r / $wave .",
      "A sine runs from -1 to 1. That is 2 from valley to top. For 1.2 µm multiply it by 0.6.",
      "The whole line:  set $top = $mid - 0.6 * sin(2 * $pi * $r / $wave) . If your editor line gets too long, work out the angle in a line of its own, with a variable of its own.",
    ],
    check: function (s) {
      var f = s.fine ? s.field : null, W = 4, H = 1.2, out = { round: NaN, flat: true }, i, k;
      if (f && s.strokes.length) {
        var b = f.box, far = Math.hypot(b[1][0] - b[0][0], b[1][1] - b[0][1]) / 2, low = 0.5, edge = [], N = 96;
        var top = function (x, y) { for (var z = b[1][2]; z > 0; z -= 0.02) if (f.sample(x, y, z) >= 1) return z; return 0; };
        // the edge: the last place with polymer on 96 rays from the middle, near the glass
        for (i = 0; i < N; i++) { var a = 2 * Math.PI * (i + 0.5) / N, r = far; while (r > 0 && !(f.sample(r * Math.cos(a), r * Math.sin(a), low) >= 1)) r -= 0.01; edge.push(Math.max(0, r)); }
        var R = Math.min.apply(null, edge); out.R = R; out.round = Math.max.apply(null, edge) - R;
        // one long spiral in place of rings: going round, the edge moves steadily outwards (or inwards) and jumps back once.
        // Steadily: from quarter to quarter, because the corners between its points make small waves on it
        var jump = 0, last = 0, turn = [0, 0, 0, 0];
        for (i = 0; i < N; i++) { var step = edge[(i + 1) % N] - edge[i]; if (Math.abs(step) > Math.abs(jump)) { jump = step; last = i; } }
        for (i = 0; i < N; i++) turn[Math.floor(4 * i / N)] += edge[(last + 1 + i) % N] * (jump > 0 ? -1 : 1);
        out.spiral = out.round > 0.05 && Math.abs(jump) > 0.7 * out.round && turn[1] > turn[0] && turn[2] > turn[1] && turn[3] > turn[2];
        if (R > 1) {
          // the height of the surface on 16 rays, every 0.1 µm of the radius
          var hs = [], uneven = 0, lo = Infinity, hi = -Infinity;
          for (var q = 0.3; q <= R - 0.25; q += 0.1) {
            var sum = 0, l0 = Infinity, h0 = -Infinity;
            for (i = 0; i < 16; i++) { var g = 2 * Math.PI * (i + 0.25) / 16, h = top(q * Math.cos(g), q * Math.sin(g)); sum += h; l0 = Math.min(l0, h); h0 = Math.max(h0, h); }
            hs.push([q, sum / 16]); uneven = Math.max(uneven, h0 - l0); lo = Math.min(lo, sum / 16); hi = Math.max(hi, sum / 16);
          }
          out.uneven = uneven; out.low = lo; out.high = hi; out.flat = hi - lo < 0.2;
          // the sine that fits best: h = c + p sin(2 pi r / w) + q cos(2 pi r / w), tried for every wave from 1 to 12 µm
          var best = null;
          for (var w = 1; w <= 12.001; w += 0.05) {
            var m = [[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]];
            hs.forEach(function (e) { var v = [1, Math.sin(2 * Math.PI * e[0] / w), Math.cos(2 * Math.PI * e[0] / w), e[1]]; for (var x = 0; x < 3; x++) for (var y = 0; y < 4; y++) m[x][y] += v[x] * v[y]; });
            for (i = 0; i < 3; i++) for (k = 0; k < 3; k++) if (k !== i) { var t = m[k][i] / m[i][i]; for (var c = i; c < 4; c++) m[k][c] -= t * m[i][c]; }
            var p = [m[0][3] / m[0][0], m[1][3] / m[1][1], m[2][3] / m[2][2]], err = 0;
            hs.forEach(function (e) { var d = p[0] + p[1] * Math.sin(2 * Math.PI * e[0] / w) + p[2] * Math.cos(2 * Math.PI * e[0] / w) - e[1]; err += d * d; });
            err = Math.sqrt(err / hs.length);
            if (!best || err < best.err) best = { err: err, wave: w, high: 2 * Math.hypot(p[1], p[2]) };
          }
          out.fit = best;
        }
      }
      var fit = out.fit, seen = !!fit, large = seen && out.R >= 4 - 0.05, sine = seen && !out.flat && fit.err <= 0.1 && out.uneven <= 0.3;
      var wave = sine && large && Math.abs(fit.wave - W) <= 0.3 && Math.abs(fit.high - H) <= 0.15;
      return [
        { ok: out.round <= 0.05 && out.R > 1, text: "The rings are round: the edge is equally far from the middle all round, to 0.05 µm" + (out.R > 0 ? " (now to " + fmt(out.round, 2) + " µm" + (out.spiral ? ": this is one long spiral, its edge moves outwards all the way round. Close every ring, or write one last ring around it" : out.round > 0.05 && out.round < 1.6 ? ": raise the number of points" : "") + ")" : "") },
        { ok: wave, pending: !seen, text: "The height is a sine of the radius: 4 µm from top to top, 1.2 µm from valley to top" + (!seen ? "" :
          out.flat ? " (now the surface is flat, " + fmt(out.high, 1) + " µm high)" :
          out.uneven > 0.5 && !sine ? " (now the height changes along one and the same ring, by up to " + fmt(out.uneven, 1) + " µm)" :
          !sine ? " (now the surface is no even sine: it runs from " + fmt(out.low, 1) + " to " + fmt(out.high, 1) + " µm)" :
          !large ? " (now the disc is too small to show a whole wave: it ends " + fmt(out.R, 1) + " µm from the middle)" :
          " (now " + fmt(fit.wave, 1) + " µm from top to top and " + fmt(fit.high, 1) + " µm from valley to top)") },
        { ok: s.strokes.length > 0 && keeps(s) && washedParts(s) === 0 && nothingBurnt(s), pending: !s.strokes.length, says: "stays", text: "It stands on the glass, and all of it stays" +
          (!s.strokes.length ? "" : washedParts(s) ? " (now " + washedWords(s) + " away)" : !nothingBurnt(s) ? " (now a line is over-exposed)" : "") },
      ];
    },
    next: "Set $wave to 2 and leave the heights. The slopes are twice as steep now, and in the upright cut the single rings show as steps. Rings that lie closer together make smaller steps, but the print takes longer. The group began with lines 0.2 µm apart and later took 0.125 µm for a smooth surface (p. 93 and 104 of the thesis).",
  });
  lessons[7].solution = lessons[7].starter.replace("var $n = 8 ", "var $n = 48").replace("% Lesson 8: rings from loops", "% Lesson 8: a wave from loops").replace("var $top = 0", "var $high = 1.2     % valley to top, µm\nvar $top = 0").replace("  set $top = $mid\n", "  set $a = 2 * $pi * $r / $wave\n  set $top = $mid - $high / 2 * sin($a)\n");

  // 9 ---------------------------------------------------------------------------------------
  lessons.push({
    id: "array", title: "Arrays and offsets: a dose test",
    // (its check reads the lines and the settings of the job, never the dose field: it is judged at any size)
    coarse: true,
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
      "  % the test pattern: three lines,",
      "  % written around (0, 0)",
      "  -2 -0.6 0.1",
      "  2 -0.6 0.1",
      "  Write",
      "  -2 0 0.1",
      "  2 0 0.1",
      "  Write",
      "  -2 0.6 0.1",
      "  2 0.6 0.1",
      "  Write",
      "  % the next field, 6 µm further",
      "  AddXOffset 6",
      "end",
      "",
    ].join("\n"),
    solution: [
      "% Lesson 9: a dose test,",
      "% power along x, speed along y",
      HEAD,
      "var $power = 0",
      "var $speed = 0",
      "",
      "% a label below the array (letters of",
      "% the simulator: check on your machine)",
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
      "  % 5000, 10000, 20000 µm/s",
      "  set $speed = 5000 * pow(2, $j)",
      "  ScanSpeed $speed",
      "  XOffset 0",
      "  for $i = 0 to 3",
      "    % 30 to 60 percent",
      "    set $power = 30 + $i * 10",
      "    LaserPower $power",
      "    % the test pattern: three lines,",
      "    % written around (0, 0)",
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
      // the label too: its strokes are not among study.strokes (they are no lines of the test), so the pieces of the
      // job that were written as text are asked themselves
      var labelBurnt = s.job.segments.some(function (g) { return g.state === "over" && s.result.events[g.event] && s.result.events[g.event].text; });
      var linesBurnt = !nothingBurnt(s);
      return [
        { ok: powers.length >= 4 && speeds.length >= 3, text: "At least four powers and three speeds (now " + powers.length + " and " + speeds.length + ")" },
        { ok: keys.length >= 12 && own, text: "Twelve or more fields, each combination of power and speed at its own place (now " + keys.length + (own || !keys.length ? "" : ", and two of them lie on the same place") + ")" },
        { ok: usedX && usedY, text: "The fields are placed with XOffset and YOffset" + (usedX === usedY ? "" : " (now only with " + (usedX ? "XOffset" : "YOffset") + ")") },
        { ok: texts >= 1, text: "A label written with WriteText" },
        // a dose test is read on the glass: what hardens has to be there after development. Weak fields may stay empty,
        // that is what the test is for. (says: the line follows the verdict of the print report, see agreed)
        { ok: st.some(function (k) { return k.hardens; }), pending: !st.length, says: "stays", text: "Every line that hardens stays on the glass" },
        { ok: st.length > 0 && inField && !linesBurnt && !labelBurnt, pending: !st.length, text: "Everything lies inside the writing field and nothing is over-exposed" +
          (!st.length ? "" : !inField ? " (now a part lies outside the field)" : linesBurnt ? " (now a line is over-exposed)" : labelBurnt ? " (now the label is over-exposed: lower TextLaserPower)" : "") },
      ];
    },
    next: "Read your array like a real one: which fields are empty, and in which are the lines widest? The table under Numbers of the job lists every line. Add a row at 40000 µm/s. Real dose tests often have a hundred fields and a label on each. In this simulator XOffset and YOffset do not move text, so for a label on each field set TextPositionX and TextPositionY anew before every WriteText, or all labels land on one spot (how a real machine places text: check on yours).",
  });

  // 10 --------------------------------------------------------------------------------------
  lessons.push({
    id: "stitching", title: "Larger than the field",
    // (a line of 300 µm is far beyond what the dose field follows; the check reads the lines themselves)
    coarse: true,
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
      "% Lesson 10: one long line,",
      "% stitched from three pieces",
      HEAD + "LaserPower 50",
      "ScanSpeed 10000",
      "",
      "var $i = 0",
      "% go to the first block",
      "MoveStageX -100",
      "for $i = 0 to 2",
      "  % a real substrate is tilted: find",
      "  % the surface again for every block",
      "  FindInterfaceAt 0",
      "  % 102 µm, written around the axis:",
      "  % 2 µm more than the step, so that",
      "  % neighbours overlap",
      "  -51 0 0.2",
      "  51 0 0.2",
      "  Write",
      "  % the next block",
      "  MoveStageX 100",
      "end",
      "",
    ].join("\n"),
    hints: [
      "Split the line into three pieces of about 100 µm. Each piece is written with x from about -50 to 50, wherever the stage is.",
      "MoveStageX 100 moves on by 100 µm. Start with MoveStageX -100 so that the three pieces together are centred where the long line was.",
      "Make each piece 2 µm longer than the step (from -51 to 51): then neighbours overlap. A loop saves typing.",
      "A note says that a piece is written without finding the interface again. A real job finds the glass anew after every move of the stage: put  FindInterfaceAt 0  before the points of each piece, as the stored solution does.",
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
        { ok: moves >= 1 && st.length >= 2, text: "The stage moves between the pieces" + (st.length < 2 ? " (now " + st.length + " piece" + (st.length === 1 ? "" : "s") + ")" : moves ? "" : " (now it never moves)") },
        // says: the pieces are counted as whole lines on the glass, which they are not when they are centred in it or wash
        // away (see agreed)
        { ok: joined && flat && total >= 300 - 1e-6, pending: !iv.length, says: "stays", text: "Together the pieces are one straight line of 300 µm or more on the sample" + (iv.length ? " (now " + fmt(total, 0) + " µm" + (joined ? "" : ", with a gap") + (flat ? "" : ", not on one straight line") + ")" : "") },
        // an overlap needs two pieces: with one there is nothing to judge yet
        { ok: joined && iv.length >= 2 && least >= 2 - 1e-6, pending: iv.length < 2, text: "Neighbouring pieces overlap by 2 µm or more" + (iv.length >= 2 && isFinite(least) ? (joined ? " (now " + fmt(least, 1) + " µm)" : " (now a gap of " + fmt(-least, 1) + " µm)") : "") },
      ];
    },
    next: null, // set below from the simulator's plan of the solution
  });

  // 11 --------------------------------------------------------------------------------------
  lessons.push({
    id: "sweep", title: "A power series you can trust",
    // (a row of more than six blocks is too long for the dose field to follow its lines, but the check does not need
    // it: it reads the lines, and which block is solid from the print report, which looks at each fill in a fine box)
    coarse: true,
    goal: "Six test blocks, each with a frame around it. The power rises from 25 to 50 percent, and the frame gets 1.25 times the power of its block. The log says which block had which power. But two faults are hidden in the script: the labels are wrong, and so are the frames. Find and repair both.",
    physics: "A new resist, objective or shape needs its own test: the same block again and again, with one number that changes. Below the window the block does not hold, above it the resist burns. The test is only worth something if the label of every block is true. So set the value first, then use it, then report it. And what depends on the value has to be worked out inside the loop, or it keeps its first value for ever. A weak inside with a strong frame is a real recipe: the bachelor thesis of A. Bayazeed (TU Kaiserslautern, 2020, p. 25 to 28 and 41) wrote its hollow blocks so, with less power around the fine channels and more in the ring outside, and it tested the power in steps of half a percent. The percent of one machine are not those of another, and not those of this simulator.",
    module: M("04-threshold", "The polymerization threshold"), view: { z: 0.35, axis: "y", at: 0.1 },
    starter: [
      "% Lesson 11: a power series,",
      "% with two faults",
      HEAD + "ScanSpeed 10000",
      "",
      "% powers in percent: the first block,",
      "% and the step from block to block",
      "var $first = 25",
      "var $step = 5",
      "% a block, and the frame around it",
      "var $p = $first",
      "var $frame = 1.25 * $p",
      "var $x0 = 0",
      "var $x1 = 0",
      "var $y = 0",
      "var $z = 0",
      "var $i = 0",
      "",
      "for $i = 1 to 6",
      "  MessageOut \"block %d: %.1f\" # ($i, $p)",
      "  set $p = $first + $step * ($i - 1)",
      "  set $x0 = 4 * $i - 15",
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
      "Read the log and the table of lines side by side. The log says 25 for the first two blocks. And look at the power of the frames in the table: it is the same for every block, 1.25 × 25 = 31.25 % (31.3 % where the table rounds to one decimal).",
      "A script does one line after the other. When MessageOut stands in front of  set $p = ... , it still prints the power of the block before.",
      "$frame is worked out once, at the top. A variable is a number, not a formula: it does not follow when $p changes.",
      "At the start of the loop, in this order: the line  set $p = ...  that is there, then a new line  set $frame = 1.25 * $p , then MessageOut.",
    ],
    check: function (s) {
      var q = more.tools.series(s), b = q.blocks, n = b.length, i;
      // any rise counts: a series in steps of half a percent is a series too
      var rising = n >= 6 && b.every(function (c, k) { return !k || c.power > b[k - 1].power + 0.01; });
      var wrong = -1, frame = -1;
      for (i = 0; i < n && wrong < 0; i++) if (!q.labels[i] || !q.labels[i].some(function (v) { return Math.abs(v - b[i].power) < 0.051; })) wrong = i;
      for (i = 0; i < n && frame < 0; i++) if (Math.abs(b[i].frame / b[i].power - 1.25) > 0.02 || b[i].round < 0.9) frame = i;
      // What tools.series measures in a level cut: a block is closed there when nearly all of it is polymer a third
      // of a micrometre above the glass, and it stands when anything of it is held: separate lines that never closed,
      // or only the frame around a filling that stayed liquid. An older tools.series gives only "stays" for the first.
      // What stands without being solid is named only from a field that resolves the lines: a coarse one
      // catches a thin frame in one block and misses it in the next.
      // Solid is what the print report calls solid: its item "The fills of this job" looks at every hatched fill in a
      // fine box in its middle, which spans a whole layer distance and so also sees liquid channels between the lines
      // of a layer; the level cut of tools.series, at one height, can miss them and call a fill solid one or two
      // percent too early. The list must not say "solid" where the report beside it says "84 % of the volume
      // hardens". A block that the report does not list (too few lines for a fill, or the thirteenth fill and on)
      // keeps the measure of the cut, but only where the field follows the lines; else it is not judged (blind).
      // And a block counts as solid only when it is there after development: the report gives the fate of every line
      // (fatesOf), and most lines of the filling have to stay. The lines of a closed filling are one body, they stay or
      // go together. A closed block that floats is named as what it is (gone), one whose fate is not known is blind.
      var fills = fillsOf(s), lines = function (c) { return (c.seg || []).filter(function (g) { return Math.abs(g.power - c.power) < 0.006; }); };
      // (which fill of the report is this block: the one that has the most of its lines (flags), else the one of its power and speed)
      var at = new Map(); s.job.segments.forEach(function (g, k) { at.set(g, k); });
      b.forEach(function (c) {
        var own = lines(c), v = own.length ? own[0].speed : NaN, n = fatesOf(s, own, true), most = 0;
        c._fill = null;
        fills.forEach(function (f) {
          var m = f.flags && f.flags.length === at.size ? own.filter(function (g) { return f.flags[at.get(g)]; }).length : Math.abs(f.power - c.power) < 0.006 && (!isFinite(v) || Math.abs(f.speed - v) < 0.5) ? 1 : 0;
          if (m > most) { most = m; c._fill = f; }
        });
        c._there = !n ? true : n.stay > n.gone + n.open ? true : n.gone >= n.stay && n.gone > n.open ? false : null;
      });
      var cutSolid = function (c) { return c.solid != null ? !!c.solid : !!c.stays; }, blurred = s.fine === false;
      // is the filling closed: true, false, or null when nobody looked at it
      var closes = function (c) { return c._fill ? (typeof c._fill.closes === "boolean" ? c._fill.closes : null) : blurred ? null : cutSolid(c); };
      // (written into the glass for the most part: then the way z counts is what is wrong, and nothing else is said)
      var deep = 2 * s.job.segments.filter(function (g) { return g.glass; }).length > s.job.segments.length;
      var blind = deep ? [] : b.filter(function (c) { return closes(c) === null || (closes(c) && c._there === null); }), gone = b.filter(function (c) { return closes(c) && c._there === false; });
      var isSolid = function (c) { return closes(c) === true && c._there === true; }, P = function (c) { return fmt(c.power, 2); };
      var solid = b.filter(isSolid), open = blurred ? [] : b.filter(function (c) { return !closes(c) && c.stands === true; }), burnt = !nothingBurnt(s);
      // blocks that look closed in the level cut and are not solid in the report: the list says why they do not count
      var nearly = blurred ? [] : b.filter(function (c) { return closes(c) === false && cutSolid(c); });
      var found = !blind.length && solid.length > 0 && solid.length < n && isSolid(b[n - 1]);
      return [
        { ok: rising, text: "At least six blocks, each with more power than the one before (now " + n + (n ? ": " + b.map(P).join(", ") + " %" : "") + ")" },
        { ok: n > 0 && wrong < 0, pending: !n, text: "The log or a written label gives every block its real power" + (n && wrong >= 0 ? " (now block " + (wrong + 1) + " has " + P(b[wrong]) + " %, but " + (q.labels[wrong] ? "its label says " + fmt(q.labels[wrong][q.labels[wrong].length - 1], 2) : "no label") + ")" : "") },
        { ok: n > 0 && frame < 0, pending: !n, text: "Every frame has 1.25 times the power of its own block" + (n && frame >= 0 ? " (now block " + (frame + 1) + " has " + P(b[frame]) + " %" + (b[frame].round < 0.9 ? " and no whole frame" : ", its frame " + fmt(b[frame].frame, 2) + " %") + ")" : "") },
        { ok: found, pending: !n, text: "The series finds the limit: weak blocks stay liquid or come out as separate lines, strong ones are solid" +
          (n ? " (now " + solid.length + " of " + n + " solid" + (solid.length ? ": " + solid.map(P).join(", ") + " %" : "") + (open.length ? "; at " + open.map(P).join(", ") + " % lines or the frame stand, but no solid block" : "") +
            (nearly.length ? "; at " + nearly.map(P).join(", ") + " % the level cut looks closed, but liquid channels stay between the lines of a layer: the print report lists every fill" : "") +
            (gone.length ? "; at " + gone.map(P).join(", ") + " % the filling is closed, but the block washes away: nothing holds it on the glass" : "") +
            (blind.length ? "; not judged at " + blind.map(P).join(", ") + " %: " + (blind.some(function (c) { return !c._fill; }) ? "the dose field is too coarse for a job of this size, and the print report does not list these blocks among its fills" :
              "the print report does not say whether the filling is closed there, or whether it stays") : found || gone.length ? "" : solid.length === n ? "; start with less power" : !solid.length ? (deep ? "; most of every block lies in the glass: z has to lead away from it" : "; go on to more power") : "; the strongest block is not solid") + ")" : "") },
        { ok: n > 0 && !burnt, pending: !n, text: "No line is over-exposed" + (burnt ? " (now at least one is: stay below the damage limit of the resist)" : "") },
      ];
    },
    next: "The limit lies between two of your blocks. Zoom in: set $first to 35 and $step to 1 and read from the list which block is the first solid one. The print report lists every fill under “The fills of this job”, with the share of its volume that hardens. A level cut at one height can look closed one or two percent earlier: liquid channels between the lines of a layer lie beside it. In a real test add a row with another speed, and print the whole series twice.",
  });
  lessons[10].solution = lessons[10].starter.replace("with two faults", "label and frame follow the power").replace("  MessageOut \"block %d: %.1f\" # ($i, $p)\n  set $p = $first + $step * ($i - 1)\n", "  set $p = $first + $step * ($i - 1)\n  set $frame = 1.25 * $p\n  MessageOut \"block %d: %.1f\" # ($i, $p)\n");

  // 12 --------------------------------------------------------------------------------------
  lessons.push({
    id: "zdrive", title: "Taller with the z-drive",
    goal: "In this job every point lies at z = 0, so all seven layers land on the same place. Leave the points at z = 0 and let the z-drive make the height: one step of 0.3 µm away from the glass after each layer, until the block is 1.9 to 2.4 µm high. At the end bring the drive back to where it started.",
    physics: "In galvo writing the piezo moves the focus along z, and it reaches only about 300 µm. Taller parts need the z-drive of the microscope: AddZDrivePosition moves the whole writing position by a distance, and it stays there until the next move. So a script can keep one flat layer at z = 0 and move it away from the glass again and again. Three things go wrong easily. The direction: these are dip-in jobs with InvertZAxis 1, so z counts away from the glass and a positive step leads away from it. On the machine the part hangs under the glass, and that way is down, towards the objective; the picture shows the sample glass-down, as you look at it after development, and there the same way is up. The order: FindInterfaceAt goes back to the glass and drops all steps, so it stands in the header, before the loop, never in it. The end: a drive that is not brought back lets the next part begin away from the glass, in the liquid.",
    module: M("09-immersion", "Oil immersion, dip-in and air objectives"), view: { z: 1, axis: "y", at: 0 }, machine: { objective: "63x-dill", resist: "ip-dip" }, look: { azimuth: 24, elevation: 20 },
    starter: [
      "% Lesson 12: seven layers on one place",
      "% InvertZAxis 1: z and the z-drive",
      "% count away from the glass",
      HEAD + "LaserPower 50",
      "ScanSpeed 10000",
      "",
      "var $slice = 0.3    % one step, µm",
      "var $layers = 7",
      "var $y = 0",
      "var $i = 0",
      "",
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
      "The upright cut shows a flat plate: all layers lie on each other. Nothing in the script moves away from the glass.",
      "The command is  AddZDrivePosition  with a distance in micrometres. It belongs into the loop over the layers, after the  end  of the lines.",
      "So write  AddZDrivePosition $slice  just before the last  end .",
      "After seven steps the drive stands 2.1 µm away from the glass. The last line of the job takes it back:  AddZDrivePosition -$layers * $slice .",
    ],
    check: function (s) {
      var d = more.tools.drive(s), q = s.dev && s.field ? more.tools.stopTip(s) : null, high = 0, f = s.field;
      if (f) for (var p = 0; p < f.data.length; p++) if (f.data[p] >= 1) high = Math.max(high, f.box[0][2] + Math.floor(p / (f.dims[0] * f.dims[1])) * f.cell[2]);
      var flat = isFinite(d.own.lo) && d.own.hi - d.own.lo < 1e-6, up = d.steps.length > 0 && d.steps[0] > 0;
      var tall = high >= 1.85 && high <= 2.45, back = Math.abs(d.end) < 1e-6;
      return [
        { ok: tall, text: "A block 1.9 to 2.4 µm high" + (high ? " (now " + fmt(high, 1) + " µm" + (d.reset > 1 && high < 1.5 ? ": FindInterfaceAt goes back to the glass every time" : !up && d.steps.length ? ": the steps lead into the glass" : "") + ")" : "") },
        { ok: flat && up, text: "All points lie at one height, and the z-drive makes the layers" + (!flat ? " (now the points have heights of their own)" : !d.steps.length ? " (now the z-drive never moves)" : !up ? " (now it moves towards the glass)" : "") },
        // where the drive stands at the end, whichever way it went in between
        { ok: back, text: "At the end the z-drive is back where it started" + (back ? "" : " (now it stands " + fmt(Math.abs(d.end), 1) + " µm " + (d.end > 0 ? "away from the glass: the next part would begin in the liquid" : "inside the glass") + ")") },
        // solid and held can only be said of a block that has its height: a plate in the glass is no block yet
        { ok: tall && !!q && !q.fault && washedParts(s) === 0 && keeps(s) && nothingBurnt(s), pending: !tall, says: "stays", text: "The block is solid and stays on the glass" + (!tall ? "" : q && q.fault ? " (now " + q.fault + ")" : washedParts(s) ? " (now a part washes away)" : nothingBurnt(s) ? "" : " (now a line is over-exposed)") },
      ];
    },
    next: "Leave out the last line and write a second block at another x: it floats, because the drive still stands away from the glass. A dip-in job can also be written with InvertZAxis 0; then x and z count the other way: positive z and positive steps lead into the glass, negative steps away from it, and +x points to the other side. Which way z counts on a real machine is derived here from its geometry: test the sign on your machine with a small, low print first.",
  });
  lessons[11].solution = lessons[11].starter.replace("seven layers on one place", "height from the z-drive").replace(/  end\nend\n$/, "  end\n  AddZDrivePosition $slice\nend\n% back, for the next part\nAddZDrivePosition -$layers * $slice\n");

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
  lessons.forEach(function (l, i) { l.number = i + 1; l.track = "basics"; l.machine = l.machine || { objective: BASICS.objective, resist: BASICS.resist }; l.starter = declare(l.starter); l.solution = declare(l.solution); });

  // Lesson 10's next step: how long lies between the two exposures of an overlap, with the interface
  // finder before every block and without it, from the simulator's plan of the stored solution (its
  // times for the stage and the interface finder are teaching values).
  (function () {
    var l = lessons[9], obj = Sim.objectives[l.machine.objective], where = NaN, piece = null;
    function gapOf(script) {
      var r = GWL.run(script, { machine: { referencePowerMw: 50, fieldDiameter: obj.field, configuration: obj.immersion === "dip-in" ? "dip-in" : "oil" } });
      var g = r.ok ? Sim.plan(r.events, l.machine).segments : [];
      if (g.length < 2) return NaN;
      // the first two pieces, in the middle of their overlap
      var a = g[0], b = g[1], x = (Math.max(a.a[0], a.b[0]) + Math.min(b.a[0], b.b[0])) / 2;
      var at = function (k) { return k.t0 + Math.abs(x - k.a[0]) / k.speed; };
      where = x; piece = b;
      return at(b) - at(a);
    }
    // how wide the line comes out where it is exposed twice, the second time gap seconds after the first: at the
    // height of the line, what is left of the first exposure's net dose and the second one on top (the closed form)
    function widthAfter(gap) {
      var q = STD.lineQ(piece.speed), y = 0;
      for (;;) { var n = STD.optics.lineNetAt(piece.ratio, q, y + 0.0005, 0); if (y >= 2 || STD.memoryAfter(n, gap) + n < 1) break; y += 0.0005; }
      return (2 * y).toFixed(2);
    }
    // the finder of the header stays; the one inside the loop (the indented one) is what the comparison leaves out
    var found = gapOf(l.solution), plain = gapOf(l.solution.replace(/^[ \t]+FindInterfaceAt[^\n]*\n/m, ""));
    l.next = "In the overlap the line is exposed twice. With FindInterfaceAt before every block, as in the solution, the stage move and the interface finder lie between the two exposures, " +
      fmt(found, 1) + " s in this model (teaching values): " + left(found) + " of the first exposure's net dose is left (memory time " + MEMORY + " ms), and the overlap comes out like the rest of the line. " +
      "Without the FindInterfaceAt inside the loop only the stage move lies between them, " + fmt(plain, 1) + " s: " + left(plain) + " is left, and the overlap comes out a little wider: about " +
      widthAfter(plain) + " µm against " + widthAfter(found) + " µm, by the model's formula for a line. The first overlap lies around x = " + fmt(where, 0) + ". On a line of 300 µm a difference this small is finer than the picture and the dose field of this page can show. " +
      "Real stitching also shows a step where the stage did not land exactly; the simulator's stage is perfect, a real one is not.";
  })();

  // The two other tracks. Their lessons join the list after the basics; their numbers start at 1 again.
  var more = waveguideLessons({ fmt: fmt, module: M, washedParts: washedParts, washedWords: washedWords, keeps: keeps, nothingBurnt: nothingBurnt });
  var waves = more.lessons.filter(function (l) { return l.track === "waveguides"; }), base = more.lessons.filter(function (l) { return l.track === "base"; });
  [waves, base].forEach(function (list) { list.forEach(function (l, i) { l.number = i + 1; }); });
  var tracks = [
    { id: "basics", title: "Basics", note: "GWL and the printing model, from the first line on.", lessons: lessons.slice() },
    { id: "waveguides", title: "Build waveguides", note: "From a straight core to the hollow blocks of the group: write everything except the core.", lessons: waves },
    { id: "base", title: "Build the infiltration base", note: "The parts of the printed base that leads two liquids to different channels, after A. Bayazeed, bachelor thesis, TU Kaiserslautern, 2020.", lessons: base },
  ];
  lessons = lessons.concat(waves, base);
  // Every lesson is studied on the common dose field of begin() (FIELD), the one the picture has too. A lesson can
  // be pinned here to the coarser field of before (300 000 samples, at most 160 a side): its machine then names
  // that field, and the page and the tests hand lesson.machine to begin(). The list is empty: the three lessons
  // that stood in it (wg-cross, wg-bend, wg-stoptip) were tuned again, and their solutions, texts and checks give
  // the same answer on both fields (tools/lab/test-lab.js tries every variant on both).
  var OLD_FIELD = [];
  lessons.forEach(function (l) { if (OLD_FIELD.indexOf(l.id) >= 0) l.machine = { objective: l.machine.objective, resist: l.machine.resist, maxCells: 300000, maxSide: 160 }; });

  /* ------------------------------------------------------- the checklist and the report --- */

  /* The print report of a study (PrintSim.inspect: the list that the page shows under "Print report"), made once
     per study and kept on it. Its first item is the verdict, with its facts. The page reads the same list from
     the same place, so the checklist of a lesson and the report beside it come from one call. */
  function report(study) {
    if (!study._report) { try { study._report = study.job ? Sim.inspect(study.job, study.dev) : []; } catch (e) { study._report = []; } }
    return study._report;
  }
  function verdict(study) { var v = report(study)[0]; return v && v.code === "verdict" && v.facts ? v : null; }
  // does the report say that nothing of a job is there after development, although it exposes something?
  function nothingThere(study) { var v = verdict(study); return !!v && v.facts.verdict === "nothing" && study.job.segments.length + study.job.dots.length > 0; }
  // the first sentence of a text of the report (a full stop inside a number does not end it), or the first one that
  // has the word asked for, when there is one
  function sentence(text, word) {
    var all = String(text || "").match(/[^]+?(?:[.!?](?=\s|$)|$)/g) || [""];
    return ((word && all.filter(function (t) { return word.test(t); })[0]) || all[0]).trim();
  }
  function count(n) { return String(Math.round(n)).replace(/\B(?=(\d{3})+$)/g, " "); }

  /* A line of a checklist never says more than the print report on the same page. A check item may carry
       says: "stays"    it says that what was written stays on the glass. It is ticked only when the report does
                        not say otherwise: its verdict is not "Nothing stays", it lets nothing wash away, and it
                        does not say that the lines are centred in the glass. Where the report cannot tell what
                        stays (a weak fill whose threads are thinner than the samples), the line is not judged;
       says: "hardens"  it says that the lines harden as the model's lines in free resist do (their dose, their
                        width). It is not ticked where the report says that the lines are centred in the glass:
                        there only the top of each line is written in resist; nor where the report says that nothing
                        hardens or stays: then there is no line on the glass to look at or to measure.
     What the report says instead is put behind the line, in the report's own words; so it is behind a line that
     the check leaves open without a reason of its own. */
  function agreed(q, st) {
    if ((q.says !== "stays" && q.says !== "hardens") || (!q.ok && (q.pending || /\((?:now|not judged)\b/.test(q.text)))) return q;
    var v = verdict(st), f = v ? v.facts : null, it = null;
    if (!f) return q;
    if (f.sunk !== true) it = report(st).filter(function (x) { return x.code === "sunk" && x.level === "warning"; })[0] || null;
    // "The print stands in part" may also mean that some lines do not harden at all, and then everything that hardened
    // stays: the fate of every line says so, and of the development of the whole job its volumes too. A line whose
    // fate the report does not know is no yes, and neither is a report without fates.
    var whole = f.resolved !== false, told = f.verdict === "stands" || f.verdict === "part" || f.verdict === "nothing", none = nothingThere(st), n = fatesOf(st);
    var washes = f.verdict === "nothing" || (f.verdict === "part" && ((n ? n.gone > 0 || n.open > 0 : !whole) || (whole && (f.washedVolume > 0 || f.washedParts > 0 || (typeof f.keptShare === "number" && f.keptShare < 1)))));
    if (q.says === "stays" && !told) return { ok: false, pending: false, text: q.text + " (not judged: the print report says “" + v.title + "”: " + sentence(v.text) + ")" };
    if (!(f.sunk === true || it || none || (q.says === "stays" && washes))) return q;
    var from = f.sunk === true || none || (!it && washes) ? v : it;
    return { ok: false, pending: false, text: q.text + " (now the print report says “" + from.title + "”: " + sentence(from.text, from === v && f.verdict === "part" && f.sunk !== true ? /\bwash/ : null) +
      (st.result && st.result.axisTurned && (f.sunk === true || it) ? " The z axis of this job counts into the glass: is the line InvertZAxis 1 of the header missing?" : "") + ")" };
  }

  /* What a lesson asks for, line by line, without a word on any job: the texts of its check for a job that writes
     nothing, without their remarks "(now ...)". They head the list of a job that is not judged. */
  var GOALS = {};
  function goals(lesson) {
    if (!GOALS[lesson.id]) {
      var list = [];
      try { list = (lesson.check(study("% an empty job\n", lesson.machine)) || []).map(function (q) { return String(q.text).replace(/\s*\((now|not judged)\b[^]*$/, ""); }); } catch (e) { list = []; }
      GOALS[lesson.id] = list;
    }
    return GOALS[lesson.id];
  }
  /* Why a job is too large for a lesson, as { why, tail }, or null when it is not. Three limits end a job early:
       study.cut      the page's budget for the dose field (begin with the option work): the job is so dense that only
                      its first exposures are studied. How many lines a lesson could judge depends on how close they
                      lie: cut.most says it for lines as close as these;
       "event-limit"  the simulator keeps only so many lines of a job (GWL.run; result.whole has the count of all);
       "step-limit"   the script takes too many steps, most often a loop that does not end: then no count of lines
                      says how large the job is. */
  function tooLarge(st) {
    var res = st.result, at = res.stoppedAt || null, w = res.whole || null, kept = res.stats ? res.stats.paths + res.stats.dots : 0;
    var where = at && (at.mainLine || at.line) ? " at line " + (at.mainLine || at.line) : "";
    if (at && at.code !== "event-limit") return { why: "this job is too long for a lesson (the simulator stopped this job" + where + " before its end, with " + (kept ? count(kept) + (kept === 1 ? " line" : " lines") : "nothing") +
      " written; a lesson judges a job that runs to its end)", tail: (kept ? "The picture and the report show what was written up to there. " : "") + "Look at the loops of the script: one of them takes too many steps." };
    if (!st.cut && !at) return null;
    var all = w ? w.paths + w.dots : st.cut ? st.cut.of : kept, lines = !w && st.cut ? " line segments" : !w || !w.dots ? " lines" : w.paths ? " lines and points" : " points";
    return { why: "this job is too large for a lesson (" + ((w ? w.complete === false : !st.cut) ? "more than " : "") + count(all) + lines + "; a lesson judges up to about " +
      count(twoDigits(st.cut ? st.cut.most : kept)) + (st.cut ? " that lie as close to each other as these)" : ")"),
      tail: "The picture and the report show the part of it that this page runs. Make the job smaller, and it is judged." };
  }
  // How far apart the samples of the dose field lie, sideways, as the print report on the same page gives it
  // (facts.sampleAcross: across the line that is hardest to follow; without it the field says it itself).
  function samples(st) {
    var v = verdict(st), f = st.field;
    return v && v.facts.sampleAcross > 0 ? v.facts.sampleAcross : f.across > 0 ? f.across : Math.max(f.cell[0], f.cell[1]);
  }
  // an estimate, with two digits: 1234 -> 1200
  function twoDigits(n) { var p = Math.pow(10, Math.max(0, Math.floor(Math.log(Math.max(1, n)) / Math.LN10 + 1e-9) - 1)); return Math.round(n / p) * p; }
  /* The list of a job that is not judged: every line of the lesson, none ticked. The first one says why, the
     others wait (pending: the page shows "not judged yet"). A lesson that has its own words for such a job
     (its check gives a first line with "(not judged: ...)" and ticks nothing) keeps them. */
  function notJudged(lesson, st, reason, why, tail) {
    var steps = null, own = null;
    if (reason === "coarse") {
      try { own = lesson.check(st) || []; } catch (e) { own = null; }
      if (own && own.length && /\(not judged: /.test(own[0].text) && own.every(function (q) { return !q.ok; })) steps = own.map(function (q, i) { return { ok: false, text: q.text, pending: i > 0 }; });
    }
    if (!steps) {
      steps = goals(lesson).map(function (text, i) { return i ? { ok: false, text: text, pending: true } : { ok: false, text: text + " (not judged: " + why + ")", pending: false }; });
      if (!steps.length) steps = [{ ok: false, text: "Not judged: " + why, pending: false }];
    }
    return { pass: false, judged: false, reason: reason, steps: steps, message: "Not judged: " + why + ". " + tail };
  }

  // The words of a list never show a number that could not be worked out: where a check has one after all, the remark
  // that holds it is left out and the line says that there is nothing to measure.
  function measured(text) {
    return /\b(?:Infinity|NaN|undefined|null)\b|\((?:now)?\s*\)/.test(text) ? String(text).replace(/\s*\((?:now|not judged)?\b[^]*$|\s*\(\s*\)/, "") + " (now there is nothing to measure)" : text;
  }

  /** Grade a study against a lesson: { pass, steps: [{ ok, text, pending }], message, judged, reason }.
      judged: false for a job that the lesson does not judge, with the reason "large" (the job is beyond what the
      page runs or studies: it is shown in part) or "coarse" (the dose field cannot follow its single lines); then
      no line is ticked, the first line of the list says why, and message says it too. A script with an error has
      no list (steps: []) and no judged. */
  function grade(lesson, st) {
    if (!st.result || !st.result.ok) {
      var p = (st.result ? st.result.problems : []).filter(function (q) { return q.level === "error"; })[0];
      return { pass: false, steps: [], message: "The script has an error" + (p && (p.mainLine || p.line) ? " in line " + (p.mainLine || p.line) : "") + ". Fix it first; the message next to the line says what is wrong." +
        (st.partial ? " The picture shows what was written before that line." : "") };
    }
    // a job that the page shows in part (it stopped at a limit of the simulator, or only its first exposures are
    // studied) did not run to its end: it is shown, but it is not judged, and it never passes
    var large = tooLarge(st);
    if (large) return notJudged(lesson, st, "large", large.why, large.tail);
    // Where the dose field cannot follow the single lines of the job, a check that reads the field would judge from
    // samples that are too coarse. Only a lesson whose check does without that field (lesson.coarse) is judged.
    if (st.field && st.fine === false && lesson.coarse !== true) {
      var apart = samples(st);
      return notJudged(lesson, st, "coarse", "for a job of this size the dose field is too coarse to follow its single lines: its samples lie " + (apart >= 1 ? fmt(apart, 2) + " µm" : nm(apart)) + " apart. A smaller job is judged",
        nothingThere(st) ? "The print report says “" + verdict(st).title + "”: " + sentence(verdict(st).text) : "The print report gives its estimate for the whole job.");
    }
    var steps;
    try { steps = lesson.check(st) || []; } catch (e) { return { pass: false, steps: [], message: "This script could not be checked. Run it once more, or load the lesson again." }; }
    // pending: the line could not be judged yet, because a line before it is open (the page shows "not judged yet")
    // (a line that the print report contradicts is not ticked, see agreed(); its words are written out once)
    var told = false;
    steps = steps.map(function (q) {
      var a = agreed(q, st);
      if (a !== q) { if (told) a = { ok: false, pending: false, text: q.text + " (not ticked, for the same reason: see the line above)" }; told = true; }
      return { ok: !!a.ok, text: measured(a.text), pending: !a.ok && !!a.pending };
    });
    // A job of which nothing is left on the glass never passes, whatever a lesson asks for: where no line of its list
    // says so already, one more line does.
    var gone = nothingThere(st), says = gone ? "the print report says “" + verdict(st).title + "”: " + sentence(verdict(st).text) : "";
    if (gone && steps.every(function (q) { return q.ok; })) steps.push({ ok: false, text: "Something of the print stays on the glass (now " + says + ")", pending: false });
    var pass = !gone && steps.length > 0 && steps.every(function (q) { return q.ok; }), left = steps.filter(function (q) { return !q.ok; }).length;
    // (nothing: the title of a report that says that nothing is left, for a page that words the message itself)
    return { pass: pass, judged: true, steps: steps, nothing: gone ? verdict(st).title : "",
      message: gone ? "Not yet: " + says + (/[.!?]$/.test(says) ? "" : ".") + " " + left + " of " + steps.length + " still open." : pass ? "Passed. " + (lesson.next || "") : left === steps.length ? "Not yet. The list shows what the lesson asks for." : (left === 1 ? "Nearly: " : "") + left + " of " + steps.length + " still open." };
  }

  /* -------------------------------------------------------------------------- examples --- */

  var examples = [
    { id: "dose-series", title: "A dose series", note: "The same line at five powers, from too little to too much.",
      script: ["% the same line at five powers", HEAD + "ScanSpeed 10000", "var $power = 0", "var $y = 0", "",
        "for $i = 0 to 4", "  set $power = 30 + $i * 16", "  set $y = ($i - 2) * 1.2", "  LaserPower $power", "  -2.5 $y 0.25", "  2.5 $y 0.25", "  Write", "end", ""].join("\n") },
    { id: "merge", title: "Two lines that merge", note: "Two lines 1 µm apart at one end and 0.1 µm at the other.",
      script: ["% two lines that approach each other", HEAD + "LaserPower 50", "ScanSpeed 10000", "", "-3 0.5 0.2", "3 0.05 0.2", "Write", "", "-3 -0.5 0.2", "3 -0.05 0.2", "Write", ""].join("\n") },
    { id: "block", title: "A block: slicing and hatching", note: "Lines 0.2 µm apart in layers 0.3 µm apart, the starting recipe for IP-Dip. Neighbouring lines are written milliseconds apart and each layer soon after the one below, while the resist still remembers their net doses, so they add up and this small block hardens solid (course module 9).",
      // its own FindInterfaceAt, with its own value, takes the place of the one in the header
      script: ["% a block of 3 x 3 x 1.5 µm, filled", "% with lines (hatching) in layers", "% (slicing); the starting recipe:", "% 40 % at 10000 µm/s",
        HEAD.replace(/FindInterfaceAt[^\n]*\n/, "") + "LaserPower 40", "ScanSpeed 10000",
        "var $hatch = 0.2    % between lines, µm", "var $slice = 0.3    % between layers, µm", "var $size = 3", "var $half = $size / 2", "var $lo = -$half",
        "var $y = 0", "var $z = 0", "", "% start 0.3 µm inside the glass,", "% so that the block sticks", "FindInterfaceAt 0.3", "",
        "for $l = 0 to 5", "  set $z = $l * $slice", "  for $i = 0 to $size / $hatch", "    set $y = $lo + $i * $hatch", "    $lo $y $z", "    $half $y $z", "    Write", "  end", "end", ""].join("\n") },
    { id: "dots", title: "Single exposures", note: "PulsedMode: the focus rests at each point. Longer exposure, taller voxel.",
      script: ["% single exposures at rest: a row of", "% voxels with rising exposure time", HEAD.replace("ContinuousMode", "PulsedMode") + "LaserPower 40", "var $t = 0", "var $x = 0", "",
        "for $i = 0 to 5", "  % 0.02 to 0.64 ms", "  set $t = 0.02 * pow(2, $i)", "  set $x = ($i - 2.5) * 1", "  ExposureTime $t", "  $x 0 0.1", "  Write", "end", ""].join("\n") },
  ];
  // the examples written here use the header of the basics, a dip-in job, and open on its machine
  examples.forEach(function (x) { x.objective = BASICS.objective; x.resist = BASICS.resist; });
  examples.forEach(function (x) { x.script = declare(x.script); });

  return { tracks: tracks, lessons: lessons, tools: more.tools, examples: examples, basePlan: more.plan, begin: begin, finish: finish, study: study, grade: grade, report: report, version: "1.0" };
});
