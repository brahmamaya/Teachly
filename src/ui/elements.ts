import type { Board } from '../board';
import { bbox, regroup, translateEl, uid, unionRects } from '../geometry';
import { get, getMany, keysUnder, put } from '../io/idb';
import { renderRegion } from '../renderer';
import { store } from '../store';
import type { El } from '../types';

// My elements: a drawing the teacher made once (a circuit, a ray diagram, a graph) is kept with a name (Select ▸
// Keep) and put on any page of any notebook later (Insert ▸ My elements). Kept on this device only, like notebooks.

export interface SavedElement {
  id: string;
  name: string;
  /** The pieces, moved so their box starts at 0, 0. */
  els: El[];
  /** A small picture for the list. */
  thumb: string;
  w: number;
  h: number;
}

/** Each has a record of its own: one that a power cut damages never takes the others with it. */
const EACH = 'el:';
/** All of them in one record, as they were kept until 30 December. */
const KEY = 'elements';
const before = async (): Promise<SavedElement[]> => (await get<SavedElement[]>(KEY).catch(() => undefined)) ?? [];

export async function listElements(): Promise<SavedElement[]> {
  const keys = await keysUnder(EACH).catch(() => []);
  const { got } = await getMany<SavedElement>(keys.reverse());
  return [...got.filter((e): e is SavedElement => !!e), ...(await before())];
}

/** Keep the selected pieces under a name. Pictures are written into it, so it never depends on a notebook. */
export async function keepElements(els: El[], name: string): Promise<void> {
  const { inlinePictures } = await import('../io/assets');
  const [{ els: own }] = await inlinePictures([{ id: '', bg: '', pattern: 'none', els: structuredClone(els) }]);
  const r = unionRects(own.map(bbox));
  if (!r) return;
  const moved = own.map((e) => {
    const c = translateEl(e, -r.x, -r.y) as El & { link?: string; pdf?: unknown; locked?: boolean };
    delete c.link;
    if (c.type === 'image') delete c.pdf;
    return c as El;
  });
  const w = 240, h = Math.max(60, Math.min(240, Math.round((w * r.h) / Math.max(1, r.w))));
  const pad = Math.max(r.w, r.h) * 0.06;
  const thumb = renderRegion({ bg: store.page.bg, pattern: 'none', els: moved }, { x: -pad, y: -pad, w: r.w + 2 * pad, h: r.h + 2 * pad }, w, h).toDataURL('image/png');
  const id = uid();
  await put([[EACH + id, { id, name, els: moved, thumb, w: r.w, h: r.h } satisfies SavedElement]]);
}

export async function removeElement(id: string): Promise<void> {
  const old = await before();
  await put(old.some((s) => s.id === id) ? [[KEY, old.filter((s) => s.id !== id)]] : [], [EACH + id]);
}

/** Put a kept element in the middle of what is on screen, as one group, selected (ready to move or resize). */
export function placeElement(s: SavedElement, board: Board): void {
  const v = board.viewRect();
  const k = Math.min(1, (v.w * 0.6) / s.w, (v.h * 0.6) / s.h);
  const group = s.els.length > 1 ? uid() : undefined;
  const dx = v.x + v.w / 2 - (s.w * k) / 2, dy = v.y + v.h / 2 - (s.h * k) / 2;
  const els = regroup(s.els).map((e) => {
    let c = structuredClone(e) as El;
    if (k < 1) c = scaleEl(c, k);
    c = translateEl(c, dx, dy);
    c.id = uid();
    if (group) (c as { group?: string }).group = group;
    return c;
  });
  store.addEls(els);
  store.setTool({ tool: 'select' });
  store.select(els.map((e) => e.id));
}

/** Shrink a piece about 0, 0 (a kept drawing larger than the screen is put in smaller). */
function scaleEl(e: El, k: number): El {
  if (e.type === 'path') return { ...e, pts: e.pts.map((v, i) => (i % 3 === 2 ? v : v * k)), size: e.size * k };
  const c = { ...e, x: e.x * k, y: e.y * k, w: e.w * k, h: e.h * k } as El;
  if (c.type === 'text') c.fontSize *= k;
  return c;
}
