import { pathFromPoints, springPts, uid } from '../geometry';
import { measureText } from '../renderer';
import type { El, PathEl, TextEl } from '../types';

// Physics, Class 11, Laws of Motion: ready-made pieces for the board.
// Every piece is drawn around (0, 0) in page units from ordinary lines, shapes and text, so after it is
// placed it can be moved, stretched, recoloured, flipped or ungrouped and edited like anything else
// the teacher drew. Labels (m, T, mg ...) are normal text: double-tap to change them.

export interface Comp {
  id: string;
  cat: string;
  name: string;
  /** Build the pieces. `ink` is the colour that is readable on the board (white on dark, dark on light). */
  make: (ink: string) => El[];
  /** A single block: dropped near a surface it lies along it and sits on it. */
  snap?: boolean;
}

type P = [number, number];
interface O {
  color?: string;
  size?: number;
  fill?: string | null;
  dash?: boolean;
  arrow?: 0 | 1 | 2;
  surf?: boolean;
  snap?: boolean;
}

// Colours follow the board: bright on dark boards, deep on light boards, so every piece contrasts with the
// board and with its neighbours (forces always keep the same hue: F red, mg green, N blue, T amber ...).
interface Theme {
  red: string; green: string; blue: string; orange: string; purple: string; pink: string; teal: string;
  block1: string; block2: string; block3: string; grey: string; pulley: string; onBlock: string;
}
const DARK: Theme = { red: '#f87171', green: '#4ade80', blue: '#60a5fa', orange: '#fbbf24', purple: '#c084fc', pink: '#f472b6', teal: '#2dd4bf', block1: '#334155', block2: '#44403c', block3: '#365314', grey: '#374151', pulley: '#1f2937', onBlock: '#ffffff' };
const LIGHT: Theme = { red: '#dc2626', green: '#16a34a', blue: '#2563eb', orange: '#d97706', purple: '#9333ea', pink: '#db2777', teal: '#0d9488', block1: '#e2e8f0', block2: '#fde68a', block3: '#d9f99d', grey: '#d1d5db', pulley: '#e5e7eb', onBlock: '#0f172a' };
let C: Theme = DARK;
const BROWN = '#a16207';
const FACE = '#fde68a';

const path = (pts: P[], closed: boolean, o: O, ink: string): PathEl => ({
  id: uid(),
  type: 'path',
  style: 'shape',
  pts: pathFromPoints(pts, closed),
  color: o.color ?? ink,
  size: o.size ?? 4,
  opacity: 1,
  closed,
  fill: closed ? (o.fill ?? null) : null,
  ...(o.dash ? { dash: true } : {}),
  ...(o.arrow ? { arrow: o.arrow } : {}),
  ...(o.surf ? { surf: true } : {}),
  ...(o.snap ? { snap: 'block' as const } : {}),
});

const line = (x1: number, y1: number, x2: number, y2: number, o: O, ink: string): PathEl => path([[x1, y1], [x2, y2]], false, o, ink);
const poly = (pts: P[], o: O, ink: string, closed = true): PathEl => path(pts, closed, o, ink);
const rect = (x: number, y: number, w: number, h: number, o: O, ink: string): PathEl => path([[x, y], [x + w, y], [x + w, y + h], [x, y + h]], true, o, ink);
const circle = (cx: number, cy: number, r: number, o: O, ink: string): PathEl => {
  const pts: P[] = [];
  for (let i = 0; i < 40; i++) pts.push([cx + Math.cos((i / 40) * Math.PI * 2) * r, cy + Math.sin((i / 40) * Math.PI * 2) * r]);
  return path(pts, true, o, ink);
};
const ellipse = (cx: number, cy: number, rx: number, ry: number, o: O, ink: string): PathEl => {
  const pts: P[] = [];
  for (let i = 0; i < 40; i++) pts.push([cx + Math.cos((i / 40) * Math.PI * 2) * rx, cy + Math.sin((i / 40) * Math.PI * 2) * ry]);
  return path(pts, true, o, ink);
};
const dot = (cx: number, cy: number, r: number, color: string, ink: string): PathEl => circle(cx, cy, r, { color, fill: color, size: 2 }, ink);

