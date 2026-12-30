import { getStroke } from 'perfect-freehand';
import { bbox, rectsIntersect } from './geometry';
import { PAGE } from './page';
import type { BgPattern, BoxEl, Camera, El, PathEl, Rect, TableEl, TapeEl, TextEl } from './types';

// ---------------------------------------------------------------------------
// Stroke geometry

export function freehandOptions(el: Pick<PathEl, 'style' | 'size' | 'sim'>, last: boolean) {
  switch (el.style) {
    case 'highlighter':
      return { size: el.size, thinning: 0, smoothing: 0.55, streamline: 0.3, simulatePressure: false, last, start: { cap: true }, end: { cap: true } };
    case 'marker':
      return { size: el.size * 1.9, thinning: 0, smoothing: 0.55, streamline: 0.3, simulatePressure: false, last, start: { cap: true }, end: { cap: true } };
    case 'fountain':
      // Ink pen: swells with pressure / slow movement, thin when fast.
      return { size: el.size * 1.3, thinning: 0.7, smoothing: 0.6, streamline: 0.4, simulatePressure: !!el.sim, last, start: { taper: el.size, cap: true }, end: { taper: el.size * 2.5, cap: true } };
    case 'watercolor':
      return { size: el.size * 2.8, thinning: 0.3, smoothing: 0.65, streamline: 0.4, simulatePressure: !!el.sim, last, start: { cap: true }, end: { taper: el.size * 3, cap: true } };
    case 'brush':
      // Soft brush: thick when slow, thin when fast, tapered ends.
      return {
        size: el.size * 2.6,
        thinning: 0.55,
        smoothing: 0.6,
        streamline: 0.3,
        simulatePressure: !!el.sim,
        last,
        start: { taper: el.size * 6, cap: true },
        end: { taper: el.size * 8, cap: true },
      };
    case 'inkbrush':
      // Chinese ink brush: a pointed tip that swells a lot when pressed or slow and goes hair-thin when quick, a sharp
      // point where it touches down and a long fine tail where it lifts.
      return {
        size: el.size * 3.4,
        thinning: 0.86,
        smoothing: 0.62,
        streamline: 0.32,
        simulatePressure: !!el.sim,
        last,
        start: { taper: el.size * 1.2, cap: true },
        end: { taper: el.size * 14, cap: true },
      };
    default:
      // Stylus: follows pressure closely. Finger / mouse / board touch: steadier,
      // nearly even width and more streamlining to hide touchscreen jitter.
      return el.sim
        ? { size: el.size, thinning: 0.18, smoothing: 0.68, streamline: 0.58, simulatePressure: true, last, start: { cap: true }, end: { cap: true } }
        : { size: el.size, thinning: 0.55, smoothing: 0.5, streamline: 0.18, simulatePressure: false, last, start: { cap: true }, end: { cap: true } };
  }
}

export function outlineToPath(outline: number[][]): Path2D {
  const path = newPath();
  const n = outline.length;
  if (n < 2) return path;
  path.moveTo(outline[0][0], outline[0][1]);
  for (let i = 1; i < n; i++) {
    const [x0, y0] = outline[i];
    const [x1, y1] = outline[(i + 1) % n];
    path.quadraticCurveTo(x0, y0, (x0 + x1) / 2, (y0 + y1) / 2);
  }
  path.closePath();
  return path;
}

/**
 * Calligraphy: a flat nib held at 45°. Every segment becomes a parallelogram
 * swept by the nib, so strokes are broad in one direction and hairline-thin
 * in the other — like a real italic pen.
 */
function calligraphyPath(pts: number[], size: number): Path2D {
  const path = newPath();
  const a = -Math.PI / 4;
  const nx = Math.cos(a) * size * 0.9, ny = Math.sin(a) * size * 0.9;
  // Light smoothing so hand jitter does not show in the broad strokes.
  const xs: number[] = [], ys: number[] = [];
  for (let i = 0; i < pts.length; i += 3) {
    const j = Math.max(0, i - 3), k = Math.min(pts.length - 3, i + 3);
    xs.push((pts[j] + pts[i] * 2 + pts[k]) / 4);
    ys.push((pts[j + 1] + pts[i + 1] * 2 + pts[k + 1]) / 4);
  }
  if (xs.length === 1) {
    xs.push(xs[0] + 0.1);
    ys.push(ys[0] + 0.1);
  }
  for (let i = 1; i < xs.length; i++) {
    const x0 = xs[i - 1], y0 = ys[i - 1], x1 = xs[i], y1 = ys[i];
    const q = [x0 - nx, y0 - ny, x0 + nx, y0 + ny, x1 + nx, y1 + ny, x1 - nx, y1 - ny];
    // Same winding for every quad so overlaps never cancel out (nonzero fill).
    const area = (q[2] - q[0]) * (q[5] - q[1]) - (q[4] - q[0]) * (q[3] - q[1]);
    const order = area >= 0 ? [0, 2, 4, 6] : [6, 4, 2, 0];
    path.moveTo(q[order[0]], q[order[0] + 1]);
    for (const o of order.slice(1)) path.lineTo(q[o], q[o + 1]);
    path.closePath();
  }
  return path;
}

/** Add one closed outline (from getStroke) to a path, smoothed the same way as outlineToPath. */
function addOutline(path: Path2D, outline: number[][]): void {
  const n = outline.length;
  if (n < 3) return;
  path.moveTo(outline[0][0], outline[0][1]);
  for (let i = 1; i < n; i++) {
    const [x0, y0] = outline[i];
    const [x1, y1] = outline[(i + 1) % n];
    path.quadraticCurveTo(x0, y0, (x0 + x1) / 2, (y0 + y1) / 2);
  }
  path.closePath();
}

/**
 * Chinese ink brush, finished stroke: a full, wet body, and where the brush left the paper quickly (or lightly) the
 * ink runs out and the tail splits into the separate hairs of the brush, with streaks of paper between them ("flying
 * white"), each hair ending at its own length. All vector: sharp at every zoom and in PDFs. Worked out once per stroke
 * when the pen lifts (the line being written shows the wet body only).
 */
