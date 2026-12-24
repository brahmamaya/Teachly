import { icon } from './icons';
import { scaleFloating, ui } from './scale';

export interface PanelOpts {
  id: string;
  title: string;
  iconName?: string;
  width?: number;
  x?: number;
  y?: number;
  onClose?: () => void;
  className?: string;
  /** Drag the panel by touching it anywhere (buttons still work with a tap); for small widgets with no scrolling. */
  dragAnywhere?: boolean;
}

/** The part of the screen not covered by the toolbars (a panel's title must never hide under them). */
export function room(): { top: number; bottom: number } {
  let top = 8, bottom = window.innerHeight - 8;
  for (const b of document.querySelectorAll<HTMLElement>('.toolbars .toolbar')) {
    const r = b.getBoundingClientRect();
    if (!r.width || !r.height) continue;
    if (r.top < window.innerHeight / 2) top = Math.max(top, r.bottom + 8);
    else bottom = Math.min(bottom, r.top - 8);
  }
  return { top, bottom };
}

/** "Big" for the class (timer, scoreboard) is CSS zoom: the card's own `left` and `top` then count zoomed too. */
const zoomOf = (el: HTMLElement): number => Number(getComputedStyle(el).zoom) || 1;
/** The cards that stand on the board on their own; all of them are drawn at the size of the controls, the timer at its own. */
const CARDS = '.panel, .tmr, .qtimer, .magnifier';
const scaleOf = (el: HTMLElement): number => (el.matches('.tmr, .magnifier') ? 1 : ui());

/**
 * Put a card at (x, y) of the screen, or leave it where it is, moved just far enough to be whole on it: between the
 * toolbars if it fits there. "Big" is less big on a screen that is too low for all of it (Start stood below the edge of
 * a laptop's).
 */
export function putWhole(el: HTMLElement, x?: number, y?: number): void {
  const k = scaleOf(el), W = window.innerWidth, H = window.innerHeight, was = zoomOf(el);
  x ??= (parseFloat(el.style.left) || 0) * was;
  y ??= (parseFloat(el.style.top) || 0) * was;
  if (el.style.zoom) el.style.zoom = '';
  const full = zoomOf(el);
  const z = full > 1 ? Math.max(1, Math.min(full, (W - 16) / (el.offsetWidth * k), (H - 16) / (el.offsetHeight * k))) : full;
  if (z < full) el.style.zoom = String(z);
  const w = el.offsetWidth * k * z, h = el.offsetHeight * k * z, rm = room();
  const end = h <= rm.bottom - rm.top ? rm.bottom : H - 8;
  el.style.left = `${Math.max(8, Math.min(W - w - 8, x)) / z}px`;
  el.style.top = `${Math.max(rm.top + h <= end ? rm.top : 8, Math.min(end - h, y)) / z}px`;
}

/**
 * A card that grows (more teams, another tab, opened from its small pill) stays whole on the screen; one that the teacher
 * has put partly outside, to a side or below, stays there.
 */
export function keepWhole(el: HTMLElement): void {
  let w = el.offsetWidth, h = el.offsetHeight;
  new ResizeObserver(() => {
    if (!el.isConnected || el.classList.contains('leaving')) return;
    const z = zoomOf(el), k = scaleOf(el) * z, x = (parseFloat(el.style.left) || 0) * z, y = (parseFloat(el.style.top) || 0) * z;
    const inX = x > -2 && x + w * k < window.innerWidth + 2, inY = y > -2 && y + h * k < window.innerHeight + 2;
    putWhole(el);
    if (!inX) el.style.left = `${x / zoomOf(el)}px`;
    if (!inY) el.style.top = `${y / zoomOf(el)}px`;
    w = el.offsetWidth;
    h = el.offsetHeight;
  }).observe(el);
}

/**
 * The phone or tablet was turned: what stood at the right or the bottom comes back onto the screen. (The keyboard of the
 * screen changes only the height: nothing jumps while a name is typed.) Listens from the first card on.
 */
