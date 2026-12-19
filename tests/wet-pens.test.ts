import { describe, expect, it } from 'vitest';

// Writing on a board with the pens whose line swells or is see-through (highlighter, brush, marker, …): the line
// being written goes on the wet-ink layer (on classroom boards only a box around the writing), drawn once per frame
// and only when it changed, never on the full-screen overlay (a whole-screen copy every frame made boards lag).
const g = globalThis as Record<string, unknown>;
g.window ??= g;
g.document ??= { documentElement: { classList: { contains: () => false } }, querySelector: () => null, addEventListener() {} };
g.localStorage ??= { getItem: () => null, setItem() {} };
g.matchMedia ??= () => ({ matches: false });
g.Path2D ??= class { moveTo() {} lineTo() {} bezierCurveTo() {} quadraticCurveTo() {} closePath() {} arc() {} addPath() {} rect() {} ellipse() {} };

function counter() {
  const n = { fill: 0, stroke: 0 };
  const ctx = new Proxy({} as Record<string | symbol, unknown>, {
    get: (t, k) => (k in t ? t[k] : k === 'fill' ? () => n.fill++ : k === 'stroke' ? () => n.stroke++ : () => ({ addColorStop() {} })),
    set: (t, k, v) => ((t[k] = v), true),
  });
  return { n, ctx: ctx as unknown as CanvasRenderingContext2D };
}

async function write(style: string) {
  const { PenTool } = await import('../src/tools/pen');
  const { store } = await import('../src/store');
  store.setTool({ tool: 'pen', penStyle: style as never, size: 4, color: '#000000' });
  const wet = counter(), ov = counter();
  const calls = { renderWet: 0, overlay: 0 };
  const board = {
    px: 1, cam: { x: 0, y: 0, z: 1 }, rect: { left: 0, top: 0 }, instruments: { snapAt: () => null }, wetWithInk: false,
    wetFit: () => false, wetBegin: () => wet.ctx, schedule() {},
    invalidate: (l: string) => void (l === 'overlay' && calls.overlay++),
    renderWet() { calls.renderWet++; pen.redrawWet(wet.ctx); },
  };
  const pen = new PenTool(board as never);
  let t = 0;
  const ptr = (x: number, y: number) => ({ id: 1, x, y, sx: x, sy: y, p: 0.5, type: 'touch', width: 8, height: 8, shift: false, alt: false, ctrl: false, button: 0, samples: [[x, y, 0.5]], predicted: [], time: (t += 8) });
  pen.down(ptr(100, 100) as never);
  return { pen, board, wet, ov, calls, ptr, store };
}

describe('uneven pens write on the wet layer', () => {
  for (const style of ['highlighter', 'brush', 'marker', 'inkbrush']) {
    it(`${style}: one wet drawing per frame, nothing on the overlay, gone from wet with the finished line`, async () => {
      const { pen, board, wet, ov, calls, ptr, store } = await write(style);
      const before = store.page.els.length;
      calls.overlay = 0;
      for (let i = 1; i <= 40; i++) {
        pen.move(ptr(100 + i * 6, 100 + 20 * Math.sin(i / 3)) as never);
        pen.move(ptr(103 + i * 6, 100 + 20 * Math.sin(i / 3 + 0.15)) as never);
        pen.frame();
        pen.drawOverlay(ov.ctx);
      }
      expect(calls.overlay).toBe(0);
      expect(ov.n.fill).toBe(0);
      expect(wet.n.fill).toBe(40);
      pen.frame(); // nothing new: not drawn again
      expect(wet.n.fill).toBe(40);
      pen.up(ptr(400, 100) as never);
      expect(board.wetWithInk).toBe(true);
      expect(store.page.els.length).toBe(before + 1);
    });
  }
});
