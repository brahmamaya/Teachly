import type { Board } from '../board';
import { bbox } from '../geometry';
import { store } from '../store';
import { icon } from './icons';

// Page links: anything on a page can point to another page (Select ▸ Link). A small "→ Page n" button sits on its
// top-right corner; one tap goes there (and the back pill then offers the way back). The buttons are plain HTML over
// the board, placed again only when the page, the notebook or the view changes (never while writing).

export function wireLinkChips(root: HTMLElement, board: Board, go: (index: number) => void): void {
  const host = document.createElement('div');
  host.className = 'link-chips';
  root.appendChild(host);
  let raf = 0, shown = '';
  const place = () => {
    raf = 0;
    const pages = store.doc.pages;
    const linked = store.page.els.filter((e) => e.link);
    if (!linked.length) {
      if (shown) host.textContent = shown = '';
      return;
    }
    const r = board.el.getBoundingClientRect();
    const want: string[] = [];
    for (const e of linked) {
      const i = pages.findIndex((p) => p.id === e.link);
      if (i < 0) continue;
      const b = bbox(e);
      const [sx, sy] = board.toScreen(b.x + b.w, b.y);
      want.push(`<button class="link-chip" data-go="${i}" style="left:${Math.round(r.left + sx)}px;top:${Math.round(r.top + sy)}px" aria-label="Go to page ${i + 1}">${icon('next', 14)}<span>Page ${i + 1}</span></button>`);
    }
    const html = want.join('');
    if (html !== shown) host.innerHTML = shown = html;
  };
  const later = () => {
    if (!raf) raf = requestAnimationFrame(place);
  };
  for (const ev of ['page', 'doc', 'camera'] as const) store.on(ev, later);
  window.addEventListener('resize', later);
  host.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest('[data-go]') as HTMLElement | null;
    if (b) go(Number(b.dataset.go));
  });
  later();
}
