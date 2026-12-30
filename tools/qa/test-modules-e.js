/* Tests of the course module in folder 19, waveguides (module 16).
 *
 *   node tools/qa/test-modules-e.js            (from any folder; the page part needs playwright)
 *   node tools/qa/test-modules-e.js --quick    the calculation and the scripts only, no browser
 *
 * 1. The light: the integrator of guides.js against the exact solutions (cos^2 for two guides, squares of
 *    Bessel functions for a row), the sum of all light, the published coupling constants, the mirror image
 *    of a helical array, the V number.
 * 2. The GWL steps: every script runs in the simulator without a note, stays on the glass in one piece where
 *    it should, and has the sizes the page states; every "try it" edit does what the page says.
 * 3. The page: 1280 dark and light, 390 px, reduced motion, no WebGL, the controls, the keyboard, the links.
 */
const path = require("path");
const ROOT = path.resolve(__dirname, "..", ".."), at = (...p) => path.join(ROOT, ...p);
const M = require(at("modules", "19-waveguides", "guides.js")), STEPS = require(at("modules", "19-waveguides", "steps.js"));
const GWL = require(at("assets", "lab", "gwl.js")), Sim = require(at("assets", "lab", "sim.js")), Channels = require(at("assets", "lab", "channels.js"));
const Group = require(at("assets", "lab", "group.js")); require(at("assets", "lab", "group-waveguides.js"));
const BLOCK = Group.get("honeycomb-block");
let passed = 0, failed = 0;
function check(name, ok, detail) {
  if (ok) { passed++; console.log("ok    " + name); }
  else { failed++; console.log("FAIL  " + name + (detail !== undefined ? "   -> " + JSON.stringify(detail) : "")); }
}
const near = (a, b, tol) => Math.abs(a - b) <= tol;

