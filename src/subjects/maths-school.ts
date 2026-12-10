import type { El } from '../types';
import { compose } from './compose';
import { C, arcPts, circle, dot, ellipse, line, poly, rect, shade, text, type P } from './kit';
import * as M from './maths';
import { angle, axes, curve, rightMark } from './maths';

// Maths pieces for each class 8 to 12 (original drawings): every chapter reuses the pieces already made (triangles,
// circles, solids, conics ...) and adds the diagrams of its own class.

const pale = (c: string, k: string): string => (k === '#ffffff' ? shade(c, -0.6) : shade(c, 0.78));
/** A quadrilateral ABCD with its corner names outside. */
const quad = (pts: P[], k: string, names = 'ABCD', extra: El[] = []): El[] => {
  const cx = pts.reduce((s, p) => s + p[0], 0) / 4, cy = pts.reduce((s, p) => s + p[1], 0) / 4;
  return [poly(pts, { size: 4 }, k), ...pts.map(([x, y], i) => { const d = Math.hypot(x - cx, y - cy); return text(names[i], x + ((x - cx) / d) * 30, y + ((y - cy) / d) * 30, k, 28); }), ...extra];
};
/** A small tick mark across the middle of a side (equal sides). */
const tick = (a: P, b: P, k: string, n = 1): El[] => {
  const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2, d = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / d, uy = (b[1] - a[1]) / d;
  return Array.from({ length: n }, (_, i) => { const o = (i - (n - 1) / 2) * 8; return line(mx + ux * o - uy * 12, my + uy * o + ux * 12, mx + ux * o + uy * 12, my + uy * o - ux * 12, { size: 2.5 }, k); });
};
/** Little arrows on a line (parallel marks). */
const arrowMark = (a: P, b: P, k: string): El => {
  const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2, d = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / d, uy = (b[1] - a[1]) / d;
  return line(mx - ux * 10, my - uy * 10, mx + ux * 10, my + uy * 10, { size: 3, arrow: 1 }, k);
};
/** Bars standing on y = 0 (y up), `gap` = 0 for a histogram. */
const bars = (vals: number[], w: number, gap: number, k: string, col = C.blue): El[] => vals.map((v, i) => rect(20 + i * (w + gap), -v, w, v, { fill: pale(col, k), color: col, size: 3 }, k));
const gAxes = (xn: string, yn: string, k: string, w = 300, h = 220): El[] => [line(-10, 0, w, 0, { size: 4, arrow: 1 }, k), line(0, 10, 0, -h, { size: 4, arrow: 1 }, k), text(xn, w + 12, 28, k, 26), text(yn, -16, -h - 22, k, 26)];

// ================================================================ Class 8

export const QUAD8 = compose([], (add) => {
  add('para', 'Parallelogram', (k) => quad([[-180, 90], [120, 90], [180, -90], [-120, -90]], k, 'ABCD', [arrowMark([-180, 90], [120, 90], k), arrowMark([-120, -90], [180, -90], k)]));
  add('rhombus', 'Rhombus with diagonals', (k) => quad([[0, 140], [160, 0], [0, -140], [-160, 0]], k, 'ABCD', [line(0, 140, 0, -140, { size: 2.5, dash: true }, k), line(-160, 0, 160, 0, { size: 2.5, dash: true }, k), rightMark(0, 0, 1, 0, 0, -1, k, 16), ...tick([0, 140], [160, 0], k), ...tick([160, 0], [0, -140], k), ...tick([0, -140], [-160, 0], k), ...tick([-160, 0], [0, 140], k)]));
  add('trap', 'Trapezium', (k) => quad([[-200, 90], [200, 90], [100, -90], [-100, -90]], k, 'ABCD', [arrowMark([-200, 90], [200, 90], k), arrowMark([-100, -90], [100, -90], k), line(-100, -90, -100, 90, { size: 2.5, dash: true }, k), text('h', -122, 0, k, 26)]));
  add('kite', 'Kite', (k) => quad([[0, -140], [110, -40], [0, 160], [-110, -40]], k, 'ABCD', [...tick([0, -140], [110, -40], k), ...tick([0, -140], [-110, -40], k), ...tick([110, -40], [0, 160], k, 2), ...tick([-110, -40], [0, 160], k, 2)]));
  add('rect', 'Rectangle with diagonals', (k) => quad([[-180, 100], [180, 100], [180, -100], [-180, -100]], k, 'ABCD', [line(-180, 100, 180, -100, { size: 2.5 }, k), line(180, 100, -180, -100, { size: 2.5 }, k), rightMark(-180, 100, 1, 0, 0, -1, k)]));
});

