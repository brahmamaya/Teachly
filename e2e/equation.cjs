// Insert ▸ Equation: type LaTeX, see it at once, put it on the board; select ▸ Edit to change it; it goes into a PDF.
const { chromium } = require('playwright');
const { check, finish } = require('./lib.cjs');
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1280, height: 800 } });
  await ctx.addInitScript(() => Object.defineProperty(navigator, 'hardwareConcurrency', { get: () => 8 }));
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  await page.goto('http://localhost:5173/');
  await page.waitForTimeout(1500);
  const shot = (n) => process.env.SHOT && page.screenshot({ path: `${process.env.SHOT}-${n}.png` });
  await page.click('[data-pop=insert]');
  await page.waitForTimeout(300);
  check('Insert has Equation', !!(await page.$('[data-act=equation]')));
  await page.click('[data-act=equation]');
  await page.waitForSelector('.eq-box', { timeout: 15000 });
  await page.click('.eq-key[data-k="\\\\frac{|}{}"]');
  await page.keyboard.type('v^2');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.type('r');
  await page.waitForTimeout(400);
  const val = await page.$eval('.eq-in', (e) => e.value);
  check('a key puts in LaTeX with the cursor inside', val === '\\frac{v^2}{r}', val);
  const prev = await page.$eval('.eq-prev img', (e) => e.naturalWidth > 0 && !e.hidden);
  check('the preview shows the equation at once', prev);
  await shot('box');
  await page.fill('.eq-in', '\\frac{1}{');
  await page.waitForTimeout(400);
  check('a mistake is said under the box', (await page.$eval('.eq-err', (e) => e.textContent.length)) > 0);
  await page.click('.eq-exb[data-x^="x = "]');
  await page.waitForTimeout(200);
  await page.click('.eq-box button[type=submit]');
  await page.waitForTimeout(800);
  const el = await page.evaluate(() => window.__teachly.store.page.els.find((e) => e.tex));
  check('the equation is on the page, sharp (SVG) and editable', !!el && el.src.startsWith('data:image/svg') && el.tex.s.startsWith('x = '), el && el.tex.s);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  await shot('board');
  // edit it
  await page.evaluate((id) => { window.__teachly.store.setTool({ tool: 'select' }); window.__teachly.store.select(new Set([id])); }, el.id);
  await page.waitForTimeout(400);
  const editBtn = await page.$('[data-pact=editeq]');
  check('selected: an Edit button', !!editBtn);
  if (editBtn) {
    await editBtn.click();
    await page.waitForSelector('.eq-box', { timeout: 10000 });
    await page.fill('.eq-in', 'E = mc^2');
    await page.waitForTimeout(300);
    await page.click('.eq-box button[type=submit]');
    await page.waitForTimeout(600);
    const e2 = await page.evaluate((id) => window.__teachly.store.page.els.find((e) => e.id === id), el.id);
    check('Edit changes it in place', e2 && e2.tex.s === 'E = mc^2' && Math.abs(e2.x - el.x) < 1, e2 && e2.tex.s);
  }
  // into a PDF
  const ok = await page.evaluate(async () => {
    const { makePdf } = await import('/src/io/pdfvector.ts');
    const { blob } = await makePdf([window.__teachly.store.page], 3);
    return blob.size;
  });
  check('a PDF with the equation is made', ok > 1000, String(ok));
  check('no page errors', errs.length === 0, errs.join(' | '));
  await b.close();
  finish();
})();
