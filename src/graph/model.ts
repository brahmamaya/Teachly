// What one typed line means as a graph: which letter goes across and which goes up, what kind of picture it is
// (line, parabola, circle, region, points …), which letters become sliders, and fast functions to work it out.

import { ATRIG, expandPm, FUNCS, type N, parse, ReadError, type Rel, type RelOp, type Statement, TRIG, varsOf } from './parse';

/** Values of the letters: [across, up, ...sliders]. Filled in by the caller before working anything out. */
export type Env = Float64Array;
type C = (env: Env) => number;

/** A piece of a graph, in maths units. */
export type Plot =
  | { kind: 'fx'; f: (h: number) => number; dashed?: boolean }
  | { kind: 'fy'; f: (v: number) => number; dashed?: boolean }
  | { kind: 'polar'; f: (th: number) => number; t0: number; t1: number; deg: boolean }
  | { kind: 'param'; fx: (t: number) => number; fy: (t: number) => number; t0: number; t1: number }
  | { kind: 'points'; get: () => [number, number][] }
  | { kind: 'implicit'; g: (h: number, v: number) => number; dashed?: boolean }
  | { kind: 'region'; inside: (h: number, v: number) => boolean; edges: { g: (h: number, v: number) => number; dashed: boolean }[] };

export interface Analysis {
  plots: Plot[];
  /** Letter across (x, t …) and up (y, v …). */
  across: string;
  up: string;
  /** Letters that are not on an axis: each gets a slider. */
  sliders: string[];
  /** Short name for the row: "Straight line", "Circle", "Shaded region" … */
  kind: string;
  env: Env;
  /** Which slot of env each slider is in. */
  slot: Record<string, number>;
}

const ACROSS = ['x', 't', 'θ', 'r', 'n', 's', 'u', 'w'];
const UP = ['y', 'v', 'r', 'f', 'g', 'h', 'F', 'P', 'E', 's', 'a'];

/** Default value of a slider letter. */
export function sliderStart(name: string): number {
  // g and u as in physics problems (9.8 m/s², 10 m/s), so a projectile looks like one at once
  return name === 'g' ? 9.8 : name === 'u' ? 10 : name === 'c' || name === 'φ' || name === 'd' ? 0 : 1;
}