/** Text centred on (cx, cy). */
const text = (s: string, cx: number, cy: number, color: string, size = 34, bold = true): TextEl => {
  const m = measureText(s, size, bold, 1400, false);
  return { id: uid(), type: 'text', text: s, color, fontSize: size, bold, x: cx - m.w / 2, y: cy - m.h / 2, w: m.w, h: m.h, rot: 0 };
};

/** A spring from (x1,y1) to (x2,y2): `coils` bends of height `amp` between straight ends. It stays a spring when stretched. */
const spring = (x1: number, y1: number, x2: number, y2: number, coils: number, amp: number, o: O, ink: string): PathEl => {
  const lead = 26;
  return { ...path([[x1, y1], [x2, y2]], false, { size: 3, ...o }, ink), pts: springPts(x1, y1, x2, y2, coils, amp, lead), spring: { coils, amp, lead } };
};

/** A hatched support line (ground, wall, ceiling): the line plus short slanted ticks on the far side. */
const support = (x1: number, y1: number, x2: number, y2: number, side: 1 | -1, ink: string): PathEl[] => {
  const dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy) || 1;
  const ux = dx / len, uy = dy / len, nx = -uy * side, ny = ux * side;
  const out: PathEl[] = [line(x1, y1, x2, y2, { size: 5, surf: side === 1 }, ink)];
  const gap = 22;
  for (let t = 4; t <= len; t += gap) out.push(line(x1 + ux * t, y1 + uy * t, x1 + ux * (t - 14) + nx * 16, y1 + uy * (t - 14) + ny * 16, { size: 2.5 }, ink));
  return out;
};

/** An arrow with its label. `lx, ly`: how far the label sits from the middle of the arrow. */
const vec = (x1: number, y1: number, x2: number, y2: number, color: string, label: string, lx: number, ly: number, ink: string, dash = false): El[] => {
  const els: El[] = [line(x1, y1, x2, y2, { color, size: 6, arrow: 1, dash }, ink)];
  if (label) els.push(text(label, (x1 + x2) / 2 + lx, (y1 + y2) / 2 + ly, color, 36));
  return els;
};

/** A block (rectangle) with its mass written inside. */
const block = (cx: number, cy: number, w: number, h: number, label: string, fill: string, ink: string, snap = false): El[] => [rect(cx - w / 2, cy - h / 2, w, h, { fill, color: ink, size: 4, surf: true, snap }, ink), text(label, cx, cy, C.onBlock, Math.min(40, h * 0.45))];

/** A block lying on a slope of angle `th` (radians). The slope's lower-left end is (bx, by), the slope rises to the right. */
const onSlope = (bx: number, by: number, th: number, t: number, w: number, h: number, label: string, fill: string, ink: string): El[] => {
  const ux = Math.cos(th), uy = -Math.sin(th), nx = uy, ny = -ux; // along the slope, away from it
  const cx = bx + ux * t + nx * (h / 2), cy = by + uy * t + ny * (h / 2);
  const c = (a: number, b: number): P => [cx + ux * a + nx * b, cy + uy * a + ny * b];
  return [poly([c(-w / 2, -h / 2), c(w / 2, -h / 2), c(w / 2, h / 2), c(-w / 2, h / 2)], { fill, size: 4 }, ink), text(label, cx, cy, C.onBlock, 34)];
};

const pulley = (cx: number, cy: number, r: number, ink: string): El[] => [circle(cx, cy, r, { fill: C.pulley, size: 4 }, ink), dot(cx, cy, 5, ink, ink)];

