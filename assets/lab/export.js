/* GWL files for a real machine, made from a job of the print lab (window.GWLExport; also a node module; no DOM).
 *
 *   GWLExport.script({ script, files, name })        the text of the editor as .gwl; with included files as .zip
 *   GWLExport.print({ result, job, .. }, opts)       a print file: a header and then only plain points
 *   GWLExport.series({ result, job, .. }, opts)      a dose test: the same part n times at n powers, with bars to count
 *   GWLExport.ladder(opts)                           a power ladder: single lines on the glass at rising power
 *   GWLExport.check({ result, job, report, .. }, opts)   what stands against a print: [{ id, level, title, text, line, file }]
 *   GWLExport.defaults({ objective, resist, job })   the options that are taken when nobody says anything
 *   GWLExport.header(text)                           the settings out of the top of a job that somebody pastes (opts.header)
 *   GWLExport.prove(text, expected, machine)         the proof that every made file passes before it is given out
 *
 * What each file holds, why, which source says so and what is not known: assets/lab/EXPORT.md.
 * Nobody has printed one of these files yet. No text here may say otherwise.
 *
 * TWO FRAMES. "The sample": x, y in micrometres, z the height above the glass; the interpreter (gwl.js) gives every exposure
 * and every stage move like this, whatever InvertZAxis a job was written for. "The file": the numbers that are written. With
 * the InvertZAxis value that the objective needs (1 for dip-in, 0 for oil) they are the same, but for the height of the glass. With the
 * other value the machine turns x AND z together (half a turn about y, no mirror image), so the file holds x with the other
 * sign, z counted down from the glass, and MoveStageX and AddZDrivePosition with the other sign.
 * NO z OF A FILE LIES OUTSIDE 0 TO 300: that is the range of the piezo. Where the numbers would, FindInterfaceAt is raised (findValues).
 */
