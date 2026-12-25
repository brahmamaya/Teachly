// The Pages panel of a big notebook opens at the open page, goes along when pages are turned, and draws only the pictures near it. (On a board with a browser
// before Chrome 88 the cards had no height until their picture came: all the pictures were drawn at once, and the open page
// was far out of view.) Run it with old-browser.cjs too.
const { chromium } = require('playwright');
const { check, finish } = require('./lib.cjs');
(async () => {
  const b = await chromium.launch(), errs = [];
  await Promise.all([['a board', 1920, 1080, false], ['a tablet', 1194, 834, false], ['a phone', 412, 860, true]].flatMap((d) => [[...d, 75], [...d, 300]]).map(async ([name, w, h, isMobile, n]) => {
    const p = await (await b.newContext({ viewport: { width: w, height: h }, hasTouch: true, isMobile })).newPage();
    p.on('pageerror', (e) => errs.push(e.message));
    await p.addInitScript(() => { sessionStorage.setItem('teachly.quickStart', '1'); localStorage.setItem('teachly.settings', JSON.stringify({ welcomeDone: true })); });
    await p.goto(process.env.URL || 'http://localhost:5173/');
    await p.waitForFunction(() => window.__teachly && window.teachly?.action);
    await p.waitForTimeout(600);
    await p.evaluate((n) => { const { store } = window.__teachly, one = store.doc.pages[0]; store.commit(Array.from({ length: n }, (_, i) => ({ ...one, id: 'p' + i, els: [{ id: 't' + i, type: 'text', text: 'Page ' + (i + 1), color: '#fff', fontSize: 90, x: 200, y: 300 }] })), n - 20); }, n);
    await p.waitForTimeout(200);
    const look = () => p.evaluate(() => {
      const list = document.querySelector('.pages-list'), l = list.getBoundingClientRect(), r = list.querySelector('.page-thumb.on')?.getBoundingClientRect();
      const cards = [...list.querySelectorAll('.page-thumb')], sizes = new Set(cards.map((c) => Math.round(c.getBoundingClientRect().height)));
      return { seen: !!r && r.height > 30 && r.top > l.top - 2 && r.bottom < l.bottom + 2, pictures: cards.filter((c) => c.querySelector('img').getAttribute('src')).length, heights: [...sizes].join() };
    });
    for (const cols of [2, 1]) {
      await p.click(cols === 2 ? '[data-act=pages]' : '[data-pg=cols]');
      await p.waitForTimeout(250);
      const at = await look();
      await p.waitForTimeout(2200);
      const then = await look();
      check(`${name}, ${n} pages, ${cols} in a row: the open page is in view, at once and once the pictures are there`, at.seen && then.seen, JSON.stringify([at, then]));
      check(`${name}, ${n} pages, ${cols} in a row: only the pictures near it are drawn`, then.pictures > 2 && then.pictures <= 60 && !/,/.test(then.heights), JSON.stringify(then));
    }
    // all pages, over the whole screen: also there the open page is in view
    await p.click('[data-pg=expand]');
    await p.waitForTimeout(1500);
    const all = await p.evaluate(() => { const g = document.querySelector('.pgs-grid'), l = g.getBoundingClientRect(), r = g.querySelector('.pgs-card.sel')?.getBoundingClientRect(); return { seen: !!r && r.height > 30 && r.top > l.top - 2 && r.bottom < l.bottom + 2, open: r && [r.top, r.bottom].map(Math.round), view: [l.top, l.bottom].map(Math.round) }; });
    check(`${name}, ${n} pages, all pages: the open page is in view`, all.seen, JSON.stringify(all));
    await p.click('.pgs [data-pg=close]');
    await p.waitForTimeout(500);
    if (!(await p.$('.pages-panel:not(.leaving)'))) { await p.click('[data-act=pages]'); await p.waitForTimeout(400); }
    // turning pages with the panel open: the list goes along; scrolled away by hand, it stays there while the page is written on
    await p.evaluate((n) => window.__teachly.store.goTo(n - 60), n);
    await p.waitForTimeout(500);
    const turned = await look();
    check(`${name}, ${n} pages: another page is opened, the list goes along`, turned.seen, JSON.stringify(turned));
    const top = () => p.evaluate(() => Math.round(document.querySelector('.pages-list').scrollTop));
    if (n > 80) {
      await p.evaluate(() => (document.querySelector('.pages-list').scrollTop -= 1500));
      await p.waitForTimeout(400);
      const was = await top();
      await p.evaluate(() => window.__teachly.store.addEls([{ id: 'new', type: 'path', pts: [300, 300, 0.5, 500, 360, 0.5], style: 'pen', color: '#fff', size: 4, opacity: 1 }]));
      await p.waitForTimeout(1500);
      check(`${name}, ${n} pages: scrolled away by hand, the list stays there after a line is written`, Math.abs((await top()) - was) < 3, `${was} -> ${await top()}`);
    }
    await p.context().close();
  }));
  check('no page errors', !errs.length, errs.join(' | '));
  await b.close();
  finish();
})();
