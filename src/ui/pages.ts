import { inputIdleFor } from '../board';
import { uid } from '../geometry';
import { store } from '../store';
import type { Page } from '../types';
import { icon } from './icons';
import { cardShape, lazyThumbs } from './pagegrid';
import { askName } from './library';
import { type Hit, hasPdf, pdfHits, typedHits } from './pagesearch';
import { calmMotion, esc, fadeOut, toast } from './panel';

// Pages (side panel): every page as a thumbnail in a vertical list.
// Tap a page to open it; the buttons below act on the open page. The
// The expand icon at the top left of the panel opens the full-screen page grid (pagegrid.ts).

/** Drag data type for a page dragged out of the page sorter. */
export const PAGE_DRAG = 'application/x-teachly-page';

let copied: Page | null = null;

/** From this many pages on, the list shows only the pages near the view (it stays instant with thousands). */
const PAGES_WINDOW_FROM = 80;

export class PagesPanel {
  private el: HTMLElement | null = null;
  private unsub: (() => void) | null = null;
  private stopThumbs: (() => void) | null = null;

  constructor(
    private host: HTMLElement,
    private onToggle: () => void = () => {},
    private onExpand: () => void = () => {},
    /** A page was dragged out of the panel and let go over the board at (x, y): copy its content there. */
    private onDropPage: (i: number, x: number, y: number) => void = () => {},
    /** Shows a page change with the board's short page-turn animation. */
    private turn: (kind: 'next' | 'prev' | 'new', change: () => void) => void = (_k, change) => change(),
  ) {}
  /** The page just added: its picture in the list grows in once. */
  private fresh = '';
  /** Which tab of the panel is shown: every page, or the Outline (only the pages the teacher named, like chapters). */
  private view: 'pages' | 'outline' | 'search' = 'pages';
  /** What was typed in Search (kept while the panel is open), and a token that stops an older PDF search. */
  private query = '';
  private searchRun = 0;

  /** The new page's picture grows into the list (drawn again once more so the class lands on it). */
  private markFresh(): void {
    this.fresh = store.page.id;
    if (this.el) this.render();
  }

  get open(): boolean {
    return !!this.el;
  }

  toggle(): void {
    if (this.el) this.close();
    else this.show();
  }

  close(): void {
    if (!this.el) return;
    fadeOut(this.el, 330);
    this.el = null;
    this.stopThumbs?.();
    this.stopThumbs = null;
    this.unsub?.();
    this.unsub = null;
    this.onToggle();
  }

  private show(): void {
    const el = document.createElement('aside');
    el.className = 'pages-panel';
    el.setAttribute('aria-label', 'All pages');
    this.host.appendChild(el);
    this.el = el;
    el.addEventListener('click', (e) => this.onClick(e));
    this.wireSort(el);
    this.wireSwipe(el);
    // Drag a page onto the board: it carries the page itself (sharp, editable
    // lines), not the small preview picture.
    el.addEventListener('dragstart', (e) => {
      const t = (e.target as HTMLElement).closest('.page-thumb') as HTMLElement | null;
      if (!t || !e.dataTransfer) return;
      e.dataTransfer.clearData();
      e.dataTransfer.setData(PAGE_DRAG, t.dataset.i ?? '');
      e.dataTransfer.effectAllowed = 'copy';
    });
    // A change of the notebook while the teacher writes (every line is one): the list is made again only once the
    // writing pauses. Remaking it (and the open page's picture) after every line made writing stall on boards.
    let later = 0;
    const soon = () => {
      clearTimeout(later);
      if (inputIdleFor() < 700) later = window.setTimeout(soon, 350);
      else this.render();
    };
    const offDoc = store.on('doc', soon);
    const offPage = store.on('page', () => this.render());
    this.unsub = () => {
      clearTimeout(later);
      offDoc();
      offPage();
    };
    this.render();
    this.onToggle();
  }

