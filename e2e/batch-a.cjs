// Batch A: fading ink, small PDF for WhatsApp, class screen window.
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
  const shot = (p, n) => process.env.SHOT && p.screenshot({ path: `${process.env.SHOT}-${n}.png` });
  const els = () => page.evaluate(() => window.__teachly.store.page.els.length);
  const draw = async (x0, y0, x1, y1) => {
    await page.mouse.move(x0, y0);
    await page.mouse.down();
    for (let i = 1; i <= 12; i++) await page.mouse.move(x0 + ((x1 - x0) * i) / 12, y0 + ((y1 - y0) * i) / 12 + Math.sin(i) * 20);
    await page.mouse.up();
  };

  // --- fading ink: Tools ▸ Fading ink
  await page.click('.toolbars [data-act=tools], .toolbars [data-pop=tools]').catch(() => {});
  await page.waitForTimeout(300);
  const fadeItem = await page.$('[data-act=tool-fade]');
  check('Tools has Fading ink', !!fadeItem);
  if (fadeItem) await fadeItem.click();
  else await page.evaluate(() => window.__teachly.store.setTool({ tool: 'laser', laserInk: true, laserStay: 3 }));
  await page.waitForTimeout(300);
  const t = await page.evaluate(() => ({ tool: window.__teachly.store.tool.tool, ink: window.__teachly.store.tool.laserInk, stay: window.__teachly.store.tool.laserStay }));
  check('fading ink is the laser in its ink look, staying 3 s', t.tool === 'laser' && t.ink === true && t.stay >= 2, JSON.stringify(t));
  const before = await els();
  await draw(400, 300, 800, 350);
  await page.waitForTimeout(300);
  await shot(page, 'fade');
  check('fading ink writes nothing into the page', (await els()) === before);

  // --- small PDF: a big photo makes a big normal PDF and a small "Small file" one
  await page.evaluate(() => window.__teachly.store.setTool({ tool: 'pen', laserInk: false }));
  const sizes = await page.evaluate(async () => {
    const c = document.createElement('canvas');
    c.width = 3000;
    c.height = 2200;
    const g = c.getContext('2d');
    for (let i = 0; i < 4000; i++) {
      g.fillStyle = `hsl(${(i * 37) % 360},70%,${30 + (i % 40)}%)`;
      g.fillRect(Math.random() * 3000, Math.random() * 2200, 40 + Math.random() * 120, 40 + Math.random() * 120);
    }
    const src = c.toDataURL('image/jpeg', 0.95);
    const s = window.__teachly.store;
    s.setEls([...s.page.els, { id: 'bigpic', type: 'image', x: 100, y: 100, w: 900, h: 660, src }]);
    const { makePdf } = await import('/src/io/pdfvector.ts');
    const big = (await makePdf([s.page], 3)).blob.size;
    const small = (await makePdf([s.page], 3, { small: true })).blob.size;
    return { big, small };
  });
  check('Small file PDF is much smaller', sizes.small < sizes.big * 0.5, JSON.stringify(sizes));

  // the download box shows the switch
  await page.click('.toolbars [data-act=menu], .toolbars [data-pop=menu]').catch(() => {});
  await page.waitForTimeout(300);
  const exp = await page.$('.mt-tile[data-act=export]');
  if (exp) await exp.click();
  await page.waitForTimeout(500);
  check('Save PDF asks which pages, with a Small file switch', !!(await page.$('.dl-box [data-small]')));
  await shot(page, 'dl');
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 20000 }).catch(() => null), page.click('.dl-small').then(() => page.click('.dl-go'))]);
  check('…and downloads the PDF', !!dl);
  await page.waitForTimeout(600);

  // --- class screen
  await page.evaluate(() => window.__teachly.store.setEls([]));
  await page.click('.toolbars [data-act=menu], .toolbars [data-pop=menu]').catch(() => {});
  await page.waitForTimeout(300);
  const tile = await page.$('.mt-tile[data-act=class-screen]');
  check('Menu has Class screen (laptop)', !!tile);
  const [pop] = await Promise.all([ctx.waitForEvent('page', { timeout: 8000 }).catch(() => null), tile?.click()]);
  check('a second window opens', !!pop);
  if (pop) {
    pop.on('pageerror', (e) => errs.push('class: ' + e.message));
    await pop.waitForLoadState();
    await pop.setViewportSize({ width: 960, height: 540 });
    await pop.waitForTimeout(1200);
    const toolbars = await pop.$('.toolbars');
    check('the class screen has no toolbars', !toolbars);
    const ink = async () =>
      pop.evaluate(() => {
        const c = document.querySelector('.cs-canvas');
        const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
        let n = 0;
        for (let i = 0; i < d.length; i += 16) if (d[i] > 150 && d[i + 1] < 80 && d[i + 2] < 80) n++;
        return n;
      });
    const red0 = await ink();
    await page.evaluate(() => window.__teachly.store.setTool({ tool: 'pen', color: '#db0000', size: 6 }));
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
    // live: while the pen is still down, the class already sees the line
    await page.mouse.move(300, 300);
    await page.mouse.down();
    for (let i = 1; i <= 15; i++) await page.mouse.move(300 + i * 30, 300 + (i % 2) * 30);
    await page.waitForTimeout(250);
    const redLive = await ink();
    check('the class sees the writing live (pen still down)', redLive > red0 + 20, `${red0} → ${redLive}`);
    await page.mouse.up();
    await page.waitForTimeout(600);
    const redDone = await ink();
    check('…and keeps it once written', redDone > red0 + 20, String(redDone));
    await shot(pop, 'class');
    await shot(page, 'teacher');
    // page change follows
    await page.evaluate(() => {
      const s = window.__teachly.store;
      s.addPage();
    });
    await page.waitForTimeout(600);
    check('a new page on the teacher side is a clean page on the class screen', (await ink()) < 10, String(await ink()));
    // closing the window stops it on the teacher side
    await pop.close();
    await page.waitForTimeout(2000);
    const tap = await page.evaluate(() => window.teachly.board.inkTap);
    check('closing the class screen stops sending', tap === null);
  }
  check('no page errors', errs.length === 0, errs.join(' | '));
  await b.close();
  finish();
})();
