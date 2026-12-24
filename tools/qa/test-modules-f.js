/* Tests of the module in folder 20-infiltration (module 17).
 *
 *   node tools/qa/test-modules-f.js            (from any folder; needs playwright)
 *   node tools/qa/test-modules-f.js --logic    only the numbers and the script, without a browser
 *
 * The filling law and the coupling are compared with a formula or a numerical integration made here, never
 * with numbers copied from the page. The changed print job (one channel left closed) is printed in the
 * simulator. In the browser: every control, the keyboard, both themes, 390 px, reduced motion, no WebGL.
 * The infiltration base: shape and sizes come from DLWBase and nowhere else, the 3D picture and the page say what
 * its flood search finds, every size is marked, the success rates come with their caveat, the puzzle has right
 * solutions, and nothing on the page names a source that must not be public.
 */
const fs = require("fs"), path = require("path");
const ROOT = path.resolve(__dirname, "..", ".."), DIR = path.join(ROOT, "modules", "20-infiltration");
const Flow = require(path.join(DIR, "flow.js")), Channels = require(path.join(ROOT, "assets", "lab", "channels.js")), GWL = require(path.join(ROOT, "assets", "lab", "gwl.js")), Base = require(path.join(ROOT, "assets", "lab", "base.js"));

let passed = 0, failed = 0;
function check(name, ok, detail) {
  if (ok) { passed++; console.log("ok    " + name); }
  else { failed++; console.log("FAIL  " + name + (detail !== undefined ? "   -> " + JSON.stringify(detail) : "")); }
}
const near = (a, b, rel) => Math.abs(a - b) <= rel * Math.max(1e-30, Math.abs(b));
const base = { radius: 0.5, length: 500, eta: 45 * 1.123, theta: 0, gamma: 30, closed: false };
const fill = (o) => Flow.fill(Object.assign({}, base, o));

