import type { El, PathEl } from '../types';
import { C, arcPts, block, circle, dot, ellipse, line, makeAdder, poly, rect, spring, support, text, vec, type Comp, type O, type P } from './kit';

// A few basic pieces for every Physics chapter (Class 11 and 12): only what a teacher needs to build the usual
// diagrams of that chapter by hand. Each piece is plain lines, shapes and text (see kit.ts), so it can be moved,
// stretched, recoloured or ungrouped once placed. Labels are normal text: double-tap to change them.

const BASIC = 'Basic pieces';

// ---------------------------------------------------------------- small drawing helpers used by many chapters

/** A sine curve from x0 to x1 around height y. */
const sine = (x0: number, x1: number, y: number, amp: number, cycles: number, o: O, ink: string): PathEl => {
  const pts: P[] = [];
  const n = Math.max(24, Math.round(cycles * 32));
  for (let i = 0; i <= n; i++) pts.push([x0 + ((x1 - x0) * i) / n, y - Math.sin((i / n) * cycles * Math.PI * 2) * amp]);
  return poly(pts, o, ink, false);
};
/** Two axes from the origin with their names (y up, x right). */
const axes = (xn: string, yn: string, ink: string, w = 260, h = 200): El[] => [
  line(-10, 0, w, 0, { size: 4, arrow: 1 }, ink),
  line(0, 10, 0, -h, { size: 4, arrow: 1 }, ink),
  text(xn, w + 22, 18, ink, 30),
  text(yn, -26, -h - 4, ink, 30),
  text('O', -20, 20, ink, 26),
];
/** A charge: a coloured ball with + or −. */
const charge = (cx: number, cy: number, plus: boolean, r = 26): El[] => [circle(cx, cy, r, { fill: plus ? C.red : C.blue, color: plus ? C.red : C.blue, size: 2 }, '#fff'), text(plus ? '+' : '−', cx, cy - 2, '#ffffff', r * 1.5)];
/** A dashed line. */
const dash = (x1: number, y1: number, x2: number, y2: number, ink: string, size = 3): PathEl => line(x1, y1, x2, y2, { size, dash: true }, ink);
/** A round meter (A, V, G) with its two leads. */
const meter = (letter: string, ink: string): El[] => [line(-90, 0, -34, 0, { size: 4 }, ink), circle(0, 0, 34, { size: 4 }, ink), text(letter, 0, 0, ink, 34), line(34, 0, 90, 0, { size: 4 }, ink)];
/** A cell: long thin plate (+) and short thick plate (−) with leads. */
const cellAt = (x: number, ink: string): El[] => [line(x - 8, -40, x - 8, 40, { size: 4 }, ink), line(x + 8, -20, x + 8, 20, { size: 9 }, ink)];
/** A resistor zigzag from -w/2 to w/2 with leads. */
const zigzag = (w: number, ink: string): PathEl => {
  const pts: P[] = [[-w / 2 - 40, 0], [-w / 2, 0]];
  for (let i = 0; i < 6; i++) pts.push([-w / 2 + (w * (i + 0.5)) / 6, i % 2 ? 16 : -16]);
  pts.push([w / 2, 0], [w / 2 + 40, 0]);
  return poly(pts, { size: 4 }, ink, false);
};
/** Coils (an inductor) from -w/2 to w/2 with leads. */
const coils = (w: number, n: number, ink: string): PathEl => {
  const pts: P[] = [[-w / 2 - 40, 0]];
  const r = w / n / 2;
  for (let i = 0; i < n; i++) pts.push(...arcPts(-w / 2 + r + i * 2 * r, 0, r, Math.PI, 2 * Math.PI, 10));
  pts.push([w / 2 + 40, 0]);
  return poly(pts, { size: 4 }, ink, false);
};
/** A field arrow into the page (×) or out of it (•), as a small grid. */
const fieldGrid = (into: boolean, ink: string): El[] => {
  const out: El[] = [];
  for (let i = -2; i <= 2; i++)
    for (let j = -1; j <= 1; j++) {
      const x = i * 60, y = j * 60;
      if (into) out.push(line(x - 10, y - 10, x + 10, y + 10, { color: C.teal, size: 3 }, ink), line(x - 10, y + 10, x + 10, y - 10, { color: C.teal, size: 3 }, ink));
      else out.push(circle(x, y, 11, { color: C.teal, size: 3 }, ink), dot(x, y, 3.5, C.teal, ink));
    }
  out.push(text('B', 170, -70, C.teal, 34));
  return out;
};
/** A bar magnet: N half red, S half blue. */
const magnet = (ink: string, w = 240, h = 60): El[] => [
  rect(-w / 2, -h / 2, w / 2, h, { fill: C.red, size: 3 }, ink),
  rect(0, -h / 2, w / 2, h, { fill: C.blue, size: 3 }, ink),
  text('N', -w / 4, 0, '#ffffff', 34),
  text('S', w / 4, 0, '#ffffff', 34),
];
/** A thin lens (convex: bulging, concave: hollow), height h. */
const lens = (convex: boolean, ink: string, h = 260): El[] => {
  const t = 26;
  const side = (s: number): P[] => Array.from({ length: 21 }, (_, i): P => { const y = -h / 2 + (h * i) / 20; const bulge = (1 - (2 * y / h) ** 2) * t; return [s * (convex ? bulge : 8 + t - bulge), y]; });
  return [poly([...side(-1), ...side(1).reverse()], { fill: C.grey, size: 3 }, ink)];
};
/** A spherical mirror (concave facing right / convex) with hatching on its back. */
const curvedMirror = (concave: boolean, ink: string, h = 260): El[] => {
  const R = 300, a = Math.asin(h / 2 / R);
  const cx = concave ? R : -R;
  const pts = arcPts(cx, 0, R, concave ? Math.PI - a : -a, concave ? Math.PI + a : a, 24);
  const out: El[] = [poly(pts, { size: 6 }, ink, false)];
  for (let i = 1; i < pts.length; i += 3) out.push(line(pts[i][0], pts[i][1], pts[i][0] - 16, pts[i][1] + 14, { size: 2.5 }, ink));
  return out;
};

