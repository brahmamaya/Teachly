// Fast handwriting must keep every letter (owner, 2026-12-04: "speed mein likhe toh kuch characters miss ho jaate hain").
// 1. Boards that send the next letter's "down" before the last letter's "up": both letters stay.
// 2. Fast "mmmm" written inside a big old drawing is writing, not "scribble to erase": nothing vanishes.
// 3. Quick dots all stay. 4. A real rubbing scribble over a word still erases it.
// Runs as a classroom board (lite) with finger touches.
const { chromium } = require('playwright');
const { check, finish } = require('./lib.cjs');
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1366, height: 768 }, hasTouch: true });
  const page = await ctx.newPage();
  await page.addInitScript(() => Object.defineProperty(navigator, 'hardwareConcurrency', { get: () => 2 }));
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  await page.goto(process.env.URL || 'http://localhost:5173/');
  await page.waitForTimeout(1600);
  await page.evaluate(() => {
    const { store } = window.__teachly;
    const p = store.doc.pages[0];
    store.commit([{ ...p, id: 'fw', bg: '#ffffff', els: [] }], 0);
    store.setTool({ tool: 'pen', penStyle: 'pen', color: '#000000', size: 3 });
    store.setSettings({ penOnly: false });
  });
  await page.waitForTimeout(300);
  const cdp = await ctx.newCDPSession(page);
  const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y, id]) => ({ x, y, id })) });
  const els = () => page.evaluate(() => window.__teachly.store.page.els.map((e) => e.id));
  const clear = () => page.evaluate(() => window.__teachly.store.replaceEls(new Set(window.__teachly.store.page.els.map((e) => e.id)), []));

  // 1. overlapping touches: letter one stops, the next starts before the first "up" arrives
  await touch('touchStart', [[300, 200, 1]]);
  for (let i = 1; i <= 8; i++) await touch('touchMove', [[300 + i * 4, 200 + (i % 2) * 10, 1]]);
  await page.waitForTimeout(150);
  await touch('touchStart', [[332, 200, 1], [345, 200, 2]]);
  for (let i = 1; i <= 8; i++) await touch('touchMove', [[332, 200, 1], [345 + i * 4, 200 - (i % 2) * 10, 2]]);
  await touch('touchEnd', []);
  await page.waitForTimeout(300);
  let n = (await els()).length;
  check('next letter starting before the last one lifted: both letters are kept', n === 2, `strokes ${n}`);
  await clear();

  // 2. fast "mmmm" inside a big old circle, touching its edge
  await page.evaluate(() => {
    const pts = [];
    for (let a = 0; a <= 64; a++) pts.push(600 + Math.cos(a / 10) * 150, 400 + Math.sin(a / 10) * 110, 0.5);
    window.__teachly.store.addEls([{ id: 'circ', type: 'path', style: 'pen', pts, color: '#000000', size: 3, opacity: 1 }]);
  });
  await page.waitForTimeout(200);
  const toScreen = (wx, wy) => page.evaluate(([wx, wy]) => { const b = window.teachly.board; const s = b.toScreen ? b.toScreen(wx, wy) : [wx, wy]; const c = b.overlay.getBoundingClientRect(); return [s[0] + c.left, s[1] + c.top]; }, [wx, wy]);
  // humps 8 px wide, 22 px tall, the pen going down and back up the same line each time, starting at the circle's edge
  const [sx, sy] = await toScreen(452, 400);
  const m = [[sx, sy]];
  for (let k = 0; k < 7; k++) {
    const x = sx + k * 8;
    m.push([x, sy + 22], [x, sy + 1], [x + 4, sy - 3], [x + 8, sy]);
  }
  await touch('touchStart', [[m[0][0], m[0][1], 3]]);
  for (let i = 1; i < m.length; i++) {
    const [ax, ay] = m[i - 1], [bx, by] = m[i];
    for (let t = 1; t <= 3; t++) await touch('touchMove', [[ax + (bx - ax) * t / 3, ay + (by - ay) * t / 3, 3]]);
  }
  await touch('touchEnd', []);
  await page.waitForTimeout(300);
  const ids = await els();
  check('fast "mmmm" inside a big drawing: the letters stay and the drawing is not erased', ids.includes('circ') && ids.length === 2, ids.join(','));
  await clear();

  // 3. quick dots
  for (let i = 0; i < 6; i++) {
    await touch('touchStart', [[300 + i * 20, 500, 10 + i]]);
    await touch('touchMove', [[301 + i * 20, 501, 10 + i]]);
    await touch('touchEnd', []);
  }
  await page.waitForTimeout(300);
  n = (await els()).length;
  check('six quick dots: all six stay', n === 6, `dots ${n}`);
  await clear();

  // 4. rubbing a word out still works
  await page.evaluate(() => {
    const pts = [];
    for (let i = 0; i <= 40; i++) pts.push(300 + i * 2.5, 400 + Math.sin(i / 2) * 6, 0.5);
    window.__teachly.store.addEls([{ id: 'word', type: 'path', style: 'pen', pts, color: '#000000', size: 3, opacity: 1 }]);
  });
  await page.waitForTimeout(200);
  const [wx, wy] = await toScreen(300, 400);
  await touch('touchStart', [[wx, wy - 6, 20]]);
  for (let k = 0; k < 14; k++) {
    for (let t = 1; t <= 2; t++) {
      const f = k % 2 ? 1 - t / 2 : t / 2;
      await touch('touchMove', [[wx + f * 100, wy - 6 + k, 20]]);
    }
  }
  await touch('touchEnd', []);
  await page.waitForTimeout(300);
  const left = await els();
  check('a quick rubbing scribble over a word still erases it', !left.includes('word') && left.length === 0, left.join(','));
  check('no page errors', errs.length === 0, errs.join('|'));
  await b.close();
  finish();
})();
