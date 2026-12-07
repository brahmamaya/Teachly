// Split screen on the built app (owner, 2026-12-07: on the iPad the second side stayed black). The web build carries a
// page policy (vite.config.ts CSP); it once forbade every frame, so the second side never started there although the
// checks on the dev server passed. Run on the build: npx vite preview --port 4173, then URL=http://127.0.0.1:4173/.
// 1. The second side starts (with the policy in place). 2. Each side's tag says which side is in use; tapping it
// switches. 3. Writing on the second side works. 4. The tag's PDF button opens a PDF on that side.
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
  const tag = () => page.evaluate(() => [...document.querySelectorAll('.split-tag')].map((t) => `${t.dataset.side}:${t.classList.contains('on')}:${t.querySelector('.st-use').getAttribute('aria-label')}`).join(' | '));
  check('the first side is in use to start, and its tag says so', (await tag()).startsWith('a:true:This side is in use'), await tag());
  await page.locator('.split-tag[data-side=b] .st-use').click();
  check('tapping the second side\'s tag makes it the side in use', (await tag()).includes('b:true:This side is in use'), await tag());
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
  // a PDF for the tag's PDF button (made by the browser)
  const maker = await ctx.newPage();
  await maker.setContent('<h1>Solutions</h1><p>Q1 answer</p>');
  const pdf = await maker.pdf({ format: 'A4' });
  await maker.close();
  await page.locator('.split-tag[data-side=a] .st-use').click();
  check('only the side in use shows its PDF button', !(await page.locator('.split-tag[data-side=b] .st-pdf').isVisible()));
  await page.locator('.split-tag[data-side=b] .st-use').click();
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.locator('.split-tag[data-side=b] .st-pdf').click()]);
  await chooser.setFiles({ name: 'Answers.pdf', mimeType: 'application/pdf', buffer: pdf });
  await page.waitForTimeout(4000);
  const got = await frame.evaluate(() => ({ t: window.__teachly.store.doc.title, pdf: window.__teachly.store.doc.pages.some((p) => p.els.some((e) => e.pdf)) }));
  check('the PDF button on the second side\'s tag opens the PDF there', got.t === 'Answers' && got.pdf, JSON.stringify(got));
  check('…and makes that side the one in use', (await tag()).includes('b:true'), await tag());
  check('the first side is left as it was', await page.evaluate(() => window.__teachly.store.doc.title !== 'Answers'));
  await page.evaluate(() => { window.teachly.action('split'); localStorage.removeItem('teachly.split'); });
  check('no page errors or blocked parts', errs.length === 0, errs.join(' | '));
  await b.close();
  finish();
})();
