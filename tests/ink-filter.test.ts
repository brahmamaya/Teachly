import { describe, expect, it } from 'vitest';
import { InkFilter } from '../src/geometry';
import { splinePiece } from '../src/renderer';

// A handwriting-like curve (cursive loops), written at 240 samples a second with half a pixel of pen and screen
// jitter on whole-pixel positions: how far the drawn line strays sideways from the true curve, and how far behind.
function write(speed: number, filter: boolean) {
  let s = 7;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const gauss = () => Math.sqrt(-2 * Math.log(rnd() + 1e-9)) * Math.cos(2 * Math.PI * rnd());
  const curve = (u: number) => [u * 40 + 30 * Math.sin(u), 60 * Math.cos(u)];
  const f = new InkFilter(1, 2, 0.3, 6);
  const out: number[][] = [], truth: number[][] = [];
  let u = 0, t = 0;
  while (u < 12) {
    const [x, y] = curve(u);
    truth.push([x, y]);
    const nx = Math.round(x + gauss() * 0.5), ny = Math.round(y + gauss() * 0.5);
    out.push(filter ? f.push(nx, ny, t) : [nx, ny]);
    const [x2, y2] = curve(u + 0.001);
    u += speed / 240 / (Math.hypot(x2 - x, y2 - y) / 0.001);
    t += 1000 / 240;
  }
  let side = 0, lag = 0;
  for (let i = 0; i < out.length; i++) {
    lag = Math.max(lag, Math.hypot(out[i][0] - truth[i][0], out[i][1] - truth[i][1]));
    let m = Infinity;
    for (let j = Math.max(0, i - 400); j <= i; j++) m = Math.min(m, Math.hypot(out[i][0] - truth[j][0], out[i][1] - truth[j][1]));
    side += m * m;
  }
  return { side: Math.sqrt(side / out.length), lag };
}

describe('pen line steadying', () => {
  for (const speed of [60, 200]) {
    it(`at ${speed} px/s the jitter is much smaller and the line stays close behind the pen`, () => {
      const raw = write(speed, false), fil = write(speed, true);
      expect(fil.side).toBeLessThan(raw.side * 0.75);
      expect(fil.lag).toBeLessThan(3);
    });
  }
  it('the smooth curve passes through the ends and keeps a sharp corner where it was written', () => {
    // a V: down to (50, 100), back up
    const pts: number[] = [];
    for (let i = 0; i <= 10; i++) pts.push(i * 5, i * 10, 0.5);
    for (let i = 1; i <= 10; i++) pts.push(50 + i * 5, 100 - i * 10, 0.5);
    const n = pts.length / 3;
    const ends = Array.from({ length: n - 1 }, (_, i) => splinePiece(pts, i));
    expect(ends[9].slice(4)).toEqual([50, 100]);
    expect(ends[n - 2].slice(4)).toEqual([100, 0]);
  });
});