/* ------------------------------------------------------------------------ the numbers --- */
function law() {
  const f = fill({}), eta = 45e-6 * 1123, t = 2 * eta * 500e-6 ** 2 / (30e-3 * 0.5e-6);
  check("law: the time to fill is 2 eta L^2 / (gamma r cos theta)", near(f.time, t, 1e-9) && near(f.time, 1.68, 0.01), [f.time, t]);
  check("law: the pressure is 2 gamma cos(theta) / r", near(fill({ theta: 40 }).pressure, 2 * 0.03 * Math.cos(40 * Math.PI / 180) / 0.5e-6, 1e-9));
  check("law: a quarter of the time gives half of the length; the end gives all", near(f.share(f.time / 4), 0.5, 1e-9) && f.share(f.time) === 1 && f.share(0) === 0 && f.share(1e9) === 1);
  check("law: twice the length takes four times as long, twice the radius half as long, twice the viscosity twice as long",
    near(fill({ length: 1000 }).time, 4 * f.time, 1e-9) && near(fill({ radius: 1 }).time, f.time / 2, 1e-9) && near(fill({ eta: 2 * base.eta }).time, 2 * f.time, 1e-9));
  check("law: a thinner channel pulls harder and fills more slowly", fill({ radius: 0.3 }).pressure > f.pressure && fill({ radius: 0.3 }).time > f.time);
  for (const theta of [90, 95, 120]) { const n = fill({ theta }); check("law: at " + theta + " degrees nothing enters", !n.wets && n.share(1e6) === 0 && n.stop === 0 && n.time === Infinity && Flow.seconds(n.time) === "never"); }
  check("law: gravity can be left out (the liquid could climb metres)", f.jurin > 5 && f.jurin * 1e6 > 1e4 * 500, f.jurin);

  // the closed end against a plain integration of dL/dt = r^2 / (8 eta L) (p - p0 L / (H - L))
  for (const o of [{}, { radius: 0.37, theta: 30, gamma: 35 }, { theta: 75, length: 200 }]) {
    const q = Object.assign({}, base, o, { closed: true }), c = Flow.fill(q), r = q.radius * 1e-6, H = q.length * 1e-6, e = q.eta * 1e-3, p = c.pressure;
    check("closed end: the liquid stops at 1 / (1 + p0 / p), where the air is squeezed to p0 + p", near(c.stop, 1 / (1 + 101325 / p), 1e-9) && near(101325 / (1 - c.stop), 101325 + p, 1e-9), c.stop);
    // integrated in y = L^2, whose slope is finite at the start
    let y = 0, t2 = 0; const dt = c.time / 40000, at = [0.2, 0.6, 1.2].map((k) => k * c.time), seen = [];
    const slope = (v) => { const L = Math.sqrt(Math.max(0, v)); return r * r / (4 * e) * (p - 101325 * L / (H - L)); };
    while (seen.length < at.length) { const k1 = slope(y), k2 = slope(y + dt / 2 * k1); y += dt * k2; t2 += dt; if (t2 >= at[seen.length] - dt / 2) seen.push(Math.sqrt(y) / H); }
    check("closed end: the front follows the integrated flow", seen.every((s, i) => Math.abs(s - c.share(at[i])) < 2e-3), [seen, at.map(c.share)]);
    check("closed end: slower than an open channel, and it never passes the stop", c.share(c.time * 0.3) < fill(o).share(c.time * 0.3) && c.share(c.time * 1e4) <= c.stop && near(c.share(c.end), 0.99 * c.stop, 1e-6));
  }

  // light: two channels exchange it as cos^2, a long row as Bessel functions, and nothing is lost
  const two = [[2], [1]];
  check("light: two channels exchange the light as cos^2 and sin^2", [0, 0.4, 1, Math.PI / 2, 3].every((x) => { const s = Flow.spread(two, [1, 2], 1, x); return Math.abs(s[0] - Math.cos(x) ** 2) < 1e-6 && Math.abs(s[1] - Math.sin(x) ** 2) < 1e-6; }));
  const row = Array.from({ length: 41 }, (_, i) => [i, i + 2].filter((n) => n >= 1 && n <= 41)), J = (n, x) => { let s = 0; for (let k = 0; k < 2000; k++) { const a = (k + 0.5) * Math.PI / 2000; s += Math.cos(n * a - x * Math.sin(a)); } return s / 2000; };
  const s = Flow.spread(row, row.map((_, i) => i + 1), 21, 2);
  check("light: in a long row the light spreads as J_n(2 c z)^2", [0, 1, 2, 3, 4].every((n) => Math.abs(s[20 + n] - J(n, 4) ** 2) < 1e-6 && Math.abs(s[20 - n] - J(n, 4) ** 2) < 1e-6), s.slice(20, 25));
  const nb = Channels.design().channels.map((q) => q.neighbours), h = Flow.spread(nb, [1, 2, 3, 5, 6, 7, 12], 2, 7);
  check("light: nothing is lost, and nothing gets into an empty channel or an unconnected one", near(h.reduce((a, b) => a + b, 0), 1, 1e-6) && [4, 8, 9, 10, 11, 12].every((n) => h[n - 1] === 0), h);
  check("light: an empty input guides nothing", Flow.spread(nb, [1, 2], 5, 1) === null);
}

function job() {
  const d = Channels.design(), plain = d.script(), text = Flow.close(plain, 6), run = GWL.run(text);
  check("script: without a closed channel nothing is changed", Flow.close(plain, 0) === plain);
  check("script: with channel 6 closed it runs without a problem", run.ok && run.problems.length === 0, run.problems);
  check("script: only one variable and three conditions are new", text.split("\n").length === plain.split("\n").length + 3 && (text.match(/\$closed/g) || []).length === 4);
  const sim = Channels.simulate(Object.assign({}, d, { script: () => text }));
  while (!sim.field.addUntil(Infinity, 5000).done);
  const r = Channels.check(d, sim.field);
  check("script: in the simulator channel 6 is solid and the other eleven are open, in one piece without bubbles", r.channels.every((c) => c.open === (c.number !== 6)) && r.onePiece && r.voids === 0, r.channels.map((c) => c.open));
}

