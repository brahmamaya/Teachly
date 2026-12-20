// Reads what the teacher types in the graph's maths boxes (LaTeX, as the maths box gives it: \frac{1}{2}, x^{2}, v_0,
// \sin x, \sqrt{…}, |x|, ≤ …) into a small tree that can be worked out quickly for many points. No eval.

/** A maths expression. */
export type N =
  | { t: 'n'; v: number }
  | { t: 'v'; n: string }
  | { t: '+' | '-' | '*' | '/' | '^'; a: N; b: N }
  | { t: 'neg'; a: N }
  | { t: 'pm'; a: N; b: N; minus: boolean }
  | { t: 'f'; f: string; a: N; base?: N }
  | { t: 'fact'; a: N }
  | { t: 'tup'; items: N[] }
  | { t: 'sum' | 'prod'; i: string; lo: N; hi: N; a: N }
  | { t: 'cases'; rows: { v: N; c: Rel[] | null }[] };

export type RelOp = '=' | '<' | '>' | '<=' | '>=';
export interface Rel {
  op: RelOp;
  a: N;
  b: N;
}

/** One line the teacher typed: a relation chain (y = …, x² + y² ≤ 9, 0 < y < x) or a plain list (an expression, points). */
export interface Statement {
  rels: Rel[];
  items: N[];
  /** f(x) = …: the name of the input letter. */
  def?: string;
}

/** Functions the reader knows (name → how it is worked out). */
export const FUNCS: Record<string, (v: number) => number> = {
  sin: Math.sin, cos: Math.cos, tan: Math.tan,
  sec: (v) => 1 / Math.cos(v), csc: (v) => 1 / Math.sin(v), cot: (v) => 1 / Math.tan(v),
  arcsin: Math.asin, arccos: Math.acos, arctan: Math.atan,
  arcsec: (v) => Math.acos(1 / v), arccsc: (v) => Math.asin(1 / v), arccot: (v) => Math.atan(1 / v),
  sinh: Math.sinh, cosh: Math.cosh, tanh: Math.tanh, coth: (v) => 1 / Math.tanh(v), sech: (v) => 1 / Math.cosh(v), csch: (v) => 1 / Math.sinh(v),
  arsinh: Math.asinh, arcosh: Math.acosh, artanh: Math.atanh,
  ln: Math.log, log: Math.log10, lg: Math.log10, exp: Math.exp,
  sqrt: Math.sqrt, abs: Math.abs, floor: Math.floor, ceil: Math.ceil, round: Math.round, sgn: Math.sign, sign: Math.sign,
};
/** Trigonometric functions (their input follows Degrees / Radians). */
export const TRIG = new Set(['sin', 'cos', 'tan', 'sec', 'csc', 'cot']);
/** Inverse trigonometric functions (their answer follows Degrees / Radians). */
export const ATRIG = new Set(['arcsin', 'arccos', 'arctan', 'arcsec', 'arccsc', 'arccot']);
const INVERSE: Record<string, string> = { sin: 'arcsin', cos: 'arccos', tan: 'arctan', sec: 'arcsec', csc: 'arccsc', cot: 'arccot', sinh: 'arsinh', cosh: 'arcosh', tanh: 'artanh' };
/** Names typed as plain letters that are read as functions (longest first). */
const WORDS = Object.keys(FUNCS).filter((w) => w !== 'lg' && w !== 'sgn').concat(['asin', 'acos', 'atan']).sort((a, b) => b.length - a.length);
const ALIAS: Record<string, string> = { asin: 'arcsin', acos: 'arccos', atan: 'arctan', operatorname: '' };

