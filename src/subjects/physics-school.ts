import type { El, PathEl } from '../types';
import * as B from './basics';
import { compose } from './compose';
import { C, arcPts, ball, block, circle, dot, ellipse, line, poly, rect, shade, support, text, vec, type P } from './kit';

// Physics pieces for Classes 8, 9 and 10 (original drawings). Each chapter reuses the Class 11 / 12 pieces that fit
// (a lens is a lens) and adds the diagrams these classes draw most. Plain lines, shapes and text, like every piece.

/** A pale fill of a colour: dark on a dark board, light on a light one. */
const pale = (c: string, k: string): string => (k === '#ffffff' ? shade(c, -0.6) : shade(c, 0.78));
const dashed = (x1: number, y1: number, x2: number, y2: number, k: string): PathEl => line(x1, y1, x2, y2, { size: 2.5, dash: true }, k);
/** Arc of an angle at (x, y) from a1 to a2 with its name. */
const ang = (x: number, y: number, a1: number, a2: number, s: string, k: string, r = 50): El[] => {
  const m = (a1 + a2) / 2;
  return [poly(arcPts(x, y, r, a1, a2, 12), { size: 2.5 }, k, false), text(s, x + Math.cos(m) * (r + 22), y + Math.sin(m) * (r + 22), k, 28)];
};
/** A mirror line with hatching on its back (below a horizontal mirror). */
const mirrorH = (x1: number, x2: number, y: number, k: string): El[] => [line(x1, y, x2, y, { size: 6 }, k), ...Array.from({ length: Math.floor((x2 - x1) / 26) }, (_, i) => line(x1 + 10 + i * 26, y, x1 - 4 + i * 26, y + 16, { size: 2.5 }, k))];
/** Groups of vertical lines: close together (compression) and far apart (rarefaction). */
const layers = (k: string): El[] => {
  const out: El[] = [];
  let x = -270;
  for (let g = 0; g < 4; g++) {
    for (let i = 0; i < 6; i++) out.push(line(x + i * 9, -70, x + i * 9, 70, { size: 3, color: C.blue }, k));
    x += 54;
    for (let i = 0; i < 3; i++) out.push(line(x + i * 26, -70, x + i * 26, 70, { size: 3, color: C.blue }, k));
    x += 86;
  }
  return out;
};
/** A cloud outline made of round bumps. */
const cloud = (cx: number, cy: number, k: string): PathEl => {
  const bumps: [number, number, number][] = [[-110, 10, 46], [-60, -30, 56], [10, -50, 64], [80, -26, 54], [124, 14, 40]];
  const pts: P[] = [[-150, 50]];
  for (const [x, y, r] of bumps) pts.push(...arcPts(cx + x, cy + y, r, Math.PI * 1.05, Math.PI * 1.95, 10));
  pts.push([cx + 160, cy + 50]);
  return poly(pts, { size: 4, fill: pale(C.blue, k) }, k);
};
/** A ray (line with an arrow in its middle). */
const ray = (x1: number, y1: number, x2: number, y2: number, k: string, color = C.orange): El[] => {
  const mx = (x1 + x2) / 2, my = (y1 + y2) / 2, d = Math.hypot(x2 - x1, y2 - y1), ux = (x2 - x1) / d, uy = (y2 - y1) / d;
  return [line(x1, y1, x2, y2, { color, size: 4 }, k), line(mx - ux * 8, my - uy * 8, mx + ux * 8, my + uy * 8, { color, size: 4, arrow: 1 }, k)];
};

// ================================================================ Class 8

