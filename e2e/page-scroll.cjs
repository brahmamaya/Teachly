// Scroll through pages on the fixed board: the mouse wheel, and with Stylus only a finger swept up / down, go to the
// next / previous page (no new page is made); Settings can switch it off.
const { chromium } = require('playwright');
const { check, finish } = require('./lib.cjs');
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1280, height: 800 }, hasTouch: true });
  await ctx.addInitScript(() => Object.defineProperty(navigator, 'hardwareConcurrency', { get: () => 8 }));
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  await page.goto(process.env.URL || 'http://localhost:5173/');
  await page.waitForTimeout(1500);
  const idx = () => page.evaluate(() => window.__teachly.store.index);
  await page.evaluate(() => { const s = window.__teachly.store; s.addPage(); s.addPage(); s.addPage(); s.goTo(0); });
  await page.waitForTimeout(400);
  // wheel
  await page.mouse.move(640, 400);
  await page.mouse.wheel(0, 140);
  await page.waitForTimeout(500);
  check('mouse wheel down: next page', (await idx()) === 1, String(await idx()));
  await page.mouse.wheel(0, 40);
  await page.mouse.wheel(0, 40);
  await page.waitForTimeout(100);
  check('…one page per push (no run of pages from one flick)', (await idx()) === 1, String(await idx()));
  await page.waitForTimeout(700);
  await page.mouse.wheel(0, -140);
  await page.waitForTimeout(500);
  check('mouse wheel up: previous page', (await idx()) === 0, String(await idx()));
  await page.mouse.wheel(0, -140);
  await page.waitForTimeout(700);
  check('at the first page nothing breaks', (await idx()) === 0);
  // Stylus only: a finger swept up / down turns the page (raw touch events)
  await page.evaluate(() => window.__teachly.store.setSettings({ penOnly: true }));
  const cdp = await ctx.newCDPSession(page);
  const touch = async (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], i) => ({ x, y, id: i + 1, radiusX: 4, radiusY: 4 })) });
  const swipe = async (dx, dy) => {
    const x0 = 640, y0 = 420;
    await touch('touchStart', [[x0, y0]]);
    for (let i = 1; i <= 8; i++) await touch('touchMove', [[x0 + (dx * i) / 8, y0 + (dy * i) / 8]]);
    await touch('touchEnd', []);
    await page.waitForTimeout(600);
  };
  const els0 = await page.evaluate(() => window.__teachly.store.doc.pages.reduce((n, p) => n + p.els.length, 0));
  await swipe(0, -220);
  check('Stylus only: a finger swept up goes to the next page', (await idx()) === 1, String(await idx()));
  await swipe(0, 220);
  check('…swept down: the previous page', (await idx()) === 0, String(await idx()));
  await swipe(220, -40);
  check('a sideways swipe does not turn the page', (await idx()) === 0, String(await idx()));
  const els1 = await page.evaluate(() => window.__teachly.store.doc.pages.reduce((n, p) => n + p.els.length, 0));
  check('the swipes leave no ink behind', els1 === els0, `${els0} → ${els1}`);
  check('no page was added', (await page.evaluate(() => window.__teachly.store.doc.pages.length)) === 4);
  await page.evaluate(() => window.__teachly.store.setSettings({ penOnly: false }));
  await swipe(0, -220);
  check('without Stylus only a finger writes as always (no page turn)', (await idx()) === 0, String(await idx()));
  // switch off
  await page.evaluate(() => window.__teachly.store.setSettings({ scrollPages: false }));
  await page.mouse.wheel(0, 140);
  await page.waitForTimeout(500);
  check('switched off in Settings: the wheel leaves the page alone', (await idx()) === 0);
  check('no page errors', errs.length === 0, errs.join(' | '));
  await b.close();
  finish();
})();
