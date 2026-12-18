// node tools/qa/test-dashboard.js   (run from anywhere; needs playwright)
// Tests of dashboard/index.html from file://. The expected numbers are computed here from
// data/facts.json by code that shares nothing with assets/dashboard.js, and the expected results
// of the calculators by calling PrintSim (assets/lab/sim.js) in node at test time: no number of
// the print physics is written in this file.
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..', '..') + '/';
const URL_ = 'file://' + ROOT + 'dashboard/index.html';
const SHOTS = path.join(require('os').tmpdir(), 'dlw-dashboard-shots');   // pictures stay out of the repository
fs.mkdirSync(SHOTS, { recursive: true });
const P = JSON.parse(fs.readFileSync(ROOT + 'data/facts.json', 'utf8')).papers;
const BY = new Map(P.map(p => [p.id, p]));
const LIB = new Set(JSON.parse(fs.readFileSync(ROOT + 'data/papers.json', 'utf8')).papers.map(p => p.id));
const Sim = require(ROOT + 'assets/lab/sim.js');

let fails = 0, passes = 0;
function ok(cond, name, extra) {
  if (cond) { passes++; return; }
  fails++;
  console.log('FAIL  ' + name + (extra !== undefined ? '   -> ' + (typeof extra === 'string' ? extra : JSON.stringify(extra)) : ''));
}
// equal as data: the order of an object's keys does not count, the order of a list does
const canon = v => JSON.stringify(v, (k, x) => x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort().map(key => [key, x[key]])) : x);
function eq(a, b, name) { ok(canon(a) === canon(b), name, 'got ' + JSON.stringify(a) + ', expected ' + JSON.stringify(b)); }
function near(a, b, name) {
  const fine = (Number.isNaN(a) && Number.isNaN(b)) || a === b || Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b));
  ok(fine, name, 'got ' + a + ', expected ' + b);
}

// ---- the expected lists, from the data
const GROUP = { rptu: p => p.group === 'RPTU' || p.group === 'both', kit: p => p.group === 'KIT' || p.group === 'both', both: p => p.group === 'both' };
const noAccent = s => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[\u2010-\u2015\u2212]/g, '-').toLowerCase();
const paperText = p => [p.title, p.authors.join(' '), p.venue || '', p.year, p.doi || ''].join(' ');
const ITEMS = { recipes: [], structures: [], facts: [], models: [] };
for (const p of P) {
  if (p.setup) ITEMS.recipes.push({ id: p.id, p, text: paperText(p) + ' ' + Object.values(p.setup).map(v => v.value + ' ' + v.quote).join(' ') });
  p.structures.forEach((s, i) => ITEMS.structures.push({ id: p.id + ':s' + i, p, s,
    text: paperText(p) + ' ' + [s.name, s.purpose, s.geometry, s.how_written, s.figure || '', s.dimensions.map(d => d.what + ' ' + d.value + ' ' + d.quote).join(' ')].join(' ') }));
  p.facts.forEach((f, i) => ITEMS.facts.push({ id: p.id + ':f' + i, p, f, text: paperText(p) + ' ' + [f.kind, f.statement, f.quote, f.where || ''].join(' ') }));
  p.models.forEach((m, i) => ITEMS.models.push({ id: p.id + ':m' + i, p, m, text: paperText(p) + ' ' + [m.what, m.statement, m.quote].join(' ') }));
}
const VIEWS = Object.keys(ITEMS);
const has = (p, fields, re) => fields.some(f => p.setup[f] && re.test(p.setup[f].value));
// The facets, written again here: a word that stands in the value of the named fields.
const FACET = {
  'nanoscribe': p => has(p, ['machine'], /nanoscribe/i),
  'home-built': p => has(p, ['machine'], /home-built|custom/i),
  'na-1.4': p => has(p, ['objective'], /(?<![0-9.])1\.40?(?![0-9])/),
  '63x': p => has(p, ['objective'], /(?<![0-9])63 ?x/i),
  '100x': p => has(p, ['objective'], /(?<![0-9])100 ?x/i),
  'oil': p => ['objective', 'configuration'].some(f => p.setup[f] && /\boil\b/i.test(p.setup[f].value.replace(/oil immersion not stated/gi, ''))),
  'dip-in': p => has(p, ['objective', 'configuration', 'machine', 'scanning'], /dip-in|dipped/i),
  'ip-dip': p => has(p, ['resist'], /ip-dip/i),
  'ip-s': p => has(p, ['resist'], /(?<![a-z])ip-s(?![a-z])/i),
  'peta': p => has(p, ['resist'], /(?<![a-z])peta(?![a-z])|pentaerythritol triacrylate/i),
  'galvo': p => has(p, ['scanning', 'configuration'], /galvo|galvano/i),
  'piezo': p => has(p, ['scanning'], /piezo/i),
  'speed': p => !!p.setup.speed, 'power': p => !!p.setup.power, 'hatching': p => !!p.setup.hatching_slicing,
};
function expected(view, f) {
  f = f || {};
  const words = noAccent(f.q || '').split(/\s+/).filter(Boolean);
  return ITEMS[view].filter(x => (!f.group || GROUP[f.group](x.p)) && (!f.paper || x.p.id === f.paper) &&
    (view !== 'recipes' || (f.facet || []).every(k => FACET[k](x.p))) && (view !== 'structures' || !f.dims || x.s.dimensions.length > 0) &&
    words.every(w => noAccent(x.text).includes(w))).map(x => x.id).sort();
}
const hashOf = o => '#' + Object.entries(o).map(([k, v]) => k + '=' + encodeURIComponent(v)).join('&');

