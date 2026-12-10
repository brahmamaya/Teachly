import type { El, PathEl } from '../types';
import * as B from './basics';
import { compose } from './compose';
import { C, arcPts, circle, dot, ellipse, line, poly, rect, shade, text, type P } from './kit';

// Chemistry pieces for Classes 8 to 12 (original drawings): lab apparatus, separation set-ups, atom models, orbitals,
// molecules, cells and the graphs a chemistry teacher draws again and again. Plain lines, shapes and text like every
// subject piece, so they can be moved, stretched, recoloured or ungrouped; labels are normal text.

/** A pale fill of a colour: dark on a dark board, light on a light one. */
const pale = (c: string, k: string): string => (k === '#ffffff' ? shade(c, -0.6) : shade(c, 0.78));
const liquid = (k: string): string => pale(C.blue, k);
const glass = { size: 4 };

// ---------------------------------------------------------------- lab apparatus

/** A beaker standing on y = bottom: open top with a small lip, liquid up to `fill` of its height. */
const beaker = (cx: number, bottom: number, w: number, h: number, fill: number, k: string, col?: string): El[] => {
  const l = cx - w / 2, r = cx + w / 2, top = bottom - h;
  const out: El[] = [];
  if (fill > 0) out.push(rect(l + 2, bottom - h * fill, w - 4, h * fill - 2, { fill: col ?? liquid(k), color: col ?? liquid(k), size: 1 }, k));
  out.push(poly([[l - 10, top - 8], [l, top], [l, bottom], [r, bottom], [r, top]], glass, k, false));
  return out;
};
/** A test tube from y = top down `len`, round bottom, liquid filling the lowest `fill` part. */
const tube = (cx: number, top: number, len: number, k: string, fill = 0.35, col?: string): El[] => {
  const w = 22, bot = top + len;
  const out: El[] = [];
  if (fill > 0) out.push(poly([[cx - w + 2, bot - len * fill], [cx - w + 2, bot - w], ...arcPts(cx, bot - w, w - 2, Math.PI, 0, 12), [cx + w - 2, bot - len * fill]], { fill: col ?? liquid(k), color: col ?? liquid(k), size: 1 }, k));
  out.push(poly([[cx - w, top], [cx - w, bot - w], ...arcPts(cx, bot - w, w, Math.PI, 0, 14), [cx + w, top]], glass, k, false));
  return out;
};
/** A conical (Erlenmeyer) flask standing on y = bottom. */
const conical = (cx: number, bottom: number, k: string, fill = 0.3, col?: string): El[] => {
  const n = 22, W = 100, h = 220, neck = 70, top = bottom - h;
  const yl = bottom - (h - neck) * fill;
  const wl = n + ((W - n) * (yl - (top + neck))) / (h - neck);
  const out: El[] = [];
  if (fill > 0) out.push(poly([[cx - wl, yl], [cx - W + 2, bottom - 2], [cx + W - 2, bottom - 2], [cx + wl, yl]], { fill: col ?? liquid(k), color: col ?? liquid(k), size: 1 }, k));
  out.push(poly([[cx - n - 8, top - 6], [cx - n, top], [cx - n, top + neck], [cx - W, bottom], [cx + W, bottom], [cx + n, top + neck], [cx + n, top]], glass, k, false));
  return out;
};
/** A round-bottom flask: ball of radius r centred at (cx, cy) with a neck. */
const roundFlask = (cx: number, cy: number, r: number, k: string, fill = 0.4): El[] => {
  const n = 18, a = Math.asin(n / r);
  const out: El[] = [];
  if (fill > 0) {
    const y = cy + r - 2 * r * fill, b = Math.acos((y - cy) / r);
    out.push(poly(arcPts(cx, cy, r - 2, Math.PI / 2 - b, Math.PI / 2 + b, 20), { fill: liquid(k), color: liquid(k), size: 1 }, k));
  }
  out.push(poly([[cx - n, cy - r - 70], [cx - n, cy - r * Math.cos(a)], ...arcPts(cx, cy, r, 1.5 * Math.PI - a, -0.5 * Math.PI + a, 36), [cx + n, cy - r - 70]], glass, k, false));
  return out;
};
/** A burner (Bunsen) with its flame, standing on y = bottom. */
const burner = (cx: number, bottom: number, k: string): El[] => [
  rect(cx - 50, bottom - 16, 100, 16, { fill: C.grey, size: 3 }, k),
  rect(cx - 14, bottom - 110, 28, 94, { fill: C.grey, size: 3 }, k),
  poly([[cx, bottom - 200], [cx + 18, bottom - 160], [cx + 26, bottom - 130], [cx + 16, bottom - 112], [cx - 16, bottom - 112], [cx - 26, bottom - 130], [cx - 18, bottom - 160]], { fill: C.orange, color: C.red, size: 3 }, k),
  poly([[cx, bottom - 160], [cx + 9, bottom - 136], [cx + 6, bottom - 118], [cx - 6, bottom - 118], [cx - 9, bottom - 136]], { fill: C.blue, color: C.blue, size: 1 }, k),
];
/** A tripod stand with wire gauze on top at y = top. */
const tripod = (cx: number, top: number, k: string): El[] => [line(cx - 110, top, cx + 110, top, { size: 6 }, k), line(cx - 80, top, cx - 110, top + 190, { size: 5 }, k), line(cx + 80, top, cx + 110, top + 190, { size: 5 }, k), line(cx, top, cx, top + 190, { size: 4, dash: true }, k)];
/** A funnel with its mouth at y = top, stem going down. */
const funnel = (cx: number, top: number, k: string, paper = true): El[] => [
  poly([[cx - 70, top], [cx - 8, top + 70], [cx - 8, top + 150]], glass, k, false),
  poly([[cx + 70, top], [cx + 8, top + 70], [cx + 8, top + 150]], glass, k, false),
  ...(paper ? [poly([[cx - 62, top + 4], [cx, top + 72], [cx + 62, top + 4]], { size: 2.5, color: C.orange }, k, false)] : []),
];
/** A few gas bubbles in a column. */
const bubbles = (cx: number, y: number, k: string, n = 5): El[] => Array.from({ length: n }, (_, i) => circle(cx + (i % 2 ? 8 : -6), y - i * 22, 5 + (i % 3), { size: 2 }, k));
/** A china dish on y = top. */
const dish = (cx: number, top: number, k: string): El[] => [poly([[cx - 90, top], ...arcPts(cx, top - 30, 95, 0.32, Math.PI - 0.32, 18).reverse(), [cx + 90, top]], { size: 4 }, k, false), poly(arcPts(cx, top - 30, 92, 0.55, Math.PI - 0.55, 14), { fill: liquid(k), color: liquid(k), size: 1 }, k)];

// ---------------------------------------------------------------- atoms and molecules

