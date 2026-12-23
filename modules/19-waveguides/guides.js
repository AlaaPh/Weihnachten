/* WaveguideModel: the calculation behind module 16, light in coupled waveguides.
 *
 * Pure logic, no page: works in the browser (window.WaveguideModel) and in node (require).
 * Tests: tools/qa/test-modules-e.js. Lengths in micrometres, couplings in 1/µm.
 *
 * One round guide:  V = (2 pi r / lambda) sqrt(n1^2 - n2^2); the lowest mode is J0(U x / r) inside and
 *   K0(W x / r) outside, with U^2 + W^2 = V^2 and U J1(U) / J0(U) = W K1(W) / K0(W).
 * Two guides:       c = sqrt(2 D) / r * U^2 / V^3 * K0(W d / r) / K1(W)^2,  D = (n1^2 - n2^2) / (2 n1^2):
 *   the textbook formula for weakly guiding round cores. It gives 16.0 and 22.9 per mm for the two sets of
 *   doi:10.1088/1367-2630/aa7c82, whose authors calculated 16.3 and 23.
 * Many guides:      d(psi_n)/dz = i * sum over the nearest neighbours m of c_nm psi_m  (coupled-mode equations).
 *   Helical guides, seen from a frame that moves with them: c becomes c exp(i A . (r_n - r_m)) with
 *   A(z) = k dr/dz, k = 2 pi n1 / lambda, r(z) the path of the guides (equations 4 and 5 of the same paper).
 * The step is exp(i H h), with H taken in the middle of the step, by its power series: the sum of all
 * intensities stays 1 because the step is a rotation, not because anything is rescaled.
 */
