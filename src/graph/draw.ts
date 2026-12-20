// Draws graphs as board pieces: panel, grid, axes, numbers, curves, shaded regions, points and key points with their
// coordinates. The live view (canvas pixels) and "Put on board" (page units) use the same pieces, so the board shows
// exactly what the teacher saw, and it stays sharp at every zoom and in saved PDFs (lines, not pictures).

import { pathFromPoints, uid } from '../geometry';
import { measureText } from '../renderer';
import type { El, ImageEl, PathEl, Rect, TextEl } from '../types';
import type { Analysis, Plot } from './model';

export type Theme = 'dark' | 'light';
type P = [number, number];

export const THEMES = {
  // Pure black or pure white background: the teacher's choice.
  dark: { bg: '#000000', edge: '#2a2a2a', grid: '#9ca3af', axis: '#f1f5f9', tick: '#a3a3a3', label: 'rgba(0,0,0,0.88)' },
  light: { bg: '#ffffff', edge: '#d4d4d4', grid: '#64748b', axis: '#0f172a', tick: '#475569', label: 'rgba(255,255,255,0.92)' },
};
/** Chalk-like colours on black (bright, not neon) and deep marker colours on white, one per row. */
export const CURVES = ['#6cb4ee', '#ff6b5b', '#ffd54f', '#7ccf7f', '#b9a2e8', '#ffad4d', '#4dd0c8', '#f48fb1'];
export const CURVES_LIGHT = ['#1f4fb4', '#c62828', '#9a6b00', '#2e7d32', '#5e35b1', '#e0620d', '#00796b', '#ad1457'];
export const curveColor = (i: number, theme: Theme): string => (theme === 'light' ? CURVES_LIGHT : CURVES)[i % CURVES.length];