/** Make a fast function from a tree. `idx` maps letters to env slots; deg = trigonometry in degrees. */
export function compile(n: N, idx: Record<string, number>, deg: boolean): C {
  const k = deg ? Math.PI / 180 : 1;
  const go = (m: N, bound: Record<string, number>): C => {
    switch (m.t) {
      case 'n': {
        const v = m.v;
        return () => v;
      }
      case 'v': {
        if (m.n in bound) {
          const j = bound[m.n];
          return (e) => e[j];
        }
        if (m.n === 'π') return () => Math.PI;
        if (m.n === 'e') return () => Math.E;
        const j = idx[m.n];
        if (j === undefined) throw new ReadError(`Unknown letter ${m.n}`);
        return (e) => e[j];
      }
      case 'neg': {
        const a = go(m.a, bound);
        return (e) => -a(e);
      }
      case '+': {
        const a = go(m.a, bound), b = go(m.b, bound);
        return (e) => a(e) + b(e);
      }
      case '-': {
        const a = go(m.a, bound), b = go(m.b, bound);
        return (e) => a(e) - b(e);
      }
      case '*': {
        const a = go(m.a, bound), b = go(m.b, bound);
        return (e) => a(e) * b(e);
      }
      case '/': {
        const a = go(m.a, bound), b = go(m.b, bound);
        return (e) => a(e) / b(e);
      }
      case '^': {
        const a = go(m.a, bound), b = go(m.b, bound);
        // (−8)^(1/3) = −2, like a teacher expects (Math.pow gives NaN)
        return (e) => {
          const x = a(e), p = b(e);
          if (x < 0 && !Number.isInteger(p)) {
            const q = 1 / p;
            if (Number.isInteger(Math.round(q)) && Math.abs(q - Math.round(q)) < 1e-9 && Math.round(q) % 2 !== 0) return -Math.pow(-x, p);
          }
          return Math.pow(x, p);
        };
      }
      case 'fact': {
        const a = go(m.a, bound);
        return (e) => {
          const v = Math.round(a(e));
          if (v < 0 || v > 170) return NaN;
          let r = 1;
          for (let j = 2; j <= v; j++) r *= j;
          return r;
        };
      }
      case 'pm':
        throw new ReadError('±');
      case 'tup':
        throw new ReadError('A point (a, b) cannot be used inside a formula');
      case 'f': {
        const a = go(m.a, bound);
        if (m.f === 'root') {
          const b = go(m.base!, bound);
          return (e) => {
            const x = a(e), r = b(e);
            return x < 0 && Math.round(r) % 2 === 1 ? -Math.pow(-x, 1 / r) : Math.pow(x, 1 / r);
          };
        }
        if (m.f === 'logb') {
          const b = go(m.base!, bound);
          return (e) => Math.log(a(e)) / Math.log(b(e));
        }
        const f = FUNCS[m.f];
        if (!f) throw new ReadError(`${m.f} cannot be drawn`);
        if (TRIG.has(m.f)) return (e) => f(a(e) * k);
        if (ATRIG.has(m.f)) return (e) => f(a(e)) / k;
        return (e) => f(a(e));
      }
      case 'sum':
      case 'prod': {
        const lo = go(m.lo, bound), hi = go(m.hi, bound);
        // the counting letter gets its own slot at the end of env
        const j = Object.keys(idx).length + Object.keys(bound).length + 8;
        const body = go(m.a, { ...bound, [m.i]: j });
        const isSum = m.t === 'sum';
        return (e) => {
          const a0 = Math.ceil(lo(e)), a1 = Math.floor(hi(e));
          if (!isFinite(a0) || !isFinite(a1) || a1 - a0 > 10000) return NaN;
          let r = isSum ? 0 : 1;
          for (let q = a0; q <= a1; q++) {
            e[j] = q;
            r = isSum ? r + body(e) : r * body(e);
          }
          return r;
        };
      }
      case 'cases': {
        const rows = m.rows.map((r) => ({ v: go(r.v, bound), c: r.c ? r.c.map((c) => relTest(c, go(c.a, bound), go(c.b, bound))) : null }));
        return (e) => {
          for (const r of rows) if (!r.c || r.c.every((t) => t(e))) return r.v(e);
          return NaN;
        };
      }
    }
  };
  return go(n, {});
}

function relTest(c: Rel, a: C, b: C): (e: Env) => boolean {
  switch (c.op) {
    case '<':
      return (e) => a(e) < b(e);
    case '>':
      return (e) => a(e) > b(e);
    case '<=':
      return (e) => a(e) <= b(e);
    case '>=':
      return (e) => a(e) >= b(e);
    default:
      return (e) => Math.abs(a(e) - b(e)) < 1e-9;
  }
}

const isVar = (n: N, name?: string): n is { t: 'v'; n: string } => n.t === 'v' && (name === undefined || n.n === name);
const sub = (a: N, b: N): N => ({ t: '-', a, b });

/**
 * Work out what a typed line means. `deg`: trigonometry in degrees. `prefer`: the letter the teacher chose to go
 * across (for lines like v = u + at with several letters).
 */