/* ---------------------------------------------------------------- 1. the light */
function light() {
  // Bessel functions from their power series, a way guides.js does not take
  const series = (n, x) => { let t = 1; for (let i = 1; i <= n; i++) t *= x / 2 / i; let s = t; for (let k = 1; k < 80; k++) { t *= -x * x / 4 / (k * (k + n)); s += t; } return s; };
  let worst = 0; for (let n = 0; n < 6; n++) for (let x = 0; x <= 12; x += 0.37) worst = Math.max(worst, Math.abs(M.J(n, x) - series(n, x)));
  check("light: J_n(x) agrees with its power series", worst < 1e-9, worst);
  check("light: K0(1) and K1(1) are the table values", near(M.K(0, 1), 0.4210244382, 1e-8) && near(M.K(1, 1), 0.6019072302, 1e-8), [M.K(0, 1), M.K(1, 1)]);
  const weak = M.coupling(1.65, 0.37, 1.59, 1.54, 0.81) * 1e6, strong = M.coupling(1.4, 0.49, 1.59, 1.54, 0.71) * 1e6;
  check("light: the coupling is within 2 % of the published 16 300 and 23 000 per metre", near(weak / 16300, 1, 0.021) && near(strong / 23000, 1, 0.021), [weak, strong]);
  const c1 = M.coupling(1.6, 0.49, 1.59, 1.54, 0.71), c2 = M.coupling(1.8, 0.49, 1.59, 1.54, 0.71), c3 = M.coupling(2.0, 0.49, 1.59, 1.54, 0.71);
  check("light: the coupling falls nearly exponentially with the distance", c1 > c2 && c2 > c3 && near(c1 / c2, c2 / c3, 0.03 * c1 / c2), [c1 / c2, c2 / c3]);
  check("light: a longer wavelength couples more strongly", M.coupling(1.4, 0.49, 1.59, 1.54, 0.8) > strong / 1e6);
  check("light: largest single-mode radius at 810 nm is 0.78 µm", M.vNumber(0.78, 1.59, 1.54, 0.81) < M.CUTOFF && M.vNumber(0.79, 1.59, 1.54, 0.81) > M.CUTOFF);
  const m = M.mode(0.49, 1.59, 1.54, 0.71), h = 1e-5;
  check("light: the mode is smooth at the wall", near((m.field(0.49 + h) - m.field(0.49)) / h, (m.field(0.49) - m.field(0.49 - h)) / h, 1e-3));
  const thick = M.mode(0.75, 1.59, 1.54, 0.71), thin = M.mode(0.2, 1.59, 1.54, 0.71);
  check("light: the spot grows again when the core gets very thin", thin.diameter > m.diameter && thick.diameter > m.diameter && thin.core < m.core && m.core < thick.core, [thin.diameter, m.diameter, thick.diameter]);
  check("light: no mode in an empty channel", M.mode(0.5, 1, 1.54, 0.71) === null);

  const c = 0.0229, pair = M.propagate({ sites: M.sites("pair"), c: c, length: 300, start: [[0, 1]], steps: 300 });
  worst = 0; for (let k = 0; k <= 300; k++) worst = Math.max(worst, Math.abs(pair.at(k, 0) - Math.cos(c * k) ** 2), Math.abs(pair.at(k, 1) - Math.sin(c * k) ** 2));
  check("light: two guides follow cos²(cz) and sin²(cz)", worst < 1e-6, worst);
  const row = M.propagate({ sites: M.sites("row"), c: c, length: 60, start: [[8, 1]], steps: 60 });
  worst = 0; for (let k = 0; k <= 60; k++) for (let n = -4; n <= 4; n++) worst = Math.max(worst, Math.abs(row.at(k, 8 + n) - series(Math.abs(n), 2 * c * k) ** 2));
  check("light: a row follows the squares of Bessel functions until the ends matter", worst < 1e-6, worst);
  // the table of FACTS A11: cz = 2, n = 0..4
  const two = M.propagate({ sites: M.sites("row"), c: 0.02, length: 100, start: [[8, 1]] });
  check("light: the table values at cz = 2", [0.158, 0.004, 0.133, 0.185, 0.079].every((v, n) => near(two.at(two.steps, 8 + n), v, 6e-4)));

  const S = M.sites("honeycomb"), nb = M.neighbours(S), degree = [0, 0, 0, 0]; nb.forEach((l) => degree[l.length]++);
  check("light: the honeycomb has 78 guides with one to three neighbours, most with three", S.length === 78 && nb.every((l) => l.length >= 1 && l.length <= 3) && degree[3] > 45, degree);
  const helix = (hand) => ({ radius: 0.89, pitch: 85, hand: hand, spacing: 1.4, k: 2 * Math.PI * 1.59 / 0.71 });
  const run = (hx, extra) => M.propagate(Object.assign({ sites: S, c: 0.02285, length: 150, start: [[7, 1]], helix: hx }, extra));
  const a = run(helix(1)), b = run(helix(-1)), s = run(null), long = run(helix(1), { length: 470 });
  check("light: the sum of all guides stays 1, straight and helical", Math.max(a.drift, b.drift, s.drift, long.drift, row.drift, pair.drift) < 1e-11, [a.drift, long.drift]);
  const side = (r) => S.reduce((o, p, i) => { if (p[0] < S[7][0] - 0.1) o[0] += r.at(r.steps, i); if (p[0] > S[7][0] + 0.1) o[1] += r.at(r.steps, i); return o; }, [0, 0]);
  check("light: a straight array spreads the light to both sides alike", near(side(s)[0], side(s)[1], 0.005), side(s));
  check("light: a helical array sends most of it to one side, the mirrored one to the other", side(a)[0] > 3 * side(a)[1] && near(side(a)[0], side(b)[1], 0.02), [side(a), side(b)]);
  const fine = run(helix(1), { steps: 960 }); worst = 0; S.forEach((p, i) => { worst = Math.max(worst, Math.abs(fine.at(960, i) - a.at(240, i))); });
  check("light: four times finer steps give the same picture", worst < 2e-3, worst);
}

