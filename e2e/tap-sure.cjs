// Toolbar taps on a classroom board (owner, 22 Dec: "window bahut slow khulta hai, kabhi khulta hi nahi"):
// menus open as the finger lands (before the lift), a long press keeps the menu open, a tap the screen cancels
// (finger shook) still works, and the notebooks button opens without its lift pressing what is now under the finger.
const { chromium } = require('playwright');
const { check, finish } = require('./lib.cjs');
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1920, height: 1080 }, hasTouch: true });
  const p = await ctx.newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(process.env.URL || 'http://localhost:5173/');
  await p.waitForTimeout(2000);
  const cdp = await ctx.newCDPSession(p);
  const at = async (sel) => { const r = await (await p.$(sel)).boundingBox(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; };
  const touch = (type, pt) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pt ? [{ x: pt.x, y: pt.y, id: 1 }] : [] });
  const open = () => p.evaluate(() => !!document.querySelector('.popover:not(.leaving)'));

  // 1. the menu is open while the finger is still down
  let m = await at('[data-pop=menu]');
  await touch('touchStart', m);
  await p.waitForTimeout(250);
  check('menu opens as the finger lands', await open());
  // 2. a long press, then the lift: the menu stays open
  await p.waitForTimeout(1200);
  await touch('touchEnd');
  await p.waitForTimeout(400);
  check('a long press keeps the menu open', await open());
  await p.mouse.click(960, 400);
  await p.waitForTimeout(400);
  // 3. a quick tap still opens it once (not open + close)
  await touch('touchStart', m); await touch('touchEnd');
  await p.waitForTimeout(500);
  check('a quick tap opens the menu once', await open());
  await p.mouse.click(960, 400);
  await p.waitForTimeout(400);
  // 4. a tap the screen cancels, on a button that waits for the lift (Undo): still done
  await p.mouse.move(500, 300); await p.mouse.down(); await p.mouse.move(700, 380, { steps: 8 }); await p.mouse.up();
  await p.waitForTimeout(400);
  const before = await p.evaluate(() => window.__teachly.store.page.els.length);
  const u = await at('[data-act=undo]');
  await touch('touchStart', u); await touch('touchCancel');
  await p.waitForTimeout(400);
  check('a cancelled tap on Undo still undoes', (await p.evaluate(() => window.__teachly.store.page.els.length)) === before - 1, String(before));
  // 5. notebooks open as the finger lands, and stay open after the lift
  const c = await at('.nb-corner');
  await touch('touchStart', c);
  await p.waitForSelector('.library', { timeout: 5000 }).catch(() => {});
  check('notebooks open as the finger lands', await p.evaluate(() => !!document.querySelector('.library')));
  await touch('touchEnd');
  await p.waitForTimeout(800);
  check('…and are still open after the lift (nothing under the finger pressed)', await p.evaluate(() => !!document.querySelector('.library:not(.leaving)') && !!document.querySelector('.library')?.offsetWidth));
  check('no page errors', errs.length === 0, errs.join('\n'));
  await b.close();
  finish();
})();