/** Colour of an element symbol: O red, N blue, halogens green, metals purple, the rest the board's ink. */
const elCol = (s: string, k: string): string => (/^O/.test(s) ? C.red : /^N(?!a)/.test(s) ? C.blue : /^(Cl|Br|F|I|X)\b/.test(s) ? C.green : /^(Na|K|Mg|Ca|Fe|Cu|Zn|M)\b/.test(s) ? C.purple : k);
type Atom = [string, number, number];
/**
 * A structural formula: atoms (symbol and place) and bonds (atom indexes and order 1, 2 or 3). Bonds stop short of a
 * symbol so the letters stay clear; an empty symbol is a corner of a carbon skeleton.
 */
const mol = (atoms: Atom[], bonds: [number, number, number?][], k: string, size = 32): El[] => {
  const out: El[] = [];
  const trim = (s: string) => (s ? 14 + 6 * s.length : 0);
  for (const [a, b, o = 1] of bonds) {
    const [sa, x1, y1] = atoms[a], [sb, x2, y2] = atoms[b];
    const d = Math.hypot(x2 - x1, y2 - y1), ux = (x2 - x1) / d, uy = (y2 - y1) / d, nx = -uy, ny = ux;
    const sx = x1 + ux * trim(sa), sy = y1 + uy * trim(sa), ex = x2 - ux * trim(sb), ey = y2 - uy * trim(sb);
    for (const f of o === 1 ? [0] : o === 2 ? [-5, 5] : [-9, 0, 9]) out.push(line(sx + nx * f, sy + ny * f, ex + nx * f, ey + ny * f, { size: 3.5 }, k));
  }
  for (const [s, x, y] of atoms) if (s) out.push(text(s, x, y, elCol(s, k), size));
  return out;
};
/** Corners of a hexagon (pointy top) of radius r. */
const hexPts = (cx: number, cy: number, r: number): P[] => Array.from({ length: 6 }, (_, i): P => [cx + Math.cos(-Math.PI / 2 + (i * Math.PI) / 3) * r, cy + Math.sin(-Math.PI / 2 + (i * Math.PI) / 3) * r]);
/** A benzene ring (Kekulé: three inner double bonds). */
const benzene = (cx: number, cy: number, r: number, k: string): El[] => {
  const p = hexPts(cx, cy, r);
  const out: El[] = [poly(p, { size: 3.5 }, k)];
  for (const i of [0, 2, 4]) {
    const [x1, y1] = p[i], [x2, y2] = p[(i + 1) % 6];
    const f = 0.78, mx = cx, my = cy;
    const a: P = [mx + (x1 - mx) * f, my + (y1 - my) * f], b: P = [mx + (x2 - mx) * f, my + (y2 - my) * f];
    out.push(line(a[0] + (b[0] - a[0]) * 0.12, a[1] + (b[1] - a[1]) * 0.12, a[0] + (b[0] - a[0]) * 0.88, a[1] + (b[1] - a[1]) * 0.88, { size: 3.5 }, k));
  }
  return out;
};
/** A benzene ring with a group on its top corner (phenol, aniline, chlorobenzene ...). */
const ring = (group: string, k: string): El[] => [...benzene(0, 30, 80, k), line(0, -50, 0, -100, { size: 3.5 }, k), text(group, 0, -126, elCol(group, k), 32)];
/** A Bohr model: nucleus with its symbol and electrons spread evenly on each shell. */
const bohr = (sym: string, shells: number[], k: string): El[] => {
  const out: El[] = [circle(0, 0, 34, { fill: pale(C.red, k), color: C.red, size: 3 }, k), text(sym, 0, 0, k, 28)];
  shells.forEach((n, s) => {
    const r = 70 + s * 50;
    out.push(circle(0, 0, r, { size: 2.5 }, k));
    for (let i = 0; i < n; i++) {
      const a = -Math.PI / 2 + (i * 2 * Math.PI) / n + s * 0.3;
      out.push(dot(Math.cos(a) * r, Math.sin(a) * r, 8, C.blue, k));
    }
  });
  return out;
};
/** A lobe (one half of a p orbital) from the centre along angle `a`. */
const lobe = (a: number, len: number, wid: number, col: string, k: string): PathEl => {
  const pts: P[] = [];
  for (let i = 0; i <= 40; i++) {
    const t = (i / 40) * Math.PI;
    const x = len * Math.sin(t / 2) ** 2, y = Math.sin(t) * wid * 0.5;
    pts.push([Math.cos(a) * x - Math.sin(a) * y, Math.sin(a) * x + Math.cos(a) * y]);
  }
  for (let i = 40; i >= 0; i--) {
    const t = (i / 40) * Math.PI;
    const x = len * Math.sin(t / 2) ** 2, y = -Math.sin(t) * wid * 0.5;
    pts.push([Math.cos(a) * x - Math.sin(a) * y, Math.sin(a) * x + Math.cos(a) * y]);
  }
  return poly(pts, { fill: pale(col, k), color: col, size: 3 }, k);
};
/** Small axes x, y through the centre (dashed) for orbital pictures. */
const oAxes = (k: string, r = 190): El[] => [line(-r, 0, r, 0, { size: 2, dash: true }, k), line(0, r, 0, -r, { size: 2, dash: true }, k), text('x', r + 18, 0, k, 26), text('y', 0, -r - 18, k, 26)];
/** Graph axes (y up) with names. */
const gAxes = (xn: string, yn: string, k: string, w = 280, h = 200): El[] => [line(-10, 0, w, 0, { size: 4, arrow: 1 }, k), line(0, 10, 0, -h, { size: 4, arrow: 1 }, k), text(xn, w + 10, 30, k, 26), text(yn, -14, -h - 24, k, 26)];
/** A curve y = f(x) (y up). */
const graph = (f: (x: number) => number, a: number, b: number, col: string, k: string, dash = false): PathEl => poly(Array.from({ length: 61 }, (_, i): P => { const x = a + ((b - a) * i) / 60; return [x, -f(x)]; }), { size: 4, color: col, dash }, k, false);
/** Particles in a box: packed (solid), loose (liquid) or far apart (gas). */
const particles = (kind: 'solid' | 'liquid' | 'gas', k: string): El[] => {
  const out: El[] = [rect(-120, -120, 240, 240, { size: 4 }, k)];
  if (kind === 'solid') for (let i = 0; i < 5; i++) for (let j = 0; j < 5; j++) out.push(circle(-88 + i * 44, -88 + j * 44, 18, { fill: pale(C.blue, k), color: C.blue, size: 2.5 }, k));
  else if (kind === 'liquid') {
    out.push(rect(-118, -40, 236, 158, { fill: pale(C.teal, k), color: pale(C.teal, k), size: 1 }, k));
    [[-90, -20], [-46, -10], [-6, -24], [40, -14], [86, -22], [-80, 24], [-36, 36], [10, 18], [54, 30], [94, 22], [-90, 76], [-46, 70], [0, 84], [44, 74], [88, 84]].forEach(([x, y]) => out.push(circle(x, y, 18, { fill: pale(C.blue, k), color: C.blue, size: 2.5 }, k)));
  } else [[-80, -76], [40, -90], [90, 10], [-30, -10], [-90, 70], [30, 80]].forEach(([x, y], i) => out.push(circle(x, y, 18, { fill: pale(C.blue, k), color: C.blue, size: 2.5 }, k), line(x + 20, y, x + 60, y + (i % 2 ? -22 : 18), { size: 2.5, arrow: 1 }, k)));
  out.push(text(kind, 0, 150, k, 26));
  return out;
};
/** An energy profile: reactants, a hump (activation energy) and products (lower = exothermic). */
const profile = (exo: boolean, k: string): El[] => {
  const r = -90, p = exo ? -40 : -150, top = -220;
  return [
    ...gAxes('reaction →', 'energy', k, 300, 240),
    poly(Array.from({ length: 61 }, (_, i): P => { const t = i / 60; const base = r + (p - r) / (1 + Math.exp(-(t - 0.5) * 14)); return [20 + t * 260, base + (top - base) * Math.exp(-(((t - 0.5) / 0.15) ** 2))]; }), { size: 4, color: C.red }, k, false),
    line(10, r, 70, r, { size: 2.5, dash: true }, k), line(220, p, 290, p, { size: 2.5, dash: true }, k),
    text('reactants', 60, r + 26, k, 22), text('products', 250, p + 26, k, 22),
    line(100, r, 100, top + 4, { size: 3, color: C.blue, arrow: 2 }, k), text('Eₐ', 76, (r + top) / 2, C.blue, 28),
    text(exo ? 'ΔH < 0' : 'ΔH > 0', 340, (r + p) / 2, C.green, 24),
  ];
};
/** Two electrodes in a beaker joined through a battery (electrolysis / electroplating). */
const cellSetup = (anode: string, cathode: string, k: string): El[] => [
  ...beaker(0, 150, 300, 220, 0.7, k),
  rect(-100, -110, 24, 210, { fill: C.grey, size: 3 }, k), rect(76, -110, 24, 210, { fill: C.orange, size: 3 }, k),
  line(-88, -110, -88, -190, { size: 4 }, k), line(88, -110, 88, -190, { size: 4 }, k), line(-88, -190, -20, -190, { size: 4 }, k), line(20, -190, 88, -190, { size: 4 }, k),
  line(-14, -220, -14, -160, { size: 4 }, k), line(10, -205, 10, -175, { size: 9 }, k),
  text('+', -40, -224, C.red, 30), text('−', 40, -224, C.blue, 30),
  text(anode, -88, 186, k, 22), text(cathode, 88, 216, k, 22),
];
/** The Daniell cell: Zn in ZnSO₄, Cu in CuSO₄, salt bridge and voltmeter. */
const daniell = (k: string): El[] => [
  ...beaker(-150, 150, 180, 180, 0.65, k), ...beaker(150, 150, 180, 180, 0.65, k, pale(C.blue, k)),
  rect(-162, -60, 24, 170, { fill: C.grey, size: 3 }, k), rect(138, -60, 24, 170, { fill: C.orange, size: 3 }, k),
  poly([[-100, 80], [-100, -20], [100, -20], [100, 80]], { size: 16, color: pale(C.teal, k) }, k, false),
  line(-150, -60, -150, -160, { size: 4 }, k), line(150, -60, 150, -160, { size: 4 }, k), line(-150, -160, -36, -160, { size: 4 }, k), line(36, -160, 150, -160, { size: 4 }, k),
  circle(0, -160, 36, { size: 4 }, k), text('V', 0, -160, k, 30),
  text('Zn', -150, 186, k, 26), text('Cu', 150, 186, k, 26), text('salt bridge', 0, -44, C.teal, 22),
  text('anode (−)', -210, -110, C.blue, 22), text('cathode (+)', 220, -110, C.red, 22),
];

