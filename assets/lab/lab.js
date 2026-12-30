/* The print lab page (lab/index.html): the editor, the run, the panels, the lessons, the links.
 *
 * Needs, in this order: common.js, plot.js, stage3d.js, lab/gwl.js, lab/sim.js, lab/player.js,
 * lab/waveguide-lessons.js, lab/lessons.js, lab/export.js (without the last one the page runs, but makes no files for
 * a real machine), lab/group.js, lab/group-waveguides.js, lab/group-others.js (the structures of the group; without
 * them the menu of free play holds the practice pieces only). Everything works from file://; nothing is fetched and nothing is sent.
 *
 * One run of the job:
 *   LabLessons.begin(script)        GWL.run and PrintSim.plan: problems, variables, log at once
 *   player.load({ result, job })    the 3D picture of exactly that run
 *   field.addUntil(...) in slices   the dose field, without blocking the page
 *   LabLessons.finish(study)        development and what became of every line:
 *                                   the report, the numbers, the dose chart, the lesson's check,
 *                                   and the two sections (all lessons but most basic ones, and free play)
 *
 * Three ways a run can end:
 *   it ran to its end                    everything above
 *   it stopped before its end            (an error on a late line, or a limit of the simulator) the same, for what was
 *                                        written up to there: study.partial; the report says where and why it stopped
 *   an error before anything was written the last job that ran stays on the page: its picture (player.showProblem
 *                                        lays the message over it), its report and its numbers, each marked as such
 *
 * Free play has a machine of its own (state.free): objective, resist, a calibration, the files its job includes.
 * Every run starts from it; a job chooses between the two 63× objectives for its own run only (jobChooses), what a
 * link or an example names holds for the visit (visit), and commands the simulator does not know are
 * skipped with a warning (lenient). Lessons keep their machine, are strict and have no files.
 *
 * For tests and for the curious: window.PrintLabPage
 *   .ready (a promise)  .run({ play }) -> promise of the study  .setScript(text)  .getScript()
 *   .study  .grade  .state  .player  .openLesson(id or number)  .openFree(script, machine)  .link()
 *   .shown  .stale  .held  .choice  .channels  .outcome  .addFiles({ name: text })  .removeFile(name)
 *   .openStructure(id)  .structure (the structure of the group that the job in free play came from, or null)
 *   .real { made: the last file that was made, settle() -> promise of the study of the text in the editor }
 */
