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
    if (s < 1) return Math.round(s * 1000) + " ms";
    if (s < 90) return fmt(s, s < 10 ? 1 : 0) + " s";
    if (s < 5400) return fmt(s / 60, 1) + " min";
    return fmt(s / 3600, 1) + " h";
  }
  function plural(n, one, many) { return n + " " + (n === 1 ? one : (many || one + "s")); }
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
   * opts = { objective, resist, referencePowerMw, wavelength, n, memory, memoryMs }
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
    var thMw = res.thresholdPercent / 100 * CALIBRATION_MW;
    var tauRef = opHome.lEff / res.referenceSpeed;              // s: effective exposure time of the reference line
    var doseTh = kHome * thMw * thMw * tauRef;                  // (mW/µm²)² s: the threshold dose of the reference line
    // Reciprocity failure (MODEL.md, section 5): the dose a pass needs grows with its exposure time,
    //   needed(tau) = burn + floorRate x tau,
    // burn: the dose that uses up the inhibitor that is there; floorRate: the squared intensity at
    // which fresh inhibitor flows in as fast as it is used up. Below that intensity nothing hardens,
    // however long the exposure. The reference line still needs exactly doseTh.
    var floorHomeMw = Math.min(Math.max(num(res.floorPercent, 0), 0) / 100 * CALIBRATION_MW, 0.999 * thMw);
    var floorRate = kHome * floorHomeMw * floorHomeMw;         // (mW/µm²)²
    var burn = doseTh - floorRate * tauRef;                     // (mW/µm²)² s
    var floorMw = floorHomeMw * areaRatio;                      // the floor is an intensity: more power in a wider focus
    var lineK = k * op.lEff / burn;                             // short exposures: ratio of a horizontal line = lineK P² / v
    var dotK = k / burn;                                        // short exposures: ratio of a resting exposure = dotK P² t
    var tau0 = op.lEff;                                         // exposure time of a line = tau0 / v
    var dmgExp = num(res.damageExponent, 0);
    var dmgMw = res.damagePercent / 100 * CALIBRATION_MW * areaRatio;   // a limit on the intensity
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

  function Tally() { this.n = 0; this.lines = []; this.first = null; }
  Tally.prototype.add = function (line, info) {
    this.n++;
    if (this.first === null) this.first = info === undefined ? true : info;
    var L = this.lines;
    if (line == null || L.length >= 4) return;
    for (var i = 0; i < L.length; i++) if (L[i] === line) return;
    L.push(line);
  };
  function where(t) {
    var L = t.lines;
    if (!L.length) return "";
    if (L.length === 1) return " (source line " + L[0] + ")";
    return " (source lines " + L.slice(0, 3).join(", ") + (t.n > 3 && L.length > 3 ? " and more" : "") + ")";
  }

  /**
   * events: the events of GWL.run (see the contract in MODEL.md, section 10).
   * opts = { objective, resist, referencePowerMw, machine: { ... }, applyZDrive }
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
    var x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
    var stage = [0, 0], last = null;                       // last = where the focus stopped, world coordinates
    var minRatio = Infinity, maxRatio = 0, maxWidth = 0, maxHeight = 0, lowest = Infinity, lowestLine = null;
    var nOk = 0, nUnder = 0, nOver = 0;
    var under = new Tally(), over = new Tally(), weak = new Tally(), glass = new Tally(), outField = new Tally(),
      outPiezo = new Tally(), tooHigh = new Tally(), beyondWd = new Tally(), speedFar = new Tally(),
      piezoFast = new Tally(), longDot = new Tally(), noSpeed = new Tally();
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
      t += dur;
    }

    for (var n = 0; n < events.length; n++) {
      e = events[n];
      if (!e) continue;
      var ei = typeof e.index === "number" ? e.index : n, line = e.line == null ? null : e.line, dur;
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
        grow(ax, ay, az);
        for (i = 1; i < pts.length; i++) {
          p = pts[i];
          var bx = p[0] + sx, by = p[1] + sy, bz = p[2] + zOff;
          checkPoint(p, piezo, line);
          var dx = bx - ax, dy = by - ay, dz = bz - az, L = Math.sqrt(dx * dx + dy * dy + dz * dz);
          if (L > 1e-9) {
            grow(bx, by, bz);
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
              if (ratio > 1) {
                var sz = lineSizeOf(ratio, qf);
                width = sz.width; height = sz.height;
                if (width > maxWidth) maxWidth = width;
                if (height > maxHeight) maxHeight = height;
              }
              var isOver = P > limit, zlo = saz < sbz ? saz : sbz, zhi = saz < sbz ? sbz : saz;
              if (isOver) { state = "over"; nOver++; over.add(line, { power: P / refMw * 100, limit: limit / refMw * 100, speed: v }); }
              else if (ratio < 1) {
                state = "under"; nUnder++; under.add(line, { ratio: ratio, power: P / refMw * 100, speed: v, slope: gg, tau: tau });
                // its window where the focus passes the middle of this piece: the dose of the centre of the line
                addSpot(spotKey([sax, say, saz], [sbx, sby, sbz]), ratio, P / refMw * 100, line, ei, nPiece, t + segT / 2 - tau / 2, tau, kI * P * P * tau / burn);
              }
              else { state = "ok"; nOk++; if (ratio < 1.12) weak.add(line, ratio); }
              if (ratio >= 1) {
                if (zlo - height / 2 < lowest) { lowest = zlo - height / 2; lowestLine = line; }
              }
              if (zhi + height / 2 < 0) glass.add(line, zhi);
              if (ratio < minRatio) minRatio = ratio;
              if (ratio > maxRatio) maxRatio = ratio;
              doseVolume += qraw * L * (f1 - f0);
              if (netC > 0) netVolume += netC / gg * L * (f1 - f0);
              segments.push({
                a: [sax, say, saz], b: [sbx, sby, sbz], ratio: ratio, width: width, height: height, state: state,
                t0: t, t1: t + segT, power: P / refMw * 100, speed: v, event: ei, line: line
              });
              room();
              var k = nOps * OPS;
              ops[k] = sax; ops[k + 1] = say; ops[k + 2] = saz; ops[k + 3] = sbx; ops[k + 4] = sby; ops[k + 5] = sbz;
              ops[k + 6] = t; ops[k + 7] = t + segT; ops[k + 8] = qraw; ops[k + 9] = KIND_LINE; ops[k + 10] = isOver ? 1 : 0; ops[k + 11] = ratio;
              ops[k + 12] = P; ops[k + 13] = v;                  // a line: its power and its speed
              nOps++;
              t += segT; length += L * (f1 - f0);
              nPiece++;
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
        grow(px, py, pz);
        var dRatio = sec > 0 ? kI * dP * dP * sec / (burn + floorRate * sec) : 0, dw = 0, dl = 0, dState;
        if (dRatio > 1) { var vx = op.voxel(dRatio); dw = vx.width; dl = vx.length; }
        var dOver = sec > 0 && dP > limitMw(sec);
        if (dOver) { dState = "over"; nOver++; over.add(line, { power: dP / refMw * 100, limit: limitMw(sec) / refMw * 100, ms: ms }); }
        else if (dRatio < 1) {
          dState = "under"; nUnder++; under.add(line, { ratio: dRatio, power: dP / refMw * 100, ms: ms, tau: sec });
          if (dRatio > 0) addSpot(spotKey([px, py, pz]), dRatio, dP / refMw * 100, line, ei, 0, t, sec, kI * dP * dP * sec / burn);
        }
        else { dState = "ok"; nOk++; if (dRatio < 1.12) weak.add(line, dRatio); }
        if (sec > 10 * floorTime) longDot.add(line, ms);
        if (dRatio >= 1) {
          if (dw > maxWidth) maxWidth = dw;
          if (dl > maxHeight) maxHeight = dl;
          if (pz - dl / 2 < lowest) { lowest = pz - dl / 2; lowestLine = line; }
        }
        if (pz + dl / 2 < 0) glass.add(line, pz);
        if (dRatio < minRatio) minRatio = dRatio;
        if (dRatio > maxRatio) maxRatio = dRatio;
        doseVolume += dRatio * tau0;                       // a point counts like a line of the length tau0 = lEff
        var dq = fb * sec, dNet = dRatio * (1 + dq) - dq;
        if (dNet > 0) netVolume += dNet * tau0;
        dots.push({ at: [px, py, pz], ratio: dRatio, width: dw, length: dl, state: dState, t0: t, t1: t + sec, power: dP / refMw * 100, exposure: ms, event: ei, line: line });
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
        t += dur; stage = [to[0], to[1]]; last = null;
      } else if (e.type === "interface") {
        dur = mach.interfaceSeconds;
        timeline.push({ t0: t, t1: t + dur, kind: "interface", event: ei, line: line });
        t += dur;
      } else if (e.type === "zdrive") {
        var lift = num(e.by, 0);
        dur = mach.zDriveVelocity > 0 ? Math.abs(lift) / mach.zDriveVelocity : 0;
        timeline.push({ t0: t, t1: t + dur, kind: "stage", event: ei, line: line });
        t += dur; sawZDrive = true;
        if (applyZ) zOff += lift;
      } else if (e.type === "wait") {
        dur = Math.max(0, num(e.seconds, 0));
        timeline.push({ t0: t, t1: t + dur, kind: "wait", event: ei, line: line });
        t += dur;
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
    function find(level, tally, message, hint) {
      findings.push({ level: level, line: tally && tally.lines.length ? tally.lines[0] : null, message: message, hint: hint || "" });
    }
    if (!nExp) find("note", null, "Nothing is exposed: the job writes no line and no point.", "A line needs at least two points followed by Write.");
    if (noSpeed.n) find("error", noSpeed, plural(noSpeed.n, "path") + " without a scan speed" + where(noSpeed) + ": they cannot be written.", "Set ScanSpeed before the first Write.");
    if (over.n) {
      var of = over.first;
      find("error", over, plural(over.n, "exposure") + " above the damage limit of the model" + where(over) + ": " + fmt(of.power) + " % where the model counts the resist as damaged above about " +
        fmt(of.limit) + " %" + (of.speed ? " at " + fmt(of.speed, 0) + " µm/s" : " for an exposure of " + fmt(of.ms) + " ms") + ". That limit is a teaching value, not a measurement: a real resist boils at some power, " +
        "with bubbles and micro-explosions that destroy the structure, but at which power depends on the resist, the machine and the speed.",
        "Lower LaserPower to about " + fmt(of.limit * 0.9, 0) + " %, a tenth below that limit of " + fmt(of.limit) + " %, to stay clear of it. To keep the dose, " + (of.speed ? "write more slowly: the dose goes with power² ÷ speed." : "expose longer: the dose goes with power² × time."));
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
      find(all && !dense ? "error" : "warning", under,
        (all ? "Every exposure is" : plural(under.n, "exposure") + " of " + nExp + (under.n === 1 ? " is" : " are")) + " below the threshold" + where(under) + ": the first gets " +
        fmt(uf.ratio) + " × the threshold dose. On its own such a line stays liquid and will wash away in the developer" +
        (adds ? (dense ? "; it hardens only where neighbours add enough net dose (here the lines are close: the developed view shows whether they harden together)." :
          all ? "." : "; it hardens only where neighbours add enough net dose.") :
          ". Separate lines do not add up here: the resist forgets the light of a pass within about " + forget + " (MODEL.md, section 5.3)."), need);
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
      find("warning", together, plural(together.n, "exposure") + " below the threshold fall on the same place" + where(together) +
        (keep ? "" : ", all within " + (span < 1e-3 ? fmt(span * 1e6, 0) + " µs" : fmtTime(span))) + ". Each alone gets too little dose (the first " +
        fmt(worst.first) + " × the threshold dose), but together they reach " + fmt(worst.peak) + " × the net dose needed and harden there: " +
        (keep ? "in this model the resist keeps the net dose of every pass (the part of its light above the floor) and never forgets it (memory \"keep\", MODEL.md, section 5.3)." :
          fade ? "the resist keeps the net dose of every pass (the part of its light above the floor), and between exposures it fades with a memory time of " + fades +
            " (a teaching value, chosen inside the several hundred milliseconds of one measurement), so exposures that follow each other within a fraction of a second add up (MODEL.md, section 5.3)." :
          "the resist keeps a net dose and forgets it at the floor rate (all of the dose needed to harden in about " + forget + "), so exposures that follow each other that closely add up (MODEL.md, section 5.3)."),
        "To harden a spot, give it one exposure above the threshold rather than counting on repeated weak passes.");
    }
    if (glass.n && glass.n === nExp) find("warning", glass, "Everything is written below the interface, inside the glass" + where(glass) + ": there is no resist there, nothing hardens.",
      "z = 0 is the surface of the substrate; z grows into the resist. Start the first layer at z = 0, or a little below it so that it is anchored.");
    else if (glass.n) find("note", glass, plural(glass.n, "exposure") + where(glass) + " lie" + (glass.n === 1 ? "s" : "") + " entirely below the interface, inside the glass: nothing hardens there. " +
      "That is normal for the first layers of a job that starts a little below the surface so that the structure is anchored.", "");
    if (nOk + nOver > 0 && lowest > 0.02) find("warning", { lines: lowestLine == null ? [] : [lowestLine] },
      "The lowest hardened line ends " + fmtLen(lowest) + " above the glass: taken alone it does not touch the substrate, and what does not touch is washed away.",
      "Write the first layer at z = 0, or a few hundred nanometres into the substrate, so that the structure is anchored.");
    if (outField.n) find("warning", outField, plural(outField.n, "point") + where(outField) + " lie" + (outField.n === 1 ? "s" : "") + " outside the writing field of the objective (" +
      obj.field + " µm across, the first " + fmt(outField.first) + " µm from the axis). Away from the axis the focus gets weaker and less sharp; the simulation does not show that.",
      "Keep galvo coordinates within ±" + obj.field / 2 + " µm of (0, 0), or move the stage and stitch.");
    if (outPiezo.n) find("warning", outPiezo, plural(outPiezo.n, "point") + where(outPiezo) + " lie" + (outPiezo.n === 1 ? "s" : "") + " outside the range of the piezo stage (0 to " + range + " µm in x and y).",
      "In PiezoScanMode the origin is the corner of the piezo range: keep coordinates between 0 and " + range + " µm.");
    if (tooHigh.n) find("warning", tooHigh, plural(tooHigh.n, "point") + where(tooHigh) + " lie" + (tooHigh.n === 1 ? "s" : "") + " higher than the " + range + " µm the piezo can travel in z.",
      "Taller structures need the microscope z-drive (AddZDrivePosition).");
    if (beyondWd.n) find("warning", beyondWd, plural(beyondWd.n, "point") + where(beyondWd) + " lie" + (beyondWd.n === 1 ? "s" : "") + " beyond the working distance of the oil-immersion objective (about " + wd + " µm): the lens cannot focus that deep.",
      "Use dip-in writing for tall structures.");
    if (weak.n) find("note", weak, plural(weak.n, "exposure") + where(weak) + " " + (weak.n === 1 ? "is" : "are") + " barely above the threshold (less than 1.12 × the threshold dose). In a real resist a line this thin is too weak to survive development.",
      "Go a little higher above the threshold for lines that have to stand alone.");
    if (longDot.n) find("note", longDot, plural(longDot.n, "point exposure") + where(longDot) + " last" + (longDot.n === 1 ? "s" : "") + " so long (the first " + fmt(longDot.first) +
      " ms) that exposing longer changes almost nothing: after about " + fmt(floorTime * 1000) + " ms the inhibitor flows back as fast as the light uses it up, and the size of the voxel is set by the power alone.",
      "Change LaserPower to change the size of such a voxel.");
    if (speedFar.n) find("note", speedFar, "The scan speed" + where(speedFar) + " is more than ten times away from the " + fmt(vRef, 0) + " µm/s at which this resist's threshold is set (" + fmt(speedFar.first, 0) +
      " µm/s). The threshold power there (" + fmt(M.window(speedFar.first).threshold) + " %) comes from a simple law with a teaching value in it, not from a measurement: trust it less than near " + fmt(vRef, 0) + " µm/s.", "");
    if (piezoFast.n) find("note", piezoFast, "PiezoScanMode at " + fmt(piezoFast.first, 0) + " µm/s" + where(piezoFast) + ": the piezo moves the whole sample and is slow. Published jobs use 100 to 450 µm/s.", "");
    if (t > 86400) find("warning", null, "The job takes about " + fmtTime(t) + ".", "Coarser slicing and hatching, a faster scan speed or a lower-NA objective shorten a print.");
    else if (t > 3600) find("note", null, "A long print: about " + fmtTime(t) + ".", "");

    var mx = Math.max(2.5 * w0, 1.5 * maxWidth), mz = Math.max(2 * zR, maxHeight);
    var bz0 = z0 - mz, zspan = Math.max(z1 - z0, 1e-9);
    if (bz0 < Math.max(5, 0.25 * zspan)) bz0 = 0;      // the box reaches down to the substrate unless the print floats far above it
    var job = {
      segments: segments, dots: dots, timeline: timeline, duration: t, length: length,
      bounds: [[x0, y0, z0], [x1, y1, z1]], findings: findings,
      // not in the contract, but useful to the player and the page:
      writeTime: writeTime,
      counts: { ok: nOk, under: nUnder, over: nOver },
      meanDose: nExp ? meanDose : 0, meanNet: nExp ? meanNet : 0, memory: M.memory, memoryTime: M.memoryTime,
      ratios: { min: nExp ? minRatio : 0, max: maxRatio },
      lowest: nOk + nOver > 0 ? lowest : null,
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
    var lo = 1e-4, hi = Math.max(lx, ly, lz), d;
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
      if (!set) set = rowSlots[h] = { L: new Float64Array(TN + 8), P: new Float64Array(TN + 8), E: null, W: null, zh: NaN, level: NaN, kind: -1, last: -1, wTop: -1 };
      if (set.zh !== zh || set.level !== level || set.kind !== kind) {
        if (kind === ROW_LINE && !set.E) { set.E = new Float64Array(TN + 8); set.W = new Float64Array(TN + 8); }
        set.zh = zh; set.level = level; set.kind = kind; set.wTop = -1;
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
      for (var k = kA; k <= kB; k++) {
        var zh = Math.abs(gz0 + k * dz - zs) * kz, iR = rowsAt(zh, level, asLine ? ROW_STEP : ROW_POINT);
        if (iR < 0) continue;
        var R = (iR + 1) * th / ks, R2 = R * R;
        var jA = Math.max(0, Math.ceil((y - R - gy0) / dy)), jB = Math.min(ny - 1, Math.floor((y + R - gy0) / dy));
        for (var j = jA; j <= jB; j++) {
          var py = gy0 + j * dy - y, rem = R2 - py * py;
          if (rem < 0) continue;
          var hw = Math.sqrt(rem);
          var iA = Math.max(0, Math.ceil((x - hw - gx0) / dx)), iB = Math.min(nx - 1, Math.floor((x + hw - gx0) / dx));
          var row = nx * (j + ny * k), cz = gz0 + k * dz - opAz, cy = gy0 + j * dy - opAy;
          for (var i = iA; i <= iB; i++) {
            var px = gx0 + i * dx - x, xr = Math.sqrt(px * px + py * py) * toIdx, ii = xr | 0, fx = xr - ii;
            var v = catmull(rowP[ii], rowP[ii + 1], rowP[ii + 2], rowP[ii + 3], fx);
            if (!(v > 0)) continue;
            if (!asLine) {
              if (!(v >= level)) continue;                    // the cut-off of the whole exposure
              hit(row + i, opAc * v * dur, opAc * v, dotStart, 0);
              continue;
            }
            // the peak rate along the line: the larger of the envelope of P at the closest point and at the
            // point closest in a metric where the focus is round (z shrunk by its aspect, section 5.3)
            var c = row + i, wx = gx0 + i * dx - opAx, sAn = (wx * opEx + cy * opEy + cz * opEz * opIA2) * opIN, pe;
            if (rowMark[c] === opId) pe = rowRate[c];
            else {
              var sAl = wx * opEx + cy * opEy + cz * opEz, ox = wx - sAl * opEx, oy = cy - sAl * opEy, oz = cz - sAl * opEz;
              pe = envAt(Math.sqrt(ox * ox + oy * oy) * ks, (oz < 0 ? -oz : oz) * kz);
              ox = wx - sAn * opEx; oy = cy - sAn * opEy; oz = cz - sAn * opEz;
              var pa = envAt(Math.sqrt(ox * ox + oy * oy) * ks, (oz < 0 ? -oz : oz) * kz);
              rowRate[c] = pa > pe ? pa : pe; pe = rowRate[c];  // read back, so that every exposure uses the same value
              rowMark[c] = opId;
            }
            hit(c, opAc * v * dur, opAc * (pe > v ? pe : v), opT0 + sAn / opV - opTauE / 2, opTauE);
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
    // can the grid show the lines at all? A hardened line narrower than two cells is drawn badly.
    var thin = Infinity, segs = job.segments || [];
    for (var si = 0; si < segs.length; si += Math.max(1, (segs.length / 2000) | 0)) if (segs[si].width > 0 && segs[si].width < thin) thin = segs[si].width;
    f.resolved = !(thin < 2 * Math.max(dx, dy));
    f.finestLine = isFinite(thin) ? thin : null;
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
    if (reaches) {
      for (i = 0; i < nxy; i++) { idx = base + i; if (data[idx] >= thr) { label[idx] = 1; stack[top++] = idx; } }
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
      reachesSubstrate: reaches, substrateZ: subZ, threshold: thr, field: f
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

  var TITLES = [
    [/fall on the same place/, "Weak passes that add up"], [/damage limit/, "Over-exposed"], [/below the threshold/, "Below the threshold"], [/Everything is written below/, "Written into the glass"], [/inside the glass/, "First layers in the glass"],
    [/does not touch the substrate/, "Not anchored"], [/writing field/, "Outside the writing field"], [/piezo stage/, "Outside the piezo range"],
    [/piezo can travel/, "Too tall for the piezo"], [/working distance/, "Beyond the working distance"], [/barely above/, "Fragile lines"],
    [/exposing longer changes almost nothing/, "Very long point exposures"], [/ten times away/, "Far from the calibrated speed"], [/PiezoScanMode/, "Fast for the piezo"],
    [/takes about|long print/, "Printing time"], [/Nothing is exposed/, "Nothing to print"], [/without a scan speed/, "No scan speed"]
  ];
  function titleFor(message) {
    for (var i = 0; i < TITLES.length; i++) if (TITLES[i][0].test(message)) return TITLES[i][1];
    return "Note";
  }

  /** The print report in plain words. developed: the result of develop(), or null. */
  function inspect(job, developed) {
    var out = [], c = job.counts || { ok: 0, under: 0, over: 0 }, nSeg = job.segments.length, nDot = job.dots.length, nExp = nSeg + nDot;
    var M = job.model || model({ objective: job.objective, resist: job.resist }), op = M.optics;
    var memory = developed && developed.field && developed.field.memory ? developed.field.memory : M.memory;
    var forget = isFinite(M.floorTime) ? fmt(M.floorTime * 1e6, 0) + " µs" : null;
    var keep = memory === "keep" || (memory === "fade" && !isFinite(M.memoryTime)), fade = memory === "fade" && !keep && !!forget, fades = fade ? fmtTime(M.memoryTime) : "";
    function add(level, title, text, line) { out.push({ level: level, title: title, text: text, line: line == null ? null : line }); }

    if (nExp) {
      var what = [];
      if (nSeg) what.push(plural(nSeg, "line segment") + ", " + fmtLen(job.length) + " of path");
      if (nDot) what.push(plural(nDot, "point exposure"));
      add("note", "The job", what.join(" and ") + ". Writing takes " + fmtTime(job.writeTime != null ? job.writeTime : job.duration) + ", the whole job " + fmtTime(job.duration) +
        " with jumps, stage moves and waiting. Objective: " + M.objective.name + "; resist: " + M.resist.name + ".", null);
    }
    var fs = job.findings || [], i;
    for (i = 0; i < fs.length; i++) add(fs[i].level, titleFor(fs[i].message), fs[i].message + (fs[i].hint ? " " + fs[i].hint : ""), fs[i].line);

    if (nExp && !c.under && !c.over) {
      var r0 = job.ratios.min, r1 = job.ratios.max, size = nSeg ? op.lineSize(r1) : op.voxel(r1), small = nSeg ? op.lineSize(r0) : op.voxel(r0);
      var txt = "Every exposure is inside the writing window: " + (r1 / r0 < 1.02 ? fmt(r1) : fmt(r0) + " to " + fmt(r1)) + " × the threshold dose, and below the damage limit.";
      if (size && nSeg) txt += " A single line hardens about " + (small && r1 / r0 >= 1.02 ? fmtLen(small.width) + " to " : "") + fmtLen(size.width) + " wide and " +
        (small && r1 / r0 >= 1.02 ? fmtLen(small.height) + " to " : "") + fmtLen(size.height) + " tall: taller than wide, like the focus.";
      else if (size) txt += " A voxel comes out about " + fmtLen(size.width) + " wide and " + fmtLen(size.length) + " long.";
      add("good", "Dose", txt, null);
    }
    if (nExp && job.lowest != null && job.lowest <= 0.02 && !developed)
      add("good", "Anchored", "The first layer reaches the glass" + (job.bounds[0][2] < 0 ? " and starts " + fmtLen(-job.bounds[0][2]) + " inside it, which anchors the structure" : "") +
        ". Whether every part is connected to it is decided by the developed 3D view.", null);

    if (developed && developed.stats) {
      var s = developed.stats, f = developed.field;
      // the source lines of exposures whose middle lies in a cell marked in arr (at most three)
      var linesIn = function (arr) {
        var found = [], list = job.segments, step = Math.max(1, (list.length / 20000) | 0), k, e, at;
        if (!f || !arr) return found;
        for (k = 0; k < list.length && found.length < 3; k += step) {
          e = list[k]; at = f.indexAt((e.a[0] + e.b[0]) / 2, (e.a[1] + e.b[1]) / 2, (e.a[2] + e.b[2]) / 2);
          if (at >= 0 && arr[at] > 0 && e.line != null && found.indexOf(e.line) < 0) found.push(e.line);
        }
        for (k = 0; k < job.dots.length && found.length < 3; k++) {
          e = job.dots[k]; at = f.indexAt(e.at[0], e.at[1], e.at[2]);
          if (at >= 0 && arr[at] > 0 && e.line != null && found.indexOf(e.line) < 0) found.push(e.line);
        }
        return found;
      };
      var loose = s.washedVolume > 0 ? linesIn(developed.washed) : [];
      var looseText = loose.length ? " They were written at source line" + (loose.length > 1 ? "s " : " ") + loose.join(", ") + (loose.length === 3 ? " (and perhaps more)." : ".") : "";
      if (!developed.reachesSubstrate) add("warning", "Development", "The simulated volume does not reach down to the substrate, so nothing in it can be attached. Choose a box that starts at the glass.", null);
      else if (s.keptVolume <= 0 && s.washedVolume <= 0) add(nExp ? "error" : "note", "Development", "Nothing reached the threshold dose in the simulated volume: after development the substrate is empty.", null);
      else if (s.keptVolume <= 0) add("error", "Development", "Nothing stays: " + fmt(s.washedVolume) + " µm³ hardened, but no part of it is connected to the substrate. Everything floats away in the developer.", loose.length ? loose[0] : null);
      else {
        add("good", "Development", fmt(s.keptVolume) + " µm³ of polymer stay on the substrate.", null);
        if (s.washedParts > 0) add("warning", "Loose parts", plural(s.washedParts, "part") + " (" + fmt(s.washedVolume) + " µm³) hardened without any connection to the substrate. " +
          (s.washedParts === 1 ? "It is" : "They are") + " washed away in the developer." + looseText.replace("They were", s.washedParts === 1 ? "It was" : "They were"), loose.length ? loose[0] : null);
      }
      if (s.overVolume > 0) add("error", "Damaged polymer", fmt(s.overVolume) + " µm³ were hardened by passes above the damage limit of the model (a teaching value, not a measurement). " +
        "Polymer written above the real damage power of a resist is rough, full of bubbles or torn apart; where that power lies depends on the resist, the machine and the speed.", null);
      // lines that are too weak alone but stand inside hardened polymer: the proximity effect at work
      if (c.under && f && s.keptVolume > 0) {
        var saved = 0, tried = 0, firstLine = null, segs = job.segments, step = Math.max(1, (segs.length / 20000) | 0);
        for (i = 0; i < segs.length; i += step) {
          var g = segs[i];
          if (g.state !== "under") continue;
          var at = f.indexAt((g.a[0] + g.b[0]) / 2, (g.a[1] + g.b[1]) / 2, (g.a[2] + g.b[2]) / 2);
          if (at < 0) continue;
          tried++;
          if (developed.kept[at] > 0) { saved++; if (firstLine === null) firstLine = g.line; }
        }
        var dSaved = 0, dTried = 0, dFirst = null;
        for (i = 0; i < job.dots.length; i++) {
          var dd = job.dots[i];
          if (dd.state !== "under") continue;
          var dAt = f.indexAt(dd.at[0], dd.at[1], dd.at[2]);
          if (dAt < 0) continue;
          dTried++;
          if (developed.kept[dAt] > 0) { dSaved++; if (dFirst === null) dFirst = dd.line; }
        }
        var lineWho = tried === saved ? "The lines that are below the threshold on their own" : "About " + Math.round(100 * saved / tried) + " % of the lines that are below the threshold on their own";
        if (saved > 0 && (keep || fade)) add("note", "Proximity effect", lineWho +
          " hardened all the same: their neighbours added the missing net dose (in this model the resist keeps the net dose of every pass" +
          (fade ? ", which fades between exposures with a memory time of " + fades + " (a teaching value)" : "") + "). A dense pattern needs less power than a single line.", firstLine);
        else if (saved > 0) add("note", "Weak lines in hardened polymer", lineWho + " lie in polymer that hardened all the same: other exposures hardened it" +
          (forget ? ", or passes followed each other there within about " + forget + ", before the resist forgot their light" : "") + ". Lines written separately do not add up in this model (MODEL.md, section 5.3).", firstLine);
        if (dSaved > 0) add("note", "Weak exposures that add up", (dTried === dSaved ? "The point exposures that are below the threshold on their own" : plural(dSaved, "point exposure") + " of the " + dTried + " below the threshold on their own") +
          " hardened all the same: " + (keep ? "the model keeps the net dose of every pass, and those at or near the same place added the missing part." :
            fade ? "the model keeps the net dose of every pass and lets it fade between exposures with a memory time of " + fades + " (a teaching value), and those at or near the same place added the missing part before it had faded." :
            "they followed each other at or near the same place" + (forget ? " within about " + forget : "") + ", so their net doses added up before the resist forgot them, or other exposures hardened the polymer there.") +
          " (MODEL.md, section 5.3)", dFirst);
      }
      if (f && f.resolved === false) add("note", "Coarse 3D view", "The finest line (" + fmtLen(f.finestLine) + ") is narrower than two cells of the simulated volume (" + fmtLen(Math.max(f.cell[0], f.cell[1])) +
        " each): the 3D view and the volumes are rough. Simulate a smaller region to see single lines properly.", null);
    }
    var memo = !forget ? " The resist has no floor here: the dose of every exposure adds up, and a point hardens where the sum reaches what it needs." :
      keep ? " The resist keeps a net dose at each point: light adds to it, the inflow of fresh inhibitor takes away a part at the floor rate while the light lasts, and the net dose of every pass (the part of its light above the floor) is kept and never forgotten (memory \"keep\"). A point hardens the first time its net dose reaches what it needs." :
      fade ? " The resist keeps a net dose at each point: light adds to it, and the inflow of fresh inhibitor takes away a part at the floor rate while the light lasts. Between exposures the net dose fades with a memory time of " + fades +
        ", a teaching value chosen inside the several hundred milliseconds over which Waller and von Freymann (2016) saw the widening of a line by its neighbour fade. So lines written a few milliseconds apart add up, lines a second apart hardly. A point hardens the first time its net dose reaches what it needs. The quick rise of that widening within a few milliseconds is left out." :
        " The resist keeps a net dose at each point: light adds to it, and while it is above zero it falls at the rate the floor power sets, as fresh inhibitor flows in. A point hardens the first time its net dose reaches what it needs. So the resist forgets a net dose below what it needs within about " + forget + ", and exposures add only when they follow each other that closely.";
    add("note", "About this simulation", disclaimer + memo + " Diffusion over larger distances, heat and the chemistry of the resist are left out.", null);
    return out;
  }

  /* ------------------------------------------------------------------------------ export --- */

  var PrintSim = {
    version: "1.2",
    reference: REF, calibrationMw: CALIBRATION_MW, disclaimer: disclaimer,
    optics: optics, objectives: objectives, resists: resists, machine: machine,
    model: model, plan: plan, field: field, develop: develop, inspect: inspect, shrunkBox: shrunkBox,
    erf: erf
  };
  if (typeof module === "object" && module && module.exports) module.exports = PrintSim;
  if (typeof window !== "undefined") window.PrintSim = PrintSim;
})();