  private render(): void {
    const el = this.el;
    if (!el) return;
    cardShape(el);
    const pages = store.doc.pages;
    const i = store.index;
    const list = el.querySelector('.pages-list');
    const scroll = list?.scrollTop ?? 0;
    if (!list) this.shownFor = '';
    // A big notebook (hundreds or thousands of pages): only the pages near the view are made (see fillWindow).
    const big = pages.length > PAGES_WINDOW_FROM;
    const thumb = (k: number) => `<button class="page-thumb ${k === i ? 'on' : ''}" data-pg="go" data-i="${k}" aria-label="Page ${k + 1}">
            <img alt="" draggable="false"><span>${k + 1}</span>${pages[k].tag ? `<em class="pt-tag">${esc(pages[k].tag!)}</em>` : ''}</button>`;
    const cols = this.cols;
    el.dataset.two = cols === 2 && this.view === 'pages' ? '1' : '';
    const head = `<header class="pages-head"><button class="pg-expand" data-pg="expand" title="Show all pages full screen" aria-label="Expand: show all pages full screen">${icon('expand', 18)}</button><b>Pages</b><span>${pages.length}</span><button class="icon-btn small pg-cols" data-pg="cols" title="${cols === 2 ? 'One page per row' : 'Two pages per row'}" aria-label="${cols === 2 ? 'Show one page per row' : 'Show two pages per row'}">${icon(cols === 2 ? 'list' : 'grid', 18)}</button><button class="icon-btn small" data-pg="close" aria-label="Close">${icon('close', 20)}</button></header>`;
    const tabs = `<div class="pg-tabs" role="tablist" data-on="${this.view}"><button role="tab" data-pg="vpages" aria-selected="${this.view === 'pages'}">Pages</button><button role="tab" data-pg="voutline" aria-selected="${this.view === 'outline'}">Outline</button><button role="tab" data-pg="vsearch" aria-selected="${this.view === 'search'}">Search</button><i></i></div>`;
    if (this.view === 'search') {
      el.innerHTML = `
      ${head}
      ${tabs}
      <label class="ps-box">${icon('magnifier', 18)}<input class="ps-q" type="search" enterkeyhint="search" placeholder="Search this notebook" aria-label="Search this notebook" value="${esc(this.query)}"></label>
      <div class="ps-res pg-outline" aria-live="polite"></div>
      <div class="pages-cur" aria-live="polite">Page <b>${i + 1}</b> of ${pages.length}</div>`;
      const q = el.querySelector('.ps-q') as HTMLInputElement;
      let t = 0;
      q.addEventListener('input', () => {
        clearTimeout(t);
        t = window.setTimeout(() => {
          this.query = q.value;
          this.runSearch();
        }, 200);
      });
      this.runSearch();
      return;
    }
    if (this.view === 'outline') {
      const named = pages.map((p, k) => [p, k] as const).filter(([p]) => p.tag);
      const rows = named.map(([p, k]) => `<button class="ol-row ${k === i ? 'on' : ''}" data-pg="go" data-i="${k}"><b>${esc(p.tag!)}</b><span>p. ${k + 1}</span></button>`).join('');
      el.innerHTML = `
      ${head}
      ${tabs}
      <div class="pg-outline">${rows || '<p class="ol-empty">Give a page a name (like a chapter or topic) and it shows here. Tap a name to jump to that page.</p>'}</div>
      <div class="pages-cur" aria-live="polite">Page <b>${i + 1}</b> of ${pages.length}</div>
      <button class="btn wide" data-pg="name">${icon('tag', 20)} ${store.page.tag ? 'Rename this page' : 'Name this page'}</button>`;
      el.querySelector('.ol-row.on')?.scrollIntoView({ block: 'nearest' });
      return;
    }
    el.innerHTML = `
      ${head}
      ${tabs}
      <div class="pages-list ${big ? 'windowed' : ''} ${cols === 2 ? 'cols2' : ''}">${big ? '<i class="pv-pad top"></i><div class="pv-items"></div><i class="pv-pad bottom"></i>' : pages.map((_p, k) => thumb(k)).join('')}</div>
      <div class="pages-cur" aria-live="polite">Page <b>${i + 1}</b> of ${pages.length}</div>
      <div class="pages-actions">
        <button data-pg="up" ${i === 0 ? 'disabled' : ''}>${icon('up', 20)}<span>Up</span></button>
        <button data-pg="down" ${i === pages.length - 1 ? 'disabled' : ''}>${icon('down', 20)}<span>Down</span></button>
        <button data-pg="copy">${icon('copy', 20)}<span>Copy</span></button>
        <button data-pg="paste" ${copied ? '' : 'disabled'}>${icon('paste', 20)}<span>Paste</span></button>
        <button data-pg="delete" class="danger">${icon('trash', 20)}<span>Delete</span></button>
      </div>
      <button class="btn primary wide" data-pg="add">${icon('plus', 20)} New page</button>`;
    const newList = el.querySelector('.pages-list') as HTMLElement;
    if (big) return this.fillWindow(newList, scroll, thumb, true);
    newList.scrollTop = scroll;
    this.stopThumbs?.();
    this.stopThumbs = lazyThumbs(newList, '.page-thumb', (c) => store.doc.pages[Number(c.dataset.i)]);
    // Keep the open page in view.
    // Keep the open page fully in view (with its ring): if any part is hidden, bring it to the middle.
    const on = newList.querySelector('.page-thumb.on') as HTMLElement | null;
    if (on && this.fresh === store.page.id) on.classList.add('pg-fresh');
    this.fresh = '';
    if (on) {
      const r = on.getBoundingClientRect(), l = newList.getBoundingClientRect();
      if (r.top < l.top + 8 || r.bottom > l.bottom - 8) on.scrollIntoView({ block: 'center' });
    }
  }

