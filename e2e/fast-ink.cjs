// Fast ink (Android app): the page tells Android which touch writes (start: where, how wide, which colour, in device
// pixels) and when its finished line is on screen (end). Android's own drawing is checked on a device; here the page's
// side runs against a stand-in bridge.
const { chromium } = require('playwright');
const { check, finish } = require('./lib.cjs');
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1280, height: 800 }, hasTouch: true, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  await page.addInitScript(() => {
    window.__ink = [];
    window.TeachlyAndroid = {
      saveFile() {},
      inkStart: (x, y, w, c) => window.__ink.push(['start', x, y, w, c, performance.now()]),
      inkEnd: (x, y) => window.__ink.push(['end', x, y, performance.now()]),
      inkOn: (on) => window.__ink.push(['on', on]),
    };
  });
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  await page.goto(process.env.URL || 'http://localhost:5173/');
  await page.waitForTimeout(1600);
  await page.evaluate(() => {
    const { store } = window.__teachly;
    store.setTool({ tool: 'pen', penStyle: 'pen', color: '#1a7cf5', size: 4 });
    store.setSettings({ penOnly: false });
  });
  const cdp = await ctx.newCDPSession(page);
  const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }] });
  const stroke = async (x, y) => {
    await touch('touchStart', x, y);
    for (let i = 1; i <= 10; i++) await touch('touchMove', x + i * 8, y + (i % 3) * 4);
    await touch('touchEnd');
    await page.waitForTimeout(400);
  };
  const log = () => page.evaluate(() => window.__ink.splice(0));
  await stroke(400, 300);
  let L = await log();
  const s = L.find((e) => e[0] === 'start'), e = L.find((e) => e[0] === 'end');
  const z = await page.evaluate(() => window.teachly.board.cam.z * window.__teachly.store.tool.size);
  check('a pen line starts fast ink where it went down (device pixels)', s && Math.abs(s[1] - 800) < 2 && Math.abs(s[2] - 600) < 2, JSON.stringify(s));
  check('... with the line width and colour', s && Math.abs(s[3] - z * 2) < 1 && s[4] === '#1a7cf5', `${s && s[3]} vs ${z * 2}`);
  check('lifting ends it once the page shows the line', e && e[1] === s[1] && e[2] === s[2] && e[3] - s[5] > 0, JSON.stringify(e));
  // a highlighter (see-through) is not doubled by Android
  await page.evaluate(() => window.__teachly.store.setTool({ penStyle: 'highlighter' }));
  await stroke(400, 400);
  L = await log();
  check('the highlighter is left to the page', !L.some((e) => e[0] === 'start'), JSON.stringify(L));
  // a tap on the toolbar never starts fast ink
  await page.evaluate(() => window.__teachly.store.setTool({ penStyle: 'pen' }));
  const tb = await (await page.$('[data-tool=pen]')).boundingBox();
  await page.touchscreen.tap(tb.x + tb.width / 2, tb.y + tb.height / 2);
  await page.waitForTimeout(400);
  await page.keyboard.press('Escape');
  L = await log();
  check('touching the toolbar does not start fast ink', !L.some((e) => e[0] === 'start'), JSON.stringify(L));
  // switched off in Settings: no fast ink, and Android is told
  await page.evaluate(() => window.__teachly.store.setSettings({ fastInk: false }));
  await stroke(400, 500);
  L = await log();
  check('Fast ink off: nothing is sent', !L.some((e) => e[0] === 'start'), JSON.stringify(L));
  await page.evaluate(() => window.__teachly.store.setSettings({ fastInk: true }));
  await page.click('[data-pop=menu], [data-tool=menu]').catch(() => {});
  await page.waitForTimeout(400);
  await page.click('[data-act=settings-page]').catch(() => {}); await page.waitForTimeout(350);
  const sw = await page.$('[data-set=fastInk]');
  check('the menu has a Fast ink switch in the Android app', !!sw);
  check('no page errors', errs.length === 0, errs.join('|'));
  await b.close();
  finish();
})();
