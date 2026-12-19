// Hold for a shape (on by default since 2026-12-19): a rough box drawn by hand and held still becomes a perfect square,
// a rough circle a circle; a teacher whose saved settings had it off gets it on once.
const { chromium } = require('playwright');
const { check, finish } = require('./lib.cjs');
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1194, height: 834 } });
  const page = await ctx.newPage();
  await page.addInitScript(() => Object.defineProperty(navigator, 'hardwareConcurrency', { get: () => 8 }));
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  await page.goto(process.env.URL || 'http://localhost:5173/');
  await page.waitForTimeout(4500);
  check('hold for a shape is on by default', await page.evaluate(() => window.__teachly.store.settings.holdShapes === true));
  await page.evaluate(() => window.__teachly.store.setTool({ tool: 'pen', penStyle: 'pen', size: 4 }));
  // draws through the given corners with a little wobble, then holds still for `hold` ms before lifting
  const draw = async (pts, hold) => {
    await page.mouse.move(pts[0][0], pts[0][1]);
    await page.mouse.down();
    for (let k = 1; k < pts.length; k++) {
      const [ax, ay] = pts[k - 1], [bx, by] = pts[k];
      for (let i = 1; i <= 16; i++) await page.mouse.move(ax + ((bx - ax) * i) / 16 + Math.sin(i) * 1.5, ay + ((by - ay) * i) / 16 + Math.cos(i) * 1.5);
    }
    await page.waitForTimeout(hold);
    await page.mouse.up();
    await page.waitForTimeout(300);
    return page.evaluate(() => { const e = window.__teachly.store.page.els.at(-1); return { style: e.style, pts: e.pts }; });
  };
  const sq = await draw([[300, 200], [512, 204], [508, 396], [302, 392], [301, 206]], 750);
  const xs = sq.pts.filter((_, i) => i % 3 === 0), ys = sq.pts.filter((_, i) => i % 3 === 1);
  const w = Math.max(...xs) - Math.min(...xs), h = Math.max(...ys) - Math.min(...ys);
  check('a rough box held still becomes a shape', sq.style === 'shape', sq.style);
  check('…a perfect square (equal sides)', Math.abs(w - h) < 0.5, `${w.toFixed(1)} x ${h.toFixed(1)}`);
  const quick = await draw([[650, 200], [850, 204], [846, 380], [652, 376], [651, 206]], 0);
  check('the same box without the hold stays as written', quick.style !== 'shape', quick.style);
  // a teacher whose saved settings had it off: on once after the update
  await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('teachly.settings') || '{}');
    delete s.holdShapesOn;
    s.holdShapes = false;
    localStorage.setItem('teachly.settings', JSON.stringify(s));
  });
  await page.reload();
  await page.waitForTimeout(4500);
  check('saved "off" from before is turned on once', await page.evaluate(() => window.__teachly.store.settings.holdShapes === true));
  check('no page errors', errs.length === 0, errs.join('|'));
  await b.close();
  finish();
})();