let turned = 0, wide = 0;
function watchTurn(): void {
  if (wide) return;
  wide = window.innerWidth;
  window.addEventListener('resize', () => {
    if (window.innerWidth === wide) return;
    wide = window.innerWidth;
    clearTimeout(turned);
    turned = window.setTimeout(() => {
      for (const el of document.querySelectorAll<HTMLElement>(CARDS)) {
        if (el.classList.contains('leaving')) continue;
        if (el.matches('.panel')) scaleFloating(el); // the controls may have another size now
        putWhole(el);
      }
    }, 120);
  });
}

const open = new Map<string, HTMLElement>();
let zTop = 50;

/** Next z-index for a panel; renumbers panels so they always stay below the toolbar. */
function nextZ(): number {
  if (zTop > 3000) {
    zTop = 50;
    for (const p of [...open.values()].sort((a, b) => Number(a.style.zIndex) - Number(b.style.zIndex))) p.style.zIndex = String(nextZ());
  }
  return ++zTop;
}

/** Create (or focus) a floating, draggable widget panel. Returns body element or null if it was toggled closed. */
export function floatingPanel(host: HTMLElement, opts: PanelOpts, toggle = true): HTMLElement | null {
  const existing = open.get(opts.id);
  if (existing) {
    if (toggle) {
      closePanel(opts.id);
      return null;
    }
    existing.style.zIndex = String(nextZ());
    return existing.querySelector('.panel-body') as HTMLElement;
  }
  const el = document.createElement('section');
  el.className = `panel ${opts.className ?? ''}`;
  el.style.width = opts.width ? `${opts.width}px` : '';
  el.style.zIndex = String(nextZ());
  el.innerHTML = `<header class="panel-head">${opts.iconName ? icon(opts.iconName, 18) : ''}<span>${opts.title}</span><button class="icon-btn small" title="Close">${icon('close', 18)}</button></header><div class="panel-body"></div>`;
  host.appendChild(el);
  const n = open.size;
  // Position once the caller has filled the body, so the real size is known.
  el.style.visibility = 'hidden';
  requestAnimationFrame(() => {
    scaleFloating(el);
    const z = zoomOf(el), W = el.offsetWidth * ui() * z, H = el.offsetHeight * ui() * z;
    // Keep clear of the bottom toolbar where possible.
    const x = opts.x ?? Math.max(12, Math.min(window.innerWidth - W - 12, window.innerWidth / 2 - W / 2 + n * 28));
    // Below a toolbar at the top and above one at the bottom; a panel taller than that room starts just below the top bar.
    const rm = room();
    let from = rm.top + 16 + n * 28;
    // a phone: as wide as the screen, so below the notebooks button and the clock (they are drawn over it, and the close
    // button could not be seen between the letters)
    for (const c of host.querySelectorAll('.nb-corner, .corner')) {
      const r = c.getBoundingClientRect();
      if (r.width && r.top < window.innerHeight / 2 && r.left < x + W && r.right > x) from = Math.max(from, r.bottom + 8);
    }
    const y = opts.y ?? Math.max(rm.top, Math.min(rm.bottom - H, from));
    putWhole(el, x, y);
    el.style.visibility = '';
    keepWhole(el);
  });
  open.set(opts.id, el);
  (el as HTMLElement & { _onClose?: () => void })._onClose = opts.onClose;

  el.querySelector('.panel-head button')!.addEventListener('click', () => closePanel(opts.id));
  el.addEventListener('pointerdown', () => (el.style.zIndex = String(nextZ())));
  makeDraggable(el, opts.dragAnywhere ? el : (el.querySelector('.panel-head') as HTMLElement));
  return el.querySelector('.panel-body') as HTMLElement;
}

export function closePanel(id: string): void {
  const el = open.get(id) as (HTMLElement & { _onClose?: () => void }) | undefined;
  if (!el) return;
  open.delete(id);
  el._onClose?.();
  fadeOut(el, 180);
}

/**
 * Move `el` by dragging `handle`. A drag starts only after the finger has moved a little, so a tap on a button inside
 * the handle still presses that button (and the tap that ended a drag never presses one). Text boxes and sliders keep
 * their own touch. The title can never be dragged under a toolbar at the top.
 */
