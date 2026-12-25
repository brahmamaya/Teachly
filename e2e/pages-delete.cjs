// Pages panel Delete: the page's picture shrinks away, the pages after it glide back into the gap; a quick second
// tap deletes only one page; Undo brings it back.
const { chromium } = require('playwright');
const { check, finish } = require('./lib.cjs');
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1280, height: 800 } });
  await ctx.addInitScript(() => Object.defineProperty(navigator, 'hardwareConcurrency', { get: () => 8 }));
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  await page.goto(process.env.URL || 'http://localhost:5173/');
  await page.waitForTimeout(1500);
  await page.evaluate(() => { const { store } = window.__teachly; store.commit(Array.from({ length: 6 }, (_, i) => ({ ...store.doc.pages[0], id: 'd' + (i + 1), els: [] })), 0); store.goTo(1); });
  await page.click('[data-act=pages]');
  await page.waitForTimeout(700);
  const order = () => page.evaluate(() => window.__teachly.store.doc.pages.map((p) => p.id).join(','));
  await page.click('[data-pg=delete]');
  await page.click('[data-pg=delete]', { force: true }).catch(() => {});
  await page.waitForTimeout(90);
  const mid = await page.evaluate(() => { const t = document.querySelector('.page-thumb[data-i="1"]'); return { op: +getComputedStyle(t).opacity, still: window.__teachly.store.doc.pages.length }; });
  check('the page fades and shrinks before it goes', mid.op < 0.95 && mid.still === 6, JSON.stringify(mid));
  await page.waitForTimeout(150);
  const moving = await page.evaluate(() => document.getAnimations().filter((a) => a.effect?.target?.classList?.contains('page-thumb')).length);
  check('the pages after it glide back into the gap', moving >= 3, String(moving));
  await page.waitForTimeout(500);
  check('one page deleted (a quick second tap did not delete another)', (await order()) === 'd1,d3,d4,d5,d6', await order());
  await page.evaluate(() => window.__teachly.store.undo());
  check('undo brings it back', (await order()) === 'd1,d2,d3,d4,d5,d6', await order());
  check('no page errors', errs.length === 0, errs.join('|'));
  await b.close();
  finish();
})();
