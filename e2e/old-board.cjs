// An old classroom board (see old-browser.cjs). Every window is opened twice, in today's browser and in one made to act
// like Chrome 83 (gaps in rows are zeroed too): no error, on the screen, and at the same place. Then a PDF is opened
// and searched.
// Found this way on 24 Dec: Graph did not open before Chrome 86 and PDFs before 119, and windows placed with
// `translate:` were off centre before 104.
// Needs the BUILT app: npm run build && npx vite preview  ->  URL=http://localhost:4173/ node e2e/old-board.cjs
// V=95 tries another version; SHOTS=folder also saves every window (…-today.png and …-old.png).
const { chromium } = require('playwright');
const { PDFDocument } = require('pdf-lib');
const { check, finish } = require('./lib.cjs');
const { makeOld, oldCss } = require('./old-browser.cjs');
const V = Number(process.env.V || 83);
const URL = process.env.URL || 'http://localhost:4173/';
const NEAR = 30, LOW = V < 84 ? 180 : 30; // px, sideways and up/down (without gaps a window is shorter)
const seenOld = {};

/** Everything that has a place of its own. */
const PLACED = '.toolbar, .nb-corner, .nb-tabs, .hx, .popover, .gn-back, .subj-picker, .subj-panel, .subj-dock, .curtain-note, .curtain-bar, .curtain-grip, .focus-bar, .qtimer, .tmr, .tm-set, .tm-presets, .panel, .gr-stage, .gr-put, .sb2-crown, .eq-box, .pages-panel, .pg-tabs i, .pgs, .lib-side, .lib-grid .nb-cover, .nb-star, .sv-box, .dl-box, .cv-grid, .guide, .legal, .split-div, .split-ctl, .split-pane, .speed-card, .wn-card, .toast';
/** Name, how to open it, what must be there, and how long it may take. */
const act = (a) => (p) => p.evaluate((x) => window.teachly.action(x), a);
const pop = (sel) => (p) => p.click(sel);
const WINDOWS = [
  ['menu', pop('[data-pop=menu]'), '.popover'], ['settings', async (p) => { await p.click('[data-pop=menu]'); await p.waitForTimeout(400); await p.click('.popover [data-act=settings-page]'); }, '.gn-back'], ['insert', pop('[data-pop=insert]'), '.popover'], ['tools', pop('[data-pop=tools]'), '.popover'],
  ['pen', pop('[data-tool=pen]'), '.popover'], ['toolbar editor', act('tbedit'), '.popover, .panel'], ['pages', act('pages'), '.pages-panel'], ['all pages', async (p) => { await act('pages')(p); await p.waitForTimeout(400); await p.click('[data-pg=expand]'); }, '.pgs'], ['outline', async (p) => { await act('pages')(p); await p.waitForTimeout(400); await p.click('[data-pg=voutline]'); }, '.pg-tabs i'],
  ['equation', act('equation'), '.eq-box'], ['graph', act('graph'), '.gr-row'], ['timer', act('timer'), '.tmr'], ['stopwatch', async (p) => { await act('timer')(p); await p.waitForTimeout(300); await p.click('.tm-seg button:nth-child(2)'); }, '.tmr[data-mode=up]'], ['scoreboard', act('score'), '.sb2-team'], ['calculator', act('calc'), '.panel'], ['name picker', act('picker'), '.panel'], ['poll', act('poll'), '.poll'],
  ['screen cover', act('curtain'), '.curtain-bar'], ['spotlight', act('spotlight'), '.focus-bar'], ['magnifier', act('magnifier'), ''], ['zoom writing', act('zoomwrite'), ''], ['save PDF', act('export'), '.dl-box'], ['guide', act('guide'), '.guide'], ['privacy', act('privacy'), '.legal'],
  ['class list', act('subject'), '.subj-picker'], ['subject window', async (p) => { await p.evaluate(() => window.__teachly.store.setSettings({ subject: 'phy-11-nlm' })); await p.waitForTimeout(500); await p.click('.sd-more'); }, '.subj-panel'],
  ['notebooks', act('library'), '.nb-card'], ['new notebook', async (p) => { await act('library')(p); await p.waitForTimeout(500); await p.click('.lib-new'); await p.waitForTimeout(400); await p.click('.lib-addmenu button'); }, '.nn-box'],
  ['cover chooser', async (p) => { await act('library')(p); await p.waitForTimeout(500); await p.click('.nb-card.current .nb-more'); await p.waitForTimeout(400); await p.click('.nb-menu [data-lib=cover]'); }, '.cv-box'], ['split screen', act('split'), '.split.ready'],
];

