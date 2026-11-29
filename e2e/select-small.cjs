// A tiny selected piece (owner, 29 Nov: "chhoti chiz ko move karta hoon toh size change hone lagta hai"): a finger in
// its middle moves it (size unchanged); a finger just outside a corner or side still resizes it. Big pieces unchanged.
const { open, check, finish } = require('./lib.cjs');
(async () => {
  const { browser, ctx, page } = await open({ hasTouch: true });
  const cdp = await ctx.newCDPSession(page);
  const touch = async (pts) => {
    const send = (type, p) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [{ x: p[0], y: p[1], id: 1 }] : [] });
    await send('touchStart', pts[0]);
    for (const p of pts.slice(1)) await send('touchMove', p);
    await send('touchEnd');
  };
  const svg = 'data:image/svg+xml,' + encodeURIComponent("<svg xmlns='http://www.w3.org/2000/svg' width='40' height='30'><rect width='40' height='30' fill='#f472b6'/></svg>");
  await page.click('[data-tool=select]');
  const geo = (id) => page.evaluate((id) => {
    const { store } = window.__teachly; const e = store.page.els.find((x) => x.id === id); const bd = window.teachly.board; const r = bd.el.getBoundingClientRect();
    const a = bd.toScreen(e.x, e.y), b = bd.toScreen(e.x + e.w, e.y + e.h);
    return { x: e.x, w: Math.round(e.w), l: a[0] + r.left, t: a[1] + r.top, rr: b[0] + r.left, bb: b[1] + r.top };
  }, id);
  for (const [id, w, h] of [['tiny', 24, 18], ['big', 300, 225]]) {
    await page.evaluate(([id, w, h, src]) => { const { store } = window.__teachly; store.addEls([{ id, type: 'image', x: 400, y: 300, w, h, rot: 0, src }]); store.select([id]); }, [id, w, h, svg]);
    await page.waitForTimeout(400);
    let g = await geo(id);
    const cx = (g.l + g.rr) / 2, cy = (g.t + g.bb) / 2;
    await touch([[cx, cy], [cx + 15, cy + 8], [cx + 45, cy + 20], [cx + 70, cy + 30]]);
    await page.waitForTimeout(300);
    let g2 = await geo(id);
    check(`${id} (${Math.round(g.rr - g.l)} px on screen): a finger in the middle moves it, same size`, g2.x - g.x > 20 && g2.w === g.w, JSON.stringify({ before: g, after: g2 }));
    // just outside the bottom-right corner, pulled outward
    const sx = g2.rr + 8, sy = g2.bb + 8;
    await touch([[sx, sy], [sx + 15, sy + 12], [sx + 40, sy + 30], [sx + 60, sy + 45]]);
    await page.waitForTimeout(300);
    const g3 = await geo(id);
    check(`${id}: a finger just outside the corner resizes it`, g3.w > g2.w + 10, JSON.stringify({ before: g2.w, after: g3.w }));
    await page.evaluate((id) => { const { store } = window.__teachly; store.select([]); store.commit(store.page.els.filter((e) => e.id !== id).length ? [{ ...store.page, els: store.page.els.filter((e) => e.id !== id) }] : [{ ...store.page, els: [] }], store.index); }, id);
  }
  await browser.close();
  finish();
})();
