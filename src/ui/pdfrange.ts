import { icon } from './icons';
import { fadeOut } from './panel';
import type { Page } from '../types';

// "Download": which pages to put in the PDF. Three choices (the page you
// are on, all pages, or a range) and two wheels, From and To: the number in
// the middle is bigger and clear, the ones above and below get smaller and
// fainter. Scrolling a wheel picks the range.

export interface PageRange {
  from: number;
  to: number;
  /** Small file for sending on WhatsApp / Telegram (pictures and scanned pages made lighter). */
  small?: boolean;
}

const SMALL_KEY = 'teachly.pdfSmall';

interface Wheel {
  set(value: number, smooth?: boolean): void;
}

/** One scrolling wheel of the numbers 1..count; calls `onPick` when the middle number changes. */
function makeWheel(root: HTMLElement, count: number, start: number, onPick: (v: number) => void): Wheel {
  root.innerHTML = Array.from({ length: count }, (_, i) => `<button type="button" class="wh-i" data-v="${i + 1}" tabindex="-1">${i + 1}</button>`).join('');
  const items = [...root.children] as HTMLElement[];
  let cur = -1;
  let raf = 0;
  /** A value the program is scrolling to (those scroll steps are not the user's choice). */
  let target = 0;
  let release = 0;
  const rowH = () => items[0]?.offsetHeight || 46;
  /** The middle number (bold); every scroll frame the numbers near the middle are shaped by their exact distance from
   * it, so they glide like a drum (size, tilt and fade change smoothly, not in steps). Only transform and opacity. */
  let shaped: HTMLElement[] = [];
  const shape = () => {
    const pos = root.scrollTop / rowH();
    const lo = Math.max(0, Math.floor(pos) - 3), hi = Math.min(count - 1, Math.ceil(pos) + 3);
    const now: HTMLElement[] = [];
    for (let k = lo; k <= hi; k++) {
      const d = k - pos, a = Math.min(Math.abs(d), 3);
      const it = items[k];
      it.style.transform = `perspective(360px) rotateX(${(-d * 22).toFixed(2)}deg) scale(${(1.16 - a * 0.17).toFixed(3)})`;
      it.style.opacity = Math.max(0.08, 1 - a * 0.42).toFixed(3);
      now.push(it);
    }
    for (const it of shaped) if (!now.includes(it)) (it.style.transform = ''), (it.style.opacity = '');
    shaped = now;
  };
  const paint = (idx: number) => {
    if (cur >= 0) items[cur]?.removeAttribute('data-d');
    cur = idx;
    items[idx].dataset.d = '0';
  };
  const read = () => {
    raf = 0;
    shape();
    const idx = Math.max(0, Math.min(count - 1, Math.round(root.scrollTop / rowH())));
    if (idx === cur) return;
    paint(idx);
    if (target) {
      if (idx + 1 === target) target = 0;
      return;
    }
    onPick(idx + 1);
  };
  root.addEventListener('scroll', () => {
    if (!raf) raf = requestAnimationFrame(read);
  });
  root.addEventListener('click', (e) => {
    const it = (e.target as HTMLElement).closest('.wh-i') as HTMLElement | null;
    if (it) root.scrollTo({ top: (Number(it.dataset.v) - 1) * rowH(), behavior: 'smooth' });
  });
  const set = (v: number, smooth = true) => {
    const val = Math.max(1, Math.min(count, v));
    const top = (val - 1) * rowH();
    if (!smooth) {
      paint(val - 1);
      root.scrollTop = top;
      shape();
      return;
    }
    if (val - 1 === cur) return;
    // A long way: jump (a slow glide through a hundred numbers would look like the user scrolling).
    if (Math.abs(val - 1 - cur) > 10) {
      paint(val - 1);
      root.scrollTop = top;
      shape();
      return;
    }
    target = val;
    clearTimeout(release);
    release = window.setTimeout(() => (target = 0), 900);
    root.scrollTo({ top, behavior: 'smooth' });
  };
  // After the box is on screen the rows have a height: put the wheel on its start value.
  requestAnimationFrame(() => set(start, false));
  return { set };
}

