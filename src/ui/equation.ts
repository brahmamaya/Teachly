import type { MathfieldElement } from 'mathlive';
import type { Board } from '../board';
import { uid } from '../geometry';
import { isDarkColor } from '../renderer';
import { store } from '../store';
import type { ImageEl } from '../types';
import { icon } from './icons';
import { BACK, type Key, LEFT, loadMath, mathPad, newField, RIGHT } from './mathfield';
import { fadeOut, toast } from './panel';

// Insert ▸ Equation (owner, 20 Dec: "bahut confusing hai"): write it the way it looks. The box shows the equation as it
// will be on the board (powers up, fractions stacked, on the page's own colour), typed with the keys below or a
// keyboard; ready-made formulas by subject start it in one tap. "LaTeX" shows the code for those who want it (and for
// chemistry, \ce{…}). It goes on the board as a sharp picture (MathJax, io/latex.ts); select it ▸ Edit to change it.

const esc = (s: string): string => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

/** Ready-made formulas: [what the button shows, LaTeX]. */
const READY: [string, [string, string][]][] = [
  ['Physics', [['v = u + at', 'v=u+at'], ['s = ut + ½at²', 's=ut+\\frac{1}{2}at^2'], ['v² = u² + 2as', 'v^2=u^2+2as'], ['F = ma', 'F=ma'], ['K = ½mv²', 'K=\\frac{1}{2}mv^2'], ['F = kq₁q₂ / r²', 'F=\\frac{kq_1q_2}{r^2}'], ['T = 2π√(l/g)', 'T=2\\pi\\sqrt{\\frac{l}{g}}'], ['E = mc²', 'E=mc^2'], ['λ = h / p', '\\lambda=\\frac{h}{p}']]],
  ['Maths', [['Quadratic formula', 'x=\\frac{-b\\pm\\sqrt{b^2-4ac}}{2a}'], ['(a + b)²', '\\left(a+b\\right)^2=a^2+2ab+b^2'], ['sin²θ + cos²θ = 1', '\\sin^2\\theta+\\cos^2\\theta=1'], ['d/dx xⁿ', '\\frac{d}{dx}x^n=nx^{n-1}'], ['∫ sin x dx', '\\int_0^{\\pi}\\sin x\\,dx=2'], ['lim sin x / x', '\\lim_{x\\to0}\\frac{\\sin x}{x}=1'], ['Σ k', '\\sum_{k=1}^{n}k=\\frac{n\\left(n+1\\right)}{2}']]],
  ['Chemistry', [['2H₂ + O₂ → 2H₂O', '\\ce{2H2 + O2 -> 2H2O}'], ['CH₄ + 2O₂ → CO₂ + 2H₂O', '\\ce{CH4 + 2O2 -> CO2 + 2H2O}'], ['N₂ + 3H₂ ⇌ 2NH₃', '\\ce{N2 + 3H2 <=> 2NH3}'], ['NaCl → Na⁺ + Cl⁻', '\\ce{NaCl -> Na+ + Cl-}']]],
];

/** Extra key tabs for equations (calculus, vectors, signs). */
const MORE: Record<string, Key[]> = {
  '∫ Σ': [
    ['∫', '\\int #0\\,d#?', 'fn'], ['∫ₐᵇ', '\\int_{#?}^{#?}#?\\,d#?', 'fn'], ['d/dx', '\\frac{d}{dx}#0', 'fn'], ['dy/dx', '\\frac{dy}{dx}', 'fn'], ['∂', '\\partial', 'op'], ['lim', '\\lim_{#?\\to#?}#?', 'fn'], ['⌫', BACK, 'act'],
    ['Σ', '\\sum_{#?}^{#?}#?', 'fn'], ['Π', '\\prod_{#?}^{#?}#?', 'fn'], ['vec', '\\vec{#0}', 'fn'], ['x̂', '\\hat{#0}', 'fn'], ['x̄', '\\overline{#0}', 'fn'], ['ẋ', '\\dot{#0}', 'fn'], ['←', LEFT, 'act'],
    ['→', '\\rightarrow', 'op'], ['⇌', '\\rightleftharpoons', 'op'], ['≠', '\\ne', 'op'], ['≈', '\\approx', 'op'], ['∝', '\\propto', 'op'], ['∞', '\\infty', 'var'], ['→', RIGHT, 'act'],
    ['·', '\\cdot', 'op'], ['×', '\\times', 'op'], ['∠', '\\angle', 'op'], ['⊥', '\\perp', 'op'], ['∥', '\\parallel', 'op'], ['∴', '\\therefore', 'op'], ['°', '^{\\circ}', 'op'],
    ['ℏ', '\\hbar', 'var'], ['ε₀', '\\varepsilon_0', 'var'], ['μ₀', '\\mu_0', 'var'], ['Ω', '\\Omega', 'var'], ['ρ', '\\rho', 'var'], ['σ', '\\sigma', 'var'], ['τ', '\\tau', 'var'],
  ],
};
const COLORS_DARK = ['#ffffff', '#fde047', '#4ade80', '#60a5fa', '#f87171'];
const COLORS_LIGHT = ['#000000', '#1d4ed8', '#15803d', '#b91c1c', '#7c3aed'];