export const DATA8 = compose([], (add) => {
  add('bar', 'Bar graph', (k) => [...gAxes('', '', k), ...bars([120, 180, 80, 150, 60], 36, 20, k)]);
  add('pie', 'Pie chart', (k) => {
    const parts = [0.35, 0.25, 0.2, 0.2], cols = [C.blue, C.red, C.green, C.orange];
    let a = -Math.PI / 2;
    return parts.map((f, i) => { const b = a + f * Math.PI * 2; const el = poly([[0, 0], ...arcPts(0, 0, 150, a, b, 24)], { fill: pale(cols[i], k), color: cols[i], size: 3 }, k); a = b; return el; });
  });
  add('dbl', 'Double bar graph', (k) => [...gAxes('', '', k), ...[120, 180, 80, 150].flatMap((v, i) => [rect(24 + i * 70, -v, 26, v, { fill: pale(C.blue, k), color: C.blue, size: 3 }, k), rect(50 + i * 70, -v * 0.7, 26, v * 0.7, { fill: pale(C.red, k), color: C.red, size: 3 }, k)])]);
});

export const MENS8 = compose([[M.SOLIDS, ['cube', 'cyl', 'cone', 'sphere']]], (add) => {
  add('trap', 'Trapezium area (a, b, h)', (k) => [poly([[-200, 90], [200, 90], [100, -90], [-100, -90]], { size: 4 }, k), line(-100, -90, -100, 90, { size: 2.5, dash: true }, k), rightMark(-100, 90, 1, 0, 0, -1, k, 16), text('a', 0, 124, k, 28), text('b', 0, -122, k, 28), text('h', -124, 0, k, 28)]);
});

export const GRAPH8 = compose([[M.COORD, ['grid', 'axes', 'point', 'quad']]], (add) => {
  add('linear', 'Straight-line graph', (k) => [...axes(k, 240, 180), line(-180, 140, 200, -160, { size: 4, color: C.blue }, k), dot(40, -30, 6, C.red, k), dot(120, -95, 6, C.red, k)]);
});

// ================================================================ Class 9

export const NUM9 = compose([], (add) => {
  add('numline', 'Number line', (k) => [line(-300, 0, 300, 0, { size: 4, arrow: 2 }, k), ...[-3, -2, -1, 0, 1, 2, 3].flatMap((n) => [line(n * 80, -12, n * 80, 12, { size: 3 }, k), text(String(n).replace('-', '−'), n * 80, 38, k, 26)])]);
  add('root2', '√2 on the number line', (k) => [line(-120, 0, 260, 0, { size: 4, arrow: 2 }, k), ...[0, 1, 2].flatMap((n) => [line(n * 110, -10, n * 110, 10, { size: 3 }, k), text(String(n), n * 110, 34, k, 26)]), line(110, 0, 110, -110, { size: 3.5 }, k), line(0, 0, 110, -110, { size: 3.5, color: C.red }, k), rightMark(110, 0, -1, 0, 0, -1, k, 16), poly(arcPts(0, 0, 155.6, -Math.PI / 4, 0, 14), { size: 2.5, dash: true }, k, false), dot(155.6, 0, 6, C.red, k), text('√2', 160, 34, C.red, 26)]);
  add('spiral', 'Square root spiral', (k) => {
    const out: El[] = [];
    const u = 70;
    let [x, y] = [u, 0];
    out.push(line(0, 0, x, y, { size: 3 }, k));
    for (let n = 1; n <= 7; n++) {
      const r = Math.hypot(x, y), nx = x + (y / r) * u, ny = y - (x / r) * u;
      out.push(line(x, y, nx, ny, { size: 3 }, k), line(0, 0, nx, ny, { size: 3, color: C.blue }, k));
      [x, y] = [nx, ny];
    }
    out.push(text('1', 35, 22, k, 22), text('√2', 62, -26, C.blue, 22), dot(0, 0, 5, k, k));
    return out;
  });
});

