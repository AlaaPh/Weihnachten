// node tools/qa/test-showcase.js [--quick]   (run from anywhere; needs playwright)
// Tests of showcase/index.html from file://.
//
//  1. the data: every entry of assets/showcase-data.js names a paper of the group and a structure
//     of it in data/facts.json (the citation comes from data/papers.json, or from data/facts.json for
//     a thesis or a paper the library does not list); every script runs in GWL.run without errors and PrintSim.plan
//     reports no error-level finding; every structure of the data is either a model or has a
//     reason why it is none. The new models are measured in the simulator's field: open channels of
//     the stated radius, cores of the stated radius in a closed block, pits, waves and wedges;
//  2. the page: every "stated" value and quote on a card equals the entry in data/facts.json (by
//     paper id, structure and dimension), every setup value and quote too; the link to the print
//     lab carries the script; filters and the address round-trip; the search folds accents; a block
//     with channels opens cut open, a block with stronger cores opens clear, with its cores;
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
const LAB = (require(ROOT + 'assets/lab/group-waveguides.js'), require(ROOT + 'assets/lab/group-others.js'), require(ROOT + 'assets/lab/group.js'));
// the structure of the print lab an entry names, and whether the entry shows the very same job
const twinOf = e => e.lab ? LAB.get(e.lab) : null, sameJob = e => !!twinOf(e) && !!e.script && e.script.endsWith(twinOf(e).script);

