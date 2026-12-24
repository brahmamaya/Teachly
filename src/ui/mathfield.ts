// The maths box used by the graph and the equation tool: powers sit up, subscripts sit down and fractions stack, as in
// a book (MathLive, MIT licence, bundled with its fonts in public/mathlive: nothing is loaded from another site).
// Loaded only when one of those windows opens. Plus a simple keypad of our own, so a phone or a board needs no
// keyboard (the phone's own keyboard never pops up over the window).

import type { MathfieldElement } from 'mathlive';

let ready: Promise<typeof MathfieldElement> | null = null;

/** Load MathLive once, set to use the bundled fonts, no sounds and no links. */
export function loadMath(): Promise<typeof MathfieldElement> {
  return (ready ??= import('mathlive').then((m) => {
    const ME = m.MathfieldElement;
    ME.fontsDirectory = new URL('mathlive/fonts', document.baseURI).href;
    ME.soundsDirectory = null;
    ME.keypressSound = null;
    ME.plonkSound = null;
    ME.openUrl = () => {};
    return ME;
  }));
}

/** A new maths box with our settings (no menu, no MathLive keyboard: our keypad is used instead). */
export function newField(ME: typeof MathfieldElement, value: string, placeholder = ''): MathfieldElement {
  const mf = new ME();
  // as attributes: most settings can only be set as properties once the box is on the page
  mf.setAttribute('math-virtual-keyboard-policy', 'manual');
  mf.setAttribute('smart-fence', '');
  mf.setAttribute('popover-policy', 'off');
  mf.addEventListener(
    'mount',
    () => {
      mf.menuItems = [];
      // only now: with a placeholder set earlier MathLive drops the attributes above, and its own big keyboard then
      // covered half of a touch screen (24 Dec)
      if (placeholder) mf.setAttribute('placeholder', placeholder);
    },
    { once: true },
  );
  mf.textContent = value; // read when it is put on the page (setting .value before that throws)
  return mf;
}

export type Key = [label: string, what: string, cls?: string];
// what: "cmd:<command>" runs a MathLive command, anything else is inserted (#0 = the box to fill, #@ = what was just
// typed, #? = an empty box)
export const BACK = 'cmd:deleteBackward', LEFT = 'cmd:moveToPreviousChar', RIGHT = 'cmd:moveToNextChar';
const PAD: Record<string, Key[]> = {
  '123': [
    ['x', 'x', 'var'], ['y', 'y', 'var'], ['x²', '#@^2', 'fn'], ['xⁿ', '#@^{#?}', 'fn'], ['√', '\\sqrt{#0}', 'fn'], ['a⁄b', '\\frac{#@}{#?}', 'fn'], ['⌫', BACK, 'act'],
    ['7', '7'], ['8', '8'], ['9', '9'], ['÷', '\\div', 'op'], ['(', '('], [')', ')'], ['←', LEFT, 'act'],
    ['4', '4'], ['5', '5'], ['6', '6'], ['×', '\\times', 'op'], ['<', '<', 'op'], ['>', '>', 'op'], ['→', RIGHT, 'act'],
    ['1', '1'], ['2', '2'], ['3', '3'], ['−', '-', 'op'], ['≤', '\\le', 'op'], ['≥', '\\ge', 'op'], ['=', '=', 'op'],
    ['0', '0'], ['.', '.'], ['π', '\\pi', 'var'], ['+', '+', 'op'], [',', ','], ['±', '\\pm', 'op'], ['|x|', '\\left|#0\\right|', 'fn'],
  ],
  'f(x)': [
    ['sin', '\\sin\\left(#0\\right)', 'fn'], ['cos', '\\cos\\left(#0\\right)', 'fn'], ['tan', '\\tan\\left(#0\\right)', 'fn'], ['sin⁻¹', '\\sin^{-1}\\left(#0\\right)', 'fn'], ['cos⁻¹', '\\cos^{-1}\\left(#0\\right)', 'fn'], ['tan⁻¹', '\\tan^{-1}\\left(#0\\right)', 'fn'], ['⌫', BACK, 'act'],
    ['sec', '\\sec\\left(#0\\right)', 'fn'], ['cosec', '\\csc\\left(#0\\right)', 'fn'], ['cot', '\\cot\\left(#0\\right)', 'fn'], ['ln', '\\ln\\left(#0\\right)', 'fn'], ['log', '\\log\\left(#0\\right)', 'fn'], ['logₐ', '\\log_{#?}\\left(#?\\right)', 'fn'], ['←', LEFT, 'act'],
    ['eˣ', 'e^{#0}', 'fn'], ['10ˣ', '10^{#0}', 'fn'], ['ⁿ√', '\\sqrt[#?]{#?}', 'fn'], ['x₁', '#@_{#?}', 'fn'], ['°', '^{\\circ}', 'op'], ['n!', '#@!', 'fn'], ['→', RIGHT, 'act'],
    ['θ', '\\theta', 'var'], ['t', 't', 'var'], ['r', 'r', 'var'], ['e', 'e', 'var'], ['∞', '\\infty', 'var'], ['Σ', '\\sum_{n=1}^{#?}#?', 'fn'], ['=', '=', 'op'],
    ['α', '\\alpha', 'var'], ['β', '\\beta', 'var'], ['ω', '\\omega', 'var'], ['φ', '\\phi', 'var'], ['λ', '\\lambda', 'var'], ['μ', '\\mu', 'var'], ['Δ', '\\Delta', 'var'],
  ],
  abc: [
    ...'qwertyuiop'.split('').map((c): Key => [c, c, 'var']), ['⌫', BACK, 'act'],
    ...'asdfghjkl'.split('').map((c): Key => [c, c, 'var']), ['x₁', '#@_{#?}', 'fn'], ['xⁿ', '#@^{#?}', 'fn'],
    ...'zxcvbnm'.split('').map((c): Key => [c, c, 'var']), ['←', LEFT, 'act'], ['→', RIGHT, 'act'], ['=', '=', 'op'], ['Aa', 'caps', 'act'],
  ],
};

