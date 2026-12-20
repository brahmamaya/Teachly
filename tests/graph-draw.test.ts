import { describe, expect, it, vi } from 'vitest';

vi.mock('../src/renderer', () => ({ measureText: (t: string, s: number) => ({ w: t.length * s * 0.6, h: s * 1.3 }) }));

const { buildGraph, clipRun, fitView, squareUp } = await import('../src/graph/draw');
const { analyze } = await import('../src/graph/model');

const box = { x: 0, y: 0, w: 600, h: 600 };
const view = { x0: -6, x1: 6, y0: -6, y1: 6 };
const opts = { theme: 'dark' as const, grid: true, marks: true };
const build = (latex: string, v = view, o = {}) => buildGraph([{ a: analyze(latex), color: '#f00' }], v, box, { ...opts, ...o });
/** maths point of a box point */
const back = ([px, py]: [number, number], v = view) => [v.x0 + (px / box.w) * (v.x1 - v.x0), v.y1 - (py / box.h) * (v.y1 - v.y0)];
const hasMark = (b: ReturnType<typeof build>, x: number, y: number) => b.marks.some((m) => Math.abs(m.x - x) < 1e-3 && Math.abs(m.y - y) < 1e-3);

describe('graph drawing', () => {
  it('cuts lines to the picture', () => {
    const r = { x0: 0, y0: 0, x1: 10, y1: 10 };
    expect(clipRun([[-5, 5], [15, 5]], r)).toEqual([[[0, 5], [10, 5]]]);
    expect(clipRun([[2, 2], [2, 20], [4, 20], [4, 2]], r)).toEqual([[[2, 2], [2, 10]], [[4, 10], [4, 2]]]);
  });

  it('draws y = f(x) with its roots, turning point and intercept', () => {
    const b = build('y=x^2-4');
    for (const c of b.curves) for (const p of c.pts) {
      const [x, y] = back(p);
      if (Math.abs(y) < 5.5) expect(y).toBeCloseTo(x * x - 4, 1);
    }
    expect(hasMark(b, 2, 0) && hasMark(b, -2, 0) && hasMark(b, 0, -4)).toBe(true);
  });

  it('breaks tan x and 1/x at their jumps instead of joining the sides', () => {
    for (const s of ['y=\\tan x', 'y=\\frac{1}{x}']) {
      const b = build(s);
      for (const c of b.curves) for (let i = 1; i < c.pts.length; i++) expect(Math.abs(c.pts[i][1] - c.pts[i - 1][1])).toBeLessThan(300);
    }
  });

  it('reaches the end of a square root', () => {
    const b = build('y=\\sqrt{9-x^2}');
    const xs = b.curves.flatMap((c) => c.pts.map((p) => back(p)[0]));
    expect(Math.min(...xs)).toBeLessThan(-2.98);
    expect(Math.max(...xs)).toBeGreaterThan(2.98);
  });

  it('draws circles, conics and other x–y curves as closed lines', () => {
    const b = build('x^2+y^2=9');
    const pts = b.curves.flatMap((c) => c.pts.map((p) => back(p)));
    expect(pts.length).toBeGreaterThan(40);
    for (const [x, y] of pts) expect(Math.hypot(x, y)).toBeCloseTo(3, 1);
    expect(hasMark(b, 3, 0) && hasMark(b, 0, -3)).toBe(true);
    expect(build('xy=1').curves.length).toBeGreaterThan(1);
    expect(build('\\sin x=\\cos y').curves.length).toBeGreaterThan(1);
  });

  it('shades regions, dashed for < and solid for ≤, only along the edge of the region', () => {
    const b = build('y>x^2-2');
    const fill = b.els.find((e) => e.type === 'path' && e.region);
    expect(fill).toBeTruthy();
    const edges = b.els.filter((e) => e.type === 'path' && e.dash);
    expect(edges.length).toBeGreaterThan(0);
    expect(build('y\\le x').els.some((e) => e.type === 'path' && e.dash)).toBe(false);
    // 0 < y < x: the line y = 0 is an edge only where x > 0
    const c = build('0<y<x');
    for (const cv of c.curves) for (const p of cv.pts) {
      const [x, y] = back(p);
      if (Math.abs(y) < 0.05) expect(x).toBeGreaterThan(-0.1);
    }
  });

  it('draws polar and parametric curves', () => {
    for (const [s, r] of [['r=2', 2], ['\\left(3\\cos t,3\\sin t\\right)', 3]] as const) {
      const pts = build(s).curves.flatMap((c) => c.pts.map((p) => back(p)));
      expect(pts.length).toBeGreaterThan(40);
      for (const [x, y] of pts) expect(Math.hypot(x, y)).toBeCloseTo(r, 1);
    }
  });

  it('shows typed points even with "Points" off, and where two curves meet', () => {
    expect(hasMark(build('\\left(1,2\\right),\\left(3,4\\right)', view, { marks: false }), 3, 4)).toBe(true);
    const b = buildGraph([{ a: analyze('y=x'), color: '#f00' }, { a: analyze('y=4-x'), color: '#0f0' }], view, box, opts);
    expect(hasMark(b, 2, 2)).toBe(true);
  });

  it('labels the axes with the letters of the rows (t and v for v = u + at)', () => {
    const b = build('v=u+at');
    const t = b.els.filter((e) => e.type === 'text').map((e) => (e as { text: string }).text);
    expect(t).toContain('t');
    expect(t).toContain('v');
  });

  it('numbers across in π steps for waves in radians', () => {
    const t = build('y=\\sin x', { x0: -7, x1: 7, y0: -2, y1: 2 }, { pi: true }).els.filter((e) => e.type === 'text').map((e) => (e as { text: string }).text);
    expect(t).toContain('π');
    expect(t).toContain('−π');
  });

  it('fits the view to the curves and keeps circles round', () => {
    const v = fitView([{ a: analyze('y=x^2'), color: '' }], -3, 3);
    expect(v.y0).toBeLessThanOrEqual(0);
    expect(v.y1).toBeGreaterThan(8);
    const s = squareUp({ x0: -10, x1: 10, y0: -2, y1: 2 }, 400, 200);
    expect((s.x1 - s.x0) / 400).toBeCloseTo((s.y1 - s.y0) / 200);
  });
});
