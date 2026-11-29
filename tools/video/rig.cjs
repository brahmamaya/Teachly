// Shared recorder for the short feature videos: opens the app (dev server), adds a caption pill, a visible finger, a
// title and an end card, captures the screen frame by frame (Chrome screencast) and writes list.txt (frame timing for
// ffmpeg) and scenes.json (when each caption starts). Each video file only describes its steps:
//   require('./rig.cjs').record(OUTDIR, { title, sub, end }, async (v) => { await v.cap(1, '…'); … });
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

// 1024x576 drawn at 1.875x: 1920x1080 frames with buttons big enough to see (a video can ask for more room: size)
const SIZES = { normal: [1024, 576, 1.875], roomy: [1280, 720, 1.5] };

const STYLE = `
  .v-cap{position:fixed;left:50%;top:18px;translate:-50% 0;z-index:99999;display:flex;align-items:center;gap:10px;max-width:86vw;
    padding:8px 18px 8px 8px;border-radius:999px;background:rgba(6,40,37,.93);color:#f0fdfa;
    font:600 19px 'Exo 2',system-ui,sans-serif;box-shadow:0 10px 30px rgba(0,0,0,.35);
    border:1px solid rgba(94,234,212,.35);opacity:0;transition:opacity .35s ease,translate .35s ease;pointer-events:none}
  .v-cap.on{opacity:1;translate:-50% 4px}
  .v-cap b{flex:none;display:grid;place-items:center;width:30px;height:30px;border-radius:50%;background:#2dd4bf;color:#053b35;font-size:16px}
  .v-cap small{display:block;font-size:14px;font-weight:500;color:#99f6e4;margin-top:1px}
  .v-dot{position:fixed;z-index:99998;width:30px;height:30px;margin:-15px 0 0 -15px;border-radius:50%;pointer-events:none;
    background:rgba(20,184,166,.22);border:2px solid rgba(255,255,255,.9);box-shadow:0 2px 10px rgba(0,0,0,.25);
    transition:transform .12s ease, background .12s ease}
  .v-dot.down{transform:scale(.72);background:rgba(20,184,166,.5)}
  .v-card{position:fixed;inset:0;z-index:100000;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;
    background:radial-gradient(120% 90% at 80% 10%,#14b8a6 0%,#0f766e 45%,#0b3b37 100%);color:#fff;
    font-family:'Exo 2',system-ui,sans-serif;transition:opacity .6s ease;text-align:center}
  .v-card.gone{opacity:0;pointer-events:none}
  .v-card img{width:120px;height:120px;border-radius:28px;box-shadow:0 20px 50px rgba(0,0,0,.35)}
  .v-card h1{margin:0;font-size:52px;font-weight:800}
  .v-card p{margin:0;font-size:24px;color:#ccfbf1;font-weight:500}
  .v-card .pill{margin-top:8px;padding:10px 22px;border-radius:999px;background:#ccfbf1;color:#064e47;font-size:20px;font-weight:700}
  .save-pill{display:none!important}
`;

