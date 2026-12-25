// Pinch zoom (Slide): close to the page's own size (100 %) the zoom rests exactly there; further away it zooms freely.
const { chromium } = require('playwright');
const { check, finish } = require('./lib.cjs');
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1180, height: 820 }, hasTouch: true });
  await ctx.addInitScript(() => Object.defineProperty(navigator, 'hardwareConcurrency', { get: () => 8 }));
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  await page.goto(process.env.URL || 'http://localhost:5173/');
  await page.waitForTimeout(1500);
  await page.click('[data-act=slide]');
  const cdp = await ctx.newCDPSession(page);
  const send = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts });
  const pinch = async (d0, d1) => {
    const cx = 590, cy = 400;
    const at = (d) => [{ x: cx - d / 2, y: cy, id: 1 }, { x: cx + d / 2, y: cy, id: 2 }];
    await send('touchStart', at(d0));
    for (let i = 1; i <= 10; i++) await send('touchMove', at(d0 + ((d1 - d0) * i) / 10));
    await send('touchEnd', []);
    await page.waitForTimeout(500);
    return page.evaluate(() => window.__teachly.store.camera.z);
  };
  const fit = await page.evaluate(() => window.__teachly.store.camera.z);
  const z1 = await pinch(300, 312); // +4 %: held at 100 %
  check('a small pinch near 100 % rests exactly at 100 %', Math.abs(z1 - fit) < 1e-9, `${z1} vs ${fit}`);
  const z2 = await pinch(300, 420); // +40 %
  check('a bigger pinch zooms freely', z2 > fit * 1.3, `${(z2 / fit).toFixed(2)}x`);
  const z3 = await pinch(420, (420 / (z2 / fit)) * 0.99); // back to about 99 %
  check('pinching back near 100 % lands exactly on it', Math.abs(z3 - fit) < 1e-9, `${(z3 / fit).toFixed(4)}x`);
  check('no page errors', errs.length === 0, errs.join('|'));
  await b.close();
  finish();
})();
