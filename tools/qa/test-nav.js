// The navigation with all five parts switched on, on the real pages, at several widths.
const { chromium } = require('playwright');
const base = 'file://' + require('path').resolve(__dirname, '../..') + '/';
(async () => {
  const b = await chromium.launch();
  let bad = 0;
  for (const width of [1280, 900, 768, 600, 521, 520, 430, 390, 375, 360, 320]) {
    for (const file of ['library/index.html', 'lab/index.html', 'modules/03-voxel/index.html', 'index.html']) {
      const ctx = await b.newContext({ viewport: { width, height: 800 } });
      const p = await ctx.newPage();
      const errs = [];
      p.on('pageerror', e => errs.push(String(e)));
      await p.goto(base + file);
      await p.waitForTimeout(250);
      const r = await p.evaluate(() => {
        const nav = document.querySelector('.site-nav'), header = document.querySelector('header.site'), vw = document.documentElement.clientWidth;
        const items = Array.from(nav.children).filter(n => getComputedStyle(n).display !== 'none');
        return { over: document.documentElement.scrollWidth - vw, vw, headerH: header.offsetHeight,
          labels: items.map(n => (n.textContent || 'theme') + (n.getAttribute('aria-current') ? '*' + n.getAttribute('aria-current') : '')).join(' | '),
          cut: items.filter(n => { const r = n.getBoundingClientRect(); return r.left < -0.5 || r.right > vw + 0.5; }).map(n => n.textContent || 'theme'),
          navScrolls: nav.scrollWidth - nav.clientWidth, rows: new Set(items.map(n => { const r = n.getBoundingClientRect(); return Math.round((r.top + r.bottom) / 4); })).size,
          wrapped: nav.getBoundingClientRect().top > header.querySelector('a.home').getBoundingClientRect().bottom - 4,
          footer: document.querySelector('footer.site').textContent.slice(0, 60) };
      });
      const problem = r.over > 0 || errs.length || (r.cut.length || r.navScrolls > 0) || r.rows !== 1;
      if (problem) bad++;
      if (problem || file === 'library/index.html') console.log((problem ? 'PROBLEM ' : 'ok      ') + String(width).padStart(4) + ' ' + file.padEnd(28) + ' header ' + r.headerH + 'px' + (r.wrapped ? ' (two rows)' : '') + ' | ' + r.labels + (r.navScrolls > 0 ? ' | nav scrolls inside itself by ' + r.navScrolls + 'px' : '') + (r.over ? ' | PAGE SCROLLS SIDEWAYS ' + r.over : '') + (r.cut.length ? ' | cut: ' + r.cut : '') + (errs.length ? ' | ' + errs : ''));
      if (file === 'lab/index.html' && width === 1280) console.log('        lab footer: ' + r.footer);
      await ctx.close();
    }
  }
  // The order of the course (owner's decision F9, 2026-12-18): Safety is module 7, right after the
  // setup; 19-waveguides and 20-infiltration follow 14-structures (the owner's wish, 2026-12-23). The
  // folders keep their names, so 07-scanning is module 8, 19-waveguides 16 and 15-stitching module 18.
  // The rail, the crumb, previous/next, the footer and the home page's course list must follow it.
  const ctx = await b.newContext({ viewport: { width: 1280, height: 800 } });
  const want = [
    ['06-setup', '06', 'Chapter 2', '05-photoresists', '16-safety'],
    ['16-safety', '07', 'Chapter 2', '06-setup', '07-scanning'],
    ['07-scanning', '08', 'Chapter 3', '16-safety', '08-slicing-hatching'],
    ['14-structures', '15', 'Chapter 5', '13-resolution', '19-waveguides'],
    ['19-waveguides', '16', 'Chapter 5', '14-structures', '20-infiltration'],
    ['20-infiltration', '17', 'Chapter 5', '19-waveguides', '15-stitching'],
    ['15-stitching', '18', 'Chapter 5', '20-infiltration', '17-glossary'],
    ['17-glossary', '19', 'Chapter 6', '15-stitching', '18-quiz'],
  ];
  for (const [folder, label, chapter, prev, next] of want) {
    const p = await ctx.newPage();
    const errs = [];
    p.on('pageerror', e => errs.push(String(e)));
    await p.goto(base + 'modules/' + folder + '/index.html');
    const r = await p.evaluate(() => ({
      rail: document.querySelector('.rail-label').textContent, crumb: document.querySelector('.crumb').textContent,
      current: document.querySelector('.rail a[aria-current="page"]').getAttribute('aria-label'),
      prev: (document.querySelector('.module-nav a.prev') || { href: '' }).href, next: document.querySelector('.module-nav a.next').href,
      footer: document.querySelector('footer.site').textContent }));
    const good = r.rail === 'Module ' + label + ' of 20' && r.crumb.startsWith(chapter + ' ·') && r.current.startsWith('Module ' + Number(label) + ':') &&
      r.prev.includes('/modules/' + prev + '/') && r.next.includes('/modules/' + next + '/') && r.footer.startsWith('Module ' + Number(label) + ' of 20') && !errs.length;
    if (!good) bad++;
    console.log((good ? 'ok      ' : 'PROBLEM ') + 'order: ' + folder.padEnd(16) + ' ' + r.rail + ' | ' + r.crumb + ' | prev ' + r.prev.split('/modules/')[1] + ' | next ' + r.next.split('/modules/')[1] + (errs.length ? ' | ' + errs : ''));
    await p.close();
  }
  {
    const p = await ctx.newPage();
    await p.goto(base + 'index.html');
    const list = await p.evaluate(() => Array.from(document.querySelectorAll('#chapters .chapter')).map(c => Array.from(c.querySelectorAll('a.mod')).map(a => a.querySelector('.no').textContent + ' ' + a.href.split('/modules/')[1].split('/')[0])));
    const flat = [].concat(...list);
    const good = list.length === 6 && list[1].join() === '04 04-threshold,05 05-photoresists,06 06-setup,07 16-safety' && list[2][0] === '08 07-scanning' && list[5].join() === '19 17-glossary,20 18-quiz' &&
      flat.length === 20 && flat.every((s, i) => s.startsWith(String(i + 1).padStart(2, '0') + ' '));
    if (!good) bad++;
    console.log((good ? 'ok      ' : 'PROBLEM ') + 'order: home page course list ' + list.map(c => c.map(s => s.split(' ')[0]).join(',')).join(' | ') + ' (chapter 2: ' + list[1].map(s => s.split(' ')[1]).join(', ') + ')');
    await p.close();
  }
  // The home page's ways into the print lab and the showcase: every one names a structure, a lesson or a model that is there,
  // and the pictures of the pieces are those of their models, with the words of assets/renders/index.js
  {
    const p = await ctx.newPage();
    await p.goto(base + 'index.html');
    const got = await p.evaluate(() => ({ lab: Array.from(document.querySelectorAll('a[href^="lab/index.html#"]')).map(a => [a.getAttribute('href').split('#')[1], a.textContent.trim()]),
      go: document.querySelector('.panel a.go').getAttribute('href'), pieces: Array.from(document.querySelectorAll('a.piece')).map(a => [a.hash.replace('#model=', ''), a.querySelector('img').getAttribute('src'), a.querySelector('img').alt]),
      hero: document.querySelector('#film img').alt }));
    await p.goto(base + 'showcase/index.html');
    const there = await p.evaluate(() => ({ models: DLW_SHOWCASE.entries.concat(DLW_SHOWCASE.drawn).map(e => e.id), jobs: DLWGroup.list.map(s => s.id) }));
    const lessons = require('fs').readFileSync(require('path').join(__dirname, '..', '..', 'assets', 'lab', 'lessons.js'), 'utf8');
    const lost = got.lab.filter(([hash]) => { const [kind, id] = hash.split('='); return !(kind === 'example' ? there.jobs.includes(id) : kind === 'lesson' && lessons.includes('id: "' + id + '"')); });
    const badPieces = got.pieces.filter(([id, src, alt]) => !there.models.includes(id) || src !== 'assets/renders/' + id + '-1600.webp' || alt.length < 60);
    const good = got.go === 'lab/index.html#example=honeycomb-block' && got.lab.length === 2 && !lost.length && got.pieces.length === 3 && !badPieces.length && /round, polished silver wires/.test(got.hero);
    if (!good) bad++;
    console.log((good ? 'ok      ' : 'PROBLEM ') + 'home page: the button opens a structure of the group in the lab, and every link leads to something' + (good ? '' : ' ' + JSON.stringify([got, lost, badPieces])));
    await p.close();
  }
  await ctx.close();
  console.log(bad ? bad + ' problems' : 'navigation with five parts and the course order: no problems');
  await b.close();
  process.exit(bad ? 1 : 0);
})();