/**
 * The keypad: tabs 123 / f(x) / abc. `field()` gives the box the keys type into; `typed()` runs after each key. Keys
 * never take the focus away from the box (the cursor stays where it was).
 */
export function mathPad(field: () => MathfieldElement | null | undefined, typed: () => void, more?: Record<string, Key[]>): HTMLElement {
  const tabs: Record<string, Key[]> = { ...PAD, ...more };
  const el = document.createElement('div');
  el.className = 'mpad';
  let tab = '123';
  let caps = false;
  const render = () => {
    const keys = tabs[tab];
    el.innerHTML = `<div class="mpad-tabs" role="tablist">${Object.keys(tabs).map((t) => `<button type="button" role="tab" aria-selected="${t === tab}" class="${t === tab ? 'on' : ''}" data-tab="${t}">${t}</button>`).join('')}</div>
      <div class="mpad-keys mpad-${tab === 'abc' ? 'abc' : 'grid'} fade-in">${keys
        .map(([l, w, c]) => {
          const up = caps && tab === 'abc' && /^[a-z]$/.test(l);
          return `<button type="button" class="mk2 ${c ?? ''} ${w === 'caps' && caps ? 'on' : ''}" data-k="${encodeURIComponent(up ? l.toUpperCase() : w)}" aria-label="${w === BACK ? 'Delete' : w === LEFT ? 'Left' : w === RIGHT ? 'Right' : l}">${up ? l.toUpperCase() : l}</button>`;
        })
        .join('')}</div>`;
  };
  // pointerdown: keep the focus (and the cursor) in the maths box
  el.addEventListener('pointerdown', (e) => {
    if ((e.target as HTMLElement).closest('button')) e.preventDefault();
  });
  el.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest('button') as HTMLElement | null;
    if (!b) return;
    if (b.dataset.tab) {
      tab = b.dataset.tab;
      return render();
    }
    const w = decodeURIComponent(b.dataset.k ?? '');
    if (w === 'caps') {
      caps = !caps;
      return render();
    }
    const mf = field();
    if (!mf) return;
    if (w.startsWith('cmd:')) mf.executeCommand(w.slice(4) as never);
    else mf.insert(w, { focus: true, scrollIntoView: true, selectionMode: 'placeholder' });
    if (document.activeElement !== mf) mf.focus();
    typed();
  });
  render();
  return el;
}
