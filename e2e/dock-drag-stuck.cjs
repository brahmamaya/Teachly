// Carrying a piece from the subject dock: the carried picture must never stay stuck on the screen (owner's iPad,
// 29 Nov). Even when the dock is redrawn under the finger while carrying, letting go ends the drag (the piece lands);
// another touch elsewhere while carrying stops it (nothing stuck, nothing placed).
const { chromium } = require('playwright');
const { check, finish } = require('./lib.cjs');
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 1366, height: 900 } })).newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(process.env.URL || 'http://localhost:5173/');
  await p.waitForTimeout(1800);
  await p.evaluate(() => window.__teachly.store.setSettings({ subject: 'phy-11-nlm', subjectDock: true }));
  await p.waitForTimeout(900);
  const carry = async (redraw) => {
    const t = await p.$('.subj-dock .sd-tile[data-comp="b1"]');
    const r = await t.boundingBox();
    await p.mouse.move(r.x + r.width / 2, r.y + r.height / 2);
    await p.mouse.down();
    await p.mouse.move(r.x + 40, r.y - 60, { steps: 4 });
    await p.mouse.move(700, 400, { steps: 6 });
    if (redraw) await p.evaluate(() => { const d = document.querySelector('.subj-dock'); d.innerHTML = d.innerHTML; }); // the dock redrawn under the finger
    return p.$$eval('.sp-ghost', (g) => g.length);
  };
  const n0 = await p.evaluate(() => window.__teachly.store.page.els.length);
  const during = await carry(true);
  await p.mouse.up();
  await p.waitForTimeout(300);
  const after = await p.$$eval('.sp-ghost', (g) => g.length);
  const n1 = await p.evaluate(() => window.__teachly.store.page.els.length);
  check('while carrying, the picture follows the finger', during === 1, String(during));
  check('the dock redrawn while carrying: letting go still ends it (nothing stuck)', after === 0, `${after} stuck`);
  check('…and the piece lands on the board', n1 > n0, `${n0} -> ${n1}`);
  // another touch while carrying
  await carry(false);
  await p.evaluate(() => { const ov = document.querySelector('canvas.overlay'); ov.setPointerCapture = () => {}; ov.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 42, pointerType: 'pen', clientX: 300, clientY: 300, bubbles: true })); });
  await p.waitForTimeout(200);
  const stuck2 = await p.$$eval('.sp-ghost', (g) => g.length);
  await p.mouse.up();
  check('another touch while carrying stops the carrying (no picture left)', stuck2 === 0, `${stuck2} stuck`);
  check('no page errors', errs.length === 0, errs.join('|'));
  await b.close();
  finish();
})();
