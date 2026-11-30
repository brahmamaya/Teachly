// Renders tools/video/film.html frame by frame into a 4K (2160x3840) 9:16 H.264 video at 30 fps, with the film's
// original sound (tools/video/film-sound.py).
//   node tools/video/film.cjs CLIPSDIR OUT.mp4            (clips from film-clips.cjs)
//   node tools/video/film.cjs CLIPSDIR OUTDIR --stills 1,5,10   (a few frames as JPEG, to check the look)
const { chromium } = require('playwright');
const { spawn, execFileSync } = require('child_process');
const http = require('http');
const fs = require('fs');
const path = require('path');

const [CLIPS, OUT, flag, list] = process.argv.slice(2);
const FPS = 30;
const HERE = __dirname;
const FONTS = process.env.FONTS;
const PAGE = process.env.PAGE || 'film.html'; // film.html (9:16) or film16.html (16:9)
const K = process.env.K || '2'; // drawing scale: 2 = 4K, 1 = quick preview // folder with bebas.woff2, oswald-500.woff2, oswald-700.woff2 (OFL fonts from @fontsource)

/** the clip timeline for film.html: for each clip, [seconds from its start, frame file] */
function clipTimes() {
  const out = {};
  for (const name of fs.readdirSync(CLIPS)) {
    const f = path.join(CLIPS, name, 'list.txt');
    if (!fs.existsSync(f)) continue;
    let t = 0, cur = null;
    const rows = [];
    for (const line of fs.readFileSync(f, 'utf8').split('\n')) {
      const m = line.match(/^file '(.+)'$/), d = line.match(/^duration (.+)$/);
      if (m) { cur = m[1]; rows.push([+t.toFixed(4), cur]); }
      if (d) t += +d[1];
    }
    // a repeated last line (ffmpeg concat style) is not a new frame
    if (rows.length > 1 && rows.at(-1)[1] === rows.at(-2)[1]) rows.pop();
    out[name] = rows;
  }
  return out;
}

/** serves film.html, its fonts, the icon and the clip frames from one origin (so the canvas stays readable) */
function serve() {
  const map = (u) => {
    u = decodeURIComponent(u.split('?')[0]);
    if (u === '/' || u === '/' + PAGE) return path.join(HERE, PAGE);
    if (u === '/icon.png') return path.join(HERE, '../../store/icon-512.png');
    if (u.startsWith('/fonts/')) return path.join(FONTS, path.basename(u));
    if (u.startsWith('/clips/')) return path.join(CLIPS, u.slice(7));
    return null;
  };
  const types = { '.js': 'text/javascript', '.html': 'text/html', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2' };
  const srv = http.createServer((q, r) => {
    const f = map(q.url);
    if (!f || !fs.existsSync(f)) { r.writeHead(404); return r.end(); }
    r.writeHead(200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' });
    fs.createReadStream(f).pipe(r);
  });
  return new Promise((ok) => srv.listen(0, () => ok(srv)));
}

(async () => {
  const srv = await serve();
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 1080, height: 1920 } })).newPage();
  p.on('pageerror', (e) => console.error('page:', e.message));
  await p.goto(`http://localhost:${srv.address().port}/${PAGE}?k=${K}`);
  const eraseAt = fs.existsSync(path.join(CLIPS, 'erase-at.txt')) ? +fs.readFileSync(path.join(CLIPS, 'erase-at.txt'), 'utf8') : 6;
  const uiErase = fs.existsSync(path.join(CLIPS, 'ui-erase-at.txt')) ? +fs.readFileSync(path.join(CLIPS, 'ui-erase-at.txt'), 'utf8') : 10;
  const ptrs = {}; for (const n of fs.readdirSync(CLIPS)) { const f = path.join(CLIPS, n, 'ptr.json'); if (fs.existsSync(f)) ptrs[n] = JSON.parse(fs.readFileSync(f, 'utf8')); }
  await p.evaluate(([c, e, u, pt]) => { window.CLIPS = c; window.ERASE_AT = e; window.UI_ERASE_AT = u; window.PTRS = pt; }, [clipTimes(), eraseAt, uiErase, ptrs]);
  await p.evaluate(() => window.ready);
  const grab = async (t) => {
    await p.evaluate((x) => window.frameAt(x), t);
    const url = await p.evaluate(() => document.getElementById('c').toDataURL('image/jpeg', 0.93));
    return Buffer.from(url.slice(url.indexOf(',') + 1), 'base64');
  };

  if (flag === '--stills') {
    fs.mkdirSync(OUT, { recursive: true });
    for (const t of list.split(',').map(Number)) fs.writeFileSync(path.join(OUT, `still-${t}.jpg`), await grab(t));
  } else {
    const dur = await p.evaluate(() => window.DURATION);
    const tmp = OUT.replace(/\.mp4$/, '') + (process.env.PART ? `.part${process.env.PART.split('/')[0]}.mp4` : '.video.mp4');
    const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'mjpeg', '-i', '-',
      '-c:v', 'libx264', '-preset', 'medium', '-crf', '19', '-pix_fmt', 'yuv420p', '-profile:v', 'high', '-level', '5.2', tmp], { stdio: ['pipe', 'inherit', 'inherit'] });
    const total = Math.round(dur * FPS);
    const [pi, pn] = (process.env.PART || '0/1').split('/').map(Number);
    const first = Math.floor((total * pi) / pn), n = Math.floor((total * (pi + 1)) / pn) - first;
    const t0 = Date.now();
    for (let i = 0; i < n; i++) {
      const buf = await grab((first + i) / FPS);
      if (!ff.stdin.write(buf)) await new Promise((ok) => ff.stdin.once('drain', ok));
      if (i % 90 === 0) console.log(`${i}/${n} frames, ${((Date.now() - t0) / 1000).toFixed(0)} s`);
    }
    ff.stdin.end();
    await new Promise((ok) => ff.on('close', ok));
    if (process.env.PART) { console.log('part done', tmp); await b.close(); srv.close(); return; }
    const wav = OUT.replace(/\.mp4$/, '') + '.wav';
    execFileSync(process.env.PY || 'python3', [path.join(HERE, process.env.SOUND || 'film-sound.py'), wav], { stdio: 'inherit' });
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', tmp, '-i', wav, '-c:v', 'copy', '-c:a', 'aac', '-b:a', '256k', '-shortest', '-movflags', '+faststart', OUT]);
    fs.rmSync(tmp); fs.rmSync(wav);
    console.log('done', OUT);
  }
  await b.close();
  srv.close();
})();
