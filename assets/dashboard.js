// The data page (dashboard/index.html): recipes, structures, statements and models taken from
// the papers, each with the sentence it comes from, and five calculators.
//
// The data is window.DLW_DATA.facts (data/facts.js, a classic script, because a page opened from
// disk cannot fetch a file). window.DLW_DATA.papers (data/papers.js) is the library: a paper is
// linked to library/index.html#paper=<id> when the library has it. The calculators use
// window.PrintSim (assets/lab/sim.js) through its API only, so that this page and the simulator
// always give the same numbers; no physical constant is written in this file.
//
// The view lives in the address, so the course and the library can link to it:
//   dashboard/index.html#view=recipes&q=IP-Dip&group=rptu
//   view    recipes (left out) | structures | facts | models | calc
//   q       search text                     group   rptu | kit | both
//   paper   the id of one paper: only what comes from it
//   facet   recipes: keys of FACETS, separated by commas (all must hold)
//   sort    recipes: oldest (left out: newest first)
//   dims    structures: 1 = only those with stated sizes
//   kind    facts: the group that is open
//   calc    calculators: the one to scroll to; and every input of a calculator by its id
//           (f-na=0.8 ...) when it differs from its default
//
// For tests and for other pages, window.DLW_DASHBOARD gives: state(), counts(), ids(), facets,
// fold(text), calc(id) (the numbers a calculator shows).
(function () {
  "use strict";

  const DATA = window.DLW_DATA && window.DLW_DATA.facts;
  if (!DATA || !Array.isArray(DATA.papers)) {
    const missing = document.getElementById("dash-missing");
    if (missing) missing.hidden = false;
    return;
  }
  const PAPERS = DATA.papers;
  const BY_ID = new Map(PAPERS.map(function (p) { return [p.id, p]; }));
  const LIBRARY = new Set(((window.DLW_DATA.papers && window.DLW_DATA.papers.papers) || []).map(function (p) { return p.id; }));
  const SIM = window.PrintSim || null;
  const ROOT = (window.DLW && window.DLW.root) || "../";
  const CHUNK = 24;

  // ---------------------------------------------------------------- small helpers
  const $ = function (id) { return document.getElementById(id); };
  function el(tag, attrs, children) {
    const node = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      if (attrs[k] === false || attrs[k] == null) return;
      node.setAttribute(k, attrs[k] === true ? "" : attrs[k]);
    });
    (children || []).forEach(function (c) { if (c != null && c !== false) node.append(c); });
    return node;
  }
  const plural = function (n, one, many) { return n + " " + (n === 1 ? one : many); };
  const find = function (list, key) { return list.find(function (x) { return x.key === key; }); };

  // Search ignores case and accents and knows the German way of writing umlauts: "Jorg", "Jörg"
  // and "Joerg" find Jörg (the same rules as the library, assets/library.js).
  const MARKS = /[\u0300-\u036f]/g;
  const LETTERS = { "ß": "ss", "ø": "o", "æ": "ae", "œ": "oe", "ł": "l", "đ": "d", "ð": "d", "þ": "th", "ı": "i" };
  function tidy(text) {
    return String(text).normalize("NFC").toLowerCase()
      .replace(/[\u2010-\u2015\u2212]/g, "-").replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/\s+/g, " ");
  }
  function strip(text) { return text.normalize("NFD").replace(MARKS, "").replace(/[ßøæœłđðþı]/g, function (c) { return LETTERS[c]; }); }
  function fold(text) { return strip(tidy(text)); }
  function german(text) { return strip(tidy(text).replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue")); }
  function collapse(folded) { return folded.replace(/ae/g, "a").replace(/oe/g, "o").replace(/ue/g, "u"); }
  function hay(text) { const a = fold(text), b = german(text); return a === b ? a : a + " \n " + b; }

  // ---------------------------------------------------------------- what the filters know
  const GROUPS = [
    { key: "rptu", label: "von Freymann group", test: function (p) { return p.group === "RPTU" || p.group === "both"; } },
    { key: "kit", label: "Wegener group, KIT", test: function (p) { return p.group === "KIT" || p.group === "both"; } },
    { key: "both", label: "both groups together", test: function (p) { return p.group === "both"; } },
  ];
  // The columns of the recipe table: the fields of "setup" in the data, in the order of the work.
  const FIELDS = [
    ["machine", "Machine"], ["laser", "Laser"], ["objective", "Objective"], ["configuration", "Configuration"],
    ["resist", "Resist"], ["substrate", "Substrate"], ["scanning", "Scanning"], ["speed", "Speed"], ["power", "Power"],
    ["hatching_slicing", "Hatching and slicing"], ["development", "Development"], ["post", "After development"],
  ];
  // Facets of the recipes. Nothing is inferred: a facet holds when its words stand in the values
  // of the named fields as the reader wrote them (or, for the last three, when the field exists).
  function words(fields, re) {
    return function (p) { return fields.some(function (f) { return p.setup[f] && re.test(p.setup[f].value); }); };
  }
  const FACETS = [
    { key: "nanoscribe", label: "machine: Nanoscribe", test: words(["machine"], /nanoscribe/i) },
    { key: "home-built", label: "machine: home-built or custom", test: words(["machine"], /home-built|custom/i) },
    { key: "na-1.4", label: "objective: NA 1.4", test: words(["objective"], /(^|[^0-9.])1\.40?(?![0-9])/) },
    { key: "63x", label: "objective: 63x", test: words(["objective"], /(^|[^0-9])63\s?x/i) },
    { key: "100x", label: "objective: 100x", test: words(["objective"], /(^|[^0-9])100\s?x/i) },
    { key: "oil", label: "oil immersion", test: words(["objective", "configuration"], /\boil\b(?! immersion not stated)/i) },
    { key: "dip-in", label: "dip-in", test: words(["objective", "configuration", "machine", "scanning"], /dip-in|dipped/i) },
    { key: "ip-dip", label: "resist: IP-Dip", test: words(["resist"], /ip-dip/i) },
    { key: "ip-s", label: "resist: IP-S", test: words(["resist"], /(^|[^a-z])ip-s(?![a-z])/i) },
    { key: "peta", label: "resist: PETA", test: words(["resist"], /(^|[^a-z])PETA(?![a-z])|pentaerythritol triacrylate/i) },
    { key: "galvo", label: "scanning: galvo mirrors", test: words(["scanning", "configuration"], /galvo|galvano/i) },
    { key: "piezo", label: "scanning: piezo", test: words(["scanning"], /piezo/i) },
    { key: "speed", label: "states a speed", test: function (p) { return !!p.setup.speed; } },
    { key: "power", label: "states a power", test: function (p) { return !!p.setup.power; } },
    { key: "hatching", label: "states hatching or slicing", test: function (p) { return !!p.setup.hatching_slicing; } },
  ];
  const KIND_ABOUT = {
    optics: "focus, objectives, wavelengths", resolution: "feature size and line distance", dose: "power, time, threshold",
    kinetics: "what happens in the resist", speed: "scan speed, printing rate", accuracy: "how true to the design",
    material: "resists and what they become", mechanics: "stiffness, strain, motion", result: "what a paper found",
    definition: "what a term means",
  };
  // The models carry no category in the data. They are put into groups by words in their title,
  // or else in their statement: the first rule that matches wins. This grouping is the page's, not a reader's.
  const MODEL_GROUPS = [
    ["Exposure, dose and threshold", /threshold|dose|absorption|exposure|linewidth|cross-link|radical|oxygen|printing rate|voxel rate|growth law/i],
    ["Optics and resolution", /abbe|resolution|dispersion|psf|refractive|bragg|graded-index|collection/i],
    ["Waveguides and coupled modes", /waveguide|coupling|band structure|ssh|floquet|peierls|helmholtz|cavity|photon/i],
    ["Sensing with NV centres", /\bnv\b|odmr|rabi|magnetic/i],
    ["Mechanics and materials", /elastic|twist|shrink|modulus|thermal|bending|resistiv|poiseuille|pressure|material constants|phi\(n\)/i],
  ];
  const VIEWS = [
    { key: "recipes", label: "Recipes", one: "recipe", many: "recipes" },
    { key: "structures", label: "Structures", one: "structure", many: "structures" },
    { key: "facts", label: "Statements", one: "statement", many: "statements" },
    { key: "models", label: "Models", one: "model", many: "models" },
    { key: "calc", label: "Calculators" },
  ];

  // ---------------------------------------------------------------- prepare the data once
  function paperText(p) { return [p.title, (p.authors || []).join(" "), p.venue || "", p.year, p.doi || ""].join(" \n "); }
  PAPERS.forEach(function (p) {
    p._names = " " + collapse(fold((p.authors || []).join(" "))).replace(/[^a-z0-9' -]+/g, " ") + " ";
    p._paper = hay(paperText(p));
  });
  const ITEMS = { recipes: [], structures: [], facts: [], models: [] };
  PAPERS.forEach(function (p) {
    if (p.setup) {
      ITEMS.recipes.push({ id: p.id, p: p, hay: p._paper + " \n " + hay(Object.keys(p.setup).map(function (k) { return p.setup[k].value + " " + p.setup[k].quote; }).join(" \n ")) });
    }
    (p.structures || []).forEach(function (s, i) {
      ITEMS.structures.push({ id: p.id + ":s" + i, p: p, s: s, hay: p._paper + " \n " + hay([s.name, s.purpose, s.geometry, s.how_written, s.figure || "",
        (s.dimensions || []).map(function (d) { return d.what + " " + d.value + " " + d.quote; }).join(" ")].join(" \n ")) });
    });
    (p.facts || []).forEach(function (f, i) {
      ITEMS.facts.push({ id: p.id + ":f" + i, p: p, f: f, hay: p._paper + " \n " + hay([f.kind, f.statement, f.quote, f.where || ""].join(" \n ")) });
    });
    (p.models || []).forEach(function (m, i) {
      const g = MODEL_GROUPS.find(function (r) { return r[1].test(m.what); }) || MODEL_GROUPS.find(function (r) { return r[1].test(m.statement); });
      ITEMS.models.push({ id: p.id + ":m" + i, p: p, m: m, group: g ? g[0] : "Other", hay: p._paper + " \n " + hay([m.what, m.statement, m.quote].join(" \n ")) });
    });
  });
  const kindCount = new Map();
  ITEMS.facts.forEach(function (x) { kindCount.set(x.f.kind, (kindCount.get(x.f.kind) || 0) + 1); });
  const KINDS = Array.from(kindCount.keys()).sort(function (a, b) { return kindCount.get(b) - kindCount.get(a) || a.localeCompare(b); });
  const byYear = function (a, b) { return b.p.year - a.p.year || PAPERS.indexOf(a.p) - PAPERS.indexOf(b.p); };
  Object.keys(ITEMS).forEach(function (k) { ITEMS[k].forEach(function (x, i) { x.n = i; }); ITEMS[k].sort(function (a, b) { return byYear(a, b) || a.n - b.n; }); });

  // ---------------------------------------------------------------- the calculators' inputs
  // Declared here because their values are part of the address. Defaults come from PrintSim.
  const OBJ = SIM ? Object.keys(SIM.objectives) : [];
  const RES = SIM ? Object.keys(SIM.resists) : [];
  const num = function (v) { return String(Math.round(v * 1e6) / 1e6); };
  const SELECTS = ["f-obj", "d-res", "s-obj"];
  const BASE = SIM ? { "f-obj": OBJ[0], "d-res": RES[0], "s-obj": OBJ[0] } : {};
  // The defaults of all inputs, given what the three selects say.
  function calcDefaults(sel) {
    const d = { "r-wl": SIM ? num(SIM.machine.wavelength * 1000) : "780", "r-na": SIM ? num(SIM.objectives[OBJ[0]].na) : "1.4", "r-rho": "1.5" };
    if (!SIM) return d;
    const fo = SIM.objectives[sel["f-obj"]] || SIM.objectives[OBJ[0]];
    const r = SIM.resists[sel["d-res"]] || SIM.resists[RES[0]];
    const so = SIM.objectives[sel["s-obj"]] || SIM.objectives[OBJ[0]];
    const r0 = SIM.resists[RES[0]];
    Object.assign(d, {
      "f-obj": sel["f-obj"], "f-na": num(fo.na), "f-n": num(fo.n), "f-wl": num(SIM.machine.wavelength * 1000), "f-ratio": "2",
      "d-res": sel["d-res"], "d-obj": r.objective, "d-power": num(r.recipe.power), "d-speed": num(r.recipe.speed),
      "t-x": "100", "t-y": "100", "t-z": "100", "t-hatch": num(r0.recipe.hatching), "t-slice": num(r0.recipe.slicing), "t-speed": num(r0.recipe.speed),
      "t-shell": "0", "t-wall": "5", "t-fill": "10",
      "s-obj": sel["s-obj"], "s-x": "1000", "s-y": "1000", "s-block": num(Math.floor(so.field / Math.SQRT2)), "s-overlap": "2", "s-err": "1.5",
    });
    return d;
  }
  function selectsOf(c) { const s = {}; SELECTS.forEach(function (k) { s[k] = c[k] !== undefined ? c[k] : BASE[k]; }); return s; }
  const CALC_KEYS = Object.keys(calcDefaults(BASE));
  const CALC_IDS = ["focus", "resolution", "dose", "time", "field"];

  // ---------------------------------------------------------------- the state and the address
  const DEFAULTS = { view: "recipes", q: "", group: "", paper: "", facet: [], sort: "newest", dims: false, kind: "", calc: "", c: {} };
  const state = Object.assign({}, DEFAULTS, { facet: [], c: {} });

  function validSelect(k, v) { return k === "d-res" ? RES.indexOf(v) >= 0 : k === "d-obj" || k === "f-obj" || k === "s-obj" ? OBJ.indexOf(v) >= 0 : true; }
  function readAddress() {
    const s = Object.assign({}, DEFAULTS, { facet: [], c: {} });
    let params;
    try { params = new URLSearchParams(location.hash.replace(/^#/, "")); } catch (e) { return s; }
    const get = function (k) { return (params.get(k) || "").trim(); };
    if (find(VIEWS, get("view").toLowerCase())) s.view = get("view").toLowerCase();
    s.q = get("q").slice(0, 200);
    if (find(GROUPS, get("group").toLowerCase())) s.group = get("group").toLowerCase();
    if (BY_ID.has(get("paper"))) s.paper = get("paper");
    get("facet").toLowerCase().split(",").forEach(function (k) { if (find(FACETS, k) && s.facet.indexOf(k) < 0) s.facet.push(k); });
    if (get("sort") === "oldest") s.sort = "oldest";
    s.dims = get("dims") === "1";
    if (KINDS.indexOf(get("kind").toLowerCase()) >= 0) s.kind = get("kind").toLowerCase();
    if (CALC_IDS.indexOf(get("calc")) >= 0) s.calc = get("calc");
    CALC_KEYS.forEach(function (k) {
      if (!params.has(k)) return;
      const v = get(k);
      if (v === "" || !validSelect(k, v)) return;
      if (k !== "d-obj" && SELECTS.indexOf(k) < 0 && !isFinite(Number(v))) return;
      s.c[k] = v;
    });
    return s;
  }
  // The values of all calculator inputs: the defaults, with what the state says on top.
  function calcValues(c) { return Object.assign(calcDefaults(selectsOf(c)), c); }
  function address(s) {
    const parts = [];
    const add = function (k, v) { parts.push(k + "=" + encodeURIComponent(v).replace(/%20/g, "+")); };
    if (s.view !== DEFAULTS.view) add("view", s.view);
    if (s.paper) add("paper", s.paper);
    if (s.group) add("group", s.group);
    if (s.q.trim()) add("q", s.q.trim());
    if (s.facet.length) add("facet", s.facet.join(","));
    if (s.sort !== DEFAULTS.sort) add("sort", s.sort);
    if (s.dims) add("dims", 1);
    if (s.kind) add("kind", s.kind);
    if (s.calc) add("calc", s.calc);
    const d = calcDefaults(selectsOf(s.c));
    CALC_KEYS.forEach(function (k) {
      if (s.c[k] === undefined) return;
      const same = SELECTS.indexOf(k) >= 0 ? s.c[k] === BASE[k] : s.c[k] === d[k] || (k !== "d-obj" && Number(s.c[k]) === Number(d[k]));
      if (!same) add(k, s.c[k]);
    });
    return parts.join("&").replace(/%2C/g, ",");
  }
  let writeTimer = 0;
  function writeAddress(soon) {
    clearTimeout(writeTimer);
    const write = function () {
      const hash = address(state);
      if (hash === location.hash.replace(/^#/, "")) return;
      try { history.replaceState(null, "", hash ? "#" + hash : location.pathname + location.search); }
      catch (e) { location.hash = hash; }
    };
    if (soon) write(); else writeTimer = setTimeout(write, 250);
  }

  // ---------------------------------------------------------------- filtering
  function tokens(q) { return tidy(q).split(" ").filter(Boolean).map(function (t) { return [fold(t), german(t), " " + collapse(fold(t)) + " "]; }); }
  function hit(x, toks) {
    return toks.every(function (t) {
      return x.hay.indexOf(t[0]) >= 0 || (t[1] !== t[0] && x.hay.indexOf(t[1]) >= 0) || x.p._names.indexOf(t[0]) >= 0 || x.p._names.indexOf(t[2]) >= 0;
    });
  }
  // What every view shares: the search, the group, one paper.
  function common(x, s, toks) {
    if (s.paper && x.p.id !== s.paper) return false;
    if (s.group && !find(GROUPS, s.group).test(x.p)) return false;
    return hit(x, toks);
  }
  // What only one view knows. "skip" names a filter to leave out (for the counts on the chips).
  function own(view, x, s, skip) {
    if (view === "recipes" && skip !== "facet") return s.facet.every(function (k) { return find(FACETS, k).test(x.p); });
    if (view === "structures" && s.dims) return (x.s.dimensions || []).length > 0;
    return true;
  }
  function select(view, s, skip) {
    const toks = tokens(s.q);
    const list = ITEMS[view].filter(function (x) { return common(x, s, toks) && own(view, x, s, skip); });
    if (view === "recipes" && s.sort === "oldest") list.reverse();
    return list;
  }
  function counts(s) {
    const out = {};
    Object.keys(ITEMS).forEach(function (v) { out[v] = select(v, s || state).length; });
    return out;
  }

  // ---------------------------------------------------------------- pieces of the page
  function firstAuthor(p) {
    const a = p.authors || [];
    return a.length === 0 ? "Unknown" : a.length === 1 ? a[0] : a.length === 2 ? a[0] + " and " + a[1] : a[0] + " et al.";
  }
  function paperUrl(p) {
    if (LIBRARY.has(p.id)) return ROOT + "library/index.html#paper=" + p.id;
    return p.doi ? "https://doi.org/" + encodeURI(p.doi).replace(/[#?]/g, encodeURIComponent) : "";
  }
  function paperLink(p) {
    const url = paperUrl(p), text = firstAuthor(p) + " " + p.year;
    return url ? el("a", { href: url, title: p.title }, [text]) : el("span", {}, [text]);
  }
  function groupTags(p) {
    const out = [];
    if (p.group === "RPTU" || p.group === "both") out.push(el("span", { class: "tag" }, [el("i", { class: "g-rptu" }), "von Freymann group"]));
    if (p.group === "KIT" || p.group === "both") out.push(el("span", { class: "tag" }, [el("i", { class: "g-kit" }), "Wegener group"]));
    return out;
  }
  function onlyButton(p) {
    if (state.paper === p.id) return null;
    return el("button", { type: "button", class: "dash-only", "data-paper": p.id }, ["everything from this paper"]);
  }
  const narrowedMark = function () {
    return el("span", { class: "dash-nmark", title: "The second reader rewrote this entry so that it says only what the quote says." }, ["narrowed"]);
  };
  // A value with the sentence it comes from. The value is a button; the quote follows it in the
  // page, hidden from the eye until the button is pressed or has the keyboard focus.
  function quoted(tag, value, quote, narrowed, source) {
    return el(tag, { class: "dvw" }, [
      el("button", { type: "button", class: "dv", "aria-expanded": "false" }, [value]),
      narrowed ? narrowedMark() : null,
      el("span", { class: "dq" }, [el("span", { class: "lib-sr" }, ["Quote from the paper: "]), el("q", {}, [quote]), source ? el("span", { class: "src" }, [source]) : null]),
    ]);
  }
  function byLine(p, extra) {
    return el("span", { class: "by" }, [paperLink(p), extra ? " · " + extra : "", onlyButton(p) ? " · " : "", onlyButton(p)]);
  }

  // ---------------------------------------------------------------- recipes
  // The table has eight columns; a column can hold more than one field of the data, the later
  // ones under a small label.
  const COLUMNS = [
    ["Machine and laser", ["machine", "laser"]], ["Objective and configuration", ["objective", "configuration"]],
    ["Resist and substrate", ["resist", "substrate"]], ["Scanning", ["scanning"]], ["Speed", ["speed"]], ["Power", ["power"]],
    ["Hatching and slicing", ["hatching_slicing"]], ["Development and after", ["development", "post"]],
  ];
  const FIELD_LABEL = {};
  FIELDS.forEach(function (f) { FIELD_LABEL[f[0]] = f[1]; });
  function recipeRow(x) {
    const p = x.p;
    const head = el("th", { scope: "row" }, [el("span", { class: "dash-paper" }, [
      paperLink(p), el("span", { class: "ttl" }, [p.title]), el("span", { class: "tags" }, groupTags(p)), onlyButton(p),
    ])]);
    const row = el("tr", { "data-id": p.id }, [head]);
    COLUMNS.forEach(function (col) {
      const have = col[1].filter(function (k) { return p.setup[k]; });
      const td = el("td", { "data-label": col[0], class: have.length ? null : "none" });
      have.forEach(function (k) {
        const v = p.setup[k], box = quoted("div", v.value, v.quote, v.narrowed);
        box.setAttribute("data-field", k);
        if (k !== col[1][0]) box.prepend(el("span", { class: "sub" }, [FIELD_LABEL[k].toLowerCase() + " "]));
        td.append(box);
      });
      row.append(td);
    });
    return row;
  }
  function showRecipes(list) {
    const table = $("recipes");
    table.textContent = "";
    if (!list.length) return;
    const sortButton = el("button", { type: "button", id: "sort-year", title: "Sort by year" }, ["Paper, " + (state.sort === "oldest" ? "oldest first" : "newest first")]);
    table.append(
      el("caption", { class: "lib-sr" }, ["How each paper wrote its structures. Press a value for the sentence it comes from."]),
      el("thead", {}, [el("tr", {}, [el("th", { scope: "col", "aria-sort": state.sort === "oldest" ? "ascending" : "descending" }, [sortButton])].concat(
        COLUMNS.map(function (c) { return el("th", { scope: "col" }, [c[0]]); })))]),
      el("tbody", {}, list.map(recipeRow)));
  }

  // ---------------------------------------------------------------- structures
  function structureCard(x) {
    const s = x.s, dims = s.dimensions || [];
    return el("li", { class: "dash-card", "data-id": x.id }, [
      el("h3", {}, [s.name]),
      el("p", { class: "purpose" }, [s.purpose]),
      el("div", {}, [el("span", { class: "k" }, ["Geometry, as a reader describes it (no quote)"]), el("p", {}, [s.geometry])]),
      dims.length ? el("div", {}, [el("span", { class: "k" }, ["Sizes the paper states"]), el("table", { class: "dash-dims" }, [el("tbody", {}, dims.map(function (d) {
        return el("tr", {}, [el("th", { scope: "row" }, [d.what]), quoted("td", d.value, d.quote, d.narrowed)]);
      }))])]) : el("p", { class: "k" }, ["No size was found in the text."]),
      s.how_written ? el("div", {}, [el("span", { class: "k" }, ["How it was written (reader's summary)"]), el("p", {}, [s.how_written])]) : null,
      el("p", { class: "foot" }, [byLine(x.p, s.figure || "")]),
    ]);
  }
  let cards = [], cardsShown = 0;
  const cardWatcher = "IntersectionObserver" in window ? new IntersectionObserver(function (entries) {
    if (entries.some(function (e) { return e.isIntersecting; })) moreCards();
  }, { rootMargin: "600px" }) : null;
  function moreCards() {
    const part = document.createDocumentFragment();
    cards.slice(cardsShown, cardsShown + CHUNK).forEach(function (x) { part.append(structureCard(x)); });
    cardsShown = Math.min(cards.length, cardsShown + CHUNK);
    $("structures").append(part);
    const end = $("structures-end");
    end.textContent = "";
    if (cardsShown < cards.length) {
      const b = el("button", { type: "button" }, ["Show more (" + (cards.length - cardsShown) + " left)"]);
      b.addEventListener("click", moreCards);
      end.append(b);
      if (cardWatcher) { cardWatcher.disconnect(); cardWatcher.observe(b); }
    } else if (cardWatcher) cardWatcher.disconnect();
  }
  function showStructures(list) {
    cards = list; cardsShown = 0;
    $("structures").textContent = "";
    moreCards();
  }

  // ---------------------------------------------------------------- statements, by kind
  function factItem(x) {
    return el("li", { class: "dash-item", "data-id": x.id }, [quoted("div", x.f.statement, x.f.quote, x.f.narrowed), byLine(x.p, x.f.where || "")]);
  }
  function fillGroup(box, list, from) {
    const ol = box.querySelector("ol");
    const old = box.querySelector(".dash-more");
    if (old) old.remove();
    const part = document.createDocumentFragment();
    list.slice(from, from + 40).forEach(function (x) { part.append(factItem(x)); });
    ol.append(part);
    const shown = Math.min(list.length, from + 40);
    if (shown < list.length) {
      const b = el("button", { type: "button", class: "dash-more" }, ["Show more (" + (list.length - shown) + " left)"]);
      b.addEventListener("click", function () { fillGroup(box, list, shown); });
      box.append(b);
    }
  }
  function showFacts(list) {
    const holder = $("facts");
    holder.textContent = "";
    KINDS.forEach(function (kind) {
      const mine = list.filter(function (x) { return x.f.kind === kind; });
      const box = el("details", { class: "dash-group" + (mine.length ? "" : " zero"), "data-kind": kind }, [
        el("summary", {}, [el("span", {}, [kind.charAt(0).toUpperCase() + kind.slice(1)]), el("span", { class: "n" }, [String(mine.length)]),
          KIND_ABOUT[kind] ? el("span", { class: "about" }, [KIND_ABOUT[kind]]) : null]),
        el("ol", { class: "dash-items" }),
      ]);
      // A group is filled when it is opened: a closed group costs nothing.
      box.addEventListener("toggle", function () {
        if (box.open) {
          if (!box.querySelector("li")) fillGroup(box, mine, 0);
          holder.querySelectorAll("details[open]").forEach(function (other) { if (other !== box) other.open = false; });
          if (state.kind !== kind) { state.kind = kind; writeAddress(true); }
        } else if (state.kind === kind) { state.kind = ""; writeAddress(true); }
      });
      if (state.kind === kind) { fillGroup(box, mine, 0); box.open = true; }
      holder.append(box);
    });
  }

  // ---------------------------------------------------------------- models
  function showModels(list) {
    const holder = $("models");
    holder.textContent = "";
    holder.className = "dash-models";
    MODEL_GROUPS.map(function (g) { return g[0]; }).concat(["Other"]).forEach(function (name) {
      const mine = list.filter(function (x) { return x.group === name; });
      if (!mine.length) return;
      holder.append(el("h3", {}, [name, el("span", { class: "n" }, [String(mine.length)])]),
        el("ol", { class: "dash-items", "data-group": name }, mine.map(function (x) {
          return el("li", { class: "dash-item", "data-id": x.id }, [el("span", { class: "what" }, [x.m.what]), quoted("div", x.m.statement, x.m.quote, x.m.narrowed), byLine(x.p)]);
        })));
    });
  }

  // ---------------------------------------------------------------- calculators
  const MODEL_DOC = "assets/lab/MODEL.md";
  // The memory of the simulator's resists (memory "fade", the default; MODEL.md, section 5.3), read from the simulator.
  function memoryWords() {
    return RES.map(function (k) { return fix(SIM.model({ resist: k }).memoryTime * 1000, 0) + " ms for " + SIM.resists[k].name; }).join(", ") +
      ", a teaching value chosen inside the \"several hundreds of milliseconds\" over which E. H. Waller and G. von Freymann (2016) saw a line widen when its neighbour had been written shortly before, in other resists";
  }
  // The starting recipe of the first resist: where two of its lines, written one settling time apart, merge on the net dose,
  // against one line and the summed dose (the merge is tested at the point halfway, which holds for such short pauses).
  function recipeMerge() {
    const r = SIM.resists[RES[0]], rec = r.recipe;
    if (!rec) return "";
    const m = SIM.model({ resist: RES[0] }), one = m.lineSize(rec.power, rec.speed), net = m.mergeSpacing(rec.power, rec.speed), sum = m.optics.mergeSpacing(m.lineRatio(rec.power, rec.speed));
    return " (for the starting recipe of " + r.name + ", " + fix(rec.power, 0) + " % at " + fix(rec.speed, 0) + " µm/s, written " + fix(SIM.machine.galvoSettlingMs, 0) + " ms apart: " +
      fix(net * 1000, 0) + " nm, against " + fix(one.width * 1000, 0) + " nm for one line and " + fix(sum * 1000, 0) + " nm on the summed dose)";
  }
  const fmtLen = function (um) { // a length given in micrometres
    if (!isFinite(um)) return "–";
    const a = Math.abs(um);
    if (a < 1) return (um * 1000).toFixed(a < 0.01 ? 1 : 0) + " nm";
    if (a < 1000) return String(parseFloat(um.toPrecision(3))) + " µm"; // three figures; zeros go only after a decimal point (200 stays 200)
    if (a < 1e6) return (um / 1000).toPrecision(3) + " mm";
    return (um / 1e6).toPrecision(3) + " m";
  };
  const fmtTime = function (s) {
    if (!isFinite(s)) return "–";
    if (s < 1) return (s * 1000).toPrecision(3) + " ms";
    if (s < 120) return s.toPrecision(3) + " s";
    if (s < 7200) return (s / 60).toPrecision(3) + " min";
    if (s < 172800) return (s / 3600).toPrecision(3) + " h";
    return (s / 86400).toPrecision(3) + " days";
  };
  const fix = function (v, n) { return isFinite(v) ? v.toFixed(n) : "–"; };
  const pos = function (v) { return isFinite(v) && v > 0; };

  // Each calculator: inputs (ids are address keys), compute(values) -> { out: [[id, label, number, text]], say, warn }.
  // Nothing below holds a physical constant: optics, presets and thresholds are asked from PrintSim.
  function objectiveOptions() { return OBJ.map(function (k) { return [k, SIM.objectives[k].name]; }); }
  const CALCS = [];
  // What a preset says about the origin of its numbers (PrintSim keeps a note per number).
  function origins(preset, keys) {
    const src = (preset && preset.sources) || {};
    return keys.filter(function (k) { return src[k[0]]; }).map(function (k) { return [k[1] + " (" + preset.name + ")", src[k[0]]]; });
  }
  // The simulator computes the focus by diffraction (a scalar Debye integral); the Gaussian beam of course module 3 is its near-focus approximation (optics().gauss).
  if (SIM) CALCS.push({
    id: "focus", title: "1. The focus and the voxel",
    label: "teaching model of this site · " + MODEL_DOC + ", sections 2 to 4",
    formula: "half angle = asin(NA / n)\n" +
      "simulator:  the scalar diffraction (Debye) focus of the objective, squared intensity P(r, z), 1 in the centre\n" +
      "            voxel: the surface ρ · P = 1;   line: the surface ρ · L(y, z) = 1  (P summed along the line)   found numerically\n" +
      "Gaussian approximation of course module 3:  I²(r, z) = (w0 / w(z))⁴ · exp(−4 r² / w(z)²),   w(z) = w0 · √(1 + z² / zR²)\n" +
      "            voxel:  width = w0 · √(ln ρ),   length = 2 zR · √(√ρ − 1)        ρ = dose ÷ threshold dose",
    inputs: [
      { id: "f-obj", label: "Start from objective", options: objectiveOptions, wide: true },
      { id: "f-na", label: "Numerical aperture NA", min: 0.1, max: 1.6, step: 0.01 },
      { id: "f-n", label: "Index n of the medium the focus forms in", min: 1, max: 2, step: 0.001 },
      { id: "f-wl", label: "Wavelength", unit: "nm", min: 200, max: 2000, step: 1 },
      { id: "f-ratio", label: "Dose ÷ threshold dose, ρ", min: 0.1, max: 100, step: 0.01 },
    ],
    assume: "<b>Assumptions.</b> The simulator's focus is computed by diffraction: the scalar Debye integral of an aplanatic lens with an evenly lit pupil. No polarisation, no aberrations, no index mismatch. Its sizes are found numerically, as the surface where the dose reaches the threshold (a threshold model, as in Serbin et al., Opt. Lett. 28, 301 (2003), and course module 3). The Gaussian rows are the approximation course module 3 teaches: w0 and zR are scaled from the reference objective by the rules of MODEL.md, section 3 (they are poor at low NA). For the reference objective it gives the width within 2 % near the threshold, but the voxel 8 to 11 % too short there and too long above ρ ≈ 3 (MODEL.md, section 2.4). “Squared focus” is where I² is at least half its peak: the same surface as ρ = 2.",
    compute: function (v) {
      const o = SIM.optics({ na: +v["f-na"], n: +v["f-n"], wavelength: +v["f-wl"] / 1000 });
      const rho = +v["f-ratio"], half = o.voxel(2), vox = o.voxel(rho), line = o.lineSize(rho), gv = o.gauss.voxel(rho);
      return {
        optics: o, rho: rho,
        out: [
          ["f-angle", "Half angle of the cone", o.halfAngle, fix(o.halfAngle, 1) + "°"],
          ["f-half-w", "Squared focus, width at half its peak", half ? half.width : NaN, fmtLen(half ? half.width : NaN)],
          ["f-half-l", "Squared focus, length at half its peak", half ? half.length : NaN, fmtLen(half ? half.length : NaN)],
          ["f-vox-w", "Voxel width at ρ", vox ? vox.width : 0, vox ? fmtLen(vox.width) : "nothing hardens"],
          ["f-vox-l", "Voxel length at ρ", vox ? vox.length : 0, vox ? fmtLen(vox.length) : "nothing hardens"],
          ["f-line-w", "Line width at ρ", line ? line.width : 0, line ? fmtLen(line.width) : "nothing hardens"],
          ["f-line-h", "Line height at ρ", line ? line.height : 0, line ? fmtLen(line.height) : "nothing hardens"],
          ["f-w0", "Gaussian approximation: w0, 1/e² radius of the intensity", o.gauss.w0, fmtLen(o.gauss.w0)],
          ["f-zr", "Gaussian approximation: zR, Rayleigh length", o.gauss.zR, fmtLen(o.gauss.zR)],
          ["f-g-vox-w", "Gaussian approximation: voxel width at ρ", gv ? gv.width : 0, gv ? fmtLen(gv.width) : "nothing hardens"],
          ["f-g-vox-l", "Gaussian approximation: voxel length at ρ", gv ? gv.length : 0, gv ? fmtLen(gv.length) : "nothing hardens"],
        ],
        say: vox ? "At ρ = " + fix(rho, 2) + " the voxel is " + fix(vox.length / vox.width, 2) + " times longer than wide." : "At or below ρ = 1 the dose does not reach the threshold: nothing hardens.",
        warn: o.clamped ? "A focus cannot have NA at or above n: the simulator computed with NA = " + fix(o.na, 3) + "." : "",
        sources: origins(SIM.objectives[v["f-obj"]], [["na", "NA"], ["n", "Index n"]]),
      };
    },
    chart: function (canvas) {
      const plot = window.Plot.create(canvas, {
        x: { label: "Dose, in units of the threshold dose", short: "Dose ÷ threshold", min: 0.8, max: 20, log: true },
        y: { label: "Size of the voxel", unit: "nm", min: 0, max: 100 }, aspect: 0.42,
        label: "Width and length of a voxel in the simulator's focus against the dose, in units of the threshold dose. Both are zero at the threshold; the length grows faster than the width.",
      });
      plot.vline(1, { name: "threshold", label: "threshold" })
        .curve(function () { return NaN; }, { name: "length", label: "length, along the beam", short: "length", color: "polymer" })
        .curve(function () { return NaN; }, { name: "width", label: "width", color: "white" })
        .marker(2, 0, { name: "dot", color: "polymer" });
      return function (r, animate) {
        const o = r.optics;
        const L = function (x) { const s = o.voxel(x); return s ? s.length * 1000 : NaN; };
        const W = function (x) { const s = o.voxel(x); return s ? s.width * 1000 : NaN; };
        plot.domain({ y: [0, Math.ceil(L(20) / 100) * 100 || 100] });
        plot.set("length", L, { animate: animate }).set("width", W, { animate: animate });
        const here = L(r.rho);
        plot.set("dot", [Math.min(20, Math.max(0.8, r.rho)), isFinite(here) ? here : 0], { animate: animate, hidden: !isFinite(here), label: isFinite(here) ? Math.round(here) + " nm" : "" });
      };
    },
  });
  // the length of the squared focus over its width, as module 14 computes it (63×, IP-Dip: the simulator's diffraction focus)
  const AXIAL = SIM ? (function () { const f = SIM.model({}).optics.fwhm.squared; return (f.axial / f.lateral).toFixed(1); })() : "2.7";
  CALCS.push({
    id: "resolution", title: "2. Resolution: how close two lines can be",
    label: "formula of course module 14 · Fischer and Wegener, Laser Photonics Rev. 7, 22 (2013), as listed on the home page",
    formula: "width of the focus (FWHM)            ≈ λ / (2 NA)\nsmallest distance of two lines        ≈ λ / (2 √2 NA)        (two-photon exposure, sideways)" +
      (SIM ? "\nsimulator: two lines of dose ρ merge below d, where   2 ρ · L(d / 2, 0) = 1        (" + MODEL_DOC + ", section 6)" : ""),
    inputs: [
      { id: "r-wl", label: "Wavelength λ", unit: "nm", min: 200, max: 2000, step: 1 },
      { id: "r-na", label: "Numerical aperture NA", min: 0.1, max: 1.6, step: 0.01 },
    ].concat(SIM ? [{ id: "r-rho", label: "Simulator only: dose ÷ threshold of each line, ρ", min: 0.51, max: 20, step: 0.01 }] : []),
    assume: "<b>Assumptions.</b> Resolution is the smallest distance at which two lines stay separate; it is not the width of one line, which can be far smaller near the threshold (feature size). The formula assumes that the resist adds the light of both exposures, so that this distance stays limited by diffraction. Along the optical axis the distance is larger: module 14 gives about " + AXIAL + " times more at 780 nm and NA 1.4, and this page has no formula for other values. " +
      (SIM ? "The simulator's rows are a different thing. The first is where the summed dose of two equal lines of dose ρ reaches the threshold halfway between them, in its diffraction focus (checked for the reference objective up to ρ = 20): what a resist that adds the light of both lines would do. The second is the width of one such line. The simulator's resist keeps a net dose that fades between exposures with a chosen memory time (" + memoryWords() + "). So two lines written milliseconds apart add almost all of their net doses and merge while there is still room between them, though closer than on the summed dose" + recipeMerge() + "; two lines written seconds apart add almost nothing and stay separate down to about the width of one line. That is a teaching rule, not a measurement (" + MODEL_DOC + ", sections 5.3 and 6)." : ""),
    compute: function (v) {
      const wl = +v["r-wl"], na = +v["r-na"];
      const out = [
        ["r-focus", "Width of the focus, λ / (2 NA)", wl / (2 * na), fix(wl / (2 * na), 0) + " nm"],
        ["r-sparrow", "Smallest line distance, λ / (2 √2 NA)", wl / (2 * Math.SQRT2 * na), fix(wl / (2 * Math.SQRT2 * na), 0) + " nm"],
      ];
      let warn = "";
      if (SIM) {
        // The simulator needs the index of the medium: that of its first objective preset.
        const n0 = SIM.objectives[OBJ[0]].n, o = SIM.optics({ na: na, n: n0, wavelength: wl / 1000 });
        const rho = +v["r-rho"], d = o.clamped ? NaN : o.mergeSpacing(rho), one = o.clamped ? null : o.lineSize(rho);
        out.push(["r-merge", "Simulator (n = " + n0 + "), if the resist adds the light of both: two lines of dose ρ merge below", d, fmtLen(d)],
          ["r-line", "Simulator: width of one line of dose ρ", one ? one.width : 0, o.clamped ? fmtLen(NaN) : one ? fmtLen(one.width) : "nothing hardens"]);
        if (o.clamped) warn = "The simulator's numbers are left out: in a medium of index " + n0 + " a focus cannot have this NA.";
        else if (rho > 20) warn = "Above ρ ≈ 20 the summed dose of two lines may peak above and below their plane, not between them; the simulator's merge distance was checked only up to ρ = 20 (MODEL.md, section 6).";
      }
      return { wl: wl, na: na, out: out, say: "", warn: warn };
    },
    chart: function (canvas) {
      const plot = window.Plot.create(canvas, {
        x: { label: "Numerical aperture", short: "NA", min: 0.3, max: 1.5 }, y: { label: "Distance", unit: "nm", min: 0, max: 100 }, aspect: 0.42,
        label: "The width of the focus and the smallest distance of two lines against the numerical aperture. Both fall as one over the numerical aperture.",
      });
      plot.curve(function () { return NaN; }, { name: "focus", label: "width of the focus", short: "focus", color: "laser" })
        .curve(function () { return NaN; }, { name: "lines", label: "smallest line distance", short: "line distance", color: "white" })
        .marker(1, 0, { name: "dot", color: "white" });
      return function (r, animate) {
        plot.domain({ y: [0, Math.ceil(r.wl / 0.6 / 100) * 100] });
        plot.set("focus", function (x) { return r.wl / (2 * x); }, { animate: animate }).set("lines", function (x) { return r.wl / (2 * Math.SQRT2 * x); }, { animate: animate });
        const y = r.wl / (2 * Math.SQRT2 * r.na), inside = r.na >= 0.3 && r.na <= 1.5;
        plot.set("dot", [inside ? r.na : 1, y], { animate: animate, hidden: !inside, label: Math.round(y) + " nm" });
      };
    },
  });
  if (SIM) CALCS.push({
    id: "dose", title: "3. Dose and threshold: power against speed",
    label: "teaching model of this site · " + MODEL_DOC + ", sections 4, 5 and 7 · thresholds are teaching values, not measurements",
    formula: "ρ = (P / P_th(v))²        P_th(v): the power at which a level line written at the speed v just hardens\nP_th(v)² = P_floor² + (P_ref² − P_floor²) · v / v_ref        P_ref = P_th at the reference speed v_ref of the resist\nfast lines (P_th far above P_floor):  dose ∝ P² / v; the same line at twice the speed needs √2 times the power\nslow lines:  P_th comes down to P_floor and stays there; below P_floor nothing hardens, however slowly it is written",
    inputs: [
      { id: "d-res", label: "Resist", options: function () { return RES.map(function (k) { return [k, SIM.resists[k].name]; }); }, wide: true },
      { id: "d-obj", label: "Objective", options: objectiveOptions, wide: true },
      { id: "d-power", label: "Laser power", unit: "% of the reference power", min: 0.1, max: 200, step: 0.1 },
      { id: "d-speed", label: "Scan speed", unit: "µm/s", min: 1, max: 10000000, step: 1 },
    ],
    assume: "<b>Assumptions.</b> The two-photon dose of a pass is power² × its exposure time, and the resist hardens where the dose reaches what it needs. In the simulator the dose a pass needs grows with its exposure time (while a slow line is written, fresh inhibitor flows in), which gives the floor power. More exactly, the simulator's resist keeps a net dose: light raises it, and the inflowing inhibitor lowers it at the rate the floor power sets. For one line on its own this gives exactly the threshold of this calculator, and the line width and height shown are those of one line on its own. Between exposures the net dose fades with the memory time of the resist (" + memoryWords() + "), so lines written milliseconds apart add almost all of their net doses, lines written a second apart only a few percent. Left out: the rise of the real effect within a few milliseconds, and its reach of several micrometres (diffusion) (" + MODEL_DOC + ", section 5.3). The threshold, floor and damage powers of the presets are teaching values, not measurements; the origin of each is listed under the results, as the simulator states it. The damage limit is a teaching rule: a limit on the power of a single pass. <b>Where P² / v stops holding:</b> in real resists the rule holds over a limited range only (the Schwarzschild effect: L. Yang et al., Adv. Opt. Mater. 7, 1901040 (2019)). The simulator's law for this is simple and has a teaching value in it, so it adds a note when a speed is more than ten times away from the reference speed; so does this page. Compare the two last rows of the results: where they differ, P² / v no longer describes the model either.",
    compute: function (v) {
      const m = SIM.model({ objective: v["d-obj"], resist: v["d-res"] });
      const P = +v["d-power"], sp = +v["d-speed"], w = m.window(sp), w2 = m.window(2 * sp), ratio = m.lineRatio(P, sp), size = ratio > 1 ? m.lineSize(P, sp) : null;
      const ref = m.resist.referenceSpeed, far = sp > 10 * ref || sp < ref / 10, floor = isFinite(m.floorPercent) ? m.floorPercent : 0;
      const stateText = P > w.damage ? "above the damage limit" : ratio < 1 ? "below the threshold: nothing hardens" : "inside the writing window";
      return {
        model: m, power: P, speed: sp, ref: ref, floor: floor,
        sources: origins(m.resist, [["thresholdPercent", "Threshold power"], ["referenceSpeed", "Reference speed"], ["floorPercent", "Floor power"], ["damagePercent", "Damage limit"]]),
        out: [
          ["d-mw", "Power in the focus (" + m.referencePowerMw + " mW at 100 %)", P / 100 * m.referencePowerMw, fix(P / 100 * m.referencePowerMw, 1) + " mW"],
          ["d-ratio", "Dose of the line ÷ threshold dose, ρ", ratio, fix(ratio, 2)],
          ["d-width", "Line width", size ? size.width : 0, size ? fmtLen(size.width) : "–"],
          ["d-height", "Line height", size ? size.height : 0, size ? fmtLen(size.height) : "–"],
          ["d-th", "Threshold power at this speed", w.threshold, fix(w.threshold, 1) + " %"],
          ["d-floor", "Floor power: below it nothing hardens at any speed", floor, floor > 0 ? fix(floor, 1) + " %" : "none in this model"],
          ["d-dmg", "Damage limit at this speed (teaching rule)", w.damage, fix(w.damage, 1) + " %"],
          ["d-double", "Power for the same line at twice the speed, simulator", P * w2.threshold / w.threshold, fix(P * w2.threshold / w.threshold, 1) + " %"],
          ["d-sqrt2", "The same by P² / v alone (√2 times the power)", P * Math.SQRT2, fix(P * Math.SQRT2, 1) + " %"],
        ],
        say: "This line is " + stateText + "." + (w.threshold >= w.damage ? " At this speed the threshold lies above the damage limit: the window is closed in this model." : ""),
        warn: far ? "This speed is more than ten times away from the resist's reference speed (" + ref + " µm/s). The threshold power here comes from a simple law with a teaching value in it, not from a measurement: trust it less than near the reference speed." : "",
      };
    },
    chart: function (canvas) {
      const plot = window.Plot.create(canvas, {
        x: { label: "Scan speed", unit: "µm/s", min: 100, max: 1e6, log: true }, y: { label: "Laser power", unit: "%", min: 0, max: 100 }, aspect: 0.46,
        label: "Threshold power and damage limit against the scan speed. Between the two curves a single line hardens without damage: the writing window. At high speed the threshold rises with the square root of the speed, as the dashed P squared over v line does; at low speed it stays at the floor power.",
      });
      plot.curve(function () { return NaN; }, { name: "damage", label: "damage limit (teaching rule)", short: "damage limit", color: "teal", dash: true })
        .area(function () { return NaN; }, { name: "window", label: "writing window", short: "window", color: "white", readout: false })
        .curve(function () { return NaN; }, { name: "threshold", label: "threshold power", short: "threshold", color: "dose" })
        .curve(function () { return NaN; }, { name: "rule", label: "P^2 / v alone", color: "mute", dash: [2, 3], width: 1.5, glow: false })
        .vline(1000, { name: "ref", label: "reference speed", short: "v_ref" })
        .marker(1000, 0, { name: "dot", color: "white" });
      return function (r, animate) {
        const m = r.model, lo = r.ref / 100, hi = r.ref * 100;
        const th = function (x) { return m.window(x).threshold; }, dm = function (x) { return m.window(x).damage; };
        plot.domain({ x: [lo, hi], y: [0, Math.ceil(Math.max(dm(hi) * 1.15, r.power * 1.1) / 20) * 20] });
        // the window ends where the threshold reaches the damage limit (found by halving, on the logarithm of the speed)
        let a = Math.log(lo), b = Math.log(hi);
        if (th(lo) >= dm(lo)) b = a;
        else if (th(hi) < dm(hi)) a = b;
        else for (let i = 0; i < 40; i++) { const mid = (a + b) / 2; if (th(Math.exp(mid)) < dm(Math.exp(mid))) a = mid; else b = mid; }
        // P² / v alone: the same law without the floor, P² = (P_ref² − P_floor²) · v / v_ref
        const rise = Math.max(0, Math.pow(th(r.ref), 2) - r.floor * r.floor);
        plot.set("rule", function (x) { return Math.sqrt(rise * x / r.ref); }, { animate: animate, hidden: !(r.floor > 0) });
        plot.set("damage", dm, { animate: animate }).set("threshold", th, { animate: animate }).set("ref", r.ref)
          .set("window", dm, { base: th, x0: lo, x1: Math.exp(a), hidden: b <= Math.log(lo) });
        const inside = r.speed >= lo && r.speed <= hi;
        plot.set("dot", [inside ? r.speed : r.ref, r.power], { animate: animate, hidden: !inside, label: fix(r.power, 0) + " %" });
      };
    },
  });
  if (SIM) CALCS.push({
    id: "time", title: "4. Writing time of a solid block",
    label: "plain geometry · the scan speed is the only machine number; its default is the simulator's starting recipe for " + SIM.resists[RES[0]].name,
    formula: "lines per layer = Y / hatching        layers = Z / slicing        (both rounded up)\npath = X · lines per layer · layers        time = path / speed\nshell and scaffold: time · [1 − (inner volume / volume) · (1 − fill)],   inner = (X − 2t)(Y − 2t)(Z − 2t)",
    inputs: [
      { id: "t-x", label: "Length X, along the lines", unit: "µm", min: 0.1, max: 100000, step: 0.1 },
      { id: "t-y", label: "Width Y", unit: "µm", min: 0.1, max: 100000, step: 0.1 },
      { id: "t-z", label: "Height Z", unit: "µm", min: 0.1, max: 100000, step: 0.1 },
      { id: "t-hatch", label: "Hatching distance", unit: "µm", min: 0.01, max: 100, step: 0.01 },
      { id: "t-slice", label: "Slicing distance", unit: "µm", min: 0.01, max: 100, step: 0.01 },
      { id: "t-speed", label: "Scan speed", unit: "µm/s", min: 1, max: 10000000, step: 1 },
      { id: "t-shell", label: "Shell and scaffold instead of a solid block", check: true },
      { id: "t-wall", label: "Shell thickness t", unit: "µm", min: 0, max: 10000, step: 0.1 },
      { id: "t-fill", label: "Scaffold: share of the inside that is written", unit: "%", min: 0, max: 100, step: 1 },
    ],
    assume: "<b>Assumptions.</b> Every layer is filled with parallel lines along X at full speed; the laser is on for the whole path. <b>Not counted:</b> jumps between lines, acceleration of the mirrors, stage moves, finding the interface. The settling row shows what the simulator's teaching rule (one settling time per line) would add. <b>Shell and scaffold is a plain assumption of this page:</b> a wall of thickness t on all six sides is written solid, and the inside with the given share of the solid path; the 5 µm and 10 % that stand here at first are example values, not a recommendation, and what happens to the resist left inside is not modelled.",
    compute: function (v) {
      const X = +v["t-x"], Y = +v["t-y"], Z = +v["t-z"], h = +v["t-hatch"], s = +v["t-slice"], sp = +v["t-speed"];
      const lines = Math.ceil(Y / h - 1e-9), layers = Math.ceil(Z / s - 1e-9), path = X * lines * layers, time = path / sp;
      const t = +v["t-wall"], fill = +v["t-fill"] / 100;
      const inner = Math.max(0, X - 2 * t) * Math.max(0, Y - 2 * t) * Math.max(0, Z - 2 * t);
      const shellTime = time * (1 - inner / (X * Y * Z) * (1 - fill));
      const settle = lines * layers * SIM.machine.galvoSettlingMs / 1000;
      const out = [
        ["t-lines", "Lines per layer", lines, String(lines)],
        ["t-layers", "Layers", layers, String(layers)],
        ["t-path", "Length of the written path", path, fmtLen(path)],
        ["t-time", "Writing time, solid", time, fmtTime(time)],
        ["t-settle", "Settling, " + SIM.machine.galvoSettlingMs + " ms per line (simulator's teaching value)", settle, "+ " + fmtTime(settle)],
      ];
      if (v["t-shell"] === "1") out.push(["t-shelltime", "Writing time, shell and scaffold", shellTime, fmtTime(shellTime)], ["t-saving", "Share of the solid time", shellTime / time, fix(100 * shellTime / time, 1) + " %"]);
      return { out: out, say: "", warn: "" };
    },
  });
  if (SIM) CALCS.push({
    id: "field", title: "5. Writing field and stitching",
    label: "field sizes: the simulator's objective presets · stage error: course module 16",
    formula: "largest square block inside a round field = field diameter / √2\nblocks along X = 1 + ⌈(X − block) / (block − overlap)⌉        the same along Y\nseams = (nx − 1) · ny + (ny − 1) · nx        stage moves = nx · ny − 1",
    inputs: [
      { id: "s-obj", label: "Objective", options: objectiveOptions, wide: true },
      { id: "s-x", label: "Footprint X", unit: "µm", min: 1, max: 1000000, step: 1 },
      { id: "s-y", label: "Footprint Y", unit: "µm", min: 1, max: 1000000, step: 1 },
      { id: "s-block", label: "Side of one square block", unit: "µm", min: 1, max: 100000, step: 1 },
      { id: "s-overlap", label: "Overlap of neighbouring blocks", unit: "µm", min: 0, max: 1000, step: 0.1 },
      { id: "s-err", label: "Stage error at each move", unit: "µm", min: 0, max: 100, step: 0.1 },
    ],
    assume: "<b>Assumptions.</b> The field of an objective is the diameter above which a structure is split, as the simulator's presets give it (not a hard limit); blocks are squares written one after another with a stage move between them. The stage error of 1.5 µm that stands here at first is the typical repeatability course module 16 gives; with alignment marks found before each block, module 16 gives about 100 nm. The 2 µm overlap is the starting value of module 16's picture, not a recommendation. Stage time uses the simulator's stage velocity (a value from job-file headers) for a straight move of one block pitch each.",
    compute: function (v) {
      const o = SIM.objectives[v["s-obj"]], X = +v["s-x"], Y = +v["s-y"], b = +v["s-block"], ov = +v["s-overlap"], err = +v["s-err"];
      const fit = o.field / Math.SQRT2, pitch = b - ov;
      const along = function (L) { return L <= b ? 1 : 1 + Math.ceil((L - b) / pitch - 1e-9); };
      const nx = pitch > 0 ? along(X) : NaN, ny = pitch > 0 ? along(Y) : NaN, n = nx * ny;
      const seams = (nx - 1) * ny + (ny - 1) * nx, moveTime = (n - 1) * pitch / SIM.machine.stageVelocity;
      const out = [
        ["s-field", "Field diameter of this objective", o.field, fmtLen(o.field)],
        ["s-fit", "Largest square block inside it", fit, fmtLen(fit)],
        ["s-n", "Blocks", n, isFinite(n) ? nx + " × " + ny + " = " + n : "–"],
        ["s-seams", "Seams between blocks", seams, isFinite(seams) ? String(seams) : "–"],
        ["s-moves", "Stage moves", n - 1, isFinite(n) ? String(n - 1) : "–"],
        ["s-movetime", "Time for the stage moves alone (" + SIM.machine.stageVelocity + " µm/s)", moveTime, fmtTime(moveTime)],
      ];
      // What the error means in line widths: the starting recipe of the resist made for this objective.
      const rk = RES.find(function (k) { return SIM.resists[k].objective === v["s-obj"]; });
      let widths = "";
      if (rk && err > 0) {
        const r = SIM.resists[rk], size = SIM.model({ objective: v["s-obj"], resist: rk }).lineSize(r.recipe.power, r.recipe.speed);
        if (size && size.width > 0) {
          out.push(["s-widths", "Stage error in line widths (" + r.name + " starting recipe, simulator)", err / size.width, fix(err / size.width, 1)]);
          widths = " One line of the simulator's starting recipe for " + r.name + " is " + fmtLen(size.width) + " wide, so a line continued across a seam can resume up to " + fix(err / size.width, 1) + " line widths beside itself.";
        }
      }
      const say = !(pitch > 0) ? "The overlap must be smaller than the block." : n === 1 ? "The footprint fits into one block: no stitching, no seams."
        : (err === 0 ? "Without a stage error the seams are invisible." : err <= ov ? "The error (" + fix(err, 1) + " µm) is not larger than the overlap (" + fix(ov, 1) + " µm): the second block lands on written material, so no gap opens; a step of up to the error remains at each seam (module 16)."
          : "The error (" + fix(err, 1) + " µm) is larger than the overlap (" + fix(ov, 1) + " µm): a gap of missing material can open at a seam (module 16).") + widths;
      return { out: out, say: say, warn: b > fit + 1e-9 ? "A square block of " + fmtLen(b) + " does not fit into a round field of " + fmtLen(o.field) + ": its corners lie outside." : "",
        draw: { nx: nx, ny: ny, b: b, pitch: pitch, X: X, Y: Y }, sources: origins(o, [["field", "Field"]]) };
    },
    picture: function (box, d) {
      box.textContent = "";
      if (!isFinite(d.nx * d.ny) || d.nx * d.ny > 900) { box.append(el("p", { class: "calc-say" }, [isFinite(d.nx * d.ny) ? "Too many blocks to draw." : ""])); return; }
      const W = d.b + (d.nx - 1) * d.pitch, H = d.b + (d.ny - 1) * d.pitch, pad = Math.max(W, H) * 0.04, NS = "http://www.w3.org/2000/svg";
      const svg = document.createElementNS(NS, "svg");
      svg.setAttribute("viewBox", [-pad, -pad, W + 2 * pad, H + 2 * pad].join(" "));
      svg.setAttribute("role", "img");
      svg.setAttribute("aria-label", "Top view, to scale: " + d.nx + " by " + d.ny + " blocks cover the footprint; neighbouring blocks overlap.");
      svg.setAttribute("class", "calc-tiles");
      svg.style.maxHeight = "320px";
      const rect = function (x, y, w, h, cls) { const r = document.createElementNS(NS, "rect"); r.setAttribute("x", x); r.setAttribute("y", y); r.setAttribute("width", w); r.setAttribute("height", h); r.setAttribute("class", cls); r.setAttribute("vector-effect", "non-scaling-stroke"); svg.append(r); };
      for (let j = 0; j < d.ny; j++) for (let i = 0; i < d.nx; i++) rect(i * d.pitch, j * d.pitch, d.b, d.b, "tile");
      rect(0, 0, d.X, d.Y, "foot");
      box.append(svg, el("p", { class: "calc-cap" }, ["Top view, to scale. Violet: the blocks, darker where two overlap. Dashed: the footprint."]));
    },
  });

  // Build one calculator's box. Returns nothing; the box keeps itself up to date.
  const calcShown = {};
  function buildCalc(c) {
    const inputs = {};
    const form = el("div", { class: "calc-in" });
    c.inputs.forEach(function (inp) {
      let control;
      if (inp.options) {
        control = el("select", { id: inp.id }, inp.options().map(function (o) { return el("option", { value: o[0] }, [o[1]]); }));
      } else if (inp.check) {
        control = el("input", { id: inp.id, type: "checkbox" });
      } else {
        control = el("input", { id: inp.id, type: "number", min: inp.min, max: inp.max, step: "any", inputmode: "decimal", required: true });
      }
      inputs[inp.id] = control;
      const text = el("span", {}, [inp.label, inp.unit ? el("small", {}, [inp.unit]) : null]);
      form.append(inp.check ? el("label", { class: "check" }, [control, text]) : el("label", { class: inp.wide ? "wide" : null }, [text, control]));
      control.addEventListener(inp.options || inp.check ? "change" : "input", function () {
        const v = inp.check ? (control.checked ? "1" : "0") : control.value;
        if (SELECTS.indexOf(inp.id) >= 0) {
          // A preset was chosen: the inputs it fills go back to its values.
          const before = calcDefaults(selectsOf(state.c));
          state.c[inp.id] = v;
          const after = calcDefaults(selectsOf(state.c));
          Object.keys(after).forEach(function (k) { if (after[k] !== before[k] && k !== inp.id) delete state.c[k]; });
        } else if (!inp.check && !inp.options && (v === "" || !isFinite(Number(v)))) {
          return; // half-typed: keep the last result
        } else state.c[inp.id] = v;
        state.calc = c.id;
        writeAddress(false);
        refreshCalcs(c.id, true);
      });
    });
    const out = el("dl", { class: "calc-out", id: "out-" + c.id, "aria-live": "polite" });
    const say = el("p", { class: "calc-say", id: "say-" + c.id });
    const warn = el("p", { class: "calc-say warn", id: "warn-" + c.id, role: "status" });
    const origin = el("details", { class: "calc-src", id: "src-" + c.id });
    const assume = el("p", { class: "assume" });
    assume.innerHTML = c.assume; // written in this file, no data in it
    const pic = c.picture ? el("div", { class: "calc-pic" }) : null;
    let chart = null, canvas = null;
    if (c.chart && window.Plot) canvas = el("canvas", { id: "chart-" + c.id });
    const box = el("section", { class: "calc", id: "calc-" + c.id, "aria-labelledby": "calc-h-" + c.id }, [
      el("h3", { id: "calc-h-" + c.id }, [c.title]), el("p", { class: "label" }, [c.label]), el("pre", { class: "formula" }, [c.formula]),
      el("div", { class: "calc-grid" }, [form, el("div", {}, [out, say, warn, origin])]),
      canvas ? el("div", { class: "animation" }, [canvas]) : null, pic, assume,
    ]);
    if (canvas) { try { chart = c.chart(canvas); } catch (e) { chart = null; } }
    let first = true;
    calcShown[c.id] = function (animate) {
      const v = calcValues(state.c);
      c.inputs.forEach(function (inp) {
        const control = inputs[inp.id];
        if (inp.check) control.checked = v[inp.id] === "1";
        else if (document.activeElement !== control || inp.options) control.value = v[inp.id];
      });
      // Out of range or not a number: say so and keep the page calm.
      const bad = c.inputs.find(function (inp) { return !inp.options && !inp.check && !(isFinite(+v[inp.id]) && +v[inp.id] >= inp.min && +v[inp.id] <= inp.max); });
      if (bad) { warn.textContent = bad.label + ": give a number from " + bad.min + " to " + bad.max + "."; warn.hidden = false; return null; }
      let r;
      try { r = c.compute(v); } catch (e) { warn.textContent = "The simulator could not compute this."; warn.hidden = false; return null; }
      out.textContent = "";
      r.out.forEach(function (o) { out.append(el("dt", {}, [o[1]]), el("dd", { id: "o-" + o[0], "data-v": String(o[2]) }, [o[3]])); });
      say.textContent = r.say || ""; say.hidden = !r.say;
      warn.textContent = r.warn || ""; warn.hidden = !r.warn;
      const wasOpen = origin.open;
      origin.textContent = "";
      origin.hidden = !(r.sources && r.sources.length);
      if (!origin.hidden) {
        origin.append(el("summary", {}, ["Where the preset's numbers come from, as the simulator states it"]),
          el("dl", {}, r.sources.reduce(function (all, x) { return all.concat([el("dt", {}, [x[0]]), el("dd", {}, [x[1]])]); }, [])));
        origin.open = wasOpen;
      }
      if (chart) { try { chart(r, animate && !first); } catch (e) { /* the numbers stand without the picture */ } }
      if (pic && r.draw) c.picture(pic, r.draw);
      first = false;
      return r;
    };
    return box;
  }
  let calcsBuilt = false;
  function refreshCalcs(only, animate) { Object.keys(calcShown).forEach(function (id) { if (!only || id === only) calcShown[id](!!animate); }); }
  function showCalcs() {
    if (!calcsBuilt) {
      calcsBuilt = true;
      $("calc-missing").hidden = !!SIM;
      const holder = $("calcs");
      holder.append(el("ul", { class: "dash-calcnav" }, CALCS.map(function (c) { return el("li", {}, [el("a", { href: "#view=calc&calc=" + c.id, "data-calc": c.id }, [c.title])]); })));
      CALCS.forEach(function (c) { holder.append(buildCalc(c)); });
    }
    refreshCalcs(null, false);
  }

  // ---------------------------------------------------------------- the controls
  const controls = { q: $("q"), sort: $("sort"), dims: $("f-dims") };
  function chips(holder, name, options, allLabel, multi) {
    holder.textContent = "";
    (allLabel ? [{ key: "", label: allLabel }] : []).concat(options).forEach(function (o) {
      const input = el("input", { type: multi ? "checkbox" : "radio", name: "f-" + name, value: o.key });
      const label = el("label", { class: "chip" }, [input, el("span", { class: "body" }, [o.label, el("span", { class: "n" })])]);
      input.addEventListener("change", function () {
        if (multi) change({ facet: input.checked ? state.facet.concat([o.key]) : state.facet.filter(function (k) { return k !== o.key; }) });
        else { const patch = {}; patch[name] = o.key; change(patch); }
      });
      holder.append(label);
    });
  }
  chips($("f-group"), "group", GROUPS, "all", false);
  chips($("f-facet"), "facet", FACETS, "", true);
  let typing = false;
  controls.q.addEventListener("input", function () { typing = true; change({ q: controls.q.value }); typing = false; });
  controls.sort.addEventListener("change", function () { change({ sort: controls.sort.value }); });
  controls.dims.addEventListener("change", function () { change({ dims: controls.dims.checked }); });
  $("reset").addEventListener("click", function () { change({ q: "", group: "", paper: "", facet: [], dims: false, sort: "newest" }); });
  const toggle = $("filters-toggle"), filters = $("filters");
  toggle.addEventListener("click", function () {
    const open = !filters.hasAttribute("data-open");
    filters.toggleAttribute("data-open", open);
    toggle.setAttribute("aria-expanded", String(open));
  });
  const main = document.querySelector("main.dash");
  // One listener for every value button, "everything from this paper" and the sort button.
  main.addEventListener("click", function (e) {
    const t = e.target.closest ? e.target.closest("button, a[data-calc]") : null;
    if (!t) return;
    if (t.classList.contains("dv")) t.setAttribute("aria-expanded", t.getAttribute("aria-expanded") === "true" ? "false" : "true");
    else if (t.dataset.paper) change({ paper: t.dataset.paper }, true);
    else if (t.id === "sort-year") { change({ sort: state.sort === "oldest" ? "newest" : "oldest" }); const again = $("sort-year"); if (again) again.focus(); }
    else if (t.dataset.calc) { e.preventDefault(); state.calc = t.dataset.calc; writeAddress(true); toCalc(); }
  });
  function toCalc() {
    const box = state.calc && $("calc-" + state.calc);
    if (box) box.scrollIntoView({ block: "start", behavior: "auto" });
  }

  // ---------------------------------------------------------------- show the state
  function setChips(holder, on, count) {
    holder.querySelectorAll("label.chip").forEach(function (label) {
      const input = label.querySelector("input");
      input.checked = on(input.value);
      const n = count(input.value);
      label.querySelector(".n").textContent = String(n);
      label.classList.toggle("zero", n === 0);
    });
  }
  function render() {
    const view = state.view, isData = view !== "calc";
    const n = counts(state);
    // the tabs: links that keep the search, the group and the paper
    const tabs = $("tabs");
    tabs.textContent = "";
    VIEWS.forEach(function (v) {
      const s = Object.assign({}, state, { view: v.key, calc: "", kind: v.key === "facts" ? state.kind : "" });
      const a = el("a", { href: "#" + address(s), "data-view": v.key, "aria-current": v.key === view ? "true" : null }, [v.label,
        v.key === "calc" ? null : el("span", { class: "n" }, [String(n[v.key])])]);
      a.addEventListener("click", function (e) { e.preventDefault(); change({ view: v.key }); });
      tabs.append(a);
    });
    VIEWS.forEach(function (v) { $("view-" + v.key).hidden = v.key !== view; });
    $("bar").hidden = !isData;
    filters.hidden = !isData;
    $("facet-box").hidden = view !== "recipes";
    $("dims-box").hidden = view !== "structures";
    $("sort-box").hidden = view !== "recipes";
    $("empty").hidden = true;
    if (!typing && controls.q.value !== state.q) controls.q.value = state.q;
    controls.sort.value = state.sort;
    controls.dims.checked = state.dims;
    if (!isData) { showCalcs(); return; }

    const list = select(view, state), total = ITEMS[view].length, v = find(VIEWS, view);
    const count = $("count");
    count.textContent = "";
    count.append(list.length === total ? plural(total, v.one, v.many) : list.length + " of " + plural(total, v.one, v.many));
    const from = new Set(list.map(function (x) { return x.p.id; })).size;
    count.append(el("span", {}, [" from " + plural(from, "paper", "papers")]));

    // chips: how many entries of this view each choice would give
    setChips($("f-group"), function (k) { return k === state.group; }, function (k) { return select(view, Object.assign({}, state, { group: k })).length; });
    if (view === "recipes") setChips($("f-facet"), function (k) { return state.facet.indexOf(k) >= 0; },
      function (k) { return select(view, Object.assign({}, state, { facet: state.facet.indexOf(k) >= 0 ? state.facet : state.facet.concat([k]) })).length; });
    if (view === "structures") $("dims-n").textContent = String(select(view, Object.assign({}, state, { dims: true })).length);

    // filters in use, each a button that takes it away
    const active = $("active");
    active.textContent = "";
    const drop = function (text, patch) { const b = el("button", { type: "button" }, [text]); b.addEventListener("click", function () { change(patch); }); active.append(b); };
    if (state.paper) drop("only: " + firstAuthor(BY_ID.get(state.paper)) + " " + BY_ID.get(state.paper).year, { paper: "" });
    if (state.group) drop(find(GROUPS, state.group).label, { group: "" });
    if (view === "recipes") state.facet.forEach(function (k) { drop(find(FACETS, k).label, { facet: state.facet.filter(function (x) { return x !== k; }) }); });
    if (view === "structures" && state.dims) drop("with stated sizes", { dims: false });

    if (view === "recipes") showRecipes(list);
    else if (view === "structures") showStructures(list);
    else if (view === "facts") showFacts(list);
    else showModels(list);
    if (!list.length) empty(n);
  }
  function empty(n) {
    const box = $("empty");
    box.hidden = false;
    box.textContent = "";
    box.append(el("h3", {}, ["Nothing matches"]), el("p", {}, ["No entry of this view passes the search and the filters. The data holds only what " + PAPERS.length + " papers state; a missing value is not a statement about the method."]));
    const ul = el("ul");
    const offer = function (text, patch) { const b = el("button", { type: "button" }, [text]); b.addEventListener("click", function () { change(patch); }); ul.append(el("li", {}, [b])); };
    VIEWS.forEach(function (v) { if (v.key !== state.view && n[v.key]) offer(plural(n[v.key], v.one, v.many) + " match in “" + v.label + "”", { view: v.key }); });
    if (state.q) offer("Clear the search", { q: "" });
    if (state.group || state.paper || state.facet.length || state.dims) offer("Reset all filters", { group: "", paper: "", facet: [], dims: false });
    box.append(ul);
  }
  function change(patch, jump) {
    Object.assign(state, patch);
    if (patch.view && patch.view !== "calc") state.calc = "";
    render();
    writeAddress(!typing);
    if (jump) $("data").scrollIntoView({ block: "start", behavior: "auto" });
  }

  // ---------------------------------------------------------------- the numbers of the introduction
  (function () {
    let quotes = 0, narrowed = 0, dims = 0;
    const seen = function (o) { if (o.quote) quotes++; if (o.narrowed) narrowed++; };
    PAPERS.forEach(function (p) {
      if (p.setup) Object.keys(p.setup).forEach(function (k) { seen(p.setup[k]); });
      (p.structures || []).forEach(function (s) { (s.dimensions || []).forEach(function (d) { dims++; seen(d); }); });
      (p.facts || []).forEach(seen);
      (p.models || []).forEach(seen);
    });
    const years = PAPERS.map(function (p) { return p.year; }).filter(Boolean);
    const numbers = {
      papers: PAPERS.length, first: Math.min.apply(null, years), last: Math.max.apply(null, years),
      rptu: PAPERS.filter(GROUPS[0].test).length, kit: PAPERS.filter(GROUPS[1].test).length, both: PAPERS.filter(GROUPS[2].test).length,
      recipes: ITEMS.recipes.length, structures: ITEMS.structures.length, dimensions: dims, facts: ITEMS.facts.length, models: ITEMS.models.length,
      quotes: quotes, narrowed: narrowed,
    };
    document.querySelectorAll("[data-n]").forEach(function (node) { if (numbers[node.dataset.n] !== undefined) node.textContent = String(numbers[node.dataset.n]); });
  })();

  // The bar under the site header stays in view: it needs the header's height (as in the library).
  function measure() {
    const header = document.querySelector("header.site");
    if (header) main.style.setProperty("--lib-top", header.offsetHeight + "px");
  }
  measure();
  window.addEventListener("resize", measure);

  // ---------------------------------------------------------------- start, and follow the address
  function fromAddress() {
    const s = readAddress();
    Object.assign(state, s);
    render();
    if (state.view === "calc" && state.calc) toCalc();
  }
  window.addEventListener("hashchange", function () { if (address(state) !== location.hash.replace(/^#/, "")) fromAddress(); });
  fromAddress();

  window.DLW_DASHBOARD = {
    state: function () { return JSON.parse(JSON.stringify(state)); },
    counts: function () { return counts(state); },
    ids: function (view) { return select(view || state.view, state).map(function (x) { return x.id; }); },
    facets: FACETS.map(function (f) { return f.key; }),
    kinds: KINDS.slice(),
    fold: fold,
    address: function () { return address(state); },
    calc: function (id) {
      const c = CALCS.find(function (x) { return x.id === id; });
      if (!c) return null;
      const out = {};
      c.compute(calcValues(state.c)).out.forEach(function (o) { out[o[0]] = o[2]; });
      return out;
    },
  };
})();