async function run(browser, old) {
  const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 }, hasTouch: true, serviceWorkers: 'block' });
  await ctx.addInitScript(() => Object.defineProperty(navigator, 'hardwareConcurrency', { get: () => 4 }));
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  if (old) await makeOld(ctx, V, seenOld);
  await page.goto(URL);
  await page.waitForTimeout(1800);
  // something to look at: writing, three pages, a second and a blank notebook
  await page.evaluate(async () => {
    const { store, library } = window.__teachly;
    const wave = (id, y, color) => ({ id, type: 'path', style: 'pen', pts: Array.from({ length: 60 }, (_, i) => [300 + i * 14, y + Math.sin(i / 5) * 30, 0.5]).flat(), color, size: 6, opacity: 1 });
    store.setTitle('Class 9 Physics');
    store.addEls([wave('a1', 320, '#3b82f6'), wave('a2', 460, '#f43f5e')]);
    store.commit([store.page, { ...store.page, id: 'p2', els: [], tag: 'Motion' }, { ...store.page, id: 'p3', els: [] }], 0);
    await library.saveNotebook(store.doc);
    await library.saveNotebook(library.blankNotebook('Blank one'));
    for (const [title, tall] of [['Optics', false], ['Kinematics', true]]) { const c = library.blankNotebook(title); await library.saveNotebook(c); await library.setCover(c.id, 'physics_01'); if (tall) await library.setPortrait(c.id, true); }
    const d = library.blankNotebook('Class 11 Maths');
    await library.saveNotebook(d);
    const first = store.doc;
    store.loadDoc(d);
    store.loadDoc(first);
    store.setSettings({ hexItems: ['pen', 'eraser', 'undo', 'redo', 'next', 'prev'] });
  });
  await page.waitForTimeout(700);
  const out = {};
  const note = async (name, need) => {
    if (V < 84 && old) await page.evaluate(() => document.querySelectorAll('body *').forEach((e) => { const s = getComputedStyle(e); if (/flex$/.test(s.display) && s.columnGap !== 'normal' && s.columnGap !== '0px') e.style.setProperty('gap', '0px', 'important'); }));
    await page.waitForTimeout(100);
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name.replace(/ /g, '-')}-${old ? 'old' : 'today'}.png` });
    out[name] = await page.evaluate(([PLACED, need]) => {
      const seen = (e) => { const r = e.getBoundingClientRect(), s = getComputedStyle(e); return r.width > 2 && r.height > 2 && s.visibility !== 'hidden' && Number(s.opacity) > 0.05 && !e.closest('.leaving'); };
      return { open: !need || [...document.querySelectorAll(need)].some(seen), at: [...document.querySelectorAll(PLACED)].filter(seen).map((e) => { const r = e.getBoundingClientRect(); return { k: String(e.className.baseVal ?? e.className).trim().split(/\s+/).slice(0, 2).join('.') || e.tagName, x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2), w: Math.round(r.width), h: Math.round(r.height), out: r.right < 8 || r.bottom < 8 || r.left > innerWidth - 8 || r.top > innerHeight - 8 }; }) };
    }, [PLACED, need]);
  };
  await note('board', '.toolbar');
  for (const [name, open, need] of WINDOWS) {
    const e0 = errs.length;
    let bad = '';
    try {
      await open(page);
      if (need) await page.waitForSelector(need, { timeout: 6000 });
      await page.waitForTimeout(650);
    } catch (e) { bad = e.message.split('\n')[0]; }
    await note(name, need);
    out[name].err = [bad, ...errs.slice(e0)].filter(Boolean).join(' | ');
    // close whatever is open: its own button, then Escape
    for (let k = 0; k < 3; k++) {
      await page.evaluate(() => { const b = [...document.querySelectorAll('.library [data-lib=close], .pgs [data-pg=close], .guide [data-gd=close], .legal [data-lg=close], .pages-panel [data-pg=close], .focus-close, .subj-panel [data-sp=close], .spk-x, .dl-back-btn, .panel [title=Close], .tmr [aria-label=Close], .poll [aria-label=Close], .poll [title=Close]')].filter((e) => e.getBoundingClientRect().width).pop(); b?.click(); });
      await page.keyboard.press('Escape');
      await page.waitForTimeout(170);
    }
    if (name === 'subject window') await page.evaluate(() => window.__teachly.store.setSettings({ subject: '' }));
  }
  // a PDF on the board
  if (await page.$('.split')) await page.reload().then(() => page.waitForTimeout(1500));
  const pdf = await PDFDocument.create();
  for (let i = 0; i < 3; i++) pdf.addPage([600, 400]).drawText(`Page ${i + 1}`, { x: 60, y: 200, size: 60 });
  const e0 = errs.length;
  const n0 = await page.evaluate(() => window.__teachly.store.doc.pages.length);
  const chooser = page.waitForEvent('filechooser', { timeout: 6000 });
  await page.evaluate(() => window.teachly.action('pdf'));
  await (await chooser).setFiles({ name: 'Optics.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await pdf.save()) });
  await page.click('.dl-go', { timeout: 4000 }).catch(() => {});
  const grew = await page.waitForFunction((n) => window.__teachly.store.doc.pages.length >= n + 2, n0, { timeout: 15000 }).then(() => true, () => false);
  await page.waitForTimeout(1200);
  await note('PDF', '.toolbar');
  out.PDF.err = errs.slice(e0).join(' | ');
  // words inside a PDF page are found by Search
  await page.evaluate(() => window.teachly.action('pages'));
  await page.waitForTimeout(400);
  await page.click('[data-pg=vsearch]');
  await page.fill('.pages-panel input', 'Page 2');
  const hit = await page.waitForSelector('.pages-panel .ps-row', { timeout: 8000 }).then(() => true, () => false);
  if (!hit) out.PDF.err += ' search found nothing in the PDF';
  out.PDF.open = grew;
  await ctx.close();
  return out;
}

(async () => {
  const t = 'a:hover{color:red}@supports not (translate:0){.x{transform:translate(-50%,0)}}.p{translate:-50% 0;left:50%}.q:has(i){top:0}@media (max-width:9px){.r{scale:2;color:rgb(1,2,3)}}';
  check('the "old browser" cuts the style sheet as it should', V >= 104 || oldCss(t, V) === 'a:hover{color:red}.x{transform:translate(-50%,0)}.p{left:50%}@media (max-width:9px){.r{color:rgb(1,2,3)}}', oldCss(t, V));
  const b = await chromium.launch();
  const [now, old] = await Promise.all([run(b, false), run(b, true)]);
  await b.close();
  check('the PDF reader ran on an old worker too', seenOld.workers > 0, `${seenOld.workers}`);
  for (const name of Object.keys(now)) {
    const a = now[name].at, o = old[name].at;
    const count = (l) => l.reduce((m, x) => ((m[x.k] = [...(m[x.k] ?? []), x]), m), {});
    const A = count(a), O = count(o), far = [];
    for (const k of Object.keys(O)) if (O[k].length > (A[k]?.length ?? 0)) far.push(`${k} shows only on the old board`);
    for (const k of Object.keys(A)) A[k].forEach((x, i) => { const y = O[k]?.[i]; if (!y) far.push(`${k} is missing`); else if (Math.abs(x.x - y.x) > NEAR || Math.abs(x.y - y.y) > LOW) far.push(`${k} at ${y.x},${y.y} instead of ${x.x},${x.y}`); else if (y.out && !x.out) far.push(`${k} off the screen`); else if (Math.abs(x.w - y.w) > Math.max(NEAR, x.w * 0.15)) far.push(`${k} is ${y.w} wide instead of ${x.w}`); });
    check(`${name}: opens on the old board${name === 'PDF' ? '' : ', same place'}, no error`, now[name].open && old[name].open && !old[name].err && !now[name].err && !far.length, [now[name].err && `today: ${now[name].err}`, old[name].err, !old[name].open && 'did not open', ...far.slice(0, 4)].filter(Boolean).join('; '));
  }
  finish();
})();