export const LINES9 = compose([], (add) => {
  add('transversal', 'Parallel lines and a transversal', (k) => [line(-240, -70, 240, -70, { size: 4 }, k), line(-240, 70, 240, 70, { size: 4 }, k), arrowMark([-240, -70], [-120, -70], k), arrowMark([-240, 70], [-120, 70], k), line(-120, 200, 120, -200, { size: 4, color: C.blue }, k), text('1', 70, -96, k, 24), text('2', 20, -44, k, 24), text('3', -20, 44, k, 24), text('4', -70, 96, k, 24), text('l', 262, -70, k, 26), text('m', 262, 70, k, 26)]);
  add('linpair', 'Linear pair (x + y = 180°)', (k) => [line(-240, 60, 240, 60, { size: 4 }, k), line(0, 60, 140, -150, { size: 4 }, k), ...angle(0, 60, -Math.atan2(210, 140), 0, 'x', k), ...angle(0, 60, -Math.PI, -Math.atan2(210, 140), 'y', k, 40)]);
  add('vert', 'Vertically opposite angles', (k) => [line(-200, -120, 200, 120, { size: 4 }, k), line(-200, 120, 200, -120, { size: 4 }, k), ...angle(0, 0, -0.54, 0.54, 'a', k), ...angle(0, 0, Math.PI - 0.54, Math.PI + 0.54, 'a', k)]);
});

export const CIRC9 = compose([[M.CIRCLES, ['radius', 'chord', 'sector']]], (add) => {
  add('centre', 'Angle at centre = 2 × angle at circle', (k) => { const r = 140, A: P = [Math.cos(2.5) * r, Math.sin(2.5) * r], B: P = [Math.cos(0.64) * r, Math.sin(0.64) * r], Cc: P = [0, -r]; return [circle(0, 0, r, { size: 4 }, k), dot(0, 0, 6, k, k), line(0, 0, A[0], A[1], { size: 3, color: C.red }, k), line(0, 0, B[0], B[1], { size: 3, color: C.red }, k), line(Cc[0], Cc[1], A[0], A[1], { size: 3, color: C.blue }, k), line(Cc[0], Cc[1], B[0], B[1], { size: 3, color: C.blue }, k), text('2θ', 0, 46, C.red, 26), text('θ', 0, -80, C.blue, 26), text('O', -24, -12, k, 24)]; });
  add('cyclic', 'Cyclic quadrilateral', (k) => { const r = 140, ps = [3.6, 5.6, 0.7, 2.2].map((a): P => [Math.cos(a) * r, Math.sin(a) * r]); return [circle(0, 0, r, { size: 4 }, k), ...quad(ps, k)]; });
});

export const STATS9 = compose([[DATA8, ['bar']]], (add) => {
  add('hist', 'Histogram', (k) => [...gAxes('class', 'frequency', k), ...bars([60, 120, 170, 110, 50], 50, 0, k)]);
  add('poly', 'Frequency polygon', (k) => [...gAxes('class', 'frequency', k), ...bars([60, 120, 170, 110, 50], 50, 0, k), poly([[20 - 25, 0], ...[60, 120, 170, 110, 50].map((v, i): P => [45 + i * 50, -v]), [295, 0]], { size: 4, color: C.red }, k, false)]);
});

// ================================================================ Class 10

export const POLY10 = compose([], (add) => {
  add('parab', 'y = ax² + bx + c with its zeros', (k) => [...axes(k, 240, 200), curve((x) => ((x + 80) * (x - 120)) / 90, -150, 190, { color: C.blue }, k), dot(-80, 0, 7, C.red, k), dot(120, 0, 7, C.red, k), text('α', -80, 30, C.red, 26), text('β', 120, 30, C.red, 26)]);
  add('down', 'Parabola opening down (a < 0)', (k) => [...axes(k, 240, 200), curve((x) => 150 - (x * x) / 120, -170, 170, { color: C.green }, k)]);
});

export const PAIR10 = compose([], (add) => {
  add('meet', 'Two lines meeting (one solution)', (k) => [...axes(k, 240, 200), line(-200, 160, 200, -120, { size: 4, color: C.blue }, k), line(-200, -100, 200, 140, { size: 4, color: C.red }, k), dot(0, 20, 7, k, k)]);
  add('par', 'Parallel lines (no solution)', (k) => [...axes(k, 240, 200), line(-200, 120, 160, -170, { size: 4, color: C.blue }, k), line(-160, 170, 200, -120, { size: 4, color: C.red }, k)]);
  add('same', 'Same line (many solutions)', (k) => [...axes(k, 240, 200), line(-200, 150, 200, -150, { size: 8, color: C.blue }, k), line(-200, 150, 200, -150, { size: 3, color: C.red, dash: true }, k)]);
});

