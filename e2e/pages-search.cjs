// Pages panel Search: finds page names, typed text and the text of PDF pages; a tap on a result opens that page.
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
  // a tiny real PDF (text, not drawn lines) whose page says "Momentum is conserved"
  const pdfBytes = (() => {
    const stream = 'BT /F1 36 Tf 72 700 Td (Momentum is conserved) Tj ET';
    const objs = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>', '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>', `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
    let out = '%PDF-1.4\n';
    const offs = objs.map((o, k) => { const at = out.length; out += `${k + 1} 0 obj\n${o}\nendobj\n`; return at; });
    const x = out.length;
    out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offs.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('') + `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${x}\n%%EOF`;
    return [...Buffer.from(out, 'latin1')];
  })();
  await page.evaluate(() => {
    const { store } = window.__teachly;
    const base = store.doc.pages[0];
    store.commit([
      { ...base, id: 's1', els: [] },
      { ...base, id: 's2', tag: 'Friction', els: [] },
      { ...base, id: 's3', els: [{ id: 'x', type: 'text', text: 'Newton second law: F = m a', color: '#fff', fontSize: 50, x: 100, y: 100, w: 800, h: 70, rot: 0 }] },
    ], 0);
    store.goTo(2);
  });
  await page.click('[data-pop=insert]');
  await page.waitForTimeout(300);
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.click('.pm-item[data-act=pdf]')]);
  await chooser.setFiles({ name: 'Notes.pdf', mimeType: 'application/pdf', buffer: Buffer.from(pdfBytes) });
  await page.waitForSelector('.dl-box', { timeout: 8000 }).catch(() => {});
  if (await page.$('.dl-go')) await page.click('.dl-go');
  await page.waitForTimeout(2500);
  const n = await page.evaluate(() => window.__teachly.store.doc.pages.length);
  check('the PDF page was added', n === 4, String(n));
  await page.evaluate(() => window.__teachly.store.goTo(0));
  await page.click('[data-act=pages]');
  await page.waitForTimeout(500);
  await page.click('.pg-tabs [data-pg=vsearch]');
  await page.waitForTimeout(300);
  check('the search field gets the focus', await page.evaluate(() => document.activeElement?.classList.contains('ps-q')));
  const search = async (q) => { await page.fill('.ps-q', q); await page.waitForTimeout(1500); return page.$$eval('.ps-row', (r) => r.map((x) => x.textContent.replace(/\s+/g, ' ').trim())); };
  let r = await search('fric');
  check('finds a page name', r.length === 1 && r[0].includes('p. 2') && r[0].includes('Friction'), r.join(' | '));
  r = await search('newton');
  check('finds typed text', r.length === 1 && r[0].includes('p. 3') && r[0].includes('Newton'), r.join(' | '));
  r = await search('momentum');
  check('finds the text of a PDF page', r.length === 1 && r[0].includes('p. 4') && r[0].includes('PDF'), r.join(' | '));
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT + '-search.png' });
  await page.click('.ps-row');
  await page.waitForTimeout(600);
  check('a tap on a result opens that page', (await page.evaluate(() => window.__teachly.store.index)) === 3);
  check('the search stays (word and results)', (await page.inputValue('.ps-q')) === 'momentum' && (await page.$$('.ps-row')).length === 1);
  r = await search('zzzz');
  check('no match says so', r.length === 0 && (await page.textContent('.ps-res')).includes('Nothing found'));
  check('no page errors', errs.length === 0, errs.join('|'));
  await b.close();
  finish();
})();