export const FORCE8 = compose([[B.WORK, ['blk', 'fang']], [B.FLUIDS, ['beaker', 'utube']]], (add) => {
  add('push', 'Push and pull on a box', (k) => [...support(-240, 50, 240, 50, 1, k), ...block(0, 0, 140, 100, 'm', C.block1, k), ...vec(-200, 0, -74, 0, C.red, 'Push', 0, -30, k), ...vec(74, 0, 200, 0, C.blue, 'Pull', 0, -30, k)]);
  add('press', 'Same brick, two areas', (k) => [...support(-260, 60, 260, 60, 1, k), ...block(-130, 30, 200, 60, '', C.block1, k), ...block(140, -10, 70, 140, '', C.block1, k), text('large area', -130, 100, k, 24), text('small area', 140, 100, k, 24)]);
  add('liquid', 'Liquid pressure at depth', (k) => [poly([[-90, -150], [-90, 130], [90, 130], [90, -150]], { size: 5 }, k, false), rect(-88, -110, 176, 238, { fill: pale(C.blue, k), color: pale(C.blue, k), size: 1 }, k), ...[-60, 10, 80].map((y, i) => line(90, y, 90 + 40 + i * 40, y + 20 + i * 30, { color: C.blue, size: 3 + i, arrow: 1 }, k))]);
});

export const FRICTION8 = compose([[B.WORK, ['blk']], [B.STRAIGHT, ['ball']]], (add) => {
  add('fric', 'Friction against motion', (k) => [line(-250, 50, 250, 50, { size: 5, surf: true }, k), ...Array.from({ length: 24 }, (_, i) => poly([[-240 + i * 20, 50], [-230 + i * 20, 62], [-220 + i * 20, 50]], { size: 2 }, k, false)), ...block(0, 0, 140, 100, 'm', C.block1, k), ...vec(70, 0, 200, 0, C.red, 'F', 0, -30, k), ...vec(-40, 46, -170, 46, C.orange, 'f', 0, -30, k), ...vec(-60, -80, 60, -80, C.green, 'motion', 0, -28, k)]);
  add('rough', 'Rough surface', (k) => [poly(Array.from({ length: 31 }, (_, i): P => [-240 + i * 16, i % 2 ? 10 : -10]), { size: 4 }, k, false)]);
  add('roll', 'Rolling vs sliding', (k) => [...support(-260, 60, 260, 60, 1, k), ...ball(-130, 10, 50, C.blue, k), poly(arcPts(-130, 10, 70, -2.4, -0.8, 12), { size: 3, arrow: 1 }, k, false), ...block(130, 15, 120, 90, '', C.block1, k), ...vec(190, 15, 260, 15, C.red, '', 0, 0, k)]);
});

export const SOUND = compose([[B.WAVES, ['fork', 'wave']]], (add) => {
  add('cr', 'Compressions and rarefactions', (k) => [...layers(k), text('C', -246, -100, C.red, 30), text('R', -166, -100, C.green, 30), ...vec(-260, 110, 260, 110, k, 'direction of sound', 0, 32, k)]);
  add('echo', 'Echo from a wall', (k) => [...support(220, -150, 220, 150, -1, k), dot(-220, 0, 12, C.red, k), ...[60, 120, 180].map((r) => poly(arcPts(-220, 0, r, -0.6, 0.6, 10), { size: 3, color: C.blue }, k, false)), ...[60, 120].map((r) => poly(arcPts(220, 0, r, Math.PI - 0.6, Math.PI + 0.6, 10), { size: 3, color: C.orange, dash: true }, k, false)), text('source', -220, 44, k, 24), text('wall', 250, -170, k, 24)]);
  add('wavelen', 'Wavelength and amplitude', (k) => {
    const pts: P[] = Array.from({ length: 81 }, (_, i): P => [-240 + i * 6, -Math.sin((i / 40) * Math.PI * 2) * 80]);
    return [line(-260, 0, 260, 0, { size: 2.5 }, k), poly(pts, { size: 4, color: C.blue }, k, false), line(-180, -110, 60, -110, { size: 3, arrow: 2 }, k), text('λ', -60, -136, k, 32), line(-180, 0, -180, -80, { size: 3, color: C.red, arrow: 2 }, k), text('A', -206, -40, C.red, 30)];
  });
});