async function record(OUT, cards, steps, setup) {
  const [W, H, DSF] = SIZES[cards.size || 'normal'];
  fs.mkdirSync(OUT, { recursive: true });
  for (const f of fs.readdirSync(OUT)) if (/^f\d+\.jpg$/.test(f)) fs.unlinkSync(path.join(OUT, f));
  const b = await chromium.launch();
  const ctx = await b.newContext({
    viewport: { width: W, height: H },
    deviceScaleFactor: DSF,
    userAgent: 'Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
  });
  const p = await ctx.newPage();
  await p.goto(process.env.URL || 'http://localhost:5173/');
  await p.waitForTimeout(2000);
  const icon = 'data:image/png;base64,' + fs.readFileSync(path.join(__dirname, '../../store/icon-512.png')).toString('base64');
  await p.evaluate(() => {
    const { store } = window.__teachly;
    store.setSettings({ tbAlign: 'middle', tbPos: 'bottom', tbY: undefined, subject: null, penSlots: ['#111827', '#db0000', '#174ebd'], bigControls: false, tbHidden: [], tbShown: [] });
    store.commit([{ ...store.page, bg: '#ffffff', pattern: 'lines', els: [] }], 0);
    store.setTool({ tool: 'pen', color: '#111827', shapeColor: '#174ebd', fontSize: 24 });
  });
  if (setup) await setup(p);
  await p.evaluate(({ STYLE, icon, cards }) => {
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
    card.innerHTML = `<img src="${icon}"><h1>${cards.title}</h1><p>${cards.sub}</p>`;
    document.body.appendChild(card);
    window.vcap = (n, t, sub) => { cap.classList.remove('on'); setTimeout(() => { cap.innerHTML = (n ? `<b>${n}</b>` : '') + `<span>${t}${sub ? `<small>${sub}</small>` : ''}</span>`; cap.classList.add('on'); }, 250); };
    window.vcapOff = () => cap.classList.remove('on');
    window.vcard = (html) => { card.innerHTML = html; card.classList.remove('gone'); };
    window.vcardOff = () => card.classList.add('gone');
    window.vact = (a) => { const x = document.createElement('button'); x.dataset.act = a; document.querySelector('.tb-left').appendChild(x); x.click(); x.remove(); };
  }, { STYLE, icon, cards });
  await p.waitForTimeout(300);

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
  const scenes = [];
  const move = (x, y, steps = 12) => p.mouse.move(x, y, { steps });
  const center = (sel) => p.$eval(sel, (e) => { e.scrollIntoView({ block: 'nearest' }); const q = e.getBoundingClientRect(); return [q.left + q.width / 2, q.top + q.height / 2]; });
  const v = {
    p, wait, move,
    /** a caption (with an optional second line), then a moment to read it */
    cap: async (num, t, sub = '') => {
      scenes.push({ n: num, text: t, at: frames.length ? frames.at(-1)[1] : 0 });
      await p.evaluate(([a, b, c]) => window.vcap(a, b, c), [num, t, sub]);
      await wait(700);
    },
    /** the finger goes to an element and taps it (measured after anything sliding has settled) */
    tap: async (sel) => {
      await wait(300);
      if (!(await p.$(sel))) { await p.screenshot({ path: path.join(OUT, 'fail.png') }); throw new Error('not found: ' + sel); }
      const [x, y] = await center(sel);
      await move(x, y, 14);
      await wait(150);
      await p.mouse.down();
      await wait(90);
      await p.mouse.up();
      await wait(250);
    },
    /** a pen stroke through points at a natural speed */
    stroke: async (pts, ms = 6) => {
      await move(pts[0][0], pts[0][1], 8);
      await p.mouse.down();
      for (let i = 1; i < pts.length; i++) {
        const [x0, y0] = pts[i - 1], [x1, y1] = pts[i];
        const k = Math.max(2, Math.round(Math.hypot(x1 - x0, y1 - y0) / 4));
        for (let j = 1; j <= k; j++) { await p.mouse.move(x0 + ((x1 - x0) * j) / k, y0 + ((y1 - y0) * j) / k); await wait(ms); }
      }
      await p.mouse.up();
      await wait(60);
    },
    /** drag a range slider to a fraction (0..1) of its width */
    slide: async (sel, frac) => {
      const r = await p.$eval(sel, (e) => { const q = e.getBoundingClientRect(); return [q.left, q.top + q.height / 2, q.width, (+e.value - +e.min) / (+e.max - +e.min)]; });
      await move(r[0] + r[2] * r[3], r[1], 10);
      await p.mouse.down();
      const to = r[0] + r[2] * frac;
      for (let i = 1; i <= 20; i++) { await p.mouse.move(r[0] + r[2] * r[3] + ((to - (r[0] + r[2] * r[3])) * i) / 20, r[1]); await wait(25); }
      await p.mouse.up();
      await wait(200);
    },
    arc: (cx, cy, rx, ry, a0, a1, k = 24) => Array.from({ length: k + 1 }, (_, i) => { const a = a0 + ((a1 - a0) * i) / k; return [cx + Math.cos(a) * rx, cy + Math.sin(a) * ry]; }),
    act: (a) => p.evaluate((x) => window.vact(x), a),
    store: (fn, arg) => p.evaluate(fn, arg),
  };

  await wait(3200);
  await p.evaluate(() => window.vcardOff());
  await wait(700);
  await steps(v);
  await p.evaluate(() => window.vcapOff());
  await wait(300);
  await p.evaluate(([icon, end]) => window.vcard(`<img src="${icon}"><h1>Physica Notes</h1><p>${end}</p><div class="pill">Google Play par try karo</div>`), [icon, cards.end]);
  await wait(4500);
  await cdp.send('Page.stopScreencast');
  await wait(300);
  const lines = [];
  for (let i = 0; i < frames.length; i++) {
    const d = i + 1 < frames.length ? frames[i + 1][1] - frames[i][1] : 0.5;
    lines.push(`file '${frames[i][0]}'`, `duration ${Math.max(0.001, d).toFixed(4)}`);
  }
  lines.push(`file '${frames.at(-1)[0]}'`);
  fs.writeFileSync(path.join(OUT, 'list.txt'), lines.join('\n') + '\n');
  const t0 = frames[0][1];
  fs.writeFileSync(path.join(OUT, 'scenes.json'), JSON.stringify(scenes.map((x) => ({ ...x, at: +(x.at ? x.at - t0 : 0).toFixed(2) })), null, 1));
  console.log(`${frames.length} frames, ${(frames.at(-1)[1] - t0).toFixed(1)} s`);
  await b.close();
}

module.exports = { record };
