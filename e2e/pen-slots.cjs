// Pen with three colour buttons the teacher chooses (owner, 29 Nov: "user 3 colours choose karega", not the last used
// ones): choosing the pen folds them out; one tap writes in that colour; another colour from the pen menu does not
// change them; a second tap on the colour in use opens a small palette to put another colour on that button, which
// stays after a reload; with another tool they stay on show (owner, 2026-11-30: no fold-out) and the marker follows.
const { chromium } = require('playwright');
const { check, finish } = require('./lib.cjs');
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 1180, height: 820 }, hasTouch: true, deviceScaleFactor: 2 })).newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(process.env.URL || 'http://localhost:5173/');
  await p.waitForTimeout(1800);
  await p.evaluate(() => { const { store } = window.__teachly; store.setSettings({ penSlots: undefined }); store.commit([{ ...store.page, bg: '#ffffff' }], 0); store.setTool({ tool: 'select' }); });
  await p.waitForTimeout(500);
  const state = () => p.evaluate(() => {
    const pill = document.querySelector('.tb-left .pen-pill');
    const box = pill.querySelector('.pen-recents').getBoundingClientRect();
    const dots = [...pill.querySelectorAll('.pr-dot')].map((d) => d.dataset.ink);
    const ind = document.querySelector('.tb-left .tb-ind').getBoundingClientRect(), act = document.querySelector('.tb-left .tb-btn.active')?.getBoundingClientRect();
    return { open: pill.classList.contains('unfold'), w: Math.round(box.width), dots, cur: pill.querySelector('.pr-dot.cur')?.dataset.ink, color: window.__teachly.store.tool.color, pick: !!document.querySelector('.slot-pick'), markOff: act ? Math.round(Math.abs(ind.left - act.left) + Math.abs(ind.top - act.top)) : -1 };
  });
  let s = await state();
  check('with another tool the three colours still show (not tinted, none marked)', !s.open && s.w > 80 && !s.cur, JSON.stringify(s));
  await p.tap('.tb-left [data-tool=pen]');
  await p.waitForTimeout(500);
  s = await state();
  check('choosing the pen opens three colours: dark ink, red, blue', s.open && s.w > 80 && s.dots.join() === '#111827,#db0000,#174ebd', JSON.stringify(s));
  check('the teal marker is behind the pen', s.markOff <= 3, JSON.stringify(s));
  await p.evaluate(() => window.__teachly.store.setTool({ color: '#16a34a' }));
  await p.waitForTimeout(400);
  s = await state();
  check('a colour used from the pen menu does not replace the buttons', s.dots.join() === '#111827,#db0000,#174ebd' && !s.cur, JSON.stringify(s));
  await p.tap('.pr-dot[data-slot="1"]');
  await p.waitForTimeout(400);
  s = await state();
  check('one tap on a colour button writes in it (no palette)', s.color === '#db0000' && s.cur === '#db0000' && !s.pick, JSON.stringify(s));
  await p.tap('.pr-dot[data-slot="1"]');
  await p.waitForTimeout(400);
  s = await state();
  check('a second tap on the colour in use opens the palette', s.pick, JSON.stringify(s));
  await p.screenshot({ path: process.env.SHOT || '/dev/null' }).catch(() => {});
  await p.tap('.slot-pick .sp-col[data-c="#ff4fa3"]');
  await p.waitForTimeout(500);
  s = await state();
  check('choosing pink puts pink on that button and writes in it', s.dots.join() === '#111827,#ff4fa3,#174ebd' && s.color === '#ff4fa3' && s.cur === '#ff4fa3' && !s.pick, JSON.stringify(s));
  await p.reload();
  await p.waitForTimeout(1800);
  await p.evaluate(() => window.__teachly.store.setTool({ tool: 'pen' }));
  await p.waitForTimeout(500);
  s = await state();
  check('the chosen colours stay after the app is opened again', s.dots.join() === '#111827,#ff4fa3,#174ebd', JSON.stringify(s));
  await p.tap('.tb-left [data-tool=eraser]');
  await p.waitForTimeout(700);
  s = await state();
  check('another tool keeps the colours on show, marker on the eraser', !s.open && s.w > 80 && s.markOff <= 3, JSON.stringify(s));
  await p.tap('.pr-dot[data-slot="2"]');
  await p.waitForTimeout(400);
  s = await state();
  check('one tap on a colour from another tool picks the pen in that colour', s.open && s.color === s.dots[2] && !s.pick, JSON.stringify(s));
  check('no page errors', errs.length === 0, errs.join('|'));
  await b.close();
  finish();
})();