function inkBrushPath(pts: number[], el: Pick<PathEl, 'style' | 'size' | 'sim'>): Path2D {
  const opts = freehandOptions(el, true);
  const step = Math.max(1.5, el.size * 0.7);
  const n = pts.length / 3;
  const whole = () => outlineToPath(getStroke(upsample(pts, step), opts));
  if (n < 8) return whole();
  // how dry the brush is at each point: quick movement (finger, mouse, board) or a light touch (stylus)
  const dry: number[] = [];
  for (let i = 0; i < n; i++) {
    const j = Math.max(1, i);
    const d = Math.hypot(pts[j * 3] - pts[j * 3 - 3], pts[j * 3 + 1] - pts[j * 3 - 2]) / el.size;
    // (a point where the pen only lifted, almost on the one before, keeps the dryness before it)
    if (el.sim && i > 1 && d < 0.4) dry.push(dry[i - 1]);
    else dry.push(el.sim ? Math.min(1, Math.max(0, (d - 1.1) / 2.2)) : Math.min(1, Math.max(0, (0.5 - pts[i * 3 + 2]) / 0.3)));
  }
  // the dry tail: from the end back while the brush stays dry (at most the last 55 % of the stroke)
  let s = n - 1;
  while (s > n * 0.45 && (dry[s - 1] + dry[s] + dry[Math.min(n - 1, s + 1)]) / 3 > 0.5) s--;
  let tailLen = 0;
  for (let i = s + 1; i < n; i++) tailLen += Math.hypot(pts[i * 3] - pts[i * 3 - 3], pts[i * 3 + 1] - pts[i * 3 - 2]);
  if (n - 1 - s < 2 || tailLen < el.size * 4) return whole();
  // the wet body up to the tail, ending round so the hairs grow out of it
  const body = getStroke(upsample(pts.slice(0, (s + 2) * 3), step), { ...opts, end: { cap: true, taper: el.size * 2.5 } });
  const path = newPath();
  addOutline(path, body);
  // the brush's half-width where the tail starts, measured on the body's outline
  const sx = pts[s * 3], sy = pts[s * 3 + 1];
  const near = body.map(([x, y]) => Math.hypot(x - sx, y - sy)).sort((a, b) => a - b).slice(0, 4);
  const r = Math.max(el.size * 0.4, near.reduce((a, b) => a + b, 0) / Math.max(1, near.length));
  const hairs = Math.max(4, Math.min(9, Math.round((2 * r) / (el.size * 0.3))));
  // the tail as a smooth line (a quick flick has only a few touch points)
  const tail = upsample(pts.slice(Math.max(0, s - 1) * 3), Math.max(1, el.size * 0.35));
  const m = tail.length;
  if (m < 4) return whole();
  // the same hairs for the same stroke every time it is drawn
  let seed = (Math.round(pts[0] * 7 + pts[1] * 13) ^ n) >>> 0 || 1;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let h = 0; h < hairs; h++) {
    const off = ((h + 0.5) / hairs - 0.5) * 2 * r * 0.85;
    // outer hairs run out of ink first
    const edge = Math.abs((h + 0.5) / hairs - 0.5) * 2;
    const end = Math.max(3, Math.round((m - 1) * (0.5 + 0.5 * rnd()) * (1 - 0.25 * edge)));
    // a hair may break off for a moment (streaks of paper inside the stroke)
    const gaps: [number, number][] = [];
    for (let g = 0; g < 3; g++) {
      if (rnd() < 0.4) continue;
      const g0 = Math.round(end * (0.25 + 0.6 * rnd()));
      gaps.push([g0, g0 + Math.max(2, Math.round(m * (0.04 + 0.06 * rnd())))]);
    }
    const piece: number[] = [];
    const flush = () => {
      if (piece.length >= 9) {
        addOutline(path, getStroke(piece.reduce<number[][]>((o, v, i) => (i % 3 ? o : [...o, [v, piece[i + 1], piece[i + 2]]]), []), { size: ((2 * r) / hairs) * 1.1, thinning: 0.6, smoothing: 0.5, streamline: 0.2, simulatePressure: false, last: true, start: { cap: true, taper: el.size * 1.2 }, end: { taper: el.size * 3, cap: true } }));
      }
      piece.length = 0;
    };
    for (let i = 0; i <= end; i++) {
      if (gaps.some(([a, b]) => i >= a && i < b)) {
        flush();
        continue;
      }
      const a = tail[Math.max(0, i - 1)], c = tail[Math.min(m - 1, i + 1)];
      const dx = c[0] - a[0], dy = c[1] - a[1];
      const len = Math.hypot(dx, dy) || 1;
      const t = i / Math.max(1, end);
      const k = off * (1 - 0.3 * t); // the hairs draw together towards the brush's point
      piece.push(tail[i][0] - (dy / len) * k, tail[i][1] + (dx / len) * k, 0.95 - 0.7 * t);
    }
    flush();
  }
  return path;
}

export function freehandPath(pts: number[], el: Pick<PathEl, 'style' | 'size' | 'sim'>, last: boolean): Path2D {
  if (el.style === 'calligraphy') return calligraphyPath(pts, el.size);
  if (el.style === 'inkbrush' && last) return inkBrushPath(pts, el);
  return outlineToPath(getStroke(upsample(pts, Math.max(1.5, el.size * 0.7)), freehandOptions(el, last)));
}

/**
 * Fill in points along a smooth (Catmull-Rom) curve where the input is
 * sparse. Touch frames on boards report few points, so fast writing would
 * otherwise come out with corners; this keeps every letter round.
 */
function upsample(pts: number[], step: number): number[][] {
  const n = pts.length / 3;
  const out: number[][] = [];
  const P = (i: number) => {
    const k = Math.max(0, Math.min(n - 1, i)) * 3;
    return [pts[k], pts[k + 1], pts[k + 2]];
  };
  for (let i = 0; i < n; i++) {
    const p1 = P(i);
    out.push(p1);
    if (i === n - 1) break;
    const p2 = P(i + 1);
    const d = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
    const m = Math.min(12, Math.floor(d / step));
    if (m < 1) continue;
    const p0 = P(i - 1), p3 = P(i + 2);
    for (let j = 1; j <= m; j++) {
      const t = j / (m + 1), t2 = t * t, t3 = t2 * t;
      const cr = (a: number, b: number, c: number, e: number) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - e) * t2 + (-a + 3 * b - 3 * c + e) * t3);
      out.push([cr(p0[0], p1[0], p2[0], p3[0]), cr(p0[1], p1[1], p2[1], p3[1]), p1[2] + (p2[2] - p1[2]) * t]);
    }
  }
  return out;
}

