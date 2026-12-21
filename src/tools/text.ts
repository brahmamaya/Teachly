import type { Board, Ptr, Tool } from '../board';
import { hitTest, uid } from '../geometry';
import { measureText, textFont } from '../renderer';
import { store } from '../store';
import { inkScale } from '../ui/scale';
import type { PathEl, TextEl } from '../types';
import { fadeOut, toast } from '../ui/panel';

const STICKY_COLORS = ['#fef08a', '#bbf7d0', '#bfdbfe', '#fbcfe8', '#fed7aa'];

/** In-place text editing using a textarea positioned over the board. */

export class TextEditor {
  private ta: HTMLTextAreaElement | null = null;
  /** A round handle on the bottom-right corner of the text being typed: drag it to make the text bigger or smaller
   *  (owner, 20 Dec: "+ − hatao, corner pakad ke size bada chhota"). It shows the size while it moves. */
  private grip: HTMLDivElement | null = null;
  private editing: TextEl | null = null;
  private isNew = false;

  constructor(private board: Board) {
    store.on('camera', () => this.position());
    store.on('leave', () => this.commit());
  }

  get active(): boolean {
    return !!this.ta;
  }

  open(el: TextEl, isNew: boolean): void {
    this.commit();
    this.editing = el;
    this.isNew = isNew;
    const ta = document.createElement('textarea');
    ta.className = 'text-editor';
    ta.value = el.text;
    ta.spellcheck = true;
    ta.addEventListener('input', () => this.autosize());
    ta.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Escape' || (e.key === 'Enter' && (e.ctrlKey || e.metaKey))) {
        e.preventDefault();
        this.commit();
      }
    });
    ta.addEventListener('blur', () => setTimeout(() => this.commit(), 0));
    ta.addEventListener('pointerdown', (e) => e.stopPropagation());
    this.board.el.appendChild(ta);
    this.ta = ta;
    const grip = document.createElement('div');
    grip.className = 'text-grip';
    grip.setAttribute('role', 'slider');
    grip.setAttribute('aria-label', 'Text size: drag the corner');
    grip.title = 'Drag to make the text bigger or smaller';
    grip.innerHTML = '<b></b>';
    grip.addEventListener('pointerdown', (e) => this.dragSize(e));
    this.board.el.appendChild(grip);
    this.grip = grip;
    if (!isNew) {
      this.board.hiddenIds.add(el.id);
      this.board.invalidate('ink');
    }
    this.position();
    this.autosize();
    ta.focus();
    if (!isNew) ta.select();
  }

  /** Drag the corner: the size follows the distance from the text's top-left corner to the finger, so the text
   *  grows and shrinks under the finger (8..400 px on the page). The keyboard stays; new text keeps the last size. */
  private dragSize(e: PointerEvent): void {
    const el0 = this.editing, ta = this.ta, grip = this.grip;
    if (!el0 || !ta || !grip) return;
    e.preventDefault(); // keep the focus (and the keyboard) on the text
    e.stopPropagation();
    grip.setPointerCapture(e.pointerId);
    const r = ta.getBoundingClientRect();
    const d0 = Math.max(12, Math.hypot(e.clientX - r.left, e.clientY - r.top));
    const fs0 = el0.fontSize, w0 = el0.w, h0 = el0.h;
    grip.classList.add('on');
    let raf = 0, k = 1;
    const apply = () => {
      raf = 0;
      const el = this.editing;
      if (!el) return;
      const fs = Math.min(400, Math.max(8, fs0 * k));
      const f = fs / fs0;
      this.editing = { ...el, fontSize: fs, ...(el.bg ? { w: w0 * f, h: h0 * f } : {}) };
      this.position();
    };
    const move = (m: PointerEvent) => {
      k = Math.hypot(m.clientX - r.left, m.clientY - r.top) / d0;
      if (!raf) raf = requestAnimationFrame(apply);
    };
    const up = () => {
      grip.removeEventListener('pointermove', move);
      grip.removeEventListener('pointerup', up);
      grip.removeEventListener('pointercancel', up);
      if (raf) cancelAnimationFrame(raf), apply();
      grip.classList.remove('on');
      if (this.editing) store.setTool({ fontSize: this.editing.fontSize / inkScale() });
      this.ta?.focus();
    };
    grip.addEventListener('pointermove', move);
    grip.addEventListener('pointerup', up);
    grip.addEventListener('pointercancel', up);
  }

  private position(): void {
    const ta = this.ta, el = this.editing;
    if (!ta || !el) return;
    const z = this.board.cam.z;
    const [sx, sy] = this.board.toScreen(el.x, el.y);
    const pad = el.bg ? el.fontSize * 0.5 * z : 0;
    Object.assign(ta.style, {
      left: `${sx}px`,
      top: `${sy}px`,
      font: textFont({ fontSize: el.fontSize * z, bold: el.bold }),
      lineHeight: '1.3',
      color: el.color,
      padding: `${pad}px`,
      background: el.bg ?? 'transparent',
      minWidth: `${Math.max(el.w, 160) * z}px`,
      transform: el.rot ? `rotate(${el.rot}rad)` : '',
      transformOrigin: 'top left',
    });
    this.autosize();
  }

  private autosize(): void {
    const ta = this.ta;
    if (!ta) return;
    ta.style.height = 'auto';
    ta.style.width = 'auto';
    ta.style.height = `${ta.scrollHeight + 2}px`;
    ta.style.width = `${Math.min(this.board.w * 0.9, Math.max(ta.scrollWidth + 4, parseFloat(ta.style.minWidth) || 0))}px`;
    this.placeGrip();
  }

  /** The handle sits on the text box's bottom-right corner (turned with the text when it is rotated). */
  private placeGrip(): void {
    const ta = this.ta, el = this.editing, g = this.grip;
    if (!ta || !el || !g) return;
    const [sx, sy] = this.board.toScreen(el.x, el.y);
    const w = ta.offsetWidth - 2, h = ta.offsetHeight - 2, c = Math.cos(el.rot || 0), s = Math.sin(el.rot || 0);
    g.style.left = `${sx + w * c - h * s}px`;
    g.style.top = `${sy + w * s + h * c}px`;
    (g.firstChild as HTMLElement).textContent = String(Math.round(el.fontSize));
  }

  commit(): void {
    const ta = this.ta, el = this.editing;
    if (!ta || !el) return;
    this.ta = null;
    this.editing = null;
    const text = ta.value.replace(/\s+$/, '');
    ta.remove();
    this.grip?.remove();
    this.grip = null;
    this.board.hiddenIds.delete(el.id);
    this.board.invalidate('ink');
    const page = store.page;
    if (!text) {
      if (!this.isNew) store.replaceEls(new Set([el.id]), []);
      return;
    }
    const size = measureText(text, el.fontSize, !!el.bold, Math.max(el.w, 1200), !!el.bg);
    const next: TextEl = { ...el, text, w: el.bg ? Math.max(size.w, el.w) : size.w, h: el.bg ? Math.max(size.h, el.h) : size.h };
    if (this.isNew) store.addEls([next]);
    else if (page.els.some((e) => e.id === el.id)) store.mapEls(new Set([el.id]), () => next);
  }
}