let fails = 0, passes = 0;
function ok(cond, name, extra) {
  if (cond) { passes++; return; }
  fails++;
  console.log('FAIL  ' + name + (extra !== undefined ? '   -> ' + (typeof extra === 'string' ? extra : JSON.stringify(extra)) : ''));
}
function eq(a, b, name) { ok(JSON.stringify(a) === JSON.stringify(b), name, 'got ' + JSON.stringify(a) + ', expected ' + JSON.stringify(b)); }
const noAccent = s => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const groupsOf = p => p.group === 'both' ? ['rptu', 'kit'] : [p.group.toLowerCase()];
// the record a citation is made of: the one of the library, or the one of the facts
const citeOf = id => L.get(id) || F.get(id);
const fromBase64Url = code => Buffer.from(code.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8');
const dipIn = key => /dip/i.test(String(Sim.objectives[key].immersion));

/* ------------------------------------------------------------------ 1. the data, in node --- */
const E = SHOW.entries;
ok(E.length >= 12 && E.length <= 20, 'between 12 and 20 models', E.length);
eq(new Set(E.map(e => e.id)).size, E.length, 'the ids of the models are unique');
eq(E.filter(e => !groupsOf(F.get(e.paper)).includes('rptu')).map(e => e.id), [], 'every model redraws a structure from a publication of the group');
eq(E.map(e => e.kinds.includes('waveguide')).lastIndexOf(true), E.filter(e => e.kinds.includes('waveguide')).length - 1, 'the waveguides come first');
const RENDERS = (() => { const w = {}; new Function('window', fs.readFileSync(ROOT + 'assets/renders/index.js', 'utf8'))(w); return w.DLW_RENDERS; })();
for (const e of E) ok(!!RENDERS[e.id] && fs.existsSync(ROOT + RENDERS[e.id].small) && fs.existsSync(ROOT + RENDERS[e.id].large), e.id + ': has its picture');
const KINDS = new Set(SHOW.kinds.map(k => k[0]));
for (const k of KINDS) ok(E.some(e => e.kinds.includes(k)), 'kind "' + k + '" has a model');
const JOBS = new Map(), WHOLE = new Set();
for (const e of E) {
  const p = F.get(e.paper);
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
  // (the chiral woodpile of the print lab is another crystal, of 2022, and its name says so)
  if (e.lab) ok(!!twinOf(e) && (e.id === 'chiral-woodpile' ? twinOf(e).title.startsWith(e.title) && /The print lab holds another chiral woodpile/.test(e.what) : twinOf(e).title === e.title), e.id + ': the structure of the print lab it names exists and has the same name', twinOf(e) && [twinOf(e).title, e.title]);
  if (e.shape) { ok(!e.script && !e.sim && !e.lab, e.id + ': a drawn shape has no script'); continue; }      // its sizes are checked below
  ok(!!Sim.objectives[e.sim.objective] && !!Sim.resists[e.sim.resist], e.id + ': the presets exist', e.sim);
  // a job of the print lab marks its numbers in words (paper, thesis, read, chosen), a script of the showcase with STATED and CHOSEN
  const own = !sameJob(e);
  if (e.lab && !own) eq([e.sim.objective, e.sim.resist], [twinOf(e).objective, twinOf(e).resist], e.id + ': the presets are those of the print lab');
  ok(own ? /% STATED/.test(e.script) && /% CHOSEN/.test(e.script) : /%.*\b(paper|thesis)\b/.test(e.script) && /%.*\bchosen\b/.test(e.script), e.id + ': the script marks what is stated and what is chosen');
  // Every value a script line marks as CHOSEN must stand in the card's table "Chosen for the picture":
  // the number a variable or a command (LaserPower, ScanSpeed, ...) is set to, and every decimal fraction in any other marked line.
  {
    const table = e.chosen.map(c => c.join(' | ')).join('\n').replace(/(\d)[ \u00a0\u202f](?=\d{3}(?!\d))/g, '$1');
    const absent = [];
    for (const line of e.script.split('\n')) {
      const m = line.match(own ? /^(.*?)%\s*CHOSEN/ : /^(.*?\S.*?)%.*\bchosen\b/);
      if (!m) continue;
      const v = m[1].match(/^\s*(?:var \$\w+ =|[A-Z][A-Za-z]+) (\d+(?:\.\d+)?)\s*$/);
      if (!own && /^InvertZAxis/.test(m[1])) { if (!/dip-in|through the glass/i.test(table + ' ' + e.setup.map(k => p.setup[k].value).join(' '))) absent.push(line.trim()); continue; }   // a switch, not a length: the table says it in words
      const nums = v ? [v[1]] : /^\s*var /.test(m[1]) ? [] : (m[1].replace(/\$\w+/g, ' ').match(/(?<![\w.])\d+\.\d+/g) || []);
      for (const n of nums) if (!new RegExp('(?<![\\d.])' + n.replace('.', '\\.') + '(?!\\d|\\.\\d)').test(table)) absent.push(n + ' of "' + line.trim().slice(0, 50) + '"');
    }
    ok(absent.length === 0, e.id + ': every number of a CHOSEN line of the script is in the table of what was chosen', absent);
  }
  { // the first line of the script names its source: the authors, the year, and the DOI or (a thesis) the address
    const c = citeOf(e.paper), one = e.script.split('\n')[0], who = c.authors[0].split(' ').pop() + (c.authors.length > 1 ? ' et al. (' : ' (') + c.year + ')';
    ok(one.includes(who) && (c.doi ? one.includes('doi:' + c.doi) : !!c.url && c.url.includes(one.split(', ').pop())), e.id + ': the first line of the script names its source as the data does', one);
  }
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
  if (f.resolved !== false && job.segments.length <= 20000) {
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
  // PrintSim 1.2 with memory "fade" (the default, owner's decision of 2026-12-18): neighbouring lines written milliseconds apart add
  // their net doses. What the cards say about joining is checked against the simulator's field, not only against line widths.
  ok(Sim.model({ objective: '63x', resist: 'ip-dip' }).memory === 'fade', 'the simulator\'s default memory is "fade", as the cards assume');
  const fieldOf = (id, box, cells) => { const f = Sim.field(JOBS.get(id), { box, cells }); f.addUntil(Infinity); return f; };
  const entry = id => E.find(e => e.id === id), D = Math.PI / 180;
  // the numbers of a stated value: "ax,ay = 1.3 and 0.6 µm" -> [1.3, 0.6]
  const stated = (id, dim) => { const e = entry(id); return (F.get(e.paper).structures.find(s => s.name === e.structure).dimensions[dim].value.replace(/(\d),(\d)/g, '$1.$2').match(/\d+(?:\.\d+)?/g) || []).map(Number); };
  // the whole job in one field, as fine as the player draws it at best
  const FIELDS = new Map();
  const whole = id => { if (!FIELDS.has(id)) { const job = JOBS.get(id), f = Sim.field(job, { box: job.fieldBox, maxCells: 2500000, maxSide: 600 }); f.addUntil(Infinity); FIELDS.set(id, f); } return FIELDS.get(id); };
  // from (x, y) outwards: the mean distance at which the net dose crosses `level`, at the height z; `sx`, `sy` stretch the circle, `turn` turns it
  const edge = (f, x, y, z, level, o) => {
    const up = f.sample(x, y, z) >= level, s = Object.assign({ sx: 1, sy: 1, turn: 0 }, o), all = [];
    for (let k = 0; k < 36; k++) {
      const u = s.sx * Math.cos(k * 10 * D), v = s.sy * Math.sin(k * 10 * D), c = Math.cos(s.turn * D), n = Math.sin(s.turn * D), dx = u * c - v * n, dy = u * n + v * c;
      let r = 0; while (r < 4 && (f.sample(x + r * dx, y + r * dy, z) >= level) === up) r += 0.01;
      all.push(r);
    }
    return { mean: all.reduce((a, b) => a + b) / 36, min: Math.min(...all), max: Math.max(...all) };
  };
  // no resist left liquid inside: every place below the threshold is joined to the outside
  const closedVoids = f => {
    const [nx, ny, nz] = f.dims, n = nx * ny * nz, seen = new Uint8Array(n), stack = [];
    const put = i => { if (!seen[i] && f.data[i] < 1) { seen[i] = 1; stack.push(i); } };
    for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) if (!i || !j || i === nx - 1 || j === ny - 1 || k === nz - 1) put(i + nx * (j + ny * k));
    while (stack.length) { const q = stack.pop(), i = q % nx, j = (q / nx | 0) % ny, k = q / nx / ny | 0; if (i) put(q - 1); if (i < nx - 1) put(q + 1); if (j) put(q - nx); if (j < ny - 1) put(q + nx); if (k) put(q - nx * ny); if (k < nz - 1) put(q + nx * ny); }
    let left = 0; for (let q = 0; q < n; q++) if (f.data[q] < 1 && !seen[q]) left++;
    return left;
  };
  { // helical-block: open channels of the stated radius in one solid block; what the card says about turn and lean
    const C = require(ROOT + 'assets/lab/channels.js'), e = entry('helical-block'), d = C.design({ set: 'strong', cols: 4, rows: 4, height: 11 });
    const [a, R, Z, r] = stated('helical-block', 0);
    eq([a, R, Z, r], [1.4, 0.89, 85, 0.49], 'helical-block: the sizes the paper states');
    ok(e.script === d.script() && d.count === 16, 'helical-block: the script is the one of the block writer, with 16 channels');
    const s = C.simulate(d); s.field.addUntil(Infinity);
    const look = C.check(d, s.field);
    ok(look.ok && look.channels.length === 16 && Math.abs(look.radius.mean - r) < 0.012, 'helical-block: sixteen open channels of the stated radius in one solid block', look.radius);
    // the channels turn from the top of the grid to the top of the block, 11 µm: 360° · height / pitch
    const at = z => d.channels[0].at(z), low = at(d.block[0][2]), high = at(d.block[1][2]), lean = Math.hypot(high[0] - low[0], high[1] - low[1]);
    ok(Math.abs(360 * 11 / Z - 47) < 1 && /turns by 47°/.test(ch('helical-block')) && Math.abs(lean - 0.7) < 0.06 && /leans by about 0\.7 µm/.test(ch('helical-block')), 'helical-block: turn and lean are as the card says', [360 * 11 / Z, lean]);
    const near = Math.min(...d.channels.slice(1).map(q => Math.hypot(q.at(5)[0] - d.channels[0].at(5)[0], q.at(5)[1] - d.channels[0].at(5)[1])));
    ok(Math.abs(near - a) < 1e-6 && /distance between nearest neighbours/.test(ch('helical-block')), 'helical-block: the nearest channel is a = 1.40 µm away', near);
    // the first cut runs through a channel: somewhere on the plane x = 0.55 there is a channel's axis
    ok(e.cut.axis === 'x' && d.channels.some(q => Math.abs(q.at(5.5)[0] - e.cut.at) < 0.3), 'helical-block: the cut goes through a row of channels', e.cut);
  }
  { // ssh-chain: nine open channels, long and short distances in turn, the middle one off the line by the stated swing
    const f = whole('ssh-chain'), [r] = stated('ssh-chain', 0), [short] = stated('ssh-chain', 1), [long] = stated('ssh-chain', 2), [swing] = stated('ssh-chain', 3), z = 4;
    const xs = [0]; for (let i = 1; i <= 4; i++) xs.push(xs[i - 1] + (i % 2 ? long : short));
    const sites = xs.slice(1).map(x => -x).reverse().concat(xs).map(x => [x, x === 0 ? 1 : 0]);
    const sign = f.sample(0, swing, z) < 1 ? 1 : -1, got = sites.map(([x, mid]) => edge(f, x, mid * sign * swing, z, 1));
    ok(got.every(g => Math.abs(g.mean - r) < 0.03 && g.max < r + 0.12), 'ssh-chain: nine channels of the stated radius, at the stated distances', got.map(g => +g.mean.toFixed(3)));
    ok(f.sample(0, 0, z) >= 1, 'ssh-chain: the place on the line of the row, where the middle channel is not, is solid', f.sample(0, 0, z));
    ok(sites.every(([x, mid]) => [0.9, 2, 4, 6].every(h => f.sample(x, mid * sign * swing, h) < 1)), 'ssh-chain: every channel is open from the grid to the top');
    eq(closedVoids(f), 0, 'ssh-chain: no liquid resist is shut in'); eq(entry('ssh-chain').cut, { axis: 'y', at: 0 }, 'ssh-chain: cut open along the row');
  }
  { // quadrupole: 2 x 2 cells of round and oval channels in a round tower with a strong ring; the thinnest wall is the one the card names
    const e = entry('quadrupole'), f = whole('quadrupole'), [ax, ay] = stated('quadrupole', 0), [r] = stated('quadrupole', 1), [strong, weak] = stated('quadrupole', 2);
    const holes = []; { // the channels are found in the field: round flood of the open places at half height
      const [nx, ny] = f.dims, k = Math.round((3 - f.box[0][2]) / f.cell[2]), seen = new Uint8Array(nx * ny), low = q => f.data[q + nx * ny * k] < 1;
      for (let q0 = 0; q0 < nx * ny; q0++) { if (seen[q0] || !low(q0)) continue; const st = [q0], me = []; seen[q0] = 1; let rim = false;
        while (st.length) { const q = st.pop(), i = q % nx, j = q / nx | 0; me.push([f.box[0][0] + i * f.cell[0], f.box[0][1] + j * f.cell[1]]); if (!i || !j || i === nx - 1 || j === ny - 1) { rim = true; continue; }
          for (const w of [q - 1, q + 1, q - nx, q + nx]) if (!seen[w] && low(w)) { seen[w] = 1; st.push(w); } }
        if (!rim) { const n = me.length, x = me.reduce((a, p) => a + p[0], 0) / n, y = me.reduce((a, p) => a + p[1], 0) / n; holes.push({ x, y, area: n * f.cell[0] * f.cell[1] }); } } }
    const oval = holes.filter(h => h.area > 1.6), round = holes.filter(h => h.area <= 1.6);
    eq([oval.length, round.length], [8, 8], 'quadrupole: eight oval channels and eight round ones');
    { // the tower: round, 6.1 µm in radius; above the strong ring the dose is higher than inside; at the foot there are openings
      const jb = JOBS.get('quadrupole'), rim = edge(f, 0, 0, 3.6, 1).max, powers = [...new Set(jb.segments.map(g => g.power))].sort((p, q) => p - q);
      const strongAt = Math.min(...jb.segments.filter(g => g.power === powers[1] && Math.min(g.a[2], g.b[2]) > 1.3).map(g => Math.min(Math.hypot(g.a[0], g.a[1]), Math.hypot(g.b[0], g.b[1]))));
      const out = [0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330].map(t => { let q = 7; while (q > 4 && f.sample(q * Math.cos(t * D), q * Math.sin(t * D), 3.6) < 1) q -= 0.01; return q; });
      ok(out.every(q => Math.abs(q - 6.15) < 0.15), 'quadrupole: the tower is round and 6.1 µm in radius', out.concat(rim));
      ok(powers.length === 2 && strongAt > 5.4 && ch('quadrupole').includes(powers[0] + ' % in the tower and ' + powers[1] + ' % in the ring'), 'quadrupole: only the ring is written with more power, and the card names both', [powers, strongAt]);
      let gaps = 0, was = null, first = null; for (let t = 0; t <= 720; t++) { const v = f.sample(5.85 * Math.cos(t / 2 * D), 5.85 * Math.sin(t / 2 * D), 0.6) >= 1; if (first === null) first = v; if (was === true && !v) gaps++; was = v; }
      eq(gaps, 8, 'quadrupole: eight openings at the foot');
    }
    ok(oval.every(h => Math.abs(h.area / (Math.PI * ax * ay) - 1) < 0.08) && round.every(h => Math.abs(h.area / (Math.PI * r * r) - 1) < 0.1), 'quadrupole: the channels have the stated half axes and radius', holes.map(h => +h.area.toFixed(2)));
    // each oval channel has a round one at the distance inside a cell and one at the distance between cells (or stands at the rim)
    const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y), near = (d) => oval.every(o => round.some(q => Math.abs(dist(o, q) - d) < 0.06));
    ok(near(weak) && oval.filter(o => round.some(q => Math.abs(dist(o, q) - strong) < 0.06)).length >= 4, 'quadrupole: 2.1 µm inside a cell, 1.6 µm between two cells');
    // the wall between a round and an oval channel that is 1.6 µm away, across the short axis or at 45°: from the stated sizes
    let wall = Infinity; for (const turn of [0, 90, 45]) for (let k = 0; k < 720; k++) { const u = ax * Math.cos(k / 2 * D), v = ay * Math.sin(k / 2 * D), c = Math.cos(turn * D), n = Math.sin(turn * D); if (turn === 45) wall = Math.min(wall, Math.hypot(u * c - v * n - strong, u * n + v * c) - r); }
    ok(Math.abs(wall - 0.23) < 0.03 && /only 0\.23 µm \(computed from the stated sizes\)/.test(e.materialNote), 'quadrupole: the thinnest wall is the one the card names', wall);
    eq(closedVoids(f), 0, 'quadrupole: no liquid resist is shut in');
  }
  // the two models written with two powers: one closed block, and in it cores of the stated radius at the level the page draws
  for (const [id, sites] of [['zigzag', () => { const [d] = stated('zigzag', 1), [t] = stated('zigzag', 3); return [-2, -1, 0, 1, 2].map((k, i) => [k * d * Math.cos(t * D), (i % 2 ? 1 : -1) * d / 2 * Math.sin(t * D)]); }],
    ['diamond-chain', () => { const [d] = stated('diamond-chain', 1), h = d / Math.SQRT2; return [[-h, 0], [0, h], [0, -h], [h, 0]]; }]]) {
    const e = entry(id), f = whole(id), [r] = stated(id, 0), L4 = e.cores.level, z = 2;
    let at = sites(); if (!at.every(q => f.sample(q[0], q[1], z) > L4)) at = at.map(q => [q[0], -q[1]]);
    const got = at.map(q => edge(f, q[0], q[1], z, L4));
    ok(got.every(g => Math.abs(g.mean - r) < 0.05), id + ': every core has the stated radius ' + r + ' µm at the level the page draws', got.map(g => +g.mean.toFixed(3)));
    // the field away from the edges of the block: cores far above the level, the block between 1 and the level
    const b = f.box; let coreMin = Infinity, blockMin = Infinity, blockMax = 0;
    const jb = JOBS.get(id).bounds;
    for (let x = jb[0][0] + 0.3; x < jb[1][0] - 0.3; x += 0.11) for (let y = jb[0][1] + 0.3; y < jb[1][1] - 0.3; y += 0.11) for (const h of [0.4, 2.2, 4.1, 6.4]) {
      const near = Math.min(...at.map(q => Math.hypot(x - q[0], y - q[1]))), v = f.sample(x, y, h);
      if (near < r - 0.3) coreMin = Math.min(coreMin, v); else if (near > r + 0.3) { blockMin = Math.min(blockMin, v); blockMax = Math.max(blockMax, v); }
    }
    ok(blockMin >= 1 && blockMax < 0.75 * L4 && coreMin > 1.25 * L4, id + ': the block between the cores is solid, and the level lies clearly between block and cores', { blockMin, blockMax, coreMin });
    eq(closedVoids(f), 0, id + ': no liquid resist is shut in');
    { const tall = JOBS.get(id).bounds[1][2]; ok(tall / (2 * r) > 1.9, id + ': the piece is higher than its cores are thick, so that they look like channels for light and not like coins', tall / (2 * r)); }
    const powers = [...new Set(JOBS.get(id).segments.map(g => g.power))].sort((a, c) => a - c);
    ok(powers.length === 2 && powers[0] < e.cores.power && powers[1] > e.cores.power && ch(id).includes(powers[0] + ' % around the cores and ' + powers[1] + ' % in them'), id + ': two powers, and the card names them', powers);
    ok(/belong to its own laser/.test(ch(id)) && /page draws the block clear/.test(e.materialNote), id + ': the card keeps the powers of the paper apart from those of the simulator');
  }
  { // y-splitter: the arms end 10 µm apart, one guide before the fork, nothing shut in, the steepest angle as the card says
    const e = entry('y-splitter'), f = whole('y-splitter'), [far] = stated('y-splitter', 1), b = JOBS.get('y-splitter').bounds, z = 0.4;
    const runs = x => { const at = []; let on = 0; for (let y = b[0][1] - 0.5; y <= b[1][1] + 0.5; y += 0.02) { const v = f.sample(x, y, z) >= 1; if (v && !on) at.push([y, y]); if (v) at[at.length - 1][1] = y; on = v; } return at; };
    const one = runs(b[0][0] + 2), two = runs(b[1][0] - 1);
    ok(one.length === 1 && two.length === 2 && Math.abs((two[1][0] + two[1][1] - two[0][0] - two[0][1]) / 2 - far) < 0.05, 'y-splitter: one guide becomes two, 10 µm apart', [one, two]);
    ok([one[0], two[0], two[1]].every(q => Math.abs(q[1] - q[0] - 1) < 0.1), 'y-splitter: each guide is about 1 µm wide', [one, two]);
    { const left = closedVoids(f) * f.cell[0] * f.cell[1] * f.cell[2]; ok(left < 0.005, 'y-splitter: no liquid resist is shut in (at most a few cells of the grid, less than 0.005 µm³)', left); }
    const steep = Math.atan(far / 2 * Math.PI / 2 / 25) / D * 2;
    ok(Math.abs(steep - 35) < 1 && /35° at its steepest/.test(ch('y-splitter')), 'y-splitter: the angle the card names follows from the curve', steep);
  }
  { // waveguide-couplers: the arch stands on the glass with its end, and the guide lies on the glass (light goes in through the glass)
    const f = whole('waveguide-couplers'), [r] = stated('waveguide-couplers', 0), [high] = stated('waveguide-couplers', 1), [way] = stated('waveguide-couplers', 2), job = JOBS.get('waveguide-couplers'), b = job.bounds;
    const run = x => { const at = []; let on = 0; for (let z = 0.02; z <= 7; z += 0.02) { const v = f.sample(x, 0, z) >= 1; if (v && !on) at.push([z, z]); if (v) at[at.length - 1][1] = z; on = v; } return at; };
    const foot = run(0), top = run(r), end = run(r + way + 2), half = run(r + way / 2);
    ok(foot.length === 1 && foot[0][0] < 0.1 && foot[0][1] > 1, 'waveguide-couplers: the end of the arch stands upright on the glass', foot);
    ok(top.length === 1 && Math.abs(top[0][1] - high) < 0.15 && Math.abs(top[0][1] - top[0][0] - 1) < 0.15, 'waveguide-couplers: the arch is as high as stated, and free below', top);
    ok(end.length === 1 && end[0][0] < 0.1 && Math.abs(end[0][1] - 1) < 0.15, 'waveguide-couplers: the guide lies on the glass, about 1 µm high', end);
    ok(half.length === 1 && Math.abs((half[0][0] + half[0][1]) / 2 - 0.5 - r / 2) < 0.1, 'waveguide-couplers: half way down it is at half the height, as a cos² curve is', half);
    ok(Math.min(...job.segments.map(g => Math.min(g.a[0], g.b[0]))) > -1.6 && Math.max(...job.segments.filter(g => Math.max(g.a[2], g.b[2]) > 4).map(g => Math.min(g.a[0], g.b[0]))) < r + way / 2 + 0.5, 'waveguide-couplers: no end of the guide points up', b);
    { const left = closedVoids(f) * f.cell[0] * f.cell[1] * f.cell[2]; ok(left < 0.05, 'waveguide-couplers: almost no liquid resist is shut in (less than 0.05 µm³ in all)', left); }
  }
  { // slab-in-woodpile: the plate is as thick as stated and lies in the middle; the whole crystal is 10 µm high
    const f = whole('slab-in-woodpile'), at = []; let on = 0;
    for (let z = 0.05; z < 11; z += 0.02) { const v = f.sample(0.5, 0.5, z) >= 1; if (v && !on) at.push([z, z]); if (v) at[at.length - 1][1] = z; on = v; }
    const plate = at.filter(q => q[0] < 6.3 && q[1] > 6.3);
    ok(plate.length === 1 && Math.abs(plate[0][1] - plate[0][0] - 1) < 0.12, 'slab-in-woodpile: between the rods one meets the closed plate, 1 µm thick', at);
    const high = Math.max(...JOBS.get('slab-in-woodpile').segments.map(g => Math.max(g.a[2], g.b[2]) + g.height / 2));
    ok(Math.abs(high - 10) < 0.15 && /10 µm high/.test(ch('slab-in-woodpile')), 'slab-in-woodpile: the crystal is 10 µm high, as the card says', high);
    const mid = JOBS.get('slab-in-woodpile').segments.filter(g => { const z = (g.a[2] + g.b[2]) / 2; return z > 4.05 && z < 4.55 && Math.abs(g.a[0] - g.b[0]) < 1e-6; }).map(g => Math.round(g.a[0])), rods = new Set(mid).size;
    ok(rods > 5 && ch('slab-in-woodpile').includes('Size of the model | ' + rods + ' rods wide (') && entry('slab-in-woodpile').section.includes('only ' + rods + ' rods'), 'slab-in-woodpile: the card counts the rods that are there', rods);
  }
  { // silver-helices: the wire is round and as thick as the line that the paper measured on another helix (figure 2d), and the page says so
    const helix = entry('silver-helices'), size = F.get(helix.paper).structures.find(s => s.name === helix.structure).dimensions[3];
    ok(/another helix/.test(size.what) && /^From the close-up of the helix \(Fig\. 2d\) that toppled/.test(size.quote) && /another helix/.test(helix.uses.find(u => u.dim === 3).as), 'silver-helices: the thickness is marked as measured on another helix', size);
    const [thick] = stated('silver-helices', 3), slope = Math.atan(3 / (3 * Math.PI)), c = [20 - 1.5, 20, 1.6];                    // half a turn up the first helix
    const f = fieldOf('silver-helices', [[c[0] - 0.8, c[1] - 0.6, c[2] - 0.8], [c[0] + 0.8, c[1] + 0.6, c[2] + 0.8]], [64, 48, 64]), rr = [];
    for (let k = 0; k < 24; k++) { const u = Math.cos(k * 15 * D), v = Math.sin(k * 15 * D); let q = 0; while (q < 0.7 && f.sample(c[0] + q * u, c[1] + q * v * Math.sin(slope), c[2] + q * v * Math.cos(slope)) >= 1) q += 0.005; rr.push(q); }
    const mean = rr.reduce((a, b) => a + b) / 24;
    ok(Math.abs(2 * mean - thick) < 0.06 && Math.max(...rr) / Math.min(...rr) < 1.2, 'silver-helices: the wire is round and about 0.76 µm thick', [thick, 2 * mean, Math.min(...rr), Math.max(...rr)]);
  }
  { // photon-chain: 20 pillars in each row; ten pairs in one, single ends in the other
    const f = whole('photon-chain'), [r] = stated('photon-chain', 1), job = JOBS.get('photon-chain'), b = job.bounds, z = 0.2, rows = new Map();
    for (const g of job.segments) for (const q of [g.a, g.b]) { const k = q[1] < (b[0][1] + b[1][1]) / 2 ? 0 : 1, w = rows.get(k) || [Infinity, -Infinity]; w[0] = Math.min(w[0], q[1]); w[1] = Math.max(w[1], q[1]); rows.set(k, w); }
    const cy = [0, 1].map(k => (rows.get(k)[0] + rows.get(k)[1]) / 2), x0 = b[0][0] - 0.13 + r;
    // the pillars touch in a pair: count the pieces along the middle of a row, and how long each is
    const pieces = cy.map(y => { const at = []; let on = 0; for (let x = b[0][0] - 1; x <= b[1][0] + 1; x += 0.01) { const v = f.sample(x, y, z) >= 1; if (v && !on) at.push([x, x]); if (v) at[at.length - 1][1] = x; on = v; } return at.map(q => q[1] - q[0]); });
    const pairs = pieces.find(q => q.length === 10), ends = pieces.find(q => q.length === 11);
    ok(!!pairs && pairs.every(w => Math.abs(w - 1 - 2 * r) < 0.1), 'photon-chain: one row has ten pairs, 1.0 µm from middle to middle', pieces.map(q => q.length));
    ok(!!ends && [0, 10].every(k => Math.abs(ends[k] - 2 * r) < 0.1) && ends.slice(1, 10).every(w => Math.abs(w - 1 - 2 * r) < 0.1), 'photon-chain: the other row has one single pillar at each end and nine pairs', ends);
    const one = edge(f, x0, cy[pieces.indexOf(ends)], z, 1);
    ok(Math.abs(one.mean - r) < 0.02, 'photon-chain: a pillar has the stated radius', one);
    ok(/read from a picture/.test(ch('photon-chain')) && /± 0\.15 µm/.test(ch('photon-chain')) && Math.abs(x0 - 20) < 1, 'photon-chain: the card says that the distances are read from a picture');
  }
  // the three test surfaces: the height of the hardened polymer at a place, read in the field
  const topAt = (f, x, y) => { let z = f.box[1][2]; while (z > 0 && f.sample(x, y, z) < 1) z -= 0.01; return z; };
  { // cross-grating: a pit is as wide and as deep as stated, and the walls between are as wide as stated
    const f = whole('cross-grating'), [pit] = stated('cross-grating', 0), [deep] = stated('cross-grating', 1), [wall] = stated('cross-grating', 2);
    const high = topAt(f, 0, 0), floor = topAt(f, 5, 5);
    ok(Math.abs(high - floor - deep) < 0.1 && Math.abs(high - 4) < 0.1, 'cross-grating: the pits are as deep as stated', [high, floor]);
    const half = (dx, dy) => { let r = 0; while (r < 6 && f.sample(5 + r * dx, 5 + r * dy, 2.5) < 1) r += 0.01; return r; };
    ok(Math.abs(half(1, 0) + half(-1, 0) - pit) < 0.16 && Math.abs(half(0, 1) + half(0, -1) - pit) < 0.16, 'cross-grating: a pit is 6 µm wide, along x and along y', [half(1, 0) + half(-1, 0), half(0, 1) + half(0, -1)]);
    ok(Math.abs(10 - pit - wall) < 1e-9 && [[5, 5], [-5, 5], [5, -5], [-5, -5]].every(q => f.sample(q[0], q[1], 2.5) < 1) && f.sample(0, 5, 2.5) >= 1, 'cross-grating: four pits, a wall between them');
    eq(closedVoids(f), 0, 'cross-grating: no liquid resist is shut in');
  }
  { // radial-sine: a tip of half the height in the middle, a valley at a quarter of a period, the ring at three quarters
    const f = whole('radial-sine'), [period] = stated('radial-sine', 0), [deep] = stated('radial-sine', 1);
    const h = [0, period / 4, period / 2, 3 * period / 4].map(r => topAt(f, r, 0)), want = [2.5, 1, 2.5, 4];
    ok(h.every((v, k) => Math.abs(v - want[k]) < 0.2) && Math.abs(want[3] - want[1] - deep) < 1e-9, 'radial-sine: the surface follows the stated wave', h);
    ok(Math.abs(Math.atan(Math.PI * deep / period) / D - 43.3) < 0.2, 'radial-sine: the steepest slope follows from the two sizes', Math.atan(Math.PI * deep / period) / D);
    eq(closedVoids(f), 0, 'radial-sine: no liquid resist is shut in');
  }
  { // siemens-star: sixteen wedges around the middle, as high as stated
    const f = whole('siemens-star'), [n] = stated('siemens-star', 0), [deep] = stated('siemens-star', 1); let ups = 0, was = null, first = null;
    for (let k = 0; k <= 1440; k++) { const v = f.sample(5 * Math.cos(k / 4 * D), 5 * Math.sin(k / 4 * D), 1.6) >= 1; if (first === null) first = v; if (was === false && v) ups++; was = v; }
    eq(ups, n, 'siemens-star: sixteen raised wedges on a circle around the middle');
    const mid = 360 / n / 4, a = topAt(f, 5 * Math.cos(mid * D), 5 * Math.sin(mid * D)), b = topAt(f, 5 * Math.cos(-mid * D), 5 * Math.sin(-mid * D));
    ok(Math.abs(Math.abs(a - b) - deep) < 0.15, 'siemens-star: a wedge is as high above the floor as stated', [a, b]);
    // the edges are straight: at every distance from the middle an edge lies on its ray
    const off = []; for (const q of [6, 9, 12, 15, 18]) for (let k = 0; k < 2 * n; k++) { const t0 = k * 180 / n * D; let best = 9; for (let d = -0.4; d <= 0.4; d += 0.02) { const u = f.sample(q * Math.cos(t0) - d * Math.sin(t0), q * Math.sin(t0) + d * Math.cos(t0), 1.6), v = f.sample(q * Math.cos(t0) - (d + 0.02) * Math.sin(t0), q * Math.sin(t0) + (d + 0.02) * Math.cos(t0), 1.6); if ((u >= 1) !== (v >= 1) && Math.abs(d) < Math.abs(best)) best = d; } off.push(best); }
    ok(off.every(d => Math.abs(d) < 0.16), 'siemens-star: the edges of the wedges are straight and point to the middle', off.map(d => +d.toFixed(2)));
    const jb = JOBS.get('siemens-star').bounds; ok(Math.abs(jb[1][0] - jb[0][0] - 40) < 0.5, 'siemens-star: the star is 40 µm wide', jb);
  }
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
// the drawn shape (the antenna on the fibre tip): every stated size stands in its outlines
{
  const drawn = E.filter(e => e.shape); eq(drawn.map(e => e.id), ['omega-antenna'], 'one model is drawn from outlines');
  const e = drawn[0], dims = F.get(e.paper).structures.find(s => s.name === e.structure).dimensions.map(d => (d.value.match(/\d+(?:\.\d+)?/g) || []).map(Number));
  const part = re => e.shape.parts.filter(q => re.test(q.name)), pts = q => q.outline.flat(), far = (q, x = 0, y = 0) => pts(q).map(v => Math.hypot(v[0] - x, v[1] - y));
  for (const q of e.shape.parts) for (const o of q.outline) {
    let left = true, area = 0; for (let i = 0; i < o.length; i++) { const v = o[i], w = o[(i + 1) % o.length]; area += (v[0] * w[1] - w[0] * v[1]) / 2; }
    if (!(area > 0)) left = false;
    for (let i = 0; i < o.length; i++) { const a = o[i], b = o[(i + 1) % o.length], c = o[(i + 2) % o.length]; if ((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]) < -0.5) left = false; }
    ok(left && q.z[1] > q.z[0], 'omega-antenna: an outline of "' + q.name + '" is convex and runs counter-clockwise');
  }
  const [ring] = part(/^ring/), [strips] = part(/^strips/), [clad] = part(/^cladding/), [core] = part(/^core/), [wires] = part(/wires/), near = (a, b, t) => Math.abs(a - b) <= t;
  ok(near(2 * Math.max(...far(ring)), dims[0][0], 0.1) && near(2 * Math.min(...far(ring)), dims[0][1], 0.1), 'omega-antenna: the ring has the stated diameters');
  const low = pts(ring).filter(v => v[1] < 0 && near(Math.hypot(...v), 60, 0.1)).map(v => v[0]);
  ok(near(Math.min(...low.filter(x => x > 0)) - Math.max(...low.filter(x => x < 0)), dims[1][0], 0.1), 'omega-antenna: the gap has the stated width');
  const len = k => { const x = strips.outline[k].map(v => Math.abs(v[0])); return Math.max(...x) - Math.min(...x); };
  ok(near(len(0), dims[2][0], 8) && near(len(1), dims[2][1], 8), 'omega-antenna: the two strips have the stated lengths, within the reading error', [len(0), len(1)]);
  eq([ring.z, strips.z], [[0, dims[4][0]], [0, dims[4][0]]], 'omega-antenna: the silver is as thick as stated');
  ok(wires.outline.every(o => { const x = o.map(v => v[0]); return near(Math.max(...x) - Math.min(...x), dims[5][0], 0.1); }) && near(2 * Math.max(...far(clad)), dims[6][0], 0.1) && near(2 * Math.max(...far(core)), dims[6][1], 0.1), 'omega-antenna: wires, cladding and core have the stated diameters');
}
// every structure of the data: a model, or a reason
{
  const shown = new Set(E.map(e => e.paper + '|' + e.structure)), listed = new Map();
  let dupes = 0, unknown = 0;
  for (const o of SHOW.omitted) for (const it of o.items || []) {
    const k = it.slice(0, 2).join('|');
    if (listed.has(k) || shown.has(k)) dupes++;
    listed.set(k, o.reason);
    if (!F.has(it[0]) || !F.get(it[0]).structures.some(s => s.name === it[1])) unknown++;
  }
  eq(dupes, 0, 'no structure is listed twice among the reasons, or listed although it is a model');
  { const other = SHOW.omitted.find(o => o.reason === 'Made by another group').items.filter(it => (L.get(it[0]) || F.get(it[0])).group === 'RPTU');
    eq(other, [], 'nothing of the von Freymann group is listed as made by another group'); }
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
// the links to models that were taken out lead to the model that took their place
for (const [old, now] of Object.entries(SHOW.moved || {})) ok(!E.some(e => e.id === old) && E.some(e => e.id === now), 'the old address of "' + old + '" leads to a model that exists', now);
eq(SHOW.moved && SHOW.moved['helical-waveguides'], 'helical-block', 'the old bundles of lines lead to the block with the channels');
// what must be cut open or drawn clear is
for (const e of E) {
  if (e.cut) { const b = JOBS.get(e.id).bounds, k = 'xyz'.indexOf(e.cut.axis); ok(k >= 0 && e.cut.at > b[0][k] && e.cut.at < b[1][k], e.id + ': the cut lies inside the model', [e.cut, b]); ok(/cut/i.test(e.alt) && /cut open/.test(e.chosen.map(c => c.join(' | ')).join('\n')), e.id + ': the words of the card say that the picture is cut open'); }
  if (e.cores) ok(new Set(JOBS.get(e.id).segments.map(g => g.power)).size > 1 && /clear/.test(e.alt) && /blue/.test(e.alt), e.id + ': the words of the card name the clear block and the blue cores');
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
const expectIds = (kind, q) => ALL.filter(e => {
  if (e.version) return (!kind || e.kinds.includes(kind)) && (!q || noAccent(q).split(/\s+/).every(w =>
    noAccent([e.title, e.what, e.alt, e.citation.names, e.citation.title, e.citation.where, e.kinds.map(k => SHOW.kinds.find(x => x[0] === k)[1]).join(' ')].join(' ')).includes(w)));
  const lib = citeOf(e.paper);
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
      structures: String(ALL_STRUCTURES), read: String(FACTS.length) }, 'the numbers of the introduction come from the data');
    { // the numbers written into the page itself, shown before the scripts ran, are the same
      const html = fs.readFileSync(ROOT + 'showcase/index.html', 'utf8'), typed = {};
      for (const m of html.matchAll(/data-n="(\w+)">(\d+)</g)) (typed[m[1]] = typed[m[1]] || new Set()).add(m[2]);
      eq(Object.fromEntries(Object.entries(typed).map(([k, v]) => [k, [...v].join()])), intro, 'the numbers typed into the page are the ones of the data');
    }
    eq(await page.textContent('h1'), 'Structures of the group', 'the title of the page');
    eq(await page.evaluate(() => +document.getElementById('missing-list').dataset.total), ALL_STRUCTURES - E.length, 'every structure without a model stands under a reason');
    eq(await page.evaluate(() => [...document.querySelectorAll('#missing-list a[href*="lab/index.html#example="]')].map(a => [a.closest('details').querySelector('summary b').textContent, a.closest('li').dataset.paper, a.getAttribute('href').split('=')[1], !!window.DLWGroup.get(a.getAttribute('href').split('=')[1])])),
      [['Shown in the print lab', 'W4417326929', 'photon-paraboloid', true]], 'a structure that is drawn in the print lab only leads there');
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
      const p = F.get(e.paper), s = p.structures.find(x => x.name === e.structure), lib = citeOf(e.paper);
      await page.evaluate(id => { document.getElementById('detail').dataset.live = ''; location.hash = '#model=' + id; }, e.id);
      await model(page, e.id, true);
      if (e.shape) { // drawn from its outlines: the table of the paper, no script, no link to the print lab
        const x = await page.evaluate(() => { const det = document.getElementById('detail'); return { title: det.querySelector('#detail-h').textContent, rows: Array.from(det.querySelectorAll('table.stated tbody tr')).map(tr => [+tr.dataset.dim, tr.querySelector('.show-value').textContent]),
          lab: !!det.querySelector('#show-open-lab, #detail-script, #detail-sim'), text: det.textContent, scale: det.querySelector('.show-scale-note').textContent, stage: document.getElementById('stage').textContent, gl: window.__gl(),
          words: (document.getElementById(det.querySelector('#stage canvas').getAttribute('aria-describedby')) || {}).textContent, size: document.querySelector('.show-card[data-id="' + det.dataset.id + '"] .show-size').textContent }; });
        eq([x.title, x.lab, x.gl.live], [e.title, false, 1], e.id + ': opens with its title, without a script and without a link to the print lab');
        eq(x.rows, e.uses.map(u => [u.dim, s.dimensions[u.dim].value]), e.id + ': the table shows the stated sizes of data/facts.json');
        const lo = Math.min(...e.shape.parts.filter(q => q.look === 'wire').flatMap(q => q.outline.flat()).map(v => v[0])), hi = Math.max(...e.shape.parts.filter(q => q.look === 'wire').flatMap(q => q.outline.flat()).map(v => v[0]));
        ok(x.size === 'Model: ' + (hi - lo).toFixed(0) + ' × 200 × 5 µm' && x.scale.includes((hi - lo).toFixed(0) + ' × 200 × 5 µm'), e.id + ': the size on the card is that of its outlines', [x.size, x.scale]);
        ok(/drawn from the sizes of the paper/.test(x.stage) && /not calculated by the simulator/.test(x.text) && x.words === e.alt && e.chosen.every(c => x.text.includes(c[0])), e.id + ': the card says that it is a drawing', x.stage);
        continue;
      }
      const d = await page.evaluate(async (cored) => {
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
        // (the clear block is put on with the next picture)
        for (let k = 0; k < 100 && det.querySelector('#detail-cores') && P.iso && document.querySelector('#detail-cores').hidden && cored; k++) await new Promise(r => setTimeout(r, 100));
        return {
          opened: opened, openPlaying: openPlaying, viewNote: viewNote, drawn: drawn,
          title: det.querySelector('#detail-h').textContent,
          rows: Array.from(det.querySelectorAll('table.stated tbody tr')).map(tr => ({ paper: tr.dataset.paper, s: +tr.dataset.structure, d: +tr.dataset.dim,
            what: tr.querySelector('th').firstChild.textContent, value: tr.querySelector('.show-value').textContent, quote: tr.querySelector('q').textContent, narrowed: !!tr.querySelector('.show-nmark') })),
          chosen: Array.from(det.querySelectorAll('table.chosen tbody tr')).map(tr => tr.querySelector('th').textContent),
          setup: Array.from(det.querySelectorAll('.show-setup > div')).map(x => ({ key: x.dataset.setup, value: x.querySelector('.show-value').textContent, quote: x.querySelector('q').textContent })),
          cite: det.querySelector('.show-citation').textContent, links: Array.from(det.querySelectorAll('.show-links a')).map(a => a.getAttribute('href')),
          lab: det.querySelector('#show-open-lab').getAttribute('href'), twin: (det.querySelector('#show-open-twin') || { getAttribute() { return null; } }).getAttribute('href'), picture: (det.querySelector('#detail-picture') || {}).textContent || '', script: det.querySelector('#detail-script').textContent,
          what: det.querySelector('.show-what').textContent, alt: det.querySelector('#detail-alt').textContent, scale: det.querySelector('.show-scale-note').textContent,
          problems: !!det.querySelector('#detail-problems'), canvasLabel: (det.querySelector('#stage canvas') || { getAttribute() { return ''; } }).getAttribute('aria-label') || '',
          canvasWords: (document.getElementById((det.querySelector('#stage canvas') || { getAttribute() { return ''; } }).getAttribute('aria-describedby')) || {}).textContent || '',
          tab: (det.querySelector('#stage canvas') || {}).tabIndex, report: (P.report || []).filter(r => r.level === 'error').map(r => r.title),
          kept: P.developed ? P.developed.stats.keptVolume : -1, washed: P.developed ? P.developed.stats.washedParts : -1,
          playing: P.playing, mode: P.mode, objective: P.objective, resist: P.resist, gl: window.__gl(),
          current: Array.from(document.querySelectorAll('a.show-open[aria-current]')).map(a => a.closest('.show-card').dataset.id),
          caption: det.querySelector('#stage').textContent, sim: det.querySelector('#detail-sim').textContent,
          outside: det.querySelector('#detail-outside') ? det.querySelector('#detail-outside').hidden : null,
          section: P.section ? { axis: P.section.axis, at: +P.section.at.toFixed(4) } : null, cutNote: det.querySelector('#detail-cut') ? det.querySelector('#detail-cut').textContent : null,
          cores: det.querySelector('#detail-cores') ? { hidden: det.querySelector('#detail-cores').hidden, text: det.querySelector('#detail-cores').textContent } : null,
          clear: (() => { const m = P.iso && P.iso.object.material; let inner = 0; if (P.iso && P.iso.object.parent) P.iso.object.parent.traverse(o => { if (o !== P.iso.object && o.visible && o.isMesh && o.position.equals(P.iso.object.position) && o.geometry.drawRange && o.geometry.attributes.position && o.geometry.attributes.position.count > 1000 && o.material.color && o.material.color.getHexString() === '2f7dff') inner = Math.max(inner, Math.min(o.geometry.drawRange.count, 1e7)); }); return { block: !!m && m.transparent === true && m.opacity < 0.5, inner }; })(),
          subBox: !!P.subBox, box: det.querySelector('#detail-box') ? { hidden: det.querySelector('#detail-box').hidden, text: det.querySelector('#detail-box').textContent } : null,
          fieldBox: P.field ? P.field.box : null,
          probe: det.querySelector('#detail-probe') ? det.querySelector('#detail-probe').textContent : null,
          volume: det.querySelector('#detail-volume') ? { hidden: det.querySelector('#detail-volume').hidden, text: det.querySelector('#detail-volume').textContent } : null,
          results: Array.from(det.querySelectorAll('.show-results li')).map(li => ({ fact: +li.dataset.fact, statement: li.querySelector('.show-result').textContent.trim(), quote: li.querySelector('q').textContent })),
        };
      }, !!e.cores);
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
      eq(d.links, [L.has(e.paper) && '../library/index.html#paper=' + e.paper, lib.doi ? 'https://doi.org/' + lib.doi : p.url, '../dashboard/index.html#paper=' + e.paper].filter(Boolean), e.id + ': links to the library (if it lists the paper), the DOI or the thesis, and the data page');
      // the first view: cut open where there are channels to see, clear with its cores where two powers were used
      eq(d.section, e.cut || null, e.id + ': the picture opens ' + (e.cut ? 'cut open at the place the entry names' : 'whole'));
      ok(e.cut ? !!d.cutNote && d.cutNote.includes(e.cut.axis + ' = ') && /Only the picture is cut/.test(d.cutNote) : d.cutNote === null, e.id + ': ' + (e.cut ? 'the card says that only the picture is cut' : 'no word about a cut'), d.cutNote);
      if (e.cores) ok(d.cores && !d.cores.hidden && d.cores.text.includes('more than ' + e.cores.level + ' times') && d.clear.block && d.clear.inner > 1000, e.id + ': the block is clear, the cores are drawn in it, and the card says what the colours mean', [d.cores, d.clear]);
      else ok(!d.clear.block, e.id + ': the polymer is not drawn clear');
      // the print lab: the same job opens there with its card; a script of the showcase travels in the address, with the cut of the picture
      if (sameJob(e)) eq([d.lab, d.twin], ['../lab/index.html#example=' + e.lab, null], e.id + ': the link opens the same job of the print lab, with its card');
      else {
        const m = /^\.\.\/lab\/index\.html#script=([A-Za-z0-9_-]+)&objective=([^&]+)&resist=([^&]+)(?:&cut=([^&]+))?$/.exec(d.lab);
        ok(!!m && fromBase64Url(m[1]) === e.script && decodeURIComponent(m[2]) === e.sim.objective && decodeURIComponent(m[3]) === e.sim.resist && (m[4] || '') === (e.cut ? e.cut.axis + ',' + e.cut.at : ''), e.id + ': the link to the print lab carries the script, the presets and the cut');
        eq(d.twin, e.lab ? '../lab/index.html#example=' + e.lab : null, e.id + ': a second link opens the structure of the print lab, where there is one');
      }
      eq(d.picture.replace('The picture on the card. ', ''), (RENDERS[e.id] || {}).note || '', e.id + ': what the picture on the card is, where it is not the surface of the simulator');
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
      const href = await page.getAttribute('#show-open-lab', 'href'), lab = await ctx.newPage(), labErrs = [];
      lab.on('pageerror', x => labErrs.push(String(x)));
      await lab.goto(new URL(href, URL_).href);
      await lab.waitForFunction(() => { const t = document.getElementById('ed-text'); return t && t.value.length > 50; }, null, { timeout: 30000 });
      eq(await lab.evaluate(() => document.getElementById('ed-text').value), E[E.length - 1].script, 'the print lab opens with the script of the model');
      eq(labErrs, [], 'the print lab opens without script errors');
      const job = E.find(sameJob);
      await lab.goto('about:blank');
      await lab.goto(new URL('../lab/index.html#example=' + job.lab, URL_).href);
      await lab.waitForFunction(() => { const t = document.getElementById('ed-text'); return t && t.value.length > 50; }, null, { timeout: 30000 });
      eq(await lab.evaluate(() => document.getElementById('ed-text').value), twinOf(job).script, 'a link to a structure opens its job in the print lab');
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
    eq(await page.evaluate(() => document.querySelectorAll('input[name="show-group"]').length), 0, 'all models are from the group, so there is no filter for it');
    for (const k of KINDS) {
      await chip('kind', k);
      eq(await shownIds(page), expectIds(k, ''), 'kind ' + k + ': the right models');
      eq(await page.evaluate(() => location.hash), '#kind=' + k, 'kind ' + k + ': in the address');
      eq(+(await page.evaluate(k => document.querySelector('input[name="show-kind"][value="' + k + '"]').parentNode.querySelector('.n').textContent, k)), expectIds(k, '').length, 'kind ' + k + ': the number on the chip');
    }
    await chip('kind', '');
    eq(await page.evaluate(() => location.hash), '', 'no filter: the address is clean again');
    const search = async q => { await page.fill('#q', q); await page.waitForTimeout(260); return shownIds(page); };
    const jorg = E.filter(e => citeOf(e.paper).authors.some(a => /Jörg/.test(a))).map(e => e.id);
    ok(jorg.length > 0, 'a model has an author called Jörg');
    eq(await search('Jorg'), expectIds('', 'Jorg'), 'search "Jorg" finds "Jörg"');
    ok(jorg.every(id => expectIds('', 'Jorg').includes(id)), 'the expected list for "Jorg" holds the models of Jörg');
    eq(await search('JÖRG'), expectIds('', 'Jorg'), 'search "JÖRG" finds the same');
    eq(await search('joerg'), expectIds('', 'Jorg'), 'search "joerg" finds the same');
    eq(await search('woodpile'), expectIds('', 'woodpile'), 'search "woodpile"');
    eq(await page.evaluate(() => location.hash), '#q=woodpile', 'the search word is in the address');
    eq(await page.textContent('#count'), expectIds('', 'woodpile').length + ' of ' + ALL.length + ' models', 'the count names the part');
    eq(await search('xyzzy nothing'), [], 'a word that fits nothing: no model');
    ok(await page.isVisible('#empty') && !(await page.isVisible('#grid')), 'the empty list says so');
    await page.click('#reset2');
    eq(await shownIds(page), ALL.map(e => e.id), 'reset shows all models again');
    eq(errs, [], 'filters: no console errors');
    await ctx.close();

    // the address round-trip: a full address opens the same state, and the state writes the same address
    const want = E.find(e => e.id === 'waveguide-couplers');
    const hash = '#model=' + want.id + '&kind=' + want.kinds[0] + '&q=wave';
    const two = await open(browser, { hash });
    await model(two.page, want.id, true);
    const st = await two.page.evaluate(() => ({ state: Object.assign({}, window.DLW_SHOWCASE_PAGE.state), q: document.getElementById('q').value,
      kind: document.querySelector('input[name="show-kind"]:checked').value, hash: location.hash }));
    eq(st, { state: { model: want.id, kind: want.kinds[0], q: 'wave' }, q: 'wave', kind: want.kinds[0], hash }, 'the address sets model, kind and search');
    eq(await shownIds(two.page), expectIds(want.kinds[0], 'wave'), 'the address filters the list');
    await two.page.evaluate(() => document.querySelector('input[name="show-kind"][value=""]').click());
    eq(await two.page.evaluate(() => location.hash), '#model=' + want.id + '&q=wave', 'a changed filter rewrites the address and keeps the model');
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
      const other = E.find(e => !e.kinds.includes('waveguide'));
      await two.page.evaluate(id => { location.hash = '#model=' + id + '&kind=waveguide'; }, other.id);
      await model(two.page, other.id, true);
      const out = () => two.page.evaluate(() => { const n = document.getElementById('detail-outside'); return { hidden: n.hidden, text: n.textContent, card: document.querySelector('.show-card[data-id="' + document.getElementById('detail').dataset.id + '"]').hidden, count: document.getElementById('count').textContent }; });
      const a = await out();
      ok(a.hidden === false && a.card === true && /not among the models the filters show/.test(a.text) && / of /.test(a.count), 'an open model outside the filters says that it is not in the filter', a);
      await two.page.click('#detail-reset');
      const b = await out();
      ok(b.hidden === true && b.card === false && !/ of /.test(b.count), 'its button clears the filters and the note goes', b);
      eq(await two.page.evaluate(() => location.hash), '#model=' + other.id, 'clearing the filters keeps the model open');
      // the same when a filter is clicked while the model is open
      await two.page.evaluate(() => document.querySelector('input[name="show-kind"][value="waveguide"]').click());
      ok((await out()).hidden === false, 'clicking a filter that excludes the open model shows the note');
      await two.page.evaluate(() => document.querySelector('input[name="show-kind"][value=""]').click());
      ok((await out()).hidden === true, 'and it goes when the filter is taken back');
    }
    // links to models that were taken out open the model that took their place
    for (const [old, now] of Object.entries(SHOW.moved)) {
      await two.page.evaluate(id => { location.hash = '#model=' + id; }, old);
      await model(two.page, now, true);
      eq(await two.page.evaluate(() => document.getElementById('detail').dataset.id), now, 'the old address #model=' + old + ' opens ' + now);
    }
    // a wrong address does no harm (an old address with a group in it either)
    await two.page.evaluate(() => { location.hash = '#model=no-such-model&group=mars&kind=nothing'; });
    await two.page.waitForFunction(() => document.getElementById('detail').hidden);
    eq(await shownIds(two.page), ALL.map(e => e.id), 'an unknown model or kind in the address, and an old group, are ignored');
    // the address of a model that was taken out: the page says so and leads to the reasons
    for (const id of ['no-such-model', 'microdisc', 'woodpile-12', 'box-potential', 'step-block']) {
      if (id !== 'no-such-model') await two.page.evaluate(id => { location.hash = '#model=' + id; }, id);
      await two.page.waitForFunction(id => !document.getElementById('gone').hidden && document.getElementById('gone-name').textContent === id, id, { timeout: 5000 }).catch(() => {});
      const g = await two.page.evaluate(() => { const n = document.getElementById('gone'), a = n.querySelector('a'); return { seen: n.getBoundingClientRect().height > 10, text: n.textContent, to: !!document.querySelector(a.getAttribute('href')), open: !document.getElementById('detail').hidden }; });
      ok(g.seen && g.text.includes(id) && g.to && !g.open, 'the address #model=' + id + ' says that this model is not here, and leads to the reasons', g);
    }
    await two.page.evaluate(id => { location.hash = '#model=' + id; }, E[E.length - 1].id);
    await model(two.page, E[E.length - 1].id, true);
    ok(await two.page.evaluate(() => document.getElementById('gone').hidden), 'the note goes when a model opens');
    eq(two.errs, [], 'address: no console errors');
    await two.ctx.close();
  }

  /* ---- the clear block: "Cut open" shows the dose instead, and the views change nothing ---- */
  {
    const e = E.find(x => x.cores), { ctx, page, errs } = await open(browser, { hash: '#model=' + e.id });
    await model(page, e.id, true);
    await page.waitForFunction(() => !document.getElementById('detail-cores').hidden, null, { timeout: 30000 });
    const look = () => page.evaluate(async () => { const P = window.DLW_SHOWCASE_PAGE.player(); await new Promise(r => setTimeout(r, 400)); return { clear: P.iso.object.material.transparent && P.iso.object.material.opacity < 0.5, note: !document.getElementById('detail-cores').hidden, section: !!P.section }; });
    eq(await look(), { clear: true, note: true, section: false }, e.id + ': opens clear');
    await page.evaluate(() => { const P = window.DLW_SHOWCASE_PAGE.player(); P.cut('y', 0); P.stage.invalidate(); });
    eq(await look(), { clear: false, note: false, section: true }, e.id + ': cut open, the block is solid again and its cut face shows the dose');
    await page.evaluate(() => { const P = window.DLW_SHOWCASE_PAGE.player(); P.cut(null); P.stage.invalidate(); });
    eq(await look(), { clear: true, note: true, section: false }, e.id + ': closed again, it is clear again');
    await page.evaluate(() => window.DLW_SHOWCASE_PAGE.player().setPhase('dose'));
    ok((await look()).clear === false, e.id + ': the Dose view is not drawn clear');
    await page.evaluate(() => window.DLW_SHOWCASE_PAGE.player().setPhase('developed'));
    ok((await look()).clear === true, e.id + ': back in the Developed view it is clear');
    eq(errs, [], e.id + ': no console errors');
    await ctx.close();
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
  for (const [scheme, width, id] of [['dark', 1280, 'photon-chain'], ['light', 390, 'zigzag'], ['dark', 390, 'helical-block'], ['light', 390, 'omega-antenna']]) {
    const e = E.find(x => x.id === id);
    const { ctx, page, errs } = await open(browser, { context: { viewport: { width, height: width < 500 ? 800 : 900 }, colorScheme: scheme }, hash: '#model=' + e.id });
    await model(page, e.id, true);
    await page.waitForTimeout(400);
    eq(errs, [], width + ' px, ' + scheme + ': no console errors');
    eq(await sideways(page), 0, width + ' px, ' + scheme + ': no sideways scroll');
    const fit = await page.evaluate(() => {
      const w = document.documentElement.clientWidth, out = [];
      document.querySelectorAll('#detail canvas, #detail .show-table-wrap, #detail pre, .show-card, #detail .show-lab').forEach(n => { const r = n.getBoundingClientRect(); if (r.width && (r.left < -1 || r.right > w + 1)) out.push(n.className || n.tagName); });
      // nothing on the card sticks out of the window either, except inside a box that scrolls
      document.querySelectorAll('#detail *').forEach(n => { const r = n.getBoundingClientRect(); if (r.width && r.right > w + 1 && !n.closest('pre, .show-table-wrap, #stage')) out.push((n.className || n.tagName) + ': ' + n.textContent.slice(0, 40)); });
      const lab = document.getElementById('show-open-lab'), button = lab && getComputedStyle(lab); if (lab && (parseFloat(button.paddingLeft) < 14 || parseFloat(button.paddingRight) < 14)) out.push('the button to the print lab has no room around its words');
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
    await page.evaluate(() => { location.hash = '#model=omega-antenna'; });
    await model(page, 'omega-antenna', false);
    const o = await page.evaluate(() => { const c = document.querySelector('#stage .show-flat canvas'); return { w: c.width, label: c.getAttribute('aria-label'), note: document.querySelector('.show-flat-note').textContent, bar: document.querySelector('#stage .show-scale b').textContent }; });
    ok(o.w > 100 && o.label.includes(E.find(e => e.id === 'omega-antenna').alt) && /no WebGL/.test(o.note) && /^(200|500) µm$/.test(o.bar), 'omega-antenna without WebGL: a flat drawing with a scale bar', o);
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
