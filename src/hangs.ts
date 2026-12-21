// Hang recorder (owner, 21 Dec 2026: boards still freeze, but never on our test machines). Notes every moment the app
// stops answering for a while, and what the app was doing then (saving, backup, PDF pages, reading handwriting...).
// Costs nothing while things run well: the browser reports long tasks itself, and a 1 s timer notices a full stall.
// Kept only on this device (the last 20, in this browser's storage); shown on the Check writing speed card.

export interface Hang {
  /** when it began (ms since 1970) */
  at: number;
  /** how long nothing answered (ms) */
  ms: number;
  /** the work that was running */
  during: string[];
  /** the teacher was writing at that moment */
  writing: boolean;
  /** memory used by the page then (MB), where the browser tells it */
  mb?: number;
}

const KEY = 'pn.hangs';
const LONG = 250;
/** Work started lately: label, start and end (performance.now() times; no end while it runs). */
const spans: { label: string; from: number; to?: number }[] = [];
let writingNow: () => boolean = () => false;
let list: Hang[] = [];

/** Runs `work`, marked as `label` while it lasts, so a hang during it names it. */
export async function doing<T>(label: string, work: () => Promise<T>): Promise<T> {
  const span: (typeof spans)[number] = { label, from: performance.now() };
  spans.push(span);
  // (a hang is reported only after it ends, so finished work is kept for a minute to be named)
  while (spans.length > 60 || (spans[0]?.to !== undefined && performance.now() - spans[0].to > 60_000)) spans.shift();
  try {
    return await work();
  } finally {
    span.to = performance.now();
  }
}

/** `from`: when it began, in performance.now() time. */
function note(from: number, ms: number): void {
  const at = Date.now() - (performance.now() - from);
  const during = [...new Set(spans.filter((x) => x.from < from + ms && (x.to === undefined || x.to > from)).map((x) => x.label))];
  const mem = (performance as Performance & { memory?: { usedJSHeapSize: number } }).memory;
  // the same stall can be seen by both watchers: keep the longer one
  const prev = list[0];
  if (prev && Math.abs(prev.at - at) < 1500) {
    prev.ms = Math.max(prev.ms, ms);
  } else {
    list.unshift({ at, ms, during, writing: writingNow(), mb: mem ? Math.round(mem.usedJSHeapSize / 1048576) : undefined });
    list.length = Math.min(list.length, 20);
  }
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    /* storage full or blocked: the list still shows until the app closes */
  }
}

/** Starts watching (once, at start-up). `writing` says whether a pen or finger is on the board. */
export function startHangLog(writing: () => boolean): void {
  writingNow = writing;
  try {
    list = JSON.parse(localStorage.getItem(KEY) || '[]') as Hang[];
  } catch {
    list = [];
  }
  try {
    new PerformanceObserver((l) => {
      for (const e of l.getEntries()) if (e.duration >= LONG) note(e.startTime, Math.round(e.duration));
    }).observe({ type: 'longtask', buffered: true });
  } catch {
    /* this browser does not report long tasks: the timer below still catches full stalls */
  }
  let last = performance.now();
  window.setInterval(() => {
    const now = performance.now();
    // a 1 s timer that fires late means nothing ran in between (only while the app is on screen)
    if (now - last > 2000 && document.visibilityState === 'visible') note(last + 1000, Math.round(now - last - 1000));
    last = now;
  }, 1000);
  document.addEventListener('visibilitychange', () => (last = performance.now()));
}

/** The recorded hangs, newest first. */
export function hangs(): Hang[] {
  return list;
}

/** Forget them (after the teacher has shown them). */
export function clearHangs(): void {
  list = [];
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* nothing to do */
  }
}
