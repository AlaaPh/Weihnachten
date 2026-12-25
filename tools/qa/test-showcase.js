// node tools/qa/test-showcase.js [--quick]   (run from anywhere; needs playwright)
// Tests of showcase/index.html from file://.
//
//  1. the data: every entry of assets/showcase-data.js names a paper of data/papers.json and a
//     structure of data/facts.json; every script runs in GWL.run without errors and PrintSim.plan
//     reports no error-level finding; every structure of the data is either a model or has a
//     reason why it is none;
//  2. the page: every "stated" value and quote on a card equals the entry in data/facts.json (by
//     paper id, structure and dimension), every setup value and quote too; the link to the print
//     lab carries the script; filters and the address round-trip; the search folds accents;
//  3. the frame: no console errors at 1280 and 390 px in both themes and without WebGL; at most
//     one live WebGL context; keyboard, focus, reduced motion, text alternatives;
//  4. unless --quick: node tools/qa/pages.js and python3 tools/check.py showcase.
//
// The expected values are read here from data/facts.json and data/papers.json by code that
// shares nothing with assets/showcase.js. Final line: "N passed, 0 failed".
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const ROOT = path.resolve(__dirname, '..', '..') + '/';
const URL_ = 'file://' + ROOT + 'showcase/index.html';
const QUICK = process.argv.includes('--quick');
const FACTS = JSON.parse(fs.readFileSync(ROOT + 'data/facts.json', 'utf8')).papers;
const PAPERS = JSON.parse(fs.readFileSync(ROOT + 'data/papers.json', 'utf8')).papers;
const F = new Map(FACTS.map(p => [p.id, p])), L = new Map(PAPERS.map(p => [p.id, p]));
const GWL = require(ROOT + 'assets/lab/gwl.js');
const Sim = require(ROOT + 'assets/lab/sim.js');
const SHOW = require(ROOT + 'assets/showcase-data.js');

