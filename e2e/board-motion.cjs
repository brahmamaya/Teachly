// Board motion: a held rough circle melts into the clean shape; a quick flick in slide mode keeps the board gliding
// a little (a stopped drag does not, a new touch stops it); a page turn slides; Settings ▸ Animations off stops it all.
const { chromium } = require('playwright');
const { check, finish } = require('./lib.cjs');
(async () => {
  const b = await chromium.launch();
  const page = await (await b.newContext({ viewport: { width: 1194, height: 834 }, hasTouch: true })).newPage();
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'hardwareConcurrency', { get: () => 8 }); // not a classroom (lite) board
    try { localStorage.setItem('teachly.settings', JSON.stringify({ ...JSON.parse(localStorage.getItem('teachly.settings') || '{}'), holdShapes: true })); } catch {}
  });
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  await page.goto(process.env.URL || 'http://localhost:5173/'); await page.waitForTimeout(1600);
  await page.click('[data-tool=pen]'); await page.waitForTimeout(200); await page.mouse.click(900, 150); await page.waitForTimeout(200);
  // a rough circle, then the pen held still: the shape appears with a short fade (the overlay keeps animating)
  await page.mouse.move(500, 300); await page.mouse.down();
  for (let i = 0; i <= 40; i++) { const a = (i / 40) * Math.PI * 2; await page.mouse.move(500 + Math.cos(a) * 120 - 120 + (i % 3) * 3, 300 + Math.sin(a) * 100 + (i % 2) * 4); }
  // the overlay's ink, frame by frame while the pen is held: empty, then a few frames in between (the fade), then steady
  const sums = await page.evaluate(() => new Promise((res) => {
    const c = document.querySelector('.layer.overlay'), g = c.getContext('2d'), out = [], t0 = performance.now();
    const f = () => { const d = g.getImageData(0, 0, c.width, c.height).data; let s = 0; for (let i = 3; i < d.length; i += 16) s += d[i]; out.push(s); if (performance.now() - t0 < 1400) requestAnimationFrame(f); else res(out); };
    f();
  }));
  await page.mouse.up(); await page.waitForTimeout(300);
  const fin = sums[sums.length - 1], first = sums.findIndex((v) => Math.abs(v - sums[0]) > fin * 0.05);
  const between = first < 0 ? 0 : new Set(sums.slice(first).filter((v) => Math.abs(v - fin) > fin * 0.03)).size;
  const fading = between >= 3;
  check('holding the pen turns the circle into a shape', (await page.evaluate(() => window.__teachly.store.page.els.some((e) => e.style === 'shape'))));
  check('the rough line fades into the shape (frames in between)', fading, `${between} frames`);
  // a flick in slide mode
  await page.click('[data-act=slide]'); await page.waitForTimeout(300);
  const cx = () => page.evaluate(() => window.__teachly.store.camera.x);
  const flick = async () => { await page.mouse.move(800, 400); await page.mouse.down(); for (let i = 1; i <= 8; i++) { await page.mouse.move(800 - i * 30, 400); await page.waitForTimeout(8); } await page.mouse.up(); };
  await flick(); const x0 = await cx(); await page.waitForTimeout(200); const x1 = await cx(); await page.waitForTimeout(1500); const x2 = await cx(); await page.waitForTimeout(300);
  check('a flick keeps the board gliding after the finger lifts', x1 > x0 + 1, `${x0} → ${x1}`);
  check('the glide comes to rest', Math.abs((await cx()) - x2) < 0.5);
  await page.mouse.move(600, 400); await page.mouse.down(); for (let i = 1; i <= 6; i++) { await page.mouse.move(600 - i * 10, 400); await page.waitForTimeout(30); } await page.waitForTimeout(200); await page.mouse.up();
  const y0 = await cx(); await page.waitForTimeout(300);
  check('a drag that stopped before lifting does not glide', y0 === (await cx()));
  await flick(); await page.waitForTimeout(80); await page.mouse.down(); const z0 = await cx(); await page.waitForTimeout(300);
  check('a new touch stops the glide', z0 === (await cx())); await page.mouse.up();
  await page.click('[data-act=slide]'); await page.waitForTimeout(300);
  await page.click('[data-act=next]'); await page.waitForTimeout(30);
  check('a page turn slides (animations on)', !!(await page.$('.fx-ghost')));
  await page.waitForTimeout(500);
  // Settings ▸ Animations off
  await page.click('[data-pop=menu]'); await page.waitForTimeout(500);
  await page.evaluate(() => { const d = document.querySelector('[data-set=motion]')?.closest('details'); if (d) d.open = true; });
  await page.waitForTimeout(200);
  check('the Animations switch is in Settings, on', await page.isChecked('[data-set=motion]'));
  await page.click('label:has([data-set=motion])'); await page.waitForTimeout(200);
  check('turning it off sets the page calm', await page.evaluate(() => document.documentElement.classList.contains('no-anim') && window.__teachly.store.settings.motion === false));
  await page.keyboard.press('Escape'); await page.mouse.click(1000, 300); await page.waitForTimeout(400);
  await page.click('[data-act=prev]'); await page.waitForTimeout(30);
  check('animations off: the page changes at once (no sliding copy)', !(await page.$('.fx-ghost')));
  check('no page errors', !errs.length, errs.join(' | '));
  await b.close();
  finish();
})();
