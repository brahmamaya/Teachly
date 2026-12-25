// What Undo brings back is saved like anything else: rubbed out or deleted, saved in that state, then undone, it is there
// again when the notebook is opened the next time (until 24 December 2026 it came back on the screen only: the page was
// taken for the one already on the device). The same for pictures and PDFs, which the tidy at the start must not remove
// while Undo may still need them.
const { chromium } = require('playwright');
const { check, finish } = require('./lib.cjs');
const URL = process.env.URL || 'http://localhost:5173/';
(async () => {
  const b = await chromium.launch();
  const errs = [];
  const p = await (await b.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: 'block' })).newPage();
  p.on('pageerror', (e) => errs.push(e.message));
  await p.addInitScript(() => { try { sessionStorage.setItem('teachly.quickStart', '1'); } catch { /* fine */ } }); // (no logo screen: it would cover the board for a moment)
  const open = async () => { await p.waitForFunction(() => window.__teachly && window.teachly?.action); await p.waitForTimeout(600); };
  await p.goto(URL);
  await open();
  const saved = async () => { await p.waitForTimeout(100); await p.evaluate(() => window.__teachly.autosave.saveNow()); await p.waitForFunction(() => window.__teachly.autosave.saveState().status === 'saved' && window.__teachly.autosave.confirmedRev() >= (window.__teachly.store.doc.rev ?? 0)); };
  const look = () => p.evaluate(() => { const { store } = window.__teachly; return JSON.stringify(store.doc.pages.map((x) => [x.id, x.bg, x.els.map((e) => e.id)])); });
  const line = async (y) => { await p.evaluate(() => window.__teachly.store.setTool({ tool: 'pen', penStyle: 'pen' })); await p.mouse.move(400, y); await p.mouse.down(); await p.mouse.move(640, y + 20, { steps: 6 }); await p.mouse.up(); };
  const store = (fn, a) => p.evaluate(([f, a]) => window.__teachly.store[f](...(a ?? [])), [fn, a]);
  /** Do something, save, undo it, save, open the app again: all must be as it was before. */
  const undone = async (name, change, undos = 1) => {
    const was = await look();
    await change();
    const meanwhile = await look();
    await saved();
    for (let i = 0; i < undos; i++) await store('undo');
    const now = await look();
    await saved();
    await p.reload();
    await open();
    const then = await look();
    const n = (l) => JSON.parse(l).map((x) => x[2].length).join();
    check(name, meanwhile !== was && now === was && then === was, `things on the pages: ${n(was)} → ${n(meanwhile)} → undo ${n(now)} → opened again ${n(then)}`);
  };
  const mk = (t) => p.evaluate(async (t) => { const { store, library: L } = window.__teachly; store.loadDoc(await L.saveNotebook(L.blankNotebook(t, '#000000'))); }, t);

  await mk('Kinematics');
  for (const y of [200, 260, 320]) await line(y);
  await saved();
  await undone('a whole page rubbed out, then Undo: it is there the next time', () => store('setEls', [[]]));
  await undone('one more line, then Undo: the line stays away', () => line(400));
  await undone('three things done, then three times Undo', async () => { await line(380); await saved(); await store('updatePage', [{ bg: '#ffffff' }]); await saved(); await line(440); }, 3);
  await store('addPage');
  await line(300); await line(340);
  await saved();
  await undone('a page deleted, then Undo: the page is there the next time', () => store('deletePage'));
  await undone('pages put in another order, then Undo', () => store('movePage', [0, 1]));
  // undo, then redo: the redone state is what counts
  await store('goTo', [1]);
  await line(420); await saved();
  const with3 = await look();
  await store('undo'); await saved(); await store('redo'); await saved();
  await p.reload(); await open();
  check('Undo and then Redo: the redone line is there the next time', (await look()) === with3);
  // rubbed out by hand with the eraser
  await store('goTo', [0]);
  await undone('rubbed out with the eraser, then Undo', async () => { await p.evaluate(() => window.__teachly.store.setTool({ tool: 'eraser', eraserMode: 'object' })); await p.mouse.move(380, 190); await p.mouse.down(); await p.mouse.move(660, 350, { steps: 20 }); await p.mouse.up(); });

  // a picture and a PDF that have been in the notebook for days, deleted just before the tidy at the start, then Undo
  const old = await p.evaluate(async () => {
    const { store } = window.__teachly;
    const db = await new Promise((ok) => { const r = indexedDB.open('teachly'); r.onsuccess = () => ok(r.result); });
    const t = (Date.now() - 5 * 86400000).toString(36), pic = `asset:${t}:abc123`, src = `src:${t}:abc123`;
    const c = document.createElement('canvas'); c.width = c.height = 40; c.getContext('2d').fillRect(5, 5, 20, 20);
    const blob = await (async () => { const bin = atob(c.toDataURL().split(',')[1]); return new Blob([Uint8Array.from(bin, (x) => x.charCodeAt(0))], { type: 'image/png' }); })();
    await new Promise((ok) => { const tx = db.transaction('docs', 'readwrite'), os = tx.objectStore('docs'); os.put(blob, pic); os.put(blob, src); tx.oncomplete = ok; });
    const box = { x: 200, y: 200, w: 200, h: 200, rot: 0 };
    store.addEls([{ id: 'oldpic', type: 'image', src: pic, ...box }, { id: 'oldpdf', type: 'image', src: `pdfp:${src}:0`, locked: true, pdf: { src, page: 0 }, ...box }]);
    return [pic, src];
  });
  await saved();
  await p.reload(); await open();
  await p.evaluate(() => { const { store } = window.__teachly; store.replaceEls(new Set(['oldpic', 'oldpdf']), []); });
  await saved();
  await p.waitForTimeout(9500); // (the tidy runs 8 s after the start)
  await store('undo');
  await saved();
  const kept = () => p.evaluate((ks) => new Promise((ok) => { const r = indexedDB.open('teachly'); r.onsuccess = () => { const q = r.result.transaction('docs').objectStore('docs').getAllKeys(); q.onsuccess = () => ok(ks.map((k) => q.result.includes(k))); }; }), old);
  const there = await kept();
  check('a picture and a PDF deleted just after the start, then Undo: both are still on the device', there.every(Boolean), String(there));
  // deleted for good: the tidy at the next start takes them
  await p.evaluate(() => { const { store } = window.__teachly; store.replaceEls(new Set(['oldpic', 'oldpdf']), []); });
  await saved();
  await p.reload(); await open();
  await p.waitForTimeout(9500);
  const gone = await kept();
  check('left deleted: the next start removes them from the device', !gone.some(Boolean), String(gone));
  check('no page errors', !errs.length, errs.join(' | '));
  await b.close();
  finish();
})();
