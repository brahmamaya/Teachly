// A record the device can no longer read (a classroom board, 21 Dec: every save failed with "Storage error") must not
// stop the notebook from being saved: the notebook is written, a list that could not be read is left as it was (not
// replaced by a shorter one), and the error, when there is one, names the real cause.
const { chromium } = require('playwright');
const { check, finish } = require('./lib.cjs');
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(process.env.URL || 'http://localhost:5173/');
  await p.waitForTimeout(1800);
  // the device fails to read these records (the request ends in an error instead of a result)
  await p.evaluate(() => {
    window.__bad = new Set();
    const orig = IDBObjectStore.prototype.get;
    IDBObjectStore.prototype.get = function (key) {
      const r = orig.call(this, key);
      if (window.__bad.has(key)) {
        Object.defineProperty(r, 'onsuccess', { set() {}, get() { return null; } });
        r.addEventListener('success', () => r.dispatchEvent(new Event('error', { cancelable: true })));
      }
      return r;
    };
  });
  const before = await p.evaluate(async () => {
    const { store, autosave } = window.__teachly;
    await autosave.saveNow();
    return (await window.__teachly.library.listNotebooks()).length;
  });
  for (const key of ['library', 'srcrefs']) {
    const r = await p.evaluate(async (key) => {
      const { store, autosave, library } = window.__teachly;
      window.__bad = new Set([key, 'rv:' + store.doc.id, 'nb:' + store.doc.id]);
      const page = { ...store.page, els: [...store.page.els, { id: 'x' + Date.now(), type: 'path', pts: [10, 10, 0.5, 90, 40, 0.5], style: 'pen', color: '#ffffff', size: 3, opacity: 1 }] };
      store.commit(store.doc.pages.map((q, i) => (i === store.index ? page : q)), store.index);
      const ok = await autosave.saveNow();
      window.__bad = new Set();
      const back = await library.loadNotebook(store.doc.id);
      return { ok, state: autosave.saveState().status, lines: back?.pages[store.index].els.length, want: page.els.length, list: (await library.listNotebooks()).length };
    }, key);
    check(`saving works while "${key}" cannot be read`, r.ok && r.state === 'saved' && r.lines === r.want, JSON.stringify(r));
    check(`the notebook list is not cut short (${key})`, r.list === before, JSON.stringify([r.list, before]));
  }
  check('no page errors', errs.length === 0, errs.join(' | '));
  await b.close();
  finish();
})();