export interface View {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

/** One row of the graph window, ready to draw. */
export interface Line {
  a: Analysis;
  color: string;
  /** The row typeset (MathJax picture made at size 1), shown as the legend; else `text`. */
  legend?: { src: string; w: number; h: number };
  text?: string;
}

export interface Opts {
  theme: Theme;
  grid: boolean;
  marks: boolean;
  legend?: boolean;
  /** Numbers across in steps of π (trigonometry in radians). */
  pi?: boolean;
  /** Size of one unit of line width / text (1 = CSS pixel); by default from the box width. */
  unit?: number;
  /** Quicker, a little coarser (while the graph is being dragged or pinched). */
  fast?: boolean;
}

/** A point worth a dot: a root, a turning point, an intercept, a meeting point or a typed point. */
export interface Mark {
  x: number;
  y: number;
  color: string;
  line: number;
}

export interface Built {
  els: El[];
  /** Drawn curves in box coordinates (for touching a curve to read its point). */
  curves: { line: number; pts: P[] }[];
  marks: Mark[];
}

/** A round number step for about `target` lines across `range`. */
export function niceStep(range: number, target = 10): number {
  const raw = range / target;
  const p = Math.pow(10, Math.floor(Math.log10(raw)));
  const m = raw / p;
  return (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * p;
}

/** A number for a label: at most 2 decimals, a real minus sign. */
export function fmt(v: number): string {
  if (Math.abs(v) < 1e-6) return '0';
  const a = Math.abs(v);
  const t = a >= 1e6 || a < 1e-3 ? v.toExponential(2).replace(/\.?0+e/, 'e') : String(+v.toFixed(a < 0.1 ? 3 : 2));
  return t.replace('-', '−');
}

/** k·π/q as text: π/2, π, 3π/2, −2π … */
function piText(k: number, q: number): string {
  let n = Math.round(k), d = q;
  const g = (a: number, b: number): number => (b ? g(b, a % b) : Math.abs(a));
  const c = g(n, d) || 1;
  n /= c;
  d /= c;
  const s = n < 0 ? '−' : '';
  const m = Math.abs(n);
  return `${s}${m === 1 ? '' : m}π${d === 1 ? '' : `/${d}`}`;
}

function overlaps(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

/** Cut a polyline to a rectangle (Liang–Barsky per piece): the parts inside, as separate runs. */
export function clipRun(run: P[], r: { x0: number; y0: number; x1: number; y1: number }): P[][] {
  const out: P[][] = [];
  let cur: P[] = [];
  const end = () => {
    if (cur.length > 1) out.push(cur);
    cur = [];
  };
  for (let i = 1; i < run.length; i++) {
    const [ax, ay] = run[i - 1], [bx, by] = run[i];
    const dx = bx - ax, dy = by - ay;
    let t0 = 0, t1 = 1;
    const edge = (p: number, q: number) => {
      if (p === 0) return q >= 0;
      const t = q / p;
      if (p < 0) {
        if (t > t1) return false;
        if (t > t0) t0 = t;
      } else {
        if (t < t0) return false;
        if (t < t1) t1 = t;
      }
      return true;
    };
    if (!(edge(-dx, ax - r.x0) && edge(dx, r.x1 - ax) && edge(-dy, ay - r.y0) && edge(dy, r.y1 - ay))) {
      end();
      continue;
    }
    const s: P = [ax + dx * t0, ay + dy * t0], e: P = [ax + dx * t1, ay + dy * t1];
    if (t0 > 0) end();
    if (!cur.length) cur.push(s);
    cur.push(e);
    if (t1 < 1) end();
  }
  end();
  return out;
}

/**
 * Sample a curve given by a parameter (x for y = f(x), θ for polar, t for parametric) into runs of box points.
 * Where two samples are far apart it looks closer (steep parts, the end of a square root), and it breaks the line
 * at a jump (tan x, 1/x) instead of joining the two sides.
 */
function sampleCurve(pt: (t: number) => P | null, t0: number, t1: number, n: number, near: number, far: number, budget: number): P[][] {
  const runs: P[][] = [];
  let run: P[] = [];
  const brk = () => {
    if (run.length > 1) runs.push(run);
    run = [];
  };
  const emit = (p: P) => run.push(p);
  const refine = (ta: number, pa: P | null, tb: number, pb: P | null, depth: number): void => {
    if (pa && pb) {
      const d = Math.hypot(pb[0] - pa[0], pb[1] - pa[1]);
      if (d <= near || depth <= 0 || budget <= 0) {
        if (d > far) {
          brk();
          emit(pb);
        } else {
          if (!run.length) emit(pa);
          emit(pb);
        }
        return;
      }
    } else if (!pa && !pb) {
      brk();
      return;
    } else if (depth <= 0 || budget <= 0) {
      if (pb) emit(pb);
      else brk();
      return;
    }
    budget--;
    const tm = (ta + tb) / 2, pm = pt(tm);
    refine(ta, pa, tm, pm, depth - 1);
    refine(tm, pm, tb, pb, depth - 1);
  };
  let ta = t0, pa = pt(t0);
  if (pa) emit(pa);
  for (let i = 1; i <= n; i++) {
    const tb = t0 + ((t1 - t0) * i) / n, pb = pt(tb);
    refine(ta, pa, tb, pb, pa && pb ? 9 : 12);
    ta = tb;
    pa = pb;
  }
  brk();
  return runs;
}

/** Join little pieces (from marching squares) that share ends into long lines. */
function joinPieces(segs: [number, number][], at: Map<number, P>): P[][] {
  const adj = new Map<number, number[]>();
  const add = (a: number, b: number) => {
    let l = adj.get(a);
    if (!l) adj.set(a, (l = []));
    l.push(b);
  };
  for (const [a, b] of segs) {
    add(a, b);
    add(b, a);
  }
  const used = new Set<string>();
  const key = (a: number, b: number) => (a < b ? `${a},${b}` : `${b},${a}`);
  const lines: P[][] = [];
  const walk = (start: number) => {
    const out: number[] = [start];
    let cur = start;
    for (;;) {
      const next = (adj.get(cur) ?? []).find((b) => !used.has(key(cur, b)));
      if (next === undefined) break;
      used.add(key(cur, next));
      out.push(next);
      cur = next;
    }
    return out;
  };
  // open ends first (a curve leaving the picture), then closed loops
  const order = [...adj.keys()].sort((a, b) => (adj.get(a)!.length === 1 ? 0 : 1) - (adj.get(b)!.length === 1 ? 0 : 1));
  for (const s of order) {
    if ((adj.get(s) ?? []).every((b) => used.has(key(s, b)))) continue;
    const ids = walk(s);
    if (ids.length > 1) lines.push(ids.map((i) => at.get(i)!));
  }
  return lines;
}

interface Grid {
  cols: number;
  rows: number;
  /** maths point of node (i, j) */
  hx: (i: number) => number;
  vy: (j: number) => number;
}

/**
 * Marching squares: where g = 0 inside the view, as lines in maths units. `keep` (optional) drops pieces, e.g. the
 * parts of a region's edge that do not border the region.
 */
function contour(g: (h: number, v: number) => number, G: Grid, keep?: (a: P, b: P) => boolean): P[][] {
  const { cols, rows, hx, vy } = G;
  const W = cols + 1;
  const val = new Float64Array(W * (rows + 1));
  for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) {
    const v = g(hx(i), vy(j));
    val[j * W + i] = isFinite(v) ? v : NaN;
  }
  const at = new Map<number, P>();
  /** The zero on the edge between two nodes (key = edge id), refined a few steps; null across a jump (tan, 1/x). */
  const cross = (k: number, i0: number, j0: number, i1: number, j1: number): number | null => {
    if (at.has(k)) return k;
    let ah = hx(i0), av = vy(j0), bh = hx(i1), bv = vy(j1);
    let ga = val[j0 * W + i0], gb = val[j1 * W + i1];
    const big = Math.max(Math.abs(ga), Math.abs(gb));
    for (let s = 0; s < 5; s++) {
      const mh = (ah + bh) / 2, mv = (av + bv) / 2, gm = g(mh, mv);
      if (!isFinite(gm)) break;
      if ((gm < 0) === (ga < 0)) {
        ah = mh;
        av = mv;
        ga = gm;
      } else {
        bh = mh;
        bv = mv;
        gb = gm;
      }
    }
    const t = ga / (ga - gb);
    const p: P = [ah + (bh - ah) * t, av + (bv - av) * t];
    const gp = g(p[0], p[1]);
    if (!isFinite(gp) || Math.abs(gp) > 0.5 * big) return null; // a jump, not a real zero
    at.set(k, p);
    return k;
  };
  const H = W * (rows + 1); // vertical edges are numbered after the horizontal ones
  const segs: [number, number][] = [];
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const a = val[j * W + i], b = val[j * W + i + 1], c = val[(j + 1) * W + i + 1], d = val[(j + 1) * W + i];
    if (a !== a || b !== b || c !== c || d !== d) continue;
    const ia = a < 0 ? 1 : 0, ib = b < 0 ? 1 : 0, ic = c < 0 ? 1 : 0, id = d < 0 ? 1 : 0;
    const code = ia | (ib << 1) | (ic << 2) | (id << 3);
    if (code === 0 || code === 15) continue;
    // edges: bottom (a-b), right (b-c), top (d-c), left (a-d)
    const eB = () => (ia !== ib ? cross(j * W + i, i, j, i + 1, j) : null);
    const eT = () => (id !== ic ? cross((j + 1) * W + i, i, j + 1, i + 1, j + 1) : null);
    const eL = () => (ia !== id ? cross(H + j * W + i, i, j, i, j + 1) : null);
    const eR = () => (ib !== ic ? cross(H + j * W + i + 1, i + 1, j, i + 1, j + 1) : null);
    const pair = (p: number | null, q: number | null) => {
      if (p === null || q === null) return;
      if (keep && !keep(at.get(p)!, at.get(q)!)) return;
      segs.push([p, q]);
    };
    if (code === 5 || code === 10) {
      // saddle: the middle decides which corners are joined
      const mid = g((hx(i) + hx(i + 1)) / 2, (vy(j) + vy(j + 1)) / 2);
      const midIn = mid < 0 ? 1 : 0;
      if ((midIn === ia) === (code === 5)) {
        pair(eB(), eR());
        pair(eT(), eL());
      } else {
        pair(eB(), eL());
        pair(eT(), eR());
      }
      continue;
    }
    const es = [eB(), eR(), eT(), eL()].filter((e) => e !== null) as number[];
    if (es.length === 2) pair(es[0], es[1]);
  }
  return joinPieces(segs, at);
}

/**
 * The area where `inside` holds, as rings in maths units for one even-odd filled piece: whole cells joined into
 * strips along each row, and the cells on the edge cut exactly where the edge crosses them.
 */
function regionRings(inside: (h: number, v: number) => boolean, G: Grid): P[][] {
  const { cols, rows, hx, vy } = G;
  const W = cols + 1;
  const inn = new Uint8Array(W * (rows + 1));
  for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) inn[j * W + i] = inside(hx(i), vy(j)) ? 1 : 0;
  const cut = new Map<number, P>();
  const H = W * (rows + 1);
  const cross = (k: number, i0: number, j0: number, i1: number, j1: number): P => {
    const got = cut.get(k);
    if (got) return got;
    let ah = hx(i0), av = vy(j0), bh = hx(i1), bv = vy(j1);
    const ain = inn[j0 * W + i0];
    for (let s = 0; s < 10; s++) {
      const mh = (ah + bh) / 2, mv = (av + bv) / 2;
      if ((inside(mh, mv) ? 1 : 0) === ain) {
        ah = mh;
        av = mv;
      } else {
        bh = mh;
        bv = mv;
      }
    }
    const p: P = [(ah + bh) / 2, (av + bv) / 2];
    cut.set(k, p);
    return p;
  };
  const rings: P[][] = [];
  for (let j = 0; j < rows; j++) {
    let runStart = -1;
    for (let i = 0; i <= cols; i++) {
      const full = i < cols && inn[j * W + i] && inn[j * W + i + 1] && inn[(j + 1) * W + i] && inn[(j + 1) * W + i + 1];
      if (full) {
        if (runStart < 0) runStart = i;
        continue;
      }
      if (runStart >= 0) {
        rings.push([[hx(runStart), vy(j)], [hx(i), vy(j)], [hx(i), vy(j + 1)], [hx(runStart), vy(j + 1)]]);
        runStart = -1;
      }
      if (i === cols) break;
      const c = [inn[j * W + i], inn[j * W + i + 1], inn[(j + 1) * W + i + 1], inn[(j + 1) * W + i]];
      if (!c[0] && !c[1] && !c[2] && !c[3]) continue;
      // walk round the cell: corners that are inside, and the cut on each edge that changes
      const corners: [number, number][] = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]];
      const edgeKey = [j * W + i, H + j * W + i + 1, (j + 1) * W + i, H + j * W + i];
      const poly: P[] = [];
      for (let k = 0; k < 4; k++) {
        const [ci, cj] = corners[k], [ni, nj] = corners[(k + 1) % 4];
        if (c[k]) poly.push([hx(ci), vy(cj)]);
        if (c[k] !== c[(k + 1) % 4]) {
          // the edge is always crossed from its lower-numbered node, so neighbours share the same point
          const [a, b] = ci + cj <= ni + nj ? [[ci, cj], [ni, nj]] : [[ni, nj], [ci, cj]];
          poly.push(cross(edgeKey[k], a[0], a[1], b[0], b[1]));
        }
      }
      if (poly.length >= 3) rings.push(poly);
    }
  }
  return rings;
}

