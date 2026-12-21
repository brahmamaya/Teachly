// Handwriting to text (owner, 20 Dec): with the Text tool on, writing on the board turns into typed text after a short
// pause, in the same place and colour; a tap still opens a text box; one undo brings the handwriting back; nothing
// goes to another site. The "handwriting" is drawn with the mouse from Hershey single-line letters (hw-glyphs.json,
// from the MIT-licensed hersheytext package), a stand-in for a teacher's printed letters.
const { chromium } = require('playwright');
const { check, finish } = require('./lib.cjs');
const G = require('./hw-glyphs.json');

/** Writes text at (x, y) (screen px), letters `s` px tall, with mouse strokes along the Hershey letter lines. */
async function write(p, text, x, y, s) {
  const k = s / 21;
  for (const ch of text) {
    if (ch === ' ') { x += 12 * k; continue; }
    const g = G[ch];
    for (const part of g.d.split('M').filter(Boolean)) {
      const pts = part.replace('L', ' ').trim().split(/\s+/).map((q) => q.split(',').map(Number));
      await p.mouse.move(x + pts[0][0] * k, y + pts[0][1] * k);
      await p.mouse.down();
      if (pts.length === 1) await p.mouse.move(x + pts[0][0] * k + 1, y + pts[0][1] * k + 1, { steps: 2 });
      for (const [px, py] of pts.slice(1)) await p.mouse.move(x + px * k, y + py * k, { steps: 3 });
      await p.mouse.up();
    }
    x += g.o * 2 * k * 0.95;
  }
}

(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 1280, height: 820 } })).newPage();
  const errs = [], outside = [];
  p.on('pageerror', (e) => errs.push(e.message));
  p.on('request', (r) => { const u = new URL(r.url()); if (!['localhost', '127.0.0.1'].includes(u.hostname) && !u.protocol.startsWith('data') && !u.protocol.startsWith('blob')) outside.push(r.url()); });
  await p.goto(process.env.URL || 'http://localhost:5173/');
  await p.waitForTimeout(1500);
  if (process.env.OFFLINE) {
    // the built app with its service worker: once installed, handwriting is read with the network off
    await p.waitForFunction(() => navigator.serviceWorker && navigator.serviceWorker.controller, null, { timeout: 30000 }).catch(() => p.reload());
    await p.waitForTimeout(4000);
    await p.context().setOffline(true);
    await p.reload();
    await p.waitForTimeout(1500);
  }
  await p.evaluate(() => { const { store } = window.__teachly; store.commit([{ ...store.page, els: [] }], 0); store.setTool({ tool: 'text', color: '#ef4444' }); });
  const els = () => p.evaluate(() => window.__teachly.store.page.els.map((e) => ({ type: e.type, text: e.text, x: e.x, y: e.y, color: e.color, fontSize: e.fontSize })));

  await write(p, 'force', 200, 200, 60);
  check('the writing shows as ink while writing', (await els()).filter((e) => e.type === 'path').length >= 5);
  await p.waitForFunction(() => window.__teachly.store.page.els.some((e) => e.type === 'text'), null, { timeout: 30000 }).catch(() => {});
  await p.waitForTimeout(300);
  let e = await els();
  const t = e.find((x) => x.type === 'text');
  check('a pause turns the handwriting into typed text', !!t && e.every((x) => x.type === 'text'), JSON.stringify(e));
  check('it reads "force"', t && t.text.toLowerCase() === 'force', t && t.text);
  check('the text sits where it was written, in the same colour', t && Math.abs(t.x - 200) < 120 && t.color === '#ef4444', JSON.stringify(t));
  await p.keyboard.press('Control+z');
  await p.waitForTimeout(200);
  e = await els();
  check('one undo brings the handwriting back', e.length > 0 && e.every((x) => x.type === 'path'), JSON.stringify(e.map((x) => x.type)));
  await p.evaluate(() => { const { store } = window.__teachly; store.commit([{ ...store.page, els: [] }], 0); });

  await write(p, 'F=ma', 200, 200, 60);
  await write(p, 'Newton', 200, 340, 60);
  await p.waitForFunction(() => window.__teachly.store.page.els.filter((e) => e.type === 'text').length >= 2, null, { timeout: 30000 }).catch(() => {});
  e = (await els()).filter((x) => x.type === 'text').sort((a, b) => a.y - b.y);
  check('two written lines become two lines of text, in order', e.length === 2, JSON.stringify(e.map((x) => x.text)));
  check('a formula is read as written (F=ma)', e[0] && e[0].text.replace(/\s/g, '') === 'F=ma', e[0] && e[0].text);
  check('a word with a capital is read (Newton)', e[1] && e[1].text === 'Newton', e[1] && e[1].text);

  // a scribble (a drawing, not writing): the reader is not sure, so it stays as ink instead of turning into wrong text
  await p.evaluate(() => { const { store } = window.__teachly; store.commit([{ ...store.page, els: [] }], 0); });
  const zig = [[300, 420], [330, 380], [345, 470], [380, 360], [395, 480], [430, 390], [470, 470], [480, 365]];
  await p.mouse.move(...zig[0]); await p.mouse.down();
  for (const [x, y] of zig.slice(1)) await p.mouse.move(x, y, { steps: 6 });
  await p.mouse.up();
  await p.mouse.move(520, 400); await p.mouse.down(); await p.mouse.move(600, 460, { steps: 6 }); await p.mouse.move(540, 360, { steps: 6 }); await p.mouse.up();
  await p.waitForTimeout(3500);
  e = await els();
  check('a scribble the reader is not sure of stays as ink', e.length === 2 && e.every((x) => x.type === 'path'), JSON.stringify(e.map((x) => x.type + (x.text ? ':' + x.text : ''))));
  await p.evaluate(() => { const { store } = window.__teachly; store.commit([{ ...store.page, els: [] }], 0); });

  await p.mouse.click(700, 600);
  await p.waitForTimeout(300);
  check('a tap still opens a text box to type', !!(await p.$('.text-editor')));
  await p.keyboard.press('Escape');
  check('nothing is sent to another site', outside.length === 0, outside.join(' '));
  check('no page errors', errs.length === 0, errs.join('|'));
  await b.close();
  finish();
})();