/** How long after the last stroke the handwriting is read (a teacher's pause between words is shorter). */
const READ_AFTER = 1100;

export class TextTool implements Tool {
  cursor = 'text';
  sticky = false;
  private stickyIndex = 0;
  /** Where the finger or pen went down, until it either moves (handwriting) or lifts (a tap: type there). */
  private start: Ptr | null = null;
  private inking = false;
  /** Farthest the pointer went from where it came down (screen px): under 6 px it was a tap, not writing. */
  private travel = 0;
  /** Strokes written with the Text tool, waiting to be read as text (owner, 20 Dec: handwriting becomes typed text). */
  private pending: string[] = [];
  private timer = 0;
  private badge: HTMLElement | null = null;
  private unsureAt = -Infinity;

  constructor(private board: Board, private editor: TextEditor) {
    store.on('leave', () => this.readNow());
  }

  private get pen(): Tool {
    return this.board.tools.get('pen')!;
  }

  down(p: Ptr): void {
    if (this.editor.active) {
      this.editor.commit();
      return;
    }
    clearTimeout(this.timer);
    this.start = p;
    this.inking = false;
    this.travel = 0;
    // A stylus or mouse writes from the first touch, so ink shows at once (owner, 21 Dec: "screen pe 1 sec late aa
    // raha hai"); if it lifts without moving, that line is dropped and it is a tap. A finger waits for a small move (it
    // may be a tap or a resting hand). A tap close to fresh handwriting is part of it: an i-dot, a full stop.
    if (p.type !== 'touch' || (this.pending.length && this.nearPending(p))) this.beginInk(p);
  }