/** Points worth showing on y = f(x): roots, turning points and where it meets the up axis. */
function fxPoints(f: (x: number) => number, x0: number, x1: number, y0: number, y1: number): P[] {
  const out: P[] = [];
  const n = 600;
  const span = y1 - y0;
  const xs: number[] = [], ys: number[] = [];
  for (let i = 0; i <= n; i++) {
    const x = x0 + ((x1 - x0) * i) / n;
    xs.push(x);
    ys.push(f(x));
  }
  const ok = (i: number) => isFinite(ys[i]) && isFinite(ys[i + 1]) && Math.abs(ys[i + 1] - ys[i]) < span * 0.5;
  for (let i = 0; i < n && out.length < 14; i++) {
    if (!ok(i)) continue;
    if (ys[i] === 0 || ys[i] * ys[i + 1] < 0) {
      let a = xs[i], b = xs[i + 1], fa = ys[i];
      for (let k = 0; k < 44; k++) {
        const m = (a + b) / 2, fm = f(m);
        if (fa * fm <= 0) b = m;
        else {
          a = m;
          fa = fm;
        }
      }
      const x = (a + b) / 2;
      if (Math.abs(f(x)) < span * 0.01) out.push([x, 0]);
    }
    if (i > 0 && ok(i - 1)) {
      const d1 = ys[i] - ys[i - 1], d2 = ys[i + 1] - ys[i];
      if (d1 * d2 < 0 && Math.abs(d1) + Math.abs(d2) > 1e-12) {
        let a = xs[i - 1], b = xs[i + 1];
        const max = d1 > 0;
        for (let k = 0; k < 60; k++) {
          const m1 = a + (b - a) / 3, m2 = b - (b - a) / 3;
          const f1 = f(m1), f2 = f(m2);
          if (max ? f1 < f2 : f1 > f2) a = m1;
          else b = m2;
        }
        const x = (a + b) / 2;
        out.push([x, f(x)]);
      }
    }
  }
  if (x0 < 0 && x1 > 0) {
    const y = f(0);
    if (isFinite(y)) out.push([0, y]);
  }
  return out;
}

