// Clean screen: Menu ▸ Clean screen hides the toolbar (and clock, tabs); writing still works; the corner button or
// Esc brings everything back; the page does not move.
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
  const cam0 = await page.evaluate(() => JSON.stringify(window.__teachly.store.camera));
  await page.click('[data-pop=menu]');
  await page.waitForTimeout(400);
  await page.click('.gn-row[data-act=clean]');
  await page.waitForTimeout(500);
  const op = await page.evaluate(() => [+getComputedStyle(document.querySelector('.toolbars')).opacity, +getComputedStyle(document.querySelector('.corner')).opacity]);
  check('the toolbar and clock fade away', op[0] === 0 && op[1] === 0, op.join(','));
  check('a small button to bring them back shows', !!(await page.$('.clean-exit')));
  check('the page did not move', (await page.evaluate(() => JSON.stringify(window.__teachly.store.camera))) === cam0);
  const n0 = await page.evaluate(() => window.__teachly.store.page.els.length);
  await page.mouse.move(400, 300); await page.mouse.down(); for (let i = 1; i <= 10; i++) await page.mouse.move(400 + i * 20, 300 + i * 5); await page.mouse.up();
  await page.waitForTimeout(300);
  check('writing still works', (await page.evaluate(() => window.__teachly.store.page.els.length)) === n0 + 1);
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT + '-clean.png' });
  await page.click('.clean-exit');
  await page.waitForTimeout(400);
  check('the corner button brings the toolbar back', (await page.evaluate(() => +getComputedStyle(document.querySelector('.toolbars')).opacity)) === 1 && !(await page.$('.clean-exit')));
  await page.click('[data-pop=menu]'); await page.waitForTimeout(400); await page.click('.gn-row[data-act=clean]'); await page.waitForTimeout(300);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(400);
  check('Esc brings it back too', !(await page.evaluate(() => document.querySelector('#app').classList.contains('clean'))));
  check('no page errors', errs.length === 0, errs.join('|'));
  await b.close();
  finish();
})();
