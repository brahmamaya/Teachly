// What a power cut leaves behind (a classroom board switched off at the wall), for real: the browser's own files on the
// disk are damaged the way a power cut damages them, then the app is opened again. (Owner's boards, 19 to 30 December:
// "Not saved", and "light kat gaya, jitne notebooks the sab delete ho gaye".)
//  1. the one list of all notebooks (kept like that until 30 December) cannot be read any more: nothing could be saved, and
//     My notebooks was empty. Now every notebook is back and saving works.
//  2. the file of a page is gone: the notebook opens with all its other pages.
//  3. half a record is left at the end of the browser's journal: the browser deleted every notebook at the second start.
//  4. what is written now is never in a file of its own, and a save on a full page writes only its last lines.
//  5. what 3. needs is written only at a start that did not follow a proper end.
const { chromium } = require('playwright');
const fs = require('fs'), os = require('os'), path = require('path');
const { check, finish } = require('./lib.cjs');
const URL = process.env.URL || 'http://localhost:5173/';
const LESSONS = 8;
const errs = [];
const walk = (d) => (fs.existsSync(d) ? fs.readdirSync(d, { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? walk(path.join(d, f.name)) : [path.join(d, f.name)])) : []);
/** The browser's files of this address: records with a file of their own (oldest first; not the two tiny photos), and the journal. */
const files = (prof) => {
  const all = walk(path.join(prof, 'Default', 'IndexedDB'));
  return { own: all.filter((f) => /\.blob\//.test(f) && fs.statSync(f).size > 1000).sort((a, b) => parseInt(path.basename(a), 16) - parseInt(path.basename(b), 16)), journal: all.filter((f) => /leveldb\/\d+\.log$/.test(f)) };
};
async function start(prof, notes = false) {
  const ctx = await chromium.launchPersistentContext(prof, { viewport: { width: 1280, height: 800 }, serviceWorkers: 'block' });
  const page = ctx.pages()[0];
  page.on('pageerror', (e) => !/reading 'update'/.test(e.message) && errs.push(e.message)); // (there is no service worker in this test)
  // (counts what is written only to make the browser begin a new journal)
  await page.addInitScript(() => { window.__fill = 0; const put = IDBObjectStore.prototype.put; IDBObjectStore.prototype.put = function (v, k) { if (String(k).startsWith('fill:')) window.__fill++; return put.call(this, v, k); }; });
  await page.addInitScript(PHOTOS);
  await page.goto(URL);
  await page.waitForFunction(() => window.__teachly && !document.querySelector('.starting'), null, { timeout: 20000 });
  const note = notes ? await page.waitForSelector('.toast', { timeout: 6000 }).then((t) => t.textContent(), () => '') : '';
  await page.waitForTimeout(1500);
  return { ctx, page, note };
}
/** A device as a version before 30 December left it: every notebook has a full page (a file of its own) and a small one. `refs`: with its record of the pictures in use. */
async function device(refs = true) {
  const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'power-cut-'));
  const ctx = await chromium.launchPersistentContext(prof, { serviceWorkers: 'block' });
  const page = ctx.pages()[0];
  await page.route('**/empty.html', (r) => r.fulfill({ contentType: 'text/html', body: '<!doctype html>' }));
  await page.goto(`${URL}empty.html`);
  await page.evaluate(async ([n, refs]) => {
    const d = await new Promise((ok) => { const r = indexedDB.open('teachly', 1); r.onupgradeneeded = () => r.result.createObjectStore('docs'); r.onsuccess = () => ok(r.result); });
    const put = (v, k) => new Promise((ok, no) => { const t = d.transaction('docs', 'readwrite', { durability: 'strict' }); t.objectStore('docs').put(v, k); t.oncomplete = ok; t.onabort = () => no(t.error); });
    const line = (id, pts) => ({ id, type: 'path', pts: Array.from({ length: pts * 3 }, (_, i) => (i % 3 === 2 ? 0.5 : 100 + Math.random() * 600)), style: 'pen', color: '#ffffff', size: 4, opacity: 1 });
    const t0 = Date.now() - 30 * 86400000, meta = [];
    // two photos: one is on the small page of Lesson 2, the other on no page any more
    const [photo, stray] = ['a1', 'b2'].map((x) => `asset:${t0.toString(36)}:${x}`);
    for (const k of [photo, stray]) await put(new Blob([new Uint8Array([137, 80, 78, 71])], { type: 'image/png' }), k);
    for (let i = 1; i <= n; i++) {
      const id = (t0 + i * 1000).toString(36) + 'nb' + i, pages = ['a', 'b'].map((x) => (t0 + i * 1000 + 500).toString(36) + x + i);
      const page = (k, els) => put({ id: pages[k], bg: '#000000', pattern: 'none', els }, `pg:${id}:${pages[k]}`);
      await page(0, Array.from({ length: 60 }, (_, k) => line(`l${i}-${k}`, 150)));
      await page(1, [line(`s${i}-1`, 5), i === 2 ? { id: 'photo', type: 'image', src: photo, x: 300, y: 300, w: 200, h: 200, rot: 0 } : line(`s${i}-2`, 5)]);
      if (i === 2 && refs) await put({ [photo]: [id] }, 'srcrefs');
      await put({ version: 1, id, title: `Lesson ${i}`, schema: 2, rev: 5, pages: [], pageKeys: pages.map((p) => `pg:${id}:${p}`) }, `nb:${id}`);
      await put(5, `rv:${id}`);
      const pic = Array.from({ length: 12000 }, () => 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'[Math.floor(Math.random() * 64)]).join('');
      meta.push({ id, title: `Lesson ${i}`, updated: t0 + i * 1000, pages: 2, thumb: `data:image/jpeg;base64,${pic}`, folder: i === 2 ? 'f1' : '' });
    }
    await put([{ id: 'f1', name: 'Class 11', created: 1 }], 'folders');
    await put(meta, 'library'); // (last: its file has the highest number)
    localStorage.setItem('teachly.settings', JSON.stringify({ welcomeDone: true, newsSeen: '2099-01-01' }));
  }, [LESSONS, refs]);
  await ctx.close();
  return prof;
}
const line = async (page, y) => { await page.evaluate(() => window.__teachly.store.setTool({ tool: 'pen' })); await page.mouse.move(420, y); await page.mouse.down(); await page.mouse.move(700, y + 20, { steps: 8 }); await page.mouse.up(); };
const saved = (page) => page.waitForFunction(() => { const { autosave: a, store: s } = window.__teachly; return a.saveState().status === 'saved' && a.confirmedRev() >= (s.doc.rev ?? 0); }, null, { timeout: 9000 }).then(() => true, () => false);
/** What the teacher sees: the notebooks, and how many lines each page of a notebook has. */
const list = (page) => page.evaluate(async () => (await window.__teachly.library.listNotebooks()).map((m) => m.title).sort());
const lines = (page, title) => page.evaluate(async (t) => { const { library: L } = window.__teachly, m = (await L.listNotebooks()).find((x) => x.title === t); return m ? ((await L.loadNotebook(m.id))?.pages.map((p) => p.els.length).join('+') ?? 'does not open') : 'not in the list'; }, title);
const open = (page, title) => page.evaluate(async (t) => { const { library: L, store } = window.__teachly; store.loadDoc(await L.loadNotebook((await L.listNotebooks()).find((x) => x.title === t).id)); }, title);
/** The photos on the device, once the tidy (8 s after the start) is over: at the latest 14 s after the start, or as soon as it is `hoped`. */
const photos = async (page, hoped) => { for (;;) { const [k, t] = await page.evaluate(async () => [await window.__photos(), performance.now()]); if (k === hoped || t > 14000) return k; await page.waitForTimeout(500); } };
const PHOTOS = () => { window.__photos = () => new Promise((ok) => { const r = indexedDB.open('teachly'); r.onsuccess = () => { const g = r.result.transaction('docs').objectStore('docs').getAllKeys(IDBKeyRange.bound('asset:', 'asset;')); g.onsuccess = () => ok(g.result.map((k) => k.split(':')[2]).join()); }; }); };
const every = Array.from({ length: LESSONS }, (_, i) => `Lesson ${i + 1}`).sort().join();

async function brokenList() {
  const prof = await device(), { own } = files(prof);
  check('(the list and the full pages are files of their own on this device)', own.length === LESSONS + 1, `${own.length} files`);
  fs.writeFileSync(own.at(-1), '');
  let { ctx, page, note } = await start(prof, true);
  check('the list cannot be read: every notebook is back', (await list(page)).join() === every, (await list(page)).join());
  check('and the teacher is told', /8 notebooks were missing .* are back/.test(note), note);
  await line(page, 300);
  const title = await page.evaluate(() => window.__teachly.store.doc.title);
  check('a new line is saved', await saved(page), await page.evaluate(() => document.querySelector('.save-pill')?.textContent ?? ''));
  const was = await lines(page, title);
  await page.evaluate(() => window.teachly.library.show());
  const drawn = await page.waitForFunction((n) => document.querySelectorAll('.nb-card[data-id] .nb-cover img').length >= n, LESSONS, { timeout: 15000 }).then(() => true, () => false);
  check('their covers are drawn again', drawn);
  const left = await photos(page, 'a1');
  check('the photo on a page stays on the device, the one on no page is tidied away', left === 'a1', left);
  await ctx.close();
  ({ ctx, page } = await start(prof));
  check('all of it is there at the next start', (await list(page)).join() === every && (await lines(page, title)) === was && was !== '60+2', `${title}: ${was}`);
  await ctx.close();
  return prof;
}
async function brokenPage() {
  const prof = await device(false);
  fs.writeFileSync(files(prof).own[2], ''); // the full page of Lesson 3
  let { ctx, page } = await start(prof);
  check('the file of a page is gone: its notebook opens with the other pages, and nothing else is hurt', (await lines(page, 'Lesson 3')) === '0+2' && (await lines(page, 'Lesson 4')) === '60+2' && (await list(page)).join() === every);
  await open(page, 'Lesson 3');
  const note = await page.waitForSelector('.toast', { timeout: 3000 }).then((t) => t.textContent(), () => '');
  check('the teacher is told which page', /^Page 1 could not be read/.test(note), note);
  const key = await page.evaluate(() => `pg:${window.__teachly.store.doc.id}:${window.__teachly.store.doc.pages[0].id}`);
  const reads = () => page.evaluate((k) => new Promise((ok) => { const r = indexedDB.open('teachly'); r.onsuccess = () => { const g = r.result.transaction('docs').objectStore('docs').get(k); g.onsuccess = () => ok(g.result?.els.length ?? 'gone'); g.onerror = () => ok('broken'); }; }), key);
  await page.evaluate(() => window.__teachly.store.goTo(1));
  await line(page, 300);
  check('writing on another page is saved, and what is left of the lost page is not touched', (await saved(page)) && (await reads()) === 'broken', String(await reads()));
  await page.evaluate(() => window.__teachly.store.goTo(0));
  await line(page, 340);
  check('the page can be written on again', (await saved(page)) && (await reads()) === 1, String(await reads()));
  await ctx.close();
  ({ ctx, page } = await start(prof));
  check('and is there at the next start', (await lines(page, 'Lesson 3')) === '1+3', await lines(page, 'Lesson 3'));
  const left = await photos(page);
  check('as long as it is not certain which photos are in use, none is removed', left === 'a1,b2', left);
  await ctx.close();
  return prof;
}
async function brokenJournal() {
  const prof = await device();
  for (const f of files(prof).journal) fs.truncateSync(f, fs.statSync(f).size - 40);
  const seen = [];
  for (let i = 0; i < 3; i++) {
    const { ctx, page } = await start(prof);
    seen.push((await list(page)).length);
    await line(page, 300 + i * 40);
    await saved(page);
    await page.waitForTimeout(1500);
    await ctx.close();
  }
  check('half a record at the end of the journal: every notebook is there at all the next starts', seen.every((n) => n === LESSONS), seen.join(', '));
  return prof;
}
/** What is written for a new journal costs an ordinary start nothing: only the start after a cut does it. */
async function ordinary() {
  const prof = await device(), done = [], left = [];
  /** The app is put away / comes back, as when the Home button of the board is pressed. */
  const away = (page, hidden) => page.evaluate((h) => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (h ? 'hidden' : 'visible') }); document.dispatchEvent(new Event('visibilitychange')); }, hidden);
  const mark = (page) => page.evaluate(() => new Promise((ok) => { const r = indexedDB.open('teachly'); r.onsuccess = () => { const g = r.result.transaction('docs').objectStore('docs').getAllKeys(IDBKeyRange.bound('a', 'g')); g.onsuccess = () => ok(g.result.filter((k) => /^(clean|fill)/.test(k)).join()); }; }));
  for (const end of ['put away', 'put away while writing', 'put away, then on again', 'put away']) {
    const { ctx, page } = await start(prof);
    done.push(await page.evaluate(() => window.__fill));
    await line(page, 300 + done.length * 40);
    if (end === 'put away') await saved(page);
    await away(page, true);
    await page.waitForTimeout(700);
    if (end.endsWith('on again')) await away(page, false);
    await page.waitForTimeout(400);
    left.push(await mark(page));
    await ctx.close();
  }
  check('put away in order (also in the middle of writing): nothing extra is written at the next start', done[1] === 0 && done[2] === 0, done.join(', '));
  check('not put away (or a cut): the browser is made to begin a new journal, once', done[0] === 110 && done[3] === 110, `${done.join(', ')} · left on the device: ${left.map((x) => x || 'nothing').join(', ')}`);
  return prof;
}
async function noFiles() {
  const prof = await device();
  let { ctx, page } = await start(prof);
  await open(page, 'Lesson 5');
  const folder = await page.evaluate(async () => (await window.__teachly.library.listNotebooks()).find((m) => m.title === 'Lesson 2').folder);
  check('the list of before is taken over as it was (folders too)', folder === 'f1' && (await list(page)).join() === every, folder);
  await line(page, 300);
  await saved(page);
  await page.evaluate(() => { window.__puts = []; const put = IDBObjectStore.prototype.put; IDBObjectStore.prototype.put = function (v, k) { window.__puts.push([String(k), v?.els?.length ?? v?.length ?? 0]); return put.call(this, v, k); }; });
  await line(page, 340);
  await saved(page);
  const puts = await page.evaluate(() => window.__puts);
  check('the next line on a full page is one small write (the lines before it are not written again)', puts.length > 0 && !puts.some(([k]) => k.includes('\u0001')) && puts.some(([k, n]) => k.startsWith('pg:') && n < 40), JSON.stringify(puts.map(([k, n]) => [k.slice(0, 3), n])));
  // rub out a line in the middle, move one to the front: still the same page after a restart
  const ids = await page.evaluate(() => { const { store } = window.__teachly, els = store.page.els.filter((_, i) => i !== 30); els.unshift(els.splice(44, 1)[0]); store.setEls(els); return els.map((e) => e.id).join(); });
  await saved(page);
  await ctx.close();
  check('its file is gone, and no new one was made', files(prof).own.length === LESSONS - 1, `${files(prof).own.length} files`);
  ({ ctx, page } = await start(prof));
  check('the page is the same after a restart', (await page.evaluate(() => window.__teachly.store.page.els.map((e) => e.id).join())) === ids && (await page.evaluate(() => window.__teachly.store.doc.title)) === 'Lesson 5');
  // back (Undo) to a state whose parts are gone from the device: they are written again
  const back = await page.evaluate(async () => {
    const { store, autosave, library } = window.__teachly, all = store.page.els;
    store.setEls(all.slice(0, 3)); await autosave.saveNow();
    store.undo(); await autosave.saveNow();
    return [all.length, (await library.loadNotebook(store.doc.id)).pages[0].els.length];
  });
  check('a page rubbed out, saved, and brought back with Undo is whole on the device', back[0] === back[1] && back[0] > 50, back.join());
  await ctx.close();
  return prof;
}
(async () => {
  for (const prof of await Promise.all([brokenList(), brokenPage(), brokenJournal(), noFiles(), ordinary()])) fs.rmSync(prof, { recursive: true, force: true });
  check('no page errors', errs.length === 0, [...new Set(errs)].join(' | '));
  finish();
})();
