import { type Q, type Poly, type RF, q, eq, one, neg, zero, ps, rf, rz, ro, isZero, rAdd, rDiv, rMul, rEq } from './exact.js';

export type Expr =
  | { kind: 'q' | 'exp'; value: Q }
  | { kind: 's' | 'Y' | 'y' | 'derivative' | 'initial' }
  | { kind: 'sum' | 'product'; terms: Expr[] }
  | { kind: 'fraction'; top: Expr; bottom: Expr }
  | { kind: 'power'; child: Expr; degree: number }
  | { kind: 'L' | 'I'; child: Expr };

export type Equation = Readonly<{ left: Expr; right: Expr }>;
export const C = (value: Q | number): Expr => ({ kind: 'q', value: typeof value === 'number' ? q(value) : value });
export const E = (value: Q): Expr => ({ kind: 'exp', value });
export const S: Expr = { kind: 's' };
export const Y: Expr = { kind: 'Y' };
export const y: Expr = { kind: 'y' };
export const initial: Expr = { kind: 'initial' };
export const derivative: Expr = { kind: 'derivative' };
export const L = (child: Expr): Expr => ({ kind: 'L', child });
export const I = (child: Expr): Expr => ({ kind: 'I', child });
export const frac = (top: Expr, bottom: Expr): Expr => ({ kind: 'fraction', top, bottom });
export const pow = (child: Expr, degree: number): Expr => degree === 1 ? child : { kind: 'power', child, degree };
export const terms = (e: Expr) => e.kind === 'sum' ? e.terms : [e];
export const isC = (e: Expr, n: number) => e.kind === 'q' && eq(e.value, q(n));
export function sum(...children: Expr[]): Expr {
  const items = children.flatMap(terms).filter(e => !isC(e, 0));
  return items.length < 2 ? items[0] ?? C(0) : { kind: 'sum', terms: items };
}
export function product(...children: Expr[]): Expr {
  const items = children.flatMap(e => e.kind === 'product' ? e.terms : [e]).filter(e => !isC(e, 1));
  return items.length < 2 ? items[0] ?? C(1) : { kind: 'product', terms: items };
}
export function negative(e: Expr): Expr {
  if (e.kind === 'q') return C(neg(e.value));
  if (e.kind === 'product' && e.terms[0].kind === 'q') return product(C(neg(e.terms[0].value)), ...e.terms.slice(1));
  if (e.kind === 'fraction') return frac(negative(e.top), e.bottom);
  return product(C(-1), e);
}

export const splitSign = (e: Expr): [boolean, Expr] => {
  if (e.kind === 'fraction') {
    const [sign, top] = splitSign(e.top);
    return [sign, sign ? frac(top, e.bottom) : e];
  }
  const lead = e.kind === 'product' ? e.terms[0] : e;
  const sign = lead.kind === 'q' && lead.value.n < 0n;
  return [sign, sign ? negative(e) : e];
};
export function children(e: Expr): Expr[] {
  switch (e.kind) {
    case 'sum': case 'product': return e.terms;
    case 'fraction': return [e.top, e.bottom];
    case 'power': case 'L': case 'I': return [e.child];
    default: return [];
  }
}
export const contains = (e: Expr, ...kinds: Expr['kind'][]): boolean =>
  kinds.includes(e.kind) || children(e).some(child => contains(child, ...kinds));
export const serialize = (value: unknown) => JSON.stringify(value, (_, v) => typeof v === 'bigint' ? String(v) : v);
export const same = (a: Expr, b: Expr) => serialize(a) === serialize(b);

export type Path = `left${string}` | `right${string}`;
export const sideOf = (path: Path): keyof Equation => path.split('.')[0] as keyof Equation;
export const parentOf = (path: Path) => path.includes('.') ? path.slice(0, path.lastIndexOf('.')) as Path : null;
export function at(equation: Equation, path: Path): Expr {
  const [side, ...indexes] = path.split('.');
  if (side !== 'left' && side !== 'right') throw Error('Sélection périmée.');
  let current = equation[side];
  for (const index of indexes) {
    if (!/^\d+$/.test(index) || !children(current)[Number(index)]) throw Error('Sélection périmée.');
    current = children(current)[Number(index)];
  }
  return current;
}
export function replace(equation: Equation, path: Path, next: Expr): Equation {
  const parent = parentOf(path);
  if (!parent) return { ...equation, [sideOf(path)]: next };
  const expression = at(equation, parent);
  const parts = children(expression).slice();
  parts[Number(path.split('.').at(-1))] = next;
  let updated: Expr;
  switch (expression.kind) {
    case 'sum': updated = sum(...parts); break;
    case 'product': updated = product(...parts); break;
    case 'fraction': updated = frac(parts[0], parts[1]); break;
    case 'power': case 'L': case 'I': updated = { ...expression, child: parts[0] }; break;
    default: throw Error('Cette sous-expression ne possède pas de bloc interne.');
  }
  return replace(equation, parent, updated);
}

