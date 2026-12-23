/* The second track of the print lab: "Build waveguides", eight lessons from a straight core to a
 * hollow block whose channels are numbered. Loaded before lessons.js, which calls it with its helpers
 * and joins the lessons to its own list. Notes: assets/lab/LESSONS.md.
 *
 *   WaveguideLessons(kit) -> { lessons, examples, tools }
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
  Range.prototype.within = function (a, b) { return this.lo >= a - 0.015 && this.hi <= b + 0.015; };   // half a sample of tolerance

  function printed(s) { return !!(s.field && s.dev && s.strokes.length); }
  // the last line of every check: does the developer leave it standing, and is nothing burnt?
  function stands(s, what) {
    var gone = kit.washedParts(s), burnt = !kit.nothingBurnt(s), some = kit.keptVolume(s) > 0;
    return { ok: some && !gone && !burnt, text: burnt ? "Nothing is over-exposed (now a line is: lower LaserPower)" :
      gone ? what + " stays on the glass (now " + gone + (gone > 1 ? " parts wash" : " part washes") + " away: something hangs in the liquid without a connection to the glass)" : what + " stays on the glass, and nothing is over-exposed" };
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

  /* ---- the bend: cuts through the circle that fits it best */
  function bend(s) {
    if (!printed(s)) return null;
    var pts = hardPoints(s.field), c = circle(pts), core = new Core();
    if (!c || c[2] > 60) return { arc: 0, radius: Infinity, wobble: Infinity, core: core };
    // the fit to a wide core is a little off, so the circle is fitted again to the middles of the cuts
    for (var turn = 0; turn < 6; turn++) {
      var mx = 0, my = 0, a0 = 0, a1 = 0, way = [], last = turn === 5, r = new Range();
      pts.forEach(function (p) { mx += p[0] - c[0]; my += p[1] - c[1]; });
      var mid = Math.atan2(my, mx);
      pts.forEach(function (p) { var a = Math.atan2(p[1] - c[1], p[0] - c[0]) - mid; while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; if (a < a0) a0 = a; if (a > a1) a1 = a; });
      var end = 0.3 / c[2], m = last ? 45 : 15;
      for (var i = 0; i <= m; i++) {
        var g = mid + a0 + end + (a1 - a0 - 2 * end) * i / m, w = [Math.cos(g), Math.sin(g), 0];
        var cut = section(s.field, [c[0], c[1], 0], w, [0, 0, 1], [Math.max(0.05, c[2] - 2), c[2] + 2], [0, s.field.box[1][2]], last ? 0.03 : 0.06);
        if (last) core.add(cut);
        if (!cut.hard.length) continue;
        var big = cut.hard.reduce(function (p, q) { return p.area > q.area ? p : q; });
        r.add(big.u); way.push([c[0] + big.u * w[0], c[1] + big.u * w[1]]);
      }
      if (!last) c = circle(way) || c;
      if (c[2] > 60) return { arc: 0, radius: Infinity, wobble: Infinity, core: core };
    }
    return { arc: (a1 - a0) * 180 / Math.PI, radius: c[2], wobble: r.hi - r.lo, core: core };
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

  /* ---- the helical core: a cut at every height, and the way of its centre */
  function helix(s) {
    if (!printed(s)) return null;
    var f = s.field, pts = hardPoints(f), top = 0, core = new Core(), way = [], z, box = f.box;
    pts.forEach(function (p) { if (p[2] > top) top = p[2]; });
    for (z = 0.2; z < top - 0.25; z += 0.1) {
      var cut = section(f, [0, 0, z], [1, 0, 0], [0, 1, 0], [box[0][0], box[1][0]], [box[0][1], box[1][1]], 0.04);
      core.add(cut);
      if (cut.hard.length) { var q = cut.hard.reduce(function (a, b) { return a.area > b.area ? a : b; }); way.push([q.u, q.v, z]); }
    }
    var out = { height: top, core: core, radius: 0, turns: 0, pitch: Infinity, off: 0, even: 0 }, c = way.length > 4 ? circle(way) : null;
    var span = 0;
    way.forEach(function (p) { span = Math.max(span, Math.hypot(p[0] - way[0][0], p[1] - way[0][1])); });
    if (!c || span < 0.15) return out;            // it goes straight up
    var turn = 0, angles = [0], i;
    for (i = 1; i < way.length; i++) {
      var a = Math.atan2(way[i][1] - c[1], way[i][0] - c[0]) - Math.atan2(way[i - 1][1] - c[1], way[i - 1][0] - c[0]);
      while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI;
      turn += a; angles.push(turn);
    }
    way.forEach(function (p, j) {
      out.off = Math.max(out.off, Math.abs(Math.hypot(p[0] - c[0], p[1] - c[1]) - c[2]));
      out.even = Math.max(out.even, Math.abs(angles[j] - turn * j / (way.length - 1)));
    });
    var dz = way[way.length - 1][2] - way[0][2];
    out.radius = c[2]; out.pitch = dz * 2 * Math.PI / Math.abs(turn || 1e-9); out.turns = top / out.pitch;
    out.even *= 180 / Math.PI;
    return out;
  }

  /* ---- the hollow block: the empty places enclosed in polymer, followed up and down
     -> { solid (µm² of polymer at the height looked at), size: [x, y], bottom, top (of the block), pieces, bubbles (µm³),
          channels: [{ x, y, radius: { min, mean, max }, up, down, from, to, neck }], cut }
     up, down: "open"; "glass" (it ends on the glass); "closed" (polymer stops it); "leak" (a hole in the wall); "joined" (two
     channels run together). A field study keeps its result. */
  function hollow(s) {
    if (s._hollow) return s._hollow;
    if (!printed(s)) return null;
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
    var ref = same[same.length >> 1], at = cuts.indexOf(ref), body = cuts.filter(function (q) { return q.solid > 0.7 * ref.solid; });
    function follow(ring, dir) {
      var id = ring.n, cut = ref, r = { end: "open", z: ref.z, areas: [ring.area] };
      for (var j = at + dir; j >= 0 && j < cuts.length; j += dir) {
        var next = cuts[j], over = {}, best = 0, p;
        for (p = 0; p < cut.id.length; p++) if (cut.id[p] === id && next.id[p]) over[next.id[p]] = (over[next.id[p]] || 0) + 1;
        next.empty.forEach(function (e) { if (over[e.n] > 6 && (!best || (e.rim && !best.rim) || (e.rim === best.rim && over[e.n] > over[best.n]))) best = e; });
        if (!best) { r.end = "closed"; return r; }
        r.z = next.z;
        if (best.rim) { r.end = next.solid > 0.75 * ref.solid ? "leak" : "open"; return r; }
        if (next.solid > 0.75 * ref.solid) { r.path = r.path || []; r.path.push([j, best.n]); r.areas.push(best.area); }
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
      return { x: q.u, y: q.v, round: roundness(q), up: u.end, down: d.end, from: d.z, to: u.z, _path: (u.path || []).concat(d.path || []),
        radius: { min: Math.min.apply(null, rs), mean: rs.reduce(function (a, w) { return a + w; }, 0) / rs.length, max: Math.max.apply(null, rs) } };
    });
    channels.forEach(function (a, i) { channels.forEach(function (c2, j) {
      if (j <= i) return;
      var hit = a._path.some(function (p) { return c2._path.some(function (q) { return p[0] === q[0] && p[1] === q[1]; }); });
      if (hit) { a.up = a.up === "open" ? "joined" : a.up; c2.up = c2.up === "open" ? "joined" : c2.up; }
    }); });
    var main = ref.hard.slice().sort(function (p, q) { return q.area - p.area; })[0] || { wide: 0, high: 0 };
    s._hollow = { ref: ref, channels: channels, solid: ref.solid, size: [main.wide, main.high], pieces: ref.hard.length, body: main,
      bottom: body.length ? body[0].z - H[1] / 2 : 0, top: body.length ? body[body.length - 1].z + H[1] / 2 : 0, bubbles: bubbles(f) };
    if (s._hollow.bottom < 0.1) s._hollow.bottom = 0;
    return s._hollow;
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
  function endsText(list, key, word) { var bad = list.filter(function (c) { return c[key] !== "open"; }); return bad.length ? names(bad) + ": " + word[bad[0][key]] : ""; }
  var ENDS = { glass: "the lower end stands on the glass", closed: "polymer closes the end", leak: "there is a hole in the wall", joined: "two channels run together" };
  var SEALED = { glass: "the space between the feet has no way out to the side", closed: ENDS.closed, leak: ENDS.leak };

  /* ----------------------------------------------------------------------- the scripts --- */

  var NOTE = "% Power and speed are values of the simulator: test every recipe on your machine.";
  var HEAD = [
    NOTE,
    "InvertZAxis 1          % dip-in writing: z counts away from the glass",
    "GalvoScanMode",
    "ContinuousMode",
    "PowerScaling 1.0",
    "LaserPower 50          % percent",
    "ScanSpeed 10000        % micrometres per second",
    "",
  ];
  function job(title, lines) { return ["% " + title].concat(HEAD, lines, [""]).join("\n"); }
  function need() { return Array.prototype.slice.call(arguments); }

  var lessons = [];
  function lesson(l) { l.track = "waveguides"; l.machine = { objective: "63x-dill", resist: "ip-dip" }; lessons.push(l); }

  // 1 ---------------------------------------------------------------------------------------
  lesson({
    id: "wg-line", title: "A straight core", needs: need("line", "support", "loop"),
    goal: "A waveguide needs a solid core, and one line is far too thin. Build a straight core that lies on the glass: at least 8 µm long, 0.8 to 1.2 µm wide and 0.8 to 1.2 µm high, with no gap inside.",
    physics: "A waveguide is a core with a higher refractive index than its surroundings; the light stays in the core. This first one is polymer in air. One line of the simulator is about 0.2 µm wide and 0.56 µm high at this dose, so a core is made of lines beside each other (their distance is called hatching) and layers on top of each other (their distance is called slicing). The lines must overlap: a gap inside would scatter the light. A core of about 1 µm × 1 µm on glass was really printed and used, with air around it: doi 10.1063/1.4994806. The jobs of this track are dip-in jobs, like those of the group: the glass is above and the print hangs from it while it is written, so the 3D picture shows it upside down. In the texts, below always means at the glass.",
    view: { z: 0.4, axis: "x", at: 0 }, module: M("19-waveguides", "Waveguides"),
    starter: job("Build 1: a straight core", [
      "var $length = 10       % micrometres",
      "var $hatch = 0.4       % distance between two lines",
      "var $lines = 3         % lines beside each other",
      "var $x0 = -$length / 2",
      "var $x1 = $length / 2",
      "var $z = 0.1",
      "var $y = 0",
      "var $i = 0",
      "",
      "% one layer: lines along x, side by side",
      "for $i = 0 to $lines - 1",
      "  set $y = ($i - ($lines - 1) / 2) * $hatch",
      "  $x0 $y $z",
      "  $x1 $y $z",
      "  Write",
      "end",
      "% one layer is only half as high as the core should be",
    ]),
    solution: job("Build 1: a straight core", [
      "var $length = 10       % micrometres",
      "var $hatch = 0.2       % distance between two lines",
      "var $lines = 5         % lines beside each other",
      "var $slice = 0.3       % distance between two layers",
      "var $layers = 3",
      "var $x0 = -$length / 2",
      "var $x1 = $length / 2",
      "var $z = 0",
      "var $y = 0",
      "var $l = 0",
      "var $i = 0",
      "",
      "for $l = 0 to $layers - 1",
      "  set $z = 0.1 + $l * $slice",
      "  % one layer: lines along x, side by side",
      "  for $i = 0 to $lines - 1",
      "    set $y = ($i - ($lines - 1) / 2) * $hatch",
      "    $x0 $y $z",
      "    $x1 $y $z",
      "    Write",
      "  end",
      "end",
    ]),
    hints: [
      "Two things are missing. The lines are too far apart to join, and there is only one layer. Look at the section picture under the print: it shows the core cut across.",
      "Lines: set $hatch to 0.2, about the width of one line, and take more lines. Five lines then give a core about 1 µm wide.",
      "Layers: put a second loop around the first one. It runs over the layers and works out the height before the inner loop starts:  set $z = 0.1 + $l * 0.3",
      "The new variables must exist before the loop:  var $l = 0 . The frame is  for $l = 0 to 2  ...  end , with the whole old loop inside.",
    ],
    check: function (s) {
      var q = straightCore(s), c = q && q.core, size = q && c.n && isFinite(c.wide.lo);
      return [
        { ok: !!q && q.length >= 8 - 0.05, text: "A straight core at least 8 µm long" + (q ? " (now " + fmt(q.length, 1) + " µm)" : "") },
        { ok: !!q && c.closed(), text: !q || c.closed() ? "It is solid: one piece without a gap in every section" : "It is solid: one piece without a gap in every section (now " + c.why() + ")" },
        { ok: !!q && c.closed() && c.wide.within(0.8, 1.2) && c.high.within(0.8, 1.2), text: "0.8 to 1.2 µm wide and high" + (size ? " (now " + (c.broken ? "each piece is " : "") + c.wide.text() + " µm wide and " + c.high.text() + " µm high)" : "") },
        stands(s, "The core"),
      ];
    },
    next: "How far apart may the lines be? Try $hatch = 0.25, then 0.3, and look at the cuts: in the simulator the lines of 0.3 µm no longer join. A real resist has its own limit, so test it.",
  });

  // 2 ---------------------------------------------------------------------------------------
  lesson({
    id: "wg-bend", title: "A smooth bend", needs: need("curves"),
    goal: "This core bends by a quarter circle of 5 µm radius, but it is made of two straight pieces with a corner between them. Make it a smooth bend: its middle may leave the circle by no more than 0.03 µm.",
    physics: "GWL knows only straight pieces between points, so a bend is a chain of short pieces. With too few points it has corners. Light in a waveguide follows a gentle bend, but some of it leaks out where the bend is tight, and a corner is the tightest bend there is. All lines of the core must bend around the same centre: each line has its own radius, and the lines keep their distance. The larger the difference in refractive index, the tighter a bend may be; that is one reason why the group fills printed channels instead of only changing the dose (" + PAPER + ").",
    view: { z: 0.4, axis: "y", at: 0.3 }, module: M("19-waveguides", "Waveguides"),
    starter: job("Build 2: a bend with a corner", [
      "var $bend = 5          % radius of the bend, micrometres",
      "var $hatch = 0.2",
      "var $r = 0             % radius of one line",
      "var $c = 0",
      "var $z = 0",
      "var $l = 0",
      "var $i = 0",
      "",
      "for $l = 0 to 2",
      "  set $z = 0.1 + $l * 0.3",
      "  for $i = 0 to 4",
      "    set $r = $bend + ($i - 2) * $hatch",
      "    % three points by hand: at 0, 45 and 90 degrees",
      "    set $c = $r * 0.7071",
      "    $r 0 $z",
      "    $c $c $z",
      "    0 $r $z",
      "    Write",
      "  end",
      "end",
    ]),
    solution: job("Build 2: a smooth bend", [
      "var $bend = 5          % radius of the bend, micrometres",
      "var $n = 24            % straight pieces in the quarter circle",
      "var $hatch = 0.2",
      "var $r = 0             % radius of one line",
      "var $a = 0             % angle",
      "var $x = 0",
      "var $y = 0",
      "var $z = 0",
      "var $l = 0",
      "var $i = 0",
      "var $p = 0",
      "",
      "for $l = 0 to 2",
      "  set $z = 0.1 + $l * 0.3",
      "  for $i = 0 to 4",
      "    set $r = $bend + ($i - 2) * $hatch",
      "    for $p = 0 to $n",
      "      set $a = 3.14159265 / 2 * $p / $n",
      "      set $x = $r * cos($a)",
      "      set $y = $r * sin($a)",
      "      $x $y $z",
      "    end",
      "    Write",
      "  end",
      "end",
    ]),
    hints: [
      "The three points of each line stand at 0, 45 and 90 degrees. Between them the line cuts the corner of the circle by almost 0.4 µm.",
      "Replace the three points by a loop over many points. The angle runs from 0 to 90 degrees; GWL counts angles in radians, so to 3.14159265 / 2.",
      "Inside the loop:  set $a = 3.14159265 / 2 * $p / 24 , then  set $x = $r * cos($a)  and  set $y = $r * sin($a) , then the point line  $x $y $z .",
      "Write stands after the end of the point loop, not inside it: all points of one line belong to one trajectory. Declare $p, $a, $x and $y with var at the top.",
    ],
    check: function (s) {
      var q = bend(s), c = q && q.core, ok = !!q && q.arc > 0;
      return [
        { ok: ok && q.arc >= 84 && q.arc <= 100 && q.radius > 4.7 && q.radius < 5.3, text: "A quarter circle with a radius of 5 µm" + (ok ? " (now " + fmt(q.arc, 0) + " degrees with " + fmt(q.radius, 1) + " µm" + (q.arc > 100 ? ": cos and sin count in radians, a quarter circle ends at 3.14159265 / 2" : "") + ")" : "") },
        { ok: ok && q.wobble <= 0.03, text: "Smooth: the middle of the core leaves the circle by 0.03 µm or less" + (ok ? " (now " + fmt(q.wobble, 3) + " µm" + (q.wobble > 0.03 && q.arc <= 100 ? ": more points make shorter pieces" : "") + ")" : "") },
        { ok: ok && c.closed() && c.wide.within(0.8, 1.2) && c.high.within(0.8, 1.2), text: "The core stays solid, 0.8 to 1.2 µm wide and high, all along the bend" + (ok && !c.closed() ? " (now " + c.why() + ")" : ok ? " (now " + c.wide.text() + " µm wide and " + c.high.text() + " µm high)" : "") },
        stands(s, "The core"),
      ];
    },
    next: "How many pieces are enough? Set $n to 4, 6 and 8 and read the number in the list. Half the length of a piece makes a quarter of the error.",
  });

  // 3 ---------------------------------------------------------------------------------------
  lesson({
    id: "wg-row", title: "A row of cores", needs: need("loop"),
    goal: "Turn the single core into a row of at least five separate cores, 1.65 µm from middle to middle. Put the distance into a variable $spacing.",
    physics: "Light in one core reaches a little way out of it. When a second core is close enough, the light goes over to it and comes back: the cores are coupled. The coupling falls quickly as the distance grows, so the spacing is the number that sets how an array behaves, and it must be the same everywhere. A distance of 1.65 µm from middle to middle is that of one of the arrays the group printed (" + PAPER + "); there the cores stand upright in a block. A loop with a variable makes every distance equal, and one number changes the whole array.",
    view: { z: 0.4, axis: "x", at: 0 }, module: M("19-waveguides", "Waveguides"),
    starter: job("Build 3: one core of the row", [
      "var $hatch = 0.2",
      "var $x0 = -4",
      "var $x1 = 4",
      "var $y = 0",
      "var $z = 0",
      "var $l = 0",
      "var $i = 0",
      "",
      "% one core, 1 µm wide, with its middle at y = 0",
      "for $l = 0 to 2",
      "  set $z = 0.1 + $l * 0.3",
      "  for $i = 0 to 4",
      "    set $y = ($i - 2) * $hatch",
      "    $x0 $y $z",
      "    $x1 $y $z",
      "    Write",
      "  end",
      "end",
    ]),
    solution: job("Build 3: a row of cores", [
      "var $cores = 5",
      "var $spacing = 1.65    % from middle to middle, micrometres",
      "var $hatch = 0.2",
      "var $x0 = -4",
      "var $x1 = 4",
      "var $c = 0             % the middle of one core",
      "var $y = 0",
      "var $z = 0",
      "var $k = 0",
      "var $l = 0",
      "var $i = 0",
      "",
      "for $k = 0 to $cores - 1",
      "  set $c = ($k - ($cores - 1) / 2) * $spacing",
      "  for $l = 0 to 2",
      "    set $z = 0.1 + $l * 0.3",
      "    for $i = 0 to 4",
      "      set $y = $c + ($i - 2) * $hatch",
      "      $x0 $y $z",
      "      $x1 $y $z",
      "      Write",
      "    end",
      "  end",
      "end",
    ]),
    hints: [
      "The two loops write one core around y = 0. A third loop around both of them repeats it; each time the middle lies further along y.",
      "At the top:  var $spacing = 1.65 ,  var $c = 0  and  var $k = 0 . The new loop runs  for $k = 0 to 4  and begins with  set $c = $k * $spacing .",
      "The lines must move with the core:  set $y = $c + ($i - 2) * $hatch . Do not forget the extra end.",
    ],
    check: function (s) {
      var q = cores(s), c = q && q.core, gaps = new Range(), line = 0;
      if (q && q.count > 1) {
        var ax = longAxis(q.at.map(function (p) { return [p[0], p[1], 0]; })), d = ax.dir;
        var t = q.at.map(function (p) { var x = p[0] - ax.centre[0], y = p[1] - ax.centre[1]; line = Math.max(line, Math.abs(x * d[1] - y * d[0])); return x * d[0] + y * d[1]; }).sort(function (a, b) { return a - b; });
        for (var i = 1; i < t.length; i++) gaps.add(t[i] - t[i - 1]);
      }
      var apart = isFinite(gaps.lo);
      return [
        { ok: !!q && q.count >= 5 && !c.broken, text: "At least five separate cores" + (q ? " (now " + q.count + (c.broken ? ", but not in every section" : "") + ")" : "") },
        { ok: apart && line < 0.05 && gaps.lo >= 1.6 && gaps.hi <= 1.7, text: "In one row, 1.65 µm from middle to middle" + (apart ? " (now " + gaps.text() + " µm)" : "") },
        { ok: !!q && !c.gaps && !c.empty && q.length >= 6 && c.wide.within(0.7, 1.2) && c.high.within(0.7, 1.2), text: "Every core is solid, 0.7 to 1.2 µm wide and high and at least 6 µm long" + (q && c.gaps ? " (now " + c.why() + ")" : q && isFinite(c.wide.lo) ? " (now " + c.wide.text() + " µm wide, " + c.high.text() + " µm high, " + fmt(q.length, 1) + " µm long)" : "") },
        stands(s, "Every core"),
      ];
    },
    next: "Change only $spacing, to 2 or to 1.2, and see the whole row follow. At 1.1 the cores nearly touch: in the section picture little empty space is left between them.",
  });

  // 4 ---------------------------------------------------------------------------------------
  lesson({
    id: "wg-helix", title: "A helical core", needs: need("curves", "wg-row"),
    goal: "This core stands upright and goes straight up. Make it a helix: its middle shall run around a circle of radius 1 µm and make at least one full turn in the 8 µm of height, evenly. Use the variables $radius and $pitch.",
    physics: "The arrays of the group are written standing up, layer by layer. In each layer a core is only a small disc, here two rings around a middle point. When the middle moves a little from layer to layer, the stack of discs leans, and when it moves around a circle the core becomes a helix. The height for one turn is called the pitch. In the paper the light in helical cores behaves as if the array changed periodically in time (" + PAPER + "). Its helices have a radius of 0.36 µm and a pitch of 72 µm, so slim that in 8 µm you would see almost nothing: the numbers of this lesson are chosen to be seen.",
    view: { z: 4, axis: "y", at: 0 }, module: M("19-waveguides", "Waveguides"),
    starter: job("Build 4: an upright core", [
      "var $pi = 3.14159265",
      "var $height = 8        % micrometres",
      "var $slice = 0.25      % distance between two layers",
      "var $ring = 0          % radius of a ring",
      "var $cx = 0            % the middle of the core in this layer",
      "var $cy = 0",
      "var $x = 0",
      "var $y = 0",
      "var $z = 0",
      "var $l = 0",
      "var $i = 0",
      "var $p = 0",
      "",
      "for $l = 0 to $height / $slice",
      "  set $z = 0.1 + $l * $slice",
      "  set $cx = 0",
      "  set $cy = 0",
      "  % one disc: two rings around the middle",
      "  for $i = 0 to 1",
      "    set $ring = 0.1 + $i * 0.17",
      "    for $p = 0 to 16",
      "      set $x = $cx + $ring * cos($p * $pi / 8)",
      "      set $y = $cy + $ring * sin($p * $pi / 8)",
      "      $x $y $z",
      "    end",
      "    Write",
      "  end",
      "end",
    ]),
    solution: null,
    hints: [
      "Only the two lines that set $cx and $cy have to change. They must depend on the height $z.",
      "The angle grows with the height: one full turn, 2 * $pi, for every $pitch of height. So  set $a = 2 * $pi * $z / $pitch .",
      "Then  set $cx = $radius * cos($a)  and  set $cy = $radius * sin($a) . Declare  var $radius = 1 ,  var $pitch = 8  and  var $a = 0  at the top.",
    ],
    check: function (s) {
      var q = helix(s), c = q && q.core, bent = !!q && q.radius > 0;
      return [
        { ok: !!q && c.closed() && c.wide.within(0.5, 1.2) && c.high.within(0.5, 1.2) && q.height >= 7.5, text: "An upright core, solid and at least 0.5 µm wide at every height, about 8 µm tall" + (q ? c.closed() ? " (now " + fmt(q.height, 1) + " µm tall and " + c.wide.text() + " µm wide)" : " (now " + c.why() + ")" : "") },
        { ok: bent && q.radius >= 0.9 && q.radius <= 1.1 && q.off <= 0.12, text: "Its middle runs around a circle of radius 1 µm" + (!q ? "" : bent && q.radius > 5 ? " (now it swings to and fro instead of going round)" : bent ? " (now " + fmt(q.radius, 2) + " µm" + (q.off > 0.12 ? ", but it leaves the circle by " + fmt(q.off, 2) + " µm" : "") + ")" : " (now it goes straight up)") },
        { ok: bent && q.turns >= 0.97 && q.even <= 12, text: "At least one full turn, rising evenly" + (bent && q.radius <= 5 ? " (now " + fmt(q.turns, 2) + " turns; one turn takes " + fmt(q.pitch, 1) + " µm" + (q.pitch < 3 ? ": cos and sin count in radians, a full turn is 2 * $pi" : "") + ")" : "") },
        stands(s, "The helix"),
      ];
    },
    next: "Put a minus sign before the angle: the helix turns the other way round. In the paper one core at the edge with the opposite sense was one of the defects that were studied. Then try $radius = 0.36 and $pitch = 72, the numbers of the paper: 8 µm show only a slight lean.",
  });
  lessons[3].solution = lessons[3].starter.replace("Build 4: an upright core", "Build 4: a helical core")
    .replace("var $ring = 0 ", "var $radius = 1        % of the helix, micrometres\nvar $pitch = 8         % height of one turn, micrometres\nvar $a = 0             % angle\nvar $ring = 0 ")
    .replace("  set $cx = 0\n  set $cy = 0\n", "  set $a = 2 * $pi * $z / $pitch\n  set $cx = $radius * cos($a)\n  set $cy = $radius * sin($a)\n");

  // 5 ---------------------------------------------------------------------------------------
  lesson({
    id: "wg-honeycomb", title: "A honeycomb array", needs: need("wg-row"),
    goal: "Twelve short upright cores stand on a square grid. Put them on a honeycomb: every core has at most three neighbours, all 1.65 µm away and 120 degrees apart. Keep at least twelve cores.",
    physics: "The arrangement of the cores decides where the light can go. On a square grid a core inside the array has four neighbours, on a honeycomb three. The helical arrays of the group stand on a honeycomb (" + PAPER + "). It can be built from zigzag rows: along x the columns stand √3/2 of the spacing apart, and the cores step up and down by a quarter of the spacing; the next row lies one and a half spacings further and starts with the opposite step.",
    view: { z: 0.8, axis: "y", at: 0.41 }, look: { azimuth: 34, elevation: -38 }, module: M("19-waveguides", "Waveguides"),
    starter: job("Build 5: cores on a square grid", [
      "var $pi = 3.14159265",
      "var $spacing = 1.65    % from middle to middle, micrometres",
      "var $cols = 4          % along x",
      "var $rows = 3          % along y",
      "var $ring = 0",
      "var $cx = 0",
      "var $cy = 0",
      "var $x = 0",
      "var $y = 0",
      "var $z = 0",
      "var $l = 0",
      "var $m = 0",
      "var $k = 0",
      "var $i = 0",
      "var $p = 0",
      "",
      "for $l = 0 to 6",
      "  set $z = 0.1 + $l * 0.25",
      "  for $m = 0 to $rows - 1",
      "    for $k = 0 to $cols - 1",
      "      % the middle of the core in column $k and row $m",
      "      set $cx = $k * $spacing",
      "      set $cy = $m * $spacing",
      "      for $i = 0 to 1",
      "        set $ring = 0.1 + $i * 0.17",
      "        for $p = 0 to 16",
      "          set $x = $cx + $ring * cos($p * $pi / 8)",
      "          set $y = $cy + $ring * sin($p * $pi / 8)",
      "          $x $y $z",
      "        end",
      "        Write",
      "      end",
      "    end",
      "  end",
      "end",
    ]),
    solution: null,
    hints: [
      "Only the lines that set $cx and $cy have to change. First the distances: columns sqrt(3) / 2 * $spacing apart, rows 1.5 * $spacing apart.",
      "Then the zigzag: a core moves up by $spacing / 4 when $k + $m is even, and down by $spacing / 4 when it is odd. mod($k + $m, 2) is 0 or 1.",
      "In one line:  set $cy = $m * 1.5 * $spacing + (1 - 2 * mod($k + $m, 2)) * $spacing / 4",
      "And for x:  set $cx = $k * $spacing * sqrt(3) / 2",
    ],
    check: function (s) {
      var q = cores(s, "z"), c = q && q.core, n = q ? q.count : 0, near = new Range(), most = 0, inner = 0, crooked = 0, lonely = 0;
      if (n > 1) {
        var P = q.at, dist = function (a, b) { return Math.hypot(a[0] - b[0], a[1] - b[1]); };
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
      return [
        { ok: n >= 12 && !c.broken, text: "At least twelve separate upright cores, each in one piece" + (q ? " (now " + n + (c.broken ? ", but not in every section" : "") + ")" : "") },
        { ok: n > 1 && near.lo >= 1.6 && near.hi <= 1.7, text: "Every core has its nearest neighbour 1.65 µm away" + (n > 1 ? " (now " + near.text() + " µm)" : "") },
        { ok: n > 1 && most === 3 && inner >= 1 && !crooked && !lonely, text: "At most three neighbours, 120 degrees apart" + (n > 1 ? most > 3 ? " (now a core has " + most + " neighbours)" : crooked || lonely ? " (now some directions do not fit: check the zigzag)" : most < 3 ? " (now a core has " + most + " at most)" : "" : "") },
        { ok: !!q && !c.gaps && !c.empty && c.wide.within(0.5, 1.2) && c.high.within(0.5, 1.2), text: "Every core is solid" + (q && c.gaps ? " (now " + c.why() + ")" : q && isFinite(c.wide.lo) ? " (" + c.wide.text() + " µm wide)" : "") },
        stands(s, "Every core"),
      ];
    },
    next: "Set $cols to 6 and $rows to 4: the array grows and nothing else has to change. In the next lesson you write the opposite: not the cores, but the block around them.",
  });
  lessons[4].solution = lessons[4].starter.replace("Build 5: cores on a square grid", "Build 5: cores on a honeycomb")
    .replace("set $cx = $k * $spacing\n", "set $cx = $k * $spacing * sqrt(3) / 2\n")
    .replace("set $cy = $m * $spacing\n", "set $cy = $m * 1.5 * $spacing + (1 - 2 * mod($k + $m, 2)) * $spacing / 4\n");

  // 6 ---------------------------------------------------------------------------------------
  lesson({
    id: "wg-channel", title: "The inverse: a channel", needs: need("support", "wg-row"),
    goal: "Now write everything except the core. This block is solid. Leave one round channel of 0.5 µm radius unwritten in its middle, empty from the glass to the open top: every line that meets the channel must stop at its edge and go on behind it.",
    physics: "The group prints the inverse of its arrays: a block of IP-Dip with hollow channels. After development the channels are filled with another material, SU8-2, and the filled channels are the cores (" + PAPER + "). To leave a channel out, each line of a layer is split. A line along x at the position y meets a circle with radius r around x = 0, y = 0 at x = −√(r² − y²) and again at x = +√(r² − y²): stop at the first place, start again at the second. For a line that passes outside, r² − y² is negative. It has no root, and the line stays whole.",
    view: { z: 1, axis: "y", at: 0 }, look: { azimuth: 34, elevation: -38 }, module: M("20-infiltration", "Infiltration"),
    starter: job("Build 6: a solid block", [
      "var $r = 0.5           % radius of the channel, micrometres",
      "var $half = 1.5        % half the side of the block",
      "var $hatch = 0.15      % distance between two lines",
      "var $slice = 0.3       % distance between two layers",
      "var $x0 = -$half",
      "var $x1 = $half",
      "var $d = 0             % for the root",
      "var $a = 0             % for the edge of the channel",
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
      "The middle of the channel is at x = 0, y = 0. Work out for every line  set $d = $r * $r - $y * $y . If $d is above 0 the line meets the channel.",
      "Use  if $d > 0  ...  else  ...  end . In the else part the whole line stays as it is.",
      "In the if part write two short lines. The first runs from $x0 to  -sqrt($d) , the second from  sqrt($d)  to $x1. Each needs its own Write.",
      "A point line takes no calculations, so  set $a = -sqrt($d)  first, write the point  $a $y $z , and after the first Write  set $a = sqrt($d) .",
    ],
    check: function (s) {
      var h = hollow(s), ch = h ? h.channels : [], c = ch[0], one = ch.length === 1;
      var block = !!h && h.size[0] >= 2.4 && h.size[1] >= 2.4 && h.top >= 1.7 && h.pieces === 1;
      return [
        { ok: block, text: "A block in one piece, at least 2.4 µm wide on both sides and 1.7 µm high" + (h ? " (now " + fmt(h.size[0], 1) + " × " + fmt(h.size[1], 1) + " × " + fmt(h.top, 1) + " µm)" : "") },
        { ok: one && c.up === "open" && c.down !== "closed" && c.down !== "leak", text: "One channel, empty from the glass to the open top" + (!h ? "" : !ch.length ? " (now there is no closed ring of polymer around an empty place)" : !one ? " (now " + ch.length + " channels)" : c.up !== "open" ? " (now at the top: " + ENDS[c.up] + ")" : c.down === "closed" ? " (now polymer lies in it near the glass)" : c.down === "leak" ? " (now there is a hole in its wall)" : "") },
        { ok: one && Math.abs(c.radius.mean - 0.5) <= 0.05 && c.radius.min >= 0.4 && c.round <= 1.25, text: "It is round, with a radius of 0.5 µm" + (one ? " (now " + fmt(c.radius.mean, 2) + " µm, " + (c.round <= 1.25 ? "round" : "not round: its widest radius is " + fmt(c.round, 2) + " times its smallest") + ")" : "") },
        { ok: !!h && !(h.bubbles > 0.004), text: "The polymer around it is solid" + (h && h.bubbles > 0.004 ? " (now it holds enclosed bubbles of liquid: put lines and layers closer together)" : "") },
        stands(s, "The block"),
      ];
    },
    next: "The channel stands on the glass, so its lower end is closed by the glass. The next lesson lifts the block. Its wall also has steps, one per line. The next script smooths them: there the lines stop a little further out, and a ring in every layer closes the gap.",
  });
  lessons[5].solution = lessons[5].starter.replace("Build 6: a solid block", "Build 6: a block with one channel")
    .replace("    % one whole line, from side to side\n    $x0 $y $z\n    $x1 $y $z\n    Write\n",
      ["    set $d = $r * $r - $y * $y", "    if $d > 0              % the line meets the channel: two parts", "      set $a = -sqrt($d)", "      $x0 $y $z", "      $a $y $z", "      Write", "      set $a = sqrt($d)", "      $a $y $z", "      $x1 $y $z", "      Write",
        "    else                   % the line passes outside: one part", "      $x0 $y $z", "      $x1 $y $z", "      Write", "    end", ""].join("\n"));

  // 7 and 8 share one job: the block ---------------------------------------------------------
  // o: { title, cols, rows, lift (height of the feet; 0: the block stands on the glass), feet, mark, close, map }
  function block(o) {
    var L = [
      "% ---- the numbers of the paper (" + PAPER.replace(/^.*doi /, "doi ") + ")",
      "var $spacing = 1.65    % from middle to middle of two channels, micrometres",
      "var $r = 0.37          % radius of a channel",
      "% ---- chosen for this lesson",
      "var $cols = " + o.cols + "          % channels along x",
      "var $rows = " + o.rows + "          % rows along y",
      "var $layers = 8        % 8 layers of 0.3 µm: 2.4 µm high. The real block: 468 µm",
      "var $slice = 0.3",
      "var $hatch = 0.2",
      "var $edge = 0.5        % polymer outside the outer channels",
      "var $feet = " + fmt(o.lift, 1) + "          % height of the feet below the block" + (o.lift ? "" : ": none yet"),
    ];
    if (o.close != null) L.push("var $closed = " + o.close + "         % number of the channel whose lower end is closed (0: none)");
    L.push(
      "% ---- worked out from them",
      "var $pi = 3.14159265",
      "var $dx = $spacing * sqrt(3) / 2",
      "var $dy = $spacing * 1.5",
      "var $ring = $r + 0.11  % lines and rings stay half a line outside the channel",
      "var $x1 = ($cols - 1) * $dx / 2 + $r + $edge",
      "var $y1 = ($rows - 1) * $dy / 2 + $spacing / 4 + $r + $edge",
      "var $x0 = -$x1",
      "var $y0 = -$y1",
      "var $lines = floor(2 * $y1 / $hatch)",
      "var $cx = 0", "var $cy = 0", "var $d = 0", "var $a = 0", "var $b = 0", "var $x = 0", "var $y = 0", "var $z = 0",
      "var $l = 0", "var $m = 0", "var $k = 0", "var $i = 0", "var $j = 0");
    if (o.close != null || o.map) L.push("var $n = 0             % number of a channel");
    L.push("");
    if (o.feet) L.push(
      "% ---- the feet: low walls along y, between the columns of channels",
      "for $l = 0 to 5",
      "  set $z = 0.1 + $l * $feet / 6",
      "  for $k = 0 to $cols",
      "    for $i = 0 to 2",
      "      set $x = ($k - $cols / 2) * $dx + ($i - 1) * 0.12",
      "      $x $y0 $z",
      "      $x $y1 $z",
      "      Write",
      "    end",
      "  end",
      "end",
      "");
    if (o.map) L.push(
      "% ---- a list of the channels in the log",
      "for $m = 0 to $rows - 1",
      "  for $k = 0 to $cols - 1",
      "    set $n = $m * $cols + $k + 1",
      "    set $cx = ($k - ($cols - 1) / 2) * $dx",
      "    set $cy = ($m - ($rows - 1) / 2) * $dy + (1 - 2 * mod($k + $m, 2)) * $spacing / 4",
      "    MessageOut \"channel %d: x %.2f, y %.2f\" # ($n, $cx, $cy)",
      "  end",
      "end",
      "");
    L.push(
      "% ---- the block, layer by layer",
      "for $l = 0 to $layers - 1",
      "  set $z = $feet + 0.1 + $l * $slice");
    if (o.mark) L.push(
      "  % the mark: a fin at the corner of channel 1",
      "  for $i = 0 to 2",
      "    set $y = $y0 + $i * 0.15",
      "    set $x = $x0 - 0.5",
      "    $x $y $z",
      "    $x0 $y $z",
      "    Write",
      "  end");
    L.push(
      "  % a ring around every channel",
      "  for $m = 0 to $rows - 1",
      "    for $k = 0 to $cols - 1",
      "      set $cx = ($k - ($cols - 1) / 2) * $dx",
      "      set $cy = ($m - ($rows - 1) / 2) * $dy + (1 - 2 * mod($k + $m, 2)) * $spacing / 4",
      "      for $i = 0 to 24",
      "        set $x = $cx + $ring * cos($i * $pi / 12)",
      "        set $y = $cy + $ring * sin($i * $pi / 12)",
      "        $x $y $z",
      "      end",
      "      Write",
      "    end",
      "  end",
      "  % lines along x; each stops at a channel and goes on behind it",
      "  for $j = 0 to $lines",
      "    set $y = $y0 + $j * 2 * $y1 / $lines",
      "    set $a = $x0                     % here the next piece of the line begins",
      "    for $k = 0 to $cols - 1",
      "      for $m = 0 to $rows - 1");
    if (o.close != null) L.push("        set $n = $m * $cols + $k + 1");
    L.push(
      "        set $cx = ($k - ($cols - 1) / 2) * $dx",
      "        set $cy = ($m - ($rows - 1) / 2) * $dy + (1 - 2 * mod($k + $m, 2)) * $spacing / 4",
      "        set $d = $ring * $ring - ($y - $cy) * ($y - $cy)");
    if (o.close != null) L.push(
      "        if $n == $closed and $l < 2      % two full layers close this one below",
      "          set $d = 0",
      "        end");
    L.push(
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
      "end");
    return job(o.title, L);
  }

  // 7 ---------------------------------------------------------------------------------------
  lesson({
    id: "wg-block", title: "A hollow block on feet", needs: need("wg-honeycomb", "wg-channel"),
    goal: "Four channels run through this block, but it stands flat on the glass, so their lower ends, those at the glass, are shut. Lift the block off the glass and carry it on feet: low walls between the channels. In the end every channel must be open below and above, and everything must be one piece on the glass.",
    physics: "A channel can only be washed out and filled well when both its ends are open: liquid goes in at one end, and what was inside leaves at the other. The group puts its blocks on a grid; the paper says that this makes the shrinking even and helps to get the unhardened resist out of the channels (" + PAPER + "). The feet here are a simple form of such a support: walls along y under the polymer between the channels, open at both sides. Spacing 1.65 µm and channel radius 0.37 µm are numbers of the paper. The real block is about 468 µm high and its channels are slim helices; you build a short straight section of 2.4 µm, so that the simulator can follow.",
    module: M("20-infiltration", "Infiltration"),
    look: { azimuth: 20, elevation: -32 },
    starter: block({ title: "Build 7: a block that stands on the glass", cols: 2, rows: 2, lift: 0 }),
    solution: block({ title: "Build 7: a hollow block on feet", cols: 2, rows: 2, lift: 1.6, feet: true }),
    hints: [
      "Set $feet to 1.6 and look: the block now floats in the liquid and washes away. It needs something to stand on, written before the block.",
      "Write walls along y, from $y0 to $y1. The channels of column $k are at ($k - ($cols - 1) / 2) * $dx, so there is polymer above a wall at ($k - $cols / 2) * $dx, for $k = 0 to $cols.",
      "One wall is a few lines side by side, 0.12 µm apart, and several layers high, from z = 0.1 up to the block. That makes three loops: layers $l, walls $k, lines $i.",
      "Inside the loops:  set $z = 0.1 + $l * $feet / 6  ( $l = 0 to 5 ),  set $x = ($k - $cols / 2) * $dx + ($i - 1) * 0.12  ( $i = 0 to 2 ), then the points  $x $y0 $z  and  $x $y1 $z , then Write.",
    ],
    check: function (s) {
      var h = hollow(s), ch = h ? numbered(h.channels) : [], n = ch.length;
      var low = endsText(ch, "down", h && h.bottom > 0.3 ? SEALED : ENDS), high = endsText(ch, "up", ENDS), rad = new Range();
      ch.forEach(function (c) { rad.add(c.radius.min); rad.add(c.radius.max); });
      return [
        { ok: n >= 4, text: "A block with at least four channels" + (h ? " (now " + n + ")" : "") },
        { ok: n >= 4 && !low, text: "Every channel is open below" + (n && low ? " (now " + low + ")" : "") },
        { ok: n >= 4 && !high, text: "Every channel is open above, and no wall has a hole" + (n && high ? " (now " + high + ")" : "") },
        { ok: n >= 4 && rad.lo >= 0.29 && rad.hi <= 0.45 && h.top - h.bottom >= 2, text: "The channels keep their radius of about 0.37 µm over at least 2 µm of height" + (n ? " (now " + rad.text() + " µm over " + fmt(h.top - h.bottom, 1) + " µm" + (rad.lo < 0.29 && h.bottom > 0.3 ? ": is one half shut by a foot below it?" : "") + ")" : "") },
        { ok: !!h && h.pieces === 1 && !(h.bubbles > 0.004), text: "The block is one solid piece" + (h && h.bubbles > 0.004 ? " (now it holds enclosed bubbles of liquid)" : h && h.pieces > 1 ? " (now it falls into " + h.pieces + " pieces)" : "") },
        stands(s, "Everything"),
      ];
    },
    next: "Set $cols to 3: the block, its channels and its feet grow together. On the real machine the first layer above the gaps spans gaps of about a micrometre, with only liquid behind it; whether it sags has to be tested. A long, narrow channel also needs a long development: the paper names about 45 minutes in PGMEA and 30 minutes in isopropanol for its block.",
  });

  // 8 ---------------------------------------------------------------------------------------
  lesson({
    id: "wg-select", title: "Tell the channels apart", needs: need("wg-block"),
    goal: "Under a microscope this block looks the same when it is turned round, so nobody can say which channel is which. First write a mark, a small fin that sticks out at the corner of channel 1 (small x, small y). Then prove that your numbers are right: close the lower end of channel 3, and of no other, by its number.",
    physics: "Whoever wants to fill single channels must be able to name them. So the script gives every channel a number, $m * $cols + $k + 1, from its row $m and its column $k; the log lists all numbers with their places. The mark ties these numbers to the real block. Closing an end from the script is a way to test this, and an idea known from glass fibres: single holes were closed by laser writing, and then the open ones were filled (doi 10.1364/oe.18.025232). For a block whose channels are all to be used, set the number back to 0: all ends stay open, which also helps when the resist is washed out.",
    note: "Selective infiltration: only chosen channels are filled. This was done in the bachelor thesis of A. Bayazeed, from the bottom, with a fine needle. The details follow. The block of this lesson is made ready for it: every channel has a number, and with no end closed all channels are open below.",
    module: M("20-infiltration", "Infiltration"),
    look: { azimuth: 20, elevation: -32 },
    starter: block({ title: "Build 8: six channels, but which is which?", cols: 3, rows: 2, lift: 1.6, feet: true, map: true }),
    solution: block({ title: "Build 8: a marked block with numbered channels", cols: 3, rows: 2, lift: 1.6, feet: true, map: true, mark: true, close: 3 }),
    hints: [
      "The mark: in every layer of the block, three short lines beside each other, from x = $x0 - 0.5 to $x0, close to y = $y0. Put them at the start of the layer loop.",
      "For example, inside  for $i = 0 to 2 :  set $y = $y0 + $i * 0.15 ,  set $x = $x0 - 0.5 , the points  $x $y $z  and  $x0 $y $z , then Write.",
      "Closing: a line is split only when $d is above 0. In the first two layers of the block ($l below 2) set $d to 0 for the chosen channel; then the lines run through under it.",
      "Before  if $d > 0  put:  set $n = $m * $cols + $k + 1 , then  if $n == 3 and $l < 2 , then  set $d = 0 , then  end .",
    ],
    check: function (s) {
      var h = hollow(s), ch = h ? numbered(h.channels) : [], n = ch.length, m = n ? markOf(h) : { corner: null };
      var at = null, shut = ch.filter(function (c) { return c.down === "closed"; }), others = ch.filter(function (c) { return c.number !== 3 && c.down !== "open"; });
      if (m.corner) at = ch.slice().sort(function (a, b) { return (b.x * m.corner[0] + b.y * m.corner[1]) - (a.x * m.corner[0] + a.y * m.corner[1]); })[0];
      var good = !!m.corner && m.corner[0] < 0 && m.corner[1] < 0, high = endsText(ch, "up", ENDS);
      return [
        { ok: n >= 6, text: "A block with six channels" + (h ? " (now " + n + ")" : "") },
        { ok: good, text: "A mark sticks out at the corner of channel 1" + (!n || good ? "" : m.corner ? " (now it is at the corner of channel " + at.number + ")" : m.same ? " (now the same mark stands at several corners)" : " (now the outline has no mark)") },
        { ok: n >= 6 && shut.length === 1 && shut[0].number === 3, text: "Channel 3, and only channel 3, is closed below" + (!n ? "" : shut.length ? shut.length === 1 && shut[0].number === 3 ? "" : " (now closed: " + names(shut) + ")" : " (now none is closed)") },
        { ok: n >= 6 && !others.some(function (c) { return c.down !== "closed"; }) && !high, text: "All channels are open above, all but channel 3 are open below, and no wall has a hole" + (high ? " (now " + high + ")" : "") },
        { ok: !!h && h.pieces === 1 && !(h.bubbles > 0.004), text: "The block is one solid piece" + (h && h.bubbles > 0.004 ? " (now it holds enclosed bubbles of liquid)" : "") },
        stands(s, "Everything"),
      ];
    },
    next: "Set the number back to 0: now all channels are open, and the mark still says which is which. This block is ready for selective infiltration from the bottom, which this course describes later. Before you print it for real: power, speed, line distances and washing out all have to be tested on your machine.",
  });

  /* ---------------------------------------------------------------------- the examples --- */
  function copy(id, from, title, note) {
    var l = lessons.filter(function (q) { return q.id === from; })[0];
    return { id: id, title: title, note: note, script: l.solution.replace(/^% Build \d: /, "% "), objective: "63x-dill", resist: "ip-dip" };
  }
  var examples = [
    copy("wg-bend", "wg-bend", "A bent waveguide", "A core of 15 lines around a quarter circle, on the glass."),
    copy("wg-row", "wg-row", "A row of waveguides", "Five straight cores; $spacing sets their distance."),
    copy("wg-helix", "wg-helix", "A helical waveguide", "An upright core whose middle moves around a circle from layer to layer."),
    copy("wg-honeycomb", "wg-honeycomb", "A honeycomb array", "Twelve upright cores, each with up to three neighbours."),
    { id: "wg-block", title: "A hollow block to fill", note: "Six numbered channels, open at both ends, on feet, with a mark at channel 1. A short section with the spacing and radius of a real sample.",
      script: block({ title: "a hollow block: six numbered channels, all open", cols: 3, rows: 2, lift: 1.6, feet: true, map: true, mark: true, close: 0 }), objective: "63x-dill", resist: "ip-dip" },
  ];

  return { lessons: lessons, examples: examples,
    tools: { section: section, straightCore: straightCore, bend: bend, cores: cores, helix: helix, hollow: hollow, numbered: numbered, markOf: markOf } };
  };
});
