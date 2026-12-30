/* Tests of the "Cut open" view of the print player (assets/lab/player.js), and of the menu, the card and the links
 * of the structures of the group on the lab page (assets/lab/lab.js), in headless Chromium, from file://.
 *
 *   node tools/lab/test-group-view.js            (from any folder; needs playwright)
 *
 * The structures in these tests are made up here (small jobs with made-up sources), so that the tests say something
 * about the player and the page and nothing about the lists. Only the first part looks at the real lists: the page
 * knows a structure by the first comment line of its job, so that line has to be there and has to be its own.
 * Every wait is for a condition; one line per check; the exit code is 1 when a check failed.
 */
const { chromium } = require("playwright");
const fs = require("fs"), os = require("os"), path = require("path");
const ROOT = path.resolve(__dirname, "..", "..");
const URL_OF = (rel) => "file://" + path.join(ROOT, rel).split(path.sep).join("/");
let passed = 0, failed = 0;
function check(name, ok, detail) {
  if (ok) { passed++; console.log("ok    " + name); }
  else { failed++; console.log("FAIL  " + name + (detail !== undefined ? "   -> " + (typeof detail === "string" ? detail : JSON.stringify(detail)).slice(0, 900) : "")); }
}
function watch(page, errors) {
  page.on("console", (m) => { if (m.type() === "error") errors.push("console: " + m.text()); });
  page.on("pageerror", (e) => errors.push("pageerror: " + e.message));
}

/* ------------------------------------------------------------------------- the jobs of this test --- */
// a small hollow block: hatched layers, and a square channel through it (along y) in which the laser is off
const BLOCK = [
  "% A block with a hole, for a test", "InvertZAxis 1", "ScanSpeed 10000", "LaserPower 60", "var $z = 0", "var $y = 0",
  "for $z = 0.2 to 2.6 step 0.3", "  for $y = -1.2 to 1.2 step 0.2",
  "    if $z > 0.9 and $z < 1.9", "      -2 $y $z", "      -0.7 $y $z", "      Write", "      0.7 $y $z", "      2 $y $z", "      Write",
  "    else", "      -2 $y $z", "      2 $y $z", "      Write", "    end", "  end", "end", ""].join("\n");
// a practice piece as the page had it once, word for word (the page knows it by its length and letters: OLD_EXAMPLES in lab.js)
const OLD = "% single exposures at rest: a row of voxels with rising exposure time\nGalvoScanMode\nPulsedMode\nPowerScaling 1.0\nLaserPower 40\nvar $t = 0\nvar $x = 0\nvar $i = 0\n\nfor $i = 0 to 5\n  set $t = 0.02 * pow(2, $i)     % 0.02 to 0.64 ms\n  set $x = ($i - 2.5) * 1\n  ExposureTime $t\n  $x 0 0.1\n  Write\nend\n";
// a weaker plate with a stronger core
const CORES = ["% A plate with a stronger core, for a test", "InvertZAxis 1", "ScanSpeed 10000", "var $z = 0", "var $y = 0",
  "for $z = 0.2 to 0.8 step 0.3", "  for $y = -1 to 1 step 0.2", "    LaserPower 45", "    -2 $y $z", "    2 $y $z", "    Write", "  end", "  LaserPower 75", "  -2 0 $z", "  2 0 $z", "  Write", "end", ""].join("\n");
const entry = (id, title, family, script, cut, more) => Object.assign({
  id: id, title: title, family: family, note: "A note about " + title + ".", what: "What one sees of " + title + ".", how: "holes",
  paper: { names: "A. Tester, B. Tester", title: "A source made up for this test", venue: "Journal of Tests 1, 2", year: 2031, url: "https://example.org/paper", more: [{ names: "C. Tester", title: "A second one", venue: "Doctoral thesis", year: 2032, url: "" }] },
  real: [{ what: "hole", value: 1.4, unit: "µm", mark: "stated", where: "page 1" }, { what: "height", value: 467.5, unit: "µm", mark: "computed", where: "from page 2" }, { what: "edge", value: "1 to 2", unit: "µm", mark: "read", where: "figure 3" }, { what: "power", value: 60, unit: "%", mark: "chosen", where: "the source gives none" }],
  section: "A short piece of it.", full: [{ name: "$height", value: 833, note: "the whole height" }], script: script, objective: "63x-dill", resist: "ip-dip", cut: cut, view: { azimuth: 25, elevation: 22, zoom: 1.1 },
}, more || {});
const LISTS = "(function(G){[" + [
  entry("honeycomb-block", "Test block", "waveguides", BLOCK, { axis: "y", at: 0.1 }, { finished: "These are the finished sizes, for a test: written larger, by 10 %.", labels: [{ at: [0, -1.2, 1.4], text: "the hole of the test" }, { at: ["no"], text: "a broken one" }] }),
  entry("test-cores", "Test cores", "chip", CORES, { axis: "x", at: 0 }, { how: "cores", full: [], view: null }),
].map((x) => JSON.stringify(x)).join(",") + "].forEach(G.add);G.aliases['old-name']='test-cores';})(window.DLWGroup);";

/* what a picture shows at some places: the page's own canvas, as the visitor sees it, without the words over it */
async function pixels(page, sel, points) {
  await page.evaluate((s) => { const c = document.querySelector(s + " canvas"); let st = document.getElementById("only-canvas"); if (!st) { st = document.createElement("style"); st.id = "only-canvas"; document.head.append(st); } st.textContent = s + " .only-this *:not(canvas){visibility:hidden!important}" + s + " .only-this canvas{visibility:visible!important}"; c.closest(".pl-view").classList.add("only-this"); }, sel);
  const shot = (await page.locator(sel + " canvas").first().screenshot()).toString("base64");
  await page.evaluate(() => { document.getElementById("only-canvas").textContent = ""; });
  return page.evaluate(async ({ shot, points }) => {
    const img = new Image(); img.src = "data:image/png;base64," + shot; await img.decode();
    const c = document.createElement("canvas"); c.width = img.width; c.height = img.height; const g = c.getContext("2d"); g.drawImage(img, 0, 0);
    if (!points) { const d = g.getImageData(0, 0, c.width, c.height).data; let h = 0; const out = []; for (let i = 0; i < d.length; i += 4) out.push(d[i] << 16 | d[i + 1] << 8 | d[i + 2]); return out; }
    return points.map((p) => Array.from(g.getImageData(Math.round(p[0]), Math.round(p[1]), 1, 1).data).slice(0, 3));
  }, { shot, points });
}
// the cut face is blue (more blue than red, and never as dark as the lines on the glass)
const blue = (c) => c[2] > c[0] + 12;

