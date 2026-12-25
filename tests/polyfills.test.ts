import { readFileSync } from 'node:fs';
import { createContext, runInContext } from 'node:vm';
import { transformWithOxc } from 'vite';
import { describe, expect, it } from 'vitest';

// The fill-ins for older boards (src/polyfills.ts) against the real functions of this Node: in a world of their own the
// real ones are taken away and the file is run; then both must give the same answers.
type Fn = (...a: unknown[]) => unknown;
/** A stream with only what `for await` needs, so its missing iterator can be filled. */
class Stream {
  n = 0;
  stopped = false;
  locked = false;
  getReader() {
    this.locked = true;
    return { read: async () => (this.n < 4 ? { done: false, value: this.n++ } : { done: true, value: undefined }), cancel: async () => void (this.stopped = true), releaseLock: () => void (this.locked = false) };
  }
}
const world = createContext({ ReadableStream: Stream });
const ts = readFileSync('src/polyfills.ts', 'utf8');
const { code } = await transformWithOxc(ts, 'polyfills.ts');
const TAKEN = ['String.prototype.replaceAll', 'Array.prototype.at', 'String.prototype.at', 'Object.getPrototypeOf(Int8Array.prototype).at', 'Object.hasOwn', 'ArrayBuffer.prototype.transferToFixedLength', 'Promise.withResolvers'];
runInContext(TAKEN.map((x) => `delete ${x};`).join('\n'), world);
const before = TAKEN.map((x) => runInContext(`typeof ${x}`, world) as string);
runInContext(code.replace(/export\s*\{\s*\};?/g, ''), world);
const run = (js: string): Fn => runInContext(`(${js})`, world) as Fn;
const plain = (v: unknown) => JSON.parse(JSON.stringify(v ?? null)) as unknown;

describe('fill-ins for older boards', () => {
  it('brings every missing function, hidden from for…in', () => {
    expect(before.every((t) => t === 'undefined')).toBe(true);
    for (const x of TAKEN) expect(runInContext(`typeof ${x}`, world), x).toBe('function');
    expect(runInContext('(() => { const k = []; for (const i in [1]) k.push(i); return k.join(); })()', world)).toBe('0');
  });
  it('replaceAll answers like the real one', () => {
    const f = run('(s, a, b) => s.replaceAll(a, b)');
    const cases: [string, string | RegExp, string][] = [['a.b.c', '.', '-'], ['x$1y$1', '$1', '$$'], ['aaa', 'aa', 'b'], ['(a)[b]\\', '[', '$&$&'], ['a\\b\\', '\\', '/'], ['abc', '', '_'], ['a1b22', /\d+/g, '<$&>'], ['no match', 'zz', 'q']];
    for (const [s, a, b] of cases) expect(f(s, a, b), s).toBe(s.replaceAll(a, b));
    expect(f('a1b22', /\d+/g, (m: string) => `<${m}>`)).toBe('a<1>b<22>');
  });
  it('at answers like the real one', () => {
    const f = run('(o, n) => o.at(n)');
    for (const n of [0, 1, -1, -3, 3, -4, 1.7, -1.2, NaN, undefined]) {
      expect(f('héllo', n)).toBe('héllo'.at(n as number));
      expect((run('(n) => [1, 2, 3].at(n)'))(n)).toBe([1, 2, 3].at(n as number));
      expect((run('(n) => new Uint8Array([7, 8, 9]).at(n)'))(n)).toBe(new Uint8Array([7, 8, 9]).at(n as number));
    }
  });
  it('hasOwn and transferToFixedLength', () => {
    expect(plain(runInContext("[Object.hasOwn({ a: 1 }, 'a'), Object.hasOwn({ a: 1 }, 'toString'), Object.hasOwn(Object.create(null), 'x')]", world))).toEqual([true, false, false]);
    const cut = run('(n) => [...new Uint8Array(new Uint8Array([1, 2, 3, 4]).buffer.transferToFixedLength(n))]');
    expect([cut(2), cut(), cut(6)].map(plain)).toEqual([[1, 2], [1, 2, 3, 4], [1, 2, 3, 4, 0, 0]]);
  });
  it('withResolvers gives a promise and its two ends', async () => {
    const make = run('() => Promise.withResolvers()') as () => { promise: Promise<unknown>; resolve: Fn; reject: Fn };
    const a = make(), b = make();
    a.resolve(5);
    b.reject('no');
    expect(await a.promise).toBe(5);
    expect(await b.promise.then(() => 'yes', (e) => e)).toBe('no');
  });
  it('for await reads a stream to its end, and stops it when left early', async () => {
    const all = new Stream(), part = new Stream(), got: unknown[] = [];
    for await (const v of all as unknown as AsyncIterable<number>) got.push(v);
    expect([got, all.stopped, all.locked]).toEqual([[0, 1, 2, 3], false, false]);
    for await (const v of part as unknown as AsyncIterable<number>) if (v === 1) break;
    expect([part.n, part.stopped, part.locked]).toEqual([2, true, false]);
  });
});