// ================================================================ Class 8

export const LAB = compose([[B.THERMAL, ['thermo']]], (add) => {
  add('beaker', 'Beaker', (k) => beaker(0, 120, 200, 220, 0.45, k));
  add('tube', 'Test tube', (k) => tube(0, -150, 300, k));
  add('conical', 'Conical flask', (k) => conical(0, 110, k));
  add('round', 'Round-bottom flask', (k) => roundFlask(0, 50, 100, k));
  add('burner', 'Burner', (k) => burner(0, 120, k));
  add('tripod', 'Tripod with wire gauze', (k) => tripod(0, -80, k));
  add('funnel', 'Funnel', (k) => funnel(0, -80, k, false));
  add('dropper', 'Dropper', (k) => [ellipse(0, -140, 22, 30, { fill: C.red, size: 3 }, k), rect(-10, -112, 20, 200, glass, k), poly([[-10, 88], [0, 120], [10, 88]], glass, k, false)]);
  add('tongs', 'Tongs', (k) => [line(-200, -20, 160, 0, { size: 5 }, k), line(-200, 20, 160, 0, { size: 5 }, k)]);
});

export const METALS8 = compose([[B.CURRENT, ['battery', 'bulb']]], (add) => {
  add('acid', 'Metal in dilute acid (gas bubbles)', (k) => [...tube(0, -150, 300, k, 0.45), rect(-10, 90, 20, 30, { fill: C.grey, size: 2 }, k), ...bubbles(0, 70, k), text('H₂', 60, -180, k, 28)]);
  add('nail', 'Iron nail in copper sulphate', (k) => [...tube(0, -150, 300, k, 0.5, pale(C.blue, k)), line(0, -200, 0, 110, { size: 6, color: C.grey }, k), line(-12, -200, 12, -200, { size: 6, color: C.grey }, k), text('Fe', 40, -220, k, 26), text('CuSO₄', 80, 60, C.blue, 24)]);
  add('jar', 'Gas jar with lid', (k) => [poly([[-70, -140], [-70, 140], [70, 140], [70, -140]], glass, k, false), line(-90, -144, 90, -144, { size: 6 }, k)]);
});

export const FLAME8 = compose([[B.THERMAL, ['flame']]], (add) => {
  add('candle', 'Zones of a candle flame', (k) => [rect(-40, 60, 80, 160, { fill: C.block1, size: 3 }, k), line(0, 60, 0, 36, { size: 3 }, k), poly([[0, -200], [40, -120], [54, -40], [40, 20], [0, 40], [-40, 20], [-54, -40], [-40, -120]], { fill: pale(C.orange, k), color: C.orange, size: 3 }, k), poly([[0, -150], [26, -90], [34, -30], [22, 14], [0, 24], [-22, 14], [-34, -30], [-26, -90]], { fill: C.orange, color: C.orange, size: 2 }, k), poly([[0, -60], [12, -24], [10, 10], [0, 18], [-10, 10], [-12, -24]], { fill: C.blue, color: C.blue, size: 1 }, k), line(48, -100, 150, -140, { size: 2 }, k), text('outer: hottest', 250, -140, k, 22), line(24, -60, 150, -60, { size: 2 }, k), text('middle: bright', 250, -60, k, 22), line(8, 0, 150, 20, { size: 2 }, k), text('inner: dark', 240, 20, k, 22)]);
  add('jar', 'Candle under a glass jar', (k) => [rect(-30, 60, 60, 120, { fill: C.block1, size: 3 }, k), poly([[0, -10], [16, 30], [0, 56], [-16, 30]], { fill: C.orange, color: C.orange, size: 2 }, k), poly([[-110, 180], [-110, -120], ...arcPts(0, -120, 110, Math.PI, Math.PI * 2, 18), [110, 180]], glass, k, false), line(-160, 180, 160, 180, { size: 5 }, k)]);
  add('triangle', 'Fire triangle', (k) => [poly([[0, -160], [170, 130], [-170, 130]], { size: 5, color: C.red }, k), text('heat', -128, -20, C.red, 28), text('oxygen', 136, -20, C.blue, 28), text('fuel', 0, 168, C.orange, 28), poly([[0, -40], [24, 10], [14, 60], [-14, 60], [-24, 10]], { fill: C.orange, color: C.red, size: 2 }, k)]);
});

