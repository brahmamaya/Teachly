// UI set 2: the "back to page N" pill after a jump, the colour picker (dropper), and the pen's sample line.
const { chromium } = require('playwright');
const { check, finish } = require('./lib.cjs');
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1280, height: 800 } });
  await ctx.addInitScript(() => Object.defineProperty(navigator, 'hardwareConcurrency', { get: () => 8 }));
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  await page.goto('http://localhost:5173/');
  await page.waitForTimeout(1500);
  const shot = (n) => process.env.SHOT && page.screenshot({ path: `${process.env.SHOT}-${n}.png` });

  // --- back pill
  await page.evaluate(() => { const s = window.__teachly.store; for (let i = 0; i < 6; i++) s.addPage(); s.goTo(1); });
  await page.waitForTimeout(300);
  await page.evaluate(() => { document.querySelector('.back-pill')?.remove(); window.__teachly.store.goTo(2); });
  await page.waitForTimeout(300);
  check('no pill after a one-page step', !(await page.$('.back-pill')));
  await page.evaluate(() => window.__teachly.store.goTo(1));
  await page.waitForTimeout(300);
  await page.evaluate(() => window.__teachly.store.goTo(5));
  await page.waitForTimeout(500);
  const pill = await page.$eval('.back-pill', (e) => e.textContent).catch(() => null);
  check('a jump of several pages offers the way back', pill === 'Page 2', String(pill));
  await shot('back');
  await page.click('.back-pill');
  await page.waitForTimeout(700);
  check('tapping it goes back', (await page.evaluate(() => window.__teachly.store.index)) === 1);
  const pill2 = await page.$eval('.back-pill', (e) => e.textContent).catch(() => null);
  check('…and then offers the page you came from (two pages one tap apart)', pill2 === 'Page 6', String(pill2));

  // --- pen tray sample line
  await page.evaluate(() => window.__teachly.store.setTool({ tool: 'pen', color: '#ff0000', size: 6 }));
  await page.click('.toolbars [data-tool=pen]');
  await page.waitForTimeout(250);
  if (!(await page.$('.pt-prev'))) { await page.click('.toolbars [data-tool=pen]'); await page.waitForTimeout(400); }
  const look = await page.$eval('.pt-prev path', (p) => [p.getAttribute('stroke'), p.getAttribute('stroke-width')]).catch(() => null);
  check('the pen tray shows a sample line in the pen colour', !!look && look[0] === '#ff0000', JSON.stringify(look));
  await page.$eval('#pen-size', (el) => { el.value = '20'; el.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.waitForTimeout(100);
  const w2 = await page.$eval('.pt-prev path', (p) => Number(p.getAttribute('stroke-width')));
  check('…and it follows the size slider live', w2 > 10, String(w2));
  await shot('tray');

  // --- dropper: draw a green block, pick it
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  await page.evaluate(() => {
    const s = window.__teachly.store;
    s.setEls([...s.page.els, { id: 'gr', type: 'path', style: 'shape', color: '#22c55e', fill: '#22c55e', size: 4, opacity: 1, closed: true, pts: [300, 300, 0.5, 600, 300, 0.5, 600, 600, 0.5, 300, 600, 0.5, 300, 300, 0.5] }]);
  });
  await page.waitForTimeout(300);
  await page.evaluate(() => window.__teachly.store.setTool({ tool: 'pen', color: '#ffffff' }));
  await page.click('.toolbars [data-tool=pen]');
  await page.waitForTimeout(300);
  if (!(await page.$('[data-wheel]'))) { await page.click('.toolbars [data-tool=pen]'); await page.waitForTimeout(300); }
  await page.click('[data-wheel]');
  await page.waitForTimeout(400);
  await page.click('[data-dropper]');
  await page.waitForTimeout(300);
  const [x, y] = await page.evaluate(() => {
    const b = window.__teachly.board ?? null;
    const c = window.__teachly.store.camera;
    const r = document.querySelector('canvas.ink').getBoundingClientRect();
    return [r.left + (450 - c.x) * c.z, r.top + (450 - c.y) * c.z];
  });
  const n0 = await page.evaluate(() => window.__teachly.store.page.els.length);
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.waitForTimeout(150);
  await shot('drop');
  await page.mouse.up();
  await page.waitForTimeout(300);
  const col = await page.evaluate(() => window.__teachly.store.tool.color);
  check('the dropper takes the colour under the finger', col.toLowerCase() === '#22c55e', col);
  check('…without writing on the page', (await page.evaluate(() => window.__teachly.store.page.els.length)) === n0);

  // --- library: continue card and order
  await page.waitForTimeout(2500); // autosave
  await page.click('[data-pop=menu]');
  await page.waitForTimeout(400);
  await page.click('[data-act=library]');
  await page.waitForTimeout(900);
  const hero = await page.$eval('.lib-hero', (e) => e.textContent.replace(/\s+/g, ' ').trim()).catch(() => null);
  check('the library shows where you left off', !!hero && /Page 2 of 7/.test(hero), String(hero));
  await shot('lib');
  const s0 = await page.$eval('.lib-sort', (e) => e.textContent);
  await page.click('.lib-sort');
  await page.waitForTimeout(300);
  const s1 = await page.$eval('.lib-sort', (e) => e.textContent);
  const titles = await page.$$eval('.nb-card:not(.nb-new) .nb-title', (l) => l.map((e) => e.textContent.trim()));
  check('the order button switches Recent / A–Z and sorts by name', s0 === 'Recent' && s1 === 'A–Z' && titles.join() === [...titles].sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' })).join(), `${s0} → ${s1}: ${titles.join(', ')}`);
  await page.click('.lib-sort');
  await page.click('.lib-hero');
  await page.waitForTimeout(700);
  check('Continue goes back to the board', !(await page.$('.library')));

  // --- page link: a text on page 2 linked to page 6, its button goes there
  await page.evaluate(() => {
    const s = window.__teachly.store;
    s.goTo(1);
    s.setEls([...s.page.els, { id: 'lk', type: 'text', x: 300, y: 300, w: 400, h: 50, rot: 0, text: 'See the solution', color: '#ffffff', fontSize: 36, bg: null }]);
    s.setTool({ tool: 'select' });
    s.select(['lk']);
  });
  await page.waitForTimeout(500);
  await page.click('.props [data-sec=link], [data-sec=link]');
  await page.waitForTimeout(300);
  await shot('linkpanel');
  await page.click('[data-plink]:nth-child(6)');
  await page.waitForTimeout(400);
  const chip = await page.$eval('.link-chip', (e) => e.textContent).catch(() => null);
  check('a linked item shows its page button', chip === 'Page 6', String(chip));
  await page.evaluate(() => window.__teachly.store.select([]));
  await page.waitForTimeout(200);
  await shot('chip');
  await page.click('.link-chip');
  await page.waitForTimeout(700);
  check('tapping the button opens that page', (await page.evaluate(() => window.__teachly.store.index)) === 5);
  check('…and no chip shows on the other page', !(await page.$('.link-chip')));

  // --- My elements: keep the green square + its label, put it on another page
  await page.evaluate(() => {
    const s = window.__teachly.store;
    s.goTo(1);
    s.setTool({ tool: 'select' });
    s.select(['gr', 'lk']);
  });
  await page.waitForTimeout(400);
  await page.click('[data-pact=keep]');
  await page.waitForTimeout(400);
  await page.fill('.sv-input', 'Green block');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(800);
  await page.evaluate(() => { const s = window.__teachly.store; s.select([]); s.goTo(3); });
  await page.waitForTimeout(500);
  await page.click('[data-pop=insert]');
  await page.waitForTimeout(300);
  await page.click('[data-act=elements]');
  await page.waitForTimeout(600);
  await shot('elements');
  const items = await page.$$eval('.el-put span', (l) => l.map((e) => e.textContent));
  check('the kept drawing is listed in My elements', items[0] === 'Green block', items.join());
  const n0e = await page.evaluate(() => window.__teachly.store.page.els.length);
  await page.click('.el-put');
  await page.waitForTimeout(400);
  const placed = await page.evaluate(() => { const s = window.__teachly.store; return [s.page.els.length, s.selection.size, s.page.els.filter((e) => e.group).length]; });
  check('tapping it puts it on this page, selected as one group', placed[0] === n0e + 2 && placed[1] === 2 && placed[2] === 2, placed.join());
  await shot('placed');
  check('no page errors', errs.length === 0, errs.join('|'));
  await b.close();
  finish();
})();
