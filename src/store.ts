import { refreshAngles } from './subjects/angles';
import { fitIntoPage, regroup, uid } from './geometry';
import { pageRectFor, setPageShape } from './page';
import { isDarkColor } from './renderer';
import { IS_PANE } from './pane';
import type { BgPattern, Camera, Doc, El, EraserMode, Page, PenKind, ShapeKind, ToolId } from './types';

/** A saved pen: kind, colour, thickness and steadiness ("My pens" in the pen menu). */
export interface PenPreset {
  style: PenKind;
  color: string;
  size: number;
  smooth: number;
}

export interface Settings {
  /** Four saved pens (null = empty slot). */
  penPresets?: (PenPreset | null)[];
  penOnly: boolean;
  /** Set once "Stylus only" was switched off on a classroom board (an older version switched it on by itself there). */
  penOnlyBoardFix?: boolean;
  palmErase: boolean;
  /** Hold the pen still at the end of a line to turn it into a neat shape (off: ink stays exactly as written). */
  holdShapes: boolean;
  /** Set once the hold-for-a-shape switch was turned on for everyone (2026-12-19). */
  holdShapesOn?: boolean;
  /** The pen's last three colours, newest first (shown beside the pen button while the pen is chosen). */
  /** The pen's three colour buttons on the toolbar, chosen by the teacher (not the last used ones). */
  penSlots?: string[];
  /** The three pens shown in the pen bar, chosen by the teacher (starred); the other pens open with the arrow. */
  favPens?: string[];
  /** Animations in the app (page turns, menus opening, gliding). On unless switched off (e.g. for a projector). */
  motion?: boolean;
  /** Double-tap with two fingers to undo, three fingers to redo. On unless switched off. */
  tapUndo?: boolean;
  /** The mouse wheel, or a finger swept up / down with Stylus only, goes to the next / previous page (fixed board). On unless switched off. */
  scrollPages?: boolean;
  /** Notebook tabs at the top (the notebooks opened lately); missing = on. */
  nbTabs?: boolean;
  /** The "What's new" card seen last (its id). */
  newsSeen?: string;
  /** Pages panel shows pages in one column instead of two (false = list); missing = two columns. */
  pagesGrid?: boolean;
  /** The three quick sizes in the pen tray (tap: that size; hold: keep the current size there), pens and highlighter apart. */
  sizePresets?: { pen?: number[]; hl?: number[] };
  /** Draw the line a little ahead of the pen using the browser's predicted points (less trailing on slow boards). Off unless chosen. */
  inkPredict?: boolean;
  /** Android app: Android draws the line being written ahead of the page (src/io/fastink.ts). On unless switched off. */
  fastInk?: boolean;
  /** Board mode (lighter drawing for classroom boards, see liteDevice()) set by hand; missing = decided by the device. */
  boardMode?: boolean;
  /** Windows opened slowly here (frames dropped while they animated): this device gets board mode's light look. */
  slowSeen?: boolean;
  /** A quick scribble over writing erases it. */
  scribbleErase: boolean;
  uiSize: 'xsmall' | 'small' | 'normal' | 'large';
  /** Many students write at once: every touch draws (no pinch zoom). */
  multiWrite: boolean;
  /** Pinch / wheel zoom. Off = the page is locked in place. */
  allowZoom: boolean;
  /** Where the toolbars sit. */
  tbPos: 'bottom' | 'top' | 'left' | 'right';
  /** Toolbar buttons the teacher switched off (Menu → Edit toolbar). */
  tbHidden: string[];
  /** Extra buttons the teacher switched on (off unless chosen, e.g. Record lesson). */
  tbShown: string[];
  /** Buttons on the floating hexagon (up to 6; none = no hexagon). */
  hexItems: string[];
  /** Where the hexagon sits (centre, as fractions of the screen). */
  hexPos: { x: number; y: number } | null;
  /** Hexagon size (radius in px). */
  hexSize: number;
  /** Toolbar placed anywhere up or down: 0 = top edge, 1 = bottom edge (missing = stuck to its edge). */
  tbY?: number;
  /** Toolbar halves: together in the middle, or each in its corner. */
  tbAlign?: 'middle' | 'sides';
  /** Floating hexagon opacity, 0.2 to 1. */
  hexAlpha?: number;
  /** Chosen chapter with ready-made pieces (see subjects/catalog.ts); none = no subject. */
  subject?: string | null;
  /** Bigger toolbar buttons (about 1.5x), for classroom boards and fingers; off by default (compact). */
  bigControls?: boolean;
  /** The strip of small symbols for the chosen chapter is shown next to the toolbar. */
  subjectDock?: boolean;
  /** The simple toolbar was applied once (so a teacher's own later choice is never overwritten). */
  tbSimpleDone?: boolean;
  /** Look of My notebooks: dark (default) or light. */
  libTheme?: 'light' | 'dark';
  /** My notebooks shown as a list (rows) instead of covers. */
  libList?: boolean;
  /** The look new tables get (the last one chosen). */
  tableTheme?: string;
  /** The first-open welcome has been shown (or skipped). */
  welcomeDone?: boolean;
  /** The split screen guide card was seen. */
  splitGuideDone?: boolean;
}