export function analyze(latex: string, deg = false, prefer?: string): Analysis {
  const st: Statement = parse(latex);
  const all = new Set<string>();
  for (const r of st.rels) (varsOf(r.a, all), varsOf(r.b, all));
  for (const it of st.items) varsOf(it, all);
  if (st.def) all.add(st.def);
  const has = (n: string) => {
    const s = new Set<string>();
    for (const r of st.rels) (varsOf(r.a, s), varsOf(r.b, s));
    for (const it of st.items) varsOf(it, s);
    return s.has(n);
  };

  // Which letters go on the axes.
  let across = 'x', up = 'y';
  let mode: 'xy' | 'polar' | 'param' | 'points' = 'xy';
  const pick = (cands: string[], from: Set<string>, not?: string) => cands.find((c) => from.has(c) && c !== not);

  if (!st.rels.length && st.items.length && st.items.every((it) => it.t === 'tup')) {
    const free = new Set<string>();
    st.items.forEach((it) => varsOf(it, free));
    if (st.items.length === 1 && (st.items[0] as { items: N[] }).items.length === 2 && free.size >= 1) {
      mode = 'param';
      across = free.has('t') ? 't' : free.has('θ') ? 'θ' : [...free][0];
    } else mode = 'points';
  } else if (st.rels.length === 1 && st.rels[0].op === '=' && isVar(st.rels[0].a, 'r') && (has('θ') || !varsOf(st.rels[0].b).size) && !has('x') && !has('y')) {
    // r = 2θ, r = 1 + cos θ, and r = 2 (a circle, as in polar graphs)
    mode = 'polar';
    across = 'θ';
    up = 'r';
  } else if (st.def) {
    across = st.def;
    up = 'y';
  } else if (!(has('x') && has('y'))) {
    // Not both x and y: physics letters (v = u + at, s = ut + ½at², F = kx), y = 2t + 1, x = 3, y > 2 …
    const letters = new Set<string>();
    for (const r of st.rels) (varsOf(r.a, letters), varsOf(r.b, letters));
    for (const it of st.items) varsOf(it, letters);
    const chooseAcross = (from: Set<string>) => (prefer && from.has(prefer) && prefer) || pick(ACROSS, from) || [...from].find((l) => l !== 'y') || 'x';
    const one = st.rels.length === 1 && st.rels[0].op === '=' ? st.rels[0] : null;
    const lhs = one && isVar(one.a) && !varsOf(one.b).has(one.a.n) ? { name: one.a.n, rest: varsOf(one.b) } : one && isVar(one.b) && !varsOf(one.a).has(one.b.n) ? { name: one.b.n, rest: varsOf(one.a) } : null;
    if (lhs && !(lhs.name === 'x' && !lhs.rest.size)) {
      // "v = …": v goes up, a letter of the right side goes across (y = 3: a flat line across x)
      up = lhs.name;
      across = lhs.rest.size ? chooseAcross(lhs.rest) : 'x';
    } else if (lhs) {
      across = 'x'; // x = 3: a vertical line
      up = 'y';
    } else {
      across = chooseAcross(letters);
      up = letters.has('y') && across !== 'y' ? 'y' : pick(UP, letters, across) || [...letters].find((l) => l !== across) || 'y';
    }
  }
  const sliders = [...all].filter((v) => v !== across && v !== up).sort();
  const slot: Record<string, number> = {};
  const idx: Record<string, number> = { [across]: 0, [up]: 1 };
  sliders.forEach((s, j) => {
    slot[s] = 2 + j;
    idx[s] = 2 + j;
  });
  const env = new Float64Array(2 + sliders.length + 64);
  sliders.forEach((s) => (env[slot[s]] = sliderStart(s)));
  const fx = (c: C) => (h: number) => {
    env[0] = h;
    return c(env);
  };
  const fy = (c: C) => (v: number) => {
    env[1] = v;
    return c(env);
  };
  const gxy = (c: C) => (h: number, v: number) => {
    env[0] = h;
    env[1] = v;
    return c(env);
  };
  const plots: Plot[] = [];
  let kind = 'Graph';

  if (mode === 'points' || mode === 'param') {
    if (mode === 'param') {
      const tup = st.items[0] as { items: N[] };
      const tIdx: Record<string, number> = { ...idx, [across]: 0 };
      const a = compile(tup.items[0], tIdx, deg), b = compile(tup.items[1], tIdx, deg);
      const trig = JSON.stringify(tup.items).match(/"f":"(sin|cos|tan|sec|csc|cot)"/);
      plots.push({ kind: 'param', fx: fx(a), fy: fx(b), t0: trig ? 0 : -10, t1: trig ? (deg ? 360 : 2 * Math.PI) : 10 });
      // across/up for the axes stay x and y
      return { plots, across: 'x', up: 'y', sliders: sliders.filter((s) => s !== across), kind: 'Curve from t (parametric)', env, slot };
    }
    // (worked out each time they are drawn, so they move with their sliders)
    const ps = st.items.map((it) => {
      const tup = it as { items: N[] };
      if (tup.items.length !== 2) throw new ReadError('A point has two numbers: (2, 3)');
      return [compile(tup.items[0], idx, deg), compile(tup.items[1], idx, deg)] as const;
    });
    plots.push({ kind: 'points', get: () => ps.map(([a, b]) => [a(env), b(env)] as [number, number]) });
    return { plots, across: 'x', up: 'y', sliders, kind: ps.length === 1 ? 'Point' : `${ps.length} points`, env, slot };
  }

  if (!st.rels.length) {
    // Just an expression: up = expression
    if (st.items.length !== 1) throw new ReadError('Write one formula, or points like (1, 2), (3, 4)');
    for (const v of expandPm(st.items[0])) plots.push({ kind: 'fx', f: fx(compile(v, idx, deg)) });
    kind = describeFx(plots);
    return { plots, across, up, sliders, kind, env, slot };
  }

  if (mode === 'polar') {
    const r = st.rels[0];
    for (const v of expandPm(r.b)) {
      const f = fx(compile(v, idx, deg));
      // a spiral (r = θ) keeps growing: draw more turns; a closed curve repeats after one turn
      const full = deg ? 360 : 2 * Math.PI;
      const periodic = [0.3, 1.1, 2.3].every((t) => Math.abs(f(t) - f(t + full)) < 1e-6 * (1 + Math.abs(f(t))));
      plots.push({ kind: 'polar', f, t0: 0, t1: periodic ? full : full * 3, deg });
    }
    return { plots, across: 'x', up: 'y', sliders: sliders.filter((s) => s !== 'θ' && s !== 'r'), kind: 'Polar curve', env, slot };
  }

  const single = st.rels.length === 1 ? st.rels[0] : null;
  if (single && single.op === '=') {
    const { a, b } = single;
    // up = f(across)
    if (isVar(a, up) && !varsOf(b).has(up)) {
      for (const v of expandPm(b)) plots.push({ kind: 'fx', f: fx(compile(v, idx, deg)) });
      kind = describeFx(plots);
      return { plots, across, up, sliders, kind, env, slot };
    }
    if (isVar(b, up) && !varsOf(a).has(up)) {
      for (const v of expandPm(a)) plots.push({ kind: 'fx', f: fx(compile(v, idx, deg)) });
      kind = describeFx(plots);
      return { plots, across, up, sliders, kind, env, slot };
    }
    // across = g(up): x = 3, x = y², x = ±√(9 − y²)
    if (isVar(a, across) && !varsOf(b).has(across)) {
      for (const v of expandPm(b)) plots.push({ kind: 'fy', f: fy(compile(v, idx, deg)) });
      kind = varsOf(b).has(up) ? 'Curve (sideways)' : 'Vertical line';
      return { plots, across, up, sliders, kind, env, slot };
    }
    if (isVar(b, across) && !varsOf(a).has(across)) {
      for (const v of expandPm(a)) plots.push({ kind: 'fy', f: fy(compile(v, idx, deg)) });
      kind = varsOf(a).has(up) ? 'Curve (sideways)' : 'Vertical line';
      return { plots, across, up, sliders, kind, env, slot };
    }
    // anything else: the curve where both sides are equal
    for (const l of expandPm(a)) for (const r of expandPm(b)) plots.push({ kind: 'implicit', g: gxy(compile(sub(l, r), idx, deg)) });
    kind = describeImplicit(plots[0] as { g: (h: number, v: number) => number });
    return { plots, across, up, sliders, kind, env, slot };
  }

  // Inequalities (and chains like 0 < y < x): the region where all of them hold, with its edges
  if (st.rels.some((r) => r.op === '=')) throw new ReadError('Use = on its own, or only <, >, ≤, ≥ together');
  const tests: ((e: Env) => boolean)[] = [];
  const edges: { g: (h: number, v: number) => number; dashed: boolean }[] = [];
  for (const r of st.rels) {
    if (expandPm(r.a).length > 1 || expandPm(r.b).length > 1) throw new ReadError('± cannot be used with < or >');
    const ca = compile(r.a, idx, deg), cb = compile(r.b, idx, deg);
    tests.push(relTest(r, ca, cb));
    const d = compile(sub(r.a, r.b), idx, deg);
    edges.push({ g: gxy(d), dashed: r.op === '<' || r.op === '>' });
  }
  plots.push({
    kind: 'region',
    inside: (h, v) => {
      env[0] = h;
      env[1] = v;
      return tests.every((t) => t(env));
    },
    edges,
  });
  return { plots, across, up, sliders, kind: 'Shaded region', env, slot };
}

