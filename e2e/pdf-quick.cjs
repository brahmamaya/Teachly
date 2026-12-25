// Opening a PDF: the pages panel shows its pages right away (small pictures made while the teacher is idle, kept on
// the device so a reopened book shows them at once), and a page not drawn yet shows its small picture at once and then
// sharpens (never a blank sheet while the big picture is drawn).
const { chromium } = require('playwright');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { check, finish } = require('./lib.cjs');

function makePdf(n, w, h) {
  const objs = [];
  const add = (s) => objs.push(s) && objs.length;
  const font = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  const pagesId = objs.length + 1 + 2 * n;
  const kids = [];
  for (let i = 0; i < n; i++) {
    const c = `0 0 0 rg 40 40 ${w - 80} ${h - 80} re f BT 1 1 1 rg /F1 60 Tf 80 ${h - 160} Td (Page ${i + 1}) Tj ET`;
    const cid = add(`<< /Length ${c.length} >>\nstream\n${c}\nendstream`);
    kids.push(add(`<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${w} ${h}] /Resources << /Font << /F1 ${font} 0 R >> >> /Contents ${cid} 0 R >>`));
  }
  add(`<< /Type /Pages /Kids [${kids.map((k) => `${k} 0 R`).join(' ')}] /Count ${n} >>`);
  const cat = add(`<< /Type /Catalog /Pages ${pagesId} 0 R >>`);
  let out = '%PDF-1.4\n';
  const offs = objs.map((o, i) => {
    const at = out.length;
    out += `${i + 1} 0 obj\n${o}\nendobj\n`;
    return at;
  });
  const x = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offs.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`;
  out += `trailer\n<< /Size ${objs.length + 1} /Root ${cat} 0 R >>\nstartxref\n${x}\n%%EOF\n`;
  return Buffer.from(out, 'latin1');
}

(async () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'pn-pdfq-')), 'Book.pdf');
  // PDF=<file> N=<pages> tries a real (e.g. scanned) book; SLOW=4 runs the CPU 4x slower (like a tablet or board)
  const N = Number(process.env.N || 30);
  if (process.env.PDF) fs.copyFileSync(process.env.PDF, file);
  else fs.writeFileSync(file, makePdf(N, 595, 842));
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1180, height: 820 } });
  await ctx.addInitScript(() => Object.defineProperty(navigator, 'hardwareConcurrency', { get: () => 8 }));
  const p = await ctx.newPage();
  if (process.env.SLOW) await (await ctx.newCDPSession(p)).send('Emulation.setCPUThrottlingRate', { rate: Number(process.env.SLOW) });
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(process.env.URL || 'http://localhost:5173/');
  await p.waitForTimeout(1500);
  await p.click('[data-pop=insert]');
  await p.waitForTimeout(400);
  const [chooser] = await Promise.all([p.waitForEvent('filechooser'), p.click('.popover [data-act=pdf]')]);
  await chooser.setFiles(file);
  await p.waitForFunction((N) => window.__teachly.store.doc.pages.filter((pg) => pg.els.some((e) => e.pdf)).length >= N, N, { timeout: 60000 });
  const key = await p.evaluate(() => window.__teachly.store.doc.pages.find((pg) => pg.els.some((e) => e.pdf)).els.find((e) => e.pdf).pdf.src);
  // idle: the small pictures are made in the background
  await p.waitForTimeout(Number(process.env.IDLE || 6000));
  const kept = await p.evaluate(async ([key, N]) => {
    const { getPagePicture } = await import('/src/io/library.ts');
    let n = 0;
    for (let i = 0; i < N; i++) if (await getPagePicture(`pimg:${key}:t${i}`)) n++;
    return n;
  }, [key, N]);
  check('small pictures of the book are made while idle and kept on the device', kept >= Math.min(N, 40) * 0.6, `${kept} of ${N}`);
  const thumbsIn = async () => {
    const t0 = Date.now();
    await p.click('.toolbars [data-act=pages]');
    await p.waitForFunction(() => document.querySelectorAll('.page-thumb.ready').length >= 6, null, { timeout: 8000 }).catch(() => {});
    return [Date.now() - t0, await p.evaluate(() => document.querySelectorAll('.page-thumb.ready').length)];
  };
  const [ms1, n1] = await thumbsIn();
  check('the Pages panel shows the book pages at once', n1 >= 6 && ms1 < 1500, `${n1} thumbnails in ${ms1} ms`);
  if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT + '-panel.png' });
  // reopen the app: the kept small pictures come back from the device
  await p.reload();
  await p.waitForTimeout(1500);
  const [ms2, n2] = await thumbsIn();
  check('after reopening, the Pages panel shows them at once too', n2 >= 6 && ms2 < 1500, `${n2} thumbnails in ${ms2} ms`);
  await p.keyboard.press('Escape');
  // jump to a page far ahead (not drawn big yet): something shows within a moment
  const shown = await p.evaluate(async (far) => {
    const s = window.__teachly.store;
    const i = s.doc.pages.findIndex((pg) => pg.els.some((e) => e.pdf && e.pdf.page === far));
    s.goTo(i);
    const c = document.querySelector('canvas.ink'), g = c.getContext('2d');
    const t0 = performance.now();
    while (performance.now() - t0 < 3000) {
      await new Promise((r) => requestAnimationFrame(r));
      const d = g.getImageData(Math.round(c.width * 0.5), Math.round(c.height * 0.5), 10, 10).data;
      let n = 0;
      for (let k = 0; k < d.length; k += 4) if (d[k + 3] > 200 && !(d[k] > 245 && d[k + 1] > 245 && d[k + 2] > 245)) n++;
      if (n > 50) return Math.round(performance.now() - t0);
    }
    return -1;
  }, N - 3);
  check('a page not drawn yet shows (its small picture) within a moment', shown >= 0 && shown < 700, `${shown} ms`);
  check('no page errors', errs.length === 0, errs.join('|'));
  await b.close();
  finish();
})();