  move(p: Ptr): void {
    if (!this.start) return;
    this.travel = Math.max(this.travel, Math.hypot(p.sx - this.start.sx, p.sy - this.start.sy));
    if (!this.inking) {
      if (Math.hypot(p.sx - this.start.sx, p.sy - this.start.sy) < 6) return;
      // "stylus only": a finger never writes
      if (p.type === 'touch' && store.settings.penOnly) return;
      this.beginInk(this.start);
    }
    this.pen.move(p);
  }

  up(p: Ptr): void {
    const s = this.start;
    this.start = null;
    if (!s) return;
    if (this.inking && this.travel < 6 && p.type !== 'touch' && !(this.pending.length && this.nearPending(s))) {
      this.inking = false;
      this.pen.cancel();
    }
    if (this.inking) {
      this.inking = false;
      const before = new Set(store.page.els.map((e) => e.id));
      this.pen.up(p);
      for (const e of store.page.els) if (!before.has(e.id) && e.type === 'path') this.pending.push(e.id);
      if (this.pending.length) this.timer = window.setTimeout(() => this.readNow(), READ_AFTER);
      return;
    }
    if (this.pending.length) this.readNow();
    this.tap(s);
  }

  cancel(): void {
    if (this.inking) this.pen.cancel();
    this.inking = false;
    this.start = null;
  }

  onActivate(): void {
    // load the reader while the teacher gets ready to write: the first words are then read as fast as later ones
    const idle = (window as unknown as { requestIdleCallback?: (f: () => void) => void }).requestIdleCallback ?? ((f: () => void) => setTimeout(f, 300));
    idle(() => void import('../hwr').then((m) => m.warmReader()).catch(() => {}));
  }

  onDeactivate(): void {
    this.readNow();
  }

  private beginInk(p: Ptr): void {
    this.inking = true;
    this.pen.down(p);
  }

