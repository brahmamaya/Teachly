import type { Board, Ptr, Tool } from '../board';
import { bbox, translateEl, uid, unionRects } from '../geometry';
import { drawGuides, type Guide, guideTargets, snapToGuides } from '../guides';
import { drawPathEl } from '../renderer';
import { buildShape } from '../shapes';
import { store } from '../store';
import { inkScale } from '../ui/scale';
import type { PathEl, Rect } from '../types';
import type { SelectTool } from './select';

/**
 * Shape tool. A newly drawn shape stays selected so its colour, thickness,
 * fill and size can be changed straight away; dragging the selected shape
 * moves / resizes it, dragging anywhere else draws the next shape.
 */
export class ShapeTool implements Tool {
  cursor = 'crosshair';
  private start: { id: number; x: number; y: number } | null = null;
  private preview: PathEl[] = [];
  private delegating = false;
  /** Smart guides for the shape being drawn. */
  private guides: Guide[] = [];
  private targets: Rect[] = [];
  private hadSel = false;

  constructor(private board: Board, private select: SelectTool) {}

  private style() {
    const t = store.tool;
    return { color: t.shapeColor, size: t.shapeSize * inkScale(), fill: t.shapeFill };
  }

  down(p: Ptr): void {
    if (this.start || this.delegating) return;
    if (store.selection.size && this.select.hitsSelection(p)) {
      this.delegating = true;
      this.select.down(p);
      return;
    }
    // A shape is still selected from last time: a tap only lets go of it,
    // a drag draws the next shape of the same kind.
    this.hadSel = store.selection.size > 0;
    store.clearSelection();
    const snap = this.board.instruments.snapAt(p.x, p.y);
    const [x, y] = snap ? snap.project(p.x, p.y) : [p.x, p.y];
    this.start = { id: p.id, x, y };
    this.preview = [];
    this.targets = guideTargets(store.page.els, new Set());
  }

  move(p: Ptr): void {
    if (this.delegating) return this.select.move(p);
    const s = this.start;
    if (!s || s.id !== p.id) return;
    let ex = p.x, ey = p.y;
    let level: Guide | null = null;
    // Lines close to level or upright snap exactly horizontal / vertical,
    // with a dotted guide along them (Alt = free angle).
    if (['line', 'arrow', 'dashed'].includes(store.tool.shape) && !p.shift && !p.alt) {
      const dx = ex - s.x, dy = ey - s.y, len = Math.hypot(dx, dy);
      const deg = (Math.atan2(Math.abs(dy), Math.abs(dx)) * 180) / Math.PI;
      const pad = 40 * this.board.px;
      if (len > 20 * this.board.px && deg < 6) {
        ey = s.y;
        level = { dir: 'h', at: s.y, from: Math.min(s.x, ex) - pad, to: Math.max(s.x, ex) + pad };
      } else if (len > 20 * this.board.px && deg > 84) {
        ex = s.x;
        level = { dir: 'v', at: s.x, from: Math.min(s.y, ey) - pad, to: Math.max(s.y, ey) + pad };
      }
    }
    this.preview = buildShape(store.tool.shape, s.x, s.y, ex, ey, this.style(), p.shift);
    // Line the new shape up with what is already on the page (Alt = free).
    this.guides = [];
    const box = unionRects(this.preview.map(bbox));
    if (box && !p.alt) {
      const g = snapToGuides(box, this.targets, 8 * this.board.px);
      if (g.dx || g.dy) this.preview = this.preview.map((e) => translateEl(e, g.dx, g.dy));
      this.guides = g.guides;
      if (level) {
        // The level guide follows the line if it was nudged into line too.
        level.at += level.dir === 'h' ? g.dy : g.dx;
        level.from += level.dir === 'h' ? g.dx : g.dy;
        level.to += level.dir === 'h' ? g.dx : g.dy;
      }
    }
    if (level) this.guides.push(level);
    this.board.invalidate('overlay');
  }