/** Where two curves y = f(x), y = g(x) meet inside the view. */
function meets(f: (x: number) => number, g: (x: number) => number, x0: number, x1: number, span: number): P[] {
  const out: P[] = [];
  const n = 400;
  let pa = NaN, xa = x0;
  for (let i = 0; i <= n; i++) {
    const x = x0 + ((x1 - x0) * i) / n;
    const d = f(x) - g(x);
    if (i && isFinite(pa) && isFinite(d) && (d === 0 || pa * d < 0)) {
      let a = xa, b = x, da = pa;
      for (let k = 0; k < 44; k++) {
        const m = (a + b) / 2, dm = f(m) - g(m);
        if (da * dm <= 0) b = m;
        else {
          a = m;
          da = dm;
        }
      }
      const xm = (a + b) / 2, y = f(xm);
      if (Math.abs(f(xm) - g(xm)) < span * 0.01) out.push([xm, y]);
    }
    pa = d;
    xa = x;
  }
  return out;
}

/** Build the graph inside `box` (canvas pixels for the live view, page units for the board). */
export function buildGraph(lines: Line[], view: View, box: Rect, o: Opts): Built {
  const T = THEMES[o.theme];
  const { x0, x1, y0, y1 } = view;
  const X = (x: number) => box.x + ((x - x0) / (x1 - x0)) * box.w;
  const Y = (y: number) => box.y + box.h - ((y - y0) / (y1 - y0)) * box.h;
  const els: El[] = [];
  const labels: El[] = [];
  const curves: Built['curves'] = [];
  const marks: Mark[] = [];
  const u = o.unit ?? Math.max(0.6, Math.min(2.4, box.w / 700)); // size unit
  const fontSize = Math.round(13 * u);
  const path = (pts: P[], color: string, size: number, extra: Partial<PathEl> = {}): PathEl => ({
    id: uid(), type: 'path', style: 'shape', pts: pathFromPoints(pts, false), color, size, opacity: 1, ...extra,
  });
  const placed: Rect[] = [];
  const text = (t: string, x: number, y: number, color: string, size: number, bg?: string, bold = true): TextEl => {
    const m = measureText(t, size, bold, 4000, !!bg, 'exo');
    return { id: uid(), type: 'text', text: t, color, fontSize: size, bold, font: 'exo', x, y, w: m.w, h: m.h, rot: 0, ...(bg ? { bg } : {}) };
  };
  const inset = 6 * u;
  const gx0 = box.x + inset, gx1 = box.x + box.w - inset, gy0 = box.y + inset, gy1 = box.y + box.h - inset;
  const inBox = (r: Rect) => r.x >= box.x + 2 && r.y >= box.y + 2 && r.x + r.w <= box.x + box.w - 2 && r.y + r.h <= box.y + box.h - 2;
  /** Put a label at the first free spot (never on top of another label). */
  const place = (t: string, spots: P[], color: string, size: number, bg?: string, force = false, bold = true): Rect | null => {
    const probe = text(t, 0, 0, color, size, bg, bold);
    for (const [ax, ay] of spots) {
      const r = { x: ax, y: ay, w: probe.w, h: probe.h };
      if (!inBox(r)) continue;
      if (!force && placed.some((p) => overlaps(p, r))) continue;
      placed.push(r);
      labels.push({ ...probe, x: r.x, y: r.y });
      return r;
    }
    return null;
  };
  /** An axis letter like v₀: the letter, and what follows "_" smaller and lower. */
  const letter = (name: string, spots: P[]) => {
    const [base, sub] = name.split('_');
    const size = Math.round(fontSize * 1.25);
    const b = text(base, 0, 0, T.axis, size, undefined, true);
    const s = sub ? text(sub.replace(/[{}]/g, ''), 0, 0, T.axis, Math.round(size * 0.68), undefined, true) : null;
    const w = b.w + (s ? s.w * 0.9 : 0), h = b.h + (s ? size * 0.25 : 0);
    for (const [ax, ay] of spots) {
      const r = { x: ax, y: ay, w, h };
      if (!inBox(r) || placed.some((p) => overlaps(p, r))) continue;
      placed.push(r);
      labels.push({ ...b, x: ax, y: ay });
      if (s) labels.push({ ...s, x: ax + b.w * 0.92, y: ay + size * 0.55 });
      return;
    }
  };

  // Panel with soft round corners.
  const r = Math.min(18 * u, box.w * 0.04);
  const panel: P[] = [];
  const corner = (cx: number, cy: number, a0: number) => {
    for (let i = 0; i <= 6; i++) {
      const a = a0 + (i / 6) * (Math.PI / 2);
      panel.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
    }
  };
  corner(box.x + box.w - r, box.y + r, -Math.PI / 2);
  corner(box.x + box.w - r, box.y + box.h - r, 0);
  corner(box.x + r, box.y + box.h - r, Math.PI / 2);
  corner(box.x + r, box.y + r, Math.PI);
  els.push({ ...path(panel, T.edge, 1.5 * u), pts: pathFromPoints(panel, true), closed: true, fill: T.bg });

  // Steps for the grid and numbers (π steps across for trigonometry in radians).
  const piQ = o.pi ? (() => {
    const per = (x1 - x0) / Math.PI;
    return per > 40 ? 0 : per > 16 ? 0.5 : per > 6 ? 1 : per > 2.5 ? 2 : 4;
  })() : 0;
  const sx = piQ >= 1 ? Math.PI / piQ : piQ === 0.5 ? 2 * Math.PI : niceStep(x1 - x0, 10);
  const sy = niceStep(y1 - y0, 8);
  if (o.grid) {
    for (const [step, op] of [[sx / (piQ ? 2 : 5), 0.07], [sx, 0.2]] as const) {
      if ((x1 - x0) / step > 140) continue;
      for (let x = Math.ceil(x0 / step) * step; x <= x1; x += step) if (X(x) > gx0 && X(x) < gx1) els.push(path([[X(x), gy0], [X(x), gy1]], T.grid, 1, { opacity: op }));
    }
    for (const [step, op] of [[sy / 5, 0.07], [sy, 0.2]] as const) {
      if ((y1 - y0) / step > 140) continue;
      for (let y = Math.ceil(y0 / step) * step; y <= y1; y += step) if (Y(y) > gy0 && Y(y) < gy1) els.push(path([[gx0, Y(y)], [gx1, Y(y)]], T.grid, 1, { opacity: op }));
    }
  }
  // Axes (kept at the edge when zero is off screen).
  const ax = Math.min(Math.max(X(0), gx0), gx1), ay = Math.min(Math.max(Y(0), gy0), gy1);
  els.push(path([[gx0, ay], [gx1, ay]], T.axis, 2.2 * u, { arrow: 1, opacity: Y(0) === ay ? 1 : 0.6 }));
  els.push(path([[ax, gy1], [ax, gy0]], T.axis, 2.2 * u, { arrow: 1, opacity: X(0) === ax ? 1 : 0.6 }));

  // Legend first (top-left), so nothing else lands on it.
  if (o.legend) {
    let ly = gy0 + 8 * u;
    const lh = fontSize * 1.5;
    for (const l of lines) {
      if (l.legend) {
        const k = lh / 1.3; // the size of one line of text (a fraction stands taller, as in a book)
        const w = l.legend.w * k, h = l.legend.h * k;
        const pad = 4 * u;
        const back: P[] = [[gx0 + 6 * u, ly], [gx0 + 6 * u + w + pad * 2, ly], [gx0 + 6 * u + w + pad * 2, ly + h], [gx0 + 6 * u, ly + h]];
        labels.push({ ...path(back, T.label, 0.01, { opacity: 1 }), pts: pathFromPoints(back, true), closed: true, fill: T.label });
        const img: ImageEl = { id: uid(), type: 'image', src: l.legend.src, x: gx0 + 6 * u + pad, y: ly, w, h, rot: 0 };
        labels.push(img);
        placed.push({ x: gx0 + 6 * u, y: ly, w: w + pad * 2, h });
        ly += h + 4 * u;
      } else if (l.text) {
        const rr = place(l.text, [[gx0 + 8 * u, ly]], l.color, Math.round(fontSize * 1.15), T.label, true);
        ly += (rr?.h ?? lh) + 4 * u;
      }
    }
  }

  // Axis letters: the letters of the rows (x and y unless every row uses others, like t and v).
  const pickLetter = (k: 'across' | 'up', def: string) => {
    const ls = [...new Set(lines.map((l) => l.a[k]))];
    return ls.length === 1 ? ls[0] : def;
  };
  letter(pickLetter('across', 'x'), [[gx1 - fontSize * 1.6, ay - fontSize * 2.3], [gx1 - fontSize * 1.6, ay + 6 * u]]);
  letter(pickLetter('up', 'y'), [[ax + 8 * u, gy0 + 2 * u], [ax - fontSize * 1.9, gy0 + 2 * u]]);

  // Numbers along the axes (skipped where they would collide).
  const below = ay + 6 * u < gy1 - fontSize * 2;
  for (let x = Math.ceil(x0 / sx) * sx; x <= x1 + 1e-9; x += sx) {
    if (Math.abs(x) < sx / 2) continue;
    const t = piQ ? piText(Math.round(x / sx) * (piQ === 0.5 ? 2 : 1), piQ === 0.5 ? 1 : piQ) : fmt(+x.toPrecision(10));
    const w = measureText(t, fontSize, true, 999, false, 'exo').w;
    place(t, [below ? [X(x) - w / 2, ay + 5 * u] : [X(x) - w / 2, ay - fontSize * 1.6 - 5 * u]], T.tick, fontSize);
  }
  const left = ax - 60 * u > gx0;
  for (let y = Math.ceil(y0 / sy) * sy; y <= y1 + 1e-9; y += sy) {
    if (Math.abs(y) < sy / 2) continue;
    const t = fmt(+y.toPrecision(10));
    const w = measureText(t, fontSize, true, 999, false, 'exo').w;
    place(t, [left ? [ax - w - 7 * u, Y(y) - fontSize * 0.65] : [ax + 7 * u, Y(y) - fontSize * 0.65]], T.tick, fontSize);
  }
  if (X(0) === ax && Y(0) === ay) place('0', [[ax - fontSize - 4 * u, ay + 4 * u]], T.tick, fontSize);

  // ---- the curves -------------------------------------------------------------------------------------------
  const clipR = { x0: gx0, y0: gy0, x1: gx1, y1: gy1 };
  const lw = 3.4 * u;
  const near = (box.w + box.h) / (o.fast ? 260 : 420);
  const far = box.h * 0.9;
  const budget = o.fast ? 3000 : 12000;
  const n = o.fast ? 260 : 520;
  const cl = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
  const sp = (h: number, v: number): P | null => (isFinite(h) && isFinite(v) ? [cl(X(h), box.x - box.w * 4, box.x + box.w * 5), cl(Y(v), box.y - box.h * 4, box.y + box.h * 5)] : null);
  const cols = o.fast ? 90 : 150;
  const rows = Math.max(8, Math.round((cols * box.h) / box.w));
  const G: Grid = { cols, rows, hx: (i) => x0 + ((x1 - x0) * i) / cols, vy: (j) => y0 + ((y1 - y0) * j) / rows };
  const stroke = (runs: P[][], line: number, color: string, dashed?: boolean) => {
    for (const run of runs) for (const seg of clipRun(run, clipR)) {
      els.push(path(seg, color, lw, dashed ? { dash: true } : {}));
      curves.push({ line, pts: seg });
    }
  };
  const toBox = (ls: P[][]) => ls.map((l) => l.map(([h, v]) => [X(h), Y(v)] as P));
  const fxs: { f: (x: number) => number; line: number }[] = [];

  lines.forEach((l, li) => {
    for (const p of l.a.plots as Plot[]) {
      switch (p.kind) {
        case 'fx':
          stroke(sampleCurve((x) => sp(x, p.f(x)), x0, x1, n, near, far, budget), li, l.color, p.dashed);
          fxs.push({ f: p.f, line: li });
          break;
        case 'fy':
          stroke(sampleCurve((y) => sp(p.f(y), y), y0, y1, n, near, far, budget), li, l.color, p.dashed);
          break;
        case 'polar': {
          const k = p.deg ? Math.PI / 180 : 1;
          stroke(sampleCurve((t) => {
            const rr = p.f(t);
            return sp(rr * Math.cos(t * k), rr * Math.sin(t * k));
          }, p.t0, p.t1, n * 3, near, far, budget), li, l.color);
          break;
        }
        case 'param':
          stroke(sampleCurve((t) => sp(p.fx(t), p.fy(t)), p.t0, p.t1, n * 3, near, far, budget), li, l.color);
          break;
        case 'implicit':
          stroke(toBox(contour(p.g, G)), li, l.color, p.dashed);
          break;
        case 'region': {
          const rings = regionRings(p.inside, G).map((rg) => rg.map(([h, v]) => [X(h), Y(v)] as P));
          if (rings.length) {
            const first = rings[0];
            els.push({
              ...path(first, l.color, 0.01), region: true, fill: l.color, opacity: 0.2,
              pts: pathFromPoints(first, true), rings: rings.slice(1).map((rg) => rg.flat()),
            });
          }
          // edges, only where they border the shaded part (dashed for < and >)
          const dh = (x1 - x0) / cols / 3, dv = (y1 - y0) / rows / 3;
          for (const e of p.edges) {
            const keep = (a: P, b: P) => {
              const mh = (a[0] + b[0]) / 2, mv = (a[1] + b[1]) / 2;
              let nx = -(b[1] - a[1]) / dv, ny = (b[0] - a[0]) / dh;
              const len = Math.hypot(nx, ny) || 1;
              nx /= len;
              ny /= len;
              return p.inside(mh + nx * dh, mv + ny * dv) !== p.inside(mh - nx * dh, mv - ny * dv);
            };
            stroke(toBox(contour(e.g, G, keep)), li, l.color, e.dashed);
          }
          break;
        }
        case 'points':
          for (const [h, v] of p.get()) if (isFinite(h) && isFinite(v)) marks.push({ x: h, y: v, color: l.color, line: li });
          break;
      }
    }
  });

  // ---- key points --------------------------------------------------------------------------------------------
  const span = y1 - y0;
  const typed = marks.length; // typed points always show; the rest only with "Points" on
  if (o.marks) {
    for (const q of fxs) for (const [h, v] of fxPoints(q.f, x0, x1, y0, y1)) marks.push({ x: h, y: v, color: lines[q.line].color, line: q.line });
    for (let i = 0; i < fxs.length; i++) for (let j = i + 1; j < fxs.length; j++) {
      if (fxs[i].line === fxs[j].line) continue;
      for (const [h, v] of meets(fxs[i].f, fxs[j].f, x0, x1, span)) marks.push({ x: h, y: v, color: T.axis, line: fxs[i].line });
    }
    // where other curves cross the axes
    lines.forEach((l, li) => {
      for (const p of l.a.plots) {
        if (p.kind !== 'implicit' && p.kind !== 'fy') continue;
        const g = p.kind === 'implicit' ? p.g : (h: number, v: number) => h - p.f(v);
        for (const axis of [0, 1] as const) {
          if (axis === 0 ? !(y0 < 0 && y1 > 0) : !(x0 < 0 && x1 > 0)) continue;
          const f = axis === 0 ? (t: number) => g(t, 0) : (t: number) => g(0, t);
          const [a0, a1] = axis === 0 ? [x0, x1] : [y0, y1];
          for (const [t] of fxPoints(f, a0, a1, -1e9, 1e9).filter(([, val]) => val === 0)) marks.push({ x: axis === 0 ? t : 0, y: axis === 0 ? 0 : t, color: l.color, line: li });
        }
      }
    });
  }
  // one dot per place (a root that is also a turning point, two curves meeting on the axis …)
  const tol = (x1 - x0) * 2e-3, tolY = span * 2e-3;
  const shown = marks.filter((m, i) => marks.findIndex((q) => Math.abs(q.x - m.x) < tol && Math.abs(q.y - m.y) < tolY) === i);
  shown.forEach((m, i) => {
    const px = X(m.x), py = Y(m.y);
    if (px < gx0 || px > gx1 || py < gy0 || py > gy1) return;
    const rr = (i < typed ? 6 : 4.5) * u;
    const ring: P[] = [];
    for (let k = 0; k <= 18; k++) ring.push([px + Math.cos((k / 18) * Math.PI * 2) * rr, py + Math.sin((k / 18) * Math.PI * 2) * rr]);
    els.push({ ...path(ring, T.bg, 2 * u), pts: pathFromPoints(ring, true), closed: true, fill: m.color });
    const t = `(${fmt(m.x)}, ${fmt(m.y)})`;
    const s = Math.round(fontSize * 0.95);
    const mm = measureText(t, s, true, 999, true, 'exo');
    const d = 8 * u;
    place(t, [[px + d, py - mm.h - d], [px - mm.w - d, py - mm.h - d], [px + d, py + d], [px - mm.w - d, py + d]], m.color === T.axis ? T.axis : m.color, s, T.label);
  });
  return { els: [...els, ...labels], curves, marks: shown };
}