export const TRI10 = compose([[M.TRIANGLES, ['sim', 'right', 'pyth', 'tri']]], (add) => {
  add('bpt', 'DE ∥ BC (basic proportionality)', (k) => [poly([[-180, 120], [180, 120], [-20, -140]], { size: 4 }, k), line(-112, 10, 95, 10, { size: 3.5, color: C.blue }, k), text('A', -20, -170, k, 28), text('B', -204, 136, k, 28), text('C', 204, 136, k, 28), text('D', -136, 4, C.blue, 26), text('E', 122, 4, C.blue, 26), arrowMark([-112, 10], [95, 10], k), arrowMark([-180, 120], [180, 120], k)]);
});

export const COORD10 = compose([[M.COORD, ['axes', 'point', 'section', 'quad', 'grid']]], (add) => {
  add('dist', 'Distance between two points', (k) => [...axes(k, 240, 200), dot(-120, 80, 7, C.blue, k), dot(140, -100, 7, C.blue, k), line(-120, 80, 140, -100, { size: 4, color: C.red }, k), line(-120, 80, 140, 80, { size: 2.5, dash: true }, k), line(140, 80, 140, -100, { size: 2.5, dash: true }, k), text('A(x₁, y₁)', -150, 110, C.blue, 22), text('B(x₂, y₂)', 160, -126, C.blue, 22)]);
});

export const TRIG10 = compose([[M.TRIG, ['trig', 'elev', 'depr']]], (add) => {
  add('tower', 'Tower and its shadow', (k) => [line(-240, 120, 240, 120, { size: 4 }, k), rect(140, -140, 40, 260, { fill: C.grey, size: 3 }, k), line(-180, 120, 140, -140, { size: 3, color: C.orange }, k), ...angle(-180, 120, -Math.atan2(260, 320), 0, 'θ', k, 54), text('h', 210, -10, k, 28), text('d', -20, 150, k, 28)]);
});

export const AREAS10 = compose([[M.CIRCLES, ['sector', 'radius']]], (add) => {
  add('ring', 'Ring (two circles)', (k) => [circle(0, 0, 150, { size: 4, fill: pale(C.teal, k) }, k), circle(0, 0, 80, { size: 4, fill: C.block1 }, k), dot(0, 0, 5, k, k), line(0, 0, 150, 0, { size: 2.5 }, k), line(0, 0, 0, -80, { size: 2.5 }, k), text('R', 110, -18, k, 26), text('r', 18, -50, k, 26)]);
  add('segment', 'Minor segment', (k) => { const r = 150, a = -Math.PI / 2 - 0.8, b = -Math.PI / 2 + 0.8; return [circle(0, 0, r, { size: 4 }, k), poly(arcPts(0, 0, r, a, b, 20), { size: 3, fill: pale(C.orange, k) }, k), line(0, 0, Math.cos(a) * r, Math.sin(a) * r, { size: 3 }, k), line(0, 0, Math.cos(b) * r, Math.sin(b) * r, { size: 3 }, k), text('θ', 0, -40, k, 26)]; });
});

export const STATS10 = compose([[STATS9, ['hist']]], (add) => {
  add('ogive', 'Ogive (less than)', (k) => [...gAxes('upper limit', 'cum. freq.', k), poly([0, 1, 2, 3, 4, 5, 6].map((i): P => [20 + i * 44, -200 / (1 + Math.exp(-(i - 3) * 1.4))]), { size: 4, color: C.red }, k, false), ...[0, 1, 2, 3, 4, 5, 6].map((i) => dot(20 + i * 44, -200 / (1 + Math.exp(-(i - 3) * 1.4)), 5, C.red, k)), line(0, -100, 152, -100, { size: 2.5, dash: true }, k), line(152, -100, 152, 0, { size: 2.5, dash: true }, k), text('median', 152, 26, k, 22)]);
});

// ================================================================ Class 11

