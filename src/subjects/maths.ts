import type { El, PathEl } from '../types';
import { C, arcPts, circle, dot, ellipse, line, makeAdder, poly, rect, shade, text, vec, type Comp, type P } from './kit';

// Maths pieces (original drawings): what a maths teacher draws again and again on the board, ready to drop in.
// Like the physics pieces, each one is plain lines, shapes and text (see kit.ts): it can be moved, stretched,
// recoloured or ungrouped, and labels are normal text (double-tap to change them).

const BASIC = 'Basic pieces';
type Chap = { cats: string[]; comps: Comp[]; quick: string[] };
/** One chapter's pieces: all in one group, the first six also on the dock. */
const chapter = (fill: (add: (id: string, name: string, make: Comp['make']) => void) => void): Chap => {
  const { comps, add } = makeAdder();
  fill((id, name, make) => add(BASIC, id, name, make));
  return { cats: [BASIC], comps, quick: comps.slice(0, 6).map((c) => c.id) };
};

/** x and y axes through the origin, arrows at both ends, with x, y and O. */
export const axes = (ink: string, w = 260, h = 200, names: [string, string] = ['x', 'y']): El[] => [
  line(-w, 0, w, 0, { size: 3.5, arrow: 2 }, ink),
  line(0, h, 0, -h, { size: 3.5, arrow: 2 }, ink),
  text(names[0], w + 20, 22, ink, 30),
  text(names[1], 24, -h - 10, ink, 30),
  text('O', -20, 22, ink, 26),
];
/** A smooth curve through y = f(x) for x from a to b (y up on the page, so the sign is turned). */
export const curve = (f: (x: number) => number, a: number, b: number, o: { color?: string; size?: number; dash?: boolean }, ink: string, n = 80): PathEl => {
  const pts: P[] = [];
  for (let i = 0; i <= n; i++) {
    const x = a + ((b - a) * i) / n;
    pts.push([x, -f(x)]);
  }
  return poly(pts, { size: 4, ...o }, ink, false);
};
/** The little square that marks a right angle at corner (x, y), its sides along the directions (ux, uy) and (vx, vy). */
export const rightMark = (x: number, y: number, ux: number, uy: number, vx: number, vy: number, ink: string, s = 22): PathEl =>
  poly([[x + ux * s, y + uy * s], [x + (ux + vx) * s, y + (uy + vy) * s], [x + vx * s, y + vy * s]], { size: 2.5 }, ink, false);
/** An angle arc at (vx, vy) from a1 to a2 (radians, y down) with its name in the opening. */
export const angle = (vx: number, vy: number, a1: number, a2: number, label: string, ink: string, r = 46): El[] => {
  const mid = (a1 + a2) / 2;
  return [poly(arcPts(vx, vy, r, a1, a2, 12), { size: 2.5 }, ink, false), text(label, vx + Math.cos(mid) * (r + 22), vy + Math.sin(mid) * (r + 22), ink, 28)];
};
/** A 3D-looking solid's hidden edge (dashed). */
export const hidden = (x1: number, y1: number, x2: number, y2: number, ink: string): PathEl => line(x1, y1, x2, y2, { size: 2.5, dash: true }, ink);

// ================================================================ Class 9 – 10

export const COORD = chapter((add) => {
  add('axes', 'Axes x – y', (k) => axes(k));
  add('grid', 'Graph grid', (k) => {
    const out: El[] = [];
    for (let i = -5; i <= 5; i++) out.push(line(i * 40, -200, i * 40, 200, { size: i ? 1.5 : 3.5, color: i ? shade(k === '#ffffff' ? '#475569' : '#cbd5e1', 0) : k }, k), line(-200, i * 40, 200, i * 40, { size: i ? 1.5 : 3.5, color: i ? (k === '#ffffff' ? '#475569' : '#cbd5e1') : k }, k));
    for (const i of [-4, -2, 2, 4]) out.push(text(String(i), i * 40, 20, k, 20), text(String(-i), -18, i * 40, k, 20));
    return out;
  });
  add('point', 'Point P(x, y)', (k) => [...axes(k, 200, 160), dot(120, -90, 7, C.red, k), hidden(120, -90, 120, 0, k), hidden(120, -90, 0, -90, k), text('P(x, y)', 175, -112, C.red, 28)]);
  add('section', 'Section formula', (k) => [line(-200, 60, 200, -60, { size: 4 }, k), dot(-200, 60, 7, C.blue, k), dot(200, -60, 7, C.blue, k), dot(40, -12, 7, C.red, k), text('A', -224, 86, C.blue, 30), text('B', 224, -84, C.blue, 30), text('P', 40, -50, C.red, 30), text('m', -80, -6, k, 26), text('n', 120, -60, k, 26)]);
  add('quad', 'Four quadrants', (k) => [...axes(k, 220, 180), text('I', 110, -90, C.teal, 34), text('II', -110, -90, C.teal, 34), text('III', -110, 90, C.teal, 34), text('IV', 110, 90, C.teal, 34)]);
});

