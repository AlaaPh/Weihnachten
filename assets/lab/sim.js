/* PrintSim: the physics of a simulated print.
 *
 * From a list of exposures (the events of the GWL interpreter, assets/lab/gwl.js) to the
 * net two-photon dose in space (the light, less what the resist forgets), to what hardens, to what
 * survives development.
 * Pure logic: no DOM, typed arrays, the same file runs in a page (window.PrintSim) and in node.
 *
 * This is a TEACHING simulation with a threshold model. It is not Nanoscribe's software and it
 * does not predict a real print. Every equation, constant and simplification: assets/lab/MODEL.md.
 *
 * Units everywhere: micrometres, seconds, milliwatts, percent of the reference power, degrees.
 */
(function () {
  "use strict";

  var SQRT_PI = Math.sqrt(Math.PI);

  /* ------------------------------------------------------------------ the reference focus --- */

  // Module 3 of the course: a focus of 780 nm light at NA 1.4 in a medium of index 1.52, described
  // as a Gaussian beam with 1/e^2 radius w0 = 238 nm and Rayleigh length zR = 416 nm. Since version
  // 1.2 the simulator computes the focus by diffraction (below); this Gaussian beam is kept as
  // optics().gauss, the near-focus approximation module 3 teaches.
  var REF = Object.freeze({ na: 1.4, n: 1.52, wavelength: 0.78, w0: 0.238, zR: 0.416 });

  // The percent values of the resist table refer to this power at 100 % (Photonic Professional GT).
  var CALIBRATION_MW = 50;

  function axialTerm(na, n) { return n - Math.sqrt(n * n - na * na); }

  // The far field of the Gaussian approximation (MODEL.md, section 2.3). Within FAR_START Rayleigh
  // lengths of the focal plane the beam is the Gaussian beam of module 3, exactly. Beyond, its width
  // goes over to the geometric cone of the objective: w(z)^2 = w0^2 (1 + u^2 h(u)), u = z / zR,
  //   h = 1 + (K^2 - 1) t^2 / (1 + t^2),  t = (|u| - FAR_START) / FAR_WIDTH,
  // K = tan(half angle) zR / w0. Both numbers are teaching values: an interpolation.
  var FAR_START = 2, FAR_WIDTH = 2;

  /**
   * THE NEAR-FOCUS APPROXIMATION (version 1.1's focus, unchanged): a Gaussian beam with the w0 and
   * zR of module 3, scaled to other objectives by a rule, widened far from the focal plane.
   * optics().gauss holds it; module 3 and the teaching formulas of the dashboard use it. The
   * simulator itself (plan, field, the dose functions of optics()) uses the diffraction focus.
   */
  function gaussOptics(o) {
    o = o || {};
    var na = pos(o.na, REF.na), n = pos(o.n, REF.n), wl = pos(o.wavelength, REF.wavelength);
    if (wl > 10) wl /= 1000;
    // NA = n sin(half angle): the NA can never reach the index of the medium the focus is in
    var clamped = na > 0.98 * n, naEff = clamped ? 0.98 * n : na;
    // a scaling rule, normalised to the reference: sideways with wavelength / NA, along the axis
    // with wavelength / (n - sqrt(n^2 - NA^2))
    var w0 = REF.w0 * (wl / REF.wavelength) * (REF.na / naEff);
    var zR = REF.zR * (wl / REF.wavelength) * (axialTerm(REF.na, REF.n) / axialTerm(naEff, n));
    // far from the focus the beam fills the cone of the objective: K = tan(half angle) zR / w0
    var K = naEff / Math.sqrt(n * n - naEff * naEff) * zR / w0, K2 = K > 1 ? K * K : 1;
    var sEdge = 1 + FAR_START * FAR_START;
    // s(z) = w(z)^2 / w0^2: how much wider (in area) the beam is at the distance z from the focal plane
    function spread(z) {
      var u = (z < 0 ? -z : z) / zR;
      if (u <= FAR_START) return 1 + u * u;
      var t = (u - FAR_START) / FAR_WIDTH, tt = t * t;
      return 1 + u * u * (1 + (K2 - 1) * tt / (1 + tt));
    }
    // the distance from the focal plane at which the beam has spread by s (the inverse of spread)
    function reach(s) {
      if (!(s > 1)) return 0;
      if (s <= sEdge) return zR * Math.sqrt(s - 1);            // the Gaussian beam of module 3
      var lo = FAR_START * zR, hi = zR * Math.sqrt(s - 1);     // the wider beam reaches s earlier
      for (var i = 0; i < 48; i++) { var mid = (lo + hi) / 2; if (spread(mid) < s) lo = mid; else hi = mid; }
      return (lo + hi) / 2;
    }
    // the integrals of 1 / s and of 1 / s^2 along the axis, in units of zR (pi and pi / 2 for a
    // Gaussian beam). Inside FAR_START they are known; outside, Simpson's rule in v = 1 / (1 + t).
    var a1 = Math.atan(FAR_START), a2 = (FAR_START / sEdge + Math.atan(FAR_START)) / 2;
    (function () {
      var N = 2000, h = 1 / N, s1 = 0, s2 = 0;
      for (var i = 1; i <= N; i++) {
        var v = i * h, u = FAR_START + FAR_WIDTH * (1 / v - 1), t = (u - FAR_START) / FAR_WIDTH, tt = t * t;
        var s = 1 + u * u * (1 + (K2 - 1) * tt / (1 + tt)), jac = FAR_WIDTH / (v * v), c = i === N ? 1 : i % 2 ? 4 : 2;
        s1 += c * jac / s; s2 += c * jac / (s * s);
      }
      s1 += 1 / (K2 * FAR_WIDTH);                                // the limit of the integrand at v = 0
      a1 += s1 * h / 3; a2 += s2 * h / 3;
    })();
    return {
      focusModel: "gauss",
      na: naEff, n: n, wavelength: wl, clamped: clamped,
      w0: w0, zR: zR,
      halfAngle: Math.asin(naEff / n) * 180 / Math.PI,
      // the far field: K, where the Gaussian beam of module 3 ends (in zR), and the two axial integrals
      farFactor: Math.sqrt(K2), farStart: FAR_START, farWidth: FAR_WIDTH,
      axialLine: 2 * a1, axialPoint: 2 * a2,
      spread: spread, reach: reach,
      // one exposure at rest (a voxel): the squared intensity itself is cut at the threshold
      voxel: function (ratio) {
        if (!(ratio > 1)) return null;
        return { width: w0 * Math.sqrt(Math.log(ratio)), length: 2 * reach(Math.sqrt(ratio)) };
      },
      // a long straight line at constant height: the dose profile across the line is cut
      lineSize: function (ratio) {
        if (!(ratio > 1)) return null;
        return { width: w0 * Math.sqrt(Math.log(ratio)), height: 2 * reach(Math.cbrt(ratio * ratio)) };
      },
      // dose / threshold dose around a voxel and around a long line, for a given peak ratio
      voxelDoseAt: function (ratio, r, z) {
        var s = spread(z);
        return ratio / (s * s) * Math.exp(-4 * r * r / (w0 * w0 * s));
      },
      lineDoseAt: function (ratio, y, z) {
        var s = spread(z);
        return ratio / (s * Math.sqrt(s)) * Math.exp(-4 * y * y / (w0 * w0 * s));
      },
      // two equal parallel lines in one plane merge when their spacing is below this
      // (the dose halfway between them reaches the threshold; valid for ratio <= 2.24)
      mergeSpacing: function (ratio) {
        return 2 * ratio > 1 ? w0 * Math.sqrt(Math.log(2 * ratio)) : 0;
      }
    };
  }

  /* ------------------------------------------------------- the diffraction focus (scalar Debye) --- */

  // The focus of an aplanatic objective, scalar (MODEL.md, section 2):
  //   E(r, z) = integral from cos(a) to 1 of sqrt(t) J0(k r sqrt(1 - t^2)) exp(i k z t) dt,
  //   k = 2 pi n / lambda0, sin(a) = NA / n.
  // P(r, z) = |E|^4 / |E(0, 0)|^4 is the two-photon rate of a resting exposure (1 in its centre);
  // the line profile Lt(y, z) = (integral of P along x) / lEff is that of a long level line along x
  // (1 in its centre), with lEff = integral of P(x, 0, 0) dx. In the scaled coordinates
  // r^ = k r sin(a), z^ = k z (1 - cos(a)) both depend on the half angle a only. They are tabulated
  // once per half angle (a uniform grid of step 0.125 up to 24 in r^ and z^, 40 Gauss-Legendre
  // nodes) and read by bicubic (Catmull-Rom) interpolation. Beyond the table they are 0.
  var TAB_H = 0.125, TAB_E = 24, TAB_NODES = 40, TAB_KEEP = 16;
  var tableCache = [];                                           // the last TAB_KEEP half angles, most recent last

  function gaussLegendre(n) {                                    // nodes and weights on [-1, 1]
    var x = new Float64Array(n), w = new Float64Array(n);
    for (var i = 0; i < Math.ceil(n / 2); i++) {
      var z = Math.cos(Math.PI * (i + 0.75) / (n + 0.5)), pp = 0;
      for (var it = 0; it < 100; it++) {
        var p1 = 1, p2 = 0;
        for (var j = 1; j <= n; j++) { var p3 = p2; p2 = p1; p1 = ((2 * j - 1) * z * p2 - (j - 1) * p3) / j; }
        pp = n * (z * p1 - p2) / (z * z - 1);
        var z1 = z; z = z1 - p1 / pp;
        if (Math.abs(z - z1) < 1e-15) break;
      }
      x[i] = -z; x[n - 1 - i] = z; w[i] = w[n - 1 - i] = 2 / ((1 - z * z) * pp * pp);
    }
    return { x: x, w: w };
  }
  function besselJ0(x) {                                         // rational approximations, about 1e-8
    var ax = Math.abs(x), y, a, b;
    if (ax < 8) {
      y = x * x;
      a = 57568490574.0 + y * (-13362590354.0 + y * (651619640.7 + y * (-11214424.18 + y * (77392.33017 + y * (-184.9052456)))));
      b = 57568490411.0 + y * (1029532985.0 + y * (9494680.718 + y * (59272.64853 + y * (267.8532712 + y))));
      return a / b;
    }
    var z = 8 / ax, xx = ax - 0.785398164;
    y = z * z;
    a = 1 + y * (-0.1098628627e-2 + y * (0.2734510407e-4 + y * (-0.2073370639e-5 + y * 0.2093887211e-6)));
    b = -0.1562499995e-1 + y * (0.1430488765e-3 + y * (-0.6911147651e-5 + y * (0.7621095161e-6 - y * 0.934935152e-7)));
    return Math.sqrt(0.636619772 / ax) * (Math.cos(xx) * a - z * Math.sin(xx) * b);
  }
  function catmull(p0, p1, p2, p3, x) {
    return p1 + 0.5 * x * (p2 - p0 + x * (2 * p0 - 5 * p1 + 4 * p2 - p3 + x * (3 * (p1 - p2) + p3 - p0)));
  }

  // The tables of one half angle: P[b * N + a] and L[b * N + a] at z^ = b h, r^ = a h; Pout, Lout:
  // the outer envelope of each row (the largest value at r^ >= a h); envP, envL: the largest value
  // in all rows from b on (they bound how far from its plane a pass reaches).
  function buildTables(alpha) {
    var h = TAB_H, N = Math.round(TAB_E / h) + 1, nodes = TAB_NODES;
    var sa = Math.sin(alpha), ca = Math.cos(alpha), gl = gaussLegendre(nodes);
    var amp = new Float64Array(nodes), sr = new Float64Array(nodes), ph = new Float64Array(nodes), e00 = 0, i, a, b, j;
    for (i = 0; i < nodes; i++) {
      var t = (1 - ca) / 2 * gl.x[i] + (1 + ca) / 2;
      amp[i] = Math.sqrt(t) * gl.w[i] * (1 - ca) / 2; e00 += amp[i];
      sr[i] = Math.sqrt(1 - t * t) / sa;                         // argument of J0 per unit of r^
      ph[i] = (1 - t) / (1 - ca);                                // phase per unit of z^ (the common exp(i k z) dropped)
    }
    var J = new Float64Array(N * nodes);
    for (a = 0; a < N; a++) for (i = 0; i < nodes; i++) J[a * nodes + i] = besselJ0(a * h * sr[i]) * amp[i] / e00;
    var C = new Float64Array(nodes * N), S = new Float64Array(nodes * N);
    for (i = 0; i < nodes; i++) for (b = 0; b < N; b++) { var p = b * h * ph[i]; C[i * N + b] = Math.cos(p); S[i * N + b] = -Math.sin(p); }
    var P = new Float32Array(N * N), re = new Float64Array(N), im = new Float64Array(N);
    for (a = 0; a < N; a++) {
      re.fill(0); im.fill(0);
      for (i = 0; i < nodes; i++) { var jw = J[a * nodes + i], off = i * N; for (b = 0; b < N; b++) { re[b] += jw * C[off + b]; im[b] += jw * S[off + b]; } }
      for (b = 0; b < N; b++) { var I = re[b] * re[b] + im[b] * im[b]; P[b * N + a] = I * I; }
    }
    // the line profile: L(y^) = 2 * integral from 0 of P(sqrt(x^2 + y^2)) dx, steps of h / 2 in x,
    // Catmull-Rom in r^ (P is even in r^: the point left of r^ = 0 is P[1]); one weight matrix W for all rows
    var W = new Float64Array(N * N), dxs = h / 2;
    for (j = 0; j < N; j++) for (var m = 0; ; m++) {
      var x = m * dxs, r = Math.sqrt(x * x + (j * h) * (j * h)) / h;
      if (r >= N - 1) break;
      var i0 = Math.floor(r), f = r - i0, c = 2 * dxs * (m === 0 ? 0.5 : 1);
      if (i0 + 2 > N - 1) { W[j * N + i0] += c * (1 - f); W[j * N + i0 + 1] += c * f; continue; }
      var f2 = f * f, f3 = f2 * f;
      W[j * N + (i0 === 0 ? 1 : i0 - 1)] += c * 0.5 * (-f3 + 2 * f2 - f); W[j * N + i0] += c * 0.5 * (3 * f3 - 5 * f2 + 2);
      W[j * N + i0 + 1] += c * 0.5 * (-3 * f3 + 4 * f2 + f); W[j * N + i0 + 2] += c * 0.5 * (f3 - f2);
    }
    var L = new Float32Array(N * N);
    for (b = 0; b < N; b++) for (j = 0; j < N; j++) {
      var s = 0;
      for (i = j > 1 ? j - 1 : 0; i < N; i++) s += W[j * N + i] * P[b * N + i];
      L[b * N + j] = s;
    }
    var L00 = L[0];
    for (i = 0; i < N * N; i++) L[i] /= L00;
    // envelopes
    var Pout = new Float32Array(N * N), Lout = new Float32Array(N * N), envP = new Float64Array(N + 1), envL = new Float64Array(N + 1);
    for (b = N - 1; b >= 0; b--) {
      var mp = 0, ml = 0;
      for (a = N - 1; a >= 0; a--) {
        if (P[b * N + a] > mp) mp = P[b * N + a];
        if (L[b * N + a] > ml) ml = L[b * N + a];
        Pout[b * N + a] = mp; Lout[b * N + a] = ml;
      }
      envP[b] = Math.max(mp, envP[b + 1]); envL[b] = Math.max(ml, envL[b + 1]);
    }
    return { alpha: alpha, h: h, N: N, P: P, L: L, Pout: Pout, Lout: Lout, envP: envP, envL: envL, L00: L00 };
  }
  function focusTables(alpha) {
    var key = Math.round(alpha * 1e6), i;
    for (i = 0; i < tableCache.length; i++) if (tableCache[i].key === key) {
      var hit = tableCache.splice(i, 1)[0];
      tableCache.push(hit);
      return hit.tables;
    }
    var T = buildTables(key / 1e6);
    tableCache.push({ key: key, tables: T });
    if (tableCache.length > TAB_KEEP) tableCache.shift();
    return T;
  }

  /**
   * The focus of an objective. { na, n, wavelength } in µm (a wavelength above 10 is read as nm).
   * The scalar Debye focus of section 2 of MODEL.md; .gauss holds the Gaussian approximation of
   * module 3 (version 1.1's focus). w0, zR, spread, reach, farFactor, farStart, farWidth, axialLine
   * and axialPoint are kept at the top level only as DEPRECATED aliases of gauss.* (to be removed).
   */
  function optics(o) {
    o = o || {};
    var na = pos(o.na, REF.na), n = pos(o.n, REF.n), wl = pos(o.wavelength, REF.wavelength);
    if (wl > 10) wl /= 1000;
    var clamped = na > 0.98 * n, naEff = clamped ? 0.98 * n : na;
    var alpha = Math.asin(naEff / n), sa = Math.sin(alpha), ca = Math.cos(alpha);
    var k = 2 * Math.PI * n / wl, ks = k * sa, kz = k * (1 - ca);
    var T = focusTables(alpha), N = T.N, h = T.h, TP = T.P, TL = T.L;
    var lEff = T.L00 / ks;
    // the effective area of the intensity, integral of |E|^2 over the focal plane / |E(0, 0)|^2 (Parseval)
    var c32 = Math.pow(ca, 1.5), aEff = 9 / 4 * 2 * Math.PI * (1 - ca) / (k * k * (1 - c32) * (1 - c32));
    var rMax = (N - 3) * h / ks, zMax = (N - 3) * h / kz;    // where the tables end, µm
    var g = gaussOptics({ na: na, n: n, wavelength: wl });

    // bicubic look-up at scaled coordinates, mirrored at 0, zero beyond the table, never negative
    function look(A, rh, zh) {
      var x = (rh < 0 ? -rh : rh) / h, y = (zh < 0 ? -zh : zh) / h, i = x | 0, j = y | 0;
      if (i > N - 3 || j > N - 3) return 0;
      var fx = x - i, fy = y - j, im = i ? i - 1 : 1, jm = j ? j - 1 : 1, v;
      var r0 = jm * N, r1 = j * N, r2 = r1 + N, r3 = r2 + N;
      v = catmull(
        catmull(A[r0 + im], A[r0 + i], A[r0 + i + 1], A[r0 + i + 2], fx),
        catmull(A[r1 + im], A[r1 + i], A[r1 + i + 1], A[r1 + i + 2], fx),
        catmull(A[r2 + im], A[r2 + i], A[r2 + i + 1], A[r2 + i + 2], fx),
        catmull(A[r3 + im], A[r3 + i], A[r3 + i + 1], A[r3 + i + 2], fx), fy);
      return v > 0 ? v : 0;
    }
    function pointProfile(r, z) { return look(TP, r * ks, z * kz); }
    function lineProfile(y, z) { return look(TL, y * ks, z * kz); }
    // the first place, going out from the centre along a cut, where f falls below level (bisection
    // from the first grid step that crosses it): the connected contour
    function crossing(f, level, step, end) {
      if (!(f(0) >= level)) return 0;
      var lo = 0, hi = step;
      while (f(hi) >= level) { lo = hi; hi += step; if (hi > end) return end; }
      for (var it = 0; it < 48; it++) { var mid = (lo + hi) / 2; if (f(mid) >= level) lo = mid; else hi = mid; }
      return (lo + hi) / 2;
    }
    var stepR = h / ks, stepZ = h / kz;
    function pr(r) { return look(TP, r * ks, 0); }
    function pz(z) { return look(TP, 0, z * kz); }
    function lr(y) { return look(TL, y * ks, 0); }
    function lz(z) { return look(TL, 0, z * kz); }
    function voxel(ratio) {
      if (!(ratio > 1)) return null;
      return { width: 2 * crossing(pr, 1 / ratio, stepR, rMax), length: 2 * crossing(pz, 1 / ratio, stepZ, zMax) };
    }
    // The radial outer envelope of P: the largest P at the height z and at the distance r from the
    // axis or further out. A cell at the distance r from a level line and the height z above it sees
    // this as its peak rate while the focus passes (section 5.3). Catmull-Rom across the four table
    // rows at that height, the envelope of the row's nodes, linear between nodes (as field() does).
    var envRow = new Float64Array(N), envZ = NaN;
    function fillEnv(zh) {
      var y = zh / h, j = y | 0;
      envZ = zh;
      if (j > N - 3) { envRow.fill(0); return; }
      var fy = y - j, jm = j ? j - 1 : 1, r0 = jm * N, r1 = j * N, r2 = r1 + N, r3 = r2 + N;
      var tail = Math.max(T.Pout[r1 + N - 2], T.Pout[r2 + N - 2]);
      envRow[N - 1] = envRow[N - 2] = tail;
      for (var i = N - 3; i >= 0; i--) {
        var v = catmull(TP[r0 + i], TP[r1 + i], TP[r2 + i], TP[r3 + i], fy);
        if (v > tail) tail = v;
        envRow[i] = tail;
      }
    }
    // The same on the axis (r = 0): the largest P anywhere at that height, without filling the row. Exactly
    // envRow[0]: a Catmull-Rom value is at most 1.125 times the larger of its two middle nodes (the outer
    // weights are negative, P is not), and those nodes are at most the outer envelope T.Pout of their
    // rows, which only falls outwards; so the search stops where that bound drops below the best value.
    // lineSize asks for it at every height step of the height of a line (the review of 1.2: 0.06 ms a size).
    function axialEnvelope(zh) {
      var y = zh / h, j = y | 0;
      if (j > N - 3) return 0;
      var fy = y - j, jm = j ? j - 1 : 1, r0 = jm * N, r1 = j * N, r2 = r1 + N, r3 = r2 + N, E = T.Pout;
      var best = Math.max(E[r1 + N - 2], E[r2 + N - 2]);
      for (var i = 0; i <= N - 3; i++) {
        if (1.125 * (E[r1 + i] > E[r2 + i] ? E[r1 + i] : E[r2 + i]) <= best) break;
        var v = catmull(TP[r0 + i], TP[r1 + i], TP[r2 + i], TP[r3 + i], fy);
        if (v > best) best = v;
      }
      return best;
    }
    function pointEnvelope(r, z) {
      var zh = (z < 0 ? -z : z) * kz;
      if (r === 0 && zh !== envZ) return axialEnvelope(zh);
      if (zh !== envZ) fillEnv(zh);
      var x = (r < 0 ? -r : r) * ks / h, i = x | 0;
      if (i >= N - 1) return 0;
      return envRow[i] + (envRow[i + 1] - envRow[i]) * (x - i);
    }
    // the net dose of one isolated pass over the dose needed (section 5.3), clipped at 0. q: its
    // exposure time over the floor time; for a point exposure it is that of the exposure, for a
    // level line that of the centre (lEff / v over tau_floor)
    function lineNetAt(ratio, q, y, z) {
      var lt = lineProfile(y, z);
      if (!(lt > 0)) return 0;
      if (!(q > 0)) return ratio * lt;
      var pe = pointEnvelope(y, z);
      var v = pe > 0 ? lt * (ratio * (1 + q) - q / pe) : 0;
      return v > 0 ? v : 0;
    }
    function voxelNetAt(ratio, q, r, z) {
      var p = pointProfile(r, z), v = q > 0 ? ratio * (1 + q) * p - q : ratio * p;
      return v > 0 ? v : 0;
    }
    // the hardened cross-section of a long level line: ratio * Lt = 1 (q = 0, the contour of the
    // dose), or, with q, the contour of the net dose of the line alone (section 5.3)
    // Remembered by (ratio, q): the contour of the net dose costs a row of the envelope per height
    // step (about 0.06 ms), and pages and plan() ask for the same few lines again and again. A copy
    // is returned, so a caller may change it.
    var sizeMemo = new Map();
    function lineSize(ratio, q) {
      if (!(ratio > 1)) return null;
      var key = ratio + "," + (q > 0 ? q : 0), got = sizeMemo.get(key);
      if (!got) {
        if (!(q > 0)) got = { width: 2 * crossing(lr, 1 / ratio, stepR, rMax), height: 2 * crossing(lz, 1 / ratio, stepZ, zMax) };
        else got = {
          width: 2 * crossing(function (y) { return lineNetAt(ratio, q, y, 0); }, 1, stepR, rMax),
          height: 2 * crossing(function (z) { return lineNetAt(ratio, q, 0, z); }, 1, stepZ, zMax)
        };
        if (sizeMemo.size >= 4096) sizeMemo.clear();
        sizeMemo.set(key, got);
      }
      return { width: got.width, height: got.height };
    }
    // the distance from the plane of a pass beyond which no part of it reaches level (line: Lt,
    // point: P), from the envelope of the table rows; a little generous (one row)
    function axisReach(level, point) {
      var env = point ? T.envP : T.envL;
      if (!(level > 0)) return zMax;
      if (env[0] < level) return 0;
      for (var b = 1; b < N; b++) if (env[b] < level) return Math.min(zMax, (b + 1) * h / kz);
      return zMax;
    }
    // at the height z: the largest distance from the axis (point) or from the line where level is reached
    function planeReach(level, z, point) {
      var A = point ? TP : TL, zh = z * kz, last = -1;
      for (var a = 0; a <= N - 3; a++) if (look(A, a * h, zh) >= level) last = a;
      return last < 0 ? 0 : Math.min(rMax, (last + 1) * h / ks);
    }
    // integrals over the table: P along the axis, P over all space (trapezoid rule)
    if (T.axis === undefined) {
      var ax = 0, vol = 0;
      for (var b = 0; b < N; b++) {
        var wb = b === 0 || b === N - 1 ? 0.5 : 1, ring = 0;
        ax += wb * TP[b * N];
        for (var a = 1; a < N; a++) ring += (a === N - 1 ? 0.5 : 1) * TP[b * N + a] * a * h;
        vol += wb * ring;
      }
      T.axis = 2 * ax * h;                                       // in z^, both sides
      T.volume = 2 * vol * 2 * Math.PI * h * h;                  // in r^ r^ z^, both sides
    }
    var fw = { intensity: { lateral: 2 * crossing(pr, 0.25, stepR, rMax), axial: 2 * crossing(pz, 0.25, stepZ, zMax) } };
    fw.squared = { lateral: 2 * crossing(pr, 0.5, stepR, rMax), axial: 2 * crossing(pz, 0.5, stepZ, zMax) };
    var out = {
      focusModel: "debye",
      na: naEff, n: n, wavelength: wl, clamped: clamped,
      halfAngle: alpha * 180 / Math.PI,
      k: k, lEff: lEff, aEff: aEff, fwhm: fw,
      pointAxis: T.axis / kz, pointVolume: T.volume / (ks * ks * kz),
      tableExtent: { r: rMax, z: zMax },
      pointProfile: pointProfile, lineProfile: lineProfile,
      // one exposure at rest (a voxel): the contour P = 1 / ratio; width in the focal plane, length on the axis
      voxel: voxel,
      // a long straight level line: the contour ratio * Lt = 1, or with q that of the net dose
      lineSize: lineSize,
      pointEnvelope: pointEnvelope, lineNetAt: lineNetAt, voxelNetAt: voxelNetAt,
      // the dose of one pass over the dose it needs, around a voxel and around a long level line
      voxelDoseAt: function (ratio, r, z) { return ratio * pointProfile(r, z); },
      lineDoseAt: function (ratio, y, z) { return ratio * lineProfile(y, z); },
      // two equal parallel lines in one plane merge below this spacing: the summed dose halfway
      // between them reaches the threshold in their plane (where it is highest up to ratio 21)
      mergeSpacing: function (ratio) {
        return 2 * ratio > 1 ? 2 * crossing(lr, 1 / (2 * ratio), stepR, rMax) : 0;
      },
      axisReach: axisReach, planeReach: planeReach,
      gauss: g,
      // DEPRECATED aliases of the Gaussian approximation (gauss.*), kept so that no page breaks
      w0: g.w0, zR: g.zR, spread: g.spread, reach: g.reach, farFactor: g.farFactor, farStart: g.farStart,
      farWidth: g.farWidth, axialLine: g.axialLine, axialPoint: g.axialPoint
    };
    Object.defineProperty(out, "_tab", { value: { T: T, ks: ks, kz: kz, look: look }, enumerable: false });
    return out;
  }

  /* ----------------------------------------------------------------------------- presets --- */

  var objectives = {
    "63x": {
      name: "63× NA 1.4, oil immersion", na: 1.4, immersion: "oil", n: 1.52, field: 200, workingDistance: 190,
      sources: {
        na: "data/gwl.json, typical_values: 63x/1.40 (Bunea et al., Micro 1, 164 (2021))",
        n: "the course's reference: NA 1.4 in a medium of index 1.52 (oil, glass and resist), half angle 67 degrees",
        field: "data/gwl.json: diameter above which EPFL CMi splits a structure, 200 µm; not a hard limit",
        workingDistance: "course module 10 and data/gwl.json: oil-immersion prints are limited to about 190 µm (Bunea et al. 2021)"
      }
    },
    "63x-dill": {
      name: "63× NA 1.4, dip-in (DiLL)", na: 1.4, immersion: "dip-in", n: 1.52, field: 200, workingDistance: 360,
      sources: {
        na: "data/gwl.json, typical_values: 63x/1.40",
        n: "dip-in: the resist is the immersion medium; the number is that of IP-Dip (1.52: data/facts.json)",
        field: "data/gwl.json: 200 µm (EPFL CMi)",
        workingDistance: "360 µm: data/facts.json (Schulz et al., arXiv:2510.21444, section 2.4: the working distance they give for their Plan-Apochromat 63×/1.4 Oil DIC, Zeiss). The stored quote does not say whether it is meant for dip-in or for immersion use; taking it as the distance from lens to focus in dip-in writing is the course's reading. In dip-in writing the working distance does not limit the height; the travel of the stage (piezo 300 µm in z, data/gwl.json), the supply of resist and mechanical clearance still do."
      }
    },
    "25x": {
      name: "25× NA 0.8, dip-in (DiLL)", na: 0.8, immersion: "dip-in", n: 1.48, field: 400, workingDistance: 380,
      sources: {
        na: "data/gwl.json, typical_values: 25x/0.8",
        n: "dip-in: the resist is the immersion medium; the number is that of IP-S (1.48: not read at the source, see the resist)",
        field: "data/gwl.json: 400 µm (EPFL CMi)",
        workingDistance: "380 µm: not read at the source. From a web search summary of the EPFL CMi equipment page on 17 December 2026; neither data/gwl.json nor data/facts.json carries it. In dip-in writing it does not limit the height."
      }
    }
  };

  var resists = {
    "ip-dip": {
      name: "IP-Dip",
      note: "The resist for the finest structures, made for the 63× objective. Its index matches oil and glass.",
      n: 1.52, objective: "63x",
      thresholdPercent: 35, referenceSpeed: 10000, floorPercent: 18,
      memoryMs: 300,            // TEACHING VALUE, chosen: the time in which the net dose fades between exposures (MODEL.md, section 5.3)
      damagePercent: 85, damageExponent: 0,
      shrink: 0.07,
      recipe: { power: 40, speed: 10000, slicing: 0.3, hatching: 0.2 },
      sources: {
        n: "1.52: data/facts.json (two papers give 'IP-Dip, Nanoscribe, n = 1.52': Renner and von Freymann, Sci. Rep. 5, 13129 (2015); Vaidya et al., Phys. Rev. Lett. 125, 253902 (2020)); neither says at which wavelength",
        thresholdPercent: "teaching value: the threshold of the gauge in course module 4 (35 %), placed at the scan speed of the EPFL starting recipe",
        referenceSpeed: "data/gwl.json: starting values for 63x with IP-Dip are LaserPower 40, ScanSpeed 10000 (EPFL CMi, Cornell CNF)",
        floorPercent: "teaching value between two real values: a job hardens a marker voxel in IP-Dip at LaserPower 20 in 250 ms, so the floor is below 20 %; one group measured a threshold of 13.6 mW (20 % of 68 mW; 27 % of 50 mW) at 100 µm/s, where the model now gives 9.1 mW (both in data/gwl.json)",
        memoryMs: "teaching value, chosen: 300 ms lies inside the 'several hundreds of milliseconds' of one measurement. Waller and von Freymann, Polymers 8, 297 (2016), data/facts.json, measured how a line written earlier widens a line written next to it later: 'we notice a quick rise to a maximum value within a few milliseconds (Figure 2b) and a slow decay within several hundreds of milliseconds' (their set-up; their resists include IP-L and IP-G, not IP-Dip or IP-S). The rise within a few milliseconds and the spread over micrometres (diffusion) are left out of the model. No measured memory time of IP-Dip is in this repository",
        damagePercent: "teaching value: the damage limit of the gauge in course module 4 (85 %); published jobs print at up to 75 % at this speed (data/gwl.json)",
        damageExponent: "0: a teaching rule, the damage power does not depend on speed or exposure time. No data in this repository supports a dependence",
        shrink: "teaching value, a little below the about 10 % that course module 13 reports for IP-Dip from the papers collected for the course (Frenzel et al. 2021); display only",
        recipe: "data/gwl.json: EPFL CMi and Cornell CNF"
      }
    },
    "ip-s": {
      name: "IP-S",
      note: "The resist for larger, smooth parts, made for the 25× objective.",
      n: 1.48, objective: "25x",
      thresholdPercent: 50, referenceSpeed: 50000, floorPercent: 26,
      memoryMs: 300,            // TEACHING VALUE, chosen, the same as for IP-Dip (MODEL.md, section 5.3)
      damagePercent: 120, damageExponent: 0,
      shrink: 0.07,
      recipe: { power: 70, speed: 50000, slicing: 1, hatching: 0.5 },
      sources: {
        n: "1.48: not read at the source. From a web search summary of facility pages (EPFL CMi, Utah Nanofab) on 17 December 2026; neither data/gwl.json nor data/facts.json carries it",
        thresholdPercent: "teaching value, chosen so that the EPFL starting recipe (LaserPower 70 at ScanSpeed 50000) gives a line with twice the threshold dose",
        referenceSpeed: "data/gwl.json: starting values for 25x with IP-S are LaserPower 70, ScanSpeed 50000 (EPFL CMi, Cornell CNF)",
        floorPercent: "teaching value: the same share of the threshold power as for IP-Dip (about half). The only real value that bounds it: a job hardens a marker voxel in IP-S at LaserPower 40 in 500 ms (data/gwl.json), so the floor is below 40 %",
        memoryMs: "teaching value, chosen: the same 300 ms as for IP-Dip, inside the 'several hundreds of milliseconds' of one measurement. Waller and von Freymann, Polymers 8, 297 (2016), data/facts.json, measured how a line written earlier widens a line written next to it later: 'we notice a quick rise to a maximum value within a few milliseconds (Figure 2b) and a slow decay within several hundreds of milliseconds' (their set-up; their resists include IP-L and IP-G, not IP-Dip or IP-S). The rise within a few milliseconds and the spread over micrometres (diffusion) are left out of the model. No measured memory time of IP-S is in this repository",
        damagePercent: "teaching value, set above 100 % because a published job prints IP-S at 100 % and 60000 µm/s (data/gwl.json, Christ et al. 2025)",
        damageExponent: "0: a teaching rule, the damage power does not depend on speed or exposure time. No data in this repository supports a dependence",
        shrink: "teaching value, the same as for IP-Dip; course module 13 reports about 10 % for IP-Dip; shrinkage changes with the dose; display only",
        recipe: "data/gwl.json: EPFL CMi and Cornell CNF"
      }
    }
  };

  // The machine: times and ranges of the teaching model (MODEL.md, section 10).
  var machine = {
    referencePowerMw: 50,     // 100 % on a Photonic Professional GT (data/gwl.json)
    wavelength: 0.78,         // µm
    piezoRange: 300,          // µm on each axis (data/gwl.json)
    stageVelocity: 200,       // µm/s, written by every DeScribe header seen (data/gwl.json)
    piezoSettlingMs: 10,      // PiezoSettlingTime of DeScribe headers for galvo printing (data/gwl.json)
    galvoSettlingMs: 2,       // TEACHING VALUE: a pause after every jump of the galvo mirrors. Its only anchor is the
                              // command GalvoSettlingTime in data/gwl.json ("1-3 ms are recommended"), which rests on one
                              // source, is stated there for PulsedMode only and is listed under do_not_implement_yet. The
                              // model applies it to every jump in ContinuousMode; check the real timing on your machine.
    interfaceSeconds: 3,      // teaching value: no public number for the interface finder
    zDriveVelocity: 200       // teaching value: no public number for the microscope z-drive
  };

  var disclaimer = "A teaching simulation: a threshold model of two-photon exposure with a diffraction-computed (scalar) focus. " +
    "It is not Nanoscribe's software, and its powers and sizes are not those of a real print.";

  /* ---------------------------------------------------------------------- small helpers --- */

  function pos(v, fallback) { return typeof v === "number" && isFinite(v) && v > 0 ? v : fallback; }
  function num(v, fallback) { return typeof v === "number" && isFinite(v) ? v : fallback; }
  function pick(table, v, fallbackKey) {
    if (v && typeof v === "object") return v;
    if (typeof v === "string") {
      var k = v.toLowerCase();
      if (table[k]) return table[k];
      for (var key in table) if (table[key].name.toLowerCase() === k) return table[key];
    }
    return table[fallbackKey];
  }
  function keyOf(table, item) { for (var k in table) if (table[k] === item) return k; return null; }
  function fmt(v, digits) {
    if (!isFinite(v)) return String(v);
    var a = Math.abs(v), d = digits != null ? digits : a >= 100 ? 0 : a >= 10 ? 1 : 2;
    return v.toFixed(d);
  }
  function fmtLen(um) {           // a length in plain words
    var a = Math.abs(um);
    if (a < 1) return Math.round(um * 1000) + " nm";
    if (a < 1000) return fmt(um) + " µm";
    return fmt(um / 1000) + " mm";
  }
  function fmtTime(s) {
    if (!(s > 0)) return "0 ms";
    if (s < 0.9995e-3) return Math.max(1, Math.round(s * 1e6)) + " µs";    // a zero is not a small number
    if (s < 0.00995) return fmt(s * 1000, 1) + " ms";
    if (s < 1) return Math.round(s * 1000) + " ms";
    if (s < 90) return fmt(s, s < 10 ? 1 : 0) + " s";
    if (s < 5400) return fmt(s / 60, 1) + " min";
    return fmt(s / 3600, 1) + " h";
  }
  function plural(n, one, many) { return n + " " + (n === 1 ? one : (many || one + "s")); }
  var SUPER = "⁰¹²³⁴⁵⁶⁷⁸⁹";
  function fmtVol(v) {            // a volume in µm³; below 0.01 with two significant digits, never "0.00" for something that is there
    var a = Math.abs(v);
    if (!(a > 0) || a >= 0.00995) return fmt(v) + " µm³";
    if (a >= 0.995e-4) return v.toPrecision(2) + " µm³";
    var e = Math.floor(Math.log10(a)), m = (v / Math.pow(10, e)).toFixed(1);
    if (m === "10.0") { m = "1.0"; e++; }
    return m + " × 10⁻" + String(-e).split("").map(function (c) { return SUPER[+c]; }).join("") + " µm³";
  }
  function fmtAbout(v) {          // an estimate of a volume: two significant digits
    var a = Math.abs(v);
    if (!(a > 0)) return "0 µm³";
    if (a < 0.00995) return fmtVol(v);
    var r = Number(v.toPrecision(2));
    return (Math.abs(r) >= 10 ? String(Math.round(r)) : Math.abs(r) >= 1 ? r.toFixed(1) : r.toFixed(2)) + " µm³";
  }
  function fmtPc(v) { return fmt(v, Math.abs(v - Math.round(v)) < 0.05 ? 0 : 1) + " %"; }
  /* A calibration in the powers of THIS objective, for the report. The model keeps its two numbers for the objective the
   * resist is made for (section 5.4); with an objective of another focus the visitor's own numbers are other ones. null
   * without a calibration. threshold, damage: the numbers in force here, at the reference speed of the resist (null for
   * the one that was not given); resistThreshold, resistDamage: the teaching values here; other: the focus is another
   * one, so that the numbers of the model (M.calibration) differ from those. */
  function calibrationHere(M) {
    var c = M.calibration;
    if (!c) return null;
    var w = M.window(c.referenceSpeed), kT = w.threshold / M.thresholdPercent, kD = w.damage / M.damagePercent;
    return { threshold: c.thresholdPercent ? c.thresholdPercent * kT : null, damage: c.damagePercent ? c.damagePercent * kD : null,
      resistThreshold: c.resistThresholdPercent * kT, resistDamage: c.resistDamagePercent * kD, referenceSpeed: c.referenceSpeed, other: Math.abs(kT - 1) > 1e-3 || Math.abs(kD - 1) > 1e-3 };
  }
  var THIRD = 1e-6;               // the comparisons with one third: a length summed over many pieces misses it in the last digits
  function share(v) {             // a share in whole percent, never "0 %" or "100 %" for something in between
    var p = Math.round(100 * v);
    if (p <= 0 && v > 0) return "less than 1 %";
    if (p >= 100 && v < 1) return "more than 99 %";
    return p + " %";
  }
  function sentence(t) { return t.charAt(0).toUpperCase() + t.slice(1); }      // ("more than 99 % of it ..." can open one)
  // a line (or voxel) reaches the glass by its own size when its lower end lies at or below the surface;
  // half a nanometre is allowed for the rounding of a z written with three decimals
  var TOUCH = 5e-4;
  var clock = (typeof performance !== "undefined" && performance && typeof performance.now === "function")
    ? function () { return performance.now(); } : function () { return Date.now(); };

  /* --------------------------------------------------------------------------- erf table --- */

  var ERF_X = 4, ERF_N = 4096, ERF_SCALE = ERF_N / ERF_X, ERF_T = new Float64Array(ERF_N + 2);
  function erfSeries(x) {          // Taylor series; good to about 1e-9 up to x = 4
    var sum = x, term = x, x2 = x * x;
    for (var k = 1; k < 120; k++) {
      term *= -x2 / k;
      var add = term / (2 * k + 1);
      sum += add;
      if (Math.abs(add) < 1e-17 * Math.abs(sum)) break;
    }
    return 2 / SQRT_PI * sum;
  }
  (function () {
    for (var i = 0; i <= ERF_N + 1; i++) ERF_T[i] = Math.min(1, erfSeries(i / ERF_SCALE));
  })();
  function erf(x) {
    var a = x < 0 ? -x : x;
    if (a >= ERF_X) return x < 0 ? -1 : 1;
    var t = a * ERF_SCALE, i = t | 0, v = ERF_T[i] + (ERF_T[i + 1] - ERF_T[i]) * (t - i);
    return x < 0 ? -v : v;
  }

  /* -------------------------------------------------------- a line that is not horizontal --- */

  // The peak dose of a long straight line that climbs at the angle theta, relative to a level line
  // of the same power and speed: G(theta) / G(0), with G = integral over the path length s of
  // P(|s| cos theta, s sin theta), P the two-photon rate of the focus (section 2). G(0) = lEff.
  // Simpson's rule, 400 steps, out to where the path leaves the table. The table depends on the half
  // angle only (lengths scale with 1 / k), so it is kept with the focus tables.
  function slopeTable(op) {
    var tab = op._tab, T = tab.T;
    if (T.slope) return T.slope;
    var N = 180, out = new Float64Array(N + 1), M = 400, look = tab.look, P = T.P, ks = tab.ks, kz = tab.kz;
    var rMax = op.tableExtent.r, zMax = op.tableExtent.z;
    function G(th) {
      var c = Math.cos(th), s = Math.sin(th);
      var S = Math.min(c > 1e-12 ? rMax / c : Infinity, s > 1e-12 ? zMax / s : Infinity), hh = S / M, sum = 0;
      for (var i = 0; i <= M; i++) { var u = i * hh; sum += (i === 0 || i === M ? 1 : i % 2 ? 4 : 2) * look(P, u * c * ks, u * s * kz); }
      return 2 * sum * hh / 3;
    }
    var g0 = G(0);
    out[0] = 1;
    for (var a = 1; a <= N; a++) out[a] = G(a / N * Math.PI / 2) / g0;
    T.slope = out;
    return out;
  }
  function slopeFactor(T, sinTheta) {
    var a = Math.asin(sinTheta > 1 ? 1 : sinTheta) / (Math.PI / 2) * (T.length - 1), i = a | 0;
    if (i >= T.length - 1) return T[T.length - 1];
    return T[i] + (T[i + 1] - T[i]) * (a - i);
  }

  /* --------------------------------------------------------------------- the dose model --- */

  /**
   * The constants of one combination of objective, resist and machine.
   * opts = { objective, resist, referencePowerMw, wavelength, n, memory, memoryMs, thresholdPercent, damagePercent }
   * thresholdPercent, damagePercent: a calibration (MODEL.md, section 5.4). They take the place of the
   *   resist's values: the power at which a level line at the resist's reference speed just hardens with
   *   the resist's own objective, and the damage limit, both in percent of 50 mW. The floor power moves
   *   in proportion with the threshold, so the model keeps its shape; everything else follows as before.
   * memory: what happens to the net dose between exposures (MODEL.md, section 5.3):
   *   "fade" (the default): it fades exponentially with the memory time of the resist
   *     (resist.memoryMs, 300 ms, a teaching value; memoryMs overrides it);
   *   "recover": it falls at the floor rate (the resist forgets a pass within about 58 µs);
   *   "keep": the net dose of every pass is kept for ever.
   * While a point is exposed the net dose follows the same rule in all three.
   */
  function model(o) {
    o = o || {};
    var memory = o.memory === "keep" || o.memory === "recover" ? o.memory : "fade";
    var obj = pick(objectives, o.objective, "63x"), res = pick(resists, o.resist, "ip-dip");
    var refMw = pos(o.referencePowerMw, machine.referencePowerMw);
    var wl = pos(o.wavelength, machine.wavelength);
    // the focus forms in the resist: NA = n sin(angle) holds across every flat interface on the way
    var op = optics({ na: obj.na, n: pos(o.n, pos(res.n, obj.n)), wavelength: wl });
    var home = pick(objectives, res.objective, "63x");
    var opHome = optics({ na: home.na, n: res.n, wavelength: machine.wavelength });
    // dose = (peak intensity)^2 x time, peak intensity = P / aEff (aEff: the effective area of the
    // focus, section 2); the exposure time of a level line is lEff / v
    var k = 1 / (op.aEff * op.aEff), kHome = 1 / (opHome.aEff * opHome.aEff), areaRatio = op.aEff / opHome.aEff;
    // a calibration overrides the two teaching values of the resist (section 5.4); the floor keeps its share of the threshold
    var calTh = pos(o.thresholdPercent, 0) > 0, calDmg = pos(o.damagePercent, 0) > 0;
    var thPc = calTh ? o.thresholdPercent : res.thresholdPercent, dmgPc = calDmg ? o.damagePercent : res.damagePercent;
    var thMw = thPc / 100 * CALIBRATION_MW;
    var tauRef = opHome.lEff / res.referenceSpeed;              // s: effective exposure time of the reference line
    var doseTh = kHome * thMw * thMw * tauRef;                  // (mW/µm²)² s: the threshold dose of the reference line
    // Reciprocity failure (MODEL.md, section 5): the dose a pass needs grows with its exposure time,
    //   needed(tau) = burn + floorRate x tau,
    // burn: the dose that uses up the inhibitor that is there; floorRate: the squared intensity at
    // which fresh inhibitor flows in as fast as it is used up. Below that intensity nothing hardens,
    // however long the exposure. The reference line still needs exactly doseTh.
    var floorHomeMw = Math.min(Math.max(num(res.floorPercent, 0), 0) * (thPc / res.thresholdPercent) / 100 * CALIBRATION_MW, 0.999 * thMw);
    var floorRate = kHome * floorHomeMw * floorHomeMw;         // (mW/µm²)²
    var burn = doseTh - floorRate * tauRef;                     // (mW/µm²)² s
    var floorMw = floorHomeMw * areaRatio;                      // the floor is an intensity: more power in a wider focus
    var lineK = k * op.lEff / burn;                             // short exposures: ratio of a horizontal line = lineK P² / v
    var dotK = k / burn;                                        // short exposures: ratio of a resting exposure = dotK P² t
    var tau0 = op.lEff;                                         // exposure time of a line = tau0 / v
    var dmgExp = num(res.damageExponent, 0);
    var dmgMw = dmgPc / 100 * CALIBRATION_MW * areaRatio;   // a limit on the intensity
    var table = slopeTable(op);
    function damageMw(tau) { return dmgExp ? dmgMw * Math.pow(tauRef / tau, dmgExp) : dmgMw; }
    function g(slopeDeg) { return slopeDeg ? slopeFactor(table, Math.abs(Math.sin(slopeDeg * Math.PI / 180))) : 1; }
    /** dose ratio of one pass: power in mW, effective exposure time tau in s. It is (P / threshold power at tau)². */
    function ratioAt(mw, tau) { return tau > 0 ? k * mw * mw * tau / (burn + floorRate * tau) : 0; }
    /** the power in mW at which a pass of the exposure time tau just hardens */
    function thresholdMw(tau) { return tau > 0 ? Math.sqrt((burn + floorRate * tau) / (k * tau)) : Infinity; }
    var floorTime = floorRate > 0 ? burn / floorRate : Infinity;
    // the memory time (s): with memory "fade" the net dose falls by the factor e^(-gap / memoryTime)
    // between exposures. A teaching value of the resist (resist.memoryMs and its source); none: Infinity
    // (an explicit memoryMs: Infinity is accepted and gives "keep"'s numbers; 0, a negative value or no number: the resist's)
    var memoryTime = (o.memoryMs === Infinity ? Infinity : pos(o.memoryMs, res.memoryMs === Infinity ? Infinity : pos(res.memoryMs, Infinity))) / 1000;
    /** exposure time of a line over the floor time (0 without a floor) */
    function qOf(tau) { return floorRate > 0 ? tau / floorTime : 0; }
    return {
      objective: obj, resist: res, objectiveKey: keyOf(objectives, obj), resistKey: keyOf(resists, res),
      referencePowerMw: refMw, optics: op,
      // the threshold and the damage limit in use (percent of 50 mW, at the resist's reference speed with its own
      // objective): the resist's teaching values, or those of a calibration (then calibrated is true)
      thresholdPercent: thPc, damagePercent: dmgPc, calibrated: calTh || calDmg,
      calibration: calTh || calDmg ? { thresholdPercent: calTh ? thPc : null, damagePercent: calDmg ? dmgPc : null, referenceSpeed: res.referenceSpeed,
        resistThresholdPercent: res.thresholdPercent, resistDamagePercent: res.damagePercent } : null,
      thresholdDose: doseTh, lineK: lineK, dotK: dotK, tau0: tau0, tauRef: tauRef,
      // reciprocity failure: needed dose = burnDose + floorRate x tau; nothing hardens below floorMw
      burnDose: burn, floorRate: floorRate, floorMw: floorMw, floorPercent: floorMw / refMw * 100, intensityK: k,
      // the exposure time beyond which exposing longer changes little: there the two parts are equal.
      // With memory "recover" it is also the time in which the resist forgets one burn dose (section 5.3).
      floorTime: floorTime, memory: memory,
      // with memory "fade": the time in which the net dose falls to 1 / e between exposures (s; section 5.3)
      memoryTime: memoryTime,
      /** the net dose x (in burn doses) that is left after a pause of gap seconds without light (section 5.3) */
      memoryAfter: function (x, gap) {
        if (!(gap > 0) || !(x > 0) || memory === "keep" || !(floorRate > 0)) return x > 0 ? x : 0;
        if (memory === "fade") return x * Math.exp(-gap / memoryTime);
        return Math.max(0, x - gap / floorTime);
      },
      damageMwAtRef: dmgMw, damageExponent: dmgExp, slopeTable: table,
      ratioAt: ratioAt, thresholdMw: thresholdMw,
      /** dose ratio of a long line written at power (percent) and speed (µm/s), climbing at slopeDeg */
      lineRatio: function (percent, speed, slopeDeg) {
        return ratioAt(percent / 100 * refMw, tau0 / speed * g(slopeDeg));
      },
      /** dose ratio of one resting exposure of ms milliseconds */
      dotRatio: function (percent, ms) { return ratioAt(percent / 100 * refMw, ms / 1000); },
      /** the writing window at a speed: threshold and damage power in percent of this machine's reference */
      window: function (speed, slopeDeg) {
        var tau = tau0 / speed * g(slopeDeg);
        return { threshold: thresholdMw(tau) / refMw * 100, damage: damageMw(tau) / refMw * 100 };
      },
      dotWindow: function (ms) {
        var t = ms / 1000;
        return { threshold: thresholdMw(t) / refMw * 100, damage: damageMw(t) / refMw * 100 };
      },
      /** exposure time over floor time of a line (q of section 5.3) */
      lineQ: function (speed, slopeDeg) { return qOf(tau0 / speed * g(slopeDeg)); },
      /** the net dose at the centre of one isolated line over the dose needed: (1 + q) ratio - q */
      lineNet: function (percent, speed, slopeDeg) {
        var r = this.lineRatio(percent, speed, slopeDeg), q = this.lineQ(speed, slopeDeg), v = r * (1 + q) - q;
        return v > 0 ? v : 0;
      },
      /** the hardened cross-section of one isolated level line: the contour of its net dose (section 5.3) */
      lineSize: function (percent, speed, slopeDeg) { return op.lineSize(this.lineRatio(percent, speed, slopeDeg), this.lineQ(speed, slopeDeg)); },
      /**
       * Two equal parallel level lines in one plane, written one after the other, the windows of the
       * two lines at a point between them gap seconds apart (default: the galvo settling time of the
       * machine, the shortest pause between two lines): the largest spacing at which they still harden
       * into one. At a point between them the first line alone gives the net dose n1, the second n2;
       * when the second comes, memoryAfter(n1, gap) is left of the first, so the point reaches
       * max(n1, memoryAfter(n1, gap) + n2). They join where that is 1 or more at every point between
       * the two line centres (with "fade" and a long pause the weakest point lies nearer the first,
       * more faded line, not halfway; module 11 tests the same way). "fade": n1 e^(-gap / memoryTime) is left; "keep": n1;
       * "recover": n1 - gap / floorTime, nothing after 2 ms, so they join only where they touch (the
       * width of one line). Lines too weak to harden alone (no width) count as one when what hardens
       * between them is one unbroken piece. Section 6.
       */
      mergeSpacing: function (percent, speed, gap) {
        var r = this.lineRatio(percent, speed), q = this.lineQ(speed), self = this;
        var g = gap === undefined ? machine.galvoSettlingMs / 1000 : gap, one = op.lineSize(r, q), w = one ? one.width : 0;
        // one piece: the points between the line centres (d apart; a sample every 0.25 nm, at least 64) that
        // harden form one unbroken stretch. Lines that harden alone: every point between them hardens.
        // Lines too weak to harden alone: something hardens, in one stretch (outside the centres both fall off)
        function joined(d) {
          var N = Math.max(64, Math.ceil(d / 0.00025)), state = 0;   // 0 none yet, 1 in a stretch, 2 after it
          for (var j = 0; j <= N; j++) {
            var y = d * j / N, n1 = op.lineNetAt(r, q, y, 0), n2 = op.lineNetAt(r, q, d - y, 0);
            var hard = n1 >= 1 || self.memoryAfter(n1, g) + n2 >= 1;
            if (hard) { if (state === 2) return false; state = 1; } else if (state === 1) state = 2;
          }
          return state > 0;
        }
        if (!joined(w + 2e-9)) return w;                      // they join only where they touch
        var lo = w, hi = lo + 0.01, end = 2 * op.tableExtent.r;
        while (joined(hi)) { lo = hi; hi += 0.01; if (hi > end) return end; }
        for (var it = 0; it < 40; it++) { var mid = (lo + hi) / 2; if (joined(mid)) lo = mid; else hi = mid; }
        return (lo + hi) / 2;
      },
      damageMw: damageMw, slope: g
    };
  }

  /* ------------------------------------------------------------------------------- plan --- */

  // packed exposure: ax ay az bx by bz t0 t1 qraw kind over ratio mw sec
  // (mw, sec: the power and the duration of a point exposure, so that playing it follows the
  // response of the resist in time; 0 for a line)
  var OPS = 14;
  var GAUSS2 = 0.5 / Math.sqrt(3);   // the two points of Gauss's rule, as a fraction of a step from its middle
  var KIND_LINE = 0, KIND_DOT = 1;

  /* A tally of exposures with the source lines they came from (at most four are kept). A line of an included file is
     kept with its file and with the line of the main script that led to it (at: [{ line, file, mainLine }]); the place
     of the event that is being planned stands in `spot` (set by plan). */
  var spot = { file: null, mainLine: null };
  function Tally() { this.n = 0; this.lines = []; this.at = []; this.first = null; }
  Tally.prototype.add = function (line, info) {
    this.n++;
    if (this.first === null) this.first = info === undefined ? true : info;
    var L = this.lines, A = this.at;
    if (line == null || L.length >= 4) return;
    for (var i = 0; i < L.length; i++) if (L[i] === line && A[i].file === spot.file) return;
    L.push(line); A.push({ line: line, file: spot.file, mainLine: spot.mainLine });
  };
  // the name of an included file as a message gives it: without its folders
  function fileName(f) { var s = String(f).replace(/\\/g, "/"); return s.slice(s.lastIndexOf("/") + 1); }
  // "source line 28 of part.gwl": the file is named when the line is not one of the main script
  function lineOf(a) { return a.line + (a.file != null ? " of " + fileName(a.file) : ""); }
  function where(t) {
    var A = t.at;
    if (!A || !A.length) return "";
    if (A.length === 1) return " (source line " + lineOf(A[0]) + ")";
    // lines of one file: "source lines 3, 6, 9 of part.gwl"
    var same = true, k;
    for (k = 1; k < A.length; k++) if (A[k].file !== A[0].file) same = false;
    return " (source lines " + (same ? A.slice(0, 3).map(function (a) { return a.line; }).join(", ") + (A[0].file != null ? " of " + fileName(A[0].file) : "") : A.slice(0, 3).map(lineOf).join(", ")) +
      (t.n > 3 && A.length > 3 ? " and more" : "") + ")";
  }

  /**
   * events: the events of GWL.run (see the contract in MODEL.md, section 10).
   * opts = { objective, resist, referencePowerMw, machine: { ... }, applyZDrive, thresholdPercent, damagePercent }
   * A piece of a path, or a point, with power 0 is the laser switched off: a move, not an exposure.
   */
  function plan(events, o) {
    o = o || {};
    events = events || [];
    var M = model(o), op = M.optics, obj = M.objective, res = M.resist;
    // w0 and zR of the Gaussian approximation serve only as length scales here (spots, box margins)
    var w0 = op.gauss.w0, zR = op.gauss.zR;
    var refMw = M.referencePowerMw, tau0 = M.tau0, table = M.slopeTable;
    var kI = M.intensityK, burn = M.burnDose, floorRate = M.floorRate, floorPc = M.floorPercent, floorTime = M.floorTime;
    // fb: burn doses taken away per second by the inflow of inhibitor (the floor rate). Between exposures,
    // memory "fade" lets the net dose fall by e^(-gap / memoryTime), "recover" at the floor rate, "keep" not at all.
    // Without a floor nothing is forgotten in any memory: the net dose is then the dose.
    var fb = floorRate > 0 ? 1 / floorTime : 0, memTime = M.memoryTime;
    // (a resist without a memory time keeps its net dose for ever under "fade": that is "keep")
    var keep = M.memory === "keep" || !(fb > 0) || (M.memory === "fade" && !isFinite(memTime)), fade = !keep && M.memory === "fade";
    // Most lines of a job have the same dose; on a curve the ratio of one helix differs only by
    // rounding (1e-16), so lines are matched to 12 significant digits and the first one's size is
    // used for all of them (the sizes then differ by less than 1e-12 µm).
    var sizesSeen = new Map();
    function lineSizeOf(ratio, q) {
      var key = ratio.toPrecision(12) + "," + q.toPrecision(12), got = sizesSeen.get(key);
      if (!got) { got = op.lineSize(ratio, q); sizesSeen.set(key, got); }
      return got;
    }
    var mach = {}, key;
    for (key in machine) mach[key] = machine[key];
    if (o.machine) for (key in o.machine) if (typeof o.machine[key] === "number") mach[key] = o.machine[key];
    var stageVel = mach.stageVelocity, piezoSettle = mach.piezoSettlingMs / 1000, galvoSettle = mach.galvoSettlingMs / 1000;
    var applyZ = !!o.applyZDrive, zOff = 0, sawZDrive = false;
    // zd: where the z-drive stands since the last interface finder (µm, positive away from the glass)
    var zd = 0;

    var segments = [], dots = [], timeline = [], findings = [];
    var cap = 16, e, i;
    for (i = 0; i < events.length; i++) {
      e = events[i];
      if (e && e.type === "path" && e.points) cap += e.points.length; else if (e && e.type === "dot") cap++;
    }
    var ops = new Float64Array(cap * OPS), nOps = 0;
    function room() {
      if ((nOps + 1) * OPS <= ops.length) return;
      var bigger = new Float64Array(ops.length * 2);
      bigger.set(ops); ops = bigger;
    }

    var t = 0, length = 0, writeTime = 0, doseVolume = 0, netVolume = 0;
    // what the clock is spent on besides writing (job.times), and the moves with the laser off (power 0)
    var tJump = 0, tStage = 0, tZDrive = 0, tInterface = 0, tWait = 0, offTime = 0, offLength = 0, offDots = 0;
    var glassLow = 0, glassDrive = 0;                      // the deepest exposure in the glass; how many of them a z-drive step put there
    // exposures in the glass: their path length; how many lie there only because ZOffset or FindInterfaceAt put the
    // job that deep (glassSink), the deepest such setting and the command behind it; how many were written with the
    // axes turned (x and z). Sunk: centred below the surface with the top of the line still in the resist.
    var nCut = 0;                                          // pieces of paths that were cut where they enter the glass
    var glassLen = 0, glassSink = 0, sinkMax = 0, sinkBy = null, glassTurned = 0, sunkLen = 0, sunkDeep = 0, sunkAbove = 0;
    var sunkSet = 0;                                       // sunk exposures that ZOffset or FindInterfaceAt put below the surface
    var turnedZ = 0;                                       // axes turned: the z of the script where the surface of the glass lies, at the last exposure in the glass
    var turnedX = null, eTurned = false, eSink = 0, eSinkBy = null, unturn = 1;   // unturn: the InvertZAxis value with which the axes of the job would not be turned
    var x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
    var stage = [0, 0], last = null;                       // last = where the focus stopped, world coordinates
    var minRatio = Infinity, maxRatio = 0, maxWidth = 0, maxHeight = 0, lowest = Infinity, lowestLine = null, lowestAt = null;
    var nOk = 0, nUnder = 0, nOver = 0;
    var under = new Tally(), over = new Tally(), weak = new Tally(), glass = new Tally(), sunk = new Tally(), outField = new Tally(),
      outPiezo = new Tally(), tooHigh = new Tally(), beyondWd = new Tally(), speedFar = new Tally(),
      piezoFast = new Tally(), longDot = new Tally(), noSpeed = new Tally(), off = new Tally();
    var fieldR2 = obj.field ? obj.field * obj.field / 4 : Infinity, range = mach.piezoRange;
    var wd = obj.immersion === "oil" && obj.workingDistance ? obj.workingDistance : Infinity;
    var vRef = res.referenceSpeed;
    // Exposures below the threshold, gathered by the place they hit. Each keeps its window at that
    // place (start, duration, dose in burn doses), and the net-dose rule of section 5.3 runs over them
    // in time order: weak passes that follow each other closely enough harden together there.
    var spots = {}, spotQ = 0.25 * w0;
    function spotKey(a, b) {
      var A = Math.round(a[0] / spotQ) + "," + Math.round(a[1] / spotQ) + "," + Math.round(a[2] / spotQ);
      if (!b) return A;
      var B = Math.round(b[0] / spotQ) + "," + Math.round(b[1] / spotQ) + "," + Math.round(b[2] / spotQ);
      return A < B ? A + ";" + B : B + ";" + A;                      // the same line written either way
    }
    // ev and piece say which pass this is: the event and the running number of the piece within it.
    // A path given as finely spaced points puts many short pieces in a row on one spot; that is one
    // pass, so a piece that directly follows the last piece counted there from the same event is not
    // counted again (a path that comes back to the spot later is a second pass and counts).
    function addSpot(key, ratio, power, line, ev, piece, start, dur, dose) {
      var sp = spots[key];
      if (!sp) sp = spots[key] = { n: 0, sum: 0, first: ratio, power: power, lines: [], ev: null, piece: -2, w: [] };
      var same = sp.ev === ev && piece === sp.piece + 1;
      sp.ev = ev; sp.piece = piece;
      if (same) return;
      sp.n++; sp.sum += ratio; sp.w.push(start, dur, dose);
      if (line != null && sp.lines.length < 4 && sp.lines.indexOf(line) < 0) sp.lines.push(line);
    }
    // the highest net dose (in burn doses) that the windows of one spot reach, by the rule of section 5.3
    function spotPeak(w) {
      var x = 0, tl = -Infinity, peak = 0;
      for (var m = 0; m < w.length; m += 3) {
        var st = w[m], dt = w[m + 1], gain = w[m + 2] - fb * dt;
        if (keep) { if (gain > 0) x += gain; }
        else {
          var ta = st > tl ? st : tl;
          if (fade && gain <= 0) continue;                // light at or below the floor rate: darkness for "fade"
          if (ta > tl && tl > -Infinity && x > 0) {
            if (fade) x *= Math.exp(-(ta - tl) / memTime);
            else { x -= fb * (ta - tl); if (x < 0) x = 0; }
          }
          x += gain; if (x < 0) x = 0;
          tl = ta + dt;
        }
        if (x > peak) peak = x;
      }
      return peak;
    }
    var lastTau = -1, lastLimit = Infinity;
    function limitMw(tau) {
      if (tau !== lastTau) { lastTau = tau; lastLimit = M.damageMw(tau); }
      return lastLimit;
    }
    function grow(x, y, z) {
      if (x < x0) x0 = x; if (x > x1) x1 = x;
      if (y < y0) y0 = y; if (y > y1) y1 = y;
      if (z < z0) z0 = z; if (z > z1) z1 = z;
    }
    function checkPoint(p, piezo, line) {
      var x = p[0], y = p[1], z = p[2] + zOff;
      if (piezo) { if (x < 0 || y < 0 || x > range || y > range) outPiezo.add(line); }
      else if (x * x + y * y > fieldR2) outField.add(line, Math.sqrt(x * x + y * y));
      if (z > range && !sawZDrive) tooHigh.add(line, z);
      if (z > wd) beyondWd.add(line, z);
    }
    function jumpTo(x, y, z, speed, piezo, ei, line) {
      if (!last) { last = [x, y, z]; return; }
      var dx = x - last[0], dy = y - last[1], dz = z - last[2], d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      var dur = (speed > 0 ? d / speed : 0) + (piezo || dz !== 0 ? piezoSettle : galvoSettle);
      timeline.push({ t0: t, t1: t + dur, kind: "jump", event: ei, line: line });
      t += dur; tJump += dur;
    }

    for (var n = 0; n < events.length; n++) {
      e = events[n];
      if (!e) continue;
      var ei = typeof e.index === "number" ? e.index : n, line = e.line == null ? null : e.line, dur;
      // the file of the line (null: the main script) and the line of the main script that led to it, for the tallies
      spot.file = e.file == null ? null : e.file; spot.mainLine = e.mainLine == null ? null : e.mainLine;
      if (e.type === "path" || e.type === "dot") {
        // What the script said about z for this exposure (events of GWL.run): are its axes turned, and how deep do
        // ZOffset and FindInterfaceAt together put its z = 0 below the surface (eSink, µm; with the axes turned a
        // positive ZOffset does that, otherwise a positive FindInterfaceAt value or a negative ZOffset).
        eTurned = e.turned === true;
        if (eTurned && e.invertZAxis !== undefined) unturn = e.invertZAxis ? 0 : 1;
        // (the x of such a job is counted the other way round: x of the job = turnedX - x on the sample)
        if (eTurned && turnedX === null) turnedX = e.scan === "piezo" ? 300 : 0;
        var eZo = num(e.zOffset, 0), eIa = num(e.interfaceAt, 0);
        eSink = eTurned ? eZo - eIa : eIa - eZo;
        // (eSink below 0: they put it that far ABOVE the surface)
        eSinkBy = !(eSink > 1e-9) ? null : (eTurned ? eZo > 1e-9 : eZo < -1e-9) ? ((eTurned ? eIa < -1e-9 : eIa > 1e-9) ? "ZOffset " + +eZo.toFixed(3) + " and FindInterfaceAt " + +eIa.toFixed(3) : "ZOffset " + +eZo.toFixed(3)) : "FindInterfaceAt " + +eIa.toFixed(3);
      }
      if (e.type === "path") {
        var pts = e.points;
        if (!pts || pts.length < 2) continue;
        var st = e.stage || stage, sx = st[0], sy = st[1], piezo = e.scan === "piezo", v = e.speed;
        if (!(v > 0)) { noSpeed.add(line); continue; }
        var perPoint = Array.isArray(e.powerMw) || Array.isArray(e.power);
        var pMw = Array.isArray(e.powerMw) ? null : typeof e.powerMw === "number" ? e.powerMw : null;
        if (!perPoint && pMw === null) pMw = num(e.power, 0) / 100 * refMw;
        if (piezo && v > 1000) piezoFast.add(line, v);
        if (v < vRef / 10 || v > vRef * 10) speedFar.add(line, v);
        var p = pts[0], ax = p[0] + sx, ay = p[1] + sy, az = p[2] + zOff;
        checkPoint(p, piezo, line);
        jumpTo(ax, ay, az, v, piezo, ei, line);
        var tStart = t, nPiece = 0;                       // nPiece counts the pieces of this path (addSpot)
        for (i = 1; i < pts.length; i++) {
          p = pts[i];
          var bx = p[0] + sx, by = p[1] + sy, bz = p[2] + zOff;
          checkPoint(p, piezo, line);
          var dx = bx - ax, dy = by - ay, dz = bz - az, L = Math.sqrt(dx * dx + dy * dy + dz * dz);
          if (L > 1e-9) {
            var pieces = 1, pa = pMw, pb = pMw;
            if (perPoint) {
              pa = powerAt(e, i - 1, refMw); pb = powerAt(e, i, refMw);
              var top = Math.max(pa, pb);
              // the power is taken to change evenly along the segment: cut it into pieces of constant power
              if (top > 0 && Math.abs(pa - pb) > 1e-3 * top) pieces = Math.min(8, Math.max(2, Math.ceil(8 * Math.abs(pa - pb) / top)));
            }
            var gg = dz !== 0 ? slopeFactor(table, Math.abs(dz) / L) : 1, tau = tau0 / v * gg, limit = limitMw(tau);
            for (var c = 0; c < pieces; c++) {
              var f0 = c / pieces, f1 = (c + 1) / pieces, P = pieces === 1 ? (pa + pb) / 2 : pa + (pb - pa) * (f0 + f1) / 2;
              // the dose of this pass over the dose it needs: (P / threshold power at this exposure time)²
              var ratio = kI * P * P * tau / (burn + floorRate * tau), qraw = ratio / gg, width = 0, height = 0, state;
              var qf = fb * tau, netC = ratio * (1 + qf) - qf;    // q of section 5.3; the net dose at the centre
              var sax = ax + dx * f0, say = ay + dy * f0, saz = az + dz * f0, sbx = ax + dx * f1, sby = ay + dy * f1, sbz = az + dz * f1;
              var segT = L * (f1 - f0) / v;
              if (!(P > 0)) {
                // Power 0 is the laser switched off (section 10): a move, not an exposure. No segment, no count,
                // no dose; the focus travels on at the scan speed and the timeline gets a jump (off: true).
                if (t > tStart) { timeline.push({ t0: tStart, t1: t, kind: "write", event: ei, line: line }); writeTime += t - tStart; }
                var before = timeline.length ? timeline[timeline.length - 1] : null;
                if (before && before.off && before.event === ei && before.t1 === t) before.t1 = t + segT;   // the same dark stretch goes on
                else { timeline.push({ t0: t, t1: t + segT, kind: "jump", event: ei, line: line, off: true }); off.add(line); }
                t += segT; tStart = t; offTime += segT; offLength += L * (f1 - f0);
                nPiece++;
                continue;
              }
              grow(sax, say, saz); grow(sbx, sby, sbz);         // the bounds are those of what is exposed
              // ONE rule for "this line hardens on its own": its dose is above the threshold, so that it has a width.
              // At exactly 1.00 x the threshold the contour has no width: nothing hardens, and the line counts as
              // below the threshold in every count, finding and state.
              if (ratio > 1) {
                var sz = lineSizeOf(ratio, qf);
                if (sz.width > 0 && sz.height > 0) { width = sz.width; height = sz.height; }
                if (width > maxWidth) maxWidth = width;
                if (height > maxHeight) maxHeight = height;
              }
              var isOver = P > limit, hard = width > 0;
              // A piece that crosses the level below which its line lies wholly in the glass (the centre half the
              // height of the line below the surface; the surface itself for a line that does not harden) is cut
              // there: the lower part is an exposure in the glass like any other, with its own length.
              var zc = -height / 2 - 1e-6, cutAt = 0;
              if ((saz > zc) !== (sbz > zc)) { cutAt = (zc - saz) / (sbz - saz); if (!(cutAt > 1e-9 && cutAt < 1 - 1e-9)) cutAt = 0; }
              if (cutAt) nCut++;
              for (var part = 0; part < (cutAt ? 2 : 1); part++) {
                var u0 = part ? cutAt : 0, u1 = cutAt && !part ? cutAt : 1, pT = segT * (u1 - u0), pL = L * (f1 - f0) * (u1 - u0);
                var pax = sax + (sbx - sax) * u0, pay = say + (sby - say) * u0, paz = saz + (sbz - saz) * u0;
                var pbx = sax + (sbx - sax) * u1, pby = say + (sby - say) * u1, pbz = saz + (sbz - saz) * u1;
                var zlo = paz < pbz ? paz : pbz, zhi = paz < pbz ? pbz : paz;
                if (isOver) { state = "over"; nOver++; over.add(line, { power: P / refMw * 100, limit: limit / refMw * 100, speed: v }); }
                else if (!hard) {
                  state = "under"; nUnder++; under.add(line, { ratio: ratio, power: P / refMw * 100, speed: v, slope: gg, tau: tau, at: [(pax + pbx) / 2, (pay + pby) / 2, (paz + pbz) / 2] });
                  // its window where the focus passes the middle of this piece: the dose of the centre of the line
                  addSpot(spotKey([pax, pay, paz], [pbx, pby, pbz]), ratio, P / refMw * 100, line, ei, nPiece, t + pT / 2 - tau / 2, tau, kI * P * P * tau / burn);
                }
                else { state = "ok"; nOk++; if (ratio < 1.12) weak.add(line, ratio); }
                // entirely below the interface: there is no resist, nothing hardens (glass: true on the segment)
                var inGlass = zhi + height / 2 < 0, isSunk = !inGlass && hard && zhi < -1e-9;
                if (inGlass) {
                  glass.add(line, zhi); glassLen += pL;
                  if (zlo < glassLow) glassLow = zlo;
                  if (zd < -1e-9 && zhi + height / 2 - zd >= 0) glassDrive++;   // without the z-drive steps it would not be in the glass
                  if (eSink > 1e-9 && zhi + height / 2 + eSink >= 0) { glassSink++; if (eSink > sinkMax) { sinkMax = eSink; sinkBy = eSinkBy; } }   // nor without ZOffset or FindInterfaceAt
                  if (eTurned) { glassTurned++; turnedZ = +(eIa - eZo).toFixed(3); }
                } else if (hard) {
                  if (zlo - height / 2 < lowest) { lowest = zlo - height / 2; lowestLine = line; lowestAt = { height: height, line: line, file: spot.file, mainLine: spot.mainLine, zOffset: eZo, interfaceAt: eIa, turned: eTurned, raised: -eSink, drive: zd }; }
                  // centred below the surface, with only the top of the line in the resist
                  if (isSunk) {
                    sunk.add(line); sunkLen += pL; if (-zhi > sunkDeep) sunkDeep = -zhi; if (zhi + height / 2 > sunkAbove) sunkAbove = zhi + height / 2; if (eTurned) { glassTurned++; turnedZ = +(eIa - eZo).toFixed(3); }
                    if (eSink > 1e-9 && zhi + eSink >= -1e-9) { sunkSet++; if (eSink > sinkMax) { sinkMax = eSink; sinkBy = eSinkBy; } }
                  }
                }
                if (ratio < minRatio) minRatio = ratio;
                if (ratio > maxRatio) maxRatio = ratio;
                doseVolume += qraw * pL;
                if (netC > 0) netVolume += netC / gg * pL;
                var made = {
                  a: [pax, pay, paz], b: [pbx, pby, pbz], ratio: ratio, width: width, height: height, state: state,
                  t0: t, t1: t + pT, power: P / refMw * 100, speed: v, event: ei, line: line, glass: inGlass
                };
                // sunk: centred in the glass, with `above` µm of its height in the resist; file, mainLine: a line of an included file
                if (isSunk) { made.sunk = true; made.above = zhi + height / 2; }
                if (spot.file !== null) { made.file = spot.file; made.mainLine = spot.mainLine; }
                segments.push(made);
                room();
                var k = nOps * OPS;
                ops[k] = pax; ops[k + 1] = pay; ops[k + 2] = paz; ops[k + 3] = pbx; ops[k + 4] = pby; ops[k + 5] = pbz;
                ops[k + 6] = t; ops[k + 7] = t + pT; ops[k + 8] = qraw; ops[k + 9] = KIND_LINE; ops[k + 10] = isOver ? 1 : 0; ops[k + 11] = ratio;
                ops[k + 12] = P; ops[k + 13] = v;                  // a line: its power and its speed
                nOps++;
                t += pT; length += pL;
                nPiece++;
              }
            }
          }
          ax = bx; ay = by; az = bz;
        }
        if (t > tStart) { timeline.push({ t0: tStart, t1: t, kind: "write", event: ei, line: line }); writeTime += t - tStart; }
        last = [ax, ay, az];
      } else if (e.type === "dot") {
        if (!e.at) continue;
        var ds = e.stage || stage, px = e.at[0] + ds[0], py = e.at[1] + ds[1], pz = e.at[2] + zOff;
        var dP = typeof e.powerMw === "number" ? e.powerMw : num(e.power, 0) / 100 * refMw, ms = num(e.exposure, 0), sec = ms / 1000;
        var dPiezo = e.scan === "piezo";
        checkPoint(e.at, dPiezo, line);
        jumpTo(px, py, pz, 0, dPiezo, ei, line);
        if (!(dP > 0)) {
          // power 0: the focus rests there with the laser off. No exposure; the time passes like a wait.
          if (sec > 0) { timeline.push({ t0: t, t1: t + sec, kind: "wait", event: ei, line: line, off: true }); t += sec; offTime += sec; }
          off.add(line); offDots++;
          last = [px, py, pz];
          continue;
        }
        grow(px, py, pz);
        var dRatio = sec > 0 ? kI * dP * dP * sec / (burn + floorRate * sec) : 0, dw = 0, dl = 0, dState;
        // (the same rule as for a line: a voxel hardens only when it has a size, that is above 1.00 x the threshold)
        if (dRatio > 1) { var vx = op.voxel(dRatio); if (vx.width > 0 && vx.length > 0) { dw = vx.width; dl = vx.length; } }
        var dOver = sec > 0 && dP > limitMw(sec), dHard = dw > 0;
        if (dOver) { dState = "over"; nOver++; over.add(line, { power: dP / refMw * 100, limit: limitMw(sec) / refMw * 100, ms: ms }); }
        else if (!dHard) {
          dState = "under"; nUnder++; under.add(line, { ratio: dRatio, power: dP / refMw * 100, ms: ms, tau: sec, at: [px, py, pz] });
          if (dRatio > 0) addSpot(spotKey([px, py, pz]), dRatio, dP / refMw * 100, line, ei, 0, t, sec, kI * dP * dP * sec / burn);
        }
        else { dState = "ok"; nOk++; if (dRatio < 1.12) weak.add(line, dRatio); }
        if (sec > 10 * floorTime) longDot.add(line, ms);
        var dGlass = pz + dl / 2 < 0, dSunk = !dGlass && dHard && pz < -1e-9;
        if (dHard) {
          if (dw > maxWidth) maxWidth = dw;
          if (dl > maxHeight) maxHeight = dl;
          if (!dGlass && pz - dl / 2 < lowest) { lowest = pz - dl / 2; lowestLine = line; lowestAt = { height: dl, line: line, file: spot.file, mainLine: spot.mainLine, zOffset: eZo, interfaceAt: eIa, turned: eTurned, raised: -eSink, drive: zd }; }
        }
        if (dGlass) {
          glass.add(line, pz);
          if (pz < glassLow) glassLow = pz;
          if (zd < -1e-9 && pz + dl / 2 - zd >= 0) glassDrive++;
          if (eSink > 1e-9 && pz + dl / 2 + eSink >= 0) { glassSink++; if (eSink > sinkMax) { sinkMax = eSink; sinkBy = eSinkBy; } }
          if (eTurned) { glassTurned++; turnedZ = +(eIa - eZo).toFixed(3); }
        } else if (dSunk) {
          sunk.add(line); if (-pz > sunkDeep) sunkDeep = -pz; if (pz + dl / 2 > sunkAbove) sunkAbove = pz + dl / 2; if (eTurned) { glassTurned++; turnedZ = +(eIa - eZo).toFixed(3); }
          if (eSink > 1e-9 && pz + eSink >= -1e-9) { sunkSet++; if (eSink > sinkMax) { sinkMax = eSink; sinkBy = eSinkBy; } }
        }
        if (dRatio < minRatio) minRatio = dRatio;
        if (dRatio > maxRatio) maxRatio = dRatio;
        doseVolume += dRatio * tau0;                       // a point counts like a line of the length tau0 = lEff
        var dq = fb * sec, dNet = dRatio * (1 + dq) - dq;
        if (dNet > 0) netVolume += dNet * tau0;
        var dMade = { at: [px, py, pz], ratio: dRatio, width: dw, length: dl, state: dState, t0: t, t1: t + sec, power: dP / refMw * 100, exposure: ms, event: ei, line: line, glass: dGlass };
        if (dSunk) { dMade.sunk = true; dMade.above = pz + dl / 2; }
        if (spot.file !== null) { dMade.file = spot.file; dMade.mainLine = spot.mainLine; }
        dots.push(dMade);
        room();
        var kd = nOps * OPS;
        ops[kd] = px; ops[kd + 1] = py; ops[kd + 2] = pz; ops[kd + 3] = px; ops[kd + 4] = py; ops[kd + 5] = pz;
        ops[kd + 6] = t; ops[kd + 7] = t + sec; ops[kd + 8] = dRatio; ops[kd + 9] = KIND_DOT; ops[kd + 10] = dOver ? 1 : 0; ops[kd + 11] = dRatio;
        ops[kd + 12] = dP; ops[kd + 13] = sec;
        nOps++;
        if (sec > 0) { timeline.push({ t0: t, t1: t + sec, kind: "write", event: ei, line: line }); writeTime += sec; }
        t += sec;
        last = [px, py, pz];
      } else if (e.type === "stage") {
        var from = e.from || stage, to = e.to || stage;
        var sd = Math.sqrt((to[0] - from[0]) * (to[0] - from[0]) + (to[1] - from[1]) * (to[1] - from[1]));
        var sv = e.velocity > 0 ? e.velocity : stageVel;
        dur = sv > 0 ? sd / sv : 0;
        timeline.push({ t0: t, t1: t + dur, kind: "stage", event: ei, line: line });
        t += dur; tStage += dur; stage = [to[0], to[1]]; last = null;
      } else if (e.type === "interface") {
        dur = mach.interfaceSeconds;
        timeline.push({ t0: t, t1: t + dur, kind: "interface", event: ei, line: line });
        t += dur; tInterface += dur; zd = 0;               // the interface finder goes back to the surface
      } else if (e.type === "zdrive") {
        var lift = num(e.by, 0);
        dur = mach.zDriveVelocity > 0 ? Math.abs(lift) / mach.zDriveVelocity : 0;
        timeline.push({ t0: t, t1: t + dur, kind: "stage", event: ei, line: line });
        t += dur; tZDrive += dur; sawZDrive = true; zd += lift;
        if (applyZ) zOff += lift;
      } else if (e.type === "wait") {
        dur = Math.max(0, num(e.seconds, 0));
        timeline.push({ t0: t, t1: t + dur, kind: "wait", event: ei, line: line });
        t += dur; tWait += dur;
      } else if (e.type === "setting" && typeof e.name === "string" && typeof e.value === "number") {
        var name = e.name.toLowerCase();
        if (name === "stagevelocity" && e.value > 0) stageVel = e.value;
        else if (name === "piezosettlingtime" && e.value >= 0) piezoSettle = e.value / 1000;
        // (there is no branch for GalvoSettlingTime: the interpreter does not simulate that command and
        // sends no setting event for it; the pause after a galvo jump is machine.galvoSettlingMs)
      }
    }

    var nExp = segments.length + dots.length;
    if (!nExp) { x0 = y0 = z0 = x1 = y1 = z1 = 0; minRatio = 0; }
    // The dose of all exposures, spread evenly over the volume the job occupies (in units of the
    // threshold dose). The integral of the dose of a line over its cross-section is
    // ratio x pointVolume / lEff (the integral of P over all space, per unit length of the line).
    // A rough number: it only tells a dense pattern from a sparse one.
    var jobVolume = (x1 - x0 + 4 * w0) * (y1 - y0 + 4 * w0) * (z1 - Math.max(z0 - 4 * zR, Math.min(z0, 0)) + 4 * zR);
    var meanDose = doseVolume * op.pointVolume / op.lEff / jobVolume;
    // The same for the net dose (the light above the floor, section 5.3). With memory "fade" (over a
    // fraction of a second) and "keep" the net doses of neighbouring lines add; with "recover" the resist
    // forgets them between lines, so a dense pattern does not help a weak line and the hint is not given.
    var meanNet = netVolume * op.pointVolume / op.lEff / jobVolume;
    var adds = keep || fade, dense = adds && meanNet > 0.1;
    var forget = fmt(floorTime * 1e6, 0) + " µs", fades = fade ? fmtTime(memTime) : "";

    /* ---- findings: what a tutor would point at, most serious first ---- */
    // code: a fixed name for the kind of finding (inspect() takes the title from it); extra: more fields
    // line: the first source line of the tally. When that is a line of an included file the finding also carries
    // file and mainLine (the line of the main script that led there), as the events of GWL.run do.
    function find(level, tally, message, hint, code, extra) {
      var at = tally && tally.at && tally.at.length ? tally.at[0] : null;
      var item = { level: level, line: tally && tally.lines.length ? tally.lines[0] : null, message: message, hint: hint || "", code: code || "" };
      if (at && at.file != null) { item.file = at.file; item.mainLine = at.mainLine; }
      if (extra) for (var x in extra) item[x] = extra[x];
      findings.push(item);
    }
    // What the exposures of this job are called: the Write lines of a script are "lines" on the page; here their
    // pieces are counted (a path of n points has n - 1), so they are "line segments", and points are "point exposures".
    var one = segments.length && dots.length ? "exposure" : dots.length ? "point exposure" : "line segment";
    // The count of a finding on the dose ("under" or "over") in those words. In a job of lines and points each kind is
    // counted for itself, as in "The job" of the report: "2 of 4 line segments and 1 of 3 point exposures are".
    function countOf(state) {
      var a = 0, b = 0, j;
      for (j = 0; j < segments.length; j++) if (segments[j].state === state) a++;
      for (j = 0; j < dots.length; j++) if (dots[j].state === state) b++;
      if (a + b === nExp) return nExp === 1 ? "The " + one + " is" : segments.length && dots.length ? "Every line segment and every point exposure is" : "Every " + one + " is";
      return [a ? a + " of " + plural(segments.length, "line segment") : "", b ? b + " of " + plural(dots.length, "point exposure") : ""].filter(Boolean).join(" and ") + (a + b === 1 ? " is" : " are");
    }
    // Is another exposure close to one that is below the threshold (within two widths of the focus, 2 w0)? Looked up
    // for the first forty weak exposures, among the exposures written around each (300 before and after) and the
    // first 2000 of the other kind: neighbours in a hatch follow each other.
    function closeToOthers() {
      var r2 = 4 * w0 * w0, tried = 0, k, j, s, o;
      function d2(px, py, pz, q) {                         // squared distance of a point to an exposure (a segment or a point)
        var a = q.a || q.at, b = q.b || q.at, ex = b[0] - a[0], ey = b[1] - a[1], ez = b[2] - a[2], el = ex * ex + ey * ey + ez * ez;
        var tt = el > 0 ? Math.max(0, Math.min(1, ((px - a[0]) * ex + (py - a[1]) * ey + (pz - a[2]) * ez) / el)) : 0;
        var ux = px - a[0] - tt * ex, uy = py - a[1] - tt * ey, uz = pz - a[2] - tt * ez;
        return ux * ux + uy * uy + uz * uz;
      }
      for (k = 0; k < segments.length && tried < 40; k++) {
        s = segments[k];
        if (s.state !== "under") continue;
        tried++;
        for (j = Math.max(0, k - 300); j < Math.min(segments.length, k + 300); j++) {
          o = segments[j];
          if (o.event === s.event) continue;               // the pieces of its own path
          if (d2((s.a[0] + s.b[0]) / 2, (s.a[1] + s.b[1]) / 2, (s.a[2] + s.b[2]) / 2, o) < r2 || d2(s.a[0], s.a[1], s.a[2], o) < r2 || d2(s.b[0], s.b[1], s.b[2], o) < r2) return true;
        }
        for (j = 0; j < Math.min(dots.length, 2000); j++) if (d2(dots[j].at[0], dots[j].at[1], dots[j].at[2], s) < r2) return true;
      }
      for (k = 0, tried = 0; k < dots.length && tried < 40; k++) {
        s = dots[k];
        if (s.state !== "under") continue;
        tried++;
        for (j = Math.max(0, k - 300); j < Math.min(dots.length, k + 300); j++) if (j !== k && d2(s.at[0], s.at[1], s.at[2], dots[j]) < r2) return true;
        for (j = 0; j < Math.min(segments.length, 2000); j++) if (d2(s.at[0], s.at[1], s.at[2], segments[j]) < r2) return true;
      }
      return false;
    }
    // with a calibration (section 5.4) the two limits are the user's own numbers, not the teaching values of the resist
    // (in the powers of the objective of this job: calibrationHere)
    var cal = calibrationHere(M), calTh = !!(cal && cal.threshold), calDmg = !!(cal && cal.damage), calLens = cal && cal.other ? " with this objective" : "";
    if (!nExp) find("note", null, "Nothing is exposed: the job writes no line and no point" + (off.n ? " with the laser on (every power is 0)." : "."),
      off.n ? "Give the lines a LaserPower above 0." : "A line needs at least two points followed by Write.", "nothing");
    if (noSpeed.n) find("error", noSpeed, plural(noSpeed.n, "path") + " without a scan speed" + where(noSpeed) + ": they cannot be written.", "Set ScanSpeed before the first Write.", "no-speed");
    if (over.n) {
      var of = over.first;
      find("error", over, countOf("over") + " above the damage limit of the model" + where(over) + ": " + fmt(of.power) + " % where the model counts the resist as damaged above about " +
        fmt(of.limit) + " %" + (of.speed ? " at " + fmt(of.speed, 0) + " µm/s" : " for an exposure of " + fmt(of.ms) + " ms") +
        (calDmg ? ". That limit is the one of your calibration (" + fmtPc(cal.damage) + calLens + " in place of the resist's teaching value of " + fmtPc(cal.resistDamage) + "), not a measurement of this simulator: a real resist boils at some power, " :
          ". That limit is a teaching value, not a measurement: a real resist boils at some power, ") +
        "with bubbles and micro-explosions that destroy the structure, but at which power depends on the resist, the machine and the speed.",
        "Lower LaserPower to about " + fmt(of.limit * 0.9, 0) + " %, a tenth below that limit of " + fmt(of.limit) + " %, to stay clear of it. To keep the dose, " + (of.speed ? "write more slowly: the dose goes with power² ÷ speed." : "expose longer: the dose goes with power² × time."), "over");
    }
    if (under.n) {
      var uf = under.first, all = under.n === nExp, need;
      // what would do: the threshold power at this exposure time, or the exposure time at this power
      var ufMw = uf.power / 100 * refMw, needPc = M.thresholdMw(uf.tau) / refMw * 100;
      var spare = kI * ufMw * ufMw - floorRate, needTau = spare > 0 ? burn / spare : Infinity;
      if (!isFinite(needPc)) need = "Give the exposure a time and a power.";
      else if (!isFinite(needTau)) need = "Raise LaserPower above " + fmt(needPc) + " %. Writing more slowly does not help here: below about " + fmt(floorPc) +
        " % this resist does not harden however long it is exposed, or however often the exposure is repeated (the inhibitor flows back faster than the light uses it up).";
      else if (uf.speed) { var needV = uf.speed * uf.tau / needTau; need = "Raise LaserPower above " + fmt(needPc) + " % at this speed, or write more slowly than " +
        fmt(needV, needV < 10 ? 2 : 0) + " µm/s at this power."; }
      else need = "Raise LaserPower above " + fmt(needPc) + " % or expose longer than " + fmt(needTau * 1000) + " ms.";
      // a point or a line; at 1.00 x the threshold the contour has no width yet, which is said as what it is
      var isPoint = uf.ms !== undefined, thing = isPoint ? "point" : "line", atTh = uf.ratio >= 0.995, close = adds && dense && closeToOthers();
      find(all && !dense ? "error" : "warning", under,
        countOf("under") + (atTh ? " at the threshold, not above it" : " below the threshold") + where(under) + (nExp === 1 ? ": it gets " : ": the first gets ") +
        fmt(uf.ratio) + " × the threshold dose" + (calTh ? " of your calibration (a single line hardens from " + fmtPc(cal.threshold) + " at " + fmt(cal.referenceSpeed, 0) + " µm/s" + calLens + ")" : "") +
        (atTh ? ". At the threshold a " + thing + " has no width yet, so nothing hardens: on its own it stays liquid and will wash away in the developer" : ". On its own such a " + thing + " stays liquid and will wash away in the developer") +
        (adds ? (close ? "; it hardens only where neighbours add enough net dose (here other exposures lie within " + fmtLen(2 * w0) + ": the developed view shows whether they harden together)." :
          all ? "." : "; it hardens only where neighbours add enough net dose.") :
          ". Separate " + thing + "s do not add up here: the resist forgets the light of a pass within about " + forget + " (MODEL.md, section 5.3)."), need, "under", atTh ? { atThreshold: true } : null);
    }
    // weak passes that fall on one place and harden together there (the net-dose rule over their windows)
    var together = new Tally(), worst = null, nTogether = 0;
    for (key in spots) {
      var sp = spots[key];
      if (sp.n < 2) continue;
      sp.peak = spotPeak(sp.w);
      if (sp.peak < 1) continue;
      nTogether += sp.n;
      for (i = 0; i < sp.lines.length; i++) together.add(sp.lines[i]);
      if (!worst || sp.peak > worst.peak) worst = sp;
    }
    together.n = nTogether;                                // where() reads the number of exposures
    if (worst) {
      var ww = worst.w, span = ww[ww.length - 3] + ww[ww.length - 2] - ww[0];
      find("warning", together, plural(together.n, one) + " below the threshold fall on the same place" + where(together) +
        (keep ? "" : ", all within " + (span < 1e-3 ? fmt(span * 1e6, 0) + " µs" : fmtTime(span))) + ". Each alone gets too little dose (the first " +
        fmt(worst.first) + " × the threshold dose), but together they reach " + fmt(worst.peak) + " × the net dose needed and harden there: " +
        (keep ? "in this model the resist keeps the net dose of every pass (the part of its light above the floor) and never forgets it (memory \"keep\", MODEL.md, section 5.3)." :
          fade ? "the resist keeps the net dose of every pass (the part of its light above the floor), and between exposures it fades with a memory time of " + fades +
            " (a teaching value, chosen inside the several hundred milliseconds of one measurement), so exposures that follow each other within a fraction of a second add up (MODEL.md, section 5.3)." :
          "the resist keeps a net dose and forgets it at the floor rate (all of the dose needed to harden in about " + forget + "), so exposures that follow each other that closely add up (MODEL.md, section 5.3)."),
        "To harden a spot, give it one exposure above the threshold rather than counting on repeated weak passes.", "together");
    }
    // Exposures in the glass. Three cases: everything (a warning); a thin start, at most a third of the exposures
    // and of the path and not led there by the z-drive, which is how a job is anchored (a quiet note); anything else
    // is a job that loses a large part of itself (a warning with its own title, the amount, the depth and the cause).
    // The cause is told as far as the job tells it (cause): the z-drive steps lead there ("z-drive"); ZOffset or
    // FindInterfaceAt put the start of the job that deep, and nothing lies deeper ("setting": what the script asks
    // for); the axes of the job are turned, so that its positive z leads into the glass ("turned"); else its z
    // values are negative ("direction"). Only the last is a guess about a z direction that does not fit the objective.
    var glassInfo = null, nAbove = 0;                     // nAbove: exposures that harden and are centred at or above the surface
    for (i = 0; i < segments.length; i++) if (segments[i].width > 0 && !segments[i].glass && !segments[i].sunk) nAbove++;
    for (i = 0; i < dots.length; i++) if (dots[i].width > 0 && !dots[i].glass && !dots[i].sunk) nAbove++;
    if (glass.n || sunk.n) {
      var gDepth = -glassLow, gN = glass.n, byDrive = gN > 0 && 2 * glassDrive >= gN, gTurned = 2 * glassTurned >= gN + sunk.n;
      var sunkAll = sunk.n > 0 && nAbove === 0;           // nothing that hardens is centred above the surface
      // every exposure in the glass (and, when nothing stands above them, every sunk one) is there by ZOffset or FindInterfaceAt alone
      var bySet = !byDrive && sinkBy !== null && glassSink === gN && (!sunkAll || sunkSet === sunk.n) && (gN > 0 || sunkAll);
      var gCauseIs = byDrive ? "z-drive" : bySet ? "setting" : gTurned ? "turned" : "direction";
      var axisSays = "x and z of this job are turned, see the note on InvertZAxis in the check of the script";
      var gCause = gCauseIs === "z-drive" ? "The z-drive steps of this job lead into the glass: here they move the focus towards the glass, not away from it. " +
          "Likely cause: the sign of AddZDrivePosition, or InvertZAxis, does not fit the objective chosen for this job (oil immersion or dip-in)." :
        gCauseIs === "setting" ? sinkBy + " puts the start of this job " + fmtLen(sinkMax) + " below the surface of the glass" + (gTurned ? " (" + axisSays + ")" : "") +
          (z1 > 1e-9 && z1 - z0 > 1e-9 ? ": of the " + fmtLen(z1 - z0) + " between its lowest and its highest line, " + fmtLen(z1) + " lie above the surface" : "") +
          ". A job that starts a little below the surface is anchored; what lies deeper than half the height of its line is lost." :
        gCauseIs === "turned" ? "Positive z leads into the glass in this job: " + axisSays + "." :
        "In this job z counts away from the glass, so negative z is inside the glass. " +
          "Likely cause: the z direction of this job (the sign of its z values or of ZOffset, or InvertZAxis) does not fit the objective chosen for it (oil immersion or dip-in).";
      var gHint = gCauseIs === "z-drive" ? "Turn the sign of the AddZDrivePosition steps, or choose the configuration the job was written for." :
        gCauseIs === "setting" ? "That is what the script asks for. To keep more of the part, bring " + sinkBy.replace(/ -?[\d.]+/g, "") + " closer to 0: a first layer at the surface, or a little below it, anchors the structure." :
        gCauseIs === "turned" ? "If the z values of this job count upwards from the glass, write InvertZAxis " + unturn + " at the top of the script (the header of the lessons does that), or change its InvertZAxis line. " +
          "If the job is written for the turned axes, heights are " + (Math.abs(turnedZ) > 0.5 ? "z values below " + turnedZ : "negative z") + " or negative z-drive steps there." :
        "Use positive z for everything above the first layer, or choose the configuration the job was written for. A first layer at z = 0, or a little below it, anchors the structure.";
      // the amount: the share of the written path (a post that is cut at the surface is two exposures, and its foot a short one), and
      // of the points; in words the number of exposures where it says the same as the path
      var gLenShare = length > 0 ? glassLen / length : 0, gDots = 0, byLen;
      for (i = 0; i < dots.length; i++) if (dots[i].glass) gDots++;
      var gShare = Math.max(gLenShare, dots.length ? gDots / dots.length : 0);
      byLen = glassLen > 0 && (nCut > 0 || Math.abs(gN / nExp - gLenShare) > 0.02);
      var gWhat = byLen ? share(gLenShare) + " of the written path, " + fmtLen(glassLen) + " of " + fmtLen(length) : gN + " of " + plural(nExp, one);
      // { n, of, share: exposures entirely in the glass; length, lengthShare: their path; depth; byDrive, bySetting: how many of them
      //   a z-drive step, or ZOffset and FindInterfaceAt, put there; setting, settingDepth; turned; cause; kind;
      //   sunk: exposures centred below the surface whose top still hardens in the resist, or null }
      glassInfo = { n: gN, of: nExp, share: gN / nExp, depth: gDepth, byDrive: glassDrive, kind: "start", length: glassLen, lengthShare: gLenShare,
        bySetting: glassSink, setting: gCauseIs === "setting" ? sinkBy : null, settingDepth: gCauseIs === "setting" ? sinkMax : 0, turned: gTurned, cause: gCauseIs,
        sunk: sunk.n ? { n: sunk.n, length: sunkLen, depth: sunkDeep, above: sunkAbove, all: sunkAll } : null };
      if (!gN) glassInfo.kind = sunkAll ? "sunk" : "none";
      else if (gN === nExp) {
        glassInfo.kind = "all";
        find("warning", glass, "Everything is written below the interface, inside the glass" + where(glass) + ", down to " + fmtLen(gDepth) + " below the surface: there is no resist there, nothing hardens. " + gCause, gHint, "all-in-glass");
      } else if (3 * gShare <= 1 + THIRD && !glassDrive) {
        find("note", glass, plural(gN, one) + where(glass) + " lie" + (gN === 1 ? "s" : "") + " entirely below the interface, inside the glass (the lowest " + fmtLen(gDepth) +
          " of the job): nothing hardens there. That is normal for the first layers of a job that starts a little below the surface so that the structure is anchored." +
          (gCauseIs === "setting" ? " Here " + sinkBy + " puts the start " + fmtLen(sinkMax) + " below the surface" + (gTurned ? " (" + axisSays + ")." : ".") : ""), "", "glass-start");
      } else {
        glassInfo.kind = 2 * gShare >= 1 ? "most" : "part";
        find("warning", glass, gWhat.charAt(0).toUpperCase() + gWhat.slice(1) + where(glass) + ", the lowest " + fmtLen(gDepth) + " of the job, " + (gN === 1 && !byLen ? "is" : "are") + " written into the glass: there is no resist there, nothing hardens. " + gCause,
          gHint, glassInfo.kind === "most" ? "most-in-glass" : "part-in-glass", 3 * gShare < 1 - THIRD ? { title: "A part of the job is in the glass" } : null);
      }
      // Nothing that hardens is centred above the surface: the lines that are left are centred in the glass, and only
      // their tops reach into the resist. Said once; a warning when the turned axes led there, else what the script asks for.
      if (sunkAll) find(gCauseIs === "turned" || gCauseIs === "z-drive" ? "warning" : "note", sunk,
        (gN ? "The " + plural(sunk.n, one) + " that " + (sunk.n === 1 ? "is" : "are") + " not lost in the glass " + (sunk.n === 1 ? "is" : "are") : nExp === 1 ? "The " + one + " is" : "Every " + one + " that hardens is") +
        " centred below the surface of the glass" + where(sunk) + ", up to " + fmtLen(sunkDeep) + " deep: only the top of " + (sunk.n === 1 ? "it" : "each") + " reaches into the resist, at most " + fmtLen(sunkAbove) +
        ", and only that part hardens. " + gCause, gHint, "sunk");
    }
    // Judged for each line alone, and only for lines that are not lost in the glass. The cause is told as far as the
    // job tells it: ZOffset (or FindInterfaceAt) put z = 0 of the line above the surface, the z-drive had moved the
    // focus up before it, or its own z value does.
    if (isFinite(lowest) && lowest > TOUCH) {
      var la = lowestAt || {}, raised = la.raised > 1e-6 ? la.raised : 0, driven = la.drive > 1e-6 ? la.drive : 0, ownGap;
      // The glass can lie at another z of the script than 0 (glassZ): a job for InvertZAxis 0 on dip-in may count down from
      // FindInterfaceAt 10. There the setting is no lift, and without it the line would lie in the glass: then it is not blamed.
      var glassZ = +((la.interfaceAt || 0) - (la.zOffset || 0)).toFixed(3);
      if (raised && !(lowest + (la.height || 0) - raised - driven > 0)) raised = 0;
      if (raised || Math.abs(glassZ) <= 0.5) glassZ = 0;
      ownGap = lowest - raised - driven;
      // the name of the setting: with the axes turned a negative ZOffset lifts a job, otherwise a positive one does
      var byOffset = raised > 0 && (la.turned ? la.zOffset < -1e-9 : la.zOffset > 1e-9), raisedBy = !raised ? "" : byOffset ? "ZOffset " + +la.zOffset.toFixed(3) : "FindInterfaceAt " + +la.interfaceAt.toFixed(3);
      var liftText = (raised ? raisedBy + " puts z = 0 of this job " + fmtLen(raised) + " above the surface of the glass (on this objective, " + obj.name + ", it moves the job away from the glass)" : "") +
        (driven ? (raised ? ", and the" : "The") + " z-drive (AddZDrivePosition) had moved the focus " + fmtLen(driven) + " away from the glass before this line was written" : "");
      var liftHint = [];
      if (raised) liftHint.push("set " + (byOffset ? "ZOffset" : "FindInterfaceAt") + " to 0 for this objective, or choose the configuration the job was written for");
      if (driven) liftHint.push("write the first layer before the first AddZDrivePosition step");
      if (liftHint.length && ownGap > TOUCH) liftHint.push("start the first layer at z = " + glassZ + " (the z value of the line lifts it as well)");
      find("warning", { lines: lowestLine == null ? [] : [lowestLine], at: lowestAt == null || lowestLine == null ? [] : [lowestAt] },
        "The lowest hardened line ends " + fmtLen(lowest) + " above the glass: taken alone it does not touch the substrate, and what does not touch is washed away." + (liftText ? " " + liftText + "." : ""),
        liftHint.length ? liftHint.map(function (h, k) { return (k ? h.charAt(0) : h.charAt(0).toUpperCase()) + h.slice(1); }).join(", and ") + "." :
          "Write the first layer at z = " + glassZ + (glassZ ? " (that is where this job has the surface of the glass: ZOffset and FindInterfaceAt say so)" : "") + ", or a few hundred nanometres into the substrate, so that the structure is anchored.", "not-anchored",
        liftText ? { cause: liftText + ".", raised: raised, driven: driven } : null);
    }
    if (outField.n) find("warning", outField, plural(outField.n, "point") + where(outField) + " lie" + (outField.n === 1 ? "s" : "") + " outside the writing field of the objective (" +
      obj.field + " µm across, the first " + fmt(outField.first) + " µm from the axis). Away from the axis the focus gets weaker and less sharp; the simulation does not show that.",
      "Keep galvo coordinates within ±" + obj.field / 2 + " µm of (0, 0), or move the stage and stitch.", "out-of-field");
    if (outPiezo.n) find("warning", outPiezo, plural(outPiezo.n, "point") + where(outPiezo) + " lie" + (outPiezo.n === 1 ? "s" : "") + " outside the range of the piezo stage (0 to " + range + " µm in x and y).",
      "In PiezoScanMode the origin is the corner of the piezo range: keep coordinates between 0 and " + range + " µm.", "out-of-piezo");
    if (tooHigh.n) find("warning", tooHigh, plural(tooHigh.n, "point") + where(tooHigh) + " lie" + (tooHigh.n === 1 ? "s" : "") + " higher than the " + range + " µm the piezo can travel in z.",
      "Taller structures need the microscope z-drive (AddZDrivePosition).", "too-high");
    if (beyondWd.n) find("warning", beyondWd, plural(beyondWd.n, "point") + where(beyondWd) + " lie" + (beyondWd.n === 1 ? "s" : "") + " beyond the working distance of the oil-immersion objective (about " + wd + " µm): the lens cannot focus that deep.",
      "Use dip-in writing for tall structures.", "beyond-wd");
    if (weak.n) find("note", weak, plural(weak.n, one) + where(weak) + " " + (weak.n === 1 ? "is" : "are") + " barely above the threshold (less than 1.12 × the threshold dose). In a real resist a line this thin is too weak to survive development.",
      "Go a little higher above the threshold for lines that have to stand alone.", "fragile");
    if (longDot.n) find("note", longDot, plural(longDot.n, "point exposure") + where(longDot) + " last" + (longDot.n === 1 ? "s" : "") + " so long (the first " + fmt(longDot.first) +
      " ms) that exposing longer changes almost nothing: after about " + fmt(floorTime * 1000) + " ms the inhibitor flows back as fast as the light uses it up, and the size of the voxel is set by the power alone.",
      "Change LaserPower to change the size of such a voxel.", "long-dot");
    if (speedFar.n) find("note", speedFar, "The scan speed" + where(speedFar) + " is more than ten times away from the " + fmt(vRef, 0) + " µm/s at which this resist's threshold is set (" + fmt(speedFar.first, 0) +
      " µm/s). The threshold power there (" + fmt(M.window(speedFar.first).threshold) + " %) comes from a simple law with a teaching value in it, not from a measurement: trust it less than near " + fmt(vRef, 0) + " µm/s.", "", "speed-far");
    if (piezoFast.n) find("note", piezoFast, "PiezoScanMode at " + fmt(piezoFast.first, 0) + " µm/s" + where(piezoFast) + ": the piezo moves the whole sample and is slow. Published jobs use 100 to 450 µm/s.", "", "piezo-fast");
    if (t > 86400) find("warning", null, "The job takes about " + fmtTime(t) + ".", "Coarser slicing and hatching, a faster scan speed or a lower-NA objective shorten a print.", "long-job");
    else if (t > 3600) find("note", null, "A long print: about " + fmtTime(t) + ".", "", "long-job");
    // the laser switched off inside a path (power 0): said once, as routine
    if (off.n) {
      var nStretch = off.n - offDots;
      find("note", off, (nStretch ? plural(nStretch, "stretch", "stretches") + " of the paths" + (offDots ? " and " + plural(offDots, "point") : "") : plural(offDots, "point")) +
        " with power 0" + where(off) + ": the laser is off there" + (offLength > 0 ? ", over " + fmtLen(offLength) + " of path" : "") +
        ". " + (off.n === 1 ? "That is a move, not an exposure: it counts" : "Those are moves, not exposures: they count") + " neither as written length nor as lines below the threshold.", "", "laser-off", { routine: true });
    }

    var mx = Math.max(2.5 * w0, 1.5 * maxWidth), mz = Math.max(2 * zR, maxHeight);
    var bz0 = z0 - mz, zspan = Math.max(z1 - z0, 1e-9);
    if (bz0 < Math.max(5, 0.25 * zspan)) bz0 = 0;      // the box reaches down to the substrate unless the print floats far above it
    var job = {
      segments: segments, dots: dots, timeline: timeline, duration: t, length: length,
      bounds: [[x0, y0, z0], [x1, y1, z1]], findings: findings,
      // not in the contract, but useful to the player and the page:
      writeTime: writeTime,
      // null, or (for a job whose InvertZAxis does not fit the objective) the number from which its x is counted back: x of the job = turnedX - x on the sample
      turnedX: turnedX,
      // where the rest of the clock goes (s): dark jumps between paths, moves with the laser off inside paths
      // (power 0), stage moves, z-drive moves, the interface finder, waiting
      times: { write: writeTime, jump: tJump, off: offTime, stage: tStage, zdrive: tZDrive, interface: tInterface, wait: tWait },
      // moves with the laser off (power 0): how many stretches of paths and points, their length (µm) and time (s)
      off: { n: off.n, points: offDots, length: offLength, time: offTime },
      // exposures entirely in the glass, or null: { n, of, share, depth (µm below the surface), byDrive, kind: "start" | "part" | "most" | "all" }
      glass: glassInfo,
      // These events are only the part of a larger job that the interpreter keeps (GWL.run: result.whole, which the events
      // carry too, or o.whole): its count of the whole job, or null. The report then says which numbers are those of the
      // part that is shown and which those of the whole job.
      whole: o.whole && typeof o.whole === "object" ? o.whole : events.whole && typeof events.whole === "object" ? events.whole : null,
      counts: { ok: nOk, under: nUnder, over: nOver },
      meanDose: nExp ? meanDose : 0, meanNet: nExp ? meanNet : 0, memory: M.memory, memoryTime: M.memoryTime,
      ratios: { min: nExp ? minRatio : 0, max: maxRatio },
      // the lower end of the lowest line (or voxel) that hardens and is not lost in the glass; null when there is none
      lowest: isFinite(lowest) ? lowest : null,
      fieldBox: [[x0 - mx, y0 - mx, bz0], [x1 + mx, y1 + mx, Math.max(z1 + mz, bz0 + 2 * mz)]],
      objective: M.objectiveKey || obj.name, resist: M.resistKey || res.name,
      // w0 and zR: the Gaussian approximation (drawing scales); fwhm and lEff: the diffraction focus
      optics: { w0: w0, zR: zR, halfAngle: op.halfAngle, na: op.na, n: op.n, focusModel: op.focusModel, fwhm: op.fwhm, lEff: op.lEff },
      model: M
    };
    Object.defineProperty(job, "_ops", { value: ops.subarray(0, nOps * OPS), enumerable: false });
    return job;
  }

  function powerAt(e, i, refMw) {
    if (Array.isArray(e.powerMw)) return num(e.powerMw[i], 0);
    if (typeof e.powerMw === "number") return e.powerMw;
    var p = Array.isArray(e.power) ? e.power[i] : e.power;
    return num(p, 0) / 100 * refMw;
  }

  // the packed exposures of a job; rebuilt when the job did not come straight from plan()
  function opsOf(job) {
    if (job._ops) return job._ops;
    var M = job.model || model({ objective: job.objective, resist: job.resist });
    var list = [], i, s;
    for (i = 0; i < (job.segments || []).length; i++) { s = job.segments[i]; list.push([s.t0, 0, s]); }
    for (i = 0; i < (job.dots || []).length; i++) { s = job.dots[i]; list.push([s.t0, 1, s]); }
    list.sort(function (p, q) { return p[0] - q[0]; });
    var ops = new Float64Array(list.length * OPS);
    for (i = 0; i < list.length; i++) {
      s = list[i][2]; var k = i * OPS;
      if (list[i][1]) {
        ops[k] = ops[k + 3] = s.at[0]; ops[k + 1] = ops[k + 4] = s.at[1]; ops[k + 2] = ops[k + 5] = s.at[2];
        ops[k + 8] = s.ratio; ops[k + 9] = KIND_DOT;
        ops[k + 12] = num(s.power, 0) / 100 * M.referencePowerMw;
        ops[k + 13] = s.exposure > 0 ? s.exposure / 1000 : Math.max(0, num(s.t1, 0) - num(s.t0, 0));
      } else {
        var dx = s.b[0] - s.a[0], dy = s.b[1] - s.a[1], dz = s.b[2] - s.a[2], L = Math.sqrt(dx * dx + dy * dy + dz * dz);
        ops[k] = s.a[0]; ops[k + 1] = s.a[1]; ops[k + 2] = s.a[2]; ops[k + 3] = s.b[0]; ops[k + 4] = s.b[1]; ops[k + 5] = s.b[2];
        ops[k + 8] = s.ratio / (dz !== 0 && L > 0 ? slopeFactor(M.slopeTable, Math.abs(dz) / L) : 1); ops[k + 9] = KIND_LINE;
        ops[k + 12] = num(s.power, 0) / 100 * M.referencePowerMw; ops[k + 13] = s.speed > 0 ? s.speed : 0;
      }
      ops[k + 6] = s.t0; ops[k + 7] = s.t1; ops[k + 10] = s.state === "over" ? 1 : 0; ops[k + 11] = s.ratio;
    }
    return ops;
  }

  /* ------------------------------------------------------------------------------ field --- */

  function gridFor(box, o) {
    var lx = Math.max(box[1][0] - box[0][0], 1e-6), ly = Math.max(box[1][1] - box[0][1], 1e-6), lz = Math.max(box[1][2] - box[0][2], 1e-6);
    if (o.cells) return [Math.max(2, o.cells[0] | 0), Math.max(2, o.cells[1] | 0), Math.max(2, o.cells[2] | 0)];
    var maxCells = pos(o.maxCells, 864000), zs = pos(o.zStretch, 1.5), side = Math.max(2, pos(o.maxSide, 160) | 0);
    function dims(h) {
      return [Math.min(side, Math.max(2, Math.round(lx / h) + 1)), Math.min(side, Math.max(2, Math.round(ly / h) + 1)), Math.min(side, Math.max(2, Math.round(lz / (h * zs)) + 1))];
    }
    // No side gets more than `side` samples. When the longer of x and y would, the cell grows for both, so that
    // the cells stay of one size sideways (a long thin job no longer gets cells stretched along its length).
    // Only z may still be stretched alone, for a job that is taller than `side` cells.
    var lo = Math.max(1e-4, Math.max(lx, ly) / (side - 1) * (1 - 1e-9)), hi = Math.max(lx, ly, lz, lo), d;
    for (var it = 0; it < 60; it++) {          // the smallest cell that fits the budget
      var mid = Math.sqrt(lo * hi);
      d = dims(mid);
      if (d[0] * d[1] * d[2] > maxCells) lo = mid; else hi = mid;
    }
    return dims(hi);
  }

  /**
   * The net dose on a grid (MODEL.md, sections 5.3 and 8): at every sample the highest net dose it has
   * reached so far, over the dose needed to harden (the burn dose); 1 or more means hardened.
   * opts = { box, cells: [nx, ny, nz] } or { box, maxCells }; also cut (0.01), substrateZ (0, or null),
   * zStretch (1.5), memory ("fade" | "recover" | "keep"; default that of the job's model).
   * data[i + nx * (j + ny * k)] is the value at x = box[0][0] + i * cell[0], y = ..., z = ...:
   * the first and the last sample lie on the box, exactly what Stage3D.isosurface expects.
   */
  function field(job, o) {
    o = o || {};
    var M = job.model || model({ objective: job.objective, resist: job.resist });
    var op = M.optics, tau0 = M.tau0;
    var memory = o.memory === "fade" || o.memory === "keep" || o.memory === "recover" ? o.memory : M.memory === "keep" || M.memory === "recover" ? M.memory : "fade";
    // fb: burn doses taken away per second by the inflow of inhibitor (the floor rate); rateK: the centre
    // rate of a focus of power P is rateK P² burn doses per second (section 5.3). Between exposures the
    // net dose fades by e^(-gap / memoryTime) ("fade"), falls at the floor rate ("recover") or stays
    // ("keep"). Without a floor nothing is forgotten: the net dose is the dose.
    var fb = M.floorRate > 0 ? 1 / M.floorTime : 0, rateK = M.dotK, memTime = M.memoryTime;
    var keep = memory === "keep" || !(fb > 0) || (memory === "fade" && !isFinite(memTime)), fade = !keep && memory === "fade", invMem = fade ? 1 / memTime : 0;
    // w0 and zR of the Gaussian approximation serve only as length scales for the steps below
    var w0 = op.gauss.w0, zR = op.gauss.zR;
    var src = o.box || job.fieldBox || job.bounds;
    var box = [[src[0][0], src[0][1], src[0][2]], [src[1][0], src[1][1], src[1][2]]];
    for (var ax = 0; ax < 3; ax++) if (!(box[1][ax] - box[0][ax] > 1e-6)) { box[0][ax] -= 0.5; box[1][ax] += 0.5; }
    var dims = gridFor(box, o), nx = dims[0], ny = dims[1], nz = dims[2], nxy = nx * ny;
    var gx0 = box[0][0], gy0 = box[0][1], gz0 = box[0][2];
    var dx = (box[1][0] - gx0) / (nx - 1), dy = (box[1][1] - gy0) / (ny - 1), dz = (box[1][2] - gz0) / (nz - 1);
    var nCells = nx * ny * nz, data = new Float32Array(nCells), overMask = null;
    // The state of the resist at every sample (section 5.3): X the net dose now (burn doses; double
    // precision, so that a pass added in hundreds of slices sums to what it gives at once), tLast the
    // job time (s) X refers to, lastOp the exposure that touched it last (number + 1). With memory
    // "keep" (or without a floor) nothing is forgotten and the peak is the net dose itself: X alone is enough.
    var X = new Float64Array(nCells), tLast = keep ? null : new Float64Array(nCells), lastOp = keep ? null : new Int32Array(nCells);
    if (!keep) tLast.fill(-Infinity);
    // For rows of resting exposures (climbing and short lines) the highest rate of the line at a sample
    // is the same for every exposure of the row: kept per sample with the exposure it belongs to, made
    // at the first row (rowMark: exposure number + 1). Allocated when a job has such rows.
    var rowRate = null, rowMark = null;
    var cut = pos(o.cut, 0.01);
    var subZ = o.substrateZ === null ? -Infinity : num(o.substrateZ, 0);
    var kMin = subZ === -Infinity ? 0 : Math.max(0, Math.ceil((subZ - gz0) / dz - 1e-9));   // layers below are glass
    var ops = opsOf(job), nOps = ops.length / OPS;
    var cur = 0, frac = 0, touched = false;
    // A run: exposures that follow each other without a stop, each starting where and when the one
    // before ended (the segments of one path). runStart: the start time of the run of each exposure.
    var runStart = new Float64Array(nOps);
    for (var rn = 0; rn < nOps; rn++) {
      var rk = rn * OPS, pk = rk - OPS;
      runStart[rn] = rn > 0 && ops[rk + 9] === KIND_LINE && ops[pk + 9] === KIND_LINE && Math.abs(ops[rk + 6] - ops[pk + 7]) <= 1e-12 * (1 + ops[rk + 6]) &&
        Math.abs(ops[rk] - ops[pk + 3]) + Math.abs(ops[rk + 1] - ops[pk + 4]) + Math.abs(ops[rk + 2] - ops[pk + 5]) < 1e-9 ? runStart[rn - 1] : ops[rk + 6];
    }
    // the exposure being added (set by addPart): its number + 1, the start of its run, its centre rate
    // (burn doses per second), and for a row of resting exposures (a line that is not level) its start
    // point, unit direction, speed, start time and the length of the window of its centre
    var opId = 0, opRun = 0, opAc = 0, opAx = 0, opAy = 0, opAz = 0, opEx = 0, opEy = 0, opEz = 0, opV = 1, opT0 = 0, opTauE = 0, dotStart = 0, opIN = 1;
    // 1 / aspect² of the focus (length over width of P at half its height), for the peak rate along a line
    var aspect = op.fwhm.squared.axial / op.fwhm.squared.lateral, opIA2 = 1 / (aspect * aspect);

    // One window of light at the sample c: the dose dD (burn doses) arrives at the constant rate a
    // (burn doses per second), so it lasts dD / a, from the time start on. tc: within one run, a window
    // that begins less than tc after the last one at this sample follows on without a pause (the
    // corner rule of section 5.3). Before the window the net dose fades (e^(-gap / memoryTime), "fade") or
    // falls at the floor rate ("recover"); during it it changes at the rate a - floor rate, never below 0.
    function hit(c, dD, a, start, tc) {
      var dt = dD / a, x;
      if (keep) { x = dD - fb * dt; if (x > 0) { X[c] += x; data[c] = X[c]; } return; }
      x = X[c];
      // light at or below the floor rate adds nothing. With "recover" it slows the forgetting (the net dose
      // falls at the floor rate minus the light); with "fade" such a window counts as darkness, so weak light
      // never takes a net dose away faster than darkness does (section 5.3)
      if (a <= fb && (fade || x === 0)) return;
      var tl = tLast[c], ta;
      if (lastOp[c] === opId) ta = tl;                     // the same exposure: its parts follow on
      else {
        ta = start > tl ? start : tl;                      // windows of one sample never overlap
        if (tl > opRun && ta - tl < tc) ta = tl;
      }
      if (ta > tl && x > 0) {
        if (fade) x *= Math.exp((tl - ta) * invMem);
        else { x -= fb * (ta - tl); if (x < 0) x = 0; }
      }
      x += dD - fb * dt;
      if (x < 0) x = 0;
      X[c] = x; tLast[c] = ta + dt; lastOp[c] = opId;
      if (x > data[c]) data[c] = x;
    }
    var pieceLen = 48 * Math.max(dx, dy, dz);     // the longest stretch added between two looks at the clock

    // The tables of the focus (section 2) and rows of them at one height: rowL, rowP hold Lt and P at
    // r^ = (i - 1) h (index 0 mirrors index 2), rowE the outer envelope of P (the largest P at that
    // distance or further out), rowW 2 / w_x for the ends of a line (below).
    // The rows at one height and level are the same for every pass that asks for them (the layers of
    // the lines of one plane, the steps of posts at the same heights), so they are remembered in
    // ROW_SLOTS slots, found by a hash of the exact key (height, level, kind); a slot that is asked for
    // another key is filled again. The rows are a pure function of the key: remembering them changes no
    // number. Kinds: ROW_LINE (stampLine: L, P, E and W), ROW_STEP (a step of a line in stampDot: P,
    // and L only to find how far out the line reaches), ROW_POINT (a point exposure: P).
    var tab = op._tab, T = tab.T, TN = T.N, th = T.h, ks = tab.ks, kz = tab.kz, lEff = op.lEff;
    var ROW_LINE = 0, ROW_STEP = 1, ROW_POINT = 2, ROW_SLOTS = 1024, rowSlots = new Array(ROW_SLOTS);
    var hashF = new Float64Array(2), hashI = new Int32Array(hashF.buffer);
    var rowL, rowP, rowE, rowW, rowSet = null;
    // the radial outer envelope of P at the scaled place (r^, z^): bilinear in the table of envelopes
    function envAt(rh, zh) {
      var x = rh / th, y = zh / th, i = x | 0, j = y | 0;
      if (i >= TN - 1 || j >= TN - 1) return 0;
      var fx = x - i, fy = y - j, b = j * TN + i, E = T.Pout;
      return (E[b] + (E[b + 1] - E[b]) * fx) * (1 - fy) + (E[b + TN] + (E[b + TN + 1] - E[b + TN]) * fx) * fy;
    }
    var wMax = 2 * (op.tableExtent.r + op.tableExtent.z);
    // The rows at the scaled height zh out to where level is reached (ROW_LINE and ROW_STEP: Lt,
    // ROW_POINT: P), from the slot of their key or filled now. Sets rowL ... rowW and rowSet (rowSet.wTop:
    // the widest w_x of the rows once stampLine has worked it out, else -1). Returns the last grid index
    // i (r^ = i h) at which level is reached, or -1 if nowhere.
    function rowsAt(zh, level, kind) {
      hashF[0] = zh; hashF[1] = level;
      var h = (Math.imul(hashI[0] ^ hashI[1], 0x9E3779B1) ^ Math.imul(hashI[2] ^ hashI[3], 0x85EBCA6B) ^ Math.imul(kind + 1, 0x27D4EB2D)) >>> 0;
      h = (h ^ (h >>> 15)) & (ROW_SLOTS - 1);
      var set = rowSlots[h];
      if (!set) set = rowSlots[h] = { L: new Float64Array(TN + 8), P: new Float64Array(TN + 8), E: null, W: null, zh: NaN, level: NaN, kind: -1, last: -1, wTop: -1, dark: -1, darkAt: 0 };
      if (set.zh !== zh || set.level !== level || set.kind !== kind) {
        if (kind === ROW_LINE && !set.E) { set.E = new Float64Array(TN + 8); set.W = new Float64Array(TN + 8); }
        set.zh = zh; set.level = level; set.kind = kind; set.wTop = -1; set.dark = -1;
        rowL = set.L; rowP = set.P; rowE = set.E; rowW = set.W;
        set.last = fillRows(zh, level, kind);
      }
      rowSet = set; rowL = set.L; rowP = set.P; rowE = set.E; rowW = set.W;
      return set.last;
    }
    function fillRows(zh, level, kind) {
      var y = zh / th, j = y | 0;
      if (j > TN - 3) return -1;
      var fy = y - j, jm = j ? j - 1 : 1, r0 = jm * TN, r1 = j * TN, r2 = r1 + TN, r3 = r2 + TN;
      var point = kind === ROW_POINT, full = kind === ROW_LINE;
      // a bound from the outer envelopes of the four table rows (Catmull-Rom can overshoot by 12.5 %)
      var env = point ? T.Pout : T.Lout, lim = 0.85 * level, iMax = -1;
      for (var rr = 0; rr < 4; rr++) {
        var base = rr === 0 ? r0 : rr === 1 ? r1 : rr === 2 ? r2 : r3;
        if (env[base] < lim) continue;
        var lo = 0, hi = TN - 1;
        while (lo < hi) { var mid = (lo + hi + 1) >> 1; if (env[base + mid] >= lim) lo = mid; else hi = mid - 1; }
        if (lo > iMax) iMax = lo;
      }
      if (iMax < 0) return -1;
      var top = Math.min(iMax + 4, TN - 3), i, v;
      for (i = 0; i <= top; i++) {
        v = catmull(T.P[r0 + i], T.P[r1 + i], T.P[r2 + i], T.P[r3 + i], fy);
        rowP[i + 1] = v < 0 ? 0 : v;
      }
      if (full) for (i = 0; i <= top; i++) {
        v = catmull(T.L[r0 + i], T.L[r1 + i], T.L[r2 + i], T.L[r3 + i], fy);
        rowL[i + 1] = v < 0 ? 0 : v;
      }
      for (i = top + 1; i <= iMax + 6 && i + 1 < rowP.length; i++) { rowP[i + 1] = 0; if (full) rowL[i + 1] = 0; }
      rowP[0] = rowP[2]; if (full) rowL[0] = rowL[2];
      var last = -1;
      for (i = Math.min(iMax, top); i >= 0; i--) {
        // a step of a line reads only P; its reach is that of Lt, worked out here where needed
        v = point ? rowP[i + 1] : full ? rowL[i + 1] : catmull(T.L[r0 + i], T.L[r1 + i], T.L[r2 + i], T.L[r3 + i], fy);
        if (v >= level) { last = i; break; }
      }
      if (last < 0 || !full) return last;
      // the outer envelope of P beyond the rows: the larger of the two nearest table rows
      var tail = top + 1 <= TN - 1 ? Math.max(T.Pout[r1 + top + 1], T.Pout[r2 + top + 1]) : 0;
      rowE[top + 2] = rowE[top + 3] = tail;
      for (i = top; i >= 0; i--) { if (rowP[i + 1] > tail) tail = rowP[i + 1]; rowE[i + 1] = tail; }
      return last;
    }

    // A stretch [u0, u1] of a level line through (ax, ay) at height zs, direction (ex, ey), with the
    // peak ratio q of the whole line. At the distance d from the line and the height z above it the
    // whole line gives q Lt(d, z) (section 2). Along the track the profile at (d, z) is replaced by the
    // Gaussian with the same peak and the same integral, of width w_x = (2 / sqrt(pi)) lEff Lt / Pe,
    // Pe the outer envelope of P at d (the largest rate the cell sees while the focus passes; P itself
    // is zero on the dark rings). So the stretch gives
    //   q Lt(d, z) (erf(2 (u1 - u) / w_x) - erf(2 (u0 - u) / w_x)) / 2:
    // exact for a long line away from its ends; stretches of one line add up exactly to the whole
    // line (the same w_x at a cell for every stretch), so playing a print in slices changes nothing.
    // In time (section 5.3) the whole line gives the cell a window of the length tc = tau Lt / Pe at
    // the rate opAc Pe, centred on the moment the focus passes it (tA + u / v); a stretch takes the
    // part of that window that matches its share of the dose, so the stretches of one pass tile it.
    // q: the ratio of the whole line (for the cut-off); tau: its exposure time lEff / v.
    function stampLine(ax, ay, zs, ex, ey, u0, u1, q, tau, tA, v) {
      if (!(q > cut) || !(u1 > u0)) return;
      var level = cut / q, zreach = op.axisReach(level, false);
      var kA = Math.max(kMin, Math.ceil((zs - zreach - gz0) / dz)), kB = Math.min(nz - 1, Math.floor((zs + zreach - gz0) / dz));
      if (kA > kB) return;
      var bxA = ax + u0 * ex, bxB = ax + u1 * ex, byA = ay + u0 * ey, byB = ay + u1 * ey;
      var xlo = Math.min(bxA, bxB), xhi = Math.max(bxA, bxB), ylo = Math.min(byA, byB), yhi = Math.max(byA, byB);
      var du = ex * dx, dd = -ey * dx, halfD = opAc * tau / 2, invV = 1 / v, toIdx = ks / th;
      for (var k = kA; k <= kB; k++) {
        var zh = Math.abs(gz0 + k * dz - zs) * kz, iR = rowsAt(zh, level, ROW_LINE);
        if (iR < 0) continue;
        // R: where the dose of the whole line falls below the cut-off, sideways. Ra: the margin beyond
        // the two ends of this stretch, 2 times the widest w_x, where the error function (its table ends
        // at 4) is exactly 1: stretches then tile the line exactly.
        var R = (iR + 1) * th / ks, wTop = rowSet.wTop;
        if (wTop < 0) {
          wTop = 0;
          for (var g = 0; g <= iR + 2; g++) {
            var Lg = rowL[g + 1], wg = Lg > 0 && rowE[g + 1] > 0 ? 2 / SQRT_PI * lEff * Lg / rowE[g + 1] : wMax;
            if (wg > wMax) wg = wMax;
            rowW[g + 1] = 2 / wg;
            if (g <= iR + 1 && wg > wTop) wTop = wg;
          }
          rowSet.wTop = wTop;
        }
        var Ra = 2 * wTop;
        var jA = Math.max(0, Math.ceil((ylo - Ra - gy0) / dy)), jB = Math.min(ny - 1, Math.floor((yhi + Ra - gy0) / dy));
        var iA = Math.max(0, Math.ceil((xlo - Ra - gx0) / dx)), iB = Math.min(nx - 1, Math.floor((xhi + Ra - gx0) / dx));
        if (jA > jB || iA > iB) continue;
        for (var j = jA; j <= jB; j++) {
          var py = gy0 + j * dy - ay, px0 = gx0 - ax;
          var uB = px0 * ex + py * ey, dB = -px0 * ey + py * ex;      // u and d at i = 0
          var lo = iA, hi = iB, a, b, m;
          if (dd > 1e-12 || dd < -1e-12) {
            a = (-R - dB) / dd; b = (R - dB) / dd; if (a > b) { m = a; a = b; b = m; }
            if (a > lo) lo = Math.ceil(a); if (b < hi) hi = Math.floor(b);
          } else if (dB > R || dB < -R) continue;
          if (du > 1e-12 || du < -1e-12) {
            a = (u0 - Ra - uB) / du; b = (u1 + Ra - uB) / du; if (a > b) { m = a; a = b; b = m; }
            if (a > lo) lo = Math.ceil(a); if (b < hi) hi = Math.floor(b);
          } else if (uB < u0 - Ra || uB > u1 + Ra) continue;
          if (lo > hi) continue;
          var row = nx * (j + ny * k);
          for (var i = lo; i <= hi; i++) {
            var u = uB + i * du, d = dB + i * dd, xr = (d < 0 ? -d : d) * toIdx, ii = xr | 0, fx = xr - ii;
            var lt = catmull(rowL[ii], rowL[ii + 1], rowL[ii + 2], rowL[ii + 3], fx);
            if (!(lt >= level)) continue;                     // the cut-off of the whole line
            var ew = rowW[ii + 1] + (rowW[ii + 2] - rowW[ii + 1]) * fx;
            var e1 = (u1 - u) * ew, e0 = (u0 - u) * ew;
            var E0 = e0 >= ERF_X ? 1 : e0 <= -ERF_X ? -1 : erf(e0), br = (e1 >= ERF_X ? 1 : e1 <= -ERF_X ? -1 : erf(e1)) - E0;
            if (!(br > 0)) continue;
            var pe = rowE[ii + 1] + (rowE[ii + 2] - rowE[ii + 1]) * fx;
            if (!(pe > 0)) continue;
            var tc = tau * lt / pe;
            hit(row + i, halfD * br * lt, opAc * pe, tA + u * invV + tc * E0 / 2, tc);
          }
          touched = true;
        }
      }
    }

    // One exposure at rest for the time dur: dose = opAc P(r, z) dur, at the rate opAc P(r, z).
    // The stamp may be a part of something larger: a slice of the time of a point exposure, or one
    // step of a steep line or of a curve. Where it is cut off is decided by that whole thing, so
    // that the parts together are cut where the whole would be: ref is the peak ratio of the whole
    // point exposure (asLine false: cut where ref P falls below the cut-off) or of the line the step
    // belongs to (asLine true: where ref Lt falls below it).
    // In time (section 5.3): a point exposure's window starts at dotStart. A step of a line gives the
    // cell a window at the peak rate the line gives it (opAc times the envelope of P at the cell's
    // offset from the closest point of the line, or the step's own rate if that is larger); the first
    // step that reaches a cell places it half the window of the line's centre before the focus passes
    // that closest point, and later steps of the same line follow on.
    function stampDot(x, y, zs, dur, ref, asLine) {
      if (!(ref > cut) || !(dur > 0) || !(opAc > 0)) return;
      var level = cut / ref, zreach = op.axisReach(level, !asLine), toIdx = ks / th;
      var kA = Math.max(kMin, Math.ceil((zs - zreach - gz0) / dz)), kB = Math.min(nz - 1, Math.floor((zs + zreach - gz0) / dz));
      // (what the loop over the samples reads at every one of them, as constants of this stamp: it is the busiest loop of
      // steep and curved lines)
      var Ac = opAc, id = opId, Ax = opAx, Ay = opAy, Az = opAz, Ex = opEx, Ey = opEy, Ez = opEz, IA2 = opIA2, IN = opIN, V = opV, tauE = opTauE, first = opT0, half = opTauE / 2;
      var mark = rowMark, rate = rowRate, xs = X, ds = data, tls = tLast, los = lastOp, run = opRun, all = keep, fades = fade, floor = fb, inv = invMem, faint = 0.999999 * fb / opAc;
      for (var k = kA; k <= kB; k++) {
        var zh = Math.abs(gz0 + k * dz - zs) * kz, iR = rowsAt(zh, level, asLine ? ROW_STEP : ROW_POINT), P = rowP;
        if (iR < 0) continue;
        var R = (iR + 1) * th / ks, R2 = R * R;
        // Under "fade" light at or below the floor rate is darkness. Beyond the radius sqrt(dark2) the step itself is that
        // dark at this height: every sample of its row is below 0.85 of the floor (Catmull-Rom can overshoot by 12.5 %).
        // A sample out there whose highest rate along the whole line is dark as well gets nothing: no need to work out its v.
        var dark2 = Infinity;
        if (asLine && fades) {
          var set = rowSet;
          if (set.dark !== faint) {
            var g = iR + 3;
            while (g >= 0 && !(P[g + 1] > 0.85 * faint)) g--;
            set.dark = faint; set.darkAt = g + 3;
          }
          dark2 = set.darkAt * th / ks; dark2 *= dark2;
        }
        var jA = Math.max(0, Math.ceil((y - R - gy0) / dy)), jB = Math.min(ny - 1, Math.floor((y + R - gy0) / dy));
        for (var j = jA; j <= jB; j++) {
          var py = gy0 + j * dy - y, rem = R2 - py * py;
          if (rem < 0) continue;
          var hw = Math.sqrt(rem);
          var iA = Math.max(0, Math.ceil((x - hw - gx0) / dx)), iB = Math.min(nx - 1, Math.floor((x + hw - gx0) / dx));
          var row = nx * (j + ny * k), cz = gz0 + k * dz - Az, cy = gy0 + j * dy - Ay;
          for (var i = iA; i <= iB; i++) {
            var px = gx0 + i * dx - x, r2 = px * px + py * py;
            if (r2 > dark2 && mark[row + i] === id && rate[row + i] <= faint) continue;
            var xr = Math.sqrt(r2) * toIdx, ii = xr | 0, fx = xr - ii;
            var v = catmull(P[ii], P[ii + 1], P[ii + 2], P[ii + 3], fx);
            if (!(v > 0)) continue;
            if (!asLine) {
              if (!(v >= level)) continue;                    // the cut-off of the whole exposure
              hit(row + i, Ac * v * dur, Ac * v, dotStart, 0);
              continue;
            }
            // the peak rate along the line: the larger of the envelope of P at the closest point and at the
            // point closest in a metric where the focus is round (z shrunk by its aspect, section 5.3)
            var c = row + i, wx = gx0 + i * dx - Ax, sAn = (wx * Ex + cy * Ey + cz * Ez * IA2) * IN, pe;
            if (mark[c] === id) pe = rate[c];
            else {
              var sAl = wx * Ex + cy * Ey + cz * Ez, ox = wx - sAl * Ex, oy = cy - sAl * Ey, oz = cz - sAl * Ez;
              pe = envAt(Math.sqrt(ox * ox + oy * oy) * ks, (oz < 0 ? -oz : oz) * kz);
              ox = wx - sAn * Ex; oy = cy - sAn * Ey; oz = cz - sAn * Ez;
              var pa = envAt(Math.sqrt(ox * ox + oy * oy) * ks, (oz < 0 ? -oz : oz) * kz);
              rate[c] = pa > pe ? pa : pe; pe = rate[c];  // read back, so that every exposure uses the same value
              mark[c] = id;
            }
            // (the same as hit(c, dose, rate, start, tauE), written out here: the call is what takes the time)
            var a = Ac * (pe > v ? pe : v), dD = Ac * v * dur, dt = dD / a, net;
            if (all) { net = dD - floor * dt; if (net > 0) { xs[c] += net; ds[c] = xs[c]; } continue; }
            if (fades && a <= floor) continue;
            net = xs[c];
            if (a <= floor && net === 0) continue;
            var tl = tls[c], ta;
            if (los[c] === id) ta = tl;
            else {
              ta = first + sAn / V - half;
              if (!(ta > tl) || tl > run && ta - tl < tauE) ta = tl;
            }
            if (ta > tl && net > 0) {
              if (fades) net *= Math.exp((tl - ta) * inv);
              else { net -= floor * (ta - tl); if (net < 0) net = 0; }
            }
            net += dD - floor * dt;
            if (net < 0) net = 0;
            xs[c] = net; tls[c] = ta + dt; los[c] = id;
            if (net > ds[c]) ds[c] = net;
          }
          if (iA <= iB) touched = true;
        }
      }
    }

    // the part [f0, f1] of exposure number n
    function addPart(n, f0, f1) {
      var k = n * OPS, q = ops[k + 8], t0 = ops[k + 6], t1 = ops[k + 7], P = ops[k + 12];
      opId = n + 1; opRun = runStart[n];
      if (ops[k + 9] === KIND_DOT) {
        var T = ops[k + 13];
        opAc = P > 0 ? rateK * P * P : T > 0 ? q * (1 + fb * T) / T : 0;
        opAx = ops[k]; opAy = ops[k + 1]; opAz = ops[k + 2];
        dotStart = t0 + f0 * T;
        stampDot(ops[k], ops[k + 1], ops[k + 2], (f1 - f0) * T, q, false);
        return;
      }
      var ax = ops[k], ay = ops[k + 1], az = ops[k + 2], ddx = ops[k + 3] - ax, ddy = ops[k + 4] - ay, ddz = ops[k + 5] - az;
      var Lh = Math.sqrt(ddx * ddx + ddy * ddy), L = Math.sqrt(Lh * Lh + ddz * ddz);
      if (!(L > 0)) return;
      var level = ddz === 0;
      var V = ops[k + 13] > 0 ? ops[k + 13] : t1 > t0 ? L / (t1 - t0) : 0;
      if (!(V > 0)) return;
      // the centre rate; for a job without the power of its lines, from the ratio of the level line
      opAc = P > 0 ? rateK * P * P : q * (1 + fb * tau0 / V) * V / tau0;
      // a level line: the line profile with error-function ends (stampLine), whatever its length
      if (level && Lh >= 0.5 * w0) { stampLine(ax, ay, az, ddx / Lh, ddy / Lh, f0 * Lh, f1 * Lh, q, tau0 / V, t0, V); return; }
      // A climbing line has no such form. Its steps are fixed fractions of the whole segment, so that
      // adding it in parts (while the print is played) gives exactly what adding it at once gives.
      // (w0 and zR: the Gaussian approximation's lengths, used here only as step sizes.)
      var N = level ? 1 : Math.max(1, Math.ceil(Math.abs(ddz) / (0.1 * zR))), m, m0, m1, fa, fm;
      if (level || Lh / N < 2 * w0) {
        // Steep, shallow with stairs shorter than 2 w0, or a very short piece of a curve: a row of
        // resting exposures with the true profile of the focus, each lasting as long
        // as the focus needs for its part of the path. Steps of at most 0.5 w0 sideways and 0.4 zR
        // in height, with two exposures per step (the two points of Gauss's rule); one is enough
        // for a step shorter than half of that.
        N = Math.max(1, Math.ceil(Math.abs(ddz) / (0.4 * zR)), Math.ceil(Lh / (0.5 * w0)));
        var two = Lh / N > 0.25 * w0 || Math.abs(ddz) / N > 0.2 * zR, per = two ? 2 : 1;
        var peak = ops[k + 11] > 0 ? ops[k + 11] : q, g, lo, hi, part;
        opAx = ax; opAy = ay; opAz = az; opEx = ddx / L; opEy = ddy / L; opEz = ddz / L; opV = V; opT0 = t0;
        if (!rowRate) { rowRate = new Float32Array(nCells); rowMark = new Int32Array(nCells); }
        opIN = 1 / (opEx * opEx + opEy * opEy + opEz * opEz * opIA2);
        opTauE = tau0 / V * (level ? 1 : slopeFactor(M.slopeTable, Math.abs(ddz) / L));
        m0 = Math.floor(f0 * N + 1e-9); m1 = Math.ceil(f1 * N - 1e-9);
        for (m = m0; m < m1; m++) for (g = 0; g < per; g++) {
          lo = (m + g / per) / N; hi = (m + (g + 1) / per) / N;
          part = Math.min(f1, hi) - Math.max(f0, lo);
          if (!(part > 0)) continue;
          fm = (m + 0.5 + (two ? (g ? GAUSS2 : -GAUSS2) : 0)) / N;
          stampDot(ax + ddx * fm, ay + ddy * fm, az + ddz * fm, L * part / V, peak, true);
        }
      } else {
        // Gently sloping (stairs of at least 2 w0, slopes below about 5 degrees): a staircase of level
        // lines, each 0.1 zR high and written at the height of its middle. The same light falls on a
        // shorter level path, hence q L / Lh. (Short stairs go to the row above: the error-function
        // ends of many short level pieces would replace the profile along the track by a Gaussian.)
        var ex = ddx / Lh, ey = ddy / Lh, qh = q * L / Lh, Vh = V * Lh / L, fe;
        m0 = Math.floor(f0 * N + 1e-9); m1 = Math.ceil(f1 * N - 1e-9);
        for (m = m0; m < m1; m++) {
          fa = Math.max(f0, m / N); fe = Math.min(f1, (m + 1) / N); fm = (m + 0.5) / N;
          if (fe > fa) stampLine(ax, ay, az + ddz * fm, ex, ey, fa * Lh, fe * Lh, qh, tau0 / Vh, t0, Vh);
        }
      }
    }

    // where an over-exposed pass hardens the resist, the polymer is damaged: mark those cells
    function markOver(n) {
      var k = n * OPS, ratio = ops[k + 11];
      if (!(ratio > 1)) return;
      if (!overMask) overMask = new Uint8Array(data.length);
      var dot = ops[k + 9] === KIND_DOT;
      var ax = ops[k], ay = ops[k + 1], az = ops[k + 2], ddx = ops[k + 3] - ax, ddy = ops[k + 4] - ay, ddz = ops[k + 5] - az;
      var L = Math.sqrt(ddx * ddx + ddy * ddy + ddz * ddz);
      // what the pass hardens by itself: the contour of its net dose, as segment.width and height give it
      // (a dot: P >= 1 / ratio, the same for the dose and the net dose; a line: lineSize with its q)
      var V = ops[k + 13] > 0 ? ops[k + 13] : ops[k + 7] > ops[k + 6] ? L / (ops[k + 7] - ops[k + 6]) : 0;
      var qLine = !dot && V > 0 ? fb * tau0 / V * (ddz !== 0 && L > 0 ? slopeFactor(M.slopeTable, Math.abs(ddz) / L) : 1) : 0;
      var size = dot ? op.voxel(ratio) : op.lineSize(ratio, qLine), rw = size.width / 2, rh = (dot ? size.length : size.height) / 2;
      var steps = Math.max(1, Math.ceil(L / (0.5 * Math.min(dx, dy, dz))));
      for (var m = 0; m <= steps; m++) {
        var f = m / steps, cx = ax + ddx * f, cy = ay + ddy * f, cz = az + ddz * f;
        var kA = Math.max(kMin, Math.ceil((cz - rh - gz0) / dz)), kB = Math.min(nz - 1, Math.floor((cz + rh - gz0) / dz));
        var jA = Math.max(0, Math.ceil((cy - rw - gy0) / dy)), jB = Math.min(ny - 1, Math.floor((cy + rw - gy0) / dy));
        var iA = Math.max(0, Math.ceil((cx - rw - gx0) / dx)), iB = Math.min(nx - 1, Math.floor((cx + rw - gx0) / dx));
        for (var kk = kA; kk <= kB; kk++) {
          var qz = (gz0 + kk * dz - cz) / rh; qz *= qz;
          for (var j = jA; j <= jB; j++) {
            var qy = (gy0 + j * dy - cy) / rw; qy = qz + qy * qy;
            if (qy > 1) continue;
            for (var i = iA; i <= iB; i++) {
              var qx = (gx0 + i * dx - cx) / rw;
              if (qy + qx * qx <= 1) overMask[i + nx * (j + ny * kk)] = 1;
            }
          }
        }
      }
    }

    var f = {
      data: data, dims: dims, box: box, cell: [dx, dy, dz],
      over: null,                      // Uint8Array once an over-exposed pass has been added
      time: 0,                         // all exposure up to this job time is in
      cut: cut, substrateZ: subZ === -Infinity ? null : subZ, firstLayer: kMin, memory: memory, memoryTime: M.memoryTime,
      exposures: nOps,
      /** add all exposure up to job time t; stops after budgetMs and says so with done: false */
      addUntil: function (t, budgetMs) {
        var deadline = budgetMs > 0 ? clock() + budgetMs : Infinity;
        touched = false;
        if (typeof t !== "number" || t !== t) t = Infinity;
        var done = true;
        while (cur < nOps) {
          var k = cur * OPS, t0 = ops[k + 6], t1 = ops[k + 7];
          if (t0 >= t && !(t1 <= t0 && t0 <= t)) break;                 // not begun at time t
          var end = t >= t1 ? 1 : (t - t0) / (t1 - t0);
          if (end <= frac) { if (end >= 1) { cur++; frac = 0; continue; } break; }
          if (frac === 0 && ops[k + 10]) { markOver(cur); f.over = overMask; }
          var next = end;
          if (ops[k + 9] === KIND_LINE) {
            var lx = ops[k + 3] - ops[k], ly = ops[k + 4] - ops[k + 1], lz = ops[k + 5] - ops[k + 2], L = Math.sqrt(lx * lx + ly * ly + lz * lz);
            if (L * (end - frac) > pieceLen) next = frac + pieceLen / L;
          }
          addPart(cur, frac, next);
          frac = next;
          if (frac >= 1) { cur++; frac = 0; }
          if (deadline !== Infinity && clock() > deadline) { done = false; break; }
        }
        if (!done) {
          // out of time: is anything left before t?
          if (cur >= nOps) done = true;
          else { var kk = cur * OPS, e2 = t >= ops[kk + 7] ? 1 : (t - ops[kk + 6]) / (ops[kk + 7] - ops[kk + 6]); done = ops[kk + 6] >= t || e2 <= frac; }
        }
        if (done) f.time = Math.max(f.time, cur >= nOps ? Math.max(isFinite(t) ? t : 0, job.duration || 0) : Math.min(t, job.duration || t));
        else f.time = Math.max(f.time, cur < nOps ? ops[cur * OPS + 6] + frac * (ops[cur * OPS + 7] - ops[cur * OPS + 6]) : 0);
        return { done: done, changed: touched };
      },
      /** empty the field: the next addUntil starts from job time 0 */
      reset: function () {
        data.fill(0);
        X.fill(0);
        if (!keep) { tLast.fill(-Infinity); lastOp.fill(0); }
        if (rowMark) rowMark.fill(0);
        if (overMask) overMask.fill(0);
        cur = 0; frac = 0; f.time = 0;
      },
      /** the dose at a point, by linear interpolation between the samples (0 outside the box) */
      sample: function (x, y, z) {
        var fx = (x - gx0) / dx, fy = (y - gy0) / dy, fz = (z - gz0) / dz;
        if (fx < 0 || fy < 0 || fz < 0 || fx > nx - 1 || fy > ny - 1 || fz > nz - 1) return 0;
        var i = Math.min(nx - 2, fx | 0), j = Math.min(ny - 2, fy | 0), k = Math.min(nz - 2, fz | 0);
        fx -= i; fy -= j; fz -= k;
        var b = i + nx * (j + ny * k);
        var c00 = data[b] * (1 - fx) + data[b + 1] * fx, c10 = data[b + nx] * (1 - fx) + data[b + nx + 1] * fx;
        var c01 = data[b + nxy] * (1 - fx) + data[b + nxy + 1] * fx, c11 = data[b + nxy + nx] * (1 - fx) + data[b + nxy + nx + 1] * fx;
        return (c00 * (1 - fy) + c10 * fy) * (1 - fz) + (c01 * (1 - fy) + c11 * fy) * fz;
      },
      /** index of the sample nearest to a point, or -1 outside the box */
      indexAt: function (x, y, z) {
        var i = Math.round((x - gx0) / dx), j = Math.round((y - gy0) / dy), k = Math.round((z - gz0) / dz);
        return i < 0 || j < 0 || k < 0 || i >= nx || j >= ny || k >= nz ? -1 : i + nx * (j + ny * k);
      }
    };
    // Can the grid follow the lines at all? The finest feature has to span two cells, sideways and in height.
    // The finest feature is the thinnest line that hardens alone, but never less than half of w0 (and that times
    // the aspect of the focus in height): a line just above the threshold is as thin as one likes, so no grid
    // could resolve it, and where no line hardens alone the hatch still has the scale of the focus (section 8).
    // Sideways a line is compared with the distance of the samples ACROSS it: dy for a line along x, dx for one
    // along y, in between for a slanted one (for equal cells that is the cell, whatever the direction); for a
    // point and for a line that climbs straight up it is the larger of dx and dy.
    // An exposure below the threshold counts (with half of w0) only where it can harden together with others: in
    // a dense job (plan's meanNet above 0.1) whose resist adds the net doses of its passes. A weak line on its own
    // leaves nothing to follow: no sample of it reaches 1 on any grid.
    var floorW = 0.5 * w0, thin = Infinity, low = Infinity, need = 0, across = Math.max(dx, dy), hardest = 0, segs = job.segments || [], pts = job.dots || [], sg;
    var together = memory !== "recover" && job.meanNet > 0.1;
    for (var si = 0; si < segs.length; si += Math.max(1, (segs.length / 2000) | 0)) {
      sg = segs[si];
      if (sg.glass) continue;                                  // lost in the glass: nothing to resolve
      if (!(sg.width > 0) && !together) continue;              // below the threshold and alone: nothing to resolve
      if (sg.width > 0 && sg.width < thin) thin = sg.width;
      if (sg.height > 0 && sg.height < low) low = sg.height;
      var ex = sg.b[0] - sg.a[0], ey = sg.b[1] - sg.a[1], el = Math.sqrt(ex * ex + ey * ey);
      var cAcross = el > 1e-9 ? Math.sqrt(ey * ey * dx * dx + ex * ex * dy * dy) / el : Math.max(dx, dy);
      var wide = sg.width > floorW ? sg.width : floorW;
      if (2 * cAcross / wide > need) { need = 2 * cAcross / wide; across = cAcross; hardest = wide; }
    }
    for (si = 0; si < pts.length; si += Math.max(1, (pts.length / 2000) | 0)) {
      sg = pts[si];
      if (sg.glass) continue;
      if (!(sg.width > 0) && !together) continue;
      if (sg.width > 0 && sg.width < thin) thin = sg.width;
      if (sg.length > 0 && sg.length < low) low = sg.length;
      wide = sg.width > floorW ? sg.width : floorW;
      if (2 * Math.max(dx, dy) / wide > need) { need = 2 * Math.max(dx, dy) / wide; across = Math.max(dx, dy); hardest = wide; }
    }
    var finest = isFinite(thin) && thin > floorW ? thin : floorW, finestH = isFinite(low) && low > floorW * aspect ? low : floorW * aspect;
    f.resolved = !(need > 1) && !(need > 0 && finestH < 2 * dz);
    f.finestLine = isFinite(thin) ? thin : null;                // the thinnest line (or voxel) that hardens alone (null: none does)
    f.finest = finest;                                         // the finest feature the cells are compared with: never below half of w0
    f.across = across;                                         // the distance of the samples across the line that is hardest to follow
    f.hardest = hardest > 0 ? hardest : finest;                // the width that line is taken to have (its own, or half of w0)
    f.finestHeight = finestH;                                  // the same in height: the lowest line, never below half of w0 times the aspect of the focus
    Object.defineProperty(f, "_job", { value: job, enumerable: false });
    return f;
  }

  /* ---------------------------------------------------------------------------- develop --- */

  /**
   * What survives the developer: everything above the threshold that is connected, through cells
   * above the threshold, to the substrate plane. opts = { substrateZ: 0, threshold: 1 }
   */
  function develop(f, o) {
    o = o || {};
    var data = f.data, nx = f.dims[0], ny = f.dims[1], nz = f.dims[2], nxy = nx * ny, n = nxy * nz;
    var thr = pos(o.threshold, 1), subZ = num(o.substrateZ, f.substrateZ == null ? 0 : f.substrateZ);
    var gz0 = f.box[0][2], dz = f.cell[2];
    var k0 = Math.max(0, Math.ceil((subZ - gz0) / dz - 1e-9));            // first layer at or above the substrate
    var reaches = k0 < nz && gz0 + k0 * dz - subZ <= dz * (1 + 1e-6);     // does the box reach the substrate at all?
    var kept = new Float32Array(n), washed = new Float32Array(n);
    var label = new Uint8Array(n), stack = new Int32Array(n), top = 0, i, idx;
    var keptCells = 0, washedCells = 0, parts = 0, overCells = 0, base = k0 * nxy;

    function flood(mark) {
      var count = 0;
      while (top > 0) {
        var c = stack[--top], k = (c / nxy) | 0, r = c - k * nxy, j = (r / nx) | 0, x = r - j * nx, m;
        count++;
        if (x > 0) { m = c - 1; if (!label[m] && data[m] >= thr) { label[m] = mark; stack[top++] = m; } }
        if (x < nx - 1) { m = c + 1; if (!label[m] && data[m] >= thr) { label[m] = mark; stack[top++] = m; } }
        if (j > 0) { m = c - nx; if (!label[m] && data[m] >= thr) { label[m] = mark; stack[top++] = m; } }
        if (j < ny - 1) { m = c + nx; if (!label[m] && data[m] >= thr) { label[m] = mark; stack[top++] = m; } }
        if (k > k0) { m = c - nxy; if (!label[m] && data[m] >= thr) { label[m] = mark; stack[top++] = m; } }
        if (k < nz - 1) { m = c + nxy; if (!label[m] && data[m] >= thr) { label[m] = mark; stack[top++] = m; } }
      }
      return count;
    }
    // A line (or voxel) that hardens by itself and whose own size reaches the glass holds, whether or not a
    // sample of the first layer happens to lie in the few nanometres of its lower end: its hardened samples are
    // seeds too. So the contact of a single line is decided by its size, not by where the samples fall.
    var seeds = 0;
    function seedAt(px, py, pz, r, hh) {
      var gx0 = f.box[0][0], gy0 = f.box[0][1], cx = f.cell[0], cy = f.cell[1];
      var i0 = Math.max(0, Math.floor((px - r - gx0) / cx)), i1 = Math.min(nx - 1, Math.ceil((px + r - gx0) / cx));
      var j0 = Math.max(0, Math.floor((py - r - gy0) / cy)), j1 = Math.min(ny - 1, Math.ceil((py + r - gy0) / cy));
      var l0 = Math.max(k0, Math.floor((pz - hh - gz0) / dz)), l1 = Math.min(nz - 1, Math.ceil((pz + hh - gz0) / dz));
      for (var l = l0; l <= l1; l++) for (var j = j0; j <= j1; j++) for (var ii = i0; ii <= i1; ii++) {
        var m = (l * ny + j) * nx + ii;
        if (!label[m] && data[m] >= thr) { label[m] = 1; stack[top++] = m; seeds++; }
      }
    }
    var job = o.analytic === false || thr !== 1 ? null : f._job;
    if (reaches && job) {
      var segs = job.segments || [], dots = job.dots || [], step = 0.5 * Math.min(f.cell[0], f.cell[1], dz), s, q;
      for (i = 0; i < segs.length; i++) {
        s = segs[i];
        if (s.glass || !(s.ratio >= 1) || !(s.height > 0) || !(s.width > 0)) continue;
        var hh = s.height / 2, za = s.a[2], zb = s.b[2];
        if (Math.min(za, zb) - hh > subZ + TOUCH) continue;
        var sl = Math.sqrt((s.b[0] - s.a[0]) * (s.b[0] - s.a[0]) + (s.b[1] - s.a[1]) * (s.b[1] - s.a[1]) + (zb - za) * (zb - za));
        var ns = Math.max(1, Math.min(4000, Math.ceil(sl / step)));
        for (q = 0; q <= ns; q++) {
          var u = q / ns, pz = za + (zb - za) * u;
          if (pz - hh > subZ + TOUCH) continue;                  // this part of a climbing line no longer reaches down
          seedAt(s.a[0] + (s.b[0] - s.a[0]) * u, s.a[1] + (s.b[1] - s.a[1]) * u, pz, s.width / 2, hh);
        }
      }
      for (i = 0; i < dots.length; i++) {
        s = dots[i];
        if (s.glass || !(s.ratio >= 1) || !(s.length > 0) || s.at[2] - s.length / 2 > subZ + TOUCH) continue;
        seedAt(s.at[0], s.at[1], s.at[2], s.width / 2, s.length / 2);
      }
    }
    if (reaches) {
      for (i = 0; i < nxy; i++) { idx = base + i; if (!label[idx] && data[idx] >= thr) { label[idx] = 1; stack[top++] = idx; } }
      keptCells = flood(1);
    }
    for (idx = base; idx < n; idx++) {
      if (label[idx] || !(data[idx] >= thr)) continue;
      label[idx] = 2; stack[top++] = idx;
      washedCells += flood(2);
      parts++;
    }
    var over = f.over;
    for (idx = base; idx < n; idx++) {
      var l = label[idx];
      if (l === 1) kept[idx] = data[idx]; else if (l === 2) washed[idx] = data[idx];
      if (l && over && over[idx]) overCells++;
    }
    var vol = f.cell[0] * f.cell[1] * f.cell[2];
    return {
      kept: kept, washed: washed,
      stats: { keptVolume: keptCells * vol, washedVolume: washedCells * vol, washedParts: parts, overVolume: overCells * vol },
      reachesSubstrate: reaches, substrateZ: subZ, threshold: thr, field: f,
      seeded: seeds                                             // samples held by the size of their own line (see above)
    };
  }

  /**
   * Shrinkage, for display only: the box of a developed field, drawn smaller by the fraction given
   * (uniformly, around the middle of its footprint on the substrate). See MODEL.md, section 9.
   */
  function shrunkBox(box, fraction, substrateZ) {
    var s = 1 - Math.min(0.5, Math.max(0, num(fraction, 0))), z = num(substrateZ, 0);
    var cx = (box[0][0] + box[1][0]) / 2, cy = (box[0][1] + box[1][1]) / 2;
    function p(q) { return [cx + (q[0] - cx) * s, cy + (q[1] - cy) * s, z + (q[2] - z) * s]; }
    return [p(box[0]), p(box[1])];
  }

  /* ---------------------------------------------------------------------------- inspect --- */

  // the title of a finding of plan(), by its code; TITLES reads the message of a finding that has none
  var TITLE_OF = {
    "nothing": "Nothing to print", "no-speed": "No scan speed", "over": "Over-exposed", "under": "Below the threshold", "together": "Weak passes that add up",
    "all-in-glass": "Written into the glass", "glass-start": "First layers in the glass", "most-in-glass": "Most of the job is in the glass",
    "part-in-glass": "A large part of the job is in the glass", "sunk": "Lines centred in the glass", "not-anchored": "Not anchored", "out-of-field": "Outside the writing field",
    "out-of-piezo": "Outside the piezo range", "too-high": "Too tall for the piezo", "beyond-wd": "Beyond the working distance", "fragile": "Fragile lines",
    "long-dot": "Very long point exposures", "speed-far": "Far from the calibrated speed", "piezo-fast": "Fast for the piezo", "long-job": "Printing time",
    "laser-off": "Laser off (power 0)"
  };
  var TITLES = [
    [/fall on the same place/, "Weak passes that add up"], [/damage limit/, "Over-exposed"], [/below the threshold/, "Below the threshold"], [/Everything is written below/, "Written into the glass"], [/inside the glass/, "First layers in the glass"],
    [/does not touch the substrate/, "Not anchored"], [/writing field/, "Outside the writing field"], [/piezo stage/, "Outside the piezo range"],
    [/piezo can travel/, "Too tall for the piezo"], [/working distance/, "Beyond the working distance"], [/barely above/, "Fragile lines"],
    [/exposing longer changes almost nothing/, "Very long point exposures"], [/ten times away/, "Far from the calibrated speed"], [/PiezoScanMode/, "Fast for the piezo"],
    [/takes about|long print/, "Printing time"], [/Nothing is exposed/, "Nothing to print"], [/without a scan speed/, "No scan speed"]
  ];
  function titleFor(message, code) {
    if (code && TITLE_OF[code]) return TITLE_OF[code];
    for (var i = 0; i < TITLES.length; i++) if (TITLES[i][0].test(message)) return TITLES[i][1];
    return "Note";
  }

  /* A hatched fill: level lines of one height, parallel, written one after the other at one distance (the
   * hatch distance a), in layers a distance b apart, all with one power and one speed. Only runs of at least
   * FILL_RUN neighbouring lines count (the three lines of a rod of a woodpile are no fill), and only a dense
   * hatch is a fill: lines at most FILL_PITCH x w0 apart, which is where lines are meant to merge (0.36 µm with the
   * 63x objective; the lines of a grating, a woodpile or a dose test lie further apart or differ in power,
   * and are judged as single lines; where the samples of the whole job cannot follow them, linksOf looks at
   * them). The layer distance b of the box is the distance to the next layer whose lines pass over the place of
   * the box. Whether the lines of a fill merge into a solid is not read from
   * the samples of the whole job, which may lie further apart than the hatch lines and then beat with them,
   * but from a fine dose field of a small box INSIDE the fill, away from its rim and from the rim of a hole in it:
   * 17 samples over two hatch distances and 25 over one layer distance, filled with the exposures near it at their
   * true times. A hatch line may come in pieces (it goes on behind a hole). The same box with every power scaled gives
   * the power from which the fill closes, by the same measure. A fill counts as closed when every sample of the
   * box reaches the threshold or at least 97 % of the box hardens (MODEL.md, section 10). Remembered on the job
   * (not enumerable). */
  var FILL_PITCH = 1.5, FILL_RUN = 5;
  function fillOf(job, memory) { return fillsOf(job, memory).main; }
  /* fillsOf: every hatched fill of the job, in one shape whether there is one or several: { main: the fill the texts of
   * the report speak about (null: none, or all of several are solid), list: every fill in the shape findFill gives it (flags:
   * one entry for each of job.segments, 1 a line of this fill; looked: false where it is there but no box of it was looked
   * at), every: the rows of the finding on several fills, or null }. Remembered on the job. */
  function fillsOf(job, memory) {
    if (job._fills && job._fills.memory === memory) return job._fills;
    var found = null, r = { main: null, list: [], every: null, memory: memory };
    try { found = findFill(job, memory); } catch (e) { found = null; }
    if (found === SEVERAL) {
      try { r = fillAmong(job, memory); } catch (e2) { r = { main: null, list: [], every: null, memory: memory }; }
    } else if (found) {
      r.list = [found];
      if (found.looked) r.main = found;
    }
    Object.defineProperty(job, "_fills", { value: r, enumerable: false, writable: true, configurable: true });
    Object.defineProperty(job, "_fill", { value: r.main, enumerable: false, writable: true, configurable: true });
    return r;
  }
  /* A job written with several recipes (a dose test: blocks at several powers or speeds) has several fills. Each
   * recipe is looked at on its own; the one that matters for the report is a fill that hardens without closing
   * (the lowest share first), because its threads are what the samples of the volume break into loose crumbs.
   * It comes back with several: true, its source line, and flags for the segments of the whole job. */
  var SEVERAL = { several: true }, FILL_KINDS = 12;
  function fillAmong(job, memory) {
    var segs = job.segments || [], groups = {}, keys = [], i, key;
    for (i = 0; i < segs.length; i++) {
      key = Math.round(segs[i].power * 200) + "|" + Math.round(segs[i].speed);
      if (!groups[key]) { groups[key] = []; keys.push(key); }
      groups[key].push(i);
    }
    keys = keys.filter(function (k) { return groups[k].length >= 9; }).sort(function (x, y) { return groups[y].length - groups[x].length; }).slice(0, 200);
    var best = null, nFills = 0, every = [], found = [];
    for (var g = 0; g < keys.length; g++) {
      var idx = groups[keys[g]], sub = Object.create(job);
      sub.segments = idx.map(function (k) { return segs[k]; });
      var one = null;
      // (the first dozen gets its fine box; the fills of the others are found and named, and not looked at)
      try { one = findFill(sub, memory, segs, g >= FILL_KINDS); } catch (e) { one = null; }
      if (!one || one === SEVERAL) continue;
      var flags = new Uint8Array(segs.length);
      for (i = 0; i < idx.length; i++) if (one.flags[i]) flags[idx[i]] = 1;
      one.own = one.flags; one.flags = flags;
      found.push(one);
      if (!one.looked) continue;
      nFills++;
      // every fill with what its fine box found, for the report (in the order of the powers)
      var at0 = null;
      for (i = 0; i < idx.length && at0 === null; i++) if (one.own[i]) at0 = segs[idx[i]];
      every.push({ power: one.power, speed: one.speed, a: one.a, b: one.b, share: one.share, closed: one.closed, joins: one.joins, closeAt: one.closeAt, lines: one.lines,
        line: at0 ? at0.line : null, file: at0 && at0.file != null ? at0.file : null, mainLine: at0 && at0.file != null ? at0.mainLine : null });
      if (one.closed || !(one.share > 0)) continue;              // closed, or nothing hardens (the finding on the threshold says that)
      if (best && best.share <= one.share) continue;
      var row = every[every.length - 1];
      one.line = row.line; one.file = row.file; one.mainLine = row.mainLine; one.several = true;
      best = one;
    }
    every.sort(function (p, q) { return p.power - q.power || q.speed - p.speed; });
    if (best) { best.fills = nFills; best.every = every; }
    return { main: best, list: found, every: every, memory: memory };
  }
  function findFill(job, memory, all, skip) {
    var segs = job.segments || [], n = segs.length, i, s;
    if (n < 9) return null;
    var M = job.model || model({ objective: job.objective, resist: job.resist }), w0 = M.optics.gauss.w0, zR = M.optics.gauss.zR;
    // neighbours in a hatch: each(earlier, later, signed distance of the earlier line across the later one, ux, uy)
    // A hatch line may come in pieces: it goes on after a stretch with the laser off (the hole of a plate), or it is
    // given by several points. Pieces that follow each other on one straight line are one line of the hatch:
    // lineOf[k] is the first piece of the line piece k belongs to.
    var lineOf = new Int32Array(n);
    for (i = 0; i < n; i++) lineOf[i] = i;
    function pairs(each) {
      var p = null, pi = -1, pux = 0, puy = 0;
      for (var k = 0; k < n; k++) {
        var q = segs[k], dx = q.b[0] - q.a[0], dy = q.b[1] - q.a[1], L = Math.sqrt(dx * dx + dy * dy);
        if (q.glass || Math.abs(q.b[2] - q.a[2]) > 1e-6 || !(L > 1e-6)) continue;
        var ux = dx / L, uy = dy / L;
        if (p && Math.abs(q.a[2] - p.a[2]) < 1e-6 && Math.abs(ux * puy - uy * pux) < 1e-3) {
          var d = (q.a[0] - p.a[0]) * uy - (q.a[1] - p.a[1]) * ux;
          if (Math.abs(d) > 1e-4) each(pi, k, d, ux, uy);
          else lineOf[k] = lineOf[pi];                             // (a distance of 0: the same line goes on)
        }
        p = q; pi = k; pux = ux; puy = uy;
      }
    }
    var ds = [];
    pairs(function (i0, i1, d) { d = Math.abs(d); if (d <= 4 * w0) ds.push(d); });
    if (ds.length < 8) return null;
    ds.sort(function (x, y) { return x - y; });
    var a = ds[ds.length >> 1], tol = 0.25 * a + 1e-3;
    if (a > FILL_PITCH * w0) return null;                          // lines this far apart are not meant to merge
    // runs: neighbours at the hatch distance that follow each other. Only runs of FILL_RUN lines or more count.
    // (flags: the pieces of the lines of such runs; before, after: the line of the hatch written before and after a line)
    var flags = new Uint8Array(n), inRun = new Uint8Array(n), before = new Int32Array(n).fill(-1), after = new Int32Array(n).fill(-1), nPair = 0, seen = {}, zs = [], run = [], last = -1;
    function endRun() {
      if (run.length + 1 >= FILL_RUN) for (var r = 0; r < run.length; r++) {
        var g0 = lineOf[run[r][0]], g1 = lineOf[run[r][1]];
        inRun[g0] = inRun[g1] = 1; after[g0] = g1; before[g1] = g0; nPair++;
        var key = Math.round(segs[run[r][1]].a[2] * 1e4);
        if (!seen[key]) { seen[key] = 1; zs.push(key / 1e4); }
      }
      run = [];
    }
    pairs(function (i0, i1, d) {
      if (Math.abs(Math.abs(d) - a) > tol) return;
      if (lineOf[i0] !== last) endRun();
      run.push([i0, i1]); last = lineOf[i1];
    });
    endRun();
    if (nPair < 8) return null;
    for (i = 0; i < n; i++) if (inRun[lineOf[i]] && !segs[i].glass) flags[i] = 1;
    zs.sort(function (x, y) { return x - y; });
    var gaps = [], b = null;
    for (i = 1; i < zs.length; i++) gaps.push(zs[i] - zs[i - 1]);
    if (gaps.length) { gaps.sort(function (x, y) { return x - y; }); b = gaps[gaps.length >> 1]; if (b > 6 * zR) b = null; }
    var bAll = b;                                                  // the layer distance of the fill as a whole (for its volume)
    var length = 0, nLine = 0, powers = [], speeds = [], widths = [], step = Math.max(1, (n / 4000) | 0), grounded = false;
    for (i = 0; i < n; i++) {
      if (!flags[i]) continue;
      s = segs[i];
      if (lineOf[i] === i) nLine++;                                // (the pieces of one line count once)
      length += Math.sqrt((s.b[0] - s.a[0]) * (s.b[0] - s.a[0]) + (s.b[1] - s.a[1]) * (s.b[1] - s.a[1]));
      // a line of the fill at the glass: by its own size, or (below the threshold alone) written on the surface itself
      if (s.a[2] - (s.width > 0 ? s.height / 2 : 0) <= TOUCH) grounded = true;
      if (i % step === 0) { powers.push(s.power); speeds.push(s.speed); widths.push(s.width || 0); }
    }
    if (!powers.length) return null;
    powers.sort(function (x, y) { return x - y; }); speeds.sort(function (x, y) { return x - y; }); widths.sort(function (x, y) { return x - y; });
    var power = powers[powers.length >> 1], speed = speeds[speeds.length >> 1], width = widths[widths.length >> 1];
    // one recipe only: blocks written at several powers or speeds (a dose test) are not one fill
    var p10 = (powers.length * 0.1) | 0, p90 = Math.min(powers.length - 1, (powers.length * 0.9) | 0);
    if (powers[p90] - powers[p10] > 0.03 * power || speeds[p90] - speeds[p10] > 0.03 * speed) return all ? null : SEVERAL;
    // what is known of the fill without a fine box: given back alone when no box can be looked at
    var bare = { a: a, b: bAll, lines: nLine, length: length, volume: bAll !== null ? length * a * bAll : null, power: power, speed: speed, width: width, grounded: grounded,
      share: null, lowest: null, joins: null, closed: null, closeAt: null, flags: flags, memory: memory, looked: false };
    if (skip) return bare;
    // the box: in the middle layer (of those above the glass), between the two lines nearest the middle of that layer
    var above = zs.filter(function (z) { return z >= 0; });
    if (!above.length || !(power > 0)) return bare;
    var zL = above[(above.length - 1) >> 1];
    // the pieces of every line of that layer, and: does a line pass the place (x, y), away from the ends of its pieces?
    var pieces = {};
    for (i = 0; i < n; i++) if (flags[i] && Math.abs(segs[i].a[2] - zL) <= 1e-4) (pieces[lineOf[i]] = pieces[lineOf[i]] || []).push(i);
    function passes(g, x, y) {
      var list = g >= 0 ? pieces[g] : null;
      if (!list) return -1;
      for (var m = 0; m < list.length; m++) {
        var p = segs[list[m]], px = p.b[0] - p.a[0], py = p.b[1] - p.a[1], t = ((x - p.a[0]) * px + (y - p.a[1]) * py) / (px * px + py * py);
        if (t > 0.05 && t < 0.95) return list[m];
      }
      return -1;
    }
    // Candidates: half way between two neighbouring lines, at the middle of each piece of the later one, where the
    // earlier line passes too. The box reaches half a hatch distance beyond the two lines, so it stands INSIDE the
    // fill only where the lines before and after the two pass the place as well; at the rim of the fill, or of a
    // hole in it, the box would look at the edge and not at the fill. Of the candidates inside, the one nearest
    // the middle of the layer is taken; a fill too narrow to have one gets the candidate nearest the middle.
    var cx = 0, cy = 0, cn = 0, cand = [], alongX = true, alongY = true;
    pairs(function (i0, i1, d, ux, uy) {
      if (Math.abs(Math.abs(d) - a) > tol || Math.abs(segs[i1].a[2] - zL) > 1e-4 || !flags[i0] || !flags[i1]) return;
      var g0 = lineOf[i0], g1 = lineOf[i1], list = pieces[g1] || [], m, q, mx, my, hx, hy, e0;
      if (Math.abs(uy) > 1e-3) alongX = false;
      if (Math.abs(ux) > 1e-3) alongY = false;
      for (m = 0; m < list.length; m++) {
        q = segs[list[m]]; mx = (q.a[0] + q.b[0]) / 2; my = (q.a[1] + q.b[1]) / 2;
        hx = mx - uy * d / 2; hy = my + ux * d / 2;                // half way to the earlier line
        cx += mx; cy += my; cn++;
        e0 = passes(g0, hx, hy);
        if (e0 < 0) continue;                                      // the earlier line does not pass there
        cand.push([hx, hy, passes(before[g0], hx, hy) >= 0 && passes(after[g1], hx, hy) >= 0 ? 1 : 0, e0, list[m]]);
      }
    });
    if (!cand.length) return bare;
    cx /= cn; cy /= cn;
    var pick = null, bestD = Infinity, inside = cand.some(function (c) { return c[2] === 1; });
    for (i = 0; i < cand.length; i++) {
      if (inside && !cand[i][2]) continue;
      var dd = (cand[i][0] - cx) * (cand[i][0] - cx) + (cand[i][1] - cy) * (cand[i][1] - cy);
      if (dd < bestD) { bestD = dd; pick = cand[i]; }
    }
    var bx = pick[0], by = pick[1];
    // the layer distance at this place: up to the next layer of the fill whose lines pass over it (a layer hatched
    // elsewhere, or the gap a woodpile leaves on purpose, is no layer of this place)
    var zUp = Infinity;
    for (i = 0; i < n; i++) {
      s = segs[i];
      if (!flags[i] || !(s.a[2] > zL + 1e-4) || s.a[2] >= zUp) continue;
      var ex = s.b[0] - s.a[0], ey = s.b[1] - s.a[1], el = ex * ex + ey * ey, et = el > 0 ? Math.max(0, Math.min(1, ((bx - s.a[0]) * ex + (by - s.a[1]) * ey) / el)) : 0;
      var qx = bx - s.a[0] - et * ex, qy = by - s.a[1] - et * ey;
      if (qx * qx + qy * qy <= a * a + 1e-9) zUp = s.a[2];
    }
    b = isFinite(zUp) && zUp - zL <= 6 * zR ? zUp - zL : null;
    var deep = b !== null;
    // when the light passes there: on the two lines beside the box, and on the line right above the later one of them
    function foot(q, x, y) {                                       // [distance in the plane, the moment, x, y] of the nearest place on a line
      var fx = q.b[0] - q.a[0], fy = q.b[1] - q.a[1], ft = Math.max(0, Math.min(1, ((x - q.a[0]) * fx + (y - q.a[1]) * fy) / (fx * fx + fy * fy)));
      fx = q.a[0] + ft * fx; fy = q.a[1] + ft * fy;
      return [Math.sqrt((x - fx) * (x - fx) + (y - fy) * (y - fy)), q.t0 + ft * (q.t1 - q.t0), fx, fy];
    }
    var here = foot(segs[pick[4]], bx, by), lineGap = Math.abs(here[1] - foot(segs[pick[3]], bx, by)[1]), upD = Infinity, tUp = null;
    for (i = 0; deep && i < n; i++) if (flags[i] && Math.abs(segs[i].a[2] - zUp) <= 1e-4) {
      var over = foot(segs[i], here[2], here[3]);
      if (over[0] < upD - 1e-6) { upD = over[0]; tUp = over[1]; }
    }
    // two hatch distances across the lines; along lines that follow x or y a thin slab is enough (the dose does
    // not change along a line); one layer distance in height, in steps fine enough for the seam between two layers
    var hx2 = alongX ? a / 8 : a, hy2 = alongY ? a / 8 : a;
    var box = [[bx - hx2, by - hy2, deep ? zL : Math.max(0, zL - a / 4)], [bx + hx2, by + hy2, deep ? zL + b : zL + a / 4]];
    var cells = [alongX ? 3 : 17, alongY ? 3 : 17, deep ? 25 : 3];
    // the exposures near the box, with their true times
    var mxy = Math.max(6 * w0, 1.5), mz = Math.max(6 * zR, 2.5), near = [], nearDots = [], dots = job.dots || [];
    var every = all || segs;                                      // the neighbours of the box count whatever their recipe
    for (i = 0; i < every.length; i++) {
      s = every[i];
      if (Math.max(s.a[0], s.b[0]) < box[0][0] - mxy || Math.min(s.a[0], s.b[0]) > box[1][0] + mxy || Math.max(s.a[1], s.b[1]) < box[0][1] - mxy || Math.min(s.a[1], s.b[1]) > box[1][1] + mxy ||
        Math.max(s.a[2], s.b[2]) < box[0][2] - mz || Math.min(s.a[2], s.b[2]) > box[1][2] + mz) continue;
      near.push(s);
    }
    for (i = 0; i < dots.length; i++) {
      s = dots[i];
      if (Math.abs(s.at[0] - bx) > a + mxy || Math.abs(s.at[1] - by) > a + mxy || s.at[2] < box[0][2] - mz || s.at[2] > box[1][2] + mz) continue;
      nearDots.push(s);
    }
    if (near.length > 20000) return bare;                         // not a quick look any more
    // rule: none, the resist as it is; "keep", the same resist when it forgets nothing; "sum", a resist without a floor,
    // where all light adds up (the dose of every pass over the dose it needs; power 0 makes field() take that ratio)
    var plainModel = null;
    function probe(scale, rule) {
      var k2 = scale * scale, plain = rule === "sum";
      if (plain && !plainModel) { plainModel = Object.create(M); plainModel.floorRate = 0; }
      var part = {
        model: plain ? plainModel : M, objective: job.objective, resist: job.resist,
        segments: near.map(function (q) { return { a: q.a, b: q.b, t0: q.t0, t1: q.t1, ratio: q.ratio * k2, power: plain ? 0 : q.power * scale, speed: q.speed, state: "ok", width: q.width, height: q.height, glass: q.glass, line: q.line }; }),
        dots: nearDots.map(function (q) { return { at: q.at, t0: q.t0, t1: q.t1, ratio: q.ratio * k2, power: plain ? 0 : q.power * scale, exposure: q.exposure, state: "ok", width: q.width, length: q.length, glass: q.glass, line: q.line }; })
      };
      // (where all light adds up, the many far tails count: a finer cut-off than the default)
      var g = field(part, { box: box, cells: cells, substrateZ: 0, memory: rule ? "keep" : memory, cut: plain ? 0.0005 : undefined });
      g.addUntil(Infinity, Infinity);
      var v = g.data, nx = cells[0], nxy = cells[0] * cells[1], total = v.length, hard = 0, rows = 0, low = Infinity, k;
      for (k = 0; k < total; k++) if (v[k] < low) low = v[k];
      // The share that hardens: row by row across the lines (along x, or along y for lines along x), and between two samples
      // of a row up to the place where the straight line through them passes 1. Eight steps per hatch distance are too few
      // to count samples: a line a few steps wide would come out a sixth too thin. The box spans whole periods of the
      // fill, so its first and last rows are the same place of the pattern: each counts half, or it would count twice.
      var acrossX = !alongX, step1 = acrossX ? 1 : nx, len1 = acrossX ? nx : cells[1], step2 = acrossX ? nx : 1, len2 = acrossX ? cells[1] : nx, whole2 = acrossX && !alongY;
      for (var iz = 0; iz < cells[2]; iz++) for (var i2 = 0; i2 < len2; i2++) {
        var wt = (deep && (iz === 0 || iz === cells[2] - 1) ? 0.5 : 1) * (whole2 && (i2 === 0 || i2 === len2 - 1) ? 0.5 : 1), at0 = iz * nxy + i2 * step2, in1 = 0;
        for (var i1 = 0; i1 + 1 < len1; i1++) {
          var v0 = v[at0 + i1 * step1], v1 = v[at0 + (i1 + 1) * step1];
          in1 += v0 >= 1 ? (v1 >= 1 ? 1 : (v0 - 1) / (v0 - v1)) : v1 >= 1 ? (v1 - 1) / (v1 - v0) : 0;
        }
        hard += wt * in1 / (len1 - 1); rows += wt;
      }
      // do the hardened samples join the lower plane of the box to the upper one (this layer to the next)?
      var joins = null;
      if (deep) {
        var mark = new Uint8Array(total), stack = [], c, m;
        joins = false;
        for (k = 0; k < nxy; k++) if (v[k] >= 1) { mark[k] = 1; stack.push(k); }
        while (stack.length && !joins) {
          c = stack.pop();
          var kz = (c / nxy) | 0, r = c - kz * nxy, jy = (r / nx) | 0, ix = r - jy * nx;
          if (kz === cells[2] - 1) { joins = true; break; }
          if (ix > 0) { m = c - 1; if (!mark[m] && v[m] >= 1) { mark[m] = 1; stack.push(m); } }
          if (ix < nx - 1) { m = c + 1; if (!mark[m] && v[m] >= 1) { mark[m] = 1; stack.push(m); } }
          if (jy > 0) { m = c - nx; if (!mark[m] && v[m] >= 1) { mark[m] = 1; stack.push(m); } }
          if (jy < cells[1] - 1) { m = c + nx; if (!mark[m] && v[m] >= 1) { mark[m] = 1; stack.push(m); } }
          if (kz > 0) { m = c - nxy; if (!mark[m] && v[m] >= 1) { mark[m] = 1; stack.push(m); } }
          m = c + nxy; if (!mark[m] && v[m] >= 1) { mark[m] = 1; stack.push(m); }
        }
      }
      return { share: hard / rows, low: low, joins: joins };
    }
    // solid: every sample of the box hardens, or at least 97 % of the box. The power from which the fill closes is found with the
    // same measure, so that a job written at the power the report names is no longer called open.
    function solid(q) { return q.low >= 1 || q.share >= 0.97; }
    function closesFrom(rule, from, to) {                          // the scale of the power, between from (open) and to (closed), to about 0.2 %
      for (var m = 0; m < 8; m++) { var mid = (from + to) / 2; if (solid(probe(mid, rule))) to = mid; else from = mid; }
      return power * to;
    }
    var now = probe(1), closed = solid(now), closeAt = null, closeKeep = null, closeSum = null;
    if (!closed) {
      var top = 0.999 * M.window(speed).damage / power;
      if (top > 1 && solid(probe(top))) closeAt = closesFrom(null, 1, top);
      // Which rule of the model asks for that power? The same box once more with a resist that forgets nothing, and with
      // one that has no floor: neither is the model; the report names them beside closeAt. (A quick look only.)
      if (memory === "fade" && M.floorRate > 0 && near.length <= 4000) {
        var low0 = 0.2 * M.window(speed).threshold / power, up = closeAt !== null ? closeAt / power : top;
        if (solid(probe(up, "sum"))) closeSum = closesFrom("sum", low0, up);
        if (solid(probe(up, "keep"))) closeKeep = closesFrom("keep", closeSum !== null ? Math.min(closeSum / power, up) : low0, up);
      }
    }
    // lineGap, layerGap: how long after a line at the box the next line beside it, and the line above it, are written (s)
    return {
      a: a, b: b, lines: nLine, length: length, volume: bAll !== null ? length * a * bAll : null, power: power, speed: speed, width: width, grounded: grounded,
      share: now.share, lowest: now.low, joins: now.joins, closed: closed, closeAt: closeAt, closeKeep: closeKeep, closeSum: closeSum,
      lineGap: lineGap, layerGap: tUp !== null ? Math.abs(tUp - here[1]) : null, box: box, flags: flags, memory: memory, looked: true
    };
  }

  /* ---- what holds what, without the samples of the whole job (for a job they cannot follow) ---- */

  // The closest points of two segments (points when a === b), with x and y divided by sx and z by sz:
  // [squared distance in those units, place on the first (0..1), place on the second].
  function closest(a1, b1, a2, b2, sx, sz) {
    var d1x = (b1[0] - a1[0]) / sx, d1y = (b1[1] - a1[1]) / sx, d1z = (b1[2] - a1[2]) / sz, d2x = (b2[0] - a2[0]) / sx, d2y = (b2[1] - a2[1]) / sx, d2z = (b2[2] - a2[2]) / sz;
    var rx = (a1[0] - a2[0]) / sx, ry = (a1[1] - a2[1]) / sx, rz = (a1[2] - a2[2]) / sz;
    var a = d1x * d1x + d1y * d1y + d1z * d1z, e = d2x * d2x + d2y * d2y + d2z * d2z, f = d2x * rx + d2y * ry + d2z * rz, c = d1x * rx + d1y * ry + d1z * rz, s = 0, t = 0, b, den;
    function unit(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
    if (a > 1e-18 && e <= 1e-18) s = unit(-c / a);
    else if (a <= 1e-18 && e > 1e-18) t = unit(f / e);
    else if (a > 1e-18) {
      b = d1x * d2x + d1y * d2y + d1z * d2z; den = a * e - b * b;
      s = den > 1e-12 * a * e ? unit((b * f - c * e) / den) : 0;
      t = (b * s + f) / e;
      if (t < 0) { t = 0; s = unit(-c / a); } else if (t > 1) { t = 1; s = unit((b - c) / a); }
    }
    var x = rx + d1x * s - d2x * t, y = ry + d1y * s - d2y * t, z = rz + d1z * s - d2z * t;
    return [x * x + y * y + z * z, s, t];
  }
  // A fine dose field of a small box: the exposures of the job near it, at their true times (the same field() as for
  // the whole job, with samples close enough for its lines). null when too many exposures lie near for a quick look.
  function fineBox(job, box, cells, memory) {
    var M = job.model, w0 = M.optics.gauss.w0, zR = M.optics.gauss.zR, mxy = Math.max(6 * w0, 1.5), mz = Math.max(6 * zR, 2.5), near = [], nearDots = [], segs = job.segments, dots = job.dots || [], i, s;
    for (i = 0; i < segs.length; i++) {
      s = segs[i];
      if (Math.max(s.a[0], s.b[0]) < box[0][0] - mxy || Math.min(s.a[0], s.b[0]) > box[1][0] + mxy || Math.max(s.a[1], s.b[1]) < box[0][1] - mxy || Math.min(s.a[1], s.b[1]) > box[1][1] + mxy ||
        Math.max(s.a[2], s.b[2]) < box[0][2] - mz || Math.min(s.a[2], s.b[2]) > box[1][2] + mz) continue;
      near.push(s);
      if (near.length > 20000) return null;
    }
    for (i = 0; i < dots.length; i++) {
      s = dots[i];
      if (s.at[0] < box[0][0] - mxy || s.at[0] > box[1][0] + mxy || s.at[1] < box[0][1] - mxy || s.at[1] > box[1][1] + mxy || s.at[2] < box[0][2] - mz || s.at[2] > box[1][2] + mz) continue;
      nearDots.push(s);
    }
    var g = field({ model: M, objective: job.objective, resist: job.resist, segments: near, dots: nearDots }, { box: box, cells: cells, substrateZ: 0, memory: memory });
    g.addUntil(Infinity, Infinity);
    return g;
  }
  // Do samples that harden (net dose >= level, 1 when it is not given) lead from a sample for which start(x, y, z, kz)
  // holds to one for which goal holds?
  function floods(g, start, goal, level) {
    var v = g.data, nx = g.dims[0], ny = g.dims[1], nz = g.dims[2], nxy = nx * ny, mark = new Uint8Array(v.length), stack = [], k, c, m, kz, r, jy, ix, L = level > 0 ? level : 1;
    function at(c) { kz = (c / nxy) | 0; r = c - kz * nxy; jy = (r / nx) | 0; ix = r - jy * nx; }
    function px() { return g.box[0][0] + ix * g.cell[0]; } function py() { return g.box[0][1] + jy * g.cell[1]; } function pz() { return g.box[0][2] + kz * g.cell[2]; }
    for (k = 0; k < v.length; k++) if (v[k] >= L) { at(k); if (start(px(), py(), pz(), kz)) { mark[k] = 1; stack.push(k); } }
    while (stack.length) {
      c = stack.pop(); at(c);
      if (goal(px(), py(), pz(), kz)) return true;
      if (ix > 0) { m = c - 1; if (!mark[m] && v[m] >= L) { mark[m] = 1; stack.push(m); } }
      if (ix < nx - 1) { m = c + 1; if (!mark[m] && v[m] >= L) { mark[m] = 1; stack.push(m); } }
      if (jy > 0) { m = c - nx; if (!mark[m] && v[m] >= L) { mark[m] = 1; stack.push(m); } }
      if (jy < ny - 1) { m = c + nx; if (!mark[m] && v[m] >= L) { mark[m] = 1; stack.push(m); } }
      if (kz > 0) { m = c - nxy; if (!mark[m] && v[m] >= L) { mark[m] = 1; stack.push(m); } }
      if (kz < nz - 1) { m = c + nxy; if (!mark[m] && v[m] >= L) { mark[m] = 1; stack.push(m); } }
    }
    return false;
  }
  /* joinBox: do two exposures p and q harden into one where they come closest (at pt on p and qt on q)? A fine box around
   * the two places, with samples ON both of them: a quarter of the thinner line apart (a sixth in height), and four times
   * as close along the axes in which the gap lies, because the dose between two passes has a sharp lowest place (where
   * the light of the second pass sets in). A path through samples that harden is a join. Near a tie (a path at 0.97, but
   * none at 1.03 of the dose needed) the box is filled once more with samples twice as close, and that decides: a gap
   * thinner than about 10 nm is none.
   * sp, sq: [width, height] of the two. Returns { joins, box, samples }, or null when too many exposures lie near. */
  function joinBox(job, p, q, pt, qt, sp, sq, memory) {
    var w = Math.min(sp[0], sq[0]), h = Math.min(sp[1], sq[1]), padW = Math.max(sp[0], sq[0]), padH = Math.max(sp[1], sq[1]) / 2 + h / 4, out = { joins: false, box: null, samples: 0 };
    var on = function (e, s) {                                     // is this sample inside the line e, by its own size?
      var a = e.a || e.at, b = e.b || e.at;
      return function (x, y, z) { var c = [x, y, z]; return closest(c, c, a, b, s[0] / 2, s[1] / 2)[0] <= 1; };
    };
    var gapX = Math.abs(pt[0] - qt[0]) / w, gapY = Math.abs(pt[1] - qt[1]) / w, gapZ = Math.abs(pt[2] - qt[2]) / h, most = Math.max(gapX, gapY, gapZ);
    for (var level = 0; level < 2; level++) {
      var box = [[], []], cells = [], ax;
      for (ax = 0; ax < 3; ax++) {
        var lo = Math.min(pt[ax], qt[ax]), d = Math.abs(pt[ax] - qt[ax]), along = [gapX, gapY, gapZ][ax] > 0.5 * most, step = (ax < 2 ? w / 4 : h / 6) / (along ? 4 : 1) / (level ? 2 : 1), pad = (ax < 2 ? padW : padH) * (level ? 0.6 : 1);
        var m = d < 1e-9 ? 0 : Math.min(96, Math.max(1, Math.ceil(d / step - 1e-9))), up;
        if (m) step = d / m;
        up = Math.min(along ? 16 : 8, Math.max(1, Math.ceil(pad / step - 1e-9)));
        var down = up;
        if (ax === 2 && lo >= 0) down = Math.min(up, Math.floor(lo / step + 1e-9));       // (below the surface there is no resist)
        box[0][ax] = lo - down * step; box[1][ax] = lo + (m + up) * step; cells[ax] = m + up + down + 1;
        if (ax === 2 && box[0][2] < 0) box[0][2] = 0;
        if (cells[ax] < 2) { box[1][ax] = box[0][ax] + step; cells[ax] = 2; }
      }
      var g = fineBox(job, box, cells, memory);
      if (!g) return level ? out : null;
      out.samples += g.data.length;
      if (!out.box) out.box = box;
      if (floods(g, on(p, sp), on(q, sq), level ? 1 : 1.03)) { out.joins = true; return out; }
      if (level || !floods(g, on(p, sp), on(q, sq), 0.97)) return out;
    }
    return out;
  }
  // The exposures of a job sorted into cells of space, for questions about neighbours. E(i): the exposure; has(i): is it in the
  // index; G, GZ: the reach that counts across and in height. around(i, each) calls each(j) once for every exposure that may
  // lie within 2.5 x that reach of exposure i (and for some that do not). most: the largest number of entries; null beyond it.
  function neighbours(E, n, has, G, GZ, most) {
    var C = 4 * G, CZ = 4 * GZ, SIZE = 1 << 18, start = new Int32Array(SIZE + 1), items, total = 0, i, stamp = new Int32Array(n), seen = new Int32Array(SIZE), token = 0, pass;
    function slot(x, y, z) { var v = Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791); return (v ^ (v >>> 15)) & (SIZE - 1); }
    function along(i, each) {                                      // each(cx, cy, cz) for the cells the exposure passes, in steps of 1.5 times the reach
      var e = E(i), a = e.a || e.at, b = e.b || e.at, dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
      var m = Math.max(1, Math.ceil(Math.max(Math.sqrt(dx * dx + dy * dy) / (1.5 * G), Math.abs(dz) / (1.5 * GZ)))), lx = NaN, ly = NaN, lz = NaN, q, cx, cy, cz;
      for (q = 0; q <= m; q++) {
        cx = Math.floor((a[0] + dx * q / m) / C); cy = Math.floor((a[1] + dy * q / m) / C); cz = Math.floor((a[2] + dz * q / m) / CZ);
        if (cx === lx && cy === ly && cz === lz) continue;
        lx = cx; ly = cy; lz = cz;
        if (each(cx, cy, cz) === false) return;
      }
    }
    function fits(i) {                                             // how many entries at most
      var e = E(i), a = e.a || e.at, b = e.b || e.at;
      return 2 + Math.max(Math.sqrt((b[0] - a[0]) * (b[0] - a[0]) + (b[1] - a[1]) * (b[1] - a[1])) / (1.5 * G), Math.abs(b[2] - a[2]) / (1.5 * GZ));
    }
    for (i = 0; i < n; i++) if (has(i)) { total += fits(i); if (total > most) return null; }
    for (i = 0; i < n; i++) if (has(i)) along(i, function (x, y, z) { start[slot(x, y, z) + 1]++; });
    for (i = 0; i < SIZE; i++) start[i + 1] += start[i];
    items = new Int32Array(start[SIZE]);
    var put = start.slice(0, SIZE);
    for (i = 0; i < n; i++) if (has(i)) along(i, function (x, y, z) { items[put[slot(x, y, z)]++] = i; });
    var it = {
      looked: 0,
      around: function (i, each) {
        token++; stamp[i] = token;
        var end = false;
        along(i, function (cx, cy, cz) {
          for (var x = -1; x <= 1; x++) for (var y = -1; y <= 1; y++) for (var z = -1; z <= 1; z++) {
            var s = slot(cx + x, cy + y, cz + z);
            if (seen[s] === token) continue;
            seen[s] = token; it.looked++;
            for (var q = start[s]; q < start[s + 1]; q++) {
              var j = items[q];
              it.looked++;
              if (stamp[j] !== token) { stamp[j] = token; if (each(j) === false) { end = true; return false; } }
            }
          }
          return !end;
        });
      }
    };
    return it;
  }
  /* weakOf: the exposures below the threshold alone, in a job whose samples cannot follow its lines. Light below the floor
   * of the resist leaves nothing, so every pass has a last distance at which it still leaves a net dose. A weak exposure
   * hardens only where such reaches of two passes meet:
   *  1  liquid: no other exposure is near enough to add to it (found for a job of any size), or, looked at along it in
   *     fine boxes of the dose field (a tenth, the middle and nine tenths of it), at most one of the three places hardens;
   *  3  it hardens together with its neighbours (peak: the net dose found there);
   *  2  another exposure is near enough, and it was not looked at (deep false, or more places than WEAK_LOOKS).
   * skip(i): exposures that are judged elsewhere (the lines of a fill). Returns { state, peak }: 0 for all others. */
  var WEAK_LOOKS = 400;
  function weakOf(job, skip, deep, memory) {
    var segs = job.segments, dots = job.dots || [], nS = segs.length, n = nS + dots.length, M = job.model, op = M.optics, w0 = op.gauss.w0, zR = op.gauss.zR, i, k, e;
    var state = new Uint8Array(n), peak = new Float32Array(n), weak = [], memo = {}, G = 0, GZ = 0;
    function E(i) { return i < nS ? segs[i] : dots[i - nS]; }
    for (i = 0; i < n; i++) { e = E(i); if (!(e.width > 0) && !e.glass) { state[i] = 2; if (!skip(i)) weak.push(i); } }
    if (!weak.length) return { state: state, peak: peak };
    function reach(i) {                                            // [across, in height]: twice the distance at which the pass still leaves a net dose
      var e = E(i), line = i < nS, q = !(M.floorRate > 0) ? 0 : line ? (e.speed > 0 ? M.lineQ(e.speed) : 0) : Math.max(0, e.t1 - e.t0) / M.floorTime, key = (line ? "l" : "p") + e.ratio.toFixed(4) + "|" + q.toFixed(5), got = memo[key], r;
      if (got) return got;
      var net = line ? op.lineNetAt : op.voxelNetAt, end = function (f, step, most) { for (r = step; r < most && f(r) > (q > 0 ? 0 : 0.01); r += step); return 2 * r; };
      return (memo[key] = [end(function (r) { return net(e.ratio, q, r, 0); }, w0 / 24, 4 * w0), end(function (r) { return net(e.ratio, q, 0, r); }, zR / 24, 4 * zR)]);
    }
    for (i = 0; i < n; i++) { var ri = reach(i); if (ri[0] > G) G = ri[0]; if (ri[1] > GZ) GZ = ri[1]; }
    // (two reaches meet within one reach of the larger: the index looks 2.5 times as far, so half of it is enough)
    var index = neighbours(E, n, function () { return true; }, G / 2, GZ / 2, 1.2e7), most = deep ? 2e7 : 4e7, looks = 0, known = {};
    if (!index) return { state: state, peak: peak };
    // pieces that follow each other in one path are one pass, unless the path turns back on itself
    function same(i, j) {
      if (i >= nS || j >= nS || Math.abs(i - j) !== 1 || segs[i].event !== segs[j].event) return false;
      var p = segs[Math.min(i, j)], q = segs[Math.max(i, j)], x = p.b[0] - p.a[0], y = p.b[1] - p.a[1], z = p.b[2] - p.a[2], X = q.b[0] - q.a[0], Y = q.b[1] - q.a[1], Z = q.b[2] - q.a[2];
      return Math.abs(p.b[0] - q.a[0]) + Math.abs(p.b[1] - q.a[1]) + Math.abs(p.b[2] - q.a[2]) < 1e-6 && x * X + y * Y + z * Z > -0.5 * Math.sqrt((x * x + y * y + z * z) * (X * X + Y * Y + Z * Z));
    }
    for (k = 0; k < weak.length; k++) {
      i = weak[k]; e = E(i);
      if (index.looked > most) break;                              // (the rest stays "not looked at")
      var a = e.a || e.at, b = e.b || e.at, ra = reach(i), near = [], all = [];
      index.around(i, function (j) {
        var q = E(j), rb = reach(j), qa = q.a || q.at, qb = q.b || q.at;
        if (closest(a, b, qa, qb, (ra[0] + rb[0]) / 2, (ra[1] + rb[1]) / 2)[0] >= 1) return;
        all.push(j);
        if (!same(i, j)) { near.push(j); if (!deep) return false; }
      });
      if (!near.length) { state[i] = 1; continue; }
      if (!deep) continue;
      var places = i < nS ? [0.1, 0.5, 0.9] : [0], yes = 0, top = 0, open = false;
      for (var u = 0; u < places.length && !open; u++) {
        var x = a[0] + (b[0] - a[0]) * places[u], y = a[1] + (b[1] - a[1]) * places[u], z = a[2] + (b[2] - a[2]) * places[u], here = [x, y, z], t = e.t0 + places[u] * (e.t1 - e.t0);
        // the same surroundings give the same dose: they are looked at once
        var sig = [e.ratio.toFixed(3), z < zR ? z.toFixed(2) : ""];
        for (var j2 = 0; j2 < all.length; j2++) {
          var q = E(all[j2]), qa = q.a || q.at, qb = q.b || q.at, c = closest(here, here, qa, qb, 1, 1), f = c[2], ex = qb[0] - qa[0], ey = qb[1] - qa[1], ez = qb[2] - qa[2], el = Math.sqrt(ex * ex + ey * ey + ez * ez) || 1;
          if (c[0] > 4 * G * G + 4 * GZ * GZ) continue;
          sig.push([(qa[0] + ex * f - x).toFixed(2), (qa[1] + ey * f - y).toFixed(2), (qa[2] + ez * f - z).toFixed(2), Math.abs(ex / el).toFixed(1), Math.abs(ey / el).toFixed(1), q.ratio.toFixed(2),
            (memory === "fade" ? Math.exp(-Math.abs(q.t0 + f * (q.t1 - q.t0) - t) / M.memoryTime) : 1).toFixed(1), f * el < G || (1 - f) * el < G ? "e" : ""].join(" "));
        }
        sig = sig.slice(0, 2).concat(sig.slice(2).sort()).join(";");
        if (known[sig] === undefined) {
          if (looks >= WEAK_LOOKS) { open = true; break; }
          looks++;
          var r = w0 / 4, box = [[x - r, y - r, Math.max(0, z - 2 * r)], [x + r, y + r, Math.max(0, z) + 2 * r]], g = fineBox(job, box, [5, 5, 5], memory), v = 0;
          if (!g) { open = true; break; }
          for (var s = 0; s < g.data.length; s++) if (g.data[s] > v) v = g.data[s];
          known[sig] = v;
        }
        if (known[sig] >= 1) yes++;
        if (known[sig] > top) top = known[sig];
      }
      if (open) continue;
      state[i] = 2 * yes > places.length ? 3 : 1; peak[i] = top;
    }
    return { state: state, peak: peak };
  }
  // Does what hardens around the lowest place of an exposure reach the glass? A fine box from there down to the glass
  // (null when too many exposures lie near for a quick look): { joins, box, gap: the height of the centre of the line above the glass, size }
  // size: [width, height] of the line where it is not its own (a line that hardens only with its neighbours)
  function anchorBox(job, p, memory, size) {
    var a = p.a || p.at, b = p.b || p.at, h = size ? size[1] : p.height !== undefined ? p.height : p.length, w = size ? size[0] : p.width;
    var pt = a[2] === b[2] ? [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, a[2]] : a[2] < b[2] ? a : b;
    var box = [[pt[0] - 1.5 * w, pt[1] - 1.5 * w, 0], [pt[0] + 1.5 * w, pt[1] + 1.5 * w, pt[2] + h / 2]];
    var g = fineBox(job, box, [13, 13, Math.min(49, Math.max(9, Math.ceil(8 * box[1][2] / h) + 1))], memory);
    if (!g) return null;
    var yes = floods(g, function (x, y, z) { return Math.pow((x - pt[0]) / (w / 2 + g.cell[0]), 2) + Math.pow((y - pt[1]) / (w / 2 + g.cell[1]), 2) + Math.pow((z - pt[2]) / (h / 2 + g.cell[2]), 2) <= 1; },
      function (x, y, z, kz) { return kz === 0; });
    return { joins: yes, box: box, gap: pt[2], size: [w, h] };
  }
  /* groundOf: a job of which no exposure reaches the glass by its own size holds nowhere when the lowest ones do not reach
   * it either where doses add up. Whatever its size that takes a look at a few places only: the exposures that end lowest
   * (at most three of them, spread over the job), in a fine box down to the glass each.
   * Returns { boxes, reaches: true (at least one does), false (none), null (not looked at) }. */
  function groundOf(job, memory) {
    var all = job.segments.concat(job.dots || []), lowest = Infinity, k, e, h, end, at = [], boxes = [], made;
    function endOf(e) { h = e.height !== undefined ? e.height : e.length; return (e.at ? e.at[2] : Math.min(e.a[2], e.b[2])) - h / 2; }
    for (k = 0; k < all.length; k++) { e = all[k]; if (e.width > 0 && !e.glass) { end = endOf(e); if (end < lowest) lowest = end; } }
    if (!isFinite(lowest) || !memory) return { boxes: boxes, reaches: null };
    for (k = 0; k < all.length; k++) { e = all[k]; if (e.width > 0 && !e.glass && endOf(e) <= lowest + 1e-3) at.push(e); }
    var look = [at[0], at[at.length >> 1], at[at.length - 1]].filter(function (q, i, l) { return l.indexOf(q) === i; });
    for (k = 0; k < look.length; k++) {
      made = anchorBox(job, look[k], memory);
      if (!made) return { boxes: boxes, reaches: null };
      e = { what: "anchor", at: [0, 1, 2].map(function (x) { return (made.box[0][x] + made.box[1][x]) / 2; }), joins: made.joins, line: look[k].line == null ? null : look[k].line, gap: made.gap, size: made.size };
      if (look[k].file != null) { e.file = look[k].file; e.mainLine = look[k].mainLine == null ? null : look[k].mainLine; }
      boxes.push(e);
      if (made.joins) return { boxes: boxes, reaches: true, first: look[k], lowest: lowest };
    }
    return { boxes: boxes, reaches: false, first: look[0], lowest: lowest };
  }
  /* linksOf: which exposures hold on the glass, read from the lines themselves and from fine boxes.
   *  - An exposure that hardens and reaches the glass by its own size stays.
   *  - Sure links: the pieces of one path that follow each other; two exposures whose own cross-sections (width x
   *    height, as ellipses) overlap; the lines of a hatched fill that holds together in its fine box.
   *  - Every part that these leave without a hold is looked at where it comes closest to each of its neighbours, beside
   *    it and above or below it, and to the glass: further away than LINK_NEAR times the sizes of the two lines, nothing
   *    joins; closer, a fine box of the dose field there (joinBox, anchorBox) says whether they harden into one. Places
   *    with the same gap, the same doses and the same angle are one case. In one case the time between the two passes
   *    decides (the resist forgets): the places are put in that order, the box is taken at the first and at the last, and
   *    halfway between a yes and a no, so that a plate of thousands of lines needs a handful of boxes (at most LINK_BOXES).
   *  - A part stays when a chain of joins leads from it to the glass, however many parts lie between.
   * weak: what weakOf found, or null: an exposure that hardens only with its neighbours is one of these exposures too, with
   * the size of a line that has the net dose found there, and all its links are looked at in boxes.
   * Returns null when the job is too large for this look, else { state: for each segment, then each dot: 0 does not
   * harden or lies in the glass, 1 stays, 2 has no hold, 3 not decided; boxes: [{ what: "join" | "anchor", at, joins,
   * line }], loose: { n: parts without hold, first: an exposure of the first } }. */
  var LINK_NEAR = 2.5, LINK_BOXES = 48;
  function linksOf(job, fills, memory, weak) {
    var segs = job.segments, dots = job.dots || [], nS = segs.length, n = nS + dots.length, M = job.model, i, j, k, e, o;
    function P(i) { return i < nS ? segs[i] : dots[i - nS]; }
    function pa(e) { return e.a || e.at; }
    function pb(e) { return e.b || e.at; }
    var hard = new Uint8Array(n), W = new Float64Array(n), H = new Float64Array(n), soft = new Uint8Array(n), G = 0, GZ = 0, nHard = 0;
    for (i = 0; i < n; i++) {
      e = P(i);
      if (e.glass) continue;
      if (e.width > 0) { W[i] = e.width; H[i] = e.height !== undefined ? e.height : e.length; }
      else if (weak && weak.state[i] === 3) {
        // (the size of a line whose centre alone gets that net dose; at least half the focus, for the boxes)
        var q0 = i < nS && e.speed > 0 ? M.lineQ(e.speed) : 0, sz = M.optics.lineSize((Math.max(1.0001, weak.peak[i]) + q0) / (1 + q0), q0) || { width: 0, height: 0 };
        W[i] = Math.max(0.5 * M.optics.gauss.w0, sz.width); H[i] = Math.max(0.5 * M.optics.gauss.zR, sz.height); soft[i] = 1;
      } else continue;
      hard[i] = 1; nHard++;
      if (W[i] > G) G = W[i];
      if (H[i] > GZ) GZ = H[i];
    }
    if (!nHard || nHard > 60000) return null;
    var parent = new Int32Array(n);
    for (i = 0; i < n; i++) parent[i] = i;
    function root(i) { while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; } return i; }
    var held = new Uint8Array(n);
    function join(i, j) { i = root(i); j = root(j); if (i !== j) { parent[j] = i; if (held[j]) held[i] = 1; } }
    // the pieces of one path that follow each other
    for (i = 1; i < nS; i++) if (hard[i] && hard[i - 1] && segs[i].event === segs[i - 1].event &&
      Math.abs(segs[i].a[0] - segs[i - 1].b[0]) + Math.abs(segs[i].a[1] - segs[i - 1].b[1]) + Math.abs(segs[i].a[2] - segs[i - 1].b[2]) < 1e-6) join(i - 1, i);
    // the lines of a fill that holds together
    // (a fill that is solid, or whose layers joined in its fine box, is one part whether or not it starts on the glass:
    //  whether it holds on the glass is then one question, asked in a fine box under its lowest line)
    var inFill = new Uint8Array(n), firsts = [];
    fills.forEach(function (fill) {
      if (!fill.looked || !(fill.closed || fill.joins === true) || fill.flags.length !== nS) return;
      var first = -1;
      for (var i = 0; i < nS; i++) if (fill.flags[i] && hard[i]) { inFill[i] = 1; if (first < 0) first = i; else join(first, i); }
      if (first >= 0) firsts.push([fill, first]);
    });
    var near = neighbours(P, n, function (i) { return hard[i] === 1; }, G, GZ, 1.5e6), MOST = 6e7;
    if (!near) return null;
    function gap(i, j) { var p = P(i), q = P(j); return closest(pa(p), pb(p), pa(q), pb(q), (W[i] + W[j]) / 2, (H[i] + H[j]) / 2); }
    // own cross-sections overlap
    for (i = 0; i < n && near.looked < MOST; i++) {
      if (!hard[i] || inFill[i] || soft[i]) continue;
      near.around(i, function (j) { if (!soft[j] && root(i) !== root(j) && gap(i, j)[0] < 1) join(i, j); });
    }
    if (near.looked >= MOST) return null;
    // what reaches the glass by its own size
    function low(i) { var p = P(i); return Math.min(pa(p)[2], pb(p)[2]); }
    for (i = 0; i < n; i++) if (hard[i] && !soft[i] && low(i) - H[i] / 2 <= TOUCH) held[root(i)] = 1;
    firsts.forEach(function (f) { if (f[0].grounded) held[root(f[1])] = 1; });
    // the parts without a hold, each with the places where it comes closest to its neighbours and to the glass
    var parts = {}, roots = [], r, boxes = [], spent = 0, known = [], links = [], groups = {}, order = [], fades = memory === "fade" && isFinite(M.memoryTime) ? M.memoryTime : memory === "recover" ? M.floorTime : 0;
    for (i = 0; i < n; i++) {
      if (!hard[i]) continue;
      r = root(i);
      if (held[r]) continue;
      if (!parts[r]) { parts[r] = { root: r, ids: [], best: null, glass: null }; roots.push(r); }
      parts[r].ids.push(i);
    }
    // one place where exposure i comes close to exposure j: where on the two, how far, how long between the passes
    function linkAt(i, j, c) {
      var p = P(i), q = P(j), a = pa(p), b = pb(p), qa = pa(q), qb = pb(q), s = c[1], t = c[2], left = -1, u, v, sd = Math.sqrt(c[0]);
      // Lines that run side by side are as close all along: of the middle and of a place near each end the one with the
      // shortest time between the two passes counts (the middle where they are equal)
      for (u = 0; u < 3; u++) {
        var x = u === 0 ? 0.5 : u === 1 ? 0.1 : 0.9, at = [a[0] + (b[0] - a[0]) * x, a[1] + (b[1] - a[1]) * x, a[2] + (b[2] - a[2]) * x], cm = closest(at, at, qa, qb, (W[i] + W[j]) / 2, (H[i] + H[j]) / 2);
        if (Math.sqrt(cm[0]) > sd * 1.001 + 1e-9) continue;
        v = fades ? Math.exp(-Math.abs(p.t0 + (p.t1 - p.t0) * x - q.t0 - (q.t1 - q.t0) * cm[2]) / fades) : 1;
        if (v > left + 1e-3) { left = v; s = x; t = cm[2]; }
      }
      if (left < 0) left = fades ? Math.exp(-Math.abs(p.t0 + (p.t1 - p.t0) * s - q.t0 - (q.t1 - q.t0) * t) / fades) : 1;
      var pt = [a[0] + (b[0] - a[0]) * s, a[1] + (b[1] - a[1]) * s, a[2] + (b[2] - a[2]) * s], qt = [qa[0] + (qb[0] - qa[0]) * t, qa[1] + (qb[1] - qa[1]) * t, qa[2] + (qb[2] - qa[2]) * t];
      var ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = qb[0] - qa[0], vy = qb[1] - qa[1], vz = qb[2] - qa[2], ul = Math.sqrt(ux * ux + uy * uy + uz * uz), vl = Math.sqrt(vx * vx + vy * vy + vz * vz);
      return { i: i, j: j, pt: pt, qt: qt, sd: sd, across: Math.sqrt(Math.pow(pt[0] - qt[0], 2) + Math.pow(pt[1] - qt[1], 2)) / ((W[i] + W[j]) / 2), up: Math.abs(pt[2] - qt[2]) / ((H[i] + H[j]) / 2), left: left,
        cos: ul > 0 && vl > 0 ? Math.abs(ux * vx + uy * vy + uz * vz) / (ul * vl) : -1, inner: (ul === 0 || (s > 0.05 && s < 0.95)) && (vl === 0 || (t > 0.05 && t < 0.95)),
        weaker: Math.min(P(i).ratio, P(j).ratio), stronger: Math.max(P(i).ratio, P(j).ratio), soft: soft[i] + soft[j], n: 0, answer: null };
    }
    var full = true;
    for (k = 0; k < roots.length; k++) {
      o = parts[roots[k]];
      var step = Math.max(1, Math.ceil(o.ids.length / 400)), cand = {};
      for (var u = 0; u < o.ids.length; u += step) {
        if (near.looked > 3 * MOST) { full = false; break; }
        i = o.ids[u];
        var hg = low(i) / (H[i] / 2), count = 0, mine = [];        // the glass: the height of the centre over half the height of the line
        if (!o.glass || hg < o.glass.sd - 1e-9) o.glass = { i: i, j: -1, sd: hg, across: 0, up: hg, left: 1, cos: 1, inner: true, weaker: P(i).ratio, stronger: P(i).ratio, soft: soft[i], n: 0, answer: null };
        near.around(i, function (j) {
          var c = gap(i, j);
          if (!(c[0] < LINK_NEAR * LINK_NEAR)) return;
          count++;
          var rj = root(j);
          if (rj === o.root) return;
          var L = linkAt(i, j, c), key = (held[rj] ? "glass" : rj) + (L.up > L.across ? "|up" : "|side"), was = cand[key];
          if (!was || L.sd < was.sd - 1e-3 || (L.sd < was.sd + 1e-3 && L.left > was.left + 1e-3)) { cand[key] = L; mine.push(L); }
        });
        mine.forEach(function (L) { L.n = count; });
        if (o.glass.i === i) o.glass.n = count;
      }
      if (o.glass && !(o.glass.sd < LINK_NEAR)) o.glass = null;
      if (o.glass) links.push(o.glass);
      for (var c in cand) links.push(cand[c]);
    }
    // the cases: the same gap, doses and angle
    links.forEach(function (L) {
      var key = [L.j < 0 ? "g" : "l", L.across.toFixed(2), L.up.toFixed(2), L.cos.toFixed(1), L.inner ? 1 : 0, L.weaker.toFixed(2), L.stronger.toFixed(2), L.soft].join("|");
      if (!groups[key]) { groups[key] = []; order.push(key); }
      groups[key].push(L);
    });
    order.sort(function (x, y) { return groups[x][0].sd - groups[y][0].sd; });
    function settled(L) { return L.j < 0 ? held[root(L.i)] === 1 : root(L.i) === root(L.j) || (held[root(L.i)] === 1 && held[root(L.j)] === 1); }
    // what a box said about another place: at least as close, as strong and as soon after each other as one that joined; or
    // at most so, as one that did not
    function inferred(L, loosely) {
      for (var q = 0; q < known.length; q++) {
        var K = known[q];
        if ((K.j < 0) !== (L.j < 0)) continue;
        if (K.answer && !loosely && L.across <= K.across + 0.005 && L.up <= K.up + 0.005 && L.weaker >= K.weaker - 1e-9 && L.left >= K.left - 0.004 && L.n >= K.n && L.cos.toFixed(1) === K.cos.toFixed(1) && L.inner >= K.inner && L.soft <= K.soft) return true;
        if (!K.answer && L.stronger <= K.stronger + 1e-9 && (loosely ? L.sd >= K.sd - 1e-6 : L.across >= K.across - 0.005 && L.up >= K.up - 0.005 && L.left <= K.left + 0.004 && L.n <= K.n && L.cos.toFixed(1) === K.cos.toFixed(1) && L.soft >= K.soft)) return false;
      }
      return null;
    }
    function ask(L) {
      if (L.answer !== null) return L.answer;
      var yes = inferred(L, false);
      if (yes !== null) return (L.answer = yes);
      if (boxes.length >= LINK_BOXES || spent > 1.5e6 || !memory) { yes = inferred(L, true); return (L.answer = yes); }
      var p = P(L.i), made, at, size, wide;
      if (L.j < 0) {
        var down = anchorBox(job, p, memory, soft[L.i] ? [W[L.i], H[L.i]] : null);
        if (!down) return null;
        yes = down.joins; at = down.box; size = down.size; wide = down.gap; spent += 5000;
      } else {
        made = joinBox(job, p, P(L.j), L.pt, L.qt, [W[L.i], H[L.i]], [W[L.j], H[L.j]], memory);
        if (!made) return null;
        yes = made.joins; at = made.box; spent += made.samples; size = [Math.min(W[L.i], W[L.j]), Math.min(H[L.i], H[L.j])];
        wide = Math.sqrt(Math.pow(L.pt[0] - L.qt[0], 2) + Math.pow(L.pt[1] - L.qt[1], 2) + Math.pow(L.pt[2] - L.qt[2], 2));
      }
      // gap: for a join the distance of the two lines there, centre to centre; for an anchor the height of the centre of
      // the line above the glass. size: [width, height] of the thinner of the two lines (µm)
      made = { what: L.j < 0 ? "anchor" : "join", at: [0, 1, 2].map(function (x) { return (at[0][x] + at[1][x]) / 2; }), joins: yes, line: p.line == null ? null : p.line, gap: wide, size: size };
      if (p.file != null) { made.file = p.file; made.mainLine = p.mainLine == null ? null : p.mainLine; }
      boxes.push(made); L.answer = yes; known.push(L);
      return yes;
    }
    order.forEach(function (key) {
      var list = groups[key].filter(function (L) { return !settled(L); }), lo = 0, hi = list.length - 1, q, mid;
      if (!list.length) return;
      // the strongest first: the shortest time between the passes, then the most neighbours (then a place beside what stays)
      list.forEach(function (L) { L.to = L.j >= 0 && held[root(L.j)] ? 1 : 0; });
      list.sort(function (x, y) { return (Math.abs(y.left - x.left) > 1e-3 ? y.left - x.left : 0) || y.n - x.n || y.to - x.to; });
      var first = ask(list[0]);
      if (first === false) { for (q = 0; q < list.length; q++) list[q].answer = false; return; }
      if (first === true && hi > 0) {
        var last = ask(list[hi]);
        if (last === true) for (q = 0; q < list.length; q++) list[q].answer = true;
        else if (last === false) {
          while (hi - lo > 1 && (list[lo].left - list[hi].left > 0.01 || list[lo].n > list[hi].n)) {
            mid = (lo + hi) >> 1; q = ask(list[mid]);
            if (q === null) break;
            if (q) lo = mid; else hi = mid;
          }
          for (q = 0; q <= lo; q++) list[q].answer = true;
          for (q = hi; q < list.length; q++) list[q].answer = false;
          if (hi - lo > 1 && list[lo].left - list[hi].left <= 0.01) for (q = lo + 1; q < hi; q++) list[q].answer = false;      // (the same time: the few more neighbours of the middle do not count)
        }
      }
      for (q = 0; q < list.length; q++) if (list[q].answer === true) { if (list[q].j < 0) held[root(list[q].i)] = 1; else join(list[q].i, list[q].j); }
    });
    // the outcome: a part stays when it holds, in the end, on something that reaches the glass; one that a place not
    // looked at may still connect to something that stays is not decided; every other part has no hold
    var maybe = {}, moved = true, open = links.filter(function (L) { return L.answer === null && !settled(L); });
    while (moved) {
      moved = false;
      for (k = 0; k < open.length; k++) {
        i = root(open[k].i); j = open[k].j < 0 ? -1 : root(open[k].j);
        var a = held[i] || maybe[i], b = j < 0 || held[j] || maybe[j];
        if (b && !a) { maybe[i] = moved = true; } else if (a && !b) { maybe[j] = moved = true; }
      }
    }
    var state = new Uint8Array(n), nLoose = 0, firstLoose = null, counted = {};
    for (i = 0; i < n; i++) {
      if (!hard[i]) continue;
      r = root(i);
      state[i] = held[r] ? 1 : maybe[r] || !full ? 3 : 2;
      if (state[i] === 2 && !counted[r]) { counted[r] = true; nLoose++; if (firstLoose === null) firstLoose = P(i); }
    }
    return { state: state, boxes: boxes, loose: { n: nLoose, first: firstLoose }, parts: roots.length, inferred: known.length > 0, size: [W, H] };
  }

  var RANK = { note: 0, good: 1, warning: 2, error: 3 };

  /**
   * The print report in plain words. developed: the result of develop(), or null.
   * Returns [{ level, title, text, line, code }]: the verdict first (code "verdict": does the print stand, in
   * part, or not at all), then errors, warnings, the job, what is good, notes, and one sentence about the
   * simulation (code "about") last. When the simulated volume cannot follow the lines of the job
   * (field.resolved === false) nothing is concluded from its samples: what stays is taken from the size of
   * each line where that is enough, volumes are given as estimates, and there is no item on loose parts.
   */
  function inspect(job, developed) {
    var out = [], c = job.counts || { ok: 0, under: 0, over: 0 }, nSeg = job.segments.length, nDot = job.dots.length, nExp = nSeg + nDot;
    var M = job.model || model({ objective: job.objective, resist: job.resist }), op = M.optics;
    var memory = developed && developed.field && developed.field.memory ? developed.field.memory : M.memory;
    var forget = isFinite(M.floorTime) ? fmt(M.floorTime * 1e6, 0) + " µs" : null;
    var keep = memory === "keep" || (memory === "fade" && !isFinite(M.memoryTime)), fade = memory === "fade" && !keep && !!forget, fades = fade ? fmtTime(M.memoryTime) : "";
    var cal = calibrationHere(M), i;
    // line: a source line of the main script, or { line, file, mainLine } for a line of an included file (the item
    // then carries file and mainLine too, as the problems of GWL.run do)
    function add(level, title, text, line, code, extra) {
      var item = { level: level, title: title, text: text, line: line == null ? null : typeof line === "object" ? line.line : line, code: code || "" };
      if (line && typeof line === "object" && line.file != null) { item.file = line.file; item.mainLine = line.mainLine == null ? null : line.mainLine; }
      if (extra) for (var x in extra) item[x] = extra[x];
      out.push(item);
      return item;
    }
    // the place of an exposure for add(), and in words
    function refOf(e) { return !e || e.line == null ? null : e.file != null ? { line: e.line, file: e.file, mainLine: e.mainLine } : e.line; }
    function refText(r) { return r && typeof r === "object" ? lineOf(r) : String(r); }
    function sameRef(p, q) { return refText(p) === refText(q); }
    // what the exposures of this job are called (as in plan): the pieces of its paths are line segments
    var one = nSeg && nDot ? "exposure" : nDot ? "point exposure" : "line segment", lone1 = nSeg && nDot ? "exposure" : nDot ? "point" : "line";
    function segLength(e) { var x = e.b[0] - e.a[0], y = e.b[1] - e.a[1], z = e.b[2] - e.a[2]; return Math.sqrt(x * x + y * y + z * z); }
    function list(parts) { return parts.length < 2 ? parts.join("") : parts.slice(0, -1).join(", ") + " and " + parts[parts.length - 1]; }

    /* ---- the job ---- */
    if (nExp) {
      var what = [];
      // (a path of a metre and more is given in metres)
      var fmtPath = function (um) { return um >= 1e6 ? fmt(um / 1e6) + " m" : fmtLen(um); };
      if (nSeg) what.push(plural(nSeg, "line segment") + ", " + fmtPath(job.length) + " of path");
      if (nDot) what.push(plural(nDot, "point exposure"));
      var tw = job.writeTime != null ? job.writeTime : job.duration, tm = job.times || null, rest = [];
      if (tm) {
        // what the rest of the clock is spent on, the largest first; only what counts (a hundredth of the rest)
        var other = [["the interface finder", tm.interface], ["stage moves", tm.stage], ["z-drive moves", tm.zdrive], ["jumps between the lines", tm.jump], ["moves with the laser off", tm.off], ["waiting", tm.wait]]
          .filter(function (p) { return p[1] > 0 && p[1] >= 0.01 * (job.duration - tw); }).sort(function (p, q) { return q[1] - p[1]; });
        for (i = 0; i < other.length; i++) rest.push(fmtTime(other[i][1]) + " for " + other[i][0]);
      }
      // A job larger than the interpreter keeps (job.whole): the numbers of the part that is shown are called that, and
      // the count of the whole job follows ("at least" when the count itself ended early).
      var JW = job.whole && job.whole.drawn ? job.whole : null, least = JW && !JW.complete ? "at least " : "", grand = "";
      if (JW) {
        var wl = [];
        if (JW.paths) wl.push(least + JW.paths + (JW.paths === 1 ? " line" : " lines") + " (" + fmtPath(JW.pathLength) + " of path)");
        if (JW.dots) wl.push(least + plural(JW.dots, "point"));
        grand = " The whole job writes " + wl.join(" and ") + (JW.stagePositions > 1 ? " at " + JW.stagePositions + (JW.complete ? "" : " or more") + " stage positions" : "") +
          ", with the laser on for " + least + fmtTime(JW.writeSeconds) + " (counted without jumps, stage moves and waiting).";
      }
      add("note", "The job", (JW ? "Shown here, and judged in this report, is " + (JW.complete ? "the first " : "at most the first ") + share(JW.drawn.share) + " of the job" + (JW.pathLength > 0 ? " by path length" : "") + ": " : "") +
        what.join(" and ") + ". The laser is on for " + fmtTime(tw) + "; " + (JW ? "this part takes " : "the whole job takes ") + fmtTime(job.duration) +
        (rest.length ? ", with " + list(rest) : !tm && job.duration > tw ? " with jumps, stage moves and waiting" : "") + "." + grand + " Objective: " + M.objective.name + "; resist: " + M.resist.name + ".", null, "job",
        JW ? { shown: { share: JW.drawn.share, complete: !!JW.complete } } : null);
    }
    if (cal) add("note", "Calibration", "This job is judged against your calibration, not against the teaching values of the resist: " +
      list([cal.threshold ? "a single line hardens from " + fmtPc(cal.threshold) + " at " + fmt(cal.referenceSpeed, 0) + " µm/s (the resist's value: " + fmtPc(cal.resistThreshold) + ")" : "",
        cal.damage ? "the damage limit is " + fmtPc(cal.damage) + " (the resist's value: " + fmtPc(cal.resistDamage) + ")" : ""].filter(Boolean)) +
      (cal.other ? ", all of it with the objective of this job (" + M.objective.name + "). For the objective " + M.resist.name + " is made for" + (pick(objectives, M.resist.objective) ? " (" + pick(objectives, M.resist.objective).name + ")" : "") +
        ", whose focus has another size, the model carries your number" + (cal.threshold && cal.damage ? "s" : "") + " over to " + [cal.threshold ? fmtPc(M.calibration.thresholdPercent) : "", cal.damage ? fmtPc(M.calibration.damagePercent) : ""].filter(Boolean).join(" and ") : "") +
      ". " + (cal.threshold ? "The floor power moves in proportion with the threshold; " : "") + "everything else in the model is as before. Powers in this report are relative to these numbers.", null, "calibration");

    /* ---- what plan() found ---- */
    var fs = job.findings || [], s = developed && developed.stats ? developed.stats : null, f = developed ? developed.field : null;
    // a dense hatched fill, looked at in a fine box of its own (fillOf): open when its lines did not merge into a solid
    // fillList: every hatched fill of the job (facts.fills), [] when it was looked for and there is none, null when it was not looked for
    var fillList = s && f && developed.reachesSubstrate ? (nSeg >= 9 ? fillsOf(job, memory).list : []) : null;
    var fill = fillList && fillList.length ? fillOf(job, memory) : null, open = !!(fill && !fill.closed);
    // How far apart the samples lie across the lines (field.across), and whether they can follow the lines of this
    // job. What hardens in an open fill are threads or thin walls (as wide as its lines, or, where the lines
    // harden only together, about the hardened share of the hatch distance). They fall between the samples when
    // they are thinner than two of them, or when the samples lie further apart than half the hatch distance and
    // so beat with the hatch: then, as with any field that cannot follow the lines, nothing is counted from the
    // samples.
    var cellXY = f ? (f.across > 0 ? f.across : Math.max(f.cell[0], f.cell[1])) : 0;
    var thread = open ? (fill.width > 0 ? fill.width : fill.share * fill.a) : 0;
    // (a job with several fills keeps its developed volume: the other fills are followed, and the crumbs of the
    // open one are named as what they are, not counted)
    var hazy = !!(open && !fill.several && fill.share > 0 && f.resolved !== false && (thread < 2 * cellXY || cellXY > fill.a / 2));
    var coarse = !!(f && (f.resolved === false || hazy));
    // what becomes of the lines, read from the lines themselves and from fine boxes: weak (weakOf), linked (linksOf)
    var linked = null, weak = null;
    function lookAtLines() {
      if (s && c.under) {
        // (a weak line of a fill: its fine box has said what becomes of it, unless the layers of the fill do not hold each other)
        var given = new Float32Array(nExp).fill(-1);
        (fillList || []).forEach(function (q) {
          var v = !q.looked ? -1 : !(q.share > 0) ? 0 : q.closed || q.joins === true ? Math.max(1, q.lowest) : -1;
          for (var k = 0; k < nSeg && v >= 0; k++) if (q.flags[k]) given[k] = v;
        });
        try {
          weak = weakOf(job, function (k) { return given[k] >= 0; }, nExp <= 60000, memory);
          for (var i = 0; i < nExp; i++) if (weak.state[i] && given[i] >= 0) { weak.state[i] = given[i] > 0 ? 3 : 1; weak.peak[i] = given[i]; }
        } catch (eW) { weak = null; }
      }
      if (s && developed.reachesSubstrate) { try { linked = linksOf(job, fillList, memory, weak); } catch (eL) { linked = null; } }
    }
    /* A volume that follows the lines can still miss what joins them: the neck between two layers that only just touch is
     * much narrower than a line, and where no sample lies in it the layers above seem to float. So where such a volume
     * lets something wash away, the lines are asked too; when they hold (more than a two-hundredth of the path), what
     * stays is taken from the lines, as in a job whose samples cannot follow them. */
    var necks = false;
    if (s && f && !coarse && s.washedVolume > 0 && developed.reachesSubstrate && nExp <= 20000) {
      lookAtLines();
      var ofPath = 0, saved = 0;
      for (i = 0; linked && i < nSeg; i++) {
        var es = job.segments[i], el = segLength(es), ea = es.glass ? -1 : f.indexAt((es.a[0] + es.b[0]) / 2, (es.a[1] + es.b[1]) / 2, (es.a[2] + es.b[2]) / 2);
        ofPath += el;
        if (ea >= 0 && developed.washed[ea] > 0 && linked.state[i] === 1) saved += el;
      }
      necks = coarse = saved > 0.005 * ofPath;
    }
    /* Weak lines of a job with much empty space between its lines do not count when the samples are judged (most of them
     * leave nothing to follow). Where they harden together all the same, and the samples lie further apart than such a
     * line is wide, they are taken from the lines as well. */
    var faint = false;
    if (s && f && !coarse && c.under && 2 * cellXY > 0.5 * job.model.optics.gauss.w0) {
      if (!weak) lookAtLines();
      for (i = 0; weak && i < nExp && !faint; i++) faint = weak.state[i] === 3;
      coarse = faint;
    }
    var holds = !!(s && developed.reachesSubstrate && s.keptVolume > 0);
    // what the samples cannot follow, in words
    var flat = !!(coarse && !hazy && !necks && !faint && !(2 * cellXY > f.hardest));       // sideways the samples are close enough: it is the height they cannot follow
    var tooFine = !coarse ? "" : faint ? "lines that harden only together with their neighbours" : necks ? "the narrow necks between lines that only just join" : hazy ? "the hatch lines of the fill (" + (fill.width > 0 ? fmtLen(fill.width) + " wide, " : "") + fmtLen(fill.a) + " apart)" :
      flat ? "lines " + fmtLen(f.finestHeight) + " tall (in height the samples lie " + fmtLen(f.cell[2]) + " apart)" : "lines " + fmtLen(f.hardest) + " wide";
    for (i = 0; i < fs.length; i++) {
      var fi = fs[i], ft = fi.message + (fi.hint ? " " + fi.hint : ""), title = fi.title || titleFor(fi.message, fi.code), lvl = fi.level;
      if (fi.code === "not-anchored" && holds && !coarse) {
        // the developed volume holds all the same: say why, in place of "washed away"
        title = "Barely anchored";
        ft = "On its own the lowest hardened line ends " + fmtLen(job.lowest) + " above the glass and would not touch it. In the developed volume a part holds all the same: " +
          "the dose reaches the glass only where strokes meet, cross or lie close together and add up. A contact that thin is not a safe anchor, and equal lines elsewhere wash away. " + (fi.cause ? fi.cause + " " : "") + (fi.hint || "");
      }
      // (a job that exposes nothing: the verdict says it, once)
      if (fi.code === "nothing" && !nExp) continue;
      if (fi.code === "under" && fi.atThreshold) title = "At the threshold";
      add(lvl, title, ft, fi.file != null ? { line: fi.line, file: fi.file, mainLine: fi.mainLine } : fi.line, fi.code || "", fi.routine ? { routine: true } : null);
    }

    /* ---- the dose of single exposures ---- */
    var allGlass = !!(job.glass && job.glass.kind === "all");
    if (nExp && !c.under && !c.over && allGlass) {
      // nothing of the job lies in the resist: no sizes of lines that do not exist, and nothing "good"
      add("note", "Dose", "In resist every " + one + " would be inside the writing window (" + (job.ratios.max / job.ratios.min < 1.02 ? fmt(job.ratios.max) : fmt(job.ratios.min) + " to " + fmt(job.ratios.max)) +
        " × the threshold dose, and below the damage limit). Here none of them lies in the resist.", null, "dose");
    } else if (nExp && !c.under && !c.over) {
      var r0 = job.ratios.min, r1 = job.ratios.max, w = [Infinity, 0], h = [Infinity, 0], e, k;
      // the sizes are those of the job's own lines (the contour of the net dose), the same as in the numbers of the page;
      // every line is looked at, and lines lost in the glass have no size
      for (k = 0; k < nSeg; k++) { e = job.segments[k]; if (e.width > 0 && !e.glass) { w[0] = Math.min(w[0], e.width); w[1] = Math.max(w[1], e.width); h[0] = Math.min(h[0], e.height); h[1] = Math.max(h[1], e.height); } }
      var range = function (v) { return v[1] / v[0] >= 1.02 ? fmtLen(v[0]) + " to " + fmtLen(v[1]) : fmtLen(v[1]); };
      // more dose than a line can get at the reference speed below the damage limit: the window is the model's only
      var vRef = M.resist.referenceSpeed, mostAtRef = M.lineRatio(M.window(vRef).damage, vRef), far = r1 > mostAtRef * 1.0001;
      var txt = (nExp === 1 ? "The " + one : "Every " + one) + " is inside " + (far ? "the model's window" : cal ? "the writing window of your calibration" : "the writing window") + ": " +
        (r1 / r0 < 1.02 ? fmt(r1) : fmt(r0) + " to " + fmt(r1)) + " × the threshold dose, and below the damage limit.";
      if (far) txt += " The damage limit of this model is a power and does not depend on the time (a teaching rule), so it allows up to " + fmt(r1) + " × the threshold dose here, where at " +
        fmt(vRef, 0) + " µm/s it stops at " + fmt(mostAtRef) + " ×. A real resist burns earlier at such a dose.";
      if (nSeg && w[1] > 0) txt += " A single line hardens about " + range(w) + " wide and " + range(h) + " tall: taller than wide, like the focus.";
      else if (nDot) { var vx = job.dots[0]; for (k = 1; k < nDot; k++) if (job.dots[k].ratio > vx.ratio) vx = job.dots[k]; if (vx.width > 0) txt += " A voxel comes out about " + fmtLen(vx.width) + " wide and " + fmtLen(vx.length) + " long."; }
      // lines centred in the glass: only their tops are in the resist
      if (job.glass && job.glass.sunk && job.glass.sunk.all) txt += " These sizes are those of a line in free resist: here every line is centred below the surface of the glass, and at most the top " + fmtLen(job.glass.sunk.above) + " of it lies in the resist.";
      add(far ? "note" : "good", "Dose", txt, null, "dose");
    }
    if (nExp && job.lowest != null && job.lowest <= TOUCH && !developed)
      add("good", "Anchored", "The first layer reaches the glass" + (job.bounds[0][2] < 0 ? " and starts " + fmtLen(-job.bounds[0][2]) + " inside it, which anchors the structure" : "") +
        ". Whether every part is connected to it is decided by the developed 3D view.", null, "anchored");

    // the fill holds together (solid, or its layers joined in the fine box) and starts on the glass: its lines stay
    var fillHolds = !!(fill && (fill.closed || fill.joins === true) && fill.grounded);
    // the same for every fill of the job, line by line (1: a line of a fill that holds together and starts on the glass)
    var inHeld = null, nHeldFills = 0;
    function holdFill(q) {
      if (!inHeld) inHeld = new Uint8Array(nSeg);
      nHeldFills++;
      for (var k = 0; k < nSeg; k++) if (q.flags[k]) inHeld[k] = 1;
    }
    (fillList || []).forEach(function (q) { if (q.looked && (q.closed || q.joins === true) && q.grounded) holdFill(q); });
    // every line that hardens belongs to a fill whose layers do not touch each other in its fine box: then the lines above the
    // glass have nothing to hold on, also in a job too large for a look at each line (linksOf)
    var fillApart = !!(open && !fill.several && fill.joins === false && fill.share > 0 && fill.grounded && !nDot);
    for (i = 0; i < nSeg && fillApart; i++) if (job.segments[i].width > 0 && !job.segments[i].glass && !fill.flags[i]) fillApart = false;
    // the fill is most of the job, and its lines are threads that hold neither each other nor the layer below
    var threads = !!(open && fill.b !== null && (fill.joins === false || !(fill.share > 0)) && fill.length >= 0.5 * job.length);

    /* ---- what each exposure becomes ----
     * by length of path (points by number): [0 does not harden, 1 stays, 2 washes away, 3 in the glass,
     * 4 not decided, 5 below the threshold and not counted].
     * From the developed volume at the middle of each exposure when it follows the lines. Otherwise, and for
     * lines thinner than its samples can follow, from sizes and from fine boxes: a line that hardens and reaches the glass
     * stays, and so does a line of a hatched fill that holds together and starts on the glass; a line that hardens higher
     * up is what linksOf found, and one below the threshold what weakOf found (with nothing near enough to add to it, it stays liquid). */
    // Every segment and every point is visited: a count of the report is a count of the job, not of a sample of it.
    // (linked: what linksOf found for a job the samples cannot follow: 1 stays, 2 has no hold, 3 not decided)
    // The fate of every exposure, as this report takes it (r.of, one number for each segment and then each point):
    // 0 it does not harden, 1 it stays, 2 it washes away, 3 it lies in the glass, 4 it hardens and what holds it is not
    // decided, 5 too weak alone in a volume whose samples cannot say whether neighbours harden it.
    function fates() {
      var r = { len: [0, 0, 0, 0, 0, 0], total: 0, pts: [0, 0, 0, 0, 0, 0], hard: 0, reach: 0, held: 0, helped: 0 }, seg = job.segments, k, e, at, wl, lone, touch, ls, c, inF;
      r.of = new Uint8Array(seg.length + job.dots.length);
      for (k = 0; k < seg.length; k++) {
        e = seg[k]; wl = segLength(e); r.total += wl;
        if (e.glass) { r.len[3] += wl; r.of[k] = 3; continue; }
        lone = e.width > 0; touch = lone && Math.min(e.a[2], e.b[2]) - e.height / 2 <= TOUCH;
        if (lone) { r.hard++; if (touch) r.reach++; }
        if (coarse || !f || (lone && e.width < f.finest)) {
          ls = linked ? linked.state[k] : 0; inF = !!(inHeld && inHeld[k]);
          if (lone && !touch && ls === 1 && !inF) r.held++;      // (the lines of a fill that holds are named with the fill)
          c = touch || inF || ls === 1 ? 1 : ls === 2 || (lone && !linked && coarse && fillApart) ? 2 : lone || ls === 3 ? 4 : !coarse || (weak && weak.state[k] === 1) ? 0 : 5;
          if (coarse && !lone && !inF && (c === 1 || c === 2 || c === 4)) r.helped++;     // (it hardens with its neighbours, not alone)
          if (c === 2 && !linked && r.lost === undefined) r.lost = k;       // the first line without a hold (linksOf names its own)
          r.len[c] += wl; r.of[k] = c; continue;
        }
        at = f.indexAt((e.a[0] + e.b[0]) / 2, (e.a[1] + e.b[1]) / 2, (e.a[2] + e.b[2]) / 2);
        c = at < 0 ? 4 : developed.kept[at] > 0 ? 1 : developed.washed[at] > 0 ? 2 : 0;
        r.len[c] += wl; r.of[k] = c;
      }
      for (k = 0; k < job.dots.length; k++) {
        e = job.dots[k];
        if (e.glass) { r.pts[3]++; r.of[seg.length + k] = 3; continue; }
        lone = e.width > 0; touch = lone && e.at[2] - e.length / 2 <= TOUCH;
        if (lone) { r.hard++; if (touch) r.reach++; }
        if (coarse || !f || (lone && e.width < f.finest)) {
          ls = linked ? linked.state[seg.length + k] : 0;
          if (lone && !touch && ls === 1) r.held++;
          c = touch || ls === 1 ? 1 : ls === 2 ? 2 : lone || ls === 3 ? 4 : !coarse || (weak && weak.state[seg.length + k] === 1) ? 0 : 5;
          if (coarse && !lone && (c === 1 || c === 2 || c === 4)) r.helped++;
          r.pts[c]++; r.of[seg.length + k] = c; continue;
        }
        at = f.indexAt(e.at[0], e.at[1], e.at[2]);
        c = at < 0 ? 4 : developed.kept[at] > 0 ? 1 : developed.washed[at] > 0 ? 2 : 0;
        r.pts[c]++; r.of[seg.length + k] = c;
      }
      return r;
    }
    // what is lost before development: the part of the path that does not harden or lies in the glass
    function lostText(fa) {
      var parts = [];
      if (nSeg && fa.total > 0) {
        if (fa.len[0] > 0.005 * fa.total) parts.push(share(fa.len[0] / fa.total) + " does not harden");
        if (fa.len[3] > 0.005 * fa.total && !(job.glass && job.glass.kind === "start" && 3 * job.glass.lengthShare <= 1 + THIRD)) parts.push(share(fa.len[3] / fa.total) + " lies in the glass");
        if (parts.length) return " Of the written path, " + list(parts) + ".";
      } else if (nDot) {
        if (fa.pts[0]) parts.push(fa.pts[0] + " do" + (fa.pts[0] === 1 ? "es" : "") + " not harden");
        if (fa.pts[3] && !(job.glass && job.glass.kind === "start")) parts.push(fa.pts[3] + " lie" + (fa.pts[3] === 1 ? "s" : "") + " in the glass");
        if (parts.length) return " Of the " + plural(nDot, "point exposure") + ", " + list(parts) + ".";
      }
      return "";
    }
    /* The facts of the verdict: what a page, a picture and a lesson read, so that all of them say the same (MODEL.md, section 10).
     * partsCounted: false, the pieces that wash away are not counted, here or anywhere else. sampleAcross, sampleHeight: how
     * far apart the samples of the simulated volume lie (µm), the numbers this report prints. */
    var verdict = null, facts = { verdict: "none", resolved: null, keptVolume: null, washedVolume: null, washedParts: null, keptShare: null, estimate: false, partsCounted: false, basis: "none" };
    if (f) { facts.sampleAcross = cellXY; facts.sampleHeight = f.cell[2]; }
    var counted = null;                                                // what fates() found, once the job is developed
    /* What becomes of every exposure, for a picture and a table that show what this report says:
     * facts.fates, one entry for each of job.segments, and facts.dotFates, one for each of job.dots (both not
     * enumerable): 1 it stays on the glass, 0 it is not there after development (it washed away, or nothing of it
     * hardened, or it lies in the glass), 2 not known (this report does not decide it). They follow the verdict:
     *  - "nothing": every one 0. "stands": every exposure that hardens 1. "unknown": every one that may harden 2, also
     *    those that reach the glass, because the report does not judge the job; what surely stays liquid or lies in the
     *    glass is 0 there too. "part": line by line, as follows, and at least one is 1;
     *  - from a volume that follows the lines (basis "field"): a line stays when at least a tenth of the samples
     *    along it lie in polymer that stays, or one sample beside it (a line that crosses the surface is looked at
     *    from the surface up); an exposure below the threshold must lie in such polymer over half of its length; a line
     *    outside the volume is not known, and neither is a line thinner than the samples can follow that neither
     *    reaches the glass nor lies in polymer that stays;
     *  - otherwise from the fates this report counted (fateCodes: 1 stays; 2 without a hold, 0 does not harden and
     *    3 in the glass are not there; 4 and 5 are not known);
     *  - without a development, and for a chosen volume that does not reach the glass, nothing is known. */
    function fatesFor() {
      var seg = job.segments, dots = job.dots, of = new Uint8Array(seg.length), ofDots = new Uint8Array(dots.length), k, e, c;
      Object.defineProperty(facts, "fates", { value: of, enumerable: false, writable: true, configurable: true });
      Object.defineProperty(facts, "dotFates", { value: ofDots, enumerable: false, writable: true, configurable: true });
      if (!counted || !developed || !f) { of.fill(2); ofDots.fill(2); return; }
      if (facts.verdict === "nothing") return;                         // nothing stays, or nothing hardens: every line goes
      if (!developed.reachesSubstrate) { of.fill(2); ofDots.fill(2); return; }
      var codes = counted.of, nS = seg.length, stands = facts.verdict === "stands", open = facts.verdict === "unknown";
      if (facts.basis !== "field") {
        var plain = function (c) { return c === 0 || c === 3 ? 0 : open ? 2 : c === 1 ? 1 : c === 4 ? (stands ? 1 : 2) : c === 5 ? 2 : 0; };
        for (k = 0; k < nS; k++) of[k] = plain(codes[k]);
        for (k = 0; k < dots.length; k++) ofDots[k] = plain(codes[nS + k]);
        return;
      }
      var nx = f.dims[0], ny = f.dims[1], nz = f.dims[2], kept = developed.kept, b0 = f.box[0], b1 = f.box[1], cell = f.cell;
      // is there polymer that stays at the sample nearest to this place, or one sample beside it? (-1: outside the volume)
      function held(x, y, z) {
        if (x < b0[0] - cell[0] || x > b1[0] + cell[0] || y < b0[1] - cell[1] || y > b1[1] + cell[1] || z > b1[2] + cell[2]) return -1;
        var i = Math.round((x - b0[0]) / cell[0]), j = Math.round((y - b0[1]) / cell[1]), kz = Math.round((z - b0[2]) / cell[2]), a, b, d, ii, jj, kk;
        for (d = -1; d <= 1; d++) for (b = -1; b <= 1; b++) for (a = -1; a <= 1; a++) {
          ii = i + a; jj = j + b; kk = kz + d;
          if (ii < 0 || jj < 0 || kk < 0 || ii >= nx || jj >= ny || kk >= nz) continue;
          if (kept[ii + nx * (jj + ny * kk)] > 0) return 1;
        }
        return 0;
      }
      for (k = 0; k < nS; k++) {
        e = seg[k];
        if (e.glass && !allGlass) continue;                            // written into the glass: nothing of it is there (but where all of them are, and their light together hardens the resist above)
        var len = segLength(e), m = Math.max(2, Math.min(40, Math.ceil(len / (2 * cell[0])))), nIn = 0, nHeld = 0, q, u, h;
        for (q = 0; q <= m; q++) {
          u = q / m; h = held(e.a[0] + u * (e.b[0] - e.a[0]), e.a[1] + u * (e.b[1] - e.a[1]), Math.max(0, e.a[2] + u * (e.b[2] - e.a[2])));
          if (h >= 0) nIn++;
          if (h > 0) nHeld++;
        }
        c = !nIn ? 2 : (e.width > 0 || e.glass ? 10 : 2) * nHeld >= m + 1 ? 1 : 0;
        if (c === 0 && stands && e.width > 0 && !e.glass) c = 1;       // (everything that hardened stays)
        // a line thinner than the samples can follow: its own size says whether it reaches the glass; elsewhere
        // samples that show nothing there do not show that nothing is there
        if (c === 0 && e.width > 0 && e.width < f.finest) c = Math.min(e.a[2], e.b[2]) - e.height / 2 <= TOUCH || stands ? 1 : 2;
        of[k] = c;
      }
      for (k = 0; k < dots.length; k++) {
        e = dots[k];
        if (e.glass && !allGlass) continue;
        c = held(e.at[0], e.at[1], Math.max(0, e.at[2]));
        c = c < 0 ? 2 : c;
        if (c === 0 && stands && e.width > 0 && !e.glass) c = 1;
        if (c === 0 && e.width > 0 && e.width < f.finest) c = e.at[2] - e.length / 2 <= TOUCH || stands ? 1 : 2;
        ofDots[k] = c;
      }
    }

    // a job the samples cannot follow: what holds what is read from the lines themselves and from fine boxes
    if (coarse && !necks && !faint) lookAtLines();
    // a fill that holds together but starts a little above the glass, in a job too large for linksOf: do its lowest lines reach
    // the glass where doses add up? (under: what the fine boxes there found)
    var under = null;
    if (s && coarse && developed.reachesSubstrate && !linked && fill && (fill.closed || fill.joins === true) && !fill.grounded) {
      under = groundOf(job, memory);
      if (under.reaches && fill.flags[job.segments.indexOf(under.first)]) { fillHolds = true; holdFill(fill); }
    }
    if (s) {
      var K = s.keptVolume, W = s.washedVolume, fa = fates(), lost = lostText(fa);
      // the reason behind each fate, as the texts of this report count it (not enumerable: one number for each
      // exposure, the segments first; what a picture and a table need is facts.fates, see fatesFor below)
      Object.defineProperty(facts, "fateCodes", { value: fa.of, enumerable: false, writable: true, configurable: true });
      counted = fa;
      // is the simulated volume the whole job, or a part of it?
      var bx = f ? f.box : null, jb = job.bounds, whole = !bx || !nExp || (bx[0][0] <= jb[0][0] + 1e-6 && bx[0][1] <= jb[0][1] + 1e-6 && bx[1][0] >= jb[1][0] - 1e-6 && bx[1][1] >= jb[1][1] - 1e-6 && bx[1][2] >= jb[1][2] - 1e-6);
      var here = job.whole ? "In the part of the job that is shown: " + (whole ? "" : "in the simulated volume, ") : whole ? "" : "In the simulated part of the job: ";
      if (job.whole && job.whole.drawn) facts.shown = { share: job.whole.drawn.share, complete: !!job.whole.complete };
      // the source lines of exposures whose middle lies in a cell marked in arr (at most three)
      var linesIn = function (arr) {
        var found = [], seg = job.segments, k, e, at;
        found.thin = 0; found.wide = 0;                // of the exposures found there: thinner than two samples, or not
        if (!f || !arr) return found;
        function note(e) {
          if (e.width >= 2 * cellXY) found.wide++; else found.thin++;
          var r = refOf(e);
          if (found.length < 3 && r !== null && !found.some(function (q) { return sameRef(q, r); })) found.push(r);
        }
        for (k = 0; k < seg.length; k++) {
          e = seg[k]; at = f.indexAt((e.a[0] + e.b[0]) / 2, (e.a[1] + e.b[1]) / 2, (e.a[2] + e.b[2]) / 2);
          if (at >= 0 && arr[at] > 0) note(e);
        }
        for (k = 0; k < job.dots.length; k++) {
          e = job.dots[k]; at = f.indexAt(e.at[0], e.at[1], e.at[2]);
          if (at >= 0 && arr[at] > 0) note(e);
        }
        return found;
      };
      var loose = W > 0 && !coarse ? linesIn(developed.washed) : [];
      // Loose lines thinner than two samples (lines just above the threshold, or weak lines that hardened together):
      // the samples break them into pieces, so what washes away is named, with its volume, and not counted in parts.
      var slim = loose.thin > 0 && !loose.wide && s.washedParts > 1;
      var looseText = loose.length ? " They were written at source line" + (loose.length > 1 ? "s " : " ") + loose.map(refText).join(", ") + (loose.length === 3 ? " (and perhaps more)." : ".") : "";
      // Which rule of the model asks for the power a fill needs to close (fill.closeSum, fill.closeKeep: the same fine box
      // with a resist without a floor, and with one that forgets nothing)
      function fillRules() {
        if (!(fill.closeSum > 0)) return "";
        var later = fill.closeKeep > 0 && (fill.closeAt === null || fill.closeAt - fill.closeKeep >= 1), after = fill.layerGap !== null ? fill.layerGap : fill.lineGap;
        return " It is not the threshold of a single line (" + fmtPc(M.window(fill.speed).threshold) + " at this speed) that asks for so much, but " + (later ? "two other rules" : "another rule") + " of the model (MODEL.md, section 5.3): " +
          "the floor of the resist takes a part of every pass away, so the weak light between the lines leaves little or nothing (if all light simply added up, this fill would close from about " + fmt(fill.closeSum, 0) + " %)" +
          (later ? "; and what a pass leaves fades, with a memory time of " + fmtTime(M.memoryTime) + ", while the line " + (fill.layerGap !== null ? "above" : "beside") + " it is written " + fmtTime(after) + " later (if nothing were forgotten, it would close from about " + fmt(fill.closeKeep, 0) + " %)" : "") + ".";
      }
      // the fill: what the fine box in its middle says, and from which power it closes in this model
      // a warning when the fill explains a loss: nothing hardens in it, its layers do not hold, or (from a volume that
      // follows the lines) something washes away; otherwise a note
      // (one fill of several: what washes away counts against it only when it was written by lines of that fill)
      var mine = !!open;
      if (open && fill.several) {
        var fillLines = {};
        for (i = 0; i < job.segments.length; i++) if (fill.flags[i]) fillLines[job.segments[i].line] = 1;
        mine = loose.length > 0;
        for (i = 0; i < loose.length; i++) if (!fillLines[typeof loose[i] === "object" ? loose[i].line : loose[i]]) mine = false;
      }
      var fillLevel = !open ? "" : threads || !(fill.share > 0) || (coarse ? fill.joins === false || (fill.share < 0.5 && !fill.several) : fill.several ? fill.joins === false || (W > 0 && mine) : W > 0 || fill.share < 0.5) ? "warning" : "note";
      // loose parts that are nothing but the crumbs of the open fill
      var crumbs = !!(open && fillLevel === "warning" && mine);
      var fillFacts = !open ? "" : "in a fine box in the middle of " + (fill.several ? "that fill " : "the fill ") + (fill.share > 0 ? "only " + share(fill.share) + " of the volume hardens" : "nothing hardens") +
        (fill.joins === false ? ", and the layers do not touch each other there" : "") + ". In this model a fill hatched " + fmtLen(fill.a) + (fill.b !== null ? " by " + fmtLen(fill.b) + " (lines " + fmtLen(fill.a) +
        " apart, layers " + fmtLen(fill.b) + " apart)" : " (one layer)") + (fill.closeAt ? " closes from about " + fmt(fill.closeAt, 0) + " % at " + fmt(fill.speed, 0) + " µm/s with lines as long as these" :
        " does not close at any power below the damage limit") + "; here it is written at " + fmtPc(fill.power) + "." + fillRules() +
        " " + (cal && cal.threshold ? "The floor and the memory time are teaching values of the model (the threshold is yours)" : "The threshold, the floor and the memory time are teaching values of the model") +
        ", not measured on a machine: on a machine a hatched solid can fill at a lower power than here.";

      // a print that stands and is mostly a fill that did not close is no solid: the verdict says so
      // what lifted the job off the glass (ZOffset, FindInterfaceAt or the z-drive), as the finding "Not anchored" tells it
      var liftedText = "";
      for (i = 0; i < fs.length; i++) if (fs[i].code === "not-anchored" && fs[i].cause) liftedText = " " + fs[i].cause.replace("before this line was written", "before the lowest line was written");
      var softFill = !!(open && !fill.several && fill.share > 0 && fill.length >= 0.5 * job.length);
      var notSolid = !softFill ? "" : (fill.length >= 0.9 * job.length ? " It is not a solid: only " + share(fill.share) + " of the volume of the fill" : " Its hatched fill is not a solid: only " + share(fill.share) + " of the volume of the fill") + " hardens, and between its lines the resist stays liquid (see below).";
      var softText = fillHolds || !coarse || !softFill ? notSolid :
        " Most of this job is a hatched fill, and it did not close: in a fine box in its middle only " + share(fill.share) + " of the volume hardens" + (fill.joins === false ? ", as single threads" : "") + " (see below).";
      var standsTitle = softFill && fillLevel === "warning" ? "The print stands, but the fill did not close" : "The print stands";

      // A job that lies in the glass altogether: samples that harden in the surface plane only are at most a film
      // thinner than the samples lie apart in height (where the light of neighbouring lines adds up). That is no print.
      var film = 0;
      if (allGlass && f && !coarse && K + W > 0 && Math.abs(f.box[0][2]) < 1e-9) {
        film = K + W;
        for (i = f.dims[0] * f.dims[1]; i < developed.kept.length && film; i++) if (developed.kept[i] > 0 || developed.washed[i] > 0) film = 0;
        if (film) { K = 0; W = 0; facts.film = film; }
      }
      // basis: what the verdict rests on: "field" the developed volume of the whole job; "boxes" fine boxes of the dose
      // field at the places given in boxes; "lines" the sizes of the lines alone; "none" there is no verdict
      facts.resolved = !coarse; facts.keptVolume = K; facts.washedVolume = W; facts.washedParts = film ? 0 : s.washedParts; facts.estimate = coarse; facts.basis = coarse ? "none" : "field";
      // The volume of a job that hangs far above the glass starts above the surface (job.fieldBox). When it holds the whole
      // job, nothing of the job comes near the glass, and that is a verdict; a box that somebody chose elsewhere is none.
      var floats = !developed.reachesSubstrate && job.fieldBox[0][2] > 0 && f.box[0][2] <= job.fieldBox[0][2] + 1e-6;
      if (!developed.reachesSubstrate && !floats) {
        add("warning", "Development", "The simulated volume does not reach down to the substrate, so nothing in it can be attached. Choose a box that starts at the glass.", null, "development");
        verdict = ["note", "No verdict", "The simulated volume does not reach the substrate, so it cannot say what stays."]; facts.verdict = "none"; facts.basis = "none";
      } else if (coarse) {
        /* ---- the samples cannot follow the lines: no verdict from them ---- */
        var rough = f.finest >= cellXY && !hazy;                                          // at least one sample across a line: a volume is an estimate; less: not even that
        var own = fa.hard ? (fa.reach === fa.hard ? (fa.hard === 1 ? "The " + lone1 + " that hardens reaches" : "Every one of the " + fa.hard + " " + one + "s that harden on their own reaches") + " the glass by its own size" :
          !fa.reach ? (fa.hard === 1 ? "The " + lone1 + " that hardens does not reach the glass by its own size" : "None of the " + fa.hard + " " + one + "s that harden on their own reaches the glass by its own size") :
          fa.reach + " of the " + fa.hard + " " + one + "s that harden on their own reach" + (fa.reach === 1 ? "es" : "") + " the glass by " + (fa.reach === 1 ? "its" : "their") + " own size") : "No " + one + " hardens on its own";
        // the tallest line of the job: a gap to the glass larger than that is not bridged where doses add up
        var tallest = 0, tk;
        for (tk = 0; tk < job.segments.length; tk++) if (!job.segments[tk].glass && job.segments[tk].height > tallest) tallest = job.segments[tk].height;
        for (tk = 0; tk < job.dots.length; tk++) if (!job.dots[tk].glass && job.dots[tk].length > tallest) tallest = job.dots[tk].length;
        // the fine boxes the verdict rests on (the one of the fill, and those of linksOf), named once with their places
        var used = [];
        if (fill && fill.box) used.push({ what: "fill", at: [(fill.box[0][0] + fill.box[1][0]) / 2, (fill.box[0][1] + fill.box[1][1]) / 2, (fill.box[0][2] + fill.box[1][2]) / 2], joins: !!(fill.closed || fill.joins === true), line: fill.line == null ? null : fill.line });
        if (linked) used = used.concat(linked.boxes);
        // no line reaches the glass by its own size, and what holds is still open (a job too large for linksOf): a look under the lowest lines
        var ground = fa.hard && !fa.reach && !fa.held && !fillHolds && !nHeldFills && (fa.len[4] > 0 || fa.pts[4] > 0) && !(fa.len[5] > 0) && !fa.pts[5] ? under || groundOf(job, memory) : under;
        if (ground) used = used.concat(ground.boxes);
        // (the x of a turned job is said as its lines have it; its height is no z of the job, so it is said in words)
        var turnX = job.turnedX === undefined ? null : job.turnedX, tail = turnX === null ? "" : " (x and y as the job counts them, and the height above the glass)";
        var placeOf = function (q) { return "(" + fmt(turnX === null ? q.at[0] : turnX - q.at[0], 1) + ", " + fmt(q.at[1], 1) + ", " + fmt(q.at[2], 1) + ")"; };
        var cannot = "the samples of the simulated volume lie " + fmtLen(cellXY) + " apart and cannot follow " + tooFine + ".";
        var why = used.length ? " Estimated from the size of each line and from " + (used.length === 1 ? "a fine box" : used.length + " fine boxes") + " of the dose field, at " + list(used.slice(0, 3).map(placeOf)) +
            (used.length > 3 ? " µm and elsewhere" : " µm") + tail + ": " + cannot :
          " This is read from the size of each line: " + cannot;
        facts.boxes = used;
        var atMost = false;                                               // "in part at most": how much stays is not counted
        var uncounted = fa.len[5] > 0 || fa.pts[5] > 0, decided = fa.len[4] <= 0.005 * fa.total && !fa.pts[4] && (fa.len[1] > 0 || fa.pts[1] > 0);
        // what linksOf adds: exposures that hold on those that stay, and parts without a hold
        var gone = fa.len[2] > 0.005 * fa.total || fa.pts[2] > 0, noJoin = !!(linked && linked.boxes.some(function (q) { return !q.joins; }));
        var lostFirst = linked ? linked.loose.first : fa.lost !== undefined ? job.segments[fa.lost] : null;
        // why a part has no hold, from the first fine box that found none: under its lowest line (the glass), or where it comes closest to what stays
        var noJoinText = function () {
          var q = null, b;
          for (b = 0; b < linked.boxes.length && q === null; b++) if (!linked.boxes[b].joins) q = linked.boxes[b];
          var sizes = fmtLen(q.size[0]) + " wide and " + fmtLen(q.size[1]) + " tall";
          return q.what === "anchor" ? "under its lowest line the hardened polymer does not reach the glass in a fine box of the dose field (the line is centred " + fmtLen(q.gap) + " above the glass and is " + sizes + ")" :
            "where it comes closest to " + (fa.reach ? "what stays" : "another line") + ", the hardened lines do not join in a fine box of the dose field (they lie " + fmtLen(q.gap) + " apart there, centre to centre; each is " + sizes + ")";
        };
        var helpText = fa.helped ? " " + plural(fa.helped, one) + " below the threshold harden" + (fa.helped === 1 ? "s" : "") + " all the same, together with the neighbours." : "";
        var heldText = fa.held ? " " + (fa.reach ? fa.held + " more hold" + (fa.held === 1 ? "s" : "") + " on them" : plural(fa.held, one) + " hold" + (fa.held === 1 ? "s" : "") + " on the glass through others") +
          ": they follow each other in one path, " + (linked && linked.boxes.some(function (q) { return q.joins; }) ? "their own cross-sections overlap, or they join in a fine box of the dose field." : "or their own cross-sections overlap.") : "";
        // (a job of lines and points: each counted in its own measure, and named only where something of it is lost)
        var goneOf = (fa.len[2] > 0.005 * fa.total ? [share(fa.len[2] / fa.total) + " of the written path"] : []).concat(fa.pts[2] > 0 ? [plural(fa.pts[2], "point exposure")] : []);
        var goneText = gone ? " " + list(goneOf) + (goneOf.length > 1 || (fa.pts[2] > 1 && !(fa.len[2] > 0.005 * fa.total)) ? " harden without a hold and wash away" : " hardens without a hold and washes away") +
          (lostFirst && lostFirst.line != null ? " (the first at source line " + refText(refOf(lostFirst)) + ")" : "") + ": " +
          (!linked ? "the layers of the hatched fill do not touch each other in the fine box in its middle." : noJoin ? noJoinText() + (linked.loose.n > 1 ? "; parts with the same gap or a wider one are taken not to join either." : ".") :
            "nothing lies within " + LINK_NEAR + " times its own size of it.") : "";
        var weakText = uncounted ? " Exposures below the threshold are not counted: whether they harden together with their neighbours cannot be read from these samples." : "";
        var fillText = nHeldFills > 1 ? " " + nHeldFills + " hatched fills hold together in fine boxes in their middles and start on the glass, so their lines stay" + (fa.hard && fa.reach ? " too." : ".") :
          fillHolds || nHeldFills ? " " + (fill && !fill.several ? "The hatched fill" : "One hatched fill") + " holds together in a fine box in its middle and " + (!fillHolds || fill.grounded ? "starts on the glass" : "reaches the glass in a fine box under its lowest lines") + ", so its lines stay" + (fa.hard && fa.reach ? " too." : ".") : "";
        if (decided) {
          // (a fill that holds together and starts on the glass stays, also when it did not close: that it is not a solid is said.
          // Where its layers do not hold each other, linksOf has looked at its lines one by one.)
          var all = !lost && !uncounted && !gone;
          verdict = [all && standsTitle === "The print stands" ? "good" : "warning", all ? standsTitle : "The print stands in part", here + (fa.reach ? own + ", so " + (fa.hard === 1 ? "it stays" : "they stay") + "." : "") + fillText + heldText + helpText + goneText + weakText + (all ? notSolid : softText) + lost + why,
            gone && lostFirst ? refOf(lostFirst) : null];
          facts.verdict = all ? "stands" : "part"; facts.basis = used.length ? "boxes" : "lines";
        } else if (fa.hard && !fa.reach && !fillHolds && !nHeldFills && (!uncounted || floats) && tallest > 0 && job.lowest > tallest) {
          verdict = ["error", "Nothing stays", here + (fa.hard === 1 ? "The " + lone1 + " that hardens does not reach the glass" : "None of the " + fa.hard + " " + one + "s that harden reaches the glass") + ": the lowest ends " + fmtLen(job.lowest) +
            " above it, more than " + (fa.hard === 1 ? "the line" : "the tallest line of this job") + " is tall (" + fmtLen(tallest) + ")." + liftedText + " What does not touch the glass is washed away." + lost + " This is read from the size of each line: " + cannot];
          facts.verdict = "nothing"; facts.basis = "lines";
        } else if (!(fa.len[1] > 0) && !fa.pts[1] && !uncounted && gone && fa.len[4] <= 0.005 * fa.total && !fa.pts[4]) {
          // nothing reaches the glass by its own size, and the fine boxes found no hold either
          verdict = ["error", "Nothing stays", here + own + "." + liftedText + helpText + goneText + lost + why, lostFirst ? refOf(lostFirst) : null];
          facts.verdict = "nothing"; facts.basis = used.length ? "boxes" : "lines";
        } else if (ground && ground.reaches === false) {
          // the lowest lines do not reach the glass, alone or where doses add up: nothing holds, however large the job is
          var q0 = ground.boxes[0];
          verdict = ["error", "Nothing stays", here + own + "." + liftedText + " The lowest ends " + fmtLen(ground.lowest) + " above it, and where doses add up under " + (ground.boxes.length > 1 ? "the lowest lines" : "it") +
            " the hardened polymer does not reach the glass in a fine box of the dose field either (the line is centred " + fmtLen(q0.gap) + " above the glass and is " + fmtLen(q0.size[0]) + " wide and " + fmtLen(q0.size[1]) +
            " tall). What does not touch the glass is washed away, with everything that rests on it." + lost + why, refOf(ground.first)];
          facts.verdict = "nothing"; facts.basis = "boxes";
        } else if (!fa.hard && weak && !uncounted && !(fa.len[1] + fa.len[2] + fa.len[4] > 0) && !fa.pts[1] && !fa.pts[2] && !fa.pts[4]) {
          // every line is too weak alone, and each was looked at: none is near enough to another, or the neighbours do not add enough
          verdict = ["error", "Nothing hardens", here + (nExp === 1 ? "The " + one + " is" : "Every " + one + " is") + " below the threshold" +
            (nExp === 1 ? "." : ", and " + (fill && fill.box ? "in a fine box in the middle of the hatched fill nothing hardens where the lines add up either." : "neighbours do not add enough to harden it either.")) + lost.replace(/^ Of the written path, 100 % does not harden\.$/, "").replace(/^ Of the (\d+) point exposures, \1 do not harden\.$/, "")];
          facts.verdict = "nothing"; facts.basis = fill && fill.box ? "boxes" : "lines";
        } else if (!fa.hard && !(K + W > 0) && !(fill && fill.share > 0)) {
          verdict = ["warning", "Probably nothing hardens", here + "No " + one + " reaches the threshold on its own, " + (fill && fill.box ? "in a fine box in the middle of the hatched fill nothing hardens where the lines add up, " : "") + "and no sample of the simulated volume hardened." + lost + " The samples lie " + fmtLen(cellXY) + " apart, so this is an estimate."];
          facts.verdict = "nothing"; facts.basis = fill && fill.box ? "boxes" : "lines";
        } else if (open && fillLevel === "warning" && fill.length >= 0.5 * job.length && (fa.len[1] > 0 || fa.pts[1] > 0)) {
          // most of the job is a fill that did not close, and what holds its lines is not decided line by line: read from
          // the fine box of the fill, which does follow its lines; how much of it stays is not counted
          atMost = true;
          verdict = ["warning", "The print stands in part at most", here + "Most of this job is a hatched fill, and it did not close: in a fine box in its middle " +
            (!(fill.share > 0) ? "nothing hardens" : "only " + share(fill.share) + " of the volume hardens" + (fill.joins === false ? ", as single threads, and the layers do not touch each other there, so they cannot hold each other" : "")) +
            ". How much of it stays is not counted: the samples of the simulated volume lie " + fmtLen(cellXY) + " apart and cannot follow " + tooFine + "." + lost];
          facts.verdict = "part"; facts.basis = "boxes";
        } else {
          // what really cannot be said: lines that harden only together, or a job too large for a look at each line
          verdict = ["note", "Too coarse for a verdict", here + own + "." + helpText + (fa.hard && !fa.reach ? " Whether anything holds where the doses of neighbours add up cannot be read from samples " + fmtLen(cellXY) + " apart." :
            fa.hard && fa.reach < fa.hard ? " Whether the others rest on polymer that stays cannot be read from samples " + fmtLen(cellXY) + " apart." :
            !fa.hard ? " Whether the " + one + "s harden together cannot be read from samples " + fmtLen(cellXY) + " apart." : "") +
            (fa.hard && !linked ? " The job is too large for a look at each of its lines in the time this page takes for a report: a part of it on its own (one structure, or fewer layers) gets a verdict." :
              linked && (fa.len[4] > 0 || fa.pts[4] > 0) ? (used.length ? " Fine boxes of the dose field were taken at " + plural(used.length, "place") + "; what they leave open is not decided." : " The exposures lie too close together for a look at single places in fine boxes.") : "") +
            lost + (fa.hard && fa.reach === fa.hard ? why : "")];
          facts.verdict = "unknown"; facts.basis = "none";
        }
        /* Volumes. What hardens: an estimate from the samples when at least one of them lies across a line, otherwise (and
         * where the report gives no verdict) line by line. How much of it stays is never read from such samples, which run
         * lines together that do not touch: it is the share of the lines that stay (fates), by their own volume. */
        var vol = [0, 0, 0, 0, 0, 0], seg = job.segments, kk, ee, u, all1, est, counts = false;
        // the fills whose fine box gave a share: their lines count as hatch × layer × length × that share
        var byBox = (fillList || []).filter(function (q) { return q.looked && q.volume !== null && q.length > 0; });
        for (kk = 0; kk < seg.length; kk++) {
          ee = seg[kk];
          if (ee.glass) continue;
          var inBox = null;
          for (u = 0; u < byBox.length && !inBox; u++) if (byBox[u].flags[kk]) inBox = byBox[u];
          if (inBox) { counts = true; vol[fa.of[kk]] += inBox.volume * inBox.share * segLength(ee) / inBox.length; continue; }
          var ew = ee.width > 0 ? ee.width : linked && linked.size[0][kk] || 0, eh = ee.width > 0 ? ee.height : linked && linked.size[1][kk] || 0;
          var el = segLength(ee), rise = el > 0 ? Math.abs(ee.b[2] - ee.a[2]) / el : 0;
          if (!(ew > 0)) continue;
          // the part above the glass; a line that climbs shows less of the height of its focus (a post none: its cross-section is round)
          u = Math.max(-1, Math.min(1, (ee.a[2] + ee.b[2]) / eh));
          vol[fa.of[kk]] += Math.PI / 4 * ew * Math.sqrt(eh * eh * (1 - rise * rise) + ew * ew * rise * rise) * (0.5 + (u * Math.sqrt(1 - u * u) + Math.asin(u)) / Math.PI) * el;
        }
        for (kk = 0; kk < job.dots.length; kk++) {
          ee = job.dots[kk];
          if (ee.glass) continue;
          var dw = ee.width > 0 ? ee.width : linked && linked.size[0][nSeg + kk] || 0, dh = ee.width > 0 ? ee.length : linked && linked.size[1][nSeg + kk] || 0;
          if (!(dw > 0)) continue;
          u = Math.max(-1, Math.min(1, 2 * ee.at[2] / dh));
          vol[fa.of[nSeg + kk]] += Math.PI / 6 * dw * dw * dh * (2 + 3 * u - u * u * u) / 4;
        }
        all1 = vol[1] + vol[2] + vol[4] + vol[5];
        // (samples nearly as far apart as a line is wide count too much where points or lines fall in step with them)
        var bySamples = rough && !fill && K + W > 0 && facts.verdict !== "unknown" && !(all1 > 0 && K + W > 1.25 * all1), total = bySamples ? K + W : all1, partly = facts.verdict === "part" && all1 > 0;
        facts.keptVolume = facts.washedVolume = facts.washedParts = null;
        if (facts.verdict === "nothing") { facts.keptVolume = 0; facts.lineVolume = total; }
        else if (facts.verdict === "stands" && bySamples) facts.keptVolume = total;
        else if (partly && !atMost) { facts.keptVolume = total * vol[1] / all1; facts.washedVolume = total * vol[2] / all1; }
        else facts.lineVolume = total;
        est = (bySamples ? "An estimate from samples " + fmtLen(cellXY) + " apart: " : (rough && !fill ? "" : "No volume is read from the samples: they lie " + fmtLen(cellXY) + " apart, " +
          (fill ? "which beats with the hatch of the fill (lines " + fmtLen(fill.a) + " apart)" : "further than a line is wide") + ". ") + "Counted line by line (cross-section × length" +
          (counts ? "; a hatched fill as hatch × layer × length × the share that hardens in a fine box" : "") + "), ") +
          (!(total > 0) ? "nothing hardens." : "about " + fmtAbout(total) + " harden" +
            (facts.verdict === "nothing" ? ", and nothing of it stays." : facts.verdict === "stands" || (facts.keptVolume !== null && facts.keptVolume >= total * (1 - 1e-9)) ? ", and all of it stays on the glass." :
              facts.keptVolume !== null ? ": about " + fmtAbout(facts.keptVolume) + " of it stay on the glass" + (facts.washedVolume > 0 ? ", and about " + fmtAbout(facts.washedVolume) + " wash away." : ".") :
              facts.verdict === "part" ? ". How much of it stays is not counted." : ". What of it stays is not judged."));
        add("note", "Development", est, null, "development", { estimate: true });
      } else if (K <= 0 && W <= 0) {
        add(nExp ? "error" : "note", "Development", film ? "After development the substrate is empty. Where the light of neighbouring lines adds up, at most a film thinner than " + fmtLen(f.cell[2]) +
          " (the distance of the samples in height) hardens on the surface of the glass; it is not counted." :
          "Nothing reached the threshold dose in the simulated volume: after development the substrate is empty.", null, "development");
        if (nExp) verdict = ["error", "Nothing hardens", here + (allGlass ? "The whole job lies inside the glass, where there is no resist." :
          c.under === nExp ? (nExp === 1 ? "The " + one + " is" : "Every " + one + " is") + (job.ratios.min >= 0.995 ? " at the threshold, not above it, where a line has no width yet" : " below the threshold") +
            (nExp === 1 ? "." : ", and together they do not reach it either.") : "No point of the simulated volume reaches the threshold dose.") +
          (allGlass ? "" : lost.replace(/^ Of the written path, 100 % does not harden\.$/, "").replace(/^ Of the (\d+) point exposures, \1 do not harden\.$/, ""))];
        facts.verdict = "nothing"; facts.washedParts = 0;
      } else if (K <= 0) {
        add("error", "Development", "Nothing stays: " + fmtVol(W) + " hardened, but no part of it is connected to the substrate. Everything floats away in the developer.", loose.length ? loose[0] : null, "development");
        verdict = ["error", "Nothing stays", here + "What hardened is not connected to the substrate anywhere" + (job.lowest > TOUCH ? ": the lowest " + (nDot && !nSeg ? "point" : "line") + " ends " + fmtLen(job.lowest) + " above the glass." + liftedText : open && fillLevel === "warning" ? ": the fill did not close." : ".") + lost, loose.length ? loose[0] : null];
        facts.verdict = "nothing"; facts.keptShare = 0; facts.washedParts = 0;
      } else {
        var ks = K / (K + W), mostly = W > K;
        facts.keptShare = ks;
        facts.partsCounted = !(W > 0 && (slim || crumbs));    // false: what washes away is named, its pieces are not counted
        add(mostly ? "warning" : "good", "Development", mostly ? "Only " + fmtVol(K) + " of polymer stay on the substrate: more washes away (" + fmtVol(W) + ") than stays." : fmtVol(K) + " of polymer stay on the substrate.", null, "development");
        if (s.washedParts > 0 && !crumbs && slim) add("warning", "Loose parts", "Thin lines (" + fmtVol(W) + " in this volume) hardened without any connection to the substrate. They are washed away in the developer." +
          looseText + " They are thinner than two samples of the simulated volume (" + fmtLen(cellXY) + " apart), and the samples break such lines into pieces, so the pieces are not counted.", loose.length ? loose[0] : null, "loose", { uncounted: true });
        else if (s.washedParts > 0 && !crumbs) add("warning", "Loose parts", plural(s.washedParts, "part") + " (" + fmtVol(W) + ") hardened without any connection to the substrate. " +
          (s.washedParts === 1 ? "It is" : "They are") + " washed away in the developer." + looseText.replace("They were", s.washedParts === 1 ? "It was" : "They were"), loose.length ? loose[0] : null, "loose");
        var standing = W <= 0 && !lost && fa.len[2] <= 0 && fa.pts[2] <= 0, burnt = s.overVolume > 0 ? " " + sentence(share(s.overVolume / (K + W)) + " of it was written above the damage limit.") : "";
        // every line centred below the surface: what stands is the tops of the lines
        var tops = job.glass && job.glass.sunk && job.glass.sunk.all ? " What hardened is only the top of each line, at most " + fmtLen(job.glass.sunk.above) + " high: every line is centred below the surface of the glass." : "";
        if (allGlass) {
          // (each line alone would not reach the resist, but together they harden more than a film)
          verdict = ["warning", "The print stands in part", here + "Every line of this job is centred so deep in the glass that on its own it would not reach the resist. Only where the light of neighbouring lines adds up does polymer harden on the surface: " + fmtVol(K) + "."];
          facts.verdict = "part";
        }
        else if (standing && tops && (job.glass.cause === "turned" || job.glass.cause === "z-drive")) {
          // the lines were led below the surface by the turned axes or by the z-drive (the finding "sunk" is a warning then):
          // what stands is not the print that was written, so the verdict is "in part", and nothing says "stays" for it
          verdict = ["warning", "The print stands in part", here + "Only the tops of the lines are written in resist: every line is centred below the surface of the glass, up to " + fmtLen(job.glass.sunk.depth) +
            " deep, and at most the top " + fmtLen(job.glass.sunk.above) + " of each hardens. That part is connected to the substrate and stays." + burnt];
          facts.verdict = "part"; facts.sunk = true;
        }
        else if (standing && burnt) { verdict = ["error", "The print stands, with damage", here + "Everything that hardened is connected to the substrate and stays." + burnt + tops]; facts.verdict = "stands"; }
        else if (standing) { verdict = [standsTitle === "The print stands" ? "good" : "warning", standsTitle, here + "Everything that hardened is connected to the substrate and stays." + softText + tops]; facts.verdict = "stands"; }
        else {
          verdict = ["warning", "The print stands in part", here + (W > 0 ? (mostly ? "Only " : "") + share(ks) + " of the polymer that hardened stays on the substrate; the rest washes away" +
            (crumbs ? (fill.several ? ", because one of the fills did not close." : ", because the fill did not close.") : slim ? " as thin lines without a hold." : " as " + plural(s.washedParts, "loose part") + ".") :
            "Everything that hardened stays on the substrate, but not everything that was written hardened.") + lost + burnt, W > 0 && loose.length ? loose[0] : null];
          facts.verdict = "part";
        }
      }
      if (open && developed.reachesSubstrate) {
        if (fillLevel === "warning") add("warning", fill.several ? "A fill did not close" : "The fill did not close",
          (fill.several ? "The hatch lines of the fill written at " + fmtPc(fill.power) + (fill.line != null ? " (source line " + lineOf(fill) + ")" : "") + " did not merge into a solid: " :
            fill.share > 0 ? "The hatch lines of the fill did not merge into a solid: " : "The hatch lines of the fill do not harden, alone or together: ") + fillFacts +
          (W > 0 && !coarse && crumbs ? " What hardened of it without a hold (" + fmtVol(W) + " in this volume) washes away; the samples break such threads into crumbs, so they are not counted as loose parts." : ""),
          fill.several && fill.line != null ? refOf(fill) : loose.length ? loose[0] : null, "fill");
        else add("note", fill.several ? "Soft seams in a fill" : "Soft seams in the fill", (fill.several ? "The fill written at " + fmtPc(fill.power) + (fill.line != null ? " (source line " + lineOf(fill) + ")" : "") + " hardened, but not through: " :
          "The fill hardened, but not through: ") + fillFacts + " Between its lines the resist stays liquid.", fill.several && fill.line != null ? refOf(fill) : null, "fill");
      }
      // a job with several fills (a power or a speed series): each one with what the fine box in its middle found
      var every = fillList && fillList.length ? fillsOf(job, memory).every : null;
      if (every && every.length > 1 && developed.reachesSubstrate) {
        var speeds = every.some(function (q) { return Math.abs(q.speed - every[0].speed) > 1e-6 * every[0].speed; }), solid = 0;
        for (i = 0; i < every.length; i++) if (every[i].closed) solid++;
        add("note", "The fills of this job", every.length + " hatched fills, each looked at in a fine box of the dose field in its middle: " + every.map(function (q) {
          return "at " + fmtPc(q.power) + (speeds ? " and " + fmt(q.speed, 0) + " µm/s" : "") + (q.line != null ? " (source line " + lineOf(q) + ")" : "") + " " +
            (q.closed ? "solid" : !(q.share > 0) ? "nothing hardens" : share(q.share) + " of the volume hardens" + (q.joins === false ? ", the layers do not touch" : q.joins === true ? ", the layers hold together" : ""));
        }).join("; ") + ". " + (solid === every.length ? "All of them are solid." : (solid ? "A fill counts as solid when at least 97 % of its box hardens." : "None of them is solid.") +
          " The box spans a whole layer distance, so it also sees liquid channels between the lines of a layer, which a level cut at one height can miss.") +
          " These powers are those of the teaching model, not of a machine.", null, "fills", { fills: every });
      }
      if (s.overVolume > 0) add("error", "Damaged polymer", (coarse ? "About " + fmtAbout(s.overVolume) : fmtVol(s.overVolume)) + " were hardened by passes above the damage limit of the model (" +
        (cal && cal.damage ? "the limit of your calibration" : "a teaching value") + ", not a measurement). " +
        "Polymer written above the real damage power of a resist is rough, full of bubbles or torn apart; where that power lies depends on the resist, the machine and the speed.", null, "damaged");
      // lines that are too weak alone but stand inside hardened polymer: the proximity effect at work
      if (c.under && f && K > 0 && developed.reachesSubstrate) {
        var saved = 0, tried = 0, firstLine = null, segs = job.segments;
        for (i = 0; i < segs.length; i++) {
          var g = segs[i];
          if (g.state !== "under") continue;
          var at = f.indexAt((g.a[0] + g.b[0]) / 2, (g.a[1] + g.b[1]) / 2, (g.a[2] + g.b[2]) / 2);
          if (at < 0) continue;
          tried++;
          if (developed.kept[at] > 0) { saved++; if (firstLine === null) firstLine = refOf(g); }
        }
        var dSaved = 0, dTried = 0, dFirst = null;
        for (i = 0; i < job.dots.length; i++) {
          var dd = job.dots[i];
          if (dd.state !== "under") continue;
          var dAt = f.indexAt(dd.at[0], dd.at[1], dd.at[2]);
          if (dAt < 0) continue;
          dTried++;
          if (developed.kept[dAt] > 0) { dSaved++; if (dFirst === null) dFirst = refOf(dd); }
        }
        // a share of the lines only from a volume that follows them
        var lineWho = coarse ? "Line segments that are below the threshold on their own" : tried === saved ? "The line segments that are below the threshold on their own" : "About " + Math.round(100 * saved / tried) + " % of the line segments that are below the threshold on their own";
        if (saved > 0 && (keep || fade)) add("note", "Proximity effect", lineWho +
          " hardened all the same: their neighbours added the missing net dose (in this model the resist keeps the net dose of every pass" +
          (fade ? ", which fades between exposures with a memory time of " + fades + " (a teaching value)" : "") + "). A dense pattern needs less power than a single line.", firstLine, "proximity");
        else if (saved > 0) add("note", "Weak lines in hardened polymer", lineWho + " lie in polymer that hardened all the same: other exposures hardened it" +
          (forget ? ", or passes followed each other there within about " + forget + ", before the resist forgot their light" : "") + ". Lines written separately do not add up in this model (MODEL.md, section 5.3).", firstLine, "weak-lines");
        if (dSaved > 0) add("note", "Weak exposures that add up", (dTried === dSaved ? "The point exposures that are below the threshold on their own" : plural(dSaved, "point exposure") + " of the " + dTried + " below the threshold on their own") +
          " hardened all the same: " + (keep ? "the model keeps the net dose of every pass, and those at or near the same place added the missing part." :
            fade ? "the model keeps the net dose of every pass and lets it fade between exposures with a memory time of " + fades + " (a teaching value), and those at or near the same place added the missing part before it had faded." :
            "they followed each other at or near the same place" + (forget ? " within about " + forget : "") + ", so their net doses added up before the resist forgot them, or other exposures hardened the polymer there.") +
          " (MODEL.md, section 5.3)", dFirst, "weak-dots");
      }
      // passes on one place: the damage rule looks at single passes only (a declared limit; here it is said)
      if (f && nExp && f.data) {
        var peak = 0, pAt = -1, data = f.data, single = 0, sg, q, fbq = M.floorRate > 0 && isFinite(M.floorTime) ? 1 / M.floorTime : 0;
        for (i = 0; i < data.length; i++) if (data[i] > peak) { peak = data[i]; pAt = i; }
        // the most a single exposure of this job leaves at its centre (net dose), and what one pass at the damage limit leaves at the reference speed
        // (a line that climbs stays longer on a place than a level one: the slope factor of section 4.5 of MODEL.md)
        for (i = 0; i < nSeg; i++) {
          sg = job.segments[i];
          var rise = Math.abs(sg.b[2] - sg.a[2]), run3 = Math.sqrt(Math.pow(sg.b[0] - sg.a[0], 2) + Math.pow(sg.b[1] - sg.a[1], 2) + rise * rise);
          q = sg.speed > 0 ? fbq * M.tau0 / sg.speed * (rise > 0 && run3 > 0 ? slopeFactor(M.slopeTable, rise / run3) : 1) : 0;
          single = Math.max(single, sg.ratio * (1 + q) - q);
        }
        for (i = 0; i < nDot; i++) { sg = job.dots[i]; q = fbq * Math.max(0, sg.t1 - sg.t0); single = Math.max(single, sg.ratio * (1 + q) - q); }
        var ref = M.resist.referenceSpeed, limitNet = M.lineNet(M.window(ref).damage, ref);
        if (peak > 1.5 * single && peak > limitNet) {
          var nx = f.dims[0], nxy = nx * f.dims[1], pk = (pAt / nxy) | 0, pr = pAt - pk * nxy, pj = (pr / nx) | 0, px = f.box[0][0] + (pr - pj * nx) * f.cell[0], py = f.box[0][1] + pj * f.cell[1], pz = f.box[0][2] + pk * f.cell[2];
          var nearLine = null, nearD = Infinity;
          for (i = 0; i < nSeg; i++) {
            sg = job.segments[i];
            var ex = sg.b[0] - sg.a[0], ey = sg.b[1] - sg.a[1], ez = sg.b[2] - sg.a[2], el = ex * ex + ey * ey + ez * ez, tt = el > 0 ? Math.max(0, Math.min(1, ((px - sg.a[0]) * ex + (py - sg.a[1]) * ey + (pz - sg.a[2]) * ez) / el)) : 0;
            var qd = Math.pow(px - sg.a[0] - tt * ex, 2) + Math.pow(py - sg.a[1] - tt * ey, 2) + Math.pow(pz - sg.a[2] - tt * ez, 2);
            if (qd < nearD) { nearD = qd; nearLine = refOf(sg); }
          }
          for (i = 0; i < nDot; i++) { sg = job.dots[i]; var dq = Math.pow(px - sg.at[0], 2) + Math.pow(py - sg.at[1], 2) + Math.pow(pz - sg.at[2], 2); if (dq < nearD) { nearD = dq; nearLine = refOf(sg); } }
          add("note", "Passes on the same place", "The net dose reaches " + fmt(peak) + " × the threshold in the simulated volume, where a single exposure of this job leaves " + fmt(single) +
            " ×: passes fall on the same place and add up there. That is more than one pass at the damage limit leaves (" + fmt(limitNet) + " × at " + fmt(ref, 0) +
            " µm/s), but the damage rule of this model looks at single passes only, so nothing is marked as over-exposed. A real resist may burn there.", nearLine, "repeat");
        }
      }
      if (coarse) add("note", "Coarse 3D view", "The samples of the simulated volume lie " + fmtLen(cellXY) + " apart sideways and " + fmtLen(f.cell[2]) + " in height. " +
        (faint ? "That is too coarse for the lines of this job that harden only together with their neighbours: what is left of them is thinner than a line" : necks ? "They follow the lines of this job (" + fmtLen(f.hardest) + " wide), but not the necks between its layers, which are much narrower: where no sample lies in a neck, the lines above it seem to float" :
          hazy ? "The hatch lines of the fill (" + (fill.width > 0 ? fmtLen(fill.width) + " wide, " : "") + fmtLen(fill.a) + " apart) did not merge, and threads that thin fall between such samples" :
          flat ? "To follow the lowest line of this job (" + fmtLen(f.finestHeight) + " tall) they would have to lie at most " + fmtLen(f.finestHeight / 2) + " apart in height, and the simulated volume does not have that many samples for a job of this size" :
          "To follow the finest feature of this job (" + (f.hardest > 0.5 * job.optics.w0 * (1 + 1e-9) ? "a line " + fmtLen(f.hardest) + " wide" : "half the width of the focus, " + fmtLen(f.hardest) + ": no line is taken to be finer than that") +
          ") they would have to lie at most " + fmtLen(f.hardest / 2) + " apart, and the simulated volume does not have that many samples for a job of this size") +
        ". So this report takes what stays from the size of each line where that is enough, gives volumes as estimates, and has no item on loose parts.", null, "coarse");
    } else if (nExp) {
      verdict = ["note", "Not developed yet", "What stays on the glass is decided when the job is developed."]; facts.basis = "none";
    }
    // a job that exposes nothing: said once, here, with what plan() found about it (why, and what a line needs)
    if (!nExp) {
      var none = null;
      for (i = 0; i < fs.length; i++) if (fs[i].code === "nothing") none = fs[i];
      verdict = ["note", "Nothing to print", (none ? none.message + (none.hint ? " " + none.hint : "") + " " : "") + "The job exposes nothing, so nothing can stay."]; facts.verdict = "nothing"; facts.basis = "none"; facts.keptVolume = 0;
    }

    fatesFor();
    /* facts.fills: the hatched fills of the job, for a picture, a table and a lesson that say of a fill what this report says:
     * always there when the job was looked at ([]: it has none; absent: not looked at). Of each: flags, one entry for each of
     * job.segments (1: a line of this fill; not enumerable); closes: true, false, or null where its fine box was not looked at;
     * share: of its volume that hardens; joins: does a layer touch the next one (null: one layer, or not looked at);
     * attached: true when all of its lines stay on the glass (those written into it aside), false when none does, null when only some do or it is not known;
     * hatch, layer: its distances (µm; layer null: one layer); power, speed; closesAt: the power from which it closes in this model,
     * or null; lines; line (with file and mainLine for an included file): where it begins in the script. */
    if (fillList) facts.fills = fillList.map(function (q) {
      var on = 0, off = 0, k, first = null;
      for (k = 0; k < nSeg; k++) if (q.flags[k]) { if (first === null) first = job.segments[k]; if (job.segments[k].glass) continue; if (facts.fates[k] === 1) on++; else if (facts.fates[k] === 0) off++; else { on++; off++; } }
      var row = { closes: q.looked ? !!q.closed : null, share: q.share, joins: q.looked ? q.joins : null, attached: on && off ? null : on > 0, hatch: q.a, layer: q.b, power: q.power, speed: q.speed, closesAt: q.closeAt, lines: q.lines, line: first && first.line != null ? first.line : null };
      if (first && first.file != null) { row.file = first.file; row.mainLine = first.mainLine == null ? null : first.mainLine; }
      Object.defineProperty(row, "flags", { value: q.flags, enumerable: false, writable: true, configurable: true });
      return row;
    });

    /* ---- about ---- */
    var memo = !forget ? " In this run the resist has no floor: the dose of every exposure adds up." :
      keep ? " In this run the net dose of a pass is never forgotten (memory \"keep\")." :
      fade ? "" : " In this run the resist forgets a net dose below what it needs within about " + forget + " (memory \"recover\").";
    add("note", "About this simulation", "This is a teaching simulation, not Nanoscribe's software, and its powers and sizes are no recipe for a machine: " +
      "what the model does and what it leaves out stands in the section “What this is, and what it leaves out” of the Print lab page." + memo, null, "about", { href: "#about" });

    /* ---- the verdict first, rated by the worst item; then errors, warnings, the job, what is good, notes ---- */
    var worst = 0, nErr = 0, nWarn = 0;
    for (i = 0; i < out.length; i++) { worst = Math.max(worst, RANK[out[i].level] || 0); if (out[i].level === "error") nErr++; else if (out[i].level === "warning") nWarn++; }
    if (!verdict) { verdict = ["note", "Nothing to print", "The job exposes nothing, so nothing can stay."]; facts.basis = "none"; }
    var vl = RANK[verdict[0]] >= worst ? verdict[0] : worst === 3 ? "error" : worst === 2 ? "warning" : verdict[0];
    // a verdict that is rated worse than it reads says why
    var more = RANK[verdict[0]] < worst && worst >= 2 ? " But see the " + list([nErr ? plural(nErr, "error") : "", nWarn ? plural(nWarn, "warning") : ""].filter(Boolean)) + " below." : "";
    var vAt = verdict[3] == null ? null : verdict[3], said = String(verdict[2]).replace(/\s{2,}/g, " ").trim();
    var head = { level: vl, title: verdict[1], text: said.charAt(0).toUpperCase() + said.slice(1) + more, line: vAt !== null && typeof vAt === "object" ? vAt.line : vAt, code: "verdict", facts: facts };
    if (vAt !== null && typeof vAt === "object" && vAt.file != null) { head.file = vAt.file; head.mainLine = vAt.mainLine == null ? null : vAt.mainLine; }
    function place(it) { return it.code === "about" ? 9 : it.level === "error" ? 1 : it.level === "warning" ? 2 : it.code === "job" || it.code === "calibration" ? 3 : it.level === "good" ? 4 : it.routine ? 6 : 5; }
    var sorted = out.map(function (it, k) { return [place(it), k, it]; }).sort(function (p, q) { return p[0] - q[0] || p[1] - q[1]; }).map(function (p) { return p[2]; });
    sorted.unshift(head);
    return sorted;
  }

  /* ------------------------------------------------------------------------------ export --- */

  var PrintSim = {
    version: "1.2",
    reference: REF, calibrationMw: CALIBRATION_MW, disclaimer: disclaimer,
    optics: optics, objectives: objectives, resists: resists, machine: machine,
    model: model, plan: plan, field: field, develop: develop, inspect: inspect, shrunkBox: shrunkBox,
    /** a length in the words of the report ("497 nm", "1.20 µm"): for a page that prints a number of the report again */
    lengthText: fmtLen,
    /** a volume in µm³ in the figures of the report ("112 µm³", "1.24 µm³"); about: as it prints an estimate, to two significant figures ("710 µm³") */
    volumeText: function (v, about) { return about ? fmtAbout(v) : fmtVol(v); },
    erf: erf
  };
  if (typeof module === "object" && module && module.exports) module.exports = PrintSim;
  if (typeof window !== "undefined") window.PrintSim = PrintSim;
})();
