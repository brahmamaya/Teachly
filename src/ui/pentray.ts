import type { PenKind } from '../types';

// The pen tray: dark round pens lying in a grey strip, tip to the right (only the front part shows, cut square at the
// back), each with its tip or band in the pen's own colour. Pure SVG: sharp at every zoom and screen, nothing downloaded.

/** Shared gradients for the round, lit look (one hidden svg at the top of the tray). */
export const PEN_DEFS = `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>
  <linearGradient id="pb-bar" x1="0" x2="1"><stop offset="0" stop-color="#050506"/><stop offset=".18" stop-color="#2b2c30"/><stop offset=".34" stop-color="#5c5e65"/><stop offset=".44" stop-color="#2a2b2f"/><stop offset=".8" stop-color="#121214"/><stop offset="1" stop-color="#000"/></linearGradient>
  <linearGradient id="pb-chrome" x1="0" x2="1"><stop offset="0" stop-color="#4b4e55"/><stop offset=".25" stop-color="#c9ccd2"/><stop offset=".42" stop-color="#fff"/><stop offset=".62" stop-color="#9da0a8"/><stop offset="1" stop-color="#3d4046"/></linearGradient>
  <linearGradient id="pb-gold" x1="0" x2="1"><stop offset="0" stop-color="#7a5a1c"/><stop offset=".3" stop-color="#e8c675"/><stop offset=".45" stop-color="#fff4cf"/><stop offset=".7" stop-color="#c79a3c"/><stop offset="1" stop-color="#6b4c14"/></linearGradient>
  <linearGradient id="pb-wood" x1="0" x2="1"><stop offset="0" stop-color="#9c6b3c"/><stop offset=".35" stop-color="#f1cf9e"/><stop offset=".6" stop-color="#e0b47a"/><stop offset="1" stop-color="#8a5a2e"/></linearGradient>
  <linearGradient id="pb-shine" x1="0" x2="1"><stop offset="0" stop-color="#000" stop-opacity=".5"/><stop offset=".3" stop-color="#fff" stop-opacity=".45"/><stop offset=".5" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".5"/></linearGradient>
</defs></svg>`;

// Each pen is drawn standing tip up in a 22 x 100 box, then turned to lie tip right.
/** The dark barrel from height y down. */
const bar = (y: number) => `<rect x="3" y="${y}" width="16" height="${100 - y}" fill="url(#pb-bar)"/>`;
/** A ring round the barrel (a colour or a metal), with the round shine. */
const ring = (y: number, h: number, c: string) => `<rect x="3" y="${y}" width="16" height="${h}" fill="${c}" stroke="#fff" stroke-opacity=".22" stroke-width=".4"/><rect x="3" y="${y}" width="16" height="${h}" fill="url(#pb-shine)"/>`;
/** A shape in the pen colour with a faint light edge, so black ink still shows on the dark strip. */
const tint = (d: string, c: string, o = 1) => `<path d="${d}" fill="${c}" fill-opacity="${o}" stroke="#fff" stroke-opacity=".28" stroke-width=".5"/><path d="${d}" fill="url(#pb-shine)"/>`;