type Chap = { cats: string[]; comps: Comp[]; quick: string[] };
/** One chapter's pieces: all in one group, every piece also on the dock. */
const chapter = (fill: (add: (id: string, name: string, make: Comp['make']) => void) => void): Chap => {
  const { comps, add } = makeAdder();
  fill((id, name, make) => add(BASIC, id, name, make));
  return { cats: [BASIC], comps, quick: comps.map((c) => c.id) };
};

// ================================================================ Class 11

export const UNITS = chapter((add) => {
  add('ruler', 'Ruler (scale)', (k) => {
    const out: El[] = [rect(-210, -26, 420, 52, { fill: C.block2, size: 3 }, k)];
    for (let i = 0; i <= 40; i++) out.push(line(-200 + i * 10, -26, -200 + i * 10, -26 + (i % 10 ? (i % 5 ? 10 : 16) : 24), { size: 2 }, k));
    for (let i = 0; i <= 4; i++) out.push(text(String(i), -200 + i * 100, 12, C.onBlock, 18));
    return out;
  });
  add('vernier', 'Vernier calliper', (k) => [
    rect(-240, -40, 480, 34, { fill: C.grey, size: 3 }, k),
    ...Array.from({ length: 24 }, (_, i) => line(-230 + i * 20, -6, -230 + i * 20, i % 5 ? -16 : -24, { size: 2 }, k)),
    rect(-240, -40, 26, 140, { fill: C.grey, size: 3 }, k),
    rect(-80, -6, 150, 30, { fill: C.block2, size: 3 }, k),
    ...Array.from({ length: 11 }, (_, i) => line(-74 + i * 13.5, -6, -74 + i * 13.5, 6, { size: 2 }, k)),
    rect(-80, -6, 24, 106, { fill: C.block2, size: 3 }, k),
    text('main scale', 120, -62, k, 22),
    text('vernier', 0, 46, k, 22),
  ]);
  add('screw', 'Screw gauge', (k) => [
    poly([[-150, 80], [-150, -40], [-150, -70], [40, -70], [40, -30]], { size: 10 }, k, false),
    rect(-140, -10, 50, 20, { fill: C.grey, size: 3 }, k),
    rect(-60, -10, 110, 20, { fill: C.grey, size: 3 }, k),
    rect(40, -30, 110, 60, { fill: C.grey, size: 3 }, k),
    line(40, 0, 150, 0, { size: 2 }, k),
    rect(150, -40, 90, 80, { fill: C.block2, size: 3 }, k),
    ...Array.from({ length: 6 }, (_, i) => line(150, -30 + i * 12, 162, -30 + i * 12, { size: 2 }, k)),
    rect(240, -18, 40, 36, { fill: C.block2, size: 3 }, k),
  ]);
  add('watch', 'Stopwatch', (k) => [
    circle(0, 0, 90, { fill: C.pulley, size: 5 }, k),
    rect(-12, -116, 24, 22, { size: 4 }, k),
    ...Array.from({ length: 12 }, (_, i) => { const a = (i / 12) * Math.PI * 2; return line(Math.cos(a) * 74, Math.sin(a) * 74, Math.cos(a) * 86, Math.sin(a) * 86, { size: 3 }, k); }),
    line(0, 0, 40, -50, { color: C.red, size: 4 }, k),
    dot(0, 0, 6, k, k),
  ]);
});

export const STRAIGHT = chapter((add) => {
  add('xt', 'Axes x – t', (k) => axes('t', 'x', k));
  add('vt', 'Axes v – t', (k) => axes('t', 'v', k));
  add('xline', 'Number line (x-axis)', (k) => [line(-260, 0, 260, 0, { size: 4, arrow: 2 }, k), ...[-2, -1, 0, 1, 2].flatMap((i) => [line(i * 100, -10, i * 100, 10, { size: 3 }, k), text(String(i), i * 100, 32, k, 24)]), text('x', 280, -20, k, 30)]);
  add('car', 'Car', (k) => [
    poly([[-110, 20], [-110, -20], [-60, -24], [-30, -60], [50, -60], [80, -24], [110, -20], [110, 20]], { fill: C.red, size: 3 }, k),
    rect(-20, -52, 40, 26, { fill: C.pulley, size: 2 }, k),
    circle(-60, 24, 22, { fill: C.pulley, size: 4 }, k),
    circle(60, 24, 22, { fill: C.pulley, size: 4 }, k),
  ]);
  add('ball', 'Ball', (k) => [circle(0, 0, 30, { fill: C.blue, size: 3 }, k)]);
  add('v', 'Velocity v', (k) => vec(-90, 0, 90, 0, C.teal, 'v', 0, -34, k));
  add('a', 'Acceleration a', (k) => vec(-90, 0, 90, 0, C.pink, 'a', 0, -34, k));
});

export const PLANE = chapter((add) => {
  add('xy', 'Axes x – y', (k) => axes('x', 'y', k));
  add('vec', 'Vector', (k) => vec(-100, 60, 100, -60, C.red, 'A', -20, -30, k));
  add('comp', 'Vector with components', (k) => [
    ...vec(0, 0, 200, -140, C.red, 'A', -20, -40, k),
    ...vec(0, 0, 200, 0, C.blue, 'Aₓ', 0, 30, k, true),
    ...vec(200, 0, 200, -140, C.green, 'Ay', 40, 0, k, true),
    text('θ', 56, -18, k, 26),
  ]);
  add('proj', 'Projectile path', (k) => {
    const pts: P[] = Array.from({ length: 31 }, (_, i): P => { const x = -240 + i * 16; const t = (x + 240) / 480; return [x, -4 * 220 * t * (1 - t)]; });
    return [...support(-280, 0, 280, 0, 1, k), poly(pts, { size: 3, dash: true }, k, false), circle(-240, -18, 16, { fill: C.blue, size: 2 }, k), ...vec(-240, -18, -160, -120, C.teal, 'u', -26, -10, k), text('θ', -196, -30, k, 26)];
  });
  add('circ', 'Circular path', (k) => [circle(0, 0, 150, { size: 3, dash: true }, k), dot(0, 0, 6, k, k), line(0, 0, 150, 0, { size: 3 }, k), text('r', 75, -22, k, 28), circle(150, 0, 18, { fill: C.blue, size: 2 }, k), ...vec(150, 0, 150, -110, C.teal, 'v', 30, 0, k)]);
  add('river', 'River (two banks)', (k) => [...support(-260, -120, 260, -120, -1, k), ...support(-260, 120, 260, 120, 1, k), ...vec(-60, 0, 60, 0, C.blue, 'vᵣ', 0, -30, k)]);
});