/** Base size of an equation's letters on the page (page units). */
const SIZE = 44;

/**
 * Open the equation box. With `edit`, it starts from that equation and changes it in place; otherwise the new
 * equation goes in the middle of the view.
 */
export async function openEquation(host: HTMLElement, board: Board, edit?: ImageEl): Promise<void> {
  const [{ equationPicture }, ME] = await Promise.all([import('../io/latex'), loadMath()]);
  const dark = isDarkColor(store.page.bg);
  const colors = dark ? COLORS_DARK : COLORS_LIGHT;
  let color = edit?.tex?.c ?? (colors.includes(store.tool.color) ? store.tool.color : colors[0]);
  const start = edit?.tex?.s ?? '';
  // chemistry (\ce) is written as code: the maths box cannot show it
  let code = /\\ce\b/.test(start);
  let group = 0;
  const back = document.createElement('div');
  back.className = 'sv-back eq-back';
  back.innerHTML = `<form class="sv-box eq-box" novalidate>
    <div class="eq-head"><h3>${edit ? 'Edit equation' : 'Equation'}</h3><button type="button" class="eq-mode" data-mode aria-pressed="${code}" title="Show the LaTeX code">LaTeX</button></div>
    <div class="eq-stage" style="--pg:${store.page.bg};--ink:${color}">
      <div class="eq-mf"></div>
      <textarea class="eq-in" rows="2" spellcheck="false" autocapitalize="off" autocomplete="off" placeholder="LaTeX, e.g. \\frac{v^2}{r} or \\ce{H2O}" aria-label="Equation in LaTeX"></textarea>
      <div class="eq-prev" aria-live="polite"><img alt=""></div>
    </div>
    <div class="eq-err" role="status"></div>
    <div class="eq-ready">
      <div class="eq-tabs" role="tablist">${READY.map(([n], i) => `<button type="button" role="tab" data-g="${i}" class="${i === 0 ? 'on' : ''}">${n}</button>`).join('')}</div>
      <div class="eq-list"></div>
    </div>
    <div class="eq-pad"></div>
    <div class="eq-foot">
      <div class="eq-cols" role="group" aria-label="Colour">${colors.map((c) => `<button type="button" class="swatch ${c === color ? 'on' : ''}" data-c="${c}" style="background:${c}" aria-label="Colour ${c}"></button>`).join('')}</div>
      <button type="button" class="btn" data-sv="cancel">Cancel</button><button type="submit" class="btn primary">${icon(edit ? 'check' : 'plus', 18)} ${edit ? 'Update' : 'Put on board'}</button>
    </div>
  </form>`;
  host.appendChild(back);
  const box = back.querySelector('form') as HTMLFormElement;
  const stage = box.querySelector('.eq-stage') as HTMLElement;
  const input = box.querySelector('textarea') as HTMLTextAreaElement;
  const img = box.querySelector('.eq-prev img') as HTMLImageElement;
  const err = box.querySelector('.eq-err') as HTMLElement;
  const list = box.querySelector('.eq-list') as HTMLElement;
  const mf: MathfieldElement = newField(ME, code ? '' : start, window.innerWidth < 560 || window.innerHeight <= 520 ? '\\text{Type or tap a formula}' : '\\text{Type here, or tap a formula below}');
  box.querySelector('.eq-mf')!.appendChild(mf);
  input.value = start;

  const value = () => (code ? input.value : mf.value).trim();
  let pic: ReturnType<typeof equationPicture> | null = null;
  /** Make the board picture (and, in LaTeX mode, show it): an error is shown in plain words. */
  const make = (): boolean => {
    const s = value();
    pic = null;
    err.textContent = '';
    if (!s) return (img.hidden = true), false;
    try {
      pic = equationPicture(s, color, SIZE);
      img.src = pic.src;
      img.hidden = !code;
      return true;
    } catch (e) {
      err.textContent = `Check the equation: ${(e as Error).message || 'something is missing'}`;
      img.hidden = true;
      return false;
    }
  };
  let t = 0;
  const soon = () => {
    clearTimeout(t);
    t = window.setTimeout(make, 200);
  };
  const setMode = (c: boolean) => {
    if (c === code) return;
    if (c) input.value = mf.value;
    else {
      if (/\\ce\b/.test(input.value)) return void (err.textContent = 'Chemistry (\\ce) can only be written as LaTeX code.');
      mf.setValue(input.value, { silenceNotifications: true });
    }
    code = c;
    render();
    make();
    (code ? input : mf).focus();
  };
  const render = () => {
    stage.classList.toggle('code', code);
    box.classList.toggle('code', code);
    box.querySelector('[data-mode]')!.setAttribute('aria-pressed', String(code));
    (box.querySelector('.eq-pad') as HTMLElement).hidden = code;
  };
  const showList = () => {
    list.innerHTML = `<div class="fade-in">${READY[group][1].map(([n, x]) => `<button type="button" class="eq-exb" data-x="${esc(x)}">${esc(n)}</button>`).join('')}</div>`;
    box.querySelectorAll<HTMLElement>('[data-g]').forEach((b) => b.classList.toggle('on', Number(b.dataset.g) === group));
  };
  const done = () => {
    clearTimeout(t);
    fadeOut(back, 220);
  };

  mf.addEventListener('input', soon);
  input.addEventListener('input', soon);
  const keys = (e: KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      box.requestSubmit();
    } else if (e.key === 'Escape') done();
  };
  mf.addEventListener('keydown', keys);
  input.addEventListener('keydown', keys);
  box.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest('button') as HTMLButtonElement | null;
    if (!b || b.closest('.mpad')) return;
    if (b.dataset.sv === 'cancel') return done();
    if (b.dataset.mode !== undefined) return setMode(!code);
    if (b.dataset.g !== undefined) {
      group = Number(b.dataset.g);
      return showList();
    }
    if (b.dataset.x !== undefined) {
      const x = b.dataset.x;
      if (/\\ce\b/.test(x)) {
        input.value = x;
        if (!code) {
          code = true;
          render();
        }
      } else if (code) input.value = x;
      else mf.setValue(x, { silenceNotifications: true });
      make();
      return;
    }
    if (b.dataset.c) {
      color = b.dataset.c;
      stage.style.setProperty('--ink', color);
      box.querySelectorAll('.eq-cols .swatch').forEach((x) => x.classList.toggle('on', x === b));
      make();
    }
  });
  back.addEventListener('pointerdown', (e) => e.target === back && done());
  box.addEventListener('submit', (e) => {
    e.preventDefault();
    if (!make() || !pic) {
      if (!value()) {
        err.textContent = 'Type an equation, or tap a ready-made one.';
        (code ? input : mf).focus();
      }
      return;
    }
    const tex = { s: value(), c: color };
    if (edit) {
      // keep its place and its scale (the teacher may have made it bigger)
      let k = 1;
      try {
        if (edit.tex) k = edit.w / equationPicture(edit.tex.s, edit.tex.c, SIZE).w;
      } catch {
        /* the old one cannot be read again: keep the new size */
      }
      store.mapEls(new Set([edit.id]), (el) => (el.type === 'image' ? { ...el, src: pic!.src, w: pic!.w * k, h: pic!.h * k, tex } : el));
    } else {
      const v = board.viewRect();
      const k = Math.min(1, (v.w * 0.8) / pic.w, (v.h * 0.5) / pic.h);
      const el: ImageEl = { id: uid(), type: 'image', src: pic.src, w: pic.w * k, h: pic.h * k, x: v.x + v.w / 2 - (pic.w * k) / 2, y: v.y + v.h / 2 - (pic.h * k) / 2, rot: 0, tex };
      store.addEls([el]);
      store.select(new Set([el.id]));
      toast('Equation added. Select it ▸ Edit to change it.', 2800);
    }
    done();
  });
  box.querySelector('.eq-pad')!.appendChild(mathPad(() => mf, () => soon(), MORE));
  showList();
  render();
  make();
  requestAnimationFrame(() => (code ? input : mf).focus());
}
