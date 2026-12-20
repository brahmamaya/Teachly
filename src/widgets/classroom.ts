import type { Board } from '../board';
import { uid } from '../geometry';
import { compile, fmtNum } from '../mathexpr';
import { isDarkColor, measureText } from '../renderer';
import { store } from '../store';
import type { TextEl } from '../types';
import { icon } from '../ui/icons';
import { beep, floatingPanel, toast } from '../ui/panel';

// Classroom tools: random student picker, team scoreboard and calculator.

function loadJSON<T>(key: string, def: T): T {
  try {
    const v = localStorage.getItem(key);
    return v ? (JSON.parse(v) as T) : def;
  } catch {
    return def;
  }
}
function saveJSON(key: string, v: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(v));
  } catch {
    /* ignore */
  }
}
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

// ---------------------------------------------------------------------------
// Random picker

export function openPicker(host: HTMLElement): void {
  const body = floatingPanel(host, { id: 'picker', title: 'Random picker', iconName: 'dice', width: 360, className: 'cls-panel' });
  if (!body) return;
  const st = loadJSON('teachly.picker', { names: '', mode: 'numbers' as 'numbers' | 'names', max: 40, norepeat: true });
  let used = new Set<string>();
  body.innerHTML = `
    <div class="seg"><button data-mode="numbers">Roll numbers</button><button data-mode="names">Student names</button></div>
    <div data-numbers class="row gap center">From 1 to <input type="number" class="pk-max" min="2" max="999" value="${st.max}"></div>
    <textarea data-names class="pk-names" rows="5" placeholder="One name per line">${esc(st.names)}</textarea>
    <div class="pk-show" data-show>?</div>
    <label class="check"><input type="checkbox" data-norepeat ${st.norepeat ? 'checked' : ''}> Don't pick the same one twice</label>
    <button class="btn primary wide" data-pick>Pick</button>
    <div class="muted small center" data-left></div>`;
  const show = body.querySelector('[data-show]') as HTMLElement;
  const left = body.querySelector('[data-left]') as HTMLElement;
  const pool = (): string[] => {
    if (st.mode === 'numbers') return Array.from({ length: Math.max(2, Math.min(999, st.max)) }, (_, i) => String(i + 1));
    return st.names.split('\n').map((s) => s.trim()).filter(Boolean);
  };
  const sync = () => {
    body.querySelectorAll<HTMLElement>('[data-mode]').forEach((b) => b.classList.toggle('on', b.dataset.mode === st.mode));
    (body.querySelector('[data-numbers]') as HTMLElement).hidden = st.mode !== 'numbers';
    (body.querySelector('[data-names]') as HTMLElement).hidden = st.mode !== 'names';
    const all = pool();
    left.textContent = st.norepeat && used.size ? `${all.filter((x) => !used.has(x)).length} of ${all.length} left` : '';
    saveJSON('teachly.picker', st);
  };
  let busy = false;
  body.addEventListener('input', (e) => {
    const el = e.target as HTMLInputElement;
    if (el.classList.contains('pk-max')) st.max = Number(el.value) || 40;
    if (el.classList.contains('pk-names')) st.names = el.value;
    if (el.dataset.norepeat !== undefined) st.norepeat = el.checked;
    used = new Set();
    sync();
  });
  body.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest('button');
    if (!b) return;
    if (b.dataset.mode) {
      st.mode = b.dataset.mode as 'names';
      used = new Set();
      show.textContent = '?';
      sync();
    } else if (b.dataset.pick !== undefined && !busy) {
      const all = pool();
      if (!all.length) return toast('Type the names first, one per line');
      let choices = st.norepeat ? all.filter((x) => !used.has(x)) : all;
      if (!choices.length) {
        used = new Set();
        choices = all;
        toast('Everyone has had a turn — starting again');
      }
      const pick = choices[Math.floor(Math.random() * choices.length)];
      busy = true;
      show.classList.remove('done');
      // Shuffle through names, slowing down, then land on the pick.
      let i = 0;
      const steps = 16;
      const tick = () => {
        if (i < steps) {
          show.textContent = all[Math.floor(Math.random() * all.length)];
          beep(500 + i * 20, 25, 1);
          i++;
          window.setTimeout(tick, 40 + i * i * 1.4);
        } else {
          show.textContent = pick;
          show.classList.add('done');
          beep(880, 180, 2);
          used.add(pick);
          busy = false;
          sync();
        }
      };
      tick();
    }
  });
  sync();
}

