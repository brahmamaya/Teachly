// The toolbar of a phone: the same size at the first start as at every later one, the same after a turn as when opened that
// way, and each button on the screen, also on a very narrow phone and with a page number in the thousands. (The first start
// made every window smaller than the later ones; on 320 px, or past page 1000, Menu stood outside the screen.)
const { chromium } = require('playwright');
const { check, finish } = require('./lib.cjs');
const url = process.env.URL || 'http://localhost:5173/';
(async () => {
  const b = await chromium.launch(), errs = [];
  const phone = async (w, h, quick = true) => {
    const p = await (await b.newContext({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true })).newPage();
    p.on('pageerror', (e) => errs.push(e.message));
    if (quick) await p.addInitScript(() => sessionStorage.setItem('teachly.quickStart', '1'));
    await start(p);
    return p;
  };
  const start = async (p) => { await p.goto(url); await p.waitForFunction(() => window.__teachly && window.teachly?.action); await p.waitForTimeout(900); };
  const look = (p) => p.evaluate(() => {
    const box = (e) => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.width, r.height].map(Math.round).join(); };
    const seen = [...document.querySelectorAll('.toolbars .toolbar button')].filter((e) => e.offsetWidth);
    return {
      size: getComputedStyle(document.documentElement).getPropertyValue('--ui'), rows: document.getElementById('app').classList.contains('tb-stacked') ? 2 : 1,
      bars: [...document.querySelectorAll('.toolbars .toolbar')].map(box).join(' '), buttons: seen.map((e) => e.dataset.tool || e.dataset.act || e.dataset.pop || e.className).join(),
      outside: seen.filter((e) => { const r = e.getBoundingClientRect(); return r.right > innerWidth + 1 || r.left < -1 || r.bottom > innerHeight + 1; }).map((e) => `${e.title || e.className} by ${Math.round(e.getBoundingClientRect().right - innerWidth)}px`).join(),
    };
  });
  const same = (a, c) => JSON.stringify(a) === JSON.stringify(c);
  await Promise.all([[360, 740], [412, 860], [740, 360]].map(async ([w, h]) => {
    const p = await phone(w, h, false), first = await look(p);
    await start(p);
    const second = await look(p);
    check(`${w}x${h}: the first start looks like the second`, same(first, second), `${first.size} ${first.bars} · ${second.size} ${second.bars}`);
    const side = await phone(h, w), opened = await look(side);
    await p.setViewportSize({ width: h, height: w });
    await p.waitForTimeout(1200);
    const turned = await look(p);
    check(`${w}x${h} turned: as if opened that way`, same(turned, opened), `${turned.size} ${turned.rows} ${turned.bars} · ${opened.size} ${opened.rows} ${opened.bars}`);
    await p.setViewportSize({ width: w, height: h });
    await p.waitForTimeout(1200);
    const back = await look(p);
    check(`${w}x${h} turned back: as before`, same(back, second), `${back.size} ${back.bars} · ${second.size} ${second.bars}`);
    await p.context().close();
    await side.context().close();
  }));
  await Promise.all([[320, 640], [360, 740], [412, 860], [740, 360]].map(async ([w, h]) => {
    const p = await phone(w, h), bad = [];
    for (const n of [1, 128, 1200]) for (const tool of ['pen', 'shape', 'select']) {
      await p.evaluate(([n, tool]) => { const { store } = window.__teachly, one = store.doc.pages[0]; store.commit(Array.from({ length: n }, (_, i) => ({ ...one, id: 'p' + i, els: [] })), n - 1); store.setTool({ tool }); }, [n, tool]);
      await p.waitForTimeout(250);
      const { outside } = await look(p);
      if (outside) bad.push(`${n} pages, ${tool}: ${outside}`);
    }
    check(`${w}x${h}: every button is on the screen, with 1, 128 and 1200 pages`, !bad.length, bad.join(' · '));
    await p.context().close();
  }));
  check('no page errors', !errs.length, errs.join(' | '));
  await b.close();
  finish();
})();