export const WORK = chapter((add) => {
  add('blk', 'Block on ground', (k) => [...support(-220, 45, 220, 45, 1, k), ...block(0, 0, 140, 90, 'm', C.block1, k)]);
  add('fang', 'Force at an angle', (k) => [...vec(0, 0, 170, -100, C.red, 'F', -10, -36, k), dash(0, 0, 200, 0, k), text('θ', 60, -18, k, 26)]);
  add('spring', 'Spring', (k) => [spring(-120, 0, 120, 0, 8, 22, {}, k)]);
  add('track', 'Curved track (height h)', (k) => {
    const pts: P[] = Array.from({ length: 41 }, (_, i): P => { const x = -260 + i * 13; return [x, -160 * Math.exp(-(((x + 120) / 90) ** 2)) - 60 * Math.exp(-(((x - 140) / 70) ** 2))]; });
    return [poly(pts, { size: 5, surf: true }, k, false), circle(-120, -184, 22, { fill: C.blue, size: 2 }, k), ...vec(-180, 0, -180, -160, k, 'h', -26, 0, k)];
  });
  add('vcirc', 'Vertical circle (string + ball)', (k) => [circle(0, 0, 150, { size: 3, dash: true }, k), dot(0, 0, 7, k, k), line(0, 0, 0, 150, { color: C.orange, size: 4 }, k), circle(0, 150, 20, { fill: C.blue, size: 2 }, k), ...vec(20, 150, 120, 150, C.teal, 'u', 0, 28, k)]);
});

export const ROTATION = chapter((add) => {
  add('rod', 'Rod with pivot', (k) => [rect(-200, -10, 400, 20, { fill: C.grey, size: 3 }, k), dot(0, 0, 8, C.red, k)]);
  add('ring', 'Ring', (k) => [circle(0, 0, 110, { size: 8 }, k), dot(0, 0, 5, k, k)]);
  add('disc', 'Disc', (k) => [circle(0, 0, 110, { fill: C.grey, size: 4 }, k), dot(0, 0, 6, k, k), text('R', 50, -18, k, 26), line(0, 0, 110, 0, { size: 2.5 }, k)]);
  add('wheel', 'Wheel rolling on ground', (k) => [...support(-240, 100, 240, 100, 1, k), circle(0, 0, 100, { fill: C.grey, size: 4 }, k), dot(0, 0, 6, k, k), ...vec(0, 0, 130, 0, C.teal, 'v', 0, -28, k), poly(arcPts(0, 0, 60, -2.4, -0.9, 12), { color: C.pink, size: 4, arrow: 1 }, k, false), text('ω', -60, -60, C.pink, 30)]);
  add('axis', 'Axis of rotation', (k) => [dash(0, -180, 0, 180, k, 4), poly(arcPts(0, -130, 40, 0.3, 2.8, 12).map(([x, y]): P => [x, (y + 130) * 0.35 - 130]), { color: C.pink, size: 4, arrow: 1 }, k, false), text('ω', 56, -130, C.pink, 30)]);
  add('torque', 'Force on a rod (torque)', (k) => [rect(-200, -10, 400, 20, { fill: C.grey, size: 3 }, k), dot(-200, 0, 8, C.red, k), ...vec(160, 0, 160, -120, C.red, 'F', 30, 0, k), text('r', 0, 34, k, 28)]);
});

export const GRAVITY = chapter((add) => {
  add('earth', 'Earth (planet)', (k) => [circle(0, 0, 110, { fill: C.blue, size: 3 }, k), text('M', 0, 0, '#ffffff', 40)]);
  add('orbit', 'Satellite in orbit', (k) => [circle(0, 0, 70, { fill: C.blue, size: 3 }, k), circle(0, 0, 190, { size: 3, dash: true }, k), line(0, 0, 134, -134, { size: 2.5 }, k), text('r', 60, -80, k, 28), rect(122, -146, 24, 24, { fill: C.grey, size: 3 }, k), ...vec(146, -122, 220, -50, C.teal, 'v', 26, -10, k)]);
  add('two', 'Two masses at distance r', (k) => [circle(-160, 0, 40, { fill: C.block1, size: 3 }, k), text('m₁', -160, 0, C.onBlock, 30), circle(160, 0, 30, { fill: C.block2, size: 3 }, k), text('m₂', 160, 0, C.onBlock, 26), line(-120, 70, 130, 70, { size: 3, arrow: 2 }, k), text('r', 0, 96, k, 28)]);
  add('ellipse', 'Elliptical orbit with the Sun', (k) => [ellipse(0, 0, 240, 150, { size: 3, dash: true }, k), circle(-120, 0, 34, { fill: C.orange, size: 2 }, k), circle(240, 0, 16, { fill: C.blue, size: 2 }, k)]);
});

export const SOLIDS = chapter((add) => {
  add('wire', 'Wire with a load', (k) => [...support(-80, -200, 80, -200, -1, k), line(0, -200, 0, 40, { size: 3 }, k), ...block(0, 85, 100, 90, 'M', C.block2, k), text('L', 26, -80, k, 28)]);
  add('ss', 'Stress – strain axes', (k) => [...axes('strain', 'stress', k), poly([[0, 0], [110, -120], [160, -150], [220, -160], [250, -140]], { color: C.red, size: 4 }, k, false)]);
  add('rodF', 'Rod pulled at both ends', (k) => [rect(-160, -20, 320, 40, { fill: C.grey, size: 3 }, k), ...vec(-160, 0, -260, 0, C.red, 'F', 0, -30, k), ...vec(160, 0, 260, 0, C.red, 'F', 0, -30, k)]);
  add('shear', 'Shear on a cube', (k) => [...support(-160, 80, 160, 80, 1, k), poly([[-80, 80], [80, 80], [120, -80], [-40, -80]], { fill: C.block1, size: 3 }, k), dash(-80, 80, -80, -80, k), ...vec(-20, -100, 120, -100, C.red, 'F', 0, -28, k)]);
});

