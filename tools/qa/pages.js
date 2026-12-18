// Open every page of the site from disk in four layouts and report script errors, failed
// requests and sideways scrolling.   node tools/qa/pages.js [folder-for-screenshots]
// Needs playwright (in the cloud sessions it is pre-installed: require('playwright') works).
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const root = path.resolve(__dirname, '..', '..') + path.sep;
const shots = process.argv[2] ? path.resolve(process.argv[2]) : null;
if (shots) fs.mkdirSync(shots, { recursive: true });
const pages = ['index.html'];
for (const extra of ['lab', 'showcase', 'dashboard', 'library']) if (fs.existsSync(root + extra + '/index.html')) pages.push(extra + '/index.html');
for (const m of fs.readdirSync(root + 'modules').filter(n => !n.startsWith('_')).sort()) pages.push('modules/' + m + '/index.html');
(async () => {
  const browser = await chromium.launch();
  let bad = 0, views = 0;
  for (const [scheme, width] of [['light', 1280], ['dark', 1280], ['light', 390], ['light', 768]]) {
    const ctx = await browser.newContext({ viewport: { width, height: 900 }, colorScheme: scheme });
    for (const file of pages) {
      const page = await ctx.newPage();
      const errs = [];
      page.on('pageerror', e => errs.push(String(e)));
      page.on('console', c => { if (c.type() === 'error') errs.push(c.text()); });
      page.on('requestfailed', r => errs.push('failed: ' + r.url()));
      await page.goto('file://' + root + file);
      await page.waitForTimeout(1500);
      const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      views++;
      if (errs.length || over > 0) { bad++; console.log('PROBLEM', scheme, width, file, errs, 'sideways scroll', over); }
      if (shots && scheme === 'dark' && width === 1280) await page.screenshot({ path: path.join(shots, file.replace(/\//g, '_').replace('.html', '') + '.png') });
      await page.close();
    }
    await ctx.close();
  }
  // the home page's hero while its place in the layout has no size yet (seen once on a first load at 390 px:
  // a negative ellipse radius in assets/home.js): it must skip the frame, not throw
  {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 900 } });
    const page = await ctx.newPage(), errs = [];
    page.on('pageerror', e => errs.push(String(e)));
    page.on('console', c => { if (c.type() === 'error') errs.push(c.text()); });
    await page.addInitScript(() => { document.addEventListener('DOMContentLoaded', () => { const s = document.createElement('style'); s.textContent = '.hero-stage{width:4px!important;height:4px!important;min-height:0!important;flex:none!important}'; document.head.appendChild(s); }); });
    await page.goto('file://' + root + 'index.html');
    await page.waitForTimeout(1200);
    views++;
    if (errs.length) { bad++; console.log('PROBLEM', 'index.html with a hero stage of 4 × 4 px', errs); }
    await ctx.close();
  }
  console.log(bad ? bad + ' of ' + views + ' page views have problems' : 'all ' + views + ' page views: no script errors, no failed requests, no sideways scroll');
  await browser.close();
  process.exit(bad ? 1 : 0);
})();
