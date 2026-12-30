import { bbox } from './geometry';
import { picturesOn } from './io/assets';
import { Instruments } from './instruments';
import { PAGE, setPageSize } from './page';
import { drawBackground, drawEls, setAssetLoadCallback, setLazyImageLoader } from './renderer';
import { store } from './store';
import { calmMotion, toast } from './ui/panel';
import type { Camera, El, Rect, ToolId } from './types';

export interface Ptr {
  id: number;
  /** World coordinates */
  x: number;
  y: number;
  /** Screen (CSS px, relative to board) */
  sx: number;
  sy: number;
  p: number;
  type: string;
  width: number;
  height: number;
  shift: boolean;
  alt: boolean;
  ctrl: boolean;
  button: number;
  /** Intermediate samples since the last event (world coords + pressure). */
  samples: [number, number, number][];
  /** Predicted future samples (for low-latency wet ink). */
  predicted: [number, number, number][];
  time: number;
}

export interface Tool {
  cursor?: string;
  down(p: Ptr): void;
  move(p: Ptr): void;
  up(p: Ptr): void;
  cancel(): void;
  hover?(p: Ptr | null): void;
  /** Draw transient UI in world space. Return true to keep animating. */
  drawOverlay?(ctx: CanvasRenderingContext2D): boolean | void;
  /** Draw transient UI in screen space. */
  drawScreen?(ctx: CanvasRenderingContext2D): boolean | void;
  /** Elements to hide on the ink layer (e.g. during transform preview). */
  hidden?(): Set<string> | null;
  /** Redraw lines still being written on the wet-ink layer; true if any. */
  redrawWet?(ctx: CanvasRenderingContext2D): boolean;
  /** Where the lines still being written lie (board coordinates, line width included), for the wet canvas's box. */
  wetBounds?(): [number, number, number, number] | null;
  /** Once per frame, before drawing: add what was written since the last frame (wet ink). */
  frame?(): void;
  /** Where the pen tip of the line being written is (world units), or null: the tip canvas is placed there. */
  tipAt?(): [number, number] | null;
  /** Draw the last bit of the line up to the pen tip on the small tip canvas (world space). */
  drawTip?(ctx: CanvasRenderingContext2D): void;
  /** Extra world-space drawing on the ink layer (e.g. transform preview). */
  drawInk?(ctx: CanvasRenderingContext2D): void;
  onActivate?(): void;
  onDeactivate?(): void;
}

type Layer = 'bg' | 'ink' | 'overlay';

/** Size of the pen-tip canvas (CSS px): room for the last bit of a fast line and the guessed bit ahead. */
const TIP = 320;

/** Tools a finger may use even when "stylus only" is on: they edit, they do not write. */
const FINGER_TOOLS = new Set<ToolId>(['select', 'text', 'fill', 'tape']);

/**
 * Android classroom boards (and devices with few cores / little memory)
 * run in "lite" mode: fewer pixels per layer, no blur effects.
 * Settings ▸ Board mode sets it by hand (on or off, from the next opening); missing = decided by the device.
 */
export function liteDevice(): boolean {
  const set = store.settings.boardMode;
  if (typeof set === 'boolean') return set;
  if (store.settings.slowSeen) return true;
  const nav = navigator as Navigator & { deviceMemory?: number };
  const mq = (q: string) => typeof matchMedia === 'function' && matchMedia(q).matches;
  return liteFrom({
    ua: navigator.userAgent,
    cores: navigator.hardwareConcurrency,
    memory: nav.deviceMemory,
    touch: navigator.maxTouchPoints || 0,
    fine: mq('(any-pointer: fine)'),
    hover: mq('(any-hover: hover)'),
    minScreen: Math.min(screen.width, screen.height),
    robot: navigator.webdriver === true,
  });
}

/** The rule behind liteDevice(), from the facts a browser gives. */
export function liteFrom(d: { ua: string; cores?: number; memory?: number; touch: number; fine: boolean; hover: boolean; minScreen: number; robot?: boolean }): boolean {
  // iPad / iPhone are fast, but Safari reports a small, rounded core count: never take them for a classroom board.
  const apple = /iPad|iPhone/.test(d.ua) || (/Macintosh/.test(d.ua) && d.touch > 1);
  if (apple) return false;
  const modest = (d.cores || 8) <= 4 || (d.memory ?? 8) <= 3;
  const android = /Android/i.test(d.ua);
  const bigScreen = d.minScreen >= 700;
  // Chrome on a big Android panel opens sites as on a computer ("desktop site") and then leaves "Android" out of
  // its name: a big screen that only knows touch (no mouse, trackpad or pen that can hover) is a classroom board too.
  // (Not in the browser checks under e2e/: their pretend touch screen would look the same, and they pick board mode
  // themselves with a small core count.)
  const touchOnly = d.touch > 0 && !d.fine && !d.hover && !d.robot;
  return modest || (bigScreen && (android || touchOnly));
}

/** When a finger or pen last touched or moved on the board (background work waits until the teacher pauses). */
let lastInputAt = -1e9;
/** How long (ms) since the teacher last touched or moved on the board. */
export function inputIdleFor(): number {
  return performance.now() - lastInputAt;
}

/** Waits until the teacher has not touched the board for `ms` (owner, 21 Dec: "jab likhta hoon to poora dhyan likhne
 *  pe rahe"): background work (backup, retries, loading) calls this between its steps, so it pauses while writing. */
export async function whenQuiet(ms = 3000): Promise<void> {
  while (inputIdleFor() < ms) await new Promise((ok) => setTimeout(ok, Math.max(250, ms - inputIdleFor())));
}

export class Board {
  readonly el: HTMLElement;
  readonly bg: HTMLCanvasElement;
  readonly ink: HTMLCanvasElement;
  readonly overlay: HTMLCanvasElement;
  /** "Wet ink": the line being written, drawn bit by bit (no redraw per move). */
  readonly wet: HTMLCanvasElement;
  readonly wetCtx: CanvasRenderingContext2D;
  /** Pixels of the video being recorded (null = not recording). */
  recordPixels: number | null = null;
  /** Goes up whenever anything on the board's canvases changes: the lesson recorder copies a frame only then. */
  version = 0;
  /** Goes up when the background or the ink layer is drawn again (the recorder keeps the two merged until then). */
  baseVersion = 0;
  /** The wet-ink canvas holds something (an empty one is not copied into the video). */
  get wetShown(): boolean {
    return this.wetDirty || this.wetLater;
  }
  /** The overlay holds something. */
  get overlayShown(): boolean {
    return this.ovUsed;
  }
  private wetDirty = false;
  /** Finished lines just went onto the ink layer: clear the wet layer in the next frame (not the same one). */
  private wetLater = false;
  /**
   * A see-through line (highlighter, brush, …) just finished: its wet copy goes in the same frame as it appears on the
   * ink layer (one frame with both showed it twice as dark).
   */
  wetWithInk = false;
  /**
   * A small canvas that follows the pen tip and holds only the last bit of the line being written. Each full-screen
   * canvas that changes in a frame must be copied whole to the screen; with the tip on its own small canvas, writing
   * changes just one big canvas (wet ink) per frame instead of two, which halves the cost of a frame on boards.
   */
  readonly tip: HTMLCanvasElement;
  private tipCtx: CanvasRenderingContext2D;
  /** Where the tip canvas is (screen px) while it shows something; null = empty. */
  tipPlace: { x: number; y: number; s: number } | null = null;
  /** The overlay had something drawn on it last frame (when not, an empty overlay is left untouched). */
  private ovUsed = true;
  private bgCtx: CanvasRenderingContext2D;
  private inkCtx: CanvasRenderingContext2D;
  private ovCtx: CanvasRenderingContext2D;
  w = 0;
  h = 0;
  dpr = 1;
  tools = new Map<ToolId, Tool>();
  /** Tool temporarily overriding the active one (palm eraser, space-pan). */
  private override: Tool | null = null;
  readonly instruments: Instruments;
  /** Extra screen-space overlay painters (spotlight, etc.). */
  /** Elements hidden from the ink layer (e.g. while being edited). */
  hiddenIds = new Set<string>();
  screenPainters = new Set<(ctx: CanvasRenderingContext2D) => boolean | void>();
  private dirty = new Set<Layer>();
  private raf = 0;
  private animating = false;

  // Gesture state
  private pointers = new Map<number, Ptr>();
  private routed = new Map<number, 'tool' | 'gesture' | 'pan' | 'instrument' | 'override' | 'ignore'>();
  /** When each pointer was last heard from, where it started, and when. */
  private lastSeen = new Map<number, number>();
  private downAt = new Map<number, number>();
  private startPos = new Map<number, [number, number]>();
  /** Typical finger contact size on this screen (for palm detection). */
  private touchSizes: number[] = [];
  private gesture: { ids: [number, number]; startDist: number; startAngle: number; cam: Camera; wx: number; wy: number; held?: boolean } | null = null;
  /** Set by the app: go to the next (1) or previous (-1) page after a page swipe or a wheel turn on the fixed board. */
  onPageScroll: ((dir: 1 | -1) => void) | null = null;
  private wheelSum = 0;
  private wheelAt = 0;
  private wheelRest = 0;
  /** May a swipe or the wheel turn pages now? (the board is fixed and the teacher has not switched it off) */
  private get pageScroll(): boolean {
    return !this.free && store.settings.scrollPages !== false && !!this.onPageScroll;
  }
  private panStart: { sx: number; sy: number; cam: Camera } | null = null;
  spaceDown = false;
  /** A stylus has been used in this session. */
  private sawPen = false;
  /** When a stylus last touched or hovered: a finger right then is probably a palm. */
  private lastPenAt = -1e9;
  /** When the "stylus only" hint was last shown (at most every 15 s). */
  private penOnlyHintAt = -1e9;
  private lastHover: Ptr | null = null;

