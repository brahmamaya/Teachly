// A notebook made from a PDF comes back WITH its PDF: Menu ▸ Backup all on one device, Restore a backup on another
// (the file used to hold only the writing, and the PDF's pages came back white). Also: a .teachly copy; an older backup
// without the PDF (the teacher is told, and opening the same PDF puts the pages back); nothing doubled; kept after a restart.
const { chromium } = require('playwright');
const fs = require('fs'), os = require('os'), path = require('path');
const { check, finish } = require('./lib.cjs');
const URL = process.env.URL || 'http://localhost:5173/';
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'pn-backup-'));
const obj = (n, body) => `${n} 0 obj\n${body}\nendobj\n`;
/** A PDF of coloured blocks, one page per colour, each block in the lower left part of its page. */
const pdf = (w, h, colours) => `%PDF-1.4\n${obj(1, '<< /Type /Catalog /Pages 2 0 R >>')}${obj(2, `<< /Type /Pages /Kids [${colours.map((_, i) => `${3 + i * 2} 0 R`).join(' ')}] /Count ${colours.length} >>`)}${colours
  .map((c, i) => { const s = `${c} rg 50 50 200 100 re f`; return obj(3 + i * 2, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] /Contents ${4 + i * 2} 0 R >>`) + obj(4 + i * 2, `<< /Length ${s.length} >>\nstream\n${s}\nendstream`); })
  .join('')}trailer\n<< /Root 1 0 R /Size ${3 + colours.length * 2} >>\n%%EOF\n`;
const BOOK = path.join(DIR, 'Optics अध्याय.pdf'), OTHER = path.join(DIR, 'Waves.pdf');
fs.writeFileSync(BOOK, pdf(400, 300, ['0 0 0.8', '0.8 0 0', '0 0.6 0']));
fs.writeFileSync(OTHER, pdf(300, 500, ['0 0 0']));

(async () => {
  const b = await chromium.launch({ env: { ...process.env, LC_ALL: 'C.utf8' } }); // (so that a file can have a Hindi name)
  const device = async () => {
    const ctx = await b.newContext({ viewport: { width: 1280, height: 800 }, acceptDownloads: true, serviceWorkers: 'block' });
    const p = await ctx.newPage();
    p.errs = []; p.asked = [];
    p.on('pageerror', (e) => p.errs.push(e.message));
    p.on('dialog', (d) => { p.asked.push(`browser box: ${d.message()}`); void d.dismiss(); });
    await p.goto(URL);
    await p.waitForFunction(() => window.__teachly && window.teachly?.action);
    await p.waitForTimeout(1200);
    // every message shown
    await p.evaluate(() => { window.__said = []; new MutationObserver((ms) => ms.forEach((m) => m.addedNodes.forEach((n) => n.nodeType === 1 && (n.matches?.('.toast') ? [n] : [...(n.querySelectorAll?.('.toast') ?? [])]).forEach((t) => window.__said.push(t.textContent))))).observe(document.body, { childList: true, subtree: true }); });
    return p;
  };
  const openWith = async (p, file, how) => { const [ch] = await Promise.all([p.waitForEvent('filechooser'), how ? p.click(how) : p.evaluate(() => window.teachly.action('open'))]); await ch.setFiles({ name: path.basename(file), mimeType: file.endsWith('.pdf') ? 'application/pdf' : 'application/octet-stream', buffer: fs.readFileSync(file) }); };
  /** The colour in the middle of the PDF's block, as it is on the board now. */
  const block = (p) => p.evaluate(() => { const { store } = window.__teachly, bd = window.teachly.board; const e = store.page.els.find((x) => x.pdf); if (!e) return 'no PDF page'; const [sx, sy] = bd.toScreen(e.x + e.w * 0.375, e.y + (e.h * 2) / 3); const c = document.querySelector('canvas.ink'); const k = c.width / c.getBoundingClientRect().width; return [...c.getContext('2d').getImageData(Math.round(sx * k), Math.round(sy * k), 1, 1).data].slice(0, 3).join(); });
  const shows = async (p, want) => { let got = ''; for (let i = 0; i < 60; i++) { got = await block(p); if (got.split(',').every((v, k) => Math.abs(v - want[k]) < 30)) return true; await p.waitForTimeout(100); } return got; };
  const BLUE = [0, 0, 204], RED = [204, 0, 0], GREEN = [0, 153, 0];
  const books = (p) => p.evaluate(async () => { const { library: L } = window.__teachly; return (await L.listNotebooks(true)).map((m) => `${m.title} ${m.pages}`); });
  const said = (p) => p.evaluate(() => window.__said.splice(0).join(' | '));
  const openBook = async (p, title, page = 0) => { await p.evaluate(async ([t, i]) => { const { store, library: L } = window.__teachly; const m = (await L.listNotebooks()).find((x) => x.title === t); window.teachly.library.close?.(); store.loadDoc(await L.loadNotebook(m.id)); store.goTo(i); }, [title, page]); await p.waitForTimeout(500); };
  const ink = (p) => p.evaluate(() => window.__teachly.store.page.els.filter((e) => e.type === 'path').length);
  const save = async (p, act, name) => { const [d] = await Promise.all([p.waitForEvent('download', { timeout: 15000 }), act()]); const f = path.join(DIR, name); await d.saveAs(f); p.named = d.suggestedFilename(); return f; };

  // 1. a lesson on a PDF, on the first device
  const a = await device();
  await openWith(a, BOOK);
  check('the PDF opens (first device)', (await shows(a, BLUE)) === true, String(await shows(a, BLUE)));
  await a.mouse.move(700, 200); await a.mouse.down(); await a.mouse.move(900, 260, { steps: 10 }); await a.mouse.up();
  await a.waitForFunction(() => window.__teachly.autosave.saveState().status === 'saved' && window.__teachly.store.page.els.length > 1, null, { timeout: 15000 });
  await a.click('[data-pop=menu]'); await a.waitForTimeout(400);
  const file = await save(a, () => a.click('[data-act=backup]'), 'all.pnbackup');
  check('Backup all: the file holds the PDF itself, byte for byte', fs.readFileSync(file).includes(fs.readFileSync(BOOK)), `${fs.statSync(file).size} bytes`);

  // 2. brought back on another device
  const c = await device();
  await c.evaluate(() => window.teachly.library.show()); await c.waitForTimeout(700);
  await openWith(c, file, '.nb-restore button');
  await c.waitForFunction(() => window.__said.some((t) => /brought back/.test(t)), null, { timeout: 15000 });
  const s1 = await said(c);
  check('Restore: says what came back, nothing is missing', /1 notebook brought back/.test(s1) && !/PDF/.test(s1), s1);
  await openBook(c, 'Optics अध्याय');
  check('the PDF page is back', (await shows(c, BLUE)) === true, String(await shows(c, BLUE)));
  check('with the writing on it', (await ink(c)) === 1);
  await openBook(c, 'Optics अध्याय', 2);
  check('and its other pages', (await shows(c, GREEN)) === true, String(await shows(c, GREEN)));
  await openWith(c, file); await c.waitForFunction(() => window.__said.some((t) => /already here/.test(t)), null, { timeout: 15000 });
  const list = await books(c);
  check('the same file again adds nothing twice', list.filter((t) => /^Optics/.test(t)).length === 1, list.join('; '));
  await c.reload(); await c.waitForFunction(() => window.__teachly); await c.waitForTimeout(2500);
  await openBook(c, 'Optics अध्याय', 1);
  check('still there after the app was closed and opened', (await shows(c, RED)) === true, String(await shows(c, RED)));

  // 3. one notebook as a .teachly file: "Save a copy", offered when the device cannot save
  await a.evaluate(() => { IDBObjectStore.prototype.put = () => { throw new DOMException('full', 'QuotaExceededError'); }; });
  await a.mouse.move(700, 400); await a.mouse.down(); await a.mouse.move(900, 460, { steps: 10 }); await a.mouse.up();
  await a.waitForSelector('[data-sv=backup]', { timeout: 40000 });
  const one = await save(a, () => a.click('[data-sv=backup]'), 'one.teachly');
  check('the file is named after the notebook, in Hindi too', a.named === 'Optics अध्याय.teachly', a.named);
  const d = await device();
  await openWith(d, one); await d.waitForTimeout(500);
  check('a .teachly copy opens with its PDF page and writing', (await shows(d, BLUE)) === true && (await ink(d)) === 2, String(await shows(d, BLUE)));

  // 4. a backup made by an older version: the writing without the PDF
  const whole = fs.readFileSync(file), json = JSON.parse(whole.subarray(20, 20 + Number(whole.subarray(7, 19))).toString());
  delete json.pdfs; delete json.left;
  const old = path.join(DIR, 'old.pnbackup'); fs.writeFileSync(old, JSON.stringify(json));
  const e = await device();
  await openWith(e, old); await e.waitForFunction(() => window.__said.some((t) => /brought back/.test(t)), null, { timeout: 15000 });
  const s2 = await said(e);
  check('an older backup: says that a PDF is not in it and what to do', /One PDF is not in this file: open the PDF again/.test(s2), s2);
  await openBook(e, 'Optics अध्याय');
  await e.waitForFunction(() => window.__said.some((t) => /not on this device/.test(t)), null, { timeout: 8000 }).catch(() => {});
  const s3 = await said(e);
  check('the empty page says why it is empty', /came from a PDF that is not on this device/.test(s3), s3);
  await openWith(e, OTHER); await e.waitForFunction(() => window.__teachly.store.doc.title === 'Waves' && window.__teachly.store.page.els.length, null, { timeout: 8000 });
  check('another PDF is not taken for it (opens as its own notebook)', e.asked.length === 0, e.asked.join());
  await openBook(e, 'Optics अध्याय');
  await openWith(e, BOOK);
  await e.waitForSelector('.sv-box [data-v=yes]', { timeout: 8000 }); e.asked.push(await e.evaluate(() => document.querySelector('.sv-box').innerText)); await e.click('.sv-box [data-v=yes]');
  check('the same PDF puts the page back', (await shows(e, BLUE)) === true, String(await shows(e, BLUE)));
  check('after asking once', e.asked.length === 1 && /3 pages of this notebook came from a PDF/.test(e.asked[0]), e.asked.join());
  check('the writing is untouched, no new pages', (await ink(e)) === 1 && (await e.evaluate(() => window.__teachly.store.doc.pages.length)) === 3);
  check('no errors', ![a, c, d, e].some((p) => p.errs.length), [a, c, d, e].flatMap((p) => p.errs).join(' | '));
  await b.close();
  fs.rmSync(DIR, { recursive: true, force: true });
  finish();
})().catch((e) => { console.log(e); process.exit(1); });