export const TRIANGLES = chapter((add) => {
  add('right', 'Right triangle', (k) => [poly([[-150, 100], [150, 100], [150, -110]], { size: 4 }, k), rightMark(150, 100, -1, 0, 0, -1, k), text('A', -172, 118, k, 30), text('B', 174, 122, k, 30), text('C', 174, -128, k, 30)]);
  add('pyth', 'Pythagoras a² + b² = c²', (k) => [poly([[-120, 90], [120, 90], [120, -90]], { size: 4 }, k), rightMark(120, 90, -1, 0, 0, -1, k), text('a', 0, 122, C.blue, 32), text('b', 152, 0, C.green, 32), text('c', -22, -22, C.red, 32)]);
  add('tri', 'Triangle ABC', (k) => [poly([[-170, 100], [170, 100], [-30, -120]], { size: 4 }, k), text('A', -30, -150, k, 30), text('B', -194, 118, k, 30), text('C', 194, 118, k, 30)]);
  add('sim', 'Similar triangles', (k) => [poly([[-260, 80], [-100, 80], [-200, -40]], { size: 4 }, k), poly([[-20, 80], [240, 80], [80, -115]], { size: 4, color: C.teal }, k), ...angle(-260, 80, -Math.atan2(120, 60), 0, '', k, 30), ...angle(-20, 80, -Math.atan2(195, 100), 0, '', C.teal, 30)]);
  add('median', 'Median and altitude', (k) => [poly([[-170, 100], [170, 100], [-30, -120]], { size: 4 }, k), line(-30, -120, 0, 100, { size: 3, color: C.blue }, k), hidden(-30, -120, -30, 100, k), rightMark(-30, 100, 1, 0, 0, -1, k, 16)]);
  add('isos', 'Isosceles triangle', (k) => [poly([[-140, 100], [140, 100], [0, -130]], { size: 4 }, k), line(-78, -20, -62, -6, { size: 3 }, k), line(78, -20, 62, -6, { size: 3 }, k)]);
});

export const CIRCLES = chapter((add) => {
  add('radius', 'Circle with radius', (k) => [circle(0, 0, 130, { size: 4 }, k), dot(0, 0, 6, k, k), line(0, 0, 130, 0, { size: 3, color: C.red }, k), text('O', -20, 22, k, 28), text('r', 65, -22, C.red, 30)]);
  add('chord', 'Chord and diameter', (k) => [circle(0, 0, 130, { size: 4 }, k), dot(0, 0, 6, k, k), line(-130, 0, 130, 0, { size: 3, color: C.blue }, k), line(-90, -94, 110, -70, { size: 3, color: C.green }, k), text('O', -10, 24, k, 26)]);
  add('tangent', 'Tangent at a point', (k) => [circle(0, 0, 120, { size: 4 }, k), dot(0, 0, 6, k, k), line(0, 0, 0, -120, { size: 3 }, k), line(-180, -120, 180, -120, { size: 3.5, color: C.red }, k), rightMark(0, -120, 1, 0, 0, 1, k, 16), text('O', -20, 20, k, 26), text('P', -8, -146, k, 28)]);
  add('two-tan', 'Two tangents from a point', (k) => {
    const r = 100, d = 260, a = Math.acos(r / d);
    return [circle(0, 0, r, { size: 4 }, k), dot(0, 0, 6, k, k), dot(d, 0, 6, C.red, k), line(d, 0, Math.cos(a) * r, -Math.sin(a) * r, { size: 3.5, color: C.red }, k), line(d, 0, Math.cos(a) * r, Math.sin(a) * r, { size: 3.5, color: C.red }, k), text('O', -20, 22, k, 26), text('P', d + 22, 4, C.red, 28)];
  });
  add('sector', 'Sector and segment', (k) => [circle(0, 0, 130, { size: 4 }, k), poly([[0, 0], ...arcPts(0, 0, 130, -Math.PI / 2, -Math.PI / 6, 16)], { size: 3, fill: shade(C.teal, k === '#ffffff' ? -0.55 : 0.7) }, k), text('θ', 26, -46, k, 28)]);
});