/**
 * Writing must always show: the plain white pen becomes black on a light page, the black pen white on a dark page.
 * (Classroom boards are often white: a white pen there wrote "nothing".) Other colours stay as chosen.
 */
export function readableInk(c: string, bg: string): string {
  const x = c.toLowerCase(), dark = isDarkColor(bg);
  if (dark && (x === '#000000' || x === '#1a1a1a' || x === '#1e293b')) return '#f2f2f0';
  if (!dark && (x === '#f2f2f0' || x === '#ffffff')) return '#000000';
  return c;
}

export interface ToolState {
  tool: ToolId;
  penStyle: PenKind;
  color: string;
  /** Each pen remembers its own colour (the highlighter has hlColor). */
  penColors: Partial<Record<PenKind, string>>;
  size: number;
  hlColor: string;
  hlSize: number;
  shape: ShapeKind;
  /** Style used for new shapes (remembered from the last edit). */
  shapeColor: string;
  shapeSize: number;
  shapeFill: string | null;
  eraserMode: EraserMode;
  eraserSize: number;
  fontSize: number;
  /** Paint bucket colour ('none' clears a fill). */
  fillColor: string;
  /** Paint-bucket see-through: 0.1 (faint) … 1 (solid). */
  fillOpacity: number;
  laserColor: string;
  /** Seconds the laser stays fully bright after lifting (then a 0.7 s fade). */
  laserStay: number;
  /** Line steadying while writing: 0 exact (none), 1 light, 2 strong. */
  inkSmooth: number;
  /** The laser blinks (pulses) while it is shown. */
  laserBlink: boolean;
  /** Laser drawn as plain ink that fades away ("fading ink") instead of the glowing pointer. */
  laserInk?: boolean;
  tapeColor: string;
  /** Slide mode (✋): the board can be slid / zoomed while writing. */
  slide: boolean;
}

type Listener = () => void;

interface Snapshot {
  pages: Page[];
  index: number;
}

const SETTINGS_KEY = 'teachly.settings';

function loadSettings(): Settings {
  const defaults: Settings = {
    penOnly: false,
    palmErase: true,
    holdShapes: true,
    scribbleErase: true,
    uiSize: 'normal',
    multiWrite: false,
    allowZoom: false,
    tbPos: 'bottom',
    tbHidden: [...SIMPLE_HIDDEN],
    tbShown: [],
    tbSimpleDone: true,
    hexItems: [],
    hexPos: null,
    hexSize: 28,
  };
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (raw) {
      const saved = JSON.parse(raw);
      // Once: a toolbar nobody changed becomes the simple one.
      // Once (2026-12-19): hold-for-a-shape is on for everyone; it can be turned off again in Settings.
      if (!saved.holdShapesOn) {
        saved.holdShapesOn = true;
        saved.holdShapes = true;
      }
      if (!saved.tbSimpleDone) {
        saved.tbSimpleDone = true;
        if (!saved.tbHidden?.length) saved.tbHidden = [...SIMPLE_HIDDEN];
      }
      return { ...defaults, ...saved };
    }
  } catch {
    /* storage unavailable */
  }
  return defaults;
}

/** Buttons the simple toolbar leaves off (all of them stay reachable from the Tools menu and Edit toolbar). */
export const SIMPLE_HIDDEN = ['fill', 'tape', 'laser', 'timer', 'poll', 'graph'];

/** A page shape (height / width) kept within reason. */
export const clampShape = (ratio: number): number => Math.min(3, Math.max(0.33, ratio));

export function newPage(bg = '#000000', pattern: BgPattern = 'none'): Page {
  return { id: uid(), bg, pattern, els: [] };
}

