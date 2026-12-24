// Tape: a tap on a closed strip opens it and the strip peels away on the overlay (frames in between), then the
// overlay is empty again; tapping again closes it at once. Calm motion (Animations off): no peel.
const { chromium } = require('playwright');
const { check, finish, scr } = require('./lib.cjs');
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1000, height: 700 } });
  await ctx.addInitScript(() => Object.defineProperty(navigator, 'hardwareConcurrency', { get: () => 8 }));
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  await page.goto(process.env.URL || 'http://localhost:5173/');
  await page.waitForTimeout(1500);
  const add = () => page.evaluate(() => { const { store } = window.__teachly; store.addEls([{ id: 'tp', type: 'tape', x: 300, y: 300, w: 400, h: 46, rot: 0, color: '#0d9488' }]); });
  await add();
  await page.waitForTimeout(300);
  check('overlay canvas found', await page.evaluate(() => !!document.querySelector('canvas.overlay')));
  const [tx, ty] = await scr(page, 500, 323);
  await page.mouse.click(tx, ty);
  const seen = [];
  for (let i = 0; i < 8; i++) {
    await page.waitForTimeout(45);
    seen.push(await page.evaluate(() => { const ov = [...document.querySelectorAll('canvas')].find((c) => c.className.includes('overlay')); const x = ov.getContext('2d'); const d = x.getImageData(0, 0, ov.width, ov.height).data; let n = 0; for (let k = 3; k < d.length; k += 16) if (d[k] > 40) n++; return n; }));
  }
  await page.waitForTimeout(500);
  const after = await page.evaluate(() => { const ov = [...document.querySelectorAll('canvas')].find((c) => c.className.includes('overlay')); const x = ov.getContext('2d'); const d = x.getImageData(0, 0, ov.width, ov.height).data; let n = 0; for (let k = 3; k < d.length; k += 16) if (d[k] > 40) n++; return n; });
  check('the tape opened', await page.evaluate(() => !!window.__teachly.store.page.els.find((e) => e.id === 'tp').open));
  const shrinking = seen.filter((n) => n > 0);
  check('the strip peels away over several frames, getting smaller', shrinking.length >= 3 && shrinking[0] > shrinking[shrinking.length - 1], seen.join(','));
  check('then the overlay is clear', after < (seen[0] || 1) / 10, String(after));
  await page.mouse.click(tx, ty);
  await page.waitForTimeout(100);
  check('tap again closes it', await page.evaluate(() => !window.__teachly.store.page.els.find((e) => e.id === 'tp').open));
  check('no page errors', errs.length === 0, errs.join('|'));
  await b.close();
  finish();
})();
