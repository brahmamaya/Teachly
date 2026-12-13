// Menu ▸ Open file takes a Word file (.docx): it opens as a notebook of A4 pages (one picture per page), no errors.
const { chromium } = require('playwright');
const { check, finish } = require('./lib.cjs');
const JSZip = require('../node_modules/jszip');
(async () => {
  const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
  const p = (t) => `<w:p><w:r><w:t xml:space="preserve">${t}</w:t></w:r></w:p>`;
  let body = `<w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>Laws of motion</w:t></w:r></w:p>`;
  for (let i = 0; i < 70; i++) body += p(`Paragraph ${i + 1}: practice text long enough to fill more than one A4 page of the document.`);
  body += '<w:tbl><w:tblPr><w:tblBorders/></w:tblPr><w:tr><w:tc>' + p('Q1') + '</w:tc><w:tc>' + p('Answer') + '</w:tc></w:tr></w:tbl>';
  const zip = new JSZip();
  zip.file('word/document.xml', `<?xml version="1.0"?><w:document ${W}><w:body>${body}</w:body></w:document>`);
  const buf = await zip.generateAsync({ type: 'nodebuffer' });

  const b = await chromium.launch();
  const page = await (await b.newContext({ viewport: { width: 1180, height: 820 } })).newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  await page.goto(process.env.URL || 'http://localhost:5173/');
  await page.waitForTimeout(1500);
  await page.click('[data-pop=menu]');
  await page.waitForTimeout(400);
  check('the menu has one Open file row for PDF, PowerPoint and Word', !!(await page.$('.gn-row[data-act=open] small')));
  const [fc] = await Promise.all([page.waitForEvent('filechooser'), page.click('.gn-row[data-act=open]')]);
  check('the file picker takes .docx', /\.docx/.test(await fc.element().getAttribute('accept')));
  await fc.setFiles({ name: 'motion.docx', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', buffer: buf });
  await page.waitForFunction(() => window.__teachly.store.doc.title === 'motion' && window.__teachly.store.doc.pages.length > 1, null, { timeout: 30000 }).catch(() => {});
  const r = await page.evaluate(() => { const d = window.__teachly.store.doc; return { n: d.pages.length, img: d.pages.every((p) => p.els[0]?.type === 'image' && p.els[0].locked), shape: d.pages[0].shape }; });
  check('it opens as its own notebook of several A4 pages', r.n >= 2 && r.img && Math.abs(r.shape - 1123 / 794) < 0.01, JSON.stringify(r));
  check('no page errors', errs.length === 0, errs.join(' | '));
  await b.close();
  finish();
})();
