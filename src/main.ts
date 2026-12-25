import './polyfills';
import './styles.css';
import './ui/tokens.css';
import { App } from './ui/app';
import * as autosave from './io/autosave';
import { showUpdatePill } from './ui/updatepill';
import * as library from './io/library';
import * as page from './page';
import { store } from './store';
import { calmMotion, sleep, toast } from './ui/panel';
import { inputIdleFor, liteDevice } from './board';
import { imageCacheSize } from './renderer';
import './ui/install';
import { IS_PANE } from './pane';
import { startHangLog } from './hangs';

// Big classroom boards have slow graphics chips: drop costly glass blur there.
if (liteDevice()) document.documentElement.classList.add('lite');
// Android classroom panels: the touch frame covers the outer edge of the screen a little, so the toolbar keeps its
// buttons clear of that edge (the bar still reaches the edge).
if (/Android/i.test(navigator.userAgent) && Math.min(screen.width, screen.height) >= 700) document.documentElement.classList.add('board-panel');

// The second side of a split screen (ui/split.ts): no opening screen, and the first side's toolbar drives it.
if (IS_PANE) {
  // a reason the first side can show if this side fails to start (ui/split.ts)
  const note = (m: unknown) => ((window as unknown as { __teachlyBootError?: string }).__teachlyBootError ??= String(m).slice(0, 160));
  window.addEventListener('error', (e) => note(e.message));
  window.addEventListener('unhandledrejection', (e) => note((e.reason as Error)?.message ?? e.reason));
  document.documentElement.classList.add('pane');
  document.getElementById('splash')?.remove();
}
const root = document.getElementById('app')!;
startApp();

/** After the opening screen: the toolbar glides in from its edge of the screen (once, transform and opacity only).
 * Each half moves by itself and the move is added to where it already is: moving the wrapper instead would make it
 * the frame its halves are placed in, and they jumped off the screen for a moment. */
function arriveToolbar(): void {
  root.classList.remove('tb-wait');
  const halves = [...root.querySelectorAll<HTMLElement>('.toolbars > .toolbar')];
  const r = halves[0]?.getBoundingClientRect();
  if (!r || !halves[0].animate) return;
  const dy = r.top + r.height / 2 < innerHeight / 2 ? -14 : 14;
  const ease = 'cubic-bezier(0.2, 0.9, 0.3, 1)';
  for (const h of halves) {
    h.animate([{ translate: `0 ${dy}px` }, { translate: '0 0' }], { duration: 420, easing: ease, composite: 'add' });
    h.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 300, easing: 'ease-out' });
  }
}

/** Starts the app itself. */
function startApp(): void {
  if (document.getElementById('splash')) root.classList.add('starting');
  const app = new App(root);

  // Keep the opening screen up for 1.5 seconds from page start, and until the last notebook is there, then fade it out softly.
  const splash = document.getElementById('splash');
  // After an automatic refresh, skip the opening screen: straight back to work.
  let quick = false;
  try {
    quick = sessionStorage.getItem('teachly.quickStart') === '1';
    sessionStorage.removeItem('teachly.quickStart');
    if (sessionStorage.getItem('teachly.afterUpdate') === '1') {
      sessionStorage.removeItem('teachly.afterUpdate');
      window.setTimeout(() => toast('Physica Notes is up to date. Please open the file again.', 5000), 400);
    }
  } catch {
    /* ignore */
  }
  if (splash) {
    // (A big notebook takes an old board a few seconds: the board showed an empty page meanwhile, and what was written on
    // it went into another notebook. After 12 s the board shows, come what may.)
    void Promise.all([sleep(quick ? 0 : Math.max(0, 1500 - performance.now())), Promise.race([app.opened, sleep(12_000)])]).then(
      () => {
        // Start the fade on a fresh frame (never in the middle of the app's own start-up work), then remove it.
        // A round window opening from the middle where the device is quick and motion is on; a plain fade elsewhere.
        const reveal = !quick && !liteDevice() && !calmMotion() && 'registerProperty' in CSS;
        if (reveal) {
          root.classList.add('tb-wait'); // the toolbar comes in once, after the board shows
          // the window opens where the logo is, at the logo's size
          const lr = splash.querySelector('.sp-logo')?.getBoundingClientRect();
          if (lr?.width) {
            splash.style.setProperty('--sp-x', `${lr.left + lr.width / 2}px`);
            splash.style.setProperty('--sp-y', `${lr.top + lr.height / 2}px`);
            splash.style.setProperty('--sp-l', `${lr.width}px`);
          }
        }
        requestAnimationFrame(() => requestAnimationFrame(() => splash.classList.add(reveal ? 'reveal' : 'hide')));
        window.setTimeout(() => {
          splash.remove();
          // The small "Physica Notes" in the corner appears only now, so the
          // name never seems to jump from the middle to the corner.
          root.classList.remove('starting');
          if (reveal) arriveToolbar();
        }, reveal ? 800 : 650);
      },
    );
  }
  (window as unknown as { teachly: App }).teachly = app;
  // notes when the app stops answering, and what it was doing then (only on this device; see hangs.ts)
  startHangLog(() => app.board.busyInput || inputIdleFor() < 300);
  // Android app: the daily backup file in Downloads/Physica Notes (kept when the app is removed); only when the board
  // has been quiet for a while, never while the teacher writes.
  if ('TeachlyAndroid' in window && !IS_PANE)
    window.setTimeout(() => void import('./io/backup').then((m) => m.startAutoBackup(() => !app.board.busyInput && performance.now() - app.board.lastInput > 20000)), 20000);
  // A small handle for the browser checks in e2e/ (they must see the app's own objects, not new copies).
  (window as unknown as { __teachly: object }).__teachly = { store, autosave, library, page, showUpdatePill, pictures: imageCacheSize };

  // No service worker for the single-file version opened from a pen drive (file://).
  // (Nor inside the Android app, which carries its own files.)
  if ('serviceWorker' in navigator && !IS_PANE && import.meta.env.PROD && location.protocol.startsWith('http') && !('TeachlyAndroid' in window)) {
    window.addEventListener('load', () => {
      const hadController = !!navigator.serviceWorker.controller;
      navigator.serviceWorker
        .register('./sw.js', { updateViaCache: 'none' })
        .then((reg) => {
          // Look for a new version whenever the app comes back to the screen.
          document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && reg.update());
          // A board that is never put away still looks for a new version now and then.
          window.setInterval(() => void reg.update().catch(() => {}), 30 * 60 * 1000);
        })
        .catch(() => {
          /* offline support unavailable */
        });
      // A new version took over. Right after opening, reload at once; in the
      // middle of a lesson, wait until the teacher comes back to the app
      // (the board is autosaved by then) so nothing is interrupted.
      let pending = false;
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (!hadController || pending) return;
        pending = true;
        if (performance.now() < 10_000) window.location.reload();
        else showUpdatePill();
      });
      document.addEventListener('visibilitychange', () => {
        if (pending && document.visibilityState === 'visible') window.location.reload();
      });
    });
  }
}

// Prevent browser gestures (pinch-zoom of the page, pull-to-refresh) on touch boards.
document.addEventListener('gesturestart', (e) => e.preventDefault());
document.addEventListener('touchmove', (e) => {
  if ((e.target as HTMLElement).closest('.board')) e.preventDefault();
}, { passive: false });
