// The Graph window: type any equation in a maths box (powers up, subscripts down, fractions stacked, as in a book)
// and see it drawn at once. Lines, curves, circles and other x–y curves, shaded regions (<, ≤), polar and parametric
// curves, points, and physics formulas with their own letters (v = u + at draws v against t). Letters that are not
// on an axis get a slider with ▶ play. Drag to move, pinch or scroll to zoom, touch a curve to read its point.
// "Put on board" places exactly what you see as one piece; "Edit graph" on it opens it here again.

import type { MathfieldElement } from 'mathlive';
import type { Board } from '../board';
import { liteDevice } from '../board';
import { uid } from '../geometry';
import { PAGE } from '../page';
import { drawEls, getImage, isDarkColor } from '../renderer';
import { store } from '../store';
import type { El, GraphSave, PathEl } from '../types';
import { icon } from '../ui/icons';
import { loadMath, mathPad, newField } from '../ui/mathfield';
import { closePanel, floatingPanel, toast } from '../ui/panel';
import { buildGraph, type Built, curveColor, fitView, fmt, type Line, squareUp, THEMES, type Theme, type View } from './draw';
import { type Analysis, analyze, sliderStart } from './model';
import { ReadError } from './parse';

const KEY = 'teachly.graph3';
const MAX = 8;

/** Ready-made equations, by kind, so a teacher can start with one tap and change it. */
const EXAMPLES: [string, [string, string][]][] = [
  ['Lines', [['y = 2x + 1', 'y=2x+1'], ['y = −x + 3', 'y=-x+3'], ['y = mx + c', 'y=mx+c'], ['x = 2', 'x=2'], ['y = 3', 'y=3']]],
  ['Curves', [['y = x² − 2', 'y=x^2-2'], ['y = ax² + bx + c', 'y=ax^2+bx+c'], ['y = x³ − 3x', 'y=x^3-3x'], ['y = √x', 'y=\\sqrt{x}'], ['y = 1/x', 'y=\\frac{1}{x}'], ['y = |x|', 'y=\\left|x\\right|'], ['y = eˣ', 'y=e^{x}'], ['y = ln x', 'y=\\ln x']]],
  ['Trig', [['y = sin x', 'y=\\sin x'], ['y = cos x', 'y=\\cos x'], ['y = tan x', 'y=\\tan x'], ['y = a sin(bx + c)', 'y=a\\sin\\left(bx+c\\right)'], ['y = sin⁻¹ x', 'y=\\sin^{-1}x']]],
  ['Circles', [['x² + y² = 9', 'x^2+y^2=9'], ['(x−1)² + (y+2)² = 4', '\\left(x-1\\right)^2+\\left(y+2\\right)^2=4'], ['Ellipse', '\\frac{x^2}{9}+\\frac{y^2}{4}=1'], ['y² = 4x', 'y^2=4x'], ['x² − y² = 1', 'x^2-y^2=1']]],
  ['Physics', [['v = u + at', 'v=u+at'], ['s = ut + ½at²', 's=ut+\\frac{1}{2}at^2'], ['F = kx', 'F=kx'], ['V = IR', 'V=IR'], ['x = A sin(ωt)', 'x=A\\sin\\left(\\omega t\\right)'], ['Projectile', 'y=x\\tan\\theta-\\frac{gx^2}{2u^2\\cos^2\\theta}']]],
  ['Polar', [['r = 2', 'r=2'], ['r = 1 + cos θ', 'r=1+\\cos\\theta'], ['r = 2 sin 3θ', 'r=2\\sin\\left(3\\theta\\right)'], ['r = θ', 'r=\\theta']]],
  ['Regions', [['y > x² − 2', 'y>x^2-2'], ['y ≤ 2x + 1', 'y\\le2x+1'], ['x² + y² < 9', 'x^2+y^2<9'], ['0 < y < x', '0<y<x']]],
  ['Points', [['(1, 2), (3, 4)', '\\left(1,2\\right),\\left(3,4\\right)'], ['(3cos t, 3sin t)', '\\left(3\\cos t,3\\sin t\\right)'], ['(t, t²)', '\\left(t,t^2\\right)']]],
];

interface Row {
  tex: string;
  hidden: boolean;
  /** The letter chosen to go across (physics formulas with several letters). */
  prefer?: string;
}
interface Live {
  row: Row;
  mf?: MathfieldElement;
  a?: Analysis;
  err?: string;
  legend?: { src: string; w: number; h: number };
  legendKey?: string;
}

