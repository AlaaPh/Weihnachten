/* Two tracks of the print lab: "Build waveguides", nine lessons from a straight core to a hollow block
 * with numbered channels and to cores of a second power, and "Build the infiltration base", five lessons on the parts of the printed
 * base that leads two liquids to different channels. Loaded before lessons.js, which calls it with its
 * helpers and joins the lessons to its own list. Notes: assets/lab/LESSONS.md.
 *
 *   WaveguideLessons(kit) -> { lessons, plan, tools }
 *
 * The checks never read the text of a script. They look at what the simulator computed: they cut the
 * net dose field (1 or more is polymer) into sections, and measure cores, gaps and channels there.
 * So every script that prints the right thing passes. Pure logic, no DOM; runs in node too.
 *
 * Numbers in the texts: those of the simulator come from its model (MODEL.md), those of real samples
 * from the papers named beside them. Sizes marked CHOSEN are teaching values.
 */
(function (root, factory) {
  "use strict";
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.WaveguideLessons = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  return function (kit) {
  var fmt = kit.fmt, M = kit.module;
  var PAPER = "Jörg et al., New J. Phys. 19 (2017), doi 10.1088/1367-2630/aa7c82";

  /* ------------------------------------------------------------ looking into the field --- */

  /* A flat cut through the net dose. at: a point of the plane; u, v: two unit vectors in it;
     ur, vr: [from, to] along them; step: the distance of the samples (µm).
     -> { hard: [piece], empty: [piece], id, n, nu, nv }. A piece: { area (µm²), u, v (its centre), u0, u1, v0, v1
        (its extent), rim (does it touch the edge of the cut?), n }. The glass (z below 0) is a wall. */
  function section(f, at, u, v, ur, vr, step) {
    var nu = Math.max(2, Math.round((ur[1] - ur[0]) / step) + 1), nv = Math.max(2, Math.round((vr[1] - vr[0]) / step) + 1), N = nu * nv;
    var kind = new Uint8Array(N), id = new Int32Array(N), i, j, p = 0, hard = [], empty = [null], stack = [], pieces = [null];
    for (j = 0; j < nv; j++) for (i = 0; i < nu; i++, p++) {
      var a = ur[0] + i * step, b = vr[0] + j * step, z = at[2] + a * u[2] + b * v[2];
      kind[p] = z < -1e-6 ? 2 : f.sample(at[0] + a * u[0] + b * v[0], at[1] + a * u[1] + b * v[1], z) >= 1 ? 1 : 0;
    }
    empty.length = 0;
    for (p = 0; p < N; p++) {
      if (id[p] || kind[p] === 2) continue;
      var k = kind[p], q = { n: pieces.length, cells: 0, area: 0, u: 0, v: 0, u0: Infinity, u1: -Infinity, v0: Infinity, v1: -Infinity, rim: false };
      pieces.push(q); (k ? hard : empty).push(q); id[p] = q.n; stack.push(p);
      while (stack.length) {
        var c = stack.pop(); i = c % nu; j = (c / nu) | 0;
        var x = ur[0] + i * step, y = vr[0] + j * step;
        q.cells++; q.u += x; q.v += y;
        if (x < q.u0) q.u0 = x; if (x > q.u1) q.u1 = x; if (y < q.v0) q.v0 = y; if (y > q.v1) q.v1 = y;
        if (i === 0 || j === 0 || i === nu - 1 || j === nv - 1) q.rim = true;
        if (i > 0 && !id[c - 1] && kind[c - 1] === k) { id[c - 1] = q.n; stack.push(c - 1); }
        if (i < nu - 1 && !id[c + 1] && kind[c + 1] === k) { id[c + 1] = q.n; stack.push(c + 1); }
        if (j > 0 && !id[c - nu] && kind[c - nu] === k) { id[c - nu] = q.n; stack.push(c - nu); }
        if (j < nv - 1 && !id[c + nu] && kind[c + nu] === k) { id[c + nu] = q.n; stack.push(c + nu); }
      }
      q.u /= q.cells; q.v /= q.cells; q.area = q.cells * step * step;
      q.wide = q.u1 - q.u0; q.high = q.v1 - q.v0;
    }
    // specks of one or two samples are the grain of the cut, not pieces of polymer or holes
    var big = function (s) { return s.cells > 2; };
    return { hard: hard.filter(big), empty: empty.filter(big), id: id, nu: nu, nv: nv, step: step, u0: ur[0], v0: vr[0] };
  }

  // every hardened sample of the field, as points: for the direction and the extent of a structure
  function hardPoints(f) {
    var nx = f.dims[0], ny = f.dims[1], nz = f.dims[2], out = [], p = 0;
    for (var k = 0; k < nz; k++) for (var j = 0; j < ny; j++) for (var i = 0; i < nx; i++, p++)
      if (f.data[p] >= 1) out.push([f.box[0][0] + i * f.cell[0], f.box[0][1] + j * f.cell[1], f.box[0][2] + k * f.cell[2]]);
    return out;
  }
  // the long axis of a cloud of points: { centre, dir, from, to } (power iteration on the covariance)
  function longAxis(pts) {
    var c = [0, 0, 0], C = [0, 0, 0, 0, 0, 0, 0, 0, 0], n = pts.length || 1, i, a, b;
    pts.forEach(function (p) { c[0] += p[0] / n; c[1] += p[1] / n; c[2] += p[2] / n; });
    pts.forEach(function (p) { for (a = 0; a < 3; a++) for (b = 0; b < 3; b++) C[3 * a + b] += (p[a] - c[a]) * (p[b] - c[b]); });
    var d = [1, 0.31, 0.17];
    for (i = 0; i < 80; i++) {
      var e = [0, 1, 2].map(function (r) { return C[3 * r] * d[0] + C[3 * r + 1] * d[1] + C[3 * r + 2] * d[2]; }), l = Math.hypot(e[0], e[1], e[2]) || 1;
      d = [e[0] / l, e[1] / l, e[2] / l];
    }
    var lo = Infinity, hi = -Infinity;
    pts.forEach(function (p) { var t = (p[0] - c[0]) * d[0] + (p[1] - c[1]) * d[1] + (p[2] - c[2]) * d[2]; if (t < lo) lo = t; if (t > hi) hi = t; });
    return { centre: c, dir: d, from: lo, to: hi };
  }
  function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
  function unit(a) { var l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }
  // the circle through a cloud of points in the plane (least squares): [x, y, radius]
  function circle(pts) {
    var n = pts.length, mx = 0, my = 0, suu = 0, svv = 0, suv = 0, su = 0, sv = 0, s = 0;
    pts.forEach(function (p) { mx += p[0] / n; my += p[1] / n; });
    pts.forEach(function (p) { var u = p[0] - mx, v = p[1] - my, w = u * u + v * v; suu += u * u; svv += v * v; suv += u * v; su += u * w; sv += v * w; s += w; });
    var det = suu * svv - suv * suv;
    if (!(n > 2) || Math.abs(det) < 1e-9 * (suu + svv) * (suu + svv)) return null;
    var a = (su * svv - sv * suv) / det / 2, b = (sv * suu - su * suv) / det / 2;
    return [mx + a, my + b, Math.sqrt(a * a + b * b + s / n)];
  }
  // smallest and largest, and a short text for the pair
  function Range() { this.lo = Infinity; this.hi = -Infinity; }
  Range.prototype.add = function (v) { if (v < this.lo) this.lo = v; if (v > this.hi) this.hi = v; };
  Range.prototype.text = function (d) { var a = fmt(this.lo, d == null ? 2 : d), b = fmt(this.hi, d == null ? 2 : d); return a === b ? a : a + " to " + b; };
  Range.prototype.any = function () { return this.hi >= this.lo; };     // was anything measured at all?
  Range.prototype.within = function (a, b) { return this.lo >= a - 0.015 && this.hi <= b + 0.015; };   // half a sample of tolerance

  // does a sample of the dose field harden? (kept on the study: every measure asks it)
  function hardens(s) {
    if (s._hardens === undefined) { s._hardens = false; for (var p = 0, d = s.field ? s.field.data : []; p < d.length; p++) if (d[p] >= 1) { s._hardens = true; break; } }
    return s._hardens;
  }
  // is there a print to measure? Where nothing hardens there is no shape, and every measure below is null
  function printed(s) { return !!(s.field && s.dev && s.strokes.length && hardens(s)); }
  // the remark of the first line of a check when there is nothing to measure although lines are written
  function nothing(s) { return s.field && s.dev && s.strokes.length && !hardens(s) ? " (now nothing hardens)" : ""; }
  // the last line of every check: does the developer leave it standing, and is nothing burnt? (says: the line is
  // ticked only where the print report on the same page lets the print stand too, see grade() in lessons.js)
  function stands(s, what) {
    var gone = kit.washedParts(s), burnt = !kit.nothingBurnt(s), some = kit.keeps(s);
    return { ok: some && !gone && !burnt, says: "stays", text: burnt ? "Nothing is over-exposed (now a line is: lower LaserPower)" :
      gone ? what + " stays on the glass (now " + kit.washedWords(s) + " away: something floats in the liquid without a connection to the glass)" : what + " stays on the glass, and nothing is over-exposed" };
  }
  // sections that one closed core must pass: { n, gaps, broken, wide, high }
  function Core() { this.n = 0; this.gaps = 0; this.broken = 0; this.empty = 0; this.wide = new Range(); this.high = new Range(); }
  Core.prototype.add = function (cut, expected) {
    this.n++;
    if (!cut.hard.length) { this.empty++; return; }
    if (cut.empty.some(function (e) { return !e.rim; })) this.gaps++;
    if (cut.hard.length !== (expected || 1)) this.broken++;
    var me = this;
    cut.hard.forEach(function (q) { me.wide.add(q.wide); me.high.add(q.high); });
  };
  Core.prototype.closed = function () { return this.n > 0 && !this.gaps && !this.broken && !this.empty; };
  Core.prototype.why = function () {
    return this.empty ? "the core is interrupted" : this.broken ? "the lines do not join: put them closer together, or give them more power if they are too thin" : this.gaps ? "there are holes between the lines or the layers: put them closer together" : "";
  };

  /* ---- the straight core: cuts across its long axis */
  function straightCore(s) {
    if (!printed(s)) return null;
    var ax = longAxis(hardPoints(s.field)), d = ax.dir, up = Math.abs(d[2]) > 0.7;
    var u = up ? unit(cross([0, 1, 0], d)) : unit(cross([0, 0, 1], d)), v = up ? cross(d, u) : unit(cross(d, u));
    if (!up && v[2] < 0) v = [-v[0], -v[1], -v[2]];
    var L = ax.to - ax.from, core = new Core();
    for (var i = 0; i <= 24; i++) {
      var t = ax.from + 0.25 + (L - 0.5) * i / 24;
      core.add(section(s.field, [ax.centre[0] + t * d[0], ax.centre[1] + t * d[1], ax.centre[2] + t * d[2]], u, v, [-2.4, 2.4], [-2.4, 2.4], 0.03));
    }
    return { length: L, up: up, core: core };
  }

  /* ---- the bend of a coupler: a quarter ring that stands upright on the glass, and the way down behind it
     The structure is looked at from the side: s runs along it from the foot, z up from the glass. The foot is the end that
     rises higher within its first 1.5 µm. -> { flat (true: the core lies on the glass), foot (does it reach the glass?), radius,
     wobble (how far the middle leaves the circle that fits best, from 3 to 87 degrees), core, down (the core of the way down),
     lands (does the way down end on the glass?), length, height } */
  function bend(s) {
    if (!printed(s)) return null;
    var f = s.field, pts = hardPoints(f), g = along(pts), d = g.d, e = g.e, L = g.L, hi = 0, ends = [0, 0], i, turn;
    pts.forEach(function (p) {
      var u = (p[0] - g.o[0]) * d[0] + (p[1] - g.o[1]) * d[1] + L / 2;
      if (p[2] > hi) hi = p[2];
      if (u < 1.5 && p[2] > ends[0]) ends[0] = p[2]; if (u > L - 1.5 && p[2] > ends[1]) ends[1] = p[2];
    });
    if (ends[1] > ends[0]) { d = [-d[0], -d[1]]; e = [-e[0], -e[1]]; }
    var o = [g.o[0] - d[0] * L / 2, g.o[1] - d[1] * L / 2], out = { length: L, height: hi, flat: hi < 2.5, foot: false, radius: NaN, wobble: Infinity, core: new Core(), down: new Core(), lands: false };
    if (out.flat || L < 4) return out;
    // the middle of the foot, at 0.3 µm above the glass
    var foot = section(f, [o[0], o[1], 0.3], [d[0], d[1], 0], [e[0], e[1], 0], [-0.5, 3], [-1.5, 1.5], 0.04).hard[0], c = [(foot ? foot.u : 0.5) + 5, 0.5, 5], way;
    out.foot = !!foot && f.sample(o[0] + foot.u * d[0] + foot.v * e[0], o[1] + foot.u * d[1] + foot.v * e[1], 0.05) >= 1;
    for (turn = 0; turn < 6; turn++) {
      var last = turn === 5, m = last ? 45 : 15, r = new Range();
      way = [];
      for (i = 0; i <= m; i++) {
        var a = (3 + 84 * i / m) * Math.PI / 180, w = [-Math.cos(a) * d[0], -Math.cos(a) * d[1], Math.sin(a)];
        var cut = section(f, [o[0] + c[0] * d[0], o[1] + c[0] * d[1], c[1]], w, [e[0], e[1], 0], [Math.max(0.5, c[2] - 2), c[2] + 2], [-1.5, 1.5], last ? 0.03 : 0.06);
        if (last) out.core.add(cut);
        if (!cut.hard.length) continue;
        var big = cut.hard.reduce(function (p, q) { return p.area > q.area ? p : q; });
        r.add(big.u); way.push([c[0] - Math.cos(a) * big.u, c[1] + Math.sin(a) * big.u]);
      }
      if (last) { out.radius = c[2]; out.wobble = r.any() ? r.hi - r.lo : Infinity; break; }
      c = (way.length > 5 && circle(way)) || c;
      if (!(c[2] < 20)) { out.radius = Infinity; return out; }
    }
    for (var u = c[0] + 0.3; u < L - 0.3; u += 0.4) {
      var q = section(f, [o[0] + u * d[0], o[1] + u * d[1], 0], [e[0], e[1], 0], [0, 0, 1], [-1.5, 1.5], [0, f.box[1][2]], 0.04);
      out.down.add(q);
      if (u + 0.4 >= L - 0.3) out.lands = q.hard.length > 0 && q.hard[0].v0 < 0.1;
    }
    return out;
  }

  /* ---- several cores side by side: cuts across x, y or z, whichever shows the most */
  var AXES = { x: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], y: [[0, 1, 0], [1, 0, 0], [0, 0, 1]], z: [[0, 0, 1], [1, 0, 0], [0, 1, 0]] };
  function cores(s, only) {
    if (!printed(s)) return null;
    var pts = hardPoints(s.field), lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    pts.forEach(function (p) { for (var a = 0; a < 3; a++) { if (p[a] < lo[a]) lo[a] = p[a]; if (p[a] > hi[a]) hi[a] = p[a]; } });
    if (!pts.length) return null;
    function cut(name, t) {
      var A = AXES[name], n = A[0].indexOf(1), iu = A[1].indexOf(1), iv = A[2].indexOf(1), at = [0, 0, 0];
      at[n] = lo[n] + t * (hi[n] - lo[n]);
      return section(s.field, at, A[1], A[2], [lo[iu] - 0.3, hi[iu] + 0.3], [iv === 2 ? 0 : lo[iv] - 0.3, hi[iv] + 0.3], 0.04);
    }
    var name = only || ["x", "y", "z"].map(function (k) { return [k, cut(k, 0.5).hard.length]; }).sort(function (a, b) { return b[1] - a[1]; })[0][0];
    var mid = cut(name, 0.5), n = mid.hard.length, core = new Core(), i, a = AXES[name][0].indexOf(1);
    for (i = 0; i <= 12; i++) { var L = hi[a] - lo[a], q = cut(name, (0.25 + (L - 0.5) * i / 12) / L); core.add(q, n); }
    return { axis: name, count: n, at: mid.hard.map(function (p) { return [p.u, p.v]; }), length: hi[a] - lo[a], core: core };
  }

  /* ---- room for a liquid. A way out counts only where a ball of ROOM µm passes: a slit of 0.1 µm under a block lets
     no developer through. The empty space is laid on a grid of samples s apart, from the glass up to top.
     xr, yr: [from, to]. -> { nx, ny, nz, s, x0, y0, fits: for every sample the ball that fits there (µm across, give or
     take half a sample; 0 in polymer) }. The glass is a wall; beyond the sides and the top the space counts as empty. */
  var ROOM = 0.3;
  function space(f, xr, yr, top, s) {
    var nx = Math.max(2, Math.round((xr[1] - xr[0]) / s) + 1), ny = Math.max(2, Math.round((yr[1] - yr[0]) / s) + 1), nz = Math.max(1, Math.ceil(top / s - 1e-6)), XY = nx * ny;
    var d = new Float32Array(XY * nz), FAR = 1e8, i, j, k, p = 0, m = Math.max(nx, ny, nz + 1);
    for (k = 0; k < nz; k++) for (j = 0; j < ny; j++) for (i = 0; i < nx; i++, p++) d[p] = f.sample(xr[0] + i * s, yr[0] + j * s, (k + 0.5) * s) >= 1 ? 0 : FAR;
    // the squared distance to the nearest polymer sample, counted in samples: one axis after the other, each row with the
    // lower envelope of parabolas (Felzenszwalb and Huttenlocher, Theory of Computing 8 (2012) 415)
    var g = new Float64Array(m), v = new Int32Array(m), z = new Float64Array(m + 1);
    function along(from, step, n, glass) {
      var q, w = 0, t, o = glass ? 1 : 0, c = n + o;
      if (glass) g[0] = 0;                                     // the glass lies one sample below the lowest one
      for (q = 0; q < n; q++) g[q + o] = d[from + q * step];
      v[0] = 0; z[0] = -Infinity; z[1] = Infinity;
      for (q = 1; q < c; q++) {
        t = ((g[q] + q * q) - (g[v[w]] + v[w] * v[w])) / (2 * q - 2 * v[w]);
        while (t <= z[w]) { w--; t = ((g[q] + q * q) - (g[v[w]] + v[w] * v[w])) / (2 * q - 2 * v[w]); }
        w++; v[w] = q; z[w] = t; z[w + 1] = Infinity;
      }
      for (q = o, w = 0; q < c; q++) { while (z[w + 1] < q) w++; d[from + (q - o) * step] = (q - v[w]) * (q - v[w]) + g[v[w]]; }
    }
    for (k = 0; k < nz; k++) for (j = 0; j < ny; j++) along(nx * (j + ny * k), 1, nx, false);
    for (k = 0; k < nz; k++) for (i = 0; i < nx; i++) along(i + XY * k, nx, ny, false);
    for (j = 0; j < ny; j++) for (i = 0; i < nx; i++) along(i + nx * j, XY, nz, true);
    for (p = 0; p < d.length; p++) d[p] = d[p] > 0 ? 2 * Math.sqrt(d[p]) * s - s / 2 : 0;
    return { nx: nx, ny: ny, nz: nz, s: s, x0: xr[0], y0: yr[0], fits: d };
  }
  // where a ball of t µm fits (half a sample of tolerance)
  function roomy(sp, t) { var lim = t - sp.s / 2 - 1e-6, fits = sp.fits, out = new Uint8Array(fits.length); for (var p = 0; p < out.length; p++) if (fits[p] >= lim) out[p] = 1; return out; }
  // the samples of such a set that are joined to the sides of the grid, that is to the outside -> Uint8Array
  function fromOutside(sp, ok) {
    var nx = sp.nx, ny = sp.ny, XY = nx * ny, N = XY * sp.nz, seen = new Uint8Array(N), stack = [], p, i, j, k;
    function push(q) { if (ok[q] && !seen[q]) { seen[q] = 1; stack.push(q); } }
    for (p = 0; p < N; p++) { i = p % nx; j = ((p / nx) | 0) % ny; if (i === 0 || j === 0 || i === nx - 1 || j === ny - 1) push(p); }
    while (stack.length) {
      p = stack.pop(); i = p % nx; j = ((p / nx) | 0) % ny; k = (p / XY) | 0;
      if (i > 0) push(p - 1); if (i < nx - 1) push(p + 1); if (j > 0) push(p - nx); if (j < ny - 1) push(p + nx); if (k > 0) push(p - XY); if (k < sp.nz - 1) push(p + XY);
    }
    return seen;
  }

  /* ---- the hollow block: the empty places enclosed in polymer, followed up and down
     -> { solid (µm² of polymer at the height looked at), size: [x, y], bottom, top (of the block), pieces, bubbles (µm³),
          channels: [{ x, y, radius: { min, mean, max }, up, down, from, to, room, way: [[z, x, y]: the middle of the hole at
          every height, from below] }], ref (the cut looked at) }
     up, down: "open"; "glass" (it ends on the glass); "closed" (polymer stops it); "leak" (a hole in the wall); "joined" (two
     channels run together); and for down "tight": there is a way out, but a ball of ROOM µm does not pass it. room: the ball
     that passes the way out below (µm, measured only up to ROOM; null where it was not measured).
     The search takes a cut of the whole box every 0.1 µm of height, with a sample every 0.04 µm. Above BUDGET samples it is
     not done and the answer is null (hollowCost counts them; the largest lesson needs 4 million). o: { budget, ways: false
     (leave the room below unmeasured) }. A field study keeps its result. */
  var BUDGET = 8e6;
  function hollowCost(s) {
    if (!printed(s)) return 0;
    var b = s.field.box, n = Math.floor((b[1][2] - 0.02) / 0.1) + 1;
    return n > 0 ? Math.max(2, Math.round((b[1][0] - b[0][0]) / 0.04) + 1) * Math.max(2, Math.round((b[1][1] - b[0][1]) / 0.04) + 1) * n : 0;
  }
  function hollow(s, o) {
    var h = s._hollow || (s._hollow = hollowSearch(s, o));
    if (h && !(o && o.ways === false)) lowerEnds(s, h);
    return h;
  }
  function hollowSearch(s, o) {
    if (!printed(s)) return null;
    var cost = hollowCost(s), budget = o && o.budget > 0 ? o.budget : BUDGET;
    s._hollowSkipped = cost > budget ? { samples: cost, budget: budget } : null;
    if (cost > budget) return null;
    var f = s.field, b = f.box, H = [b[1][2] - 0, 0.1], cuts = [], k, n = Math.floor((b[1][2] - 0.02) / H[1]);
    for (k = 0; k <= n; k++) {
      var c = section(f, [0, 0, 0.02 + k * H[1]], [1, 0, 0], [0, 1, 0], [b[0][0], b[1][0]], [b[0][1], b[1][1]], 0.04);
      c.z = 0.02 + k * H[1];
      c.solid = c.hard.reduce(function (a, q) { return a + q.area; }, 0);
      c.rings = c.empty.filter(function (e) { return !e.rim && e.area >= 0.08; });
      cuts.push(c);
    }
    // look at the middle of the heights that show the usual number of channels; near the feet and at a lid the number differs
    var full = Math.max.apply(null, cuts.map(function (q) { return q.solid; })), thick = cuts.filter(function (q) { return q.solid > 0.6 * full; }), often = {}, usual = 0;
    thick.forEach(function (q) { var m = q.rings.length; if (m) often[m] = (often[m] || 0) + 1; });
    Object.keys(often).forEach(function (m) { if (often[m] > 2 && often[m] > (often[usual] || 0)) usual = +m; });
    var same = usual ? thick.filter(function (q) { return q.rings.length === usual; }) : thick;
    var ref = same[same.length >> 1];
    if (!ref) return null;                               // nothing hardened
    var at = cuts.indexOf(ref), body = cuts.filter(function (q) { return q.solid > 0.7 * ref.solid; });
    function follow(ring, dir) {
      var id = ring.n, cut = ref, r = { end: "open", z: ref.z, areas: [ring.area], at: [ring.u, ring.v, ring.area] };
      for (var j = at + dir; j >= 0 && j < cuts.length; j += dir) {
        var next = cuts[j], over = {}, best = 0, p;
        for (p = 0; p < cut.id.length; p++) if (cut.id[p] === id && next.id[p]) over[next.id[p]] = (over[next.id[p]] || 0) + 1;
        next.empty.forEach(function (e) { if (over[e.n] > 6 && (!best || (e.rim && !best.rim) || (e.rim === best.rim && over[e.n] > over[best.n]))) best = e; });
        if (!best) { r.end = "closed"; return r; }
        r.z = next.z;
        if (best.rim) { r.end = next.solid > 0.75 * ref.solid ? "leak" : "open"; return r; }
        if (next.solid > 0.75 * ref.solid) { r.path = r.path || []; r.path.push([j, best.n, best.u, best.v, next.z]); r.areas.push(best.area); r.at = [best.u, best.v, best.area]; }
        id = best.n; cut = next;
      }
      r.end = dir < 0 ? "glass" : "open";
      return r;
    }
    // the largest distance from the middle to the wall over the smallest, averaged over a few heights: 1 for a circle, 1.41 for a square
    function roundness(q) {
      var far = 0, close = 0;
      for (var a = 0; a < 24; a++) {
        var x = Math.cos(a * Math.PI / 12), y = Math.sin(a * Math.PI / 12), sum = 0;
        for (var h = -2; h <= 2; h++) { var t = 0; while (t < 2 && f.sample(q.u + t * x, q.v + t * y, ref.z + 0.12 * h) < 1) t += 0.01; sum += t / 5; }
        far = Math.max(far, sum); close = close ? Math.min(close, sum) : sum;
      }
      return far / Math.max(0.01, close);
    }
    var channels = ref.rings.map(function (q) {
      var u = follow(q, 1), d = follow(q, -1), rs = u.areas.concat(d.areas).map(function (a) { return Math.sqrt(a / Math.PI); });
      var path = (u.path || []).concat(d.path || []), way = path.map(function (p) { return [p[4], p[2], p[3]]; }).concat([[ref.z, q.u, q.v]]).sort(function (a, b) { return a[0] - b[0]; });
      return { x: q.u, y: q.v, round: roundness(q), up: u.end, down: d.end, from: d.z, to: u.z, _path: path, way: way,
        room: null, _mouth: [d.at[0], d.at[1], d.z, Math.sqrt(d.at[2] / Math.PI)],
        radius: { min: Math.min.apply(null, rs), mean: rs.reduce(function (a, w) { return a + w; }, 0) / rs.length, max: Math.max.apply(null, rs) } };
    });
    channels.forEach(function (a, i) { channels.forEach(function (c2, j) {
      if (j <= i) return;
      var hit = a._path.some(function (p) { return c2._path.some(function (q) { return p[0] === q[0] && p[1] === q[1]; }); });
      if (hit) { a.up = a.up === "open" ? "joined" : a.up; c2.up = c2.up === "open" ? "joined" : c2.up; }
    }); });
    var main = ref.hard.slice().sort(function (p, q) { return q.area - p.area; })[0] || { wide: 0, high: 0 };
    var h = { ref: ref, channels: channels, solid: ref.solid, size: [main.wide, main.high], pieces: ref.hard.length, body: main,
      bottom: body.length ? body[0].z - H[1] / 2 : 0, top: body.length ? body[body.length - 1].z + H[1] / 2 : 0, bubbles: bubbles(f) };
    if (h.bottom < 0.1) h.bottom = 0;
    return h;
  }
  // The lower ends that have a way out: is it wide and high enough? The room below the block is laid on a grid of its own
  // (0.05 µm, coarser for a large block; above 0.1 µm it is left unmeasured), and a ball of ROOM µm is sent in from the
  // outside. Where it does not come below the mouth of a channel, smaller balls are tried and the end is called "tight".
  function lowerEnds(s, h) {
    if (h._ends) return;
    h._ends = true;
    var open = h.channels.filter(function (c) { return c.down === "open"; }), top = 0;
    if (!open.length) return;
    open.forEach(function (c) { top = Math.max(top, c._mouth[2]); });
    top += ROOM + 0.1;
    var f = s.field, b = f.box, st = Math.max(0.05, Math.cbrt((b[1][0] - b[0][0]) * (b[1][1] - b[0][1]) * top / 9e5));
    if (st > 0.1) return;
    var sp = space(f, [b[0][0], b[1][0]], [b[0][1], b[1][1]], top, st), left = open.length;
    for (var n = 0; left && ROOM - n * st > 0.01; n++) {
      var t = ROOM - n * st, got = fromOutside(sp, roomy(sp, t));
      open.forEach(function (c) {
        if (c.room != null) return;
        var m = c._mouth, r = Math.max(m[3], st), i0 = Math.max(0, Math.floor((m[0] - r - sp.x0) / st)), i1 = Math.min(sp.nx - 1, Math.ceil((m[0] + r - sp.x0) / st));
        var j0 = Math.max(0, Math.floor((m[1] - r - sp.y0) / st)), j1 = Math.min(sp.ny - 1, Math.ceil((m[1] + r - sp.y0) / st)), k1 = Math.min(sp.nz - 1, Math.floor((m[2] + 0.05) / st));
        for (var k = 0; k <= k1; k++) for (var j = j0; j <= j1; j++) for (var i = i0; i <= i1; i++) {
          var x = sp.x0 + i * st - m[0], y = sp.y0 + j * st - m[1];
          if (x * x + y * y <= r * r && got[i + sp.nx * (j + sp.ny * k)]) { c.room = t; left--; return; }
        }
      });
    }
    open.forEach(function (c) { if (c.room == null) c.room = 0; if (c.room < ROOM - 1e-9) c.down = "tight"; });
  }
  // empty space in the polymer that no liquid can leave (µm³)
  function bubbles(f) {
    var nx = f.dims[0], ny = f.dims[1], nz = f.dims[2], XY = nx * ny, N = XY * nz, seen = new Uint8Array(N), stack = [], p, n = 0;
    function push(q) { if (!seen[q] && !(f.data[q] >= 1)) { seen[q] = 1; stack.push(q); } }
    for (p = 0; p < N; p++) { var i = p % nx, j = ((p / nx) | 0) % ny; if (i === 0 || j === 0 || i === nx - 1 || j === ny - 1 || p >= N - XY) push(p); }
    while (stack.length) {
      p = stack.pop(); var x = p % nx, y = ((p / nx) | 0) % ny, z = (p / XY) | 0;
      if (x > 0) push(p - 1); if (x < nx - 1) push(p + 1); if (y > 0) push(p - nx); if (y < ny - 1) push(p + nx); if (z > 0) push(p - XY); if (z < nz - 1) push(p + XY);
    }
    for (p = 0; p < N; p++) if (!seen[p] && !(f.data[p] >= 1)) n++;
    return n * f.cell[0] * f.cell[1] * f.cell[2];
  }
  /* ---- how the channels of a block lean. Every channel is followed as the middle of its hole, height by height (way, from
     hollow()). -> { speed (µm sideways per µm of height), turn (degrees by which that direction turns per µm), radius, pitch
     (of the helix with this speed and this turning), apart (how far a channel leaves the way of the others, µm), over (µm of
     height looked at), odd (the channel that leaves it most) } or null */
  function lean(h) {
    var ch = h ? h.channels.filter(function (c) { return c.way.length >= 12; }) : [], n = ch.length;
    if (!n || n < h.channels.length) return null;
    // the heights that all channels share
    var zs = ch[0].way.map(function (p) { return p[0]; }).filter(function (z) { return ch.every(function (c) { return c.way.some(function (p) { return p[0] === z; }); }); });
    // the last cuts at both faces of the block are left out: there a hole is wider
    zs = zs.slice(3, -3);
    if (zs.length < 10) return null;
    var at = ch.map(function (c) { var by = {}; c.way.forEach(function (p) { by[p[0]] = p; }); return zs.map(function (z) { return by[z]; }); }), z0 = (zs[0] + zs[zs.length - 1]) / 2;
    var home = at.map(function (w) { var x = 0, y = 0; w.forEach(function (p) { x += p[1] / w.length; y += p[2] / w.length; }); return [x, y]; });
    var mean = zs.map(function (z, i) { var x = 0, y = 0; at.forEach(function (w, k) { x += (w[i][1] - home[k][0]) / n; y += (w[i][2] - home[k][1]) / n; }); return [x, y]; });
    var apart = 0, odd = null;
    at.forEach(function (w, k) { w.forEach(function (p, i) { var v = Math.hypot(p[1] - home[k][0] - mean[i][0], p[2] - home[k][1] - mean[i][1]); if (v > apart) { apart = v; odd = ch[k]; } }); });
    // a parabola through the common way, x and y: its slope in the middle and its bend
    var fit = [0, 1].map(function (a) {
      var S = [0, 0, 0, 0, 0], T = [0, 0, 0];
      zs.forEach(function (z, i) { var t = z - z0, v = mean[i][a]; for (var q = 0; q < 5; q++) S[q] += Math.pow(t, q); for (q = 0; q < 3; q++) T[q] += v * Math.pow(t, q); });
      var bend = (T[2] * S[0] - T[0] * S[2]) / (S[4] * S[0] - S[2] * S[2]);        // (the odd sums are zero: the heights lie evenly around z0)
      return [T[1] / S[2], 2 * bend];
    });
    var vx = fit[0][0], vy = fit[1][0], speed = Math.hypot(vx, vy), w = speed > 0.004 ? (vx * fit[1][1] - vy * fit[0][1]) / (speed * speed) : 0;
    return { speed: speed, turn: w * 180 / Math.PI, radius: w ? speed / Math.abs(w) : Infinity, pitch: w ? 2 * Math.PI / Math.abs(w) : Infinity, apart: apart, odd: odd, over: zs[zs.length - 1] - zs[0] };
  }

  /* ---- to how many sides can a liquid leave under a block? A ball of ROOM µm starts at the lower ends of the channels.
     -> { sides: ["+x", ...] , all (true: every channel reaches all four) } or null when nothing is open below */
  function waysOut(s, h) {
    var open = h ? h.channels.filter(function (c) { return c.down === "open"; }) : [], top = 0;
    if (!open.length || !(h.bottom > 0.3)) return null;
    open.forEach(function (c) { top = Math.max(top, c._mouth[2]); });
    var b = h.body, st = 0.06, x0 = b.u0 - 0.2, x1 = b.u1 + 0.2, y0 = b.v0 - 0.2, y1 = b.v1 + 0.2, sp = space(s.field, [x0, x1], [y0, y1], top + 0.1, st), ok = roomy(sp, ROOM);
    var nx = sp.nx, ny = sp.ny, nz = sp.nz, XY = nx * ny, all = { "+x": 0, "-x": 0, "+y": 0, "-y": 0 };
    // (the grid ends just outside the block, so a way out is what reaches its rim; a mark that sticks out does not matter)
    open.forEach(function (c) {
      var seen = new Uint8Array(XY * nz), stack = [], got = {}, m = c._mouth, i, j, k, r = Math.max(m[3], st);
      var push = function (q) { if (ok[q] && !seen[q]) { seen[q] = 1; stack.push(q); } };
      for (k = 0; k < nz; k++) for (j = 0; j < ny; j++) for (i = 0; i < nx; i++) if (Math.hypot(sp.x0 + i * st - m[0], sp.y0 + j * st - m[1]) <= r) push(i + nx * j + XY * k);
      while (stack.length) {
        var p = stack.pop(); i = p % nx; j = ((p / nx) | 0) % ny; k = (p / XY) | 0;
        // on the rim: which side, and no further, so that nothing runs round the block on the outside
        var side = i === 0 ? "-x" : i === nx - 1 ? "+x" : j === 0 ? "-y" : j === ny - 1 ? "+y" : null;
        if (side) { got[side] = 1; continue; }
        if (i <= 2 || i >= nx - 3 || j <= 2 || j >= ny - 3) {       // outside the block: straight on to the rim only
          push(i <= 2 ? p - 1 : i >= nx - 3 ? p + 1 : j <= 2 ? p - nx : p + nx); continue;
        }
        push(p - 1); push(p + 1); push(p - nx); push(p + nx); if (k > 0) push(p - XY); if (k < nz - 1) push(p + XY);
      }
      Object.keys(got).forEach(function (q) { all[q]++; });
    });
    var sides = Object.keys(all).filter(function (q) { return all[q] > 0; });
    return { sides: sides, all: Object.keys(all).every(function (q) { return all[q] === open.length; }) };
  }

  /* ---- strong cores in a weaker block, by the dose. A level cut in the middle of the height; what has clearly more net dose
     than the rest is a core. -> { cores: [{ x, y, radius, round (its longest over its shortest way across), dose }], block (the
     typical net dose outside the cores), ratio (weakest core over block), twice (path written per volume in the cores, against
     the block around them: 1 when every place is written once), near (Range of the distance to the nearest core), z, holes } */
  function strongCores(s) {
    if (!printed(s)) return null;
    var f = s.field, hi = 0, pts = hardPoints(f), b = f.box, st = 0.05, i, j, k;
    pts.forEach(function (p) { if (p[2] > hi) hi = p[2]; });
    // over one layer distance in the middle of the height, so that lines and gaps between layers average out
    var z = hi / 2, nx = Math.round((b[1][0] - b[0][0]) / st) + 1, ny = Math.round((b[1][1] - b[0][1]) / st) + 1, D = new Float32Array(nx * ny), all = [];
    for (j = 0; j < ny; j++) for (i = 0; i < nx; i++) {
      var v = 0; for (k = -2; k <= 2; k++) v += f.sample(b[0][0] + i * st, b[0][1] + j * st, z + 0.06 * k) / 5;
      D[i + nx * j] = v; if (v >= 1) all.push(v);
    }
    if (all.length < 50) return null;
    // the border between weak and strong: where the two groups of doses lie farthest apart (Otsu's rule on the logarithm)
    var log = all.map(Math.log).sort(function (p, q) { return p - q; }), n = log.length, sum = log.reduce(function (p, q) { return p + q; }, 0), part = 0, best = -1, cut = Infinity;
    for (i = 1; i < n; i++) { part += log[i - 1]; var m0 = part / i, m1 = (sum - part) / (n - i), w = i * (n - i) * (m1 - m0) * (m1 - m0); if (w > best) { best = w; cut = (log[i - 1] + log[i]) / 2; } }
    cut = Math.exp(cut);
    var id = new Int32Array(nx * ny), found = [], stack = [], p, rest = [];
    for (p = 0; p < D.length; p++) {
      if (D[p] >= 1 && D[p] <= cut) rest.push(D[p]);
      if (id[p] || !(D[p] > cut)) continue;
      var q = { n: 0, x: 0, y: 0, dose: 0, x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity }; found.push(q); id[p] = found.length; stack.push(p);
      while (stack.length) {
        var c = stack.pop(); i = c % nx; j = (c / nx) | 0; var x = b[0][0] + i * st, y = b[0][1] + j * st;
        q.n++; q.x += x; q.y += y; q.dose += D[c]; q.x0 = Math.min(q.x0, x); q.x1 = Math.max(q.x1, x); q.y0 = Math.min(q.y0, y); q.y1 = Math.max(q.y1, y);
        [[i > 0, c - 1], [i < nx - 1, c + 1], [j > 0, c - nx], [j < ny - 1, c + nx]].forEach(function (t) { if (t[0] && !id[t[1]] && D[t[1]] > cut) { id[t[1]] = found.length; stack.push(t[1]); } });
      }
      q.x /= q.n; q.y /= q.n; q.dose /= q.n; q.radius = Math.sqrt(q.n * st * st / Math.PI);
      var a1 = q.x1 - q.x0 + st, a2 = q.y1 - q.y0 + st; q.round = Math.max(a1, a2) / Math.min(a1, a2);
    }
    rest.sort(function (p, q) { return p - q; });
    var weak = rest.length ? rest[rest.length >> 1] : NaN, cores = found.filter(function (q) { return q.radius > 0.4 && q.dose > 1.5 * weak; }), near = new Range(), ratio = Infinity;
    cores.forEach(function (a) { var m = Infinity; cores.forEach(function (d) { if (d !== a) m = Math.min(m, Math.hypot(a.x - d.x, a.y - d.y)); }); if (isFinite(m)) near.add(m); ratio = Math.min(ratio, a.dose / weak); });
    // the path of the lines per volume, in the cores and in the rest of the block (a margin at the borders is left out)
    var seg = pieces(s), out = [0, 0], area = [0, 0], X = [Infinity, -Infinity], Y = [Infinity, -Infinity];
    seg.forEach(function (g) { [g.a, g.b].forEach(function (e) { X = [Math.min(X[0], e[0]), Math.max(X[1], e[0])]; Y = [Math.min(Y[0], e[1]), Math.max(Y[1], e[1])]; }); });
    var where = function (x, y) {
      var r = Infinity; cores.forEach(function (c) { r = Math.min(r, Math.hypot(x - c.x, y - c.y) - c.radius); });
      return r < -0.15 ? 0 : r > 0.15 && x > X[0] + 0.3 && x < X[1] - 0.3 && y > Y[0] + 0.3 && y < Y[1] - 0.3 ? 1 : -1;
    };
    if (cores.length) {
      for (var gx = X[0]; gx <= X[1]; gx += 0.1) for (var gy = Y[0]; gy <= Y[1]; gy += 0.1) { var h = where(gx, gy); if (h >= 0) area[h] += 0.01; }
      seg.forEach(function (g) {
        var L = Math.hypot(g.b[0] - g.a[0], g.b[1] - g.a[1], g.b[2] - g.a[2]), m = Math.max(1, Math.ceil(L / 0.05));
        for (var t = 0; t < m; t++) { var u = (t + 0.5) / m, h2 = where(g.a[0] + u * (g.b[0] - g.a[0]), g.a[1] + u * (g.b[1] - g.a[1])); if (h2 >= 0) out[h2] += L / m; }
      });
    }
    return { cores: cores, block: weak, ratio: ratio, near: near, height: hi, z: z, twice: out[1] > 0 && area[0] > 0 ? (out[0] / area[0]) / (out[1] / area[1]) : NaN };
  }

  // the numbers of the channels: row by row along y, in a row along x (as in assets/lab/channels.js)
  function numbered(list) {
    var byY = list.slice().sort(function (a, b) { return a.y - b.y; }), row = 0, out;
    byY.forEach(function (c, i) { if (i && c.y - byY[i - 1].y > 1.2) row++; c.row = row; });
    out = byY.sort(function (a, b) { return a.row - b.row || a.x - b.x; });
    out.forEach(function (c, i) { c.number = i + 1; });
    return out;
  }
  // which corner of the block carries a mark? A fin (polymer outside the block) or a notch both count.
  // -> { corner: [-1 or 1, -1 or 1] or null, area, others }
  function markOf(h) {
    var c = h.ref, main = h.body.n, nu = c.nu, nv = c.nv, i, j, col = [], row = [], a = 0;
    for (i = 0; i < nu; i++) { var lo = -1, hi = -1; for (j = 0; j < nv; j++) if (c.id[i + nu * j] === main) { if (lo < 0) lo = j; hi = j; } col.push(lo < 0 ? 0 : hi - lo); }
    for (j = 0; j < nv; j++) { var l2 = -1, h2 = -1; for (i = 0; i < nu; i++) if (c.id[i + nu * j] === main) { if (l2 < 0) l2 = i; h2 = i; } row.push(l2 < 0 ? 0 : h2 - l2); }
    var big = function (list) { var m = Math.max.apply(null, list), on = []; list.forEach(function (v, q) { if (v > 0.6 * m) on.push(q); }); return [on[0], on[on.length - 1]]; };
    var X = big(col), Y = big(row), corners = {}, mx = (X[0] + X[1]) / 2, my = (Y[0] + Y[1]) / 2;
    // outside: polymer that sticks out. inside: a corner that is missing (empty, joined to the outside, 2 samples in from the edge)
    var rim = {}; c.empty.forEach(function (e) { if (e.rim) rim[e.n] = true; });
    for (j = 0; j < nv; j++) for (i = 0; i < nu; i++) {
      var id = c.id[i + nu * j], out = i < X[0] - 1 || i > X[1] + 1 || j < Y[0] - 1 || j > Y[1] + 1, inn = i > X[0] + 2 && i < X[1] - 2 && j > Y[0] + 2 && j < Y[1] - 2;
      var hard = c.hard.some(function (q) { return q.n === id; });
      if ((out && hard) || (inn && rim[id])) { var key = (i < mx ? "-1" : "1") + "," + (j < my ? "-1" : "1"); corners[key] = (corners[key] || 0) + c.step * c.step; a++; }
    }
    var list = Object.keys(corners).sort(function (p, q) { return corners[q] - corners[p]; }), first = list[0];
    if (!first || corners[first] < 0.04) return { corner: null, area: first ? corners[first] : 0 };
    if (list[1] && corners[list[1]] > 0.5 * corners[first]) return { corner: null, area: corners[first], same: true };
    return { corner: first.split(",").map(Number), area: corners[first] };
  }

  // what the check of a block says about its walls, its channels' ends and its solidity
  function names(list) { var t = list.map(function (c) { return c.number; }); return (t.length > 1 ? "channels " : "channel ") + t.join(", "); }
  function endsText(list, key, word) {
    var bad = list.filter(function (c) { return c[key] !== "open"; }), w = bad.length ? word[bad[0][key]] : "";
    return bad.length ? names(bad) + ": " + (typeof w === "function" ? w(bad) : w) : "";
  }
  // a way out that is there, but too narrow or too low: the smallest ball that still passed, as measured
  function tight(bad) {
    var r = Infinity;
    bad.forEach(function (c) { if (c.down === "tight" && c.room < r) r = c.room; });
    return "the way out under the block is only " + (r >= 0.05 ? "about " + fmt(r, 2) : "under 0.05") + " µm wide or high";
  }
  var ENDS = { glass: "the lower end stands on the glass", closed: "polymer closes the end", leak: "there is a hole in the wall", joined: "two channels run together", tight: tight };
  var SEALED = { glass: "the space under the block has no way out to the side", closed: ENDS.closed, leak: ENDS.leak, tight: tight };
  // what a check says when the print is too large for the search of its channels
  function tooLarge(s) {
    var k = s._hollowSkipped;
    return !printed(s) ? nothing(s) : k ? " (now the print fills a box too large for the channel search of this page: " + fmt(k.samples / 1e6, 0) + " million samples, and it stops at " + fmt(k.budget / 1e6, 0) + ". That is a limit of the page; the lesson needs only a small block)" : "";
  }
  // how much of a job was written into the glass: "" or a remark for a check (a fifth of the lines or more)
  function sunk(s) {
    var by = {}, n = 0, all = 0;
    s.job.segments.forEach(function (g) { if (!(g.ratio > 0)) return; var q = by[g.event] = by[g.event] || { low: true }; if (g.a[2] >= -1e-6 || g.b[2] >= -1e-6) q.low = false; });
    Object.keys(by).forEach(function (k) { all++; if (by[k].low) n++; });
    return n >= 0.2 * all && n > 0 ? n + " of " + all + " lines were written into the glass, at z below 0. z counts away from the glass, so use positive z" : "";
  }

  /* ====================================================================================
     The track "Build the infiltration base": parts of the printed base of A. Bayazeed's bachelor thesis
     (TU Kaiserslautern, 2020), 1 : 10. Our own scripts, not those of the thesis. The sizes of the base come
     from the table in assets/lab/base.js (BASE.md); tools/lab/test-lab.js compares them. */

  // the direction of a structure in the plane, and its extent along it: { o, d, e, L }: o its middle, d along it, e across
  function along(pts) {
    var c = [0, 0], a = 0, b = 0, k = 0, n = pts.length || 1;
    pts.forEach(function (p) { c[0] += p[0] / n; c[1] += p[1] / n; });
    pts.forEach(function (p) { var x = p[0] - c[0], y = p[1] - c[1]; a += x * x; b += y * y; k += x * y; });
    var g = 0.5 * Math.atan2(2 * k, a - b), d = [Math.cos(g), Math.sin(g)], e = [-d[1], d[0]], u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    pts.forEach(function (p) {
      var u = p[0] * d[0] + p[1] * d[1], v = p[0] * e[0] + p[1] * e[1];
      if (u < u0) u0 = u; if (u > u1) u1 = u; if (v < v0) v0 = v; if (v > v1) v1 = v;
    });
    var um = (u0 + u1) / 2, vm = (v0 + v1) / 2;
    return { o: [um * d[0] + vm * e[0], um * d[1] + vm * e[1]], d: d, e: e, L: u1 - u0, W: v1 - v0 };
  }
  // how high the polymer stands on the glass at a place, and whether more of it hangs above a gap there
  function standing(f, x, y) {
    var z = 0.03, top = f.box[1][2], h = 0, hangs = false;
    while (z < top && z - h < 0.14) { if (f.sample(x, y, z) >= 1) h = z; z += 0.03; }      // a gap of a sample or two is the grain of the field
    for (z += 0.03; z < top; z += 0.06) if (f.sample(x, y, z) >= 1) { hangs = true; break; }
    return { h: h, hangs: hangs };
  }
  // the height along a straight way: from o in the direction d, over the length L; e: across, w: half of the strip looked at
  function heights(f, o, d, e, L, w) {
    var out = [], n = Math.max(2, Math.round(L / 0.1));
    for (var i = 0; i <= n; i++) {
      var t = L * i / n, h = [], hangs = 0;
      for (var j = -2; j <= 2; j++) { var q = standing(f, o[0] + t * d[0] + j / 2 * w * e[0], o[1] + t * d[1] + j / 2 * w * e[1]); h.push(q.h); if (q.hangs) hangs++; }
      out.push({ t: t, h: h.sort(function (p, q) { return p - q; })[2], hangs: hangs > 2 });
    }
    return out;
  }
  // the end of such a way: how long it takes to fall from its full height, how evenly, how low it gets
  // -> { full, long (with full height, µm), ramp (µm, from full height to the last polymer), low, step (the largest fall within 0.3 µm), rises, hangs }
  function fall(way) {
    var hs = way.map(function (q) { return q.h; }).sort(function (a, b) { return a - b; }), full = hs[Math.floor(hs.length * 0.9)] || 0, i;
    var last = way.length - 1; while (last > 0 && way[last].h < 0.12) last--;
    var first = last; while (first > 0 && way[first].h < 0.93 * full) first--;
    var r = { full: full, long: way[first].t, end: way[last].t, ramp: way[last].t - way[first].t, low: way[Math.max(0, last - 2)].h, step: 0, rises: 0, hangs: false }, low = Infinity;
    for (i = first; i <= last; i++) { low = Math.min(low, way[i].h); r.rises = Math.max(r.rises, way[i].h - low); if (i + 3 <= last) r.step = Math.max(r.step, way[i].h - way[i + 3].h); }
    var over = 0; way.forEach(function (q) { over = q.hangs ? over + 1 : 0; if (over > 3) r.hangs = true; });      // 0.4 µm or more: an upright end is not perfectly upright
    return r;
  }
  var RAMP = [2.8, 5];                                  // a ramp of 4 µm, give or take (the lines are wider than their paths)
  // the length is judged as the list prints it, with one decimal: "now 5 µm" lies inside "2.8 to 5 µm"
  function rampLength(r) { var l = Math.round(r.ramp * 10) / 10; return l >= RAMP[0] && l <= RAMP[1]; }
  function isRamp(r) { return rampLength(r) && r.low <= 0.75 && r.step <= 0.65 && r.rises <= 0.15 && !r.hangs; }
  function rampFault(r) {
    return r.hangs ? "the end hangs over: the layers get longer instead of shorter" : r.ramp < 0.5 ? "the end is upright" : r.rises > 0.15 ? "the top goes down and up again" :
      r.step > 0.65 ? "it falls in large steps: change the length a little in every layer" : r.low > 0.75 ? "its tip is still " + fmt(r.low, 1) + " µm high" : "the ramp is " + fmt(r.ramp, 1) + " µm long";
  }
  // is every section across the way solid? -> "" or what is wrong
  function solidBar(f, a, from, to, high) {
    for (var i = 0; i <= 12; i++) {
      var t = from + (to - from) * i / 12, c = section(f, [a.o[0] + t * a.d[0], a.o[1] + t * a.d[1], 0], [a.e[0], a.e[1], 0], [0, 0, 1], [-3, 3], [0, high], 0.04);
      if (c.empty.some(function (q) { return !q.rim; })) return "there are holes between the lines or the layers: put them closer together";
      if (c.hard.length > 1) return "the lines do not join: put them closer together";
    }
    return "";
  }

  /* ---- the bar with a stop tip: the height along it, seen from both ends */
  function stopTip(s) {
    if (!printed(s)) return null;
    var pts = hardPoints(s.field); if (!pts.length) return null;
    var a = along(pts), half = a.L / 2 + 0.2, back = [-a.d[0], -a.d[1]];
    var ends = [a.d, back].map(function (d) { var r = fall(heights(s.field, a.o, d, a.e, half, 0.6)); r.dir = d; return r; });
    ends.sort(function (p, q) { return (isRamp(q) - isRamp(p)) || (q.ramp - p.ramp); });
    var tip = ends[0], other = ends[1], wide = new Range(), long = tip.long + other.long;
    if (tip.full < 0.93 * other.full) {
      // a long ramp begins before the middle of the bar, and the way from the middle shows only a part of it: then it is
      // measured once more over the whole bar, from the other end (the way begins 0.2 µm before the bar)
      tip = fall(heights(s.field, [a.o[0] - half * tip.dir[0], a.o[1] - half * tip.dir[1]], tip.dir, a.e, 2 * half, 0.6));
      long = Math.max(0, tip.long - 0.2);
    }
    [-1, -0.5, 0, 0.5, 1].forEach(function (t) {
      var c = section(s.field, [a.o[0] + t * a.d[0], a.o[1] + t * a.d[1], 0.3], [a.e[0], a.e[1], 0], [0, 0, 1], [-3, 3], [0, 0.04], 0.04);
      if (c.hard.length) wide.add(Math.max.apply(null, c.hard.map(function (q) { return q.wide; })));
    });
    return { length: a.L, full: Math.max(tip.full, other.full), wide: wide, tip: tip, long: long, fault: solidBar(s.field, a, 0.4 - a.L / 2, a.L / 2 - 0.4, s.field.box[1][2]), along: a };
  }

  // every exposed straight piece of the job, with its time, on the sample
  function pieces(s) { return s.job.segments.filter(function (g) { return g.ratio > 0; }); }
  // a block on feet: is everything under the block written before the block is begun? h: what hollow() found.
  // -> null (nothing lies under the block) or { ok, late: lines under the block that are written after its first line }
  // the grid under a lifted block: is there a bar that runs through along x, and one along y? (one piece of polymer in a
  // level cut that is nearly as long as the block; posts that stand alone are not) -> { x, y, any } or null. any: something
  // hardened lies there at all (the lower skin of the block itself does not count)
  function barsUnder(s, h) {
    if (!h || !(h.bottom > 0.3)) return null;
    var b = h.body, out = { x: false, y: false, any: false };
    for (var z = 0.1; z < h.bottom - 0.05; z += 0.1) section(s.field, [0, 0, z], [1, 0, 0], [0, 1, 0], [b.u0 - 0.3, b.u1 + 0.3], [b.v0 - 0.3, b.v1 + 0.3], 0.05).hard.forEach(function (p) {
      if (z < h.bottom - 0.25) out.any = true;
      if (p.wide > 0.8 * b.wide) out.x = true;
      if (p.high > 0.8 * b.high) out.y = true;
    });
    return out;
  }
  function feetFirst(s, h) {
    if (!h || !(h.bottom > 0.3)) return null;
    var first = Infinity, late = 0, low = 0, seg = pieces(s);
    seg.forEach(function (g) { if (Math.min(g.a[2], g.b[2]) > h.bottom + 0.12 && g.t0 < first) first = g.t0; });
    seg.forEach(function (g) { if (Math.max(g.a[2], g.b[2]) < h.bottom - 0.12) { low++; if (g.t0 > first) late++; } });
    return low ? { ok: !late, late: late, low: low } : null;
  }

  /* ---- two parts and the joint between them: which was written first, how its end is slanted, how far the second
     reaches over it, and what the print shows there
     -> { length, wide, high, two, first/second: { slope (µm sideways per µm of height; above 0: this end looks up) }, over: Range, gap } */
  function joint(s) {
    if (!printed(s)) return null;
    var f = s.field, pts = hardPoints(f), seg = pieces(s).slice().sort(function (p, q) { return p.t0 - q.t0; }); if (!pts.length || seg.length < 2) return null;
    var a = along(pts), out = { length: a.L, wide: a.W, high: 0, two: false, over: new Range(), gap: 0, first: null, second: null };
    pts.forEach(function (p) { if (p[2] > out.high) out.high = p[2]; });
    var at = function (p) { return (p[0] - a.o[0]) * a.d[0] + (p[1] - a.o[1]) * a.d[1]; };
    var list = seg.map(function (g) { var u = at(g.a), v = at(g.b); return { lo: Math.min(u, v), hi: Math.max(u, v), z: Math.round((g.a[2] + g.b[2]) / 2 * 20) / 20 }; });
    function levels(from, to) { var m = {}; for (var i = from; i < to; i++) { var q = list[i], l = m[q.z] = m[q.z] || { lo: Infinity, hi: -Infinity }; l.lo = Math.min(l.lo, q.lo); l.hi = Math.max(l.hi, q.hi); } return m; }
    // the moment that separates the two parts best: before it only the one, after it only the other
    var best = null;
    for (var k = 1; k < list.length; k++) {
      if (list[k].z > list[k - 1].z - 0.5) continue;      // a new part begins below the last line
      var A = levels(0, k), B = levels(k, list.length), zs = Object.keys(A).filter(function (z) { return B[z]; }).map(Number).sort(function (p, q) { return p - q; });
      if (zs.length < 4) continue;
      var mid = function (m) { return zs.reduce(function (t, z) { return t + (m[z].lo + m[z].hi) / 2; }, 0) / zs.length; }, dir = mid(B) > mid(A) ? 1 : -1;
      var over = zs.map(function (z) { return dir > 0 ? A[z].hi - B[z].lo : B[z].hi - A[z].lo; }), sum = over.reduce(function (p, q) { return p + Math.max(-1, q); }, 0) / zs.length;
      if (!best || sum < best.sum) best = { sum: sum, A: A, B: B, zs: zs, dir: dir, over: over };
    }
    if (!best || best.sum > 4) return out;               // more than the ramp is long: that is one part written twice
    out.two = true;
    var slant = function (e) {                                   // by how much the edge moves per µm of height (least squares)
      var n = best.zs.length, mz = best.zs.reduce(function (p, q) { return p + q; }, 0) / n, me = e.reduce(function (p, q) { return p + q; }, 0) / n, u = 0, v = 0;
      best.zs.forEach(function (z, i) { u += (z - mz) * (e[i] - me); v += (z - mz) * (z - mz); }); return u / v;
    };
    out.first = -best.dir * slant(best.zs.map(function (z) { return best.dir > 0 ? best.A[z].hi : best.A[z].lo; }));
    out.second = -best.dir * slant(best.zs.map(function (z) { return best.dir > 0 ? best.B[z].lo : best.B[z].hi; }));
    best.over.forEach(function (v) { out.over.add(v); });
    // what the print shows: the widest empty stretch along the bar near the joint, at any height
    var edges = best.zs.map(function (z) { return best.dir > 0 ? best.A[z].hi : best.A[z].lo; }), lo = Math.min.apply(null, edges) - 1.6, hi = Math.max.apply(null, edges) + 1.6;
    for (var z = 0.15; z <= Math.min(1.9, out.high - 0.15); z += 0.1) for (var y = -0.6; y <= 0.61; y += 0.3) {
      var run = 0;
      for (var t = lo; t <= hi; t += 0.05) {
        if (f.sample(a.o[0] + t * a.d[0] + y * a.e[0], a.o[1] + t * a.d[1] + y * a.e[1], z) >= 1) run = 0; else { run += 0.05; if (run > out.gap) out.gap = run; }
      }
    }
    return out;
  }

  /* ---- a cross: where its arms meet, the height along the four arms, how often the middle is written, the order */
  function crossing(s) {
    if (!printed(s)) return null;
    var f = s.field, b = f.box, c = section(f, [0, 0, 0.3], [1, 0, 0], [0, 1, 0], [b[0][0], b[1][0]], [b[0][1], b[1][1]], 0.05), i, j;
    if (!c.hard.length) return null;
    var big = c.hard.reduce(function (p, q) { return p.area > q.area ? p : q; }), col = [], row = [], at = function (i, j) { return c.id[i + c.nu * j] === big.n; };
    for (i = 0; i < c.nu; i++) { var n = 0; for (j = 0; j < c.nv; j++) if (at(i, j)) n++; col.push(n * c.step); }
    for (j = 0; j < c.nv; j++) { var m = 0; for (i = 0; i < c.nu; i++) if (at(i, j)) m++; row.push(m * c.step); }
    var middle = function (list, from) { var t = 0, k = 0; list.forEach(function (v, q) { if (v > 5) { t += from + q * c.step; k++; } }); return k ? t / k : null; };
    var o = [middle(col, c.u0), middle(row, c.v0)], out = { arms: [], ramps: 0, bars: 0, solid: c.hard.length === 1, up: true, middle: 0, apart: null };
    if ((o[0] == null || o[1] == null) && c.hard.length > 1) {
      // nothing crosses the largest piece, but other pieces lie beside it: how far away is the nearest? (it grows by a
      // sample at a time, to all eight sides, until it meets one)
      var seen = new Uint8Array(c.nu * c.nv), front = [], steps = 0, hit = false, polymer = {};
      c.hard.forEach(function (q) { polymer[q.n] = true; });
      for (i = 0; i < seen.length; i++) if (c.id[i] === big.n) { seen[i] = 1; front.push(i); }
      while (front.length && !hit && steps < 60) {
        var grown = []; steps++;
        front.forEach(function (p) {
          var pi = p % c.nu, pj = (p / c.nu) | 0;
          for (var dj = -1; dj <= 1; dj++) for (var di = -1; di <= 1; di++) {
            var qi = pi + di, qj = pj + dj; if (qi < 0 || qj < 0 || qi >= c.nu || qj >= c.nv) continue;
            var q = qi + c.nu * qj; if (seen[q]) continue;
            seen[q] = 1; if (polymer[c.id[q]]) hit = true; else grown.push(q);
          }
        });
        front = grown;
      }
      if (hit) out.apart = { pieces: c.hard.length - 1, gap: (steps - 1) * c.step };
    }
    if (o[0] == null || o[1] == null) return out;
    out.at = o;
    [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(function (d) {
      var L = Math.max(0.5, Math.min(12, d[0] ? (d[0] > 0 ? b[1][0] - o[0] : o[0] - b[0][0]) : (d[1] > 0 ? b[1][1] - o[1] : o[1] - b[0][1]))), r = fall(heights(f, o, d, [-d[1], d[0]], L, 0.6));
      r.dir = d; r.kind = r.end < 2 ? "none" : isRamp(r) && r.long >= 0.5 ? "ramp" : r.ramp < 1.2 && r.long >= 2.5 && !r.hangs ? "bar" : "bad";
      out.arms.push(r);
    });
    out.arms.forEach(function (r) { if (r.kind === "ramp") out.ramps++; if (r.kind === "bar") out.bars++; });
    // how much path lies in the middle, against the same square on the bar
    var seg = pieces(s), path = function (q, h) {
      var t = 0;
      seg.forEach(function (g) { var len = Math.hypot(g.b[0] - g.a[0], g.b[1] - g.a[1]), n = Math.max(1, Math.round(len / 0.05)); for (var k = 0; k < n; k++) { var u = (k + 0.5) / n; if (Math.abs(g.a[0] + u * (g.b[0] - g.a[0]) - q[0]) <= h && Math.abs(g.a[1] + u * (g.b[1] - g.a[1]) - q[1]) <= h) t += len / n; } });
      return t;
    };
    var arm = out.arms.filter(function (r) { return r.kind === "bar"; })[0] || out.arms.slice().sort(function (p, q) { return q.long - p.long; })[0];
    var there = path([o[0] + 2.4 * arm.dir[0], o[1] + 2.4 * arm.dir[1]], 0.7);
    out.middle = there > 0 ? path(o, 0.7) / there : 0;
    // one part grows layer by layer: a later line never lies lower
    var top = -Infinity; seg.slice().sort(function (p, q) { return p.t0 - q.t0; }).forEach(function (g) { var z = Math.min(g.a[2], g.b[2]); if (z < top - 0.05) out.up = false; top = Math.max(top, z); });
    for (var z = 0.2; z <= 1.7; z += 0.3) {
      var q = section(f, [0, 0, z], [1, 0, 0], [0, 1, 0], [b[0][0], b[1][0]], [b[0][1], b[1][1]], 0.05);
      if (q.hard.length !== 1 || q.empty.some(function (e) { return !e.rim; })) out.solid = false;
    }
    return out;
  }

  /* ---- the small base: from which opening does the empty space reach which channel?
     The empty places inside the ring are followed in three dimensions, never around the outside, on samples 0.1 µm apart.
     -> { channels: numbered, each with .from (list of the openings, 0 or 1, from which a way of at least ROOM µm leads to
          it) and .seep (the openings from which any way leads to it, a slit too), openings: [{ angle, wide, high }], apart
          (degrees), middle: share of the space between the two halves that is polymer, hole: [x, y, z] or null, bottom,
          pieces, bubbles }
     A liquid is taken to arrive only through ways of ROOM µm; two liquids are taken to mix through any way at all. */
  function rooms(s) {
    var h = hollow(s, { ways: false }); if (!h) return null;
    if (h._rooms) return h._rooms;
    var f = s.field, list = numbered(h.channels), R = Math.min(h.size[0], h.size[1]) / 2, c = [h.body.u, h.body.v], out = h._rooms = { channels: list, openings: [], low: 0, apart: 0, middle: 0, hole: null, bottom: h.bottom, top: h.top, radius: R, pieces: h.pieces, bubbles: h.bubbles, tight: true };
    list.forEach(function (q) { q.from = []; q.seep = []; });
    if (!(h.bottom > 0.5) || !(R > 2)) return out;
    var H = 0.1, m = Math.ceil(R / H), n = 2 * m + 1, nz = Math.floor((h.bottom + 0.7) / H), rim = 0.9 * R, id = new Int32Array(n * n * nz), empty = new Uint8Array(n * n * nz), i, j, k, p, stack = [];
    // the same samples as a grid of room: sp.fits says how large a ball fits at each of them
    var sp = space(f, [c[0] - m * H, c[0] + m * H], [c[1] - m * H, c[1] + m * H], nz * H, H), wide = new Int32Array(n * n * nz);
    for (k = 0; k < nz; k++) for (j = 0; j < n; j++) for (i = 0; i < n; i++) { var x = (i - m) * H, y = (j - m) * H; if (x * x + y * y <= rim * rim && sp.fits[i + n * (j + n * k)] > 0) empty[i + n * (j + n * k)] = 1; }
    var fit = roomy(sp, ROOM);
    // the parts of a set of samples that hang together: every sample gets the number of its part
    function label(ok, into) {
      var parts = 0;
      for (p = 0; p < ok.length; p++) {
        if (!ok[p] || !empty[p] || into[p]) continue;
        parts++; into[p] = parts; stack.push(p);
        while (stack.length) {
          var q = stack.pop(); i = q % n; j = ((q / n) | 0) % n; k = (q / (n * n)) | 0;
          [i > 0 ? q - 1 : -1, i < n - 1 ? q + 1 : -1, j > 0 ? q - n : -1, j < n - 1 ? q + n : -1, k > 0 ? q - n * n : -1, k < nz - 1 ? q + n * n : -1].forEach(function (r) { if (r >= 0 && ok[r] && empty[r] && !into[r]) { into[r] = parts; stack.push(r); } });
        }
      }
    }
    label(empty, id); label(fit, wide);
    // the openings: where the empty space reaches the rim, in angles. At every angle the way outwards is tried at every
    // height of the room; it counts where it is free over ROOM µm of height or more (three samples).
    var N = 360, kb = Math.min(nz - 1, Math.max(0, Math.round((h.bottom - 0.05) / H))), around = [], high = [], roomAt = [], low = [];
    for (i = 0; i < N; i++) {
      var w = i * 2 * Math.PI / N, a = Math.round((rim - 0.12) * Math.cos(w) / H) + m, b = Math.round((rim - 0.12) * Math.sin(w) / H) + m, best = 0, from = 0, len = 0;
      for (k = 0; k <= kb + 1; k++) {
        var free = k <= kb;
        for (var r = 0.8 * R; r <= R + 0.15 && free; r += 0.05) if (f.sample(c[0] + r * Math.cos(w), c[1] + r * Math.sin(w), 0.05 + k * H) >= 1) free = false;
        if (free) len++; else { if (len > best) { best = len; from = k - len; } len = 0; }
      }
      var km = from + ((best - 1) >> 1), at = a + n * (b + n * km), counts = best * H >= ROOM - 1e-9;
      around.push(counts ? id[at] : 0); roomAt.push(counts ? wide[at] : 0); high.push(best * H); low.push(best > 0 && !counts);
    }
    var st = around.indexOf(0);
    if (st >= 0) for (var run = 0, first = 0, lows = 0, u = 1; u <= N; u++) {
      var v = around[(st + u) % N];
      if (low[(st + u) % N]) lows++; else { if (lows * Math.PI / 180 * rim > 0.25 && !v) out.low++; lows = 0; }
      if (v) { if (!run) first = st + u; run++; } else if (run) {
        // (the way is free as far as the outside of the ring, so the width is the chord there)
        var o = { angle: (first + (run - 1) / 2) % N, wide: 2 * R * Math.sin(Math.min(run, 180) * Math.PI / 360), high: high[(first + (run >> 1)) % N], part: around[(first + (run >> 1)) % N], room: 0 };
        for (var q2 = 0; q2 <= run && !o.room; q2++) o.room = roomAt[(first + ((run + (q2 % 2 ? q2 : -q2)) >> 1) + N) % N];
        out.openings.push(o); run = 0;
      }
    }
    out.openings = out.openings.filter(function (o) { return o.wide > ROOM - 0.03; });
    list.forEach(function (ch) {
      var a = Math.round((ch.x - c[0]) / H) + m, b = Math.round((ch.y - c[1]) / H) + m, part = id[a + n * (b + n * (nz - 1))], room = 0;
      // below the mouth, going down: the first place where a ball of ROOM µm fits
      for (k = nz - 1; k >= 0 && !room && empty[a + n * (b + n * k)]; k--) room = wide[a + n * (b + n * k)];
      out.openings.forEach(function (o, i) { if (part && o.part === part) ch.seep.push(i); if (room && o.room === room) ch.from.push(i); });
    });
    if (out.openings.length === 2) {
      var A = out.openings[0], B = out.openings[1], d = Math.abs(A.angle - B.angle); out.apart = Math.min(d, 360 - d);
      // the plane halfway between the openings: how much of it is polymer, and where a hole in it lies
      var g = (A.angle + out.apart / 2 * (((B.angle - A.angle + 360) % 360) < 180 ? 1 : -1)) * Math.PI / 180, e = [Math.cos(g), Math.sin(g)], t, total = 0, hard = 0, holes = [], open = null;
      for (t = -0.8 * R; t <= 0.8 * R; t += 0.1) { var before = open; open = null; for (z = 0.1; z < h.bottom + 0.1; z += 0.1) { var side = false; for (var z2 = -0.8; z2 <= 0.8 && !side; z2 += 0.1) if (f.sample(c[0] + t * e[0] - z2 * e[1], c[1] + t * e[1] + z2 * e[0], z) >= 1) side = true; total++; if (side) hard++; else { if (!open) { open = before || [0, 0, 0]; if (!before) holes.push(open); } open[0] += t; open[1] += z; open[2]++; } } }
      var z, hole = holes.sort(function (p, q) { return q[2] - p[2]; })[0];                 // the largest one
      out.middle = hard / total;
      if (hole) out.hole = { x: c[0] + hole[0] / hole[2] * e[0], y: c[1] + hole[0] / hole[2] * e[1], z: hole[1] / hole[2] };
    }
    return out;
  }

  /* ---- a power series: the blocks of a job in the order of writing, the powers of each, and the label that belongs to it
     -> { blocks: [{ x0, x1, y0, y1, power, frame, powers, layers, round, kept (share of the places looked at, 0.35 µm
          above the glass, where polymer stays), solid (a closed solid: more than 0.9 of them), stands (anything of the
          block stays joined to the glass, loose lines of a grating too), stays (the old name of solid) }], labels } */
  function series(s) {
    var seg = pieces(s).filter(function (g) { return !s.result.events[g.event] || !s.result.events[g.event].text; }).slice().sort(function (p, q) { return p.t0 - q.t0; }), blocks = [];
    seg.forEach(function (g) {
      var x0 = Math.min(g.a[0], g.b[0]), x1 = Math.max(g.a[0], g.b[0]), y0 = Math.min(g.a[1], g.b[1]), y1 = Math.max(g.a[1], g.b[1]), len = Math.hypot(g.b[0] - g.a[0], g.b[1] - g.a[1]);
      var b = blocks.filter(function (q) { return x0 < q.x1 + 0.5 && x1 > q.x0 - 0.5 && y0 < q.y1 + 0.5 && y1 > q.y0 - 0.5; })[0];
      if (!b) { b = { x0: x0, x1: x1, y0: y0, y1: y1, by: {}, seg: [], t: g.t0 }; blocks.push(b); }
      b.x0 = Math.min(b.x0, x0); b.x1 = Math.max(b.x1, x1); b.y0 = Math.min(b.y0, y0); b.y1 = Math.max(b.y1, y1);
      var P = fmt(g.power, 2); b.by[P] = (b.by[P] || 0) + len; b.seg.push(g);
    });
    blocks.forEach(function (b) {
      var list = Object.keys(b.by).sort(function (p, q) { return b.by[q] - b.by[p]; });
      b.power = +list[0]; b.frame = list.length > 1 ? +list[1] : +list[0]; b.powers = list.length;
      // how much of the outline carries the power of the frame (or of the filling, when there is only one)
      var on = 0, zs = {};
      b.seg.forEach(function (g) {
        zs[fmt(g.a[2], 2)] = 1;
        if (Math.abs(g.power - b.frame) > 0.01) return;
        var edge = [[0, b.x0], [0, b.x1], [1, b.y0], [1, b.y1]].some(function (q) { return Math.abs(g.a[q[0]] - q[1]) < 0.06 && Math.abs(g.b[q[0]] - q[1]) < 0.06; });
        if (edge) on += Math.hypot(g.b[0] - g.a[0], g.b[1] - g.a[1]);
      });
      b.layers = Object.keys(zs).length; b.round = on / (2 * (b.x1 - b.x0 + b.y1 - b.y0) * b.layers || 1);
      var kept = 0, n = 0;
      if (s.dev) for (var x = b.x0 + 0.3; x < b.x1; x += 0.35) for (var y = b.y0 + 0.3; y < b.y1; y += 0.35) { n++; if (s.dev.kept[s.field.indexAt(x, y, 0.35)] > 0) kept++; }
      b.kept = n > 0 ? kept / n : 0;
      b.solid = b.stays = n > 0 && kept / n > 0.9;
      // anything of the block that stays: every sample of the developed field above its ground plan
      b.stands = false;
      if (s.dev) {
        var F = s.field, c0 = F.cell, i0 = Math.max(0, Math.ceil((b.x0 - F.box[0][0]) / c0[0] - 1e-6)), i1 = Math.min(F.dims[0] - 1, Math.floor((b.x1 - F.box[0][0]) / c0[0] + 1e-6));
        var j0 = Math.max(0, Math.ceil((b.y0 - F.box[0][1]) / c0[1] - 1e-6)), j1 = Math.min(F.dims[1] - 1, Math.floor((b.y1 - F.box[0][1]) / c0[1] + 1e-6));
        // a single line has no width: then the row of samples nearest to it is looked at
        if (i1 < i0) i0 = i1 = Math.max(0, Math.min(F.dims[0] - 1, Math.round(((b.x0 + b.x1) / 2 - F.box[0][0]) / c0[0])));
        if (j1 < j0) j0 = j1 = Math.max(0, Math.min(F.dims[1] - 1, Math.round(((b.y0 + b.y1) / 2 - F.box[0][1]) / c0[1])));
        for (var kk = 0; kk < F.dims[2] && !b.stands; kk++) for (var jj = j0; jj <= j1 && !b.stands; jj++) for (var ii = i0; ii <= i1; ii++) if (s.dev.kept[ii + F.dims[0] * (jj + F.dims[1] * kk)] > 0) { b.stands = true; break; }
      }
    });
    // the labels: messages in the log and written text that hold a number, in their order
    var labels = s.result.log.filter(function (l) { return l.kind === "message" || l.kind === "text"; }).map(function (l) { return (l.text.replace(/^WriteText:/, "").match(/-?\d+(\.\d+)?/g) || []).map(Number); }).filter(function (l) { return l.length; });
    return { blocks: blocks, labels: labels };
  }

  /* ---- a job that makes its height with the z-drive: the height of the points themselves, and where the drive stands at the end */
  function drive(s) {
    var now = 0, own = new Range(), steps = [], reset = 0;
    s.result.events.forEach(function (e) {
      if (e.type === "zdrive") { now = e.position; steps.push(e.by); }
      else if (e.type === "interface") { if (Math.abs(now) > 1e-9) reset++; now = 0; }
      else if (e.type === "path" && !e.text) e.points.forEach(function (p) { own.add(p[2] - now); });
      else if (e.type === "dot") own.add(e.at[2] - now);
    });
    return { own: own, end: now, steps: steps, reset: reset };
  }

  /* ----------------------------------------------------------------------- the scripts --- */

  // The header of every script of the two tracks: a dip-in job with the 63× objective, as in the basic lessons.
  // InvertZAxis 1 is what a dip-in job sets, so that z counts away from the glass; FindInterfaceAt 0 puts z = 0 on the
  // glass before anything is written. No line of a script is longer than 40 characters and no comment behind a command
  // longer than 20: the editor shows about 41 columns and does not wrap (LESSONS.md, "The scripts").
  var NOTE = ["% Power and speed are simulator values:", "% test every recipe on your machine."];
  var HEAD = NOTE.concat([
    "% Dip-in: z counts away from the glass.",
    "InvertZAxis 1",
    "GalvoScanMode",
    "ContinuousMode",
    "PowerScaling 1.0",
    "% Find the glass: its surface is z = 0.",
    "FindInterfaceAt 0",
    "LaserPower 50       % percent",
    "ScanSpeed 10000     % µm per second",
    "",
  ]);
  function job(title, lines) { return ["% " + title].concat(HEAD, lines, [""]).join("\n"); }
  function need() { return Array.prototype.slice.call(arguments); }

  var lessons = [];
  function lesson(l) { l.track = "waveguides"; l.machine = { objective: "63x-dill", resist: "ip-dip" }; lessons.push(l); }

  // 1 ---------------------------------------------------------------------------------------
  lesson({
    id: "wg-line", title: "A straight core", needs: need("line", "support", "loop"),
    goal: "A waveguide needs a solid core, and one line is far too thin. Build a straight core that lies on the glass: at least 8 µm long, 0.8 to 1.2 µm wide and 0.8 to 1.2 µm high, with no gap inside.",
    physics: "A waveguide is a core with a higher refractive index than its surroundings; the light stays in the core. This first one is polymer in air.\n\nOne line of the simulator is about 0.2 µm wide and 0.56 µm high at this dose, so a core is made of lines beside each other (their distance is called hatching) and layers on top of each other (their distance is called slicing). The lines must overlap: a gap inside would scatter the light.\n\nA core of about 1 µm × 1 µm on glass, with air around it, was really printed and used in Kaiserslautern: four lines for a core, in the resist EpoClad 50, with an oil objective (Landowski, Zepp, Wingerter, von Freymann and Widera, APL Photonics 2, 2017, doi 10.1063/1.4994806).\n\nThe jobs of this track are dip-in jobs, as the group uses them for its hollow blocks: on the machine the print hangs under the glass while it is written, with the objective below it. The pictures show it glass-down, as you look at the sample after development, and the texts speak in the same way: below means at the glass, up and above mean away from the glass. That is also the way z counts in these scripts.",
    // the level cut at 0.2 µm: the single layer of the starter is only about 0.36 µm high, so a cut at 0.4 µm would be empty
    view: { z: 0.2, axis: "x", at: 0 }, module: M("19-waveguides", "Waveguides"),
    starter: job("Build 1: a straight core", [
      "var $length = 10    % micrometres",
      "var $hatch = 0.4    % between lines",
      "var $lines = 3      % side by side",
      "var $x0 = -$length / 2",
      "var $x1 = $length / 2",
      "% the lines lie around y = 0",
      "var $mid = ($lines - 1) / 2",
      "var $z = 0.1",
      "var $y = 0",
      "var $i = 0",
      "",
      "% one layer: lines along x",
      "for $i = 0 to $lines - 1",
      "  set $y = ($i - $mid) * $hatch",
      "  $x0 $y $z",
      "  $x1 $y $z",
      "  Write",
      "end",
      "% one layer is too low for a core",
    ]),
    solution: job("Build 1: a straight core", [
      "var $length = 10    % micrometres",
      "var $hatch = 0.2    % between lines",
      "var $lines = 5      % side by side",
      "var $slice = 0.3    % between layers",
      "var $layers = 3",
      "var $x0 = -$length / 2",
      "var $x1 = $length / 2",
      "% the lines lie around y = 0",
      "var $mid = ($lines - 1) / 2",
      "var $z = 0",
      "var $y = 0",
      "var $l = 0",
      "var $i = 0",
      "",
      "for $l = 0 to $layers - 1",
      "  set $z = 0.1 + $l * $slice",
      "  % one layer: lines along x",
      "  for $i = 0 to $lines - 1",
      "    set $y = ($i - $mid) * $hatch",
      "    $x0 $y $z",
      "    $x1 $y $z",
      "    Write",
      "  end",
      "end",
    ]),
    hints: [
      "Two things are missing. The lines are too far apart to join, and there is only one layer. Look at the card Two cuts through the print, under the picture: the upright cut shows the core cut across, and the level cut shows it from above, 0.2 µm above the glass. For the job you start with, both show three separate lines.",
      "Lines: set $hatch to 0.2, about the width of one line, and take more lines. Five lines then give a core about 1 µm wide.",
      "Layers: put a second loop around the first one. It runs over the layers and works out the height before the inner loop starts:  set $z = 0.1 + $l * 0.3",
      "The new variables must exist before the loop:  var $l = 0 . The frame is  for $l = 0 to 2  ...  end , with the whole old loop inside.",
    ],
    check: function (s) {
      var q = straightCore(s), c = q && q.core, size = q && c.n && isFinite(c.wide.lo), low = sunk(s), z0 = Infinity;
      pieces(s).forEach(function (g) { z0 = Math.min(z0, g.a[2], g.b[2]); });
      // why a core can be lower than its layers say: what lies in the glass is not there
      var note = !size ? "" : low ? ": " + low : c.high.hi < 0.8 && z0 > 0 && z0 < 0.28 ? ": the lowest lines are written at z = " + fmt(z0, 2) + " µm, and the part of them that lies in the glass does not count" : "";
      return [
        { ok: !!q && q.length >= 8 - 0.05, text: "A straight core at least 8 µm long" + (q ? " (now " + fmt(q.length, 1) + " µm)" : nothing(s)) },
        { ok: !!q && c.closed(), text: !q || c.closed() ? "It is solid: one piece without a gap in every section" : "It is solid: one piece without a gap in every section (now " + c.why() + ")" },
        { ok: !!q && c.closed() && c.wide.within(0.8, 1.2) && c.high.within(0.8, 1.2), text: "0.8 to 1.2 µm wide and high, measured above the glass" + (size ? " (now " + (c.broken ? "each piece is " : "") + c.wide.text() + " µm wide and " + c.high.text() + " µm high" + note + ")" : "") },
        stands(s, "The core"),
      ];
    },
    next: "How far apart may the lines be? Try $hatch = 0.25, then 0.3, and look at the cuts: in the simulator the lines of 0.3 µm no longer join. A real resist has its own limit, so test it.",
  });

  /* ------------------------------------------------------------------ blocks with channels --- */
  // The jobs of the lessons on hollow blocks come from here. o: { title, set ("weak" or "strong": the two sets of numbers of
  // the paper), cols, rows, layers, edge, square (the starter of the honeycomb), lean ("start": the places for it, not yet
  // used; "helix"), grid (0: the block stands on the glass; else the height of the grid), bars (write the grid), map, mark, miss }
  var SETS = { weak: { a: 1.65, r: 0.37, R: 0.36, Z: 72 }, strong: { a: 1.4, r: 0.49, R: 0.89, Z: 85 } };
  function pad(code, comment) { while (code.length < 19) code += " "; return code + " % " + comment; }
  function block(o) {
    var q = SETS[o.set || "weak"], tall = fmt(o.layers * 0.3, 1);
    var L = [
      "% ---- numbers of the paper,",
      "% " + PAPER.replace(/^.*doi /, "doi "),
      pad("var $spacing = " + fmt(q.a, 2), "middle to middle"),
      pad("var $r = " + fmt(q.r, 2), "of a channel")];
    if (o.lean) L.push(
      pad("var $turn = " + fmt(q.R, 2), "helix radius"),
      pad("var $pitch = " + q.Z, "one full turn"));
    L.push(
      "% ---- chosen for this lesson",
      pad("var $cols = " + o.cols, "along x"),
      pad("var $rows = " + o.rows, "along y"),
      "% " + o.layers + " layers of 0.3 µm: " + tall + " µm high.",
      "% The real block: 468 µm.",
      "var $layers = " + o.layers,
      "var $slice = 0.3",
      "var $hatch = 0.2",
      "% polymer outside the outer channels",
      "var $edge = " + fmt(o.edge || 0.5, 1));
    if (o.grid != null) L.push(
      "% height of the grid below the block",
      o.grid ? "var $grid = " + fmt(o.grid, 1) : pad("var $grid = 0", "none yet"));
    if (o.miss != null) L.push(
      "% the channel that is left out",
      pad("var $miss = " + o.miss, "0: none"));
    L.push("% ---- the lattice");
    if (o.square) L.push(
      pad("var $dx = $spacing", "column to column"),
      pad("var $dy = $spacing", "row to row"),
      pad("var $zig = 0", "to and fro in y"));
    else L.push(
      "% columns, rows, and the zigzag",
      "var $dx = $spacing * sqrt(3) / 2",
      "var $dy = $spacing * 1.5",
      "var $zig = $spacing / 4");
    L.push(
      "% ---- worked out from them",
      "var $pi = 3.14159265",
      "% lines and rings stay half a line",
      "% outside the channel",
      "var $ring = $r + 0.11",
      "% the middle column and the middle row",
      "var $kc = ($cols - 1) / 2",
      "var $mc = ($rows - 1) / 2",
      "% the sides of the block",
      "var $x1 = $kc * $dx + $r + $edge",
      "var $y1 = $mc * $dy + $zig + $r + $edge",
      "var $x0 = -$x1",
      "var $y0 = -$y1",
      "var $lines = floor(2 * $y1 / $hatch)");
    if (o.lean) L.push("% how far all channels have moved", "var $ox = 0", "var $oy = 0");
    if (o.lean === "helix") L.push(pad("var $f = 0", "angle of a layer"));
    L.push("var $cx = 0", "var $cy = 0", pad("var $s = 0", "+1 or -1"), pad("var $t = 0", "angle on a ring"), "var $v = 0", "var $d = 0", "var $a = 0", "var $b = 0",
      "var $x = 0", "var $y = 0", "var $z = 0", "var $l = 0", "var $m = 0", "var $k = 0", "var $i = 0", "var $j = 0");
    if (o.miss != null || o.map) L.push(pad("var $n = 0", "channel number"));
    L.push("");
    var site = function (pre) { return [
      pre + "set $cx = ($k - $kc) * $dx" + (o.lean ? " + $ox" : ""),
      pre + "set $s = 1 - 2 * mod($k + $m, 2)",
      pre + "set $cy = ($m - $mc) * $dy" + (o.lean ? " + $oy" : ""),
      pre + "set $cy = $cy + $s * $zig"]; };
    if (o.bars) L.push(
      "% ---- the grid, written first.",
      "% Bars along y, on the glass",
      "for $l = 0 to 2",
      "  set $z = 0.1 + $l * 0.25",
      "  for $k = 0 to $cols step 2",
      "    set $cx = ($k - $cols / 2) * $dx",
      "    for $i = 0 to 2",
      "      set $x = $cx + ($i - 1) * 0.12",
      "      $x $y0 $z",
      "      $x $y1 $z",
      "      Write",
      "    end",
      "  end",
      "end",
      "% bars along x on top of them,",
      "% between the rows of channels",
      "for $l = 0 to 3",
      "  set $z = $grid / 2 + $l * 0.25",
      "  for $m = 0 to $rows",
      "    set $cy = ($m - $rows / 2) * $dy",
      "    set $cy = min($cy, $y1 - 0.2)",
      "    set $cy = max($cy, $y0 + 0.2)",
      "    for $i = 0 to 2",
      "      set $y = $cy + ($i - 1) * 0.12",
      "      $x0 $y $z",
      "      $x1 $y $z",
      "      Write",
      "    end",
      "  end",
      "end",
      "");
    if (o.map) L.push.apply(L, [
      "% ---- the list of channels, in the log",
      "for $m = 0 to $rows - 1",
      "  for $k = 0 to $cols - 1",
      "    set $n = $m * $cols + $k + 1"].concat(site("    "), [
      "    MessageOut \"channel %d\" # ($n)",
      "    MessageOut \"  x %.2f\" # ($cx)",
      "    MessageOut \"  y %.2f\" # ($cy)",
      "  end",
      "end",
      ""]));
    L.push(
      "% ---- the block, layer by layer",
      "for $l = 0 to $layers - 1",
      "  set $z = " + (o.grid != null ? "$grid + " : "") + "0.1 + $l * $slice");
    if (o.lean === "start") L.push(
      "  % how far the channels have moved",
      "  set $ox = 0",
      "  set $oy = 0");
    if (o.lean === "helix") L.push(
      "  % the way on the helix, from its start",
      "  set $f = 2 * $pi * $z / $pitch",
      "  set $ox = $turn * cos($f) - $turn",
      "  set $oy = $turn * sin($f)");
    if (o.mark) L.push(
      "  % the mark: a fin at the corner",
      "  % of channel 1",
      "  for $i = 0 to 2",
      "    set $y = $y0 + $i * 0.15",
      "    set $x = $x0 - 0.5",
      "    $x $y $z",
      "    $x0 $y $z",
      "    Write",
      "  end");
    L.push.apply(L, [
      "  % a ring around every channel",
      "  for $m = 0 to $rows - 1",
      "    for $k = 0 to $cols - 1"].concat(site("      "), o.miss != null ? [
      "      set $n = $m * $cols + $k + 1",
      "      if $n != $miss",
      "        for $i = 0 to 24",
      "          set $t = $i * $pi / 12",
      "          set $x = $cx + $ring * cos($t)",
      "          set $y = $cy + $ring * sin($t)",
      "          $x $y $z",
      "        end",
      "        Write",
      "      end"] : [
      "      for $i = 0 to 24",
      "        set $t = $i * $pi / 12",
      "        set $x = $cx + $ring * cos($t)",
      "        set $y = $cy + $ring * sin($t)",
      "        $x $y $z",
      "      end",
      "      Write"], [
      "    end",
      "  end",
      "  % lines along x: each stops at a",
      "  % channel and goes on behind it",
      "  for $j = 0 to $lines",
      "    set $y = $y0 + $j * 2 * $y1 / $lines",
      "    % here the next piece begins",
      "    set $a = $x0",
      "    for $k = 0 to $cols - 1",
      "      for $m = 0 to $rows - 1"], site("        "), [
      "        set $v = $y - $cy",
      "        set $d = $ring * $ring - $v * $v"], o.miss != null ? [
      "        % no hole for the one left out",
      "        set $n = $m * $cols + $k + 1",
      "        if $n == $miss",
      "          set $d = 0",
      "        end"] : [], [
      "        if $d > 0",
      "          set $b = $cx - sqrt($d)",
      "          $a $y $z",
      "          $b $y $z",
      "          Write",
      "          set $a = $cx + sqrt($d)",
      "        end",
      "      end",
      "    end",
      "    $a $y $z",
      "    $x1 $y $z",
      "    Write",
      "  end",
      "end"]));
    return job(o.title, L);
  }
  function byId(id) { return lessons.filter(function (l) { return l.id === id; })[0]; }

  // 2 ---------------------------------------------------------------------------------------
  // The coupler: a quarter ring that stands on the glass and a way down behind it, at the size of the real one.
  function coupler(title, vars, arc) {
    return job(title, [
      "var $pi = 3.14159265",
      "var $bend = 5       % of the ring, µm",
      "var $hatch = 0.2    % between lines"].concat(vars, [
      "var $o = 0          % beside the middle",
      "var $r = 0          % of one line",
      "var $a = 0          % angle",
      "var $x = 0",
      "var $y = 0",
      "var $z = 0",
      "var $l = 0",
      "var $i = 0",
      "var $p = 0",
      "",
      "% 4 rings, one inside the other,",
      "% each with 5 lines side by side",
      "for $l = 0 to 3",
      "  set $o = ($l - 1.5) * $hatch",
      "  set $r = $bend + $o",
      "  for $i = 0 to 4",
      "    set $y = ($i - 2) * $hatch",
      "    % the foot: on the glass",
      "    set $x = $bend - $r",
      "    $x $y 0"], arc, [
      "    % the way down: 20 µm long",
      "    for $p = 1 to 20",
      "      set $a = $pi / 2 * $p / 20",
      "      set $x = $bend + $p",
      "      set $z = 5 * cos($a) * cos($a)",
      "      set $z = $z + 0.5 + $o",
      "      $x $y $z",
      "    end",
      "    Write",
      "  end",
      "end"]));
  }
  lesson({
    id: "wg-bend", title: "A coupler: the upright bend", needs: need("curves", "wg-line"),
    goal: "This arch leads light up from the glass and down into a waveguide, but its quarter circle is made of two straight pieces with a corner between them. Make it smooth: an upright quarter circle of 5 µm radius, which the middle of the core leaves by no more than 0.05 µm.",
    physics: "GWL knows only straight pieces between points, so a bend is a chain of short pieces. With too few points it has corners, and at a corner light leaks out.\n\nThis bend is not drawn on the glass. It stands up: x and z change along the line, y stays. At the angle p the circle has x = 5 − 5·cos(p) and z = 0.5 + 5·sin(p). Lines beside each other have the same circle and another y. Lines inside each other have the same middle and another radius.\n\nThis is a real part at its real size: the coupler of a waveguide chip from Kaiserslautern. Its ring has a radius of 5 µm, its way down is 20 µm long, and the core is about 1 µm × 1 µm (Landowski, Zepp, Wingerter, von Freymann and Widera, APL Photonics 2, 2017, doi 10.1063/1.4994806). They wrote four lines for a core, with an oil objective and the resist EpoClad 50. Our lines and our dip-in job are chosen for the simulator, and the small pad under the foot is left out.",
    view: { z: 0.5, axis: "y", at: 0 }, look: { azimuth: 34, elevation: 14 }, module: M("19-waveguides", "Waveguides"),
    starter: coupler("Build 2: a coupler with a corner", [], [
      "    % the arch, three points by hand:",
      "    % at 0, 45 and 90 degrees",
      "    $x $y 0.5",
      "    set $a = $r * 0.7071",
      "    set $x = $bend - $a",
      "    set $z = 0.5 + $a",
      "    $x $y $z",
      "    set $z = 0.5 + $r",
      "    $bend $y $z"]),
    solution: coupler("Build 2: a coupler", [
      "% straight pieces in the quarter circle",
      "var $n = 24"], [
      "    % the arch: a quarter circle",
      "    for $p = 0 to $n",
      "      set $a = $pi / 2 * $p / $n",
      "      set $x = $bend - $r * cos($a)",
      "      set $z = 0.5 + $r * sin($a)",
      "      $x $y $z",
      "    end"]),
    hints: [
      "Look at the upright cut on the card Two cuts through the print. The core should follow a quarter circle. It takes a short cut twice, and between the two pieces is the corner.",
      "Replace the three points of the arch by a loop over many points. The angle runs from 0 to 90 degrees. GWL counts angles in radians, so it runs to $pi / 2.",
      "The loop is  for $p = 0 to 24 . Its first line is  set $a = $pi / 2 * $p / 24 .",
      "Then  set $x = $bend - $r * cos($a) , then  set $z = 0.5 + $r * sin($a) , then the point  $x $y $z , then  end . The way down and Write stay as they are: arch and way down are one trajectory.",
    ],
    check: function (s) {
      var q = bend(s), up = !!q && !q.flat && isFinite(q.wobble), c = q && q.core, w = q && q.down, fits = up && q.radius > 4.7 && q.radius < 5.3;
      // lines that do not join: there is no core yet whose middle or whose way down could be measured
      var apart = up && !c.closed() && !c.empty;
      return [
        { ok: fits && q.foot, text: "A quarter ring that stands upright on the glass, with a radius of 5 µm (4.7 to 5.3)" + (!q ? nothing(s) : q.flat ? " (now the core lies flat, only " + fmt(q.height, 1) + " µm high: x and z have to change along the bend, not x and y)" : !up ? " (now there is no arch to measure)" :
          " (now " + (isFinite(q.radius) ? fmt(q.radius, 2) + " µm" : "it goes straight on") + (fits && !q.foot ? ", but its foot does not reach the glass" : "") + ")") },
        { ok: up && !apart && q.wobble <= 0.05, pending: !up || apart, text: "Smooth: the middle of the core leaves the circle by 0.05 µm or less" + (!up || apart ? "" : " (now " + fmt(q.wobble, 2) + " µm" + (q.wobble <= 0.05 ? "" : !c.closed() && q.wobble > 0.6 ? ": the points do not lie on one circle. cos and sin count in radians, a quarter circle ends at $pi / 2" : c.closed() ? ": more points make shorter pieces" : "") + ")") },
        { ok: up && c.closed() && c.wide.within(0.8, 1.3) && c.high.within(0.8, 1.3), pending: !up, text: "The core is solid all along the arch, 0.8 to 1.3 µm thick both ways" + (up && !c.closed() ? " (now " + c.why() + ")" : up ? " (now " + c.wide.text() + " µm and " + c.high.text() + " µm)" : "") },
        { ok: up && !apart && w.closed() && q.lands && q.length >= 24, pending: !up || apart, text: "Behind the arch the core runs down to the glass in one piece, 25 µm from end to end" + (!up || apart ? "" : !w.closed() ? " (now it is interrupted)" : " (now " + fmt(q.length, 0) + " µm" + (q.lands ? "" : ", and its end does not reach the glass") + ")") },
        stands(s, "The coupler"),
      ];
    },
    next: "How many pieces are enough? Set $n to 4, 6 and 8 and read the number in the list: about 0.09, 0.04 and 0.02 µm. A real chip has a coupler at each end and flat bends between them. Those are much wider, 20 to 100 µm in the paper: flat bends have room, an arch in the air has to be small to stand.",
  });

  // the note of the lessons with channels: export.js writes it into the head of a print file
  var FINISHED = "These are finished sizes, as in the sample after development. The simulator does not shrink a print. The group wrote its blocks larger: about 90 % is left sideways and 85 % in height, and a channel was 1.2 µm wide in the file (C. Jörg, doctoral thesis, TU Kaiserslautern, 2019, p. 40).";

  // 3 ---------------------------------------------------------------------------------------
  lesson({
    id: "wg-channel", finished: FINISHED.replace(", as in the sample after development", ""), title: "The inverse: a channel", needs: need("support", "wg-line"),
    goal: "So far you wrote the core; now write everything except the core. Leave one round channel of 0.5 µm radius in the middle of this solid block, empty from the glass to the open top: every line that meets the channel must stop at its edge and go on behind it.",
    physics: "This is the most important idea of the track. The group prints the inverse of its waveguides: a block of IP-Dip with hollow channels. After development the channels are filled with another material, SU8-2. The filled channels are the cores: SU8-2 has the higher refractive index, 1.59 against 1.54, so the light stays in it (" + PAPER + "). The simulator hardens polymer; it knows no refractive index and no filling.\n\nTo leave a channel out, each line of a layer is split. A line along x at the position y meets a circle with radius r around x = 0, y = 0 at x = −√(r² − y²) and again at x = +√(r² − y²): stop at the first place, start again at the second. For a line that passes outside, r² − y² is negative. It has no root, and the line stays whole.",
    view: { z: 1, axis: "y", at: 0 }, look: { azimuth: 34, elevation: 38 }, module: M("20-infiltration", "Infiltration"),
    starter: job("Build 3: a solid block", [
      "var $r = 0.5        % of the channel",
      "var $half = 1.5     % half the side",
      "var $hatch = 0.15   % between lines",
      "var $slice = 0.3    % between layers",
      "var $x0 = -$half",
      "var $x1 = $half",
      "var $d = 0          % for the root",
      "var $a = 0          % a channel edge",
      "var $y = 0",
      "var $z = 0",
      "var $l = 0",
      "var $j = 0",
      "",
      "for $l = 0 to 6",
      "  set $z = 0.1 + $l * $slice",
      "  for $j = 0 to 20",
      "    set $y = $x0 + $j * $hatch",
      "    % one whole line, from side to side",
      "    $x0 $y $z",
      "    $x1 $y $z",
      "    Write",
      "  end",
      "end",
    ]),
    solution: null,
    hints: [
      "The middle of the channel is at x = 0, y = 0. Work out for every line  set $d = $r * $r - $y * $y . If $d is greater than 0 the line meets the channel.",
      "Use  if $d > 0  ...  else  ...  end . In the else part the whole line stays as it is.",
      "In the if part write two short lines. The first runs from $x0 to  -sqrt($d) , the second from  sqrt($d)  to $x1. Each needs its own Write.",
      "A point line takes no calculations, so  set $a = -sqrt($d)  first, write the point  $a $y $z , and after the first Write  set $a = sqrt($d) .",
    ],
    check: function (s) {
      var h = hollow(s), ch = h ? h.channels : [], c = ch[0], one = ch.length === 1;
      var block = !!h && h.size[0] >= 2.4 && h.size[1] >= 2.4 && h.top >= 1.7 && h.pieces === 1, shut = one && c.up === "closed";
      // how far the channel lies from the middle of the block (the centre of its polymer in the level cut)
      var off = one ? Math.hypot(c.x - h.body.u, c.y - h.body.v) : 0;
      return [
        { ok: block, text: "A block in one piece, at least 2.4 µm wide on both sides and 1.7 µm high" + (h ? " (now " + fmt(h.size[0], 1) + " × " + fmt(h.size[1], 1) + " × " + fmt(h.top, 1) + " µm)" : tooLarge(s)) },
        // in the middle: within 0.3 µm of the middle of the block, as the goal asks
        { ok: one && c.up === "open" && c.down !== "closed" && c.down !== "leak" && off <= 0.3, text: "One channel in the middle of the block, empty from the glass to the open top" + (!h ? "" : !ch.length ? " (now there is no closed ring of polymer around an empty place)" : !one ? " (now " + ch.length + " channels)" : c.up !== "open" ? " (now at the top: " + ENDS[c.up] + ")" : c.down === "closed" ? " (now polymer lies in it near the glass)" : c.down === "leak" ? " (now there is a hole in its wall)" :
          off > 0.3 ? " (now it lies " + fmt(off, 1) + " µm beside the middle)" : "") },
        { ok: one && Math.abs(c.radius.mean - 0.5) <= 0.05 && c.radius.min >= 0.4 && c.round <= 1.25, text: "It is round, with a radius of 0.45 to 0.55 µm" + (one ? " (now " + fmt(c.radius.mean, 2) + " µm, " + (c.round <= 1.25 ? "round" : "not round: its widest radius is " + fmt(c.round, 2) + " times its smallest") + (c.radius.min < 0.4 ? "; at its narrowest place " + fmt(c.radius.min, 2) + " µm" : "") + ")" : "") },
        // a channel that is closed at the top is itself a room full of liquid without a way out (the glass closes its
        // other end): then the enclosed liquid says nothing about the walls, and this line waits for the line above
        { ok: !!h && !(h.bubbles > 0.004), pending: shut, text: "The polymer around it is solid" + (!h || !(h.bubbles > 0.004) ? "" : shut ? " (judged when the channel is open: closed, it holds liquid itself)" :
          " (now it holds enclosed bubbles of liquid: put lines and layers closer together)") },
        stands(s, "The block"),
      ];
    },
    next: "Its wall has steps, one per line. The script of lesson 5 smooths them: there the lines stop a little further out, and a ring in every layer closes the gap. And the channel stands on the glass, so its lower end is shut. Lesson 7 puts the block on a grid, as the group does.",
  });
  byId("wg-channel").solution = byId("wg-channel").starter.replace("Build 3: a solid block", "Build 3: a block with one channel")
    .replace("    % one whole line, from side to side\n    $x0 $y $z\n    $x1 $y $z\n    Write\n",
      ["    set $d = $r * $r - $y * $y", "    % more than 0: it meets the channel", "    if $d > 0", "      % two parts", "      set $a = -sqrt($d)", "      $x0 $y $z", "      $a $y $z", "      Write", "      set $a = sqrt($d)", "      $a $y $z", "      $x1 $y $z", "      Write",
        "    else", "      % it passes outside: one part", "      $x0 $y $z", "      $x1 $y $z", "      Write", "    end", ""].join("\n"));

  // 4 ---------------------------------------------------------------------------------------
  // what every check of a block with channels says about the block itself
  function wholeBlock(h) {
    return { ok: !!h && h.pieces === 1 && !(h.bubbles > 0.004), text: "The block is one solid piece" + (h && h.bubbles > 0.004 ? " (now it holds enclosed bubbles of liquid)" : h && h.pieces > 1 ? " (now it falls into " + h.pieces + " pieces)" : "") };
  }
  // how much polymer is left between the channels and the outside of the block, at the thinnest place of all heights, and
  // whether that is along x or along y. other: the same for the opposite side of the block; when much more is left there,
  // the channels stand too far to one side, else the whole edge is thin
  function outerWall(h) {
    var b = h.body, side = [Infinity, Infinity, Infinity, Infinity], thin = 0;                    // left, right, front, back
    h.channels.forEach(function (c) { c.way.forEach(function (p) {
      [p[1] - b.u0, b.u1 - p[1], p[2] - b.v0, b.v1 - p[2]].forEach(function (d, i) { side[i] = Math.min(side[i], d - c.radius.mean); });
    }); });
    side.forEach(function (w, i) { if (w < side[thin]) thin = i; });
    return { wall: side[thin], along: thin < 2 ? "x" : "y", other: side[thin ^ 1] };
  }
  // channels that are missing altogether: is that because the cores were written instead of the block?
  function noChannels(s, h) {
    var c = cores(s, "z");
    return c && c.count > 1 && h.pieces > 1 ? "now " + c.count + " single cores stand there: write the block around them, not the cores" : "now there is no channel";
  }
  // the upper ends of channels that have no numbers yet: "" when all are open, else at how many of them what is wrong
  function shutAbove(list) {
    var bad = list.filter(function (c) { return c.up !== "open"; });
    return bad.length ? "at " + bad.length + " of " + list.length + " channels: " + ENDS[bad[0].up] : "";
  }
  lesson({
    id: "wg-row", finished: FINISHED, title: "A row of channels", needs: need("wg-channel"),
    goal: "The six channels of this block stand equally far apart. Make them pairs by changing the place $cx of each channel: 1.42 µm from middle to middle inside a pair, 1.69 µm from one pair to the next.",
    physics: "Light in one waveguide reaches a little way out of it. When a second one is close, the light goes over to it and comes back: the two are coupled. A small distance couples them strongly, a larger one weakly. So the distances of the channels are the design of the device.\n\nA row with two distances in turn, short, long, short, long, is called an SSH chain. Physicists use it to study light that stays at one place of the row and does not spread. The group in Kaiserslautern printed such rows: channels with a radius of 0.52 µm, 1.42 µm and 1.69 µm apart, in a block 833 µm high (Fedorova, Jörg, von Freymann and others, Light Sci. Appl. 8, 2019, doi 10.1038/s41377-019-0172-8). In their rows of 29 channels the one in the middle has the long distance on both sides.\n\nYours is a short piece of such a row: true sizes across, but only 2.4 µm high.",
    view: { z: 1.2, axis: "y", at: 0 }, look: { azimuth: 20, elevation: 40 }, module: M("19-waveguides", "Waveguides"),
    starter: job("Build 4: six channels in a row", [
      "var $r = 0.52       % of a channel, µm",
      "var $short = 1.42   % inside a pair",
      "var $long = 1.69    % pair to pair",
      "var $hatch = 0.15   % between lines",
      "var $slice = 0.3    % between layers",
      "% the block: half length, half width",
      "var $x1 = 5",
      "var $y1 = 1.2",
      "var $x0 = -$x1",
      "var $cx = 0         % of a channel",
      "var $d = 0",
      "var $a = 0",
      "var $b = 0",
      "var $y = 0",
      "var $z = 0",
      "var $l = 0",
      "var $j = 0",
      "var $k = 0",
      "",
      "for $l = 0 to 7",
      "  set $z = 0.1 + $l * $slice",
      "  for $j = 0 to 16",
      "    set $y = $j * $hatch - $y1",
      "    set $d = $r * $r - $y * $y",
      "    % here the next piece begins",
      "    set $a = $x0",
      "    if $d > 0",
      "      % stop at every channel",
      "      for $k = 0 to 5",
      "        % the middle of channel $k",
      "        set $cx = ($k - 2.5) * 1.6",
      "        set $b = $cx - sqrt($d)",
      "        $a $y $z",
      "        $b $y $z",
      "        Write",
      "        set $a = $cx + sqrt($d)",
      "      end",
      "    end",
      "    $a $y $z",
      "    $x1 $y $z",
      "    Write",
      "  end",
      "end",
    ]),
    solution: null,
    hints: [
      "Look at the level cut. All five distances are 1.6 µm. The channels are counted from $k = 0: channels 0 and 1 are the first pair, 2 and 3 the second, 4 and 5 the third.",
      "The number of the pair is  floor($k / 2) : 0, 0, 1, 1, 2, 2. From one pair to the next it is one short and one long distance,  $short + $long .",
      "The second channel of a pair stands $short further along x than the first. mod($k, 2) is 0 for the first and 1 for the second. So first  set $cx = floor($k / 2) * 3.11 , and then:  if mod($k, 2) == 1 , then  set $cx = $cx + $short , then  end .",
      "Now the row begins at x = 0 and sticks out of the block on one side. Move it to the middle: take away half its length,  set $cx = $cx - 3.82 . (3.11 is one short and one long distance, 3.82 is half the way from the first channel to the last.)",
    ],
    check: function (s) {
      var h = hollow(s), ch = h ? h.channels : [], n = ch.length, S = 1.42, B = 1.69, gaps = [], line = 0, rad = new Range(), round = 0;
      if (n > 1) {
        var ax = longAxis(ch.map(function (c) { return [c.x, c.y, 0]; })), d = ax.dir;
        var t = ch.map(function (c) { var x = c.x - ax.centre[0], y = c.y - ax.centre[1]; line = Math.max(line, Math.abs(x * d[1] - y * d[0])); return x * d[0] + y * d[1]; }).sort(function (a, b) { return a - b; });
        for (var i = 1; i < t.length; i++) gaps.push(t[i] - t[i - 1]);
      }
      ch.forEach(function (c) { rad.add(c.radius.mean); round = Math.max(round, c.round); });
      var near = function (v, w) { return Math.abs(v - w) <= 0.05; }, turns = function (one, two) { return gaps.every(function (g, i) { return near(g, i % 2 ? two : one); }); };
      var pairs = n > 1 && line < 0.06 && (turns(S, B) || turns(B, S)), high = shutAbove(ch), same = gaps.length > 1 && Math.max.apply(null, gaps) - Math.min.apply(null, gaps) < 0.06;
      return [
        { ok: n >= 6 && !high, text: "A block with six channels or more, all open at the top" + (!h ? tooLarge(s) : !n ? " (" + noChannels(s, h) + ")" : high ? " (now " + high + ")" : " (now " + n + ")") },
        { ok: pairs, pending: n < 2, text: "One row of pairs: 1.42 µm and 1.69 µm in turn, from middle to middle" + (n < 2 || pairs ? "" : line >= 0.06 ? " (now the channels do not stand in one line)" : same ? " (now all distances are " + fmt(gaps[0], 2) + " µm)" : " (now " + gaps.map(function (g) { return fmt(g, 2); }).join(", ") + " µm)") },
        { ok: n > 0 && rad.lo >= 0.47 && rad.hi <= 0.57 && round <= 1.25, pending: !n, text: "The channels are round, with a radius of 0.47 to 0.57 µm" + (n ? " (now " + rad.text() + " µm" + (round > 1.25 ? ", and not round" : "") + ")" : "") },
        wholeBlock(h),
        stands(s, "The block"),
      ];
    },
    next: "Between the two channels of a pair a wall of only 0.38 µm is left. Set $short to 1.2 and read the list: the wall has holes, and the two channels run together. How thin a real wall may be has to be tested on the machine.",
  });
  byId("wg-row").solution = byId("wg-row").starter.replace("Build 4: six channels in a row", "Build 4: three pairs of channels")
    .replace("        % the middle of channel $k\n        set $cx = ($k - 2.5) * 1.6\n", "        % the middle of channel $k:\n        % first its pair, then its side\n        set $cx = floor($k / 2) * $pair\n        if mod($k, 2) == 1\n          set $cx = $cx + $short\n        end\n        set $cx = $cx - $mid\n")
    .replace("var $hatch = 0.15", "% from pair to pair, and half the row\nvar $pair = $short + $long\nvar $mid = $pair + $short / 2\nvar $hatch = 0.15");

  // 5 ---------------------------------------------------------------------------------------
  lesson({
    id: "wg-honeycomb", finished: FINISHED, title: "A honeycomb of channels", needs: need("wg-row"),
    goal: "The twelve channels of this block stand on a square grid. Put them on a honeycomb by changing the three numbers $dx, $dy and $zig: every channel has at most three neighbours, all 1.65 µm away and 120 degrees apart.",
    physics: "The arrangement of the channels decides where the light can go. On a square grid a channel inside the array has four neighbours, on a honeycomb three. The arrays of the group stand on a honeycomb (" + PAPER + "): 1.65 µm from middle to middle, with channels of 0.37 µm radius. The whole array has about 400 of them; you write twelve.\n\nA honeycomb can be built from zigzag rows. Along x the columns stand √3/2 of the spacing apart. The channels of a row step to and fro along y by a quarter of the spacing. The next row lies one and a half spacings further along y and starts with the opposite step.\n\nThe script can do the zigzag already: $s is +1 or −1 in turn, and $zig says how far a channel steps aside. Now $zig is 0.",
    view: { z: 1.2, axis: "y", at: 0.41 }, look: { azimuth: 28, elevation: 52 }, module: M("19-waveguides", "Waveguides"),
    starter: block({ title: "Build 5: channels on a square grid", cols: 4, rows: 3, layers: 7, square: true }),
    solution: block({ title: "Build 5: channels on a honeycomb", cols: 4, rows: 3, layers: 7 }),
    hints: [
      "Look at the level cut. Draw a honeycomb on paper: six channels around an empty place. The one in the middle of a square grid has four neighbours, one too many.",
      "The columns stand closer together than on the square grid: √3/2 of the spacing, 1.43 µm. In GWL a square root is sqrt:  var $dx = $spacing * sqrt(3) / 2 .",
      "The rows stand further apart: one and a half spacings, 2.475 µm. So  var $dy = $spacing * 1.5 .",
      "The zigzag: each channel steps a quarter of the spacing to one side, and the next one to the other side. So  var $zig = $spacing / 4 .",
    ],
    check: function (s) {
      var h = hollow(s), ch = h ? h.channels : [], n = ch.length, near = new Range(), rad = new Range(), most = 0, inner = 0, crooked = 0, lonely = 0;
      var P = ch.map(function (c) { rad.add(c.radius.mean); return [c.x, c.y]; }), dist = function (a, b) { return Math.hypot(a[0] - b[0], a[1] - b[1]); };
      if (n > 1) {
        P.forEach(function (a) { var m = Infinity; P.forEach(function (b) { if (b !== a) m = Math.min(m, dist(a, b)); }); near.add(m); });
        P.forEach(function (a) {
          var around = P.filter(function (b) { return b !== a && dist(a, b) < 1.65 * 1.15; });
          most = Math.max(most, around.length); if (!around.length) lonely++;
          if (around.length === 3) inner++;
          around.forEach(function (b, i) { around.forEach(function (d, j) {
            if (j <= i) return;
            var w = Math.abs(Math.atan2(b[1] - a[1], b[0] - a[0]) - Math.atan2(d[1] - a[1], d[0] - a[0])) * 180 / Math.PI; if (w > 180) w = 360 - w;
            if (Math.abs(w - 120) > 6) crooked++;
          }); });
        });
      }
      var high = shutAbove(ch), few = n < 2;
      return [
        { ok: n >= 12 && !high && rad.lo >= 0.31 && rad.hi <= 0.43, text: "A block with at least twelve channels of about 0.37 µm radius, open at the top" + (!h ? tooLarge(s) : !n ? " (" + noChannels(s, h) + ")" : " (now " + n + (high ? "; " + high : rad.lo < 0.31 || rad.hi > 0.43 ? " with " + rad.text() + " µm" : "") + ")") },
        { ok: !few && near.lo >= 1.6 && near.hi <= 1.7, pending: few, text: "Every channel has its nearest neighbour 1.65 µm away" + (few ? "" : " (now " + near.text() + " µm)") },
        { ok: !few && most === 3 && inner >= 1 && !crooked && !lonely, pending: few, text: "At most three neighbours, 120 degrees apart" + (few ? "" : most > 3 ? " (now a channel has " + most + " neighbours)" : crooked || lonely ? " (now some directions do not fit: check the zigzag)" : most < 3 ? " (now a channel has " + most + " at most)" : "") },
        wholeBlock(h),
        stands(s, "The block"),
      ];
    },
    next: "Set $cols to 6: the array grows, and nothing else has to change. In the next lesson the channels no longer go straight up.",
  });

  // 6 ---------------------------------------------------------------------------------------
  var LEAN = { speed: 2 * Math.PI * SETS.strong.R / SETS.strong.Z, turn: 360 / SETS.strong.Z };      // 0.066 µm per µm, 4.2 degrees per µm
  lesson({
    id: "wg-helix", finished: FINISHED, title: "Channels that lean", needs: need("curves", "wg-honeycomb"),
    goal: "The channels of this block go straight up. Let all of them lean together, with $ox and $oy, as the slim helix of the real sample does: radius 0.89 µm, one full turn in 85 µm of height.",
    physics: "The light runs upwards through the channels. When the channels are helices, the light feels as if the array changed in time, again and again. The group used this to guide light along the edge of the array (" + PAPER + ").\n\nA helix is easy to write in layers. Every layer has the same holes, only moved a little. At the height z the way on the helix is at the angle 2π·z / 85 µm, so a channel has moved by 0.89·cos − 0.89 along x and by 0.89·sin along y.\n\nYour block is 5.1 µm high, about one seventeenth of a turn. So you will not see a spiral. You see channels that lean: 0.066 µm to the side for every µm of height, and this direction turns by 4.2 degrees per µm. The real block is 467.5 µm high (5.5 turns). Between the channels stand walls of only 0.42 µm. They stay as thick as they are, because all channels lean together.",
    view: { z: 2.5, axis: "x", at: 0 }, look: { azimuth: 62, elevation: 30 }, cut: { axis: "x", at: 0 }, module: M("19-waveguides", "Waveguides"),
    starter: block({ title: "Build 6: straight channels", set: "strong", cols: 3, rows: 2, layers: 17, edge: 0.8, lean: "start" }),
    solution: block({ title: "Build 6: channels on a helix", set: "strong", cols: 3, rows: 2, layers: 17, edge: 0.8, lean: "helix" }),
    hints: [
      "Only the two lines in the layer loop that set $ox and $oy have to change. They must depend on the height $z. Everything below them uses $ox and $oy already.",
      "First the angle of the layer: one full turn, 2 * $pi, for every $pitch of height. So  set $f = 2 * $pi * $z / $pitch , and at the top  var $f = 0 .",
      "Then  set $oy = $turn * sin($f)  and  set $ox = $turn * cos($f) - $turn . The last part keeps the channels at their places in the first layer, where the cosine is 1.",
      "Look at the upright cut through x = 0: both channels in it should lean to the same side, by about a third of a micrometre from bottom to top. If they swing to and fro, the angle was meant in degrees: sin and cos count in radians.",
    ],
    check: function (s) {
      var h = hollow(s), ch = h ? h.channels : [], n = ch.length, q = lean(h), rad = new Range(), near = new Range(), high = shutAbove(ch), tall = h ? h.top - h.bottom : 0;
      ch.forEach(function (c) { rad.add(c.radius.mean); var m = Infinity; ch.forEach(function (d) { if (d !== c) m = Math.min(m, Math.hypot(c.x - d.x, c.y - d.y)); }); if (isFinite(m)) near.add(m); });
      var W = LEAN.speed, turn = q ? Math.abs(q.turn) : 0, right = !!q && Math.abs(q.speed - W) <= 0.12 * W, bends = !!q && Math.abs(turn - LEAN.turn) <= 1.3;
      var together = !!q && q.apart <= 0.06, lost = n > 0 && !q, rim = n ? outerWall(h) : null, whole = wholeBlock(h);
      return [
        { ok: n >= 6 && !high && tall >= 4.5 && rad.lo >= 0.43 && rad.hi <= 0.55 && near.lo >= 1.35 && near.hi <= 1.45, text: "A block at least 4.5 µm high with six channels: 0.49 µm radius, 1.40 µm apart, open at the top" + (!h ? tooLarge(s) : tall < 1 && sunk(s) ? " (now it is only " + fmt(tall, 1) + " µm high: " + sunk(s) + ")" : !n ? " (" + noChannels(s, h) + ")" : high ? " (now " + high + ")" : " (now " + n + " channels, " + rad.text() + " µm and " + near.text() + " µm, " + fmt(tall, 1) + " µm high)") },
        { ok: together, pending: !n, text: "All channels lean together, so the walls between them keep their thickness" + (lost ? " (now a channel ends or runs into another one)" : q && !together ? " (now one leaves the way of the others by " + fmt(q.apart, 2) + " µm)" : "") },
        { ok: together && right, pending: !q, text: "They lean by 0.066 µm per µm of height" + (!q || right ? "" : q.speed < 0.006 ? " (now they go straight up)" : " (now " + fmt(q.speed, 3) + " µm)") },
        { ok: together && right && bends, pending: !q || !right, text: "They follow the helix: the direction turns by about 4 degrees per µm" + (!right ? "" : turn < 1.5 ? " (now they lean along a straight line)" : " (now " + fmt(turn, 1) + " degrees, one full turn in " + fmt(q.pitch, 0) + " µm)") },
        // a helix that does not begin at the place of its channel carries all channels to one side of the block: their
        // rings may still close them there, but outside them only the thickness of one line is left
        // (a right helix leans by 0.3 µm from bottom to top: a difference of 0.6 between two opposite edges is more than that)
        { ok: whole.ok && !!rim && rim.wall >= 0.3, text: whole.text + (rim ? ", with a wall of at least 0.3 µm outside every channel" + (whole.ok && rim.wall < 0.3 ? " (now only " + fmt(Math.floor(100 * Math.max(0, rim.wall)) / 100, 2) + " µm: " + (rim.other - rim.wall < 0.6 ? "the edge of the block is thin, make $edge larger" : "all channels stand too far to one side" + (rim.along === "x" ? ". A cosine begins at 1, not at 0: take $turn away from $ox" : "")) + ")" : "") : "") },
        stands(s, "The block"),
      ];
    },
    next: "Put a minus sign before the sine: the helices turn the other way round. The paper has a second set of numbers, with channels that lean less: $spacing 1.65, $r 0.37, $turn 0.36 and $pitch 72. Work out how far these lean per micrometre: 2π·0.36 / 72. The check here asks for the first set, so it will not pass.",
  });

  // 7 ---------------------------------------------------------------------------------------
  lesson({
    id: "wg-block", finished: FINISHED, title: "A hollow block on a grid", needs: need("wg-honeycomb"),
    goal: "This block stands flat on the glass, so the lower ends of its four channels are shut. Put it on a grid of crossed bars that is written first, so that every channel is open below and above, and a liquid can leave under the block to all four sides.",
    physics: "A channel can only be washed out and filled well when both its ends are open: liquid goes in at one end, and what was inside leaves at the other. The group puts its blocks on a grid of crossed bars. The paper says that this makes the shrinking even and helps to get the unhardened resist out of the channels (" + PAPER + "). Under the blocks of the group the grid is 20 µm high (C. Jörg, doctoral thesis, TU Kaiserslautern, 2019, p. 40). Yours is 1.6 µm high; its bars are chosen for the simulator.\n\nThe order of writing matters: the grid comes first. A block that is begun before its grid stands would be written into liquid resist and drift away. The simulator does not show that, so the check looks at the order.\n\nThe real block is 468 µm high and has slim helices; you build a short straight section of 2.4 µm, so that the simulator can follow. The real height is more than the piezo reaches (about 300 µm), so a real job of that height needs the z-drive of basic lesson 12.",
    view: { z: 2, axis: "x", at: 0.71 }, look: { azimuth: 52, elevation: 16 }, cut: { axis: "x", at: 0.71 }, module: M("20-infiltration", "Infiltration"),
    starter: block({ title: "Build 7: a block on the glass", cols: 2, rows: 2, layers: 8, grid: 0 }),
    solution: block({ title: "Build 7: a hollow block on a grid", cols: 2, rows: 2, layers: 8, grid: 1.6, bars: true }),
    hints: [
      "Set $grid to 1.6 and look: the block now floats in the liquid and washes away. It needs something to stand on, written before the block.",
      "First the bars along y, on the glass, in the lower half of the grid. The outer sides of the block are a good place: their middles are at  ($k - $cols / 2) * $dx , for $k = 0 and $k = 2. A bar is three lines side by side, 0.12 µm apart, from $y0 to $y1, in three layers: z = 0.1, 0.35 and 0.6.",
      "Then the bars along x, on top of the first ones, up to the block: four layers, z = 0.8, 1.05, 1.3 and 1.55. They lie between the rows of channels, at  ($m - $rows / 2) * $dy  for $m = 0, 1 and 2. The first and the last would stick out of the block, so move them in: to $y0 + 0.2 and to $y1 - 0.2.",
      "Each kind of bar takes three loops. For the bars along y: layers  for $l = 0 to 2 , bars  for $k = 0 to 2 step 2 , lines  for $i = 0 to 2 . Inside:  set $z = 0.1 + $l * 0.25 , then  set $x = ($k - $cols / 2) * $dx + ($i - 1) * 0.12 , then the points  $x $y0 $z  and  $x $y1 $z , then Write.",
    ],
    check: function (s) {
      var h = hollow(s), ch = h ? numbered(h.channels) : [], n = ch.length, order = feetFirst(s, h), ways = waysOut(s, h), bars = barsUnder(s, h);
      var low = endsText(ch, "down", h && h.bottom > 0.3 ? SEALED : ENDS), high = endsText(ch, "up", ENDS), rad = new Range(), crossed = !!bars && bars.x && bars.y;
      ch.forEach(function (c) { rad.add(c.radius.min); rad.add(c.radius.max); });
      // the channels of a lifted block whose narrowest place is their lower end: a bar lies under them. The line
      // "open below" may still be ticked (a way out of 0.3 µm is left beside the bar), so this is said as what it is
      var under = h && h.bottom > 0.3 ? ch.filter(function (c) { return c.radius.min < 0.29 && c.radius.max >= 0.29 && c._mouth[3] <= c.radius.min + 0.05; }) : [];
      return [
        { ok: n >= 4, text: "A block with at least four channels" + (h ? n ? " (now " + n + ")" : " (" + noChannels(s, h) + ")" : tooLarge(s)) },
        { ok: n >= 4 && !low && !high, text: "Every channel is open below and above, with a way out at least " + fmt(ROOM, 1) + " µm wide and high" + (n && low ? " (now " + low + ")" : n && high ? " (now " + high + ")" : "") },
        { ok: !!ways && ways.all && crossed, pending: !ways, text: "Under the block lie bars in both directions, and a liquid can leave to all four sides" + (ways && ways.all && !crossed ? " (now " + (!bars || !bars.any ? "nothing stands under the block" : bars.x || bars.y ? "the bars run through only along " + (bars.x ? "x" : "y") : "separate posts stand there: a grid is made of bars that run through from side to side") + ")" : ways && !ways.all ? ways.sides.length === 4 ? " (now not from every channel)" : " (now only to " + ways.sides.join(" and ") + ": bars in two directions, one kind on top of the other, leave all sides open)" : "") },
        { ok: n >= 4 && rad.lo >= 0.29 && rad.hi <= 0.45 && h.top - h.bottom >= 2, text: "The channels keep their radius of about 0.37 µm over at least 2 µm of height" + (n ? " (now " + rad.text() + " µm over " + fmt(h.top - h.bottom, 1) + " µm" + (under.length ? ": a bar lies under " + names(under) + " and covers a part of the lower end, even where a way out is left beside it. Put the bars between the channels" : "") + ")" : "") },
        wholeBlock(h),
        // the order of writing: there is nothing to judge as long as nothing lies under the block
        { ok: !!order && order.ok, pending: !order, text: "The grid is written before the block" + (order && !order.ok ? " (now the block is begun before its grid is finished. On the machine it would be written into liquid and drift away; the simulator does not show that)" : "") },
        stands(s, "Everything"),
      ];
    },
    next: "Set $cols to 4: the block, its channels and its grid grow together. On the real machine the first layer of the block spans gaps of about two micrometres between the bars, with only liquid behind it; whether it keeps its shape has to be tested. A real block is also written larger than it should be, because it shrinks: in the group about 90 % stayed sideways and 85 % in height (C. Jörg, doctoral thesis, TU Kaiserslautern, 2019, p. 40). A long, narrow channel also needs a long development: the paper names about 45 minutes in PGMEA and 30 minutes in isopropanol for its block.",
  });

  // 8 ---------------------------------------------------------------------------------------
  // the channels of a honeycomb of 3 x 2 (numbers 1 to 6, spacing 1.65 µm) that are not there: the pattern is laid on the
  // channels that were found, in every way that puts one of them on one of its places. -> { missing: [numbers], at: [places] } or null
  function missingOf(ch) {
    var a = 1.65, dx = a * Math.sqrt(3) / 2, dy = 1.5 * a, best = null;
    [1, -1].forEach(function (sign) {
      var P = [], m, k; for (m = 0; m < 2; m++) for (k = 0; k < 3; k++) P.push([(k - 1) * dx, (m - 0.5) * dy + sign * ((k + m) % 2 ? -1 : 1) * a / 4]);
      ch.forEach(function (c) { P.forEach(function (p) {
        var x = c.x - p[0], y = c.y - p[1], free = [], err = 0;
        P.forEach(function (q, i) { var d = Infinity; ch.forEach(function (e) { d = Math.min(d, Math.hypot(e.x - x - q[0], e.y - y - q[1])); }); if (d < 0.2) err += d; else free.push(i + 1); });
        if (!best || free.length < best.missing.length || (free.length === best.missing.length && err < best.err)) best = { missing: free, err: err, at: free.map(function (i) { return [P[i - 1][0] + x, P[i - 1][1] + y]; }) };
      }); });
    });
    return best && best.missing.length === 6 - ch.length ? best : null;
  }
  lesson({
    id: "wg-select", finished: FINISHED, title: "Tell the channels apart", needs: need("wg-block"),
    goal: "Under a microscope this block looks the same when it is turned round, so nobody can say which channel is which. Write a mark, a small fin that sticks out at the corner of channel 1 (small x, small y), and then leave out channel 2 and no other: its place stays solid.",
    physics: "Whoever wants to change, look at or fill a single channel must be able to name it. So the script gives every channel a number, $m * $cols + $k + 1, from its row $m and its column $k; the log lists all numbers with their places. The mark ties these numbers to the real block.\n\nThe group did this with a purpose. In some of its blocks one channel at the edge is different: it is missing, or it goes straight up between the helices, or it turns the other way round, or it starts half a turn late (" + PAPER + "; C. Jörg, doctoral thesis, TU Kaiserslautern, 2019, p. 76). Then they looked whether the light that runs along the edge still gets past this place. Yours is the block with a missing channel.\n\nWithout the mark you could not say whether channel 2 or channel 5 is missing: turn the block round, and the one becomes the other.",
    note: "Selective infiltration: only chosen channels are filled. In the laboratory a printed base between the glass and the block does the sorting (A. Bayazeed, bachelor thesis, TU Kaiserslautern, 2020, p. 31 to 40). The needle does not reach single channels. It is far too big, and it only brings a drop to the base. The base leads each liquid to its own channels. The next track builds the base, part by part; its last lesson carries a small block of its own, with four channels and without numbers.",
    module: M("20-infiltration", "Infiltration"),
    view: { z: 3, axis: "y", at: -0.82 }, look: { azimuth: 24, elevation: 46 },
    starter: block({ title: "Build 8: which channel is which?", cols: 3, rows: 2, layers: 8, grid: 1.6, bars: true, map: true }),
    solution: block({ title: "Build 8: a marked, numbered block", cols: 3, rows: 2, layers: 8, grid: 1.6, bars: true, map: true, mark: true, miss: 2 }),
    hints: [
      "The mark: in every layer of the block, three short lines beside each other, from x = $x0 - 0.5 to $x0, close to y = $y0. Put them at the start of the layer loop. Inside  for $i = 0 to 2 :  set $y = $y0 + $i * 0.15 ,  set $x = $x0 - 0.5 , the points  $x $y $z  and  $x0 $y $z , then Write.",
      "The channel: a line is split only when $d is greater than 0. Set $d to 0 for the channel that you leave out, and the lines run straight through its place.",
      "Before  if $d > 0  put:  set $n = $m * $cols + $k + 1 , then  if $n == 2 , then  set $d = 0 , then  end .",
      "The ring around channel 2 is still written. It lies in solid polymer and gives it more light than it needs. Put an if around it in the same way: after the line  set $cy = $cy + $s * $zig  of the ring, work out $n, and write the ring only  if $n != 2 .",
    ],
    check: function (s) {
      var h = hollow(s), ch = h ? numbered(h.channels) : [], n = ch.length, m = n ? markOf(h) : { corner: null };
      var gone = n > 1 && n < 6 ? missingOf(ch) : null, only = !!gone && gone.missing.length === 1 && gone.missing[0] === 2, at = null;
      // its place is polymer over the whole height of the block, not a hole that was closed somewhere
      var solid = only && [0.2, 0.5, 0.8].every(function (t) { var z = h.bottom + t * (h.top - h.bottom), p = gone.at[0]; for (var g = 0; g < 9; g++) { var r = g ? 0.25 : 0, a = g * Math.PI / 4; if (s.field.sample(p[0] + r * Math.cos(a), p[1] + r * Math.sin(a), z) < 1) return false; } return true; });
      if (m.corner) at = ch.slice().sort(function (a, b) { return (b.x * m.corner[0] + b.y * m.corner[1]) - (a.x * m.corner[0] + a.y * m.corner[1]); })[0];
      var good = !!m.corner && m.corner[0] < 0 && m.corner[1] < 0, high = endsText(ch, "up", ENDS), low = endsText(ch, "down", h && h.bottom > 0.3 ? SEALED : ENDS), what = high || low;
      // (the numbers of the list are those of the whole block; while a channel is missing, the others are named without them)
      if (what && n !== 6) what = "at " + ch.filter(function (c) { return c.up !== "open" || c.down !== "open"; }).length + " of " + n + " channels" + what.slice(what.indexOf(":"));
      return [
        { ok: good, text: "A mark sticks out at the corner of channel 1" + (!h ? tooLarge(s) : !n ? " (" + noChannels(s, h) + ")" : good ? "" : m.corner ? " (now it is at the corner with " + (m.corner[0] < 0 ? "small x" : "large x") + " and " + (m.corner[1] < 0 ? "small y" : "large y") + ")" : m.same ? " (now the same mark stands at several corners)" : " (now the outline has no mark)") },
        { ok: only && solid, pending: !n, text: "Channel 2, and only channel 2, is missing: its place is solid" + (!n ? "" : n >= 6 ? " (now all " + n + " channels are there)" : only ? solid ? "" : " (now its place is not solid all the way up)" : gone ? " (now missing: channel" + (gone.missing.length > 1 ? "s " : " ") + gone.missing.join(", ") + ")" : " (now " + n + " channels, and they do not stand on the honeycomb of the start)") },
        { ok: n >= 5 && !what, pending: !n, text: "All other channels are open at both ends, and no wall has a hole" + (what ? " (now " + what + ")" : "") },
        wholeBlock(h),
        stands(s, "Everything"),
      ];
    },
    next: "Leave out channel 1 instead and turn the 3D picture by half a turn: without the mark nobody could tell it from channel 6. Then put the number back to 0: now all six are there, and the mark still says which is which. A block like this one stands on a base that sorts two liquids. The track “Build the infiltration base” builds the parts of such a base. Before you print it for real: power, speed, line distances and washing out all have to be tested on your machine.",
  });

  // 9 ---------------------------------------------------------------------------------------
  function twoPowers(title, split) {
    var disc = [
      "% the cores, on top of the block:",
      "% a second time at the same place",
      "LaserPower $high"];
    return job(title, [
      "var $low = 45       % the block, percent",
      "var $high = 75      % the cores, percent",
      "var $r = 1.3        % of a core, µm",
      "% the chain: 4 µm from core to core,",
      "% to and fro at 45 degrees",
      "var $dx = 4 * cos(3.14159265 / 4)",
      "% the block: half length, half width",
      "var $x1 = 5",
      "var $y1 = 3.4",
      "var $x0 = -$x1",
      "var $hatch = 0.2",
      "var $slice = 0.3",
      "var $cx = 0         % middle of a core",
      "var $cy = 0",
      "var $v = 0",
      "var $d = 0",
      "var $a = 0",
      "var $b = 0",
      "var $y = 0",
      "var $z = 0",
      "var $l = 0",
      "var $j = 0",
      "var $k = 0",
      "",
      "for $l = 0 to 6",
      "  set $z = 0.1 + $l * $slice",
    ].concat(split ? [
      "  for $j = 0 to 34",
      "    set $y = $j * $hatch - $y1",
      "    % here the next piece begins",
      "    set $a = $x0",
      "    for $k = 0 to 2",
      "      set $cx = ($k - 1) * $dx",
      "      set $cy = (mod($k, 2) - 0.5) * $dx",
      "      set $v = $y - $cy",
      "      set $d = $r * $r - $v * $v",
      "      if $d > 0",
      "        % up to the core: low power",
      "        set $b = $cx - sqrt($d)",
      "        LaserPower $low",
      "        $a $y $z",
      "        $b $y $z",
      "        Write",
      "        % through the core: high power",
      "        set $a = $cx + sqrt($d)",
      "        LaserPower $high",
      "        $b $y $z",
      "        $a $y $z",
      "        Write",
      "      end",
      "    end",
      "    % the rest of the line",
      "    LaserPower $low",
      "    $a $y $z",
      "    $x1 $y $z",
      "    Write",
      "  end",
      "end",
    ] : [
      "  % the whole block",
      "  LaserPower $low",
      "  for $j = 0 to 34",
      "    set $y = $j * $hatch - $y1",
      "    $x0 $y $z",
      "    $x1 $y $z",
      "    Write",
      "  end",
      "  % the cores, once more on top of it",
      "  LaserPower $high",
      "  for $k = 0 to 2",
      "    set $cx = ($k - 1) * $dx",
      "    set $cy = (mod($k, 2) - 0.5) * $dx",
      "    for $j = 0 to 34",
      "      set $y = $j * $hatch - $y1",
      "      set $v = $y - $cy",
      "      set $d = $r * $r - $v * $v",
      "      if $d > 0",
      "        set $a = $cx - sqrt($d)",
      "        set $b = $cx + sqrt($d)",
      "        $a $y $z",
      "        $b $y $z",
      "        Write",
      "      end",
      "    end",
      "  end",
      "end",
    ]));
  }
  lesson({
    id: "wg-twopower", title: "Two powers, one resist", needs: need("threshold", "wg-row"),
    goal: "The cores of this block get more light than the rest, but the script writes them on top of a finished block, so they get their light twice. Write every place once: go along each line of the block, and change the power where the line enters and leaves a core.",
    physics: "More light makes a denser polymer with a slightly higher refractive index. So a waveguide can be written into a block of the same resist: a core with high power, everything around it with low power, just enough to harden. No channel has to be washed out or filled.\n\nThe group writes such chains in IP-Dip: cores of 1.3 µm radius, 4 µm apart, 2 mm long. The laser runs with 75 % in the cores and 32 % around them, where 100 % is 55 mW in front of the objective and 30 % is the threshold. The refractive index differs by only about 0.006 (Schulz, Jörg and von Freymann, Optics Express 30, 9869, 2022, doi 10.1364/OE.447921).\n\nThe percent of the simulator are not those of the machine: here the block takes 45 % to close. And the simulator knows no refractive index. What you can see is the net dose. The picture opens cut open, 1 µm above the glass: the cores are lighter than the block, because they got more light.\n\nA place that is written twice gets the light of both passes. Then its dose is no longer the one you chose. And a second pass that lies a little beside the first one blurs the border of the core.",
    view: { z: 1, axis: "y", at: -1.41 }, look: { azimuth: 24, elevation: 52 }, cut: { axis: "z", at: 1 }, module: M("19-waveguides", "Waveguides"),
    starter: twoPowers("Build 9: cores on top of a block", false),
    solution: twoPowers("Build 9: cores in a block", true),
    hints: [
      "The list tells you how much path lies in the cores: twice as much as around them. The whole second part of the layer, with $high, has to go. Its lines move into the first part.",
      "A line of the block at the height $y meets a core where  $d = $r * $r - $v * $v  is greater than 0, with  $v = $y - $cy . That is the same sum as for the channel of lesson 3. There you left the piece out. Here you write it, with more power.",
      "Inside the loop over the lines:  set $a = $x0 , then a loop over the cores,  for $k = 0 to 2 . For a core that the line meets there are two pieces: from $a to  $cx - sqrt($d)  with $low, and from there to  $cx + sqrt($d)  with $high. The end of the second piece is the new $a.",
      "After the loop over the cores comes the rest of the line: LaserPower $low, from $a to $x1. LaserPower holds for the next Write, so set it before the points of each piece.",
    ],
    check: function (s) {
      var h = hollow(s), q = strongCores(s), n = q ? q.cores.length : 0, holes = h ? h.channels.length : 0, r = new Range(), long = 0, once = !!q && q.twice > 0.8 && q.twice < 1.25;
      if (q) q.cores.forEach(function (c) { r.add(c.radius); long = Math.max(long, c.round); });
      var solid = !!h && h.pieces === 1 && !holes && !(h.bubbles > 0.004) && h.size[0] >= 6 && h.size[1] >= 4 && h.top >= 1.7;
      var placed = n >= 3 && q.near.lo >= 3.85 && q.near.hi <= 4.15, sized = n > 0 && r.lo >= 1.2 && r.hi <= 1.4 && long <= 1.12;
      return [
        { ok: solid, text: "One solid block without a hole, around all cores" + (!h ? tooLarge(s) : holes && !n ? " (now it has " + holes + (holes > 1 ? " channels" : " channel") + ": the cores are left out instead of written)" : holes || h.bubbles > 0.004 ? " (now liquid is shut in: the low power does not close the block)" : h.pieces > 1 ? " (now there are " + h.pieces + " pieces)" : solid ? "" : " (now " + fmt(h.size[0], 1) + " × " + fmt(h.size[1], 1) + " × " + fmt(h.top, 1) + " µm)") },
        { ok: placed && sized, text: "At least three cores with more light, 1.3 µm in radius, 4 µm from one to the next" + (!q ? "" : !n ? " (now the light is the same everywhere)" : " (now " + n + (n > 1 ? ", " + r.text() + " µm in radius, " + q.near.text() + " µm apart" : ", " + r.text() + " µm in radius") + (long > 1.12 ? ", and not round" : "") + ")") },
        { ok: n > 0 && q.ratio >= 2, pending: !n, text: "The cores have at least twice the net dose of the block" + (n ? " (now " + fmt(q.ratio, 1) + " times)" : "") },
        { ok: n > 0 && once, pending: !n, text: "Every place is written once" + (!n || once ? "" : q.twice >= 1.25 ? " (now " + fmt(q.twice, 1) + " times as much path lies in the cores as around them: they are written on top of the block)" : " (now lines are missing in the cores)") },
        stands(s, "The block"),
      ];
    },
    next: "Set $high to 45: the cores vanish, because the dose is the same everywhere. That is what a waveguide of this kind lives from: a small difference. The paper gives its zigzag chains different angles. Near 40 degrees the direct link to the second neighbour is zero: light gets there only by way of the first one. Try this angle: in the line that sets $dx divide pi by 4.5 in place of 4, because 180 / 4.5 is 40 degrees. The step along y needs a variable of its own then: the same line with sin in place of cos, and its name in the line that sets $cy.",
  });

  /* ---------------------------------------------------------------- the lessons of the base --- */

  var THESIS = "A. Bayazeed, bachelor thesis, TU Kaiserslautern, 2020";
  function baseLesson(l) { lesson(l); l.track = "base"; }
  var FILL = ["var $slice = 0.3    % between layers", "var $hatch = 0.2    % between lines", "var $x = 0", "var $y = 0", "var $z = 0"];

  // 1 ---------------------------------------------------------------------------------------
  baseLesson({
    id: "wg-stoptip", title: "The stop tip", needs: need("loop", "wg-line"),
    goal: "This bar ends in an upright wall. Turn that end into a stop tip: a ramp that falls evenly from the full height of 2 µm down to the glass over about 4 µm. The rest of the bar keeps its height, and the bar stays 2 µm wide up to the tip.",
    physics: "A liquid creeps along the foot of a wall, because it likes to wet the solid. That is how a bar leads the resist to the block. But at the end of the bar the liquid must stop, or it runs round to the other side. A ramp does this. The bar gets lower and lower, so there is less and less solid to wet. To go on, the liquid would have to make its own free surface larger, and that costs work (thesis, p. 18 and 33).\n\nYou print a ramp as you print everything: in layers. Every layer is a little shorter than the one below.\n\nWith tunnels and stop tips together the liquid went only where it should in 80 % of the cases (p. 34). The thesis does not say how many samples that were. The lab shows the shape, not the liquid.",
    view: { z: 1, axis: "y", at: 0 }, look: { azimuth: 24, elevation: 20 }, module: M("20-infiltration", "Infiltration"),
    sizes: [["Width of the bar", 20, 2, "figure", 34], ["Height of the bar", 20, 2, "figure", 34], ["Length of the ramp", 40, 4, "figure", 34]],
    starter: job("Base 1: a bar with an upright end", [
      "var $w = 2          % width of the bar",
      "var $h = 2          % its height",
      "% the top is flat up to here",
      "var $full = 1",
      "% the outermost lines, at each side",
      "var $side = $w / 2 - 0.1",
      "var $end = 0        % end of a layer"].concat(FILL, [
      "",
      "for $z = 0.1 to $h step $slice",
      "  % every layer is as long as the first",
      "  set $end = $full",
      "  for $y = -$side to $side step $hatch",
      "    -5 $y $z",
      "    $end $y $z",
      "    Write",
      "  end",
      "end"])),
    solution: job("Base 1: a bar with a stop tip", [
      "var $w = 2          % width of the bar",
      "var $h = 2          % its height",
      "% the top is flat up to here",
      "var $full = 1",
      "var $ramp = 4       % length of the ramp",
      "% how much of the ramp is left:",
      "% 1 at the glass, 0 at the top",
      "var $part = 0",
      "% the outermost lines, at each side",
      "var $side = $w / 2 - 0.1",
      "var $end = 0        % end of a layer"].concat(FILL, [
      "",
      "for $z = 0.1 to $h step $slice",
      "  % long at the glass, short at the top",
      "  set $part = 1 - $z / $h",
      "  set $end = $full + $ramp * $part",
      "  for $y = -$side to $side step $hatch",
      "    -5 $y $z",
      "    $end $y $z",
      "    Write",
      "  end",
      "end"])),
    hints: [
      "Look at the upright cut under the print: the right end is a wall. Only one line of the script says where a layer ends:  set $end = $full .",
      "$z / $h grows from 0 at the glass to 1 at the top. So  1 - $z / $h  is 1 at the glass and 0 at the top. That is how much of the ramp a layer still needs.",
      "Declare two variables at the top:  var $ramp = 4 , the length of the ramp, and  var $part = 0 .",
      "Then put into the loop over the layers:  set $part = 1 - $z / $h , and change the next line to  set $end = $full + $ramp * $part .",
    ],
    check: function (s) {
      var q = stopTip(s), t = q && q.tip, bar = !!q && q.full >= 1.8 && q.full <= 2.6 && q.wide.within(1.7, 2.4) && q.long >= 2;
      // the second line judges the length of the ramp, the third its shape
      var even = !!q && !t.hangs && t.ramp >= 0.5 && t.low <= 0.75 && t.step <= 0.65 && t.rises <= 0.15;
      // the width is measured at the glass, around the middle of the bar: nothing may lie there
      var low = q && !q.wide.any() ? sunk(s) : "", size = !q ? nothing(s) : q.wide.any() ? " (now " + q.wide.text(1) + " µm wide, " + fmt(q.full, 1) + " µm high" + (q.long < 2 ? ", with full height over only " + fmt(q.long, 1) + " µm" : "") + ")" :
        " (now no polymer lies on the glass around its middle, so there is no width to measure" + (low ? ": " + low : "") + ")";
      return [
        { ok: bar, text: "A bar about 2 µm wide and 2 µm high, with full height over at least 2 µm" + size },
        { ok: !!q && !t.hangs && rampLength(t), text: "One end is a ramp about 4 µm long: " + fmt(RAMP[0], 1) + " to " + fmt(RAMP[1], 1) + " µm on the print" + (!q ? "" : t.hangs || t.ramp < 0.5 ? " (now " + rampFault(t) + ")" : " (now " + fmt(t.ramp, 1) + " µm)") },
        { ok: even, text: "It falls evenly, down to the glass" + (!q || even || t.ramp < 0.5 || t.hangs ? "" : " (now " + rampFault(t) + ")") },
        { ok: !!q && !q.fault, text: "The bar is solid" + (q && q.fault ? " (now " + q.fault + ")" : "") },
        stands(s, "The bar"),
      ];
    },
    next: "Give the other end a ramp too: the lines then begin at  -$end  instead of -5, because the ramps are alike. A steeper ramp is shorter: try $ramp = 1. Then the ramp is under 1 µm long, and the list says so: that is a steep end, no longer the long ramp of a stop tip. On the print a ramp comes out a little shorter than $ramp: the layers lie at z = 0.1 to 1.9, so their ends are 0.9 × $ramp apart.",
  });

  // 2 ---------------------------------------------------------------------------------------
  baseLesson({
    id: "wg-joint", title: "The slanted joint", needs: need("wg-stoptip"),
    goal: "Two parts of the base are written one after the other. Their upright ends leave a gap, and liquid would leak out there. Close it with a slanted joint. The part written first ends in a ramp that looks up, away from the glass. The second part lies on that ramp and reaches 0.1 to 2 µm into it at every height. Both slant by about 1.5 µm sideways per µm of height.",
    physics: "Why not simply move two upright ends together? Because of the shadow. The light comes from the objective in a wide cone, in the pictures here from above, and it must meet in the focus. Beside a finished upright wall, up to half of the cone has to cross that wall. The hard polymer bends light differently from the liquid resist, so the focus next to it gets weak.\n\nIn the thesis there was a hole between the parts after development (p. 36). The cure was to write the parts on top of each other instead of side by side (p. 37). On a ramp the cone stays almost free. The angle is not given in the text. Read from Fig. 19 it is about 34 degrees to the glass, and the parts reach 13 to 19 µm into each other.\n\nThe simulator does not compute the shadow: here an upright joint without a gap would look as good as a slanted one. So this lesson checks the slope itself.",
    view: { z: 1, axis: "y", at: 0 }, look: { azimuth: 24, elevation: 20 }, module: M("15-stitching", "Stitching"),
    sizes: [["Width of the bar", 20, 2, "figure", 36], ["Height of the bar", 20, 2, "figure", 36], ["Slope, sideways per height", 1.5, 1.5, "figure", 36, ""], ["Reach into the other part", 13, 1.3, "figure", 36]],
    starter: job("Base 2: two parts with upright ends", [
      "var $h = 2          % height, µm",
      "% where a layer of part 1 ends",
      "var $end = 0",
      "% where a layer of part 2 begins",
      "var $begin = 0"].concat(FILL, [
      "",
      "% ---- part 1, written first",
      "for $z = 0.1 to $h step $slice",
      "  set $end = -0.5",
      "  for $y = -0.9 to 0.9 step $hatch",
      "    -5 $y $z",
      "    $end $y $z",
      "    Write",
      "  end",
      "end",
      "",
      "% ---- part 2, when part 1 is finished",
      "for $z = 0.1 to $h step $slice",
      "  set $begin = 0.5",
      "  for $y = -0.9 to 0.9 step $hatch",
      "    $begin $y $z",
      "    5 $y $z",
      "    Write",
      "  end",
      "end"])),
    solution: job("Base 2: a slanted joint", [
      "var $h = 2          % height, µm",
      "% here the ramp of part 1",
      "% meets the glass",
      "var $foot = 1.5",
      "% sideways per height:",
      "% about 34 degrees to the glass",
      "var $slope = 1.5    % µm per µm",
      "% part 2 reaches this far into part 1:",
      "% the 13 µm of the real joint, 1 : 10",
      "var $over = 1.3     % micrometres",
      "% where a layer of part 1 ends",
      "var $end = 0",
      "% where a layer of part 2 begins",
      "var $begin = 0"].concat(FILL, [
      "",
      "% ---- part 1, written first:",
      "% its end looks up",
      "for $z = 0.1 to $h step $slice",
      "  set $end = $foot - $slope * $z",
      "  for $y = -0.9 to 0.9 step $hatch",
      "    -5 $y $z",
      "    $end $y $z",
      "    Write",
      "  end",
      "end",
      "",
      "% ---- part 2, when part 1 is finished",
      "for $z = 0.1 to $h step $slice",
      "  % it lies on the ramp of part 1",
      "  set $begin = $foot - $slope * $z",
      "  set $begin = $begin - $over",
      "  for $y = -0.9 to 0.9 step $hatch",
      "    $begin $y $z",
      "    5 $y $z",
      "    Write",
      "  end",
      "end"])),
    hints: [
      "Part 1 needs a ramp like the stop tip: long at the glass, short at the top. For every µm of height its end goes back by 1.5 µm.",
      "In part 1:  set $end = 1.5 - 1.5 * $z . It meets the glass at x = 1.5.",
      "Part 2 begins where part 1 ends, in every layer. So it uses the same formula, and its beginning lies over the ramp.",
      "Lines that only touch leave a weak place. Let part 2 begin earlier and lie on the ramp. In the real base the parts reach 13 to 19 µm into each other; at 1 : 10 that is 1.3 µm:  set $begin = 1.5 - 1.5 * $z - 1.3 .",
    ],
    check: function (s) {
      var q = joint(s), two = !!q && q.two, size = !!q && q.length >= 8 && q.wide >= 1.7 && q.wide <= 2.4 && q.high >= 1.8 && q.high <= 2.6;
      var side = function (v) { return Math.abs(v) < 0.2 ? "now it is upright" : v < 0 ? "now it hangs over, so the second part has to be written in its shadow" : "now " + fmt(v, 1) + " µm sideways per µm of height"; };
      var good = function (v) { return v >= 1.2 && v <= 2; };
      return [
        { ok: two && size, text: "Two parts, the second written when the first is finished, together a bar at least 8 µm long and about 2 × 2 µm thick" + (!q ? nothing(s) : !two ? " (now the lines of both parts take turns, or it is one part)" : size ? "" : " (now " + fmt(q.length, 1) + " × " + fmt(q.wide, 1) + " × " + fmt(q.high, 1) + " µm)") },
        // without two parts there is no joint to judge: then the next three lines wait
        { ok: two && good(q.first), pending: !!q && !two, text: "The end of the first part is a ramp that looks up: 1.2 to 2 µm sideways per µm of height" + (two && !good(q.first) ? " (" + side(q.first) + ")" : "") },
        { ok: two && q.over.lo >= 0.1 - 1e-6 && q.over.hi <= 2 + 1e-6, pending: !!q && !two, text: "The second part lies on it and reaches 0.1 to 2 µm into it at every height" + (!two ? "" : q.over.lo < 0.1 - 1e-6 && q.over.lo > -0.005 ? " (now the lines only touch at some height)" : q.over.lo < 0 ? " (now the lines end up to " + fmt(-q.over.lo, 1) + " µm before the first part)" : q.over.hi > 2 + 1e-6 ? " (now up to " + fmt(q.over.hi, 1) + " µm: more than the joint needs. The real one has 13 to 19 µm, which is 1.3 to 1.9 µm here)" : " (now " + q.over.text(1) + " µm)") },
        { ok: two && q.gap < 0.06, pending: !!q && !two, text: "The print has no gap at the joint, at any height" + (two && q.gap >= 0.06 ? " (now a gap of " + fmt(q.gap, 1) + " µm)" : "") },
        stands(s, "Everything"),
      ];
    },
    next: "Change the order: move part 2 in front of part 1. The simulator prints the same shape, but now the part that hangs over comes first, and the check tells you. On the machine this is the wrong order: the ramp would have to be written in the shadow. Write the part whose end looks up first, always.",
  });

  // 3 ---------------------------------------------------------------------------------------
  baseLesson({
    id: "wg-cross", title: "The stop cross", needs: need("wg-stoptip", "wg-joint"),
    goal: "This bar has a stop tip. The thesis went one step further. Add two side arms at the end of the bar. Each is 2 µm wide and falls to the glass like the tip. So three ramps leave the middle, and the bar comes in on the fourth side. Write the cross as one part, layer by layer, and write the middle only once.",
    physics: "Now a liquid that creeps along the bar meets an arm across its way, and at the end of every arm there is a ramp again. In the thesis 90 % of the structures with such a cross held the liquid back (p. 35; the number of samples is not given).\n\nTwo things make a cross go wrong. First, arms that are written one after the other stand in each other's shadow, and there is a joint between them. So the cross is written as one part, layer by layer (p. 37). Second, lines of both bars cross in the middle. Then the middle is exposed twice and can get too much dose. So one bar runs through, and the lines of the other stop before it.",
    view: { z: 0.4, axis: "x", at: 0 }, look: { azimuth: 30, elevation: 34 }, module: M("20-infiltration", "Infiltration"),
    sizes: [["Cross bar, tip to tip", 100, 10, "figure", 36], ["Width of the arms", 20, 2, "figure", 36], ["Height of the cross", 20, 2, "figure", 36], ["Length of a ramp", 40, 4, "figure", 36]],
    starter: job("Base 3: a bar with a stop tip", [
      "var $h = 2          % height, µm",
      "% full height up to here, from (0, 0)",
      "var $flat = 1       % micrometres",
      "var $ramp = 4       % length of a ramp",
      "% how much of the ramp is left:",
      "% 1 at the glass, 0 at the top",
      "var $part = 0",
      "% where the ramp ends in this layer",
      "var $tip = 0"].concat(FILL, [
      "",
      "for $z = 0.1 to $h step $slice",
      "  set $part = 1 - $z / $h",
      "  set $tip = $flat + $ramp * $part",
      "",
      "  % the bar comes from the left and",
      "  % ends in the outer ramp",
      "  for $y = -0.9 to 0.9 step $hatch",
      "    -6 $y $z",
      "    $tip $y $z",
      "    Write",
      "  end",
      "",
      "  % here the two side arms are missing",
      "end"])),
    solution: job("Base 3: a stop cross", [
      "var $h = 2          % height, µm",
      "% full height up to here, from (0, 0)",
      "var $flat = 1       % micrometres",
      "var $ramp = 4       % length of a ramp",
      "% how much of the ramp is left:",
      "% 1 at the glass, 0 at the top",
      "var $part = 0",
      "% where the ramp ends in this layer",
      "var $tip = 0",
      "% the same place on the -y side",
      "var $low = 0"].concat(FILL, [
      "",
      "for $z = 0.1 to $h step $slice",
      "  set $part = 1 - $z / $h",
      "  set $tip = $flat + $ramp * $part",
      "  set $low = -$tip",
      "",
      "  % the bar comes from the left and",
      "  % ends in the outer ramp",
      "  for $y = -0.9 to 0.9 step $hatch",
      "    -6 $y $z",
      "    $tip $y $z",
      "    Write",
      "  end",
      "",
      "  % the two side arms: they begin",
      "  % 0.1 µm beside the last lines of",
      "  % the bar (y = 0.9 and -0.9), so the",
      "  % middle is written only once",
      "  for $x = -0.9 to 0.9 step $hatch",
      "    $x $low $z",
      "    $x -1 $z",
      "    Write",
      "    $x 1 $z",
      "    $x $tip $z",
      "    Write",
      "  end",
      "end"])),
    hints: [
      "The side arms belong into the same loop over the layers, before its last  end . So bar and arms grow together.",
      "An arm is made of lines along y, side by side in x:  for $x = -0.9 to 0.9 step $hatch .",
      "The arm on the +y side runs from y = 1 to $tip. The last line of the bar lies at y = 0.9, so the arm begins 0.1 µm beside it. Do not begin further out: the end of a line gets less dose than its middle, and already from y = 1.1 a thin slit can stay between arm and bar. That gives the arm the same ramp:  $x 1 $z , then  $x $tip $z , then Write.",
      "The arm on the -y side runs from -$tip to -1. Give that place a name first:  set $low = -$tip , with  var $low = 0  at the top. Then  $x $low $z ,  $x -1 $z  and Write.",
    ],
    check: function (s) {
      var q = crossing(s), at = q && q.at, bad = at ? q.arms.filter(function (r) { return r.kind === "bad"; })[0] : null, none = at ? q.arms.filter(function (r) { return r.kind === "none"; }).length : 0;
      // nothing crosses the bar: say what lies beside it, and leave the other lines unjudged
      var lone = !q || at ? "" : q.apart ? " (now the arms do not touch the bar: " + (q.apart.pieces > 1 ? q.apart.pieces + " pieces lie" : "one piece lies") + " beside it, the nearest about " + fmt(Math.max(0.1, q.apart.gap), 1) + " µm away. Let the arms begin at the bar)" : " (now nothing crosses the bar)";
      var wait = !!q && !at;
      // the arms are looked for in a level cut 0.3 µm above the glass, and nothing may reach it
      var low = q || !printed(s) ? "" : sunk(s), flat = q || !printed(s) ? "" : " (now no polymer lies 0.3 µm above the glass, where the arms are looked for" + (low ? ": " + low : "") + ")";
      // A cross that is so large that the dose field cannot follow its single lines (study.fine is false) is not
      // judged by that field: the first line says why, and the others wait. The next step of this lesson makes the
      // cross larger, so a learner can come here.
      if (q && s.fine === false) {
        return [
          { ok: false, text: "Three ramps leave the middle, each about 4 µm long and even (not judged: for a cross of this size the dose field is too coarse to follow its single lines. A smaller cross is judged)" },
          { ok: false, pending: true, text: "On the fourth side the bar comes in with full height" },
          { ok: false, pending: true, text: "The middle is written once, not twice" },
          { ok: false, pending: true, text: "It is one solid part that grows layer by layer" },
          { ok: false, pending: true, text: "The cross stays on the glass, and nothing is over-exposed" },
        ];
      }
      return [
        { ok: !!at && q.ramps === 3, text: "Three ramps leave the middle, each about 4 µm long and even" + (!q ? nothing(s) || flat : !at ? lone : q.ramps === 3 ? "" : " (now " + (q.ramps || "none") + (bad ? "; at one arm: " + rampFault(bad) : q.bars > 1 ? "; " + (q.bars - 1) + (q.bars > 2 ? " arms end" : " arm ends") + " upright" : none ? "; " + (none > 1 ? none + " arms are" : "one arm is") + " missing or too thin" : "") + ")") },
        { ok: !!at && q.bars === 1, pending: wait, text: "On the fourth side the bar comes in with full height" + (at && !q.bars ? q.ramps === 4 ? " (now there is a ramp on this side too)" : " (now none comes in: do the arms stand at the wrong end?)" : "") },
        { ok: !!at && q.middle > 0.8 && q.middle <= 1.3, pending: wait, text: "The middle is written once, not twice" + (at && q.middle > 1.3 ? " (now " + fmt(q.middle, 1) + " times as much path lies there as in the bar: let the lines of the arms stop beside the bar)" : at && q.middle <= 0.8 ? " (now lines are missing there)" : "") },
        { ok: !!at && q.up && q.solid, pending: wait, text: "It is one solid part that grows layer by layer" + (!at ? "" : !q.solid ? " (now there is a gap or a hole)" : !q.up ? " (now the writing goes back down to the glass: one arm stands there already when the next one begins)" : "") },
        stands(s, "The cross"),
      ];
    },
    next: "Very large drops still ran over the crosses. So the thesis made them higher and wider: 30 µm each (p. 37). Try it here: set $h to 3 and make the arms 3 µm wide (their lines then run from x = -1.4 to 1.4). The bar keeps its width, so the arms still begin at y = 1 and -1. If you widen the bar as well (y from -1.4 to 1.4), move the beginning of the arms with it, to 1.5 and -1.5: from 1.6 a slit stays between arm and bar. In the real base the bar is a part of its own, written last. It lies with a slanted joint on a fourth ramp of the cross.",
  });

  // 4 and 5 share one job: the ring with a block on it. o: { title, closed (no openings), wall }
  function base(o) {
    return job(o.title, [
      "% outer radius of ring and block",
      "var $ro = 5         % micrometres",
      "var $ri = 4         % inside the ring",
      "% height of the ring: the room",
      "% for the liquid",
      "var $room = 2",
      "var $top = 4        % top of the block"].concat(o.closed ? [] : [
      "% half the width of an opening",
      "var $open = 1.25"], o.wall ? [
      "% half the thickness of the wall",
      "var $wall = 0.6"] : [], [
      "% the four channels stand at",
      "% (+-$px, +-$py)",
      "var $px = 1.6",
      "var $py = 2",
      "% radius of a channel, along the paths",
      "var $rc = 0.55",
      "% where the ring ends in this line:",
      "var $xo = 0         % outside",
      "var $xi = 0         % and inside",
      "var $q = 0          % $y squared",
      "var $a = 0",
      "var $b = 0",
      "var $d = 0"], FILL, [""], o.closed ? ["% ---- the ring"] : [
      "% ---- the ring, with one opening",
      "% at +y and one at -y"], [
      "for $z = 0.1 to $room step $slice",
      "  for $y = 0.1 - $ro to $ro step $hatch",
      "    set $q = $y * $y",
      "    set $xo = sqrt($ro * $ro - $q)",
      "    set $xi = 0",
      "    if abs($y) < $ri",
      "      set $xi = sqrt($ri * $ri - $q)",
      "    end"], o.closed ? [] : [
      "    % near the openings the lines",
      "    % stop earlier",
      "    if $xi < $open",
      "      set $xi = $open",
      "    end"], o.wall ? [
      "    % the wall: from side to side",
      "    if abs($y) < $wall",
      "      set $a = -$xo",
      "      $a $y $z",
      "      $xo $y $z",
      "      Write",
      "    elif $xi < $xo"] : [
      "    if $xi < $xo"], [
      "      % the ring on the left",
      "      set $a = -$xo",
      "      set $b = -$xi",
      "      $a $y $z",
      "      $b $y $z",
      "      Write",
      "      % and on the right",
      "      $xi $y $z",
      "      $xo $y $z",
      "      Write",
      "    end",
      "  end",
      "end",
      "",
      "% ---- the block with four channels",
      "for $z = $room + 0.1 to $top step $slice",
      "  for $y = 0.1 - $ro to $ro step $hatch",
      "    set $xo = sqrt($ro * $ro - $y * $y)",
      "    % here the next piece begins",
      "    set $a = -$xo",
      "    % distance to the row of channels",
      "    set $d = abs($y) - $py",
      "    set $d = $rc * $rc - $d * $d",
      "    if $d > 0",
      "      for $x = -$px to $px step 2 * $px",
      "        set $b = $x - sqrt($d)",
      "        $a $y $z",
      "        $b $y $z",
      "        Write",
      "        set $a = $x + sqrt($d)",
      "      end",
      "    end",
      "    $a $y $z",
      "    $xo $y $z",
      "    Write",
      "  end",
      "end"]));
  }
  // 4 ---------------------------------------------------------------------------------------
  baseLesson({
    id: "feet", title: "A ring with two openings", needs: need("wg-block"),
    goal: "The ring under this block with four channels is closed: the liquid resist cannot leave, and later no liquid can come in. Give the ring two openings opposite each other, for example at +y and at -y, about 2.5 µm wide and as high as the ring.",
    physics: "Development only works where the developer can go. Resist that is shut in stays liquid and stays inside. The same ways are needed again later: the liquid for the channels has to come in under the block. So every base starts with the question: where does a liquid go in, and where does it come out?\n\nThe base of the thesis answers it with a ring, 20 µm high, that has two openings opposite each other (p. 35). Each one is about 25 µm wide, read from the picture. A drop of one liquid waits at one opening, a drop of the other liquid at the other. The ring carries the block, and the ways in are large.\n\nYours is 1 : 10. The channels are not to scale: at 1 : 10 they would be too thin to print. The room is still one room. In the next lesson a wall divides it.",
    view: { z: 1, axis: "x", at: 0 }, look: { azimuth: 24, elevation: 18 }, module: M("20-infiltration", "Infiltration"),
    sizes: [["Outer radius of the ring", 50, 5, "figure", 35], ["Inner radius of the ring", 40, 4, "chosen"], ["Height of the ring", 20, 2, "text", 35], ["Width of an opening", 25, 2.5, "figure", 35]],
    starter: base({ title: "Base 4: a block on a closed ring", closed: true }),
    solution: base({ title: "Base 4: a ring with two openings" }),
    hints: [
      "Look at the level cut. The empty room under the block has polymer all around it. The openings belong at the top and at the bottom of this picture, at +y and -y.",
      "The ring is written in lines along x, each with a left and a right piece. The left piece ends at -$xi, the right one begins at $xi. Near y = 5 and y = -5 there is no room between them: $xi is 0, and the two pieces meet. There the openings have to be.",
      "So $xi must never be smaller than half an opening. After the line  set $xi = sqrt($ri * $ri - $q)  and its end, ask:  if $xi < 1.25 , then  set $xi = 1.25 , then  end .",
      "Lines that lie quite outside have nothing left then: there $xi is larger than $xo. The script asks  if $xi < $xo  before it writes, so it leaves them out. Do not change the block above the ring.",
    ],
    check: function (s) {
      var q = rooms(s), ch = q ? q.channels : [], n = ch.length, k = q ? q.openings.length : 0, high = endsText(ch, "up", ENDS), room = !!q && q.bottom >= 1;
      var two = k === 2 && q.apart > 160, wide = two && q.openings.every(function (o) { return o.wide >= 1.95 && o.wide <= 3.05; }), tall = two && q.openings.every(function (o) { return o.high >= q.bottom - 0.45; });
      var dry = ch.filter(function (c) { return c.from.length < 2; }), sizes = k ? q.openings.map(function (o) { return fmt(o.wide, 1); }).join(" and ") + " µm wide, " + q.openings.map(function (o) { return fmt(o.high, 1); }).join(" and ") + " µm high" : "";
      return [
        { ok: n >= 4 && !high && room, text: "A block with at least four channels, open at the top, on a ring at least 1 µm high" + (!q ? tooLarge(s) : n < 4 ? " (now " + (n || "no") + " channels)" : high ? " (now " + high + ")" : room ? "" : " (now the ring is " + fmt(q.bottom, 1) + " µm high)") },
        { ok: two && wide && tall, text: "The ring has two openings opposite each other, 2 to 3 µm wide and as high as the ring" + (!q ? "" : !k ? q.low ? " (now none that counts: lower than " + fmt(ROOM, 1) + " µm)" : " (now it is closed)" : k !== 2 ? " (now " + k + (k > 1 ? " openings)" : " opening)") : !two ? " (now they do not lie opposite each other)" : " (now " + sizes + ")") },
        { ok: k > 0 && n > 0 && !dry.length && k === 2, pending: !k, text: "From each opening a way at least " + fmt(ROOM, 1) + " µm wide leads to every channel" + (k === 2 && dry.length ? " (now not to " + names(dry) + ")" : "") },
        { ok: !!q && q.pieces === 1 && k > 0 && !(q.bubbles > 0.004), text: "No liquid is shut in, and the block is one piece" + (!q || (k && !(q.bubbles > 0.004)) ? q && q.pieces > 1 ? " (now it falls into " + q.pieces + " pieces)" : "" : " (now the room under the block has no way out" + (k ? "" : " to the side") + ")") },
        stands(s, "The block"),
      ];
    },
    next: "Make the openings narrower: 0.5 in place of 1.25. A liquid could still pass, but the list asks for more: a drop has to find the opening. What the simulator does not know: the first layer of the block spans the room with only liquid behind it, and on the real machine such a wide layer may not keep its shape. The wall of the next lesson also carries the block in the middle.",
  });

  // 5 ---------------------------------------------------------------------------------------
  var SIDE = function (a) { var k = Math.round(a / 90) % 4; return ["+x", "+y", "-x", "-y"][k]; };
  baseLesson({
    id: "wg-twobase", title: "One base, two liquids", needs: need("wg-block", "feet"),
    goal: "A small base: a ring with two openings, and a block with four channels on it. A drop of liquid A will wait at one opening, a drop of liquid B at the other. Now both would meet under the block and mix. Add a wall that divides the room, so that each opening leads to two channels of its own. The wall must reach the ring on both sides and the block above.",
    physics: "This is the heart of the base in the thesis: a ring 20 µm high with a wall in its middle (p. 35 and 36). The needle never touches a channel. It is far larger than a channel, and it only brings a drop to the outer end of a tunnel. The printed base sorts the liquids: each half of the ring feeds only the channels above it.\n\nWith this base 80 % of the structures were filled as planned. With higher crosses and stop tips at the tunnels it was 90 % with two liquids (p. 37; the number of samples is not given).\n\nYours is 1 : 10, and tunnels, bars and crosses are left out. The channels are not to scale: at 1 : 10 they would be too thin to print. The lab follows the empty space, not the liquid. It shows whether a way is open, not how fast a liquid flows or whether air is trapped.",
    note: "What waits outside the ring matters too. In the thesis bars and crosses keep the two drops apart, and two tunnels lead to the openings. Module 17, Infiltration, shows the whole base.",
    view: { z: 1, axis: "x", at: 1.6 }, look: { azimuth: 50, elevation: 20 }, cut: { axis: "x", at: 1.6 }, module: M("20-infiltration", "Infiltration"),
    sizes: [["Outer radius of the ring", 50, 5, "figure", 35], ["Inner radius of the ring", 40, 4, "chosen"], ["Height of the ring", 20, 2, "text", 35], ["Width of an opening", 25, 2.5, "figure", 35], ["Thickness of the wall", 11, 1.2, "figure", 35]],
    starter: base({ title: "Base 5: a ring without a wall" }),
    solution: base({ title: "Base 5: a base for two liquids", wall: true }),
    hints: [
      "Look at the level cut below the block. The space inside the ring is one single room. The wall has to run along x, between the rows of channels, because the openings are at +y and -y.",
      "The ring is written in lines along x. For lines near y = 0 do not stop at the inner radius: let them run through from -$xo to $xo. These lines are the wall.",
      "In the loop of the ring, before  if $xi < $xo , ask:  if abs($y) < 0.6 . Then write the whole line:  set $a = -$xo , the points  $a $y $z  and  $xo $y $z , and Write.",
      "All other lines stay as they are. So the old  if $xi < $xo  becomes  elif $xi < $xo . One  end  closes both.",
    ],
    check: function (s) {
      var q = rooms(s), ch = q ? q.channels : [], n = ch.length, two = !!q && q.openings.length === 2, high = endsText(ch, "up", ENDS);
      var from = function (i) { return ch.filter(function (c) { return c.from.indexOf(i) >= 0; }); };
      // places are told in the numbers of the script: x counts the other way where the axes of the job are turned (GWL.run, axisTurned)
      var turned = !!(s.result && s.result.axisTurned), side = function (o) { return SIDE(turned ? (540 - o.angle) % 360 : o.angle); };
      // a liquid arrives where a way of ROOM µm leads; two liquids mix through any way at all, a slit too
      var dry = ch.filter(function (c) { return !c.from.length; }), thin = dry.filter(function (c) { return c.seep.length; }), both = ch.filter(function (c) { return c.seep.length > 1; });
      var A = two ? from(0) : [], B = two ? from(1) : [], sorted = two && !both.length && A.length >= 2 && B.length >= 2;
      var leads = function (list) { return !list.length ? "no channel" : list.length === 1 ? "one channel (" + list[0].number + ")" : list.length + " channels (" + list.map(function (c) { return c.number; }).join(", ") + ")"; };
      var why = !two ? "" : both.length ? (q.middle < 0.25 ? "now nothing divides the room: both liquids reach " + (both.length === n ? "every channel" : names(both)) :
        q.middle > 0.6 && q.hole ? "now both liquids reach " + (both.length === n ? "every channel" : names(both)) + ": there is still a way through, at x = " + fmt(turned ? -q.hole.x : q.hole.x, 1) + ", y = " + fmt(q.hole.y, 1) + ", z = " + fmt(q.hole.z, 1) :
          "now both liquids reach " + (both.length === n ? "every channel" : names(both)) + ": the wall does not lie between the openings") :
        // the two numbers with their names: which opening leads to how many channels
        A.length < 2 || B.length < 2 ? "now the opening at " + side(q.openings[0]) + " leads to " + leads(A) + ", the one at " + side(q.openings[1]) + " to " + leads(B) : "";
      var wide = two && q.apart > 140 && q.openings.every(function (o) { return o.wide >= 1.2; });
      var open = !q ? "" : " (now " + q.openings.length + (q.openings.length === 1 ? " opening" : " openings") + (q.openings.length && q.openings.length < 3 ? ": " + q.openings.map(function (o) { return fmt(o.wide, 1); }).join(" and ") + " µm wide, " + q.openings.map(function (o) { return fmt(o.high, 1); }).join(" and ") + " µm high" : q.openings.length > 2 ? ": does a wall divide an opening?" : "") + (q.low ? "; " + q.low + " more " + (q.low > 1 ? "are" : "is") + " lower than " + fmt(ROOM, 1) + " µm and " + (q.low > 1 ? "do" : "does") + " not count" : "") + ")";
      return [
        { ok: n >= 4 && !high, text: "A block with at least four channels, open at the top" + (!q ? tooLarge(s) : n < 4 ? " (now " + n + ")" : high ? " (now " + high + ")" : "") },
        { ok: wide, text: "The ring is tight, but for two openings opposite each other, at least 1.2 µm wide and " + fmt(ROOM, 1) + " µm high" + open },
        // without two openings there are no two liquids to follow: then the next two lines wait
        { ok: two && !dry.length, pending: !!q && !two, text: "Every channel is reached by a liquid" + (two && dry.length ? " (now not " + names(dry) + ": " + (thin.length === dry.length ? "the way to " + (dry.length > 1 ? "them" : "it") + " is narrower than " + fmt(ROOM, 1) + " µm" : "polymer closes the lower end") + ")" : "") },
        { ok: sorted, pending: !!q && !two, text: sorted ? "Two liquids, two rooms: from " + side(q.openings[0]) + " to " + names(A) + ", from " + side(q.openings[1]) + " to " + names(B) : "Each opening leads to at least two channels, and no channel is reached by both liquids" + (why ? " (" + why + ")" : "") },
        { ok: !!q && q.pieces === 1 && !(q.bubbles > 0.004), text: "It is one solid piece" + (q && q.bubbles > 0.004 ? " (now liquid is shut in)" : "") },
        stands(s, "Everything"),
      ];
    },
    next: "In the base of the thesis one row of channels stands on the wall. Those channels stay empty. Try it: move the row of channels at y = -2 to y = 0. For this, write  abs($y - 1) - 1  where the block has  abs($y) - $py  now. Then one row is at y = 0, on the wall, and the check names the channels that no liquid reaches.",
  });

  /* ---------------------------------------------------------------- the drawings of the base track ---
     Small SVG drawings on a dark ground, made here from numbers. PLAN holds the sizes of the two-liquid base
     in µm, the same as in assets/lab/base.js (the test compares them). Resist A is blue and resist B orange, as in module 20. */
  var PLAN = { ringOuter: 50, ringInner: 40, opening: 25, wall: 11, flank: 34, barWidth: 20, crossAt: 250, crossLength: 100, crossWidth: 30, crossRamp: 40,
    tunnelGap: 15, tunnelWall: 10, tunnelEnd: 230, tunnelStart: 45, sideAt: 200, sideWidth: 16, sideFlat: 15, sideRamp: 37 };
  var INK = { on: "#f6f7ff", part: "#8790b8", dim: "#3d4569", text: "#dfe3f7", mute: "#a4abcc", a: "#2f7dff", b: "#ff9b2f", light: "#ff2e5f", glass: "#5c6a8a" };
  function svg(w, h, label, body) { return "<svg viewBox=\"0 0 " + w + " " + h + "\" role=\"img\" aria-label=\"" + label + "\">" + body.join("") + "</svg>"; }
  function poly(pts, style) { return "<path d=\"M" + pts.map(function (p) { return fmt(p[0], 1) + " " + fmt(p[1], 1); }).join("L") + "Z\" " + style + "/>"; }
  function line(pts, style) { return "<path d=\"M" + pts.map(function (p) { return fmt(p[0], 1) + " " + fmt(p[1], 1); }).join("L") + "\" fill=\"none\" " + style + "/>"; }
  function word(x, y, t, o) { o = o || {}; return "<text x=\"" + fmt(x, 1) + "\" y=\"" + fmt(y, 1) + "\" fill=\"" + (o.c || INK.text) + "\" font-size=\"" + (o.s || 15) + "\" text-anchor=\"" + (o.a || "middle") + "\"" + (o.b ? " font-weight=\"600\"" : "") + ">" + t + "</text>"; }
  function fill(c, o) { return "fill=\"" + c + "\"" + (o == null ? "" : " fill-opacity=\"" + o + "\""); }
  function pen(c, w, more) { return "stroke=\"" + c + "\" stroke-width=\"" + (w || 1.5) + "\"" + (more || ""); }
  function arrow(x0, y0, x1, y1, c, w) {
    var l = Math.hypot(x1 - x0, y1 - y0), u = [(x1 - x0) / l, (y1 - y0) / l], q = 4 + 1.6 * (w || 2);
    return line([[x0, y0], [x1 - q * u[0], y1 - q * u[1]]], pen(c, w || 2, " stroke-linecap=\"round\"")) +
      poly([[x1, y1], [x1 - q * 1.5 * u[0] - q * 0.7 * u[1], y1 - q * 1.5 * u[1] + q * 0.7 * u[0]], [x1 - q * 1.5 * u[0] + q * 0.7 * u[1], y1 - q * 1.5 * u[1] - q * 0.7 * u[0]]], fill(c));
  }
  // the whole base from above. hi: what is bright: "tips", "joints", "cross" or "ring"
  function plan(hi) {
    var S = PLAN, k = 0.66, X = function (x) { return 210 + k * x; }, Y = function (y) { return 162 - k * y; }, out = [], c = function (n) { return fill(hi === n ? INK.on : INK.dim); };
    var box = function (x0, y0, x1, y1, style) { out.push(poly([[X(x0), Y(y0)], [X(x1), Y(y0)], [X(x1), Y(y1)], [X(x0), Y(y1)]], style)); };
    [1, -1].forEach(function (s) {
      var w = S.barWidth / 2, at = S.crossAt, cw = S.crossWidth / 2, half = S.crossLength / 2;
      box(s * S.ringOuter, -w, s * (at - cw), w, c("bar"));
      box(s * (at - cw), -half, s * (at + cw), half, c("cross"));                                        // the arms with their ramps
      box(s * (at + cw), -cw, s * (at + cw + S.crossRamp), cw, c("cross"));
      box(s * S.ringOuter * 0.9, -w - 2, s * (S.ringOuter + S.flank), w + 2, c("joints"));                 // the slanted flank of the ring
      if (hi === "joints") box(s * (at - cw - S.crossRamp), -w - 2, s * (at - cw), w + 2, c("joints"));
      if (hi === "tips") {
        box(s * (at + cw), -cw, s * (at + cw + S.crossRamp), cw, fill(INK.on));
        [1, -1].forEach(function (t) { box(s * (at - cw), t * cw, s * (at + cw), t * half, fill(INK.on)); });
      }
      [1, -1].forEach(function (t) {
        var g = S.tunnelGap / 2;
        box(t * g, s * S.tunnelStart, t * (g + S.tunnelWall), s * S.tunnelEnd, c("tunnel"));
        box(t * (g + S.tunnelWall), s * (S.sideAt - S.sideWidth / 2), t * (g + S.tunnelWall + S.sideFlat), s * (S.sideAt + S.sideWidth / 2), c("tunnel"));
        box(t * (g + S.tunnelWall + S.sideFlat), s * (S.sideAt - S.sideWidth / 2), t * (g + S.tunnelWall + S.sideFlat + S.sideRamp), s * (S.sideAt + S.sideWidth / 2), c(hi === "tips" ? "tips" : "tunnel"));
      });
    });
    // the ring: two arcs, and the wall
    var ro = S.ringOuter, ri = S.ringInner, o = S.opening / 2;
    [1, -1].forEach(function (s) {
      var a = [], n = 24, i, a0 = Math.asin(o / ro), a1 = Math.asin(o / ri);
      for (i = 0; i <= n; i++) { var g = a0 + (Math.PI - 2 * a0) * i / n; a.push([X(s * ro * Math.sin(g)), Y(ro * Math.cos(g))]); }
      for (i = n; i >= 0; i--) { var h = a1 + (Math.PI - 2 * a1) * i / n; a.push([X(s * ri * Math.sin(h)), Y(ri * Math.cos(h))]); }
      out.push(poly(a, c("ring")));
    });
    box(-ri, -S.wall / 2, ri, S.wall / 2, c("ring"));
    out.push(line([[X(180), 292], [X(280), 292]], pen(INK.text, 2)), word(X(230), 312, "100 µm", { s: 14 }));
    return out;
  }
  var NAMES = { tips: "stop tips", joints: "slanted joints", cross: "stop crosses", ring: "ring and wall" };
  function planPanel(hi) {
    var label = { tips: [330, 78], joints: [280, 118], cross: [352, 92], ring: [292, 118] }[hi];
    return { title: "Where it sits in the base", svg: svg(420, 324, "The two-liquid base from above, with the " + NAMES[hi] + " bright.", plan(hi).concat([word(label[0], label[1], NAMES[hi], { b: 1 })])) };
  }

  // the bar with a stop tip, from the side: the liquid creeps along its foot and stops on the ramp
  function tipPanel() {
    var k = 3.1, g = 196, x = function (v) { return 28 + k * v; }, y = function (h) { return g - 3.6 * h; }, body = [];
    body.push(poly([[0, g], [420, g], [420, g + 10], [0, g + 10]], fill(INK.glass)), word(412, g + 28, "glass", { a: "end", c: INK.mute }));
    body.push(poly([[0, y(0)], [0, y(20)], [x(60), y(20)], [x(100), y(0)]], fill(INK.part)));
    body.push(poly([[0, y(0)], [0, y(12)], [x(56), y(12)], [x(66), y(10)], [x(76), y(5)], [x(81), y(0)]], fill(INK.a, 0.85)));
    body.push(arrow(16, y(5), x(50), y(5), "#fff", 2.5));
    body.push(word(x(27), y(20) - 12, "bar"), word(x(82), y(20) + 2, "stop tip", { b: 1, a: "start" }), line([[x(81), y(20) + 2], [x(74), y(13.6)]], pen(INK.text)));
    body.push(word(14, 40, "The liquid creeps along the foot of the bar", { a: "start", s: 14, c: INK.mute }), word(14, 60, "and comes to rest on the ramp.", { a: "start", s: 14, c: INK.mute }));
    body.push(line([[x(60), g + 34], [x(100), g + 34]], pen(INK.text)), line([[x(60), g + 29], [x(60), g + 39]], pen(INK.text)), line([[x(100), g + 29], [x(100), g + 39]], pen(INK.text)), word(x(80), g + 56, "40 µm"));
    return { title: "From the side", svg: svg(420, 270, "A bar from the side. Its end is a ramp. A liquid creeps along the bar and stops on the ramp.", body) };
  }

  var CONE = 67;                                        // half angle of the light for NA 1.4 in a resist of index 1.52, degrees
  // the shadow: a cone of light with its focus at the foot of the finished part
  function shadowPanel(slanted) {
    var k = 5.2, g = 204, fx = slanted ? 238 : 210, fz = 3.4, half = CONE * Math.PI / 180, y = function (z) { return g - k * z; }, top = 34, H = (y(fz) - top), F = [fx, y(fz)], id = slanted ? "cone-b" : "cone-a", body = [];
    var foot = fx + (slanted ? fz * 1.5 * k : 0), part = slanted ? [[0, y(0)], [0, y(20)], [foot - 30 * k, y(20)], [foot, y(0)]] : [[0, y(0)], [0, y(20)], [fx, y(20)], [fx, y(0)]];
    var L = [fx - H * Math.tan(half), top], R = [fx + H * Math.tan(half), top];
    body.push("<clipPath id=\"" + id + "\">" + poly([F, L, R], "") + "</clipPath>");
    body.push(poly([F, L, R], fill(INK.light, 0.3)));
    body.push(poly(part, fill(INK.part)));
    body.push("<g clip-path=\"url(#" + id + ")\">" + poly(part, fill("#2a1020", 0.72)) + "</g>");                      // light that crosses the finished part
    body.push(line([L, F, R], pen(INK.light, 2)));
    body.push(poly([[0, g], [420, g], [420, g + 10], [0, g + 10]], fill(INK.glass)), word(412, g + 28, "glass", { a: "end", c: INK.mute }));
    body.push("<circle cx=\"" + F[0] + "\" cy=\"" + F[1] + "\" r=\"6\" " + fill("#fff") + "/>");
    body.push(word(14, y(20) - 10, "part 1, finished", { a: "start" }));
    body.push(word(fx + 24, top + 24, "light", { a: "start", c: "#ffb3c4" }), word(F[0] + 14, F[1] + 5, "focus: part 2", { a: "start" }));
    body.push(word(14, g + 52, slanted ? "Ramp that looks up: about 5 % of the light" : "Upright end: half of the light", { a: "start", b: 1 }), word(14, g + 71, "has to cross part 1.", { a: "start", b: 1 }));
    return { title: slanted ? "Right: slanted" : "Wrong: upright", svg: svg(420, 284, slanted ? "The first part ends in a ramp. The cone of light reaches the focus almost freely." : "The first part ends upright. Half of the cone of light has to cross it.", body) };
  }

  // one layer of the cross: the lines of the bar run through, those of the arms stop beside it
  function crossPanel() {
    var k = 24, X = function (x) { return 206 + k * x; }, Y = function (y) { return 150 - k * y; }, body = [], i, v;
    body.push(poly([[0, Y(-1)], [0, Y(1)], [X(-1), Y(1)], [X(-1), Y(5)], [X(1), Y(5)], [X(1), Y(1)], [X(5), Y(1)], [X(5), Y(-1)], [X(1), Y(-1)], [X(1), Y(-5)], [X(-1), Y(-5)], [X(-1), Y(-1)]], fill(INK.dim)));
    for (i = 0; i < 10; i++) {
      v = -0.9 + 0.2 * i;
      body.push(line([[0, Y(v)], [X(4.8), Y(v)]], pen(INK.on, 1.6)));
      body.push(line([[X(v), Y(1)], [X(v), Y(4.8)]], pen("#8fd3c4", 1.6)), line([[X(v), Y(-1)], [X(v), Y(-4.8)]], pen("#8fd3c4", 1.6)));
    }
    body.push(word(X(1.4), Y(3.6), "side arm: its lines begin", { a: "start", s: 14, c: "#a9e2d5" }), word(X(1.4), Y(3.6) + 18, "beside the bar", { a: "start", s: 14, c: "#a9e2d5" }));
    body.push(word(X(1.4), Y(-2.6), "bar: its lines run", { a: "start", s: 14 }), word(X(1.4), Y(-2.6) + 18, "through the middle", { a: "start", s: 14 }));
    return { title: "One layer of the lesson, from above", svg: svg(420, 300, "The paths of one layer of the cross. The lines of the bar run through the middle, those of the side arms stop beside it.", body) };
  }

  // the ring with its two openings, from above
  function ringPanel() {
    var k = 23, c = [168, 150], body = [], X = function (x) { return c[0] + k * x; }, Y = function (y) { return c[1] - k * y; }, i, s;
    body.push("<circle cx=\"" + c[0] + "\" cy=\"" + c[1] + "\" r=\"" + fmt(k * 4, 1) + "\" " + fill(INK.a, 0.22) + "/>");
    [1, -1].forEach(function (u) {
      var a = [], o = 1.2, n = 24; for (i = 0; i <= n; i++) { var g = Math.asin(o / 5) + (Math.PI - 2 * Math.asin(o / 5)) * i / n; a.push([X(u * 5 * Math.sin(g)), Y(5 * Math.cos(g))]); }
      for (i = n; i >= 0; i--) { var h = Math.asin(o / 4) + (Math.PI - 2 * Math.asin(o / 4)) * i / n; a.push([X(u * 4 * Math.sin(h)), Y(4 * Math.cos(h))]); }
      body.push(poly(a, fill(INK.on)), arrow(X(0), Y(u * 6), X(0), Y(u * 2.6), INK.a, 2.5));
      for (s = -1; s < 2; s += 2) body.push("<circle cx=\"" + X(s * 1.6) + "\" cy=\"" + Y(u * 2) + "\" r=\"" + fmt(k * 0.45, 1) + "\" fill=\"none\" stroke=\"#fff\" stroke-width=\"2\" stroke-dasharray=\"4 3\"/>");
    });
    body.push(word(300, 34, "opening: the way in", { a: "start", b: 1 }), line([[296, 32], [X(1.3), Y(4.9)]], pen(INK.text)), word(300, 90, "channel above", { a: "start" }), line([[296, 88], [X(1.6) + 11, Y(2) - 2]], pen(INK.text)));
    body.push(word(300, 146, "ring", { a: "start", b: 1 }), line([[296, 142], [X(5) + 3, 146]], pen(INK.text)), word(300, 276, "opening: the way in", { a: "start", b: 1 }), line([[296, 272], [X(1.3), Y(-4.9)]], pen(INK.text)));
    return { title: "The ring of the lesson from above, below the block", svg: svg(420, 300, "A ring from above with two openings opposite each other. Through each opening a liquid can reach the room inside, under four channels.", body) };
  }

  // the small base from above, below the block: two rooms, two liquids, four channels
  function roomsPanel() {
    var k = 23, c = [168, 150], body = [], X = function (x) { return c[0] + k * x; }, Y = function (y) { return c[1] - k * y; }, i, s;
    [1, -1].forEach(function (u) {
      var col = u > 0 ? INK.a : INK.b, pts = [[X(-1.2), Y(u * 6.2)], [X(-1.2), Y(u * 3.8)]], a0 = Math.asin(1.2 / 4), a1 = Math.asin(0.6 / 4);
      for (i = 0; i <= 20; i++) { var g = Math.PI / 2 + a0 + (Math.PI / 2 - a0 - a1) * i / 20; pts.push([X(4 * Math.cos(g)), Y(u * 4 * Math.sin(g))]); }
      for (i = 0; i <= 20; i++) { var h = a1 + (Math.PI / 2 - a0 - a1) * i / 20; pts.push([X(4 * Math.cos(h)), Y(u * 4 * Math.sin(h))]); }
      pts.push([X(1.2), Y(u * 6.2)]);
      body.push(poly(pts, fill(col, 0.75)));
      for (s = -1; s < 2; s += 2) body.push("<circle cx=\"" + X(s * 1.6) + "\" cy=\"" + Y(u * 2) + "\" r=\"" + fmt(k * 0.45, 1) + "\" fill=\"" + col + "\" stroke=\"#fff\" stroke-width=\"2\"/>");
      body.push(arrow(X(0), Y(u * 6), X(0), Y(u * 2.8), "#fff", 2.5));
    });
    [1, -1].forEach(function (u) {
      var a = [], o = 1.2, n = 24; for (i = 0; i <= n; i++) { var g = Math.asin(o / 5) + (Math.PI - 2 * Math.asin(o / 5)) * i / n; a.push([X(u * 5 * Math.sin(g)), Y(5 * Math.cos(g))]); }
      for (i = n; i >= 0; i--) { var h = Math.asin(o / 4) + (Math.PI - 2 * Math.asin(o / 4)) * i / n; a.push([X(u * 4 * Math.sin(h)), Y(4 * Math.cos(h))]); }
      body.push(poly(a, fill(INK.on)));
    });
    body.push(poly([[X(-4.2), Y(0.6)], [X(4.2), Y(0.6)], [X(4.2), Y(-0.6)], [X(-4.2), Y(-0.6)]], fill(INK.on)));
    body.push(word(296, 34, "liquid A", { a: "start", b: 1, c: "#8fb8ff" }), word(296, 276, "liquid B", { a: "start", b: 1, c: "#ffc07d" }));
    body.push(word(300, 146, "the wall you add", { a: "start", b: 1 }), line([[296, 142], [X(5) + 3, 146]], pen(INK.text)), word(300, 90, "channel above", { a: "start" }), line([[296, 88], [X(1.6) + 11, Y(2) - 2]], pen(INK.text)));
    return { title: "The lesson from above, below the block", svg: svg(420, 300, "The small base from above. A wall divides the ring. Liquid A comes in on one side and reaches two channels, liquid B on the other side reaches the other two.", body) };
  }
  function figure(id, panels, caption) { lessons.filter(function (l) { return l.id === id; })[0].figure = { panels: panels, caption: caption }; }
  var AFTER = "Drawn by us after " + THESIS + ". ";
  figure("wg-stoptip", [tipPanel(), planPanel("tips")], AFTER + "The height is drawn a little larger than the length. The liquid is drawn, not computed.");
  figure("wg-joint", [shadowPanel(false), shadowPanel(true), planPanel("joints")], AFTER + "The light is a cone of " + CONE + " degrees to each side (NA 1.4 in a resist of index 1.52). The shares of light are our own estimate with straight rays and even light. The print lab does not compute this shadow.");
  figure("wg-cross", [crossPanel(), planPanel("cross")], AFTER + "In the drawing of the whole base the crosses have the later width of 30 µm (text, p. 37).");
  figure("feet", [ringPanel(), planPanel("ring")], AFTER + "The four channels are not to scale on the left.");
  figure("wg-twobase", [roomsPanel(), planPanel("ring")], AFTER + "Channels and tunnels are not to scale on the left, and the liquids are drawn, not computed.");

  return { lessons: lessons, plan: PLAN,
    tools: { section: section, straightCore: straightCore, bend: bend, cores: cores, hollow: hollow, hollowCost: hollowCost, hollowBudget: BUDGET, room: ROOM, lean: lean, outerWall: outerWall, waysOut: waysOut, barsUnder: barsUnder,
      strongCores: strongCores, numbered: numbered, markOf: markOf, missingOf: missingOf, stopTip: stopTip, joint: joint, crossing: crossing, rooms: rooms, series: series, drive: drive } };
  };
});