/**
 * Ask for the pages of a notebook to download. `current` is the page the
 * notebook is on (0 = not open: no "Current page" choice). Resolves with
 * the range (1-based, from <= to) or null if cancelled.
 */
export function askPdfRange(host: HTMLElement, o: { total: number; current: number; title: string; pages?: Page[] }): Promise<PageRange | null> {
  return new Promise((resolve) => {
    const back = document.createElement('div');
    back.className = 'sv-back dl-back';
    // One page: nothing to choose, only the file and the Small file switch.
    const many = o.total > 1;
    const tabs = [...(o.current ? [['cur', 'This page']] : []), ['all', 'All pages'], ['range', 'Choose']];
    back.innerHTML = `
      <div class="dl-box dl-pdf" role="dialog" aria-label="Download as PDF">
        <header class="dl-head">
          <button type="button" class="dl-back-btn" data-d="cancel" aria-label="Back">${icon('prev', 22)}</button>
          <h3>Download PDF</h3>
          <span class="dl-sp"></span>
        </header>
        ${o.pages ? '<div class="dl-stack" aria-hidden="true"></div>' : ''}
        <p class="dl-hero"><b data-title></b><span data-sum></span></p>
        ${many ? `<div class="dl-seg" role="radiogroup" aria-label="Pages" style="--n:${tabs.length}"><i class="dl-seg-pill" aria-hidden="true"></i>${tabs.map(([k, l]) => `<button type="button" role="radio" data-m="${k}">${l}</button>`).join('')}</div>
        <div class="dl-pick-wrap"><div class="dl-pick" aria-label="Choose the pages">
          <div class="wh-col"><small>From</small><div class="wh" data-w="from" role="listbox" aria-label="From page"></div></div>
          <span class="dl-to">to</span>
          <div class="wh-col"><small>To</small><div class="wh" data-w="to" role="listbox" aria-label="To page"></div></div>
        </div></div>` : ''}
        <label class="mt-switch dl-small"><span><b>Small file</b><small>Lighter pictures and scanned pages, for WhatsApp and Telegram</small></span><input type="checkbox" data-small><i aria-hidden="true"></i></label>
        <button type="button" class="dl-go" data-d="go">${icon('download', 20)}<span data-go>Download</span></button>
      </div>`;
    host.appendChild(back);
    const box = back.querySelector('.dl-box') as HTMLElement;
    const sum = box.querySelector('[data-sum]') as HTMLElement;
    const goText = box.querySelector('[data-go]') as HTMLElement;
    const pick = box.querySelector('.dl-pick') as HTMLElement | null;
    const seg = box.querySelector('.dl-seg') as HTMLElement | null;
    (box.querySelector('[data-title]') as HTMLElement).textContent = o.title;
    const smallBox = box.querySelector('[data-small]') as HTMLInputElement;
    try {
      smallBox.checked = localStorage.getItem(SMALL_KEY) === '1';
    } catch {
      /* no storage: off */
    }
    let from = 1, to = o.total;
    let mode = 'all';

    /** Change a line of text with a small slide (only when it really changes). */
    let quiet = false;
    const swap = (el: HTMLElement, t: string) => {
      if (el.textContent === t) return;
      el.textContent = t;
      if (quiet) return;
      el.classList.remove('tick');
      void el.offsetWidth;
      el.classList.add('tick');
    };
    const paint = () => {
      const n = to - from + 1;
      const pages = `${n} page${n === 1 ? '' : 's'}`;
      const sumText = !many ? '1 page' : mode === 'all' ? `All ${pages}` : mode === 'cur' ? `Page ${from} of ${o.total}` : from === to ? `Page ${from}` : `Pages ${from} – ${to}`;
      swap(sum, sumText);
      swap(goText, `Download · ${pages}`);
      if (seg) {
        const i = tabs.findIndex((t) => t[0] === mode);
        seg.style.setProperty('--i', String(i));
        seg.querySelectorAll<HTMLElement>('[data-m]').forEach((b) => {
          b.classList.toggle('on', b.dataset.m === mode);
          b.setAttribute('aria-checked', String(b.dataset.m === mode));
        });
      }
      box.classList.toggle('choosing', mode === 'range');
      showStack();
    };
    // The pages that go in: the first, the middle and the last as a small fanned stack (thumbnails are drawn once
    // and kept; a wheel turning fast only redraws the stack when it rests).
    const stack = box.querySelector('.dl-stack') as HTMLElement | null;
    let stackT = 0, stackKey = '';
    const showStack = () => {
      if (!stack || !o.pages) return;
      const nums = [...new Set([from, Math.round((from + to) / 2), to])];
      const key = nums.join();
      if (key === stackKey) return;
      stackKey = key;
      clearTimeout(stackT);
      stackT = window.setTimeout(async () => {
        const { makeThumb } = await import('./pagegrid');
        const urls = await Promise.all(nums.map((n) => (o.pages![n - 1] ? makeThumb(o.pages![n - 1]) : null)));
        if (key !== stackKey) return;
        const cards = nums.map((n, i) => ({ n, url: urls[i] }));
        const order = cards.length === 3 ? [cards[0], cards[2], cards[1]] : cards.length === 2 ? [cards[1], cards[0]] : cards;
        stack.style.setProperty('--k', String(cards.length));
        const first = !stack.childElementCount;
        stack.classList.toggle('first', first);
        // Old cards slide down and fade while the new ones rise in (a crossfade, never an empty flash).
        const old = [...stack.children].filter((c) => !c.classList.contains('out')) as HTMLElement[];
        old.forEach((c) => {
          c.classList.add('out');
          window.setTimeout(() => c.remove(), 240);
        });
        stack.append(
          ...order.map((c, i) => {
            const el = document.createElement('div');
            el.className = 'dl-card';
            el.dataset.pos = cards.length === 1 ? 'mid' : cards.length === 2 ? (i === 0 ? 'right' : 'left') : (['left', 'right', 'mid'] as const)[i];
            if (c.url) {
              const im = document.createElement('img');
              im.src = c.url;
              im.alt = '';
              el.appendChild(im);
            }
            const tag = document.createElement('span');
            tag.textContent = String(c.n);
            el.appendChild(tag);
            return el;
          }),
        );
      }, stack.childElementCount ? 260 : 0); // the first stack at once, so the window opens with its pages
    };
    const done = (v: PageRange | null) => {
      fadeOut(back, 220);
      resolve(v);
    };

    const noWheel: Wheel = { set: () => {} };
    /** A wheel turned: words change quietly, and a light tick is felt on phones that can (Android). */
    const wheelPaint = () => {
      quiet = true;
      paint();
      quiet = false;
      try {
        if (matchMedia('(pointer: coarse)').matches) navigator.vibrate?.(4);
      } catch {
        /* no vibration */
      }
    };
    const wFrom = pick
      ? makeWheel(box.querySelector('[data-w=from]') as HTMLElement, o.total, from, (v) => {
          from = v;
          if (to < from) {
            to = from;
            wTo.set(to);
          }
          mode = 'range';
          wheelPaint();
        })
      : noWheel;
    const wTo = pick
      ? makeWheel(box.querySelector('[data-w=to]') as HTMLElement, o.total, to, (v) => {
          to = v;
          if (from > to) {
            from = to;
            wFrom.set(from);
          }
          mode = 'range';
          wheelPaint();
        })
      : noWheel;
    paint();

    box.addEventListener('click', (e) => {
      const t = e.target as HTMLElement;
      const row = t.closest('.dl-seg [data-m]') as HTMLElement | null;
      if (row) {
        mode = row.dataset.m ?? 'all';
        if (mode === 'all') [from, to] = [1, o.total];
        else if (mode === 'cur') [from, to] = [o.current, o.current];
        if (mode !== 'range') {
          wFrom.set(from);
          wTo.set(to);
        }
        return paint();
      }
      const d = (t.closest('[data-d]') as HTMLElement | null)?.dataset.d;
      if (d === 'cancel') done(null);
      else if (d === 'go') {
        try {
          localStorage.setItem(SMALL_KEY, smallBox.checked ? '1' : '0');
        } catch {
          /* not remembered */
        }
        done({ from, to, small: smallBox.checked });
      }
    });
    back.addEventListener('pointerdown', (e) => {
      if (e.target === back) done(null);
    });
    box.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') done(null);
    });
  });
}

