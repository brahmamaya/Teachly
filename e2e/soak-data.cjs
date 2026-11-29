// (soak.cjs: a 60-page PDF lesson; this one: lots of handwritten notebooks.)
// Long use with a lot of data on a classroom board (lite path, 1920x1080, 4x slower CPU): a notebook of 60 pages full
// of writing plus 12 more notebooks; then a long session of writing, turning pages, undo, the library and zoom.
// Memory must not keep growing (after garbage collection), and nothing may freeze the board.
const { chromium } = require('playwright');
const { check, finish } = require('./lib.cjs');
const ROUNDS = Number(process.env.ROUNDS || 120);
(async () => {
  const b = await chromium.launch({ args: ['--js-flags=--expose-gc'] });
  const ctx = await b.newContext({ viewport: { width: 1920, height: 1080 }, hasTouch: true });
  const p = await ctx.newPage();
  await p.addInitScript(() => Object.defineProperty(navigator, 'hardwareConcurrency', { get: () => 2 }));
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(process.env.URL || 'http://localhost:5173/');
  await p.waitForTimeout(2000);
  await p.evaluate(async () => {
    const { store } = window.__teachly;
    const L = await import('/src/io/library.ts');
    const strokes = (n, seed) => Array.from({ length: n }, (_, i) => {
      const pts = []; const x = (i * 37 + seed * 13) % 1500, y = (i * 53 + seed * 7) % 850;
      for (let k = 0; k < 30; k++) pts.push(x + k * 4, y + Math.sin(k / 3 + i) * 10, 0.5);
      return { id: `s${seed}-${i}`, type: 'path', pts, style: 'pen', color: '#ffffff', size: 3, opacity: 1 };
    });
    for (let n = 0; n < 12; n++) await L.saveNotebook({ version: 1, title: 'Old lesson ' + n, pages: Array.from({ length: 10 }, (_, k) => ({ id: `o${n}-${k}`, bg: '#000000', pattern: 'none', els: strokes(150, n * 10 + k) })) });
    store.loadDoc({ version: 1, title: 'Big lesson', pages: Array.from({ length: 60 }, (_, k) => ({ id: 'b' + k, bg: '#000000', pattern: 'none', els: strokes(400, k) })) });
    await window.__teachly.autosave.saveNow();
  });
  await p.waitForTimeout(1500);
  const cdp = await ctx.newCDPSession(p);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  const heap = async () => { await p.evaluate(() => window.gc && window.gc()); await p.waitForTimeout(300); await p.evaluate(() => window.gc && window.gc()); return (await cdp.send('Runtime.getHeapUsage')).usedSize / 1048576; };
  await p.evaluate(() => {
    window.__long = 0;
    let last = performance.now();
    const f = (t) => { window.__long = Math.max(window.__long, t - last); last = t; requestAnimationFrame(f); };
    requestAnimationFrame(f);
  });
  const write = async () => {
    const x = 300 + Math.random() * 1200, y = 200 + Math.random() * 600;
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, id: 1 }] });
    for (let k = 1; k < 12; k++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + k * 8, y: y + Math.sin(k) * 10, id: 1 }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  };
  const turns = [];
  const step = async (i) => {
    const a = i % 6;
    if (a === 0) { const t = await p.evaluate(async () => { const s = window.__teachly.store; const t0 = performance.now(); s.goTo((s.index + 7) % s.doc.pages.length); await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); return performance.now() - t0; }); turns.push(t); }
    else if (a === 5 && i % 24 === 5) { await p.evaluate(() => window.teachly.library.show()); await p.waitForTimeout(700); await p.evaluate(() => window.teachly.library.close()); }
    else if (a === 4) await p.keyboard.press('Control+z');
    else await write();
    await p.waitForTimeout(60);
  };
  for (let i = 0; i < 24; i++) await step(i); // warm up (caches fill once)
  const h0 = await heap();
  await p.evaluate(() => (window.__long = 0));
  for (let i = 0; i < ROUNDS; i++) await step(i);
  const longest = await p.evaluate(() => window.__long);
  const h1 = await heap();
  for (let i = 0; i < ROUNDS; i++) await step(i);
  const h2 = await heap();
  turns.sort((a, b2) => a - b2);
  const p95 = turns[Math.floor(turns.length * 0.95)] ?? 0;
  console.log(`   heap ${h0.toFixed(1)} → ${h1.toFixed(1)} → ${h2.toFixed(1)} MB; longest frame ${Math.round(longest)} ms; page turn p95 ${Math.round(p95)} ms (${turns.length} turns)`);
  check('memory does not keep growing in a long session (second half adds under 8 MB)', h2 - h1 < 8, `${(h2 - h1).toFixed(1)} MB`);
  check('no freeze while working (longest frame under 400 ms on a 4x slower CPU)', longest < 400, `${Math.round(longest)} ms`);
  check('turning pages of a full notebook stays quick (p95 under 300 ms)', p95 < 300, `${Math.round(p95)} ms`);
  check('no page errors', errs.length === 0, errs.slice(0, 3).join('|'));
  await b.close();
  finish();
})();
