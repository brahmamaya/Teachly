// Lock in place: a chosen shape can be locked (Lock button); then dragging, resizing or turning it does nothing and
// the Unlock button pulses; Unlock lets it move again. A clone comes out unlocked; the lock stays after a reload.
const { chromium } = require('playwright');
const { check, finish } = require('./lib.cjs');
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 1180, height: 820 } })).newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  const url = process.env.URL || 'http://localhost:5173/';
  await p.goto(url);
  await p.waitForTimeout(2000);
  await p.evaluate(() => window.__teachly.store.setTool({ tool: 'shape', shape: 'rect' }));
  const drag = async (x0, y0, x1, y1) => { await p.mouse.move(x0, y0); await p.mouse.down(); for (let i = 1; i <= 14; i++) await p.mouse.move(x0 + ((x1 - x0) * i) / 14, y0 + ((y1 - y0) * i) / 14); await p.mouse.up(); await p.waitForTimeout(300); };
  await drag(400, 250, 600, 450);
  const box = () => p.evaluate(() => { const e = window.__teachly.store.page.els[0]; const xs = e.pts.filter((_, i) => i % 3 === 0); return { x: Math.round(Math.min(...xs)), w: Math.round(Math.max(...xs) - Math.min(...xs)), pinned: !!e.pinned }; });
  await p.evaluate(() => { const { store } = window.__teachly; store.setTool({ tool: 'select' }); store.select([store.page.els[0].id]); });
  await p.waitForTimeout(400);
  check('the bar has a Lock button', !!(await p.$('.props-row [data-pact=lock]')));
  await p.click('.props-row [data-pact=lock]');
  await p.waitForTimeout(400);
  const b0 = await box();
  check('Lock marks it locked and the bar shows Unlock', b0.pinned && !!(await p.$('.props-row [data-pact=unlock]')), JSON.stringify(b0));
  await drag(500, 350, 700, 450);
  const b1 = await box();
  check('dragging a locked shape does not move it', b1.x === b0.x && b1.w === b0.w, JSON.stringify({ b0, b1 }));
  check('trying to drag it points at Unlock', await p.$eval('.props-row [data-pact=unlock]', (e) => e.classList.contains('nudge')));
  // the corner where a resize handle would be
  await drag(606, 456, 700, 560);
  const b2 = await box();
  check('it cannot be resized either', b2.x === b0.x && b2.w === b0.w, JSON.stringify({ b0, b2 }));
  // reload: still locked
  await p.waitForTimeout(1200);
  await p.reload();
  await p.waitForTimeout(2000);
  check('the lock stays after a reload', (await box()).pinned);
  await p.evaluate(() => { const { store } = window.__teachly; store.setTool({ tool: 'select' }); store.select([store.page.els[0].id]); });
  await p.waitForTimeout(400);
  await p.click('.props-row [data-pact=dup]');
  await p.waitForTimeout(400);
  const cl = await p.evaluate(() => { const els = window.__teachly.store.page.els; return { n: els.length, clonePinned: !!els[1]?.pinned }; });
  check('a clone of a locked shape comes out unlocked', cl.n === 2 && !cl.clonePinned, JSON.stringify(cl));
  await p.evaluate(() => { const { store } = window.__teachly; store.select([store.page.els[0].id]); });
  await p.waitForTimeout(400);
  await p.click('.props-row [data-pact=unlock]');
  await p.waitForTimeout(400);
  const u0 = await box();
  await drag(500, 350, 600, 400);
  const u1 = await box();
  check('after Unlock it moves again', !u0.pinned && u1.x > u0.x + 20, JSON.stringify({ u0, u1 }));
  check('no page errors', errs.length === 0, errs.join('|'));
  await b.close();
  finish();
})();