(async () => {
  /* ---------------------------------------------------------------------------- the real lists --- */
  {
    let G = null, why = "";
    try { G = require(path.join(ROOT, "assets", "lab", "group.js")); ["group-waveguides.js", "group-others.js"].forEach((f) => require(path.join(ROOT, "assets", "lab", f))); } catch (e) { why = e.message; }
    check("the lists of structures load in node", !!G && !why, why);
    if (G) {
      const first = G.list.map((x) => (/^\s*(%[^\r\n]*)/.exec(x.script) || ["", ""])[1].trim());
      check("every structure begins with a comment line of its own (the page knows it by that line): " + G.list.length + " structures",
        first.every((t, i) => t.length > 3 && first.indexOf(t) === i), G.list.filter((x, i) => first[i].length <= 3 || first.indexOf(first[i]) !== i).map((x) => x.id));
      check("every place of a cut is one the player understands", G.list.every((x) => x.cut === null || x.cut === undefined || (/^[xyz]$/.test(x.cut.axis) && (x.cut.at === undefined || x.cut.at === null || isFinite(x.cut.at)))), G.list.map((x) => x.cut));
      check("every old name leads to a structure", !G.list.length || Object.keys(G.aliases).every((k) => !G.list.length || G.get(k)), Object.keys(G.aliases).filter((k) => !G.get(k)));
    }
  }

  const browser = await chromium.launch();

  /* -------------------------------------------------------------------------------- the player --- */
  {
    const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "groupview-")), "fixture.html");
    fs.writeFileSync(file, ["<!doctype html><html lang=en><head><meta charset=utf-8><title>cut</title>", '<link rel="stylesheet" href="' + URL_OF("assets/style.css") + '">',
      "<style>.animation{width:420px;margin:8px}</style></head><body><main id=main><div id=a></div></main>",
      ["common.js", "stage3d.js", "lab/gwl.js", "lab/sim.js", "lab/player.js"].map((f) => '<script src="' + URL_OF("assets/" + f) + '"></script>').join("\n"), "</body></html>"].join("\n"));
    const page = await browser.newPage({ viewport: { width: 520, height: 700 } }), errors = [];
    watch(page, errors); page.setDefaultTimeout(120000);
    await page.goto("file://" + file);
    await page.evaluate(async (BLOCK) => {
      Stage3D.quality = "high";          // (the slow software renderer of this test must not make the picture simpler half way)
      window.events = []; window.drawn = 0;
      window.settle = async function () {      // the picture is up to date, and drawn
        const pl = window.pl, t0 = performance.now(), wait = (ms) => new Promise((r) => setTimeout(r, ms));
        while (performance.now() - t0 < 60000) {
          const late = pl._pending || pl.playing || (pl.mode === "developed" && pl.dev < 1) || (pl.section && pl.mode !== "writing" && pl.options.fine !== false && !pl.cutFine) || pl.stage._raf || pl.stage._dirty || pl.stage._moving;
          if (!late) { await wait(60); if (!(pl._pending || pl.stage._raf || pl.stage._dirty)) break; }
          await wait(20);
        }
        await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
      };
      window.pl = await PrintLab.player("a", { script: BLOCK, objective: "63x-dill", resist: "ip-dip", height: 380, autoplay: false, labels: false, phase: "developed", controls: ["play", "time", "views", "cut"], view: { azimuth: 25, elevation: 22 } });
      pl.on("cut", (e) => window.events.push(e)); pl.on("section", (e) => window.events.push(Object.assign({ section: 1 }, e)));
      pl.substrate.mirror = 0;           // (nor leave out the mirror image in the glass half way)
      await pl.setPhase("developed"); await window.settle();
    }, BLOCK);
    const before = await pixels(page, "#a");
    const off = await page.evaluate(() => ({ section: pl.section, face: !!pl.face, pressed: pl.cutButton.getAttribute("aria-pressed"), row: pl.cutRow.hidden, cutWords: /cut open/i.test(pl.caption.textContent), kept: pl.developed.stats.keptVolume, cells: pl.field.data.length, shade: pl.stage.look.shade }));
    check("not cut unless asked: no cut face, the button is there and not pressed, the line under it is folded, the caption says nothing of a cut", off.section === null && !off.face && off.pressed === "false" && off.row && !off.cutWords, off);

    // the button, with the keyboard
    await page.evaluate(() => { window.jobBefore = pl.job; window.reportBefore = JSON.stringify(pl.report); pl.cutButton.focus(); });
    await page.keyboard.press("Enter");
    await page.evaluate(() => window.settle());
    const on = await page.evaluate(() => ({ section: pl.section, pressed: pl.cutButton.getAttribute("aria-pressed"), open: pl.cutButton.getAttribute("aria-expanded"), row: pl.cutRow.hidden, controls: document.getElementById(pl.cutButton.getAttribute("aria-controls")) === pl.cutRow,
      axes: pl.cutAxes.map((b) => b.getAttribute("aria-pressed")), slider: [+pl.cutSlider.min, +pl.cutSlider.max, +pl.cutSlider.value], says: pl.cutSays.textContent, sr: pl.cutSlider.getAttribute("aria-valuetext"),
      shade: pl.stage.look.shade, key: pl.hudKey.textContent, caption: pl.caption.textContent, label: pl.canvas.getAttribute("aria-label"), sameJob: pl.job === window.jobBefore, sameReport: JSON.stringify(pl.report) === window.reportBefore, kept: pl.developed.stats.keptVolume, events: window.events, mode: pl.mode, fine: pl.cutFine && pl.cutFine.cell, own: pl.field.cell }));
    check("\"Cut open\" with the keyboard: pressed, its line is open, an upright cut across y faces the visitor", on.pressed === "true" && on.open === "true" && !on.row && on.controls && on.section && on.section.axis === "y" && on.axes.join() === "false,true,false" && on.mode === "developed", on);
    check("the slider goes from one end of the job to the other, and says the place with its unit", on.section && Math.abs(on.slider[0] - on.section.min) < 0.02 && Math.abs(on.slider[1] - on.section.max) < 0.02 && /y = .* µm/.test(on.says) && /µm/.test(on.sr || on.says), on);
    check("the key names the net dose of the cut face and both ends of its colours", /cut face, net dose/.test(on.key) && /1×/.test(on.key) && new RegExp(on.section.top + "×").test(on.key), on.key);
    {
      // the scale is logarithmic: the number in the middle of the bar is the root of the one at its end
      const mid = String(+Math.sqrt(on.section.top).toPrecision(2));
      check("... and the dose in the middle of the bar, which is the root of the largest one (" + mid + "×): the colours stand for factors, and the words under the picture say so", new RegExp("1×\\s*" + mid.replace(".", "\\.") + "×.*" + String(on.section.top).replace(".", "\\.") + "×").test(on.key) && /Equal steps of colour are equal factors, not equal amounts/.test(on.caption), [on.key, on.section.top, on.caption]);
    }
    check("nothing shades the colours of the cut face, which are read against the key (the shade in crevices is off while the part is cut)", on.shade === 0 && off.shade > 0, [on.shade, off.shade]);
    check("the caption says that only the picture is cut, and the description of the picture where", /only the picture is cut/i.test(on.caption) && /cut open at/i.test(on.label), [on.caption.slice(0, 160), on.label]);
    check("job, report and volume are the same as before", on.sameJob && on.sameReport && on.kept === off.kept, [on.sameJob, on.sameReport, on.kept, off.kept]);
    check("events: \"cut\" says axis, place and who did it; \"section\" says that the plane was worked out finely", on.events.some((e) => e.axis === "y" && e.by === "visitor") && on.events.some((e) => e.section && e.samples[0] > 50), on.events);
    check("the plane at rest has a finer grid than the job (" + (on.fine && on.fine.toFixed(3)) + " µm, the job " + on.own[0].toFixed(3) + " µm)", on.fine > 0 && on.fine < 0.75 * Math.min(on.own[0], on.own[2]), [on.fine, on.own]);

    // is the face where the polymer is, closed, and open where it is hollow?
    const face = async (name, set, need) => {
      const w = await page.evaluate(async (set) => {
        await eval("(async()=>{" + set + "})()"); await window.settle();
        const s = pl.section, f = pl.field, axis = "xyz".indexOf(s.axis), a = axis === 0 ? 1 : 0, b = axis === 2 ? 1 : 2, box = f.box, full = [], hollow = [], r = pl.canvas.getBoundingClientRect(), show = pl._shown.data;
        const at = (p) => { const i = f.indexAt(p[0], p[1], p[2]); return i < 0 ? 0 : show[i]; };
        const range = (c) => [box[0][c] + 0.03, box[1][c] - 0.03];
        for (let i = 0; i <= 46; i++) for (let j = 0; j <= 30; j++) {
          const p = [0, 0, 0]; p[axis] = s.at; p[a] = range(a)[0] + (range(a)[1] - range(a)[0]) * i / 46; p[b] = Math.max(0.04, range(b)[0]) + (range(b)[1] - Math.max(0.04, range(b)[0])) * j / 30;
          // (points beside an edge are left out: there the two grids may differ by a sample)
          let low = Infinity, high = 0;
          for (let u = -1; u <= 1; u++) for (let v = -1; v <= 1; v++) { const q = p.slice(); q[a] += u * 1.2 * f.cell[a]; q[b] += v * 1.2 * f.cell[b]; if (b === 2) q[b] = Math.max(0, q[b]); const d = at(q); low = Math.min(low, d); high = Math.max(high, d); }
          const o = pl._shift || [pl._ox || 0, pl._oy || 0], q = pl.stage.project([p[0] - o[0], p[1] - o[1], p[2]]);
          if (!q.visible || q.x < 2 || q.y < 2 || q.x > r.width - 3 || q.y > r.height - 3) continue;
          if (low >= 1.05) full.push([q.x, q.y]); else if (high < 0.9) hollow.push([q.x, q.y]);
        }
        return { full, hollow, section: s, side: pl._cut.side };
      }, set);
      const px = await pixels(page, "#a", w.full.concat(w.hollow)), nf = w.full.length, holes = px.slice(0, nf).filter((c) => !blue(c)).length, extra = px.slice(nf).filter((c) => blue(c) && c[2] > 105).length;
      check(name + ": closed where there is polymer (" + (nf - holes) + " of " + nf + " places are blue) and open where there is none (" + (w.hollow.length - extra) + " of " + w.hollow.length + ")",
        nf > 60 && w.hollow.length > 25 && holes <= 0.01 * nf && extra <= 0.02 * w.hollow.length && (!need || need(w)), { holes, extra, section: w.section, side: w.side, some: px.slice(0, nf).filter((c) => !blue(c)).slice(0, 5) });
      return w;
    };
    await face("the cut across y", "", (w) => w.side === -1);
    await face("the picture turned to its back: the other half is taken away", "pl.setView({ azimuth: 200 }, true)", (w) => w.side === 1);
    await face("a cut across x, from the script", "pl.setView({ azimuth: 60 }, true); pl.cut('x', -1.4)", (w) => w.section.axis === "x" && Math.abs(w.section.at + 1.4) < 1e-6);
    await face("a level cut through the channel, seen from above", "pl.setView({ azimuth: 25, elevation: 50 }, true); pl.cut('z', 1.4)", (w) => w.section.axis === "z" && w.side === 1);

    // the slider with the arrow keys; many steps of it
    await page.evaluate(() => { pl.setView({ azimuth: 25, elevation: 22 }, true); pl.cut("y", 0); pl.cutSlider.focus(); });
    const s0 = await page.evaluate(() => pl.section.at);
    await page.keyboard.press("ArrowRight"); await page.keyboard.press("ArrowRight");
    const s1 = await page.evaluate(() => ({ at: pl.section.at, last: window.events[window.events.length - 1], says: pl.cutSays.textContent }));
    check("the arrow keys move the cut", s1.at > s0 && s1.last.by === "visitor" && s1.last.axis === "y", [s0, s1]);

    // in the Writing view every line shows its own section
    const wr = await page.evaluate(async () => { pl.cut("y", 0.1); await pl.setPhase("writing"); await pl.seek(1); await window.settle(); return { face: pl.face.object.visible, mode: pl.mode }; });
    const wpx = await pixels(page, "#a"), bluish = wpx.filter((c) => (c & 255) > (c >> 16) + 12 && (c & 255) > 90).length, amberish = wpx.filter((c) => (c >> 16) > (c & 255) + 40).length;
    check("the Writing view is cut too: the lines show their sections (" + bluish + " blue pixels beside " + amberish + " amber ones), without the face of the dose field", wr.mode === "writing" && wr.face === false && bluish > 800 && amberish > 800, [wr, bluish, amberish]);

    // off again: nothing is left of it
    const shut = await page.evaluate(async () => { await pl.setPhase("developed"); await pl.seek(1); pl.cutButton.click(); await window.settle(); return { section: pl.section, pressed: pl.cutButton.getAttribute("aria-pressed"), row: pl.cutRow.hidden, visible: pl.face && pl.face.object.visible, key: pl.hudKey.textContent }; });
    const after = await pixels(page, "#a"), differ = after.filter((c, i) => c !== before[i]).length;
    check("closed again, the picture is the one from before, pixel by pixel (" + differ + " of " + before.length + " differ)", shut.section === null && shut.pressed === "false" && shut.row && !shut.visible && !/cut face/.test(shut.key) && after.length === before.length && differ <= 0.0005 * before.length, [shut, differ]);

    // a new run keeps the cut; cut: null closes it; the fast part of a step on a field of 1.2 million samples that the page lends
    const more = await page.evaluate(async (BLOCK) => {
      const out = {};
      pl.cut("x", 0.9);
      await pl.load(BLOCK.replace("LaserPower 60", "LaserPower 62"), { phase: "developed" }); await window.settle();
      out.kept = pl.section;
      await pl.load(BLOCK.replace("2.6 step", "1.4 step"), { phase: "developed" }); pl.cut("z", 1.2); await pl.load(BLOCK.replace("0.2 to 2.6", "0.2 to 0.5"), { phase: "developed" }); await window.settle();
      out.outside = pl.section;
      const run = GWL.run(BLOCK, { machine: { configuration: "dip-in" } }), job = PrintSim.plan(run.events, { objective: "63x-dill", resist: "ip-dip" });
      const f = PrintSim.field(job, { box: job.fieldBox, maxCells: 1200000, maxSide: 400 });
      const mine = f.addUntil; let asked = 0; f.addUntil = function () { asked++; return mine.apply(f, arguments); };
      const build = pl._apply; pl._apply = function () { const v = build.apply(this, arguments); if (this.field === f && !out.wait && f.time < job.duration) out.wait = { shows: this._isoShows, lines: this.paths.material.visible, fine: this.cutFine }; return v; };
      await pl.load({ result: run, job: job }, { phase: "developed", cut: { axis: "y", at: 0 }, field: f }); await window.settle();
      delete pl._apply;
      out.lent = pl.field === f && asked > 0; out.cells = f.data.length; out.section = pl.section;
      const steps = [], q = pl.cutSlider;
      for (let i = 0; i < 24; i++) { q.value = -1 + i * 0.08; const t = performance.now(); q.dispatchEvent(new Event("input")); steps.push(performance.now() - t); if (i % 6 === 5) await new Promise((r) => requestAnimationFrame(r)); }
      steps.sort((a, b) => a - b); out.step = steps[12]; out.most = steps[23];
      await window.settle();
      const sum = f.data.reduce((a, v) => a + v, 0);
      await pl.setPhase("dose"); await pl.seek(0.4); await window.settle();
      out.own = pl.field !== f && pl.field.time < f.time && f.data.reduce((a, v) => a + v, 0) === sum;
      await pl.load(BLOCK, { phase: "developed", cut: null }); await window.settle();
      out.closed = pl.section; out.free = pl.options.field;
      return out;
    }, BLOCK);
    check("while the lent field is not finished, neither the lines nor the print of the job before are drawn", more.wait && more.wait.shows === "" && !more.wait.lines && more.wait.fine === null, more.wait);
    check("a new run of the job keeps the cut and its place", more.kept && more.kept.axis === "x" && Math.abs(more.kept.at - 0.9) < 1e-6, more.kept);
    check("a place outside the new job is replaced by one inside it", more.outside && more.outside.axis === "z" && more.outside.at <= more.outside.max && more.outside.at >= 0, more.outside);
    check("load with cut: null closes it", more.closed === null, more.closed);
    check("a step of the slider costs " + more.step.toFixed(1) + " ms of work in a dose field of " + more.cells + " samples (at most " + more.most.toFixed(1) + " ms)", more.cells > 1000000 && more.step < 50, [more.step, more.most, more.cells]);
    check("a dose field that the page lends is used, and left alone when the picture needs an earlier moment", more.lent && more.own && more.free === null, more);
    check("the player: no console errors", errors.length === 0, errors.slice(0, 4));
    await page.close();
  }

  /* ---------------------------------------------------------------------------------- the page --- */
  const open = async (hash, o) => {
    o = o || {};
    const context = await browser.newContext(Object.assign({ viewport: { width: o.width || 1280, height: o.height || 860 } }, o.context || {}));
    if (!o.real) {
      await context.route(/group-waveguides\.js/, (r) => r.fulfill({ contentType: "text/javascript", body: "/* an empty list */" }));
      await context.route(/group-others\.js/, (r) => r.fulfill({ contentType: "text/javascript", body: o.empty ? "" : LISTS }));
    }
    if (o.gone) await context.route(/lab\/group(-others|-waveguides)?\.js/, (r) => r.abort());
    const page = await context.newPage(), errors = [];
    watch(page, errors); page.setDefaultTimeout(150000);
    // (what an earlier visit left is put in from another file of the site: the page itself writes its store when it starts)
    if (o.store) { await page.goto(URL_OF("assets/lab/lab.css")); await page.evaluate((t) => localStorage.setItem("dlw-print-lab", t), JSON.stringify(o.store)); }
    await page.goto(URL_OF("lab/index.html") + (hash || ""));
    await page.waitForFunction(() => window.PrintLabPage); await page.evaluate(() => PrintLabPage.ready);
    return { context, page, errors };
  };
  const now = (page) => page.evaluate(() => {
    const P = window.PrintLabPage, t = (id) => document.getElementById(id), box = t("about-structure");
    return { lesson: P.state.lesson, script: P.getScript(), structure: P.structure && P.structure.id, title: t("lesson-title").textContent, kicker: t("lesson-kicker").textContent, goal: t("lesson-goal").textContent,
      card: box.hidden ? null : box.textContent.replace(/\s+/g, " "), tools: t("structure-tools").hidden, again: t("structure-again").hidden, about: t("structure-card").hidden, section: P.player.section, mode: P.player.mode, playing: P.player.playing,
      current: Array.from(document.querySelectorAll("#structures [aria-current]")).map((b) => b.dataset.structure), link: P.link(), objective: P.state.objective, study: !!(P.study && P.study.done), shared: !!(P.study && P.study.field && P.player.field === P.study.field) };
  });
  {
    const { context, page, errors } = await open("#lesson=free");
    const m = await now(page);
    check("a first visit to free play opens the honeycomb block, finished and cut open where the list says", m.lesson === "free" && m.structure === "honeycomb-block" && m.script === BLOCK && m.section && m.section.axis === "y" && Math.abs(m.section.at - 0.1) < 1e-6 && m.mode === "developed" && !m.playing, m);
    check("the picture and the report share one dose field: it is worked out once, also on the first visit", m.shared);
    const menu = await page.evaluate(() => ({ families: Array.from(document.querySelectorAll("#structures h4")).map((h) => h.textContent), items: Array.from(document.querySelectorAll("#structures button")).map((b) => b.textContent), pieces: document.querySelectorAll("#examples button").length, all: LabLessons.examples.length, heads: [document.getElementById("structures-h").textContent, document.getElementById("examples-h").textContent], text: document.getElementById("structures-box").textContent }));
    check("the menu has two lists: the structures by family (title, year, sentence) and the practice pieces", menu.families.join() === "Waveguide blocks,Waveguides on glass" && menu.items.length === 2 && /Test block 2031A note about Test block\./.test(menu.items[0]) && menu.pieces === menu.all && menu.heads.join() === "Structures of the group,Practice pieces", menu);
    check("the page says that these are teaching jobs written for this site and not files of the group: at the menu, in the card, beside the job", /teaching jobs written for this site/.test(menu.text) && /not files of the group/.test(menu.text) && /not a file of the group/.test(m.card) && /not a file of the group/.test(m.goal), [menu.text.slice(0, 300), m.goal]);
    const card = await page.evaluate(() => { const b = document.getElementById("about-structure"); return { links: Array.from(b.querySelectorAll("a")).map((a) => [a.textContent, a.href]), marks: Array.from(b.querySelectorAll("[data-mark]")).map((x) => x.dataset.mark + ":" + x.textContent), rows: Array.from(b.querySelectorAll("tbody tr")).map((r) => Array.from(r.children).map((c) => c.textContent)), h: Array.from(b.querySelectorAll("h3,h4")).map((x) => x.textContent) }; });
    check("the card \"About this structure\": what it is, its sources with the link, what the job writes", /What one sees of Test block\./.test(m.card) && /A\. Tester, B\. Tester/.test(m.card) && /C\. Tester/.test(m.card) && card.links.length === 1 && card.links[0][1] === "https://example.org/paper" && /A short piece of it\./.test(m.card) && /no refractive index/.test(m.card), [m.card, card.links]);
    check("... the real sizes with all their digits, each with the mark of its origin", card.marks.join() === "stated:stated,computed:computed,read:read from a picture,chosen:chosen here" && card.rows[0].join("|") === "hole|1.4 µm|stated: page 1" && card.rows[1][1] === "467.5 µm" && card.rows[2][1] === "1 to 2 µm", card);
    check("... and the values that lead to the real size", card.rows.some((r) => r.join("|") === "$height|833|the whole height"), card.rows);
    check("the open structure is marked in the menu, and its link is short", m.current.join() === "honeycomb-block" && /#example=honeycomb-block$/.test(m.link), [m.current, m.link]);

    // the visitor moves the cut and changes the job: the cut stays where it is
    await page.evaluate(async () => { PrintLabPage.player.cut("x", 1.1); PrintLabPage.setScript(PrintLabPage.getScript().replace("LaserPower 60", "LaserPower 55")); document.getElementById("ed-text").dispatchEvent(new Event("input", { bubbles: true })); await PrintLabPage.run({ play: false }); });
    const c = await now(page);
    check("a changed job keeps its card and the cut of the visitor; one click loads the structure again; the link holds the whole job", c.structure === "honeycomb-block" && c.card && !c.again && c.section && c.section.axis === "x" && Math.abs(c.section.at - 1.1) < 1e-6 && /#script=/.test(c.link), [c.structure, c.again, c.section, c.link.slice(-60)]);
    await page.reload(); await page.waitForFunction(() => window.PrintLabPage); await page.evaluate(() => PrintLabPage.ready);
    const r = await now(page);
    check("after a reload the changed job is there, with the card of its structure", r.structure === "honeycomb-block" && r.script === c.script && !!r.card && !r.again, [r.structure, r.again]);
    await page.click("#structure-again"); await page.evaluate(() => PrintLabPage.real.settle());
    const g = await now(page);
    check("\"Load it again\" brings the structure back as it was", g.shared && g.script === BLOCK && g.again && g.section && g.section.axis === "y", [g.again, g.section]);

    // the menu
    await page.click("#structures [data-structure=test-cores]"); await page.evaluate(() => PrintLabPage.real.settle());
    const t = await now(page), where = await page.evaluate(() => ({ focus: document.activeElement.id, top: document.getElementById("picture").getBoundingClientRect().top, height: innerHeight }));
    check("a click in the menu opens the structure with its cut, brings the picture into view and puts the focus on the title", t.structure === "test-cores" && t.title === "Test cores" && t.section.axis === "x" && /more power inside a weaker block/.test(t.card) && !/From this job to the real size/.test(t.card) && where.focus === "lesson-title" && where.top > -40 && where.top < where.height / 2, [t.structure, t.section, where]);
    await page.click("#structure-card");
    check("\"About this structure\" goes to the card", await page.evaluate(() => { const b = document.getElementById("about-structure-h"), y = b.getBoundingClientRect(); return document.activeElement === b && y.top >= 0 && y.bottom < innerHeight; }));

    // a practice piece, then a lesson: not cut, no card
    await page.click("#examples button"); await page.evaluate(() => PrintLabPage.real.settle());
    const p = await now(page);
    check("a practice piece: no card, not cut, the menu stays", p.structure === null && p.card === null && p.section === null && p.about && !p.tools && p.title === "Free play" && p.current.length === 0, [p.structure, p.section, p.title]);
    await page.evaluate(() => PrintLabPage.openStructure("honeycomb-block")); await page.evaluate(() => PrintLabPage.openLesson(1)); await page.evaluate(() => PrintLabPage.real.settle());
    const l = await now(page), b1 = await page.evaluate(() => { const b = document.querySelector("#stage .pl-cutopen"); return b && b.getAttribute("aria-pressed"); });
    check("a lesson: not cut, no card and no menu; the button \"Cut open\" is there", l.lesson !== "free" && l.section === null && l.card === null && l.tools && b1 === "false", [l.lesson, l.section, b1]);
    const o = await page.evaluate(async () => { const P = PrintLabPage, asks = P.lessons.lessons.filter((x) => x.cut); await P.openLesson(asks[0].id); await P.real.settle(); const at = P.player.section, id = asks[0].id; await P.run({ play: false }); const again = P.player.section; await P.openLesson(1); await P.real.settle(); return { ids: asks.map((x) => x.id), cut: asks[0].cut, at, again, id, after: P.player.section }; });
    check("a lesson that asks for a cut (" + o.ids.join() + ") opens cut open there, also after a run; the next lesson is whole again", o.ids.length > 0 && o.at && o.at.axis === o.cut.axis && Math.abs(o.at.at - o.cut.at) < 1e-6 && o.again && o.again.axis === o.cut.axis && o.after === null, o);
    const none = await page.evaluate(async () => ({ v: await PrintLabPage.openStructure("no-such-thing"), lesson: PrintLabPage.state.lesson }));
    check("openStructure of an unknown name does nothing", none.v === null && none.lesson === l.lesson, none);
    // the title line goes: the card goes with it
    await page.evaluate(() => PrintLabPage.openStructure("test-cores"));
    await page.evaluate(() => { PrintLabPage.setScript(PrintLabPage.getScript().split("\n").slice(1).join("\n")); document.getElementById("ed-text").dispatchEvent(new Event("input", { bubbles: true })); });
    const w = await now(page);
    check("without its title line the job is a job of the visitor", w.structure === null && w.card === null && w.title === "Free play", [w.structure, w.title]);
    check("the page: no console errors", errors.length === 0, errors.slice(0, 4));
    await context.close();
  }
  {
    const a = await open("#example=old-name");
    const m = await now(a.page);
    check("#example= knows the old names (DLWGroup.aliases)", m.structure === "test-cores" && m.lesson === "free", m.structure);
    await a.page.evaluate(() => { location.hash = "#example=" + LabLessons.examples[0].id; });
    await a.page.waitForFunction(() => PrintLabPage.getScript() === LabLessons.examples[0].script); await a.page.evaluate(() => PrintLabPage.real.settle());
    const e = await now(a.page);
    check("... and the practice pieces; it opens in the same page", e.structure === null && e.section === null && e.lesson === "free", [e.structure, e.section]);
    await a.page.evaluate(() => { location.hash = "#example=honeycomb-block"; });
    await a.page.waitForFunction(() => PrintLabPage.structure && PrintLabPage.structure.id === "honeycomb-block"); await a.page.evaluate(() => PrintLabPage.real.settle());
    const h = await now(a.page);
    check("... and the structures", h.section && h.section.axis === "y" && h.script === BLOCK, h.section);
    check("links: no console errors", a.errors.length === 0, a.errors.slice(0, 4));
    await a.context.close();
  }
  /* ------------------------------------------------------------------- what an earlier visit left --- */
  const MINE = "% my own job, for a test\nInvertZAxis 1\nLaserPower 50\nScanSpeed 10000\n0 0 0.2\n5 0 0.2\nWrite\n";
  const typed = (page, text) => page.evaluate((t) => { const e = document.getElementById("ed-text"); e.value = t; e.dispatchEvent(new Event("input", { bubbles: true })); }, text);
  const memory = (page) => page.evaluate(() => { const P = PrintLabPage, n = document.getElementById("store-note"), b = document.getElementById("structure-back"), s = document.getElementById("structure-said");
    return { note: n.hidden ? "" : document.getElementById("store-note-text").textContent, done: Object.keys(P.state.done).sort().join(), scripts: Object.assign({}, P.state.scripts), mine: P.state.mine.map((m) => m.text), stored: JSON.parse(localStorage.getItem("dlw-print-lab")), back: !b.hidden && b.getClientRects().length > 0, said: s.hidden ? "" : s.textContent, focus: document.activeElement.id }; });
  {
    // Nine lessons kept their id and ask for something else. A store of the version before holds jobs and marks of them.
    // (OLD: the third practice piece as an earlier page had it, word for word: 293 letters)
    const a = await open("#lesson=line", { store: { v: 3, lesson: "woodpile", scripts: { woodpile: MINE, "wg-block": MINE, line: MINE, free: OLD }, own: { feet: MINE, line: MINE }, given: { "wg-row": true, line: true }, done: { line: true, woodpile: true, feet: true, "wg-channel": true } } });
    const m = await memory(a.page);
    check("a store of version 3: of the nine lessons that ask for something else now, the kept jobs and the marks go; all others stay", m.stored.v === 4 && m.done === "line,wg-channel" && !("woodpile" in m.scripts) && !("wg-block" in m.scripts) && m.scripts.line === MINE && !m.stored.own.feet && m.stored.own.line === MINE && !m.stored.given["wg-row"], [m.done, Object.keys(m.scripts), m.stored.own, m.stored.given]);
    check("... one note says so", /^Nine lessons are new: they build structures that the group really made/.test(m.note) && /your jobs in 3 of them were set back to the new starter, and the marks of 2 that you had passed were taken away/.test(m.note) && /free play opens with a structure of the group\.$/.test(m.note), m.note);
    await a.page.evaluate(() => PrintLabPage.openFree()); await a.page.evaluate(() => PrintLabPage.real.settle());
    const f = await now(a.page);
    check("an example of the page before, word for word, is no job of the visitor: free play opens the honeycomb block", f.structure === "honeycomb-block" && f.script === BLOCK, [f.structure, f.script.slice(0, 60)]);
    await a.page.evaluate(() => PrintLabPage.openLesson("line"));
    await a.page.reload(); await a.page.waitForFunction(() => window.PrintLabPage); await a.page.evaluate(() => PrintLabPage.ready);
    const r = await memory(a.page);
    check("the note stays over a reload and goes when it is closed; the marks do not go twice", r.note === m.note && r.done === m.done, r.note);
    await a.page.click("#store-note-close"); const c = await memory(a.page);
    check("... closed for good", c.note === "" && !c.stored.notice, c.stored.notice);
    await a.context.close();
    const b = await open("#lesson=line", { store: { v: 3, lesson: "line", scripts: { free: OLD.replace("0.1", "0.15") }, own: {}, given: {}, done: { line: true } } }), n = await memory(b.page);
    check("a store of version 3 without any of the nine: nothing is said, and an example that the visitor changed is kept", n.note === "" && n.stored.v === 4 && n.done === "line" && n.scripts.free === OLD.replace("0.1", "0.15"), n);
    check("old stores: no console errors", a.errors.length === 0 && b.errors.length === 0, a.errors.concat(b.errors).slice(0, 4));
    await b.context.close();
  }

  /* ---------------------------------------------------- the visitor's own job is never written over --- */
  {
    const a = await open("#lesson=free", { store: { v: 4, lesson: "free", scripts: { free: MINE }, done: {} } }), page = a.page, settle = () => page.evaluate(() => PrintLabPage.real.settle());
    let m = await memory(page);
    check("free play opens with the visitor's own job; no button to go back to anything yet", m.scripts.free === MINE && !m.back && m.said === "", [m.back, m.said]);
    await page.click("#structures [data-structure=test-cores]"); await settle(); m = await memory(page);
    check("a click in the menu keeps the visitor's own job, says so, and offers the way back", m.mine.join() === MINE && m.back && m.said === "Your own job is kept: Back to my job brings it back." && m.stored.mine.length === 1 && m.stored.mine[0].text === MINE, m);
    await page.click("#structures [data-structure=honeycomb-block]"); await settle(); m = await memory(page);
    check("another structure, unchanged before: nothing more to keep; the way back stays", m.mine.join() === MINE && m.back && m.said === "", [m.mine.length, m.said]);
    await page.click("#structure-back"); await settle(); m = await memory(page);
    let n = await now(page);
    check("\"Back to my job\" brings the own job back, and the structure needs no keeping", n.script === MINE && n.structure === null && m.mine.length === 0 && !m.back && m.focus === "lesson-title", [n.structure, m.mine.length, m.back, m.focus]);
    // a changed structure, typed and not run yet, then a practice piece
    await page.evaluate(() => PrintLabPage.openStructure("test-cores")); await settle();
    const changed = CORES.replace("LaserPower 75", "LaserPower 70"), other = MINE.replace("5 0 0.2", "6 0 0.2");
    await typed(page, changed); await page.click("#examples button"); await settle(); m = await memory(page);
    check("a changed structure is a job of the visitor too, also when it did not run yet", m.mine.length === 2 && m.mine[1] === changed && m.mine[0] === MINE, m.mine.map((t) => t.slice(0, 40)));
    await typed(page, other); await page.click("#structure-back"); await settle(); m = await memory(page); n = await now(page);
    check("back: the newest comes first, and the job that stood there goes to the other end", n.script === changed && n.structure === "test-cores" && m.mine.length === 2 && m.mine[0] === other && m.mine[1] === MINE, m.mine.map((t) => t.slice(0, 40)));
    check("a changed structure: the card says that its text describes the job as it was, and so does the line above the title", await page.evaluate(() => !document.getElementById("about-changed").hidden && /You changed this job\. The text below describes the job as it was\./.test(document.getElementById("about-structure").textContent)) && n.kicker === "Free play: a structure of the group, changed by you", n.kicker);
    await page.click("#structure-again"); await settle(); m = await memory(page); n = await now(page);
    check("\"Load it again\" keeps the changed job too", n.script === CORES && m.mine.length === 3 && m.mine[2] === changed && m.back && n.kicker === "Free play: a structure of the group" && await page.evaluate(() => document.getElementById("about-changed").hidden), [m.mine.length, n.kicker]);
    for (let i = 0; i < 5; i++) { await typed(page, MINE + "% " + i + "\n"); await page.evaluate(() => PrintLabPage.openStructure("honeycomb-block")); }
    await settle(); m = await memory(page);
    check("five jobs are kept, the last ones", m.mine.length === 5 && m.mine[4] === MINE + "% 4\n" && m.mine[0] === MINE + "% 0\n", m.mine.map((t) => t.slice(-6)));
    // typed in free play, then away over the numbers of the lessons before it ran
    await typed(page, other); await page.click("#steps button[data-lesson=line]"); await settle();
    await page.click("#steps button[data-lesson=free]"); await settle(); n = await now(page);
    check("what was typed and did not run yet is there again after a look at a lesson", n.script === other && n.lesson === "free", n.script.slice(0, 60));
    // a reload, and a store that a browser refuses
    await page.reload(); await page.waitForFunction(() => window.PrintLabPage); await page.evaluate(() => PrintLabPage.ready); m = await memory(page);
    check("the kept jobs are there after a reload", m.mine.length === 5 && m.back, m.mine.length);
    const tight = await page.evaluate(() => { const set = Storage.prototype.setItem; let n = 0; Storage.prototype.setItem = function (k, v) { if (k === "dlw-print-lab" && JSON.parse(v).mine && JSON.parse(v).mine.length > 2) { n++; throw new Error("full"); } return set.call(this, k, v); };
      PrintLabPage.openStructure("test-cores"); return PrintLabPage.real.settle().then(() => { Storage.prototype.setItem = set; const s = JSON.parse(localStorage.getItem("dlw-print-lab")); return { n, mine: s.mine && s.mine.length, free: s.scripts.free.length, here: PrintLabPage.state.mine.length }; }); });
    check("a browser that keeps less: the oldest kept jobs give way first, the job of the page is stored", tight.n > 0 && tight.mine === 2 && tight.free === CORES.length && tight.here === 5, tight);
    check("own jobs: no console errors", a.errors.length === 0, a.errors.slice(0, 4));
    await a.context.close();
  }
  {
    // the address of a structure and a reload of it
    const a = await open("#example=test-cores"), page = a.page, settle = () => page.evaluate(() => PrintLabPage.real.settle()), changed = CORES.replace("LaserPower 75", "LaserPower 70");
    const reload = async () => { await page.reload(); await page.waitForFunction(() => window.PrintLabPage); await page.evaluate(() => PrintLabPage.ready); await settle(); return now(page); };
    await typed(page, changed); await page.waitForFunction((t) => PrintLabPage.study && PrintLabPage.study.script === t && PrintLabPage.study.done, changed);
    let n = await reload();
    check("a reload of #example=: the changed job of the visitor is there, not the structure as it was", n.script === changed && n.structure === "test-cores" && !n.again, [n.structure, n.again]);
    await page.click("#structure-again"); await settle(); n = await now(page);
    check("... one click loads the structure again", n.script === CORES && n.again);
    await typed(page, changed); await page.evaluate(() => PrintLabPage.run({ play: false })); await page.evaluate(() => { location.hash = "#lesson=line"; }); await page.waitForFunction(() => PrintLabPage.state.lesson === "line");
    await page.evaluate(() => { location.hash = "#example=test-cores"; }); await page.waitForFunction(() => PrintLabPage.state.lesson === "free"); await settle(); n = await now(page); const m = await memory(page);
    check("the same link followed anew opens the structure as it is written, and keeps the changed job", n.script === CORES && m.mine[m.mine.length - 1] === changed && m.back, [n.structure, m.mine.length]);
    // a link with a cut of its own
    await page.evaluate(() => { location.hash = "#example=test-cores&cut=z,0.5"; }); await page.waitForFunction(() => PrintLabPage.player.section && PrintLabPage.player.section.axis === "z"); await settle(); n = await now(page);
    check("&cut=z,0.5 in a link cuts the picture there, also where the structure has a cut of its own", n.section.axis === "z" && Math.abs(n.section.at - 0.5) < 1e-6 && n.structure === "test-cores", n.section);
    const link = await page.evaluate((t) => PrintLab.link("", { script: t }), MINE.replace("5 0 0.2\n", "5 0 0.2\n5 1 0.2\n"));
    await page.evaluate((h) => { location.hash = h.slice(h.indexOf("#")) + "&cut=x"; }, link); await page.waitForFunction(() => /5 1 0\.2/.test(PrintLabPage.getScript())); await settle(); n = await now(page);
    check("a script in the link with &cut=x: finished, cut open along x at the place that the picture chooses", n.section && n.section.axis === "x" && n.mode === "developed" && n.structure === null && !n.playing, [n.section, n.mode]);
    const held = (await memory(page)).mine.length;
    await page.evaluate((h) => { location.hash = h.slice(h.indexOf("#")).replace("5%201", "4%201") + "&cut=q,1"; }, link); await page.waitForFunction(() => /4 1 0\.2/.test(PrintLabPage.getScript())); await settle(); n = await now(page);
    { const k = await memory(page); check("the job that a link brought is no job of the visitor until they change it: the next link just takes its place", k.mine.length === held && k.said === "", [k.mine.length, held, k.said]); }
    check("a cut that is no cut is left out", n.section === null || n.section.axis !== "q", n.section);
    check("links with a cut: no console errors", a.errors.length === 0, a.errors.slice(0, 4));
    await a.context.close();
  }
  {
    // a visit that follows the link sees the picture; the page says where the structures are
    const a = await open("#example=honeycomb-block", { height: 700 }), page = a.page; await page.evaluate(() => PrintLabPage.real.settle());
    const w = await page.evaluate(() => { const r = document.getElementById("picture").getBoundingClientRect(), f = document.querySelector("#steps button.free"), l = document.getElementById("lead-structures"); return { top: r.top, y: scrollY, focus: document.activeElement === document.body, free: f.getAttribute("aria-label"), shown: f.innerText, lead: l && l.getAttribute("href"), tags: PrintLabPage.player.tags.map((t) => [t.visible, t.node.textContent]), scroll: Array.from(document.querySelectorAll("#unsupported-list,.lab-scroll:not(.lab-whole)")).map((n) => n.tabIndex) }; });
    check("a link to a structure leads to the picture, and leaves the focus at the start of the page", w.y > 0 && w.top > 40 && w.top < 200 && w.focus, w);
    check("the way to the structures has their name: the button beside the lessons and the first paragraph", w.free === "Structures of the group and free play" && /Structures/.test(w.shown) && w.lead === "#example=honeycomb-block", w);
    check("lists that scroll can be reached with the keyboard", w.scroll.length >= 3 && w.scroll.every((t) => t === 0), w.scroll);
    check("the words that a structure puts into its picture are there (one that has no place is left out) ...", w.tags.length === 1 && w.tags[0][0] === true && w.tags[0][1] === "the hole of the test", w.tags);
    const hint = await page.evaluate(() => { const p = PrintLabPage.player, v = p.view.getBoundingClientRect(), h = p.hudHint.getBoundingClientRect(), z = p.zoomButtons[0].getBoundingClientRect(), k = document.querySelector("#picture .cutface").getBoundingClientRect(); return { words: p.hudHint.textContent, right: h.right <= z.left, top: h.top - v.top, bottom: h.bottom - v.top, clear: h.left >= k.right || h.bottom <= k.top, plate: getComputedStyle(p.hudHint).backgroundColor }; });
    check("the hint on turning and zooming stands beside the zoom buttons, in the upper strip of the picture, on a plate of its own", /drag to turn/.test(hint.words) && hint.right && hint.top >= 0 && hint.bottom < 64 && hint.clear && /rgba\(10, 13, 26, 0\.74\)/.test(hint.plate), hint);
    const heads = await page.evaluate(() => Array.from(document.querySelectorAll("#about-structure th")).map((n) => n.textContent.trim()));
    check("the card says that these are finished sizes, and every column has a name", heads.length > 4 && heads.every((t) => t) && await page.evaluate(() => /These values lead to the finished sizes of the real sample\./.test(document.getElementById("about-structure").textContent) && /These are the finished sizes, for a test/.test(document.getElementById("about-structure").textContent)), heads);
    const file = await page.evaluate(() => { const s = PrintLabPage.study; return GWLExport.print({ result: s.result, job: s.job, report: PrintSim.inspect(s.job, s.dev), objective: s.objective, resist: s.resist, script: s.script, files: {}, name: "x", finished: PrintLabPage.structure.finished }, {}).text; });
    check("... and so does the head of the print file", /^% .*These are the finished sizes, for a test/m.test(file), file.slice(0, 200));
    await page.click("#structure-card");
    const h = await page.evaluate(() => { const b = document.getElementById("about-structure-h").getBoundingClientRect(), t = document.querySelector("header.site").getBoundingClientRect(); return [b.top, t.bottom]; });
    check("the heading of the card stands clear of the bar of the site", h[0] >= h[1], h);
    await page.click("#structures-up");
    check("\"Back to the picture\" beside the menu goes there", await page.evaluate(() => { const r = document.getElementById("picture").getBoundingClientRect(); return r.top > 0 && r.top < innerHeight / 3 && document.activeElement.id === "lesson-title"; }));
    // the visitor takes hold of the picture
    const box = await page.locator("#picture canvas").first().boundingBox(); await page.mouse.move(box.x + 200, box.y + 300); await page.mouse.down(); await page.mouse.move(box.x + 240, box.y + 300, { steps: 3 }); await page.mouse.up();
    await page.waitForFunction(() => PrintLabPage.player.tags.every((t) => !t.visible)); check("... until the visitor takes hold of the picture", true);
    // the plane of the cut gets as fine as the visitor needs it: finer when they come nearer
    await page.waitForFunction(() => PrintLabPage.player.resting && PrintLabPage.player.cutFine); const far = await page.evaluate(() => PrintLabPage.player.cutFine.cell);
    await page.evaluate(() => PrintLabPage.player.stage.zoomBy(4)); await page.waitForFunction((f) => PrintLabPage.player.cutFine && PrintLabPage.player.cutFine.cell < 0.8 * f, far, { timeout: 30000 }).catch(() => {});
    const close = await page.evaluate(() => PrintLabPage.player.cutFine.cell);
    check("the plane of the cut is worked out finer when the visitor comes nearer (" + far.toFixed(3) + " µm, then " + close.toFixed(3) + " µm)", far > 0 && far <= 0.035 + 1e-9 && close < 0.8 * far, [far, close]);
    // contrast of the red button, as it is drawn
    const red = await page.evaluate(() => { const f = (c) => { const v = c.match(/[\d.]+/g).slice(0, 3).map((x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); }); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; }, s = getComputedStyle(document.querySelector("main.lab button.primary")); const a = f(s.color), b = f(s.backgroundColor); return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05); });
    check("the words on the red button have a contrast of 4.5 to 1 or more (" + red.toFixed(2) + ")", red >= 4.5);
    check("the visit by a link: no console errors", a.errors.length === 0, a.errors.slice(0, 4));
    await a.context.close();
  }
  {
    // one column: the picture of a structure comes before its job, and a lesson keeps the order it had
    const a = await open("#example=honeycomb-block", { width: 390, height: 844, context: { hasTouch: true } }), page = a.page; await page.evaluate(() => PrintLabPage.real.settle());
    const order = () => page.evaluate(() => { const y = (s) => document.querySelector(s).getBoundingClientRect().top + scrollY; return { parent: document.getElementById("picture").parentNode.id, picture: y("#picture"), title: y("#lesson-title"), editor: y(".ed"), top: document.getElementById("picture").getBoundingClientRect().top, head: document.querySelector("header.site").getBoundingClientRect().bottom, titleTop: document.getElementById("lesson-title").getBoundingClientRect().top, kicker: document.getElementById("lesson-kicker").getBoundingClientRect().top }; });
    const s = await order();
    check("390 px: the picture of a structure stands between its title and its job, and on the first screen", s.parent === "picture-first" && s.title < s.picture && s.picture < s.editor && s.top < 500, s);
    check("390 px: the line above the title is clear of the bar of the site", s.kicker >= s.head, s);
    const k = await page.evaluate(() => { const v = PrintLabPage.player.view.getBoundingClientRect(), k = document.querySelector("#picture .cutface").getBoundingClientRect(), z = PrintLabPage.player.zoomButtons[0].getBoundingClientRect(), h = PrintLabPage.player.hudHint.getBoundingClientRect(); return { inside: k.right <= v.right && k.left >= v.left, clear: k.right <= z.left || k.bottom <= z.top || k.top >= z.bottom, hint: h.height, words: document.querySelector("#picture .cutface").innerText }; });
    check("390 px: the key of the cut face lies in the picture and not under the zoom buttons", k.inside && k.clear && /^net dose 1×/.test(k.words.replace(/\s+/g, " ")), k);
    await typed(page, BLOCK.split("\n").slice(1).join("\n")); await page.waitForFunction(() => PrintLabPage.structure === null);
    check("... while the visitor types nothing moves", (await order()).parent === "picture-first");
    await page.evaluate(() => PrintLabPage.openLesson("line")); await page.evaluate(() => PrintLabPage.real.settle()); const l = await order();
    check("390 px: a lesson has its picture after the editor, as before", l.parent === "picture-near" && l.editor < l.picture, l);
    check("390 px: no console errors", a.errors.length === 0, a.errors.slice(0, 4));
    await a.context.close();
  }

  /* ------------------------------------------- the address, own jobs that travel, and what the page promises about them --- */
  const settled = (page) => page.evaluate(() => PrintLabPage.real.settle());
  const arrive = async (page, hash) => { // the same browser opens the page once more: with this address, or (none given) by a reload
    if (hash === undefined) await page.reload(); else { await page.goto(URL_OF("assets/lab/lab.css")); await page.goto(URL_OF("lab/index.html") + hash); }
    await page.waitForFunction(() => window.PrintLabPage); await page.evaluate(() => PrintLabPage.ready); await settled(page);
    return Object.assign(await now(page), await memory(page), { hash: await page.evaluate(() => location.hash) });
  };
  const at = (page) => page.evaluate(() => { const r = document.getElementById("picture").getBoundingClientRect(), t = document.getElementById("lesson-title").getBoundingClientRect(), h = document.querySelector("header.site").getBoundingClientRect(); return { top: r.top, bottom: r.bottom, title: t.top, head: h.bottom, y: scrollY, high: innerHeight, focus: document.activeElement.id }; });
  {
    // an own job whose link was copied, and then opened from that address: it is still the visitor's own
    const a = await open("#lesson=free", { store: { v: 4, lesson: "free", scripts: { free: MINE }, done: {} } }), page = a.page; await settled(page);
    await page.click("#copy-link"); const sent = await page.evaluate(() => location.hash);
    let m = await arrive(page);
    check("\"Copy link\" and a reload: the job of the address is the visitor's own", /^#script=/.test(sent) && m.hash === sent && m.script === MINE && !m.stored.linked, [sent.slice(0, 20), m.stored.linked]);
    m = await arrive(page, "");
    await page.click("#structures [data-structure=test-cores]"); await settled(page); m = await memory(page);
    check("... so a structure that takes its place at a later visit keeps it", m.mine.join() === MINE && m.back && /^Your own job is kept/.test(m.said), [m.mine.length, m.back, m.said]);
    m = await arrive(page, sent);
    check("... also when the job waited behind \"Back to my job\" as its link was opened", m.script === MINE && !m.stored.linked, m.stored.linked);
    // a job that somebody else sent is not
    const theirs = await page.evaluate((t) => { const h = PrintLab.link("", { script: t }); return h.slice(h.indexOf("#")); }, MINE.replace("5 0 0.2\n", "7 0 0.2\n"));
    m = await arrive(page, theirs); check("the job of somebody else's link is marked as such", /7 0 0\.2/.test(m.script) && !!m.stored.linked, m.stored.linked);
    check("an own job that travels: no console errors", a.errors.length === 0, a.errors.slice(0, 4));
    await a.context.close();
  }
  {
    // the address follows what is open
    const a = await open("#example=honeycomb-block"), page = a.page, hash = () => page.evaluate(() => location.hash); await settled(page);
    check("the address that opened the page stays as it is", await hash() === "#example=honeycomb-block", await hash());
    const long = await page.evaluate(() => history.length);
    await page.click("#structures [data-structure=test-cores]"); await settled(page);
    check("a structure from the menu: the address names it", await hash() === "#example=test-cores", await hash());
    let m = await arrive(page); check("... and a reload shows it", m.structure === "test-cores" && m.script === CORES, m.structure);
    await page.click("#steps button[data-lesson=line]"); await settled(page);
    check("a lesson: the address names it", await hash() === "#lesson=line", await hash());
    m = await arrive(page); check("... and a reload shows it", m.lesson === "line", m.lesson);
    const piece = await page.evaluate(() => { const x = LabLessons.examples[1]; PrintLabPage.openFree(); document.querySelectorAll("#examples button")[1].click(); return x.id; }); await settled(page);
    check("a practice piece: the address names it", await hash() === "#example=" + piece, [await hash(), piece]);
    await page.evaluate(() => PrintLabPage.openStructure("honeycomb-block")); await settled(page);
    await typed(page, MINE); const h1 = await hash();
    await page.waitForFunction((t) => PrintLabPage.study && PrintLabPage.study.script === t && PrintLabPage.study.done, MINE);
    m = await arrive(page);
    check("an own job typed over a structure: the address stops naming the structure, and a reload shows the own job", /^#lesson=free/.test(h1) && m.script === MINE && m.structure === null, [h1, m.structure, m.script.slice(0, 40)]);
    check("... none of these steps fills the way back of the browser", await page.evaluate(() => history.length) <= long + 1, long);
    // the way back from a place inside the page leaves the job alone
    await page.evaluate(() => { location.hash = "#structures-h"; }); await page.waitForTimeout(200); await page.goBack(); await page.waitForTimeout(400); m = Object.assign(await now(page), await memory(page));
    check("the way back from a place inside the page leaves the job alone", m.script === MINE && m.lesson === "free", [m.lesson, m.script.slice(0, 40)]);
    check("the address: no console errors", a.errors.length === 0, a.errors.slice(0, 4));
    await a.context.close();
    // a start without an address keeps it clean
    const b = await open("", { store: { v: 4, lesson: "free", scripts: { free: MINE }, done: {} } }); await settled(b.page);
    check("a start without an address: it stays without one until something is opened", await b.page.evaluate(() => location.hash) === "" && (await now(b.page)).script === MINE);
    await b.context.close();
    // the machine that a link named comes along when its job was changed
    const oil = "% a job for another objective, for a test\nLaserPower 50\nScanSpeed 10000\n0 0 0.2\n5 0 0.2\nWrite\n";
    const c = await open("#gwl=" + encodeURIComponent(oil) + "&objective=25x&resist=ip-s"); await settled(c.page);
    const was = await now(c.page); await typed(c.page, oil.replace("5 0 0.2", "6 0 0.2")); await c.page.waitForFunction(() => PrintLabPage.study && PrintLabPage.study.done && /6 0 0\.2/.test(PrintLabPage.study.script));
    const r = await arrive(c.page);
    check("a changed job of a link keeps the machine of the link over a reload", was.objective === "25x" && r.hash === "#lesson=free&objective=25x&resist=ip-s" && r.objective === "25x" && /6 0 0\.2/.test(r.script), [was.objective, r.hash, r.objective]);
    await c.context.close();
  }
  {
    // a changed structure that somebody sent: the visitor changed nothing
    const changed = CORES.replace("LaserPower 75", "LaserPower 70"), a = await open("#gwl=" + encodeURIComponent(changed)), page = a.page; await settled(page);
    const words = () => page.evaluate(() => [document.getElementById("lesson-kicker").textContent, document.getElementById("about-changed").hidden, document.getElementById("about-changed").textContent]);
    const w = await words(); await typed(page, changed.replace("LaserPower 70", "LaserPower 71")); const v = await words();
    check("a changed structure that a link brought: \"changed\", not \"changed by you\" ...", w[0] === "Free play: a structure of the group, changed" && !w[1] && /^The link brought a changed job\. The text below describes the job as it was\.$/.test(w[2]), w);
    check("... until the visitor types", v[0] === "Free play: a structure of the group, changed by you" && /^You changed this job\./.test(v[2]), v);
    check("a sent structure: no console errors", a.errors.length === 0, a.errors.slice(0, 4));
    await a.context.close();
  }
  {
    // what the print file says about finished sizes
    const a = await open("#example=honeycomb-block"), page = a.page; await settled(page);
    const head = async () => { await settled(page); await page.evaluate(() => { window.madeBefore = PrintLabPage.real.made; document.querySelector("#real-print [data-make=print][data-do=save]").click(); });
      await page.waitForFunction(() => PrintLabPage.real.made !== window.madeBefore);
      return page.evaluate(() => { const f = PrintLabPage.real.made; return !f.ok ? "no file: " + f.why : f.text.split(/\r?\n/).filter((l) => /^%/.test(l)).map((l) => l.replace(/^%\s*/, "")).join(" "); }); };
    const plain = await head();
    await typed(page, BLOCK.replace("-1.2 to 1.2", "-1.4 to 1.4")); await page.waitForFunction(() => PrintLabPage.study && PrintLabPage.study.done && /-1\.4 to 1\.4/.test(PrintLabPage.study.script)); const own = await head();
    check("the print file of an unchanged structure says that its sizes are finished sizes", /These are the finished sizes, for a test/.test(plain), plain.slice(0, 300));
    check("... of a changed one it does not say so: it tells where the job began, and asks to check", !/These are the finished sizes/.test(own) && /The job that this one began from has finished sizes, and it was changed since\./.test(own) && /Check whether the numbers of this job are finished sizes or already larger ones\./.test(own), own.slice(0, 500));
    const lesson = await page.evaluate(() => { const l = LabLessons.lessons.find((x) => x.id === "wg-channel"); PrintLabPage.openLesson(l.id); return { solution: l.solution, finished: l.finished }; });
    const starter = await head(); await page.evaluate((t) => { PrintLabPage.setScript(t); return PrintLabPage.run({ play: false }); }, lesson.solution); const solved = await head();
    check("the same holds in a lesson: its solution has finished sizes, another job is asked to check", solved.includes(lesson.finished.slice(0, 60)) && !starter.includes(lesson.finished.slice(0, 60)) && /The sizes that the lesson asks for are finished sizes\. .*Check whether/.test(starter), [starter.slice(0, 400), solved.slice(0, 400)]);
    check("finished sizes: no console errors", a.errors.length === 0, a.errors.slice(0, 4));
    await a.context.close();
  }
  for (const [width, height] of [[1280, 860], [390, 800]]) {
    // a practice piece leads to its title, as a structure does (and to the picture where that stands beside it); the keyboard never stands under the bar of the site
    const a = await open("#lesson=free", { width, height, context: { hasTouch: width < 500 } }), page = a.page; await settled(page);
    await page.focus("#examples button"); await page.keyboard.press("Enter"); await page.waitForTimeout(300); const p = await at(page); await settled(page);
    check(width + " px: a practice piece opened with the keyboard: the focus is on the title, clear of the bar" + (width > 500 ? ", and the picture beside it" : ", at the top of the screen"), p.focus === "lesson-title" && p.title >= p.head && p.title < p.high && (width > 500 ? p.top >= p.head && p.top < p.high / 3 : p.title < p.high / 2), p);
    const under = [];
    const covered = () => page.evaluate(() => { const e = document.activeElement, r = e.getBoundingClientRect(), h = document.querySelector("header.site"), b = getComputedStyle(h).position === "static" ? 0 : h.getBoundingClientRect().bottom; return e !== document.body && !h.contains(e) && r.height && r.top < b - 1 ? [e.id || e.dataset.structure || e.className || e.tagName, Math.round(r.top)] : null; });
    await page.evaluate(() => { const l = document.querySelectorAll("#examples button"); l[l.length - 1].focus(); });
    for (let i = 0; i < 14; i++) { await page.keyboard.press("Shift+Tab"); await page.waitForTimeout(30); const c = await covered(); if (c) under.push(c); }
    check(width + " px: going back through the menu with Shift+Tab, no button stands under the bar of the site", under.length === 0, under);
    // the own job that made room: the sentence and its button are seen at once
    await typed(page, MINE); await page.click("#structures [data-structure=test-cores]"); await page.waitForTimeout(300);
    const s = await page.evaluate(() => { const b = document.getElementById("structure-back").getBoundingClientRect(), t = document.getElementById("structure-said").getBoundingClientRect(), p = document.getElementById("picture").getBoundingClientRect(); return { back: [b.top, b.bottom], said: [t.top, t.bottom], picture: p.top, high: innerHeight, on: document.getElementById("structure-back").closest("#structure-kept") !== null }; });
    if (width < 500) check("390 px: \"Your own job is kept\" and the way back stand between the title and the picture, on the screen", s.on && s.said[0] > 0 && s.back[1] < s.picture && s.back[1] < s.high, s);
    else check("1280 px: the sentence stands with the other buttons of the structure", !s.on && s.back[1] > 0, s);
    await settled(page); await page.click("#structures [data-structure=honeycomb-block]"); await settled(page);
    const k = await page.evaluate(() => ({ line: document.getElementById("structure-kept").hidden, tools: document.getElementById("structure-back").closest("#structure-tools") !== null, back: document.getElementById("structure-back").hidden, said: document.getElementById("structure-said").hidden }));
    check(width + " px: later the button stands with the others, and the line above the picture is gone", k.line && k.tools && !k.back && k.said, k);
    check(width + " px: no console errors here", a.errors.length === 0, a.errors.slice(0, 4));
    await a.context.close();
  }
  {
    // a job in the link with a cut of its own: the visitor sees the cut
    const h = "#gwl=" + encodeURIComponent(MINE), a = await open(h + "&cut=x,0.5", { width: 390, height: 800 }), page = a.page; await settled(page); const c = await at(page);
    const m = await arrive(page, h), w = await at(page);
    check("390 px: a job in a link that names a cut leads to its picture; without a cut the page opens at its top", c.y > 0 && c.top > 0 && c.top < c.high / 2 && w.y === 0 && m.structure === null, [c, w]);
    check("a job with a cut: no console errors", a.errors.length === 0, a.errors.slice(0, 4));
    await a.context.close();
  }
  const OLDCURVES = "% Lesson 8: a ring from a loop\nInvertZAxis 1       % dip-in\nGalvoScanMode\nContinuousMode\nPowerScaling 1.0\nFindInterfaceAt 0   % glass: z = 0\nLaserPower 50\nScanSpeed 10000\nvar $pi = 3.14159265\nvar $r = 1.5        % radius, µm\nvar $n = 8          % points per turn\nvar $a = 0\nvar $x = 0\nvar $y = 0\nvar $z = 0.1\nvar $i = 0\n\nfor $i = 0 to $n\n  set $a = 2 * $pi * $i / $n\n  set $x = $r * cos($a)\n  set $y = $r * sin($a)\n  $x $y $z\nend\nWrite\n";
  for (const how of ["denied", "full"]) {
    // a browser that keeps nothing, or not enough: the page does not promise what it cannot hold
    const a = await open("#lesson=free", { store: { v: 4, lesson: "free", scripts: { free: MINE }, done: {} } }), page = a.page; await settled(page);
    await page.evaluate((how) => { const set = Storage.prototype.setItem; Storage.prototype.setItem = function (k, v) { if (k === "dlw-print-lab" && (how === "denied" || JSON.parse(v).mine)) throw new Error("no room"); return set.call(this, k, v); }; }, how);
    await page.click("#structures [data-structure=test-cores]"); await settled(page); const m = await memory(page);
    check("a store that is " + how + ": the page says that the own job is kept only until it is closed, and what to do", m.back && m.said === "Your own job is kept only until you close or reload this page: this browser did not store it. To keep it, press Back to my job, then Copy link or Save my script.", m.said);
    await page.click("#structure-back"); await settled(page); check("... until then the way back works", (await now(page)).script === MINE);
    check("a store that is " + how + ": no console errors", a.errors.length === 0, a.errors.slice(0, 4));
    await a.context.close();
  }
  {
    // the jobs of the lessons that were renewed: offered as a file, and only what the visitor wrote is counted
    // (OLDCURVES: the starter that lesson "curves" had then, word for word: OLD_STARTERS in lab.js)
    const starter = "% mine for the rods\n" + MINE, a = await open("#lesson=line", { store: { v: 3, lesson: "line", scripts: { woodpile: starter, curves: OLDCURVES, line: MINE }, own: { "wg-row": MINE }, given: { "wg-bend": true }, done: { line: true } } }), page = a.page;
    const m = await memory(page), line = await page.evaluate(() => ({ hidden: document.getElementById("store-note-old").hidden, text: document.getElementById("store-note-old").textContent }));
    check("the note counts only the jobs that the visitor wrote, not a starter of before that was only looked at", /your jobs in 2 of them were set back/.test(m.note) && m.stored.old.map((q) => q.id).join() === "woodpile,wg-row", [m.note, m.stored.old]);
    check("... and offers them until it is closed", !line.hidden && /^Your old jobs are here until you close this note\./.test(line.text), line);
    const [file] = await Promise.all([page.waitForEvent("download"), page.click("#store-note-save")]), text = fs.readFileSync(await file.path(), "utf8");
    check("... as one text file, each job under the name of its lesson", file.suggestedFilename() === "my-old-lesson-jobs.txt" && text.includes(starter.trim()) && text.includes(MINE.trim()) && (text.match(/^% =+ Your old job for .*lesson \d+: /gm) || []).length === 2 && !text.includes(OLDCURVES.trim()), text.slice(0, 300));
    const r = await arrive(page); check("... also after a reload", r.stored.old.length === 2 && r.note === m.note, r.stored.old);
    await page.click("#store-note-close"); const c = await memory(page); check("... closed: the old jobs are gone from the store", !c.stored.old && c.note === "", c.stored.old);
    check("the jobs of before: no console errors", a.errors.length === 0, a.errors.slice(0, 4));
    await a.context.close();
    const b = await open("#lesson=line", { store: { v: 3, lesson: "curves", scripts: { curves: OLDCURVES }, own: {}, given: {}, done: {} } }), n = await memory(b.page);
    check("a store with nothing but an untouched starter of before: nothing is said", n.note === "" && !n.stored.old && !("curves" in n.scripts), [n.note, n.stored.old]);
    await b.context.close();
  }

  /* --------------------------------------------------------------------------- the small pictures --- */
  {
    const a = await open("#lesson=line", { real: true }), page = a.page, dir = path.join(ROOT, "assets", "lab", "pictures");
    const p = await page.evaluate(() => ({ list: window.LabPictures, keys: DLWGroup.list.map((x) => [x.id, PrintLabPage.pictureKey(x)]) }));
    const old = p.keys.filter((k) => p.list[k[0]] !== k[1]).map((k) => k[0]), sizes = p.keys.map((k) => { try { return fs.statSync(path.join(dir, k[0] + ".webp")).size; } catch (e) { return 0; } }), total = sizes.reduce((x, y) => x + y, 0);
    check("every structure has a small picture, made from its job, cut and view as they are now (else: node tools/lab/make-pictures.js)", old.length === 0 && Object.keys(p.list).length === p.keys.length, old);
    check("... and none is large: " + Math.round(total / 1024) + " kB for " + sizes.length, sizes.every((n) => n > 2000 && n < 45000) && total < 600000, sizes);
    await page.evaluate(() => { window.stills = []; const t = () => { const s = document.getElementById("stage-still"); if (s) { const m = s.querySelector("img"), v = document.querySelector("#picture .pl-view, #stage").getBoundingClientRect(), r = s.getBoundingClientRect(); window.stills.push([m.getAttribute("src"), s.classList.contains("gone"), PrintLabPage.player && PrintLabPage.player.standing, Math.abs(r.top - v.top) < 3 && Math.abs(r.width - v.width) < 3, getComputedStyle(s).pointerEvents]); } window.raf = requestAnimationFrame(t); }; t(); PrintLabPage.openStructure("y-splitter"); });
    await page.evaluate(() => PrintLabPage.real.settle()); await page.waitForFunction(() => window.stills.length && !document.getElementById("stage-still"), null, { timeout: 40000 }).catch(() => {});
    const s = await page.evaluate(() => { cancelAnimationFrame(window.raf); return window.stills; });
    check("while a structure is worked out its still picture stands over the stage, lets clicks through, and goes when the real one is there", s.length > 0 && /pictures\/y-splitter\.webp$/.test(s[0][0]) && s[0][3] && s[0][4] === "none" && s.filter((q) => q[1]).every((q) => q[2] === true), [s[0], s[s.length - 1], s.length]);
    { const n = await now(page); check("a structure that is opened from a lesson, and asked for its result at once, ends in the Developed view all the same", n.mode === "developed" && n.structure === "y-splitter" && !n.playing, [n.mode, n.structure]); }
    const cards = await page.evaluate(() => Array.from(document.querySelectorAll("#structures button")).map((b) => { const m = b.querySelector("img"); return !!m && m.getAttribute("alt") === "" && m.loading === "lazy"; }));
    check("the menu shows them, without words of their own, loaded when they come into view", cards.length === p.keys.length && cards.every(Boolean), cards);
    await typed(page, (await now(page)).script + "% changed\n"); await page.evaluate(() => PrintLabPage.run({ play: false }));
    check("a changed job gets no still picture", await page.evaluate(() => { PrintLabPage.openFree(); return !document.getElementById("stage-still"); }));
    await page.evaluate(() => PrintLabPage.real.settle());
    check("small pictures: no console errors", a.errors.length === 0, a.errors.slice(0, 4));
    await a.context.close();
  }

  for (const how of ["empty", "gone"]) {
    const a = await open("#lesson=free", { [how]: true }), m = await now(a.page);
    const box = await a.page.evaluate(() => ({ hidden: document.getElementById("structures-box").hidden, pieces: document.querySelectorAll("#examples button").length, first: LabLessons.examples[0].script === PrintLabPage.getScript() }));
    check(how === "empty" ? "with empty lists the page works: free play opens the first practice piece, and the menu holds the practice pieces only" : "without the list files too", m.lesson === "free" && box.hidden && box.pieces > 0 && box.first && m.study && m.card === null && m.tools, [m.structure, box, m.tools]);
    await a.context.close();
  }
  {
    const a = await open("#example=honeycomb-block", { width: 360, height: 740 });
    const w = await a.page.evaluate(() => {
      const wide = document.documentElement.scrollWidth, st = document.getElementById("stage").getBoundingClientRect(), off = [];
      document.querySelectorAll("#stage .controls button, #stage .controls input, #structures button, #structure-tools button, #about-structure table").forEach((n) => { const r = n.getBoundingClientRect(); if (r.width && (r.left < -0.5 || r.right > innerWidth + 0.5)) off.push(n.className + " " + n.textContent.slice(0, 20) + " " + Math.round(r.right)); });
      const b = document.querySelector("#stage .pl-cutopen").getBoundingClientRect(), s = PrintLabPage.player.cutSlider.getBoundingClientRect();
      return { wide, off, button: [b.width, b.height], slider: [s.width, s.height], stage: st.width };
    });
    check("360 px: nothing is wider than the page, the button is 32 px high or more, the slider at least 120 px long", w.wide <= 360 && w.off.length === 0 && w.button[1] >= 32 && w.slider[0] >= 120, w);
    check("360 px: no console errors", a.errors.length === 0, a.errors.slice(0, 4));
    await a.context.close();
  }

  await browser.close();
  console.log("\n" + passed + " passed, " + failed + " failed");
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
