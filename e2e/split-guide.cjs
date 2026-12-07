// Split screen guide (owner, 2026-12-07: "pehli baar wala guide bana do"): the first time split screen opens, a card
// explains it in four steps; "Got it" closes it for good; the ? on the divider shows it again.
const { chromium } = require('playwright');
const { check, finish } = require('./lib.cjs');
(async () => {
  const b = await chromium.launch();
  const page = await (await b.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  await page.addInitScript(() => (window.__teachlySplitGuide = true));
  await page.goto(process.env.URL || 'http://localhost:5173/');
  await page.waitForTimeout(1700);
  await page.evaluate(() => window.teachly.action('split'));
  await page.waitForSelector('.split-guide', { timeout: 5000 });
  const n = await page.locator('.split-guide li').count();
  check('the first time, the guide card shows four steps', n === 4, String(n));
  await page.locator('.split-guide .sg-ok').click();
  await page.waitForTimeout(400);
  check('"Got it" closes it', (await page.locator('.split-guide').count()) === 0);
  // the new second side offers a PDF, but writing there straight away is fine: the card steps aside, the line stays
  const frame = page.frames().find((f) => f.url().includes('pane=b'));
  await frame.waitForSelector('.pane-start', { timeout: 5000 });
  const dim = await frame.evaluate(() => getComputedStyle(document.querySelector('.pane-start')).backgroundColor);
  await page.evaluate(() => window.__teachly.store.setSettings({ penOnly: false }));
  await page.mouse.move(760, 150);
  await page.mouse.down();
  for (let i = 1; i <= 8; i++) await page.mouse.move(760 + i * 10, 150 + (i % 2) * 12);
  await page.mouse.up();
  await page.waitForTimeout(400);
  const w = await frame.evaluate(() => [document.querySelectorAll('.pane-start').length, window.__teachly.store.page.els.length]);
  check('writing on the new side straight away: the card goes and the line is kept', w[0] === 0 && w[1] === 1, JSON.stringify(w) + ' ' + dim);
  await page.locator('[data-split=close]').click();
  await page.waitForTimeout(500);
  await page.evaluate(() => window.teachly.action('split'));
  await page.waitForTimeout(900);
  check('it is not shown again the next time', (await page.locator('.split-guide').count()) === 0);
  await page.locator('[data-split=help]').click();
  await page.waitForTimeout(400);
  check('the ? on the divider shows it again', (await page.locator('.split-guide').count()) === 1);
  await page.screenshot({ path: process.env.SHOT || '/dev/null' }).catch(() => {});
  await page.keyboard.press('Escape');
  await page.waitForTimeout(400);
  check('Escape closes it', (await page.locator('.split-guide').count()) === 0);
  await page.evaluate(() => localStorage.removeItem('teachly.split'));
  check('no page errors', errs.length === 0, errs.join(' | '));
  await b.close();
  finish();
})();