export class Store {
  doc: Doc = { version: 1, id: uid(), title: 'My notebook', pages: [newPage()] };
  index = 0;
  cameras = new Map<string, Camera>();
  selection = new Set<string>();
  settings: Settings = loadSettings();
  tool: ToolState = {
    tool: 'pen',
    penStyle: 'pen',
    color: '#f2f2f0',
    penColors: {},
    size: 4,
    hlColor: '#facc15',
    hlSize: 22,
    shape: 'rect',
    shapeColor: '#f2f2f0',
    shapeSize: 4,
    shapeFill: null,
    eraserMode: 'point',
    eraserSize: 30,
    fontSize: 22,
    fillColor: '#3b82f6',
    fillOpacity: 1,
    laserColor: '#14b8a6',
    laserStay: 0.8,
    inkSmooth: 0,
    laserBlink: false,
    tapeColor: '#14b8a6',
    slide: false,
  };

  private undoStack: Snapshot[] = [];
  private redoStack: Snapshot[] = [];
  private listeners = new Map<string, Set<Listener>>();

  /** Read only: the board can be looked at, slid and zoomed, but nothing on it is written, erased or moved.
   *  Lives only while the app is open (a fresh start is always ready to write). */
  readOnly = false;

  setReadOnly(on: boolean): void {
    if (on) this.clearSelection();
    this.readOnly = on;
    this.emit('tool');
  }

  on(evt: 'doc' | 'page' | 'leave' | 'nav' | 'tool' | 'selection' | 'settings' | 'camera', fn: Listener): () => void {
    let set = this.listeners.get(evt);
    if (!set) this.listeners.set(evt, (set = new Set()));
    set.add(fn);
    return () => set!.delete(fn);
  }

  emit(evt: string): void {
    // the open page decides the page's shape (a PDF's page keeps its own; the others the notebook's)
    if (evt === 'page' || evt === 'doc') this.applyShape();
    this.listeners.get(evt)?.forEach((fn) => fn());
  }

  /** The page in view takes its own shape (a PDF page as the file has it), else the notebook's. */
  private shapeNow: number | null | undefined;
  private applyShape(): void {
    const d = this.doc;
    const r = this.doc.pages[this.index]?.shape ?? d.shape ?? (d.orient === 'portrait' ? 4 / 3 : null);
    if (r === this.shapeNow) return;
    this.shapeNow = r;
    setPageShape(r);
  }

  get page(): Page {
    return this.doc.pages[this.index];
  }

  get camera(): Camera {
    // A page never shown yet has no camera; the board gives it the fitted
    // view (ensureCam). Reading it must not invent one for that page.
    return this.cameras.get(this.page.id) ?? { x: 0, y: 0, z: 1 };
  }

  setCamera(c: Camera): void {
    this.cameras.set(this.page.id, c);
    this.emit('camera');
  }

  private snapshot(): Snapshot {
    return { pages: this.doc.pages, index: this.index };
  }

  /** Record current state for undo, then apply a change to pages. */
  commit(pages: Page[], index = this.index): void {
    this.undoStack.push(this.snapshot());
    if (this.undoStack.length > 150) this.undoStack.shift();
    this.droppedRedo = this.redoStack;
    this.redoStack = [];
    const pageChanged = index !== this.index;
    // Angle marks follow a stretched wedge (only on pages that changed).
    const fixed = pages.map((p, i) => {
      if (p === this.doc.pages[i]) return p;
      const els = refreshAngles(p.els);
      return els === p.els ? p : { ...p, els };
    });
    this.doc = { ...this.doc, pages: fixed, rev: (this.doc.rev ?? 0) + 1 };
    this.index = Math.max(0, Math.min(index, pages.length - 1));
    this.pruneSelection();
    this.emit('doc');
    if (pageChanged) this.emit('page');
  }

  /** Replace the element list on the current page (undoable). */
  setEls(els: El[]): void {
    const pages = this.doc.pages.slice();
    pages[this.index] = { ...this.page, els };
    this.commit(pages);
  }

  addEls(els: El[]): void {
    if (els.length) this.setEls([...this.page.els, ...els]);
  }

  replaceEls(removeIds: Set<string>, add: El[]): void {
    this.setEls([...this.page.els.filter((e) => !removeIds.has(e.id)), ...add]);
  }

  /** Bring the chosen elements one step forward (dir 1) or send them one step back (-1) in the drawing order:
   *  each chosen block swaps with the one element just above / below it, so several chosen things keep their order. */
  reorder(ids: Set<string>, dir: 1 | -1): void {
    const els = this.page.els.slice();
    let moved = false;
    if (dir === 1) {
      for (let i = els.length - 2; i >= 0; i--) if (ids.has(els[i].id) && !ids.has(els[i + 1].id)) { [els[i], els[i + 1]] = [els[i + 1], els[i]]; moved = true; }
    } else {
      for (let i = 1; i < els.length; i++) if (ids.has(els[i].id) && !ids.has(els[i - 1].id)) { [els[i], els[i - 1]] = [els[i - 1], els[i]]; moved = true; }
    }
    if (moved) this.setEls(els);
  }

