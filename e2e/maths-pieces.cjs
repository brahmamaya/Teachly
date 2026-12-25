// Subject shapes for Classes 8 to 12 (Physics, Chemistry, Maths): the list shows all fifteen classes; every piece of
// every chapter draws on both board colours; and in one class of each subject every piece goes onto the board.
const { chromium } = require('playwright');
const { check, finish } = require('./lib.cjs');
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1280, height: 800 } });
  await ctx.addInitScript(() => Object.defineProperty(navigator, 'hardwareConcurrency', { get: () => 8 }));
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  await page.goto(process.env.URL || 'http://localhost:5173/');
  await page.waitForTimeout(1500);
  const shot = (n) => process.env.SHOT && page.screenshot({ path: `${process.env.SHOT}-${n}.png` });
  // the first time through the menu (as a teacher would); later straight to the list
  let first = true;
  const openList = async () => {
    if (first) {
      first = false;
      await page.click('[data-pop=menu]');
      await page.waitForTimeout(300);
      await page.click('[data-act=subject]');
    } else await page.evaluate(() => window.teachly.subject.openPicker());
    await page.waitForTimeout(400);
  };
  await openList();
  const classes = await page.$$eval('.spk-item[data-c]', (a) => a.map((x) => x.dataset.c));
  const want = ['8', '9', '10', '11', '12', ...['chem', 'math'].flatMap((s) => ['8', '9', '10', '11', '12'].map((n) => `${s}-${n}`))];
  check('the list has Physics, Chemistry and Maths, Classes 8 to 12', want.every((c) => classes.includes(c)) && classes.length === 15, classes.join());
  const drawn = await page.evaluate(async () => {
    const { SUBJECTS } = await import('/src/subjects/catalog.ts');
    let n = 0, chapters = 0;
    const bad = [];
    for (const s of SUBJECTS) for (const c of s.classes) for (const ch of c.chapters) {
      if (!ch.comps?.length) bad.push(`${ch.id}: no pieces`);
      chapters++;
      for (const comp of ch.comps ?? []) for (const ink of ['#ffffff', '#0f172a']) {
        try {
          const els = comp.make(ink);
          if (!els.length) bad.push(`${ch.id}/${comp.id}: empty`);
          for (const e of els) if ((e.type === 'path' && e.pts.some((v) => !Number.isFinite(v))) || (e.type === 'text' && ![e.x, e.y, e.w, e.h].every(Number.isFinite))) bad.push(`${ch.id}/${comp.id}: not a number`);
          n++;
        } catch (err) { bad.push(`${ch.id}/${comp.id}: ${err.message}`); }
      }
    }
    return { n, chapters, bad };
  });
  check('every chapter of every class has pieces, and every piece draws on dark and light boards', drawn.bad.length === 0 && drawn.chapters >= 70 && drawn.n >= 600, `${drawn.n / 2} pieces in ${drawn.chapters} chapters ${drawn.bad.slice(0, 5).join(' | ')}`);
  await shot('list');
  let total = 0, tilesSeen = 0;
  for (const cls of ['math-10', 'chem-11', '10']) {
    await openList();
    await page.click(`.spk-item[data-c="${cls}"]`);
    await page.waitForTimeout(200);
    const chs = await page.$$eval('.spk-item[data-ch]', (a) => a.map((x) => x.dataset.ch));
    check(`${cls}: chapters are ready`, chs.length >= 4, chs.join());
    if (cls === 'chem-11') await shot('chapters');
    for (const ch of chs) {
      await openList();
      if (await page.$(`.spk-item[data-c="${cls}"]`)) {
        await page.click(`.spk-item[data-c="${cls}"]`);
        await page.waitForTimeout(150);
      }
      await page.click(`.spk-item[data-ch="${ch}"]`);
      await page.waitForTimeout(400);
      await page.click('.sd-more');
      await page.waitForTimeout(400);
      const count = (await page.$$('.subj-panel .sp-tile')).length;
      tilesSeen += count;
      if (['math-c10-3', 'chem-11-4', 'phy-10-3'].includes(ch)) await shot(`sheet-${ch}`);
      for (let i = 0; i < count; i++) {
        if (!(await page.$('.subj-panel:not(.leaving)'))) {
          await page.waitForTimeout(250);
          await page.evaluate(() => document.querySelector('.sd-more').click());
          await page.waitForTimeout(350);
        }
        await page.evaluate(() => window.__teachly.store.setEls([]));
        const r = await page.evaluate((i) => { const t = document.querySelectorAll('.subj-panel:not(.leaving) .sp-tile')[i]; if (!t) return null; t.scrollIntoView({ block: 'center' }); const b = t.getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2]; }, i);
        if (!r) break;
        await page.waitForTimeout(60);
        await page.mouse.click(r[0], r[1]);
        await page.waitForTimeout(120);
        if ((await page.evaluate(() => window.__teachly.store.page.els.length)) > 0) total++;
      }
      await page.keyboard.press('Escape');
      await page.waitForTimeout(200);
    }
  }
  check('every piece of these classes goes onto the board', total === tilesSeen && total >= 100, `${total}/${tilesSeen}`);
  check('no page errors', errs.length === 0, errs.join(' | '));
  await b.close();
  finish();
})();