/* ---------------------------------------------------------------- 2. the scripts */
function print(script, cells) {
  const run = GWL.run(script, { machine: { referencePowerMw: 50, configuration: "dip-in" } }), job = Sim.plan(run.events, { objective: Channels.objective, resist: Channels.resist });
  const field = Sim.field(job, { box: job.fieldBox, maxCells: cells || 400000 }); field.addUntil(Infinity, 1e9);
  const dev = Sim.develop(field), hard = (x, y, z) => field.sample(x, y, z) >= 1;
  const reach = (x, y, z, dx, dy, want) => { let d = 0; while (d < 3 && hard(x + d * dx, y + d * dy, z) === want) d += 0.005; return d; };
  return { run: run, job: job, stats: dev.stats, field: field, hard: hard, reach: reach };
}
function scripts() {
  check("steps: six steps, each with a lesson", STEPS.map((s) => s.id).join() === "channel,row,honeycomb,helix,block,powers" && STEPS.every((s) => /^wg-/.test(s.lesson) && s.why.length));
  check("steps: every picture is cut open where the channels are, the two powers upright through the two cores in front", STEPS.every((s) => s.cut && s.cut.axis === "y" && near(s.cut.at, s.id === "powers" ? -2 * Math.sin(40 * Math.PI / 180) : 0, 0.001)));
  const by = {};
  STEPS.filter((s) => s.script).forEach(function (s, k, list) {
    const p = by[s.id] = print(s.script, 700000), lines = s.script.split("\n");
    check(s.id + ": runs without an error, a warning or a note", p.run.ok && !p.run.problems.length, p.run.problems.map((x) => x.line + ": " + x.message));
    check(s.id + ": everything stays on the glass and nothing is over-exposed", p.stats.keptVolume > 0 && !p.stats.washedParts && !p.stats.overVolume, p.stats);
    check(s.id + ": at most 80 lines of at most 96 characters", lines.length <= 81 && lines.every((l) => l.length <= 96), [lines.length, Math.max(...lines.map((l) => l.length))]);
    if (k) {                                                                 // the marks are honest: an unmarked line stood in the step before
      const old = new Set(list[k - 1].script.split("\n").map((l) => l.replace(/%.*/, "").trim()));
      const bad = lines.map((l, i) => [i + 1, l]).filter(([n, l]) => l.trim() && s.changed.indexOf(n) < 0 && !/^%/.test(l) && !old.has(l.replace(/%.*/, "").trim()));
      check(s.id + ": every new line is marked", !bad.length, bad);
    }
    check(s.id + ": the edit to try fits one place of the script", s.script.split(s.change.from).length === 2);
  });
  // the places are worked out here once more, from the numbers of the papers and not from the scripts
  const FOUR = [[1, 0], [0, 1], [-1, 0], [0, -1]];
  const round = (p, x, y, z) => FOUR.map((e) => p.reach(x, y, z, e[0], e[1], false));
  const open = (p, places, z, want, tol) => places.map((c) => round(p, c[0], c[1], z)).every((h) => near(h.reduce((a, b) => a + b, 0) / 4, want, tol) && h.every((x) => near(x, want, 0.08)));
  const hole = [0.7, 3, 5.4].map((z) => round(by.channel, 0, 0, z));
  check("channel: open, with the stated radius of 0.49 µm", hole.flat().every((x) => near(x, 0.49, 0.05)), hole);
  check("channel: the block around it is solid", [0.75, 1, 1.35].every((x) => [0.7, 3, 5.4].every((z) => by.channel.hard(x, 0.05, z) && by.channel.hard(-0.05, x, z))));
  const row = [0, 1.42, 3.11, 4.53, 6.22, 7.64].map((x) => [x - 3.82, 0]);   // 1.42 and 1.69 in turn, centred
  check("row: six channels, 1.42 and 1.69 µm apart in turn, radius 0.52 µm", open(by.row, row, 3, 0.52, 0.04), row.map((c) => round(by.row, c[0], 0, 3)));
  check("row: between two channels stands a wall", row.slice(1).every((c, i) => by.row.hard((c[0] + row[i][0]) / 2, 0, 3)));
  const comb = [-1, 0, 1].flatMap((m) => [-1.5, -0.5, 0.5, 1.5].map((k) => [k * 1.4 * Math.sqrt(3) / 2, m * 2.1 + ((k + 1.5 + m + 1) % 2 ? -1 : 1) * 0.35]));
  check("honeycomb: twelve channels of radius 0.49 µm", open(by.honeycomb, comb, 3, 0.49, 0.04), comb.map((c) => round(by.honeycomb, c[0], c[1], 3)));
  const next = comb.map((a) => comb.filter((b) => a !== b && Math.hypot(a[0] - b[0], a[1] - b[1]) < 1.42).length);
  check("honeycomb: nearest neighbours stand 1.4 µm apart, at most three", Math.max(...next) === 3 && Math.min(...next) >= 1, next);
  const move = (z) => { const f = 2 * Math.PI * (z - 4.5) / 85; return [0.89 * Math.sin(f), 0.89 * (1 - Math.cos(f))]; };
  check("helix: every channel follows a circle of radius 0.89 µm, one turn in 85 µm", [0.7, 4.6, 8.5].every(function (z) { const d = move(z); return open(by.helix, comb.map((c) => [c[0] + d[0], c[1] + d[1]]), z, 0.49, 0.05); }));
  check("helix: over the 9 µm a channel leans by about 0.6 µm, as the page says", near(move(9)[0] - move(0)[0], 0.58, 0.02));
  const cores = [-1, 0, 1].map((k) => [k * 4 * Math.cos(40 * Math.PI / 180), (k ? -0.5 : 0.5) * 4 * Math.sin(40 * Math.PI / 180)]);
  const dose = (x, y, z) => by.powers.field.sample(x, y, z);
  check("powers: nothing is empty, and the cores got clearly more than the block", cores.every((c) => [0.8, 1.5, 2.2].every((z) => dose(c[0], c[1], z) > 1.8 * dose(c[0], -c[1] * 1.9, z) && dose(c[0], -c[1] * 1.9, z) >= 1)), cores.map((c) => [dose(c[0], c[1], 1.5), dose(c[0], -c[1] * 1.9, 1.5)]));
  check("powers: the cores stand as upright columns: 7 µm high at least, almost three times as high as thick", by.powers.job.bounds[1][2] > 7 && by.powers.job.bounds[1][2] / 2.6 > 2.7 && cores.every((c) => [0.8, 4, 6.8].every((z) => dose(c[0], c[1], z) > 1.8 * dose(c[0], -c[1] * 1.9, z))), by.powers.job.bounds);
  check("powers: the cut goes through the two cores in front, and the text says so", cores.filter((c) => near(c[1], STEPS[5].cut.at, 0.001)).length === 2 && /cut open from top to bottom, through two of the three cores/.test(STEPS[5].why.join(" ")));
  check("honeycomb: the strong set has 435 channels, 15 rows of 29", /has 435 channels: 15 rows of 29/.test(STEPS[2].why.join(" ")) && 15 * 29 === 435 && !/\b416\b/.test(JSON.stringify(STEPS)));
  check("row: the middle channel swings out of the row, to the front and to the back", /swings out of the row, to the front and to the back/.test(STEPS[1].why.join(" ")) && !/side to side/.test(JSON.stringify(STEPS)));
  check("powers: the cores stand 4 µm apart in a zigzag", near(Math.hypot(cores[1][0] - cores[0][0], cores[1][1] - cores[0][1]), 4, 1e-9));
  // the edits to try
  const edit = (id) => { const s = STEPS.find((x) => x.id === id); return print(s.script.replace(s.change.from, s.change.to), 700000); };
  const t1 = round(edit("channel"), 0, 0, 3); check("try, channel: too narrow", t1.every((x) => x < 0.42 && x > 0.2), t1);
  const even = [-2.5, -1.5, -0.5, 0.5, 1.5, 2.5].map((k) => [k * 1.42, 0]); check("try, row: an even row", open(edit("row"), even, 3, 0.52, 0.04));
  const eight = [-0.5, 0.5].flatMap((m) => [-1.5, -0.5, 0.5, 1.5].map((k) => [k * 1.4 * Math.sqrt(3) / 2, m * 2.1 + ((k + 1.5 + m + 0.5) % 2 ? -1 : 1) * 0.35]));
  check("try, honeycomb: eight channels", open(edit("honeycomb"), eight, 3, 0.49, 0.04));
  const t4 = edit("helix"); check("try, helix: the channels are straight", [0.7, 4.6, 8.5].every((z) => open(t4, comb, z, 0.49, 0.04)));
  const t6 = edit("powers"); check("try, powers: solid, and no core in it", !t6.stats.washedParts && cores.every((c) => t6.field.sample(c[0], c[1], 1.5) < 1.4 * t6.field.sample(c[0], -c[1] * 1.9, 1.5)));
  // the block of the lab's list
  check("block: step 5 shows the structure of the print lab", !!BLOCK && !STEPS[4].script && BLOCK.objective === "63x-dill" && BLOCK.resist === "ip-dip");
  const block = GWL.run(BLOCK.script, { machine: { referencePowerMw: 50, configuration: "dip-in" } });
  const two = print(STEPS.twoPowers, 600000), powers = Array.from(new Set(two.job.segments.map((s) => s.power)));
  check("two powers: the script runs, and the ring gets 1.25 times the power", two.run.ok && !two.run.problems.length && /\$inside = 38 /.test(STEPS.twoPowers) && /\$frame = 1\.25 /.test(STEPS.twoPowers), [two.run.problems, powers]);
  const wall = [0, 1, 2, 3].map((k) => two.reach(0, 0, 1.5, Math.cos(k * Math.PI / 2), Math.sin(k * Math.PI / 2), false));
  check("two powers: the channel is open, the block around it is solid", wall.every((x) => near(x, 0.4, 0.04)) && !two.stats.washedParts && [0.7, 1.2, 1.8, 2.3].every((x) => [0.6, 1.5, 2.4].every((z) => two.hard(x, 0, z))), wall);
  check("block: the full script runs", block.ok && !block.problems.some((x) => x.level !== "note"));
}

