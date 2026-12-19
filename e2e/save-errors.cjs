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
  check('no page errors', errs.length === 0, errs.join('|'));
  await b.close();
  finish();
})();
