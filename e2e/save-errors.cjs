// Saving when the device's storage misbehaves (owner's board photo, 2026-12-19: "Not saved. The notebook could not be
// written to the device."):
//  1. a write too big for the device (many new pages at once) goes through in small parts;
//  2. a failure names its real cause in a short code (and how full the storage is), so a photo tells us why;
//  3. once the cause is gone, Retry saves.
const { chromium } = require('playwright');
const { check, finish } = require('./lib.cjs');
(async () => {
  const b = await chromium.launch();
  const page = await b.newPage({ viewport: { width: 1194, height: 834 } });
  await page.addInitScript(() => Object.defineProperty(navigator, 'hardwareConcurrency', { get: () => 8 }));
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  await page.goto(process.env.URL || 'http://localhost:5173/');
  await page.waitForTimeout(4500);
  // the device refuses a write holding more than 5 pages (like a board whose storage fails on one huge write)
  await page.evaluate(() => {
    const count = new WeakMap();
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (v, k) {
      if (window.__failBig && typeof k === 'string' && k.startsWith('pg:')) {
        const n = (count.get(this.transaction) ?? 0) + 1;
        count.set(this.transaction, n);
        if (n > 5) throw new DOMException('Internal error', 'UnknownError');
      }
      return put.call(this, v, k);
    };
    window.__failBig = true;
  });
  await page.evaluate(() => {
    const s = window.__teachly.store;
    for (let i = 0; i < 12; i++) s.addPage?.();
  });
  const pages = await page.evaluate(() => window.__teachly.store.doc.pages.length);
  const ok1 = await page.evaluate(() => window.__teachly.autosave.saveNow());
  check('12 new pages save in small parts when one big write fails', ok1 === true && pages >= 12, `${ok1} pages ${pages}`);
  // a value that cannot be stored: the pill names it
  await page.evaluate(() => {
    window.__failBig = false;
    const s = window.__teachly.store;
    const i = s.doc.pages.indexOf(s.page);
    s.doc.pages[i] = { ...s.page, els: [...s.page.els, { id: 'bad', type: 'path', pts: [0, 0, 0.5, 10, 10, 0.5], style: 'pen', color: '#fff', size: 3, opacity: 1, oops: () => 1 }] };
    s.doc.rev = (s.doc.rev ?? 0) + 1;
  });
  const ok2 = await page.evaluate(() => window.__teachly.autosave.saveNow());
  await page.waitForTimeout(800);
  const pill = await page.evaluate(() => document.body.innerText.match(/Not saved[^\n]*/)?.[0] ?? '');
  check('a failed save says so', ok2 === false && /Not saved/.test(pill), pill);
  check('…with its real cause as a short code', /code: DataCloneError/.test(pill), pill);
  check('…and how full the storage is', /MB used/.test(pill), pill);
  // the cause is gone: Retry saves
  await page.evaluate(() => {
    const s = window.__teachly.store;
    s.doc.pages = s.doc.pages.map((p) => (p.els.some((e) => e.id === 'bad') ? { ...p, els: p.els.filter((e) => e.id !== 'bad') } : p));
    s.doc.rev = (s.doc.rev ?? 0) + 1;
  });
  const ok3 = await page.evaluate(() => window.__teachly.autosave.saveNow());
  check('after the cause is gone it saves again', ok3 === true);

  // the device refuses everything: My notebooks still opens, a new notebook can still be started, and a tap that cannot
  // be done says why (before, all of these did nothing at all, without a word)
  const p2 = await (await b.newContext({ viewport: { width: 1194, height: 834 }, hasTouch: true })).newPage();
  p2.on('pageerror', (e) => errs.push(e.message));
  await p2.addInitScript(() => {
    try { sessionStorage.setItem('teachly.quickStart', '1'); } catch { /* fine */ }
    const put = IDBObjectStore.prototype.put;
    window.__full = true;
    IDBObjectStore.prototype.put = function (...a) { if (window.__full) throw new DOMException('full', 'QuotaExceededError'); return put.apply(this, a); };
  });
  await p2.goto(process.env.URL || 'http://localhost:5173/');
  await p2.waitForFunction(() => window.__teachly && window.teachly?.action);
  await p2.waitForTimeout(500);
  const line = async (y) => { await p2.evaluate(() => window.__teachly.store.setTool({ tool: 'pen' })); await p2.mouse.move(400, y); await p2.mouse.down(); await p2.mouse.move(600, y + 20, { steps: 5 }); await p2.mouse.up(); };
  await line(300);
  await p2.tap('.nb-corner');
  check('storage full: My notebooks still opens', !!(await p2.waitForSelector('.library', { timeout: 5000 }).catch(() => null)));
  await p2.tap('.lib-new'); await p2.tap('[data-lib=new]');
  await p2.waitForSelector('.dl-go', { timeout: 5000 });
  await p2.tap('.dl-go');
  await p2.waitForTimeout(900);
  const opened = await p2.evaluate(() => ({ title: window.__teachly.store.doc.title, els: window.__teachly.store.page.els.length, lib: !!document.querySelector('.library:not(.closing)') }));
  check('a new notebook can still be started', /^Notebook 1$/.test(opened.title) && opened.els === 0, JSON.stringify(opened));
  await line(340);
  await p2.waitForSelector('.save-pill[data-state=error]', { timeout: 15000 }).catch(() => null);
  check('and the board says that it is not saved', await p2.evaluate(() => document.querySelector('.save-pill')?.dataset.state === 'error'));
  await p2.tap('.nb-corner'); await p2.waitForSelector('.library', { timeout: 5000 });
  await p2.tap('[data-lib=new-folder]');
  await p2.fill('.library .sv-input', 'Class 9'); await p2.keyboard.press('Enter');
  const word = await p2.waitForFunction(() => /device storage is full/.test(document.body.innerText), null, { timeout: 4000 }).then(() => true, () => false);
  check('a folder that cannot be made says why', word);
  await p2.keyboard.press('Escape');
  await p2.evaluate(() => { window.__full = false; });
  const all = await p2.evaluate(() => window.__teachly.autosave.saveNow());
  const titles = await p2.evaluate(async () => (await window.__teachly.library.listNotebooks()).map((m) => m.title));
  check('room again: both notebooks are saved', all === true && titles.length === 2, titles.join(' | '));

  // a save that goes in parts and does not get to its end (then the power goes): the device still holds the state before,
  // whole; not new pages in an old notebook
  const p3 = await (await b.newContext({ viewport: { width: 1194, height: 834 } })).newPage();
  p3.on('pageerror', (e) => errs.push(e.message));
  await p3.addInitScript(() => {
    const count = new WeakMap(), put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (v, k) {
      const n = (count.get(this.transaction) ?? 0) + (String(k).startsWith('pg:') ? 1 : 0);
      count.set(this.transaction, n);
      if (String(k).startsWith('nb:') && (window.__noHead || n > (window.__pages ?? 99))) throw new DOMException('Internal error', 'UnknownError'); // (more pages than that together with the notebook: refused)
      return put.call(this, v, k);
    };
    /** The notebook on the device: things on each page, and how many page records there are. */
    window.__device = () => new Promise((ok) => {
      const r = indexedDB.open('teachly');
      r.onsuccess = () => {
        const s = r.result.transaction('docs').objectStore('docs'), k = s.getAllKeys(), v = s.getAll();
        v.onsuccess = () => {
          const all = new Map(k.result.map((x, i) => [String(x), v.result[i]])), id = window.__teachly.store.doc.id;
          ok([all.get(`nb:${id}`).pageKeys.map((x) => all.get(x)?.els.map((e) => e.id).join('+') ?? 'gone').join(' | '), [...all.keys()].filter((x) => x.startsWith(`pg:${id}:`)).length]);
          r.result.close();
        };
      };
    });
  });
  await p3.goto(process.env.URL || 'http://localhost:5173/');
  await p3.waitForFunction(() => window.__teachly && window.teachly?.action);
  await p3.waitForTimeout(4000);
  const step = (fn) => p3.evaluate(fn).then(() => p3.evaluate(() => window.__teachly.autosave.saveNow()));
  const dev = () => p3.evaluate(() => window.__device());
  await p3.evaluate(() => {
    const { store } = window.__teachly;
    window.__line = (id) => ({ id, type: 'path', pts: [200, 200, 0.5, 400, 260, 0.5], style: 'pen', color: '#ffffff', size: 4, opacity: 1 });
    window.__on = (i, ids) => store.commit(store.doc.pages.map((p, k) => (k === i ? { ...p, els: ids.map(window.__line) } : p)));
  });
  await step(() => { window.__on(0, ['a']); window.__teachly.store.addPage(); window.__on(1, ['b']); });
  const d0 = await dev();
  const ok4 = await step(() => { window.__pages = 1; window.__noHead = true; window.__on(0, ['a', 'c']); window.__on(1, []); window.__teachly.store.addPage(); window.__on(2, ['b']); }); // ("b" is moved to a new page)
  const d1 = await dev();
  check('a save in parts that breaks off leaves the state before, whole', ok4 === false && d0[0] === 'a | b' && d1[0] === 'a | b', `${d0[0]} → ${d1[0]}`);
  const ok5 = await step(() => { window.__noHead = false; });
  const d2 = await dev();
  check('the same save going through in parts: all of the new state, nothing left over', ok5 === true && d2.join() === 'a+c |  | b,3', d2.join());
  const ok6 = await step(() => { window.__pages = 1; window.__on(1, ['d']); });
  const d3 = await dev();
  check('the next change is a small save again', ok6 === true && d3.join() === 'a+c | d | b,3', d3.join());
  // parts written, but not the notebook; then the whole save goes through at once: the parts left beside are cleared
  const ok7 = await step(() => { window.__noHead = true; window.__on(0, ['a', 'e']); window.__on(1, ['d', 'f']); });
  const d4 = await dev();
  const ok8 = await step(() => { window.__noHead = false; window.__pages = 99; });
  const d5 = await dev();
  check('parts of a save that broke off do not stay behind', ok7 === false && d4[0] === 'a+c | d | b' && d4[1] > 3 && ok8 === true && d5.join() === 'a+e | d+f | b,3', `${d4.join()} → ${d5.join()}`);
  await p3.reload();
  await p3.waitForFunction(() => window.__teachly && window.teachly?.action);
  await p3.waitForTimeout(1200);
  const seen = await p3.evaluate(() => window.__teachly.store.doc.pages.map((p) => p.els.map((e) => e.id).join('+')).join(' | '));
  check('and it opens like that', seen === 'a+e | d+f | b', seen);
  check('no page errors', errs.length === 0, errs.join('|'));
  await b.close();
  finish();
})();
