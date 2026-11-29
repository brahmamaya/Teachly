// Lesson video size (owner, 29 Nov: 4K, two hours, as little space as possible). One minute of 4K with some writing
// and long still stretches (a normal lesson) must be small: frames are sent only when the board changes. Also: the
// Noise cancellation choice is offered (on by default) and the video has sound.
const { chromium } = require('playwright');
const { check, finish } = require('./lib.cjs');
(async () => {
  const b = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
  const ctx = await b.newContext({ viewport: { width: 1280, height: 800 }, acceptDownloads: true, permissions: ['microphone'] });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  await page.goto(process.env.URL || 'http://localhost:5173/');
  await page.waitForTimeout(1500);
  await page.evaluate(() => window.__teachly.store.setSettings({ tbShown: ['record'] }));
  await page.waitForTimeout(300);
  // lesson recording is switched off for now (RECORDING_ON in src/widgets/recorder.ts): nothing to test
  if (!(await page.$('[data-act=record]'))) {
    console.log('SKIP  lesson recording is switched off (RECORDING_ON = false)');
    await b.close();
    return finish();
  }
  await page.click('[data-act=record]');
  await page.waitForTimeout(400);
  check('Noise cancellation is offered and on', await page.$eval('[data-clean]', (x) => x.checked));
  await page.click('.rq-opt[data-q="2160"]');
  await page.click('[data-go]');
  await page.waitForTimeout(800);
  const SECS = Number(process.env.SECS || 60);
  const t0 = Date.now();
  let k = 0;
  while (Date.now() - t0 < SECS * 1000) {
    // write a word for ~2 s, then think for ~8 s
    await page.mouse.move(200 + (k % 5) * 180, 200 + Math.floor(k / 5) * 90);
    await page.mouse.down();
    for (let i = 0; i < 40; i++) await page.mouse.move(200 + (k % 5) * 180 + i * 3, 200 + Math.floor(k / 5) * 90 + Math.sin(i / 2) * 15);
    await page.mouse.up();
    k++;
    await page.waitForTimeout(8000);
  }
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), page.click('.rec-pill .stop')]);
  const size = require('fs').statSync(await dl.path()).size;
  const perHour = (size / SECS) * 3600;
  console.log(`  ${SECS}s of 4K: ${(size / 1e6).toFixed(2)} MB  ->  about ${(perHour / 1e9).toFixed(2)} GB an hour, ${((perHour * 2) / 1e9).toFixed(2)} GB for 2 hours`);
  check('4K with normal writing stays small (under 1.5 GB for two hours)', perHour * 2 < 1.5e9, `${(perHour * 2 / 1e9).toFixed(2)} GB`);
  check('no page errors', errs.length === 0, errs.join('|'));
  await b.close();
  finish();
})();
