/** Handwriting to text, step 2: the line reader (a small CRNN: 5 convolutions, 2 two-way LSTM layers), run in plain
 *  JavaScript on the device. Weights are int8 (public/hwr/line.bin, made by tools/hwr/export_line.py), loaded once,
 *  only when the teacher first writes with the Text tool. Nothing is sent anywhere. */

import { SIMD_WASM } from './simd';

export const CHARS = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789 =+-/().,?!:'";

interface Dense { nOut: number; nIn: number; w: Float32Array; b: Float32Array; wp?: number; bp?: number }

/** The heavy loops in WebAssembly SIMD (four numbers per step, ~3x faster on phones and boards; src/hwr/simd.ts). The
 *  weights are copied in once; each call puts its input after them. null where the browser has no WebAssembly SIMD
 *  (plain JavaScript is used then: same results). */
class Simd {
  private mem: WebAssembly.Memory;
  private fconv: (...a: number[]) => void;
  private fdense: (...a: number[]) => void;
  private top = 0;
  static make(t: Dense[]): Simd | null {
    try {
      const bin = Uint8Array.from(atob(SIMD_WASM), (ch) => ch.charCodeAt(0));
      return new Simd(new WebAssembly.Instance(new WebAssembly.Module(bin)), t);
    } catch {
      return null;
    }
  }
  private constructor(inst: WebAssembly.Instance, t: Dense[]) {
    const e = inst.exports as unknown as { mem: WebAssembly.Memory; conv: (...a: number[]) => void; dense: (...a: number[]) => void };
    this.mem = e.mem; this.fconv = e.conv; this.fdense = e.dense;
    for (const L of t) { L.wp = this.put(L.w); L.bp = this.put(L.b); }
  }
  /** Room for n floats at the top (grows the memory when needed); returns its byte offset. */
  private room(n: number, at = this.top): number {
    const end = at + n * 4 + 64;
    if (end > this.mem.buffer.byteLength) this.mem.grow(Math.ceil((end - this.mem.buffer.byteLength) / 65536));
    return at;
  }
  private put(a: Float32Array): number {
    const p = this.room(a.length);
    new Float32Array(this.mem.buffer, p, a.length).set(a);
    this.top = (p + a.length * 4 + 15) & ~15;
    return p;
  }
  conv(x: Float32Array, c: number, h: number, w: number, L: Dense): Float32Array {
    const W2 = w + 2, np = c * (h + 2) * W2 + 16, n4 = (h * W2 + 2) & ~3, no = L.nOut * h * w;
    const pp = this.room(np + 4 * n4 + no + 16);
    const rp = (pp + np * 4 + 15) & ~15, op = rp + 4 * n4 * 4;
    const pad = new Float32Array(this.mem.buffer, pp, np);
    pad.fill(0);
    for (let i = 0; i < c; i++) for (let y = 0; y < h; y++) pad.set(x.subarray((i * h + y) * w, (i * h + y + 1) * w), (i * (h + 2) + y + 1) * W2 + 1);
    this.fconv(pp, c, h, W2, L.wp!, L.bp!, L.nOut, op, rp);
    return new Float32Array(this.mem.buffer, op, no).slice();
  }
  dense(x: Float32Array, L: Dense, out: Float32Array): void {
    const xp = this.room(x.length + L.nOut + 8), op = (xp + x.length * 4 + 15) & ~15;
    new Float32Array(this.mem.buffer, xp, x.length).set(x);
    this.fdense(xp, L.nIn, L.wp!, L.bp!, L.nOut, op);
    out.set(new Float32Array(this.mem.buffer, op, L.nOut));
  }
}

/** Reads one int8 tensor: [nOut][nIn] int32s, per-row scales, biases, then the int8 weights (padded to 4 bytes). */
function readTensors(buf: ArrayBuffer): Dense[] {
  const v = new DataView(buf);
  if (v.getUint32(0, true) !== 0x31525748) throw new Error('not a handwriting model'); // "HWR1"
  const out: Dense[] = [];
  let o = 4;
  while (o < buf.byteLength) {
    const nOut = v.getInt32(o, true), nIn = v.getInt32(o + 4, true);
    o += 8;
    const sc = new Float32Array(buf.slice(o, o + nOut * 4));
    o += nOut * 4;
    const b = new Float32Array(buf.slice(o, o + nOut * 4));
    o += nOut * 4;
    const q = new Int8Array(buf, o, nOut * nIn);
    const w = new Float32Array(nOut * nIn);
    for (let r = 0; r < nOut; r++) for (let c = 0; c < nIn; c++) w[r * nIn + c] = q[r * nIn + c] * sc[r];
    o += (nOut * nIn + 3) & ~3;
    out.push({ nOut, nIn, w, b });
  }
  return out;
}

export class LineReader {
  private t: Dense[];
  private s: Simd | null;
  constructor(buf: ArrayBuffer, simd = true) {
    this.t = readTensors(buf);
    if (this.t.length !== 15) throw new Error('handwriting model: wrong shape');
    this.s = simd && this.t.every((L) => L.nIn % 4 === 0 || L.nIn === 9) && this.t.slice(0, 5).every((L) => L.nOut % 4 === 0) ? Simd.make(this.t) : null;
  }

