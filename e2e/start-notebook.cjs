// Opening the app where the device takes its time to hand over the last notebook (an old board, a big notebook): the opening
// screen stays until that notebook is there, at its page. The board showed an empty page meanwhile, and what was written on
// it went into another notebook. If the device never answers, the board shows after 12 seconds all the same.
// URL=http://localhost:4173/ node e2e/start-notebook.cjs
const { chromium } = require('playwright');
const { check, finish } = require('./lib.cjs');
const URL = process.env.URL || 'http://localhost:4173/';

/** Every opening of the storage waits `ms` (window.__slow; Infinity: it never answers), and what is on the screen is noted. */
const slow = () => {
  const ms = Number(localStorage.getItem('slow') ?? 0);
  if (ms) {
    const open = indexedDB.open.bind(indexedDB);
    indexedDB.open = (...a) => {
      const late = {}; // stands in for the request until the real one is made
      if (ms < 1e6) setTimeout(() => { const r = open(...a); for (const k of ['onsuccess', 'onerror', 'onupgradeneeded', 'onblocked']) r[k] = late[k]; Object.defineProperty(late, 'result', { get: () => r.result }); }, ms);
      return late;
    };
  }
  const seen = (window.__seen = { empty: 0, shown: 0 });
  (function look() {
    const s = document.getElementById('splash'), t = window.__teachly;
    const at = document.elementFromPoint(innerWidth / 2, innerHeight / 2);
    // the board can be seen or written on
    if (t && !(s && at?.closest('#splash')) && at?.closest('#board')) {
      if (!seen.shown) seen.shown = Math.round(performance.now());
      if (!t.store.doc.title.startsWith('Lesson') || t.store.index !== 2) seen.empty++;
    }
    requestAnimationFrame(look);
  })();
};

(async () => {
  const b = await chromium.launch();
  const start = async (ms, quick) => {
    const ctx = await b.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: 'block' }), p = await ctx.newPage();
    const errs = []; p.on('pageerror', (e) => errs.push(e.message));
    await p.goto(URL); await p.waitForFunction(() => window.__teachly && window.teachly?.action); await p.waitForTimeout(1200);
    await p.evaluate(async () => {
      const { store, library: L } = window.__teachly, one = store.doc.pages[0];
      for (const t of ['Lesson B', 'Lesson A']) { const nb = { ...L.blankNotebook(t, '#000000'), pages: ['a', 'b', 'c'].map((k) => ({ ...one, id: `${t}${k}`, els: [] })) }; await L.saveNotebook(nb); if (t === 'Lesson A') { store.loadDoc(await L.loadNotebook(nb.id)); store.goTo(2); } else localStorage.setItem('teachly.lastNotebook.b', nb.id); }
    });
    await p.waitForTimeout(700);
    await p.evaluate((ms) => localStorage.setItem('slow', ms), ms);
    await ctx.addInitScript(slow); if (quick) await ctx.addInitScript(() => sessionStorage.setItem('teachly.quickStart', '1'));
    await p.reload();
    return { ctx, p, errs };
  };
  const [plain, late, quick, never, two] = await Promise.all([start(0), start(3000), start(3000, true), start(1e9), start(0)]);
  const look = (p, timeout = 9000) => p.waitForFunction(() => window.__seen?.shown, null, { timeout }).then(() => p.waitForTimeout(500)).then(() => p.evaluate(() => ({ ...window.__seen, title: window.__teachly.store.doc.title, page: window.__teachly.store.index + 1, splash: !!document.querySelector('#splash:not(.hide):not(.reveal)') })), () => ({ shown: 0 }));

  let r = await look(plain.p);
  check('the board shows the last notebook, at its page, as quickly as before', r.shown > 0 && r.shown < 4000 && !r.empty && r.title === 'Lesson A' && r.page === 3, JSON.stringify(r));
  r = await look(late.p);
  check('a slow device: the opening screen stays until the last notebook is there', r.shown >= 3000 && !r.empty && r.title === 'Lesson A' && r.page === 3, JSON.stringify(r));
  r = await look(quick.p);
  check('the same after an update (no opening screen of its own)', r.shown >= 3000 && !r.empty && r.title === 'Lesson A' && r.page === 3, JSON.stringify(r));

  // the second side of a split screen
  const p2 = two.p; await look(p2); await p2.evaluate(() => localStorage.setItem('slow', 2500)); await p2.evaluate(() => window.teachly.action('split'));
  await p2.waitForFunction(() => { try { return !!document.querySelector('.split-pane iframe')?.contentWindow.__teachly; } catch { return false; } }, null, { timeout: 9000 });
  await p2.waitForTimeout(600); // (it has started, its notebook has not come yet)
  const pane = await p2.locator('.split-pane').boundingBox(), x = pane.x + pane.width / 2, y = pane.y + pane.height / 2;
  await p2.mouse.move(x, y); await p2.mouse.down(); await p2.mouse.move(x + 80, y + 40, { steps: 6 }); await p2.mouse.up();
  const before = await p2.evaluate(() => ({ ready: !!document.querySelector('.split.ready'), title: document.querySelector('.split-pane iframe').contentWindow.__teachly.store.doc.title, written: document.querySelector('.split-pane iframe').contentWindow.__teachly.store.page.els.length, wait: !!document.querySelector('.split-pane .sp-wait') }));
  await p2.waitForSelector('.split.ready', { timeout: 9000 }).catch(() => 0);
  const then = await p2.evaluate(() => ({ ready: !!document.querySelector('.split.ready'), title: document.querySelector('.split-pane iframe').contentWindow.__teachly.store.doc.title }));
  check('the second side of a split screen: shown (and written on) once its notebook is there', !before.ready && before.wait && !before.written && then.ready && then.title === 'Lesson B', JSON.stringify([before, then]));

  r = await look(never.p, 20000);
  check('a device whose storage never answers: the board shows after 12 seconds', r.shown > 11500 && r.shown < 16000, JSON.stringify(r));
  await never.p.mouse.move(400, 300); await never.p.mouse.down(); await never.p.mouse.move(600, 400, { steps: 8 }); await never.p.mouse.up(); await never.p.waitForTimeout(200);
  check('and can be written on', (await never.p.evaluate(() => window.__teachly.store.page.els.length)) === 1);
  const errs = [plain, late, quick, never, two].flatMap((x) => x.errs);
  check('no script errors', !errs.length, errs.slice(0, 3).join(' | '));
  await b.close();
  finish();
})();