/**
 * While a PDF is being made (io/pdfvector.ts), stroke outlines are recorded
 * as vector paths instead of browser paths; the caches are left alone then.
 */
let pathMaker: (() => Path2D) | null = null;
export function withPathMaker<T>(make: () => Path2D, fn: () => T): T {
  const prev = pathMaker;
  pathMaker = make;
  try {
    return fn();
  } finally {
    pathMaker = prev;
  }
}
function newPath(): Path2D {
  return pathMaker ? pathMaker() : new Path2D();
}

const pathCache = new WeakMap<PathEl, Path2D>();

function shapePath(el: PathEl): Path2D {
  const p = newPath();
  const pts = el.pts;
  p.moveTo(pts[0], pts[1]);
  for (let i = 3; i < pts.length; i += 3) p.lineTo(pts[i], pts[i + 1]);
  if (el.closed) p.closePath();
  return p;
}

function getPath(el: PathEl): Path2D {
  let p = pathMaker ? undefined : pathCache.get(el);
  if (!p) {
    p = el.style === 'shape' ? shapePath(el) : isMarker(el) ? markerPath(el.pts) : freehandPath(el.pts, el, true);
    if (!pathMaker) pathCache.set(el, p);
  }
  return p;
}

// ---------------------------------------------------------------------------
// Images

const images = new Map<string, HTMLImageElement>();
let onAssetLoad: (src?: string) => void = () => {};

/** `fn` gets the picture that has come in (none: several may have). */
export function setAssetLoadCallback(fn: (src?: string) => void): void {
  onAssetLoad = fn;
}

/** Pictures that are made on demand: pages of a kept PDF (`pdfp:…`) and stored pictures (`asset:…`). */
let lazyLoader: ((src: string, early: (url: string) => void) => Promise<string | null>) | null = null;
/** Quick small pictures shown until the sharp one is ready (a book page appears at once, then sharpens). */
const lows = new Map<string, HTMLImageElement>();
export function setLazyImageLoader(fn: (src: string, early: (url: string) => void) => Promise<string | null>): void {
  lazyLoader = fn;
}

/** Forget pictures that are no longer on any page (keeps memory small on long days). */
/**
 * Wait until the pictures on a page can be drawn (they are fetched from the
 * device when first needed). True if all are ready within `maxMs`.
 */
export async function imagesReady(p: { els: El[] }, maxMs = 12_000): Promise<boolean> {
  const imgs = p.els.filter((e): e is El & { type: 'image' } => e.type === 'image').map((e) => getImage(e.src));
  const t0 = performance.now();
  while (imgs.some((i) => !(i.complete && i.naturalWidth)) && performance.now() - t0 < maxMs) await new Promise((r) => setTimeout(r, 60));
  return imgs.every((i) => i.complete && i.naturalWidth);
}

/** How many pictures are held (decoded) right now (for the long-lesson test). */
export function imageCacheSize(): number {
  return images.size;
}

/** Let go of one picture (it is fetched again if it is ever needed). */
export function forgetImage(src: string): void {
  lows.delete(src);
  const img = images.get(src);
  if (!img) return;
  img.onload = null;
  if (img.src.startsWith('blob:')) URL.revokeObjectURL(img.src);
  img.src = '';
  images.delete(src);
}

/** Fetch these pictures again and draw the board (a missing PDF was put back). */
export function reloadImages(srcs: string[]): void {
  srcs.forEach(forgetImage);
  onAssetLoad();
}

/** Let go of the pictures not in `keep` (only those `which` picks, if given). */
export function trimImageCache(keep: Set<string>, which?: (src: string) => boolean): number {
  let freed = 0;
  for (const [src, img] of images) {
    if (keep.has(src) || (which && !which(src))) continue;
    lows.delete(src);
    img.onload = null;
    if (img.src.startsWith('blob:')) URL.revokeObjectURL(img.src);
    img.src = '';
    images.delete(src);
    freed++;
  }
  return freed;
}

export function getImage(src: string): HTMLImageElement {
  let img = images.get(src);
  if (!img) {
    img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      lows.delete(src);
      onAssetLoad(src);
    };
    images.set(src, img);
    if (src.startsWith('pdfp:') || src.startsWith('asset:')) {
      const mine = img;
      const early = (url: string) => {
        if (images.get(src) !== mine || (mine.complete && mine.naturalWidth)) return;
        const lo = new Image();
        lo.decoding = 'async';
        lo.onload = () => images.get(src) === mine && !mine.naturalWidth && onAssetLoad(src);
        lo.src = url;
        lows.set(src, lo);
      };
      void lazyLoader?.(src, early).then((url) => {
        if (url && images.get(src) === mine) mine.src = url;
        else if (url) URL.revokeObjectURL(url);
      });
    } else img.src = src;
  }
  return img;
}


// ---------------------------------------------------------------------------
// Element drawing (ctx is already in world coordinates)

function drawArrowHead(ctx: CanvasRenderingContext2D, x1: number, y1: number, x2: number, y2: number, size: number): void {
  const a = Math.atan2(y2 - y1, x2 - x1);
  const len = Math.max(10, size * 4);
  ctx.beginPath();
  ctx.moveTo(x2 + Math.cos(a) * size * 0.5, y2 + Math.sin(a) * size * 0.5);
  ctx.lineTo(x2 - Math.cos(a - 0.45) * len, y2 - Math.sin(a - 0.45) * len);
  ctx.lineTo(x2 - Math.cos(a + 0.45) * len, y2 - Math.sin(a + 0.45) * len);
  ctx.closePath();
  ctx.fill();
}