const PENS: Record<PenKind, (c: string) => string> = {
  pen: (c) => `${bar(34)}${ring(34, 2, 'url(#pb-chrome)')}<path d="M4 34 L9.6 9 Q11 5 12.4 9 L18 34Z" fill="url(#pb-bar)"/><path d="M8.4 14 L9.6 9 Q11 5 12.4 9 L13.6 14Z" fill="url(#pb-chrome)"/><circle cx="11" cy="5.4" r="1.5" fill="${c}"/>${ring(50, 3, c)}`,
  fineliner: (c) => `${bar(36)}<path d="M3 36 C3 31 8 26 8.5 24 H13.5 C14 26 19 31 19 36Z" fill="url(#pb-bar)"/><rect x="9" y="14" width="4" height="10.5" fill="url(#pb-chrome)"/><rect x="10.2" y="6" width="1.6" height="8.5" rx=".6" fill="${c}" stroke="#fff" stroke-opacity=".35" stroke-width=".4"/>${ring(52, 4, c)}`,
  pencil: (c) => `${tint('M3 36 V100 H19 V36Z', c)}<path d="M3 36 L11 8 L19 36Z" fill="url(#pb-wood)"/>${tint('M8.6 16.4 L11 8 L13.4 16.4Z', c)}<path d="M3 36 l2.7-2 2.6 2 2.7-2 2.6 2 2.7-2 2.7 2Z" fill="${c}"/>`,
  crayon: (c) => `${tint('M4 38 L7.5 14 Q11 6 14.5 14 L18 38Z', c)}${bar(38)}${ring(40, 2, c)}${ring(60, 2, c)}<rect x="3" y="44" width="16" height="14" fill="${c}" fill-opacity=".9"/><rect x="3" y="44" width="16" height="14" fill="url(#pb-shine)"/>`,
  marker: (c) => `${bar(36)}<path d="M3 36 C3 31 6 27 6.5 25 H15.5 C16 27 19 31 19 36Z" fill="url(#pb-bar)"/>${tint('M7.2 25 V13 L14.8 8 V25Z', c)}${ring(52, 6, c)}`,
  fountain: (c) => `${bar(38)}${ring(38, 2, 'url(#pb-gold)')}<path d="M4.5 38 C5 27 8.5 16 11 4 C13.5 16 17 27 17.5 38Z" fill="url(#pb-gold)"/><path d="M11 7 V24" stroke="#3b2a0c" stroke-width=".6"/><circle cx="11" cy="25.4" r="1.2" fill="#3b2a0c"/><path d="M10 5.5 L11 4 L12 5.5Z" fill="${c}"/>${ring(54, 2, 'url(#pb-gold)')}`,
  watercolor: (c) => `${bar(40)}<path d="M3 40 C3 34 7 28 7.5 26 H14.5 C15 28 19 34 19 40Z" fill="url(#pb-bar)"/><rect x="7.2" y="22" width="7.6" height="5" fill="url(#pb-chrome)"/>${tint('M7.8 22.5 C7.8 15 10 9 11 4 C12 9 14.2 15 14.2 22.5Z', c)}${ring(56, 3, c)}`,
  brush: (c) => `${bar(42)}<rect x="6" y="26" width="10" height="17" rx="1" fill="url(#pb-chrome)"/><path d="M6 31h10M6 35h10" stroke="#000" stroke-opacity=".25" stroke-width=".7"/>${tint('M6.5 26.5 C6 17 9 9 11 4.5 C13 9 16 17 15.5 26.5Z', c)}`,
  inkbrush: (c) => `<rect x="5" y="34" width="12" height="66" fill="url(#pb-wood)"/><path d="M5 58h12M5 82h12" stroke="#6b4423" stroke-opacity=".7" stroke-width="1.2"/><rect x="5" y="34" width="12" height="66" fill="url(#pb-shine)" opacity=".5"/><rect x="4.4" y="30" width="13.2" height="5" rx="1" fill="url(#pb-bar)"/><path d="M5.2 30.5 C4.6 21 8.6 11 11 2.5 C13.4 11 17.4 21 16.8 30.5Z" fill="#141416" stroke="#fff" stroke-opacity=".22" stroke-width=".5"/>${tint('M8.6 15 C9.4 10.5 10.3 6.5 11 2.5 C11.7 6.5 12.6 10.5 13.4 15Z', c)}`,
  calligraphy: (c) => `${bar(38)}<path d="M4.5 38 L6.6 15 L17 9 L17.6 38Z" fill="url(#pb-chrome)"/><path d="M6.6 15 L17 9" stroke="#fff" stroke-opacity=".3" stroke-width="3" stroke-linecap="round"/><path d="M6.6 15 L17 9" stroke="${c}" stroke-width="2.2" stroke-linecap="round"/><path d="M11.5 13 V27" stroke="#2c2e33" stroke-width=".6"/><circle cx="11.5" cy="28" r="1.1" fill="#2c2e33"/>${ring(54, 3, c)}`,
  highlighter: (c) => `<rect x="2" y="34" width="18" height="66" fill="url(#pb-bar)"/><path d="M2 34 C2 29 4 25 4.5 23 H17.5 C18 25 20 29 20 34Z" fill="url(#pb-bar)"/>${tint('M5.4 23 V12 L16.6 6 V23Z', c, 0.92)}${ring(50, 9, c)}`,
};

/**
 * One pen lying tip right (the front 64 of its 100 length shows, cut square at the back). The colour the teacher chose
 * for this pen tints its tip and band. `fav`: a short teal clip on top marks one of the teacher's three pens.
 */
