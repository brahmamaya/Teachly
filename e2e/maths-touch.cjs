// The maths boxes on touch screens (board, tablet, phone): a tap in Equation or Graph must not bring up the maths
// library's own big keyboard (from 20 to 24 Dec it covered half the screen), and the app's own keys must type into the box.
const { chromium, check, finish } = require('./lib.cjs');
const URL = process.env.URL || 'http://localhost:5173/';
const DEVICES = { board: { viewport: { width: 1920, height: 1080 } }, tablet: { viewport: { width: 1280, height: 800 } }, phone: { viewport: { width: 412, height: 892 }, isMobile: true } };

async function device(b, name, opts) {
  const p = await (await b.newContext({ hasTouch: true, ...opts })).newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(URL);
  await p.waitForTimeout(1800);
  for (const act of ['equation', 'graph']) {
    await p.evaluate((a) => window.teachly.action(a), act);
    await p.waitForSelector('math-field', { state: 'attached' });
    await p.waitForTimeout(1200);
    const r = await (await p.$('math-field')).boundingBox();
    await p.touchscreen.tap(r.x + r.width / 2, r.y + r.height / 2);
    await p.waitForTimeout(900);
    const s = await p.evaluate(() => ({ library: [...document.querySelectorAll('.ML__keyboard, .MLK__backdrop, .MLK__plate')].filter((e) => e.getBoundingClientRect().height > 40).length, policy: document.querySelector('math-field').mathVirtualKeyboardPolicy, was: document.querySelector('math-field').value }));
    await p.locator('.mpad-keys button', { hasText: /^7$/ }).first().tap();
    await p.waitForTimeout(250);
    const now = await p.evaluate(() => document.querySelector('math-field').value);
    check(`${name}, ${act}: only our own keys, and they type`, !s.library && s.policy === 'manual' && now !== s.was && now.includes('7'), JSON.stringify({ ...s, now }));
    await p.evaluate(() => [...document.querySelectorAll('.eq-box [data-eq=cancel], .gr-panel [title=Close]')].pop()?.click());
    await p.keyboard.press('Escape');
    await p.waitForTimeout(500);
  }
  check(`${name}: no errors`, !errs.length, errs.join(' | '));
}

(async () => {
  const b = await chromium.launch();
  await Promise.all(Object.entries(DEVICES).map(([n, o]) => device(b, n, o)));
  await b.close();
  finish();
})();
