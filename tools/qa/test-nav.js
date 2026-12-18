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
  console.log(bad ? bad + ' problems' : 'navigation with five parts: no problems');
  await b.close();
  process.exit(bad ? 1 : 0);
})();
