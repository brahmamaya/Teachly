// Days of teaching at random: writing, rubbing out, undo and redo, pages added, copied, moved and deleted, typed text left
// open, pictures and tables, PDFs, notebooks opened from the tabs, copied, renamed, put in the trash and deleted, the
// screen split in two, a tab tapped twice, the app closed (or cut off like in a power cut) and opened again, and a device that refuses to save
// for a while. Whatever happens, every notebook comes back exactly as it was left; after a power cut, as it was at some
// moment since the last save, never older and never half.
//   SEED=n (that day only), DAYS=n (default 3, side by side), STEPS=n (default 130)
const { chromium } = require('playwright');
const { check, finish } = require('./lib.cjs');
const URL = process.env.URL || 'http://localhost:5173/', STEPS = +(process.env.STEPS || 130);
const obj = (n, body) => `${n} 0 obj\n${body}\nendobj\n`;
const pdf = (n) => Buffer.from(`%PDF-1.4\n${obj(1, '<< /Type /Catalog /Pages 2 0 R >>')}${obj(2, `<< /Type /Pages /Kids [${Array.from({ length: n }, (_, i) => `${3 + i} 0 R`).join(' ')}] /Count ${n} >>`)}${Array.from({ length: n }, (_, i) => obj(3 + i, '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] >>')).join('')}trailer << /Root 1 0 R /Size ${n + 3} >>\n%%EOF`);

