// More motion: the Pages panel pushes the page aside (wide screens) and gives the room back on close; a newly chosen
// tool lifts in the bar; Prev on the first page bumps the board; pinching past the zoom limit stretches and springs back.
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
  const cam = () => page.evaluate(() => ({ ...window.__teachly.store.camera }));
  const anims = () => page.evaluate(() => document.getAnimations().filter((a) => a.effect?.target?.tagName === 'CANVAS').length);
  // 1. side push
  const c0 = await cam();
  await page.click('[data-act=pages]');
  await page.waitForTimeout(60);
  const moving = await anims();
  await page.waitForTimeout(600);
  const c1 = await cam();
  const room = await page.evaluate(() => {
    const p = document.querySelector('.pages-panel').getBoundingClientRect();
    const ink = document.querySelector('canvas.ink');
    const { store } = window.__teachly; const c = store.camera;
    return { pageRight: (1600 - c.x) * c.z, panelLeft: p.left };
  });
  check('opening Pages makes the page smaller and keeps it clear of the panel', c1.z < c0.z && room.pageRight <= room.panelLeft + 1, JSON.stringify(room));
  check('…gliding there (the board layers animate)', moving >= 3, String(moving));
  await page.click('[data-pg=close]');
  await page.waitForTimeout(700);
  const c2 = await cam();
  check('closing it gives the room back', Math.abs(c2.z - c0.z) < 1e-6 && Math.abs(c2.x - c0.x) < 1e-6, JSON.stringify(c2));
  // 2. tool lifts
  await page.click('[data-tool=eraser]');
  await page.waitForTimeout(30);
  check('a newly chosen tool lifts in the bar', !!(await page.$('[data-tool=eraser].tb-rise')));
  await page.waitForTimeout(500);
  check('…and settles', !(await page.$('[data-tool=eraser].tb-rise')));
  await page.click('[data-tool=pen]');
  // 3. bump on the first page
  await page.click('[data-act=prev]');
  await page.waitForTimeout(60);
  check('Prev on the first page bumps the board (and stays on page 1)', (await anims()) >= 2 && (await page.evaluate(() => window.__teachly.store.index)) === 0);
  await page.waitForTimeout(500);
  // 4. zoom stretch past the limit (Slide mode)
  await page.click('[data-act=slide]');
  const cdp = await ctx.newCDPSession(page);
  const send = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts });
  const at = (d) => [{ x: 640 - d / 2, y: 400, id: 1 }, { x: 640 + d / 2, y: 400, id: 2 }];
  await send('touchStart', at(100));
  for (let i = 1; i <= 16; i++) await send('touchMove', at(100 + i * 50)); // 9x the distance: past the 6x limit
  await page.waitForTimeout(60);
  const tf = await page.evaluate(() => document.querySelector('canvas.ink').style.transform);
  check('pinching past the largest zoom stretches the board a little', /scale\(1\.\d+\)/.test(tf), tf);
  await send('touchEnd', []);
  await page.waitForTimeout(500);
  const tf2 = await page.evaluate(() => document.querySelector('canvas.ink').style.transform);
  check('…and it springs back when the fingers lift', !tf2, tf2);
  check('no page errors', errs.length === 0, errs.join('|'));
  await b.close();
  finish();
})();
