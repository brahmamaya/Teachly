// "Middle" toolbar (owner's iPad, 29 Nov): when the pen's colours or the shapes fold out / away, the two halves stay
// joined: no gap after the tools, the next buttons never slide over the pill, and the one background is exactly as
// wide as both halves, also half way through the slide.
const { chromium } = require('playwright');
const { check, finish } = require('./lib.cjs');
(async () => {
  const b = await chromium.launch();
  const IPAD = 'Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
  // the iPad slides (pill and bars glide together); the board (lite) switches at once
  for (const [name, w, h, edge, ua] of [['iPad bottom', 1180, 820, 'bottom', IPAD], ['iPad top', 1180, 820, 'top', IPAD], ['board', 1920, 1080, 'bottom', undefined]]) {
    const p = await (await b.newContext({ viewport: { width: w, height: h }, hasTouch: true, ...(ua ? { userAgent: ua } : {}) })).newPage();
    const errs = [];
    p.on('pageerror', (e) => errs.push(e.message));
    await p.goto(process.env.URL || 'http://localhost:5173/');
    await p.waitForTimeout(1800);
    await p.evaluate((edge) => { const { store } = window.__teachly; store.setSettings({ tbAlign: 'middle', tbPos: edge }); store.setTool({ tool: 'select' }); }, edge);
    await p.setViewportSize({ width: w + 1, height: h });
    await p.waitForTimeout(150);
    await p.setViewportSize({ width: w, height: h });
    await p.waitForTimeout(600);
    const m = () => p.evaluate(() => {
      const L = document.querySelector('.tb-left'), R = document.querySelector('.tb-right');
      const l = L.getBoundingClientRect(), r = R.getBoundingClientRect();
      const items = [...L.querySelectorAll('.pill-items')].map((x) => x.getBoundingClientRect().right);
      const bg = parseFloat(getComputedStyle(L, '::before').width);
      const k = l.width / L.offsetWidth;
      return { joined: document.querySelector('#app').hasAttribute('data-tbjoin'), seam: Math.round(r.left - l.right), over: Math.round(Math.max(...items) - r.left), bgOff: Math.round(bg * k - (l.width + r.width)), centre: Math.round((l.left + r.right) / 2 - innerWidth / 2) };
    });
    let bad = [], joined = true;
    for (const [tool, label] of [['pen', 'pen'], ['shape', 'shapes'], ['eraser', 'eraser'], ['pen', 'pen'], ['eraser', 'eraser']]) {
      await p.tap(`.tb-left [data-tool=${tool}]`, { force: true });
      if (tool === 'shape') await p.keyboard.press('Escape');
      await p.waitForTimeout(130);
      const mid = await m();
      await p.waitForTimeout(500);
      const end = await m();
      joined = joined && end.joined;
      if (Math.abs(end.seam) > 1 || end.over > 1 || Math.abs(end.bgOff) > 2 || Math.abs(end.centre) > 2) bad.push(`after ${label}: ${JSON.stringify(end)}`);
      if (mid.over > 2) bad.push(`half way to ${label}: ${JSON.stringify(mid)}`);
    }
    check(`${name}: toolbar is one joined middle bar`, joined);
    check(`${name}: pills open / shut, the halves stay joined and centred, no overlap, background fits`, bad.length === 0, bad.join(' | '));
    if (name === 'iPad bottom') {
      await p.tap('.tb-left [data-tool=pen]');
      await p.waitForTimeout(600);
      await p.screenshot({ path: process.env.SHOT || '/dev/null', clip: { x: 0, y: h - 80, width: w, height: 80 } }).catch(() => {});
    }
    check(`${name}: no page errors`, errs.length === 0, errs.join('|'));
  }
  await b.close();
  finish();
})();