const regionCache = new WeakMap<PathEl, Path2D>();
/** Outline + holes of a paint-bucket fill, as one path. */
function regionPath(el: PathEl): Path2D {
  let p = pathMaker ? undefined : regionCache.get(el);
  if (p) return p;
  p = newPath();
  for (const [ring, stride] of [[el.pts, 3], ...(el.rings ?? []).map((r) => [r, 2] as const)] as [number[], number][]) {
    for (let i = 0; i < ring.length; i += stride) (i ? p.lineTo : p.moveTo).call(p, ring[i], ring[i + 1]);
    p.closePath();
  }
  if (!pathMaker) regionCache.set(el, p);
  return p;
}

export function drawPathEl(ctx: CanvasRenderingContext2D, el: PathEl): void {
  ctx.globalAlpha = styleAlpha(el.style) * el.opacity;
  if (el.region) {
    if (el.fill) {
      ctx.fillStyle = el.fill;
      ctx.fill(regionPath(el), 'evenodd');
    }
    ctx.globalAlpha = 1;
    return;
  }
  if (el.style === 'shape') {
    const p = getPath(el);
    if (el.fill && el.closed) {
      ctx.fillStyle = el.fill;
      ctx.fill(p);
    }
    ctx.strokeStyle = el.color;
    ctx.lineWidth = el.size;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    if (el.dash) ctx.setLineDash([el.size * 3, el.size * 2.5]);
    ctx.stroke(p);
    if (el.dash) ctx.setLineDash([]);
    if (el.arrow) {
      ctx.fillStyle = el.color;
      const n = el.pts.length;
      drawArrowHead(ctx, el.pts[n - 6], el.pts[n - 5], el.pts[n - 3], el.pts[n - 2], el.size);
      if (el.arrow === 2) drawArrowHead(ctx, el.pts[3], el.pts[4], el.pts[0], el.pts[1], el.size);
    }
  } else {
    // A filled freehand drawing: colour the area it encloses, under the ink.
    if (el.fill) {
      ctx.fillStyle = el.fill;
      ctx.fill(fillPath(el));
    }
    if (isMarker(el)) {
      // Pen (finger, board touch or stylus): an even line exactly along the hand.
      const look = lineLook(ctx, el.style, el.color, el.size);
      ctx.strokeStyle = look.stroke;
      ctx.lineWidth = look.width;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.stroke(getPath(el));
    } else {
      ctx.fillStyle = el.color;
      ctx.fill(getPath(el));
    }
  }
  ctx.globalAlpha = 1;
}

/**
 * The pen draws a clean, even line exactly along the hand, with a finger,
 * mouse, board touch or a stylus (Apple Pencil): crisp like a fine pen
 * instead of a paint-like pressure blob, and drawn bit by bit while
 * writing (smooth on every device).
 */
export function isMarker(el: Pick<PathEl, 'style' | 'sim'>): boolean {
  return el.style === 'pen' || el.style === 'fineliner' || el.style === 'pencil' || el.style === 'crayon';
}

/** Width factor and grain (0 = smooth) of the even-line pens. */
const LINE_LOOK: Record<string, [number, number]> = { pen: [1, 0], fineliner: [0.55, 0], pencil: [0.95, 0.5], crayon: [1.6, 0.8] };
/** Opacity of the see-through pens (filled strokes). */
export function styleAlpha(style: string): number {
  return style === 'highlighter' ? 0.38 : style === 'marker' ? 0.78 : style === 'watercolor' ? 0.42 : 1;
}
const grainCache = new Map<string, CanvasPattern>();
/** A speckled tile in the pen colour (pencil / crayon texture); plain colour where patterns do not exist (PDF export). */
function grainFill(ctx: CanvasRenderingContext2D, color: string, grain: number): string | CanvasPattern {
  if (!grain || typeof ctx.createPattern !== 'function') return color;
  const key = color + grain;
  let pat = grainCache.get(key);
  if (!pat) {
    const c = document.createElement('canvas');
    c.width = c.height = 48;
    const g = c.getContext('2d');
    if (!g) return color;
    g.fillStyle = color;
    let s = 7;
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    g.globalAlpha = 1 - grain * 0.35;
    g.fillRect(0, 0, 48, 48);
    g.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < 48 * 48 * grain * 0.5; i++) {
      g.globalAlpha = 0.5 + rnd() * 0.5;
      g.fillRect(Math.floor(rnd() * 48), Math.floor(rnd() * 48), 1, 1);
    }
    pat = ctx.createPattern(c, 'repeat') ?? undefined;
    if (!pat) return color;
    grainCache.set(key, pat);
  }
  return pat;
}
/** Colour and width an even-line pen draws with (shared by the wet layer, the redraw and the export). */
export function lineLook(ctx: CanvasRenderingContext2D, style: string, color: string, size: number): { stroke: string | CanvasPattern; width: number } {
  const [w, grain] = LINE_LOOK[style] ?? LINE_LOOK.pen;
  return { stroke: grainFill(ctx, color, grain), width: size * w };
}

/**
 * Point i of a marker line, steadied: pulled a quarter of the way towards the middle of its two neighbours, which
 * takes the pen's and the screen's jitter out of the line (owner, 2026-12-17: thick writing looked lumpy next to
 * other note apps). A point where the line turns sharply (more than 60 degrees, the tip of a V, a letter's corner)
 * is kept exactly where it was written. Depends only on points i-1..i+1, so it is final once point i+1 exists.
 */
function steadyPt(pts: number[], i: number, n: number): [number, number] {
  const x = pts[i * 3], y = pts[i * 3 + 1];
  if (i <= 0 || i >= n - 1) return [x, y];
  const ax = pts[i * 3 - 3], ay = pts[i * 3 - 2], cx = pts[i * 3 + 3], cy = pts[i * 3 + 4];
  const ux = x - ax, uy = y - ay, vx = cx - x, vy = cy - y;
  const l = Math.hypot(ux, uy) * Math.hypot(vx, vy);
  if (l < 1e-12) return [x, y];
  const cos = (ux * vx + uy * vy) / l;
  const w = 0.25 * Math.max(0, Math.min(1, (cos - 0.5) / 0.4));
  return [x + w * (ax + cx - 2 * x), y + w * (ay + cy - 2 * y)];
}

