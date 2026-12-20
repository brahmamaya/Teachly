import { describe, expect, it } from 'vitest';
import { analyze } from '../src/graph/model';
import { parse, ReadError } from '../src/graph/parse';

/** y at x for an equation drawn as y = f(x) (first piece). */
const at = (latex: string, x: number, deg = false) => {
  const a = analyze(latex, deg);
  const p = a.plots[0];
  if (p.kind !== 'fx') throw new Error(`${latex}: ${p.kind}`);
  return p.f(x);
};

describe('graph: reading what teachers type', () => {
  it('reads the maths box output (LaTeX) for y = f(x)', () => {
    expect(at('y=x^2-2', 3)).toBeCloseTo(7);
    expect(at('y=x^{2}-2', 3)).toBeCloseTo(7);
    expect(at('x^2', 3)).toBeCloseTo(9);
    expect(at('2x+1', 2)).toBeCloseTo(5);
    expect(at('y=\\frac{1}{2}x', 4)).toBeCloseTo(2);
    expect(at('y=\\frac12x', 4)).toBeCloseTo(2);
    expect(at('y=\\sqrt{x}', 9)).toBeCloseTo(3);
    expect(at('y=\\sqrt[3]{x}', -8)).toBeCloseTo(-2);
    expect(at('y=\\left|x-1\\right|', -2)).toBeCloseTo(3);
    expect(at('y=|x|+2|x-1|', 0)).toBeCloseTo(2);
    expect(at('y=\\sin x', Math.PI / 2)).toBeCloseTo(1);
    expect(at('y=\\sin\\left(2x\\right)', Math.PI / 4)).toBeCloseTo(1);
    expect(at('y=2\\sin x\\cos x', Math.PI / 4)).toBeCloseTo(1);
    expect(at('y=\\sin^2x+\\cos^2x', 0.7)).toBeCloseTo(1);
    expect(at('y=\\sin^{-1}x', 1)).toBeCloseTo(Math.PI / 2);
    expect(at('y=e^{-x}', 0)).toBeCloseTo(1);
    expect(at('y=e^-x', 1)).toBeCloseTo(Math.exp(-1));
    expect(at('y=\\ln x', Math.E)).toBeCloseTo(1);
    expect(at('y=\\log x', 100)).toBeCloseTo(2);
    expect(at('y=\\log_{2}x', 8)).toBeCloseTo(3);
    expect(at('y=\\left(x+1\\right)\\left(x-2\\right)', 3)).toBeCloseTo(4);
    expect(at('y=x(x-1)', 3)).toBeCloseTo(6);
    expect(at('y=\\pi x', 1)).toBeCloseTo(Math.PI);
    expect(at('y=x^{\\frac{1}{2}}', 4)).toBeCloseTo(2);
    expect(at('f(x)=x^3', 2)).toBeCloseTo(8);
    expect(at('f\\left(x\\right)=x^3', 2)).toBeCloseTo(8);
    expect(at('y = 3x² + 2', 1)).toBeCloseTo(5);
    expect(at('y=\\sin x', 90, true)).toBeCloseTo(1);
    expect(at('y=\\sin\\left(x^{\\circ}\\right)', 90)).toBeCloseTo(1);
    expect(at('y=\\sum_{n=1}^{3}x^n', 2)).toBeCloseTo(14);
    expect(at('y=\\begin{cases}x&x<0\\\\x^2&x\\ge0\\end{cases}', -2)).toBeCloseTo(-2);
    expect(at('y=\\begin{cases}x&x<0\\\\x^2&x\\ge0\\end{cases}', 3)).toBeCloseTo(9);
    expect(at('y=\\operatorname{sec}x', 0)).toBeCloseTo(1);
    expect(at('y=5', 99)).toBeCloseTo(5);
    expect(at('y=x!', 4)).toBeCloseTo(24);
  });

  it('names the shape for the row', () => {
    expect(analyze('y=2x+1').kind).toBe('Straight line');
    expect(analyze('y=x^2-3x').kind).toBe('Parabola');
    expect(analyze('y=x^3').kind).toBe('Cubic curve');
    expect(analyze('y=\\sin x').kind).toBe('Wave');
    expect(analyze('y=4').kind).toBe('Horizontal line');
    expect(analyze('x=3').kind).toBe('Vertical line');
    expect(analyze('x^2+y^2=9').kind).toBe('Circle · radius 3');
    expect(analyze('\\left(x-1\\right)^2+\\left(y+2\\right)^2=4').kind).toBe('Circle · radius 2 · centre (1, -2)');
    expect(analyze('\\frac{x^2}{9}+\\frac{y^2}{4}=1').kind).toBe('Ellipse');
    expect(analyze('\\frac{x^2}{9}-\\frac{y^2}{4}=1').kind).toBe('Hyperbola');
    expect(analyze('y^2=4x').kind).toBe('Parabola');
    expect(analyze('xy=4').kind).toBe('Hyperbola');
    expect(analyze('y>2x+1').kind).toBe('Shaded region');
    expect(analyze('x^2+y^2\\le9').kind).toBe('Shaded region');
    expect(analyze('r=2\\cos\\theta').kind).toBe('Polar curve');
    expect(analyze('\\left(\\cos t,\\sin t\\right)').kind).toBe('Curve from t (parametric)');
    expect(analyze('(1,2)').kind).toBe('Point');
    expect(analyze('(1,2),(3,4),(5,1)').kind).toBe('3 points');
    expect(analyze('y=\\pm\\sqrt{9-x^2}').plots.length).toBe(2);
  });

  it('physics letters: the right letter goes across, the rest become sliders', () => {
    const v = analyze('v=u+at');
    expect([v.across, v.up]).toEqual(['t', 'v']);
    expect(v.sliders).toEqual(['a', 'u']);
    v.env[v.slot.u] = 2;
    v.env[v.slot.a] = 3;
    expect((v.plots[0] as { f: (t: number) => number }).f(4)).toBeCloseTo(14);
    const s = analyze('s=ut+\\frac{1}{2}at^2');
    expect([s.across, s.up]).toEqual(['t', 's']);
    const f = analyze('F=kx');
    expect([f.across, f.up, f.sliders.join()]).toEqual(['x', 'F', 'k']);
    const x = analyze('x=ut+\\frac{1}{2}at^2');
    expect([x.across, x.up]).toEqual(['t', 'x']);
    const y = analyze('y=a x^2+bx+c');
    expect(y.sliders).toEqual(['a', 'b', 'c']);
    expect(analyze('y=A\\sin\\left(\\omega t\\right)').across).toBe('t');
    expect(analyze('v_0=2', false).up).toBe('v_0');
    expect(analyze('v=v_0+gt').sliders).toEqual(['g', 'v_0']);
    // the teacher can choose which letter goes across
    expect(analyze('v=u+at', false, 'a').across).toBe('a');
  });

  it('regions: inside / outside', () => {
    const a = analyze('x^2+y^2<9');
    const p = a.plots[0];
    if (p.kind !== 'region') throw new Error();
    expect(p.inside(0, 0)).toBe(true);
    expect(p.inside(3, 3)).toBe(false);
    expect(p.edges[0].dashed).toBe(true);
    const b = analyze('0<y<x').plots[0];
    if (b.kind !== 'region') throw new Error();
    expect(b.inside(2, 1)).toBe(true);
    expect(b.inside(1, 2)).toBe(false);
    expect(b.edges.length).toBe(2);
  });

  it('plain messages when something is wrong', () => {
    const msg = (s: string) => {
      try {
        analyze(s);
        return 'ok';
      } catch (e) {
        expect(e).toBeInstanceOf(ReadError);
        return (e as Error).message;
      }
    };
    expect(msg('y=(x+1')).toMatch(/bracket/);
    expect(msg('y=\\frac{1}{\\placeholder{}}')).toMatch(/empty box/);
    expect(msg('y=')).toMatch(/missing/);
    expect(msg('y\\ne x')).toMatch(/≠/);
    expect(msg('y=x)')).toMatch(/closing bracket/);
    expect(() => parse('')).toThrow();
  });
});
