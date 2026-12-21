// The hang recorder: when the app stops answering, the Check writing speed card lists it with the work that was
// running then (kept only on the device), and Clear list empties it.
const { chromium } = require('playwright');
const { check, finish } = require('./lib.cjs');
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(process.env.URL || 'http://localhost:5173/');
  await p.waitForTimeout(1800);
  // a 1.6 s stall while "saving"
  await p.evaluate(async () => {
    const { doing } = await import('/src/hangs.ts');
    await doing('saving', async () => { const t = performance.now(); while (performance.now() - t < 1600); });
  });
  await p.waitForTimeout(2500);
  const kept = await p.evaluate(() => JSON.parse(localStorage.getItem('pn.hangs') || '[]'));
  check('the stall is recorded with what was running', kept.length >= 1 && kept[0].ms >= 1400 && kept[0].during.includes('saving'), JSON.stringify(kept));
  await p.evaluate(() => import('/src/ui/speedcheck.ts').then((m) => m.speedCheck(document.querySelector('#app') || document.body, window.teachly.board)));
  await p.waitForSelector('.speed-card .sp-hangs li', { timeout: 10000 });
  const text = await p.textContent('.speed-card .sp-hangs');
  check('the card lists it', /saving/.test(text) && /1\.\d s/.test(text), text);
  await p.click('[data-sp-clear]');
  check('Clear list empties it', (await p.evaluate(() => localStorage.getItem('pn.hangs'))) === null);
  // a fresh start shows nothing when nothing hung
  await p.reload();
  await p.waitForTimeout(3000);
  check('no hang recorded on a normal start', (await p.evaluate(() => JSON.parse(localStorage.getItem('pn.hangs') || '[]').length)) === 0);
  check('no page errors', errs.length === 0, errs.join('\n'));
  await b.close();
  finish();
})();
