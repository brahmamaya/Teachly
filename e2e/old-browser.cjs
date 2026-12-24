// Makes today's browser act like an old classroom board: a board keeps the Android WebView it was sold with (83 on many
// Android 11 boards, 91-113 on Android 12 and 13), and the app is built for browsers back to Chrome 80. The functions
// that came later are taken away (in the page and in the PDF reader's worker) and the CSS it did not know is cut out of
// the style sheet. What stays as today: speed, drawing, and CSS put in by the dev server (use the built app).
//
// Used by old-board.cjs. ANY other test can also be run on an "old board":
//   npm run build && npx vite preview
//   OLD=83 URL=http://localhost:4173/ node -r ./e2e/old-browser.cjs e2e/<test>.cjs
const { chromium } = require('playwright');

/** Browser functions and the Chrome version that brought them. */
const LATER = [
  ['Element.prototype', 'replaceChildren', 86], ['Document.prototype', 'replaceChildren', 86], ['DocumentFragment.prototype', 'replaceChildren', 86], ['String.prototype', 'replaceAll', 85], ['Array.prototype', 'at', 92], ['String.prototype', 'at', 92],
  ['Object', 'hasOwn', 93], ['Array.prototype', 'findLast', 97], ['Array.prototype', 'findLastIndex', 97], ['Array.prototype', 'toSorted', 110], ['Array.prototype', 'toReversed', 110], ['Array.prototype', 'toSpliced', 110], ['Array.prototype', 'with', 110], ['Array', 'fromAsync', 121],
  ['Object', 'groupBy', 117], ['Promise', 'any', 85], ['Promise', 'withResolvers', 119], ['Promise', 'try', 128], ['URL', 'canParse', 120], ['AbortSignal', 'timeout', 103], ['AbortSignal', 'any', 116], ['Crypto.prototype', 'randomUUID', 92], ['window', 'structuredClone', 98], ['window', 'WeakRef', 84],
  ['Intl', 'Segmenter', 87], ['CanvasRenderingContext2D.prototype', 'roundRect', 99], ['CanvasRenderingContext2D.prototype', 'reset', 99], ['CanvasRenderingContext2D.prototype', 'createConicGradient', 99], ['Path2D.prototype', 'roundRect', 99], ['Element.prototype', 'getAnimations', 84],
  ['Document.prototype', 'getAnimations', 84], ['Element.prototype', 'checkVisibility', 105], ['HTMLElement.prototype', 'showPopover', 114], ['HTMLElement.prototype', 'hidePopover', 114], ['HTMLElement.prototype', 'togglePopover', 114], ['HTMLInputElement.prototype', 'showPicker', 99],
  ['Document.prototype', 'startViewTransition', 111], ['window', 'scheduler', 94], ['Navigator.prototype', 'userAgentData', 90],
  ['Int8Array.prototype.__proto__', 'at', 92], ['Int8Array.prototype.__proto__', 'findLast', 97], ['Int8Array.prototype.__proto__', 'with', 110], ['ArrayBuffer.prototype', 'transfer', 114], ['ArrayBuffer.prototype', 'transferToFixedLength', 114],
  ['ReadableStream.prototype', '@@asyncIterator', 124], ['ReadableStream.prototype', 'values', 124], ['Response.prototype', 'bytes', 132], ['Blob.prototype', 'bytes', 132], ['URL', 'parse', 126], ['Uint8Array', 'fromBase64', 140], ['Uint8Array.prototype', 'toBase64', 140], ['Uint8Array.prototype', 'toHex', 140],
];

const takeAway = (later) => { for (const [where, name] of later) { const o = where.split('.').reduce((x, k) => (k === 'window' ? x : x?.[k]), self); if (o) delete o[name === '@@asyncIterator' ? Symbol.asyncIterator : name]; } };