  constructor(container: HTMLElement) {
    this.el = container;
    const mk = (cls: string, desync: boolean) => {
      const c = document.createElement('canvas');
      c.className = `layer ${cls}`;
      container.appendChild(c);
      const ctx = c.getContext('2d', desync ? { desynchronized: true } : undefined)!;
      return [c, ctx] as const;
    };
    [this.bg, this.bgCtx] = mk('bg', false);
    [this.ink, this.inkCtx] = mk('ink', false);
    [this.wet, this.wetCtx] = mk('wet', false);
    [this.tip, this.tipCtx] = mk('tip', false);
    // (No "desynchronized" canvases: on some Android boards they show wrong
    // colours and stutter.)
    [this.overlay, this.ovCtx] = mk('overlay', false);
    // Note when something is drawn on the overlay, so an overlay that stays empty is not cleared (changed) every frame.
    const ov = this.ovCtx as unknown as Record<string, (...a: unknown[]) => unknown>;
    for (const m of ['fill', 'stroke', 'fillRect', 'strokeRect', 'fillText', 'strokeText', 'drawImage', 'putImageData']) {
      const f = ov[m];
      ov[m] = (...a: unknown[]) => {
        this.ovUsed = true;
        return f.apply(this.ovCtx, a);
      };
    }
    this.instruments = new Instruments(this);

    new ResizeObserver(() => this.resize()).observe(container);
    this.resize();
    // Pages of a kept PDF are drawn when first shown (pdf.js loads only then).
    setLazyImageLoader((src, early) => (src.startsWith('asset:') ? import('./io/assets').then((m) => m.assetURL(src)) : import('./io/pdfpages').then((m) => m.pageURL(src, early))));
    setAssetLoadCallback((src) => {
      // (one of another notebook, for its cover: a full page is not drawn again for that)
      if (src && !store.doc.pages.some((p) => picturesOn(p).some((e) => e.src === src))) return;
      this.inkState = null;
      this.invalidate('ink');
    });
    this.bindEvents();

    // Classroom boards: an older version turned "Stylus only" on by itself when the board reported a touch as a
    // stylus; fingers and the board's pen then stopped writing and erasing. Switch it off once there.
    if (liteDevice() && !store.settings.penOnlyBoardFix) store.setSettings({ penOnly: false, penOnlyBoardFix: true });
    store.on('doc', () => this.invalidate('bg', 'ink', 'overlay'));
    store.on('page', () => {
      this.cancelAll();
      this.ensureCam();
      this.invalidate('bg', 'ink', 'overlay');
    });
    store.on('doc', () => this.ensureCam());
    store.on('camera', () => this.invalidate('bg', 'ink', 'overlay'));
    store.on('selection', () => this.invalidate('overlay'));
    let active = store.tool.tool;
    store.on('tool', () => {
      // the tool changed: the old one finishes up, the new one gets ready
      if (store.tool.tool !== active) {
        this.tools.get(active)?.onDeactivate?.();
        active = store.tool.tool;
        this.tools.get(active)?.onActivate?.();
      }
      this.updateCursor();
      this.invalidate('overlay');
    });
    queueMicrotask(() => this.tools.get(active)?.onActivate?.());
  }

  get tool(): Tool {
    return this.override ?? this.tools.get(store.tool.tool)!;
  }

  get cam(): Camera {
    return store.camera;
  }

  // ---- coordinates ---------------------------------------------------------

  toWorld(sx: number, sy: number): [number, number] {
    const c = this.cam;
    return [sx / c.z + c.x, sy / c.z + c.y];
  }

  toScreen(x: number, y: number): [number, number] {
    const c = this.cam;
    return [(x - c.x) * c.z, (y - c.y) * c.z];
  }


  viewRect(): Rect {
    const c = this.cam;
    return { x: c.x, y: c.y, w: this.w / c.z, h: this.h / c.z };
  }

  /** World units per screen pixel. */
  get px(): number {
    return 1 / this.cam.z;
  }

  // ---- camera ----------------------------------------------------------------

  /** Screen space kept free around the page (toolbars, clock). Set by the app. */
  insets = { top: 0, right: 0, bottom: 0, left: 0 };

  /**
   * Change the free area (toolbar moved to another edge). Pages showing the
   * whole page are fitted again to the new area; zoomed pages keep the same
   * part of the page and zoom.
   */
  setInsets(next: { top: number; right: number; bottom: number; left: number }, glide = false): void {
    const o = this.insets;
    if (o.top === next.top && o.right === next.right && o.bottom === next.bottom && o.left === next.left) return;
    const from = { ...this.cam };
    if (!this.w || !this.h) {
      this.insets = next;
      return;
    }
    const old = this.fitCam();
    const near = (c: Camera) => Math.abs(c.z - old.z) < 1e-3 && Math.abs(c.x - old.x) * c.z < 1 && Math.abs(c.y - old.y) * c.z < 1;
    const kept = [...store.cameras].map(([id, c]) => [id, near(c) ? null : this.viewOf(c)] as const);
    this.insets = next;
    const fit = this.fitCam();
    for (const [id, v] of kept) store.cameras.set(id, v ? this.camOf(v) : { ...fit });
    this.invalidate('bg', 'ink', 'overlay');
    // a side panel opened or closed: the page slides over to its new place instead of jumping
    if (glide) this.glideFrom(from, true);
  }

  /** Zoom at which the whole page just fits on screen. */
  get fitZ(): number {
    const i = this.insets;
    return Math.max(0.05, Math.min((this.w - i.left - i.right) / PAGE.w, (this.h - i.top - i.bottom) / PAGE.h));
  }

  /** Camera showing the whole page, centred in the free area. */
  private fitCam(): Camera {
    const z = this.fitZ, i = this.insets;
    const cx = i.left + (this.w - i.left - i.right) / 2;
    const cy = i.top + (this.h - i.top - i.bottom) / 2;
    return { x: PAGE.x + PAGE.w / 2 - cx / z, y: PAGE.y + PAGE.h / 2 - cy / z, z };
  }

  /**
   * A view described relative to the whole-page view: zoom as a multiple of
   * the fitted zoom, centre as page fractions. Survives a new screen size or
   * an app restart (the same part of the page, at the same zoom).
   */
  viewOf(c: Camera): { rel: number; u: number; v: number } {
    const f = this.fitCam(), i = this.insets;
    const cx = c.x + (i.left + (this.w - i.left - i.right) / 2) / c.z;
    const cy = c.y + (i.top + (this.h - i.top - i.bottom) / 2) / c.z;
    const fx = f.x + (i.left + (this.w - i.left - i.right) / 2) / f.z;
    const fy = f.y + (i.top + (this.h - i.top - i.bottom) / 2) / f.z;
    return { rel: c.z / f.z, u: (cx - fx) / PAGE.w, v: (cy - fy) / PAGE.h };
  }

  camOf(view: { rel: number; u: number; v: number }): Camera {
    const f = this.fitCam(), i = this.insets;
    const z = Math.max(0.05, view.rel * f.z);
    const fx = f.x + (i.left + (this.w - i.left - i.right) / 2) / f.z;
    const fy = f.y + (i.top + (this.h - i.top - i.bottom) / 2) / f.z;
    const cx = fx + view.u * PAGE.w, cy = fy + view.v * PAGE.h;
    return { x: cx - (i.left + (this.w - i.left - i.right) / 2) / z, y: cy - (i.top + (this.h - i.top - i.bottom) / 2) / z, z };
  }

  get isFit(): boolean {
    return Math.abs(this.cam.z - this.fitZ) < 1e-3;
  }

  /**
   * The board never drifts: you cannot zoom out past the page, and when
   * zoomed in you can only move around inside it.
   */
  private lastHandTap = { t: 0, x: 0, y: 0 };

  /** May the view move / zoom right now? Only in slide mode (✋). */
  private get free(): boolean {
    return store.tool.slide || store.readOnly;
  }

  setCam(c: Camera): void {
    const fit = this.fitCam();
    // Slide mode off: the board is completely fixed. Nothing a finger, pen,
    // pinch or wheel does moves it (it stays wherever it was left).
    if (!this.free) return;
    // Free board: slide anywhere (the board goes on beyond the page),
    // zoom from a wide overview up to 6× the page.
    const z = Math.max(fit.z * 0.3, Math.min(fit.z * 6, c.z));
    store.setCamera({ x: c.x, y: c.y, z });
  }

  /** Showing the starting view (the whole page)? */
  get isHome(): boolean {
    const f = this.fitCam(), c = this.cam;
    return Math.abs(c.z - f.z) < 1e-3 && Math.abs(c.x - f.x) * c.z < 1 && Math.abs(c.y - f.y) * c.z < 1;
  }

