// Pages panel: "New page" adds the new page right after the chosen page (owner, 29 Nov), and Expand is a small icon
// at the top left of the panel, next to the title.
const { chromium } = require('playwright');
const { check, finish } = require('./lib.cjs');
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 1180, height: 820 }, hasTouch: true })).newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(process.env.URL || 'http://localhost:5173/');
  await p.waitForTimeout(1800);
  await p.evaluate(() => { const { store } = window.__teachly; store.loadDoc({ version: 1, title: 'T', pages: ['a', 'b', 'c'].map((id) => ({ id, bg: '#ffffff', pattern: 'none', els: [] })) }); });
  await p.waitForTimeout(400);
  await p.tap('[data-act=pages]');
  await p.waitForTimeout(600);
  await p.tap('.page-thumb[data-i="0"]');
  await p.waitForTimeout(300);
  await p.tap('[data-pg=add]');
  await p.waitForTimeout(400);
  const r = await p.evaluate(() => { const { store } = window.__teachly; return { ids: store.doc.pages.map((x) => x.id), at: store.index }; });
  check('with page 1 chosen, New page goes right after it (as page 2) and opens', r.ids[0] === 'a' && r.ids[2] === 'b' && r.ids.length === 4 && r.at === 1, JSON.stringify(r));
  const pos = await p.evaluate(() => { const e = document.querySelector('.pages-head .pg-expand').getBoundingClientRect(), t = document.querySelector('.pages-head b').getBoundingClientRect(); return { left: e.right <= t.left + 1, top: Math.abs((e.top + e.bottom) / 2 - (t.top + t.bottom) / 2) < 6, old: !!document.querySelector('.pages-expand') }; });
  check('Expand is an icon at the top left, beside the title (no tab on the edge)', pos.left && pos.top && !pos.old, JSON.stringify(pos));
  check('no page errors', errs.length === 0, errs.join('|'));
  await b.close();
  finish();
})();
