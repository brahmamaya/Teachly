// Page scrubber: slide on "1 / 30" in the bar to run through pages (a bubble shows the page and its picture); let go
// to open it. A tap on it changes nothing.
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
  await page.evaluate(() => { const { store } = window.__teachly; const p = store.doc.pages[0]; store.commit(Array.from({ length: 30 }, (_, i) => ({ ...p, id: 'q' + i, tag: i === 9 ? 'Chapter 2' : undefined, els: [{ id: 't' + i, type: 'text', text: 'Page ' + (i + 1), color: '#fff', fontSize: 120, x: 500, y: 350, w: 600, h: 150, rot: 0 }] })), 0); store.goTo(0); });
  await page.waitForTimeout(400);
  const l = await (await page.$('.page-label')).boundingBox();
  const x = l.x + l.width / 2, y = l.y + l.height / 2;
  await page.mouse.click(x, y);
  await page.waitForTimeout(200);
  check('a tap on the page number changes nothing', (await page.evaluate(() => window.__teachly.store.index)) === 0);
  await page.mouse.move(x, y);
  await page.mouse.down();
  for (let i = 1; i <= 10; i++) await page.mouse.move(x + i * 10, y);
  await page.waitForTimeout(400);
  const bub = await page.evaluate(() => { const b = document.querySelector('.scrub-bubble'); return b && { text: b.textContent, img: !!b.querySelector('img').getAttribute('src') }; });
  check('sliding shows a bubble with the page and its name', !!bub && bub.text.includes('Page 10') && bub.text.includes('Chapter 2'), JSON.stringify(bub));
  check('…and its picture once the finger rests', !!bub?.img);
  check('the number in the bar follows', (await page.textContent('.page-label')).trim() === '10 / 30');
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT + '-scrub.png' });
  check('the page is not opened yet', (await page.evaluate(() => window.__teachly.store.index)) === 0);
  await page.mouse.up();
  await page.waitForTimeout(500);
  check('letting go opens that page', (await page.evaluate(() => window.__teachly.store.index)) === 9);
  check('the bubble goes away', !(await page.$('.scrub-bubble')));
  check('no page errors', errs.length === 0, errs.join('|'));
  await b.close();
  finish();
})();