  /**
   * Fill the Search results: page names and typed text at once, then the PDF pages' text as it is read (a newer
   * search, or leaving the tab, stops an older one). Each row shows the page and the words around the match.
   */
  private runSearch(): void {
    const box = this.el?.querySelector('.ps-res') as HTMLElement | null;
    if (!box) return;
    const run = ++this.searchRun;
    const q = this.query.trim().toLowerCase();
    if (q.length < 2) {
      box.innerHTML = `<p class="ol-empty">Type a word: page names, typed text${hasPdf(store.doc.pages) ? ' and the text of PDF pages' : ''} are searched.</p>`;
      return;
    }
    const pages = store.doc.pages;
    const hits: Hit[] = pages.flatMap((p, k) => typedHits(p, k, q));
    const row = (h: Hit) => {
      const a = esc(h.snip.slice(0, h.at)), m = esc(h.snip.slice(h.at, h.at + q.length)), z = esc(h.snip.slice(h.at + q.length));
      const kind = h.where === 'name' ? 'Name' : h.where === 'pdf' ? 'PDF' : 'Text';
      return `<button class="ol-row ps-row ${h.page === store.index ? 'on' : ''}" data-pg="go" data-i="${h.page}"><span class="ps-p">p. ${h.page + 1}</span><span class="ps-s"><em>${kind}</em> ${a}<mark>${m}</mark>${z}</span></button>`;
    };
    const paint = (note = '') => {
      if (run !== this.searchRun) return;
      const sorted = hits.slice().sort((x, y) => x.page - y.page || (x.where === 'name' ? -1 : 1));
      box.innerHTML = (sorted.length ? sorted.map(row).join('') : '<p class="ol-empty">Nothing found yet.</p>') + (note ? `<p class="ps-note">${note}</p>` : '');
    };
    if (!hasPdf(pages)) return paint();
    paint('Reading the PDF pages…');
    let last = 0;
    void pdfHits(
      pages,
      q,
      (h) => hits.push(h),
      (done, all) => {
        const now = performance.now();
        if (done === all || now - last > 250) {
          last = now;
          paint(done === all ? '' : `Reading the PDF pages… ${done} of ${all}`);
        }
      },
      () => run !== this.searchRun || this.view !== 'search' || !this.el,
    );
  }

