import { describe, expect, it } from 'vitest';
import { equationPicture } from './latex';

describe('equationPicture', () => {
  it('turns LaTeX into a coloured SVG with a sensible size', () => {
    const p = equationPicture('\\frac{v^2}{r} = a_c', '#ff0000', 40);
    const svg = decodeURIComponent(escape(atob(p.src.split(',')[1])));
    expect(svg.startsWith('<svg')).toBe(true);
    expect(svg).toContain('#ff0000');
    expect(svg).not.toContain('currentColor');
    expect(p.w).toBeGreaterThan(80);
    expect(p.h).toBeGreaterThan(40);
  });
  it('reports a mistake', () => {
    expect(() => equationPicture('\\frac{1}{', '#000', 40)).toThrow();
  });
  it('knows chemistry and physics notation', () => {
    expect(() => equationPicture('\\ce{H2O} \\quad \\vb{F} = m\\vb{a}', '#000', 40)).not.toThrow();
  });
});