export const FLUIDS = chapter((add) => {
  add('beaker', 'Beaker with liquid', (k) => [poly([[-90, -130], [-90, 110], [90, 110], [90, -130]], { size: 5 }, k, false), rect(-88, -40, 176, 148, { fill: C.blue, color: C.blue, size: 1 }, k)]);
  add('utube', 'U-tube', (k) => [poly([[-90, -150], [-90, 80], ...arcPts(0, 80, 90, Math.PI, 0, 16), [90, -150]], { size: 5 }, k, false), poly([[-60, -150], [-60, 80], ...arcPts(0, 80, 60, Math.PI, 0, 16), [60, -150]], { size: 5 }, k, false), dash(-90, -30, -60, -30, C.blue, 4), dash(60, -80, 90, -80, C.blue, 4)]);
  add('pipe', 'Pipe (narrowing)', (k) => [poly([[-260, -70], [-60, -70], [60, -30], [260, -30]], { size: 5 }, k, false), poly([[-260, 70], [-60, 70], [60, 30], [260, 30]], { size: 5 }, k, false), ...vec(-200, 0, -120, 0, C.blue, 'v₁', 0, -26, k), ...vec(140, 0, 240, 0, C.blue, 'v₂', 0, -22, k), text('A₁', -160, 100, k, 26), text('A₂', 160, 60, k, 26)]);
  add('float', 'Block floating', (k) => [poly([[-150, -110], [-150, 110], [150, 110], [150, -110]], { size: 5 }, k, false), rect(-148, -30, 296, 138, { fill: C.blue, color: C.blue, size: 1 }, k), ...block(0, -40, 100, 70, 'm', C.block2, k)]);
  add('cap', 'Capillary tube in liquid', (k) => [poly([[-150, -40], [-150, 110], [150, 110], [150, -40]], { size: 5 }, k, false), rect(-148, 0, 296, 108, { fill: C.blue, color: C.blue, size: 1 }, k), rect(-14, -150, 28, 210, { size: 3 }, k), rect(-12, -90, 24, 90, { fill: C.blue, color: C.blue, size: 1 }, k), text('h', 40, -50, k, 28)]);
});

export const THERMAL = chapter((add) => {
  add('thermo', 'Thermometer', (k) => [rect(-14, -170, 28, 230, { size: 4 }, k), circle(0, 80, 26, { fill: C.red, size: 4 }, k), rect(-6, -60, 12, 130, { fill: C.red, color: C.red, size: 1 }, k), ...Array.from({ length: 8 }, (_, i) => line(14, -150 + i * 22, 28, -150 + i * 22, { size: 2 }, k))]);
  add('rodheat', 'Rod: hot end to cold end', (k) => [rect(-180, -20, 360, 40, { fill: C.grey, size: 3 }, k), rect(-220, -40, 40, 80, { fill: C.red, size: 3 }, k), rect(180, -40, 40, 80, { fill: C.blue, size: 3 }, k), text('T₁', -200, -64, C.red, 28), text('T₂', 200, -64, C.blue, 28), ...vec(-80, -60, 80, -60, C.orange, 'Q', 0, -26, k)]);
  add('flame', 'Burner flame', (k) => [rect(-20, 20, 40, 90, { fill: C.grey, size: 3 }, k), poly([[0, -100], [30, -30], [24, 10], [0, 20], [-24, 10], [-30, -30]], { fill: C.orange, color: C.red, size: 3 }, k)]);
  add('calor', 'Calorimeter', (k) => [poly([[-100, -110], [-100, 110], [100, 110], [100, -110]], { size: 5 }, k, false), rect(-98, -40, 196, 148, { fill: C.blue, color: C.blue, size: 1 }, k), line(40, -150, 40, 70, { size: 4 }, k), line(10, 70, 70, 70, { size: 4 }, k), rect(-120, -110, 240, 14, { fill: C.grey, size: 3 }, k)]);
  add('q', 'Heat Q (arrow)', (k) => vec(-90, 0, 90, 0, C.orange, 'Q', 0, -30, k));
});

export const THERMO = chapter((add) => {
  add('piston', 'Gas in a cylinder with piston', (k) => [poly([[-120, -150], [-120, 120], [120, 120], [120, -150]], { size: 5 }, k, false), rect(-118, -60, 236, 22, { fill: C.grey, size: 3 }, k), line(0, -60, 0, -170, { size: 6 }, k), ...[[-60, 0], [30, 30], [70, -10], [-20, 70], [60, 80], [-80, 60]].map(([x, y]) => dot(x, y, 6, C.blue, k))]);
  add('pv', 'Axes P – V', (k) => axes('V', 'P', k));
  add('pvcurve', 'P – V curve', (k) => [...axes('V', 'P', k), poly(Array.from({ length: 20 }, (_, i): P => { const v = 40 + i * 11; return [v, -6000 / v]; }), { color: C.red, size: 4, arrow: 1 }, k, false)]);
  add('engine', 'Heat engine (reservoirs)', (k) => [rect(-100, -200, 200, 60, { fill: C.red, size: 3 }, k), text('T₁ (hot)', 0, -170, '#ffffff', 26), circle(0, 0, 50, { size: 4 }, k), text('E', 0, 0, k, 34), rect(-100, 140, 200, 60, { fill: C.blue, size: 3 }, k), text('T₂ (cold)', 0, 170, '#ffffff', 26), ...vec(0, -140, 0, -50, C.orange, 'Q₁', 34, 0, k), ...vec(0, 50, 0, 140, C.orange, 'Q₂', 34, 0, k), ...vec(50, 0, 160, 0, C.green, 'W', 0, -26, k)]);
});

export const KINETIC = chapter((add) => {
  add('gasbox', 'Box of gas molecules', (k) => {
    const out: El[] = [rect(-150, -110, 300, 220, { size: 5 }, k)];
    const at: P[] = [[-100, -60], [-20, -80], [80, -50], [110, 40], [20, 10], [-70, 50], [-110, 10], [60, 80], [-30, 80]];
    at.forEach(([x, y], i) => { out.push(dot(x, y, 7, C.blue, k)); const a = i * 1.7; out.push(line(x, y, x + Math.cos(a) * 34, y + Math.sin(a) * 34, { color: C.teal, size: 2.5, arrow: 1 }, k)); });
    return out;
  });
  add('mol', 'Molecule with velocity', (k) => [dot(0, 0, 12, C.blue, k), ...vec(16, 0, 120, 0, C.teal, 'v', 0, -26, k)]);
  add('wall', 'Wall (collision)', (k) => support(0, -150, 0, 150, 1, k));
});

