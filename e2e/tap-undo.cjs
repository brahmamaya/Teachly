// Two fingers double-tapped together undo the last change, three fingers redo it (like other note apps); the dot the
// first finger leaves is taken back; a single two-finger tap, a moving pair of fingers or the switch off do nothing.
const { chromium } = require('playwright');
const { check, finish } = require('./lib.cjs');
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1194, height: 834 }, hasTouch: true });
  const page = await ctx.newPage();
  await page.addInitScript(() => Object.defineProperty(navigator, 'hardwareConcurrency', { get: () => 8 }));
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  await page.goto(process.env.URL || 'http://localhost:5173/'); await page.waitForTimeout(1600);
  const cdp = await ctx.newCDPSession(page);
  const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], i) => ({ x, y, id: i + 1, radiusX: 8, radiusY: 8, force: 0.5 })) });
  const tapN = async (n, dx = 0) => {
    const pts = [[500, 400], [580, 410], [660, 420]].slice(0, n);
    await touch('touchStart', pts); await page.waitForTimeout(60);
    if (dx) { await touch('touchMove', pts.map(([x, y]) => [x + dx, y])); await page.waitForTimeout(30); }
    await touch('touchEnd', []); await page.waitForTimeout(40);
  };
  const count = () => page.evaluate(() => window.__teachly.store.page.els.length);
  // two lines with the pen (finger)
  await page.click('[data-tool=pen]'); await page.waitForTimeout(200); await page.mouse.click(1000, 120); await page.waitForTimeout(200);
  const line = async (y) => { await touch('touchStart', [[300, y]]); for (let i = 1; i <= 10; i++) await touch('touchMove', [[300 + i * 30, y]]); await touch('touchEnd', []); await page.waitForTimeout(150); };
  await line(200); await line(260);
  const n0 = await count();
  await tapN(2); await page.waitForTimeout(600);
  check('a single two-finger tap changes nothing (its dot is taken back)', (await count()) === n0, `${n0} → ${await count()}`);
  await tapN(2); await page.waitForTimeout(120); await tapN(2); await page.waitForTimeout(400);
  check('a two-finger double tap undoes the last line', (await count()) === n0 - 1, `${n0} → ${await count()}`);
  await tapN(3); await page.waitForTimeout(120); await tapN(3); await page.waitForTimeout(400);
  check('a three-finger double tap redoes it', (await count()) === n0, `${await count()}`);
  await page.waitForTimeout(600);
  const m0 = await count();
  await tapN(2, 60); await page.waitForTimeout(120); await tapN(2, 60); await page.waitForTimeout(400);
  check('fingers that move are not a tap (they write, nothing is undone)', (await count()) >= m0, `${m0} → ${await count()}`);
  await page.evaluate(() => window.__teachly.store.setSettings({ tapUndo: false }));
  await page.waitForTimeout(600);
  const n1 = await count();
  await tapN(2); await page.waitForTimeout(120); await tapN(2); await page.waitForTimeout(400);
  check('switched off: no undo', (await count()) >= n1, `${n1} → ${await count()}`);
  check('no page errors', !errs.length, errs.join(' | '));
  await b.close();
  finish();
})();
