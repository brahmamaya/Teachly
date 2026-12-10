import type { Board, Ptr } from '../board';
import { drawBackground, drawEls, setAssetLoadCallback, setLazyImageLoader } from '../renderer';
import { pageRect, store } from '../store';
import type { BgPattern, El, Rect } from '../types';
import { toast } from './panel';

// Class screen: a second window for the projector / TV / big board. The class sees only the page (what the teacher
// is looking at, without toolbars or menus) while the teacher keeps every tool on their own screen. The two windows
// talk over a BroadcastChannel on this device only; nothing leaves the device.
// Cheap on purpose: the page goes across only when it changes (not per pointer move); while the pen writes, its
// points are batched and sent once per frame so the class sees the writing live.

const CHANNEL = 'teachly-class';
const URL_FLAG = 'class';

/** This copy of the app is the class screen window. */
export const IS_CLASS_SCREEN = (() => {
  try {
    return new URLSearchParams(location.search).get(URL_FLAG) === '1';
  } catch {
    return false;
  }
})();

type PageMsg = { t: 'page'; id: string; bg: string; pattern: BgPattern; els: El[]; rect: Rect | null };
type CamMsg = { t: 'cam'; view: Rect };
type InkMsg = { t: 'ink'; strokes: { id: number; k: 'd' | 'm' | 'u'; pts: number[] }[]; color: string; size: number; laser: string | null; stay: number };
type Msg = PageMsg | CamMsg | InkMsg | { t: 'hello' } | { t: 'bye' };

let win: Window | null = null;
let chan: BroadcastChannel | null = null;
let stop: (() => void) | null = null;

/** Is the class screen window open (teacher side)? */
export const classScreenOpen = (): boolean => !!win && !win.closed;

/** Where to open the window: on the other screen when the browser can tell (Chrome on a laptop with a projector). */
async function placeOnOtherScreen(): Promise<string> {
  const base = 'popup,width=1280,height=720';
  const w = window as Window & { getScreenDetails?: () => Promise<{ screens: { isPrimary: boolean; availLeft: number; availTop: number; availWidth: number; availHeight: number }[]; currentScreen: unknown }> };
  const scr = screen as Screen & { isExtended?: boolean };
  if (!scr.isExtended || !w.getScreenDetails) return base;
  try {
    const d = await w.getScreenDetails();
    const other = d.screens.find((s) => s !== d.currentScreen);
    if (!other) return base;
    return `popup,left=${other.availLeft},top=${other.availTop},width=${other.availWidth},height=${other.availHeight}`;
  } catch {
    return base;
  }
}

/** Teacher side: open (or close) the class screen window and keep it in step with the board. */
export async function toggleClassScreen(board: Board): Promise<void> {
  if (classScreenOpen()) return closeClassScreen();
  const url = `${location.pathname}?${URL_FLAG}=1`;
  win = window.open(url, 'teachly-class', await placeOnOtherScreen());
  if (!win) {
    toast('Allow pop-up windows for this site, then tap Class screen again', 5000);
    return;
  }
  chan = new BroadcastChannel(CHANNEL);
  let pageT = 0, camRaf = 0, inkRaf = 0;
  let pending: InkMsg['strokes'] = [];
  const sendPage = () => {
    pageT = 0;
    const p = store.page;
    chan?.postMessage({ t: 'page', id: p.id, bg: p.bg, pattern: p.pattern, els: p.els, rect: pageRect(p) } satisfies PageMsg);
  };
  // trailing: many quick changes (an eraser stroke) go across as one
  const pageSoon = () => {
    if (!pageT) pageT = window.setTimeout(sendPage, 90);
  };
  const sendCam = () => {
    camRaf = 0;
    chan?.postMessage({ t: 'cam', view: board.viewRect() } satisfies CamMsg);
  };
  const camSoon = () => {
    if (!camRaf) camRaf = requestAnimationFrame(sendCam);
  };
  const sendInk = () => {
    inkRaf = 0;
    if (!pending.length) return;
    const t = store.tool;
    const laser = t.tool === 'laser' ? t.laserColor : null;
    const pen = t.tool === 'pen' || t.tool === 'laser';
    if (pen) chan?.postMessage({ t: 'ink', strokes: pending, color: t.tool === 'pen' ? t.color : t.laserColor, size: t.size, laser, stay: Math.max(0.2, t.laserStay ?? 0.8) * 1000 } satisfies InkMsg);
    pending = [];
  };
  board.inkTap = (k: 'd' | 'm' | 'u', p: Ptr) => {
    const pts: number[] = [];
    if (k === 'm' && p.samples.length) for (const [x, y] of p.samples) pts.push(Math.round(x * 10) / 10, Math.round(y * 10) / 10);
    else pts.push(p.x, p.y);
    pending.push({ id: p.id, k, pts });
    if (!inkRaf) inkRaf = requestAnimationFrame(sendInk);
  };
  const offs = [store.on('doc', pageSoon), store.on('page', () => (sendPage(), sendCam())), store.on('camera', camSoon)];
  chan.onmessage = (e: MessageEvent<Msg>) => {
    if (e.data.t === 'hello') {
      sendPage();
      sendCam();
    } else if (e.data.t === 'bye') closeClassScreen(true);
  };
  // the window closed by the teacher (its own × button): stop sending
  const watch = window.setInterval(() => win?.closed && closeClassScreen(true), 1500);
  stop = () => {
    offs.forEach((f) => f());
    clearInterval(watch);
    clearTimeout(pageT);
    cancelAnimationFrame(camRaf);
    cancelAnimationFrame(inkRaf);
    board.inkTap = null;
    chan?.close();
    chan = null;
  };
  toast('Class screen opened. Move that window to the projector or TV and tap it for full screen.', 6000);
}

