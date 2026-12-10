// Maths pieces: Menu ▸ Physics & Maths shapes lists the Maths classes too; every Maths chapter opens and every
// piece goes onto the board without errors.
const { chromium } = require('playwright');
const { check, finish } = require('./lib.cjs');
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1280, height: 800 } });
  await ctx.addInitScript(() => Object.defineProperty(navigator, 'hardwareConcurrency', { get: () => 8 }));
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  await page.goto('http://localhost:5173/');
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
  check('the list has Physics 11, 12 and Maths 9–10, 11–12', ['11', '12', '9-10', '11-12'].every((c) => classes.includes(c)), classes.join());
  await shot('list');
  let total = 0, tilesSeen = 0;
  for (const cls of ['9-10', '11-12']) {
    await openList();
    await page.click(`.spk-item[data-c="${cls}"]`);
    await page.waitForTimeout(200);
    const chs = await page.$$eval('.spk-item[data-ch]', (a) => a.map((x) => x.dataset.ch));
    check(`Maths ${cls}: chapters are ready`, chs.length >= 5, chs.join());
    if (cls === '9-10') await shot('chapters');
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
      if (['math-10-2', 'math-10-4', 'math-10-5', 'math-12-1', 'math-12-3'].includes(ch)) await shot(`sheet-${ch}`);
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
  check('every maths piece goes onto the board', total === tilesSeen && total >= 50, `${total}/${tilesSeen}`);
  check('no page errors', errs.length === 0, errs.join(' | '));
  await b.close();
  finish();
})();
