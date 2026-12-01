// The selection bar: one Style button opens colour, thickness and fill together (they were three buttons), and
// Forward / Backward move the chosen thing one step in front of / behind its neighbour (and undo puts it back).
const { chromium } = require('playwright');
const { check, finish } = require('./lib.cjs');
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 1180, height: 820 }, hasTouch: true })).newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(process.env.URL || 'http://localhost:5173/');
  await p.waitForTimeout(2000);
  // two overlapping shapes: a square (drawn first, behind) and a circle (in front)
  await p.evaluate(() => window.__teachly.store.setTool({ tool: 'shape', shape: 'rect' }));
  const drag = async (x0, y0, x1, y1) => { await p.mouse.move(x0, y0); await p.mouse.down(); for (let i = 1; i <= 12; i++) await p.mouse.move(x0 + ((x1 - x0) * i) / 12, y0 + ((y1 - y0) * i) / 12); await p.mouse.up(); await p.waitForTimeout(250); };
  await drag(400, 250, 600, 450);
  await p.evaluate(() => window.__teachly.store.clearSelection());
  await p.evaluate(() => window.__teachly.store.setTool({ tool: 'shape', shape: 'circle' }));
  await drag(500, 350, 700, 550);
  const ids = await p.evaluate(() => window.__teachly.store.page.els.map((e) => e.id));
  check('two shapes on the page', ids.length === 2, JSON.stringify(ids));
  // select the square (the one behind) and look at the bar
  await p.evaluate((id) => { const { store } = window.__teachly; store.setTool({ tool: 'select' }); store.select(new Set([id])); }, ids[0]);
  await p.waitForTimeout(400);
  const bar = await p.evaluate(() => [...document.querySelectorAll('.props-row [data-sec], .props-row [data-pact]')].map((x) => x.dataset.sec || x.dataset.pact));
  check('one Style button instead of colour / thickness / fill', bar.includes('style') && !bar.includes('color') && !bar.includes('width') && !bar.includes('fill'), JSON.stringify(bar));
  check('Forward and Backward are on the bar', bar.includes('forward') && bar.includes('backward'), JSON.stringify(bar));
  await p.click('.props-row [data-sec=style]');
  await p.waitForTimeout(300);
  const parts = await p.evaluate(() => [...document.querySelectorAll('.props-panel .pv-title')].map((x) => x.textContent));
  check('Style opens colour, thickness and fill together', parts.join() === 'Colour,Thickness,Fill', JSON.stringify(parts));
  const size0 = await p.evaluate((id) => window.__teachly.store.page.els.find((e) => e.id === id).size, ids[0]);
  await p.click('.props-panel [data-pw="14"]');
  await p.waitForTimeout(300);
  const fillBtn = await p.$('.props-panel [data-pfill]:not([data-pfill=none])');
  await fillBtn.click();
  await p.waitForTimeout(300);
  const sq = await p.evaluate((id) => window.__teachly.store.page.els.find((e) => e.id === id), ids[0]);
  // the thickness goes up to 100 (owner, 2026-12-01)
  const max = await p.$eval('#prop-width', (e) => e.max);
  await p.$eval('#prop-width', (e) => { e.value = '100'; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); });
  await p.waitForTimeout(300);
  const big = await p.evaluate((id) => window.__teachly.store.page.els.find((e) => e.id === id).size, ids[0]);
  check('the thickness slider goes up to 100', max === '100' && big > sq.size * 5, JSON.stringify({ max, before: sq.size, big }));
  check('thickness and fill both change from the one panel', !!sq.fill && sq.size > size0, JSON.stringify({ size0, size: sq.size, fill: sq.fill }));
  // order
  await p.click('.props-row [data-pact=forward]');
  await p.waitForTimeout(300);
  let order = await p.evaluate(() => window.__teachly.store.page.els.map((e) => e.id));
  check('Forward puts the square in front of the circle', order.join() === [ids[1], ids[0]].join(), JSON.stringify(order));
  await p.click('.props-row [data-pact=backward]');
  await p.waitForTimeout(300);
  order = await p.evaluate(() => window.__teachly.store.page.els.map((e) => e.id));
  check('Backward puts it behind again', order.join() === ids.join(), JSON.stringify(order));
  await p.click('.props-row [data-pact=backward]');
  await p.waitForTimeout(300);
  order = await p.evaluate(() => window.__teachly.store.page.els.map((e) => e.id));
  check('Backward at the very back changes nothing', order.join() === ids.join(), JSON.stringify(order));
  await p.screenshot({ path: process.env.SHOT || '/tmp/props-style.png' });
  check('no page errors', errs.length === 0, errs.join('|'));
  await b.close();
  finish();
})();
