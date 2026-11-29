// NLM pieces with a string over a pulley: dragging the hanging block down pulls the other block along its side of
// the string by the same amount (owner's note: "if we move m2 downward, m1 should slide along the plane"). The string
// stays joined to both blocks; the wedge, pulley and the rest stay put. Also: the catalogue has only the kept pieces.
const { chromium } = require('playwright');
const { check, finish } = require('./lib.cjs');
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 1366, height: 900 } })).newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(process.env.URL || 'http://localhost:5173/');
  await p.waitForTimeout(1800);
  const ids = await p.evaluate(async () => (await import('/src/subjects/nlm.ts')).NLM_COMPONENTS.map((c) => c.id));
  const keep = ['ground', 'wall', 'ceil', 'rope', 'b1', 'b2', 'bb', 'b12', 'cart', 'elev', 'sp', 'spu', 'spw', 'spv', 'sp2', 'p0', 'pw', 'atw', 'tab', 'ptwo', 'w30', 'mk', 'mkr', 'mkp', 'mkb'];
  check('the catalogue has exactly the kept pieces (plus the elevator)', ids.length === keep.length && keep.every((k) => ids.includes(k)), ids.join(','));
  for (const id of ['ptwo', 'atw', 'tab']) {
    const r = await p.evaluate(async (id) => {
      const { store } = window.__teachly;
      const { NLM_COMPONENTS } = await import('/src/subjects/nlm.ts');
      const { translateEl } = await import('/src/geometry.ts');
      store.commit([{ ...store.page, els: [], bg: '#000000' }], 0);
      const c = NLM_COMPONENTS.find((x) => x.id === id);
      const g = 'g' + id;
      const [cx, cy] = window.teachly.board.toWorld(683, 430);
      store.addEls(c.make('#ffffff').map((e) => ({ ...translateEl(e, cx, cy), group: g })));
      store.setTool({ tool: 'select' });
      const els = store.page.els;
      const box = (role) => { const e = els.find((x) => x.mech === role && x.type === 'path'); const xs = [], ys = []; for (let i = 0; i < e.pts.length; i += 3) { xs.push(e.pts[i]); ys.push(e.pts[i + 1]); } return [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2]; };
      const still = els.filter((e) => !e.mech).map((e) => JSON.stringify(e.pts ?? [e.x, e.y]));
      return { a: box('a'), b: box('b'), bs: window.teachly.board.toScreen(...box('b')), still };
    }, id);
    // drag the hanging block m2 down by 60 screen px
    await p.mouse.move(r.bs[0], r.bs[1]);
    await p.mouse.down();
    for (let i = 1; i <= 6; i++) await p.mouse.move(r.bs[0], r.bs[1] + i * 10);
    await p.mouse.up();
    await p.waitForTimeout(200);
    const after = await p.evaluate(() => {
      const els = window.__teachly.store.page.els;
      const box = (role) => { const e = els.find((x) => x.mech === role && x.type === 'path'); const xs = [], ys = []; for (let i = 0; i < e.pts.length; i += 3) { xs.push(e.pts[i]); ys.push(e.pts[i + 1]); } return [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2]; };
      const rope = els.find((e) => e.mech === 'rope').pts;
      return { a: box('a'), b: box('b'), still: els.filter((e) => !e.mech).map((e) => JSON.stringify(e.pts ?? [e.x, e.y])), rope0: [rope[0], rope[1]], ropeN: [rope[rope.length - 3], rope[rope.length - 2]] };
    });
    const db = Math.hypot(after.b[0] - r.b[0], after.b[1] - r.b[1]), da = Math.hypot(after.a[0] - r.a[0], after.a[1] - r.a[1]);
    check(`${id}: dragging m₂ down moves it down`, after.b[1] - r.b[1] > 20, JSON.stringify({ from: r.b, to: after.b }));
    check(`${id}: m₁ moves by the same amount along its side of the string`, Math.abs(da - db) < 1.5, `m₁ ${da.toFixed(1)}, m₂ ${db.toFixed(1)}`);
    check(`${id}: the wedge / table / pulley stay where they are`, JSON.stringify(after.still) === JSON.stringify(r.still), '');
  }
  check('no page errors', errs.length === 0, errs.join('|'));
  await b.close();
  finish();
})();
