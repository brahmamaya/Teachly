// The pen strip shows the teacher's three pens and a small arrow (+8); the arrow opens all eleven pens. Press and hold a
// pen to make it one of the three (a teal clip marks them; three at most, take one out first; at least one); kept.
const { chromium } = require('playwright');
const { check, finish } = require('./lib.cjs');
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 1180, height: 820 }, hasTouch: true })).newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(process.env.URL || 'http://localhost:5173/');
  await p.waitForTimeout(1800);
  await p.evaluate(() => window.__teachly.store.setTool({ tool: 'pen', penStyle: 'pen' }));
  await p.waitForTimeout(300);
  await p.tap('.tb-left [data-tool=pen]');
  await p.waitForTimeout(600);
  // press and hold a pen (the mouse stands in for the finger): adds it to the three or takes it out
  const hold = async (k) => {
    const r = await (await p.$(`.pop-tray .pt-pen[data-style=${k}]`)).boundingBox();
    await p.mouse.move(r.x + r.width / 2, r.y + r.height / 2);
    await p.mouse.down();
    await p.waitForTimeout(650);
    await p.mouse.up();
    await p.waitForTimeout(300);
  };
  const pens = () => p.$$eval('.pop-tray .pt-pen', (a) => a.map((x) => x.dataset.style));
  let s = await pens();
  check('the bar shows three pens and the arrow', s.join() === 'fineliner,pen,highlighter' && !!(await p.$('.pop-tray [data-penmore]')), JSON.stringify(s));
  await p.tap('.pop-tray [data-penmore]');
  await p.waitForTimeout(400);
  s = await pens();
  const stars = await p.$$eval('.pop-tray .pt-pen', (a) => a.filter((x) => x.querySelector('.pt-clipm')).map((x) => x.dataset.style));
  check('the arrow opens all eleven pens, the three in the bar with the teal clip', s.length === 11 && stars.join() === 'fineliner,pen,highlighter', JSON.stringify({ n: s.length, stars }));
  await hold('marker');
  check('a fourth star is refused while three are in the bar', !(await p.evaluate(() => window.__teachly.store.settings.favPens)) && !!(await p.$('.toast')));
  const before = await p.evaluate(() => window.__teachly.store.tool.penStyle);
  await hold('fineliner');
  await hold('marker');
  check('press and hold does not pick the pen', await p.evaluate(() => window.__teachly.store.tool.penStyle) === before);
  await p.tap('.pop-tray [data-penmore]');
  await p.waitForTimeout(400);
  s = await pens();
  check('take one out, put another in: the bar has the new three', s.join() === 'pen,marker,highlighter', JSON.stringify(s));
  await p.tap('.pop-tray [data-style=marker]');
  await p.waitForTimeout(300);
  check('a pen in the bar is picked with one tap', await p.evaluate(() => window.__teachly.store.tool.penStyle) === 'marker');
  await p.waitForTimeout(1200);
  await p.reload();
  await p.waitForTimeout(1800);
  await p.tap('.tb-left [data-tool=pen]');
  await p.waitForTimeout(600);
  s = await pens();
  check('the three pens stay after a reload', s.join() === 'pen,marker,highlighter', JSON.stringify(s));
  check('no page errors', errs.length === 0, errs.join('|'));
  await b.close();
  finish();
})();