export type Affine = Readonly<{ a: RF; b: RF }>;
export const independent = (a: Affine) => isZero(a.a.n);
export const affineAdd = (a: Affine, b: Affine): Affine => ({ a: rAdd(a.a, b.a), b: rAdd(a.b, b.b) });
export function affineMul(a: Affine, b: Affine): Affine {
  if (!independent(a) && !independent(b)) throw Error('Les produits non affines en Y sortent du périmètre.');
  return { a: rAdd(rMul(a.a, b.b), rMul(a.b, b.a)), b: rMul(a.b, b.b) };
}
export function affine(e: Expr): Affine {
  switch (e.kind) {
    case 'q': return { a: rz, b: rf([e.value]) };
    case 's': return { a: rz, b: rf(ps) };
    case 'Y': return { a: ro, b: rz };
    case 'sum': return e.terms.map(affine).reduce(affineAdd);
    case 'product': return e.terms.map(affine).reduce(affineMul);
    case 'fraction': {
      const divisor = affine(e.bottom);
      if (!independent(divisor)) throw Error('Le diviseur doit être indépendant de l’inconnue.');
      const value = affine(e.top);
      return { a: rDiv(value.a, divisor.b), b: rDiv(value.b, divisor.b) };
    }
    case 'power': {
      const base = affine(e.child);
      if (!independent(base)) throw Error('Une puissance de Y sort du périmètre.');
      return { a: rz, b: Array.from({ length: e.degree }).reduce<RF>(acc => rMul(acc, base.b), ro) };
    }
    default: throw Error('Évalue les transformées et remplace les conditions initiales dans cette expression.');
  }
}
export const affineEq = (a: Affine, b: Affine) => rEq(a.a, b.a) && rEq(a.b, b.b);

export function polyExpr(p: Poly): Expr {
  return sum(...p.map((coefficient, degree) => {
    if (!coefficient.n) return C(0);
    return degree ? product(C(coefficient), pow(S, degree)) : C(coefficient);
  }).reverse());
}
export const rfExpr = (value: RF) => value.d.length === 1 ? polyExpr(value.n) : frac(polyExpr(value.n), polyExpr(value.d));
export function affineExpr(value: Affine): Expr {
  const coefficient = rfExpr(value.a);
  return sum(independent(value) ? C(0) : product(coefficient, Y), rfExpr(value.b));
}
export const poleFactor = (rate: Q) => sum(S, C(neg(rate)));

export function uniqueTerms(entries: Array<[Q, Q]>): Array<[Q, Q]> {
  const collected = new Map<string, [Q, Q]>();
  for (const [rate, value] of entries) {
    const key = `${rate.n}/${rate.d}`;
    const previous = collected.get(key)?.[1] ?? zero;
    collected.set(key, [rate, q(previous.n * value.d + value.n * previous.d, previous.d * value.d)]);
  }
  return [...collected.values()].filter(([, value]) => value.n !== 0n);
}

export function timeTerms(e: Expr): Array<[Q, Q]> {
  switch (e.kind) {
    case 'q': return [[zero, e.value]];
    case 'exp': return [[e.value, one]];
    case 'sum': return uniqueTerms(e.terms.flatMap(timeTerms));
    case 'product': return e.terms.map(timeTerms).reduce((a, b) =>
      uniqueTerms(a.flatMap(([r, c]) => b.map(([s, d]): [Q, Q] => [q(r.n * s.d + s.n * r.d, r.d * s.d), q(c.n * d.n, c.d * d.d)]))));
    default: throw Error('Identifie d’abord les originaux de tous les blocs.');
  }
}
