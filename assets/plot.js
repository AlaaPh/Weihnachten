// The shared 2D chart of the DLW course: window.Plot. Plain canvas, no dependency.
// Load it after assets/common.js. The reference with examples is assets/PLOT.md, and
// tools/demo/plot.html shows five charts of the course made with it.
//
//   const plot = Plot.create(canvas, { x: { label, unit, min, max }, y: { ... }, aspect: 0.5 });
//   plot.curve((x) => Math.exp(-x * x), { name: "dose", color: "dose", label: "dose" });
//   plot.hline(0.5, { label: "threshold" });
//   plot.set("dose", (x) => 2 * Math.exp(-x * x), { animate: true });   // from a slider
//
// How it is built, from top to bottom of this file:
//   colours, numbers and ticks      small helpers
//   create()                        one chart: scales, text, its parts and the functions that add
//                                   and change them, geometry (the size of the canvas, where
//                                   everything goes), labels (the places a label may take and
//                                   how one is chosen), the picture, the crosshair with its
//                                   readout, when to draw, and what readers get who do not see
//                                   the picture
//   link()                          charts that share their x-axis
// A chart is drawn only when something changed (there is no loop running all the time), never
// while it is scrolled out of view, and without any tweening when the visitor asked the system
// for reduced motion: the same conventions as Anim.loop in assets/common.js.
(function () {
  "use strict";

  const SANS = "'Instrument Sans', system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";
  const MONO = "'IBM Plex Mono', ui-monospace, 'SF Mono', Menlo, Consolas, monospace";

  // ------------------------------------------------------------------ colours
  // The colours come from the look (assets/style.css) through Anim.color, so a chart changes with
  // the look. What a colour means in the course:
  //   laser    red           the laser and its intensity: the only red thing in a picture
  //   dose     amber         the dose in the resist (the colour of the liquid resist)
  //   polymer  violet        hardened polymer, in the shade
  //   white    violet-white  hardened polymer, in the light
  //   teal, sea              a further quantity that is none of the above
  //   ink, mute, line, glow  text, quiet text and reference lines, hairlines, the laser's halo
  // Dashed lines are thresholds and limits, whatever their colour.
  // Not from the look, but defined in this file: white, teal and sea (EXTRA below), the tint of
  // the grid and of the axis, and the readout box of the crosshair (see PLOT.md).
  const LOOK = {
    stage: ["--stage", "#0a0d1b"],       // the dark stage behind every chart
    laser: ["--laser", "#ff2e5f"], glow: ["--glow", "#ff7a9a"], resist: ["--resist", "#f2c94c"],
    accent: ["--accent", "#8f97ff"], ink: ["--ink", "#eceef8"], mute: ["--mute", "#9ba2c4"], line: ["--line", "#252b4e"],
  };
  const ALIAS = { dose: "resist", polymer: "accent" };
  const EXTRA = { white: "#e8ebff", teal: "#4ad0ba", sea: "#1d97a2" };
  // The order in which curves without a colour of their own are coloured. The six colours stay
  // apart for readers with red-green colour blindness (checked for every pair, see PLOT.md).
  const SERIES = ["polymer", "teal", "dose", "white", "sea", "laser"];

  function color(name) {
    const key = ALIAS[name] || name;
    if (LOOK[key]) {
      const prop = LOOK[key][0];
      const known = getComputedStyle(document.documentElement).getPropertyValue(prop).trim() !== "";
      return known && window.Anim && Anim.color ? Anim.color(prop) : LOOK[key][1];
    }
    return EXTRA[key] || name || LOOK.ink[1];   // anything else is taken as a CSS colour
  }

  // Any CSS colour as [r, g, b], so that it can be drawn half transparent: the browser paints one
  // pixel with it and the pixel is read back.
  const triples = new Map();
  let probe = null;
  function triple(css) {
    if (!triples.has(css)) {
      if (!probe) probe = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
      probe.canvas.width = probe.canvas.height = 1;
      probe.fillStyle = "#000";
      probe.fillStyle = css;
      probe.fillRect(0, 0, 1, 1);
      const d = probe.getImageData(0, 0, 1, 1).data;
      triples.set(css, [d[0], d[1], d[2]]);
    }
    return triples.get(css);
  }
  function rgba(css, alpha) {
    const c = Array.isArray(css) ? css : triple(css);
    return "rgba(" + c[0] + "," + c[1] + "," + c[2] + "," + alpha + ")";
  }

  // ------------------------------------------------------------------ numbers and ticks
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const ease = (u) => (u <= 0 ? 0 : u >= 1 ? 1 : 1 - Math.pow(1 - u, 3));   // fast at first, then settling
  const minus = (s) => s.replace("-", "\u2212");                             // a real minus sign

  function fixed(v, decimals) {
    const s = v.toFixed(decimals);
    return minus(Number(s) === 0 ? (0).toFixed(decimals) : s);
  }
  // Three significant digits: 0.563, 12.4, 144, 1223.
  function short(v) {
    if (!isFinite(v)) return "\u2013";
    if (v === 0) return "0";
    return fixed(v, clamp(2 - Math.floor(Math.log10(Math.abs(v))), 0, 8));
  }
  // A label without its mark-up, for screen readers and tables: "z_R" is read "zR", "I^2" is "I2".
  const plain = (s) => String(s).replace(/([^\s_^])[_^]\{([^}]*)\}/g, "$1$2").replace(/([^\s_^])[_^](?=[\u2212\-+]?[A-Za-z0-9])/g, "$1");
  // A round step (1, 2 or 5 times a power of ten) that cuts a span into about `count` parts.
  function niceStep(span, count) {
    const raw = span / Math.max(1, count), power = Math.pow(10, Math.floor(Math.log10(raw))), m = raw / power;
    return (m < 1.5 ? 1 : m < 3 ? 2 : m < 7 ? 5 : 10) * power;
  }
  function linearTicks(lo, hi, count) {
    if (!(hi > lo)) return [];
    const step = niceStep(hi - lo, count), decimals = clamp(-Math.floor(Math.log10(step) + 1e-9), 0, 8), out = [];
    for (let i = Math.ceil(lo / step - 1e-6); i * step <= hi + step * 1e-6; i++) out.push({ v: i * step, text: fixed(i * step, decimals) });
    return out;
  }
  // On a logarithmic axis: 1, 2, 5, 10, 20 ... when there is room, otherwise the powers of ten.
  function logTicks(lo, hi, count) {
    if (!(lo > 0 && hi > lo)) return [];
    const k0 = Math.floor(Math.log10(lo)), k1 = Math.ceil(Math.log10(hi));
    let out = [];
    [[1, 2, 5], [1, 3], [1]].some(function (set) {
      out = [];
      for (let k = k0; k <= k1; k++) set.forEach(function (m) {
        const v = m * Math.pow(10, k);
        if (v >= lo * 0.999999 && v <= hi * 1.000001) out.push({ v: v, text: minus(String(Number(v.toPrecision(6)))) });
      });
      return out.length <= count + 1;
    });
    while (out.length > count + 1 && out.length > 2) out = out.filter(function (t, i) { return i % 2 === 0; });
    return out;
  }

  // Where is f(x) at or above a level between x0 and x1? Returns the stretches as [[a, b], ...]:
  // for "the resist hardens where the dose is above the threshold".
  function above(f, level, x0, x1, steps) {
    const n = steps || 600, g = function (x) { return f(x) - level; }, out = [];
    let xa = x0, ga = g(x0), start = ga >= 0 ? x0 : null;
    for (let i = 1; i <= n; i++) {
      const xb = x0 + (x1 - x0) * i / n, gb = g(xb);
      if ((ga >= 0) !== (gb >= 0)) {
        let lo = xa, hi = xb;                      // the crossing lies between them: halve the stretch
        for (let k = 0; k < 40; k++) { const mid = (lo + hi) / 2; if ((g(mid) >= 0) === (ga >= 0)) lo = mid; else hi = mid; }
        const root = (lo + hi) / 2;
        if (gb >= 0) start = root; else { out.push([start, root]); start = null; }
      }
      xa = xb; ga = gb;
    }
    if (start !== null) out.push([start, x1]);
    return out;
  }

  // The little CSS a chart needs, added to the page once.
  function addStyle() {
    if (document.getElementById("plot-style")) return;
    const style = document.createElement("style");
    style.id = "plot-style";
    style.textContent =
      "canvas.plot{display:block;width:100%;touch-action:pan-y;cursor:crosshair;-webkit-tap-highlight-color:transparent}" +
      // inside a stage (.animation) the stage shows through; a chart that stands alone gets a stage of its own
      ".animation canvas.plot{background:none}" +
      // (the same stage as .animation in assets/style.css, from the same tokens; the values after the commas are the fallback)
      "canvas.plot.plot-alone{background:radial-gradient(120% 90% at 50% 0%,#171d42 0%,var(--stage,#0a0d1b) 62%);border-radius:16px;box-shadow:0 0 0 1px var(--stage-line,#232a4d)}" +
      // the focus ring of the site (:focus-visible in assets/style.css), on the rounded corners of a chart
      "canvas.plot:focus-visible{outline:2px solid var(--laser,#ff2e5f);outline-offset:2px;border-radius:12px}" +
      ".plot-live{position:absolute;width:1px;height:1px;margin:-1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}" +
      "table.plot-table{border-collapse:collapse;font:400 13px/1.5 " + MONO + ";font-variant-numeric:tabular-nums}" +
      "table.plot-table caption{caption-side:top;text-align:left;font:500 13.5px/1.4 " + SANS + ";padding-bottom:6px}" +
      "table.plot-table th{font:500 13px/1.4 " + SANS + ";text-align:right;padding:4px 14px 4px 0;border-bottom:1px solid currentColor}" +
      "table.plot-table td{text-align:right;padding:3px 14px 3px 0}";
    document.head.appendChild(style);
  }

  // ------------------------------------------------------------------ one chart
  function create(target, options) {
    const canvas = typeof target === "string" ? document.querySelector(target) : target;
    if (!canvas || !canvas.getContext) throw new Error("Plot.create needs a <canvas> element");
    const o = options || {};
    const ctx = canvas.getContext("2d");
    const api = {};

    const INK = color("ink"), MUTE = color("mute"), STAGE = triple(color("stage"));
    const TEXT = rgba(INK, 0.94), GRID = rgba([150, 160, 235], 0.11), MINOR = rgba([150, 160, 235], 0.05), AXIS = rgba([170, 178, 235], 0.5);
    const HALO = rgba(STAGE, 0.82);

    function makeAxis(a) {
      a = a || {};
      return {
        label: a.label || "", short: a.short, unit: a.unit || "", log: !!a.log, ticks: a.ticks, format: a.format,
        min: a.min, max: a.max, autoMin: a.min == null, autoMax: a.max == null,
        lo: a.min == null ? (a.log ? 1 : 0) : a.min, hi: a.max == null ? (a.log ? 10 : 1) : a.max,   // what is shown now
        from: null, t0: 0, dur: 0, tk: [], title: "",
      };
    }
    const X = makeAxis(o.x), Y = makeAxis(o.y);

    const items = [];              // everything in the chart, in the order it was added
    const counts = {};
    const hoverCalls = [];
    const tables = [];
    const remembered = new Map();  // where each label sat in the last picture
    const fixedCss = !o.height && !o.aspect && canvas.style.height !== "";
    const alone = !canvas.closest(".animation");          // not in a stage of the look: it gets its own, and a margin
    const pad = o.pad != null ? Number(o.pad) : alone ? 12 : 0;

    let W = 0, H = 0, ratio = 1;   // the size in CSS pixels, and device pixels per CSS pixel
    let P = null;                  // the rectangle the data is drawn in: { x0, y0, x1, y1 }
    let F = null;                  // font sizes
    let compact = false;           // a narrow chart: smaller type, fewer ticks, the short labels
    let cols = null;               // the columns a curve is sampled at: { n, x[], px[], step, key }
    let legendOn = o.legend === true, legend = null;
    let legendRows = 0, extra = 0;   // the height of a legend above the plot, and how much taller the canvas is for it
    let tweening = false;            // something is on its way from old numbers to new ones in this picture
    let labels = [], placed = [], labelsFailed = false;
    let hover = null, hoverByKey = false, hoverShown = null;
    let ready = false, inView = null, raf = 0, busy = false, destroyed = false, drawn = false, stale = true;
    let group = null;              // the charts this one is linked with (Plot.link)
    let still = false, introT0 = null, introDone = false, lastNow = 0, described = false, tableTimer = 0;

    // ---------------------------------------------------------------- scales
    const tx = (v) => (X.log ? Math.log10(v) : v), ty = (v) => (Y.log ? Math.log10(v) : v);
    function sx(v) { return P.x0 + (tx(v) - tx(X.lo)) / (tx(X.hi) - tx(X.lo)) * (P.x1 - P.x0); }
    function sy(v) {
      if (Y.log && !(v > 0)) return NaN;
      return clamp(P.y1 - (ty(v) - ty(Y.lo)) / (ty(Y.hi) - ty(Y.lo)) * (P.y1 - P.y0), P.y0 - 4000, P.y1 + 4000);
    }
    function xAt(px) {                                   // from a pixel back to a value of x
      const t = tx(X.lo) + (px - P.x0) / (P.x1 - P.x0) * (tx(X.hi) - tx(X.lo));
      return X.log ? Math.pow(10, t) : t;
    }

    // ---------------------------------------------------------------- text
    const font = (family, size, weight) => (weight || 400) + " " + size + "px " + (family === "mono" ? MONO : SANS);
    const widths = new Map();
    function textWidth(text, f) {
      const key = f + "|" + text;
      if (!widths.has(key)) {
        if (widths.size > 4000) widths.clear();            // labels that change with a slider: do not keep them for ever
        ctx.font = f; widths.set(key, ctx.measureText(text).width);
      }
      return widths.get(key);
    }
    // A label is cut into runs: the numbers in it ("168 nm", the 0.59 of "0.59 between the lines")
    // are set in the monospaced face like every number of the course, the words in the text face.
    // Between a number and its unit there is a narrow gap (`lead`), not the wide space of the
    // monospaced face. And a little mark-up for symbols: "z_R" and "D_th" set a subscript, "I^2" a
    // superscript, with braces for more than a word: "t^{-1/2}".
    const runCache = new Map();
    function runsOf(text, size, weight) {
      const key = size + "|" + (weight || 500) + "|" + text;
      if (runCache.has(key)) return runCache.get(key);
      const out = [], number = /([\u2212\-+]?\d[\d.,]*)(?:(\s?)((?:nm|µm|mm|ms|fs|mW|%|°)(?![A-Za-z])))?/g;
      const push = function (t, mono, lead, shift) {
        if (t) out.push({ t: t, f: font(mono ? "mono" : "sans", shift ? Math.max(11, size * 0.76) : mono ? size - 0.5 : size, weight || 500), lead: lead || 0, dy: (shift || 0) * size });
      };
      const words = function (part) {                      // a stretch without mark-up: words and numbers
        let last = 0, m;
        number.lastIndex = 0;
        while ((m = number.exec(part))) {
          if (m.index > 0 && /[A-Za-z]/.test(part[m.index - 1])) continue;   // the 0 of "t0" is not a number
          push(part.slice(last, m.index), false); push(m[1], true); push(m[3], true, m[2] ? size * 0.3 : 0);
          last = m.index + m[0].length;
        }
        push(part.slice(last), false);
      };
      const script = /([_^])(\{[^}]*\}|[\u2212\-+]?[A-Za-z0-9]+)/g;
      let last = 0, m;
      while ((m = script.exec(text))) {
        if (m.index === 0 || /[\s_^]/.test(text[m.index - 1])) continue;     // nothing to hang it on
        words(text.slice(last, m.index));
        push(minus(m[2][0] === "{" ? m[2].slice(1, -1) : m[2]), false, size * 0.05, m[1] === "_" ? 0.27 : -0.36);
        last = m.index + m[0].length;
      }
      words(text.slice(last));
      if (runCache.size > 2000) runCache.clear();
      runCache.set(key, out);
      return out;
    }
    const runsWidth = (runs) => runs.reduce(function (w, r) { return w + r.lead + textWidth(r.t, r.f); }, 0);
    const richWidth = (text, size, weight) => runsWidth(runsOf(text, size, weight));
    function axisTitle(a, room) {
      const unit = a.unit ? " (" + a.unit + ")" : "", wide = (t) => richWidth(t, F.title, 500);
      if (!a.label) return "";
      const full = a.label + unit;
      let text = a.short && (compact || wide(full) > room) ? a.short + unit : full;
      if (wide(text) > room) {                             // still too long: cut it, with an ellipsis
        while (text.length > 4 && wide(text + "\u2026") > room) text = text.slice(0, -1);
        text = text.replace(/\s+$/, "") + "\u2026";
      }
      return text;
    }
    function tickText(a, v, fallback) { return a.format ? String(a.format(v)) : fallback; }
    function ticksFor(a, count) {
      if (a.ticks) return a.ticks.filter(function (v) { return v >= Math.min(a.lo, a.hi) && v <= Math.max(a.lo, a.hi); })
        .map(function (v) { return { v: v, text: tickText(a, v, minus(String(Number(v.toPrecision(6))))) }; });
      const list = a.log ? logTicks(a.lo, a.hi, count) : linearTicks(a.lo, a.hi, count);
      list.forEach(function (t) { t.text = tickText(a, t.v, t.text); });
      return list;
    }
    // A value in the readout: the axis' own format; otherwise about four digits of the range of
    // the axis (0.578 on an axis from 0 to 1, 372 on one from 0 to 1700), so that something tiny
    // reads 0.000 and not 0.00000002. On a logarithmic axis: three significant digits.
    function valueText(a, v) {
      if (a.format) return String(a.format(v));
      if (!isFinite(v)) return "\u2013";
      if (a.log) return short(v);
      return fixed(v, clamp(3 - Math.floor(Math.log10(Math.abs(a.hi - a.lo) || 1)), 0, 6));
    }
    function xText(v) {
      if (X.format) return String(X.format(v));
      if (X.log) return short(v);
      const perPixel = (X.hi - X.lo) / (P.x1 - P.x0);    // no more digits than a pixel can tell apart
      return fixed(v, clamp(-Math.floor(Math.log10(perPixel) + 0.3), 0, 8));
    }

    // ---------------------------------------------------------------- the parts of a chart
    // Every part has a kind, a name (to change it later with plot.set), its options, and the numbers
    // it is drawn from. A curve keeps a function or a list of points; everything else keeps a short
    // list of numbers (item.nums) that plot.set can tween.
    function add(kind, opts, init) {
      opts = Object.assign({}, opts);
      counts[kind] = (counts[kind] || 0) + 1;
      const taken = (n) => items.some(function (it) { return it.name === n; });
      const name = opts.name || (opts.label && !taken(opts.label) ? opts.label : kind + counts[kind]);
      const item = Object.assign({ kind: kind, name: name, opts: opts, alpha: opts.hidden ? 0 : 1, shownAlpha: opts.hidden ? 0 : 1,
        nums: [], fromNums: null, t0: 0, dur: 0, shown: [] }, init);
      const i = items.findIndex(function (it) { return it.name === name; });
      if (i >= 0) items[i] = item; else items.push(item);
      resetLegend();                                     // a new part: decide again whether a legend is needed
      changed(true);
      return api;
    }
    function setData(item, data) {
      if (typeof data === "function") { item.fn = data; item.pts = null; return; }
      item.fn = null;
      item.pts = (data || []).map(function (p) { return Array.isArray(p) ? [Number(p[0]), Number(p[1])] : [Number(p.x), Number(p.y)]; })
        .filter(function (p) { return isFinite(p[0]); }).sort(function (a, b) { return a[0] - b[0]; });
    }
    // The value of a curve at x: the function itself, or a straight line between two of its points
    // (straight as it is drawn: on a logarithmic axis that is a straight line in the logarithm).
    function valueOf(item, x) {
      if (item.fn) return Number(item.fn(x));
      const p = item.pts, n = p.length;
      if (!n || x < p[0][0] || x > p[n - 1][0]) return NaN;
      let lo = 0, hi = n - 1;
      while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (p[mid][0] <= x) lo = mid; else hi = mid; }
      if (hi === lo) return p[lo][1];
      const u = (tx(x) - tx(p[lo][0])) / (tx(p[hi][0]) - tx(p[lo][0]) || 1), a = p[lo][1], b = p[hi][1];
      return Y.log && a > 0 && b > 0 ? Math.pow(10, Math.log10(a) + (Math.log10(b) - Math.log10(a)) * u) : a + (b - a) * u;
    }
    function tweenNums(item, nums, dur, now) {
      item.fromNums = dur > 0 && item.shown.length === nums.length ? item.shown.slice() : null;
      item.t0 = now; item.dur = dur; item.nums = nums;
    }
    // The numbers of a curve or an area: where it starts and ends (x0, x1) and its base line.
    const curveNums = (opts) => [opts.x0 == null ? -Infinity : opts.x0, opts.x1 == null ? Infinity : opts.x1, typeof opts.base === "number" ? opts.base : NaN];
    const pair = (d) => (Array.isArray(d) ? [Number(d[0]), Number(d[1])] : [Number(d.x), Number(d.y)]);
    const intervals = (d) => (Array.isArray(d[0]) ? d : d.length ? [d] : []).reduce(function (flat, p) { return flat.concat([Number(p[0]), Number(p[1])]); }, []);
    function toNums(kind, data) {
      if (kind === "hline" || kind === "vline") return [Number(data)];
      if (kind === "band") return intervals(data);
      if (kind === "span") return [Number(data[0]), Number(data[1]), Number(data[2])];
      return pair(data);                                 // marker, note
    }
    function nextColor() {
      const used = items.filter(function (it) { return it.kind === "curve" && it.autoColor; }).length;
      return SERIES[used % SERIES.length];
    }

    api.curve = function (data, opts) {
      opts = Object.assign({}, opts);
      const auto = !opts.color;
      if (auto) opts.color = nextColor();
      const item = { stroke: true, autoColor: auto, version: 0, nums: curveNums(opts) };
      setData(item, data);
      return add("curve", opts, item);
    };
    // The surface between a curve and a base line (0, another number, or a function), optionally
    // only from x0 to x1: plot.area(f, { base: threshold, x0: a, x1: b }) shades the tip above a threshold.
    api.area = function (data, opts) {
      opts = Object.assign({ fill: 0.26 }, opts);
      if (!opts.color) opts.color = "dose";
      const item = { stroke: opts.line === true, version: 0, nums: curveNums(opts) };
      setData(item, data);
      return add("curve", opts, item);
    };
    api.hline = function (y, opts) { return add("hline", opts, { nums: [Number(y)] }); };
    api.vline = function (x, opts) { return add("vline", opts, { nums: [Number(x)] }); };
    api.band = function (x0, x1, opts) {
      const list = Array.isArray(x0);
      return add("band", list ? x1 : opts, { nums: list ? intervals(x0) : [Number(x0), Number(x1)] });
    };
    api.marker = function (x, y, opts) { return add("marker", opts, { nums: [Number(x), Number(y)] }); };
    // A note about the point (x, y). Its text sits dx, dy pixels from the point (by default above it),
    // or at a place of its own in the units of the axes (at: [x, y]); leader: true draws a thin line
    // from the text to the point.
    const noteNums = (xy, opts) => xy.concat(opts.at ? pair(opts.at) : []);
    api.annotate = function (x, y, text, opts) {
      opts = Object.assign({}, opts, { label: text });
      return add("note", opts, { nums: noteNums([Number(x), Number(y)], opts) });
    };
    // A measure: a horizontal bar from x0 to x1 at the height y, with end marks and a label ("168 nm").
    api.span = function (x0, x1, y, opts) { return add("span", opts, { nums: [Number(x0), Number(x1), Number(y)] }); };

    // Change a part. `data` is what the part was made from: a function or points for a curve or an
    // area, a number for hline and vline, [x, y] for a marker or a note, [x0, x1] or a list of such
    // pairs for a band, [x0, x1, y] for a span; null leaves the data as it is. Every other option
    // (label, color, hidden, x0, x1, base ...) replaces the one given before.
    api.set = function (name, data, opts) {
      const item = items.find(function (it) { return it.name === name; });
      if (!item) { if (window.console) console.warn("Plot: there is no part named \"" + name + "\""); return api; }
      opts = opts || {};
      const dur = still || !drawn || !inView || !opts.animate ? 0 : opts.animate === true ? 260 : Number(opts.animate);
      const now = performance.now();
      Object.keys(opts).forEach(function (k) { if (k !== "animate") item.opts[k] = opts[k]; });
      if ("hidden" in opts) item.alpha = opts.hidden ? 0 : 1;
      if (item.kind === "curve") {
        if (data != null || typeof opts.base === "function") {
          // keep what is on the screen now, so that the next pictures can glide from it
          const keep = dur > 0 && cols && item.vals && item.vals.length === cols.n;
          item.snap = keep ? Float64Array.from(item.vals) : null;
          item.snapBase = keep && item.baseVals ? Float64Array.from(item.baseVals) : null;
          item.ct0 = now; item.cdur = dur;
          if (data != null) setData(item, data);
          item.version++;
        }
        if ("x0" in opts || "x1" in opts || "base" in opts) tweenNums(item, curveNums(item.opts), dur, now);
      } else if (item.kind === "note") {
        if (data != null || "at" in opts) tweenNums(item, noteNums(data != null ? pair(data) : item.nums.slice(0, 2), item.opts), dur, now);
      } else if (data != null) {
        tweenNums(item, toNums(item.kind, data), dur, now);
      }
      changed(false);
      return api;
    };
    api.remove = function (name) {
      const i = items.findIndex(function (it) { return it.name === name; });
      if (i >= 0) { items.splice(i, 1); resetLegend(); changed(true); }
      return api;
    };
    // Change the range of an axis: plot.domain({ x: [0, 10], y: [0, 5] }, { animate: true }).
    api.domain = function (d, opts) {
      const dur = still || !drawn || !inView || !(opts && opts.animate) ? 0 : opts.animate === true ? 400 : Number(opts.animate);
      [["x", X], ["y", Y]].forEach(function (p) {
        if (!d[p[0]]) return;
        const a = p[1];
        a.from = dur ? { lo: a.lo, hi: a.hi } : null; a.t0 = performance.now(); a.dur = dur;
        a.min = d[p[0]][0]; a.max = d[p[0]][1]; a.autoMin = a.autoMax = false;
      });
      changed(true);
      return api;
    };

    // When an axis has no range, take it from the data: the x-range from the points, the y-range
    // from what the curves reach over the x-range, starting at 0 when everything is positive.
    function autoRange(now) {
      const curves = items.filter(function (it) { return it.kind === "curve"; });
      const was = [Y.min, Y.max];
      if (X.autoMin || X.autoMax) {
        let lo = Infinity, hi = -Infinity;
        curves.forEach(function (it) { if (it.pts && it.pts.length) { lo = Math.min(lo, it.pts[0][0]); hi = Math.max(hi, it.pts[it.pts.length - 1][0]); } });
        if (lo < hi) { if (X.autoMin) X.min = lo; if (X.autoMax) X.max = hi; }
      }
      if (X.min == null) X.min = X.log ? 1 : 0;
      if (X.max == null) X.max = X.log ? 10 : 1;
      if (Y.autoMin || Y.autoMax) {
        let lo = Infinity, hi = -Infinity;
        curves.forEach(function (it) {
          for (let i = 0; i <= 240; i++) {
            const t = tx(X.min) + (tx(X.max) - tx(X.min)) * i / 240, v = valueOf(it, X.log ? Math.pow(10, t) : t);
            if (isFinite(v) && (!Y.log || v > 0)) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
          }
        });
        if (!(lo <= hi)) { lo = Y.log ? 1 : 0; hi = Y.log ? 10 : 1; }
        if (Y.log) {
          if (Y.autoMin) Y.min = Math.pow(10, Math.floor(Math.log10(lo)));
          if (Y.autoMax) Y.max = Math.pow(10, Math.ceil(Math.log10(hi)));
        } else {
          const bottom = Y.autoMin ? (lo >= 0 ? 0 : lo) : Y.min, step = niceStep((hi - bottom) || 1, 5);
          if (Y.autoMin) Y.min = lo >= 0 ? 0 : Math.floor(lo / step) * step;
          if (Y.autoMax) Y.max = Math.ceil((hi + (hi - bottom) * 0.06) / step) * step || 1;
        }
        if (now && drawn && !still && was[0] != null && (was[0] !== Y.min || was[1] !== Y.max)) { Y.from = { lo: Y.lo, hi: Y.hi }; Y.t0 = now; Y.dur = 300; }
      }
      sane(X); sane(Y);
    }
    // Whatever the page asked for, an axis has a range that can be drawn: it runs from the smaller
    // to the larger value, it is not empty, and a logarithmic axis has no zero and nothing negative.
    function sane(a) {
      if (!isFinite(a.min)) a.min = a.log ? 1 : 0;
      if (!isFinite(a.max)) a.max = a.log ? 10 : 1;
      if (a.min > a.max) { const t = a.min; a.min = a.max; a.max = t; }
      if (a.log) {
        if (!(a.max > 0)) a.max = 10;
        if (!(a.min > 0)) a.min = a.max / 1000;
      }
      if (a.min === a.max) a.max = a.log ? a.min * 10 : a.min + 1;
    }

    // ---------------------------------------------------------------- geometry
    // The size of the canvas follows its width: `height` in CSS pixels, or `aspect` (height divided
    // by width, between minHeight and maxHeight). Its bitmap has device pixels, so it is crisp.
    function fit() {
      const w = canvas.clientWidth;
      if (!w) return false;
      // A legend that needs rows of its own above the plot makes the canvas taller by these rows
      // (`extra`), so that the plot keeps its size. Only a height fixed in CSS stays as it is.
      const h = fixedCss ? canvas.clientHeight
        : (o.height ? o.height : clamp(Math.round(w * (o.aspect || 0.5)), o.minHeight || 280, o.maxHeight || 460)) + extra;
      if (!fixedCss && canvas.style.height !== h + "px") canvas.style.height = h + "px";
      ratio = window.devicePixelRatio || 1;
      const bw = Math.round(w * ratio), bh = Math.round(h * ratio);
      if (canvas.width !== bw || canvas.height !== bh) { canvas.width = bw; canvas.height = bh; }
      if (w !== W) resetLegend();                         // another width: the direct labels may fit again
      W = w; H = h;
      return true;
    }
    function moveAxis(a, now) {
      let u = 1;
      if (a.from) { u = ease((now - a.t0) / a.dur); if (u >= 1) a.from = null; else busy = tweening = true; }
      const t = a.log ? Math.log10 : (v) => v, back = a.log ? (v) => Math.pow(10, v) : (v) => v;
      a.lo = a.from ? back(t(a.from.lo) + (t(a.min) - t(a.from.lo)) * u) : a.min;
      a.hi = a.from ? back(t(a.from.hi) + (t(a.max) - t(a.from.hi)) * u) : a.max;
    }

    // The entries of the legend, when there is one: every curve, area and band with a label.
    // A reference line keeps its label on the line; it joins the legend only when the page asks
    // for that (legend: true on the line) or when its label found no clean place (it.toLegend).
    const isLine = (it) => it.kind === "hline" || it.kind === "vline";
    const lineInLegend = (it) => isLine(it) && it.opts.legend !== false && (it.opts.legend === true || it.toLegend);
    function legendEntries() {
      return items.filter(function (it) { return (it.kind === "curve" || it.kind === "band" || lineInLegend(it)) && labelOf(it) && it.alpha > 0; });
    }
    // Start again with direct labels: after a part was added or taken away, and at another width.
    function resetLegend() {
      legendOn = o.legend === true;
      items.forEach(function (it) { it.toLegend = false; });
    }
    function labelOf(item) {
      const l = compact && item.opts.short != null ? item.opts.short : item.opts.label;
      return l == null ? "" : String(l);
    }

    // Where everything goes: the title of the y-axis in the top left corner (it reads without
    // turning the head), the legend beside or below it, the plot, the ticks, the title of the x-axis.
    function layout() {
      compact = W < 480;
      F = { tick: compact ? 11.5 : 12, title: compact ? 12.5 : 13.5, label: compact ? 12.5 : 13, read: 12.5 };
      const tickFont = font("mono", F.tick);
      const inner = W - 2 * pad;                           // the width there is for titles and the legend
      Y.title = axisTitle(Y, inner - 4);
      X.title = axisTitle(X, inner - 4);

      legend = null;
      let legendHeight = 0;
      if (legendOn) {
        const rows = [[]];
        let x = 0;
        legendEntries().forEach(function (it) {
          const w = KEY + 8 + richWidth(labelOf(it), F.label, 500);
          if (x > 0 && x + w > inner - 4) { rows.push([]); x = 0; }
          rows[rows.length - 1].push({ item: it, x: x, w: w });
          x += w + 18;
        });
        const one = rows.length === 1 ? x - 18 : Infinity;
        const inline = richWidth(Y.title, F.title, 500) + 28 + one <= inner - 4;   // beside the title when it fits
        legend = { rows: rows, inline: inline, width: one };
        legendHeight = inline || !rows[0].length ? 0 : rows.length * 22 + 2;
      }
      legendRows = legendHeight;
      const head = Y.title || (legend && legend.inline) ? F.title + 12 : 4;
      const y0 = pad + 6 + head + legendHeight + 8;
      const y1 = H - pad - (9 + F.tick + (X.title ? F.title + 13 : 4) + 4);

      // left and right: the room beside the plot, counted from the margin
      Y.tk = ticksFor(Y, Math.max(2, Math.floor((y1 - y0) / (compact ? 46 : 58))));
      let left = compact ? 22 : 26;
      Y.tk.forEach(function (t) { left = Math.max(left, Math.ceil(textWidth(t.text, tickFont)) + 11); });
      let right = compact ? 12 : 18;
      if (group) { left = Math.max(left, group.left); right = Math.max(right, group.right); }   // linked charts share their margins
      const fraction = (v) => (tx(v) - tx(X.lo)) / (tx(X.hi) - tx(X.lo));
      for (let pass = 0; pass < 3; pass++) {
        const room = Math.max(40, inner - left - right);
        // a tick about every 120 pixels (70 on a narrow chart): fewer when the numbers would touch,
        // more when that leaves fewer than three ticks
        const fits = function (list) {
          let edge = -Infinity;
          return list.every(function (t) {
            const c = fraction(t.v) * room, half = textWidth(t.text, tickFont) / 2, ok = c - half >= edge + 12;
            edge = c + half;
            return ok;
          });
        };
        const wanted = Math.max(2, Math.floor(room / (compact ? 70 : 118)));
        for (let count = wanted; count >= 1; count--) { X.tk = ticksFor(X, count); if (fits(X.tk)) break; }
        for (let count = wanted + 1; X.tk.length < 3 && count <= wanted + 6; count++) {
          const more = ticksFor(X, count);
          if (!fits(more)) break;
          X.tk = more;
        }
        // the last number may reach over the right edge of the canvas: make room for it
        const last = X.tk[X.tk.length - 1];
        const over = last ? pad + left + fraction(last.v) * room + textWidth(last.text, tickFont) / 2 + 3 - W : 0;
        if (over <= 0) break;
        right += Math.ceil(over);
      }
      if (group && (left > group.left || right > group.right)) {   // a wider margin: the linked charts take it over
        group.left = left; group.right = right;
        group.plots.forEach(function (p) { if (p !== api) p.redraw(); });
      }
      P = { x0: pad + left, y0: y0, x1: Math.max(pad + left + 40, W - pad - right), y1: Math.max(y0 + 30, y1) };
      P.titleY = pad + 6 + (F.title + 12) / 2;
      P.legendY = legend && !legend.inline ? pad + 6 + head + 4 : 0;
    }

    // The columns: one about every 1.25 pixels across the plot. A curve is sampled there.
    function sample() {
      const n = Math.max(2, Math.round((P.x1 - P.x0) / 1.25) + 1);
      if (!cols || cols.n !== n) cols = { n: n, x: new Float64Array(n), px: new Float64Array(n) };
      const a = tx(X.lo), b = tx(X.hi);
      for (let i = 0; i < n; i++) {
        const u = i / (n - 1), t = a + (b - a) * u;
        cols.px[i] = P.x0 + (P.x1 - P.x0) * u;
        cols.x[i] = X.log ? Math.pow(10, t) : t;
      }
      cols.step = (P.x1 - P.x0) / (n - 1);
      cols.key = [n, X.lo, X.hi].join("/");
    }

    // What every part looks like at this moment: on its way from the old numbers to the new ones.
    function update(now) {
      items.forEach(function (it) {
        if (it.shownAlpha !== it.alpha) busy = true;        // still fading in or out (see fade)
        let u = 1;
        if (it.fromNums) { u = ease((now - it.t0) / it.dur); if (u >= 1) it.fromNums = null; else busy = tweening = true; }
        it.shown = it.nums.map(function (v, i) {
          const f = it.fromNums ? it.fromNums[i] : NaN;
          return isFinite(f) && isFinite(v) ? f + (v - f) * u : v;
        });
        if (it.kind !== "curve") return;

        const n = cols.n, key = cols.key + "/" + it.version;
        if (it.colsKey !== cols.key) { it.snap = it.snapBase = null; it.colsKey = cols.key; }   // the columns moved: no gliding
        if (it.key !== key) {
          it.key = key;
          if (!it.target || it.target.length !== n) { it.target = new Float64Array(n); it.vals = new Float64Array(n); it.py = new Float64Array(n); }
          for (let i = 0; i < n; i++) it.target[i] = valueOf(it, cols.x[i]);
          const base = it.opts.base;
          if (typeof base === "function") {
            if (!it.baseTarget || it.baseTarget.length !== n) { it.baseTarget = new Float64Array(n); it.baseVals = new Float64Array(n); }
            for (let i = 0; i < n; i++) it.baseTarget[i] = Number(base(cols.x[i]));
          } else { it.baseTarget = it.baseVals = null; }
        }
        let cu = 1;
        if (it.snap) { cu = ease((now - it.ct0) / it.cdur); if (cu >= 1) it.snap = it.snapBase = null; else busy = tweening = true; }
        it.moving = !!it.snap;
        for (let i = 0; i < n; i++) {
          const t = it.target[i], s = it.snap ? it.snap[i] : NaN;
          it.vals[i] = isFinite(s) && isFinite(t) ? s + (t - s) * cu : t;
          it.py[i] = sy(it.vals[i]);
          if (it.baseVals) {
            const bt = it.baseTarget[i], bs = it.snapBase ? it.snapBase[i] : NaN;
            it.baseVals[i] = isFinite(bs) && isFinite(bt) ? bs + (bt - bs) * cu : bt;
          }
        }
      });
    }
    // Parts fade in and out when the page hides or shows them: plot.set(name, null, { hidden: true }).
    function fade(now) {
      const step = still || !drawn ? 1 : (lastNow ? Math.min(100, now - lastNow) : 16) / 180;
      items.forEach(function (it) {
        if (it.shownAlpha < it.alpha) it.shownAlpha = Math.min(it.alpha, it.shownAlpha + step);
        else if (it.shownAlpha > it.alpha) it.shownAlpha = Math.max(it.alpha, it.shownAlpha - step);
      });
    }
    // The value a curve shows at x right now (while it glides: between the old and the new curve).
    function shownValue(item, x) {
      if (!item.moving) return valueOf(item, x);
      const f = clamp((sx(x) - P.x0) / cols.step, 0, cols.n - 1), i = Math.min(cols.n - 2, Math.floor(f));
      return item.vals[i] + (item.vals[i + 1] - item.vals[i]) * (f - i);
    }

    // ---------------------------------------------------------------- labels
    // Every label gets a list of places it could sit, best first. A place costs: a lot when it
    // covers another label or leaves the plot, something for every bit of a curve or line under
    // it. The cheapest place wins, and the place of the last picture gets a bonus, so that a label
    // does not jump back and forth while a slider moves. When a label has to move it glides.
    const KEY = 14;                                    // the length of the little line in front of a label
    const CROWDED = 14;                                // so many pixels of curve under a label are too many
    function overlap(a, b, gap) {
      const w = Math.min(a.x + a.w + gap, b.x + b.w) - Math.max(a.x - gap, b.x), h = Math.min(a.y + a.h + gap, b.y + b.h) - Math.max(a.y - gap, b.y);
      return w > 0 && h > 0 ? w * h : 0;
    }
    // How much drawn line lies under a box (in pixels of line, roughly).
    function inkUnder(b, skip) {
      const top = b.y - 3, bottom = b.y + b.h + 3, x0 = b.x - 3, x1 = b.x + b.w + 3;
      const i0 = clamp(Math.floor((x0 - P.x0) / cols.step), 0, cols.n - 1), i1 = clamp(Math.ceil((x1 - P.x0) / cols.step), 0, cols.n - 1);
      let hits = 0;
      items.forEach(function (it) {
        if (it === skip || it.shownAlpha < 0.3) return;
        if (it.kind === "curve" && it.stroke) {
          const weight = (it.opts.opacity == null ? 1 : it.opts.opacity) * cols.step;
          let before = NaN;
          for (let i = i0; i <= i1; i++) {
            const y = it.py[i];
            if (y >= top && y <= bottom) hits += weight;
            else if ((before < top && y > bottom) || (before > bottom && y < top)) hits += weight * 6;   // it passes right through
            before = y;
          }
        } else if (it.kind === "hline") {
          const y = sy(it.shown[0]); if (y >= top && y <= bottom) hits += b.w * 0.5;
        } else if (it.kind === "vline") {
          const x = sx(it.shown[0]); if (x >= x0 && x <= x1) hits += b.h * 2;
        } else if (it.kind === "marker") {
          const x = sx(it.shown[0]), y = sy(it.shown[1]); if (x >= x0 - 4 && x <= x1 + 4 && y >= top - 4 && y <= bottom + 4) hits += 30;
        } else if (it.kind === "span") {
          const y = sy(it.shown[2]), a = sx(it.shown[0]), c = sx(it.shown[1]);
          if (y >= top && y <= bottom && Math.max(a, c) >= x0 && Math.min(a, c) <= x1) hits += 20;
        }
      });
      return hits;
    }
    const bounds = () => ({ x0: P.x0 + 3, x1: P.x1 - 3, y0: P.y0 + 1, y1: P.y1 - 3 });   // where a label may sit
    function choose(id, cands, skip) {
      const B = bounds(), before = remembered.get(id);
      let best = null;
      cands.forEach(function (c) {
        const out = Math.max(0, B.x0 - c.x) + Math.max(0, c.x + c.w - B.x1) + Math.max(0, B.y0 - c.y) + Math.max(0, c.y + c.h - B.y1);
        let hard = out > 0.5, cost = (c.cost || 0) + out * 40;
        placed.forEach(function (p) { const ov = overlap(c, p, 6); if (ov > 0) { hard = true; cost += 300 + ov; } });
        const ink = inkUnder(c, skip);
        cost += ink * 7;
        if (hard) cost += 1e5;
        if (before && before.id === c.id) cost -= 45;
        if (!best || cost < best.cost) best = { c: c, cost: cost, hard: hard, ink: ink };
      });
      return best;
    }
    // When every place of a label is taken (it would cover another label or leave the plot), it
    // looks for the nearest free spot around (x, y), ring by ring. When there is none (a chart
    // too small for all its labels) the label is left out: a missing label is better than two
    // that cannot be read. The readout and the table still carry it.
    // `picky` (for notes, whose text is long): also when the best place lies on a curve.
    function settle(best, L, x, y, skip, picky) {
      const usable = best && !best.hard;
      if (usable && !(picky && best.ink > CROWDED)) return best;
      const B = bounds();
      if (L.w > B.x1 - B.x0 || L.h > B.y1 - B.y0) return usable ? best : null;
      let found = null;
      for (let r = 12; r <= 156; r += 12) {
        for (let k = 0; k < 16; k++) {
          const a = k * Math.PI / 8;
          const c = { x: clamp(x + Math.cos(a) * r * 1.5 - L.w / 2, B.x0, B.x1 - L.w), y: clamp(y + Math.sin(a) * r - L.h / 2, B.y0, B.y1 - L.h), w: L.w, h: L.h, id: "free" };
          if (placed.some(function (q) { return overlap(c, q, 6) > 0; })) continue;
          const ink = inkUnder(c, skip), cost = r + ink * 6;
          if (!found || cost < found.cost) found = { c: c, cost: cost, hard: false, ink: ink, far: true };
        }
        if (found && found.cost < r + 12) break;         // nothing further out can be better
      }
      if (usable && (!found || best.ink * 6 <= found.cost)) return best;   // the planned place is still the better one
      return found;
    }
    // Put a label on the list. It glides from where it was when its place changed.
    function putLabel(item, id, text, best, now, more) {
      if (!best) { remembered.delete(id); return; }       // no free place: left out
      const c = best.c, mem = remembered.get(id) || { id: c.id, dx: 0, dy: 0, t0: 0, x: c.x, y: c.y };
      if (mem.id !== c.id && drawn && !still) { mem.dx = mem.x - c.x; mem.dy = mem.y - c.y; mem.t0 = now; }
      mem.id = c.id;
      let k = 0;
      if (mem.t0) { const u = (now - mem.t0) / 220; if (u >= 1) mem.t0 = 0; else { k = 1 - ease(u); busy = true; } }
      mem.x = c.x + mem.dx * k; mem.y = c.y + mem.dy * k;
      remembered.set(id, mem);
      placed.push({ x: c.x, y: c.y, w: c.w, h: c.h });
      labels.push(Object.assign({ name: id, text: text, x: mem.x, y: mem.y, w: c.w, h: c.h, alpha: item.shownAlpha, ink: best.ink || 0 }, more));
    }

    function planLabels(now) {
      labels = []; placed = []; labelsFailed = false;
      // When a direct label does not fit, a legend takes over (unless the page said legend: false).
      // Not in the middle of a tween: what does not fit for a moment while a slider moves is no
      // reason to rebuild the chart, so the decision waits until the picture is at rest.
      const wantLegend = o.legend !== false && !tweening;
      const h = Math.round(F.label + 6);
      const make = function (it, withKey) {
        const text = labelOf(it), runs = runsOf(text, F.label);
        return { text: text, runs: runs, w: Math.ceil(runsWidth(runs)) + (withKey ? KEY + 6 : 0), h: h };
      };
      const visible = (it) => it.shownAlpha > 0.02 && labelOf(it);
      const at = (L, x, y, cost, id) => ({ x: x, y: y, w: L.w, h: L.h, cost: cost, id: id });

      // The parts with the fewest places choose first.
      // measures: the label sits over the bar, or under it, or beside it
      items.forEach(function (it) {
        if (!visible(it) || it.kind !== "span") return;
        const L = make(it, false), a = sx(Math.min(it.shown[0], it.shown[1])), b = sx(Math.max(it.shown[0], it.shown[1])), y = sy(it.shown[2]), c = (a + b) / 2;
        const B = bounds(), keep = (x) => clamp(x, B.x0, Math.max(B.x0, B.x1 - L.w));   // a long label stays inside the plot
        const cands = [at(L, keep(c - L.w / 2), y - L.h - 5, 0, "up"), at(L, keep(c - L.w / 2), y + 7, 4, "down"),
          at(L, b + 8, y - L.h / 2, 8, "right"), at(L, a - 8 - L.w, y - L.h / 2, 8, "left")];
        putLabel(it, it.name, L.text, settle(choose(it.name, cands, it), L, c, y - L.h / 2 - 5, it), now, { runs: L.runs });
      });
      // reference lines: the label sits on its line, at one end
      items.forEach(function (it) {
        if (!visible(it) || !isLine(it)) return;
        if (legendOn && lineInLegend(it)) return;         // its label is in the legend
        const L = make(it, false), B = bounds(), cands = [], anywhere = [];
        if (it.kind === "hline") {
          const y = sy(it.shown[0]), right = P.x1 - 6 - L.w, left = P.x0 + 8, first = it.opts.at === "left";
          if (!(y >= P.y0 - 1 && y <= P.y1 + 1)) return;  // the line is outside the plot: no label
          const span = right - left;
          [[right, first ? 6 : 0], [left, first ? 0 : 6], [left + span / 2, 14], [left + span * 0.75, 18], [left + span * 0.25, 18]].forEach(function (q, i) {
            cands.push(at(L, q[0], y - L.h - 2, q[1], "a" + i), at(L, q[0], y + 4, q[1] + 3, "b" + i));
          });
          for (let x = B.x0; x <= B.x1 - L.w; x += 12) anywhere.push(at(L, x, y - L.h - 2, 0, "free"), at(L, x, y + 4, 3, "free"));
        } else {
          const x = sx(it.shown[0]);
          if (!(x >= P.x0 - 1 && x <= P.x1 + 1)) return;
          for (let row = 0; row < 6; row++) {
            const y = P.y0 + 5 + row * (L.h + 3);
            cands.push(at(L, x + 7, y, row * 4, "r" + row), at(L, x - 7 - L.w, y, row * 4 + 2, "l" + row));
          }
          for (let y = B.y0; y <= B.y1 - L.h; y += 8) anywhere.push(at(L, x + 7, y, 0, "free"), at(L, x - 7 - L.w, y, 2, "free"));
        }
        let best = choose(it.name, cands, it);
        if ((best.hard || best.ink > 2 * CROWDED + 12) && wantLegend && it.opts.legend !== false) {   // no place on the line: into the legend
          it.toLegend = true; labelsFailed = true;
          return;
        }
        // The label of a line belongs on the line: when its usual places are taken, any free
        // place along the line will do; when there is none, the label is left out.
        if (best.hard) { best = anywhere.length ? choose("", anywhere, it) : null; if (best && best.hard) best = null; }
        putLabel(it, it.name, L.text, best, now, { runs: L.runs });
      });
      // markers: the label sits around the dot
      items.forEach(function (it) {
        if (!visible(it) || it.kind !== "marker") return;
        const L = make(it, false), x = sx(it.shown[0]), y = sy(it.shown[1]), g = 9, cands = [];
        if (!(x >= P.x0 - 1 && x <= P.x1 + 1 && y >= P.y0 - 1 && y <= P.y1 + 1)) return;   // the dot is outside the plot: no label
        [[g, 3, 0], [g + 8, 13, 7], [g + 14, 24, 12]].forEach(function (ring, i) {   // close to the dot, then further out
          const dx = ring[0], dy = ring[1], c = ring[2];
          cands.push(at(L, x + dx, y - L.h - dy, c, "ne" + i), at(L, x - dx - L.w, y - L.h - dy, c + 2, "nw" + i),
            at(L, x + dx, y + dy + 1, c + 3, "se" + i), at(L, x - dx - L.w, y + dy + 1, c + 4, "sw" + i));
        });
        cands.push(at(L, x - L.w / 2, y - L.h - g, 5, "n"), at(L, x - L.w / 2, y + g, 6, "s"),
          at(L, x + g + 3, y - L.h / 2, 5, "e"), at(L, x - g - 3 - L.w, y - L.h / 2, 5, "w"),
          at(L, x - L.w / 2, y - L.h - g - 15, 11, "n1"), at(L, x - L.w / 2, y + g + 15, 13, "s1"),   // straight above or below, further out
          at(L, x - L.w / 2, y - L.h - g - 30, 17, "n2"), at(L, x - L.w / 2, y + g + 30, 19, "s2"));
        // A label belongs to the nearest dot: a place that is nearer to another marker than to this one costs a lot.
        const others = items.filter(function (q) { return q !== it && q.kind === "marker" && q.shownAlpha > 0.3; })
          .map(function (q) { return [sx(q.shown[0]), sy(q.shown[1])]; });
        const reach = function (c, px, py) { return Math.hypot(px - clamp(px, c.x, c.x + c.w), py - clamp(py, c.y, c.y + c.h)); };
        cands.forEach(function (c) {
          const own = reach(c, x, y);
          if (others.some(function (q) { return reach(c, q[0], q[1]) < own + 2; })) c.cost += 120;
        });
        const best = settle(choose(it.name, cands, it), L, x, y, it);
        // a label that had to go far from its dot gets a thin line back to it
        const far = best && (best.far || /2$/.test(best.c.id));
        putLabel(it, it.name, L.text, best, now, { runs: L.runs, leader: far ? [x, y] : null });
      });
      // notes: at the offset the page asked for, or mirrored, or further out
      items.forEach(function (it) {
        if (!visible(it) || it.kind !== "note") return;
        const L = make(it, false), x = sx(it.shown[0]), y = sy(it.shown[1]);
        const cands = [], step = L.h + 4;
        if (it.opts.at) {                                 // at: [x, y], then a little higher, lower or to the side
          const ax = sx(it.shown[2]), ay = sy(it.shown[3]);
          [[0, 0, 0], [0, -step, 5], [0, step, 6], [0, -2 * step, 9], [0, 2 * step, 10], [L.w / 2 + 14, 0, 8], [-L.w / 2 - 14, 0, 8],
            [L.w / 2 + 14, -step, 11], [-L.w / 2 - 14, -step, 11]].forEach(function (q, i) {
            cands.push(at(L, ax + q[0] - L.w / 2, ay + q[1] - L.h / 2, q[2], "a" + i));
          });
        } else {                                          // dx, dy in pixels from the point, then mirrored, then further out
          const dx = it.opts.dx == null ? 0 : it.opts.dx, dy = it.opts.dy == null ? -24 : it.opts.dy;
          [[dx, dy, 0], [dx, -dy, 6], [-dx, dy, 6], [-dx, -dy, 9], [dx * 1.8, dy * 1.8, 10], [dx * 1.8, -dy * 1.8, 14],
            [L.w / 2 + 16, 0, 12], [-L.w / 2 - 16, 0, 12]].forEach(function (q, i) {
            cands.push(at(L, x + q[0] - L.w / 2, y + q[1] - L.h / 2, q[2], "p" + i));
          });
        }
        const best = settle(choose(it.name, cands, it), L, x, y, it, true);
        putLabel(it, it.name, L.text, best, now, { runs: L.runs, leader: it.opts.leader || (best && best.far) ? [x, y] : null });
      });
      if (legendOn) return;

      // bands: inside the band at the top when it fits, otherwise beside it, otherwise further down
      items.forEach(function (it) {
        if (!visible(it) || it.kind !== "band") return;
        const L = make(it, true), cands = [];
        for (let k = 0; k + 1 < it.shown.length; k += 2) {
          const a = sx(Math.min(it.shown[k], it.shown[k + 1])), b = sx(Math.max(it.shown[k], it.shown[k + 1]));
          const onBand = function (x0, x1) {             // does a label from x0 to x1 touch another stretch of the band?
            for (let q = 0; q + 1 < it.shown.length; q += 2) {
              if (q !== k && sx(Math.max(it.shown[q], it.shown[q + 1])) > x0 - 4 && sx(Math.min(it.shown[q], it.shown[q + 1])) < x1 + 4) return 40;
            }
            return 0;
          };
          for (let row = 0; row < 8; row++) {
            const y = P.y0 + 5 + row * (L.h + 3), cost = row * 5 + k * 2;
            if (b - a >= L.w + 10) cands.push(at(L, (a + b - L.w) / 2, y, cost, k + "in" + row));
            cands.push(at(L, b + 7, y, cost + 3 + onBand(b + 7, b + 7 + L.w), k + "r" + row),
              at(L, a - 7 - L.w, y, cost + 4 + onBand(a - 7 - L.w, a - 7), k + "l" + row));
          }
        }
        if (!cands.length) return;
        const best = choose(it.name, cands, it);
        if (best.hard && wantLegend) { labelsFailed = true; return; }
        putLabel(it, it.name, L.text, settle(best, L, best.c.x + L.w / 2, best.c.y + L.h / 2, it), now, { runs: L.runs, key: it });
      });

      // curves: along the curve, over it, under it or beside it. The curves with the fewest good
      // places choose first.
      const jobs = [];
      items.forEach(function (it) {
        if (!visible(it) || it.kind !== "curve") return;
        const L = make(it, true), cands = [], n = cols.n, others = items.filter(function (q) { return q !== it && q.kind === "curve" && q.stroke && q.shownAlpha > 0.3; });
        const lo = it.shown[0], hi = it.shown[1], pinned = it.opts.labelAt != null;
        const half = Math.ceil(L.w / 2 / cols.step);
        let high = Infinity, low = -Infinity;             // the highest and the lowest point of the curve in the plot
        for (let j = 0; j < n; j++) { const y = it.py[j]; if (isFinite(y)) { high = Math.min(high, y); low = Math.max(low, y); } }
        high = Math.max(high, P.y0); low = Math.min(low, P.y1);
        // The nearest other curve over the width of a box, up to 30 pixels away: more room is better.
        const room = function (bx, by) {
          let d = 30;
          const j0 = clamp(Math.floor((bx - P.x0) / cols.step), 0, n - 1), j1 = clamp(Math.ceil((bx + L.w - P.x0) / cols.step), 0, n - 1);
          others.forEach(function (q) {
            for (let j = j0; j <= j1; j += 3) { const y = q.py[j]; if (isFinite(y)) d = Math.min(d, Math.max(0, y < by ? by - y : y - by - L.h)); }
          });
          return d * 0.9;
        };
        // A label inside a shaded band is harder to read, and it looks as if it named the band.
        const inBand = function (bx) {
          const c = bx + L.w / 2;
          return items.some(function (q) {
            if (q.kind !== "band" || q.shownAlpha < 0.3) return false;
            for (let k = 0; k + 1 < q.shown.length; k += 2) if (c > sx(Math.min(q.shown[k], q.shown[k + 1])) - 6 && c < sx(Math.max(q.shown[k], q.shown[k + 1])) + 6) return true;
            return false;
          }) ? 22 : 0;
        };
        for (let k = 0; k < (pinned ? 1 : 26); k++) {
          const i = pinned ? clamp(Math.round((sx(it.opts.labelAt) - P.x0) / cols.step), 0, n - 1) : Math.round((0.04 + 0.92 * k / 25) * (n - 1));
          const px = cols.px[i], py = it.py[i];
          if (!isFinite(py) || py < P.y0 - 1 || py > P.y1 + 1 || cols.x[i] < lo || cols.x[i] > hi) continue;
          // the highest and the lowest point of this curve under the width of the label,
          // and how close the other curves come there
          let top = py, bottom = py, sum = 0, count = 0;
          for (let j = Math.max(0, i - half); j <= Math.min(n - 1, i + half); j++) {
            const y = it.py[j]; if (!isFinite(y)) continue;
            top = Math.min(top, y); bottom = Math.max(bottom, y); sum += y; count++;
          }
          const mean = sum / count;
          // Near the top of the curve rather than down in its tail, where the curves crowd together.
          const tail = 16 * (py - high) / Math.max(40, low - high);
          // Not where another curve touches this one: there a label could mean either.
          const touching = others.some(function (q) { return Math.abs(q.py[i] - py) < 14; }) ? 40 : 0;
          const offer = function (bx, by, cost, id) { cands.push(at(L, bx, by, cost + tail + touching - room(bx, by) + inBand(bx), k + id)); };
          offer(px - L.w / 2, top - L.h - 6, (mean - top) * 0.7, "up");
          offer(px - L.w / 2, bottom + 6, 3 + (bottom - mean) * 0.7, "down");
          offer(px + 9, py - L.h / 2, 6, "right");
          offer(px - 9 - L.w, py - L.h / 2, 6, "left");
        }
        jobs.push({ it: it, L: L, cands: cands });
      });
      jobs.sort(function (a, b) { return a.cands.length - b.cands.length; });
      jobs.forEach(function (job) {
        if (!job.cands.length) {                          // no place at all: a legend, unless nothing of the curve is in view
          const shows = Array.prototype.some.call(job.it.py, function (y) { return y >= P.y0 && y <= P.y1; });
          if (shows && wantLegend) labelsFailed = true;
          return;
        }
        // A direct label does not fit when it would cover another label, leave the plot, or lie
        // on a good piece of a curve (CROWDED pixels of line or more under it).
        let best = choose(job.it.name, job.cands, null);
        if (best.hard || best.ink > CROWDED) {
          if (wantLegend) { labelsFailed = true; return; }
          if (o.legend === false) best.hard = true;       // no legend allowed: the nearest free spot instead
        }
        best = settle(best, job.L, best.c.x + job.L.w / 2, best.c.y + job.L.h / 2, null);
        putLabel(job.it, job.it.name, job.L.text, best, now, { runs: job.L.runs, key: job.it });
      });
    }

    // ---------------------------------------------------------------- the picture
    // A hairline that lies exactly on device pixels.
    function crisp(v, width) {
      const d = Math.max(1, Math.round((width || 1) * ratio));
      return (d % 2 ? Math.floor(v * ratio) + 0.5 : Math.round(v * ratio)) / ratio;
    }
    const hair = (width) => Math.max(1, Math.round((width || 1) * ratio)) / ratio;
    function line(x0, y0, x1, y1) { ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke(); }
    function roundRect(x, y, w, h, r) {
      ctx.beginPath();
      ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
      ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
    }
    const dashOf = (opts, standard) => (opts.dash === false ? [] : Array.isArray(opts.dash) ? opts.dash : opts.dash || standard ? [6, 4] : []);

    // The little sign in front of a label or in the legend: a piece of line for a curve, a
    // patch for an area or a band.
    function drawKey(it, x, cy) {
      const c = color(it.opts.color || (it.kind === "band" ? "polymer" : isLine(it) ? "mute" : "ink"));
      if (isLine(it)) {
        ctx.strokeStyle = rgba(c, 0.95); ctx.lineWidth = 1.5; ctx.lineCap = "butt";
        ctx.setLineDash(dashOf(it.opts, true).length ? [4, 3] : []);
        line(x, cy, x + KEY, cy);
        ctx.setLineDash([]);
      } else if (it.kind === "curve" && it.stroke) {
        ctx.strokeStyle = rgba(c, it.opts.opacity == null ? 1 : Math.max(0.6, it.opts.opacity));
        ctx.lineWidth = Math.min(2.5, it.opts.width || 2); ctx.lineCap = "round";
        ctx.setLineDash(dashOf(it.opts, false).length ? [4, 3] : []);
        line(x + 1, cy, x + KEY - 1, cy);
        ctx.setLineDash([]);
      } else {
        ctx.fillStyle = rgba(c, 0.5); roundRect(x + 1, cy - 5, KEY - 3, 10, 2.5); ctx.fill();
        ctx.strokeStyle = rgba(c, 0.9); ctx.lineWidth = 1; ctx.stroke();
      }
    }
    function drawText(text, x, y, f, fill, align) {
      ctx.font = f; ctx.textAlign = align || "left"; ctx.textBaseline = "middle";
      ctx.fillStyle = fill; ctx.fillText(text, x, y + 0.5);
    }
    // A label, run by run, with a dark rim so that it stays readable where a curve passes behind it.
    function drawRuns(runs, x, y, fill, bare) {
      ctx.textAlign = "left"; ctx.textBaseline = "middle"; ctx.lineJoin = "round"; ctx.lineWidth = 3.5; ctx.strokeStyle = HALO;
      let at = x;
      if (!bare) runs.forEach(function (r) { at += r.lead; ctx.font = r.f; ctx.strokeText(r.t, at, y + 0.5 + r.dy); at += textWidth(r.t, r.f); });
      ctx.fillStyle = fill; at = x;
      runs.forEach(function (r) { at += r.lead; ctx.font = r.f; ctx.fillText(r.t, at, y + 0.5 + r.dy); at += textWidth(r.t, r.f); });
    }
    // Text with the same mark-up but without the rim: titles, the legend, the names in the readout.
    function drawRich(text, x, y, size, weight, fill, align) {
      const runs = runsOf(text, size, weight), w = runsWidth(runs);
      drawRuns(runs, align === "center" ? x - w / 2 : align === "right" ? x - w : x, y, fill, true);
    }

    // The outline of a curve between two columns, as a path (broken where the curve has no value).
    function tracePath(it, i0, i1) {
      let open = false;
      ctx.beginPath();
      if (it.pts && !it.moving) {                        // points are drawn exactly, corner by corner
        it.pts.forEach(function (p) {
          const x = sx(p[0]), y = sy(p[1]);
          if (!isFinite(x) || !isFinite(y)) { open = false; return; }
          if (open) ctx.lineTo(x, y); else ctx.moveTo(x, y);
          open = true;
        });
        return;
      }
      for (let i = i0; i <= i1; i++) {
        const y = it.py[i];
        if (!isFinite(y)) { open = false; continue; }
        if (open) ctx.lineTo(cols.px[i], y); else ctx.moveTo(cols.px[i], y);
        open = true;
      }
    }
    // The surface between the curve and its base line, soft: strong at the top of the plot, fading downwards.
    function drawFill(it, c, strength) {
      const flat = typeof it.opts.base === "function" ? null : sy(isFinite(it.shown[2]) ? it.shown[2] : Y.log ? Y.lo : Math.max(0, Math.min(Y.lo, Y.hi)));
      // lit from its own top: strongest under the highest point of the curve, fading towards the base line
      let top = P.y1;
      for (let j = 0; j < cols.n; j++) if (it.py[j] < top) top = it.py[j];
      top = Math.max(P.y0, top);
      const foot = flat === null ? P.y1 : clamp(flat, P.y0, P.y1), down = foot > top + 8;
      const g = ctx.createLinearGradient(0, down ? top : P.y0, 0, down ? foot : P.y1);
      g.addColorStop(0, rgba(c, strength * 1.2)); g.addColorStop(0.55, rgba(c, strength * 0.5)); g.addColorStop(1, rgba(c, strength * 0.12));
      ctx.fillStyle = g;
      let i = 0;
      while (i < cols.n) {
        while (i < cols.n && !isFinite(it.py[i])) i++;
        const start = i;
        while (i < cols.n && isFinite(it.py[i])) i++;
        if (i - start < 2) continue;
        ctx.beginPath();
        for (let j = start; j < i; j++) { if (j === start) ctx.moveTo(cols.px[j], it.py[j]); else ctx.lineTo(cols.px[j], it.py[j]); }
        if (flat === null) { for (let j = i - 1; j >= start; j--) ctx.lineTo(cols.px[j], sy(it.baseVals[j])); }
        else { ctx.lineTo(cols.px[i - 1], flat); ctx.lineTo(cols.px[start], flat); }
        ctx.closePath(); ctx.fill();
      }
    }

    function paint(now) {
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx.clearRect(0, 0, W, H);
      ctx.lineCap = "butt"; ctx.lineJoin = "round"; ctx.setLineDash([]); ctx.globalAlpha = 1;
      const tickFont = font("mono", F.tick), pw = P.x1 - P.x0, ph = P.y1 - P.y0;

      // The first time the chart is seen its curves are drawn from left to right.
      let reveal = 1;
      if (introT0 !== null && !introDone) {
        reveal = ease((now - introT0) / 900);
        if (reveal >= 1) introDone = true; else busy = true;
      }
      const soft = clamp((reveal - 0.45) / 0.55, 0, 1);  // lines and labels fade in a little later

      // ---- the grid: solid hairlines, one step off the stage
      ctx.lineWidth = hair(1);
      if (X.log && Math.log10(X.hi / X.lo) <= 3.2) {       // the fine lines of a logarithmic axis
        ctx.strokeStyle = MINOR;
        for (let k = Math.floor(Math.log10(X.lo)); k <= Math.ceil(Math.log10(X.hi)); k++) for (let m = 2; m <= 9; m++) {
          const v = m * Math.pow(10, k); if (v > X.lo && v < X.hi) { const x = crisp(sx(v)); line(x, P.y0, x, P.y1); }
        }
      }
      if (Y.log && Math.log10(Y.hi / Y.lo) <= 3.2) {
        ctx.strokeStyle = MINOR;
        for (let k = Math.floor(Math.log10(Y.lo)); k <= Math.ceil(Math.log10(Y.hi)); k++) for (let m = 2; m <= 9; m++) {
          const v = m * Math.pow(10, k); if (v > Y.lo && v < Y.hi) { const y = crisp(sy(v)); line(P.x0, y, P.x1, y); }
        }
      }
      ctx.strokeStyle = GRID;
      X.tk.forEach(function (t) { const x = crisp(sx(t.v)); line(x, P.y0, x, P.y1); });
      Y.tk.forEach(function (t) { const y = crisp(sy(t.v)); line(P.x0, y, P.x1, y); });

      // ---- everything that is data, cut off at the edge of the plot
      ctx.save();
      ctx.beginPath(); ctx.rect(P.x0, P.y0 - 4, pw, ph + 4); ctx.clip();

      // bands: a stretch of x, shaded from top to bottom
      items.forEach(function (it) {
        if (it.kind !== "band" || it.shownAlpha <= 0) return;
        const c = color(it.opts.color || "polymer"), a = it.shownAlpha * soft * (it.opts.opacity == null ? 1 : it.opts.opacity);
        for (let k = 0; k + 1 < it.shown.length; k += 2) {
          const x0 = sx(Math.min(it.shown[k], it.shown[k + 1])), x1 = sx(Math.max(it.shown[k], it.shown[k + 1]));
          if (!(x1 > x0)) continue;
          const g = ctx.createLinearGradient(0, P.y0, 0, P.y1);
          g.addColorStop(0, rgba(c, 0.15 * a)); g.addColorStop(1, rgba(c, 0.05 * a));
          ctx.fillStyle = g; ctx.fillRect(x0, P.y0, x1 - x0, ph);
          ctx.strokeStyle = rgba(c, 0.38 * a); ctx.lineWidth = hair(1);
          line(crisp(x0), P.y0, crisp(x0), P.y1); line(crisp(x1), P.y0, crisp(x1), P.y1);
        }
      });

      // curves and areas appear from left to right the first time
      ctx.save();
      if (reveal < 1) { ctx.beginPath(); ctx.rect(P.x0, P.y0 - 4, pw * reveal, ph + 8); ctx.clip(); }
      const curves = items.filter(function (it) { return it.kind === "curve" && it.shownAlpha > 0; });
      curves.forEach(function (it) {                       // first all the surfaces, then all the lines on top
        const fill = it.opts.fill === true ? (it.stroke ? 0.16 : 0.26) : Number(it.opts.fill) || 0;
        if (!fill) return;
        ctx.save();
        const a = Math.max(P.x0, isFinite(it.shown[0]) ? sx(it.shown[0]) : P.x0), b = Math.min(P.x1, isFinite(it.shown[1]) ? sx(it.shown[1]) : P.x1);
        ctx.beginPath(); ctx.rect(a, P.y0 - 4, Math.max(0, b - a), ph + 8); ctx.clip();
        ctx.globalAlpha = it.shownAlpha;
        drawFill(it, color(it.opts.color), fill);
        ctx.restore();
      });
      ctx.restore();

      // reference lines lie under the curves: dashed, because they are thresholds and limits
      items.forEach(function (it) {
        if ((it.kind !== "hline" && it.kind !== "vline") || it.shownAlpha <= 0) return;
        const w = it.opts.width || 1.5;
        ctx.strokeStyle = rgba(color(it.opts.color || "mute"), 0.95 * it.shownAlpha * soft);
        ctx.lineWidth = hair(w); ctx.setLineDash(dashOf(it.opts, true));
        if (it.kind === "hline") { const y = crisp(sy(it.shown[0]), w); line(P.x0, y, P.x1, y); }
        else { const x = crisp(sx(it.shown[0]), w); line(x, P.y0, x, P.y1); }
        ctx.setLineDash([]);
      });

      ctx.save();
      if (reveal < 1) { ctx.beginPath(); ctx.rect(P.x0, P.y0 - 4, pw * reveal, ph + 8); ctx.clip(); }
      curves.forEach(function (it) {
        if (!it.stroke) return;
        const c = color(it.opts.color), w = it.opts.width || 2, a = it.shownAlpha * (it.opts.opacity == null ? 1 : it.opts.opacity);
        const dash = dashOf(it.opts, false);
        ctx.save();
        if (isFinite(it.shown[0]) || isFinite(it.shown[1])) {
          const x0 = Math.max(P.x0, isFinite(it.shown[0]) ? sx(it.shown[0]) : P.x0), x1 = Math.min(P.x1, isFinite(it.shown[1]) ? sx(it.shown[1]) : P.x1);
          ctx.beginPath(); ctx.rect(x0, P.y0 - 4, Math.max(0, x1 - x0), ph + 8); ctx.clip();
        }
        tracePath(it, 0, cols.n - 1);
        ctx.lineJoin = "round"; ctx.lineCap = dash.length ? "butt" : "round";
        if (!dash.length && it.opts.glow !== false && a > 0.5) {   // a soft halo, like light on a dark stage
          ctx.strokeStyle = rgba(c, 0.07 * a); ctx.lineWidth = w + 8; ctx.stroke();
          ctx.strokeStyle = rgba(c, 0.13 * a); ctx.lineWidth = w + 3.5; ctx.stroke();
        }
        ctx.setLineDash(dash);
        ctx.strokeStyle = rgba(c, a); ctx.lineWidth = w; ctx.stroke();
        if (!dash.length && (it.opts.core == null ? it.opts.color === "laser" : it.opts.core)) {   // the laser's pink-white core
          ctx.strokeStyle = rgba([255, 226, 233], 0.62 * a); ctx.lineWidth = Math.max(0.6, w * 0.32); ctx.stroke();
        }
        ctx.restore();
      });
      ctx.restore();

      // measures: a bar with end marks
      items.forEach(function (it) {
        if (it.kind !== "span" || it.shownAlpha <= 0) return;
        const a = sx(it.shown[0]), b = sx(it.shown[1]), y = crisp(sy(it.shown[2]), 1.5);
        ctx.strokeStyle = rgba(color(it.opts.color || "ink"), 0.9 * it.shownAlpha * soft); ctx.lineWidth = hair(1.5); ctx.lineCap = "butt";
        line(a, y, b, y); line(crisp(a, 1.5), y - 5, crisp(a, 1.5), y + 5); line(crisp(b, 1.5), y - 5, crisp(b, 1.5), y + 5);
      });
      ctx.restore();

      // ---- the axes
      ctx.strokeStyle = AXIS; ctx.lineWidth = hair(1);
      const base = crisp(P.y1);
      line(P.x0, base, P.x1, base);
      X.tk.forEach(function (t) { const x = crisp(sx(t.v)); line(x, base, x, base + 5); });
      ctx.strokeStyle = rgba([170, 178, 235], 0.28);
      line(crisp(P.x0), P.y0, crisp(P.x0), P.y1);
      X.tk.forEach(function (t) { drawText(t.text, sx(t.v), P.y1 + 9 + F.tick / 2, tickFont, MUTE, "center"); });
      Y.tk.forEach(function (t) { drawText(t.text, P.x0 - 8, sy(t.v), tickFont, MUTE, "right"); });
      if (Y.title) drawRich(Y.title, pad + 2, P.titleY, F.title, 500, TEXT, "left");
      if (X.title) {                                       // centred under the plot, but never over the edge of the canvas
        const half = richWidth(X.title, F.title, 500) / 2;
        drawRich(X.title, clamp((P.x0 + P.x1) / 2, pad + 2 + half, Math.max(pad + 2 + half, W - pad - 2 - half)), H - pad - 5 - F.title / 2, F.title, 500, TEXT, "center");
      }

      // ---- markers: a dot with a ring in the colour of the stage, and a little light around it
      items.forEach(function (it) {
        if (it.kind !== "marker" || it.shownAlpha <= 0) return;
        const x = sx(it.shown[0]), y = sy(it.shown[1]);
        if (!isFinite(x) || !isFinite(y) || x < P.x0 - 1 || x > P.x1 + 1 || y < P.y0 - 1 || y > P.y1 + 1) return;
        const c = color(it.opts.color || "ink"), r = it.opts.r || 4.5, a = it.shownAlpha * soft;
        const g = ctx.createRadialGradient(x, y, 0, x, y, r * 3.4);
        g.addColorStop(0, rgba(c, 0.34 * a)); g.addColorStop(1, rgba(c, 0));
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r * 3.4, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(x, y, r + 2, 0, Math.PI * 2); ctx.fillStyle = rgba(STAGE, a); ctx.fill();
        ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fillStyle = rgba(c, a); ctx.fill();
      });

      // ---- labels (not the ones the readout of the crosshair covers)
      const box = hoverBox();
      labels.forEach(function (L) {
        const a = L.alpha * soft;
        if (a <= 0 || (box && overlap(L, box, 2) > 0)) return;
        ctx.globalAlpha = a;
        const cy = L.y + L.h / 2;
        let x = L.x;
        if (L.leader) {                                   // a thin line from the note to its point
          const tx0 = clamp(L.leader[0], L.x, L.x + L.w), ty0 = clamp(L.leader[1], L.y, L.y + L.h);
          const d = Math.hypot(L.leader[0] - tx0, L.leader[1] - ty0);
          if (d > 9) {
            const k = 5 / d;
            ctx.strokeStyle = rgba(INK, 0.55); ctx.lineWidth = 1;
            line(tx0 + (L.leader[0] - tx0) * (2 / d), ty0 + (L.leader[1] - ty0) * (2 / d), L.leader[0] - (L.leader[0] - tx0) * k, L.leader[1] - (L.leader[1] - ty0) * k);
          }
        }
        if (L.key) { drawKey(L.key, x, cy); x += KEY + 6; }
        drawRuns(L.runs, x, cy, TEXT);
        ctx.globalAlpha = 1;
      });
      if (legend) {
        legend.rows.forEach(function (row, r) {
          const y = legend.inline ? P.titleY : P.legendY + r * 22 + 11;
          const shift = legend.inline ? W - pad - 4 - legend.width : pad + 2;
          row.forEach(function (e) {
            ctx.globalAlpha = soft;
            drawKey(e.item, shift + e.x, y);
            drawRich(labelOf(e.item), shift + e.x + KEY + 6, y, F.label, 500, TEXT, "left");
            ctx.globalAlpha = 1;
          });
        });
      }

      paintHover(box);
    }

    // ---------------------------------------------------------------- crosshair and readout
    function readoutRows() {
      return items.filter(function (it) { return it.kind === "curve" && it.stroke && it.opts.readout !== false && it.shownAlpha > 0.5 && (it.opts.label || it.opts.name); })
        .map(function (it) {
          return { item: it, name: it.name, label: labelOf(it) || it.name, y: shownValue(it, hover), unit: it.opts.unit == null ? Y.unit : it.opts.unit };
        });
    }
    // The readout of the crosshair: the value of x, then one row per curve; the number leads, the
    // name follows. Here its texts are measured and its box is placed beside the crosshair.
    function hoverBox() {
      if (hover === null || !P) return null;
      const x = sx(clamp(hover, Math.min(X.lo, X.hi), Math.max(X.lo, X.hi))), rows = readoutRows();
      const numFont = font("mono", F.read, 500), unitFont = font("mono", F.read - 1, 400);
      const head = X.short || X.label || "x", headValue = xText(hover), inset = 10, rowH = 20;
      let w = richWidth(head, F.read, 400) + 10 + textWidth(headValue, numFont) + (X.unit ? 5 + textWidth(X.unit, unitFont) : 0);
      const texts = rows.map(function (r) {
        const value = isFinite(r.y) ? (r.item.opts.format ? String(r.item.opts.format(r.y)) : valueText(Y, r.y)) : "\u2013";
        const need = KEY + 6 + richWidth(r.label, F.read, 400) + 16 + textWidth(value, numFont) + (r.unit ? 5 + textWidth(r.unit, unitFont) : 0);
        w = Math.max(w, need);
        return value;
      });
      w = Math.ceil(w) + inset * 2;
      const h = inset * 2 + rowH * (rows.length + 1) - 4 + (rows.length ? 5 : 0);
      let bx = x + 14, by = P.y0 + 6;
      if (bx + w > W - 3) bx = x - 14 - w;
      if (bx < 3) {
        // too narrow for either side: the far corner. There the box may cover the crosshair, so
        // it goes to the bottom of the plot when it would hide fewer of the dots there.
        bx = clamp(x < W / 2 ? W - 3 - w : 3, 3, Math.max(3, W - 3 - w));
        const low = P.y1 - 6 - h;
        const hidden = function (top) {
          return x > bx - 7 && x < bx + w + 7 ? rows.filter(function (r) { const y = sy(r.y); return y > top - 7 && y < top + h + 7; }).length : 0;
        };
        if (low > by && hidden(low) < hidden(by)) by = low;
      }
      by = clamp(by, 3, Math.max(3, H - 3 - h));          // never over the edge of the canvas
      return { x: bx, y: by, w: w, h: h, at: x, rows: rows, texts: texts, head: head, headValue: headValue,
        inset: inset, rowH: rowH, numFont: numFont, unitFont: unitFont };
    }
    function paintHover(box) {
      if (!box) return;
      const x = box.at, cx = crisp(x), rows = box.rows, texts = box.texts, bx = box.x, by = box.y, w = box.w, h = box.h;
      const inset = box.inset, rowH = box.rowH, numFont = box.numFont, unitFont = box.unitFont, head = box.head, headValue = box.headValue;
      ctx.strokeStyle = rgba(INK, 0.5); ctx.lineWidth = hair(1);
      line(cx, P.y0, cx, P.y1 + 5);
      rows.forEach(function (r) {
        const y = sy(r.y);
        if (!isFinite(y) || y < P.y0 - 2 || y > P.y1 + 2) return;
        ctx.beginPath(); ctx.arc(x, y, 6, 0, Math.PI * 2); ctx.fillStyle = rgba(STAGE, 1); ctx.fill();
        ctx.beginPath(); ctx.arc(x, y, 4, 0, Math.PI * 2); ctx.fillStyle = color(r.item.opts.color); ctx.fill();
      });
      ctx.save();
      ctx.shadowColor = "rgba(2,4,14,.6)"; ctx.shadowBlur = 18; ctx.shadowOffsetY = 6;
      roundRect(bx, by, w, h, 9); ctx.fillStyle = "rgba(16,20,46,.98)"; ctx.fill();
      ctx.restore();
      roundRect(bx + 0.5, by + 0.5, w - 1, h - 1, 9); ctx.strokeStyle = "rgba(124,134,224,.45)"; ctx.lineWidth = 1; ctx.stroke();
      let y = by + inset + rowH / 2 - 2;
      const right = bx + w - inset;
      const value = function (text, unit, yy) {
        let xx = right;
        if (unit) { drawText(unit, xx, yy, unitFont, MUTE, "right"); xx -= textWidth(unit, unitFont) + 5; }
        drawText(text, xx, yy, numFont, INK, "right");
      };
      drawRich(head, bx + inset, y, F.read, 400, MUTE, "left");
      value(headValue, X.unit, y);
      if (rows.length) {
        ctx.strokeStyle = "rgba(124,134,224,.25)"; ctx.lineWidth = hair(1);
        line(bx + inset, crisp(y + rowH / 2 + 2), bx + w - inset, crisp(y + rowH / 2 + 2));
        y += 5;
      }
      rows.forEach(function (r, i) {
        y += rowH;
        drawKey(r.item, bx + inset, y);
        drawRich(r.label, bx + inset + KEY + 6, y, F.read, 400, rgba(INK, 0.82), "left");
        value(texts[i], r.unit, y);
      });
    }
    function setHover(x, byKey) {
      hover = x === null || !P ? null : clamp(x, Math.min(X.lo, X.hi), Math.max(X.lo, X.hi));
      hoverByKey = !!byKey;
      tell(true);
      if (group) group.plots.forEach(function (p) { if (p !== api) p.hover(hover); });   // one crosshair for linked charts
      invalidate();
    }
    // Tell the page (plot.onHover) and, for a keyboard, the screen reader what the crosshair shows.
    function tell(calls) {
      if (hover === hoverShown && calls) return;
      hoverShown = hover;
      const info = hover === null || !cols ? null : { x: hover, values: readoutRows().map(function (r) { return { name: r.name, label: r.label, y: r.y }; }) };
      if (calls) hoverCalls.forEach(function (f) { f(info); });
      if (info && hoverByKey) {
        live.textContent = plain((X.short || X.label || "x") + " " + xText(hover) + (X.unit ? " " + X.unit : "") + ": " +
          readoutRows().map(function (r) { return r.label + " " + (r.item.opts.format ? r.item.opts.format(r.y) : valueText(Y, r.y)) + (r.unit ? " " + r.unit : ""); }).join(", "));
      }
    }
    function pointerX(e) {
      const box = canvas.getBoundingClientRect();
      return xAt(clamp(e.clientX - box.left, P.x0, P.x1));
    }
    // A mouse or a pen moves the crosshair by hovering. A finger sets it with a tap and moves it
    // with a horizontal drag (a vertical drag scrolls the page: touch-action: pan-y); it stays
    // where the finger left it, until a tap somewhere else on the page takes it away.
    // A finger that goes down may be on its way down the page: the browser then takes the gesture
    // over to scroll and says so with pointercancel. So a finger sets the crosshair only when it
    // is lifted again (a tap) or once it has travelled sideways, and a cancelled gesture puts
    // back what was there before.
    let byFinger = false, finger = null;
    function onMove(e) {
      if (!P) return;
      if (e.pointerType !== "touch") { byFinger = false; setHover(pointerX(e), false); return; }
      if (!finger || finger.id !== e.pointerId) return;
      const dx = Math.abs(e.clientX - finger.x), dy = Math.abs(e.clientY - finger.y);
      if (!finger.live && dx > 10 && dx > dy) finger.live = true;
      if (finger.live) { byFinger = true; setHover(pointerX(e), false); }
    }
    function onDown(e) {
      if (!P) return;
      if (e.pointerType === "touch") finger = { id: e.pointerId, x: e.clientX, y: e.clientY, live: false, held: hover, heldByFinger: byFinger };
      else { byFinger = false; setHover(pointerX(e), false); }
    }
    function onUp(e) {
      if (!finger || finger.id !== e.pointerId) return;
      finger = null;
      if (P) { byFinger = true; setHover(pointerX(e), false); }
    }
    function onCancel(e) {
      if (!finger || finger.id !== e.pointerId) return;
      const was = finger;
      finger = null;
      if (was.live) { byFinger = was.heldByFinger; setHover(was.held, false); }   // the page scrolled: as it was before
    }
    function onLeave(e) { if (e.pointerType !== "touch") setHover(null, false); }
    function onOutside(e) {
      if (hover === null || !byFinger || e.target === canvas) return;
      if (group && group.plots.some(function (p) { return p.canvas === e.target; })) return;   // a linked chart: it takes over
      setHover(null, false);
    }
    function onKey(e) {
      if (!P) return;
      const span = P.x1 - P.x0, step = (e.shiftKey ? 10 : 1) * span / 100;
      let px = hover === null ? null : sx(hover);
      if (e.key === "Escape") { setHover(null, false); return; }
      if (e.key === "ArrowLeft") px = px === null ? P.x0 + span / 2 : px - step;
      else if (e.key === "ArrowRight") px = px === null ? P.x0 + span / 2 : px + step;
      else if (e.key === "Home") px = P.x0;
      else if (e.key === "End") px = P.x1;
      else return;
      e.preventDefault();
      setHover(xAt(clamp(px, P.x0, P.x1)), true);
    }
    function onBlur() { if (hoverByKey) setHover(null, false); }

    // ---------------------------------------------------------------- when to draw
    function draw(now) {
      busy = tweening = false;
      if (!fit()) return;
      autoRange(now);
      moveAxis(X, now); moveAxis(Y, now);
      fade(now);
      // Lay the chart out and place the labels; when a direct label finds no free place, do it
      // once more with a legend above the plot (unless the page said legend: false).
      // once more with a legend above the plot (unless the page said legend: false). A reference
      // line whose label finds no clean place joins the legend in a further pass.
      if (o.legend !== false && items.some(function (it) { return isLine(it) && it.opts.legend === true && labelOf(it); })) legendOn = true;
      for (let pass = 0; pass < 5; pass++) {
        layout();
        if (!fixedCss && legendRows !== extra) { extra = legendRows; fit(); layout(); }   // the canvas grows by the legend
        sample();
        update(now);
        planLabels(now);
        if (!labelsFailed) break;
        legendOn = true;
      }
      paint(now);
      lastNow = now;
      drawn = true; stale = false;
      if (!described) relabel(summaryText());            // the ranges may have been found only now
    }
    function frame(now) {
      raf = 0;
      if (destroyed || !ready || inView === null) return;                     // not yet known whether it is in view
      if (!inView && drawn) { stale = true; lastNow = 0; return; }            // scrolled out of view: rest
      if (inView && introT0 === null) { introT0 = now; introDone = still || o.intro === false; }
      draw(now);
      if (busy) invalidate();
    }
    function invalidate() { if (!raf && !destroyed) raf = requestAnimationFrame(frame); }
    function changed(structure) {
      stale = true;
      if (structure && !described) relabel(summary());
      if (tables.length) { clearTimeout(tableTimer); tableTimer = setTimeout(fillTables, 120); }
      invalidate();
    }

    // ---------------------------------------------------------------- for readers who do not see the picture
    // The automatic aria-label. The ranges are those the chart shows: found from the data where
    // the page gave none, in the right order, and above zero on a logarithmic axis. summary() works
    // them out without touching the chart (the next picture finds its ranges itself, and glides to
    // them); a picture that was just drawn knows them already and calls summaryText() directly.
    function summary() {
      const kept = [X.min, X.max, Y.min, Y.max];
      autoRange();
      const text = summaryText();
      X.min = kept[0]; X.max = kept[1]; Y.min = kept[2]; Y.max = kept[3];
      return text;
    }
    let labelled = null;
    function relabel(text) { if (text !== labelled) { labelled = text; canvas.setAttribute("aria-label", text); } }
    function summaryText() {
      const range = (a) => (a.label || "value") + " from " + short(a.min) + " to " + short(a.max) + (a.unit ? " " + a.unit : "");
      const names = (kind) => items.filter(function (it) { return it.kind === kind && it.opts.label; }).map(function (it) { return it.opts.label; });
      const curves = names("curve"), lines = names("hline").concat(names("vline"));
      return plain("Chart. Horizontal axis: " + range(X) + (X.log ? ", logarithmic" : "") + ". Vertical axis: " + range(Y) + (Y.log ? ", logarithmic" : "") + "." +
        (curves.length ? " Curves: " + curves.join(", ") + "." : "") + (lines.length ? " Reference lines: " + lines.join(", ") + "." : "") +
        " Arrow keys move a crosshair that reads the values.");
    }
    api.describe = function (text) { described = true; labelled = null; canvas.setAttribute("aria-label", text); return api; };
    // The same numbers as a table: plot.table(9) returns a <table> with 9 rows, kept up to date.
    api.table = function (rows) {
      const el = document.createElement("table");
      el.className = "plot-table";
      tables.push({ el: el, rows: rows || 9 });
      fillTables();
      return el;
    };
    function fillTables() {
      tables.forEach(function (t) {
        autoRange();
        const curves = items.filter(function (it) { return it.kind === "curve" && it.stroke && it.opts.readout !== false && it.opts.label; });
        const cell = function (tag, text) { const c = document.createElement(tag); c.textContent = plain(text); return c; };
        const unit = (u) => (u ? " (" + u + ")" : "");
        t.el.textContent = "";
        const head = t.el.createTHead().insertRow();
        head.append(cell("th", (X.label || X.short || "x") + unit(X.unit)));
        curves.forEach(function (it) { head.append(cell("th", it.opts.label + unit(it.opts.unit == null ? Y.unit : it.opts.unit))); });
        const body = t.el.createTBody(), a = X.log ? Math.log10(X.min) : X.min, b = X.log ? Math.log10(X.max) : X.max;
        for (let i = 0; i < t.rows; i++) {
          const u = a + (b - a) * i / Math.max(1, t.rows - 1), x = X.log ? Math.pow(10, u) : u, row = body.insertRow();
          row.append(cell("td", X.format ? String(X.format(x)) : short(x)));
          curves.forEach(function (it) { const v = valueOf(it, x); row.append(cell("td", it.opts.format ? String(it.opts.format(v)) : valueText(Y, v))); });
        }
      });
    }

    // ---------------------------------------------------------------- the rest of what the page can call
    api.onHover = function (f) { hoverCalls.push(f); return api; };
    // Put the crosshair at x (null takes it away) without calling plot.onHover: for linking two charts.
    api.hover = function (x) { hover = x === null || x === undefined ? null : x; hoverByKey = false; hoverShown = hover; invalidate(); return api; };
    api.redraw = function () { widths.clear(); runCache.clear(); changed(true); return api; };
    api.destroy = function () {
      destroyed = true;
      cancelAnimationFrame(raf); clearTimeout(tableTimer);
      if (resizer) resizer.disconnect();
      if (watcher) watcher.disconnect();
      window.removeEventListener("resize", invalidate);
      document.removeEventListener("pointerdown", onOutside, true);
      ["pointermove", "pointerdown", "pointerup", "pointercancel", "pointerleave", "keydown", "blur"].forEach(function (type, i) {
        canvas.removeEventListener(type, [onMove, onDown, onUp, onCancel, onLeave, onKey, onBlur][i]);
      });
      if (motion.removeEventListener) motion.removeEventListener("change", onMotion);
      live.remove();
      // the canvas is no chart any more: what made it one for a keyboard and a screen reader goes
      // (the classes and the last picture stay)
      Object.keys(found).forEach(function (name) { if (found[name] === null) canvas.removeAttribute(name); else canvas.setAttribute(name, found[name]); });
      return api;
    };
    api.canvas = canvas;
    // For tests: where the labels sit in the last picture, and the rectangle of the plot.
    api._layout = function () {
      return { plot: P && { x0: P.x0, y0: P.y0, x1: P.x1, y1: P.y1 }, width: W, height: H, legend: !!legend, fonts: F, x: [X.lo, X.hi], y: [Y.lo, Y.hi],
        labels: labels.map(function (L) { return { name: L.name, text: L.text, x: L.x, y: L.y, w: L.w, h: L.h, ink: L.ink, alpha: L.alpha }; }) };
    };
    api._join = function (g) { group = g; changed(true); };

    // ---------------------------------------------------------------- start
    addStyle();
    canvas.classList.add("plot");
    if (alone) canvas.classList.add("plot-alone");
    const found = {};                                     // what the canvas had before it became a chart, for destroy()
    ["role", "aria-roledescription", "aria-label", "tabindex"].forEach(function (name) { found[name] = canvas.getAttribute(name); });
    canvas.setAttribute("role", "img");
    canvas.setAttribute("aria-roledescription", "chart");
    if (!canvas.hasAttribute("tabindex")) canvas.tabIndex = 0;
    if (o.label) api.describe(o.label); else relabel(summary());
    const live = document.createElement("div");           // what the keyboard crosshair reads, for screen readers
    live.className = "plot-live";
    live.setAttribute("aria-live", "polite");
    canvas.after(live);

    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    still = motion.matches;
    const onMotion = function () { still = motion.matches; };
    if (motion.addEventListener) motion.addEventListener("change", onMotion);

    canvas.addEventListener("pointermove", onMove);
    canvas.addEventListener("pointerdown", onDown);
    canvas.addEventListener("pointerup", onUp);
    canvas.addEventListener("pointercancel", onCancel);
    canvas.addEventListener("pointerleave", onLeave);
    document.addEventListener("pointerdown", onOutside, true);
    canvas.addEventListener("keydown", onKey);
    canvas.addEventListener("blur", onBlur);
    window.addEventListener("resize", invalidate);        // also when the visitor zooms the page
    const resizer = "ResizeObserver" in window ? new ResizeObserver(function () { stale = true; invalidate(); }) : null;
    if (resizer) resizer.observe(canvas);
    const watcher = "IntersectionObserver" in window ? new IntersectionObserver(function (entries) {
      inView = entries[entries.length - 1].isIntersecting;
      if (inView ? stale || !introDone : !drawn) invalidate();   // out of view it is drawn once (for printing), then it rests
    }, { rootMargin: "120px" }) : null;
    if (watcher) watcher.observe(canvas); else inView = true;

    // Wait for the two typefaces before the first picture, so that the text does not jump
    // (but never longer than a second and a half: a chart in a fallback face beats no chart).
    const faces = document.fonts && document.fonts.load
      ? Promise.all([document.fonts.load("500 13px 'Instrument Sans'"), document.fonts.load("400 12px 'IBM Plex Mono'"), document.fonts.load("500 12px 'IBM Plex Mono'")])
      : Promise.resolve();
    const start = function () { if (!ready) { ready = true; widths.clear(); invalidate(); } };
    faces.then(start, start);
    setTimeout(start, 1500);

    return api;
  }

  // Charts that belong together (one above the other, the same x-axis): they get the same left and
  // right margin, so that their x-axes line up, and one crosshair that moves in all of them.
  function link(plots) {
    const group = { left: 0, right: 0, plots: plots.slice() };
    plots.forEach(function (p) { p._join(group); });
  }

  window.Plot = { create: create, link: link, color: color, above: above, palette: SERIES.slice(), version: "1.0" };
})();
