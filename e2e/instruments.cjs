// Ruler, set square and protractor after the clean redesign (owner, 29 Nov): the ruler shows 0 and 30 in full; a
// finger on its body moves it; the rotate button turns it; × closes it; a pen line drawn along its edge comes out
// straight; nothing errors while drawing them on a black or a white board.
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
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  // screen point of a point given in the ruler's own coordinates
  const at = (lx, ly) => page.evaluate(([lx, ly]) => {
    const bd = window.teachly.board, r = bd.el.getBoundingClientRect(), i = bd.instruments.list[0];
    const c = Math.cos(i.rot), s = Math.sin(i.rot);
    const [sx, sy] = bd.toScreen(i.x + lx * c - ly * s, i.y + lx * s + ly * c);
    return [sx + r.left, sy + r.top];
  }, [lx, ly]);
  const state = () => page.evaluate(() => { const i = window.teachly.board.instruments.list[0]; return i ? { x: Math.round(i.x), y: Math.round(i.y), rot: +i.rot.toFixed(3), n: window.teachly.board.instruments.list.length } : { n: 0 }; });
  await page.evaluate(() => { const { store } = window.__teachly; store.commit([{ ...store.page, bg: '#000000', els: [] }], 0); store.setTool({ tool: 'pen' }); window.teachly.board.instruments.toggle('ruler'); });
  await page.waitForTimeout(400);
  let s0 = await state();
  // move: drag the middle of the body
  const [mx, my] = await at(600, 60);
  await touch([[mx, my], [mx + 20, my + 10], [mx + 60, my + 40], [mx + 80, my + 50]]);
  await page.waitForTimeout(200);
  let s1 = await state();
  check('a finger on the ruler body moves it', s1.x !== s0.x && s1.y !== s0.y && s1.rot === s0.rot, JSON.stringify([s0, s1]));
  // rotate: drag the rotate button around the middle
  const [rx, ry] = await at(1200 - 16 - 22 * 2.5, 80);
  await touch([[rx, ry], [rx, ry + 30], [rx - 10, ry + 80], [rx - 20, ry + 120]]);
  await page.waitForTimeout(200);
  const s2 = await state();
  check('the rotate button turns it', Math.abs(s2.rot - s1.rot) > 0.05, JSON.stringify([s1, s2]));
  await page.evaluate(() => { window.teachly.board.instruments.list[0].rot = 0; window.teachly.board.invalidate('overlay'); });
  // a wobbly pen line along the top edge comes out on the edge (straight)
  const [ax, ay] = await at(100, -6), [bx, by] = await at(700, -6);
  const pts = [];
  for (let k = 0; k <= 20; k++) pts.push([ax + ((bx - ax) * k) / 20, ay + (k % 2 ? -3 : 3)]);
  await touch(pts);
  await page.waitForTimeout(300);
  const ys = await page.evaluate(() => { const e = window.__teachly.store.page.els.at(-1); if (!e || !e.pts) return null; const y = []; for (let i = 1; i < e.pts.length; i += 3) y.push(e.pts[i]); return Math.max(...y) - Math.min(...y); });
  check('a pen line along the edge is straight', ys !== null && ys < 2, String(ys));
  // close
  const [cx, cy] = await at(1200 - 16, 80);
  await touch([[cx, cy]]);
  await page.waitForTimeout(200);
  check('× closes it', (await state()).n === 0);
  // all three on a white board draw without errors
  await page.evaluate(() => { const { store } = window.__teachly; store.commit([{ ...store.page, bg: '#ffffff' }], 0); const ins = window.teachly.board.instruments; ins.toggle('ruler'); ins.toggle('protractor'); ins.toggle('setsquare'); ins.toggle('setsquare45'); window.teachly.board.invalidate('overlay'); });
  await page.waitForTimeout(400);
  check('no page errors', errs.length === 0, errs.join('|'));
  await browser.close();
  finish();
})();