export const LIGHT8 = compose([[B.RAY, ['plane', 'prism', 'ray']]], (add) => {
  add('reflect', 'Reflection: i = r', (k) => [...mirrorH(-220, 220, 100, k), dashed(0, 100, 0, -150, k), ...ray(-180, -110, 0, 100, k), ...ray(0, 100, 180, -110, k), ...ang(0, 100, -Math.PI / 2 - 0.71, -Math.PI / 2, 'i', k, 70), ...ang(0, 100, -Math.PI / 2, -Math.PI / 2 + 0.71, 'r', k, 70), text('normal', 0, -172, k, 24)]);
  add('disperse', 'White light through a prism', (k) => [poly([[0, -130], [120, 80], [-120, 80]], { fill: C.grey, size: 4 }, k), ...ray(-260, 30, -62, -12, k, k), ...['#ef4444', '#f97316', '#eab308', '#22c55e', '#3b82f6', '#4f46e5', '#a855f7'].map((c, i) => line(62, -12 + i * 3, 260, 10 + i * 22, { color: c, size: 4 }, k)), text('VIBGYOR', 230, 190, k, 24)]);
});

export const NATURE8 = compose([[B.CHARGES, ['qp', 'qn']]], (add) => {
  add('cloud', 'Charged cloud and lightning', (k) => [cloud(0, -60, k), ...[-80, 0, 80].map((x) => text('+', x, -96, C.red, 34)), ...[-90, -20, 50, 110].map((x) => text('−', x, 10, C.blue, 34)), poly([[20, 50], [-10, 120], [24, 120], [-6, 200], [60, 100], [26, 100], [50, 50]], { fill: C.orange, color: C.orange, size: 2 }, k)]);
  add('scope', 'Electroscope', (k) => [poly([[-90, -60], [-90, 130], [90, 130], [90, -60]], { size: 4 }, k, true), line(-90, -60, 90, -60, { size: 6 }, k), line(0, -150, 0, 10, { size: 5 }, k), circle(0, -164, 16, { size: 4, fill: C.grey }, k), poly([[0, 10], [-36, 90]], { size: 4, color: C.orange }, k, false), poly([[0, 10], [36, 90]], { size: 4, color: C.orange }, k, false)]);
});

export const STARS8 = compose([[B.GRAVITY, ['earth', 'orbit']]], (add) => {
  add('solar', 'Sun and planets', (k) => [...ball(0, 0, 44, C.orange, k), ...[90, 140, 195, 255].map((r) => ellipse(0, 0, r, r * 0.55, { size: 2.5, dash: true }, k)), ...([[90, C.grey], [140, C.orange], [195, C.blue], [255, C.red]] as [number, string][]).flatMap(([r, c], i) => ball(Math.cos(1 + i) * r, Math.sin(1 + i) * r * 0.55, 10 + i * 2, c, k))]);
  add('phases', 'Phases of the Moon', (k) => [0, 1, 2, 3, 4].flatMap((i) => {
    const x = -240 + i * 120, f = [1, 0.5, 0, -0.5, -1][i];
    const lit: P[] = [...arcPts(x, 0, 44, -Math.PI / 2, Math.PI / 2, 16), ...Array.from({ length: 17 }, (_, j): P => { const a = Math.PI / 2 - (j / 16) * Math.PI; return [x + Math.cos(a) * 44 * f, Math.sin(a) * 44]; })];
    return [circle(x, 0, 44, { size: 3, fill: C.block1 }, k), ...(i ? [poly(lit, { fill: C.orange, color: C.orange, size: 1 }, k)] : []), circle(x, 0, 44, { size: 3 }, k)];
  }));
});

// ================================================================ Class 9

