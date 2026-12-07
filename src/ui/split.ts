// Split screen (owner, 2026-12-07): two notebooks side by side, for example the question paper on one side and the
// solution on the other. The second side is a second copy of the app in a frame (?pane=b, see ../pane.ts) with its
// own notebook, pages, place and undo. There is one toolbar (this one): pens, colours and other tool choices are shared
// by both sides; page buttons, undo, the menu, Insert and the rest act on the side touched last (a teal line on the
// divider shows which). The divider is dragged to give one side more room: while dragging only the divider moves, and
// the sides are laid out once on release (a board redraws its canvases when its size changes), settling on a third,
// a half or two thirds when close to one. Double-tap the divider for half and half.
import { store, type ToolState } from '../store';
import type { SplitHost } from '../pane';
import { toast } from './panel';

type Side = 'a' | 'b';
interface PaneApp {
  store: typeof store;
  autosave: { saveNow(): Promise<unknown> };
}
const KEY = 'teachly.split';
const SNAPS = [1 / 3, 1 / 2, 2 / 3];
const MIN = 0.25;
/** Toolbar buttons that stay with this side whichever side was touched (the rest go to the side touched last). */
const LOCAL = new Set(['record', 'timer', 'poll', 'shot', 'slide', 'pen', 'shape', 'eraser', 'laser', 'text', 'fill', 'tape', 'compass', 'select']);

interface Saved {
  open: boolean;
  ratio: number;
  swap: boolean;
}

function readSaved(): Saved {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Saved | null;
    if (s && typeof s.ratio === 'number') return s;
  } catch {
    /* ignore */
  }
  return { open: false, ratio: 0.5, swap: false };
}

export class Split implements SplitHost {
  private el: HTMLElement | null = null;
  private frame: HTMLIFrameElement | null = null;
  private b: PaneApp | null = null;
  private focus: Side = 'a';
  private saved = readSaved();
  private unsub: (() => void)[] = [];
  private lock = false;

  constructor(
    private root: HTMLElement,
    /** the first side's own page label and undo buttons, put back when it is touched again */
    private refresh: () => void,
    /** close the first side's open menu or panel (the other side was touched) */
    private calm: () => void,
  ) {
    (window as unknown as { __teachlySplit?: SplitHost }).__teachlySplit = this;
    this.routeToolbar();
    // the toolbar is redrawn from this side's notebook (a new tool, a page added here): show the side in use again
    for (const ev of ['tool', 'doc', 'page'] as const) store.on(ev, () => this.focus === 'b' && this.mirror());
    if (this.saved.open) requestAnimationFrame(() => this.open());
  }

  get isOpen(): boolean {
    return !!this.el;
  }

  /** The notebook open on the other side (one notebook is never open on both sides at once). */
  otherId(from: Side): string | undefined {
    return from === 'b' ? store.doc.id : this.b?.store.doc.id;
  }

  toggle(): void {
    if (this.el) this.close();
    else this.open();
  }