let fails = 0, passes = 0;
function ok(cond, name, extra) {
  if (cond) { passes++; return; }
  fails++;
  console.log('FAIL  ' + name + (extra !== undefined ? '   -> ' + (typeof extra === 'string' ? extra : JSON.stringify(extra)) : ''));
}
function eq(a, b, name) { ok(JSON.stringify(a) === JSON.stringify(b), name, 'got ' + JSON.stringify(a) + ', expected ' + JSON.stringify(b)); }
const noAccent = s => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const groupsOf = p => p.group === 'both' ? ['rptu', 'kit'] : [p.group.toLowerCase()];
const fromBase64Url = code => Buffer.from(code.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8');
const dipIn = key => /dip/i.test(String(Sim.objectives[key].immersion));

/* ------------------------------------------------------------------ 1. the data, in node --- */
const E = SHOW.entries;
ok(E.length >= 12 && E.length <= 20, 'between 12 and 20 models', E.length);
eq(new Set(E.map(e => e.id)).size, E.length, 'the ids of the models are unique');
ok(E.some(e => groupsOf(F.get(e.paper)).includes('rptu')) && E.some(e => groupsOf(F.get(e.paper)).includes('kit')), 'models from both groups');
const KINDS = new Set(SHOW.kinds.map(k => k[0]));
for (const k of KINDS) ok(E.some(e => e.kinds.includes(k)), 'kind "' + k + '" has a model');
const JOBS = new Map(), WHOLE = new Set();
for (const e of E) {
  const p = F.get(e.paper);
  ok(L.has(e.paper), e.id + ': the paper is in data/papers.json', e.paper);
  ok(!!p, e.id + ': the paper is in data/facts.json', e.paper);
  if (!p) continue;
  const s = p.structures.find(x => x.name === e.structure);
  ok(!!s, e.id + ': the structure is in data/facts.json', e.structure);
  if (!s) continue;
  ok(e.kinds.length > 0 && e.kinds.every(k => KINDS.has(k)), e.id + ': kinds are known', e.kinds);
  ok(e.uses.length > 0, e.id + ': uses at least one stated dimension');
  for (const u of e.uses) {
    const d = s.dimensions[u.dim];
    ok(!!d && d.value.includes(u.has) && !!d.quote, e.id + ': dimension ' + u.dim + ' is the one the entry means', d ? d.value : 'missing');
  }
  for (const u of e.usesOther || []) {
    const o = p.structures.find(x => x.name === u.structure), d = o && o.dimensions[u.dim];
    ok(!!d && d.value.includes(u.has), e.id + ': dimension ' + u.dim + ' of "' + u.structure + '"', d ? d.value : 'missing');
  }
  for (const key of e.setup) ok(!!(p.setup && p.setup[key] && p.setup[key].quote), e.id + ': setup "' + key + '" is in the data');
  ok(e.chosen.length > 0 && e.chosen.every(c => c.length === 3 && c.every(Boolean)), e.id + ': what was chosen is listed with a reason');
  ok(e.what.length > 60 && e.alt.length > 40 && e.section.length > 10, e.id + ': has a purpose, a text alternative and a note on the scale');
  ok(!!Sim.objectives[e.sim.objective] && !!Sim.resists[e.sim.resist], e.id + ': the presets exist', e.sim);
  ok(/% STATED/.test(e.script) && /% CHOSEN/.test(e.script), e.id + ': the script marks STATED and CHOSEN');
  // Every value a script line marks as CHOSEN must stand in the card's table "Chosen for the picture":
  // the number a variable or a command (LaserPower, ScanSpeed, ...) is set to, and every decimal fraction in any other marked line.
  {
    const table = e.chosen.map(c => c.join(' | ')).join('\n').replace(/(\d)[ \u00a0\u202f](?=\d{3}(?!\d))/g, '$1');
    const absent = [];
    for (const line of e.script.split('\n')) {
      const m = line.match(/^(.*?)%\s*CHOSEN/);
      if (!m) continue;
      const v = m[1].match(/^\s*(?:var \$\w+ =|[A-Z][A-Za-z]+) (\d+(?:\.\d+)?)\s*$/);
      const nums = v ? [v[1]] : /^\s*var /.test(m[1]) ? [] : (m[1].replace(/\$\w+/g, ' ').match(/(?<![\w.])\d+\.\d+/g) || []);
      for (const n of nums) if (!new RegExp('(?<![\\d.])' + n.replace('.', '\\.') + '(?!\\d|\\.\\d)').test(table)) absent.push(n + ' of "' + line.trim().slice(0, 50) + '"');
    }
    ok(absent.length === 0, e.id + ': every number of a CHOSEN line of the script is in the table of what was chosen', absent);
  }
  ok(e.script.split('\n')[0].includes('doi:' + L.get(e.paper).doi) && e.script.split('\n')[0].includes(L.get(e.paper).authors[0].split(' ').pop() + ' et al. (' + L.get(e.paper).year + ')'), e.id + ': the first line of the script names the paper as data/papers.json does', e.script.split('\n')[0]);
  // Variable names are not case sensitive in GWL: two spellings of one name would be one variable.
  const names = new Map(); let clash = null;
  (e.script.match(/\$[A-Za-z_][A-Za-z0-9_]*/g) || []).forEach(n => { const k = n.toLowerCase(); if (names.has(k) && names.get(k) !== n) clash = [names.get(k), n]; names.set(k, n); });
  ok(!clash, e.id + ': no two variables differ only in case', clash);
  ok(new RegExp('^InvertZAxis ' + (dipIn(e.sim.objective) ? 1 : 0) + '\\b', 'm').test(e.script), e.id + ': InvertZAxis fits the objective');
  const r = GWL.run(e.script, { machine: { configuration: dipIn(e.sim.objective) ? 'dip-in' : 'oil' } });
  ok(r.ok, e.id + ': the script runs without errors', r.problems.filter(x => x.level === 'error').slice(0, 2));
  eq(r.problems.filter(x => x.level === 'warning').map(x => x.message), [], e.id + ': the interpreter gives no warning');
  if (!r.ok) continue;
  const job = Sim.plan(r.events, { objective: e.sim.objective, resist: e.sim.resist });
  JOBS.set(e.id, job);
  eq(job.findings.filter(f => f.level === 'error').map(f => f.message), [], e.id + ': PrintSim.plan reports no error');
  ok(job.segments.length > 0 && job.counts.under === 0 && job.counts.over === 0, e.id + ': every line is inside the dose window', job.counts);
  ok(job.segments.length <= 20000, e.id + ': small enough to draw', job.segments.length);
  // PrintSim 1.2 (net dose): the lowest lines of every model reach into the glass, so that it stands
  eq(job.findings.filter(f => /above the glass/.test(f.message)).map(f => f.message), [], e.id + ': the lowest lines reach into the glass');
  // "1.5 times the simulator's threshold", where a script says so, is what the simulator gives
  const lp = /^LaserPower ([\d.]+)\s+%.*1\.5 times the (simulator's )?threshold/m.exec(e.script), sp = /^ScanSpeed ([\d.]+)/m.exec(e.script);
  if (lp && sp) {
    const th = Sim.model({ objective: e.sim.objective, resist: e.sim.resist }).window(+sp[1]).threshold;
    ok(Math.abs(+lp[1] / th - 1.5) <= 0.05, e.id + ': the power is 1.5 times the simulator\'s threshold, as the script says', [+lp[1], th]);
  }
  // the whole job developed on a fine grid, where the grid can resolve its lines (the player
  // simulates large jobs only in a framed box, which is no verdict on the whole model)
  const f = Sim.field(job, { box: job.fieldBox, maxCells: 2500000, maxSide: 600 });
  if (f.resolved !== false && job.segments.length <= 10000) {
    f.addUntil(Infinity);
    const dev = Sim.develop(f);
    ok(dev.stats.keptVolume > 0 && dev.stats.washedParts === 0, e.id + ': the whole model, developed on a fine grid, stands and nothing is washed away', [dev.stats.keptVolume, dev.stats.washedParts, f.cell]);
    WHOLE.add(e.id);
  }
}
// what the cards say about the simulator's lines, against the simulator
{
  const size = (id) => JOBS.get(id) ? JOBS.get(id).segments[0] : { width: NaN, height: NaN };
  const ch = (id) => E.find(e => e.id === id).chosen.map(c => c.join(' | ')).join('\n');
  ok(size('chiral-woodpile').height + 0.4 > 1.1 && /0\.4 µm above the first/.test(E.find(e => e.id === 'chiral-woodpile').script), 'chiral-woodpile: two passes 0.4 µm apart make rods taller than the 1 µm between the layers', size('chiral-woodpile'));
  ok(size('slab-in-woodpile').width > 0.225 + 0.05 && size('slab-in-woodpile').height > 0.7 + 0.1 && /as if a line were 0\.7 µm high/.test(ch('slab-in-woodpile')), 'slab-in-woodpile: lines wider than 225 nm and taller than the 0.7 µm step, so that they overlap', size('slab-in-woodpile'));
  ok(size('waveguide-couplers').width > 0.25 + 0.03, 'waveguide-couplers: lines wider than the 250 nm between the trajectories', size('waveguide-couplers'));
  ok(size('microdisc').width > 0.25 + 0.01, 'microdisc: lines wider than the 0.25 µm hatching', size('microdisc'));
  ok(size('test-cube').width > 0.2 + 0.01, 'test-cube: lines wider than the 0.2 µm hatching, so the cube is solid', size('test-cube'));
  ok(size('twisted-waveguide').width > 0.3 + 0.01, 'twisted-waveguide: lines wider than the 0.3 µm between them', size('twisted-waveguide'));
  ok(Math.max(...JOBS.get('helical-waveguides').segments.map(g => g.width)) < 0.36 && /seven thin strands/.test(ch('helical-waveguides')), 'helical-waveguides: the card says that the lines stay separate strands, and they do', size('helical-waveguides'));
  // PrintSim 1.2 with memory "fade" (the default, owner's decision of 2026-12-18): neighbouring lines written milliseconds apart add
  // their net doses. What the cards say about joining is checked against the simulator's field, not only against line widths.
  ok(Sim.model({ objective: '63x', resist: 'ip-dip' }).memory === 'fade', 'the simulator\'s default memory is "fade", as the cards assume');
  const fieldOf = (id, box, cells) => { const f = Sim.field(JOBS.get(id), { box, cells }); f.addUntil(Infinity); return f; };
  { // hatching-blocks: each line alone is narrower than the 0.2 µm hatching, yet the middle of both blocks is solid
    const hb = E.find(e => e.id === 'hatching-blocks');
    const lows = [-4.5, 4.5].map(cx => { const f = fieldOf('hatching-blocks', [[cx - 0.5, -0.5, 0.1], [cx + 0.5, 0.5, 1.9]], [21, 21, 37]); return Math.min(...f.data); });
    ok(size('hatching-blocks').width < 0.2 && /each line of the simulator alone is narrower/.test(hb.simNote) && /both blocks harden solid/.test(hb.simNote) && lows.every(v => v >= 1),
      'hatching-blocks: the card says that lines narrower than the hatching add up into solid blocks, and in the field they do', [size('hatching-blocks').width, lows]); }
  { // helical-waveguides: the seven lines of a waveguide stay separate strands, between them the net dose is 0
    const job = JOBS.get('helical-waveguides'), ev = [...new Set(job.segments.map(g => g.event))].slice(0, 7), z = 5;
    const at = ev.map(k => { const g = job.segments.find(q => q.event === k && Math.min(q.a[2], q.b[2]) <= z && Math.max(q.a[2], q.b[2]) >= z); const u = (z - g.a[2]) / (g.b[2] - g.a[2]); return [g.a[0] + u * (g.b[0] - g.a[0]), g.a[1] + u * (g.b[1] - g.a[1])]; });
    const [cx, cy] = at[0], f = fieldOf('helical-waveguides', [[cx - 0.7, cy - 0.7, z - 0.2], [cx + 0.7, cy + 0.7, z + 0.2]], [57, 57, 5]);
    const mids = at.slice(1).map(p => f.sample((p[0] + cx) / 2, (p[1] + cy) / 2, z)).concat(at.slice(1).map((p, i) => { const q = at[1 + (i + 1) % 6]; return f.sample((p[0] + q[0]) / 2, (p[1] + q[1]) / 2, z); }));
    ok(f.sample(cx, cy, z) >= 1 && Math.max(...mids) < 1 && /seven thin strands/.test(ch('helical-waveguides')) && /net dose of each ends before it reaches its neighbours/.test(ch('helical-waveguides')),
      'helical-waveguides: in the field the seven lines of a waveguide stay separate strands, as the card says', mids.map(v => +v.toFixed(3))); }
  { // waveguide-block: in the field the channels are open, the walls solid and the radius is the stated one; with 40 % power bubbles stay in the walls, as the card says
    const C = require(ROOT + 'assets/lab/channels.js'), wb = E.find(e => e.id === 'waveguide-block'), d = C.design({ set: 'weak', cols: 4, rows: 3, height: 5 });
    const look = (design) => { const s = C.simulate(design); s.field.addUntil(Infinity); return C.check(design, s.field); };
    const good = look(d), weak = look(C.design({ set: 'weak', cols: 4, rows: 3, height: 5, power: 40 }));
    ok(wb.script === d.script() && good.ok && good.channels.length === 12 && Math.abs(good.radius.mean - 0.37) < 0.01, 'waveguide-block: twelve open channels of the stated radius in one solid block', good.radius);
    ok(weak.voids > 0 && /with 40 % the simulator leaves bubbles/.test(ch('waveguide-block')), 'waveguide-block: with 40 % power bubbles stay in the walls, as the card says', weak.voids);
    const lean = Math.hypot(...[0, 1].map(i => d.channels[0].at(d.block[1][2])[i] - d.channels[0].at(d.block[0][2])[i]));
    ok(lean < 0.2 && lean > 0.1 && /lean by less than 0\.2 µm/.test(ch('waveguide-block')), 'waveguide-block: the channels lean as little as the card says', lean); }
  { // chiral-woodpile: with one pass per rod the layers, 1 µm apart, would not touch (the card says it was tried)
    const cw = E.find(e => e.id === 'chiral-woodpile'), one = cw.script.replace('for $s = 0 to 1', 'for $s = 0 to 0');
    const r1 = GWL.run(one, { machine: { referencePowerMw: 50 } }), j1 = Sim.plan(r1.events, { objective: cw.sim.objective, resist: cw.sim.resist });
    const f1 = Sim.field(j1, { box: j1.fieldBox, maxCells: 2500000, maxSide: 600 }); f1.addUntil(Infinity);
    const d1 = Sim.develop(f1);
    ok(one !== cw.script && /with one pass the layers, 1 µm apart, would not touch \(tried in the simulator\)/.test(ch('chiral-woodpile')) && d1.stats.washedParts > 0,
      'chiral-woodpile: with one pass per rod the upper layers wash away, as the card says', d1.stats); }
  // no card or note still says that the simulator's lines join only where they overlap
  for (const e of E) {
    const words = [e.simNote || '', e.what, ch(e.id), e.script].join(' ');
    ok(!/join only where they overlap|do not add their doses|forgets each/.test(words), e.id + ': no text says that the simulator\'s separate lines never add up', words.match(/[^.;]*(join only where they overlap|do not add their doses|forgets each)[^.;]*/));
  }
  const nd = JOBS.get('nickel-dot'), top = Math.max(...nd.segments.map(g => Math.max(g.a[2], g.b[2]) + g.height / 2));
  ok(nd.segments[0].height > 0.5 && nd.segments[0].height < 0.6 && top < 0.6, 'nickel-dot: a line a little less than 0.6 µm high, the top a little below 0.6 µm', [nd.segments[0].height, top]);
}
// every structure of the data: a model, or a reason
{
  const shown = new Set(E.map(e => e.paper + '|' + e.structure)), listed = new Map();
  let dupes = 0, unknown = 0;
  for (const o of SHOW.omitted) for (const it of o.items || []) {
    const k = it.join('|');
    if (listed.has(k) || shown.has(k)) dupes++;
    listed.set(k, o.reason);
    if (!F.has(it[0]) || !F.get(it[0]).structures.some(s => s.name === it[1])) unknown++;
  }
  eq(dupes, 0, 'no structure is listed twice among the reasons, or listed although it is a model');
  eq(unknown, 0, 'every structure named among the reasons is in data/facts.json');
  const noReason = [];
  for (const p of FACTS) for (const s of p.structures) {
    const k = p.id + '|' + s.name;
    if (!shown.has(k) && !listed.has(k) && s.dimensions.length) noReason.push(k);
  }
  eq(noReason, [], 'every structure with a stated dimension is a model or has a reason');
}
// a length as the page writes it: three significant places at most
const niceLen = x => Math.abs(x) >= 100 ? x.toFixed(0) : Math.abs(x) >= 10 ? x.toFixed(1).replace(/\.0$/, '') : x.toFixed(2).replace(/0$/, '').replace(/\.0$/, '');
const ALL_STRUCTURES = FACTS.reduce((n, p) => n + p.structures.length, 0);
// Astra 6, findings 7 and 16 to 19: "real size" only for what the paper states; simulated sizes are read live
for (const e of E) ok(!/^The real size\b/.test(e.section) && !/real size: \d/.test(e.section), e.id + ': the note on the scale does not call a model "the real size"', e.section);
// the simulated threshold surface on the probe line of an entry, computed here as the page must
const PROBES = new Map();
for (const e of E) {
  if (!e.probe || !JOBS.has(e.id)) continue;
  const job = JOBS.get(e.id), [x, y] = e.probe.at, dz = 0.02, n = Math.ceil((Math.max(0, job.bounds[1][2]) + 2) / dz) + 1;
  const f = Sim.field(job, { box: [[x - 0.01, y - 0.01, 0], [x + 0.01, y + 0.01, (n - 1) * dz]], cells: [2, 2, n] });
  f.addUntil(Infinity);
  const v = k => f.sample(x, y, k * dz);
  let hi = n - 1; while (hi >= 0 && v(hi) < 1) hi--;
  let lo = hi; while (lo > 0 && v(lo - 1) >= 1) lo--;
  const cross = (a, b) => (a + (1 - v(a)) / (v(b) - v(a)) * (b - a)) * dz;
  ok(hi > 0, e.id + ': the probe line meets hardened resist');
  PROBES.set(e.id, { lo: lo > 0 ? cross(lo - 1, lo) : 0, hi: cross(hi, hi + 1) });
}
ok(PROBES.has('microdisc') && PROBES.get('microdisc').hi - PROBES.get('microdisc').lo > 1, 'the microdisc probe finds the disc', PROBES.get('microdisc'));
{
  const tw = E.find(e => e.id === 'twisted-waveguide'), facts = F.get(tw.paper).facts;
  ok((tw.results || []).length === 3 && tw.results.every(r => facts.filter(f => f.quote.includes(r.has)).length === 1), 'twisted-waveguide: each measured result names one fact of the paper');
  ok(/designed/.test(tw.what) && /measured/.test(tw.what), 'twisted-waveguide: 90° is the design, the efficiency was measured');
  ok((tw.usesOther || []).some(u => /3 um, width 1\.2 um/.test(F.get(tw.paper).structures.find(s => s.name === u.structure).dimensions[u.dim].value)), 'twisted-waveguide: the second quote with 3 and 1.2 is on the card');
  ok(/in place of the paper's own resist/.test(E.find(e => e.id === 'woodpile-12').simNote) && /chosen distance between the layers/.test(E.find(e => e.id === 'woodpile-12').section), 'woodpile-12: height from a chosen layer distance, resist substituted');
  ok(/ribbed rim of the disc comes from the simulation/.test(E.find(e => e.id === 'microdisc').simNote) && !/patch|framed box/.test(E.find(e => e.id === 'microdisc').simNote),
    'microdisc: the ribbed rim is named as a simulation artefact, and no patch or framed box (the whole disc is simulated now)');
}

/* --------------------------------------------------------------------- 2. and 3. the page --- */
const TRACK = () => {
  const made = [], orig = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (type) {
    const c = orig.apply(this, arguments);
    if (c && /webgl/i.test(String(type)) && !made.some(m => m.gl === c)) made.push({ gl: c, canvas: this });
    return c;
  };
  window.__gl = () => ({ made: made.length, live: made.filter(m => !m.gl.isContextLost()).length, shown: made.filter(m => !m.gl.isContextLost() && m.canvas.isConnected).length });
};
const NO_WEBGL = () => {
  const orig = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (type) { return /webgl/i.test(String(type)) ? null : orig.apply(this, arguments); };
};
async function open(browser, opts) {
  const ctx = await browser.newContext(Object.assign({ viewport: { width: 1280, height: 900 }, colorScheme: 'light' }, opts.context || {}));
  await ctx.addInitScript(opts.noWebgl ? NO_WEBGL : TRACK);
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', e => errs.push(String(e)));
  page.on('console', c => { if (c.type() === 'error') errs.push(c.text()); });
  page.on('requestfailed', r => errs.push('failed: ' + r.url()));
  await page.goto(URL_ + (opts.hash || ''));
  await page.waitForFunction(() => window.DLW_SHOWCASE_PAGE);
  await page.evaluate(() => window.DLW_SHOWCASE_PAGE.ready);
  return { ctx, page, errs };
}
const model = (page, id, live) => page.waitForFunction(([id, live]) => {
  const d = document.getElementById('detail');
  return !d.hidden && d.dataset.id === id && (!live || (d.dataset.live === '1' && !!window.DLW_SHOWCASE_PAGE.player()));
}, [id, live], { timeout: 60000 });
const sideways = page => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const shownIds = page => page.evaluate(() => Array.from(document.querySelectorAll('.show-card')).filter(c => !c.hidden).map(c => c.dataset.id));
// the drawn models (SHOW.drawn, no paper and no script) stand among the paper models, each behind its neighbour
const DRAWN = SHOW.drawn, ALL = E.slice();
DRAWN.forEach(d => ALL.splice(ALL.findIndex(e => e.id === d.after) + 1, 0, d));
const expectIds = (group, kind, q) => ALL.filter(e => {
  if (e.version) return (!group || e.groups.includes(group)) && (!kind || e.kinds.includes(kind)) && (!q || noAccent(q).split(/\s+/).every(w =>
    noAccent([e.title, e.what, e.alt, e.citation.names, e.citation.title, e.citation.where, e.kinds.map(k => SHOW.kinds.find(x => x[0] === k)[1]).join(' ')].join(' ')).includes(w)));
  const p = F.get(e.paper), lib = L.get(e.paper);
  if (group && !groupsOf(p).includes(group)) return false;
  if (kind && !e.kinds.includes(kind)) return false;
  if (q) {
    const text = noAccent([e.title, e.what, e.structure, e.kinds.map(k => SHOW.kinds.find(x => x[0] === k)[1]).join(' '), lib.authors.join(' '), lib.title.replace(/<[^>]+>/g, ''), lib.venue, lib.year, e.alt].join(' '));
    if (!noAccent(q).split(/\s+/).every(w => text.includes(w))) return false;
  }
  return true;
}).map(e => e.id);

(async () => {
  const browser = await chromium.launch();

  /* ---- the list, and every model opened once (1280 px, light) ---- */
  {
    const { ctx, page, errs } = await open(browser, {});
    eq(await shownIds(page), ALL.map(e => e.id), 'all models are listed, in the order of the data');
    eq(await page.textContent('#count'), E.length + DRAWN.length + ' models', 'the count');
    const intro = await page.evaluate(() => Object.fromEntries(Array.from(document.querySelectorAll('[data-n]')).map(n => [n.dataset.n, n.textContent])));
    eq(intro, { models: String(E.length), papers: String(new Set(E.map(e => e.paper)).size),
      rptu: String(E.filter(e => groupsOf(F.get(e.paper)).includes('rptu')).length), kit: String(E.filter(e => groupsOf(F.get(e.paper)).includes('kit')).length),
      structures: String(ALL_STRUCTURES), read: String(FACTS.length) }, 'the numbers of the introduction come from the data');
    eq(await page.evaluate(() => +document.getElementById('missing-list').dataset.total), ALL_STRUCTURES - E.length, 'every structure without a model stands under a reason');
    eq((await page.evaluate(() => window.__gl())).made, 0, 'the list alone makes no WebGL context');
    const cards = await page.evaluate(() => Array.from(document.querySelectorAll('.show-card')).map(c => {
      const cv = c.querySelector('canvas'), d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
      let ink = 0; for (let i = 3; i < d.length; i += 4 * 7) if (d[i] > 40) ink++;
      // where the glass and the structure lie in the still: the glass is the faint filled patch
      // (alpha about 0.09), the structure is drawn opaque. Rows are counted from the top of the canvas.
      let gy = 0, gn = 0, sy = 0, sn = 0, sTop = cv.height, gTop = cv.height, gBottom = 0;
      for (let y = 0; y < cv.height; y++) for (let x = 0; x < cv.width; x += 2) {
        const a = d[4 * (y * cv.width + x) + 3];
        if (a >= 12 && a <= 40) { gy += y; gn++; if (y < gTop) gTop = y; if (y > gBottom) gBottom = y; } else if (a > 230) { sy += y; sn++; if (y < sTop) sTop = y; }
      }
      const bar = c.querySelector('.show-scale');
      return { id: c.dataset.id, ink, glass: gn ? { glassY: gy / gn, structureY: sn ? sy / sn : null, structureTop: sTop, glassTop: gTop, glassBottom: gBottom, h: cv.height } : null, um: +bar.dataset.um, barPx: bar.querySelector('i').getBoundingClientRect().width, w: cv.getBoundingClientRect().width,
        label: bar.textContent, alt: (document.getElementById('alt-' + c.dataset.id) || {}).textContent || '', size: c.querySelector('.show-size').textContent,
        href: c.querySelector('a.show-open').getAttribute('href'), described: c.querySelector('a.show-open').getAttribute('aria-describedby') };
    }));
    for (const c of cards) {
      const e = ALL.find(x => x.id === c.id), job = JOBS.get(c.id);
      ok(c.ink > 100, c.id + ': the still is drawn', c.ink);
      ok(c.um > 0 && c.barPx > 8 && c.barPx < c.w * 0.5 && c.label === c.um + ' µm', c.id + ': the still has a scale bar', c);
      // every still is drawn glass-down, a dip-in model too: the structure stands on the glass and rises above
      // it (never hangs below it), as in the 3D picture of the same card
      if (job && c.glass && c.glass.structureY !== null) {
        const g = c.glass, tall = Math.max(0, job.bounds[1][2]) > 0.25 * Math.max(job.bounds[1][0] - job.bounds[0][0], job.bounds[1][1] - job.bounds[0][1]);
        ok(g.structureY <= g.glassY + 0.02 * g.h && (!tall || g.structureY < g.glassY - 0.02 * g.h),
          c.id + ': in the still the structure stands on the glass (glass-down' + (dipIn(e.sim.objective) ? ', also for this dip-in model' : '') + ')', g);
      }
      ok(c.alt.includes(e.alt) && c.described === 'alt-' + c.id, c.id + ': the card has a text alternative');
      eq(c.href, '#model=' + c.id, c.id + ': the card links to its model');
      if (job) { // the size on the card is the simulator's: bounds of the paths plus the widest and highest line
        const b = job.bounds, w = Math.max(...job.segments.map(s => s.width));
        ok(c.size.includes(' × ') && Math.abs(parseFloat(c.size.replace('Model: ', '')) - (b[1][0] - b[0][0] + w)) < (b[1][0] - b[0][0] >= 99 ? 0.51 : 0.06), c.id + ': the size on the card is the simulated one', c.size);
      }
    }
    for (const e of E) {
      const p = F.get(e.paper), s = p.structures.find(x => x.name === e.structure), lib = L.get(e.paper);
      await page.evaluate(id => { document.getElementById('detail').dataset.live = ''; location.hash = '#model=' + id; }, e.id);
      await model(page, e.id, true);
      const d = await page.evaluate(async () => {
        const P = window.DLW_SHOWCASE_PAGE.player(), det = document.getElementById('detail');
        const opened = P.mode, openPlaying = P.playing, viewNote = det.querySelector('#detail-view') ? { hidden: det.querySelector('#detail-view').hidden, text: det.querySelector('#detail-view').textContent } : null;
        // decision F7: what the Dose view of a model with a framed box draws. The computed dose surface must lie inside the box,
        // the tubes must be drawn (outside it), and the shader must hide the tubes inside it.
        let drawn = null;
        if (P.subBox && P.mode === 'dose') {
          await P.setPhase('dose');
          await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
          const b = P.field.box, c = P.field.cell, g = P.iso ? P.iso.object.geometry : null, a = g && g.attributes.position;
          const n = g ? Math.min(g.drawRange.count, a ? a.count : 0) : 0, lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
          for (let i = 0; i < n; i++) { const v = [a.getX(i), a.getY(i), a.getZ(i)]; for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], v[k]); hi[k] = Math.max(hi[k], v[k]); } }
          const segs = P.job.segments, outside = segs.filter(s => [s.a, s.b].some(q => q[0] < b[0][0] || q[0] > b[1][0] || q[1] < b[0][1] || q[1] > b[1][1])).length;
          drawn = { mode: P.mode, iso: !!P.iso && P.iso.object.visible, vertices: n, inBox: n > 0 && [0, 1].every(k => lo[k] >= b[0][k] - 1.01 * c[k] && hi[k] <= b[1][k] + 1.01 * c[k]),
            boxOn: P.paths.uniforms.uBoxOn.value, tubes: P.paths.object.visible, frame: !!P.frame && P.frame.visible, outside: outside, of: segs.length, lo, hi, box: b };
        }
        await P.setPhase('developed');
        return {
          opened: opened, openPlaying: openPlaying, viewNote: viewNote, drawn: drawn,
          title: det.querySelector('#detail-h').textContent,
          rows: Array.from(det.querySelectorAll('table.stated tbody tr')).map(tr => ({ paper: tr.dataset.paper, s: +tr.dataset.structure, d: +tr.dataset.dim,
            what: tr.querySelector('th').firstChild.textContent, value: tr.querySelector('.show-value').textContent, quote: tr.querySelector('q').textContent, narrowed: !!tr.querySelector('.show-nmark') })),
          chosen: Array.from(det.querySelectorAll('table.chosen tbody tr')).map(tr => tr.querySelector('th').textContent),
          setup: Array.from(det.querySelectorAll('.show-setup > div')).map(x => ({ key: x.dataset.setup, value: x.querySelector('.show-value').textContent, quote: x.querySelector('q').textContent })),
          cite: det.querySelector('.show-citation').textContent, links: Array.from(det.querySelectorAll('.show-links a')).map(a => a.getAttribute('href')),
          lab: det.querySelector('#open-lab').getAttribute('href'), script: det.querySelector('#detail-script').textContent,
          what: det.querySelector('.show-what').textContent, alt: det.querySelector('#detail-alt').textContent, scale: det.querySelector('.show-scale-note').textContent,
          problems: !!det.querySelector('#detail-problems'), canvasLabel: (det.querySelector('#stage canvas') || { getAttribute() { return ''; } }).getAttribute('aria-label') || '',
          canvasWords: (document.getElementById((det.querySelector('#stage canvas') || { getAttribute() { return ''; } }).getAttribute('aria-describedby')) || {}).textContent || '',
          tab: (det.querySelector('#stage canvas') || {}).tabIndex, report: (P.report || []).filter(r => r.level === 'error').map(r => r.title),
          kept: P.developed ? P.developed.stats.keptVolume : -1, washed: P.developed ? P.developed.stats.washedParts : -1,
          playing: P.playing, mode: P.mode, objective: P.objective, resist: P.resist, gl: window.__gl(),
          current: Array.from(document.querySelectorAll('a.show-open[aria-current]')).map(a => a.closest('.show-card').dataset.id),
          caption: det.querySelector('#stage').textContent, sim: det.querySelector('#detail-sim').textContent,
          outside: det.querySelector('#detail-outside') ? det.querySelector('#detail-outside').hidden : null,
          subBox: !!P.subBox, box: det.querySelector('#detail-box') ? { hidden: det.querySelector('#detail-box').hidden, text: det.querySelector('#detail-box').textContent } : null,
          fieldBox: P.field ? P.field.box : null,
          probe: det.querySelector('#detail-probe') ? det.querySelector('#detail-probe').textContent : null,
          volume: det.querySelector('#detail-volume') ? { hidden: det.querySelector('#detail-volume').hidden, text: det.querySelector('#detail-volume').textContent } : null,
          results: Array.from(det.querySelectorAll('.show-results li')).map(li => ({ fact: +li.dataset.fact, statement: li.querySelector('.show-result').textContent.trim(), quote: li.querySelector('q').textContent })),
        };
      });
      eq(d.title, e.title, e.id + ': opens with its title');
      // stated values and quotes: equal to data/facts.json, by paper, structure and dimension
      const wantRows = e.uses.map(u => [p.structures.indexOf(s), u.dim]).concat((e.usesOther || []).map(u => [p.structures.findIndex(x => x.name === u.structure), u.dim]));
      eq(d.rows.map(r => [r.s, r.d]), wantRows, e.id + ': the table lists the dimensions the entry uses');
      for (const r of d.rows) {
        const dim = F.get(r.paper).structures[r.s].dimensions[r.d];
        ok(r.paper === e.paper && r.value === dim.value && r.quote === dim.quote && r.narrowed === !!dim.narrowed && (!dim.what || r.what === dim.what),
          e.id + ': stated dimension ' + r.d + ' equals data/facts.json', r);
      }
      eq(d.setup.map(x => x.key), e.setup, e.id + ': the setup rows');
      for (const x of d.setup) ok(x.value === p.setup[x.key].value && x.quote === p.setup[x.key].quote, e.id + ': setup "' + x.key + '" equals data/facts.json', x);
      eq(d.chosen, e.chosen.map(c => c[0]), e.id + ': what was chosen is on the card');
      ok(d.what === e.what && d.alt === e.alt && d.scale.includes(e.section) && /scale bar/.test(d.scale), e.id + ': purpose, words and scale are on the card');
      ok(d.cite.includes(lib.title.replace(/<[^>]+>/g, '')) && d.cite.includes(String(lib.year)) && d.cite.includes(lib.authors[0]), e.id + ': the citation is the one of data/papers.json', d.cite);
      eq(d.links, ['../library/index.html#paper=' + e.paper, 'https://doi.org/' + lib.doi, '../dashboard/index.html#paper=' + e.paper], e.id + ': links to the library, the DOI and the data page');
      const m = /^\.\.\/lab\/index\.html#script=([A-Za-z0-9_-]+)&objective=([^&]+)&resist=([^&]+)$/.exec(d.lab);
      ok(!!m && fromBase64Url(m[1]) === e.script && decodeURIComponent(m[2]) === e.sim.objective && decodeURIComponent(m[3]) === e.sim.resist, e.id + ': the link to the print lab carries the script and the presets');
      eq(d.script, e.script, e.id + ': the script is shown');
      ok(!d.problems && d.report.length === 0, e.id + ': the simulator has no objection', d.report);
      ok(d.kept > 0 && d.washed === 0, e.id + ': the model stands after development, nothing is washed away', [d.kept, d.washed]);
      // (switching a model that opened in the Dose view to Developed plays the development: the
      // player is still when it opens, and the developed print is read after the switch)
      ok(d.mode === 'developed' && !d.openPlaying && (d.opened === 'dose' || !d.playing) && d.objective === e.sim.objective && d.resist === e.sim.resist, e.id + ': the player shows the finished print with the presets of the entry', [d.opened, d.mode, d.openPlaying, d.playing]);
      // owner's decision F7: a model whose development is simulated only in a framed box opens in the Dose view, and says why
      ok(d.opened === (d.subBox ? 'dose' : 'developed') && d.viewNote && !d.viewNote.hidden &&
        (d.subBox ? /Shown in the Dose view, because this model is too large/.test(d.viewNote.text) && /In both views only the framed box shows the computed dose surface/.test(d.viewNote.text) && !/Developed view covers only/.test(d.viewNote.text) : /Shown in the Developed view: the whole model is simulated/.test(d.viewNote.text)),
        e.id + ': opens in the ' + (d.subBox ? 'Dose' : 'Developed') + ' view and says so', [d.opened, d.subBox, d.viewNote]);
      if (d.subBox) ok(d.drawn && d.drawn.mode === 'dose' && d.drawn.iso && d.drawn.vertices > 0 && d.drawn.inBox && d.drawn.boxOn === 2 && d.drawn.tubes && d.drawn.frame && d.drawn.outside > 0,
        e.id + ': in the Dose view the computed dose surface is drawn only inside the framed box, and outside it the lines are drawn as tubes', d.drawn);
      if (!d.subBox && !WHOLE.has(e.id)) ok(false, e.id + ': developed in full in the page, but the fine grid in node could not resolve it; adapt the test');
      // the words of the entry describe the picture that is there (a framed box or its "patch" only where the player draws one)
      if (!d.subBox) ok(!/framed box|square patch/.test(e.simNote || ''), e.id + ': the note of a model that is simulated whole names no framed box and no patch', e.simNote);
      ok(d.canvasLabel.length > 20 && d.canvasWords === e.alt && d.tab === 0, e.id + ': the 3D picture has a name, the model in words as its description, and is a keyboard stop', [d.canvasLabel.slice(0, 60), d.canvasWords.slice(0, 40)]);
      ok(/teaching simulation/i.test(d.caption), e.id + ': the player says that it is a simulation');
      { // the job clock on the card: the simulator's, and a short job is given in milliseconds, never as "0.0 s"
        const job = JOBS.get(e.id), t = (/, ([0-9.]+) (ms|s|min) on the job clock/.exec(d.sim) || []);
        const seconds = t[2] === 'ms' ? +t[1] / 1000 : t[2] === 'min' ? +t[1] * 60 : +t[1];
        ok(!!job && +t[1] > 0 && Math.abs(seconds - job.duration) <= (t[2] === 'ms' ? 0.00051 : t[2] === 'min' ? 3.1 : job.duration >= 10 ? 0.51 : 0.051) && (job.duration >= 1 || t[2] === 'ms'),
          e.id + ': the job clock on the card is the simulator\'s, in a unit that shows it', [d.sim.slice(0, 200), job && job.duration]);
        eq(d.outside, true, e.id + ': without a filter there is no note about the filter');
      }
      // Astra 6, finding 7: the size is named for what it is, and a partly simulated model says so beside the picture
      ok(/Programmed paths plus one isolated line: [0-9.]+ × [0-9.]+ × [0-9.]+ µm/.test(d.scale) && !/The model is \d/.test(d.scale), e.id + ': the size note says what the size is', d.scale.slice(0, 160));
      if (d.subBox) {
        const b = d.fieldBox, dims = [0, 1, 2].map(a => b[1][a] - b[0][a]);
        ok(d.box && !d.box.hidden && /Only the framed box of/.test(d.box.text) && /no verdict on whether the whole object survives/.test(d.box.text) &&
          dims.every(v => d.box.text.includes(niceLen(v))), e.id + ': the framed box is named beside the picture, with its size', [d.box, dims]);
      } else ok(d.box && d.box.hidden, e.id + ': no note about a box when the whole job is simulated', d.box);
      if (PROBES.has(e.id)) {
        const pr = PROBES.get(e.id);
        ok(d.probe && d.probe.includes(pr.hi.toFixed(2)) && (e.probe.show !== 'layer' || (d.probe.includes(pr.lo.toFixed(2)) && d.probe.includes((pr.hi.toFixed(2) - pr.lo.toFixed(2)).toFixed(2)) && d.probe.includes(s.dimensions[e.probe.dim].value.replace(/\bum\b/g, 'µm')))),
          e.id + ': the simulated threshold surface is read from the simulator', [d.probe, pr]);
      }
      if (e.volume) {
        const side = parseFloat(s.dimensions[e.volume.dim].value), design = side ** 3, more = Math.round(100 * (d.kept / design - 1));
        ok(d.volume && !d.volume.hidden && d.volume.text.includes(String(design) + ' µm³') && d.volume.text.includes(String(Math.round(d.kept)) + ' µm³') && d.volume.text.includes(Math.abs(more) + ' % ') && /did not measure/.test(d.volume.text),
          e.id + ': designed and simulated volume, the latter read from the player', [d.volume, d.kept]);
        ok(more >= 0 ? /more: the outer lines harden a little beyond/.test(d.volume.text) : /less: the outer lines do not quite reach/.test(d.volume.text), e.id + ': the volume text explains a larger or smaller volume as it is', d.volume.text);
        ok(!/add dose/.test(d.volume.text), e.id + ': the volume text no longer says that close lines add dose', d.volume.text);
      }
      eq(d.results.length, (e.results || []).length, e.id + ': the measured results are listed');
      for (const r of d.results) {
        const f = p.facts[r.fact];
        ok(f && r.statement === f.statement && r.quote === f.quote, e.id + ': a measured result equals data/facts.json', r);
      }
      ok(d.gl.shown <= 1 && d.gl.live <= 1, e.id + ': at most one live WebGL context', d.gl);
      eq(d.current, [e.id], e.id + ': its card is marked as open');
    }
    // the print lab accepts the link (one model is enough: the lab has its own tests)
    {
      const href = await page.getAttribute('#open-lab', 'href'), lab = await ctx.newPage(), labErrs = [];
      lab.on('pageerror', x => labErrs.push(String(x)));
      await lab.goto(new URL(href, URL_).href);
      await lab.waitForFunction(() => { const t = document.getElementById('ed-text'); return t && t.value.length > 50; }, null, { timeout: 30000 });
      eq(await lab.evaluate(() => document.getElementById('ed-text').value), E[E.length - 1].script, 'the print lab opens with the script of the model');
      eq(labErrs, [], 'the print lab opens without script errors');
      await lab.close();
    }
    // closing
    await page.click('.show-close');
    await page.waitForFunction(() => document.getElementById('detail').hidden);
    const after = await page.evaluate(() => ({ hash: location.hash, gl: window.__gl(), player: !!window.DLW_SHOWCASE_PAGE.player() }));
    ok(!/model=/.test(after.hash) && !after.player && after.gl.live === 0, 'closing the model frees its WebGL context', after);
    eq(errs, [], '1280 px, light: no console errors');
    eq(await sideways(page), 0, '1280 px, light: no sideways scroll');
    await ctx.close();
  }

  /* ---- filters, search, the address ---- */
  {
    const { ctx, page, errs } = await open(browser, { context: { colorScheme: 'dark' } });
    const chip = (name, value) => page.evaluate(([name, value]) => { const i = document.querySelector('input[name="show-' + name + '"][value="' + value + '"]'); i.click(); }, [name, value]);
    for (const g of ['rptu', 'kit']) {
      await chip('group', g);
      eq(await shownIds(page), expectIds(g, '', ''), 'group ' + g + ': the right models');
      eq(await page.evaluate(() => location.hash), '#group=' + g, 'group ' + g + ': in the address');
    }
    await chip('group', '');
    for (const k of KINDS) {
      await chip('kind', k);
      eq(await shownIds(page), expectIds('', k, ''), 'kind ' + k + ': the right models');
      eq(+(await page.evaluate(k => document.querySelector('input[name="show-kind"][value="' + k + '"]').parentNode.querySelector('.n').textContent, k)), expectIds('', k, '').length, 'kind ' + k + ': the number on the chip');
    }
    await chip('kind', '');
    eq(await page.evaluate(() => location.hash), '', 'no filter: the address is clean again');
    const search = async q => { await page.fill('#q', q); await page.waitForTimeout(260); return shownIds(page); };
    const jorg = E.filter(e => L.get(e.paper).authors.some(a => /Jörg/.test(a))).map(e => e.id);
    ok(jorg.length > 0, 'a model has an author called Jörg');
    eq(await search('Jorg'), expectIds('', '', 'Jorg'), 'search "Jorg" finds "Jörg"');
    ok(jorg.every(id => expectIds('', '', 'Jorg').includes(id)), 'the expected list for "Jorg" holds the models of Jörg');
    eq(await search('JÖRG'), expectIds('', '', 'Jorg'), 'search "JÖRG" finds the same');
    eq(await search('joerg'), expectIds('', '', 'Jorg'), 'search "joerg" finds the same');
    eq(await search('woodpile'), expectIds('', '', 'woodpile'), 'search "woodpile"');
    eq(await page.evaluate(() => location.hash), '#q=woodpile', 'the search word is in the address');
    eq(await page.textContent('#count'), expectIds('', '', 'woodpile').length + ' of ' + ALL.length + ' models', 'the count names the part');
    eq(await search('xyzzy nothing'), [], 'a word that fits nothing: no model');
    ok(await page.isVisible('#empty') && !(await page.isVisible('#grid')), 'the empty list says so');
    await page.click('#reset2');
    eq(await shownIds(page), ALL.map(e => e.id), 'reset shows all models again');
    eq(errs, [], 'filters: no console errors');
    await ctx.close();

    // the address round-trip: a full address opens the same state, and the state writes the same address
    const want = E.find(e => groupsOf(F.get(e.paper)).includes('kit') && e.kinds.includes('waveguide')) || E[0];
    const hash = '#model=' + want.id + '&group=kit&kind=' + want.kinds[0] + '&q=wave';
    const two = await open(browser, { hash });
    await model(two.page, want.id, true);
    const st = await two.page.evaluate(() => ({ state: Object.assign({}, window.DLW_SHOWCASE_PAGE.state), q: document.getElementById('q').value,
      group: document.querySelector('input[name="show-group"]:checked').value, kind: document.querySelector('input[name="show-kind"]:checked').value, hash: location.hash }));
    eq(st, { state: { model: want.id, group: 'kit', kind: want.kinds[0], q: 'wave' }, q: 'wave', group: 'kit', kind: want.kinds[0], hash }, 'the address sets model, group, kind and search');
    eq(await shownIds(two.page), expectIds('kit', want.kinds[0], 'wave'), 'the address filters the list');
    await two.page.evaluate(() => document.querySelector('input[name="show-group"][value=""]').click());
    eq(await two.page.evaluate(() => location.hash), '#model=' + want.id + '&kind=' + want.kinds[0] + '&q=wave', 'a changed filter rewrites the address and keeps the model');
    ok(await two.page.evaluate(() => !!window.DLW_SHOWCASE_PAGE.player() && !document.getElementById('detail').hidden), 'changing a filter keeps the open model alive');
    eq((await two.page.evaluate(() => window.__gl())).live, 1, 'changing a filter makes no second WebGL context');
    const again = await two.page.evaluate(() => location.hash);
    await two.page.reload();
    await two.page.evaluate(() => window.DLW_SHOWCASE_PAGE.ready);
    await model(two.page, want.id, true);
    eq(await two.page.evaluate(() => location.hash), again, 'the address survives a reload');
    // back and forward
    await two.page.evaluate(id => { location.hash = '#model=' + id; }, E[0].id);
    await model(two.page, E[0].id, true);
    await two.page.goBack();
    await model(two.page, want.id, true);
    eq((await two.page.evaluate(() => window.__gl())).shown, 1, 'going back swaps the model: still one WebGL context');
    // an open model that the filters exclude stays open, and the card says so and leads back
    {
      const kitOnly = E.find(e => !groupsOf(F.get(e.paper)).includes('rptu'));
      await two.page.evaluate(id => { location.hash = '#model=' + id + '&group=rptu'; }, kitOnly.id);
      await model(two.page, kitOnly.id, true);
      const out = () => two.page.evaluate(() => { const n = document.getElementById('detail-outside'); return { hidden: n.hidden, text: n.textContent, card: document.querySelector('.show-card[data-id="' + document.getElementById('detail').dataset.id + '"]').hidden, count: document.getElementById('count').textContent }; });
      const a = await out();
      ok(a.hidden === false && a.card === true && /not among the models the filters show/.test(a.text) && / of /.test(a.count), 'an open model outside the filters says that it is not in the filter', a);
      await two.page.click('#detail-reset');
      const b = await out();
      ok(b.hidden === true && b.card === false && !/ of /.test(b.count), 'its button clears the filters and the note goes', b);
      eq(await two.page.evaluate(() => location.hash), '#model=' + kitOnly.id, 'clearing the filters keeps the model open');
      // the same when a filter is clicked while the model is open
      await two.page.evaluate(() => document.querySelector('input[name="show-group"][value="rptu"]').click());
      ok((await out()).hidden === false, 'clicking a filter that excludes the open model shows the note');
      await two.page.evaluate(() => document.querySelector('input[name="show-group"][value=""]').click());
      ok((await out()).hidden === true, 'and it goes when the filter is taken back');
    }
    // a wrong address does no harm
    await two.page.evaluate(() => { location.hash = '#model=no-such-model&group=mars&kind=nothing'; });
    await two.page.waitForFunction(() => document.getElementById('detail').hidden);
    eq(await shownIds(two.page), ALL.map(e => e.id), 'an unknown model, group or kind in the address is ignored');
    eq(two.errs, [], 'address: no console errors');
    await two.ctx.close();
  }

  /* ---- keyboard and focus ---- */
  {
    const { ctx, page, errs } = await open(browser, {});
    await page.focus('#q');
    let reached = false;
    for (let i = 0; i < 40 && !reached; i++) {
      await page.keyboard.press('Tab');
      reached = await page.evaluate(() => document.activeElement && document.activeElement.matches('a.show-open'));
    }
    ok(reached, 'Tab reaches the first card');
    const focus = await page.evaluate(() => { const c = document.activeElement.closest('.show-card'), s = getComputedStyle(c); return { id: c.dataset.id, style: s.outlineStyle, width: parseFloat(s.outlineWidth) }; });
    ok(focus.id === E[0].id && focus.style !== 'none' && focus.width >= 2, 'the focused card shows a focus ring', focus);
    await page.keyboard.press('Enter');
    await model(page, E[0].id, true);
    ok(await page.evaluate(() => document.activeElement === document.getElementById('detail')), 'Enter opens the model and moves the focus to it');
    const ring = await page.evaluate(() => { const s = getComputedStyle(document.getElementById('detail')); return [s.outlineStyle, parseFloat(s.outlineWidth)]; });
    ok(ring[0] !== 'none' && ring[1] >= 2, 'the opened model shows a focus ring', ring);
    // the controls of the model can be reached and used with the keyboard
    let onPlay = false;
    for (let i = 0; i < 12 && !onPlay; i++) { await page.keyboard.press('Tab'); onPlay = await page.evaluate(() => document.activeElement && document.activeElement.matches('button[data-play]')); }
    ok(onPlay, 'Tab reaches the Play button of the model');
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => document.getElementById('detail').hidden);
    ok(await page.evaluate(id => document.activeElement && document.activeElement.closest('.show-card') && document.activeElement.closest('.show-card').dataset.id === id, E[0].id), 'Escape closes the model and gives the focus back to its card');
    // a quote opens with the keyboard
    await page.evaluate(id => { location.hash = '#model=' + id; }, E[1].id);
    await model(page, E[1].id, true);
    await page.focus('table.stated .show-quote summary');
    await page.keyboard.press('Enter');
    ok(await page.evaluate(() => document.querySelector('table.stated .show-quote').open && document.querySelector('table.stated .show-quote q').getBoundingClientRect().height > 0), 'a quote opens on demand, with the keyboard');
    eq(errs, [], 'keyboard: no console errors');
    await ctx.close();
  }

  /* ---- the layouts: 1280 and 390 px, both themes, a model open ---- */
  for (const [scheme, width] of [['dark', 1280], ['light', 390], ['dark', 390]]) {
    const e = E[(width + scheme.length) % E.length];
    const { ctx, page, errs } = await open(browser, { context: { viewport: { width, height: width < 500 ? 800 : 900 }, colorScheme: scheme }, hash: '#model=' + e.id });
    await model(page, e.id, true);
    await page.waitForTimeout(400);
    eq(errs, [], width + ' px, ' + scheme + ': no console errors');
    eq(await sideways(page), 0, width + ' px, ' + scheme + ': no sideways scroll');
    const fit = await page.evaluate(() => {
      const w = document.documentElement.clientWidth, out = [];
      document.querySelectorAll('#detail canvas, #detail .show-table-wrap, #detail pre, .show-card, #detail .show-lab').forEach(n => { const r = n.getBoundingClientRect(); if (r.width && (r.left < -1 || r.right > w + 1)) out.push(n.className || n.tagName); });
      const bg = getComputedStyle(document.body).backgroundColor, still = getComputedStyle(document.querySelector('.show-still')).backgroundImage;
      return { out, bg, still, gl: window.__gl() };
    });
    eq(fit.out, [], width + ' px, ' + scheme + ': the model, its tables and the cards fit the window');
    eq(await page.evaluate(() => Array.from(document.querySelectorAll('#detail .show-table-wrap')).filter(w => w.scrollWidth > w.clientWidth + 1).length), 0, width + ' px, ' + scheme + ': no table is cut off');
    ok(/gradient/.test(fit.still), width + ' px, ' + scheme + ': the stills sit on the dark stage');
    ok(fit.gl.shown === 1 && fit.gl.live === 1, width + ' px, ' + scheme + ': one WebGL context', fit.gl);
    await ctx.close();
  }

  /* ---- reduced motion ---- */
  {
    const { ctx, page, errs } = await open(browser, { context: { reducedMotion: 'reduce' }, hash: '#model=' + E[2].id });
    await model(page, E[2].id, true);
    await page.waitForTimeout(600);
    const s = await page.evaluate(() => { const P = window.DLW_SHOWCASE_PAGE.player(); return { playing: P.playing, mode: P.mode, subBox: !!P.subBox }; });
    ok(!s.playing && s.mode === (s.subBox ? 'dose' : 'developed'), 'reduced motion: the model rests on the finished print (in the Dose view if it is too large to develop in full)', s);
    eq(errs, [], 'reduced motion: no console errors');
    await ctx.close();
  }

  /* ---- without WebGL ---- */
  for (const [scheme, width] of [['light', 1280], ['dark', 390]]) {
    const e = E[3];
    const { ctx, page, errs } = await open(browser, { noWebgl: true, context: { viewport: { width, height: 850 }, colorScheme: scheme }, hash: '#model=' + e.id });
    await model(page, e.id, false);
    await page.waitForTimeout(300);
    const s = await page.evaluate(() => {
      const cv = document.querySelector('#stage .show-flat canvas'); if (!cv) return null;
      const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data; let ink = 0;
      for (let i = 3; i < d.length; i += 28) if (d[i] > 40) ink++;
      return { ink, label: cv.getAttribute('aria-label'), note: document.querySelector('.show-flat-note').textContent, bar: document.querySelector('#stage .show-scale b').textContent,
        rows: document.querySelectorAll('table.stated tbody tr').length, stills: Array.from(document.querySelectorAll('.show-card canvas')).filter(c => c.width > 0).length };
    });
    ok(!!s && s.ink > 100 && s.label.includes(e.alt) && /no WebGL/.test(s.note) && / µm$/.test(s.bar), 'without WebGL, ' + width + ' px: a flat drawing with a scale bar takes the place of the model', s);
    ok(!!s && s.rows === e.uses.length + (e.usesOther || []).length && s.stills === ALL.length, 'without WebGL, ' + width + ' px: the facts and the stills are there');
    eq(errs, [], 'without WebGL, ' + width + ' px, ' + scheme + ': no console errors');
    eq(await sideways(page), 0, 'without WebGL, ' + width + ' px: no sideways scroll');
    await ctx.close();
  }

  /* ---- the drawn model: the infiltration base ---- */
  {
    const Base = require(ROOT + 'assets/lab/base.js'), d = DRAWN[0], size = Base.design(d.version).size, rate = Base.versions.find(v => v.id === d.version);
    eq([DRAWN.length, d.id], [1, 'infiltration-base'], 'one drawn model');
    const lessonFile = fs.readFileSync(ROOT + 'assets/lab/waveguide-lessons.js', 'utf8');
    ok(d.lessons.every(l => lessonFile.includes('id: "' + l[0] + '", title: "' + l[1] + '"')), 'infiltration-base: the lessons it names exist with these titles', d.lessons);
    for (const [scheme, width] of [['light', 1280], ['dark', 390]]) {
      const { ctx, page, errs } = await open(browser, { context: { viewport: { width, height: 850 }, colorScheme: scheme }, hash: '#model=' + d.id });
      await model(page, d.id, true);
      const s = await page.evaluate(() => ({ title: document.getElementById('detail-h').textContent, gl: window.__gl(), label: document.querySelector('#stage canvas').getAttribute('aria-label'),
        rows: Array.from(document.querySelectorAll('table.sizes tbody tr')).map(r => [r.dataset.key, r.dataset.status, r.querySelector('.show-value').textContent, r.querySelector('.show-mark').textContent]),
        now: document.getElementById('base-now').textContent, rate: document.getElementById('detail-rate').textContent, cite: document.querySelector('.show-citation').textContent, scale: document.querySelector('.show-scale-note').textContent,
        text: document.getElementById('detail').textContent, card: document.querySelector('.show-card[data-id="infiltration-base"] .show-size').textContent }));
      eq([s.title, s.gl.live], [d.title, 1], 'infiltration-base, ' + width + ' px: opens with one WebGL context');
      const table = Base.sizes(d.version);
      eq(s.rows.map(r => r[0]), d.sizes, 'infiltration-base: the table shows the chosen rows');
      ok(s.rows.every(r => { const t = table.find(x => x.key === r[0]); return t.status === r[1] && r[2].startsWith([].concat(t.value).join(', ')) && r[3].startsWith({ text: 'given in the text', figure: 'read from a figure', chosen: 'chosen by us' }[t.status]) && (!t.page || r[3].includes('p.\u00a0' + t.page)); }),
        'infiltration-base: every size carries its source and page', s.rows);
      ok(new Set(s.rows.map(r => r[1])).size === 3, 'infiltration-base: all three kinds of source are shown');
      ok(/liquid A 26/.test(s.now) && /liquid B 26/.test(s.now) && /wall 13/.test(s.now), 'infiltration-base: 26, 26 and 13 channels', s.now);
      ok(s.rate.includes(rate.success + ' %') && s.rate.includes('p.\u00a0' + rate.successPage) && s.rate.includes(Base.successNote), 'infiltration-base: the success rate comes with its page and without a number of samples', s.rate);
      ok(/A\. Bayazeed/.test(s.cite) && /TU Kaiserslautern \(2020\)/.test(s.cite) && /not the original print file/.test(s.text), 'infiltration-base: the thesis is cited, and the drawing is called a drawing');
      ok(s.card.includes(size.join(' × ')) && s.scale.includes(size.join(' × ')), 'infiltration-base: the size is the one of base.js', s.card);
      await page.click('#base-wall');
      ok(/mix in 65 of 65/.test(await page.textContent('#base-now')) && (await page.getAttribute('#base-wall', 'aria-pressed')) === 'false', 'infiltration-base: without the wall all channels mix');
      await page.click('#base-wall'); await page.click('#base-cut');
      ok(/liquid A 26/.test(await page.textContent('#base-now')), 'infiltration-base: whole again, the wall sorts again');
      await page.evaluate(() => { const s = document.getElementById('base-way'); s.value = 30; s.dispatchEvent(new Event('input')); });
      await page.waitForTimeout(300);
      ok(/run through the tunnels/.test(await page.textContent('#stage')), 'infiltration-base: the slider goes back into the tunnels');
      eq(await sideways(page), 0, 'infiltration-base, ' + width + ' px: no sideways scroll');
      await page.evaluate(id => { document.getElementById('detail').dataset.live = ''; location.hash = '#model=' + id; }, E[0].id);
      await model(page, E[0].id, true);
      eq((await page.evaluate(() => window.__gl())).live, 1, 'infiltration-base: its context is gone when another model opens');
      eq(errs, [], 'infiltration-base, ' + width + ' px, ' + scheme + ': no console errors');
      await ctx.close();
    }
    const { ctx, page, errs } = await open(browser, { noWebgl: true, hash: '#model=' + d.id });
    await model(page, d.id, false);
    const f = await page.evaluate(() => { const c = document.querySelector('#stage .show-flat canvas'); return { w: c.width, label: c.getAttribute('aria-label'), note: document.querySelector('.show-flat-note').textContent, bar: document.querySelector('#stage .show-scale b').textContent }; });
    ok(f.w > 100 && f.label.includes(d.alt) && /no WebGL/.test(f.note) && / µm$/.test(f.bar), 'infiltration-base without WebGL: a flat drawing with a scale bar', f);
    eq(errs, [], 'infiltration-base without WebGL: no console errors');
    await ctx.close();
  }

  /* ---- a data file is missing: the page says so and throws nothing ---- */
  {
    const ctx = await browser.newContext();
    await ctx.route('**/showcase-data.js', r => r.abort());
    const page = await ctx.newPage(), errs = [];
    page.on('pageerror', e => errs.push(String(e)));
    await page.goto(URL_);
    await page.waitForTimeout(500);
    ok(await page.isVisible('#show-missing'), 'without its data the page says what is missing');
    eq(errs, [], 'without its data the page throws no script error');
    await ctx.close();
  }

  await browser.close();

  /* ---------------------------------------------------------- 4. the checks of the site --- */
  if (!QUICK) {
    const check = spawnSync('python3', [ROOT + 'tools/check.py', 'showcase'], { encoding: 'utf8' });
    ok(check.status === 0 && /No problems/.test(check.stdout), 'python3 tools/check.py showcase: no problems', (check.stdout || '').trim().slice(-300));
    const pages = spawnSync('node', [ROOT + 'tools/qa/pages.js'], { encoding: 'utf8', timeout: 900000 });
    const mine = (pages.stdout || '').split('\n').filter(l => /PROBLEM/.test(l) && /showcase\/index\.html/.test(l));
    eq(mine, [], 'node tools/qa/pages.js: the showcase page has no problem in any of its four layouts');
    ok(pages.status === 0, 'node tools/qa/pages.js: no page of the site has a problem', (pages.stdout || '').trim().split('\n').slice(-4).join(' | '));
  }

  console.log(passes + ' passed, ' + fails + ' failed');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.log('FAIL  the test itself stopped: ' + (e && e.stack || e)); console.log(passes + ' passed, ' + (fails + 1) + ' failed'); process.exit(1); });