/* ---------------------------------------------------------------- 3. the page */
const NO_WEBGL = () => { const real = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (kind) { return /webgl/i.test(String(kind)) ? null : real.apply(this, arguments); }; };
async function open(browser, o) {
  const ctx = await browser.newContext({ viewport: { width: o.width || 1280, height: 900 }, colorScheme: o.scheme || "dark", reducedMotion: o.reduced ? "reduce" : "no-preference", hasTouch: (o.width || 1280) < 500 });
  if (o.noWebgl) await ctx.addInitScript(NO_WEBGL);
  const page = await ctx.newPage(), log = [];
  page.on("console", (m) => { if (m.type() === "error" && !/GL Driver Message/.test(m.text())) log.push("console: " + m.text()); });
  page.on("pageerror", (e) => log.push("pageerror: " + e.message));
  page.on("requestfailed", (r) => log.push("request failed: " + r.url()));
  await page.goto("file://" + at("modules", "19-waveguides", "index.html"));
  await page.waitForFunction(() => window.DLWModule && window.DLWModule.stage, null, { timeout: 40000 });
  return { page: page, log: log, close: () => ctx.close() };
}
const text = (page, id) => page.evaluate((i) => document.getElementById(i).textContent.replace(/\u00a0/g, " "), id);
const slide = (page, id, v) => page.evaluate(([i, v]) => { const s = document.getElementById(i); s.value = v; s.dispatchEvent(new Event("input", { bubbles: true })); return new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))); }, [id, v]);
const sideways = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const running = async (page) => { await page.evaluate(async () => { window.DLWModule.startPlayer(); await window.DLWModule.running; }); };

