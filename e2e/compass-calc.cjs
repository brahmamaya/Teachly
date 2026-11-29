// Compass and calculator after the realistic redesign (owner, 29 Nov). Compass: set a radius, swing an arc, the arc
// is saved, no errors. Calculator: 7×8+sin(30) gives 56.5 and every key stays in view on an iPad, a phone and a
// phone on its side (nothing hidden, nothing to scroll).
const { chromium } = require('playwright');
const { check, finish } = require('./lib.cjs');
const IPAD = 'Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
(async () => {
  const b = await chromium.launch();
  {
    const ctx = await b.newContext({ viewport: { width: 1180, height: 820 }, hasTouch: true, userAgent: IPAD });
    const p = await ctx.newPage();
    const cdp = await ctx.newCDPSession(p);
    const send = (type, q) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: q ? [{ x: q[0], y: q[1], id: 1 }] : [] });
    const errs = [];
    p.on('pageerror', (e) => errs.push(e.message));
    await p.goto(process.env.URL || 'http://localhost:5173/');
    await p.waitForTimeout(1500);
    await p.evaluate(() => { const { store } = window.__teachly; store.commit([{ ...store.page, els: [] }], 0); store.setTool({ tool: 'compass' }); });
    await send('touchStart', [500, 420]);
    for (let k = 1; k <= 10; k++) await send('touchMove', [500 + 20 * k, 420]);
    await send('touchEnd');
    await send('touchStart', [700, 420]);
    for (let k = 1; k <= 20; k++) { const t = (k / 20) * 2.5; await send('touchMove', [500 + 200 * Math.cos(-t), 420 + 200 * Math.sin(-t)]); }
    await send('touchEnd');
    await p.waitForTimeout(300);
    const arc = await p.evaluate(() => { const e = window.__teachly.store.page.els.at(-1); return e && e.type === 'path' ? e.pts.length / 3 : 0; });
    check('compass: an arc is drawn and saved', arc > 20, String(arc));
    check('compass: no page errors', errs.length === 0, errs.join('|'));
    await ctx.close();
  }
  for (const [name, w, h] of [['iPad', 1180, 820], ['phone', 412, 915], ['phone on its side', 915, 412]]) {
    const p = await (await b.newContext({ viewport: { width: w, height: h }, hasTouch: true, userAgent: IPAD })).newPage();
    await p.goto(process.env.URL || 'http://localhost:5173/');
    await p.waitForTimeout(1500);
    await p.evaluate(() => { const b = document.createElement('button'); b.dataset.act = 'calc'; document.querySelector('.tb-left').appendChild(b); b.click(); });
    await p.waitForTimeout(700);
    for (const k of ['7', '×', '8', '+']) await p.click(`.calc-k[data-k="${k}"]`);
    await p.click('.calc-k[data-f="0"]');
    for (const k of ['3', '0', ')']) await p.click(`.calc-k[data-k="${k}"]`);
    await p.waitForTimeout(200);
    const res = await p.textContent('.calc-result');
    const v = await p.evaluate(() => {
      const pn = document.querySelector('.calc-panel'), r = pn.getBoundingClientRect(), bd = pn.querySelector('.panel-body');
      const out = [...pn.querySelectorAll('button, input')].filter((x) => { const q = x.getBoundingClientRect(); return q.bottom > Math.min(innerHeight, r.bottom) + 1 || q.top < 0 || q.right > innerWidth || q.left < 0; }).map((x) => x.textContent.trim() || x.className);
      return { out, scroll: bd.scrollHeight - bd.clientHeight };
    });
    check(`calculator (${name}): 7×8+sin(30) = 56.5`, /56\.5/.test(res), res);
    check(`calculator (${name}): every key in view, nothing to scroll`, v.out.length === 0 && v.scroll <= 8, JSON.stringify(v));
  }
  await b.close();
  finish();
})();
