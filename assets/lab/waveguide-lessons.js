/* Two tracks of the print lab: "Build waveguides", eight lessons from a straight core to a hollow block
 * whose channels are numbered, and "Build the infiltration base", five lessons on the parts of the printed
 * base that leads two liquids to different channels. Loaded before lessons.js, which calls it with its
 * helpers and joins the lessons to its own list. Notes: assets/lab/LESSONS.md.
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
  function isRamp(r) { return r.ramp >= RAMP[0] && r.ramp <= RAMP[1] && r.low <= 0.75 && r.step <= 0.65 && r.rises <= 0.15 && !r.hangs; }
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
    var ends = [a.d, back].map(function (d) { return fall(heights(s.field, a.o, d, a.e, half, 0.6)); });
    ends.sort(function (p, q) { return (isRamp(q) - isRamp(p)) || (q.ramp - p.ramp); });
    var tip = ends[0], other = ends[1], wide = new Range();
    [-1, -0.5, 0, 0.5, 1].forEach(function (t) {
      var c = section(s.field, [a.o[0] + t * a.d[0], a.o[1] + t * a.d[1], 0.3], [a.e[0], a.e[1], 0], [0, 0, 1], [-3, 3], [0, 0.04], 0.04);
      if (c.hard.length) wide.add(Math.max.apply(null, c.hard.map(function (q) { return q.wide; })));
    });
    return { length: a.L, full: Math.max(tip.full, other.full), wide: wide, tip: tip, long: tip.long + other.long, fault: solidBar(s.field, a, 0.4 - a.L / 2, a.L / 2 - 0.4, s.field.box[1][2]), along: a };
  }

  // every exposed straight piece of the job, with its time, on the sample
  function pieces(s) { return s.job.segments.filter(function (g) { return g.ratio > 0; }); }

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
    if (!best || best.sum > 2.5) return out;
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
    var o = [middle(col, c.u0), middle(row, c.v0)], out = { arms: [], ramps: 0, bars: 0, solid: c.hard.length === 1, up: true, middle: 0 };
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

  /* ---- a block on feet that stand in a ring: how many ways lead out of the room under the block, and how wide they are */
  function feet(s) {
    if (!printed(s)) return null;
    var f = s.field, b = f.box, pts = hardPoints(f); if (!pts.length) return null;
    var cx = 0, cy = 0, R = 0, top = 0, z;
    var x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    pts.forEach(function (p) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); top = Math.max(top, p[2]); });
    cx = (x0 + x1) / 2; cy = (y0 + y1) / 2; R = Math.min(x1 - x0, y1 - y0) / 2;
    // the room: from the glass up to the first polymer, above the inner part of the disc
    var roof = [], thick = [];
    for (var i = 0; i < 25; i++) {
      var q = 0.09 * R * Math.sqrt(i), g = i * 2.39996, x = cx + q * Math.cos(g), y = cy + q * Math.sin(g);
      for (z = 0.03; z < top && f.sample(x, y, z) < 1; z += 0.03); roof.push(z);
      var h = 0; for (; z < b[1][2]; z += 0.03) if (f.sample(x, y, z) >= 1) h += 0.03; thick.push(h);
    }
    roof.sort(function (p, q) { return p - q; }); thick.sort(function (p, q) { return p - q; });
    var out = { radius: R, room: roof[2], thick: thick[2], feet: 0, ways: 0, gap: new Range(), carry: 0, bubbles: bubbles(f), pieces: 0 };
    if (!(out.room > 0.35)) return out;
    var c = section(f, [cx, cy, 0.5 * out.room], [1, 0, 0], [0, 1, 0], [-R - 0.6, R + 0.6], [-R - 0.6, R + 0.6], 0.04), i0 = c.id[Math.round((R + 0.6) / 0.04) * (c.nu + 1)];
    out.pieces = c.hard.length;
    var inner = c.empty.filter(function (e) { return e.n === i0; })[0];
    out.open = !!inner && inner.rim;
    // around the ring: at every angle the way outwards is free or blocked
    var N = 720, free = [], k;
    for (k = 0; k < N; k++) { var w = k * 2 * Math.PI / N, ok = true; for (var r = 0.5 * R; r <= R + 0.2 && ok; r += 0.05) if (f.sample(cx + r * Math.cos(w), cy + r * Math.sin(w), 0.5 * out.room) >= 1) ok = false; free.push(ok); }
    var start = free.indexOf(false);
    if (start < 0) return out;
    var run = 0, solid = 0;
    for (k = 1; k <= N; k++) { if (free[(start + k) % N]) run++; else { if (run) { out.ways++; out.gap.add(run * 2 * Math.PI / N * 0.85 * R); } run = 0; solid++; } }
    out.feet = out.ways; out.carry = solid / N;
    return out;
  }

  /* ---- the small base: from which opening does the empty space reach which channel?
     The empty places inside the ring are followed in three dimensions, never around the outside.
     -> { channels: numbered, each with .from (list of the openings, 0 or 1), openings: [{ angle, wide }], apart (degrees),
          middle: share of the space between the two halves that is polymer, hole: [x, y, z] or null, bottom, pieces, bubbles } */
  function rooms(s) {
    var h = hollow(s); if (!h) return null;
    if (h._rooms) return h._rooms;
    var f = s.field, list = numbered(h.channels), R = Math.min(h.size[0], h.size[1]) / 2, c = [h.body.u, h.body.v], out = h._rooms = { channels: list, openings: [], apart: 0, middle: 0, hole: null, bottom: h.bottom, top: h.top, radius: R, pieces: h.pieces, bubbles: h.bubbles, tight: true };
    list.forEach(function (q) { q.from = []; });
    if (!(h.bottom > 0.5) || !(R > 2)) return out;
    var H = 0.1, m = Math.ceil(R / H), n = 2 * m + 1, nz = Math.floor((h.bottom + 0.7) / H), rim = 0.9 * R, id = new Int32Array(n * n * nz), empty = new Uint8Array(n * n * nz), i, j, k, p, stack = [];
    for (k = 0; k < nz; k++) for (j = 0; j < n; j++) for (i = 0; i < n; i++) { var x = (i - m) * H, y = (j - m) * H; if (x * x + y * y <= rim * rim && f.sample(c[0] + x, c[1] + y, 0.05 + k * H) < 1) empty[i + n * (j + n * k)] = 1; }
    var parts = 0;
    for (p = 0; p < empty.length; p++) {
      if (!empty[p] || id[p]) continue;
      parts++; id[p] = parts; stack.push(p);
      while (stack.length) {
        var q = stack.pop(); i = q % n; j = ((q / n) | 0) % n; k = (q / (n * n)) | 0;
        [i > 0 ? q - 1 : -1, i < n - 1 ? q + 1 : -1, j > 0 ? q - n : -1, j < n - 1 ? q + n : -1, k > 0 ? q - n * n : -1, k < nz - 1 ? q + n * n : -1].forEach(function (r) { if (r >= 0 && empty[r] && !id[r]) { id[r] = parts; stack.push(r); } });
      }
    }
    // the openings: where the empty space reaches the rim, halfway up the room, in angles
    var N = 360, kz = Math.max(0, Math.round((h.bottom / 2 - 0.05) / H)), around = [];
    for (i = 0; i < N; i++) {
      var w = i * 2 * Math.PI / N, a = Math.round((rim - 0.12) * Math.cos(w) / H) + m, b = Math.round((rim - 0.12) * Math.sin(w) / H) + m, free = true;
      for (var r = 0.8 * R; r <= R + 0.15 && free; r += 0.05) if (f.sample(c[0] + r * Math.cos(w), c[1] + r * Math.sin(w), 0.05 + kz * H) >= 1) free = false;
      around.push(free ? id[a + n * (b + n * kz)] : 0);
    }
    var st = around.indexOf(0);
    if (st >= 0) for (var run = 0, first = 0, u = 1; u <= N; u++) {
      var v = around[(st + u) % N];
      if (v) { if (!run) first = st + u; run++; } else if (run) { out.openings.push({ angle: (first + (run - 1) / 2) % N, wide: run * Math.PI / 180 * rim, part: around[(first + (run >> 1)) % N] }); run = 0; }
    }
    out.openings = out.openings.filter(function (o) { return o.wide > 0.25; });
    list.forEach(function (ch) {
      var a = Math.round((ch.x - c[0]) / H) + m, b = Math.round((ch.y - c[1]) / H) + m, part = id[a + n * (b + n * (nz - 1))];
      out.openings.forEach(function (o, i) { if (part && o.part === part) ch.from.push(i); });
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

  /* ---- a power series: the blocks of a job in the order of writing, the powers of each, and the label that belongs to it */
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
      b.stays = n > 0 && kept / n > 0.9;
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
    note: "Selective infiltration: only chosen channels are filled. In the laboratory a printed base under the block does the sorting (A. Bayazeed, bachelor thesis, TU Kaiserslautern, 2020, p. 31 to 40). The needle does not reach single channels. It is far too big, and it only brings a drop to the base. The base leads each liquid to its own channels. Closing an end by its number, as in this lesson, is another way. The next track builds the base.",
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
    next: "Set the number back to 0: now all channels are open, and the mark still says which is which. This block is ready for a base that sorts two liquids. You build it in the track “Build the infiltration base”. Before you print it for real: power, speed, line distances and washing out all have to be tested on your machine.",
  });

  /* ---------------------------------------------------------------- the lessons of the base --- */

  var THESIS = "A. Bayazeed, bachelor thesis, TU Kaiserslautern, 2020";
  function baseLesson(l) { lesson(l); l.track = "base"; }
  var FILL = ["var $slice = 0.3       % distance between two layers", "var $hatch = 0.2       % distance between two lines", "var $x = 0", "var $y = 0", "var $z = 0"];

  // 1 ---------------------------------------------------------------------------------------
  baseLesson({
    id: "wg-stoptip", title: "The stop tip", needs: need("loop", "wg-line"),
    goal: "This bar ends in an upright wall. Turn that end into a stop tip: a ramp that falls evenly from the full height of 2 µm down to the glass over about 4 µm. The rest of the bar keeps its height, and the bar stays 2 µm wide up to the tip.",
    physics: "A liquid creeps along the foot of a wall, because it likes to wet the solid. That is how a bar leads the resist to the block. But at the end of the bar the liquid must stop, or it runs round to the other side. A ramp does this. The bar gets lower and lower, so there is less and less solid to wet. To go on, the liquid would have to make its own free surface larger, and that costs work (thesis, p. 18 and 33).\n\nYou print a ramp as you print everything: in layers. Every layer is a little shorter than the one below.\n\nWith tunnels and stop tips together the liquid went only where it should in 80 % of the cases (p. 34). The thesis does not say how many samples that were. The lab shows the shape, not the liquid.",
    view: { z: 1, axis: "y", at: 0 }, look: { azimuth: 24, elevation: -20 }, module: M("20-infiltration", "Infiltration"),
    sizes: [["Width of the bar", 20, 2, "figure", 34], ["Height of the bar", 20, 2, "figure", 34], ["Length of the ramp", 40, 4, "figure", 34]],
    starter: job("Base 1: a bar with an upright end", [
      "var $w = 2             % width of the bar, micrometres",
      "var $h = 2             % its height",
      "var $full = 1          % the top is flat up to here",
      "var $end = 0           % where the layer ends"].concat(FILL, [
      "",
      "for $z = 0.1 to $h step $slice",
      "  set $end = $full     % every layer is as long as the first",
      "  for $y = 0.1 - $w / 2 to $w / 2 step $hatch",
      "    -5 $y $z",
      "    $end $y $z",
      "    Write",
      "  end",
      "end"])),
    solution: job("Base 1: a bar with a stop tip", [
      "var $w = 2             % width of the bar, micrometres",
      "var $h = 2             % its height",
      "var $full = 1          % the top is flat up to here",
      "var $ramp = 4          % the end falls to the glass over this length",
      "var $end = 0           % where the layer ends"].concat(FILL, [
      "",
      "for $z = 0.1 to $h step $slice",
      "  set $end = $full + $ramp * (1 - $z / $h)     % long at the glass, short at the top",
      "  for $y = 0.1 - $w / 2 to $w / 2 step $hatch",
      "    -5 $y $z",
      "    $end $y $z",
      "    Write",
      "  end",
      "end"])),
    hints: [
      "Look at the upright cut under the print: the right end is a wall. Only one line of the script says where a layer ends:  set $end = $full .",
      "$z / $h grows from 0 at the glass to 1 at the top. So  1 - $z / $h  is 1 at the glass and 0 at the top. That is how much of the ramp a layer still needs.",
      "Declare the length of the ramp at the top:  var $ramp = 4 .",
      "Then put into the loop over the layers:  set $end = $full + $ramp * (1 - $z / $h) .",
    ],
    check: function (s) {
      var q = stopTip(s), t = q && q.tip, bar = !!q && q.full >= 1.8 && q.full <= 2.6 && q.wide.within(1.7, 2.4) && q.long >= 2;
      return [
        { ok: bar, text: "A bar about 2 µm wide and 2 µm high, with full height over at least 2 µm" + (q ? " (now " + q.wide.text(1) + " µm wide, " + fmt(q.full, 1) + " µm high" + (q.long < 2 ? ", with full height over only " + fmt(q.long, 1) + " µm" : "") + ")" : "") },
        { ok: !!q && !t.hangs && t.ramp >= RAMP[0] && t.ramp <= RAMP[1], text: "One end is a ramp about 4 µm long" + (!q ? "" : t.hangs || t.ramp < 0.5 ? " (now " + rampFault(t) + ")" : " (now " + fmt(t.ramp, 1) + " µm)") },
        { ok: !!q && isRamp(t), text: "It falls evenly, down to the glass" + (!q || isRamp(t) || t.ramp < 0.5 || t.hangs ? "" : " (now " + rampFault(t) + ")") },
        { ok: !!q && !q.fault, text: "The bar is solid" + (q && q.fault ? " (now " + q.fault + ")" : "") },
        stands(s, "The bar"),
      ];
    },
    next: "Give the other end a ramp too: the lines then begin at  -$end  instead of -5, because the ramps are alike. A steeper ramp is shorter: try $ramp = 1. It still ends on the glass, but the bar gets low at once, and the check says so.",
  });

  // 2 ---------------------------------------------------------------------------------------
  baseLesson({
    id: "wg-joint", title: "The slanted joint", needs: need("wg-stoptip"),
    goal: "Two parts of the base are written one after the other. Their upright ends leave a gap, and liquid would leak out there. Close it with a slanted joint. The part written first ends in a ramp that looks up. The second part lies on that ramp and reaches 0.1 to 1 µm into it at every height. Both slant by about 1.5 µm sideways per µm of height.",
    physics: "Why not simply move two upright ends together? Because of the shadow. The light comes from above in a wide cone, and it must meet in the focus. Beside a finished upright wall, up to half of the cone has to cross that wall. The hard polymer bends light differently from the liquid resist, so the focus next to it gets weak.\n\nIn the thesis there was a hole between the parts after development (p. 36). The cure was to write the parts on top of each other instead of side by side (p. 37). On a ramp the cone stays almost free. The angle is not given in the text. Read from Fig. 19 it is about 34 degrees to the glass, and the parts reach 13 to 19 µm into each other.\n\nThe simulator does not compute the shadow: here an upright joint without a gap would look as good as a slanted one. So this lesson checks the slope itself.",
    view: { z: 1, axis: "y", at: 0 }, look: { azimuth: 24, elevation: -20 }, module: M("15-stitching", "Stitching"),
    sizes: [["Width of the bar", 20, 2, "figure", 36], ["Height of the bar", 20, 2, "figure", 36], ["Slope, sideways per height", 1.5, 1.5, "figure", 36, ""], ["Reach into the other part", 13, 0.3, "figure", 36]],
    starter: job("Base 2: two parts with upright ends", [
      "var $h = 2             % height of both parts, micrometres",
      "var $end = 0           % where a layer of part 1 ends",
      "var $begin = 0         % where a layer of part 2 begins"].concat(FILL, [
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
      "% ---- part 2, written when part 1 is finished",
      "for $z = 0.1 to $h step $slice",
      "  set $begin = 0.5",
      "  for $y = -0.9 to 0.9 step $hatch",
      "    $begin $y $z",
      "    5 $y $z",
      "    Write",
      "  end",
      "end"])),
    solution: job("Base 2: two parts with a slanted joint", [
      "var $h = 2             % height of both parts, micrometres",
      "var $foot = 1.5        % here the ramp of part 1 meets the glass",
      "var $slope = 1.5       % sideways per height: about 34 degrees to the glass",
      "var $over = 0.3        % part 2 reaches this far into part 1",
      "var $end = 0           % where a layer of part 1 ends",
      "var $begin = 0         % where a layer of part 2 begins"].concat(FILL, [
      "",
      "% ---- part 1, written first: its end looks up",
      "for $z = 0.1 to $h step $slice",
      "  set $end = $foot - $slope * $z",
      "  for $y = -0.9 to 0.9 step $hatch",
      "    -5 $y $z",
      "    $end $y $z",
      "    Write",
      "  end",
      "end",
      "",
      "% ---- part 2, written when part 1 is finished: it lies on the ramp",
      "for $z = 0.1 to $h step $slice",
      "  set $begin = $foot - $slope * $z - $over",
      "  for $y = -0.9 to 0.9 step $hatch",
      "    $begin $y $z",
      "    5 $y $z",
      "    Write",
      "  end",
      "end"])),
    hints: [
      "Part 1 needs a ramp like the stop tip: long at the glass, short at the top. For every µm of height its end goes back by 1.5 µm.",
      "In part 1:  set $end = 1.5 - 1.5 * $z . It meets the glass at x = 1.5.",
      "Part 2 begins where part 1 ends, in every layer. So it uses the same formula, and its beginning hangs over the ramp.",
      "Lines that only touch leave a weak place. Let part 2 begin a little earlier:  set $begin = 1.5 - 1.5 * $z - 0.3 .",
    ],
    check: function (s) {
      var q = joint(s), two = !!q && q.two, size = !!q && q.length >= 8 && q.wide >= 1.7 && q.wide <= 2.4 && q.high >= 1.8 && q.high <= 2.6;
      var side = function (v) { return Math.abs(v) < 0.2 ? "now it is upright" : v < 0 ? "now it hangs over, so the second part has to be written in its shadow" : "now " + fmt(v, 1) + " µm sideways per µm of height"; };
      var good = function (v) { return v >= 1.2 && v <= 2; };
      return [
        { ok: two && size, text: "Two parts, the second written when the first is finished, together a bar at least 8 µm long and about 2 × 2 µm thick" + (!q ? "" : !two ? " (now the lines of both parts take turns, or it is one part)" : size ? "" : " (now " + fmt(q.length, 1) + " × " + fmt(q.wide, 1) + " × " + fmt(q.high, 1) + " µm)") },
        { ok: two && good(q.first), text: "The end of the first part is a ramp that looks up: 1.2 to 2 µm sideways per µm of height" + (two && !good(q.first) ? " (" + side(q.first) + ")" : "") },
        { ok: two && q.over.lo >= 0.1 - 1e-6 && q.over.hi <= 1 + 1e-6, text: "The second part lies on it and reaches 0.1 to 1 µm into it at every height" + (!two ? "" : q.over.lo < 0.1 - 1e-6 && q.over.lo > -0.005 ? " (now the lines only touch at some height)" : q.over.lo < 0 ? " (now the lines end up to " + fmt(-q.over.lo, 1) + " µm before the first part)" : q.over.hi > 1 ? " (now up to " + fmt(q.over.hi, 1) + " µm: that much is exposed twice)" : "") },
        { ok: two && q.gap < 0.06, text: "The print has no gap at the joint, at any height" + (two && q.gap >= 0.06 ? " (now a gap of " + fmt(q.gap, 1) + " µm)" : "") },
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
    view: { z: 0.4, axis: "x", at: 0 }, look: { azimuth: 30, elevation: -34 }, module: M("20-infiltration", "Infiltration"),
    sizes: [["Cross bar, tip to tip", 100, 10, "figure", 36], ["Width of the arms", 20, 2, "figure", 36], ["Height of the cross", 20, 2, "figure", 36], ["Length of a ramp", 40, 4, "figure", 36]],
    starter: job("Base 3: a bar with a stop tip", [
      "var $h = 2             % height, micrometres",
      "var $flat = 1          % full height up to here, from the middle at (0, 0)",
      "var $ramp = 4          % length of a ramp",
      "var $tip = 0           % where the ramp ends in this layer"].concat(FILL, [
      "",
      "for $z = 0.1 to $h step $slice",
      "  set $tip = $flat + $ramp * (1 - $z / $h)",
      "",
      "  % the bar comes from the left and ends in the outer ramp",
      "  for $y = -0.9 to 0.9 step $hatch",
      "    -6 $y $z",
      "    $tip $y $z",
      "    Write",
      "  end",
      "",
      "  % here the two side arms are missing",
      "end"])),
    solution: job("Base 3: a stop cross", [
      "var $h = 2             % height, micrometres",
      "var $flat = 1          % full height up to here, from the middle at (0, 0)",
      "var $ramp = 4          % length of a ramp",
      "var $tip = 0           % where the ramp ends in this layer",
      "var $low = 0           % the same place on the other side"].concat(FILL, [
      "",
      "for $z = 0.1 to $h step $slice",
      "  set $tip = $flat + $ramp * (1 - $z / $h)",
      "  set $low = -$tip",
      "",
      "  % the bar comes from the left and ends in the outer ramp",
      "  for $y = -0.9 to 0.9 step $hatch",
      "    -6 $y $z",
      "    $tip $y $z",
      "    Write",
      "  end",
      "",
      "  % the two side arms: they begin beside the bar, so the middle is written only once",
      "  for $x = -0.9 to 0.9 step $hatch",
      "    $x $low $z",
      "    $x -1.1 $z",
      "    Write",
      "    $x 1.1 $z",
      "    $x $tip $z",
      "    Write",
      "  end",
      "end"])),
    hints: [
      "The side arms belong into the same loop over the layers, before its last  end . So bar and arms grow together.",
      "An arm is made of lines along y, side by side in x:  for $x = -0.9 to 0.9 step $hatch .",
      "The upper arm runs from y = 1.1, just beside the last line of the bar, to $tip. That gives it the same ramp:  $x 1.1 $z , then  $x $tip $z , then Write.",
      "The lower arm runs from -$tip to -1.1. A point line takes no minus sign before a variable, so work it out first:  set $low = -$tip . Declare $low at the top.",
    ],
    check: function (s) {
      var q = crossing(s), at = q && q.at, bad = at ? q.arms.filter(function (r) { return r.kind === "bad"; })[0] : null, none = at ? q.arms.filter(function (r) { return r.kind === "none"; }).length : 0;
      return [
        { ok: !!at && q.ramps === 3, text: "Three ramps leave the middle, each about 4 µm long and even" + (!q ? "" : !at ? " (now nothing crosses the bar)" : q.ramps === 3 ? "" : " (now " + (q.ramps || "none") + (bad ? "; at one arm: " + rampFault(bad) : q.bars > 1 ? "; " + (q.bars - 1) + (q.bars > 2 ? " arms end" : " arm ends") + " upright" : none ? "; " + (none > 1 ? none + " arms are" : "one arm is") + " missing or too thin" : "") + ")") },
        { ok: !!at && q.bars === 1, text: "On the fourth side the bar comes in with full height" + (at && !q.bars ? q.ramps === 4 ? " (now there is a ramp on this side too)" : " (now none comes in: do the arms stand at the wrong end?)" : "") },
        { ok: !!at && q.middle > 0.8 && q.middle <= 1.3, text: "The middle is written once, not twice" + (at && q.middle > 1.3 ? " (now " + fmt(q.middle, 1) + " times as much path lies there as in the bar: let the lines of the arms stop beside the bar)" : at && q.middle <= 0.8 ? " (now lines are missing there)" : "") },
        { ok: !!at && q.up && q.solid, text: "It is one solid part that grows layer by layer" + (!at ? "" : !q.solid ? " (now there is a gap or a hole)" : !q.up ? " (now the writing goes back down to the glass: one arm stands there already when the next one begins)" : "") },
        stands(s, "The cross"),
      ];
    },
    next: "Very large drops still ran over the crosses. So the thesis made them higher and wider: 30 µm each (p. 37). Try it here: set $h to 3 and make the arms 3 µm wide. In the real base the bar is a part of its own, written last. It lies with a slanted joint on a fourth ramp of the cross.",
  });

  // 4 ---------------------------------------------------------------------------------------
  function ring(o) {
    return job(o.title, [
      "var $r1 = 3            % the ring reaches from this radius, micrometres",
      "var $r2 = 4            % to this one",
      "var $room = 1          % height of the ring: the room under the block",
      "var $block = 2         % height of the block",
      "var $pi = 3.14159265"].concat(o.vars || [], [
      "var $a = 0             % angle",
      "var $r = 0",
      "var $i = 0"], FILL, ["", ], o.ring, [
      "",
      "% ---- the block: a round plate on top",
      "for $z = $room + 0.3 to $room + $block step $slice",
      "  for $y = 0.2 - $r2 to $r2 - 0.1 step $hatch",
      "    set $r = sqrt(($r2 - 0.1) * ($r2 - 0.1) - $y * $y)",
      "    set $x = -$r",
      "    $x $y $z",
      "    $r $y $z",
      "    Write",
      "  end",
      "end"]));
  }
  baseLesson({
    id: "feet", title: "Ways out for the liquid", needs: need("wg-block"),
    goal: "This round block stands on a closed ring. The room under it is full of liquid resist, and nothing can leave: the developer does not get in. Cut the ring into at least six feet with gaps between them. Each gap must lead from the inside to the outside and be 0.3 to 1 µm wide.",
    physics: "Development only works where the developer can go. Resist that is shut in stays liquid and stays inside. The same ways are needed again later: the liquid for the channels has to come in under the block. So every base starts with the question: where does the liquid go in, and where does it come out?\n\nA gap in the print is narrower than the gap between the paths, because a line has a width of its own (here about 0.2 µm).\n\nAll sizes of this lesson are chosen by us for the simulator. In the base of the thesis the ring has only two large openings, about 25 µm wide, one for each liquid (read from Fig. 18, p. 35). You build that in the next lesson.",
    view: { z: 0.5, axis: "y", at: 0 }, look: { azimuth: 24, elevation: -30 }, module: M("20-infiltration", "Infiltration"),
    starter: ring({ title: "Base 4: a block on a closed ring", ring: [
      "% ---- the ring: full circles, no way out",
      "for $z = 0.1 to $room step $slice",
      "  for $r = $r1 + 0.1 to $r2 step $hatch",
      "    for $i = 0 to 72",
      "      set $a = 2 * $pi * $i / 72",
      "      set $x = $r * cos($a)",
      "      set $y = $r * sin($a)",
      "      $x $y $z",
      "    end",
      "    Write",
      "  end",
      "end"] }),
    solution: ring({ title: "Base 4: a block on six feet", vars: [
      "var $feet = 6          % number of feet",
      "var $gap = 0.7         % between the paths of two feet; the lines make it narrower",
      "var $from = 0          % the angles where a foot begins and ends",
      "var $to = 0",
      "var $k = 0"], ring: [
      "% ---- the feet: pieces of the ring",
      "for $z = 0.1 to $room step $slice",
      "  for $k = 0 to $feet - 1",
      "    for $r = $r1 + 0.1 to $r2 step $hatch",
      "      set $from = 2 * $pi * $k / $feet + $gap / 2 / $r",
      "      set $to = 2 * $pi * ($k + 1) / $feet - $gap / 2 / $r",
      "      for $i = 0 to 12",
      "        set $a = $from + ($to - $from) * $i / 12",
      "        set $x = $r * cos($a)",
      "        set $y = $r * sin($a)",
      "        $x $y $z",
      "      end",
      "      Write",
      "    end",
      "  end",
      "end"] }),
    hints: [
      "A foot is a piece of the circle: the angle does not run from 0 to 2 pi, but only over a sixth of it. Then comes a Write, and the next foot begins.",
      "Put a loop over the feet inside the loop over the layers:  for $k = 0 to 5 . Foot $k begins at the angle  2 * $pi * $k / 6  and ends at  2 * $pi * ($k + 1) / 6 .",
      "To leave a gap, begin a little later and end a little earlier. A distance d on a circle of radius r is the angle d / r. For a gap of 0.7 µm:  0.35 / $r  at each side.",
      "So  set $from = 2 * $pi * $k / 6 + 0.35 / $r  and  set $to = 2 * $pi * ($k + 1) / 6 - 0.35 / $r . The points of the foot are at  $a = $from + ($to - $from) * $i / 12 , with $i from 0 to 12. Declare $from, $to and $k.",
    ],
    check: function (s) {
      var q = feet(s), room = !!q && q.room >= 0.7 && q.room <= 1.5;
      return [
        { ok: room && q.thick >= 1.5 && q.radius >= 3.4, text: "A block at least 1.5 µm thick and 7 µm wide, 0.7 to 1.5 µm above the glass" + (!q ? "" : room && q.thick >= 1.5 && q.radius >= 3.4 ? "" : " (now " + fmt(q.thick, 1) + " µm thick and " + fmt(2 * q.radius, 1) + " µm wide, " + fmt(q.room, 1) + " µm above the glass)") },
        { ok: room && q.ways >= 6, text: "At least six gaps lead from the inside to the outside" + (!q || !room ? "" : q.ways >= 6 ? " (now " + q.ways + ")" : q.ways ? " (now " + q.ways + ")" : q.carry > 0 ? " (now none: the room is shut)" : " (now there are no feet)") },
        { ok: room && q.ways > 0 && q.gap.lo >= 0.27 && q.gap.hi <= 1.05, text: "Each gap is 0.3 to 1 µm wide" + (room && q.ways ? " (now " + q.gap.text(1) + " µm" + (q.gap.lo < 0.27 ? ": the lines are wider than their paths, so leave more room" : "") + ")" : "") },
        { ok: !!q && !(q.bubbles > 0.004), text: "No liquid is shut in" + (q && q.bubbles > 0.004 ? " (now " + (q.bubbles >= 1 ? fmt(q.bubbles, 0) : "a little") + (q.bubbles >= 1 ? " µm³" : "") + ")" : "") },
        stands(s, "The block"),
      ];
    },
    next: "Set $gap to 0.3 and look at the level cut: the paths leave room, but the lines grow together. What the simulator does not know: the block spans the room without support, and on the real machine a wide ceiling can sag. Test it, or put a foot in the middle.",
  });

  // 5 ---------------------------------------------------------------------------------------
  function base(o) {
    return job(o.title, [
      "var $ro = 5            % outer radius of ring and block, micrometres",
      "var $ri = 4            % inner radius of the ring",
      "var $room = 2          % height of the ring: the room for the liquid",
      "var $top = 4           % top of the block",
      "var $open = 1.3        % half the width of an opening"].concat(o.wall ? ["var $wall = 0.6         % half the thickness of the wall"] : [], [
      "var $px = 1.6          % the four channels stand at (+-$px, +-$py)",
      "var $py = 2",
      "var $rc = 0.55         % radius of a channel, along the paths",
      "var $xo = 0            % where the ring ends in this line: outside",
      "var $xi = 0            % and inside",
      "var $a = 0",
      "var $b = 0",
      "var $d = 0"], FILL, [
      "",
      "% ---- the ring, with one opening at +y and one at -y",
      "for $z = 0.1 to $room step $slice",
      "  for $y = 0.1 - $ro to $ro step $hatch",
      "    set $xo = sqrt($ro * $ro - $y * $y)",
      "    set $xi = 0",
      "    if abs($y) < $ri",
      "      set $xi = sqrt($ri * $ri - $y * $y)",
      "    end",
      "    if $xi < $open                       % near the openings the lines stop earlier",
      "      set $xi = $open",
      "    end"], o.wall ? [
      "    if abs($y) < $wall                   % the wall: from side to side",
      "      set $a = -$xo",
      "      $a $y $z",
      "      $xo $y $z",
      "      Write",
      "    elif $xi < $xo"] : [
      "    if $xi < $xo"], [
      "      set $a = -$xo                      % the ring on the left",
      "      set $b = -$xi",
      "      $a $y $z",
      "      $b $y $z",
      "      Write",
      "      $xi $y $z                          % and on the right",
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
      "    set $a = -$xo                        % here the next piece of the line begins",
      "    set $d = abs($y) - $py               % distance to the row of channels",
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
  var SIDE = function (a) { var k = Math.round(a / 90) % 4; return ["+x", "+y", "-x", "-y"][k]; };
  baseLesson({
    id: "wg-twobase", title: "One base, two liquids", needs: need("wg-block", "feet"),
    goal: "A small base: a ring with two openings, and a block with four channels on it. A drop of liquid A will wait at one opening, a drop of liquid B at the other. Now both would meet under the block and mix. Add a wall that divides the room, so that each opening leads to two channels of its own. The wall must reach the ring on both sides and the block above.",
    physics: "This is the heart of the base in the thesis: a ring 20 µm high with a wall in its middle (p. 35 and 36). The needle never touches a channel. It is far larger than a channel, and it only brings a drop to the outer end of a tunnel. The printed base sorts the liquids: each half of the ring feeds only the channels above it.\n\nWith this base 80 % of the structures were filled as planned. With higher crosses and stop tips at the tunnels it was 90 % with two liquids (p. 37; the number of samples is not given).\n\nYours is 1 : 10, and tunnels, bars and crosses are left out. The channels are not to scale: at 1 : 10 they would be too thin to print. The lab follows the empty space, not the liquid. It shows whether a way is open, not how fast a liquid flows or whether air is trapped.",
    note: "What waits outside the ring matters too. In the thesis bars and crosses keep the two drops apart, and two tunnels lead to the openings. Module 17, Infiltration, shows the whole base.",
    view: { z: 1, axis: "x", at: 1.6 }, look: { azimuth: 24, elevation: -30 }, module: M("20-infiltration", "Infiltration"),
    sizes: [["Outer radius of the ring", 50, 5, "figure", 35], ["Inner radius of the ring", 40, 4, "chosen"], ["Height of the ring", 20, 2, "text", 35], ["Width of an opening", 25, 2.4, "figure", 35], ["Thickness of the wall", 11, 1.2, "figure", 35]],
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
      var dry = ch.filter(function (c) { return !c.from.length; }), both = ch.filter(function (c) { return c.from.length > 1; });
      var A = two ? from(0) : [], B = two ? from(1) : [], sorted = two && !both.length && A.length >= 2 && B.length >= 2;
      var why = !two ? "" : both.length ? (q.middle < 0.25 ? "now nothing divides the room: both liquids reach " + (both.length === n ? "every channel" : names(both)) :
        q.middle > 0.6 && q.hole ? "now both liquids reach " + (both.length === n ? "every channel" : names(both)) + ": there is still a way through, at x = " + fmt(q.hole.x, 1) + ", y = " + fmt(q.hole.y, 1) + ", z = " + fmt(q.hole.z, 1) :
          "now both liquids reach " + (both.length === n ? "every channel" : names(both)) + ": the wall does not lie between the openings") : A.length < 2 || B.length < 2 ? "now " + A.length + " and " + B.length : "";
      return [
        { ok: n >= 4 && !high, text: "A block with at least four channels, open at the top" + (!q ? "" : n < 4 ? " (now " + n + ")" : high ? " (now " + high + ")" : "") },
        { ok: two && q.apart > 140 && q.openings.every(function (o) { return o.wide >= 1.2; }), text: "The ring is tight, but for two openings opposite each other, at least 1.2 µm wide" + (!q || two && q.apart > 140 && q.openings.every(function (o) { return o.wide >= 1.2; }) ? "" : " (now " + q.openings.length + (q.openings.length === 1 ? " opening" : " openings") + (two ? ": " + q.openings.map(function (o) { return fmt(o.wide, 1); }).join(" and ") + " µm wide" : q.openings.length > 2 ? ": does a wall divide an opening?" : "") + ")") },
        { ok: two && !dry.length, text: "Every channel is reached by a liquid" + (two && dry.length ? " (now not " + names(dry) + ": polymer closes the lower end)" : "") },
        { ok: sorted, text: sorted ? "Two liquids, two rooms: from " + SIDE(q.openings[0].angle) + " to " + names(A) + ", from " + SIDE(q.openings[1].angle) + " to " + names(B) : "Each opening leads to at least two channels, and no channel is reached by both liquids" + (why ? " (" + why + ")" : "") },
        { ok: !!q && q.pieces === 1 && !(q.bubbles > 0.004), text: "It is one solid piece" + (q && q.bubbles > 0.004 ? " (now liquid is shut in)" : "") },
        stands(s, "Everything"),
      ];
    },
    next: "In the base of the thesis one row of channels stands on the wall. Those channels stay empty. Try it: move all channels up by 2 µm. For this, write  abs($y - 1) - 1  where the block has  abs($y) - $py  now. Then one row is at y = 0, on the wall, and the check names the channels that no liquid reaches.",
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
      body.push(line([[X(v), Y(1.1)], [X(v), Y(4.8)]], pen("#8fd3c4", 1.6)), line([[X(v), Y(-1.1)], [X(v), Y(-4.8)]], pen("#8fd3c4", 1.6)));
    }
    body.push(word(X(1.4), Y(3.6), "side arm: its lines begin", { a: "start", s: 14, c: "#a9e2d5" }), word(X(1.4), Y(3.6) + 18, "beside the bar", { a: "start", s: 14, c: "#a9e2d5" }));
    body.push(word(X(1.4), Y(-2.6), "bar: its lines run", { a: "start", s: 14 }), word(X(1.4), Y(-2.6) + 18, "through the middle", { a: "start", s: 14 }));
    return { title: "One layer of the lesson, from above", svg: svg(420, 300, "The paths of one layer of the cross. The lines of the bar run through the middle, those of the side arms stop beside it.", body) };
  }

  // the feet, from above
  function feetPanel() {
    var k = 26, c = [150, 142], body = [], i, j, n = 6, gap = 0.7, at = function (r, a) { return [c[0] + k * r * Math.cos(a), c[1] - k * r * Math.sin(a)]; };
    body.push("<circle cx=\"" + c[0] + "\" cy=\"" + c[1] + "\" r=\"" + k * 4 + "\" " + fill(INK.a, 0.22) + "/>");
    for (i = 0; i < n; i++) {
      var pts = [], a0 = i * Math.PI / 3, a1 = a0 + Math.PI / 3;
      for (j = 0; j <= 14; j++) pts.push(at(4, a0 + gap / 8 + (a1 - a0 - gap / 4) * j / 14));
      for (j = 14; j >= 0; j--) pts.push(at(3, a0 + gap / 6 + (a1 - a0 - gap / 3) * j / 14));
      body.push(poly(pts, fill(INK.on)), arrow(at(2.2, a0)[0], at(2.2, a0)[1], at(4.9, a0)[0], at(4.9, a0)[1], INK.a, 2.5));
    }
    body.push(word(300, 60, "foot", { a: "start", b: 1 }), line([[296, 58], [238, 86]], pen(INK.text)), word(300, 128, "gap: the way out", { a: "start" }), word(300, 146, "for the resist,", { a: "start" }), word(300, 164, "the way in for", { a: "start" }), word(300, 182, "the developer", { a: "start" }));
    return { title: "The feet from above, one layer", svg: svg(420, 284, "Six pieces of a ring from above, with gaps between them. Liquid leaves through the gaps.", body) };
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
  figure("feet", [feetPanel()], "Drawn by us. All sizes of this lesson are chosen.");
  figure("wg-twobase", [roomsPanel(), planPanel("ring")], AFTER + "Channels and tunnels are not to scale on the left, and the liquids are drawn, not computed.");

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

  return { lessons: lessons, examples: examples, plan: PLAN,
    tools: { section: section, straightCore: straightCore, bend: bend, cores: cores, helix: helix, hollow: hollow, numbered: numbered, markOf: markOf,
      stopTip: stopTip, joint: joint, crossing: crossing, feet: feet, rooms: rooms, series: series, drive: drive } };
  };
});
