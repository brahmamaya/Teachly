// Opening windows on a slow board (owner, 22 Dec: "board pe kholne pe atak rahe hain, kabhi blank"):
// 1. the Notebooks window appears with its list already in it (never empty), without waiting for the save;
// 2. where the glass drop stutters (here: CPU 20x slower, normal mode), the device takes the light board look by
//    itself after two such openings; at full speed it keeps the glass; a choice in Settings is respected.
const { chromium } = require('playwright');
const { check, finish } = require('./lib.cjs');
const URL = process.env.URL || 'http://localhost:5173/';
async function start(b, settings) {
  const ctx = await b.newContext({ viewport: { width: 1600, height: 900 } });
  const p = await ctx.newPage();
  // a desktop computer, not a test robot (which the app takes for a board): the app decides as on a real device
  await p.addInitScript(() => {
    Object.defineProperty(navigator, 'webdriver', { get: () => false });
    Object.defineProperty(navigator, 'hardwareConcurrency', { get: () => 8 });
    Object.defineProperty(navigator, 'deviceMemory', { get: () => 8 });
    try { const k = 'teachly.settings'; const s = JSON.parse(localStorage.getItem(k) || '{}'); localStorage.setItem(k, JSON.stringify({ ...s, welcomeDone: true, newsSeen: 'x', splitGuideSeen: true })); } catch {}
  });
  await p.goto(URL); await p.waitForTimeout(1500);
  await p.evaluate((s) => window.__teachly.store.setSettings({ boardMode: undefined, slowSeen: undefined, ...s }), settings);
  await p.waitForTimeout(400);
  await p.reload(); await p.waitForTimeout(2000);
  return { ctx, p };
}
async function openMenuTwice(p) {
  for (let i = 0; i < 2; i++) {
    await p.click('[data-pop=menu]'); await p.waitForTimeout(900);
    await p.keyboard.press('Escape'); await p.mouse.click(800, 400); await p.waitForTimeout(600);
  }
}
(async () => {
  const b = await chromium.launch();
  // 1. Notebooks open with their list (a notebook with lots of ink: its save takes a while)
  {
    const { p } = await start(b, {});
    await p.evaluate(() => { const s = window.__teachly.store; const els = []; for (let i = 0; i < 3000; i++) { const pts = []; for (let k = 0; k < 40; k++) pts.push(100 + (i % 50) * 25 + k, 100 + Math.floor(i / 50) * 12 + Math.sin(k) * 4, 0.5); els.push({ id: 'h' + i, type: 'path', pts, style: 'pen', color: '#fff', size: 2, opacity: 1 }); } s.addEls(els); });
    await p.waitForTimeout(300);
    const first = await p.evaluate(() => new Promise((ok) => {
      const mo = new MutationObserver(() => { const lib = document.querySelector('.library'); if (lib) { mo.disconnect(); ok(lib.querySelectorAll('.nb-card:not(.nb-new)').length); } });
      mo.observe(document.body, { childList: true, subtree: true });
      document.querySelector('.nb-corner').click();
    }));
    check('the Notebooks window appears with its notebooks already in it (the open one too)', first >= 1, String(first));
    await p.waitForTimeout(2500);
    check('…and the open notebook\'s card is there after its save', await p.evaluate(() => !!document.querySelector('.nb-card.current')));
    await p.close();
  }
  // 2a. full speed, normal mode: keeps the glass
  {
    const { p } = await start(b, {});
    const lite0 = await p.evaluate(() => document.documentElement.classList.contains('lite'));
    check('(this computer starts in normal mode)', !lite0);
    await openMenuTwice(p);
    check('a fast device keeps the glass look', !(await p.evaluate(() => window.__teachly.store.settings.slowSeen)));
    await p.close();
  }
  // 2b. the same at 20x slower CPU: takes the light look by itself, unless the teacher chose in Settings
  for (const [name, set, want] of [['decided by the device', {}, true], ['Board mode switched off in Settings', { boardMode: false }, false]]) {
    const { ctx, p } = await start(b, set);
    const cdp = await ctx.newCDPSession(p);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 20 });
    await openMenuTwice(p);
    const r = await p.evaluate(() => ({ seen: !!window.__teachly.store.settings.slowSeen, lite: document.documentElement.classList.contains('lite') }));
    check(`slow openings, ${name}: ${want ? 'light look taken' : 'left as chosen'}`, r.seen === want && r.lite === want, JSON.stringify(r));
    await p.close();
  }
  await b.close();
  finish();
})();