  up(p: Ptr): void {
    if (this.delegating) {
      this.delegating = false;
      return this.select.up(p);
    }
    const s = this.start;
    if (!s || s.id !== p.id) return;
    this.start = null;
    let els = this.preview;
    // A tap (or a tiny wobble of a board touch) places one neat, standard-size shape.
    const tap = Math.hypot(p.x - s.x, p.y - s.y) < 14 * this.board.px;
    if (tap && this.hadSel) {
      this.preview = [];
      this.guides = [];
      this.board.invalidate('overlay');
      return;
    }
    if (tap) {
      // Tap: drop a default-sized shape.
      const axes = store.tool.shape === 'axes2' || store.tool.shape === 'axes3';
      const d = (axes ? 360 : 150) * inkScale(), dh = axes ? d * 0.8 : d;
      const line = ['line', 'arrow', 'dashed', 'arc'].includes(store.tool.shape);
      els = buildShape(store.tool.shape, s.x - d / 2, s.y - (line ? 0 : dh / 2), s.x + d / 2, s.y + (line ? 0 : dh / 2), this.style(), false);
    }
    this.preview = [];
    this.guides = [];
    // Shapes made of several lines (3-D shapes, axes) stay together.
    if (els.length > 1) {
      const group = uid();
      els = els.map((e) => ({ ...e, group }));
    }
    store.addEls(els);
    // The new shape stays selected for editing (colour, size, fill…). The
    // Shapes tool stays on: the next drag draws the same shape again, a tap
    // elsewhere just lets go. Another shape is picked from the Shapes button.
    store.select(els.map((e) => e.id));
  }

  cancel(): void {
    if (this.delegating) this.select.cancel();
    this.delegating = false;
    this.start = null;
    this.preview = [];
    this.board.invalidate('overlay');
  }

  hover(p: Ptr | null): void {
    if (p && store.selection.size && this.select.hitsSelection(p)) this.select.hover(p);
    else this.board.overlay.style.cursor = 'crosshair';
  }

  hidden(): Set<string> | null {
    return this.select.hidden();
  }

  drawInk(ctx: CanvasRenderingContext2D): void {
    this.select.drawInk(ctx);
  }

  drawOverlay(ctx: CanvasRenderingContext2D): void {
    for (const el of this.preview) drawPathEl(ctx, el);
    if (this.start) drawGuides(ctx, this.guides, this.board.px);
  }
}

/**
 * Compass: drag from the centre to set the radius, then drag around to draw
 * an arc. Tap to reuse the previous radius at a new centre — handy for
 * geometric constructions.
 */
export class CompassTool implements Tool {
  cursor = 'crosshair';
  private phase: 'idle' | 'radius' | 'ready' | 'arc' = 'idle';
  private cx = 0;
  private cy = 0;
  private r = 0;
  private lastR = 0;
  private a0 = 0;
  private acc = 0;
  private prevA = 0;
  private arc: number[] = [];
  private pid = -1;
  private hoverPos: { x: number; y: number } | null = null;

  constructor(private board: Board) {}

  down(p: Ptr): void {
    this.pid = p.id;
    if (this.phase === 'ready') {
      this.phase = 'arc';
      this.a0 = this.prevA = Math.atan2(p.y - this.cy, p.x - this.cx);
      this.acc = 0;
      this.arc = [this.cx + Math.cos(this.a0) * this.r, this.cy + Math.sin(this.a0) * this.r, 0.5];
    } else {
      this.phase = 'radius';
      this.cx = p.x;
      this.cy = p.y;
      this.r = 0;
    }
    this.board.invalidate('overlay');
  }

  move(p: Ptr): void {
    if (p.id !== this.pid) return;
    if (this.phase === 'radius') {
      this.r = Math.hypot(p.x - this.cx, p.y - this.cy);
    } else if (this.phase === 'arc') {
      for (const [x, y] of p.samples) {
        const a = Math.atan2(y - this.cy, x - this.cx);
        let d = a - this.prevA;
        if (d > Math.PI) d -= Math.PI * 2;
        if (d < -Math.PI) d += Math.PI * 2;
        this.acc = Math.max(-Math.PI * 2, Math.min(Math.PI * 2, this.acc + d));
        this.prevA = a;
      }
      this.arc = [];
      const steps = Math.max(2, Math.ceil(Math.abs(this.acc) / (Math.PI / 90)));
      for (let i = 0; i <= steps; i++) {
        const a = this.a0 + (this.acc * i) / steps;
        this.arc.push(this.cx + Math.cos(a) * this.r, this.cy + Math.sin(a) * this.r, 0.5);
      }
    }
    this.hoverPos = { x: p.x, y: p.y };
    this.board.invalidate('overlay');
  }

  up(p: Ptr): void {
    if (p.id !== this.pid) return;
    if (this.phase === 'radius') {
      if (this.r < 4 * this.board.px) {
        if (this.lastR) {
          this.r = this.lastR;
          this.phase = 'ready';
        } else this.phase = 'idle';
      } else {
        this.lastR = this.r;
        this.phase = 'ready';
      }
    } else if (this.phase === 'arc') {
      if (this.arc.length >= 6 && Math.abs(this.acc) > 0.02) {
        const full = Math.abs(this.acc) >= Math.PI * 2 - 0.01;
        const el: PathEl = {
          id: uid(),
          type: 'path',
          style: 'shape',
          pts: this.arc,
          color: store.tool.shapeColor,
          size: store.tool.shapeSize * inkScale(),
          opacity: 1,
          closed: full,
          fill: null,
        };
        store.addEls([el]);
      }
      this.arc = [];
      this.phase = 'idle';
    }
    this.board.invalidate('overlay');
  }

