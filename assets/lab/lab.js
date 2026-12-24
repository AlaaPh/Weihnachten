/* The print lab page (lab/index.html): the editor, the run, the panels, the lessons, the links.
 *
 * Needs, in this order: common.js, plot.js, stage3d.js, lab/gwl.js, lab/sim.js, lab/player.js,
 * lab/waveguide-lessons.js, lab/lessons.js. Everything works from file://; nothing is fetched.
 *
 * One run of the job:
 *   LabLessons.begin(script)        GWL.run and PrintSim.plan: problems, variables, log at once
 *   player.load({ result, job })    the 3D picture of exactly that run
 *   field.addUntil(...) in slices   the dose field, without blocking the page
 *   LabLessons.finish(study)        development and what became of every line:
 *                                   the report, the numbers, the dose chart, the lesson's check,
 *                                   and the two sections (all lessons but most basic ones, and free play)
 *
 * For tests and for the curious: window.PrintLabPage
 *   .ready (a promise)  .run({ play }) -> promise of the study  .setScript(text)  .getScript()
 *   .study  .grade  .state  .player  .openLesson(id or number)  .openFree(script)  .link()
 */
(function () {
  "use strict";
  const $ = function (id) { return document.getElementById(id); };
  const G = window.GWL, Sim = window.PrintSim, L = window.LabLessons, PL = window.PrintLab;
  if (!G || !Sim || !L || !PL || !PL.player) { const m = $("lab-missing"); if (m) m.hidden = false; return; }

  function el(tag, cls, parent, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    if (parent) parent.append(n);
    return n;
  }
  const esc = function (s) { return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"); };
  function num(v, digits) {
    if (!isFinite(v)) return "–";
    const a = Math.abs(v), d = digits != null ? digits : a >= 100 ? 0 : a >= 10 ? 1 : a >= 1 ? 2 : 3;
    let t = v.toFixed(d);
    if (t.indexOf(".") >= 0) t = t.replace(/0+$/, "").replace(/\.$/, "");
    return t.replace(/\B(?=(\d{3})+(?!\d))/g, function (m, g, at, all) { return all.indexOf(".") >= 0 && at > all.indexOf(".") ? "" : " "; }).replace("-", "−");
  }
  function len(um) { return !isFinite(um) ? "–" : Math.abs(um) < 1 ? Math.round(um * 1000) + " nm" : num(um) + " µm"; }
  function seconds(s) {
    if (!isFinite(s)) return "–";
    if (s < 1) return num(s * 1000, s < 0.01 ? 2 : s < 0.1 ? 1 : 0) + " ms";
    if (s < 120) return num(s, s < 10 ? 2 : 1) + " s";
    if (s < 7200) return num(s / 60, 1) + " min";
    return num(s / 3600, 1) + " h";
  }
  function range(a, b, f, unit) {
    const x = f(a), y = f(b);
    return x === y ? x + (unit || "") : x + " to " + y + (unit || "");
  }

  /* ------------------------------------------------------------------------- storage --- */
  // Progress and scripts are kept in localStorage when the browser allows it; the page works
  // the same without (private windows, file:// in some browsers).
  const KEY = "dlw-print-lab";
  const store = {
    read: function () { try { return JSON.parse(window.localStorage.getItem(KEY) || "null") || {}; } catch (e) { return {}; } },
    write: function (v) { try { window.localStorage.setItem(KEY, JSON.stringify(v)); } catch (e) { /* not kept: fine */ } },
  };
  const kept = store.read();
  const state = {
    lesson: typeof kept.lesson === "string" ? kept.lesson : L.lessons[0].id,   // a lesson id, or "free"
    scripts: kept.scripts && typeof kept.scripts === "object" ? kept.scripts : {},
    done: kept.done && typeof kept.done === "object" ? kept.done : {},
    objective: "63x", resist: "ip-dip", hints: 0,
  };
  if (state.lesson !== "free" && !L.lessons.some(function (l) { return l.id === state.lesson; })) state.lesson = L.lessons[0].id;
  function save() { store.write({ v: 1, lesson: state.lesson, scripts: state.scripts, done: state.done }); }
  const trackOf = function (l) { return L.tracks.filter(function (t) { return t.id === l.track; })[0]; };
  const lessonNow = function () { return L.lessons.filter(function (l) { return l.id === state.lesson; })[0] || null; };

  /* -------------------------------------------------------------------------- editor --- */
  const ed = (function () {
    const box = $("editor"), text = $("ed-text"), paint = $("ed-paint"), gutter = $("ed-gutter"), nowBar = $("ed-now");
    let marks = {}, now = null, lines = 1, leaveNext = false;
    const listeners = { input: [], caret: [], run: [] };
    const fire = function (name, v) { listeners[name].forEach(function (fn) { fn(v); }); };
    const lh = function () { return parseFloat(getComputedStyle(box).getPropertyValue("--lh")) || 20; };
    const padTop = 10;

    function render() {
      const value = text.value;
      let tokens = null;
      if (value.length < 200000) { try { tokens = G.tokenize(value); } catch (e) { tokens = null; } }
      const raw = value.split("\n");
      lines = raw.length;
      let html = "";
      for (let i = 0; i < raw.length; i++) {
        const mark = marks[i + 1];
        let inner = "";
        const tk = tokens && tokens[i];
        if (tk && tk.length) {
          for (let j = 0; j < tk.length; j++) inner += tk[j].kind === "space" ? esc(tk[j].text) : '<span class="tk-' + tk[j].kind + '">' + esc(tk[j].text) + "</span>";
        } else inner = esc(raw[i]);
        html += '<span class="l' + (mark ? " " + mark.level : "") + '"><span class="t">' + inner + "</span></span>";
      }
      paint.innerHTML = html;
      renderGutter();
      sync();
    }
    function renderGutter() {
      if (gutter.children.length !== lines) {
        gutter.textContent = "";
        const frag = document.createDocumentFragment();
        for (let i = 1; i <= lines; i++) el("div", "", frag, String(i));
        gutter.append(frag);
      }
      for (let i = 0; i < lines; i++) {
        const d = gutter.children[i], mark = marks[i + 1];
        if (mark) { d.dataset.level = mark.level; d.title = mark.text; } else if (d.dataset.level) { delete d.dataset.level; d.removeAttribute("title"); }
        d.classList.toggle("now", now === i + 1);
      }
    }
    function sync() {
      paint.scrollTop = text.scrollTop; paint.scrollLeft = text.scrollLeft;
      gutter.scrollTop = text.scrollTop;
      if (now) { nowBar.hidden = false; nowBar.style.top = (padTop + (now - 1) * lh() - text.scrollTop) + "px"; } else nowBar.hidden = true;
    }
    function insert(str, from, to) {
      text.focus();
      if (from != null) text.setSelectionRange(from, to);
      let done = false;
      try { done = document.execCommand("insertText", false, str); } catch (e) { done = false; }
      if (!done) { text.setRangeText(str, text.selectionStart, text.selectionEnd, "end"); text.dispatchEvent(new Event("input", { bubbles: true })); }
    }
    function lineBounds(pos) {
      const v = text.value, a = v.lastIndexOf("\n", pos - 1) + 1; let b = v.indexOf("\n", pos); if (b < 0) b = v.length;
      return [a, b];
    }
    text.addEventListener("input", function () { render(); fire("input"); fire("caret"); });
    text.addEventListener("scroll", sync);
    ["keyup", "click", "focus", "select"].forEach(function (t) { text.addEventListener(t, function () { fire("caret"); }); });
    text.addEventListener("keydown", function (e) {
      if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); fire("run"); return; }
      if (e.key === "Escape") { leaveNext = true; return; }
      if (e.key === "Tab" && !e.ctrlKey && !e.altKey && !e.metaKey) {
        if (leaveNext) { leaveNext = false; return; }           // Esc, then Tab: leave the editor
        e.preventDefault();
        const s = text.selectionStart, t = text.selectionEnd, v = text.value;
        if (s === t && !e.shiftKey) { insert("  "); return; }
        // indent or outdent the lines of the selection
        const a = v.lastIndexOf("\n", s - 1) + 1; let b = v.indexOf("\n", Math.max(s, t - 1)); if (b < 0) b = v.length;
        const block = v.slice(a, b).split("\n").map(function (ln) { return e.shiftKey ? ln.replace(/^ {1,2}/, "") : "  " + ln; }).join("\n");
        insert(block, a, b);
        text.setSelectionRange(a, a + block.length);
        return;
      }
      if (e.key === "Enter" && !e.shiftKey && !e.altKey) {
        const s = text.selectionStart, lb = lineBounds(s), indent = (text.value.slice(lb[0], s).match(/^[ \t]*/) || [""])[0];
        if (indent) { e.preventDefault(); insert("\n" + indent); }
      }
      leaveNext = false;
    });
    if ("ResizeObserver" in window) new ResizeObserver(sync).observe(box);

    return {
      on: function (name, fn) { listeners[name].push(fn); },
      get value() { return text.value; },
      set: function (v) { text.value = v; text.scrollTop = 0; text.scrollLeft = 0; text.setSelectionRange(0, 0); now = null; render(); },
      setMarks: function (problems) {
        marks = {};
        const rank = { error: 3, warning: 2, note: 1 };
        (problems || []).forEach(function (p) {
          const n = p.mainLine || p.line;
          if (!n || (p.file && !p.mainLine)) return;
          const text0 = p.message + (p.hint ? " " + p.hint : "");
          if (!marks[n] || rank[p.level] > rank[marks[n].level]) marks[n] = { level: p.level, text: text0 };
          else marks[n].text += "\n" + text0;
        });
        render();
      },
      setNow: function (n) {
        n = n > 0 && n <= lines ? n : null;
        if (n === now) return;
        now = n; renderGutter();
        if (now && document.activeElement !== text) {            // keep the line in sight, unless the learner is typing
          const y = padTop + (now - 1) * lh(), h = text.clientHeight;
          if (y < text.scrollTop + lh() || y > text.scrollTop + h - 2 * lh()) text.scrollTop = Math.max(0, y - h / 2);
        }
        sync();
      },
      jump: function (n) {
        const v = text.value; let a = 0;
        for (let i = 1; i < n; i++) { const k = v.indexOf("\n", a); if (k < 0) break; a = k + 1; }
        let b = v.indexOf("\n", a); if (b < 0) b = v.length;
        text.focus({ preventScroll: true });
        text.setSelectionRange(a, b);
        const y = padTop + (n - 1) * lh();
        text.scrollTop = Math.max(0, y - text.clientHeight / 2);
        sync();
        const r = box.getBoundingClientRect();
        if (r.top < 60 || r.bottom > window.innerHeight) box.scrollIntoView({ block: "center", behavior: "auto" });
        fire("caret");
      },
      caret: function () {
        const v = text.value, pos = text.selectionStart, lb = lineBounds(pos);
        return { line: v.slice(0, pos).split("\n").length, column: pos - lb[0], text: v.slice(lb[0], lb[1]) };
      },
      focus: function () { text.focus(); },
      element: text,
    };
  })();

  /* ---------------------------------------------------------------------------- help --- */
  const refByName = {}, unsByName = {};
  G.reference.forEach(function (r) { refByName[r.name.toLowerCase()] = r; });
  (G.unsupported || []).forEach(function (r) { unsByName[r.name.toLowerCase()] = r; });
  const helpBox = $("help");
  let helpKey = "";

  function showHelp(entry, kind, extra) {
    const key = kind + ":" + (entry ? entry.name : "") + ":" + (extra || "");
    if (key === helpKey) return;
    helpKey = key;
    helpBox.textContent = "";
    if (kind === "reference") {
      const p = el("p", "", helpBox);
      el("span", "form", p, entry.form || entry.name);
      if (entry.unit) el("span", "unit", p, entry.unit);
      const g = el("span", "grade", p, entry.grade);
      g.title = entry.grade === "A" ? "A: the meaning is in two or more public sources" : "B: the meaning or a detail rests on one source or on an inference";
      el("p", "", helpBox, entry.summary);
      if (entry.note) el("p", "note", helpBox, entry.note);
      if (entry.grade === "B" && !/check this on your machine/i.test(entry.note || "")) el("p", "check", helpBox, "This rests on one source or on an inference. Check this on your machine.");
    } else if (kind === "unsupported") {
      const p = el("p", "", helpBox);
      el("span", "form", p, entry.name);
      el("span", "grade", p, "not simulated");
      el("p", "", helpBox, entry.reason);
      el("p", "check", helpBox, "The simulator accepts this without an error and does nothing with it. Check this on your machine.");
    } else if (kind === "variable") {
      const p = el("p", "", helpBox);
      el("span", "form", p, extra);
      el("p", "", helpBox, "A variable. Declare it with var (or local, inside a loop or an included file), change it with set. A point line may use it in place of a number.");
      const vars = study && study.result ? study.result.variables : null, name = extra.replace(/^\$/, "");
      if (vars && Object.prototype.hasOwnProperty.call(vars, name)) el("p", "note", helpBox, "At the end of the last run: " + extra + " = " + String(vars[name]));
    } else if (kind === "unknown") {
      const p = el("p", "", helpBox);
      el("span", "form", p, extra);
      el("p", "", helpBox, "Not a word of the subset. If it is a command of the real machine that you need, the list below shows what the simulator knows; a remark starts with %.");
    } else el("p", "lab-help-empty", helpBox, "Put the cursor on a command to see what it does.");
  }
  function helpAtCaret() {
    const c = ed.caret();
    let tokens = [];
    try { tokens = (G.tokenize(c.text)[0] || []); } catch (e) { tokens = []; }
    const real = tokens.filter(function (t) { return t.kind !== "space"; });
    if (!real.length) { showHelp(null, "none"); return; }
    // the token under the cursor (the one before it when the cursor stands at a boundary)
    let at = 0, hit = null;
    for (let i = 0; i < tokens.length; i++) {
      const end = at + tokens[i].text.length;
      if (tokens[i].kind !== "space" && c.column >= at && c.column <= end) hit = tokens[i];
      at = end;
    }
    const pointLine = (real[0].kind === "number" || real[0].kind === "variable" || (real[0].kind === "operator" && real[0].text === "-")) &&
      !real.some(function (t) { return t.kind === "command" || t.kind === "keyword" || (t.kind === "operator" && t.text === "="); });
    function look(t) {
      if (!t) return false;
      const name = t.text.toLowerCase();
      if (t.kind === "comment") { showHelp(refByName["%"], "reference"); return true; }
      if (refByName[name] && t.kind !== "number" && t.kind !== "variable" && t.kind !== "string") { showHelp(refByName[name], "reference"); return true; }
      if (unsByName[name]) { showHelp(unsByName[name], "unsupported"); return true; }
      if (t.kind === "unknown") { showHelp(null, "unknown", t.text); return true; }
      return false;
    }
    if (hit && hit.kind === "comment") { look(hit); return; }
    if (pointLine) { showHelp(refByName["x y z"], "reference"); return; }
    if (look(hit)) return;
    if (hit && hit.kind === "variable") { showHelp(null, "variable", hit.text); return; }
    if (look(real[0])) return;
    showHelp(null, "none");
  }

  // the searchable list of all commands
  (function () {
    const list = $("command-list"), search = $("command-search");
    function fill() {
      const q = search.value.trim().toLowerCase();
      list.textContent = "";
      let group = null, shown = 0;
      G.reference.forEach(function (r) {
        if (q && (r.name + " " + r.form + " " + r.summary + " " + r.group).toLowerCase().indexOf(q) < 0) return;
        if (r.group !== group) { group = r.group; el("li", "group", list, group); }
        const b = el("button", "", el("li", "", list), r.name);
        b.type = "button"; b.title = r.summary;
        el("span", "g", b, r.grade);
        b.addEventListener("click", function () { helpKey = ""; showHelp(r, "reference"); helpBox.scrollIntoView({ block: "nearest" }); });
        shown++;
      });
      if (!shown) el("li", "group", list, "Nothing in the subset matches. It may be in the list of commands that are accepted but not simulated, at the end of the page.");
    }
    search.addEventListener("input", fill);
    fill();
    const ul = $("unsupported-list");
    (G.unsupported || []).forEach(function (u) { const li = el("li", "", ul); el("code", "", li, u.name); li.append(": " + u.reason); });
  })();

  /* ------------------------------------------------------------------------- machine --- */
  const objSel = $("objective"), resSel = $("resist");
  Object.keys(Sim.objectives).forEach(function (k) { const o = el("option", "", objSel, Sim.objectives[k].name); o.value = k; });
  Object.keys(Sim.resists).forEach(function (k) { const o = el("option", "", resSel, Sim.resists[k].name); o.value = k; });
  function machineNote() {
    const o = Sim.objectives[state.objective], r = Sim.resists[state.resist];
    let w = null;
    try { w = Sim.model({ objective: state.objective, resist: state.resist }).window(r.referenceSpeed, 0); } catch (e) { w = null; }
    const half = Math.round(Math.asin(Math.min(1, o.na / o.n)) * 180 / Math.PI);
    $("machine-note").textContent = "The objective sets the size of the focus, and so of every line, and the field the mirrors reach: half angle of the light cone " + half + "°, field about " + o.field + " µm. " +
      "The resist sets the threshold and the damage limit" + (w ? ": with this objective a level line at " + num(r.referenceSpeed) + " µm/s hardens from " + num(w.threshold, 1) + " % and is over-exposed above " + num(w.damage, 1) + " % (teaching values)." : ".");
    objSel.value = state.objective; resSel.value = state.resist;
  }
  // the numbers of "The model in short", from the simulator itself
  (function aboutNumbers() {
    try {
      const o = Sim.objectives["63x"], f = Sim.optics({ na: o.na, n: o.n, wavelength: Sim.machine.wavelength }).fwhm.squared;
      const m = Sim.model({ objective: "63x", resist: "ip-dip" }), t = m.memoryTime;
      if ($("about-focus")) $("about-focus").textContent = Math.round(f.lateral * 1000) + " × " + Math.round(f.axial * 1000) + " nm";
      if ($("about-memory") && isFinite(t)) $("about-memory").textContent = Math.round(t * 1000) + " ms (IP-Dip)";
      if ($("about-left") && isFinite(t)) $("about-left").textContent = Math.round(100 * m.memoryAfter(1, 1)) + " %";
    } catch (e) { /* the page keeps its rounded words */ }
  })();
  objSel.addEventListener("change", function () {
    state.objective = objSel.value;
    const own = Object.keys(Sim.resists).filter(function (k) { return Sim.resists[k].objective === state.objective; })[0];
    if (own) state.resist = own;
    machineNote(); run({ play: false });
  });
  resSel.addEventListener("change", function () { state.resist = resSel.value; machineNote(); run({ play: false }); });

  /* ----------------------------------------------------------------------------- run --- */
  let study = null, grade = null, runId = 0, timer = null, player = null, playerMade = null, lastPlayerLoad = Promise.resolve();
  const runState = $("run-state");
  // a visitor who asked for reduced motion gets the finished print; it plays only when they press Run or Play
  const calm = !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);

  function setRunState(text, bad) { runState.textContent = text; runState.classList.toggle("bad", !!bad); }

  function makePlayer(job, play) {
    playerMade = PL.player($("stage"), {
      job: job, objective: state.objective, resist: state.resist, view: takeLook(),
      height: Math.round(Math.min(700, Math.max(440, window.innerHeight - 330))),   // as large as leaves its controls on the first screen
      controls: ["play", "time", "views", "speed"], autoplay: !!play, phase: "write",
    }).then(function (p) {
      player = p;
      p.on("time", function (e) { ed.setNow(e && e.fraction > 0 && e.fraction < 1 && e.phase === "write" ? e.line : null); });
      return p;
    });
    return playerMade;
  }
  // where a lesson wants to be looked at from: used once, when it opens; after that the visitor's own angle stays
  let look = null;
  function takeLook() { const v = look; look = null; return v; }
  function loadPlayer(s, play, id) {
    const job = s.result.ok ? { result: s.result, job: s.job } : s.result;
    if (!playerMade) return makePlayer(job, play);
    lastPlayerLoad = playerMade.then(function (p) {
      if (id !== runId) return p;
      const mode = p.mode;
      return p.load(job, { objective: s.objective, resist: s.resist, autoplay: !!play, view: takeLook(),
        phase: play ? "write" : mode === "developed" ? "developed" : mode === "dose" ? "dose" : "write" }).then(function () {
        if (id !== runId || !p.job) return p;
        if (play) { p.play(); return p; }
        return p.mode === "developed" ? p : Promise.resolve(p.seek(1)).then(function () { return p; });
      });
    }).catch(function () { return player; });
    return lastPlayerLoad;
  }
  function fill(s, id) {
    return new Promise(function (resolve) {
      if (!s.field) { resolve(); return; }
      let left = 0;
      (function step() {
        if (id !== runId) { resolve(); return; }
        // Short slices keep the picture moving. Where one drawn frame takes long (a machine without a graphics
        // card), the slices grow with it, so that the result still comes within a few seconds.
        let r;
        const waited = left ? performance.now() - left : 0;
        try { r = s.field.addUntil(Infinity, Math.max(14, Math.min(250, waited))); } catch (e) { resolve(); return; }
        left = performance.now();
        if (r.done) resolve(); else setTimeout(step, 0);
      })();
    });
  }

  /** Run the job in the editor. Resolves with the study when everything is on the page. */
  function run(opts) {
    opts = opts || {};
    clearTimeout(timer); timer = null;
    const id = ++runId, script = ed.value, t0 = performance.now();
    state.scripts[state.lesson] = script; save();
    let s;
    try { s = L.begin(script, { objective: state.objective, resist: state.resist }); }
    catch (e) { setRunState("The simulator failed on this job: " + (e && e.message ? e.message : e), true); return Promise.resolve(null); }
    study = s; grade = null;
    ed.setNow(null);
    showProblems(s.result);
    showVariables(s.result);
    showLog(s.result);
    helpKey = ""; helpAtCaret();
    const errors = s.result.problems.filter(function (p) { return p.level === "error"; });
    $("stage-empty").hidden = !(s.result.ok && s.result.stats.paths + s.result.stats.dots === 0);   // an empty glass says why it is empty
    if (!s.result.ok) {
      setRunState(errors.length + (errors.length === 1 ? " error" : " errors") + (errors[0] && errors[0].line ? ", the first in line " + errors[0].line : ""), true);
      showReport(null); showNumbers(null); showChart(null); showSections(null);
      showGrade();
      return loadPlayer(s, false, id).then(function () { return s; });
    }
    setRunState("running …");
    showReport(s, true); showNumbers(s, true);
    const picture = loadPlayer(s, opts.play === "auto" ? !calm : !!opts.play, id);
    return fill(s, id).then(function () {
      if (id !== runId) return s;
      try { L.finish(s); } catch (e) { s.done = true; }
      const st = s.result.stats;
      setRunState((st.paths + st.dots) + (st.paths + st.dots === 1 ? " exposure" : " exposures") + " · " + s.result.problems.filter(function (p) { return p.level === "warning"; }).length + " warnings · " + Math.round(performance.now() - t0) + " ms");
      showReport(s, false); showNumbers(s, false); showChart(s); showSections(s);
      showGrade();
      return picture.then(function () { return s; }, function () { return s; });
    });
  }
  ed.on("run", function () { run({ play: true }); });
  ed.on("input", function () {
    clearTimeout(timer);
    setRunState("…");
    timer = setTimeout(function () { run({ play: false }); }, 450);
  });
  ed.on("caret", helpAtCaret);
  $("run").addEventListener("click", function () { run({ play: true }); });

  /* ------------------------------------------------------------------------ problems --- */
  function showProblems(result) {
    ed.setMarks(result.problems);
    const ul = $("problems"); ul.textContent = "";
    const rank = { error: 0, warning: 1, note: 2 };
    const list = result.problems.slice().sort(function (a, b) { return rank[a.level] - rank[b.level] || (a.line || 0) - (b.line || 0); });
    const names = { error: "Error", warning: "Warning", note: "Note" };
    const SHOW = 4;
    list.forEach(function (p, i) {
      const li = el("li", "", ul); li.dataset.level = p.level;
      if (i >= SHOW) li.hidden = true;
      const b = el("button", "", li); b.type = "button";
      const n = p.mainLine || p.line;
      el("b", "", b, names[p.level] + (n ? ", line " + n : "") + (p.file ? " (in " + p.file + ")" : ""));
      b.append(p.message);
      if (p.hint) el("small", "", b, p.hint);
      if (n) b.addEventListener("click", function () { ed.jump(n); }); else b.disabled = true;
    });
    if (list.length > SHOW) {
      const li = el("li", "", ul), b = el("button", "more", li, (list.length - SHOW) + " more"); b.type = "button";
      b.addEventListener("click", function () { Array.from(ul.children).forEach(function (c) { c.hidden = false; }); li.remove(); });
    }
  }

  /* -------------------------------------------------------------------------- report --- */
  function lineButton(parent, n) {
    const b = el("button", "", parent, "line " + n); b.type = "button"; b.title = "Go to line " + n + " of the job";
    b.addEventListener("click", function () { ed.jump(n); });
    return b;
  }
  function showReport(s, waiting) {
    const ul = $("report"); ul.textContent = "";
    if (!s) { const li = el("li", "", ul, "The job has an error, so there is nothing to print. The message stands under the editor, on its line."); li.dataset.level = "error"; return; }
    let items = [];
    try { items = Sim.inspect(s.job, waiting ? null : s.dev); } catch (e) { items = []; }
    items.forEach(function (it) {
      const li = el("li", "", ul); li.dataset.level = it.level;
      el("b", "", li, it.title + ".");
      li.append(" " + it.text);
      if (it.line) lineButton(li, it.line);
    });
    if (waiting && s.field) el("li", "wait", ul, "Working out what survives the development …").dataset.level = "note";
  }

  /* ------------------------------------------------------------------------- numbers --- */
  function outcome(k, fine) {
    if (!k.hardens) return ["under", "below the threshold: stays liquid"];
    if (k.state === "over") return ["over", "over-exposed" + (k.stays ? ", stays" : "")];
    if (k.stays === true) return ["ok", k.state === "under" ? "stays (parts are below the threshold)" : "stays"];
    if (k.washes) return ["washed", "hardens, but washes away"];
    if (k.stays === false) return ["washed", k.kept > 0.02 ? "holds only in part" : "hardens, but is not attached"];
    return ["ok", fine ? "hardens" : "hardens (too fine for the 3D field to say if it stays)"];
  }
  function showNumbers(s, waiting) {
    const dl = $("numbers"), table = $("lines"), note = $("lines-note");
    dl.textContent = ""; table.textContent = ""; note.textContent = "";
    if (!s || !s.job) return;
    const job = s.job, st = s.result.stats;
    const item = function (name, value, title) { const d = el("div", "", dl); el("dt", "", d, name); const dd = el("dd", "", d, value); if (title) dd.title = title; };
    const segs = job.segments, dots = job.dots;
    item("Laser on for", seconds(job.writeTime));
    item("Whole job", seconds(job.duration), "With jumps, stage moves, the interface finder and waiting, as the model counts them");
    item("Path length", num(job.length) + " µm");
    item("Exposures", (st.paths ? st.paths + (st.paths === 1 ? " line" : " lines") : "") + (st.paths && st.dots ? ", " : "") + (st.dots ? st.dots + (st.dots === 1 ? " point" : " points") : "") || "none");
    if (segs.length || dots.length) {
      let p0 = Infinity, p1 = -Infinity, v0 = Infinity, v1 = -Infinity, w0 = Infinity, w1 = 0, h0 = Infinity, h1 = 0;
      segs.forEach(function (g) {
        p0 = Math.min(p0, g.power); p1 = Math.max(p1, g.power); v0 = Math.min(v0, g.speed); v1 = Math.max(v1, g.speed);
        if (g.width > 0) { w0 = Math.min(w0, g.width); w1 = Math.max(w1, g.width); h0 = Math.min(h0, g.height); h1 = Math.max(h1, g.height); }
      });
      dots.forEach(function (d) { if (isFinite(d.power)) { p0 = Math.min(p0, d.power); p1 = Math.max(p1, d.power); } });
      const mw = (Sim.machine && Sim.machine.referencePowerMw) || 50;
      if (isFinite(p0)) item("Laser power", range(p0, p1, function (v) { return num(v, 1); }, " %"), range(p0 * mw / 100, p1 * mw / 100, function (v) { return num(v, 1); }, " mW") + " at " + mw + " mW for 100 %");
      if (isFinite(v0)) item("Scan speed", range(v0, v1, function (v) { return num(v); }, " µm/s"));
      if (job.ratios && isFinite(job.ratios.max)) item("Dose of one pass", range(job.ratios.min, job.ratios.max, function (v) { return num(v, 2); }, " × threshold"), "The peak dose of each exposure taken alone, divided by the dose it needs to harden");
      if (isFinite(w0)) {
        item("Line width", range(w0, w1, len), "Of a single line taken alone, as the model predicts it");
        item("Line height", range(h0, h1, len), "Of a single line taken alone, as the model predicts it");
      }
      if (isFinite(v0)) {
        try {
          const w = job.model.window(v0, 0);
          item("Window at " + num(v0) + " µm/s", num(w.threshold, 1) + " % to " + num(w.damage, 1) + " %", "For a level line: from the threshold power to the damage limit of the model");
        } catch (e) { /* no window */ }
      }
    }
    if (!waiting && s.dev) {
      item("Polymer that stays", num(s.dev.stats.keptVolume) + " µm³");
      item("Washed away", s.dev.stats.washedParts ? num(s.dev.stats.washedVolume) + " µm³ in " + s.dev.stats.washedParts + (s.dev.stats.washedParts === 1 ? " part" : " parts") : "nothing");
    }
    if (waiting || !s.strokes) return;
    // one row per exposed trajectory
    const rows = s.strokes, MAX = 60;
    if (!rows.length && !dots.length) return;
    const head = el("tr", "", el("thead", "", table));
    ["Line", "Power", "Speed", "Dose", "Width", "Height", "After development"].forEach(function (h) { el("th", "", head, h).scope = "col"; });
    const body = el("tbody", "", table);
    // lines that came out the same (a loop) share a row
    const groups = [];
    rows.forEach(function (k) {
      const oc = outcome(k, s.fine), power = Array.isArray(k.power) ? range(Math.min.apply(null, k.power), Math.max.apply(null, k.power), function (v) { return num(v, 1); }, " %") : num(k.power, 1) + " %";
      const cells = [power, num(k.speed), num(k.ratio, 2) + " ×", k.hardens && k.width > 0 ? len(k.width) : "–", k.hardens && k.height > 0 ? len(k.height) : "–", oc[1]];
      const key = k.line + "|" + cells.join("|"), last = groups[groups.length - 1];
      if (last && last.key === key) last.count++; else groups.push({ key: key, line: k.line, cells: cells, state: oc[0], count: 1 });
    });
    groups.slice(0, MAX).forEach(function (g) {
      const tr = el("tr", "", body); tr.dataset.state = g.state;
      const td = el("td", "", tr);
      lineButton(td, g.line).textContent = String(g.line);
      if (g.count > 1) td.append(" × " + g.count);
      g.cells.forEach(function (c) { el("td", "", tr, c); });
    });
    dots.slice(0, Math.max(0, MAX - groups.length)).forEach(function (d) {
      const tr = el("tr", "", body); tr.dataset.state = d.state === "under" ? "under" : d.state;
      lineButton(el("td", "", tr), d.line).textContent = String(d.line);
      el("td", "", tr, isFinite(d.power) ? num(d.power, 1) + " %" : "–");
      el("td", "", tr, "at rest");
      el("td", "", tr, num(d.ratio, 2) + " ×");
      el("td", "", tr, d.width > 0 ? len(d.width) : "–");
      el("td", "", tr, d.length > 0 ? len(d.length) : "–");
      el("td", "", tr, d.state === "under" ? "below the threshold: stays liquid" : d.state === "over" ? "over-exposed" : "hardens");
    });
    const total = groups.length + dots.length;
    note.textContent = (total > MAX ? "The first " + MAX + " of " + total + " rows. " : "") +
      "Line: the line of the job with the Write (× n: so many times, in a loop). Speed in µm/s. Dose: the peak dose of the exposure alone, in units of the dose it needs. Width and height are those of the line taken alone; text written with WriteText is left out." +
      (s.fine ? "" : " The 3D field of this job is too coarse to follow single lines, so the last column rests on each line alone.");
  }

  /* --------------------------------------------------------------------------- chart --- */
  const cut = { axis: "y", a: null, b: null, touched: false, plot: null, box: null };
  const AX = { x: 0, y: 1, z: 2 }, OTHER = { x: ["y", "z"], y: ["x", "z"], z: ["x", "y"] };
  function cutDefaults(s) {
    const first = s.strokes.filter(function (k) { return k.hardens; })[0] || s.strokes[0];
    const box = s.field.box, mid = [(box[0][0] + box[1][0]) / 2, (box[0][1] + box[1][1]) / 2, Math.max(0, Math.min(box[1][2], first ? first.z : 0.2))];
    if (first) { const p = first.points, m = Math.floor((p.length - 1) / 2); mid[0] = (p[m][0] + p[m + 1 < p.length ? m + 1 : m][0]) / 2; mid[1] = (p[m][1] + p[m + 1 < p.length ? m + 1 : m][1]) / 2; }
    const o = OTHER[cut.axis];
    cut.a = mid[AX[o[0]]]; cut.b = mid[AX[o[1]]];
  }
  function drawCut() {
    const s = study, note = $("chart-note");
    const base = "The highest net dose along a straight cut through the sample, in units of the dose needed to harden. Where the curve is above the threshold line, the resist hardens.";
    if (!window.Plot) { note.textContent = "The chart helper did not load."; return; }
    if (!cut.plot) {
      cut.plot = window.Plot.create("#chart", { height: 250, intro: false,
        x: { label: "Position along the cut", unit: "µm", min: -1, max: 1 },
        y: { label: "Net dose, in units of the net dose that hardens", short: "Net dose / needed", min: 0, max: 2.5 },
        label: "The highest net dose along a cut through the sample, compared with the threshold" });
      cut.plot.band([], { name: "hard", label: "hardens", color: "polymer", opacity: 0.5 });
      cut.plot.curve([[-1, 0], [1, 0]], { name: "dose", label: "net dose", color: "dose", fill: true });
      cut.plot.hline(1, { name: "threshold", label: "threshold" });
    }
    const usable = s && s.done && s.field && s.result.ok;
    ["cut-axis", "cut-a", "cut-b"].forEach(function (id) { $(id).disabled = !usable; });
    if (!usable) {
      cut.plot.set("dose", [[-1, 0], [1, 0]]); cut.plot.set("hard", []);
      $("cut-a-value").textContent = ""; $("cut-b-value").textContent = "";
      note.textContent = s && !s.result.ok ? "No dose: the job has an error." : "No dose: the job exposes nothing.";
      return;
    }
    const f = s.field, box = f.box, o = OTHER[cut.axis], i = AX[cut.axis], ia = AX[o[0]], ib = AX[o[1]];
    const clampTo = function (v, k) { return Math.max(box[0][k], Math.min(box[1][k], v)); };
    cut.a = clampTo(cut.a, ia); cut.b = clampTo(cut.b, ib);
    const sa = $("cut-a"), sb = $("cut-b");
    sa.value = String(Math.round(1000 * (cut.a - box[0][ia]) / ((box[1][ia] - box[0][ia]) || 1)));
    sb.value = String(Math.round(1000 * (cut.b - box[0][ib]) / ((box[1][ib] - box[0][ib]) || 1)));
    $("cut-a-name").textContent = "at " + o[0]; $("cut-b-name").textContent = "at " + o[1];
    $("cut-a-value").textContent = num(cut.a, 2) + " µm"; $("cut-b-value").textContent = num(cut.b, 2) + " µm";
    sa.setAttribute("aria-valuetext", o[0] + " = " + num(cut.a, 2) + " micrometres"); sb.setAttribute("aria-valuetext", o[1] + " = " + num(cut.b, 2) + " micrometres");
    const N = 280, lo = box[0][i], hi = box[1][i], pts = [], bands = [];
    let peak = 0, open = null;
    for (let q = 0; q <= N; q++) {
      const u = lo + (hi - lo) * q / N, p = [0, 0, 0];
      p[i] = u; p[ia] = cut.a; p[ib] = cut.b;
      const d = f.sample(p[0], p[1], p[2]);
      pts.push([u, d]); if (d > peak) peak = d;
      if (d >= 1 && open == null) open = u;
      if (d < 1 && open != null) { bands.push([open, u]); open = null; }
    }
    if (open != null) bands.push([open, hi]);
    cut.plot.domain({ x: [lo, hi], y: [0, Math.max(2, Math.ceil(peak * 1.15 * 2) / 2)] });
    cut.plot.set("dose", pts); cut.plot.set("hard", bands);
    const widths = bands.map(function (b) { return len(b[1] - b[0]); });
    note.textContent = base + (bands.length ? " On this cut: " + bands.length + (bands.length === 1 ? " hardened stretch, " : " hardened stretches, ") + widths.slice(0, 6).join(", ") + (widths.length > 6 ? " …" : "") + "." : " On this cut nothing reaches the threshold.") +
      (s.fine ? "" : " The field is coarse here (samples " + len(Math.max(f.cell[0], f.cell[1])) + " apart), so fine lines are smeared out: write a smaller job to see them sharply.");
  }
  function showChart(s) {
    if (s && s.field && s.done && (!cut.touched || !cut.box || JSON.stringify(cut.box) !== JSON.stringify(s.field.box.map(function (c) { return c.map(function (v) { return Math.round(v); }); })))) {
      cutDefaults(s); cut.touched = false;
      cut.box = s.field.box.map(function (c) { return c.map(function (v) { return Math.round(v); }); });
    }
    drawCut();
  }
  $("cut-axis").addEventListener("change", function () { cut.axis = this.value; if (study && study.field && study.done) cutDefaults(study); drawCut(); });
  ["a", "b"].forEach(function (name) {
    $("cut-" + name).addEventListener("input", function () {
      if (!study || !study.field) return;
      const k = AX[OTHER[cut.axis][name === "a" ? 0 : 1]], box = study.field.box;
      cut[name] = box[0][k] + (box[1][k] - box[0][k]) * this.value / 1000;
      cut.touched = true; drawCut();
    });
  });

  /* ------------------------------------------------------------------------ sections --- */
  // Two flat cuts through what is left after development: one level (seen from above), one upright.
  const sec = { z: 0, at: 0, axis: "y", touched: {}, tags: [] };
  function drawSection(canvas, s, plane) {
    const f = s.field, b = f.box, dev = s.dev, dpr = Math.min(2, window.devicePixelRatio || 1);
    const iu = plane === "z" ? 0 : plane === "x" ? 1 : 0, level = plane === "z";
    const lo = b[0][iu], hi = b[1][iu], v0 = level ? b[0][1] : 0, v1 = level ? b[1][1] : b[1][2];
    const css = canvas.parentNode.clientWidth || 300, padB = level ? 6 : 22, tall = Math.min(300, Math.max(150, css * 0.8));
    // one scale for both cuts, so that their sizes can be compared
    const k = Math.min((css - 12) / Math.max(b[1][0] - b[0][0], b[1][1] - b[0][1]), (tall - 28) / Math.max(b[1][1] - b[0][1], b[1][2]));
    const W = css, H = tall, x0 = (W - k * (hi - lo)) / 2, y1 = H - padB - (level ? (H - padB - k * (v1 - v0)) / 2 : 0);
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr); canvas.style.height = H + "px";
    const g = canvas.getContext("2d"), nu = Math.max(2, Math.round(k * (hi - lo) * dpr)), nv = Math.max(2, Math.round(k * (v1 - v0) * dpr)), im = g.createImageData(nu, nv);
    const at = function (u, v) { return level ? [u, v, sec.z] : plane === "x" ? [sec.at, u, v] : [u, sec.at, v]; };
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const p = at(lo + (hi - lo) * i / (nu - 1), v1 - (v1 - v0) * j / (nv - 1)), d = f.sample(p[0], p[1], p[2]), q = 4 * (i + nu * j);
      const w = d >= 1 ? (dev.washed[f.indexAt(p[0], p[1], p[2])] > 0 ? 2 : 1) : 0;
      im.data[q] = w === 1 ? 236 : w === 2 ? 110 : 22; im.data[q + 1] = w === 1 ? 172 : w === 2 ? 118 : 26; im.data[q + 2] = w === 1 ? 74 : w === 2 ? 150 : 44; im.data[q + 3] = 255;
    }
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.putImageData(im, Math.round(x0 * dpr), Math.round((y1 - k * (v1 - v0)) * dpr));
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.font = "12px " + getComputedStyle(document.body).fontFamily; g.textBaseline = "middle";
    if (!level) { g.fillStyle = "#5c6a8a"; g.fillRect(0, y1, W, 5); g.fillStyle = "#c6cadb"; g.textAlign = "left"; g.fillText("glass", 6, y1 + 14); }
    // where the other cut runs
    g.strokeStyle = "rgba(170,177,255,.75)"; g.setLineDash([5, 4]); g.beginPath();
    const X = function (u) { return x0 + k * (u - lo); }, Y = function (v) { return y1 - k * (v - v0); };
    if (!level) { g.moveTo(x0, Y(sec.z)); g.lineTo(X(hi), Y(sec.z)); }
    else if (sec.axis === "x") { g.moveTo(X(sec.at), Y(v0)); g.lineTo(X(sec.at), Y(v1)); } else { g.moveTo(x0, Y(sec.at)); g.lineTo(X(hi), Y(sec.at)); }
    g.stroke(); g.setLineDash([]);
    if (level) sec.tags.forEach(function (c) { g.fillStyle = "#fff"; g.textAlign = "center"; g.font = "600 13px " + getComputedStyle(document.body).fontFamily; g.fillText(String(c.number), X(c.x), Y(c.y)); });
    // the scale bar
    const bar = [0.5, 1, 2, 5, 10, 20, 50, 100].filter(function (q) { return q * k >= 34; })[0] || 100, r = W - 8;
    g.fillStyle = "#fff"; g.fillRect(r - bar * k, level ? H - 8 : H - 5, bar * k, 2); g.textAlign = "right"; g.font = "12px " + getComputedStyle(document.body).fontFamily; g.fillText(bar + " µm", r - bar * k - 6, level ? H - 8 : H - 7);
  }
  function drawSections() {
    const s = study, usable = !$("sections").hidden && s && s.done && s.field && s.dev && s.result.ok;
    ["sec-z", "sec-at", "sec-axis"].forEach(function (id) { $(id).disabled = !usable; });
    $("sections-empty").hidden = !!usable; $("sections-pair").hidden = !usable;
    if (!usable) return;
    const b = s.field.box, k = sec.axis === "x" ? 0 : 1, share = function (v, lo, hi) { return String(Math.round(1000 * (v - lo) / ((hi - lo) || 1))); };
    sec.z = Math.max(0, Math.min(b[1][2], sec.z)); sec.at = Math.max(b[0][k], Math.min(b[1][k], sec.at));
    $("sec-z").value = share(sec.z, 0, b[1][2]); $("sec-at").value = share(sec.at, b[0][k], b[1][k]); $("sec-axis").value = sec.axis;
    $("sec-z-value").textContent = num(sec.z, 2) + " µm"; $("sec-at-value").textContent = num(sec.at, 2) + " µm";
    $("sec-z").setAttribute("aria-valuetext", num(sec.z, 2) + " micrometres above the glass"); $("sec-at").setAttribute("aria-valuetext", sec.axis + " = " + num(sec.at, 2) + " micrometres");
    drawSection($("sec-level"), s, "z"); drawSection($("sec-upright"), s, sec.axis);
  }
  function showSections(s) {
    if (s && s.done && s.field && s.dev && !$("sections").hidden) {
      const l = lessonNow(), b = s.field.box, v = l && l.view;
      let h = null;
      if (!v || l.id === "wg-channel") { try { h = L.tools.hollow(s); } catch (e) { h = null; } }
      sec.tags = h && h.bottom + 0.8 < h.top ? L.tools.numbered(h.channels) : [];
      if (!sec.touched.z) sec.z = v ? v.z : sec.tags.length ? h.ref.z : b[1][2] / 2;
      if (!sec.touched.at) { sec.axis = v ? v.axis : "y"; sec.at = v ? v.at : sec.tags.length ? sec.tags[0].y : (b[0][1] + b[1][1]) / 2; }
    }
    drawSections();
  }
  $("sec-z").addEventListener("input", function () { if (!study || !study.field) return; sec.z = study.field.box[1][2] * this.value / 1000; sec.touched.z = true; drawSections(); });
  $("sec-at").addEventListener("input", function () { if (!study || !study.field) return; const k = sec.axis === "x" ? 0 : 1, b = study.field.box; sec.at = b[0][k] + (b[1][k] - b[0][k]) * this.value / 1000; sec.touched.at = true; drawSections(); });
  $("sec-axis").addEventListener("change", function () { sec.axis = this.value; sec.touched.at = true; if (study && study.field) { const k = sec.axis === "x" ? 0 : 1, b = study.field.box; sec.at = (b[0][k] + b[1][k]) / 2; } drawSections(); });
  if ("ResizeObserver" in window) { let was = 0; new ResizeObserver(function () { const w = $("sections").clientWidth; if (w !== was) { was = w; drawSections(); } }).observe($("sections")); }

  /* ------------------------------------------------------------- variables, state, log --- */
  const SETTINGS = [["ScanMode", "Scan mode"], ["ExposureMode", "Exposure"], ["LaserPower", "LaserPower", "%"], ["PowerScaling", "PowerScaling"], ["ScanSpeed", "ScanSpeed", "µm/s"],
    ["ExposureTime", "ExposureTime", "ms"], ["XOffset", "XOffset", "µm"], ["YOffset", "YOffset", "µm"], ["ZOffset", "ZOffset", "µm"], ["StageX", "Stage x", "µm"], ["StageY", "Stage y", "µm"],
    ["ZDrive", "Z-drive", "µm"], ["InterfaceAt", "FindInterfaceAt", "µm"], ["LineNumber", "LineNumber"], ["LineDistance", "LineDistance", "µm"], ["PowerValues", "Per-point power"]];
  function showVariables(result) {
    const vt = $("variables"), stb = $("settings");
    vt.textContent = ""; stb.textContent = "";
    el("caption", "", vt, "Variables at the end of the run");
    const names = Object.keys(result.variables || {});
    if (!names.length) el("td", "", el("tr", "none", vt), "The job declares no variables.");
    names.forEach(function (n) { const tr = el("tr", "", vt); el("td", "", tr, "$" + n); el("td", "", tr, typeof result.variables[n] === "number" ? num(result.variables[n], 6) : String(result.variables[n])); });
    el("caption", "", stb, "Machine state at the end of the run");
    const assumed = {}; (result.assumed || []).forEach(function (a) { assumed[a.name] = true; });
    const set = result.settings || {};
    SETTINGS.forEach(function (row) {
      const v = set[row[0]];
      if (v == null && row[0] !== "PowerValues") return;
      const tr = el("tr", "", stb); el("td", "", tr, row[1]);
      const td = el("td", "", tr, v == null ? "not set" : typeof v === "number" ? num(v, 4) + (row[2] ? " " + row[2] : "") : v === true ? "on" : v === false ? "off" : String(v));
      if (assumed[row[0]]) el("small", "", td, "assumed: the job did not set it");
    });
  }
  function showLog(result) {
    const ol = $("log"); ol.textContent = "";
    const log = result.log || [];
    if (!log.length) { el("li", "none", ol, "Nothing yet. MessageOut and ShowVar write here."); return; }
    log.slice(0, 300).forEach(function (e) { const li = el("li", "", ol); el("span", "", li, e.line ? "line " + e.line : ""); li.append(e.text); });
    if (log.length > 300) el("li", "none", ol, (log.length - 300) + " more lines are not shown.");
  }

  /* ------------------------------------------------------------------------- lessons --- */
  const stepsNav = $("steps");
  // the lesson after this one in the list of all tracks: after the last lesson of a track comes the first of the next
  function nextOf(l) { return L.lessons[L.lessons.indexOf(l) + 1] || null; }
  function lessonButton(parent, l, text) {
    const b = el("button", state.done[l.id] ? "done" : "", parent, text); b.type = "button";
    b.title = l.title; b.dataset.lesson = l.id;
    b.addEventListener("click", function () { openLesson(l.id); });
    return b;
  }
  function renderSteps() {
    stepsNav.textContent = "";
    L.tracks.forEach(function (t) {
      const g = el("div", "lab-track", stepsNav); g.setAttribute("role", "group"); g.setAttribute("aria-label", t.title); g.dataset.track = t.id;
      el("b", "", g, t.title).title = t.note;
      t.lessons.forEach(function (l) {
        const b = lessonButton(g, l, String(l.number));
        b.setAttribute("aria-label", t.title + ", lesson " + l.number + ": " + l.title + (state.done[l.id] ? " (passed)" : ""));
        if (state.lesson === l.id) b.setAttribute("aria-current", "true");
      });
      const n = t.lessons.filter(function (l) { return state.done[l.id]; }).length;
      el("span", "lab-count", g, n + " of " + t.lessons.length).title = "lessons passed";
    });
    const f = el("button", "free", stepsNav, "Free play"); f.type = "button"; f.dataset.lesson = "free";
    if (state.lesson === "free") f.setAttribute("aria-current", "true");
    f.addEventListener("click", function () { openFree(); });
    // on a narrow screen a track is wider than the page: bring the open lesson into sight
    stepsNav.querySelectorAll(".lab-track [aria-current]").forEach(function (b) { const g = b.parentNode; g.scrollLeft = b.offsetLeft - g.offsetLeft - g.clientWidth / 2; });
    renderNeeds();
  }
  // the lessons to do first, with a tick on those that are passed
  function renderNeeds() {
    const l = lessonNow(), box = $("lesson-needs"), list = l && l.needs ? l.needs.map(function (id) { return L.lessons.filter(function (x) { return x.id === id; })[0]; }) : [];
    box.textContent = ""; box.hidden = !list.length;
    if (!list.length) return;
    const open = list.filter(function (x) { return !state.done[x.id]; }).length;
    el("span", "", box, open ? "Builds on:" : "Builds on what you have passed:");
    list.forEach(function (x) {
      const b = lessonButton(box, x, trackOf(x).title + " " + x.number);
      b.setAttribute("aria-label", b.textContent + ": " + x.title + (state.done[x.id] ? " (passed)" : ""));
    });
  }
  function renderBrief() {
    const l = lessonNow(), free = !l;
    $("lesson-kicker").textContent = free ? "No task, no check" : trackOf(l).title + ", lesson " + l.number + " of " + trackOf(l).lessons.length;
    $("lesson-title").textContent = free ? "Free play" : l.title;
    $("lesson-goal").textContent = free ? "Write anything the subset knows. Load an example, change it, break it, and read what the report says. Your job is kept in this browser, and Copy link under the editor makes an address that opens it anywhere." : l.goal;
    $("lesson-physics").textContent = free ? "Good questions to ask the simulator: what is the thinnest line that still stays? How close can two of them be? What is the steepest overhang that holds? How much power does a dense block need, compared with a single line? Its answers are those of a simplified model; the questions are the ones to take to the real machine." : l.physics;
    const mod = $("lesson-module"); mod.textContent = "";
    if (!free && l.module) { mod.append("The course module that teaches this: "); const a = el("a", "", mod, l.module.title); a.href = "../" + l.module.href; mod.append("."); }
    $("lesson-note").hidden = !(l && l.note); $("lesson-note").textContent = l && l.note || "";
    renderFigure(l); renderSizes(l);
    $("physics-h").textContent = free ? "What to ask the simulator" : l.track !== "basics" ? "Why it is built this way" : "The physics of this lesson";
    $("sections").hidden = !(free || l.track !== "basics" || l.view); sec.touched = {};
    $("free-examples").hidden = !free;
    $("lesson-steps").hidden = free; $("lesson-actions").hidden = free;
    $("lesson-hints").textContent = ""; state.hints = 0;
    $("lesson-hint").disabled = false; $("lesson-hint").textContent = "Give me a hint";
    $("lesson-next").hidden = true;
    $("lesson-steps").textContent = ""; $("lesson-verdict").textContent = ""; $("lesson-verdict").className = "lab-verdict";
  }
  // the drawing of a lesson: one or more small SVG pictures from the lesson file, and a caption
  function renderFigure(l) {
    const box = $("lesson-figure"), f = l && l.figure;
    box.hidden = !f; box.textContent = "";
    if (!f) return;
    const row = el("div", "lab-panels", box);
    f.panels.forEach(function (p) { const one = el("div", "lab-panel", row); el("h4", "", one, p.title); const pic = el("div", "", one); pic.innerHTML = p.svg; });
    el("figcaption", "", box, f.caption);
  }
  // the sizes of a lesson beside those of the real part, each with the mark of its origin
  const MARKS = { text: "given in the text", figure: "read from a figure", chosen: "chosen by us" };
  function renderSizes(l) {
    const box = $("lesson-sizes"), list = l && l.sizes;
    box.hidden = !list; box.textContent = "";
    if (!list) return;
    el("h3", "", box, "The real part and yours");
    const table = el("table", "", el("div", "lab-scroll", box)), head = el("tr", "", el("thead", "", table)), body = el("tbody", "", table);
    ["", "Real base", "Here", "Real size is"].forEach(function (t) { el("th", "", head, t).scope = "col"; });
    list.forEach(function (r) {
      const tr = el("tr", "", body), unit = r[5] == null ? " µm" : r[5];
      el("th", "", tr, r[0]).scope = "row"; el("td", "", tr, r[1] + unit); el("td", "", tr, r[2] + unit);
      el("span", "", el("td", "", tr), MARKS[r[3]] + (r[4] ? ", p. " + r[4] : "")).dataset.mark = r[3];
    });
    el("p", "lab-fine", box, "Pages of A. Bayazeed, bachelor thesis, TU Kaiserslautern, 2020. Sizes read from a figure are 5 to 10 % or 2 to 3 µm uncertain. Your sizes are chosen by us, mostly 1 : 10. The script is new, not the one of the thesis.");
  }
  function showGrade() {
    const l = lessonNow(), ul = $("lesson-steps"), verdict = $("lesson-verdict");
    if (!l || !study) { grade = null; return; }
    grade = L.grade(l, study);
    const m = l.machine, standard = study.objective === m.objective && study.resist === m.resist;
    ul.textContent = "";
    grade.steps.forEach(function (q) { const li = el("li", q.ok ? "ok" : "", ul, q.text); li.dataset.ok = q.ok ? "1" : "0"; });
    let message = grade.message, pass = grade.pass;
    if (pass && !standard) { pass = false; message = "This would pass, but the lesson is made for another machine: " + Sim.objectives[m.objective].name + " with " + Sim.resists[m.resist].name + ". Set both back to count it."; }
    const own = ed.value.trim() !== l.solution.trim();
    if (pass && !own) message = "This is the stored solution, and it passes. Change something and find your own way: the lesson counts as passed when your own job does it. " + (l.next || "");
    verdict.textContent = message;
    verdict.className = "lab-verdict" + (pass ? " pass" : "");
    verdict.dataset.pass = pass ? "1" : "0";
    if (pass && own && !state.done[l.id]) { state.done[l.id] = true; save(); renderSteps(); }
    const next = nextOf(l), b = $("lesson-next");
    b.hidden = !(pass && next);
    b.textContent = next && next.track !== l.track ? "Go on: " + trackOf(next).title : "Next lesson";
  }
  $("lesson-hint").addEventListener("click", function () {
    const l = lessonNow(); if (!l) return;
    if (state.hints < l.hints.length) { el("li", "", $("lesson-hints"), l.hints[state.hints]); state.hints++; }
    if (state.hints >= l.hints.length) { this.disabled = true; this.textContent = "No more hints"; } else this.textContent = "Another hint";
  });
  $("lesson-reset").addEventListener("click", function () { const l = lessonNow(); if (l) { ed.set(l.starter); run({ play: true }); } });
  $("lesson-solution").addEventListener("click", function () { const l = lessonNow(); if (l) { ed.set(l.solution); run({ play: true }); } });
  $("lesson-next").addEventListener("click", function () { const l = lessonNow(), next = l && nextOf(l); if (next) { openLesson(next.id); $("lessons").scrollIntoView({ block: "start" }); } });

  function setMachine(objective, resist) {
    if (objective && Sim.objectives[objective]) state.objective = objective;
    if (resist && Sim.resists[resist]) state.resist = resist;
    machineNote();
  }
  /** Open a lesson by id or number. script: load this text instead of the kept one. */
  function openLesson(which, script) {
    const l = L.lessons.filter(function (x) { return x.id === which || String(x.number) === String(which); })[0];
    if (!l) return Promise.resolve(null);
    state.lesson = l.id; look = l.look || null;
    setMachine(l.machine.objective, l.machine.resist);
    renderSteps(); renderBrief();
    ed.set(typeof script === "string" ? script : typeof state.scripts[l.id] === "string" ? state.scripts[l.id] : l.starter);
    return run({ play: "auto" });
  }
  function openFree(script, machine) {
    state.lesson = "free";
    if (machine) setMachine(machine.objective, machine.resist);
    renderSteps(); renderBrief();
    ed.set(typeof script === "string" ? script : typeof state.scripts.free === "string" ? state.scripts.free : L.examples[0].script);
    return run({ play: "auto" });
  }
  // the examples of free play
  (function () {
    const ul = $("examples");
    L.examples.forEach(function (x) {
      const b = el("button", "", el("li", "", ul)); b.type = "button"; b.dataset.example = x.id;
      el("b", "", b, x.title); el("span", "", b, x.note);
      b.addEventListener("click", function () { openFree(x.script, { objective: x.objective || "63x", resist: x.resist || "ip-dip" }); $("editor").scrollIntoView({ block: "nearest" }); });
    });
  })();

  /* --------------------------------------------------------------------------- links --- */
  // #lesson=4 (a basic lesson)   #lesson=wg-block (any lesson by its id)   #example=woodpile   #script=<base64url of the UTF-8 text>   (and the player's #gwl=<url-encoded text>)
  function toBase64Url(textValue) {
    const bytes = new TextEncoder().encode(textValue); let bin = "";
    for (let i = 0; i < bytes.length; i += 8192) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 8192));
    return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }
  function fromBase64Url(code) {
    try {
      const b64 = code.replace(/-/g, "+").replace(/_/g, "/"), bin = atob(b64 + "===".slice((b64.length + 3) % 4));
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      return new TextDecoder("utf-8", { fatal: false }).decode(bytes);
    } catch (e) { return null; }
  }
  function readHash() {
    const q = {};
    String(location.hash || "").replace(/^#/, "").split("&").forEach(function (part) {
      const i = part.indexOf("="); if (i > 0) q[part.slice(0, i)] = part.slice(i + 1);
    });
    const dec = function (v) { try { return decodeURIComponent(v); } catch (e) { return v; } };
    const machine = { objective: q.objective ? dec(q.objective) : null, resist: q.resist ? dec(q.resist) : null };
    if (q.lesson) return { lesson: dec(q.lesson) };
    if (q.example) { const x = L.examples.filter(function (e) { return e.id === dec(q.example); })[0]; if (x) return { script: x.script, machine: { objective: machine.objective || x.objective || "63x", resist: machine.resist || x.resist || "ip-dip" } }; return null; }
    if (q.script) { const t = fromBase64Url(q.script); if (t != null) return { script: t, machine: machine }; return null; }
    if (q.gwl != null) return { script: dec(q.gwl), machine: machine };
    return null;
  }
  function openFromHash() {
    const h = readHash();
    if (!h) return null;
    if (h.lesson) { const l = L.lessons.filter(function (x) { return x.id === h.lesson || String(x.number) === String(h.lesson); })[0]; return l ? openLesson(l.id) : null; }
    return openFree(h.script, { objective: h.machine.objective || "63x", resist: h.machine.resist || "ip-dip" });
  }
  function link() {
    return location.href.replace(/#.*$/, "") + "#script=" + toBase64Url(ed.value) + "&objective=" + encodeURIComponent(state.objective) + "&resist=" + encodeURIComponent(state.resist);
  }
  $("copy-link").addEventListener("click", function () {
    const url = link(), input = $("link"), status = $("copy-state");
    input.hidden = false; input.value = url;
    try { history.replaceState(null, "", url); } catch (e) { /* file:// in some browsers: the field still has it */ }
    const manual = function () { input.focus(); input.select(); status.textContent = "Copy the address from the field."; };
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(url).then(function () { status.textContent = "Copied. The address opens this job."; }, manual);
      else manual();
    } catch (e) { manual(); }
  });
  window.addEventListener("hashchange", function () { openFromHash(); });

  /* --------------------------------------------------------------------------- start --- */
  machineNote();
  let first = null;
  try { first = openFromHash(); } catch (e) { first = null; }
  if (!first) first = state.lesson === "free" ? openFree() : openLesson(state.lesson);

  window.PrintLabPage = {
    ready: Promise.resolve(first).then(function () { return true; }),
    run: run,
    setScript: function (t) { ed.set(String(t)); },
    getScript: function () { return ed.value; },
    openLesson: openLesson, openFree: openFree, link: link,
    lessons: L,
    get study() { return study; },
    get grade() { return grade; },
    get state() { return state; },
    get player() { return player; },
    editor: ed,
  };
})();
