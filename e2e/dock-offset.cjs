// The pieces dock and the pen bar stay on the toolbar's line even when window.innerHeight is not the real bottom
// of the screen (iPad Safari / home-screen app): they used to slide half below the screen edge.
const { chromium } = require('playwright');
const { check, finish } = require('./lib.cjs');
// Some toolbar buttons hidden, so there is room for the dock between the toolbar halves at every size tested here (with
// every button shown a 1194 px screen has no room, and the dock then sits above the toolbar by design: dock-gap.cjs).
const FEW = ['redo', 'timer', 'poll', 'graph', 'fill', 'tape', 'laser', 'pagenav', 'pages'];
(async () => {
  const b = await chromium.launch();
  for (const [w, h] of [[1194, 834], [1366, 1024]]) {
    for (const lost of [0, 40, -30]) {
      const ctx = await b.newContext({ viewport: { width: w, height: h }, hasTouch: true });
      const page = await ctx.newPage();
      // innerHeight lies by `lost` pixels; the screen's real bottom edge stays where it is
      await page.addInitScript((lost) => { const real = Object.getOwnPropertyDescriptor(Window.prototype, 'innerHeight') || Object.getOwnPropertyDescriptor(window, 'innerHeight'); Object.defineProperty(window, 'innerHeight', { configurable: true, get: () => (real.get ? real.get.call(window) : real.value) - lost }); }, lost);
      await page.goto(process.env.URL || 'http://localhost:5173/');
      await page.waitForTimeout(1600);
      await page.evaluate((few) => { const { store } = window.__teachly; store.setSettings({ subject: 'phy-11-nlm', tbHidden: few, tbShown: [] }); store.setTool({ tool: 'pen' }); }, FEW);
      await page.waitForTimeout(1200);
      await page.evaluate(() => window.dispatchEvent(new Event('resize')));
      await page.waitForTimeout(500);
      const m = await page.evaluate((h) => {
        const r = (s) => { const e = document.querySelector(s); if (!e) return null; const x = e.getBoundingClientRect(); return [x.top, x.bottom]; };
        const c = (a) => (a[0] + a[1]) / 2;
        const l = r('.tb-left'), d = r('.subj-dock');
        return { dockDy: d ? Math.round(c(d) - c(l)) : null, dockBottomGap: d ? Math.round(h - d[1]) : null };
      }, h);
      check(`${w}x${h}, innerHeight off by ${lost}px: the dock is on the toolbar's line and fully on screen`, m.dockDy !== null && Math.abs(m.dockDy) < 8 && m.dockBottomGap >= -3, JSON.stringify(m));
      await ctx.close();
    }
  }
  // The screen's bottom edge measured differently from the toolbar's own box: here the whole app is moved by a transform,
  // which changes what "fixed" is measured from. The dock and pen bar must still be on the toolbar's line.
  for (const shift of [-37, 29]) {
    const ctx = await b.newContext({ viewport: { width: 1194, height: 834 }, hasTouch: true });
    const page = await ctx.newPage();
    await page.goto(process.env.URL || 'http://localhost:5173/');
    await page.waitForTimeout(1500);
    await page.evaluate(([sh, few]) => { document.querySelector('#app').style.transform = `translateY(${sh}px)`; const { store } = window.__teachly; store.setSettings({ subject: 'phy-11-nlm', tbHidden: few, tbShown: [] }); store.setTool({ tool: 'pen' }); }, [shift, FEW]);
    await page.waitForTimeout(1200);
    await page.evaluate(() => window.dispatchEvent(new Event('resize')));
    await page.waitForTimeout(500);
    const m = await page.evaluate(() => {
      const r = (s) => { const e = document.querySelector(s); if (!e) return null; const x = e.getBoundingClientRect(); return (x.top + x.bottom) / 2; };
      return { l: r('.tb-left'), d: r('.subj-dock') };
    });
    check(`app moved by ${shift}px: the dock stays on the toolbar's line`, m.d !== null && Math.abs(m.d - m.l) < 2, JSON.stringify(m));
    await ctx.close();
  }
  await b.close();
  finish();
})();
