/* Tests of the module in folder 20-infiltration (module 17).
 *
 *   node tools/qa/test-modules-f.js            (from any folder; needs playwright)
 *   node tools/qa/test-modules-f.js --logic    only the numbers and the script, without a browser
 *
 * The filling law and the coupling are compared with a formula or a numerical integration made here, never
 * with numbers copied from the page. The changed print job (one channel left closed) is printed in the
 * simulator. In the browser: every control, the keyboard, both themes, 390 px, reduced motion, no WebGL.
 * The place for the bachelor thesis must be there and must say nothing that nobody has told us.
 */
const fs = require("fs"), path = require("path");
const ROOT = path.resolve(__dirname, "..", ".."), DIR = path.join(ROOT, "modules", "20-infiltration");
const Flow = require(path.join(DIR, "flow.js")), Channels = require(path.join(ROOT, "assets", "lab", "channels.js")), GWL = require(path.join(ROOT, "assets", "lab", "gwl.js"));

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
  const place = html.slice(html.indexOf('id="selective"')), soon = (place.match(/<p class="soon">([\s\S]*?)<\/p>/) || [])[1] || "";
  const said = soon.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  check("thesis: the marked place is there and says who, from the bottom, with a fine needle, details follow", /Details follow/i.test(said) && /bachelor thesis of A\. Bayazeed/.test(said) && /from the bottom/.test(said) && /fine needle/.test(said), said);
  check("thesis: it holds no number, no year, no unit and no liquid", !/\d/.test(said) && !/SU-?8|IP-Dip|resist|µm|title|result/i.test(said) && said.length < 260, said);
  const visible = html.replace(/<!--[\s\S]*?-->/g, "").replace(/<(style|script)[\s\S]*?<\/\1>/g, "").replace(/<[^>]+>/g, " ");
  check("thesis: the name, the thesis and the needle are mentioned nowhere else on the page", ["Bayazeed", "needle", "bachelor"].every((w) => (visible.match(new RegExp(w, "gi")) || []).length === 1) && !/Bayazeed|needle/i.test(all.replace(html, "").replace(/<!--[\s\S]*?-->/g, "").replace(/setNeedle/g, "")));
  check("thesis: a comment in the page names the place for the details", /<!-- PLACE FOR THE DETAILS/.test(html));
  // every DOI must be one of the checked ones (Crossref, 23 December 2026)
  const known = ["10.1088/1367-2630/aa7c82", "10.1038/s41377-019-0172-8", "10.1038/s41467-022-33894-6", "10.1038/s41377-020-00385-6", "10.1103/physrev.17.273", "10.1088/1674-1056/27/2/024701", "10.1364/oe.18.025232"];
  const used = Array.from(new Set((all.match(/doi\.org\/[^"'\\\s<]+/g) || []).map((d) => d.slice(8))));
  check("sources: every link leads to a checked DOI, and all are listed", used.every((d) => known.includes(d)) && known.every((d) => html.includes("doi:" + d)), used);
  for (const id of ["wg-channel", "wg-block", "wg-select"]) check("lessons: the page links " + id + " before the first explanation", html.indexOf("#lesson=" + id) > 0 && html.indexOf("#lesson=" + id) < html.indexOf("<h2>"));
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
  await page.waitForFunction(() => window.DLWModule && DLWModule.view && window.InfiltrationScript, null, { timeout: 30000 });
  return { page, log, close: () => ctx.close() };
}
const set = (page, id, v) => page.evaluate(([id, v]) => { const e = document.getElementById(id); e.value = v; e.dispatchEvent(new Event("input", { bubbles: true })); }, [id, String(v)]);
const text = (page, id) => page.evaluate((id) => document.getElementById(id).textContent, id).then(plain);
const show = async (page, id, ready) => { await page.evaluate((id) => document.getElementById(id).scrollIntoView(), id); await page.waitForFunction(ready, null, { timeout: 40000 }); };

async function browserTests() {
  const { chromium } = require("playwright"), browser = await chromium.launch();
  try {
    for (const [width, scheme] of [[1280, "light"], [1280, "dark"], [390, "light"], [390, "dark"]]) {
      const v = await open(browser, { width, scheme }), label = width + " " + scheme;
      await show(v.page, "steps", () => !!DLWModule.step && !!DLWModule.step.draw); await show(v.page, "choose-box", () => !!DLWModule.pick.block);
      await v.page.evaluate(() => document.querySelector(".render").scrollIntoView()); await v.page.waitForTimeout(600);
      const r = await v.page.evaluate(() => ({ over: document.documentElement.scrollWidth - document.documentElement.clientWidth, boxes: Array.from(document.querySelectorAll("main .animation")).every((b) => b.scrollWidth <= b.clientWidth + 1),
        names: Array.from(document.querySelectorAll("main canvas")).map((c) => [c.getAttribute("role"), (c.getAttribute("aria-label") || "").length]), pic: document.querySelector(".render img").naturalWidth, unnamed: Array.from(document.querySelectorAll("main input, main select")).filter((e) => !e.closest("label")).length }));
      check(label + ": no errors, no failed requests", v.log.length === 0, v.log);
      check(label + ": no sideways scroll, nothing sticks out of a stage", r.over <= 0 && r.boxes, r.over);
      check(label + ": four pictures with a name, every control with a label, the computed picture loads", r.names.length === 4 && r.names.every((n) => n[0] === "img" && n[1] > 40) && r.unnamed === 0 && r.pic > 100, r);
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

    // the script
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
    await r.page.click("#start");
    check("reduced motion: the start button shows the filled block at once", await r.page.evaluate(() => DLWModule.view.block.fills().every((u) => u === 1) && !DLWModule.view.playing));
    await show(r.page, "steps", () => !!DLWModule.step && !!DLWModule.step.draw); await r.page.waitForTimeout(500);
    const u = await r.page.evaluate(() => DLWModule.step.u); await r.page.waitForTimeout(500);
    check("reduced motion: a step shows one telling moment and stands still", u > 0 && u === await r.page.evaluate(() => DLWModule.step.u), u);
    check("reduced motion: no errors", r.log.length === 0, r.log);
    await r.close();
    const n = await open(browser, { noWebgl: true });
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