const GREEK: Record<string, string> = {
  alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ε', varepsilon: 'ε', zeta: 'ζ', eta: 'η', theta: 'θ', vartheta: 'θ',
  iota: 'ι', kappa: 'κ', lambda: 'λ', mu: 'μ', nu: 'ν', xi: 'ξ', rho: 'ρ', sigma: 'σ', tau: 'τ', upsilon: 'υ', phi: 'φ',
  varphi: 'φ', chi: 'χ', psi: 'ψ', omega: 'ω', Gamma: 'Γ', Delta: 'Δ', Theta: 'Θ', Lambda: 'Λ', Xi: 'Ξ', Phi: 'Φ', Psi: 'Ψ', Omega: 'Ω',
};
const UNI: Record<string, string> = { '≤': '\\le ', '≥': '\\ge ', '−': '-', '–': '-', '×': '\\times ', '·': '\\cdot ', '÷': '\\div ', 'π': '\\pi ', '√': '\\sqrt ', '±': '\\pm ', '°': '^\\circ ', '∞': '\\infty ', '²': '^2', '³': '^3' };

type Tok = { k: 'num'; v: number } | { k: 'let'; v: string } | { k: 'cmd'; v: string } | { k: 'sym'; v: string } | { k: 'text'; v: string };

/** Friendly message for a line that cannot be read. */
export class ReadError extends Error {}

function tokenize(src: string): Tok[] {
  const s = [...src].map((c) => UNI[c] ?? (GREEK_UNI[c] ? `\\${GREEK_UNI[c]} ` : c)).join('');
  const out: Tok[] = [];
  let i = 0;
  while (i < s.length) {
    const c = s[i];
    if (/\s/.test(c) || c === '~') {
      i++;
    } else if (/[0-9.]/.test(c)) {
      const m = /^(\d+(?:\{,\}\d+)?(?:\.\d*)?|\.\d+)/.exec(s.slice(i));
      if (!m) throw new ReadError('A number is not complete');
      out.push({ k: 'num', v: parseFloat(m[0].replace('{,}', '.')) });
      i += m[0].length;
    } else if (c === '\\') {
      const m = /^\\([a-zA-Z]+|.)/.exec(s.slice(i));
      if (!m) {
        i++;
        continue;
      }
      i += m[0].length;
      const name = m[1];
      if (name === ',' || name === ';' || name === ':' || name === '!' || name === ' ' || name === 'quad' || name === 'qquad' || name === 'displaystyle' || name === 'limits') continue;
      // \left( … \right): the brackets themselves are read as plain brackets (\left. and \right. are invisible)
      if (name === 'left' || name === 'right' || name === 'bigl' || name === 'bigr' || name === 'Bigl' || name === 'Bigr') {
        while (s[i] === ' ') i++;
        if (s[i] === '.') i++;
        continue;
      }
      if (name === 'lvert' || name === 'rvert' || name === 'vert' || name === 'mid' || name === '|') {
        out.push({ k: 'sym', v: '|' });
        continue;
      }
      if (name === 'lbrack' || name === 'rbrack') {
        out.push({ k: 'sym', v: name === 'lbrack' ? '[' : ']' });
        continue;
      }
      if (name === 'text' || name === 'mathrm' || name === 'textrm' || name === 'operatorname' || name === 'mathit' || name === 'textit' || name === 'mbox') {
        // \text{otherwise}, \operatorname{sec}: read the word inside the braces
        const b = /^\s*\{([^}]*)\}/.exec(s.slice(i));
        if (b) {
          i += b[0].length;
          const word = b[1].trim();
          if (name === 'operatorname' || (name === 'mathrm' && (FUNCS[word] || ALIAS[word] !== undefined))) out.push({ k: 'cmd', v: ALIAS[word] || word });
          else if (name === 'mathrm' && word.length === 1) out.push({ k: 'let', v: word });
          else out.push({ k: 'text', v: word });
        }
        continue;
      }
      if (name === 'begin' || name === 'end') {
        const b = /^\s*\{([^}]*)\}/.exec(s.slice(i));
        if (b) i += b[0].length;
        out.push({ k: 'sym', v: `${name}:${b?.[1] ?? ''}` });
        continue;
      }
      if (name === 'placeholder') {
        const b = /^(\[[^\]]*\])?\{[^}]*\}/.exec(s.slice(i));
        if (b) i += b[0].length;
        throw new ReadError('Fill in the empty box');
      }
      if (name === '\\') out.push({ k: 'sym', v: 'row' });
      else if (name === '{' || name === '}') out.push({ k: 'sym', v: name === '{' ? '(' : ')' });
      else if (name === '|') out.push({ k: 'sym', v: '|' });
      else if (name === '%') out.push({ k: 'sym', v: '%' });
      else out.push({ k: 'cmd', v: name });
    } else if (/[a-zA-Z]/.test(c)) {
      out.push({ k: 'let', v: c });
      i++;
    } else if ('{}[]()|^_+-*/=<>,!&\''.includes(c)) {
      out.push({ k: 'sym', v: c });
      i++;
    } else {
      throw new ReadError(`"${c}" cannot be used here`);
    }
  }
  return joinWords(out);
}
const GREEK_UNI: Record<string, string> = Object.fromEntries(Object.entries(GREEK).map(([k, v]) => [v, k]));

