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
    // The unit is chosen for the number that is shown, so it is rounded first (three figures; from a
    // minute on, whole seconds): a sum of 0.99999 ms is "1 ms", not "1000 µs", and 119.7 s is
    // "2 min 0 s", not "1 min 60 s".
    const r = +(+s).toPrecision(3);
    if (r < 1e-3) return num(r * 1e6) + " µs";
    if (r < 1) return num(r * 1e3) + " ms";
    if (r < 60) return num(r) + " s";
    const whole = Math.round(s);
    if (whole < 3600) return Math.floor(whole / 60) + " min " + (whole % 60) + " s";
    const minutes = Math.round(s / 60);
    return Math.floor(minutes / 60) + " h " + (minutes % 60) + " min";
  }
  function fmtLen(um) {
    const a = Math.abs(um);
    if (a < 1e-9) return "0 µm";
    if (a < 1) return num(um * 1000) + " nm";
    if (a < 1000) return num(um) + " µm";
    return num(um / 1000) + " mm";
  }
  function fmtVol(v) { return v < 0.01 ? num(v * 1000) + " × 10⁻³ µm³" : num(v) + " µm³"; }
  // A volume of what stays, as the status line gives it: two significant figures. The third would
  // differ between two dose fields of the same job.
  function num2(v) { return String(+(+v).toPrecision(2)); }
  function fmtVol2(v) { return v < 0.01 ? num2(v * 1000) + " × 10⁻³ µm³" : num2(v) + " µm³"; }
  // A volume of the page's report, in the figures the report itself prints: report, numbers and status then show one
  // number for one volume. `about`: the report gives an estimate, to two significant figures.
  function reportVol(v, about) { return window.PrintSim.volumeText(v, about); }
  // Which of several hatched fills a sentence speaks of: " (the one at 70 %)", " (those at 40 and 45 %)", by their laser
  // power, or by their speed where that tells them apart; nothing where neither does or where they are all meant.
  function whichFills(some, all) {
    if (!some.length || some.length === all.length) return "";
    const rest = all.filter(function (q) { return some.indexOf(q) < 0; });
    for (const by of [["power", " %"], ["speed", " µm/s"]]) {
      if (!all.every(function (q) { return typeof q[by[0]] === "number" && isFinite(q[by[0]]); })) continue;      // (a page that does not say them)
      const v = some.map(function (q) { return +(+q[by[0]]).toFixed(2); }).filter(function (x, i, a) { return a.indexOf(x) === i; }).sort(function (a, b) { return a - b; });
      if (v.length > 6 || rest.some(function (q) { return v.indexOf(+(+q[by[0]]).toFixed(2)) >= 0; })) continue;
      return " (" + (some.length === 1 ? "the one" : "those") + " at " + (v.length > 1 ? v.slice(0, -1).join(", ") + " and " + v[v.length - 1] : v[0]) + by[1] + ")";
    }
    return "";
  }
  // A step of the z-drive in words: how far and which way in the picture, and the number the script
  // wrote. The interpreter gives `written` (that number) and `away` (true: away from the glass);
  // an event without them is read from `by`, the change of height above the glass.
  function zStep(e, sunk) {
    const by = +e.by || 0, away = typeof e.away === "boolean" ? e.away : by > 0;
    const size = Math.abs(typeof e.written === "number" && e.written !== 0 ? e.written : by);
    if (!(size > 0)) return "z-drive: no step";
    // (`sunk`: what is written next lies inside the glass)
    return "z-drive: " + num(size) + " µm " + (away ? "away from the glass" : sunk ? "deeper into the glass" : "towards the glass") + (typeof e.written === "number" ? " (script: " + num(e.written) + ")" : "");
  }
  // How the playback relates to the machine: `screen` seconds on screen for `job` seconds on the job clock.
  function paceWords(screen, job) {
    if (!(job >= 1e-9) || !(screen > 0)) return "";
    const f = screen / job, r = function (v) { return String(+v.toPrecision(2)); };
    if (f >= 1.2) return "shown " + r(f) + "× slower than real time";
    if (f <= 1 / 1.2) return "shown " + r(1 / f) + "× faster than real time";
    return "shown at about real speed";
  }
  function plural(n, one, many) { return n + " " + (n === 1 ? one : (many || one + "s")); }
  // the name of an included file as the print report gives it: without its folders
  function baseName(f) { const s = String(f).replace(/\\/g, "/"); return s.slice(s.lastIndexOf("/") + 1); }
  // "line 28 of my-part.gwl": a place in the job in words. A line of the main script is named by its number alone,
  // a line of an included file with its file (the interpreter gives such an event, and the plan such a segment,
  // `file` beside `line`, and the stop of a job `file` in result.stoppedAt). "" when no line is known.
  function placeOf(line, file) {
    if (line == null || !(line > 0)) return "";
    return "line " + line + (file != null && file !== "" ? " of " + baseName(file) : "");
  }
  // so many exposures in the words of the print report: "3 line segments", "2 points", "3 line segments and 2 points"
  function pieces(segments, points) {
    return segments && points ? plural(segments, "line segment") + " and " + plural(points, "point") : points ? plural(points, "point") : plural(segments, "line segment");
  }
  // the exposures of a job in words: "5 segments", "2 points", "5 segments and 2 points"
  function exposures(segments, points) {
    return segments && points ? plural(segments, "segment") + " and " + plural(points, "point") : segments || !points ? plural(segments, "segment") : plural(points, "point");
  }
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

  // The colours of a cut face (Player.cut): one hue, from dark (just hardened) to light (written most strongly),
  // evenly spaced on a logarithmic scale from the net dose that hardens (1) to a round number above that of the job.
  const CUT_RAMP = ["#2f4f7f", "#46699b", "#6485b3", "#88a2c8", "#b0c2dc", "#dde6f1"];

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
    ".pl-key .alone{display:none}.pl[data-view=writing] .pl-key .alone{display:inline-flex}",
    ".pl-key .maybe{display:none}.pl[data-view=developed] .pl-key .maybe{display:inline-flex}",
    ".pl-key .maybe::before{content:\"\";width:14px;height:8px;border-radius:2px;background:repeating-conic-gradient(rgba(226,170,98,.9) 0 25%,rgba(226,170,98,0) 0 50%) 0 0/4px 4px}",
    ".pl-key .cutface{margin-left:-7px;padding:1px 7px;border-radius:6px;background:rgba(10,13,26,.74)}",   // (legible over a print that reaches up to it)
    // (the bar in two halves, with the dose of its middle between them: the scale is logarithmic, and three numbers show it)
    ".pl-key .cutface i{width:38px;height:9px;margin:0 -2px;border-radius:2px;background:linear-gradient(90deg," + CUT_RAMP.join(",") + ") 0 0/200% 100%}.pl-key .cutface i+i{background-position:100% 0}",
    ".pl-key .cutface em{font-style:normal;margin-right:-7px;white-space:pre}.pl-narrow .pl-key .cutface em{display:none}.pl-narrow .pl-key .cutface i{width:26px}.pl-narrow .pl-key .cutface{gap:6px}",
    ".pl-key .sunk::before{content:\"\";width:22px;height:0;border-top:2px dotted rgba(140,148,186,.8)}",
    ".pl-narrow .pl-hud{left:12px;top:10px;right:100px;font-size:11.5px}.pl-narrow .pl-hud small{font-size:11px}.pl-narrow .pl-key{font-size:11px;gap:1px 12px}",
    // on the picture: the zoom buttons (top right), the x/y/z mark (bottom right) and the map of the sample (bottom left)
    ".pl-zoom{position:absolute;right:12px;top:12px;display:flex;flex-direction:column;gap:4px;color-scheme:dark}",
    ".pl-zoom button{min-height:0;min-width:0;width:28px;height:28px;padding:0;border-radius:8px;border:1px solid #363d76;background:rgba(13,16,36,.72);color:#eceef8;",
    "  font:600 15px/1 var(--mono,ui-monospace,Menlo,Consolas,monospace);display:grid;place-items:center}",
    ".pl-zoom button:hover{border-color:var(--laser,#ff2e5f)}.pl-zoom button:disabled{opacity:.4;cursor:default}",
    ".pl .pl-zoom button svg{width:14px;height:14px;border-radius:0;fill:none;stroke:currentColor;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round}",
    // (a narrow picture has its scale bar at the top right: the buttons go below it with a clear gap, so that bar and buttons do not read as one group; in a narrow or low picture they lie in a row, clear of the x/y/z mark)
    ".pl-narrow .pl-zoom{right:10px;top:54px}.pl-narrow .pl-zoom button{width:26px;height:26px}",
    ".pl-narrow .pl-zoom,.pl-low .pl-zoom{flex-direction:row}",
    // (a picture that is narrow and low has no room for that gap: there the row keeps 5 px from the bar and stays clear of the x/y/z mark below it)
    ".pl-narrow.pl-low .pl-zoom{top:44px}",
    // (assets/style.css stretches every svg in an .animation box to its width: these are small marks)
    // (--pl-under: the height of the result line that may stand under the canvas, see _fitVerdict: the marks belong to the picture)
    ".pl .pl-axes{position:absolute;right:18px;bottom:calc(50px + var(--pl-under,0px));width:60px;height:60px;border-radius:0;overflow:visible;pointer-events:none}",
    ".pl .pl-axes[hidden]{display:none}",
    ".pl-axes line{stroke:rgba(214,219,245,.92);stroke-width:1.6;stroke-linecap:round}",
    ".pl-axes text{font:600 11.5px/1 var(--mono,ui-monospace,Menlo,Consolas,monospace);fill:#fff;text-anchor:middle;dominant-baseline:central;paint-order:stroke;stroke:#0a0d1b;stroke-width:2.5px}",
    ".pl-axes .back line{stroke-dasharray:2 2.5;opacity:.6}.pl-axes .back text{opacity:.7}",
    ".pl.pl-narrow .pl-axes{right:12px;bottom:calc(40px + var(--pl-under,0px));width:50px;height:50px}",
    ".pl-map{position:absolute;left:14px;bottom:calc(44px + var(--pl-under,0px));pointer-events:none;color-scheme:dark;font:400 11px/1.3 var(--mono,ui-monospace,Menlo,Consolas,monospace);color:rgba(190,197,232,.92);text-shadow:0 0 6px #0a0d1b,0 0 2px #0a0d1b}",
    ".pl-map[hidden]{display:none}",
    ".pl .pl-map svg{display:block;width:112px;height:auto;margin-bottom:3px;border:1px solid rgba(143,151,255,.4);border-radius:6px;background:rgba(13,16,36,.72);overflow:hidden}",
    ".pl-map rect{fill:none;stroke:rgba(170,178,220,.55);vector-effect:non-scaling-stroke;stroke-width:1}",
    ".pl-map rect.done{fill:rgba(240,168,74,.75);stroke:rgba(240,168,74,.95)}",
    ".pl-map rect.now{fill:rgba(255,46,95,.3);stroke:#ff2e5f;stroke-width:1.5}",
    ".pl-map circle{fill:none;stroke:#fff;stroke-width:1.5;vector-effect:non-scaling-stroke}",
    ".pl-narrow .pl-map{left:10px;bottom:calc(36px + var(--pl-under,0px))}",
    ".pl-msg{position:absolute;inset:0;display:grid;place-items:center;padding:18px;border-radius:12px;color-scheme:dark}",
    ".pl-msg[hidden]{display:none}",
    // a problem laid over the picture that is there (showProblem): the picture stays, dimmed, and can still be turned
    ".pl-msg.pl-over{place-items:end center;padding-bottom:46px;pointer-events:none}.pl-msg.pl-over .pl-card{pointer-events:auto}",
    ".pl-dim .pl-view>.s3d>canvas,.pl-dim .pl-view>canvas{opacity:.36;filter:saturate(.5)}",
    ".pl-dim .s3d-over,.pl-dim .pl-hud,.pl-dim .pl-axes,.pl-dim .pl-map{opacity:.5}",
    ".pl-card.warning{--pl-dot:#f0a84a;border-color:#6b5324}",
    // a canvas whose stage was given back has lost its WebGL context: a browser may paint it white, with a broken-picture mark
    ".pl-view.pl-blank>canvas{visibility:hidden}",
    ".pl-hud small.pl-stop{color:#f0c27a}.pl-hud small.pl-stop:empty{display:none}",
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
    ".pl-cutopen[aria-pressed=true]{background:#eceef8;border-color:#eceef8;color:#0a0d1b}",
    ".pl-cut{flex:1 1 100%;display:flex;flex-wrap:wrap;align-items:center;gap:8px 14px;min-width:0}.pl-cut[hidden]{display:none}",
    ".pl-cut .pl-chips button{min-width:40px;padding:6px 12px;font-family:var(--mono,ui-monospace,Menlo,Consolas,monospace)}",
    ".pl-cut .pl-time output{min-width:11ch}",
    ".pl-speed select{padding:5px 8px;font-size:13.5px}",
    // how to turn and zoom: a line on the picture, gone at the first touch (not in the caption: a caption line pushes the page's own result out of the window)
    // (beside the zoom buttons, where a part seldom reaches, and on a dark plate, so that it is read over one that does. A narrow picture has no room there)
    ".pl-hud small.pl-hint{position:absolute;right:-102px;top:0;width:max-content;max-width:236px;padding:1px 7px 2px;border-radius:6px;background:rgba(10,13,26,.74);text-align:right;white-space:normal;color:rgba(200,206,238,.95)}.pl-hud small.pl-hint:empty{display:none}",
    ".pl-narrow .pl-hud small.pl-hint{position:static;margin:4px 0 0 -7px;max-width:none;width:fit-content;text-align:left}",
    // (a low picture has no room for it between the key and the status line)
    ".pl-low .pl-hud small.pl-hint,.pl-narrow.pl-is-cut .pl-hud small.pl-hint{display:none}",   // (on a phone the words would lie on the cut face)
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
  const SVG_NS = "http://www.w3.org/2000/svg";

  /**
   * Segments and point exposures of a job, merged in the order they are written, as typed arrays.
   * Coordinates are those of the scene: x and y on the sample, z up from the glass. That holds for
   * every objective: a dip-in job is drawn glass-down too, as the sample is looked at after
   * development (PrintLab.player.GLASS_DOWN).
   */
  function prepare(job, events) {
    const segs = job.segments || [], dots = job.dots || [], n = segs.length + dots.length;
    const op = job.optics, w0 = op.w0, zR = op.zR;
    const byIndex = [];
    (events || []).forEach(function (e, i) { if (e) byIndex[typeof e.index === "number" ? e.index : i] = e; });
    const P = {
      n: n, A: new Float32Array(3 * n), B: new Float32Array(3 * n), dim: new Float32Array(4 * n), kind: new Float32Array(2 * n),
      t0: new Float64Array(n), t1: new Float64Array(n), org: new Float32Array(2 * n), src: new Array(n), dot: new Uint8Array(n),
      dose: new Float32Array(n),             // its own net dose over the one that hardens (the colour of a cut face)
      vox: new Float32Array(2 * n),          // width and height of the focus while it writes this exposure
      glass: new Uint8Array(n),              // 1: the exposure lies wholly inside the glass
      seg: new Int32Array(n),                // its number in job.segments; a point exposure: -1 - its number in job.dots
      wash0: new Uint8Array(n),              // 1: it washes away whatever else is written (below the threshold)
      text: new Uint8Array(n),               // 1: a stroke of WriteText (a label beside the structure)
      kind0: new Uint8Array(n), dim0: new Float32Array(2 * n),      // its state and half sizes on its own (kind and dim are what is drawn: see Player._look)
      stay: new Uint8Array(n), stays: 0,     // 1: the verdict of the page's report lets it stay (see Player._fates): never dashed outside the Writing view
      merged: null, mergedLoose: null, mergedCount: 0,              // lines of a hatched fill that closes: drawn as one body (see Player._merge)
      tall: null, tallCount: 0,              // lines of a fill that did not close, but whose layers join: half the height each is drawn with
      tube: new Float32Array(n), tubes: 0,   // 1: too thin for the dose field, drawn as a tube over its surface (set by the player, see _region)
      events: byIndex, moves: false, under: 0, over: 0, sunk: 0, deep: 0,
      own: 0,                                // how many reach the threshold dose on their own, outside the glass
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
    let i = 0, j = 0, k = 0, ox0 = null, oy0 = 0, maxW = 0, maxH = 0, thin = Infinity, deep = 0;
    const ob = [[Infinity, Infinity], [-Infinity, -Infinity]];      // where the stage has been
    while (k < n) {
      const takeDot = i >= segs.length || (j < dots.length && dots[j].t0 < segs[i].t0);
      const s = takeDot ? dots[j++] : segs[i++];
      const a = takeDot ? s.at : s.a, b = takeDot ? s.at : s.b;
      const e = byIndex[s.event], o = e && e.stage ? e.stage : [0, 0];
      const kind = KIND[s.state] === undefined ? 0 : KIND[s.state];
      let w = s.width, h = takeDot ? s.length : s.height;
      if (kind === 1 || !(w > 0)) { w = ghostW; h = ghostH; } else { w = Math.max(w, minW); h = Math.max(h, minH); }
      P.vox[2 * k] = w; P.vox[2 * k + 1] = h;
      // Wholly below the surface there is glass and no resist: nothing hardens. Such a path is a
      // thin dashed trace seen through the glass (see Paths), whatever its dose.
      // (The model says which exposures these are, as the report counts them: a line just above the threshold is
      // flatter than the tube it is drawn with.)
      const sunk = typeof s.glass === "boolean" ? s.glass : Math.max(a[2], b[2]) + h / 2 < 0;
      if (sunk) { w = Math.min(w, ghostW); h = Math.min(h, ghostH); P.glass[k] = 1; P.sunk++; }
      else if (kind !== 1) { if (w > maxW) maxW = w; if (h > maxH) maxH = h; if (w < thin) thin = w; }
      if (Math.min(a[2], b[2]) < -5e-4) deep = Math.max(deep, h / 2 - Math.min(a[2], b[2]));      // (a height that misses 0 by less than half a nanometre is rounding)
      P.A[3 * k] = a[0]; P.A[3 * k + 1] = a[1]; P.A[3 * k + 2] = a[2];
      P.B[3 * k] = b[0]; P.B[3 * k + 1] = b[1]; P.B[3 * k + 2] = b[2];
      P.dim[4 * k] = P.dim0[2 * k] = w / 2; P.dim[4 * k + 1] = P.dim0[2 * k + 1] = h / 2;
      P.kind0[k] = kind; P.dose[k] = s.ratio > 0 ? s.ratio : 1;
      P.kind[2 * k] = kind; P.kind[2 * k + 1] = P.wash0[k] = kind === 1 && !sunk ? 1 : 0;
      P.seg[k] = takeDot ? -j : i - 1;
      P.t0[k] = s.t0; P.t1[k] = s.t1; P.org[2 * k] = o[0]; P.org[2 * k + 1] = o[1];
      P.src[k] = s; P.dot[k] = takeDot ? 1 : 0; P.text[k] = e && e.text ? 1 : 0;
      if (kind === 1) P.under++; else if (kind === 2) P.over++;
      if (kind !== 1 && !sunk) P.own++;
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
        const X = q ? P.B : P.A, x = X[3 * k], y = X[3 * k + 1], z = X[3 * k + 2];
        grow(env, x - sx1, y - sy1, z, rw, rh); grow(env, x - sx0, y - sy0, z, rw, rh);
      }
    }
    if (!n) { env[0] = lab[0].slice(); env[1] = lab[1].slice(); }
    P.lab = lab; P.sample = sample; P.origins = ob; P.envelope = env;
    P.maxW = maxW || 2 * minW; P.maxH = maxH || 2 * minH; P.thin = isFinite(thin) ? thin : null;
    P.ghost = [ghostW, ghostH];
    P.deep = deep;                           // how far below the surface the paths reach (0: none runs inside the glass)
    return P;
  }

  /**
   * Where the detail box of a job too large for a fine dose field goes (x and y of its middle): where most of
   * the writing lies within one side of the box. The path is counted in squares of half a side, low writing (up
   * to `top`, the height the box reaches) in full and what lies above it hardly; lines that harden nothing and
   * paths in the glass are left out, and so are the strokes of WriteText, unless the job is text only: a label
   * beside the structure is not what the visitor wants to see finely. Of the places that hold nearly as much as
   * the best (nine tenths), the one nearest to the centre of all that writing is taken, so that the box of an
   * evenly hatched block sits in its middle. The squares are coarse, so the box may then move by half a square
   * towards that centre, but only where it keeps the writing it was put there for: of a few lines far apart the
   * box holds one, not the empty space between them.
   */
  function densest(P, full, side, top) {
    const x0 = full[0][0], y0 = full[0][1], wx = full[1][0] - x0, wy = full[1][1] - y0;
    const bin = Math.max(side / 2, wx / 200, wy / 200, 1e-6), nx = Math.max(1, Math.ceil(wx / bin)), ny = Math.max(1, Math.ceil(wy / bin));
    const stride = Math.max(1, (P.n / 60000) | 0);
    for (let pass = 0; pass < 2; pass++) {
      // every piece of the counted writing: fn(x, y, weight)
      const each = function (fn) {
        for (let k = 0; k < P.n; k += stride) {
          if (P.glass[k] || (P.kind[2 * k] === 1 && P.thin) || (!pass && P.text[k])) continue;
          const ax = P.A[3 * k], ay = P.A[3 * k + 1], dx = P.B[3 * k] - ax, dy = P.B[3 * k + 1] - ay, L = Math.hypot(dx, dy, P.B[3 * k + 2] - P.A[3 * k + 2]);
          const m = clamp(Math.ceil(2 * L / bin), 1, 64), low = (P.A[3 * k + 2] + P.B[3 * k + 2]) / 2 <= top ? 1 : 0.05;
          const w = low * Math.max(L, 2 * P.dim[4 * k]) / m;           // (a point exposure counts with its width)
          for (let q = 0; q < m; q++) { const f = (q + 0.5) / m; fn(ax + dx * f, ay + dy * f, w); }
        }
      };
      const grid = new Float64Array(nx * ny);
      let sum = 0, cx = 0, cy = 0;
      each(function (x, y, w) {
        grid[clamp(Math.floor((x - x0) / bin), 0, nx - 1) + nx * clamp(Math.floor((y - y0) / bin), 0, ny - 1)] += w;
        sum += w; cx += w * x; cy += w * y;
      });
      if (!(sum > 0)) continue;
      cx /= sum; cy /= sum;
      const at = function (i, j) { return i < nx && j < ny ? grid[i + nx * j] : 0; };
      const win = function (i, j) { return at(i, j) + at(i + 1, j) + at(i, j + 1) + at(i + 1, j + 1); };
      let most = 0, best = null, d = Infinity;
      for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) most = Math.max(most, win(i, j));
      for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
        if (win(i, j) < 0.9 * most) continue;
        const x = x0 + Math.min(i + 1, nx - 0.5) * bin, y = y0 + Math.min(j + 1, ny - 0.5) * bin, q = (x - cx) * (x - cx) + (y - cy) * (y - cy);
        if (q < d) { d = q; best = [x, y]; }
      }
      if (!best) continue;
      // Three places for the middle of the box: the chosen squares moved half a square towards the centre of all
      // the writing, the centre of the writing inside those squares, and the squares themselves. The first one
      // that holds (nearly) as much writing as the best of the three is taken; the box is the one the caller
      // makes of it (as wide as `side` or as the job, and inside the job).
      let lw = 0, lx = 0, ly = 0;
      each(function (x, y, w) { if (Math.abs(x - best[0]) <= bin && Math.abs(y - best[1]) <= bin) { lw += w; lx += w * x; ly += w * y; } });
      const places = [[clamp(cx, best[0] - bin / 2, best[0] + bin / 2), clamp(cy, best[1] - bin / 2, best[1] + bin / 2)]];
      if (lw > 0) places.push([lx / lw, ly / lw]);
      places.push(best);
      const sx = Math.min(side, wx), sy = Math.min(side, wy), held = places.map(function () { return 0; });
      const corner = places.map(function (c) { return [clamp(c[0] - sx / 2, x0, x0 + wx - sx), clamp(c[1] - sy / 2, y0, y0 + wy - sy)]; });
      each(function (x, y, w) {
        for (let i = 0; i < corner.length; i++) if (x >= corner[i][0] && x <= corner[i][0] + sx && y >= corner[i][1] && y <= corner[i][1] + sy) held[i] += w;
      });
      const top3 = Math.max.apply(null, held);
      for (let i = 0; i < places.length; i++) if (held[i] >= 0.95 * top3) return places[i];
      return best;
    }
    return [x0 + wx / 2, y0 + wy / 2];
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

  function sharedUniforms(stage, spot) {
    const T = stage.THREE, look = window.Stage3D.look;
    return {
      uDevelop: { value: new T.Vector3(0, 1e9, 0.1) },          // all developed (0..1); the liquid level; its softness
      uSolid: { value: 0 },                                      // how solid latent material is drawn (the dose view)
      uLatent: { value: new T.Color(look.latent) },
      uGlow: { value: new T.Color(look.hot).multiplyScalar(12) },
      uOver: { value: new T.Color("#ff9a3c").multiplyScalar(2.6) },
      uChar: { value: new T.Color("#2a1710") },
      uGhost: { value: new T.Color("#8c94ba") },
      uSpot: { value: spot },
      // the cut (Player.cut): what lies beyond the plane dot( uCut.xyz, place ) = uCut.w is taken away
      uCut: { value: new T.Vector4(1, 0, 0, 1e9) },
      uCutPush: { value: 0 },                                    // the cut faces of the tubes: a hair behind that of the dose field, or before the tubes themselves
      uCutTop: { value: 4 },                                     // the net dose at the bright end of the colours of the cut face
      uCutRamp: { value: CUT_RAMP.map(function (c) { return new T.Color(c); }) },
    };
  }
  // ---- the cut ---------------------------------------------------------------------------------------------
  const CUT_LOOK = [
    "uniform vec4 uCut; uniform float uCutTop; uniform float uCutPush; uniform vec3 uCutRamp[ " + CUT_RAMP.length + " ];",
    "vec3 cutColour( float dose ) {",
    "  float q = clamp( log( max( dose, 1.0 ) ) / log( uCutTop ), 0.0, 1.0 ) * " + (CUT_RAMP.length - 1) + ".0;",
    "  int i = int( min( floor( q ), " + (CUT_RAMP.length - 2) + ".0 ) );",
    "  return mix( uCutRamp[ i ], uCutRamp[ i + 1 ], q - float( i ) );",
    "}",
  ].join("\n");
  // What a surface leaves out while the picture is cut (first lines of its fragment shader). (The cut face reaches
  // half a pixel over its own edge, so that no gap is left between the two.)
  // (cutPlace is the place of the pixel once more, taken inside the triangle also where the triangle covers only a
  // corner of the pixel: vPlace may lie beyond the edge there, on the wrong side of the plane, and leave a speck.)
  const CUT_AWAY = [
    "#ifdef PL_CUT",
    "if ( dot( uCut.xyz, cutPlace ) > uCut.w ) discard;",
    "#endif",
  ].join("\n");
  const CUT_PLACE = "#ifdef PL_CUT\ncentroid varying vec3 cutPlace;\n#endif\n";
  const CUT_SET = "\n#ifdef PL_CUT\ncutPlace = position;\n#endif";
  // (a sliver of the surface that is too thin to know which way it faces is no far side)
  const CUT_CRUMB = "#ifdef PL_CUT\nif ( ! gl_FrontFacing && dot( vNormal, vViewPosition ) > 0.0 ) discard;\n#endif";
  // ... and its far side, seen through the cut: the inside of the polymer has the colour of the edge of the cut face
  const CUT_BACK = "#ifdef PL_CUT\nif ( ! gl_FrontFacing ) outgoingLight = uCutRamp[ 0 ];\n#endif";
  // the shaders of a material with the cut and without it: one switch (three.js keeps both programs)
  function cutSwitch(mat, on) {
    if (!mat || !!(mat.defines && mat.defines.PL_CUT) === !!on) return;
    mat.defines = mat.defines || {};
    if (on) mat.defines.PL_CUT = 1; else delete mat.defines.PL_CUT;
    mat.needsUpdate = true;
  }
  // a surface of the dose field, cut or whole. (Cut, both of its sides are drawn; its shadow is that of its far side, as before.)
  function cutSurface(stage, mat, on) {
    if (!mat) return;
    const T = stage.THREE;
    if (mat.userData.side === undefined) mat.userData.side = mat.side;
    mat.shadowSide = T.BackSide;
    if (on !== !!(mat.defines && mat.defines.PL_CUT)) mat.side = on ? T.DoubleSide : mat.userData.side;
    cutSwitch(mat, on);
  }
  const FRAGMENT_LOOK = [
    "uniform vec3 uLatent; uniform vec3 uGlow; uniform vec3 uOver; uniform vec3 uChar; uniform vec3 uGhost; uniform float uSolid; uniform float uSpot;",
    "varying float vDeveloped; varying vec3 vPlace;",
  ].join("\n");

  // the surface of the dose field (an isosurface of the stage) with that look
  function solidMaterial(stage, shared) {
    const mat = window.Stage3D.materials.polymer();
    mat.onBeforeCompile = function (shader) {
      window.Stage3D.shade(shader);
      Object.assign(shader.uniforms, shared);
      shader.vertexShader = shader.vertexShader
        .replace("void main() {", "uniform vec3 uDevelop;\nvarying float vDeveloped; varying vec3 vPlace;\n" + CUT_PLACE + "void main() {")
        .replace("#include <begin_vertex>", "#include <begin_vertex>" + CUT_SET + "\nvPlace = position;\nvDeveloped = max( uDevelop.x, smoothstep( uDevelop.y - uDevelop.z, uDevelop.y + uDevelop.z, position.z ) );");
      shader.fragmentShader = shader.fragmentShader
        .replace("void main() {", FRAGMENT_LOOK + "\n" + CUT_LOOK + "\n" + CUT_PLACE + "void main() {\n" + CUT_AWAY + "\n" + CUT_CRUMB)
        .replace("#include <color_fragment>", "#include <color_fragment>\ndiffuseColor.rgb = mix( mix( uLatent, diffuseColor.rgb, uSolid * 0.5 ), diffuseColor.rgb, vDeveloped );")
        .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor = mix( 0.8, roughnessFactor, vDeveloped );")
        .replace("#include <opaque_fragment>", "outgoingLight = mix( uLatent * ( 0.06 + 1.5 * pow( 1.0 - saturate( abs( dot( normal, normalize( vViewPosition ) ) ) ), 2.0 ) ) + totalDiffuse * 0.42 + totalSpecular * 1.3, outgoingLight, max( vDeveloped, uSolid ) );\n" + CUT_BACK + "\n#include <opaque_fragment>");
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
        .replace("void main() {", "varying vec3 vPlace;\n" + CUT_PLACE + "void main() {")
        .replace("#include <begin_vertex>", "#include <begin_vertex>\nvPlace = position;" + CUT_SET);
      shader.fragmentShader = shader.fragmentShader
        .replace("void main() {", "uniform vec3 uOver; uniform vec3 uChar; uniform float uSpot;\nvarying vec3 vPlace;\n" + CUT_LOOK + "\n" + CUT_PLACE + "void main() {\n" + CUT_AWAY + "\n#ifdef PL_CUT\nif ( ! gl_FrontFacing ) discard;\n#endif")
        .replace("#include <color_fragment>", "#include <color_fragment>\ndiffuseColor.rgb = uChar;")
        .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\nvec3 lnQ = vPlace * uSpot;\ntotalEmissiveRadiance += uOver * smoothstep( 0.1, 0.55, sin( lnQ.x ) * sin( lnQ.y + 1.7 ) * sin( lnQ.z + 0.6 ) + 0.25 * sin( lnQ.x * 2.3 + lnQ.z ) );");
    };
    mat.customProgramCacheKey = function () { return "pl-burnt"; };
    return mat;
  }

  // the shell of the Dose view (half the net dose that hardens): clear, and cut like the rest
  function haloMaterial(stage, shared) {
    const T = stage.THREE;
    const mat = new T.MeshStandardMaterial({ color: new T.Color("#ffe9b8"), roughness: 0.55, metalness: 0, transparent: true, opacity: 0.24, depthWrite: false, side: T.DoubleSide });
    mat.onBeforeCompile = function (shader) {
      Object.assign(shader.uniforms, shared);
      shader.vertexShader = shader.vertexShader.replace("void main() {", CUT_PLACE + "void main() {").replace("#include <begin_vertex>", "#include <begin_vertex>" + CUT_SET);
      shader.fragmentShader = shader.fragmentShader.replace("void main() {", CUT_PLACE + "uniform vec4 uCut;\nvoid main() {\n" + CUT_AWAY);
    };
    mat.customProgramCacheKey = function () { return "pl-halo"; };
    return mat;
  }
  // the shadow of a surface that is cut
  function cutDepth(stage, shared) {
    const mat = new stage.THREE.MeshDepthMaterial();
    mat.onBeforeCompile = function (shader) {
      Object.assign(shader.uniforms, shared);
      shader.vertexShader = shader.vertexShader.replace("void main() {", "varying vec3 vPlace;\nvoid main() {").replace("#include <begin_vertex>", "#include <begin_vertex>\nvPlace = position;");
      shader.fragmentShader = shader.fragmentShader.replace("void main() {", "varying vec3 vPlace; uniform vec4 uCut;\nvoid main() {\nif ( dot( uCut.xyz, vPlace ) > uCut.w ) discard;");
    };
    mat.customProgramCacheKey = function () { return "pl-cut-depth"; };
    return mat;
  }

  /**
   * The face of the cut through the dose field: one flat rectangle in the plane of the cut, as large as the box
   * of the field. Its picture is the field in that plane, taken between the two nearest layers of samples, as the
   * surface is; every pixel works out from it whether there is polymer (net dose 1 or more) and how strongly it
   * was written. So the face is closed by construction, whatever the shape, and moving the plane costs one layer
   * of the field and not a new surface.
   */
  class CutFace {
    constructor(stage, shared) {
      const T = stage.THREE;
      this.stage = stage;
      const g = new T.BufferGeometry();
      g.setAttribute("position", new T.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0], 3));
      g.setIndex([0, 1, 2, 0, 2, 3]);
      const own = this.uniforms = Object.assign({
        tDose: { value: null }, uFrom: { value: new T.Vector3() }, uAlong: { value: new T.Vector3(1, 0, 0) }, uUp: { value: new T.Vector3(0, 1, 0) },
        uGrid: { value: new T.Vector2(2, 2) }, uClear: { value: 1 },
      }, shared);
      const vertex = [
        "uniform vec3 uFrom; uniform vec3 uAlong; uniform vec3 uUp; uniform vec2 uGrid;",
        "varying vec2 vUv; varying vec3 vPlace;",
        "void main() {",
        "  vPlace = uFrom + position.x * uAlong + position.y * uUp;",
        "  vUv = ( position.xy * ( uGrid - 1.0 ) + 0.5 ) / uGrid;                // the first and the last sample lie on the edges",
        "  gl_Position = projectionMatrix * modelViewMatrix * vec4( vPlace, 1.0 );",
        "}",
      ].join("\n");
      const mat = this.material = new T.ShaderMaterial({
        name: "pl-cut-face", uniforms: own, side: T.DoubleSide, toneMapped: false, vertexShader: vertex, alphaToCoverage: true,
        fragmentShader: [
          "uniform sampler2D tDose; uniform float uClear;",
          FRAGMENT_LOOK.replace("varying float vDeveloped;", ""), CUT_LOOK, "uniform vec3 uDevelop; varying vec2 vUv;",
          "void main() {",
          "  vec2 s = texture2D( tDose, vUv ).rg;                                  // the net dose, and whether an over-exposed pass hardened it",
          "  float a = clamp( ( s.r - 1.0 ) / max( fwidth( s.r ), 1.0e-4 ) + 1.0, 0.0, 1.0 );      // (0.5 would end it exactly at the edge)",
          "  if ( a < 0.02 || vPlace.z < 0.0 ) discard;",
          "  vec3 c = cutColour( s.r );",
          "  vec3 lnQ = vPlace * uSpot;",
          "  float burn = smoothstep( 0.4, 0.6, s.g );",
          "  c = mix( c, uChar + uOver * 0.35 * smoothstep( 0.1, 0.55, sin( lnQ.x ) * sin( lnQ.y + 1.7 ) * sin( lnQ.z + 0.6 ) + 0.25 * sin( lnQ.x * 2.3 + lnQ.z ) ), burn );",
          "  // still in the liquid: fainter, as the surface around it is",
          "  float done = max( uDevelop.x, smoothstep( uDevelop.y - uDevelop.z, uDevelop.y + uDevelop.z, vPlace.z ) );",
          "  c *= mix( 0.62, 1.0, max( done, uSolid ) );",
          "  gl_FragColor = vec4( c * uClear, a * uClear );",
          "}",
        ].join("\n"),
      });
      const depth = this.depth = new T.MeshDepthMaterial();
      depth.side = T.DoubleSide;
      depth.onBeforeCompile = function (shader) {
        Object.assign(shader.uniforms, own);
        shader.vertexShader = shader.vertexShader.replace("void main() {", "uniform vec3 uFrom; uniform vec3 uAlong; uniform vec3 uUp; uniform vec2 uGrid; varying vec2 vCutUv; varying float vHigh;\nvoid main() {")
          .replace("#include <begin_vertex>", "vec3 transformed = uFrom + position.x * uAlong + position.y * uUp;\nvCutUv = ( position.xy * ( uGrid - 1.0 ) + 0.5 ) / uGrid; vHigh = transformed.z;");
        shader.fragmentShader = shader.fragmentShader.replace("void main() {", "uniform sampler2D tDose; varying vec2 vCutUv; varying float vHigh;\nvoid main() {\nif ( vHigh < 0.0 || texture2D( tDose, vCutUv ).r < 1.0 ) discard;");
      };
      depth.customProgramCacheKey = function () { return "pl-cut-face-depth"; };
      const mesh = this.object = new T.Mesh(g, mat);
      mesh.customDepthMaterial = depth;
      mesh.frustumCulled = false; mesh.visible = false; mesh.castShadow = false;
      stage.scene.add(mesh);
    }
    /**
     * The layer of a field in the plane axis = at. data: the field (x fastest), over: a mask of the same size or null,
     * gone: the samples that washed away, or null (they are not marked as over-exposed, and the weak dose around them is
     * left out too: it would leave a thin line where they were). grid: { dims, box, cell }.
     * Returns the time it took, in ms.
     */
    take(data, over, gone, grid, axis, at) {
      const t0 = now(), d = grid.dims, step = [1, d[0], d[0] * d[1]], lo = grid.box[0], hi = grid.box[1];
      const a = axis === 0 ? 1 : 0, b = axis === 2 ? 1 : 2, w = d[a], h = d[b];
      const f = clamp((at - lo[axis]) / grid.cell[axis], 0, d[axis] - 1), i0 = Math.min(d[axis] - 2, Math.floor(f)), q = f - i0;
      const out = this._room(w, h), base = i0 * step[axis], next = step[axis], sa = step[a], sb = step[b];
      // is there washed polymer beside this sample, and none that stays?
      const loose = function (p, i, j) {
        let any = false;
        for (let l = 0; l < 2; l++) for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) {
          if (i + x < 0 || i + x >= w || j + y < 0 || j + y >= h) continue;
          const m = p + l * next + x * sa + y * sb;
          if (data[m] >= 1) return false;
          if (gone[m] > 0) any = true;
        }
        return any;
      };
      for (let j = 0, o = 0; j < h; j++) {
        for (let i = 0, p = base + j * sb; i < w; i++, p += sa, o += 4) {
          let v = data[p] + (data[p + next] - data[p]) * q;
          if (gone && v > 0.2 && v < 1 && data[p] < 1 && data[p + next] < 1 && loose(p, i, j)) v = 0;
          out[o] = half(v);
          if (over) out[o + 1] = (over[p] && !(gone && gone[p] > 0)) || (over[p + next] && !(gone && gone[p + next] > 0)) ? 15360 : 0;      // (15360: 1 as a half float)
        }
      }
      this._place(axis, at, [lo[a], hi[a]], [lo[b], hi[b]], a, b);
      return now() - t0;
    }
    // the picture of the plane, w x h samples: a new texture only when the size changes
    _room(w, h) {
      const T = this.stage.THREE, u = this.uniforms;
      if (!this._data || u.uGrid.value.x !== w || u.uGrid.value.y !== h) {
        if (this._map) this._map.dispose();
        this._data = new Uint16Array(4 * w * h);
        const t = this._map = new T.DataTexture(this._data, w, h, T.RGBAFormat, T.HalfFloatType);
        // (seen from far away several samples share a pixel: the mean of them, and not one of them, or single lines glitter)
        t.magFilter = T.LinearFilter; t.minFilter = T.LinearMipmapLinearFilter || 1008; t.wrapS = t.wrapT = T.ClampToEdgeWrapping; t.generateMipmaps = true; t.anisotropy = 4;
        u.tDose.value = t; u.uGrid.value.set(w, h);
      }
      this._map.needsUpdate = true;
      return this._data;
    }
    _place(axis, at, ra, rb, a, b) {
      const u = this.uniforms, from = [0, 0, 0], along = [0, 0, 0], up = [0, 0, 0];
      from[axis] = at; from[a] = ra[0]; from[b] = rb[0]; along[a] = ra[1] - ra[0]; up[b] = rb[1] - rb[0];
      u.uFrom.value.fromArray(from); u.uAlong.value.fromArray(along); u.uUp.value.fromArray(up);
    }
    // the stage frees the mesh with the scene; the picture on it is ours
    free() { if (this._map) this._map.dispose(); this._map = this._data = null; }
  }
  // a number from 0 to 65504 as a half float (what the graphics card can smooth between samples everywhere)
  const HALF_IN = new Float32Array(1), HALF_BITS = new Uint32Array(HALF_IN.buffer);
  function half(v) {
    if (!(v > 6.2e-5)) return 0;
    if (v > 65000) return 31743;
    HALF_IN[0] = v;
    return (HALF_BITS[0] >>> 13) - 114688;
  }

  /* -------------------------------------------------------------- the line batch --- */

  class Paths {
    constructor(stage, P, shared, o) {
      const T = stage.THREE, n = Math.max(1, P.n);
      this.stage = stage; this.count = P.n;
      // A tube is 168 triangles up to FAR_SEGMENTS segments, 80 up to 8 000 and 36 above: a job of thousands of
      // lines is seen from far, and every triangle is drawn up to three times (picture, shadow, mirror image).
      // Above FAR_SEGMENTS there is a second shape for tubes of less than TINY_PIXELS on the screen: a prism with
      // four sides and pointed ends, 16 triangles. At that size nobody sees the difference, and a computer without a
      // graphics card draws a block of hatch lines in half the time. Which of the two is drawn follows the view
      // (_choose). Above LEAN_SEGMENTS there is only the prism, however near the view goes, and without its ends:
      // 8 triangles (a point exposure has no length and would vanish without them: a job with points keeps them).
      const pos = [], end = [], flat = [], index = [];      // (flat: 1 at the vertices of the prism, see the cut)
      const made = function (sides, rings, from) { return { sides: sides, rings: rings, triangles: (index.length - from) / 3, from: from, count: index.length - from }; };
      // One tube along x, as offsets on a unit sphere: its first half belongs to the start of the segment
      // (aEnd = 0), its second half to the end (aEnd = 1).
      const round = function (sides, rings) {
        const rows = [], first = pos.length / 3, from = index.length;
        for (let j = 0; j <= rings; j++) rows.push([(-1 + j / rings) * Math.PI / 2, 0]);
        for (let j = 0; j <= rings; j++) rows.push([(j / rings) * Math.PI / 2, 1]);
        rows.forEach(function (row) {
          for (let i = 0; i < sides; i++) {
            const phi = (i / sides) * 2 * Math.PI;
            pos.push(Math.sin(row[0]), Math.cos(row[0]) * Math.cos(phi), Math.cos(row[0]) * Math.sin(phi));
            end.push(row[1]); flat.push(0, 0, 0);
          }
        });
        for (let r = 0; r < rows.length - 1; r++) {
          for (let i = 0; i < sides; i++) {
            const a = first + r * sides + i, b = first + r * sides + (i + 1) % sides, c = a + sides, d = b + sides;
            index.push(a, b, c, b, d, c);
          }
        }
        return made(sides, rings, from);
      };
      // The prism stands on a flat side. Its width and its height are those of the round tube but for a fifteenth
      // (WIDE), so that the lines of a hatched fill touch as the tubes do.
      const prism = function (ends) {
        const first = pos.length / 3, from = index.length, WIDE = 0.93;
        for (let e = 0; e < 2; e++) [[1, 1], [-1, 1], [-1, -1], [1, -1]].forEach(function (q) { pos.push(0, WIDE * q[0], WIDE * q[1]); end.push(e); flat.push(1, 0, 0); });
        for (let i = 0; i < 4; i++) { const a = first + i, b = first + (i + 1) % 4; index.push(a, b, a + 4, b, b + 4, a + 4); }
        if (ends) {
          pos.push(-1, 0, 0, 1, 0, 0); end.push(0, 1); flat.push(1, 0, 0, 1, 0, 0);
          for (let i = 0; i < 4; i++) { const a = first + i, b = first + (i + 1) % 4; index.push(first + 8, b, a, first + 9, a + 4, b + 4); }
        }
        return made(4, ends ? 1 : 0, from);
      };
      let points = false;
      for (let k = 0; k < P.n && !points; k++) points = P.dot[k] === 1;
      this.near = n > LEAN_SEGMENTS ? null : n > 8000 ? round(6, 1) : n > FAR_SEGMENTS ? round(8, 2) : round(12, 3);
      this.far = n > FAR_SEGMENTS ? prism(points || n <= LEAN_SEGMENTS) : null;
      const g = this.geometry = new T.InstancedBufferGeometry();
      g.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
      g.setAttribute("normal", new T.Float32BufferAttribute(flat, 3));   // the normal is worked out in the shader; three.js wants one, and it says which shape this is
      g.setAttribute("aEnd", new T.Float32BufferAttribute(end, 1));
      g.setIndex(index);
      g.setAttribute("aA", new T.InstancedBufferAttribute(P.A, 3));
      g.setAttribute("aB", new T.InstancedBufferAttribute(P.B, 3));
      g.setAttribute("aDim", new T.InstancedBufferAttribute(P.dim, 4));
      g.setAttribute("aKind", new T.InstancedBufferAttribute(P.kind, 2));
      g.setAttribute("aTube", new T.InstancedBufferAttribute(P.tube, 1));
      g.setAttribute("aDose", new T.InstancedBufferAttribute(P.dose, 1));
      g.instanceCount = 0;
      this._dim = P.dim; this._box = P.sample; this._measure();
      this._use(this.near || this.far);

      const uniforms = this.uniforms = Object.assign({
        uNow: { value: 0 },
        uHot: { value: 0 },                                     // how long (in screen fraction) a just-written piece glows
        uTail: { value: GLOW_WIDTHS },                          // ... and how far behind the focus at most, in widths of the line
        uTrace: { value: 0 },                                   // 1 only in the pass that draws the paths inside the glass
        uWash: { value: 0 },                                    // 0..1: what is not attached drifts away and shrinks
        uDrift: { value: new T.Vector3(0, 0, 0) },
        uBox0: { value: new T.Vector3() }, uBox1: { value: new T.Vector3() },
        uBoxOn: { value: 0 },                                   // 1: nothing is drawn inside the box; 2: only what glows
        uDash: { value: o.dash },
        uPart: { value: 0 },                                    // which tubes a pass draws, for a large job: 0 all; 1 not the see-through ones; 2 only these; 3 only these, without gaps
      }, shared);
      // the vertex shader, shared by the picture and by the shadow
      const head = [
        "attribute vec3 aA; attribute vec3 aB; attribute vec4 aDim; attribute vec2 aKind; attribute float aEnd; attribute float aTube;",
        "uniform float uNow; uniform float uHot; uniform float uTail; uniform float uTrace; uniform vec3 uDevelop; uniform float uWash; uniform vec3 uDrift; uniform highp float uPart;",
        "varying float vWritten; varying float vRate; varying float vAxis; varying float vDeveloped; varying vec2 vKind; varying float vAlong; varying vec3 vPlace; varying float vTube;",
        // (the cut: what a pixel has to know of its tube to work out where the line of sight enters it through the plane)
        "#ifdef PL_CUT",
        "attribute float aDose; flat varying vec3 vCutA; flat varying vec3 vCutB; flat varying vec3 vCutHalf; flat varying vec3 vCutEye; flat varying vec3 vCutSay; centroid varying vec3 cutPlace;",
        "#endif",
        "void main() {",
        "  float lnSpan = max( aDim.w - aDim.z, 1.0e-9 );",
        "  float lnShown = clamp( ( uNow - aDim.z ) / lnSpan, 0.0, 1.0 );            // how much of this segment is written",
        "  float lnOn = step( aDim.z, uNow );                                        // has it begun?",
        "  float lnGone = step( 0.5, aKind.y ) * step( aKind.y, 1.5 ) * uWash * ( 1.0 - uTrace );   // washed away (a trace in the glass stays where it is; 2: not known to be attached, it stays in place)",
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
        // The glow of what was just exposed follows TIME, not the length of the segment: every point
        // of a segment knows the moment the focus passed it (linear along the segment, so what the
        // graphics card interpolates between the two ends is exact) and each pixel works out its age.
        // The glow is over after uHot of screen time, and no farther behind the focus than uTail
        // widths of the line: the bright spot is the focus, not a rod.
        "  float lnRun = distance( aA, aB );",
        "  vWritten = aDim.z + lnSpan * lnShown * ( lnRun > 1.0e-6 ? aEnd : 1.0 );",
        "  vRate = uHot > 0.0 ? lnOn * max( 1.0 / uHot, lnRun / ( lnSpan * uTail * 2.0 * aDim.x ) ) : 0.0;",
        "  vAxis = mix( aA.z, lnHead.z, aEnd );                                      // the height of the path itself: below 0 it runs inside the glass",
        "  vDeveloped = max( uDevelop.x, smoothstep( uDevelop.y - uDevelop.z, uDevelop.y + uDevelop.z, max( lnPlace.z, 0.0 ) ) );   // (an end below the surface, which is not drawn, must not tint the pillar)",
        "  vKind = aKind; vAlong = lnRun * lnShown * aEnd; vPlace = lnPlace; vTube = aTube;",
        "  bool lnClear = aKind.y > 1.5 && uWash > 0.5;                              // developed, and not known to be attached: seen through (see leftOut)",
        "  if ( uPart > 0.5 && ( uPart > 1.5 ) != lnClear ) lnPlace = aA;            // not a tube of this pass: no size, nothing to draw",
        "#ifdef PL_CUT",
        "  cutPlace = lnPlace; vCutA = lnA; vCutB = lnB; vCutHalf = lnHalf; vCutEye = cameraPosition - modelMatrix[ 3 ].xyz; vCutSay = vec3( normal.x, aDose, projectionMatrix[ 3 ][ 2 ] );",
        "#endif",
      ].join("\n");
      const cut = [
        "uniform vec3 uBox0; uniform vec3 uBox1; uniform float uBoxOn; uniform float uDash; uniform float uNow; uniform float uWash; uniform highp float uPart;",
        "varying float vWritten; varying float vRate; varying vec2 vKind; varying float vAlong; varying float vTube;",
      ].join("\n");
      // how hot this pixel still is, 1 to 0 (see vWritten above)
      const heat = "float lnHeat = vRate > 0.0 ? clamp( 1.0 - ( uNow - vWritten ) * vRate, 0.0, 1.0 ) : 0.0;";
      // The cut. The near half of a tube is taken away at the plane. Through the opening one sees its far side from
      // within: such a pixel is drawn where the line of sight crosses the plane, if that place lies inside this tube,
      // and gets the depth of the plane. So every tube shows a flat, closed face, without a surface of its own.
      // (Where two tubes share the place, the stronger dose is in front, by a hair, and the face of the
      // dose field before both. Without that face the cut lies a hair before the tubes, whose sides may touch the
      // plane: no flicker, and no specks.)
      const cutHead = [
        "#ifdef PL_CUT",
        CUT_LOOK,
        "flat varying vec3 vCutA; flat varying vec3 vCutB; flat varying vec3 vCutHalf; flat varying vec3 vCutEye; flat varying vec3 vCutSay; centroid varying vec3 cutPlace;",
        "#endif",
      ].join("\n");
      const cutTube = function (behind) {
        return [
          "vec3 lnAt = vPlace; float cutDose = -1.0;                                  // where this pixel is; the net dose of a cut face there (-1: no cut face)",
          "#ifdef PL_CUT",
          "float cutSlope = fwidth( gl_FragCoord.z ), cutWide = length( fwidth( normalize( vPlace - vCutEye ) ) );      // (the angle that a pixel sees)",
          "gl_FragDepth = gl_FragCoord.z" + (behind ? " + cutSlope + 2.5e-7" : "") + ";",
          "if ( gl_FrontFacing ) { if ( dot( uCut.xyz, cutPlace ) > uCut.w ) discard; }",
          "else {",
          "  vec3 cutD = cutPlace - vCutEye; float cutN = dot( uCut.xyz, cutD ), cutT = cutN == 0.0 ? -1.0 : ( uCut.w - dot( uCut.xyz, vCutEye ) ) / cutN;",
          "  if ( cutN >= 0.0 || cutT <= 0.0 || cutT > 1.0 || ( vKind.x > 0.5 && vKind.x < 1.5 ) ) discard;",
          "  lnAt = vCutEye + cutT * cutD;",
          "  vec3 q = lnAt / vCutHalf, ab = vCutB - vCutA; float aa = dot( ab, ab );",
          "  vec3 r = q - vCutA - clamp( dot( q - vCutA, ab ) / max( aa, 1.0e-9 ), 0.0, 1.0 ) * ab;",
          "  float far = dot( r, r );",
          "  if ( vCutSay.x > 0.5 && aa > 1.0e-9 ) {                                    // the prism: a square",
          "    vec3 t = ab / sqrt( aa ), u = abs( t.z ) < 0.9999 ? normalize( cross( vec3( 0.0, 0.0, 1.0 ), t ) ) : vec3( 1.0, 0.0, 0.0 );",
          "    far = pow( max( max( abs( dot( r, u ) ), abs( dot( r, cross( t, u ) ) ) ), abs( dot( r, t ) ) ) / 0.93, 2.0 );",
          "  }",
          "  // (each face reaches half a pixel over its edge, or two neighbours would leave specks between them)",
          "  if ( far > min( pow( 1.0 + 0.6 * cutWide * cutT * length( cutD ) / min( vCutHalf.x, vCutHalf.z ), 2.0 ), 1.7 ) || lnAt.z < 0.0 ) discard;",
          "  cutDose = 1.0 + max( vCutSay.y - 1.0, 0.0 ) * ( 1.0 - min( far, 1.0 ) );",
          "  gl_FragDepth = gl_FragCoord.z + 0.5 * vCutSay.z * gl_FragCoord.w * ( 1.0 / cutT - 1.0 )" + (behind ? " + 1.2e-5" : " + uCutPush - 1.0e-6 * min( cutDose, 8.0 )") + ";",
          "}",
          "#endif",
        ].join("\n");
      };
      // what is not drawn of a tube (the same in the picture and in the pass for the depth alone)
      const leftOut = [
        "if ( lnAt.z < 0.0 ) discard;                                            // below the surface is glass: nothing hardens there (see the trace below)",
        heat,
        "bool lnInside = uBoxOn > 0.5 && vTube < 0.5 && vKind.y < 1.5 && all( greaterThan( lnAt, uBox0 ) ) && all( lessThan( lnAt, uBox1 ) );   // (a line too thin for the dose field stays a tube: its surface cannot show it)",
        "if ( lnInside && ( uBoxOn < 1.5 || lnHeat < 0.03 ) ) discard;",
        "bool lnMaybe = vKind.y > 1.5 && uWash > 0.5;                              // developed, and not known to be attached: seen through, every second pixel",
        "if ( lnMaybe && uPart < 2.5 && mod( floor( gl_FragCoord.x ) + floor( gl_FragCoord.y ), 2.0 ) > 0.5 ) discard;",
        "float lnUnder = step( 0.5, vKind.x ) * step( vKind.x, 1.5 ), lnOver = step( 1.5, vKind.x );",
        "if ( lnUnder > 0.5 && fract( vAlong / uDash ) > 0.5 ) discard;",
      ].join("\n");
      // the uniforms of a pass that draws only a part of the tubes: its own uPart, everything else shared
      const partOf = function (part) { return Object.assign({}, uniforms, { uPart: { value: part } }); };
      const colours = function (own) {
        const mat = stage.material("polymer").clone();
        mat.onBeforeCompile = function (shader) {
          window.Stage3D.shade(shader);
          Object.assign(shader.uniforms, own);
          shader.vertexShader = shader.vertexShader
            .replace("void main() {", head)
            .replace("#include <beginnormal_vertex>", "vec3 objectNormal = normalize( lnN / lnHalf );")
            .replace("#include <begin_vertex>", "vec3 transformed = lnPlace;");
          shader.fragmentShader = shader.fragmentShader
            .replace("void main() {", FRAGMENT_LOOK + "\n" + cut + "\n" + cutHead + "\nvoid main() {\n" + [
              cutTube(false), leftOut,
              "vec3 lnQ = vPlace * uSpot;",
              "float lnBurn = lnOver * smoothstep( 0.1, 0.55, sin( lnQ.x ) * sin( lnQ.y + 1.7 ) * sin( lnQ.z + 0.6 ) + 0.25 * sin( lnQ.x * 2.3 + lnQ.z ) );",
            ].join("\n"))
            .replace("#include <color_fragment>", "#include <color_fragment>\ndiffuseColor.rgb = mix( mix( uLatent, diffuseColor.rgb, vDeveloped ), uChar, lnOver );")
            .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor = mix( 0.95, roughnessFactor, vDeveloped * ( 1.0 - lnOver ) );")
            .replace("#include <metalnessmap_fragment>", "#include <metalnessmap_fragment>\nmetalnessFactor *= vDeveloped;")
            .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance += ( uGlow * pow( lnHeat, 4.0 ) + vec3( 4.4, 0.28, 0.75 ) * lnHeat * lnHeat * ( 1.0 - lnHeat ) ) + uOver * lnBurn;")
            // latent polymer: a clear body with bright edges, so that it stands out in the clear liquid
            .replace("#include <opaque_fragment>", [
              "outgoingLight = mix( uLatent * ( 0.06 + 1.5 * pow( 1.0 - saturate( abs( dot( normal, normalize( vViewPosition ) ) ) ), 2.0 ) ) + totalDiffuse * 0.42 + totalSpecular * 1.3 + totalEmissiveRadiance, outgoingLight, max( vDeveloped, lnOver ) );",
              "if ( lnUnder > 0.5 ) outgoingLight = uGhost * 0.5 + ( uGlow * pow( lnHeat, 4.0 ) + vec3( 4.4, 0.28, 0.75 ) * lnHeat * lnHeat * ( 1.0 - lnHeat ) );",
              "#ifdef PL_CUT",
              "if ( cutDose > 0.0 ) outgoingLight = mix( cutColour( cutDose ), uChar, 0.75 * lnOver ) * mix( 0.62, 1.0, vDeveloped );",
              "#endif",
              "if ( lnMaybe ) outgoingLight = mix( outgoingLight, uGhost * 0.6, 0.45 );",
              "#include <opaque_fragment>",
            ].join("\n"));
        };
        mat.customProgramCacheKey = function () { return "pl-paths"; };
        return mat;
      };
      const mat = this.material = colours(uniforms);
      // The shadow: the same shape, under the same rules as the picture. Latent lines and ghosts
      // throw none, nor does anything inside the glass. Where the dose surface is drawn (uBoxOn),
      // the surface of what stays throws the shadow: a tube it replaces throws none, so a line that
      // washed away leaves no shadow behind. A tube that is drawn (outside a framed box, or a line too
      // thin for the field) shrinks to nothing when it washes away (lnGone), and its shadow with it.
      const depth = new T.MeshDepthMaterial();
      depth.onBeforeCompile = function (shader) {
        Object.assign(shader.uniforms, uniforms);
        shader.vertexShader = shader.vertexShader.replace("void main() {", head).replace("#include <begin_vertex>", "vec3 transformed = lnPlace;");
        shader.fragmentShader = shader.fragmentShader
          .replace("void main() {", [
            "uniform vec3 uBox0; uniform vec3 uBox1; uniform float uBoxOn; uniform vec4 uCut;",
            "varying float vDeveloped; varying vec2 vKind; varying vec3 vPlace; varying float vTube;",
            "void main() {",
            "#ifdef PL_CUT",
            "if ( dot( uCut.xyz, vPlace ) > uCut.w ) discard;",
            "#endif",
            "if ( vDeveloped < 0.5 || ( vKind.x > 0.5 && vKind.x < 1.5 ) || vKind.y > 1.5 || vPlace.z < 0.0 ) discard;",
            "if ( uBoxOn > 0.5 && vTube < 0.5 && all( greaterThan( vPlace, uBox0 ) ) && all( lessThan( vPlace, uBox1 ) ) ) discard;",
          ].join("\n"));
      };
      depth.customProgramCacheKey = function () { return "pl-paths-depth"; };
      const mesh = this.object = new T.Mesh(g, mat);
      mesh.customDepthMaterial = depth;
      mesh.frustumCulled = false;      // the shader moves the vertices; three.js cannot know where to
      const choose = (renderer, scene, camera) => this._choose(renderer, camera);
      if (this.near && this.far) mesh.onBeforeRender = choose;
      // (Above SHADOW_SEGMENTS tubes they take no shadows from each other: looking the shadow up for every pixel
      // of every tube is more than half of what such a picture costs without a graphics card. The
      // glass and the dose surface still show the shadow.)
      mesh.castShadow = false; mesh.receiveShadow = n <= SHADOW_SEGMENTS;
      mesh.userData.noMirror = n > MIRROR_SEGMENTS;      // several thousand tubes are not drawn once more for the mirror image in the glass
      this._depth = depth;
      // A large job gets a pass for the depth alone before the colours. In a block of hatch lines nearly every tube
      // lies behind another one, and without this pass every pixel of each of them is shaded in full before the
      // depth test throws it away (the shader discards pixels, so the test comes last). The pass leaves out exactly
      // what the picture leaves out, and lies a hair behind it, so that the picture itself always passes the test.
      if (n > FIRST_DEPTH_SEGMENTS) {
        const depthOnly = function (own) {
          const first = new T.MeshBasicMaterial({ colorWrite: false, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 2 });
          first.onBeforeCompile = function (shader) {
            Object.assign(shader.uniforms, own);
            shader.vertexShader = shader.vertexShader.replace("void main() {", head).replace("#include <begin_vertex>", "vec3 transformed = lnPlace;");
            shader.fragmentShader = shader.fragmentShader.replace("void main() {", ["varying vec3 vPlace;", cut, cutHead, "void main() {", cutTube(true), leftOut].join("\n"));
          };
          first.customProgramCacheKey = function () { return "pl-paths-first"; };
          return first;
        };
        const add = (material, order) => {
          const m = new T.Mesh(g, material);
          m.frustumCulled = false; m.renderOrder = order; m.castShadow = false; m.receiveShadow = false;
          m.userData.noMirror = true;
          if (this.near && this.far) m.onBeforeRender = choose;         // (the same view: the same shape in every pass)
          mesh.add(m);
          return m;
        };
        this._first = depthOnly(uniforms);
        add(this._first, -1);
        // Tubes that are not known to be attached are seen through: every second pixel is left out. In a block of
        // them no such pixel ever gets a depth, so every tube behind it would be shaded in full for nothing (seconds
        // for one picture). They get passes of their own, after everything solid: their depth without the gaps, then
        // the colours of the nearest ones with the gaps, through which one sees the solid parts drawn before.
        this._clear = [add(depthOnly(partOf(3)), 1), add(colours(partOf(2)), 2)];
        this._clear[1].receiveShadow = mesh.receiveShadow;
        this._clear.forEach(function (m) { m.visible = false; });
      }
      // The paths inside the glass. There is no resist there, so nothing hardens: they are faint
      // dashes, drawn after the glass and without a depth of their own, so that they are seen
      // through it from above. Only a job that goes into the glass gets this second pass.
      if (o.trace) {
        const trace = this._trace = new T.MeshBasicMaterial({ transparent: true, depthWrite: false });
        trace.onBeforeCompile = function (shader) {
          Object.assign(shader.uniforms, uniforms, { uTrace: { value: 1 } });
          shader.vertexShader = shader.vertexShader.replace("void main() {", head).replace("#include <begin_vertex>", "vec3 transformed = lnPlace;");
          shader.fragmentShader = shader.fragmentShader
            .replace("void main() {", [
              "uniform vec3 uGhost; uniform float uDash; uniform float uNow; uniform vec4 uCut;",
              "varying float vWritten; varying float vRate; varying float vAxis; varying float vAlong; varying vec3 vPlace;",
              "void main() {",
              "#ifdef PL_CUT",
              "if ( dot( uCut.xyz, vPlace ) > uCut.w ) discard;",
              "#endif",
              "if ( vPlace.z >= 0.0 || vAxis >= 0.0 || fract( vAlong / uDash ) > 0.5 ) discard;",
              heat,
            ].join("\n"))
            .replace("#include <color_fragment>", "#include <color_fragment>\ndiffuseColor = vec4( mix( uGhost * 0.7, vec3( 2.6, 0.5, 0.9 ), lnHeat * lnHeat ), 0.42 + 0.58 * lnHeat );");
        };
        trace.customProgramCacheKey = function () { return "pl-paths-trace"; };
        const below = new T.Mesh(g, trace);
        below.frustumCulled = false; below.renderOrder = 30;      // after the clear bodies (10 and up, see the stage)
        mesh.add(below); this.below = below;
      }
      stage.scene.add(mesh);
      stage.invalidate();
    }
    // show the job at screen fraction u; `begun` segments have started by then
    set(u, begun) {
      this.uniforms.uNow.value = u;
      this.geometry.instanceCount = Math.min(this.count, begun);
    }
    // Which of the two shapes of a tube is drawn: one draw range of the geometry, shared by every pass.
    _use(shape) {
      if (this.shape === shape) return;
      this.shape = shape; this.sides = shape.sides; this.rings = shape.rings; this.triangles = shape.triangles;
      this.geometry.setDrawRange(shape.from, shape.count);
    }
    // the width of a tube, on the average of all of them (µm)
    _measure() {
      const D = this._dim, n = this.count;
      let w = 0;
      for (let k = 0; k < n; k++) w += D[4 * k];
      this.wide = n ? 2 * w / n : 0;
    }
    // Before each pass: how many pixels wide is a tube where the job comes nearest to the eye?
    _choose(renderer, camera) {
      const S = this._box, at = this.object.position, eye = camera.position, target = renderer.getRenderTarget();
      const d = Math.hypot((S[0][0] + S[1][0]) / 2 + at.x - eye.x, (S[0][1] + S[1][1]) / 2 + at.y - eye.y, (S[0][2] + S[1][2]) / 2 + at.z - eye.z) -
        Math.hypot(S[1][0] - S[0][0], S[1][1] - S[0][1], S[1][2] - S[0][2]) / 2;
      const height = target ? target.height : renderer.domElement.height;
      const pixels = this.pixels = d > 0 ? this.wide / d * camera.projectionMatrix.elements[5] * height / 2 : Infinity;
      this._use(pixels < TINY_PIXELS ? this.far : this.near);
    }
    // the tubes are drawn or left out, in every pass (the trace inside the glass, a child of its own, stays)
    // (clear: some of them are drawn see-through; a large job draws these in passes of their own)
    show(on, clear) {
      this.material.visible = on;
      if (!this._first) return;
      this._first.visible = on;
      this.uniforms.uPart.value = clear ? 1 : 0;
      this._clear.forEach(function (m) { m.visible = on && clear; });
    }
    // cut open, or whole again: the shaders of every pass
    cut(on) {
      const T = this.stage.THREE, both = [this.material, this._first].concat((this._clear || []).map(function (m) { return m.material; }));
      both.forEach(function (m) {
        if (!m) return;
        m.shadowSide = T.BackSide; m.side = on ? T.DoubleSide : T.FrontSide;
        cutSwitch(m, on);
      });
      cutSwitch(this._depth, on); cutSwitch(this._trace, on);
    }
    fates() { this.geometry.attributes.aKind.needsUpdate = true; }
    look() { this._measure(); this.geometry.attributes.aKind.needsUpdate = true; this.geometry.attributes.aDim.needsUpdate = true; }
    thin() { this.geometry.attributes.aTube.needsUpdate = true; }
    dispose() { this._depth.dispose(); this.stage.remove(this.object); }      // (the stage frees the trace with the object)
  }

  /* ------------------------------------------------------------------- the player --- */

  const DEFAULTS = {
    script: null, files: null, job: null,
    objective: null, resist: null, referencePowerMw: null,
    height: 420,
    controls: ["play", "time", "views"],
    view: null, phase: "write",
    autoplay: true, loop: false, duration: "auto", speed: 1, develop: true,
    box: "auto", maxCells: 1200000,
    halo: true,                    // the dose view also shows a clear shell at half the net dose that hardens
    labels: true, caption: "", openHref: null,
    verdict: "auto",               // the page's result line, repeated under the picture when it would be off screen
    still: "developed",            // what is shown under reduced motion: the finished print
    fine: true,                    // the plane of a cut is worked out once more on a finer grid when it rests
    field: null,                   // a dose field of this very job that the page works out anyway (PrintSim.field, the whole job): shared, not worked out twice
    cut: null,                     // { axis: "x" | "y" | "z", at: µm }: the picture is cut open there (Player.cut)
    tags: null,                    // [{ at: [x, y, z] in µm, text, side: "left" | "right" }]: a few words at places of the finished print, until the visitor takes hold of the picture
    ground: null,                  // the word for what the print stands on, when it is not glass ("mirror"); see _below
  };
  const AXES = ["x", "y", "z"];
  const CUT_REST = 220;          // so long after the last move of the cut (ms) its plane is worked out finely, ...
  const CUT_SLICE = 24;          // ... in slices of so many ms, ...
  const CUT_SAMPLES = 300000;    // ... with at most about so many samples, ...
  const CUT_LONGEST = 12000;     // ... and given up after so many ms of work
  // the net dose at the bright end of the cut face: the first of these that holds nearly all of the print
  const CUT_TOPS = [3, 4, 5, 6, 8, 10, 12, 15, 20, 30, 50, 100];
  // where to cut, as options.cut, player.cut and a link of a page give it: { axis: 0 to 2, at: µm or null }, or null
  function readCut(v, at) {
    if (typeof v === "string") v = { axis: v, at: at };
    if (!v || typeof v !== "object") return null;
    const axis = typeof v.axis === "number" ? v.axis : AXES.indexOf(String(v.axis).toLowerCase());
    if (!(axis === 0 || axis === 1 || axis === 2)) return null;
    return { axis: axis, at: typeof v.at === "number" && isFinite(v.at) ? v.at : null, chosen: null, side: 0 };
  }
  const MODES = ["writing", "dose", "developed"];
  const MODE_NAMES = { writing: "Writing", dose: "Dose", developed: "Developed" };
  const MODE_HINTS = {
    writing: "The path as the focus writes it: every line with the cross-section its dose gives it",
    dose: "The surface inside which the net dose so far reached what hardens the resist",
    developed: "What is left on the glass after development",
  };
  const MODE_OF = { write: "writing", writing: "writing", dose: "dose", developed: "developed", develop: "developed" };
  // the sizes of the scene, as shares of the diagonal of what is written
  const FIT = 1.06;              // the width of the region the camera fits
  const GLASS = 1.09;            // the diameter of the glass disc: its edge lies just inside the picture
  const PUDDLE = 0.99;           // the diameter of the puddle of resist on it
  // said once under every dip-in picture
  const DIP_IN_NOTE = "Dip-in: on the machine this hangs under the glass with the objective below it. Drawn here glass-down, as you look at the sample after development.";
  // how to turn and zoom, on the picture until the visitor first takes hold of it
  // under a picture that is cut open
  const CUT_NOTE = "Cut open: only the picture is cut. The job, its report and its files stay whole. The colour of the cut face shows how strongly each place was written: its net dose, as a multiple of the dose that hardens (1×). Equal steps of colour are equal factors, not equal amounts: the middle of the bar has the number that stands there.";
  const CUT_LINES = " Here each line shows its own dose alone.";
  const CUT_BOXED = " Outside the framed box each line shows its own dose alone.";
  const HINT = "drag to turn · wheel or pinch to zoom · double-click to reset";
  // ... and the same for the keyboard, shown while the picture has the keyboard focus (the keys are those of the stage, and Space of the player)
  const HINT_KEYS = "arrow keys turn · + and − zoom · 0 or Home resets · Space plays and pauses";
  const SLOW_NOTE = "this computer draws too slowly to play this job as a film: it is shown written";
  // what a verdict without the whole-job field rests on, in the words of the status (setOutcome: basis; the
  // keys are those of the verdict of PrintSim.inspect, facts.basis)
  const BASIS = { boxes: "estimated from the size of each line and from fine boxes of the dose field", lines: "read from the size of each line", field: "", none: "" };
  const DEV_SECONDS = 4.2;       // the screen time of the development
  const OPEN_OPACITY = 0.3;     // the hardened surface of a job that the page's report does not judge
  const HOT_SECONDS = 0.3;      // how long freshly exposed resist glows on screen, at most
  const GLOW_WIDTHS = 3;        // ... and how far behind the focus at most: this many widths of the line
  const MIRROR_SEGMENTS = 3000;  // above so many segments the tubes are left out of the mirror image in the glass
  const FAR_SEGMENTS = 2000;     // above so many a tube that is thinner than TINY_PIXELS on the screen is drawn as a prism of 16 triangles (see Paths)
  const TINY_PIXELS = 3;
  const SHADOW_SEGMENTS = 8000;  // above so many the tubes take no shadows from each other, and throw none where pictures are slow
  const LEAN_SEGMENTS = 40000;   // above so many the tubes are prisms without caps and throw no shadow of their own (the dose surface does)
  const FIRST_DEPTH_SEGMENTS = 4000;   // above so many the tubes are drawn once for the depth alone before the colours (see Paths)
  const PUMP_MS = 40;            // one slice of work on the dose field while the picture rests: the page answers in between
  const SLOW_MS = 100;          // a picture that takes longer than this to draw is "slow" (no graphics card, or a very large job)
  // How long this page needs to draw one picture of a player, without the player's own work on the
  // dose field: the mean of the last frames, shared by the players of a page. `slow` has a hold
  // (on above SLOW_MS, off below half of it), so that the picture does not change back and forth.
  const PACE = { ms: 0, slow: false };
  function pace(ms) {
    PACE.ms = PACE.ms > 0 ? 0.7 * PACE.ms + 0.3 * ms : ms;
    if (PACE.ms > SLOW_MS) PACE.slow = true; else if (PACE.ms < SLOW_MS / 2) PACE.slow = false;
  }

  class Player {
    constructor(target, options) {
      addStyle();
      this.options = Object.assign({}, DEFAULTS, options || {});
      this._handlers = {};
      this._loadId = 0; this._disposed = false; this._waiters = [];
      this.stage = null; this.result = null; this.job = null; this.report = []; this.developed = null; this.script = null;
      this.outcome = null; this.problem = null; this.stopped = null; this._built = null;
      this._cut = readCut(this.options.cut);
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
      this.hudPace = el("small", "", this.hud);
      this.hudStop = el("small", "pl-stop", this.hud);
      this.hudKey = el("div", "pl-key", this.hud);
      this.hudHint = el("small", "pl-hint", this.hud);
      // on the picture: zoom buttons, and a small mark that shows how x, y and z of the script lie in it
      const zoom = this.zoom = el("div", "pl-zoom", view);
      zoom.setAttribute("role", "group"); zoom.setAttribute("aria-label", "Zoom the picture");
      this.zoomButtons = [["+", "Zoom in", 1.25], ["−", "Zoom out", 0.8], ["", "Reset the view (also: double-click the picture)", 0]].map((z) => {
        const b = el("button", "", zoom, z[0]);
        b.type = "button"; b.title = z[1]; b.setAttribute("aria-label", z[1].replace(/ \(.*/, ""));
        if (!z[0]) b.innerHTML = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.2 8a4.8 4.8 0 1 0 1.5-3.5M3.2 2.2v2.9h2.9"/></svg>';   // an arrow that turns back
        b.addEventListener("click", () => {
          const st = this.stage;
          if (!st || !st.webgl) return;
          this._touch();
          if (z[2]) st.zoomBy(z[2]); else st.resetView();
        });
        return b;
      });
      const axes = this.axes = document.createElementNS(SVG_NS, "svg");
      axes.setAttribute("class", "pl-axes"); axes.setAttribute("viewBox", "-30 -30 60 60"); axes.setAttribute("aria-hidden", "true"); axes.setAttribute("hidden", "");
      this.axis = ["x", "y", "z"].map(function (name) {
        const g = document.createElementNS(SVG_NS, "g"), line = document.createElementNS(SVG_NS, "line"), text = document.createElementNS(SVG_NS, "text");
        text.textContent = name; g.appendChild(line); g.appendChild(text); axes.appendChild(g);
        return { g: g, line: line, text: text };
      });
      view.appendChild(axes);
      this.mapBox = el("div", "pl-map", view); this.mapBox.hidden = true; this.mapBox.setAttribute("aria-hidden", "true");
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
        label.title = "Playback time. Writing keeps its proportions; jumps with the laser off, stage moves, the interface finder and waiting are shortened, so the middle of the slider need not be the middle of the job clock.";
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
          // "Developed" asks for the result of the job. Pressed while the job is still being written, the
          // writing is taken to its end first. (What would be left had the job stopped earlier is seen by
          // moving the time slider in the Developed view; the status line then says so.)
          on(b, "click", () => {
            if (mode === "developed" && this.mode !== "developed" && this.job && this.u < 1) this.u = 1;
            this.setPhase(mode);
          });
        });
      }
      if (has("cut")) this._cutControls(controls, on);
      if (has("speed")) {
        const label = el("label", "pl-speed", controls);
        el("span", "", label, "Playback");
        const select = this.select = el("select", "", label);
        label.title = "How fast the job is played. The line at the top of the picture says how that compares with the machine.";
        [0.25, 0.5, 1, 2, 4].forEach((v) => { const opt = el("option", "", select, v + "×"); opt.value = v; if (v === this.speed) opt.selected = true; });
        on(select, "change", () => { this.speed = +select.value || 1; if (this.stage) this.stage.invalidate(); });
      }
      if (has("open")) { this.open = el("a", "pl-open", controls, "Open in the print lab"); }
      if (!controls.children.length) controls.hidden = true;
      this.caption = el("p", "pl-caption", root);
      // the space bar plays and pauses while the picture has the focus
      on(canvas, "pointerdown", () => { this._touch(); if (this.stage) this.stage.invalidate(); });
      on(canvas, "wheel", () => this._touch());
      on(canvas, "keydown", (e) => {
        if (e.key === " " || e.key === "k") { e.preventDefault(); if (this.playing) this.pause(); else this.play(); }
      });
      // The hint on the picture names the keys while the picture has the keyboard focus (reached with Tab, or a key
      // pressed in it), and the mouse otherwise. A click into the picture gives it the focus too, but not the
      // keyboard's: :focus-visible tells the two apart (a browser without it gets the keys for every focus).
      const focus = (typed) => {
        let keys = document.activeElement === canvas;
        if (keys && typed !== true) { try { keys = canvas.matches(":focus-visible"); } catch (e) { keys = true; } }
        if (keys !== !!this._keys) { this._keys = keys; this._hint(); }
      };
      on(canvas, "focus", () => focus(false));
      on(canvas, "blur", () => focus(false));
      on(canvas, "keydown", (e) => { if (!e.ctrlKey && !e.metaKey && !e.altKey && e.key !== "Tab" && e.key !== "Shift") focus(true); });
      on(canvas, "pointerdown", () => { if (this._keys) { this._keys = false; this._hint(); } });
      if ("ResizeObserver" in window) {
        this._ro = new ResizeObserver(() => { root.classList.toggle("pl-narrow", view.clientWidth < 520); root.classList.toggle("pl-low", canvas.clientHeight < 260); this._fitVerdict(); });
        this._ro.observe(view); this._ro.observe(box);
      }
      on(window, "resize", () => this._fitVerdict());
      this._watchVerdict();
    }

    // "Cut open": one button; pressed, it opens a line with the direction of the cut and a slider for its place
    _cutControls(controls, on) {
      const button = this.cutButton = el("button", "pl-cutopen", controls, "Cut open");
      button.type = "button"; button.setAttribute("aria-pressed", "false"); button.setAttribute("aria-expanded", "false");
      button.title = "Take away the near half of the picture and look at the cut. Only the picture is cut: the job stays as it is.";
      const row = this.cutRow = el("div", "pl-cut", controls), id = "pl-cut-" + (Player.count = (Player.count || 0) + 1);
      row.id = id; row.hidden = true; button.setAttribute("aria-controls", id);
      const group = el("span", "pl-chips", row);
      group.setAttribute("role", "group"); group.setAttribute("aria-label", "Direction of the cut");
      this.cutAxes = AXES.map((name, i) => {
        const b = el("button", "", group, name);
        b.type = "button"; b.setAttribute("aria-pressed", "false"); b.setAttribute("aria-label", "Cut across " + name);
        b.title = i === 2 ? "A level cut: look down on it from above" : "An upright cut across " + name + ": look along " + name;
        on(b, "click", () => { if (!this._cut || this._cut.axis !== i) this._cutTo({ axis: i, at: null, chosen: null, side: 0 }, "visitor"); });
        return b;
      });
      const label = el("label", "pl-time", row);
      el("span", "pl-sr", label, "Place of the cut");
      const slider = this.cutSlider = el("input", "", label);
      slider.type = "range"; slider.min = "0"; slider.max = "1"; slider.step = "0.01"; slider.value = "0";
      this.cutSays = el("output", "", label, "");
      on(slider, "input", () => { if (this._cut) this._cutMove(+slider.value, "visitor"); });
      on(button, "click", () => { this._cutTo(this._cut ? null : this._cutLast || { axis: this._cutFacing(), at: null, chosen: null, side: 0 }, "visitor"); });
    }

    // the visitor took hold of the picture: the first labels and the hint on it have done their work
    _touch() {
      this._touched = true; this._tagsOff = true;
      this._hint();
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
      this.view.style.setProperty("--pl-under", (show ? line.offsetHeight : 0) + "px");      // the marks on the picture keep above it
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
      this.outcome = null;             // what a page found out about the job before (setOutcome) does not hold for this one
      this._built = null;              // (and one given from now on is kept for the picture that is being made)
      o.field = null;                  // (a field that a page lends belongs to one job)
      if (opts) Object.assign(o, opts);
      if (opts && opts.cut !== undefined) this._cut = readCut(opts.cut);      // (left out: the picture stays cut as it is, also through a new run)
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
        // The machine of the picture is that of its objective, as on the Print lab page (LabLessons.begin):
        // the objective says which way z counts (a script whose InvertZAxis does not fit it is turned by
        // half a turn about y, x and z together, see GWL.run) and how wide the scan field is. So a script reads the same in a
        // picture on a course page and after "Open in the print lab".
        const machine = { configuration: Sim.objectives[objective].immersion === "dip-in" ? "dip-in" : "oil" };
        if (Sim.objectives[objective].field > 0) machine.fieldDiameter = Sim.objectives[objective].field;
        if (o.referencePowerMw > 0) machine.referencePowerMw = o.referencePowerMw;
        result = window.GWL.run(script, { files: o.files || undefined, machine: machine });
      } else if (script && Array.isArray(script.events)) result = script;
      else if (script && Array.isArray(script.segments)) job = script;
      else if (script && (script.result || script.job)) { result = script.result || null; job = script.job || null; }
      this.script = text; this.result = result; this.stopped = null;
      const plan = function () { return Sim.plan(result ? result.events : [], { objective: objective, resist: resist, referencePowerMw: o.referencePowerMw > 0 ? o.referencePowerMw : undefined }); };
      if (result && result.ok === false) {
        const problem = (result.problems || []).filter(function (p) { return p.level === "error"; })[0] || { level: "error", line: null, message: "The script could not be run.", hint: "" };
        // A job that stopped while it ran (an error on a late line) has written what came before:
        // that is drawn, with "the job stops here, line N". Only a script of which nothing was
        // exposed gets the card instead of a picture.
        if (!job && result.stoppedAt) { try { job = plan(); } catch (e) { job = null; } }
        if (job && (job.segments || []).length + (job.dots || []).length > 0) this.stopped = stopOf(result, problem);
        else {
          if (this.stage) { this.stage.dispose(); this.stage = null; }      // no picture beside an error
          this.view.classList.add("pl-blank");                               // (the canvas has lost its context: it must not show as a white panel)
          this.job = null;
          this._problem(problem);
          this._emit("error", problem);
          return this;
        }
        this._emit("error", problem);
      } else if (result && result.stoppedAt) this.stopped = stopOf(result, null);      // a limit of the simulator: a warning, the job so far is kept
      if (!job) job = plan();
      this.job = job;
      this.report = Sim.inspect(job, null);
      await this._build(id);
      if (id !== this._loadId || this._disposed) return this;
      this._emit("ready", this);
      return this;
    }

    // a problem of the script, shown in the stage instead of a picture
    _problem(p) {
      const at = placeOf(p.line, p.file);
      this._card("error", at ? "L" + at.slice(1) : "The script has an error", function (card) {
        el("p", "", card, p.message || "");
        if (p.hint) el("p", "hint", card, p.hint);
      }, p.line && !p.file ? p.line : null);
      this.canvas.setAttribute("aria-label", "The print job has an error" + (at ? " in " + at : "") + ": " + (p.message || ""));
      this._controls(false);
      this.caption.textContent = "";
    }
    /**
     * A problem of a job that is NOT in the picture (the page keeps the last job that ran): a card is
     * laid over the picture, which stays where it is, dimmed. Nothing is given back or emptied, and
     * the controls go on working. { level: "error" | "warning" | "note", line, title, text }; also
     * read when present: file (the included file that the line belongs to), hint (a second paragraph)
     * and code (the text of that line of the script).
     * clearProblem() takes the card away; so does the next load().
     */
    showProblem(problem) {
      const p = problem || {}, level = p.level === "warning" || p.level === "note" ? p.level : "error";
      const text = p.text || p.message || "", shown = !!(this.job && this.stage && this.stage.webgl);
      this._card(level, p.title || (p.line ? "L" + placeOf(p.line, p.file).slice(1) : level === "error" ? "The script has an error" : "About this job"), function (card) {
        if (text) el("p", "", card, text);
        if (p.hint) el("p", "hint", card, p.hint);
        if (typeof p.code === "string" && p.code) { const code = el("code", "", card); if (p.line) el("b", "", code, String(p.line)); code.appendChild(document.createTextNode(p.code)); }
        if (shown) el("p", "hint", card, "The picture behind this note shows the last job that ran.");
      }, null);
      this.msg.classList.add("pl-over");
      this.root.classList.add("pl-dim");
      this.problem = { level: level, line: p.line || null, title: p.title || "", text: text };
      // The film of the last job does not go on under the card: it stops where it is (a development
      // that was running is shown finished), Play reads "Play", and the status line says whose
      // picture this is. Play, the slider and the views go on working for a visitor who wants them.
      if (this.stage && this.stage.playing) this.stage.pause();
      if (this.mode === "developed" && this.dev < 1) this.dev = 1;
      this._hold = 0;
      this._key = "";
      if (shown) { this._apply(0); this._kick(); }
      return this;
    }
    clearProblem() {
      if (!this.problem) return this;
      this.problem = null;
      this.msg.hidden = true; this.msg.textContent = "";
      this.msg.classList.remove("pl-over"); this.root.classList.remove("pl-dim");
      this._key = "";
      if (this.job && this.P && this.stage && this.stage.webgl) this._apply(0);      // (the status loses its "last job that ran")
      return this;
    }
    _card(level, title, fill, line) {
      this.msg.classList.remove("pl-over"); this.root.classList.remove("pl-dim"); this.problem = null;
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
      [this.button, this.slider, this.select, this.cutButton, this.cutSlider].concat(this.zoomButtons, this.cutAxes || []).forEach(function (c) { if (c) c.disabled = !on; });
      MODES.forEach((m) => { if (this.chips[m]) this.chips[m].disabled = !on || (m === "dose" && !this.field); });
    }

    // keep: another job follows on the same canvas. The stage then stays, emptied (stage.reset):
    // making a new one means a new WebGL context and compiling every shader again, which blocks
    // the page for a second or more after every step of a slider.
    _teardown(keep) {
      clearTimeout(this._timer); this._timer = 0;
      clearTimeout(this._fineTimer); this._fineSeq = (this._fineSeq || 0) + 1;
      const stage = this.stage;
      if (stage && stage.goal) this._view0 = { azimuth: stage.goal.azimuth, elevation: stage.goal.elevation };
      if (stage && keep && stage.webgl) {
        this.paths = null;            // the stage frees it with everything else, after its next picture
        stage.reset({});
      } else {
        if (this.paths) { this.paths.dispose(); this.paths = null; }
        if (stage) { stage.dispose(); this.stage = null; }
      }
      this.field = null; this.iso = null; this.isoWashed = null; this.isoOver = null; this.halo = null; this.frame = null; this.developed = null;
      if (this.face) { this.face.free(); this.face = null; }
      this._shown = null; this.washedMat = null; this.haloMat = null; this._cutDepth = null; this._cutTopOf = "";
      this._isoShows = ""; this.cutFine = null;                                // (nothing of the job before is shown as this one's)
      this.job = null; this.P = null; this.map = null; this.report = [];
      this.substrate = null; this.slab = null; this.glassLabel = null; this.mapRuns = null;
      this.mapBox.hidden = true; this.axes.setAttribute("hidden", "");
      this.msg.hidden = true; this.msg.textContent = "";
      this.msg.classList.remove("pl-over"); this.root.classList.remove("pl-dim"); this.problem = null;
      this.hudClock.textContent = ""; this.hudSmall.textContent = ""; this.hudPace.textContent = ""; this.hudStop.textContent = ""; this.hudKey.textContent = ""; this.hudHint.textContent = "";
      this._settle();
    }

    /* ---- the scene ---- */
    async _build(id) {
      const o = this.options, job = this.job, Sim = window.PrintSim, S3 = window.Stage3D;
      const objective = Sim.objectives[this.objective] || job.model.objective, flip = objective.immersion === "dip-in";
      const P = this.P = prepare(job, this.result ? this.result.events : null);
      // `flip` says "this is a dip-in configuration", nothing more. Every configuration is drawn
      // glass-down, z up, in the right-handed frame of the script (PrintLab.player.GLASS_DOWN): on
      // the machine a dip-in sample hangs under the glass, here it is shown as it is looked at after
      // development. What differs in the picture is where the light comes from: for dip-in from
      // above, through the resist.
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
      // The subject fills the picture: the region is what is written, with a narrow margin. The glass
      // is drawn as a slab just larger than that (see below), so that its edge is in the picture too.
      const d = Math.max(Math.hypot(ex, ey), 1.1 * top, 6 * job.optics.w0);
      const H = this.H = Math.max(1.3 * top + 2 * job.optics.zR, 0.11 * d);  // how deep the liquid is drawn
      const centre = [(L[0][0] + L[1][0]) / 2, (L[0][1] + L[1][1]) / 2];
      // A job that goes into the glass: the picture takes in that depth too (up to the width of
      // the picture), so that the focus stays in view where nothing hardens.
      const below = this.below = P.deep > 0 ? Math.min(1.08 * P.deep, d) : 0;
      // (upwards: a little room above the part, where the lines of the clock stand; downwards: the
      // top of the glass slab, or as deep as the job goes into it)
      // (a picture that opens cut has the key of the cut face up there too)
      const above = !this._cut ? 1.13 : this.view.clientWidth < 520 ? 1.36 : 1.2;
      const room = Math.max(above * top, 0.12 * d), lo = below + 0.06 * room, fitH = room + lo, fitZ = fitH / 2 - lo;
      const fit = this.fit = { size: [FIT * d, fitH], target: [centre[0], centre[1], fitZ] };
      // the whole sample, where it lies when the job has ended (it differs when the stage moved)
      const S = P.sample, n = P.n, endO = n ? [P.org[2 * n - 2], P.org[2 * n - 1]] : [0, 0];
      const sd = Math.max(Math.hypot(S[1][0] - S[0][0] + 2 * mxy, S[1][1] - S[0][1] + 2 * mxy), d);
      this.fitAll = wide ? fit : { size: [sd, fitH], target: [(S[0][0] + S[1][0]) / 2 - endO[0], (S[0][1] + S[1][1]) / 2 - endO[1], fitZ] };
      this.D = o.duration > 0 ? +o.duration : clamp(2.6 + 1.15 * Math.sqrt((job.timeline || []).filter(function (e) { return e.kind === "write"; }).length), 4, 14);
      const map = this.map = timeMap(job, this.D);
      for (let k = 0; k < n; k++) { P.dim[4 * k + 2] = map.uOf(P.t0[k]); P.dim[4 * k + 3] = map.uOf(P.t1[k]); }
      this._glides();

      const still = this.reduced, startDeveloped = this.mode === "developed";
      this.u = still || startDeveloped ? 1 : 0;
      this.dev = startDeveloped && (still || !o.autoplay) ? 1 : 0;
      // The first view is always from above the glass. (A page written for the hanging dip-in
      // picture of earlier versions may still ask for a negative elevation: it gets the same angle
      // from above.)
      const view = Object.assign({}, this._view0 || {}, o.view || {});
      if (o.view && o.view.elevation < 0) view.elevation = -o.view.elevation;
      const setting = {
        size: (o.view && o.view.size) || fit.size, target: (o.view && o.view.target) || fit.target,
        azimuth: view.azimuth !== undefined ? view.azimuth : 34, elevation: view.elevation !== undefined ? view.elevation : 19,
        zoom: (o.view && o.view.zoom) || 1, fill: false,
        orbit: true, light: {},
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
      this.view.classList.remove("pl-blank");
      this._hold = 0; this._after = 0; this._power = 0; this._key = ""; this._line = null; this._sent = "";
      this._clock = null; this._paceSaid = null; this._smallSet = false;      // the words on the picture are written anew for this job
      this._isoStale = true; this._isoAt = 0; this._isoCost = 0; this._devAt = NaN; this._devReady = false; this._lastFrame = 0;
      this._chain = false; this._workMs = 0; this._drawMs = PACE.ms; this._shows = ""; this._redrawn = 0; this._share = -1; this._tooSlow = false; this._plain = false; stage.drawMs = stage.drawMsBefore = 0;
      this._caption();
      if (!stage.webgl) { this._static(); return; }

      // ---- the sample: glass, liquid resist, and what is written
      const T = stage.THREE;
      // The glass is a slab one can see, at the bottom of every picture: a disc cut out of the cover
      // slip (which is centimetres wide), just larger than the job, with its edge in view and the
      // word "glass" on it. Its wall fades downwards: the real glass is far thicker than drawn. A job
      // that goes into the glass gets a slab deep enough to hold it. The puddle of resist on it is
      // cut the same way (a real drop is millimetres across and high). Where the stage moves, the
      // disc covers every place it visits. The mirror image in the glass is kept faint.
      const ob = P.origins, travel = Math.hypot(ob[1][0] - ob[0][0], ob[1][1] - ob[0][1]);
      const sc = this.sampleCentre = [centre[0] + (ob[0][0] + ob[1][0]) / 2, centre[1] + (ob[0][1] + ob[1][1]) / 2];
      const slab = this.slab = { r: (GLASS * d + travel) / 2, thick: Math.max(d / 9, 1.15 * below) };
      this.substrate = stage.substrate({ shape: "disc", size: 2 * slab.r, thickness: slab.thick, material: "glass", soft: false, mirror: PACE.slow ? 0 : 0.4, grid: nice(d / 5.5), center: sc });
      this.liquid = stage.resist({ shape: "disc", size: PUDDLE * d + travel, height: H, center: sc });
      // The light cone, with the real half angle. Oil immersion: from below, through the glass.
      // Dip-in: from above, through the resist (on the machine the objective is below the hanging
      // sample; the picture is that scene turned over). It is faint and fades within about two
      // heights of the part, so that it does not cover what is written.
      const op = job.optics, reach = this.reach = clamp(2 * top, 0.25 * d, 0.85 * d);
      this.laser = stage.laser({ na: op.na, n: op.n, from: flip ? "above" : "below", voxel: [P.maxW, P.maxH], length: reach, fade: 0.4, falloff: 1.4, beam: 1.2 });
      this.laser.show(false);
      const shared = this.shared = sharedUniforms(stage, 2 * Math.PI / (0.55 * Math.max(P.maxW, 0.5 * op.w0)));
      shared.uDevelop.value.z = 0.2 * P.maxH;
      this.paths = new Paths(stage, P, shared, { dash: Math.max(0.03 * d, 5 * P.ghost[0]), trace: P.deep > 0 });
      this.paths.uniforms.uDrift.value.set(0.16 * d, 0.1 * d, 0.22 * d);

      // ---- the region of the dose field
      this._region();
      this._fates();                 // (a page may have given its result for this job already: setOutcome)
      this._cutStart();
      // ---- the ring of the interface finder
      this.ring = new T.Mesh(new T.RingGeometry(0.84, 1, 72), new T.MeshBasicMaterial({ color: new T.Color(S3.look.glow).multiplyScalar(2.4), transparent: true, opacity: 0, depthWrite: false, side: T.DoubleSide }));
      this.ring.visible = false; this.ring.renderOrder = 40;
      stage.scene.add(this.ring);

      // ---- the word "glass" on the edge of the slab, in every view, and the x/y/z mark (see _marks)
      this.glassLabel = stage.label([sc[0], sc[1] - slab.r, -0.3 * slab.thick], String(o.ground || "glass"), { leader: [-18, -10] });
      this._markAt = null; this._axesAt = ""; this._next = 0;
      stage.onDraw(() => { this._marks(); this._cutSide(); this._cutNearer(); });
      // ---- labels with leaders, for the first seconds
      this.labels = [];
      if (o.labels !== false && !still && this.u === 0 && n) {
        const r = d / 2, f0 = [P.A[0] - P.org[0], P.A[1] - P.org[1], P.A[2]];   // where the focus starts
        this.labels.push(stage.label([centre[0] + 0.5 * r, centre[1] + 0.2 * r, H], "liquid photoresist", { leader: [30, -26], minWidth: 420 }));
        const cone = document.createElement("span");
        cone.innerHTML = "light cone of the objective<small></small>";
        cone.lastChild.textContent = objective.name.replace(/,.*/, "") + ": half angle " + Math.round(op.halfAngle) + "°, from " + (flip ? "above" : "below, through the glass");
        // (on the cone, and far enough above or below a flat job not to lie over its lines)
        const off = Math.max(0.3 * reach, 0.2 * d);
        this.labels.push(stage.label([f0[0] + 0.12 * reach, f0[1], f0[2] + (flip ? off : -off)], cone, { leader: flip ? [44, -22] : [44, 22], minWidth: 560 }));
      }
      // New labels are not in the picture yet: the first picture of this job (_apply) shows them when
      // the writing starts, and only then. (What the labels of the job before were is forgotten:
      // remembered, labels made for a job that is shown at its end would stay on for good.)
      this.labels.forEach(function (l) { l.show(false); });
      this._labelsOn = false;
      // ---- the words that a page puts to places of the finished print (options.tags)
      this.tags = (Array.isArray(o.tags) ? o.tags : []).slice(0, 4).filter(function (t) { return t && Array.isArray(t.at) && t.at.length === 3 && t.at.every(isFinite) && t.text; }).map(function (t) {
        return stage.label([t.at[0] - endO[0], t.at[1] - endO[1], t.at[2]], String(t.text), { leader: t.side === "left" ? [-34, -24] : [34, -24], minWidth: 420 });
      });
      this.tags.forEach(function (l) { l.show(false); });
      this._tagsOn = false; this._tagsOff = false;
      this._map(P.moves && !wide);
      this._hint();
      this._key2();
      this._controls(true);
      this._chips();
      if (this.open) this.open.href = PrintLab.link(o.openHref || (SELF ? new URL("../../lab/index.html", SELF).href : "#"), { script: this.script, objective: this.objective, resist: this.resist });
      stage.onFrame((t, dt) => this._frame(dt));
      this._built = this.job;
      // the word "glass" gets its place before the first picture: moved after it, it would cost a second one
      try {
        const w = this.canvas.clientWidth, h = this.canvas.clientHeight;
        if (w && h && stage._aim) { stage._aim(w, h); stage.camera.updateMatrixWorld(); this._marks(); }
      } catch (e) { /* (then it is placed after the picture, as always) */ }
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

    // After every picture: the word "glass" keeps to the edge of the slab that faces the visitor (a
    // little to the left, however the scene is turned and wherever the stage has moved it), and the
    // small mark at the bottom right shows how x, y and z of the script lie in the picture: z is the
    // height above the glass. For a script whose axes are turned (InvertZAxis does not fit the objective)
    // two of the three arms are named "−x" and "−z", because its x and z count the other way: a right-handed
    // frame too, nothing is mirrored (see _caption, which names them).
    _marks() {
      const st = this.stage, slab = this.slab;
      if (!st || !st.webgl || !slab || !this.substrate) return;
      if (this.glassLabel) {
        // on the wall of the slab; when that is outside the picture (the stage carried the sample far,
        // or the visitor zoomed in), on the glass surface near the edge of what is in view
        const a = (st.view.azimuth - 62) * Math.PI / 180, sin = Math.sin(a), cos = Math.cos(a), p = this.substrate.object.position;
        let q = [p.x + slab.r * sin, p.y - slab.r * cos, -0.3 * slab.thick];
        if (!st.project(q).visible) {
          const t = st.view.target, r = 0.8 * st.region.r / (st.view.zoom || 1);
          q = [t.x + r * sin, t.y - r * cos, 0];
          const off = Math.hypot(q[0] - p.x, q[1] - p.y);
          if (off > 0.96 * slab.r) { q[0] = p.x + (q[0] - p.x) * 0.96 * slab.r / off; q[1] = p.y + (q[1] - p.y) * 0.96 * slab.r / off; }
        }
        const was = this._markAt;
        if (!was || Math.abs(q[0] - was[0]) + Math.abs(q[1] - was[1]) + Math.abs(q[2] - was[2]) > 2e-3 * slab.r) { this._markAt = q; this.glassLabel.moveTo(q); }
      }
      const m = st.camera.matrixWorld.elements, key = [m[0], m[1], m[2], m[4], m[5], m[6]].map(function (v) { return v.toFixed(3); }).join(",");
      if (key === this._axesAt) return;
      this._axesAt = key;
      const arm = 19;
      // right, up and towards-the-eye of the camera are the first three columns of its matrix
      const list = this.axis.map(function (a, i) { return { a: a, x: m[i] * arm, y: -m[4 + i] * arm, near: m[8 + i] }; });
      list.slice().sort(function (p1, p2) { return p1.near - p2.near; }).forEach((q) => {
        const len = Math.hypot(q.x, q.y) || 1, push = 8 / len;
        q.a.line.setAttribute("x2", q.x.toFixed(1)); q.a.line.setAttribute("y2", q.y.toFixed(1));
        q.a.text.setAttribute("x", (q.x * (1 + push)).toFixed(1)); q.a.text.setAttribute("y", (q.y * (1 + push)).toFixed(1));
        q.a.g.setAttribute("class", q.near < -0.05 ? "back" : "");
        this.axes.appendChild(q.a.g);                  // the axis nearest to the eye is drawn last
      });
      if (this.axes.hasAttribute("hidden")) this.axes.removeAttribute("hidden");
    }

    // A map of the whole sample, seen from above, for a job whose picture stays with the beam while
    // the stage carries the sample far away: where the parts lie, which are written, where the beam is.
    _map(on) {
      const P = this.P, box = this.mapBox;
      box.textContent = ""; box.hidden = true; this.mapRuns = null;
      if (!on || !P.n) return;
      const runs = [];
      for (let k = 0; k < P.n; k++) {
        let r = runs[runs.length - 1];
        if (!r || P.org[2 * k] !== r.o[0] || P.org[2 * k + 1] !== r.o[1]) { r = { k0: k, o: [P.org[2 * k], P.org[2 * k + 1]], b: [Infinity, Infinity, -Infinity, -Infinity] }; runs.push(r); }
        r.b[0] = Math.min(r.b[0], P.A[3 * k], P.B[3 * k]); r.b[1] = Math.min(r.b[1], P.A[3 * k + 1], P.B[3 * k + 1]);
        r.b[2] = Math.max(r.b[2], P.A[3 * k], P.B[3 * k]); r.b[3] = Math.max(r.b[3], P.A[3 * k + 1], P.B[3 * k + 1]);
      }
      if (runs.length < 2 || runs.length > 400) return;
      const S = P.sample, w = S[1][0] - S[0][0], h = S[1][1] - S[0][1], pad = 0.06 * Math.max(w, h), min = 0.035 * Math.max(w, h);
      const W = 112, Hpx = Math.round(clamp(W * (h + 2 * pad) / (w + 2 * pad), 30, 84));
      const svg = document.createElementNS(SVG_NS, "svg");
      svg.setAttribute("width", W); svg.setAttribute("height", Hpx); svg.setAttribute("preserveAspectRatio", "xMidYMid meet");
      // (y of the sample points up, y of the page down: the map is drawn with -y)
      svg.setAttribute("viewBox", [S[0][0] - pad, -(S[1][1] + pad), w + 2 * pad, h + 2 * pad].join(" "));
      runs.forEach(function (r) {
        const rw = Math.max(min, r.b[2] - r.b[0]), rh = Math.max(min, r.b[3] - r.b[1]), cx = (r.b[0] + r.b[2]) / 2, cy = (r.b[1] + r.b[3]) / 2;
        const rect = r.rect = document.createElementNS(SVG_NS, "rect");
        rect.setAttribute("x", cx - rw / 2); rect.setAttribute("y", -(cy + rh / 2)); rect.setAttribute("width", rw); rect.setAttribute("height", rh);
        r.c = [cx, cy];
        svg.appendChild(rect);
      });
      const dot = this.mapDot = document.createElementNS(SVG_NS, "circle");
      dot.setAttribute("r", 0.07 * Math.max(w, h));              // a ring around the place under the beam
      svg.appendChild(dot);
      box.appendChild(svg);
      el("div", "", box, "the whole sample from above; ring: the beam");
      this.mapRuns = runs; this.mapK = runs.map(function (r) { return r.k0; }); this._mapAt = "";
      box.hidden = false;
    }
    // the map at this moment: `begun` exposures have started, the stage stands at o
    _mapNow(begun, o, developed) {
      const runs = this.mapRuns;
      if (!runs) return;
      if (this.mapBox.hidden !== developed) this.mapBox.hidden = developed;      // the Developed view shows the whole sample itself
      const now = Math.max(0, upper(this.mapK, begun - 1) - 1), at = now + "|" + (begun > 0) + "|" + o[0].toFixed(2) + "|" + o[1].toFixed(2);
      if (developed || at === this._mapAt) return;
      this._mapAt = at;
      runs.forEach(function (r, i) { const c = i < now ? "done" : i === now && begun > 0 ? "now" : ""; if (r.rect.getAttribute("class") !== c) r.rect.setAttribute("class", c); });
      // the beam stands still in the picture; on the sample it is where the stage has carried it
      const lab = this.P.lab;
      this.mapDot.setAttribute("cx", (lab[0][0] + lab[1][0]) / 2 + o[0]); this.mapDot.setAttribute("cy", -((lab[0][1] + lab[1][1]) / 2 + o[1]));
    }

    // The region in which the real dose is computed and drawn as a surface: the whole job when the
    // grid can follow its lines, otherwise a box of a few micrometres around one place (the detail view).
    //
    // What the cells must follow is the thinnest line that hardens, but never less than half of w0: a
    // line just above the threshold is as thin as one likes, so no grid could follow it, and one such
    // line must not decide that a small job is "too large". A line thinner than two cells is drawn
    // as a tube over the surface instead (P.tube), so that it does not vanish.
    //
    // The budget: 400 000 samples where they are enough (the field is then the one of earlier
    // versions, and of the course pages that work out their own numbers with it), otherwise
    // options.maxCells (1.2 million), with at most 400 samples a side.
    _region() {
      const o = this.options, job = this.job, P = this.P, Sim = window.PrintSim, T = this.stage.THREE;
      this.field = null; this.subBox = false; this._whole = false; this._thinFate = null;
      this._found = null; this._unknown = 0; this._unknownOf = [0, 0]; this._gone = 0; this._goneOf = [0, 0]; this._counted = "0,0,0,0"; this._mergedSaid = 0; this._tallSaid = 0;
      this._lookOf = null; this._lookTall = null; this._lookStay = 0; P.merged = null; P.mergedLoose = null; P.mergedCount = 0; P.tall = null; P.tallCount = 0; P.fills = null;
      if (o.box === false || !P.n) return;
      const large = clamp(+o.maxCells || 1200000, 8000, 2500000), small = Math.min(large, 400000);
      const w0 = job.optics.w0, fine = this.fine = Math.max(P.thin || 0.6 * w0, 0.5 * w0);
      const coarse = function (g) { return Math.max(g.cell[0], g.cell[1]) > fine / 2; };
      let f = Array.isArray(o.box) ? null : this._lent(o.field);
      this._borrowed = !!f && !coarse(f);
      if (this._borrowed) { /* the page's own field: the same samples, added up once */ }
      else if (Array.isArray(o.box)) f = Sim.field(job, { box: o.box, maxCells: large, maxSide: 400 });
      else {
        f = Sim.field(job, { box: job.fieldBox, maxCells: small, maxSide: 400 });
        if (coarse(f) && large > small) f = Sim.field(job, { box: job.fieldBox, maxCells: large, maxSide: 400 });
        if (coarse(f)) {
          // cells of less than half the finest line: how large may the box be?
          const c = fine / 2.4, full = job.fieldBox, cells = Math.min(large, 300000);
          const zr = Math.min(full[1][2] - full[0][2], 60 * 1.5 * c);
          const nz = Math.max(8, Math.ceil(zr / (1.5 * c)) + 1), nxy = Math.min(400, Math.floor(Math.sqrt(cells / nz)));
          const side = c * (nxy - 1);
          // where most of the writing is, among the lowest (not on a label beside the structure: see densest)
          const at = densest(P, full, side, full[0][2] + zr);
          const sx = Math.min(side, full[1][0] - full[0][0]), sy = Math.min(side, full[1][1] - full[0][1]);
          const x0 = clamp(at[0] - sx / 2, full[0][0], full[1][0] - sx), y0 = clamp(at[1] - sy / 2, full[0][1], full[1][1] - sy);
          const sub = [[x0, y0, full[0][2]], [x0 + sx, y0 + sy, full[0][2] + zr]];
          f = Sim.field(job, { box: sub, maxCells: cells, maxSide: 400 });
          this.subBox = true;
        }
      }
      if (Array.isArray(o.box)) {
        const fb = job.fieldBox, b = f.box;
        this.subBox = b[0][0] > fb[0][0] + 1e-6 || b[0][1] > fb[0][1] + 1e-6 || b[1][0] < fb[1][0] - 1e-6 || b[1][1] < fb[1][1] - 1e-6 || b[1][2] < fb[1][2] - 1e-6;
      }
      this.field = f;
      // Lines thinner than two cells: the surface cannot show them (a row of single samples, or none),
      // so their tubes are drawn over it in the Dose and Developed views.
      const cell = Math.max(f.cell[0], f.cell[1]);
      let tubes = 0;
      for (let k = 0; k < P.n; k++) {
        const thin = P.kind[2 * k] !== 1 && !P.glass[k] && P.vox[2 * k] < 2 * cell ? 1 : 0;
        P.tube[k] = thin; tubes += thin;
      }
      P.tubes = tubes;
      this.paths.thin();
      const b = f.box, u = this.paths.uniforms, S = P.sample;
      // does the box of the field hold every tube? (below the surface nothing is drawn anyway)
      this._whole = !this.subBox && S[0][0] >= b[0][0] && S[0][1] >= b[0][1] && S[1][0] <= b[1][0] && S[1][1] <= b[1][1] && S[1][2] <= b[1][2] && (b[0][2] <= 1e-9 || S[0][2] >= b[0][2]);
      u.uBox0.value.set(b[0][0], b[0][1], b[0][2]);
      u.uBox1.value.set(b[1][0], b[1][1], b[1][2]);
      if (this.subBox) {
        // the frame of the box: twelve thin edges
        const c = [0, 1, 2, 3, 4, 5, 6, 7].map(function (i) { return new T.Vector3(b[i & 1][0], b[(i >> 1) & 1][1], b[(i >> 2) & 1][2]); });
        const pts = [];
        [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]].forEach(function (e) { pts.push(c[e[0]], c[e[1]]); });
        this.frame = new T.LineSegments(new T.BufferGeometry().setFromPoints(pts), new T.LineBasicMaterial({ color: new T.Color(window.Stage3D.look.accent), transparent: true, opacity: 0.32, depthWrite: false }));
        this.frame.renderOrder = 41;
        this.frame.userData.noMirror = true;                     // a wire frame has no mirror image in the glass
        this.stage.scene.add(this.frame);
      }
      this.solid = solidMaterial(this.stage, this.shared);
    }

    /**
     * What the page's own study of this job found: the one truth for the report, the numbers and the
     * picture (PLAYER.md, "One result for page and picture"). One shape, whether the page's dose field
     * follows the lines (resolved: true) or not:
     *   player.setOutcome({ job, resolved, verdict, basis, fates, dotFates, fills, keptVolume, estimate,
     *                       washedVolume, washedParts, partsCounted, keptAt })
     * Every field but keptAt is one of the facts of the verdict item, handed on as it is: the player decides
     * nothing for itself that the report has decided.
     *   verdict  "stands", "part", "nothing" or "unknown": the short verdict of the page's print report
     *            (facts.verdict of the verdict item of PrintSim.inspect). The status is worded from it:
     *            "the print stands", "the print stands in part", "nothing stays on the glass", "not judged".
     *            Beside "nothing" the status counts no loose part and gives no volume; beside "unknown" it gives
     *            no volume and says of no line that it washes away, and what hardened is drawn see-through.
     *   basis    what the verdict rests on, for the brackets after it where the field cannot follow the lines:
     *            "boxes" or "lines" (facts.basis), or a few words of the page's own;
     *   fates    the verdict line by line, as the report hands it out (facts.fates): a Uint8Array with one
     *            entry per job.segments, 1 this line segment stays, 0 it is not there after development (it
     *            washes away, or it never hardened), 2 it is not known to be attached (drawn see-through, with a
     *            key). dotFates: the same per job.dots.
     *   keptVolume, washedVolume (µm³), washedParts: the whole job after development, as the report counts
     *            them. keptVolume is null where the report can give no figure; estimate: true says that it is
     *            one, and the status then prints it as the report does ("about", two figures). partsCounted:
     *            false where the report does not count loose parts: the status then names none.
     *   resolved false when the page's dose field cannot follow the lines (its numbers are estimates then);
     *   keptAt(x, y, z)  true where the page's development keeps polymer (sample coordinates in µm), or null;
     *   fills    [{ flags, hatch, layer, closes, joins, attached }]: the hatched fills the report looked at. flags
     *            is a Uint8Array per job.segments (1: a line of this fill), hatch and layer its distances in µm.
     *            Where closes is true its lines harden together and are drawn as one body, also when each of them
     *            is below the threshold alone. Where it is false they are drawn as the separate lines they are,
     *            each as tall as the layer distance when joins is true (the layers join, the lines do not); where
     *            it is null (not looked at) as separate lines, and nothing is said about them. attached: false
     *            marks a fill that is not known to be attached. Without fills the player says nothing either.
     * Also read when present: overVolume (µm³ damaged by over-exposure), job (the plan the outcome is
     * for: it is then ignored for any other job), pending: true (the page is still working: the
     * status says so until the next call).
     * Without a verdict the status prints the numbers alone, as before.
     * Call it after load() of that job (it need not have finished). setOutcome(null) returns to the
     * player's own numbers. Without a call the player behaves as on a page that only embeds it.
     */
    setOutcome(outcome) {
      this.outcome = outcome && typeof outcome === "object" ? outcome : null;
      this._outSeq = (this._outSeq || 0) + 1;
      if (!this.job || this._built !== this.job || !this.P || !this.stage || !this.stage.webgl || !this.paths) return this;      // kept for the job that is being loaded (see _build)
      this._fates();
      this._caption(); this._key2();
      this._key = "";
      // what stays is worked out again: the box "rescues" by the page's result, and the parts follow it
      if (this.field) { this._devAt = NaN; this._devReady = false; }
      this._apply(0);                // (the status must not go on saying the sentence of before)
      this._kick();
      return this;
    }
    // the outcome, when it is one for the job in the picture
    _outcome() {
      const o = this.outcome;
      return o && this.job && (!o.job || o.job === this.job) ? o : null;
    }
    // The verdict of the page's report line by line (outcome.fates, in the coding of PrintSim.inspect: 1 this line
    // segment stays, 0 it washes away, 2 not known), for a job its dose field follows and for one it cannot follow
    // alike; outcome.dotFates the same for the point exposures. null: the page gave no such list for this job.
    _list() {
      const o = this._outcome(), job = this.job;
      if (!o || o.pending || !job) return null;
      const seg = o.fates && o.fates.length === job.segments.length ? o.fates : null;
      const dot = o.dotFates && o.dotFates.length === job.dots.length && job.dots.length ? o.dotFates : null;
      return seg || dot ? { seg: seg, dot: dot } : null;
    }
    // does the page's report say that nothing of this job stays? (its verdict; or, without one, the number of a field that follows the lines)
    _none() {
      const o = this._outcome();
      return !!o && !o.pending && (o.verdict === "nothing" || (o.resolved !== false && o.keptVolume === 0 && typeof o.verdict !== "string"));
    }
    // does the page's report say that it cannot judge this job? ("unknown"; "none": nothing was simulated.) What
    // hardened is then drawn see-through, and nothing is said to stay or to wash away.
    _open() {
      const o = this._outcome();
      return !!o && !o.pending && (o.verdict === "unknown" || o.verdict === "none");
    }
    // does the page's result say what becomes of the lines?
    _told() {
      const o = this._outcome();
      if (!o || o.pending) return false;
      return !!this._list() || this._none() || this._open() || (o.resolved !== false && typeof o.keptAt === "function");
    }
    // The lines of a hatched fill, as the page's report found it (outcome.fills). Where the fill closes
    // (closes: true) its lines harden together: P.merged holds for each of them the half width and half
    // height it is drawn with outside the Writing view, the hatch distance and the layer distance (and a
    // tenth), so that the lines touch as they do in the print. Where it does not close the lines stay the
    // separate lines they are; when the layers join (joins: true) each is drawn as tall as the layer
    // distance (P.tall), because polymer reaches from layer to layer there. Where nobody looked (closes:
    // null, or no list) they are separate lines and nothing is claimed. Only a player without a page's
    // result, one that is still being worked out included, reads its own framed box (ownFill, in _develop).
    _merge() {
      const P = this.P, job = this.job, out = this._outcome();
      const fills = out && !out.pending && Array.isArray(out.fills) ? out.fills : null;
      let M = null, loose = null, count = 0, H = null, tall = 0;
      const seen = [], solid = [], stack = [];                 // the fills with a line outside the glass; those that close; those whose layers alone join
      if (fills) {
        fills.forEach(function (fl) {
          if (!fl || !fl.flags || fl.flags.length !== job.segments.length || !(fl.hatch > 0)) return;
          let there = false;
          for (let k = 0; k < P.n && !there; k++) there = P.seg[k] >= 0 && !!fl.flags[P.seg[k]] && !P.glass[k];
          if (there) { seen.push(fl); if (fl.closes === true) solid.push(fl); else if (fl.closes === false && fl.joins === true && fl.layer > 0) stack.push(fl); }
          if (fl.closes === false && fl.joins === true && fl.layer > 0) {
            if (!H) H = new Float32Array(P.n);
            for (let k = 0; k < P.n; k++) {
              const sg = P.seg[k];
              if (sg < 0 || !fl.flags[sg] || P.glass[k]) continue;
              if (!(H[k] > 0)) tall++;
              H[k] = 0.55 * fl.layer;
            }
          }
          if (fl.closes !== true) return;
          if (!M) { M = new Float32Array(2 * P.n); loose = new Uint8Array(P.n); }
          for (let k = 0; k < P.n; k++) {
            const sg = P.seg[k];
            if (sg < 0 || !fl.flags[sg] || P.glass[k]) continue;
            if (!(M[2 * k] > 0)) count++;
            M[2 * k] = 0.55 * fl.hatch; M[2 * k + 1] = fl.layer > 0 ? 0.55 * fl.layer : P.dim0[2 * k + 1];
            loose[k] = fl.attached === false ? 1 : 0;
          }
        });
        // (told once: the same list gives the same arrays, so that the look is not sent again for nothing)
        if (this._fillsOf === fills && P.merged && count === P.mergedCount) { M = P.merged; loose = P.mergedLoose; }
        if (this._fillsOf === fills && P.tall && tall === P.tallCount) H = P.tall;
        this._fillsOf = fills;
      } else if (!out && this._found) { M = this._found.merged; loose = this._found.loose; count = this._found.count; }
      P.merged = count ? M : null; P.mergedLoose = count ? loose : null; P.mergedCount = count;
      P.tall = tall ? H : null; P.tallCount = tall;
      P.fills = { all: seen, solid: solid, stack: stack };      // (for the sentence under the picture: which of several fills it speaks of)
      let alone = 0;
      if (count && P.under) for (let k = 0; k < P.n; k++) if (M[2 * k] > 0 && P.kind0[k] === 1) alone++;
      P.mergedUnder = alone;                 // how many of them are below the threshold on their own
      this._look();
    }
    // The look of the tubes. In the Writing view every line is what its own dose makes of it; in the
    // Dose and Developed views the lines of a fill that closes are one body (P.merged), those of a fill
    // whose layers alone join are as tall as the layer distance (P.tall), and a line that
    // the verdict of the page's report lets stay (P.stay) is never the dashed ghost of a line below the
    // threshold: it hardened, with its neighbours.
    _look() {
      const P = this.P;
      if (!P || !this.paths) return;
      const M = this.mode !== "writing" ? P.merged : null, H = this.mode !== "writing" ? P.tall : null, S = this.mode !== "writing" && P.stays > 0 ? (this._staySeq || 0) : 0;
      if (M === this._lookOf && H === this._lookTall && S === this._lookStay) return;
      this._lookOf = M; this._lookTall = H; this._lookStay = S;
      for (let k = 0; k < P.n; k++) {
        const on = !!M && M[2 * k] > 0;
        P.kind[2 * k] = (on || (S && P.stay[k])) && P.kind0[k] === 1 ? 0 : P.kind0[k];
        P.dim[4 * k] = on ? Math.max(P.dim0[2 * k], M[2 * k]) : P.dim0[2 * k];
        P.dim[4 * k + 1] = on ? Math.max(P.dim0[2 * k + 1], M[2 * k + 1]) : H && H[k] > 0 ? Math.max(P.dim0[2 * k + 1], H[k]) : P.dim0[2 * k + 1];
      }
      this.paths.look();
      this._redrawn = (this._redrawn || 0) + 1;
      if (this.stage) this.stage.invalidate();
    }
    // What becomes of each line in the Developed view (the second number of aKind): 0 it stays, 1 it
    // washes away, 2 it is not known to be attached (drawn see-through).
    //
    // With a page's result the verdict of its print report decides, line by line (outcome.fates, and
    // outcome.dotFates for the points: 1 stays, 0 washes away, 2 not known), whether the page's dose
    // field follows the lines or not: the report, the table of lines and the picture then say the same
    // of every line. A line the verdict lets stay is also never dashed outside the Writing view (P.stay,
    // see _look). Without such a list, in this order: a line below the threshold washes away, unless it
    // hardens together with its neighbours (_merge); the page's result (nothing stays: all of it goes; not
    // judged: all of it is not known; keptAt along a line or at a point); and without any of these the player's own rule for lines
    // too thin for its field (_thin). Lines outside a framed
    // box about which nothing is known are drawn as standing on a page that only embeds the player
    // (the caption says so). Where a page has said that the job cannot be followed (resolved: false)
    // and gave no list, a line outside the box stands when its own size reaches the glass and is "not
    // known to be attached" otherwise.
    //
    // Counted for the status, in line segments and points of the job: what is not known to be attached
    // (_unknown), and what hardens and washes away by the verdict's list (_gone). Lines below the
    // threshold and paths inside the glass harden nothing and are not counted.
    _fates() {
      const P = this.P, job = this.job, out = this._outcome();
      if (!P || !job) return;
      this._merge();
      const live = !!out && !out.pending, sure = live && out.resolved !== false, rough = live && out.resolved === false;
      const none = this._none(), open = this._open(), list = this._list(), told = list ? list.seg : null, toldDots = list ? list.dot : null;
      let keptAt = sure && typeof out.keptAt === "function" ? out.keptAt : null;
      const thin = sure ? null : this._thinFate, M = P.merged, loose = P.mergedLoose;
      let changed = false, restyle = false, stays = 0;
      const unknown = [0, 0], gone = [0, 0];                    // [line segments, points]
      for (let k = 0; k < P.n; k++) {
        const merged = !!M && M[2 * k] > 0, sg = P.seg[k], hard = merged || !P.wash0[k];      // (hard: it hardens, alone or with its neighbours)
        const f = P.glass[k] ? 3 : sg >= 0 ? (told ? told[sg] : 3) : (toldDots ? toldDots[-1 - sg] : 3);
        let w = merged ? 0 : P.wash0[k], stay = 0;
        if (f <= 2) { w = f === 1 ? 0 : f === 0 ? 1 : 2; stay = f === 1 ? 1 : 0; if (f === 0 && hard) gone[sg >= 0 ? 0 : 1]++; }
        else if (!w && !P.glass[k]) {
          if (none) w = 1;
          else if (open) w = 2;
          else if (keptAt) {
            // no fate from the page for this exposure: does the page keep polymer anywhere along it?
            let held = false;
            try {
              for (let q = 0; q <= 4 && !held; q++) {
                const u = q / 4;
                held = !!keptAt(P.A[3 * k] + (P.B[3 * k] - P.A[3 * k]) * u, P.A[3 * k + 1] + (P.B[3 * k + 1] - P.A[3 * k + 1]) * u, Math.max(0, P.A[3 * k + 2] + (P.B[3 * k + 2] - P.A[3 * k + 2]) * u));
              }
            } catch (e) { keptAt = null; held = true; }
            w = held ? 0 : 1;
          } else if (thin && P.tube[k]) w = thin[k];
          else if (merged) w = loose[k] ? 2 : 0;
          else if (rough && this.subBox) w = Math.min(P.A[3 * k + 2], P.B[3 * k + 2]) - P.vox[2 * k + 1] / 2 <= 5e-4 ? 0 : 2;
        }
        if (w === 2) unknown[sg >= 0 ? 0 : 1]++;
        if (P.kind[2 * k + 1] !== w) { P.kind[2 * k + 1] = w; changed = true; }
        if (P.stay[k] !== stay) { P.stay[k] = stay; restyle = true; }
        stays += stay;
      }
      P.stays = stays;
      if (restyle) { this._staySeq = (this._staySeq || 0) + 1; this._look(); }
      const count = unknown.concat(gone).join(",");
      if (count !== this._counted || P.mergedCount !== this._mergedSaid || P.tallCount !== this._tallSaid) {      // (the status, the key and the note under the picture name them)
        this._unknown = unknown[0] + unknown[1]; this._unknownOf = unknown; this._gone = gone[0] + gone[1]; this._goneOf = gone;
        this._counted = count; this._mergedSaid = P.mergedCount; this._tallSaid = P.tallCount; this._key = "";
        if (this.job && this.hudKey && this.stage) { this._caption(); this._key2(); }
      }
      if (changed && this.paths) { this.paths.fates(); this._redrawn = (this._redrawn || 0) + 1; if (this.stage) this.stage.invalidate(); }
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
        const stop = this.stopped;
        if (stop) notes.push("The job stops " + (stop.where ? "at " + stop.where : "early") + (stop.message ? ": " + stop.message.replace(/\s+$/, "").replace(/([^.!?])$/, "$1.") : ".") + " The picture shows what was written up to there.");
        if (obj && obj.immersion === "dip-in") notes.push(DIP_IN_NOTE);
        // a script whose InvertZAxis does not fit the objective: the picture follows the interpreter, and says so
        // (where the player ran the script itself: a page that ran it shows the interpreter's own note)
        const run = this.result, inv = run && run.invertZAxis;
        ["x", "z"].forEach((name) => { this.axis[name === "x" ? 0 : 2].text.textContent = (run && run.axisTurned ? "−" : "") + name; });
        if (this.script != null && run && run.axisTurned && obj) notes.push("InvertZAxis is " + (inv && inv.set ? inv.value : "not set (0)") + " and the objective is " + (obj.immersion === "dip-in" ? "dip-in, which expects 1" : "oil immersion, which expects 0") +
          ": x and z of this script count the other way round together, so positive z leads into the glass (an inference from the geometry of the machine).");
        notes.push((obj ? obj.name : "") + (res ? ", " + res.name + "." : ".") + " A teaching simulation with a threshold model, not Nanoscribe's software. To scale, except the brightness of the light cone; glass and drop of resist are far wider and thicker than drawn.");
      }
      this._notes = el("small", "", c, notes.join(" "));
      this._noteText = this._notes.textContent;       // (what _key2 puts its own sentences in front of)
    }
    // Are the parts of the lines that run below the surface drawn? Nothing hardens there. In the Developed view of a
    // structure that names its ground (options.ground) they are not, when every line reaches out of the ground: the print
    // is all that is left, and faint lines under its rim would look like a part of it. The Writing view shows them always.
    _below() { return this.P.deep > 0 && !(this.options.ground && !this.P.sunk && this.mode === "developed"); }
    // what the marks in the picture mean, and the note about the box
    _key2() {
      const P = this.P, key = this.hudKey;
      key.textContent = "";
      // (lines below the threshold that harden together are dashed in the Writing view only)
      let dashed = 0;
      if (P.under && (P.merged || P.stays)) { for (let k = 0; k < P.n; k++) if (P.kind0[k] === 1 && !P.glass[k] && !(P.merged && P.merged[2 * k] > 0) && !P.stay[k]) dashed++; } else dashed = P.under;
      if (P.under) el("span", dashed ? "under" : "under alone", key, "below threshold");
      if (P.over) el("span", "over", key, "over-exposed");
      this._sunkKey = P.deep > 0 ? el("span", "sunk", key, "inside the " + (this.options.ground || "glass") + ": nothing hardens") : null;
      if (this._sunkKey && !this._below()) this._sunkKey.style.display = "none";
      if (this._unknown > 0) el("span", "maybe", key, "not known to be attached");
      if (this.field && this.options.halo !== false) el("span", "halo", key, "shell: half the net dose that hardens");
      if (this._cut) {
        const c = el("span", "cutface", key), top = this.shared.uCutTop.value, times = function (v) { return document.createTextNode(" " + (+v.toPrecision(2)) + "× "); };
        el("em", "", c, "cut face, "); c.appendChild(document.createTextNode("net dose 1×"));
        el("i", "", c); c.appendChild(times(Math.sqrt(top)));
        el("i", "", c); c.appendChild(times(top));
      }
      const notes = [], out = this._outcome(), rough = !!out && !out.pending && out.resolved === false;
      if (this._cut) notes.push(CUT_NOTE + (!this.field ? CUT_LINES : this.subBox ? CUT_BOXED : ""));
      if (this.subBox) {
        el("span", "frame", key, "detail view: framed box");
        const b = this.field.box;
        notes.push("Detail view: inside the framed box (" + [num(b[1][0] - b[0][0]), num(b[1][1] - b[0][1]), num(b[1][2] - b[0][2])].join(" × ") +
          " µm) the hardened surface is worked out finely; the job as a whole is too large for that. Outside the box every line is drawn as a tube" +
          (P.mergedCount > 0 || P.tallCount > 0 ? "" : " with the cross-section it would have alone") +
          (out && out.pending ? "."
            : this._open() ? ". The print report does not judge this job, so what hardened is drawn see-through after development."
            : this._told() ? ", and what becomes of each is taken from the result for the whole job."
            : rough ? ": solid where its own size reaches the glass" + (P.mergedCount > 0 ? " or where it belongs to a fill that holds" : "") + (this._unknown > 0 ? ", see-through where nothing says that it is attached." : ".")
            : ", and polymer that leaves the box counts as attached."));
      }
      // (how the lines of a fill are drawn is said where they are drawn: a surface of the whole job shows the fill itself)
      const drawn = !this.field || this.subBox || P.tubes > 0;
      const F = P.fills || { all: [], solid: [], stack: [] }, several = F.all.length > 1;
      if (P.mergedCount > 0) notes.push("The lines of " + (!several ? "the hatched fill" : F.solid.length === F.all.length ? "the hatched fills" : F.solid.length + " of the " + F.all.length + " hatched fills") + " harden together" +
        (several ? whichFills(F.solid, F.all) : "") + (P.mergedUnder > 0 ? ", though " + (P.mergedUnder === P.mergedCount ? "each" : "some of them") + " alone " + (P.mergedUnder === P.mergedCount ? "is" : "are") + " below the threshold" : "") +
        (drawn ? ": outside the Writing view each is drawn at least as wide as the hatch distance and as tall as the layer distance." : "."));
      const one = F.stack.length < 2, all = F.stack.length === F.all.length;
      if (P.tallCount > 0) notes.push((!several ? "The hatched fill" : all ? "The hatched fills" : F.stack.length + " of the " + F.all.length + " hatched fills") + (one ? " is no solid body" : " are no solid bodies") +
        whichFills(F.stack, F.all) + (one ? ": its layers join, its lines do not." : ": their layers join, their lines do not.") +
        (drawn ? " Outside the Writing view each line is drawn with its own width and as tall as the layer distance." : ""));
      if (P.tubes) notes.push(P.tubes === P.n - P.under - P.sunk ? "These lines are too thin for the samples of the dose field: they are drawn as tubes with the cross-section each would have alone."
        : "Lines too thin for the samples of the dose field are drawn as tubes over its surface.");
      this._notes.textContent = notes.concat([this._noteText]).join(" ");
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
        // The stage counts at most a tenth of a second for one picture. Where a picture takes longer than that (a
        // large job on a computer without a graphics card) the film would crawl: it then moves by the time that
        // really passed since the picture before, but by no more than a twelfth of the writing or a sixth of the
        // development at once, so that it is still a film.
        const gap = this._chain && this._lastFrame ? (now() - this._lastFrame) / 1000 : 0, real = gap > dt && gap < 4 ? gap : dt;
        // And where one picture takes more than a second, or will before the film is over, there is no film at all
        // (_slowFilm): the page would not answer while it runs. The job is then shown written, and the developer is
        // not animated (from 0.4 s a picture on).
        if (this._hold > 0) { this._hold -= real; if (this._hold <= 0) this._restart(); }
        else if (this.mode !== "developed") {
          if (this.u < 1 && this._slowFilm()) { this._tooSlow = true; this.u = 1; this._hint(); if (st.smooth) st.smooth(false); }      // (all the lines in one picture: seconds, so without smooth edges)
          else this.u = Math.min(1, this.u + Math.min(real * this.speed, Math.max(dt * this.speed, this.D / 12)) / this.D);
          if (this.u >= 1) this._writeEnd();
        } else if (this.dev < 1) {
          if (this._devReady || !this.field) {
            this.dev = this._heavy(400) ? 1 : Math.min(1, this.dev + Math.min(real * this.speed, Math.max(dt * this.speed, DEV_SECONDS / 6)) / DEV_SECONDS);
            if (this.dev >= 1) this._devEnd();
          }
        } else this._devEnd();
      }
      // What one picture costs to draw: the time since the frame before (when that one asked for this
      // one), less the player's own work in between. The work on the dose field gets as long a slice
      // as that, at least 12 ms and at most 250 ms: where a frame is slow (no graphics card, a large
      // job) the result must not wait for twenty of them.
      const t = now();
      if (this._chain && this._lastFrame) { const cost = t - this._lastFrame - this._workMs; if (cost >= 0 && cost < 4000) { this._drawMs = cost; pace(cost); } }
      this._lastFrame = t; this._workMs = 0;
      // (while the writing plays on a computer that draws fast, the field only follows the focus: a short slice keeps the film smooth)
      // While the result of the development is still being worked out, nothing in the picture moves: such a frame
      // is not drawn (one picture of a large job costs more than the work it would wait for), and the work gets a
      // slice of its own. When the result is there and the last picture took long, the developer is not animated.
      const waiting = this._waits(), draw = this._drawMs || 0;
      this._work(waiting ? PUMP_MS : playing && this.mode === "writing" && draw < 30 ? 5 : clamp(draw, 12, 250));
      if (waiting && this._devReady && (this._heavy(400) || st.drawMs > 1000)) { this.dev = 1; this._devEnd(); }
      const before = this._shows;
      this._apply(playing && !waiting ? dt : 0);
      this._done();
      this._chain = st.playing && !waiting;
      // (a frame in which nothing changed is not drawn again: see the end of _apply)
      return (playing && !waiting) || this._shows !== before;
    }
    // Developed was asked for while the film runs, and the dose field is not ready: the frames only do the work
    _waits() { const st = this.stage; return !!st && st.playing && this.mode === "developed" && this.dev === 0 && !!this.field && !this._devReady; }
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
      if (this.options.loop && !this._tooSlow) { if (!(this._hold > 0)) this._hold = 2.6; }      // (a film that had to be cut short is not played again and again)
      else this.stage.pause();
    }
    // Did the last two pictures each take longer than so many milliseconds? (stage.drawMs. One slow picture alone
    // says little: the first one of a view also waits for its shaders. Nothing is known before two were drawn.)
    _heavy(ms) { const st = this.stage; return !!st && Math.min(st.drawMs || 0, st.drawMsBefore || 0) > ms; }
    // Is this computer too slow to play the writing as a film? When two pictures in a row took more than a second,
    // or, for a job of thousands of lines, when they took 0.4 s with a part of the lines in the picture and would
    // take more than two seconds with all of them.
    _slowFilm() {
      const st = this.stage, n = this.P.n;
      return this._heavy(1000) || (n > FIRST_DEPTH_SEGMENTS && this._heavy(400) && Math.min(st.drawMs, st.drawMsBefore) * n > 2000 * Math.max(1, this._next || 0));
    }
    // the line under the key in the picture: how to move it, until it was moved (with the keys, for as long as
    // the picture has the keyboard focus); or that the film was cut short
    _hint() {
      if (this.hudHint) this.hudHint.textContent = this._tooSlow ? SLOW_NOTE : this._keys ? HINT_KEYS : this._touched ? "" : HINT;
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
    /* ---- the cut ---- */
    /**
     * Cut the picture open: cut("y", 1.2) or cut({ axis: "y", at: 1.2 }) takes away the half in front of the plane
     * y = 1.2 µm (coordinates of the sample; z is the height above the glass) and closes what is left with a flat
     * face, coloured by the net dose. Without `at` the plane goes through the middle, or, where that shows more, through the emptiest
     * place near it. cut(null) closes the picture again. It is a matter of the picture alone: job, report, numbers
     * and files do not change. The cut stays when another job is loaded, unless load() is given a cut of its own.
     * Event "cut": { axis, at, by } (axis null: closed; by: "page" or "visitor").
     */
    cut(axis, at) { this._cutTo(readCut(axis, at), "page"); return this; }
    /** Where the picture is cut: { axis, at, min, max, top } (top: the net dose at the bright end), or null. */
    get section() {
      const c = this._cut, r = c && this.P ? this._cutRange(c.axis) : null;
      return c ? { axis: AXES[c.axis], at: this._cutAt(), min: r ? r[0] : null, max: r ? r[1] : null, top: this.shared ? this.shared.uCutTop.value : null } : null;
    }
    /** Does the finished print stand in the picture? (false while it is worked out; the finer cut face may still come) */
    get standing() {
      const st = this.stage;
      if (!st || !st.webgl || !this.job) return true;
      return this.mode === "developed" && !this._pending && this.dev >= 1 && !this.stage._moving && (!this.iso || this._isoShows === "developed") && !!this.stage.drawMs;
    }
    /** Is there nothing that the picture still works on or that the visitor is moving? A page that has long work of its own waits for it. */
    get resting() {
      const st = this.stage;
      if (!st || !st.webgl || !this.job) return true;
      if (this._pending || st._moving || st._drag) return false;
      return !(this._cut && this.field && this.mode === "developed" && this._fineBusy);
    }
    // the lowest and the highest place of what is written, along x, y or z (nothing hardens below the glass)
    _cutRange(axis) {
      const S = this.P.sample, lo = axis === 2 ? Math.max(0, S[0][2]) : S[0][axis];
      return [lo, Math.max(S[1][axis], lo + 1e-3)];
    }
    // the place of the cut in use: the one asked for, as long as it lies in the job; else the one chosen for it
    _cutAt() {
      const c = this._cut;
      if (!this.P) return c.at;
      const r = this._cutRange(c.axis);
      if (c.at !== null && c.at >= r[0] - 1e-6 && c.at <= r[1] + 1e-6) return c.at;
      return c.chosen !== null && c.chosen >= r[0] && c.chosen <= r[1] ? c.chosen : (r[0] + r[1]) / 2;
    }
    // the upright cut that faces the visitor most
    _cutFacing() {
      const g = this.stage && this.stage.goal ? this.stage.goal.azimuth * Math.PI / 180 : 0;
      return Math.abs(Math.sin(g)) > Math.abs(Math.cos(g)) ? 0 : 1;
    }
    _cutTo(c, by) {
      const was = this._cut;
      if (by === "visitor") this._tagsOff = true;
      if (was) this._cutLast = was;
      this._cut = c;
      if (!!was !== !!c || (c && was.axis !== c.axis)) { if (c) c.side = 0; }
      if (this.stage && this.stage.webgl && this.P && this._built === this.job) this._cutStart(true);
      else this._cutWords();
      const s = this.section;
      this._emit("cut", { axis: s ? s.axis : null, at: s ? s.at : null, by: by });
    }
    // another place along the same axis: what the slider does, for every step of it
    _cutMove(at, by) {
      const c = this._cut, r = this._cutRange(c.axis);
      c.at = clamp(at, r[0], r[1]);
      this._cutPlane();
      if (this.face && this._shown) this._cutLayer();
      this._cutSaid();
      this._cutDrawn();
      this._emit("cut", { axis: AXES[c.axis], at: c.at, by: by });
    }
    // the picture of a new job, or a cut that was switched on, off or turned
    _cutStart(again) {
      const on = !!this._cut, st = this.stage;
      [this.solid, this.washedMat, this.haloMat, this.isoOver && this.isoOver.material].forEach(function (m) { cutSurface(st, m, on); });
      this.paths.cut(on);
      if (this.iso) this.iso.object.customDepthMaterial = on ? this._cutShadow() : undefined;
      if (on) {
        if (!this.face) this.face = new CutFace(st, this.shared);
        this._cutTops();
        this._cutPlane();
        if (this._shown) this._cutFill(this.mode === "developed" && this.u >= 1);
      }
      this._cutWords();
      if (again) { this._key2(); this._cutDrawn(); this._apply(0); this._kick(); }
    }
    _cutShadow() { return this._cutDepth || (this._cutDepth = cutDepth(this.stage, this.shared)); }
    // The field in the picture is new, or the cut is: its layer in the plane. (whole: the finished print is shown)
    _cutFill(whole) {
      const c = this._cut;
      if (!this.face || !this._shown || !this.field) return;
      if (c.at === null || this._cutAt() !== c.at) { if (whole || c.chosen === null) { c.chosen = this._cutBest(c.axis); this._cutSaid(); } }
      if (whole || this._cutTopOf !== "field") this._cutTops(whole);
      this._cutPlane();
      this._cutLayer();
    }
    _cutLayer() {
      const f = this.field, s = this._shown, c = this._cut;
      this.cutMs = this.face.take(s.data, this._hasOver ? f.over : null, s.gone, f, c.axis, this._cutAt());
      this.cutFine = null;
      this._cutRefine(CUT_REST);
    }
    // When the cut has come to rest, the net dose in its plane is worked out once more, on a grid several times
    // finer than that of the job: thin walls then have clean edges, and one sees the single lines. For a job that is
    // too large for a fine field of the whole, this section goes through all of it, not only through the framed box.
    // It is done in slices on a timer; the picture is drawn again when it is finished.
    _cutRefine(wait) {
      clearTimeout(this._fineTimer);
      const seq = this._fineSeq = (this._fineSeq || 0) + 1;
      this._fineBusy = false;
      if (this.options.fine === false) return;
      this._fineBusy = true;
      this._fineTimer = setTimeout(() => this._cutSlab(seq), wait);
    }
    _cutSlab(seq) {
      const c = this._cut, f = this.field, shown = this._shown, job = this.job, P = this.P;
      if (seq !== this._fineSeq || !c || !f || !shown || !this.face || !this.stage || this._disposed) return;
      const later = () => { this._fineTimer = setTimeout(() => this._cutSlab(seq), 120); };
      if (this.stage.playing || this._pending || this.mode === "writing") { if (this.mode !== "writing") later(); return; }
      const axis = c.axis, at = this._cutAt(), a = axis === 0 ? 1 : 0, b = axis === 2 ? 1 : 2, w0 = job.optics.w0, zR = job.optics.zR;
      // the whole job, where nothing of it is in doubt; else what the field in the picture covers
      const wide = this.subBox && !(this._gone > 0) && !(this._unknown > 0) && !this._none() && !this._open();
      const from = wide ? job.fieldBox : f.box, box = [from[0].slice(), from[1].slice()];
      box[0][axis] = at - 5e-4; box[1][axis] = at + 5e-4;
      const lx = box[1][a] - box[0][a], ly = box[1][b] - box[0][b], own = Math.min(f.cell[a], f.cell[b]);
      const want = this._cutSharp = this._cutWant(own), cell = Math.max(Math.sqrt(lx * ly / CUT_SAMPLES), want, Math.max(lx, ly) / 1600);
      if (!wide && cell > 0.75 * own) { this._fineBusy = false; return; }                    // (nothing to gain)
      const cells = [2, 2, 2];
      cells[a] = Math.max(2, Math.ceil(lx / cell) + 1); cells[b] = Math.max(2, Math.ceil(ly / cell) + 1);
      // only what is written near the plane can reach it
      const far = axis === 2 ? 7 * zR : 7 * w0;
      const near = job.segments.filter(function (s) { return !(Math.min(s.a[axis], s.b[axis]) > at + far || Math.max(s.a[axis], s.b[axis]) < at - far); });
      const dots = job.dots.filter(function (s) { return Math.abs(s.at[axis] - at) <= far; });
      const g = window.PrintSim.field(Object.assign({}, job, { segments: near, dots: dots }), { box: box, cells: cells, memory: f.memory });
      const goal = this._devAt === this._devAt && this.mode === "developed" ? this._devAt : this.map.tOf(this.u);
      const went = { ms: 0, slices: 0, segments: near.length, dims: cells, cell: cell };
      const slice = () => {
        if (seq !== this._fineSeq || this._disposed || !this.face || this._shown !== shown) return;
        if (this.stage.playing) { this._fineTimer = setTimeout(slice, 120); return; }
        const t0 = now(), r = g.addUntil(goal, CUT_SLICE);
        went.ms += now() - t0; went.slices++;
        if (!r.done) { if (went.ms < CUT_LONGEST) this._fineTimer = setTimeout(slice, 6); else this._fineBusy = false; return; }      // (a huge job keeps the section of its own field)
        this._fineBusy = false;
        if (shown.gone) this._cutMask(g, shown.gone, f);
        this.face.take(g.data, this._hasOver ? g.over : null, null, g, axis, at);
        this.cutFine = went;
        this._cutDrawn();
        if (!this.stage.playing) this._apply(0);
        this._emit("section", { axis: AXES[axis], at: at, samples: [cells[a], cells[b]] });
      };
      slice();
    }
    // How fine the section has to be: a sample for every two pixels (the dose is smooth: a focus is some 150 nm wide), no finer
    // than 20 nm or a third of a cell of the job's own field, and no coarser than 35 nm or half such a cell. The work grows
    // with the square of it, so a structure that fills the picture begins with the coarser one, and the finer one is worked
    // out when the visitor comes nearer (_cutNearer).
    _cutWant(own) {
      const first = Math.min(0.035, own / 2), px = this.stage && this.stage.pxPerUnit > 0 ? 2 / this.stage.pxPerUnit : first;
      return clamp(px, Math.min(0.02, own / 3), first);
    }
    // after every picture: has the visitor come so much nearer that the section should be worked out once more? (while the
    // picture still glides, every picture starts the wait again)
    _cutNearer() {
      const f = this.field, c = this._cut;
      if (!c || !f || !this.cutFine) return;
      const a = c.axis === 0 ? 1 : 0, b = c.axis === 2 ? 1 : 2;
      if (this._cutWant(Math.min(f.cell[a], f.cell[b])) < 0.75 * this._cutSharp) this._cutRefine(CUT_REST);
    }
    // What washed away, by the field of the job, is taken out of the fine section too: hardened samples that lie at
    // washed ones and not at polymer that stays (looked for up to two samples of the coarser field away).
    _cutMask(g, gone, f) {
      const d = g.dims, D = f.dims, stay = this._shown.data, near = [0, 1, 2].map(function (c) {
        const out = new Int32Array(d[c]);
        for (let i = 0; i < d[c]; i++) out[i] = clamp(Math.round((g.box[0][c] + i * g.cell[c] - f.box[0][c]) / f.cell[c]), 0, D[c] - 1);
        return out;
      });
      // 1: polymer that stays, 2: only washed samples, 0: neither
      const look = function (x, y, z, r) {
        let washed = false;
        for (let k = Math.max(0, z - r); k <= Math.min(D[2] - 1, z + r); k++) for (let j = Math.max(0, y - r); j <= Math.min(D[1] - 1, y + r); j++) {
          for (let i = Math.max(0, x - r), p = i + D[0] * (j + D[1] * k); i <= Math.min(D[0] - 1, x + r); i++, p++) { if (stay[p] >= 1) return 1; if (gone[p] > 0) washed = true; }
        }
        return washed ? 2 : 0;
      };
      for (let k = 0, p = 0; k < d[2]; k++) for (let j = 0; j < d[1]; j++) for (let i = 0; i < d[0]; i++, p++) {
        if (!(g.data[p] >= 0.2)) continue;
        for (let r = 0; r < 3; r++) { const q = look(near[0][i], near[1][j], near[2][k], r); if (q === 2) g.data[p] = 0; if (q) break; }
      }
    }
    // The plane, for every shader. The half towards the visitor is the one that is taken away (side 1: the half at
    // the larger numbers); a level cut always takes away what is above it.
    _cutPlane() {
      const c = this._cut;
      if (!c.side) c.side = c.axis === 2 || this._cutEye() >= 0 ? 1 : -1;
      const n = [0, 0, 0];
      n[c.axis] = c.side;
      this.shared.uCut.value.set(n[0], n[1], n[2], c.side * this._cutAt());
    }
    // how far the eye stands on the side of the larger numbers of the plane, as a share of its distance (where the view is going, not where it glides)
    _cutEye() {
      const st = this.stage, c = this._cut, a = st.goal.azimuth * Math.PI / 180, e = st.goal.elevation * Math.PI / 180;
      const far = st.camera.position.distanceTo(st.view.target) || 1, dir = c.axis === 0 ? Math.sin(a) * Math.cos(e) : -Math.cos(a) * Math.cos(e);
      const target = c.axis === 0 ? st.goal.target.x + (this._ox || 0) : st.goal.target.y + (this._oy || 0);
      return (target - this._cutAt()) / far + dir;
    }
    // After every picture: where the visitor has turned the job so far that the cut face looks away, the other half
    // is taken away instead. (With a hold of some degrees, so that it never changes back and forth.)
    _cutSide() {
      const c = this._cut;
      if (!c || c.axis === 2 || !c.side || this._cutEye() * c.side > -0.08) return;
      c.side = -c.side;
      this._cutPlane(); this._cutDrawn();
    }
    _cutDrawn() { this._cutSeq = (this._cutSeq || 0) + 1; if (this.stage) this.stage.invalidate(); }
    // The place near the middle where a cut shows most: the emptiest layer of the middle two fifths (it goes through
    // the channels of a hollow block, not between them), or the middle itself where all layers are alike.
    _cutBest(axis) {
      const f = this.field, d = this._shown.data, D = f.dims, step = [1, D[0], D[0] * D[1]], r = this._cutRange(axis);
      const a = axis === 0 ? 1 : 0, b = axis === 2 ? 1 : 2, mid = (r[0] + r[1]) / 2, wide = r[1] - r[0];
      const i0 = Math.max(0, Math.ceil((mid - 0.2 * wide - f.box[0][axis]) / f.cell[axis])), i1 = Math.min(D[axis] - 1, Math.floor((mid + 0.2 * wide - f.box[0][axis]) / f.cell[axis]));
      let best = mid, least = Infinity, most = 0;
      for (let i = i0; i <= i1; i++) {
        let n = 0;
        for (let k = 0; k < D[b]; k++) for (let j = 0, p = i * step[axis] + k * step[b]; j < D[a]; j++, p += step[a]) if (d[p] >= 1) n++;
        if (n > most) most = n;
        const at = f.box[0][axis] + i * f.cell[axis], cost = n * (1 + 0.25 * Math.abs(at - mid) / wide);      // (of two alike the one nearer to the middle)
        if (n > 0 && cost < least) { least = cost; best = at; }
      }
      return least < 0.94 * most ? best : mid;
    }
    // The bright end of the colours: a round number above nearly all of the net dose in the picture. It belongs to
    // the job, so it stays the same while the cut moves.
    _cutTops(whole) {
      const P = this.P, d = this._shown ? this._shown.data : P.dose, bins = new Uint32Array(200);
      let n = 0, sum = 0, i;
      for (i = 0; i < d.length; i++) { const v = d[i]; if (v >= 1) { bins[Math.min(199, (Math.log2(v) * 25) | 0)]++; n++; } }
      if (!n) return;
      for (i = 0; i < 199; i++) { sum += bins[i]; if (sum >= 0.99 * n) break; }
      const high = Math.pow(2, (i + 1) / 25), top = CUT_TOPS.filter(function (t) { return t >= 0.95 * high; })[0] || 100;
      this._cutTopOf = whole ? "field" : "";
      if (this.shared.uCutTop.value !== top) { this.shared.uCutTop.value = top; if (this.hudKey) this._key2(); }
    }
    // the button, the slider and the words that belong to the cut
    _cutWords() {
      const c = this._cut, on = !!c;
      this.root.classList.toggle("pl-is-cut", on);
      this._smallSet = false;                                    // (the picture is described anew)
      if (!this.cutButton) return;
      this.cutButton.setAttribute("aria-pressed", on ? "true" : "false"); this.cutButton.setAttribute("aria-expanded", on ? "true" : "false");
      this.cutRow.hidden = !on;
      if (!on) return;
      this.cutAxes.forEach(function (b, i) { b.setAttribute("aria-pressed", i === c.axis ? "true" : "false"); });
      this._cutSaid();
    }
    _cutSaid() {
      const c = this._cut, q = this.cutSlider;
      if (!q || !c || !this.P) return;
      const r = this._cutRange(c.axis), step = nice((r[1] - r[0]) / 150), at = this._cutAt();
      q.step = String(step); q.min = String(+r[0].toFixed(4)); q.max = String(+r[1].toFixed(4));
      if (document.activeElement !== q || Math.abs(+q.value - at) > step) q.value = String(at);
      const text = AXES[c.axis] + " = " + (Math.abs(at) < step / 2 ? "0" : String(+at.toFixed(step < 0.1 ? 2 : 1))) + " µm";
      this.cutSays.textContent = text; q.setAttribute("aria-valuetext", text);
      q.setAttribute("aria-label", "Place of the cut along " + AXES[c.axis] + (c.axis === 2 ? ", the height above the glass" : ""));
    }

    _mode(mode, animate) {
      const st = this.stage;
      this.mode = mode;
      this._hold = 0;
      if (mode !== "developed") { this.writeMode = mode; this.dev = 0; this._isoStale = true; }
      else {
        if (animate && this._heavy(400)) animate = false;       // (a picture takes too long here for the film of the developer)
        this.dev = animate ? 0 : 1; this._devReady = false; this._devAt = NaN;
        if (animate && st && !st.playing) st.play();
      }
      if (st && this.P && this.P.moves && this.fitAll !== this.fit) st.setView(mode === "developed" ? this.fitAll : this.fit);
      this._look();
      this._chips();
      this._emit("phase", { phase: this.phase, view: mode });
      this._kick();
    }

    // ask for a frame, and keep the background work going
    _kick() {
      if (!this.stage || this._disposed) return;
      // (where a picture takes long, the timer first looks whether there is work, and the picture follows when
      // something in it changed: see _apply)
      if (this.stage.playing || !this._heavy(300)) this.stage.invalidate();
      this._pump();
    }
    // The work on the dose field while the film does not run: slices of PUMP_MS on a timer, so that the page
    // answers in between, and no picture is asked for until something in it changed (_apply). While the film
    // runs, its frames do the work (_frame) and the timer only keeps them coming.
    _pump() {
      // (One chain of slices and no more. The work itself asks for the pump when it is not finished, see _fill:
      // answered from inside a slice, that would start a second chain beside this one, and each of the two
      // again two, until the page did nothing else. Asked from inside a slice, the pump only notes it.)
      if (this._pumping) { this._again = true; return; }
      if (this._timer || !this.stage || this._disposed) return;
      const pump = () => {
        this._timer = 0;
        if (this._disposed || !this.stage || !this.job) return;
        this._pumping = true; this._again = false;
        try {
          if (this.stage.playing && now() - this._lastFrame <= 120) { if (!this._waits()) this.stage.invalidate(); }
          else { this._work(this.stage.playing ? 12 : PUMP_MS); this._apply(0); this._done(); }
        } finally { this._pumping = false; }
        if ((this._pending || this._again) && !this._timer && this.stage && !this._disposed) this._timer = setTimeout(pump, this.stage.playing ? 16 : 4);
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
    // A field that the page lends (options.field) is used when it covers this job. Both sides may add to it up to the
    // end of the job, because each addUntil goes on where the last one stopped. Emptying it is another matter: a
    // picture that needs an earlier moment of the job gets a field of its own (_fill).
    _lent(f) {
      const b = f && f.box, j = this.job.fieldBox;
      if (!b || !j || !f.data || typeof f.addUntil !== "function") return null;
      for (let c = 0; c < 3; c++) if (Math.abs(b[0][c] - j[0][c]) > 1e-6 || Math.abs(b[1][c] - j[1][c]) > 1e-6) return null;
      return f;
    }
    _work(budget) {
      const t0 = now();
      this._fill(budget);
      this._workMs = (this._workMs || 0) + now() - t0;
    }
    _fill(budget) {
      let f = this.field;
      const st = this.stage;
      if (!f || !st || !st.webgl) { this._pending = false; return; }
      const mode = this.mode, goal = this.map.tOf(this.u), need = mode !== "writing";
      if (!need && !st.playing) { this._pending = false; return; }
      if (goal < f.time - 1e-9 * (1 + f.time)) {
        if (this._borrowed) { f = this.field = window.PrintSim.field(this.job, { box: f.box, cells: f.dims, memory: f.memory }); this._borrowed = false; } else f.reset();
        this._isoStale = true; this._devAt = NaN;
      }
      const r = f.addUntil(goal, budget);
      if (r.changed) this._isoStale = true;
      if (mode === "dose") {
        if ((this._isoStale || this._isoShows !== "dose") && (r.done || now() - this._isoAt > Math.max(140, 6 * this._isoCost))) this._surface(f.data, "dose");
        if (this.options.halo !== false && this._haloStale && (r.done ? !this._isoStale : now() - (this._haloAt || 0) > Math.max(500, 12 * (this._haloCost || 0)))) this._shell();
      } else if (mode === "developed" && r.done) {
        // (the page lends its field and is about to say what stays: that is waited for, and the print is worked out and drawn once)
        const out = this._borrowed && this._devAt !== goal ? this._outcome() : null, soon = !!out && !!out.pending;
        if (!soon) this._soonAt = 0; else if (!this._soonAt) this._soonAt = now();
        if (soon && now() - this._soonAt < 5000) { /* (longer than that: the player decides alone) */ }
        else if (this._devAt !== goal) this._develop(goal);
        else if (!this._devReady) { this._devReady = true; this._key = ""; }      // (a jump to the place where the picture already is)
      }
      const pending = need && (!r.done || (mode === "dose" ? this._isoStale || this._isoShows !== "dose" : this._devAt !== goal));
      // how far the work is, for the status of a large job (the share of the job time whose exposure is in the field)
      if (pending && !this._pending) this._busyAt = now();
      this._share = pending && !r.done && goal > 0 && f.exposures > 2000 && now() - (this._busyAt || 0) > 400 ? clamp(Math.floor(20 * f.time / goal) * 5, 0, 95) : -1;
      this._pending = pending;
      if (pending) this._pump();
    }
    _surface(data, what, washed) {
      const f = this.field, st = this.stage, t = now();
      if (!this.iso) {
        cutSurface(st, this.solid, !!this._cut);
        this.iso = st.isosurface(data, f.dims, 1, f.box, { material: this.solid });
        if (this._cut) this.iso.object.customDepthMaterial = this._cutShadow();
      } else this.iso.update(data, 1);
      this._shown = { data: data, gone: washed || null };
      this._isoCost = now() - t; this._isoAt = now(); this._isoStale = false; this._isoShows = what; this._redrawn = (this._redrawn || 0) + 1;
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
            cutSurface(st, this.isoOver.material, !!this._cut);
          } else this.isoOver.update(b, 1);
        }
      }
      this._hasOver = any;
      if (this._cut) this._cutFill(what === "developed" && this.u >= 1);
    }
    // the shell at half the net dose that hardens: resist that got light, but not enough to harden
    _shell() {
      const f = this.field, st = this.stage, t = now();
      if (!this.halo) {
        this.haloMat = haloMaterial(st, this.shared);
        cutSurface(st, this.haloMat, !!this._cut);
        this.halo = st.isosurface(f.data, f.dims, 0.5, f.box, { material: this.haloMat, castShadow: false, receiveShadow: false });
        this.halo.object.renderOrder = 5;
      } else this.halo.update(f.data, 0.5);
      this._haloCost = now() - t; this._haloAt = now(); this._haloStale = false; this._redrawn = (this._redrawn || 0) + 1;
    }
    // What survives the developer, at job time `goal`.
    //
    // The player's own field says what hardened; what STAYS follows the page's result where there is
    // one (setOutcome): every connected part of hardened polymer stays or goes as the page's own
    // development says (agree). Without one, the player decides alone; in a framed box, polymer that
    // leaves the box then counts as attached (rescue). With a page's result the box "rescues" only
    // what that result confirms, and nothing at all when the job keeps nothing.
    _develop(goal) {
      const f = this.field, st = this.stage, Sim = window.PrintSim, P = this.P;
      const dev = Sim.develop(f, {});
      const whole = goal >= this.map.duration * (1 - 1e-9);      // is the whole job written? (earlier: "had the job stopped here")
      const out = this._outcome(), sure = !!out && out.resolved !== false && !out.pending;
      // (a page whose own field cannot follow the lines knows no better than the player: its keptAt is not taken;
      // where its report says that nothing stays, nothing stays in the picture either, whatever the field)
      let keptAt = this._none() ? function () { return false; } : sure && typeof out.keptAt === "function" ? out.keptAt : null;
      dev.partial = !whole;
      // Before the end of the job the page's result cannot take anything away (what stays at the end
      // may not be written yet): the player's own field decides then, except in a box, which cannot
      // know what goes on outside it and asks the page.
      if (keptAt && (whole || this.subBox)) {
        try { dev.moved = agree(dev, f, keptAt, whole); } catch (e) { keptAt = null; }
      }
      // (Where the page said that the job cannot be followed, nothing is assumed about polymer that leaves
      // the box: what the box itself holds on the glass stays, and the lines say the rest, see _fates.)
      const rough = !!out && out.resolved === false && !out.pending;
      if (!keptAt && this.subBox && !rough) rescue(dev, f);
      // Where the page gave the verdict of its report line by line and no keptAt, the parts of the field follow
      // that list (the whole job; in a box at any time, because a box cannot know what holds a part outside it):
      // a tube outside a framed box and the surface inside it then say the same of one line.
      const list = !keptAt && (whole || this.subBox) ? this._list() : null;
      if (this._open()) { const pr = partsOf(dev, f); dev.moved = settle(dev, f, pr, new Int8Array(pr.n + 1).fill(1)); }      // (not judged: nothing is taken away)
      else if (list) dev.moved = byLines(dev, f, P, list.seg, list.dot, goal);
      // the lines of a hatched fill: what the box shows of them is taken for the same fill outside it (a player
      // without a page; where a page studies the job its report says what became of the fill, see _merge)
      this._found = this.subBox && !out ? ownFill(P, f, dev, goal, this.job.optics.w0) : null;
      // Lines too thin for the field: they follow the page's result where it says which lines wash
      // away, and the player's own rule otherwise (_thin).
      this._thinFate = null;
      const given = this._told();
      if (given) this._fates();
      if (P.tubes) this._thin(dev, goal, given);
      if (!given) this._fates();
      const n = f.data.length, data = f.data, kept = dev.kept, washed = dev.washed;
      // for a smooth surface: the real dose around what stays, with what washes away taken out (and the other way round)
      const a = this._keptShow = this._keptShow && this._keptShow.length === n ? this._keptShow : new Float32Array(n);
      for (let i = 0; i < n; i++) a[i] = washed[i] > 0 ? 0 : data[i];
      this._surface(a, "developed", washed);
      // (what washes away is seen only while the developer carries it off: a result shown at once, after
      // a jump or for a visitor who asked for reduced motion, needs no surface for it)
      if (dev.stats.washedVolume > 0 && this.dev < 1) {
        const w = this._washedShow = this._washedShow && this._washedShow.length === n ? this._washedShow : new Float32Array(n);
        for (let i = 0; i < n; i++) w[i] = kept[i] > 0 ? 0 : data[i];
        if (!this.isoWashed) {
          this.washedMat = solidMaterial(st, this.shared);
          this.washedMat.transparent = true;
          cutSurface(st, this.washedMat, !!this._cut);
          this.isoWashed = st.isosurface(w, f.dims, 1, f.box, { material: this.washedMat, castShadow: false });
        } else this.isoWashed.update(w, 1);
        this._hasWashed = true;
      } else this._hasWashed = false;
      this.developed = dev;
      this.report = Sim.inspect(this.job, dev);
      this._devAt = goal; this._devReady = true; this._key = ""; this._redrawn = (this._redrawn || 0) + 1;
      this._emit("report", this.report);
    }

    // Lines too thin for the field (P.tube): the samples cannot say whether such a line stays. The
    // player's own rule: it holds when its own size reaches the glass, when it touches polymer that
    // stays, or when it shares an end with a thin line that holds. (`given`: the page's result has
    // said which lines wash away, see _fates; that is taken instead.) The samples of the field that
    // lie on such a line are crumbs of it: a loose part made of crumbs only is not counted as a
    // part, and where the line holds its crumbs stay with it.
    _thin(dev, goal, given) {
      const P = this.P, f = this.field, n = P.n, hold = new Uint8Array(n), list = [];
      const nx = f.dims[0], ny = f.dims[1], nz = f.dims[2], nxy = nx * ny, bx = f.box[0][0], by = f.box[0][1], bz = f.box[0][2], cx = f.cell[0], cy = f.cell[1], cz = f.cell[2];
      const near = function (arr, x, y, z) {
        const i = Math.round((x - bx) / cx), j = Math.round((y - by) / cy), k = Math.round((z - bz) / cz);
        for (let c = -1; c <= 1; c++) for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
          const ii = i + a, jj = j + b, kk = k + c;
          if (ii < 0 || jj < 0 || kk < 0 || ii >= nx || jj >= ny || kk >= nz) continue;
          if (arr[ii + nx * (jj + ny * kk)] > 0) return true;
        }
        return false;
      };
      const ends = new Map();
      const tie = function (x, y, z, k) { const key = Math.round(x * 500) + "," + Math.round(y * 500) + "," + Math.round(z * 500); const l = ends.get(key); if (l) l.push(k); else ends.set(key, [k]); return key; };
      const keys = {};
      for (let k = 0; k < n; k++) {
        if (!P.tube[k] || P.t0[k] > goal) continue;              // (not written yet at this moment)
        list.push(k);
        const ax = P.A[3 * k], ay = P.A[3 * k + 1], az = P.A[3 * k + 2], dx = P.B[3 * k] - ax, dy = P.B[3 * k + 1] - ay, dz = P.B[3 * k + 2] - az;
        let h = given ? P.kind[2 * k + 1] === 0 : Math.min(az, az + dz) - P.vox[2 * k + 1] / 2 <= 5e-4;      // its own size reaches the glass
        if (!h && !given) {
          const m = clamp(Math.ceil(Math.hypot(dx, dy, dz) / (2 * cx)), 2, 40);
          for (let q = 0; q <= m && !h; q++) h = near(dev.kept, ax + dx * q / m, ay + dy * q / m, Math.max(0, az + dz * q / m));
        }
        hold[k] = h ? 1 : 0;
        keys[k] = [tie(ax, ay, az, k), tie(ax + dx, ay + dy, az + dz, k)];
      }
      const queue = given ? [] : list.filter(function (k) { return hold[k]; });
      while (queue.length) {
        const k = queue.pop();
        for (let e = 0; e < 2; e++) { const l = ends.get(keys[k][e]); for (let q = 0; q < l.length; q++) if (!hold[l[q]]) { hold[l[q]] = 1; queue.push(l[q]); } }
      }
      const fate = new Uint8Array(n), gone = {}, held = {};
      list.forEach(function (k) { const e = P.src[k].event; if (hold[k]) held[e] = 1; else { fate[k] = 1; gone[e] = 1; } });
      if (!given) this._thinFate = fate;
      dev.thinWashed = Object.keys(gone).length; dev.thinHeld = Object.keys(held).length;      // counted in lines of the script
      if (!(dev.stats.washedParts > 0) || list.length > 5000) return;
      // which thin line a sample lies on (its number + 1)
      const on = new Int32Array(nxy * nz), step = 0.5 * Math.min(cx, cy);
      list.forEach(function (k) {
        const ax = P.A[3 * k], ay = P.A[3 * k + 1], az = P.A[3 * k + 2], dx = P.B[3 * k] - ax, dy = P.B[3 * k + 1] - ay, dz = P.B[3 * k + 2] - az;
        const rw = P.vox[2 * k] / 2 + Math.max(cx, cy), rh = P.vox[2 * k + 1] / 2 + cz, m = Math.max(1, Math.min(4000, Math.ceil(Math.hypot(dx, dy, dz) / step)));
        for (let q = 0; q <= m; q++) {
          const x = ax + dx * q / m, y = ay + dy * q / m, z = az + dz * q / m;
          const i0 = Math.max(0, Math.ceil((x - rw - bx) / cx)), i1 = Math.min(nx - 1, Math.floor((x + rw - bx) / cx));
          const j0 = Math.max(0, Math.ceil((y - rw - by) / cy)), j1 = Math.min(ny - 1, Math.floor((y + rw - by) / cy));
          const k0 = Math.max(0, Math.ceil((z - rh - bz) / cz)), k1 = Math.min(nz - 1, Math.floor((z + rh - bz) / cz));
          for (let kk = k0; kk <= k1; kk++) for (let jj = j0; jj <= j1; jj++) for (let ii = i0; ii <= i1; ii++) on[ii + nx * (jj + ny * kk)] = k + 1;
        }
      });
      const pr = partsOf(dev, f), keep = Int8Array.from(pr.own), crumb = new Uint8Array(pr.n + 1).fill(1), who = new Int32Array(pr.n + 1), label = pr.label;
      for (let c = 0; c < label.length; c++) { const l = label[c]; if (!l || pr.own[l]) continue; if (on[c]) who[l] = on[c]; else crumb[l] = 0; }
      let loose = 0;
      for (let l = 1; l <= pr.n; l++) { if (pr.own[l]) continue; if (!crumb[l]) loose++; else if (hold[who[l] - 1]) keep[l] = 1; }
      settle(dev, f, pr, keep);
      dev.stats.washedParts = loose;
    }

    /* ---- one picture ---- */
    _apply(dt) {
      const st = this.stage, P = this.P, job = this.job, u = this.u, map = this.map;
      if (!st || !st.webgl || !P) return;
      const asked = st.asked ? st.asked() : true;                // (see the end: a picture that is not worth its cost yet)
      const t = map.tOf(u), developed = this.mode === "developed", dev = developed ? this.dev : 0;
      const hot = HOT_SECONDS / this.D;
      this._after = u >= 1 ? (dt > 0 ? Math.min(hot, this._after + dt / this.D) : hot) : 0;
      const begun = this._next = upper(P.t0, t, P.n);       // (so many exposures have begun: the next one has this number)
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
      this._mapNow(begun, o, developed);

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
        focus = [focus[0], focus[1], this.H * 0.55 * (1 - ease(Math.min(1, s / 0.7)))];
        power = 0.3;
        if (s > 0.62) {
          const q = (s - 0.62) / 0.38, r = Math.min(this.fit.size[0], 60 * this.job.optics.w0) * (0.03 + 0.16 * q);
          this.ring.position.set(focus[0], focus[1], 0.002 * this.fit.size[0]);
          this.ring.scale.set(r, r, 1);
          this.ring.material.opacity = 0.9 * (1 - q) * (1 - q);
          ringOn = true;
        }
      }
      if (this.ring.visible !== ringOn) this.ring.visible = ringOn;
      const laserOn = !developed && u < 1 && P.n > 0;
      // (where the laser is off for good its power is 0 at once: a hidden beam that goes out slowly asks for a picture)
      this._power = !laserOn ? 0 : dt > 0 ? this._power + (power - this._power) * (1 - Math.exp(-dt / 0.05)) : power;
      this.laser.show(laserOn && this._power > 0.004).focusAt(focus).setPower(this._power);
      if (writing >= 0 && writing !== this._voxelOf) {
        this._voxelOf = writing;
        const w = P.vox[2 * writing], h = P.vox[2 * writing + 1];         // the focus glows in the size of what it writes
        if (!this._voxel || Math.abs(this._voxel[0] - w) > 1e-4 || Math.abs(this._voxel[1] - h) > 1e-4) { this._voxel = [w, h]; this.laser.set({ voxel: [w, h] }); }
      }

      // ---- liquid, development, what washes away
      const drain = ease((dev - 0.1) / 0.7), level = this.H * (1 - drain), soft = sh.uDevelop.value.z;
      this.liquid.setLevel(level).setOpacity(developed && dev >= 0.999 ? 0 : 1);
      sh.uDevelop.value.y = developed && dev > 0 ? level - drain * 3 * soft : 1e9;
      sh.uSolid.value = this.mode === "dose" ? 0.55 : 0;
      const wash = developed ? ease((dev - 0.16) / 0.7) : 0;
      pu.uWash.value = wash;
      // The colours of a cut face are read against a key: the shade that the stage lays into crevices would change them.
      st.options.crevices = !this._cut;
      const isoOn = !!this.iso && this.mode !== "writing" && (this.mode === "dose" ? this._isoShows === "dose" : true);
      // (what hardened in a job that the report does not judge is seen through, in the box as outside it)
      const faint = developed && wash > 0.5 && this._open();
      if (this.solid && this.solid.transparent !== faint) { this.solid.transparent = faint; this.solid.opacity = faint ? OPEN_OPACITY : 1; this.solid.needsUpdate = true; }
      if (this.face) {
        const face = this.face, on = isoOn && !!this._cut && !!this._shown;
        this.shared.uCutPush.value = on ? 1e-5 : -4e-6;
        face.object.visible = on; face.object.castShadow = developed;
        face.object.position.set(-o[0], -o[1], 0);
        if (face.material.transparent !== faint) { face.material.transparent = faint; face.material.alphaToCoverage = !faint; face.material.needsUpdate = true; face.uniforms.uClear.value = faint ? OPEN_OPACITY : 1; }
      }
      const boxOn = this.field && this.mode !== "writing" && this.iso ? (developed && this._isoShows === "developed" ? 1 : 2) : 0;
      pu.uBoxOn.value = boxOn;
      // Where the surface of the dose field shows the whole developed job, every tube lies inside the
      // box and is replaced by it: the batch is skipped in every pass (picture, shadow, mirror image)
      // instead of being sent to the graphics card to be thrown away there. (Its trace inside the
      // glass, a child, stays; so do lines too thin for the field, which are drawn over the surface.)
      // (A page that lends its dose field has the result in a moment: the glass waits for it empty. The lines would be
      // gone again at once, and thousands of them cost a computer without a graphics card seconds.)
      const soon = this._borrowed && developed && !this._devReady && this._isoShows !== "developed";
      this.paths.show(!soon && !(boxOn === 1 && this._whole && !P.tubes), this._unknown > 0 && wash > 0.5);
      if (this.paths.below) this.paths.below.visible = this._below();
      if (this._sunkKey) this._sunkKey.style.display = this._below() ? "" : "none";
      // A page that draws slowly gets no mirror image in the glass: it costs one more picture of the scene.
      if (PACE.slow && this.substrate.mirror) this.substrate.mirror = 0;
      if (this.iso) { this.iso.object.visible = isoOn; this.iso.object.castShadow = developed; }
      if (this.halo) { this.halo.object.visible = this.mode === "dose" && this._isoShows === "dose"; this.halo.object.position.set(-o[0], -o[1], 0); }
      if (this.isoOver) { this.isoOver.object.visible = isoOn && this._hasOver; this.isoOver.object.position.set(-o[0], -o[1], 0); }
      // (Without a graphics card the shadow on the glass is more than half of what a picture of many thousand tubes
      // costs: where two pictures in a row were slow, such a job goes on without it.)
      if (!this._plain && P.n > SHADOW_SEGMENTS && this._heavy(300)) this._plain = true;
      this.paths.object.castShadow = developed && P.n <= LEAN_SEGMENTS && !this._plain;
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

      if (this.tags.length) {
        const show = developed && isoOn && this._isoShows === "developed" && dev >= 1 && !this._tagsOff;
        if (show !== this._tagsOn) { this._tagsOn = show; this.tags.forEach(function (l) { l.show(show); }); }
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
      // A new picture only when something in it changed. While a result is being worked out the picture stays as
      // it is (the status says what happens), and one picture of a large job can take seconds without a graphics card.
      const shows = [u, this._after, this.mode, dev, this._redrawn || 0, (this._labelsOn ? 1 : 0) + (this._tagsOn ? 2 : 0), ringOn ? 1 : 0, this._power.toFixed(3), PACE.slow ? 1 : 0, this._ox, this._oy, begun, this._voxelOf, this._cutSeq || 0].join("|");
      // Where a picture takes long, a result that is on its way is waited for, so that the page draws once and not
      // twice: for a second and a half at most, and for as long as the work takes where one picture costs more than
      // a second. (The objects of the stage that were moved above, and the labels that were shown or hidden, have
      // asked for a picture themselves: that request is taken back. What they show now is in the picture of the result.)
      const wait = this._pending && !st.playing && (this._heavy(1000) || (this._heavy(300) && now() - (this._busyAt || 0) < 1500));
      if (dt > 0 || (shows !== this._shows && !wait)) { this._shows = shows; st.invalidate(); }
      else if (wait && st.rest) st.rest(asked);
    }

    // the line of the main script that an event belongs to (inside an included file: the include line)
    _lineOf(event, fallback) {
      const e = this.P.events[event];
      return e && e.mainLine != null ? e.mainLine : fallback == null ? null : fallback;
    }
    // The same place in words, for the status: "line 4" in the main script, and "line 28 of my-part.gwl" inside an
    // included file, as the run line and the print report of a page name it (not the include line, which says
    // nothing about where in the part the focus is). `src`: the segment or point that is being written, for a
    // job that came without the events of the interpreter.
    _place(event, fallback, src) {
      const e = this.P.events[event];
      if (e && e.file != null && e.line > 0) return placeOf(e.line, e.file);
      if (!e && src && src.file != null && src.line > 0) return placeOf(src.line, src.file);
      return placeOf(this._lineOf(event, fallback), null);
    }
    // The result of the development in words. With a page's result (setOutcome) and the whole job in
    // the picture this is the verdict of the page's report in its short form ("the print stands", "the
    // print stands in part", "nothing stays on the glass", "not judged") with the page's numbers;
    // otherwise the player's own, from its own field. Two significant figures, and nothing that a field
    // too coarse for the lines cannot know. A volume of the page is printed as its report prints it
    // (reportVol). Counted are loose parts only where the page counts them (washedParts, partsCounted) and
    // something stays: where nothing does, everything is loose. The line segments that the verdict's list
    // washes away or leaves open are counted too; a job that is "not judged" gets no volume, and nothing
    // of it is said to wash away. With the
    // time slider before the end of the job the sentence says so: "had the job stopped at ...".
    _verdict(t) {
      const P = this.P, dev = this.developed, own = dev ? dev.stats : null, f = this.field, partial = this.u < 1, box = this.subBox;
      const out = partial ? null : this._outcome();
      const loose = function (n, would) { return n > 0 ? ", " + plural(n, "loose part") + (would ? " would wash away" : " washed away") : ""; };
      const COARSE = "the dose field is too coarse for these lines";
      // ---- the page's result for the whole job
      if (out && !out.pending && (typeof out.keptVolume === "number" || out.resolved === false || typeof out.verdict === "string")) {
        const lead = box ? "developed, whole job: " : "developed: ", K = out.keptVolume;
        const said = { stands: "the print stands", part: "the print stands in part", nothing: "nothing stays on the glass" }[out.verdict];
        // the report reached no verdict ("unknown"): the status says "not judged", for the same reason
        const open = out.verdict === "unknown" || out.verdict === "none" ? "not judged" : "";
        // what the picture shows of the verdict's list: gone, or see-through (not said where nothing stays at all;
        // and where the report counts the loose parts, these are what washed away: the same thing is said once)
        const nothing = out.verdict === "nothing" || (!said && !open && !(K > 0));
        const parts = out.resolved !== false && out.partsCounted !== false && !nothing && !open && out.washedParts > 0;
        const gone = this._gone > 0 && !parts && !open && out.verdict !== "nothing" ? " · " + pieces(this._goneOf[0], this._goneOf[1]) + " washed away" : "";
        const about = typeof out.estimate === "boolean" ? out.estimate : out.resolved === false;      // (the report calls its volume an estimate)
        const maybe = gone + (this._unknown > 0 ? " · " + pieces(this._unknownOf[0], this._unknownOf[1]) + " not known to be attached (drawn see-through)" : "");
        if (out.resolved === false) {
          // The page's report reached a verdict without the field (from the size of the lines, from a fine box
          // of a fill): the status repeats it. And it names what the picture draws see-through.
          // (basis: the report's own word for what its verdict rests on, or a few words of the page)
          const why = typeof out.basis === "string" && out.basis ? (Object.prototype.hasOwnProperty.call(BASIS, out.basis) ? BASIS[out.basis] : out.basis) : "";
          if (said) return lead + said + (K > 0 && out.verdict !== "nothing" ? ", " + (about ? "about " : "") + reportVol(K, about) + " of polymer" : "") +
            " (" + (why || "the report's reading: " + COARSE) + ")" + maybe;
          if (K > 0 && !open) return lead + "about " + reportVol(K, true) + " of polymer stay (an estimate: " + COARSE + ")" + maybe;
          return lead + (open ? open + ": " : "") + COARSE + " to say what stays" + maybe;
        }
        // The page's field follows the lines. With the report's verdict the status is that verdict and the
        // numbers of the page's development; a job the report calls empty gets no volume (a film that the
        // report does not count is no polymer that stays).
        if (said || open) {
          const some = K > 0 && !nothing && !open;
          let text = lead + (said || open + ": see the print report") + (some ? ", " + (about ? "about " : "") + reportVol(K, about) + " of polymer" : "") + (parts ? loose(out.washedParts, false) : "");
          if (some && out.overVolume > 0) text += ", " + reportVol(out.overVolume, about) + " damaged by over-exposure";
          return text + maybe;
        }
        // (a page that gave numbers and no verdict)
        let text = lead + (K > 0 ? (about ? "about " : "") + reportVol(K, about) + " of polymer stay" : "nothing stays on the glass") + (parts ? loose(out.washedParts, false) : "");
        if (K > 0 && out.overVolume > 0) text += ", " + reportVol(out.overVolume, about) + " damaged by over-exposure";
        return text + maybe;
      }
      // ---- the player's own numbers
      const lead = partial ? "had the job stopped at " + fmtTime(t) + ": " : box ? "developed, detail view: " : "developed: ";
      if (!P.n) return "developed: nothing was exposed, the glass is empty";
      if (!own) return partial ? lead + "only what was written by then would be there" : "developed" + (P.under ? ": lines below the threshold are gone" : "");
      const where = box ? " inside the framed box" : "", K = own.keptVolume, sees = f.resolved !== false, rough = P.tubes > 0 || !sees;
      // (The player's own print report of this development, for the whole job in its whole field: a job that
      // report calls empty gets no volume here either, such as a film on the glass that it does not count; and
      // where it names what washes away without counting its pieces, the status counts no loose parts.)
      const mine = !partial && !box && this.report && this.report[0] && this.report[0].code === "verdict" ? this.report[0].facts : null;
      const empty = !!mine && mine.verdict === "nothing" && mine.keptVolume === 0, counted = !(mine && mine.partsCounted === false);
      let text;
      if (K > 0 && !empty) text = lead + (rough ? "about " : "") + fmtVol2(K) + (partial ? " would stay" : " of polymer stay") + where;
      else if (dev.thinHeld > 0) text = lead + "only lines too thin for a volume " + (partial ? "would stay" : "stay") + where;
      else if (!sees) return lead + COARSE + " to say what " + (partial ? "would stay" : "stays");
      else text = lead + (partial ? "nothing would stay" : "nothing stays") + (box ? where : " on the glass");
      if (sees && counted && K > 0 && !empty) text += loose(own.washedParts, partial);      // (beside "nothing stays" no part is counted: everything is loose)
      if (dev.thinWashed > 0) text += ", " + plural(dev.thinWashed, "thin line") + (partial ? " would wash away" : " washed away");
      if (own.overVolume > 0 && K > 0) text += ", " + fmtVol2(own.overVolume) + " damaged by over-exposure";
      return text;
    }
    // The status of the Dose view when the job is written. The surface shown is that of the summed
    // net dose; the count is of the exposures that reach the threshold on their own, outside the
    // glass. Where none does, the dose field says whether they reach it together (`known`: it is
    // filled; a framed box knows only its own inside and never says "nothing hardens").
    _doseWords(known) {
      const P = this.P, job = this.job, n = P.n, ns = job.segments.length, nd = job.dots.length, own = P.own;
      const what = ns && nd ? "exposure" : ns ? "segment" : "point", lead = "dose above the threshold: ";
      if (P.sunk === n) return "no dose above the threshold: " + exposures(ns, nd) + ", all inside the glass, where nothing hardens";
      if (own === n) return lead + exposures(ns, nd) + ", still in the liquid";
      if (own > 0) return lead + own + " of " + plural(n, what) + " on " + (own === 1 ? "its" : "their") + " own, still in the liquid";
      let hard = false;
      if (known && this.field) { const d = this.field.data; for (let i = 0; i < d.length && !hard; i++) hard = d[i] >= 1; }
      const none = lead + "0 of " + plural(n, what);
      if (hard) return none + " on " + (n === 1 ? "its" : "their") + " own, but together they reach it in places, still in the liquid";
      return none + (known && !this.subBox ? ", nothing hardens" : " on " + (n === 1 ? "its" : "their") + " own");
    }
    _words(t, entry, writing, developed, dev) {
      const st = this.stage, job = this.job, P = this.P, u = this.u;
      let text, dot = "accent", key;
      if (developed) {
        // While a result is being worked out the status says so, whatever was there the moment
        // before: after a jump of the slider the old sentence would be a false statement about the job.
        const out = this._outcome(), busy = !!this.field && !this._devReady, waits = !busy && dev >= 1 && u >= 1 && !!out && out.pending === true;
        key = "dev" + (busy ? "b" + (this._share >= 0 ? this._share : "") : waits ? "w" : dev >= 1 ? 2 : 1) + this._devAt + "|" + (u < 1 ? u.toFixed(5) : 1) + "|" + (this._outSeq || 0);
        if (key !== this._key) {
          if (busy || waits) text = "working out what hardened…" + (busy && this._share >= 0 ? " " + this._share + " %" : "");
          else if (dev < 1) text = "developing: the liquid resist is washed out";
          else text = this._verdict(t) + (this.stopped && u >= 1 ? " · the job stops" + (this.stopped.where ? " at " + this.stopped.where : " early") : "");
          dot = busy || waits || dev < 1 ? "resist" : "accent";
        }
      } else if (u >= 1) {
        // (the Dose view: whether weak exposures harden together is known when the dose field is filled)
        const dose = this.mode === "dose", known = !dose || !this.field || !this._pending;
        key = "end" + this.mode + (known ? "" : "?");
        if (key !== this._key) {
          text = !P.n ? "nothing is exposed in this job: the glass stays empty" : dose ? this._doseWords(known)
            : "written: " + exposures(job.segments.length, job.dots.length) + (P.sunk === P.n ? ", all inside the glass: nothing hardened" : ", still in the liquid");
          if (P.sunk && P.sunk < P.n) text += " (" + P.sunk + " inside the glass: nothing hardened there)";
          if (this.stopped) text += " · the job stops here" + (this.stopped.where ? ", " + this.stopped.where : "");
        }
        dot = "resist";
      } else if (writing >= 0) {
        const s = P.src[writing], isDot = P.dot[writing] === 1, at = this._place(s.event, s.line, s);
        key = "w" + (isDot ? "d" : "s") + at + "|" + num(s.power) + "|" + (isDot ? s.exposure : s.speed) + s.state + P.glass[writing];
        if (key !== this._key) {
          text = (isDot ? "exposing a point" : "writing") + (at ? " · " + at : "") + " · " + num(s.power) + " %" + (isDot ? " · " + num(s.exposure) + " ms" : " · " + num(s.speed) + " µm/s");
          if (P.glass[writing]) text += " · inside the glass: nothing hardens here";
          else if (s.state === "under") text += " · below the threshold";
          else if (s.state === "over") text += " · above the damage limit";
        }
        dot = P.glass[writing] ? "mute" : "laser";
      } else if (entry) {
        const e = P.events[entry.event];
        key = entry.kind + entry.event;
        if (key !== this._key) {
          if (entry.kind === "interface") text = "finding the interface: where the glass ends and the resist begins";
          else if (entry.kind === "stage") text = e && e.type === "zdrive" ? zStep(e, this._next < P.n && P.glass[this._next] === 1) : "the stage moves the sample" + (e && e.from && e.to ? " by " + fmtLen(Math.hypot(e.to[0] - e.from[0], e.to[1] - e.from[1])) : "") + "; the beam stays";
          else if (entry.kind === "wait") text = "waiting" + (e && e.seconds ? " " + fmtTime(e.seconds) : "");
          else text = "jump, laser off";
          if (entry.line != null && entry.kind !== "jump") text += " · " + this._place(entry.event, entry.line, null);
        }
        dot = entry.kind === "interface" ? "glow" : "mute";
      } else { key = "idle"; text = "ready"; dot = "mute"; }
      // (under a card of showProblem the picture is that of the last job that ran, not of the job in the editor)
      if (key !== this._key) { this._key = key; if (text !== undefined) { if (this.problem) text = "the last job that ran · " + text; st.status(text, dot); this._said = text; } }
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
      // the second line: how the clock on screen relates to the machine, and how long the laser is on
      const pace = paceWords(this.D / this.speed, job.duration);
      if (pace !== this._paceSaid) {
        this._paceSaid = pace;
        this.hudPace.textContent = pace;
      }
      if (!this._smallSet) {
        this._smallSet = true;
        this.hudStop.textContent = this.stopped ? "the job stops " + (this.stopped.where ? "at " + this.stopped.where : "early") + ": shown up to there" : "";
        this.hudSmall.textContent = "laser on " + fmtTime(job.writeTime || 0) + (job.length ? " · " + fmtLen(job.length) + " path" : "");
        const c = this.section;
        st.describe("A 3D view of a print job in two-photon lithography" + (c ? ", cut open at " + c.axis + " = " + num(c.at) + " µm" : "") + ": " + (job.segments.length ? plural(job.segments.length, "line segment") : plural(job.dots.length, "point exposure")) +
          ", written in " + fmtTime(job.duration) + " on the job clock. The glass is at the bottom and z points up from it. Drag to turn it, use the buttons below to play it and to see the dose and the developed print.");
      }
    }

    dispose() {
      if (this._disposed) return;
      this._disposed = true;
      this._loadId++;
      clearTimeout(this._timer); clearTimeout(this._fineTimer);
      if (this.paths) { this.paths.dispose(); this.paths = null; }
      if (this.face) { this.face.free(); this.face = null; }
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

  // Where and why a job stopped before its end (result.stoppedAt of GWL.run): the line of the main
  // script (line), the place in words (where: "line 35 of my-part.gwl" when the job stopped inside an
  // included file, as the run line and the report of a page say it; file: that file, or null), and the
  // message of the error or of the simulator's own limit.
  function stopOf(result, problem) {
    const at = result.stoppedAt || {}, list = result.problems || [];
    const p = problem || list.filter(function (q) { return q.code === at.code && q.level !== "note"; })[0] || null;
    const line = at.mainLine || at.line || (p && p.line) || null;
    const inFile = at.line > 0 ? (at.file != null ? at : null) : p && p.line > 0 && p.file != null ? p : null;
    return { line: line, file: inFile ? inFile.file : null, where: inFile ? placeOf(inFile.line, inFile.file) : placeOf(line, null),
      code: at.code || (p && p.code) || "", level: p ? p.level : "warning", message: p ? p.message || "" : "" };
  }

  /* ------------------------------------------ the parts of a developed field --- */

  // The connected parts (through the six neighbours) of all hardened samples of a developed field.
  // label: 0, or the number of the part (from 1); size[l]: its samples; own[l]: 1 when the player's
  // own development keeps it (a part is kept or washed as a whole).
  function partsOf(dev, f) {
    const nx = f.dims[0], ny = f.dims[1], nz = f.dims[2], nxy = nx * ny, n = nxy * nz;
    const kept = dev.kept, washed = dev.washed, label = new Int32Array(n), stack = new Int32Array(n), size = [0], own = [0];
    let parts = 0;
    for (let i = 0; i < n; i++) {
      if (label[i] || !(kept[i] > 0 || washed[i] > 0)) continue;
      const l = ++parts;
      let top = 0, count = 0, m;
      label[i] = l; stack[top++] = i;
      while (top > 0) {
        const c = stack[--top], z = (c / nxy) | 0, r = c - z * nxy, y = (r / nx) | 0, x = r - y * nx;
        count++;
        if (x > 0) { m = c - 1; if (!label[m] && (kept[m] > 0 || washed[m] > 0)) { label[m] = l; stack[top++] = m; } }
        if (x < nx - 1) { m = c + 1; if (!label[m] && (kept[m] > 0 || washed[m] > 0)) { label[m] = l; stack[top++] = m; } }
        if (y > 0) { m = c - nx; if (!label[m] && (kept[m] > 0 || washed[m] > 0)) { label[m] = l; stack[top++] = m; } }
        if (y < ny - 1) { m = c + nx; if (!label[m] && (kept[m] > 0 || washed[m] > 0)) { label[m] = l; stack[top++] = m; } }
        if (z > 0) { m = c - nxy; if (!label[m] && (kept[m] > 0 || washed[m] > 0)) { label[m] = l; stack[top++] = m; } }
        if (z < nz - 1) { m = c + nxy; if (!label[m] && (kept[m] > 0 || washed[m] > 0)) { label[m] = l; stack[top++] = m; } }
      }
      size.push(count); own.push(kept[i] > 0 ? 1 : 0);
    }
    return { label: label, n: parts, size: size, own: own };
  }
  // Write a verdict per part (keep[l]: 1 stays, 0 washes away) into the developed field and count
  // again. Returns the volume that changed sides.
  function settle(dev, f, pr, keep) {
    const kept = dev.kept, washed = dev.washed, label = pr.label, vol = f.cell[0] * f.cell[1] * f.cell[2];
    let k = 0, w = 0, moved = 0, loose = 0;
    for (let l = 1; l <= pr.n; l++) if (!keep[l]) loose++;
    for (let c = 0; c < label.length; c++) {
      const l = label[c];
      if (!l) continue;
      const was = kept[c] > 0, v = was ? kept[c] : washed[c];
      if (keep[l]) { kept[c] = v; washed[c] = 0; k++; if (!was) moved++; } else { washed[c] = v; kept[c] = 0; w++; if (was) moved++; }
    }
    dev.stats.keptVolume = k * vol; dev.stats.washedVolume = w * vol; dev.stats.washedParts = loose;
    return moved * vol;
  }
  // The lines of a hatched fill that harden together, as far as a framed box can tell (a job too large for a
  // fine field of the whole). Such lines are found as the model finds a hatch (PrintSim, "A hatched fill"):
  // level, parallel, written one after the other with one power and one speed at one distance, and that
  // distance at most 1.5 w0, where lines are meant to merge (the rods of a woodpile or a grating are no fill).
  // A recipe holds when the box keeps polymer along at least nine of ten of its lines that cross the box (eight
  // or more). Every line of that recipe at that distance from its neighbour, inside the box or not, then
  // belongs to the fill: what the box shows of a fill is taken for the same fill beside it. Lines that are
  // below the threshold alone are part of it like the others. Returns { merged, loose, count } as
  // Player._merge wants it, or null.
  function ownFill(P, f, dev, goal, w0) {
    const n = P.n, b = f.box, kept = dev.kept, nx = f.dims[0], ny = f.dims[1], nz = f.dims[2];
    const held = function (x, y, z) {           // polymer that stays at this place, or one sample beside it?
      const i = Math.round((x - b[0][0]) / f.cell[0]), j = Math.round((y - b[0][1]) / f.cell[1]), k = Math.round((z - b[0][2]) / f.cell[2]);
      for (let c = -1; c <= 1; c++) for (let q = -1; q <= 1; q++) for (let a = -1; a <= 1; a++) {
        const ii = i + a, jj = j + q, kk = k + c;
        if (ii >= 0 && jj >= 0 && kk >= 0 && ii < nx && jj < ny && kk < nz && kept[ii + nx * (jj + ny * kk)] > 0) return true;
      }
      return false;
    };
    const near = new Float32Array(n).fill(Infinity), keys = new Array(n);
    let p = -1, pux = 0, puy = 0;
    for (let k = 0; k < n; k++) {
      if (P.glass[k] || P.dot[k] || P.text[k]) continue;
      const dx = P.B[3 * k] - P.A[3 * k], dy = P.B[3 * k + 1] - P.A[3 * k + 1], L = Math.hypot(dx, dy);
      if (Math.abs(P.B[3 * k + 2] - P.A[3 * k + 2]) > 1e-6 || !(L > 1e-6)) continue;
      const ux = dx / L, uy = dy / L, s = P.src[k];
      keys[k] = Math.round((s.power || 0) * 200) + "|" + Math.round(s.speed || 0);
      if (p >= 0 && keys[p] === keys[k] && Math.abs(P.A[3 * k + 2] - P.A[3 * p + 2]) < 1e-6 && Math.abs(ux * puy - uy * pux) < 1e-3) {
        const d = Math.abs((P.A[3 * k] - P.A[3 * p]) * uy - (P.A[3 * k + 1] - P.A[3 * p + 1]) * ux);
        if (d > 1e-4) { if (d < near[k]) near[k] = d; if (d < near[p]) near[p] = d; }
      }
      p = k; pux = ux; puy = uy;
    }
    const groups = {};
    for (let k = 0; k < n; k++) {
      if (!keys[k] || near[k] === Infinity || P.t1[k] > goal) continue;      // (what is not written yet at this moment says nothing)
      const z = P.A[3 * k + 2];
      if (z < b[0][2] || z > b[1][2]) continue;
      // the piece of the line inside the box (from u0 to u1 of its length), and seven places along it
      const ax = P.A[3 * k], ay = P.A[3 * k + 1], dx = P.B[3 * k] - ax, dy = P.B[3 * k + 1] - ay;
      let u0 = 0, u1 = 1;
      for (let c = 0; c < 2; c++) {
        const o = c ? ay : ax, d = c ? dy : dx, lo = b[0][c], hi = b[1][c];
        if (Math.abs(d) < 1e-9) { if (o <= lo || o >= hi) u1 = -1; continue; }
        const t0 = (lo - o) / d, t1 = (hi - o) / d;
        u0 = Math.max(u0, Math.min(t0, t1)); u1 = Math.min(u1, Math.max(t0, t1));
      }
      if (!((u1 - u0) * Math.hypot(dx, dy) > 4 * Math.max(f.cell[0], f.cell[1]))) continue;
      let hit = 0;
      for (let q = 0; q < 7; q++) { const u = u0 + (u1 - u0) * (q + 0.5) / 7; if (held(ax + dx * u, ay + dy * u, Math.max(0, z))) hit++; }
      const g = groups[keys[k]] || (groups[keys[k]] = { total: 0, held: 0, pitch: [] });
      g.total++;
      if (hit >= 6) { g.held++; g.pitch.push(near[k]); }
    }
    let merged = null, loose = null, count = 0;
    Object.keys(groups).forEach(function (key) {
      const g = groups[key];
      if (g.total < 8 || g.held < 0.9 * g.total) return;
      g.pitch.sort(function (x, y) { return x - y; });
      const a = g.pitch[g.pitch.length >> 1], tol = 0.25 * a + 1e-3, mine = [], zs = [], seen = {};
      if (a > 1.5 * w0) return;
      for (let k = 0; k < n; k++) {
        if (keys[k] !== key || Math.abs(near[k] - a) > tol) continue;
        mine.push(k);
        const zk = Math.round(P.A[3 * k + 2] * 1e4);
        if (!seen[zk]) { seen[zk] = 1; zs.push(zk / 1e4); }
      }
      zs.sort(function (x, y) { return x - y; });
      const gaps = [];
      for (let i = 1; i < zs.length; i++) gaps.push(zs[i] - zs[i - 1]);
      gaps.sort(function (x, y) { return x - y; });
      const layer = gaps.length ? gaps[gaps.length >> 1] : 0;
      if (!merged) { merged = new Float32Array(2 * n); loose = new Uint8Array(n); }
      mine.forEach(function (k) { if (!(merged[2 * k] > 0)) count++; merged[2 * k] = 0.55 * a; merged[2 * k + 1] = layer > 0 ? 0.55 * layer : P.dim0[2 * k + 1]; });
    });
    return count ? { merged: merged, loose: loose, count: count } : null;
  }
  // In a box that shows only a part of the job, polymer that reaches a side or the top of the box
  // goes on outside it, where the picture cannot follow: it counts as attached. (The rule of a
  // player that knows nothing but its own box; with a page's result see agree.)
  function rescue(dev, f) {
    const pr = partsOf(dev, f);
    if (!pr.n) return;
    const nx = f.dims[0], ny = f.dims[1], nz = f.dims[2], nxy = nx * ny, label = pr.label, keep = Int8Array.from(pr.own);
    let i, j, k;
    for (k = 0; k < nz; k++) for (j = 0; j < ny; j++) { keep[label[nx * (j + ny * k)]] = 1; keep[label[nx - 1 + nx * (j + ny * k)]] = 1; }
    for (k = 0; k < nz; k++) for (i = 0; i < nx; i++) { keep[label[i + nxy * k]] = 1; keep[label[i + nx * (ny - 1) + nxy * k]] = 1; }
    for (j = 0; j < ny; j++) for (i = 0; i < nx; i++) keep[label[i + nx * j + nxy * (nz - 1)]] = 1;
    dev.rescued = settle(dev, f, pr, keep);
  }
  // The page's development is the truth for the picture too. Every connected part of hardened
  // polymer in the player's own field stays when the page keeps polymer at a tenth or more of its
  // samples, and washes away otherwise. `demote`: a part the player's own field holds may be taken
  // away (the whole job, and a page whose field follows the lines); without it parts are only added,
  // which is the "rescue" of a framed box by what the page confirms. Returns the volume that changed sides.
  function agree(dev, f, keptAt, demote) {
    const pr = partsOf(dev, f);
    if (!pr.n) return 0;
    const nx = f.dims[0], nxy = nx * f.dims[1], label = pr.label, yes = new Int32Array(pr.n + 1), keep = new Int8Array(pr.n + 1);
    const bx = f.box[0][0], by = f.box[0][1], bz = f.box[0][2], cx = f.cell[0], cy = f.cell[1], cz = f.cell[2];
    for (let c = 0; c < label.length; c++) {
      const l = label[c];
      if (!l) continue;
      const z = (c / nxy) | 0, r = c - z * nxy, y = (r / nx) | 0, x = r - y * nx;
      if (keptAt(bx + x * cx, by + y * cy, bz + z * cz)) yes[l]++;
    }
    for (let l = 1; l <= pr.n; l++) keep[l] = yes[l] > 0 && yes[l] >= 0.1 * pr.size[l] ? 1 : pr.own[l] && !demote ? 1 : 0;
    return settle(dev, f, pr, keep);
  }

  // The verdict of a page's report, line by line (fates: one entry per job.segments, 1 stays, 0 washes away,
  // 2 not known; dotFates: the same per job.dots; either may be null), is the truth for the surface too. Every
  // connected part of hardened polymer in the player's own field follows the exposures that run through it:
  // samples are taken along each segment inside the field, one at each point, and a part stays when they are those
  // of exposures that stay, and goes when they are those of exposures that wash away. Where both kinds run
  // through one part (layers that the samples of this field show as touching, and that the report knows not to)
  // the part is divided: every sample goes with the exposure it is nearest to, counted in steps from sample to
  // sample. A part that no exposure with a verdict runs through keeps what the player's own development said.
  // Returns the volume that changed sides.
  function byLines(dev, f, P, fates, dotFates, goal) {
    const pr = partsOf(dev, f);
    if (!pr.n) return 0;
    const nx = f.dims[0], ny = f.dims[1], nz = f.dims[2], nxy = nx * ny, label = pr.label, b = f.box, cell = f.cell;
    const yes = new Int32Array(pr.n + 1), no = new Int32Array(pr.n + 1), keep = new Int8Array(pr.n + 1), step = Math.min(cell[0], cell[1]);
    // the sample of hardened polymer at this place, or beside it (-1: none)
    const at = function (x, y, z) {
      const i = Math.round((x - b[0][0]) / cell[0]), j = Math.round((y - b[0][1]) / cell[1]), k = Math.round((z - b[0][2]) / cell[2]);
      if (i >= 0 && j >= 0 && k >= 0 && i < nx && j < ny && k < nz && label[i + nx * j + nxy * k]) return i + nx * j + nxy * k;
      for (let c = -1; c <= 1; c++) for (let q = -1; q <= 1; q++) for (let a = -1; a <= 1; a++) {
        const ii = i + a, jj = j + q, kk = k + c;
        if (ii >= 0 && jj >= 0 && kk >= 0 && ii < nx && jj < ny && kk < nz && label[ii + nx * jj + nxy * kk]) return ii + nx * jj + nxy * kk;
      }
      return -1;
    };
    const inside = [];                       // the exposures with a verdict that run through the field: [k, u0, u1, fate]
    for (let k = 0; k < P.n; k++) {
      const sg = P.seg[k], fate = sg >= 0 ? (fates ? fates[sg] : 2) : (dotFates ? dotFates[-1 - sg] : 2);
      if (P.glass[k] || P.t0[k] > goal || !(fate <= 1)) continue;
      const ax = P.A[3 * k], ay = P.A[3 * k + 1], az = P.A[3 * k + 2], d = [P.B[3 * k] - ax, P.B[3 * k + 1] - ay, P.B[3 * k + 2] - az], o = [ax, ay, az];
      // the piece of the segment inside the field (from u0 to u1 of its length)
      let u0 = 0, u1 = 1;
      for (let c = 0; c < 3 && u1 >= u0; c++) {
        const lo = b[0][c] - cell[c], hi = b[1][c] + cell[c];
        if (Math.abs(d[c]) < 1e-9) { if (o[c] < lo || o[c] > hi) u1 = -1; continue; }
        const t0 = (lo - o[c]) / d[c], t1 = (hi - o[c]) / d[c];
        u0 = Math.max(u0, Math.min(t0, t1)); u1 = Math.min(u1, Math.max(t0, t1));
      }
      if (u1 < u0) continue;
      const m = clamp(Math.ceil((u1 - u0) * Math.hypot(d[0], d[1], d[2]) / step), 1, 24), tally = fate === 1 ? yes : no;
      for (let q = 0; q <= m; q++) {
        const u = u0 + (u1 - u0) * q / m, c = at(ax + d[0] * u, ay + d[1] * u, Math.max(0, az + d[2] * u));
        if (c >= 0) tally[label[c]]++;
      }
      inside.push([k, u0, u1, fate]);
    }
    let split = false;
    for (let l = 1; l <= pr.n; l++) { keep[l] = yes[l] + no[l] === 0 ? pr.own[l] : yes[l] > 0 ? 1 : 0; if (yes[l] > 0 && no[l] > 0) split = true; }
    if (!split) return settle(dev, f, pr, keep);
    // parts with both kinds: from the samples on the lines outwards, step by step; what the lines that wash away reach first becomes a part of its own
    const n = label.length, near = new Uint8Array(n), queue = new Int32Array(n), gone = new Int32Array(pr.n + 1), more = Array.from(keep);
    let tail = 0, parts = pr.n;
    inside.forEach(function (e) {
      const k = e[0], dx = P.B[3 * k] - P.A[3 * k], dy = P.B[3 * k + 1] - P.A[3 * k + 1], dz = P.B[3 * k + 2] - P.A[3 * k + 2];
      const m = clamp(Math.ceil((e[2] - e[1]) * Math.hypot(dx, dy, dz) / step), 1, 4000);
      for (let q = 0; q <= m; q++) {
        const u = e[1] + (e[2] - e[1]) * q / m, c = at(P.A[3 * k] + dx * u, P.A[3 * k + 1] + dy * u, Math.max(0, P.A[3 * k + 2] + dz * u));
        if (c < 0 || near[c] || !(yes[label[c]] > 0 && no[label[c]] > 0)) continue;
        near[c] = e[3] === 1 ? 1 : 2; queue[tail++] = c;
      }
    });
    const step1 = function (c, m) { if (!near[m] && label[m] === label[c]) { near[m] = near[c]; queue[tail++] = m; } };
    for (let head = 0; head < tail; head++) {
      const c = queue[head], z = (c / nxy) | 0, r = c - z * nxy, y = (r / nx) | 0, x = r - y * nx;
      if (x > 0) step1(c, c - 1); if (x < nx - 1) step1(c, c + 1);
      if (y > 0) step1(c, c - nx); if (y < ny - 1) step1(c, c + nx);
      if (z > 0) step1(c, c - nxy); if (z < nz - 1) step1(c, c + nxy);
    }
    for (let c = 0; c < n; c++) {
      if (near[c] !== 2) continue;
      const l = label[c];
      if (!gone[l]) { gone[l] = ++parts; more.push(0); }
      label[c] = gone[l];
    }
    pr.n = parts;
    return settle(dev, f, pr, more);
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
    return player.load(o.script != null ? o.script : o.job, o.field ? { field: o.field } : null);      // (load() forgets the field of the job before)
  };
  // Every picture is drawn with the glass at the bottom and z pointing up from it, for every
  // objective (pages and tests may read this). player.flip only says "dip-in configuration".
  PrintLab.player.GLASS_DOWN = true;
  // what one picture costs on this computer, measured while players run ({ ms, slow }): see PLAYER.md, "Speed"
  PrintLab.player.pace = PACE;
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
