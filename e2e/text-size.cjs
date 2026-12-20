// Text size while typing (owner, 20 Dec): no + / − buttons; a round handle on the text's corner. Dragging it out makes
// the text bigger at once, dragging in makes it smaller, the keyboard stays (typing goes on), the saved text has the
// new size, the handle goes when typing ends, and the next new text keeps the size.
const { chromium } = require('playwright');
const { check, finish } = require('./lib.cjs');
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 1180, height: 820 }, hasTouch: true })).newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(process.env.URL || 'http://localhost:5173/');
  await p.waitForTimeout(1500);
  await p.evaluate(() => { const { store } = window.__teachly; store.commit([{ ...store.page, els: [] }], 0); store.setTool({ tool: 'text' }); });
  await p.mouse.click(400, 300);
  await p.waitForTimeout(300);
  check('no + / − buttons any more', !(await p.$('.text-sizebar')));
  check('a corner handle shows on the text being typed', !!(await p.$('.text-grip')));
  await p.keyboard.type('F = ma');
  const fs = () => p.$eval('.text-editor', (t) => parseFloat(getComputedStyle(t).fontSize));
  const grip = async () => { const r = await p.$eval('.text-grip', (g) => { const r = g.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }); return r; };
  const ta = await p.$eval('.text-editor', (t) => { const r = t.getBoundingClientRect(); return [r.right, r.bottom]; });
  const g0 = await grip();
  check('the handle sits on the bottom-right corner', Math.abs(g0[0] - ta[0]) < 6 && Math.abs(g0[1] - ta[1]) < 6, JSON.stringify({ g0, ta }));
  const fs0 = await fs();
  const drag = async (dx, dy) => { const [x, y] = await grip(); await p.mouse.move(x, y); await p.mouse.down(); for (let i = 1; i <= 8; i++) await p.mouse.move(x + (dx * i) / 8, y + (dy * i) / 8); await p.waitForTimeout(60); await p.mouse.up(); await p.waitForTimeout(80); };
  await drag(120, 40);
  const fs1 = await fs();
  check('dragging the corner out makes the text bigger', fs1 > fs0 * 1.5, JSON.stringify({ fs0, fs1 }));
  check('the text keeps the keyboard (still typing)', await p.evaluate(() => document.activeElement?.classList.contains('text-editor')));
  await p.keyboard.type('!');
  await drag(-60, -20);
  const fs2 = await fs();
  check('dragging it in makes it smaller', fs2 < fs1, JSON.stringify({ fs1, fs2 }));
  const g2 = await grip();
  const ta2 = await p.$eval('.text-editor', (t) => { const r = t.getBoundingClientRect(); return [r.right, r.bottom]; });
  check('the handle follows the corner', Math.abs(g2[0] - ta2[0]) < 6 && Math.abs(g2[1] - ta2[1]) < 6);
  await p.keyboard.press('Escape');
  await p.waitForTimeout(200);
  const el = await p.evaluate(() => { const e = window.__teachly.store.page.els.find((x) => x.type === 'text'); return e && { text: e.text, fs: e.fontSize * window.__teachly.store.camera.z }; });
  check('the saved text has the chosen size and all the typing', el && el.text === 'F = ma!' && Math.abs(el.fs - fs2) < 1, JSON.stringify({ el, fs2 }));
  check('the handle goes away when typing ends', !(await p.$('.text-grip')));
  await p.mouse.click(400, 600);
  await p.waitForTimeout(300);
  check('new text starts at the size chosen last', Math.abs((await fs()) - fs2) < 1);
  await p.keyboard.press('Escape');
  check('no page errors', errs.length === 0, errs.join('|'));
  await b.close();
  finish();
})();
