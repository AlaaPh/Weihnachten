/* PrintLab.player: a GWL job being printed, in 3D and to scale, and then developed.
 *
 *   const player = await PrintLab.player(target, { script: "0 0 0\n5 0 0\nWrite" });
 *
 * It is built on three finished parts: Stage3D (assets/stage3d.js, the 3D stage), GWL
 * (assets/lab/gwl.js, the interpreter) and PrintSim (assets/lab/sim.js, the dose model). This
 * file loads them itself when a page has not included them. The reference: assets/lab/PLAYER.md.
 *
 * A TEACHING simulation with a threshold model. It is not Nanoscribe's software.
 *
 * Why the player has a line batch of its own: stage.lines() of Stage3D gives every segment of a
 * batch the same cross-section, and here every segment has the one its dose predicts. The batch
 * below (Paths) is built like the one of the stage (one capsule, drawn once per segment in a
 * single draw call, placed by the vertex shader) and adds per segment: its two half sizes, the
 * moment it is written, whether it is below the threshold or over-exposed, and whether it washes
 * away. Showing the job at another moment is then one number on the graphics card.
 */
(function () {
  "use strict";

  const SELF = document.currentScript ? document.currentScript.src : "";
  const PrintLab = window.PrintLab = window.PrintLab || {};

  /* ------------------------------------------------------------------ small helpers --- */

  const clamp = function (v, lo, hi) { return Math.min(hi, Math.max(lo, v)); };
  const ease = function (x) { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
  const now = function () { return performance.now(); };
  function nice(v) {                       // 1, 2 or 5 times a power of ten, not above v
    const p = Math.pow(10, Math.floor(Math.log10(v))), m = v / p;
    return (m >= 5 ? 5 : m >= 2 ? 2 : 1) * p;
  }
  function num(v) { return String(+(+v).toPrecision(3)); }
  function fmtTime(s) {
    // below a nanosecond it is a rounding remainder, not a time (a job that exposes nothing)
    if (!(s >= 1e-9)) return "0 s";
    if (s < 1e-3) return num(s * 1e6) + " µs";
    if (s < 1) return num(s * 1e3) + " ms";
    if (s < 60) return num(s) + " s";
    if (s < 3600) return Math.floor(s / 60) + " min " + Math.round(s % 60) + " s";
    return Math.floor(s / 3600) + " h " + Math.round((s % 3600) / 60) + " min";
  }
  function fmtLen(um) {
    const a = Math.abs(um);
    if (a < 1e-9) return "0 µm";
    if (a < 1) return num(um * 1000) + " nm";
    if (a < 1000) return num(um) + " µm";
    return num(um / 1000) + " mm";
  }
  function fmtVol(v) { return v < 0.01 ? num(v * 1000) + " × 10⁻³ µm³" : num(v) + " µm³"; }
  function plural(n, one, many) { return n + " " + (n === 1 ? one : (many || one + "s")); }
  function el(tag, cls, parent, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined) node.textContent = text;
    if (parent) parent.appendChild(node);
    return node;
  }
  // the number of entries of the ascending array a that are <= x
  function upper(a, x, n) {
    let lo = 0, hi = n === undefined ? a.length : n;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (a[mid] <= x) lo = mid + 1; else hi = mid; }
    return lo;
  }

  /* ------------------------------------------------------- the parts this file needs --- */

  const loading = {};
  function need(test, file) {
    if (test()) return Promise.resolve();
    if (!loading[file]) {
      loading[file] = new Promise(function (resolve, reject) {
        const s = document.createElement("script");
        s.src = SELF ? new URL(file, SELF).href : file;
        s.onload = function () { if (test()) resolve(); else reject(new Error(file + " did not start")); };
        s.onerror = function () { reject(new Error(file + " could not be loaded (" + s.src + ")")); };
        document.head.appendChild(s);
      });
    }
    return loading[file];
  }
  function parts() {
    return Promise.all([
      need(function () { return !!window.Stage3D; }, "../stage3d.js"),
      need(function () { return !!window.GWL; }, "gwl.js"),
      need(function () { return !!window.PrintSim; }, "sim.js"),
    ]);
  }

  /* --------------------------------------------------------------------- the style --- */
  // Added to the page once, like the rules of the stage: assets/style.css need not know the player.

  const CSS = [
    ".pl{position:relative}",
    ".pl-view{position:relative;border-radius:12px}",
    ".pl-view>canvas,.pl-view>.s3d>canvas{display:block;width:100%}",
    ".pl-hud{position:absolute;left:16px;top:12px;right:150px;pointer-events:none;color-scheme:dark;white-space:nowrap;",
    "  font:500 12.5px/1.5 var(--mono,ui-monospace,Menlo,Consolas,monospace);color:rgba(214,219,245,.92);text-shadow:0 0 6px #0a0d1b,0 0 2px #0a0d1b}",
    ".pl-hud b{font-weight:600;color:#fff}",
    ".pl-hud small{display:block;font-size:11.5px;font-weight:400;color:rgba(170,178,220,.9)}",
    ".pl-hud i{display:inline-block;vertical-align:middle;margin-right:7px;font-style:normal}",
    ".pl-key{display:flex;flex-wrap:wrap;gap:2px 16px;margin-top:5px;font-size:11.5px;font-weight:400;color:rgba(190,197,232,.92)}",
    ".pl-key span{display:inline-flex;align-items:center;gap:7px;white-space:nowrap}",
    ".pl-key .under::before{content:\"\";width:22px;height:0;border-top:2px dashed #8c94ba}",
    ".pl-key .over::before{content:\"\";width:11px;height:11px;border-radius:50%;background:radial-gradient(#ffb45e 0 34%,#3a1d0d 36% 100%);box-shadow:0 0 0 1px #c96f24}",
    ".pl-key .frame::before{content:\"\";width:12px;height:10px;border:1px solid #8f97ff;opacity:.8}",
    ".pl-key .halo{display:none}.pl[data-view=dose] .pl-key .halo{display:inline-flex}",
    ".pl-key .halo::before{content:\"\";width:13px;height:11px;border-radius:50%;border:1px solid rgba(255,233,184,.8);background:rgba(255,233,184,.22)}",
    ".pl-narrow .pl-hud{left:12px;top:10px;right:100px;font-size:11.5px}.pl-narrow .pl-hud small{font-size:11px}.pl-narrow .pl-key{font-size:11px;gap:1px 12px}",
    ".pl-msg{position:absolute;inset:0;display:grid;place-items:center;padding:18px;border-radius:12px;color-scheme:dark}",
    ".pl-msg[hidden]{display:none}",
    ".pl-card{max-width:min(560px,100%);max-height:100%;overflow:auto;padding:16px 18px;border:1px solid #363d76;border-radius:14px;background:rgba(13,16,36,.94);",
    "  font:400 14.5px/1.5 var(--sans,system-ui,sans-serif);color:#eceef8;box-shadow:0 18px 40px -18px #000}",
    ".pl-card h3{margin:0 0 6px;font:600 15px/1.35 var(--sans,system-ui,sans-serif);color:#fff;display:flex;gap:9px;align-items:baseline}",
    ".pl-card h3::before{content:\"\";flex:none;width:8px;height:8px;border-radius:50%;background:var(--pl-dot,#8f97ff);transform:translateY(-1px)}",
    ".pl-card.error{--pl-dot:#ff2e5f;border-color:#7a2a45}",
    ".pl-card p{margin:0 0 8px}.pl-card p:last-child{margin-bottom:0}.pl-card .hint{color:#b9c0e6}",
    ".pl-card code{display:block;margin:8px 0;padding:7px 10px;border-radius:8px;background:#0a0d1b;border:1px solid #252b4e;font:12.5px/1.5 var(--mono,ui-monospace,Menlo,Consolas,monospace);white-space:pre-wrap;overflow-wrap:anywhere;color:#d6dbf5}",
    ".pl-card code b{color:#9ba2c4;font-weight:400;margin-right:10px}",
    ".pl-card ul{margin:6px 0 0;padding-left:18px}.pl-card li{margin:0 0 4px}",
    ".pl .controls{gap:10px 16px}",
    ".pl-time{flex:1 1 200px;display:flex;align-items:center;gap:10px;min-width:0}",
    ".pl-time input{flex:1 1 auto;width:auto;min-width:70px}",
    ".pl-time output{flex:none;min-width:7.2ch;text-align:right;font-family:var(--mono,ui-monospace,Menlo,Consolas,monospace);font-size:13px;color:var(--mute,#9ba2c4)}",
    ".pl-chips{display:inline-flex;flex-wrap:wrap;gap:6px}",
    ".pl-chips button{min-height:36px;padding:6px 14px;font-size:13.5px}",
    ".pl-chips button[aria-pressed=true]{background:#eceef8;border-color:#eceef8;color:#0a0d1b}",
    ".pl-chips button:disabled{opacity:.45;cursor:default}",
    ".pl-speed select{padding:5px 8px;font-size:13.5px}",
    ".pl-open{font-size:14px;color:#eceef8;text-decoration:none;border-bottom:1px solid #5a63b8;padding-bottom:1px;white-space:nowrap}",
    ".pl-open:hover{border-color:var(--laser,#ff2e5f)}",
    ".pl-caption{margin:10px 6px 2px;font-size:13.5px;line-height:1.5;color:var(--mute,#9ba2c4);max-width:none}",
    ".pl-caption:empty{display:none}",
    ".pl-caption small{display:block;font-size:12.5px;opacity:.85;margin-top:2px}",
    ".pl-verdict{margin:0;padding:8px 12px 9px;border-top:1px solid rgba(143,151,255,.28);font-size:13.5px;line-height:1.45;color:var(--ink,#eceef8);color-scheme:dark}",
    ".pl-verdict[hidden]{display:none}",
    ".pl-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}",
    ".pl :focus-visible{outline:2px solid var(--laser,#ff2e5f);outline-offset:2px}",
  ].join("\n");
  function addStyle() {
    if (document.getElementById("printlab-player-style")) return;
    const style = document.createElement("style");
    style.id = "printlab-player-style";
    style.textContent = CSS;
    document.head.appendChild(style);
  }

  /* ---------------------------------------------- the job as numbers for the picture --- */

  const KIND = { ok: 0, under: 1, over: 2 };

  /**
   * Segments and point exposures of a job, merged in the order they are written, as typed arrays.
   * Coordinates are those of the scene: x and y on the sample, z up from the substrate (down from
   * it when `flip`, which is dip-in writing: the structure hangs from the substrate).
   */
  function prepare(job, events, flip) {
    const segs = job.segments || [], dots = job.dots || [], n = segs.length + dots.length;
    const op = job.optics, w0 = op.w0, zR = op.zR, zs = flip ? -1 : 1;
    const byIndex = [];
    (events || []).forEach(function (e, i) { if (e) byIndex[typeof e.index === "number" ? e.index : i] = e; });
    const P = {
      n: n, A: new Float32Array(3 * n), B: new Float32Array(3 * n), dim: new Float32Array(4 * n), kind: new Float32Array(2 * n),
      t0: new Float64Array(n), t1: new Float64Array(n), org: new Float32Array(2 * n), src: new Array(n), dot: new Uint8Array(n),
      events: byIndex, moves: false, under: 0, over: 0,
    };
    // a line below the threshold hardens nothing: it is drawn as a thin dashed ghost
    const ghostW = 0.3 * w0, ghostH = 0.6 * zR, minW = 0.25 * w0, minH = 0.5 * zR;
    const lab = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]];
    const sample = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]];
    function grow(b, x, y, z, rw, rh) {
      if (x - rw < b[0][0]) b[0][0] = x - rw; if (x + rw > b[1][0]) b[1][0] = x + rw;
      if (y - rw < b[0][1]) b[0][1] = y - rw; if (y + rw > b[1][1]) b[1][1] = y + rw;
      if (z - rh < b[0][2]) b[0][2] = z - rh; if (z + rh > b[1][2]) b[1][2] = z + rh;
    }
    let i = 0, j = 0, k = 0, ox0 = null, oy0 = 0, maxW = 0, maxH = 0, thin = Infinity;
    const ob = [[Infinity, Infinity], [-Infinity, -Infinity]];      // where the stage has been
    while (k < n) {
      const takeDot = i >= segs.length || (j < dots.length && dots[j].t0 < segs[i].t0);
      const s = takeDot ? dots[j++] : segs[i++];
      const a = takeDot ? s.at : s.a, b = takeDot ? s.at : s.b;
      const e = byIndex[s.event], o = e && e.stage ? e.stage : [0, 0];
      const kind = KIND[s.state] === undefined ? 0 : KIND[s.state];
      let w = s.width, h = takeDot ? s.length : s.height;
      if (kind === 1 || !(w > 0)) { w = ghostW; h = ghostH; } else { w = Math.max(w, minW); h = Math.max(h, minH); }
      if (kind !== 1) { if (w > maxW) maxW = w; if (h > maxH) maxH = h; if (w < thin) thin = w; }
      P.A[3 * k] = a[0]; P.A[3 * k + 1] = a[1]; P.A[3 * k + 2] = zs * a[2];
      P.B[3 * k] = b[0]; P.B[3 * k + 1] = b[1]; P.B[3 * k + 2] = zs * b[2];
      P.dim[4 * k] = w / 2; P.dim[4 * k + 1] = h / 2;
      P.kind[2 * k] = kind; P.kind[2 * k + 1] = kind === 1 ? 1 : 0;
      P.t0[k] = s.t0; P.t1[k] = s.t1; P.org[2 * k] = o[0]; P.org[2 * k + 1] = o[1];
      P.src[k] = s; P.dot[k] = takeDot ? 1 : 0;
      if (kind === 1) P.under++; else if (kind === 2) P.over++;
      if (ox0 === null) { ox0 = o[0]; oy0 = o[1]; } else if (o[0] !== ox0 || o[1] !== oy0) P.moves = true;
      if (o[0] < ob[0][0]) ob[0][0] = o[0]; if (o[0] > ob[1][0]) ob[1][0] = o[0];
      if (o[1] < ob[0][1]) ob[0][1] = o[1]; if (o[1] > ob[1][1]) ob[1][1] = o[1];
      grow(lab, a[0] - o[0], a[1] - o[1], a[2], w / 2, h / 2); grow(lab, b[0] - o[0], b[1] - o[1], b[2], w / 2, h / 2);
      grow(sample, a[0], a[1], a[2], w / 2, h / 2); grow(sample, b[0], b[1], b[2], w / 2, h / 2);
      k++;
    }
    if (!n) { lab[0] = [-2, -2, 0]; lab[1] = [2, 2, 1]; sample[0] = [-2, -2, 0]; sample[1] = [2, 2, 1]; }
    if (!n) { ob[0] = [0, 0]; ob[1] = [0, 0]; }
    // Where written things are seen from the beam until the job ends: each exposure, at every
    // stage position that follows it (after a stage move, what was written slides away).
    const env = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]];
    let sx0 = Infinity, sy0 = Infinity, sx1 = -Infinity, sy1 = -Infinity;
    for (k = n - 1; k >= 0; k--) {
      const ox = P.org[2 * k], oy = P.org[2 * k + 1], rw = P.dim[4 * k], rh = P.dim[4 * k + 1];
      if (ox < sx0) sx0 = ox; if (ox > sx1) sx1 = ox; if (oy < sy0) sy0 = oy; if (oy > sy1) sy1 = oy;
      for (let q = 0; q < 2; q++) {
        const X = q ? P.B : P.A, x = X[3 * k], y = X[3 * k + 1], z = zs * X[3 * k + 2];
        grow(env, x - sx1, y - sy1, z, rw, rh); grow(env, x - sx0, y - sy0, z, rw, rh);
      }
    }
    if (!n) { env[0] = lab[0].slice(); env[1] = lab[1].slice(); }
    P.lab = lab; P.sample = sample; P.origins = ob; P.envelope = env;
    P.maxW = maxW || 2 * minW; P.maxH = maxH || 2 * minH; P.thin = isFinite(thin) ? thin : null;
    P.ghost = [ghostW, ghostH];
    return P;
  }

  /**
   * Job time to the fraction of the screen time, 0 to 1. Writing keeps its proportions; jumps
   * get at most 18 % of the time, a stage move 0.7 s, the interface finder 1 s and a wait 0.5 s
   * of a playback that lasts `seconds` (together at most half of it).
   */
  function timeMap(job, seconds) {
    const tl = job.timeline || [], m = tl.length;
    let W = 0, J = 0, F = 0, i;
    const cost = new Float64Array(m);
    for (i = 0; i < m; i++) {
      const e = tl[i], dt = Math.max(0, e.t1 - e.t0);
      if (e.kind === "write") W += dt;
      else if (e.kind === "jump") J += dt;
      else if (dt > 0) { cost[i] = e.kind === "interface" ? 1 : e.kind === "stage" ? 0.7 : 0.5; F += cost[i]; }
    }
    const fixed = F > 0 ? Math.min(0.5, F / seconds) : 0;
    const jump = W + J > 0 ? (1 - fixed) * (W > 0 ? Math.min(0.18, J / (W + J)) : 1) : 0;
    const write = W > 0 ? 1 - fixed - jump : 0;
    const T = new Float64Array(m + 2), U = new Float64Array(m + 2), start = new Float64Array(m);
    let u = 0, c = 1, t = 0;
    for (i = 0; i < m; i++) {
      const e = tl[i], dt = Math.max(0, e.t1 - e.t0);
      start[i] = e.t0;
      u += e.kind === "write" ? write * dt / W : e.kind === "jump" ? jump * dt / J : F > 0 ? fixed * cost[i] / F : 0;
      t = Math.max(t, e.t1);
      T[c] = t; U[c] = u; c++;
    }
    const end = Math.max(job.duration || 0, t, 1e-12);
    T[c] = end; U[c] = u > 0 ? u : 1; c++;
    const total = U[c - 1];
    for (i = 0; i < c; i++) U[i] /= total;
    function interp(X, Y, x) {
      if (x <= X[0]) return Y[0];
      if (x >= X[c - 1]) return Y[c - 1];
      const k = Math.max(1, Math.min(c - 1, upper(X, x, c)));
      const span = X[k] - X[k - 1];
      return span > 0 ? Y[k - 1] + (Y[k] - Y[k - 1]) * (x - X[k - 1]) / span : Y[k];
    }
    return {
      duration: end, starts: start,
      uOf: function (time) { return interp(T, U, time); },
      tOf: function (frac) { return interp(U, T, frac); },
      // the timeline entry that is running at job time `time` (or null)
      entryAt: function (time) {
        const k = upper(start, time, m) - 1;
        return k >= 0 && time <= tl[k].t1 ? tl[k] : null;
      },
    };
  }

  /* --------------------------------------------------- the look of exposed resist --- */
  // One rule for the tubes and for the dose surface: below the level of the liquid resist the
  // exposed material is latent (faint, amber), above it it is developed polymer.

  function sharedUniforms(stage, flip, spot) {
    const T = stage.THREE, look = window.Stage3D.look;
    return {
      uDevelop: { value: new T.Vector3(0, 1e9, 0.1) },          // all developed (0..1); the liquid level; its softness
      uSolid: { value: 0 },                                      // how solid latent material is drawn (the dose view)
      uFlip: { value: flip ? -1 : 1 },
      uLatent: { value: new T.Color(look.latent) },
      uGlow: { value: new T.Color(look.hot).multiplyScalar(12) },
      uOver: { value: new T.Color("#ff9a3c").multiplyScalar(2.6) },
      uChar: { value: new T.Color("#2a1710") },
      uGhost: { value: new T.Color("#8c94ba") },
      uSpot: { value: spot },
    };
  }
  const FRAGMENT_LOOK = [
    "uniform vec3 uLatent; uniform vec3 uGlow; uniform vec3 uOver; uniform vec3 uChar; uniform vec3 uGhost; uniform float uSolid; uniform float uSpot; uniform float uFlip;",
    "varying float vDeveloped; varying vec3 vPlace;",
  ].join("\n");

  // the surface of the dose field (an isosurface of the stage) with that look
  function solidMaterial(stage, shared) {
    const mat = window.Stage3D.materials.polymer();
    mat.onBeforeCompile = function (shader) {
      window.Stage3D.shade(shader);
      Object.assign(shader.uniforms, shared);
      shader.vertexShader = shader.vertexShader
        .replace("void main() {", "uniform vec3 uDevelop;\nvarying float vDeveloped; varying vec3 vPlace;\nvoid main() {")
        .replace("#include <begin_vertex>", "#include <begin_vertex>\nvPlace = position;\nvDeveloped = max( uDevelop.x, smoothstep( uDevelop.y - uDevelop.z, uDevelop.y + uDevelop.z, position.z ) );");
      shader.fragmentShader = shader.fragmentShader
        .replace("void main() {", FRAGMENT_LOOK + "\nvoid main() {")
        .replace("#include <color_fragment>", "#include <color_fragment>\ndiffuseColor.rgb = mix( mix( uLatent, diffuseColor.rgb, uSolid * 0.5 ), diffuseColor.rgb, vDeveloped );")
        .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor = mix( 0.8, roughnessFactor, vDeveloped );")
        .replace("#include <opaque_fragment>", "outgoingLight = mix( uLatent * ( 0.06 + 1.5 * pow( 1.0 - saturate( abs( dot( normal, normalize( vViewPosition ) ) ) ), 2.0 ) ) + totalDiffuse * 0.42 + totalSpecular * 1.3, outgoingLight, max( vDeveloped, uSolid ) );\n#include <opaque_fragment>");
    };
    mat.customProgramCacheKey = function () { return "pl-solid"; };
    return mat;
  }

  // polymer hardened by an over-exposed pass, on the dose surface: dark, with glowing specks
  function burntMaterial(stage, shared) {
    const mat = window.Stage3D.materials.polymer({ roughness: 0.92, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    mat.onBeforeCompile = function (shader) {
      Object.assign(shader.uniforms, shared);
      shader.vertexShader = shader.vertexShader
        .replace("void main() {", "varying vec3 vPlace;\nvoid main() {")
        .replace("#include <begin_vertex>", "#include <begin_vertex>\nvPlace = position;");
      shader.fragmentShader = shader.fragmentShader
        .replace("void main() {", "uniform vec3 uOver; uniform vec3 uChar; uniform float uSpot;\nvarying vec3 vPlace;\nvoid main() {")
        .replace("#include <color_fragment>", "#include <color_fragment>\ndiffuseColor.rgb = uChar;")
        .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\nvec3 lnQ = vPlace * uSpot;\ntotalEmissiveRadiance += uOver * smoothstep( 0.1, 0.55, sin( lnQ.x ) * sin( lnQ.y + 1.7 ) * sin( lnQ.z + 0.6 ) + 0.25 * sin( lnQ.x * 2.3 + lnQ.z ) );");
    };
    mat.customProgramCacheKey = function () { return "pl-burnt"; };
    return mat;
  }

  /* -------------------------------------------------------------- the line batch --- */

  class Paths {
    constructor(stage, P, shared, o) {
      const T = stage.THREE, n = Math.max(1, P.n);
      this.stage = stage; this.count = P.n;
      const detail = n > 20000 ? 6 : 12, rings = n > 20000 ? 1 : 3;
      // one capsule along x, as offsets on a unit sphere: its first half belongs to the start of
      // the segment (aEnd = 0), its second half to the end (aEnd = 1)
      const pos = [], end = [], index = [], rows = [];
      for (let j = 0; j <= rings; j++) rows.push([(-1 + j / rings) * Math.PI / 2, 0]);
      for (let j = 0; j <= rings; j++) rows.push([(j / rings) * Math.PI / 2, 1]);
      rows.forEach(function (row) {
        for (let i = 0; i < detail; i++) {
          const phi = (i / detail) * 2 * Math.PI;
          pos.push(Math.sin(row[0]), Math.cos(row[0]) * Math.cos(phi), Math.cos(row[0]) * Math.sin(phi));
          end.push(row[1]);
        }
      });
      for (let r = 0; r < rows.length - 1; r++) {
        for (let i = 0; i < detail; i++) {
          const a = r * detail + i, b = r * detail + (i + 1) % detail, c = a + detail, d = b + detail;
          index.push(a, b, c, b, d, c);
        }
      }
      const g = this.geometry = new T.InstancedBufferGeometry();
      g.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
      g.setAttribute("normal", new T.Float32BufferAttribute(pos, 3));   // replaced in the shader; three.js wants one
      g.setAttribute("aEnd", new T.Float32BufferAttribute(end, 1));
      g.setIndex(index);
      g.setAttribute("aA", new T.InstancedBufferAttribute(P.A, 3));
      g.setAttribute("aB", new T.InstancedBufferAttribute(P.B, 3));
      g.setAttribute("aDim", new T.InstancedBufferAttribute(P.dim, 4));
      g.setAttribute("aKind", new T.InstancedBufferAttribute(P.kind, 2));
      g.instanceCount = 0;

      const uniforms = this.uniforms = Object.assign({
        uNow: { value: 0 },
        uHot: { value: 0 },                                     // how long (in screen fraction) a just-written piece glows
        uWash: { value: 0 },                                    // 0..1: what is not attached drifts away and shrinks
        uDrift: { value: new T.Vector3(0, 0, 0) },
        uBox0: { value: new T.Vector3() }, uBox1: { value: new T.Vector3() },
        uBoxOn: { value: 0 },                                   // 1: nothing is drawn inside the box; 2: only what glows
        uDash: { value: o.dash },
      }, shared);
      // the vertex shader, shared by the picture and by the shadow
      const head = [
        "attribute vec3 aA; attribute vec3 aB; attribute vec4 aDim; attribute vec2 aKind; attribute float aEnd;",
        "uniform float uNow; uniform float uHot; uniform vec3 uDevelop; uniform float uWash; uniform vec3 uDrift; uniform float uFlip;",
        "varying float vHeat; varying float vDeveloped; varying vec2 vKind; varying float vAlong; varying vec3 vPlace;",
        "void main() {",
        "  float lnSpan = max( aDim.w - aDim.z, 1.0e-9 );",
        "  float lnShown = clamp( ( uNow - aDim.z ) / lnSpan, 0.0, 1.0 );            // how much of this segment is written",
        "  float lnOn = step( aDim.z, uNow );                                        // has it begun?",
        "  float lnGone = aKind.y * uWash;                                           // washed away",
        "  vec3 lnHalf = vec3( aDim.x, aDim.x, aDim.y );",
        "  vec3 lnHead = mix( aA, aB, lnShown );",
        "  vec3 lnA = aA / lnHalf, lnB = lnHead / lnHalf;                            // the space in which the voxel is a unit sphere",
        "  vec3 lnT = lnB - lnA; float lnLength = length( lnT );",
        "  lnT = lnLength > 1.0e-6 ? lnT / lnLength : vec3( 1.0, 0.0, 0.0 );",
        "  vec3 lnU = abs( lnT.z ) < 0.9999 ? normalize( cross( vec3( 0.0, 0.0, 1.0 ), lnT ) ) : vec3( 1.0, 0.0, 0.0 );",
        "  vec3 lnN = position.x * lnT + position.y * lnU + position.z * cross( lnT, lnU );",
        "  vec3 lnPlace = ( mix( lnA, lnB, aEnd ) + lnN ) * lnHalf;",
        "  float lnSeed = fract( float( gl_InstanceID ) * 0.61803 );",
        "  lnPlace = mix( 0.5 * ( aA + lnHead ), lnPlace, lnOn * ( 1.0 - lnGone * lnGone ) ) + uDrift * lnGone * ( 0.5 + lnSeed );",
        "  float lnAge = uNow - mix( aDim.z, aDim.z + lnSpan * lnShown, aEnd );",
        "  vHeat = uHot > 0.0 ? lnOn * clamp( 1.0 - lnAge / uHot, 0.0, 1.0 ) : 0.0;",
        "  vDeveloped = max( uDevelop.x, smoothstep( uDevelop.y - uDevelop.z, uDevelop.y + uDevelop.z, max( lnPlace.z * uFlip, 0.0 ) ) );   // (an end below the surface, which is not drawn, must not tint the pillar)",
        "  vKind = aKind; vAlong = distance( aA, aB ) * lnShown * aEnd; vPlace = lnPlace;",
      ].join("\n");
      const cut = [
        "uniform vec3 uBox0; uniform vec3 uBox1; uniform float uBoxOn; uniform float uDash;",
        "varying float vHeat; varying vec2 vKind; varying float vAlong;",
      ].join("\n");
      const mat = this.material = stage.material("polymer").clone();
      mat.onBeforeCompile = function (shader) {
        window.Stage3D.shade(shader);
        Object.assign(shader.uniforms, uniforms);
        shader.vertexShader = shader.vertexShader
          .replace("void main() {", head)
          .replace("#include <beginnormal_vertex>", "vec3 objectNormal = normalize( lnN / lnHalf );")
          .replace("#include <begin_vertex>", "vec3 transformed = lnPlace;");
        shader.fragmentShader = shader.fragmentShader
          .replace("void main() {", FRAGMENT_LOOK + "\n" + cut + "\nvoid main() {\n" + [
            "if ( vPlace.z * uFlip < 0.0 ) discard;                                    // below the surface is glass: nothing hardens there",
            "bool lnInside = uBoxOn > 0.5 && all( greaterThan( vPlace, uBox0 ) ) && all( lessThan( vPlace, uBox1 ) );",
            "if ( lnInside && ( uBoxOn < 1.5 || vHeat < 0.03 ) ) discard;",
            "float lnUnder = step( 0.5, vKind.x ) * step( vKind.x, 1.5 ), lnOver = step( 1.5, vKind.x );",
            "if ( lnUnder > 0.5 && fract( vAlong / uDash ) > 0.5 ) discard;",
            "vec3 lnQ = vPlace * uSpot;",
            "float lnBurn = lnOver * smoothstep( 0.1, 0.55, sin( lnQ.x ) * sin( lnQ.y + 1.7 ) * sin( lnQ.z + 0.6 ) + 0.25 * sin( lnQ.x * 2.3 + lnQ.z ) );",
          ].join("\n"))
          .replace("#include <color_fragment>", "#include <color_fragment>\ndiffuseColor.rgb = mix( mix( uLatent, diffuseColor.rgb, vDeveloped ), uChar, lnOver );")
          .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor = mix( 0.95, roughnessFactor, vDeveloped * ( 1.0 - lnOver ) );")
          .replace("#include <metalnessmap_fragment>", "#include <metalnessmap_fragment>\nmetalnessFactor *= vDeveloped;")
          .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance += ( uGlow * pow( vHeat, 4.0 ) + vec3( 4.4, 0.28, 0.75 ) * vHeat * vHeat * ( 1.0 - vHeat ) ) + uOver * lnBurn;")
          // latent polymer: a clear body with bright edges, so that it stands out in the clear liquid
          .replace("#include <opaque_fragment>", [
            "outgoingLight = mix( uLatent * ( 0.06 + 1.5 * pow( 1.0 - saturate( abs( dot( normal, normalize( vViewPosition ) ) ) ), 2.0 ) ) + totalDiffuse * 0.42 + totalSpecular * 1.3 + totalEmissiveRadiance, outgoingLight, max( vDeveloped, lnOver ) );",
            "if ( lnUnder > 0.5 ) outgoingLight = uGhost * 0.5 + ( uGlow * pow( vHeat, 4.0 ) + vec3( 4.4, 0.28, 0.75 ) * vHeat * vHeat * ( 1.0 - vHeat ) );",
            "#include <opaque_fragment>",
          ].join("\n"));
      };
      mat.customProgramCacheKey = function () { return "pl-paths"; };
      // The shadow: the same shape. Latent lines and ghosts throw none.
      const depth = new T.MeshDepthMaterial();
      depth.onBeforeCompile = function (shader) {
        Object.assign(shader.uniforms, uniforms);
        shader.vertexShader = shader.vertexShader.replace("void main() {", head).replace("#include <begin_vertex>", "vec3 transformed = lnPlace;");
        shader.fragmentShader = shader.fragmentShader
          .replace("void main() {", "varying float vDeveloped; varying vec2 vKind;\nvoid main() {\nif ( vDeveloped < 0.5 || ( vKind.x > 0.5 && vKind.x < 1.5 ) ) discard;");
      };
      depth.customProgramCacheKey = function () { return "pl-paths-depth"; };
      const mesh = this.object = new T.Mesh(g, mat);
      mesh.customDepthMaterial = depth;
      mesh.frustumCulled = false;      // the shader moves the vertices; three.js cannot know where to
      mesh.castShadow = false; mesh.receiveShadow = true;
      this._depth = depth;
      stage.scene.add(mesh);
      stage.invalidate();
    }
    // show the job at screen fraction u; `begun` segments have started by then
    set(u, begun) {
      this.uniforms.uNow.value = u;
      this.geometry.instanceCount = Math.min(this.count, begun);
    }
    fates() { this.geometry.attributes.aKind.needsUpdate = true; }
    dispose() { this._depth.dispose(); this.stage.remove(this.object); }
  }

  /* ------------------------------------------------------------------- the player --- */

  const DEFAULTS = {
    script: null, files: null, job: null,
    objective: null, resist: null, referencePowerMw: null,
    height: 420,
    controls: ["play", "time", "views"],
    view: null, phase: "write",
    autoplay: true, loop: false, duration: "auto", speed: 1, develop: true,
    box: "auto", maxCells: 400000,
    halo: true,                    // the dose view also shows a clear shell at half the net dose that hardens
    labels: true, caption: "", openHref: null,
    verdict: "auto",               // the page's result line, repeated under the picture when it would be off screen
    still: "developed",            // what is shown under reduced motion: the finished print
  };
  const MODES = ["writing", "dose", "developed"];
  const MODE_NAMES = { writing: "Writing", dose: "Dose", developed: "Developed" };
  const MODE_HINTS = {
    writing: "The path as the focus writes it: every line with the cross-section its dose gives it",
    dose: "The surface inside which the net dose so far reached what hardens the resist",
    developed: "What is left on the glass after development",
  };
  const MODE_OF = { write: "writing", writing: "writing", dose: "dose", developed: "developed", develop: "developed" };
  const DEV_SECONDS = 4.2;       // the screen time of the development
  const HOT_SECONDS = 0.3;      // how long freshly exposed resist glows on screen

  class Player {
    constructor(target, options) {
      addStyle();
      this.options = Object.assign({}, DEFAULTS, options || {});
      this._handlers = {};
      this._loadId = 0; this._disposed = false; this._waiters = [];
      this.stage = null; this.result = null; this.job = null; this.report = []; this.developed = null; this.script = null;
      this.mode = "writing"; this.writeMode = "writing";
      this.u = 0; this.dev = 0; this.speed = +this.options.speed > 0 ? +this.options.speed : 1;
      this.reduced = !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
      this._dom(typeof target === "string" ? (document.getElementById(target) || document.querySelector(target)) : target);
    }

    /* ---- the page elements ---- */
    _dom(target) {
      if (!target) throw new Error("PrintLab.player: no element to put the player in");
      const o = this.options;
      this._made = null;
      let box = target;
      if (!target.classList.contains("animation")) { box = this._made = el("div", "animation", target); }
      this.box = box;
      const root = this.root = el("div", "pl", box);
      const view = this.view = el("div", "pl-view", root);
      const canvas = this.canvas = el("canvas", "", view);
      canvas.style.height = "min(" + (+o.height || 420) + "px, 96vw)";
      canvas.setAttribute("role", "img");
      this.hud = el("div", "pl-hud", view);
      this.hudClock = el("div", "", this.hud);
      this.hudSmall = el("small", "", this.hud);
      this.hudKey = el("div", "pl-key", this.hud);
      this.msg = el("div", "pl-msg", view); this.msg.hidden = true;
      // the page's result line, repeated right under the picture when the page puts it too far below
      // to be seen together with the picture (narrow screens); a copy for the eye, so it is hidden from screen readers
      this.verdict = el("p", "pl-verdict", view); this.verdict.hidden = true; this.verdict.setAttribute("aria-hidden", "true");

      const has = function (name) { return (o.controls || []).indexOf(name) >= 0; };
      const controls = this.controls = el("div", "controls", root);
      this._off = [];
      const on = (node, type, fn) => { node.addEventListener(type, fn); this._off.push(function () { node.removeEventListener(type, fn); }); };
      if (has("play")) {
        this.button = el("button", "", controls, "Play"); this.button.type = "button"; this.button.setAttribute("data-play", ""); this.button.dataset.state = "paused";
        // the stage plays and pauses with this button; this listener was added first and so runs before the stage's
        on(this.button, "click", () => { if (this.stage && !this.stage.playing) this._onPlay(); });
      }
      if (has("time")) {
        const label = el("label", "pl-time", controls);
        el("span", "pl-sr", label, "Time in the print job");
        const slider = this.slider = el("input", "", label);
        slider.type = "range"; slider.min = "0"; slider.max = "1000"; slider.step = "1"; slider.value = "0";
        this.clock = el("output", "", label, "0 s");
        on(slider, "input", () => { this.pause(); this.seek(slider.value / 1000); });
        on(slider, "pointerdown", () => { this._dragging = true; });
        ["pointerup", "pointercancel", "blur"].forEach((type) => on(slider, type, () => { this._dragging = false; }));
      }
      this.chips = {};
      if (has("views")) {
        const group = el("span", "pl-chips", controls);
        group.setAttribute("role", "group"); group.setAttribute("aria-label", "What to show");
        MODES.forEach((mode) => {
          const b = this.chips[mode] = el("button", "", group, MODE_NAMES[mode]);
          b.type = "button"; b.dataset.view = mode; b.setAttribute("aria-pressed", "false"); b.title = MODE_HINTS[mode];
          on(b, "click", () => { this.setPhase(mode); });
        });
      }
      if (has("speed")) {
        const label = el("label", "pl-speed", controls);
        el("span", "", label, "Speed");
        const select = this.select = el("select", "", label);
        [0.25, 0.5, 1, 2, 4].forEach((v) => { const opt = el("option", "", select, v + "×"); opt.value = v; if (v === this.speed) opt.selected = true; });
        on(select, "change", () => { this.speed = +select.value || 1; });
      }
      if (has("open")) { this.open = el("a", "pl-open", controls, "Open in the print lab"); }
      if (!controls.children.length) controls.hidden = true;
      this.caption = el("p", "pl-caption", root);
      // the space bar plays and pauses while the picture has the focus
      on(canvas, "pointerdown", () => { this._touched = true; if (this.stage) this.stage.invalidate(); });
      on(canvas, "keydown", (e) => {
        if (e.key === " " || e.key === "k") { e.preventDefault(); if (this.playing) this.pause(); else this.play(); }
      });
      if ("ResizeObserver" in window) {
        this._ro = new ResizeObserver(() => { root.classList.toggle("pl-narrow", view.clientWidth < 520); this._fitVerdict(); });
        this._ro.observe(view); this._ro.observe(box);
      }
      on(window, "resize", () => this._fitVerdict());
      this._watchVerdict();
    }

    /* ---- the page's result line under the picture ---- */
    _verdictSource() {
      const v = this.options.verdict;
      if (!v) return null;
      if (typeof v === "object" && v.nodeType === 1) return v;
      const sel = v === "auto" ? "[data-verdict], #r-result, #voxel-state" : String(v);
      let found = null;
      try { found = this.box.querySelector(sel) || (v === "auto" ? null : document.querySelector(sel)); } catch (e) { found = null; }
      return found && !this.root.contains(found) ? found : null;
    }
    _watchVerdict() {
      const src = this._verdictSource();
      if (!src) return;
      this._verdictSrc = src;
      if ("MutationObserver" in window) {
        this._mo = new MutationObserver(() => this._fitVerdict());
        this._mo.observe(src, { childList: true, characterData: true, subtree: true });
      }
      this._fitVerdict();
    }
    // Shown only when the picture and the page's own line cannot be on screen together: the span from
    // the top of the picture to the bottom of the line is taller than the window below a sticky header.
    _fitVerdict() {
      const src = this._verdictSrc, line = this.verdict;
      if (!src || !line || this._disposed) return;
      const text = (src.textContent || "").replace(/\s+/g, " ").trim();
      if (line.textContent !== text) line.textContent = text;
      line.hidden = true;
      let show = false;
      if (text && src.getClientRects().length) {
        const v = this.view.getBoundingClientRect(), r = src.getBoundingClientRect();
        const head = document.querySelector("header.site");
        const pos = head ? getComputedStyle(head).position : "";
        const top = head && (pos === "sticky" || pos === "fixed") ? head.getBoundingClientRect().height : 0;
        const span = Math.max(v.bottom, r.bottom) - Math.min(v.top, r.top);
        show = span + 8 > window.innerHeight - top;
      }
      line.hidden = !show;
      this.root.classList.toggle("pl-has-verdict", show);
    }

    /* ---- events ---- */
    on(name, fn) { (this._handlers[name] = this._handlers[name] || []).push(fn); return this; }
    off(name, fn) { const l = this._handlers[name] || []; const i = l.indexOf(fn); if (i >= 0) l.splice(i, 1); return this; }
    _emit(name, value) {
      const l = this._handlers[name];
      if (!l) return;
      l.slice().forEach(function (fn) { try { fn(value); } catch (e) { setTimeout(function () { throw e; }); } });
    }

    get phase() { return this.mode === "developed" ? "developed" : "write"; }
    get playing() { return !!(this.stage && this.stage.playing); }
    get fraction() { return this.u; }
    get time() { return this.map ? this.map.tOf(this.u) : 0; }

    /* ---- loading a job ---- */
    /**
     * script: GWL text, or the result of GWL.run, or a job of PrintSim.plan, or { result, job }.
     * opts: any option of PrintLab.player. Returns a promise of the player.
     */
    async load(script, opts) {
      const id = ++this._loadId, o = this.options;
      if (opts) Object.assign(o, opts);
      await parts();
      if (id !== this._loadId || this._disposed) return this;
      this._teardown(true);
      // where the story starts: options.phase, or the finished print for a visitor who asked for reduced motion
      this.mode = MODE_OF[this.reduced ? o.still : o.phase] || (this.reduced ? "developed" : "writing");
      this.writeMode = this.mode === "dose" ? "dose" : "writing";
      const Sim = window.PrintSim;
      // the objective and the resist: each brings the other when only one is given
      let objective = o.objective, resist = o.resist;
      if (objective && !Sim.objectives[objective]) objective = null;
      if (resist && !Sim.resists[resist]) resist = null;
      if (!resist && objective) resist = Object.keys(Sim.resists).filter(function (k) { return Sim.resists[k].objective === objective || Sim.resists[k].n === Sim.objectives[objective].n; })[0];
      if (!resist) resist = "ip-dip";
      if (!objective) objective = Sim.resists[resist].objective || "63x";
      this.objective = objective; this.resist = resist;

      let result = null, job = null, text = null;
      if (typeof script === "string") {
        text = script;
        const machine = {};
        if (o.referencePowerMw > 0) machine.referencePowerMw = o.referencePowerMw;
        result = window.GWL.run(script, { files: o.files || undefined, machine: machine });
      } else if (script && Array.isArray(script.events)) result = script;
      else if (script && Array.isArray(script.segments)) job = script;
      else if (script && (script.result || script.job)) { result = script.result || null; job = script.job || null; }
      this.script = text; this.result = result;
      if (result && result.ok === false) {
        const problem = (result.problems || []).filter(function (p) { return p.level === "error"; })[0] || { level: "error", line: null, message: "The script could not be run.", hint: "" };
        if (this.stage) { this.stage.dispose(); this.stage = null; }      // no picture beside an error
        this._problem(problem);
        this._emit("error", problem);
        return this;
      }
      if (!job) job = Sim.plan(result ? result.events : [], { objective: objective, resist: resist, referencePowerMw: o.referencePowerMw > 0 ? o.referencePowerMw : undefined });
      this.job = job;
      this.report = Sim.inspect(job, null);
      await this._build(id);
      if (id !== this._loadId || this._disposed) return this;
      this._emit("ready", this);
      return this;
    }

    // a problem of the script, shown in the stage instead of a picture
    _problem(p) {
      this._card("error", p.line ? "Line " + p.line + (p.file ? " of " + p.file : "") : "The script has an error", function (card) {
        el("p", "", card, p.message || "");
        if (p.hint) el("p", "hint", card, p.hint);
      }, p.line && !p.file ? p.line : null);
      this.canvas.setAttribute("aria-label", "The print job has an error" + (p.line ? " in line " + p.line : "") + ": " + (p.message || ""));
      this._controls(false);
      this.caption.textContent = "";
    }
    _card(level, title, fill, line) {
      this.msg.textContent = "";
      const card = el("div", "pl-card " + level, this.msg);
      card.setAttribute("role", level === "error" ? "alert" : "note");
      el("h3", "", card, title);
      fill(card);
      if (line && this.script) {
        const text = this.script.split(/\r?\n/)[line - 1];
        if (text !== undefined) { const code = el("code", "", card); el("b", "", code, String(line)); code.appendChild(document.createTextNode(text)); }
      }
      this.msg.hidden = false;
    }
    _controls(on) {
      [this.button, this.slider, this.select].forEach(function (c) { if (c) c.disabled = !on; });
      MODES.forEach((m) => { if (this.chips[m]) this.chips[m].disabled = !on || (m === "dose" && !this.field); });
    }

    // keep: another job follows on the same canvas. The stage then stays, emptied (stage.reset):
    // making a new one means a new WebGL context and compiling every shader again, which blocks
    // the page for a second or more after every step of a slider.
    _teardown(keep) {
      clearTimeout(this._timer); this._timer = 0;
      const stage = this.stage;
      if (stage && stage.goal) this._view0 = { azimuth: stage.goal.azimuth, elevation: stage.goal.elevation, flip: this.flip };
      if (stage && keep && stage.webgl) {
        this.paths = null;            // the stage frees it with everything else, after its next picture
        stage.reset({});
      } else {
        if (this.paths) { this.paths.dispose(); this.paths = null; }
        if (stage) { stage.dispose(); this.stage = null; }
      }
      this.field = null; this.iso = null; this.isoWashed = null; this.isoOver = null; this.halo = null; this.frame = null; this.developed = null;
      this.job = null; this.P = null; this.map = null; this.report = [];
      this.msg.hidden = true; this.msg.textContent = "";
      this.hudClock.textContent = ""; this.hudSmall.textContent = ""; this.hudKey.textContent = "";
      this._settle();
    }

    /* ---- the scene ---- */
    async _build(id) {
      const o = this.options, job = this.job, Sim = window.PrintSim, S3 = window.Stage3D;
      const objective = Sim.objectives[this.objective] || job.model.objective, flip = objective.immersion === "dip-in";
      const P = this.P = prepare(job, this.result ? this.result.events : null, flip);
      const zs = this.zs = flip ? -1 : 1;
      this.flip = flip;

      // what has to fit in the picture: everything the beam reaches, in the frame of the beam
      // (when the stage moves: also what was written before, as long as it stays reasonably near)
      let L = P.lab;
      const mxy = Math.max(3 * job.optics.w0, P.maxW);
      let wide = false;
      if (P.moves) {
        const E = P.envelope, de = Math.hypot(E[1][0] - E[0][0], E[1][1] - E[0][1]), dl = Math.hypot(L[1][0] - L[0][0], L[1][1] - L[0][1]) + 2 * mxy;
        if (de <= 5 * dl) { L = E; wide = true; }
        else { const cx = (L[0][0] + L[1][0]) / 2, cy = (L[0][1] + L[1][1]) / 2, hx = 0.8 * (L[1][0] - L[0][0] + 2 * mxy), hy = 0.8 * (L[1][1] - L[0][1] + 2 * mxy); L = [[cx - hx, cy - hy, L[0][2]], [cx + hx, cy + hy, L[1][2]]]; }
      }
      const ex = L[1][0] - L[0][0] + 2 * mxy, ey = L[1][1] - L[0][1] + 2 * mxy;
      const top = Math.max(L[1][2], P.maxH);                                  // the highest point above the substrate
      // The subject fills the picture: the region is what is written, with a narrow margin, not the
      // glass and the resist around it (both go on beyond the edge of the picture, as they do in reality).
      const d = Math.max(Math.hypot(ex, ey), 1.1 * top, 6 * job.optics.w0);
      const H = this.H = Math.max(1.3 * top + 2 * job.optics.zR, 0.11 * d);  // how deep the liquid is drawn
      const centre = [(L[0][0] + L[1][0]) / 2, (L[0][1] + L[1][1]) / 2];
      const fitH = Math.max(1.05 * top, 0.12 * d);
      const fit = this.fit = { size: [0.94 * d, fitH], target: [centre[0], centre[1], zs * fitH * 0.44] };
      // the whole sample, where it lies when the job has ended (it differs when the stage moved)
      const S = P.sample, n = P.n, endO = n ? [P.org[2 * n - 2], P.org[2 * n - 1]] : [0, 0];
      const sd = Math.max(Math.hypot(S[1][0] - S[0][0] + 2 * mxy, S[1][1] - S[0][1] + 2 * mxy), d);
      this.fitAll = wide ? fit : { size: [sd, fitH], target: [(S[0][0] + S[1][0]) / 2 - endO[0], (S[0][1] + S[1][1]) / 2 - endO[1], zs * fitH * 0.44] };
      this.D = o.duration > 0 ? +o.duration : clamp(2.6 + 1.15 * Math.sqrt((job.timeline || []).filter(function (e) { return e.kind === "write"; }).length), 4, 14);
      const map = this.map = timeMap(job, this.D);
      for (let k = 0; k < n; k++) { P.dim[4 * k + 2] = map.uOf(P.t0[k]); P.dim[4 * k + 3] = map.uOf(P.t1[k]); }
      this._glides();

      const still = this.reduced, startDeveloped = this.mode === "developed";
      this.u = still || startDeveloped ? 1 : 0;
      this.dev = startDeveloped && (still || !o.autoplay) ? 1 : 0;
      const view = Object.assign({}, this._view0 && this._view0.flip === flip ? this._view0 : {}, o.view || {});
      const setting = {
        size: (o.view && o.view.size) || fit.size, target: (o.view && o.view.target) || fit.target,
        azimuth: view.azimuth !== undefined ? view.azimuth : 34, elevation: view.elevation !== undefined ? view.elevation : flip ? -12 : 19,
        zoom: (o.view && o.view.zoom) || 1, fill: false,
        orbit: flip ? { minElevation: -80, maxElevation: 40 } : true,
        light: flip ? { elevation: -50 } : {},                                  // what hangs from the glass is lit from below
        shadowSize: 1.3 * Math.hypot(P.moves ? sd : d, fitH),
        paused: !o.autoplay, still: 0, units: "µm",
        label: "A 3D view of a print job in two-photon lithography.",   // the first picture says more (see _frame)
      };
      // the stage of the job before is used again when there is one (see _teardown)
      let stage = this.stage;
      if (stage && stage.webgl) stage.reset(setting);
      else {
        stage = await S3.create(this.canvas, setting);
        if (id !== this._loadId || this._disposed) { stage.dispose(); return; }
      }
      this.stage = stage;
      this._hold = 0; this._after = 0; this._power = 0; this._key = ""; this._line = null; this._sent = "";
      this._isoStale = true; this._isoAt = 0; this._isoCost = 0; this._devAt = NaN; this._devReady = false; this._lastFrame = 0;
      this._caption();
      if (!stage.webgl) { this._static(); return; }

      // ---- the sample: glass, liquid resist, and what is written
      const T = stage.THREE;
      // A disc of glass with a puddle of resist on it, just larger than what is in view (a real
      // drop is millimetres across). Where the stage moves, the disc covers every place it visits.
      const ob = P.origins, travel = Math.hypot(ob[1][0] - ob[0][0], ob[1][1] - ob[0][1]);
      const sc = this.sampleCentre = [centre[0] + (ob[0][0] + ob[1][0]) / 2, centre[1] + (ob[0][1] + ob[1][1]) / 2];
      this.substrate = stage.substrate({ shape: "disc", size: 1.7 * d + travel, thickness: d / 6, material: "glass", soft: true, grid: nice(d / 5.5), side: flip ? "bottom" : "top", center: sc });
      this.liquid = stage.resist({ shape: "disc", size: 1.5 * d + travel, height: H, side: flip ? "bottom" : "top", center: sc });
      const op = job.optics;
      this.laser = stage.laser({ na: op.na, n: op.n, from: "below", voxel: [P.maxW, P.maxH], length: d * 0.85, fade: 0.5, falloff: flip ? 1.6 : 1.1, beam: flip ? 2.4 : 3.4 });
      this.laser.show(false);
      const shared = this.shared = sharedUniforms(stage, flip, 2 * Math.PI / (0.55 * Math.max(P.maxW, 0.5 * op.w0)));
      shared.uDevelop.value.z = 0.2 * P.maxH;
      this.paths = new Paths(stage, P, shared, { dash: Math.max(0.03 * d, 5 * P.ghost[0]) });
      this.paths.uniforms.uDrift.value.set(0.16 * d, 0.1 * d, zs * 0.22 * d);

      // ---- the region of the dose field
      this._region();
      // ---- the ring of the interface finder
      this.ring = new T.Mesh(new T.RingGeometry(0.84, 1, 72), new T.MeshBasicMaterial({ color: new T.Color(S3.look.glow).multiplyScalar(2.4), transparent: true, opacity: 0, depthWrite: false, side: T.DoubleSide }));
      this.ring.visible = false; this.ring.renderOrder = 40;
      stage.scene.add(this.ring);

      // ---- labels with leaders, for the first seconds
      this.labels = [];
      if (o.labels !== false && !still && this.u === 0 && n) {
        const r = d / 2;
        this.labels.push(stage.label([centre[0] - 0.62 * r, centre[1] - 0.62 * r, 0], "glass substrate", { leader: [-26, 30] }));
        this.labels.push(stage.label([centre[0] + 0.5 * r, centre[1] + 0.2 * r, zs * H], "liquid photoresist", { leader: [30, -26], minWidth: 420 }));
        const cone = document.createElement("span");
        cone.innerHTML = "light cone of the objective<small></small>";
        cone.lastChild.textContent = objective.name.replace(/,.*/, "") + ": half angle " + Math.round(op.halfAngle) + "°";
        this.labels.push(stage.label([centre[0] + 0.1 * r, centre[1] - 0.1 * r, flip ? -(H + 0.16 * d) : -0.2 * d], cone, { leader: [44, 22], minWidth: 560 }));
      }
      this._key2();
      this._controls(true);
      this._chips();
      if (this.open) this.open.href = PrintLab.link(o.openHref || (SELF ? new URL("../../lab/index.html", SELF).href : "#"), { script: this.script, objective: this.objective, resist: this.resist });
      stage.onFrame((t, dt) => this._frame(dt));
      this._kick();
    }

    // where the origin of the galvo coordinates lies on the sample over time: it glides while the stage moves
    _glides() {
      const P = this.P, tl = this.job.timeline || [], glide = this.glide = [];
      if (!P.moves) return;
      const s0 = [], s1 = [];
      tl.forEach(function (e) { if (e.kind === "stage" && e.t1 > e.t0) { s0.push(e.t0); s1.push(e.t1); } });
      for (let k = 1; k < P.n; k++) {
        if (P.org[2 * k] === P.org[2 * k - 2] && P.org[2 * k + 1] === P.org[2 * k - 1]) continue;
        let g0 = P.t1[k - 1], g1 = P.t0[k];
        const first = upper(s0, g0 - 1e-9) , last = upper(s0, g1) - 1;
        // inside the gap between the two exposures, the stage moves are where the sample travels
        let a = Infinity, b = -Infinity;
        for (let q = Math.max(0, first - 1); q <= last && q < s0.length; q++) if (s0[q] >= g0 - 1e-9 && s1[q] <= g1 + 1e-9) { a = Math.min(a, s0[q]); b = Math.max(b, s1[q]); }
        if (b > a) { g0 = a; g1 = b; }
        glide.push({ k: k, t0: g0, t1: g1 });
      }
      this.glideK = glide.map(function (g) { return g.t0; });
    }
    // the origin (stage position) at job time t
    _origin(t) {
      const P = this.P;
      if (!P.n) return [0, 0];
      if (!P.moves) return [P.org[0], P.org[1]];
      const gi = upper(this.glideK, t) - 1;
      if (gi < 0) return [P.org[0], P.org[1]];
      const g = this.glide[gi], k = g.k, s = g.t1 > g.t0 ? ease((t - g.t0) / (g.t1 - g.t0)) : 1;
      return [P.org[2 * k - 2] + (P.org[2 * k] - P.org[2 * k - 2]) * s, P.org[2 * k - 1] + (P.org[2 * k + 1] - P.org[2 * k - 1]) * s];
    }

    // The region in which the real dose is computed and drawn as a surface: the whole job when the
    // grid can resolve its finest line, otherwise a box of a few micrometres around one place.
    _region() {
      const o = this.options, job = this.job, P = this.P, Sim = window.PrintSim, T = this.stage.THREE;
      this.field = null; this.subBox = false;
      if (o.box === false || !P.n) return;
      const maxCells = clamp(+o.maxCells || 400000, 8000, 2500000);
      let f;
      if (Array.isArray(o.box)) f = Sim.field(job, { box: o.box, maxCells: maxCells, maxSide: 400 });
      else {
        f = Sim.field(job, { box: job.fieldBox, maxCells: maxCells, maxSide: 400 });
        const fine = P.thin || 0.6 * job.optics.w0;          // the finest line, or the focus when no line hardens alone
        if (Math.max(f.cell[0], f.cell[1]) > fine / 2) {
          // cells of less than half the finest line: how large may the box be?
          const c = fine / 2.4, full = job.fieldBox;
          const zr = Math.min(full[1][2] - full[0][2], 60 * 1.5 * c);
          const nz = Math.max(8, Math.ceil(zr / (1.5 * c)) + 1), nxy = Math.min(400, Math.floor(Math.sqrt(Math.min(maxCells, 300000) / nz)));
          const side = c * (nxy - 1);
          // around the exposure nearest to the middle of the job, preferring what is low
          const mx = (full[0][0] + full[1][0]) / 2, my = (full[0][1] + full[1][1]) / 2;
          let best = Infinity, at = [mx, my];
          for (let k = 0; k < P.n; k += Math.max(1, (P.n / 4000) | 0)) {
            if (P.kind[2 * k] === 1 && P.thin) continue;
            const x = (P.A[3 * k] + P.B[3 * k]) / 2, y = (P.A[3 * k + 1] + P.B[3 * k + 1]) / 2, z = Math.abs(P.A[3 * k + 2] + P.B[3 * k + 2]) / 2;
            const m = (x - mx) * (x - mx) + (y - my) * (y - my) + 4 * z * z;
            if (m < best) { best = m; at = [x, y]; }
          }
          const sx = Math.min(side, full[1][0] - full[0][0]), sy = Math.min(side, full[1][1] - full[0][1]);
          const x0 = clamp(at[0] - sx / 2, full[0][0], full[1][0] - sx), y0 = clamp(at[1] - sy / 2, full[0][1], full[1][1] - sy);
          const sub = [[x0, y0, full[0][2]], [x0 + sx, y0 + sy, full[0][2] + zr]];
          f = Sim.field(job, { box: sub, maxCells: Math.min(maxCells, 300000), maxSide: 400 });
          this.subBox = true;
        }
      }
      if (Array.isArray(o.box)) {
        const fb = job.fieldBox, b = f.box;
        this.subBox = b[0][0] > fb[0][0] + 1e-6 || b[0][1] > fb[0][1] + 1e-6 || b[1][0] < fb[1][0] - 1e-6 || b[1][1] < fb[1][1] - 1e-6 || b[1][2] < fb[1][2] - 1e-6;
      }
      this.field = f;
      const b = f.box, zs = this.zs, u = this.paths.uniforms;
      u.uBox0.value.set(b[0][0], b[0][1], zs > 0 ? b[0][2] : -b[1][2]);
      u.uBox1.value.set(b[1][0], b[1][1], zs > 0 ? b[1][2] : -b[0][2]);
      if (this.subBox) {
        // the frame of the box: twelve thin edges
        const c = [0, 1, 2, 3, 4, 5, 6, 7].map(function (i) { return new T.Vector3(b[i & 1][0], b[(i >> 1) & 1][1], zs * b[(i >> 2) & 1][2]); });
        const pts = [];
        [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]].forEach(function (e) { pts.push(c[e[0]], c[e[1]]); });
        this.frame = new T.LineSegments(new T.BufferGeometry().setFromPoints(pts), new T.LineBasicMaterial({ color: new T.Color(window.Stage3D.look.accent), transparent: true, opacity: 0.32, depthWrite: false }));
        this.frame.renderOrder = 41;
        this.stage.scene.add(this.frame);
      }
      this.solid = solidMaterial(this.stage, this.shared);
    }

    /** A new line of text below the controls: for a page whose sliders change what the picture shows. */
    setCaption(text) {
      this.options.caption = text || "";
      if (this.job) { this._caption(); if (this.P && this.stage && this.stage.webgl) this._key2(); }
      return this;
    }
    _caption() {
      const o = this.options, c = this.caption, job = this.job;
      c.textContent = "";
      if (o.caption) c.appendChild(document.createTextNode(o.caption));
      const notes = [], obj = window.PrintSim.objectives[this.objective], res = window.PrintSim.resists[this.resist];
      if (job && this.stage) {
        if (obj && obj.immersion === "dip-in") notes.push("The print hangs from the glass, so the glass is at the top of this picture: “lower” in a script or lesson (small z) means the end at the glass.");
        notes.push((obj ? obj.name : "") + (res ? ", " + res.name + "." : ".") + " A teaching simulation with a threshold model, not Nanoscribe's software. To scale, except the brightness of the light cone, the thickness of the glass and the size of the drop of resist.");
      }
      this._notes = el("small", "", c, notes.join(" "));
    }
    // what the marks in the picture mean, and the note about the box
    _key2() {
      const P = this.P, key = this.hudKey;
      key.textContent = "";
      if (P.under) el("span", "under", key, "below threshold");
      if (P.over) el("span", "over", key, "over-exposed");
      if (this.field && this.options.halo !== false) el("span", "halo", key, "shell: half the net dose that hardens");
      if (this.subBox) {
        el("span", "frame", key, "true dose surface");
        const b = this.field.box;
        this._notes.textContent = "The job is too large for a fine dose field everywhere: the hardened surface is computed inside the framed box only (" +
          [num(b[1][0] - b[0][0]), num(b[1][1] - b[0][1]), num(b[1][2] - b[0][2])].join(" × ") + " µm). Outside it every line is drawn as a tube with the cross-section it would have alone, " +
          "and polymer that leaves the box counts as attached. " + this._notes.textContent;
      }
    }
    _chips() {
      MODES.forEach((m) => { if (this.chips[m]) this.chips[m].setAttribute("aria-pressed", m === this.mode ? "true" : "false"); });
      this.root.dataset.view = this.mode; this.root.dataset.phase = this.phase;
    }

    // no WebGL: the stage shows its notice; the job is told in words
    _static() {
      const job = this.job, rep = this.report || [];
      this._controls(false);
      this._card("note", "This picture needs WebGL", function (card) {
        el("p", "", card, "The 3D view cannot be drawn in this browser. What the simulation says about the job:");
        const ul = el("ul", "", card);
        rep.filter(function (r) { return r.title !== "About this simulation"; }).slice(0, 5).forEach(function (r) { el("li", "", ul, r.title + ": " + r.text); });
        if (!rep.length && job) el("li", "", ul, plural(job.segments.length, "line segment") + ", " + fmtTime(job.duration) + ".");
      }, null);
    }

    /* ---- time ---- */
    _frame(dt) {
      const st = this.stage;
      if (!st || !this.job) return false;
      const playing = st.playing;
      if (playing && dt > 0) {
        const step = dt * this.speed;
        if (this._hold > 0) { this._hold -= dt; if (this._hold <= 0) this._restart(); }
        else if (this.mode !== "developed") {
          this.u = Math.min(1, this.u + step / this.D);
          if (this.u >= 1) this._writeEnd();
        } else if (this.dev < 1) {
          if (this._devReady || !this.field) { this.dev = Math.min(1, this.dev + step / DEV_SECONDS); if (this.dev >= 1) this._devEnd(); }
        } else this._devEnd();
      }
      this._lastFrame = now();
      this._work(playing ? 5 : 12);
      this._apply(playing ? dt : 0);
      this._done();
      return true;
    }
    // Play was pressed: the story goes on where it stands, or starts again when it has ended
    _onPlay() {
      if (!this.job) return;
      if (this.mode === "developed") {
        if (this.dev >= 1) { this._mode(this.writeMode); if (this.u >= 1) this.u = 0; }
      } else if (this.u >= 1) this.u = 0;
    }
    _writeEnd() {
      const o = this.options;
      if (o.develop !== false) this._mode("developed", true);
      else if (o.loop) this._hold = 1.6;
      else this.stage.pause();
    }
    _devEnd() {
      if (this.options.loop) { if (!(this._hold > 0)) this._hold = 2.6; }
      else this.stage.pause();
    }
    _restart() { this._hold = 0; this.u = 0; this._mode(this.writeMode); }

    play() { if (this.stage && this.stage.webgl) { if (!this.stage.playing) this._onPlay(); this.stage.play(); this._kick(); } return this; }
    pause() { if (this.stage) this.stage.pause(); return this; }
    /** Jump to a fraction (0 to 1) of the writing. Returns a promise that resolves when the picture is ready. */
    seek(fraction) {
      this.u = clamp(+fraction || 0, 0, 1);
      this._hold = 0;
      if (this.mode === "developed") { this.dev = 1; this._devReady = false; }
      this._kick();
      return this._ready();
    }
    /** "write" (or "writing"), "dose", "developed". Returns a promise that resolves when the picture is ready. */
    setPhase(name) {
      const mode = MODE_OF[name];
      if (!mode || !this.job) return Promise.resolve(this);
      if (mode === "dose" && !this.field) return Promise.resolve(this);
      if (mode !== this.mode) {
        const was = this.mode;
        this._mode(mode, mode === "developed" && !this.reduced);
        if (was === "developed" && this.playing && this.u >= 1) this.pause();
      }
      return this._ready();
    }
    setView(v, jump) {
      if (this.stage) this.stage.setView(v || {}, jump);
      return this;
    }
    _mode(mode, animate) {
      const st = this.stage;
      this.mode = mode;
      this._hold = 0;
      if (mode !== "developed") { this.writeMode = mode; this.dev = 0; this._isoStale = true; }
      else {
        this.dev = animate ? 0 : 1; this._devReady = false; this._devAt = NaN;
        if (animate && st && !st.playing) st.play();
      }
      if (st && this.P && this.P.moves && this.fitAll !== this.fit) st.setView(mode === "developed" ? this.fitAll : this.fit);
      this._chips();
      this._emit("phase", { phase: this.phase, view: mode });
      this._kick();
    }

    // ask for a frame, and keep the background work going while the stage does not draw (out of view)
    _kick() {
      if (!this.stage || this._disposed) return;
      this.stage.invalidate();
      if (this._timer) return;
      const pump = () => {
        this._timer = 0;
        if (this._disposed || !this.stage || !this.job) return;
        if (now() - this._lastFrame > 120) { this._work(12); this._apply(0); this._done(); }   // the stage rests: do the work here
        else this.stage.invalidate();
        if (this._pending) this._timer = setTimeout(pump, 16);
      };
      this._timer = setTimeout(pump, 16);
    }
    _ready() {
      if (!this.stage || !this.stage.webgl || !this.job || this._disposed) return Promise.resolve(this);
      this._work(0.01);
      this._apply(0);
      if (!this._pending) return Promise.resolve(this);
      this._kick();
      return new Promise((resolve) => { this._waiters.push(resolve); });
    }
    // the picture is up to date: tell who waited for it
    _done() { if (!this._pending && this._waiters.length) this._settle(); }
    _settle() { const w = this._waiters; this._waiters = []; w.forEach((fn) => fn(this)); }

    /* ---- the dose field: filled a little in every frame ---- */
    _work(budget) {
      const f = this.field, st = this.stage;
      if (!f || !st || !st.webgl) { this._pending = false; return; }
      const mode = this.mode, goal = this.map.tOf(this.u), need = mode !== "writing";
      if (!need && !st.playing) { this._pending = false; return; }
      if (goal < f.time - 1e-9 * (1 + f.time)) { f.reset(); this._isoStale = true; this._devAt = NaN; }
      const r = f.addUntil(goal, budget);
      if (r.changed) this._isoStale = true;
      if (mode === "dose") {
        if ((this._isoStale || this._isoShows !== "dose") && (r.done || now() - this._isoAt > Math.max(140, 6 * this._isoCost))) this._surface(f.data, "dose");
        if (this.options.halo !== false && this._haloStale && (r.done ? !this._isoStale : now() - (this._haloAt || 0) > Math.max(500, 12 * (this._haloCost || 0)))) this._shell();
      } else if (mode === "developed" && r.done && this._devAt !== goal) this._develop(goal);
      const pending = need && (!r.done || (mode === "dose" ? this._isoStale || this._isoShows !== "dose" : this._devAt !== goal));
      this._pending = pending;
      if (pending) this._kick();
    }
    _surface(data, what, washed) {
      const f = this.field, st = this.stage, t = now();
      if (!this.iso) {
        this.iso = st.isosurface(data, f.dims, 1, f.box, { material: this.solid });
        this.iso.object.scale.z = this.zs;
      } else this.iso.update(data, 1);
      this._isoCost = now() - t; this._isoAt = now(); this._isoStale = false; this._isoShows = what;
      if (what === "dose") this._haloStale = true;
      // where an over-exposed pass hardened the resist, the surface is marked as damaged
      const over = f.over, n = f.data.length, dose = f.data;
      let any = false;
      if (over) {
        const b = this._overShow = this._overShow && this._overShow.length === n ? this._overShow : new Float32Array(n);
        for (let i = 0; i < n; i++) {
          const d = dose[i];
          if (d < 1) b[i] = d; else if (over[i] && !(washed && washed[i] > 0)) { b[i] = d; any = true; } else b[i] = 0;
        }
        if (any) {
          if (!this.isoOver) {
            this.isoOver = st.isosurface(b, f.dims, 1, f.box, { material: burntMaterial(st, this.shared), castShadow: false });
            this.isoOver.object.scale.z = this.zs;
          } else this.isoOver.update(b, 1);
        }
      }
      this._hasOver = any;
    }
    // the shell at half the net dose that hardens: resist that got light, but not enough to harden
    _shell() {
      const f = this.field, st = this.stage, T = st.THREE, t = now();
      if (!this.halo) {
        this.haloMat = new T.MeshStandardMaterial({ color: new T.Color("#ffe9b8"), roughness: 0.55, metalness: 0, transparent: true, opacity: 0.24, depthWrite: false, side: T.DoubleSide });
        this.halo = st.isosurface(f.data, f.dims, 0.5, f.box, { material: this.haloMat, castShadow: false, receiveShadow: false });
        this.halo.object.scale.z = this.zs; this.halo.object.renderOrder = 5;
      } else this.halo.update(f.data, 0.5);
      this._haloCost = now() - t; this._haloAt = now(); this._haloStale = false;
    }
    // what survives the developer, at job time `goal`
    _develop(goal) {
      const f = this.field, st = this.stage, Sim = window.PrintSim;
      const dev = Sim.develop(f, {});
      if (this.subBox) rescue(dev, f);
      const n = f.data.length, data = f.data, kept = dev.kept, washed = dev.washed;
      // for a smooth surface: the real dose around what stays, with what washes away taken out (and the other way round)
      const a = this._keptShow = this._keptShow && this._keptShow.length === n ? this._keptShow : new Float32Array(n);
      for (let i = 0; i < n; i++) a[i] = washed[i] > 0 ? 0 : data[i];
      this._surface(a, "developed", washed);
      if (dev.stats.washedVolume > 0) {
        const w = this._washedShow = this._washedShow && this._washedShow.length === n ? this._washedShow : new Float32Array(n);
        for (let i = 0; i < n; i++) w[i] = kept[i] > 0 ? 0 : data[i];
        if (!this.isoWashed) {
          this.washedMat = solidMaterial(st, this.shared);
          this.washedMat.transparent = true;
          this.isoWashed = st.isosurface(w, f.dims, 1, f.box, { material: this.washedMat, castShadow: false });
          this.isoWashed.object.scale.z = this.zs;
        } else this.isoWashed.update(w, 1);
        this._hasWashed = true;
      } else this._hasWashed = false;
      this.developed = dev;
      this.report = Sim.inspect(this.job, dev);
      this._devAt = goal; this._devReady = true; this._key = "";
      this._emit("report", this.report);
    }

    /* ---- one picture ---- */
    _apply(dt) {
      const st = this.stage, P = this.P, job = this.job, u = this.u, map = this.map, zs = this.zs;
      if (!st || !st.webgl || !P) return;
      const t = map.tOf(u), developed = this.mode === "developed", dev = developed ? this.dev : 0;
      const hot = HOT_SECONDS / this.D;
      this._after = u >= 1 ? (dt > 0 ? Math.min(hot, this._after + dt / this.D) : hot) : 0;
      const begun = upper(P.t0, t, P.n);
      this.paths.set(u + this._after, begun);
      const pu = this.paths.uniforms, sh = this.shared;
      pu.uHot.value = developed ? 0 : hot;

      // ---- the sample under the beam
      const o = this._origin(t);
      if (o[0] !== this._ox || o[1] !== this._oy) {
        this._ox = o[0]; this._oy = o[1];
        const sc = this.sampleCentre;
        this.substrate.object.position.x = sc[0] - o[0]; this.substrate.object.position.y = sc[1] - o[1];
        this.liquid.object.position.x = sc[0] - o[0]; this.liquid.object.position.y = sc[1] - o[1];
        this.paths.object.position.set(-o[0], -o[1], 0);
        if (this.frame) this.frame.position.set(-o[0], -o[1], 0);
      }
      if (this.iso) this.iso.object.position.set(-o[0], -o[1], 0);

      // ---- the focus
      const k = begun - 1, entry = map.entryAt(t);
      let focus, power = 0, writing = -1;
      if (k >= 0 && t <= P.t1[k] && u < 1) {
        const span = P.t1[k] - P.t0[k], s = span > 0 ? (t - P.t0[k]) / span : 1;
        focus = [P.A[3 * k] + (P.B[3 * k] - P.A[3 * k]) * s - o[0], P.A[3 * k + 1] + (P.B[3 * k + 1] - P.A[3 * k + 1]) * s - o[1], P.A[3 * k + 2] + (P.B[3 * k + 2] - P.A[3 * k + 2]) * s];
        power = clamp((P.src[k].power || 0) / 100, 0.05, 1);
        writing = k;
      } else if (P.n) {
        // between two exposures the focus travels, dark, from the end of one to the start of the next
        const a = Math.max(0, k), b = Math.min(P.n - 1, k + 1);
        const from = k < 0 ? [P.A[0] - P.org[0], P.A[1] - P.org[1], P.A[2]] : [P.B[3 * a] - P.org[2 * a], P.B[3 * a + 1] - P.org[2 * a + 1], P.B[3 * a + 2]];
        const to = [P.A[3 * b] - P.org[2 * b], P.A[3 * b + 1] - P.org[2 * b + 1], P.A[3 * b + 2]];
        const g0 = k < 0 ? 0 : P.t1[a], g1 = k + 1 < P.n ? P.t0[b] : g0;
        const s = g1 > g0 ? ease((t - g0) / (g1 - g0)) : (k + 1 < P.n ? 0 : 1);
        focus = k + 1 < P.n ? [from[0] + (to[0] - from[0]) * s, from[1] + (to[1] - from[1]) * s, from[2] + (to[2] - from[2]) * s] : from;
      } else focus = [0, 0, 0];
      // the interface finder: the focus comes down to the glass at low power, and a ring marks the hit
      let ringOn = false;
      if (entry && entry.kind === "interface" && !developed && u < 1) {
        const s = clamp((t - entry.t0) / Math.max(1e-12, entry.t1 - entry.t0), 0, 1);
        focus = [focus[0], focus[1], zs * this.H * 0.55 * (1 - ease(Math.min(1, s / 0.7)))];
        power = 0.3;
        if (s > 0.62) {
          const q = (s - 0.62) / 0.38, r = Math.min(this.fit.size[0], 60 * this.job.optics.w0) * (0.03 + 0.16 * q);
          this.ring.position.set(focus[0], focus[1], zs * 0.002 * this.fit.size[0]);
          this.ring.scale.set(r, r, 1);
          this.ring.material.opacity = 0.9 * (1 - q) * (1 - q);
          ringOn = true;
        }
      }
      if (this.ring.visible !== ringOn) this.ring.visible = ringOn;
      const laserOn = !developed && u < 1 && P.n > 0;
      this._power = dt > 0 ? this._power + (power - this._power) * (1 - Math.exp(-dt / 0.05)) : power;
      this.laser.show(laserOn && this._power > 0.004).focusAt(focus).setPower(this._power);
      if (writing >= 0 && writing !== this._voxelOf) {
        this._voxelOf = writing;
        const w = 2 * P.dim[4 * writing], h = 2 * P.dim[4 * writing + 1];
        if (!this._voxel || Math.abs(this._voxel[0] - w) > 1e-4 || Math.abs(this._voxel[1] - h) > 1e-4) { this._voxel = [w, h]; this.laser.set({ voxel: [w, h] }); }
      }

      // ---- liquid, development, what washes away
      const drain = ease((dev - 0.1) / 0.7), level = this.H * (1 - drain), soft = sh.uDevelop.value.z;
      this.liquid.setLevel(level).setOpacity(developed && dev >= 0.999 ? 0 : 1);
      sh.uDevelop.value.y = developed && dev > 0 ? level - drain * 3 * soft : 1e9;
      sh.uSolid.value = this.mode === "dose" ? 0.55 : 0;
      const wash = developed ? ease((dev - 0.16) / 0.7) : 0;
      pu.uWash.value = wash;
      const isoOn = !!this.iso && this.mode !== "writing" && (this.mode === "dose" ? this._isoShows === "dose" : true);
      pu.uBoxOn.value = this.field && this.mode !== "writing" && this.iso ? (developed && this._isoShows === "developed" ? 1 : 2) : 0;
      if (this.iso) { this.iso.object.visible = isoOn; this.iso.object.castShadow = developed; }
      if (this.halo) { this.halo.object.visible = this.mode === "dose" && this._isoShows === "dose"; this.halo.object.position.set(-o[0], -o[1], 0); }
      if (this.isoOver) { this.isoOver.object.visible = isoOn && this._hasOver; this.isoOver.object.position.set(-o[0], -o[1], 0); }
      this.paths.object.castShadow = developed;
      if (this.isoWashed) {
        const on = developed && this._hasWashed && this._isoShows === "developed" && wash < 0.999;
        this.isoWashed.object.visible = on;
        if (on) {
          const dr = pu.uDrift.value;
          this.isoWashed.object.position.set(-o[0] + dr.x * wash, -o[1] + dr.y * wash, dr.z * wash);
          this.washedMat.opacity = 1 - wash * wash;
        }
      }
      if (this.frame) this.frame.visible = true;
      if (this.labels.length) {
        const show = this.mode === "writing" && u * this.D < Math.min(4.5, 0.6 * this.D) && !this._touched;
        if (show !== this._labelsOn) { this._labelsOn = show; this.labels.forEach(function (l) { l.show(show); }); }
      }

      // ---- words: the status line, the clock, the slider, the events
      const line = entry && u < 1 ? this._lineOf(entry.event, entry.line) : null;
      this._words(t, entry, writing, developed, dev);
      if (this.slider && !this._dragging) { const v = String(Math.round(u * 1000)); if (this.slider.value !== v) this.slider.value = v; }
      const sent = u.toFixed(5) + this.mode + (developed ? dev.toFixed(3) : "");
      if (sent !== this._sent) {
        this._sent = sent;
        this._emit("time", { t: t, fraction: u, line: line, phase: this.phase, view: this.mode, developing: developed ? dev : 0 });
      }
      if (line !== this._line) { this._line = line; if (line != null) this._emit("line", line); }
      st.invalidate();
    }

    // the line of the main script that an event belongs to (inside an included file: the include line)
    _lineOf(event, fallback) {
      const e = this.P.events[event];
      return e && e.mainLine != null ? e.mainLine : fallback == null ? null : fallback;
    }
    _words(t, entry, writing, developed, dev) {
      const st = this.stage, job = this.job, P = this.P, u = this.u;
      let text, dot = "accent", key;
      if (developed) {
        key = "dev" + (dev >= 1 ? 2 : this._devReady || !this.field ? 1 : 0) + this._devAt;
        if (key !== this._key) {
          if (dev < 1 && this.field && !this._devReady) text = "working out what hardened…";
          else if (dev < 1) text = "developing: the liquid resist is washed out";
          else if (this.developed) {
            const s = this.developed.stats;
            text = s.keptVolume > 0 ? "developed: " + fmtVol(s.keptVolume) + " of polymer stay" + (this.subBox ? " in the box" : "") : "developed: nothing stays on the glass";
            if (s.washedParts > 0) text += ", " + plural(s.washedParts, "loose part") + " washed away";
            if (s.overVolume > 0 && s.keptVolume > 0) text += ", " + fmtVol(s.overVolume) + " damaged by over-exposure";
          } else text = "developed" + (P.under ? ": lines below the threshold are gone" : "");
          dot = dev < 1 ? "resist" : "accent";
        }
      } else if (u >= 1) {
        key = "end" + this.mode;
        if (key !== this._key) text = (this.mode === "dose" ? "dose above the threshold" : "written") + ": " + (job.segments.length ? plural(job.segments.length, "segment") : plural(job.dots.length, "point")) + ", still in the liquid";
        dot = "resist";
      } else if (writing >= 0) {
        const s = P.src[writing], isDot = P.dot[writing] === 1, ln = this._lineOf(s.event, s.line);
        key = "w" + (isDot ? "d" : "s") + ln + "|" + num(s.power) + "|" + (isDot ? s.exposure : s.speed) + s.state;
        if (key !== this._key) {
          text = (isDot ? "exposing a point" : "writing") + (ln != null ? " · line " + ln : "") + " · " + num(s.power) + " %" + (isDot ? " · " + num(s.exposure) + " ms" : " · " + num(s.speed) + " µm/s");
          if (s.state === "under") text += " · below the threshold";
          else if (s.state === "over") text += " · above the damage limit";
        }
        dot = "laser";
      } else if (entry) {
        const e = P.events[entry.event];
        key = entry.kind + entry.event;
        if (key !== this._key) {
          if (entry.kind === "interface") text = "finding the interface: where the glass ends and the resist begins";
          else if (entry.kind === "stage") text = e && e.type === "zdrive" ? "the z-drive moves the objective by " + fmtLen(e.by) : "the stage moves the sample" + (e && e.from && e.to ? " by " + fmtLen(Math.hypot(e.to[0] - e.from[0], e.to[1] - e.from[1])) : "") + "; the beam stays";
          else if (entry.kind === "wait") text = "waiting" + (e && e.seconds ? " " + fmtTime(e.seconds) : "");
          else text = "jump, laser off";
          if (entry.line != null && entry.kind !== "jump") text += " · line " + this._lineOf(entry.event, entry.line);
        }
        dot = entry.kind === "interface" ? "glow" : "mute";
      } else { key = "idle"; text = "ready"; dot = "mute"; }
      if (key !== this._key) { this._key = key; if (text !== undefined) { st.status(text, dot); this._said = text; } }
      const clock = fmtTime(t);
      if (clock !== this._clock) {
        this._clock = clock;
        this.hudClock.textContent = "";
        this.hudClock.appendChild(document.createTextNode("job clock "));
        el("b", "", this.hudClock, clock);
        this.hudClock.appendChild(document.createTextNode(" of " + fmtTime(job.duration)));
        if (this.clock) this.clock.textContent = clock;
        if (this.slider) this.slider.setAttribute("aria-valuetext", clock + " of " + fmtTime(job.duration) + " on the job clock");
      }
      if (!this._smallSet) {
        this._smallSet = true;
        this.hudSmall.textContent = "laser on " + fmtTime(job.writeTime || 0) + (job.length ? " · " + fmtLen(job.length) + " path" : "");
        st.describe("A 3D view of a print job in two-photon lithography: " + (job.segments.length ? plural(job.segments.length, "line segment") : plural(job.dots.length, "point exposure")) +
          ", written in " + fmtTime(job.duration) + " on the job clock. Drag to turn it, use the buttons below to play it and to see the dose and the developed print.");
      }
    }

    dispose() {
      if (this._disposed) return;
      this._disposed = true;
      this._loadId++;
      clearTimeout(this._timer);
      if (this.paths) { this.paths.dispose(); this.paths = null; }
      if (this.stage) { this.stage.dispose(); this.stage = null; }
      if (this._ro) this._ro.disconnect();
      if (this._mo) this._mo.disconnect();
      this._off.forEach(function (off) { off(); });
      this.root.remove();
      if (this._made) this._made.remove();
      this.field = null; this.iso = null; this.isoWashed = null; this.P = null; this.job = null; this._keptShow = null; this._washedShow = null;
      this._handlers = {};
      this._settle();
    }
  }

  // In a box that shows only a part of the job, polymer that reaches a side or the top of the box
  // goes on outside it, where the picture cannot follow: it counts as attached.
  function rescue(dev, f) {
    const nx = f.dims[0], ny = f.dims[1], nz = f.dims[2], nxy = nx * ny, n = nxy * nz;
    const kept = dev.kept, washed = dev.washed, stack = new Int32Array(n);
    let top = 0, moved = 0, i, j, k;
    function seed(c) { if (washed[c] > 0) { kept[c] = washed[c]; washed[c] = 0; stack[top++] = c; moved++; } }
    for (k = 0; k < nz; k++) for (j = 0; j < ny; j++) { seed(nx * (j + ny * k)); seed(nx - 1 + nx * (j + ny * k)); }
    for (k = 0; k < nz; k++) for (i = 0; i < nx; i++) { seed(i + nxy * k); seed(i + nx * (ny - 1) + nxy * k); }
    for (j = 0; j < ny; j++) for (i = 0; i < nx; i++) seed(i + nx * j + nxy * (nz - 1));
    while (top > 0) {
      const c = stack[--top], z = (c / nxy) | 0, r = c - z * nxy, y = (r / nx) | 0, x = r - y * nx;
      if (x > 0) seed(c - 1); if (x < nx - 1) seed(c + 1);
      if (y > 0) seed(c - nx); if (y < ny - 1) seed(c + nx);
      if (z > 0) seed(c - nxy); if (z < nz - 1) seed(c + nxy);
    }
    if (!moved) return;
    // count again what is left loose
    const vol = f.cell[0] * f.cell[1] * f.cell[2], seen = new Uint8Array(n);
    let cells = 0, partsLeft = 0;
    for (i = 0; i < n; i++) {
      if (!(washed[i] > 0) || seen[i]) continue;
      partsLeft++; seen[i] = 1; stack[top++] = i;
      while (top > 0) {
        const c = stack[--top], z = (c / nxy) | 0, r = c - z * nxy, y = (r / nx) | 0, x = r - y * nx;
        cells++;
        const nb = [x > 0 ? c - 1 : -1, x < nx - 1 ? c + 1 : -1, y > 0 ? c - nx : -1, y < ny - 1 ? c + nx : -1, z > 0 ? c - nxy : -1, z < nz - 1 ? c + nxy : -1];
        for (let q = 0; q < 6; q++) { const m = nb[q]; if (m >= 0 && washed[m] > 0 && !seen[m]) { seen[m] = 1; stack[top++] = m; } }
      }
    }
    dev.stats.keptVolume += dev.stats.washedVolume - cells * vol;
    dev.stats.washedVolume = cells * vol;
    dev.stats.washedParts = partsLeft;
    dev.rescued = moved * vol;
  }

  /* ------------------------------------------------------------------------ export --- */

  /**
   * PrintLab.player(target, options) -> a promise of a player.
   * target: a ".animation" element (or its id or a selector), or any element: the player then
   * makes the .animation box inside it.
   */
  PrintLab.player = function (target, options) {
    const o = options || {};
    const player = new Player(target, o);
    return player.load(o.script != null ? o.script : o.job, null);
  };
  /** A link that opens a job in the print lab: href#gwl=...&objective=...&resist=... */
  PrintLab.link = function (href, job) {
    job = job || {};
    const q = [];
    if (typeof job.script === "string") q.push("gwl=" + encodeURIComponent(job.script));
    if (job.objective) q.push("objective=" + encodeURIComponent(job.objective));
    if (job.resist) q.push("resist=" + encodeURIComponent(job.resist));
    return String(href || "").replace(/#.*$/, "") + (q.length ? "#" + q.join("&") : "");
  };
  /** The job of such a link: { script, objective, resist } (each null when absent). */
  PrintLab.readLink = function (hash) {
    const out = { script: null, objective: null, resist: null };
    String(hash === undefined ? location.hash : hash).replace(/^#/, "").split("&").forEach(function (part) {
      const i = part.indexOf("="), key = i < 0 ? part : part.slice(0, i);
      let value = i < 0 ? "" : part.slice(i + 1);
      try { value = decodeURIComponent(value); } catch (e) { return; }
      if (key === "gwl") out.script = value; else if (key === "objective") out.objective = value; else if (key === "resist") out.resist = value;
    });
    return out;
  };
  PrintLab.version = "1.0";
})();