export const SHM = chapter((add) => {
  add('pend', 'Simple pendulum', (k) => [...support(-80, -200, 80, -200, -1, k), dash(0, -200, 0, 60, k), line(0, -200, 100, 40, { color: C.orange, size: 4 }, k), circle(100, 40, 24, { fill: C.blue, size: 3 }, k), text('θ', 22, -130, k, 26), text('L', 70, -90, k, 28)]);
  add('sblock', 'Spring and block', (k) => [...support(-250, -60, -250, 90, -1, k), ...support(-250, 45, 260, 45, 1, k).slice(0, 1), spring(-250, 0, -80, 0, 7, 20, {}, k), ...block(0, 0, 160, 90, 'm', C.block1, k), text('k', -165, -40, k, 32)]);
  add('hang', 'Hanging spring with mass', (k) => [...support(-80, -170, 80, -170, -1, k), spring(0, -170, 0, 0, 8, 20, {}, k), ...block(0, 50, 130, 100, 'm', C.block1, k)]);
  add('xt', 'Displacement – time (sine)', (k) => [...axes('t', 'x', k, 300, 120), line(0, 0, 0, 110, { size: 4 }, k), sine(0, 280, 0, 80, 1.5, { color: C.red, size: 4 }, k)]);
});

export const WAVES = chapter((add) => {
  add('wave', 'Wave (sine)', (k) => [dash(-240, 0, 240, 0, k), sine(-240, 240, 0, 70, 2, { color: C.blue, size: 4 }, k), line(-120, -70, -120, 0, { size: 2.5, arrow: 2 }, k), text('A', -100, -36, k, 24), line(-240, -100, 0, -100, { size: 2.5, arrow: 2 }, k), text('λ', -120, -124, k, 28)]);
  add('standing', 'Standing wave on a string', (k) => [...support(-260, -100, -260, 100, -1, k), ...support(260, -100, 260, 100, 1, k), sine(-260, 260, 0, 60, 1.5, { color: C.blue, size: 4 }, k), poly(Array.from({ length: 49 }, (_, i): P => [-260 + i * (520 / 48), Math.sin((i / 48) * 1.5 * Math.PI * 2) * 60]), { color: C.blue, size: 3, dash: true }, k, false)]);
  add('openpipe', 'Open pipe', (k) => [line(-240, -50, 240, -50, { size: 5 }, k), line(-240, 50, 240, 50, { size: 5 }, k)]);
  add('closedpipe', 'Closed pipe', (k) => [poly([[240, -50], [-240, -50], [-240, 50], [240, 50]], { size: 5 }, k, false)]);
  add('fork', 'Tuning fork', (k) => [poly([[-30, -160], [-30, 0], ...arcPts(0, 0, 30, Math.PI, 0, 10), [30, -160]], { size: 8 }, k, false), line(0, 30, 0, 140, { size: 10 }, k)]);
});

// ================================================================ Class 12

export const CHARGES = chapter((add) => {
  add('qp', 'Positive charge +q', () => charge(0, 0, true));
  add('qn', 'Negative charge −q', () => charge(0, 0, false));
  add('fline', 'Field line', (k) => [line(-160, 0, 160, 0, { color: C.orange, size: 4 }, k), line(0, 0, 20, 0, { color: C.orange, size: 4, arrow: 1 }, k), text('E', 0, -30, C.orange, 30)]);
  add('dipole', 'Dipole (+q, −q)', (k) => [...charge(-120, 0, true), ...charge(120, 0, false), line(-90, 50, 90, 50, { size: 3, arrow: 2 }, k), text('2a', 0, 76, k, 28)]);
  add('sheet', 'Charged sheet', (k) => [rect(-12, -160, 24, 320, { fill: C.grey, size: 3 }, k), ...[-120, -60, 0, 60, 120].map((y) => text('+', 0, y, C.red, 30))]);
  add('gauss', 'Gaussian surface', (k) => [circle(0, 0, 140, { size: 3, dash: true }, k), ...charge(0, 0, true), text('r', 70, -20, k, 28), line(0, 0, 140, 0, { size: 2.5 }, k)]);
});

export const CAPACITANCE = chapter((add) => {
  add('ppc', 'Parallel plate capacitor', (k) => [rect(-90, -140, 16, 280, { fill: C.red, size: 2 }, k), rect(74, -140, 16, 280, { fill: C.blue, size: 2 }, k), ...[-100, -30, 40, 110].map((y) => text('+', -110, y, C.red, 28)), ...[-100, -30, 40, 110].map((y) => text('−', 110, y, C.blue, 28)), ...[-80, 0, 80].flatMap((y) => [line(-60, y, 60, y, { color: C.orange, size: 3, arrow: 1 }, k)]), text('d', 0, 168, k, 28)]);
  add('cap', 'Capacitor (symbol)', (k) => [line(-90, 0, -12, 0, { size: 4 }, k), line(-12, -40, -12, 40, { size: 6 }, k), line(12, -40, 12, 40, { size: 6 }, k), line(12, 0, 90, 0, { size: 4 }, k), text('C', 0, -64, k, 30)]);
  add('cell', 'Cell', (k) => [line(-90, 0, -8, 0, { size: 4 }, k), ...cellAt(0, k), line(8, 0, 90, 0, { size: 4 }, k)]);
  add('equi', 'Equipotential surfaces', (k) => [...charge(0, 0, true), ...[70, 120, 170].map((r) => circle(0, 0, r, { size: 3, dash: true }, k))]);
  add('slab', 'Plates with dielectric slab', (k) => [rect(-90, -140, 16, 280, { fill: C.red, size: 2 }, k), rect(74, -140, 16, 280, { fill: C.blue, size: 2 }, k), rect(-40, -120, 80, 240, { fill: C.block3, size: 2 }, k), text('K', 0, 0, C.onBlock, 34)]);
});

