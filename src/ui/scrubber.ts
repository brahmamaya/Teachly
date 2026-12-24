import { store } from '../store';
import { makeThumb } from './pagegrid';

// Page scrubber: hold the page number in the bar ("3 / 40") and slide left or right to run through the pages; a bubble
// above it shows the page number and a small picture of that page. Let go to open it. In a long notebook the whole
// notebook fits in one slide (about 320 px); a short one moves one page every 22 px. The picture is drawn only when
// the finger rests a moment on a page, so sliding fast stays smooth. Nothing happens while writing on the board.

/** Upper and lower edge of the whole toolbar around the page number (two rows on a phone): what pops up there must clear all of it. */
export function barEdges(label: HTMLElement): { top: number; bottom: number } {
  const rows = [...(label.closest('.toolbars')?.querySelectorAll('.toolbar') ?? [label])].map((e) => e.getBoundingClientRect());
  return { top: Math.min(...rows.map((r) => r.top)), bottom: Math.max(...rows.map((r) => r.bottom)) };
}

export function wireScrubber(root: HTMLElement, go: (to: number) => void): void {
  let s: { id: number; x0: number; y0: number; from: number; to: number; moved: boolean; bubble: HTMLElement | null; label: HTMLElement; vertical: boolean; timer: number } | null = null;
  const step = (n: number) => Math.max(5, Math.min(22, 320 / Math.max(1, n - 1)));
  const show = () => {
    if (!s) return;
    const n = store.doc.pages.length;
    if (!s.bubble) {
      s.bubble = document.createElement('div');
      s.bubble.className = 'scrub-bubble';
      s.bubble.innerHTML = '<img alt=""><b></b><i></i>';
      root.appendChild(s.bubble);
    }
    const b = s.bubble;
    (b.querySelector('b') as HTMLElement).textContent = `Page ${s.to + 1}`;
    (b.querySelector('i') as HTMLElement).textContent = store.doc.pages[s.to]?.tag ?? `of ${n}`;
    const img = b.querySelector('img') as HTMLImageElement;
    img.style.opacity = '0.25';
    const r = s.label.getBoundingClientRect(), rr = root.getBoundingClientRect(), bar = barEdges(s.label);
    const top = bar.top - rr.top > 200;
    b.style.left = `${Math.max(8, Math.min(rr.width - 188, r.left - rr.left + r.width / 2 - 90))}px`;
    b.style.top = top ? `${bar.top - rr.top - (b.offsetHeight || 160) - 10}px` : `${bar.bottom - rr.top + 10}px`;
    clearTimeout(s.timer);
    const want = s.to;
    s.timer = window.setTimeout(async () => {
      const p = store.doc.pages[want];
      const url = p ? await makeThumb(p) : null;
      if (s && s.to === want && url) {
        img.src = url;
        img.style.opacity = '1';
      }
    }, 120);
  };
  root.addEventListener('pointerdown', (e) => {
    const label = (e.target as HTMLElement).closest('.page-label') as HTMLElement | null;
    if (!label || s || store.doc.pages.length < 2) return;
    const vertical = !!root.closest('[data-tb="left"], [data-tb="right"]') || root.matches('[data-tb="left"], [data-tb="right"]');
    s = { id: e.pointerId, x0: e.clientX, y0: e.clientY, from: store.index, to: store.index, moved: false, bubble: null, label, vertical, timer: 0 };
    try {
      label.setPointerCapture(e.pointerId);
    } catch {
      /* gone */
    }
  });
  root.addEventListener('pointermove', (e) => {
    if (!s || e.pointerId !== s.id) return;
    const d = s.vertical ? e.clientY - s.y0 : e.clientX - s.x0;
    if (!s.moved && Math.abs(d) < 6) return;
    s.moved = true;
    const n = store.doc.pages.length;
    const to = Math.max(0, Math.min(n - 1, s.from + Math.round(d / step(n))));
    if (to === s.to && s.bubble) return;
    s.to = to;
    s.label.textContent = `${to + 1} / ${n}`;
    navigator.vibrate?.(3);
    show();
  });
  const end = (e: PointerEvent) => {
    if (!s || e.pointerId !== s.id) return;
    const { to, from, bubble, timer, moved } = s;
    clearTimeout(timer);
    s = null;
    if (bubble) {
      bubble.classList.add('leaving');
      setTimeout(() => bubble.remove(), 160);
    }
    if (moved && e.type === 'pointerup' && to !== from) go(to);
    else (root.querySelector('.page-label') as HTMLElement | null)?.replaceChildren(`${store.index + 1} / ${store.doc.pages.length}`);
  };
  root.addEventListener('pointerup', end);
  root.addEventListener('pointercancel', end);
}