(function (root) {
  "use strict";
  const PI = Math.PI;
  // Bessel functions from their integrals (periodic, or falling off so fast that a plain sum is exact)
  function J(n, x) { let s = 0; const N = 64 + 2 * Math.ceil(Math.abs(x)) + 2 * n; for (let i = 0; i < N; i++) { const t = (i + 0.5) * PI / N; s += Math.cos(n * t - x * Math.sin(t)); } return s / N; }
  function K(n, x) {
    if (!(x > 0)) return Infinity;
    const top = Math.acosh(1 + 40 / x), N = 160, h = top / N; let s = 0;
    for (let i = 0; i <= N; i++) { const t = i * h; s += (i === 0 || i === N ? 0.5 : 1) * Math.exp(-x * Math.cosh(t)) * Math.cosh(n * t); }
    return s * h;
  }
  const aperture = (n1, n2) => Math.sqrt(n1 * n1 - n2 * n2);
  const vNumber = (r, n1, n2, lambda) => 2 * PI * r / lambda * aperture(n1, n2);
  const CUTOFF = 2.405;

  // The lowest mode of one round guide.
  // null: no guide (the core has the lower index), or so weak (V < 0.55) that the light hardly notices the core.
  function mode(r, n1, n2, lambda) {
    const V = n1 > n2 ? vNumber(r, n1, n2, lambda) : 0;
    if (!(V >= 0.55)) return null;
    let a = 1e-6, b = Math.min(V, 2.404825) * (1 - 1e-9);
    const f = (u) => { const w = Math.sqrt(V * V - u * u); return u * J(1, u) * K(0, w) - w * K(1, w) * J(0, u); };
    const fa = f(a);
    for (let i = 0; i < 60; i++) { const m = (a + b) / 2; if (f(m) * fa > 0) a = m; else b = m; }
    const U = (a + b) / 2, W = Math.sqrt(V * V - U * U), edge = J(0, U) / K(0, W);
    const field = (x) => { x = Math.abs(x) / r; return x <= 1 ? J(0, U * x) : edge * K(0, W * x); };       // 1 on the axis
    // the share of the power inside the core, and the diameter at which the intensity is 1/e^2 of the middle.
    // Outside the core the steps grow with the distance: the tail of a thin core is very long.
    let inside = 0, all = 0; const far = r * (1 + 9 / W), add = (x, h) => field(x) * field(x) * x * h, N = 60, M = 120, q = Math.pow(far / r, 1 / M);
    for (let i = 0; i < N; i++) inside += add((i + 0.5) * r / N, r / N);
    all = inside; for (let i = 0; i < M; i++) { const x = r * Math.pow(q, i); all += add(x * Math.sqrt(q), x * (q - 1)); }
    let lo = 0, hi = far; for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (field(m) > Math.exp(-1)) lo = m; else hi = m; }
    return { V: V, U: U, W: W, single: V < CUTOFF, field: field, core: inside / all, diameter: lo + hi, decay: W / r };
  }
  // The coupling constant of two equal round guides whose axes are d apart.
  function coupling(d, r, n1, n2, lambda) {
    const m = mode(r, n1, n2, lambda), D = (n1 * n1 - n2 * n2) / (2 * n1 * n1), k1 = K(1, m.W);
    return Math.sqrt(2 * D) / r * m.U * m.U / Math.pow(m.V, 3) * K(0, m.W * d / r) / (k1 * k1);
  }

  /* The arrays: sites [x, y] in units of the spacing, seen along the light. */
  function sites(kind) {
    const out = [];
    if (kind === "pair") return [[-0.5, 0], [0.5, 0]];
    if (kind === "row") { for (let i = -8; i <= 8; i++) out.push([i, 0]); return out; }
    // honeycomb: horizontal zigzag chains, 13 guides each; the upper and the lower edge are zigzag edges
    const cols = 13, rows = 6, w = Math.sqrt(3) / 2;
    for (let m = 0; m < rows; m++) for (let k = 0; k < cols; k++)
      out.push([(k - (cols - 1) / 2) * w, ((rows - 1) / 2 - m) * 1.5 + ((k + m) % 2 ? 0.25 : -0.25)]);
    return out;
  }
  function neighbours(list) {
    return list.map((p) => list.reduce(function (a, q, j) { const d = Math.hypot(q[0] - p[0], q[1] - p[1]); if (d > 0.5 && d < 1.01) a.push(j); return a; }, []));
  }

  /* Follow the light. o: { sites, c, length, start: [[site, amplitude], ...], steps (stored planes),
   *   helix: { radius, pitch, hand (1 or -1), spacing, k } or null }
   * -> { steps, n, z: [..], p: Float32Array intensities p[plane * n + site], total: the largest deviation of the sum from 1 } */
  function propagate(o) {
    const n = o.sites.length, near = neighbours(o.sites), planes = o.steps || 240, h0 = o.length / planes;
    const hx = o.helix && o.helix.radius > 0 ? o.helix : null, om = hx ? 2 * PI / hx.pitch : 0;
    const sub = Math.max(1, Math.ceil(h0 * Math.max(o.c * 3 / 0.4, hx ? om / 0.05 : 0))), h = h0 / sub;
    let re = new Float64Array(n), im = new Float64Array(n), norm = 0;
    o.start.forEach((s) => { norm += s[1] * s[1]; });
    o.start.forEach((s) => { re[s[0]] = s[1] / Math.sqrt(norm); });
    const p = new Float32Array((planes + 1) * n); let drift = 0;
    const store = function (k) { let s = 0; for (let i = 0; i < n; i++) { const q = re[i] * re[i] + im[i] * im[i]; p[k * n + i] = q; s += q; } drift = Math.max(drift, Math.abs(s - 1)); };
    const links = []; near.forEach((list, i) => list.forEach((j) => links.push([i, j, o.sites[i][0] - o.sites[j][0], o.sites[i][1] - o.sites[j][1]])));
    const L = links.length, a = new Int32Array(L), b = new Int32Array(L), hr = new Float64Array(L), hi = new Float64Array(L);
    links.forEach((l, i) => { a[i] = l[0]; b[i] = l[1]; hr[i] = o.c; });
    let tr = new Float64Array(n), ti = new Float64Array(n), ur = new Float64Array(n), ui = new Float64Array(n);
    store(0);
    let z = 0;
    for (let k = 1; k <= planes; k++) {
      for (let s = 0; s < sub; s++) {
        if (hx) {
          const phi = om * (z + h / 2) * hx.hand, A = hx.k * hx.radius * om * hx.hand * hx.spacing;   // A = k dr/dz, times the spacing
          const ax = -A * Math.sin(phi), ay = A * Math.cos(phi);
          for (let l = 0; l < L; l++) { const q = ax * links[l][2] + ay * links[l][3]; hr[l] = o.c * Math.cos(q); hi[l] = o.c * Math.sin(q); }
        }
        tr.set(re); ti.set(im);
        for (let q = 1; q <= 12; q++) {                    // exp(i H h) psi = sum of (i H h)^q psi / q!
          ur.fill(0); ui.fill(0);
          for (let l = 0; l < L; l++) { ur[a[l]] += hr[l] * tr[b[l]] - hi[l] * ti[b[l]]; ui[a[l]] += hr[l] * ti[b[l]] + hi[l] * tr[b[l]]; }
          for (let i = 0; i < n; i++) { const x = -ui[i] * h / q, y = ur[i] * h / q; tr[i] = x; ti[i] = y; re[i] += x; im[i] += y; }
        }
        z += h;
      }
      store(k);
    }
    return { steps: planes, n: n, length: o.length, p: p, drift: drift, at: (plane, site) => p[plane * n + site] };
  }

  const api = { J: J, K: K, aperture: aperture, vNumber: vNumber, CUTOFF: CUTOFF, mode: mode, coupling: coupling, sites: sites, neighbours: neighbours, propagate: propagate };
  if (typeof module === "object" && module.exports) module.exports = api; else root.WaveguideModel = api;
})(typeof window !== "undefined" ? window : globalThis);
