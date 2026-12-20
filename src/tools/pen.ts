import type { Board, Ptr, Tool } from '../board';
import { bbox, dist, hitTest, InkFilter, pathFromPoints, uid } from '../geometry';
import type { Snapper } from '../instruments';
import { freehandPath, isMarker, lineLook, markerPath, splinePiece, styleAlpha } from '../renderer';
import { recognize } from '../shapes';
import { readableInk, store } from '../store';
import { calmMotion } from '../ui/panel';
import { inkScale } from '../ui/scale';
import { tapeAt, toggleTape } from './tape';
import { fastInkEnd, fastInkStart } from '../io/fastink';
import type { PathEl, PathStyle } from '../types';

interface Live {
  /** Android draws this line ahead of the page (fast ink): where it went down, in window CSS pixels. */
  fast?: [number, number];
  pts: number[];
  style: PathStyle;
  color: string;
  size: number;
  sim: boolean;
  snapper: Snapper | null;
  /** When set, the stroke was converted to a clean shape by holding still. */
  snapped: PathEl | null;
  /** When the shape appeared: for a moment the hand-drawn line fades out under it (0 = no fade). */
  snapAt?: number;
  holdTimer: number;
  lastX: number;
  lastY: number;
  predicted: number[];
  t0: number;
  /** Finger / board-touch pen: drawn bit by bit on the wet-ink layer. */
  marker: boolean;
  /** Last real finger position (the steadied line catches up to it on lift). */
  rawX?: number;
  rawY?: number;
  /** Marker: the smoothed points that will not change any more (the finished line's points, see settle()). */
  sm: number[];
  /** Where the wet line has been drawn up to (the point drawnTo). */
  midX: number;
  midY: number;
  drawnTo: number;
  /** Takes the pen's small jitter out of the line as it is written (see InkFilter); none along a ruler. */
  steady: InkFilter | null;
  /** Time of the last pointer event (the samples in between are spread evenly over the gap). */
  lastT: number;
  /** See-through / swelling pens (not a marker, not along a ruler): drawn whole on the wet layer; how many numbers
   *  of pts (and guessed points) it showed last frame, so an unchanged line is not drawn again. */
  wetN?: number;
}

/** A line drawn whole on the wet-ink layer each frame (the pens whose width or opacity is not even). */
const solid = (l: Live): boolean => !l.marker && !l.snapper && !l.snapped;

/** Where the line drawn up to point i ends (the end of piece i-1, or the first point). */
function lineEnd(P: number[], i: number, n: number): [number, number] {
  if (i <= 0) return [P[0], P[1]];
  const e = splinePiece(P, i - 1, n);
  return [e[4], e[5]];
}

// Hold still this long at the end of a drawing to snap it into a shape.
const HOLD_MS = 550;

export class PenTool implements Tool {
  cursor = 'crosshair';
  private live = new Map<number, Live>();

  constructor(private board: Board) {}