  cancel(): void {
    this.phase = 'idle';
    this.arc = [];
  }

  hover(p: Ptr | null): void {
    this.hoverPos = p ? { x: p.x, y: p.y } : null;
  }

  drawOverlay(ctx: CanvasRenderingContext2D): void {
    if (store.tool.tool !== 'compass') return;
    const px = this.board.px;
    if (this.phase === 'idle') {
      if (this.hoverPos && this.lastR) {
        ctx.setLineDash([4 * px, 6 * px]);
        ctx.strokeStyle = 'rgba(20, 184, 166, 0.55)';
        ctx.lineWidth = 1 * px;
        ctx.beginPath();
        ctx.arc(this.hoverPos.x, this.hoverPos.y, this.lastR, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      return;
    }
    // Guide circle (teal, seen on a black or a white board)
    ctx.setLineDash([4 * px, 6 * px]);
    ctx.strokeStyle = 'rgba(20, 184, 166, 0.6)';
    ctx.lineWidth = 1.2 * px;
    ctx.beginPath();
    ctx.arc(this.cx, this.cy, this.r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    const a = this.phase === 'arc' ? this.prevA : this.hoverPos ? Math.atan2(this.hoverPos.y - this.cy, this.hoverPos.x - this.cx) : 0;
    drawCompass(ctx, this.cx, this.cy, a, this.r, px);
    if (this.arc.length) {
      ctx.strokeStyle = store.tool.shapeColor;
      ctx.lineWidth = store.tool.shapeSize * inkScale();
      ctx.beginPath();
      ctx.moveTo(this.arc[0], this.arc[1]);
      for (let i = 3; i < this.arc.length; i += 3) ctx.lineTo(this.arc[i], this.arc[i + 1]);
      ctx.stroke();
    }
  }
}

/** A drawing compass as it looks on a desk (owner, 29 Nov): a steel needle leg on the centre, a leg holding a teal pencil
 *  whose graphite tip sits on the circle, a hinge with a screw and a knurled handle on top, and the radius on a white
 *  tag. Line widths are in screen pixels, so it looks the same at every zoom. */
function drawCompass(ctx: CanvasRenderingContext2D, cx: number, cy: number, a: number, r: number, px: number): void {
  const tx = cx + Math.cos(a) * r, ty = cy + Math.sin(a) * r;
  const mx = (cx + tx) / 2, my = (cy + ty) / 2;
  // the hinge stands up from the middle of the two points (on the upper side of the screen)
  let nx = -Math.sin(a), ny = Math.cos(a);
  if (ny > 0) (nx = -nx), (ny = -ny);
  const leg = Math.max(r * 0.8, 140 * px);
  const h = Math.sqrt(Math.max(leg * leg - (r / 2) ** 2, (40 * px) ** 2));
  const hx = mx + nx * h, hy = my + ny * h;
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.shadowColor = 'rgba(0, 0, 0, 0.3)';
  ctx.shadowBlur = 8 * px;
  ctx.shadowOffsetY = 3 * px;
  /** a leg from the hinge to (ex, ey): a tapered steel bar */
  const bar = (ex: number, ey: number, w0: number, w1: number, fill: string | CanvasGradient) => {
    const dx = ex - hx, dy = ey - hy, l = Math.hypot(dx, dy) || 1, ux = -dy / l, uy = dx / l;
    ctx.beginPath();
    ctx.moveTo(hx + ux * w0, hy + uy * w0);
    ctx.lineTo(ex + ux * w1, ey + uy * w1);
    ctx.lineTo(ex - ux * w1, ey - uy * w1);
    ctx.lineTo(hx - ux * w0, hy - uy * w0);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.strokeStyle = 'rgba(30, 41, 59, 0.55)';
    ctx.lineWidth = 0.8 * px;
    ctx.stroke();
  };
  const steel = (ex: number, ey: number) => {
    const g = ctx.createLinearGradient(hx - nx * 0, hy, ex, ey);
    g.addColorStop(0, '#e2e8f0');
    g.addColorStop(0.5, '#94a3b8');
    g.addColorStop(1, '#cbd5e1');
    return g;
  };
  // needle leg: steel bar ending just above the centre, then a fine needle onto it
  const nT = 0.9;
  const n1x = hx + (cx - hx) * nT, n1y = hy + (cy - hy) * nT;
  bar(n1x, n1y, 6 * px, 2.8 * px, steel(n1x, n1y));
  ctx.shadowColor = 'transparent';
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 1.4 * px;
  ctx.beginPath();
  ctx.moveTo(n1x, n1y);
  ctx.lineTo(cx, cy);
  ctx.stroke();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.3)';
  // pencil leg: steel to a clamp, then the pencil (teal body, wood cone, graphite tip on the circle)
  const pt = (t: number): [number, number] => [hx + (tx - hx) * t, hy + (ty - hy) * t];
  const [c1x, c1y] = pt(0.55);
  bar(c1x, c1y, 6 * px, 4.5 * px, steel(c1x, c1y));
  ctx.shadowColor = 'transparent';
  const dx = tx - hx, dy = ty - hy, l = Math.hypot(dx, dy) || 1, ux = -dy / l, uy = dx / l;
  const quad = (t0: number, t1: number, w0: number, w1: number, fill: string) => {
    const [ax, ay] = pt(t0), [bx, by] = pt(t1);
    ctx.beginPath();
    ctx.moveTo(ax + ux * w0, ay + uy * w0);
    ctx.lineTo(bx + ux * w1, by + uy * w1);
    ctx.lineTo(bx - ux * w1, by - uy * w1);
    ctx.lineTo(ax - ux * w0, ay - uy * w0);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
  };
  const tipT = 1 - Math.min(0.12, (16 * px) / l), woodT = tipT - Math.min(0.08, (12 * px) / l);
  quad(0.5, woodT, 5.5 * px, 5.5 * px, '#0d9488'); // pencil body
  quad(0.5, woodT, 2 * px, 2 * px, '#14b8a6'); // its light face
  quad(woodT, tipT, 5.5 * px, 1.8 * px, '#f3d6a8'); // sharpened wood
  quad(tipT, 1, 1.8 * px, 0.3 * px, '#1f2937'); // graphite
  quad(0.5, 0.58, 6.5 * px, 6.5 * px, '#64748b'); // the clamp
  // hinge, screw and handle
  const ax = hx + nx * 6 * px, ay = hy + ny * 6 * px;
  ctx.strokeStyle = '#0f766e';
  ctx.lineWidth = 7 * px;
  ctx.beginPath();
  ctx.moveTo(ax, ay);
  ctx.lineTo(hx + nx * 30 * px, hy + ny * 30 * px);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
  ctx.lineWidth = 1 * px;
  for (let k = 12; k <= 26; k += 4.5) {
    const kx = hx + nx * k * px, ky = hy + ny * k * px;
    ctx.beginPath();
    ctx.moveTo(kx - ny * 3.5 * px, ky + nx * 3.5 * px);
    ctx.lineTo(kx + ny * 3.5 * px, ky - nx * 3.5 * px);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.arc(hx, hy, 9 * px, 0, Math.PI * 2);
  ctx.fillStyle = '#115e59';
  ctx.fill();
  ctx.lineWidth = 2 * px;
  ctx.strokeStyle = '#5eead4';
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(hx, hy, 3 * px, 0, Math.PI * 2);
  ctx.fillStyle = '#ccfbf1';
  ctx.fill();
  // the centre: a small cross where the needle stands
  ctx.strokeStyle = '#ef4444';
  ctx.lineWidth = 1.5 * px;
  ctx.beginPath();
  ctx.moveTo(cx - 5 * px, cy);
  ctx.lineTo(cx + 5 * px, cy);
  ctx.moveTo(cx, cy - 5 * px);
  ctx.lineTo(cx, cy + 5 * px);
  ctx.stroke();
  // radius on a white tag, below the line between the points, readable on any board
  const label = `r = ${(r / 40).toFixed(1)} cm`;
  ctx.font = `600 ${13 * px}px "Exo 2", system-ui, sans-serif`;
  const w = ctx.measureText(label).width + 16 * px, hh = 22 * px;
  const lx = mx - nx * 22 * px - w / 2, ly = my - ny * 22 * px - hh / 2;
  ctx.beginPath();
  ctx.moveTo(lx + hh / 2, ly);
  ctx.arcTo(lx + w, ly, lx + w, ly + hh, hh / 2);
  ctx.arcTo(lx + w, ly + hh, lx, ly + hh, hh / 2);
  ctx.arcTo(lx, ly + hh, lx, ly, hh / 2);
  ctx.arcTo(lx, ly, lx + w, ly, hh / 2);
  ctx.closePath();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.95)';
  ctx.shadowColor = 'rgba(0, 0, 0, 0.25)';
  ctx.shadowBlur = 6 * px;
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.fillStyle = '#0f766e';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, mx - nx * 22 * px, my - ny * 22 * px + 0.5 * px);
  ctx.restore();
}
