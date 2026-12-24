// The Android app's own backup file (once a day, by itself) holds the PDFs too, whether the installed app is the newest
// (it writes the file on its own thread) or an older one; it restores on another device. PDFs there is no room for are
// left out and named; a device that cannot take the file is told about it only when the teacher asked for the backup.
const { chromium } = require('playwright');
const { check, finish } = require('./lib.cjs');
const URL = process.env.URL || 'http://localhost:5173/';
const obj = (n, body) => `${n} 0 obj\n${body}\nendobj\n`;
const book = Buffer.from(`%PDF-1.4\n${obj(1, '<< /Type /Catalog /Pages 2 0 R >>')}${obj(2, '<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >>')}${obj(3, '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 400 300] >>')}${obj(4, '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 400 300] >>')}% ${'x'.repeat(1_700_000)}\ntrailer\n<< /Root 1 0 R /Size 5 >>\n%%EOF\n`);

(async () => {
  const b = await chromium.launch();
  const errs = [];
  /** A device with the Android app on it. `kind`: 4 = the newest app, 3 = the one before it, 0 = no app (a browser). */
  const device = async (kind) => {
    const p = await (await b.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: 'block' })).newPage();
    p.on('pageerror', (e) => errs.push(e.message));
    await p.addInitScript((v) => {
      if (!v) return;
      const files = (window.__files = {}), parts = {};
      window.__no = false;
      window.__big = 0;
      const end = (id) => { const f = parts[id]; files[f.name] = f.got; };
      window.TeachlyAndroid = {
        saveFile: (b64, name) => { files[name] = [b64]; },
        saveBegin: (name) => { const id = 'p' + Math.random(); parts[id] = { name, got: [], state: 0 }; return id; },
        saveChunk: (id, b64) => { if (window.__no) return false; window.__big = Math.max(window.__big, b64.length); parts[id].got.push(b64); return true; },
        saveEnd: end,
        backupEnd: (id) => { end(id); return true; },
        ...(v > 3 ? { backupEndLater: (id) => { setTimeout(() => { end(id); parts[id].state = 1; }, 700); }, fileState: (id) => parts[id].state } : {}),
      };
    }, kind);
    await p.goto(URL);
    await p.waitForFunction(() => window.__teachly && window.teachly?.action);
    await p.waitForTimeout(1200);
    return p;
  };
  const openWith = async (p, file) => { const [ch] = await Promise.all([p.waitForEvent('filechooser'), p.evaluate(() => window.teachly.action('open'))]); await ch.setFiles(file); };
  const lesson = async (p) => {
    await openWith(p, { name: 'Waves.pdf', mimeType: 'application/pdf', buffer: book });
    await p.waitForFunction(() => window.__teachly.store.doc.pages.length === 2 && window.__teachly.store.page.els[0]?.pdf, null, { timeout: 15000 });
    await p.evaluate(() => window.__teachly.store.addEls([{ id: 'ink', type: 'path', pts: [200, 200, 0.5, 400, 260, 0.5], color: '#e11d48', size: 4 }]));
    await p.evaluate(() => window.__teachly.autosave.saveNow());
    // a device in use for some days, with nothing backed up today
    await p.evaluate(async () => { const { put } = await import('/src/io/idb.ts'); await put([['bkinfo', {}]]); localStorage.setItem('pn.autoBackup', JSON.stringify({ first: Date.now() - 5 * 86_400_000 })); });
  };
  const daily = (p) => p.evaluate(async () => { const t = document.querySelector('.toasts')?.textContent ?? ''; const ok = await (await import('/src/io/backup.ts')).autoBackupOnce(() => true); return { ok, said: (document.querySelector('.toasts')?.textContent ?? '') !== t }; });
  const file = async (p, name = 'Physica Notes backup.pnbackup') => Buffer.concat((await p.evaluate((n) => window.__files[n] ?? [], name)).map((x) => Buffer.from(x, 'base64')));

  const files = {};
  for (const kind of [4, 3]) {
    const p = await device(kind); await lesson(p);
    const what = kind === 4 ? 'the newest app' : 'an app installed earlier';
    const r = await daily(p), f = (files[kind] = await file(p));
    check(`${what}: the daily file is written and holds the PDF`, r.ok === true && f.subarray(0, 7).toString() === 'PNPDF1 ' && f.includes(book), `${JSON.stringify(r)} ${f.length} bytes`);
    check(`${what}: in small pieces, so the board stays free`, (await p.evaluate(() => window.__big)) <= 0.76 * 1024 * 1024 * 4 / 3 + 8);
    if (kind === 4) {
      // no room on the device: the daily file says nothing (it is tried again later), Backup all does
      await p.evaluate(async () => { const { put } = await import('/src/io/idb.ts'); await put([['bkinfo', {}]]); localStorage.setItem('pn.autoBackup', JSON.stringify({ first: Date.now() - 5 * 86_400_000 })); window.__no = true; document.querySelector('.toasts')?.replaceChildren(); });
      const bad = await daily(p);
      check('no room for the daily file: not counted as made, and no message in the lesson', bad.ok === false && !bad.said, JSON.stringify(bad));
    }
    await p.context().close();
  }

  // back on a new device
  for (const kind of [4, 3]) {
    const p = await device(0);
    await openWith(p, { name: 'Physica Notes backup.pnbackup', mimeType: 'application/octet-stream', buffer: files[kind] });
    await p.waitForFunction(() => /brought back/.test(document.querySelector('.toasts')?.textContent ?? ''), null, { timeout: 15000 }).catch(() => {});
    const got = await p.evaluate(async () => { const { library: L, store } = window.__teachly; const m = (await L.listNotebooks()).find((x) => x.title === 'Waves'); if (!m) return 'no notebook'; store.loadDoc(await L.loadNotebook(m.id)); const lost = await L.lostPdfs(store.doc); return `${store.doc.pages.length} pages, ${store.page.els.length} things, ${lost.length} PDFs missing`; });
    check(`restored on another device (${kind === 4 ? 'newest' : 'earlier'} app's file)`, got === '2 pages, 2 things, 0 PDFs missing', got);
    await p.context().close();
  }

  // more PDFs than the daily file takes: they are left out, and the restore says so
  {
    const p = await device(0); await lesson(p);
    const small = await p.evaluate(async () => { const { blob } = await (await import('/src/io/backup.ts')).makeBackup(undefined, 1000); return await blob.text(); });
    const raw = JSON.parse(small);
    check('no room for a PDF: the writing is there, the PDF is named as left out', raw.pdfs.length === 0 && raw.left.length === 1 && raw.left[0][2] === 'Waves.pdf', JSON.stringify([raw.pdfs, raw.left]));
    const q = await device(0);
    await openWith(q, { name: 'b.pnbackup', mimeType: 'application/octet-stream', buffer: Buffer.from(small) });
    await q.waitForFunction(() => /not in this file/.test(document.querySelector('.toasts')?.textContent ?? ''), null, { timeout: 15000 }).catch(() => {});
    const said = await q.evaluate(() => document.querySelector('.toasts')?.textContent ?? '');
    check('and the restore says what to do', /brought back.*One PDF is not in this file: open the PDF again inside its notebook/.test(said), said);
    await p.context().close(); await q.context().close();
  }
  check('no errors', !errs.length, errs.join(' | '));
  await b.close();
  finish();
})();
