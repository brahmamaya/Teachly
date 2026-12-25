import { clampShape, store } from '../store';
import type { Doc, Page } from '../types';
import { toast } from '../ui/panel';
import { loadNotebook, saveNotebook } from './library';

/** The notebook a file's pages go into. */
export interface Target {
  /** The paper colour for its new pages. */
  bg: string;
  /** Is it the one on the screen? */
  isOpen(): boolean;
  /** Put the pages in: at this place (0 = start, page count = end), or in place of an empty page, or after the open one. True if they are on the screen. */
  add(pages: Page[], at?: number, shape?: number): Promise<boolean>;
}

/** The pages put into `all`, and the place of the first one. */
function placed(all: Page[], open: number, pages: Page[], at?: number): { all: Page[]; first: number } {
  const out = all.slice();
  const replace = at === undefined && !all[open].els.length;
  const first = at === undefined ? (replace ? open : open + 1) : Math.max(0, Math.min(all.length, at));
  out.splice(first, replace ? 1 : 0, ...pages);
  return { all: out, first };
}

/**
 * A long PDF or Word file takes a while to open, and the teacher may go to another notebook meanwhile. Call this when the
 * opening starts: the pages then go into the notebook of that moment (on the screen if it is still open, straight to the
 * device if not), never into the one that happens to be open when they are ready.
 */
export function pagesFor(doc: Doc = store.doc): Target {
  const id = doc.id;
  const page = doc === store.doc ? store.page : doc.pages[0];
  const isOpen = () => store.doc.id === id;
  const onScreen = (pages: Page[], at?: number, shape?: number) => {
    if (shape) store.setShape(shape);
    const p = placed(store.doc.pages, store.index, pages, at);
    store.commit(p.all, p.first);
    return true;
  };
  return {
    bg: page.bg,
    isOpen,
    async add(pages, at, shape) {
      if (!pages.length) return isOpen();
      if (isOpen()) return onScreen(pages, at, shape);
      const old = await loadNotebook(id!);
      if (isOpen()) return onScreen(pages, at, shape);
      if (!old) throw new Error('its notebook was deleted while it was opening');
      const open = old.pages.findIndex((p) => p.id === page.id);
      const next = { ...old, ...(shape ? { shape: clampShape(shape) } : {}), pages: placed(old.pages, open < 0 ? old.pages.length - 1 : open, pages, at).all, rev: (old.rev ?? 0) + 1 };
      await saveNotebook(next);
      // opened again in that very moment: the pages go on top of what is open there
      if (isOpen() && !store.doc.pages.some((p) => p.id === pages[0].id)) return onScreen(pages, at, shape);
      toast(`"${old.title}" is ready: ${pages.length} page${pages.length === 1 ? '' : 's'}, in My notebooks`, 4000);
      return false;
    },
  };
}