export function makeDraggable(el: HTMLElement, handle: HTMLElement): void {
  watchTurn();
  handle.style.touchAction = 'none';
  handle.addEventListener('pointerdown', (e) => {
    const t = e.target as HTMLElement;
    if (t.closest('input,select,textarea')) return;
    const z = zoomOf(el), sx = e.clientX - el.offsetLeft * z, sy = e.clientY - el.offsetTop * z, x0 = e.clientX, y0 = e.clientY;
    let dragging = false;
    const move = (ev: PointerEvent) => {
      if (!dragging) {
        if (Math.hypot(ev.clientX - x0, ev.clientY - y0) < 8) return;
        dragging = true;
        handle.setPointerCapture(ev.pointerId);
        el.classList.add('dragging');
      }
      const top = room().top;
      el.style.left = `${Math.max(60 - el.offsetWidth * z, Math.min(window.innerWidth - 60, ev.clientX - sx)) / z}px`;
      el.style.top = `${Math.max(top, Math.min(window.innerHeight - 40, ev.clientY - sy)) / z}px`;
    };
    const up = () => {
      handle.removeEventListener('pointermove', move);
      handle.removeEventListener('pointerup', up);
      handle.removeEventListener('pointercancel', up);
      if (!dragging) return;
      el.classList.remove('dragging');
      // the click that follows a drag must not press the button the drag started on
      const stop = (ce: Event) => {
        ce.stopPropagation();
        ce.preventDefault();
      };
      el.addEventListener('click', stop, { capture: true, once: true });
      window.setTimeout(() => el.removeEventListener('click', stop, { capture: true }), 0);
    };
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', up);
    handle.addEventListener('pointercancel', up);
  });
}

/** Simple toast message. */
/**
 * Close something smoothly: a short fade, then it is removed. It stops
 * taking taps at once, so the next thing can open straight away.
 */
/**
 * Animations are off: the device asks for reduced motion, or the teacher turned Animations off in Settings (on a
 * projector movement distracts the class). Every animation in the app asks this one place.
 */