/** Letters typed one by one that spell a function (s i n → \sin) become that function. */
function joinWords(toks: Tok[]): Tok[] {
  const out: Tok[] = [];
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i];
    if (t.k === 'let') {
      let run = '';
      for (let j = i; j < toks.length && toks[j].k === 'let'; j++) run += (toks[j] as { v: string }).v;
      const w = WORDS.find((x) => run.startsWith(x)) ?? (run.startsWith('pi') ? 'pi' : run.startsWith('theta') ? 'theta' : undefined);
      if (w) {
        out.push({ k: 'cmd', v: ALIAS[w] || w });
        i += w.length - 1;
        continue;
      }
    }
    out.push(t);
  }
  return out;
}

/** Read one line. Throws ReadError with a short, plain message when it cannot be read. */
export function parse(src: string): Statement {
  const toks = tokenize(src);
  if (!toks.length) throw new ReadError('Empty');
  let i = 0;
  let absDepth = 0;
  const peek = (o = 0): Tok | undefined => toks[i + o];
  const isSym = (v: string, o = 0) => {
    const t = peek(o);
    return !!t && t.k === 'sym' && t.v === v;
  };
  const isCmd = (v: string, o = 0) => {
    const t = peek(o);
    return !!t && t.k === 'cmd' && t.v === v;
  };
  const need = (v: string, msg: string) => {
    if (!isSym(v)) throw new ReadError(msg);
    i++;
  };
  // f(x) = …
  let def: string | undefined;
  if (peek()?.k === 'let' && isSym('(', 1) && peek(2)?.k === 'let' && isSym(')', 3) && isSym('=', 4) && (peek() as { v: string }).v !== (peek(2) as { v: string }).v) {
    def = (peek(2) as { v: string }).v;
    i += 4;
  }
  const relOp = (): RelOp | null => {
    const t = peek();
    if (!t) return null;
    if (t.k === 'sym' && (t.v === '=' || t.v === '<' || t.v === '>')) {
      i++;
      if (t.v !== '=' && isSym('=')) {
        i++;
        return t.v === '<' ? '<=' : '>=';
      }
      return t.v as RelOp;
    }
    if (t.k === 'cmd') {
      const m: Record<string, RelOp> = { le: '<=', leq: '<=', leqslant: '<=', ge: '>=', geq: '>=', geqslant: '>=', lt: '<', gt: '>' };
      if (m[t.v]) {
        i++;
        return m[t.v];
      }
      if (t.v === 'ne' || t.v === 'neq') throw new ReadError('≠ cannot be drawn: use =, <, >, ≤ or ≥');
    }
    return null;
  };

  // ---- expressions ----
  const list = (): N[] => {
    const items = [expr()];
    while (isSym(',')) {
      i++;
      items.push(expr());
    }
    return items;
  };
  function expr(): N {
    let a = term();
    for (;;) {
      if (isSym('+') || isSym('-')) {
        const op = (toks[i++] as { v: string }).v as '+' | '-';
        a = { t: op, a, b: term() };
      } else if (isCmd('pm') || isCmd('mp')) {
        const minus = (toks[i++] as { v: string }).v === 'mp';
        a = { t: 'pm', a, b: term(), minus };
      } else return a;
    }
  }
  const startsFactor = (): boolean => {
    const t = peek();
    if (!t) return false;
    if (t.k === 'num' || t.k === 'let') return true;
    if (t.k === 'cmd') return !['times', 'cdot', 'ast', 'div', 'pm', 'mp', 'le', 'leq', 'ge', 'geq', 'lt', 'gt', 'ne', 'neq', 'leqslant', 'geqslant', 'rfloor', 'rceil', 'circ'].includes(t.v);
    // a | opens a size (|x|) only when no size is open, otherwise it closes it: 2|x|, |x|·|y|
    return t.k === 'sym' && (t.v === '(' || t.v === '[' || t.v === '{' || (t.v === '|' && absDepth === 0));
  };
  function term(): N {
    let a = unary();
    for (;;) {
      if (isSym('*') || isCmd('times') || isCmd('cdot') || isCmd('ast')) {
        i++;
        a = { t: '*', a, b: unary() };
      } else if (isSym('/') || isCmd('div')) {
        i++;
        a = { t: '/', a, b: unary() };
      } else if (startsFactor()) {
        a = { t: '*', a, b: power() };
      } else return a;
    }
  }
  function unary(): N {
    if (isSym('-')) {
      i++;
      return { t: 'neg', a: unary() };
    }
    if (isSym('+')) {
      i++;
      return unary();
    }
    if (isCmd('pm')) {
      i++;
      return { t: 'pm', a: { t: 'n', v: 0 }, b: unary(), minus: false };
    }
    return power();
  }
  /** The thing after ^ or _: a {group} or one token. */
  function script(): N {
    if (isSym('{') && isCmd('circ', 1) && isSym('}', 2)) {
      i += 3;
      return { t: 'v', n: '°' };
    }
    if (isSym('{')) {
      i++;
      if (isSym('}')) throw new ReadError('Fill in the empty power');
      const e = expr();
      need('}', 'A power is not closed');
      return e;
    }
    if (isCmd('circ')) {
      i++;
      return { t: 'v', n: '°' };
    }
    if (isSym('-')) {
      // e^-x typed without braces
      i++;
      return { t: 'neg', a: script() };
    }
    const t = toks[i];
    if (!t) throw new ReadError('Something is missing after ^');
    if (t.k === 'num') {
      // x^23 typed without braces: only the first digit is the power (as LaTeX does)
      i++;
      const s = String(t.v);
      if (s.length > 1 && /^\d+$/.test(s)) {
        toks.splice(i, 0, { k: 'num', v: Number(s.slice(1)) });
        return { t: 'n', v: Number(s[0]) };
      }
      return { t: 'n', v: t.v };
    }
    return primary();
  }
  function power(): N {
    let a = postfix();
    while (isSym('^')) {
      i++;
      const e = script();
      a = e.t === 'v' && e.n === '°' ? { t: '*', a, b: { t: '/', a: { t: 'v', n: 'π' }, b: { t: 'n', v: 180 } } } : { t: '^', a, b: e };
      if (isSym('^')) {
        // x^{2}^{3}: read as x^(2·3) would be surprising; LaTeX refuses it too
        throw new ReadError('Two powers in a row: put brackets around the first');
      }
    }
    return a;
  }
  function postfix(): N {
    let a = primary();
    for (;;) {
      if (isSym('!')) {
        i++;
        a = { t: 'fact', a };
      } else if (isSym("'")) {
        throw new ReadError("f'(x) is not supported yet: write the formula itself");
      } else return a;
    }
  }
  /** Name with its subscript, e.g. v_0, x_{12}, v_{max}. */
  function subscriptName(base: string): string {
    if (!isSym('_')) return base;
    i++;
    let sub = '';
    if (isSym('{')) {
      i++;
      while (peek() && !isSym('}')) {
        const t = toks[i++];
        sub += t.k === 'num' ? String(t.v) : t.k === 'cmd' ? GREEK[t.v] ?? t.v : (t as { v: string }).v;
      }
      need('}', 'A small letter (subscript) is not closed');
    } else {
      const t = toks[i++];
      if (!t) throw new ReadError('Something is missing after _');
      sub = t.k === 'num' ? String(t.v)[0] : t.k === 'cmd' ? GREEK[t.v] ?? t.v : (t as { v: string }).v;
      if (t.k === 'num' && String(t.v).length > 1) toks.splice(i, 0, { k: 'num', v: Number(String(t.v).slice(1)) });
    }
    return `${base}_${sub}`;
  }
  /** Something in brackets: ( … ), \left( … \right), [ … ]; two or more parts make a point (x, y). */
  function bracket(close: string): N {
    const saved = absDepth;
    absDepth = 0;
    const items = list();
    absDepth = saved;
    need(close, 'A bracket is not closed');
    return items.length === 1 ? items[0] : { t: 'tup', items };
  }
  function absValue(): N {
    absDepth++;
    const e = expr();
    absDepth--;
    if (!isSym('|')) throw new ReadError('A | for the size (absolute value) is not closed');
    i++;
    return { t: 'f', f: 'abs', a: e };
  }
  function fnArg(): N {
    if (isSym('(')) {
      i++;
      const saved = absDepth;
      absDepth = 0;
      const e = expr();
      absDepth = saved;
      need(')', 'A bracket is not closed');
      return e;
    }
    if (!peek()) throw new ReadError('Something is missing after the function name');
    // sin 2x, sin x, log 5: the number and letters just after it
    let a = power();
    while (startsFactor() && !(peek()?.k === 'cmd' && (FUNCS[(peek() as { v: string }).v] || ALIAS[(peek() as { v: string }).v] !== undefined))) a = { t: '*', a, b: power() };
    return a;
  }
  function primary(): N {
    const t = toks[i++];
    if (!t) throw new ReadError('Something is missing at the end');
    if (t.k === 'num') return { t: 'n', v: t.v };
    if (t.k === 'let') {
      if (t.v === 'e' && !isSym('_')) return { t: 'v', n: 'e' };
      return { t: 'v', n: subscriptName(t.v) };
    }
    if (t.k === 'text') throw new ReadError(`"${t.v}" cannot be used here`);
    if (t.k === 'sym') {
      if (t.v === '(') return bracket(')');
      if (t.v === '[') return bracket(']');
      if (t.v === '{') {
        const e = expr();
        need('}', 'A { is not closed');
        return e;
      }
      if (t.v === '|') return absValue();
      if (t.v === 'begin:cases') return cases();
      if (t.v === ')' || t.v === '}' || t.v === ']') throw new ReadError('There is a closing bracket without an opening one');
      throw new ReadError(`"${t.v === 'row' ? 'new line' : t.v}" is in the wrong place`);
    }
    // commands
    const c = t.v;
    if (c === 'lfloor') return rounding('floor', 'rfloor');
    if (c === 'lceil') return rounding('ceil', 'rceil');
    if (c === 'frac' || c === 'dfrac' || c === 'tfrac' || c === 'cfrac') {
      const a = group('the top of a fraction'), b = group('the bottom of a fraction');
      return { t: '/', a, b };
    }
    if (c === 'sqrt') {
      let base: N | undefined;
      if (isSym('[')) {
        i++;
        base = expr();
        need(']', 'The small number of a root is not closed');
      }
      const a = isSym('{') ? group('the inside of the root') : power();
      return base ? { t: 'f', f: 'root', a, base } : { t: 'f', f: 'sqrt', a };
    }
    if (c === 'pi') return { t: 'v', n: 'π' };
    if (c === 'infty') return { t: 'n', v: Infinity };
    if (c === 'exponentialE') return { t: 'v', n: 'e' };
    if (GREEK[c]) return { t: 'v', n: subscriptName(GREEK[c]) };
    if (c === 'sum' || c === 'prod') return series(c);
    if (c === 'cdot' || c === 'times') throw new ReadError('× needs a number or letter before it');
    const name = ALIAS[c] !== undefined && ALIAS[c] ? ALIAS[c] : c;
    if (FUNCS[name] || name === 'log') {
      let f = name;
      let base: N | undefined;
      let pow: N | undefined;
      for (let k = 0; k < 2; k++) {
        if (isSym('_') && f === 'log') {
          i++;
          base = script();
        } else if (isSym('^')) {
          i++;
          const p = script();
          if (p.t === 'neg' && p.a.t === 'n' && p.a.v === 1 && INVERSE[f]) f = INVERSE[f];
          else pow = p;
        }
      }
      const a = fnArg();
      let out: N = base ? { t: 'f', f: 'logb', a, base } : { t: 'f', f, a };
      if (pow) out = { t: '^', a: out, b: pow };
      return out;
    }
    throw new ReadError(`\\${c} cannot be drawn`);
  }
  function rounding(f: string, close: string): N {
    const e = expr();
    if (!isCmd(close)) throw new ReadError('A rounding bracket is not closed');
    i++;
    return { t: 'f', f, a: e };
  }
  function group(what: string): N {
    if (isSym('{')) {
      i++;
      if (isSym('}')) throw new ReadError(`Fill in ${what}`);
      const e = expr();
      need('}', `${what[0].toUpperCase()}${what.slice(1)} is not closed`);
      return e;
    }
    const t = toks[i];
    if (!t) throw new ReadError(`Fill in ${what}`);
    if (t.k === 'num') {
      i++;
      const s = String(t.v);
      if (s.length > 1 && /^\d+$/.test(s)) {
        toks.splice(i, 0, { k: 'num', v: Number(s.slice(1)) });
        return { t: 'n', v: Number(s[0]) };
      }
      return { t: 'n', v: t.v };
    }
    return primary();
  }
  function series(kind: 'sum' | 'prod'): N {
    let iv = 'n', lo: N | null = null, hi: N | null = null;
    for (let k = 0; k < 2; k++) {
      if (isSym('_')) {
        i++;
        need('{', 'Write the start like this: n = 1');
        const v = toks[i++];
        if (!v || v.k !== 'let') throw new ReadError('Write the start like this: n = 1');
        iv = v.v;
        need('=', 'Write the start like this: n = 1');
        lo = expr();
        need('}', 'The start of the sum is not closed');
      } else if (isSym('^')) {
        i++;
        hi = script();
      }
    }
    if (!lo || !hi) throw new ReadError('A sum needs a start (below) and an end (above)');
    return { t: kind, i: iv, lo, hi, a: power() };
  }
  function cases(): N {
    const rows: { v: N; c: Rel[] | null }[] = [];
    for (;;) {
      const v = expr();
      let c: Rel[] | null = null;
      if (isSym('&')) {
        i++;
        const t = peek();
        if (t?.k === 'text') {
          i++;
          if (/^if$/i.test(t.v)) c = chain();
          else if (/otherwise|else/i.test(t.v)) c = null;
          else throw new ReadError(`"${t.v}" cannot be used here`);
        } else if (t && !(t.k === 'sym' && (t.v === 'row' || t.v === 'end:cases'))) c = chain();
      }
      rows.push({ v, c });
      if (isSym('row')) {
        i++;
        if (isSym('end:cases')) break;
        continue;
      }
      if (isSym('end:cases')) break;
      throw new ReadError('A piece of the "cases" is not complete');
    }
    i++;
    return { t: 'cases', rows };
  }
  /** a < b ≤ c … */
  function chain(): Rel[] {
    const rels: Rel[] = [];
    let a = expr();
    for (;;) {
      const op = relOp();
      if (!op) break;
      const b = expr();
      rels.push({ op, a, b });
      a = b;
    }
    if (!rels.length) throw new ReadError('A condition needs <, >, ≤, ≥ or =');
    return rels;
  }

  const first: N[] = def ? [{ t: 'v', n: 'y' }] : list();
  const rels: Rel[] = [];
  let left: N[] = first;
  for (;;) {
    const op = relOp();
    if (!op) break;
    if (left.length > 1) throw new ReadError('Only one thing can be on each side of = or <');
    const right = list();
    if (right.length > 1) throw new ReadError('Only one thing can be on each side of = or <');
    rels.push({ op, a: left[0], b: right[0] });
    left = right;
  }
  if (i < toks.length) {
    const t = toks[i];
    if (t.k === 'sym' && (t.v === ')' || t.v === '}' || t.v === ']')) throw new ReadError('There is a closing bracket without an opening one');
    throw new ReadError(`"${t.k === 'num' ? t.v : t.k === 'cmd' ? '\\' + t.v : t.v}" is in the wrong place`);
  }
  if (def && rels.length === 1) rels[0] = { ...rels[0], a: { t: 'v', n: 'y' } };
  return rels.length ? { rels, items: [], def } : { rels: [], items: first };
}

