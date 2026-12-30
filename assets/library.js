// The library page (library/index.html): search, filters, the list of papers, "Start here" and
// the two overview charts. The data is window.DLW_DATA.papers, set by data/papers.js (a classic
// script, because a page opened from disk cannot fetch a file). Nothing is loaded from anywhere.
//
// The view lives in the address, so a view can be linked and shared:
//   library/index.html#topic=metals&group=rptu&q=silver&module=10
//   q        search text                       group    rptu | kit | both
//   kind     core | made-with | context        topic    the topic with "-" for everything that is not a letter or digit
//   module   1 to 20, the course number        from, to years
//   type     all | article | review | conference | book-chapter | preprint | dissertation
//            (left out: journal articles and reviews)
//   versions 1 = also show an entry that is another version (mostly the conference version) of a listed paper
//   sort     cited | title (left out: newest first)
//   paper    the id of one entry: show only this one
//
// For tests and for other pages, window.DLW_LIBRARY gives: state(), results() (the ids in the
// order shown), reference(id), bibtex(id), fold(text).
(function () {
  "use strict";

  const DATA = window.DLW_DATA && window.DLW_DATA.papers;
  if (!DATA || !Array.isArray(DATA.papers)) {
    const missing = document.getElementById("lib-missing");
    if (missing) missing.hidden = false;
    return;
  }
  const PAPERS = DATA.papers;
  const BY_ID = new Map(PAPERS.map(function (p) { return [p.id, p]; }));
  const MODULES = (window.DLW && window.DLW.modules) || [];
  // In data/papers.json a paper names its modules by the number of their folder (10 is
  // modules/10-proximity-dose). The course numbers its modules by their order in assets/common.js,
  // and the two differ (16-safety is module 7), so every number is turned into the module's
  // course number here, once, before anything reads it. A number without a folder stays as it is.
  if (MODULES.length) PAPERS.forEach(function (p) {
    if (!Array.isArray(p.modules) || p._courseModules) return;
    p.modules = p.modules.map(function (n) {
      const m = MODULES.find(function (x) { return parseInt(x.folder, 10) === n; });
      return m ? m.number : n;
    });
    p._courseModules = true;
  });
  const CITED_AS_OF = "OpenAlex, December 2026";
  const CHUNK = 24; // entries put on the page at a time

  // ---------------------------------------------------------------- what the filters know
  const GROUPS = [
    { key: "rptu", label: "von Freymann group", test: function (p) { return p.group === "RPTU" || p.group === "both"; } },
    { key: "kit", label: "Wegener group, KIT", test: function (p) { return p.group === "KIT" || p.group === "both"; } },
    { key: "both", label: "both groups together", test: function (p) { return p.group === "both"; } },
  ];
  const KINDS = [
    { key: "core", label: "about the method" },
    { key: "made-with", label: "made with DLW" },
    { key: "context", label: "context" },
  ];
  const TYPE_NAMES = {
    "article": "Article", "review": "Review", "preprint": "Preprint", "conference-paper": "Conference paper",
    "conference-abstract": "Conference abstract", "book-chapter": "Book chapter", "dissertation": "Dissertation",
  };
  const TYPES = [
    { key: "journal", label: "Journal articles and reviews", test: function (p) { return p.type === "article" || p.type === "review"; } },
    { key: "all", label: "Every type", test: function () { return true; } },
    { key: "article", label: "Articles", test: function (p) { return p.type === "article"; } },
    { key: "review", label: "Reviews", test: function (p) { return p.type === "review"; } },
    { key: "conference", label: "Conference papers and abstracts", test: function (p) { return p.type === "conference-paper" || p.type === "conference-abstract"; } },
    { key: "book-chapter", label: "Book chapters", test: function (p) { return p.type === "book-chapter"; } },
    { key: "preprint", label: "Preprints", test: function (p) { return p.type === "preprint"; } },
    { key: "dissertation", label: "Dissertations", test: function (p) { return p.type === "dissertation"; } },
  ];
  const SORTS = ["newest", "cited", "title"];
  const find = function (list, key) { return list.find(function (x) { return x.key === key; }); };

  // ---------------------------------------------------------------- text: folding for search
  // Search ignores case and accents and knows the German way of writing umlauts, so that
  // "Jorg", "Jörg" and "Joerg" find Jörg, and "Muller", "Müller" and "Mueller" find both
  // spellings the publishers use for the same person.
  const MARKS = /[\u0300-\u036f]/g;
  const LETTERS = { "ß": "ss", "ø": "o", "æ": "ae", "œ": "oe", "ł": "l", "đ": "d", "ð": "d", "þ": "th", "ı": "i" };
  function tidy(text) {
    return String(text).normalize("NFC").toLowerCase()
      .replace(/[\u2010-\u2015\u2212]/g, "-").replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/\s+/g, " ");
  }
  function strip(text) { // lower case, accents dropped: "Jörg" -> "jorg"
    return text.normalize("NFD").replace(MARKS, "").replace(/[ßøæœłđðþı]/g, function (c) { return LETTERS[c]; });
  }
  function fold(text) { return strip(tidy(text)); }
  function german(text) { // "Jörg" -> "joerg"
    return strip(tidy(text).replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue"));
  }
  function collapse(folded) { return folded.replace(/ae/g, "a").replace(/oe/g, "o").replace(/ue/g, "u"); } // "mueller" -> "muller"
  const TAG = /<(\/?)(i|em|b|sub|sup|inf)>/gi; // the only markup the titles carry
  function plain(text) { return String(text || "").replace(TAG, ""); }
  function slug(text) { return fold(text).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""); }

  // ---------------------------------------------------------------- prepare the data once
  const YEARS = PAPERS.map(function (p) { return p.year; }).filter(Boolean);
  const FIRST = Math.min.apply(null, YEARS), LAST = Math.max.apply(null, YEARS);
  const topicCount = new Map();
  PAPERS.forEach(function (p) { (p.topics || []).forEach(function (t) { topicCount.set(t, (topicCount.get(t) || 0) + 1); }); });
  const TOPICS = Array.from(topicCount.keys()).sort(function (a, b) { return topicCount.get(b) - topicCount.get(a) || a.localeCompare(b); });
  const TOPIC_BY_SLUG = new Map(TOPICS.map(function (t) { return [slug(t), t]; }));
  const VERSIONS = new Map(); // id of an article -> the other entries that are versions of it
  PAPERS.forEach(function (p) {
    if (p.version_of && BY_ID.has(p.version_of)) VERSIONS.set(p.version_of, (VERSIONS.get(p.version_of) || []).concat([p]));
  });
  PAPERS.forEach(function (p) {
    const s = p.structure || {};
    const text = [plain(p.title), (p.authors || []).join(" "), p.venue || "", p.year, p.summary || "", s.name || "", s.what || "", s.dimensions || "", p.doi || ""].join(" \n ");
    const a = fold(text), b = german(text);
    p._hay = a === b ? a : a + " \n " + b;
    p._names = " " + collapse(fold((p.authors || []).join(" "))).replace(/[^a-z0-9' -]+/g, " ") + " ";
    p._title = fold(plain(p.title));
    p._hit = true;
  });

  // ---------------------------------------------------------------- the state and the address
  const DEFAULTS = { q: "", group: "", kind: "", topic: "", module: 0, from: 0, to: 0, type: "journal", versions: false, sort: "newest", paper: "" };
  const state = Object.assign({}, DEFAULTS);

  function readAddress() {
    const s = Object.assign({}, DEFAULTS);
    let params;
    try { params = new URLSearchParams(location.hash.replace(/^#/, "")); } catch (e) { return s; }
    const get = function (k) { return (params.get(k) || "").trim(); };
    s.q = get("q").slice(0, 200);
    if (find(GROUPS, get("group").toLowerCase())) s.group = get("group").toLowerCase();
    if (find(KINDS, get("kind").toLowerCase())) s.kind = get("kind").toLowerCase();
    const topic = get("topic");
    if (topic) s.topic = TOPIC_BY_SLUG.get(slug(topic)) || "";
    const module = parseInt(get("module"), 10);
    if (module >= 1 && module <= Math.max(20, MODULES.length)) s.module = module;
    const from = parseInt(get("from"), 10), to = parseInt(get("to"), 10);
    if (from > FIRST && from <= LAST) s.from = from;
    if (to >= FIRST && to < LAST) s.to = to;
    if (s.from && s.to && s.from > s.to) { const t = s.from; s.from = s.to; s.to = t; }
    if (find(TYPES, get("type").toLowerCase())) s.type = get("type").toLowerCase();
    s.versions = get("versions") === "1";
    if (SORTS.indexOf(get("sort")) >= 0) s.sort = get("sort");
    if (BY_ID.has(get("paper"))) s.paper = get("paper");
    return s;
  }
  function address(s) {
    const parts = [];
    const add = function (k, v) { parts.push(k + "=" + encodeURIComponent(v).replace(/%20/g, "+")); };
    if (s.paper) add("paper", s.paper);
    if (s.topic) add("topic", slug(s.topic));
    if (s.group) add("group", s.group);
    if (s.kind) add("kind", s.kind);
    if (s.q.trim()) add("q", s.q.trim());
    if (s.module) add("module", s.module);
    if (s.from) add("from", s.from);
    if (s.to) add("to", s.to);
    if (s.type !== DEFAULTS.type) add("type", s.type);
    if (s.versions) add("versions", 1);
    if (s.sort !== DEFAULTS.sort) add("sort", s.sort);
    return parts.join("&");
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
    // While someone types, the address is written a moment later (browsers limit how often it may change).
    if (soon) write(); else writeTimer = setTimeout(write, 250);
  }

  // ---------------------------------------------------------------- filtering and sorting
  function markHits(q) {
    // Every word must be found: as typed without accents ("muller"), in the German spelling of what
    // was typed ("müller" -> "mueller"), or among the author names with "ue" read as "u", so that
    // "muller" also finds a "Mueller". A typed "ue" is read as "u" only for a whole name ("joerg"
    // finds a "Jorg"), and in names only: in other text "true" would find "structure".
    const tokens = tidy(q).split(" ").filter(Boolean).map(function (t) { return [fold(t), german(t), " " + collapse(fold(t)) + " "]; });
    PAPERS.forEach(function (p) {
      p._hit = tokens.every(function (t) {
        return p._hay.indexOf(t[0]) >= 0 || (t[1] !== t[0] && p._hay.indexOf(t[1]) >= 0) || p._names.indexOf(t[0]) >= 0 || p._names.indexOf(t[2]) >= 0;
      });
    });
  }
  // Does the paper pass every filter of s? "skip" names one filter to leave out (for the counts on the chips).
  function pass(p, s, skip) {
    if (skip !== "type" && !find(TYPES, s.type).test(p)) return false;
    if (skip !== "versions" && !s.versions && p.version_of) return false;
    if (skip !== "group" && s.group && !find(GROUPS, s.group).test(p)) return false;
    if (skip !== "kind" && s.kind && p.relevance !== s.kind) return false;
    if (skip !== "topic" && s.topic && p.topics.indexOf(s.topic) < 0) return false;
    if (skip !== "module" && s.module && p.modules.indexOf(s.module) < 0) return false;
    if (skip !== "years" && ((s.from && p.year < s.from) || (s.to && p.year > s.to))) return false;
    if (skip !== "q" && !p._hit) return false;
    return true;
  }
  const byTitle = function (a, b) { return a._title < b._title ? -1 : a._title > b._title ? 1 : 0; };
  const ORDER = {
    newest: function (a, b) { return b.year - a.year || b.cited_by - a.cited_by || byTitle(a, b); },
    cited: function (a, b) { return b.cited_by - a.cited_by || b.year - a.year || byTitle(a, b); },
    title: function (a, b) { return byTitle(a, b) || b.year - a.year; },
  };
  function select(s) {
    if (s.paper) return [BY_ID.get(s.paper)];
    return PAPERS.filter(function (p) { return pass(p, s); }).sort(ORDER[s.sort]);
  }
  function count(s, skip) { let n = 0; PAPERS.forEach(function (p) { if (pass(p, s, skip)) n++; }); return n; }
  // How many entries another view would show (its search text may differ from the one on the page).
  function countFor(s) {
    if (s.q !== state.q) markHits(s.q);
    const n = count(s);
    if (s.q !== state.q) markHits(state.q);
    return n;
  }

  // ---------------------------------------------------------------- small helpers for the page
  function el(tag, attrs, children) {
    const node = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      if (attrs[k] === false || attrs[k] == null) return;
      if (k === "class") node.className = attrs[k]; else node.setAttribute(k, attrs[k] === true ? "" : attrs[k]);
    });
    (children || []).forEach(function (c) { if (c != null && c !== false) node.append(c); });
    return node;
  }
  const NS = "http://www.w3.org/2000/svg";
  function svg(tag, attrs, children) {
    const node = document.createElementNS(NS, tag);
    Object.keys(attrs || {}).forEach(function (k) { node.setAttribute(k, attrs[k]); });
    (children || []).forEach(function (c) { node.append(c); });
    return node;
  }
  // A title as the page shows it: text, with the few tags the publishers put in (italics, sub- and superscript).
  function rich(node, text) {
    const stack = [node];
    const names = { i: "i", em: "i", b: "b", sub: "sub", inf: "sub", sup: "sup" };
    let last = 0, m;
    TAG.lastIndex = 0;
    while ((m = TAG.exec(text))) {
      if (m.index > last) stack[stack.length - 1].append(text.slice(last, m.index));
      last = TAG.lastIndex;
      if (!m[1]) { const child = document.createElement(names[m[2].toLowerCase()]); stack[stack.length - 1].append(child); stack.push(child); }
      else if (stack.length > 1) stack.pop();
    }
    if (last < text.length) stack[stack.length - 1].append(text.slice(last));
    return node;
  }
  const $ = function (id) { return document.getElementById(id); };
  const plural = function (n, one, many) { return n + " " + (n === 1 ? one : many); };
  const moduleOf = function (n) { return MODULES[n - 1] || null; };
  const moduleName = function (n) { const m = moduleOf(n); return "module " + n + (m ? ": " + m.title : ""); };
  const doiUrl = function (p) { return "https://doi.org/" + encodeURI(p.doi).replace(/[#?]/g, encodeURIComponent); };
  function groupTags(p) {
    const tags = [];
    if (p.group === "RPTU" || p.group === "both") tags.push(el("span", { class: "tag" }, [el("i", { class: "g-rptu" }), "von Freymann group"]));
    if (p.group === "KIT" || p.group === "both") tags.push(el("span", { class: "tag" }, [el("i", { class: "g-kit" }), "Wegener group, KIT"]));
    return tags;
  }
  const typeName = function (p) { return TYPE_NAMES[p.type] || String(p.type || "").replace(/-/g, " "); };

  // ---------------------------------------------------------------- a reference and a BibTeX entry
  // Both are put together from the fields of the entry and from nothing else.
  function reference(p) {
    const authors = p.authors || [];
    const names = authors.length > 1 ? authors.slice(0, -1).join(", ") + " and " + authors[authors.length - 1] : authors.join("");
    const journal = p.type === "article" || p.type === "review" || !TYPE_NAMES[p.type];
    let where = "";
    if (p.venue) {
      where = (journal ? "" : p.type === "preprint" ? "Preprint, " : p.type === "dissertation" ? "Dissertation, " : "In: ") + p.venue;
      if (p.volume) where += " " + p.volume + (p.issue ? "(" + p.issue + ")" : "");
      if (p.pages) where += ", " + String(p.pages).replace(/^(\w+)-(\w+)$/, "$1–$2");
    } else if (!journal) where = typeName(p);
    let title = plain(p.title).trim();
    if (where) where += " (" + p.year + ")."; else title += " (" + p.year + ")"; // nothing known but the year: it follows the title
    const parts = [names ? names + "." : "", title + (/[.?!]$/.test(title) ? "" : "."), where];
    if (p.doi) parts.push("https://doi.org/" + p.doi);
    else if (p.arxiv) parts.push("arXiv:" + p.arxiv);
    else if (p.open_access) parts.push(p.open_access);
    return parts.filter(Boolean).join(" ");
  }

  // LaTeX: the characters with a meaning of their own are escaped, typographic characters and
  // accented letters are written the LaTeX way, so that the entry also works with an old BibTeX.
  const TEX = {
    "\\": "\\textbackslash{}", "{": "\\{", "}": "\\}", "&": "\\&", "%": "\\%", "$": "\\$", "#": "\\#", "_": "\\_",
    "~": "\\textasciitilde{}", "^": "\\textasciicircum{}", "<": "\\textless{}", ">": "\\textgreater{}",
    "\u2010": "-", "\u2011": "-", "\u2012": "--", "\u2013": "--", "\u2014": "---", "\u2212": "$-$",
    "\u2009": "\\,", "\u202f": "\\,", "\u00a0": "~", "\u2018": "`", "\u2019": "'", "\u201c": "``", "\u201d": "''",
    "ß": "{\\ss}", "ø": "{\\o}", "Ø": "{\\O}", "æ": "{\\ae}", "Æ": "{\\AE}", "œ": "{\\oe}", "Œ": "{\\OE}", "ł": "{\\l}", "Ł": "{\\L}", "ı": "{\\i}",
    "µ": "$\\mu$", "μ": "$\\mu$", "λ": "$\\lambda$", "π": "$\\pi$", "α": "$\\alpha$", "β": "$\\beta$", "γ": "$\\gamma$", "δ": "$\\delta$",
    "ε": "$\\epsilon$", "θ": "$\\theta$", "σ": "$\\sigma$", "τ": "$\\tau$", "φ": "$\\phi$", "χ": "$\\chi$", "ω": "$\\omega$",
    "Δ": "$\\Delta$", "Ω": "$\\Omega$", "×": "$\\times$", "±": "$\\pm$", "°": "$^\\circ$", "²": "$^2$", "³": "$^3$",
    "®": "\\textregistered{}", "™": "\\texttrademark{}", "©": "\\textcopyright{}",
  };
  const ACCENTS = { "\u0300": "`", "\u0301": "'", "\u0302": "^", "\u0303": "~", "\u0304": "=", "\u0306": "u", "\u0307": ".",
    "\u0308": '"', "\u030a": "r", "\u030b": "H", "\u030c": "v", "\u0327": "c", "\u0328": "k" };
  function tex(text) {
    let out = "";
    for (const ch of String(text).normalize("NFC")) {
      if (Object.prototype.hasOwnProperty.call(TEX, ch)) { out += TEX[ch]; continue; }
      if (ch.charCodeAt(0) < 128) { out += ch; continue; }
      const parts = ch.normalize("NFD");
      if (parts.length === 2 && /[A-Za-z]/.test(parts[0]) && ACCENTS[parts[1]]) {
        const accent = ACCENTS[parts[1]];
        out += /[a-zA-Z]/.test(accent) ? "{\\" + accent + "{" + parts[0] + "}}" : "{\\" + accent + parts[0] + "}";
      } else out += ch; // anything else stays as it is: the file is UTF-8
    }
    return out;
  }
  function texTitle(text) {
    const open = { i: "\\textit{", em: "\\textit{", b: "\\textbf{", sub: "$_{", inf: "$_{", sup: "$^{" };
    const stack = [];
    let out = "", last = 0, m;
    TAG.lastIndex = 0;
    while ((m = TAG.exec(text))) {
      out += tex(text.slice(last, m.index));
      last = TAG.lastIndex;
      const name = m[2].toLowerCase();
      if (!m[1]) { out += open[name]; stack.push(name); }
      else if (stack.length) { const was = stack.pop(); out += /^(sub|inf|sup)$/.test(was) ? "}$" : "}"; }
    }
    out += tex(text.slice(last));
    while (stack.length) { const was = stack.pop(); out += /^(sub|inf|sup)$/.test(was) ? "}$" : "}"; }
    return out;
  }
  const STOP = new Set(["with", "from", "into", "that", "this", "their", "using", "based", "towards", "toward", "about", "over", "under", "between", "through", "without", "what", "when", "where", "does"]);
  const KEYS = new Map();
  (function () {
    const used = new Map();
    PAPERS.forEach(function (p) {
      const first = ((p.authors || [])[0] || "anonymous").trim().split(/\s+/).pop();
      const name = fold(first).replace(/[^a-z]/g, "") || "anonymous";
      const word = (fold(plain(p.title)).match(/[a-z]{4,}/g) || []).find(function (w) { return !STOP.has(w); }) || "";
      const base = name + p.year + word;
      const n = used.get(base) || 0;
      used.set(base, n + 1);
      KEYS.set(p.id, n ? base + String.fromCharCode(97 + n) : base); // a second one becomes ...b
    });
  })();
  function bibtex(p) {
    const venue = p.venue ? tex(p.venue) : "";
    const fields = [];
    const add = function (k, v) { if (v !== null && v !== undefined && String(v) !== "") fields.push("  " + k + " = {" + v + "}"); };
    let kind = "misc";
    add("author", (p.authors || []).map(tex).join(" and "));
    add("title", "{" + texTitle(String(p.title || "")) + "}");
    if ((p.type === "article" || p.type === "review") && venue) { kind = "article"; add("journal", venue); }
    else if ((p.type === "conference-paper" || p.type === "conference-abstract") && venue) { kind = "inproceedings"; add("booktitle", venue); }
    else if (p.type === "book-chapter" && venue) { kind = "incollection"; add("booktitle", venue); }
    else {
      add("howpublished", venue);
      if (p.type === "preprint" || p.type === "dissertation") add("note", TYPE_NAMES[p.type]);
    }
    add("year", p.year);
    add("volume", p.volume ? tex(p.volume) : "");
    add("number", p.issue ? tex(p.issue) : "");
    add("pages", p.pages ? tex(String(p.pages).replace(/^(\w+)-(\w+)$/, "$1--$2")) : "");
    // A DOI and an address are written as they are (LaTeX reads them verbatim); braces would break the entry.
    const raw = function (v) { return String(v).replace(/[{}]/g, encodeURIComponent); };
    add("doi", p.doi ? raw(p.doi) : "");
    add("url", p.doi ? "https://doi.org/" + raw(p.doi) : p.open_access ? raw(p.open_access) : "");
    if (p.arxiv) { add("eprint", raw(p.arxiv)); add("archiveprefix", "arXiv"); }
    return "@" + kind + "{" + KEYS.get(p.id) + ",\n" + fields.join(",\n") + "\n}\n";
  }
  function copy(text, button, said, box) {
    const done = function (ok) {
      if (ok) {
        said.textContent = "copied";
        clearTimeout(said._t);
        said._t = setTimeout(function () { said.textContent = ""; }, 2200);
        return;
      }
      // No clipboard (an old browser, or it said no): show the text so that it can be copied by hand.
      let area = box.querySelector("textarea");
      if (!area) { area = el("textarea", { readonly: true, rows: "7", "aria-label": "Text to copy" }); box.append(area); }
      area.value = text;
      area.focus();
      area.select();
      said.textContent = "select and copy the text below";
    };
    const old = function () {
      const area = el("textarea", { style: "position:fixed;left:-999px;top:0" });
      area.value = text;
      document.body.append(area);
      area.select();
      let ok = false;
      try { ok = document.execCommand("copy"); } catch (e) { ok = false; }
      area.remove();
      button.focus();
      done(ok);
    };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(function () { done(true); }, old);
    else old();
  }

  // ---------------------------------------------------------------- one entry of the list
  const nodes = new Map();
  function entry(p) {
    if (nodes.has(p.id)) return nodes.get(p.id);
    const li = el("li", { class: "paper", id: "paper-" + p.id });

    const tags = el("p", { class: "tags" }, groupTags(p));
    tags.append(el("span", { class: "tag" }, [typeName(p)]));
    const kind = find(KINDS, p.relevance);
    if (kind) tags.append(el("span", { class: "tag" }, [kind.label]));
    if (p.open_access) tags.append(el("a", { class: "tag", href: p.open_access, rel: "noopener" }, ["open access"]));
    if (p.arxiv) tags.append(el("a", { class: "tag", href: "https://arxiv.org/abs/" + encodeURI(p.arxiv), rel: "noopener" }, ["arXiv " + p.arxiv]));
    li.append(tags);

    const title = rich(p.doi ? el("a", { href: doiUrl(p), rel: "noopener" }) : el("span"), String(p.title || "(no title)"));
    li.append(el("h3", {}, [title]));

    const authors = p.authors || [];
    const line = el("p", { class: "authors" });
    if (authors.length > 7) {
      const rest = el("span", { hidden: true }, [", " + authors.slice(6).join(", ")]);
      const more = el("button", { type: "button", class: "lib-link", "aria-expanded": "false" }, ["and " + (authors.length - 6) + " more"]);
      more.addEventListener("click", function () {
        const open = rest.hidden;
        rest.hidden = !open;
        more.setAttribute("aria-expanded", String(open));
        more.textContent = open ? "show fewer" : "and " + (authors.length - 6) + " more";
      });
      line.append(authors.slice(0, 6).join(", "), rest, " ", more);
    } else line.append(authors.join(", ") || "No author given");
    li.append(line);

    const venue = el("p", { class: "venue" });
    if (p.venue) venue.append(el("i", {}, [p.venue]));
    if (p.venue && p.volume) venue.append(" ", el("b", {}, [String(p.volume)]), p.issue ? "(" + p.issue + ")" : "");
    if (p.venue && p.pages) venue.append(", " + String(p.pages).replace(/^(\w+)-(\w+)$/, "$1–$2"));
    venue.append((p.venue ? " " : "") + "(" + p.year + ")");
    li.append(venue);

    if (p.summary) li.append(el("p", { class: "summary" }, [p.summary]));
    if (p.basis === "title") li.append(el("p", { class: "title-only" }, ["Summarised from the title only: there was no abstract to read, so this entry says less than the others."]));
    if (p.basis === "full text") li.append(el("p", { class: "title-only" }, ["Summarised from the full text, not from an abstract."]));
    if (p.learn) li.append(el("p", { class: "learn" }, [p.learn]));
    if (p.structure && (p.structure.name || p.structure.what)) {
      const s = p.structure;
      li.append(el("div", { class: "structure" }, [
        el("span", { class: "k" }, ["Structure"]),
        s.name ? el("b", {}, [s.name]) : null,
        s.what ? el("p", {}, [s.what]) : null,
        s.dimensions ? el("p", { class: "dim" }, [s.dimensions]) : null,
      ]));
    }
    if (p.numbers && p.numbers.length) {
      li.append(el("div", { class: "numbers" }, [
        el("span", { class: "k" }, ["Figures the abstract states"]),
        el("ul", {}, p.numbers.map(function (n) { return el("li", {}, [el("b", {}, [String(n.value)]), n.what || ""]); })),
      ]));
    }

    const supports = el("p", { class: "supports" });
    if (p.modules && p.modules.length) {
      supports.append(el("span", { class: "k" }, ["Supports the course " + (p.modules.length === 1 ? "module" : "modules")]));
      p.modules.slice().sort(function (a, b) { return a - b; }).forEach(function (n) {
        const m = moduleOf(n);
        supports.append(m ? el("a", { href: m.url }, [m.label + " · " + m.title]) : el("span", {}, ["Module " + n]), " ");
      });
    }
    if (supports.childNodes.length) li.append(supports);

    const meta = el("p", { class: "meta" });
    if (p.cited_by != null) meta.append("Cited " + (p.cited_by === 1 ? "once" : p.cited_by + " times") + " (" + CITED_AS_OF + ")");
    if (p.topics && p.topics.length) {
      meta.append((p.cited_by != null ? " · " : "") + "Topics: ");
      p.topics.forEach(function (t, i) {
        const b = el("button", { type: "button", class: "lib-link" }, [t]);
        b.addEventListener("click", function () { change({ topic: t, paper: "" }, { jump: true }); });
        meta.append(b, i < p.topics.length - 1 ? ", " : "");
      });
    }
    if (p.checked === "crossref") meta.append(" · ", el("span", { class: "ok" }, ["DOI and title confirmed at Crossref"]));
    li.append(meta);
    if (p.checked !== "crossref") {
      li.append(el("p", { class: "warn" }, [p.checked === "openalex only"
        ? "Not checked against Crossref: OpenAlex lists this entry without a DOI, so its details rest on OpenAlex alone."
        : p.checked === "title page" ? "Not checked against Crossref: this work has no DOI. Its details come from its own title page."
        : "The DOI was not confirmed at Crossref, so the details of this entry rest on OpenAlex alone."]));
    }
    const main = p.version_of && BY_ID.get(p.version_of);
    if (main) {
      li.append(el("p", { class: "meta" }, ["A version of an entry in this list: ",
        rich(el("a", { href: "#paper=" + main.id }), plain(main.title) + " (" + (main.venue ? main.venue + ", " : "") + main.year + ")")]));
    }
    (VERSIONS.get(p.id) || []).forEach(function (v) {
      li.append(el("p", { class: "meta" }, ["Also in this list as a " + typeName(v).toLowerCase() + ": ",
        el("a", { href: "#paper=" + v.id }, [(v.venue ? v.venue + ", " : "") + v.year])]));
    });

    const said = el("span", { class: "said", role: "status" });
    const ref = el("button", { type: "button" }, ["Copy reference"]);
    const bib = el("button", { type: "button" }, ["Copy BibTeX"]);
    const actions = el("div", { class: "actions-box" }, [el("p", { class: "actions" }, [ref, bib, said])]);
    ref.addEventListener("click", function () { copy(reference(p), ref, said, actions); });
    bib.addEventListener("click", function () { copy(bibtex(p), bib, said, actions); });
    li.append(actions);

    nodes.set(p.id, li);
    return li;
  }

  // ---------------------------------------------------------------- the list, a part at a time
  const list = $("list"), end = $("end"), countLine = $("count"), active = $("active");
  let results = [], shown = 0;
  const watcher = "IntersectionObserver" in window ? new IntersectionObserver(function (entries) {
    if (entries.some(function (e) { return e.isIntersecting; })) more(false);
  }, { rootMargin: "900px 0px" }) : null;

  function more(byHand) {
    if (shown >= results.length) return;
    const from = shown, part = document.createDocumentFragment();
    results.slice(shown, shown + CHUNK).forEach(function (p) { part.append(entry(p)); });
    shown = Math.min(results.length, shown + CHUNK);
    list.append(part);
    tail();
    if (byHand) { const link = list.children[from] && list.children[from].querySelector("h3 a, button"); if (link) link.focus(); }
  }
  function tail() {
    end.textContent = "";
    if (watcher) watcher.disconnect();
    if (!results.length) return;
    if (shown < results.length) {
      const button = el("button", { type: "button" }, ["Show " + Math.min(CHUNK, results.length - shown) + " more"]);
      button.addEventListener("click", function () { more(true); });
      end.append(el("p", {}, [shown + " of " + plural(results.length, "entry", "entries") + " shown. ", button]));
      if (watcher) watcher.observe(end);
      return;
    }
    const hidden = state.paper || state.versions ? 0 : count(state, "versions") - results.length;
    const line = el("p", {}, [results.length > 3 ? "End of the list: " + plural(results.length, "entry", "entries") + "." : ""]);
    if (hidden) {
      const show = el("button", { type: "button", class: "lib-link" }, ["Show " + (hidden === 1 ? "it" : "them")]);
      show.addEventListener("click", function () { change({ versions: true }); });
      line.append(" " + (hidden === 1 ? "One other version of a listed paper is" : hidden + " other versions of listed papers are") + " hidden. ", show);
    }
    if (line.textContent) end.append(line);
  }

  // What to say when nothing matches: which single filter to give up, and how many entries that brings.
  function widen() {
    const options = [];
    const offer = function (text, patch) {
      const n = countFor(Object.assign({}, state, patch));
      if (n > 0) options.push({ text: text, patch: patch, n: n });
    };
    const q = state.q.trim();
    if (q) {
      const words = q.split(/\s+/);
      if (words.length > 1) words.forEach(function (w) {
        offer("Search without the word “" + w + "”", { q: words.filter(function (x) { return x !== w; }).join(" ") });
      });
      offer("Drop the search text", { q: "" });
    }
    if (state.topic) offer("Any topic instead of “" + state.topic + "”", { topic: "" });
    if (state.group) offer("Both groups", { group: "" });
    if (state.kind) offer("Any kind of paper, not only “" + find(KINDS, state.kind).label + "”", { kind: "" });
    if (state.module) offer("Not only the papers behind " + moduleName(state.module), { module: 0 });
    if (state.from || state.to) offer("All years, " + FIRST + " to " + LAST, { from: 0, to: 0 });
    if (state.type !== "all") offer("Every type of publication, conference papers and preprints too", { type: "all" });
    if (!state.versions) offer("Also the other versions of listed papers", { versions: true });
    const box = el("div", { class: "lib-empty" }, [
      el("h3", {}, ["No entry matches all of this."]),
      el("p", {}, [options.length ? "Giving up one thing brings entries back:" : "No single filter is the cause. Start again with everything:"]),
    ]);
    const ul = el("ul");
    options.forEach(function (o) {
      const b = el("button", { type: "button" }, [o.text + " (" + plural(o.n, "entry", "entries") + ")"]);
      b.addEventListener("click", function () { change(o.patch); });
      ul.append(el("li", {}, [b]));
    });
    const reset = el("button", { type: "button" }, ["Reset all filters (" + plural(countFor(DEFAULTS), "entry", "entries") + ")"]);
    reset.addEventListener("click", function () { change(Object.assign({}, DEFAULTS)); });
    ul.append(el("li", {}, [reset]));
    box.append(ul);
    if (q) box.append(el("p", { class: "meta" }, ["The search looks at titles, authors, journals, years, summaries and structures. It ignores accents, and every word you type must be found."]));
    return box;
  }

  // ---------------------------------------------------------------- the controls
  const controls = { q: $("q"), sort: $("sort"), module: $("f-module"), from: $("f-from"), to: $("f-to"), type: $("f-type"), versions: $("f-versions") };
  const chipSets = {};
  function chips(holder, name, options, allLabel) {
    const set = { inputs: new Map(), counts: new Map(), labels: new Map() };
    [{ key: "", label: allLabel }].concat(options).forEach(function (o) {
      const input = el("input", { type: "radio", name: "lib-" + name, value: o.key });
      const n = el("span", { class: "n" });
      const label = el("label", { class: "chip" }, [input, el("span", { class: "body" }, [o.label, n])]);
      let wasOn = false; // a second click on the chosen chip lets go of it
      label.addEventListener("pointerdown", function () { wasOn = input.checked; });
      input.addEventListener("click", function (e) {
        if (wasOn && o.key && e.detail > 0) { wasOn = false; const patch = {}; patch[name] = ""; change(patch); return; }
        wasOn = false;
      });
      input.addEventListener("change", function () { if (input.checked) { const patch = {}; patch[name] = o.key; change(patch); } });
      set.inputs.set(o.key, input); set.counts.set(o.key, n); set.labels.set(o.key, label);
      holder.append(label);
    });
    chipSets[name] = set;
  }
  chips($("f-group"), "group", GROUPS, "all");
  chips($("f-kind"), "kind", KINDS, "all");
  chips($("f-topic"), "topic", TOPICS.map(function (t) { return { key: t, label: t }; }), "all topics");

  controls.module.append(el("option", { value: "0" }, ["Any module"]));
  const moduleNumbers = Array.from(new Set(PAPERS.reduce(function (all, p) { return all.concat(p.modules || []); }, []))).sort(function (a, b) { return a - b; });
  moduleNumbers.forEach(function (n) { controls.module.append(el("option", { value: String(n) }, ["Module " + n])); });
  for (let y = FIRST; y <= LAST; y++) {
    controls.from.append(el("option", { value: String(y) }, [String(y)]));
    controls.to.append(el("option", { value: String(y) }, [String(y)]));
  }
  TYPES.forEach(function (t) { controls.type.append(el("option", { value: t.key }, [t.label])); });
  $("versions-n").textContent = String(PAPERS.filter(function (p) { return p.version_of; }).length);

  let typing = false;
  controls.q.addEventListener("input", function () { typing = true; change({ q: controls.q.value }); typing = false; });
  controls.sort.addEventListener("change", function () { change({ sort: controls.sort.value }); });
  controls.module.addEventListener("change", function () { change({ module: Number(controls.module.value) }); });
  controls.type.addEventListener("change", function () { change({ type: controls.type.value }); });
  controls.versions.addEventListener("change", function () { change({ versions: controls.versions.checked }); });
  controls.from.addEventListener("change", function () {
    const from = Number(controls.from.value), to = state.to || LAST;
    change({ from: from > FIRST ? from : 0, to: from > to ? (from < LAST ? from : 0) : state.to });
  });
  controls.to.addEventListener("change", function () {
    const to = Number(controls.to.value), from = state.from || FIRST;
    change({ to: to < LAST ? to : 0, from: to < from ? (to > FIRST ? to : 0) : state.from });
  });
  $("reset").addEventListener("click", function () { change(Object.assign({}, DEFAULTS)); });
  const toggle = $("filters-toggle"), panel = $("filters");
  toggle.addEventListener("click", function () {
    const open = !panel.hasAttribute("data-open");
    panel.toggleAttribute("data-open", open);
    toggle.setAttribute("aria-expanded", String(open));
  });

  function syncControls() {
    if (controls.q.value !== state.q) controls.q.value = state.q;
    controls.sort.value = state.sort;
    controls.module.value = String(state.module);
    controls.from.value = String(state.from || FIRST);
    controls.to.value = String(state.to || LAST);
    controls.type.value = state.type;
    controls.versions.checked = state.versions;
    ["group", "kind", "topic"].forEach(function (name) {
      const input = chipSets[name].inputs.get(state[name]);
      if (input) input.checked = true;
    });
  }
  // The numbers on the chips and in the menus: what each choice would give with the other filters as they are.
  function syncCounts() {
    const tally = function (name, has) {
      const set = chipSets[name], counts = new Map();
      let all = 0;
      PAPERS.forEach(function (p) {
        if (!pass(p, state, name)) return;
        all++;
        has(p).forEach(function (k) { counts.set(k, (counts.get(k) || 0) + 1); });
      });
      set.counts.forEach(function (node, key) {
        const n = key ? counts.get(key) || 0 : all;
        node.textContent = String(n);
        set.labels.get(key).classList.toggle("zero", n === 0);
      });
    };
    tally("group", function (p) { return GROUPS.filter(function (g) { return g.test(p); }).map(function (g) { return g.key; }); });
    tally("kind", function (p) { return [p.relevance]; });
    tally("topic", function (p) { return p.topics || []; });
    const perModule = new Map();
    let anyModule = 0;
    const perType = TYPES.map(function () { return 0; });
    PAPERS.forEach(function (p) {
      if (pass(p, state, "module")) { anyModule++; (p.modules || []).forEach(function (n) { perModule.set(n, (perModule.get(n) || 0) + 1); }); }
      if (pass(p, state, "type")) TYPES.forEach(function (t, i) { if (t.test(p)) perType[i]++; });
    });
    Array.from(controls.module.options).forEach(function (o) {
      const n = Number(o.value), m = moduleOf(n);
      o.textContent = n ? "Module " + n + (m ? ": " + m.title : "") + " (" + (perModule.get(n) || 0) + ")" : "Any module (" + anyModule + ")";
    });
    Array.from(controls.type.options).forEach(function (o, i) { o.textContent = TYPES[i].label + " (" + perType[i] + ")"; });
  }
  function syncActive() {
    active.textContent = "";
    const chip = function (text, patch, name) {
      const b = el("button", { type: "button", "aria-label": "Remove the filter: " + (name || text) }, [text]);
      b.addEventListener("click", function () { change(patch); });
      active.append(b);
    };
    if (state.paper) {
      chip("one entry only", { paper: "" });
      toggle.textContent = "Filters";
      return;
    }
    if (state.q.trim()) chip("“" + state.q.trim() + "”", { q: "" }, "search text " + state.q.trim());
    if (state.group) chip(find(GROUPS, state.group).label, { group: "" });
    if (state.kind) chip(find(KINDS, state.kind).label, { kind: "" });
    if (state.topic) chip(state.topic, { topic: "" }, "topic " + state.topic);
    if (state.module) chip("behind " + moduleName(state.module), { module: 0 });
    if (state.from || state.to) chip((state.from || FIRST) === (state.to || LAST) ? String(state.from) : (state.from || FIRST) + " to " + (state.to || LAST), { from: 0, to: 0 }, "years");
    if (state.type !== "all") chip(find(TYPES, state.type).label.toLowerCase() + " only", { type: "all" }, "type of publication");
    if (state.versions) chip("with other versions", { versions: false });
    if (address(state)) {
      const all = el("button", { type: "button", class: "all" }, ["reset"]);
      all.addEventListener("click", function () { change(Object.assign({}, DEFAULTS)); });
      active.append(all);
    }
    // The button that opens the filters on a phone says how many of them are set.
    const n = [state.group, state.kind, state.topic, state.module, state.from || state.to, state.type !== DEFAULTS.type, state.versions].filter(Boolean).length;
    toggle.textContent = n > 0 ? "Filters · " + n : "Filters";
  }

  // ---------------------------------------------------------------- change the view
  const browse = $("papers"), bar = $("bar");
  const header = document.querySelector("header.site");
  const underBar = function () { return (header ? header.offsetHeight : 0) + bar.offsetHeight; };
  function toList() { // bring the first entry right under the bar, never with a glide
    window.scrollTo(0, Math.max(0, list.getBoundingClientRect().top + window.scrollY - underBar() - 10));
  }
  function render(options) {
    markHits(state.q);
    results = select(state);
    shown = 0;
    list.textContent = "";
    const old = browse.querySelector(".lib-empty");
    if (old) old.remove();
    countLine.textContent = "";
    countLine.append(results.length + " of " + plural(PAPERS.length, "entry", "entries"));
    if (!results.length) {
      end.textContent = "";
      const help = widen();
      list.after(help);
      // The advice may be out of sight (on a phone, under the open filters): the bar leads to it.
      const lead = el("button", { type: "button", class: "lib-link" }, ["how to widen the search"]);
      lead.addEventListener("click", function () {
        window.scrollTo(0, Math.max(0, help.getBoundingClientRect().top + window.scrollY - underBar() - 10));
        const first = help.querySelector("button");
        if (first) first.focus({ preventScroll: true });
      });
      countLine.append(" · ", lead);
    }
    more(false);
    tail();
    syncControls();
    syncCounts();
    syncActive();
    // A shorter list must not leave the reader below its end: stay at the top of the list.
    if ((options && options.jump) || list.getBoundingClientRect().top < underBar() - 2) toList();
    if (options && options.focus && results.length === 1) {
      const link = list.querySelector("h3 a");
      if (link) link.focus({ preventScroll: true });
    }
  }
  function change(patch, options) {
    if (!("paper" in patch)) patch.paper = ""; // any other choice leaves the view of one entry
    Object.assign(state, patch);
    if (state.from && state.to && state.from > state.to) { const t = state.from; state.from = state.to; state.to = t; }
    render(options);
    writeAddress(!typing);
  }
  window.addEventListener("hashchange", function () {
    const next = readAddress();
    if (address(next) === address(state)) return;
    Object.assign(state, next);
    render({ jump: true, focus: Boolean(state.paper) });
  });

  // The sticky bar sits under the site header, whatever its height is (one row, or two on a phone).
  const main = document.querySelector("main.library");
  // --lib-bar is the height of the bar itself: a link that takes the keyboard focus is scrolled clear of both.
  const measure = function () {
    if (!main) return;
    if (header) main.style.setProperty("--lib-top", header.offsetHeight + "px");
    main.style.setProperty("--lib-bar", bar.offsetHeight + "px");
  };
  measure();
  if ("ResizeObserver" in window) { const ro = new ResizeObserver(measure); if (header) ro.observe(header); ro.observe(bar); }
  window.addEventListener("resize", measure);

  // ---------------------------------------------------------------- the numbers of the introduction
  const facts = {
    count: PAPERS.length, first: FIRST, last: LAST,
    rptu: PAPERS.filter(GROUPS[0].test).length, kit: PAPERS.filter(GROUPS[1].test).length, both: PAPERS.filter(GROUPS[2].test).length,
    core: PAPERS.filter(function (p) { return p.relevance === "core"; }).length,
    made: PAPERS.filter(function (p) { return p.relevance === "made-with"; }).length,
    context: PAPERS.filter(function (p) { return p.relevance === "context"; }).length,
    crossref: PAPERS.filter(function (p) { return p.checked === "crossref"; }).length,
    title: PAPERS.filter(function (p) { return p.basis === "title"; }).length, full: PAPERS.filter(function (p) { return p.basis === "full text"; }).length,
  };
  document.querySelectorAll("[data-n]").forEach(function (node) {
    if (Object.prototype.hasOwnProperty.call(facts, node.dataset.n)) node.textContent = String(facts[node.dataset.n]);
  });

  // ---------------------------------------------------------------- start here
  // The rule, as the page states it: topic "review or tutorial", about the method, journal
  // articles and reviews; the four most cited of each group.
  const START = { topic: "review or tutorial", kind: "core", type: "journal", sort: "cited" };
  const START_N = 8;
  (function () {
    const holder = $("start-list");
    // Half from the von Freymann group (alone or together with KIT), half from the Wegener group,
    // each half most cited first.
    const all = select(Object.assign({}, DEFAULTS, START));
    const picked = all.filter(function (p) { return p.group !== "KIT"; }).slice(0, START_N / 2)
      .concat(all.filter(function (p) { return p.group === "KIT"; }).slice(0, START_N / 2));
    if (!picked.length) { holder.closest("section").hidden = true; return; }
    const words = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight"];
    $("start-n").textContent = words[picked.length] || String(picked.length);
    picked.forEach(function (p) {
      const title = rich(p.doi ? el("a", { href: doiUrl(p), rel: "noopener" }) : el("span"), String(p.title));
      const first = (p.authors || [])[0] || "";
      const who = first ? first + (p.authors.length > 1 ? " and others" : "") : "";
      holder.append(el("li", {}, [
        el("p", { class: "meta" }, [[p.year, typeName(p).toLowerCase(), who].filter(Boolean).join(" · ")]),
        el("h3", {}, [title]),
        p.learn ? el("p", {}, [p.learn]) : null,
        el("p", { class: "foot" }, [
          el("span", {}, ["cited " + p.cited_by + " times"]),
          el("a", { href: "#paper=" + p.id }, ["Summary and details"]),
        ]),
      ]));
    });
    $("start-all").addEventListener("click", function () { change(Object.assign({}, DEFAULTS, START), { jump: true }); });
  })();

  // ---------------------------------------------------------------- overview: entries per year, by group
  (function () {
    const plot = $("years-plot"), readout = $("years-readout"), table = $("years-table");
    const years = [];
    for (let y = FIRST; y <= LAST; y++) years.push({ year: y, rptu: 0, both: 0, kit: 0, all: 0 });
    PAPERS.forEach(function (p) {
      const row = years[p.year - FIRST];
      if (!row) return;
      row[p.group === "RPTU" ? "rptu" : p.group === "both" ? "both" : "kit"]++;
      row.all++;
    });
    const top = Math.max.apply(null, years.map(function (r) { return r.all; }));
    const step = top > 40 ? 20 : top > 16 ? 10 : 5;
    const yMax = Math.ceil(top / step) * step;
    const SERIES = ["rptu", "both", "kit"]; // from the baseline up
    let chosen = -1, columns = [];

    table.append(el("thead", {}, [el("tr", {}, ["Year", "von Freymann group", "both groups", "Wegener group, KIT", "all"].map(function (h) { return el("th", { scope: "col" }, [h]); }))]));
    table.append(el("tbody", {}, years.map(function (r) {
      return el("tr", {}, [el("td", {}, [String(r.year)])].concat([r.rptu, r.both, r.kit, r.all].map(function (v) { return el("td", {}, [String(v)]); })));
    })));

    function draw() {
      const W = Math.max(240, Math.round(plot.clientWidth || 480)), H = 210;
      const left = 26, right = 4, topPad = 8, bottom = 22;
      const innerW = W - left - right, innerH = H - topPad - bottom;
      const band = innerW / years.length, barW = Math.max(4, Math.min(24, band - 4));
      const y = function (v) { return topPad + innerH - (v / yMax) * innerH; };
      const root = svg("svg", { viewBox: "0 0 " + W + " " + H, width: W, height: H, "aria-hidden": "true", focusable: "false" });
      for (let v = 0; v <= yMax; v += step) {
        root.append(svg("line", { class: v ? "grid" : "base", x1: left, x2: W - right, y1: y(v) + 0.5, y2: y(v) + 0.5 }));
        root.append(svg("text", { x: left - 6, y: y(v) + 4, "text-anchor": "end" }, [String(v)]));
      }
      const every = [1, 2, 5, 10].find(function (s) { return s * band >= 38; }) || 10;
      columns = years.map(function (r, i) {
        const x = left + i * band, g = svg("g", { class: "col" + (i === chosen ? " on" : "") });
        g.append(svg("rect", { class: "col-bg", x: x, y: topPad - 4, width: band, height: innerH + 4 }));
        let base = 0;
        const live = SERIES.filter(function (s) { return r[s] > 0; });
        live.forEach(function (s, k) {
          const y0 = y(base), y1 = y(base + r[s]);
          base += r[s];
          const bx = x + (band - barW) / 2, gap = k < live.length - 1 ? 2 : 0; // 2 px of page between two segments
          const h = Math.max(1, y0 - y1 - gap), topY = y0 - h;
          if (k === live.length - 1) {
            const rad = Math.min(4, barW / 2, h); // the free end of a bar is rounded, the baseline end is square
            g.append(svg("path", { class: "s-" + s, d: "M" + bx + "," + y0 + "V" + (topY + rad) + "Q" + bx + "," + topY + " " + (bx + rad) + "," + topY +
              "H" + (bx + barW - rad) + "Q" + (bx + barW) + "," + topY + " " + (bx + barW) + "," + (topY + rad) + "V" + y0 + "Z" }));
          } else g.append(svg("rect", { class: "s-" + s, x: bx, y: topY, width: barW, height: h }));
        });
        if (r.year % every === 0) root.append(svg("text", { x: x + band / 2, y: H - 6, "text-anchor": "middle" }, [String(r.year)]));
        root.append(g);
        return g;
      });
      plot.textContent = "";
      plot.append(root);
      plot._geometry = { left: left, band: band, width: W };
    }
    function choose(i) {
      i = Math.max(0, Math.min(years.length - 1, i));
      if (i === chosen) return;
      if (columns[chosen]) columns[chosen].classList.remove("on");
      chosen = i;
      if (columns[chosen]) columns[chosen].classList.add("on");
      const r = years[i];
      readout.textContent = "";
      const show = el("button", { type: "button", class: "lib-link" }, ["Show " + r.year + " in the list"]);
      show.addEventListener("click", function () { showYear(r.year); });
      readout.append(el("b", {}, [String(r.year)]), ": " + plural(r.all, "entry", "entries") + (r.all ? " (" + [
        r.rptu ? r.rptu + " von Freymann group" : "", r.both ? r.both + " both groups" : "", r.kit ? r.kit + " Wegener group" : "",
      ].filter(Boolean).join(", ") + "). " : ". "), r.all ? show : "");
    }
    // The bar counts every entry of that year, so the list is opened with every type and version too.
    function showYear(year) {
      change(Object.assign({}, DEFAULTS, { from: year > FIRST ? year : 0, to: year < LAST ? year : 0, type: "all", versions: true }), { jump: true });
    }
    function at(event) {
      const g = plot._geometry, box = plot.getBoundingClientRect();
      return Math.floor(((event.clientX - box.left) * (g.width / box.width) - g.left) / g.band);
    }
    plot.addEventListener("pointermove", function (e) { choose(at(e)); });
    plot.addEventListener("pointerdown", function (e) { choose(at(e)); });
    plot.addEventListener("keydown", function (e) {
      const to = { ArrowLeft: chosen - 1, ArrowRight: chosen < 0 ? years.length - 1 : chosen + 1, Home: 0, End: years.length - 1 }[e.key];
      if (to !== undefined) { e.preventDefault(); choose(to); }
      else if ((e.key === "Enter" || e.key === " ") && chosen >= 0) { e.preventDefault(); showYear(years[chosen].year); }
    });
    draw();
    if ("ResizeObserver" in window) {
      let width = plot.clientWidth;
      new ResizeObserver(function () { if (plot.clientWidth !== width) { width = plot.clientWidth; draw(); } }).observe(plot);
    }
  })();

  // ---------------------------------------------------------------- overview: topics by count
  (function () {
    const holder = $("topic-bars"), most = topicCount.get(TOPICS[0]) || 1;
    TOPICS.forEach(function (t) {
      const n = topicCount.get(t);
      const bar = svg("svg", { "aria-hidden": "true", focusable: "false", preserveAspectRatio: "none" }, [
        svg("rect", { x: 0, y: 0, width: (100 * n / most).toFixed(2) + "%", height: 8, rx: 3 })]);
      // The bar counts every entry with the topic, so the link opens the list with every type and version too.
      holder.append(el("li", {}, [el("a", { href: "#topic=" + slug(t) + "&type=all&versions=1", "aria-label": t + ": " + plural(n, "entry", "entries") + ". Show them in the list." }, [
        el("span", { class: "name" }, [t]), bar, el("span", { class: "n" }, [String(n)])])]));
    });
  })();

  // ---------------------------------------------------------------- start
  Object.assign(state, readAddress());
  const linked = Boolean(address(state));
  render({});
  if (linked) {
    // Someone followed a link to a view ("the papers behind module 11"): go to the list, and stay
    // there when the fonts arrive and move the text, unless the reader has moved already.
    let moved = false;
    ["wheel", "touchstart", "keydown", "pointerdown"].forEach(function (name) {
      window.addEventListener(name, function () { moved = true; }, { once: true, passive: true });
    });
    requestAnimationFrame(toList);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { if (!moved) toList(); });
  }

  window.DLW_LIBRARY = {
    state: function () { return Object.assign({}, state); },
    results: function () { return results.map(function (p) { return p.id; }); },
    reference: function (id) { return BY_ID.has(id) ? reference(BY_ID.get(id)) : null; },
    bibtex: function (id) { return BY_ID.has(id) ? bibtex(BY_ID.get(id)) : null; },
    fold: fold,
  };
})();