function load(): GraphSave {
  const def: GraphSave = { rows: [{ tex: 'y=x^2-2', hidden: false }, { tex: 'y=\\sin x', hidden: false }], view: { x0: -6, x1: 6, y0: -4, y1: 6 }, grid: true, marks: true, deg: false, params: {} };
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? '') as GraphSave;
    if (Array.isArray(s.rows) && isFinite(s.view?.x0)) return { ...def, ...s };
  } catch {
    /* default */
  }
  return def;
}

/** v_0 → v₀ for buttons and hints. */
const pretty = (n: string) => n.replace(/_\{?(\d)\}?/g, (_, d: string) => '₀₁₂₃₄₅₆₇₈₉'[+d]).replace(/_\{?([a-z])\}?/g, '_$1');
const TRIG = /\\(sin|cos|tan|sec|csc|cot)/;
const REL = /=|<|>|\\le|\\ge|\\lt|\\gt|≤|≥/;

export function openGraph(host: HTMLElement, board: Board, edit?: PathEl): void {
  const wide = window.innerWidth >= 900 && window.innerHeight >= 560;
  const body = floatingPanel(host, { id: 'graph', title: edit ? 'Edit graph' : 'Graph', iconName: 'graph', width: wide ? 1000 : 440, className: `gr-panel ${wide ? 'gr-wide' : ''}`, onClose: () => stop() });
  if (!body) return;
  const s: GraphSave = edit?.graph ? structuredClone(edit.graph) : load();
  const view: View = { ...s.view };
  const params: Record<string, number> = { ...s.params };
  let grid = s.grid, marks = s.marks, deg = s.deg;
  const live: Live[] = (s.rows.length ? s.rows : [{ tex: '', hidden: false }]).slice(0, MAX).map((row) => ({ row: { ...row } }));
  let active = 0;
  let theme: Theme = s.theme ?? (() => {
    try {
      const v = localStorage.getItem('teachly.graphBg');
      if (v === 'dark' || v === 'light') return v;
    } catch {
      /* ignore */
    }
    return isDarkColor(store.page.bg) ? 'dark' : 'light';
  })();
  const lite = liteDevice();
  let exTab = 0;

  body.innerHTML = `
    <div class="gr-side">
      <div class="gr-ex">
        <div class="gr-extabs" role="tablist" aria-label="Examples">${EXAMPLES.map(([n], i) => `<button role="tab" data-extab="${i}" class="${i === 0 ? 'on' : ''}">${n}</button>`).join('')}</div>
        <div class="gr-exlist"></div>
      </div>
      <div class="gr-rows"></div>
      <button class="gr-add" data-add>${icon('plus', 16)}<span>Add equation</span></button>
      <div class="gr-sliders"></div>
      <div class="gr-pad"></div>
    </div>
    <div class="gr-main">
      <div class="gr-stage">
        <canvas class="gr-canvas" aria-label="Graph"></canvas>
        <div class="gr-zoom">
          <button data-z="in" title="Zoom in" aria-label="Zoom in">+</button>
          <button data-z="out" title="Zoom out" aria-label="Zoom out">−</button>
          <button data-z="fit" title="Fit to the curves" aria-label="Fit to the curves">${icon('fit', 16)}</button>
        </div>
        <div class="gr-tip" hidden></div>
        <div class="gr-loading">Getting the maths box ready…</div>
      </div>
      <div class="gr-bar">
        <button class="gr-chip" data-tog="grid" aria-pressed="${grid}">Grid</button>
        <button class="gr-chip" data-tog="marks" aria-pressed="${marks}" title="Roots, turning points and where curves meet">Points</button>
        <span class="gr-seg" role="group" aria-label="Angles in"><button data-deg="0" class="${deg ? '' : 'on'}">Rad</button><button data-deg="1" class="${deg ? 'on' : ''}">Deg</button></span>
        <span class="gr-bgpick" role="group" aria-label="Background">
          <button class="gr-bg ${theme === 'dark' ? 'on' : ''}" data-gbg="dark" title="Black background" aria-label="Black background"></button>
          <button class="gr-bg ${theme === 'light' ? 'on' : ''}" data-gbg="light" title="White background" aria-label="White background"></button>
        </span>
        <button class="gr-put" data-put>${edit ? 'Update on board' : 'Put on board'}</button>
      </div>
    </div>`;
  const $ = <T extends HTMLElement>(q: string) => body.querySelector(q) as T;
  const rowsEl = $('.gr-rows'), slidersEl = $('.gr-sliders'), exList = $('.gr-exlist'), tip = $('.gr-tip');
  const cv = $<HTMLCanvasElement>('.gr-canvas');
  const ctx = cv.getContext('2d')!;
  let ME: typeof MathfieldElement | null = null;
  let latex: typeof import('../io/latex') | null = null;

  // ---- saving (after a pause, never on every move) ------------------------------------------------------------
  const spec = (): GraphSave => ({ rows: live.map((l) => ({ ...l.row })), view: { ...view }, grid, marks, deg, params: { ...params }, theme });
  let saveT = 0;
  const save = () => {
    if (edit) return; // a board graph keeps its own copy; the window's last graph stays as it was
    clearTimeout(saveT);
    saveT = window.setTimeout(() => {
      try {
        localStorage.setItem(KEY, JSON.stringify(spec()));
      } catch {
        /* ignore */
      }
    }, 400);
  };

  // ---- reading the rows ------------------------------------------------------------------------------------------
  const readRow = (l: Live) => {
    l.a = undefined;
    l.err = undefined;
    l.legend = l.legendKey = undefined; // never show the old line's legend under a new line
    if (!l.row.tex.trim()) return;
    try {
      l.a = analyze(l.row.tex, deg, l.row.prefer);
      // a quick test, so a mistake shows under the row instead of an empty graph
      for (const p of l.a.plots) if (p.kind === 'fx') p.f(0.5);
    } catch (e) {
      l.err = e instanceof ReadError ? e.message : 'Check this line';
      l.a = undefined;
    }
  };
  const setEnv = (l: Live) => {
    if (!l.a) return;
    for (const sl of l.a.sliders) l.a.env[l.a.slot[sl]] = params[sl] ?? (params[sl] = sliderStart(sl));
  };
  const lines = (forBoard: boolean): Line[] =>
    live.flatMap((l, i) => {
      if (!l.a || l.row.hidden) return [];
      setEnv(l);
      return [{ a: l.a, color: curveColor(i, theme), legend: forBoard || l.legend ? l.legend : undefined, text: l.row.tex }];
    });

  /** The row typeset for the legend, with the slider values (y = a sin(bx) (a = 2, b = 1)). */
  const legendTex = (l: Live): string => {
    const a = l.a!;
    let t = l.row.tex;
    if (!REL.test(t) && a.plots[0]?.kind === 'fx') t = `${a.up}=${t}`;
    const vals = a.sliders.filter((sl) => sl !== 'e' && sl !== 'π').map((sl) => `${sl}=${fmt(params[sl]).replace('−', '-')}`);
    return vals.length ? `${t}\\quad\\left(${vals.join(',\\ ')}\\right)` : t;
  };
  let legT = 0;
  const legends = (now = false) => {
    clearTimeout(legT);
    const go = () => {
      if (!latex) return;
      live.forEach((l, i) => {
        if (!l.a) return (l.legend = undefined);
        const tex = legendTex(l), c = curveColor(i, theme), k = `${tex}|${c}`;
        if (k === l.legendKey) return;
        l.legendKey = k;
        try {
          const p = latex!.equationPicture(tex, c, 1);
          l.legend = p;
          const img = getImage(p.src);
          if (img.complete && img.naturalWidth) redraw();
          else void img.decode().then(redraw, () => {});
        } catch {
          l.legend = undefined;
        }
      });
      redraw();
    };
    if (now) go();
    else legT = window.setTimeout(go, 350);
  };

  // ---- rows -------------------------------------------------------------------------------------------------------
  const info = (l: Live, el: HTMLElement) => {
    const kind = el.querySelector('.gr-kind') as HTMLElement;
    const across = el.querySelector('.gr-across') as HTMLElement;
    kind.textContent = l.err ?? (l.a ? l.a.kind : '');
    kind.classList.toggle('bad', !!l.err);
    // physics formulas: choose which letter goes across
    const a = l.a;
    const cands = a && !(a.across === 'x' && a.up === 'y') && a.plots.every((p) => p.kind === 'fx' || p.kind === 'fy' || p.kind === 'implicit') ? [a.across, ...a.sliders.filter((x) => x !== 'e' && x !== 'π')] : [];
    across.innerHTML = cands.length > 1 ? `<span>${pretty(a!.up)} against</span>${cands.map((c) => `<button data-across="${c}" class="${c === a!.across ? 'on' : ''}">${pretty(c)}</button>`).join('')}` : '';
    across.parentElement!.classList.toggle('none', !kind.textContent && !across.childNodes.length);
  };
  const rowEls = () => [...rowsEl.querySelectorAll<HTMLElement>('.gr-row')];
  const renderRows = () => {
    rowsEl.replaceChildren(
      ...live.map((l, i) => {
        const el = document.createElement('div');
        el.className = `gr-row ${i === active ? 'on' : ''} ${l.row.hidden ? 'off' : ''}`;
        el.dataset.row = String(i);
        el.style.setProperty('--c', curveColor(i, theme));
        el.innerHTML = `<button class="gr-dot" data-hide="${i}" title="Show or hide" aria-label="Show or hide line ${i + 1}" aria-pressed="${!l.row.hidden}"></button><div class="gr-field"></div><button class="gr-x" data-del="${i}" title="Remove" aria-label="Remove line ${i + 1}">×</button><div class="gr-info"><span class="gr-kind"></span><span class="gr-across"></span></div>`;
        if (ME) {
          l.mf ??= field(l);
          el.querySelector('.gr-field')!.appendChild(l.mf);
        }
        info(l, el);
        return el;
      }),
    );
    ($('[data-add]') as HTMLElement).hidden = live.length >= MAX;
  };
  const field = (l: Live): MathfieldElement => {
    const mf = newField(ME!, l.row.tex, live.indexOf(l) === 0 ? '\\text{Type: }y=x^2' : '');
    mf.addEventListener('focus', () => {
      active = live.indexOf(l);
      rowEls().forEach((r, k) => r.classList.toggle('on', k === active));
      rowEls()[active]?.scrollIntoView({ block: 'nearest' }); // small screens: never behind the keypad
    });
    mf.addEventListener('input', () => typed(l));
    mf.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && live.length < MAX) {
        e.preventDefault();
        addRow('');
      }
    });
    return mf;
  };
  const typed = (l: Live) => {
    if (!l.mf) return;
    l.row.tex = l.mf.value;
    const was = l.a ? l.a.sliders.join() : '';
    readRow(l);
    const el = rowEls()[live.indexOf(l)];
    if (el) info(l, el);
    if ((l.a ? l.a.sliders.join() : '') !== was) renderSliders();
    redraw();
    legends();
    save();
  };
  const addRow = (tex: string) => {
    const l: Live = { row: { tex, hidden: false } };
    live.push(l);
    active = live.length - 1;
    readRow(l);
    renderRows();
    renderSliders();
    requestAnimationFrame(() => l.mf?.focus());
    return l;
  };

  // ---- sliders ----------------------------------------------------------------------------------------------------
  const playing = new Map<string, { dir: number; t: number }>();
  let playRaf = 0;
  const range = (sl: string): [number, number, number] => {
    const v = params[sl] ?? 0;
    if (deg && /θ|φ|α|β/.test(sl)) return [Math.min(-180, v), Math.max(180, v), 1];
    return [Math.min(-10, v), Math.max(10, v), 0.1];
  };
  const renderSliders = () => {
    const used = [...new Set(live.flatMap((l) => (l.a && !l.row.hidden ? l.a.sliders.filter((x) => x !== 'e' && x !== 'π') : [])))];
    const have = [...slidersEl.querySelectorAll<HTMLElement>('[data-p]')].map((e) => e.dataset.p!);
    if (used.join() === have.join()) return;
    for (const k of [...playing.keys()]) if (!used.includes(k)) playing.delete(k);
    slidersEl.innerHTML = used
      .map((p) => {
        params[p] ??= sliderStart(p);
        const [lo, hi, st] = range(p);
        return `<div class="gr-slider" data-p="${p}"><b>${pretty(p)}</b><input type="range" min="${lo}" max="${hi}" step="${st}" value="${params[p]}" data-param="${p}" aria-label="${p}"><input class="gr-num" type="number" step="${st}" value="${+params[p].toFixed(2)}" data-num="${p}" aria-label="${p} value"><button class="gr-play ${playing.has(p) ? 'on' : ''}" data-play="${p}" title="Play" aria-label="Play ${p}">${playing.has(p) ? '❚❚' : '▶'}</button></div>`;
      })
      .join('');
  };
  const setParam = (p: string, v: number, from?: HTMLElement) => {
    params[p] = v;
    const row = slidersEl.querySelector(`[data-p="${CSS.escape(p)}"]`);
    if (row) {
      const r = row.querySelector('[data-param]') as HTMLInputElement, n = row.querySelector('[data-num]') as HTMLInputElement;
      if (from !== r) {
        if (v < +r.min) r.min = String(v);
        if (v > +r.max) r.max = String(v);
        r.value = String(v);
      }
      if (from !== n) n.value = String(+v.toFixed(2));
    }
    redraw();
    legends();
  };
  const playStep = (t: number) => {
    playRaf = 0;
    if (!playing.size) return;
    for (const [p, st] of playing) {
      const dt = st.t ? Math.min(0.05, (t - st.t) / 1000) : 0;
      st.t = t;
      const [lo, hi] = range(p);
      let v = (params[p] ?? 0) + st.dir * dt * ((hi - lo) / 5);
      if (v > hi) (v = hi), (st.dir = -1);
      if (v < lo) (v = lo), (st.dir = 1);
      setParam(p, v);
    }
    playRaf = requestAnimationFrame(playStep);
  };
  const stop = () => {
    playing.clear();
    cancelAnimationFrame(playRaf);
    cancelAnimationFrame(raf);
    clearTimeout(legT);
    if (!edit) {
      clearTimeout(saveT);
      try {
        localStorage.setItem(KEY, JSON.stringify(spec()));
      } catch {
        /* ignore */
      }
    }
  };

  // ---- the live graph -----------------------------------------------------------------------------------------
  let raf = 0;
  let moving = false;
  let built: Built | null = null;
  let trace: { x: number; y: number; px: number; py: number; color: string } | null = null;
  const opts = (fast: boolean) => ({ theme, grid, marks, legend: true, fast, pi: !deg && live.some((l) => l.a && !l.row.hidden && l.a.across === 'x' && l.a.kind === 'Wave' && TRIG.test(l.row.tex)) });
  const draw = () => {
    raf = 0;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const W = cv.clientWidth, H = cv.clientHeight;
    if (!W || !H) return;
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) {
      cv.width = Math.round(W * dpr);
      cv.height = Math.round(H * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    built = buildGraph(lines(false), view, { x: 0, y: 0, w: W, h: H }, { ...opts(moving || (lite && playing.size > 0)), unit: 1 });
    drawEls(ctx, built.els, null);
    if (trace) {
      const T = THEMES[theme];
      ctx.fillStyle = trace.color;
      ctx.strokeStyle = T.bg;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(trace.px, trace.py, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  };
  const redraw = () => {
    if (!raf) raf = requestAnimationFrame(draw);
  };
  const showTip = () => {
    if (!trace) return void (tip.hidden = true);
    tip.hidden = false;
    tip.textContent = `(${fmt(trace.x)}, ${fmt(trace.y)})`;
    tip.style.setProperty('--c', trace.color);
    const W = cv.clientWidth;
    tip.style.left = `${Math.min(W - 130, Math.max(6, trace.px + 12))}px`;
    tip.style.top = `${Math.max(6, trace.py - 44)}px`;
  };
  /** The nearest drawn curve point (or key point) to a touch, within reach of a finger. */
  const curveAt = (sx: number, sy: number, reach: number) => {
    if (!built) return null;
    const W = cv.clientWidth, H = cv.clientHeight;
    let best: { px: number; py: number; color: string } | null = null, bd = reach;
    for (const m of built.marks) {
      const px = ((m.x - view.x0) / (view.x1 - view.x0)) * W, py = H - ((m.y - view.y0) / (view.y1 - view.y0)) * H;
      const d = Math.hypot(px - sx, py - sy);
      if (d < Math.min(bd, 18)) (bd = d), (best = { px, py, color: m.color });
    }
    if (!best) for (const c of built.curves) {
      const pts = c.pts;
      for (let i = 1; i < pts.length; i++) {
        const [ax, ay] = pts[i - 1], [bx, by] = pts[i];
        const dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy;
        const t = L ? Math.max(0, Math.min(1, ((sx - ax) * dx + (sy - ay) * dy) / L)) : 0;
        const px = ax + dx * t, py = ay + dy * t, d = Math.hypot(px - sx, py - sy);
        if (d < bd) (bd = d), (best = { px, py, color: curveColor(c.line, theme) });
      }
    }
    if (!best) return null;
    return { ...best, x: view.x0 + (best.px / W) * (view.x1 - view.x0), y: view.y1 - (best.py / H) * (view.y1 - view.y0) };
  };

  const fit = () => {
    const ls = lines(false);
    let v = fitView(ls, -6, 6);
    if (ls.some((l) => l.a.plots.some((p) => p.kind !== 'fx' && p.kind !== 'fy'))) v = squareUp(v, cv.clientWidth || 1, cv.clientHeight || 1);
    Object.assign(view, v);
    redraw();
    save();
  };
  const zoom = (k: number, cx = 0.5, cy = 0.5) => {
    const wx = view.x0 + (view.x1 - view.x0) * cx, wy = view.y1 - (view.y1 - view.y0) * cy;
    view.x0 = wx - (wx - view.x0) * k;
    view.x1 = wx + (view.x1 - wx) * k;
    view.y0 = wy - (wy - view.y0) * k;
    view.y1 = wy + (view.y1 - wy) * k;
    redraw();
  };

  // ---- touch: drag to move, pinch / wheel to zoom, touch a curve to read its point ----------------------------
  const pts = new Map<number, { x: number; y: number }>();
  let mode: 'pan' | 'trace' | 'pinch' | null = null;
  let last = { x: 0, y: 0, d: 0 };
  cv.style.touchAction = 'none';
  const pos = (e: PointerEvent) => {
    const r = cv.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  cv.addEventListener('pointerdown', (e) => {
    cv.setPointerCapture(e.pointerId);
    const p = pos(e);
    pts.set(e.pointerId, p);
    if (pts.size === 2) {
      const [a, b] = [...pts.values()];
      mode = 'pinch';
      moving = true;
      trace = null;
      showTip();
      last = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, d: Math.hypot(a.x - b.x, a.y - b.y) };
      return;
    }
    const hit = curveAt(p.x, p.y, e.pointerType === 'mouse' ? 12 : 24);
    mode = hit ? 'trace' : 'pan';
    trace = hit;
    moving = !hit;
    last = { x: p.x, y: p.y, d: 0 };
    showTip();
    redraw();
  });
  cv.addEventListener('pointermove', (e) => {
    const p = pos(e);
    if (!pts.has(e.pointerId)) {
      if (e.pointerType === 'mouse') {
        trace = curveAt(p.x, p.y, 12);
        showTip();
        redraw();
      }
      return;
    }
    pts.set(e.pointerId, p);
    const W = cv.clientWidth, H = cv.clientHeight;
    if (mode === 'pinch' && pts.size >= 2) {
      const [a, b] = [...pts.values()];
      const c = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, d: Math.hypot(a.x - b.x, a.y - b.y) };
      const dx = ((c.x - last.x) / W) * (view.x1 - view.x0), dy = ((c.y - last.y) / H) * (view.y1 - view.y0);
      view.x0 -= dx;
      view.x1 -= dx;
      view.y0 += dy;
      view.y1 += dy;
      if (last.d > 0 && c.d > 0) zoom(last.d / c.d, c.x / W, c.y / H);
      last = c;
    } else if (mode === 'pan') {
      const dx = ((p.x - last.x) / W) * (view.x1 - view.x0), dy = ((p.y - last.y) / H) * (view.y1 - view.y0);
      view.x0 -= dx;
      view.x1 -= dx;
      view.y0 += dy;
      view.y1 += dy;
      last = { ...p, d: 0 };
    } else if (mode === 'trace') {
      const hit = curveAt(p.x, p.y, 40);
      if (hit) trace = hit;
      showTip();
    }
    redraw();
  });
  const up = (e: PointerEvent) => {
    pts.delete(e.pointerId);
    if (pts.size === 0) {
      if (mode === 'pan' || mode === 'pinch') save();
      mode = null;
      moving = false;
      redraw();
    } else if (pts.size === 1 && mode === 'pinch') {
      mode = 'pan';
      last = { ...[...pts.values()][0], d: 0 };
    }
  };
  cv.addEventListener('pointerup', up);
  cv.addEventListener('pointercancel', up);
  cv.addEventListener('pointerleave', (e) => {
    if (e.pointerType === 'mouse' && !pts.size) {
      trace = null;
      showTip();
      redraw();
    }
  });
  let wheelT = 0;
  cv.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      const r = cv.getBoundingClientRect();
      moving = true;
      zoom(Math.exp(e.deltaY * 0.0015), (e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height);
      clearTimeout(wheelT);
      wheelT = window.setTimeout(() => {
        moving = false;
        redraw();
        save();
      }, 160);
    },
    { passive: false },
  );
  new ResizeObserver(redraw).observe(cv);

  // ---- buttons ----------------------------------------------------------------------------------------------------
  const renderEx = () => {
    exList.innerHTML = `<div class="fade-in">${EXAMPLES[exTab][1].map(([n, t]) => `<button class="gr-exb" data-ex="${encodeURIComponent(t)}">${n}</button>`).join('')}</div>`;
    body.querySelectorAll<HTMLElement>('[data-extab]').forEach((b) => b.classList.toggle('on', Number(b.dataset.extab) === exTab));
  };
  body.addEventListener('input', (e) => {
    const el = e.target as HTMLInputElement;
    if (el.dataset.param) setParam(el.dataset.param, Number(el.value), el);
    else if (el.dataset.num && el.value !== '' && isFinite(Number(el.value))) setParam(el.dataset.num, Number(el.value), el);
  });
  body.addEventListener('change', (e) => {
    if ((e.target as HTMLElement).closest('.gr-slider')) save();
  });
  body.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest('button') as HTMLElement | null;
    if (!b || b.closest('.mpad')) return;
    const d = b.dataset;
    if (d.extab !== undefined) {
      exTab = Number(d.extab);
      renderEx();
    } else if (d.ex !== undefined) {
      const tex = decodeURIComponent(d.ex);
      // fill the chosen line if it is empty, else a new line (or the chosen one when the list is full)
      let l = live[active];
      if (l?.row.tex.trim() && live.length < MAX) l = addRow(tex);
      else if (l) {
        l.row = { tex, hidden: false };
        l.mf?.setValue(tex, { silenceNotifications: true });
        readRow(l);
        renderRows();
        renderSliders();
      }
      fit();
      legends(true);
      save();
    } else if (d.add !== undefined) {
      addRow('');
      save();
    } else if (d.del !== undefined) {
      const i = Number(d.del);
      if (live.length > 1) live.splice(i, 1);
      else {
        live[0].row = { tex: '', hidden: false };
        live[0].mf?.setValue('', { silenceNotifications: true });
        readRow(live[0]);
      }
      active = Math.min(active, live.length - 1);
      renderRows();
      renderSliders();
      redraw();
      legends();
      save();
    } else if (d.hide !== undefined) {
      const l = live[Number(d.hide)];
      l.row.hidden = !l.row.hidden;
      b.closest('.gr-row')?.classList.toggle('off', l.row.hidden);
      b.setAttribute('aria-pressed', String(!l.row.hidden));
      renderSliders();
      redraw();
      save();
    } else if (d.across !== undefined) {
      const i = Number(b.closest<HTMLElement>('.gr-row')?.dataset.row);
      const l = live[i];
      if (!l) return;
      l.row.prefer = d.across;
      readRow(l);
      renderRows();
      renderSliders();
      fit();
      legends();
      save();
    } else if (d.play !== undefined) {
      const p = d.play;
      if (playing.has(p)) playing.delete(p);
      else playing.set(p, { dir: 1, t: 0 });
      b.classList.toggle('on', playing.has(p));
      b.textContent = playing.has(p) ? '❚❚' : '▶';
      if (playing.size && !playRaf) playRaf = requestAnimationFrame(playStep);
      if (!playing.size) {
        redraw();
        save();
      }
    } else if (d.z) {
      if (d.z === 'fit') fit();
      else {
        zoom(d.z === 'in' ? 0.7 : 1 / 0.7);
        save();
      }
    } else if (d.deg !== undefined) {
      deg = d.deg === '1';
      body.querySelectorAll<HTMLElement>('[data-deg]').forEach((x) => x.classList.toggle('on', (x.dataset.deg === '1') === deg));
      live.forEach(readRow);
      live.forEach((l, i) => rowEls()[i] && info(l, rowEls()[i]));
      slidersEl.innerHTML = '';
      renderSliders();
      fit();
      legends();
    } else if (d.gbg) {
      theme = d.gbg as Theme;
      body.querySelectorAll<HTMLElement>('[data-gbg]').forEach((x) => x.classList.toggle('on', x.dataset.gbg === theme));
      try {
        localStorage.setItem('teachly.graphBg', theme);
      } catch {
        /* ignore */
      }
      rowEls().forEach((r, i) => r.style.setProperty('--c', curveColor(i, theme)));
      legends(true);
      redraw();
      save();
    } else if (d.tog) {
      if (d.tog === 'grid') grid = !grid;
      else marks = !marks;
      b.setAttribute('aria-pressed', String(d.tog === 'grid' ? grid : marks));
      redraw();
      save();
    } else if (d.put !== undefined) put();
  });

  // ---- put on board -----------------------------------------------------------------------------------------------
  const put = () => {
    legends(true); // the legends as they are now (a slider may have just moved)
    const ls = lines(true);
    if (!ls.length) return toast(live.some((l) => l.err) ? 'Fix the line marked in red first' : 'Tap an example or type an equation first, e.g. y = x²');
    let box: { x: number; y: number; w: number; h: number };
    if (edit) {
      // the same place and size as the graph being edited
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (let i = 0; i < edit.pts.length; i += 3) {
        x0 = Math.min(x0, edit.pts[i]);
        x1 = Math.max(x1, edit.pts[i]);
        y0 = Math.min(y0, edit.pts[i + 1]);
        y1 = Math.max(y1, edit.pts[i + 1]);
      }
      box = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
    } else {
      const v = board.viewRect();
      // Same shape as the live graph, so the board shows exactly what you saw.
      const aspect = cv.clientHeight / Math.max(1, cv.clientWidth);
      const w = Math.min(PAGE.w * 0.62, v.w * 0.66), h = Math.min(w * aspect, PAGE.h * 0.8, v.h * 0.8);
      // In the middle of what the teacher sees; inside the page when the view is on the page.
      const vx = v.x + v.w / 2, vy = v.y + v.h / 2;
      const onPage = vx >= PAGE.x && vx <= PAGE.x + PAGE.w && vy >= PAGE.y && vy <= PAGE.y + PAGE.h;
      const cx = onPage ? Math.max(PAGE.x + w / 2 + 30, Math.min(PAGE.x + PAGE.w - w / 2 - 30, vx)) : vx;
      const cy = onPage ? Math.max(PAGE.y + h / 2 + 30, Math.min(PAGE.y + PAGE.h - h / 2 - 30, vy)) : vy;
      box = { x: cx - w / 2, y: cy - h / 2, w, h };
    }
    // the board's view keeps the live view's shape (the board box may have been stretched)
    const W = cv.clientWidth || 1, H = cv.clientHeight || 1;
    const vv = squareTo(view, W / H, box.w / box.h);
    const group = uid();
    const els = buildGraph(ls, vv, box, { ...opts(false), unit: box.w / W }).els.map((e) => ({ ...e, group }) as El);
    (els[0] as PathEl).graph = { ...spec(), view: vv };
    if (edit?.group) store.replaceEls(new Set(store.page.els.filter((e) => e.group === edit.group).map((e) => e.id)), els);
    else store.addEls(els);
    store.setTool({ tool: 'select' });
    store.select(els.map((e) => e.id));
    closePanel('graph');
    toast(edit ? 'Graph updated' : 'Graph added: tap it to move or resize it. Edit graph changes it later.');
  };

  // ---- start ------------------------------------------------------------------------------------------------------
  live.forEach(readRow);
  renderEx();
  renderRows();
  renderSliders();
  void document.fonts?.load('700 16px "Exo 2"').finally(redraw);
  redraw();
  void import('../io/latex').then((m) => {
    latex = m;
    legends(true);
  });
  void loadMath().then(
    (M) => {
      ME = M;
      renderRows();
      $('.gr-loading').remove();
      $('.gr-pad').appendChild(mathPad(() => live[active]?.mf ?? live[0]?.mf, () => live[active] && typed(live[active])));
      if (!edit && !matchMedia('(pointer: coarse)').matches) live[active]?.mf?.focus();
    },
    () => {
      $('.gr-loading').textContent = 'Could not load the maths box. Close and open Graph again.';
    },
  );
}

/** Keep a view's middle and widen it so it fits a box of another shape (aspect = width / height). */
function squareTo(v: View, from: number, to: number): View {
  if (Math.abs(from - to) < 1e-3) return { ...v };
  const k = to / from;
  if (k > 1) {
    const c = (v.x0 + v.x1) / 2, half = ((v.x1 - v.x0) * k) / 2;
    return { ...v, x0: c - half, x1: c + half };
  }
  const c = (v.y0 + v.y1) / 2, half = (v.y1 - v.y0) / k / 2;
  return { ...v, y0: c - half, y1: c + half };
}
