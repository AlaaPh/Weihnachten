/* The numbers behind module 20. Pure logic: it runs in the page (window.Flow) and in node
 * (tools/qa/test-modules-f.js). SI units inside, unless a name says otherwise.
 *
 * Filling: a round channel, laminar flow, the liquid pulled in by its own meniscus only.
 *   pressure   p = 2 gamma cos(theta) / r
 *   both ends open   L(t)^2 = gamma r cos(theta) t / (2 eta)     Lucas-Washburn: E. W. Washburn,
 *                    Phys. Rev. 17, 273 (1921), doi:10.1103/physrev.17.273
 *   far end closed   the trapped air is compressed until its extra pressure equals p. The liquid stops at the
 *                    share 1 / (1 + p0 / p): Zhao, Zhou, Doi (2018), doi:10.1088/1674-1056/27/2/024701
 * Left out: gravity (it would matter in metres, not in half a millimetre), drying, threads, roughness.
 */
(function (root) {
  "use strict";
  const AIR = 101325;                 // Pa, the normal pressure of the air
  const RHO = 1123, G = 9.81;         // kg/m^3 of SU8-2 (safety sheet)

  // Viscosity in mPa s. SU8 types: cSt of the data sheet (SU-8 2-25; SU-8 2000 series) times the density of the
  // safety sheet. Gamma-butyrolactone: PubChem CID 7302.
  const liquids = [
    { id: "gbl", name: "gamma-butyrolactone (the solvent)", eta: 1.75 },
    { id: "su8-2002", name: "SU-8 2002", eta: 7.5 * 1.123 },
    { id: "su8-2", name: "SU8-2 (used by the group)", eta: 45 * 1.123 },
    { id: "su8-10", name: "SU8-10", eta: 1050 * 1.187 },
    { id: "su8-25", name: "SU8-25", eta: 2500 * 1.2 },
  ];

  /* o: { radius µm, length µm, eta mPa s, theta degrees, gamma mN/m, closed } */
  function fill(o) {
    const r = o.radius * 1e-6, H = o.length * 1e-6, eta = o.eta * 1e-3, gamma = o.gamma * 1e-3;
    const cos = Math.cos(o.theta * Math.PI / 180), p = 2 * gamma * cos / r, wets = cos > 1e-6;
    const time = wets ? 2 * eta * H * H / (gamma * r * cos) : Infinity;          // both ends open
    const stop = !wets ? 0 : o.closed ? 1 / (1 + AIR / p) : 1;
    // closed: the time in units of `time` at which the front passes the share x (integral of the flow with the air pressure)
    const F = (x) => 2 * stop * (x * x / 2 - (1 - stop) * x - stop * (1 - stop) * Math.log(1 - x / stop));
    const share = function (t) {      // how far the liquid stands after t seconds, 0 to 1 of the length
      if (!wets || t <= 0) return 0;
      if (!o.closed) return Math.min(1, Math.sqrt(t / time));
      const u = t / time;
      let lo = 0, hi = stop;
      for (let i = 0; i < 60; i++) { const m = (lo + hi) / 2; if (F(m) < u) lo = m; else hi = m; }
      return lo;
    };
    return { pressure: p, wets: wets, time: time, stop: stop, share: share,
      // the moment the picture ends: full, or (closed) 99 % of the way to the place where it stops
      end: !wets ? 0 : o.closed ? time * F(0.99 * stop) : time,
      jurin: wets ? p / (RHO * G) : 0 };
  }

  const nice = (v) => v >= 100 ? String(Math.round(v)) : v >= 10 ? v.toFixed(0) : v >= 1 ? v.toFixed(1) : v.toFixed(2);
  function seconds(t) {
    if (!isFinite(t)) return "never";
    if (t <= 0) return "0 s";
    if (t < 0.01) return nice(t * 1000) + " ms";
    if (t < 120) return nice(t) + " s";
    return t < 5400 ? nice(t / 60) + " min" : nice(t / 3600) + " h";
  }

  /* Light in the filled channels: i da/dz = - c * (sum over the filled neighbours). An empty channel is no core.
     neighbours: one list of numbers (from 1) per channel; filled: the numbers; input: a number; cz: c times the length.
     -> the share of the light in every channel (an array), or null when the light starts in an empty channel. */
  function spread(neighbours, filled, input, cz) {
    const n = neighbours.length, on = new Set(filled);
    if (!on.has(input)) return null;
    let re = new Float64Array(n), im = new Float64Array(n);
    re[input - 1] = 1;
    const slope = function (a, b) {   // da/dz = i c H a
      const u = new Float64Array(n), v = new Float64Array(n);
      for (let i = 0; i < n; i++) if (on.has(i + 1)) neighbours[i].forEach((m) => { if (on.has(m)) { u[i] -= b[m - 1]; v[i] += a[m - 1]; } });
      return [u, v];
    };
    const steps = Math.max(1, Math.ceil(cz / 0.02)), h = cz / steps, add = (a, b, k) => a.map((x, i) => x + k * b[i]);
    for (let s = 0; s < steps && cz > 0; s++) {
      const a = slope(re, im), b = slope(add(re, a[0], h / 2), add(im, a[1], h / 2)), c = slope(add(re, b[0], h / 2), add(im, b[1], h / 2)), d = slope(add(re, c[0], h), add(im, c[1], h));
      re = re.map((x, i) => x + h / 6 * (a[0][i] + 2 * b[0][i] + 2 * c[0][i] + d[0][i]));
      im = im.map((x, i) => x + h / 6 * (a[1][i] + 2 * b[1][i] + 2 * c[1][i] + d[1][i]));
    }
    return Array.from(re, (x, i) => x * x + im[i] * im[i]);
  }

  /* The job of DLWChannels.script with one channel left closed: one new variable and two conditions. */
  function close(script, number) {
    if (!number) return script;
    const test = "$cols * $m + $k + 1 != $closed";
    const L = script.split("\n"), out = [];
    let ring = 0;                     // 1: inside the loop that writes one ring
    L.forEach(function (line) {
      if (/^var \$grow/.test(line)) { out.push(line, "var $closed = " + number + "            % this channel is not made: no ring, and the lines run through"); return; }
      if (/^ {6}for \$i = 0 to 24/.test(line)) { out.push("      if " + test); ring = 1; }
      if (/^\s+if \$d > 0$/.test(line)) { out.push(line.replace("$d > 0", "$d > 0 and " + test)); return; }
      out.push(ring ? "  " + line : line);
      if (ring && /^ {6}Write/.test(line)) { out.push("      end"); ring = 0; }
    });
    return out.join("\n");
  }

  const api = { AIR: AIR, liquids: liquids, fill: fill, seconds: seconds, spread: spread, close: close };
  if (typeof module === "object" && module.exports) module.exports = api; else root.Flow = api;
})(typeof window !== "undefined" ? window : globalThis);
