// One tap on Shapes opens its window at its button: from every tool, also right after a new page (the bar is drawn again
// then: the window opened in the corner of the screen), and the shape chosen before stays (on a phone the buttons move as
// the tool is chosen, and the same tap also pressed Rectangle, which closed the window again).
const { chromium } = require('playwright');
const { check, finish } = require('./lib.cjs');
(async () => {
  const b = await chromium.launch();
  const url = process.env.URL || 'http://localhost:5173/';
  const one = async ([w, h, phone]) => {
    const said = [], at = `${w}x${h}`;
    const ctx = await b.newContext({ viewport: { width: w, height: h }, hasTouch: true, isMobile: !!phone });
    await ctx.addInitScript(() => { sessionStorage.setItem('teachly.quickStart', '1'); localStorage.setItem('teachly.settings', JSON.stringify({ welcomeDone: true })); });
    const p = await ctx.newPage(), errs = [];
    p.on('pageerror', (e) => errs.push(e.message));
    await p.goto(url); await p.waitForFunction(() => window.__teachly && window.teachly?.action); await p.waitForTimeout(500);
    const tap = async (s) => { const r = await (await p.$(s)).boundingBox(); await p.touchscreen.tap(r.x + r.width / 2, r.y + r.height / 2); await p.waitForTimeout(450); };
    const state = () => p.evaluate(() => { const q = document.querySelector('.popover:not(.leaving)')?.getBoundingClientRect(), t = document.querySelector('.toolbar [data-tool=shape]').getBoundingClientRect(), x = t.left + t.width / 2, s = window.__teachly.store.tool; return { open: !!q, there: !!q && q.left <= x && q.right >= x && q.top >= 0 && q.bottom <= t.top + 2, tool: s.tool, shape: s.shape, text: q ? `${Math.round(q.left)}..${Math.round(q.right)}, button at ${Math.round(x)}` : 'no window' }; });
    const close = async () => { await p.keyboard.press('Escape'); await p.waitForTimeout(300); };
    const from = async (tool, page) => {
      await p.evaluate(([t, page]) => { const { store } = window.__teachly; store.setTool({ tool: t, shape: 'ellipse' }); if (page) store.addPage(); }, [tool, page]);
      await p.waitForTimeout(300);
      await tap('.toolbar [data-tool=shape]');
      const s = await state();
      await close();
      return s;
    };
    const bad = [];
    for (const t of ['pen', 'select', 'eraser', 'text']) for (const page of [false, true]) { const s = await from(t, page); if (!s.there || s.tool !== 'shape' || s.shape !== 'ellipse') bad.push(`${t}${page ? ' after a new page' : ''}: ${s.text}, ${s.tool}/${s.shape}`); }
    said.push([`${at}: one tap on Shapes opens its window at the button and keeps the shape (4 tools, also after a new page)`, !bad.length, bad.join(' · ')]);
    // a second tap closes it, and a quick shape still works by one tap
    await from('select', false);
    await p.evaluate(() => window.__teachly.store.setTool({ tool: 'select' })); await p.waitForTimeout(250);
    await tap('.toolbar [data-tool=shape]'); await tap('.toolbar [data-tool=shape]');
    const c = await state();
    said.push([`${at}: a second tap closes it`, !c.open && c.tool === 'shape', JSON.stringify(c)]);
    const k = await p.evaluate(() => [...document.querySelectorAll('.toolbar .ps-btn')].find((x) => x.offsetWidth && x.dataset.qshape !== window.__teachly.store.tool.shape)?.dataset.qshape);
    if (k) { await tap(`.toolbar .ps-btn[data-qshape="${k}"]`); const s = await state(); said.push([`${at}: a quick shape in the bar is chosen by one tap`, s.shape === k && s.tool === 'shape', `${k} -> ${s.shape}`]); }
    // pressed with the mouse on a tool and let go on the board: the next click on another button still counts
    if (!phone) {
      const n = await p.evaluate(() => { const { store } = window.__teachly; store.setTool({ tool: 'select' }); store.addEls([{ id: 'one', type: 'text', text: 'one', x: 300, y: 300, w: 80, h: 40, rot: 0, color: '#fff', fontSize: 28 }]); return store.page.els.length; });
      await p.waitForTimeout(300);
      const at0 = async (s) => { const r = await (await p.$(s)).boundingBox(); return [r.x + r.width / 2, r.y + r.height / 2]; };
      await p.mouse.move(...(await at0('.toolbar [data-tool=pen]'))); await p.mouse.down(); await p.mouse.move(w / 2, h / 3, { steps: 3 }); await p.mouse.up(); await p.waitForTimeout(300);
      await p.mouse.click(...(await at0('.toolbar [data-act=undo]'))); await p.waitForTimeout(300);
      const left = await p.evaluate(() => window.__teachly.store.page.els.length);
      said.push([`${at}: a tool pressed and let go on the board does not eat the next click`, left === n - 1, `${n} -> ${left}`]);
    }
    said.push([`${at}: no page errors`, !errs.length, errs.join(' | ')]);
    await ctx.close();
    return said;
  };
  for (const said of await Promise.all([[360, 740, 1], [412, 860, 1], [740, 360, 1], [820, 1180, 1], [1366, 768, 0], [1920, 1080, 0]].map(one))) for (const s of said) check(...s);
  await b.close();
  finish();
})();