export const ELECCHEM8 = compose([[B.CURRENT, ['battery', 'bulb', 'switch']]], (add) => {
  add('plating', 'Electroplating set-up', (k) => cellSetup('copper (anode)', 'object (cathode)', k));
  add('tester', 'Does the liquid conduct?', (k) => [...beaker(0, 160, 240, 180, 0.6, k), line(-50, -60, -50, 120, { size: 4 }, k), line(50, -60, 50, 120, { size: 4 }, k), line(-50, -60, -50, -140, { size: 4 }, k), line(-50, -140, -20, -140, { size: 4 }, k), line(-14, -170, -14, -110, { size: 4 }, k), line(8, -155, 8, -125, { size: 9 }, k), line(8, -140, 50, -140, { size: 4 }, k), line(50, -140, 50, -100, { size: 4 }, k), circle(50, -80, 20, { size: 3, fill: C.orange }, k)]);
});

export const ACIDS8 = compose([], (add) => {
  add('ph', 'pH scale (0 – 14)', (k) => [...Array.from({ length: 15 }, (_, i) => rect(-300 + i * 40, -30, 40, 60, { fill: `hsl(${Math.round(i * 19)}, 75%, ${k === '#ffffff' ? 42 : 55}%)`, color: `hsl(${Math.round(i * 19)}, 75%, ${k === '#ffffff' ? 42 : 55}%)`, size: 1 }, k)), ...[0, 7, 14].map((n) => text(String(n), -280 + n * 40, 56, k, 26)), text('acid', -220, -60, C.red, 24), text('neutral', 0, -60, C.green, 24), text('base', 220, -60, C.purple, 24)]);
  add('litmus', 'Litmus papers (red and blue)', (k) => [rect(-120, -150, 70, 300, { fill: '#ef4444', color: '#b91c1c', size: 2 }, k), rect(50, -150, 70, 300, { fill: '#3b82f6', color: '#1d4ed8', size: 2 }, k), text('red', -85, 186, k, 24), text('blue', 85, 186, k, 24)]);
  add('tube', 'Test tube with indicator', (k) => tube(0, -150, 300, k, 0.45, pale(C.purple, k)));
});

// ================================================================ Class 9

export const MATTER9 = compose([[B.THERMAL, ['thermo', 'flame']]], (add) => {
  add('solid', 'Particles: solid', (k) => particles('solid', k));
  add('liquid', 'Particles: liquid', (k) => particles('liquid', k));
  add('gas', 'Particles: gas', (k) => particles('gas', k));
  add('cycle', 'Change of state', (k) => [text('solid', -200, 100, k, 30), text('liquid', 200, 100, k, 30), text('gas', 0, -150, k, 30), line(-130, 86, 130, 86, { size: 3, arrow: 1, color: C.red }, k), line(130, 120, -130, 120, { size: 3, arrow: 1, color: C.blue }, k), line(190, 70, 50, -120, { size: 3, arrow: 1, color: C.red }, k), line(-50, -120, -190, 70, { size: 3, arrow: 1, color: C.purple }, k), text('melting', 0, 60, C.red, 22), text('freezing', 0, 150, C.blue, 22), text('boiling', 170, -40, C.red, 22), text('sublimation', -190, -40, C.purple, 22)]);
});

export const PURE9 = compose([], (add) => {
  add('filter', 'Filtration', (k) => [...funnel(0, -200, k), ...beaker(0, 160, 200, 160, 0.3, k), line(-110, -50, -50, -20, { size: 2 }, k), text('filter paper', -190, -60, C.orange, 22), text('filtrate', 150, 130, k, 22)]);
  add('distil', 'Distillation', (k) => [...roundFlask(-200, 0, 70, k), ...burner(-200, 230, k), line(-182, -140, 150, -40, { size: 4 }, k), line(-200, -170, -200, -200, { size: 3 }, k), rect(-212, -260, 24, 60, { size: 3 }, k), poly([[-60, -128], [120, -74], [114, -54], [-66, -108]], { size: 3, fill: pale(C.blue, k) }, k), ...conical(200, 230, k, 0.25), text('condenser', 40, -150, C.blue, 22), text('thermometer', -200, -290, k, 22)]);
  add('chroma', 'Paper chromatography', (k) => [poly([[-90, -170], [-90, 160], [90, 160], [90, -170]], glass, k, false), rect(-88, 110, 176, 48, { fill: liquid(k), color: liquid(k), size: 1 }, k), rect(-30, -190, 60, 330, { fill: C.block1, size: 2.5 }, k), dot(0, 80, 8, C.purple, k), dot(0, 0, 9, C.red, k), dot(0, -60, 9, C.blue, k), dot(0, -110, 8, C.orange, k)]);
  add('sep', 'Separating funnel', (k) => [poly([[-14, -220], [-14, -190], [-90, -100], [-14, 80], [-14, 180]], glass, k, false), poly([[14, -220], [14, -190], [90, -100], [14, 80], [14, 180]], glass, k, false), poly([[-74, -80], [74, -80], [40, -20], [-40, -20]], { fill: pale(C.orange, k), color: pale(C.orange, k), size: 1 }, k), poly([[-40, -20], [40, -20], [12, 60], [-12, 60]], { fill: liquid(k), color: liquid(k), size: 1 }, k), rect(-30, 110, 60, 18, { fill: C.grey, size: 3 }, k), text('oil', 120, -60, C.orange, 22), text('water', 110, 20, C.blue, 22), text('stopcock', 110, 120, k, 22)]);
  add('evap', 'Evaporation in a china dish', (k) => [...dish(0, -60, k), ...tripod(0, -60, k), ...burner(0, 230, k)]);
  add('sublime', 'Sublimation', (k) => [...dish(0, 40, k), poly([[-90, 30], [-10, -60], [-10, -160]], glass, k, false), poly([[90, 30], [10, -60], [10, -160]], glass, k, false), ...tripod(0, 40, k).slice(0, 1), text('cotton plug', 90, -170, k, 22)]);
});