export const MOTION9 = compose([[B.STRAIGHT, ['xt', 'vt', 'car', 'v', 'a']]], (add) => {
  add('disp', 'Distance and displacement', (k) => [poly(Array.from({ length: 31 }, (_, i): P => { const t = i / 30; return [-200 + 400 * t, -Math.sin(t * Math.PI) * 150]; }), { size: 4, color: C.blue }, k, false), line(-200, 0, 200, 0, { size: 4, color: C.red, arrow: 1 }, k), dot(-200, 0, 7, k, k), dot(200, 0, 7, k, k), text('A', -224, 20, k, 30), text('B', 224, 20, k, 30), text('distance', 0, -176, C.blue, 26), text('displacement', 0, 32, C.red, 26)]);
  add('circm', 'Uniform circular motion', (k) => [circle(0, 0, 140, { size: 3, dash: true }, k), dot(0, 0, 5, k, k), ...ball(140, 0, 18, C.blue, k), ...vec(140, 0, 140, -130, C.red, 'v', 26, 0, k)]);
});

export const LAWS9 = compose([[B.WORK, ['blk', 'fang']], [B.STRAIGHT, ['ball']]], (add) => {
  add('collide', 'Two balls before collision', (k) => [...ball(-150, 0, 46, C.blue, k), text('m₁', -150, 0, k, 26), ...vec(-96, 0, -20, 0, C.red, 'u₁', 0, -28, k), ...ball(150, 0, 36, C.orange, k), text('m₂', 150, 0, k, 24), ...vec(106, 0, 40, 0, C.red, 'u₂', 0, -28, k)]);
  add('recoil', 'Gun and bullet (recoil)', (k) => [rect(-160, -26, 220, 52, { fill: C.grey, size: 4 }, k), rect(-200, -10, 50, 80, { fill: C.grey, size: 4 }, k), ...ball(140, 0, 14, C.orange, k), ...vec(170, 0, 260, 0, C.red, 'v', 0, -28, k), ...vec(-210, -60, -290, -60, C.blue, 'V', 0, -28, k)]);
});

export const GRAV9 = compose([[B.GRAVITY, ['earth', 'two', 'orbit']]], (add) => {
  add('fall', 'Free fall with g', (k) => [...support(-140, 180, 140, 180, 1, k), ...[-150, -60, 50].map((y, i) => ({ y, i })).flatMap(({ y, i }) => i < 2 ? [circle(0, y, 24, { size: 2.5, dash: true }, k)] : ball(0, y, 24, C.blue, k)), ...vec(60, -140, 60, 40, C.green, 'g', 26, 0, k)]);
  add('buoy', 'Body in water: upthrust', (k) => [poly([[-150, -110], [-150, 120], [150, 120], [150, -110]], { size: 5 }, k, false), rect(-148, -60, 296, 178, { fill: pale(C.blue, k), color: pale(C.blue, k), size: 1 }, k), ...block(0, 20, 100, 80, '', C.block1, k), ...vec(0, -20, 0, -140, C.blue, 'upthrust', -100, -40, k), ...vec(0, 60, 0, 170, C.green, 'W', 26, 0, k)]);
});

export const ENERGY9 = compose([[B.WORK, ['blk', 'fang', 'track']], [B.SHM, ['pend']]], (add) => {
  add('lift', 'Lifting a mass to height h', (k) => [...support(-200, 120, 200, 120, 1, k), ...block(-80, 80, 80, 80, 'm', C.block1, k), ...block(80, -100, 80, 80, 'm', C.block1, k), dashed(130, 120, 130, -60, k), line(170, 120, 170, -60, { size: 3, arrow: 2 }, k), text('h', 196, 30, k, 30)]);
});

export const SOUND9 = compose([[B.WAVES, ['fork', 'wave', 'openpipe']]], (add) => {
  add('cr', 'Compressions and rarefactions', (k) => [...layers(k), text('C', -246, -100, C.red, 30), text('R', -166, -100, C.green, 30)]);
  add('echo', 'Echo / SONAR', (k) => [poly([[-200, -40], [200, -40], [170, 0], [-170, 0]], { fill: C.grey, size: 4 }, k), line(-260, -40, 260, -40, { size: 3, color: C.blue }, k), line(-260, 200, 260, 200, { size: 5 }, k), line(-40, 0, -40, 196, { color: C.orange, size: 3, arrow: 1 }, k), line(40, 196, 40, 0, { color: C.orange, size: 3, arrow: 1, dash: true }, k), line(220, 0, 220, 200, { size: 3, arrow: 2 }, k), text('d', 244, 100, k, 30)]);
});