export const TRIG = chapter((add) => {
  add('trig', 'Right triangle with θ', (k) => [poly([[-160, 100], [160, 100], [160, -100]], { size: 4 }, k), rightMark(160, 100, -1, 0, 0, -1, k), ...angle(-160, 100, -Math.atan2(200, 320), 0, 'θ', k, 50), text('Base', 0, 132, C.blue, 28), text('Perpendicular', 250, 0, C.green, 26), text('Hypotenuse', -40, -36, C.red, 26)]);
  add('elev', 'Angle of elevation', (k) => [line(-220, 110, 220, 110, { size: 4 }, k), rect(150, -150, 40, 260, { size: 3, fill: C.grey }, k), hidden(-180, 110, 150, -150, k), dot(-180, 110, 6, C.red, k), ...angle(-180, 110, -Math.atan2(260, 330), 0, 'θ', k, 60), text('h', 214, -20, k, 30)]);
  add('depr', 'Angle of depression', (k) => [line(-220, 120, 220, 120, { size: 4 }, k), rect(-200, -130, 40, 250, { size: 3, fill: C.grey }, k), hidden(-160, -130, 180, -130, k), line(-160, -130, 160, 120, { size: 3, dash: true, color: C.red }, k), ...angle(-160, -130, 0, Math.atan2(250, 320), 'θ', k, 60)]);
  add('unit', 'Unit circle', (k) => {
    const a = -Math.PI / 4, r = 140;
    return [...axes(k, 190, 180), circle(0, 0, r, { size: 3.5, color: C.teal }, k), line(0, 0, Math.cos(a) * r, Math.sin(a) * r, { size: 3.5, color: C.red }, k), hidden(Math.cos(a) * r, Math.sin(a) * r, Math.cos(a) * r, 0, k), dot(Math.cos(a) * r, Math.sin(a) * r, 6, C.red, k), text('(cos θ, sin θ)', 150, -128, C.red, 24), ...angle(0, 0, a, 0, 'θ', k, 36)];
  });
});

export const SOLIDS = chapter((add) => {
  add('cube', 'Cube / cuboid', (k) => [rect(-120, -60, 180, 160, { size: 4 }, k), poly([[-120, -60], [-60, -120], [120, -120], [60, -60]], { size: 4 }, k, false), poly([[120, -120], [120, 40], [60, 100]], { size: 4 }, k, false), hidden(-60, -120, -60, 40, k), hidden(-60, 40, 120, 40, k), hidden(-60, 40, -120, 100, k)]);
  add('cyl', 'Cylinder', (k) => [ellipse(0, -110, 100, 30, { size: 4 }, k), line(-100, -110, -100, 110, { size: 4 }, k), line(100, -110, 100, 110, { size: 4 }, k), poly(arcPts(0, 110, 100, 0, Math.PI, 30).map(([x, y]): P => [x, 110 + (y - 110) * 0.3]), { size: 4 }, k, false), poly(arcPts(0, 110, 100, Math.PI, Math.PI * 2, 30).map(([x, y]): P => [x, 110 + (y - 110) * 0.3]), { size: 2.5, dash: true }, k, false), line(0, -110, 100, -110, { size: 2.5, color: C.red }, k), text('r', 50, -132, C.red, 26), text('h', 124, 0, k, 28)]);
  add('cone', 'Cone', (k) => [poly([[-100, 110], [0, -140], [100, 110]], { size: 4 }, k, false), poly(arcPts(0, 110, 100, 0, Math.PI, 30).map(([x, y]): P => [x, 110 + (y - 110) * 0.3]), { size: 4 }, k, false), poly(arcPts(0, 110, 100, Math.PI, Math.PI * 2, 30).map(([x, y]): P => [x, 110 + (y - 110) * 0.3]), { size: 2.5, dash: true }, k, false), hidden(0, -140, 0, 110, k), line(0, 110, 100, 110, { size: 2.5, color: C.red }, k), text('h', -18, -10, k, 28), text('r', 50, 134, C.red, 26), text('l', 66, -24, C.blue, 28)]);
  add('sphere', 'Sphere', (k) => [circle(0, 0, 120, { size: 4 }, k), poly(arcPts(0, 0, 120, 0, Math.PI, 30).map(([x, y]): P => [x, y * 0.28]), { size: 2.5 }, k, false), poly(arcPts(0, 0, 120, Math.PI, Math.PI * 2, 30).map(([x, y]): P => [x, y * 0.28]), { size: 2.5, dash: true }, k, false), dot(0, 0, 5, k, k), line(0, 0, 120, 0, { size: 2.5, color: C.red }, k), text('r', 60, -20, C.red, 26)]);
  add('hemi', 'Hemisphere', (k) => [poly(arcPts(0, 0, 120, 0, Math.PI, 40), { size: 4 }, k, false), ellipse(0, 0, 120, 34, { size: 4 }, k)]);
});

