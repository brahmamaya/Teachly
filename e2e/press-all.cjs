// Every button of the app is pressed once, on a phone, an iPad, a laptop and a classroom board: no error, no frozen
// screen, no empty window, nothing cut off at the edge of the screen, no "undefined" in what the teacher reads.
//   node e2e/press-all.cjs [phone|ipad|laptop|board]     (left out: all four, one after another)
// New buttons a press brings up are pressed too; so are those that come with each kind of thing when it is selected. Of a
// row of like things (colours, covers, shapes) only the first few are.
const { chromium } = require('playwright');
const { check, finish } = require('./lib.cjs');
const URL = process.env.URL || 'http://localhost:5173/';
const KINDS = {
  phone: { viewport: { width: 412, height: 860 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 },
  ipad: { viewport: { width: 1180, height: 820 }, hasTouch: true },
  laptop: { viewport: { width: 1366, height: 768 } },
  board: { viewport: { width: 1920, height: 1080 }, hasTouch: true, lite: true },
};
/** Screens to start from: the board, and the board with this thing selected. */
const STARTS = [[], ['#ink'], ['#shape'], ['#words'], ['#picture'], ['#table'], ['#tape'], ['#ink #words #shape']];
const LIKE = 3, DEEP = 5, SIDES = Number(process.env.SIDES || 3);
/** Leaves the app or the page: not pressed here. */
const NOT = /reload|physica\.in|share-app|data-act=restart/;

/** In the page: everything that can be pressed now, with its place. */
const LOOK = () => {
  const out = [];
  const name = (e) => {
    const data = [...e.attributes].filter((a) => /^data-(?!i$|id$|theme|state|on$)/.test(a.name)).map((a) => `${a.name}=${a.value}`).join(' ');
    const cls = [...e.classList].filter((c) => !/^(on|off|open|active|sel|fresh|just|dis|in|out|has|is-)/.test(c)).slice(0, 2).join('.');
    const words = (e.getAttribute('aria-label') || e.title || e.name || e.innerText || '').trim().replace(/\s+/g, ' ').slice(0, 40);
    return `${e.tagName.toLowerCase()}${cls ? `.${cls}` : ''} ${data} "${words}"`.replace(/\b(?=[a-z]*\d)[a-z0-9]{10,}\b/g, '#').replace(/\d{4,}/g, '#');
  };
  for (const e of document.querySelectorAll('button, [role=button], [role=switch], [role=tab], [role=menuitem], summary, select, input, label, a[href]')) {
    if (e.disabled || e.closest('[hidden], [inert], .leaving') || (e.tagName === 'INPUT' && e.closest('label'))) continue;
    const r = e.getBoundingClientRect(), s = getComputedStyle(e);
    if (r.width < 4 || r.height < 4 || s.visibility === 'hidden' || s.pointerEvents === 'none') continue;
    const data = [...e.attributes].filter((a) => a.name.startsWith('data-')).map((a) => a.name).join();
    const one = /data-(act|pop|set|lib|pg|sv|tab|tool|ps|wn|w|gx)\b/.test(data); // (each of these does something of its own)
    out.push({ key: name(e), like: one ? '' : `${e.tagName}.${[...e.classList].slice(0, 2).join('.')}|${data}|${e.parentElement?.className ?? ''}`.replace(/\b(on|off|active|sel)\b/g, '') });
  }
  return out;
};
/** In the page: bring the thing with this name into view and give its middle (null = something is on top of it). */
const PLACE = ([key, look]) => {
  const all = [...document.querySelectorAll('button, [role=button], [role=switch], [role=tab], [role=menuitem], summary, select, input, label, a[href]')].filter((e) => !e.disabled && !e.closest('[hidden], [inert], .leaving') && !(e.tagName === 'INPUT' && e.closest('label')));
  const names = new Function(`return (${look})`)()();
  const vis = all.filter((e) => { const r = e.getBoundingClientRect(), s = getComputedStyle(e); return !(r.width < 4 || r.height < 4 || s.visibility === 'hidden' || s.pointerEvents === 'none'); });
  const e = vis[names.findIndex((n) => n.key === key)];
  if (!e) return null;
  const inside = (r) => r.left + r.width / 2 > 0 && r.top + r.height / 2 > 0 && r.left + r.width / 2 < innerWidth && r.top + r.height / 2 < innerHeight;
  const under = (r) => document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
  const r0 = e.getBoundingClientRect(), u0 = under(r0);
  if (!inside(r0) || !u0 || (u0 !== e && !e.contains(u0))) e.scrollIntoView({ block: 'center', inline: 'center' }); // (off the screen, or scrolled out of sight in its list)
  const r = e.getBoundingClientRect();
  const x = r.left + r.width / 2, y = r.top + r.height / 2, on = document.elementFromPoint(x, y);
  if (!inside(r) || !on) return null;
  return on === e || e.contains(on) || on.contains(e) ? { x, y } : null;
};
/** In the page: what is wrong with what is on the screen now. */
const WRONG = async () => {
  const bad = [];
  const shown = (e) => { const r = e.getBoundingClientRect(), s = getComputedStyle(e); return r.width > 8 && r.height > 8 && s.visibility !== 'hidden' && Number(s.opacity) > 0.5 && !e.closest('[hidden], .leaving'); };
  const words = document.body.innerText.match(/.{0,30}(\bundefined\b|\bNaN\b|\[object \w+\]|\bnull\b).{0,30}/);
  if (words) bad.push(`odd words: ${words[0].trim()}`);
  // (once the opening movement is over)
  for (const end = performance.now() + 1000; performance.now() < end && document.getAnimations().some((a) => a.playState === 'running' && a.effect?.getTiming().iterations !== Infinity); ) await new Promise((r) => setTimeout(r, 50));
  for (const e of document.querySelectorAll('.popover, [role=dialog], .sv-box, .toast, .pages-panel, .widget')) {
    if (!shown(e)) continue;
    const r = e.getBoundingClientRect(), n = [...e.classList].slice(0, 3).join('.');
    if (r.left < -3 || r.top < -3 || r.right > innerWidth + 3 || r.bottom > innerHeight + 3) bad.push(`cut off at the edge: .${n} ${[r.left, r.top, r.right, r.bottom].map(Math.round)} of ${innerWidth}x${innerHeight}`);
    if (!e.innerText.trim() && !e.querySelector('svg, img, canvas, input')) bad.push(`empty window: .${n}`);
    const under = [0.1, 0.5, 0.9].flatMap((x) => [r.top + 5, r.top + r.height / 2, r.bottom - 5].map((y) => document.elementFromPoint(r.left + r.width * x, y)?.closest('.toolbars'))).filter((t) => t && !t.contains(e)).length;
    if (under) bad.push(`behind the toolbar: .${n} ${under} of 9 points`);
  }
  if (document.documentElement.scrollWidth > innerWidth + 1 || document.documentElement.scrollHeight > innerHeight + 1) bad.push(`the whole screen scrolls: ${document.documentElement.scrollWidth}x${document.documentElement.scrollHeight}`);
  return bad;
};

async function walk(b, kind) {
  const { lite, ...opts } = KINDS[kind];
  const done = new Set(), likes = new Map(), wrong = new Map(), covered = new Set(), under = new Map(), dead = new Map();
  let presses = 0;
  const tell = (what, how) => { if (!wrong.has(what)) wrong.set(what, how); };
  const jobs = STARTS.map((s) => [...s]); // paths of presses whose screens still have something new to press
  const side = async () => {
    const ctx = await b.newContext({ ...opts, serviceWorkers: 'block', acceptDownloads: true });
    await ctx.addInitScript((l) => {
      if (location.protocol === 'about:') return;
      sessionStorage.setItem('teachly.quickStart', '1'); // (no logo at the start)
      Object.defineProperty(navigator, 'hardwareConcurrency', { get: () => (l ? 4 : 8) });
      if (!sessionStorage.getItem('pa')) { localStorage.clear(); if (l) localStorage.setItem('teachly.settings', JSON.stringify({ boardMode: true, welcomeDone: true })); else localStorage.setItem('teachly.settings', JSON.stringify({ welcomeDone: true })); sessionStorage.setItem('pa', '1'); }
    }, !!lite);
    const p = await ctx.newPage();
    let path = [];
    const said = (m) => tell(m.slice(0, 160), path.join('  ›  '));
    p.on('pageerror', (e) => said(`error: ${e.message}`));
    p.on('console', (m) => m.type() === 'error' && !/Failed to load resource|net::/.test(m.text()) && said(`console: ${m.text()}`));
    p.on('dialog', (d) => { said(`browser box: ${d.message()}`); void d.dismiss(); });
    let away = 0; // (file pickers and downloads: they change nothing on the page)
    p.on('filechooser', () => { away++; }); // (nothing is chosen: the same as Cancel)
    p.on('download', () => { away++; });
    p.on('request', (r) => { if (!r.url().startsWith(URL.replace(/[^/]*$/, '')) && /^https?:/.test(r.url())) said(`request to another site: ${r.url()}`); });
    const fresh = async () => {
      if (p.url() === 'about:blank') await p.goto(URL);
      await p.waitForFunction(() => window.__teachly && window.teachly?.action, null, { timeout: 20000 });
      // the same start each time: one notebook of three pages with a bit of everything, on a device with nothing else
      await p.evaluate(async () => {
        const { store, library: L } = window.__teachly;
        for (const m of await L.listNotebooks(true)) await L.deleteNotebook(m.id);
        const keep = JSON.parse(localStorage.getItem('teachly.settings') ?? '{}');
        localStorage.clear();
        localStorage.setItem('teachly.settings', JSON.stringify({ welcomeDone: true, ...(keep.boardMode ? { boardMode: true } : {}) }));
        await L.saveNotebook(L.blankNotebook('Other', '#ffffff'));
        store.loadDoc(await L.saveNotebook(L.blankNotebook('Lesson', '#0b3d2e'))); // (the last one saved opens on start)
      });
      await p.goto(URL);
      await p.waitForFunction(() => window.__teachly?.store.doc.title === 'Lesson' && window.teachly?.action, null, { timeout: 20000 }).catch(() => {});
      await p.evaluate(() => {
        const { store } = window.__teachly;
        store.addPage(); store.addPage(); store.goTo(0);
        const c = document.createElement('canvas'); c.width = 120; c.height = 80; const g = c.getContext('2d'); g.fillStyle = '#38bdf8'; g.fillRect(10, 10, 80, 50);
        store.addEls([
          { id: 'ink', type: 'path', pts: [300, 300, 0.5, 420, 360, 0.5, 520, 300, 0.5], style: 'pen', color: '#ffffff', size: 4, opacity: 1 },
          { id: 'shape', type: 'path', pts: [600, 300, 0.5, 800, 300, 0.5, 700, 180, 0.5], style: 'shape', color: '#ef4444', size: 4, opacity: 1, closed: true, fill: null },
          { id: 'words', type: 'text', text: 'Snell’s law', x: 300, y: 420, w: 220, h: 44, rot: 0, color: '#ffffff', fontSize: 32 },
          { id: 'picture', type: 'image', src: c.toDataURL(), x: 860, y: 200, w: 180, h: 120, rot: 0 },
          { id: 'table', type: 'table', rows: 2, cols: 2, cells: [['u', 'v'], ['10', '20']], header: true, color: '#ffffff', fill: null, headerFill: '#0f766e', fontSize: 22, x: 600, y: 420, w: 240, h: 100, rot: 0 },
          { id: 'tape', type: 'tape', color: '#f59e0b', x: 900, y: 420, w: 160, h: 50, rot: 0 },
        ]);
      });
      await p.waitForFunction(() => document.elementFromPoint(innerWidth / 2, innerHeight / 3)?.closest('canvas, .board, .stage'), null, { timeout: 5000 }).catch(() => {});
      await p.waitForTimeout(250);
    };
    const press = async (key) => {
      if (key[0] === '#') { // (not a button: these things are selected)
        await p.evaluate((ids) => { const { store } = window.__teachly; store.setTool({ tool: 'select' }); store.select(ids); }, key.split(' ').map((x) => x.slice(1)));
        await p.waitForTimeout(300);
        return true;
      }
      const at = await p.evaluate(PLACE, [key, LOOK.toString()]).catch(() => null);
      if (!at) return false;
      if (opts.hasTouch) await p.touchscreen.tap(at.x, at.y); else await p.mouse.click(at.x, at.y);
      await p.waitForTimeout(330);
      presses++;
      return true;
    };
    const go = async (to) => { path = []; await fresh(); for (const k of to) { path = [...path, k]; if (!(await press(k))) return false; } return true; };
    const view = async () => (await p.evaluate(LOOK).catch(() => [])).filter((x) => !NOT.test(x.key));
    for (;;) {
      const at = jobs.shift();
      if (!at) { if (!busy) break; await p.waitForTimeout(200); continue; }
      busy++;
      try {
        if (!(await go(at))) continue;
        let now = await view();
        for (;;) {
          const next = now.find((x) => { if (done.has(x.key) || covered.has(at.join() + x.key)) return false; const n = likes.get(x.like) ?? 0; return !x.like || n < LIKE; });
          if (!next) break;
          done.add(next.key);
          if (next.like) likes.set(next.like, (likes.get(next.like) ?? 0) + 1);
          path = [...at, next.key];
          const a0 = away;
          await p.evaluate(() => {
            window.__did = 0;
            if (window.__eye) return;
            window.__eye = new MutationObserver((l) => { window.__did += l.length; });
            window.__eye.observe(document, { subtree: true, childList: true, characterData: true, attributes: true });
          }).catch(() => {});
          if (!(await press(next.key))) { done.delete(next.key); covered.add(at.join() + next.key); under.set(next.key, at.join('  ›  ')); continue; }
          if (away === a0 && !(await p.evaluate(() => window.__did).catch(() => 1))) dead.set(next.key, at.join('  ›  '));
          const t0 = Date.now();
          const bad = await Promise.race([p.evaluate(WRONG).catch((e) => [`the page went away: ${String(e).slice(0, 80)}`]), new Promise((r) => setTimeout(() => r(['frozen for 5 s']), 5000))]);
          for (const w of bad) tell(w, path.join('  ›  '));
          if (Date.now() - t0 > 1500 && !bad.includes('frozen for 5 s')) tell(`slow answer (${Date.now() - t0} ms)`, path.join('  ›  '));
          const after = await view();
          const names = (l) => l.map((x) => x.key).join('\n');
          if (names(after) === names(now)) continue;
          // something new on the screen: its buttons are pressed from there, and this screen is made again
          if (after.some((x) => !done.has(x.key) && !now.some((y) => y.key === x.key)) && path.length < DEEP) jobs.push(path);
          if (!(await go(at))) break;
          now = await view();
        }
      } catch (e) { tell(`the walk stopped: ${String(e.message).slice(0, 120)}`, path.join('  ›  ')); } finally { busy--; }
    }
    await ctx.close();
  };
  let busy = 0;
  await Promise.all(Array.from({ length: SIDES }, side));
  // shown somewhere, but something was on top of it every time
  const never = [...under].filter(([k]) => !done.has(k));
  return { done, wrong, presses, never, dead };
}

(async () => {
  const b = await chromium.launch();
  for (const kind of process.argv[2] ? [process.argv[2]] : Object.keys(KINDS)) {
    const t0 = Date.now();
    const { done, wrong, presses, never, dead } = await walk(b, kind);
    check(`${kind}: ${done.size} different buttons pressed`, done.size > 150, `${presses} presses, ${Math.round((Date.now() - t0) / 1000)} s`);
    for (const [w, how] of wrong) check(`${kind}: ${w}`, false, `\n        after: ${how}`);
    if (process.env.LIST) { for (const k of done) console.log('   ', k); for (const [k, at] of never) console.log('    never on top:', k, ' after:', at); for (const [k, at] of dead) console.log('    nothing happened:', k, ' after:', at); }
  }
  await b.close();
  finish();
})();
