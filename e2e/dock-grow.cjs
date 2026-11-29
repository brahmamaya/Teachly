// The subject dock grows after it was placed (on an iPad its icons and font arrive a moment later): it must be laid
// out again, staying on the toolbar's line, clear of the toolbar and inside the screen (owner's iPad, 29 Nov: it ran
// under the toolbar and past the screen edge).
const { chromium } = require('playwright');
const { check, finish } = require('./lib.cjs');
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1180, height: 820 }, hasTouch: true, userAgent: 'Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1' });
  const p = await ctx.newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(process.env.URL || 'http://localhost:5173/');
  await p.waitForTimeout(1800);
  await p.evaluate(() => window.__teachly.store.setSettings({ subject: 'phy-11-nlm', subjectDock: true, tbPos: 'bottom', tbAlign: 'middle', tbY: undefined }));
  await p.waitForTimeout(900);
  // the tiles get wider after the dock was placed (late icons / font)
  await p.addStyleTag({ content: '.subj-dock .sd-tile { min-width: 90px !important; }' });
  await p.waitForTimeout(700);
  const m = await p.evaluate(() => {
    const r = (s) => document.querySelector(s).getBoundingClientRect();
    const L = r('.tb-left'), R = r('.tb-right'), d = r('.subj-dock');
    const bar = { l: Math.min(L.left, R.left), r: Math.max(L.right, R.right), c: (L.top + L.bottom) / 2, t: Math.min(L.top, R.top) };
    return { d: [d.left, d.right, (d.top + d.bottom) / 2, d.bottom].map(Math.round), bar: [bar.l, bar.r, bar.c, bar.t].map(Math.round), W: innerWidth };
  });
  // on the toolbar's line beside the bar, or (no room there any more) just above the bar
  const beside = (m.d[0] >= m.bar[1] + 4 || m.d[1] <= m.bar[0] - 4) && Math.abs(m.d[2] - m.bar[2]) < 5;
  const above = m.d[3] <= m.bar[3] - 4;
  check('after growing, the dock is placed again: beside the toolbar on its line, or just above it', beside || above, JSON.stringify(m));
  check('…inside the screen', m.d[0] >= 0 && m.d[1] <= m.W, JSON.stringify(m));
  check('no page errors', errs.length === 0, errs.join('|'));
  await b.close();
  finish();
})();