/** Teacher side: stop the class screen (and close its window unless it is already gone). */
export function closeClassScreen(gone = false): void {
  stop?.();
  stop = null;
  if (!gone && win && !win.closed) win.close();
  win = null;
}

/** Class screen side: show the teacher's page, full window, nothing else. */
export function runClassScreen(root: HTMLElement): void {
  document.title = 'Physica Notes · Class screen';
  document.getElementById('splash')?.remove();
  document.documentElement.classList.add('class-screen');
  root.innerHTML = `<canvas class="cs-canvas"></canvas><div class="cs-wait">Waiting for the teacher's board…</div><div class="cs-tip">Tap for full screen</div>`;
  const canvas = root.querySelector('canvas') as HTMLCanvasElement;
  const wait = root.querySelector('.cs-wait') as HTMLElement;
  const tip = root.querySelector('.cs-tip') as HTMLElement;
  const ctx = canvas.getContext('2d')!;
  let page: PageMsg | null = null;
  let view: Rect | null = null;
  // live strokes: pointer id → points; laser trails fade a little after they end
  const live = new Map<number, { pts: number[]; color: string; size: number; laser: boolean; stay: number; end: number }>();
  let raf = 0;

  setLazyImageLoader((src, early) => (src.startsWith('asset:') ? import('../io/assets').then((m) => m.assetURL(src)) : import('../io/pdfpages').then((m) => m.pageURL(src, early))));
  setAssetLoadCallback(() => draw());

  const draw = () => {
    if (!raf) raf = requestAnimationFrame(paint);
  };
  const paint = () => {
    raf = 0;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = window.innerWidth, h = window.innerHeight;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (!page) {
      ctx.fillStyle = '#111';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      return;
    }
    // the teacher's view fitted into this window (letterboxed), so the class sees what the teacher sees
    const v = view ?? page.rect ?? { x: 0, y: 0, w: 1600, h: 900 };
    const z = Math.min(canvas.width / v.w, canvas.height / v.h);
    const cam = { x: v.x - (canvas.width / z - v.w) / 2, y: v.y - (canvas.height / z - v.h) / 2, z };
    drawBackground(ctx, page.bg, page.pattern, cam, canvas.width, canvas.height, page.rect ?? undefined);
    ctx.setTransform(z, 0, 0, z, -cam.x * z, -cam.y * z);
    const vis = { x: cam.x, y: cam.y, w: canvas.width / z, h: canvas.height / z };
    drawEls(ctx, page.els, vis);
    // live writing on top
    const now = performance.now();
    let fading = false;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const [id, s] of live) {
      let a = 1;
      if (s.end) {
        // a pen stroke stays until the page arrives with it (1.2 s at most); a laser line stays, then fades
        const since = now - s.end, hold = s.laser ? s.stay : 1200, fade = s.laser ? 700 : 0;
        if (since > hold + fade) {
          live.delete(id);
          continue;
        }
        if (since > hold) a = 1 - (since - hold) / fade;
        fading = true;
      }
      ctx.globalAlpha = a;
      ctx.strokeStyle = s.color;
      ctx.lineWidth = s.laser ? 6 / z * dpr : Math.max(1, s.size);
      const p = s.pts;
      ctx.beginPath();
      ctx.moveTo(p[0], p[1]);
      if (p.length === 2) ctx.lineTo(p[0] + 0.01, p[1]);
      for (let i = 2; i < p.length; i += 2) ctx.lineTo(p[i], p[i + 1]);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    if (fading) draw();
  };

  const chan = new BroadcastChannel(CHANNEL);
  chan.onmessage = (e: MessageEvent<Msg>) => {
    const m = e.data;
    if (m.t === 'page') {
      const newPage = page?.id !== m.id;
      page = m;
      wait.hidden = true;
      // the finished stroke is now part of the page: drop its live copy
      for (const [id, s] of live) if (s.end && !s.laser) live.delete(id);
      if (newPage) live.clear();
    } else if (m.t === 'cam') view = m.view;
    else if (m.t === 'ink') {
      for (const s of m.strokes) {
        if (s.k === 'd') live.set(s.id, { pts: s.pts.slice(), color: m.laser ?? m.color, size: m.size, laser: !!m.laser, stay: m.stay, end: 0 });
        else {
          const cur = live.get(s.id);
          if (!cur) continue;
          cur.pts.push(...s.pts);
          if (s.k === 'u') cur.end = performance.now();
        }
      }
    } else return;
    draw();
  };
  chan.postMessage({ t: 'hello' } satisfies Msg);
  window.addEventListener('beforeunload', () => chan.postMessage({ t: 'bye' } satisfies Msg));
  window.addEventListener('resize', draw);
  root.addEventListener('click', () => {
    if (!document.fullscreenElement) void document.documentElement.requestFullscreen?.().catch(() => undefined);
  });
  document.addEventListener('fullscreenchange', () => (tip.hidden = !!document.fullscreenElement));
  draw();
}
