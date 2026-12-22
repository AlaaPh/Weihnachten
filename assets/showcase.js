/* The showcase page (showcase/index.html).
 *
 * It shows the models of assets/showcase-data.js: structures that the von Freymann group (RPTU)
 * and the Wegener group (KIT) made by direct laser writing, each redrawn as a GWL script from
 * the dimensions its paper states. This script
 *
 *   - joins every entry with its paper in data/papers.js (the citation) and data/facts.js (the
 *     stated dimensions with their quotes, the setup with its quotes);
 *   - shows the Blender picture of every entry on its card (assets/renders/index.js; how they are
 *     made: tools/blender/README.md);
 *   - runs each script once (GWL.run, PrintSim.plan) and draws a flat still of the planned lines
 *     with a scale bar, small, beside the words of the card. A still needs no WebGL;
 *   - opens ONE model at a time in the 3D player (PrintLab.player). The player of the model
 *     that was open before is disposed first, so the page never holds more than one WebGL
 *     context;
 *   - filters by group, kind and search word, and keeps the state in the address:
 *     #model=<id>&group=kit&kind=waveguide&q=word.
 *
 * Classic script, no modules, nothing from the network. It needs common.js, data/papers.js,
 * data/facts.js, stage3d.js, lab/gwl.js, lab/sim.js, lab/player.js and showcase-data.js before it.
 * For tests it leaves window.DLW_SHOWCASE_PAGE = { entries, state, ready, stills, player() }.
 */