// ---------------------------------------------------------------------------
// Scoreboard

interface Team {
  name: string;
  score: number;
}

const SB_COLORS = ['#38bdf8', '#f472b6', '#facc15', '#4ade80', '#a78bfa', '#fb923c'];
const CROWN = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M3 8l4.5 3.5L12 5l4.5 6.5L21 8l-2 10H5z"/></svg>';

/**
 * Team scoreboard (owner, 20 Dec: "team opponents v redesign"): the teams face each other (VS for two), each with a
 * big score you tap for +1 and −1 / +1 / +5 / +10 under it, a line that says who leads and by how much, a crown on
 * the leader, Undo for a wrong tap (also after Reset), + Team / − Team (2 to 6, names typed in place) and Big for
 * the class board. Scores are kept on the device.
 */
export function openScoreboard(host: HTMLElement): void {
  const many = () => teams.length > 2;
  const body = floatingPanel(host, { id: 'score', title: 'Scoreboard', iconName: 'score', width: 560, className: 'cls-panel sb2-panel' });
  if (!body) return;
  const teams = loadJSON<Team[]>('teachly.score', [
    { name: 'Team A', score: 0 },
    { name: 'Team B', score: 0 },
  ]).slice(0, 6);
  const panel = body.closest('.panel') as HTMLElement;
  if (loadJSON('teachly.scoreBig', false)) panel.classList.add('sb-big');
  const undo: string[] = [];
  const snap = () => {
    undo.push(JSON.stringify(teams));
    if (undo.length > 40) undo.shift();
  };
  const status = (): string => {
    const sorted = teams.map((t) => t.score).sort((x, y) => y - x);
    if (!sorted[0]) return 'Tap a score to give a point';
    const leaders = teams.filter((t) => t.score === sorted[0]);
    if (leaders.length > 1) return `Tie at ${sorted[0]}${leaders.length < teams.length ? `: ${leaders.map((t) => esc(t.name)).join(' and ')}` : ''}`;
    return `<b>${esc(leaders[0].name)}</b> leads by ${sorted[0] - sorted[1]}`;
  };
  const render = (bumped = -1) => {
    const top = Math.max(...teams.map((t) => t.score));
    body.innerHTML = `
      <div class="sb2-status" aria-live="polite">${status()}</div>
      <div class="sb2-teams ${many() ? 'many' : 'two'}" data-n="${teams.length}">${teams
        .map(
          (t, i) => `${i === 1 && !many() ? '<div class="sb2-vs" aria-hidden="true">VS</div>' : ''}<div class="sb2-team ${t.score === top && top > 0 ? 'lead' : ''}" style="--c:${SB_COLORS[i % SB_COLORS.length]}">
          <span class="sb2-crown">${CROWN}</span>
          <input class="sb-name sb2-name" data-i="${i}" value="${esc(t.name)}" aria-label="Team ${i + 1} name" maxlength="24">
          <button class="sb2-score ${i === bumped ? 'bump' : ''}" data-i="${i}" data-d="1" aria-label="${esc(t.name)}: ${t.score}. Tap for one point">${t.score}</button>
          <div class="sb2-btns"><button data-i="${i}" data-d="-1" aria-label="One point less">−1</button><button data-i="${i}" data-d="1" class="on" aria-label="One point">+1</button><button data-i="${i}" data-d="5" aria-label="Five points">+5</button><button data-i="${i}" data-d="10" aria-label="Ten points">+10</button></div>
        </div>`,
        )
        .join('')}</div>
      <div class="sb2-bar">
        <button data-add ${teams.length >= 6 ? 'disabled' : ''}>+ Team</button>
        <button data-remove ${teams.length <= 2 ? 'disabled' : ''}>− Team</button>
        <button data-undo ${undo.length ? '' : 'disabled'} title="Undo the last change">${icon('undo', 16)} Undo</button>
        <button data-reset>Reset</button>
        <button data-big aria-pressed="${panel.classList.contains('sb-big')}" title="Bigger for the class">${icon('fit', 16)} Big</button>
      </div>`;
    saveJSON('teachly.score', teams);
  };
  body.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest('button');
    if (!b || b.disabled) return;
    let bumped = -1;
    if (b.dataset.d) {
      const i = Number(b.dataset.i), d = Number(b.dataset.d);
      const t = teams[i];
      if (d < 0 && t.score === 0) return;
      snap();
      t.score = Math.max(0, t.score + d);
      if (d > 0) beep(660, 90, 1);
      bumped = i;
    } else if (b.dataset.add !== undefined) {
      snap();
      const used = new Set(teams.map((t) => t.name));
      let k = 0;
      while (used.has(`Team ${String.fromCharCode(65 + k)}`)) k++;
      teams.push({ name: `Team ${String.fromCharCode(65 + k)}`, score: 0 });
    } else if (b.dataset.remove !== undefined) {
      snap();
      teams.pop();
    } else if (b.dataset.reset !== undefined) {
      if (teams.every((t) => !t.score)) return;
      snap();
      teams.forEach((t) => (t.score = 0));
      toast('Scores back to 0. Undo brings them back.');
    } else if (b.dataset.undo !== undefined) {
      const last = undo.pop();
      if (!last) return;
      teams.splice(0, teams.length, ...(JSON.parse(last) as Team[]));
    } else if (b.dataset.big !== undefined) {
      panel.classList.toggle('sb-big');
      saveJSON('teachly.scoreBig', panel.classList.contains('sb-big'));
      // keep it on the screen at its new size
      const r = panel.getBoundingClientRect();
      if (r.right > window.innerWidth - 8 || r.bottom > window.innerHeight - 8) {
        const k = r.width / panel.offsetWidth || 1;
        panel.style.left = `${Math.max(8, window.innerWidth - r.width - 8) / k}px`;
        panel.style.top = `${Math.max(8, Math.min(r.top, window.innerHeight - r.height - 8)) / k}px`;
      }
    } else return;
    render(bumped);
  });
  body.addEventListener('change', (e) => {
    const el = e.target as HTMLInputElement;
    if (el.classList.contains('sb-name')) {
      teams[Number(el.dataset.i)].name = el.value.trim() || `Team ${Number(el.dataset.i) + 1}`;
      saveJSON('teachly.score', teams);
      (body.querySelector('.sb2-status') as HTMLElement).innerHTML = status();
    }
  });
  body.addEventListener('keydown', (e) => {
    if ((e.target as HTMLElement).classList.contains('sb-name') && e.key === 'Enter') (e.target as HTMLElement).blur();
  });
  render();
}