/** Name of a curve y = f(x) for the row: straight line, parabola, cubic, wave … */
function describeFx(plots: Plot[]): string {
  if (plots.length > 1) return 'Two curves (±)';
  const f = (plots[0] as { f: (h: number) => number }).f;
  const xs = [-2.3, -1.1, 0.4, 1.7, 2.9];
  const ys = xs.map(f);
  if (ys.some((y) => !isFinite(y))) return 'Curve';
  const near = (a: number, b: number) => Math.abs(a - b) < 1e-6 * (1 + Math.abs(a) + Math.abs(b));
  if (ys.every((y) => near(y, ys[0]))) return 'Horizontal line';
  // fit through the first points and check the others
  const fits = (deg: number) => {
    const n = deg + 1;
    // Lagrange through the first n points
    const p = (x: number) => {
      let s = 0;
      for (let i = 0; i < n; i++) {
        let l = 1;
        for (let j = 0; j < n; j++) if (j !== i) l *= (x - xs[j]) / (xs[i] - xs[j]);
        s += ys[i] * l;
      }
      return s;
    };
    return [3.7, -3.1, 5.3].every((x) => near(p(x), f(x)));
  };
  if (fits(1)) return 'Straight line';
  if (fits(2)) return 'Parabola';
  if (fits(3)) return 'Cubic curve';
  const per = [0.5, 1.5, 2.5].every((x) => near(f(x), f(x + 2 * Math.PI)) || near(f(x), f(x + 360)));
  if (per) return 'Wave';
  return 'Curve';
}