/* --------------------------------------------------------------------------- the text --- */
function words() {
  const html = fs.readFileSync(path.join(DIR, "index.html"), "utf8"), all = html + fs.readdirSync(DIR).filter((f) => /\.js$/.test(f)).map((f) => fs.readFileSync(path.join(DIR, f), "utf8")).join("\n");
  const visible = html.replace(/<!--[\s\S]*?-->/g, "").replace(/<(style|script)[\s\S]*?<\/\1>/g, "").replace(/<[^>]+>/g, " ");
  const flat = visible.replace(/\s+/g, " "), has = (name, list) => { const miss = list.filter((r) => !r.test(flat)); check(name, miss.length === 0, miss.map(String)); };
  check("base: the announcement is gone, the section with its anchor is there", !/details follow/i.test(flat) && !/PLACE FOR THE DETAILS/.test(html) && !/fine needle/i.test(flat) && /<h2 id="selective">/.test(html));
  check("base: it is the first picture, before every heading of the text", html.indexOf('id="base-canvas"') > 0 && html.indexOf('id="base-canvas"') < html.indexOf("<h2") && html.indexOf('id="base-canvas"') < html.indexOf('id="scene"'));
  has("base: the source is cited with its pages, and called a new drawing", [/A\. Bayazeed, bachelor thesis, TU Kaiserslautern, 2020/, /new drawing, not the original file/, /p\. 35 to 37/]);
  has("base: the tip does not reach single channels, the base sorts", [/tip does not reach single channels/, /two open tunnels/, /stop tips/]);
  has("base: what is drawn and not calculated is said", [/speed is not to scale/, /surface of the liquid are drawn/, /drawn by rule, not simulated/, /chosen by us, because the thesis does not give it/]);
  has("base: the success rates come without the number of samples", [/does not say how many samples stand behind the success rates/, /number of samples not given/]);
  has("base: the three-resist base is an open problem that did not work", [/Still open: three resists/, /It did not work\./, /never filled completely/]);
  has("recipes: soak, waiting and bake stand side by side", [/5 minutes, a drop on the whole structure \(p\. 43\)/, /1 hour \( ?Schulz et al\. 2022/, /rest for a night/, /then 3 minutes/, /then 5 minutes/, /does not show that two resists still stay apart/]);
  has("power: a lower and an upper limit, and a warning about percent", [/below 38 %/, /Threads of polymer/, /37 to 41\.5 %/, /not those of the simulator on this site/]);
  has("filling time: seconds only for the ideal channel", [/Time to fill, ideal channel/, /Do not plan with it/, /up to a night/, /every channel is bright/]);
  // only these sources may be cited by name and year, and no path of a computer may slip in
  const open = ["Bayazeed", "Kaiserslautern", "Landau", "Jörg", "Schulz", "Fedorova", "Zhao", "Washburn"], cited = Array.from(new Set((flat.match(/[A-ZÄÖÜ][a-zäöüß]+(?: et al\.)?,? (?:19|20)\d\d/g) || []).map((c) => c.split(/[ ,]/)[0]))).filter((n) => !/^(December|Block)$/.test(n));
  check("sources: only cleared works are cited by name and year", cited.length >= 5 && cited.every((n) => open.includes(n)), cited);
  check("sources: no master's thesis, no path of a computer", !/master('s|s)? thesis/i.test(all) && !/\\\\[a-z]|[A-Z]:\\/.test(html));
  // every DOI must be one of the checked ones (Crossref, 23 December 2026)
  const known = ["10.1088/1367-2630/aa7c82", "10.1038/s41377-019-0172-8", "10.1038/s41467-022-33894-6", "10.1038/s41377-020-00385-6", "10.1103/physrev.17.273", "10.1088/1674-1056/27/2/024701", "10.1364/oe.18.025232"];
  const used = Array.from(new Set((all.match(/doi\.org\/[^"'\\\s<]+/g) || []).map((d) => d.slice(8))));
  check("sources: every link leads to a checked DOI, and all are listed", used.every((d) => known.includes(d)) && known.every((d) => html.includes("doi:" + d)), used);
  for (const id of ["wg-channel", "wg-block", "wg-select", "wg-stoptip", "wg-joint", "wg-cross", "wg-twobase"]) check("lessons: the page links " + id + " before the first explanation", html.indexOf("#lesson=" + id) > 0 && html.indexOf("#lesson=" + id) < html.indexOf("<h2"));
  check("words: not called Nanoscribe's software, and called a teaching simulation", /teaching simulation/i.test(visible) && !/Nanoscribe/.test(visible));
}

/* ------------------------------------------------------------------------ the browser --- */
const URL_OF = "file://" + path.join(DIR, "index.html").split(path.sep).join("/");
const plain = (t) => String(t).replace(/\u00a0/g, " ");
async function open(browser, o) {
  o = o || {};
  const ctx = await browser.newContext({ viewport: { width: o.width || 1280, height: 900 }, colorScheme: o.scheme || "dark", reducedMotion: o.reduced ? "reduce" : "no-preference" });
  if (o.noWebgl) await ctx.addInitScript(() => { const real = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (k) { return /webgl/i.test(String(k)) ? null : real.apply(this, arguments); }; });
  const page = await ctx.newPage(), log = [];
  page.on("console", (m) => { if (m.type() === "error" && !/GL Driver Message/.test(m.text())) log.push(m.text()); });
  page.on("pageerror", (e) => log.push(e.message)); page.on("requestfailed", (r) => log.push("failed: " + r.url()));
  await page.goto(URL_OF);
  await page.waitForFunction(() => window.DLWModule && DLWModule.view && window.InfiltrationScript && window.BaseScene && BaseScene.stage && (!BaseScene.stage.webgl || BaseScene.ready), null, { timeout: 30000 });
  return { page, log, close: () => ctx.close() };
}
const set = (page, id, v) => page.evaluate(([id, v]) => { const e = document.getElementById(id); e.value = v; e.dispatchEvent(new Event("input", { bubbles: true })); }, [id, String(v)]);
const text = (page, id) => page.evaluate((id) => document.getElementById(id).textContent, id).then(plain);
const show = async (page, id, ready) => { await page.evaluate((id) => document.getElementById(id).scrollIntoView(), id); await page.waitForFunction(ready, null, { timeout: 40000 }); };

/* The base: the picture says what DLWBase finds; steps, switches, story and puzzle work with the keyboard. */
const counts = (page) => page.evaluate(() => ["A", "B", "mix", "empty"].map((k) => +document.getElementById("base-n-" + k).textContent));
const same4 = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
async function baseTests(p) {
  await p.evaluate(() => scrollTo(0, 0));
  const f = Base.flood(Base.design("V4b")).count, w = Base.flood(Base.design("V4b", { wall: false })).count, all = f.A + f.B + f.closed + f.dry;
  check("base: it opens with the finished result of the flood search", same4(await counts(p), [f.A, f.B, 0, all - f.A - f.B]), await counts(p));
  const rows = await p.evaluate(() => Array.from(document.querySelectorAll("#base-table tr")).map((r) => [r.cells[0].textContent.toLowerCase(), r.cells[1].textContent, r.cells[2].querySelector("i").className]));
  const want = Base.sizes("V4b");
  check("base: the table shows every size of DLWBase with its mark", rows.length === want.length && want.every((q, i) => rows[i][0] === q.name.toLowerCase() && rows[i][1].startsWith([].concat(q.value).join(", ")) && rows[i][2] === "src " + q.status), rows.length);
  const steps = await p.$$("#base-steps button"), seen = new Set();
  check("base: five steps", steps.length === 5);
  for (const b of steps) { await b.focus(); await p.keyboard.press("Enter"); seen.add(await text(p, "base-say")); }
  check("base: each step has its own words, by keyboard, and starts to move", seen.size === 5 && await p.evaluate(() => BaseScene.playing));
  const at = (t) => set(p, "base-time", t / 47 * 1000);
  await at(1.5); check("base: at the start nothing is filled", same4(await counts(p), [0, 0, 0, all]));
  await at(19.9); check("base: after resist A its half is full and B is not there", same4(await counts(p), [f.A, 0, 0, all - f.A]), await counts(p));
  await at(31.9); check("base: after resist B both halves are full", same4(await counts(p), [f.A, f.B, 0, all - f.A - f.B]), await counts(p));
  await p.focus("#base-wall"); await p.keyboard.press("Space");
  check("base: without the wall all channels hold a mixture", w.mixed === all && same4(await counts(p), [0, 0, all, 0]) && /mix/.test(await text(p, "base-say")), await counts(p));
  await at(19.9); check("base: without the wall resist A alone reaches every channel", same4(await counts(p), [all, 0, 0, 0]), await counts(p));
  await p.click("#base-wall"); await p.click("#base-B"); await at(31.9);
  check("base: resist B can be left out", same4(await counts(p), [f.A, 0, 0, all - f.A])); await p.click("#base-B");
  await at(41);
  check("base: the step with too much resist shows blunt ends, and the liquid gets round them", !(await p.evaluate(() => BaseScene.set.crosses)) && await p.evaluate(() => BaseScene.creep.around) && /runs round the end/.test(await text(p, "base-say")));
  await p.click("#base-crosses");
  check("base: with the crosses it does not", !(await p.evaluate(() => BaseScene.creep.around)) && /the liquid stops/.test(await text(p, "base-say")));
  await at(46); check("base: the result shows the whole block, with rate and caveat", !(await p.evaluate(() => BaseScene.set.cut)) && /90 %.*does not say how many samples/.test(await text(p, "base-say")));

  await show(p, "story", () => BaseStory.ready);
  const story = await p.$$("#story-steps button");
  check("story: seven versions", story.length === Base.versions.length && story.length === 7);
  for (let i = 0; i < story.length; i++) {
    const v = Base.versions[i]; await story[i].focus(); await p.keyboard.press("Enter");
    const r = await p.evaluate(() => ({ id: BaseStory.shown.design.version, rate: document.getElementById("story-rate").textContent, bad: document.getElementById("story-problem").textContent, range: document.getElementById("story-range").value }));
    check("story, " + v.id + ": model, words and success rate belong together", r.id === v.id && r.bad === v.problem && +r.range === i && (v.success ? plain(r.rate).startsWith(v.success + " % (p. " + v.successPage + ")") : /not given/.test(r.rate)), r);
  }
  await set(p, "story-range", 1); check("story: the slider chooses a version", await p.evaluate(() => BaseStory.shown.design.version) === "V2");

  await p.evaluate(() => document.getElementById("puzzle").scrollIntoView());
  for (const q of Base.patterns) {
    await p.click('#puzzle-modes button[data-mode="' + q.id + '"]'); const c = Base.flood(Base.design("V5", { pattern: q.id })).count;
    check("puzzle, " + q.id + ": the words give the result of the flood search", new RegExp("Result: " + c.A + " channels with A, " + c.B + " with B").test(await text(p, "puzzle-say")), c);
  }
  await p.click('#puzzle-modes button[data-mode="own"]');
  // against a search of its own: walls as a set of closed doors, one flood for each side
  const rules = await p.evaluate(() => {
    const P = BasePuzzle, R = P.rows, C = P.cols, out = [];
    const mine = (walls) => { const id = (r, c) => (r < 0 ? "A" : r >= R ? "B" : r + "," + c), next = {}; const link = (a, b) => { (next[a] = next[a] || []).push(b); (next[b] = next[b] || []).push(a); };
      for (let r = 0; r <= R; r++) for (let c = 0; c < C; c++) if (!walls.has("h" + r + c)) link(id(r - 1, c), id(r, c));
      for (let r = 0; r < R; r++) for (let c = 1; c < C; c++) if (!walls.has("v" + r + c)) link(id(r, c - 1), id(r, c));
      const reach = (s) => { const seen = new Set([s]), todo = [s]; while (todo.length) (next[todo.pop()] || []).forEach((n) => { if (!seen.has(n)) { seen.add(n); todo.push(n); } }); return seen; }, a = reach("A"), b = reach("B");
      return Array.from({ length: R * C }, (_, i) => { const k = id(Math.floor(i / C), i % C); return a.has(k) && b.has(k) ? "mixed" : a.has(k) ? "A" : b.has(k) ? "B" : "dry"; }).join(); };
    let seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647; let wrong = 0;
    for (let n = 0; n < 400; n++) { const d = rnd(), w = new Set(P.lines.filter(() => rnd() < d)); if (P.run(w).map((q) => q.liquid).join() !== mine(w)) wrong++; }
    P.goals.forEach((g) => { const s = P.solution(g); out.push([g.id, P.solved(s, g), Array.from(s).every((k) => { const t = new Set(s); t.delete(k); return !P.solved(t, g); })]); });
    return { wrong, out };
  });
  check("puzzle: 400 random boards agree with a search of the test", rules.wrong === 0, rules.wrong);
  check("puzzle: every task has a solution, and no piece of wall in it is needless", rules.out.length === 3 && rules.out.every((q) => q[1] && q[2]), rules.out);
  check("puzzle: without walls everything mixes", /24 channels get a mixture/.test(await text(p, "puzzle-say")));
  await p.focus('#board .line[tabindex="0"]');
  for (let i = 0; i < 6; i++) { await p.keyboard.press("Space"); if (i < 5) await p.keyboard.press("ArrowRight"); }
  check("puzzle: the first task is solved with the keyboard alone", /^Solved with 6 pieces/.test(await text(p, "puzzle-say")), await text(p, "puzzle-say"));
  await p.click('#board .line[data-k="h22"] .hit'); check("puzzle: a click takes a piece of wall away, and the liquids meet", /A and B still meet/.test(await text(p, "puzzle-say")));
}

async function browserTests() {
  const { chromium } = require("playwright"), browser = await chromium.launch();
  try {
    for (const [width, scheme] of [[1280, "light"], [1280, "dark"], [390, "light"], [390, "dark"]]) {
      const v = await open(browser, { width, scheme }), label = width + " " + scheme;
      await show(v.page, "story", () => BaseStory.ready); await show(v.page, "steps", () => !!DLWModule.step && !!DLWModule.step.draw); await show(v.page, "choose-box", () => !!DLWModule.pick.block);
      await v.page.evaluate(() => document.querySelector(".render").scrollIntoView()); await v.page.waitForTimeout(600);
      const r = await v.page.evaluate(() => ({ over: document.documentElement.scrollWidth - document.documentElement.clientWidth, boxes: Array.from(document.querySelectorAll("main .animation")).every((b) => b.scrollWidth <= b.clientWidth + 1),
        names: Array.from(document.querySelectorAll("main canvas")).map((c) => [c.getAttribute("role"), (c.getAttribute("aria-label") || "").length]), pic: document.querySelector(".render img").naturalWidth, unnamed: Array.from(document.querySelectorAll("main input, main select")).filter((e) => !e.closest("label")).length, plan: ((c) => { const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data; let blue = 0, orange = 0; for (let i = 0; i < d.length; i += 4) { if (d[i + 2] > 200 && d[i] < 80) blue++; if (d[i] > 200 && d[i + 2] < 80) orange++; } return [blue / d.length * 4, orange / d.length * 4]; })(document.getElementById("base-plan")) }));
      check(label + ": no errors, no failed requests", v.log.length === 0, v.log);
      check(label + ": no sideways scroll, nothing sticks out of a stage", r.over <= 0 && r.boxes, r.over);
      check(label + ": eight pictures with a name, every control with a label, the computed picture loads", r.names.length === 8 && r.names.every((n) => n[0] === "img" && n[1] > 40) && r.unnamed === 0 && r.pic > 100, r);
      check(label + ": the plan of the base shows both resists", r.plan[0] > 0.08 && r.plan[1] > 0.08, r.plan);
      await v.close();
    }

    const v = await open(browser), p = v.page;
    await p.waitForFunction(() => DLWModule.view.block, null, { timeout: 30000 });
    // the hero: words against the law
    const want = (o) => Flow.fill(Object.assign({ radius: 0.37, length: 470, eta: 45 * 1.123, theta: 30, gamma: 35, closed: false }, o));
    const same = async (label, o) => { const f = want(o); check("filling, " + label + ": pressure and time are those of the law", (await text(p, "r-pressure")) === Math.round(f.pressure / 1000) + " kPa" && (await text(p, "r-time")) === Flow.seconds(f.end), [await text(p, "r-pressure"), await text(p, "r-time"), Flow.seconds(f.end)]); };
    await same("as it opens", {});
    check("filling: it waits for the visitor", /^0 of/.test(await text(p, "r-now")) && !(await p.evaluate(() => DLWModule.view.playing)));
    await p.focus("#start"); await p.keyboard.press("Enter");
    await p.waitForFunction(() => DLWModule.view.t > 0.3, null, { timeout: 30000 });
    const mid = await p.evaluate(() => ({ t: DLWModule.view.t, fills: DLWModule.view.block.fills() }));
    check("filling: the button starts it from the keyboard and the liquid follows the law", mid.fills.every((u) => near(u, Math.sqrt(mid.t / want({}).time), 1e-6)), mid.t);
    await p.keyboard.press("Enter"); const still = await p.evaluate(() => DLWModule.view.t); await p.waitForTimeout(400);
    check("filling: pressing again pauses", still === await p.evaluate(() => DLWModule.view.t));
    await set(p, "radius", 0.5); await same("radius 0.5", { radius: 0.5 });
    await p.waitForFunction(() => DLWModule.view.block.design.params.radius === 0.5, null, { timeout: 20000 });
    check("filling: the block is made again with the new radius", true);
    await set(p, "radius", 0.37); await set(p, "length", 1000); await same("length 1000", { length: 1000 });
    await set(p, "length", 470); await set(p, "liquid", "su8-25"); await same("SU8-25", { eta: 3000 });
    check("filling: the viscosity slider follows the liquid", (await text(p, "eta-val")) === "3000 mPa·s", await text(p, "eta-val"));
    await set(p, "eta", 1); await same("own viscosity", { eta: 10 }); check("filling: a viscosity of one's own is called so", (await p.inputValue("#liquid")) === "own");
    await set(p, "liquid", "su8-2"); await set(p, "theta", 60); await same("60 degrees", { theta: 60 });
    await set(p, "theta", 100); check("filling: at 100 degrees the words say that nothing enters", /Nothing enters/.test(await text(p, "verdict")) && (await text(p, "r-time")) === "never");
    await p.click("#start"); check("filling: and nothing does", await p.evaluate(() => DLWModule.view.block.fills().every((u) => u === 0)));
    await set(p, "theta", 30); await set(p, "end", "closed"); await same("closed", { closed: true });
    await set(p, "time", 1000);
    const c = want({ closed: true });
    check("filling: with closed ends it stops at the trapped air, and the words give the share", (await p.evaluate(() => DLWModule.view.block.fills()[0])) < c.stop && new RegExp("stops at " + Math.round(c.stop * 100) + " %").test(await text(p, "verdict")) && await p.evaluate(() => DLWModule.view.lid.visible), await text(p, "verdict"));
    await set(p, "end", "open"); await p.click("#cut"); check("filling: the block can be closed again", await p.evaluate(() => DLWModule.view.block.cut === null));

    await baseTests(p);

    // the script (folded)
    await p.focus("#script-fold > summary"); await p.keyboard.press("Enter");
    check("script: the folded part opens with the keyboard, and its drawing gets its width", await p.evaluate(() => document.getElementById("script-fold").open && document.getElementById("plan").clientWidth > 200));
    const S = () => p.evaluate(() => ({ text: InfiltrationScript.text, n: InfiltrationScript.paths.length, channels: InfiltrationScript.design.count, code: Array.from(document.querySelectorAll("#code pre")).map((x) => x.textContent), href: document.getElementById("open-lab").href }));
    const bare = (l) => l.replace(/\s*%.*$/, "").trim(), tabs = await p.$$("#parts button");
    check("script: seven parts", tabs.length === 7);
    for (let i = 0; i < tabs.length; i++) {
      await tabs[i].focus(); await p.keyboard.press("Enter");
      const s = await S(), lines = s.text.split("\n"), wrong = [];
      s.code.forEach((b) => b.split("\n").forEach((l) => { const m = l.match(/^(\d+)(.*)$/); if (!m || bare(lines[m[1] - 1]) !== m[2].trim()) wrong.push(l); }));
      check("script, part " + (i + 1) + ": every line shown is that line of the script", s.code.length >= 3 && wrong.length === 0, wrong);
    }
    check("script, part 7: a channel is closed in script and drawing", /var \$closed = 6/.test((await S()).text) && /channel 6 is not made/.test(await text(p, "plan-note")));
    await set(p, "s-closed", 0); await set(p, "s-cols", 5); await set(p, "s-rows", 2); await set(p, "s-spacing", 1.8);
    const s = await S(), d = Channels.design({ cols: 5, rows: 2, spacing: 1.8 });
    check("script: the sliders give the job of DLWChannels, and the paths are those of GWL.run", s.text === d.script() && s.n === GWL.run(d.script()).events.filter((e) => e.type === "path").length && s.channels === 10);
    const code = s.href.match(/#script=([^&]+)/)[1].replace(/-/g, "+").replace(/_/g, "/");
    check("script: the link to the print lab holds this script", Buffer.from(code, "base64").toString("utf8") === s.text && /objective=63x-dill&resist=ip-dip/.test(s.href));

    // the steps
    await show(p, "steps", () => !!DLWModule.step && !!DLWModule.step.draw);
    const st = await p.$$("#step-tabs button"), seen = new Set();
    for (const b of st) { await b.focus(); await p.keyboard.press("Enter"); seen.add(await text(p, "step-what")); await p.evaluate(() => { const q = DLWModule.step; q.u = 1; q.draw(); }); }
    check("steps: five steps, each with its own words, by keyboard", st.length === 5 && seen.size === 5);
    await show(p, "choose-box", () => !!DLWModule.pick.block);
    // the choice
    const nb = Channels.design({ helix: false }).channels.map((q) => q.neighbours);
    const agree = async (label) => { const q = await p.evaluate(() => ({ c: DLWModule.pick.chosen, s: DLWModule.pick.share, from: +document.getElementById("input").value, z: +document.getElementById("z").value, out: Array.from(document.querySelectorAll("#out li span:last-child")).map((x) => x.textContent), fills: DLWModule.pick.block.fills() }));
      const w = Flow.spread(nb, q.c, q.from, 0.0163 * q.z); check("choice, " + label + ": filled channels, shares and picture agree", q.out.every((t, i) => q.c.includes(i + 1) ? w && plain(t) === Math.round(w[i] * 100) + " %" || !w && plain(t) === "0 %" : t === "empty") && q.fills.every((u, i) => (u === 1) === q.c.includes(i + 1)), q); return q; };
    await agree("as it opens");
    await p.focus('#choose button[aria-label="Channel 8"]'); await p.keyboard.press("Space");
    check("choice: a channel is chosen with the keyboard", (await agree("with channel 8")).c.includes(8));
    await set(p, "input", 12); check("choice: light into an empty channel is lost", /Channel 12 is empty/.test(await text(p, "light-say"))); await agree("empty input");
    await p.click("#presets button:nth-child(3)"); await set(p, "z", Math.round(Math.PI / 2 / 0.0163 / 4) * 4);
    check("choice: in a pair the light is in the other channel after pi / (2 c)", /most light is in channel 7 \(100 %\)|most light is in channel 6 \(100 %\)/.test(plain(await text(p, "light-say"))), await text(p, "light-say"));
    await p.click("#presets button:nth-child(5)"); check("choice: with no filled channel nothing guides", /Nothing guides/.test(await text(p, "light-say"))); await agree("none");
    check("controls: no errors", v.log.length === 0, v.log);
    await v.close();

    const r = await open(browser, { reduced: true });
    await r.page.waitForFunction(() => DLWModule.view.block, null, { timeout: 30000 });
    await r.page.click("#base-steps button:nth-child(2)");
    check("reduced motion: a step of the base shows its end at once", !(await r.page.evaluate(() => BaseScene.playing)) && (await counts(r.page))[0] === 26);
    await r.page.click("#start");
    check("reduced motion: the start button shows the filled block at once", await r.page.evaluate(() => DLWModule.view.block.fills().every((u) => u === 1) && !DLWModule.view.playing));
    await show(r.page, "steps", () => !!DLWModule.step && !!DLWModule.step.draw); await r.page.waitForTimeout(500);
    const u = await r.page.evaluate(() => DLWModule.step.u); await r.page.waitForTimeout(500);
    check("reduced motion: a step shows one telling moment and stands still", u > 0 && u === await r.page.evaluate(() => DLWModule.step.u), u);
    check("reduced motion: no errors", r.log.length === 0, r.log);
    await r.close();
    const n = await open(browser, { noWebgl: true });
    await n.page.click("#base-play"); await n.page.click("#base-play");
    check("without WebGL: the base goes on step by step and shows its plan", same4(await counts(n.page), [26, 0, 0, 39]) && await n.page.evaluate(() => document.getElementById("base-plan-box").classList.contains("large") && document.getElementById("base-plan").height > 60), await counts(n.page));
    await show(n.page, "story", () => !!BaseStory.stage); await n.page.click("#story-steps button:nth-child(7)");
    check("without WebGL: the story and the puzzle still work", /100 %/.test(await text(n.page, "story-rate")) && /Result: 28/.test(await text(n.page, "puzzle-say")));
    await n.page.click("#start"); await set(n.page, "input", 3);
    check("without WebGL: the numbers still work, no errors", /^470 of 470/.test(await text(n.page, "r-now")) && /channel/.test(await text(n.page, "light-say")) && n.log.length === 0, n.log);
    await n.close();
  } catch (e) { check("the test ran to its end", false, e.stack || String(e)); }
  await browser.close();
}

(async () => {
  law(); job(); words();
  if (!process.argv.includes("--logic")) await browserTests();
  console.log(passed + " passed, " + failed + " failed");
  process.exit(failed ? 1 : 0);
})();
