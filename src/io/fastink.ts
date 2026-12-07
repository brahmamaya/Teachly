// Fast ink (Android app only): Android draws the line being written on top of the page, one or two frames sooner than
// the page can (android/src/.../FastInk.java). The page decides what writes: it tells Android when a touch writes
// (start) and when its finished line is on screen (end). Off in a browser, and in Menu ▸ Settings ▸ Fast ink.
import { store } from '../store';

type Bridge = { inkStart?(x: number, y: number, w: number, c: string): void; inkEnd?(x: number, y: number): void; inkOn?(on: boolean): void };
const bridge = (): Bridge | undefined => (window as unknown as { TeachlyAndroid?: Bridge }).TeachlyAndroid;

/** This app can draw fast ink (an Android app new enough to have it). */
export const hasFastInk = (): boolean => typeof bridge()?.inkStart === 'function';

/** The touch that went down at (cx, cy) (CSS pixels in the window) writes: Android draws it from now on. */
export function fastInkStart(cx: number, cy: number, width: number, color: string): boolean {
  const b = bridge();
  if (!b?.inkStart || store.settings.fastInk === false || !/^#[0-9a-f]{6}$/i.test(color)) return false;
  const d = devicePixelRatio || 1;
  b.inkStart(cx * d, cy * d, Math.max(1, width * d), color);
  return true;
}

/** The page shows the finished line (or dropped it): Android's copy goes, a moment later so nothing blinks. */
export function fastInkEnd(cx: number, cy: number, now = false): void {
  const b = bridge();
  if (!b?.inkEnd) return;
  const d = devicePixelRatio || 1;
  const go = () => b.inkEnd!(cx * d, cy * d);
  if (now) go();
  else requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(go, 60)));
}

/** Settings switch changed. */
export function fastInkOn(on: boolean): void {
  bridge()?.inkOn?.(on);
}
