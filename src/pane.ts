// Split screen: the second side is a second copy of the app in a frame (started with ?pane=b). It has its own
// notebook, page, place and undo; the first copy's toolbar drives it while it is the side last touched (ui/split.ts).
// This file is what that second copy needs to know about itself.
import type { Doc } from './types';

/** This copy of the app is the second side of a split screen. */
export const IS_PANE = (() => {
  try {
    return new URLSearchParams(location.search).get('pane') === 'b';
  } catch {
    return false;
  }
})();

/** A storage key of its own for the second side (its last notebook and place), the first side's key otherwise. */
export const paneKey = (k: string): string => (IS_PANE ? `${k}.b` : k);

/** What each side can ask of the other (set on the window by the side that offers it). */
export interface SplitHost {
  /** The notebook open on the other side (one notebook is never open on both sides). */
  otherId(from: 'a' | 'b'): string | undefined;
  /** The other side's notebooks whose last writing is not on the device yet (`unsaved` in io/library.ts): opened here they must have it. */
  unsaved(from: 'a' | 'b'): Map<string, Doc> | undefined;
  close(): void;
  /** Do a menu action on the side in use, when that is the second side (true: done there). */
  actOnSideInUse(name: string): boolean;
}
/** The split screen controller of the first side (reachable from both sides; null when there is no split). */
export function splitHost(): SplitHost | null {
  try {
    const w = (IS_PANE ? window.parent : window) as unknown as { __teachlySplit?: SplitHost };
    return w.__teachlySplit ?? null;
  } catch {
    return null;
  }
}
