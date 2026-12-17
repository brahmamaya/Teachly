// My notebooks side panel: the measured iPad sidebar look (rows 50 px high with no gap, a pill for the chosen one,
// panel 318 px wide) and a button that hides / shows the list.
const { chromium } = require('playwright');
const { check, finish } = require('./lib.cjs');
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1194, height: 834 }, hasTouch: true });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  await page.goto(process.env.URL || 'http://localhost:5173/');
  await page.waitForTimeout(1600);
  await page.click('[data-pop=menu]');
  await page.waitForTimeout(300);
  await page.click('.gn-row[data-act=library]');
  await page.waitForTimeout(1000);
  const g = await page.evaluate(() => {
    const r = (e) => { const x = e.getBoundingClientRect(); return { w: Math.round(x.width), h: Math.round(x.height), t: Math.round(x.top) }; };
    const items = [...document.querySelectorAll('.lib-side .ls-item')].slice(0, 3).map(r);
    const on = getComputedStyle(document.querySelector('.ls-item.on'));
    return { side: r(document.querySelector('.lib-side')), items, radius: on.borderTopLeftRadius, bg: on.backgroundColor, size: on.fontSize, weight: on.fontWeight, color: on.color };
  });
  check('the panel is 318 px wide', g.side.w === 318, JSON.stringify(g.side));
  check('rows are 50 px high and touch each other (no gap; owner, 2026-12-17)', g.items.every((i) => i.h === 50) && g.items[1].t - g.items[0].t === 50 && g.items[2].t - g.items[1].t === 50, JSON.stringify(g.items));
  check('the chosen row is a pill (25 px corners) in soft see-through white', g.radius === '25px' && g.bg === 'rgba(255, 255, 255, 0.1)', `${g.radius} ${g.bg}`);
  check('type is 16.5 px light (400) soft white Figtree (owner, 2026-12-17: smoother and lighter; font kept on the device)', g.size === '16.5px' && g.weight === '400' && /^rgba?\(255, 255, 255(, 0\.9)?\)$/.test(g.color) && (await page.evaluate(() => document.fonts.check('17px Figtree') && getComputedStyle(document.querySelector('.ls-item')).fontFamily.startsWith('Figtree'))), `${g.size} ${g.weight} ${g.color}`);
  await page.click('.lib-side .ls-toggle');
  await page.waitForTimeout(700);
  check('the button at the top of the panel hides the list', !(await page.isVisible('.lib-side')) && (await page.isVisible('.lib-showside')));
  await page.click('.lib-showside');
  await page.waitForTimeout(700);
  check('and a button next to the title brings it back', (await page.isVisible('.lib-side')) && !(await page.isVisible('.lib-showside')));
  await page.click('.ls-item[data-v="trash"]');
  await page.waitForTimeout(400);
  check('choosing Trash still works', (await page.textContent('.lib-title')) === 'Trash');
  check('no page errors', errs.length === 0, errs.join('|'));
  await b.close();
  finish();
})();