// ================================================================ Class 10

export const LIGHT10 = compose([[B.RAY, ['cmirror', 'vmirror', 'convex', 'concave', 'axis', 'object', 'ray', 'plane']]], (add) => {
  add('slab', 'Refraction through a glass slab', (k) => [rect(-140, -80, 280, 160, { fill: pale(C.blue, k), size: 4 }, k), dashed(-50, -180, -50, -20, k), dashed(40, 20, 40, 180, k), ...ray(-180, -190, -50, -80, k), ...ray(-50, -80, 40, 80, k), ...ray(40, 80, 170, 190, k), dashed(-50, -80, 70, 22, k), ...ang(-50, -80, -Math.PI / 2 - 0.86, -Math.PI / 2, 'i', k, 50), ...ang(-50, -80, Math.PI / 2 - 0.51, Math.PI / 2, 'r', k, 50)]);
  add('reflect', 'Reflection: i = r', (k) => [...mirrorH(-220, 220, 100, k), dashed(0, 100, 0, -150, k), ...ray(-180, -110, 0, 100, k), ...ray(0, 100, 180, -110, k), ...ang(0, 100, -Math.PI / 2 - 0.71, -Math.PI / 2, 'i', k, 70), ...ang(0, 100, -Math.PI / 2, -Math.PI / 2 + 0.71, 'r', k, 70)]);
});

export const EYE10 = compose([[B.RAY, ['prism', 'convex', 'concave']]], (add) => {
  add('eye', 'Human eye', (k) => [ellipse(0, 0, 170, 150, { size: 4, fill: C.block1 }, k), poly(arcPts(-120, 0, 90, Math.PI - 0.95, Math.PI + 0.95, 14), { size: 4, color: C.blue }, k, false), ellipse(-120, 0, 22, 58, { size: 3, fill: pale(C.teal, k) }, k), poly(arcPts(0, 0, 168, -0.9, 0.9, 16), { size: 8, color: C.red }, k, false), line(165, 0, 250, 0, { size: 8, color: C.orange }, k), text('cornea', -240, -110, k, 22), text('lens', -120, -86, k, 22), text('retina', 150, -150, C.red, 22), text('optic nerve', 230, 36, k, 22)]);
  add('disperse', 'Dispersion (VIBGYOR)', (k) => [poly([[0, -130], [120, 80], [-120, 80]], { fill: C.grey, size: 4 }, k), ...ray(-260, 30, -62, -12, k, k), ...['#ef4444', '#f97316', '#eab308', '#22c55e', '#3b82f6', '#4f46e5', '#a855f7'].map((c, i) => line(62, -12 + i * 3, 260, 10 + i * 22, { color: c, size: 4 }, k))]);
  add('myopia', 'Short sight corrected', (k) => [ellipse(60, 0, 120, 110, { size: 4 }, k), ellipse(-20, 0, 14, 40, { size: 3, fill: pale(C.teal, k) }, k), line(-260, -40, -170, -40, { color: C.orange, size: 3 }, k), line(-260, 40, -170, 40, { color: C.orange, size: 3 }, k), line(-170, -40, -20, -50, { color: C.orange, size: 3 }, k), line(-170, 40, -20, 50, { color: C.orange, size: 3 }, k), line(-20, -50, 178, 0, { color: C.orange, size: 3 }, k), line(-20, 50, 178, 0, { color: C.orange, size: 3 }, k), poly([[-182, -70], [-160, -70], [-166, 0], [-160, 70], [-182, 70], [-176, 0]], { size: 3, fill: C.grey }, k)]);
});

