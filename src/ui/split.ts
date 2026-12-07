// Split screen (owner, 2026-12-07): two notebooks side by side, for example the question paper on one side and the
// solution on the other. The second side is a second copy of the app in a frame (?pane=b, see ../pane.ts) with its
// own notebook, pages, place and undo. There is one toolbar (this one): pens, colours and other tool choices are shared
// by both sides; page buttons, undo, the menu, Insert and the rest act on the side touched last (a teal line on the
// divider shows which). The divider is dragged to give one side more room: while dragging only the divider moves, and
// the sides are laid out once on release (a board redraws its canvases when its size changes), settling on a third,
// a half or two thirds when close to one. Double-tap the divider for half and half.
import { store, type ToolState } from '../store';
import type { SplitHost } from '../pane';
import { fadeOut, toast } from './panel';
import { pickFiles } from '../io/files';

declare const __BUILD__: string;
/** The second side's address; the app's build is in it so no saved copy of an older app answers it. */
const paneUrl = (fresh = false) => `${location.pathname}?pane=b&v=${encodeURIComponent(typeof __BUILD__ === 'string' ? __BUILD__ : 'dev')}${fresh ? `&t=${Date.now()}` : ''}`;
const PDF_ICON = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M12 18v-6m-3 3 3 3 3-3"/></svg>';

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
  private polling = false;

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
      <div class="split-pane"><div class="sp-wait" role="status"><i></i><span>Opening the second side…</span></div><iframe title="Second notebook" src="${paneUrl()}"></iframe></div>
      <div class="split-tag" data-side="a"><button class="st-use"></button><button class="st-pdf" aria-label="Open a PDF on this side">${PDF_ICON}</button></div>
      <div class="split-tag" data-side="b"><button class="st-use"></button><button class="st-pdf" aria-label="Open a PDF on this side">${PDF_ICON}</button></div>
      <div class="split-div" role="separator" aria-orientation="vertical" tabindex="0" aria-label="Divider: drag to give a side more room; double-tap for half and half; arrow keys move it">
        <i class="sd-line"></i><i class="sd-arr sd-arr-a" aria-hidden="true"><svg viewBox="0 0 12 12" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M7.5 2.5 4 6l3.5 3.5"/></svg></i><i class="sd-grip"></i><i class="sd-arr sd-arr-b" aria-hidden="true"><svg viewBox="0 0 12 12" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M7.5 2.5 4 6l3.5 3.5"/></svg></i><b class="sd-tip" aria-hidden="true"></b>
      </div>
      <div class="split-ctl" role="group" aria-label="Split screen">
        <button data-split="swap" title="Swap the sides" aria-label="Swap the sides"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 7h12l-3.5-3.5M17 17H5l3.5 3.5"/></svg></button>
        <button data-split="help" title="How split screen works" aria-label="How split screen works"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M9.2 9a3 3 0 0 1 5.8 1c0 2-3 2.6-3 4.4"/><circle cx="12" cy="18" r=".6" fill="currentColor"/></svg></button>
        <button data-split="close" title="Close the second side" aria-label="Close split screen"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg></button>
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
    this.tags();
    this.bindDivider(el.querySelector('.split-div') as HTMLElement);
    el.querySelector('.split-ctl')!.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest('[data-split]') as HTMLElement | null;
      if (b?.dataset.split === 'close') this.close();
      if (b?.dataset.split === 'swap') this.swap();
      if (b?.dataset.split === 'help') this.guide();
    });
    window.addEventListener('resize', this.layout);
    // each side's tag on top: tap it to use that side; PDF opens a PDF on that side (the file is picked here, by the
    // tap itself, then handed to the side: a tablet lets only a real tap open its file picker)
    el.querySelectorAll<HTMLElement>('.split-tag').forEach((t) =>
      t.addEventListener('click', (e) => {
        const side = t.dataset.side as Side;
        this.setFocus(side);
        if ((e.target as HTMLElement).closest('.st-pdf')) this.pickPdf(side);
      }),
    );
    // touching the second side's place (even before it has started) makes it the side in use
    el.querySelector('.split-pane')!.addEventListener('pointerdown', () => this.setFocus('b'), true);
    this.frame!.addEventListener('load', () => this.connect());
    this.connect();
    this.save({ open: true });
    // the arrows by the handle peek out once, now (not again after each drag)
    el.classList.add('peek');
    window.setTimeout(() => el.classList.remove('peek'), 2600);
    // the first time: a short card on how it works (not during automated browser checks, unless they ask for it)
    const auto = !navigator.webdriver || (window as unknown as { __teachlySplitGuide?: boolean }).__teachlySplitGuide;
    if (!store.settings.splitGuideDone && auto) window.setTimeout(() => this.el && this.guide(), 350);
  }

  /** How split screen works, in four small pictures (shown once by itself; the ? button on the divider shows it again). */
  guide(): void {
    if (this.root.querySelector('.split-guide')) return;
    const box = (a: string, b: string) =>
      `<svg viewBox="0 0 64 40" width="64" height="40" aria-hidden="true"><rect x="1" y="1" width="62" height="38" rx="5" fill="#1b1c1f" stroke="rgba(255,255,255,.25)"/>${a}<rect x="30.5" y="1" width="3" height="38" fill="#3f3f46"/>${b}</svg>`;
    const steps: [string, string, string][] = [
      [box('<path d="M7 14h16M7 20h12M7 26h14" stroke="#e5e7eb" stroke-width="2" stroke-linecap="round"/>', '<path d="M38 14h18M38 20h10M38 26h15" stroke="#e5e7eb" stroke-width="2" stroke-linecap="round"/>'), 'Two notebooks side by side', 'For example the question paper on the left and the solution on the right. Each side has its own pages.'],
      [box('', '<rect x="35" y="3" width="26" height="34" rx="3" fill="none" stroke="#14b8a6" stroke-width="2"/><circle cx="48" cy="20" r="4" fill="#5eead4"/>'), 'Tap a side to use it', 'The side you touched last has a teal frame and its tag on top says "Using this side". The toolbar below (undo, pages, +, ☰ menu) works for that side. Pens and colours are the same on both sides.'],
      [box('', '<rect x="40" y="9" width="16" height="22" rx="2" fill="#f87171"/><path d="M44 17h8M44 21h8M44 25h5" stroke="#fff" stroke-width="1.6" stroke-linecap="round"/>'), 'Open a PDF on a side', 'Tap the PDF button by the dot on top of that side (or tap the side, then ☰ menu → PDF). Do the same on the other side for the second PDF.'],
      ['<svg viewBox="0 0 64 40" width="64" height="40" aria-hidden="true"><rect x="1" y="1" width="62" height="38" rx="5" fill="#1b1c1f" stroke="rgba(255,255,255,.25)"/><rect x="21" y="1" width="3" height="38" fill="#0d9488"/><rect x="20.5" y="13" width="4" height="14" rx="2" fill="#fff"/><path d="M30 20h12m-4-4 4 4-4 4M15 20H5m4-4-4 4 4 4" stroke="#5eead4" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>', 'Drag the middle bar', 'Hold the white line in the middle and drag it to give a side more room. Double-tap it for half and half. ⇄ swaps the sides, ✕ closes split screen.'],
    ];
    const g = document.createElement('div');
    g.className = 'split-guide';
    g.setAttribute('role', 'dialog');
    g.setAttribute('aria-modal', 'true');
    g.setAttribute('aria-label', 'How split screen works');
    g.innerHTML = `<div class="sg-card">
        <div class="sg-title">Split screen</div>
        <ol>${steps.map(([pic, h, t], i) => `<li style="--i:${i}"><span class="sg-pic">${pic}</span><span><b>${i + 1}. ${h}</b><small>${t}</small></span></li>`).join('')}</ol>
        <button class="sg-ok">Got it</button>
      </div>`;
    this.root.appendChild(g);
    const done = () => {
      store.setSettings({ splitGuideDone: true });
      window.removeEventListener('keydown', key, true);
      fadeOut(g, 180);
    };
    const key = (e: KeyboardEvent) => e.key === 'Escape' && done();
    window.addEventListener('keydown', key, true);
    g.addEventListener('click', (e) => (e.target === g || (e.target as HTMLElement).closest('.sg-ok')) && done());
    (g.querySelector('.sg-ok') as HTMLElement).focus();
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

  /** Open a PDF on one side: the file is chosen here and opened there as that side's notebook. */
  private pickPdf(side: Side): void {
    const app = (side === 'a' ? window : this.frame?.contentWindow) as (Window & { teachly?: { openPdf?(f: File): void } }) | null;
    if (side === 'b' && !this.b) return toast('The second side is still starting. Try again in a moment.');
    void pickFiles('application/pdf,.pdf').then((f) => f[0] && app?.teachly?.openPdf?.(f[0]));
  }

  /** The second side has not started in time: say so on it, with the reason if known, and offer to try again. */
  private failed(w: Window & { __teachlyBootError?: string }): void {
    const pane = this.el?.querySelector('.split-pane');
    if (!pane || this.b || pane.querySelector('.sp-fail')) return;
    let why = '';
    try {
      why = w.__teachlyBootError ?? '';
    } catch {
      /* ignore */
    }
    const c = document.createElement('div');
    c.className = 'sp-fail';
    c.innerHTML = `<b>The second side did not start</b><small></small><div><button data-f="retry">Try again</button><button data-f="close">Close split</button></div>`;
    c.querySelector('small')!.textContent = why ? `Reason: ${why}` : 'Check the internet once, then try again.';
    c.addEventListener('click', (e) => {
      const f = (e.target as HTMLElement).closest('[data-f]') as HTMLElement | null;
      if (f?.dataset.f === 'close') return this.close();
      if (f?.dataset.f !== 'retry' || !this.frame) return;
      fadeOut(c, 160);
      this.frame.src = paneUrl(true);
      this.connect();
    });
    pane.appendChild(c);
  }

  /** The second side has started: share the tools and settings both ways, and see when it is touched. */
  private connect(): void {
    const w = this.frame?.contentWindow as (Window & { __teachly?: PaneApp }) | null;
    if (!w || this.b) return;
    const started = performance.now();
    try {
      void w.document; // a copy opened from a file may not be allowed to reach its frame
    } catch {
      toast('Split screen needs the app opened from the web or installed');
      return this.close();
    }
    if (this.polling) return;
    this.polling = true;
    const ready = () => {
      if (!this.frame || this.frame.contentWindow !== w || this.b) return void (this.polling = false);
      let app: PaneApp | undefined;
      try {
        app = w.__teachly;
      } catch {
        /* the frame is between pages */
      }
      if (!app) {
        // still starting: wait (an old tablet can take a few seconds); after 12 s say so on that side
        if (performance.now() - started > 12000) {
          this.polling = false;
          return this.failed(w);
        }
        return void window.setTimeout(ready, 80);
      }
      this.polling = false;
      const b = app;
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
      this.el?.querySelector('.sp-fail')?.remove();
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
    this.tags();
    this.mirror();
  }

  /** The tag on top of each side says which side is in use. */
  private tags(): void {
    this.el?.querySelectorAll<HTMLElement>('.split-tag').forEach((t) => {
      const on = t.dataset.side === this.focus;
      t.classList.toggle('on', on);
      const u = t.querySelector('.st-use')!;
      u.setAttribute('aria-label', on ? 'This side is in use' : 'Use this side');
      u.setAttribute('aria-pressed', String(on));
    });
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