export const ATOMS9 = compose([], (add) => {
  add('h2o', 'Water H₂O', (k) => mol([['O', 0, -20], ['H', -90, 50], ['H', 90, 50]], [[0, 1], [0, 2]], k));
  add('co2', 'Carbon dioxide CO₂', (k) => mol([['O', -130, 0], ['C', 0, 0], ['O', 130, 0]], [[0, 1, 2], [1, 2, 2]], k));
  add('o2', 'Oxygen O₂ and N₂', (k) => [...mol([['O', -150, 0], ['O', -50, 0]], [[0, 1, 2]], k), ...mol([['N', 50, 0], ['N', 150, 0]], [[0, 1, 3]], k)]);
  add('nacl', 'NaCl crystal (ions)', (k) => { const out: El[] = []; for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { const na = (i + j) % 2 === 0; out.push(circle(-120 + i * 80, -120 + j * 80, na ? 22 : 32, { fill: pale(na ? C.purple : C.green, k), color: na ? C.purple : C.green, size: 3 }, k)); } for (let i = 0; i < 4; i++) out.push(line(-120, -120 + i * 80, 120, -120 + i * 80, { size: 1.5 }, k), line(-120 + i * 80, -120, -120 + i * 80, 120, { size: 1.5 }, k)); return [...out.slice(16), ...out.slice(0, 16)]; });
});

export const STRUCT9 = compose([[B.NUCLEI, ['p', 'n']]], (add) => {
  add('na', 'Bohr model: Na (2, 8, 1)', (k) => bohr('Na', [2, 8, 1], k));
  add('c', 'Bohr model: C (2, 4)', (k) => bohr('C', [2, 4], k));
  add('o', 'Bohr model: O (2, 6)', (k) => bohr('O', [2, 6], k));
  add('cl', 'Bohr model: Cl (2, 8, 7)', (k) => bohr('Cl', [2, 8, 7], k));
  add('thomson', 'Thomson model', (k) => [circle(0, 0, 150, { fill: pale(C.red, k), color: C.red, size: 4 }, k), ...[[-70, -60], [40, -90], [90, 10], [-20, 20], [-90, 70], [40, 90], [0, -30]].map(([x, y]) => text('−', x, y, C.blue, 40))]);
  add('rutherford', 'Rutherford gold foil', (k) => [rect(-12, -170, 24, 340, { fill: C.orange, size: 3 }, k), ...[-120, -60, 0, 60, 120].map((y) => line(-280, y, -14, y, { size: 3, color: C.red, arrow: 1 }, k)), ...[-120, -60, 60, 120].map((y) => line(14, y, 260, y * 1.1, { size: 3, color: C.red, arrow: 1 }, k)), poly([[14, 0], [90, -12], [160, -90]], { size: 3, color: C.red, arrow: 1 }, k, false), poly([[-14, 20], [-120, 60], [-200, 150]], { size: 3, color: C.red, arrow: 1 }, k, false), text('α', -250, -146, C.red, 28), text('gold foil', 0, 200, C.orange, 22)]);
});

// ================================================================ Class 10

export const REACT10 = compose([[B.THERMAL, ['flame']]], (add) => {
  add('ppt', 'Precipitate in a test tube', (k) => [...tube(0, -150, 300, k, 0.45), ...Array.from({ length: 12 }, (_, i) => dot(-10 + (i % 4) * 7, 120 - Math.floor(i / 4) * 8, 4, k, k))]);
  add('heat', 'Heating a test tube', (k) => [...tube(-20, -190, 230, k, 0.2), ...burner(-20, 230, k), line(10, -160, 160, -200, { size: 4 }, k), text('holder', 210, -210, k, 22)]);
  add('water', 'Electrolysis of water', (k) => [...beaker(0, 160, 320, 200, 0.75, k), ...[-70, 70].flatMap((x, i) => [poly([[x - 26, 100], [x - 26, -160], ...arcPts(x, -160, 26, Math.PI, Math.PI * 2, 10), [x + 26, 100]], glass, k, false), rect(x - 24, i ? -60 : -110, 48, i ? 160 : 210, { fill: liquid(k), color: liquid(k), size: 1 }, k)]), text('H₂', 70, -210, k, 26), text('O₂', -70, -210, C.red, 26), text('−', 70, 130, C.blue, 30), text('+', -70, 130, C.red, 30)]);
  add('arrow', 'Reaction arrow with heat', (k) => [line(-120, 0, 120, 0, { size: 4, arrow: 1 }, k), text('Δ', 0, -30, C.red, 30)]);
});

export const ACIDS10 = compose([[ACIDS8, ['ph', 'litmus']]], (add) => {
  add('co2', 'Gas into lime water', (k) => [...tube(-140, -100, 240, k, 0.3), rect(-162, -116, 44, 24, { fill: C.grey, size: 2 }, k), poly([[-140, -116], [-140, -180], [120, -180], [120, 70]], { size: 4 }, k, false), ...tube(120, -100, 240, k, 0.45, pale(C.teal, k)), ...bubbles(120, 110, k, 4), text('lime water', 230, 60, k, 22)]);
  add('neutral', 'Acid + base → salt + water', (k) => [text('acid', -230, 0, C.red, 30), text('+', -150, 0, k, 30), text('base', -70, 0, C.purple, 30), line(10, 0, 90, 0, { size: 4, arrow: 1 }, k), text('salt + water', 210, 0, k, 30)]);
});

export const METALS10 = compose([[METALS8, ['acid']]], (add) => {
  add('ionic', 'Ionic bond: Na⁺ Cl⁻', (k) => [...mol([['Na', -150, 0], ['Cl', 150, 0]], [], k, 44), text('×', -110, -40, C.blue, 30), poly(arcPts(0, 40, 120, -Math.PI + 0.6, -0.6, 16), { size: 3, arrow: 1, color: C.blue }, k, false), text('one electron moves', 0, -100, C.blue, 22), text('Na⁺  Cl⁻', 0, 90, k, 34)]);
  add('refine', 'Electrolytic refining of copper', (k) => cellSetup('impure Cu (anode)', 'pure Cu (cathode)', k));
});

export const CARBON10 = compose([], (add) => {
  add('ch4', 'Methane CH₄', (k) => mol([['C', 0, 0], ['H', 0, -100], ['H', 0, 100], ['H', -100, 0], ['H', 100, 0]], [[0, 1], [0, 2], [0, 3], [0, 4]], k));
  add('ethane', 'Ethane C₂H₆', (k) => mol([['C', -60, 0], ['C', 60, 0], ['H', -160, 0], ['H', -60, -100], ['H', -60, 100], ['H', 160, 0], ['H', 60, -100], ['H', 60, 100]], [[0, 1], [0, 2], [0, 3], [0, 4], [1, 5], [1, 6], [1, 7]], k));
  add('ethene', 'Ethene C₂H₄', (k) => mol([['C', -60, 0], ['C', 60, 0], ['H', -130, -70], ['H', -130, 70], ['H', 130, -70], ['H', 130, 70]], [[0, 1, 2], [0, 2], [0, 3], [1, 4], [1, 5]], k));
  add('ethyne', 'Ethyne C₂H₂', (k) => mol([['H', -190, 0], ['C', -60, 0], ['C', 60, 0], ['H', 190, 0]], [[0, 1], [1, 2, 3], [2, 3]], k));
  add('benzene', 'Benzene', (k) => benzene(0, 0, 100, k));
  add('ethanol', 'Ethanol C₂H₅OH', (k) => mol([['CH₃', -150, 0], ['CH₂', 0, 0], ['OH', 150, 0]], [[0, 1], [1, 2]], k));
  add('acid', 'Ethanoic acid CH₃COOH', (k) => mol([['CH₃', -150, 20], ['C', 0, 20], ['O', 0, -100], ['OH', 140, 20]], [[0, 1], [1, 2, 2], [1, 3]], k));
});