// ---------------------------------------------------------------------------
// Calculator

// Main keys always show. The row of functions has an "Inv" key that swaps sin / cos / tan / ln / log /
// x² for their inverses: sin⁻¹ cos⁻¹ tan⁻¹ eˣ 10ˣ √.
const KEYS = [
  ['C', '(', ')', '⌫'],
  ['7', '8', '9', '÷'],
  ['4', '5', '6', '×'],
  ['1', '2', '3', '−'],
  ['0', '.', 'Ans', '+'],
];
/** [normal label, text it inserts, inverse label, inverse text]. */
const FUNCS: [string, string, string, string][] = [
  ['sin', 'sin(', 'sin⁻¹', 'asin('],
  ['cos', 'cos(', 'cos⁻¹', 'acos('],
  ['tan', 'tan(', 'tan⁻¹', 'atan('],
  ['ln', 'ln(', 'eˣ', 'exp('],
  ['log', 'log(', '10ˣ', '10^('],
  ['x²', '^2', '√', 'sqrt('],
  ['xʸ', '^', '1/x', '1/('],
  ['π', 'π', 'e', 'e'],
  ['|x|', 'abs(', 'x!', '!'],
];

export function openCalculator(host: HTMLElement, board: Board): void {
  const body = floatingPanel(host, { id: 'calc', title: 'Calculator', iconName: 'calc', width: 340, dragAnywhere: true, className: 'panel-grab calc-panel' });
  if (!body) return;
  let deg = true;
  let inv = false;
  let ans = 0;
  // Laid out like a real scientific calculator: an LCD (mode marks, the sum, the answer), a block of function keys
  // (Inv works like Shift), then the number pad and a wide = key.
  body.innerHTML = `
    <div class="calc-lcd">
      <div class="calc-ann"><span data-ann="deg">DEG</span><span data-ann="inv">INV</span></div>
      <input class="calc-expr" inputmode="decimal" placeholder="0" aria-label="Expression" autocomplete="off" spellcheck="false">
      <div class="calc-result" data-res>&nbsp;</div>
    </div>
    <div class="calc-fn">
      <button class="calc-k fn shift" data-k="inv" aria-pressed="false" title="Inverse functions: sin⁻¹, cos⁻¹, tan⁻¹, eˣ, 10ˣ, √">Inv</button>
      <button class="calc-k fn" data-k="deg" title="Degrees or radians">DEG</button>
      ${FUNCS.map(([a], n) => `<button class="calc-k fn" data-f="${n}"><span data-fl>${a}</span></button>`).join('')}
      <button class="calc-k fn" data-k="×10^(" title="Times ten to the power">×10ˣ</button>
    </div>
    <div class="calc-keys">${KEYS.flat().map((k) => `<button class="calc-k ${'÷×−+'.includes(k) ? 'op' : k === 'C' || k === '⌫' ? 'clr' : k === '(' || k === ')' || k === 'Ans' ? 'soft' : 'num'}" data-k="${k}">${k}</button>`).join('')}<button class="calc-k eq" data-k="=">=</button></div>
    <button class="calc-board" data-board>Write answer on board</button>`;
  const input = body.querySelector('.calc-expr') as HTMLInputElement;
  const res = body.querySelector('[data-res]') as HTMLElement;
  const degBtn = body.querySelector('[data-k=deg]') as HTMLElement;
  const eval_ = (final: boolean) => {
    const src = input.value.replace(/Ans/g, `(${ans})`);
    if (!src.trim()) {
      res.innerHTML = '&nbsp;';
      return null;
    }
    try {
      const v = compile(src, { deg })(0);
      res.textContent = `= ${fmtNum(v)}`;
      res.classList.remove('err');
      if (final) ans = v;
      return v;
    } catch (e) {
      if (final) {
        res.textContent = (e as Error).message;
        res.classList.add('err');
      }
      return null;
    }
  };
  const insert = (t: string) => {
    const a = input.selectionStart ?? input.value.length, b = input.selectionEnd ?? a;
    input.value = input.value.slice(0, a) + t + input.value.slice(b);
    input.setSelectionRange(a + t.length, a + t.length);
  };
  const syncDeg = () => {
    degBtn.textContent = deg ? 'DEG' : 'RAD';
    (body.querySelector('[data-ann=deg]') as HTMLElement).textContent = deg ? 'DEG' : 'RAD';
  };
  const syncInv = () => {
    body.querySelectorAll<HTMLElement>('[data-f]').forEach((f) => {
      const row = FUNCS[Number(f.dataset.f)];
      (f.querySelector('[data-fl]') as HTMLElement).textContent = inv ? row[2] : row[0];
    });
    const ib = body.querySelector('[data-k=inv]') as HTMLElement;
    ib.classList.toggle('on', inv);
    ib.setAttribute('aria-pressed', String(inv));
    body.querySelector('[data-ann=inv]')?.classList.toggle('on', inv);
  };
  body.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest('button') as HTMLElement | null;
    if (!b) return;
    const k = b.dataset.k;
    if (b.dataset.f !== undefined) {
      const row = FUNCS[Number(b.dataset.f)];
      insert(inv ? row[3] : row[1]);
      eval_(false);
      input.focus();
      return;
    }
    if (b.dataset.board !== undefined) {
      const v = eval_(true);
      if (v === null) return;
      const text = `${input.value} = ${fmtNum(v)}`;
      const fontSize = 40;
      const m = measureText(text, fontSize, false, 1400, false);
      const r = board.viewRect();
      const el: TextEl = { id: uid(), type: 'text', text, color: isDarkColor(store.page.bg) ? '#ffffff' : '#1e293b', fontSize, x: r.x + r.w / 2 - m.w / 2, y: r.y + r.h / 2 - m.h / 2, w: m.w, h: m.h, rot: 0 };
      store.addEls([el]);
      return;
    }
    if (!k) return;
    if (k === 'C') input.value = '';
    else if (k === '⌫') input.value = input.value.slice(0, -1);
    else if (k === 'inv') {
      inv = !inv;
      syncInv();
      return;
    } else if (k === 'deg') {
      deg = !deg;
      syncDeg();
    } else if (k === '=') {
      const v = eval_(true);
      if (v !== null) {
        input.value = fmtNum(v);
        return;
      }
      return;
    } else insert(k);
    eval_(false);
  });
  input.addEventListener('input', () => eval_(false));
  input.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Enter') (body.querySelector('[data-k="="]') as HTMLElement).click();
  });
  syncDeg();
  syncInv();
}