  /** Update elements in place (keeping z-order) via a mapping function. */
  mapEls(ids: Set<string>, fn: (e: El) => El): void {
    this.setEls(this.page.els.map((e) => (ids.has(e.id) ? fn(e) : e)));
  }

  updatePage(patch: Partial<Page>): void {
    const pages = this.doc.pages.slice();
    pages[this.index] = { ...this.page, ...patch };
    this.commit(pages);
  }

  /** Rename the open notebook (saved like any other change). */
  setTitle(title: string): void {
    if (title === this.doc.title) return;
    this.doc = { ...this.doc, title, rev: (this.doc.rev ?? 0) + 1 };
    this.emit('doc');
  }

  /** Keep only the most recent undo steps (memory housekeeping). */
  trimHistory(keep: number): void {
    if (this.undoStack.length > keep) this.undoStack.splice(0, this.undoStack.length - keep);
    if (this.redoStack.length > keep) this.redoStack.splice(0, this.redoStack.length - keep);
  }

  get canUndo(): boolean {
    return this.undoStack.length > 0;
  }

  get canRedo(): boolean {
    return this.redoStack.length > 0;
  }

  undo(): void {
    const s = this.undoStack.pop();
    if (!s) return;
    this.redoStack.push(this.snapshot());
    this.restore(s);
  }

  /** Takes back the last change without keeping it for redo (a dot left by the fingers of an undo tap). */
  dropLast(): void {
    const s = this.undoStack.pop();
    if (!s) return;
    this.redoStack = this.droppedRedo; // the dot never happened: what could be redone before it still can
    this.restore(s);
  }
  /** The redo list as it was before the last change (that change emptied it). */
  private droppedRedo: Snapshot[] = [];

  redo(): void {
    const s = this.redoStack.pop();
    if (!s) return;
    this.undoStack.push(this.snapshot());
    this.restore(s);
  }

  private restore(s: Snapshot): void {
    const pageChanged = s.index !== this.index || s.pages[s.index]?.id !== this.page.id;
    // Undo / redo is a change too: it gets a newer revision, so it is saved as the latest state.
    this.doc = { ...this.doc, pages: s.pages, rev: (this.doc.rev ?? 0) + 1 };
    this.index = Math.min(s.index, s.pages.length - 1);
    this.pruneSelection();
    this.emit('doc');
    if (pageChanged) this.emit('page');
  }

  private pruneSelection(): void {
    if (!this.selection.size) return;
    const ids = new Set(this.page.els.map((e) => e.id));
    let changed = false;
    for (const id of this.selection) {
      if (!ids.has(id)) {
        this.selection.delete(id);
        changed = true;
      }
    }
    if (changed) this.emit('selection');
  }

  /**
   * Show another page. 'leave' goes out first, while the old page is still
   * the current one, so anything being typed is put on the page it was
   * typed on. Changing the page does not change the document: nothing to save.
   */
  goTo(index: number): void {
    index = Math.max(0, Math.min(index, this.doc.pages.length - 1));
    if (index === this.index) return;
    this.emit('leave');
    this.index = index;
    this.clearSelection();
    this.emit('page');
    this.emit('nav');
  }

  addPage(after = this.index, page?: Page): void {
    const p = page ?? newPage(this.page.bg, this.page.pattern);
    const pages = this.doc.pages.slice();
    pages.splice(after + 1, 0, p);
    this.clearSelection();
    this.commit(pages, after + 1);
  }

  duplicatePage(i = this.index): void {
    const src = this.doc.pages[i];
    this.addPage(i, { ...src, id: uid(), els: src.els.map((e) => ({ ...e, id: uid() })) });
  }

  deletePage(i = this.index): void {
    let pages = this.doc.pages.filter((_, k) => k !== i);
    if (!pages.length) pages = [newPage()];
    this.clearSelection();
    this.commit(pages, Math.min(i, pages.length - 1));
  }

  /**
   * Move elements from the current page onto another page (one undo step:
   * undo puts them back on the first page). Their ids, look, grouping and
   * pictures stay as they are; the whole group lands inside the new page.
   * Returns how many were moved.
   */
  moveElsToPage(ids: string[], to: number): number {
    const from = this.index;
    // `to` equal to the number of pages means "a new page at the end" (one undo step for both).
    if (to === from || to < 0 || to > this.doc.pages.length) return 0;
    const want = new Set(ids);
    const moving = this.page.els.filter((e) => want.has(e.id) && !e.locked);
    if (!moving.length) return 0;
    const placed = fitIntoPage(moving);
    const pages = this.doc.pages.slice();
    if (to === pages.length) pages.push(newPage(pages[from].bg, pages[from].pattern));
    pages[from] = { ...pages[from], els: pages[from].els.filter((e) => !want.has(e.id) || e.locked) };
    pages[to] = { ...pages[to], els: [...pages[to].els, ...placed] };
    this.selection.clear();
    this.emit('selection');
    this.commit(pages, from);
    return moving.length;
  }