export const PROB = chapter((add) => {
  add('coin', 'Coin (H / T)', (k) => [circle(-70, 0, 56, { size: 4, fill: C.orange }, k), text('H', -70, 0, C.onBlock, 40), circle(70, 0, 56, { size: 4, fill: C.orange }, k), text('T', 70, 0, C.onBlock, 40)]);
  add('die', 'Die', (k) => {
    const out: El[] = [rect(-70, -70, 140, 140, { size: 4, fill: C.block2 }, k)];
    for (const [x, y] of [[-38, -38], [38, -38], [0, 0], [-38, 38], [38, 38]]) out.push(dot(x, y, 11, k, k));
    return out;
  });
  add('venn2', 'Venn diagram (2 sets)', (k) => [rect(-230, -150, 460, 300, { size: 3.5 }, k), circle(-60, 0, 110, { size: 4, color: C.blue }, k), circle(60, 0, 110, { size: 4, color: C.red }, k), text('A', -130, -100, C.blue, 32), text('B', 130, -100, C.red, 32), text('U', -205, -125, k, 28)]);
  add('venn3', 'Venn diagram (3 sets)', (k) => [rect(-230, -190, 460, 380, { size: 3.5 }, k), circle(-60, -40, 105, { size: 4, color: C.blue }, k), circle(60, -40, 105, { size: 4, color: C.red }, k), circle(0, 60, 105, { size: 4, color: C.green }, k), text('A', -140, -130, C.blue, 30), text('B', 140, -130, C.red, 30), text('C', 0, 190 - 20, C.green, 30)]);
  add('tree', 'Probability tree', (k) => {
    const out: El[] = [dot(-200, 0, 6, k, k)];
    for (const [y, l] of [[-90, 'H'], [90, 'T']] as const) {
      out.push(line(-200, 0, -40, y, { size: 3 }, k), text(l, -20, y, C.blue, 28));
      for (const [y2, l2] of [[y - 50, 'H'], [y + 50, 'T']] as const) out.push(line(0, y, 160, y2, { size: 3 }, k), text(l2, 180, y2, C.red, 26));
    }
    return out;
  });
});

// ================================================================ Class 11 – 12

export const CONICS = chapter((add) => {
  add('parabola', 'Parabola y² = 4ax', (k) => [...axes(k, 220, 190), curve((x) => Math.sqrt(Math.max(0, 160 * x)), 0, 200, { color: C.red }, k, 120), curve((x) => -Math.sqrt(Math.max(0, 160 * x)), 0, 200, { color: C.red }, k, 120), dot(40, 0, 6, C.blue, k), text('S(a, 0)', 70, 24, C.blue, 24)]);
  add('parabola2', 'Parabola x² = 4ay', (k) => [...axes(k, 220, 190), curve((x) => (x * x) / 200, -190, 190, { color: C.red }, k)]);
  add('ellipse', 'Ellipse', (k) => [...axes(k, 240, 160), ellipse(0, 0, 200, 120, { size: 4, color: C.red }, k), dot(-160, 0, 6, C.blue, k), dot(160, 0, 6, C.blue, k), text('S′', -160, 24, C.blue, 24), text('S', 160, 24, C.blue, 24)]);
  add('hyperbola', 'Hyperbola', (k) => {
    const a = 90, b = 70, f = (y: number) => a * Math.sqrt(1 + (y * y) / (b * b));
    const branch = (s: number) => poly(Array.from({ length: 41 }, (_, i): P => { const y = -170 + (340 * i) / 40; return [s * f(y), y]; }), { size: 4, color: C.red }, k, false);
    return [...axes(k, 260, 190), branch(1), branch(-1), line(-240, -240 * b / a, 240, 240 * b / a, { size: 2, dash: true }, k), line(-240, 240 * b / a, 240, -240 * b / a, { size: 2, dash: true }, k)];
  });
  add('circle-c', 'Circle (h, k), r', (k) => [...axes(k, 240, 190), circle(80, -60, 90, { size: 4, color: C.red }, k), dot(80, -60, 6, C.red, k), line(80, -60, 170, -60, { size: 2.5 }, k), text('C(h, k)', 80, -36, C.red, 22), text('r', 125, -80, k, 24)]);
});