  /** Pages per row in the list: two (a grid, the default) or one. */
  private get cols(): 1 | 2 {
    return store.settings.pagesGrid === false ? 1 : 2;
  }

  /** Height of one row of pages in the list plus the gap (measured once a page is shown). */
  private step = 0;
  private winFrom = -1;
  private winTo = -1;
  /** The open page (and the pages in a row) the big list was last drawn for. */
  private shownFor = '';

  /**
   * Big notebooks: the list holds only the pages around what is on screen (about 30), with empty space above and below
   * standing in for the rest, and moves this window as the list scrolls. So opening, closing and turning pages stay
   * instant even with thousands of pages (the full list took seconds to build and lay out). Moving a page by holding it
   * works within the window; the window does not move while a page is held.
   */
  private fillWindow(list: HTMLElement, scroll: number, thumb: (k: number) => string, fresh: boolean): void {
    const n = store.doc.pages.length, i = store.index, c = this.cols;
    const items = list.querySelector('.pv-items') as HTMLElement;
    const top = list.querySelector('.pv-pad.top') as HTMLElement, bottom = list.querySelector('.pv-pad.bottom') as HTMLElement;
    const gap = parseFloat(getComputedStyle(list).rowGap) || 0;
    const paint = (from: number, to: number) => {
      if (from === this.winFrom && to === this.winTo && !fresh) return;
      // Keep the pages that stay (above all the one under the finger: a touch whose page is removed stops scrolling
      // on iPad / phones); only the pages entering are made and the ones far away removed.
      const have = new Map([...items.children].map((c) => [Number((c as HTMLElement).dataset.i), c as HTMLElement]));
      for (const [k, c] of have) if (k < from || k >= to) c.remove();
      const keptFrom = Math.max(from, this.winFrom), keptTo = Math.min(to, this.winTo);
      const overlap = !fresh && this.winFrom >= 0 && keptFrom < keptTo;
      if (overlap) {
        if (from < keptFrom) items.insertAdjacentHTML('afterbegin', Array.from({ length: keptFrom - from }, (_, k) => thumb(from + k)).join(''));
        if (to > keptTo) items.insertAdjacentHTML('beforeend', Array.from({ length: to - keptTo }, (_, k) => thumb(keptTo + k)).join(''));
      } else items.innerHTML = Array.from({ length: to - from }, (_, k) => thumb(from + k)).join('');
      this.winFrom = from;
      this.winTo = to;
      const s = this.step || 160;
      top.style.height = `${Math.max(0, (from / c) * s - gap)}px`;
      bottom.style.height = `${Math.max(0, Math.ceil((n - to) / c) * s - gap)}px`;
      this.stopThumbs?.();
      this.stopThumbs = lazyThumbs(list, '.page-thumb', (c) => store.doc.pages[Number(c.dataset.i)]);
    };
    // window bounds in pages, always whole rows (a row of the grid is never split)
    const rows = (top: number, h: number) => [Math.max(0, Math.floor(top / (this.step || 160)) - 10) * c, Math.min(n, (Math.ceil((top + h) / (this.step || 160)) + 10) * c)] as const;
    const range = () => rows(list.scrollTop, list.clientHeight || 600);
    if (fresh) {
      this.winFrom = this.winTo = -1;
      // first a few pages around the open one, to learn the height of one page
      const r0 = Math.floor(i / c) * c;
      paint(Math.max(0, r0 - 2 * c), Math.min(n, r0 + 3 * c));
      const few = [...items.querySelectorAll<HTMLElement>('.page-thumb')], one = few[0], below = few.find((x) => x.offsetTop > one.offsetTop);
      if (one) this.step = below ? below.offsetTop - one.offsetTop : one.offsetHeight + gap; // (offset…: not shrunk by the panel's opening scale)
      // the list stays where it was; when another page is open now (or the pages in a row changed) and it is not in view, the list goes there
      const at = Math.floor(i / c) * this.step, view = list.clientHeight, key = `${store.page.id}|${c}`;
      const want = key === this.shownFor || (scroll && at >= scroll && at + this.step <= scroll + view) ? scroll : Math.max(0, at - (view - this.step) / 2);
      this.shownFor = key;
      fresh = true;
      this.winFrom = -1;
      paint(...rows(want, list.clientHeight || 600));
      fresh = false;
      list.scrollTop = want;
      if (!list.dataset.win) {
        list.dataset.win = '1';
        let raf = 0;
        list.addEventListener('scroll', () => {
          if (raf || list.classList.contains('sorting')) return;
          raf = requestAnimationFrame(() => {
            raf = 0;
            const [a, b] = range();
            if (a < this.winFrom || b > this.winTo) paint(a, b);
          });
        });
      }
      return;
    }
  }