  open(): void {
    if (this.el) return;
    const el = document.createElement('div');
    el.className = 'split';
    el.innerHTML = `
      <div class="split-pane"><iframe title="Second notebook" src="${location.pathname}?pane=b"></iframe></div>
      <div class="split-div" role="separator" aria-orientation="vertical" tabindex="0" aria-label="Divider: drag to give a side more room; double-tap for half and half; arrow keys move it">
        <i class="sd-line"></i><i class="sd-grip"></i><b class="sd-tip" aria-hidden="true"></b>
      </div>
      <div class="split-ctl" role="group" aria-label="Split screen">
        <button data-split="swap" title="Swap the sides" aria-label="Swap the sides"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 7h12l-3.5-3.5M17 17H5l3.5 3.5"/></svg></button>
        <button data-split="close" title="Close the second side" aria-label="Close split screen"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg></button>
      </div>`;
    // under the toolbars (one toolbar for both sides), above the first side's board
    this.root.insertBefore(el, this.root.querySelector('.toolbars'));
    this.el = el;
    this.frame = el.querySelector('iframe');
    this.root.classList.add('split-on');
    this.root.classList.toggle('split-swap', this.saved.swap);
    this.setRatio(this.saved.ratio);
    this.layout();
    this.setFocus('a');
    this.bindDivider(el.querySelector('.split-div') as HTMLElement);
    el.querySelector('.split-ctl')!.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest('[data-split]') as HTMLElement | null;
      if (b?.dataset.split === 'close') this.close();
      if (b?.dataset.split === 'swap') this.swap();
    });
    window.addEventListener('resize', this.layout);
    this.frame!.addEventListener('load', () => this.connect());
    this.save({ open: true });
  }

  /** Close the second side (its notebook is saved first). */
  close(): void {
    const el = this.el;
    if (!el) return;
    const b = this.b;
    this.unsub.forEach((u) => u());
    this.unsub = [];
    this.b = null;
    this.el = null;
    this.frame = null;
    window.removeEventListener('resize', this.layout);
    const done = () => {
      el.remove();
      this.root.classList.remove('split-on', 'split-swap', 'split-v');
      this.root.removeAttribute('data-split-focus');
      this.focus = 'a';
      this.refresh();
    };
    el.classList.add('leaving');
    void (b?.autosave.saveNow() ?? Promise.resolve()).catch(() => {}).finally(() => window.setTimeout(done, 160));
    this.save({ open: false });
  }

  private swap(): void {
    this.saved.swap = !this.saved.swap;
    this.root.classList.toggle('split-swap', this.saved.swap);
    this.save({});
  }

  private save(p: Partial<Saved>): void {
    Object.assign(this.saved, p);
    try {
      localStorage.setItem(KEY, JSON.stringify(this.saved));
    } catch {
      /* ignore */
    }
  }

  /** The first side's share of the screen (the second side has the rest). */
  private setRatio(r: number): void {
    this.saved.ratio = r;
    this.root.style.setProperty('--sa', String(r));
  }

  /** Side by side on a wide screen, one above the other on a tall one. */
  private layout = (): void => {
    const r = this.root.getBoundingClientRect();
    this.root.classList.toggle('split-v', r.height > r.width * 1.05);
  };

  /** The second side has started: share the tools and settings both ways, and see when it is touched. */
  private connect(): void {
    const w = this.frame?.contentWindow as (Window & { __teachly?: PaneApp }) | null;
    if (!w) return;
    try {
      void w.document; // a copy opened from a file may not be allowed to reach its frame
    } catch {
      toast('Split screen needs the app opened from the web or installed');
      return this.close();
    }
    const ready = () => {
      if (!this.frame || this.frame.contentWindow !== w) return;
      if (!w.__teachly) return void window.setTimeout(ready, 60);
      const b = w.__teachly;
      this.b = b;
      this.lock = true;
      b.store.setSettings({ ...store.settings });
      b.store.setTool(pickTool(store.tool));
      this.lock = false;
      const both = (from: typeof store, to: typeof store, what: 'tool' | 'settings') =>
        from.on(what, () => {
          if (this.lock) return;
          this.lock = true;
          if (what === 'tool') to.setTool(pickTool(from.tool));
          else to.setSettings({ ...from.settings });
          this.lock = false;
        });
      this.unsub.push(both(store, b.store, 'tool'), both(b.store, store, 'tool'), both(store, b.store, 'settings'), both(b.store, store, 'settings'));
      for (const ev of ['doc', 'page'] as const) this.unsub.push(b.store.on(ev, () => this.focus === 'b' && this.mirror()));
      w.addEventListener('pointerdown', () => this.setFocus('b'), true);
      w.addEventListener('keydown', () => this.setFocus('b'), true);
      this.el?.classList.add('ready');
    };
    ready();
  }

  /** The side touched last: the toolbar's page buttons, undo and menus act on it. */
  private setFocus(s: Side): void {
    // a menu left open on the other side closes, as it does when its own board is touched
    if (s === 'b') this.calm();
    else this.paneApp()?.closePopover();
    if (s === this.focus && this.root.dataset.splitFocus === s) return;
    this.focus = s;
    this.root.dataset.splitFocus = s;
    this.mirror();
  }

  /** The page number and undo / redo of the side in use, on the one toolbar. */
  private mirror(): void {
    if (this.focus === 'a' || !this.b) return this.refresh();
    const s = this.b.store;
    const label = this.root.querySelector('.toolbars .page-label');
    if (label) label.textContent = `${s.index + 1} / ${s.doc.pages.length}`;
    this.root.querySelectorAll('.toolbars [data-act=undo]').forEach((b) => b.toggleAttribute('disabled', !s.canUndo));
    this.root.querySelectorAll('.toolbars [data-act=redo]').forEach((b) => b.toggleAttribute('disabled', !s.canRedo));
  }

  private paneApp(): { closePopover(): void } | undefined {
    try {
      return (this.frame?.contentWindow as (Window & { teachly?: { closePopover(): void } }) | null)?.teachly;
    } catch {
      return undefined;
    }
  }

  /** Touching the first side's board makes it the side in use; toolbar buttons go to the side in use. */
  private routeToolbar(): void {
    this.root.addEventListener('pointerdown', (e) => {
      if (this.el && (e.target as HTMLElement).closest('#board')) this.setFocus('a');
    }, true);
    let firedAt = 0;
    const route = (e: Event) => {
      if (!this.b || this.focus !== 'b') return;
      const btn = (e.target as HTMLElement).closest('button') as HTMLElement | null;
      if (!btn || !btn.closest('.toolbars') || btn.dataset.tool) return;
      const kind = btn.dataset.act !== undefined ? 'act' : btn.dataset.pop !== undefined ? 'pop' : '';
      const name = kind ? btn.dataset[kind]! : '';
      if (!kind || LOCAL.has(name)) return;
      e.stopPropagation();
      if (e.type === 'pointerdown') return;
      e.preventDefault();
      // the lift does it; the click that follows it is only swallowed (a keyboard click has no lift before it)
      if (e.type === 'click' && performance.now() - firedAt < 600) return;
      firedAt = performance.now();
      const w = this.frame?.contentWindow as (Window & { teachly?: { action(a: string): void } }) | null;
      const twin = this.frame?.contentDocument?.querySelector(`.toolbars [data-${kind}="${name}"]`) as HTMLElement | null;
      if (twin) {
        if (!twin.hasAttribute('disabled')) twin.click();
      } else if (kind === 'act') w?.teachly?.action(name); // a button the narrower side keeps in its overflow
      requestAnimationFrame(() => this.mirror());
    };
    for (const t of ['pointerdown', 'pointerup', 'click']) this.root.addEventListener(t, route, true);
    window.addEventListener('keydown', (e) => e.key === 'Escape' && this.el && this.focus === 'b' && this.paneApp()?.closePopover());
  }

  /** Drag the divider: only it moves (with the share shown on it); the sides are laid out once, on release. */
  private bindDivider(d: HTMLElement): void {
    const tip = d.querySelector('.sd-tip') as HTMLElement;
    let lastTap = 0;
    const shareAt = (e: PointerEvent): number => {
      const r = this.root.getBoundingClientRect();
      const v = this.root.classList.contains('split-v');
      const f = v ? (e.clientY - r.top) / r.height : (e.clientX - r.left) / r.width;
      return this.saved.swap ? 1 - f : f;
    };
    const snap = (f: number): number => {
      const c = Math.min(1 - MIN, Math.max(MIN, f));
      const near = SNAPS.find((s) => Math.abs(s - c) < 0.035);
      return near ?? c;
    };
    const show = (f: number) => {
      d.style.setProperty('--g', String(f));
      const a = Math.round(snap(f) * 100);
      tip.textContent = `${a} : ${100 - a}`;
    };
    d.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      const now = performance.now();
      if (now - lastTap < 320) {
        lastTap = 0;
        this.setRatio(0.5);
        this.save({});
        return;
      }
      lastTap = now;
      d.setPointerCapture(e.pointerId);
      this.root.classList.add('split-drag');
      let moved = false;
      show(this.saved.ratio);
      const move = (ev: PointerEvent) => {
        moved = true;
        show(shareAt(ev));
      };
      const up = (ev: PointerEvent) => {
        d.removeEventListener('pointermove', move);
        d.removeEventListener('pointerup', up);
        d.removeEventListener('pointercancel', up);
        this.root.classList.remove('split-drag');
        d.style.removeProperty('--g');
        if (!moved) return;
        const f = shareAt(ev);
        // pulled almost to the edge: that side closes (like a tablet's split screen)
        if (f > 0.9) return this.close();
        if (f < 0.1) {
          toast('The first side stays open: close the second side with ×', 2600);
          this.setRatio(MIN);
        } else this.setRatio(snap(f));
        this.save({});
      };
      d.addEventListener('pointermove', move);
      d.addEventListener('pointerup', up);
      d.addEventListener('pointercancel', up);
    });
    d.addEventListener('keydown', (e) => {
      const step = e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -0.05 : e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 0.05 : 0;
      if (!step) return;
      e.preventDefault();
      this.setRatio(snap(this.saved.ratio + (this.saved.swap ? -step : step)));
      this.save({});
    });
  }
}

/** The tool choices both sides share (pen, colours, sizes, shapes …). */
function pickTool(t: ToolState): Partial<ToolState> {
  const { ...copy } = t;
  return copy;
}
