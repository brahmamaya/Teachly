// Teacher templates: Menu ▸ template row sets the page to Question/Solution, Formula sheet, Weekly test or Lesson plan;
// the labels are drawn on the board, a new page keeps the template, and the PDF export works.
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
  await page.click('[data-pop=menu]');
  await page.waitForTimeout(400);
  check('the menu has 4 templates', (await page.$$('.mt-temp')).length === 4);
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT + '-menu.png' });
  // How much of the board is not plain black (lines + labels drawn).
  const ink = () => page.evaluate(() => {
    const c = document.querySelector('canvas'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    let n = 0;
    for (let i = 0; i < d.length; i += 16) if (d[i] > 40 || d[i + 1] > 40 || d[i + 2] > 40) n++;
    return n;
  });
  const plain = await ink();
  for (const k of ['qsol', 'formula', 'test', 'lesson']) {
    if (!(await page.$('.pop-menu'))) { await page.click('[data-pop=menu]'); await page.waitForTimeout(400); }
    await page.click(`.mt-temp[data-pattern=${k}]`);
    await page.waitForTimeout(400);
    check(`${k}: the page takes the template`, (await page.evaluate(() => window.__teachly.store.page.pattern)) === k);
    check(`${k}: lines and labels are drawn`, (await ink()) > plain + 500);
    if (process.env.SHOT) {
      await page.keyboard.press('Escape');
      await page.waitForTimeout(300);
      await page.screenshot({ path: process.env.SHOT + `-${k}.png` });
    }
  }
  await page.keyboard.press('Escape');
  await page.evaluate(() => window.__teachly.store.addPage());
  await page.waitForTimeout(400);
  check('a new page keeps the template', (await page.evaluate(() => [window.__teachly.store.doc.pages.length, window.__teachly.store.page.pattern].join())) === '2,lesson');
  const pdf = await page.evaluate(async () => {
    const { makePdf } = await import('/src/io/pdfvector.ts');
    const s = window.__teachly.store;
    const pages = ['qsol', 'formula', 'test', 'lesson'].map((p) => ({ ...s.page, id: 'x' + p, pattern: p, bg: '#ffffff', els: [] }));
    const r = await makePdf(pages, 1);
    const { pdfjs } = await import('/src/io/pdfpages.ts');
    const doc = await (await pdfjs()).getDocument({ data: new Uint8Array(await r.blob.arrayBuffer()) }).promise;
    const words = [];
    for (let i = 1; i <= doc.numPages; i++) words.push(...(await (await doc.getPage(i)).getTextContent()).items.map((x) => x.str));
    return { size: r.blob.size, text: ['Question', 'Formula sheet', 'Weekly test', 'Lesson plan'].every((w) => words.includes(w)) };
  });
  check('the PDF export writes the template labels', pdf.text, JSON.stringify(pdf));
  check('no page errors', errs.length === 0, errs.join('|'));
  await b.close();
  finish();
})();