/** Circle, ellipse, parabola or hyperbola for a curve written with x and y (a conic), else just "Curve". */
function describeImplicit(p: { g: (h: number, v: number) => number }): string {
  const g = p.g;
  // g = A x² + B xy + C y² + D x + E y + F ?
  const pts: [number, number][] = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [2, -1], [-1.5, 2.5], [0.7, -2.2]];
  const vals = pts.map(([x, y]) => g(x, y));
  if (vals.some((v) => !isFinite(v))) return 'Curve';
  const F = vals[0];
  const A = (vals[1] + vals[2]) / 2 - F, D = (vals[1] - vals[2]) / 2;
  const Cc = (vals[3] + vals[4]) / 2 - F, E = (vals[3] - vals[4]) / 2;
  const B = vals[5] - (A + Cc + D + E + F);
  const q = (x: number, y: number) => A * x * x + B * x * y + Cc * y * y + D * x + E * y + F;
  const scale = 1 + Math.max(...vals.map(Math.abs));
  if (![6, 7, 8].every((i) => Math.abs(q(...pts[i]) - vals[i]) < 1e-6 * scale)) return 'Curve';
  if (Math.abs(A) < 1e-9 && Math.abs(B) < 1e-9 && Math.abs(Cc) < 1e-9) return 'Straight line';
  const disc = B * B - 4 * A * Cc;
  if (Math.abs(disc) < 1e-9 * scale * scale) return 'Parabola';
  if (disc > 0) return 'Hyperbola';
  if (Math.abs(B) < 1e-9 && Math.abs(A - Cc) < 1e-9 * scale) {
    const cx = -D / (2 * A), cy = -E / (2 * A);
    const r2 = cx * cx + cy * cy - F / A;
    if (r2 <= 0) return 'No points (radius² < 0)';
    const r = Math.sqrt(r2);
    const t = (v: number) => String(+v.toFixed(2));
    return `Circle · radius ${t(r)}${Math.abs(cx) > 1e-9 || Math.abs(cy) > 1e-9 ? ` · centre (${t(cx)}, ${t(cy)})` : ''}`;
  }
  return 'Ellipse';
}

/** Is this relation op strict (drawn dashed)? */
export const strict = (op: RelOp): boolean => op === '<' || op === '>';