/** In the page (and in the second side of a split screen): the device's refusals, the power cut, and a record of every state each notebook was in. */
const INIT = () => {
  try { sessionStorage.setItem('teachly.quickStart', '1'); } catch { /* fine */ } // (no logo screen: it would cover the board for a moment)
  if (top === window) window.__bad = 0;
  addEventListener('unhandledrejection', (e) => console.log('REJECTED', String(e.reason?.stack ?? e.reason).split('\n').map((x) => x.trim().replace(/\(?http\S*\/assets\//, '(')).slice(0, 9).join(' < ')));
  const put = IDBObjectStore.prototype.put;
  IDBObjectStore.prototype.put = function (...a) {
    if (Math.random() < top.__bad) {
      if (Math.random() < 0.5) throw new DOMException('full', 'QuotaExceededError');
      const t = this.transaction;
      setTimeout(() => { try { t.abort(); } catch { /* done already */ } }, 0);
    }
    return put.apply(this, a);
  };
  const cut = (e) => top.__cut && e.stopImmediatePropagation(); // (the app is not told that it ends)
  window.addEventListener('pagehide', cut, true);
  document.addEventListener('visibilitychange', cut, true);
  window.__look = (d) => JSON.stringify([d.title, d.pages.map((p) => ({ ...p, els: p.els.map((e) => ({ ...e, src: undefined })) }))]); // (a picture is kept under another name)
  if (top === window) Object.assign(window, { __hist: {}, __wrong: [] });
  const n = (l) => JSON.parse(l)[1].map((p) => p.els.length);
  window.__follow = () => {
    const { store } = window.__teachly;
    let doc = null;
    const see = () => {
      const d = store.doc, h = (top.__hist[d.id] ??= []);
      if (d === doc) return;
      const l = window.__look(d);
      if (doc?.id === d.id && (d.rev ?? 0) < (doc.rev ?? 0)) top.__wrong.push(`"${d.title}" went back from state ${doc.rev} to ${d.rev} on the screen`);
      if (doc?.id !== d.id && h.length && h.at(-1) !== l) top.__wrong.push(`"${d.title}" opened with ${n(l)} things, was left with ${n(h.at(-1))}`);
      doc = d;
      if (h.at(-1) !== l) h.push(l);
    };
    store.on('doc', see);
    store.on('page', see);
    see();
  };
  /** Every notebook as it is on the device, read past the app; and what its pages need (pictures, PDFs) that is not there. */
  window.__device = () => new Promise((ok) => {
    const r = indexedDB.open('teachly');
    r.onsuccess = () => {
      const s = r.result.transaction('docs').objectStore('docs'), out = {};
      const k = s.getAllKeys(), v = s.getAll();
      v.onsuccess = () => {
        const all = new Map(k.result.map((x, i) => [String(x), v.result[i]]));
        for (const [key, d] of all) if (key.startsWith('nb:')) {
          // (the lines of a full page are in parts; a part that is not there: the page is not there)
          const whole = (p) => (p?.parts ? p.parts.every((x) => all.has(x)) && { ...p, parts: undefined, els: [...p.parts.flatMap((x) => all.get(x)), ...p.els] } : p);
          const pages = (d.pageKeys ?? []).map((x) => whole(all.get(x)));
          const need = pages.flatMap((p) => p?.els.flatMap((e) => (e.type === 'image' ? [e.pdf ? e.pdf.src : e.src] : [])) ?? []).filter((x) => !all.has(x) && !x.startsWith('data:'));
          out[key.slice(3)] = pages.some((p) => !p) ? 'a page is missing' : need.length ? `missing: ${need}` : window.__look({ title: d.title, pages });
        }
        r.result.close();
        ok(out);
      };
    };
  });
};
/** In the page: all of it is on the device (both sides). */
const isSaved = () => [window, document.querySelector('.split iframe')?.contentWindow].every((w) => { if (!w?.__teachly) return !w; const { autosave: a, library: l, store: s } = w.__teachly; return a.saveState().status === 'saved' && !l.unsaved?.size && a.confirmedRev() >= (s.doc.rev ?? 0); });

async function day(b, seed) {
  let s = seed * 7919;
  const rnd = () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const int = (a, z) => a + Math.floor(rnd() * (z - a + 1)), one = (l) => l[int(0, l.length - 1)];
  const errs = [], wrong = [], log = [], count = {};
  const p = await (await b.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: 'block' })).newPage();
  p.on('pageerror', (e) => errs.push(`${e.message} (at: ${log.slice(-3).join(' ')})`));
  p.on('console', (m) => m.text().startsWith('REJECTED') && errs.push(m.text()));
  await p.addInitScript(INIT);
  await p.goto(URL);
  const second = () => p.frames().find((f) => f.url().includes('pane=b') && !f.isDetached());
  const followSecond = async () => { await p.waitForSelector('.split.ready', { timeout: 15000 }); await p.waitForTimeout(400); await second().evaluate(() => window.__follow()); };
  const ready = async () => {
    await p.waitForFunction(() => window.__teachly && window.teachly?.action);
    await p.waitForTimeout(500);
    await p.evaluate(() => window.__follow());
    if (await p.evaluate(() => !!document.querySelector('.split'))) await followSecond();
  };
  await ready();
  await p.evaluate(async () => { const { library: L, store } = window.__teachly; for (const t of ['Kinematics', 'Optics', 'Heat', 'Waves']) { store.loadDoc(await L.saveNotebook(L.blankNotebook(t, '#000000'))); await new Promise((r) => setTimeout(r, 150)); } });
  /** The side of the screen to work on: its page and where it lies. */
  const side = async () => { const f = second(); if (!f || rnd() < 0.5) return { f: p.mainFrame(), x: f ? 40 : 260, w: f ? 400 : 640 }; return { f, x: 720, w: 340 }; };
  const drag = async (at, tool) => {
    await at.f.evaluate((t) => window.__teachly.store.setTool(t), tool);
    const x = at.x + int(0, at.w), y = int(130, 560);
    await p.mouse.move(x, y); await p.mouse.down(); await p.mouse.move(x + int(20, 140), y + int(-60, 60), { steps: int(3, 9) }); await p.mouse.up();
  };
  const st = async (fn, a) => (await side()).f.evaluate(fn, a);
  /** Everything on the device (first the refusals end). */
  const settle = async () => {
    await p.evaluate(() => { window.__bad = 0; });
    await p.waitForTimeout(100);
    for (const f of [p.mainFrame(), second()]) await f?.evaluate(() => window.__teachly.autosave.saveNow());
    await p.waitForFunction(isSaved, null, { timeout: 60000 });
  };
  /** The app is opened again: every notebook must be on the device as it was left (`hist`: the states it may be in). */
  const back = async (hist) => {
    await ready();
    const now = await p.evaluate(() => window.__device());
    const n = (l) => (l?.startsWith('[') ? `"${JSON.parse(l)[0]}" ${JSON.parse(l)[1].map((x) => x.els.length)}` : l ?? 'not there');
    const blank = (h) => JSON.parse(h[0])[1].length === 1 && !JSON.parse(h[0])[1][0].els.length; // (a new notebook that never was saved: nothing was written in it yet, or the device refused all along)
    for (const id in hist) if (!hist[id].includes(now[id]) && !(!now[id] && blank(hist[id]))) wrong.push(`after opening the app again: ${n(now[id])}, should be ${n(hist[id].at(-1))} (or one of ${hist[id].length - 1} states before)`);
    for (const id in now) if (!hist[id] && !blank([now[id]])) wrong.push(`a notebook nobody knows: ${n(now[id])}`);
    await p.evaluate((now) => { for (const id in now) if (!(window.__hist[id]?.at(-1) === now[id])) window.__hist[id] = [now[id]]; }, now);
  };
  /** A notebook that is not open on either side. */
  const closedOne = async () => one(await p.evaluate(async () => { const { library: L } = window.__teachly, kept = new Set([...(await L.listNotebooks()).map((m) => m.id), ...(L.unsaved?.keys() ?? [])]), open = [window, document.querySelector('.split iframe')?.contentWindow].map((w) => w?.__teachly?.store.doc.id); return Object.keys(window.__hist).filter((x) => !open.includes(x) && kept.has(x)); }));
  const acts = {
    write: [10, async () => { const at = await side(); for (let i = int(1, 4); i; i--) await drag(at, { tool: 'pen', penStyle: one(['pen', 'fineliner', 'highlighter']) }); }],
    rub: [2, async () => drag(await side(), { tool: 'eraser', eraserMode: one(['point', 'object']) })],
    undo: [4, () => st((n) => { for (; n; n--) window.__teachly.store.undo(); }, int(1, 4))],
    redo: [2, () => st((n) => { for (; n; n--) window.__teachly.store.redo(); }, int(1, 3))],
    put: [2, () => st(([k, n]) => {
      const c = document.createElement('canvas'); c.width = c.height = 50; const g = c.getContext('2d'); g.fillStyle = `hsl(${n} 80% 50%)`; g.fillRect(5, 5, 30, 20);
      const id = `x${n}${Date.now()}`, box = { id, x: n, y: 300, w: 160, h: 90, rot: 0 };
      window.__teachly.store.addEls([[{ ...box, type: 'image', src: c.toDataURL() }, { ...box, type: 'text', text: 'F = ma — बल', color: '#ffffff', fontSize: 28 }, { ...box, type: 'table', rows: 1, cols: 2, cells: [['u', 'v']], header: true, color: '#ffffff', fill: null, headerFill: '#0f766e', fontSize: 20 }][k]]);
    }, [int(0, 2), int(200, 900)])],
    type: [2, async () => { const at = await side(); await at.f.evaluate(() => window.__teachly.store.setTool({ tool: 'text' })); await p.mouse.click(at.x + int(0, at.w), int(150, 500)); await p.waitForTimeout(120); await p.keyboard.type(`v = ${int(1, 99)} m/s`); if (rnd() < 0.5) await p.keyboard.press('Escape'); }],
    page: [2, () => st(() => window.__teachly.store.addPage())],
    turn: [4, () => st((r) => { const { store } = window.__teachly; store.goTo(Math.floor(r * store.doc.pages.length)); }, rnd())],
    copy: [1, () => st(() => window.__teachly.store.duplicatePage())],
    drop: [1, () => st(() => window.__teachly.store.deletePage())],
    move: [1, () => st((r) => { const { store } = window.__teachly, n = store.doc.pages.length; if (n > 1) store.movePage(Math.floor(r * n), Math.floor(((r * 7919) % 1) * n)); }, rnd())],
    paper: [1, () => st((c) => window.__teachly.store.updatePage({ bg: c, pattern: 'grid' }), one(['#ffffff', '#0b3d2e', '#000000']))],
    name: [1, () => st((n) => window.__teachly.store.setTitle(`Class ${n}`), int(6, 12))],
    tab: [6, async () => { const { f } = await side(), id = await closedOne(); if (!id) return; await f.evaluate(([x, twice]) => { const { library: L, store } = window.__teachly; const t = document.querySelector(`.nbt[data-id="${x}"] [data-tab=go]`); const tap = () => (t ? t.click() : store.doc.id === x || L.tappedNotebook(x).then((d) => d && store.loadDoc(d))); /* (no tab: its card) */ tap(); if (twice) setTimeout(tap, twice); }, [id, rnd() < 0.3 ? int(1, 60) : 0]); if (rnd() < 0.7) await f.waitForFunction((x) => window.__teachly.store.doc.id === x, id, { timeout: 15000 }); }],
    split: [2, async () => {
      const f = second();
      const id = f && (await f.evaluate(() => window.__teachly.store.doc.id));
      await p.evaluate(() => window.teachly.action('split'));
      if (!f) return followSecond();
      // the notebook of the side that closes, opened on the whole screen at once
      if (rnd() < 0.5) await p.evaluate((x) => window.__teachly.library.tappedNotebook(x).then((d) => d && window.__teachly.store.loadDoc(d)), id);
      await p.waitForSelector('.split', { state: 'detached', timeout: 60000 });
    }],
    // My notebooks: things done to a notebook that is not open
    library: [2, async () => {
      if (!(await p.evaluate(`!window.__bad && (${isSaved})()`))) return;
      const id = await closedOne(); if (!id) return;
      await p.evaluate(async ([id, k, r]) => {
        const { library: L } = window.__teachly, h = window.__hist[id], name = (t) => JSON.stringify([t, JSON.parse(h.at(-1))[1]]);
        if (k === 'rename') { await L.renameNotebook(id, `Named ${r}`); h.splice(0, h.length, name(`Named ${r}`)); }
        if (k === 'copy' && Object.keys(window.__hist).length < 9) { const had = new Set((await L.listNotebooks()).map((m) => m.id)); await L.duplicateNotebook(id); const nb = (await L.listNotebooks()).find((m) => !had.has(m.id)); window.__hist[nb.id] = [name(nb.title)]; }
        if (k === 'trash') { await L.trashNotebook(id); await L.restoreNotebook(id); }
        if (k === 'delete' && Object.keys(window.__hist).length > 5) { await L.trashNotebook(id); await L.deleteNotebook(id); delete window.__hist[id]; }
      }, [id, one(['rename', 'copy', 'trash', 'delete']), int(1, 99)]);
    }],
    pdf: [1, async () => {
      if ((await p.evaluate(() => window.__bad || Object.keys(window.__hist).length > 8))) return;
      const n = int(1, 12), was = await p.evaluate(() => window.__teachly.store.doc.id);
      const [ch] = await Promise.all([p.waitForEvent('filechooser'), p.evaluate(() => window.teachly.action('open'))]);
      await ch.setFiles({ name: `Paper ${n}.pdf`, mimeType: 'application/pdf', buffer: pdf(n) });
      await p.waitForFunction(([n, was]) => { const d = window.__teachly.store.doc; return d.title === `Paper ${n}` && d.pages.length === n && d.pages[0].els.length && (d.id !== was || true); }, [n, was], { timeout: 20000 });
    }],
    wait: [4, () => p.waitForTimeout(int(50, 1800))],
    refuse: [2, () => p.evaluate((v) => { window.__bad = v; }, one([0, 0, 0.2, 0.6, 1]))],
    close: [2, async () => {
      // closed in the usual way once it says Saved, or cut off at any moment
      const calm = rnd() < 0.4;
      if (calm) await settle();
      const hist = await p.evaluate((calm) => { window.__cut = !calm; return Object.fromEntries(Object.entries(window.__hist).map(([k, h]) => [k, calm ? h.slice(-1) : h])); }, calm);
      await p.reload();
      await back(hist);
    }],
  };
  const bag = Object.entries(acts).flatMap(([k, [n]]) => Array(n).fill(k));
  try {
    for (let i = 0; i < STEPS && !wrong.length; i++) {
      const k = one(bag);
      count[k] = (count[k] ?? 0) + 1;
      log.push(k);
      await acts[k][1]();
      // all is on the device: from now on nothing older may come back
      await p.evaluate(`(${isSaved})() && Object.values(window.__hist).forEach((h) => h.splice(0, h.length - 1))`);
      wrong.push(...(await p.evaluate(() => window.__wrong.splice(0))));
    }
    await settle();
    const last = await p.evaluate(() => Object.fromEntries(Object.entries(window.__hist).map(([k, h]) => [k, h.slice(-1)])));
    await p.reload();
    await back(last);
  } catch (e) {
    wrong.push(e.message.split('\n')[0]);
  }
  check(`day ${seed}: ${log.length} things done, every notebook came back as it was left`, !wrong.length && !errs.length, wrong.length || errs.length ? `${[...wrong, ...errs].join(' | ').slice(0, 700)}  last: ${log.slice(-30).join(' ')}` : Object.entries(count).filter(([k]) => /write|tab|split|pdf|library|close|refuse/.test(k)).map((x) => x.join(' ')).join(', '));
  await p.context().close();
}

(async () => {
  const b = await chromium.launch();
  const one = +(process.env.SEED || 0), first = one || Math.floor(Date.now() / 1000) % 100000;
  await Promise.all(Array.from({ length: one ? 1 : +(process.env.DAYS || 3) }, (_, i) => day(b, first + i).catch((e) => check(`day ${first + i}`, false, e.message.slice(0, 300)))));
  await b.close();
  finish();
})();
