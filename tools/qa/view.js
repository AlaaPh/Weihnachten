// node tools/qa/view.js <page> <scheme> <width> [dsf]  (page: home, a module folder such as 03-voxel, or lab, showcase, dashboard, library): scrolls through the page (so every part has risen into place), then takes a full-page picture
const { chromium } = require('playwright');
const path = require('path');
const root = path.resolve(__dirname, '..', '..') + path.sep;
const TOP = ['lab', 'showcase', 'dashboard', 'library'];
const [page_, scheme = 'light', width = '1280', dsf = '1'] = process.argv.slice(2);
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: Number(width), height: 900 }, colorScheme: scheme, deviceScaleFactor: Number(dsf) });
  const p = await ctx.newPage();
  const errs = [];
  p.on('pageerror', e => errs.push(String(e)));
  p.on('console', c => { if (c.type() === 'error') errs.push(c.text()); });
  await p.goto('file://' + root + (page_ === 'home' ? 'index.html' : TOP.includes(page_) ? page_ + '/index.html' : 'modules/' + page_ + '/index.html'));
  await p.waitForTimeout(1500);
  const height = await p.evaluate(() => document.documentElement.scrollHeight);
  for (let y = 0; y < height; y += 500) { await p.evaluate((v) => window.scrollTo(0, v), y); await p.waitForTimeout(140); }
  await p.evaluate(() => window.scrollTo(0, 0));
  await p.waitForTimeout(page_ === 'home' ? 6000 : 1200);
  await p.screenshot({ path: `v-${page_}-${scheme}-${width}.png`, fullPage: true });
  const hidden = await p.evaluate(() => document.querySelectorAll('.reveal:not(.in)').length);
  console.log(page_, scheme, width, 'errors:', errs.length ? errs : 'none', '| parts still hidden:', hidden);
  await b.close();
})();
