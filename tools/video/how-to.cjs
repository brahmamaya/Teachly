// "How to use Physica Notes" in about one minute: drives the real app (dev server) through the main steps, with a
// caption for each step, a visible finger, and a title and end card. The screen is captured frame by frame (Chrome's
// screencast, sharp JPEG frames) and joined by tools/video/build.sh into a 1080p MP4.
//   node tools/video/how-to.cjs OUTDIR    (needs the dev server on localhost:5173)
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const OUT = process.argv[2] || '/tmp/howto';
const W = 1024, H = 576; // drawn at 1.875x: a 1920x1080 video with buttons big enough to see

const STYLE = `
  .v-cap{position:fixed;left:50%;top:22px;translate:-50% 0;z-index:99999;display:flex;align-items:center;gap:12px;
    padding:10px 20px 10px 10px;border-radius:999px;background:rgba(6,40,37,.92);color:#f0fdfa;
    font:600 22px 'Exo 2',system-ui,sans-serif;box-shadow:0 10px 30px rgba(0,0,0,.35);
    border:1px solid rgba(94,234,212,.35);opacity:0;transition:opacity .35s ease,translate .35s ease;pointer-events:none}
  .v-cap.on{opacity:1;translate:-50% 4px}
  .v-cap b{display:grid;place-items:center;width:34px;height:34px;border-radius:50%;background:#2dd4bf;color:#053b35;font-size:18px}
  .v-dot{position:fixed;z-index:99998;width:34px;height:34px;margin:-17px 0 0 -17px;border-radius:50%;pointer-events:none;
    background:rgba(20,184,166,.22);border:2px solid rgba(255,255,255,.9);box-shadow:0 2px 10px rgba(0,0,0,.25);
    transition:transform .12s ease, background .12s ease}
  .v-dot.down{transform:scale(.72);background:rgba(20,184,166,.5)}
  .v-card{position:fixed;inset:0;z-index:100000;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:18px;
    background:radial-gradient(120% 90% at 80% 10%,#14b8a6 0%,#0f766e 45%,#0b3b37 100%);color:#fff;
    font-family:'Exo 2',system-ui,sans-serif;transition:opacity .6s ease}
  .v-card.gone{opacity:0;pointer-events:none}
  .v-card img{width:150px;height:150px;border-radius:34px;box-shadow:0 20px 50px rgba(0,0,0,.35)}
  .v-card h1{margin:0;font-size:64px;font-weight:800}
  .v-card p{margin:0;font-size:28px;color:#ccfbf1;font-weight:500}
  .v-card .pill{margin-top:10px;padding:12px 26px;border-radius:999px;background:#ccfbf1;color:#064e47;font-size:24px;font-weight:700}
  .save-pill{display:none!important}
`;

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  for (const f of fs.readdirSync(OUT)) if (/^f\d+\.jpg$/.test(f)) fs.unlinkSync(path.join(OUT, f));
  const b = await chromium.launch();
  const ctx = await b.newContext({
    viewport: { width: W, height: H },
    deviceScaleFactor: 1.875,
    userAgent: 'Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
  });
  const p = await ctx.newPage();
  await p.goto('http://localhost:5173/');
  await p.waitForTimeout(2000);
  const icon = 'data:image/png;base64,' + fs.readFileSync(path.join(__dirname, '../../store/icon-512.png')).toString('base64');
  await p.evaluate(({ STYLE, icon }) => {
    const { store } = window.__teachly;
    store.setSettings({ tbAlign: 'middle', subject: null, penSlots: ['#111827', '#db0000', '#174ebd'] });
    store.commit([{ ...store.page, bg: '#ffffff', pattern: 'lines', els: [] }], 0);
    store.setTool({ tool: 'select', color: '#111827', shapeColor: '#174ebd', fontSize: 24 });
    const st = document.createElement('style');
    st.textContent = STYLE;
    document.head.appendChild(st);
    const cap = document.createElement('div');
    cap.className = 'v-cap';
    document.body.appendChild(cap);
    const dot = document.createElement('div');
    dot.className = 'v-dot';
    dot.style.display = 'none';
    document.body.appendChild(dot);
    addEventListener('pointermove', (e) => { dot.style.display = ''; dot.style.left = e.clientX + 'px'; dot.style.top = e.clientY + 'px'; }, true);
    addEventListener('pointerdown', () => dot.classList.add('down'), true);
    addEventListener('pointerup', () => dot.classList.remove('down'), true);
    const card = document.createElement('div');
    card.className = 'v-card';
    card.innerHTML = `<img src="${icon}"><h1>Physica Notes</h1><p>Smooth notes and digital board</p><p style="font-size:22px;opacity:.85">How to use it in one minute</p>`;
    document.body.appendChild(card);
    window.vcap = (n, t) => { cap.classList.remove('on'); setTimeout(() => { cap.innerHTML = (n ? `<b>${n}</b>` : '') + t; cap.classList.add('on'); }, 250); };
    window.vcapOff = () => cap.classList.remove('on');
    window.vcard = (html) => { card.innerHTML = html; card.classList.remove('gone'); };
    window.vcardOff = () => card.classList.add('gone');
    window.vact = (a) => { const x = document.createElement('button'); x.dataset.act = a; document.querySelector('.tb-left').appendChild(x); x.click(); x.remove(); };
  }, { STYLE, icon });
  await p.waitForTimeout(300);

  // ---- capture ----
  const cdp = await ctx.newCDPSession(p);
  const frames = [];
  let n = 0;
  cdp.on('Page.screencastFrame', async (f) => {
    const name = `f${String(n++).padStart(5, '0')}.jpg`;
    fs.writeFileSync(path.join(OUT, name), Buffer.from(f.data, 'base64'));
    frames.push([name, f.metadata.timestamp]);
    await cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {});
  });
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 92, maxWidth: 1920, maxHeight: 1080, everyNthFrame: 1 });

  const wait = (ms) => p.waitForTimeout(ms);
  const cap = (num, t) => p.evaluate(([a, b]) => window.vcap(a, b), [num, t]);
  const move = async (x, y, steps = 12) => { await p.mouse.move(x, y, { steps }); };
  const tap = async (sel) => {
    if (!(await p.$(sel))) await p.screenshot({ path: path.join(OUT, 'fail.png') });
    const r = await p.$eval(sel, (e) => { const q = e.getBoundingClientRect(); return [q.left + q.width / 2, q.top + q.height / 2]; });
    await move(r[0], r[1], 14);
    await wait(150);
    await p.mouse.down();
    await wait(90);
    await p.mouse.up();
    await wait(250);
  };
  // a pen stroke through points, at a natural writing speed
  const stroke = async (pts, ms = 6) => {
    await move(pts[0][0], pts[0][1], 8);
    await p.mouse.down();
    for (let i = 1; i < pts.length; i++) {
      const [x0, y0] = pts[i - 1], [x1, y1] = pts[i];
      const k = Math.max(2, Math.round(Math.hypot(x1 - x0, y1 - y0) / 4));
      for (let j = 1; j <= k; j++) {
        await p.mouse.move(x0 + ((x1 - x0) * j) / k, y0 + ((y1 - y0) * j) / k);
        await wait(ms);
      }
    }
    await p.mouse.up();
    await wait(60);
  };
  const arc = (cx, cy, rx, ry, a0, a1, n = 24) => Array.from({ length: n + 1 }, (_, i) => { const a = a0 + ((a1 - a0) * i) / n; return [cx + Math.cos(a) * rx, cy + Math.sin(a) * ry]; });
  // "Hello" in simple hand strokes at (x, y), size s
  const hello = async (x, y, s, c) => {
    await stroke([[x, y], [x + 2, y + s]]);
    await stroke([[x + s * 0.55, y], [x + s * 0.57, y + s]]);
    await stroke([[x + 2, y + s * 0.5], [x + s * 0.56, y + s * 0.48]]);
    const ex = x + s * 0.95, ey = y + s * 0.68;
    await stroke([[ex - s * 0.22, ey], [ex + s * 0.22, ey], ...arc(ex, ey, s * 0.22, s * 0.3, 0, -Math.PI * 1.75, 20)]);
    await stroke([[x + s * 1.38, y], [x + s * 1.4, y + s]]);
    await stroke([[x + s * 1.62, y], [x + s * 1.64, y + s]]);
    await stroke(arc(x + s * 2.02, y + s * 0.68, s * 0.24, s * 0.31, -Math.PI / 2, Math.PI * 1.55, 26));
  };

  // 0. title card (≈4 s)
  await wait(3400);
  await p.evaluate(() => window.vcardOff());
  await wait(800);

  // 1. write (≈9 s)
  await cap(1, 'Choose the pen and write');
  await wait(700);
  await tap('.tb-left [data-tool=pen]');
  await wait(500);
  await hello(250, 130, 56, '#111827');
  await wait(300);
  await cap(1, 'Your three colours are one tap away');
  await tap('.pr-dot[data-slot="1"]');
  await stroke(Array.from({ length: 30 }, (_, i) => [250 + i * 5, 214 + Math.sin(i / 3) * 4]), 4);
  await tap('.pr-dot[data-slot="2"]');
  await stroke([[460, 160], [520, 160], [508, 150], [520, 160], [508, 170]]);
  await tap('.pr-dot[data-slot="0"]');
  await wait(400);

  // 2. shapes (≈7 s)
  await cap(2, 'Shapes: circle, line or rectangle');
  await tap('.tb-left [data-tool=shape]');
  await p.keyboard.press('Escape');
  await wait(300);
  const deselect = () => p.evaluate(() => window.__teachly.store.clearSelection());
  await tap('.ps-btn[data-qshape="circle"]');
  await stroke([[600, 110], [680, 180]], 8);
  await deselect();
  await tap('.ps-btn[data-qshape="rect"]');
  await stroke([[720, 110], [840, 180]], 8);
  await deselect();
  await tap('.ps-btn[data-qshape="line"]');
  await stroke([[600, 220], [840, 220]], 6);
  await deselect();
  await wait(500);

  // 3. text with size (≈7 s)
  await cap(3, 'Type text and change its size');
  await p.evaluate(() => window.__teachly.store.setTool({ tool: 'text' }));
  await wait(300);
  await move(250, 280);
  await p.mouse.down(); await p.mouse.up();
  await wait(400);
  await p.keyboard.type('Plan for the week', { delay: 55 });
  await tap('.text-sizebar [data-ts="1"]');
  await tap('.text-sizebar [data-ts="1"]');
  await wait(400);
  await p.keyboard.press('Escape');
  await wait(400);

  // 4. pages (≈7 s)
  await cap(4, 'Add pages and move between them');
  await tap('[data-act=pages]');
  await wait(600);
  await tap('[data-pg="add"]');
  await wait(900);
  await tap('.page-thumb[data-i="0"]');
  await wait(700);
  await tap('[data-act=pages]');
  await wait(400);

  // 5. graph (≈6 s)
  await cap(5, 'Draw a graph from any equation');
  await p.evaluate(() => { localStorage.setItem('teachly.graphBg', 'light'); window.vact('graph'); });
  await wait(900);
  await tap('.gx-ex >> nth=1');
  await wait(2200);
  await tap('.panel.g-panel .panel-head .icon-btn');
  await wait(400);

  // 6. ruler and protractor (≈5 s)
  await cap(6, 'Ruler, protractor and compass');
  // the ruler in the empty lower part of the page; a wobbly line along its top edge comes out straight
  const top = await p.evaluate(() => {
    const bd = window.teachly.board, ins = bd.instruments;
    ins.toggle('ruler');
    const r = ins.list[0];
    const r0 = bd.el.getBoundingClientRect();
    [r.x, r.y] = bd.toWorld(150, 430);
    bd.invalidate('overlay');
    const [sx, sy] = bd.toScreen(r.x, r.y);
    return [sx + r0.left, sy + r0.top];
  });
  await wait(600);
  await p.evaluate(() => window.__teachly.store.setTool({ tool: 'pen' }));
  await stroke(Array.from({ length: 40 }, (_, i) => [top[0] + 30 + i * 12, top[1] - 6 + (i % 2 ? -4 : 3)]), 5);
  await wait(800);
  await p.evaluate(() => { window.teachly.board.instruments.list.length = 0; window.teachly.board.invalidate('overlay'); });

  // 7. classroom tools (≈5 s)
  await cap(7, 'Timer, poll and more for your class');
  await p.evaluate(() => window.vact('timer'));
  await wait(500);
  await p.evaluate(() => window.vact('poll'));
  await wait(400);
  await p.evaluate(() => { const t = document.querySelectorAll('.qtimer'); if (t[0]) Object.assign(t[0].style, { left: '520px', top: '90px' }); if (t[1]) Object.assign(t[1].style, { left: '760px', top: '90px' }); });
  await wait(2600);
  await p.evaluate(() => document.querySelectorAll('.qtimer').forEach((e) => e.remove()));

  // 8. save (≈4 s)
  await cap(8, 'Save as PDF or back up all your notebooks');
  await tap('[data-pop=menu]');
  await wait(3000);
  await p.keyboard.press('Escape');
  await p.evaluate(() => window.vcapOff());
  await wait(400);

  // end card (≈4 s)
  await p.evaluate((icon) => window.vcard(`<img src="${icon}"><h1>Physica Notes</h1><p>No login · No ads · Works offline</p><div class="pill">Get it on Google Play</div>`), icon);
  await wait(5000);

  await cdp.send('Page.stopScreencast');
  await wait(300);
  // durations for ffmpeg's concat list
  const lines = [];
  for (let i = 0; i < frames.length; i++) {
    const d = i + 1 < frames.length ? frames[i + 1][1] - frames[i][1] : 0.5;
    lines.push(`file '${frames[i][0]}'`, `duration ${Math.max(0.001, d).toFixed(4)}`);
  }
  lines.push(`file '${frames[frames.length - 1][0]}'`);
  fs.writeFileSync(path.join(OUT, 'list.txt'), lines.join('\n') + '\n');
  console.log(`${frames.length} frames, ${(frames.at(-1)[1] - frames[0][1]).toFixed(1)} s`);
  await b.close();
})();