export const CURRENT = chapter((add) => {
  add('cell', 'Cell', (k) => [line(-90, 0, -8, 0, { size: 4 }, k), ...cellAt(0, k), line(8, 0, 90, 0, { size: 4 }, k), text('E', 0, -62, k, 28)]);
  add('battery', 'Battery', (k) => [line(-100, 0, -38, 0, { size: 4 }, k), ...cellAt(-30, k), ...cellAt(0, k), ...cellAt(30, k), line(38, 0, 100, 0, { size: 4 }, k)]);
  add('res', 'Resistor', (k) => [zigzag(120, k), text('R', 0, -42, k, 30)]);
  add('switch', 'Switch', (k) => [line(-100, 0, -40, 0, { size: 4 }, k), dot(-40, 0, 6, k, k), line(-40, 0, 40, -36, { size: 4 }, k), dot(40, 0, 6, k, k), line(40, 0, 100, 0, { size: 4 }, k)]);
  add('amm', 'Ammeter', (k) => meter('A', k));
  add('volt', 'Voltmeter', (k) => meter('V', k));
  add('galv', 'Galvanometer', (k) => meter('G', k));
  add('bulb', 'Bulb', (k) => [line(-90, 0, -34, 0, { size: 4 }, k), circle(0, 0, 34, { size: 4 }, k), line(-24, -24, 24, 24, { size: 3 }, k), line(-24, 24, 24, -24, { size: 3 }, k), line(34, 0, 90, 0, { size: 4 }, k)]);
  add('rheo', 'Variable resistor (rheostat)', (k) => [zigzag(120, k), line(-60, 40, 70, -40, { size: 3, arrow: 1 }, k)]);
});

export const MAG_CURRENT = chapter((add) => {
  add('wireI', 'Straight wire with current', (k) => [line(0, 160, 0, -160, { size: 5 }, k), line(0, 40, 0, -20, { size: 5, arrow: 1 }, k), text('I', 24, 10, k, 30), ellipse(0, -40, 80, 22, { color: C.teal, size: 3, dash: true }, k)]);
  add('loop', 'Circular loop with current', (k) => [circle(0, 0, 120, { size: 5 }, k), poly(arcPts(0, 0, 120, -0.4, 0.3, 6), { size: 5, arrow: 1 }, k, false), text('I', 150, 0, k, 30), dot(0, 0, 5, k, k)]);
  add('sol', 'Solenoid', (k) => [...Array.from({ length: 8 }, (_, i) => ellipse(-140 + i * 40, 0, 16, 70, { size: 3 }, k)), line(-200, 70, -140, 70, { size: 3 }, k), line(140, 70, 200, 70, { size: 3 }, k)]);
  add('bin', 'Field into the page (×)', (k) => fieldGrid(true, k));
  add('bout', 'Field out of the page (•)', (k) => fieldGrid(false, k));
  add('qv', 'Charge with velocity', (k) => [...charge(0, 0, true, 22), ...vec(26, 0, 130, 0, C.teal, 'v', 0, -26, k)]);
});

export const MAGNETISM = chapter((add) => {
  add('magnet', 'Bar magnet', (k) => magnet(k));
  add('lines', 'Bar magnet with field lines', (k) => [...magnet(k), ...[60, 100].flatMap((h) => [poly(arcPts(0, 0, 150, Math.PI + 0.25, 2 * Math.PI - 0.25, 20).map(([x, y]): P => [x, y * (h / 150)]), { color: C.orange, size: 3 }, k, false), poly(arcPts(0, 0, 150, 0.25, Math.PI - 0.25, 20).map(([x, y]): P => [x, y * (h / 150)]), { color: C.orange, size: 3 }, k, false)])]);
  add('compass', 'Compass needle', (k) => [circle(0, 0, 70, { size: 4 }, k), poly([[0, -56], [12, 0], [-12, 0]], { fill: C.red, color: C.red, size: 2 }, k), poly([[0, 56], [12, 0], [-12, 0]], { fill: C.blue, color: C.blue, size: 2 }, k), dot(0, 0, 4, k, k)]);
});

export const EMI = chapter((add) => {
  add('coil', 'Coil (loop of wire)', (k) => [...Array.from({ length: 5 }, (_, i) => ellipse(-80 + i * 40, 0, 18, 80, { size: 3 }, k)), line(-98, 80, -98, 140, { size: 3 }, k), line(98, 80, 98, 140, { size: 3 }, k)]);
  add('magnet', 'Bar magnet', (k) => magnet(k));
  add('galv', 'Galvanometer', (k) => meter('G', k));
  add('rails', 'Rod sliding on rails', (k) => [line(-240, -100, 240, -100, { size: 5 }, k), line(-240, 100, 240, 100, { size: 5 }, k), line(-240, -100, -240, 100, { size: 3 }, k), line(60, -120, 60, 120, { size: 8, color: C.orange }, k), ...vec(70, 0, 170, 0, C.teal, 'v', 0, -26, k), text('l', 36, 60, k, 28), text('R', -270, 0, k, 28)]);
  add('bin', 'Field into the page (×)', (k) => fieldGrid(true, k));
});

export const AC = chapter((add) => {
  add('src', 'AC source', (k) => [line(-90, 0, -40, 0, { size: 4 }, k), circle(0, 0, 40, { size: 4 }, k), sine(-24, 24, 0, 12, 1, { size: 3 }, k), line(40, 0, 90, 0, { size: 4 }, k)]);
  add('res', 'Resistor', (k) => [zigzag(120, k), text('R', 0, -42, k, 30)]);
  add('ind', 'Inductor', (k) => [coils(140, 5, k), text('L', 0, -48, k, 30)]);
  add('cap', 'Capacitor', (k) => [line(-90, 0, -12, 0, { size: 4 }, k), line(-12, -40, -12, 40, { size: 6 }, k), line(12, -40, 12, 40, { size: 6 }, k), line(12, 0, 90, 0, { size: 4 }, k), text('C', 0, -64, k, 30)]);
  add('wave', 'Sine wave (V or I)', (k) => [...axes('t', 'V', k, 320, 120), sine(0, 300, 0, 80, 1.5, { color: C.red, size: 4 }, k)]);
  add('trans', 'Transformer', (k) => [rect(-40, -120, 80, 240, { size: 6 }, k), ...[-1, 1].map((s) => poly(Array.from({ length: 6 }, (_, i): P[] => [[s * 40, -90 + i * 36], [s * 64, -78 + i * 36]]).flat(), { color: C.orange, size: 4 }, k, false)), text('Np', -100, 0, k, 26), text('Ns', 100, 0, k, 26)]);
});