  /** 3x3 convolution (padding 1) + ReLU on [c][h][w]. */
  private conv(x: Float32Array, c: number, h: number, w: number, L: Dense): Float32Array {
    if (this.s) return this.s.conv(x, c, h, w, L);
    const oc = L.nOut, W2 = w + 2;
    const pad = new Float32Array(c * (h + 2) * W2);
    for (let i = 0; i < c; i++) for (let y = 0; y < h; y++) pad.set(x.subarray((i * h + y) * w, (i * h + y + 1) * w), (i * (h + 2) + y + 1) * W2 + 1);
    const out = new Float32Array(oc * h * w);
    // Four output channels at a time, all nine taps in one pass: each input value is read once for 36 multiply-adds
    // (about 3x faster than one tap at a time; this is most of the reading time on a classroom board).
    const n = h * W2 - 2, rows = [new Float32Array(n), new Float32Array(n), new Float32Array(n), new Float32Array(n)];
    const wt = L.w, nIn = L.nIn;
    for (let o0 = 0; o0 < oc; o0 += 4) {
      const m = Math.min(4, oc - o0);
      for (let q = 0; q < 4; q++) rows[q].fill(q < m ? L.b[o0 + q] : 0);
      const [r0, r1, r2, r3] = rows;
      for (let i = 0; i < c; i++) {
        const k = (q: number) => (o0 + Math.min(q, m - 1)) * nIn + i * 9;
        const a = k(0), b = k(1), d = k(2), e = k(3);
        const a0 = wt[a], a1 = wt[a + 1], a2 = wt[a + 2], a3 = wt[a + 3], a4 = wt[a + 4], a5 = wt[a + 5], a6 = wt[a + 6], a7 = wt[a + 7], a8 = wt[a + 8];
        const b0 = wt[b], b1 = wt[b + 1], b2 = wt[b + 2], b3 = wt[b + 3], b4 = wt[b + 4], b5 = wt[b + 5], b6 = wt[b + 6], b7 = wt[b + 7], b8 = wt[b + 8];
        const d0 = wt[d], d1 = wt[d + 1], d2 = wt[d + 2], d3 = wt[d + 3], d4 = wt[d + 4], d5 = wt[d + 5], d6 = wt[d + 6], d7 = wt[d + 7], d8 = wt[d + 8];
        const e0 = wt[e], e1 = wt[e + 1], e2 = wt[e + 2], e3 = wt[e + 3], e4 = wt[e + 4], e5 = wt[e + 5], e6 = wt[e + 6], e7 = wt[e + 7], e8 = wt[e + 8];
        const base = i * (h + 2) * W2, u = base + W2, v = base + 2 * W2;
        for (let j = 0; j < n; j++) {
          const p0 = pad[base + j], p1 = pad[base + j + 1], p2 = pad[base + j + 2];
          const p3 = pad[u + j], p4 = pad[u + j + 1], p5 = pad[u + j + 2];
          const p6 = pad[v + j], p7 = pad[v + j + 1], p8 = pad[v + j + 2];
          r0[j] += a0 * p0 + a1 * p1 + a2 * p2 + a3 * p3 + a4 * p4 + a5 * p5 + a6 * p6 + a7 * p7 + a8 * p8;
          r1[j] += b0 * p0 + b1 * p1 + b2 * p2 + b3 * p3 + b4 * p4 + b5 * p5 + b6 * p6 + b7 * p7 + b8 * p8;
          r2[j] += d0 * p0 + d1 * p1 + d2 * p2 + d3 * p3 + d4 * p4 + d5 * p5 + d6 * p6 + d7 * p7 + d8 * p8;
          r3[j] += e0 * p0 + e1 * p1 + e2 * p2 + e3 * p3 + e4 * p4 + e5 * p5 + e6 * p6 + e7 * p7 + e8 * p8;
        }
      }
      for (let q = 0; q < m; q++) {
        const row = rows[q], ob = (o0 + q) * h * w;
        for (let y = 0; y < h; y++) for (let xx = 0; xx < w; xx++) { const val = row[y * W2 + xx]; out[ob + y * w + xx] = val > 0 ? val : 0; }
      }
    }
    return out;
  }

  private pool(x: Float32Array, c: number, h: number, w: number, ph: number, pw: number): Float32Array {
    const H = (h / ph) | 0, W = (w / pw) | 0, out = new Float32Array(c * H * W);
    for (let i = 0; i < c; i++)
      for (let y = 0; y < H; y++)
        for (let xx = 0; xx < W; xx++) {
          let m = -Infinity;
          for (let dy = 0; dy < ph; dy++) for (let dx = 0; dx < pw; dx++) m = Math.max(m, x[(i * h + y * ph + dy) * w + xx * pw + dx]);
          out[(i * H + y) * W + xx] = m;
        }
    return out;
  }

