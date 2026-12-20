// The Graph window (Dec 2026 redesign): every kind of graph draws from its example, the maths box shows real powers,
// typing with the keypad works, sliders and "against" letters work, Put on board makes one piece that Edit graph
// opens again, and nothing is fetched from another site. Screenshots of each kind go to SHOTS (if set).
const { chromium } = require('playwright');
const { check, finish } = require('./lib.cjs');
const SHOTS = process.env.SHOTS;
(async () => {
  const b = await chromium.launch();
  const page = await (await b.newContext({ viewport: { width: 1366, height: 860 } })).newPage();
  const errs = [], outside = [];
  page.on('pageerror', (e) => errs.push(e.message));
  page.on('request', (r) => { const u = new URL(r.url()); if (!['localhost', '127.0.0.1'].includes(u.hostname) && !/^(data|blob):/.test(r.url())) outside.push(r.url()); });
  await page.goto(process.env.URL || 'http://localhost:5173/');
  await page.waitForTimeout(1500);
  await page.evaluate(() => localStorage.removeItem('teachly.graph3'));
  const open = async () => {
    await page.click('[data-pop=insert]');
    await page.waitForTimeout(300);
    await page.click('.pm-item[data-act=graph]');
    await page.waitForSelector('.gr-row math-field', { timeout: 8000 });
    await page.waitForTimeout(400);
  };
  await open();
  check('the maths box shows a real power (x²) in a superscript', await page.evaluate(() => !!document.querySelector('.gr-row math-field').shadowRoot.querySelector('.ML__msubsup, .ML__sup, [class*="sup"]')));
  const curvesOf = () => page.evaluate(() => document.querySelectorAll('.gr-row').length);
  // every example: it draws something and its row says what it is (no error)
  const tabs = await page.$$eval('[data-extab]', (els) => els.map((e) => e.textContent));
  for (let t = 0; t < tabs.length; t++) {
    await page.click(`[data-extab="${t}"]`);
    const n = await page.$$eval('.gr-exb', (els) => els.length);
    for (let i = 0; i < n; i++) {
      // keep one row: clear, then put the example in it
      await page.evaluate(() => { while (document.querySelectorAll('.gr-row').length > 1) document.querySelector('.gr-row:last-child .gr-x').click(); document.querySelector('.gr-row .gr-x').click(); });
      const label = await page.$$eval('.gr-exb', (els, i) => els[i].textContent, i);
      await page.click(`.gr-exb >> nth=${i}`);
      await page.waitForTimeout(250);
      const r = await page.evaluate(() => {
        const k = document.querySelector('.gr-kind');
        const c = document.querySelector('.gr-canvas');
        const x = c.getContext('2d');
        // count coloured pixels (the curve colours, not grey grid / white text)
        const d = x.getImageData(0, 0, c.width, c.height).data;
        let n = 0;
        for (let p = 0; p < d.length; p += 16) { const [r, g, bb] = [d[p], d[p + 1], d[p + 2]]; if (Math.max(r, g, bb) - Math.min(r, g, bb) > 60) n++; }
        return { kind: k.textContent, bad: k.classList.contains('bad'), n };
      });
      check(`${tabs[t]} · ${label}: drawn (${r.kind})`, !r.bad && r.n > (/^\(1/.test(label) ? 40 : 150), JSON.stringify(r));
      if (SHOTS && i === 0 || SHOTS && /Projectile|Ellipse|0 < y|sin 3θ|cos t/.test(label)) await page.screenshot({ path: `${SHOTS}/graph-${tabs[t]}-${i}.png`, clip: await page.$eval('.gr-panel', (e) => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; }) });
    }
  }
  // typing with the keypad: x, x², + 1 → y-less formula is read as y = x² + 1
  await page.evaluate(() => { document.querySelector('.gr-row .gr-x').click(); });
  await page.click('.gr-row math-field');
  for (const k of ['y', '=', 'x', 'x²', '+', '1']) await page.click(`.mk2[aria-label="${k}"]`);
  await page.waitForTimeout(300);
  const typed = await page.evaluate(() => ({ v: document.querySelector('.gr-row math-field').value, k: document.querySelector('.gr-kind').textContent }));
  check('keypad types y = x² + 1 into the box', /y=x\^2\+1/.test(typed.v.replace(/\s/g, '')) && typed.k === 'Parabola', JSON.stringify(typed));
  // a physics formula: v = u + at → v against t, with sliders u and a; choosing u across works
  await page.click('[data-extab="4"]');
  await page.evaluate(() => document.querySelector('.gr-row .gr-x').click());
  await page.click('.gr-exb >> nth=0');
  await page.waitForTimeout(300);
  const ph = await page.evaluate(() => ({ against: [...document.querySelectorAll('.gr-across button')].map((b) => b.textContent + (b.classList.contains('on') ? '*' : '')), sliders: [...document.querySelectorAll('.gr-slider')].map((s) => s.dataset.p) }));
  check('v = u + at: v against t, sliders a and u', ph.against.includes('t*') && ph.sliders.join() === 'a,u', JSON.stringify(ph));
  await page.click('.gr-across button:has-text("u")');
  await page.waitForTimeout(200);
  const ph2 = await page.evaluate(() => [...document.querySelectorAll('.gr-slider')].map((s) => s.dataset.p).join());
  check('choosing u across makes t a slider', ph2 === 'a,t', ph2);
  // slider number box changes the value
  await page.fill('[data-num="a"]', '3');
  await page.waitForTimeout(150);
  check('typing a slider value moves the slider', await page.$eval('[data-param="a"]', (e) => e.value) === '3');
  // play moves the value
  const before = await page.$eval('[data-param="a"]', (e) => +e.value);
  await page.click('[data-play="a"]');
  await page.waitForTimeout(500);
  await page.click('[data-play="a"]');
  check('▶ play moves the slider', (await page.$eval('[data-param="a"]', (e) => +e.value)) !== before);
  // put on board, then edit it
  await page.click('[data-put]');
  await page.waitForTimeout(700);
  const placed = await page.evaluate(() => { const els = window.__teachly.store.page.els; const p = els.find((e) => e.graph); return { n: els.length, group: !!p && els.every((e) => e.group === p.group), legend: els.some((e) => e.type === 'image'), rows: p?.graph.rows.length }; });
  check('Put on board: one grouped piece, with its equation as the legend and its recipe kept', placed.n > 5 && placed.group && placed.legend && placed.rows === 1, JSON.stringify(placed));
  check('the graph is chosen and shows Edit graph', await page.isVisible('[data-pact="editgraph"]'));
  await page.click('[data-pact="editgraph"]');
  await page.waitForSelector('.gr-row math-field', { timeout: 8000 });
  await page.waitForTimeout(300);
  check('Edit graph opens with the same equation', /v=u\+at/.test(await page.$eval('.gr-row math-field', (e) => e.value.replace(/\s/g, ''))));
  await page.click('[data-extab="1"]');
  await page.click('.gr-exb >> nth=0');
  await page.waitForTimeout(200);
  await page.click('[data-put]');
  await page.waitForTimeout(700);
  const upd = await page.evaluate(() => { const els = window.__teachly.store.page.els; const ps = els.filter((e) => e.graph); return { graphs: ps.length, rows: ps[0]?.graph.rows.length }; });
  check('Update on board replaces the old graph (one graph, now two rows)', upd.graphs === 1 && upd.rows === 2, JSON.stringify(upd));
  check('no page errors', errs.length === 0, errs.join('|'));
  check('nothing fetched from another site', outside.length === 0, outside.join(' '));
  await b.close();
  finish();
})();