export const LINES11 = compose([[M.COORD, ['axes', 'point']]], (add) => {
  add('slope', 'Slope m = tan θ', (k) => [...axes(k, 240, 200), line(-160, 120, 200, -150, { size: 4, color: C.blue }, k), ...angle(0, 0, -Math.atan2(270, 360), 0, 'θ', k, 50), line(40, -30, 120, -30, { size: 2.5, dash: true }, k), line(120, -30, 120, -90, { size: 2.5, dash: true }, k), text('run', 80, -6, k, 22), text('rise', 156, -60, k, 22)]);
  add('intercepts', 'Intercept form x/a + y/b = 1', (k) => [...axes(k, 240, 200), line(-40, -220, 220, 40, { size: 4, color: C.blue }, k), dot(180, 0, 7, C.red, k), dot(0, -180, 7, C.red, k), text('(a, 0)', 170, 32, C.red, 22), text('(0, b)', 60, -196, C.red, 22)]);
});

export const LIMITS11 = compose([[M.GRAPHS, ['tangent-c', 'sin', 'mod']]], (add) => {
  add('secant', 'Secant becoming the tangent', (k) => [...axes(k, 240, 200), curve((x) => (x * x) / 160 - 40, -200, 200, { color: C.blue }, k), line(-60, 60, 220, -210, { size: 3, color: C.red, dash: true }, k), dot(40, 30, 7, C.red, k), dot(160, -120, 7, C.red, k), text('P', 40, 56, C.red, 24), text('Q', 184, -120, C.red, 24)]);
});

export const STATS11 = compose([[STATS9, ['hist', 'poly']]], (add) => {
  add('normal', 'Spread about the mean', (k) => [...gAxes('x', 'f', k), curve((x) => 180 * Math.exp(-(((x - 150) / 50) ** 2)), 0, 300, { color: C.blue }, k), line(150, 0, 150, -180, { size: 2.5, dash: true }, k), text('x̄', 150, 28, k, 26)]);
});

// ================================================================ Class 12

export const REL12 = compose([[M.GRAPHS, ['mod', 'exp']]], (add) => {
  add('map', 'Function as arrows (A → B)', (k) => {
    const out: El[] = [ellipse(-140, 0, 60, 130, { size: 3.5 }, k), ellipse(140, 0, 60, 130, { size: 3.5 }, k)];
    const a = [-80, 0, 80], b = [-90, -10, 70];
    a.forEach((y, i) => out.push(dot(-140, y, 6, k, k), text(String(i + 1), -170, y, k, 24), line(-130, y, 128, b[(i + 1) % 3], { size: 2.5, arrow: 1, color: C.blue }, k)));
    b.forEach((y, i) => out.push(dot(140, y, 6, k, k), text('abc'[i], 170, y, k, 24)));
    out.push(text('A', -140, -170, k, 30), text('B', 140, -170, k, 30), text('f', 0, -120, C.blue, 30));
    return out;
  });
});

export const INVTRIG = compose([[M.GRAPHS, ['sin', 'cos']]], (add) => {
  add('asin', 'y = sin⁻¹x', (k) => [...axes(k, 200, 220), curve((x) => (Math.asin(Math.max(-1, Math.min(1, x / 100))) * 200) / Math.PI, -100, 100, { color: C.blue }, k), text('π/2', -40, -100, k, 22), text('−π/2', 48, 100, k, 22), text('1', 100, 26, k, 22), text('−1', -100, 26, k, 22)]);
  add('atan', 'y = tan⁻¹x', (k) => [...axes(k, 240, 200), curve((x) => (Math.atan(x / 50) * 200) / Math.PI, -230, 230, { color: C.red }, k), line(-240, -100, 240, -100, { size: 2, dash: true }, k), line(-240, 100, 240, 100, { size: 2, dash: true }, k)]);
});

export const DERIV12 = compose([[M.GRAPHS, ['tangent-c', 'exp']], [LIMITS11, ['secant']]], (add) => {
  add('maxmin', 'Maximum and minimum', (k) => [...axes(k, 240, 200), curve((x) => (x * x * x) / 30000 - x / 1.2 + 0, -200, 200, { color: C.blue }, k), dot(-91, -51, 7, C.red, k), dot(91, 51, 7, C.green, k), text('max', -91, -88, C.red, 22), text('min', 91, 90, C.green, 22)]);
});

