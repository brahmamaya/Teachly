import { pathFromPoints, springPts, uid } from '../geometry';
import { measureText, textFont } from '../renderer';
import type { El, PathEl, TextEl } from '../types';

// The drawing kit for the subject pieces: plain lines, shapes and text around (0, 0) in page units, in colours that
// suit the board (bright on dark boards, deep on light ones). Every chapter's pieces are made from these, so once
// placed they can be moved, stretched, recoloured or ungrouped like anything the teacher drew.

export interface Comp {
  id: string;
  cat: string;
  name: string;
  /** Build the pieces. `ink` is the colour that is readable on the board (white on dark, dark on light). */
  make: (ink: string) => El[];
  /** A single block: dropped near a surface it lies along it and sits on it. */
  snap?: boolean;
}

export type P = [number, number];
export interface O {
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
export interface Theme {
  red: string; green: string; blue: string; orange: string; purple: string; pink: string; teal: string;
  block1: string; block2: string; block3: string; grey: string; pulley: string; onBlock: string;
}
export const DARK: Theme = { red: '#f87171', green: '#4ade80', blue: '#60a5fa', orange: '#fbbf24', purple: '#c084fc', pink: '#f472b6', teal: '#2dd4bf', block1: '#334155', block2: '#44403c', block3: '#365314', grey: '#374151', pulley: '#1f2937', onBlock: '#ffffff' };
export const LIGHT: Theme = { red: '#dc2626', green: '#16a34a', blue: '#2563eb', orange: '#d97706', purple: '#9333ea', pink: '#db2777', teal: '#0d9488', block1: '#e2e8f0', block2: '#fde68a', block3: '#d9f99d', grey: '#d1d5db', pulley: '#e5e7eb', onBlock: '#0f172a' };
/** The colours of the board the piece goes on (set before each piece is made, see makeAdder). */
export const C: Theme = { ...DARK };
export const BROWN = '#a16207';
export const FACE = '#fde68a';

export const path = (pts: P[], closed: boolean, o: O, ink: string): PathEl => ({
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

export const line = (x1: number, y1: number, x2: number, y2: number, o: O, ink: string): PathEl => path([[x1, y1], [x2, y2]], false, o, ink);
export const poly = (pts: P[], o: O, ink: string, closed = true): PathEl => path(pts, closed, o, ink);
export const rect = (x: number, y: number, w: number, h: number, o: O, ink: string): PathEl => path([[x, y], [x + w, y], [x + w, y + h], [x, y + h]], true, o, ink);
export const circle = (cx: number, cy: number, r: number, o: O, ink: string): PathEl => {
  const pts: P[] = [];
  for (let i = 0; i < 40; i++) pts.push([cx + Math.cos((i / 40) * Math.PI * 2) * r, cy + Math.sin((i / 40) * Math.PI * 2) * r]);
  return path(pts, true, o, ink);
};
export const ellipse = (cx: number, cy: number, rx: number, ry: number, o: O, ink: string): PathEl => {
  const pts: P[] = [];
  for (let i = 0; i < 40; i++) pts.push([cx + Math.cos((i / 40) * Math.PI * 2) * rx, cy + Math.sin((i / 40) * Math.PI * 2) * ry]);
  return path(pts, true, o, ink);
};
export const dot = (cx: number, cy: number, r: number, color: string, ink: string): PathEl => circle(cx, cy, r, { color, fill: color, size: 2 }, ink);

/** Text centred on (cx, cy). */
export const text = (s: string, cx: number, cy: number, color: string, size = 34, bold = true): TextEl => {
  const m = measureText(s, size, bold, 1400, false);
  // A short label's box is at least one font size wide and its letters start at the left: centre the letters
  // themselves (a lone "+" or "A" sat to the left of the middle of its charge or meter).
  const mc = (measureCtx ??= document.createElement('canvas').getContext('2d')!);
  mc.font = textFont({ fontSize: size, bold });
  const ink = Math.max(...s.split('\n').map((l) => mc.measureText(l).width));
  return { id: uid(), type: 'text', text: s, color, fontSize: size, bold, x: cx - Math.min(m.w, ink + 2) / 2, y: cy - m.h / 2, w: m.w, h: m.h, rot: 0 };
};
let measureCtx: CanvasRenderingContext2D | undefined;

/** A spring from (x1,y1) to (x2,y2): `coils` bends of height `amp` between straight ends. It stays a spring when stretched. */
export const spring = (x1: number, y1: number, x2: number, y2: number, coils: number, amp: number, o: O, ink: string): PathEl => {
  const lead = 26;
  return { ...path([[x1, y1], [x2, y2]], false, { size: 3, ...o }, ink), pts: springPts(x1, y1, x2, y2, coils, amp, lead), spring: { coils, amp, lead } };
};

/** A hatched support line (ground, wall, ceiling): the line plus short slanted ticks on the far side. */
export const support = (x1: number, y1: number, x2: number, y2: number, side: 1 | -1, ink: string): PathEl[] => {
  const dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy) || 1;
  const ux = dx / len, uy = dy / len, nx = -uy * side, ny = ux * side;
  const out: PathEl[] = [line(x1, y1, x2, y2, { size: 5, surf: side === 1 }, ink)];
  const gap = 22;
  for (let t = 4; t <= len; t += gap) out.push(line(x1 + ux * t, y1 + uy * t, x1 + ux * (t - 14) + nx * 16, y1 + uy * (t - 14) + ny * 16, { size: 2.5 }, ink));
  return out;
};

/** An arrow with its label. `lx, ly`: how far the label sits from the middle of the arrow. */
export const vec = (x1: number, y1: number, x2: number, y2: number, color: string, label: string, lx: number, ly: number, ink: string, dash = false): El[] => {
  const els: El[] = [line(x1, y1, x2, y2, { color, size: 6, arrow: 1, dash }, ink)];
  if (label) els.push(text(label, (x1 + x2) / 2 + lx, (y1 + y2) / 2 + ly, color, 36));
  return els;
};

/** A block (rectangle) with its mass written inside. */
/** A colour made lighter (f > 0, towards white) or darker (f < 0, towards black): for the 3D look. */
export const shade = (hex: string, f: number): string => {
  const n = parseInt(hex.slice(1), 16);
  const ch = (v: number) => Math.round(f >= 0 ? v + (255 - v) * f : v * (1 + f));
  return `#${[(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => ch(v).toString(16).padStart(2, '0')).join('')}`;
};

/** A block (rectangle) with its mass written inside, with a lit top and a shaded side (a light 3D look: two extra shapes). */
export const block = (cx: number, cy: number, w: number, h: number, label: string, fill: string, ink: string, snap = false): El[] => {
  const x0 = cx - w / 2, y0 = cy - h / 2, x1 = cx + w / 2, y1 = cy + h / 2;
  const d = Math.min(16, w * 0.12, h * 0.18), dy = d * 0.8;
  const face = (pts: P[], f: number): PathEl => ({ ...path(pts, true, { fill: shade(fill, f), color: ink, size: 2.5 }, ink), face: true });
  return [
    face([[x0, y0], [x0 + d, y0 - dy], [x1 + d, y0 - dy], [x1, y0]], 0.28),
    face([[x1, y0], [x1 + d, y0 - dy], [x1 + d, y1 - dy], [x1, y1]], -0.3),
    rect(x0, y0, w, h, { fill, color: ink, size: 4, surf: true, snap }, ink),
    text(label, cx, cy, C.onBlock, Math.min(40, h * 0.45)),
  ];
};

/** A ball with a soft highlight (looks round, not flat): the ball plus one small light patch. */
export const ball = (cx: number, cy: number, r: number, fill: string, ink: string): El[] => [
  circle(cx, cy, r, { fill, color: shade(fill, -0.25), size: 2 }, ink),
  { ...ellipse(cx - r * 0.32, cy - r * 0.38, r * 0.34, r * 0.22, { fill: shade(fill, 0.6), color: shade(fill, 0.6), size: 1 }, ink), face: true },
];

/** A block lying on a slope of angle `th` (radians). The slope's lower-left end is (bx, by), the slope rises to the right. */
export const onSlope = (bx: number, by: number, th: number, t: number, w: number, h: number, label: string, fill: string, ink: string): El[] => {
  const ux = Math.cos(th), uy = -Math.sin(th), nx = uy, ny = -ux; // along the slope, away from it
  const cx = bx + ux * t + nx * (h / 2), cy = by + uy * t + ny * (h / 2);
  const c = (a: number, b: number): P => [cx + ux * a + nx * b, cy + uy * a + ny * b];
  return [poly([c(-w / 2, -h / 2), c(w / 2, -h / 2), c(w / 2, h / 2), c(-w / 2, h / 2)], { fill, size: 4 }, ink), text(label, cx, cy, C.onBlock, 34)];
};

export const pulley = (cx: number, cy: number, r: number, ink: string): El[] => [circle(cx, cy, r, { fill: C.pulley, size: 4 }, ink), circle(cx, cy, r * 0.7, { color: shade(C.pulley, ink === '#ffffff' ? 0.35 : -0.25), size: 2.5 }, ink), circle(cx, cy, r * 0.2, { fill: C.grey, size: 2 }, ink), dot(cx, cy, 4, ink, ink)];

/** Points on a circle's rim from angle `from` to `to` (radians, y down: -π/2 is the top). */
export const arcPts = (cx: number, cy: number, r: number, from: number, to: number, n = 18): P[] => Array.from({ length: n + 1 }, (_, i): P => [cx + Math.cos(from + ((to - from) * i) / n) * r, cy + Math.sin(from + ((to - from) * i) / n) * r]);
/** A string: one thick line (so it can be stretched or recoloured as one piece). */
export const rope = (pts: P[], ink: string): PathEl => path(pts, false, { color: C.orange, size: 6 }, ink);
/** A string hanging over a pulley: down the left side to `lEnd`, along the rim over the top, down the right side to `rEnd`. */
export const ropeOver = (cx: number, cy: number, r: number, lEnd: number, rEnd: number, ink: string): PathEl => rope([[cx - r, lEnd], [cx - r, cy], ...arcPts(cx, cy, r, Math.PI, 2 * Math.PI), [cx + r, rEnd]], ink);

/** A wedge with a right angle at the bottom right; the slope rises to the right from the lower left (angle `deg`). */
export const wedgePts = (deg: number, hyp = 360): { pts: P[]; w: number; h: number } => {
  const th = (deg * Math.PI) / 180;
  const w = hyp * Math.cos(th), h = hyp * Math.sin(th);
  return { pts: [[-w / 2, h / 2], [w / 2, h / 2], [w / 2, -h / 2]], w, h };
};

export const wedge = (deg: number, ink: string, withBlock: boolean, label = 'm'): El[] => {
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
export const hyp = (a: number, b: number): number => Math.hypot(a, b);


/** A list of pieces and the function that adds one: the board's colours are set before a piece is made. */
export function makeAdder(): { comps: Comp[]; add: (cat: string, id: string, name: string, make: Comp['make'], snap?: boolean) => void } {
  const comps: Comp[] = [];
  const add = (cat: string, id: string, name: string, make: Comp['make'], snap = false): void =>
    void comps.push({ id, cat, name, snap, make: (ink) => (Object.assign(C, ink === '#ffffff' ? DARK : LIGHT), make(ink)) });
  return { comps, add };
}