(function () {
  "use strict";
  const $ = function (id) { return document.getElementById(id); };
  const G = window.GWL, Sim = window.PrintSim, L = window.LabLessons, PL = window.PrintLab, GROUP = window.DLWGroup || null;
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

  /* A browser draws nothing while a script works, so a message that is only set is not seen before the work is done.
     Resolves when the page as it stands now has been drawn: what takes long waits for it (see longJob, and the paste
     of a long job into the editor). In the background nothing is drawn, and nothing waits. */
  function afterPaint() {
    return new Promise(function (resolve) {
      if (document.hidden || !window.requestAnimationFrame) { setTimeout(resolve, 0); return; }
      window.requestAnimationFrame(function () { setTimeout(resolve, 0); });
      setTimeout(resolve, 1500);                             // (hidden meanwhile)
    });
  }

  /* ------------------------------------------------------------------------- storage --- */
  // Progress and scripts are kept in localStorage when the browser allows it; the page works
  // the same without (private windows, file:// in some browsers).
  const KEY = "dlw-print-lab";
  const store = {
    read: function () { try { const v = JSON.parse(window.localStorage.getItem(KEY) || "null"); return v && typeof v === "object" && !Array.isArray(v) ? v : {}; } catch (e) { return {}; } },
    write: function (v) { try { window.localStorage.setItem(KEY, JSON.stringify(v)); return true; } catch (e) { return false; /* not kept: fine */ } },
  };
  const kept = store.read();
  const plain = function (v) { return v && typeof v === "object" && !Array.isArray(v) ? v : null; };
  const texts = function (v) { const out = {}; if (plain(v)) Object.keys(v).forEach(function (k) { if (typeof v[k] === "string") out[k] = v[k]; }); return out; };
  // a power in percent that a visitor, a link or the store named: a number above 0 (the damage limit of a resist
  // can lie above 100 %), or null
  function percent(v) {
    if (typeof v === "string" && v.trim() !== "") v = +v;
    return typeof v === "number" && isFinite(v) && v > 0 && v <= 500 ? Math.round(v * 100) / 100 : null;
  }
  // the files a job can include, { name: text }: names without folders, texts only
  function cleanFiles(v) {
    const out = {};
    if (plain(v)) Object.keys(v).forEach(function (k) {
      const name = String(k).replace(/^.*[\\/]/, "").trim();
      if (name && typeof v[k] === "string") out[name] = v[k];
    });
    return out;
  }
  /* Free play has a machine of its own: its BASE. It is stored with the free-play job, comes back with it, and is
     never taken from a lesson. Nothing a job does changes it, and what a link or an example names is not written
     into it (that holds for the visit only: see `visit` at jobChooses):
       objective, resist   63× dip-in with IP-Dip, or what the visitor chose in the menus
       hand                { invert, by: "hand" } while an objective chosen in the menu holds against the job; invert
                           is what the script said about InvertZAxis then (invertKey: "1", "0", "none" ...), and
                           between the two 63× objectives the choice holds until that changes. null: the base
                           objective is 63× dip-in, and the job may choose for one run (see jobChooses)
       files               { name: text }: what the include lines of the job load
     (The visitor's calibrations are kept beside it, per resist and objective: state.cal, see calibration.)
     Stored data of an older visit has none of this, or other things: every part is read on its own. A store of
     before version 3 may hold a machine that a job, a link or an example chose: only a choice it recorded as made
     by hand is kept, with its resist. */
  const FREE = { objective: "63x-dill", resist: "ip-dip" };
  function freeFrom(v, version) {
    const f = { objective: FREE.objective, resist: FREE.resist, hand: null, files: {} };
    if (!plain(v)) return f;
    const hand = plain(v.hand) && /^(none|[01]{1,8})$/.test(v.hand.invert) && !/^(link|example)$/.test(v.hand.by) && typeof v.objective === "string" && !!Sim.objectives[v.objective];
    if (hand) { f.objective = v.objective; f.hand = { invert: v.hand.invert, by: "hand" }; }
    if (typeof v.resist === "string" && Sim.resists[v.resist] && (hand || version >= 3)) f.resist = v.resist;
    f.files = cleanFiles(v.files);
    return f;
  }
  /* The store has a version (v). What an older version of the page wrote is read once, here:
       the jobs of the lessons, of all tracks  were written for the lessons as they were. The lessons were revised since:
                                               the basic lessons 1 to 11 were jobs for 63× oil immersion without
                                               InvertZAxis 1 and are dip-in jobs now (there such a job is written
                                               into the glass), and starters, solutions and checks changed in the
                                               tracks too, so that a job that passed then may not pass now. The
                                               stored jobs of ALL lessons are dropped, with their "Back to my job"
                                               copies, so that every lesson opens with its new starter
       the marks of the passed lessons         stay
       the job of free play                    stays (its machine: see freeFrom)
       a calibration                           belonged to the resist of free play then, with the objective that
                                               resist is made for: it is kept for that pair (see calibration)
     A store of version 3 is of the page before the structures of the group. Nine lessons (RENEWED) kept their id and
     ask for something else since then, so of these nine alone the jobs, the "Back to my job" copies and the marks are
     dropped; all other lessons stay as they are. That holds for the older stores too. And a job of free play that is,
     word for word, an example that the page had then (OLD_EXAMPLES) is no work of the visitor: free play opens with
     the structure that a first visit shows.
     One sentence says what happened, until the visitor closes it (`notice`: { moved: for how many lessons a job was
     set back, marks: how many marks were taken away, all: the store was older than version 3, free: free play held an
     old example }, kept in the store). Until then the jobs that went are kept too (`old`: [ { id, text } ]), and a button
     in the note saves them as one text file. A kept job that is a starter of its lesson, the present one or one of before
     (OLD_STARTERS), or the solution that "Show a solution" loaded, is no work of the visitor: it is not counted and not
     offered. An old starter of a lesson that stays gives way to the present one. */
  /* What is looked at in free play in place of the visitor's job (see lookAt), as it was stored: { name, kind, from,
     edited, machine, back }, or null. What a link or an example named for a visit (back.visit) ends with that visit. */
  function lookFrom(v) {
    const b = plain(v) ? plain(v.back) : null, m = plain(v) ? plain(v.machine) : null;
    if (!b || !m || !/^(file|job)$/.test(v.kind) || typeof b.lesson !== "string" || !Sim.objectives[m.objective] || !Sim.resists[m.resist]) return null;
    return { name: String(v.name || ""), kind: v.kind, from: /^(ladder|numbers|series|print)$/.test(v.from) ? v.from : "", edited: !!v.edited, own: !!v.own, machine: { objective: m.objective, resist: m.resist },
      back: { lesson: b.lesson, script: typeof b.script === "string" ? b.script : null, files: cleanFiles(b.files), powers: typeof b.powers === "string" ? b.powers : "", visit: null, look: lookFrom(b.look) } };
  }
  /* What the visitor said about the own machine: { invertZ: 0, 1 or null, header: the settings of an own job as clean lines ("" = none),
     left: short words for what was left out of that job, missed: the names of the settings among it, which a file repeats }. The store
     holds no other line of the pasted text. */
  function realFrom(v) {
    const r = plain(v) || {}, X = window.GWLExport, h = X && typeof r.header === "string" && r.header && r.header.length < 6000 ? X.header(r.header) : null;
    return { invertZ: r.invertZ === 0 || r.invertZ === 1 ? r.invertZ : null, header: h && h.ok ? h.text : "", missed: h && h.ok ? X.header({ text: h.text, missed: r.missed }).missed : [],
      left: h && h.ok && Array.isArray(r.left) ? r.left.filter(function (t) { return typeof t === "string"; }).slice(0, 10).map(function (t) { return t.slice(0, 300); }) : [] };
  }
  const STORE_VERSION = 4;
  const RENEWED = ["woodpile", "curves", "wg-bend", "wg-row", "wg-honeycomb", "wg-helix", "wg-block", "wg-select", "feet"];
  // the examples of free play up to store version 3, each as its length and a sum of its letters (textKey)
  const OLD_EXAMPLES = ("325:gf7vjj 722:1nt0kjt 395:h2wrdw 548:l5bhk3 395:1tkdao8 807:1oa44t7 810:lwrm5u 1139:b5sgb2 1351:1awzixt 3746:27jxq " +
    "261:19f1d4s 172:1ufz8md 705:ftbv4n 327:1bjhzhv 496:yq4zub 646:bxepa6 330:1htkec0 293:1imdogs 833:e6d655 754:1v8jzgb 1132:99vadj 1109:alk2d0 3571:1umnn4s").split(" ");
  function textKey(text) { const t = String(text).trim(); let h = 2166136261; for (let i = 0; i < t.length; i++) h = Math.imul(h ^ t.charCodeAt(i), 16777619) >>> 0; return t.length + ":" + h.toString(36); }
  const isOldExample = function (t) { return typeof t === "string" && t.length < 5000 && OLD_EXAMPLES.indexOf(textKey(t)) >= 0; };
  // the starters that the lessons had up to store version 3: a browser stores the job of every lesson that was opened, also when nobody touched it
  const OLD_STARTERS = ("357:1v9eiru 414:1221bel 266:1uoj0js 250:1vzo11z 156:1tgzlnc 184:b6r6kj 672:1jrjj9z 381:b02pko 421:ivibdu 130:ma57kl 726:1shesyh 707:18ap7jt " +
    "584:1p0yv9v 938:15d5dba 1057:1s6vip5 873:1feeabg 2532:1l9y78b 3172:1m6olsp 778:opcf2x 439:1ozk61u 829:18tvsfs 968:1x2vxbw 928:19svel8 1275:16ghir0 2206:1mu2o07 687:koz7di " +
    "435:mt4p0h 701:32fazq 594:1xu4jw7 971:1ylev74 1128:1fdip70 805:j2goav 2655:1wrga7i 3364:572z6e 1325:1bf61bb 2105:18hd575").split(" ");
  const isOldStarter = function (t) { return typeof t === "string" && t.length < 5000 && OLD_STARTERS.indexOf(textKey(t)) >= 0; };
  const oldFrom = function (v) { return (Array.isArray(v) ? v : []).filter(function (q) { return plain(q) && typeof q.id === "string" && typeof q.text === "string" && q.text.trim(); }).map(function (q) { return { id: q.id, text: q.text }; }); };
  const version = Object.keys(kept).length > 0 ? +kept.v || 0 : STORE_VERSION;
  const older = version < 3;               // (older than the revision of all lessons: everything it kept of them goes)
  let notice = plain(kept.notice) && (kept.notice.moved > 0 || kept.notice.marks > 0) ?
    { moved: Math.round(+kept.notice.moved) || 0, marks: Math.round(+kept.notice.marks) || 0, all: version < 4 || !!kept.notice.all, free: !!kept.notice.free } : null;
  if (version < 4) {
    const jobs = plain(kept.scripts) || {}, mine = plain(kept.own) || {}, marks = plain(kept.done) || {}, given = plain(kept.given) || {};
    const gone = L.lessons.filter(function (l) { return older || RENEWED.indexOf(l.id) >= 0; });
    const old = [];
    const dropped = gone.filter(function (l) {
      const n = old.length, job = jobs[l.id];
      if (typeof mine[l.id] === "string" && mine[l.id].trim()) old.push({ id: l.id, text: mine[l.id] });
      if (typeof job === "string" && job.trim() && job !== mine[l.id] && job.trim() !== l.starter.trim() && !given[l.id] && !isOldStarter(job)) old.push({ id: l.id, text: job });
      delete jobs[l.id]; delete mine[l.id]; delete given[l.id];
      return old.length > n;
    }).length;
    Object.keys(jobs).forEach(function (id) { if (id !== "free" && isOldStarter(jobs[id])) delete jobs[id]; });
    kept.old = old;
    const taken = RENEWED.filter(function (id) { const had = !!marks[id]; delete marks[id]; return had; }).length;
    const example = isOldExample(jobs.free);
    if (example) delete jobs.free;
    kept.scripts = jobs; kept.own = mine; kept.done = marks; kept.given = older ? {} : given;
    if (dropped || taken) notice = { moved: dropped, marks: taken, all: older, free: example };
    else if (older) notice = null;
  }
  /* The visitor's own jobs of free play that had to make room for a structure, a practice piece or a link (see
     keepMine): [ { text, visit } ], the newest last. visit: the machine that held then, or null for free play's own. */
  const MINE_MAX = 5;
  function mineFrom(v) {
    return (Array.isArray(v) ? v : []).filter(function (m) { return plain(m) && typeof m.text === "string" && m.text.trim(); }).slice(-MINE_MAX).map(function (m) {
      const w = plain(m.visit), ok = w && Sim.objectives[w.objective] && Sim.resists[w.resist];
      return { text: m.text, visit: ok ? { objective: w.objective, resist: w.resist, sticky: !!w.sticky, invert: String(w.invert), by: /^(link|example|structure|file|job)$/.test(w.by) ? w.by : "link" } : null };
    });
  }
  const state = {
    lesson: typeof kept.lesson === "string" ? kept.lesson : L.lessons[0].id,   // a lesson id, or "free"
    scripts: plain(kept.scripts) || {},
    done: plain(kept.done) || {},
    own: texts(kept.own),            // per lesson: the learner's job that "Start this lesson again" or "Show a solution" replaced
    given: plain(kept.given) || {},  // per lesson: true while its job is the solution that "Show a solution" loaded, untouched
    cal: calsFrom(kept, older),      // the visitor's calibrations, per resist and objective (see calibration)
    free: freeFrom(kept.free, +kept.v || 0),
    mine: mineFrom(kept.mine),       // free play: the visitor's own jobs that made room for another one (see keepMine)
    mineStored: Infinity,            // how many of them the browser took at the last save (the newest first)
    old: notice ? oldFrom(kept.old) : [],      // the jobs of lessons that were renewed, until the note about them is closed
    linked: typeof kept.linked === "string" ? kept.linked.slice(0, 40) : "",      // the key of the job in free play when a link brought it (textKey)
    real: realFrom(kept.real),       // the z setting and the header of the visitor's machine (see "print it for real")
    look: typeof (plain(kept.scripts) || {}).free === "string" ? lookFrom(kept.look) : null,
    objective: FREE.objective, resist: FREE.resist, hints: 0,   // the machine in use for this run: the lesson's, or free play's (its base, or what the job chose)
    filesKept: true,
  };
  if (state.lesson !== "free" && !L.lessons.some(function (l) { return l.id === state.lesson; })) state.lesson = L.lessons[0].id;
  function save() {
    const all = { v: STORE_VERSION, lesson: state.lesson, scripts: state.scripts, done: state.done, own: state.own, given: state.given, cal: state.cal, free: state.free };
    if (notice) all.notice = notice;
    if (state.real.invertZ !== null || state.real.header) all.real = state.real;
    if (state.look) all.look = state.look;
    if (state.mine.length) all.mine = state.mine;
    if (state.old.length) all.old = state.old;
    if (state.linked) all.linked = state.linked;
    state.filesKept = store.write(all);
    if (!state.filesKept && all.old) { delete all.old; state.filesKept = store.write(all); }
    // (the jobs that wait give way first when it is more than the browser keeps for a page: the oldest, then all of them)
    while (!state.filesKept && all.mine) { if (all.mine.length > 1) all.mine = all.mine.slice(1); else delete all.mine; state.filesKept = store.write(all); }
    state.mineStored = all.mine ? all.mine.length : 0;
    sayKept();
    // a made file that is too large to be kept: the job that waits for it is kept in its place
    if (!state.filesKept && state.look && state.look.kind === "file") {
      const b = state.look.back;
      if (b.look) all.look = b.look; else delete all.look;
      all.scripts = Object.assign({}, state.scripts); if (b.script === null) delete all.scripts.free; else all.scripts.free = b.script;
      all.free = Object.assign({}, state.free, { files: b.files });
      store.write(all);
      return;
    }
    if (state.filesKept || !Object.keys(state.free.files).length) return;
    // more than the browser keeps for a page: everything but the included files is kept
    all.free = Object.assign({}, state.free, { files: {} });
    store.write(all);
  }
  const isFree = function () { return state.lesson === "free"; };
  const trackOf = function (l) { return L.tracks.filter(function (t) { return t.id === l.track; })[0]; };
  const lessonNow = function () { return L.lessons.filter(function (l) { return l.id === state.lesson; })[0] || null; };
  // What became of the jobs of an older store: said in one note at the top of the page until the visitor closes it.
  function noticeText(n) {
    const lessons = function (k) { return k + (k === 1 ? " lesson" : " lessons"); }, one = n.moved === 1;
    const jobs = one ? "the job this browser kept for one lesson was set back to the new starter of that lesson" : "the jobs this browser kept for " + n.moved + " lessons were set back to the new starters of those lessons";
    if (!n.all) return "Nine lessons are new: they build structures that the group really made, and they ask for something else than before. So " +
      (n.moved ? (one ? "your job in one of them was" : "your jobs in " + n.moved + " of them were") + " set back to the new starter" + (n.marks ? ", and " : "") : "") +
      (n.marks ? (n.marks === 1 ? "the mark of one that you had passed was" : "the marks of " + n.marks + " that you had passed were") + " taken away" : "") + "; the other lessons " + (n.free ? "stay as they were, and free play opens with a structure of the group." : "and the job of free play stay as they were.");
    return "The lessons were revised, and all of them are jobs for the dip-in machine now (63× dip-in objective, IP-Dip, InvertZAxis 1 in the header), so " + (n.moved ? jobs + "; " : "") +
      (n.marks ? lessons(n.marks) + " that you had passed " + (n.marks === 1 ? "asks for something else now and waits" : "ask for something else now and wait") + " to be passed again, the other marks stay" : "the lessons you passed stay passed") + (n.free ? ", and free play opens with a structure of the group." : ", and the job of free play is kept.");
  }
  // the jobs that went, in one text: each under the name of its lesson
  function oldText() {
    return state.old.map(function (q) {
      const l = L.lessons.filter(function (x) { return x.id === q.id; })[0], t = l && trackOf(l);
      return "% ======== Your old job for " + (l ? (t ? t.title + ", " : "") + "lesson " + l.number + ": " + l.title : "the lesson " + q.id) + " ========\n\n" + q.text.replace(/\s+$/, "") + "\n";
    }).join("\n\n");
  }
  (function () {
    const box = $("store-note"), close = $("store-note-close"), jobs = $("store-note-old"), file = $("store-note-save");
    if (!box || !close) return;
    const show = function () {
      box.hidden = !notice;
      if (!notice) return;
      $("store-note-text").textContent = noticeText(notice);
      box.dataset.moved = String(notice.moved);
      if (jobs) jobs.hidden = !state.old.length;
    };
    close.addEventListener("click", function () { notice = null; state.old = []; save(); show(); });
    if (file) file.addEventListener("click", function () {
      const f = { name: "my-old-lesson-jobs.txt", type: "text/plain", text: oldText() };
      saveFile(f);
      $("store-note-said").textContent = "Given to your browser to save: " + f.name + ".";
    });
    show();
  })();

  /* -------------------------------------------------------------------------- editor --- */
  const ed = (function () {
    const box = $("editor"), text = $("ed-text"), paint = $("ed-paint"), gutter = $("ed-gutter"), nowBar = $("ed-now");
    let marks = {}, open = null, now = null, lines = 1, leaveNext = false;
    // the mark of a line: of the last run, or "open" for the line that is being typed and has not run yet (setOpen)
    const markOf = function (n) { return open && open.line === n ? open : marks[n]; };
    const listeners = { input: [], caret: [], run: [], reading: [] };
    const fire = function (name, v) { listeners[name].forEach(function (fn) { fn(v); }); };
    const lh = function () { return parseFloat(getComputedStyle(box).getPropertyValue("--lh")) || 20; };
    const padTop = 10;

    /* The painted copy and the line numbers. A job of up to FULL lines is drawn whole: one element per line, in the
       painted copy and in the gutter. A longer job (a generated one has a hundred thousand lines and more) is drawn
       only where it is looked at: the lines in view and AROUND lines above and below them, between two blocks that
       hold the place of the rest (`win` names the lines drawn). Otherwise every key would build an element for
       every line of the job, and the page would stand still for seconds. The textarea always holds the whole text. */
    const FULL = 1500, AROUND = 50, EDGE = 12;
    let win = null;             // { a, b }: the lines a + 1 to b are drawn (a long job); null: all of them
    const lineHtml = function (n, raw, tk) {
      const mark = markOf(n);
      let inner = "";
      if (tk && tk.length) {
        for (let j = 0; j < tk.length; j++) inner += tk[j].kind === "space" ? esc(tk[j].text) : '<span class="tk-' + tk[j].kind + '">' + esc(tk[j].text) + "</span>";
      } else inner = esc(raw);
      return '<span class="l' + (mark ? " " + mark.level : "") + '"><span class="t">' + inner + "</span></span>";
    };
    // the lines in view, with AROUND more on each side: [a, b), counted from 0
    function inView() {
      const h = lh(), a = Math.max(0, Math.floor((text.scrollTop - padTop) / h) - AROUND);
      return { a: Math.min(a, Math.max(0, lines - 1)), b: Math.min(lines, Math.ceil((text.scrollTop + text.clientHeight) / h) + AROUND) };
    }
    function render() {
      const value = text.value;
      let n = 1;
      for (let i = value.indexOf("\n"); i >= 0; i = value.indexOf("\n", i + 1)) n++;
      lines = n;
      if (lines <= FULL) {
        let tokens = null;
        if (value.length < 200000) { try { tokens = G.tokenize(value); } catch (e) { tokens = null; } }
        const raw = value.split("\n");
        let html = "";
        for (let i = 0; i < raw.length; i++) html += lineHtml(i + 1, raw[i], tokens && tokens[i]);
        win = null;
        paint.innerHTML = html;
      } else {
        win = inView();
        // where the first and the last of these lines stand in the text
        let from = 0, to = value.length;
        for (let i = 0, at = 0; i < win.b; i++) { if (i === win.a) from = at; const k = value.indexOf("\n", at); if (k < 0) break; if (i === win.b - 1) to = k; at = k + 1; }
        const part = value.slice(from, to), raw = part.split("\n"), h = lh();
        let tokens = null, html = "";
        try { tokens = G.tokenize(part); } catch (e) { tokens = null; }
        for (let i = 0; i < raw.length; i++) html += lineHtml(win.a + i + 1, raw[i], tokens && tokens[i]);
        // (the block above is as wide as the widest line of the job, so that the copy scrolls sideways as far as the text does)
        const wide = Math.max(0, text.scrollWidth - 24);
        paint.innerHTML = '<span class="pad" style="height:' + win.a * h + "px;width:" + wide + 'px"></span>' + html + '<span class="pad" style="height:' + (lines - win.b) * h + 'px"></span>';
      }
      renderGutter();
      sync();
    }
    function gutterRow(d, n) {
      const mark = markOf(n);
      if (mark) { d.dataset.level = mark.level; d.title = mark.text; if (mark.routine) d.dataset.routine = "1"; else delete d.dataset.routine; }
      else if (d.dataset.level) { delete d.dataset.level; delete d.dataset.routine; d.removeAttribute("title"); }
      d.classList.toggle("now", now === n);
    }
    function renderGutter() {
      // (a job of a thousand lines and more gets a wider gutter, so that the numbers never run into the marks)
      gutter.dataset.digits = lines > 99999 ? "6" : lines > 9999 ? "5" : lines > 999 ? "4" : "3";
      if (win) {
        const h = lh(), frag = document.createDocumentFragment();
        el("div", "pad", frag).style.height = win.a * h + "px";
        for (let i = win.a + 1; i <= win.b; i++) gutterRow(el("div", "", frag, String(i)), i);
        el("div", "pad", frag).style.height = (lines - win.b) * h + "px";
        gutter.textContent = ""; gutter.dataset.window = win.a + "-" + win.b;
        gutter.append(frag);
        return;
      }
      if (gutter.children.length !== lines || gutter.dataset.window) {
        gutter.textContent = ""; delete gutter.dataset.window;
        const frag = document.createDocumentFragment();
        for (let i = 1; i <= lines; i++) el("div", "", frag, String(i));
        gutter.append(frag);
      }
      for (let i = 0; i < lines; i++) gutterRow(gutter.children[i], i + 1);
    }
    function sync() {
      // a long job: when the lines in view come near the end of what is drawn, the lines around them are drawn
      if (win) { const v = inView(); if ((v.a + AROUND < win.a + EDGE && win.a > 0) || (v.b - AROUND > win.b - EDGE && win.b < lines)) { render(); return; } }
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
    /* A long paste (a generated job of a hundred thousand lines). The browser takes seconds to put such a text into a
       text box by itself, and nothing can be said before it is done. So the page does it: it says that it reads the
       lines, and puts them in when that has been drawn, by a way that takes about half the time. That way is not in
       the browser's own list of steps to undo, so Ctrl+Z right after it is the page's too (`pasted`). */
    const LONG_PASTE = 200000;                               // characters
    let pasted = null;                                       // { was, from, to, now }: the last long paste, while it can be undone
    text.addEventListener("paste", function (e) {
      const str = e.clipboardData ? e.clipboardData.getData("text/plain") : "";
      if (str.length < LONG_PASTE) return;
      e.preventDefault();
      let n = 1;
      for (let i = str.indexOf("\n"); i >= 0; i = str.indexOf("\n", i + 1)) n++;
      fire("reading", n);
      afterPaint().then(function () {
        const was = text.value, from = text.selectionStart, to = text.selectionEnd;
        text.setRangeText(str, from, to, "end");
        pasted = { was: was, from: from, to: to, now: text.value };
        text.dispatchEvent(new Event("input", { bubbles: true }));
      });
    });
    text.addEventListener("keydown", function (e) {
      if (!pasted || !(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey || String(e.key).toLowerCase() !== "z") return;
      const p = pasted;
      if (text.value !== p.now) return;                      // (something was typed since: the browser undoes that first)
      e.preventDefault(); pasted = null;
      text.value = p.was; text.setSelectionRange(p.from, p.to);
      text.dispatchEvent(new Event("input", { bubbles: true }));
    });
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
      get lines() { return lines; },                      // how many lines the job has
      get window() { return win; },                       // { a, b }: the lines drawn of a long job; null: all are drawn
      set: function (v) { pasted = null; text.value = v; text.scrollTop = 0; text.scrollLeft = 0; text.setSelectionRange(0, 0); now = null; open = null; render(); },
      setMarks: function (problems) {
        marks = {};
        const rank = { error: 3, warning: 2, note: 1 };
        (problems || []).forEach(function (p) {
          const n = p.mainLine || p.line;
          if (!n || (p.file && !p.mainLine)) return;
          const text0 = p.message + (p.hint ? " " + p.hint : "");
          // (a line whose messages are all routine gets a fainter mark)
          if (!marks[n] || rank[p.level] > rank[marks[n].level]) marks[n] = { level: p.level, text: text0, routine: !!p.routine && (!marks[n] || marks[n].routine) };
          else { marks[n].text += "\n" + text0; if (!p.routine && rank[p.level] === rank[marks[n].level]) marks[n].routine = false; }
        });
        render();
      },
      setOpen: function (n, text0) {
        const next = n ? { level: "open", line: n, text: text0 || "" } : null;
        if (!next && !open) return;
        open = next; render();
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
        let line = 1;
        for (let i = v.indexOf("\n"); i >= 0 && i < pos; i = v.indexOf("\n", i + 1)) line++;
        return { line: line, column: pos - lb[0], text: v.slice(lb[0], lb[1]) };
      },
      focus: function () { text.focus(); },
      // put a line into the job: in place of an empty line under the cursor, else as a new line below it
      insertLine: function (str) {
        const lb = lineBounds(text.selectionStart), empty = !text.value.slice(lb[0], lb[1]).trim();
        insert(empty ? str : "\n" + str, empty ? lb[0] : lb[1], lb[1]);
      },
      element: text,
    };
  })();

  /* ---------------------------------------------------------------------------- help --- */
  const refByName = {}, unsByName = {};
  G.reference.forEach(function (r) { refByName[r.name.toLowerCase()] = r; });
  (G.unsupported || []).forEach(function (r) { unsByName[r.name.toLowerCase()] = r; });
  const helpBox = $("help");
  let helpKey = "";
  /* One example line for every command of the subset. The lines with values are those of the tables and listings of
     assets/lab/GWL-SUBSET.md, or formed after them; a command that takes no value is its own example. The commands
     that are accepted but not simulated have none: their exact forms are not all public. */
  const EXAMPLE = {
    "%": "% a remark for the reader", "x y z": "0 0 0.5", "var": "var $height = 10", "local": "local $r = 6", "set": "set $height = $height + 0.5",
    "for": "for $i = 0 to 4", "to": "for $i = 0 to 4", "step": "for $y = -3 to 3 step 0.25", "if": "if $i == 0", "elif": "elif $i > 10", "while": "while $i < 5",
    "include": "include Marker_63x.gwl", "and": "if $i > 0 and $z >= 5", "or": "if $i == 0 or $i == 4", "not": "elif not $i > 10",
    "sin": "set $y = $r * sin($phi)", "cos": "set $x = $r * cos($phi)", "tan": "set $h = $d * tan($a)", "abs": "set $d = abs($y)", "sqrt": "set $w = sqrt($r * $r - $y * $y)",
    "pow": "set $t = 0.02 * pow(2, $i)", "mod": "set $odd = mod($i, 2)", "floor": "set $n = floor($size / $hatch)", "ceil": "set $n = ceil($size / $hatch)",
    "min": "set $a = min($x, $half)", "max": "set $a = max($x, -$half)",
    "laserpower": "LaserPower 40", "powerscaling": "PowerScaling 1.0", "multlaserpower": "MultLaserPower 1.20", "scanspeed": "ScanSpeed 10000", "exposuretime": "ExposureTime 250",
    "linenumber": "LineNumber 3", "linedistance": "LineDistance 250", "polylinemode": "PolyLineMode 2",
    "xoffset": "XOffset 0", "yoffset": "YOffset 0", "zoffset": "ZOffset 0", "addxoffset": "AddXOffset -20", "addyoffset": "AddYOffset -20", "addzoffset": "AddZOffset 0.5",
    "galvoxoffset": "GalvoXOffset -10", "galvoyoffset": "GalvoYOffset -10", "movestagex": "MoveStageX 90", "movestagey": "MoveStageY 90", "stagegotox": "StageGotoX 0", "stagegotoy": "StageGotoY 0",
    "piezogotox": "PiezoGotoX 150", "piezogotoy": "PiezoGotoY 150", "piezogotoz": "PiezoGotoZ 150", "addzdriveposition": "AddZDrivePosition 200", "findinterfaceat": "FindInterfaceAt 0.5", "invertzaxis": "InvertZAxis 1",
    "writetext": "WriteText \"20 LP\"", "textpositionx": "TextPositionX 47", "textpositiony": "TextPositionY 0", "textpositionz": "TextPositionZ 0.2", "textfontsize": "TextFontSize 6",
    "textlaserpower": "TextLaserPower 55", "textscanspeed": "TextScanSpeed 1000", "linespacingy": "LineSpacingY -12",
    "messageout": "MessageOut \"done\"", "showvar": "ShowVar $i", "wait": "Wait 0.5", "piezosettlingtime": "PiezoSettlingTime 10", "galvoacceleration": "GalvoAcceleration 1", "stagevelocity": "StageVelocity 200",
    "savemessages": "SaveMessages \"messages.txt\"", "capturephoto": "CapturePhoto \"block.tiff\"",
  };
  function exampleOf(r) { const k = r.name.toLowerCase(); return EXAMPLE[k] || (/[<\[]|\.\.\./.test(r.form || "") ? "" : r.form || r.name); }
  function showExample(entry) {
    const ex = exampleOf(entry);
    if (!ex) return;
    const p = el("p", "example", helpBox, "For example ");
    el("code", "", p, ex);
    const b = el("button", "", p, "Put it into the job"); b.type = "button"; b.title = "Adds this line under the line with the cursor";
    b.addEventListener("click", function () { ed.insertLine(ex); });
  }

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
      showExample(entry);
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
      el("p", "", helpBox, "Not a word the simulator knows. " + (isFree() ? "In free play a line that begins with such a word is skipped with a warning, and the job runs without it. " : "In a lesson that is an error; free play skips such a line with a warning. ") +
        "The list below shows what the simulator knows; a remark starts with %.");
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

  /* The searchable list of the commands. Without a search word: the commands of the subset, by group. With one:
     everything the simulator accepts, also the commands that are accepted but not simulated (marked "no effect"),
     each with an example line or with what the simulator does instead. A search word matches where a word begins:
     in the name ("offset" finds XOffset and AddZOffset, "if" finds if and not XOffset) or, after those, in the
     description. */
  (function () {
    const list = $("command-list"), search = $("command-search");
    // the words of a name: XOffset is "x" and "offset", AddZDrivePosition is "add", "z", "drive", "position"; a description is taken word by word as written
    const plain = function (t) { return String(t).toLowerCase().split(/[^a-z0-9%$]+/).filter(Boolean); };
    const words = function (t) { return plain(String(t).replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/([A-Z])([A-Z][a-z])/g, "$1 $2")); };
    // what a newcomer calls things that have no command of their own name
    const ALSO = { "writetext": "label letters", "for": "loop repeat hatch hatching slice slicing layer layers array", "addzdriveposition": "layer layers slice slicing height", "zoffset": "height layer",
      "findinterfaceat": "glass surface substrate anchor", "invertzaxis": "dip-in dill direction", "include": "file files", "linenumber": "hatch contour", "linedistance": "hatch contour", "wait": "pause delay" };
    const entries = G.reference.map(function (r) {
      return { r: r, kind: "reference", low: r.name.toLowerCase(), name: words(r.name), text: plain([r.summary, r.note, r.group, ALSO[r.name.toLowerCase()] || ""].join(" ")), off: r.group === "no effect" };
    }).concat((G.unsupported || []).map(function (u) { return { r: u, kind: "unsupported", low: u.name.toLowerCase(), name: words(u.name), text: plain(u.reason), off: true }; }));
    // 1: the name begins with the word; 2: a word of the name does; 3: a word of the description does; 0: no match
    function rank(e, qs) {
      let worst = 0;
      for (let i = 0; i < qs.length; i++) {
        const w = qs[i], begins = function (x) { return x.indexOf(w) === 0; };
        const r = e.low.indexOf(w) === 0 ? 1 : e.name.some(begins) ? 2 : e.text.some(begins) ? 3 : 0;
        if (!r) return 0;
        worst = Math.max(worst, r);
      }
      return worst;
    }
    function entry(e, rich) {
      const r = e.r, b = el("button", "", el("li", "", list)), ex = e.kind === "reference" ? exampleOf(r) : "";
      b.type = "button"; b.dataset.kind = e.kind; b.dataset.name = r.name;
      el("span", "n", b, r.name);
      if (e.off) el("span", "g off", b, "no effect").title = e.kind === "unsupported" ? "Accepted without an error, but not simulated" : "Accepted; it writes a line into the log and changes nothing in the picture";
      else el("span", "g", b, r.grade);
      b.title = (e.kind === "reference" ? r.summary : r.reason) + (ex ? " For example: " + ex : "");
      if (rich) el("small", "", b, ex ? ex : e.kind === "unsupported" ? r.reason : r.summary);
      b.addEventListener("click", function () { helpKey = ""; showHelp(r, e.kind); helpBox.scrollIntoView({ block: "nearest" }); });
    }
    function fill() {
      const qs = plain(search.value);
      list.textContent = ""; list.classList.toggle("found", qs.length > 0);
      if (!qs.length) {
        let group = null;
        entries.forEach(function (e) {
          if (e.kind !== "reference") return;
          if (e.r.group !== group) { group = e.r.group; el("li", "group", list, group); }
          entry(e, false);
        });
        el("li", "group last", list, (G.unsupported || []).length + " more commands are accepted but not simulated. The search finds them too; the whole list stands at the end of the page.");
        return;
      }
      const hits = entries.map(function (e, k) { return [rank(e, qs), k, e]; }).filter(function (h) { return h[0] > 0; }).sort(function (a, b) { return a[0] - b[0] || a[1] - b[1]; });
      let told = 0;
      hits.forEach(function (h) {
        if (h[0] === 3 && told !== 3) { el("li", "group", list, hits[0][0] === 3 ? "in the description" : "also, in the description"); told = 3; }
        entry(h[2], true);
      });
      list.dataset.found = String(hits.length);
      if (!hits.length) el("li", "group", list, "Nothing the simulator knows matches. A command of the real machine that is not in its list is skipped with a warning in free play, and is an error in a lesson.");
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
  /* A calibration: two numbers of the visitor's own machine, in percent of the laser power: from which power a single
     level line hardens at the reference speed of the resist, and above which it burns. Free play only, never a
     lesson. The numbers belong to ONE resist with ONE objective, the pair that stands in the menus when they are
     typed, and they are kept for that pair alone (state.cal, under calKey): with another resist or another lens the
     fields are empty again. The two 63× objectives are one lens used in two ways, with one focus in the model, so
     they share their numbers.
       state.cal[key]   { threshold, damage }: typed in the box; stored
       linkCal          { key, threshold, damage }: what a link brought. It is in use until the visitor decides (keep
                        it, or go back to their own), until another job is opened from a link or an example, or until
                        the page is closed. It is never stored over the visitor's own.
     PrintSim.model takes the two numbers as they are with the objective the resist is made for. With another
     objective the focus has another size, and the numbers are scaled to it (calScale): every power of the model is
     proportional to the threshold, and the damage limit is a limit on the intensity (MODEL.md, section 5.4). So the
     machine note under the menus, the window under Numbers and the box all name the numbers as they were typed. */
  function lensOf(objective) {
    const o = Sim.objectives[objective];
    return Object.keys(Sim.objectives).filter(function (k) { const q = Sim.objectives[k]; return q.na === o.na && q.n === o.n; })[0] || objective;
  }
  function calKey(resist, objective) { return resist + "|" + lensOf(objective); }
  // the calibrations of the store: { "resist|objective": { threshold, damage } }. An older store had one pair of
  // numbers, for the resist of free play then and as measured with the objective that resist is made for.
  function calsFrom(v, old) {
    const out = {}, take = function (key, c) {
      const p = key.split("|"), t = plain(c) ? percent(c.threshold) : null, d = plain(c) ? percent(c.damage) : null;
      if (p.length === 2 && Sim.resists[p[0]] && Sim.objectives[p[1]] && (t || d)) out[calKey(p[0], p[1])] = { threshold: t, damage: d };
    };
    if (plain(v.cal)) Object.keys(v.cal).forEach(function (k) { take(k, v.cal[k]); });
    if (old && plain(v.free)) { const r = Sim.resists[v.free.resist] ? v.free.resist : "ip-dip"; take(r + "|" + (Sim.objectives[Sim.resists[r].objective] ? Sim.resists[r].objective : "63x"), v.free); }
    return out;
  }
  let linkCal = null;
  // the numbers in use for the pair in the menus: { threshold, damage, by: "link" or "mine" }, or null
  function calNow() {
    if (!isFree()) return null;
    const key = calKey(state.resist, state.objective), c = linkCal && linkCal.key === key ? linkCal : state.cal[key];
    return c && (c.threshold || c.damage) ? { threshold: c.threshold || null, damage: c.damage || null, by: c === linkCal ? "link" : "mine" } : null;
  }
  // what the teaching values give for a level line at the reference speed with the objective in the menus, and the
  // factors that turn a number for that objective into the number PrintSim.model wants
  const calScales = {};
  function calScale() {
    const key = state.objective + "|" + state.resist, r = Sim.resists[state.resist];
    if (!calScales[key]) {
      let w = null;
      try { w = Sim.model({ objective: state.objective, resist: state.resist }).window(r.referenceSpeed, 0); } catch (e) { w = null; }
      calScales[key] = w && w.threshold > 0 && w.damage > 0 ? { threshold: w.threshold, damage: w.damage, th: r.thresholdPercent / w.threshold, dm: r.damagePercent / w.damage } :
        { threshold: r.thresholdPercent, damage: r.damagePercent, th: 1, dm: 1 };
    }
    return calScales[key];
  }
  // The calibration in use, { thresholdPercent, damagePercent } for PrintSim.model, or null. A damage limit that is
  // not above the threshold in force is not used (showCalibration says so).
  function calibration() {
    const c = calNow(), out = {};
    if (!c) return null;
    const k = calScale();
    if (c.threshold) out.thresholdPercent = c.threshold * k.th;
    if (c.damage && c.damage > (c.threshold || k.threshold)) out.damagePercent = c.damage * k.dm;
    return out.thresholdPercent || out.damagePercent ? out : null;
  }
  const ASKS_THRESHOLD = { threshold: 1 };
  function machineNote() {
    const o = Sim.objectives[state.objective], r = Sim.resists[state.resist], cal = calibration();
    let w = null, c = null;
    try { const m = Sim.model(Object.assign({ objective: state.objective, resist: state.resist }, cal || {})); w = m.window(r.referenceSpeed, 0); c = m.calibration; } catch (e) { w = null; }
    const half = Math.round(Math.asin(Math.min(1, o.na / o.n)) * 180 / Math.PI);
    // with a calibration the note says which of the two numbers is the visitor's, and what the teaching values are
    const from = c && (calNow() || {}).by === "link" ? "the calibration that came with the link" : "your calibration", k = calScale();
    const whose = !c ? "teaching values" :
      (c.thresholdPercent != null && c.damagePercent != null ? "both from " + from : c.thresholdPercent != null ? "the first from " + from : "the second from " + from) +
      "; the teaching values of " + r.name + " with this objective are " + num(k.threshold, 1) + " % and " + num(k.damage, 1) + " %";
    const note = $("machine-note");
    // (a lesson that asks for the threshold does not find it printed here before it is passed)
    const asked = !isFree() && ASKS_THRESHOLD[state.lesson] && !state.done[state.lesson];
    note.textContent = "The objective sets the size of the focus, and so of every line, and the field the mirrors reach: half angle of the light cone " + half + "°, field about " + o.field + " µm. " +
      "The resist sets the threshold and the damage limit" + (!w ? "." : asked ? ": with this objective a level line at " + num(r.referenceSpeed) + " µm/s is over-exposed above " + num(w.damage, 1) +
        " % (a teaching value). From which power it hardens is what this lesson asks you to find." :
        ": with this objective a level line at " + num(r.referenceSpeed) + " µm/s hardens from " + num(w.threshold, 1) + " % and is over-exposed above " + num(w.damage, 1) + " % (" + whose + ").");
    note.dataset.calibrated = c ? "1" : "0"; note.dataset.threshold = asked ? "asked" : "shown";
    objSel.value = state.objective; resSel.value = state.resist;
    showCalibration();
  }
  // Free play only: "on my machine a single line hardens from ... %". Empty fields mean the teaching values.
  const calBox = $("calibration"), calTh = $("calib-threshold"), calDm = $("calib-damage");
  let calBad = false;
  function showCalibration() {
    if (!calBox) return;
    calBox.hidden = !isFree();
    if (!isFree()) return;
    const r = Sim.resists[state.resist], c = calNow() || {}, cal = calibration(), k = calScale(), home = Sim.objectives[r.objective] || Sim.objectives[state.objective];
    const key = calKey(state.resist, state.objective), mine = state.cal[key], scaled = Math.abs(k.th - 1) > 1e-6 || Math.abs(k.dm - 1) > 1e-6;
    // the fields hold what is in use for the pair in the menus: with another resist or another lens they are empty
    // (a field that holds the cursor keeps what is being typed into it, unless the numbers are those of another pair
    // or of another source now: a link that came, or the visitor's own again)
    const fresh = key + "|" + (c.by === "link" ? "link" : "");
    if (document.activeElement !== calTh || calBox.dataset.shown !== fresh) calTh.value = c.threshold ? String(c.threshold) : "";
    if (document.activeElement !== calDm || calBox.dataset.shown !== fresh) calDm.value = c.damage ? String(c.damage) : "";
    calBox.dataset.shown = fresh;
    if (c.by === "link") calBox.dataset.wrote = calTh.value + "|" + calDm.value; else delete calBox.dataset.wrote;
    calTh.placeholder = num(k.threshold, 1).replace(/\s/g, ""); calDm.placeholder = num(k.damage, 1).replace(/\s/g, "");
    $("calib-speed").textContent = num(r.referenceSpeed);
    // for which pair the numbers are read (the two 63× objectives are one lens)
    const lens = Sim.objectives[lensOf(state.objective)], twin = lensOf(state.objective) !== state.objective || Object.keys(Sim.objectives).some(function (o) { return o !== state.objective && lensOf(o) === lensOf(state.objective); });
    if ($("calib-pair")) $("calib-pair").textContent = "for " + r.name + " with the " + (twin ? lens.name.replace(/,.*$/, "") + " objective (oil immersion or dip-in: one lens)" : Sim.objectives[state.objective].name.replace(/,.*$/, "") + " objective");
    calBox.dataset.pair = key; calBox.dataset.by = c.by || "";
    $("calib-clear").hidden = !(c.threshold || c.damage || calBad) || c.by === "link";
    // a calibration that came with a link: named as such, in use for this visit, and never stored unasked
    const from = $("calib-link");
    if (from) {
      from.textContent = ""; from.hidden = c.by !== "link";
      if (c.by === "link") {
        const words = function (q) { return [q.threshold ? "hardens from " + num(q.threshold, 1) + " %" : "", q.damage ? "burns above " + num(q.damage, 1) + " %" : ""].filter(Boolean).join(", "); };
        el("span", "", from, "These numbers came with the link (" + words(c) + "). They are used for this visit and are not stored. ");
        const keep = el("button", "", from, "Keep them as mine"); keep.type = "button"; keep.id = "calib-keep";
        keep.addEventListener("click", function () { state.cal[key] = { threshold: c.threshold, damage: c.damage }; linkCal = null; save(); machineNote(); run({ play: false }); });
        const back = el("button", "", from, mine ? "Use mine (" + words(mine) + ")" : "Use the teaching values"); back.type = "button"; back.id = "calib-mine";
        back.addEventListener("click", function () { linkCal = null; machineNote(); run({ play: false }); });
      }
    }
    let note = calBad ? "A power here is a number above 0 and up to 500 (per cent): what the marked field holds is not used. " : "";
    if (c.damage && !(cal && cal.damagePercent)) note += "The power at which the line burns must be above the power from which it hardens (" + num(c.threshold || k.threshold, 1) + " %): it is not used. ";
    else if (c.threshold && !c.damage && c.threshold >= k.damage) note += "That is at or above the damage limit of the teaching values (" + num(k.damage, 1) + " %): name the power at which the line burns as well, or nothing can be written well. ";
    if (cal) note += "Used in free play only, for this resist with this objective: the report, the numbers and the picture follow it, the lessons keep the teaching values. " +
      (scaled ? "The model keeps its two numbers for the objective " + r.name + " is made for (" + home.name + "), whose focus has another size: there yours are " +
        [cal.thresholdPercent ? num(cal.thresholdPercent, 1) + " %" : "", cal.damagePercent ? num(cal.damagePercent, 1) + " %" : ""].filter(Boolean).join(" and ") + ", and the print report names " + (cal.thresholdPercent && cal.damagePercent ? "those" : "that") + ". " : "") +
      "The model keeps its shape and is scaled to your number; it is still a teaching model.";
    else if (!note) note = "Empty fields: the teaching values of the model (" + num(k.threshold, 1) + " % and " + num(k.damage, 1) + " % for this pair). If a recipe that prints on your machine is called too weak here, enter your own numbers. " +
      (Object.keys(state.cal).length ? "Numbers you entered for another resist or another lens are kept for that pair." : "They are kept for this resist with this objective.");
    $("calib-note").textContent = note;
    calBox.dataset.set = cal ? "1" : "0";
  }
  function calibrate() {
    if (!isFree()) return;
    // what is typed belongs to the pair in the menus and is the visitor's own from now on (a link's numbers end here)
    const key = calKey(state.resist, state.objective), t = percent(calTh.value), d = percent(calDm.value);
    // (the fields hold a link's numbers as the page wrote them, and the visitor typed nothing: a field that only loses
    // the cursor does not make them the visitor's own)
    if (linkCal && linkCal.key === key && calBox.dataset.wrote === calTh.value + "|" + calDm.value) return;
    if (t || d) state.cal[key] = { threshold: t, damage: d }; else delete state.cal[key];
    if (linkCal && linkCal.key === key) linkCal = null;
    // something that is no power (the field takes numbers only; 0, a negative number or more than 500 %) is not used, and the note says so
    calBad = [calTh, calDm].filter(function (f) { const bad = !f.validity.valid || (f.value.trim() !== "" && percent(f.value) === null); f.setAttribute("aria-invalid", bad ? "true" : "false"); return bad; }).length > 0;
    save(); machineNote(); run({ play: false });
  }
  // the calibration of a link or an example: it replaces what an earlier link brought, and one without numbers ends it
  function calFromLink(machine) {
    const t = percent(machine.threshold), d = percent(machine.damage);
    const r = typeof machine.resist === "string" && Sim.resists[machine.resist] ? machine.resist : FREE.resist, o = typeof machine.objective === "string" && Sim.objectives[machine.objective] ? machine.objective : FREE.objective;
    linkCal = t || d ? { key: calKey(r, o), threshold: t, damage: d } : null;
  }
  // from a finding of the print report to the box: it is brought into view, and its first field takes the cursor
  function toCalibration() {
    if (!calBox || calBox.hidden) return;
    calBox.scrollIntoView({ block: "center" });
    calTh.focus({ preventScroll: true });
  }
  if (calBox) {
    calTh.addEventListener("change", calibrate); calDm.addEventListener("change", calibrate);
    $("calib-clear").addEventListener("click", function () { calTh.value = ""; calDm.value = ""; calibrate(); });
  }

  /* The machine of a run in free play. Three things are kept apart:
       the base    state.free: 63× dip-in with IP-Dip, or what the visitor chose in the menus (stored). An objective
                   chosen in the menu holds against the job (state.free.hand): between the two 63× objectives until the
                   InvertZAxis lines of the job change, another objective until the visitor changes it.
       the visit   what a link or an example named: { objective, resist, sticky, invert, by }. It takes the place of
                   the base for this visit and is never stored; its objective holds against the job like one chosen
                   by hand (sticky).
       in use      state.objective, state.resist: what THIS run runs with.
     Every run starts from the base (machineOf). Only when no objective holds against the job does the job choose,
     for this run only and between the two 63× objectives (jobChooses):
       (a) InvertZAxis is 1 where the job first writes: a dip-in job, 63× dip-in;
       (b) the job has no InvertZAxis line at all, in itself or in a file it includes, and read as a dip-in job at
           least half of its exposures lie in the glass, while with oil immersion fewer than a tenth would: it is
           shown with 63× oil immersion;
       (c) a job that states InvertZAxis 0 stays on the base, wherever it then lands.
     For this rule an exposure is "in the glass" when its CENTRE lies below the surface of the glass. The simulator
     counts two kinds of those (job.glass of PrintSim.plan), the same two that the print report, the table of lines
     and the picture name: an exposure that lies in the glass altogether, so that nothing of it hardens, and one
     that is centred below the surface with only its top in the resist. Both count here (belowOf: low), so that a
     bare job of single lines at z = 0.2 and a bare block get the same machine; the line names the two kinds apart.
     A job written at z = 0 is centred on the surface with either objective and stays on the base.
     One line under the menus says which machine the run has and why (showChoice). */
  const PAIR = { "63x": "63x-dill", "63x-dill": "63x" };
  const shortName = function (k) { return Sim.objectives[k].name.replace(/ NA [\d.]+,/, "").replace(" (DiLL)", ""); };   // "63× dip-in"
  // the resist that belongs to an objective (the two 63× objectives share theirs), or null
  const ownResist = function (k) { return Object.keys(Sim.resists).filter(function (r) { const o = Sim.resists[r].objective; return o === k || (PAIR[k] && o === PAIR[k]); })[0] || null; };
  let choice = null;      // what the last run of free play was decided by: { why: "invert" | "glass" | "stated" | "none", ... } (see jobChooses); null when an objective holds against the job
  let visit = null;       // the machine that a link or an example named, for this visit
  let moved = null;       // { resist, text }: the resist that a choice of the objective in the menu brought along, said until the job is edited
  // what the job says about InvertZAxis: the values of its InvertZAxis lines in a row ("1", "0", "10" ...), or "none";
  // in free play the lines of the files it can include count too
  function invertKey(script) {
    let key = "", m;
    const re = /^[ \t]*InvertZAxis[ \t]+([-+.\d]+)/gim;
    const all = isFree() ? [script].concat(Object.keys(state.free.files).sort().map(function (k) { return state.free.files[k]; })).join("\n") : String(script);
    while ((m = re.exec(all)) && key.length < 8) key += +m[1] === 1 ? "1" : "0";
    return key || "none";
  }
  /* The machine that a run of free play starts from: { objective, resist, sticky (an objective that holds against the
     job), by ("hand", "link" or "example") }. A choice between the two 63× objectives is given up here when the
     InvertZAxis lines of the job have changed since it was made; the base then is 63× dip-in again. */
  function machineOf(script) {
    const f = state.free, key = invertKey(script);
    if (visit) {
      if (visit.sticky && PAIR[visit.objective] && visit.invert !== key) { visit.sticky = false; visit.objective = FREE.objective; }
      return { objective: visit.objective, resist: visit.resist, sticky: visit.sticky, by: visit.by };
    }
    if (f.hand && PAIR[f.objective] && f.hand.invert !== key) { f.hand = null; f.objective = FREE.objective; }
    if (!f.hand) f.objective = FREE.objective;
    return { objective: f.objective, resist: f.resist, sticky: !!f.hand, by: "hand" };
  }
  // The InvertZAxis value in force where the job first writes, and the line that set it: { value (0, 1, or null when
  // nothing is written), place (of the line, or null: no line had set it), set (the job has such a line at all) }.
  function invertOf(result) {
    const ev = result.events || [], inv = result.invertZAxis || {};
    let place = null, value = null;
    for (let i = 0; i < ev.length; i++) {
      const e = ev[i];
      if (e.type === "setting" && e.name === "InvertZAxis") place = e;
      else if (e.type === "path" || e.type === "dot") { value = place ? (place.value === 1 ? 1 : 0) : 0; break; }
    }
    if (value === null) place = null;
    if (inv.atFirstExposure === 0 || inv.atFirstExposure === 1) value = inv.atFirstExposure;
    return { value: value, place: place ? placeOf(place) : null, set: !!inv.set };
  }
  // how many exposures of a job lie below the surface of the glass: { n (in the glass: nothing of them hardens), sunk
  // (centred in the glass, with the top in the resist), of, share (of those in the glass), low (of both: every
  // exposure whose centre is below the surface, the measure of rule (b)) }
  function belowOf(job) {
    const g = job && job.glass, n = g ? g.n : 0, sunk = g && g.sunk ? g.sunk.n : 0, of = g ? g.of : job ? job.segments.length + job.dots.length : 0;
    return { n: n, sunk: sunk, of: of, share: of ? n / of : 0, low: of ? (n + sunk) / of : 0 };
  }
  // what the exposures of a job are called, as the print report calls them
  function oneOf(job) { return job.segments.length && job.dots.length ? "exposure" : job.dots.length ? "point exposure" : "line segment"; }
  /* The job chooses, for this run: see above. s is the study of the script on the machine m of machineOf, which is
     one of the two 63× objectives and does not hold against the job. Sets `choice` and returns the study to go on
     with (on another objective under rule (b)). A job that wrote nothing chooses nothing. */
  function jobChooses(script, s, m) {
    choice = { why: "none" };
    if (!s.job) return s;
    const inv = invertOf(s.result), here = belowOf(s.job), dip = Sim.objectives[m.objective].immersion === "dip-in";
    choice.below = here;
    if (inv.value === 1) {
      choice = { why: "invert", place: inv.place, below: here };
      if (dip) return s;
      state.objective = PAIR[m.objective];
      return beginWith(script);
    }
    if (inv.set) { choice = { why: "stated", place: inv.place, later: inv.place ? 0 : s.result.invertZAxis.line || 0, below: here, one: oneOf(s.job) }; return s; }
    // (rule (b): the centre of an exposure decides, so `low` and not `share`: see above)
    if (!dip || here.low < 0.5 || inv.value === null) return s;
    let other = null;
    try { other = beginWith(script, PAIR[m.objective]); } catch (e) { other = null; }
    const there = other && other.job ? belowOf(other.job) : null;
    if (!there || there.low >= 0.1) { choice.both = !!there; return s; }
    choice = { why: "glass", from: m.objective, below: here, left: there.n + there.sunk, one: oneOf(s.job) };
    state.objective = PAIR[m.objective];
    return other;
  }
  /* The study of the job in the editor on the machine it runs with. In free play this sets the machine in use
     (state.objective, state.resist) and `choice`. begun: a study of this very text that autoRun began already. */
  function beginRun(script, begun) {
    const fits = function (o, r) { return !!begun && begun.script === script && begun.objective === o && begun.resist === r; };
    if (!isFree()) return fits(state.objective, state.resist) ? begun : beginWith(script);
    const m = machineOf(script);
    state.objective = m.objective; state.resist = m.resist;
    let s = fits(m.objective, m.resist) ? begun : beginWith(script);
    if (m.sticky || !PAIR[m.objective]) choice = null; else s = jobChooses(script, s, m);
    machineNote();
    return s;
  }
  function showChoice() {
    const p = $("machine-choice");
    if (!p) return;
    p.textContent = ""; p.hidden = !isFree();
    if (!isFree()) return;
    const f = state.free, name = shortName(state.objective), pair = !!PAIR[state.objective], home = shortName(FREE.objective), c = choice;
    const m = visit ? visit : { sticky: !!f.hand, by: "hand" };
    const inv = study && study.result && study.script === ed.value ? invertOf(study.result) : null;
    // "44 of its 55 line segments lie in the glass and 11 more are centred in it"
    const below = function (b, one) {
      const all = function (n) { return n === b.of ? (b.of === 1 ? "its one " + one : b.of === 2 ? "both of its " + one + "s" : "all " + b.of + " " + one + "s") : n + " of its " + b.of + " " + one + "s"; };
      if (b.n && b.sunk) return all(b.n) + " lie" + (b.n === 1 ? "s" : "") + " in the glass and " + b.sunk + " more " + (b.sunk === 1 ? "is" : "are") + " centred in it";
      if (b.n) return all(b.n) + " lie" + (b.n === 1 ? "s" : "") + " in the glass";
      return all(b.sunk) + " " + (b.sunk === 1 ? "is" : "are") + " centred in the glass, with only the top in the resist";
    };
    const at = function (place) { return place && place.line ? " in " + placeText(place) : ""; };
    let text, why, more = null;
    if (m.sticky) {
      // an objective that holds against the job: chosen in the menu, or named by a link or an example
      why = m.by;
      text = m.by === "hand" ? "You chose the objective (" + name + "). " :
        ({ link: "The link", example: "The example", structure: "The structure", file: "The file you look at", job: "The lesson" })[m.by] + " names the machine (" + name + " with " + Sim.resists[state.resist].name + "): it holds for this visit and is not stored as yours. ";
      text += pair ? (m.by === "hand" ? "It" : "The objective") + " stays until the InvertZAxis line of the job changes." : (m.by === "hand" ? "It" : "The objective") + " stays until you choose another: a job chooses only between the two 63× objectives.";
      if (inv && inv.value !== null && study.result.axisTurned) text += " With it x and z of this job are turned: see the note under the editor.";
      if (moved && moved.text !== ed.value) moved = null;
      if (moved && m.by === "hand") text += " The resist changed to " + Sim.resists[moved.resist].name + ", which belongs to this objective.";
      more = [m.by !== "hand" ? "Use my own machine" : pair ? "Let the job choose" : "Back to " + home, "machine-auto", function () { leaveChoice(); }];
    } else if (c && c.why === "invert") {
      why = "invert";
      text = "The job sets InvertZAxis 1" + at(c.place) + ", which is dip-in writing: it runs with " + name + ", the machine of free play. A choice in the menu overrules this.";
    } else if (c && c.why === "glass") {
      why = "glass";
      text = "The job has no InvertZAxis line. Read as a dip-in job, " + below(c.below, c.one) + "; with " + name + " " + (c.left ? "only " + c.left + " would" : "none would") +
        ". So it is shown with " + name + ", for this job only (a choice in the menu overrules this). For a dip-in machine add InvertZAxis 1 at the top.";
    } else if (c && c.why === "stated") {
      why = "stated";
      const deep = c.below.low >= 0.5;
      // (a job whose first InvertZAxis line comes after its first exposure starts with the value 0 as well)
      text = (c.place ? "The job sets InvertZAxis 0" + at(c.place) : "The job writes before its InvertZAxis line" + (c.later ? " (line " + c.later + ")" : "") + ", so it starts with InvertZAxis 0") +
        (c.place ? ", so it" : ": it") + " stays on the machine of free play, " + name + (deep ? ". There " + below(c.below, c.one) + ": the print report says why. To see the job with oil immersion, choose " + shortName(PAIR[state.objective]) + " in the menu." :
        (study && study.result.axisTurned ? ", where x and z of the job are turned (see the note under the editor)" : "") + ". A choice in the menu overrules this.");
      if (deep) more = ["Show it with " + shortName(PAIR[state.objective]), "machine-other", function () { chooseObjective(PAIR[state.objective]); }];
    } else {
      why = "none";
      const b = c && c.below, wrote = !!(inv && inv.value !== null);
      text = !wrote ? "The machine of free play is " + home + ", unless you choose another objective in the menu. A job chooses for itself only between the two 63× objectives: InvertZAxis 1 means dip-in, and a job without that line that would lie in the glass is shown with oil immersion." :
        "The job has no InvertZAxis line and is read as a dip-in job, on the machine of free play (" + name + "). " +
        (b && b.low >= 0.5 ? "There " + below(b, oneOf(study.job)) + (c.both ? ", and with oil immersion it would not fit either: see the print report." :
            ": the print report says why. For a dip-in machine add InvertZAxis 1 at the top; to see the job with oil immersion, choose " + shortName(PAIR[state.objective]) + " in the menu.") :
          "A job without that line whose lines would be centred below the surface of the glass here is shown with oil immersion; " + (b && b.low > 0 ? "of this one fewer than half are" : "this one is not") + ". For a dip-in machine add InvertZAxis 1 at the top.");
    }
    // what a link or an example brought holds for the visit, also where the job chose the objective
    if (!m.sticky && visit && (f.hand || f.resist !== visit.resist)) {
      text += " The " + (visit.by === "job" ? "lesson" : visit.by) + " brought its machine for this visit; your own (" + shortName(f.hand ? f.objective : FREE.objective) + " with " + Sim.resists[f.resist].name + ") is kept.";
      if (!more) more = ["Use my own machine", "machine-auto", function () { leaveChoice(); }];
    }
    p.dataset.why = why;
    el("span", "", p, text);
    if (more) { const b = el("button", "", p, more[0]); b.type = "button"; b.id = more[1]; b.addEventListener("click", more[2]); }
  }
  // The visitor gives up an objective that holds against the job: what a link or an example named ends for this visit;
  // a choice in the menu is taken back, and the base is 63× dip-in again (with the resist of that objective, when the
  // resist had come along with an objective that is not one of the two 63×).
  function leaveChoice() {
    const f = state.free;
    if (visit) visit = null;
    else {
      const left = f.objective;
      f.hand = null; f.objective = FREE.objective;
      if (!PAIR[left] && ownResist(left) === f.resist && ownResist(FREE.objective)) f.resist = ownResist(FREE.objective);
    }
    moved = null; choice = null;
    save(); followAddress(); run({ play: false });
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
  /* A choice in the menus. In free play it belongs to free play's own machine and is stored: the objective becomes
     the base and holds against the job (machineOf), and what a link or an example had named ends. The resist that
     belongs to the objective comes along, and the line under the menus says so when that changed it. In a lesson a
     choice lasts until the lesson is opened again. */
  function chooseObjective(k) {
    if (!Sim.objectives[k]) return;
    const own = ownResist(k), was = state.resist;
    state.objective = k;
    if (own) state.resist = own;
    if (isFree()) {
      const f = state.free;
      visit = null;
      f.objective = k; f.resist = state.resist; f.hand = { invert: invertKey(ed.value), by: "hand" };
      moved = state.resist !== was ? { resist: state.resist, text: ed.value } : null; choice = null;
      save(); followAddress();
    }
    machineNote(); run({ play: false });
  }
  objSel.addEventListener("change", function () { chooseObjective(objSel.value); });
  resSel.addEventListener("change", function () {
    state.resist = resSel.value;
    if (isFree()) { state.free.resist = state.resist; if (visit) visit.resist = state.resist; moved = null; save(); followAddress(); }
    machineNote(); run({ play: false });
  });

  /* ----------------------------------------------------------------------------- run --- */
  let study = null, grade = null, runId = 0, timer = null, player = null, playerMade = null, lastPlayerLoad = Promise.resolve();
  let shown = null;       // the study whose picture, report and numbers stand on the page: the last job that ran
  let onPage = null;      // the study whose picture and cards were put on the page last: `shown`, or a run that has not come to its end yet
  let stale = null;       // { line }: the job in the editor has an error and wrote nothing; the page still shows `shown`
  let held = null;        // { line, mark, block }: the line or the block being typed is not finished; the page waits with running (see autoRun)
  let outcomeNow = null;  // what the study found, for the picture (player.setOutcome)
  let lastRun = Promise.resolve(null);      // the promise of the last run (see settle)
  const runState = $("run-state");
  // a visitor who asked for reduced motion gets the finished print; it plays only when they press Run or Play
  const calm = !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  const count = function (n, one) { return n + " " + one + (n === 1 ? "" : "s"); };

  /* Where the picture stands. Beside the editor on a wide screen. In one column (900 px and narrower) it moves to
     right under the editor and its messages, so that a change in the job can be watched without scrolling past
     the files, the help and the command list. When a structure of the group is open there, the picture comes first,
     right under its title: a visitor who picked it wants to see it, and its job comes after it. The node is moved, not
     copied: reading order, tab order and what is seen stay the same thing. (While a job is typed nothing moves: a
     structure whose title line goes keeps its picture where it is until another job is opened.) */
  let placePicture = function () { /* (without its places the picture stays where the page has it) */ };
  (function () {
    const pic = $("picture"), near = $("picture-near"), far = $("picture-far"), firstOne = $("picture-first") || near;
    if (!pic || !near || !far || !window.matchMedia) return;
    const narrow = window.matchMedia("(max-width:900px)");
    let first = false;
    placePicture = function (atTop) {
      if (atTop !== undefined) first = !!atTop;
      const to = !narrow.matches ? far : first ? firstOne : near;
      document.documentElement.dataset.picture = !narrow.matches ? "far" : first ? "first" : "near";
      if (pic.parentNode === to) return;
      const had = pic.contains(document.activeElement) ? document.activeElement : null;
      to.appendChild(pic);
      if (had && had.focus) had.focus({ preventScroll: true });
    };
    const place = function () { placePicture(); };
    if (narrow.addEventListener) narrow.addEventListener("change", place); else if (narrow.addListener) narrow.addListener(place);
    place();
  })();
  /* The picture can be turned, zoomed and played with the keyboard, and the hint on it names only the mouse. While
     the picture itself has the keyboard focus, a line under it names the keys (and the picture points to that line). */
  (function () {
    const stage = $("stage"), keys = $("stage-keys");
    if (!stage || !keys) return;
    const onPicture = function (t) { return !!t && t.tagName === "CANVAS" && stage.contains(t); };
    stage.addEventListener("focusin", function (e) {
      if (!onPicture(e.target)) return;
      let seen = true;
      try { seen = e.target.matches(":focus-visible"); } catch (err) { seen = true; }
      if (!seen) return;                                   // (a click with the mouse needs no list of keys)
      keys.hidden = false;
      if (!e.target.getAttribute("aria-describedby")) e.target.setAttribute("aria-describedby", "stage-keys");
    });
    stage.addEventListener("focusout", function (e) { if (onPicture(e.target)) keys.hidden = true; });
  })();

  // (dataset.working says what a run works on: "reading", "picture", "dose", "development". Who says so sets it after the text.)
  function setRunState(text, bad) { runState.textContent = text; runState.classList.toggle("bad", !!bad); delete runState.dataset.working; }

  // What a run hands to LabLessons.begin: the machine in use, and a work budget for the dose field: about 60 million
  // sample visits (measured: about 56 ns a visit under node, two to three times that in a browser without a
  // graphics card). The budget holds for free play, which takes any job, and for a lesson alike: a learner's loop
  // that writes twenty thousand lines must not hold the page for minutes either. A job beyond it is shown in part
  // (study.cut), and in a lesson the checklist says that such a job is not judged (LabLessons.grade). Free play
  // adds its files and its calibration and is lenient (a line with a command the simulator does not know is
  // skipped with a warning). A lesson is strict, and its machine may name the dose field it was tuned on.
  const WORK = 6e7;
  /* Is this a text at all? A compiled job file lies beside its text file and is chosen by mistake: read as GWL it
     would give one "this line cannot be read" per line and no hint. It has NUL bytes, or many characters that no text
     holds (control characters other than tab and the line ends; bytes that are no UTF-8 at all). */
  function notText(text) {
    const t = String(text), n = Math.min(t.length, 20000);
    if (t.indexOf("\u0000") >= 0) return true;
    let odd = 0, lost = 0;
    for (let i = 0; i < n; i++) { const c = t.charCodeAt(i); if ((c < 32 && c !== 9 && c !== 10 && c !== 12 && c !== 13) || c === 127) odd++; else if (c === 0xFFFD) lost++; }
    return (odd >= 8 && odd > n / 20) || (lost >= 8 && lost > n / 4);
  }
  const NOT_TEXT = { message: "This is not a text job: it holds bytes that no text has (a compiled or binary file?).", hint: "Choose the .gwl text file, the one that opens in a text editor. Nothing was run." };
  // the study of such a "job": one error that says what it is, and nothing is interpreted
  function notJob(script, o) {
    const s = L.begin("", o);
    s.script = script; s.job = null; s.field = null;
    s.result.ok = false;
    s.result.problems = [{ level: "error", code: "not-text", line: 0, message: NOT_TEXT.message, hint: NOT_TEXT.hint }];
    return s;
  }
  function beginWith(script, objective) {
    const o = { objective: objective || state.objective, resist: state.resist }, l = lessonNow();
    if (notText(script)) return notJob(script, o);
    o.work = WORK;
    if (!l) {
      const cal = calibration();
      o.lenient = true;
      if (Object.keys(state.free.files).length) o.files = state.free.files;
      if (cal) { o.thresholdPercent = cal.thresholdPercent; o.damagePercent = cal.damagePercent; }
    } else {
      // (a lesson: LabLessons.begin never makes its dose field coarser than the lesson checks were tried on)
      o.lesson = true;
      if (l.machine.maxCells) o.maxCells = l.machine.maxCells;
      if (l.machine.maxSide) o.maxSide = l.machine.maxSide;
    }
    return L.begin(script, o);
  }

  function makePlayer(job, play) {
    playerMade = PL.player($("stage"), {
      job: job, objective: state.objective, resist: state.resist, view: takeLook(), maxCells: (study && study.cells) || 1200000, caption: study ? captionOf(study) : "",
      height: Math.round(Math.min(700, Math.max(440, window.innerHeight - 330))),   // as large as leaves its controls on the first screen
      controls: ["play", "time", "views", "speed", "cut"], cut: takeCut() || null, tags: tagsOf(), ground: groundOf(), autoplay: play === true, phase: play === "developed" ? "developed" : "write",
      field: (play === "developed" && study && study.field) || null,
    }).then(function (p) {
      player = p;
      // the line that is being written; not while the picture is that of the last job that ran (its lines are not those of the editor)
      p.on("time", function (e) { ed.setNow(!stale && e && e.fraction > 0 && e.fraction < 1 && e.phase === "write" ? e.line : null); });
      if (outcomeNow) p.setOutcome(outcomeNow);            // (ignored by the player when it is for another job)
      return p;
    });
    return playerMade;
  }
  // where a lesson wants to be looked at from: used once, when it opens; after that the visitor's own angle stays
  let look = null;
  function takeLook() { const v = look; look = null; return v; }
  // Where the picture is cut open when a job opens: { axis, at }, or null for the whole part. undefined: another run of
  // the same job, which leaves the cut as the visitor has it.
  let cutNext;
  function takeCut() { const v = cutNext; cutNext = undefined; return v; }
  // the words that a structure of the group puts to places of its picture (group.js: labels), as long as its job is as it was
  function tagsOf() { return isFree() && about && about.labels && ed.value.trim() === about.script.trim() ? about.labels : null; }
  // what the structure stands on, when it is not glass
  function groundOf() { return isFree() && about && about.ground || null; }
  // The picture of a study. A job that stopped before its end is drawn up to there (the player says where it stops);
  // only a script that wrote nothing before its error has no picture of its own. The picture's own dose field gets
  // no more samples than the study's, and when only the first exposures of a job are studied the caption says so.
  function captionOf(s) {
    return s.cut ? "The picture shows " + firstOf(s) + "." : "";
  }
  /* "the first 45 line segments of a job that writes 300 000 lines": what the page studies of a job that writes one
     place so often that only its first exposures are studied (study.cut). The whole is the count of the whole job
     where the interpreter counted it through; without that, what the interpreter kept. */
  function firstOf(s) {
    const w = s.result.whole, pieces = oneOf(s.job) + (s.cut.shown === 1 ? "" : "s");
    return "the first " + num(s.cut.shown) + (w ? " " + pieces + " of a job that writes " + (w.complete ? "" : "more than ") + num(w.paths + w.dots) + " " + wholeWord(w) : " of " + num(s.cut.of) + " " + oneOf(s.job) + "s");
  }
  /* What a job wrote, in the words of this page. A "line" is one trajectory that a Write command exposes, a "point"
     one exposure at rest. The simulator cuts a line into line segments (one for every two points of it, more where
     the power changes along it), and the print report counts those: where the two numbers differ, both stand here.
     Along a line at power 0 the laser is off: that is a move, and no line that is written (stats.dark counts those). */
  function wroteOf(s) {
    const st = s.result.stats, parts = [];
    if (st.paths) parts.push(num(st.paths) + (st.paths === 1 ? " line" : " lines"));
    if (st.dots) parts.push(num(st.dots) + (st.dots === 1 ? " point" : " points"));
    if (!parts.length) return "nothing written" + (st.dark ? ": the laser power is 0 along all of it" : "");
    const segs = s.job && !s.cut ? s.job.segments.length : 0;
    return parts.join(" and ") + " written" + (segs > st.paths ? " (" + num(segs) + " line segments)" : "");
  }
  // the lines and points of a whole job that the interpreter counted through (result.whole of GWL.run)
  function wholeWord(w) { return w.paths && w.dots ? "lines and points" : w.dots ? "points" : "lines"; }
  function loadPlayer(s, play, id) {
    const job = s.job ? { result: s.result, job: s.job } : s.result;
    if (!playerMade) return makePlayer(job, play);
    lastPlayerLoad = playerMade.then(function (p) {
      if (id !== runId) return p;
      const mode = p.mode, finished = play === "developed";
      if (finished) play = false;
      const loaded = p.load(job, { objective: s.objective, resist: s.resist, autoplay: !!play, view: takeLook(), cut: takeCut(), tags: tagsOf(), ground: groundOf(), maxCells: s.cells || 1200000, caption: captionOf(s),
        field: (finished && s.field) || null,                // (the dose field of the study: worked out once for both)
        phase: play ? "write" : finished ? "developed" : mode === "developed" ? "developed" : mode === "dose" ? "dose" : "write" });
      if (outcomeNow) p.setOutcome(outcomeNow);            // load() forgot the result of the job before; this one is for the new job
      return loaded.then(function () {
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
      let left = 0, first = performance.now();
      working(s, id, false);                                 // (a run that took long already says it from the start)
      (function step() {
        if (id !== runId) { resolve(); return; }
        // Short slices keep the picture moving. Where one drawn frame takes long (a machine without a graphics
        // card, a job of some hundred thousand segments), the slices grow with it, up to a second: the page then
        // computes for as long as it draws, so that the result does not wait for dozens of slow frames.
        let r;
        const waited = left ? performance.now() - left : 0;
        try { r = s.field.addUntil(Infinity, Math.max(14, Math.min(1000, waited))); } catch (e) { resolve(); return; }
        left = performance.now();
        // (what the first slice got done tells whether the whole field takes a moment: then it is said from here on)
        if (first && !r.done && id === runId && left - first > 350 * doseShare(s)) { slow.id = id; slow.said = true; }
        first = 0;
        if (!r.done) { working(s, id, false); setTimeout(step, 0); return; }
        // (a job whose dose took a while: the page is drawn once before the development, so that the line can say it)
        if (working(s, id, true)) afterPaint().then(resolve); else resolve();
      })();
    });
  }
  /* What the page works on while a job runs. Reading and drawing come first (longJob, runNow). The dose field is the
     long part (seconds for a lesson with a thousand lines and more): the run line says so, with the share of the line
     segments that are added up (doseShare), and after it that the development is worked out. In a lesson the list of
     checks and its verdict belong to the job before until the new one is judged: after a moment they are marked so
     (showGrade takes the mark away). slow.since is when the run began (runNow). */
  const slow = { id: 0, since: 0, said: false };
  /* How much of the dose field is done, from 0 to 1: of the line segments and points of the job, those that are added
     up, with a part of the one in work. The field itself names the job time it has reached; that is no measure of
     the work, because the clock of a job runs on where nothing is written (the interface finder at the start alone
     takes three seconds of it). The exposures of each list stand in the order in which they are written. */
  function doseShare(s) {
    const T = s.field.time, lists = [s.job.segments, s.job.dots], all = lists[0].length + lists[1].length;
    let n = 0;
    lists.forEach(function (q) {
      let a = 0, b = q.length;
      while (a < b) { const m = (a + b) >> 1; if (q[m].t1 <= T) a = m + 1; else b = m; }
      n += a;
      if (a < q.length && q[a].t0 < T && q[a].t1 > q[a].t0) n += (T - q[a].t0) / (q[a].t1 - q[a].t0);
    });
    return all ? Math.max(0, Math.min(1, n / all)) : 1;
  }
  function working(s, id, done) {
    if (id !== runId) return false;
    if (slow.id !== id) { slow.id = id; slow.since = performance.now(); slow.said = false; }
    if (performance.now() - slow.since < 350 && !slow.said) return false;          // a short job says nothing in between
    slow.said = true;
    const what = s.cut ? firstOf(s) : wroteOf(s).replace(/ written/, "");
    // (rounded down: 100 % stands there only when all of it is done)
    setRunState(done ? "the dose of " + what + " is worked out · working out what stays after development …" : "working out the dose of " + what + " … " + Math.floor(100 * doseShare(s)) + " % done");
    runState.dataset.working = done ? "development" : "dose";
    const l = lessonNow(), box = $("lesson-steps"), verdict = $("lesson-verdict");
    if (l && box && !box.dataset.before) { box.dataset.before = "1"; verdict.dataset.before = "1"; verdict.textContent = "Checking this job … (the list still shows the job before.)"; verdict.className = "lab-verdict"; }
    return true;
  }

  /* One truth about what stays (PLAYER.md, "One result for page and picture"): the verdict item of the print report is
     the one source. Its facts go to the picture as they are; the table of lines (outcome, fateOf), the numbers and the
     two cuts (cutClasses) read the same facts. Nothing is worked out here that the report gives:
       verdict, basis    "stands", "part", "nothing" or "unknown"; "field", "boxes", "lines" or "none"
       fates, dotFates   one entry per job.segments and per job.dots: 1 stays, 0 is not there after development (washed
                         away, or it never hardened), 2 not known
       fills             the hatched fills that were looked at, with closes: true, false or null (not known)
       keptVolume        what stays, or null where the report gives no figure; estimate: true where it is one
       lineVolume        what hardens, counted line by line, where no kept volume can be given. (Of a print that
                         stands, all that hardens stays: then this is the kept volume)
       washedVolume, washedParts, partsCounted   washedParts is 0 where the report counts no pieces
     Added here, from the development: job; resolved (false where the dose field cannot follow the lines);
     overVolume; keptAt(x, y, z): is there polymer that stays at this place (resolved only)? */
  function reportOf(s) {
    if (!s._report) { try { s._report = Sim.inspect(s.job, s.dev); } catch (e) { s._report = []; } }
    return s._report;
  }
  function factsOf(s) { const v = reportOf(s)[0]; return v && v.code === "verdict" && v.facts ? v.facts : null; }
  // the fates of the line segments, or of the point exposures ("dotFates"), as the verdict takes them; null: not given
  function fatesOf(s, name) {
    const x = factsOf(s), list = x ? x[name || "fates"] : null, of = s.job ? s.job[name === "dotFates" ? "dots" : "segments"] : null;
    return list && of && list.length === of.length ? list : null;
  }
  function outcomeOf(s) {
    const f = s.field, dev = s.dev, x = factsOf(s) || {};
    if (!f || !dev) return null;
    const number = function (v) { return typeof v === "number" && isFinite(v) ? v : null; };
    const o = { job: s.job, resolved: f.resolved !== false && x.resolved !== false, verdict: typeof x.verdict === "string" ? x.verdict : "none", basis: x.basis || "none",
      fates: fatesOf(s), dotFates: fatesOf(s, "dotFates"), keptVolume: number(x.keptVolume), lineVolume: number(x.lineVolume), estimate: x.estimate === true,
      washedVolume: number(x.washedVolume), washedParts: x.partsCounted === false ? 0 : number(x.washedParts) || 0, partsCounted: x.partsCounted !== false, overVolume: dev.stats.overVolume, keptAt: null };
    if (Array.isArray(x.fills)) o.fills = x.fills;
    if (o.keptVolume === null && o.verdict === "stands") o.keptVolume = o.lineVolume;
    if (!o.resolved) return o;
    // is there polymer that stays at this place, or one sample beside it? (nowhere, when the report keeps nothing)
    const nx = f.dims[0], ny = f.dims[1], nz = f.dims[2], keptCells = dev.kept, none = !(o.keptVolume > 0);
    o.keptAt = function (px, py, pz) {
      if (none) return false;
      const i = Math.round((px - f.box[0][0]) / f.cell[0]), j = Math.round((py - f.box[0][1]) / f.cell[1]), k = Math.round((pz - f.box[0][2]) / f.cell[2]);
      for (let c = -1; c <= 1; c++) for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
        const ii = i + a, jj = j + b, kk = k + c;
        if (ii >= 0 && jj >= 0 && kk >= 0 && ii < nx && jj < ny && kk < nz && keptCells[ii + nx * (jj + ny * kk)] > 0) return true;
      }
      return false;
    };
    return o;
  }
  function giveOutcome(o) {
    outcomeNow = o;
    if (player && o) { try { player.setOutcome(o); } catch (e) { /* the picture keeps its own numbers */ } }
  }

  // The cards that go on showing the last job that ran while the job in the editor has an error say so.
  const STALE = ["report-h", "numbers-h", "chart-h", "sections-h"];
  function setStale(info) {
    stale = info || null;
    STALE.forEach(function (id) {
      const h = $(id); if (!h) return;
      const card = h.parentNode; let p = card.querySelector(".lab-stale");
      if (!info) { if (p) p.remove(); delete card.dataset.stale; return; }
      if (!p) { p = el("p", "lab-stale"); h.after(p); }
      p.textContent = "This is the last job that ran. The job in the editor has an error" + (info.line ? " in " : ".");
      if (info.line) { placeButton(p, info.place || { line: info.line, file: "", main: info.line }, info.place ? placeText(info.place) : ""); p.append(", so it did not run."); }
      card.dataset.stale = "1";
    });
  }
  // the study that the cards show: the last job that ran while the job in the editor has an error
  function viewed() { return stale && shown ? shown : study; }

  // where and why a job stopped before its end: { place (see placeOf: the line, of the job or of an included file),
  // line (of the main job), error (true: an error of the job; false: a limit of the simulator), text, cut ({ shown,
  // of } when the page studies only the first exposures of the job), whole (the count of the whole job, where the
  // interpreter went on counting after it stopped keeping: result.whole of GWL.run) }
  function stopOf(s) {
    if (!s.partial) return null;
    const at = s.stoppedAt || null, ps = s.result.problems;
    const p = at ? ps.filter(function (q) { return q.code === at.code; })[0] || ps.filter(function (q) { return q.level === "error"; })[0] || null : null;
    const pl = placeOf(at && (at.line || at.mainLine) ? at : p);
    return { place: pl, line: pl.main, error: !s.result.ok, text: p ? p.message : "", cut: s.cut || null, whole: s.result.whole || null };
  }
  // The line above the editor: what ran, the messages about the script (under the editor) and those about the print
  // (the report, without the note on the model). Red when either has an error.
  // The verdict of the report is rated by the worst finding below it, and then it only repeats that rating: it is
  // not counted a second time. Where the verdict is rated worse than every finding below it, the verdict itself is
  // the finding ("The print stands in part", with no item that carries the loss), and it counts as one: the line
  // never says "0 warnings" above a report whose first entry is a warning.
  function printCount(s) {
    const all = reportOf(s), items = all.filter(function (it) { return it.code !== "verdict" && it.code !== "about"; });
    const of = function (level) { return items.filter(function (p) { return p.level === level; }).length; };
    const v = all[0] && all[0].code === "verdict" ? all[0].level : "";
    let errors = of("error"), warnings = of("warning");
    if (v === "error" && !errors) errors = 1;
    else if (v === "warning" && !errors && !warnings) warnings = 1;
    return { errors: errors, warnings: warnings };
  }
  function runLine(s, t0) {
    delete runState.dataset.working;
    const st = s.result.stats, ps = s.result.problems, stop = stopOf(s), w = stop && !stop.cut ? stop.whole : null;
    // what ran: of a job that is shown in part, how much of it is shown
    const what = stop && stop.cut ? "shown: " + firstOf(s) :
      w ? "shown: " + num(st.paths + st.dots) + " of the " + (w.complete ? "" : "more than ") + num(w.paths + w.dots) + " " + wholeWord(w) + " of the whole job" :
        (stop ? "stops " + (stop.place.line ? "at " + placeText(stop.place, true) : "early") + " · " : "") + wroteOf(s);
    const of = function (list, level) { return list.filter(function (p) { return p.level === level; }).length; };
    const print = printCount(s);
    const tell = function (e, w, notes) { return (e ? count(e, "error") + ", " : "") + count(w, "warning") + (notes ? ", " + count(notes, "note") : ""); };
    const se = of(ps, "error"), pe = print.errors;
    setRunState(what + " · script: " + tell(se, of(ps, "warning"), of(ps, "note")) + " · ", se + pe > 0);
    const a = el("a", "", runState, "print: " + tell(pe, print.warnings, 0));
    a.href = "#report-h"; a.title = "To the print report";
    a.addEventListener("click", function (e) { e.preventDefault(); $("report-h").scrollIntoView({ block: "start" }); });
    runState.append(" · " + Math.round(performance.now() - t0) + " ms");
    runState.dataset.script = se ? "error" : of(ps, "warning") ? "warning" : "ok";
    runState.dataset.print = pe ? "error" : print.warnings ? "warning" : "ok";
  }

  /* Will this job take long to read and to run? Then the run line says so before that work begins, and the work
     waits until the line has been drawn (afterPaint). Returns the words for the run line, or null for a job that
     needs no word. A job of many lines is known by its lines. A short one can write a hundred thousand lines from a
     loop: it is run up to PROBE first, which takes a few milliseconds, and counts as long when it does not end there. */
  const MANY_LINES = 2000, PROBE = { maxSteps: 20000, maxEvents: 4000, maxCountMs: 1 };
  function longJob(script) {
    if (ed.lines > MANY_LINES) return "reading " + num(ed.lines) + " lines …";
    if (!/^[ \t]*(for|while|include)\b/im.test(script) || notText(script)) return null;
    const files = isFree() ? state.free.files : {}, names = Object.keys(files);
    if (/^[ \t]*include\b/im.test(script) && names.reduce(function (n, k) { return n + files[k].length; }, 0) > 200000) return "reading the job and its " + count(names.length, "file") + " …";
    let r = null;
    try { r = G.run(script, { files: names.length ? files : undefined, lenient: isFree(), limits: PROBE }); } catch (e) { r = null; }
    return r && r.stoppedAt && /-limit$/.test(r.stoppedAt.code || "") ? "running the job: its loops have many passes …" : null;
  }
  // with more exposures than this the picture takes a moment to draw, and the run line says so first
  const MANY_DRAWN = 3000;

  /** Run the job in the editor. Resolves with the study when everything is on the page.
      options.play: true, false, "auto" (plays, but not for a visitor who asked for reduced motion) or "developed" (the
      finished print stands there; Play shows how it is written); options.begun: a study of LabLessons.begin for this very text (autoRun);
      options.said: true when the run line has said already that a long job is read (autoRun). */
  // the run that is under way: { text, play }. Another run of the same text that says nothing of the picture (a menu, a file
  // that is asked for) keeps what the first one was going to show: a structure would else end in the Writing view.
  let going = null;
  function run(opts) {
    opts = opts || {};
    if (!opts.play && going && going.text === ed.value && going.play === "developed") opts = Object.assign({}, opts, { play: "developed" });
    const mine = going = { text: ed.value, play: opts.play }, done = Promise.resolve(start(opts)), over = function () { if (going === mine) going = null; };
    done.then(over, over);
    return done;
  }
  function start(opts) {
    clearTimeout(timer); timer = null;
    if (held) { held = null; ed.setOpen(null); }
    const id = ++runId, t0 = performance.now(), long = opts.begun || opts.said ? null : longJob(ed.value);
    state.scripts[state.lesson] = ed.value;
    if (!long) return lastRun = runNow(opts, id, t0);
    setRunState(long); runState.dataset.working = "reading";
    return lastRun = afterPaint().then(function () { return id === runId ? runNow(opts, id, t0) : study; });
  }
  function runNow(opts, id, t0) {
    const script = ed.value;
    let s;
    try { s = beginRun(script, opts.begun); }
    catch (e) { save(); setRunState("The simulator failed on this job: " + (e && e.message ? e.message : e), true); return Promise.resolve(null); }
    save();
    study = s; grade = null;
    ed.setNow(null);
    showProblems(s.result);
    showVariables(s.result);
    showLog(s.result);
    showChoice(); showFiles(s.result); showReal(true);
    helpKey = ""; helpAtCaret();
    const errors = s.result.problems.filter(function (p) { return p.level === "error"; });
    if (!s.job) return failed(s, id, errors);
    setStale(null);
    const st = s.result.stats, nothing = st.paths + st.dots === 0;
    $("stage-empty").hidden = !(s.result.ok && nothing);                   // an empty glass says why it is empty
    if (nothing) {
      $("stage-empty").textContent = "";
      el("b", "", $("stage-empty"), st.dark ? "Nothing is exposed." : "Nothing is written yet.");
      $("stage-empty").append(st.dark ? " The laser power is 0 along every line of this job, so the laser is off. Give the lines a LaserPower above 0." : " Points only collect; the laser runs along them at Write.");
    }
    onPage = s;
    slow.id = id; slow.since = t0; slow.said = false;
    const what = s.cut ? firstOf(s) : wroteOf(s).replace(/ written/, ""), many = s.job.segments.length + s.job.dots.length > MANY_DRAWN;
    setRunState(many ? "drawing the path of " + what + " …" : s.cut ? "running " + what + " …" : "running …");
    if (many) runState.dataset.working = "picture";
    showReport(s, true); showNumbers(s, true);
    outcomeNow = s.field ? { job: s.job, pending: true } : null;           // the picture waits for the study with its verdict
    const play = opts.play === "developed" ? "developed" : opts.play === "auto" ? !calm : !!opts.play;
    return many ? afterPaint().then(function () { return id === runId ? drawAndStudy(s, id, t0, play) : s; }) : drawAndStudy(s, id, t0, play);
  }
  // the second half of a run: the picture of the job, and beside it the dose field, the development and the cards
  function drawAndStudy(s, id, t0, play) {
    const picture = loadPlayer(s, play, id);
    return fill(s, id).then(function () {
      if (id !== runId) return s;
      const t1 = performance.now();
      try { L.finish(s); } catch (e) { s.done = true; }
      s.times = { begin: Math.round(t1 - t0), finish: Math.round(performance.now() - t1) };      // for the curious, and for the tests
      shown = s;
      runLine(s, t0);
      showReport(s, false); showNumbers(s, false); showChart(s); showSections(s);
      showGrade();
      giveOutcome(outcomeOf(s));
      showReal(false);
      const after = function () { laterChannels(s, id); return s; };
      return picture.then(after, after);
    });
  }
  /* The job has an error and wrote nothing before it. The last job that ran stays: its picture (dimmed, with the
     message over it), its report and its numbers, each marked as the last job that ran. Only when nothing ran before
     (a first visit to a broken job) is there nothing to keep. */
  function failed(s, id, errors) {
    const first = errors[0] || null, pl = placeOf(first), line = pl.main, keeps = !!(shown && shown.job && playerMade);
    setRunState(count(errors.length, "error") + (pl.line ? ", the first in " + placeText(pl) : "") + (keeps ? " · the picture and the numbers show the last job that ran" : ""), true);
    runState.dataset.script = "error"; runState.dataset.print = "none";
    $("stage-empty").hidden = true;
    showGrade(); showReal(false);
    if (!keeps) {
      setStale(null);
      showReport(null); showNumbers(null); showChart(null); showSections(null);
      return loadPlayer(s, false, id).then(function () { return s; });
    }
    setStale({ line: line, place: pl }); ed.setNow(null);
    // A run that this one overtook had put its own job on the page and never came to its end: its picture would wait
    // for a result for good, under cards that are not those of a job that ran. The last job that RAN comes back.
    if (onPage !== shown) {
      onPage = shown;
      showReport(shown, false); showNumbers(shown, false); showChart(shown); showSections(shown);
      outcomeNow = outcomeOf(shown);
      loadPlayer(shown, false, id);
    }
    // (the line with the error, as it stands in its own file)
    const src = !pl.line ? "" : pl.file ? script1(fileNamed(pl.file) ? state.free.files[fileNamed(pl.file)] : "", pl.line) : script1(s.script, pl.line);
    const tell = function (p) {
      if (id !== runId || !p) return s;
      try { p.showProblem({ level: "error", line: pl.line || null, title: pl.line ? "The job has an error in " + placeText(pl) : "The job has an error", text: first ? first.message : "", hint: first && first.hint ? first.hint : "", code: src }); } catch (e) { /* the message stands under the editor too */ }
      return s;
    };
    return lastPlayerLoad.then(function () { return playerMade; }).then(tell, function () { return s; });
  }
  function script1(text, n) { const t = String(text).split(/\r?\n/)[n - 1]; return typeof t === "string" ? t : ""; }

  /* The job runs by itself when the typing stops. What is still being typed is no error yet:
       a line    while the cursor stands in the line of the first error, only that line gets a mark;
       a block   a for, while or if whose end is not typed yet, while the cursor stands in its first line or below it:
                 a loop is typed from top to bottom, and until its end is there the job cannot run.
     Everything else stays as it is: the picture, the report, the numbers and the check of the last job that ran. After
     a longer pause the message of that line is shown under the editor, as a remark and not as an error; the job still
     waits. It runs when the cursor leaves the line (for a block: goes above its first line), when the editor loses the
     cursor, or on Run. */
  const PAUSE = 450, LONG_PAUSE = 2600;
  // what is being typed, from the first error of the job and the line of the cursor: { line, mark, block }, or null
  function typed(first, at) {
    if (!first || (first.file && !first.mainLine)) return null;
    const n = first.mainLine || first.line;
    if (n === at) return { line: at, mark: n, block: false };
    if (first.code === "missing-end" && n > 0 && at > n) return { line: at, mark: n, block: true };
    return null;
  }
  // after the longer pause: what the line says, under the editor and above the messages of the last job that ran
  function tellHeld(first) {
    const ul = $("problems"), old = ul.querySelector("li[data-level=open]");
    if (old) old.remove();
    if (!held || !first) return;
    const li = el("li", "", null), b = el("button", "", li); li.dataset.level = "open"; li.dataset.code = first.code || "";
    b.type = "button";
    el("b", "", b, "Line " + held.mark + ", not run yet");
    b.append(held.block ? "This block is not closed yet: type its end. " + first.message : first.message);
    if (first.hint) el("small", "", b, first.hint);
    b.addEventListener("click", function () { ed.jump(held ? held.mark : 1); });
    ul.insertBefore(li, ul.firstChild);
    capProblems();
  }
  function autoRun() {
    timer = null;
    const script = ed.value, id = runId, long = longJob(script);
    if (!long) { autoRunNow(script); return; }
    // (a long job: the run line says that it is read, and the work begins when that has been drawn, unless the
    // visitor typed on or opened something else meanwhile)
    setRunState(long); runState.dataset.working = "reading";
    afterPaint().then(function () { if (id === runId && !timer && ed.value === script) autoRunNow(script); });
  }
  function autoRunNow(script) {
    let s = null;
    if (document.activeElement === ed.element) {
      // (free play: on the machine the run will start from, so that the run can go on with this study)
      try { s = beginWith(script, isFree() ? machineOf(script).objective : undefined); } catch (e) { s = null; }
      const first = s ? s.result.problems.filter(function (p) { return p.level === "error"; })[0] : null, at = ed.caret().line;
      const now = typed(first, at);
      if (now) {
        held = now;
        tellHeld(null);
        ed.setOpen(now.mark, now.block ? "Not closed yet: type its end. (Not run yet: this block is being typed.)" : first.message + (first.hint ? " " + first.hint : "") + " (Not run yet: this line is being typed.)");
        setRunState(now.block ? "the block that begins in line " + now.mark + " is not closed yet: the job runs when its end is typed, or on Run" :
          "line " + at + " is not finished: the job runs when you leave the line or press Run");
        runState.dataset.script = "typing";
        timer = setTimeout(function () { timer = null; tellHeld(first); }, LONG_PAUSE);
        return;
      }
    }
    run({ play: false, begun: s, said: true });
  }
  ed.on("run", function () { run({ play: true }); });
  ed.on("reading", function (n) { clearTimeout(timer); timer = null; setRunState("reading " + num(n) + " lines …"); });
  ed.on("input", function () {
    clearTimeout(timer);
    // (a job of thousands of lines takes a moment to read: the line says so before that work begins)
    if (!held) setRunState(ed.lines > 5000 ? "reading " + num(ed.lines) + " lines …" : "…");
    timer = setTimeout(autoRun, PAUSE);
  });
  ed.on("caret", function () {
    helpAtCaret();
    // the cursor left the line that was being typed (or went above the block that was being typed): now the job
    // runs, with whatever that line holds; unless the new line is inside a block that is not closed yet (autoRun looks)
    if (!held) return;
    const at = ed.caret().line;
    if (held.block ? at < held.mark : at !== held.line) { clearTimeout(timer); timer = setTimeout(autoRun, 0); }
  });
  ed.element.addEventListener("blur", function () { if (held) { clearTimeout(timer); timer = setTimeout(function () { run({ play: false }); }, 0); } });
  $("run").addEventListener("click", function () { run({ play: true }); });

  /* ------------------------------------------------------------------------ problems --- */
  /* The messages about the script, under the editor. Quiet about routine, loud about what matters:
       1. errors;
       2. what decides where the job lands (the turned axes, the interface, shifts by piezo and stage, the writing field),
          warnings before notes;
       3. the other warnings, then the other notes;
       4. ONE line for everything the interpreter marks as routine (settings without effect in the simulation, start
          values it had to assume, and the like): it opens on demand.
     An error or a warning is never folded away. Only notes can stand behind "N more notes", and never those of 2. */
  const GEOMETRY = { "axis-turned": 1, "interface-negative": 1, "interface-resets-zdrive": 1, "stage-move-interface": 1, "piezogoto-shift": 1, "piezogoto-z": 1,
    "piezo-range": 1, "piezo-z-range": 1, "stage-range": 1, "galvo-field": 1, "stagegoto-origin": 1 };
  const LEVEL_NAME = { error: "Error", warning: "Warning", note: "Note" };
  const NOTES_SHOWN = 3, ERRORS_SHOWN = 5;
  const folds = { routine: false, notes: false, errors: false, report: false };      // what the visitor opened: it stays open while the job is edited
  function problemItem(ul, p, same) {
    const li = el("li", "", ul); li.dataset.level = p.level; if (p.code) li.dataset.code = p.code;
    const b = el("button", "", li); b.type = "button";
    // where it is: a line of the job, or a line of an included file with the line of the job that includes it
    const pl = placeOf(p);
    el("b", "", b, LEVEL_NAME[p.level] + (pl.line ? ", " + placeText(pl) : ""));
    b.append(p.message);
    // the same message for several lines is said once, with the lines: the click leads to the first of them
    if (same && same.length > 1) {
      const at = same.map(function (q) { const w = placeOf(q); return w.main || w.line; }).filter(function (n, i, a) { return n && a.indexOf(n) === i; });
      el("span", "lab-times", b, " (" + num(same.length) + " times" + (at.length > 1 ? ": lines " + (at.length > 4 ? at.slice(0, 3).join(", ") + " and more" : at.slice(0, -1).join(", ") + " and " + at[at.length - 1]) : "") + ")");
      li.dataset.times = String(same.length);
    }
    if (p.hint) el("small", "", b, p.hint);
    if (pl.main || (pl.file && pl.line)) b.addEventListener("click", function () { goTo(pl); }); else b.disabled = true;
    // the long part of a message waits behind "More about this": what is opened stays open while the job is edited
    if (p.more) {
      const d = el("details", "lab-more", li), key = "more:" + (p.code || p.message);
      el("summary", "", d, "More about this");
      el("p", "", d, p.more);
      d.open = !!folds[key];
      d.addEventListener("toggle", function () { folds[key] = d.open; });
    }
    return li;
  }
  // messages that say the same thing for several lines, as one entry each: [{ p: the first, same: all of them }]
  function gathered(list) {
    const by = {}, out = [];
    list.forEach(function (p) {
      const key = [p.level, p.code || "", p.file || "", p.message, p.hint || ""].join("\u0001");
      if (by[key]) by[key].same.push(p); else out.push(by[key] = { p: p, same: [p] });
    });
    return out;
  }
  // what the routine notes of a job are about, in one sentence
  function routineWords(list) {
    const by = {}, names = [], parts = [];
    list.forEach(function (p) {
      by[p.code] = (by[p.code] || 0) + 1;
      if (p.code === "not-simulated") { const name = String(p.message).split(" ")[0]; if (names.indexOf(name) < 0) names.push(name); }
    });
    if (names.length) parts.push((names.length === 1 ? names[0] + " has" : names.length + " settings have") + " no effect in the simulation" +
      (names.length > 1 ? " (" + names.slice(0, 4).join(", ") + (names.length > 4 ? ", …" : "") + ")" : ""));
    if (by["assumed-settings"]) parts.push("start values were taken for what the job does not set");
    if (by["piezogoto-start"] || by["piezogoto-z"]) parts.push("a PiezoGoto before the first exposure only says where the piezo starts");
    if (by["for-counter"]) parts.push("a loop counter was defined for the job");
    if (by["point-sign"]) parts.push("a sign stands in front of a variable in a point line");
    const known = { "not-simulated": 1, "assumed-settings": 1, "piezogoto-start": 1, "piezogoto-z": 1, "for-counter": 1, "point-sign": 1 };
    const other = list.filter(function (p) { return !known[p.code]; }).length;
    if (other) parts.push(parts.length ? count(other, "other") : "housekeeping of the header");
    return parts.join("; ") + ".";
  }
  // one line that holds what is folded away and opens on demand: `fill` builds the content when it opens
  function foldItem(ul, key, head, words, n, fill) {
    const li = el("li", "lab-fold", ul); li.dataset.level = "note"; li.dataset.fold = key; li.dataset.count = String(n);
    const b = el("button", "", li); b.type = "button";
    el("b", "", b, head);
    el("span", "", b, " " + words + " ");
    const say = el("small", "", b), inner = el("ul", "lab-fold-in", li);
    const show = function () {
      const open = folds[key];
      b.setAttribute("aria-expanded", open ? "true" : "false");
      say.textContent = open ? (n === 1 ? "Hide it" : "Hide them") : "Nothing to repair. " + (n === 1 ? "Show it" : "Show them");
      inner.hidden = !open;
      if (open && !inner.children.length) fill(inner);
    };
    b.addEventListener("click", function () { folds[key] = !folds[key]; show(); });
    show();
    return li;
  }
  function showProblems(result) {
    ed.setMarks(result.problems);
    const ul = $("problems"); ul.textContent = "";
    const all = result.problems, byLine = function (a, b) { return (a.mainLine || a.line || 0) - (b.mainLine || b.line || 0); };
    const pick = function (test) { return all.filter(test).sort(byLine); };
    const geo = function (p) { return !!GEOMETRY[p.code]; }, is = function (level) { return function (p) { return p.level === level; }; };
    const routine = pick(function (p) { return p.level === "note" && p.routine; });
    // (what is said for several lines in the same words is one entry: see gathered)
    const errors = gathered(pick(is("error")));
    const loud = gathered(pick(function (p) { return p.level === "warning" && geo(p); }).concat(pick(function (p) { return p.level === "note" && !p.routine && geo(p); }), pick(function (p) { return p.level === "warning" && !geo(p); })));
    const notes = gathered(pick(function (p) { return p.level === "note" && !p.routine && !geo(p); }));
    // a list that may be cut after its first entries: the button names what it holds back and puts it where it belongs
    const some = function (list, first, key, one) {
      const shown = folds[key] || list.length <= first + 1 ? list.length : first;
      list.slice(0, shown).forEach(function (g) { problemItem(ul, g.p, g.same); });
      if (list.length <= shown) return;
      const li = el("li", "", ul), b = el("button", "more", li, (list.length - shown) + " more " + one + "s"); b.type = "button"; li.dataset.level = list[0].p.level; li.dataset.more = key;
      b.addEventListener("click", function () { folds[key] = true; list.slice(shown).forEach(function (g) { ul.insertBefore(problemItem(ul, g.p, g.same), li); }); li.remove(); });
    };
    // (the first error is the one to repair; a script that is no GWL at all can have two hundred)
    some(errors, ERRORS_SHOWN, "errors", "error");
    loud.forEach(function (g) { problemItem(ul, g.p, g.same); });
    some(notes, NOTES_SHOWN, "notes", "note");
    if (routine.length) foldItem(ul, "routine", count(routine.length, "routine note"), routineWords(routine), routine.length, function (inner) { routine.forEach(function (p) { problemItem(inner, p); }); });
    ul.dataset.routine = String(routine.length);
    ul.classList.toggle("long", errors.length + loud.length > 12);
    capProblems();
  }
  /* In one column the messages stand between the editor and the picture. A long list would push the picture off the
     screen, so there it is cut to about a hand's height, and a button under it shows the rest. What the visitor opened
     stays open while the job is edited; a list that reaches the keyboard focus opens by itself. */
  const oneColumn = window.matchMedia ? window.matchMedia("(max-width:900px)") : null;
  const CAP = 148;
  function capProblems() {
    const ul = $("problems"), all = $("problems-all");
    if (!all) return;
    ul.classList.remove("capped");
    const tall = !!(oneColumn && oneColumn.matches) && ul.scrollHeight > CAP + 80;      // (a cut that saves less than a message is no help)
    all.hidden = !tall;
    if (!tall) return;
    const n = ul.querySelectorAll(":scope > li").length;
    ul.classList.toggle("capped", !folds.all);
    all.textContent = folds.all ? "Show fewer messages" : "Show all messages (" + n + ")";
    all.setAttribute("aria-expanded", folds.all ? "true" : "false");
  }
  if ($("problems-all")) {
    $("problems-all").addEventListener("click", function () { folds.all = !folds.all; capProblems(); });
    $("problems").addEventListener("focusin", function () { if ($("problems").classList.contains("capped")) { folds.all = true; capProblems(); } });
    $("problems").addEventListener("toggle", function () { capProblems(); }, true);
    if (oneColumn) { if (oneColumn.addEventListener) oneColumn.addEventListener("change", capProblems); else if (oneColumn.addListener) oneColumn.addListener(capProblems); }
  }

  /* -------------------------------------------------------------------------- report --- */
  /* A place in the job. The interpreter and the simulator name one as { line, file, mainLine }: `line` is a line of
     the main job, or of an included file when `file` is set, and then mainLine is the line of the main job that
     includes it. placeOf makes { line, file ("" for the main job), main (the line of the main job to go to) } of it. */
  function placeOf(q) {
    if (!q) return { line: 0, file: "", main: 0 };
    const file = q.file ? String(q.file).replace(/^.*[\\/]/, "") : "";
    return file ? { line: q.line || 0, file: file, main: q.mainLine || 0 } : { line: q.mainLine || q.line || 0, file: "", main: q.mainLine || q.line || 0 };
  }
  // "line 26 of my-part.gwl (included in line 3)", or "line 12"; brief: without the include line
  function placeText(pl, brief) {
    return "line " + pl.line + (pl.file ? " of " + pl.file + (pl.main && !brief ? " (included in line " + pl.main + ")" : "") : "");
  }
  // go there: the line of the job in the editor and, for a line of a file, the file under the editor opened at that line
  function goTo(pl) {
    if (pl.main) ed.jump(pl.main);
    if (pl.file && pl.line) lookAtFile(pl.file, pl.line);
  }
  function placeButton(parent, pl, text) {
    const b = el("button", "", parent, text || placeText(pl, true)); b.type = "button";
    b.title = pl.file ? (pl.main ? "Go to line " + pl.main + " of the job, which includes " + pl.file + ", and show line " + pl.line + " of that file" : "Show line " + pl.line + " of " + pl.file) : "Go to line " + pl.line + " of the job";
    b.addEventListener("click", function () { goTo(pl); });
    return b;
  }
  function lineButton(parent, n) { return placeButton(parent, { line: n, file: "", main: n }); }
  function showReport(s, waiting) {
    const ul = $("report"); ul.textContent = "";
    if (!s) { const li = el("li", "", ul, "The job has an error, so there is nothing to print. The message stands under the editor, on its line."); li.dataset.level = "error"; return; }
    let items = [];
    try { items = waiting ? Sim.inspect(s.job, null) : reportOf(s); } catch (e) { items = []; }
    // a job that stopped before its end: the report says first where and why, and that it describes the job up to there
    const stop = stopOf(s);
    if (stop) {
      const li = el("li", "lab-stop", ul), where = stop.place.line ? placeText(stop.place) : "", said = stop.text ? stop.text.replace(/\s+$/, "") : "";
      li.dataset.level = stop.error ? "error" : "warning"; li.dataset.code = stop.cut ? "cut" : "stopped";
      if (stop.cut) {
        const pieces = oneOf(s.job) + "s";
        el("b", "", li, "Shown: " + firstOf(s) + ".");
        // (a limit of the simulator says in its own sentence where it stopped; an error of the job is named with its place)
        li.append(" This job writes the same place again and again, so often that adding up all of it would take a browser minutes: a limit of this page. Is it a loop that does not end?" +
          (!where ? "" : stop.error ? " The job itself stops at " + where + (said ? ": " + said : ".") : said ? " " + said : "") +
          " The picture, the report and the numbers describe those first " + pieces + ", developed as if the job had ended there.");
      } else if (stop.error) {
        el("b", "", li, "The job stops" + (where ? " at " + where : " early") + ".");
        li.append(" That line has an error" + (said ? ": " + said : ".") + " Everything below describes what was written up to there, developed as if the job had ended at that line.");
      } else {
        // a limit of the simulator: its own message says where it stopped keeping (file, line, pass of each loop) and,
        // where it went on counting, how much of the job that is and what the whole job writes
        el("b", "", li, "Only a part of this job is shown.");
        li.append(" " + (said || "The simulator stopped it at one of its own limits" + (where ? ", at " + where : "") + ".") +
          " Everything below describes the part that is shown, developed as if the job had ended there" + (stop.whole ? "; a number of the whole job says so." : "."));
      }
      if (stop.place.line) placeButton(li, stop.place);
    }
    /* PrintSim.inspect gives the verdict first, rated by the worst item, then errors, warnings, the job, what is
       good, notes, and the note on the model. Here: within each of these, what says where the job lies (in the glass,
       not anchored, outside the field) comes first; what the simulator marks as routine is folded into one line; and
       the note on the model is one sentence with a link to the section of this page. */
    const place = function (it) { return it.code === "verdict" ? 0 : it.code === "about" ? 9 : it.level === "error" ? 1 : it.level === "warning" ? 2 : it.code === "job" || it.code === "calibration" ? 3 : it.level === "good" ? 4 : 5; };
    const routine = items.filter(function (it) { return it.routine && it.level === "note" && it.code !== "about"; });
    const rest = items.filter(function (it) { return routine.indexOf(it) < 0; }).map(function (it, k) { return [place(it), REPORT_GEOMETRY[it.code] ? 0 : 1, k, it]; })
      .sort(function (a, b) { return a[0] - b[0] || a[1] - b[1] || a[2] - b[2]; }).map(function (q) { return q[3]; });
    const about = rest.filter(function (it) { return it.code === "about"; })[0] || null;
    rest.forEach(function (it) { if (it !== about) reportItem(ul, it, !!stop); });
    if (routine.length) foldItem(ul, "report", count(routine.length, "routine note"), routine.map(function (it) { return it.title; }).join("; ") + ".", routine.length,
      function (inner) { routine.forEach(function (it) { reportItem(inner, it); }); });
    if (about) reportItem(ul, about);
    if (waiting && s.field) el("li", "wait", ul, "Working out what survives the development …").dataset.level = "note";
    toOwnNumbers(ul);
  }
  /* Free play without a calibration: the first finding that calls a power too weak or too strong also says whose
     powers these are, and leads to the box where the visitor names their own. A recipe that prints on a real machine
     and is called too weak here is the commonest reason to doubt the page; the remedy stands under the menus. */
  const DOSE_FINDING = { under: 1, over: 1, fill: 1, damaged: 1 };
  function toOwnNumbers(ul) {
    if (!isFree() || calNow() || !calBox) return;
    const li = Array.prototype.filter.call(ul.children, function (c) { return DOSE_FINDING[c.dataset.code] && (c.dataset.level === "warning" || c.dataset.level === "error"); })[0];
    if (!li) return;
    const p = el("span", "lab-own", li, " These powers are the teaching values of the model for " + Sim.resists[state.resist].name + ", not those of your machine. If this recipe prints on your machine, enter your own numbers: ");
    const b = el("button", "lab-own-go", p, "Your own calibration"); b.type = "button"; b.id = "to-calibration";
    b.addEventListener("click", toCalibration);
  }
  const REPORT_GEOMETRY = { "all-in-glass": 1, "most-in-glass": 1, "part-in-glass": 1, "glass-start": 1, "not-anchored": 1, "out-of-field": 1, "out-of-piezo": 1, "too-high": 1, "beyond-wd": 1 };
  const RATED = { good: "good", warning: "warning", error: "error", note: "" };
  function reportItem(ul, it, part) {
    const li = el("li", "", ul); li.dataset.level = it.level; if (it.code) li.dataset.code = it.code;
    // of a job that is shown in part, the item "The job" counts that part: it must not call its time the whole job's
    // (where the simulator knows that it shows a part, it says so itself)
    if (part && it.code === "job" && String(it.text).indexOf("the whole job takes") >= 0) it = { level: it.level, code: it.code, line: it.line, file: it.file, mainLine: it.mainLine, title: "The part that is shown", text: String(it.text).replace("the whole job takes", "this part of the job takes") };
    if (it.code === "verdict") {
      // the verdict: what a printer wants to know first, with its rating in words as well as in colour
      li.className = "lab-result";
      el("b", "", li, it.title + ".");
      if (RATED[it.level]) el("span", "lab-rated", li, RATED[it.level]);
      el("span", "", li, " " + it.text);
    } else if (it.code === "about" && it.href) {
      // "... stands in the section “What this is, and what it leaves out” of the Print lab page": the name of the section is the link
      el("b", "", li, it.title + ".");
      const m = /^([\s\S]*?)[“"]([^”"]+)[”"]( of the Print lab page)?([\s\S]*)$/.exec(it.text), go = function (name) { const a = el("a", "", li, name); a.href = it.href; return a; };
      if (m) { li.append(" " + m[1]); go(m[2]); li.append(m[4]); } else { li.append(" " + it.text + " "); go("What this is, and what it leaves out"); }
    } else {
      el("b", "", li, it.title + ".");
      li.append(" " + it.text);
    }
    if (it.line) placeButton(li, placeOf(it));
    return li;
  }

  /* ------------------------------------------------------------------------- numbers --- */
  /* What became of an exposure, for the table of lines: [state, words]. The verdict of the print report decides it, and
     nothing else does. r counts the pieces of a written line (fateOf; a point is one piece) by the fate that the
     verdict gives them, [not there, stays, not known]: hard, the pieces that harden on their own; weak, those below
     the threshold, which can harden only together with their neighbours; glass, those in the glass, where nothing
     hardens. The pieces that harden on their own name the row; est: the words that say what the verdict rests on;
     part: what else is to be said of the line (outcome). */
  function fateWords(r, over, est, part) {
    const H = r.hard, W = r.weak, h = H[0] + H[1] + H[2], w = W[0] + W[1] + W[2], see = " (see the print report)", are = function (n) { return n === 1 ? " is" : " are"; };
    if (!h && !w) return ["glass", "in the glass: nothing hardens"];
    if (!h) {
      if (W[0] === w) return ["under", "below the threshold: stays liquid" + part];
      if (W[1] === w) return ["ok", "stays: hardened together with its neighbours" + est + part];
      if (W[2] === w) return ["under", "below the threshold on its own; not known whether it hardens together with its neighbours" + see + part];
      const of = " of its " + w + " pieces, each below the threshold on its own, ";
      return W[1] ? ["ok", "stays only in part:" + of + W[1] + " hardened together with their neighbours" + (W[0] ? ", " + W[0] + " did not harden" : "") + (W[2] ? ", " + W[2] + are(W[2]) + " not known to harden" : "") + est + part] :
        ["under", "known only in part:" + of + W[0] + " did not harden, " + W[2] + are(W[2]) + " not known to harden" + see + part];
    }
    const state = over ? "over" : "ok", soft = w ? " (parts are below the threshold)" : "";
    over = over ? "over-exposed, " : "";
    if (H[1] === h) return [state, over + "stays" + soft + est + part];
    if (H[0] === h) return [over ? "over" : "washed", over + "hardens, but washes away" + soft + est + part];
    if (H[2] === h) return [state, over + "hardens; not known whether it is attached" + see + soft + part];
    // a line of several pieces that do not share one fate (a helix whose upper turns have no hold)
    const bits = [];
    if (H[1]) bits.push(H[1] + (H[1] === 1 ? " stays" : " stay"));
    if (H[0]) bits.push(H[0] + (H[0] === 1 ? " washes away" : " wash away"));
    if (H[2]) bits.push(H[2] + are(H[2]) + " not known to be attached");
    return [H[1] ? state : over ? "over" : "washed", over + "of its " + h + " pieces that harden, " + bits.join(", ") + soft + est + part];
  }
  function outcome(k, r, byReport) {
    // of a line that crosses the surface, or is centred below it, only a part is in the resist
    const part = k.inGlass ? " (" + k.inGlass + " of its " + k.pieces + " pieces lie in the glass)" : k.above > 0 ? " (centred in the glass: only its top is in the resist)" : "";
    return fateWords(r, k.state === "over", byReport ? " (the estimate of the print report)" : "", part);
  }
  /* A volume in µm³ in the figures of the print report (PrintSim.volumeText), so that the report, the numbers and the
     status under the picture print one figure; here with the thousands set apart. */
  function vol(v) { return volumeOf(v, false); }
  // an estimate of a volume, as the report prints an estimate
  function volAbout(v) { return "about " + volumeOf(v, true); }
  function volumeOf(v, about) { return Sim.volumeText(v, about).replace(/^-/, "−").replace(/^(\d+)(?=[. ])/, function (n) { return num(+n, 0); }); }
  function showNumbers(s, waiting) {
    const dl = $("numbers"), table = $("lines"), note = $("lines-note");
    dl.textContent = ""; table.textContent = ""; note.textContent = "";
    if (!s || !s.job) return;
    const job = s.job, st = s.result.stats;
    const item = function (name, value, title) { const d = el("div", "", dl); el("dt", "", d, name); const dd = el("dd", "", d, value); if (title) dd.title = title; };
    const segs = job.segments, dots = job.dots;
    /* Of a job that is shown in part (it stopped at an error or at a limit of the simulator, or the page studies
       only its first exposures) every sum says which of the two it is: "Shown" for the part on the page, "Whole
       job" for what the interpreter counted through to the end without drawing it (result.whole of GWL.run). No
       number of the part is given as the job's. */
    const stop = stopOf(s), whole = stop && !stop.cut ? stop.whole : null;
    const of = function (name) { return stop ? "Shown: " + name.charAt(0).toLowerCase() + name.slice(1) : name; };
    const path = function (um) { return um >= 1e6 ? num(um / 1e6, 2) + " m" : um >= 1e4 ? num(um / 1000, 1) + " mm" : num(um) + " µm"; };
    item(of("Laser on for"), seconds(job.writeTime));
    item(stop ? "Shown: with jumps and moves" : "Whole job", seconds(job.duration), "With jumps, stage moves, the interface finder and waiting, as the model counts them");
    item(of("Path length"), path(job.length));
    if (s.cut) item("Shown: written", firstOf(s), "The page studies only the first of this job: see the print report");
    else item(of("Written"), wroteOf(s).replace(" written", ""), "A line is one trajectory that a Write exposes; at laser power 0 it is a move with the laser off and is not counted. The print report counts line segments: a line has one for every two points, and more where its power changes");
    if (whole) {
      const least = whole.complete ? "" : "at least ", counted = "Counted through to the end of the job without drawing it" + (whole.complete ? "" : "; the count itself stopped at a limit, so the job is larger still");
      item("Whole job: written", least + num(whole.paths + whole.dots) + " " + wholeWord(whole) + (whole.stagePositions > 1 ? " at " + num(whole.stagePositions) + " stage positions" : ""), counted);
      item("Whole job: laser on for", least + seconds(whole.writeSeconds), counted + ". The time of its jumps and stage moves is not counted");
      item("Whole job: path length", least + path(whole.pathLength), counted);
    }
    if (segs.length || dots.length) {
      let p0 = Infinity, p1 = -Infinity, v0 = Infinity, v1 = -Infinity, w0 = Infinity, w1 = 0, h0 = Infinity, h1 = 0;
      segs.forEach(function (g) {
        p0 = Math.min(p0, g.power); p1 = Math.max(p1, g.power); v0 = Math.min(v0, g.speed); v1 = Math.max(v1, g.speed);
        if (g.width > 0 && !g.glass) { w0 = Math.min(w0, g.width); w1 = Math.max(w1, g.width); h0 = Math.min(h0, g.height); h1 = Math.max(h1, g.height); }      // (a line in the glass has no size)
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
        // the writing window at every speed of the job: up to three speeds; of more, the slowest and the fastest
        const speeds = [];
        for (let i = 0; i < segs.length && speeds.length < 4; i++) { const v = Math.round(segs[i].speed); if (speeds.indexOf(v) < 0) speeds.push(v); }
        (speeds.length > 3 ? [v0, v1] : speeds.sort(function (a, b) { return a - b; })).forEach(function (v) {
          try {
            const w = job.model.window(v, 0);
            item("Window at " + num(v) + " µm/s", num(w.threshold, 1) + " % to " + num(w.damage, 1) + " %", "For a level line: from the threshold power to the damage limit of the model");
          } catch (e) { /* no window */ }
        });
      }
    }
    const o = waiting ? null : outcomeOf(s);
    if (o) {
      /* What stays, in the figure of the report. A job of which nothing stays has none. Where the report reaches no
         verdict, the numbers say what hardens and that the rest is not judged. */
      const x = factsOf(s) || {}, est = o.estimate || !o.resolved, FAR = "the samples of the dose field lie too far apart for these lines", report = ": see the print report";
      const hardens = function () { if (o.lineVolume > 0) item(of("Polymer that hardens"), volAbout(o.lineVolume), "Counted line by line (cross-section × length): " + FAR); };
      const stays = function (words, title) { item(of("Polymer that stays"), words, title); };
      if (o.verdict === "nothing") {
        if (!o.resolved) hardens();
        // (the film that the samples of the surface plane may show is no print, and the report does not count it)
        stays("none" + (est ? " (the estimate of the print report)" : ""), x.film ? "At most a film on the surface of the glass, thinner than the samples of the dose field lie apart in height: the print report does not count it" : "");
      } else if (o.verdict !== "stands" && o.verdict !== "part") { hardens(); stays("not judged" + report); }
      else if (o.keptVolume > 0) stays(est ? volAbout(o.keptVolume) + " (estimate)" : vol(o.keptVolume), est ? "An estimate of the print report: " + FAR : "");
      else { hardens(); stays((o.verdict === "part" ? "a part of it" : "all of it") + report); }
      if (o.resolved && o.washedVolume !== null) item(of("Washed away"), !(o.washedVolume > 0) ? "nothing" : vol(o.washedVolume) + (o.washedParts ? " in " + count(o.washedParts, "part") : o.verdict === "nothing" || o.partsCounted ? "" : " (thin lines or crumbs: its pieces are not counted)"));
    }
    if (waiting || !s.strokes) return;
    // one row per exposed trajectory
    const rows = s.strokes, MAX = 60;
    if (!rows.length && !dots.length) return;
    const head = el("tr", "", el("thead", "", table));
    ["Line", "Power", "Speed", "Dose", "Width", "Height", "After development"].forEach(function (h) { el("th", "", head, h).scope = "col"; });
    const body = el("tbody", "", table);
    // lines that came out the same (a loop) share a row; one that lies in the glass never shares a row with one in the resist
    const groups = [], vx = factsOf(s);
    // the fate of each written line and of each point, by the verdict of the report (fateWords); a list that is not given leaves it open
    const byReport = !s.fine || !!(vx && vx.resolved === false), fates = fatesOf(s), dotFates = fatesOf(s, "dotFates"), byEvent = {};
    segs.forEach(function (g, i) { (byEvent[g.event] = byEvent[g.event] || []).push(i); });
    const tally = function (r, e, fate) { if (e.glass) r.glass++; else (e.state !== "under" && e.width > 0 ? r.hard : r.weak)[fate === 0 || fate === 1 ? fate : 2]++; return r; };
    const none = function () { return { hard: [0, 0, 0], weak: [0, 0, 0], glass: 0 }; };
    const fateOf = function (k) { return (byEvent[k.event] || []).reduce(function (r, i) { return tally(r, segs[i], fates ? fates[i] : 2); }, none()); };
    rows.forEach(function (k) {
      // (the power along a line: a point at power 0 is where the laser is off, and is no power of the line)
      const lit = Array.isArray(k.power) ? k.power.filter(function (v) { return v > 0; }) : null, pw = lit && lit.length ? lit : k.power;
      const oc = outcome(k, fateOf(k), byReport), power = Array.isArray(pw) ? range(Math.min.apply(null, pw), Math.max.apply(null, pw), function (v) { return num(v, 1); }, " %") : num(pw, 1) + " %";
      // (width and height are those of the line in free resist: of a line centred in the glass only the top stands in the resist)
      const sunk = k.hardens && k.above > 0;
      const cells = [power, num(k.speed), num(k.ratio, 2) + " ×", k.hardens && k.width > 0 ? (sunk ? "up to " : "") + len(k.width) : "–", k.hardens && k.height > 0 ? (sunk ? len(k.above) + " of " : "") + len(k.height) : "–", oc[1]];
      const pl = placeOf(k), key = pl.file + ":" + pl.line + "|" + cells.join("|"), last = groups[groups.length - 1];
      if (last && last.key === key) last.count++; else groups.push({ key: key, line: k.line, place: pl, cells: cells, state: oc[0], count: 1 });
    });
    groups.slice(0, MAX).forEach(function (g) {
      const tr = el("tr", "", body); tr.dataset.state = g.state;
      const td = el("td", "", tr);
      placeButton(td, g.place, g.place.file ? g.place.line + " of " + g.place.file : String(g.place.line));
      if (g.count > 1) td.append(" × " + g.count);
      g.cells.forEach(function (c) { el("td", "", tr, c); });
    });
    dots.slice(0, Math.max(0, MAX - groups.length)).forEach(function (d, i) {
      const tr = el("tr", "", body), oc = fateWords(tally(none(), d, dotFates ? dotFates[i] : 2), d.state === "over", byReport ? " (the estimate of the print report)" : "", ""); tr.dataset.state = oc[0];
      const dp = placeOf(d);
      placeButton(el("td", "", tr), dp, dp.file ? dp.line + " of " + dp.file : String(dp.line));
      el("td", "", tr, isFinite(d.power) ? num(d.power, 1) + " %" : "–");
      el("td", "", tr, "at rest");
      el("td", "", tr, num(d.ratio, 2) + " ×");
      el("td", "", tr, !d.glass && d.width > 0 ? len(d.width) : "–");
      el("td", "", tr, !d.glass && d.length > 0 ? len(d.length) : "–");
      el("td", "", tr, oc[1]);
    });
    const total = groups.length + dots.length;
    note.textContent = (total > MAX ? "The first " + MAX + " of " + total + " rows. " : "") +
      "Line: the line of the job with the Write, or the line of an included file (× n: so many times, in a loop). Speed in µm/s. Dose: the peak dose of the exposure alone, in units of the dose it needs. Width and height are those of the line taken alone; text written with WriteText is left out." +
      (stopOf(s) ? " The table lists the part of the job that is shown." : "") +
      (!byReport ? "" : " The 3D field of this job is too coarse to follow single lines, " + (vx && (vx.verdict === "unknown" || vx.verdict === "none") ? "and the print report does not judge which of them stay." : "so the last column says what the print report estimates for each line."));
    tableKeys(table, note);
  }
  /* The table of lines with the keyboard. Every row has a button that leads to its line of the job; sixty of them
     in a row would be sixty tab stops with the same words. So the table is ONE tab stop, the arrow keys (and Home,
     End) go from row to row, and each button says which row it is and what the row holds. */
  let tableAt = 0;
  function tableKeys(table, note) {
    const list = Array.prototype.slice.call(table.querySelectorAll("tbody tr td:first-child button"));
    if (!list.length) return;
    tableAt = Math.max(0, Math.min(list.length - 1, tableAt));
    list.forEach(function (b, i) {
      const cells = Array.prototype.map.call(b.closest("tr").children, function (td) { return td.textContent.trim(); });
      b.tabIndex = i === tableAt ? 0 : -1; b.dataset.row = String(i);
      b.setAttribute("aria-label", "Row " + (i + 1) + " of " + list.length + ", line " + cells[0] + ": " + cells[1] + ", " + cells[2] + " µm/s, " + cells[6] + ". Go to this line of the job.");
    });
    if (list.length > 1) note.append(" With the keyboard the table is one stop: the arrow keys go from row to row, Enter goes to the line of the job.");
  }
  $("lines").addEventListener("keydown", function (e) {
    const b = e.target && e.target.closest ? e.target.closest("button[data-row]") : null;
    if (!b || e.altKey || e.ctrlKey || e.metaKey) return;
    const list = Array.prototype.slice.call($("lines").querySelectorAll("button[data-row]")), i = list.indexOf(b);
    const to = e.key === "ArrowDown" ? i + 1 : e.key === "ArrowUp" ? i - 1 : e.key === "Home" ? 0 : e.key === "End" ? list.length - 1 : -1;
    if (to < 0 || to >= list.length || to === i) { if (/^Arrow(Up|Down)$|^Home$|^End$/.test(e.key)) e.preventDefault(); return; }
    e.preventDefault();
    b.tabIndex = -1; list[to].tabIndex = 0; tableAt = to; list[to].focus();
  });
  $("lines").addEventListener("focusin", function (e) {
    const b = e.target && e.target.closest ? e.target.closest("button[data-row]") : null;
    if (!b) return;
    Array.prototype.forEach.call($("lines").querySelectorAll("button[data-row]"), function (q) { q.tabIndex = q === b ? 0 : -1; });
    tableAt = +b.dataset.row;
  });

  /* --------------------------------------------------------------------------- chart --- */
  const cut = { axis: "y", a: null, b: null, touched: false, plot: null, box: null };
  const AX = { x: 0, y: 1, z: 2 }, OTHER = { x: ["y", "z"], y: ["x", "z"], z: ["x", "y"] };
  function cutDefaults(s) {
    const first = s.strokes.filter(function (k) { return k.hardens; })[0] || s.strokes[0];
    const box = s.field.box, mid = [(box[0][0] + box[1][0]) / 2, (box[0][1] + box[1][1]) / 2, Math.max(0, Math.min(box[1][2], first ? first.z : 0.2))];
    if (first) { const p = first.points, m = Math.floor((p.length - 1) / 2); mid[0] = (p[m][0] + p[m + 1 < p.length ? m + 1 : m][0]) / 2; mid[1] = (p[m][1] + p[m + 1 < p.length ? m + 1 : m][1]) / 2; }
    const o = OTHER[cut.axis];
    cut.a = mid[AX[o[0]]]; cut.b = mid[AX[o[1]]];
    // (an arch, a helix or a few single points: where this cut meets nothing that hardened although something did, it
    // goes through the place of the highest net dose)
    const f = s.field, i = AX[cut.axis], p = mid.slice();
    for (let q = 0; q <= 280; q++) { p[i] = box[0][i] + (box[1][i] - box[0][i]) * q / 280; if (f.sample(p[0], p[1], p[2]) >= 1) return; }
    let top = 0; const d = f.data;
    for (let k = 1; k < d.length; k++) if (d[k] > d[top]) top = k;
    if (!(d[top] >= 1)) return;
    const at = [top % f.dims[0], Math.floor(top / f.dims[0]) % f.dims[1], Math.floor(top / (f.dims[0] * f.dims[1]))].map(function (n, k) { return box[0][k] + n * f.cell[k]; });
    cut.a = at[AX[o[0]]]; cut.b = at[AX[o[1]]];
  }
  /* The x of a turned job (its InvertZAxis does not fit the objective) is counted the other way round on the sample: every x that
     the page writes beside a cut is that of the job. */
  function jobX(s, x) { return s.result.axisTurned ? (s.result.settings.ScanMode === "piezo" ? 300 : 0) - x : x; }
  function drawCut() {
    const s = viewed(), note = $("chart-note");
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
    const usable = s && s.done && s.field && s.job;
    ["cut-axis", "cut-a", "cut-b"].forEach(function (id) { $(id).disabled = !usable; });
    if (!usable) {
      cut.plot.set("dose", [[-1, 0], [1, 0]]); cut.plot.set("hard", []);
      $("cut-a-value").textContent = ""; $("cut-b-value").textContent = "";
      note.textContent = s && !s.job ? "No dose: the job has an error." : "No dose: the job exposes nothing.";
      return;
    }
    const f = s.field, box = f.box, o = OTHER[cut.axis], i = AX[cut.axis], ia = AX[o[0]], ib = AX[o[1]];
    const clampTo = function (v, k) { return Math.max(box[0][k], Math.min(box[1][k], v)); };
    cut.a = clampTo(cut.a, ia); cut.b = clampTo(cut.b, ib);
    const sa = $("cut-a"), sb = $("cut-b");
    sa.value = String(Math.round(1000 * (cut.a - box[0][ia]) / ((box[1][ia] - box[0][ia]) || 1)));
    sb.value = String(Math.round(1000 * (cut.b - box[0][ib]) / ((box[1][ib] - box[0][ib]) || 1)));
    $("cut-a-name").textContent = "at " + o[0]; $("cut-b-name").textContent = "at " + o[1];
    // (x comes first of the two, so only the first slider can stand for it)
    const own = o[0] === "x" ? jobX(s, cut.a) : cut.a, back = cut.axis === "x" && s.result.axisTurned;
    $("cut-a-value").textContent = num(own, 2) + " µm"; $("cut-b-value").textContent = num(cut.b, 2) + " µm";
    sa.setAttribute("aria-valuetext", o[0] + " = " + num(own, 2) + " micrometres"); sb.setAttribute("aria-valuetext", o[1] + " = " + num(cut.b, 2) + " micrometres");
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
    if (back) {
      const turn = function (u) { return jobX(s, u); };
      pts.reverse().forEach(function (q) { q[0] = turn(q[0]); });
      bands.reverse().forEach(function (b, n) { bands[n] = [turn(b[1]), turn(b[0])]; });
    }
    cut.range = back ? [jobX(s, hi), jobX(s, lo)] : [lo, hi]; cut.hard = bands;
    cut.plot.domain({ x: cut.range, y: [0, Math.max(2, Math.ceil(peak * 1.15 * 2) / 2)] });
    cut.plot.set("dose", pts); cut.plot.set("hard", bands);
    const widths = bands.map(function (b) { return len(b[1] - b[0]); });
    note.textContent = base + (bands.length ? " On this cut: " + bands.length + (bands.length === 1 ? " hardened stretch, " : " hardened stretches, ") + widths.slice(0, 6).join(", ") + (widths.length > 6 ? " …" : "") + "." : " On this cut nothing reaches the threshold.") +
      (back ? " The x of this chart is the one of your job; the picture shows it the other way round." : "") +
      (s.fine ? "" : " The field is coarse here (samples " + len(Math.max(f.cell[0], f.cell[1])) + " apart), so fine lines are smeared out: write a smaller job to see them sharply.");
  }
  function showChart(s) {
    if (s && s.field && s.done && (!cut.touched || !cut.box || JSON.stringify(cut.box) !== JSON.stringify(s.field.box.map(function (c) { return c.map(function (v) { return Math.round(v); }); })))) {
      cutDefaults(s); cut.touched = false;
      cut.box = s.field.box.map(function (c) { return c.map(function (v) { return Math.round(v); }); });
    }
    drawCut();
  }
  $("cut-axis").addEventListener("change", function () { const s = viewed(); cut.axis = this.value; if (s && s.field && s.done) cutDefaults(s); drawCut(); });
  ["a", "b"].forEach(function (name) {
    $("cut-" + name).addEventListener("input", function () {
      const s = viewed();
      if (!s || !s.field) return;
      const k = AX[OTHER[cut.axis][name === "a" ? 0 : 1]], box = s.field.box;
      cut[name] = box[0][k] + (box[1][k] - box[0][k]) * this.value / 1000;
      cut.touched = true; drawCut();
    });
  });

  /* ------------------------------------------------------------------------ sections --- */
  // Two flat cuts through what is left after development: one level (seen from above), one upright.
  const sec = { z: 0, at: 0, axis: "y", touched: {}, tags: [], shown: [] };
  /* What the hardened samples of the dose field are, for the two cuts: 1 polymer that stays, 2 polymer that washes
     away, 3 polymer of which the report does not say whether it stays. The verdict of the print report decides it:
     of a print that stands all of it stays, where nothing stays all of it goes, and without a verdict all of it is 3.
     Of a print that stands in part a sample has the fate of the line it belongs to, that is of the line it is reached
     from first through hardened samples; where the dose field follows the lines, polymer that its development keeps
     stays in any case. The film on the glass that the report does not count is not drawn (0). */
  const CUT = [null, { rgb: [236, 172, 74], name: "Amber", what: "polymer that stays" }, { rgb: [110, 118, 150], name: "Grey", what: "polymer that washes away" },
    { rgb: [132, 190, 204], name: "Pale blue", what: "what hardens; whether it stays is not known (see the print report)" }];
  function cutClasses(s) {
    if (s._cut) return s._cut;
    const x = factsOf(s) || {}, d = s.field.data, all = x.film ? 0 : x.verdict === "stands" ? 1 : x.verdict === "nothing" ? 2 : x.verdict === "part" ? -1 : 3;
    const of = all < 0 ? partClasses(s) : null;
    s._cut = function (i) { return of ? of[i] : d[i] >= 1 ? all : 0; };
    return s._cut;
  }
  function partClasses(s) {
    const f = s.field, d = f.data, nx = f.dims[0], ny = f.dims[1], nz = f.dims[2], nxy = nx * ny, cell = f.cell, b0 = f.box[0], segs = s.job.segments, dots = s.job.dots;
    const fates = fatesOf(s), dotFates = fatesOf(s, "dotFates"), of = new Uint8Array(d.length), queue = new Int32Array(d.length), CLASS = [2, 1, 3];
    let end = 0;
    const mark = function (i, c) {
      if (!(d[i] >= 1)) return false;
      if (!of[i]) { of[i] = c; queue[end++] = i; } else if (c === 1) of[i] = 1;      // (where two lines share a sample, polymer that stays wins)
      return true;
    };
    // the sample at this place of a line or, where the line is thinner than the samples lie apart, the hardened ones beside it
    const at = function (px, py, pz, c) {
      const i = Math.round((px - b0[0]) / cell[0]), j = Math.round((py - b0[1]) / cell[1]), k = Math.round((Math.max(0, pz) - b0[2]) / cell[2]);
      if (i >= 0 && j >= 0 && k >= 0 && i < nx && j < ny && k < nz && mark(i + nx * j + nxy * k, c)) return;
      for (let q = 0; q < 27; q++) {
        const ii = i + q % 3 - 1, jj = j + Math.floor(q / 3) % 3 - 1, kk = k + Math.floor(q / 9) - 1;
        if (ii >= 0 && jj >= 0 && kk >= 0 && ii < nx && jj < ny && kk < nz) mark(ii + nx * jj + nxy * kk, c);
      }
    };
    const steps = function (g) { return Math.max(1, Math.ceil(Math.max(Math.abs(g.b[0] - g.a[0]) / cell[0], Math.abs(g.b[1] - g.a[1]) / cell[1], Math.abs(g.b[2] - g.a[2]) / cell[2]))); };
    const many = Math.max(1, segs.reduce(function (n, g) { return n + (g.glass ? 0 : steps(g)); }, 0) / 2e6);      // (of a huge job every n-th place along the lines)
    /* Two rounds: first the exposures that harden or stay, then those too weak alone that do not stay. Where such a weak
       line crosses a post, what hardened there is the post, also at the samples that lie nearer to the weak line. */
    const weak = function (g, fate) { return fate === 0 && !(g.state !== "under" && g.width > 0); };
    let n = 0;
    [false, true].forEach(function (round) {
      segs.forEach(function (g, i) {
        if (g.glass || weak(g, fates ? fates[i] : 2) !== round) return;
        const c = fates ? CLASS[fates[i]] : 3, m = Math.max(1, Math.round(steps(g) / many));
        for (let q = 0; q <= m; q++) { const u = q / m; at(g.a[0] + u * (g.b[0] - g.a[0]), g.a[1] + u * (g.b[1] - g.a[1]), g.a[2] + u * (g.b[2] - g.a[2]), c); }
      });
      dots.forEach(function (g, i) { if (!g.glass && weak(g, dotFates ? dotFates[i] : 2) === round) at(g.at[0], g.at[1], g.at[2], dotFates ? CLASS[dotFates[i]] : 3); });
      for (; n < end; n++) {
        const i = queue[n], c = of[i], x = i % nx, y = Math.floor(i / nx) % ny;
        const next = function (j) { if (!of[j] && d[j] >= 1) { of[j] = c; queue[end++] = j; } };
        if (x > 0) next(i - 1); if (x < nx - 1) next(i + 1); if (y > 0) next(i - nx); if (y < ny - 1) next(i + nx); if (i >= nxy) next(i - nxy); if (i + nxy < d.length) next(i + nxy);
      }
    });
    const follows = f.resolved !== false && (factsOf(s) || {}).resolved !== false;
    for (let i = 0; i < d.length; i++) if (d[i] >= 1) { if (follows && s.dev.kept[i] > 0) of[i] = 1; else if (!of[i]) of[i] = s.dev.washed[i] > 0 && follows ? 2 : 3; }
    return of;
  }
  function drawSection(canvas, s, plane) {
    const f = s.field, b = f.box, dpr = Math.min(2, window.devicePixelRatio || 1), turned = !!s.result.axisTurned;
    const iu = plane === "z" ? 0 : plane === "x" ? 1 : 0, level = plane === "z";
    const is = cutClasses(s), seen = [0, 0, 0, 0], nx = f.dims[0], ny = f.dims[1], nz = f.dims[2];
    // the class of a place: that of the sample nearest to it or, at the rim of the polymer, of a hardened sample around it
    const classAt = function (p) {
      const u = [0, 1, 2].map(function (q) { return Math.max(0, Math.min(f.dims[q] - 1, (p[q] - b[0][q]) / f.cell[q])); }), c = is(Math.round(u[0]) + nx * (Math.round(u[1]) + ny * Math.round(u[2])));
      if (c) return c;
      let best = 0;
      for (let q = 0; q < 8 && best !== 1; q++) { const i = Math.min(nx - 1, Math.floor(u[0]) + (q & 1)), j = Math.min(ny - 1, Math.floor(u[1]) + (q >> 1 & 1)), k = Math.min(nz - 1, Math.floor(u[2]) + (q >> 2)), v = is(i + nx * (j + ny * k)); if (v && (!best || v === 1)) best = v; }
      return best;
    };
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
      const w = d >= 1 ? classAt(p) : 0, rgb = w ? CUT[w].rgb : [22, 26, 44];
      seen[w]++; im.data[q] = rgb[0]; im.data[q + 1] = rgb[1]; im.data[q + 2] = rgb[2]; im.data[q + 3] = 255;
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
    // which way the axes of the job run in this cut: a small cross in the corner, as in the 3D picture
    (function () {
      // (a job whose InvertZAxis does not fit the objective counts x and z the other way: there the arms are named −x and −z)
      const ox = 13, oy = 37, n = 19, minus = turned ? "−" : "", across = level || plane === "y" ? minus + "x" : "y", up = level ? "y" : minus + "z";
      g.fillStyle = "rgba(10,12,24,.74)"; g.fillRect(2, 2, turned ? 52 : 46, 44);
      g.strokeStyle = "#c6cadb"; g.fillStyle = "#c6cadb"; g.lineWidth = 1.2;
      g.beginPath(); g.moveTo(ox, oy); g.lineTo(ox + n, oy); g.moveTo(ox, oy); g.lineTo(ox, oy - n); g.stroke();
      g.beginPath(); g.moveTo(ox + n + 4, oy); g.lineTo(ox + n - 1, oy - 3); g.lineTo(ox + n - 1, oy + 3); g.closePath(); g.fill();
      g.beginPath(); g.moveTo(ox, oy - n - 4); g.lineTo(ox - 3, oy - n + 1); g.lineTo(ox + 3, oy - n + 1); g.closePath(); g.fill();
      g.font = "12px " + getComputedStyle(document.body).fontFamily; g.textAlign = "center";
      g.fillText(across, ox + n + (across.length > 1 ? 12 : 10), oy - 1); g.fillText(up, ox + (up.length > 1 ? 12 : 9), oy - n - 1);
      g.lineWidth = 1;
    })();
    canvas.dataset.turned = turned ? "x and z" : "";
    canvas.dataset.axes = (level || plane === "y" ? "x" : "y") + (level ? "y" : "z");
    canvas.setAttribute("aria-label", level ? "A level cut through the developed print, seen from above: x runs to the " + (turned ? "left" : "right") + ", y upward." + colours(seen) + (sec.tags.length ? " The channels are numbered 1 to " + sec.tags.length + "." : "") :
      "An upright cut through the developed print, seen from the side: " + (plane === "y" ? "x" : "y") + " runs to the " + (turned && plane === "y" ? "left" : "right") + ", z " + (turned ? "downward." : "upward.") + colours(seen) + " The glass is at the bottom.");
    // the scale bar
    const bar = [0.5, 1, 2, 5, 10, 20, 50, 100].filter(function (q) { return q * k >= 34; })[0] || 100, r = W - 8;
    g.fillStyle = "#fff"; g.fillRect(r - bar * k, level ? H - 8 : H - 5, bar * k, 2); g.textAlign = "right"; g.font = "12px " + getComputedStyle(document.body).fontFamily; g.fillText(bar + " µm", r - bar * k - 6, level ? H - 8 : H - 7);
    return seen;
  }
  // the colours that a cut shows, in words (seen: how many picture points of each class it has)
  function colours(seen) { return CUT.map(function (c, i) { return c && seen[i] ? " " + c.name + ": " + c.what + "." : ""; }).join(""); }
  function drawSections() {
    const s = viewed(), usable = !$("sections").hidden && s && s.done && s.field && s.dev && s.job;
    ["sec-z", "sec-at", "sec-axis"].forEach(function (id) { $(id).disabled = !usable; });
    $("sections-empty").hidden = !!usable; $("sections-pair").hidden = !usable;
    if (!usable) { $("sections-key").textContent = ""; sec.shown = []; return; }
    const b = s.field.box, k = sec.axis === "x" ? 0 : 1, share = function (v, lo, hi) { return String(Math.round(1000 * (v - lo) / ((hi - lo) || 1))); };
    sec.z = Math.max(0, Math.min(b[1][2], sec.z)); sec.at = Math.max(b[0][k], Math.min(b[1][k], sec.at));
    $("sec-z").value = share(sec.z, 0, b[1][2]); $("sec-at").value = share(sec.at, b[0][k], b[1][k]); $("sec-axis").value = sec.axis;
    // (an upright cut across x is named by the x of the job)
    const own = sec.axis === "x" ? jobX(s, sec.at) : sec.at;
    $("sec-z-value").textContent = num(sec.z, 2) + " µm"; $("sec-at-value").textContent = num(own, 2) + " µm";
    $("sec-z").setAttribute("aria-valuetext", num(sec.z, 2) + " micrometres above the glass"); $("sec-at").setAttribute("aria-valuetext", sec.axis + " = " + num(own, 2) + " micrometres");
    const p = drawSection($("sec-level"), s, "z"), q = drawSection($("sec-upright"), s, sec.axis), seen = p.map(function (n, i) { return n + q[i]; });
    // the key under the cuts names what they show, and nothing else
    sec.shown = [1, 2, 3].filter(function (i) { return seen[i]; });
    $("sections-key").textContent = (colours(seen) + (seen[3] ? " Dark: what does not harden." : " Dark: empty after development.")).trim();
  }
  // The channels of a print (the numbers in the level cut, and where the cuts start).
  // In a lesson they are looked for at once, as the lesson's check does anyway. In free play never on the way to the
  // first picture: the cuts are drawn without them, and laterChannels looks for them when the picture stands, only
  // when the search fits its budget, and once per job (kept in `found` under the job's text and machine).
  const found = { key: null, tags: [], z: 0 };
  function channelsKey(s) { return [s.objective, s.resist, s.job.model.thresholdPercent, s.job.model.damagePercent, s.result.events.length, s.script].join("|"); }
  function channelsOf(s) {
    let h = null;
    try { h = L.tools.hollow(s); } catch (e) { h = null; }
    const tags = h && h.bottom + 0.8 < h.top ? L.tools.numbered(h.channels) : [];
    return { tags: tags, z: tags.length ? h.ref.z : 0 };
  }
  // Where the level cut starts: at half the height of the polymer that stays (of what hardened, when nothing
  // stays or the report does not judge it), so that it opens inside the print and not in the empty space above a flat one. Where nothing stands at
  // that height, or next to nothing in a print that is only a few samples high (of lines that are centred in the
  // glass only the tops are in the resist, and the samples in the surface of the glass may be the only ones that hold
  // polymer), it starts at the height with the most polymer.
  function midHeight(s) {
    const f = s.field, is = cutClasses(s), n = f.dims[0] * f.dims[1], nz = f.dims[2];
    const start = function (what) {
      const at = new Float64Array(nz);
      let top = -1, most = 0;
      for (let k = 0; k < nz; k++) { const o = k * n; let c = 0; for (let i = 0; i < n; i++) if (is(o + i) === what) c++; at[k] = c; if (c) top = k; if (c > at[most]) most = k; }
      if (top < 0) return null;
      const half = Math.max(1, top / 2);                  // in samples, from the glass
      const least = top < 3 ? 0.02 * at[most] : 0;        // (a few thin posts on a wide plate are worth the look)
      const k = Math.min(at[Math.floor(half)], at[Math.ceil(half)]) > least ? half : most;
      return f.box[0][2] + k * f.cell[2];
    };
    let z = start(1);
    if (z == null) z = start(3);
    if (z == null) z = start(2);
    return z == null ? f.box[1][2] / 2 : Math.min(f.box[1][2], z);
  }
  // Where the upright cut starts: through the middle of the box when polymer stands there, otherwise through the row
  // of samples that holds the most of it (two lines side by side have nothing between them).
  function midAcross(s) {
    const f = s.field, is = cutClasses(s), nx = f.dims[0], ny = f.dims[1], nz = f.dims[2], mid = (f.box[0][1] + f.box[1][1]) / 2;
    const rows = new Float64Array(ny);
    for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) { const o = (k * ny + j) * nx; let n = 0; for (let i = 0; i < nx; i++) if (is(o + i) % 2) n++; rows[j] += n; }
    let best = 0;
    for (let j = 1; j < ny; j++) if (rows[j] > rows[best]) best = j;
    const m = Math.min(ny - 1, Math.max(0, Math.round((mid - f.box[0][1]) / f.cell[1])));
    return !rows[best] || rows[m] >= 0.5 * rows[best] ? mid : f.box[0][1] + best * f.cell[1];
  }
  // Of lines that are all centred below the surface only the tops are in the resist: a print some tens of nanometres
  // high. In the upright cut, which has the scale of the level one, that is a strip of a pixel or two: said here.
  function lowPrint(s, o) {
    const k = s.job.glass && s.job.glass.sunk;
    return k && k.all && o && o.keptVolume > 0 ? " Every line of this job is centred below the surface of the glass, and at most the top " + len(k.above) + " of it stands in the resist: in the upright cut that is a thin strip on the glass, and the level cut starts at the height where it is." : "";
  }
  const NUMBERED = { "wg-channel": 1, "wg-row": 1, "wg-honeycomb": 1, "wg-helix": 1, "wg-block": 1, "wg-twobase": 1, "feet": 1 };
  const SECTIONS_FIELD = "The cuts come from the dose field of the job.";
  function showSections(s) {
    if (s && s.done && s.field && s.dev && !$("sections").hidden) {
      const l = lessonNow(), b = s.field.box, v = l && l.view;
      let c = { tags: [], z: 0 };
      // (a lesson with a view of its own gets the numbers only where its check names channels by number: elsewhere
      // the gaps between lines would be numbered as if they were channels)
      if (l) { if (!v || NUMBERED[l.id]) c = channelsOf(s); }
      else if (found.key === channelsKey(s)) c = found;
      sec.tags = c.tags;
      if (!sec.touched.z) sec.z = v ? v.z : sec.tags.length ? c.z : midHeight(s);
      if (!sec.touched.at) { sec.axis = v ? v.axis : "y"; sec.at = v ? v.at : sec.tags.length ? sec.tags[0].y : midAcross(s); }
      // how fine the cuts are: the spacing of the samples of this job's dose field
      const note = $("sections-field"), cell = s.field.cell, o = outcomeOf(s);
      if (note && cell) note.textContent = "The cuts come from the dose field of this job, whose samples are " + len(Math.max(cell[0], cell[1])) + " apart sideways and " + len(cell[2]) + " in height" +
        (o && o.resolved === false ? ": too far apart for the lines of this job, so the cuts are coarse." : ".") + lowPrint(s, o);
    } else if ($("sections-field")) $("sections-field").textContent = SECTIONS_FIELD;      // (nothing to cut: no sentence about the samples of the job before)
    drawSections();
  }
  function laterChannels(s, id) {
    if (id !== runId || lessonNow() || !s.done || !s.field || !s.dev || $("sections").hidden) return;
    const key = channelsKey(s), T = L.tools;
    if (found.key === key) return;
    if (typeof T.hollowCost === "function" && T.hollowCost(s) > T.hollowBudget) { found.key = key; found.tags = []; found.z = 0; found.skipped = true; return; }
    // (the search is one piece of work of up to a second: it waits until the cut face of the picture is finished and
    // while the visitor turns the picture, and then for a moment in which the browser has nothing to do)
    let tries = 0;
    const search = function () {
      if (id !== runId || timer || held) return;             // a newer job, or the visitor is typing: not now
      if (player && !player.resting && tries++ < 40) { setTimeout(search, 250); return; }
      const t = performance.now(), c = channelsOf(s);
      found.key = key; found.tags = c.tags; found.z = c.z; found.skipped = false; found.ms = Math.round(performance.now() - t);
      if (c.tags.length && viewed() === s) showSections(s);
    };
    setTimeout(function () { if (window.requestIdleCallback) window.requestIdleCallback(search, { timeout: 1500 }); else search(); }, 250);
  }
  $("sec-z").addEventListener("input", function () { const s = viewed(); if (!s || !s.field) return; sec.z = s.field.box[1][2] * this.value / 1000; sec.touched.z = true; drawSections(); });
  $("sec-at").addEventListener("input", function () { const s = viewed(); if (!s || !s.field) return; const k = sec.axis === "x" ? 0 : 1, b = s.field.box; sec.at = b[0][k] + (b[1][k] - b[0][k]) * this.value / 1000; sec.touched.at = true; drawSections(); });
  $("sec-axis").addEventListener("change", function () { const s = viewed(); sec.axis = this.value; sec.touched.at = true; if (s && s.field) { const k = sec.axis === "x" ? 0 : 1, b = s.field.box; sec.at = (b[0][k] + b[1][k]) / 2; } drawSections(); });
  if ("ResizeObserver" in window) { let was = 0; new ResizeObserver(function () { const w = $("sections").clientWidth; if (w !== was) { was = w; drawSections(); } }).observe($("sections")); }

  /* ------------------------------------------------------------- variables, state, log --- */
  /* The machine state at the end of the run: [key in result.settings, name, unit, the commands that change it].
     What decides the height of the job comes first (a job that lands in the glass or at the wrong height is read
     from these four rows), then power and speed, then the shifts sideways. A row whose value is still the one the
     simulator starts with, in a job that never names one of its commands, is marked as a start value. */
  const SETTINGS = [
    ["InvertZAxis", "InvertZAxis", "", ["InvertZAxis"]], ["InterfaceAt", "FindInterfaceAt", "µm", ["FindInterfaceAt"]], ["ZDrive", "Z-drive", "µm", ["AddZDrivePosition"]],
    ["ZOffset", "ZOffset", "µm", ["ZOffset", "AddZOffset"]],
    ["ScanMode", "Scan mode", "", ["GalvoScanMode", "PiezoScanMode"]], ["ExposureMode", "Exposure", "", ["ContinuousMode", "PulsedMode"]], ["LaserPower", "LaserPower", "%", ["LaserPower", "MultLaserPower"]],
    ["PowerScaling", "PowerScaling", "", ["PowerScaling"]], ["ScanSpeed", "ScanSpeed", "µm/s", ["ScanSpeed"]], ["ExposureTime", "ExposureTime", "ms", ["ExposureTime"]],
    ["PowerValues", "Per-point power", "", ["PowerValuesOn", "PowerValuesOff"]], ["LineNumber", "LineNumber", "", ["LineNumber"]], ["LineDistance", "LineDistance", "nm", ["LineDistance"]],
    ["XOffset", "XOffset", "µm", ["XOffset", "AddXOffset"]], ["YOffset", "YOffset", "µm", ["YOffset", "AddYOffset"]],
    ["GalvoXOffset", "GalvoXOffset", "µm", ["GalvoXOffset"]], ["GalvoYOffset", "GalvoYOffset", "µm", ["GalvoYOffset"]],
    ["StageX", "Stage x", "µm", ["MoveStageX", "StageGotoX", "CenterStage"]], ["StageY", "Stage y", "µm", ["MoveStageY", "StageGotoY", "CenterStage"]],
    ["PiezoX", "Piezo x", "µm", ["PiezoGotoX"]], ["PiezoY", "Piezo y", "µm", ["PiezoGotoY"]], ["PiezoZ", "Piezo z", "µm", ["PiezoGotoZ"]]];
  const Z_ROWS = 4;
  function showVariables(result) {
    const vt = $("variables"), stb = $("settings");
    vt.textContent = ""; stb.textContent = "";
    el("caption", "", vt, "Variables at the end of the run");
    const names = Object.keys(result.variables || {});
    if (!names.length) el("td", "", el("tr", "none", vt), "The job declares no variables.");
    names.forEach(function (n) { const tr = el("tr", "", vt); el("td", "", tr, "$" + n); el("td", "", tr, typeof result.variables[n] === "number" ? num(result.variables[n], 6) : String(result.variables[n])); });
    const cap = el("caption", "", stb, "Machine state at the end of the run");
    let any = false;
    const assumed = {}; (result.assumed || []).forEach(function (a) { assumed[a.name] = true; });
    const set = result.settings || {};
    let start = {};
    try { start = G.defaults(); } catch (e) { start = {}; }
    // every command name that the job and its files use, to tell a value the job set from one it never touched
    const used = {}, src = [ed.value].concat(isFree() ? Object.keys(state.free.files).map(function (k) { return state.free.files[k]; }) : []).join("\n");
    src.replace(/^[ \t]*([A-Za-z][A-Za-z0-9]*)/gm, function (m, name) { used[name.toLowerCase()] = true; return m; });
    const dip = Sim.objectives[state.objective].immersion === "dip-in";
    SETTINGS.forEach(function (row, at) {
      const key = row[0], v = set[key];
      if (v === undefined || (v === null && key !== "PowerValues")) return;
      const tr = el("tr", at < Z_ROWS ? "z" : "", stb); tr.dataset.key = key;
      el("td", "", tr, row[1]);
      let text = v === null ? "not set" : typeof v === "number" ? num(v, 4) + (row[2] ? " " + row[2] : "") : v === true ? "on" : v === false ? "off" : String(v);
      // the z-drive with its direction in words; InvertZAxis with what it means for this objective
      if (key === "ZDrive" && typeof v === "number") text = !v ? "at the surface" : num(Math.abs(v), 4) + " µm " + (v > 0 ? "away from the glass" : "into the glass");
      const td = el("td", "", tr, text), touched = row[3].some(function (c) { return used[c.toLowerCase()]; });
      // (with the axes turned the script's own number has the other sign)
      if (key === "ZDrive" && result.axisTurned && v) el("small", "", td, "the script counts this as " + (v < 0 ? "+" : "−") + num(Math.abs(v), 4) + " µm");
      if (key === "StageX" && result.axisTurned && v) el("small", "", td, "in the picture this is " + (v < 0 ? "+" : "−") + num(Math.abs(v), 4) + " µm");
      if (key === "InvertZAxis") el("small", "", td, result.axisTurned ? (dip ? "the objective is dip-in and expects 1" : "the objective is oil immersion and expects 0") + ": x and z count the other way round in this job" :
        v === 1 ? "dip-in writing" : "the objective looks through the glass");
      if (assumed[key]) el("small", "", td, "assumed: the job did not set it");
      else if (!touched && v === start[key]) { td.insertBefore(el("small", "start", null, "start value"), td.firstChild).title = "The job did not set it: this is the value the simulator starts with"; tr.dataset.start = "1"; any = true; }
    });
    if (any) cap.textContent = "Machine state at the end of the run. Grey, start value: the job did not set it.";
  }
  function showLog(result) {
    const ol = $("log"); ol.textContent = "";
    const log = result.log || [];
    if (!log.length) { el("li", "none", ol, "Nothing yet. MessageOut and ShowVar write here."); return; }
    log.slice(0, 300).forEach(function (e) { const li = el("li", "", ol); el("span", "", li, e.line ? placeText(placeOf(e), true) : ""); li.append(e.text); });
    if (log.length > 300) el("li", "none", ol, (log.length - 300) + " more lines are not shown.");
  }

  /* --------------------------------------------------------------------------- files --- */
  // Free play can hold the files that the include lines of its job load. They are read in this browser (nothing is
  // sent anywhere), kept with the free-play job, and found by their name alone, whatever the folders and the capitals
  // of the include line. Lessons have none.
  const FILE_MAX = 2e6;      // characters of one file: more than that is no job a browser should run
  const filesBox = $("files");
  let filesView = null, filesAt = 0, filesSaid = "";
  // the name under which free play holds a file that the job or a message names (found as an include line finds it:
  // by its name alone, whatever the folders and the capitals), or null
  function fileNamed(name) {
    const want = String(name).replace(/^.*[\\/]/, "").toLowerCase(), names = Object.keys(state.free.files);
    for (let i = 0; i < names.length; i++) if (names[i].toLowerCase() === want) return names[i];
    return null;
  }
  /* Include lines that name one file name in two different folders (a\slice.gwl and b\slice.gwl): an include is looked
     up by the file name alone, so both would load the same file, and the job would be built from the wrong part
     without a word. Looks at the job and at the files it can include: [{ name, paths }]. */
  function sameNames(script) {
    const by = {}, out = [], texts = [String(script)].concat(Object.keys(state.free.files).map(function (k) { return state.free.files[k]; }));
    texts.forEach(function (t) {
      const re = /^[ \t]*include[ \t]+"?([^"\r\n%]+?)"?[ \t]*(?:%.*)?$/gim;
      let m;
      while ((m = re.exec(t))) {
        const path = m[1].trim(), norm = path.replace(/\\/g, "/").replace(/^\.\//, ""), cut = norm.lastIndexOf("/");
        if (cut < 0) continue;                                                   // (a bare name and a path may well be the same file)
        const name = norm.slice(cut + 1), key = name.toLowerCase(), q = by[key] = by[key] || { name: name, folders: [], paths: [] };
        if (q.folders.indexOf(norm.slice(0, cut).toLowerCase()) < 0) { q.folders.push(norm.slice(0, cut).toLowerCase()); q.paths.push(path); }
      }
    });
    Object.keys(by).forEach(function (k) { if (by[k].folders.length > 1) out.push({ name: by[k].name, paths: by[k].paths.slice(0, 4) }); });
    return out;
  }
  // open a file under the editor at one of its lines (a message or the report names a line of an included file)
  function lookAtFile(name, line) {
    if (!filesBox || !isFree()) return false;
    const key = fileNamed(name);
    if (!key) return false;
    filesView = key; filesAt = line || 0;
    showFiles(study ? study.result : null);
    return true;
  }
  const kb = function (n) { return n < 1000 ? n + " characters" : n < 1e6 ? num(n / 1000, n < 1e4 ? 1 : 0) + " kB" : num(n / 1e6, 1) + " MB"; };
  function showFiles(result) {
    if (!filesBox) return;
    filesBox.hidden = !isFree();
    if (!isFree()) return;
    const files = state.free.files, names = Object.keys(files).sort(function (a, b) { return a.toLowerCase() < b.toLowerCase() ? -1 : 1; }), ul = $("files-list"), view = $("files-view");
    ul.textContent = "";
    if (filesView && !Object.prototype.hasOwnProperty.call(files, filesView)) filesView = null;
    names.forEach(function (name) {
      const li = el("li", "", ul), text = files[name]; li.dataset.file = name;
      el("code", "", li, name);
      el("span", "", li, count(text ? text.replace(/\r?\n$/, "").split("\n").length : 0, "line") + ", " + kb(text.length));
      const look = el("button", "", li, filesView === name ? "Hide" : "Look"); look.type = "button"; look.dataset.act = "look";
      look.setAttribute("aria-expanded", filesView === name ? "true" : "false"); look.setAttribute("aria-label", (filesView === name ? "Hide the file " : "Look at the file ") + name);
      look.addEventListener("click", function () { filesView = filesView === name ? null : name; filesAt = 0; showFiles(study ? study.result : null); });
      const rm = el("button", "", li, "Remove"); rm.type = "button"; rm.dataset.act = "remove"; rm.setAttribute("aria-label", "Remove the file " + name);
      rm.addEventListener("click", function () { removeFile(name); });
    });
    ul.hidden = !names.length;
    view.hidden = !filesView;
    view.textContent = "";
    if (filesView) {
      // the file with its line numbers; of a long file the part around the line that was asked for (filesAt)
      const lines = files[filesView].replace(/\n$/, "").split("\n"), MAXL = 400;
      const at = filesAt >= 1 && filesAt <= lines.length ? filesAt : 0;
      const from = lines.length <= MAXL ? 0 : Math.max(0, Math.min(lines.length - MAXL, (at || 1) - 1 - MAXL / 2)), to = Math.min(lines.length, from + MAXL);
      let mark = null;
      if (from > 0) el("span", "gap", view, "… " + count(from, "line") + " above\n");
      for (let i = from; i < to; i++) {
        const row = el("span", "l", view, lines[i] + "\n"); row.dataset.n = String(i + 1);
        if (i + 1 === at) { row.classList.add("at"); mark = row; }
      }
      if (to < lines.length) el("span", "gap", view, "… " + count(lines.length - to, "more line"));
      view.style.setProperty("--digits", String(String(to).length));
      view.setAttribute("aria-label", "The file " + filesView + (at ? ", line " + at + " marked" : ""));
      view.dataset.file = filesView; view.dataset.at = at ? String(at) : "";
      if (mark) view.scrollTop = Math.max(0, mark.offsetTop - view.clientHeight / 2);
    }
    // what the job asks for and does not find
    const missing = [];
    (result ? result.problems : []).forEach(function (q) { if (q.code === "include-missing" && q.wanted && missing.indexOf(q.wanted) < 0) missing.push(q.wanted); });
    filesBox.dataset.missing = missing.join("|");
    const twice = sameNames(ed.value);
    filesBox.dataset.twice = twice.map(function (t) { return t.name; }).join("|");
    $("files-note").textContent = (missing.length ? "The job asks for " + missing.map(function (m) { return "'" + m + "'"; }).join(", ") + ", which is not here: add it. " : "") +
      twice.map(function (t) { return "The job includes '" + t.paths.join("' and '") + "': free play finds a file by its name alone and holds one file per name, so these lines load the same '" + t.name + "'. Rename one of the files and its include line. "; }).join("") +
      (names.length ? count(names.length, "file") + ", kept with the free-play job" + (state.filesKept ? " in this browser." : ": too large to be kept by this browser, so they last until the page is closed.") :
        missing.length ? "" : "None. If the job has include lines, add their files here.") +
      (filesSaid ? " " + filesSaid : "");
    if (missing.length && !$("files-name").value) $("files-name").value = missing[0];
  }
  function addFiles(list, said) {
    const files = state.free.files, notes = [], came = {};
    let added = 0;
    Object.keys(list).forEach(function (k) {
      const name = String(k).replace(/^.*[\\/]/, "").trim(), text = list[k], folder = String(k).replace(/[\\/]?[^\\/]*$/, "");
      if (!name || typeof text !== "string") return;
      // two files of one name (the same file name in two folders): free play holds one file per name, and says so
      if (came[name.toLowerCase()] !== undefined) {
        notes.push("'" + name + "' is there twice" + (folder && came[name.toLowerCase()] ? " (" + came[name.toLowerCase()] + ", " + folder + ")" : "") + ": free play holds one file per name, so only the first was added. Rename the other one and its include line.");
        return;
      }
      came[name.toLowerCase()] = folder;
      if (notText(text)) { notes.push("'" + name + "' is not a text file (a compiled or binary file cannot be read): not added. Choose the .gwl text file."); return; }
      if (text.length > FILE_MAX) { notes.push("'" + name + "' has " + kb(text.length) + ", more than this page takes (" + kb(FILE_MAX) + "): not added."); return; }
      // one file per name, whatever the capitals: an include line finds it that way
      const fresh = text.replace(/\r\n?/g, "\n");
      Object.keys(files).forEach(function (old) {
        if (old.toLowerCase() !== name.toLowerCase()) return;
        if (files[old] !== fresh) notes.push("'" + name + "' replaced the file of that name that was here.");
        delete files[old];
      });
      files[name] = fresh; added++;
    });
    filesSaid = (said || []).concat(notes).join(" ");
    if (added) { save(); return run({ play: false }); }
    showFiles(study ? study.result : null);
    return Promise.resolve(study);
  }
  function removeFile(name) {
    if (!Object.prototype.hasOwnProperty.call(state.free.files, name)) return Promise.resolve(study);
    delete state.free.files[name]; filesSaid = "";
    save();
    return run({ play: false });
  }
  if (filesBox) {
    const input = $("files-input"), form = $("files-form");
    $("files-add").addEventListener("click", function () { input.click(); });
    input.addEventListener("change", function () {
      const chosen = Array.from(input.files || []), got = {}, said = [];
      let left = chosen.length;
      if (!left) return;
      const done = function () { if (--left > 0) return; input.value = ""; addFiles(got, said); };
      chosen.forEach(function (file) {
        if (file.size > 4 * FILE_MAX) { said.push("'" + file.name + "' is too large for this page: not added."); done(); return; }
        const reader = new FileReader();
        reader.onload = function () { got[file.name] = String(reader.result); done(); };
        reader.onerror = function () { said.push("'" + file.name + "' could not be read."); done(); };
        reader.readAsText(file);
      });
    });
    $("files-paste").addEventListener("click", function () { form.hidden = !form.hidden; this.setAttribute("aria-expanded", form.hidden ? "false" : "true"); if (!form.hidden) ($("files-name").value ? $("files-text") : $("files-name")).focus(); });
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      const name = $("files-name").value.replace(/^.*[\\/]/, "").trim(), list = {};
      if (!name) { $("files-name").focus(); return; }
      list[name] = $("files-text").value;
      $("files-name").value = ""; $("files-text").value = ""; form.hidden = true; $("files-paste").setAttribute("aria-expanded", "false");
      addFiles(list);
    });
  }

  /* ------------------------------------------------------------------------- lessons --- */
  const stepsNav = $("steps");
  // the lesson after this one in the list of all tracks: after the last lesson of a track comes the first of the next
  function nextOf(l) { return L.lessons[L.lessons.indexOf(l) + 1] || null; }
  function lessonButton(parent, l, text) {
    const b = el("button", state.done[l.id] ? "done" : "", parent, text); b.type = "button";
    b.title = l.title; b.dataset.lesson = l.id;
    b.addEventListener("click", function () { leave(); openLesson(l.id); });
    return b;
  }
  // what was typed and has not run yet belongs to the job too (run stores the text it runs)
  function leave() { if (opened) state.scripts[state.lesson] = ed.value; }
  let opened = false;                       // a lesson or free play stands in the editor (false only while the page starts)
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
    const f = el("button", "free", stepsNav); f.type = "button"; f.dataset.lesson = "free";
    if (structures().length) { el("span", "wide", f, "Structures of the group and free play"); el("span", "short", f, "Structures"); f.setAttribute("aria-label", "Structures of the group and free play"); }
    else f.textContent = "Free play";
    if (state.lesson === "free") f.setAttribute("aria-current", "true");
    f.addEventListener("click", function () { leave(); openFree(); if (about) toBench(); });
    // on a narrow screen a track is wider than the page: bring the open lesson into sight
    stepsNav.querySelectorAll(".lab-track [aria-current]").forEach(function (b) { const g = b.parentNode; g.scrollLeft = b.offsetLeft - g.offsetLeft - g.clientWidth / 2; });
    renderNeeds(); showForget();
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
    const l = lessonNow(), free = !l, x = free ? about : null;
    $("lesson-kicker").textContent = x ? KICKER : free ? "No task, no check" : trackOf(l).title + ", lesson " + l.number + " of " + trackOf(l).lessons.length;
    $("lesson-title").textContent = x ? x.title : free ? "Free play" : l.title;
    $("lesson-goal").textContent = x ? x.note + " This is a teaching job written for this site, not a file of the group. Change it, break it, and read what the report says." : free ? "Write a job of your own, or paste one from your machine: a line the simulator does not know is skipped with a warning, and the files a job includes go under the editor. " +
      "Or load a structure of the group or a practice piece, change it, break it, and read what the report says. The job is kept in this browser, and Copy link under the editor makes an address that opens it anywhere." : l.goal;
    $("lesson-physics").textContent = free ? "Good questions to ask the simulator: what is the thinnest line that still stays? How close can two of them be? What is the steepest overhang that holds? How much power does a dense block need, compared with a single line? Its answers are those of a simplified model; the questions are the ones to take to the real machine." : l.physics;
    const mod = $("lesson-module"); mod.textContent = "";
    if (!free && l.module) { mod.append("The course module that teaches this: "); const a = el("a", "", mod, l.module.title); a.href = "../" + l.module.href; mod.append("."); }
    $("lesson-note").hidden = !(l && l.note); $("lesson-note").textContent = l && l.note || "";
    renderFigure(l); renderSizes(l);
    $("physics-h").textContent = free ? "What to ask the simulator" : l.track !== "basics" ? "Why it is built this way" : "The physics of this lesson";
    $("sections").hidden = !(free || l.track !== "basics" || l.view); sec.touched = {};
    $("free-examples").hidden = !free;
    renderAbout();
    $("lesson-steps").hidden = free; $("lesson-actions").hidden = free;
    foldHints();
    $("lesson-next").hidden = true; $("lesson-back").hidden = true; $("lesson-after").hidden = true;
    $("lesson-steps").textContent = ""; $("lesson-verdict").textContent = ""; $("lesson-verdict").className = "lab-verdict";
    folds.routine = folds.notes = folds.errors = folds.report = false;      // another job: its messages start folded
    if ($("series-powers")) $("series-powers").value = "";                  // (the powers of a dose test belong to one job)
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
    ["Size", "Real base", "Here", "Real size is"].forEach(function (t) { el("th", "", head, t).scope = "col"; });
    list.forEach(function (r) {
      const tr = el("tr", "", body), unit = r[5] == null ? " µm" : r[5];
      el("th", "", tr, r[0]).scope = "row"; el("td", "", tr, r[1] + unit); el("td", "", tr, r[2] + unit);
      el("span", "", el("td", "", tr), MARKS[r[3]] + (r[4] ? ", p. " + r[4] : "")).dataset.mark = r[3];
    });
    el("p", "lab-fine", box, "Pages of A. Bayazeed, bachelor thesis, TU Kaiserslautern, 2020. Sizes read from a figure are 5 to 10 % or 2 to 3 µm uncertain. Your sizes are chosen by us, mostly 1 : 10. The script is new, not the one of the thesis.");
  }
  /* The check of a lesson. Three things stand apart:
       the list        every line of the check: done (a tick), open, or "not judged yet" (it depends on a line that is
                       still open, so nothing can be said about it: neither ticked nor failed)
       the verdict     one line about THIS run only
       what comes next the lesson's next step and the button to the next lesson: they stay once the lesson is passed,
                       whatever the learner tries afterwards (the next steps are experiments that break the pass) */
  function showGrade() {
    const l = lessonNow(), ul = $("lesson-steps"), verdict = $("lesson-verdict");
    if (!l || !study) { grade = null; return; }
    grade = L.grade(l, study);
    const m = l.machine, standard = study.objective === m.objective && study.resist === m.resist;
    ul.textContent = ""; delete ul.dataset.before; delete verdict.dataset.before;
    // (a job that the lesson does not judge, because it is too large for a lesson or its lines are too fine for the
    // dose field, is neither "not yet" nor "nearly": the grade says in its own words why it is not judged, in the
    // first line of the list and in its message)
    const unjudged = grade.judged === false;
    ul.dataset.judged = unjudged ? "0" : "1";
    grade.steps.forEach(function (q) {
      const wait = !q.ok && !!q.pending, li = el("li", q.ok ? "ok" : wait ? "wait" : "", ul, q.text);
      li.dataset.ok = q.ok ? "1" : "0";
      if (wait) { li.dataset.pending = "1"; el("span", "lab-pending", li, unjudged ? "not judged" : "not judged yet").title = unjudged ? "This job is not judged: the first line of the list says why" : "This line can be judged only when the lines before it are done"; }
    });
    const steps = grade.steps, open = steps.filter(function (q) { return !q.ok && !q.pending; }).length, wait = steps.filter(function (q) { return !q.ok && q.pending; }).length;
    let pass = grade.pass;
    // (a job with an error, or one that the simulator stopped, has no list: the message of the grade says why)
    const left = (open ? open + " of " + steps.length + " still open" : "") + (wait ? (open ? ", " : "") + wait + " of " + steps.length + " not judged yet" : "") + ".";
    let message = pass ? "Passed." : !steps.length || unjudged ? grade.message : grade.nothing ? "Not yet: the print report says “" + grade.nothing + "”. " + left : open + wait === steps.length ? "Not yet. The list shows what the lesson asks for." :
      (open === 1 && !wait ? "Nearly: " : "") + left;
    if (pass && !standard) { pass = false; message = "This would pass, but the lesson is made for another machine: " + Sim.objectives[m.objective].name + " with " + Sim.resists[m.resist].name + ". Set both back to count it."; }
    // (the learner's own job: anything but the solution that "Show a solution" loaded and that nobody touched since.
    // A learner who writes the same lines by themselves has done the lesson.)
    const own = !(state.given[l.id] && ed.value.trim() === l.solution.trim());
    if (pass && !own) message = "This is the stored solution, and it passes. Change something and find your own way: the lesson counts as passed when your own job does it.";
    verdict.textContent = message;
    verdict.className = "lab-verdict" + (pass ? " pass" : "");
    verdict.dataset.pass = pass ? "1" : "0";
    if (pass && own && !state.done[l.id]) { state.done[l.id] = true; save(); renderSteps(); machineNote(); }
    const done = !!state.done[l.id], after = $("lesson-after");
    after.textContent = ""; after.hidden = !((pass || done) && l.next);
    if (!after.hidden) { el("b", "", after, done ? "You have passed this lesson. Try this next:" : "Try this next:"); after.append(" " + l.next); }
    after.dataset.done = done ? "1" : "0";
    const next = nextOf(l), b = $("lesson-next");
    b.hidden = !((pass || done) && next);
    b.textContent = next && next.track !== l.track ? "Go on: " + trackOf(next).title : "Next lesson";
    showBack(); showForget();
  }
  /* Hints appear one by one, under the editor, where they are typed. The newest is open; the earlier ones fold to a
     line each and open again on a click. */
  function foldHints() {
    $("lesson-hints").textContent = ""; state.hints = 0;
    $("lesson-hint").disabled = false; $("lesson-hint").textContent = "Give me a hint";
  }
  $("lesson-hint").addEventListener("click", function () {
    const l = lessonNow(), ol = $("lesson-hints"); if (!l) return;
    if (state.hints < l.hints.length) {
      Array.from(ol.querySelectorAll("details")).forEach(function (d) { d.open = false; });
      const text = l.hints[state.hints], d = el("details", "", el("li", "", ol)), sum = el("summary", "", d);
      state.hints++;
      el("b", "", sum, "Hint " + state.hints + " of " + l.hints.length);
      el("span", "", sum, text);                    // (the folded line shows how the hint begins)
      el("p", "", d, text);
      d.open = true;
      d.scrollIntoView({ block: "nearest" });
    }
    if (state.hints >= l.hints.length) { this.disabled = true; this.textContent = "No more hints"; } else this.textContent = "Another hint";
  });
  /* "Start this lesson again" and "Show a solution" replace the job in the editor. A job of the learner's own (neither
     the starter nor the stored solution) is kept before that, per lesson and in the browser's store, and "Back to my
     job" brings it back. Going back keeps what the editor held, if that was changed too: nothing is ever lost. */
  function keepOwn(l) {
    const text = ed.value;
    if (text.trim() && text.trim() !== l.starter.trim() && text.trim() !== l.solution.trim()) state.own[l.id] = text;
  }
  function showBack() {
    const l = lessonNow(), b = $("lesson-back"), mine = l ? state.own[l.id] : null;
    b.hidden = !(typeof mine === "string" && mine !== ed.value);
  }
  $("lesson-reset").addEventListener("click", function () { const l = lessonNow(); if (l) { keepOwn(l); delete state.given[l.id]; ed.set(l.starter); foldHints(); run({ play: true }); } });
  $("lesson-solution").addEventListener("click", function () { const l = lessonNow(); if (l) { keepOwn(l); state.given[l.id] = true; ed.set(l.solution); run({ play: true }); } });
  // what the learner types is their own from the first key on, also when it ends up as the stored solution
  ed.on("input", function () { if (!isFree() && state.given[state.lesson]) { delete state.given[state.lesson]; save(); } });
  $("lesson-back").addEventListener("click", function () {
    const l = lessonNow(), mine = l ? state.own[l.id] : null;
    if (typeof mine !== "string") return;
    delete state.own[l.id]; keepOwn(l); delete state.given[l.id];
    ed.set(mine); run({ play: false }); ed.focus();
  });
  $("lesson-next").addEventListener("click", function () { const l = lessonNow(), next = l && nextOf(l); if (next) { leave(); openLesson(next.id); $("lessons").scrollIntoView({ block: "start" }); } });
  /* "Forget my progress": the marks of the passed lessons and the learner's jobs of all lessons leave the browser's
     store, after a second click. Free play keeps its job and its machine. */
  const forgetBox = $("forget-box");
  function showForget() {
    if (!forgetBox) return;
    // (run() stores the job of the open lesson at every run, so the store knows it)
    const any = Object.keys(state.done).length > 0 || Object.keys(state.own).length > 0 ||
      L.lessons.some(function (l) { const t = state.scripts[l.id]; return typeof t === "string" && t !== l.starter; });
    if (!any && !$("forget-ask").hidden) { $("forget-ask").hidden = true; $("forget").setAttribute("aria-expanded", "false"); }
    if (any) $("forget-said").textContent = "";
    forgetBox.hidden = !any && !$("forget-said").textContent;
    $("forget").hidden = !any;
  }
  if (forgetBox) {
    const ask = function (open) { $("forget-ask").hidden = !open; $("forget").setAttribute("aria-expanded", open ? "true" : "false"); };
    $("forget").addEventListener("click", function () { $("forget-said").textContent = ""; ask($("forget-ask").hidden); });
    $("forget-no").addEventListener("click", function () { ask(false); $("forget").focus(); });
    $("forget-yes").addEventListener("click", function () {
      state.done = {}; state.own = {}; state.given = {};
      L.lessons.forEach(function (l) { delete state.scripts[l.id]; });
      ask(false);
      $("forget-said").textContent = "Forgotten: no lesson is marked as passed, and every lesson starts with its own job again.";
      save(); machineNote();
      if (isFree()) { renderSteps(); showForget(); } else openLesson(state.lesson);
    });
  }

  function setMachine(objective, resist) {
    if (objective && Sim.objectives[objective]) state.objective = objective;
    if (resist && Sim.resists[resist]) state.resist = resist;
    machineNote();
  }
  /** Open a lesson by id or number. script: load this text instead of the kept one. */
  function openLesson(which, script) {
    const l = L.lessons.filter(function (x) { return x.id === which || String(x.number) === String(which); })[0];
    if (!l) return Promise.resolve(null);
    opened = true; keptNow = false;
    state.lesson = l.id; look = l.look || null; cutNext = l.cut || null; about = null;
    shown = null; setStale(null);                     // the job of another lesson is not "the last job that ran" of this one
    setMachine(l.machine.objective, l.machine.resist);
    showChoice(); showFiles(null); showReal(true);
    placePicture(false); endStill();
    renderSteps(); renderBrief();
    // (a text that is handed in, by a link or by a program, is not the learner's own when it is the stored solution)
    if (typeof script === "string") { if (script.trim() === l.solution.trim()) state.given[l.id] = true; else delete state.given[l.id]; }
    ed.set(typeof script === "string" ? script : typeof state.scripts[l.id] === "string" ? state.scripts[l.id] : l.starter);
    followAddress();
    return run({ play: "auto" });
  }
  /** Open free play. script: load this text instead of the kept one.
      machine: what a link or an example names, { objective, resist, threshold, damage, files, by }. It holds for this
      visit and is not stored as free play's own machine (`visit`): an objective that is named stays (between the
      two 63× objectives until the InvertZAxis line of the job changes); without one the job chooses, starting from
      63× dip-in. Without `machine`, free play comes back as it was left: with its own machine, or with what the
      link or example of this visit named.
      looking: the text is that of lookAt itself.
      more: { cut: { axis, at }: where the picture is cut open, as a link says it; back: the text is one of the visitor's
      own that comes back (backToMine), so nothing has to be kept }. */
  function openFree(script, machine, looking, more) {
    // (what the visitor wrote stays: a job of their own that makes room for this one can be brought back)
    const other = typeof script === "string" && !looking && !(more && more.back), own = other && isKnown(script);
    keptNow = other && keepMine(script);
    // (a link to a job that this browser has as the visitor's own, as after Copy link and a reload, brings nothing of somebody else)
    if (other) state.linked = machine && machine.by !== "structure" && machine.by !== "example" && !own ? textKey(script) : "";
    opened = true;
    state.lesson = "free";
    shown = null; setStale(null);
    // (another job takes the place of what was looked at: the look ends)
    if (typeof script === "string" && !looking) endLook();
    const f = state.free, text = typeof script === "string" ? script : typeof state.scripts.free === "string" ? state.scripts.free : firstJob();
    if (machine) {
      // the machine that the link or the example names holds for this visit; it is not written into free play's own (state.free)
      const named = typeof machine.objective === "string" && !!Sim.objectives[machine.objective];
      visit = { objective: named ? machine.objective : FREE.objective, resist: typeof machine.resist === "string" && Sim.resists[machine.resist] ? machine.resist : FREE.resist,
        sticky: named, invert: "none", by: machine.by === "example" || machine.by === "structure" ? machine.by : "link" };
      moved = null;
      // a calibration that a link carries is used for this visit and is not stored over the visitor's own (calFromLink);
      // the files that it carries come with it
      calFromLink(machine);
      if (plain(machine.files)) { const got = cleanFiles(machine.files); Object.keys(got).forEach(function (k) { if (got[k].length <= FILE_MAX) f.files[k] = got[k]; }); }
      choice = null;
    }
    if (state.look) lookVisit(text);
    // (the InvertZAxis lines of the job and of its files, as they stand now: a named objective holds until they change)
    if (machine && visit) visit.invert = invertKey(text);
    const m = machineOf(text);
    state.objective = m.objective; state.resist = m.resist;
    filesSaid = "";
    machineNote();
    about = structureOf(text);
    look = about && about.view || null; cutNext = more && more.cut || about && about.cut || null;
    placePicture(!!about || !!(more && more.cut));       // (a link that names a cut is about the picture, as a structure is)
    renderSteps(); renderBrief();
    ed.set(text);
    showEdited();
    followAddress();
    showStill(about && !(more && more.cut) && text.trim() === about.script.trim() ? about : null);
    return run({ play: about || cutNext ? "developed" : "auto" });      // (a structure stands there finished and cut open; Play shows how it is written)
  }

  /* -------------------------------------------- the visitor's own jobs of free play --- */
  /* Free play has one editor, and a click in the menu, a link or "Load it again" puts another job into it. A job that is the
     visitor's own (not, word for word, a structure, a practice piece, a job of a lesson or the job that a link brought) is then kept in state.mine, the last
     MINE_MAX of them, and stored with the rest. "Back to my job" brings the newest back; when the job that stands there
     is the visitor's own too, it goes to the other end of the row, so that nothing is lost and all of them come round. */
  let keptNow = false;                      // the job that was opened last took the place of one of the visitor's own
  function isMine(text) {
    const t = typeof text === "string" ? text.trim() : "";
    return !!t && textKey(t) !== state.linked && !L.examples.concat(structures()).some(function (x) { return x.script.trim() === t; }) &&
      !L.lessons.some(function (l) { return l.starter.trim() === t || l.solution.trim() === t; });
  }
  // does this browser hold the text as the visitor's own already: in free play, in a lesson, or among the jobs that wait?
  function isKnown(text) {
    const key = textKey(text), same = function (t) { return typeof t === "string" && textKey(t) === key; };
    return key !== state.linked && (opened && same(ed.value) || Object.keys(state.scripts).some(function (id) { return same(state.scripts[id]); }) || state.mine.some(function (m) { return same(m.text); }));
  }
  function hold(text, at, first) {
    if (!isMine(text)) return false;
    const m = { text: text, visit: at ? Object.assign({}, at) : null };
    state.mine = state.mine.filter(function (q) { return q.text.trim() !== text.trim(); });
    if (first) state.mine.unshift(m); else state.mine.push(m);
    state.mine = state.mine.slice(-MINE_MAX);
    return true;
  }
  // before the job `next` takes the place of what free play holds. True when something was kept.
  function keepMine(next) {
    const now = opened && isFree() ? ed.value : state.scripts.free, list = [];
    // (a file or the job of a lesson that is looked at: the job that waits for it, and the text itself when the visitor changed it)
    let text = now, at = visit, w = state.look;
    for (; w; w = w.back.look) { if (w.edited) list.unshift([text, at]); text = w.back.script; at = w.back.visit; }
    list.unshift([text, at]);
    const same = String(next).trim();
    return list.filter(function (q) { return typeof q[0] === "string" && q[0].trim() !== same && hold(q[0], q[1]); }).length > 0;
  }
  function backToMine() {
    const m = state.mine.pop();
    if (!m) return Promise.resolve(study);
    if (m.text.trim() !== ed.value.trim()) hold(ed.value, visit, true);
    visit = m.visit; moved = null; choice = null;
    const done = openFree(m.text, null, false, { back: true });
    toBench();
    return done;
  }

  /* ----------------------------------------------------- the structures of the group --- */
  /* The menu of free play has two lists: the structures of the group (window.DLWGroup, assets/lab/group.js), by family,
     and the practice pieces (LabLessons.examples). A structure that is open has a card, "About this structure".
     Which structure a job came from is read from the job itself: every one begins with a comment line of its own, its
     title. So the card is there again after a reload, for a copied link and for a job that was changed, and it goes when
     that line goes. */
  let about = null;
  /* The small pictures of the structures: assets/lab/pictures/<id>.webp, made from this very page by
     tools/lab/make-pictures.js, and their list (window.LabPictures: id -> the key of the job, its cut and its view). The
     menu shows them. And while a structure is worked out, its picture stands over the stage as a still, until the
     real one is there: only when the job is still the one the picture was made from (the key), and only for the
     structure as it stands in the menu. Without the pictures nothing is missing but them. */
  const PICTURES = plain(window.LabPictures) || {};
  function pictureOf(x) { return "../assets/lab/pictures/" + x.id + ".webp"; }
  function pictureKey(x) { return textKey(JSON.stringify([x.script, x.objective || null, x.resist || null, x.cut || null, x.view || null].concat(x.ground || []))); }
  let still = null;
  function endStill(at) {
    if (!still || (at && still !== at)) return;
    const s = still; still = null; clearInterval(s.timer);
    s.box.classList.add("gone"); setTimeout(function () { s.box.remove(); }, 260);
  }
  function showStill(x) {
    endStill();
    if (!x || PICTURES[x.id] !== pictureKey(x)) return;
    const box = el("div", "lab-still", null), m = el("img", "", box), s = still = { box: box, timer: 0 }, since = performance.now();
    box.id = "stage-still"; m.alt = ""; m.decoding = "async"; m.src = pictureOf(x); m.addEventListener("error", function () { endStill(s); });
    el("p", "", box, "A still picture. The one that you can turn is being worked out …");
    const view = player && player.view;
    box.style.height = (view && view.offsetHeight || $("stage").offsetHeight || 440) + "px";
    $("picture").append(box);
    // (it goes when the finished print stands in the picture, when something else is to be seen there, or after a while)
    s.timer = setInterval(function () { if (!about || about !== x || !state || state.lesson !== "free" || performance.now() - since > 25000 || (player && onPage && onPage.job && player.job === onPage.job && onPage.script.trim() === x.script.trim() && (player.standing || player.mode !== "developed"))) endStill(s); else if (player && player.view && player.view.offsetHeight) box.style.height = player.view.offsetHeight + "px"; }, 60);
  }
  $("picture").addEventListener("pointerdown", function () { endStill(); });

  const FIRST = "honeycomb-block";      // what a first visit to free play opens
  const KICKER = "Free play: a structure of the group";
  const titleLine = function (text) { const m = /^\s*(%[^\r\n]*)/.exec(String(text)); return m ? m[1].trim() : ""; };
  const structures = function () { return GROUP ? GROUP.list : []; };
  function structureOf(text) {
    const t = titleLine(text);
    return t.length > 3 ? structures().filter(function (x) { return titleLine(x.script) === t; })[0] || null : null;
  }
  function firstJob() { const x = GROUP && GROUP.get(FIRST); return x ? x.script : L.examples[0].script; }
  /** Open a structure of the group by its id (or by the old name of an example that it replaced). Returns the promise
      of the study, or null when there is no such structure. */
  function openStructure(id) {
    const x = GROUP ? GROUP.get(String(id)) : null;
    return x ? openFree(x.script, { objective: x.objective, resist: x.resist, by: "structure" }) : Promise.resolve(null);
  }
  function openPiece(x) { return openFree(x.script, { objective: x.objective, resist: x.resist, by: "example" }); }
  const ORIGIN = { stated: "stated", computed: "computed", read: "read from a picture", chosen: "chosen here" };
  const HOW = {
    holes: "The channels are holes. After the print a second liquid resist fills them and is hardened: that is the light guide. The simulator shows the printed block. It hardens polymer and knows no refractive index, so it cannot show where the light goes.",
    cores: "The light guides are written with more power inside a weaker block. The cut shows them by their stronger dose. The simulator hardens polymer and knows no refractive index, so it cannot show where the light goes.",
    solid: "The part is used as it is printed. The simulator shows its shape; it does not know what light does in it.",
  };
  // one source: names, "title", venue, year, with its link
  function citeIn(p, c) {
    p.append(c.names + ": ");
    if (c.url && /^https?:/.test(c.url)) { const a = el("a", "", p, c.title); a.href = c.url; a.rel = "noopener"; } else el("i", "", p, c.title);
    p.append(". " + c.venue + (String(c.venue).indexOf(String(c.year)) >= 0 ? "" : " (" + c.year + ")") + ".");
  }
  function tableIn(box, caption, heads, rows) {
    const table = el("table", "", el("div", "lab-scroll lab-whole", box)), tr = el("tr", "", el("thead", "", table)), body = el("tbody", "", table);
    table.setAttribute("aria-label", caption);
    heads.forEach(function (t) { el("th", "", tr, t).scope = "col"; });
    rows.forEach(function (r) {
      const row = el("tr", "", body);
      r.forEach(function (c, i) { const td = el(i ? "td" : "th", "", row); if (!i) td.scope = "row"; if (typeof c === "function") c(td); else td.textContent = c; });
    });
    return table;
  }
  // (a number of a source with all the digits it was given with: 467.5 stays 467.5)
  const amount = function (v) { return typeof v === "number" ? num(v, Math.min(6, (String(v).split(".")[1] || "").length)) : String(v); };
  /* "Back to my job", and the sentence that says that the visitor's own job was kept, for as long as that is new. In one column
     both stand right under the title then, over the picture: under the picture nobody would see them. The sentence says
     only what holds: a browser that stores nothing, or not that much, keeps the job until the page is closed. */
  function sayKept() {
    const back = $("structure-back"), said = $("structure-said"), line = $("structure-kept"), mine = isFree() && !state.look && state.mine.length > 0, news = mine && keptNow;
    const text = !news ? "" : state.mineStored < 1 ? "Your own job is kept only until you close or reload this page: this browser did not store it. To keep it, press Back to my job, then Copy link or Save my script." :
      "Your own job is kept: Back to my job brings it back." + (state.mine.length >= MINE_MAX ? " The page keeps your last " + MINE_MAX + " jobs." : "");
    back.hidden = !mine; said.hidden = !news;
    if (said.textContent !== text) said.textContent = text;
    const near = !!line && news && !!oneColumn && oneColumn.matches, to = near ? line : $("structure-tools");
    if (line) line.hidden = !near;
    if (back.parentNode !== to) to.append.apply(to, near ? [said, back] : [back, said]);
    return mine;
  }
  if (oneColumn) { if (oneColumn.addEventListener) oneColumn.addEventListener("change", sayKept); else if (oneColumn.addListener) oneColumn.addListener(sayKept); }
  function renderAbout() {
    const box = $("about-structure"), x = isFree() ? about : null;
    markMenu();
    const mine = sayKept();
    if (!box) return;
    box.hidden = !x; $("structure-tools").hidden = !isFree() || !(structures().length || mine);
    $("structure-menu").hidden = !structures().length;
    $("structure-card").hidden = !x; $("structure-again").hidden = true;
    box.dataset.structure = x ? x.id : "";
    const inner = $("about-structure-text"); inner.textContent = "";
    if (!x) return;
    const changed = el("p", "lab-changed", inner, "You changed this job. The text below describes the job as it was."); changed.id = "about-changed"; changed.hidden = true;
    el("p", "", inner, x.what);
    el("p", "", inner, HOW[x.how] || HOW.solid);
    const src = el("p", "lab-source", inner); el("b", "", src, "From: "); citeIn(src, x.paper);
    (x.paper.more || []).forEach(function (c) { const p = el("p", "lab-source", inner); el("b", "", p, "Also: "); citeIn(p, c); });
    el("h4", "", inner, "Sizes of the real sample");
    tableIn(inner, "Sizes of the real sample", ["Size", "Real sample", "This number is"], x.real.map(function (r) {
      return [r.what, amount(r.value) + (r.unit ? " " + r.unit : ""), function (td) {
        el("span", "", td, ORIGIN[r.mark] || r.mark).dataset.mark = r.mark;
        if (r.where) td.append(": " + r.where);
      }];
    }));
    el("h4", "", inner, "What this job writes");
    el("p", "", inner, x.section);
    if (x.full.length) {
      el("h4", "", inner, "From this job to the real size");
      el("p", "", inner, "Every size stands at the top of the job. These values lead to the finished sizes of the real sample. It is often too large for this page, which then shows only the first part of it.");
      if (x.finished) el("p", "", inner, x.finished);
      tableIn(inner, "Values that lead to the real size", ["In the job", "Set it to", "What it is"], x.full.map(function (f) { return [function (td) { el("code", "", td, f.name); }, amount(f.value), f.note || ""]; }));
    } else if (x.finished) el("p", "", inner, x.finished);
    el("p", "lab-fine", inner, "This is a teaching job, written for this site from the published numbers above. It is not a file of the group. The powers in it are those of the simulator, not of a machine.");
  }
  // the job was changed: one click loads it again. The title line went: the card goes with it.
  function showEdited() {
    if (!isFree()) return;
    const x = structureOf(ed.value);
    if (x !== about) { about = x; renderBrief(); }
    // (sent: the job is, word for word, the one that a link brought: somebody changed it, but not this visitor)
    const changed = !!x && ed.value.trim() !== x.script.trim(), sent = changed && textKey(ed.value) === state.linked, again = $("structure-again");
    again.hidden = !changed;
    again.title = "Loads the structure as it was. " + (sent ? "The changed job is still in the link that brought it." : "Your changed job is kept: Back to my job brings it back.");
    if (!x) return;
    $("about-changed").hidden = !changed;
    $("about-changed").textContent = (sent ? "The link brought a changed job." : "You changed this job.") + " The text below describes the job as it was.";
    $("lesson-kicker").textContent = KICKER + (sent ? ", changed" : changed ? ", changed by you" : "");
  }
  function markMenu() {
    document.querySelectorAll("#structures button").forEach(function (b) { if (isFree() && about && b.dataset.structure === about.id) b.setAttribute("aria-current", "true"); else b.removeAttribute("aria-current"); });
  }
  // after a click in the menu (a structure or a practice piece), which stands far below, or on "Free play": the picture comes
  // into view, and the title of what is open has the focus. In one column the title leads, and what belongs to it follows. (quiet: a page that has just been loaded by a link leaves the focus at its start)
  function toBench(quiet) {
    const left = document.querySelector(".lab-left"), title = $("lesson-title");
    if (oneColumn && oneColumn.matches) $("lessons").scrollIntoView({ block: "start" });
    else { $("picture-far").scrollIntoView({ block: "start" }); left.scrollTop = 0; }
    if (quiet) return;
    title.tabIndex = -1; title.focus({ preventScroll: true });
  }
  (function () {
    const box = $("structures");
    if (!box) return;
    $("structures-box").hidden = !structures().length;
    if (GROUP) GROUP.families.forEach(function (f) {
      const list = structures().filter(function (x) { return x.family === f.id; });
      if (!list.length) return;
      const part = el("section", "lab-family", box), h = el("h4", "", part, f.title); h.id = "family-" + f.id; part.setAttribute("aria-labelledby", h.id);
      el("p", "", part, f.note);
      const ul = el("ul", "lab-examples", part);
      list.forEach(function (x) {
        const b = el("button", "", el("li", "", ul)); b.type = "button"; b.dataset.structure = x.id;
        if (PICTURES[x.id]) { const m = el("img", "", b); m.alt = ""; m.loading = "lazy"; m.decoding = "async"; m.width = 88; m.height = 84; m.src = pictureOf(x); m.addEventListener("error", function () { m.remove(); }); b.classList.add("pictured"); }
        const t = el("b", "", b, x.title); t.append(" "); el("small", "", t, String(x.paper.year)); el("span", "", b, x.note);
        b.addEventListener("click", function () { openStructure(x.id); toBench(); });
      });
    });
    const go = function (id) { return function () { const h = $(id); h.scrollIntoView({ block: "start" }); h.tabIndex = -1; h.focus({ preventScroll: true }); }; };
    $("structure-card").addEventListener("click", go("about-structure-h"));
    $("structure-menu").addEventListener("click", go("structures-h"));
    $("structure-again").addEventListener("click", function () { if (about) { openStructure(about.id); $("structure-card").focus({ preventScroll: true }); } });
    $("structure-back").addEventListener("click", function () { backToMine(); });
    $("structures-up").addEventListener("click", function () { toBench(); });
    ed.on("input", showEdited);
    ed.on("input", function () { if (!stillNamed()) followAddress(); });
  })();
  // the practice pieces of free play
  (function () {
    const ul = $("examples");
    L.examples.forEach(function (x) {
      const b = el("button", "", el("li", "", ul)); b.type = "button"; b.dataset.example = x.id;
      el("b", "", b, x.title); el("span", "", b, x.note);
      b.addEventListener("click", function () { openPiece(x); toBench(); });
    });
  })();

  /* --------------------------------------------------------------------------- links --- */
  // #lesson=4 (a basic lesson)   #lesson=wg-block (any lesson by its id)   #lesson=free (free play)   #example=dose-series (a structure of the group or a practice piece by its id; the old names that DLWGroup.aliases knows; any other name opens what a first visit shows)   #script=<base64url of the UTF-8 text>   (and the player's #gwl=<url-encoded text>)
  // A job link may add: &objective=  &resist=  &threshold=  &damage= (a calibration, percent)  &files=<base64url of the JSON { name: text }>.
  // A link that names an objective keeps it; one that names none lets the job choose.
  // #lesson=free takes the same names for the machine (the page writes them itself: see addressNow).
  // #script=, #gwl= and #example= may also say &cut=y,0.55 (the axis, and the place in µm, which may be left out): the
  // picture opens finished and cut open there.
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
    const machine = { objective: q.objective ? dec(q.objective) : null, resist: q.resist ? dec(q.resist) : null, threshold: q.threshold ? dec(q.threshold) : null, damage: q.damage ? dec(q.damage) : null, files: null };
    if (q.files) { try { machine.files = plain(JSON.parse(fromBase64Url(q.files))); } catch (e) { machine.files = null; } }
    const c = /^([xyz])(?:,(-?\d{1,4}(?:\.\d{1,4})?))?$/.exec(q.cut ? dec(q.cut) : ""), cut = c ? { axis: c[1], at: c[2] === undefined ? null : +c[2] } : null;
    if (q.lesson) return { lesson: dec(q.lesson), machine: q.lesson === "free" && (machine.objective || machine.resist) ? machine : null };
    if (q.example) {
      const id = dec(q.example), byId = function (e) { return e.id === id; };
      // (an old link to a practice piece that is gone and that no structure took the place of: what a first visit shows)
      const group = structures().filter(byId)[0] || (L.examples.some(byId) ? null : GROUP && (GROUP.get(id) || GROUP.get(FIRST))), x = group || L.examples.filter(byId)[0];
      if (!x) return null;
      const own = !!(machine.objective && Sim.objectives[machine.objective]);
      return { script: x.script, cut: cut, whole: x.script, machine: Object.assign(machine, { objective: own ? machine.objective : x.objective, resist: machine.resist || x.resist, by: own ? "link" : group ? "structure" : "example" }) };
    }
    if (q.script) { const t = fromBase64Url(q.script); if (t != null) return { script: t, cut: cut, machine: machine }; return null; }
    if (q.gwl != null) return { script: dec(q.gwl), cut: cut, machine: machine };
    return null;
  }
  let byAddress = false;                    // the address itself opens the job: it stays as it is
  function openFromHash() { byAddress = true; try { return openFrom(readHash()); } finally { byAddress = false; } }
  function openFrom(h) {
    if (!h) return null;
    if (h.lesson === "free") return openFree(undefined, h.machine || undefined);            // free play as it was left
    if (h.lesson) { const l = L.lessons.filter(function (x) { return x.id === h.lesson || String(x.number) === String(h.lesson); })[0]; return l ? openLesson(l.id) : null; }
    // A page that is loaded again (Reload, or the way back from another page) shows the job as the visitor left it, not the
    // structure or practice piece of the address once more: it is the same one when both begin with the same title line.
    const mine = state.scripts.free, same = h.whole && !opened && again() && state.lesson === "free" && !state.look && typeof mine === "string" && titleLine(mine).length > 3 && titleLine(mine) === titleLine(h.whole);
    return openFree(same ? mine : h.script, h.machine, false, { cut: h.cut });
  }
  /* The address names what stands on the page, so that a reload, a bookmark or a copied address shows the same: a lesson
     (#lesson=<id>), a structure or a practice piece (#example=<id>, also when the visitor changed it: a reload brings the changed
     job, see openFrom), or free play with the visitor's own job (#lesson=free, with the machine and the calibration that a link
     named for this visit). It follows when something is opened, when the machine is chosen, and when typing makes another
     job of the one it names. An address that opened the page stays as it is until then, and so does an address without
     a name: the page then shows what it showed last. */
  function pieceOf(text) { const t = titleLine(text); return t.length > 3 ? L.examples.filter(function (x) { return titleLine(x.script) === t; })[0] || null : null; }
  function addressNow() {
    if (!isFree()) return "#lesson=" + state.lesson;
    const x = state.look ? null : about || pieceOf(ed.value), v = state.look ? null : visit;
    if (x && v && v.objective === (x.objective || FREE.objective) && v.resist === (x.resist || FREE.resist)) return "#example=" + x.id;
    if (!v) return "#lesson=free";
    const plainOne = !state.free.hand && v.objective === FREE.objective && v.resist === state.free.resist, c = linkCal;
    return "#lesson=free" + (plainOne && !c ? "" : "&objective=" + v.objective + "&resist=" + v.resist) + (c && c.threshold ? "&threshold=" + c.threshold : "") + (c && c.damage ? "&damage=" + c.damage : "");
  }
  function followAddress() {
    if (byAddress || !opened) return;
    const to = addressNow();
    if (location.hash === to) return;
    try { history.replaceState(null, "", to); } catch (e) { /* (some browsers do not, from a file) */ }
  }
  // is the job in the editor still the one that the address names? (An address that names no job is left alone.)
  function stillNamed() {
    const h = location.hash;
    if (/^#(script|gwl)=/.test(h)) return false;
    if (/^#lesson=/.test(h)) { const l = lessonNow(), id = /^#lesson=([^&]*)/.exec(h)[1]; return l ? id === l.id || id === String(l.number) : id === "free"; }
    if (!/^#example=/.test(h)) return true;
    const q = readHash(), t = titleLine(ed.value);
    return isFree() && !state.look && !!visit && !!q && t.length > 3 && titleLine(q.script) === t;
  }
  function again() {
    try { const n = performance.getEntriesByType("navigation")[0]; return !!n && (n.type === "reload" || n.type === "back_forward"); } catch (e) { return false; }
  }
  // The address of the job in the editor, with its machine. In free play also its calibration, and its files when
  // the whole stays short enough for an address that mail and chat programs do not cut (link.files says which).
  const LINK_MAX = 8000;
  function link() {
    // (free play: the objective is named only when it holds against the job; an objective that the job chose for this
    // run is chosen again where the link opens, with the sentence that says why)
    const named = !isFree() || machineOf(ed.value).sticky;
    // (a structure of the group as it is: its name is enough, and it names its machine)
    const whole = isFree() && about && ed.value.trim() === about.script.trim(), same = whole && state.objective === about.objective && state.resist === about.resist;
    let url = location.href.replace(/#.*$/, "") + (whole ? "#example=" + about.id : "#script=" + toBase64Url(ed.value)) + (same ? "" : (named ? "&objective=" + encodeURIComponent(state.objective) : "") + "&resist=" + encodeURIComponent(state.resist));
    link.files = { carried: 0, left: 0, size: 0 };
    if (!isFree()) return url;
    const f = state.free, names = Object.keys(f.files);
    const c = calNow();      // (the calibration in use, for the resist and the objective that the link names)
    if (c && c.threshold) url += "&threshold=" + c.threshold;
    if (c && c.damage) url += "&damage=" + c.damage;
    if (names.length) {
      const code = toBase64Url(JSON.stringify(f.files));
      link.files.size = names.reduce(function (n, k) { return n + f.files[k].length; }, 0);
      if (url.length + code.length + 7 <= LINK_MAX) { url += "&files=" + code; link.files.carried = names.length; } else link.files.left = names.length;
    }
    return url;
  }
  $("copy-link").addEventListener("click", function () {
    // (a made file that begins with the visitor's own header: that header is in no link)
    if (isFree() && state.look && state.look.own) { $("link").hidden = true; $("copy-state").textContent = "No link of this one: the file holds the header of your own job, and that stays in this browser. Save the file, or go back to your job."; return; }
    const url = link(), input = $("link"), status = $("copy-state");
    input.hidden = false; input.value = url;
    try { history.replaceState(null, "", url); } catch (e) { /* file:// in some browsers: the field still has it */ }
    // what the address holds of the files that the job includes
    const lf = link.files, about = lf.carried ? " with its " + count(lf.carried, "file") + "." :
      lf.left ? ". The link holds the main job only: the " + count(lf.left, "file") + " it includes (" + kb(lf.size) + ") " + (lf.left === 1 ? "is" : "are") + " too large for an address. Send " + (lf.left === 1 ? "it" : "them") + " along; whoever opens the link adds " + (lf.left === 1 ? "it" : "them") + " with Add files." : ".";
    const manual = function () { input.focus(); input.select(); status.textContent = "Copy the address from the field" + (lf.left || lf.carried ? ": it opens this job" + about : "."); };
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(url).then(function () { status.textContent = "Copied. The address opens this job" + about; }, manual);
      else manual();
    } catch (e) { manual(); }
  });
  // (a link to a structure, or one that names a cut, leads to the picture)
  const leadsToPicture = function () { const h = readHash(); return !!(h && (h.cut || h.whole && about)); };
  const NAMES = /#(lesson|example|script|gwl)=/;
  window.addEventListener("hashchange", function (e) {
    // (the way back from a place on this page, #about for example, to the job that still stands here opens nothing)
    if (e.oldURL && !NAMES.test(e.oldURL) && NAMES.test(location.hash) && stillNamed()) return;
    if (NAMES.test(location.hash)) leave();
    openFromHash(); if (leadsToPicture()) toBench();
  });
  (function () {
    const a = $("lead-structures"), x = GROUP && GROUP.get(FIRST);
    if (!a) return;
    a.parentNode.hidden = !x;
    a.addEventListener("click", function (e) { if (!x || e.ctrlKey || e.metaKey || e.shiftKey) return; e.preventDefault(); leave(); openStructure(FIRST); toBench(); });
  })();

  /* ------------------------------------------------------------- print it for real --- */
  /* The card "Print it for real" (#real): files for a real machine, made by assets/lab/export.js (window.GWLExport) in
     this browser. The page only asks, shows and saves; what stands in a file and what a check says is decided there.
       state.real   { invertZ, header, left, missed }: the z setting of the visitor's machine, asked once and stored: 1, 0, or null (not known:
                    the file takes what the job says, and 1 for dip-in when it says nothing). With oil immersion nothing
                    is asked: the file says 0. header: the settings out of the top of an own job that was pasted (GWLExport.header,
                    clean lines); every file then begins with them, and an InvertZAxis in them answers the question. Kept in the
                    store only: no link holds it, and one click removes it.
       state.look   a made file, or the job of a lesson, that stands in the editor of free play in place of the job that
                    was there: { name, kind: "file" | "job", from: the step of the card it came from, edited, own (it holds the pasted header), machine,
                    back: { lesson, script, files, visit, look } }. One click brings back what was there before (lookBack).
     A file is always made of the job that the page shows: when the editor is ahead of the picture, the job runs first. */
  const X = window.GWLExport || null;
  const realBox = $("real"), realOpen = $("real-box");
  const REAL_OFF = { stop: "Switched off: ", file: "This is a made file already. Go back to your job to make files of it." };
  // the study as export.js wants it
  // what a structure or a lesson says about finished sizes holds for its own job. One that was changed may have larger numbers by now
  function finishedOf(s, l) {
    const x = l || (isFree() ? about : null);
    if (!x || !x.finished) return "";
    if (s.script.trim() === (l ? l.solution : x.script).trim()) return x.finished;
    return (l ? "The sizes that the lesson asks for are finished sizes." : "The job that this one began from has finished sizes, and it was changed since.") +
      " A block shrinks when it is developed. Check whether the numbers of this job are finished sizes or already larger ones.";
  }
  function realJob(s) {
    const l = isFree() ? null : lessonNow();
    return { result: s.result, job: s.job, report: s.done ? reportOf(s) : [], objective: s.objective, resist: s.resist, calibration: calNow(), lesson: l,
      script: s.script, files: isFree() ? state.free.files : {}, name: jobName(), finished: finishedOf(s, l) };
  }
  // a name for the files: that of the lesson or the example the job came from, or that of the made file
  function jobName() {
    if (isFree() && state.look && state.look.kind === "file") return state.look.name.replace(/\.[a-z]+$/i, "") + (state.look.edited ? "-changed" : "");
    const l = lessonNow(), from = state.look && state.look.kind === "job" ? state.look.back.lesson : null, x = l || from ? null : L.examples.concat(structures()).filter(function (e) { return e.script.trim() === ed.value.trim(); })[0];
    return (l ? l.id : from || (x ? x.id : "my-part")).replace(/[^A-Za-z0-9_-]+/g, "-");
  }
  const isDip = function (objective) { return Sim.objectives[objective].immersion === "dip-in"; };
  // what the file says when the visitor answers nothing: the job's own InvertZAxis, else that of the objective
  function realDefaults(s) { return X.defaults({ objective: state.objective, resist: state.resist, job: s ? s.result : null, calibration: calNow(), header: ownHeader() }); }
  // the settings out of the visitor's own job, or null
  function ownHeader() { return state.real.header ? X.header({ text: state.real.header, missed: state.real.missed }) : null; }
  function realOpts(s, defaults) {
    const o = Object.assign({}, defaults || realDefaults(s));
    const h = ownHeader();
    if (isDip(state.objective)) { if (state.real.invertZ !== null) o.invertZ = state.real.invertZ; } else o.invertZ = 0;
    if (h) { o.header = h; if (h.invertZ !== null) o.invertZ = h.invertZ; }         // (their InvertZAxis counts; with an oil objective export.js refuses a 1)
    o.name = jobName();
    const powers = readPowers();
    if (powers.list) o.powers = powers.list; else delete o.powers;                       // (missing: chosen around the power of the job)
    ["from", "to", "step"].forEach(function (k) { const v = percent($("ladder-" + k).value); if (v) o[k] = v; });
    return o;
  }
  // the powers typed for the dose test: { list } or { bad: why }; an empty field leaves them to export.js. They have to rise as
  // they are typed: "35,5 40", meant as 35.5 and 40, would else become 5, 35 and 40
  function readPowers() {
    const words = $("series-powers").value.split(/[\s,;%]+/).filter(Boolean), list = words.map(Number);
    if (!words.length) return { list: null };
    if (list.length > 20 || list.some(function (p) { return !(p > 0 && p <= 100); })) return { list: null, bad: "The powers are up to 20 numbers above 0 and up to 100, for example 35, 40, 45." };
    if (list.some(function (p, i) { return i && p <= list[i - 1]; })) return { list: null, bad: "The powers have to rise from copy to copy, for example 35, 37.5, 40 (with a decimal point)." };
    return { list: list };
  }
  // is what is typed in the fields of this step something that a file can be made of? Says so at the step when not
  function realFieldsFit(kind) {
    if (kind === "series") {
      const bad = readPowers().bad || ""; $("series-powers").setAttribute("aria-invalid", bad ? "true" : "false");
      return bad;
    }
    if (kind !== "ladder") return "";
    const d = realDefaults(null), v = {};
    let bad = false;
    ["from", "to", "step"].forEach(function (k) {
      const f = $("ladder-" + k), typed = f.value.trim() !== "" || !f.validity.valid, p = percent(f.value), wrong = typed && (!f.validity.valid || p === null || p > 100);
      f.setAttribute("aria-invalid", wrong ? "true" : "false"); bad = bad || wrong; v[k] = p || d[k];
    });
    return bad ? "The powers of the ladder are numbers above 0 and up to 100." : v.from >= v.to ? "The first power of the ladder must be below the last one." : "";
  }
  // a run that is under way, or still to come because the editor is ahead of the picture, ends first
  function settle(n) {
    n = n || 0;
    const there = function () { return study && study.script === ed.value && (study.done || !study.job); };
    if (there() || n > 4) return Promise.resolve(study);
    return Promise.resolve(study && study.script === ed.value || going && going.text === ed.value ? lastRun : run({ play: false })).then(function () { return there() ? study : settle(n + 1); });
  }
  function saveFile(f) {
    // (as plain bytes: a browser that knows the type "text" may add .txt to the name)
    const url = URL.createObjectURL(new Blob([f.bytes || f.text], { type: f.type === "application/zip" ? f.type : "application/octet-stream" })), a = el("a", "", document.body);
    a.href = url; a.download = f.name; a.hidden = true; a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 60000);
  }
  function makeFile(kind) {
    const s = study, ctx = s ? realJob(s) : null, o = realOpts(s);
    if (kind === "ladder") return X.ladder(Object.assign(o, { objective: state.objective, resist: state.resist, calibration: calNow() }));
    return kind === "series" ? X.series(ctx, o) : X.print(ctx, o);
  }
  const pct = function (v) { return num(v, 1) + "\u00a0%"; };
  const size3 = function (v) { return v && v.length === 3 && v.every(isFinite) ? v.map(function (q) { return num(q, q < 10 ? 1 : 0); }).join("\u00a0×\u00a0") + "\u00a0µm" : ""; };
  const ends = function (t) { return /\?$/.test(t) ? t : t + "."; };        // (a title may be a question)
  const kilo = function (n) { return n < 1000 ? n + " bytes" : n < 1e6 ? num(n / 1000, n < 1e4 ? 1 : 0) + " kB" : num(n / 1e6, 1) + " MB"; };
  // what was made, under the buttons of its step
  function sayFile(box, f, saved, open) {
    box.textContent = "";
    if (!f.ok) { el("p", "lab-real-why", box, "No file: " + (f.why || "it could not be made.")); return; }
    // the bars: one number for each copy; in a ladder one for each step, and long bars for the row (its speed)
    const marks = f.marks || [], rows = marks.filter(function (m, i) { return m.row && marks.findIndex(function (q) { return q.row === m.row; }) === i; }), one = marks.filter(function (m) { return !m.row || m.row === rows[0].row; });
    const st = f.stats || {}, p = el("p", "", box, saved ? "Given to your browser to save: " : "Made: ");
    el("code", "", p, f.name);
    p.append([rows.length ? count(rows.length, "row") + " of " + count(one.length, "step") : st.copies > 1 ? num(st.copies) + " copies" : "", size3(st.size), st.lines ? num(st.lines) + " lines of text" : "", st.bytes ? kilo(st.bytes) : "", st.seconds ? "about " + seconds(st.seconds) + " of writing by the model" : ""]
      .filter(Boolean).map(function (t) { return ", " + t; }).join("") + ".");
    if (one.length) {
      const d = one.length > 9 ? el("details", "", box) : null, q = d ? el("p", "", d) : el("p", "", box), words = rows.length ? "Short bars and their powers" : "Bars and their powers";
      if (d) d.prepend(el("summary", "", null, words)); else q.append(words + ": ");
      q.append(one.map(function (m) { return m.n + " = " + pct(m.power); }).join(", ") + ".");
      if (rows.length) q.append(" Long bars: " + rows.map(function (m) { return m.row + " = " + num(m.speed) + " µm/s"; }).join(", ") + ".");
    }
    if (open && open.length) { const q = el("p", "", box); el("b", "", q, "Look at this before you print:"); q.append(" " + ends(open.join("; ")) + " The file says so too."); }
    if (f.remarks && f.remarks.length) {
      const d = el("details", "", box); el("summary", "", d, "What stands at the top of the file");
      // (the file breaks a long remark and moves the rest of it in; here it runs on)
      const top = el("pre", "", d, f.remarks.join("\n").replace(/\n {2,}/g, " ")); top.tabIndex = 0; top.setAttribute("aria-label", "The first lines of " + f.name);
    }
  }
  function realMake(kind, act) {
    const li = $("real-" + kind), box = li.querySelector(".lab-real-said"), wrong = realFieldsFit(kind);
    if (wrong) { box.textContent = ""; el("p", "lab-real-why", box, "No file: " + wrong); li.querySelector(".lab-real-set").open = true; return Promise.resolve(null); }
    box.textContent = "Making the file …";
    return (kind === "ladder" ? Promise.resolve() : settle()).then(afterPaint).then(function () {
      let f = null;
      try { f = makeFile(kind); } catch (e) { f = { ok: false, why: "the lab failed on it (" + (e && e.message ? e.message : e) + ")." }; }
      const look = act === "look" && f.ok;
      if (f.ok && !look) saveFile(f);
      sayFile(box, f, !look, openNow[kind]);
      madeFor[kind] = f.ok ? { name: f.name, saved: !look, on: madeOn() } : null;
      lastMade = f;
      if (kind !== "ladder") saidFor = ed.value;
      return look ? lookAt({ name: f.name, kind: "file", from: kind, own: !!state.real.header }, f.text) .then(function () { return f; }) : f;
    });
  }
  /* What a file was made for. The box below a button speaks of a file that the visitor has on disk by now: when the z setting, the
     objective or the resist changes afterwards, it may no longer look like the right one. */
  const madeFor = {};                     // for each kind: { name, saved, on: madeOn() }
  function madeOn() { return { z: realOpts(study).invertZ, objective: state.objective, resist: state.resist, header: state.real.header }; }
  function markOld() {
    const now = madeOn();
    ["ladder", "series", "print"].forEach(function (kind) {
      const m = madeFor[kind], box = $("real-" + kind).querySelector(".lab-real-said");
      if (!m || !box.textContent || (m.on.z === now.z && m.on.objective === now.objective && m.on.resist === now.resist && m.on.header === now.header)) return;
      box.textContent = ""; madeFor[kind] = null;
      if (!m.saved) return;
      const p = el("p", "lab-real-why", box, "Do not print the file you saved: "); el("code", "", p, m.name);
      if (m.on.z === now.z && m.on.objective === now.objective && m.on.resist === now.resist) p.append(" was made with another header. Save it again.");
      else p.append(" was made for InvertZAxis " + m.on.z + ", " + shortName(m.on.objective) + " with " + Sim.resists[m.on.resist].name + ". The card now says InvertZAxis " + now.z + ", " + shortName(now.objective) + " with " + Sim.resists[now.resist].name + ". Save it again.");
    });
  }
  let openNow = {};                       // what the checks ask about, by name, for each kind of file (see showReal)
  let lastMade = null;                    // (for the curious, and for the tests)
  let saidFor = null;                     // the text of the job for which a dose test or a print file was announced

  /* "Look at it in the lab", and "Take this job to free play" of a lesson: the text opens as the job of free play, on
     the machine it was made for, and what stood there before waits in state.look. */
  function lookAt(what, text) {
    state.scripts[state.lesson] = ed.value;
    if (!isFree()) while (state.look) unlook();                            // (a look that free play still held ends first)
    const now = state.look, back = now && now.kind === "file" ? now.back :
      { lesson: state.lesson, script: typeof state.scripts.free === "string" ? state.scripts.free : null, files: state.free.files, powers: $("series-powers").value, visit: visit, look: now || null };
    state.look = { name: what.name, kind: what.kind, from: what.from || "", edited: false, own: !!what.own, machine: { objective: state.objective, resist: state.resist }, back: back };
    state.free.files = {};
    visit = null;                         // (lookVisit names the machine)
    const done = openFree(text, null, true);
    showLook();                           // (the line has to stand there before the page goes to it)
    // beside the editor the picture comes into view with the line that says what is looked at; in one column that line
    // leads, and editor and picture follow it
    const left = document.querySelector(".lab-left"), line = $("look-box");
    if (!oneColumn || !oneColumn.matches) {
      $("picture-far").scrollIntoView({ block: "start" });
      left.scrollTop += line.getBoundingClientRect().top - left.getBoundingClientRect().top - 50;
    } else line.scrollIntoView({ block: "start" });
    $("look-back").focus({ preventScroll: true });
    return done;
  }
  // the machine of what is looked at: it holds like that of a link, for this visit, and again after a reload
  function lookVisit(text) {
    const m = state.look && state.look.machine;
    if (visit || !m || !Sim.objectives[m.objective] || !Sim.resists[m.resist]) return;
    visit = { objective: m.objective, resist: m.resist, sticky: true, invert: invertKey(text), by: state.look.kind };
  }
  // the files of the job that waits come back with it, or join the job that takes the place of what was looked at
  function endLook() {
    const b = state.look ? state.look.back : null;
    if (!b) return null;
    state.look = null;
    state.free.files = Object.assign({}, cleanFiles(b.files), state.free.files);
    return b;
  }
  // takes the last look back, without opening anything: what waited is in its place again. Returns { look, back }.
  function unlook() {
    const w = state.look, b = w.back, text = state.scripts.free;
    state.look = b.look; state.free.files = cleanFiles(b.files);
    if (b.script === null) delete state.scripts.free; else state.scripts.free = b.script;
    visit = b.lesson === "free" ? b.visit : null;
    // the job of a lesson that was changed in free play goes home as it is now; the one it replaces is kept (Back to my job)
    const l = L.lessons.filter(function (x) { return x.id === b.lesson; })[0] || null;
    if (l && w.kind === "job" && w.edited && typeof text === "string") {
      const was = state.scripts[l.id];
      if (typeof was === "string" && was.trim() !== l.starter.trim() && was.trim() !== l.solution.trim()) state.own[l.id] = was;
      delete state.given[l.id]; state.scripts[l.id] = text;
    }
    return { look: w, back: b, lesson: l };
  }
  function lookBack() {
    if (!state.look) return Promise.resolve(study);
    state.scripts.free = ed.value;
    const u = unlook(), done = u.lesson ? openLesson(u.lesson.id) : openFree();
    $("series-powers").value = u.back.powers || "";
    // back to the step of the card that the file came from
    if (u.look.from && X) {
      realOpen.open = true;
      const li = $("real-" + u.look.from), b = li.querySelector("[data-do=look]") || $("real-to-calib");
      li.scrollIntoView({ block: "center" }); b.focus({ preventScroll: true });
      // (the button is switched off until the job has run again; it may stay off: then the step itself takes the focus. A browser takes
      // the focus from a button that is switched off only with the next picture, so a look at once would still find it there)
      const again = function () {
        const at = document.activeElement;
        if (at && at !== document.body && !(at === b && b.disabled)) return;
        if (b.disabled) li.tabIndex = -1;
        (b.disabled ? li : b).focus({ preventScroll: true });
      };
      Promise.resolve(done).catch(function () { /* (said elsewhere) */ }).then(function () { return settle(); }).then(afterPaint).then(again, again);
    }
    return done;
  }
  function showLook() {
    const box = $("look-box"), w = isFree() ? state.look : null;
    box.hidden = !w;
    if (!w) return;
    const l = L.lessons.filter(function (x) { return x.id === w.back.lesson; })[0];
    $("look-text").textContent = w.kind === "file" ?
      "This is the file " + w.name + ", in free play." +
        (w.from === "ladder" ? " It is a test: the weakest steps have to wash away and the strongest ones have to burn, so the report below is full of warnings. That is as it should be." :
          w.from === "series" ? " It is a test: weak copies may wash away and strong ones may burn." : "") +
        (w.edited ? " You changed it: Save my script keeps your changes, going back drops them." : "") :
      "This is the job of the lesson “" + (l ? l.title : "") + "”, in free play, where your own numbers count.";
    $("look-back").textContent = l ? "Back to the lesson" : "Back to my job";
    box.dataset.kind = w.kind;
  }

  // the checks, in the style of the print report: what stops first, then what to look at; what is fine is one line
  const CHECK_LEVEL = { stop: "error", look: "warning", fine: "good" };
  function showChecks(list) {
    const ul = $("real-checks"), of = function (level) { return list.filter(function (c) { return c.level === level; }); }, stop = of("stop"), look = of("look"), fine = of("fine");
    ul.textContent = "";
    const item = function (parent, c) {
      const li = el("li", "", parent); li.dataset.level = CHECK_LEVEL[c.level]; li.dataset.code = c.id;
      el("span", "lab-rated", li, c.level);
      el("b", "", li, " " + ends(c.title.replace(/\.$/, ""))); li.append(" " + c.text);
      // (a line of the job; a line of an included file only when the check names the line that includes it as well)
      if (c.line) { const pl = placeOf(c.file && c.mainLine ? c : { line: c.line }); placeButton(li, pl, "Show " + placeText(pl, true)); }
    };
    stop.concat(look).forEach(function (c) { item(ul, c); });
    if (fine.length) foldItem(ul, "checks", count(fine.length, "check") + (fine.length === 1 ? " is fine" : " are fine"), fine.map(function (c) { return c.title.replace(/\.$/, ""); }).join("; ") + ".", fine.length, function (inner) { fine.forEach(function (c) { item(inner, c); }); });
    $("real-checks-h").textContent = "Checks of this job" + (stop.length || look.length ? ": " + [stop.length ? stop.length + " stop" : "", look.length ? look.length + " to look at" : ""].filter(Boolean).join(", ") : "");
  }
  // is a file of this step switched off, and in which words?
  function realOff(kind, why) {
    const li = $("real-" + kind), p = li.querySelector(".lab-real-off");
    p.dataset.why = why === REAL_OFF.file ? "file" : "stop";
    li.querySelectorAll("[data-make]").forEach(function (b) { b.disabled = !!why; });
    p.textContent = ""; p.hidden = !why;
    if (!why) return;
    p.append(why + " ");
    if (/^Switched off/.test(why)) { const b = el("button", "", p, "Save my script"); b.type = "button"; b.addEventListener("click", saveScript); p.append(" still works. " + scriptAsIs()); }
  }
  /* The checks stand below the five steps; what they ask about is named beside the buttons as well. The two that hold for every
     job (teaching values, the right glass) are left out, and for the dose test what is said about the powers of the job. */
  function realAsk(kind, list) {
    const p = $("real-" + kind).querySelector(".lab-real-open"), ask = list.filter(function (q) { return q.level === "look" && (!q.only || q.only === kind) && !/^(calibration|glass)$/.test(q.id) && !(kind === "series" && /^(weak|strong|part|nothing)$/.test(q.id)); });
    openNow[kind] = ask.map(function (q) { return q.title.replace(/\.$/, ""); });
    p.textContent = ""; p.hidden = !ask.length;
    if (!ask.length) return;
    p.append("Look at this first: " + ends(openNow[kind].join("; ")) + " ");
    const b = el("button", "", p, "Show the checks"); b.type = "button";
    b.addEventListener("click", function () { const h = $("real-checks-h"); h.tabIndex = -1; h.scrollIntoView({ block: "start" }); h.focus({ preventScroll: true }); });
  }
  /* Brings the card up to date with the job on the page: after every run, and when the card opens. While it is closed
     nothing is checked. waiting: a run is under way. */
  function showReal(waiting) {
    if (!X || !realBox) return;
    showLook();
    // (what was said about a file of another job goes)
    if (saidFor !== null && saidFor !== ed.value) { saidFor = null; ["series", "print"].forEach(function (kind) { $("real-" + kind).querySelector(".lab-real-said").textContent = ""; }); }
    if (!realOpen.open) return;
    if (!(isFree() && state.look && state.look.kind === "file")) markOld();     // (a made file that is looked at brings its own setting)
    const s = study, l = lessonNow(), dip = isDip(state.objective), w = isFree() ? state.look : null, made = !!(w && w.kind === "file");
    // the machine
    const wrote = !!(s && s.result.invertZAxis && s.result.invertZAxis.set), pair = $("real-pair"); pair.textContent = "";
    pair.append("For " + shortName(state.objective) + " with " + Sim.resists[state.resist].name + ". Load the same objective, holder and resist on the machine. ");
    const ch = el("button", "", pair, "Change"); ch.type = "button"; ch.setAttribute("aria-label", "Change the objective or the resist"); ch.addEventListener("click", function () { $("machine").scrollIntoView({ block: "center" }); objSel.focus({ preventScroll: true }); });
    const h = ownHeader(), d = realDefaults(s), auto = d.invertZ, mine = state.real.invertZ, given = h && h.invertZ !== null, z = given ? h.invertZ : mine === null ? auto : mine;
    $("real-z").hidden = !dip || !!given;
    showHeader(h, !!(s && s.result.settings && s.result.settings.ScanMode === "piezo"));
    document.querySelectorAll("input[name=real-z]").forEach(function (r) { r.checked = r.value === (mine === null ? "" : String(mine)); });
    $("real-z-auto").textContent = auto + (wrote ? ", as this job does" : ", as the public manuals do for dip-in");
    $("real-z-note").textContent = !dip && given && z ? "Your header says InvertZAxis 1, which is dip-in, and the lab is set to oil immersion. So no file is made: choose the dip-in objective, or remove the header." :
      !dip ? "Oil immersion: the files say InvertZAxis 0, and the button “Invert Z-Axis” of NanoWrite has to match." + (s && !wrote && !made ? " This job does not say whether it is for oil or dip-in. For a dip-in machine write InvertZAxis 1 at its top." : "") :
      (given ? "InvertZAxis " + z + " stands in your header. " + (z === 0 ? "0 is what oil immersion uses. Did that job print with oil? Then choose the oil objective: for an oil machine these files are wrong. " : "") + "The button “Invert Z-Axis” of NanoWrite has to match it." : "Look it up: open a job that printed well on your machine and read the number near its top. The button “Invert Z-Axis” of NanoWrite has to match it. Your answer is kept in this browser.") +
      (z === 0 ? (s && s.result.axisTurned ? "" : " With 0 the file turns x and z together and counts z down from the glass, but never below 0: the part is meant to come out the same.") + " No public manual shows dip-in printing with 0: check it on your machine." + (given ? "" : " Oil immersion uses 0: when that job printed with oil, choose the oil objective.") : "");
    // step 2: the numbers in use
    const c = calNow(), k = calScale();
    $("real-speed").textContent = num(Sim.resists[state.resist].referenceSpeed);
    $("real-cal").textContent = l ? "The lessons keep the teaching values: your numbers go into free play, and this job comes along." :
      c ? "The lab uses yours now: " + [c.threshold ? "hardens from " + pct(c.threshold) : "", c.damage ? "burns above " + pct(c.damage) : ""].filter(Boolean).join(", ") + "." :
        "Now the lab uses teaching values (" + pct(k.threshold) + " and " + pct(k.damage) + ").";
    $("real-to-calib").textContent = l ? "Take this job to free play" : "Type them in";
    // a lesson that builds a small model of a real part says so, with the sizes of the real one
    const from = l || (w && w.kind === "job" ? L.lessons.filter(function (x) { return x.id === w.back.lesson; })[0] : null), note = $("real-model");
    note.hidden = !(from && (from.sizes || from.track !== "basics")); note.textContent = "";
    if (!note.hidden) {
      el("b", "", note, "This is the small teaching model."); note.append(" " + (from.sizes ? "The real part is larger: " + from.sizes.filter(function (r) { return r[1] !== r[2]; }).slice(0, 3).map(function (r) {
        const unit = r[5] == null ? " µm" : r[5]; return r[0].charAt(0).toLowerCase() + r[0].slice(1) + " " + r[1] + unit + " (here " + r[2] + unit + ")"; }).join(", ") + ". " + (l ? "All sizes stand above, under “The real part and yours”." : "All sizes stand in the lesson, under “The real part and yours”.") :
        "It is made for learning and is not the finished part of a device."));
    }
    // the fields: what is taken when they are empty
    ["from", "to", "step"].forEach(function (q) { $("ladder-" + q).placeholder = d[q] == null ? "" : String(d[q]); });
    const typed = readPowers(), copies = made || typed.bad ? null : typed.list || d.powers, own = !typed.list && c && d.main && d.powers && (c.threshold || c.damage);
    $("series-powers").placeholder = d.powers ? d.powers.join(", ") : "";
    $("real-powers").textContent = copies && copies.length ? (copies.length === 1 ? "Now one copy, at " : "Now " + copies.length + " copies, from " + pct(copies[0]) + " to ") + pct(copies[copies.length - 1]) + (own && !(c.threshold && c.damage && c.damage <= c.threshold) ? ", chosen by your own numbers." : ".") : typed.bad || "";
    // step 4: what to do with the best copy
    $("real-best").textContent = !made && d.several && d.main ? "This job has several powers, and the copies change all of them by one factor: the power of the best copy divided by " + num(d.main, 1) + ". Multiply every power of the job by it." : "Write the power of the best copy into the job.";
    // the checks and what they switch off
    const wait = waiting || !s || (s.job && !s.done);
    $("real-checks").hidden = $("real-checks-h").hidden = made;
    if (made) { openNow = {}; ["series", "print"].forEach(function (kind) { realOff(kind, REAL_OFF.file); realAsk(kind, []); }); return; }
    if (wait) {
      // the list of the run before stays until the new one is there, so that the card does not jump while somebody types;
      // the buttons stay as they are, and a click waits for the end of the run (settle)
      $("real-checks-h").textContent = "Checks of this job: working it out …";
      return;
    }
    let list = [];
    try { list = X.check(realJob(s), realOpts(s, d)) || []; } catch (e) { list = [{ id: "check-failed", level: "stop", title: "The checks failed", text: String(e && e.message ? e.message : e) }]; }
    showChecks(list);
    // (a stop that names one kind of file holds for that one only: a job of which nothing stays can still have a dose test)
    ["series", "print"].forEach(function (kind) {
      const stops = list.filter(function (q) { return q.level === "stop" && (!q.only || q.only === kind); });
      realOff(kind, stops.length ? REAL_OFF.stop + stops.map(function (q) { return q.title.replace(/\.$/, ""); }).join("; ") + "." : "");
      realAsk(kind, stops.length ? [] : list);
    });
  }
  /* The header out of the visitor's own job: what was taken and what was left out, each in one line, and one click that removes it. */
  function showHeader(h, piezo) {
    const box = $("real-head"), one = h ? h.text + "|" + state.real.left.join("|") + "|" + piezo : "", t = h ? X.headerSays(h, piezo) : null;
    $("real-paste-word").textContent = h ? "Paste another one" : "Or paste the top of a job that printed well on your machine";
    if (box.dataset.shows === one) return;                 // (it stays as it is, with the focus that may be on its button)
    box.dataset.shows = one; box.hidden = !h; box.textContent = "";
    if (!h) return;
    let p = el("p", "", box);
    el("b", "", p, "Every file begins with the settings of your own job."); p.append(" They stay in this browser and are in no link. ");
    const b = el("button", "", p, "Remove them"); b.type = "button"; b.id = "real-head-off";
    b.addEventListener("click", function () { setHeader(null); $("real-paste").querySelector("summary").focus({ preventScroll: true }); });
    p = el("p", "lab-fine", box); p.append("Taken: "); el("code", "", p, t.taken.join(", ") || "nothing as it stands"); p.append("." + (t.changed.length ? " Changed, because the file needs its own: " + t.changed.join(", ") + "." : ""));
    if (state.real.left.length) el("p", "lab-fine", box, "Left out: " + state.real.left.join("; ") + ".");
  }
  function setHeader(h) { state.real.header = h ? h.text : ""; state.real.left = h ? h.left : []; state.real.missed = h ? h.missed : []; save(); showReal(false); }
  /* What was pasted is read once, at a click. Only the settings are kept: the text itself goes, it may hold names. */
  function useHeader() {
    const field = $("real-header"), said = $("real-header-said"), h = X.header(field.value);
    said.textContent = h.ok ? "" : field.value.trim() ? h.why : "Paste the first lines of the job into the field first.";
    field.setAttribute("aria-invalid", h.ok ? "false" : "true");
    if (!h.ok) { field.focus({ preventScroll: true }); return; }
    field.value = ""; $("real-paste").open = false;
    setHeader(h);
    $("real-head").tabIndex = -1; $("real-head").focus({ preventScroll: true });
    if ($("real-head").getBoundingClientRect().top < 90) $("real-head").scrollIntoView({ block: "center" });
  }
  /* The answer about InvertZAxis and the pasted header go into the made files only. Where that makes a difference to the script, it is said
     where the script is offered in place of a file, and after it was saved. A made file that is looked at brings its own settings. */
  function scriptAsIs() {
    const s = study, h = ownHeader(), w = isFree() ? state.look : null, z = s && s.result.invertZAxis;
    if (!s || !z || w && w.kind === "file" || state.real.invertZ === null && !h) return "";
    const says = z.set && (z.atFirstExposure === 0 || z.atFirstExposure === 1) ? z.atFirstExposure : null, want = realOpts(s).invertZ, other = isDip(state.objective) && says !== want;
    if (!other && !h) return "";
    return "The script is saved as it stands: it says " + (says === null ? "no InvertZAxis" : "InvertZAxis " + says) + (other ? ", and your answer for the machine is " + want : "") + (h ? "; your pasted header is not in it" : "") + "." + (other ? " Do not print it as it is on that machine." : "");
  }
  function saveScript() {
    const f = X.script({ script: ed.value, files: isFree() ? state.free.files : {}, name: jobName(), objective: state.objective, resist: state.resist }), said = $("save-state");
    lastMade = f;
    if (!f.ok) { said.textContent = "Not saved: " + (f.why || "the file could not be made."); return; }
    saveFile(f);
    // (what export.js says about a .zip, about an include line that needs a hand, and about a text that is written differently)
    const zip = f.type === "application/zip", about = (f.remarks || []).filter(function (t) { return /WriteText|folder of another PC|same name|^Unpack/.test(t); });
    said.textContent = "Given to your browser to save: " + f.name + (zip ? ", the job with its " + count(Object.keys(state.free.files).length, "file") : ", the text of the editor") + "." +
      ((f.remarks || []).some(function (t) { return /^Signs/.test(t); }) ? " Signs like µ are plain letters in it, because the PC of a machine may not read them." : "") + (about.length ? " " + about.join(" ") : "") + (scriptAsIs() ? " " + scriptAsIs() : "");
  }
  function openReal() {
    realOpen.open = true;
    realBox.scrollIntoView({ block: "start" });
    realOpen.querySelector("summary").focus({ preventScroll: true });
  }
  if (X && realBox) {
    realBox.hidden = false; $("save-script").hidden = false; $("to-real").hidden = false;
    $("save-script").addEventListener("click", saveScript);
    $("to-real").addEventListener("click", function (e) { e.preventDefault(); openReal(); });
    realOpen.addEventListener("toggle", function () { showReal(false); });
    realBox.querySelectorAll("[data-make]").forEach(function (b) { b.addEventListener("click", function () { realMake(b.dataset.make, b.dataset.do); }); });
    document.querySelectorAll("input[name=real-z]").forEach(function (r) { r.addEventListener("change", function () { state.real.invertZ = r.value === "" ? null : +r.value; save(); showReal(false); }); });
    // (a little later: the change comes with the press on a button, and a line more or less would move that button away from under the pointer)
    $("series-powers").addEventListener("change", function () { realFieldsFit("series"); setTimeout(function () { showReal(false); }, 300); });
    ["from", "to", "step"].forEach(function (k) { $("ladder-" + k).addEventListener("change", function () { realFieldsFit("ladder"); }); });
    $("real-header-use").addEventListener("click", useHeader);
    $("real-to-calib").addEventListener("click", function () {
      if (isFree()) { toCalibration(); return; }
      const l = lessonNow();
      lookAt({ name: l.title, kind: "job", from: "numbers" }, ed.value);
      toCalibration();
    });
    $("real-developed").addEventListener("click", function () {
      $("picture").scrollIntoView({ block: "center" });
      if (player && player.job) Promise.resolve(player.seek(1)).then(function () { return player.setPhase("developed"); }).catch(function () { /* the picture says why */ });
    });
    $("look-back").addEventListener("click", function () { lookBack(); });
    ed.on("input", function () { if (isFree() && state.look && !state.look.edited) { state.look.edited = true; showLook(); } });
  }

  /* --------------------------------------------------------------------------- start --- */
  machineNote(); showChoice(); showFiles(null);
  let first = null;
  try { first = openFromHash(); } catch (e) { first = null; }
  if (!first) { byAddress = true; first = state.lesson === "free" ? openFree() : openLesson(state.lesson); byAddress = false; }      // (an address without a name stays without one)
  else if (leadsToPicture() && !again()) toBench(true);

  window.PrintLabPage = {
    ready: Promise.resolve(first).then(function () { return true; }),
    run: run,
    // (a text that a program hands in is not the learner's own when it is the stored solution: see showGrade)
    setScript: function (t) { const l = lessonNow(); if (l) { if (String(t).trim() === l.solution.trim()) state.given[l.id] = true; else delete state.given[l.id]; } ed.set(String(t)); },
    getScript: function () { return ed.value; },
    openLesson: openLesson, openFree: openFree, openStructure: openStructure, link: link,
    backToMine: backToMine, pictureKey: pictureKey, noticeText: noticeText,
    get still() { return still ? still.box : null; },      // the still picture over the stage while a structure is worked out
    get structure() { return isFree() && about ? about : null; },
    addFiles: addFiles, removeFile: removeFile,
    real: { settle: settle, get made() { return lastMade; } },
    lessons: L,
    get study() { return study; },
    get shown() { return shown; },        // the last job that ran: what picture, report and numbers show
    get stale() { return stale; },        // { line } while the job in the editor has an error and wrote nothing
    get held() { return held; },          // { line, mark, block } while a line or a block that is being typed waits to run
    get choice() { return choice; },      // what the job chose in free play
    get channels() { return found; },     // the channel finder of free play: { key, tags, z, skipped, ms }
    get cut() { return { axis: cut.axis, a: cut.a, b: cut.b, range: cut.range, hard: cut.hard }; },      // the chart: its axis, the place on the sample, and what it shows
    get sections() { return sec; },       // the two cuts: { z, at, axis, tags, shown: the classes of polymer they show }
    get outcome() { return outcomeNow; }, // what the picture was told
    get grade() { return grade; },
    get state() { return state; },
    get player() { return player; },
    editor: ed,
  };
})();
