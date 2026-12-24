// Going to another notebook never loses writing and never puts a file's pages in the wrong notebook:
//  a wrong tab tapped and straight back while the last lines are still being saved; a save that fails; typed text; a long
//  PDF, a Word file or pictures still opening when another notebook is tapped; a .teachly file; a notebook deleted and
//  brought back; a notebook handed from one side of a split screen to the other.
const { chromium } = require('playwright');
const { check, finish } = require('./lib.cjs');
const URL = process.env.URL || 'http://localhost:5173/';
const obj = (n, body) => `${n} 0 obj\n${body}\nendobj\n`;
const pdf = (n) => Buffer.from(`%PDF-1.4\n${obj(1, '<< /Type /Catalog /Pages 2 0 R >>')}${obj(2, `<< /Type /Pages /Kids [${Array.from({ length: n }, (_, i) => `${3 + i} 0 R`).join(' ')}] /Count ${n} >>`)}${Array.from({ length: n }, (_, i) => obj(3 + i, '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 400 300] >>')).join('')}trailer\n<< /Root 1 0 R /Size ${3 + n} >>\n%%EOF\n`);

(async () => {
  const b = await chromium.launch();
  const errs = [];
  const device = async () => {
    const p = await (await b.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: 'block', acceptDownloads: true })).newPage();
    p.on('pageerror', (e) => errs.push(e.message));
    await p.goto(URL);
    await p.waitForFunction(() => window.__teachly && window.teachly?.action);
    await p.waitForTimeout(1200);
    // "Second" and "First" are on the device and in the tabs; "First" is open
    p.ids = await p.evaluate(async () => { const { library: L, store } = window.__teachly; const mk = async (t) => (await L.saveNotebook(L.blankNotebook(t, '#000000'))).id; const B = await mk('Second'), A = await mk('First'); store.loadDoc(await L.loadNotebook(B)); store.loadDoc(await L.loadNotebook(A)); await new Promise((r) => setTimeout(r, 400)); return { A, B }; });
    return p;
  };
  const stroke = async (p, y) => { await p.mouse.move(400, y); await p.mouse.down(); await p.mouse.move(600, y + 20, { steps: 6 }); await p.mouse.up(); };
  const tab = (p, id) => p.evaluate((x) => document.querySelector(`.nbt[data-id="${x}"] [data-tab=go]`).click(), id);
  const at = (p, id) => p.waitForFunction((x) => window.__teachly.store.doc.id === x, id, { timeout: 15000 });
  const els = (p) => p.evaluate(() => window.__teachly.store.page.els.length);
  const saved = (p) => p.waitForFunction(() => window.__teachly.autosave.saveState().status === 'saved' && window.__teachly.autosave.confirmedRev() >= (window.__teachly.store.doc.rev ?? 0) && !window.__teachly.library.unsaved?.size, null, { timeout: 20000 });
  /** What a notebook holds on the device itself, read past the app: how many things on each page. */
  const onDevice = (p, id) => p.evaluate((x) => new Promise((ok) => { const r = indexedDB.open('teachly'); r.onsuccess = () => { const s = r.result.transaction('docs').objectStore('docs'); const g = s.get(`nb:${x}`); g.onsuccess = () => { const k = g.result?.pageKeys ?? []; if (!k.length) return ok(null); const out = []; k.forEach((key, i) => { const q = s.get(key); q.onsuccess = () => { out[i] = q.result?.els.length; if (out.filter((v) => v !== undefined).length === k.length) ok(out); }; }); }; }; }), id);
  const byTitle = (p) => p.evaluate(async () => Object.fromEntries((await window.__teachly.library.listNotebooks()).map((m) => [m.title, m.pages])));
  /** Wait until the notebooks list is as wanted (waitForFunction takes an async check for done at once). */
  const until = async (p, ok, ms = 30000) => { for (const end = Date.now() + ms; Date.now() < end; await p.waitForTimeout(150)) if (ok(await byTitle(p))) return; };
  const give = async (p, act, files) => { const [ch] = await Promise.all([p.waitForEvent('filechooser'), act()]); await ch.setFiles(files); };
  /** A small photo of its own (stored apart from the notebook before the notebook itself is written). */
  const photo = (p, id, n) => p.evaluate(([id, n]) => { const c = document.createElement('canvas'); c.width = c.height = 60; const x = c.getContext('2d'); x.fillStyle = `hsl(${n * 90} 80% 50%)`; x.fillRect(5, 5, 40, 20); window.__teachly.store.addEls([{ id, type: 'image', src: c.toDataURL('image/png'), x: 40 + n * 90, y: 40, w: 60, h: 60, rot: 0 }]); }, [id, n]);

  // ---- 1. a wrong tab, and straight back, while the save is still being written ------------------------------------
  {
    const p = await device(); const { A, B } = p.ids;
    // a photo takes a moment to store before the notebook itself is written (a slow board): until then the device still gives the older state
    await p.evaluate(() => { const real = crypto.subtle.digest.bind(crypto.subtle); crypto.subtle.digest = async (...a) => { await new Promise((r) => setTimeout(r, 1200)); return real(...a); }; });
    await stroke(p, 250);
    await photo(p, 'photo1', 1);
    await stroke(p, 330);
    const had = await els(p);
    await tab(p, B); await at(p, B); await tab(p, A); await at(p, A);
    check('a wrong tab and straight back: everything is still there', (await els(p)) === had, `${await els(p)} of ${had}`);
    await stroke(p, 410);
    await saved(p);
    check('and it all reaches the device, with what was written after', String(await onDevice(p, A)) === String(had + 1), String(await onDevice(p, A)));
    // left while a save of the state before is running
    await photo(p, 'photo2', 2);
    await p.evaluate(() => { void window.__teachly.autosave.saveNow(); }); await p.waitForTimeout(60);
    await stroke(p, 490);
    const now = await els(p);
    await tab(p, B); await at(p, B); await saved(p);
    check('written while the save before was running, then left: it is saved too', String(await onDevice(p, A)) === String(now), `${await onDevice(p, A)} of ${now}`);
    await p.context().close();
  }

  // ---- 2. the device cannot save: another notebook is opened, nothing is given up -----------------------------------
  {
    const p = await device(); const { A, B } = p.ids;
    await p.evaluate(() => { const real = IDBObjectStore.prototype.put; window.__full = true; IDBObjectStore.prototype.put = function (...a) { if (window.__full) throw new DOMException('full', 'QuotaExceededError'); return real.apply(this, a); }; });
    await stroke(p, 300); await stroke(p, 360);
    await p.waitForSelector('.save-pill[data-state=error]', { timeout: 15000 });
    await tab(p, B); await at(p, B); await p.waitForTimeout(2500);
    check('a save failed and another notebook was opened: it still says Not saved', await p.evaluate(() => document.querySelector('.save-pill').dataset.state === 'error' && !document.querySelector('.save-pill').hidden));
    const [d] = await Promise.all([p.waitForEvent('download'), p.click('[data-sv=backup]')]);
    const copy = JSON.parse(require('fs').readFileSync(await d.path(), 'utf8'));
    check('"Save a copy" gives the notebook that could not be saved', copy.title === 'First' && copy.pages[0].els.length === 2, `${copy.title} ${copy.pages[0].els.length}`);
    await tab(p, A); await at(p, A);
    check('going back shows all of it', (await els(p)) === 2, String(await els(p)));
    await tab(p, B); await at(p, B);
    await p.evaluate(() => { window.__full = false; });
    await p.evaluate(() => document.querySelector('[data-sv=retry]')?.click()); await saved(p); // (it may already have tried again by itself)
    check('as soon as there is room it is written', String(await onDevice(p, A)) === '2', String(await onDevice(p, A)));
    await p.context().close();
  }

  // one notebook that can never be written does not hold up the others, and does not slow down writing in them
  {
    const p = await device(); const { A, B } = p.ids;
    await p.evaluate(() => { const { store } = window.__teachly; store.addEls([{ id: 'bad', type: 'path', pts: [200, 200, 0.5, 400, 260, 0.5], color: '#ffffff', size: 4, oops: () => 1 }]); });
    await p.waitForSelector('.save-pill[data-state=error]', { timeout: 15000 });
    await tab(p, B); await at(p, B);
    await p.evaluate(() => { const real = IDBObjectStore.prototype.put; window.__tries = 0; IDBObjectStore.prototype.put = function (v, k) { if (JSON.stringify(v ?? '').includes('"bad"')) window.__tries++; return real.call(this, v, k); }; });
    for (let i = 0; i < 6; i++) { await stroke(p, 250 + i * 60); await p.waitForTimeout(1000); }
    await p.waitForTimeout(1500);
    const kept = String(await onDevice(p, B)), tries = await p.evaluate(() => window.__tries);
    check('one that cannot be written does not hold up the others', kept === '6', `${kept} of 6 on the device`);
    check('it is not tried again at every stroke', tries >= 1 && tries <= 4, `${tries} times in 8 s`);
    check('and the note stays', await p.evaluate(() => document.querySelector('.save-pill').dataset.state === 'error' && window.__teachly.autosave.notSaved().map((d) => d.title).join() === 'First'));
    await p.context().close();
  }

  // ---- 3. text being typed when another notebook is opened ---------------------------------------------------------
  {
    const p = await device(); const { A, B } = p.ids;
    await p.click('[data-tool=text]'); await p.mouse.click(400, 300); await p.keyboard.type('Snell');
    await tab(p, B); await at(p, B); await saved(p);
    const t = await p.evaluate(async (x) => (await window.__teachly.library.loadNotebook(x)).pages[0].els.map((e) => e.text).join(), A);
    check('text being typed is kept in its own notebook', t === 'Snell' && (await els(p)) === 0, `${t} / ${await els(p)}`);
    await p.context().close();
  }

  // ---- 4. a file still opening when another notebook is tapped ------------------------------------------------------
  {
    const p = await device(); const { A, B } = p.ids;
    await stroke(p, 300);
    await give(p, () => p.evaluate(() => window.teachly.action('open')), { name: 'Long book.pdf', mimeType: 'application/pdf', buffer: pdf(900) });
    await p.waitForSelector('.progress-toast', { timeout: 8000 });
    await tab(p, A); await at(p, A);
    const early = await p.evaluate(() => !!document.querySelector('.progress-toast:not(.leaving)'));
    await stroke(p, 380);
    await p.waitForFunction(() => /is ready/.test(document.querySelector('.toast')?.textContent ?? ''), null, { timeout: 30000 }).catch(() => {});
    await saved(p);
    const n = await byTitle(p);
    check('a long PDF: its pages go to its own notebook, not the one opened meanwhile', early && n['Long book'] === 900 && n.First === 1, JSON.stringify({ early, ...n }));
    check('the lesson on the screen goes on untouched', (await p.evaluate(() => window.__teachly.store.doc.title)) === 'First' && (await els(p)) === 2);
    const id = await p.evaluate(async () => (await window.__teachly.library.listNotebooks()).find((m) => m.title === 'Long book').id);
    await tab(p, id); await at(p, id);
    check('its tab opens it with the PDF pages', (await p.evaluate(() => { const { store } = window.__teachly; return store.doc.pages.length === 900 && store.doc.pages.every((x) => x.els[0]?.pdf) && Math.abs(store.doc.shape - 0.75) < 0.01; })));
    // added to a notebook at a chosen place (after page 1 of 1), then left
    await tab(p, B); await at(p, B); await stroke(p, 300); await saved(p);
    await give(p, () => p.evaluate(() => window.teachly.action('pdf')), { name: 'Extra.pdf', mimeType: 'application/pdf', buffer: pdf(600) });
    await p.click('.dl-box [data-d=go]', { timeout: 8000 });
    await p.waitForSelector('.progress-toast:not(.leaving)', { timeout: 8000 }); await tab(p, A); await at(p, A);
    await until(p, (m) => m.Second === 601);
    const m = await byTitle(p);
    check('a PDF added to a notebook that was left goes there too', m.Second === 601 && m.First === 1, JSON.stringify(m));
    await p.context().close();
  }

  // a Word file still opening when another notebook is tapped
  {
    const p = await device(); const { A } = p.ids;
    await stroke(p, 300); await saved(p);
    const JSZip = require('../node_modules/jszip'), zip = new JSZip();
    zip.file('word/document.xml', `<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${Array.from({ length: 160 }, (_, i) => `<w:p><w:r><w:t>Line ${i + 1}: practice text long enough to fill more than one page of the document.</w:t></w:r></w:p>`).join('')}</w:body></w:document>`);
    await give(p, () => p.evaluate(() => window.teachly.action('open')), { name: 'Notes.docx', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', buffer: await zip.generateAsync({ type: 'nodebuffer' }) });
    await p.waitForSelector('.progress-toast', { timeout: 8000 }); await tab(p, A); await at(p, A);
    await until(p, (m) => m.Notes > 1);
    const m = await byTitle(p);
    check('a Word file: the same', m.Notes > 2 && m.First === 1 && (await els(p)) === 1, JSON.stringify(m));
    await p.context().close();
  }

  // ---- 5. pictures imported one after another while the teacher opens another notebook -------------------------------
  {
    const p = await device(); const { A } = p.ids;
    await stroke(p, 300); await stroke(p, 360); await saved(p);
    const jpg = Buffer.from(await p.evaluate(() => { const c = document.createElement('canvas'); c.width = 5000; c.height = 3800; const x = c.getContext('2d'); for (let i = 0; i < 6000; i++) { x.fillStyle = `hsl(${i % 360} 80% 50%)`; x.fillRect((i * 97) % 5000, (i * 61) % 3800, 90, 70); } return c.toDataURL('image/jpeg', 0.95).split(',')[1]; }), 'base64');
    await p.evaluate(() => window.teachly.library.show()); await p.waitForTimeout(700); await p.click('[data-lib=add]'); await p.waitForTimeout(350);
    await give(p, () => p.click('[data-lib=import]'), [1, 2, 3, 4].map((i) => ({ name: `Photo ${i}.jpg`, mimeType: 'image/jpeg', buffer: jpg })));
    await p.waitForFunction(() => window.__teachly.store.doc.title === 'Photo 1', null, { timeout: 10000 });
    await p.evaluate(async (x) => { const { store, library: L } = window.__teachly; store.loadDoc(await L.loadNotebook(x)); }, A); // (its card tapped while they are still coming in)
    await until(p, (m) => m['Photo 4']); await p.waitForTimeout(1500); await saved(p);
    const got = await p.evaluate(async () => { const { library: L, store } = window.__teachly; const out = {}; for (const m of await L.listNotebooks()) out[m.title] = (await L.loadNotebook(m.id)).pages.map((x) => x.els.map((e) => e.type[0]).join('')).join('/'); return { open: store.doc.title, ...out }; });
    check('pictures: each in its own notebook, the opened one is not touched and stays on the screen', got.open === 'First' && got.First === 'pp' && [1, 2, 3, 4].every((i) => got[`Photo ${i}`] === 'i'), JSON.stringify(got));
    await p.context().close();
  }

  // ---- 6. a .teachly file is in My notebooks at once -----------------------------------------------------------------
  {
    const p = await device(); const { A } = p.ids;
    const one = JSON.stringify({ version: 1, title: 'From a friend', pages: [{ id: 'fp', bg: '#ffffff', pattern: 'none', els: [{ id: 'l1', type: 'path', pts: [200, 200, 0.5, 400, 260, 0.5], color: '#111111', size: 4 }] }] });
    await give(p, () => p.evaluate(() => window.teachly.action('open')), { name: 'From a friend.teachly', mimeType: 'application/octet-stream', buffer: Buffer.from(one) });
    await p.waitForFunction(() => window.__teachly.store.doc.title === 'From a friend', null, { timeout: 8000 });
    const id = await p.evaluate(() => window.__teachly.store.doc.id);
    await tab(p, A); await at(p, A); await saved(p);
    check('a .teachly file only looked at is kept in My notebooks', (await byTitle(p))['From a friend'] === 1, JSON.stringify(await byTitle(p)));
    await tab(p, id); await at(p, id);
    check('and its tab opens it again', (await els(p)) === 1);
    await p.context().close();
  }

  // ---- 7. deleted for good, brought back from a backup in the same sitting, written on again --------------------------
  {
    const p = await device(); const { A, B } = p.ids;
    for (let i = 0; i < 5; i++) await stroke(p, 220 + i * 40);
    await saved(p);
    const file = await p.evaluate(async () => { const { library: L } = window.__teachly; const nbs = []; for (const m of await L.listNotebooks()) nbs.push({ meta: m, doc: await L.loadNotebook(m.id) }); return JSON.stringify({ app: 'physica-notes', kind: 'backup', v: 1, made: Date.now(), folders: [], notebooks: nbs }); });
    await tab(p, B); await at(p, B); await saved(p);
    await p.evaluate(async (x) => { const { library: L } = window.__teachly; await L.trashNotebook(x); await L.deleteNotebook(x); }, A);
    await give(p, () => p.evaluate(() => window.teachly.action('open')), { name: 'x.pnbackup', mimeType: 'application/octet-stream', buffer: Buffer.from(file) });
    await p.waitForFunction(() => /brought back/.test(document.querySelector('.toast')?.textContent ?? ''), null, { timeout: 10000 });
    await p.evaluate(async (x) => { const { store, library: L } = window.__teachly; store.loadDoc(await L.loadNotebook(x)); }, A); await at(p, A);
    await stroke(p, 480); await p.waitForTimeout(400); await saved(p).catch(() => {}); await p.waitForTimeout(1500);
    check('a notebook brought back from a backup is saved again when written on', String(await onDevice(p, A)) === '6', String(await onDevice(p, A)));
    await p.context().close();
  }

  // ---- 8. a notebook left on one side of a split screen and opened on the other at once --------------------------------
  {
    const p = await device(); const { A, B } = p.ids;
    await p.evaluate(() => window.teachly.action('split')); await p.waitForSelector('.split.ready', { timeout: 10000 }); await p.waitForTimeout(700);
    const side = p.frames().find((f) => f.url().includes('pane=b'));
    await p.evaluate(() => { const real = crypto.subtle.digest.bind(crypto.subtle); crypto.subtle.digest = async (...a) => { await new Promise((r) => setTimeout(r, 1200)); return real(...a); }; });
    await photo(p, 'photo3', 3);
    await p.evaluate(async (x) => { const { store, library: L } = window.__teachly; store.loadDoc(await L.loadNotebook(x)); }, B);
    const seen = await side.evaluate(async (x) => { const { store, library: L } = window.__teachly; store.loadDoc(await L.loadNotebook(x)); return store.page.els.length; }, A);
    check('split screen: the other side gets what was just written', seen === 1, String(seen));
    await side.evaluate(() => window.__teachly.store.addEls([{ id: 'more', type: 'path', pts: [200, 200, 0.5, 400, 260, 0.5], color: '#ffffff', size: 4 }]));
    await p.waitForTimeout(2500); await saved(p); await side.evaluate(() => window.__teachly.autosave.saveNow());
    check('and both sides\' writing reaches the device', String(await onDevice(p, A)) === '2', String(await onDevice(p, A)));
    await p.context().close();
  }

  check('no errors', !errs.length, errs.join(' | '));
  await b.close();
  finish();
})().catch((e) => { console.log(e); process.exit(1); });
