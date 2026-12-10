// Equations: LaTeX (like \frac{v^2}{r}) turned into a sharp SVG picture, on this device (MathJax, loaded only when
// the teacher opens the equation box). The SVG is pure lines (no fonts to fetch), so it stays sharp at every zoom,
// on an 86" board and in a saved PDF.

import { mathjax } from 'mathjax-full/js/mathjax.js';
import { TeX } from 'mathjax-full/js/input/tex.js';
import { SVG } from 'mathjax-full/js/output/svg.js';
import { liteAdaptor } from 'mathjax-full/js/adaptors/liteAdaptor.js';
import { RegisterHTMLHandler } from 'mathjax-full/js/handlers/html.js';
import 'mathjax-full/js/input/tex/base/BaseConfiguration.js';
import 'mathjax-full/js/input/tex/ams/AmsConfiguration.js';
import 'mathjax-full/js/input/tex/newcommand/NewcommandConfiguration.js';
import 'mathjax-full/js/input/tex/boldsymbol/BoldsymbolConfiguration.js';
import 'mathjax-full/js/input/tex/color/ColorConfiguration.js';
import 'mathjax-full/js/input/tex/cancel/CancelConfiguration.js';
import 'mathjax-full/js/input/tex/physics/PhysicsConfiguration.js';
import 'mathjax-full/js/input/tex/mhchem/MhchemConfiguration.js';

const adaptor = liteAdaptor();
RegisterHTMLHandler(adaptor);
const tex = new TeX({ packages: ['base', 'ams', 'newcommand', 'boldsymbol', 'color', 'cancel', 'physics', 'mhchem'], formatError: (_j: unknown, err: { message: string }) => { throw new Error(err.message); } });
const svg = new SVG({ fontCache: 'none' });
const doc = mathjax.document('', { InputJax: tex, OutputJax: svg });

export interface EquationPicture {
  /** The SVG as a data URL (ready to be an image on the page). */
  src: string;
  /** Size in page units for the given font size. */
  w: number;
  h: number;
}

/**
 * LaTeX → SVG picture in `color`, sized for a line of text of `size` page units. Throws with MathJax's message
 * when the LaTeX has a mistake (shown to the teacher under the box).
 */
export function equationPicture(latex: string, color: string, size: number): EquationPicture {
  const node = doc.convert(latex, { display: true, em: 16, ex: 8, containerWidth: 1600 });
  const el = adaptor.firstChild(node) as unknown as Parameters<typeof adaptor.getAttribute>[0];
  const vb = (adaptor.getAttribute(el, 'viewBox') || '0 0 1000 1000').split(/\s+/).map(Number);
  // 1000 viewBox units = 1 em; a little padding so nothing touches the edge
  const pad = 60;
  const vbw = vb[2] + pad * 2, vbh = vb[3] + pad * 2;
  adaptor.setAttribute(el, 'viewBox', `${vb[0] - pad} ${vb[1] - pad} ${vbw} ${vbh}`);
  adaptor.setAttribute(el, 'width', String(Math.round((vbw / 1000) * size * 4)));
  adaptor.setAttribute(el, 'height', String(Math.round((vbh / 1000) * size * 4)));
  adaptor.removeAttribute(el, 'style');
  adaptor.setAttribute(el, 'xmlns', 'http://www.w3.org/2000/svg');
  adaptor.setAttribute(el, 'color', color);
  adaptor.setAttribute(el, 'style', `color:${color}`);
  let out = adaptor.outerHTML(el);
  // currentColor → the chosen colour (an SVG used as a picture does not inherit a colour)
  out = out.replace(/currentColor/g, color);
  if (out.includes('data-mjx-error') || out.includes('merror')) {
    const m = /<title>([^<]*)<\/title>/.exec(out);
    throw new Error(m?.[1] || 'Check the equation');
  }
  return { src: `data:image/svg+xml;base64,${btoa(unescape(encodeURIComponent(out)))}`, w: (vbw / 1000) * size, h: (vbh / 1000) * size };
}