/** Fit the up range to what the rows show across x0..x1 (used by "Fit" and the first look at a new row). */
export function fitView(lines: Line[], x0: number, x1: number): View {
  // y = f(x): show its roots and turning points (a projectile lands at 9.3, not off the edge), unless it has many
  // (a wave): then the usual width
  const fx = lines.flatMap((l) => l.a.plots.filter((p): p is Extract<Plot, { kind: 'fx' }> => p.kind === 'fx'));
  if (fx.length && !lines.some((l) => l.a.plots.some((p) => p.kind === 'polar' || p.kind === 'param' || p.kind === 'points'))) {
    const key = fx.flatMap((p) => fxPoints(p.f, -60, 60, -1e6, 1e6));
    if (key.length && key.length <= 4 * fx.length + 2) {
      const ks = key.map(([h]) => h);
      const lo = Math.min(0, ...ks), hi = Math.max(0, ...ks);
      const w = Math.max(8, (hi - lo) * 1.3), c = (lo + hi) / 2;
      x0 = c - w / 2;
      x1 = c + w / 2;
    }
  }
  const xs: number[] = [], ys: number[] = [];
  for (const l of lines) for (const p of l.a.plots) {
    if (p.kind === 'fx') {
      for (let i = 0; i <= 240; i++) {
        const y = p.f(x0 + ((x1 - x0) * i) / 240);
        if (isFinite(y)) ys.push(y);
      }
    } else if (p.kind === 'polar' || p.kind === 'param') {
      for (let i = 0; i <= 400; i++) {
        const t = p.t0 + ((p.t1 - p.t0) * i) / 400;
        let h: number, v: number;
        if (p.kind === 'polar') {
          const k = p.deg ? Math.PI / 180 : 1, rr = p.f(t);
          h = rr * Math.cos(t * k);
          v = rr * Math.sin(t * k);
        } else {
          h = p.fx(t);
          v = p.fy(t);
        }
        if (isFinite(h) && isFinite(v)) (xs.push(h), ys.push(v));
      }
    } else if (p.kind === 'points') for (const [h, v] of p.get()) if (isFinite(h) && isFinite(v)) (xs.push(h), ys.push(v));
  }
  let a = x0, b = x1;
  if (xs.length) {
    xs.sort((m, n) => m - n);
    a = Math.min(0, xs[0]);
    b = Math.max(0, xs[xs.length - 1]);
    const pad = (b - a) * 0.15 || 1;
    a -= pad;
    b += pad;
    if (b - a < x1 - x0 && xs.length === ys.length) {
      // only drawn-from-a-parameter shapes: keep them a little roomy
      const c = (a + b) / 2, w = Math.max(b - a, 4);
      a = c - w / 2;
      b = c + w / 2;
    }
  }
  if (!ys.length) return { x0: a, x1: b, y0: -5, y1: 5 };
  ys.sort((m, n) => m - n);
  let lo = ys[Math.floor(ys.length * 0.04)], hi = ys[Math.ceil(ys.length * 0.96) - 1];
  lo = Math.min(lo, 0);
  hi = Math.max(hi, 0);
  if (hi - lo < 1e-9) {
    lo -= 1;
    hi += 1;
  }
  const pad = (hi - lo) * 0.12;
  return { x0: a, x1: b, y0: lo - pad, y1: hi + pad };
}

/** Widen one range so a unit is as long across as up (a circle looks round), keeping the middle. */
export function squareUp(v: View, w: number, h: number): View {
  const kx = (v.x1 - v.x0) / w, ky = (v.y1 - v.y0) / h;
  if (kx > ky) {
    const c = (v.y0 + v.y1) / 2, half = (kx * h) / 2;
    return { ...v, y0: c - half, y1: c + half };
  }
  const c = (v.x0 + v.x1) / 2, half = (ky * w) / 2;
  return { ...v, x0: c - half, x1: c + half };
}
