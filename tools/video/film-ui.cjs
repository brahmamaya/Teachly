// App shots for the 16:9 film with the real Physica Notes screen (toolbar and menus visible): a tablet-sized window,
// a soft touch dot and ripple on every tap, each power recorded as its own clip (frames + list.txt) for film16.html.
//   node tools/video/film-ui.cjs OUTDIR        (needs the dev server on :5173)
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const OUT = process.argv[2] || '/tmp/film-ui';
const W = 1280, H = 800, DSF = 1.5; // 1920x1200 frames (a 16:10 tablet)
const TEAL = '#2ee6d0';

(async () => {
  const b = await chromium.launch({ args: [`--force-device-scale-factor=${DSF}`] });
  const ctx = await b.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: DSF });
  const p = await ctx.newPage();
  let dir = null, frames = [], since = 0;
  const wait = (ms) => p.waitForTimeout(ms);

  /** a clean page: black board, teal pen, and a visible touch dot + ripple so every tap reads on screen */
  const fresh = async () => {
    dir = null;
    await p.goto(process.env.URL || 'http://localhost:5173/');
    await wait(1500);
    await p.waitForFunction(() => { const sp = document.getElementById('splash'); return !sp || sp.classList.contains('hide') || getComputedStyle(sp).display === 'none'; }, null, { timeout: 15000 }).catch(() => {});
    await wait(1200);
    await p.addStyleTag({ content: `
      #splash,.toast{display:none!important}
      .v-dot{position:fixed;z-index:99999;width:34px;height:34px;margin:-17px 0 0 -17px;border-radius:50%;pointer-events:none;
        background:radial-gradient(circle,rgba(255,255,255,.85) 0 30%,rgba(46,230,208,.45) 60%,transparent 72%);transition:transform .12s,opacity .2s;opacity:.0}
      .v-dot.on{opacity:1}.v-dot.down{transform:scale(.72)}
      .v-rip{position:fixed;z-index:99998;width:20px;height:20px;margin:-10px 0 0 -10px;border-radius:50%;pointer-events:none;
        border:3px solid rgba(46,230,208,.95);animation:vrip .55s ease-out forwards}
      @keyframes vrip{to{transform:scale(3.4);opacity:0}}` });
    await p.evaluate((teal) => {
      const { store } = window.__teachly;
      store.setSettings({ subject: null, bigControls: false, palm: false, stylusOnly: false, holdShape: false, tbPos: 'bottom', tbAlign: 'middle' });
      store.commit([{ ...store.page, bg: '#000000', pattern: 'none', els: [] }], 0);
      store.setTool({ tool: 'select', color: teal, size: 6, shapeColor: teal, shapeSize: 6, laserColor: '#ff3b3b' });
      store.setTool({ tool: 'pen', penStyle: 'pen', color: teal });
      const dot = document.createElement('div'); dot.className = 'v-dot'; document.body.appendChild(dot);
      addEventListener('pointermove', (e) => { dot.style.left = e.clientX + 'px'; dot.style.top = e.clientY + 'px'; dot.classList.add('on'); }, true);
      addEventListener('pointerdown', (e) => { dot.classList.add('down'); const r = document.createElement('div'); r.className = 'v-rip'; r.style.left = e.clientX + 'px'; r.style.top = e.clientY + 'px'; document.body.appendChild(r); setTimeout(() => r.remove(), 600); }, true);
      addEventListener('pointerup', () => dot.classList.remove('down'), true);
      // where the finger / pen is, for the stylus the film draws over the screen
      window.__ptr = []; let down = 0;
      const log = (e, d) => { if (d !== undefined) down = d; window.__ptr.push([Date.now() / 1000, Math.round(e.clientX), Math.round(e.clientY), down]); };
      addEventListener('pointermove', (e) => log(e), true); addEventListener('pointerdown', (e) => log(e, 1), true); addEventListener('pointerup', (e) => log(e, 0), true);
    }, TEAL);
    await p.mouse.move(W / 2, H / 2 + 120);
  };

  const cdp = await ctx.newCDPSession(p);
  cdp.on('Page.screencastFrame', async (f) => {
    if (dir && f.metadata.timestamp >= since) {
      const name = `f${String(frames.length).padStart(5, '0')}.jpg`;
      fs.writeFileSync(path.join(dir, name), Buffer.from(f.data, 'base64'));
      frames.push([name, f.metadata.timestamp]);
    }
    await cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {});
  });
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 94, maxWidth: W * DSF, maxHeight: H * DSF });

  const move = (x, y, steps = 16) => p.mouse.move(x, y, { steps });
  const tapAt = async (x, y) => { await move(x, y, 18); await wait(120); await p.mouse.down(); await wait(90); await p.mouse.up(); await wait(260); };
  const tap = async (sel) => {
    const el = p.locator(sel).first();
    await el.waitFor({ timeout: 5000 });
    const bx = await el.boundingBox();
    await tapAt(bx.x + bx.width / 2, bx.y + bx.height / 2);
  };
  const tool = async (label) => { await tap('[data-pop=tools]'); await wait(450); await tap(`text="${label}" >> visible=true`); await wait(500); };
  const stroke = async (pts, ms = 6) => {
    await move(pts[0][0], pts[0][1], 10);
    await p.mouse.down();
    for (let i = 1; i < pts.length; i++) {
      const [x0, y0] = pts[i - 1], [x1, y1] = pts[i];
      const k = Math.max(2, Math.round(Math.hypot(x1 - x0, y1 - y0) / 5));
      for (let j = 1; j <= k; j++) { await p.mouse.move(x0 + ((x1 - x0) * j) / k, y0 + ((y1 - y0) * j) / k); await wait(ms); }
    }
    await p.mouse.up();
    await wait(50);
  };
  const arc = (cx, cy, rx, ry, a0, a1, k = 28) => Array.from({ length: k + 1 }, (_, i) => { const a = a0 + ((a1 - a0) * i) / k; return [cx + Math.cos(a) * rx, cy + Math.sin(a) * ry]; });
  const hello = async (x, y, s) => {
    await stroke([[x, y], [x + 2, y + s]]);
    await stroke([[x + s * 0.55, y], [x + s * 0.57, y + s]]);
    await stroke([[x + 2, y + s * 0.5], [x + s * 0.56, y + s * 0.48]]);
    const ex = x + s * 0.95, ey = y + s * 0.68;
    await stroke([[ex - s * 0.22, ey], [ex + s * 0.22, ey], ...arc(ex, ey, s * 0.22, s * 0.3, 0, -Math.PI * 1.75, 20)]);
    await stroke([[x + s * 1.38, y], [x + s * 1.4, y + s]]);
    await stroke([[x + s * 1.62, y], [x + s * 1.64, y + s]]);
    await stroke(arc(x + s * 2.02, y + s * 0.68, s * 0.24, s * 0.31, -Math.PI / 2, Math.PI * 1.55, 26));
  };
  const clip = async (name, fn) => {
    await fresh();
    dir = path.join(OUT, name);
    fs.rmSync(dir, { recursive: true, force: true });
    fs.mkdirSync(dir, { recursive: true });
    frames = [];
    await wait(300);
    since = Date.now() / 1000;
    await p.mouse.move(W / 2 + 1, H / 2 + 121); // one fresh frame to start from
    await wait(200);
    await fn();
    await wait(500);
    const d = dir; dir = null;
    const lines = [];
    for (let i = 0; i < frames.length; i++) lines.push(`file '${frames[i][0]}'`, `duration ${Math.max(0.001, (frames[i + 1]?.[1] ?? frames[i][1] + 0.04) - frames[i][1]).toFixed(4)}`);
    lines.push(`file '${frames.at(-1)[0]}'`);
    fs.writeFileSync(path.join(d, 'list.txt'), lines.join('\n') + '\n');
    const t0 = frames[0][1], ptr = await p.evaluate(() => window.__ptr || []);
    fs.writeFileSync(path.join(d, 'ptr.json'), JSON.stringify(ptr.filter((q) => q[0] >= t0 - 0.5).map(([t, x, y, dn]) => [+(t - t0).toFixed(3), x, y, dn])));
    console.log(name, frames.length, 'frames', (frames.at(-1)[1] - frames[0][1]).toFixed(1), 's');
  };

  await clip('ui-pen', async () => {
    await tap('.tb-left [data-tool=pen]');
    await hello(360, 250, 150);
    await stroke(Array.from({ length: 30 }, (_, i) => [360 + i * 13, 440 + Math.sin(i / 3) * 6]), 4);
  });
  await clip('ui-shapes', async () => {
    await tap('.tb-left [data-tool=shape]');
    await wait(400);
    const quick = async (k) => { if (await p.$(`.ps-btn[data-qshape="${k}"]`)) await tap(`.ps-btn[data-qshape="${k}"]`); else await p.evaluate((s) => window.__teachly.store.setTool({ tool: 'shape', shape: s }), k); };
    await quick('circle'); await stroke([[300, 220], [520, 440]], 5); await p.evaluate(() => window.__teachly.store.clearSelection());
    await quick('rect'); await stroke([[600, 240], [820, 430]], 5); await p.evaluate(() => window.__teachly.store.clearSelection());
    await quick('line'); await stroke([[300, 520], [960, 520]], 4); await p.evaluate(() => window.__teachly.store.clearSelection());
    await wait(300);
  });
  await clip('ui-laser', async () => {
    await tool('Laser pointer');
    await stroke(arc(640, 330, 260, 150, -Math.PI / 2, Math.PI * 1.6, 50), 5);
    await stroke([[380, 560], [880, 560], [840, 530], [880, 560], [840, 590]], 5);
    await wait(1000);
  });
  await clip('ui-eraser', async () => {
    await tap('.tb-left [data-tool=pen]');
    await stroke(Array.from({ length: 50 }, (_, i) => [330 + i * 12, 300 + Math.sin(i / 2.2) * 40]), 0);
    await stroke(Array.from({ length: 50 }, (_, i) => [330 + i * 12, 420 + Math.cos(i / 2.2) * 40]), 0);
    fs.writeFileSync(path.join(OUT, 'ui-erase-at.txt'), String(frames.at(-1)[1] - frames[0][1]));
    await tap('.tb-left [data-tool=eraser]');
    const rub = []; for (let k = 0; k < 8; k++) rub.push([330 + (k % 2) * 600, 270 + k * 24], [330 + ((k + 1) % 2) * 600, 282 + k * 24]);
    await stroke(rub, 3);
    await wait(300);
  });
  await clip('ui-graph', async () => {
    await p.evaluate(() => localStorage.setItem('teachly.graphBg', 'dark'));
    await tool('Graph y = f(x)');
    await wait(1600);
  });
  await clip('ui-ruler', async () => {
    await tool('Ruler');
    await p.evaluate(() => { const bd = window.teachly.board, r = bd.instruments.list[0]; if (r) { [r.x, r.y] = bd.toWorld(260, 420); bd.invalidate('overlay'); } });
    await tap('.tb-left [data-tool=pen]');
    await stroke(Array.from({ length: 26 }, (_, i) => [290 + i * 26, 404 + (i % 2 ? -6 : 6)]), 6);
    await wait(500);
  });
  await clip('ui-compass', async () => {
    await tool('Compass');
    await stroke([[640, 360], [790, 360]], 10);
    await stroke(arc(640, 360, 150, 150, 0, Math.PI * 2, 60), 8);
    await wait(500);
  });
  await clip('ui-spotlight', async () => {
    await tap('.tb-left [data-tool=pen]');
    await hello(360, 250, 150);
    await tool('Spotlight');
    await wait(1200);
    await move(700, 330, 40);
    await wait(800);
  });
  await clip('ui-magnifier', async () => {
    await tap('.tb-left [data-tool=pen]');
    await hello(360, 250, 150);
    await tool('Magnifier');
    await wait(1600);
  });

  await cdp.send('Page.stopScreencast');
  await b.close();
})();