(async () => {
  const browser = await chromium.launch();
  async function open(hash, opts) {
    opts = opts || {};
    const ctx = await browser.newContext({ viewport: { width: opts.width || 1280, height: 900 }, colorScheme: opts.scheme || 'light', reducedMotion: opts.calm ? 'reduce' : 'no-preference' });
    const page = await ctx.newPage();
    page.errs = [];
    page.on('pageerror', e => page.errs.push(String(e)));
    page.on('console', c => { if (c.type() === 'error') page.errs.push(c.text()); });
    page.on('requestfailed', r => page.errs.push('failed: ' + r.url()));
    await page.goto(URL_ + (hash || ''));
    await page.waitForFunction(() => window.DLW_DASHBOARD);
    await page.waitForTimeout(opts.wait === undefined ? 150 : opts.wait);
    page.done = () => ctx.close();
    return page;
  }
  const ids = (page, view) => page.evaluate(v => window.DLW_DASHBOARD.ids(v).slice().sort(), view);

  // ---- 1. every view in four layouts: no errors, no failed requests, no sideways scroll
  for (const [scheme, width] of [['light', 1280], ['dark', 1280], ['light', 390], ['dark', 390]]) {
    for (const view of VIEWS.concat(['calc'])) {
      const page = await open('#view=' + view + (view === 'facts' ? '&kind=optics' : ''), { scheme, width, wait: view === 'calc' ? 1200 : 300 });
      const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      eq(page.errs, [], 'no errors: ' + view + ' ' + scheme + ' ' + width);
      ok(over <= 0, 'no sideways scroll: ' + view + ' ' + scheme + ' ' + width, over);
      ok(await page.evaluate(v => !document.getElementById('view-' + v).hidden && document.querySelectorAll('.dash-view:not([hidden])').length === 1, view), 'only this view is shown: ' + view);
      if (scheme === 'dark' && width === 1280 && view === 'recipes') await page.screenshot({ path: path.join(SHOTS, 'recipes-dark-1280.jpg'), type: 'jpeg', quality: 60 });
      if (scheme === 'light' && width === 390 && view === 'recipes') await page.screenshot({ path: path.join(SHOTS, 'recipes-light-390.jpg'), type: 'jpeg', quality: 60 });
      await page.done();
    }
  }
  { const page = await open('#view=calc', { calm: true, wait: 800 }); eq(page.errs, [], 'no errors with reduced motion'); await page.done(); }

  // ---- 2. the numbers of the introduction equal the data
  {
    const page = await open('');
    let quotes = 0, narrowed = 0;
    const see = o => { if (o.quote) quotes++; if (o.narrowed) narrowed++; };
    for (const p of P) { if (p.setup) Object.values(p.setup).forEach(see); p.structures.forEach(s => s.dimensions.forEach(see)); p.facts.forEach(see); p.models.forEach(see); }
    const want = { papers: P.length, first: Math.min(...P.map(p => p.year)), last: Math.max(...P.map(p => p.year)),
      rptu: P.filter(GROUP.rptu).length, kit: P.filter(GROUP.kit).length, both: P.filter(GROUP.both).length,
      recipes: ITEMS.recipes.length, structures: ITEMS.structures.length, dimensions: P.reduce((n, p) => n + p.structures.reduce((m, s) => m + s.dimensions.length, 0), 0),
      facts: ITEMS.facts.length, models: ITEMS.models.length, quotes, narrowed };
    const got = await page.evaluate(() => Object.fromEntries(Array.from(document.querySelectorAll('.lib-about [data-n]')).map(n => [n.dataset.n, Number(n.textContent)])));
    eq(got, want, 'the counts of the introduction');
    const tabs = await page.evaluate(() => Object.fromEntries(Array.from(document.querySelectorAll('#tabs a .n')).map(n => [n.parentNode.dataset.view, Number(n.textContent)])));
    eq(tabs, Object.fromEntries(VIEWS.map(v => [v, ITEMS[v].length])), 'the counts on the tabs');
    eq(await page.evaluate(() => document.querySelectorAll('#recipes tbody tr').length), ITEMS.recipes.length, 'one table row per recipe');
    // every paper is linked to the library
    const links = await page.evaluate(() => Array.from(document.querySelectorAll('#recipes tbody tr')).map(tr => [tr.dataset.id, tr.querySelector('th a').getAttribute('href')]));
    ok(links.every(([id, href]) => LIB.has(id) && href.endsWith('library/index.html#paper=' + id)), 'every recipe links its paper to the library', links.find(([id, href]) => !href.endsWith('library/index.html#paper=' + id)));
    ok(P.every(p => LIB.has(p.id)), 'every paper of the data is in the library');
    await page.done();
  }

  // ---- 3. group, facets, sizes, one paper: the counts the data says
  for (const view of VIEWS) {
    for (const group of Object.keys(GROUP)) {
      const page = await open(hashOf({ view, group }));
      const want = expected(view, { group });
      eq(await ids(page, view), want, 'group ' + group + ' in ' + view);
      ok((await page.textContent('#count')).startsWith(want.length + ' of ') || want.length === ITEMS[view].length, 'the count line says ' + want.length + ': ' + view + ' ' + group, await page.textContent('#count'));
      eq(await page.evaluate(g => Number(document.querySelector('#f-group input[value="' + g + '"]').parentNode.querySelector('.n').textContent), group), want.length, 'the chip of group ' + group + ' in ' + view);
      await page.done();
    }
  }
  {
    const page = await open('');
    eq(await page.evaluate(() => window.DLW_DASHBOARD.facets), Object.keys(FACET), 'the facets the test knows are the facets of the page');
    for (const k of Object.keys(FACET)) {
      const want = expected('recipes', { facet: [k] });
      eq(await page.evaluate(key => Number(document.querySelector('#f-facet input[value="' + key + '"]').parentNode.querySelector('.n').textContent), k), want.length, 'the chip of facet ' + k);
      await page.evaluate(key => document.querySelector('#f-facet input[value="' + key + '"]').click(), k);
      eq(await ids(page, 'recipes'), want, 'facet ' + k);
      eq(await page.evaluate(() => Array.from(document.querySelectorAll('#recipes tbody tr')).map(tr => tr.dataset.id).sort()), want, 'the rows shown for facet ' + k);
      ok(want.length > 0, 'facet ' + k + ' is not empty');
      await page.evaluate(key => document.querySelector('#f-facet input[value="' + key + '"]').click(), k);
    }
    await page.done();
    for (const facet of [['ip-dip', 'na-1.4'], ['nanoscribe', 'dip-in', 'speed'], ['galvo', 'piezo']]) {
      const p2 = await open(hashOf({ facet: facet.join(','), group: 'kit' }));
      eq(await ids(p2, 'recipes'), expected('recipes', { facet, group: 'kit' }), 'facets together: ' + facet.join(' + '));
      await p2.done();
    }
    const p3 = await open('#view=structures&dims=1');
    const want = expected('structures', { dims: true });
    eq(await ids(p3, 'structures'), want, 'structures with stated sizes');
    eq(Number(await p3.textContent('#dims-n')), want.length, 'the number beside the sizes box');
    await p3.done();
    for (const p of [P[0], P[7], P[P.length - 1]]) {
      const p4 = await open('#paper=' + p.id);
      for (const view of VIEWS) eq(await ids(p4, view), expected(view, { paper: p.id }), 'only one paper (' + p.id + ') in ' + view);
      await p4.done();
    }
  }

  // ---- 4. search, without accents too
  {
    ok(P.some(p => p.authors.some(a => /Jörg/.test(a))), 'the data has an author called Jörg (else the next test says nothing)');
    for (const q of ['Jorg', 'jörg', 'IP-Dip', 'woodpile', 'galvo 780', 'Freymann threshold', 'xyzzy-nothing']) {
      const page = await open(hashOf({ q }));
      for (const view of VIEWS) eq(await ids(page, view), expected(view, { q }), 'search “' + q + '” in ' + view);
      await page.done();
    }
    const page = await open('#view=structures');
    await page.fill('#q', 'helix');
    await page.waitForTimeout(400);
    eq(await ids(page, 'structures'), expected('structures', { q: 'helix' }), 'typing into the search box');
    ok(/q=helix/.test(await page.evaluate(() => location.hash)), 'typing writes the address');
    await page.done();
    const none = await open(hashOf({ q: 'xyzzy-nothing' }));
    ok(await none.evaluate(() => !document.getElementById('empty').hidden && /Nothing matches/.test(document.getElementById('empty').textContent)), 'an empty result says so');
    await none.done();
  }

  // ---- 5. quotes: exactly the data's, hidden until asked for
  {
    const page = await open('');
    const cells = await page.evaluate(() => Array.from(document.querySelectorAll('#recipes tbody [data-field]')).map(d => ({
      id: d.closest('tr').dataset.id, field: d.dataset.field, value: d.querySelector('.dv').textContent, quote: d.querySelector('.dq q').textContent, narrowed: !!d.querySelector('.dash-nmark') })));
    const want = [];
    for (const x of ITEMS.recipes) for (const [field, v] of Object.entries(x.p.setup)) want.push({ id: x.id, field, value: v.value, quote: v.quote, narrowed: !!v.narrowed });
    const key = c => c.id + ' ' + c.field;
    eq(cells.slice().sort((a, b) => key(a) < key(b) ? -1 : 1), want.sort((a, b) => key(a) < key(b) ? -1 : 1), 'every recipe value, its quote and its mark');
    // one sampled cell: closed for the eye, in the page for a screen reader; a click opens it, the keyboard focus too
    const sample = want.find(c => c.field === 'resist');
    const sel = '#recipes tr[data-id="' + sample.id + '"] [data-field="resist"]';
    const size = () => page.evaluate(s => { const r = document.querySelector(s + ' .dq').getBoundingClientRect(); return [r.width, r.height]; }, sel);
    let s0 = await size();
    ok(s0[0] <= 1 && s0[1] <= 1, 'a quote is closed at first', s0);
    eq(await page.evaluate(s => document.querySelector(s + ' .dq q').textContent, sel), sample.quote, 'the sampled quote is the data\'s, word for word');
    ok(await page.evaluate(s => { const q = document.querySelector(s + ' .dq'); const c = getComputedStyle(q); return c.display !== 'none' && c.visibility !== 'hidden' && !q.hidden && !q.closest('[aria-hidden=true]'); }, sel), 'the closed quote stays readable for a screen reader');
    await page.click(sel + ' .dv');
    s0 = await size();
    ok(s0[0] > 40 && s0[1] > 10 && await page.getAttribute(sel + ' .dv', 'aria-expanded') === 'true', 'a click opens the quote', s0);
    await page.click(sel + ' .dv');
    ok((await size())[0] <= 1 || await page.evaluate(s => document.querySelector(s + ' .dv').matches(':focus-visible'), sel), 'a second click closes it');
    await page.evaluate(() => document.activeElement.blur());
    await page.focus('#sort');
    await page.keyboard.press('Tab');   // from the sort box into the page: the first things with focus
    for (let i = 0; i < 60 && !(await page.evaluate(() => document.activeElement.classList.contains('dv'))); i++) await page.keyboard.press('Tab');
    ok(await page.evaluate(() => { const a = document.activeElement; if (!a.classList.contains('dv')) return false; const r = a.parentNode.querySelector('.dq').getBoundingClientRect(); return r.width > 40; }), 'the keyboard focus on a value shows its quote');
    ok(await page.evaluate(() => { const c = getComputedStyle(document.activeElement); return c.outlineStyle !== 'none' && parseFloat(c.outlineWidth) >= 2; }), 'the focus is visible');
    await page.done();

    const st = await open('#view=structures&dims=1&paper=' + ITEMS.structures.find(x => x.s.dimensions.length).p.id);
    const gotDims = await st.evaluate(() => Array.from(document.querySelectorAll('#structures .dash-card')).map(c => [c.dataset.id, Array.from(c.querySelectorAll('.dash-dims tr')).map(tr => [tr.querySelector('th').textContent, tr.querySelector('.dv').textContent, tr.querySelector('.dq q').textContent])]));
    const pid = (await st.evaluate(() => window.DLW_DASHBOARD.state().paper));
    const wantDims = ITEMS.structures.filter(x => x.p.id === pid && x.s.dimensions.length).map(x => [x.id, x.s.dimensions.map(d => [d.what, d.value, d.quote])]);
    eq(gotDims, wantDims, 'the sizes of a paper\'s structures with their quotes');
    await st.done();

    const all = await open('#view=structures');
    const first = await all.evaluate(() => document.querySelectorAll('#structures .dash-card').length);
    ok(first > 0 && first < ITEMS.structures.length, 'the cards come in parts, not all at once', first);
    for (let i = 0; i < 12; i++) { await all.evaluate(() => window.scrollTo(0, document.body.scrollHeight)); await all.waitForTimeout(120); }
    eq(await all.evaluate(() => document.querySelectorAll('#structures .dash-card').length), ITEMS.structures.length, 'scrolling brings all structures');
    eq(await all.evaluate(() => Array.from(document.querySelectorAll('#structures .dash-card h3')).map(h => h.textContent).sort()), ITEMS.structures.map(x => x.s.name).sort(), 'every structure has its card');
    await all.done();
  }

  // ---- 6. statements by kind, and the models
  {
    const kinds = {};
    for (const x of ITEMS.facts) kinds[x.f.kind] = (kinds[x.f.kind] || 0) + 1;
    const page = await open('#view=facts');
    eq(await page.evaluate(() => Object.fromEntries(Array.from(document.querySelectorAll('#facts details')).map(d => [d.dataset.kind, Number(d.querySelector('summary .n').textContent)]))), kinds, 'the number of statements of every kind');
    eq(await page.evaluate(() => document.querySelectorAll('#facts .dash-item').length), 0, 'closed groups hold nothing');
    await page.click('#facts details[data-kind="dose"] summary');
    await page.waitForTimeout(100);
    ok(/kind=dose/.test(await page.evaluate(() => location.hash)), 'the open group is in the address');
    while (await page.$('#facts details[data-kind="dose"] .dash-more')) await page.click('#facts details[data-kind="dose"] .dash-more');
    const got = await page.evaluate(() => Array.from(document.querySelectorAll('#facts details[data-kind="dose"] .dash-item')).map(li => [li.dataset.id, li.querySelector('.dv').textContent, li.querySelector('.dq q').textContent]));
    eq(got.slice().sort(), ITEMS.facts.filter(x => x.f.kind === 'dose').map(x => [x.id, x.f.statement, x.f.quote]).sort(), 'the statements about dose with their quotes');
    await page.click('#facts details[data-kind="optics"] summary');
    await page.waitForTimeout(100);
    eq(await page.evaluate(() => Array.from(document.querySelectorAll('#facts details[open]')).map(d => d.dataset.kind)), ['optics'], 'one group is open at a time');
    ok(await page.evaluate(() => document.querySelectorAll('#facts details[data-kind="optics"] .dash-item').length) <= 40, 'a long group opens in parts');
    await page.done();
    const q = await open('#view=facts&q=oxygen&group=kit');
    const want = expected('facts', { q: 'oxygen', group: 'kit' });
    const perKind = {};
    for (const id of want) { const k = ITEMS.facts.find(x => x.id === id).f.kind; perKind[k] = (perKind[k] || 0) + 1; }
    eq(await q.evaluate(() => Object.fromEntries(Array.from(document.querySelectorAll('#facts details')).map(d => [d.dataset.kind, Number(d.querySelector('summary .n').textContent)]).filter(e => e[1]))), perKind, 'the kinds of a search');
    await q.done();

    const m = await open('#view=models');
    const gotM = await m.evaluate(() => Array.from(document.querySelectorAll('#models .dash-item')).map(li => [li.dataset.id, li.querySelector('.what').textContent, li.querySelector('.dv').textContent, li.querySelector('.dq q').textContent]));
    eq(gotM.slice().sort(), ITEMS.models.map(x => [x.id, x.m.what, x.m.statement, x.m.quote]).sort(), 'every model with its quote');
    eq(await m.evaluate(() => Array.from(document.querySelectorAll('#models h3 .n')).reduce((n, e) => n + Number(e.textContent), 0)), ITEMS.models.length, 'the groups of the models add up');
    await m.done();
  }

  // ---- 7. sorting and the address
  {
    const page = await open('');
    const years = () => page.evaluate(() => Array.from(document.querySelectorAll('#recipes tbody tr')).map(tr => tr.dataset.id));
    const y = id => BY.get(id).year;
    let order = await years();
    ok(order.every((id, i) => i === 0 || y(order[i - 1]) >= y(id)), 'newest first');
    await page.click('#sort-year');
    order = await years();
    ok(order.every((id, i) => i === 0 || y(order[i - 1]) <= y(id)), 'oldest first after a press on the column head');
    ok(/sort=oldest/.test(await page.evaluate(() => location.hash)), 'the order is in the address');
    await page.done();

    const want = expected('recipes', { q: 'IP-Dip', group: 'rptu' });
    const a = await open('#view=recipes&q=IP-Dip&group=rptu');
    eq(await ids(a, 'recipes'), want, 'the address of the brief: #view=recipes&q=IP-Dip&group=rptu');
    await a.done();

    // make a view by hand, read the address, open it afresh: the same state and the same entries
    const b = await open('');
    await b.fill('#q', 'Nanoscribe');
    await b.evaluate(() => document.querySelector('#f-group input[value="kit"]').click());
    await b.evaluate(() => document.querySelector('#f-facet input[value="63x"]').click());
    await b.evaluate(() => document.querySelector('#f-facet input[value="speed"]').click());
    await b.selectOption('#sort', 'oldest');
    await b.waitForTimeout(400);
    const hash = await b.evaluate(() => location.hash), stateB = await b.evaluate(() => window.DLW_DASHBOARD.state()), listB = await b.evaluate(() => window.DLW_DASHBOARD.ids());
    eq(listB.slice().sort(), expected('recipes', { q: 'Nanoscribe', group: 'kit', facet: ['63x', 'speed'] }), 'a view made by hand');
    const c = await open(hash);
    eq(await c.evaluate(() => window.DLW_DASHBOARD.state()), stateB, 'the address round-trips: ' + hash);
    eq(await c.evaluate(() => window.DLW_DASHBOARD.ids()), listB, 'and gives the same entries in the same order');
    eq(await c.evaluate(() => location.hash), hash, 'and stays as it was');
    eq(await c.inputValue('#q'), 'Nanoscribe', 'the search box is filled from the address');
    // going to another address in the same tab
    await c.evaluate(() => { location.hash = '#view=models&group=rptu'; });
    await c.waitForTimeout(200);
    eq(await ids(c, 'models'), expected('models', { group: 'rptu' }), 'a new address in the same tab is followed');
    ok(await c.evaluate(() => !document.getElementById('view-models').hidden), 'and shows its view');
    await c.done(); await b.done();

    const tab = await open('#q=IP-Dip');
    await tab.click('#tabs a[data-view="structures"]');
    eq(await tab.evaluate(() => location.hash), '#view=structures&q=IP-Dip', 'a tab keeps the search');
    await tab.done();
  }

  // ---- 8. the calculators give what PrintSim gives
  const out = (page) => page.evaluate(() => Object.fromEntries(Array.from(document.querySelectorAll('.calc-out dd')).map(d => [d.id.replace(/^o-/, ''), { v: Number(d.dataset.v), text: d.textContent }])));
  const objs = Object.keys(Sim.objectives), ress = Object.keys(Sim.resists), wl0 = Sim.machine.wavelength;
  {
    // (1) the focus: three inputs
    const cases = [
      { 'f-obj': objs[0], 'f-ratio': 2 },
      { 'f-obj': objs[objs.length - 1], 'f-ratio': 3.5 },
      { 'f-obj': objs[0], 'f-na': 1.2, 'f-n': 1.45, 'f-wl': 532, 'f-ratio': 1.44 },
    ];
    for (const c of cases) {
      const page = await open(hashOf(Object.assign({ view: 'calc' }, c)), { wait: 500 });
      const preset = Sim.objectives[c['f-obj']];
      const na = c['f-na'] || preset.na, n = c['f-n'] || preset.n, wl = (c['f-wl'] || wl0 * 1000) / 1000, rho = c['f-ratio'];
      const o = Sim.optics({ na, n, wavelength: wl }), half = o.voxel(2), vox = o.voxel(rho), line = o.lineSize(rho), gv = o.gauss.voxel(rho);
      const got = await out(page), name = 'focus ' + JSON.stringify(c) + ': ';
      near(got['f-angle'].v, o.halfAngle, name + 'half angle');
      // the simulator's own focus (diffraction) and, labelled as such, the Gaussian approximation of module 3
      eq(o.focusModel, 'debye', name + 'PrintSim computes the focus by diffraction');
      near(got['f-w0'].v, o.gauss.w0, name + 'w0 of the Gaussian approximation'); near(got['f-zr'].v, o.gauss.zR, name + 'zR of the Gaussian approximation');
      near(got['f-g-vox-w'].v, gv.width, name + 'Gaussian voxel width'); near(got['f-g-vox-l'].v, gv.length, name + 'Gaussian voxel length');
      near(half.width, o.fwhm.squared.lateral, name + 'squared focus = fwhm.squared, width'); near(half.length, o.fwhm.squared.axial, name + 'squared focus = fwhm.squared, length');
      near(got['f-half-w'].v, half.width, name + 'width of the squared focus'); near(got['f-half-l'].v, half.length, name + 'length of the squared focus');
      near(got['f-vox-w'].v, vox.width, name + 'voxel width'); near(got['f-vox-l'].v, vox.length, name + 'voxel length');
      near(got['f-line-w'].v, line.width, name + 'line width'); near(got['f-line-h'].v, line.height, name + 'line height');
      ok(Math.abs(parseFloat(got['f-angle'].text) - o.halfAngle) < 0.06, name + 'the text shows the half angle', got['f-angle'].text);
      ok(Math.abs(parseFloat(got['f-vox-w'].text) - vox.width * 1000) < 0.6, name + 'the text shows the voxel width in nm', got['f-vox-w'].text);
      eq(Number(await page.inputValue('#f-na')), na, name + 'NA in its box');
      await page.done();
    }
    // the closed forms the page prints for the Gaussian approximation hold in PrintSim's optics().gauss;
    // the simulator's own sizes are the contours ρ P = 1 and ρ L = 1 of its diffraction focus, and
    // its merge distance solves 2 ρ L(d / 2, 0) = 1, as the formula box says
    { const o = Sim.optics({ na: Sim.objectives[objs[0]].na, n: Sim.objectives[objs[0]].n, wavelength: wl0 }), g = o.gauss;
      for (const rho of [1.2, 2, 4]) {
        near(g.voxel(rho).width, g.w0 * Math.sqrt(Math.log(rho)), 'PrintSim gauss: voxel width = w0 √ln ρ at ρ = ' + rho);
        near(g.voxel(rho).length, 2 * g.zR * Math.sqrt(Math.sqrt(rho) - 1), 'PrintSim gauss: voxel length = 2 zR √(√ρ − 1) at ρ = ' + rho);
        const v = o.voxel(rho), l = o.lineSize(rho);
        ok(Math.abs(rho * o.pointProfile(v.width / 2, 0) - 1) < 1e-3 && Math.abs(rho * o.pointProfile(0, v.length / 2) - 1) < 1e-3, 'PrintSim: the voxel is the surface ρ P = 1 at ρ = ' + rho, v);
        ok(Math.abs(rho * o.lineProfile(l.width / 2, 0) - 1) < 1e-3 && Math.abs(rho * o.lineProfile(0, l.height / 2) - 1) < 1e-3, 'PrintSim: the line is the surface ρ L = 1 at ρ = ' + rho, l);
        ok(v.length > 2.5 * v.width, 'PrintSim: the voxel is taller than wide at ρ = ' + rho, v.length / v.width);
      }
      near(o.halfAngle, Math.asin(o.na / o.n) * 180 / Math.PI, 'PrintSim: half angle = asin(NA / n)');
      const d = o.mergeSpacing(1.5);
      ok(Math.abs(2 * 1.5 * o.lineProfile(d / 2, 0) - 1) < 1e-3, 'PrintSim: merge spacing solves 2 ρ L(d / 2, 0) = 1', d);
      ok(d > o.lineSize(1.5).width, 'PrintSim: on the summed dose two lines merge farther apart than one line is wide', [d, o.lineSize(1.5).width]); }
    // (2) resolution
    for (const c of [{ 'r-wl': wl0 * 1000, 'r-na': Sim.objectives[objs[0]].na, 'r-rho': 1.5 }, { 'r-wl': 532, 'r-na': 0.8, 'r-rho': 1.2 }, { 'r-wl': 1030, 'r-na': 1.3, 'r-rho': 2 }]) {
      const page = await open(hashOf(Object.assign({ view: 'calc' }, c)), { wait: 500 });
      const o = Sim.optics({ na: c['r-na'], n: Sim.objectives[objs[0]].n, wavelength: c['r-wl'] / 1000 });
      const got = await out(page), name = 'resolution ' + JSON.stringify(c) + ': ';
      near(got['r-focus'].v, c['r-wl'] / (2 * c['r-na']), name + 'λ / (2 NA)');
      near(got['r-sparrow'].v, c['r-wl'] / (2 * Math.sqrt(2) * c['r-na']), name + 'λ / (2 √2 NA)');
      near(got['r-merge'].v, o.mergeSpacing(c['r-rho']), name + 'merge spacing of the simulator');
      near(got['r-line'].v, o.lineSize(c['r-rho']) ? o.lineSize(c['r-rho']).width : 0, name + 'width of one line of the simulator');
      ok(Math.abs(parseFloat(got['r-sparrow'].text) - c['r-wl'] / (2 * Math.sqrt(2) * c['r-na'])) <= 0.5, name + 'the text', got['r-sparrow'].text);
      await page.done();
    }
    // the assumptions of calculators 2 and 3 describe the simulator's memory "fade" (owner's decision of 2026-12-18) with its
    // own numbers: the memory time of every resist preset, called a chosen teaching value, and the recipe's merge distance
    { const page = await open(hashOf({ view: 'calc' }), { wait: 500 });
      const t = await page.evaluate(() => ({ res: document.querySelector('#calc-resolution p.assume').textContent, dose: document.querySelector('#calc-dose p.assume').textContent }));
      ok(Sim.model({ resist: ress[0] }).memory === 'fade', 'the simulator\'s default memory is "fade", as calculators 2 and 3 say');
      for (const [name, text] of [['resolution', t.res], ['dose', t.dose]]) {
        ok(!/forgets|floor time|µs for/.test(text), name + ': the assumptions no longer say that the resist forgets within the floor time', text.slice(0, 200));
        for (const k of ress) ok(text.includes(Math.round(Sim.model({ resist: k }).memoryTime * 1000) + ' ms for ' + Sim.resists[k].name), name + ': the assumptions give the memory time of ' + k + ' from the simulator', text.slice(0, 200));
        ok(/a teaching value chosen inside the "several hundreds of milliseconds"/.test(text) && /Waller and G\. von Freymann \(2016\)/.test(text), name + ': the memory time is called a chosen teaching value, with its source', text.slice(0, 300));
      }
      ok(/within a few milliseconds/.test(t.dose) && /several micrometres \(diffusion\)/.test(t.dose), 'dose: the assumptions name the rise and the reach that the model leaves out');
      const r = Sim.resists[ress[0]], m = Sim.model({ resist: ress[0] }), rec = r.recipe;
      const want = [m.mergeSpacing(rec.power, rec.speed), m.lineSize(rec.power, rec.speed).width, m.optics.mergeSpacing(m.lineRatio(rec.power, rec.speed))].map(v => Math.round(v * 1000) + ' nm');
      ok(want.every(w => t.res.includes(w)) && /merge while there is still room between them/.test(t.res), 'resolution: the recipe\'s merge distance on the net dose, one line and the summed dose come from the simulator', [want, t.res.slice(-500)]);
      { const f = Sim.model({}).optics.fwhm.squared, ax = (f.axial / f.lateral).toFixed(1);
        ok(t.res.includes('module 14 gives about ' + ax + ' times more'), 'resolution: the axial factor is the simulator\'s, as module 14 shows it (' + ax + ')', t.res.slice(0, 600)); }
      await page.done(); }
    // (3) dose and threshold
    const r0 = Sim.resists[ress[0]], r1 = Sim.resists[ress[ress.length - 1]];
    const doseCases = [
      { 'd-res': ress[0], obj: r0.objective, power: r0.recipe.power, speed: r0.recipe.speed, hash: {} },
      { 'd-res': ress[ress.length - 1], obj: r1.objective, power: r1.recipe.power * 1.2, speed: r1.recipe.speed / 2, hash: { 'd-res': ress[ress.length - 1], 'd-power': r1.recipe.power * 1.2, 'd-speed': r1.recipe.speed / 2 } },
      { 'd-res': ress[0], obj: objs[objs.length - 1], power: r0.thresholdPercent * 0.5, speed: r0.referenceSpeed * 20, hash: { 'd-obj': objs[objs.length - 1], 'd-power': r0.thresholdPercent * 0.5, 'd-speed': r0.referenceSpeed * 20 } },
    ];
    for (const c of doseCases) {
      const page = await open(hashOf(Object.assign({ view: 'calc' }, c.hash)), { wait: 500 });
      const m = Sim.model({ objective: c.obj, resist: c['d-res'] }), w = m.window(c.speed), w2 = m.window(2 * c.speed), ratio = m.lineRatio(c.power, c.speed);
      const size = ratio > 1 ? m.lineSize(c.power, c.speed) : { width: 0, height: 0 };
      const got = await out(page), name = 'dose ' + JSON.stringify(c.hash) + ': ';
      near(got['d-ratio'].v, ratio, name + 'dose ratio');
      near(got['d-th'].v, w.threshold, name + 'threshold power'); near(got['d-dmg'].v, w.damage, name + 'damage limit');
      near(got['d-width'].v, size.width, name + 'line width'); near(got['d-height'].v, size.height, name + 'line height');
      near(got['d-mw'].v, c.power / 100 * m.referencePowerMw, name + 'milliwatts');
      near(got['d-double'].v, c.power * w2.threshold / w.threshold, name + 'power at twice the speed');
      near(got['d-floor'].v, isFinite(m.floorPercent) ? m.floorPercent : 0, name + 'floor power');
      near(got['d-sqrt2'].v, c.power * Math.SQRT2, name + '√2 times the power');
      eq(await page.evaluate(() => Array.from(document.querySelectorAll('#src-dose dd')).map(d => d.textContent)), ['thresholdPercent', 'referenceSpeed', 'floorPercent', 'damagePercent'].map(k => m.resist.sources[k]).filter(Boolean), name + 'the origins of the preset, word for word from PrintSim');
      ok(Math.abs(parseFloat(got['d-ratio'].text) - ratio) < 0.006, name + 'the text', got['d-ratio'].text);
      const far = c.speed > 10 * m.resist.referenceSpeed || c.speed < m.resist.referenceSpeed / 10;
      eq(await page.evaluate(() => !document.getElementById('warn-dose').hidden), far, name + 'the note about speeds far from the reference speed');
      eq(await page.inputValue('#d-obj'), c.obj, name + 'the objective follows the resist');
      await page.done();
    }
    // The law the page prints, asked from PrintSim and not assumed: P_th(v)² = P_floor² + (P_ref² − P_floor²) v / v_ref, and ρ = (P / P_th)².
    // If the simulator's physics changes again, this fails and the formula box of calculator 3 has to be rewritten.
    for (const rk of ress) for (const ok_ of objs) {
      const m = Sim.model({ objective: ok_, resist: rk }), vr = m.resist.referenceSpeed, floor = isFinite(m.floorPercent) ? m.floorPercent : 0, ref = m.window(vr).threshold;
      for (const f of [0.01, 0.3, 7, 150]) {
        const th = m.window(f * vr).threshold;
        ok(Math.abs(th * th - (floor * floor + (ref * ref - floor * floor) * f)) <= 1e-8 * th * th, 'PrintSim follows the threshold law the page prints: ' + rk + ' ' + ok_ + ' at ' + f + ' v_ref', [th, floor, ref]);
        ok(Math.abs(m.lineRatio(1.3 * th, f * vr) - 1.69) < 1e-8, 'PrintSim: ρ = (P / P_th)²: ' + rk + ' ' + ok_ + ' at ' + f + ' v_ref', m.lineRatio(1.3 * th, f * vr));
      }
    }
    // (4) writing time
    const rec = r0.recipe;
    for (const c of [{}, { 't-x': 50, 't-y': 20, 't-z': 10, 't-hatch': 0.5, 't-slice': 1, 't-speed': 20000 }, { 't-x': 300, 't-y': 250, 't-z': 40, 't-shell': 1, 't-wall': 8, 't-fill': 25 }]) {
      const page = await open(hashOf(Object.assign({ view: 'calc' }, c)), { wait: 500 });
      const X = c['t-x'] || 100, Y = c['t-y'] || 100, Z = c['t-z'] || 100, h = c['t-hatch'] || rec.hatching, s = c['t-slice'] || rec.slicing, v = c['t-speed'] || rec.speed;
      let lines = 0; for (let y = 0; y < Y - 1e-9; y += h) lines++;          // counted, not divided
      let layers = 0; for (let z = 0; z < Z - 1e-9; z += s) layers++;
      const got = await out(page), name = 'time ' + JSON.stringify(c) + ': ';
      ok(Math.abs(got['t-lines'].v - lines) <= 1 && Math.abs(got['t-layers'].v - layers) <= 1, name + 'lines and layers', [got['t-lines'].v, lines, got['t-layers'].v, layers]);
      near(got['t-path'].v, X * got['t-lines'].v * got['t-layers'].v, name + 'path');
      near(got['t-time'].v, got['t-path'].v / v, name + 'time = path / speed');
      near(got['t-settle'].v, got['t-lines'].v * got['t-layers'].v * Sim.machine.galvoSettlingMs / 1000, name + 'settling from PrintSim.machine');
      if (c['t-shell']) {
        const t = c['t-wall'], f = c['t-fill'] / 100, solid = X * Y * Z - (X - 2 * t) * (Y - 2 * t) * (Z - 2 * t), share = (solid + f * (X - 2 * t) * (Y - 2 * t) * (Z - 2 * t)) / (X * Y * Z);
        near(got['t-shelltime'].v, got['t-time'].v * share, name + 'shell and scaffold');
      } else ok(!got['t-shelltime'], name + 'no shell row unless asked for');
      eq(Number(await page.inputValue('#t-speed')), v, name + 'the speed in its box (default: PrintSim\'s recipe)');
      await page.done();
    }
    // (5) field and stitching
    for (const c of [{}, { 's-obj': objs[objs.length - 1], 's-x': 2500, 's-y': 900, 's-overlap': 5, 's-err': 0.1 }, { 's-x': 150, 's-y': 100, 's-block': 100, 's-overlap': 10, 's-err': 12 }]) {
      const page = await open(hashOf(Object.assign({ view: 'calc' }, c)), { wait: 500 });
      const key = c['s-obj'] || objs[0], o = Sim.objectives[key], X = c['s-x'] || 1000, Y = c['s-y'] || 1000;
      const b = c['s-block'] || Math.floor(o.field / Math.sqrt(2)), ov = c['s-overlap'] === undefined ? 2 : c['s-overlap'];
      const blocks = L => { let n = 1, end = b; while (end < L - 1e-9) { end += b - ov; n++; } return n; };   // laid one after another until the footprint is covered
      const nx = blocks(X), ny = blocks(Y);
      const got = await out(page), name = 'field ' + JSON.stringify(c) + ': ';
      near(got['s-field'].v, o.field, name + 'field of the objective, from PrintSim');
      // the printed text, not only the number: a whole number of micrometres keeps its zeros (200 µm was once shown as "2 µm")
      if (Number.isInteger(o.field) && o.field >= 1 && o.field < 1000) eq(got['s-field'].text, o.field + ' µm', name + 'field of the objective, the text');
      for (const k of Object.keys(got)) {   // every length printed in micrometres is its number to three figures
        const m = /^(-?[\d.]+) µm$/.exec(got[k].text);
        if (m && isFinite(got[k].v) && got[k].v !== 0) ok(Math.abs(Number(m[1]) - got[k].v) <= 0.006 * Math.abs(got[k].v), name + 'the printed length of ' + k + ' is its number', 'printed ' + got[k].text + ', number ' + got[k].v);
      }
      near(got['s-fit'].v, o.field / Math.sqrt(2), name + 'square inside the field');
      eq(got['s-n'].v, nx * ny, name + 'blocks'); eq(got['s-n'].text, nx + ' × ' + ny + ' = ' + nx * ny, name + 'blocks, the text');
      eq(got['s-seams'].v, (nx - 1) * ny + (ny - 1) * nx, name + 'seams'); eq(got['s-moves'].v, nx * ny - 1, name + 'stage moves');
      near(got['s-movetime'].v, (nx * ny - 1) * (b - ov) / Sim.machine.stageVelocity, name + 'stage time, velocity from PrintSim');
      const rk = ress.find(k => Sim.resists[k].objective === key), err = c['s-err'] === undefined ? 1.5 : c['s-err'];
      if (rk) near(got['s-widths'].v, err / Sim.model({ objective: key, resist: rk }).lineSize(Sim.resists[rk].recipe.power, Sim.resists[rk].recipe.speed).width, name + 'error in line widths');
      eq(Number(await page.inputValue('#s-block')), b, name + 'the block in its box');
      eq(await page.evaluate(() => document.querySelectorAll('.calc-tiles .tile').length), nx * ny, name + 'the picture has one square per block');
      await page.done();
    }
    // results follow the typing; a preset fills its inputs; the address round-trips
    const page = await open('#view=calc', { wait: 600 });
    await page.fill('#f-ratio', '4');
    near((await out(page))['f-vox-l'].v, Sim.optics({ na: Sim.objectives[objs[0]].na, n: Sim.objectives[objs[0]].n, wavelength: wl0 }).voxel(4).length, 'typing a dose updates the voxel');
    await page.selectOption('#f-obj', objs[objs.length - 1]);
    eq(Number(await page.inputValue('#f-na')), Sim.objectives[objs[objs.length - 1]].na, 'choosing an objective fills NA');
    await page.fill('#f-na', '0.5');
    await page.fill('#f-ratio', '');
    eq(page.errs, [], 'an empty box is no error');
    await page.fill('#f-ratio', '0.9');
    eq((await out(page))['f-vox-w'].text, 'nothing hardens', 'below the threshold nothing hardens');
    await page.fill('#f-ratio', '2.5');
    await page.selectOption('#d-res', ress[ress.length - 1]);
    await page.waitForTimeout(400);
    const hash = await page.evaluate(() => location.hash), before = await out(page), stateBefore = await page.evaluate(() => window.DLW_DASHBOARD.state().c);
    ok(/f-na=0\.5/.test(hash) && /f-ratio=2\.5/.test(hash) && hash.includes('d-res=' + ress[ress.length - 1]), 'the inputs are in the address', hash);
    const again = await open(hash, { wait: 600 });
    eq(await out(again), before, 'the calculators round-trip through the address');
    eq(await again.evaluate(() => window.DLW_DASHBOARD.state().c), stateBefore, 'and so does their state');
    eq(await again.evaluate(() => location.hash), hash, 'and the address stays as it was');
    eq(again.errs.concat(page.errs), [], 'no errors while calculating');
    ok(await again.evaluate(() => Array.from(document.querySelectorAll('.calc')).every(c => c.querySelector('.formula').textContent.length > 20 && c.querySelector('.assume').textContent.length > 40 && c.querySelector('.label').textContent.length > 10)), 'every calculator states its formula, its assumptions and its source');
    eq(await again.evaluate(() => document.querySelectorAll('.calc').length), 5, 'five calculators');
    await again.done(); await page.done();
  }

  await browser.close();
  console.log(passes + ' passed, ' + fails + ' failed');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.log('the test itself broke:', e); console.log(passes + ' passed, ' + (fails + 1) + ' failed'); process.exit(1); });
