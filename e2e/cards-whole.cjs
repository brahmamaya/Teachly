// The cards on the board (timer, scoreboard, poll, calculator, picker, magnifier) are whole on the screen: opened again
// as "Big", with more teams, opened from the small pill in a corner, and after the phone or tablet was turned; and they
// follow the finger exactly, also when Big. (Big was drawn past the edge of a board and ran 1.5 times as fast as the finger.)
const { chromium } = require('playwright');
const { check, finish } = require('./lib.cjs');
(async () => {
  const b = await chromium.launch();
  const url = process.env.URL || 'http://localhost:5173/';
  const one = async ([w, h]) => {
    const said = [], at = `${w}x${h}`;
    const ctx = await b.newContext({ viewport: { width: w, height: h }, hasTouch: true });
    await ctx.addInitScript(() => { sessionStorage.setItem('teachly.quickStart', '1'); if (!localStorage.getItem('teachly.settings')) localStorage.setItem('teachly.settings', JSON.stringify({ welcomeDone: true })); });
    const p = await ctx.newPage(), errs = [];
    p.on('pageerror', (e) => errs.push(e.message));
    const fresh = async () => { await p.goto(url); await p.waitForFunction(() => window.__teachly && window.teachly?.action); await p.waitForTimeout(300); };
    const act = (a) => p.evaluate((x) => window.teachly.action(x), a);
    const rect = (s) => p.evaluate((s) => { const q = document.querySelector(`${s}:not(.leaving)`)?.getBoundingClientRect(); return q && { x: q.left, y: q.top, r: q.right, b: q.bottom, w: innerWidth, h: innerHeight }; }, s);
    const whole = (q) => !!q && q.x >= -1 && q.y >= -1 && q.r <= q.w + 1 && q.b <= q.h + 1;
    const say = (q) => (q ? `${Math.round(q.x)},${Math.round(q.y)}..${Math.round(q.r)},${Math.round(q.b)} of ${q.w}x${q.h}` : 'not there');
    const drag = async (s, dx, dy) => {
      const a = await rect(s.split(' ')[0]);
      const g = await p.evaluate((s) => { const q = document.querySelector(s).getBoundingClientRect(); return [q.left + q.width * (s.includes('tm-ring') ? 0.5 : 0.5), q.top + q.height / 2]; }, s);
      await p.mouse.move(...g); await p.mouse.down(); await p.mouse.move(g[0] + dx / 2, g[1] + dy / 2); await p.mouse.move(g[0] + dx, g[1] + dy, { steps: 4 });
      const c = await rect(s.split(' ')[0]);
      await p.mouse.up();
      return [Math.round(c.x - a.x), Math.round(c.y - a.y)];
    };
    for (const [name, a, card, big, handle] of [['timer', 'timer', '.tmr', '[data-a=big]', '.tm-ring'], ['scoreboard', 'score', '.sb2-panel', '[data-big]', '.panel-head']]) {
      await fresh();
      await act(a); await p.waitForSelector(card); await p.waitForTimeout(500);
      await p.click(`${card} ${big}`); await p.waitForTimeout(200);
      const now = await rect(card);
      await fresh();
      await act(a); await p.waitForSelector(card); await p.waitForTimeout(600);
      const again = await rect(card);
      said.push([`${at}: the ${name} made Big, and opened again as Big, is whole on the screen`, whole(now) && whole(again), `${say(now)} / ${say(again)}`]);
      const go = again.x > 30 ? -20 : 0; // (on a phone it is as wide as the screen)
      const [dx, dy] = await drag(`${card} ${handle}`, go, again.y > 40 ? -16 : 16);
      said.push([`${at}: the Big ${name} follows the finger exactly`, Math.abs(dx - go) <= 2 && Math.abs(Math.abs(dy) - 16) <= 2, `${dx},${dy} for ${go},±16`]);
    }
    for (let k = 0; k < 4; k++) { await p.click('.sb2-panel .sb2-bar [data-add]'); await p.waitForTimeout(60); }
    await p.waitForTimeout(250);
    let q = await rect('.sb2-panel');
    said.push([`${at}: six teams in the Big scoreboard, still whole`, whole(q), say(q)]);
    // put partly outside on purpose: there it stays, also when it changes its size
    const h0 = q;
    await drag('.sb2-panel .panel-head', w - q.r + Math.round((q.r - q.x) / 3), 0);
    const out = await rect('.sb2-panel');
    await p.evaluate(() => { const b = document.querySelector('.sb2-panel .sb2-bar'); for (let k = 0; k < 4; k++) (b.isConnected ? b : document.querySelector('.sb2-panel .sb2-bar')).querySelectorAll('button')[1].click(); });
    await p.waitForTimeout(250);
    q = await rect('.sb2-panel');
    said.push([`${at}: a scoreboard put partly outside stays there when it changes its size`, out.r > w + 20 && Math.abs(q.x - out.x) < 2 && q.b - q.y < h0.b - h0.y - 20, `${say(out)} -> ${say(q)}`]);
    // the small pill of the timer, carried to the bottom right corner, opens whole
    await fresh();
    await act('timer'); await p.waitForSelector('.tmr'); await p.waitForTimeout(400);
    await p.click('.tmr [data-a=mini]'); await p.waitForTimeout(200);
    const m = await rect('.tmr');
    await drag('.tmr .tm-ring', w - m.r - 6, h - m.b - 6);
    await p.waitForTimeout(100);
    await p.click('.tmr .tm-ring'); await p.waitForTimeout(300);
    q = await rect('.tmr');
    said.push([`${at}: the timer opened from its small pill in the corner is whole`, whole(q) && !(await p.$('.tmr.mini')), say(q)]);
    // turned: everything that was at the right or the bottom comes back
    for (const a of ['calc', 'poll', 'magnifier']) { await act(a); await p.waitForTimeout(350); }
    await p.setViewportSize({ width: h, height: w }); await p.waitForTimeout(700);
    const t = [];
    for (const s of ['.tmr', '.calc-panel', '.qtimer.poll', '.magnifier']) { const r = await rect(s); if (!whole(r)) t.push(`${s} ${say(r)}`); }
    said.push([`${at} turned to ${h}x${w}: timer, calculator, poll and magnifier are whole`, !t.length, t.join(' · ')]);
    said.push([`${at}: no page errors`, !errs.length, errs.join(' | ')]);
    await ctx.close();
    return said;
  };
  for (const said of await Promise.all([[1920, 1080], [1366, 768], [820, 1180], [412, 860], [360, 640]].map(one))) for (const s of said) check(...s);
  await b.close();
  finish();
})();
