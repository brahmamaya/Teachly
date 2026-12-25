// What's new: shown once after an update (not on the very first open), closes with "Got it" and stays closed.
const { chromium } = require('playwright');
const { check, finish } = require('./lib.cjs');
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1280, height: 800 } });
  await ctx.addInitScript(() => { window.__teachlyNews = true; Object.defineProperty(navigator, 'hardwareConcurrency', { get: () => 8 }); try { const k = 'teachly.settings'; const s = JSON.parse(localStorage.getItem(k) || '{}'); if (!s.welcomeDone) localStorage.setItem(k, JSON.stringify({ ...s, welcomeDone: true, newsSeen: 'old' })); } catch {} });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  await page.goto(process.env.URL || 'http://localhost:5173/');
  await page.waitForTimeout(2200);
  check('after an update the card shows', !!(await page.$('.wn-card')));
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT + '-news.png' });
  await page.click('[data-wn=ok]');
  await page.waitForTimeout(400);
  check('Got it closes it', !(await page.$('.wn-back')));
  await page.reload();
  await page.waitForTimeout(2200);
  check('it does not come again', !(await page.$('.wn-card')));
  check('no page errors', errs.length === 0, errs.join('|'));
  await b.close();
  finish();
})();