  down(p: Ptr): void {
    if (this.live.size && p.type !== 'pen' && !store.settings.multiWrite) return;
    const t = store.tool;
    const style: PathStyle = t.penStyle;
    const hl = style === 'highlighter';
    // Writing must always show: a black pen on a dark page (or white on a white one) becomes the readable one.
    if (!hl) {
      const ink = readableInk(t.color, store.page.bg);
      if (ink !== t.color) store.setTool({ color: ink });
    }
    const snapper = this.board.instruments.snapAt(p.x, p.y);
    const [x, y] = snapper ? snapper.project(p.x, p.y) : [p.x, p.y];
    const l: Live = {
      pts: [x, y, p.p],
      style,
      color: hl ? t.hlColor : t.color,
      size: (hl ? t.hlSize : t.size) * inkScale(),
      sim: p.type !== 'pen',
      snapper,
      snapped: null,
      holdTimer: 0,
      lastX: x,
      lastY: y,
      predicted: [],
      t0: performance.now(),
      marker: !snapper && isMarker({ style, sim: p.type !== 'pen' }),
      sm: [x, y, p.p],
      midX: x,
      midY: y,
      drawnTo: 0,
      steady: snapper ? null : new InkFilter(this.board.px, 2, 0.3, 6),
      lastT: p.time,
    };
    l.steady?.push(x, y, p.time);
    this.live.set(p.id, l);
    // Android app: Android draws the even pens at once, ahead of the page (src/io/fastink.ts).
    if (!snapper && (style === 'pen' || style === 'fineliner')) {
      const cx = p.sx + this.board.rect.left, cy = p.sy + this.board.rect.top;
      if (fastInkStart(cx, cy, l.size * (style === 'fineliner' ? 0.55 : 1) * this.board.cam.z, l.color)) l.fast = [cx, cy];
    }
    if (l.marker) {
      const pad = this.pad(l);
      this.board.wetFit(x - pad, y - pad, x + pad, y + pad);
      const ctx = this.wetStyle(l);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + 0.01, y);
      ctx.stroke();
    }
    this.armHold(p.id, l);
    this.board.invalidate('overlay');
  }

  private armHold(id: number, l: Live): void {
    clearTimeout(l.holdTimer);
    // Off unless chosen in the menu: on big boards touch events can pause
    // mid-line, and the writing must stay exactly as written.
    if (l.snapper || !store.settings.holdShapes) return;
    l.holdTimer = window.setTimeout(() => {
      if (this.live.get(id) !== l || l.snapped) return;
      // Ignore small marks (letters, dots) so handwriting is never turned into shapes.
      if (!this.bigEnough(l)) return;
      const shape = this.toShape(l);
      if (shape) {
        l.snapped = shape;
        l.snapAt = calmMotion() || document.documentElement.classList.contains('lite') ? 0 : performance.now();
        if (l.fast) fastInkEnd(l.fast[0], l.fast[1], true);
        l.fast = undefined;
        if (l.marker || l.wetN !== undefined) this.board.renderWet();
        navigator.vibrate?.(10);
        this.board.invalidate('overlay');
      }
    }, HOLD_MS);
  }

  private wetStyle(l: Live): CanvasRenderingContext2D {
    const ctx = this.board.wetBegin();
    ctx.globalAlpha = 1;
    const look = lineLook(ctx, l.style, l.color, l.size);
    ctx.strokeStyle = look.stroke;
    ctx.lineWidth = look.width;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    return ctx;
  }

  /**
   * Ink is kept exactly as written (owner, 2026-12-02: "exactly jaisa likhun waise hi aaye"): the finished line has
   * the very points the pen gave (no smoothing pass that rounded letters off), and the wet line is drawn through all
   * of them at once (the smoothing held the last two samples back, a small lag behind the pen).
   */
  private settle(l: Live): void {
    const raw = l.pts;
    for (let i = l.sm.length; i < raw.length; i++) l.sm.push(raw[i]);
  }

  /** Add only the new part of a marker line to the wet layer (cheap per move). */
  private drawWet(l: Live): void {
    this.settle(l);
    const P = l.sm, n = P.length / 3;
    if (n - 1 <= l.drawnTo) return;
    // classroom boards: the wet canvas is only a box around the writing; it grows (and draws it all again) if needed
    let x1 = l.midX, y1 = l.midY, x2 = x1, y2 = y1;
    for (let k = Math.max(0, l.drawnTo); k < n; k++) {
      const x = P[k * 3], y = P[k * 3 + 1];
      if (x < x1) x1 = x;
      if (x > x2) x2 = x;
      if (y < y1) y1 = y;
      if (y > y2) y2 = y;
    }
    const pad = this.pad(l);
    if (this.board.wetFit(x1 - pad, y1 - pad, x2 + pad, y2 + pad)) return;
    // A piece of the curve is final once the next three points are known (they shape its bend), so the wet layer
    // draws up to the third-newest point; the rest, to the pen tip, is the tip stub (redrawn every frame).
    const last = n - 3;
    if (last <= l.drawnTo) return;
    const ctx = this.wetStyle(l);
    ctx.beginPath();
    ctx.moveTo(l.midX, l.midY);
    for (let k = l.drawnTo; k < last; k++) {
      const [a, b, c, d, x, y] = splinePiece(P, k, n);
      ctx.bezierCurveTo(a, b, c, d, x, y);
    }
    ctx.stroke();
    l.drawnTo = last;
    [l.midX, l.midY] = lineEnd(P, last, n);
  }

  /** The one line being written that the tip canvas shows (with two or more at once, the overlay shows the tips). */
  private tipLine(): Live | null {
    if (this.live.size !== 1) return null;
    const l = this.live.values().next().value!;
    return l.marker && !l.snapped ? l : null;
  }

  /**
   * Once per frame: put what was written since the last frame on the wet layer. The pens whose line swells or is
   * see-through (highlighter, brush, …) are drawn whole there again: on the wet layer, which on classroom boards is
   * only a box around the writing (they were on the full-screen overlay: a whole-screen copy every frame on a board).
   */
  frame(): void {
    let redraw = false;
    for (const l of this.live.values()) {
      if (l.marker && !l.snapped) this.drawWet(l);
      else if (solid(l) && l.wetN !== l.pts.length + l.predicted.length) redraw = true;
    }
    if (!redraw) return;
    const b = this.wetBounds();
    if (!b || !this.board.wetFit(...b)) this.board.renderWet(true);
  }

  tipAt(): [number, number] | null {
    const l = this.tipLine();
    const n = l ? l.pts.length : 0;
    return l && n >= 6 ? [l.pts[n - 3], l.pts[n - 2]] : null;
  }

  drawTip(ctx: CanvasRenderingContext2D): void {
    const l = this.tipLine();
    if (l) this.drawStub(ctx, l);
  }

  /** The last short bit of a marker line, from where the wet layer ends to the pen tip (and the guessed bit ahead). */
  private drawStub(ctx: CanvasRenderingContext2D, l: Live): void {
    const n = l.pts.length;
    if (n < 6) return;
    ctx.globalAlpha = 1;
    const look = lineLook(ctx, l.style, l.color, l.size);
    ctx.strokeStyle = look.stroke;
    ctx.lineWidth = look.width;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(l.midX, l.midY);
    // the same smooth curve on from where the wet layer ends, up to the pen tip
    for (let k = l.drawnTo; k < n / 3 - 1; k++) {
      const [a, b, c, d, x, y] = splinePiece(l.pts, k, n / 3);
      ctx.bezierCurveTo(a, b, c, d, x, y);
    }
    ctx.stroke();
    if (l.predicted.length) {
      ctx.strokeStyle = l.color;
      ctx.lineWidth = l.size;
      ctx.beginPath();
      ctx.moveTo(l.pts[n - 3], l.pts[n - 2]);
      for (let i = 0; i < l.predicted.length; i += 3) ctx.lineTo(l.predicted[i], l.predicted[i + 1]);
      ctx.stroke();
    }
  }

  /** Half the widest a line of this pen can be drawn, and a little more (board units). */
  private pad(l: Live): number {
    return l.size * 0.9 + 3 * this.board.px;
  }

  /** Where the lines still drawn on the wet layer lie (for the wet canvas's box on classroom boards). */
  wetBounds(): [number, number, number, number] | null {
    let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity, pad = 0;
    for (const l of this.live.values()) {
      if (!(l.marker && !l.snapped) && !solid(l)) continue;
      for (const P of [l.pts, l.predicted]) {
        for (let i = 0; i < P.length; i += 3) {
          if (P[i] < x1) x1 = P[i];
          if (P[i] > x2) x2 = P[i];
          if (P[i + 1] < y1) y1 = P[i + 1];
          if (P[i + 1] > y2) y2 = P[i + 1];
        }
      }
      pad = Math.max(pad, l.marker ? this.pad(l) : l.size * 1.8 + 3 * this.board.px);
    }
    return x1 <= x2 ? [x1 - pad, y1 - pad, x2 + pad, y2 + pad] : null;
  }

  /** The wet layer was cleared (a line finished, or the view moved): draw the lines still being written. */
  redrawWet(ctx: CanvasRenderingContext2D): boolean {
    let any = false;
    for (const l of this.live.values()) {
      if (!l.marker || l.snapped) continue;
      ctx.globalAlpha = 1;
      const look = lineLook(ctx, l.style, l.color, l.size);
      ctx.strokeStyle = look.stroke;
      ctx.lineWidth = look.width;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      this.settle(l);
      // the settled part only (up to the third-newest point, as drawWet); the tip stub shows the rest
      const last = Math.max(0, l.sm.length / 3 - 3);
      ctx.stroke(markerPath(l.sm, last));
      l.drawnTo = last;
      [l.midX, l.midY] = lineEnd(l.sm, last, l.sm.length / 3);
      any = true;
    }
    for (const l of this.live.values()) {
      if (!solid(l)) continue;
      // exactly what the overlay drew before (and the finished line draws): same path, same opacity
      ctx.globalAlpha = styleAlpha(l.style);
      ctx.fillStyle = l.color;
      ctx.fill(freehandPath(l.predicted.length ? l.pts.concat(l.predicted) : l.pts, { style: l.style, size: l.size, sim: l.sim }, false));
      ctx.globalAlpha = 1;
      l.wetN = l.pts.length + l.predicted.length;
      any = true;
    }
    return any;
  }

  private tiny(l: Live): boolean {
    for (let i = 3; i < l.pts.length; i += 3) {
      if (dist(l.pts[i], l.pts[i + 1], l.pts[0], l.pts[1]) > 8 * this.board.px) return false;
    }
    return true;
  }

  private bigEnough(l: Live): boolean {
    let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
    for (let i = 0; i < l.pts.length; i += 3) {
      x1 = Math.min(x1, l.pts[i]);
      x2 = Math.max(x2, l.pts[i]);
      y1 = Math.min(y1, l.pts[i + 1]);
      y2 = Math.max(y2, l.pts[i + 1]);
    }
    return Math.max(x2 - x1, y2 - y1) / this.board.px > 70;
  }

  private toShape(l: Live): PathEl | null {
    const r = recognize(l.pts);
    if (!r) return null;
    return {
      id: uid(),
      type: 'path',
      style: 'shape',
      pts: pathFromPoints(r.pts, r.closed),
      color: l.color,
      size: l.style === 'highlighter' ? l.size : Math.max(2, l.size * 0.9),
      opacity: l.style === 'highlighter' ? 0.4 : 1,
      closed: r.closed,
      fill: null,
    };
  }

  move(p: Ptr): void {
    const l = this.live.get(p.id);
    if (!l || l.snapped) return;
    const minD = 0.6 * this.board.px;
    const n0 = p.samples.length, t0 = l.lastT, span = Math.max(0, p.time - t0);
    l.lastT = Math.max(l.lastT, p.time);
    let si = 0;
    for (const [sx, sy, sp] of p.samples) {
      let [x, y] = l.snapper ? l.snapper.project(sx, sy) : [sx, sy];
      si++;
      if (l.steady) {
        [x, y] = l.steady.push(x, y, t0 + (span * si) / n0);
        // the line ends exactly where the pen lifts (up() adds the last real point when the steadied one lags)
        l.rawX = sx;
        l.rawY = sy;
      }
      // Finger / board touch: steady the hand (1-euro style). Slow, careful
      // movement is smoothed more (the touch panel's jitter goes away),
      // fast strokes follow the finger almost exactly (no lag).
      // Default "Exact": the line is drawn right under the finger, exactly
      // as written (no delay). Light / Strong steady a shaky hand.
      const lvl = store.tool.inkSmooth ?? 0;
      if (!l.snapper && lvl > 0 && (l.sim || lvl === 2)) {
        const d = dist(x, y, l.lastX, l.lastY) / this.board.px;
        // [floor, speed]: how much a slow move is smoothed, and how fast the
        // line catches up when the hand moves quickly. Stylus: gentler.
        const [f, k] = l.sim ? ([[1, 1], [0.5, 20], [0.3, 45]] as const)[lvl] : ([0.5, 30] as const);
        const a = Math.min(1, f + d / k);
        x = l.lastX + (x - l.lastX) * a;
        y = l.lastY + (y - l.lastY) * a;
        l.rawX = sx;
        l.rawY = sy;
      }
      if (dist(x, y, l.lastX, l.lastY) < minD) continue;
      l.pts.push(x, y, sp);
      l.lastX = x;
      l.lastY = y;
    }
    l.predicted = [];
    if (l.marker) {
      // Marker: the points are only kept here; once per frame the new part goes on the wet layer (frame()) and the
      // last short bit up to the pen tip on the small tip canvas. Many touch samples arrive per frame on boards:
      // drawing per sample did the same work several times over.
      // Optional: a short guess ahead of the pen (the browser's predicted points), drawn with the tip only, so it
      // never becomes part of the stroke and vanishes at the next frame.
      if (store.settings.inkPredict && !l.snapper) for (const [x, y, pp] of p.predicted.slice(0, 2)) l.predicted.push(x, y, pp);
      if (this.tipLine()) this.board.schedule();
      else this.board.invalidate('overlay');
      const n2 = l.pts.length;
      if (n2 >= 6 && dist(l.pts[n2 - 3], l.pts[n2 - 2], l.pts[n2 - 6], l.pts[n2 - 5]) > 2 * this.board.px) this.armHold(p.id, l);
      return;
    }
    if (!l.snapper) for (const [x, y, pp] of p.predicted.slice(0, 2)) l.predicted.push(x, y, pp);
    // Re-arm hold detection only when the pen actually moved noticeably.
    const n = l.pts.length;
    if (n >= 6 && dist(l.pts[n - 3], l.pts[n - 2], l.pts[n - 6], l.pts[n - 5]) > 2 * this.board.px) this.armHold(p.id, l);
    // drawn on the wet layer in the next frame (frame()); a line along a ruler stays on the overlay
    if (solid(l)) this.board.schedule();
    else this.board.invalidate('overlay');
  }

  up(p: Ptr): void {
    const l = this.live.get(p.id);
    if (!l) return;
    this.live.delete(p.id);
    clearTimeout(l.holdTimer);
    // Android's fast copy of the line goes once the page shows the finished line (a few frames from now).
    if (l.fast) fastInkEnd(l.fast[0], l.fast[1]);
    // A quick tap on a tape strip reveals / hides it instead of making a dot.
    if (!l.snapped && !l.snapper && performance.now() - l.t0 < 350 && this.tiny(l)) {
      const t = tapeAt(store.page.els, l.pts[0], l.pts[1], 2 * this.board.px);
      if (t) {
        toggleTape(t);
        if (l.marker || l.wetN !== undefined) this.board.renderWet();
        this.board.invalidate('overlay');
        return;
      }
    }
    // The steadied line ends exactly where the finger lifted.
    if (!l.snapper && !l.snapped && l.rawX !== undefined && l.rawY !== undefined && dist(l.rawX, l.rawY, l.lastX, l.lastY) > 0.5 * this.board.px) {
      l.pts.push(l.rawX, l.rawY, l.pts[l.pts.length - 1]);
    }
    let el: PathEl | null = l.snapped;
    if (!el) {
      el = {
        id: uid(),
        type: 'path',
        style: l.snapper ? 'shape' : l.style,
        // Exactly the points written (see settle()).
        pts: l.snapper ? [l.pts[0], l.pts[1], 0.5, l.pts[l.pts.length - 3], l.pts[l.pts.length - 2], 0.5] : l.pts,
        color: l.color,
        size: l.size,
        opacity: l.snapper && l.style === 'highlighter' ? 0.4 : 1,
        sim: l.sim,
      };
      // Arcs along the protractor must keep every point.
      if (l.snapper && !this.isStraight(l.pts)) el.pts = l.pts;
    }
    // Scribble to erase: a quick back-and-forth scribble over writing rubs
    // that writing out (and leaves no ink of its own).
    if (!l.snapped && !l.snapper && store.settings.scribbleErase !== false && this.scribbleErase(l)) {
      if (l.marker || l.wetN !== undefined) this.board.renderWet();
      this.board.invalidate('overlay');
      return;
    }
    // a see-through line's wet copy goes in the very frame the finished line shows (never both at once)
    if (l.wetN !== undefined && !l.snapped) this.board.wetWithInk = true;
    store.addEls([el]);
    this.board.invalidate('overlay');
  }

  /** Is this stroke a fast scribble? If it covers writing, erase that writing. */
  private scribbleErase(l: Live): boolean {
    const p = l.pts, n = p.length / 3;
    if (n < 8) return false;
    const ms = performance.now() - l.t0;
    let len = 0, turns = 0, prevAng: number | null = null;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    // Direction changes measured between points a few pixels apart, so
    // jitter does not count.
    const step = 6 * this.board.px;
    let ax = p[0], ay = p[1];
    for (let i = 0; i < n; i++) {
      const x = p[i * 3], y = p[i * 3 + 1];
      x0 = Math.min(x0, x);
      y0 = Math.min(y0, y);
      x1 = Math.max(x1, x);
      y1 = Math.max(y1, y);
      if (i) len += dist(x, y, p[i * 3 - 3], p[i * 3 - 2]);
      if (dist(x, y, ax, ay) < step) continue;
      const a = Math.atan2(y - ay, x - ax);
      if (prevAng !== null) {
        let d = Math.abs(a - prevAng);
        if (d > Math.PI) d = 2 * Math.PI - d;
        if (d > 2.3) turns++;
      }
      prevAng = a;
      ax = x;
      ay = y;
    }
    const diag = Math.hypot(x1 - x0, y1 - y0);
    // Rubbing on one spot: many back-and-forth turns, a lot of line packed
    // into a small area, done quickly.
    // (Fast handwriting such as "mmm", "www" or "minimum" also turns back and forth: it must never be taken for
    // rubbing, so the bar is high: many turns, densely packed, and the scribble lying on the old ink itself.)
    if (turns < 9 || diag < 8 * this.board.px || len < diag * 6 || ms > 1500) return false;
    const tol = Math.max(l.size, 4 * this.board.px);
    const onTol = Math.max(2 * l.size, 8 * this.board.px);
    const near = store.page.els.filter((el) => {
      if (el.locked || el.type === 'tape' || el.type === 'image') return false;
      const b = bbox(el);
      return !(b.x > x1 + tol || b.x + b.w < x0 - tol || b.y > y1 + tol || b.y + b.h < y0 - tol);
    });
    if (!near.length) return false;
    // Most of the scribble must lie over writing that is already there (new
    // writing next to or across old writing is never taken for rubbing).
    const hits = new Set<string>();
    let onInk = 0, samples = 0;
    for (let i = 0; i < n; i += 2) {
      samples++;
      const x = p[i * 3], y = p[i * 3 + 1];
      let on = false;
      for (const el of near) {
        if (el.type === 'path' ? hitTest(el, x, y, tol) : x >= el.x && x <= el.x + el.w && y >= el.y && y <= el.y + el.h) hits.add(el.id);
        if (!on && (el.type === 'path' ? hitTest(el, x, y, onTol) : x >= el.x && x <= el.x + el.w && y >= el.y && y <= el.y + el.h)) on = true;
      }
      if (on) onInk++;
    }
    // Half the scribble on (or right next to) the old ink, not just inside its box.
    if (onInk / Math.max(1, samples) < 0.5) return false;
    if (!hits.size) return false;
    // A graph or other group goes as a whole.
    const groups = new Set(store.page.els.filter((e) => hits.has(e.id) && e.group).map((e) => e.group));
    for (const e of store.page.els) if (e.group && groups.has(e.group)) hits.add(e.id);
    store.replaceEls(hits, []);
    return true;
  }

  private isStraight(pts: number[]): boolean {
    const n = pts.length;
    if (n < 9) return true;
    const ax = pts[0], ay = pts[1], bx = pts[n - 3], by = pts[n - 2];
    const L = Math.hypot(bx - ax, by - ay) || 1;
    for (let i = 3; i < n - 3; i += 3) {
      const d = Math.abs((bx - ax) * (ay - pts[i + 1]) - (ax - pts[i]) * (by - ay)) / L;
      if (d > 1) return false;
    }
    return true;
  }

  cancel(): void {
    for (const l of this.live.values()) {
      clearTimeout(l.holdTimer);
      if (l.fast) fastInkEnd(l.fast[0], l.fast[1], true);
    }
    this.live.clear();
    this.board.renderWet();
    this.board.invalidate('overlay');
  }

  drawOverlay(ctx: CanvasRenderingContext2D): boolean {
    let more = false;
    for (const l of this.live.values()) {
      if (l.snapped) {
        // the shape appears: for 200 ms the hand-drawn line fades out while the clean shape fades in
        const k = l.snapAt ? Math.min(1, (performance.now() - l.snapAt) / 200) : 1;
        if (k < 1) {
          more = true;
          ctx.globalAlpha = styleAlpha(l.style) * (1 - k);
          ctx.fillStyle = l.color;
          ctx.fill(freehandPath(l.pts, { style: l.marker ? 'pen' : l.style, size: l.size, sim: l.sim }, true));
        } else l.snapAt = 0;
        ctx.globalAlpha = l.snapped.opacity * (k < 1 ? 1 - (1 - k) ** 2 : 1);
        ctx.strokeStyle = l.color;
        ctx.lineWidth = l.snapped.size;
        ctx.lineJoin = 'round';
        ctx.lineCap = 'round';
        const pts = l.snapped.pts;
        ctx.beginPath();
        ctx.moveTo(pts[0], pts[1]);
        for (let i = 3; i < pts.length; i += 3) ctx.lineTo(pts[i], pts[i + 1]);
        if (l.snapped.closed) ctx.closePath();
        ctx.stroke();
        ctx.globalAlpha = 1;
        continue;
      }
      // The same points as the finished stroke, so the line does not jump when the pen is lifted.
      if (l.marker) {
        // drawn on the wet-ink layer; the last bit up to the pen tip is on the tip canvas (two or more lines at once:
        // here on the overlay)
        if (this.tipLine() !== l) this.drawStub(ctx, l);
        continue;
      }
      // the pens with uneven lines are on the wet layer (redrawWet()); only a line along a ruler is drawn here
      if (solid(l)) continue;
      const raw = l.predicted.length ? l.pts.concat(l.predicted) : l.pts;
      const pts = raw;
      ctx.globalAlpha = styleAlpha(l.style);
      ctx.fillStyle = l.color;
      ctx.fill(freehandPath(pts, { style: l.snapper ? 'highlighter' : l.style, size: l.size, sim: l.sim }, false));
      ctx.globalAlpha = 1;
    }
    return more;
  }
}