/** Points on a circle's rim from angle `from` to `to` (radians, y down: -π/2 is the top). */
const arcPts = (cx: number, cy: number, r: number, from: number, to: number, n = 18): P[] => Array.from({ length: n + 1 }, (_, i): P => [cx + Math.cos(from + ((to - from) * i) / n) * r, cy + Math.sin(from + ((to - from) * i) / n) * r]);
/** A string: one thick line (so it can be stretched or recoloured as one piece). */
const rope = (pts: P[], ink: string): PathEl => path(pts, false, { color: C.orange, size: 6 }, ink);
/** A string hanging over a pulley: down the left side to `lEnd`, along the rim over the top, down the right side to `rEnd`. */
const ropeOver = (cx: number, cy: number, r: number, lEnd: number, rEnd: number, ink: string): PathEl => rope([[cx - r, lEnd], [cx - r, cy], ...arcPts(cx, cy, r, Math.PI, 2 * Math.PI), [cx + r, rEnd]], ink);

/** A wedge with a right angle at the bottom right; the slope rises to the right from the lower left (angle `deg`). */
const wedgePts = (deg: number, hyp = 360): { pts: P[]; w: number; h: number } => {
  const th = (deg * Math.PI) / 180;
  const w = hyp * Math.cos(th), h = hyp * Math.sin(th);
  return { pts: [[-w / 2, h / 2], [w / 2, h / 2], [w / 2, -h / 2]], w, h };
};

const wedge = (deg: number, ink: string, withBlock: boolean, label = 'm'): El[] => {
  const { pts, w, h } = wedgePts(deg);
  const th = (deg * Math.PI) / 180;
  const [bx, by] = pts[0];
  const els: El[] = [poly(pts, { fill: C.grey, size: 5, surf: true }, ink)];
  // The angle: a small arc at the corner and its value on the line that halves the angle, clear of both sides.
  const ra = Math.min(70, w * 0.3);
  const arc: P[] = [];
  for (let i = 0; i <= 14; i++) arc.push([bx + Math.cos((-th * i) / 14) * ra, by + Math.sin((-th * i) / 14) * ra]);
  const d = Math.max(ra + 52, 28 / Math.sin(th / 2));
  els.push({ ...path(arc, false, { size: 3 }, ink), ang: { v: 0 } }, { ...text(`${deg}°`, bx + Math.cos(th / 2) * d, by - Math.sin(th / 2) * d, ink, 30), ang: { v: 0 } });
  if (withBlock) els.push(...onSlope(bx, by, th, hyp(w, h) * 0.55, 120, 70, label, C.block1, ink));
  return els;
};
const hyp = (a: number, b: number): number => Math.hypot(a, b);