  /**
   * The colour shown at a screen point, for the colour picker: the strongest ink near the finger (a thin line is easy
   * to hit), else the page itself (its colour, or the PDF page / picture under it).
   */
  colorAt(sx: number, sy: number): string {
    const d = this.dpr, W = this.ink.width, H = this.ink.height, R = Math.round(3 * d);
    const cx = Math.max(0, Math.min(W - 1, Math.round(sx * d))), cy = Math.max(0, Math.min(H - 1, Math.round(sy * d)));
    const x0 = Math.max(0, cx - R), y0 = Math.max(0, cy - R), w = Math.min(W, cx + R + 1) - x0, h = Math.min(H, cy + R + 1) - y0;
    const ink = this.inkCtx.getImageData(x0, y0, w, h).data;
    let best = -1, ba = 0;
    for (let i = 0; i < ink.length; i += 4) if (ink[i + 3] > ba) [ba, best] = [ink[i + 3], i];
    const hex = (r: number, g: number, b: number) => '#' + [r, g, b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
    if (ba > 160) return hex(ink[best], ink[best + 1], ink[best + 2]);
    // the page: what the ink layer shows over the background (a PDF page is on the ink layer, under the writing)
    const k = (cy - y0) * w * 4 + (cx - x0) * 4, a = ink[k + 3] / 255;
    const bg = this.bgCtx.getImageData(cx, cy, 1, 1).data;
    return hex(ink[k] * a + bg[0] * (1 - a), ink[k + 1] * a + bg[1] * (1 - a), ink[k + 2] * a + bg[2] * (1 - a));
  }

  /**
   * Writing that comes from somewhere else (the zoom-writing strip): the event goes to the tool in use as if it were on
   * the board, `map` turning each screen point (client px) into a point on the page.
   */
  feed(e: PointerEvent, map: (cx: number, cy: number) => [number, number]): void {
    lastInputAt = performance.now();
    const all = typeof e.getCoalescedEvents === 'function' ? e.getCoalescedEvents() : [];
    const conv = (ev: PointerEvent): [number, number, number] => [...map(ev.clientX, ev.clientY), this.pressure(ev)];
    const [x, y] = map(e.clientX, e.clientY);
    const [sx, sy] = this.toScreen(x, y);
    const p: Ptr = {
      id: e.pointerId + 7000, x, y, sx, sy, p: this.pressure(e), type: e.pointerType, width: e.width, height: e.height,
      shift: false, alt: false, ctrl: false, button: e.button,
      samples: all.length ? all.map(conv) : [[x, y, this.pressure(e)]], predicted: [], time: e.timeStamp,
    };
    if (e.type === 'pointerdown') this.tool.down(p);
    else if (e.type === 'pointermove') this.tool.move(p);
    else this.tool.up(p);
    this.invalidate('overlay');
  }

  /** Give a page that has never been shown the fitted view. */
  ensureCam(): void {
    if (!store.cameras.has(store.page.id) || store.camera.z < this.fitZ * 0.3 - 1e-3) store.setCamera(this.fitCam());
  }

  panBy(dsx: number, dsy: number): void {
    const c = this.cam;
    this.setCam({ x: c.x - dsx / c.z, y: c.y - dsy / c.z, z: c.z });
  }

  zoomAt(sx: number, sy: number, factor: number): void {
    const c = this.cam;
    const z = c.z * factor;
    const [wx, wy] = this.toWorld(sx, sy);
    this.setCam({ x: wx - sx / z, y: wy - sy / z, z });
  }

  /** Back to the whole page (gliding there when the teacher asked for it). */
  fitPage(glide = false): void {
    const from = this.cam;
    store.setCamera(this.fitCam());
    if (glide) this.glideFrom(from);
  }

  // ---- short board animations (only on a button press, never while writing) -----------------------------------

  private fx: { ghost: HTMLCanvasElement | null; anims: Animation[] } = { ghost: null, anims: [] };
  /** Reduced motion asked for: no board animations. Classroom boards (lite) get only the cheap ones. */
  private fxOff(): boolean {
    return calmMotion() || !this.bg.animate;
  }
  private fxLite(): boolean {
    return document.documentElement.classList.contains('lite');
  }
  /** Recent finger positions while the board is slid (one finger in slide mode, or two fingers): the last 100 ms. */
  private track: { x: number; y: number; z: number; t: number }[] = [];
  private coastRaf = 0;
  private trackAt(x: number, y: number): void {
    const t = performance.now();
    this.track.push({ x, y, z: this.cam.z, t });
    while (this.track.length > 2 && t - this.track[0].t > 100) this.track.shift();
  }
  private stopCoast(): void {
    if (this.coastRaf) cancelAnimationFrame(this.coastRaf);
    this.coastRaf = 0;
  }
  /**
   * A quick flick: the board keeps sliding and slows down softly, like a list on a tablet. Only after a real flick
   * (the finger still moving when it lifts, not a pinch); a new touch stops it at once. Each frame is one view change,
   * the same work as sliding with the finger. Not on classroom boards or with animations off.
   */
  private coast(): void {
    const tr = this.track;
    this.track = [];
    if (tr.length < 2 || this.fxOff() || this.fxLite() || !this.free) return;
    const a = tr[0], b = tr[tr.length - 1], now = performance.now();
    const dt = b.t - a.t;
    if (now - b.t > 60 || dt < 16 || Math.abs(b.z / a.z - 1) > 0.02) return;
    let vx = (b.x - a.x) / dt, vy = (b.y - a.y) / dt; // screen px per ms
    const sp = Math.hypot(vx, vy);
    if (sp < 0.35) return;
    if (sp > 2.5) {
      vx *= 2.5 / sp;
      vy *= 2.5 / sp;
    }
    let last = now;
    const step = (t: number) => {
      const d = Math.min(32, t - last);
      last = t;
      const c = this.cam;
      this.setCam({ x: c.x - (vx * d) / c.z, y: c.y - (vy * d) / c.z, z: c.z });
      const k = Math.exp(-d / 260); // a short glide (at most about 650 px): the teacher stays near what was written
      vx *= k;
      vy *= k;
      this.coastRaf = Math.hypot(vx, vy) < 0.02 ? 0 : requestAnimationFrame(step);
    };
    this.coastRaf = requestAnimationFrame(step);
  }

  /** Ends a running board animation at once (a new one starts, or the teacher is quick). */
  private stopFx(): void {
    this.stopCoast();
    for (const a of this.fx.anims) a.cancel();
    this.fx.ghost?.remove();
    this.fx = { ghost: null, anims: [] };
  }
  /**
   * Rubber band at the zoom limits: pinching past the largest or smallest zoom lets the board give a little (with
   * growing resistance) and it springs back when the fingers lift. `over` is asked zoom / allowed zoom (1 = within).
   * Only a CSS transform on the layers (cheap, so also on classroom boards); none with calm motion.
   */
  private stretchK = 1;
  /** Behind the moving layers the page colour shows (not the white of the window) while they slide or shrink. */
  private backFill(): void {
    if (this.el.style.backgroundColor !== store.page.bg) this.el.style.backgroundColor = store.page.bg;
  }
  private stretch(over: number, x: number, y: number): void {
    if (this.fxOff()) return;
    const k = over >= 1 ? 1 + Math.min(0.12, (over - 1) * 0.35) : 1 - Math.min(0.1, (1 - over) * 0.35);
    if (Math.abs(k - this.stretchK) < 1e-3) return;
    this.stretchK = k;
    this.backFill();
    // growing: every layer (nothing behind shows); shrinking: only the writing, so no empty edge appears
    for (const l of [this.bg, this.ink, this.overlay]) {
      l.style.transformOrigin = `${x}px ${y}px`;
      l.style.transform = k === 1 || (k < 1 && l === this.bg) ? '' : `scale(${k})`;
    }
  }
  private unstretch(): void {
    const k = this.stretchK;
    if (k === 1) return;
    this.stretchK = 1;
    for (const l of k < 1 ? [this.ink, this.overlay] : [this.bg, this.ink, this.overlay]) {
      const o = l.style.transformOrigin;
      l.style.transform = '';
      if (l.animate) l.animate([{ transformOrigin: o, transform: `scale(${k})` }, { transformOrigin: o, transform: 'none' }], { duration: 280, easing: 'cubic-bezier(0.3, 1.3, 0.5, 1)' });
    }
  }
  /**
   * Fixed board, finger swept up or down: the page follows the finger (half its way), and at the first / last page it
   * gives with growing resistance and stretches a little from that edge, like iOS / Android overscroll. On release
   * it turns from where it is (turn() starts from `turnFrom`) or springs back. Only a transform on the three layers
   * (cheap, also on classroom boards); none with calm motion.
   */
  private pullY = 0;
  /** A finger tried to write with "stylus only" on: the hint waits for the lift (a page swipe is not a mistake). */
  private penOnlyHint = false;
  private sayPenOnly(swiped: boolean): void {
    if (!this.penOnlyHint) return;
    this.penOnlyHint = false;
    if (swiped) return;
    this.penOnlyHintAt = performance.now();
    toast('"Stylus only" is on: fingers do not draw, erase or point. Turn it off in Menu ▸ Settings ▸ Stylus only', 4500);
  }
  private turnFrom = 0;
  private pull(dx: number, dy: number): void {
    if (this.fxOff()) return;
    if (Math.abs(dy) < Math.abs(dx) * 1.2) dy = 0;
    const H = this.h || 1, a = Math.abs(dy), sg = Math.sign(dy);
    const to = store.index + (dy < 0 ? 1 : -1);
    const can = this.pageScroll && dy !== 0 && to >= 0 && to < store.doc.pages.length;
    // rubber band: (1 - 1 / (x c / d + 1)) d, the curve iOS uses (c = 0.55)
    const d = H * (can ? 0.45 : 0.22);
    const y = sg * d * (1 - 1 / ((a * 0.55) / d + 1));
    this.pullY = y;
    this.backFill();
    const s = can || !y ? 1 : 1 + Math.min(0.035, (Math.abs(y) / H) * 0.3);
    for (const l of [this.bg, this.ink, this.overlay]) {
      l.style.transformOrigin = y > 0 ? '50% 0' : '50% 100%';
      l.style.transform = y ? `translateY(${y.toFixed(1)}px)${s !== 1 ? ` scaleY(${s.toFixed(4)})` : ''}` : '';
    }
  }
  /** The finger lifted after a pull: the page turns (`dir`) from where it is, or springs back softly. */
  private endPull(dir: 1 | -1 | 0): void {
    const y = this.pullY;
    if (!y) return void (dir && this.onPageScroll?.(dir));
    this.pullY = 0;
    const was = [this.bg, this.ink, this.overlay].map((l) => [l, l.style.transformOrigin, l.style.transform] as const);
    for (const [l] of was) l.style.transform = '';
    const to = store.index + dir;
    if (dir && to >= 0 && to < store.doc.pages.length) {
      this.turnFrom = y;
      this.onPageScroll?.(dir);
      this.turnFrom = 0;
      return;
    }
    for (const [l, o, t] of was) l.animate([{ transformOrigin: o, transform: t }, { transformOrigin: o, transform: 'none' }], { duration: 420, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' });
  }
  /** A pull that ends without a release (touch lost, cancel): the page goes straight back. */
  private dropPull(): void {
    this.penOnlyHint = false;
    if (!this.pullY) return;
    this.pullY = 0;
    for (const l of [this.bg, this.ink, this.overlay]) l.style.transform = '';
  }
  /** "No page before this one": the board gives a small bump to the side and settles (Prev on the first page). */
  bump(dir: 1 | -1): void {
    if (this.fxOff()) return;
    this.stopFx();
    // only the writing moves (the page background stays, so no empty edge shows at the side)
    const anims = [this.ink, this.overlay].map((l) =>
      l.animate([{ transform: 'none' }, { transform: `translateX(${dir * 28}px)`, offset: 0.35 }, { transform: 'none' }], { duration: 340, easing: 'cubic-bezier(0.3, 0.7, 0.3, 1)' }),
    );
    this.fx = { ghost: null, anims };
  }

  /** Draws what is pending now, so an animation starts from the new picture (no one-frame flash of the old one). */
  private renderNow(): void {
    if (this.raf) cancelAnimationFrame(this.raf);
    this.frame();
  }

  /**
   * The picture of the old page for a page turn. Kept for a few seconds and used again, so flipping through pages
   * does not make (and the GPU take in) a new full-screen canvas on every tap: that was a small hitch at the start.
   */
  private ghostCv: HTMLCanvasElement | null = null;
  private ghostDrop = 0;
  private ghostCanvas(): HTMLCanvasElement {
    let c = this.ghostCv;
    if (!c || c.width !== this.bg.width || c.height !== this.bg.height) {
      c = this.ghostCv = document.createElement('canvas');
      c.className = 'layer fx-ghost';
      c.width = this.bg.width;
      c.height = this.bg.height;
    }
    // Shown at the board's size, like the other layers: without it a canvas shows at its own pixel size, so on a
    // phone or iPad (2-3 device pixels a point) the old picture showed 2-3 times too big while it faded (undo dimmed
    // the whole page and pieces of the writing flashed near the toolbar).
    c.style.width = `${this.w}px`;
    c.style.height = `${this.h}px`;
    clearTimeout(this.ghostDrop);
    this.ghostDrop = window.setTimeout(() => {
      if (this.ghostCv && !this.ghostCv.isConnected) this.ghostCv = null;
    }, 10000);
    return c;
  }

  /**
   * Changes what the board shows with a short animation: 'next' / 'prev' turn the page sideways, 'new' brings a
   * fresh page, 'fade' melts the old picture into the new one (undo, redo). The old view is copied once into a
   * picture that slides and fades away above the new one; only that picture and the two layers move (cheap).
   * Classroom boards: the new page only fades in (no copy). Nothing under reduced motion.
   */
  turn(kind: 'next' | 'prev' | 'new' | 'fade' | 'up' | 'down', change: () => void): void {
    this.stopFx();
    if (this.fxOff() || (kind === 'fade' && this.fxLite())) return change();
    const page = store.page.id, rev = store.doc.rev, from = this.turnFrom;
    let ghost: HTMLCanvasElement | null = null;
    if (!this.fxLite()) {
      this.renderNow();
      ghost = this.ghostCanvas();
      const g = ghost.getContext('2d')!;
      g.clearRect(0, 0, ghost.width, ghost.height);
      g.drawImage(this.bg, 0, 0);
      g.drawImage(this.ink, 0, 0);
    }
    change();
    if (kind === 'fade' ? store.doc.rev === rev : store.page.id === page) return;
    this.renderNow();
    const anims: Animation[] = [];
    const d = Math.min(64, this.w * 0.06);
    const ease = 'cubic-bezier(0.22, 1, 0.36, 1)';
    if (ghost) {
      this.ink.after(ghost);
      // after a finger pull the old page goes on from where the finger left it (no jump back to the middle)
      const vy = kind === 'down' ? d : -d;
      const start = from ? `translateY(${from}px)` : 'none';
      const out = kind === 'fade' ? 'none' : kind === 'up' || kind === 'down' ? `translateY(${from + vy}px)` : `translateX(${kind === 'prev' ? d : -d}px)`;
      const a = ghost.animate([{ opacity: 1, transform: start }, { opacity: 0, transform: out }], { duration: kind === 'fade' ? 200 : 300, easing: 'cubic-bezier(0.33, 0, 0.2, 1)', fill: 'forwards' });
      a.onfinish = () => this.stopFx();
      anims.push(a);
    }
    if (kind !== 'fade') {
      const inFrom = this.fxLite() ? 'none' : kind === 'new' ? 'scale(0.97)' : kind === 'up' || kind === 'down' ? `translateY(${kind === 'down' ? -d : d}px)` : `translateX(${kind === 'prev' ? -d : d}px)`;
      // only the ink moves: the paper stays put under the fading copy, so the middle of the turn never looks washed out
      for (const l of [this.ink]) anims.push(l.animate([{ opacity: 0, transform: inFrom }, { opacity: 1, transform: 'none' }], { duration: this.fxLite() ? 200 : 360, easing: ease }));
    }
    this.fx = { ghost, anims };
  }

  /**
   * The view jumped (whole page, double-tap zoom): the new view is drawn once and its layers glide from where the old
   * view was to their place (a move and a scale of the drawn picture only: cheap, also on classroom boards).
   */
  glideFrom(o: Camera, always = false): void {
    this.stopFx();
    const c = this.cam;
    if (this.fxOff() || (!this.free && !always)) return;
    const k = o.z / c.z, tx = (c.x - o.x) * o.z, ty = (c.y - o.y) * o.z;
    if (Math.abs(k - 1) < 1e-3 && Math.abs(tx) < 1 && Math.abs(ty) < 1) return;
    this.backFill();
    this.renderNow();
    const anims = [this.bg, this.ink, this.overlay].map((l) =>
      l.animate([{ transformOrigin: '0 0', transform: `translate(${tx}px, ${ty}px) scale(${k})` }, { transformOrigin: '0 0', transform: 'none' }], { duration: 320, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }),
    );
    this.fx = { ghost: null, anims };
  }

  centerOn(r: Rect): void {
    const c = this.cam;
    this.setCam({ x: r.x + r.w / 2 - this.w / 2 / c.z, y: r.y + r.h / 2 - this.h / 2 / c.z, z: c.z });
  }

  // ---- rendering -------------------------------------------------------------

  resize(): void {
    // Keep every page's zoom and place across a new screen size.
    const keep = this.w && this.h ? [...store.cameras].map(([id, c]) => [id, this.viewOf(c)] as const) : [];
    const r = this.el.getBoundingClientRect();
    this.rect = { left: r.left, top: r.top };
    this.w = r.width;
    this.h = r.height;
    // Sharp on retina phones, but cap the pixel count so 4K / 86" panels
    // (three full-screen layers) stay fast.
    const area = Math.max(1, r.width * r.height);
    // Pixel budget per layer: full 4K on strong devices; lighter on modest
    // classroom boards (few cores / little memory) so writing never lags.
    // Classroom boards (Android panels) and modest devices get a lighter
    // budget so writing never lags; iPads, laptops and phones stay sharp.
    // Boards: up to ~3.2 million pixels a layer (5 M made writing lag on
    // a real 86" board).
    const budget = liteDevice() ? 3_200_000 : 8_400_000;
    // (a board whose screen is huge in CSS pixels, e.g. a 4K panel at pixel ratio 1, may draw a little below 1:1:
    // four layers of 8 million pixels each made writing lag; lines stay clean at 0.7)
    this.dpr = Math.max(liteDevice() ? 0.7 : 1, Math.min(window.devicePixelRatio || 1, 2.5, Math.sqrt(budget / area)));
    // While a lesson video is recorded, draw at the video's size (up to 4K) so it is sharp.
    if (this.recordPixels) this.dpr = Math.min(4, Math.max(this.dpr, Math.sqrt(this.recordPixels / area)));
    // Same size as before (a toolbar change asked for a resize): leave the canvases alone. Setting a canvas's size wipes
    // it even when the size does not change, and a frame drawn before the redraw flashed the empty board (white on phones).
    const cw = Math.round(r.width * this.dpr), ch = Math.round(r.height * this.dpr);
    const same = this.ink.width === cw && this.ink.height === ch && this.ink.style.width === `${r.width}px` && this.ink.style.height === `${r.height}px`;
    if (same) {
      setPageSize(this.w, this.h);
      // nothing to draw again: the view only changes through the camera, which redraws by itself
      if (this.w && this.h) this.ensureCam();
      return;
    }
    for (const c of [this.bg, this.ink, this.wet, this.overlay]) {
      c.width = cw;
      c.height = ch;
      c.style.width = `${r.width}px`;
      c.style.height = `${r.height}px`;
    }
    this.wetFull = !liteDevice();
    if (!this.wetFull) this.placeWet(0, 0, 0, 0);
    else {
      this.wetBox = { x: 0, y: 0, w: cw, h: ch };
      this.wet.style.transform = '';
      this.wet.style.visibility = '';
    }
    const ts = Math.round(TIP * this.dpr);
    this.tip.width = this.tip.height = ts;
    this.tip.style.width = this.tip.style.height = `${ts / this.dpr}px`;
    this.tipPlace = null;
    this.ovUsed = true;
    setPageSize(this.w, this.h);
    // Resizing a canvas wipes it: draw every layer from scratch.
    this.inkState = null;
    this.bgKey = '';
    // A really new screen size: every page goes back to its fitted view.
    const size = `${Math.round(this.w)}x${Math.round(this.h)}`;
    if (size !== this.lastSize) {
      if (this.lastSize) for (const [id, v] of keep) store.cameras.set(id, this.camOf(v));
      this.lastSize = size;
    }
    if (this.w && this.h) this.ensureCam();
    this.invalidate('bg', 'ink', 'overlay');
  }

  invalidate(...layers: Layer[]): void {
    for (const l of layers) this.dirty.add(l);
    if (layers.includes('ink')) this.inkFull = true;
    if (!this.raf) this.raf = requestAnimationFrame(() => this.frame());
  }

  /** Part of the ink layer that a tool changed (world units); null = none. */
  private inkDirty: Rect | null = null;
  /** The whole ink layer must be drawn again this frame. */
  private inkFull = false;
  /** What the last full ink drawing was made from (to allow redrawing just a part). */
  private inkView: { els: El[]; cam: Camera; w: number; h: number; dpr: number } | null = null;

  /**
   * A tool changed only this area of the ink layer (eraser, moving a
   * selection): redraw just that part instead of the whole page. On a full
   * page of writing this keeps erasing and dragging smooth on slow boards.
   */
  markInk(r: Rect): void {
    const d = this.inkDirty;
    this.inkDirty = d
      ? { x: Math.min(d.x, r.x), y: Math.min(d.y, r.y), w: Math.max(d.x + d.w, r.x + r.w) - Math.min(d.x, r.x), h: Math.max(d.y + d.h, r.y + r.h) - Math.min(d.y, r.y) }
      : r;
    this.dirty.add('ink');
    if (!this.raf) this.raf = requestAnimationFrame(() => this.frame());
  }

  /** Ask for a frame without redrawing any layer (a tool has new wet ink to add). */
  schedule(): void {
    if (!this.raf) this.raf = requestAnimationFrame(() => this.frame());
  }

  /** Render immediately (used for low-latency wet ink). */
  flushOverlay(): void {
    this.version++;
    this.renderOverlay();
    this.dirty.delete('overlay');
  }

  /**
   * Classroom boards: the wet-ink canvas covers only the lines being written (a box in the board's device pixels),
   * not the whole screen. A board whose browser draws canvases without the GPU copies every changed canvas whole to
   * the screen in every frame: a full-screen wet layer cost about 20 ms a frame there (writing lagged), a box around
   * a word costs almost nothing. Elsewhere (GPU canvases) the full-screen layer stays.
   */
  private wetFull = true;
  /** Where the wet canvas sits (device pixels of the board; w = 0: nothing being written). */
  private wetBox = { x: 0, y: 0, w: 0, h: 0 };
  private placeWet(x: number, y: number, w: number, h: number): void {
    const b = this.wetBox, c = this.wet, d = this.dpr;
    Object.assign(b, { x, y, w, h });
    c.width = Math.max(1, w);
    c.height = Math.max(1, h);
    c.style.width = `${Math.max(1, w) / d}px`;
    c.style.height = `${Math.max(1, h) / d}px`;
    c.style.transform = `translate(${x / d}px, ${y / d}px)`;
    c.style.visibility = w && h ? '' : 'hidden';
  }
  /** A box in board coordinates as a box of the board's device pixels, with room to grow, kept on the screen. */
  private wetRect(x1: number, y1: number, x2: number, y2: number): [number, number, number, number] {
    const c = this.cam, k = c.z * this.dpr, m = Math.round(160 * this.dpr);
    const X1 = Math.max(0, Math.floor((x1 - c.x) * k) - m), Y1 = Math.max(0, Math.floor((y1 - c.y) * k) - m);
    const X2 = Math.min(this.ink.width, Math.ceil((x2 - c.x) * k) + m), Y2 = Math.min(this.ink.height, Math.ceil((y2 - c.y) * k) + m);
    return [X1, Y1, Math.max(0, X2 - X1), Math.max(0, Y2 - Y1)];
  }
  private wetTransform(ctx: CanvasRenderingContext2D): void {
    const c = this.cam, d = this.dpr, b = this.wetBox;
    ctx.setTransform(d * c.z, 0, 0, d * c.z, -c.x * c.z * d - b.x, -c.y * c.z * d - b.y);
  }
  /**
   * The tool is about to add wet ink inside this box (board coordinates, line width included). On classroom boards
   * the wet canvas grows to take it in; true when it grew (it was cleared and the tool drew its lines again).
   */
  wetFit(x1: number, y1: number, x2: number, y2: number): boolean {
    if (this.wetFull) return false;
    const c = this.cam, k = c.z * this.dpr, b = this.wetBox;
    const X1 = Math.floor((x1 - c.x) * k), Y1 = Math.floor((y1 - c.y) * k), X2 = Math.ceil((x2 - c.x) * k), Y2 = Math.ceil((y2 - c.y) * k);
    const W = this.ink.width, H = this.ink.height;
    if (b.w && Math.max(0, X1) >= b.x && Math.max(0, Y1) >= b.y && Math.min(W, X2) <= b.x + b.w && Math.min(H, Y2) <= b.y + b.h) return false;
    const r = this.wetRect(x1, y1, x2, y2);
    if (b.w) {
      // Grow a good step ahead on the side the writing is going (half the box, up to 400 px more): a line written
      // fast across the board grew the box (a new canvas, the line drawn again) about every 5 frames; now a few times.
      const m = (n: number) => Math.min(Math.round(n / 2), Math.round(400 * this.dpr));
      let nx = Math.min(b.x, r[0]), ny = Math.min(b.y, r[1]);
      let ex = Math.max(b.x + b.w, r[0] + r[2]), ey = Math.max(b.y + b.h, r[1] + r[3]);
      if (nx < b.x) nx = Math.max(0, nx - m(b.w));
      if (ex > b.x + b.w) ex = Math.min(W, ex + m(b.w));
      if (ny < b.y) ny = Math.max(0, ny - m(b.h));
      if (ey > b.y + b.h) ey = Math.min(H, ey + m(b.h));
      r[0] = nx;
      r[1] = ny;
      r[2] = ex - nx;
      r[3] = ey - ny;
    }
    if (r[0] === b.x && r[1] === b.y && r[2] === b.w && r[3] === b.h) return false;
    this.placeWet(...r);
    this.version++;
    this.wetTransform(this.wetCtx);
    this.wetDirty = !!this.tool.redrawWet?.(this.wetCtx);
    return true;
  }
  /** The wet ink into a frame of a lesson video (`k`: video pixels per board CSS pixel). */
  drawWetTo(ctx: CanvasRenderingContext2D, k: number): void {
    if (this.wetFull) return void ctx.drawImage(this.wet, 0, 0, this.w * k, this.h * k);
    const b = this.wetBox, d = this.dpr;
    if (b.w && b.h) ctx.drawImage(this.wet, (b.x / d) * k, (b.y / d) * k, (b.w / d) * k, (b.h / d) * k);
  }

  /** Set the wet-ink canvas up for drawing in board coordinates. */
  wetBegin(): CanvasRenderingContext2D {
    this.version++;
    const ctx = this.wetCtx;
    this.wetTransform(ctx);
    this.wetDirty = true;
    return ctx;
  }

  /**
   * Clear the wet ink and let the tool redraw what is still being written. `keepBox`: on classroom boards the wet canvas
   * stays where and as big as it is (a tool redrawing its line every frame there: no new canvas each frame).
   */
  renderWet(keepBox = false): void {
    const ctx = this.wetCtx;
    if (this.wetFull || keepBox) {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, this.wet.width, this.wet.height);
    } else {
      // a new box around what is still being written (nothing: an empty, hidden canvas)
      const r = this.tool.wetBounds?.() ?? null;
      const box: [number, number, number, number] = r ? this.wetRect(...r) : [0, 0, 0, 0];
      const b = this.wetBox;
      if (box[2] !== b.w || box[3] !== b.h || box[0] !== b.x || box[1] !== b.y) this.placeWet(...box);
      else if (b.w) {
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, this.wet.width, this.wet.height);
      }
    }
    this.wetDirty = false;
    this.wetLater = false;
    this.wetTransform(ctx);
    if (this.tool.redrawWet?.(ctx)) this.wetDirty = true;
  }

  private frame(): void {
    this.raf = 0;
    this.version++;
    if (this.dirty.has('bg')) this.renderBg();
    if (this.dirty.has('ink')) this.renderInk();
    // The view moved: refresh the wet layer now. A line finished (now on the ink layer, drawn the same): clear the wet
    // layer in the next frame, so one frame never changes both big canvases (a lift stays as quick as writing).
    if (this.wetDirty && (this.dirty.has('bg') || this.wetLater || this.wetWithInk)) this.renderWet();
    else if (this.wetDirty && this.dirty.has('ink')) this.wetLater = true;
    for (const t of this.tools.values()) t.frame?.();
    this.renderTip();
    if (this.dirty.has('overlay') || this.animating) this.renderOverlay();
    this.dirty.clear();
    this.wetWithInk = false;
    if (this.animating) this.invalidate('overlay');
    if (this.wetLater) this.schedule();
  }

  private worldTransform(ctx: CanvasRenderingContext2D): void {
    const c = this.cam, d = this.dpr;
    ctx.setTransform(d * c.z, 0, 0, d * c.z, -c.x * c.z * d, -c.y * c.z * d);
  }

  private bgKey = '';
  /** What the ink layer currently shows, so new strokes can be added on top. */
  private inkState: { els: El[]; cam: Camera; w: number; h: number; dpr: number } | null = null;

  private renderBg(): void {
    this.baseVersion++;
    const p = store.page, c = this.cam;
    // The background only changes with colour, pattern, view or size:
    // skip the redraw (and its shadow blur) after every stroke.
    const key = `${p.bg}|${p.pattern}|${c.x}|${c.y}|${c.z}|${this.w}|${this.h}|${this.dpr}`;
    if (key === this.bgKey) return;
    this.bgKey = key;
    const ctx = this.bgCtx;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    // The board surface goes on beyond the page (slide it with the Hand).
    drawBackground(ctx, p.bg, p.pattern, c, this.w, this.h);
  }

  renderInk(): void {
    this.baseVersion++;
    const ctx = this.inkCtx;
    const tool = this.tool;
    const hidden = tool.hidden?.() ?? null;
    const skip = this.hiddenIds.size ? new Set([...(hidden ?? []), ...this.hiddenIds]) : hidden ?? undefined;
    const els = store.page.els;
    const cam = this.cam;
    const dirty = this.inkDirty, full = this.inkFull;
    this.inkDirty = null;
    this.inkFull = false;
    // Only a tool's area changed (page, view and size as before): redraw just that part.
    const v = this.inkView;
    if (dirty && !full && v && v.els === els && v.cam === cam && v.w === this.ink.width && v.h === this.ink.height && v.dpr === this.dpr) {
      const k = cam.z * this.dpr;
      const x0 = Math.max(0, Math.floor((dirty.x - cam.x) * k) - 2), y0 = Math.max(0, Math.floor((dirty.y - cam.y) * k) - 2);
      const x1 = Math.min(this.ink.width, Math.ceil((dirty.x + dirty.w - cam.x) * k) + 2), y1 = Math.min(this.ink.height, Math.ceil((dirty.y + dirty.h - cam.y) * k) + 2);
      if (x1 <= x0 || y1 <= y0) return;
      if ((x1 - x0) * (y1 - y0) < this.ink.width * this.ink.height * 0.6) {
        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.beginPath();
        ctx.rect(x0, y0, x1 - x0, y1 - y0);
        ctx.clip();
        ctx.clearRect(x0, y0, x1 - x0, y1 - y0);
        this.worldTransform(ctx);
        drawEls(ctx, els, { x: x0 / k + cam.x, y: y0 / k + cam.y, w: (x1 - x0) / k, h: (y1 - y0) / k }, skip);
        tool.drawInk?.(ctx);
        ctx.restore();
        this.inkState = null;
        return;
      }
    }
    // Fast path: when strokes were only added (the usual case while writing),
    // draw just the new ones on top instead of the whole page again.
    const prev = this.inkState;
    let from = 0;
    if (!skip && prev && prev.cam === cam && prev.w === this.ink.width && prev.h === this.ink.height && prev.dpr === this.dpr && els.length >= prev.els.length) {
      from = prev.els.length;
      for (let i = 0; i < from; i++) {
        if (els[i] !== prev.els[i]) {
          from = 0;
          break;
        }
      }
      if (from === 0 && prev.els.length) from = -1;
    } else from = -1;
    if (from <= 0) {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, this.ink.width, this.ink.height);
      from = 0;
    }
    this.worldTransform(ctx);
    ctx.save();
    drawEls(ctx, from ? els.slice(from) : els, this.viewRect(), skip);
    tool.drawInk?.(ctx);
    ctx.restore();
    this.inkState = skip ? null : { els, cam, w: this.ink.width, h: this.ink.height, dpr: this.dpr };
    this.inkView = { els, cam, w: this.ink.width, h: this.ink.height, dpr: this.dpr };
  }