/**
 * Adding a PDF to a notebook that already has pages: where should its pages go? As its own notebook (its pages then
 * take the PDF's shape), at the end (after the last page, the usual choice for "the next chapter"), after the page
 * that is open, or at the start. Resolves with the page position to insert at, -1 for its own notebook, or null if
 * cancelled.
 */
export function askPdfPlace(host: HTMLElement, o: { current: number; total: number; name: string; ownFirst?: boolean }): Promise<number | null> {
  return new Promise((resolve) => {
    const back = document.createElement('div');
    back.className = 'sv-back dl-back';
    // -1: open the PDF as its own notebook, whose pages take the PDF's shape (each PDF page is a whole page)
    const rows: [string, string, number][] = [
      ['own', 'As its own notebook · pages exactly like the PDF', -1],
      ['end', `At the end · after page ${o.total}`, o.total],
      ...(o.current < o.total ? [['after', `After this page · page ${o.current}`, o.current] as [string, string, number]] : []),
      ['start', 'At the start · before page 1', 0],
    ];
    back.innerHTML = `
      <div class="dl-box" role="dialog" aria-label="Where to add the PDF">
        <header class="dl-head">
          <button type="button" class="dl-back-btn" data-d="cancel" aria-label="Back">${icon('prev', 22)}</button>
          <h3>Add PDF</h3>
          <span class="dl-sp"></span>
        </header>
        <p class="dl-note"></p>
        <div class="dl-rows">${rows.map(([k, l]) => `<button type="button" class="dl-row" data-m="${k}"><span>${l}</span><i>${icon('check', 20)}</i></button>`).join('')}</div>
        <button type="button" class="dl-go" data-d="go">${icon('plus', 20)}<span>Add pages</span></button>
      </div>`;
    (back.querySelector('.dl-note') as HTMLElement).textContent = `${o.name} · where should its pages go?`;
    host.appendChild(back);
    const box = back.querySelector('.dl-box') as HTMLElement;
    // the PDF's pages have another shape than this notebook's: its own notebook is the natural choice
    let mode = o.ownFirst ? 'own' : 'end';
    const paint = () => box.querySelectorAll<HTMLElement>('.dl-row').forEach((r) => r.classList.toggle('on', r.dataset.m === mode));
    const done = (v: number | null) => {
      fadeOut(back, 220);
      resolve(v);
    };
    paint();
    box.addEventListener('click', (e) => {
      const t = e.target as HTMLElement;
      const row = t.closest('.dl-row') as HTMLElement | null;
      if (row) {
        mode = row.dataset.m ?? 'end';
        return paint();
      }
      const d = (t.closest('[data-d]') as HTMLElement | null)?.dataset.d;
      if (d === 'cancel') done(null);
      else if (d === 'go') done(rows.find((r) => r[0] === mode)![2]);
    });
    back.addEventListener('pointerdown', (e) => {
      if (e.target === back) done(null);
    });
    box.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') done(null);
    });
    (box.querySelector('.dl-go') as HTMLElement).focus();
  });
}