  /**
   * Copy things to another page (`to` = number of pages: a new page at the end). The originals stay; the copies
   * are new things (new ids, own groups) in the same place, kept inside the page. One undo step. Returns how many.
   */
  copyElsToPage(ids: string[], to: number): number {
    const from = this.index;
    if (to === from || to < 0 || to > this.doc.pages.length) return 0;
    const want = new Set(ids);
    const src = this.page.els.filter((e) => want.has(e.id));
    if (!src.length) return 0;
    const copies = fitIntoPage(regroup(src.map((e) => ({ ...structuredClone(e), id: uid() }) as El)));
    const pages = this.doc.pages.slice();
    if (to === pages.length) pages.push(newPage(pages[from].bg, pages[from].pattern));
    pages[to] = { ...pages[to], els: [...pages[to].els, ...copies] };
    this.commit(pages, from);
    return copies.length;
  }

  movePage(from: number, to: number): void {
    if (to < 0 || to >= this.doc.pages.length) return;
    const pages = this.doc.pages.slice();
    const open = pages[this.index];
    const [p] = pages.splice(from, 1);
    pages.splice(to, 0, p);
    // The open page stays open, wherever it moved to.
    this.commit(pages, Math.max(0, pages.indexOf(open)));
  }

  /** The notebook's pages take this shape (height / width) from now on: an imported file sets it, once, on a new notebook. */
  setShape(ratio: number): void {
    this.doc = { ...this.doc, shape: clampShape(ratio) };
    this.shapeNow = undefined;
    this.emit('doc');
  }

  loadDoc(doc: Doc): void {
    this.emit('leave');
    this.doc = doc.id ? doc : { ...doc, id: uid() };
    this.shapeNow = undefined;
    this.index = 0;
    this.undoStack = [];
    this.redoStack = [];
    this.cameras.clear();
    this.selection.clear();
    this.emit('doc');
    this.emit('page');
    this.emit('selection');
  }

  select(ids: Iterable<string>): void {
    // A piece of a group (a graph, a 3-D shape) brings the whole group.
    const set = new Set(ids);
    const groups = new Set<string>();
    for (const e of this.page.els) if (e.group && set.has(e.id)) groups.add(e.group);
    if (groups.size) for (const e of this.page.els) if (e.group && groups.has(e.group)) set.add(e.id);
    this.selection = set;
    this.emit('selection');
  }

  clearSelection(): void {
    if (!this.selection.size) return;
    this.selection.clear();
    this.emit('selection');
  }

  selectedEls(): El[] {
    return this.page.els.filter((e) => this.selection.has(e.id));
  }

  setTool(patch: Partial<ToolState>): void {
    if (patch.tool && patch.tool !== this.tool.tool && patch.tool !== 'select') this.clearSelection();
    // Every pen keeps its own colour: choosing a pen brings its colour, choosing a colour is saved for that pen only.
    if (patch.penStyle && patch.penStyle !== this.tool.penStyle && patch.penStyle !== 'highlighter' && patch.color === undefined) {
      patch = { ...patch, color: readableInk(this.tool.penColors[patch.penStyle] ?? '#f2f2f0', this.page?.bg ?? '#ffffff') };
    }
    Object.assign(this.tool, patch);
    if (patch.color !== undefined && this.tool.penStyle !== 'highlighter') {
      this.tool.penColors = { ...this.tool.penColors, [this.tool.penStyle]: patch.color };
    }
    this.emit('tool');
  }

  setSettings(patch: Partial<Settings>): void {
    Object.assign(this.settings, patch);
    // (the second side of a split screen gets the settings from the first side, which keeps them)
    if (!IS_PANE) try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(this.settings));
    } catch {
      /* ignore */
    }
    this.emit('settings');
  }
}

export const store = new Store();

/** A page's own rectangle (its own shape, else the notebook's), whichever page is open. */
export function pageRect(p: Pick<Page, 'shape'>, doc: Doc = store.doc) {
  return pageRectFor(p.shape ?? doc.shape ?? (doc.orient === 'portrait' ? 4 / 3 : null));
}