  /** out = W x + b (four rows at a time, so each x value is loaded once per four multiply-adds). */
  private dense(x: Float32Array, L: Dense, relu = false, out = new Float32Array(L.nOut)): Float32Array {
    if (this.s && L.nIn % 4 === 0) {
      this.s.dense(x, L, out);
      if (relu) for (let k = 0; k < L.nOut; k++) if (out[k] < 0) out[k] = 0;
      return out;
    }
    const w = L.w, n = L.nIn;
    let r = 0;
    for (; r + 4 <= L.nOut; r += 4) {
      let s0 = L.b[r], s1 = L.b[r + 1], s2 = L.b[r + 2], s3 = L.b[r + 3];
      const o0 = r * n, o1 = o0 + n, o2 = o1 + n, o3 = o2 + n;
      for (let c = 0; c < n; c++) { const v = x[c]; s0 += w[o0 + c] * v; s1 += w[o1 + c] * v; s2 += w[o2 + c] * v; s3 += w[o3 + c] * v; }
      out[r] = s0; out[r + 1] = s1; out[r + 2] = s2; out[r + 3] = s3;
    }
    for (; r < L.nOut; r++) {
      let s = L.b[r];
      const o = r * n;
      for (let c = 0; c < n; c++) s += w[o + c] * x[c];
      out[r] = s;
    }
    if (relu) for (let k = 0; k < L.nOut; k++) if (out[k] < 0) out[k] = 0;
    return out;
  }

  /** One direction of an LSTM layer over T steps (gates i, f, g, o as PyTorch stores them). */
  private lstm(xs: Float32Array[], Wih: Dense, Whh: Dense, reverse: boolean): Float32Array[] {
    const H = Whh.nIn, T = xs.length, out: Float32Array[] = new Array(T);
    let h = new Float32Array(H), c = new Float32Array(H);
    const sig = (v: number) => 1 / (1 + Math.exp(-v));
    const ga = new Float32Array(4 * H), gr = new Float32Array(4 * H);
    for (let s = 0; s < T; s++) {
      const t = reverse ? T - 1 - s : s;
      const a = this.dense(xs[t], Wih, false, ga), r = this.dense(h, Whh, false, gr);
      const nh = new Float32Array(H), nc = new Float32Array(H);
      for (let j = 0; j < H; j++) {
        const i = sig(a[j] + r[j]), f = sig(a[H + j] + r[H + j]), g = Math.tanh(a[2 * H + j] + r[2 * H + j]), o = sig(a[3 * H + j] + r[3 * H + j]);
        nc[j] = f * c[j] + i * g;
        nh[j] = o * Math.tanh(nc[j]);
      }
      h = nh; c = nc; out[t] = nh;
    }
    return out;
  }

  /** Reads one line (32 × w, values 0..1, w a multiple of 4). Returns log-probabilities, T rows of CHARS.length + 1
   *  (index 0 = blank), T = w / 4. */
  read(img: Float32Array, w: number): { lp: Float32Array; T: number; C: number } {
    const [c1, c2, c3, c4, c5, proj, l0f, l0fh, l0b, l0bh, l1f, l1fh, l1b, l1bh, outL] = this.t;
    const k1 = c1.nOut, k2 = c2.nOut, k3 = c3.nOut, k4 = c4.nOut, k5 = c5.nOut;
    let x = this.pool(this.conv(img, 1, 32, w, c1), k1, 32, w, 2, 2);
    x = this.pool(this.conv(x, k1, 16, w / 2, c2), k2, 16, w / 2, 2, 2);
    const W = w / 4;
    x = this.pool(this.conv(this.conv(x, k2, 8, W, c3), k3, 8, W, c4), k4, 8, W, 2, 1);
    x = this.pool(this.conv(x, k4, 4, W, c5), k5, 4, W, 2, 1); // [k5][2][W]
    const seq: Float32Array[] = [];
    for (let t = 0; t < W; t++) {
      const f = new Float32Array(k5 * 2);
      for (let ch = 0; ch < k5; ch++) { f[ch * 2] = x[ch * 2 * W + t]; f[ch * 2 + 1] = x[(ch * 2 + 1) * W + t]; }
      seq.push(this.dense(f, proj, true));
    }
    const both = (a: Float32Array[], b: Float32Array[]) => a.map((v, t) => { const o = new Float32Array(v.length * 2); o.set(v); o.set(b[t], v.length); return o; });
    const y1 = both(this.lstm(seq, l0f, l0fh, false), this.lstm(seq, l0b, l0bh, true));
    const y2 = both(this.lstm(y1, l1f, l1fh, false), this.lstm(y1, l1b, l1bh, true));
    const C = outL.nOut, lp = new Float32Array(W * C);
    for (let t = 0; t < W; t++) {
      const z = this.dense(y2[t], outL);
      let m = -Infinity, s = 0;
      for (let k = 0; k < C; k++) m = Math.max(m, z[k]);
      for (let k = 0; k < C; k++) s += Math.exp(z[k] - m);
      const ls = m + Math.log(s);
      for (let k = 0; k < C; k++) lp[t * C + k] = z[k] - ls;
    }
    return { lp, T: W, C };
  }
}