(function (root, factory) {
  "use strict";
  if (typeof module === "object" && module.exports) module.exports = factory(require("./gwl.js"), require("./sim.js"));
  else root.GWLExport = factory(root.GWL, root.PrintSim);
})(typeof self !== "undefined" ? self : this, function (GWL, Sim) {
  "use strict";

  var VERSION = "1.1";
  var FROM = "the Print lab of the course \"Direct laser writing\"";
  var NOT_TRIED = ["NOT TRIED ON A MACHINE. Open this file in DeScribe first, press F5 and look at the 3D preview.",
    "Ask the person in charge of the machine before the first print."];

  /* ------------------------------------------------------------------ limits, with their origin (EXPORT.md, section 6) --- */
  var PIEZO = 300;                      // µm: the range of the piezo in x, y and z (public manuals)
  var HAIR = 4e-4;                      // µm: what three decimals round away
  var TOLERANCE = 0.002;                // µm: how far a point of the made file may lie from that of the job
  var FAST = 100000, FAST63 = 20000;    // µm/s: the recommended maximum named in one paper (25x); most published 63x jobs use 3 to 20 mm/s (one group 25 to 50)
  var LONG_LINES = 250000, LONG_BYTES = 6e6;   // about the longest public text job that could be opened (270 165 lines, 5.8 MB)
  var MOST_LINES = 1500000;             // lines: more than that is not made here (the browser holds the whole file)
  var LONG_TIME = 7200;                 // s: our own number
  var INTO_GLASS = 5;                   // µm: how far the focus may go into the glass past the place where it was found, by z and z-drive together (dip-in: the lens goes along): our own rule
  var THIN = 0.5;                       // µm (63x; twice as much for 25x): a part whose highest line is not further above its lowest one would be lost when it is sunk by 0.5 µm
  var DEEP_START = 2;                   // µm: a first line deeper in the glass than this is asked about; public jobs start 0.3 to 1 µm inside: our own rule
  var STAGE_FAR = 5000, STAGE_RANGE = 100000;  // µm: a stage move worth a question (our own rule); the range of the stage (data/gwl.json, typical_values)
  var CLEAR = 300;                      // µm: how much higher than the focus a printed part may be, below the 360 and 380 µm working distance: our own rule
  var HIGH_FIND = 50;                   // µm: a FindInterfaceAt value above this is refused with the other z setting: our own rule
  var FAR_OUT = 2;                      // times the good field of the objective: beyond it no file is made: our own rule
  var SEEN_FIND = 20.3;                 // µm: the largest FindInterfaceAt value of a public job that we can quote (data/gwl.json)
  var NEAR_FIND = 10;                   // µm: from here on a FindInterfaceAt value that brings the sample nearer to a dip-in lens is asked about: our own rule
  var CLEAN = 20;                       // µm (63x; twice as much for 25x): how far from printed things the glass is looked for, and how far copies stand apart: our own rule
  // refractive index steps, substrates and starting values: EXPORT.md, section 6
  var PAIRS = { "ip-dip": { lens: "63x", glass: "fused silica or silicon" }, "ip-s": { lens: "25x", glass: "ITO glass (the ITO side to the resist) or silicon" } };

  /* ------------------------------------------------------------------ small things --- */
  function num(v) {                     // at most three decimals, a decimal point, no exponent, no minus zero
    var r = Math.round(v * 1000) / 1000;
    return (r === 0 ? 0 : r).toFixed(3).replace(/\.?0+$/, "");
  }
  function r3(v) { var r = Math.round(v * 1000) / 1000; return r === 0 ? 0 : r; }
  function up(v, step) { return r3(Math.ceil(v / step - 1e-9) * step); }
  function depth(v, it) { return num(Math.abs(v)) + " µm " + (v < 0 ? "inside " : "above ") + it; }      // of a height above the glass
  function plural(n, word) { return n + " " + word + (n === 1 ? "" : "s"); }
  function timeText(s) { return s < 90 ? Math.max(1, Math.round(s)) + " s" : s < 5400 ? Math.round(s / 60) + " min" : (Math.round(s / 360) / 10) + " h"; }
  // plain ASCII: a machine PC may not read other signs
  var PLAIN = { "\u00b5": "u", "\u03bc": "u", "\u00d7": "x", "\u2013": "-", "\u2014": "-", "\u2212": "-", "\u2010": "-", "\u2011": "-", "\u201c": "\"", "\u201d": "\"", "\u201e": "\"", "\u00ab": "\"", "\u00bb": "\"",
    "\u2018": "'", "\u2019": "'", "\u201a": "'", "\u2032": "'", "\u2033": "\"", "\u2026": "...", "\u00b0": " deg", "\u00b1": "+/-", "\u2264": "<=", "\u2265": ">=", "\u2248": "~", "\u2260": "!=", "\u2192": "->", "\u2190": "<-", "\u2022": "*",
    "\u00b7": "*", "\u00b2": "2", "\u00b3": "3", "\u00b9": "1", "\u00bd": "1/2", "\u00bc": "1/4", "\u00a0": " ", "\u202f": " ", "\u2009": " ", "\u200b": "", "\ufeff": "", "\u00df": "ss", "\u00e6": "ae", "\u00c6": "AE", "\u00f8": "o", "\u00d8": "O",
    "\u00e4": "ae", "\u00f6": "oe", "\u00fc": "ue", "\u00c4": "Ae", "\u00d6": "Oe", "\u00dc": "Ue", "\u03b1": "alpha", "\u03b2": "beta", "\u03b8": "theta", "\u03c0": "pi", "\u03c6": "phi", "\u0394": "Delta", "\u03bb": "lambda", "\u221a": "sqrt" };
  function ascii(text) {
    return String(text).replace(/[^\x00-\x7f]/g, function (c) {
      if (Object.prototype.hasOwnProperty.call(PLAIN, c)) return PLAIN[c];
      var d = c.normalize ? c.normalize("NFD").replace(/[^\x00-\x7f]/g, "") : "";
      return d || "?";
    }).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, "");
  }
  function crlf(text) { text = String(text).replace(/\r\n?/g, "\n"); if (text !== "" && text.charAt(text.length - 1) !== "\n") text += "\n"; return text.replace(/\n/g, "\r\n"); }
  // file names: letters, digits, _ and -
  function safeName(name, other) {
    var s = ascii(name == null ? "" : name).replace(/\.gwl$/i, "").replace(/[^A-Za-z0-9_-]+/g, "_").replace(/^[_-]+|[_-]+$/g, "").slice(0, 48);
    return s || other || "print_lab";
  }
  function wrap(text, width) {
    var words = String(text).split(" "), out = [], line = "", i;
    for (i = 0; i < words.length; i++) {
      if (line && (line + " " + words[i]).length > width) { out.push(line); line = "  " + words[i]; } else line = line ? line + " " + words[i] : words[i];
    }
    out.push(line);
    return out;
  }
  function refuse(name, why, type) {
    return { ok: false, name: name, type: type || "text/plain", text: "", why: why, stats: { lines: 0, points: 0, size: [0, 0, 0], seconds: 0, copies: 0, bytes: 0 }, remarks: [], marks: [],
      proof: { same: false, worst: null, exposures: 0 } };
  }

  /* ------------------------------------------------------------------ the machine of a job --- */
  function machineOf(o) {
    var r = o && Sim.resists[o.resist] ? o.resist : null, k = o && Sim.objectives[o.objective] ? o.objective : null, obj;
    if (!k) k = r && Sim.resists[r].objective === "25x" ? "25x" : "63x-dill";
    if (!r) r = /^25x/.test(k) ? "ip-s" : "ip-dip";
    obj = Sim.objectives[k];
    return { objective: k, resist: r, lens: obj, stuff: Sim.resists[r], oil: obj.immersion === "oil", native: obj.immersion === "oil" ? 0 : 1, field: obj.field / 2, wide: /^25x/.test(k), config: obj.immersion === "oil" ? "oil" : "dip-in" };
  }
  // the name of a made file: what it is of, dip-in or oil, the z setting where it is not the one the objective needs, and _own when it begins with a pasted header
  function fileName(M, o, base, tail) { return base + "_" + M.config + (o.invertZ !== M.native ? "_z" + o.invertZ : "") + (o.head ? "_own" : "") + tail + "_job.gwl"; }
  function runText(text, M, files) {
    return GWL.run(text, { files: files, machine: { referencePowerMw: 50, fieldDiameter: M.lens.field, configuration: M.config }, limits: { maxEvents: 3000000, maxPoints: 6000000, maxSteps: 60000000, maxWork: 6000000000 } });
  }
  /* ------------------------------------------------------------------ the exposures of a run, on the sample --- */
  var DARK = 5e-4;                      // %: a power that three decimals write as 0
  function bright(w) { if (typeof w === "number") return w > DARK; for (var i = 0; i < w.length; i++) if (w[i] > DARK) return true; return false; }
  function longer(p, d) {               // does a stroke go anywhere (further than d)?
    for (var i = 1; i < p.length; i++) if (Math.abs(p[i][0] - p[0][0]) > d || Math.abs(p[i][1] - p[0][1]) > d || Math.abs(p[i][2] - p[0][2]) > d) return true;
    return false;
  }
  function isBare(result) { return !(result && result.invertZAxis && result.invertZAxis.set); }        // a job that never says InvertZAxis
  /* Everything that a run exposes with the laser on, in its order, on the sample: { p: [[x, y, z], ..], w (power, % of the reference: one
     number, or one for each point), v (µm/s) or ms (a point of PulsedMode), s (where the stage stood), line, file, mainLine }.
     t: a stroke of WriteText. Lines at power 0 and lines that go nowhere are moves and are left out. The proof compares two such lists. */
  function exposures(events) {
    var out = [], stage = [0, 0], i, e;
    function place(p) { return [p[0] + e.stage[0], p[1] + e.stage[1], p[2]]; }
    for (i = 0; i < events.length; i++) {
      e = events[i];
      if (e.type === "stage") stage = e.to;
      else if (e.type === "path") {
        if (!bright(e.power) || !longer(e.points, 0.0015)) continue;
        out.push({ p: e.points.map(place), w: e.power, v: e.speed, t: !!e.text, s: [stage[0], stage[1]], line: e.line, file: e.file, mainLine: e.mainLine });
      } else if (e.type === "dot" && bright(e.power)) out.push({ p: [place(e.at)], w: e.power, ms: e.exposure, s: [stage[0], stage[1]], line: e.line, file: e.file, mainLine: e.mainLine });
    }
    return out;
  }
  function boxOf(list) {
    var lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity], i, j, k, p;
    for (i = 0; i < list.length; i++) for (j = 0; j < list[i].p.length; j++) { p = list[i].p[j]; for (k = 0; k < 3; k++) { if (p[k] < lo[k]) lo[k] = p[k]; if (p[k] > hi[k]) hi[k] = p[k]; } }
    return { lo: lo, hi: hi };
  }

  /* ------------------------------------------------------------------ from the events to steps --- */
  /* The steps of a job, each a small object with `o`:
       stage { to: [x, y] }      where the stage goes, counted from where the job starts, on the sample
       find  { at }              FindInterfaceAt; at: the value of the job (null: the job has none here)
       drive { to }              where the z-drive stands since the glass was found, positive away from the glass
       line  { p, w, v }         a stroke; p: x and y as the mirrors (or the piezo) see them, z the height above the glass WITHOUT the z-drive
       dot   { p, w, ms }        a point of PulsedMode
       set   { name, value }     PiezoSettlingTime, GalvoAcceleration, StageVelocity
       wait  { s }, pause        as in the job
     Returns { steps, turned, piezo, why } (why: the sentence that says why there is no print file). */
  var KEEP = { PiezoSettlingTime: 1, GalvoAcceleration: 1, StageVelocity: 1 };
  function stepsOf(result) {
    var ev = result.events, i, e, steps = [], stage = [0, 0], S = 0, seen = null, scan = null, notes = { dark: 0, nowhere: 0, messages: 0 }, inv = null, wrote = false, first, find, k, q;
    for (i = 0; i < ev.length; i++) if (ev[i].type === "path" || ev[i].type === "dot") {
      if (seen === null) { seen = !!ev[i].turned; scan = ev[i].scan; }
      if (!!ev[i].turned !== seen) return { why: "InvertZAxis changes while the job writes. Use one value for the whole job, or save your script." };
      if (ev[i].scan !== scan) return { why: "The job changes between GalvoScanMode and PiezoScanMode. Save your script, or make two jobs of it." };
    }
    if (seen === null) return { why: "The job writes nothing." };
    for (i = 0; i < ev.length; i++) {
      e = ev[i];
      if (e.type === "setting") {
        if (KEEP[e.name] && typeof e.value === "number") steps.push({ o: "set", name: e.name, value: e.value });
        else if (e.name === "InvertZAxis") { if (wrote && inv !== null && e.value !== inv) return { why: "InvertZAxis changes after the job has begun to write. Use one value for the whole job, or save your script." }; inv = e.value; }
      } else if (e.type === "stage") { stage = e.to; steps.push({ o: "stage", to: [stage[0], stage[1]] }); }
      else if (e.type === "interface") { S = 0; steps.push({ o: "find", at: e.at }); }
      else if (e.type === "zdrive") { S = e.position; steps.push({ o: "drive", to: S }); }
      else if (e.type === "wait") steps.push(e.pause ? { o: "pause" } : { o: "wait", s: e.seconds });
      else if (e.type === "message") notes.messages++;
      else if (e.type === "path" || e.type === "dot") {
        wrote = true;
        if (!bright(e.power)) { notes.dark++; continue; }
        if (e.type === "path" && !longer(e.points, 0.0015)) { notes.nowhere++; continue; }
        if (e.text) notes.text = true;
        if (e.of > 1) notes.copies = true;
        // a PiezoGoto in the middle of a job shifts what follows: that shift goes into the points
        first = [e.stage[0] - stage[0], e.stage[1] - stage[1]];
        q = (e.type === "dot" ? [e.at] : e.points).map(function (p) {
          return [p[0] + first[0], p[1] + first[1], p[2] - S];
        });
        steps.push(e.type === "dot" ? { o: "dot", p: q[0], w: e.power, ms: e.exposure, line: e.line, file: e.file, mainLine: e.mainLine } : { o: "line", p: q, w: evened(e.power), v: e.speed, line: e.line, file: e.file, mainLine: e.mainLine });
      }
    }
    /* what comes after the last exposure is left out: a stage or z-drive move with nothing behind it only moves the lens */
    for (k = steps.length - 1; k >= 0 && !isExposure(steps[k]); k--) { /* nothing */ }
    if (k < 0) return { why: "The job writes nothing: the laser power is 0 along all of it." };
    notes.after = steps.slice(k + 1).filter(function (s) { return s.o === "stage" || s.o === "drive"; }).length;
    steps.length = k + 1;
    /* the glass is always looked for before the first exposure: the height of every point is counted from it */
    for (first = 0; !isExposure(steps[first]); first++) { /* nothing */ }
    find = -1;
    for (k = 0; k < first; k++) if (steps[k].o === "find") { find = k; break; }
    if (find < 0) {
      notes.added = true;
      for (k = 0; k < first && steps[k].o !== "drive"; k++) { /* nothing */ }
      steps.splice(k, 0, { o: "find", at: null });
    } else {
      // (a z-drive step before the glass was found has no effect on the heights: the search ends it)
      steps = steps.filter(function (s, n) { var drop = n < find && s.o === "drive"; if (drop) notes.early = true; return !drop; });
    }
    return { steps: tidy(steps, notes), turned: seen, piezo: scan === "piezo", notes: notes };
  }
  function lineCount(steps) { var n = 0, i, s; for (i = 0; i < steps.length; i++) { s = steps[i]; n += s.o === "line" ? s.p.length + 1 : s.o === "dot" ? 2 : 1; } return n; }
  function isExposure(s) { return s.o === "line" || s.o === "dot"; }
  function evened(w) { if (typeof w === "number") return w; for (var i = 1; i < w.length; i++) if (Math.abs(w[i] - w[0]) > 5e-4) return w; return w[0]; }
  /* Two moves of the stage in a row are one. Before the glass is looked for again the z-drive goes back by what it was
     stepped, so that the finder starts where it found the glass before. */
  function tidy(steps, notes) {
    var out = [], S = 0, i, s, last;
    for (i = 0; i < steps.length; i++) {
      s = steps[i]; last = out[out.length - 1];
      if (s.o === "stage" && last && last.o === "stage") { out[out.length - 1] = s; continue; }
      if (s.o === "find") {
        if (last && last.o === "find") { out[out.length - 1] = s; continue; }
        if (S !== 0) { out.push({ o: "drive", to: 0 }); if (notes) notes.back = true; }
        S = 0;
      } else if (s.o === "drive") S = s.to;
      out.push(s);
    }
    return out;
  }

  /* The FindInterfaceAt values of the file. The number stands for the z of the glass; z of the file is then
       value + height          (the InvertZAxis value the objective needs)
       value - height          (the other one: the part counts down from the glass)
     z is a place of the piezo and has to stay between 0 and 300, so the glass gets the smallest value that keeps every z there: in steps
     of 0.5 with the other setting (at least the height of the part, without what the z-drive does), in steps of 0.1 for what lies
     inside the glass with the setting that fits. The values of the job are kept where its own z hold to that. */
  function findValues(steps, turned, sameAsJob) {
    var i, j, s, seg = null, segs = [], lo = Infinity, hi = -Infinity, keep = sameAsJob, v, z;
    for (i = 0; i < steps.length; i++) {
      s = steps[i];
      if (s.o === "find") { seg = { step: s, lo: Infinity, hi: -Infinity }; segs.push(seg); }
      else if (isExposure(s)) for (j = 0; j < (s.o === "dot" ? 1 : s.p.length); j++) { z = s.o === "dot" ? s.p[2] : s.p[j][2]; if (z < seg.lo) seg.lo = z; if (z > seg.hi) seg.hi = z; }
    }
    segs.forEach(function (g) {
      if (g.lo === Infinity) return;
      if (g.lo < lo) lo = g.lo; if (g.hi > hi) hi = g.hi;
      v = g.step.at === null ? 0 : g.step.at;
      if (v < 0 || (turned ? v - g.hi < -HAIR || v - g.lo > PIEZO + HAIR : v + g.lo < -HAIR || v + g.hi > PIEZO + HAIR)) keep = false;
    });
    v = turned ? Math.max(0, up(hi, 0.5)) : Math.max(0, up(-lo, 0.1));
    if (turned && v > PIEZO && hi <= PIEZO) v = PIEZO;
    return { values: segs.map(function (g) { return keep ? (g.step.at === null ? 0 : r3(g.step.at)) : v; }), kept: keep, lo: lo, hi: hi, value: v,
      out: !keep && (turned ? v - lo > PIEZO + HAIR || v > PIEZO : v + hi > PIEZO + HAIR) };
  }
  // the z that the job itself writes, from the lowest to the highest (without the z-drive)
  function ownZ(steps, jobTurned) {
    var lo = Infinity, hi = -Infinity, at = 0;
    steps.forEach(function (s) {
      var h;
      if (s.o === "find") at = s.at === null ? 0 : s.at;
      else if (isExposure(s)) { h = lowHigh(s); lo = Math.min(lo, jobTurned ? at - h[1] : at + h[0]); hi = Math.max(hi, jobTurned ? at - h[0] : at + h[1]); }
    });
    return [r3(lo), r3(hi)];
  }

  /* ------------------------------------------------------------------ what a job could do to the lens --- */
  /* In dip-in printing the front of the lens stands one working distance above the focus. A part that was printed and is
     higher than the focus by more than that is in its way. And a focus inside the glass brings the lens closer to the glass by
     as much, whether z or the z-drive takes it there. */
  function lensTrouble(steps, M) {
    var top = -Infinity, S = 0, z = 0, i, s, h, deep = null, hit = null;
    for (i = 0; i < steps.length; i++) {
      s = steps[i];
      if (s.o === "drive") { S = s.to; if (S < -INTO_GLASS && !deep) deep = { by: -S, drive: true, next: nextLine(steps, i) }; h = S + z; }
      else if (s.o === "find") { S = 0; z = 0; h = 0; }
      else if (isExposure(s)) { h = lowHigh(s); z = h[0]; if (S + h[1] > top) top = S + h[1]; h = S + h[0]; if (h < -INTO_GLASS && (!deep || !deep.drive && -h > deep.by)) deep = { by: -h, drive: false, next: deep ? deep.next : s }; }
      else continue;
      if (!M.oil && top - h > CLEAR && !hit) hit = { above: top - h, next: isExposure(s) ? s : nextLine(steps, i) };
    }
    return { deep: deep, hit: hit };
  }
  function lowHigh(s) { var lo = Infinity, hi = -Infinity; (s.o === "dot" ? [s.p] : s.p).forEach(function (p) { if (p[2] < lo) lo = p[2]; if (p[2] > hi) hi = p[2]; }); return [lo, hi]; }
  function nextLine(steps, i) { for (; i < steps.length; i++) if (isExposure(steps[i])) return steps[i]; return null; }

  /* ------------------------------------------------------------------ the writer --- */
  /* cfg: { turned (is InvertZAxis not the value the objective needs?), invertZ, piezo, finds (the FindInterfaceAt values, in order),
     head (the settings of a pasted header, see header(); null: our own) }.
     The steps `say` { text, message } put a remark, and the same words as a MessageOut, into the file. */
  function writeSteps(steps, cfg, M) {
    var out = [], sx = cfg.turned ? -1 : 1, sz = sx, power = null, speed = null, ms = null, pulsed = false, head = cfg.head || null, always = !!(head && head.four), four = always, at = [0, 0], S = 0, find = null, nFind = 0, set = {}, points = 0, i, s, j, w, dx, dy, first;
    function xyz(p) { return num(cfg.turned && cfg.piezo ? PIEZO - p[0] : sx * p[0]) + " " + num(p[1]) + " " + num(find + sz * p[2]); }
    // (a pasted header with PowerValuesOn: every point carries its power, and the switch is never touched)
    function noFour() { if (four && !always) { out.push("PowerValuesOff"); four = false; } }
    function setPower(v) { if (num(v) !== power) { power = num(v); out.push("LaserPower " + power); } }
    function setSpeed(v) { if (num(v) !== speed) { speed = num(v); out.push("ScanSpeed " + speed); } }
    first = nextLine(steps, 0);
    if (head) out = headerLines(head, cfg);
    else {
      set.PiezoSettlingTime = num(cfg.piezo ? 100 : 10); set.GalvoAcceleration = "1"; set.StageVelocity = "200";
      for (i = 0; steps[i] !== first; i++) if (steps[i].o === "set") set[steps[i].name] = num(steps[i].value);
      out.push("InvertZAxis " + cfg.invertZ, cfg.piezo ? "PiezoScanMode" : "GalvoScanMode", "ContinuousMode", "PiezoSettlingTime " + set.PiezoSettlingTime, "GalvoAcceleration " + set.GalvoAcceleration, "StageVelocity " + set.StageVelocity,
        "XOffset 0", "YOffset 0", "ZOffset 0", "PowerScaling 1.0", "PowerValuesOff", "LineNumber 1");
    }
    setPower(top(first.w));
    if (first.v) setSpeed(first.v);
    for (i = 0; i < steps.length; i++) {
      s = steps[i];
      if (s.o === "line") {
        if (pulsed) { noFour(); out.push("ContinuousMode"); pulsed = false; }
        setSpeed(s.v);
        if (typeof s.w === "number") {
          noFour(); setPower(s.w);
          for (j = 0; j < s.p.length; j++) out.push(xyz(s.p[j]) + (always ? " " + power : ""));
        } else {
          if (always) setPower(top(s.w)); else if (!four) { out.push("PowerValuesOn"); four = true; }
          for (j = 0; j < s.p.length; j++) out.push(xyz(s.p[j]) + " " + num(s.w[j]));
        }
        out.push("Write"); points += s.p.length;
      } else if (s.o === "dot") {
        noFour();
        if (!pulsed) { out.push("PulsedMode"); pulsed = true; }
        if (num(s.ms) !== ms) { ms = num(s.ms); out.push("ExposureTime " + ms); }
        setPower(s.w); out.push(xyz(s.p) + (always ? " " + power : ""), "Write"); points++;
      } else if (s.o === "stage") {
        noFour();
        dx = r3(s.to[0]); dy = r3(s.to[1]);               // (the rounding is that of the place, so that it does not add up over many moves)
        if (num(dx - at[0]) !== "0") out.push("MoveStageX " + num(sx * (dx - at[0])));
        if (num(dy - at[1]) !== "0") out.push("MoveStageY " + num(dy - at[1]));
        at = [dx, dy];
      } else if (s.o === "find") { noFour(); find = cfg.finds[nFind++]; S = 0; out.push("FindInterfaceAt " + num(find)); }
      else if (s.o === "drive") { noFour(); w = r3(s.to); if (num(w - S) !== "0") out.push("AddZDrivePosition " + num(sz * (w - S))); S = w; }
      else if (s.o === "wait") { noFour(); out.push("Wait " + num(s.s)); }
      else if (s.o === "pause") { noFour(); out.push("Pause"); }
      else if (s.o === "set") { if (!head && num(s.value) !== set[s.name]) { noFour(); set[s.name] = num(s.value); out.push(s.name + " " + set[s.name]); } }
      else if (s.o === "say") { noFour(); out.push("% ---- " + s.text); if (s.message) out.push("MessageOut \"" + s.message + "\""); }
    }
    noFour();
    return { lines: out, points: points };
  }

  /* ------------------------------------------------------------------ the header of the visitor's own job --- */
  /* The versions of the machine's software differ, and nobody can list the commands that one machine knows. A header that worked there is
     the best source. header(text) reads the top of a job that somebody pastes and takes only settings out of it: no point, no move, no search
     for the glass, nothing that another file holds. Its remarks are dropped, because they may hold names.
     The settings that may be taken, group by group of data/gwl.json: 0 = stands alone, 1 = with a number, a list = with one of these numbers.
     Left out on purpose: what moves something, what looks for the glass, limits of the finder (one group warns of damage to the objective from copied
     ones), tilt values and power profiles that belong to one sample or one PC, the settings of WriteText (no file here has a text), Add.. and Mult... */
  var TAKE = {
    mode: { GalvoScanMode: 0, PiezoScanMode: 0, ContinuousMode: 0, PulsedMode: 0, ConnectPointsOn: 0, ConnectPointsOff: 0, PerfectShape: [0, 1, 2, 3], PerfectShapeOff: 0, PerfectShapeQuality: 0, PerfectShapeIntermediate: 0, PerfectShapeFast: 0 },
    exposure: { PowerScaling: 1, PointDistance: 1, UpdateRate: 1, SettlingTime: 1, PiezoSettlingTime: 1, GalvoSettlingTime: 1, GalvoAcceleration: 1, StageVelocity: 1, LineNumber: 1, LineDistance: 1, PolyLineMode: [0, 1, 2],
      MeanderOn: 0, MeanderOff: 0, LineStartMode: [1, 2], PowerValuesOn: 0, PowerValuesOff: 0, AccelerationTime: 1, DecelerationTime: 1, Acceleration: 1, Deceleration: 1 },
    position: { InvertZAxis: [0, 1], XOffset: 1, YOffset: 1, ZOffset: 1, PiezoXOffset: 1, PiezoYOffset: 1, PiezoZOffset: 1, GalvoXOffset: 1, GalvoYOffset: 1, GalvoZOffset: 1 },
    "interface": { InterfaceAccuracyHigh: 0, InterfaceAccuracyDefault: 0, InterfaceAccuracyLow: 0, DefocusFactor: 1, TiltCorrectionOff: 0 },
    logging: { DebugModeOn: 0, DebugModeOff: 0, TimeStampOn: 0, TimeStampOff: 0 }
  };
  // only one of these holds at a time: the last one said
  var ONE_OF = [/^(Galvo|Piezo)ScanMode$/, /^(Continuous|Pulsed)Mode$/, /^ConnectPoints/, /^PerfectShape/, /^Meander/, /^PowerValues/, /^InterfaceAccuracy/, /^DebugMode/, /^TimeStamp/];
  // what a made file has to say itself, whatever the pasted header says: everything else would move the part or change its dose
  var OWN = { PowerScaling: "1.0", LineNumber: "1", XOffset: "0", YOffset: "0", ZOffset: "0", PiezoXOffset: "0", PiezoYOffset: "0", PiezoZOffset: "0", GalvoXOffset: "0", GalvoYOffset: "0", GalvoZOffset: "0", DefocusFactor: "1" };
  // said by the job on the page
  var OF_THE_JOB = /^(LaserPower|ScanSpeed|ExposureTime)$/;
  var NAMES = (function () {               // every command that the lab knows by name (data/gwl.json, by way of gwl.js): lower case -> { name, take }
    var t = Object.create(null), g, k;
    GWL.reference.concat(GWL.unsupported).forEach(function (c) { if (/^[A-Za-z]+$/.test(c.name)) t[c.name.toLowerCase()] = { name: c.name }; });
    for (g in TAKE) for (k in TAKE[g]) t[k.toLowerCase()] = { name: k, take: TAKE[g][k], group: g };
    return t;
  })();
  function oneOf(name) { for (var i = 0; i < ONE_OF.length; i++) if (ONE_OF[i].test(name)) return "group " + i; return name; }
  function unremarked(line) { var q = false, i; for (i = 0; i < line.length; i++) { if (line.charAt(i) === "\"") q = !q; else if (line.charAt(i) === "%" && !q) return line.slice(0, i); } return line; }
  var lastHead = null, UNKNOWN = " that the lab does not know";
  /* Returns { ok, why, settings: [{ name, value (a number or null), line }], text (the same as clean lines: header(text) gives the same again), invertZ (0, 1 or null: not said),
     four (does PowerValuesOn hold?), taken, changed, left: [..] (short words: what stands in a file as it was pasted, what a file says otherwise, what was left out), missed: [..] (the names of left-out settings, worth a remark in the file; words that the lab does not know are only counted there, because they may be names) }. */
  function header(text) {
    // (what the page kept: { text, missed }. The names of what was left out stay with it, so that a file made later names them too)
    if (text && typeof text === "object") return Object.assign({}, header(text.text), { missed: (Array.isArray(text.missed) ? text.missed : []).filter(function (n) { return typeof n === "string" && (/^[A-Za-z]\w{0,29}$/.test(n) || /^\d{1,3} words? that the lab does not know$/.test(n)); }).slice(0, 12) });
    text = String(text == null ? "" : text);
    if (lastHead && lastHead.of === text) return lastHead.head;
    var lines = text.replace(/^\ufeff/, "").split(/\r\n?|\n/), vars = [], unsure = Object.create(null), got = [], at = Object.create(null), acts = [], own = [], bare = [], missed = [], unknown = [], strange = 0, sample = false, blocks = false, writes = false, depth = 0, skip = false, included = false, end = -1, after = 0, i, l, m, name, low, rest, known, v, key;
    function add(list, w) { if (list.indexOf(w) < 0) list.push(w); }
    function run(more) { return GWL.run(vars.concat(more).join("\n") + "\n", { lenient: true, limits: { maxSteps: 2000 } }); }
    // a setting that stands here in a way that cannot be read, or that is changed by something that is not worked out: what was said before no longer holds
    function spoil(known) {
      var g = known.take !== undefined ? known.name : (/^(?:Add|Mult)([A-Z]\w+)$/.exec(known.name) || ["", ""])[1].replace(/^Defocus$/, "DefocusFactor"), k = oneOf(g);
      if (known.take !== undefined) add(bare, g);
      if (at[k] !== undefined) got[at[k]].bad = true;
    }
    // the value of a number, a variable or a sum as plain text; null: it cannot be worked out from what stands here
    function plain(word) {
      var r, x, t;
      if (/^\+?-?\d{1,9}(\.\d{1,6})?$/.test(word)) return word.replace(/^\+/, "");
      if (!word || (word.match(/\$\w+/g) || []).some(function (n) { return unsure[n.toLowerCase()]; })) return null;
      r = run(["var $lab_value = " + word, "MessageOut \"%.9f\" #($lab_value)"]);
      x = r.ok && !r.stoppedAt ? r.events.filter(function (e) { return e.type === "message"; }).pop() : null;
      x = x ? Number(x.text) : NaN;
      if (!isFinite(x) || Math.abs(x) >= 1e9) return null;
      t = x.toFixed(6).replace(/\.?0+$/, "").replace(/^-0$/, "0");
      return x !== 0 && +t === 0 ? null : t;
    }
    for (i = 0; i < lines.length && end < 0; i++) {
      l = unremarked(lines[i]).replace(/[\s\u00a0]+/g, " ").trim();
      if (!l) continue;
      v = /^(?:[-+]?(?:\$\w+|\d*\.?\d+(?:e[-+]?\d+)?)(?: |$)){3,}$/i.test(l);
      m = /^([A-Za-z]\w*)(?: (.*))?$/.exec(l); low = v ? "" : m ? m[1].toLowerCase() : null; rest = m && m[2] || "";
      if (v || low === "write" || low === "writetext") {              // here the job begins to write: the header is over
        if (depth) { writes = true; continue; }
        end = i; break;
      }
      if (depth || skip) {                                            // (repeat holds for the line that follows it)
        if (low === "for" || low === "while" || low === "if") depth++; else if (low === "end" && depth) { depth--; if (!depth && writes) { end = i + 1; break; } }
        if (low === "include") { writes = true; included = true; }
        if (low === "for" || low === "var" || low === "set" || low === "local") (l.match(/\$\w+/g) || []).slice(0, 1).forEach(function (n) { unsure[n.toLowerCase()] = 1; });
        if (low && NAMES[low]) spoil(NAMES[low]);                     // (which branch runs, and how often, is not worked out here)
        skip = false; continue;
      }
      if (low === null) {
        m = /^([A-Za-z]\w*) ?[=:,;(]/.exec(l);
        if (m && NAMES[m[1].toLowerCase()] && NAMES[m[1].toLowerCase()].take !== undefined) add(bare, NAMES[m[1].toLowerCase()].name); else strange++;
        continue;
      }
      if (low === "for" || low === "while" || low === "if") { blocks = true; depth = 1; writes = false; (l.match(/\$\w+/g) || []).slice(0, low === "for" ? 1 : 0).forEach(function (n) { unsure[n.toLowerCase()] = 1; }); continue; }
      if (low === "repeat") { blocks = true; skip = true; continue; }
      if (low === "end" || low === "else" || low === "elseif") { strange++; continue; }      // (of a block that begins above the pasted lines)
      // (an included file may give every variable another value, and InvertZAxis too: see below)
      if (low === "include") { included = true; add(acts, "include"); vars.forEach(function (t) { unsure[t.split(" ")[1].toLowerCase()] = 1; }); continue; }
      if (low === "var" || low === "local" || low === "set") {
        m = /^(\$\w+) ?= ?(.+)$/.exec(rest); if (!m) { strange++; continue; }
        key = m[1].toLowerCase(); v = vars.length < 300 ? plain(m[2]) : null;
        if (v === null) unsure[key] = 1; else { delete unsure[key]; vars.push("var " + m[1] + " = " + v); }
        continue;
      }
      known = NAMES[low];
      if (!known) { if ((/^(?:-?[\d.]+|\$\w+)$/.test(rest) || rest === "" && /[a-z][A-Z]/.test(m[1])) && m[1].length <= 30) add(unknown, m[1]); else strange++; continue; }
      name = known.name;
      if (OF_THE_JOB.test(name)) { add(own, name); continue; }
      if (known.take === undefined) {
        if (/^(FindInterfaceAt|MoveStage|StageGoto|Goto|PiezoGoto|CenterStage|AddZDrive|ZDrivePosition|SamplePosition|MessageOut|ShowVar|ShowParameter|SaveMessages|CapturePhoto|Pause|Wait|NewStructure)/.test(name)) { add(acts, name); if (name === "SamplePosition") sample = true; }
        else if (!/^(Text|LineSpacing)/.test(name)) { add(missed, name); spoil(known); }
        continue;
      }
      v = known.take ? plain(rest) : rest === "" ? "" : null;
      if (v !== null && (Array.isArray(known.take) && known.take.indexOf(+v) < 0 || known.take === 1 && !/Offset$/.test(name) && +v < 0 || /^(PowerScaling|DefocusFactor|LineNumber|StageVelocity)$/.test(name) && !(+v > 0))) v = null;
      key = oneOf(name);
      if (v === null) { spoil(known); continue; }
      if (included && at[key] !== undefined) {                        // (an included file may have written already: what stood before it counts;
        if (name === "InvertZAxis" && got[at[key]].value !== +v) spoil(known);      //  but of two different z settings nobody can say which one holds)
        continue;
      }
      v = { name: name, value: v === "" ? null : +v, line: name + (v === "" ? "" : " " + (Array.isArray(known.take) ? String(+v) : v)) };
      if (at[key] === undefined) { at[key] = got.length; got.push(v); } else got[at[key]] = v;
    }
    if (end >= 0) for (i = end; i < lines.length; i++) if (unremarked(lines[i]).trim()) after++;
    got = got.filter(function (g) { return !g.bad; });
    bare = bare.filter(function (n) { return !got.some(function (g) { return oneOf(g.name) === oneOf(n); }); });
    var left = [], h, z = got.filter(function (g) { return g.name === "InvertZAxis"; })[0];
    if (own.length) left.push(own.join(", ") + " (the job here has its own)");
    if (acts.length) left.push(acts.slice(0, 8).join(", "));
    if (missed.length) left.push(missed.slice(0, 8).join(", ") + (missed.length > 1 ? " (they belong" : " (it belongs") + " to one sample or one PC, or the lab cannot check " + (missed.length > 1 ? "them)" : "it)"));
    if (unknown.length) left.push(unknown.slice(0, 8).join(", ") + (unknown.length > 8 ? " and " + (unknown.length - 8) + " more" : "") + " (not known to the lab)");
    if (bare.length) left.push(bare.slice(0, 8).join(", ") + " (no value that can be read)");
    if (blocks) left.push("what stands in loops and conditions");
    if (strange) left.push(plural(strange, "line") + " that the lab cannot read");
    if (after) left.push("everything from the first point on (" + plural(after, "line") + ")");
    h = { ok: got.length > 0, why: got.length ? "" : "No setting of a GWL job was found in this text. Copy the first lines of the job as they stand in the file, one below the other.",
      settings: got, text: got.map(function (g) { return g.line; }).join("\n"), invertZ: z ? z.value : null, four: got.some(function (g) { return g.name === "PowerValuesOn"; }), left: left,
      // (what the file says itself needs no word there; a word that the lab does not know may be a name, so a file only counts it)
      missed: missed.concat(sample ? "SamplePosition" : [], bare.filter(function (n) { return !OWN[n] && !/^InvertZAxis$|ScanMode$|^(Continuous|Pulsed)Mode$/.test(n); })).slice(0, 11).concat(unknown.length ? plural(unknown.length, "word") + UNKNOWN : []) };
    i = headerSays(h); h.taken = i.taken; h.changed = i.changed;
    lastHead = { of: text, head: h };
    return h;
  }
  function said(head, name) { return head.settings.filter(function (g) { return oneOf(g.name) === oneOf(name); })[0] || null; }
  /* In PiezoScanMode ConnectPointsOff would write only the two ends of a line, which stand in a made file as two points: so the file says ConnectPointsOn there.
     The settings of PACE act on the points between, on the ends of a line and on its power there (data/gwl.json). The lab does not work that out: a question. */
  var PACE = /^(PointDistance|UpdateRate|SettlingTime|LineStartMode|(Ac|De)celeration(Time)?|PerfectShape(Quality|Intermediate|Fast)?)$/;
  function paceOf(head, piezo) { return piezo ? head.settings.filter(function (g) { return PACE.test(g.name) && !(g.name === "PerfectShape" && g.value === 0); }).map(function (g) { return g.name; }) : []; }
  function ownLine(g, piezo) { return piezo && g.name === "ConnectPointsOff" ? "ConnectPointsOn" : OWN[g.name] ? g.name + " " + OWN[g.name] : g.line; }
  /* The header of a file from the pasted settings: in their order and with their values, but with what the file has to say itself; then what
     the file needs and the paste does not have. What else our own header would say is left out: that machine may not know it. */
  function headerLines(head, cfg) {
    var out = head.settings.map(function (g) {
      return g.name === "InvertZAxis" ? "InvertZAxis " + cfg.invertZ : /ScanMode$/.test(g.name) ? (cfg.piezo ? "PiezoScanMode" : "GalvoScanMode") : /^(Continuous|Pulsed)Mode$/.test(g.name) ? "ContinuousMode" : ownLine(g, cfg.piezo);
    });
    if (!said(head, "InvertZAxis")) out.unshift("InvertZAxis " + cfg.invertZ);
    if (!said(head, "GalvoScanMode")) out.push(cfg.piezo ? "PiezoScanMode" : "GalvoScanMode");
    if (!said(head, "ContinuousMode")) out.push("ContinuousMode");
    ["XOffset", "YOffset", "ZOffset", "PowerScaling"].forEach(function (n) { if (!said(head, n)) out.push(n + " " + OWN[n]); });
    return out;
  }
  function mayStand(head, piezo) { var t = Object.create(null); head.settings.forEach(function (g) { t[ownLine(g, piezo)] = 1; }); return t; }
  // for the card, the checks and the remarks: { taken, changed ("PowerScaling 1.0 in place of 1.5"), missed }. piezo: does the job of the file use PiezoScanMode? (not said: no job is known)
  function headerSays(head, piezo) {
    var taken = [], changed = [];
    head.settings.forEach(function (g) {
      if (OWN[g.name] && g.value !== +OWN[g.name]) changed.push(g.name + " " + OWN[g.name] + " in place of " + num(g.value));
      else if (g.name === "PulsedMode" || piezo !== undefined && /ScanMode$/.test(g.name) && (g.name === "PiezoScanMode") !== piezo) changed.push(g.name + " (the mode is that of the job)");
      else if (piezo && g.name === "ConnectPointsOff") changed.push("ConnectPointsOn in place of ConnectPointsOff (else the piezo goes only to the ends of a line)");
      else taken.push(ownLine(g));
    });
    return { taken: taken, changed: changed, missed: head.missed };
  }
  function headerRemarks(cfg) {
    var head = cfg.head, t = headerSays(head, cfg.piezo), out = [], lacks, set, four = cfg.job.some(function (s) { return s.o === "line" && typeof s.w !== "number"; }), pace = paceOf(head, cfg.piezo), rest;
    out.push("Header: the settings of a job of the writer's own machine, as they were pasted into the lab (" + plural(head.settings.length, "setting") + "). Does that job still print well there?");
    if (t.changed.length) out.push("Changed in it, because this file has to have its own: " + t.changed.join(", ") + "." + (said(head, "PowerScaling") && said(head, "PowerScaling").value !== 1 ? " So the powers here are per cent of PowerScaling 1.0, not of that job's scale." : ""));
    if (t.missed.length) out.push("Not taken over from it: " + t.missed.join(", ") + ". Ask the person in charge of the machine whether this print needs it.");
    if (t.missed.indexOf("SamplePosition") >= 0) out.push("SamplePosition would drive to another sample of the holder. This file does not: go to the right sample yourself before Start.");
    if (pace.length) out.push("PiezoScanMode: " + pace.join(", ") + (pace.length > 1 ? " set" : " sets") + " how the piezo goes along a line, or how much light its ends get. The lab does not work that out. Compare with the job of the pasted header.");
    if (head.four) out.push("PowerValuesOn stands in it: every point has four numbers here, and the last one is its laser power.");
    if (four && !said(head, "PowerValuesOn")) out.push("That job does not say PowerValuesOn and PowerValuesOff, and this file needs them, because the power changes along a line: the machine may not know them.");
    lacks = ["PiezoSettlingTime", "GalvoAcceleration", "StageVelocity", "PowerValuesOff", "LineNumber"].filter(function (n) { return !said(head, n) && t.missed.indexOf(n) < 0 && !(four && n === "PowerValuesOff"); });
    if (lacks.length) out.push("That job does not say " + lacks.join(", ") + ", so this file does not either: the machine may not know " + (lacks.length > 1 ? "them" : "it") + ". What a job before has set may still hold.");
    // (DefocusFactor stretches every z, and an offset moves the part: worth a word when the paste does not reset them)
    rest = ["PiezoXOffset", "PiezoYOffset", "PiezoZOffset", "GalvoXOffset", "GalvoYOffset", "GalvoZOffset"].filter(function (n) { return !said(head, n); });
    if (rest.length === 6) rest = ["the offsets of piezo and galvo (PiezoXOffset, GalvoXOffset and so on)"];
    if (!said(head, "DefocusFactor")) rest.unshift("DefocusFactor");
    if (rest.length) out.push("Not reset here, because that job does not say it: " + rest.join(", ") + ". When the job before used one of them, ask how to reset it.");
    set = cfg.job.filter(function (s) { return s.o === "set" && !(said(head, s.name) && said(head, s.name).value === s.value); }).map(function (s) { return s.name + " " + num(s.value); }).filter(function (n, i, all) { return all.indexOf(n) === i; });
    if (set.length) out.push("The job of the lab says " + set.slice(0, 5).join(", ") + ". That is not written: the pasted header counts.");
    return out;
  }

  /* ------------------------------------------------------------------ the proof --- */
  // the statements that may stand in a made file, each with the form of its value
  var N = "-?\\d+(?:\\.\\d{1,3})?", ALLOWED = new RegExp("^(?:%.*|" + N + " " + N + " " + N + "(?: \\d+(?:\\.\\d{1,3})?)?|Write|GalvoScanMode|PiezoScanMode|ContinuousMode|PulsedMode|PowerValuesOn|PowerValuesOff|Pause|InvertZAxis [01]|LineNumber 1|PowerScaling 1\\.0|[XYZ]Offset 0|" +
    "(?:LaserPower|ScanSpeed|ExposureTime|PiezoSettlingTime|GalvoAcceleration|StageVelocity|FindInterfaceAt|Wait) \\d+(?:\\.\\d{1,3})?|(?:MoveStageX|MoveStageY|AddZDrivePosition) " + N + "|MessageOut \"[ A-Za-z0-9.,:()/-]*\")$");
  // more: the lines of a pasted header, as they may stand in this file; then the settings of our own header may not stand there with other values
  function lint(text, more) {
    var lines, i, p, piezo;
    if (/[^\x20-\x7e\r\n]/.test(text)) return "it holds a sign that is not plain ASCII";
    if (!/\r\n$/.test(text) || /[^\r]\n|\r[^\n]/.test(text)) return "its line ends are not all CR LF";
    lines = text.split("\r\n"); lines.pop(); piezo = lines.indexOf("PiezoScanMode") >= 0;
    for (i = 0; i < lines.length; i++) {
      if (lines[i].length > 100 || !ALLOWED.test(lines[i]) && !(more && more[lines[i]]) || more && !more[lines[i]] && /^(?:PiezoSettlingTime|GalvoAcceleration|StageVelocity|LineNumber) /.test(lines[i])) return "line " + (i + 1) + " is no statement of a print file: " + lines[i].slice(0, 60);
      if (/^[-\d]/.test(lines[i])) {
        p = lines[i].split(" ").map(Number);
        if (p[2] < 0 || p[2] > PIEZO || piezo && (p[0] < 0 || p[0] > PIEZO || p[1] < 0 || p[1] > PIEZO)) return "line " + (i + 1) + " lies outside the 0 to 300 um of the piezo: " + lines[i];
      }
    }
    return "";
  }
  /* Runs a made file through the interpreter and compares every exposure with the one it stands for: the place of every
     point, the order, the power, the speed (or the exposure time), and where the stage stood. No z may lie outside the piezo.
     head: the pasted header (what header() gives) that the file was made with. */
  function prove(text, expected, machine, head) {
    var M = machineOf(machine), bad = lint(text, head ? mayStand(head, /^PiezoScanMode\r$/m.test(text)) : null), r, got, i, j, a, b, d, worst = 0, no = function (why) { return { same: false, worst: worst * 1000, exposures: got ? got.length : 0, why: why, result: r }; };
    if (bad) return no(bad);
    r = runText(text, M);
    if (!r.ok || r.stoppedAt || r.whole) return no("the interpreter does not run it to its end" + (r.problems.filter(function (p) { return p.level === "error"; })[0] || { message: "" }).message);
    got = exposures(r.events);
    if (got.length !== expected.length) return no("it writes " + plural(got.length, "exposure") + " in place of " + expected.length);
    for (i = 0; i < got.length; i++) {
      a = expected[i]; b = got[i];
      if (a.p.length !== b.p.length || (a.ms === undefined) !== (b.ms === undefined)) return no("exposure " + (i + 1) + " is another one");
      for (j = 0; j < a.p.length; j++) { d = Math.hypot(a.p[j][0] - b.p[j][0], a.p[j][1] - b.p[j][1], a.p[j][2] - b.p[j][2]); if (d > worst) worst = d; if (!(d <= TOLERANCE)) return no("exposure " + (i + 1) + " lies " + num(d) + " um from its place"); }
      if (Math.hypot(a.s[0] - b.s[0], a.s[1] - b.s[1]) > TOLERANCE) return no("the stage stands at another place at exposure " + (i + 1));
      for (j = 0; j < a.p.length; j++) if (Math.abs(at(a.w, j) - at(b.w, j)) > 0.0011) return no("exposure " + (i + 1) + " has another power (" + num(at(b.w, j)) + " in place of " + num(at(a.w, j)) + ")");
      if (a.ms === undefined ? spoiled(a.v, b.v) : spoiled(a.ms, b.ms)) return no("exposure " + (i + 1) + " has another speed or exposure time");
    }
    return { same: true, worst: Math.round(worst * 1e5) / 100, exposures: got.length, why: "", result: r };
  }
  // a speed or a time that three decimals do not hold: ExposureTime 0.0004 would be written as 0
  function spoiled(want, got) { return !(got > 0) || Math.abs(want - got) > 0.001 || Math.abs(want - got) > 0.05 * want; }
  function at(w, j) { return typeof w === "number" ? w : w[j]; }
  function top(w) { if (typeof w === "number") return w; for (var m = 0, i = 0; i < w.length; i++) if (w[i] > m) m = w[i]; return m; }

  /* ------------------------------------------------------------------ putting a file together --- */
  function make(kind, steps, expected, cfg, M, opts, name, remarks, extra) {
    var body, head, text, proof, box = boxOf(expected), sec = 0, TIME = "@@@@@@@@@@@@@@", lines, size;
    body = writeSteps(steps, cfg, M);
    size = [0, 1, 2].map(function (k) { return Math.round((box.hi[k] - box.lo[k]) * 1000) / 1000; });
    head = [];
    remarks(size, box, body).forEach(function (r) { wrap(ascii(r), 94).forEach(function (l) { head.push(l); }); });
    lines = head.length + 1 + body.lines.length;
    head = head.map(function (l) { return l.replace("@LINES@", String(lines)).replace("@TIME@", TIME); });
    text = head.map(function (l) { return ("% " + l).replace(/\s+$/, ""); }).concat(["%"], body.lines).join("\r\n") + "\r\n";
    if (typeof opts.tamper === "function") text = opts.tamper(text);           // (for the tests: what does the proof say to a writer that is wrong?)
    // the place of the time is held by signs that the proof reads as part of a remark
    proof = prove(text, expected, M, cfg.head);
    if (!proof.same) { text = refuse(name, "The lab made the file and read it again, and it was not the same as the job: " + proof.why + ". So there is no file. That is a fault of the lab: save your script."); text.proof = { same: false, worst: proof.worst, exposures: proof.exposures }; return text; }
    try { sec = Sim.plan(proof.result.events, { objective: M.objective, resist: M.resist }).duration; } catch (e) { sec = 0; }
    text = text.split(TIME).join(timeText(sec)); head = head.map(function (l) { return l.split(TIME).join(timeText(sec)); });
    return { ok: true, name: name, type: "text/plain", text: text, kind: kind, stats: { lines: lines, points: body.points, size: size, seconds: Math.round(sec * 10) / 10, copies: extra.copies, bytes: text.length }, remarks: head, marks: extra.marks,
      proof: { same: true, worst: proof.worst, exposures: proof.exposures } };
  }
  // the remarks that every made file carries
  function machineRemarks(M, invertZ, cfg, calibration, lesson) {
    var out = [], pair = PAIRS[M.resist], fits = pair && M.objective.indexOf(pair.lens) === 0, cal = calNumbers(calibration, M), top7, lifts, several;
    out.push("Objective: " + M.lens.name + ". Resist: " + M.stuff.name + ".");
    if (!M.oil && fits) out.push("Substrate: " + pair.glass + ". On other glass the machine may not find the surface.");
    out.push("z setting: InvertZAxis " + invertZ + (M.oil ? invertZ ? "." : " (oil immersion)." : invertZ === 1 ? " (what the public guides say for dip-in)." : " on a dip-in objective."));
    if (cfg.turned) {
      out.push("CHECK ON YOUR MACHINE: we found no public job or manual that runs " + (M.oil ? "oil immersion with InvertZAxis 1" : "dip-in with InvertZAxis 0") + ". " + (cfg.head && cfg.head.invertZ !== null ? "This value stands in the pasted header" : "Use this file only when a job that printed well on your machine has the same value in its header") + ". x and z are turned together here; so are MoveStageX and AddZDrivePosition (our reading of public sources).");
      top7 = Math.max.apply(null, cfg.finds.concat(0));
      if (!M.oil) out.push("InvertZAxis 0 is what the public guides use for OIL IMMERSION. " + (cfg.head && cfg.head.invertZ !== null ? "Did the job of the pasted header print with oil? Then this file is wrong" : "On a machine set up for oil this file is wrong") + ": the part would go into the glass. Choose the oil objective in the lab and make the file again.");
      lifts = cfg.job.some(function (s) { return s.o === "drive" && s.to !== 0; }); several = cfg.finds.some(function (v) { return v !== cfg.finds[0]; });
      out.push("z counts down here: " + (several ? "FindInterfaceAt K gives the glass the z K (K is not the same in all parts of this file)" : "FindInterfaceAt " + num(top7) + " gives the glass the z " + num(top7)) + ", and what stands h um above the glass has the z " + (several ? "K" : num(top7)) + " - h" +
        (lifts ? ", plus all that the z-drive has gone up by then: AddZDrivePosition with a minus sign goes up, away from the glass. No z of this file lies below 0" : ". So no z lies below 0") + ": the piezo goes from 0 to 300 um." + (!M.oil && top7 > NEAR_FIND ? " When the search for the glass starts, the sample stands " + num(top7) + " um nearer to the lens than with FindInterfaceAt 0 (our reading of public descriptions). The working distance of this lens is " + M.lens.workingDistance + " um. The first time, watch it with the hand on Abort." : ""));
    }
    if (lesson || !cal) out.push("Laser powers: teaching values of the lab, not measured on a machine. Find yours with the power ladder and the dose test.");
    else out.push("Laser powers: the job was judged with the numbers its writer gave for a machine:" + (cal.threshold ? " a line hardens from " + num(cal.threshold) + " per cent" : "") + (cal.threshold && cal.damage ? "," : "") + (cal.damage ? " it burns above " + num(cal.damage) + " per cent" : "") + ".");
    if (cfg.head) headerRemarks(cfg).forEach(function (t) { out.push(t); });
    return out;
  }
  function before(cfg) {
    return ["The button \"Invert Z-Axis\" of NanoWrite has a setting of its own. Before you look for the glass, set it so that it matches InvertZAxis " + cfg.invertZ + " of this file.",
      "Before Start: holder, objective and resist are the ones chosen in NanoWrite (a wrong one can crash the lens); the place on the sample is free; the machine says that it found the interface. Stay beside it, and press Abort when something looks wrong."]
      .concat(cfg.head ? [] : ["LineNumber 1 stands in the header because a job before may have left another number (what the command does is written in one public source only). DefocusFactor and the offsets of piezo and galvo (PiezoXOffset, GalvoXOffset and so on) are not reset here: when the job before used them, ask how to reset them.",
        "Does NanoWrite not know a line of the header? Paste the top of a job that printed well on this machine into the card of the lab, and make the file again."]);
  }
  function calNumbers(c, M) {
    var w;
    if (!c) return null;
    if (c.threshold || c.damage) return { threshold: c.threshold || null, damage: c.damage || null };
    if (!(c.thresholdPercent || c.damagePercent)) return null;
    // (numbers of PrintSim.model: brought back to the objective of the job)
    try { w = Sim.model({ objective: M.objective, resist: M.resist, thresholdPercent: c.thresholdPercent, damagePercent: c.damagePercent }).window(M.stuff.referenceSpeed, 0); } catch (e) { return null; }
    return { threshold: c.thresholdPercent ? Math.round(w.threshold * 10) / 10 : null, damage: c.damagePercent ? Math.round(w.damage * 10) / 10 : null };
  }
  // the power of a job: the one that writes the longest way (points count as a tenth of a micrometre). Where the power changes
  // along a line (PowerValuesOn), every piece of the line counts for the power it reaches: the greater one of its two ends.
  // The way with the laser off counts for nothing
  function mainOf(list) {
    var sum = {}, best = null, i, k, e, j, most = 0, label = list.some(function (q) { return !q.t; });
    for (i = 0; i < list.length; i++) {
      e = list[i]; most = Math.max(most, top(e.w));
      if (e.t && label) continue;        // (a label beside the part is not the part)
      if (e.ms !== undefined || typeof e.w === "number") add(top(e.w), e.v, e.ms !== undefined ? 0.1 : 0);
      for (j = 1; j < e.p.length; j++) add(typeof e.w === "number" ? e.w : Math.max(e.w[j - 1], e.w[j]), e.v, Math.hypot(e.p[j][0] - e.p[j - 1][0], e.p[j][1] - e.p[j - 1][1], e.p[j][2] - e.p[j - 1][2]));
    }
    function add(w, v, len) { if (w > 0) { k = num(w) + "|" + (v || 0); sum[k] = (sum[k] || 0) + len; } }
    for (k in sum) if (best === null || sum[k] > sum[best]) best = k;
    return best === null ? { power: 0, speed: 0, most: 0 } : { power: +best.split("|")[0], speed: +best.split("|")[1] || null, most: most };
  }
  function severalPowers(list, main) { return list.some(function (e) { return typeof e.w !== "number" || Math.abs(e.w - main.power) > 1e-6; }); }
  /* The powers of a dose test: around the power of the job, 0.7 to 1.3 times. When the visitor has measured numbers, they
     count: from the power at which a line hardens to the one at which it burns (own: ownWindow, at the speed of the job). */
  function around(main, n, own) {
    var most = main.most > 0 ? main.power * 100 / main.most : 100, lo = main.power * 0.7, hi = main.power * 1.3, out = [], i, v;
    if (own) { lo = own.threshold || own.damage * 0.7 / 1.3; hi = own.damage || own.threshold * 1.3 / 0.7; if (hi > most) { hi = most; if (lo >= hi) lo = hi * 0.7 / 1.3; } }
    hi = Math.min(hi, most);
    for (i = 0; i < n; i++) { v = Math.floor((lo + (hi - lo) * (n > 1 ? i / (n - 1) : 1)) * 10 + (own && !i ? 0.999999 : 1e-6)) / 10; if (out.indexOf(v) < 0) out.push(v); }
    return out;
  }
  // the two numbers of the visitor at another speed: { threshold, damage }, each only when it was given; null: none, or they contradict each other
  function ownWindow(calibration, M, speed) {
    var c = calNumbers(calibration, M), o, full, w;
    if (!c || c.threshold && c.damage && c.damage <= c.threshold) return null;
    try {
      full = Sim.model({ objective: M.objective, resist: M.resist }).window(M.stuff.referenceSpeed, 0);
      o = { objective: M.objective, resist: M.resist };
      if (c.threshold) o.thresholdPercent = c.threshold * M.stuff.thresholdPercent / full.threshold;
      if (c.damage) o.damagePercent = c.damage * M.stuff.damagePercent / full.damage;
      w = Sim.model(o).window(speed || M.stuff.referenceSpeed, 0);
    } catch (e) { return null; }
    o = { threshold: c.threshold ? w.threshold : null, damage: c.damage ? w.damage : null };
    return o.threshold && o.damage && o.damage <= o.threshold ? null : o;      // (so fast that no power is left between the two)
  }
  // which copies lie outside the visitor's own two numbers: { weak: [numbers], strong: [numbers], own }
  function outside(powers, own) {
    var w = [], s = [];
    if (own) powers.forEach(function (p, i) { if (own.threshold && p < own.threshold - 0.051) w.push(i + 1); if (own.damage && p > own.damage + 0.051) s.push(i + 1); });
    return { weak: w, strong: s };
  }
  function which(list) { return (list.length > 1 ? "Copies " : "Copy ") + (list.length > 2 && list[list.length - 1] - list[0] === list.length - 1 ? list[0] + " to " + list[list.length - 1] : list.join(list.length === 2 ? " and " : ", ")); }

  /* ------------------------------------------------------------------ the options --- */
  function defaults(o) {
    o = o || {};
    var M = machineOf(o), j = o.job || null, r = j && j.result ? j.result : j, z = r && r.invertZAxis, ref = M.stuff.referenceSpeed, d;
    var h = o.header ? header(o.header) : null;
    d = { objective: M.objective, resist: M.resist, invertZ: !M.oil && h && h.ok && h.invertZ !== null ? h.invertZ : !M.oil && z && z.set && (z.atFirstExposure === 0 || z.atFirstExposure === 1) ? z.atFirstExposure : M.native, name: "print_lab", copies: 7,
      speeds: [ref, ref / 2], from: 10, to: 100, step: 5 };
    if (r && r.events) { var list = exposures(r.events), main = mainOf(list); if (list.length) { d.powers = around(main, d.copies, ownWindow(o.calibration, M, main.speed)); d.main = main.power; d.several = severalPowers(list, main); } }
    return d;
  }
  function options(M, opts, result) {
    var d = defaults({ objective: M.objective, resist: M.resist }), z = result && result.invertZAxis, k;
    if (!M.oil && z && z.set && (z.atFirstExposure === 0 || z.atFirstExposure === 1)) d.invertZ = z.atFirstExposure;
    for (k in opts || {}) if (opts[k] !== undefined && opts[k] !== null) d[k] = opts[k];
    d.invertZ = +d.invertZ === 0 ? 0 : 1;
    // (a pasted header answers the question about the z setting)
    d.head = d.header ? header(d.header) : null;
    if (d.head && d.head.ok && d.head.invertZ !== null) d.invertZ = d.head.invertZ;
    return d;
  }

  // what stands against the pasted header, for every kind of file: { id, title, text } or null
  function headTrouble(o, M) {
    if (!o.head) return null;
    if (!o.head.ok) return { id: "header", title: "The pasted header cannot be used", text: o.head.why };
    if (M.oil && o.head.invertZ === 1) return { id: "header", title: "The pasted header is for dip-in", text: "It says InvertZAxis 1, and the lab is set to an objective for oil immersion, which needs 0. Choose the dip-in objective, or remove the pasted header." };
    return null;
  }

  /* ------------------------------------------------------------------ X2: the print file --- */
  function lineOf(e) { return e ? { line: e.line == null ? null : e.line, file: e.file == null ? null : e.file, mainLine: e.mainLine == null ? null : e.mainLine } : { line: null, file: null }; }
  /* What a print file of this job would be, without writing it: the steps, the exposures, and everything that stands against
     it (a stop has the words for the visitor). Kept for the last job, because check(), print() and series() ask in a row. */
  var last = null;
  function study(ctx, opts) {
    var M = machineOf(ctx), o = options(M, opts, ctx.result), r = ctx.result, key = M.objective + "|" + o.invertZ + "|" + (o.head ? o.head.text : ""), a;
    if (last && last.result === r && last.key === key) { last.o = o; return last; }
    a = { result: r, key: key, M: M, o: o, stops: [], list: null, steps: null };
    last = a;
    function stop(id, title, text, where, only) { var it = Object.assign({ id: id, level: "stop", title: title, text: text }, where || { line: null, file: null }); if (only) it.only = only; a.stops.push(it); }
    var err = r && r.problems ? r.problems.filter(function (p) { return p.level === "error"; })[0] : null, s, f, t, i, q, R, bad;
    if (!r || !r.events) { stop("error", "There is no job", "Run a job first."); return a; }
    // (a job that is only too long for the simulator has no fault: nobody is told to repair it)
    if (r.ok && !err && r.stoppedAt && !r.whole && /-limit$/.test(r.stoppedAt.code)) { stop("too-long", "The job is longer than the lab works out", "The lab knows only its first part, so a print file would be cut off. That is a limit of the lab, not a fault of the job. Save your script, or make the job shorter.", { line: r.stoppedAt.line, file: r.stoppedAt.file, mainLine: r.stoppedAt.mainLine }); return a; }
    if (!r.ok || (r.stoppedAt && !r.whole && r.stoppedAt.code !== "event-limit")) {
      stop("error", r.ok ? "The job stops before its end" : "The job has an error", (err ? err.message + " " : r.stoppedAt ? "The lab stopped the job (" + r.stoppedAt.code + "). " : "") + "Repair it first. Your script can be saved as it is.",
        err ? { line: err.line || null, file: err.file == null ? null : err.file, mainLine: err.mainLine || null } : r.stoppedAt ? { line: r.stoppedAt.line, file: r.stoppedAt.file, mainLine: r.stoppedAt.mainLine } : null);
      return a;
    }
    if (r.whole || r.stoppedAt) { stop("too-long", "The job is longer than the lab works out", "The lab knows only its first part, so a print file would be cut off. That is a limit of the lab, not a fault of the job. Save your script, or make the job shorter."); return a; }
    if ((t = headTrouble(o, M))) stop(t.id, t.title, t.text);
    s = stepsOf(r); a.bare = isBare(r);
    if (s.why) { stop("no-steps", /nothing/.test(s.why) ? "The job writes nothing" : "No print file of this job", s.why); return a; }
    a.list = exposures(r.events); a.steps = s.steps; a.jobTurned = s.turned; a.piezo = s.piezo; a.notes = s.notes; a.box = boxOf(a.list); a.main = mainOf(a.list);
    a.turned = o.invertZ !== M.native;
    q = r.invertZAxis ? r.invertZAxis.atFirstExposure : null;
    if ((q === 0 || q === 1) && s.turned !== (q !== M.native)) stop("frame", "The job was read for another machine", "Run it again.");
    // power
    q = a.list.filter(function (e) { var v = e.ms === undefined ? e.v : e.ms; return spoiled(v, r3(v)); })[0];
    if (q) stop("small-number", q.ms === undefined ? "The scan speed is too small to write" : "The exposure time is too short to write", (q.ms === undefined ? "ScanSpeed " + q.v : "ExposureTime " + q.ms) + ". A print file has three decimals, and the value would change by more than 5 per cent or become 0. Take a larger value.", lineOf(q));
    if (a.main.most > 100 + 1e-9) { q = a.list.filter(function (e) { return top(e.w) > 100; })[0]; stop("power", "More than 100 % laser power", "The job asks for " + num(a.main.most) + " % (LaserPower times PowerScaling). The scale of the machine ends at 100. Take less power, or go slower.", lineOf(q)); }
    // the field, or the range of the piezo in x and y
    R = M.field + 5e-4; bad = null; q = 0;
    for (i = 0; i < a.steps.length; i++) if (isExposure(a.steps[i])) (a.steps[i].o === "dot" ? [a.steps[i].p] : a.steps[i].p).forEach(function (p) {
      var d = a.piezo ? Math.max(-p[0], p[0] - PIEZO, -p[1], p[1] - PIEZO) : Math.hypot(p[0], p[1]);
      if (!bad && d > (a.piezo ? HAIR : R)) bad = a.steps[i];
      if (!a.piezo && d > q) q = d;
    });
    a.reach = q;
    // (the field is a limit of quality: "The Galvo mode does not have a hard limit", EPFL. So the lab asks, and stops only at FAR_OUT times the field)
    if (bad && a.piezo) stop("field", "Outside the piezo", "In PiezoScanMode x and y must lie between 0 and 300 µm.", lineOf(bad));
    else if (bad && q > FAR_OUT * M.field) stop("field", "Far outside the field of the objective", "A point lies " + Math.round(q) + " µm from the axis. This objective writes well up to about " + M.field + " µm, and above " + FAR_OUT * M.field + " µm the lab makes no file: our own rule. Make the part smaller, or split it and move the stage in between.", lineOf(bad));
    a.outside = bad && !a.piezo ? bad : null;
    // the height
    f = findValues(a.steps, a.turned, s.turned === a.turned); a.finds = f; a.ownZ = ownZ(a.steps, s.turned);
    if (f.out) { q = a.steps.filter(function (x) { return isExposure(x) && lowHigh(x)[1] > PIEZO - Math.max(0, -f.lo); })[0]; stop("tall", "Too tall for the piezo", "The points reach from " + num(f.lo) + " to " + num(f.hi) + " µm. The piezo moves 300 µm. This cannot be saved as a print file: write the upper part with AddZDrivePosition steps, or save your script.", lineOf(q)); }
    if (M.oil && a.box.hi[2] > M.lens.workingDistance) stop("distance", "Too tall for oil immersion", "The part is " + num(a.box.hi[2]) + " µm high. Through the glass the objective reaches about " + M.lens.workingDistance + " µm.");
    // the lens
    t = lensTrouble(a.steps, M);
    if (t.deep && t.deep.drive) stop("drive", "A z-drive step leads into the glass", "The steps of AddZDrivePosition add up to " + num(t.deep.by) + " µm towards the glass. That brings the lens closer to it. Check the sign of the steps.", lineOf(t.deep.next));
    else if (t.deep && !M.oil) stop("deep", "The job goes deep into the glass", "A line is centred " + num(t.deep.by) + " µm inside the glass. The lens comes closer to the glass by as much, and nothing hardens there. Check the sign of z, the offsets and FindInterfaceAt: " + (a.jobTurned ? "with InvertZAxis " + (1 - M.native) + " this part has to grow towards smaller z." : "with InvertZAxis " + M.native + " the part has to grow towards larger z.") + " More than " + INTO_GLASS + " µm is a stop by our own rule.", lineOf(t.deep.next));
    // with the other z setting the FindInterfaceAt value takes the sample towards a dip-in lens before the glass is looked for
    a.find = Math.max.apply(null, f.values.concat(0));
    if (a.turned && !M.oil && !f.out && a.find > HIGH_FIND) {
      if (f.kept && up(f.hi, 0.5) <= HIGH_FIND) stop("find-lens", "FindInterfaceAt " + num(a.find) + " is too much for InvertZAxis 0", "Your job says so itself. " + nearer(a.find, M) + " Above " + HIGH_FIND + " the lab makes no file: our own rule" + SEEN + ". " + num(up(f.hi, 0.5)) + " is enough for this part: write FindInterfaceAt " + num(up(f.hi, 0.5)) + " and make every z " + num(a.find - up(f.hi, 0.5)) + " smaller, or save your script.");
      else { q = a.steps.filter(function (x) { return isExposure(x) && lowHigh(x)[1] > HIGH_FIND; })[0]; stop("find-lens", "Too tall for InvertZAxis 0", "With this setting z counts down from the glass and must not go below 0. So the glass would need the z " + num(up(f.hi, 0.5)) + " (FindInterfaceAt). " + nearer(up(f.hi, 0.5), M) + " Above " + HIGH_FIND + " the lab makes no file: our own rule" + SEEN + ". Write the upper part with AddZDrivePosition steps, or save your script" + (s.turned === a.turned ? "." : ": it stays written for InvertZAxis " + (s.turned ? 1 - M.native : M.native) + "."), lineOf(q)); }
    }
    // the stage
    q = stageReach(a.steps); a.far = q.far;
    if (q.span > STAGE_RANGE) stop("stage-range", "Further than the stage goes", "The job moves the stage over " + num(Math.round(q.span / 100) / 10) + " mm. The stage of the machine moves 100 mm by 100 mm.", lineOf(nextLine(a.steps, q.at)));
    if (t.hit) stop("lens", "The lens could touch the part", "The job goes back down beside or above a part that is already " + num(t.hit.above) + " µm higher than the focus. The lens stands only about " + M.lens.workingDistance + " µm above the focus. This is our own rule, from the geometry.", lineOf(t.hit.next));
    return a;
  }
  // how far the stage goes from where the job starts, over how much in x or y, and at which step it is farthest
  function stageReach(steps) {
    var lo = [0, 0], hi = [0, 0], far = 0, where = 0, i, k, d;
    for (i = 0; i < steps.length; i++) if (steps[i].o === "stage") {
      d = Math.hypot(steps[i].to[0], steps[i].to[1]); if (d > far) { far = d; where = i; }
      for (k = 0; k < 2; k++) { lo[k] = Math.min(lo[k], steps[i].to[k]); hi[k] = Math.max(hi[k], steps[i].to[k]); }
    }
    return { far: far, span: Math.max(hi[0] - lo[0], hi[1] - lo[1]), at: where };
  }
  var SEEN = " (the largest value that we can quote from a public job is " + SEEN_FIND + ")";
  function nearer(k, M) { return "When the search for the glass starts, the sample stands " + num(k) + " µm nearer to the lens (our reading of public descriptions), and the working distance of this lens is only " + M.lens.workingDistance + " µm."; }
  function whyOf(stops, kind) { var s = stops.filter(function (q) { return !q.only || q.only === kind; })[0]; return s ? s.title + ". " + s.text : ""; }
  function lostOnTheGlass(report) { var v = report && report[0]; return v && v.facts ? v.facts.verdict : null; }

  function jobRemarks(ctx, a) {
    var o = a.o, out = [], n = a.notes, four = a.steps.some(function (s) { return s.o === "line" && typeof s.w !== "number"; }), dots = a.steps.some(function (s) { return s.o === "dot"; });
    if (n.added) out.push("The job itself never looks for the glass. FindInterfaceAt was added, because the lab takes z = 0 as the surface.");
    if (n.early) out.push("A z-drive step before the first FindInterfaceAt was left out: the search for the glass ends it.");
    if (n.copies) out.push("LineNumber: the lines beside a line are written out here, side by side in x and y. That is how the lab reads the command; no public source says where a machine puts them.");
    if (n.back) out.push("Before the glass is looked for again, the z-drive goes back by what it was stepped.");
    if (a.bare) out.push("The job has no InvertZAxis line. This file gives the part that the picture of the lab shows." + (a.M.oil ? "" : " The lab reads such a job as InvertZAxis 0: in the job a larger z leads into the glass. When it was meant to go up from the glass, this file is wrong: write InvertZAxis 1 at the top of the job and make the file again."));
    if (belowZero(a)) out.push("The z of the job itself go from " + num(a.ownZ[0]) + " to " + num(a.ownZ[1]) + ", and the piezo from 0 to 300. This file moves z and FindInterfaceAt by the same amount" + (a.jobTurned !== a.turned ? " (and turns them for the other InvertZAxis)" : "") + ": the part stays the same.");
    if (four) out.push("Four columns: the last number is the laser power at that point. That the power changes evenly between two points is said by one public source only: check on your machine.");
    if (a.steps.some(function (s) { return s.o === "stage" && (s.to[0] || s.to[1]); })) out.push("The job moves the stage. One public manual gives the stage a repeatability of less than 1.5 µm, so parts that meet across a stage move need an overlap.");
    if (n.text) out.push("The letters of WriteText are written as the simple strokes of the lab. The letters of the machine look different.");
    if (dots) out.push("ExposureTime is in milliseconds (one public source says what it does).");
    if (a.piezo) out.push("PiezoScanMode: the piezo moves x, y and z. That is slow." + (o.head && said(o.head, "ConnectPointsOn") ? "" : " A line stands here as its two ends, and the machine fills in the points between only when ConnectPointsOn holds. This file does not say it, and no public source names the value at the start: check on your machine."));
    if (o.lesson && (o.lesson.sizes || /waveguides|base/.test(o.lesson.track || ""))) out.push("This is the small teaching model of a lesson, not the real part.");
    // (what a structure of the group or a lesson says about sizes that were written larger than they are after development)
    if (typeof ctx.finished === "string" && ctx.finished.trim()) out.push(ctx.finished.trim().replace(/\s+/g, " "));
    return out;
  }
  function belowZero(a) { return a.ownZ[0] < 0 || a.ownZ[1] > PIEZO; }
  function baseName(ctx, o) { return safeName(o && o.name && o.name !== "print_lab" ? o.name : ctx && ctx.name || (o && o.name)); }
  // what the checks ask about, by name: somebody who opens the file at the machine sees it there too
  function openRemark(ctx, a, opts, kind) {
    var t = check(ctx, opts).filter(function (q) { return q.level !== "fine" && (!q.only || q.only === kind) && q.id !== "calibration" && q.id !== "glass" && q.id !== "header"; }).map(function (q) { return q.title.replace(/\.$/, ""); });
    return t.length ? ["The checks of the lab still ask about: " + (t.join("; ") + ".").replace(/\?\.$/, "?")] : [];
  }
  function print(ctx, opts) {
    ctx = ctx || {};
    var a = study(ctx, opts), o = Object.assign({}, a.o, { lesson: ctx.lesson }), M = a.M, name = fileName(M, a.o, baseName(ctx, a.o), ""), why = whyOf(a.stops, "print"), cfg;
    if (why) return refuse(name, why);
    if (lostOnTheGlass(ctx.report) === "nothing" && nothing(ctx, a).level === "stop") return refuse(name, nothing(ctx, a).title + ". " + nothing(ctx, a).text);
    a.o.lesson = ctx.lesson;
    cfg = { turned: a.turned, invertZ: o.invertZ, piezo: a.piezo, finds: a.finds.values, head: o.head, job: a.steps };
    return make("print", a.steps, a.list, cfg, M, o, name, function (size, box, body) {
      return ["Print file: " + baseName(ctx, o) + ". Made by " + FROM + " (export " + VERSION + ", interpreter " + GWL.version + ")."].concat(NOT_TRIED, machineRemarks(M, o.invertZ, cfg, ctx.calibration, ctx.lesson),
        ["Powers in this file: " + powersText(a.list) + ".",
          "Size: " + size.map(num).join(" x ") + " um. The lowest line is centred " + depth(box.lo[2], "the glass") + ", the highest " + depth(box.hi[2], "it") + ".",
          "@LINES@ lines, " + plural(body.points, "point") + ". Time by the model of the lab: about @TIME@."], jobRemarks(ctx, a), openRemark(ctx, a, opts, "print"), before(cfg));
    }, { copies: 1, marks: [] });
  }
  function powersText(list) {
    var ps = [], vs = [], i;
    list.forEach(function (e) { (typeof e.w === "number" ? [e.w] : e.w).forEach(function (w) { if (w > 0 && ps.indexOf(num(w)) < 0 && ps.length < 400) ps.push(num(w)); }); if (e.v && vs.indexOf(e.v) < 0 && vs.length < 400) vs.push(e.v); });
    ps = ps.map(Number).sort(function (x, y) { return x - y; }); vs.sort(function (x, y) { return x - y; });
    i = ps.length === 1 ? "LaserPower " + ps[0] : "LaserPower " + ps[0] + " to " + ps[ps.length - 1];
    return i + (vs.length ? ", ScanSpeed " + (vs.length === 1 ? vs[0] : vs[0] + " to " + vs[vs.length - 1]) : "");
  }

  /* ------------------------------------------------------------------ bars to count --- */
  /* n short bars, in rows of five. Each bar is a small wall: two lines side by side in three layers, the first layer inside
     the glass. The power is 1.4 times the power from which a single line hardens at that speed (twice the dose it needs), half
     the speed of the resist's starting recipe, and never above 75 % of the damage limit. */
  function barSize(M) { return M.wide ? { s: 2, layer: 1, hatch: 0.5 } : { s: 1, layer: 0.3, hatch: 0.2 }; }
  function barDose(M, calibration) {
    var v = M.stuff.referenceSpeed / 2, w = null, c = calNumbers(calibration, M), full;
    try { full = Sim.model({ objective: M.objective, resist: M.resist }).window(M.stuff.referenceSpeed, 0); w = Sim.model({ objective: M.objective, resist: M.resist }).window(v, 0); } catch (e) { w = null; }
    var t = w ? w.threshold : 28, d = w ? w.damage : 85;
    if (c && c.threshold && full) t = t * c.threshold / full.threshold;
    if (c && c.damage) d = c.damage;
    return { speed: v, power: Math.round(Math.min(100, Math.max(t * 1.05, Math.min(t * 1.4, d * 0.75))) * 10) / 10 };
  }
  function bars(n, cx, top, B, dose) {
    var out = [], i, x, y, k, l;
    for (i = 0; i < n; i++) {
      x = cx + (i % 5 - 2) * 2 * B.s; y = top - Math.floor(i / 5) * 6 * B.s;
      for (k = -1; k <= 1; k++) for (l = -1; l <= 1; l += 2) out.push({ o: "line", p: [[x + l * B.hatch / 2, y, k * B.layer], [x + l * B.hatch / 2, y - 4 * B.s, k * B.layer]], w: dose.power, v: dose.speed, mark: true });
    }
    return out;
  }
  function barRows(n, B) { return Math.ceil(n / 5) * 6 * B.s - 2 * B.s; }
  // the exposures that steps stand for, on the sample, when the stage starts at `from`
  function asExposures(steps) {
    var s0 = [0, 0], S = 0, out = [];
    steps.forEach(function (s) {
      if (s.o === "stage") s0 = s.to; else if (s.o === "drive") S = s.to; else if (s.o === "find") S = 0;
      else if (s.o === "line") out.push({ p: s.p.map(function (p) { return [p[0] + s0[0], p[1] + s0[1], p[2] + S]; }), w: s.w, v: s.v, s: s0 });
    });
    return out;
  }

  /* ------------------------------------------------------------------ X3: the dose test --- */
  function powersOf(ctx, a) {
    var o = a.o, all = Array.isArray(o.powers) && o.powers.length ? o.powers.map(Number) : around(a.main, Math.max(1, Math.min(20, Math.round(+o.copies) || 7)), ctx.lesson ? null : ownWindow(ctx.calibration, a.M, a.main.speed)), cut;
    all = all.filter(function (p, i) { return p > 0 && isFinite(p) && all.indexOf(p) === i; }).sort(function (x, y) { return x - y; });
    cut = all.filter(function (p) { return p * a.main.most / a.main.power > 100 + 1e-9; });
    return { list: all.filter(function (p) { return cut.indexOf(p) < 0; }), cut: cut };
  }
  /* Where the n copies and their bars go. The bars stand below the part, seen from where its copy starts. They get a place of the stage of
     their own when they would lie outside the field, or closer than CLEAN to a place where the glass is looked for after they
     were written: things that stand there spoil the search. */
  function layout(a, n) {
    var M = a.M, B = barSize(M), lo = a.box.lo, hi = a.box.hi, rows = barRows(n, B), cx = (lo[0] + hi[0]) / 2, top = lo[1] - 5 * B.s, mk = [0, 0], clean = CLEAN * B.s, height = hi[2] - Math.min(0, lo[2]), at = [0, 0], finds = [], first = true, begun = false, own, px, py, gap, cols = Math.min(10, n), i, s, fx, fy;
    for (i = 0; i < a.steps.length; i++) {
      s = a.steps[i];
      if (s.o === "stage") { at = s.to; if (!begun) own = true; } else if (s.o === "find") { if (!first) finds.push(at); first = false; } else if (isExposure(s)) begun = true;
    }
    function near(p) { return Math.max(cx - 5 * B.s - p[0], p[0] - cx - 5 * B.s) < clean && Math.max(top - rows - p[1], p[1] - top) < clean; }
    own = own || [[cx - 5 * B.s, top], [cx + 5 * B.s, top], [cx - 5 * B.s, top - rows], [cx + 5 * B.s, top - rows]].some(function (p) { return Math.hypot(p[0], p[1]) > 0.95 * M.field; }) ||
      (Math.abs(cx) < 10 * B.s && top > -5 * B.s && top - rows < 5 * B.s) || finds.some(near);
    if (own) {
      // (the glass is looked for once more at the start of the part itself)
      at = [0, 0]; begun = false;
      for (i = 0; i < a.steps.length && !begun; i++) { s = a.steps[i]; if (s.o === "stage") at = s.to; else if (s.o === "find") { finds.push(at); begun = true; } }
      top = Math.min.apply(null, [top].concat(finds.map(function (p) { return p[1] - clean; })));
      mk = [r3(cx), r3(top - rows / 2)];
    }
    // how far one copy goes: the part, its bars and every place where the glass is looked for
    fx = [Math.min(lo[0], cx - 5 * B.s, 0), Math.max(hi[0], cx + 5 * B.s, 0)]; fy = [Math.min(lo[1], top - rows, 0), Math.max(hi[1], 0)];
    a.steps.forEach(function (q) { if (q.o === "stage") { fx = [Math.min(fx[0], q.to[0]), Math.max(fx[1], q.to[0])]; fy = [Math.min(fy[0], q.to[1]), Math.max(fy[1], q.to[1])]; } });
    gap = Math.max(clean, height); px = up(fx[1] - fx[0] + gap, 5); py = up(fy[1] - fy[0] + gap, 5);
    return { B: B, own: own, mk: mk, cx: cx, top: top, gap: gap, px: px, py: py, cols: cols, span: Math.max((cols - 1) * px + fx[1] - fx[0], (Math.ceil(n / cols) - 1) * py + fy[1] - fy[0]) };
  }
  function series(ctx, opts) {
    ctx = ctx || {};
    var a = study(ctx, opts), o = a.o, M = a.M, name = fileName(M, o, baseName(ctx, o), "_dose_test"), why = whyOf(a.stops, "series"), powers, cut, B = barSize(M), dose, n, lo, hi, marks, k, mk, own, cx, top, gap, place7, window7, off7, px, py, cols, steps = [], expected = [], values, cfg, first, body, f0;
    if (why) return refuse(name, why);
    if (a.piezo) return refuse(name, "The dose test is made for jobs in GalvoScanMode only. Save your script and change the power there.");
    if (!M.oil && a.box.hi[2] > CLEAR) return refuse(name, "The part is " + num(a.box.hi[2]) + " µm high. Beside a part that is higher than 300 µm the lens could touch it (our own rule, from the geometry). Test the powers with a lower part.");
    powers = powersOf(ctx, a); cut = powers.cut; powers = powers.list;
    if (!powers.length) return refuse(name, cut.length ? "Every power of the list takes some line of the job above 100 %. Choose lower powers." : "Choose at least one power above 0.");
    if (powers.length > 20) return refuse(name, "At most 20 copies: more bars than that cannot be counted well.");
    n = powers.length;
    k = lineCount(a.steps);
    if (k * n > MOST_LINES) return refuse(name, plural(n, "copy").replace("copys", "copies") + " of this job make about " + k * n + " lines of text. That is too much for the lab. Make the dose test of a smaller part with the same distances and speed.");
    dose = barDose(M, ctx.lesson ? null : ctx.calibration);
    // one part, seen from where its copy starts, and the bars below it
    place7 = layout(a, n); lo = a.box.lo; hi = a.box.hi; cx = place7.cx; top = place7.top; mk = place7.mk; own = place7.own; gap = place7.gap; px = place7.px; py = place7.py; cols = place7.cols;
    if (place7.span > STAGE_RANGE) return refuse(name, "The copies would reach over " + num(Math.round(place7.span / 100) / 10) + " mm, because the job itself moves the stage so far. The stage of the machine moves 100 mm by 100 mm.");
    f0 = a.steps.filter(function (s) { return s.o === "find"; })[0];
    first = a.steps.indexOf(f0);
    marks = [];
    for (k = 0; k < n; k++) {
      var f = powers[k] / a.main.power, base = [r3((k % cols) * px), r3(-Math.floor(k / cols) * py)], off = function (to) { return [base[0] + to[0], base[1] + to[1]]; };
      marks.push({ n: k + 1, power: powers[k], speed: a.main.speed });
      steps.push({ o: "stage", to: off(mk) }, { o: "say", text: "copy " + (k + 1) + " of " + n + ": " + plural(k + 1, "bar") + ", LaserPower " + num(powers[k]), message: "copy " + (k + 1) + " of " + n + ", power " + num(powers[k]) + " per cent" }, { o: "find", at: f0.at });
      body = bars(k + 1, cx - mk[0], top - mk[1], B, dose);
      Array.prototype.push.apply(steps, body);
      Array.prototype.push.apply(expected, asExposures([{ o: "stage", to: off(mk) }].concat(body)));
      if (own) steps.push({ o: "stage", to: off([0, 0]) });
      a.steps.forEach(function (s, i) {
        if (i === first && !own) return;                        // the glass was found here a moment ago, for the bars
        steps.push(s.o === "stage" ? { o: "stage", to: off(s.to) } : isExposure(s) ? Object.assign({}, s, { w: typeof s.w === "number" ? s.w * f : s.w.map(function (w) { return w * f; }) }) : s);
      });
      a.list.forEach(function (e) {
        expected.push({ p: e.p.map(function (p) { return [p[0] + base[0], p[1] + base[1], p[2]]; }), w: typeof e.w === "number" ? e.w * f : e.w.map(function (w) { return w * f; }), v: e.v, ms: e.ms, s: off(e.s) });
      });
    }
    // (settings that the job changes on its way start again with every copy)
    steps = tidy(withSettings(steps, a.steps, n));
    values = findValues(steps, a.turned, a.jobTurned === a.turned);
    if (values.out) return refuse(name, "The part does not fit into the 300 µm of the piezo.");
    cfg = { turned: a.turned, invertZ: o.invertZ, piezo: false, finds: values.values, head: o.head, job: a.steps };
    o = Object.assign({}, o, { lesson: ctx.lesson }); a.o.lesson = ctx.lesson;
    window7 = ctx.lesson ? null : ownWindow(ctx.calibration, M, a.main.speed); off7 = outside(powers, window7);
    var out = make("series", steps, expected, cfg, M, o, name, function (size, box, bodyText) {
      return ["Dose test: " + baseName(ctx, o) + ", " + plural(n, "copy").replace("copys", "copies") + ". Made by " + FROM + " (export " + VERSION + ", interpreter " + GWL.version + ")."].concat(NOT_TRIED, machineRemarks(M, o.invertZ, cfg, ctx.calibration, ctx.lesson),
        ["COUNT THE BARS beside a copy: they say which one it is. Do not go by the place: the camera view may be turned.", "Bars and LaserPower" + (a.main.speed ? " (ScanSpeed " + num(a.main.speed) + ")" : "") + ": " + marks.map(function (m) { return m.n + " = " + num(m.power); }).join(", ") + ".",
          severalPowers(a.list, a.main) ? "The job has several powers. The number is that of its main power (" + num(a.main.power) + " in the job); all others go up and down by the same factor. When you have chosen a copy, divide its number by " + num(a.main.power) + " and multiply every power of the job by the result." : "Everything else is the same in every copy.",
          off7.weak.length ? which(off7.weak) + (off7.weak.length > 1 ? " lie" : " lies") + " below the power from which a single line hardens by the numbers of the writer (" + num(Math.round(window7.threshold * 10) / 10) + " at this speed)." : "",
          off7.strong.length ? which(off7.strong) + (off7.strong.length > 1 ? " lie" : " lies") + " above the power at which the writer's machine burns the resist (" + num(window7.damage) + ")." : "",
          cut.length ? "Left out, because a power would go above 100: " + cut.map(num).join(", ") + "." : "", "The bars are written with LaserPower " + num(dose.power) + " and ScanSpeed " + num(dose.speed) + ".",
          "From copy to copy: " + num(px) + " um along x" + (n > cols ? ", " + num(py) + " um along y after " + cols + " copies" : "") + ". The copies stand " + num(gap) + " um apart. One part: " + [0, 1, 2].map(function (q) { return num(hi[q] - lo[q]); }).join(" x ") + " um. All together: " + size.map(num).join(" x ") + " um.",
          "If the copies lie on one another in the preview, read the MoveStage lines instead.",
          "@LINES@ lines, " + plural(bodyText.points, "point") + ". Time by the model of the lab: about @TIME@.",
          lineCount(a.steps) * n > LONG_LINES ? "This is a very long file: the longest public text job that we could open has about 270000 lines." : "",
          "Take the same substrate, resist and objective as for the print. Take a power between the first copy that stands and the first one with bubbles."].filter(Boolean), jobRemarks(ctx, a), openRemark(ctx, a, opts, "series"), before(cfg));
    }, { copies: n, marks: marks });
    if (out.ok) { out.powers = powers; out.left = cut; out.pitch = [px, py]; out.part = [0, 1, 2].map(function (q) { return Math.round((hi[q] - lo[q]) * 1000) / 1000; }); }
    return out;
  }
  // the values that PiezoSettlingTime, GalvoAcceleration and StageVelocity have when the job begins to write, again before each further copy
  function withSettings(steps, job, n) {
    var start = {}, i, changed = false, out = [], begun = false, k;
    for (i = 0; i < job.length; i++) { if (isExposure(job[i])) begun = true; if (job[i].o === "set") { if (begun) changed = true; else start[job[i].name] = job[i].value; } }
    if (!changed || n < 2) return steps;
    for (i = 0; i < steps.length; i++) { out.push(steps[i]); if (steps[i].o === "say") for (k in KEEP) out.push({ o: "set", name: k, value: start[k] !== undefined ? start[k] : k === "PiezoSettlingTime" ? 10 : k === "StageVelocity" ? 200 : 1 }); }
    return out;
  }

  /* ------------------------------------------------------------------ X4: the power ladder --- */
  /* Each step: three single lines beside each other, at three heights (one layer below the glass, on it, one layer above it), because
     nobody can promise that the finder puts the glass exactly at zero. A step counts as standing when one of the three is
     there. One row for each speed, each with its own place of the stage; the row number stands as long bars at its first step. */
  function ladder(opts) {
    var M = machineOf(opts || {}), o = options(M, opts, null), name = fileName(M, o, "power_ladder_" + M.objective.replace("63x-dill", "63x") + "_" + M.resist, "");
    var from = +o.from, to = +o.to, step = +o.step, speeds = (Array.isArray(o.speeds) ? o.speeds : [o.speeds]).map(Number).filter(function (v, i, all) { return v > 0 && isFinite(v) && all.indexOf(v) === i; }), B = barSize(M), s = B.s, powers = [], p, k, r, steps = [], marks = [], dose, values, cfg, pitch = 8 * s, len = 30 * s, x, y0, rows, rowPitch, ref = M.stuff.referenceSpeed;
    // a finer second ladder gets a name of its own
    if (from !== 10 || to !== 100 || step !== 5) name = fileName(M, o, "power_ladder_" + M.objective.replace("63x-dill", "63x") + "_" + M.resist, "_" + [from, to].map(function (v) { return num(v).replace(".", "p"); }).join("-"));
    if ((k = headTrouble(o, M))) return refuse(name, k.title + ". " + k.text);
    if (!(from > 0) || !(to <= 100) || !(step > 0) || !(to >= from)) return refuse(name, "The powers go from a number above 0 up to at most 100, in steps above 0.");
    for (k = 0; k < 1000 && (p = Math.round((from + k * step) * 1000) / 1000) <= to + 1e-9; k++) powers.push(p);
    if (powers.length > 20) return refuse(name, "That makes " + powers.length + " steps. At most 20 fit into the field of the objective: take a larger step.");
    if (!speeds.length) return refuse(name, "Choose at least one scan speed.");
    if (speeds.length > 5) return refuse(name, "At most 5 speeds.");
    dose = barDose(M, o.calibration);
    rows = barRows(powers.length, B); y0 = (rows + 5 * s) / 2 - len / 2;           // the lines from y0 to y0 + len, the bars below them; the row is centred on the axis
    rowPitch = up(len + rows + 5 * s + 30 * s, 10);
    speeds.forEach(function (v, i) {
      steps.push({ o: "stage", to: [0, -i * rowPitch] }, { o: "say", text: "row " + (i + 1) + " of " + speeds.length + ": ScanSpeed " + num(v), message: "row " + (i + 1) + " of " + speeds.length + ", speed " + num(v) }, { o: "find", at: null });
      // first everything that is to be counted, then the lines from low to high power: bubbles at the top end come last
      for (r = 0; r <= i; r++) for (k = -1; k <= 1; k++) for (p = -1; p <= 1; p += 2) { x = -(powers.length - 1) / 2 * pitch - 6 * s; steps.push({ o: "line", p: [[x - 8 * s, y0 + len / 2 - r * 3 * s + p * B.hatch / 2, k * B.layer], [x, y0 + len / 2 - r * 3 * s + p * B.hatch / 2, k * B.layer]], w: dose.power, v: dose.speed }); }
      powers.forEach(function (w, q) { Array.prototype.push.apply(steps, ladderBars(q + 1, (q - (powers.length - 1) / 2) * pitch, y0 - 5 * s, B, dose)); });
      powers.forEach(function (w, q) {
        x = (q - (powers.length - 1) / 2) * pitch;
        for (k = -1; k <= 1; k++) steps.push({ o: "line", p: [[x + 2 * s * k, y0, k * B.layer], [x + 2 * s * k, y0 + len, k * B.layer]], w: w, v: v });
        marks.push({ n: q + 1, power: w, speed: v, row: i + 1 });
      });
    });
    steps = tidy(steps);
    if (steps.some(function (q) { return q.o === "line" && q.p.some(function (g) { return Math.hypot(g[0], g[1]) > M.field; }); })) return refuse(name, "The ladder does not fit into the field of the objective: take fewer steps.");
    values = findValues(steps, o.invertZ !== M.native, false);
    cfg = { turned: o.invertZ !== M.native, invertZ: o.invertZ, piezo: false, finds: values.values, head: o.head, job: [] };
    return make("ladder", steps, asExposures(steps), cfg, M, o, name, function (size, box, body) {
      var R = speeds.indexOf(ref) + 1;
      return ["Power ladder: single lines on the glass at rising power. Made by " + FROM + " (export " + VERSION + ", interpreter " + GWL.version + ")."].concat(NOT_TRIED, ["This test is our own; no public manual describes it."],
        machineRemarks(M, o.invertZ, cfg, null, null).filter(function (t) { return !/^Laser powers/.test(t); }),
        ["What it writes: " + plural(speeds.length, "row") + ", one for each ScanSpeed. The long bars beside step 1 count the row: " + speeds.map(function (v, i) { return (i + 1) + " = " + num(v) + " um/s"; }).join(", ") + ".",
          "A row has " + plural(powers.length, "step") + ". A step is three single lines side by side, " + num(len) + " um long, focused " + num(B.layer) + " um inside the glass, on it, and " + num(B.layer) + " um above it. The short bars below a step count it, five in a row.",
          "Steps and LaserPower: " + powers.map(function (w, i) { return (i + 1) + " = " + num(w); }).join(", ") + ".",
          "How to read it, after development" + (R ? ", in row " + R + " (ScanSpeed " + num(ref) + ")" : "") + ":",
          "1. the lowest step at which at least one of its three lines still stands along its whole length: its power is the first number of the calibration box (a single line hardens from).",
          "2. the highest step whose lines are still clean, without bubbles or burnt places: its power is the second number (burns above). When even the last step is clean, leave that field empty.",
          "For a finer number save a second ladder, from a little below to a little above it, in steps of 1.",
          R ? "The other rows only show what another speed does. The box asks for ScanSpeed " + num(ref) + "." : "NOTE: the calibration box asks for ScanSpeed " + num(ref) + ", and this ladder has no such row.",
          "The file counts on finding the glass to about " + (M.wide ? "1.5" : "0.5") + " um. When the machine finds it further off, the first number comes out too high (by the model of the lab). Bars that are missing or half washed away are a sign of it: do not type numbers from such a ladder, print it again.",
          "A row takes only a few seconds, so you cannot stop inside it. Look at the resist after each row, and press Abort when bubbles stay.",
          "The bars are written with LaserPower " + num(dose.power) + " and ScanSpeed " + num(dose.speed) + ".",
          "Size: " + size.map(num).join(" x ") + " um. @LINES@ lines, " + plural(body.points, "point") + ". Time by the model of the lab: about @TIME@.",
          "Take the same substrate, resist and objective as for the print: near silicon or metal less power is needed."], before(cfg));
    }, { copies: speeds.length, marks: marks });
  }
  // like bars(), a little closer: the bars of one step have to stay below it
  function ladderBars(n, cx, top, B, dose) { return bars(n, 0, top, B, dose).map(function (s) { return Object.assign(s, { p: s.p.map(function (p) { return [cx + p[0] * 0.6, p[1], p[2]]; }) }); }); }

  /* ------------------------------------------------------------------ X1: the script itself --- */
  function script(o) {
    o = o || {};
    var name = safeName(o.name), files = o.files || {}, keys = Object.keys(files), text = crlf(ascii(o.script == null ? "" : o.script)), remarks = [], changed = /[^\x00-\x7f]/.test(String(o.script || "")), M = machineOf(o), i, entries, used = {}, paths, body, bytes, proof, a, b, opt, plain = {};
    keys.forEach(function (k) { if (/[^\x00-\x7f]/.test(files[k])) changed = true; });
    if (changed) remarks.push("Signs that a machine PC may not read became plain ones (for example: u for micro, x for times, - for a long dash). Nothing else was changed.");
    remarks.push("Your script as it stands in the editor. The print file and the dose test are made of it by the lab and checked again; this one is not.");
    if (!keys.length) {
      body = { ok: true, name: name + ".gwl", type: "text/plain", text: text };
    } else {
      // where an include line looks for a file, there it goes in the .zip; a path of another PC, or none at all: beside the job
      paths = includePaths([o.script].concat(keys.map(function (k) { return files[k]; })));
      entries = [{ name: name + ".gwl", text: text }]; used[(name + ".gwl").toLowerCase()] = 1;
      for (i = 0; i < keys.length; i++) {
        a = zipName(keys[i], paths);
        if (a.moved) remarks.push("The include line of " + a.name + " names a folder of another PC. The file lies beside the job in the .zip: change that line.");
        b = a.name; if (used[b.toLowerCase()]) { b = b.replace(/(\.[^.\/]*)?$/, "_" + (i + 2) + "$1"); remarks.push("Two files had the same name; one is now " + b + "."); }
        used[b.toLowerCase()] = 1; entries.push({ name: b, text: crlf(ascii(files[keys[i]])) });
      }
      remarks.push("Unpack the .zip into one folder. Load " + name + ".gwl: it includes the other " + (keys.length === 1 ? "file" : keys.length + " files") + ".");
      bytes = zip(entries, o.date);
      body = { ok: true, name: name + ".zip", type: "application/zip", bytes: bytes, entries: entries.map(function (e) { return e.name; }) };
      entries.forEach(function (e, n) { if (n) plain[e.name] = e.text; });
    }
    // the proof: the saved text writes what the text of the editor writes (a letter that became a plain one changes a WriteText)
    try {
      opt = { machine: { configuration: M.config }, lenient: true };
      a = GWL.run(o.script, Object.assign({ files: files }, opt)); b = GWL.run(text, Object.assign({ files: plain }, opt));
      proof = sameList(exposures(a.events), exposures(b.events));
      if (!proof.same) remarks.push("A sign inside a WriteText became a plain one, so that text is written differently.");
    } catch (e) { proof = { same: false, worst: null, exposures: 0 }; a = null; }
    body.stats = { lines: text.split("\r\n").length - 1, points: a ? a.stats.points : 0, size: [0, 0, 0], seconds: 0, copies: 1, bytes: bytes ? bytes.length : text.length };
    if (a) { i = boxOf(exposures(a.events)); if (i.lo[0] !== Infinity) body.stats.size = [0, 1, 2].map(function (k) { return Math.round((i.hi[k] - i.lo[k]) * 1000) / 1000; }); }
    body.remarks = remarks; body.marks = []; body.proof = proof; body.kind = "script";
    return body;
  }
  function sameList(x, y) {
    var same = x.length === y.length, worst = 0, i, j;
    for (i = 0; same && i < x.length; i++) {
      if (x[i].p.length !== y[i].p.length || x[i].v !== y[i].v || x[i].ms !== y[i].ms) { same = false; break; }
      for (j = 0; j < x[i].p.length; j++) { worst = Math.max(worst, Math.hypot(x[i].p[j][0] - y[i].p[j][0], x[i].p[j][1] - y[i].p[j][1], x[i].p[j][2] - y[i].p[j][2])); if (at(x[i].w, j) !== at(y[i].w, j)) same = false; }
    }
    return { same: same && worst <= TOLERANCE, worst: Math.round(worst * 1e5) / 100, exposures: x.length };
  }
  function includePaths(texts) {
    var out = [];
    texts.forEach(function (t) { String(t == null ? "" : t).split(/\r\n?|\n/).forEach(function (l) { var m = /^\s*include\s+"?([^"%]+?)"?\s*(?:%.*)?$/i.exec(l); if (m) out.push(m[1].trim()); }); });
    return out;
  }
  function leaf(p) { p = String(p).replace(/\\/g, "/"); return p.slice(p.lastIndexOf("/") + 1); }
  function zipName(key, paths) {
    var norm = function (p) { return String(p).replace(/\\/g, "/").replace(/^\.\//, "").replace(/\/+/g, "/"); }, want = norm(key), hit = null, i;
    for (i = 0; i < paths.length && !hit; i++) if (norm(paths[i]).toLowerCase() === want.toLowerCase()) hit = norm(paths[i]);
    for (i = 0; i < paths.length && !hit; i++) if (leaf(paths[i]).toLowerCase() === leaf(want).toLowerCase()) hit = norm(paths[i]);
    hit = hit || want;
    if (/^[A-Za-z]:|^\/|(^|\/)\.\.(\/|$)/.test(hit)) return { name: ascii(leaf(hit)).replace(/[<>:"|?*]/g, "_") || "file.gwl", moved: true };
    return { name: ascii(hit).replace(/[<>:"|?*]/g, "_") || "file.gwl", moved: false };
  }
  /* a .zip that only stores (no packing): for every file a local header and its bytes, then the list of all files */
  var CRC = (function () { var t = [], n, c, k; for (n = 0; n < 256; n++) { c = n; for (k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  function crc32(b) { var c = 0xFFFFFFFF, i; for (i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
  function zip(entries, date) {
    var d = date || new Date(), time = d.getHours() << 11 | d.getMinutes() << 5 | d.getSeconds() >> 1, day = Math.max(0, d.getFullYear() - 1980) << 9 | (d.getMonth() + 1) << 5 | d.getDate(), out = [], list = [], start = 0, total = 0, size, all, pos = 0;
    function le(a, v, n) { for (var i = 0; i < n; i++) { a.push(v & 255); v = v >>> 8; } }
    function raw(s) { var b = new Uint8Array(s.length), i; for (i = 0; i < s.length; i++) b[i] = s.charCodeAt(i) & 127; return b; }
    function put(b) { out.push(b); total += b.length; }
    entries.forEach(function (e) {
      var data = raw(e.text), nm = raw(e.name), crc = crc32(data), h = [], c = [], common = [];
      le(common, 20, 2); le(common, 0, 2); le(common, 0, 2); le(common, time, 2); le(common, day, 2); le(common, crc, 4); le(common, data.length, 4); le(common, data.length, 4); le(common, nm.length, 2); le(common, 0, 2);
      le(h, 0x04034b50, 4); h = h.concat(common);
      le(c, 0x02014b50, 4); le(c, 20, 2); c = c.concat(common); le(c, 0, 2); le(c, 0, 2); le(c, 0, 2); le(c, 0, 4); le(c, total, 4);
      list.push(new Uint8Array(c), nm); put(new Uint8Array(h)); put(nm); put(data);
    });
    start = total; list.forEach(put); size = total - start;
    all = []; le(all, 0x06054b50, 4); le(all, 0, 2); le(all, 0, 2); le(all, entries.length, 2); le(all, entries.length, 2); le(all, size, 4); le(all, start, 4); le(all, 0, 2); put(new Uint8Array(all));
    all = new Uint8Array(total); out.forEach(function (b) { all.set(b, pos); pos += b.length; });
    return all;
  }

  /* ------------------------------------------------------------------ the checks before the save --- */
  /* Nothing is left of the job after development. In a lesson, with the visitor's own two numbers, or when all of it lies in the
     glass, that stops the print file. In free play without numbers it rests on teaching values alone: a job that prints every week on a machine may
     fail in the lab, so there it is a question. */
  function nothing(ctx, a) {
    var sunk = a.box.hi[2] < -0.05, own = !ctx.lesson && !!calNumbers(ctx.calibration, a.M), stop = !!ctx.lesson || own || sunk;
    return { level: stop ? "stop" : "look", title: "Nothing stays on the glass", text: sunk ? "All lines are centred inside the glass, where nothing hardens. Read the print report first: write the lines higher, or take a smaller FindInterfaceAt value." :
      "In the lab no part of this job is left after development" + (own ? ", judged with your two numbers. Read the print report first. You can still make the dose test." : ctx.lesson ? ", so a print file makes no sense yet. Read the print report first. You can still make the dose test." :
        ". That is judged with teaching values. When this job has printed on your machine, type your own two numbers into the calibration box. Else read the print report first.") };
  }
  function check(ctx, opts) {
    ctx = ctx || {};
    var a = study(ctx, opts), M = a.M, o = a.o, out = a.stops.slice(), r = ctx.result || { problems: [] }, j = ctx.job, v = lostOnTheGlass(ctx.report), seen = {}, q, names, t, pair = PAIRS[M.resist], P = r.problems || [];
    function say(level, id, title, text, where) { var it = Object.assign({ id: id, level: level, title: title, text: text }, where || { line: null, file: null }); out.push(it); return it; }
    function code(c) { return P.filter(function (p) { return p.code === c; }); }
    function spot(p) { return p ? { line: p.line || null, file: p.file == null ? null : p.file, mainLine: p.mainLine || null } : null; }
    if (!a.list) return out;
    // what the lab found
    if (v === "nothing") { t = nothing(ctx, a); t = say(t.level, "nothing", t.title, t.text); if (t.level === "stop") t.only = "print"; }
    else if (v === "part") say("look", "part", "Only a part of the print stays", "In the lab some of it washes away. The print report says which lines, and why.");
    q = code("unknown-command-skipped").concat(code("not-simulated")); names = [];
    q.forEach(function (p) { var n = p.command || "line " + p.line; if (names.indexOf(n) < 0) names.push(n); });
    // (what the pasted header sets as well stands in the files, with the value of that header)
    t = o.head ? names.filter(function (n) { return o.head.settings.some(function (g) { return g.name.toLowerCase() === String(n).toLowerCase(); }); }) : [];
    if (t.length) { names = names.filter(function (n) { return t.indexOf(n) < 0; }); q = q.filter(function (p) { return t.indexOf(p.command || "line " + p.line) < 0; }); }
    if (names.length) say("look", "skipped", "Lines that the lab does not use", "They are not in the print file: " + names.slice(0, 8).join(", ") + (names.length > 8 ? " and " + (names.length - 8) + " more" : "") + ". When your machine needs one of them, save your script.", spot(q[0]));
    q = code("points-without-write").concat(code("single-point"));
    if (q.length) say("look", "no-line", "Points that write nothing", q[0].message + " They are not in the print file.", spot(q[0]));
    // the glass
    if (a.notes.added) say("look", "no-interface", "The job never looks for the glass", "The files add FindInterfaceAt, because the lab takes z = 0 as the surface. Write FindInterfaceAt into your job.");
    t = moveWithoutFind(a.steps);
    if (t) say("look", "stage-interface", "A stage move without FindInterfaceAt", "Real glass is a little tilted. Look for it again after every stage move.", lineOf(t));
    if (has("deep") || has("drive")) { /* (the stop says it) */ }
    else if (a.box.hi[2] < -0.05) say("look", "start", "All lines are centred in the glass", "Even the highest one is centred " + depth(a.box.hi[2], "the glass") + ". Only what stands above the glass is printed.");
    else if (a.box.lo[2] > -0.05) say("look", "start", "The part starts on the glass, not in it", startText(a));
    else if (a.box.lo[2] < -DEEP_START) say("look", "start", "The part starts deep in the glass", "The lowest line is centred " + depth(a.box.lo[2], "the glass") + ". Public jobs start about 0.5 µm inside it. Is that what you want?");
    else say("fine", "start", "The part starts in the glass", "The lowest line is centred " + depth(a.box.lo[2], "the glass") + ".");
    if (a.bare) say("look", "no-invert", M.oil ? "Dip-in or oil?" : "The job does not say InvertZAxis", M.oil ? "Your job has no InvertZAxis line. The lab reads it as a job for oil immersion, and the files are made for that (InvertZAxis 0). For a dip-in machine they are wrong: write InvertZAxis 1 at the top of the job, run it, and look at the picture again." :
      "Without that line a machine takes what its own button says. The lab reads the job as InvertZAxis 0: a larger z leads into the glass. The files say InvertZAxis " + o.invertZ + " and give the part that the picture here shows. When your z is meant to go up from the glass, write InvertZAxis 1 at the top of the job and run it again.");
    // place and height
    if (!has("field") && a.outside) say("look", "field", "Outside the good field of the objective", "A point lies " + Math.round(a.reach) + " µm from the axis. This objective writes well up to about " + M.field + " µm. The mirrors go farther, but the light gets weaker and the focus less sharp. Make the part smaller, split it with stage moves, or look at its edge in the dose test.", lineOf(a.outside));
    else if (!has("field")) say("fine", "field", a.piezo ? "Inside the piezo" : "Inside the field of the objective", a.piezo ? "x and y stay between 0 and 300 µm." : "The farthest point is " + num(Math.round(a.reach * 10) / 10) + " µm from the axis; this objective writes well up to about " + M.field + " µm.");
    if (!has("tall")) {
      if (a.turned && !M.oil && a.find > NEAR_FIND && !has("find-lens")) say("look", "find-lens", "FindInterfaceAt " + num(a.find) + " with InvertZAxis " + o.invertZ, "With this setting z counts down from the glass, and no z may lie below 0: so the glass gets the z " + num(a.find) + ". " + nearer(a.find, M) + " The first time, watch it with the hand on Abort.");
      else if (!has("find-lens") && !has("deep") && a.find > HIGH_FIND) say("look", "find-high", "A large FindInterfaceAt value", "The files have FindInterfaceAt " + num(a.find) + ". The largest value that we can quote from a public job is " + SEEN_FIND + ". Check it on your machine.");
      if (a.box.hi[2] > CLEAR && !M.oil) say("look", "high-part", "A part higher than 300 µm", "It is " + num(a.box.hi[2]) + " µm high. Print nothing beside it afterwards: the lens could touch it. No dose test is made of it.");
      else if (!has("distance")) say("fine", "height", "The height fits", "The highest line is centred " + depth(a.box.hi[2], "the glass") + "; the piezo moves 300 µm.");
    }
    // power and speed
    if (!has("power")) {
      if (j && j.counts && j.counts.under > 0 && v !== "nothing") say("look", "weak", "Some lines are too weak", plural(j.counts.under, "piece") + " of a line stay" + (j.counts.under === 1 ? "s" : "") + " below the threshold in the lab. " + (ctx.calibration && !ctx.lesson ? "That is judged with your numbers." : "That is judged with teaching values."));
      if (j && j.counts && j.counts.over > 0) say("look", "strong", "Some lines are too strong", plural(j.counts.over, "piece") + " of a line " + (j.counts.over === 1 ? "is" : "are") + " above the damage limit in the lab: bubbles, burnt resist.");
      if (!(j && j.counts && (j.counts.over > 0 || j.counts.under > 0))) say("fine", "power", "The powers are on the scale", powersText(a.list) + ".");
    }
    q = a.list.filter(function (e) { return e.v > FAST; })[0];
    if (q) say("look", "speed", "Very fast", "ScanSpeed " + num(q.v) + ". One paper with the 25x objective names 100000 µm/s as the recommended maximum; the maker's data sheet says 100000 to 625000, depending on the objective.", lineOf(q));
    else if (!M.wide && (q = a.list.filter(function (e) { return e.v > FAST63; })[0])) say("look", "speed", "Fast for a 63x objective", "ScanSpeed " + num(q.v) + ". Most published 63x jobs use 3000 to 20000 µm/s. Short lines may not reach a high speed (our guess).", lineOf(q));
    if (a.piezo && (q = a.list.filter(function (e) { return e.v > 200; })[0])) say("look", "piezo-speed", "Fast for the piezo", "ScanSpeed " + num(q.v) + " in PiezoScanMode. Public jobs use 100 to 200 µm/s there.", lineOf(q));
    if (!a.piezo && (q = a.steps.filter(function (s) { if (s.o !== "line") return false; var h = lowHigh(s); return h[1] - h[0] > 0.02; })[0])) say("look", "z-stroke", "A line that climbs", "In GalvoScanMode the mirrors move x and y, and the slower piezo moves z. A slanted or upright line may come out bent or thick, although the lab draws it perfect. Build it from flat layers, or test it first.", lineOf(q));
    if (a.steps.some(function (s) { return s.o === "line" && typeof s.w !== "number"; })) say("look", "four", "The power changes along a line", "The files use the fourth column for that. Whether every machine changes the power evenly between two points is not public.", lineOf(a.steps.filter(function (s) { return s.o === "line" && typeof s.w !== "number"; })[0]));
    // the machine
    if (pair && M.objective.indexOf(pair.lens) === 0) say("look", "glass", "The right glass", M.oil ? "Oil immersion writes through the glass: public guides use a cover glass 0.17 mm thick." : "With " + M.stuff.name + " and this objective the machine finds the surface on " + pair.glass + ". On other glass it may fail.");
    else if (pair) say("look", "pair", "Resist and objective do not belong together", M.stuff.name + " is made for the " + pair.lens + " objective. Ask whether your machine has this combination.");
    t = o.head && o.head.invertZ !== null;
    if (a.turned) say("look", "z-setting", "InvertZAxis " + o.invertZ + (M.oil ? " with oil immersion" : " on a dip-in objective" + (t ? " (was that an oil job?)" : "")), (t ? "The header you pasted says " + o.invertZ + ". " : "") +
      (M.oil ? "The public guides say " + M.native + "." : "The public guides use 0 for oil immersion and 1 for dip-in. " + (t ? "Did that job print with oil? Then choose the oil objective in the lab" : "Take 0 only when a dip-in job that printed well on your machine has it in its header. When that job printed with oil, choose the oil objective in the lab") + ": on an oil machine these files would print into the glass.") + (M.oil && !t ? " Take " + o.invertZ + " only when a job that printed well on your machine has it in its header." : "") + " With this value z counts down from the glass, and x turns with it." +
      (a.steps.some(function (s) { return s.o === "stage" && (s.to[0] || s.to[1]); }) ? " The job moves the stage: which way MoveStageX goes with this setting is our reading of one public program." : "") + (a.steps.some(function (s) { return s.o === "drive"; }) ? " The job steps the z-drive: with a wrong sign the lens goes towards the glass. Look at the first steps with the hand on Abort." : ""));
    if (belowZero(a) && !has("tall")) say("look", "own-z", a.ownZ[0] < 0 ? "The job counts z below 0" : "The job counts z above 300", "Its z go from " + num(a.ownZ[0]) + " to " + num(a.ownZ[1]) + " µm. The piezo of the machine goes from 0 to 300, and public tools refuse what lies outside. The print file moves z and FindInterfaceAt together, so the part stays the same. Your script does not: it is saved as it stands.");
    if (o.head) { t = headerSays(o.head, a.piezo); say(t.changed.length || t.missed.length ? "look" : "fine", "header", "The header of your own job", "The files begin with its settings: " + t.taken.join(", ") + "." + (t.changed.length ? " Changed: " + t.changed.join(", ") + "." : "") + (t.missed.length ? " Not taken over: " + t.missed.join(", ") + "." : ""));
      if ((q = paceOf(o.head, a.piezo)).length) say("look", "header-piezo", "Settings of the piezo that the lab does not work out", q.join(", ") + " stand" + (q.length > 1 ? "" : "s") + " in the pasted header and in the files. In PiezoScanMode " + (q.length > 1 ? "they set" : "that sets") + " how the piezo goes along a line, or how much light its ends get. The lab does not show it: compare with the job the header comes from."); }
    // the stage: far moves, and the dose test, which repeats them
    if (!has("stage-range")) {
      if (a.far > STAGE_FAR) say("look", "stage-far", "The stage moves far", "Up to " + num(Math.round(a.far / 100) / 10) + " mm from where the job starts. Is there still your sample under the lens? It stands only about " + M.lens.workingDistance + " µm from the focus, and the edge of a sample or of its holder is higher (our own rule).", lineOf(nextLine(a.steps, stageReach(a.steps).at)));
      t = !a.piezo && a.main.power > 0 ? powersOf(ctx, a).list.length : 0;
      if (t > 1 && t <= 20 && (q = layout(a, t).span) > STAGE_FAR) say(q > STAGE_RANGE ? "stop" : "look", "series-far", "The dose test reaches far", "Its " + t + " copies spread over " + num(Math.round(q / 100) / 10) + " mm, because the job itself " + (a.far > 0 ? "moves the stage" : "is large") + ". " + (q > STAGE_RANGE ? "The stage of the machine moves 100 mm by 100 mm." : "Is your sample that large?")).only = "series";
    }
    // settings that are copied from the job
    q = (o.head ? o.head.settings.filter(function (s) { return KEEP[s.name]; }) : a.steps.filter(function (s) { return s.o === "set"; })).filter(function (s) { return (s.name === "GalvoAcceleration" ? s.value < 0.1 || s.value > (M.wide ? 10 : 2) : s.name === "StageVelocity" ? s.value > 20000 || s.value <= 0 : s.value < 5 || a.piezo && s.value < 100); });
    if (q.length) say("look", "settings", "Unusual settings of the machine", (o.head ? "The pasted header sets " : "The job sets ") + q.map(function (s) { return s.name + " " + num(s.value); }).filter(function (t, i, all) { return all.indexOf(t) === i; }).slice(0, 5).join(", ") + ", and the files keep it. Public guides and jobs: GalvoAcceleration " + (M.wide ? "1 to 10 (25x)" : "0.5 to 2 (63x)") + ", StageVelocity 20 to 20000, PiezoSettlingTime " + (a.piezo ? "100 to 500 for the piezo." : "5 to 20 in GalvoScanMode."));
    if (code("stagegoto-origin").length) say("look", "stage-goto", "A move to a fixed place of the stage", "The print file moves from where you start the job, not to a fixed place of the sample.", spot(code("stagegoto-origin")[0]));
    // length
    t = lineCount(a.steps);
    if (t > LONG_LINES || t * 18 > LONG_BYTES) say("look", "long", "A very long file", "About " + t + " lines. The longest public text job that we could open has about 270000.");
    if (j && j.duration > LONG_TIME) say("look", "time", "A long print", "About " + timeText(j.duration) + " by the model.");
    // the copies of the dose test against the two numbers of the visitor
    q = ctx.lesson ? null : calNumbers(ctx.calibration, M);
    if (q && q.threshold && q.damage && q.damage <= q.threshold) say("look", "numbers", "Your two numbers do not fit together", "A line hardens from " + num(q.threshold) + " % and burns above " + num(q.damage) + " %: the second has to be the larger one. The dose test does not use them.");
    else if (q && (q = ownWindow(ctx.calibration, M, a.main.speed))) {
      t = outside(powersOf(ctx, a).list, q);
      if (t.strong.length || t.weak.length) say("look", "series-powers", "Copies outside your two numbers", (t.weak.length ? which(t.weak) + " of the dose test: too weak by your number (a line hardens from " + num(Math.round(q.threshold * 10) / 10) + " % at this speed). " : "") + (t.strong.length ? which(t.strong) + " of the dose test: too strong by your number (burns above " + num(q.damage) + " %)." : "")).only = "series";
    }
    // the numbers of the machine
    if (ctx.lesson) say("look", "calibration", "Teaching values", "The powers of a lesson are not those of your machine. Print the power ladder first, then the dose test of this job.");
    else if (!calNumbers(ctx.calibration, M)) say("look", "calibration", "No numbers of your machine yet", "The lab judges this job with teaching values. Print the power ladder first and type the two numbers into the calibration box.");
    else say("fine", "calibration", "Judged with your numbers", "The job was judged with the two numbers of your calibration.");
    return out.sort(function (x, y) { return RANK[x.level] - RANK[y.level]; });
    function has(id) { if (!seen.done) { seen.done = 1; a.stops.forEach(function (s) { seen[s.id] = 1; }); } return !!seen[id]; }
  }
  /* A part that starts on the glass holds badly. Sinking it by half a micrometre helps a part of several layers; of a thin one nothing would be
     left, so that one gets a layer more below it. The numbers are for the FindInterfaceAt value that the job has. */
  function startText(a) {
    var B = barSize(a.M), f = a.steps.filter(function (s) { return s.o === "find"; })[0], at = f && f.at !== null ? f.at : 0, every = a.steps.filter(function (s) { return s.o === "find"; }).length > 1 ? " in every FindInterfaceAt line" : "", t;
    t = "The lowest line is centred " + depth(a.box.lo[2], "the glass") + ". Public jobs start about 0.5 µm inside it, so that the part holds well. ";
    if (a.jobTurned) return t + "Let your part begin a little deeper: with this z setting a larger z lies deeper.";
    if (a.box.hi[2] - a.box.lo[2] < THIN * B.s) return t + "This part is thin, so do not only sink it: nothing would be left. Give it one more layer below: write FindInterfaceAt " + num(at + B.layer) + every + ", then all lines as now, and the same lines once more with ZOffset " + num(B.layer) + ".";
    return t + "Write FindInterfaceAt " + num(at + 0.5) + every + " and look at the print report again.";
  }
  var RANK = { stop: 0, look: 1, fine: 2 };
  function moveWithoutFind(steps) {
    var moved = false, wrote = false, i, s;
    for (i = 0; i < steps.length; i++) { s = steps[i]; if (s.o === "stage" && wrote) moved = true; else if (s.o === "find") moved = false; else if (isExposure(s)) { if (moved) return s; wrote = true; } }
    return null;
  }

  return { version: VERSION, defaults: defaults, check: check, script: script, print: print, series: series, ladder: ladder, prove: prove, exposures: exposures, ascii: ascii, safeName: safeName, header: header, headerSays: headerSays };
});