/**
 * One piece of a marker line, from point i to point i+1, as a smooth curve through the steadied points (a
 * centripetal Catmull-Rom spline, as a cubic Bezier): it bends evenly between sparse tablet samples, where the old
 * midpoint curves made flat bits with bends, and never overshoots or loops at uneven spacing. `n` is how many points
 * count as written (the wet layer passes all it has). Shared by the wet layer, the redraw and the PDF, so nothing
 * shifts when the pen lifts. Final once point i+3 exists. Returns [c1x, c1y, c2x, c2y, x, y].
 */
export function splinePiece(pts: number[], i: number, n = pts.length / 3): [number, number, number, number, number, number] {
  const [x1, y1] = steadyPt(pts, i, n), [x2, y2] = steadyPt(pts, i + 1, n);
  const d2 = Math.hypot(x2 - x1, y2 - y1), r2 = Math.sqrt(d2);
  let c1x = x1 + (x2 - x1) / 3, c1y = y1 + (y2 - y1) / 3, c2x = x2 - (x2 - x1) / 3, c2y = y2 - (y2 - y1) / 3;
  if (d2 > 1e-9 && i > 0) {
    const [x0, y0] = steadyPt(pts, i - 1, n), d1 = Math.hypot(x1 - x0, y1 - y0), r1 = Math.sqrt(d1);
    if (d1 > 1e-9) {
      const k = 3 * r1 * (r1 + r2), m = 2 * d1 + 3 * r1 * r2 + d2;
      c1x = (d1 * x2 - d2 * x0 + m * x1) / k;
      c1y = (d1 * y2 - d2 * y0 + m * y1) / k;
    }
  }
  if (d2 > 1e-9 && i + 2 < n) {
    const [x3, y3] = steadyPt(pts, i + 2, n), d3 = Math.hypot(x3 - x2, y3 - y2), r3 = Math.sqrt(d3);
    if (d3 > 1e-9) {
      const k = 3 * r3 * (r3 + r2), m = 2 * d3 + 3 * r3 * r2 + d2;
      c2x = (d3 * x1 - d2 * x3 + m * x2) / k;
      c2y = (d3 * y1 - d2 * y3 + m * y2) / k;
    }
  }
  return [c1x, c1y, c2x, c2y, x2, y2];
}

/** The centre line of a marker stroke, from its first point up to point `upto` (default: the whole line). */
export function markerPath(pts: number[], upto = pts.length / 3 - 1): Path2D {
  const p = newPath();
  const n = pts.length / 3;
  if (n === 0) return p;
  p.moveTo(pts[0], pts[1]);
  if (n === 1) {
    p.lineTo(pts[0] + 0.01, pts[1]);
    return p;
  }
  for (let i = 0; i < upto; i++) {
    const [a, b, c, d, x, y] = splinePiece(pts, i, n);
    p.bezierCurveTo(a, b, c, d, x, y);
  }
  return p;
}

const fillCache = new WeakMap<PathEl, Path2D>();

/** The area inside a hand-drawn stroke (its line, closed back to the start). */
function fillPath(el: PathEl): Path2D {
  let p = pathMaker ? undefined : fillCache.get(el);
  if (!p) {
    p = newPath();
    const pts = el.pts;
    p.moveTo(pts[0], pts[1]);
    for (let i = 3; i < pts.length; i += 3) p.lineTo(pts[i], pts[i + 1]);
    p.closePath();
    if (!pathMaker) fillCache.set(el, p);
  }
  return p;
}

function wrapText(ctx: CanvasRenderingContext2D, text: string, maxW: number): string[] {
  const out: string[] = [];
  for (const para of text.split('\n')) {
    if (!para) {
      out.push('');
      continue;
    }
    let line = '';
    for (const word of para.split(/(\s+)/)) {
      const test = line + word;
      if (line && ctx.measureText(test).width > maxW) {
        out.push(line.trimEnd());
        line = word.trimStart();
      } else line = test;
    }
    out.push(line);
  }
  return out;
}

const FAMILY: Record<string, string> = {
  orbitron: '"Orbitron", "Exo 2", system-ui, sans-serif',
  exo: '"Exo 2", "Inter", system-ui, sans-serif',
};

export function textFont(el: Pick<TextEl, 'fontSize' | 'bold'> & { font?: TextEl['font'] }): string {
  const fam = (el.font && FAMILY[el.font]) || '"Inter", "Noto Sans", "Noto Sans Devanagari", system-ui, sans-serif';
  return `${el.bold ? '700' : '500'} ${el.fontSize}px ${fam}`;
}

let measureCtx: CanvasRenderingContext2D | null = null;

function drawText(ctx: CanvasRenderingContext2D, el: TextEl): void {
  if (el.bg) {
    ctx.fillStyle = el.bg;
    ctx.shadowColor = 'rgba(0,0,0,0.18)';
    ctx.shadowBlur = 12;
    ctx.shadowOffsetY = 4;
    roundRect(ctx, 0, 0, el.w, el.h, 6);
    ctx.fill();
    ctx.shadowColor = 'transparent';
  }
  ctx.font = textFont(el);
  ctx.fillStyle = el.color;
  ctx.textBaseline = 'top';
  ctx.textAlign = 'left'; // never inherit another alignment from whoever drew before
  const pad = el.bg ? el.fontSize * 0.5 : 0;
  const lines = wrapText(ctx, el.text, el.w - pad * 2 + 1);
  const lh = el.fontSize * 1.3;
  lines.forEach((l, i) => ctx.fillText(l, pad, pad + i * lh));
}

