// App shots for the 9:16 cinematic film (tools/video/film.html): the board in black with glowing teal ink, no toolbar,
// each power recorded as its own short clip (frames + list.txt) that film.html plays inside a scene.
//   node tools/video/film-clips.cjs OUTDIR        (needs the dev server on :5173)
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const OUT = process.argv[2] || '/tmp/film-clips';
const W = 540, H = 960, DSF = 2; // 1080x1920 frames (a phone in portrait); the film enlarges them to 4K
const TEAL = '#2ee6d0';

(async () => {
  const b = await chromium.launch({ args: [`--force-device-scale-factor=${DSF}`] });
  const ctx = await b.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: DSF, hasTouch: false });
  const p = await ctx.newPage();
  let dir = null, frames = [], since = 0;
  /** a clean page: black board, glowing teal pen, no toolbar (each clip starts from here, so nothing leaks between them) */
  const fresh = async () => {
    dir = null;
    await p.goto(process.env.URL || 'http://localhost:5173/');
    await p.waitForTimeout(1500);
    // the start-up screen must be fully gone before a clip begins
    await p.waitForFunction(() => { const sp = document.getElementById('splash'); return !sp || sp.classList.contains('hide') || getComputedStyle(sp).display === 'none'; }, null, { timeout: 15000 }).catch(() => {});
    await p.waitForTimeout(1200);
    await p.addStyleTag({ content: '#splash,.toolbars,.clock,.brand,.toast,.pages-rail{opacity:0!important;pointer-events:none!important}' });
    await p.evaluate((teal) => {
      const { store } = window.__teachly;
      store.setSettings({ subject: null, bigControls: false, palm: false, stylusOnly: false, holdShape: false });
      store.commit([{ ...store.page, bg: '#000000', pattern: 'none', els: [] }], 0);
      store.setTool({ tool: 'pen', penStyle: 'pen', color: teal, size: 10, shapeColor: teal, shapeSize: 9, laserColor: '#ff3b3b', inkSmooth: 0 });
      window.vact = (a) => { const x = document.createElement('button'); x.dataset.act = a; document.querySelector('.tb-left').appendChild(x); x.click(); x.remove(); };
    }, TEAL);
    await p.mouse.move(W - 2, 2);
  };

  const cdp = await ctx.newCDPSession(p);
  cdp.on('Page.screencastFrame', async (f) => {
    // (a frame painted before the clip began, such as the start-up screen arriving late, is not part of it)
    if (dir && f.metadata.timestamp >= since) {
      const name = `f${String(frames.length).padStart(5, '0')}.jpg`;
      fs.writeFileSync(path.join(dir, name), Buffer.from(f.data, 'base64'));
      frames.push([name, f.metadata.timestamp]);
    }
    await cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {});
  });
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 95, maxWidth: W * DSF, maxHeight: H * DSF });

  const wait = (ms) => p.waitForTimeout(ms);
  const tool = (t) => p.evaluate((x) => window.__teachly.store.setTool(x), t);
  const stroke = async (pts, ms = 6) => {
    await p.mouse.move(pts[0][0], pts[0][1]);
    await p.mouse.down();
    for (let i = 1; i < pts.length; i++) {
      const [x0, y0] = pts[i - 1], [x1, y1] = pts[i];
      const k = Math.max(2, Math.round(Math.hypot(x1 - x0, y1 - y0) / 4));
      for (let j = 1; j <= k; j++) { await p.mouse.move(x0 + ((x1 - x0) * j) / k, y0 + ((y1 - y0) * j) / k); await wait(ms); }
    }
    await p.mouse.up();
    await wait(40);
  };
  const arc = (cx, cy, rx, ry, a0, a1, k = 24) => Array.from({ length: k + 1 }, (_, i) => { const a = a0 + ((a1 - a0) * i) / k; return [cx + Math.cos(a) * rx, cy + Math.sin(a) * ry]; });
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
  /** records what `fn` does into OUT/name (frames + list.txt with each frame's real duration) */
  const clip = async (name, fn) => {
    await fresh();
    dir = path.join(OUT, name);
    fs.rmSync(dir, { recursive: true, force: true });
    fs.mkdirSync(dir, { recursive: true });
    frames = [];
    await wait(400);
    since = Date.now() / 1000;
    await fn();
    await wait(250);
    const d = dir;
    dir = null;
    const lines = [];
    for (let i = 0; i < frames.length; i++) lines.push(`file '${frames[i][0]}'`, `duration ${Math.max(0.001, (frames[i + 1]?.[1] ?? frames[i][1] + 0.04) - frames[i][1]).toFixed(4)}`);
    lines.push(`file '${frames.at(-1)[0]}'`);
    fs.writeFileSync(path.join(d, 'list.txt'), lines.join('\n') + '\n');
    console.log(name, frames.length, 'frames', (frames.at(-1)[1] - frames[0][1]).toFixed(1), 's');
  };

  // 1. THE PEN: "Hello" in glowing teal, big, in the middle of the dark board
  await clip('pen', async () => {
    await hello(150, 400, 110);
  });

  // 2. SHAPES: a perfect circle, then a triangle and a square around it, each from one drag
  await clip('shapes', async () => {
    await tool({ tool: 'shape', shape: 'circle' });
    await stroke([[170, 340], [370, 540]], 5);
    await p.evaluate(() => window.__teachly.store.clearSelection());
    await tool({ tool: 'shape', shape: 'rect' });
    await stroke([[120, 600], [240, 720]], 5);
    await p.evaluate(() => window.__teachly.store.clearSelection());
    await tool({ tool: 'shape', shape: 'triangle' });
    await stroke([[300, 600], [420, 720]], 5);
    await p.evaluate(() => window.__teachly.store.clearSelection());
    await wait(300);
  });

  // 3. LIGHT: the laser draws a fast loop and an arrow, and fades away by itself
  await clip('laser', async () => {
    await tool({ tool: 'laser' });
    await stroke(arc(270, 470, 150, 110, -Math.PI / 2, Math.PI * 1.6, 44), 6);
    await stroke([[110, 700], [430, 700], [395, 675], [430, 700], [395, 725]], 6);
    await wait(1300);
  });

  // 4. MISTAKES: a formula with a wrong part, the eraser rubs it away
  await clip('eraser', async () => {
    await tool({ tool: 'pen' });
    await stroke(Array.from({ length: 40 }, (_, i) => [110 + i * 8, 470 + Math.sin(i / 2) * 26]), 0);
    await stroke(Array.from({ length: 40 }, (_, i) => [110 + i * 8, 540 + Math.cos(i / 2) * 26]), 0);
    await tool({ tool: 'eraser', eraserMode: 'point', eraserSize: 60 });
    await wait(200);
    // the film starts this clip just before the rub
    fs.writeFileSync(path.join(OUT, 'erase-at.txt'), String(frames.at(-1)[1] - frames[0][1]));
    const rub = [];
    for (let k = 0; k < 7; k++) rub.push([110 + (k % 2) * 330, 440 + k * 18], [110 + ((k + 1) % 2) * 330, 450 + k * 18]);
    await stroke(rub, 3);
    await wait(400);
  });

  // 5. EVERY SINGLE TOOL: short shots of graph, ruler, protractor, compass, spotlight, magnifier
  await clip('graph', async () => {
    await p.evaluate(() => { localStorage.setItem('teachly.graphBg', 'dark'); window.vact('graph'); });
    await wait(1600);
  });
  await clip('ruler', async () => {
    await p.evaluate(() => { const bd = window.teachly.board, ins = bd.instruments; ins.toggle('ruler'); const r = ins.list[0]; [r.x, r.y] = bd.toWorld(40, 520); bd.invalidate('overlay'); });
    await wait(300);
    await tool({ tool: 'pen' });
    await stroke(Array.from({ length: 20 }, (_, i) => [70 + i * 20, 505 + (i % 2 ? -5 : 5)]), 6);
    await wait(500);
  });
  await clip('protractor', async () => {
    await p.evaluate(() => { const bd = window.teachly.board, ins = bd.instruments; ins.toggle('protractor'); const pr = ins.list.find((x) => x.kind === 'protractor'); [pr.x, pr.y] = bd.toWorld(270, 540); pr.needle = Math.PI / 3; bd.invalidate('overlay'); });
    await wait(1300);
  });
  await clip('compass', async () => {
    await tool({ tool: 'compass' });
    await stroke([[270, 480], [370, 480]], 10);
    await stroke(arc(270, 480, 100, 100, 0, Math.PI * 2, 48), 9);
    await wait(500);
  });
  await clip('spotlight', async () => {
    await hello(150, 420, 110);
    await p.evaluate(() => window.vact('spotlight'));
    await wait(1600);
  });
  await clip('magnifier', async () => {
    await hello(150, 420, 110);
    await p.evaluate(() => window.vact('magnifier'));
    await p.evaluate(() => { const m = document.querySelector('.magnifier'); if (m) { m.style.left = '120px'; m.style.top = '330px'; } });
    await wait(1600);
  });

  await cdp.send('Page.stopScreencast');
  await b.close();
})();
