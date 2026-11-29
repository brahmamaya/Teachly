// The colour behind the app (html / body background and theme-color). iPadOS tints its status-bar strip from it and
// fades it into the app, so it must match what is at the top of the screen: My notebooks while it is open, else the
// board's page (a white colour behind a black board or library showed as a grey shade at the top).
const tones = new Map<'library' | 'board', string>();

/** Set (or with null clear) the colour of one layer; the library wins while it is open. */
export function setTone(layer: 'library' | 'board', color: string | null): void {
  if (color) tones.set(layer, color);
  else tones.delete(layer);
  const c = tones.get('library') ?? tones.get('board');
  if (!c) return;
  const root = document.documentElement;
  if (root.dataset.tone === c) return;
  root.dataset.tone = c;
  root.style.background = document.body.style.background = c;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', c);
}