/** The style sheet as Chrome V reads it: unknown declarations are skipped, a rule with an unknown selector is dropped. */
function oldCss(css, V) {
  const badSel = (s) => (V < 105 && /:has\(/.test(s)) || (V < 88 && (/:(is|where)\(/.test(s) || /:not\([^()]*,/.test(s))) || (V < 86 && /:focus-visible/.test(s));
  const badDecl = (d) => {
    const k = d.indexOf(':'), p = d.slice(0, k).trim(), v = d.slice(k + 1);
    return (V < 104 && /^(translate|scale|rotate)$/.test(p)) || (V < 88 && p === 'aspect-ratio') || (V < 87 && p === 'inset') || (V < 84 && (p === 'appearance' || v.trim() === 'revert')) || (V < 93 && p === 'accent-color') || (V < 105 && (p.startsWith('container') || /\dcq[whib]/.test(v))) || (V < 108 && /\d[dsl]v[hw]\b/.test(v)) || (V < 111 && v.includes('color-mix(')) || (V < 113 && /[ ,:]linear\(/.test(` ${v}`)) || (V < 105 && p === 'contain' && v.includes('inline-size')) || (V < 120 && p.startsWith('mask'));
  };
  const knows = (c) => !badDecl(c) && !/touch-callout/.test(c);
  let i = 0;
  const skipTo = (stops) => { // the next stop character outside quotes and brackets
    for (let depth = 0, q = ''; i < css.length; i++) {
      const c = css[i];
      if (q) { if (c === '\\') i++; else if (c === q) q = ''; }
      else if (c === '"' || c === "'") q = c;
      else if (c === '(') depth++;
      else if (c === ')') depth--;
      else if (!depth && stops.includes(c)) return c;
    }
    return '';
  };
  const list = () => {
    let out = '';
    while (i < css.length) {
      const from = i, stop = skipTo('{};'), text = css.slice(from, i);
      if (stop === '{') {
        i++;
        const body = list();
        i++; // }
        const at = text.trim();
        if (at.startsWith('@supports')) {
          const yes = new Function(`return ${at.slice(9).replace(/\(([\w-]+:[^()]*)\)/g, (_m, c) => String(knows(c))).replace(/\bnot\b/g, '!').replace(/\band\b/g, '&&').replace(/\bor\b/g, '||')}`)();
          if (yes) out += body;
        } else if (!(V < 105 && at.startsWith('@container')) && (at.startsWith('@') || !badSel(at))) out += `${text}{${body}}`;
      } else {
        if (text.trim() && !(text.includes(':') && badDecl(text))) out += text + (stop === ';' ? ';' : '');
        if (stop !== ';') return out;
        i++;
      }
    }
    return out;
  };
  return list();
}

/** From now on every page of this browser context is an old one. `seen.workers` counts the PDF workers made old, `keep`
 *  names functions to leave alone. */
async function makeOld(ctx, V = 83, seen = {}, keep = []) {
  const later = LATER.filter((x) => x[2] > V && !keep.includes(x[1]));
  await ctx.addInitScript(takeAway, later);
  await ctx.route(/pdf\.?worker[^/]*\.js/, async (r) => {
    const res = await r.fetch(), js = await res.text();
    if (js.length < 1000) return r.fulfill({ response: res }); // only the worker's address
    seen.workers = (seen.workers ?? 0) + 1;
    await r.fulfill({ response: res, body: `(${takeAway})(${JSON.stringify(later)});\n${js}` });
  });
  await ctx.route(/\.css(\?|$)/, async (r) => {
    const res = await r.fetch();
    await r.fulfill((res.headers()['content-type'] ?? '').startsWith('text/css') ? { response: res, body: oldCss(await res.text(), V) } : { response: res });
  });
}
module.exports = { makeOld, oldCss };

// loaded with `node -r`: every context a test opens is an old one
if (process.env.OLD) {
  const V = Number(process.env.OLD), launch = chromium.launch;
  chromium.launch = async function (...a) {
    const b = await launch.apply(this, a), open = b.newContext;
    b.newContext = async function (o = {}) {
      const ctx = await open.call(this, { serviceWorkers: 'block', ...o }); // (a service worker would hand out today's files)
      await makeOld(ctx, V, {}, ['getAnimations']); // (the tests themselves look at the running animations)
      return ctx;
    };
    return b;
  };
}
