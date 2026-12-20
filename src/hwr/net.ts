/** Handwriting to text, step 2: the line reader (a small CRNN: 5 convolutions, 2 two-way LSTM layers), run in plain
 *  JavaScript on the device. Weights are int8 (public/hwr/line.bin, made by tools/hwr/export_line.py), loaded once,
 *  only when the teacher first writes with the Text tool. Nothing is sent anywhere. */

export const CHARS = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789 =+-/().,?!:'";

interface Dense { nOut: number; nIn: number; w: Float32Array; b: Float32Array }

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
  constructor(buf: ArrayBuffer) {
    this.t = readTensors(buf);
    if (this.t.length !== 15) throw new Error('handwriting model: wrong shape');
  }

  /** 3x3 convolution (padding 1) + ReLU on [c][h][w]. */
  private conv(x: Float32Array, c: number, h: number, w: number, L: Dense): Float32Array {
    const oc = L.nOut, W2 = w + 2;
    const pad = new Float32Array(c * (h + 2) * W2);
    for (let i = 0; i < c; i++) for (let y = 0; y < h; y++) pad.set(x.subarray((i * h + y) * w, (i * h + y + 1) * w), (i * (h + 2) + y + 1) * W2 + 1);
    const out = new Float32Array(oc * h * w);
    const row = new Float32Array(h * W2);
    for (let o = 0; o < oc; o++) {
      row.fill(L.b[o]);
      for (let i = 0; i < c; i++) {
        const base = i * (h + 2) * W2;
        for (let ky = 0; ky < 3; ky++)
          for (let kx = 0; kx < 3; kx++) {
            const wt = L.w[o * L.nIn + i * 9 + ky * 3 + kx];
            if (wt === 0) continue;
            const off = base + ky * W2 + kx;
            for (let j = 0, n = h * W2 - 2; j < n; j++) row[j] += wt * pad[off + j];
          }
      }
      const ob = o * h * w;
      for (let y = 0; y < h; y++) for (let xx = 0; xx < w; xx++) { const v = row[y * W2 + xx]; out[ob + y * w + xx] = v > 0 ? v : 0; }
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

  private dense(x: Float32Array, L: Dense, relu = false): Float32Array {
    const out = new Float32Array(L.nOut);
    for (let r = 0; r < L.nOut; r++) {
      let s = L.b[r];
      const o = r * L.nIn;
      for (let c = 0; c < L.nIn; c++) s += L.w[o + c] * x[c];
      out[r] = relu && s < 0 ? 0 : s;
    }
    return out;
  }

  /** One direction of an LSTM layer over T steps (gates i, f, g, o as PyTorch stores them). */
  private lstm(xs: Float32Array[], Wih: Dense, Whh: Dense, reverse: boolean): Float32Array[] {
    const H = Whh.nIn, T = xs.length, out: Float32Array[] = new Array(T);
    let h = new Float32Array(H), c = new Float32Array(H);
    const sig = (v: number) => 1 / (1 + Math.exp(-v));
    for (let s = 0; s < T; s++) {
      const t = reverse ? T - 1 - s : s;
      const a = this.dense(xs[t], Wih), r = this.dense(h, Whh);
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
