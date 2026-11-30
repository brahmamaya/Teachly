// Shapes with circle, line and rectangle beside it (like the pen's colours), always on show: one tap
// picks that shape, another tool folds them away, and closing a menu does not fold either pill shut (it used to on
// phone, and the teal marker was left 39 px off its button).
const { chromium } = require('playwright');
const { check, finish } = require('./lib.cjs');
(async () => {
  const b = await chromium.launch();
  for (const [name, w, h, opt] of [['iPad', 1180, 820, {}], ['phone', 412, 915, { isMobile: true }]]) {
    const p = await (await b.newContext({ viewport: { width: w, height: h }, hasTouch: true, ...opt })).newPage();
    const errs = [];
    p.on('pageerror', (e) => errs.push(e.message));
    await p.goto(process.env.URL || 'http://localhost:5173/');
    await p.waitForTimeout(1800);
    await p.evaluate(() => window.__teachly.store.setTool({ tool: 'select', shape: 'triangle' }));
    await p.waitForTimeout(400);
    const state = () => p.evaluate(() => {
      const pill = document.querySelector('.tb-left .shape-pill');
      const ind = document.querySelector('.tb-left .tb-ind').getBoundingClientRect(), act = document.querySelector('.tb-left .tb-btn.active')?.getBoundingClientRect();
      return { open: pill.classList.contains('unfold'), w: Math.round(pill.querySelector('.shape-quick').getBoundingClientRect().width), btns: [...pill.querySelectorAll('.ps-btn')].map((x) => x.dataset.qshape), cur: pill.querySelector('.ps-btn.cur')?.dataset.qshape ?? null, tool: window.__teachly.store.tool.tool, shape: window.__teachly.store.tool.shape, markOff: act ? Math.round(Math.abs(ind.left - act.left) + Math.abs(ind.top - act.top)) : -1, penOpen: document.querySelector('.pen-pill')?.classList.contains('unfold') };
    });
    let s = await state();
    const tight = await p.evaluate(() => document.querySelector('.tb-left').classList.contains('tb-tight'));
    if (tight) {
      // a phone's row cannot hold both pills' buttons: only the chosen tool's pill shows them, and the row fits
      check(`${name}: too narrow for both pills, the row still fits on screen`, await p.evaluate(() => { const L = document.querySelector('.tb-left'); return L.scrollWidth <= L.clientWidth + 1; }), JSON.stringify(s));
    } else {
      check(`${name}: with another tool the shapes still show (none marked)`, !s.open && s.w > 80 && s.cur === null, JSON.stringify(s));
      await p.tap('.ps-btn[data-qshape=line]');
      await p.waitForTimeout(400);
      s = await state();
      check(`${name}: one tap on a shape from another tool picks Shapes with it`, s.open && s.tool === 'shape' && s.shape === 'line', JSON.stringify(s));
      await p.evaluate(() => window.__teachly.store.setTool({ tool: 'select', shape: 'triangle' }));
      await p.waitForTimeout(400);
    }
    await p.tap('.tb-left [data-tool=shape]');
    await p.waitForTimeout(600);
    s = await state();
    check(`${name}: choosing Shapes folds out circle, line, rectangle`, s.open && s.w > 80 && s.btns.join() === 'circle,line,rect' && s.cur === null, JSON.stringify(s));
    check(`${name}: the teal marker is behind Shapes`, s.markOff <= 3, JSON.stringify(s));
    for (const k of ['circle', 'line', 'rect']) {
      await p.tap(`.ps-btn[data-qshape=${k}]`);
      await p.waitForTimeout(300);
      s = await state();
      check(`${name}: one tap on ${k} draws a ${k}`, s.tool === 'shape' && s.shape === k && s.cur === k && s.open, JSON.stringify(s));
    }
    await p.tap('[data-pop=menu]');
    await p.waitForTimeout(350);
    await p.keyboard.press('Escape');
    await p.waitForTimeout(600);
    s = await state();
    check(`${name}: closing a menu keeps the shapes open and the marker on its button`, s.open && s.w > 80 && s.markOff <= 3, JSON.stringify(s));
    await p.tap('.tb-left [data-tool=pen]');
    await p.waitForTimeout(700);
    s = await state();
    check(`${name}: the pen takes the tint, the shapes stay on show (where the row has room)`, !s.open && (tight || s.w > 80) && s.penOpen && s.markOff <= 3, JSON.stringify(s));
    await p.tap('[data-pop=menu]');
    await p.waitForTimeout(350);
    await p.keyboard.press('Escape');
    await p.waitForTimeout(600);
    s = await state();
    check(`${name}: closing a menu keeps the pen's colours open, marker on the pen`, s.penOpen && s.markOff <= 3, JSON.stringify(s));
    if (name === 'iPad') {
      await p.tap('.tb-left [data-tool=shape]');
      await p.waitForTimeout(600);
      await p.screenshot({ path: process.env.SHOT || '/dev/null', clip: { x: 0, y: h - 90, width: w, height: 90 } }).catch(() => {});
    }
    check(`${name}: no page errors`, errs.length === 0, errs.join('|'));
  }
  await b.close();
  finish();
})();