// ================================================================ Class 11

export const BASIC11 = compose([[LAB, ['beaker', 'conical', 'funnel']]], (add) => {
  add('titration', 'Titration: burette and flask', (k) => [rect(-16, -260, 32, 300, glass, k), rect(-14, -200, 28, 238, { fill: liquid(k), color: liquid(k), size: 1 }, k), ...Array.from({ length: 10 }, (_, i) => line(-16, -240 + i * 26, -4, -240 + i * 26, { size: 2 }, k)), rect(-26, 40, 52, 16, { fill: C.grey, size: 2.5 }, k), line(0, 56, 0, 90, { size: 4 }, k), ...conical(0, 300, k, 0.3, pale(C.pink, k)), line(-130, -260, -130, 300, { size: 6 }, k), line(-130, -140, -16, -140, { size: 4 }, k)]);
  add('pipette', 'Pipette', (k) => [line(0, -260, 0, -90, { size: 4 }, k), ellipse(0, -30, 26, 60, glass, k), line(0, 30, 0, 220, { size: 4 }, k), line(-12, -180, 12, -180, { size: 2.5, color: C.red }, k)]);
});

export const STRUCT11 = compose([[B.ATOMS, ['levels']], [STRUCT9, ['rutherford']]], (add) => {
  add('s', 's orbital', (k) => [...oAxes(k, 160), circle(0, 0, 100, { fill: pale(C.blue, k), color: C.blue, size: 3 }, k)]);
  add('p', 'p orbital (pₓ)', (k) => [...oAxes(k), lobe(0, 170, 110, C.red, k), lobe(Math.PI, 170, 110, C.blue, k)]);
  add('d', 'd orbital (dₓᵧ)', (k) => [...oAxes(k), ...[0.785, 2.356, 3.927, 5.498].map((a, i) => lobe(a, 160, 80, i % 2 ? C.blue : C.red, k))]);
  add('cathode', 'Cathode ray tube', (k) => [ellipse(0, 0, 260, 70, glass, k), rect(-230, -36, 14, 72, { fill: C.grey, size: 3 }, k), rect(190, -36, 14, 72, { fill: C.grey, size: 3 }, k), text('−', -224, -70, C.blue, 30), text('+', 196, -70, C.red, 30), ...[-20, 0, 20].map((y) => line(-200, y, 180, y, { size: 2.5, color: C.teal, arrow: 1, dash: true }, k))]);
});

export const PERIODIC = compose([], (add) => {
  add('table', 'Periodic table: s, p, d, f blocks', (k) => {
    const w = 28, out: El[] = [];
    const cell = (c: number, r: number, col: string) => out.push(rect(-270 + c * w, -150 + r * w, w, w, { fill: pale(col, k), color: k === '#ffffff' ? '#475569' : '#94a3b8', size: 1.2 }, k));
    for (let r = 0; r < 7; r++) {
      for (let c = 0; c < 2; c++) if (r || c === 0) cell(c, r, C.red);
      if (r >= 1) for (let c = 12; c < 18; c++) cell(c, r, C.blue);
      if (r >= 3) for (let c = 2; c < 12; c++) cell(c, r, C.green);
    }
    cell(17, 0, C.blue);
    for (let r = 0; r < 2; r++) for (let c = 0; c < 14; c++) out.push(rect(-214 + c * w, 66 + r * w, w, w, { fill: pale(C.orange, k), color: k === '#ffffff' ? '#475569' : '#94a3b8', size: 1.2 }, k));
    out.push(text('s', -242, -180, C.red, 28), text('d', -60, -100, C.green, 28), text('p', 150, -150, C.blue, 28), text('f', -270, 94, C.orange, 28));
    return out;
  });
  add('trend', 'Trend arrows (radius)', (k) => [line(-200, -120, 200, -120, { size: 4, arrow: 1, color: C.red }, k), text('radius decreases across a period', 0, -150, C.red, 22), line(-230, -90, -230, 160, { size: 4, arrow: 1, color: C.blue }, k), text('radius increases down a group', -100, 180, C.blue, 22)]);
});

export const BONDING = compose([[CARBON10, ['ch4']], [ATOMS9, ['h2o']], [METALS10, ['ionic']]], (add) => {
  add('tetra', 'Tetrahedral CH₄ (109.5°)', (k) => [...mol([['C', 0, 0], ['H', 0, -140], ['H', -125, 70], ['H', 75, 115], ['H', 140, 20]], [[0, 1], [0, 2]], k), poly([[16, 18], [62, 92], [80, 84]], { fill: k, size: 2 }, k), line(24, 4, 112, 16, { size: 3.5, dash: true }, k), text('109.5°', -70, -60, C.teal, 22)]);
  add('bent', 'Bent H₂O (104.5°)', (k) => [...mol([['O', 0, -40], ['H', -110, 60], ['H', 110, 60]], [[0, 1], [0, 2]], k), poly(arcPts(0, -40, 50, Math.PI - 0.74, 0.74, 14), { size: 2.5, color: C.teal }, k, false), text('104.5°', 0, 60, C.teal, 22), text('· ·', 0, -90, k, 30)]);
  add('nh3', 'Pyramidal NH₃', (k) => [...mol([['N', 0, -30], ['H', -120, 60], ['H', 0, 100], ['H', 120, 60]], [[0, 1], [0, 2], [0, 3]], k), text('· ·', 0, -80, k, 30)]);
  add('bf3', 'Trigonal planar BF₃', (k) => mol([['B', 0, 0], ['F', 0, -130], ['F', -113, 65], ['F', 113, 65]], [[0, 1], [0, 2], [0, 3]], k));
  add('mo', 'MO diagram (H₂)', (k) => [line(-220, 0, -140, 0, { size: 4 }, k), line(140, 0, 220, 0, { size: 4 }, k), line(-40, 90, 40, 90, { size: 4, color: C.blue }, k), line(-40, -90, 40, -90, { size: 4, color: C.red }, k), ...[[-140, 0, -40, 90], [140, 0, 40, 90], [-140, 0, -40, -90], [140, 0, 40, -90]].map(([a, b, c, d]) => line(a, b, c, d, { size: 2, dash: true }, k)), text('1s', -180, 30, k, 24), text('1s', 180, 30, k, 24), text('σ', 70, 90, C.blue, 28), text('σ*', 70, -90, C.red, 28), line(-14, 104, -14, 76, { size: 3, arrow: 1 }, k), line(14, 76, 14, 104, { size: 3, arrow: 1 }, k)]);
  add('pi', 'π bond (side-by-side p)', (k) => [lobe(-Math.PI / 2, 120, 70, C.red, k), lobe(Math.PI / 2, 120, 70, C.blue, k), ...[lobe(-Math.PI / 2, 120, 70, C.red, k), lobe(Math.PI / 2, 120, 70, C.blue, k)].map((e) => ({ ...e, pts: e.pts.map((v, i) => (i % 3 === 0 ? v + 110 : v)) })), dot(0, 0, 7, k, k), dot(110, 0, 7, k, k), line(0, 0, 110, 0, { size: 3 }, k), text('π', 55, -140, C.teal, 34)]);
});

