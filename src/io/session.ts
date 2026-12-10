import type { Board } from '../board';
import { store, type ToolState } from '../store';
import { paneKey } from '../pane';

// Resume exactly where the lesson stopped — after a power cut, closing the
// app, or days later: same notebook, same page, same place on the board,
// same pen and colours.

const KEY = paneKey('teachly.session'); // (the second side of a split screen keeps its own place)

interface Session {
  nb: string;
  page: string;
  index: number;
  cam: { x: number; y: number; z: number } | null;
  /** The same view, relative to the whole page (works on any screen size). */
  view?: { rel: number; u: number; v: number } | null;
  /** Every other page keeps its own zoom and place too (page id → view). */
  views?: Record<string, { rel: number; u: number; v: number }>;
  size: string;
  tool: Partial<ToolState>;
  at: number;
}

const TOOL_KEYS: (keyof ToolState)[] = ['tool', 'penStyle', 'color', 'penColors', 'size', 'hlColor', 'hlSize', 'shape', 'shapeColor', 'shapeSize', 'shapeFill', 'eraserMode', 'eraserSize', 'fontSize', 'fillColor', 'laserColor', 'laserStay', 'laserBlink', 'laserInk', 'tapeColor'];

function read(): Session | null {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Session | null;
    return s && typeof s.nb === 'string' ? s : null;
  } catch {
    return null;
  }
}

export function saveSession(board: Board): void {
  try {
    const tool: Partial<ToolState> = {};
    for (const k of TOOL_KEYS) (tool as Record<string, unknown>)[k] = store.tool[k];
    // Tools that need a panel open are reopened as the pen.
    if (tool.tool === 'compass') tool.tool = 'pen';
    const views: Session['views'] = {};
    const ids = new Set(store.doc.pages.map((p) => p.id));
    for (const [id, c] of store.cameras) if (ids.has(id) && id !== store.page.id) views[id] = board.viewOf(c);
    const s: Session = {
      nb: store.doc.id ?? '',
      page: store.page.id,
      index: store.index,
      cam: board.isHome ? null : { ...store.camera },
      view: board.isHome ? null : board.viewOf(store.camera),
      views,
      size: `${Math.round(board.w)}x${Math.round(board.h)}`,
      tool,
      at: Date.now(),
    };
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* storage unavailable */
  }
}

/** Pen, colours and sizes as they were last time (before any notebook loads). */
export function restoreTools(): void {
  const s = read();
  if (!s?.tool) return;
  // Once (owner, 29 Nov: laser and tape in teal): the old default red laser and amber tape become teal; a colour the
  // teacher picks later stays.
  try {
    if (!localStorage.getItem('teachly.tealTools')) {
      if (s.tool.laserColor === '#ef4444') s.tool.laserColor = '#14b8a6';
      if (s.tool.tapeColor === '#f59e0b') s.tool.tapeColor = '#14b8a6';
      localStorage.setItem('teachly.tealTools', '1');
    }
  } catch {
    /* storage unavailable */
  }
  store.setTool(s.tool);
}

/** Go back to the page and board position of the last session (same notebook only). */
export function restorePlace(board: Board): void {
  const s = read();
  if (!s || s.nb !== store.doc.id) return;
  let i = store.doc.pages.findIndex((p) => p.id === s.page);
  if (i < 0) i = Math.min(s.index, store.doc.pages.length - 1);
  // Each page's own zoom and place, as they were left.
  if (s.views) {
    for (const p of store.doc.pages) {
      const v = s.views[p.id];
      if (v && p.id !== s.page && Number.isFinite(v.rel) && v.rel > 0) store.cameras.set(p.id, board.camOf(v));
    }
  }
  if (i !== store.index) store.goTo(i);
  // The same spot and zoom as when the app was closed.
  if (s.cam && s.size === `${Math.round(board.w)}x${Math.round(board.h)}`) store.setCamera(s.cam);
  // Another screen size (e.g. full screen kicked in): the same part, same zoom.
  else if (s.view) store.setCamera(board.camOf(s.view));
}

/** Keep the session note up to date (cheap: a small note in local storage). */
export function trackSession(board: Board): void {
  let t = 0;
  const later = () => {
    clearTimeout(t);
    t = window.setTimeout(() => saveSession(board), 400);
  };
  for (const ev of ['page', 'camera', 'tool', 'doc'] as const) store.on(ev, later);
  const now = () => {
    clearTimeout(t);
    saveSession(board);
  };
  document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && now());
  window.addEventListener('pagehide', now);
}