export function penSvg(kind: PenKind, color: string, fav = false): string {
  const g = (PENS[kind] ?? PENS.pen)(color);
  const clip = fav ? '<rect class="pt-clipm" x="47" y="3.2" width="11" height="2.8" rx="1.4" fill="#2dd4bf"/>' : '';
  return `<svg class="pt-svg" viewBox="14 0 86 22" width="97.5" height="24.9" aria-hidden="true"><g transform="translate(100 0) rotate(90)">${g}</g>${clip}</svg>`;
}

/** #rrggbb from hue (0-360), saturation and lightness (0-100). */
export function hslHex(h: number, s: number, l: number): string {
  const S = s / 100, L = l / 100, a = S * Math.min(L, 1 - L);
  const f = (n: number) => {
    const k = (n + h / 30) % 12;
    return Math.round(255 * (L - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))));
  };
  return '#' + [f(0), f(8), f(4)].map((v) => v.toString(16).padStart(2, '0')).join('');
}

/** Colours the flower has no room for, beside it: greys, browns and skin tones, soft pastels and deep classics. */
export const EXTRA_COLORS = [
  '#ffffff', '#d9d9d9', '#a6a6a6', '#737373', '#4d4d4d', '#262626',
  '#f6d7b0', '#e0ac69', '#c68642', '#8d5524', '#6f4e37', '#3e2723',
  '#ffd1dc', '#ffe4b5', '#fff3b0', '#c9f2e0', '#cde4ff', '#e6d4ff',
  '#800020', '#d4af37', '#708238', '#0f8b8d', '#1f2a5c', '#4b0082',
];

/**
 * The colour flower: rings of diamond petals, every hue around the circle (yellow at the top), pale near the white
 * centre and deep toward the edge. Each petal is a colour to tap. Built only when the teacher opens it.
 */
export function colorWheelSvg(current: string): string {
  const N = 48, K = 12, step = 360 / N, out: string[] = [];
  const pt = (r: number, deg: number) => {
    const t = (deg * Math.PI) / 180;
    return `${(100 + r * Math.sin(t)).toFixed(2)} ${(100 - r * Math.cos(t)).toFixed(2)}`;
  };
  let picked = '';
  for (let i = K - 1; i >= 0; i--) {
    const r = 11 + i * 7.9, half = 8.2 + i * 0.2, t = i / (K - 1);
    const L = t < 0.42 ? 94 - 44 * (t / 0.42) : 50 - 34 * ((t - 0.42) / 0.58);
    const S = t < 0.42 ? 92 : 100;
    const w = step * (0.62 + 0.1 * (1 - t)) * (i === 0 ? 1.4 : 1);
    for (let j = 0; j < N; j++) {
      const a = j * step + i * (step / 2) + i * 1.8;
      const col = hslHex((60 + a) % 360, S, L);
      const d = `M${pt(r - half, a)} L${pt(r, a - w)} L${pt(r + half, a)} L${pt(r, a + w)}Z`;
      out.push(`<path d="${d}" fill="${col}" data-wc="${col}"/>`);
      if (col === current.toLowerCase()) picked = `<path class="pt-cur" d="${d}" fill="${col}" pointer-events="none"/>`;
    }
  }
  // a soft halo behind the petals (one gradient, no filter: hovering a petal repaints nothing else), a white heart with
  // a glow, the picked colour raised, and one spare petal (pt-hl) that lifts over the petal under the finger
  return `<svg class="pt-flower" viewBox="-12 -12 224 224" shape-rendering="geometricPrecision" role="img" aria-label="Colour flower: tap a colour"><defs><radialGradient id="ptHalo"><stop offset="0.72" stop-color="#fff" stop-opacity="0.07"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient><radialGradient id="ptHeart"><stop offset="0" stop-color="#fff"/><stop offset="0.5" stop-color="#fff" stop-opacity="0.85"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient></defs><circle cx="100" cy="100" r="100" fill="url(#ptHalo)" pointer-events="none"/>${out.join('')}<circle cx="100" cy="100" r="13" fill="url(#ptHeart)" pointer-events="none"/><circle cx="100" cy="100" r="5" fill="#ffffff" data-wc="#ffffff"/>${picked}<path class="pt-hl" d="" pointer-events="none"/></svg>`;
}
