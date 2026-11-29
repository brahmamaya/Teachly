// Rename a notebook from the list: ⋯ ▸ Rename opens the app's own name box (it used the browser's prompt, which looked
// foreign on an iPad and in the Android app); the new name shows on the card and stays after a reload.
const { chromium } = require('playwright');
const { check, finish } = require('./lib.cjs');
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 1024, height: 700 } })).newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  let native = false;
  p.on('dialog', async (d) => { native = true; await d.dismiss(); });
  const url = process.env.URL || 'http://localhost:5173/';
  await p.goto(url);
  await p.waitForTimeout(1800);
  const openLib = async () => {
    await p.click('[data-pop=menu]');
    await p.waitForTimeout(400);
    await p.click('.pop-menu [data-act=library]');
    await p.waitForTimeout(1000);
  };
  await openLib();
  const card = '.nb-card.current';
  await p.click(`${card} .nb-more`);
  await p.waitForTimeout(300);
  await p.click(`${card} .nb-act[data-lib=rename]`);
  await p.waitForTimeout(500);
  check('Rename opens the app\'s own name box (no browser prompt)', !!(await p.$('.sv-input')) && !native);
  await p.fill('.sv-input', 'Physics Class 11');
  await p.keyboard.press('Enter');
  await p.waitForTimeout(800);
  check('the new name shows on the card', (await p.textContent(`${card} .nb-title`))?.trim() === 'Physics Class 11');
  await p.reload();
  await p.waitForTimeout(1800);
  await openLib();
  check('the new name stays after a reload', (await p.textContent(`${card} .nb-title`))?.trim() === 'Physics Class 11');
  check('no page errors', errs.length === 0, errs.join('|'));
  await b.close();
  finish();
})();
