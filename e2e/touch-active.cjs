// Phones and tablets: tapping a tool leaves only the clean blue marker behind it (no grey "hover" patch over it),
// and the marker sits exactly on the button with the same round corners.
const { chromium } = require('playwright');
const { check, finish } = require('./lib.cjs');
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 412, height: 915 }, hasTouch: true, isMobile: true });
  const page = await ctx.newPage();
  await page.goto(process.env.URL || 'http://localhost:5173/');
  await page.waitForTimeout(1500);
  for (const t of ['eraser', 'shape', 'select', 'pen']) {
    await page.tap(`.tb-left .tb-btn[data-tool=${t}]`);
    await page.waitForTimeout(600);
    if (await page.$('.popover')) {
      await page.keyboard.press('Escape');
      await page.waitForTimeout(300);
    }
    const m = await page.evaluate(() => {
      const ind = document.querySelector('.tb-left .tb-ind'), a = document.querySelector('.tb-left .tb-btn.active');
      const i = ind.getBoundingClientRect(), r = a.getBoundingClientRect();
      const greys = [...document.querySelectorAll('.tb-left .tb-btn:not(.open)')].filter((x) => getComputedStyle(x).backgroundColor !== 'rgba(0, 0, 0, 0)').length;
      return { off: Math.round(Math.abs(i.left - r.left) + Math.abs(i.top - r.top) + Math.abs(i.width - r.width)), same: getComputedStyle(ind).borderTopLeftRadius === getComputedStyle(a).borderTopLeftRadius, greys };
    });
    check(`${t}: the blue marker is exactly on the button, same corners, no grey patch left on any button`, m.off <= 1 && m.same && m.greys === 0, JSON.stringify(m));
  }
  // …also before anything is tapped, and after the phone was turned (the row is laid out again then)
  for (const [w, h] of [[412, 860], [360, 640], [860, 412], [1180, 820]]) {
    const p = await (await b.newContext({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true })).newPage();
    await p.addInitScript(() => sessionStorage.setItem('teachly.quickStart', '1'));
    await p.goto(process.env.URL || 'http://localhost:5173/');
    await p.waitForFunction(() => window.__teachly && window.teachly?.action);
    const off = async () => { await p.waitForTimeout(1000); return p.evaluate(() => { const [i, a] = ['.tb-ind', '.tb-btn.active'].map((q) => document.querySelector(`.tb-left ${q}`).getBoundingClientRect()); return Math.round(Math.abs(i.left - a.left) + Math.abs(i.top - a.top)); }); };
    const at = [await off()];
    await p.setViewportSize({ width: h, height: w }); at.push(await off());
    await p.setViewportSize({ width: w, height: h }); at.push(await off());
    check(`${w}x${h}: the marker is on the pen at the start, turned, and turned back`, at.every((d) => d <= 1), at.join(', '));
    await p.context().close();
  }
  await b.close();
  finish();
})();
