// node test-library.js   (run from anywhere; needs playwright)
// Tests of library/index.html from file://, with the expected numbers computed here from
// data/papers.json by code that does not share anything with assets/library.js.
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const ROOT = require('path').resolve(__dirname, '..', '..') + '/';
const URL_ = 'file://' + ROOT + 'library/index.html';
// The parts the navigation shows: read from PARTS in assets/common.js, so this test follows it.
const READY = (() => {
  const src = require('fs').readFileSync(ROOT + 'assets/common.js', 'utf8');
  const out = [];
  for (const m of src.matchAll(/\["([^"]+)",\s*"([^"]*)",\s*true\]/g)) out.push({ name: m[1], folder: m[2] });
  return out;
})();
const NAV = cur => READY.map(p => p.name + (p.name === 'Course' ? '*' + cur : '')).join('|');
const NAV_HREFS = READY.map(p => p.folder ? p.folder + '/index.html' : 'index.html#course').join(' ');
const SHOTS = path.join(require('os').tmpdir(), 'dlw-library-shots');   // pictures stay out of the repository
fs.mkdirSync(SHOTS, { recursive: true });
const P = JSON.parse(fs.readFileSync(ROOT + 'data/papers.json', 'utf8')).papers;
// The data names a paper's modules by folder number; the page shows course numbers, which are the
// order of MODULES in assets/common.js (16-safety is module 7). Read that order here.
const COURSE = (() => {
  const src = fs.readFileSync(ROOT + 'assets/common.js', 'utf8');
  const list = src.slice(src.indexOf('const MODULES = ['), src.indexOf('];', src.indexOf('const MODULES = [')));
  const folders = Array.from(list.matchAll(/^\s*\["(\d\d-[^"]+)"/gm)).map(m => m[1]);
  return new Map(folders.map((f, i) => [parseInt(f, 10), i + 1]));
})();
P.forEach(p => { p.modules = (p.modules || []).map(n => COURSE.get(n) || n); });
const BY = new Map(P.map(p => [p.id, p]));

let fails = 0, passes = 0;
function ok(cond, name, extra) {
  if (cond) { passes++; return; }
  fails++;
  console.log('FAIL  ' + name + (extra !== undefined ? '   -> ' + (typeof extra === 'string' ? extra : JSON.stringify(extra)) : ''));
}
function eq(a, b, name) { ok(a === b, name, 'got ' + JSON.stringify(a) + ', expected ' + JSON.stringify(b)); }
ok(COURSE.size === 20 && COURSE.get(16) === 7 && COURSE.get(7) === 8 && COURSE.get(15) === 18 && COURSE.get(6) === 6 && COURSE.get(17) === 19 && COURSE.get(19) === 16 && COURSE.get(20) === 17, 'the course order of assets/common.js: Safety is module 7, waveguides 16, infiltration 17', Array.from(COURSE));

// ---- the expected counts, from the data
const journal = p => p.type === 'article' || p.type === 'review';
const TYPE = {
  all: () => true, article: p => p.type === 'article', review: p => p.type === 'review',
  conference: p => p.type === 'conference-paper' || p.type === 'conference-abstract',
  'book-chapter': p => p.type === 'book-chapter', preprint: p => p.type === 'preprint', dissertation: p => p.type === 'dissertation',
};
const GROUP = { rptu: p => p.group === 'RPTU' || p.group === 'both', kit: p => p.group === 'KIT' || p.group === 'both', both: p => p.group === 'both' };
function expected(f) {
  return P.filter(p => (f.type ? TYPE[f.type](p) : journal(p)) && (f.versions || !p.version_of) &&
    (!f.group || GROUP[f.group](p)) && (!f.kind || p.relevance === f.kind) && (!f.topic || p.topics.includes(f.topic)) &&
    (!f.module || p.modules.includes(f.module)) && (!f.from || p.year >= f.from) && (!f.to || p.year <= f.to));
}
const slug = t => t.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const noAccent = s => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const searchable = p => noAccent([p.title, p.authors.join(' '), p.venue || '', p.year, p.summary || '',
  p.structure ? [p.structure.name, p.structure.what, p.structure.dimensions].join(' ') : '', p.doi || ''].join(' '));
const TOPICS = [...new Set(P.flatMap(p => p.topics))];
const YEARS = P.map(p => p.year), FIRST = Math.min(...YEARS), LAST = Math.max(...YEARS);

// ---- a small BibTeX reader of our own: one entry, braces must balance, fields are name = {value}
function readBib(text) {
  const m = /^@([a-z]+)\{([^,\s{}]+),\n([\s\S]*)\n\}\n$/.exec(text);
  if (!m) return { error: 'does not have the shape @type{key,\\n fields \\n}' };
  const out = { type: m[1], key: m[2], fields: {} };
  let i = 0;
  const body = m[3];
  while (i < body.length) {
    const head = /^\s*([a-z]+) = \{/.exec(body.slice(i));
    if (!head) return { error: 'no field at: ' + body.slice(i, i + 40) };
    i += head[0].length;
    let depth = 1, value = '';
    while (i < body.length && depth > 0) {
      const c = body[i];
      if (c === '\\') { value += c + (body[i + 1] || ''); i += 2; continue; }
      if (c === '{') depth++;
      if (c === '}') depth--;
      if (depth > 0) value += c;
      i++;
    }
    if (depth !== 0) return { error: 'braces do not balance in ' + head[1] };
    if (out.fields[head[1]] !== undefined) return { error: 'field twice: ' + head[1] };
    out.fields[head[1]] = value;
    const sep = /^,\n|^$/.exec(body.slice(i));
    if (!sep) return { error: 'after ' + head[1] + ' comes: ' + JSON.stringify(body.slice(i, i + 10)) };
    i += sep[0].length;
  }
  return out;
}
// Back from LaTeX to plain text, for the characters the data has (to compare with the data).
function untex(s) {
  return s.replace(/\$_\{([^}]*)\}\$/g, '$1').replace(/\$\^\{([^}]*)\}\$/g, '$1').replace(/\\textit\{([^}]*)\}/g, '$1')
    .replace(/\{\\ss\}/g, 'ß').replace(/\{\\v\{([A-Za-z])\}\}/g, (m, c) => (c + '\u030c').normalize('NFC'))
    .replace(/\{\\(["'`^~.=])([A-Za-z])\}/g, (m, a, c) => (c + { '"': '\u0308', "'": '\u0301', '`': '\u0300', '^': '\u0302', '~': '\u0303', '.': '\u0307', '=': '\u0304' }[a]).normalize('NFC'))
    .replace(/\$\\mu\$/g, 'μ').replace(/\$\\lambda\$/g, 'λ').replace(/\$\\pi\$/g, 'π').replace(/\$\\times\$/g, '×')
    .replace(/\\textregistered\{\}/g, '®').replace(/\\,/g, '\u2009').replace(/``/g, '“').replace(/''/g, '”')
    .replace(/---/g, '—').replace(/--/g, '–').replace(/\\([&%$#_{}])/g, '$1');
}
const same = (a, b) => a.normalize('NFC').replace(/[\u2010\u2011]/g, '-').replace(/’/g, "'") === b.normalize('NFC').replace(/[\u2010\u2011]/g, '-').replace(/’/g, "'");

async function open(browser, opts, hash) {
  const ctx = await browser.newContext(Object.assign({ viewport: { width: 1280, height: 900 } }, opts));
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', e => errs.push('pageerror: ' + e));
  page.on('console', c => { if (c.type() === 'error') errs.push('console: ' + c.text()); });
  page.on('requestfailed', r => errs.push('failed: ' + r.url()));
  await page.goto(URL_ + (hash ? '#' + hash : ''));
  await page.waitForFunction(() => window.DLW_LIBRARY && document.querySelector('#count').textContent.length > 0, null, { timeout: 5000 }).catch(() => errs.push('library did not start'));
  return { ctx, page, errs };
}
const shown = page => page.evaluate(() => parseInt(document.querySelector('#count').textContent, 10));
const ids = page => page.evaluate(() => window.DLW_LIBRARY.results());
// a change of the address is handled in a later task: let that task run
const settle = page => page.evaluate(() => new Promise(r => setTimeout(r, 30)));
const sideways = page => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

(async () => {
  const browser = await chromium.launch();
  const t0 = Date.now();

  // ---------------------------------------------------------------- 1. four layouts: clean, and the frame is right
  for (const [scheme, width] of [['light', 1280], ['dark', 1280], ['light', 390], ['dark', 390]]) {
    const tag = scheme + ' ' + width + ': ';
    const { ctx, page, errs } = await open(browser, { viewport: { width, height: 900 }, colorScheme: scheme });
    await page.waitForTimeout(600);
    eq(await shown(page), expected({}).length, tag + 'default count');
    eq(await sideways(page), 0, tag + 'no sideways scroll');
    const frame = await page.evaluate(() => ({
      nav: Array.from(document.querySelectorAll('.site-nav a')).map(a => a.textContent + (a.getAttribute('aria-current') ? '*' + a.getAttribute('aria-current') : '') + (getComputedStyle(a).display === 'none' ? ' (hidden)' : '')),
      theme: !!document.querySelector('.site-nav button.theme'),
      footer: document.querySelector('footer.site').textContent,
      bg: getComputedStyle(document.body).backgroundColor, ink: getComputedStyle(document.body).color,
      rendered: document.querySelectorAll('#list > li').length,
      cards: document.querySelectorAll('#start-list > li').length,
      bars: document.querySelectorAll('#years-plot svg path, #years-plot svg rect[class^="s-"]').length,
      topicBars: document.querySelectorAll('#topic-bars li').length,
      h1: document.querySelector('h1').textContent,
      headerH: document.querySelector('header.site').offsetHeight,
      libTop: getComputedStyle(document.querySelector('main')).getPropertyValue('--lib-top'),
      navRight: Math.max(...Array.from(document.querySelectorAll('.site-nav > *')).map(n => n.getBoundingClientRect().right)),
      vw: document.documentElement.clientWidth,
    }));
    ok(frame.nav.join('|').includes('Library*page'), tag + 'Library is the current page in the navigation', frame.nav);
    ok(frame.nav.length === READY.length && frame.nav[0].startsWith('Course'), tag + 'navigation shows only the ready parts', frame.nav);
    ok(frame.theme, tag + 'theme switch is there');
    ok(!/Module \d+ of/.test(frame.footer) && /Library/.test(frame.footer), tag + 'footer of a part, not of a module', frame.footer);
    ok(frame.navRight <= frame.vw, tag + 'navigation ends inside the window', frame);
    eq(frame.rendered, 24, tag + 'first part of the list is 24 entries');
    eq(frame.cards, 8, tag + 'start here has 8 cards');
    eq(frame.topicBars, TOPICS.length, tag + 'one bar per topic');
    ok(frame.bars >= 23, tag + 'year chart has bars', frame.bars);
    eq(frame.libTop.trim(), frame.headerH + 'px', tag + 'sticky bar offset = header height');
    const lum = c => { const m = c.match(/[\d.]+/g).map(Number); return 0.2126 * m[0] + 0.7152 * m[1] + 0.0722 * m[2]; };
    ok(scheme === 'dark' ? lum(frame.bg) < 40 && lum(frame.ink) > 200 : lum(frame.bg) > 230 && lum(frame.ink) < 60, tag + 'page colours follow the theme', frame);
    // chart colours differ from the page and from each other in this theme
    const cols = await page.evaluate(() => ['s-rptu', 's-both', 's-kit'].map(c => { const n = document.querySelector('#years-plot .' + c); return n ? getComputedStyle(n).fill : null; }));
    ok(new Set(cols).size === 3 && !cols.includes(null), tag + 'three series colours', cols);
    if (width === 390) {
      const panel = await page.evaluate(() => getComputedStyle(document.querySelector('#filters')).display);
      eq(panel, 'none', tag + 'filters are folded away on a phone');
      await page.click('#filters-toggle');
      eq(await page.evaluate(() => getComputedStyle(document.querySelector('#filters')).display), 'block', tag + 'filters open with the button');
      eq(await page.getAttribute('#filters-toggle', 'aria-expanded'), 'true', tag + 'button says it is open');
      eq(await sideways(page), 0, tag + 'no sideways scroll with the filters open');
      // choose a topic on the phone
      const t = TOPICS[3];
      await page.locator('#f-topic label.chip', { hasText: t }).first().click();
      eq(await shown(page), expected({ topic: t }).length, tag + 'topic chip on a phone');
      eq(await sideways(page), 0, tag + 'no sideways scroll after filtering');
      await page.click('#reset');
      await page.click('#filters-toggle');
      eq(await page.evaluate(() => getComputedStyle(document.querySelector('#filters')).display), 'none', tag + 'filters fold away again');
    }
    // scroll through the whole page: more entries arrive, still clean
    const h = await page.evaluate(() => document.documentElement.scrollHeight);
    for (let y = 0; y < h; y += 700) await page.evaluate(v => window.scrollTo(0, v), y);
    await page.waitForTimeout(300);
    ok(await page.evaluate(() => document.querySelectorAll('#list > li').length) > 24, tag + 'more entries arrive on scrolling');
    eq(await sideways(page), 0, tag + 'no sideways scroll after scrolling through');
    if (scheme === 'dark' || width === 390) {
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.waitForTimeout(150);
      await page.screenshot({ path: path.join(SHOTS, `top-${scheme}-${width}.png`) });
      await page.evaluate(() => document.querySelector('#list').scrollIntoView());
      await page.evaluate(() => window.scrollBy(0, -160));
      await page.waitForTimeout(150);
      await page.screenshot({ path: path.join(SHOTS, `list-${scheme}-${width}.png`) });
    }
    ok(errs.length === 0, tag + 'no console errors, no failed requests', errs);
    await ctx.close();
  }

  // ---------------------------------------------------------------- 2. search
  {
    const { ctx, page, errs } = await open(browser, {}, 'type=all&versions=1');
    eq(await shown(page), P.length, 'type=all&versions=1 shows every entry');
    const search = async q => { await page.fill('#q', q); return ids(page); };
    for (const q of ['Jorg', 'Jörg', 'jorg', 'JÖRG', 'Joerg']) {
      const got = await search(q);
      const must = P.filter(p => p.authors.some(a => /J(ö|o\u0308|oe|o)rg/.test(a)));
      ok(must.every(p => got.includes(p.id)), 'search "' + q + '" finds every paper with an author Jörg (' + must.length + ')', must.filter(p => !got.includes(p.id)).map(p => p.title.slice(0, 40)));
      ok(got.every(id => /jorg|joerg/.test(searchable(BY.get(id)))), 'search "' + q + '" shows nothing without Jörg', got.filter(id => !/jorg|joerg/.test(searchable(BY.get(id)))).map(id => BY.get(id).title));
      if (q === 'Jorg') {
        const christina = P.filter(p => p.authors.includes('Christina Jörg'));
        ok(christina.length > 0 && christina.every(p => got.includes(p.id)), '"Jorg" finds the papers of Christina Jörg (' + christina.length + ')');
      }
    }
    const sets = {};
    for (const q of ['Muller', 'Müller', 'Mueller']) {
      const got = sets[q] = await search(q);
      const must = P.filter(p => p.authors.some(a => /M(ü|u\u0308|ue|u)ller/.test(a)));
      ok(must.length > 0 && must.every(p => got.includes(p.id)), 'search "' + q + '" finds every paper with an author Müller or Mueller (' + must.length + ')', must.filter(p => !got.includes(p.id)).map(p => p.authors.join(',').slice(0, 80)));
      ok(got.every(id => /muller|mueller/.test(searchable(BY.get(id)))), 'search "' + q + '" shows nothing without the name');
    }
    eq(sets.Muller.length, sets['Müller'].length, 'Muller and Müller give the same number');
    // words are AND, the year and the venue are searched, the hyphen of the publishers is an ordinary hyphen
    const two = await search('von freymann 2015');
    const exp2 = P.filter(p => { const s = searchable(p); return s.includes('von') && s.includes('freymann') && s.includes('2015'); });
    eq(two.length, exp2.length, 'two words and a year');
    const hy = await search('Micro-printing');
    const expHy = P.filter(p => searchable(p).replace(/[\u2010-\u2015]/g, '-').includes('micro-printing'));
    ok(expHy.length > 0, 'the data has "Micro-printing" with some hyphen');
    eq(hy.length, expHy.length, 'a typed hyphen finds the publishers\' hyphen');
    eq((await search('As2S3')).length, P.filter(p => p.title.replace(/<[^>]+>/g, '').includes('As2S3')).length, 'markup in a title does not hide it from the search');
    eq((await search('10.1063/1.4994806')).length, 1, 'a DOI finds its paper');
    // nothing found: the page says how to widen
    await search('silver zzzzqq');
    eq(await shown(page), 0, 'nonsense finds nothing');
    const empty = await page.evaluate(() => { const b = document.querySelector('.lib-empty'); return b ? { text: b.textContent, buttons: Array.from(b.querySelectorAll('button')).map(x => x.textContent) } : null; });
    ok(empty && empty.buttons.some(b => /without the word “zzzzqq”/.test(b)) && empty.buttons.some(b => /Reset all filters/.test(b)), 'empty result offers ways to widen', empty);
    await page.click('#count button');
    ok(await page.evaluate(() => { const b = document.querySelector('.lib-empty'), r = b.getBoundingClientRect(), bar = document.querySelector('#bar').getBoundingClientRect(); return b.contains(document.activeElement) && r.top >= bar.bottom - 1 && r.top < innerHeight; }), 'the bar leads to the advice and puts the focus there');
    await page.locator('.lib-empty button', { hasText: 'without the word “zzzzqq”' }).click();
    eq(await page.inputValue('#q'), 'silver', 'the offer was taken: search text is "silver"');
    eq(await shown(page), P.filter(p => searchable(p).includes('silver')).length, '"silver" count');
    ok(!(await page.$('.lib-empty')), 'the empty note is gone');
    // typing stays quick: time of one keystroke's work, over a run of keystrokes
    await page.fill('#q', '');
    const times = await page.evaluate(() => {
      const input = document.querySelector('#q'), out = [];
      for (const text of ['p', 'ph', 'pho', 'phot', 'photo', 'photon', 'photoni', 'photonic', 'photonic c', 'photonic cr', '']) {
        const t = performance.now();
        input.value = text;
        input.dispatchEvent(new Event('input', { bubbles: true }));
        void document.body.offsetHeight; // layout too
        out.push(performance.now() - t);
      }
      return out;
    });
    ok(Math.max(...times) < 60, 'a keystroke costs under 60 ms with layout (worst ' + Math.max(...times).toFixed(1) + ' ms, median ' + times.slice().sort((a, b) => a - b)[5].toFixed(1) + ' ms)', times.map(t => +t.toFixed(1)));
    console.log('info  keystroke times ms: ' + times.map(t => t.toFixed(1)).join(' '));
    ok(errs.length === 0, 'search: no errors', errs);
    await ctx.close();
  }

  // ---------------------------------------------------------------- 3. every filter, against the data
  {
    const { ctx, page, errs } = await open(browser, {});
    const go = async hash => { await page.evaluate(h => { location.hash = h; }, hash); await settle(page); return shown(page); };
    // by the controls
    for (const g of ['rptu', 'kit', 'both']) {
      await page.locator('#f-group label.chip').nth(['rptu', 'kit', 'both'].indexOf(g) + 1).click();
      eq(await shown(page), expected({ group: g }).length, 'group chip ' + g);
    }
    await page.locator('#f-group label.chip').nth(0).click();
    for (const [i, k] of ['core', 'made-with', 'context'].entries()) {
      await page.locator('#f-kind label.chip').nth(i + 1).click();
      eq(await shown(page), expected({ kind: k }).length, 'kind chip ' + k);
    }
    // a second click on the chosen chip lets go of it
    await page.locator('#f-kind label.chip').nth(3).click();
    eq(await shown(page), expected({}).length, 'second click on a chip lets go');
    // the numbers on the topic chips follow the other filters
    await page.locator('#f-group label.chip').nth(1).click();
    const chipNumbers = await page.evaluate(() => Array.from(document.querySelectorAll('#f-topic label.chip')).map(l => [l.querySelector('input').value, Number(l.querySelector('.n').textContent)]));
    for (const [topic, n] of chipNumbers) eq(n, expected({ group: 'rptu', topic: topic || undefined }).length, 'chip number for "' + (topic || 'all topics') + '" with group rptu');
    eq(chipNumbers.length, TOPICS.length + 1, 'eighteen topic chips and "all"');
    for (const t of TOPICS.slice(0, 4)) {
      await page.locator('#f-topic label.chip input[value="' + t + '"]').check({ force: true });
      eq(await shown(page), expected({ group: 'rptu', topic: t }).length, 'topic chip "' + t + '" with group rptu');
    }
    await page.click('#reset');
    eq(await shown(page), expected({}).length, 'reset');
    eq(await page.evaluate(() => location.hash), '', 'reset empties the address');
    const moduleOptions = await page.evaluate(() => Array.from(document.querySelectorAll('#f-module option')).map(o => [Number(o.value), o.textContent]));
    for (const [n, text] of moduleOptions.filter(o => o[0])) {
      await page.selectOption('#f-module', String(n));
      eq(await shown(page), expected({ module: n }).length, 'module ' + n);
      ok(text.includes('(' + expected({ module: n }).length + ')'), 'module option carries its number: ' + text);
    }
    ok(moduleOptions.some(o => o[1].startsWith('Module 11: Dose and the proximity effect')) && moduleOptions.some(o => o[1].startsWith('Module 10: Oil immersion')), 'module titles and numbers come from the course order', moduleOptions[10]);
    await page.selectOption('#f-module', '0');
    for (const t of Object.keys(TYPE)) {
      await page.selectOption('#f-type', t);
      eq(await shown(page), expected({ type: t }).length, 'type ' + t);
    }
    await page.check('#f-versions');
    eq(await shown(page), expected({ type: 'dissertation', versions: true }).length, 'versions switch (dissertations)');
    await page.selectOption('#f-type', 'all');
    eq(await shown(page), P.length, 'every type with versions = all entries');
    await page.uncheck('#f-versions');
    eq(await shown(page), P.filter(p => !p.version_of).length, 'every type without versions');
    eq(Number(await page.textContent('#versions-n')), P.filter(p => p.version_of).length, 'the switch says how many versions there are');
    await page.selectOption('#f-type', 'journal');
    await page.selectOption('#f-from', '2015');
    eq(await shown(page), expected({ from: 2015 }).length, 'from 2015');
    await page.selectOption('#f-to', '2019');
    eq(await shown(page), expected({ from: 2015, to: 2019 }).length, '2015 to 2019');
    await page.selectOption('#f-from', '2022');
    eq(await shown(page), expected({ from: 2022, to: 2022 }).length, 'from after to: one year');
    await page.click('#reset');
    // sort
    await page.selectOption('#sort', 'cited');
    let order = await ids(page);
    ok(order.every((id, i) => i === 0 || BY.get(order[i - 1]).cited_by >= BY.get(id).cited_by), 'most cited first');
    await page.selectOption('#sort', 'title');
    order = await ids(page);
    const key = id => noAccent(BY.get(id).title.replace(/<[^>]+>/g, '')).replace(/[\u2010-\u2015]/g, '-').replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, ' ');
    ok(order.every((id, i) => i === 0 || key(order[i - 1]) <= key(id)), 'by title', order.map(key).filter((k, i, a) => i && a[i - 1] > k).slice(0, 3));
    await page.selectOption('#sort', 'newest');
    order = await ids(page);
    ok(order.every((id, i) => i === 0 || BY.get(order[i - 1]).year >= BY.get(id).year), 'newest first');
    // by the address: every topic, every group and kind, combinations
    for (const t of TOPICS) eq(await go('topic=' + slug(t)), expected({ topic: t }).length, 'address topic=' + slug(t));
    for (const g of ['rptu', 'kit', 'both']) for (const k of ['core', 'made-with', 'context'])
      eq(await go('group=' + g + '&kind=' + k), expected({ group: g, kind: k }).length, 'address group=' + g + '&kind=' + k);
    eq(await go('topic=metals&group=rptu&module=5&type=all'), expected({ topic: 'metals', group: 'rptu', module: 5, type: 'all' }).length, 'address with four filters');
    eq(await go('from=2010&to=2012&type=conference&versions=1'), expected({ from: 2010, to: 2012, type: 'conference', versions: true }).length, 'address years + type + versions');
    eq(await go('topic=nonsense&group=xyz&module=99&sort=upside'), expected({}).length, 'unknown values in the address are ignored');
    // one entry
    const one = P.find(p => p.version_of);
    eq(await go('paper=' + one.id), 1, 'address paper=<id> shows one entry');
    ok((await page.textContent('#list')).includes('A version of an entry in this list'), 'a conference version names its article');
    await page.click('#active button');
    eq(await shown(page), expected({}).length, 'leaving the one-entry view');
    // the overview links open the list with the number the bar shows
    const topicLink = await page.evaluate(() => { const a = document.querySelector('#topic-bars a'); return [a.getAttribute('href'), Number(a.querySelector('.n').textContent)]; });
    await page.click('#topic-bars a');
    await settle(page);
    eq(await shown(page), topicLink[1], 'topic bar link shows as many entries as the bar says');
    eq(topicLink[1], Math.max(...TOPICS.map(t => P.filter(p => p.topics.includes(t)).length)), 'the first topic bar is the largest topic');
    // the year chart: keyboard, readout, table
    await page.focus('#years-plot');
    await page.keyboard.press('End');
    const lastYear = P.filter(p => p.year === LAST).length;
    ok((await page.textContent('#years-readout')).startsWith(LAST + ': ' + lastYear + ' entr'), 'year chart readout by keyboard', await page.textContent('#years-readout'));
    await page.keyboard.press('ArrowLeft');
    ok((await page.textContent('#years-readout')).startsWith((LAST - 1) + ': ' + P.filter(p => p.year === LAST - 1).length), 'arrow left reads the year before');
    await page.keyboard.press('Enter');
    eq(await shown(page), P.filter(p => p.year === LAST - 1).length, 'Enter on a year shows that year, every type');
    const table = await page.evaluate(() => Array.from(document.querySelectorAll('#years-table tbody tr')).map(r => Array.from(r.cells).map(c => Number(c.textContent))));
    ok(table.length === LAST - FIRST + 1 && table.every(r => r[4] === P.filter(p => p.year === r[0]).length && r[1] === P.filter(p => p.year === r[0] && p.group === 'RPTU').length
      && r[2] === P.filter(p => p.year === r[0] && p.group === 'both').length && r[3] === P.filter(p => p.year === r[0] && p.group === 'KIT').length), 'the table of the year chart matches the data');
    // start here follows its rule
    const ranked = P.filter(p => journal(p) && !p.version_of && p.relevance === 'core' && p.topics.includes('review or tutorial')).sort((a, b) => b.cited_by - a.cited_by || b.year - a.year);
    const rule = ranked.filter(p => p.group !== 'KIT').slice(0, 4).concat(ranked.filter(p => p.group === 'KIT').slice(0, 4));
    const cards = await page.evaluate(() => Array.from(document.querySelectorAll('#start-list h3')).map(h => h.textContent));
    ok(cards.length === 8 && cards.every((t, i) => t === rule[i].title.replace(/<[^>]+>/g, '')), 'start here = the rule on the page', cards);
    await page.click('#start-all');
    eq(await shown(page), ranked.length, '"show all of them" gives all entries the rule ranks');
    // the introduction counts
    const facts = await page.evaluate(() => Object.fromEntries(Array.from(document.querySelectorAll('.lib-about [data-n]')).map(n => [n.dataset.n, Number(n.textContent)])));
    const want = { count: P.length, first: FIRST, last: LAST, rptu: P.filter(GROUP.rptu).length, kit: P.filter(GROUP.kit).length, both: P.filter(GROUP.both).length,
      core: P.filter(p => p.relevance === 'core').length, made: P.filter(p => p.relevance === 'made-with').length, context: P.filter(p => p.relevance === 'context').length,
      crossref: P.filter(p => p.checked === 'crossref').length, full: P.filter(p => p.basis === 'full text').length, title: P.filter(p => p.basis === 'title').length };
    eq(JSON.stringify(facts), JSON.stringify(want), 'the numbers of the introduction');
    ok(errs.length === 0, 'filters: no errors', errs);
    await ctx.close();
  }

  // ---------------------------------------------------------------- 4. the address round-trips
  {
    const { ctx, page, errs } = await open(browser, {});
    await page.fill('#q', 'silver');
    await page.locator('#f-topic label.chip input[value="metals"]').check({ force: true });
    await page.locator('#f-group label.chip input[value="rptu"]').check({ force: true });
    await page.selectOption('#f-module', '11');
    await page.waitForTimeout(400);
    eq(await page.evaluate(() => location.hash), '#topic=metals&group=rptu&q=silver&module=11', 'the address after four choices');
    let before = { ids: await ids(page), n: await shown(page) };
    const exp = expected({ topic: 'metals', group: 'rptu', module: 11 }).filter(p => searchable(p).includes('silver'));
    eq(before.n, exp.length, 'count of that view');
    await page.reload();
    await page.waitForFunction(() => window.DLW_LIBRARY);
    eq(JSON.stringify(await ids(page)), JSON.stringify(before.ids), 'after a reload: the same entries in the same order');
    const controls = await page.evaluate(() => ({ q: document.querySelector('#q').value, module: document.querySelector('#f-module').value,
      topic: (document.querySelector('#f-topic input:checked') || {}).value, group: (document.querySelector('#f-group input:checked') || {}).value,
      chips: Array.from(document.querySelectorAll('#active button')).map(b => b.textContent) }));
    eq(JSON.stringify([controls.q, controls.module, controls.topic, controls.group]), JSON.stringify(['silver', '11', 'metals', 'rptu']), 'after a reload: the controls show the view');
    ok(controls.chips.some(c => c.includes('behind module 11: Dose and the proximity effect')), 'the bar names the module', controls.chips);
    // a fuller view, with every kind of value
    await page.click('#reset');
    await page.fill('#q', 'von Freymann & Jörg');
    await page.locator('#f-kind label.chip input[value="made-with"]').check({ force: true });
    await page.selectOption('#f-type', 'all');
    await page.check('#f-versions');
    await page.selectOption('#f-from', '2012');
    await page.selectOption('#f-to', '2024');
    await page.selectOption('#sort', 'cited');
    await page.locator('#f-topic label.chip input[value="topological photonics and waveguides"]').check({ force: true });
    await page.waitForTimeout(400);
    const hash = await page.evaluate(() => location.hash);
    eq(hash, '#topic=topological-photonics-and-waveguides&kind=made-with&q=von+Freymann+%26+J%C3%B6rg&from=2012&to=2024&type=all&versions=1&sort=cited', 'a full address');
    before = { ids: await ids(page), state: await page.evaluate(() => window.DLW_LIBRARY.state()) };
    const page2 = await ctx.newPage();
    await page2.goto(URL_ + hash);
    await page2.waitForFunction(() => window.DLW_LIBRARY);
    eq(JSON.stringify(await ids(page2)), JSON.stringify(before.ids), 'the address opened in a new tab: the same entries');
    eq(JSON.stringify(await page2.evaluate(() => window.DLW_LIBRARY.state())), JSON.stringify(before.state), 'and the same state');
    // a linked view starts at the list
    await page2.waitForTimeout(500);
    const pos = await page2.evaluate(() => ({ list: document.querySelector('#list').getBoundingClientRect().top, bar: document.querySelector('#bar').getBoundingClientRect().bottom, y: window.scrollY }));
    ok(pos.y > 200 && pos.list >= pos.bar - 1 && pos.list < pos.bar + 60, 'a linked view opens at the list, first entry under the bar', pos);
    // back and forward work for links inside the page
    await page2.click('#topic-bars a');
    await settle(page2);
    const afterLink = await shown(page2);
    ok(afterLink !== before.ids.length, 'a link inside the page changes the view');
    await page2.goBack();
    await page2.waitForTimeout(200);
    eq(JSON.stringify(await ids(page2)), JSON.stringify(before.ids), 'back returns to the view before');
    ok(errs.length === 0, 'address: no errors', errs);
    await ctx.close();
  }

  // ---------------------------------------------------------------- 5. an entry, the reference and BibTeX
  {
    const { ctx, page, errs } = await open(browser, { permissions: ['clipboard-read', 'clipboard-write'] }, 'type=all&versions=1');
    // three entries with awkward characters, and three more of other types
    const picks = [
      P.find(p => p.title.includes('<inf>')),
      P.find(p => p.authors.some(a => /Č|ė|ý/.test(a))) || P.find(p => p.authors.some(a => /é/.test(a))),
      P.find(p => /&/.test(p.venue || '') && /\u2010/.test(p.title) && p.authors.some(a => /ö|ü/.test(a))),
      P.find(p => p.type === 'preprint' && p.arxiv),
      P.find(p => p.type === 'dissertation'),
      P.find(p => p.type === 'conference-paper' && p.doi),
      P.find(p => /μ/.test(p.title)), P.find(p => /_/.test(p.title + p.venue + p.authors.join(''))), P.find(p => /®|×|π|λ/.test(p.title)),
    ].filter(Boolean);
    ok(picks.length >= 6, 'found entries with awkward characters', picks.length);
    for (const p of picks) {
      const bib = await page.evaluate(id => window.DLW_LIBRARY.bibtex(id), p.id);
      const r = readBib(bib);
      const tag = 'BibTeX of "' + p.title.slice(0, 34) + '": ';
      if (r.error) { ok(false, tag + 'parses', r.error + '\n' + bib); continue; }
      ok(true, tag + 'parses');
      const wantType = { article: 'article', review: 'article', 'conference-paper': 'inproceedings', 'conference-abstract': 'inproceedings', 'book-chapter': 'incollection' }[p.type] || 'misc';
      eq(r.type, p.venue ? wantType : 'misc', tag + 'entry type');
      ok(/^[a-z]+\d{4}[a-z]*$/.test(r.key), tag + 'key is plain letters and a year', r.key);
      eq(r.fields.year, String(p.year), tag + 'year');
      ok(same(untex(r.fields.author), p.authors.join(' and ')), tag + 'authors come back', [untex(r.fields.author), p.authors.join(' and ')]);
      ok(r.fields.title.startsWith('{') && same(untex(r.fields.title.slice(1, -1)), p.title.replace(/<[^>]+>/g, '')), tag + 'title comes back', [untex(r.fields.title), p.title]);
      const where = r.fields.journal || r.fields.booktitle || r.fields.howpublished;
      ok(p.venue ? same(untex(where), p.venue) : where === undefined, tag + 'venue comes back', [where, p.venue]);
      eq(r.fields.doi, p.doi || undefined, tag + 'doi');
      eq(r.fields.volume, p.volume || undefined, tag + 'volume');
      eq(r.fields.number, p.issue || undefined, tag + 'issue');
      eq(r.fields.eprint, p.arxiv || undefined, tag + 'arXiv id');
      ok(p.pages ? untex(r.fields.pages).replace('–', '-') === String(p.pages) : r.fields.pages === undefined, tag + 'pages', [r.fields.pages, p.pages]);
      const allowed = ['author', 'title', 'journal', 'booktitle', 'howpublished', 'note', 'year', 'volume', 'number', 'pages', 'doi', 'url', 'eprint', 'archiveprefix'];
      ok(Object.keys(r.fields).every(k => allowed.includes(k)), tag + 'no field that the data does not have', Object.keys(r.fields));
      // nothing with a meaning in LaTeX is left bare (outside doi and url, which are read verbatim)
      const bare = Object.entries(r.fields).filter(([k]) => !['doi', 'url', 'eprint'].includes(k)).map(([k, v]) => v.replace(/\\[&%$#_{}]/g, '').replace(/\$[^$]*\$/g, ''))
        .filter(v => /[&%#_^~<>]|\$/.test(v));
      ok(bare.length === 0, tag + 'special characters are escaped', bare);
      ok(!/[\u0080-\uffff]/.test(bib) || /[^\u0000-\u024f\u2000-\u206f]/.test(bib) === false, tag + 'only plain characters or known ones', bib.match(/[\u0080-\uffff]/g));
      const ref = await page.evaluate(id => window.DLW_LIBRARY.reference(id), p.id);
      ok(ref.includes(p.title.replace(/<[^>]+>/g, '')) && ref.includes(p.authors[p.authors.length - 1]) && ref.includes('(' + p.year + ')') && (!p.doi || ref.endsWith('https://doi.org/' + p.doi)) && !/undefined|null/.test(ref), 'reference of "' + p.title.slice(0, 34) + '"', ref);
    }
    // every entry of the library: BibTeX parses, keys are unique, references have no holes
    const all = await page.evaluate(() => window.DLW_DATA.papers.papers.map(p => [p.id, window.DLW_LIBRARY.bibtex(p.id), window.DLW_LIBRARY.reference(p.id)]));
    const keys = new Set();
    let bad = [];
    for (const [id, bib, ref] of all) {
      const r = readBib(bib);
      if (r.error) bad.push(id + ' ' + r.error); else { if (keys.has(r.key)) bad.push('key twice: ' + r.key); keys.add(r.key); }
      if (/undefined|null|\(\)| ,|\.\.|\. \(\d{4}\)|\s$|  /.test(ref)) bad.push('reference: ' + ref);
    }
    ok(bad.length === 0, 'all ' + all.length + ' BibTeX entries parse, keys are unique, references are whole', bad.slice(0, 5));
    console.log('info  sample reference: ' + all[200][2]);
    console.log('info  sample BibTeX:\n' + (await page.evaluate(id => window.DLW_LIBRARY.bibtex(id), picks[0].id)));

    // one entry as the page shows it
    const sample = P.find(p => p.id === 'W2756762276') || P.find(p => p.structure && p.numbers.length && p.arxiv && p.open_access);
    await page.evaluate(h => { location.hash = h; }, 'paper=' + sample.id);
    await page.waitForFunction(() => document.querySelectorAll('#list > li').length === 1);
    const shownEntry = await page.evaluate(() => {
      const li = document.querySelector('#list > li');
      return { title: li.querySelector('h3 a').textContent, href: li.querySelector('h3 a').href, tags: Array.from(li.querySelectorAll('.tags .tag')).map(t => t.textContent + (t.href ? ' -> ' + t.href : '')),
        authors: li.querySelector('.authors').textContent, venue: li.querySelector('.venue').textContent, summary: li.querySelector('.summary').textContent,
        learn: (li.querySelector('.learn') || {}).textContent, structure: (li.querySelector('.structure') || {}).textContent, numbers: Array.from(li.querySelectorAll('.numbers li')).map(n => n.textContent),
        modules: Array.from(li.querySelectorAll('.supports a')).map(a => a.textContent + ' -> ' + a.getAttribute('href').split('/modules/')[1]), meta: li.querySelector('.meta').textContent,
        buttons: Array.from(li.querySelectorAll('.actions button')).map(b => b.textContent), focus: document.activeElement === li.querySelector('h3 a') };
    });
    eq(shownEntry.title, sample.title, 'entry: title');
    eq(shownEntry.href, 'https://doi.org/' + sample.doi, 'entry: title links to the DOI');
    ok(shownEntry.tags.some(t => t.startsWith('open access -> ' + sample.open_access)) && shownEntry.tags.some(t => t === 'arXiv ' + sample.arxiv + ' -> https://arxiv.org/abs/' + sample.arxiv)
      && shownEntry.tags.includes('von Freymann group') && shownEntry.tags.includes('Article'), 'entry: tags', shownEntry.tags);
    eq(shownEntry.authors, sample.authors.join(', '), 'entry: authors');
    eq(shownEntry.venue, 'APL Photonics 2(10), 106102 (2017)', 'entry: venue line');
    eq(shownEntry.summary, sample.summary, 'entry: summary');
    eq(shownEntry.learn, sample.learn, 'entry: read this to learn');
    ok(shownEntry.structure.includes(sample.structure.name) && shownEntry.structure.includes(sample.structure.what), 'entry: structure');
    eq(shownEntry.numbers.length, sample.numbers.length, 'entry: figures as chips');
    ok(shownEntry.numbers[0] === sample.numbers[0].value + sample.numbers[0].what, 'entry: a figure is quoted as the data has it', shownEntry.numbers[0]);
    ok(shownEntry.modules.length === sample.modules.length && shownEntry.modules[0].includes('14-structures/index.html'), 'entry: links to its modules', shownEntry.modules);
    ok(shownEntry.meta.includes('Cited ' + sample.cited_by + ' times (OpenAlex, December 2026)') && shownEntry.meta.includes('confirmed at Crossref'), 'entry: citations and check mark', shownEntry.meta);
    ok(shownEntry.focus, 'entry: a linked entry takes the focus');
    // the copy buttons
    await page.locator('#list .actions button', { hasText: 'Copy BibTeX' }).click();
    await page.waitForTimeout(200);
    const said = await page.textContent('#list .actions .said');
    let clip = null;
    try { clip = await page.evaluate(() => navigator.clipboard.readText()); } catch (e) { clip = null; }
    const area = await page.evaluate(() => { const a = document.querySelector('#list textarea'); return a ? a.value : null; });
    const wantBib = await page.evaluate(id => window.DLW_LIBRARY.bibtex(id), sample.id);
    ok((said === 'copied' && (clip === null || clip === wantBib)) || area === wantBib, 'Copy BibTeX: copied, or shown to copy by hand', { said, clip: clip && clip.slice(0, 30), area: area && area.slice(0, 30) });
    console.log('info  clipboard: said "' + said + '", clipboard readable: ' + (clip !== null) + ', matches: ' + (clip === wantBib));
    // more than seven authors: six and a button
    const many = P.find(p => p.authors.length > 7);
    await page.evaluate(h => { location.hash = h; }, 'paper=' + many.id);
    await page.waitForFunction(id => document.querySelector('#list > li') && document.querySelector('#list > li').id === 'paper-' + id, many.id);
    const moreButton = page.locator('#list .authors button');
    eq(await moreButton.textContent(), 'and ' + (many.authors.length - 6) + ' more', 'authors: six, then "and N more"');
    ok(!(await page.locator('#list .authors').innerText()).includes(many.authors[6]), 'authors: the seventh is folded away');
    await moreButton.press('Enter');
    ok((await page.locator('#list .authors').innerText()).includes(many.authors[many.authors.length - 1]) && (await moreButton.getAttribute('aria-expanded')) === 'true', 'authors: opened with the keyboard');
    // notes for entries that are less sure
    const loose = P.find(p => p.checked === 'openalex only'), unconfirmed = P.find(p => p.checked === 'doi not confirmed'), fromTitle = P.find(p => p.basis === 'title'), fromText = P.find(p => p.basis === 'full text'), ownPage = P.find(p => p.checked === 'title page');
    ok(!!fromText && !!ownPage, 'the list has an entry written from the full text, and one whose details come from its title page');
    for (const [p, cls, text] of [[loose, '.warn', 'Not checked against Crossref'], [unconfirmed, '.warn', 'not confirmed at Crossref'], [fromTitle, '.title-only', 'Summarised from the title only'], [fromText, '.title-only', 'Summarised from the full text'], [ownPage, '.warn', 'its own title page']]) {
      if (!p) continue;
      await page.evaluate(h => { location.hash = h; }, 'paper=' + p.id);
      await page.waitForFunction(id => document.querySelector('#list > li') && document.querySelector('#list > li').id === 'paper-' + id, p.id);
      ok(((await page.locator('#list ' + cls).textContent().catch(() => '')) || '').includes(text), 'note: ' + text);
    }
    // no count of citations is known: no sentence about it
    const uncounted = P.find(p => p.cited_by == null);
    if (uncounted) {
      await page.evaluate(h => { location.hash = h; }, 'paper=' + uncounted.id);
      await page.waitForFunction(id => document.querySelector('#list > li') && document.querySelector('#list > li').id === 'paper-' + id, uncounted.id);
      ok(!/Cited|null/.test(await page.locator('#list > li').first().innerText()), 'an entry without a known count of citations says nothing about it');
    }
    const noDoi = P.find(p => !p.doi);
    await page.evaluate(h => { location.hash = h; }, 'paper=' + noDoi.id);
    await page.waitForFunction(id => document.querySelector('#list > li') && document.querySelector('#list > li').id === 'paper-' + id, noDoi.id);
    ok(await page.evaluate(() => !document.querySelector('#list h3 a') && !!document.querySelector('#list h3 span')), 'an entry without a DOI has a title without a link');
    // markup of a title is drawn, not printed
    const marked = P.find(p => p.title.includes('<inf>'));
    await page.evaluate(h => { location.hash = h; }, 'paper=' + marked.id);
    await page.waitForFunction(id => document.querySelector('#list > li') && document.querySelector('#list > li').id === 'paper-' + id, marked.id);
    ok(await page.evaluate(() => document.querySelectorAll('#list h3 sub').length === 2 && !document.querySelector('#list h3').textContent.includes('<')), 'markup in a title becomes subscript');
    ok(errs.length === 0, 'entry: no errors', errs);
    await ctx.close();
  }

  // ---------------------------------------------------------------- 6. keyboard, focus, reduced motion
  {
    const { ctx, page, errs } = await open(browser, { reducedMotion: 'reduce' });
    await page.focus('#q');
    const seen = [];
    for (let i = 0; i < 14; i++) {
      await page.keyboard.press('Tab');
      seen.push(await page.evaluate(() => {
        const a = document.activeElement;
        const ring = a.matches('.chip input') ? getComputedStyle(a.nextElementSibling) : getComputedStyle(a);
        return (a.id || a.name || a.tagName.toLowerCase() + '.' + a.className) + (ring.outlineStyle !== 'none' && parseFloat(ring.outlineWidth) >= 2 ? '' : ' NO-RING');
      }));
    }
    ok(seen.includes('sort') && seen.includes('lib-group') && seen.includes('lib-kind') && seen.includes('lib-topic') && seen.includes('f-module') && seen.includes('f-from') && seen.includes('f-to') && seen.includes('f-type') && seen.includes('f-versions') && seen.includes('reset'),
      'Tab reaches every control, each chip group is one stop', seen);
    ok(seen.every(s => !s.includes('NO-RING')), 'every stop shows a focus ring', seen.filter(s => s.includes('NO-RING')));
    // arrows inside a chip group choose
    await page.focus('#f-group input[value=""]');
    await page.keyboard.press('ArrowRight');
    eq(await shown(page), expected({ group: 'rptu' }).length, 'arrow key in the group chips chooses');
    await page.keyboard.press('ArrowLeft');
    // walking back up the list with Shift+Tab: the focused link is never under the sticky header or bar
    for (const width of [1280, 390]) {
      await page.setViewportSize({ width, height: 800 });
      await page.evaluate(() => { document.querySelector('#reset').click(); const links = document.querySelectorAll('#list > li h3 a'); links[12].focus(); });
      let hidden = 0, steps = 0;
      for (let i = 0; i < 30; i++) {
        await page.keyboard.press('Shift+Tab');
        const r = await page.evaluate(() => { const a = document.activeElement, bar = document.querySelector('#bar').getBoundingClientRect(), b = a.getBoundingClientRect(); return { inList: !!a.closest('#list'), top: b.top, bar: bar.bottom, sticky: bar.top }; });
        if (!r.inList) break;
        steps++;
        if (r.top < r.bar - 1) hidden++;
      }
      ok(steps > 10 && hidden === 0, 'Shift+Tab up the list at ' + width + ' px: the focus is never under the bar', { steps, hidden });
    }
    ok(errs.length === 0, 'keyboard: no errors', errs);
    await ctx.close();
  }
  {
    // without IntersectionObserver (an old browser) the list grows by its button, and the focus goes to the first new entry
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    await ctx.addInitScript(() => { delete window.IntersectionObserver; });
    const page = await ctx.newPage();
    const errs = [];
    page.on('pageerror', e => errs.push(String(e)));
    await page.goto(URL_);
    await page.waitForFunction(() => window.DLW_LIBRARY);
    const before = await page.evaluate(() => document.querySelectorAll('#list > li').length);
    await page.focus('#end button');
    await page.keyboard.press('Enter');
    const after = await page.evaluate(() => ({ n: document.querySelectorAll('#list > li').length, focusIn: Array.from(document.querySelectorAll('#list > li')).findIndex(li => li.contains(document.activeElement)), text: document.querySelector('#end').textContent }));
    ok(before === 24 && after.n === 48 && after.focusIn === 24, '"Show more" adds 24 entries and moves the focus to the first new one', { before, after });
    ok(/^48 of \d+ entries shown/.test(after.text), 'the end of the list says how many are shown', after.text);
    ok(errs.length === 0, 'without IntersectionObserver: no errors', errs);
    await ctx.close();
  }

  // ---------------------------------------------------------------- 7. the frame on other pages
  {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    for (const [file, wantNav, wantFooter] of [['index.html', NAV('page'), null], ['modules/03-voxel/index.html', NAV('true'), /^Module 3 of 20/], ['modules/17-glossary/index.html', NAV('true'), /^Module 19 of 20/]]) {
      const page = await ctx.newPage();
      const errs = [];
      page.on('pageerror', e => errs.push(String(e)));
      await page.goto('file://' + ROOT + file);
      await page.waitForTimeout(300);
      const got = await page.evaluate(() => ({ nav: Array.from(document.querySelectorAll('.site-nav a')).map(a => a.textContent + (a.getAttribute('aria-current') ? '*' + a.getAttribute('aria-current') : '')).join('|'),
        hrefs: Array.from(document.querySelectorAll('.site-nav a')).map(a => a.href.replace(/^.*?\/(?=(index\.html|library\/|lab\/|showcase\/|dashboard\/|modules\/))/, '')), footer: document.querySelector('footer.site').textContent }));
      eq(got.nav, wantNav, file + ': navigation');
      eq(got.hrefs.join(' '), NAV_HREFS, file + ': navigation targets');
      if (wantFooter) ok(wantFooter.test(got.footer), file + ': footer', got.footer);
      else ok(!/Module \d/.test(got.footer), file + ': footer has no module count', got.footer);
      ok(errs.length === 0, file + ': no errors', errs);
      await page.close();
    }
    await ctx.close();
  }

  await browser.close();
  console.log((fails ? fails + ' FAILED, ' : '') + passes + ' passed in ' + ((Date.now() - t0) / 1000).toFixed(1) + ' s');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error('test crashed:', e); process.exit(2); });