export function calmMotion(): boolean {
  return document.documentElement.classList.contains('no-anim') || matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function fadeOut(el: Element, ms = 150): void {
  if (calmMotion()) return el.remove();
  el.classList.add('leaving');
  window.setTimeout(() => el.remove(), ms);
}

export function toast(msg: string, ms = 2200): void {
  let host = document.querySelector('.toasts') as HTMLElement | null;
  if (!host) {
    host = document.createElement('div');
    host.className = 'toasts';
    document.body.appendChild(host);
  }
  // Only the newest message is shown, so they never pile up.
  host.replaceChildren();
  const t = document.createElement('div');
  t.className = 'toast';
  t.textContent = msg;
  host.appendChild(t);
  setTimeout(() => t.classList.add('out'), ms);
  setTimeout(() => t.remove(), ms + 400);
}

/** Tiny beep using WebAudio (timer alarms, picker). */
let audio: AudioContext | null = null;
export function beep(freq = 880, ms = 180, times = 1): void {
  try {
    // One shared audio context (Safari allows only a few).
    audio ??= new AudioContext();
    const ac = audio;
    if (ac.state === 'suspended') void ac.resume();
    for (let i = 0; i < times; i++) {
      const o = ac.createOscillator();
      const g = ac.createGain();
      o.frequency.value = freq;
      o.type = 'sine';
      o.connect(g);
      g.connect(ac.destination);
      const t0 = ac.currentTime + i * (ms / 1000 + 0.12);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(0.3, t0 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + ms / 1000);
      o.start(t0);
      o.stop(t0 + ms / 1000 + 0.05);
    }
  } catch {
    /* audio unavailable */
  }
}

export function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

/**
 * Remembers where the last button was tapped (its centre, in --tap-x / --tap-y on the page) so a window that opens
 * from it grows out of that spot (see "grow out of the button" in styles.css). Only taps on buttons write it, never
 * the board, so writing is not touched.
 */
export function trackTaps(): void {
  document.addEventListener(
    'pointerdown',
    (e) => {
      const t = (e.target as Element | null)?.closest?.('button, [role="button"], label, [data-act], [data-pop]');
      if (!t) return;
      const r = t.getBoundingClientRect();
      const s = document.documentElement.style;
      s.setProperty('--tap-x', `${Math.round(r.left + r.width / 2)}px`);
      s.setProperty('--tap-y', `${Math.round(r.top + r.height / 2)}px`);
    },
    { capture: true, passive: true },
  );
}

/** Windows that open from a button and take the liquid-glass open/close (styles.css "Liquid glass everywhere"). */
const LIQUID = '.library, .legal, .guide, .sv-box, .dl-box, .dl-card, .wn-card, .panel, .pages-panel, .pgs, .subj-panel, .speed-card, .slot-pick, .tmr';

/**
 * Every window in LIQUID that appears grows out of the button last tapped, as a glass drop (owner, 18 Dec: "har
 * jagah"). It is tagged `data-lq` in the same task it is added (before the first paint), and in the next frame, once the
 * window has its place, --pop-ox / --pop-oy are set to the tapped point as seen from the window's transform origin,
 * so the keyframes' scale + matching move keep that point still. A window that uses `translate` for its own
 * placement keeps its old animation (the move would undo it). Nothing on classroom boards or with calm motion.
 */
export function liquidWindows(onSlow: () => void = () => {}): void {
  if (document.documentElement.classList.contains('lite')) return;
  // Watch the frames while a window opens: two openings that stutter (owner, 22 Dec: "board pe kholne pe atak rahe
  // hain, kabhi blank") and this device is too slow for the glass drop: onSlow gives it the light look.
  let slow = 0, watching = false;
  const watch = () => {
    if (watching || document.documentElement.classList.contains('lite')) return;
    watching = true;
    const gaps: number[] = [];
    let last = performance.now();
    const t0 = last;
    const tick = (t: number) => {
      gaps.push(t - last);
      last = t;
      if (t - t0 < 400) return void requestAnimationFrame(tick);
      watching = false;
      if (document.visibilityState !== 'visible' || gaps.length < 2) return;
      const g = gaps.slice(1).sort((a, b) => a - b);
      const bad = g[Math.floor(g.length / 2)] > 30 || g.filter((x) => x > 70).length >= 2;
      if (bad && ++slow >= 2) onSlow();
    };
    requestAnimationFrame(tick);
  };
  const place = (el: HTMLElement) => {
    const cs = getComputedStyle(el);
    if (cs.animationName === 'lq-phone-in') return; // phones: a big window only fades (styles.css), no origin to measure
    if (cs.translate.split(' ').some((v) => v !== 'none' && parseFloat(v) !== 0) || !el.offsetWidth) return el.removeAttribute('data-lq');
    el.style.setProperty('animation', 'none', 'important'); // measure the window at rest (still before its first paint), then start again
    const r = el.getBoundingClientRect();
    el.style.removeProperty('animation');
    const k = r.width / el.offsetWidth || 1; // the window may be scaled for the screen (--ui)
    const [ox, oy] = cs.transformOrigin.split(' ').map(parseFloat);
    const root = document.documentElement.style;
    const tx = parseFloat(root.getPropertyValue('--tap-x')) || r.left + r.width / 2;
    const ty = parseFloat(root.getPropertyValue('--tap-y')) || r.top + r.height / 2;
    el.style.setProperty('--pop-ox', `${Math.round((tx - r.left) / k - ox)}px`);
    el.style.setProperty('--pop-oy', `${Math.round((ty - r.top) / k - oy)}px`);
  };
  new MutationObserver((list) => {
    if (calmMotion()) return;
    for (const m of list)
      for (const n of m.addedNodes) {
        if (!(n instanceof HTMLElement)) continue;
        const found = [...(n.matches(LIQUID) ? [n] : []), ...n.querySelectorAll<HTMLElement>(LIQUID)];
        if (found.length || n.matches('.popover')) watch();
        for (const el of found) {
          el.setAttribute('data-lq', ''); // an attribute: some windows rewrite their class on every render
          requestAnimationFrame(() => place(el));
        }
      }
  }).observe(document.body, { childList: true, subtree: true });
}

export const sleep = (ms: number): Promise<void> => new Promise((ok) => setTimeout(ok, ms));