export const GRAPHS = chapter((add) => {
  add('sin', 'y = sin x', (k) => [...axes(k, 260, 130), curve((x) => 80 * Math.sin((x / 160) * Math.PI), -250, 250, { color: C.red }, k), text('π', 160, 24, k, 24), text('−π', -160, 24, k, 24)]);
  add('cos', 'y = cos x', (k) => [...axes(k, 260, 130), curve((x) => 80 * Math.cos((x / 160) * Math.PI), -250, 250, { color: C.blue }, k), text('π', 160, 24, k, 24), text('−π', -160, 24, k, 24)]);
  add('exp', 'y = eˣ and y = ln x', (k) => [...axes(k, 220, 200), curve((x) => 40 * Math.exp(x / 60), -210, 95, { color: C.red }, k), curve((x) => 60 * Math.log(Math.max(1e-3, x / 40)), 3, 210, { color: C.blue }, k), line(-180, 180, 180, -180, { size: 2, dash: true }, k)]);
  add('mod', 'y = |x|', (k) => [...axes(k, 220, 190), poly([[-180, -180], [0, 0], [180, -180]], { size: 4, color: C.red }, k, false)]);
  add('tangent-c', 'Curve with tangent', (k) => [...axes(k, 240, 190), curve((x) => (x * x) / 160 - 40, -200, 200, { color: C.red }, k), line(0, 102.5, 200, -147.5, { size: 3, color: C.blue }, k), dot(100, -22.5, 6, C.blue, k), text('P', 80, -46, C.blue, 26)]);
  add('area', 'Area under a curve', (k) => {
    const f = (x: number) => 30 + (x * x) / 400;
    const top: P[] = Array.from({ length: 31 }, (_, i): P => { const x = 40 + (160 * i) / 30; return [x, -f(x)]; });
    return [...axes(k, 240, 190), poly([[40, 0], ...top, [200, 0]], { size: 2, fill: shade(C.teal, k === '#ffffff' ? -0.5 : 0.7), color: C.teal }, k), curve(f, -60, 230, { color: C.red }, k), text('a', 40, 24, k, 24), text('b', 200, 24, k, 24)];
  });
});

export const VECTORS = chapter((add) => {
  add('vec-a', 'Vector a', (k) => vec(-120, 60, 120, -60, C.red, 'a', -24, -30, k));
  add('tri-law', 'Triangle law', (k) => [...vec(-180, 80, 40, 80, C.blue, 'a', 0, 28, k), ...vec(40, 80, 140, -100, C.green, 'b', 36, 0, k), ...vec(-180, 80, 140, -100, C.red, 'a + b', -40, -30, k)]);
  add('para-law', 'Parallelogram law', (k) => [...vec(-160, 80, 60, 80, C.blue, 'a', 0, 28, k), ...vec(-160, 80, -80, -80, C.green, 'b', -30, 0, k), hidden(60, 80, 140, -80, k), hidden(-80, -80, 140, -80, k), ...vec(-160, 80, 140, -80, C.red, 'a + b', 30, 10, k)]);
  add('3d', '3D axes x, y, z', (k) => [line(0, 0, 0, -200, { size: 3.5, arrow: 1 }, k), line(0, 0, 220, 0, { size: 3.5, arrow: 1 }, k), line(0, 0, -130, 130, { size: 3.5, arrow: 1 }, k), text('z', 0, -224, k, 30), text('y', 244, 0, k, 30), text('x', -150, 152, k, 30), text('O', 20, 20, k, 26)]);
  add('lpp', 'Feasible region (LPP)', (k) => [...axes(k, 240, 200), line(-20, -180, 220, 60, { size: 3, color: C.blue }, k), line(-20, -60, 220, -20, { size: 3, color: C.green }, k), poly([[0, 0], [0, -57], [136, -34], [160, 0]], { size: 2, fill: shade(C.orange, k === '#ffffff' ? -0.5 : 0.7), color: C.orange }, k)]);
});