  /**
   * Delete the open page: its picture shrinks away, then the pages after it glide back one place to close the gap
   * (each moves from where it was to its new place). Instant on classroom boards and with calm motion.
   */
  private deleteSmooth(i: number): void {
    const list = this.el?.querySelector('.pages-list') as HTMLElement | null;
    const gone = list?.querySelector<HTMLElement>(`.page-thumb[data-i="${i}"]`);
    if (!list || !gone || calmMotion() || document.documentElement.classList.contains('lite') || !gone.animate) return store.deletePage(i);
    const before = new Map([...list.querySelectorAll<HTMLElement>('.page-thumb')].map((t) => [Number(t.dataset.i), t.getBoundingClientRect()]));
    if (gone.dataset.going) return; // a second tap while it shrinks
    gone.dataset.going = '1';
    gone.style.pointerEvents = 'none';
    gone.animate([{ transform: 'none', opacity: 1 }, { transform: 'scale(0.82)', opacity: 0 }], { duration: 170, easing: 'ease-in', fill: 'forwards' }).onfinish = () => {
      store.deletePage(i);
      if (!this.el) return;
      this.render();
      for (const t of this.el.querySelectorAll<HTMLElement>('.pages-list .page-thumb')) {
        const k = Number(t.dataset.i);
        const old = before.get(k >= i ? k + 1 : k);
        if (!old || k < i) continue;
        const now = t.getBoundingClientRect();
        const dx = old.left - now.left, dy = old.top - now.top;
        if (dx || dy) t.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], { duration: 260, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' });
      }
    };
  }

  /** A drag just ended: the click that follows it must not open a page. */
  private sortedAt = 0;

