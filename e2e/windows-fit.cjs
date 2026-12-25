// Phones of five sizes, upright and on their side: every window opens whole on the screen, and each of its buttons is on
// the screen, on top, and (in a list) can be brought there by a finger. (The scoreboard's close button was 70 px outside,
// the timer's Start below the edge of a phone on its side, the last buttons of a selected table behind the toolbar.)
// Env: ONLY=name,name  SIZES=360x740  OUT=dir (pictures of all of them)
const { chromium } = require('playwright');
const { check, finish } = require('./lib.cjs');
const T = (act) => ['[data-pop=tools]', `.pm-item[data-act=${act}]`];
const M = (act) => ['[data-pop=menu]', `[data-act=${act}]`];
// [name, what to tap one after the other]; '#ink' selects that thing, '!…' is a script run in the page
const WINS = [
  ['pen tray', '[data-tool=pen]'], ['eraser', '[data-tool=eraser]', '[data-tool=eraser]'], ['shapes', '!window.teachly.action("tool:pen")', '[data-tool=shape]'], ['insert', '[data-pop=insert]'], ['tools', '[data-pop=tools]'], ['menu', '[data-pop=menu]'],
  ['settings', ...M('settings-page')], ['edit toolbar', ...M('tbedit')], ['save pdf', ...M('export')], ['share', ...M('share-app')], ['guide', ...M('guide')], ['subject', ...M('subject')], ['subject chapter', ...M('subject'), '.subj-picker button[data-cls], .subj-picker button:not([aria-label=Close])'],
  ['pages', '[data-act=pages]'], ['pages in one column', '[data-act=pages]', '[data-pg=cols]'], ['all pages', '[data-act=pages]', '[data-pg=expand]'], ['notebooks', '.nb-corner'], ['new notebook', '.nb-corner', '.lib-new', '[data-lib=new]'],
  ['timer', ...T('timer')], ['timer big', ...T('timer'), '.tmr [data-a=big]'], ['stopwatch', ...T('timer'), '.tmr [data-mode=up]'], ['scoreboard', ...T('score')], ['scoreboard big', ...T('score'), '.sb2-bar button:last-child'], ['scoreboard 6 teams', ...T('score'), ...Array(4).fill('.sb2-bar button:first-child')],
  ['graph', ...T('graph')], ['equation', '[data-pop=insert]', '[data-act=equation]'], ['equation as code', '[data-pop=insert]', '[data-act=equation]', '[data-mode]'], ['calculator', ...T('calc')], ['random picker', ...T('picker')], ['poll', ...T('poll')],
  ['spotlight', ...T('spotlight')], ['cover', ...T('curtain')], ['cover bottom', ...T('curtain'), '.curtain [data-side=bottom]'], ['cover left', ...T('curtain'), '.curtain [data-side=left]'], ['cover right', ...T('curtain'), '.curtain [data-side=right]'],
  ['magnifier', ...T('magnifier')], ['zoom writing', ...T('zoomwrite')], ['ruler', ...T('ruler')], ['compass', ...T('compass')], ['my elements', '[data-pop=insert]', '[data-act=elements]'], ['new table', '[data-pop=insert]', '[data-act=table]'],
  ['line', '#ink'], ['line style', '#ink', '[data-sec=style]'], ['line link', '#ink', '[data-sec=link]'], ['text', '#words'], ['text style', '#words', '[data-sec=style]'], ['table', '#table'], ['table style', '#table', '[data-sec=table]'], ['table colours', '#table', '[data-sec=style]'], ['all three', '#ink,words,table'], ['all three style', '#ink,words,table', '[data-sec=style]'],
];
// what each of these windows is for: seen at once, without scrolling (at least half of the name)
const MAIN = {
  timer: '.tm-go', 'timer big': '.tm-go', stopwatch: '.tm-go', 'random picker': '[data-pick]', poll: '.poll [data-a=go]', scoreboard: '.sb2-score', 'scoreboard big': '.sb2-score', 'scoreboard 6 teams': '.sb2-score',
  'save pdf': '.dl-go', graph: '.gr-put', equation: '.eq-foot .primary', 'equation as code': '.eq-foot .primary', 'new notebook': '.dl-go', pages: '.pages-panel [data-pg=add]', cover: '.curtain [data-a=close]', 'cover bottom': '.curtain [data-a=close]', calculator: '.calc-panel button',
};
(async () => {
  const b = await chromium.launch();
  const url = process.env.URL || 'http://localhost:5173/', only = process.env.ONLY?.split(',');
  const one = async (size) => {
    const [w, h] = size.split('x').map(Number), said = [];
    const ctx = await b.newContext({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true, deviceScaleFactor: process.env.OUT ? 2 : 1 });
    await ctx.addInitScript(() => { sessionStorage.setItem('teachly.quickStart', '1'); localStorage.setItem('teachly.settings', JSON.stringify({ welcomeDone: true })); });
    const p = await ctx.newPage(), errs = [];
    p.on('pageerror', (e) => errs.push(e.message));
    p.on('dialog', (d) => d.dismiss());
    for (const [name, ...taps] of WINS) {
      if (only && !only.includes(name)) continue;
      await p.goto(url);
      const up = await p.waitForFunction(() => window.__teachly && window.teachly?.action, null, { timeout: 20000, polling: 100 }).then(() => true, () => false);
      if (!up) { // what was it waiting for?
        const w = await p.evaluate(async () => ({ state: document.readyState, app: [!!window.teachly, !!window.__teachly], sw: !!navigator.serviceWorker?.controller, frames: await Promise.race([new Promise((r) => requestAnimationFrame(() => r('yes'))), new Promise((r) => setTimeout(() => r('none in 2 s'), 2000))]), files: performance.getEntriesByType('resource').map((r) => `${r.name.split('/').pop()} ${Math.round(r.responseEnd)}`).slice(-12) }));
        said.push([`${size} ${name}: the app starts`, false, JSON.stringify(w) + errs.slice(-3).join(' | ')]);
        continue;
      }
      await p.waitForTimeout(350);
      await p.evaluate(() => {
        for (const k of ['teachly.timer', 'teachly.score', 'teachly.scoreBig', 'teachly.graph']) localStorage.removeItem(k);
        const { store } = window.__teachly;
        while (store.doc.pages.length < 5) store.addPage();
        store.goTo(0);
        if (!store.page.els.length) store.addEls([
          { id: 'ink', type: 'path', pts: [300, 300, 0.5, 400, 360, 0.5, 520, 300, 0.5], style: 'pen', color: '#ffffff', size: 4, opacity: 1 },
          { id: 'words', type: 'text', text: 'Snell’s law', x: 300, y: 430, w: 400, h: 90, rot: 0, color: '#ffffff', fontSize: 60 },
          { id: 'table', type: 'table', rows: 2, cols: 2, cells: [['u', 'v'], ['10', '20']], header: true, color: '#ffffff', fill: null, headerFill: '#0f766e', fontSize: 40, x: 700, y: 550, w: 600, h: 200, rot: 0 },
        ]);
      });
      await p.waitForTimeout(150);
      let miss = '';
      for (const t of taps) {
        if (t[0] === '!') { await p.evaluate(t.slice(1)); await p.waitForTimeout(200); continue; }
        if (t[0] === '#') { await p.evaluate((ids) => { const { store } = window.__teachly; store.setTool({ tool: 'select' }); store.select(ids); }, t.slice(1).split(',')); await p.waitForTimeout(350); continue; }
        await p.waitForSelector(t, { state: 'attached', timeout: 6000 }).catch(() => {}); // (some windows are loaded when first opened)
        const e = (await p.$$(t)).pop();
        if (!e) { miss = `${t} is not there`; break; }
        await e.scrollIntoViewIfNeeded().catch(() => {});
        await e.tap({ timeout: 2500 }).catch((x) => { miss = `${t}: ${String(x.message).split('\n')[0]}`; });
        await p.waitForTimeout(400);
      }
      if (MAIN[name] && !miss) await p.waitForSelector(MAIN[name], { state: 'attached', timeout: 6000 }).catch(() => {});
      await p.waitForFunction(() => !document.getAnimations().some((a) => a.playState === 'running' && a.effect?.getTiming().iterations !== Infinity), null, { timeout: 3000 }).catch(() => {});
      const bad = miss ? [miss] : await p.evaluate((main) => {
        const W = innerWidth, H = innerHeight, bad = [], nm = (e) => (e.title || e.getAttribute('aria-label') || e.textContent.trim() || String(e.className)).slice(0, 24);
        const over = (e) => { const q = e.getBoundingClientRect(); return Math.round(Math.max(-q.left, q.right - W, -q.top, q.bottom - H)); };
        /** The nearest thing a finger can scroll to bring `e` into view (nothing on the way may keep the finger for itself). */
        const scroller = (e) => {
          for (let a = e.parentElement, free = getComputedStyle(e).touchAction !== 'none'; a && free; a = a.parentElement) {
            const s = getComputedStyle(a);
            if ((/auto|scroll/.test(s.overflowY) && a.scrollHeight > a.clientHeight + 1) || (/auto|scroll/.test(s.overflowX) && a.scrollWidth > a.clientWidth + 1)) return s.touchAction === 'none' ? null : a;
            free = s.touchAction !== 'none';
          }
          return null;
        };
        const modal = [...document.querySelectorAll('.sv-back, .pgs, .library, .guide, .subj-picker')].pop();
        // the page itself moved sideways, or a window is wider than what shows of it: something in it is pressed off the screen
        for (const e of document.querySelectorAll('.panel, .panel-body, .sv-box, .dl-box, .popover, .tmr, .pages-panel, .props-panel, .curtain-bar, .focus-bar')) {
          if (e.closest('[hidden]') || !e.offsetWidth) continue;
          if (over(e) > 1) bad.push(`.${String(e.className).split(' ').slice(0, 2).join('.')} sticks out ${over(e)}px`);
          if (e.scrollWidth > e.clientWidth + 2 && getComputedStyle(e).overflowX !== 'visible' && !/pop-tray/.test(e.className)) bad.push(`.${String(e.className).split(' ').slice(0, 2).join('.')} is ${e.scrollWidth - e.clientWidth}px wider inside`);
        }
        for (const e of document.querySelectorAll('#app button, #app input:not([type=file]), #app select, #app textarea, body > .sv-back button')) {
          const s = getComputedStyle(e);
          if (!e.offsetWidth || !e.offsetHeight || s.visibility === 'hidden' || +s.opacity < 0.05 || s.pointerEvents === 'none' || e.disabled || e.closest('[hidden], .toolbars, .nb-corner, .back-pill, .split-ctl, .hexdock')) continue;
          if (modal && !modal.contains(e)) continue;
          let seenAt = 1;
          for (let a = e; a; a = a.parentElement) seenAt = Math.min(seenAt, +getComputedStyle(a).opacity);
          if (seenAt < 0.05) continue; // in a part that is folded away
          const sc = scroller(e);
          const seen = () => { const q = e.getBoundingClientRect(), x = q.left + q.width / 2, y = q.top + q.height / 2, on = document.elementFromPoint(x, y); return over(e) > 1 ? `${over(e)}px outside` : on && (on === e || e.contains(on) || on.contains(e) || on.closest('label')?.contains(e)) ? '' : `under .${on && (on.className.baseVal ?? on.className)}`.slice(0, 40); };
          let why = seen();
          if (why && sc) { const at = []; for (let a = e.parentElement; a; a = a.parentElement) at.push([a, a.scrollTop, a.scrollLeft]); e.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' }); why = seen(); for (const [a, y, x] of at) (a.scrollTop = y), (a.scrollLeft = x); }
          if (why) bad.push(`${nm(e)} ${why}`);
        }
        const all = main ? [...document.querySelectorAll(main)].slice(0, 6) : [];
        if (main && !all.length) bad.push(`${main} is not there`);
        for (const e of all) {
          const q = e.getBoundingClientRect(), on = document.elementFromPoint(q.left + q.width / 2, q.top + q.height / 2);
          if (over(e) > 1 || !on || !(on === e || e.contains(on) || on.contains(e))) bad.push(`${nm(e)} is not seen at once`);
        }
        const list = document.querySelector('.pages-panel .pages-list');
        if (list && list.clientHeight * (list.getBoundingClientRect().height / (list.offsetHeight || 1)) < 100) bad.push(`the list of pages is only ${list.clientHeight}px high`);
        return [...new Set(bad)];
      }, MAIN[name]);
      if (process.env.OUT) await p.screenshot({ path: `${process.env.OUT}/${size}-${name.replace(/ /g, '-')}.png` });
      said.push([`${size} ${name}`, !bad.length, bad.slice(0, 6).join(' · ')]);
    }
    said.push([`${size}: no page errors`, !errs.length, errs.join(' | ')]);
    await ctx.close();
    return said;
  };
  const sizes = (process.env.SIZES || '320x640,360x740,412x860,740x360,860x412').split(',');
  for (const said of await Promise.all(sizes.map(one))) for (const s of said) check(...s);
  await b.close();
  finish();
})();
