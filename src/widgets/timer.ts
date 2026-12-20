import { icon } from '../ui/icons';
import { beep, fadeOut, makeDraggable } from '../ui/panel';

// Timer (owner, 20 Dec: "timer ko v redesign karo … kuch function idhar udhar na ho"): a floating glass card with a
// big ring. Everything the old timer did is here (1 / 2 / 5 / 10 min, Start / Pause / Resume, Reset, amber in the
// last 10 seconds, a ring and glow when time is up, a small pill while students work, drag anywhere, close), plus:
// any time set with − / + or typed, +30 s while it runs, a stopwatch that counts up, and a Big size for the class
// board. Only the numbers and the ring change while it runs (cheap: no layout, a few updates a second).

const PRESETS: [number, string][] = [
  [30, '30 s'],
  [60, '1 min'],
  [120, '2 min'],
  [300, '5 min'],
  [600, '10 min'],
  [900, '15 min'],
];
const R = 92;
const C = 2 * Math.PI * R;
const KEY = 'teachly.timer';

let el: HTMLElement | null = null;

/** m:ss (or h:mm:ss) for a number of milliseconds, rounded up while counting down. */
function fmt(ms: number, up = false): string {
  const s = Math.max(0, up ? Math.floor(ms / 1000) : Math.ceil(ms / 1000));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}` : `${m}:${String(r).padStart(2, '0')}`;
}

function remembered(): { total: number; mode: 'down' | 'up'; size: 'normal' | 'big' } {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    return { total: Math.max(5_000, Math.min(99 * 60_000, Number(v.total) || 60_000)), mode: v.mode === 'up' ? 'up' : 'down', size: v.size === 'big' ? 'big' : 'normal' };
  } catch {
    return { total: 60_000, mode: 'down', size: 'normal' };
  }
}

export function openTimer(host: HTMLElement): void {
  if (el) {
    const old = el;
    el = null;
    old.dispatchEvent(new Event('tm-stop'));
    fadeOut(old, 150);
    return;
  }
  const mem = remembered();
  let mode = mem.mode;
  /** the time the teacher chose (Reset goes back to it) and the full ring of this run (+30 s makes it longer) */
  let set = mem.total;
  let total = set;
  let started = false;
  /** count down: time left; stopwatch: time gone */
  let left = mode === 'down' ? total : 0;
  let endAt = 0;
  let startAt = 0;
  let running = false;
  let done = false;
  let tick = 0;

  const card = document.createElement('section');
  card.className = `tmr ${mem.size === 'big' ? 'big' : ''}`;
  card.setAttribute('aria-label', 'Timer');
  card.innerHTML = `
    <header class="tm-head">
      <span class="tm-seg" role="group" aria-label="Kind">
        <button data-mode="down" title="Count down from a time">${icon('timer', 15)}<span>Timer</span></button>
        <button data-mode="up" title="Count up: how long it takes">${icon('clock', 15)}<span>Stopwatch</span></button>
      </span>
      <button class="tm-icon" data-a="big" title="Bigger for the class" aria-label="Bigger for the class">${icon('fit', 16)}</button>
      <button class="tm-icon" data-a="mini" title="Make small" aria-label="Make small"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M5 12h14"/></svg></button>
      <button class="tm-icon" data-a="close" title="Close" aria-label="Close">${icon('close', 16)}</button>
    </header>
    <div class="tm-ring" data-a="expand">
      <svg viewBox="0 0 220 220" aria-hidden="true">
        <circle class="tm-track" cx="110" cy="110" r="${R}"/>
        <circle class="tm-prog" cx="110" cy="110" r="${R}" stroke-dasharray="${C}" stroke-dashoffset="0" transform="rotate(-90 110 110)"/>
      </svg>
      <div class="tm-time" data-t role="timer" aria-live="off">1:00</div>
      <div class="tm-sub" data-s>Ready</div>
    </div>
    <div class="tm-set" data-set>
      <button class="tm-step" data-adj="-30" aria-label="30 seconds less">−</button>
      <label class="tm-num"><input data-min inputmode="numeric" maxlength="2" aria-label="Minutes"><small>min</small></label>
      <span class="tm-colon">:</span>
      <label class="tm-num"><input data-sec inputmode="numeric" maxlength="2" aria-label="Seconds"><small>sec</small></label>
      <button class="tm-step" data-adj="30" aria-label="30 seconds more">+</button>
    </div>
    <div class="tm-presets">${PRESETS.map(([s, n]) => `<button class="tm-chip" data-p="${s}">${n}</button>`).join('')}</div>
    <div class="tm-ctrl">
      <button class="tm-reset" data-a="reset">Reset</button>
      <button class="tm-go" data-a="go"><span data-go>Start</span></button>
      <button class="tm-more" data-adj="30" title="30 seconds more" aria-label="30 seconds more">+30 s</button>
    </div>`;
  host.appendChild(card);
  el = card;
  const W = mem.size === 'big' ? 520 : 316;
  card.style.left = `${Math.max(12, window.innerWidth / 2 - W / 2)}px`;
  card.style.top = `${Math.max(12, window.innerHeight / 2 - (mem.size === 'big' ? 360 : 280))}px`;
  makeDraggable(card, card.querySelector('.tm-head') as HTMLElement);
  makeDraggable(card, card.querySelector('.tm-ring') as HTMLElement);

  const $ = <T extends HTMLElement>(q: string) => card.querySelector(q) as T;
  const timeEl = $('[data-t]'), subEl = $('[data-s]'), goEl = $('[data-go]');
  const prog = card.querySelector('.tm-prog') as SVGCircleElement;
  const minIn = $<HTMLInputElement>('[data-min]'), secIn = $<HTMLInputElement>('[data-sec]');

  const remember = () => {
    try {
      localStorage.setItem(KEY, JSON.stringify({ total: set, mode, size: card.classList.contains('big') ? 'big' : 'normal' }));
    } catch {
      /* ignore */
    }
  };
  const fresh = () => !running && !done && !started;
  let shown = '';
  const render = () => {
    if (running) left = mode === 'down' ? Math.max(0, endAt - performance.now()) : performance.now() - startAt;
    const txt = fmt(left, mode === 'up');
    if (txt !== shown) {
      shown = txt;
      timeEl.textContent = txt;
      timeEl.dataset.len = String(txt.length);
    }
    // count down: the ring empties; stopwatch: it fills once a minute
    const f = mode === 'down' ? (total ? left / total : 0) : (left % 60_000) / 60_000;
    prog.style.strokeDashoffset = String(C * (1 - f));
    card.classList.toggle('warn', mode === 'down' && running && left <= 10_000 && left > 0);
    card.classList.toggle('done', done);
    card.classList.toggle('running', running);
    card.dataset.mode = mode;
    card.dataset.fresh = String(fresh());
    subEl.textContent = done ? "Time's up!" : running ? (mode === 'down' ? 'Answer now' : 'Counting') : fresh() ? 'Ready' : 'Paused';
    goEl.textContent = running ? 'Pause' : fresh() || done ? 'Start' : 'Resume';
    card.querySelectorAll<HTMLElement>('[data-mode]').forEach((b) => b.classList.toggle('on', b.dataset.mode === mode));
    card.querySelectorAll<HTMLElement>('[data-p]').forEach((b) => b.classList.toggle('on', Number(b.dataset.p) * 1000 === set));
    if (document.activeElement !== minIn && document.activeElement !== secIn) {
      const s = Math.round(set / 1000);
      minIn.value = String(Math.floor(s / 60));
      secIn.value = String(s % 60).padStart(2, '0');
    }
    if (mode === 'down' && running && left <= 0) {
      running = false;
      done = true;
      clearInterval(tick);
      render();
      beep(880, 240, 4);
    }
  };
  const stop = () => {
    running = false;
    clearInterval(tick);
  };
  const setTotal = (ms: number) => {
    stop();
    done = false;
    started = false;
    set = total = Math.max(5_000, Math.min(99 * 60_000, ms));
    left = mode === 'down' ? total : 0;
    remember();
    render();
  };
  const typed = () => {
    const m = Math.max(0, Math.min(99, parseInt(minIn.value, 10) || 0)), s = Math.max(0, Math.min(59, parseInt(secIn.value, 10) || 0));
    if (m * 60 + s > 0) setTotal((m * 60 + s) * 1000);
  };
  for (const inp of [minIn, secIn]) {
    inp.addEventListener('focus', () => inp.select());
    inp.addEventListener('change', typed);
    inp.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        typed();
        inp.blur();
      }
    });
  }
  card.addEventListener('tm-stop', stop);

  // Dragging the ring must not count as a tap on it.
  let downAt: [number, number] = [0, 0];
  card.addEventListener('pointerdown', (e) => (downAt = [e.clientX, e.clientY]));
  card.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest('[data-a],[data-p],[data-adj],[data-mode]') as HTMLElement | null;
    if (!b) return;
    const a = b.dataset.a;
    if (a === 'close') {
      stop();
      el = null;
      fadeOut(card, 150);
      return;
    }
    if (a === 'mini') return void card.classList.add('mini');
    if (a === 'big') {
      card.classList.toggle('big');
      // keep it on the screen at its new size
      const r = card.getBoundingClientRect();
      const k = r.width / card.offsetWidth || 1;
      card.style.left = `${Math.max(8, Math.min(window.innerWidth - r.width - 8, r.left)) / k}px`;
      card.style.top = `${Math.max(8, Math.min(window.innerHeight - r.height - 8, r.top)) / k}px`;
      return remember();
    }
    if (a === 'expand') {
      if (Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]) < 6) card.classList.remove('mini');
      return;
    }
    if (b.dataset.mode) {
      if (b.dataset.mode === mode) return;
      stop();
      done = false;
      started = false;
      mode = b.dataset.mode as 'down' | 'up';
      total = set;
      left = mode === 'down' ? total : 0;
      remember();
      return render();
    }
    if (b.dataset.p) return setTotal(Number(b.dataset.p) * 1000);
    if (b.dataset.adj) {
      const d = Number(b.dataset.adj) * 1000;
      if (mode === 'down' && running) {
        endAt = Math.max(performance.now() + 1000, endAt + d);
        total = Math.max(total, endAt - performance.now());
      } else if (mode === 'down' && done) {
        // time was up: +30 s starts it again for 30 seconds
        done = false;
        total = left = Math.max(5_000, d);
        endAt = performance.now() + left;
        running = true;
        clearInterval(tick);
        tick = window.setInterval(render, 200);
      } else if (started && mode === 'down') {
        // paused: more (or less) time for this run
        left = Math.max(1000, left + d);
        total = Math.max(total, left);
      } else setTotal(set + d);
      return render();
    }
    if (a === 'reset') {
      stop();
      done = false;
      started = false;
      total = set;
      left = mode === 'down' ? total : 0;
      return render();
    }
    if (a === 'go') {
      if (running) stop();
      else {
        if (mode === 'down') {
          if (done || left <= 0) {
            done = false;
            total = left = set;
          }
          endAt = performance.now() + left;
        } else startAt = performance.now() - left;
        running = true;
        started = true;
        clearInterval(tick);
        tick = window.setInterval(render, 200);
      }
      render();
    }
  });
  render();
}