/** Measure a text element's natural size (auto width up to maxW). */
export function measureText(text: string, fontSize: number, bold: boolean, maxW: number, padded: boolean, font?: TextEl['font']): { w: number; h: number } {
  // One shared canvas: measuring is called a lot (graph labels).
  const c = (measureCtx ??= document.createElement('canvas').getContext('2d')!);
  c.font = textFont({ fontSize, bold, font });
  const pad = padded ? fontSize * 0.5 : 0;
  let w = 0;
  for (const l of text.split('\n')) w = Math.max(w, c.measureText(l).width);
  w = Math.min(maxW, Math.max(fontSize, w)) + pad * 2 + 2;
  const lines = wrapText(c, text, w - pad * 2 + 1);
  return { w, h: lines.length * fontSize * 1.3 + pad * 2 };
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

function drawTable(ctx: CanvasRenderingContext2D, el: TableEl): void {
  const { rows, cols, w, h } = el;
  const cw = w / cols, rh = h / rows;
  const lines = el.lines ?? 'all';
  const rad = el.round ? Math.min(rh * 0.35, el.fontSize * 0.7, w / 4, h / 4) : 0;
  const frame = () => {
    ctx.beginPath();
    if (rad && ctx.roundRect) ctx.roundRect(0, 0, w, h, rad);
    else ctx.rect(0, 0, w, h);
  };
  // Fills (inside the rounded frame).
  ctx.save();
  frame();
  ctx.clip();
  if (el.fill) {
    ctx.fillStyle = el.fill;
    ctx.fillRect(0, 0, w, h);
  }
  const first = el.header ? 1 : 0;
  if (el.stripes && el.stripe) {
    ctx.fillStyle = el.stripe;
    for (let r = first + 1; r < rows; r += 2) ctx.fillRect(0, r * rh, w, rh);
  }
  if (el.firstCol && el.colFill) {
    ctx.fillStyle = el.colFill;
    ctx.fillRect(0, first * rh, cw, h - first * rh);
  }
  if (el.header && el.headerFill && el.headerFill !== 'transparent') {
    ctx.fillStyle = el.headerFill;
    ctx.fillRect(0, 0, w, rh);
  }
  ctx.restore();
  // Lines.
  ctx.strokeStyle = el.lineColor ?? el.color;
  ctx.lineWidth = Math.max(1.5, el.fontSize / 14);
  ctx.beginPath();
  if (lines === 'all' || lines === 'rows') {
    for (let r = 1; r < rows; r++) {
      ctx.moveTo(0, r * rh);
      ctx.lineTo(w, r * rh);
    }
  } else if (lines === 'outer' && el.header && rows > 1) {
    ctx.moveTo(0, rh);
    ctx.lineTo(w, rh);
  }
  if (lines === 'all') {
    for (let c = 1; c < cols; c++) {
      ctx.moveTo(c * cw, 0);
      ctx.lineTo(c * cw, h);
    }
  }
  ctx.stroke();
  if (lines === 'all' || lines === 'outer') {
    frame();
    ctx.stroke();
  } else if (lines === 'rows') {
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(w, 0);
    ctx.moveTo(0, h);
    ctx.lineTo(w, h);
    ctx.stroke();
  }
  // Text.
  const left = el.align === 'left';
  ctx.textAlign = left ? 'left' : 'center';
  ctx.textBaseline = 'middle';
  const pad = el.fontSize * 0.3;
  for (let r = 0; r < rows; r++) {
    const head = el.header && r === 0;
    for (let c = 0; c < cols; c++) {
      const text = el.cells[r]?.[c] ?? '';
      if (!text) continue;
      ctx.font = textFont({ fontSize: el.fontSize, bold: head || (!!el.firstCol && c === 0) });
      ctx.fillStyle = head ? (el.headerText ?? el.color) : el.color;
      const lines2 = wrapText(ctx, text, cw - pad * 2);
      const lh = el.fontSize * 1.25;
      const maxLines = Math.max(1, Math.floor((rh - pad) / lh));
      const shown = lines2.slice(0, maxLines);
      const y0 = r * rh + rh / 2 - ((shown.length - 1) * lh) / 2;
      ctx.save();
      ctx.beginPath();
      ctx.rect(c * cw, r * rh, cw, rh);
      ctx.clip();
      const x = left ? c * cw + pad * 1.6 : c * cw + cw / 2;
      shown.forEach((l, k) => ctx.fillText(l, x, y0 + k * lh));
      ctx.restore();
    }
  }
  ctx.textAlign = 'left';
}

/** A strip of tape over an answer (owner, 29 Nov: nicer, in teal by default): torn little teeth at both ends, a soft
 *  shadow, a light sheen on top, faint stripes, and an eye-with-a-slash in the middle so the class knows something is
 *  hidden. Opened, it leaves only a dashed outline (tap again to hide), so nothing sits on the answer. */
function drawTape(ctx: CanvasRenderingContext2D, el: TapeEl): void {
  const { w, h } = el;
  const teeth = 4, tw = Math.min(6, h / 6);
  const outline = () => {
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(w, 0);
    for (let i = 1; i <= teeth; i++) ctx.lineTo(w - (i % 2 ? tw : 0), (h * i) / teeth); // torn right end
    ctx.lineTo(0, h);
    for (let i = teeth - 1; i >= 0; i--) ctx.lineTo(i % 2 ? tw : 0, (h * i) / teeth); // torn left end
    ctx.closePath();
  };
  const eye = () => {
    if (w < h * 1.6) return;
    const cx = w / 2, cy = h / 2, rx = h * 0.24, ry = h * 0.14;
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.92)';
    ctx.fillStyle = ctx.strokeStyle;
    ctx.lineWidth = Math.max(1.5, h * 0.05);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, ry * 0.55, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(cx - rx * 0.95, cy + ry * 1.5);
    ctx.lineTo(cx + rx * 0.95, cy - ry * 1.5);
    ctx.stroke();
    ctx.restore();
  };
  outline();
  if (el.open) {
    ctx.strokeStyle = el.color;
    ctx.globalAlpha = 0.6;
    ctx.lineWidth = 2;
    ctx.setLineDash([8, 6]);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.globalAlpha = 1;
    return;
  }
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.28)';
  ctx.shadowBlur = 8;
  ctx.shadowOffsetY = 3;
  ctx.fillStyle = el.color;
  ctx.fill();
  ctx.restore();
  ctx.save();
  outline();
  ctx.clip();
  // a light sheen on the upper half and a slightly darker lower edge, so it reads as a strip of real tape
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, 'rgba(255,255,255,0.28)');
  g.addColorStop(0.5, 'rgba(255,255,255,0.04)');
  g.addColorStop(1, 'rgba(0,0,0,0.12)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = 'rgba(255,255,255,0.12)';
  ctx.lineWidth = 6;
  ctx.beginPath();
  for (let x = -h; x < w + h; x += 22) {
    ctx.moveTo(x, h);
    ctx.lineTo(x + h, 0);
  }
  ctx.stroke();
  ctx.restore();
  eye();
}

