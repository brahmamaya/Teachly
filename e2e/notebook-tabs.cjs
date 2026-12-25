// Notebook tabs: after a second notebook is opened a tab strip shows both; a tap switches; closing a tab hides the strip; Settings can turn it off.
const { chromium } = require('playwright');
const { check, finish } = require('./lib.cjs');
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1280, height: 800 }, hasTouch: true });
  await ctx.addInitScript(() => Object.defineProperty(navigator, 'hardwareConcurrency', { get: () => 8 }));
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  await page.goto(process.env.URL || 'http://localhost:5173/');
  await page.waitForTimeout(1800);
  check('no tab strip with one notebook', await page.$eval('.nb-tabs', (e) => e.hidden));
  const firstId = await page.evaluate(async () => {
    const { store, library } = window.__teachly;
    store.setTitle('Class 9 Physics');
    await library.saveNotebook(store.doc);
    const id = store.doc.id;
    const d = library.blankNotebook('Class 11 Maths');
    await library.saveNotebook(d);
    store.loadDoc(d);
    return id;
  });
  await page.waitForTimeout(600);
  const names = await page.$$eval('.nbt-go', (e) => e.map((x) => x.textContent));
  check('strip shows both notebooks', names.join('|') === 'Class 11 Maths|Class 9 Physics', names.join('|'));
  check('open notebook is marked', (await page.textContent('.nbt.on')).includes('Class 11 Maths'));
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT + '-tabs.png' });
  await page.tap('.nbt:not(.on) .nbt-go');
  await page.waitForTimeout(800);
  check('tap on a tab opens that notebook', (await page.evaluate(() => window.__teachly.store.doc.id)) === firstId);
  check('tab order stays', (await page.$$eval('.nbt-go', (e) => e.map((x) => x.textContent))).join('|') === 'Class 11 Maths|Class 9 Physics');
  await page.reload();
  await page.waitForTimeout(1800);
  check('tabs are kept after a reload', (await page.$$('.nbt')).length === 2);
  await page.tap('.nbt:not(.on) .nbt-x');
  await page.waitForTimeout(500);
  check('closing the other tab hides the strip', await page.$eval('.nb-tabs', (e) => e.hidden));
  await page.evaluate(async () => { const { store, library } = window.__teachly; const d = library.blankNotebook('Third'); await library.saveNotebook(d); store.loadDoc(d); });
  await page.waitForTimeout(500);
  check('strip is back with a new notebook', !(await page.$eval('.nb-tabs', (e) => e.hidden)));
  // five notebooks open: on every screen the strip keeps clear of the My notebooks button and the clock
  await page.evaluate(async () => { const { store, library } = window.__teachly; for (const t of ['Class 12 Electrostatics', 'Class 10 Light', 'NEET revision']) store.loadDoc(await library.saveNotebook(library.blankNotebook(t))); });
  for (const [w, h] of [[360, 740], [412, 860], [820, 1180], [860, 412], [1280, 800]]) {
    await page.setViewportSize({ width: w, height: h });
    await page.waitForTimeout(400);
    const r = await page.evaluate(() => {
      const strip = document.querySelector('.nb-tabs').getBoundingClientRect(), out = [];
      for (const s of ['.nb-corner', '.clock', '.brand']) { const k = document.querySelector(s).getBoundingClientRect(); if (k.width && k.left < strip.right && k.right > strip.left && k.top < strip.bottom && k.bottom > strip.top) out.push(s); }
      const g = document.querySelector('.nbt.on .nbt-go').getBoundingClientRect();
      return { over: out.join(), hit: !!document.elementFromPoint(g.left + 14, g.top + g.height / 2)?.closest('.nbt.on'), tabs: document.querySelectorAll('.nbt').length, name: Math.round(Math.min(...[...document.querySelectorAll('.nbt-go')].map((x) => x.clientWidth))) };
    });
    check(`${w} px wide: no tab is under the notebooks button or the clock`, !r.over && r.hit && r.tabs === 5 && r.name >= 36, JSON.stringify(r));
  }
  // a tab further along the strip: slide to it, tap it, and it stays in sight
  await page.setViewportSize({ width: 412, height: 860 });
  await page.waitForTimeout(300);
  const last = page.locator('.nbt-go').last();
  await last.scrollIntoViewIfNeeded();
  await last.tap();
  await page.waitForTimeout(700);
  const sight = await page.evaluate(() => { const s = document.querySelector('.nb-tabs').getBoundingClientRect(), t = document.querySelector('.nbt.on').getBoundingClientRect(); return { in: t.left >= s.left - 1 && t.right <= s.right + 1, last: !document.querySelector('.nbt.on').nextElementSibling }; });
  check('phone: the last tab opens and stays in sight', sight.in && sight.last, JSON.stringify(sight));
  if (process.env.SHOT) { await page.setViewportSize({ width: 412, height: 860 }); await page.waitForTimeout(300); await page.screenshot({ path: process.env.SHOT + '-tabs-phone.png' }); }
  await page.evaluate(() => window.__teachly.store.setSettings({ nbTabs: false }));
  await page.waitForTimeout(300);
  check('Settings switch hides it', await page.$eval('.nb-tabs', (e) => e.hidden));
  check('no page errors', errs.length === 0, errs.join('|'));
  await b.close();
  finish();
})();