(function () {
  "use strict";

  const $ = function (id) { return document.getElementById(id); };
  const DATA = window.DLW_DATA || {}, SHOW = window.DLW_SHOWCASE;
  const GWL = window.GWL, Sim = window.PrintSim, PrintLab = window.PrintLab, Stage3D = window.Stage3D;
  const RENDERS = window.DLW_RENDERS || {};
  if (!SHOW || !DATA.facts || !DATA.papers || !GWL || !Sim) {
    const note = $("show-missing"); if (note) note.hidden = false;
    return;
  }

  /* ----------------------------------------------------------------------- small helpers --- */
  function el(tag, attrs, kids) {
    const node = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      const v = attrs[k];
      if (v == null || v === false) return;
      if (k === "class") node.className = v; else if (k === "text") node.textContent = v; else node.setAttribute(k, v === true ? "" : v);
    });
    (kids || []).forEach(function (kid) { if (kid != null && kid !== false) node.append(kid); });
    return node;
  }
  // Folding for the search, as the library does it: case, accents, ß, and "joerg" = "jorg" = "Jörg".
  const LETTERS = { "ß": "ss", "ø": "o", "æ": "ae", "œ": "oe", "ł": "l", "đ": "d", "ð": "d", "þ": "th", "ı": "i" };
  function fold(text) {
    return String(text == null ? "" : text).normalize("NFC").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
      .replace(/[ßøæœłđðþı]/g, function (c) { return LETTERS[c]; }).replace(/\s+/g, " ").trim();
  }
  function collapse(folded) { return folded.replace(/ae/g, "a").replace(/oe/g, "o").replace(/ue/g, "u"); }
  function plain(html) { return String(html || "").replace(/<[^>]+>/g, ""); }
  function nice(x) { // a length in µm, short
    const a = Math.abs(x);
    return a >= 100 ? x.toFixed(0) : a >= 10 ? x.toFixed(1).replace(/\.0$/, "") : x.toFixed(2).replace(/0$/, "").replace(/\.0$/, "");
  }
  function toBase64Url(text) {
    const bytes = new TextEncoder().encode(text); let bin = "";
    for (let i = 0; i < bytes.length; i += 8192) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 8192));
    return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }

  /* ---------------------------------------------------------------- the entries, joined --- */
  const factsById = new Map(DATA.facts.papers.map(function (p) { return [p.id, p]; }));
  const papersById = new Map(DATA.papers.papers.map(function (p) { return [p.id, p]; }));
  const KIND_LABEL = new Map(SHOW.kinds);
  const GROUPS = [["rptu", "von Freymann group, RPTU"], ["kit", "Wegener group, KIT"]];
  const SETUP_LABEL = { machine: "Machine", laser: "Laser", objective: "Objective", configuration: "Configuration", resist: "Resist",
    substrate: "Substrate", scanning: "Scanning", speed: "Speed", power: "Power", hatching_slicing: "Hatching and slicing",
    development: "Development", post: "After development" };

  function shortCite(p) {
    const first = (p.authors && p.authors[0] || "").split(" ").pop();
    return first + (p.authors && p.authors.length > 2 ? " et al." : p.authors && p.authors.length === 2 ? " and " + p.authors[1].split(" ").pop() : "") + ", " + p.year;
  }
  function fullCite(p) {
    const a = p.authors || [], names = a.length > 7 ? a.slice(0, 6).join(", ") + " and " + (a.length - 6) + " more" : a.join(", ");
    let where = p.venue || "";
    if (p.volume) where += " " + p.volume;
    if (p.pages) where += ", " + p.pages;
    return { names: names, title: plain(p.title), where: where + " (" + p.year + ")" };
  }

  const entries = SHOW.entries.map(function (raw) {
    const facts = factsById.get(raw.paper), paper = papersById.get(raw.paper) || facts;
    const structure = facts ? facts.structures.filter(function (s) { return s.name === raw.structure; })[0] : null;
    if (!facts || !structure) return null;
    const groups = facts.group === "both" ? ["rptu", "kit"] : [String(facts.group).toLowerCase()];
    const e = { raw: raw, id: raw.id, facts: facts, paper: paper, structure: structure, groups: groups, inLibrary: papersById.has(raw.paper),
      result: null, job: null, still: null, problems: [], size: null };
    e.search = collapse(fold([raw.title, raw.what, raw.structure, raw.kinds.map(function (k) { return KIND_LABEL.get(k); }).join(" "),
      (paper.authors || []).join(" "), plain(paper.title), paper.venue, paper.year, raw.alt].join(" ")));
    return e;
  }).filter(Boolean);
  const byId = new Map(entries.map(function (e) { return [e.id, e]; }));

  /* ------------------------------------------------ run a script once: the job of an entry --- */
  function dipIn(objective) { const o = Sim.objectives[objective]; return !!o && /dip/i.test(String(o.immersion || "")); }
  function prepare(e) {
    if (e.result) return e;
    const sim = e.raw.sim;
    try {
      e.result = GWL.run(e.raw.script, { machine: { configuration: dipIn(sim.objective) ? "dip-in" : "oil" } });
      e.problems = e.result.problems.filter(function (p) { return p.level === "error"; }).map(function (p) { return "Line " + p.line + ": " + p.message; });
      if (e.result.ok) {
        e.job = Sim.plan(e.result.events, { objective: sim.objective, resist: sim.resist });
        const seen = {};
        e.job.findings.forEach(function (f) {
          if (f.level !== "error" || seen[f.message]) return;
          seen[f.message] = 1; e.problems.push((f.line ? "Line " + f.line + ": " : "") + f.message);
        });
        const b = e.job.bounds;
        // The size of what is written: the paths plus half a line on every side, from the glass up.
        let w = 0, h = 0;
        e.job.segments.forEach(function (s) { if (s.width > w) w = s.width; if (s.height > h) h = s.height; });
        e.size = { x: b[1][0] - b[0][0] + w, y: b[1][1] - b[0][1] + w, z: Math.max(0, b[1][2]) + h / 2, line: [w, h] };
      }
    } catch (err) {
      e.result = e.result || { ok: false, problems: [] };
      e.problems.push(String(err && err.message || err));
    }
    return e;
  }

  /* --------------------------------------------------- the still: a flat drawing of a job --- */
  // An orthographic view of the planned lines, far ones first, each as a stroke with the width
  // the simulator predicts. It is a drawing of the programmed paths, not of the dose surface.
  const LOOK = (Stage3D && Stage3D.look) || {};
  function rgb(hex) { const n = parseInt(String(hex || "#ffffff").replace("#", ""), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
  const C_LIGHT = rgb(LOOK.polymer || "#f2f5ff"), C_SHADE = rgb(LOOK.polymerShade || "#7078e8"), C_STAGE = rgb("#0a0d1b");
  function mix(a, b, t) { return "rgb(" + Math.round(a[0] + (b[0] - a[0]) * t) + "," + Math.round(a[1] + (b[1] - a[1]) * t) + "," + Math.round(a[2] + (b[2] - a[2]) * t) + ")"; }

  function drawStill(canvas, e, cssW, cssH) {
    const job = e.job, ctx = canvas.getContext("2d");
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(cssW * dpr); canvas.height = Math.round(cssH * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cssW, cssH);
    if (!job || !job.segments.length) return { barUm: 0, barShare: 0 };
    const flip = dipIn(e.raw.sim.objective) ? -1 : 1; // dip-in: the structure hangs from the glass, as in the player
    const view = e.raw.view || {}, az = (view.azimuth == null ? 30 : view.azimuth) * Math.PI / 180;
    const elv = (view.elevation == null ? 22 : view.elevation) * flip * Math.PI / 180;
    const ca = Math.cos(az), sa = Math.sin(az), ce = Math.cos(elv), se = Math.sin(elv);
    const b = job.bounds, cx = (b[0][0] + b[1][0]) / 2, cy = (b[0][1] + b[1][1]) / 2;
    function P(p) {
      const x = p[0] - cx, y = p[1] - cy, z = Math.max(0, p[2]) * flip;
      const xr = x * ca + y * sa, yr = -x * sa + y * ca;
      return [xr, z * ce + yr * se, yr * ce - z * se];
    }
    const segs = job.segments, n = segs.length, list = new Array(n);
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, d0 = Infinity, d1 = -Infinity;
    for (let i = 0; i < n; i++) {
      const s = segs[i], a = P(s.a), c = P(s.b);
      const dx = s.b[0] - s.a[0], dy = s.b[1] - s.a[1], dz = s.b[2] - s.a[2], len = Math.hypot(dx, dy, dz) || 1, up = (dz / len) * (dz / len);
      const w = s.width || 0.12, h = s.height || 0.3, flat = Math.hypot(h * ce, w * se);
      const t = flat * (1 - up) + w * up, depth = (a[2] + c[2]) / 2;
      list[i] = [a[0], a[1], c[0], c[1], depth, t, s.state];
      const m = t / 2;
      x0 = Math.min(x0, a[0] - m, c[0] - m); x1 = Math.max(x1, a[0] + m, c[0] + m);
      y0 = Math.min(y0, a[1] - m, c[1] - m); y1 = Math.max(y1, a[1] + m, c[1] + m);
      if (depth < d0) d0 = depth; if (depth > d1) d1 = depth;
    }
    // the glass: the rectangle of the job on z = 0, with a margin
    const mg = Math.max(b[1][0] - b[0][0], b[1][1] - b[0][1]) * 0.12 + 0.6;
    const glass = [[b[0][0] - mg, b[0][1] - mg, 0], [b[1][0] + mg, b[0][1] - mg, 0], [b[1][0] + mg, b[1][1] + mg, 0], [b[0][0] - mg, b[1][1] + mg, 0]].map(P);
    glass.forEach(function (g) { x0 = Math.min(x0, g[0]); x1 = Math.max(x1, g[0]); y0 = Math.min(y0, g[1]); y1 = Math.max(y1, g[1]); });
    const pad = 14, padB = 30;
    const scale = Math.min((cssW - 2 * pad) / Math.max(1e-6, x1 - x0), (cssH - pad - padB) / Math.max(1e-6, y1 - y0));
    const ox = cssW / 2 - (x0 + x1) / 2 * scale, oy = pad + (cssH - pad - padB) / 2 + (y0 + y1) / 2 * scale;
    const X = function (x) { return ox + x * scale; }, Y = function (y) { return oy - y * scale; };

    function drawGlass() {
      ctx.beginPath();
      glass.forEach(function (g, i) { if (i) ctx.lineTo(X(g[0]), Y(g[1])); else ctx.moveTo(X(g[0]), Y(g[1])); });
      ctx.closePath();
      ctx.fillStyle = "rgba(150,165,255,0.09)"; ctx.fill();
      ctx.strokeStyle = "rgba(150,165,255,0.38)"; ctx.lineWidth = 1; ctx.stroke();
    }
    // Seen from above the glass lies behind the structure; a dip-in view from below sees the structure first.
    if (flip > 0 || elv > 0) drawGlass();
    list.sort(function (p, q) { return q[4] - p[4]; });
    ctx.lineCap = "round"; ctx.lineJoin = "round";
    const range = Math.max(1e-6, d1 - d0), edge = "rgba(" + C_STAGE[0] + "," + C_STAGE[1] + "," + C_STAGE[2] + ",0.55)";
    for (let i = 0; i < n; i++) {
      const s = list[i], wpx = Math.max(1, s[5] * scale), near = 1 - (s[4] - d0) / range;
      ctx.beginPath(); ctx.moveTo(X(s[0]), Y(s[1])); ctx.lineTo(X(s[2]), Y(s[3]));
      if (wpx > 2.2) { ctx.strokeStyle = edge; ctx.lineWidth = wpx + 1.4; ctx.stroke(); }
      ctx.strokeStyle = mix(C_SHADE, C_LIGHT, 0.12 + 0.88 * near * near);
      ctx.globalAlpha = s[6] === "under" ? 0.35 : 1;
      ctx.lineWidth = wpx; ctx.stroke(); ctx.globalAlpha = 1;
    }
    if (flip < 0 && elv <= 0) drawGlass();
    // the scale bar: a round length near a quarter of the picture
    const want = (cssW * 0.26) / scale, steps = [0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50, 100, 200];
    let um = steps[0];
    steps.forEach(function (s) { if (s <= want) um = s; });
    return { barUm: um, barShare: um * scale / cssW };
  }

  /* ------------------------------------------------------------------------------ state --- */
  const state = { model: "", group: "", kind: "", q: "" };
  function readHash() {
    const s = { model: "", group: "", kind: "", q: "" };
    String(location.hash || "").replace(/^#/, "").split("&").forEach(function (part) {
      const i = part.indexOf("="); if (i < 1) return;
      const k = part.slice(0, i); let v = part.slice(i + 1);
      try { v = decodeURIComponent(v.replace(/\+/g, " ")); } catch (err) { /* keep it as it is */ }
      if (k in s) s[k] = v;
    });
    if (!byId.has(s.model)) s.model = "";
    if (!GROUPS.some(function (g) { return g[0] === s.group; })) s.group = "";
    if (!KIND_LABEL.has(s.kind)) s.kind = "";
    return s;
  }
  function hashOf(s) {
    const parts = [];
    ["model", "group", "kind", "q"].forEach(function (k) { if (s[k]) parts.push(k + "=" + encodeURIComponent(s[k])); });
    return parts.length ? "#" + parts.join("&") : "";
  }
  function hrefFor(patch) { return hashOf(Object.assign({}, state, patch)) || "#models"; }
  let writing = false;
  function writeHash() {
    const want = hashOf(state);
    if ((location.hash || "") === want || (!want && /^#?(models|missing)?$/.test(location.hash || ""))) return;
    writing = true;
    try { history.replaceState(null, "", want || location.pathname + location.search); }
    catch (err) { location.hash = want; } // file:// in some browsers
    setTimeout(function () { writing = false; }, 0);
  }
  function matches(e, s, skip) {
    if (skip !== "group" && s.group && e.groups.indexOf(s.group) < 0) return false;
    if (skip !== "kind" && s.kind && e.raw.kinds.indexOf(s.kind) < 0) return false;
    if (s.q) {
      const words = collapse(fold(s.q)).split(" ").filter(Boolean);
      for (let i = 0; i < words.length; i++) if (e.search.indexOf(words[i]) < 0) return false;
    }
    return true;
  }

  /* ---------------------------------------------------------------------------- the cards --- */
  const grid = $("grid"), cards = new Map(), stills = new Map();
  function groupTags(e) {
    return e.groups.map(function (g) { return el("span", { class: "tag" }, [el("i", { class: "g-" + g }), g === "rptu" ? "von Freymann group" : "Wegener group"]); });
  }
  function card(e) {
    const raw = e.raw;
    const canvas = el("canvas", { "aria-hidden": "true" });
    const bar = el("span", { class: "show-scale", "aria-hidden": "true" }, [el("i"), el("b")]);
    const link = el("a", { class: "show-open", href: "#model=" + e.id, "aria-describedby": "alt-" + e.id }, [raw.title]);
    const size = el("p", { class: "show-size" });
    const still = el("div", { class: "show-still" }, [canvas, bar]);
    // The Blender picture is what the card shows; without one, the flat drawing takes its place.
    const pic = RENDERS[raw.id], shot = pic ? el("img", { src: "../" + pic.small, srcset: "../" + pic.small + " 640w, ../" + pic.large + " 1600w",
      sizes: "(max-width: 760px) 92vw, (max-width: 1180px) 46vw, 530px", width: 1600, height: 900, loading: "lazy", decoding: "async", alt: pic.alt }) : null;
    if (shot) shot.addEventListener("error", function () { li.classList.add("plain"); });
    const li = el("li", { class: "show-card" + (shot ? "" : " plain"), "data-id": e.id }, [
      shot ? el("div", { class: "show-shot" }, [shot]) : null,
      still,
      el("div", { class: "show-card-text" }, [
        el("h3", {}, [link]),
        el("p", { class: "show-cite" }, [shortCite(e.paper) + " · " + (e.paper.venue || "")]),
        size,
        el("p", { class: "tags" }, groupTags(e).concat(raw.kinds.map(function (k) { return el("span", { class: "tag" }, [KIND_LABEL.get(k)]); }))),
        el("p", { class: "lib-sr", id: "alt-" + e.id }, ["The model in words: " + raw.alt]),
      ]),
    ]);
    cards.set(e.id, { li: li, canvas: canvas, bar: bar, size: size, link: link, drawn: false });
    return li;
  }
  entries.forEach(function (e) { grid.append(card(e)); });

  function sizeLine(e) {
    if (!e.size) return "The script of this model has an error.";
    return "Model: " + nice(e.size.x) + " × " + nice(e.size.y) + " × " + nice(e.size.z) + " µm";
  }
  function paintCard(e) {
    const c = cards.get(e.id);
    if (!c || c.drawn) return;
    prepare(e);
    c.drawn = true;
    c.size.textContent = sizeLine(e);
    if (!e.job) { c.li.classList.add("bad"); return; }
    const info = drawStill(c.canvas, e, 360, 240);
    stills.set(e.id, info);
    c.bar.firstChild.style.width = (info.barShare * 100).toFixed(2) + "%";
    c.bar.lastChild.textContent = info.barUm + " µm";
    c.bar.dataset.um = info.barUm;
  }
  // Draw the stills one after the other, the visible ones first, without blocking the page.
  const queue = entries.slice();
  let resolveReady; const ready = new Promise(function (r) { resolveReady = r; });
  function pump() {
    const t0 = performance.now();
    while (queue.length && performance.now() - t0 < 24) {
      // first a card that is shown and near the window, then the rest
      let i = queue.findIndex(function (e) { const li = cards.get(e.id).li; if (li.hidden) return false; const r = li.getBoundingClientRect(); return r.bottom > -200 && r.top < innerHeight + 400; });
      if (i < 0) i = 0;
      paintCard(queue.splice(i, 1)[0]);
    }
    if (queue.length) setTimeout(pump, 30); else resolveReady();
  }

  /* --------------------------------------------------------------------------- the filters --- */
  const chipSets = {};
  function chips(holder, name, options) {
    const set = { inputs: new Map(), counts: new Map(), labels: new Map() };
    [["", "all"]].concat(options).forEach(function (o) {
      const input = el("input", { type: "radio", name: "show-" + name, value: o[0] });
      const n = el("span", { class: "n" });
      const label = el("label", { class: "chip" }, [input, el("span", { class: "body" }, [o[1], n])]);
      input.addEventListener("change", function () { if (input.checked) { const patch = {}; patch[name] = o[0]; change(patch); } });
      set.inputs.set(o[0], input); set.counts.set(o[0], n); set.labels.set(o[0], label);
      holder.append(label);
    });
    chipSets[name] = set;
  }
  chips($("f-group"), "group", GROUPS);
  chips($("f-kind"), "kind", SHOW.kinds);
  const qInput = $("q");
  let typing = 0;
  qInput.addEventListener("input", function () { clearTimeout(typing); typing = setTimeout(function () { change({ q: qInput.value.trim() }); }, 120); });
  function resetAll() { change({ group: "", kind: "", q: "" }); qInput.focus(); }
  $("reset").addEventListener("click", resetAll);
  $("reset2").addEventListener("click", resetAll);

  function change(patch) {
    Object.assign(state, patch);
    writeHash();
    render();
  }

  function render() {
    // the controls
    if (document.activeElement !== qInput || qInput.value.trim() !== state.q) qInput.value = state.q;
    ["group", "kind"].forEach(function (name) {
      const set = chipSets[name];
      set.inputs.forEach(function (input, key) {
        input.checked = key === state[name];
        const s = Object.assign({}, state); s[name] = key;
        const count = entries.filter(function (e) { return matches(e, s); }).length;
        set.counts.get(key).textContent = count;
        set.labels.get(key).classList.toggle("zero", !count);
      });
    });
    // the cards
    let shown = 0;
    entries.forEach(function (e) {
      const c = cards.get(e.id), on = matches(e, state);
      c.li.hidden = !on; if (on) shown++;
      c.link.setAttribute("href", hrefFor({ model: e.id }));
      if (state.model === e.id) c.link.setAttribute("aria-current", "true"); else c.link.removeAttribute("aria-current");
      c.li.classList.toggle("open", state.model === e.id);
    });
    const filtered = !!(state.group || state.kind || state.q);
    $("count").textContent = filtered ? shown + " of " + entries.length + " models" : entries.length + " models";
    $("reset").hidden = !filtered;
    $("empty").hidden = shown > 0;
    grid.hidden = shown === 0;
    showDetail();
    const outside = document.getElementById("detail-outside");
    if (outside) outside.hidden = !state.model || !byId.get(state.model) || matches(byId.get(state.model), state);
    if (queue.length) setTimeout(pump, 0);
  }

  /* ------------------------------------------------------------------- the opened model --- */
  const detail = $("detail");
  let player = null, opened = "", token = 0;
  function closePlayer() {
    const p = player; player = null;
    if (p) { try { p.dispose(); } catch (err) { /* it is gone either way */ } }
  }
  function quoteCell(quote) {
    return el("details", { class: "show-quote" }, [el("summary", {}, ["quote"]), el("q", {}, [quote])]);
  }
  function statedTable(e) {
    const raw = e.raw, body = el("tbody");
    const rows = (raw.uses || []).map(function (u) { return { u: u, s: e.structure, si: e.facts.structures.indexOf(e.structure) }; })
      .concat((raw.usesOther || []).map(function (u) {
        const s = e.facts.structures.filter(function (x) { return x.name === u.structure; })[0];
        return { u: u, s: s, si: e.facts.structures.indexOf(s), other: true };
      }));
    rows.forEach(function (r) {
      const d = r.s && r.s.dimensions[r.u.dim]; if (!d) return;
      body.append(el("tr", { "data-paper": e.facts.id, "data-structure": r.si, "data-dim": r.u.dim }, [
        el("th", { scope: "row" }, [d.what || "stated in the same sentence", r.other ? el("span", { class: "show-from" }, [" (of the structure “" + r.s.name + "” in the same paper)"]) : null]),
        el("td", { class: "v" }, [el("span", { class: "show-value" }, [d.value]), d.narrowed ? el("span", { class: "show-nmark", title: "A second reader shortened this entry so that it says only what the quote says." }, ["narrowed"]) : null,
          el("span", { class: "use" }, ["In the model: " + r.u.as + "."]), quoteCell(d.quote)]),
      ]));
    });
    return el("div", { class: "show-table-wrap" }, [el("table", { class: "show-table stated" }, [
      el("thead", {}, [el("tr", {}, [el("th", { scope: "col" }, ["Dimension"]), el("th", { scope: "col" }, ["Value in the paper, and what the model does with it"])])]), body])]);
  }
  function chosenTable(e) {
    const body = el("tbody");
    e.raw.chosen.forEach(function (c) {
      body.append(el("tr", {}, [el("th", { scope: "row" }, [c[0]]), el("td", { class: "v" }, [el("span", { class: "show-pick" }, [c[1]]), el("span", { class: "use" }, ["Why: " + c[2] + "."])])]));
    });
    return el("div", { class: "show-table-wrap" }, [el("table", { class: "show-table chosen" }, [
      el("thead", {}, [el("tr", {}, [el("th", { scope: "col" }, ["What"]), el("th", { scope: "col" }, ["Chosen, and why"])])]), body])]);
  }
  function setupList(e) {
    const dl = el("dl", { class: "show-setup" });
    (e.raw.setup || []).forEach(function (key) {
      const v = e.facts.setup && e.facts.setup[key]; if (!v) return;
      const note = e.raw.setupNotes && e.raw.setupNotes[key];
      dl.append(el("div", { "data-paper": e.facts.id, "data-setup": key }, [
        el("dt", {}, [SETUP_LABEL[key] || key]),
        el("dd", {}, [el("span", { class: "show-value" }, [v.value]), v.narrowed ? el("span", { class: "show-nmark" }, ["narrowed"]) : null,
          note ? el("span", { class: "show-used" }, [note]) : null, quoteCell(v.quote)]),
      ]));
    });
    return dl;
  }
  function labHref(e) {
    return "../lab/index.html#script=" + toBase64Url(e.raw.script) + "&objective=" + encodeURIComponent(e.raw.sim.objective) + "&resist=" + encodeURIComponent(e.raw.sim.resist);
  }
  function simLine(e) {
    const o = Sim.objectives[e.raw.sim.objective], r = Sim.resists[e.raw.sim.resist], job = e.job;
    const parts = ["Shown with the simulator's presets “" + (o && o.name || e.raw.sim.objective) + "” and “" + (r && r.name || e.raw.sim.resist) + "”."];
    if (job) {
      const len = job.length >= 1000 ? (job.length / 1000).toFixed(job.length >= 10000 ? 0 : 1) + " mm" : Math.round(job.length) + " µm";
      const t = job.duration >= 90 ? (job.duration / 60).toFixed(1) + " min" : job.duration >= 10 ? Math.round(job.duration) + " s" : job.duration >= 1 ? job.duration.toFixed(1) + " s" : Math.max(1, Math.round(job.duration * 1000)) + " ms";
      parts.push("In the model: " + job.segments.length + " line segments, " + len + " of path, " + t + " on the job clock, a line about " + nice(e.size.line[0]) + " µm wide and " + nice(e.size.line[1]) + " µm high.");
    }
    return parts.join(" ");
  }

  // a stated dimension as the page shows it ("about 1.2 um" -> "about 1.2 µm")
  function statedValue(e, dim) {
    const d = e.structure.dimensions[dim];
    return d ? String(d.value).replace(/\bum\b/g, "µm") : "";
  }
  // The simulated threshold surface along one vertical line of the job (raw.probe.at, job
  // coordinates): the field of the whole job on a column of 20 nm steps, read from the simulator,
  // with its default memory or with the one given. Returns the lowest and highest z of the topmost
  // hardened run, or null.
  function probeColumn(e, memory) {
    const pr = e.raw.probe;
    if (!pr || !e.job || !e.job.segments.length) return null;
    const x = pr.at[0], y = pr.at[1], top = Math.max(0, e.job.bounds[1][2]) + 2, dz = 0.02, n = Math.ceil(top / dz) + 1;
    const f = Sim.field(e.job, Object.assign({ box: [[x - 0.01, y - 0.01, 0], [x + 0.01, y + 0.01, (n - 1) * dz]], cells: [2, 2, n] }, memory ? { memory: memory } : {}));
    f.addUntil(Infinity);
    const at = function (k) { return f.sample(x, y, k * dz); };
    let hi = -1;
    for (let k = n - 1; k >= 0; k--) if (at(k) >= 1) { hi = k; break; }
    if (hi < 0) return null;
    let lo = hi;
    while (lo > 0 && at(lo - 1) >= 1) lo--;
    // where the dose crosses the threshold, between two samples
    const cross = function (a, b) { const da = at(a), db = at(b); return (a + (1 - da) / (db - da) * (b - a)) * dz; };
    return { lo: lo > 0 ? cross(lo - 1, lo) : 0, hi: hi < n - 1 ? cross(hi, hi + 1) : hi * dz };
  }
  function probeText(e) {
    const pr = e.raw.probe, c = probeColumn(e);
    if (!pr || !c) return "";
    const where = "at x = " + nice(pr.at[0]) + ", y = " + nice(pr.at[1]) + " µm (" + pr.where + ")";
    // The simulator's resist remembers a net dose for a fraction of a second (memory "fade", MODEL.md,
    // section 5.3), so neighbouring lines written soon after each other add up. Whether that changes the
    // layer here is read from the simulator: the same column with a resist that forgets each line at once.
    if (pr.show === "layer") {
      const lo = c.lo.toFixed(2), hi = c.hi.toFixed(2), r = probeColumn(e, "recover");
      const same = !!r && Math.abs(r.lo - c.lo) < 0.01 && Math.abs(r.hi - c.hi) < 0.01;
      return "Simulated: " + where + " the net dose of the whole job reaches the threshold from z = " + lo + " to " + hi + " µm, a layer " +
        (hi - lo).toFixed(2) + " µm thick" + (pr.dim != null ? "; the paper states " + statedValue(e, pr.dim) : "") +
        ". The layer is made of the model's lines where they overlap. " + (same ? "Here the memory of the resist adds nothing to it: a resist that forgot each line at once would give the same layer." :
          "The memory of the resist adds to it: with a resist that forgot each line at once it would be " + (r ? (r.hi - r.lo).toFixed(2) + " µm thick." : "gone."));
    }
    const d = c.hi - e.size.z;
    return "Simulated: " + where + " the net dose of the whole job reaches the threshold up to z = " + c.hi.toFixed(2) + " µm; the programmed paths plus one isolated line reach " +
      nice(e.size.z) + " µm. " + (Math.abs(d) < 0.02 ? "They agree: at the top the lines below add nothing to the last line alone." :
        d > 0 ? "The simulated top lies " + d.toFixed(2) + " µm higher than one line alone would reach." : "The simulated top lies " + (-d).toFixed(2) + " µm lower: the probe line misses the middle of the top lines.");
  }
  // the developed volume of the player against the volume the paper's stated side gives (raw.volume)
  function volumeText(e, p) {
    const v = e.raw.volume;
    if (!v || !p || !p.developed || p.subBox) return "";
    const side = parseFloat(e.structure.dimensions[v.dim].value), design = side * side * side, kept = p.developed.stats.keptVolume;
    if (!(design > 0) || !(kept > 0)) return "";
    const more = Math.round(100 * (kept / design - 1));
    return "Designed: " + nice(side) + " µm on a side, " + nice(design) + " µm³. Developed in the simulation: " + nice(kept) + " µm³, " +
      (more >= 0 ? more + " % more: the outer lines harden a little beyond the faces of the drawing." :
        -more + " % less: the outer lines do not quite reach the faces of the drawing, and where neighbouring lines do not join, gaps stay between them.") +
      " Neighbouring lines written within a fraction of a second also add their net doses: the simulator's resist remembers them with a memory time of " +
      nice(Sim.model({ objective: e.raw.sim.objective, resist: e.raw.sim.resist }).memoryTime * 1000) + " ms, a teaching value. " +
      "The paper did not measure this; it is the simulator's result. Try another hatching or power in the print lab and see how the volume changes.";
  }
  function boxText(p) {
    if (!p || !p.subBox || !p.field) return "";
    const b = p.field.box;
    return "Only the framed box of " + [nice(b[1][0] - b[0][0]), nice(b[1][1] - b[0][1]), nice(b[1][2] - b[0][2])].join(" × ") +
      " µm is simulated with the true dose surface. Everywhere else each line is drawn as a tube with the cross-section it would have alone, so the picture is no verdict on whether the whole object survives development.";
  }
  function resultsList(e) {
    const list = (e.raw.results || []).map(function (r) { return { r: r, f: (e.facts.facts || []).filter(function (x) { return String(x.quote).indexOf(r.has) >= 0; })[0] }; })
      .filter(function (x) { return x.f; });
    if (!list.length) return null;
    return el("div", { class: "show-results" }, [
      el("h4", {}, ["Measured in the paper"]),
      el("ul", {}, list.map(function (x) {
        return el("li", { "data-paper": e.facts.id, "data-fact": e.facts.facts.indexOf(x.f) }, [el("span", { class: "show-result" }, [x.f.statement + " "]), quoteCell(x.f.quote)]);
      }))]);
  }

  function buildDetail(e) {
    const raw = e.raw, cite = fullCite(e.paper), doi = e.paper.doi || e.facts.doi;
    prepare(e);
    detail.textContent = "";
    const stage = el("div", { class: "show-stage", id: "stage" });
    const close = el("a", { class: "show-close", href: hrefFor({ model: "" }) }, ["Close the model"]);
    const head = el("header", { class: "show-detail-head" }, [
      el("div", {}, [
        el("p", { class: "tags" }, groupTags(e).concat(raw.kinds.map(function (k) { return el("span", { class: "tag" }, [KIND_LABEL.get(k)]); }))),
        el("h3", { id: "detail-h" }, [raw.title]),
      ]), close]);
    // the open model stays open when the filters exclude it; this line says so, and leads back
    const outside = el("p", { class: "show-outside", id: "detail-outside", role: "status", hidden: "" }, ["This model is not among the models the filters show. ",
      el("button", { type: "button", id: "detail-reset" }, ["Clear the filters"])]);
    outside.querySelector("button").addEventListener("click", function () { change({ group: "", kind: "", q: "" }); });
    head.append(outside);
    const left = el("div", { class: "show-view" }, [
      stage,
      el("p", { class: "show-scale-note" }, [el("b", {}, ["Scale. "]), raw.section + " " + (e.size ? "Programmed paths plus one isolated line: " + nice(e.size.x) + " × " + nice(e.size.y) + " × " + nice(e.size.z) +
        " µm (the bounds of the paths, widened by the width and half the height of a line written alone). The picture is to scale and carries a scale bar. " : "") +
        "Not to scale, as in every picture of the simulator: the thickness of the glass, the drop of resist and the brightness of the light."]),
      el("p", { class: "show-small", id: "detail-view", hidden: "" }),
      el("p", { class: "show-small", id: "detail-box", hidden: "" }),
      raw.probe ? el("p", { class: "show-small", id: "detail-probe" }, [probeText(e)]) : null,
      raw.volume ? el("p", { class: "show-small", id: "detail-volume", hidden: "" }) : null,
      el("details", { class: "show-words" }, [el("summary", {}, ["The model in words"]), el("p", { id: "detail-alt" }, [raw.alt])]),
      el("p", { class: "show-actions" }, [
        el("a", { class: "show-lab", href: labHref(e), id: "open-lab" }, ["Open in the print lab"]),
        el("span", {}, ["The script opens there; change a number and print it again."]),
      ]),
      el("details", { class: "show-script" }, [el("summary", {}, ["The script (" + raw.script.split("\n").length + " lines of GWL)"]), el("pre", { tabindex: "0", "aria-label": "The GWL script of this model" }, [el("code", { id: "detail-script" }, [raw.script])])]),
    ]);
    const right = el("div", { class: "show-facts" }, [
      el("h4", {}, ["What it is for"]),
      el("p", { class: "show-what" }, [raw.what]),
      raw.materialNote ? el("p", { class: "show-warn" }, [raw.materialNote]) : null,
      raw.damaged ? el("p", { class: "show-warn" }, [raw.damaged]) : null,
      e.problems.length ? el("div", { class: "show-warn", id: "detail-problems" }, [el("b", {}, ["The simulator objects: "]), e.problems.join(" ")]) : null,
      el("h4", {}, ["Stated in the paper"]),
      statedTable(e),
      resultsList(e),
      raw.described && raw.described.length ? el("div", { class: "show-described" }, [
        el("h4", {}, ["From the reader's description of the paper"]),
        el("p", { class: "show-small" }, ["These points have no quote: a reader of the paper described the geometry so."]),
        el("ul", {}, raw.described.map(function (d) { return el("li", {}, [d]); }))]) : null,
      el("h4", {}, ["Chosen for the picture"]),
      chosenTable(e),
      el("h4", {}, ["How the paper wrote it"]),
      e.structure.how_written ? el("p", { class: "show-how" }, [e.structure.how_written, el("span", { class: "show-small" }, [" (a reader's summary, without quote)"])]) : null,
      setupList(e),
      el("p", { class: "show-small", id: "detail-sim" }, [simLine(e) + (raw.simNote ? " " + raw.simNote : "") + " The powers and sizes in the model are those of a teaching simulation, not of the paper's print."]),
      el("h4", {}, ["The paper"]),
      el("p", { class: "show-citation", "data-paper": e.facts.id }, [cite.names + ". ", el("cite", {}, [cite.title]), ". " + cite.where + "."]),
      el("p", { class: "show-links" }, [
        e.inLibrary ? el("a", { href: "../library/index.html#paper=" + e.facts.id }, ["In the library"]) : null,
        doi ? el("a", { href: "https://doi.org/" + doi, rel: "noopener" }, ["doi:" + doi]) : null,
        el("a", { href: "../dashboard/index.html#paper=" + e.facts.id }, ["Everything read from this paper"]),
      ]),
    ]);
    detail.append(head, el("div", { class: "show-detail-grid" }, [left, right]));
    return stage;
  }

  function flatFallback(stage, e, why) {
    const box = el("div", { class: "animation show-flat" });
    const canvas = el("canvas", { role: "img", "aria-label": "Flat drawing of the model. " + e.raw.alt });
    const bar = el("span", { class: "show-scale", "aria-hidden": "true" }, [el("i"), el("b")]);
    box.append(el("div", { class: "show-still" }, [canvas, bar]), el("p", { class: "show-flat-note" }, [why]));
    stage.append(box);
    if (e.job) {
      const info = drawStill(canvas, e, 720, 440);
      bar.firstChild.style.width = (info.barShare * 100).toFixed(2) + "%";
      bar.lastChild.textContent = info.barUm + " µm";
    }
  }

  function showDetail() {
    const id = state.model;
    if (id === opened) return;
    opened = id; token++;
    const mine = token;
    closePlayer();
    if (!id) { detail.hidden = true; detail.textContent = ""; return; }
    const e = byId.get(id), stage = buildDetail(e);
    detail.hidden = false;
    detail.dataset.id = id;
    if (!e.job) { flatFallback(stage, e, "The script of this model has an error, so there is nothing to draw."); return; }
    if (!PrintLab || !Stage3D || !Stage3D.supported()) {
      flatFallback(stage, e, "This browser has no WebGL, so the model cannot be turned. This is a flat drawing of the lines the script writes, with the width the simulator predicts for each.");
      return;
    }
    const view = Object.assign({}, e.raw.view), calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (dipIn(e.raw.sim.objective)) view.elevation = -Math.abs(view.elevation == null ? 12 : view.elevation);
    PrintLab.player(stage, {
      script: e.raw.script, objective: e.raw.sim.objective, resist: e.raw.sim.resist,
      height: Math.min(460, Math.round(innerHeight * 0.62)), controls: ["play", "time", "views", "speed"],
      phase: "developed", autoplay: false, view: view, labels: !calm,
      caption: e.raw.title + ", redrawn from " + shortCite(e.paper) + ". Play shows how the script writes it.",
    }).then(function (p) {
      if (mine !== token) { try { p.dispose(); } catch (err) { /* gone */ } return; }
      player = p;
      // Owner's decision F7: a model too large for a fine dose field everywhere opens in the Dose view,
      // because its Developed view would be simulated only inside the framed box; the others open developed.
      const viewNote = $("detail-view");
      if (p.subBox) p.setPhase("dose");
      if (viewNote) {
        viewNote.textContent = p.subBox ? "Shown in the Dose view, because this model is too large to simulate in full. In both views only the framed box shows the computed dose surface; outside it every line is drawn as a tube with the cross-section it would have alone." :
          "Shown in the Developed view: the whole model is simulated, and this is what stays on the glass after development.";
        viewNote.hidden = false;
      }
      // beside the picture: the framed box, and the developed volume, both read from the player
      const boxNote = $("detail-box"), volNote = $("detail-volume");
      const notes = function () {
        if (mine !== token) return;
        const bt = boxText(p), vt = volumeText(e, p);
        if (boxNote) { boxNote.textContent = bt; boxNote.hidden = !bt; }
        if (volNote) { volNote.textContent = vt; volNote.hidden = !vt; }
      };
      notes();
      p.on("report", notes);
      const canvas = stage.querySelector("canvas");
      // The player names the picture itself and renews that name with every view; the words of the model are added as its description.
      if (canvas) canvas.setAttribute("aria-describedby", "detail-alt");
      detail.dataset.live = "1";
    }, function () { if (mine === token) flatFallback(stage, e, "The 3D model could not be started. This is a flat drawing of the lines the script writes."); });
  }

  /* ----------------------------------------------------- why the others have no model --- */
  (function missing() {
    const holder = $("missing-list"); if (!holder) return;
    const shown = new Set(entries.map(function (e) { return e.facts.id + "|" + e.raw.structure; }));
    const listed = new Set();
    SHOW.omitted.forEach(function (o) { (o.items || []).forEach(function (it) { listed.add(it[0] + "|" + it[1]); }); });
    let total = 0;
    const groups = SHOW.omitted.map(function (o) {
      let items = o.items || [];
      if (o.auto === "no-dimensions") {
        items = [];
        DATA.facts.papers.forEach(function (p) { p.structures.forEach(function (s) {
          const k = p.id + "|" + s.name;
          if (!s.dimensions.length && !shown.has(k) && !listed.has(k)) items.push([p.id, s.name]);
        }); });
      }
      total += items.length;
      return { o: o, items: items };
    });
    groups.forEach(function (g) {
      if (!g.items.length) return;
      const ul = el("ul");
      g.items.forEach(function (it) {
        const p = papersById.get(it[0]) || factsById.get(it[0]);
        ul.append(el("li", { "data-paper": it[0] }, [it[1] + " · ", el("a", { href: "../dashboard/index.html#paper=" + it[0] }, [p ? shortCite(p) : it[0]])]));
      });
      holder.append(el("details", { class: "show-reason" }, [
        el("summary", {}, [el("b", {}, [g.o.reason]), el("span", { class: "n" }, [g.items.length + (g.items.length === 1 ? " structure" : " structures")])]),
        el("p", {}, [g.o.note]), ul]));
    });
    holder.dataset.total = total;
    const all = DATA.facts.papers.reduce(function (n, p) { return n + p.structures.length; }, 0);
    $("missing-lead").append(" That is " + total + " of the " + all + " structures.");
  })();

  /* ---------------------------------------------------------- the numbers of the introduction --- */
  (function numbers() {
    const n = {
      models: entries.length,
      papers: new Set(entries.map(function (e) { return e.facts.id; })).size,
      rptu: entries.filter(function (e) { return e.groups.indexOf("rptu") >= 0; }).length,
      kit: entries.filter(function (e) { return e.groups.indexOf("kit") >= 0; }).length,
      structures: DATA.facts.papers.reduce(function (s, p) { return s + p.structures.length; }, 0),
      read: DATA.facts.papers.length,
    };
    document.querySelectorAll("[data-n]").forEach(function (node) { if (node.dataset.n in n) node.textContent = n[node.dataset.n]; });
  })();

  /* ------------------------------------------------------------------------------- start --- */
  function fromHash(scroll) {
    const before = state.model;
    Object.assign(state, readHash());
    render();
    if (state.model && (scroll || state.model !== before)) {
      detail.scrollIntoView({ block: "start", behavior: "auto" });
      // The focus follows only when the visitor opened the model here, not when the page was loaded with it.
      if (!scroll) { try { detail.focus({ preventScroll: true }); } catch (err) { detail.focus(); } }
    } else if (!state.model && before && cards.get(before)) {
      // the model was closed: the keyboard goes back to its card
      try { cards.get(before).link.focus({ preventScroll: true }); } catch (err) { /* no focus, no harm */ }
    }
  }
  window.addEventListener("hashchange", function () { if (!writing) fromHash(false); });
  document.addEventListener("keydown", function (ev) {
    if (ev.key === "Escape" && state.model && !ev.defaultPrevented && !/^(INPUT|TEXTAREA|SELECT)$/.test((ev.target && ev.target.tagName) || "")) {
      location.hash = hrefFor({ model: "" });
    }
  });
  window.addEventListener("pagehide", closePlayer);
  window.DLW_SHOWCASE_PAGE = { entries: entries, state: state, ready: ready, stills: stills, player: function () { return player; }, fold: function (t) { return collapse(fold(t)); }, prepare: prepare };
  fromHash(true);
})();