export const THERMO11 = compose([[B.THERMO, ['piston', 'pv']]], (add) => {
  add('system', 'System and surroundings', (k) => [rect(-260, -170, 520, 340, { size: 3, dash: true }, k), circle(0, 0, 100, { size: 4, fill: pale(C.teal, k) }, k), text('system', 0, 0, k, 28), text('surroundings', 160, -140, k, 24), text('boundary', 0, -120, C.teal, 22)]);
  add('exo', 'Energy profile: exothermic', (k) => profile(true, k));
  add('endo', 'Energy profile: endothermic', (k) => profile(false, k));
});

export const EQUIL = compose([[ACIDS8, ['ph']]], (add) => {
  add('eq', 'Concentration vs time (equilibrium)', (k) => [...gAxes('time', 'conc.', k, 300, 220), graph((x) => 60 + 120 * Math.exp(-x / 60), 0, 280, C.red, k), graph((x) => 150 * (1 - Math.exp(-x / 60)), 0, 280, C.blue, k), line(170, 0, 170, -200, { size: 2, dash: true }, k), text('equilibrium', 230, -210, k, 22), text('reactants', 270, -90, C.red, 22), text('products', 270, -170, C.blue, 22)]);
  add('arrows', 'Reversible arrows ⇌', (k) => [line(-100, -10, 100, -10, { size: 4, arrow: 1 }, k), line(100, 10, -100, 10, { size: 4, arrow: 1 }, k), text('forward', 0, -40, k, 22), text('backward', 0, 44, k, 22)]);
});

export const REDOX = compose([], (add) => {
  add('daniell', 'Daniell cell', (k) => daniell(k));
  add('arrows', 'Oxidation and reduction', () => [text('Zn → Zn²⁺ + 2e⁻', 0, -60, C.blue, 30), text('Cu²⁺ + 2e⁻ → Cu', 0, 40, C.red, 30), text('oxidation', -260, -60, C.blue, 22), text('reduction', -260, 40, C.red, 22)]);
});

export const ORGANIC11 = compose([[CARBON10, ['benzene']]], (add) => {
  add('zigzag', 'Carbon chain (bond-line)', (k) => [poly(Array.from({ length: 7 }, (_, i): P => [-240 + i * 80, i % 2 ? -40 : 40]), { size: 4 }, k, false)]);
  add('curved', 'Curved arrow (electron shift)', (k) => [poly(arcPts(0, 60, 140, -Math.PI + 0.4, -0.4, 20), { size: 4, arrow: 1, color: C.red }, k, false)]);
  add('groups', 'Functional groups', () => [text('–OH', -200, -80, C.red, 32), text('–CHO', 0, -80, C.red, 32), text('>C=O', 200, -80, C.red, 32), text('–COOH', -200, 40, C.red, 32), text('–NH₂', 0, 40, C.blue, 32), text('–X', 200, 40, C.green, 32)]);
  add('cyclo', 'Cyclohexane', (k) => [poly(hexPts(0, 0, 100), { size: 4 }, k)]);
});

export const HYDRO = compose([[CARBON10, ['ch4', 'ethene', 'ethyne', 'benzene']]], (add) => {
  add('newman', 'Newman projection (staggered)', (k) => [circle(0, 0, 80, { size: 4 }, k), ...[-90, 30, 150].map((d) => { const a = (d * Math.PI) / 180; return line(0, 0, Math.cos(a) * 150, Math.sin(a) * 150, { size: 4 }, k); }), ...[90, -30, 210].map((d) => { const a = (d * Math.PI) / 180; return line(Math.cos(a) * 80, Math.sin(a) * 80, Math.cos(a) * 160, Math.sin(a) * 160, { size: 4, color: C.blue }, k); }), dot(0, 0, 6, k, k)]);
  add('sawhorse', 'Sawhorse projection', (k) => [line(-60, 60, 60, -60, { size: 4 }, k), ...[[-60, 60], [60, -60]].flatMap(([x, y]) => [-90, 30, 150].map((d) => { const a = (d * Math.PI) / 180; return line(x, y, x + Math.cos(a) * 90, y + Math.sin(a) * 90, { size: 3.5 }, k); }))]);
});

// ================================================================ Class 12

export const SOLUTIONS = compose([[LAB, ['beaker']]], (add) => {
  add('raoult', 'Raoult’s law (vapour pressure)', (k) => [line(-200, 120, 200, 120, { size: 4 }, k), line(-200, 120, -200, -160, { size: 4 }, k), line(200, 120, 200, -160, { size: 4 }, k), line(-200, -40, 200, 40, { size: 3, color: C.blue }, k), line(-200, 80, 200, -120, { size: 3, color: C.red }, k), line(-200, -40, 200, -120, { size: 4, color: C.purple }, k), text('x₁ = 1', -200, 150, k, 22), text('x₂ = 1', 200, 150, k, 22), text('p total', 120, -130, C.purple, 22)]);
  add('osmosis', 'Osmosis (semipermeable membrane)', (k) => [...beaker(0, 160, 300, 200, 0.7, k), poly([[-50, 80], [-50, -10], [-14, -40], [-14, -220], [14, -220], [14, -40], [50, -10], [50, 80]], glass, k, false), line(-52, 80, 52, 80, { size: 4, dash: true, color: C.orange }, k), rect(-12, -140, 24, 100, { fill: pale(C.purple, k), color: pale(C.purple, k), size: 1 }, k), text('membrane', 140, 60, C.orange, 22), line(30, 120, 30, 90, { size: 3, arrow: 1, color: C.blue }, k)]);
});

export const ELECTRO = compose([[ELECCHEM8, ['plating']]], (add) => {
  add('daniell', 'Daniell cell', (k) => daniell(k));
  add('molar', 'Λm vs √c', (k) => [...gAxes('√c', 'Λm', k, 300, 220), line(0, -200, 260, -140, { size: 4, color: C.blue }, k), graph((x) => 180 - 120 * Math.sqrt(x / 280), 4, 280, C.red, k), text('strong', 310, -140, C.blue, 22), text('weak', 310, -60, C.red, 22)]);
});

