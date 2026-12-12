// Undo and page turns fade a picture of the old page away. On a phone or iPad (2-3 device pixels a point) that picture
// showed at its own pixel size, 2-3 times too big: undo dimmed the whole page and bits of the writing flashed near the
// toolbar (owner's video, 12 Dec 2026). It must sit exactly on the board.
const { chromium } = require('playwright');
const { check, finish } = require('./lib.cjs');
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 900, height: 600 }, deviceScaleFactor: 2.5 });
  // a strong device (not a classroom board, where there is no picture of the old page)
  await ctx.addInitScript(() => {
    Object.defineProperty(navigator, 'hardwareConcurrency', { get: () => 8 });
    Object.defineProperty(navigator, 'deviceMemory', { get: () => 8 });
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(process.env.URL || 'http://localhost:5173/');
  await page.waitForTimeout(1800);
  for (let k = 0; k < 3; k++) {
    await page.mouse.move(150 + k * 120, 150);
    await page.mouse.down();
    for (let j = 1; j <= 10; j++) await page.mouse.move(150 + k * 120 + j * 6, 150 + j * 18);
    await page.mouse.up();
  }
  await page.waitForTimeout(300);
  const box = (sel) => page.evaluate((sel) => { const r = document.querySelector(sel)?.getBoundingClientRect(); return r ? [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)] : null; }, sel);
  const board = await box('canvas.layer.ink');
  const watch = (act) => page.evaluate((act) => new Promise((res) => {
    document.querySelector(`[data-act="${act}"]`).click();
    requestAnimationFrame(() => { const g = document.querySelector('canvas.fx-ghost'); const r = g?.getBoundingClientRect(); res(r ? [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)] : null); });
  }), act);
  const undo = await watch('undo');
  check('undo: the fading picture of the old page is there', !!undo, JSON.stringify(undo));
  check('undo: it sits exactly on the board (not 2.5 times too big)', JSON.stringify(undo) === JSON.stringify(board), JSON.stringify({ undo, board }));
  await page.waitForTimeout(500);
  await page.evaluate(() => { window.__teachly.store.addPage(); window.__teachly.store.goTo(0); });
  await page.waitForTimeout(500);
  const next = await watch('next');
  check('page turn: the old page picture sits exactly on the board', JSON.stringify(next) === JSON.stringify(board), JSON.stringify({ next, board }));
  check('no errors', errors.length === 0, errors.join(' | '));
  await b.close();
  finish();
})();
