// Team scoreboard (Dec 2026 redesign): every old function stays (2-6 teams, names typed in place, −1 / +1 / +5, the
// leader marked, + Team / − Team, Reset, kept on the device) and the new ones work (tap the score for +1, +10, who
// leads, crown, Undo also after Reset, Big). Screenshots go to SHOTS (if set).
const { chromium } = require('playwright');
const { check, finish } = require('./lib.cjs');
const SHOTS = process.env.SHOTS;
(async () => {
  const b = await chromium.launch();
  const page = await (await b.newContext({ viewport: { width: 1280, height: 820 } })).newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  await page.goto(process.env.URL || 'http://localhost:5173/');
  await page.waitForTimeout(1500);
  await page.evaluate(() => { localStorage.removeItem('teachly.score'); localStorage.removeItem('teachly.scoreBig'); });
  const act = (a) => page.evaluate((a) => { const x = document.createElement('button'); x.dataset.act = a; document.querySelector('.tb-left').appendChild(x); x.click(); x.remove(); }, a);
  await act('score');
  await page.waitForTimeout(500);
  const scores = () => page.$$eval('.sb2-score', (e) => e.map((x) => +x.textContent));
  const status = () => page.$eval('.sb2-status', (e) => e.textContent);
  check('two teams face each other (VS), at 0', (await scores()).join() === '0,0' && (await page.isVisible('.sb2-vs')));
  await page.click('.sb2-score >> nth=0');
  await page.click('.sb2-team >> nth=0 >> button[data-d="5"]');
  await page.click('.sb2-team >> nth=1 >> button[data-d="10"]');
  await page.click('.sb2-team >> nth=0 >> button[data-d="-1"]');
  check('tap = +1, +5, +10, −1 work', (await scores()).join() === '5,10', (await scores()).join());
  check('the leader gets the crown and the line says by how much', (await status()) === 'Team B leads by 5' && (await page.$eval('.sb2-team >> nth=1', (e) => e.classList.contains('lead')).catch(() => page.evaluate(() => document.querySelectorAll('.sb2-team')[1].classList.contains('lead')))));
  await page.click('.sb2-team >> nth=0 >> button[data-d="5"]');
  check('a tie is said', (await status()).startsWith('Tie at 10'), await status());
  await page.click('[data-undo]');
  check('Undo takes back the last point', (await scores()).join() === '5,10');
  // names
  await page.fill('.sb2-name >> nth=0', 'Red House');
  await page.press('.sb2-name >> nth=0', 'Enter');
  await page.waitForTimeout(100);
  check('a team name is typed in place', (await page.evaluate(() => JSON.parse(localStorage.getItem('teachly.score'))[0].name)) === 'Red House');
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/score-two.png` });
  // more teams
  for (let i = 0; i < 4; i++) await page.click('[data-add]');
  check('+ Team up to 6, then it stops', (await scores()).length === 6 && (await page.$eval('[data-add]', (e) => e.disabled)));
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/score-six.png` });
  await page.click('[data-remove]');
  check('− Team removes one', (await scores()).length === 5);
  // reset and undo it
  await page.click('[data-reset]');
  check('Reset sets every score to 0', (await scores()).every((x) => x === 0));
  await page.click('[data-undo]');
  check('Undo brings the scores back after Reset', (await scores()).slice(0, 2).join() === '5,10');
  // big
  const w0 = await page.$eval('.sb2-panel', (e) => e.getBoundingClientRect().width);
  await page.click('[data-big]');
  const r1 = await page.$eval('.sb2-panel', (e) => { const r = e.getBoundingClientRect(); return { w: r.width, in: r.right <= innerWidth + 1 }; });
  check('Big makes it larger and keeps it on the screen', r1.w > w0 * 1.3 && r1.in, JSON.stringify(r1));
  await page.click('[data-big]');
  // kept: close and open
  await act('score');
  await page.waitForTimeout(400);
  await act('score');
  await page.waitForTimeout(500);
  check('scores and names are kept when it opens again', (await scores()).slice(0, 2).join() === '5,10' && (await page.$eval('.sb2-name', (e) => e.value)) === 'Red House');
  check('no page errors', errs.length === 0, errs.join('|'));
  await b.close();
  finish();
})();
