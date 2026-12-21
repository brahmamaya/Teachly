// The automatic backup (Android) waits while the teacher writes: no piece is sent until the pen has been still for 4 s.
const { chromium } = require('playwright');
const URL = process.env.URL || 'http://localhost:5173/';
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  await page.addInitScript(() => {
    // a device seen 5 days ago (a brand-new one waits 3 days before its first automatic backup)
    localStorage.setItem('pn.autoBackup', JSON.stringify({ first: Date.now() - 5 * 86_400_000 }));
    const log = (window.__bk = []);
    window.TeachlyAndroid = {
      saveFile() {}, saveBegin: () => 'x1', saveChunk: () => (log.push(performance.now()), true), saveEnd() {}, backupEnd: () => (log.push(-performance.now()), true),
    };
  });
  await page.goto(URL);
  await page.waitForSelector('canvas');
  await page.waitForTimeout(1500);
  // one stroke so the notebook is saved and there is something to back up
  await page.mouse.move(300, 300); await page.mouse.down(); await page.mouse.move(500, 350, { steps: 10 }); await page.mouse.up();
  await page.waitForTimeout(2500);
  const t0 = await page.evaluate(() => { void import('/src/io/backup.ts').then((m) => m.autoBackupOnce(() => true)).then((ok) => (window.__ok = ok)); return performance.now(); });
  // keep writing for 6 s
  let y = 200;
  const end = Date.now() + 6000;
  while (Date.now() < end) { await page.mouse.move(200, y); await page.mouse.down(); await page.mouse.move(600, y + 20, { steps: 15 }); await page.mouse.up(); y = y > 600 ? 200 : y + 30; }
  const tStop = await page.evaluate(() => performance.now());
  await page.waitForFunction(() => window.__ok !== undefined, null, { timeout: 30000 });
  const { ok, log } = await page.evaluate(() => ({ ok: window.__ok, log: window.__bk }));
  const fails = [];
  if (!ok) fails.push('backup did not finish');
  if (!log.length) fails.push('no piece sent');
  const first = Math.abs(log[0] ?? 0);
  if (first < tStop + 3500) fails.push(`a piece was sent while writing (${Math.round(first - t0)} ms after start, writing stopped at ${Math.round(tStop - t0)})`);
  await browser.close();
  if (fails.length) { console.log(fails.join('\n')); process.exit(1); }
  console.log('all checks passed');
})();
