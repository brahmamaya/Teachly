import { describe, expect, it } from 'vitest';
import { bbox, hitTest, insideLasso, pathFromPoints, similarity, transformEl } from '../src/geometry';
import { buildShape, recognize } from '../src/shapes';
import { backupAllowed } from '../src/io/backuprule';
import { splitPath } from '../src/tools/eraser';
import type { PathEl } from '../src/types';

const path = (pts: [number, number][], extra: Partial<PathEl> = {}): PathEl => ({
  id: 'p',
  type: 'path',
  style: 'pen',
  pts: pathFromPoints(pts, false),
  color: '#000',
  size: 4,
  opacity: 1,
  ...extra,
});

describe('shape recognition', () => {
  it('recognises a straight line', () => {
    const pts: number[] = [];
    for (let i = 0; i <= 20; i++) pts.push(i * 10, 100 + (i % 2) * 1.5, 0.5);
    expect(recognize(pts)?.pts.length).toBe(2);
  });
  it('recognises a circle', () => {
    const pts: number[] = [];
    for (let i = 0; i <= 60; i++) {
      const a = (i / 60) * Math.PI * 2;
      pts.push(100 + Math.cos(a) * 50 + Math.sin(i) * 1.5, 100 + Math.sin(a) * 50, 0.5);
    }
    const r = recognize(pts)!;
    expect(r.closed).toBe(true);
    expect(r.pts.length).toBeGreaterThan(30);
  });
  it('recognises a triangle', () => {
    const pts: number[] = [];
    const corners = [[100, 0], [200, 180], [0, 180], [100, 2]];
    for (let k = 0; k < 3; k++) {
      const [ax, ay] = corners[k], [bx, by] = corners[k + 1];
      for (let i = 0; i < 20; i++) pts.push(ax + ((bx - ax) * i) / 20, ay + ((by - ay) * i) / 20, 0.5);
    }
    pts.push(100, 2, 0.5);
    const r = recognize(pts)!;
    expect(r.closed).toBe(true);
    expect(r.pts.length).toBe(3);
  });
  // a rough hand-drawn box (wobbly sides, corners slightly off) as x, y, p triples
  const box = (w: number, h: number) => {
    const pts: number[] = [];
    const c = [[0, 2], [w + 3, 0], [w, h - 2], [2, h], [0, 4]];
    for (let k = 0; k < 4; k++) {
      const [ax, ay] = c[k], [bx, by] = c[k + 1];
      for (let i = 0; i < 25; i++) pts.push(ax + ((bx - ax) * i) / 25 + Math.sin(i) * 1.2, ay + ((by - ay) * i) / 25 + Math.cos(i) * 1.2, 0.5);
    }
    return pts;
  };
  it('turns a nearly square box into a perfect square', () => {
    const r = recognize(box(200, 186))!;
    expect(r.pts.length).toBe(4);
    const [[ax, ay], [bx], , [, dy]] = r.pts;
    expect(Math.abs(bx - ax - (dy - ay))).toBeLessThan(0.01);
  });
  it('keeps a clearly long box a rectangle', () => {
    const r = recognize(box(300, 150))!;
    expect(r.pts.length).toBe(4);
    const [[ax, ay], [bx], , [, dy]] = r.pts;
    expect(bx - ax).toBeGreaterThan((dy - ay) * 1.5);
  });
  it('builds every shape kind', () => {
    for (const kind of ['line', 'rect', 'circle', 'star', 'cube', 'cylinder', 'cone', 'sphere'] as const) {
      expect(buildShape(kind, 0, 0, 200, 150, { color: '#000', size: 3, fill: null }).length).toBeGreaterThan(0);
    }
  });
});

describe('geometry', () => {
  it('hit tests paths and boxes', () => {
    const p = path([[0, 0], [100, 0]]);
    expect(hitTest(p, 50, 1, 2)).toBe(true);
    expect(hitTest(p, 50, 30, 2)).toBe(false);
    const box = { id: 'b', type: 'image' as const, src: '', x: 0, y: 0, w: 100, h: 50, rot: Math.PI / 2 };
    expect(hitTest(box, 50, 60, 0)).toBe(true); // rotated: now tall
    expect(hitTest(box, 5, 25, 0)).toBe(false);
  });
  it('transforms elements with a similarity matrix', () => {
    const p = path([[0, 0], [10, 0]]);
    const t = transformEl(p, similarity(0, 0, 2, 0, 5, 5));
    expect(t.pts.slice(0, 2)).toEqual([5, 5]);
    expect(t.pts.slice(3, 5)).toEqual([25, 5]);
    expect(t.size).toBe(8);
  });
  it('lasso selection', () => {
    const p = path([[10, 10], [20, 20]]);
    expect(insideLasso(p, [0, 0, 50, 0, 50, 50, 0, 50])).toBe(true);
    expect(insideLasso(p, [100, 100, 150, 100, 150, 150])).toBe(false);
  });
  it('computes bounding boxes', () => {
    const b = bbox(path([[0, 0], [100, 50]]));
    expect(b.w).toBeCloseTo(104);
  });
});