export const EMWAVES = chapter((add) => {
  add('em', 'EM wave (E and B)', (k) => [line(-260, 0, 260, 0, { size: 3, arrow: 1 }, k), sine(-240, 240, 0, 90, 2, { color: C.red, size: 4 }, k), poly(Array.from({ length: 65 }, (_, i): P => { const x = -240 + i * 7.5; const s = Math.sin((i / 64) * 4 * Math.PI) * 60; return [x + s * 0.6, s * 0.5]; }), { color: C.blue, size: 3 }, k, false), text('E', -270, -90, C.red, 30), text('B', -270, 60, C.blue, 30), text('c', 280, -20, k, 28)]);
  add('xyz', 'Axes x, y, z', (k) => [line(0, 0, 220, 0, { size: 4, arrow: 1 }, k), line(0, 0, 0, -200, { size: 4, arrow: 1 }, k), line(0, 0, -130, 110, { size: 4, arrow: 1 }, k), text('x', 240, 0, k, 28), text('y', 0, -222, k, 28), text('z', -150, 128, k, 28)]);
  add('spectrum', 'Spectrum strip', (k) => {
    const names = ['γ', 'X', 'UV', 'Vis', 'IR', 'Micro', 'Radio'];
    const cols = [C.purple, C.blue, C.teal, C.green, C.orange, C.red, C.grey];
    return names.flatMap((n, i) => [rect(-280 + i * 80, -30, 80, 60, { fill: cols[i], size: 2 }, k), text(n, -240 + i * 80, 0, '#ffffff', n.length > 3 ? 18 : 24)]);
  });
});

export const RAY = chapter((add) => {
  add('convex', 'Convex lens', (k) => lens(true, k));
  add('concave', 'Concave lens', (k) => lens(false, k));
  add('cmirror', 'Concave mirror', (k) => curvedMirror(true, k));
  add('vmirror', 'Convex mirror', (k) => curvedMirror(false, k));
  add('plane', 'Plane mirror', (k) => [line(0, -140, 0, 140, { size: 6 }, k), ...Array.from({ length: 10 }, (_, i) => line(0, -130 + i * 28, 16, -116 + i * 28, { size: 2.5 }, k))]);
  add('prism', 'Prism', (k) => [poly([[0, -150], [130, 90], [-130, 90]], { fill: C.grey, size: 4 }, k), text('A', 0, -110, k, 26)]);
  add('axis', 'Principal axis', (k) => [dash(-300, 0, 300, 0, k), ...[-200, -100, 100, 200].flatMap((x) => [line(x, -8, x, 8, { size: 3 }, k), text(Math.abs(x) === 100 ? 'F' : '2F', x, 30, k, 24)])]);
  add('object', 'Object (arrow)', (k) => [line(0, 0, 0, -120, { color: C.green, size: 5, arrow: 1 }, k)]);
  add('ray', 'Ray of light', (k) => [line(-160, 0, 160, 0, { color: C.orange, size: 4 }, k), line(-10, 0, 10, 0, { color: C.orange, size: 4, arrow: 1 }, k)]);
});

export const WAVE_OPTICS = chapter((add) => {
  add('ds', 'Double slit', (k) => [rect(-8, -200, 16, 150, { fill: C.grey, size: 2 }, k), rect(-8, -30, 16, 60, { fill: C.grey, size: 2 }, k), rect(-8, 50, 16, 150, { fill: C.grey, size: 2 }, k), text('S₁', 34, -40, k, 24), text('S₂', 34, 40, k, 24)]);
  add('ss', 'Single slit', (k) => [rect(-8, -200, 16, 170, { fill: C.grey, size: 2 }, k), rect(-8, 30, 16, 170, { fill: C.grey, size: 2 }, k), text('a', 30, 0, k, 26)]);
  add('screen', 'Screen', (k) => [rect(-6, -200, 12, 400, { fill: C.block1, size: 2 }, k)]);
  add('wf', 'Plane wavefronts', (k) => [...[-60, -20, 20, 60].map((x) => line(x, -140, x, 140, { color: C.blue, size: 3 }, k)), ...vec(80, 0, 160, 0, C.orange, '', 0, 0, k)]);
  add('src', 'Light source', (k) => [dot(0, 0, 12, C.orange, k), ...Array.from({ length: 8 }, (_, i) => { const a = (i / 8) * Math.PI * 2; return line(Math.cos(a) * 22, Math.sin(a) * 22, Math.cos(a) * 46, Math.sin(a) * 46, { color: C.orange, size: 3 }, k); })]);
  add('pol', 'Polaroid', (k) => [circle(0, 0, 90, { fill: C.grey, size: 4 }, k), ...[-50, -25, 0, 25, 50].map((x) => line(x, -Math.sqrt(90 * 90 - x * x) + 6, x, Math.sqrt(90 * 90 - x * x) - 6, { size: 2 }, k))]);
});

export const DUAL = chapter((add) => {
  add('photon', 'Photon (hν)', (k) => [poly(Array.from({ length: 41 }, (_, i): P => [-140 + i * 6, Math.sin(i / 2.2) * 14]), { color: C.orange, size: 4 }, k, false), line(100, 0, 150, 0, { color: C.orange, size: 4, arrow: 1 }, k), text('hν', 0, -40, C.orange, 30)]);
  add('metal', 'Metal surface', (k) => [rect(-180, 0, 360, 40, { fill: C.grey, size: 3 }, k)]);
  add('e', 'Electron (e⁻)', (k) => [circle(0, 0, 18, { fill: C.blue, size: 2 }, k), text('e⁻', 34, -20, C.blue, 26)]);
  add('tube', 'Photoelectric tube', (k) => [ellipse(0, 0, 220, 110, { size: 4 }, k), rect(-150, -60, 20, 120, { fill: C.grey, size: 3 }, k), rect(130, -60, 20, 120, { fill: C.grey, size: 3 }, k), text('C', -140, 90, k, 26), text('A', 140, 90, k, 26)]);
});

