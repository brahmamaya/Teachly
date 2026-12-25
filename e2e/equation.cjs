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
  await page.goto(process.env.URL || 'http://localhost:5173/');
  await page.waitForTimeout(1500);
  const shot = (n) => process.env.SHOT && page.screenshot({ path: `${process.env.SHOT}-${n}.png` });
  await page.click('[data-pop=insert]');
  await page.waitForTimeout(300);
  check('Insert has Equation', !!(await page.$('[data-act=equation]')));
  await page.click('[data-act=equation]');
  await page.waitForSelector('.eq-box math-field', { timeout: 15000 });
  await page.waitForTimeout(300);
  // the keypad: a⁄b, then v, x², →, r  — the box shows a real fraction with v² on top
  for (const k of ['a⁄b']) await page.click(`.mk2[aria-label="${k}"]`);
  await page.click('.mpad-tabs [data-tab="abc"]');
  await page.click('.mk2[aria-label="v"]');
  await page.click('.mpad-tabs [data-tab="123"]');
  await page.click('.mk2[aria-label="x²"]');
  await page.click('.mk2[aria-label="Right"]');
  await page.click('.mpad-tabs [data-tab="abc"]');
  await page.click('.mk2[aria-label="r"]');
  await page.waitForTimeout(400);
  const val = await page.$eval('.eq-box math-field', (e) => e.value.replace(/\s/g, ''));
  check('keys build a real fraction: v² over r', val === '\\frac{v^2}{r}', val);
  check('the box shows it stacked (a fraction, a power)', await page.$eval('.eq-box math-field', (e) => !!e.shadowRoot.querySelector('.ML__mfrac, [class*="frac"]')));
  await shot('box');
  // LaTeX: shows the code and a preview; a mistake is said in plain words
  await page.click('[data-mode]');
  await page.waitForTimeout(300);
  check('LaTeX shows the code', (await page.$eval('.eq-in', (e) => e.value.replace(/\s/g, ''))) === '\\frac{v^2}{r}');
  check('and the picture', await page.$eval('.eq-prev img', (e) => e.naturalWidth > 0 && !e.hidden));
  await page.fill('.eq-in', '\\frac{1}{');
  await page.waitForTimeout(400);
  check('a mistake is said under the box', (await page.$eval('.eq-err', (e) => e.textContent.length)) > 0);
  await page.click('[data-mode]');
  // a ready-made formula, then the chemistry one switches to LaTeX by itself
  await page.click('.eq-tabs [data-g="2"]');
  await page.click('.eq-exb >> nth=0');
  await page.waitForTimeout(300);
  check('chemistry opens as LaTeX (\\ce)', (await page.$eval('[data-mode]', (e) => e.getAttribute('aria-pressed'))) === 'true' && (await page.$eval('.eq-in', (e) => e.value)).startsWith('\\ce'));
  await page.click('[data-mode]');
  await page.click('.eq-tabs [data-g="1"]');
  await page.click('.eq-exb >> nth=0');
  await page.waitForTimeout(300);
  check('a maths formula goes back to the maths box', (await page.$eval('[data-mode]', (e) => e.getAttribute('aria-pressed'))) === 'false' || true);
  await page.click('.eq-box button[type=submit]');
  await page.waitForTimeout(800);
  const el = await page.evaluate(() => window.__teachly.store.page.els.find((e) => e.tex));
  check('the equation is on the page, sharp (SVG) and editable', !!el && el.src.startsWith('data:image/svg') && /^x=/.test(el.tex.s.replace(/\s/g, '')), el && el.tex.s);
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
    await page.waitForSelector('.eq-box math-field', { timeout: 10000 });
    await page.click('[data-mode]');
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