const monkey = (cx: number, cy: number, ink: string): El[] => {
  // A monkey climbing a string at x = cx: both hands on it one above the other (about 230 units tall, body centre
  // at (cx, cy)). Brown fur, a light heart-shaped face, round ears, eyes, a smile and a curled tail.
  const X = (x: number) => cx + x, Y = (y: number) => cy + y;
  const fur = { fill: BROWN, color: ink, size: 3 }, face = { fill: FACE, color: FACE, size: 1 };
  const eye = '#1f2937';
  return [
    // curled tail
    poly([[X(18), Y(40)], [X(46), Y(52)], [X(70), Y(38)], [X(74), Y(12)], [X(60), Y(-2)], [X(46), Y(6)], [X(52), Y(20)]], { color: BROWN, size: 8 }, ink, false),
    // legs, bent, feet on the string
    poly([[X(-14), Y(44)], [X(-38), Y(70)], [X(-8), Y(96)]], { color: BROWN, size: 13 }, ink, false),
    poly([[X(14), Y(44)], [X(38), Y(70)], [X(8), Y(96)]], { color: BROWN, size: 13 }, ink, false),
    ellipse(X(-4), Y(98), 12, 8, face, ink),
    ellipse(X(4), Y(98), 12, 8, face, ink),
    // body and belly
    ellipse(X(0), Y(14), 30, 42, fur, ink),
    ellipse(X(0), Y(22), 18, 28, face, ink),
    // arms up to the string (behind the head)
    line(X(-24), Y(-14), X(-6), Y(-104), { color: BROWN, size: 12 }, ink),
    line(X(24), Y(-14), X(6), Y(-124), { color: BROWN, size: 12 }, ink),
    // ears, head, face
    circle(X(-32), Y(-54), 12, fur, ink),
    circle(X(32), Y(-54), 12, fur, ink),
    circle(X(-32), Y(-54), 6, face, ink),
    circle(X(32), Y(-54), 6, face, ink),
    circle(X(0), Y(-50), 31, fur, ink),
    circle(X(-10), Y(-54), 12, face, ink),
    circle(X(10), Y(-54), 12, face, ink),
    ellipse(X(0), Y(-38), 18, 13, face, ink),
    dot(X(-10), Y(-55), 4.5, eye, ink),
    dot(X(10), Y(-55), 4.5, eye, ink),
    dot(X(-8.5), Y(-57), 1.6, '#ffffff', ink),
    dot(X(11.5), Y(-57), 1.6, '#ffffff', ink),
    dot(X(-3.5), Y(-42), 1.8, eye, ink),
    dot(X(3.5), Y(-42), 1.8, eye, ink),
    poly([[X(-8), Y(-34)], [X(-3), Y(-30)], [X(3), Y(-30)], [X(8), Y(-34)]], { color: eye, size: 2.5 }, ink, false),
    // hands gripping the string
    circle(X(-3), Y(-106), 9, { fill: FACE, color: ink, size: 2.5 }, ink),
    circle(X(3), Y(-126), 9, { fill: FACE, color: ink, size: 2.5 }, ink),
  ];
};

/** Bodies joined by a string over a pulley: pulling one end moves the other (see the Select tool). */
const on = (role: 'a' | 'b', els: El[]): El[] => els.map((e) => ({ ...e, mech: role }) as El);
const str = (e: PathEl): PathEl => ({ ...e, mech: 'rope' });

const comps: Comp[] = [];
const add = (cat: string, id: string, name: string, make: Comp['make'], snap = false): void =>
  void comps.push({ id, cat, name, snap, make: (ink) => ((C = ink === '#ffffff' ? DARK : LIGHT), make(ink)) });

// ---------------------------------------------------------------- Surfaces, ropes
add('Surfaces & ropes', 'ground', 'Ground', (k) => support(-250, 0, 250, 0, 1, k));
add('Surfaces & ropes', 'wall', 'Wall', (k) => support(0, -160, 0, 160, -1, k));
add('Surfaces & ropes', 'ceil', 'Ceiling', (k) => support(-250, 0, 250, 0, -1, k));
add('Surfaces & ropes', 'rope', 'String / rope', (k) => [line(-150, 0, 150, 0, { color: C.orange, size: 6 }, k)]);