export const ELEC10 = compose([[B.CURRENT, ['cell', 'battery', 'res', 'switch', 'amm', 'volt', 'bulb', 'rheo']]], (add) => {
  add('series', 'Resistors in series', (k) => {
    const zig = (x0: number): P[] => [[x0, 0], ...Array.from({ length: 6 }, (_, i): P => [x0 + 10 + i * 16, i % 2 ? 14 : -14]), [x0 + 100, 0]];
    return [poly([[-260, 0], [-200, 0]], { size: 4 }, k, false), poly(zig(-200), { size: 4 }, k, false), line(-100, 0, -50, 0, { size: 4 }, k), poly(zig(-50), { size: 4 }, k, false), line(50, 0, 100, 0, { size: 4 }, k), poly(zig(100), { size: 4 }, k, false), line(200, 0, 260, 0, { size: 4 }, k), text('R₁', -150, -40, k, 28), text('R₂', 0, -40, k, 28), text('R₃', 150, -40, k, 28)];
  });
  add('parallel', 'Resistors in parallel', (k) => {
    const zig = (y: number): P[] => [[-140, y], [-50, y], ...Array.from({ length: 6 }, (_, i): P => [-40 + i * 16, y + (i % 2 ? 14 : -14)]), [50, y], [140, y]];
    return [line(-240, 0, -140, 0, { size: 4 }, k), line(140, 0, 240, 0, { size: 4 }, k), line(-140, -90, -140, 90, { size: 4 }, k), line(140, -90, 140, 90, { size: 4 }, k), ...[-90, 0, 90].map((y) => poly(zig(y), { size: 4 }, k, false)), text('R₁', 0, -126, k, 26), text('R₂', 0, -36, k, 26), text('R₃', 0, 54, k, 26)];
  });
  add('vi', 'V – I graph (Ohm’s law)', (k) => [line(-10, 0, 260, 0, { size: 4, arrow: 1 }, k), line(0, 10, 0, -200, { size: 4, arrow: 1 }, k), text('I', 280, 18, k, 30), text('V', -26, -206, k, 30), line(0, 0, 220, -170, { size: 4, color: C.red }, k)]);
});

export const MAG10 = compose([[B.MAGNETISM, ['magnet', 'lines', 'compass']], [B.MAG_CURRENT, ['sol', 'loop']], [B.EMI, ['coil', 'galv']]], (add) => {
  add('wire', 'Field round a straight wire', (k) => [ellipse(0, 40, 240, 60, { size: 3, fill: pale(C.grey, k) }, k), ...[50, 100, 150].map((r) => ellipse(0, 40, r, r / 4, { size: 2.5, color: C.teal }, k)), line(0, 200, 0, -180, { size: 6, color: C.red, arrow: 1 }, k), text('I', 26, -160, C.red, 30), line(146, 48, 120, 56, { size: 3, color: C.teal, arrow: 1 }, k)]);
  add('rhtr', 'Current out of page ⊙ with field', (k) => [circle(0, 0, 18, { size: 4 }, k), dot(0, 0, 5, k, k), ...[60, 110, 160].map((r) => circle(0, 0, r, { size: 2.5, color: C.teal }, k)), ...[60, 110, 160].map((r) => line(r, 8, r, -8, { size: 3, color: C.teal, arrow: 1 }, k)), text('I', -30, -30, k, 28)]);
  add('motor', 'Electric motor (coil in field)', (k) => [rect(-260, -80, 60, 160, { fill: C.red, size: 3 }, k), text('N', -230, 0, '#ffffff', 34), rect(200, -80, 60, 160, { fill: C.blue, size: 3 }, k), text('S', 230, 0, '#ffffff', 34), poly([[-120, -60], [120, -60], [120, 60], [-120, 60]], { size: 5, color: C.orange }, k, true), ...vec(-120, 0, -120, -120, C.red, 'F', -26, 0, k), ...vec(120, 0, 120, 120, C.red, 'F', 26, 0, k)]);
});