export const KINETICS = compose([[THERMO11, ['exo']]], (add) => {
  add('decay', '[A] vs time', (k) => [...gAxes('t', '[A]', k), graph((x) => 180 * Math.exp(-x / 80), 0, 270, C.red, k)]);
  add('zero', 'Zero order: [A] vs t (line)', (k) => [...gAxes('t', '[A]', k), line(0, -180, 220, 0, { size: 4, color: C.blue }, k)]);
  add('first', 'First order: ln[A] vs t', (k) => [...gAxes('t', 'ln[A]', k), line(0, -180, 260, -40, { size: 4, color: C.purple }, k), text('slope = −k', 180, -150, C.purple, 22)]);
  add('maxwell', 'Energy distribution (two temperatures)', (k) => [...gAxes('energy', 'fraction', k, 300, 200), graph((x) => 10.2 * x * Math.exp(-x / 40), 0, 290, C.blue, k), graph((x) => 4.53 * x * Math.exp(-x / 60), 0, 290, C.red, k), line(200, 0, 200, -120, { size: 2, dash: true }, k), text('Eₐ', 200, 26, k, 24), text('T', 40, -170, C.blue, 24), text('T + 10', 110, -120, C.red, 22)]);
});

export const DBLOCK = compose([[PERIODIC, ['table']]], (add) => {
  add('cfs', 'Crystal field splitting (octahedral)', (k) => [line(-240, 0, -120, 0, { size: 4 }, k), ...[-30, 30].map((x) => line(x + 60, -80, x + 110, -80, { size: 4, color: C.red }, k)), ...[-50, 0, 50].map((x) => line(x + 80 - 20, 60, x + 80 + 20, 60, { size: 4, color: C.blue }, k)), line(-120, 0, 40, -80, { size: 2, dash: true }, k), line(-120, 0, 30, 60, { size: 2, dash: true }, k), text('eg', 200, -80, C.red, 26), text('t₂g', 200, 60, C.blue, 26), line(250, -80, 250, 60, { size: 3, arrow: 2 }, k), text('Δₒ', 280, -10, k, 26)]);
});

export const COORDN = compose([], (add) => {
  add('octa', 'Octahedral complex [ML₆]', (k) => [...mol([['M', 0, 0], ['L', 0, -150], ['L', 0, 150], ['L', -150, 0], ['L', 150, 0], ['L', -80, -70], ['L', 80, 70]], [[0, 1], [0, 2], [0, 3], [0, 4], [0, 5], [0, 6]], k)]);
  add('tetra', 'Tetrahedral complex [ML₄]', (k) => mol([['M', 0, 0], ['L', 0, -140], ['L', -120, 70], ['L', 120, 70], ['L', 30, 40]], [[0, 1], [0, 2], [0, 3]], k));
  add('square', 'Square planar [ML₄]', (k) => mol([['M', 0, 0], ['L', -130, -60], ['L', 130, -60], ['L', -130, 60], ['L', 130, 60]], [[0, 1], [0, 2], [0, 3], [0, 4]], k));
});

export const HALO = compose([[CARBON10, ['benzene']], [ORGANIC11, ['curved']]], (add) => {
  add('chlorobenzene', 'Chlorobenzene', (k) => ring('Cl', k));
  add('ch3x', 'Haloalkane R–X', (k) => mol([['R', -100, 0], ['C', 0, 0], ['X', 120, 0]], [[0, 1], [1, 2]], k));
  add('sn2', 'SN2: back-side attack', (k) => [...mol([['Nu⁻', -230, 0], ['C', 0, 0], ['X', 140, 0], ['H', -60, -100], ['H', -60, 100], ['H', 60, -100]], [[1, 2], [1, 3], [1, 4], [1, 5]], k), poly(arcPts(-115, -20, 90, Math.PI + 0.3, Math.PI * 2 - 0.3, 14), { size: 3, arrow: 1, color: C.red }, k, false)]);
});

export const ALCOHOLS = compose([[CARBON10, ['ethanol']]], (add) => {
  add('phenol', 'Phenol', (k) => ring('OH', k));
  add('ether', 'Ether R–O–R′', (k) => mol([['R', -120, 20], ['O', 0, -30], ['R′', 120, 20]], [[0, 1], [1, 2]], k));
});

export const CARBONYL = compose([[CARBON10, ['acid']]], (add) => {
  add('carbonyl', 'Carbonyl group C=O', (k) => mol([['C', 0, 30], ['O', 0, -100], ['', -100, 90], ['', 100, 90]], [[0, 1, 2], [0, 2], [0, 3]], k));
  add('aldehyde', 'Ethanal CH₃CHO', (k) => mol([['CH₃', -140, 30], ['C', 0, 30], ['O', 0, -90], ['H', 120, 30]], [[0, 1], [1, 2, 2], [1, 3]], k));
  add('ketone', 'Propanone (acetone)', (k) => mol([['CH₃', -150, 30], ['C', 0, 30], ['O', 0, -90], ['CH₃', 150, 30]], [[0, 1], [1, 2, 2], [1, 3]], k));
  add('benzal', 'Benzaldehyde', (k) => ring('CHO', k));
});

export const AMINES = compose([], (add) => {
  add('aniline', 'Aniline', (k) => ring('NH₂', k));
  add('methylamine', 'Methylamine CH₃NH₂', (k) => mol([['CH₃', -90, 0], ['NH₂', 90, 0]], [[0, 1]], k));
  add('types', '1°, 2°, 3° amines', (k) => [...mol([['R', -320, 0], ['NH₂', -200, 0]], [[0, 1]], k), ...mol([['R', -110, 0], ['NH', -10, 0], ['R', 80, 0]], [[0, 1], [1, 2]], k), ...mol([['R', 150, 0], ['N', 230, 0], ['R', 310, 0], ['R', 230, -90]], [[0, 1], [1, 2], [1, 3]], k)]);
});

export const BIO = compose([], (add) => {
  add('glucose', 'Glucose ring (pyranose)', (k) => {
    const p = hexPts(0, 0, 110);
    return [...mol(p.map((q, i): Atom => [i === 1 ? 'O' : '', q[0], q[1]]), [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 0]], k), ...([[2, 'OH', 1], [3, 'OH', 1], [4, 'OH', 1], [0, 'CH₂OH', -1]] as [number, string, number][]).flatMap(([i, g, d]) => { const [x, y] = p[i]; return [line(x, y, x, y + d * 56, { size: 3 }, k), text(g, x, y + d * 80, C.red, 24)]; })];
  });
  add('amino', 'Amino acid (general)', (k) => mol([['H₂N', -170, 0], ['C', 0, 0], ['COOH', 170, 0], ['R', 0, -110], ['H', 0, 110]], [[0, 1], [1, 2], [1, 3], [1, 4]], k));
  add('peptide', 'Peptide bond –CO–NH–', (k) => mol([['C', -60, 0], ['O', -60, -110], ['N', 60, 0], ['H', 60, 110], ['', -170, 60], ['', 170, -60]], [[0, 1, 2], [0, 2], [2, 3], [0, 4], [2, 5]], k));
});
