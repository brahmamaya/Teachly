// Ink is kept exactly as written: a sharp corner (the tip of a V) stays where the pen turned, for the ball pen and
// the fountain pen (owner, 2026-12-02: the old smoothing pass rounded letters off and held the line back a little).
const { chromium } = require('playwright');
const { check, finish } = require('./lib.cjs');
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 1180, height: 820 } })).newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(process.env.URL || 'http://localhost:5173/');
  await p.waitForTimeout(1800);
  for (const style of ['pen', 'fountain']) {
    await p.evaluate((s) => { const { store } = window.__teachly; store.commit([{ ...store.page, els: [] }], 0); store.setTool({ tool: 'pen', penStyle: s }); }, style);
    await p.waitForTimeout(200);
    // a V: down to a sharp tip at (500, 500), back up
    const pts = [];
    for (let i = 0; i <= 20; i++) pts.push([400 + i * 5, 300 + i * 10]);
    for (let i = 1; i <= 20; i++) pts.push([500 + i * 5, 500 - i * 10]);
    await p.mouse.move(...pts[0]);
    await p.mouse.down();
    for (const q of pts.slice(1)) await p.mouse.move(...q);
    await p.mouse.up();
    await p.waitForTimeout(300);
    const r = await p.evaluate(() => {
      const { store } = window.__teachly, bd = window.teachly.board, rect = bd.el.getBoundingClientRect();
      const el = store.page.els[0];
      let maxY = -1e9, tip = null;
      for (let i = 0; i < el.pts.length; i += 3) if (el.pts[i + 1] > maxY) { maxY = el.pts[i + 1]; tip = [el.pts[i], el.pts[i + 1]]; }
      const want = bd.toWorld(500 - rect.left, 500 - rect.top);
      return { tip, want, px: bd.px };
    });
    const off = Math.hypot(r.tip[0] - r.want[0], r.tip[1] - r.want[1]) / r.px;
    check(`${style}: the tip of the V stays exactly where the pen turned`, off < 1, JSON.stringify({ ...r, off: off.toFixed(2) }));
  }
  check('no page errors', errs.length === 0, errs.join('|'));
  await b.close();
  finish();
})();