export const ATOMS = chapter((add) => {
  add('bohr', 'Bohr atom (orbits)', (k) => [dot(0, 0, 18, C.red, k), ...[60, 110, 160].map((r) => circle(0, 0, r, { size: 3, dash: true }, k)), dot(110, 0, 9, C.blue, k), text('n=1', 0, -76, k, 22), text('n=2', 0, -126, k, 22), text('n=3', 0, -176, k, 22)]);
  add('levels', 'Energy levels', (k) => [...[[160, 'n=1'], [40, 'n=2'], [-40, 'n=3'], [-90, 'n=4']].flatMap(([y, n]) => [line(-150, y as number, 150, y as number, { size: 4 }, k), text(n as string, 200, y as number, k, 24)]), line(-60, -40, -60, 160, { color: C.orange, size: 3, arrow: 1 }, k)]);
  add('e', 'Electron (e⁻)', (k) => [circle(0, 0, 18, { fill: C.blue, size: 2 }, k), text('e⁻', 34, -20, C.blue, 26)]);
  add('photon', 'Photon (hν)', (k) => [poly(Array.from({ length: 41 }, (_, i): P => [-140 + i * 6, Math.sin(i / 2.2) * 14]), { color: C.orange, size: 4 }, k, false), line(100, 0, 150, 0, { color: C.orange, size: 4, arrow: 1 }, k), text('hν', 0, -40, C.orange, 30)]);
});

export const NUCLEI = chapter((add) => {
  add('nucleus', 'Nucleus', (k) => {
    const at: P[] = [[0, 0], [-26, -10], [24, -14], [-10, 24], [18, 22], [-34, 18], [34, 8], [4, -34], [-20, -36], [28, -38]];
    return at.map(([x, y], i) => circle(x, y, 17, { fill: i % 2 ? C.grey : C.red, size: 2 }, k));
  });
  add('p', 'Proton', (k) => [circle(0, 0, 20, { fill: C.red, size: 2 }, k), text('p', 0, 0, '#ffffff', 24)]);
  add('n', 'Neutron', (k) => [circle(0, 0, 20, { fill: C.grey, size: 2 }, k), text('n', 0, 0, C.onBlock, 24)]);
  add('decay', 'Decay arrow', (k) => vec(-100, 0, 100, 0, k, 'α, β, γ', 0, -30, k));
});

export const SEMI = chapter((add) => {
  add('diode', 'Diode', (k) => [line(-100, 0, -30, 0, { size: 4 }, k), poly([[-30, -34], [-30, 34], [30, 0]], { fill: C.grey, size: 4 }, k), line(30, -34, 30, 34, { size: 5 }, k), line(30, 0, 100, 0, { size: 4 }, k)]);
  add('led', 'LED', (k) => [line(-100, 0, -30, 0, { size: 4 }, k), poly([[-30, -34], [-30, 34], [30, 0]], { fill: C.grey, size: 4 }, k), line(30, -34, 30, 34, { size: 5 }, k), line(30, 0, 100, 0, { size: 4 }, k), line(0, -44, 30, -74, { color: C.orange, size: 3, arrow: 1 }, k), line(20, -40, 50, -70, { color: C.orange, size: 3, arrow: 1 }, k)]);
  add('zener', 'Zener diode', (k) => [line(-100, 0, -30, 0, { size: 4 }, k), poly([[-30, -34], [-30, 34], [30, 0]], { fill: C.grey, size: 4 }, k), poly([[18, -44], [30, -34], [30, 34], [42, 44]], { size: 5 }, k, false), line(30, 0, 100, 0, { size: 4 }, k)]);
  add('npn', 'Transistor (n-p-n)', (k) => [circle(10, 0, 70, { size: 3 }, k), line(-100, 0, -20, 0, { size: 4 }, k), line(-20, -40, -20, 40, { size: 6 }, k), line(-20, -16, 40, -60, { size: 4 }, k), line(-20, 16, 40, 60, { size: 4, arrow: 1 }, k), line(40, -60, 40, -110, { size: 4 }, k), line(40, 60, 40, 110, { size: 4 }, k), text('B', -90, -24, k, 22), text('C', 66, -100, k, 22), text('E', 66, 100, k, 22)]);
  add('pn', 'p-n junction', (k) => [rect(-160, -60, 160, 120, { fill: C.red, size: 3 }, k), rect(0, -60, 160, 120, { fill: C.blue, size: 3 }, k), text('p', -80, 0, '#ffffff', 40), text('n', 80, 0, '#ffffff', 40)]);
  add('and', 'AND gate', (k) => [poly([[-60, -60], [0, -60], ...arcPts(0, 0, 60, -Math.PI / 2, Math.PI / 2, 16), [-60, 60]], { size: 4 }, k), line(-110, -30, -60, -30, { size: 4 }, k), line(-110, 30, -60, 30, { size: 4 }, k), line(60, 0, 110, 0, { size: 4 }, k), text('A', -126, -30, k, 22), text('B', -126, 30, k, 22), text('Y', 126, 0, k, 22)]);
  add('or', 'OR gate', (k) => [poly([[-70, -60], ...arcPts(-110, 0, 70, -Math.PI / 3.5, Math.PI / 3.5, 10).map(([x, y]): P => [x + 0, y]).reverse().map(([x, y]): P => [x, -y]), [-70, 60], [0, 60], [70, 0], [0, -60]], { size: 4 }, k), line(-110, -30, -48, -30, { size: 4 }, k), line(-110, 30, -48, 30, { size: 4 }, k), line(70, 0, 110, 0, { size: 4 }, k)]);
  add('not', 'NOT gate', (k) => [poly([[-50, -50], [-50, 50], [40, 0]], { size: 4 }, k), circle(50, 0, 10, { size: 4 }, k), line(-100, 0, -50, 0, { size: 4 }, k), line(60, 0, 110, 0, { size: 4 }, k)]);
  add('cell', 'Battery', (k) => [line(-100, 0, -38, 0, { size: 4 }, k), ...cellAt(-15, k), ...cellAt(15, k), line(38, 0, 100, 0, { size: 4 }, k)]);
});
