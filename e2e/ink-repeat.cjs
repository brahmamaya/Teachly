// iPad Safari sometimes hands the same older pen samples to the next move again (getCoalescedEvents repeats them).
// The line used to step back and forward there (a notch, a straight bit, a corner). Every sample is used once, in order.
const { chromium } = require('playwright');
const { check, finish } = require('./lib.cjs');
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 1180, height: 820 } })).newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(process.env.URL || 'http://localhost:5173/');
  await p.waitForTimeout(1800);
  const r = await p.evaluate(async () => {
    const { store } = window.__teachly;
    store.commit([{ ...store.page, els: [] }], 0);
    store.setTool({ tool: 'pen' });
    const ov = document.querySelector('canvas.overlay');
    ov.setPointerCapture = () => {}; // synthetic pointer: no real capture
    const ev = (type, x, y) => new PointerEvent(type, { pointerId: 7, pointerType: 'pen', clientX: x, clientY: y, pressure: 0.5, bubbles: true, isPrimary: true, buttons: type === 'pointerup' ? 0 : 1 });
    const wait = () => new Promise((ok) => setTimeout(ok, 8));
    ov.dispatchEvent(ev('pointerdown', 200, 400));
    const seen = [];
    for (let i = 1; i <= 30; i++) {
      await wait();
      const mv = 'onpointerrawupdate' in window ? 'pointerrawupdate' : 'pointermove';
      const s = ev(mv, 200 + i * 20, 400 - i * 6);
      seen.push(s);
      const m = ev(mv, 200 + i * 20, 400 - i * 6);
      // the last three samples, two of them already delivered before
      const list = seen.slice(-3);
      Object.defineProperty(m, 'getCoalescedEvents', { value: () => list });
      ov.dispatchEvent(m);
    }
    await wait();
    ov.dispatchEvent(ev('pointerup', 800, 220));
    await new Promise((ok) => setTimeout(ok, 300));
    const el = store.page.els.at(-1);
    const xs = [];
    for (let i = 0; i < el.pts.length; i += 3) xs.push(el.pts[i]);
    let back = 0;
    for (let i = 1; i < xs.length; i++) if (xs[i] < xs[i - 1] - 0.5) back++;
    return { n: xs.length, back };
  });
  check('repeated older samples are not added again: the line never steps back', r.n > 20 && r.back === 0, JSON.stringify(r));
  check('no page errors', errs.length === 0, errs.join('|'));
  await b.close();
  finish();
})();
