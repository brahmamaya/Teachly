// Pen with its three recent colours (owner's design 5): choosing the pen opens a pill with the last three colours
// (newest first); one tap writes in that colour; another tool folds them away; the teal marker stays behind the
// chosen tool after the pill opens or closes.
const { chromium } = require('playwright');
const { check, finish } = require('./lib.cjs');
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 1180, height: 820 }, hasTouch: true, deviceScaleFactor: 2 })).newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(process.env.URL || 'http://localhost:5173/');
  await p.waitForTimeout(1800);
  await p.evaluate(() => { const { store } = window.__teachly; store.setSettings({ recentInk: [] }); store.commit([{ ...store.page, bg: '#ffffff' }], 0); store.setTool({ tool: 'select' }); });
  await p.waitForTimeout(500);
  const state = () => p.evaluate(() => {
    const pill = document.querySelector('.tb-left .pen-pill');
    const box = pill.querySelector('.pen-recents').getBoundingClientRect();
    const dots = [...pill.querySelectorAll('.pr-dot')].map((d) => d.dataset.ink);
    const ind = document.querySelector('.tb-left .tb-ind').getBoundingClientRect(), act = document.querySelector('.tb-left .tb-btn.active')?.getBoundingClientRect();
    return { open: pill.classList.contains('unfold'), w: Math.round(box.width), dots, cur: pill.querySelector('.pr-dot.cur')?.dataset.ink, color: window.__teachly.store.tool.color, markOff: act ? Math.round(Math.abs(ind.left - act.left) + Math.abs(ind.top - act.top)) : -1 };
  });
  let s = await state();
  check('with another tool the colours are folded away', !s.open && s.w < 2, JSON.stringify(s));
  await p.tap('.tb-left [data-tool=pen]');
  await p.waitForTimeout(500);
  s = await state();
  check('choosing the pen opens its three colours', s.open && s.w > 80 && s.dots.length === 3, JSON.stringify(s));
  check('the teal marker is behind the pen', s.markOff <= 3, JSON.stringify(s));
  // a new colour from the pen menu becomes the first recent colour
  await p.evaluate(() => window.__teachly.store.setTool({ color: '#16a34a' }));
  await p.waitForTimeout(400);
  s = await state();
  check('a newly used colour comes first in the pill and is marked', s.dots[0] === '#16a34a' && s.cur === '#16a34a', JSON.stringify(s));
  // one tap on another recent colour
  const target = s.dots[1];
  await p.tap(`.pr-dot[data-ink="${target}"]`);
  await p.waitForTimeout(400);
  s = await state();
  check('one tap on a recent colour writes in it', s.color === target && s.cur === target, JSON.stringify(s));
  // another tool: folds away, the marker follows the eraser after the pill shut
  await p.tap('.tb-left [data-tool=eraser]');
  await p.waitForTimeout(700);
  s = await state();
  check('another tool folds the colours away', !s.open && s.w < 2, JSON.stringify(s));
  check('the teal marker lands on the eraser (after the pill shut)', s.markOff <= 3, JSON.stringify(s));
  await p.screenshot({ path: process.env.SHOT || '/dev/null' }).catch(() => {});
  check('no page errors', errs.length === 0, errs.join('|'));
  await b.close();
  finish();
})();
