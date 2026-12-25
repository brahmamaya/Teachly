// Small fill-ins so Physica Notes also runs on older Android boards (older
// WebView / Chrome) without errors.

const proto = (globalThis as unknown as { CanvasRenderingContext2D?: { prototype: CanvasRenderingContext2D } }).CanvasRenderingContext2D?.prototype;
if (proto && !proto.roundRect) {
  proto.roundRect = function (this: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, radii?: number | DOMPointInit | (number | DOMPointInit)[]) {
    const r0 = Array.isArray(radii) ? radii[0] : radii;
    const r = Math.max(0, Math.min(typeof r0 === 'number' ? r0 : 0, Math.abs(w) / 2, Math.abs(h) / 2));
    this.moveTo(x + r, y);
    this.arcTo(x + w, y, x + w, y + h, r);
    this.arcTo(x + w, y + h, x, y + h, r);
    this.arcTo(x, y + h, x, y, r);
    this.arcTo(x, y, x + w, y, r);
    this.closePath();
  };
}

if (typeof globalThis.structuredClone !== 'function') {
  (globalThis as unknown as { structuredClone: <T>(v: T) => T }).structuredClone = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
}

/** Adds a function this browser lacks (hidden from for…in, like a built-in one). */
const fill = (o: object | undefined, name: PropertyKey, value: unknown): void => {
  if (o && !(name in o)) Object.defineProperty(o, name, { value, writable: true, configurable: true });
};

// Many classroom boards keep the WebView they were sold with (83 on Android 11, 91-113 on Android 12 and 13). Without
// the functions below a PDF did not open there (the PDF library needs them up to version 124, in the page and in its
// worker: io/pdfworker.ts loads this file too) and the graph stopped half way (24 Dec). Checked by e2e/old-board.cjs.

// 86: messages (toasts), the graph's list, Word files
const replaceChildren = function (this: ParentNode & Node, ...nodes: (Node | string)[]): void {
  while (this.lastChild) this.removeChild(this.lastChild);
  this.append(...nodes);
};
if (typeof Element !== 'undefined') for (const C of [Element, Document, DocumentFragment]) fill(C.prototype, 'replaceChildren', replaceChildren);

// 85
fill(String.prototype, 'replaceAll', function (this: string, what: string | RegExp, by: string) {
  return this.replace(typeof what === 'string' ? new RegExp(what.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g') : what, by);
});
// 92: also inside the maths box
const at = function (this: ArrayLike<unknown>, n: number): unknown {
  const i = Math.trunc(n) || 0;
  return this[i < 0 ? this.length + i : i];
};
for (const p of [Array.prototype, String.prototype, Object.getPrototypeOf(Int8Array.prototype) as object]) fill(p, 'at', at);
// 93
fill(Object, 'hasOwn', (o: object, k: PropertyKey) => Object.prototype.hasOwnProperty.call(o, k));
// 114
fill(ArrayBuffer.prototype, 'transferToFixedLength', function (this: ArrayBuffer, size = this.byteLength) {
  const out = new Uint8Array(size);
  out.set(new Uint8Array(this, 0, Math.min(size, this.byteLength)));
  return out.buffer;
});
// 119
fill(Promise, 'withResolvers', () => {
  let resolve, reject;
  const promise = new Promise((a, b) => ((resolve = a), (reject = b)));
  return { promise, resolve, reject };
});
// 124: `for await` over a stream (the text of a PDF page for Search, quick unpacking in the worker)
if (typeof ReadableStream !== 'undefined')
  fill(ReadableStream.prototype, Symbol.asyncIterator, async function* (this: ReadableStream) {
    const r = this.getReader();
    let ended = false;
    try {
      for (;;) {
        const { done, value } = await r.read();
        if ((ended = done)) return;
        yield value;
      }
    } finally {
      if (!ended) await r.cancel();
      r.releaseLock();
    }
  });
