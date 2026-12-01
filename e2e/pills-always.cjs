// The pen's three colours and the quick shapes show beside their buttons even when another tool is chosen, also with
// the toolbar in "Middle" (its background there spans both halves, which once read as "no room"); only a phone row
// too short for both keeps just the chosen tool's.
const { chromium } = require('playwright');
const { check, finish } = require('./lib.cjs');
(async () => {
  const b = await chromium.launch();
  const errs = [];
  for (const [name, w, h, align, want] of [['tablet Middle', 1280, 800, 'middle', true], ['tablet Sides', 1280, 800, 'sides', true], ['board Middle', 1920, 1080, 'middle', true], ['phone', 390, 844, 'middle', false]]) {
    const p = await (await b.newContext({ viewport: { width: w, height: h }, hasTouch: true })).newPage();
    p.on('pageerror', (e) => errs.push(e.message));
    await p.goto(process.env.URL || 'http://localhost:5173/');
    await p.waitForTimeout(1800);
    await p.evaluate((a) => { const { store } = window.__teachly; store.setSettings({ tbAlign: a }); store.setTool({ tool: 'laser' }); }, align);
    await p.waitForTimeout(700);
    const s = await p.evaluate(() => {
      const vis = (sel) => { const e = document.querySelector(sel); return !!e && e.getBoundingClientRect().width > 40; };
      const L = document.querySelector('.tb-left');
      let end = 0; for (const k of L.children) end = Math.max(end, k.getBoundingClientRect().right);
      return { pen: vis('.pen-pill .pill-items'), shapes: vis('.shape-pill .pill-items'), fits: end <= innerWidth + 1 };
    });
    check(`${name}: with the laser chosen, colours and shapes ${want ? 'show' : 'wait for their tool'}, the row fits`, s.pen === want && s.shapes === want && s.fits, JSON.stringify(s));
  }
  check('no page errors', errs.length === 0, errs.join('|'));
  await b.close();
  finish();
})();
