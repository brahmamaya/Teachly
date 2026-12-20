// Classroom tools in the teal look (owner, 29 Nov): timer, poll, random picker and scoreboard open with the teal body
// on a black and a white board; the spotlight has a Close button at the bottom (its bar used to sit under the iPad
// status bar) and Esc closes it too; the magnifier opens with its glass layer and closes.
const { chromium } = require('playwright');
const { check, finish } = require('./lib.cjs');
const IPAD = 'Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
(async () => {
  const b = await chromium.launch();
  const teal = (c) => { const m = c.match(/rgba?\((\d+), (\d+), (\d+)/); return !!m && +m[2] > +m[1] + 30 && +m[3] > +m[1] + 20 && +m[2] < 140; };
  for (const bg of ['#000000', '#ffffff']) {
    const p = await (await b.newContext({ viewport: { width: 1180, height: 820 }, hasTouch: true, userAgent: IPAD })).newPage();
    const errs = [];
    p.on('pageerror', (e) => errs.push(e.message));
    await p.goto(process.env.URL || 'http://localhost:5173/');
    await p.waitForTimeout(1500);
    await p.evaluate((bg) => { const { store } = window.__teachly; store.commit([{ ...store.page, bg }], 0); }, bg);
    const act = (a) => p.evaluate((a) => { const x = document.createElement('button'); x.dataset.act = a; document.querySelector('.tb-left').appendChild(x); x.click(); x.remove(); }, a);
    for (const a of ['timer', 'poll', 'picker', 'score']) await act(a), await p.waitForTimeout(400);
    const looks = await p.evaluate(() => [...document.querySelectorAll('.tmr, .qtimer, .panel.cls-panel')].map((e) => getComputedStyle(e).backgroundImage));
    check(`${bg}: timer, poll, picker and scoreboard all open in teal`, looks.length === 4 && looks.every((x) => teal(x)), JSON.stringify(looks.map((x) => x.slice(0, 60))));
    await act('spotlight');
    await p.waitForTimeout(400);
    const bar = await p.evaluate(() => { const r = document.querySelector('.spotlight .focus-close').getBoundingClientRect(); return { top: Math.round(r.top), bottom: Math.round(r.bottom), h: innerHeight }; });
    check(`${bg}: the spotlight's Close button is at the bottom, well clear of the status bar`, bar.top > bar.h / 2 && bar.bottom < bar.h - 60, JSON.stringify(bar));
    await p.click('.spotlight .focus-close');
    await p.waitForTimeout(300);
    check(`${bg}: Close shuts the spotlight`, !(await p.$('.spotlight')));
    await act('spotlight');
    await p.waitForTimeout(300);
    await p.keyboard.press('Escape');
    await p.waitForTimeout(300);
    check(`${bg}: Esc shuts the spotlight`, !(await p.$('.spotlight')));
    // screen cover: teal, the chosen side marked, Close removes it (the open cards are put away first: they sit above it)
    await p.evaluate(() => document.querySelectorAll('.tmr, .qtimer, .panel.cls-panel').forEach((e) => e.remove()));
    await act('curtain');
    await p.waitForTimeout(400);
    const cv = await p.evaluate(() => getComputedStyle(document.querySelector('.curtain-shade')).backgroundImage);
    check(`${bg}: the screen cover is teal`, cv.includes('17, 94, 89'), cv.slice(0, 160));
    await p.click('.curtain-bar [data-side=left]');
    await p.waitForTimeout(200);
    check(`${bg}: choosing Left marks it and covers from the left`, (await p.evaluate(() => document.querySelector('.curtain').dataset.side + (document.querySelector('.curtain-bar [data-side=left]').classList.contains('on') ? '+on' : ''))) === 'left+on');
    await p.click('.curtain .focus-close');
    await p.waitForTimeout(400);
    check(`${bg}: Close removes the screen cover`, !(await p.$('.curtain')));
    await act('magnifier');
    await p.waitForTimeout(400);
    check(`${bg}: the magnifier opens with its glass layer`, !!(await p.$('.magnifier .mag-wrap .mag-glass')));
    await p.click('.magnifier [data-close]');
    await p.waitForTimeout(300);
    check(`${bg}: the magnifier closes`, !(await p.$('.magnifier')));
    check(`${bg}: no page errors`, errs.length === 0, errs.join('|'));
    await p.context().close();
  }
  await b.close();
  finish();
})();
