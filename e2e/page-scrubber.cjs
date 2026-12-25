// Page scrubber: slide on "1 / 30" in the bar to run through pages (a bubble shows the page and its picture); let go
// to open it. A tap on it changes nothing.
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
  await page.evaluate(() => { const { store } = window.__teachly; const p = store.doc.pages[0]; store.commit(Array.from({ length: 30 }, (_, i) => ({ ...p, id: 'q' + i, tag: i === 9 ? 'Chapter 2' : undefined, els: [{ id: 't' + i, type: 'text', text: 'Page ' + (i + 1), color: '#fff', fontSize: 120, x: 500, y: 350, w: 600, h: 150, rot: 0 }] })), 0); store.goTo(0); });
  await page.waitForTimeout(400);
  // (the bar slides in when the logo has gone: wait until it stands still)
  let l = null;
  for (let i = 0, was = ''; i < 40; i++) { l = await (await page.$('.page-label')).boundingBox(); if (JSON.stringify(l) === was) break; was = JSON.stringify(l); await page.waitForTimeout(150); }
  const x = l.x + l.width / 2, y = l.y + l.height + 6; // (a finger rarely lands on the small letters themselves)
  await page.mouse.click(x, y);
  await page.waitForTimeout(200);
  check('a tap on the page number changes nothing', (await page.evaluate(() => window.__teachly.store.index)) === 0);
  await page.mouse.move(x, y);
  await page.mouse.down();
  for (let i = 1; i <= 10; i++) await page.mouse.move(x + i * 10, y);
  await page.waitForTimeout(400);
  const bub = await page.evaluate(() => { const b = document.querySelector('.scrub-bubble'); return b && { text: b.textContent, img: !!b.querySelector('img').getAttribute('src') }; });
  check('sliding shows a bubble with the page and its name', !!bub && bub.text.includes('Page 10') && bub.text.includes('Chapter 2'), JSON.stringify(bub));
  check('…and its picture once the finger rests', !!bub?.img);
  check('the number in the bar follows', (await page.textContent('.page-label')).trim() === '10 / 30');
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT + '-scrub.png' });
  check('the page is not opened yet', (await page.evaluate(() => window.__teachly.store.index)) === 0);
  await page.mouse.up();
  await page.waitForTimeout(500);
  check('letting go opens that page', (await page.evaluate(() => window.__teachly.store.index)) === 9);
  check('the bubble goes away', !(await page.$('.scrub-bubble')));
  check('no page errors', errs.length === 0, errs.join('|'));
  // a phone has two rows of buttons: the bubble and "back to page 3" clear both of them, whichever edge the bar is at
  for (const [w, h] of [[412, 860], [860, 412]]) for (const tbPos of ['bottom', 'top']) {
    const p = await (await b.newContext({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true })).newPage();
    p.on('pageerror', (e) => errs.push(e.message));
    await p.addInitScript((pos) => { sessionStorage.setItem('teachly.quickStart', '1'); localStorage.setItem('teachly.settings', JSON.stringify({ welcomeDone: true, tbPos: pos })); }, tbPos);
    await p.goto(process.env.URL || 'http://localhost:5173/');
    await p.waitForFunction(() => window.__teachly && window.teachly?.action);
    await p.waitForTimeout(900);
    await p.evaluate(() => { const { store } = window.__teachly; for (let i = 0; i < 9; i++) store.addPage(); store.goTo(2); });
    await p.waitForTimeout(200);
    await p.evaluate(() => window.__teachly.store.goTo(7));
    await p.waitForTimeout(400);
    const clear = (sel) => p.evaluate((q) => { const e = document.querySelector(q); if (!e) return 'not there'; const r = e.getBoundingClientRect(); const rows = [...document.querySelectorAll('.toolbars .toolbar')].map((t) => t.getBoundingClientRect()); return r.top >= 0 && r.bottom <= innerHeight && rows.every((t) => r.bottom <= t.top || r.top >= t.bottom) ? 'clear' : `${Math.round(r.top)}-${Math.round(r.bottom)} over ${rows.map((t) => `${Math.round(t.top)}-${Math.round(t.bottom)}`)}`; }, sel);
    const pill = await clear('.back-pill'), box = await (await p.$('.page-label')).boundingBox();
    await p.mouse.move(box.x + 10, box.y + 8); await p.mouse.down();
    for (let i = 1; i <= 6; i++) await p.mouse.move(box.x + 10 - i * 12, box.y + 8);
    await p.waitForTimeout(300);
    const bubble = await clear('.scrub-bubble');
    await p.mouse.up();
    check(`phone ${w}x${h}, buttons at the ${tbPos}: the back pill and the bubble are not behind them`, pill === 'clear' && bubble === 'clear', `${pill} · ${bubble}`);
    await p.context().close();
  }
  check('no page errors on the phone', errs.length === 0, errs.join('|'));
  await b.close();
  finish();
})();
