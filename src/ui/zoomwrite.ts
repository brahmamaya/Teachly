import type { Board } from '../board';
import { PAGE } from '../page';
import { drawBackground, drawEls } from '../renderer';
import { store } from '../store';
import type { Rect } from '../types';
import { icon } from './icons';
import { fadeOut } from './panel';

// Zoom writing: a wide strip at the bottom shows a small box of the page, big. Writing in the strip lands in the box,
// small and neat (a long formula on a phone, a label in a crowded diagram). When the writing nears the strip's right
// end the box moves on by itself; at the page's right edge it goes to the next line. The box shows on the page as a
// teal frame. The strip is drawn again only when the page changes (a finished line), never on each pen move: the line
// being written is drawn on it bit by bit.

export class ZoomWrite {
  private el: HTMLElement | null = null;
  private frame: HTMLElement | null = null;
  private canvas!: HTMLCanvasElement;
  private box: Rect = { x: 60, y: 120, w: 480, h: 120 };
  private k = 1;
  private live: { id: number; x: number; y: number } | null = null;
  private offs: (() => void)[] = [];

  constructor(
    private root: HTMLElement,
    private board: Board,
  ) {}

  get isOpen(): boolean {
    return !!this.el;
  }

  toggle(): void {
    if (this.el) this.close();
    else this.open();
  }

  open(): void {
    const el = document.createElement('div');
    el.className = 'zw-strip';
    el.innerHTML = `<canvas class="zw-canvas" aria-label="Zoom writing: write here, it lands in the frame on the page"></canvas>
      <div class="zw-side">
        <button data-zw="prev" aria-label="Move the frame left">${icon('prev', 20)}</button>
        <button data-zw="next" aria-label="Move the frame right">${icon('next', 20)}</button>
        <button data-zw="line" aria-label="Next line">↵</button>
        <button data-zw="in" aria-label="Bigger writing (smaller frame)">+</button>
        <button data-zw="out" aria-label="Smaller writing (bigger frame)">−</button>
        <button data-zw="close" aria-label="Close zoom writing">${icon('close', 18)}</button>
      </div>`;
    this.root.appendChild(el);
    this.el = el;
    this.canvas = el.querySelector('canvas')!;
    const frame = document.createElement('div');
    frame.className = 'zw-frame';
    this.root.appendChild(frame);
    this.frame = frame;
    const t = store.tool.tool;
    if (t !== 'pen' && t !== 'eraser') store.setTool({ tool: 'pen' });
    // start where the view is: the top left of the page, below a template's header
    this.box = { x: PAGE.x + 60, y: PAGE.y + Math.min(240, PAGE.h * 0.2), w: Math.min(520, PAGE.w * 0.32), h: 0 };
    el.addEventListener('click', (e) => this.onButton(e));
    this.wirePointers();
    const redraw = () => this.draw();
    const place = () => this.placeFrame();
    this.offs = [store.on('doc', redraw), store.on('page', redraw), store.on('camera', place)];
    window.addEventListener('resize', redraw);
    this.offs.push(() => window.removeEventListener('resize', redraw));
    requestAnimationFrame(redraw);
  }

  close(): void {
    for (const off of this.offs) off();
    this.offs = [];
    if (this.el) fadeOut(this.el, 180);
    if (this.frame) fadeOut(this.frame, 180);
    this.el = this.frame = null;
  }

  private onButton(e: MouseEvent): void {
    const b = (e.target as HTMLElement).closest('[data-zw]') as HTMLElement | null;
    if (!b) return;
    const box = this.box, step = box.w * 0.65;
    switch (b.dataset.zw) {
      case 'prev':
        box.x = Math.max(PAGE.x + 20, box.x - step);
        break;
      case 'next':
        return this.advance();
      case 'line':
        return this.newLine();
      case 'in':
      case 'out': {
        const f = b.dataset.zw === 'in' ? 0.8 : 1.25;
        box.w = Math.max(160, Math.min(PAGE.w * 0.6, box.w * f));
        break;
      }
      case 'close':
        return this.close();
    }
    this.draw();
  }

  /** The frame moves on along the line; past the page's right edge it starts the next line. */
  private advance(): void {
    const box = this.box;
    box.x += box.w * 0.65;
    if (box.x + box.w > PAGE.x + PAGE.w - 10) return this.newLine();
    this.draw();
  }

  private newLine(): void {
    const box = this.box;
    box.x = PAGE.x + 60;
    box.y = Math.min(PAGE.y + PAGE.h - box.h, box.y + box.h * 0.9);
    this.draw();
  }