// ---------------------------------------------------------------- Blocks
add('Blocks', 'b1', 'Block m', (k) => block(0, 0, 140, 90, 'm', C.block1, k, true), true);
add('Blocks', 'b2', 'Heavy block M', (k) => block(0, 0, 200, 130, 'M', C.block2, k, true), true);
add('Blocks', 'bb', 'Block m on block M', (k) => [...block(0, 40, 260, 110, 'M', C.block2, k), ...block(0, -55, 120, 80, 'm', C.block1, k)]);
add('Blocks', 'b12', 'Blocks m₁ and m₂ with string', (k) => [
  ...support(-260, 45, 260, 45, 1, k),
  line(-30, 0, 40, 0, { color: C.orange, size: 3 }, k),
  ...block(-100, 0, 130, 90, 'm₁', C.block1, k),
  ...block(110, 0, 150, 90, 'm₂', C.block2, k),
  ...vec(185, 0, 265, 0, C.red, 'F', 0, -30, k),
]);
add('Blocks', 'cart', 'Trolley with block', (k) => [
  rect(-130, -10, 260, 40, { fill: C.grey, size: 4, surf: true }, k),
  circle(-80, 48, 18, { fill: C.pulley, size: 4 }, k),
  circle(80, 48, 18, { fill: C.pulley, size: 4 }, k),
  ...block(0, -60, 110, 80, 'm', C.block1, k),
  ...vec(130, 10, 215, 10, C.red, 'F', 0, -30, k),
]);
add('Blocks', 'elev', 'Elevator (lift) with block', (k) => [
  ...support(-110, -300, 110, -300, -1, k),
  // the shaft's guide rails
  line(-150, -300, -150, 190, { color: C.grey, size: 5, dash: true }, k),
  line(150, -300, 150, 190, { color: C.grey, size: 5, dash: true }, k),
  // the cable and its hook
  line(0, -300, 0, -196, { color: C.orange, size: 5 }, k),
  circle(0, -188, 9, { size: 4 }, k),
  text('T', 30, -250, C.orange, 34),
  // the car: roof, walls, a floor a block can stand on, sliding doors
  rect(-120, -178, 240, 296, { size: 6 }, k),
  line(-120, -178, 120, -178, { size: 10 }, k),
  line(-120, 118, 120, 118, { size: 10, surf: true }, k),
  line(0, -168, 0, 110, { size: 2.5, dash: true }, k),
  ...block(0, 68, 110, 90, 'm', C.block1, k, true),
  // the car's acceleration
  ...vec(195, -20, 195, -120, C.pink, 'a', 34, 0, k),
]);

// ---------------------------------------------------------------- Springs
add('Springs', 'sp', 'Spring', (k) => [spring(-120, 0, 120, 0, 8, 22, {}, k)]);
add('Springs', 'spu', 'Spring (up-down)', (k) => [spring(0, -120, 0, 120, 8, 22, {}, k)]);
add('Springs', 'spw', 'Spring on a wall with block', (k) => [
  ...support(-250, -60, -250, 90, -1, k),
  ...support(-250, 45, 260, 45, 1, k).slice(0, 1),
  spring(-250, 0, -80, 0, 7, 20, {}, k),
  ...block(0, 0, 160, 90, 'm', C.block1, k),
  text('k', -165, -40, k, 32),
]);
add('Springs', 'spv', 'Hanging spring with mass', (k) => [
  ...support(-80, -170, 80, -170, -1, k),
  spring(0, -170, 0, 0, 8, 20, {}, k),
  ...block(0, 50, 130, 100, 'm', C.block1, k),
  text('k', 44, -85, k, 32),
]);
add('Springs', 'sp2', 'Two blocks with spring', (k) => [
  ...support(-300, 45, 300, 45, 1, k),
  ...block(-190, 0, 120, 90, 'm₁', C.block1, k),
  spring(-130, 0, 130, 0, 7, 20, {}, k),
  ...block(190, 0, 120, 90, 'm₂', C.block2, k),
  text('k', 0, -40, k, 32),
]);