function drawBox(ctx: CanvasRenderingContext2D, el: BoxEl): void {
  ctx.save();
  ctx.translate(el.x + el.w / 2, el.y + el.h / 2);
  if (el.rot) ctx.rotate(el.rot);
  ctx.translate(-el.w / 2, -el.h / 2);
  switch (el.type) {
    case 'text':
      drawText(ctx, el);
      break;
    case 'table':
      drawTable(ctx, el);
      break;
    case 'tape':
      drawTape(ctx, el);
      break;
    case 'image': {
      const main = getImage(el.src), low = lows.get(el.src);
      const img = main.complete && main.naturalWidth ? main : low?.complete && low.naturalWidth ? low : main;
      // A book page lies on the board like a sheet of paper: a soft shadow
      // under it and a fine edge (four faint rectangles: cheap to draw).
      // A file's page (PDF / picture page) is drawn as it is: no shadow or edge line around it (they showed as lines
      // round dark pages, and in saved PDFs).
      const sheet = !!el.locked;
      if (img.complete && img.naturalWidth) {
        const c = el.crop;
        if (c) ctx.drawImage(img, c.x * img.naturalWidth, c.y * img.naturalHeight, c.w * img.naturalWidth, c.h * img.naturalHeight, 0, 0, el.w, el.h);
        else ctx.drawImage(img, 0, 0, el.w, el.h);
      }
      else {
        // Not drawn yet: clean white paper (book page) or a soft placeholder.
        ctx.fillStyle = sheet ? '#ffffff' : '#e2e8f0';
        ctx.fillRect(0, 0, el.w, el.h);
      }
      break;
    }
  }
  ctx.restore();
}

export function drawEl(ctx: CanvasRenderingContext2D, el: El): void {
  if (el.type === 'path') drawPathEl(ctx, el);
  else drawBox(ctx, el);
}

/** Draw a list of elements, culled against the visible world rect. */
export function drawEls(ctx: CanvasRenderingContext2D, els: El[], view: Rect | null, skip?: Set<string>): void {
  for (const el of els) {
    if (skip?.has(el.id)) continue;
    if (view && !rectsIntersect(bbox(el), view)) continue;
    drawEl(ctx, el);
  }
}

// ---------------------------------------------------------------------------
// Backgrounds (drawn in screen space, aligned to world)

export function isDarkColor(hex: string): boolean {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!m) return false;
  const n = parseInt(m[1], 16);
  const r = n >> 16, g = (n >> 8) & 255, b = n & 255;
  return 0.299 * r + 0.587 * g + 0.114 * b < 128;
}

/**
 * Board background. With `page`, the area around the page is shaded and the
 * page itself is drawn as a clear rectangle with an edge, so it is obvious
 * where the board ends.
 */
export function drawBackground(ctx: CanvasRenderingContext2D, bg: string, pattern: BgPattern, cam: Camera, w: number, h: number, page?: Rect): void {
  if (!page) return drawSurface(ctx, bg, pattern, cam, w, h);
  const dark = isDarkColor(bg);
  ctx.fillStyle = dark ? '#161616' : '#c9ccd1';
  ctx.fillRect(0, 0, w, h);
  const px = (page.x - cam.x) * cam.z, py = (page.y - cam.y) * cam.z;
  const pw = page.w * cam.z, ph = page.h * cam.z;
  ctx.save();
  ctx.beginPath();
  ctx.rect(px, py, pw, ph);
  ctx.clip();
  drawSurface(ctx, bg, pattern, cam, w, h);
  ctx.restore();
}

