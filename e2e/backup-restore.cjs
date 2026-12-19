// The teacher's work survives an uninstall: Menu > Backup all makes one file with every notebook (pictures inside,
// folders, favourites); after all the app's data is gone (uninstall / a new device), opening that file brings every
// notebook back. A notebook already on the device is left as it is.
const { chromium } = require('playwright');
const { check, finish } = require('./lib.cjs');
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1180, height: 820 } });
  const p = await ctx.newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  const URL = process.env.URL || 'http://localhost:5173/';
  await p.goto(URL);
  await p.waitForTimeout(1800);
  // two notebooks: one with writing on 3 pages and a picture, in a folder and starred; one plain
  const made = await p.evaluate(async (PNG) => {
    const L = await import('/src/io/library.ts');
    const f = await L.createFolder('Physics');
    const ink = (i) => ({ id: 'w' + i, type: 'path', pts: [10, 10, 0.5, 200, 120 + i, 0.5], style: 'pen', color: '#fff', size: 4, opacity: 1 });
    const a = await L.saveNotebook({ version: 1, title: 'Optics class', pages: [0, 1, 2].map((k) => ({ id: 'p' + k, bg: '#000000', pattern: 'none', els: [ink(k), ...(k === 1 ? [{ id: 'im', type: 'image', src: PNG, x: 50, y: 50, w: 100, h: 100, rot: 0 }] : [])] })) }, f.id);
    await L.setFavorite(a.id, true);
    const c = await L.saveNotebook({ version: 1, title: 'Plain', pages: [{ id: 'q', bg: '#ffffff', pattern: 'grid', els: [ink(9)] }] });
    const { makeBackup } = await import('/src/io/backup.ts');
    const { blob, count } = await makeBackup();
    return { count, text: await blob.text(), ids: [a.id, c.id], folder: f.id };
  }, PNG);
  check('the backup holds every notebook', made.count >= 2 && JSON.parse(made.text).notebooks.length === made.count, String(made.count));
  // "uninstall": every piece of the app's data is gone
  await p.evaluate(() => new Promise((ok) => { const r = indexedDB.deleteDatabase('teachly'); r.onsuccess = r.onerror = r.onblocked = () => ok(); }));
  await p.evaluate(() => { try { localStorage.clear(); } catch {} });
  await p.reload();
  await p.waitForTimeout(2000);
  const empty = await p.evaluate(async () => (await (await import('/src/io/library.ts')).listNotebooks()).filter((m) => m.title === 'Optics class').length);
  check('after the data is gone the notebook is not there (as after an uninstall)', empty === 0, String(empty));
  // the empty library offers to restore
  await p.evaluate(() => window.teachly.library.show());
  await p.waitForTimeout(800);
  const offer = await p.$('.nb-restore');
  check('an empty library offers "Restore a backup"', !!offer, '');
  await p.evaluate(() => window.teachly.library.close());
  // restore from the file
  const back = await p.evaluate(async (text) => {
    const { openFile } = await import('/src/io/files.ts');
    await openFile(new File([text], 'Physica Notes backup.pnbackup'));
    const L = await import('/src/io/library.ts');
    const list = await L.listNotebooks();
    const opt = list.find((m) => m.title === 'Optics class');
    const doc = opt && (await L.loadNotebook(opt.id));
    const folders = await L.listFolders();
    return { titles: list.map((m) => m.title), pages: doc?.pages.length, ink: doc?.pages.reduce((n, pg) => n + pg.els.filter((e) => e.type === 'path').length, 0), pic: doc?.pages[1].els.some((e) => e.type === 'image'), fav: !!opt?.fav, inFolder: folders.some((f) => f.id === opt?.folder && f.name === 'Physics') };
  }, made.text);
  check('every notebook is back after opening the backup', back.titles.includes('Optics class') && back.titles.includes('Plain'), JSON.stringify(back.titles));
  check('…with all its pages, writing and pictures', back.pages === 3 && back.ink === 3 && back.pic, JSON.stringify(back));
  check('…in its folder, still starred', back.inFolder && back.fav, JSON.stringify(back));
  // opening the same backup again adds nothing twice
  const again = await p.evaluate(async (text) => {
    const { openFile } = await import('/src/io/files.ts');
    const L = await import('/src/io/library.ts');
    const before = (await L.listNotebooks()).length;
    await openFile(new File([text], 'Physica Notes backup.pnbackup'));
    return [before, (await L.listNotebooks()).length];
  }, made.text);
  check('opening it again adds no copies', again[0] === again[1], JSON.stringify(again));
  // Android app: the daily backup goes into one file by itself (through the app's bridge), once a day, only when quiet
  const auto = await p.evaluate(async () => {
    const got = [];
    const parts = {};
    window.TeachlyAndroid = {
      saveFile() {},
      saveBegin: (name) => { const id = 'x' + Math.random(); parts[id] = { name, size: 0 }; return id; },
      saveChunk: (id, b64) => { parts[id].size += b64.length; return true; },
      backupEnd: (id) => { got.push(parts[id]); return true; },
    };
    const { autoBackupOnce } = await import('/src/io/backup.ts');
    const { put } = await import('/src/io/idb.ts');
    // a device that has used the app for a while (its last backup was yesterday, with as many notebooks)
    const n = (await (await import('/src/io/library.ts')).listNotebooks(true)).length;
    localStorage.setItem('pn.autoBackup', JSON.stringify({ day: '2000-01-01', sig: 'old', max: n }));
    const busy = await autoBackupOnce(() => false);
    const first = await autoBackupOnce(() => true);
    const second = await autoBackupOnce(() => true);
    // notebooks lost from the device: the backup file holding them must not be replaced by the smaller set
    localStorage.setItem('pn.autoBackup', JSON.stringify({ day: '2000-01-01', sig: 'old', max: n + 20 }));
    await put([['bkinfo', {}]]);
    const shrunk = await autoBackupOnce(() => true);
    // a device with no record at all (new, or wiped): waits before writing over a file that may hold everything
    localStorage.removeItem('pn.autoBackup');
    await put([['bkinfo', {}]]);
    const fresh = await autoBackupOnce(() => true);
    delete window.TeachlyAndroid;
    return { busy, first, second, shrunk, fresh, files: got.map((g) => g.name), size: got[0]?.size ?? 0 };
  });
  check('Android: no backup while the teacher is writing', auto.busy === false, JSON.stringify(auto));
  check('Android: the backup file is written by itself, into one fixed file', auto.first === true && auto.files[0] === 'Physica Notes backup.pnbackup' && auto.size > 100, JSON.stringify(auto));
  check('Android: only once a day', auto.second === false && auto.files.length === 1, JSON.stringify(auto));
  check('Android: a library that lost notebooks never replaces the fuller backup', auto.shrunk === false && auto.files.length === 1, JSON.stringify(auto));
  check('Android: a device with no record waits before writing the backup', auto.fresh === false && auto.files.length === 1, JSON.stringify(auto));
  check('no page errors', errs.length === 0, errs.join('|'));
  await b.close();
  finish();
})();