  /** Move the tip canvas to the pen tip and draw the last bit of the line there (or clear it). */
  private renderTip(): void {
    const c = this.tip, ctx = this.tipCtx;
    let at: [number, number] | null = null, tool: Tool | null = null;
    for (const t of this.tools.values()) if ((at = t.tipAt?.() ?? null)) { tool = t; break; }
    if (this.tipPlace) {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, c.width, c.height);
      this.tipPlace = null;
    }
    if (!at || !tool) return;
    const d = this.dpr, cm = this.cam;
    // Placed on whole device pixels, so its pixels sit exactly on the wet layer's (sharp, no seam).
    const [sx, sy] = this.toScreen(at[0], at[1]);
    const x = Math.round((sx - TIP / 2) * d) / d, y = Math.round((sy - TIP / 2) * d) / d;
    c.style.transform = `translate(${x}px, ${y}px)`;
    ctx.setTransform(d * cm.z, 0, 0, d * cm.z, (-cm.x * cm.z - x) * d, (-cm.y * cm.z - y) * d);
    tool.drawTip?.(ctx);
    this.tipPlace = { x, y, s: c.width / d };
  }

  private renderOverlay(): void {
    const ctx = this.ovCtx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    // An overlay that was empty and stays empty is not touched (a changed canvas costs a full copy to the screen).
    if (this.ovUsed) ctx.clearRect(0, 0, this.overlay.width, this.overlay.height);
    this.ovUsed = false;
    let anim = false;
    this.worldTransform(ctx);
    if (this.instruments.draw(ctx)) anim = true;
    for (const t of new Set([...this.tools.values(), this.tool])) {
      if (t.drawOverlay?.(ctx)) anim = true;
    }
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    for (const t of new Set([...this.tools.values(), this.tool])) {
      if (t.drawScreen?.(ctx)) anim = true;
    }
    for (const painter of this.screenPainters) if (painter(ctx)) anim = true;
    this.animating = anim;
  }

  // ---- input -----------------------------------------------------------------

  /** Time of the newest sample used, per pointer (older repeats are dropped). */
  private sampleT = new Map<number, number>();
  /** Board position on screen, measured on resize (not on every pointer event). */
  /** Where the board sits in the window (CSS pixels). */
  rect = { left: 0, top: 0 };

  private makePtr(e: PointerEvent): Ptr {
    const r = this.rect;
    const all = typeof e.getCoalescedEvents === 'function' ? e.getCoalescedEvents() : [];
    const pr = typeof e.getPredictedEvents === 'function' ? e.getPredictedEvents() : [];
    // Inside a frame (the second side of a split screen) Chrome gives the extra samples in whole-window places: the
    // newest sample is the event itself, so its gap is the frame's offset (0 everywhere else).
    const last = all[all.length - 1];
    const ox = last ? e.clientX - last.clientX : 0, oy = last ? e.clientY - last.clientY : 0;
    // The same for their times: inside a frame a tablet's browser may count the extra samples' times from another
    // start (or give none), and the check below then threw most samples away (the second side's writing came out as
    // straight bits with corners). Measured from the event's own time, they line up everywhere.
    const ot = last ? e.timeStamp - last.timeStamp : 0;
    const at = (c: PointerEvent) => c.timeStamp + ot;
    const conv = (ev: PointerEvent): [number, number, number] => {
      const [x, y] = this.toWorld(ev.clientX + ox - r.left, ev.clientY + oy - r.top);
      return [x, y, this.pressure(ev)];
    };
    const sx = e.clientX - r.left, sy = e.clientY - r.top;
    const [x, y] = this.toWorld(sx, sy);
    // Each pen / touch sample is used once and in order: iPad Safari sometimes hands the same (older) samples to
    // the next move again, and the line then stepped back and forward (a notch, a straight bit, a corner).
    if (e.type === 'pointerdown') this.sampleT.delete(e.pointerId);
    const since = this.sampleT.get(e.pointerId) ?? -Infinity;
    const co = all.filter((c) => at(c) > since);
    const fresh = co.length > 0 || all.length === 0 && e.timeStamp > since;
    this.sampleT.set(e.pointerId, Math.max(since, e.timeStamp, ...co.map(at)));
    if (e.type === 'pointerup' || e.type === 'pointercancel') this.sampleT.delete(e.pointerId);
    return {
      id: e.pointerId,
      x,
      y,
      sx,
      sy,
      p: this.pressure(e),
      type: e.pointerType,
      width: e.width,
      height: e.height,
      shift: e.shiftKey,
      alt: e.altKey,
      ctrl: e.ctrlKey || e.metaKey,
      button: e.button,
      samples: co.length ? co.map(conv) : fresh ? [[x, y, this.pressure(e)]] : [],
      predicted: pr.map(conv),
      time: e.timeStamp,
    };
  }

  private pressure(e: PointerEvent): number {
    if (e.pointerType === 'pen') return e.pressure || 0.5;
    return 0.5;
  }

  private lastSize = '';
  /** Last time the board was touched (housekeeping waits for a quiet moment). */
  lastInput = performance.now();

  /** A finger, pen or mouse is on the board right now. */
  get busyInput(): boolean {
    return this.pointers.size > 0;
  }

  /** Remember finger sizes: some boards report every touch as large. */
  private learnTouchSize(p: Ptr): void {
    if (p.type !== 'touch') return;
    this.startPos.set(p.id, [p.sx, p.sy]);
    const sz = Math.max(p.width, p.height);
    if (sz > 0) {
      this.touchSizes.push(sz);
      if (this.touchSizes.length > 40) this.touchSizes.shift();
    }
  }

  private travel(id: number): number {
    const a = this.startPos.get(id), b = this.pointers.get(id);
    return a && b ? Math.hypot(b.sx - a[0], b.sy - a[1]) : 0;
  }

  /** A palm is clearly bigger than this screen's usual finger touch. */
  /** Use what another board learnt about this screen's finger sizes (the other side of a split screen): a classroom
   *  board reports every finger as large, and a side that had not learnt that yet took each finger for a palm. */
  shareTouchSizes(from: Board): void {
    this.touchSizes = from.touchSizes;
  }

  private isPalm(p: Ptr): boolean {
    if (!store.settings.palmErase || p.type !== 'touch') return false;
    const sz = Math.max(p.width, p.height);
    const sorted = [...this.touchSizes].sort((a, b) => a - b);
    const typical = sorted.length >= 5 ? sorted[Math.floor(sorted.length / 2)] : 20;
    return sz >= Math.max(45, typical * 2.4);
  }

  private bindEvents(): void {
    const el = this.overlay;
    el.style.touchAction = 'none';
    el.addEventListener('pointerdown', (e) => this.onDown(e));
    // pointerrawupdate delivers pen samples as soon as they arrive instead of
    // once per frame, which takes a few milliseconds off the ink latency.
    // (not inside a frame, the second side of a split screen: Chrome gives raw samples there in whole-window places)
    const raw = 'onpointerrawupdate' in window && window === window.top;
    el.addEventListener('pointermove', (e) => {
      if (raw && this.routed.has(e.pointerId)) return;
      this.onMove(e);
    });
    if (raw) {
      el.addEventListener('pointerrawupdate' as 'pointermove', (e) => {
        if (this.routed.has(e.pointerId)) this.onMove(e);
      });
    }
    el.addEventListener('pointerup', (e) => this.onUp(e, false));
    el.addEventListener('pointercancel', (e) => this.onUp(e, true));
    el.addEventListener('lostpointercapture', (e) => {
      if (this.routed.has(e.pointerId)) this.onUp(e, true);
    });
    el.addEventListener('pointerleave', () => {
      this.lastHover = null;
      this.tool.hover?.(null);
      this.invalidate('overlay');
    });
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    el.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        const r = this.el.getBoundingClientRect();
        const sx = e.clientX - r.left, sy = e.clientY - r.top;
        // Ctrl / pinch-to-zoom on a trackpad, or any scroll with the Hand tool: zoom.
        if (e.ctrlKey || e.metaKey) {
          this.zoomAt(sx, sy, Math.exp(-e.deltaY * (e.deltaMode ? 0.05 : 0.0025)));
        } else if (this.pageScroll) {
          // the fixed board: the wheel turns pages (one turn per push, never a run of pages from one flick)
          const now = performance.now();
          if (now < this.wheelRest) return;
          if (now - this.wheelAt > 300) this.wheelSum = 0;
          this.wheelAt = now;
          this.wheelSum += e.deltaY * (e.deltaMode ? 40 : 1);
          if (Math.abs(this.wheelSum) >= 110) {
            this.onPageScroll?.(this.wheelSum > 0 ? 1 : -1);
            this.wheelSum = 0;
            this.wheelRest = now + 550;
          }
        } else {
          const k = e.deltaMode ? 30 : 1;
          this.panBy(-(e.shiftKey ? e.deltaY : e.deltaX) * k, -(e.shiftKey ? 0 : e.deltaY) * k);
        }
      },
      { passive: false },
    );
  }

  /**
   * Fingers tapping together (two: undo, three: redo, both as a double tap, like other note apps). Watched beside
   * the normal handling: a tap is 2 or 3 touches landing within 150 ms, none moving, all lifted within 350 ms. A dot
   * the first finger left is taken back. A resting palm (long touch) or a moving finger is never a tap.
   */
  private tap: { start: number; ids: Set<number>; n: number; moved: boolean; rev: number; x: Map<number, [number, number]> } | null = null;
  private lastTap = { n: 0, t: 0 };
  private tapDown(p: Ptr, now: number): void {
    if (p.type !== 'touch' || store.settings.tapUndo === false || store.settings.multiWrite) return;
    // (a touch whose "up" the board lost leaves an old tap behind: start afresh after a second)
    if (!this.tap || this.tap.ids.size === 0 || now - this.tap.start > 1000) this.tap = { start: now, ids: new Set(), n: 0, moved: false, rev: store.doc.rev ?? 0, x: new Map() };
    const t = this.tap;
    if (now - t.start > 150) t.moved = true; // a late finger: not a tap
    t.ids.add(p.id);
    t.x.set(p.id, [p.sx, p.sy]);
    t.n = Math.max(t.n, t.ids.size);
  }
  private tapMove(p: Ptr): void {
    const t = this.tap, s = t?.x.get(p.id);
    if (t && s && Math.hypot(p.sx - s[0], p.sy - s[1]) > 18) t.moved = true;
  }
  private tapUp(p: Ptr, now: number): void {
    const t = this.tap;
    if (!t || !t.ids.delete(p.id) || t.ids.size) return;
    this.tap = null;
    if (t.moved || t.n < 2 || t.n > 3 || now - t.start > 350) return;
    if ((store.doc.rev ?? 0) !== t.rev) store.dropLast(); // the dot the first finger made
    const l = this.lastTap;
    if (l.n === t.n && now - l.t < 450) {
      this.lastTap = { n: 0, t: 0 };
      if (t.n === 2) {
        this.turn('fade', () => store.undo());
        toast('Undo', 900);
      } else {
        this.turn('fade', () => store.redo());
        toast('Redo', 900);
      }
    } else this.lastTap = { n: t.n, t: now };
  }

  private touchCount(): number {
    let n = 0;
    for (const p of this.pointers.values()) if (p.type === 'touch') n++;
    return n;
  }

  private onDown(e: PointerEvent): void {
    lastInputAt = performance.now();
    this.stopCoast(); // a touch stops a sliding board where it is
    e.preventDefault();
    this.overlay.setPointerCapture(e.pointerId);
    const p = this.makePtr(e);
    this.pointers.set(p.id, p);
    this.tapDown(p, performance.now());

    // Touch frames on classroom boards sometimes lose a finger's "up":
    // forget pointers that have been silent for a while.
    const now = performance.now();
    for (const [id, seen] of this.lastSeen) {
      if (id !== p.id && now - seen > 1500) {
        const lost = this.pointers.get(id);
        const r = this.routed.get(id);
        this.lastSeen.delete(id);
        this.pointers.delete(id);
        this.routed.delete(id);
        if (r === 'gesture') {
          this.gesture = null;
          this.unstretch();
        }
        if (r === 'pan') {
          this.panStart = null;
          this.dropPull();
        }
        // Finish (keep) whatever that lost touch was writing.
        if ((r === 'tool' || r === 'override') && lost) {
          this.tool.up(lost);
          if (r === 'override') {
            (this.override as unknown as { palm?: boolean }).palm = false;
            this.override = null;
          }
        }
      }
    }
    this.lastSeen.set(p.id, now);
    this.lastInput = now;
    this.learnTouchSize(p);

    // Two-finger gesture (pinch / pan / zoom) — only in slide mode, because
    // otherwise the board is fixed. A second touch that lands while a line
    // is already being written (or a "ghost" touch from the board's frame)
    // never cancels that line.
    // (Off in "many writers" mode: every finger draws, like Note 3's group writing.)
    const multi = store.settings.multiWrite;
    // Fast writing: many boards send the next letter's "down" before the last letter's "up". A touch that is
    // writing but has stopped moving is a lifted finger whose "up" is late: finish its line and let the new one write
    // (it was ignored before, and letters went missing).
    if (!multi && p.type === 'touch' && !store.tool.slide && this.touchCount() >= 2) {
      for (const [id, r] of [...this.routed]) {
        const q = this.pointers.get(id);
        if (id === p.id || (r !== 'tool' && r !== 'override') || q?.type !== 'touch' || now - (this.lastSeen.get(id) ?? 0) < 90) continue;
        this.pointers.delete(id);
        this.routed.delete(id);
        this.lastSeen.delete(id);
        this.downAt.delete(id);
        this.startPos.delete(id);
        this.tool.up(q);
        if (r === 'override') {
          (this.override as unknown as { palm?: boolean }).palm = false;
          this.override = null;
        }
      }
    }
    if (!multi && p.type === 'touch' && this.touchCount() >= 2) {
      const drawing = [...this.routed.entries()].find(([id, r]) => id !== p.id && (r === 'tool' || r === 'override'));
      const started = drawing ? this.downAt.get(drawing[0]) : undefined;
      const writing = !!drawing && (now - (started ?? now) > 250 || this.travel(drawing[0]) > 30);
      if (!(store.tool.slide || store.readOnly) || writing) {
        this.routed.set(p.id, 'ignore');
        return;
      }
    }
    this.downAt.set(p.id, now);
    if (!multi && p.type === 'touch' && this.touchCount() === 2) {
      const ids = [...this.pointers.values()].filter((q) => q.type === 'touch').map((q) => q.id) as [number, number];
      for (const id of ids) {
        const r = this.routed.get(id);
        if (r === 'tool' || r === 'override') this.cancelTool();
        this.routed.set(id, 'gesture');
      }
      this.startGesture(ids);
      return;
    }
    if (this.gesture && p.type === 'touch') {
      this.routed.set(p.id, 'gesture');
      return;
    }

    // Middle button, space+drag, or finger when pen-only → pan.
    // Once a stylus has been used, fingers and palms only move the board
    // (palm rejection, like a real tablet).
    if (p.type === 'pen') {
      // First stylus on this device: from now on fingers and palms don't
      // draw ("Write with stylus only" in the menu, which can turn it off).
      // (Not on classroom boards: many report a finger or a passive pen as a "stylus" now and then, and fingers
      // would then stop writing for good.)
      if (!this.sawPen && !store.settings.penOnly && !liteDevice()) {
        store.setSettings({ penOnly: true });
        toast('Stylus found — now only the pen writes; fingers can still select and move (change it in Menu)', 4500);
      }
      this.sawPen = true;
      this.lastPenAt = now;
      // The palm usually lands a moment before the pen: drop what it was drawing.
      let palmDrawing = false;
      for (const [id, r] of this.routed) {
        if (id !== p.id && (r === 'tool' || r === 'override') && this.pointers.get(id)?.type === 'touch') {
          this.routed.set(id, 'pan');
          palmDrawing = true;
        }
      }
      if (palmDrawing) this.cancelTool();
    }
    // Slide mode (✋): the pen keeps writing while fingers (once a stylus is
    // in use) or the right mouse button slide the board; on boards without
    // a stylus one finger writes and two fingers slide.
    const slide = store.tool.slide;
    // The laser pointer works with a finger, pen or mouse; with "stylus only" on, a finger does not draw with it
    // either (the setting says fingers do not draw, and a resting hand would leave glowing trails).
    const laser = store.tool.tool === 'laser' && !(store.settings.penOnly && p.type === 'touch');
    // With "stylus only" a finger does not write, but it still has to EDIT: select, move, resize,
    // type, fill (the stylus is a poor tool for dragging a handle). Not while the stylus is near
    // (that is a resting hand), for a palm-sized touch, or in slide mode (fingers slide the board).
    const fingerEdits = FINGER_TOOLS.has(store.tool.tool) && !slide && now - this.lastPenAt > 1200 && !this.isPalm(p);
    const fingerRest = !laser && !multi && store.settings.penOnly && p.type === 'touch' && !fingerEdits;
    // The hand (✋) means "move the board": a finger (or the mouse) slides it on every board, with or
    // without a stylus; the stylus keeps writing. Many-writers mode and the laser are left alone.
    const slidePan = slide && (p.button === 2 || fingerRest || (!laser && !multi && p.type !== 'pen'));
    // A finger tries to write while "stylus only" is on: say why nothing appears, and where to change it.
    if (fingerRest && !slide && (store.tool.tool === 'pen' || store.tool.tool === 'eraser' || store.tool.tool === 'laser') && now - this.lastPenAt > 1200 && now - this.penOnlyHintAt > 15000) {
      // said when the finger lifts, and only if it was not a page swipe (endPull)
      this.penOnlyHint = true;
    }
    // Read only: every touch, pen or mouse only slides the board (double-tap zooms); nothing is written.
    const ro = store.readOnly;
    if (ro || p.button === 1 || this.spaceDown || slidePan || fingerRest) {
      if (slide || ro) {
        // Double-tap: zoom in 2× there, or back to the whole page.
        const now = performance.now(), lt = this.lastHandTap;
        if (now - lt.t < 320 && Math.hypot(p.sx - lt.x, p.sy - lt.y) < 40) {
          const from = this.cam;
          if (this.isHome) this.zoomAt(p.sx, p.sy, 2);
          else this.fitPage();
          this.glideFrom(from);
          this.lastHandTap = { t: 0, x: 0, y: 0 };
        } else this.lastHandTap = { t: now, x: p.sx, y: p.sy };
      }
      this.routed.set(p.id, 'pan');
      this.panStart = { sx: p.sx, sy: p.sy, cam: { ...this.cam } };
      this.track = [];
      this.el.classList.add('panning');
      return;
    }

    if (this.instruments.down(p)) {
      this.routed.set(p.id, 'instrument');
      return;
    }

    if (this.isPalm(p) && store.tool.tool !== 'eraser' && store.tool.tool !== 'laser') {
      this.override = this.tools.get('eraser')!;
      (this.override as unknown as { palm: boolean }).palm = true;
      this.routed.set(p.id, 'override');
      this.override.down(p);
      return;
    }
    // Pen eraser end / barrel button → eraser.
    if (p.type === 'pen' && (e.button === 5 || e.buttons === 32)) {
      this.override = this.tools.get('eraser')!;
      this.routed.set(p.id, 'override');
      this.override.down(p);
      return;
    }

    this.routed.set(p.id, 'tool');
    this.tool.down(p);
    this.invalidate('overlay');
  }

  private onMove(e: PointerEvent): void {
    this.lastSeen.set(e.pointerId, (lastInputAt = performance.now()));
    const p = this.makePtr(e);
    if (p.type === 'pen') this.lastPenAt = performance.now();
    if (this.tap) this.tapMove(p);
    const route = this.routed.get(p.id);
    if (!route) {
      this.lastHover = p;
      this.instruments.hover(p);
      this.tool.hover?.(p);
      this.invalidate('overlay');
      return;
    }
    this.pointers.set(p.id, p);
    switch (route) {
      case 'gesture':
        this.updateGesture();
        break;
      case 'pan':
        if (this.panStart && !this.free && p.type === 'touch') this.pull(p.sx - this.panStart.sx, p.sy - this.panStart.sy);
        else if (this.panStart) {
          const c = this.panStart.cam;
          this.setCam({ x: c.x - (p.sx - this.panStart.sx) / c.z, y: c.y - (p.sy - this.panStart.sy) / c.z, z: c.z });
          this.trackAt(p.sx, p.sy);
        }
        break;
      case 'instrument':
        this.instruments.move(p);
        break;
      default:
        this.tool.move(p);
    }
  }

  private onUp(e: PointerEvent, _cancelled: boolean): void {
    const p = this.makePtr(e);
    const route = this.routed.get(p.id);
    this.pointers.delete(p.id);
    this.routed.delete(p.id);
    this.lastSeen.delete(p.id);
    this.downAt.delete(p.id);
    this.startPos.delete(p.id);
    this.tapUp(p, performance.now());
    switch (route) {
      case 'gesture': {
        if (this.gesture) this.coast();
        this.gesture = null;
        this.unstretch();
        break;
      }
      case 'pan': {
        // "Stylus only" on the fixed board: a finger swept up or down turns the page, like scrolling a book
        const ps = this.panStart;
        if (ps && p.type === 'touch' && !this.free) {
          const dx = p.sx - ps.sx, dy = p.sy - ps.sy;
          const vert = Math.abs(dy) > Math.abs(dx) * 1.6;
          this.sayPenOnly(vert && Math.abs(dy) > 80);
          this.endPull(this.pageScroll && Math.abs(dy) > 80 && vert ? (dy < 0 ? 1 : -1) : 0);
        } else this.sayPenOnly(false);
        if (this.panStart) this.coast();
        this.panStart = null;
        this.el.classList.remove('panning');
        break;
      }
      case 'instrument':
        this.instruments.up(p);
        break;
      case 'tool':
      case 'override':
        // A cancel from the browser (or a lost touch) keeps what was written.
        this.tool.up(p);
        if (route === 'override' && ![...this.routed.values()].includes('override')) {
          (this.override as unknown as { palm?: boolean }).palm = false;
          this.override = null;
        }
        break;
    }
    this.invalidate('overlay');
  }

  private startGesture(ids: [number, number]): void {
    this.track = [];
    const a = this.pointers.get(ids[0])!, b = this.pointers.get(ids[1])!;
    const mx = (a.sx + b.sx) / 2, my = (a.sy + b.sy) / 2;
    const [wx, wy] = this.toWorld(mx, my);
    this.gesture = {
      ids,
      startDist: Math.hypot(b.sx - a.sx, b.sy - a.sy) || 1,
      startAngle: Math.atan2(b.sy - a.sy, b.sx - a.sx),
      cam: { ...this.cam },
      wx,
      wy,
      held: Math.abs(this.cam.z / this.fitZ - 1) < 0.05,
    };
  }

  private updateGesture(): void {
    const g = this.gesture;
    if (!g) return;
    const a = this.pointers.get(g.ids[0]), b = this.pointers.get(g.ids[1]);
    if (!a || !b) return;
    const d = Math.hypot(b.sx - a.sx, b.sy - a.sy) || 1;
    let z = Math.max(0.1, Math.min(8, g.cam.z * (d / g.startDist)));
    // a soft magnet at the page's own size (100 %): close to it, the zoom rests exactly there (one small buzz)
    const fit = this.fitZ, near = Math.abs(z / fit - 1) < 0.05;
    if (near) z = fit;
    if (near && !g.held) navigator.vibrate?.(6);
    g.held = near;
    const mx = (a.sx + b.sx) / 2, my = (a.sy + b.sy) / 2;
    this.stretch(z / Math.max(fit * 0.3, Math.min(fit * 6, z)), mx, my);
    this.setCam({ x: g.wx - mx / z, y: g.wy - my / z, z });
    this.trackAt(mx, my);
  }

  private cancelTool(): void {
    this.tool.cancel();
    if (this.override) {
      (this.override as unknown as { palm?: boolean }).palm = false;
      this.override = null;
    }
  }

  cancelAll(): void {
    this.stopCoast();
    this.unstretch();
    this.cancelTool();
    this.pointers.clear();
    this.routed.clear();
    this.gesture = null;
    this.panStart = null;
    this.dropPull();
  }

  updateCursor(): void {
    const t = store.tool.tool;
    this.el.dataset.activeTool = t;
    this.overlay.style.cursor = this.spaceDown ? 'grab' : this.tool.cursor ?? 'crosshair';
  }

  get hoverPtr(): Ptr | null {
    return this.lastHover;
  }

  /** World-space selection bounds of the current selection. */
  selectionBounds(): Rect | null {
    const els = store.selectedEls();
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
}