function drawSurface(ctx: CanvasRenderingContext2D, bg: string, pattern: BgPattern, cam: Camera, w: number, h: number): void {
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);
  if (pattern === 'none') return;
  const dark = isDarkColor(bg);
  const minor = dark ? 'rgba(255,255,255,0.10)' : 'rgba(15,23,42,0.08)';
  const accent = dark ? 'rgba(248,113,113,0.55)' : 'rgba(220,38,38,0.45)';
  const blue = dark ? 'rgba(147,197,253,0.45)' : 'rgba(37,99,235,0.35)';
  const z = cam.z;
  const toSx = (x: number) => (x - cam.x) * z;
  const toSy = (y: number) => (y - cam.y) * z;
  const wx0 = cam.x, wy0 = cam.y, wx1 = cam.x + w / z, wy1 = cam.y + h / z;

  const hLines = (step: number, color: string, width = 1) => {
    if (step * z < 5) return;
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    for (let y = Math.floor(wy0 / step) * step; y <= wy1; y += step) {
      const sy = Math.round(toSy(y)) + 0.5;
      ctx.moveTo(0, sy);
      ctx.lineTo(w, sy);
    }
    ctx.stroke();
  };
  const vLines = (step: number, color: string, width = 1) => {
    if (step * z < 5) return;
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    for (let x = Math.floor(wx0 / step) * step; x <= wx1; x += step) {
      const sx = Math.round(toSx(x)) + 0.5;
      ctx.moveTo(sx, 0);
      ctx.lineTo(sx, h);
    }
    ctx.stroke();
  };

  switch (pattern) {
    case 'grid':
      hLines(40, minor);
      vLines(40, minor);
      break;
    case 'lines':
      hLines(44, blue);
      ctx.strokeStyle = accent;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(toSx(-60), 0);
      ctx.lineTo(toSx(-60), h);
      ctx.stroke();
      break;
    case 'fourline': {
      // English handwriting practice: 4 lines per row (red base line).
      const gap = 18, row = gap * 3 + 40;
      if (gap * z < 3) return;
      for (let y = Math.floor(wy0 / row) * row; y <= wy1; y += row) {
        for (let k = 0; k < 4; k++) {
          ctx.strokeStyle = k === 2 ? accent : blue;
          ctx.lineWidth = k === 2 ? 1.6 : 1;
          ctx.setLineDash(k === 1 ? [6, 5] : []);
          const sy = Math.round(toSy(y + k * gap)) + 0.5;
          ctx.beginPath();
          ctx.moveTo(0, sy);
          ctx.lineTo(w, sy);
          ctx.stroke();
        }
      }
      ctx.setLineDash([]);
      break;
    }
    case 'dots': {
      const step = 40;
      if (step * z < 8) return;
      ctx.fillStyle = dark ? 'rgba(255,255,255,0.32)' : 'rgba(15,23,42,0.28)';
      const r = Math.max(1, Math.min(2.2, 1.6 * z));
      for (let y = Math.floor(wy0 / step) * step; y <= wy1; y += step) {
        const sy = toSy(y);
        for (let x = Math.floor(wx0 / step) * step; x <= wx1; x += step) ctx.fillRect(toSx(x) - r / 2, sy - r / 2, r, r);
      }
      break;
    }
    case 'graph':
      // Maths graph paper: fine squares with a stronger line every 5.
      hLines(20, dark ? 'rgba(255,255,255,0.06)' : 'rgba(15,23,42,0.06)');
      vLines(20, dark ? 'rgba(255,255,255,0.06)' : 'rgba(15,23,42,0.06)');
      hLines(100, dark ? 'rgba(147,197,253,0.30)' : 'rgba(37,99,235,0.25)');
      vLines(100, dark ? 'rgba(147,197,253,0.30)' : 'rgba(37,99,235,0.25)');
      break;
    case 'music': {
      // Music staves: 5 lines, then a gap.
      const gap = 14, row = gap * 4 + 70;
      if (gap * z < 3) return;
      ctx.strokeStyle = dark ? 'rgba(255,255,255,0.32)' : 'rgba(15,23,42,0.35)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let y = Math.floor(wy0 / row) * row + 50; y <= wy1; y += row) {
        for (let k = 0; k < 5; k++) {
          const sy = Math.round(toSy(y + k * gap)) + 0.5;
          ctx.moveTo(0, sy);
          ctx.lineTo(w, sy);
        }
      }
      ctx.stroke();
      break;
    }
    case 'cornell': {
      // Cornell notes: cue column on the left, summary box at the bottom.
      hLines(44, minor);
      ctx.strokeStyle = accent;
      ctx.lineWidth = 2;
      ctx.beginPath();
      const sumY = PAGE.h * 0.8;
      ctx.moveTo(toSx(420), toSy(0));
      ctx.lineTo(toSx(420), toSy(sumY));
      ctx.moveTo(toSx(0), toSy(sumY));
      ctx.lineTo(toSx(PAGE.w), toSy(sumY));
      ctx.stroke();
      break;
    }
  }
}

// ---------------------------------------------------------------------------
// Off-screen rendering of a whole page (thumbnails, export)

export function contentBounds(els: El[]): Rect | null {
  if (!els.length) return null;
  let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
  for (const e of els) {
    const b = bbox(e);
    x1 = Math.min(x1, b.x);
    y1 = Math.min(y1, b.y);
    x2 = Math.max(x2, b.x + b.w);
    y2 = Math.max(y2, b.y + b.h);
  }
  return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
}

/** The part of a page worth showing: the page itself plus anything written beyond it. */
/**
 * A page that is a file's page (a PDF or picture page lying on it) with everything else written on it: exactly that
 * page, in the file's own shape, so a saved PDF, a thumbnail or a cover shows the page as the file had it (not inside
 * a page of another shape with a band of board around it). Null when something lies outside it.
 */
function filePage(els: El[], PAGE: Rect): Rect | null {
  let base: (El & { type: 'image' }) | null = null;
  for (const e of els) if (e.type === 'image' && e.locked && !e.rot && (!base || e.w * e.h > base.w * base.h)) base = e;
  if (!base || base.w * base.h < PAGE.w * PAGE.h * 0.3) return null;
  const r = { x: base.x, y: base.y, w: base.w, h: base.h }, tol = 2;
  for (const e of els) {
    if (e === base) continue;
    const b = bbox(e);
    if (b.x < r.x - tol || b.y < r.y - tol || b.x + b.w > r.x + r.w + tol || b.y + b.h > r.y + r.h + tol) return null;
  }
  return r;
}

/** `base`: that page's own rectangle (pages can have their own shape; the open page's by default). */
export function pageRegion(els: El[], base: Rect = PAGE): Rect {
  const PAGE = base;
  const b = contentBounds(els);
  if (!b) return { ...PAGE };
  const file = filePage(els, PAGE);
  if (file) return file;
  // a margin only on a side where something was written beyond the page (a page filled edge to edge by its PDF page
  // got a band of board colour all round)
  const pad = 24;
  const x1 = b.x < PAGE.x - 0.5 ? b.x - pad : PAGE.x, y1 = b.y < PAGE.y - 0.5 ? b.y - pad : PAGE.y;
  const x2 = b.x + b.w > PAGE.x + PAGE.w + 0.5 ? b.x + b.w + pad : PAGE.x + PAGE.w, y2 = b.y + b.h > PAGE.y + PAGE.h + 0.5 ? b.y + b.h + pad : PAGE.y + PAGE.h;
  return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
}

export function renderRegion(
  page: { bg: string; pattern: BgPattern; els: El[] },
  region: Rect,
  outW: number,
  outH: number,
  canvas: HTMLCanvasElement = document.createElement('canvas'),
): HTMLCanvasElement {
  canvas.width = Math.max(1, Math.round(outW));
  canvas.height = Math.max(1, Math.round(outH));
  const ctx = canvas.getContext('2d')!;
  const z = Math.min(outW / region.w, outH / region.h);
  const cam = { x: region.x - (outW / z - region.w) / 2, y: region.y - (outH / z - region.h) / 2, z };
  drawBackground(ctx, page.bg, page.pattern, cam, canvas.width, canvas.height);
  ctx.setTransform(z, 0, 0, z, -cam.x * z, -cam.y * z);
  drawEls(ctx, page.els, null);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  return canvas;
}