/** Every letter a tree uses (π and e are numbers, not letters). */
export function varsOf(n: N, out = new Set<string>(), bound = new Set<string>()): Set<string> {
  switch (n.t) {
    case 'n':
      break;
    case 'v':
      if (n.n !== 'π' && n.n !== 'e' && !bound.has(n.n)) out.add(n.n);
      break;
    case 'neg':
    case 'fact':
      varsOf(n.a, out, bound);
      break;
    case 'f':
      varsOf(n.a, out, bound);
      if (n.base) varsOf(n.base, out, bound);
      break;
    case 'tup':
      n.items.forEach((x) => varsOf(x, out, bound));
      break;
    case 'sum':
    case 'prod': {
      varsOf(n.lo, out, bound);
      varsOf(n.hi, out, bound);
      const b2 = new Set(bound).add(n.i);
      varsOf(n.a, out, b2);
      break;
    }
    case 'cases':
      for (const r of n.rows) {
        varsOf(r.v, out, bound);
        r.c?.forEach((c) => (varsOf(c.a, out, bound), varsOf(c.b, out, bound)));
      }
      break;
    default:
      varsOf(n.a, out, bound);
      varsOf(n.b, out, bound);
  }
  return out;
}

/** The two versions of a ± b (and ∓). Lines with several ± give every mix (at most 4). */
export function expandPm(n: N): N[] {
  const has = (m: N): boolean => {
    switch (m.t) {
      case 'pm':
        return true;
      case 'n':
      case 'v':
        return false;
      case 'neg':
      case 'fact':
        return has(m.a);
      case 'f':
        return has(m.a) || (!!m.base && has(m.base));
      case 'tup':
        return m.items.some(has);
      case 'sum':
      case 'prod':
        return has(m.a) || has(m.lo) || has(m.hi);
      case 'cases':
        return m.rows.some((r) => has(r.v));
      default:
        return has(m.a) || has(m.b);
    }
  };
  if (!has(n)) return [n];
  const pick = (m: N, sign: 1 | -1): N => {
    switch (m.t) {
      case 'pm': {
        const s = m.minus ? -sign : sign;
        return { t: s > 0 ? '+' : '-', a: pick(m.a, sign), b: pick(m.b, sign) };
      }
      case 'n':
      case 'v':
        return m;
      case 'neg':
      case 'fact':
        return { ...m, a: pick(m.a, sign) };
      case 'f':
        return { ...m, a: pick(m.a, sign), ...(m.base ? { base: pick(m.base, sign) } : {}) };
      case 'tup':
        return { ...m, items: m.items.map((x) => pick(x, sign)) };
      case 'sum':
      case 'prod':
        return { ...m, a: pick(m.a, sign), lo: pick(m.lo, sign), hi: pick(m.hi, sign) };
      case 'cases':
        return { ...m, rows: m.rows.map((r) => ({ ...r, v: pick(r.v, sign) })) };
      default:
        return { ...m, a: pick(m.a, sign), b: pick(m.b, sign) };
    }
  };
  return [pick(n, 1), pick(n, -1)];
}