  /** Is the point next to the handwriting still waiting to be read (within about a letter's height)? */
  private nearPending(p: Ptr): boolean {
    const ids = new Set(this.pending);
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const e of store.page.els) {
      if (!ids.has(e.id) || e.type !== 'path') continue;
      for (let i = 0; i + 1 < e.pts.length; i += 3) {
        x0 = Math.min(x0, e.pts[i]); x1 = Math.max(x1, e.pts[i]);
        y0 = Math.min(y0, e.pts[i + 1]); y1 = Math.max(y1, e.pts[i + 1]);
      }
    }
    const m = Math.max(y1 - y0, 20 * this.board.px) * 0.6;
    return p.x > x0 - m && p.x < x1 + m && p.y > y0 - m && p.y < y1 + m;
  }

  /** Reads the waiting handwriting and puts typed text in its place, one line of text per written line, in the same
   *  place, size and colour (one undo brings the handwriting back). Strokes rubbed out or moved meanwhile are left. */
  private async readNow(): Promise<void> {
    clearTimeout(this.timer);
    if (!this.pending.length) return;
    const ids = new Set(this.pending);
    this.pending = [];
    const page = store.page;
    const paths = page.els.filter((e): e is PathEl => ids.has(e.id) && e.type === 'path' && e.style !== 'highlighter');
    if (!paths.length) return;
    this.showBadge(paths);
    let lines: Awaited<ReturnType<typeof import('../hwr').readInk>>;
    try {
      const { readInk } = await import('../hwr');
      lines = await readInk(paths.map((e) => e.pts));
    } catch {
      this.hideBadge();
      toast('Could not read the handwriting');
      return;
    }
    this.hideBadge();
    // the page changed meanwhile (another page, undo, rubbed out): leave the writing as it is
    if (store.page.id !== page.id) return;
    const now = new Map(store.page.els.map((e) => [e.id, e]));
    if (paths.some((e) => now.get(e.id) !== e)) return;
    const texts: TextEl[] = [];
    const used = new Set<string>();
    for (const l of lines) {
      const mine = l.idx.map((i) => paths[i]);
      const h = l.box.y1 - l.box.y0;
      const fs = Math.min(400, Math.max(10, Math.max(h * 0.78, l.unit * 1.05)));
      const colors = new Map<string, number>();
      for (const e of mine) colors.set(e.color, (colors.get(e.color) ?? 0) + 1);
      const color = [...colors].sort((a, b) => b[1] - a[1])[0][0];
      const size = measureText(l.text, fs, false, 1e6, false);
      texts.push({ id: uid(), type: 'text', x: l.box.x0, y: l.box.y0 - fs * 0.12, w: size.w, h: size.h, rot: 0, text: l.text, color, fontSize: fs, bg: null });
      for (const e of mine) used.add(e.id);
    }
    if (texts.length) store.replaceEls(used, texts);
    // lines the reader was not sure of stay as handwriting (better than wrong text); say so now and then
    if (used.size < paths.length && performance.now() - this.unsureAt > 20000) {
      this.unsureAt = performance.now();
      toast(texts.length ? 'Part of it was not clear, so it stays as handwriting' : 'Not clear enough to read, so it stays as handwriting', 3000);
    }
  }

  /** A small "Reading…" pill under the writing while it is read. */
  private showBadge(paths: PathEl[]): void {
    let x0 = Infinity, y1 = -Infinity;
    for (const e of paths) for (let i = 0; i + 1 < e.pts.length; i += 3) { x0 = Math.min(x0, e.pts[i]); y1 = Math.max(y1, e.pts[i + 1]); }
    const [sx, sy] = this.board.toScreen(x0, y1);
    const b = document.createElement('div');
    b.className = 'hw-badge';
    b.textContent = 'Reading…';
    b.style.left = `${Math.max(8, sx)}px`;
    b.style.top = `${Math.min(this.board.h - 40, sy + 10)}px`;
    this.board.el.appendChild(b);
    this.badge = b;
  }

  private hideBadge(): void {
    const b = this.badge;
    this.badge = null;
    if (b) fadeOut(b, 150);
  }

  private tap(p: Ptr): void {
    const hit = [...store.page.els].reverse().find((e) => e.type === 'text' && !e.locked && hitTest(e, p.x, p.y, 4 * this.board.px)) as TextEl | undefined;
    if (hit) {
      this.editor.open(hit, false);
      return;
    }
    const fs = store.tool.fontSize * inkScale();
    const sticky = this.sticky;
    const el: TextEl = {
      id: uid(),
      type: 'text',
      x: p.x,
      y: p.y - fs * 0.65,
      w: sticky ? 260 : 10,
      h: sticky ? 200 : fs * 1.3,
      rot: 0,
      text: '',
      color: sticky ? '#1e293b' : store.tool.color,
      fontSize: sticky ? Math.min(fs, 28) : fs,
      bg: sticky ? STICKY_COLORS[this.stickyIndex++ % STICKY_COLORS.length] : null,
    };
    this.editor.open(el, true);
  }
}
