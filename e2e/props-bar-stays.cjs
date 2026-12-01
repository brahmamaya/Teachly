// Opening Style (or any option) beside a selection never moves the bar of buttons: the panel opens on whichever side
// of the bar has room, stays on the screen and never covers the bar (owner, 2026-12-01).
const { chromium } = require('playwright');
const { check, finish } = require('./lib.cjs');
(async () => {
  const b = await chromium.launch();
  const errs = [];
  for (const [name, vw, vh, box] of [['iPad, wide shape (bar near the right edge)', 1180, 820, [240, 300, 780, 600]], ['iPad, shape on the left', 1180, 820, [60, 200, 300, 420]], ['iPad, shape on the right', 1180, 820, [800, 200, 1100, 400]], ['phone', 390, 844, [40, 300, 300, 520]], ['board', 1920, 1080, [300, 300, 900, 700]]]) {
    const p = await (await b.newContext({ viewport: { width: vw, height: vh } })).newPage();
    p.on('pageerror', (e) => errs.push(e.message));
    await p.goto(process.env.URL || 'http://localhost:5173/');
    await p.waitForTimeout(1800);
    await p.evaluate(() => window.__teachly.store.setTool({ tool: 'shape', shape: 'rect' }));
    const [x0, y0, x1, y1] = box;
    await p.mouse.move(x0, y0); await p.mouse.down(); for (let i = 1; i <= 12; i++) await p.mouse.move(x0 + ((x1 - x0) * i) / 12, y0 + ((y1 - y0) * i) / 12); await p.mouse.up();
    await p.waitForTimeout(300);
    await p.evaluate(() => { const { store } = window.__teachly; store.setTool({ tool: 'select' }); store.select([store.page.els.at(-1).id]); });
    await p.waitForTimeout(400);
    const rect = (sel) => p.$eval(sel, (e) => { const r = e.getBoundingClientRect(); return { l: Math.round(r.left), t: Math.round(r.top), r: Math.round(r.right), b: Math.round(r.bottom) }; });
    const before = await rect('.props-row');
    await p.click('.props-row [data-sec=style]');
    await p.waitForTimeout(400);
    const after = await rect('.props-row'), panel = await rect('.props-panel');
    const still = Math.abs(after.l - before.l) <= 1 && Math.abs(after.t - before.t) <= 1;
    const apart = panel.r <= after.l + 1 || panel.l >= after.r - 1;
    const onScreen = panel.l >= 0 && panel.r <= vw + 1 && panel.t >= 0 && panel.b <= vh + 1;
    check(`${name}: the bar stays put, the panel opens beside it, on the screen`, still && apart && onScreen, JSON.stringify({ before, after, panel }));
    await p.click('.props-row [data-sec=style]');
    await p.waitForTimeout(300);
    const closed = await rect('.props-row');
    check(`${name}: closing the panel leaves the bar where it was`, Math.abs(closed.l - before.l) <= 1, JSON.stringify({ before, closed }));
  }
  check('no page errors', errs.length === 0, errs.join('|'));
  await b.close();
  finish();
})();
