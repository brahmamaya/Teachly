import type { Board } from '../board';
import { uid } from '../geometry';
import { isDarkColor } from '../renderer';
import { store } from '../store';
import type { ImageEl } from '../types';
import { icon } from './icons';
import { fadeOut, toast } from './panel';

// Insert ▸ Equation: type LaTeX (or tap the keys), see it at once, put it on the board as a sharp picture. Select it
// later ▸ Edit equation to change it. MathJax (io/latex.ts) is loaded only when this box opens.

const esc = (s: string): string => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

/** Keys: what they show, what they put in ("|" = where the cursor lands). */
const KEYS: [string, string][] = [
  ['a/b', '\\frac{|}{}'], ['√', '\\sqrt{|}'], ['xⁿ', '^{|}'], ['xₙ', '_{|}'], ['∫', '\\int_{|}^{}'], ['Σ', '\\sum_{|}^{}'], ['lim', '\\lim_{x \\to |}'],
  ['vec', '\\vec{|}'], ['( )', '\\left( | \\right)'], ['θ', '\\theta '], ['α', '\\alpha '], ['β', '\\beta '], ['λ', '\\lambda '], ['μ', '\\mu '], ['π', '\\pi '],
  ['ω', '\\omega '], ['Δ', '\\Delta '], ['±', '\\pm '], ['×', '\\times '], ['÷', '\\div '], ['≤', '\\le '], ['≥', '\\ge '], ['≠', '\\ne '], ['≈', '\\approx '],
  ['→', '\\rightarrow '], ['∞', '\\infty '], ['°', '^\\circ '], ['sin', '\\sin '], ['cos', '\\cos '], ['log', '\\log '], ['dy/dx', '\\frac{dy}{dx}'],
];
const EXAMPLES = ['v = u + at', 'K = \\frac{1}{2}mv^2', 'F = \\frac{k q_1 q_2}{r^2}', 'x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}', '\\int_0^{\\pi} \\sin x \\, dx = 2', '\\ce{2H2 + O2 -> 2H2O}'];
const COLORS_DARK = ['#ffffff', '#fde047', '#4ade80', '#60a5fa', '#f87171'];
const COLORS_LIGHT = ['#000000', '#1d4ed8', '#15803d', '#b91c1c', '#7c3aed'];

/** Base size of an equation's letters on the page (page units). */
const SIZE = 44;

/**
 * Open the equation box. With `edit`, it starts from that equation and changes it in place; otherwise the new
 * equation goes in the middle of the view.
 */
export async function openEquation(host: HTMLElement, board: Board, edit?: ImageEl): Promise<void> {
  const { equationPicture } = await import('../io/latex');
  const dark = isDarkColor(store.page.bg);
  const colors = dark ? COLORS_DARK : COLORS_LIGHT;
  let color = edit?.tex?.c ?? (colors.includes(store.tool.color) ? store.tool.color : colors[0]);
  const back = document.createElement('div');
  back.className = 'sv-back eq-back';
  back.innerHTML = `<form class="sv-box eq-box" novalidate>
    <h3>${edit ? 'Edit equation' : 'Equation'}</h3>
    <div class="eq-prev" style="background:${store.page.bg}" aria-live="polite"><img alt=""><span class="eq-err"></span></div>
    <textarea class="sv-input eq-in" rows="2" spellcheck="false" autocapitalize="off" autocomplete="off" placeholder="Type, e.g. \\frac{v^2}{r}" aria-label="Equation in LaTeX">${esc(edit?.tex?.s ?? '')}</textarea>
    <div class="eq-keys">${KEYS.map(([l, v]) => `<button type="button" class="eq-key" data-k="${esc(v)}">${esc(l)}</button>`).join('')}</div>
    <div class="eq-ex"><span>Examples</span>${EXAMPLES.map((x) => `<button type="button" class="eq-exb" data-x="${esc(x)}">${esc(x.length > 22 ? x.slice(0, 20) + '…' : x)}</button>`).join('')}</div>
    <div class="eq-cols">${colors.map((c) => `<button type="button" class="swatch ${c === color ? 'on' : ''}" data-c="${c}" style="background:${c}" aria-label="Colour ${c}"></button>`).join('')}</div>
    <div class="sv-row"><button type="button" class="btn" data-sv="cancel">Cancel</button><button type="submit" class="btn primary">${icon(edit ? 'check' : 'plus', 18)} ${edit ? 'Update' : 'Put on board'}</button></div>
  </form>`;
  host.appendChild(back);
  const box = back.querySelector('form') as HTMLFormElement;
  const input = box.querySelector('textarea') as HTMLTextAreaElement;
  const img = box.querySelector('.eq-prev img') as HTMLImageElement;
  const err = box.querySelector('.eq-err') as HTMLElement;
  let pic: ReturnType<typeof equationPicture> | null = null;
  let t = 0;
  const show = () => {
    t = 0;
    const s = input.value.trim();
    if (!s) {
      pic = null;
      img.removeAttribute('src');
      err.textContent = '';
      return;
    }
    try {
      pic = equationPicture(s, color, SIZE);
      img.src = pic.src;
      err.textContent = '';
      img.hidden = false;
    } catch (e) {
      pic = null;
      err.textContent = (e as Error).message || 'Check the equation';
      img.hidden = true;
    }
  };
  const soon = () => {
    clearTimeout(t);
    t = window.setTimeout(show, 160);
  };
  const putIn = (v: string) => {
    const a = input.selectionStart ?? input.value.length, b = input.selectionEnd ?? a;
    const at = v.indexOf('|');
    const ins = v.replace('|', '');
    input.setRangeText(ins, a, b, 'end');
    if (at >= 0) input.setSelectionRange(a + at, a + at);
    input.focus();
    show();
  };
  const done = () => {
    clearTimeout(t);
    fadeOut(back, 220);
  };
  input.addEventListener('input', soon);
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      box.requestSubmit();
    } else if (e.key === 'Escape') done();
  });
  box.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest('button') as HTMLButtonElement | null;
    if (!b) return;
    if (b.dataset.sv === 'cancel') return done();
    if (b.dataset.k !== undefined) return putIn(b.dataset.k);
    if (b.dataset.x !== undefined) {
      input.value = b.dataset.x;
      return show();
    }
    if (b.dataset.c) {
      color = b.dataset.c;
      box.querySelectorAll('.eq-cols .swatch').forEach((x) => x.classList.toggle('on', x === b));
      show();
    }
  });
  back.addEventListener('pointerdown', (e) => e.target === back && done());
  box.addEventListener('submit', (e) => {
    e.preventDefault();
    show();
    if (!pic) {
      if (!input.value.trim()) input.focus();
      return;
    }
    const tex = { s: input.value.trim(), c: color };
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
      toast('Equation added. Select it ▸ Edit equation to change it.', 2800);
    }
    done();
  });
  show();
  input.focus();
  input.select();
}