  /** Size the strip's canvas, fit the box to its shape, draw the box's part of the page big. */
  private draw(): void {
    if (!this.el) return;
    // just above a bottom toolbar (or at the bottom edge when the toolbar is at the top)
    let bottom = 12;
    for (const t of this.root.querySelectorAll<HTMLElement>('.toolbar')) {
      const r = t.getBoundingClientRect();
      if (r.height && r.top > innerHeight / 2) bottom = Math.max(bottom, innerHeight - r.top + 10);
    }
    this.el.style.bottom = `${bottom}px`;
    const c = this.canvas, cw = c.clientWidth, ch = c.clientHeight, d = devicePixelRatio || 1;
    if (!cw || !ch) return;
    if (c.width !== Math.round(cw * d) || c.height !== Math.round(ch * d)) {
      c.width = Math.round(cw * d);
      c.height = Math.round(ch * d);
    }
    const box = this.box;
    box.h = (box.w * ch) / cw;
    this.k = cw / box.w;
    const ctx = c.getContext('2d')!;
    const cam = { x: box.x, y: box.y, z: this.k };
    ctx.setTransform(d, 0, 0, d, 0, 0);
    const p = store.page;
    drawBackground(ctx, p.bg, p.pattern, cam, cw, ch);
    // a faint writing line, a little below the middle
    ctx.strokeStyle = 'rgba(45,212,191,0.35)';
    ctx.setLineDash([8, 8]);
    ctx.beginPath();
    ctx.moveTo(0, Math.round(ch * 0.72) + 0.5);
    ctx.lineTo(cw, Math.round(ch * 0.72) + 0.5);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.setTransform(d * this.k, 0, 0, d * this.k, -box.x * this.k * d, -box.y * this.k * d);
    drawEls(ctx, p.els, box);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    this.placeFrame();
  }

  /** The teal frame on the page shows where the strip writes. */
  private placeFrame(): void {
    const f = this.frame;
    if (!f) return;
    const r = this.board.el.getBoundingClientRect();
    const [x1, y1] = this.board.toScreen(this.box.x, this.box.y);
    const [x2, y2] = this.board.toScreen(this.box.x + this.box.w, this.box.y + this.box.h);
    Object.assign(f.style, { left: `${r.left + x1}px`, top: `${r.top + y1}px`, width: `${x2 - x1}px`, height: `${y2 - y1}px` });
  }

  private wirePointers(): void {
    const c = this.canvas;
    const map = (cx: number, cy: number): [number, number] => {
      const r = c.getBoundingClientRect();
      return [this.box.x + (cx - r.left) / this.k, this.box.y + (cy - r.top) / this.k];
    };
    c.style.touchAction = 'none';
    c.addEventListener('pointerdown', (e) => {
      if (this.live || (e.pointerType === 'mouse' && e.button !== 0)) return;
      e.preventDefault();
      c.setPointerCapture(e.pointerId);
      const [x, y] = map(e.clientX, e.clientY);
      this.live = { id: e.pointerId, x, y };
      this.board.feed(e, map);
    });
    c.addEventListener('pointermove', (e) => {
      const l = this.live;
      if (!l || l.id !== e.pointerId) return;
      this.board.feed(e, map);
      // the line being written, drawn on the strip bit by bit (the whole strip is drawn again when it is finished)
      const t = store.tool;
      if (t.tool !== 'pen') return;
      const ctx = c.getContext('2d')!, d = devicePixelRatio || 1, k = this.k, box = this.box;
      ctx.setTransform(d * k, 0, 0, d * k, -box.x * k * d, -box.y * k * d);
      ctx.strokeStyle = t.penStyle === 'highlighter' ? t.hlColor : t.color;
      ctx.globalAlpha = t.penStyle === 'highlighter' ? 0.4 : 1;
      ctx.lineWidth = t.penStyle === 'highlighter' ? t.hlSize : t.size;
      ctx.lineCap = ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(l.x, l.y);
      const all = typeof e.getCoalescedEvents === 'function' && e.getCoalescedEvents().length ? e.getCoalescedEvents() : [e];
      for (const ev of all) {
        [l.x, l.y] = map(ev.clientX, ev.clientY);
        ctx.lineTo(l.x, l.y);
      }
      ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
    });
    const up = (e: PointerEvent) => {
      const l = this.live;
      if (!l || l.id !== e.pointerId) return;
      this.live = null;
      this.board.feed(e, map);
      // near the right end: the frame moves on, so the next word has room
      if (l.x > this.box.x + this.box.w * 0.82) this.advance();
    };
    c.addEventListener('pointerup', up);
    c.addEventListener('pointercancel', up);
  }
}
