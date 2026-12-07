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
  await page.mouse.move(x, y);
  await page.mouse.down();
  for (let i = 1; i <= 8; i++) await page.mouse.move(x + i * 10, y + (i % 2) * 10);
  await page.mouse.up();
  await page.waitForTimeout(300);
  const n1 = await frame.evaluate(() => window.__teachly.store.page.els.length);
  check('the pen writes on the second side', n1 === n0 + 1, `${n0} -> ${n1}`);
  check('writing there makes it the side in use (teal frame)', (await page.evaluate(() => document.getElementById('app').dataset.splitFocus)) === 'b');
  check('the corner clock and name are hidden while split', !(await page.locator('.corner').isVisible()));
  await page.evaluate(() => { window.teachly.action('split'); localStorage.removeItem('teachly.split'); });
  check('no page errors or blocked parts', errs.length === 0, errs.join(' | '));
  await b.close();
  finish();
})();