async function desktop(browser) {
  const { page, log, close } = await open(browser, {});
  check("page: the hero starts with a row of 17 guides", (await page.evaluate(() => DLWModule.sites.length)) === 17);
  const c = M.coupling(1.4, 0.49, 1.59, 1.54, 0.71);
  check("page: coupling and hop length are the model's", (await text(page, "r-c")) === (c * 1000).toFixed(1) + " per mm" && (await text(page, "r-hop")) === Math.round(1 / c) + " µm");
  const kind = (k) => page.click(`#kinds [data-kind=${k}]`);
  await kind("pair"); await slide(page, "length", 70);
  check("page: two guides, all light has changed over after 70 µm", parseFloat(await text(page, "r-start")) <= 0.1 && /after 69 µm/.test(await text(page, "along-note")), await text(page, "r-start"));
  await slide(page, "spacing", 2);
  check("page: at 2.0 µm distance most of the light is still in the start guide", parseFloat(await text(page, "r-start")) > 80, await text(page, "r-start"));
  await slide(page, "spacing", 1.4); await slide(page, "length", 150);
  await kind("honeycomb"); const straight = (await text(page, "r-side")).split(" / ").map(parseFloat);
  await kind("helix"); const left = (await text(page, "r-side")).split(" / ").map(parseFloat);
  check("page: buttons for the four guides and the other hand appear", await page.isVisible("#four") && await page.isVisible("#hand"));
  await page.click("#hand"); const right = (await text(page, "r-side")).split(" / ").map(parseFloat);
  check("page: straight to both sides, helical to one, mirrored to the other", straight[0] === straight[1] && left[0] > 3 * left[1] && right[1] > 3 * right[0], [straight, left, right]);
  await page.click("#four");
  check("page: four start guides are marked at the end face", (await page.locator("#face [aria-checked=true]").count()) === 4);
  check("page: all guides together are 100 %", (await text(page, "r-sum")) === "100.00 %");
  check("page: the picture is named with its result", /helical waveguides .* right of the start/.test(await page.getAttribute("#scene", "aria-label")), await page.getAttribute("#scene", "aria-label"));
  // a click in the picture starts the light in that guide
  await kind("row"); await page.evaluate(() => { DLWModule.stage.pause(); document.getElementById("scene").scrollIntoView({ block: "center" }); });
  await page.waitForTimeout(2600);
  const spot = await page.evaluate(() => { const p = DLWModule.stage.project(DLWModule.path(3, 1)), r = document.getElementById("scene").getBoundingClientRect(); return [r.left + p.x, r.top + p.y]; });
  await page.mouse.click(spot[0], spot[1]);
  check("page: a click on a guide in the picture starts the light there", (await page.evaluate(() => DLWModule.state.site)) === 3, await page.evaluate(() => DLWModule.state.site));
  // the keyboard at the end face
  await page.focus("#face [aria-checked=true]"); await page.keyboard.press("ArrowRight"); await page.keyboard.press("ArrowRight");
  const key = await page.evaluate(() => [DLWModule.state.site, document.activeElement.getAttribute("aria-checked"), document.querySelectorAll("#face [tabindex='0']").length]);
  check("page: the arrow keys move the start guide and the focus", key[0] === 5 && key[1] === "true" && key[2] === 1, key);

  // one guide
  await slide(page, "g-r", 0.78); await slide(page, "g-l", 810);
  const single = await text(page, "g-modes"); await slide(page, "g-r", 0.8);
  check("one guide: single-mode up to 0.78 µm at 810 nm", single === "one" && (await text(page, "g-modes")) === "more than one");
  await slide(page, "g-a", 14); const inside = await page.evaluate(() => DLWModule.guide.guided); await slide(page, "g-a", 15);
  check("one guide: 14° is guided and 15° is not", inside && !(await page.evaluate(() => DLWModule.guide.guided)) && /14\.4°/.test(await text(page, "g-crit")));
  await page.selectOption("#g-mat", "1,1.54");
  check("one guide: an empty channel guides nothing", /none/.test(await text(page, "g-modes")) && (await text(page, "g-crit")) === "none");
  await page.selectOption("#g-mat", "1.548,1.54"); await slide(page, "g-r", 1.9); await slide(page, "g-l", 700);
  check("one guide: the sample with two laser powers has V 2.68", (await text(page, "g-v")) === "2.68", await text(page, "g-v"));

  // build it in GWL
  await running(page);
  check("build: the player runs step 1", await page.evaluate(() => DLWModule.player.job.segments.length > 100 && DLWModule.player.objective === "63x-dill"));
  const steps = page.locator("#steps button");
  for (let i = 1; i < 6; i++) {
    await steps.nth(i).focus(); await page.keyboard.press("Enter"); await page.evaluate(() => DLWModule.running);
    const got = await page.evaluate((i) => {
      const s = DLWModule.steps[i], href = document.getElementById("open-lab").getAttribute("href"), link = s.id === "block" ? { script: DLWGroup.get(href.split("#example=")[1]).script, objective: "63x-dill", resist: "ip-dip" } : PrintLab.readLink(document.getElementById("open-lab").hash), shown = Array.from(document.querySelectorAll("#code .t")).map((t) => t.textContent.trimEnd()).join("\n");
      return { same: link.script === DLWModule.script && DLWModule.loaded === DLWModule.script && shown.trim() === DLWModule.script.split("\n").map((l) => l.trimEnd()).join("\n").trim(), machine: link.objective + " " + link.resist, job: !!DLWModule.player.job,
        marks: Array.from(document.querySelectorAll("#code > div")).map((r, k) => (r.classList.contains("new") ? k + 1 : 0)).filter(Boolean).join() === (s.changed || []).join(), lesson: document.getElementById("open-lesson").hash, want: "#lesson=" + s.lesson };
    }, i);
    check("build: step " + (i + 1) + " is shown, marked, run and linked", got.same && got.job && got.marks && got.machine === "63x-dill ip-dip" && got.lesson === got.want, got);
  }
  check("build: the last step has no next step", await page.isDisabled("#next-step"));
  await steps.nth(0).click(); await page.click("#try"); await page.evaluate(() => DLWModule.running);
  check("build: the edit to try is run and marked", await page.evaluate(() => /\$grow = 0 /.test(DLWModule.loaded) && document.querySelectorAll("#code .edited").length === 1) && /too narrow/.test(await text(page, "try-say")));
  await page.click("#try"); await page.evaluate(() => DLWModule.running);
  check("build: and undone", await page.evaluate(() => DLWModule.loaded === DLWModule.steps[0].script));
  await page.evaluate(() => { DLWModule.show(1); DLWModule.show(2); DLWModule.show(3); return DLWModule.running; });
  check("build: quick changes end with the last step", await page.evaluate(() => DLWModule.loaded === DLWModule.steps[3].script));
  await page.click("#to-block"); check("page: the link to the hollow block shows step 5", (await page.evaluate(() => DLWModule.step)) === "block");
  await page.click("#to-powers"); check("page: the link to the cores of one resist shows step 6", (await page.evaluate(() => DLWModule.step)) === "powers");
  const ids = await page.evaluate(() => Array.from(document.querySelectorAll("#lessons a")).map((a) => a.hash.replace("#lesson=", "")));
  check("build: every step's lesson is in the list of lessons", STEPS.every((x) => ids.includes(x.lesson)), ids);
  const fs = require("fs"), file = at("assets", "lab", "waveguide-lessons.js");
  if (fs.existsSync(file)) {
    const src = fs.readFileSync(file, "utf8"), shown = await page.evaluate(() => Array.from(document.querySelectorAll("#lessons a")).map((a) => a.firstChild.textContent.replace(/^\d\. /, "")));
    const at = ids.map((id, i) => { const from = src.indexOf(`id: "${id}",`); return from >= 0 && src.slice(from, src.indexOf("needs:", from)).includes(` title: "${shown[i]}"`) ? from : -1; });
    check("build: the lessons exist with these titles, in this order", ids.length >= 8 && at.every((x, i) => x >= 0 && (!i || x > at[i - 1])), shown.filter((x, i) => at[i] < 0));
  }
  check("page: 1280 dark, no errors and no sideways scroll", !log.length && (await sideways(page)) <= 0, log);
  const words = await page.evaluate(() => document.querySelector("main").textContent);
  // the bachelor thesis is cited with its pages; filling with a needle belongs to the next module
  check("page: the thesis is cited with its pages, its way of filling is left to the next module", /Bayazeed, bachelor thesis, TU Kaiserslautern, 2020, p\.\s25, 26 and 28/.test(words) && !/needle/i.test(words));
  const hops = await page.evaluate(() => Array.from(document.querySelectorAll(".hops tbody tr")).map((r) => Array.from(r.cells).map((c) => parseFloat(c.textContent))));
  check("page: the table of distances is the model's", hops.length === 6 && hops.every(function (r) { const c = 1000 * M.coupling(r[0], 0.49, 1.59, 1.54, 0.71); return near(r[1] / c, 1, 0.05) && near(r[2] / (Math.PI / 2 / c), 1, 0.05); }), hops);
  check("page: the job with two powers opens in the lab", (await page.evaluate(() => document.getElementById("two-powers").getAttribute("href") === PrintLab.link("../../lab/index.html", { script: WaveguideSteps.twoPowers, objective: "63x-dill", resist: "ip-dip" }) && PrintLab.readLink(document.getElementById("two-powers").hash).script === WaveguideSteps.twoPowers)));
  await close();
}
async function others(browser) {
  for (const o of [{ scheme: "light" }, { width: 390 }, { width: 390, scheme: "light" }]) {
    const { page, log, close } = await open(browser, o), name = (o.width || 1280) + " " + (o.scheme || "dark");
    await page.click("#kinds [data-kind=helix]");
    const h = await page.evaluate(() => document.documentElement.scrollHeight); for (let y = 0; y < h; y += 700) { await page.evaluate((v) => scrollTo(0, v), y); await page.waitForTimeout(60); }
    await running(page); await page.click("#steps button:nth-child(5)"); await page.evaluate(() => DLWModule.running);
    check(name + ": no errors, no sideways scroll", !log.length && (await sideways(page)) <= 0, [log, await sideways(page)]);
    if (o.width) check(name + ": the buttons of the end face are at least 20 px apart", await page.evaluate(() => { const b = Array.from(document.querySelectorAll("#face button")).map((x) => x.getBoundingClientRect()); let d = 1e9; b.forEach((p, i) => b.forEach((q, j) => { if (i < j) d = Math.min(d, Math.hypot(p.x - q.x, p.y - q.y)); })); return d >= 20; }));
    await close();
  }
  {
    const { page, log, close } = await open(browser, { reduced: true });
    const play = await page.getAttribute("#hero [data-play]", "data-state"), status = await page.evaluate(() => { DLWModule.stage.invalidate(); return new Promise((r) => setTimeout(() => r(document.querySelector("#hero .s3d").textContent), 600)); });
    check("reduced motion: the hero rests and shows the light at the end face", play === "paused" && /reached the end face/.test(status), [play, status]);
    await running(page); await page.click("#steps button:nth-child(3)"); await page.evaluate(() => DLWModule.running);
    check("reduced motion: the player does not start by itself", !(await page.evaluate(() => DLWModule.player.playing)) && !log.length, log);
    await close();
  }
  {
    const { page, log, close } = await open(browser, { noWebgl: true });
    await page.click("#kinds [data-kind=helix]"); await running(page);
    check("no WebGL: the end face, the numbers and the scripts still work", (await page.locator("#face button").count()) === 78 && /%/.test(await text(page, "r-start")) && (await page.locator("#code > div").count()) > 5 && !log.length, log);
    await close();
  }
}

(async () => {
  light(); scripts();
  if (process.argv[2] !== "--quick") {
    const { chromium } = require("playwright"), browser = await chromium.launch();
    try { await desktop(browser); await others(browser); } finally { await browser.close(); }
  }
  console.log("\n" + passed + " passed, " + failed + " failed");
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
