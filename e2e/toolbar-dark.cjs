// On a dark board the toolbar is the pen tray's deep grey with light icons, in every layout: side bars, the joined
// middle bar (iPad: its background is painted by .tb-left::before, which once stayed white with light icons on it)
// and two rows. A light board keeps the white bar.
const { chromium } = require('playwright');
const { check, finish } = require('./lib.cjs');
(async () => {
  const b = await chromium.launch();
  const errs = [];
  const lum = (c) => { const m = c.match(/[\d.]+/g); return m ? (0.2126 * m[0] + 0.7152 * m[1] + 0.0722 * m[2]) / 255 : 1; };
  for (const [name, vp, align] of [['sides', { width: 1194, height: 834 }, 'sides'], ['joined middle', { width: 1194, height: 834 }, 'middle'], ['two rows', { width: 834, height: 1194 }, 'middle']]) {
    const ctx = await b.newContext({ viewport: vp, hasTouch: true, userAgent: 'Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1' });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => errs.push(e.message));
    // the layout is chosen before the app starts (as after a reload): the bars join only then
    await p.addInitScript((a) => { try { localStorage.setItem('teachly.settings', JSON.stringify({ ...JSON.parse(localStorage.getItem('teachly.settings') || '{}'), tbAlign: a })); } catch {} }, align);
    await p.goto(process.env.URL || 'http://localhost:5173/'); await p.waitForTimeout(1800);
    const look = () => p.evaluate(() => {
      const r = document.getElementById('app'), l = document.querySelector('.tb-left');
      const joined = r.hasAttribute('data-tbjoin');
      const cs = joined ? getComputedStyle(l, '::before') : getComputedStyle(l);
      // a plain colour, or the first colour of a gradient
      const bg = cs.backgroundColor !== 'rgba(0, 0, 0, 0)' ? cs.backgroundColor : (cs.backgroundImage.match(/rgba?\([^)]*\)/) || [''])[0];
      const icon = getComputedStyle(document.querySelector('.tb-left [data-tool=select]')).color;
      return { joined, board: r.dataset.board, bg, icon };
    });
    const d = await look();
    check(`${name}: dark board, dark bar`, d.board === 'dark' && lum(d.bg) < 0.3, JSON.stringify(d));
    check(`${name}: light icons on it`, lum(d.icon) > 0.7, d.icon);
    if (name === 'joined middle') check('the middle bar is joined in this layout', d.joined);
    await p.evaluate(() => window.__teachly.store.updatePage({ bg: '#ffffff' }));
    await p.waitForTimeout(400);
    const w = await look();
    check(`${name}: light board keeps the white bar with dark icons`, w.board === 'light' && lum(w.bg) > 0.8 && lum(w.icon) < 0.6, JSON.stringify(w));
    await ctx.close();
  }
  check('no page errors', !errs.length, errs.join(' | '));
  await b.close();
  finish();
})();