describe('partial eraser', () => {
  it('splits a stroke where the eraser passes', () => {
    const p = path([[0, 0], [200, 0]], { style: 'shape' });
    const pieces = splitPath(p, 100, -50, 100, 50, 10)!;
    expect(pieces).toHaveLength(2);
    expect(Math.max(...pieces[0].pts.filter((_, i) => i % 3 === 0))).toBeLessThan(100);
  });
  it('returns null when nothing is erased', () => {
    expect(splitPath(path([[0, 0], [200, 0]]), 100, 100, 100, 200, 10)).toBeNull();
  });
});

describe('tables', () => {
  const base = {
    id: 't',
    type: 'table' as const,
    rows: 2,
    cols: 3,
    cells: [
      ['a', 'b', 'c'],
      ['d', 'e', 'f'],
    ],
    header: true,
    color: '#000',
    fill: null,
    headerFill: '#eee',
    fontSize: 20,
    x: 0,
    y: 0,
    w: 300,
    h: 100,
    rot: 0,
  };
  it('adds and removes rows and columns keeping text and cell size', async () => {
    const { resizeTable } = await import('../src/tools/table');
    const t = resizeTable(base, 1, -1);
    expect([t.rows, t.cols, t.w, t.h]).toEqual([3, 2, 200, 150]);
    expect(t.cells).toEqual([
      ['a', 'b'],
      ['d', 'e'],
      ['', ''],
    ]);
  });
  it('finds the cell under a point', async () => {
    const { cellAt } = await import('../src/tools/table');
    expect(cellAt(base, 250, 75)).toEqual([1, 2]);
    expect(cellAt(base, 400, 10)).toBeNull();
  });
});

import { compile, fmtNum } from '../src/mathexpr';
describe('maths expressions', () => {
  it('reads common school expressions', () => {
    expect(compile('2x^2 - 3x + 1')(2)).toBe(3);
    expect(compile('sin(pi/2)')(0)).toBeCloseTo(1);
    expect(compile('sin 30', { deg: true })(0)).toBeCloseTo(0.5);
    expect(compile('(x+1)(x-1)')(3)).toBe(8);
    expect(compile('|x| + sqrt(16)')(-2)).toBe(6);
    expect(compile('5!')(0)).toBe(120);
    expect(compile('3×4÷2−1')(0)).toBe(5);
    expect(compile('-2^2')(0)).toBe(-4);
    expect(fmtNum(0.1 + 0.2)).toBe('0.3');
    expect(() => compile('2+')).toThrow();
  });
});

import { arcThrough } from '../src/shapes';
describe('arc through three points', () => {
  it('starts and ends at the ends and passes near the middle point', () => {
    const pts = arcThrough(0, 0, 200, 0, 100, -100);
    expect(pts[0]).toEqual([0, 0]);
    expect(pts[pts.length - 1]).toEqual([200, 0]);
    const mid = pts[Math.floor(pts.length / 2)];
    expect(Math.hypot(mid[0] - 100, mid[1] + 100)).toBeLessThan(5);
    // Bending the other way flips it.
    const down = arcThrough(0, 0, 200, 0, 100, 40);
    expect(down[Math.floor(down.length / 2)][1]).toBeGreaterThan(0);
    // Flat → straight.
    expect(arcThrough(0, 0, 200, 0, 100, 0)).toHaveLength(3);
  });
});

import { prettyExpr, usedParams } from '../src/mathexpr';
describe('graph helpers', () => {
  it('supports slider letters and pretty labels', () => {
    const p = { a: 2, b: -1, c: 3 };
    expect(compile('a x^2 + b x + c', { params: p })(2)).toBe(9);
    p.a = 1;
    expect(compile('a x^2 + b x + c', { params: p })(2)).toBe(5);
    expect(usedParams('a*sin(b x) + c')).toEqual(['a', 'b', 'c']);
    expect(usedParams('abs(x) + cos(x)')).toEqual([]);
    expect(prettyExpr('x^2 - 3*x + sqrt(x)')).toBe('x² - 3·x + √(x)');
    expect(() => compile('a x')).toThrow();
  });
});

describe('daily backup file', () => {
  const day = 86_400_000;
  it('is never rewritten with far fewer notebooks than the fullest backup', () => {
    expect(backupAllowed({ day: 'x', max: 20 }, 1)).toBe(false);
    expect(backupAllowed({ day: 'x', max: 20 }, 13)).toBe(false);
    expect(backupAllowed({ day: 'x', max: 20 }, 19)).toBe(true);
  });
  it('takes a smaller library as wanted after two weeks', () => {
    const now = Date.now();
    expect(backupAllowed({ day: 'x', max: 20, shrunk: now - 3 * day }, 2, now)).toBe(false);
    expect(backupAllowed({ day: 'x', max: 20, shrunk: now - 15 * day }, 2, now)).toBe(true);
  });
  it('reads the old record (no max) from its list of notebooks', () => {
    expect(backupAllowed({ day: 'x', sig: 'a:1|b:2|c:3|d:4|e:5' }, 1)).toBe(false);
    expect(backupAllowed({ day: 'x', sig: 'a:1|b:2|c:3|d:4|e:5' }, 5)).toBe(true);
  });
  it('waits three days on a device with no record (new, or its storage was wiped)', () => {
    const now = Date.now();
    expect(backupAllowed({ first: now - day }, 1, now)).toBe(false);
    expect(backupAllowed({ first: now - 4 * day }, 1, now)).toBe(true);
  });
});