  /**
   * Hold a page (touch: a short press; mouse: just drag it) and move it up or down the list: it lifts and follows
   * the finger, the other pages slide aside to make room, the list scrolls by itself near its edges, and on release
   * the page glides into its new place (one undo step). Instant on classroom boards and with reduced motion.
   */
  /**
   * Swipe the panel to the right to close it: it follows the finger, and once let go it slides away (a long or quick
   * swipe) or springs back. Vertical moves still scroll the list, and a held page still starts sorting.
   */
  private wireSwipe(panel: HTMLElement): void {
    let id = -1, x0 = 0, y0 = 0, dx = 0, on = false, decided = false;
    let last: { x: number; t: number }[] = [];
    const reset = () => {
      id = -1;
      on = decided = false;
      last = [];
    };
    panel.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' || id !== -1) return;
      id = e.pointerId;
      x0 = e.clientX;
      y0 = e.clientY;
      dx = 0;
      last = [{ x: e.clientX, t: e.timeStamp }];
    });
    panel.addEventListener('pointermove', (e) => {
      if (e.pointerId !== id) return;
      if (panel.querySelector('.pages-list.sorting')) return reset(); // a page is being moved
      const mx = e.clientX - x0, my = e.clientY - y0;
      if (!decided) {
        if (Math.hypot(mx, my) < 10) return;
        decided = true;
        on = mx > 0 && mx > Math.abs(my) * 1.2;
        if (!on) return;
        try {
          panel.setPointerCapture(id);
        } catch {
          /* gone */
        }
        panel.style.transition = 'none';
      }
      if (!on) return;
      dx = Math.max(0, mx);
      const w = panel.offsetWidth;
      panel.style.translate = `${dx}px 0`;
      panel.style.opacity = String(1 - Math.min(0.7, (dx / w) * 0.7));
      last.push({ x: e.clientX, t: e.timeStamp });
      if (last.length > 5) last.shift();
    });
    const end = () => {
      if (!on) return reset();
      const w = panel.offsetWidth;
      const a = last[0], b = last[last.length - 1];
      const v = a && b && b.t > a.t ? (b.x - a.x) / (b.t - a.t) : 0; // px per ms
      reset();
      if (dx > w * 0.33 || v > 0.5) {
        panel.style.transition = 'translate 0.28s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.28s ease';
        panel.style.translate = `${w + 40}px 0`;
        panel.style.opacity = '0';
        if (this.el === panel) this.close();
      } else {
        panel.style.transition = 'translate 0.32s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.32s ease';
        panel.style.translate = '0px 0';
        panel.style.opacity = '1';
        window.setTimeout(() => {
          panel.style.transition = panel.style.translate = panel.style.opacity = '';
        }, 340);
      }
    };
    panel.addEventListener('pointerup', end);
    panel.addEventListener('pointercancel', end);
  }

  private wireSort(panel: HTMLElement): void {
    const smooth = !document.documentElement.classList.contains('lite') && !calmMotion();
    type Drag = { list: HTMLElement; items: HTMLElement[]; from: number; to: number; tops: number[]; lefts: number[]; h: number; w: number; grab: number; grabX: number; s0: number; ghost: HTMLElement; x: number; y: number; out: boolean; raf: number };
    let d: Drag | null = null;
    let press = 0, sx = 0, sy = 0, cand: HTMLElement | null = null, pid = -1;
    const listOf = () => panel.querySelector('.pages-list') as HTMLElement;
    const begin = (t: HTMLElement, y: number, x = sx) => {
      const list = listOf();
      const items = [...list.querySelectorAll<HTMLElement>('.page-thumb')];
      const from = items.indexOf(t);
      if (from < 0 || items.length < 2) return;
      const lr = list.getBoundingClientRect();
      const rects = items.map((x) => x.getBoundingClientRect());
      const tops = rects.map((r) => r.top - lr.top + list.scrollTop);
      const lefts = rects.map((r) => r.left - lr.left);
      const r = rects[from];
      const ghost = t.cloneNode(true) as HTMLElement;
      ghost.className = 'page-thumb page-ghost';
      cardShape(ghost);
      Object.assign(ghost.style, { position: 'fixed', left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px`, margin: '0' });
      document.body.appendChild(ghost);
      t.classList.add('sort-hole');
      list.classList.add('sorting');
      try {
        list.setPointerCapture(pid);
      } catch {
        /* the pointer is gone */
      }
      navigator.vibrate?.(8);
      d = { list, items, from, to: from, tops, lefts, h: r.height, w: r.width, grab: y - r.top, grabX: x - r.left, s0: list.scrollTop, ghost, x, y, out: false, raf: 0 };
      requestAnimationFrame(() => ghost.classList.add('up'));
      edge();
    };
    const place = () => {
      if (!d) return;
      const { list, items, from, tops, lefts, h, w, grab, ghost } = d;
      const lr = list.getBoundingClientRect();
      // Out of the panel, over the board: the page follows the finger freely, smaller, to be dropped on the open page.
      const out = d.x < panel.getBoundingClientRect().left - 4;
      if (out !== d.out) {
        d.out = out;
        ghost.classList.toggle('out', out);
      }
      if (out) {
        ghost.style.transform = `translate(${d.x - d.grabX - parseFloat(ghost.style.left)}px, ${d.y - grab - parseFloat(ghost.style.top)}px)`;
        if (d.to !== from) {
          d.to = from;
          items.forEach((it) => (it.style.transform = ''));
        }
        return;
      }
      const grid = list.classList.contains('cols2');
      const gx = grid ? d.x - d.grabX - parseFloat(ghost.style.left) : 0;
      ghost.style.transform = `translate(${gx}px, ${d.y - grab - parseFloat(ghost.style.top)}px)`;
      // the dragged page's centre, in list coordinates: the free place is the nearest place (a slot of the list)
      const cy = d.y - grab - lr.top + list.scrollTop + h / 2, cx = d.x - d.grabX - lr.left + w / 2;
      let to = from, best = Infinity;
      for (let k = 0; k < tops.length; k++) {
        const dist = Math.hypot(lefts[k] + w / 2 - cx, tops[k] + h / 2 - cy);
        if (dist < best) [best, to] = [dist, k];
      }
      if (to !== d.to) {
        d.to = to;
        // the pages between move one place along (to the place of their neighbour)
        items.forEach((it, k) => {
          const j = from < to && k > from && k <= to ? k - 1 : to < from && k >= to && k < from ? k + 1 : k;
          it.style.transform = j !== k ? `translate(${lefts[j] - lefts[k]}px, ${tops[j] - tops[k]}px)` : '';
        });
      }
    };
    // near the top or bottom of the list it scrolls by itself, faster the closer the finger is
    const edge = () => {
      if (!d) return;
      const lr = d.list.getBoundingClientRect();
      const zone = Math.min(52, lr.height / 5);
      const v = d.out ? 0 : d.y < lr.top + zone ? -(lr.top + zone - d.y) / zone : d.y > lr.bottom - zone ? (d.y - (lr.bottom - zone)) / zone : 0;
      if (v) {
        d.list.scrollTop += v * 14;
        place();
      }
      d.raf = requestAnimationFrame(edge);
    };
    const finish = (commit: boolean) => {
      if (!d) return;
      const { list, items, from, to, tops, lefts, ghost, out, x, y } = d;
      cancelAnimationFrame(d.raf);
      d = null;
      this.sortedAt = performance.now();
      const done = () => {
        ghost.remove();
        list.classList.remove('sorting');
        items.forEach((it) => {
          it.style.transform = '';
          it.classList.remove('sort-hole');
        });
        if (commit && out) this.onDropPage(from, x, y);
        else if (commit && to !== from) store.movePage(from, to);
      };
      if (!smooth) return done();
      if (commit && out) {
        // let go over the board: the copy fades where it was dropped, the content appears there
        ghost.classList.add('gone');
        setTimeout(done, 160);
        return;
      }
      // glide into the free place, then the list is drawn in its new order
      const lr = list.getBoundingClientRect();
      const k = commit ? to : from;
      const slot = lr.top + tops[k] - list.scrollTop;
      ghost.classList.add('drop');
      ghost.style.transform = `translate(${lr.left + lefts[k] - parseFloat(ghost.style.left)}px, ${slot - parseFloat(ghost.style.top)}px)`;
      setTimeout(done, 200);
    };
    panel.addEventListener('pointerdown', (e) => {
      const t = (e.target as HTMLElement).closest('.page-thumb') as HTMLElement | null;
      if (!t || e.button > 0 || d) return;
      cand = t;
      sx = e.clientX;
      sy = e.clientY;
      pid = e.pointerId;
      clearTimeout(press);
      // a real hold (not the moment before a finger starts to scroll) picks the page up
      if (e.pointerType !== 'mouse') press = window.setTimeout(() => cand && begin(cand, sy, sx), 450);
    });
    panel.addEventListener('pointermove', (e) => {
      if (d) {
        d.x = e.clientX;
        d.y = e.clientY;
        place();
        return;
      }
      if (!cand || e.pointerId !== pid) return;
      const moved = Math.hypot(e.clientX - sx, e.clientY - sy);
      if (e.pointerType === 'mouse') {
        if (moved > 6) begin(cand, sy);
        if (d) {
          (d as Drag).x = e.clientX;
          (d as Drag).y = e.clientY;
          place();
        }
      } else if (moved > 8) {
        // a swipe before the press was long enough: the list scrolls as usual
        clearTimeout(press);
        cand = null;
      }
    });
    const up = (commit: boolean) => () => {
      clearTimeout(press);
      cand = null;
      finish(commit);
    };
    panel.addEventListener('pointerup', up(true));
    panel.addEventListener('pointercancel', up(false));
    // while a page is held, the finger moves the page, not the list (and no long-press menu)
    panel.addEventListener('touchmove', (e) => d && e.cancelable && e.preventDefault(), { passive: false });
    panel.addEventListener('contextmenu', (e) => {
      if ((e.target as HTMLElement).closest('.page-thumb')) e.preventDefault();
    });
  }

  private onClick(e: MouseEvent): void {
    const b = (e.target as HTMLElement).closest('[data-pg]') as HTMLElement | null;
    if (!b) return;
    if (b.dataset.pg === 'go' && performance.now() - this.sortedAt < 400) return;
    const i = store.index;
    switch (b.dataset.pg) {
      case 'close':
        return this.close();
      case 'cols':
        store.setSettings({ pagesGrid: this.cols === 1 });
        this.render();
        this.el?.querySelector('.pages-list')?.classList.add('pg-swap');
        return;
      case 'vpages':
      case 'voutline':
      case 'vsearch': {
        const v = b.dataset.pg === 'vpages' ? 'pages' : b.dataset.pg === 'voutline' ? 'outline' : 'search';
        if (v === this.view) return;
        this.view = v;
        this.render();
        this.el?.querySelector('.pages-list, .pg-outline')?.classList.add('pg-swap');
        if (v === 'search') (this.el?.querySelector('.ps-q') as HTMLInputElement | null)?.focus();
        return;
      }
      case 'name':
        return void askName(this.host, store.page.tag ? 'Rename this page' : 'Name this page', store.page.tag ?? '', 'For example: Chapter 2, Newton\'s laws').then((name) => {
          if (name === null) return;
          const all = store.doc.pages.slice();
          const { tag: _old, ...rest } = all[i];
          all[i] = name.trim() ? { ...rest, tag: name.trim().slice(0, 40) } : rest;
          store.commit(all);
        });
      case 'expand':
        this.close();
        return this.onExpand();
      case 'go': {
        const to = Number(b.dataset.i);
        return this.turn(to < store.index ? 'prev' : 'next', () => store.goTo(to));
      }
      case 'up':
        return store.movePage(i, i - 1);
      case 'down':
        return store.movePage(i, i + 1);
      case 'copy':
        copied = store.page;
        this.render();
        return toast(`Page ${i + 1} copied`);
      case 'paste':
        if (!copied) return;
        this.turn('new', () => store.addPage(i, { ...copied!, id: uid(), els: copied!.els.map((x) => ({ ...x, id: uid() })) }));
        this.markFresh();
        return toast(`Pasted as page ${store.index + 1}`);
      case 'delete':
        this.deleteSmooth(i);
        return toast('Page deleted — tap Undo to bring it back');
      case 'add':
        // right after the page that is chosen (the teacher picks where the new page goes)
        this.turn('new', () => store.addPage(i));
        this.markFresh();
        return;
    }
  }
}