// ---------------------------------------------------------------- Pulleys
add('Pulleys', 'p0', 'Pulley (empty)', (k) => [...support(-60, -110, 60, -110, -1, k), line(0, -110, 0, -40, { size: 5 }, k), ...pulley(0, 0, 42, k)]);
add('Pulleys', 'pw', 'Pulley wheel only', (k) => pulley(0, 0, 42, k));
add('Pulleys', 'atw', 'Atwood machine (m₁, m₂)', (k) => [
  ...support(-90, -200, 90, -200, -1, k),
  line(0, -200, 0, -150, { size: 5 }, k),
  ...pulley(0, -100, 58, k),
  str(ropeOver(0, -100, 58, 40, 130, k)),
  ...on('a', block(-58, 82, 100, 84, 'm₁', C.block1, k)),
  ...on('b', block(58, 172, 110, 84, 'm₂', C.block2, k)),
]);
add('Pulleys', 'tab', 'Block on table + hanging block', (k) => [
  rect(-340, 0, 470, 34, { fill: C.grey, size: 4, surf: true }, k),
  rect(130, -4, 22, 56, { fill: C.grey, size: 3 }, k),
  ...pulley(172, -10, 30, k),
  str(rope([[-30, -40], [172, -40], ...arcPts(172, -10, 30, -Math.PI / 2, 0, 10), [202, 130]], k)),
  ...on('a', block(-100, -45, 140, 90, 'm₁', C.block1, k)),
  ...on('b', block(202, 172, 110, 84, 'm₂', C.block2, k)),
]);
add('Pulleys', 'ptwo', 'Block on wedge + hanging block', (k) => {
  const deg = 30, th = (deg * Math.PI) / 180, { pts, w, h } = wedgePts(deg, 400);
  const [bx, by] = pts[0], [tx, ty] = pts[2];
  const ux = Math.cos(th), uy = -Math.sin(th), nx = uy, ny = -ux;
  const t = hyp(w, h) * 0.45;
  const cx = bx + ux * t + nx * 35, cy = by + uy * t + ny * 35; // middle of the block on the slope
  const pr = 24, px = tx + 44, py = ty - pr; // pulley on a short arm beyond the top corner, so the hanging block clears the wedge
  return [
    poly(pts, { fill: C.grey, size: 5, surf: true }, k),
    line(tx, ty, px, py, { color: C.grey, size: 8 }, k),
    ...on('a', onSlope(bx, by, th, t, 120, 70, 'm₁', C.block1, k)),
    ...pulley(px, py, pr, k),
    str(rope([[cx + ux * 60, cy + uy * 60], ...arcPts(px, py, pr, -Math.PI / 2, 0, 10), [px + pr, ty + h * 0.55]], k)),
    ...on('b', block(px + pr, ty + h * 0.55 + 45, 100, 80, 'm₂', C.block2, k)),
  ];
});

// ---------------------------------------------------------------- Wedge
add('Wedges', 'w30', 'Wedge 30°', (k) => wedge(30, k, false));

// ---------------------------------------------------------------- Monkey problems
add('Monkey', 'mk', 'Monkey', (k) => monkey(0, 0, k));
add('Monkey', 'mkr', 'Monkey on a rope', (k) => [...support(-80, -220, 80, -220, -1, k), line(0, -220, 0, 190, { color: C.orange, size: 5 }, k), ...monkey(0, 70, k)]);
add('Monkey', 'mkp', 'Monkey and block over a pulley', (k) => [
  ...support(-80, -230, 80, -230, -1, k),
  line(0, -230, 0, -184, { size: 5 }, k),
  ...pulley(0, -140, 44, k),
  ropeOver(0, -140, 44, -20, 90, k),
  ...monkey(-44, 50, k),
  ...block(44, 140, 120, 100, 'M', C.block2, k),
  text('m', -112, 50, k, 34),
]);
add('Monkey', 'mkb', 'Monkey climbing, two equal blocks', (k) => [
  ...support(-80, -230, 80, -230, -1, k),
  line(0, -230, 0, -184, { size: 5 }, k),
  ...pulley(0, -140, 44, k),
  ropeOver(0, -140, 44, 128, 128, k),
  ...monkey(-44, 10, k),
  ...block(-44, 170, 68, 84, 'M', C.block2, k),
  ...block(44, 170, 68, 84, 'M', C.block2, k),
  ...vec(112, -20, 112, -100, C.teal, 'v', 30, 0, k),
]);

/** Parts of the catalogue, in the order shown in the panel. */
export const NLM_CATEGORIES = ['Surfaces & ropes', 'Blocks', 'Springs', 'Pulleys', 'Wedges', 'Monkey'];
export const NLM_COMPONENTS: Comp[] = comps;
