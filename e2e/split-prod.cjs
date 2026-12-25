// Split screen on the built app (owner, 2026-12-07: on the iPad the second side stayed black). The web build carries a
// page policy (vite.config.ts CSP); it once forbade every frame, so the second side never started there although the
// checks on the dev server passed. Run on the build: npx vite preview --port 4173, then URL=http://127.0.0.1:4173/.
// 1. The second side starts (with the policy in place). 2. Writing on it works and makes it the side in use.
// 3. No clock or name from the first side sits on the second side.
const { chromium } = require('playwright');
const { check, finish } = require('./lib.cjs');
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1180, height: 820 }, hasTouch: true });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  page.on('console', (m) => /Content Security Policy|Refused/.test(m.text()) && errs.push(m.text()));
  await page.goto(process.env.URL || 'http://127.0.0.1:4173/');
  await page.waitForTimeout(2200);
  const csp = await page.evaluate(() => document.querySelector('meta[http-equiv="Content-Security-Policy"]')?.getAttribute('content') ?? '');
  check('the build carries its page policy', csp.includes("default-src 'self'"), csp.slice(0, 40));
  await page.evaluate(() => {
    window.__teachly.store.setTool({ tool: 'pen', penStyle: 'pen', color: '#ff0000', size: 3 });
    window.__teachly.store.setSettings({ penOnly: false });
    window.teachly.action('split');
  });
  const ok = await page.waitForSelector('.split.ready', { timeout: 10000 }).then(() => true, () => false);
  check('the second side starts on the built app (the page policy lets it in)', ok);
  const frame = page.frames().find((f) => f.url().includes('pane=b'));
  const n0 = await frame.evaluate(() => window.__teachly.store.page.els.length);
  const box = await page.locator('.split-pane').boundingBox();
  const x = box.x + box.width / 2, y = box.y + box.height / 2;
  // (a new second side asks what goes on it, on a card in its middle: writing beside the card puts it away and stays)
  await frame.waitForSelector('.pane-start .ps-card', { timeout: 5000 });
  const card = await frame.evaluate(() => document.querySelector('.ps-card').getBoundingClientRect().bottom), y0 = Math.min(box.y + card + 50, box.y + box.height - 90);
  await page.mouse.move(x, y0);
  await page.mouse.down();
  for (let i = 1; i <= 8; i++) await page.mouse.move(x + i * 10, y0 + (i % 2) * 10);
  await page.mouse.up();
  await page.waitForTimeout(400);
  const n1 = await frame.evaluate(() => [window.__teachly.store.page.els.length, document.querySelectorAll('.pane-start').length]);
  check('the pen writes on the second side, and the card that asks what goes there is gone', n1[0] === n0 + 1 && !n1[1], `${n0} -> ${n1}`);
  check('writing there makes it the side in use (teal frame)', (await page.evaluate(() => document.getElementById('app').dataset.splitFocus)) === 'b');
  check('the corner clock and name are hidden while split', !(await page.locator('.corner').isVisible()));
  // a classroom board reports every finger as large: the side that has learnt that must not leave the other side
  // taking each finger for a palm (owner, digital board: only one side wrote)
  const cdp = await ctx.newCDPSession(page);
  const wide = async (x, y) => {
    const pt = (dx) => [{ x: x + dx, y, radiusX: 30, radiusY: 30 }];
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pt(0) });
    for (let i = 1; i <= 10; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pt(i * 10) });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await page.waitForTimeout(250);
  };
  const ab = () => page.evaluate(() => [window.__teachly.store.page.els.length, document.querySelector('.split iframe').contentWindow.__teachly.store.page.els.length]);
  for (let k = 0; k < 6; k++) await wide(150, 150 + k * 50);
  const w0 = await ab();
  await wide(x - 100, y + 150);
  const w1 = await ab();
  check('on a board with large touches, the second side writes once the first side has learnt the size', w1[1] === w0[1] + 1, `${w0} -> ${w1}`);
  await page.evaluate(() => { window.teachly.action('split'); localStorage.removeItem('teachly.split'); });
  check('no page errors or blocked parts', errs.length === 0, errs.join(' | '));
  await b.close();
  finish();
})();