export const INTEG12 = compose([[M.GRAPHS, ['area']]], (add) => {
  add('between', 'Area between two curves', (k) => {
    const f = (x: number) => (x * x) / 150, g = (x: number) => x;
    const reg: P[] = [...Array.from({ length: 31 }, (_, i): P => { const x = (150 * i) / 30; return [x, -g(x)]; }), ...Array.from({ length: 31 }, (_, i): P => { const x = 150 - (150 * i) / 30; return [x, -f(x)]; })];
    return [...axes(k, 220, 200), poly(reg, { fill: pale(C.teal, k), color: pale(C.teal, k), size: 1 }, k), curve(f, -60, 190, { color: C.blue }, k), curve(g, -60, 190, { color: C.red }, k), text('y = x²', 200, -220, C.blue, 22), text('y = x', 210, -170, C.red, 22)];
  });
});

export const DIFFEQ = compose([], (add) => {
  add('family', 'Family of curves y = x² + c', (k) => [...axes(k, 240, 200), ...[-80, -20, 40, 100].map((c, i) => curve((x) => (x * x) / 150 + c, -180, 180, { color: [C.blue, C.red, C.green, C.orange][i] }, k))]);
  add('circles', 'Family of circles x² + y² = r²', (k) => [...axes(k, 220, 200), ...[50, 100, 150].map((r) => circle(0, 0, r, { size: 3, color: C.blue }, k))]);
});

export const VEC12 = compose([[M.VECTORS, ['vec-a', 'tri-law', 'para-law', '3d']]], (add) => {
  add('proj', 'Projection of a on b', (k) => [line(-160, 100, 200, 100, { size: 4, color: C.blue, arrow: 1 }, k), line(-160, 100, 80, -120, { size: 4, color: C.red, arrow: 1 }, k), line(80, -120, 80, 100, { size: 2.5, dash: true }, k), rightMark(80, 100, -1, 0, 0, -1, k, 16), text('a', -60, -30, C.red, 30), text('b', 200, 130, C.blue, 30), ...angle(-160, 100, -Math.atan2(220, 240), 0, 'θ', k, 50)]);
});

export const THREED = compose([[M.VECTORS, ['3d']]], (add) => {
  add('line3d', 'Line through a point, along b', (k) => [line(-200, 120, 0, 0, { size: 3, arrow: 1 }, k), line(0, 0, 220, 0, { size: 3, arrow: 1 }, k), line(0, 0, 0, -200, { size: 3, arrow: 1 }, k), text('x', -220, 140, k, 26), text('y', 240, 0, k, 26), text('z', 0, -224, k, 26), line(-160, -40, 220, -160, { size: 4, color: C.blue }, k), dot(-60, -72, 7, C.red, k), line(60, -110, 140, -135, { size: 4, color: C.red, arrow: 1 }, k), text('b', 100, -150, C.red, 28), text('A', -70, -104, C.red, 26)]);
  add('planes', 'Plane with its normal', (k) => [poly([[-220, 80], [80, 80], [220, -40], [-80, -40]], { size: 3.5, fill: pale(C.teal, k) }, k), line(0, 20, 0, -180, { size: 4, color: C.red, arrow: 1 }, k), text('n', 24, -170, C.red, 30)]);
});

export const LPP12 = compose([[M.VECTORS, ['lpp']]], (add) => {
  add('corner', 'Corner points of a region', (k) => [...axes(k, 240, 200), poly([[0, 0], [160, 0], [100, -110], [0, -150]], { size: 3, fill: pale(C.teal, k) }, k), ...[[0, 0], [160, 0], [100, -110], [0, -150]].map(([x, y]) => dot(x, y, 7, C.red, k))]);
});

export const PROB12 = compose([[M.PROB, ['tree', 'venn2', 'coin', 'die']]]);
export const SETS11 = compose([[M.PROB, ['venn2', 'venn3']]], (add) => {
  add('subset', 'Subset A ⊂ B', (k) => [rect(-240, -160, 480, 320, { size: 3 }, k), circle(0, 0, 130, { size: 3.5, color: C.blue }, k), circle(-20, 10, 60, { size: 3.5, color: C.red, fill: pale(C.red, k) }, k), text('B', 90, -110, C.blue, 28), text('A', -20, 10, C.red, 28), text('U', -210, -130, k, 26)]);
});
