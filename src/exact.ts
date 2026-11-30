export type Q = Readonly<{ n: bigint; d: bigint }>;

export function gcd(a: bigint, b: bigint): bigint {
  while (b !== 0n) [a, b] = [b, a % b];
  return a < 0n ? -a : a;
}

export function q(n: bigint | number, d: bigint | number = 1): Q {
  const numerator = BigInt(n);
  const denominator = BigInt(d);
  if (!denominator) throw Error('Le dénominateur doit être non nul.');
  const divisor = gcd(numerator, denominator) * (denominator < 0n ? -1n : 1n);
  return { n: numerator / divisor, d: denominator / divisor };
}
export const zero = q(0);
export const one = q(1);
export const neg = (a: Q): Q => ({ n: -a.n, d: a.d });
export const plus = (a: Q, b: Q) => q(a.n * b.d + b.n * a.d, a.d * b.d);
export const times = (a: Q, b: Q) => q(a.n * b.n, a.d * b.d);
export const over = (a: Q, b: Q) => q(a.n * b.d, a.d * b.n);
export const eq = (a: Q, b: Q) => a.n === b.n && a.d === b.d;
export const str = (a: Q) => a.d === 1n ? String(a.n) : `${a.n}/${a.d}`;
export const number = (a: Q) => Number(a.n) / Number(a.d);

export function readQ(input: string): Q {
  const text = input.trim().replaceAll('−', '-');
  if (!/^[+-]?\d{1,12}(?:\s*\/\s*[+-]?\d{1,12})?$/.test(text)) {
    throw Error('Saisis un entier ou une fraction exacte, par exemple −3/2.');
  }
  const [n, d = '1'] = text.split('/');
  return q(BigInt(n.trim()), BigInt(d.trim()));
}

export type Poly = readonly Q[];
export const pzero: Poly = [zero];
export const pone: Poly = [one];
export const ps: Poly = [zero, one];
export const isZero = (p: Poly) => p.length === 1 && p[0].n === 0n;
export function trim(p: Q[]): Poly {
  while (p.length > 1 && !p.at(-1)!.n) p.pop();
  return p;
}
export function pAdd(a: Poly, b: Poly): Poly {
  return trim(Array.from({ length: Math.max(a.length, b.length) }, (_, i) => plus(a[i] ?? zero, b[i] ?? zero)));
}
export const pScale = (a: Poly, b: Q): Poly => trim(a.map(x => times(x, b)));
export function pMul(a: Poly, b: Poly): Poly {
  if (isZero(a) || isZero(b)) return pzero;
  const output = Array<Q>(a.length + b.length - 1).fill(zero);
  a.forEach((v, i) => b.forEach((w, j) => { output[i + j] = plus(output[i + j], times(v, w)); }));
  return trim(output);
}
export const pEq = (a: Poly, b: Poly) => a.length === b.length && a.every((v, i) => eq(v, b[i]));
export const pEval = (a: Poly, x: Q) => a.reduceRight((v, w) => plus(w, times(v, x)), zero);

export function pDivide(a: Poly, b: Poly): [Poly, Poly] {
  if (isZero(b)) throw Error('Le polynôme diviseur est nul.');
  const quotient = Array<Q>(Math.max(1, a.length - b.length + 1)).fill(zero);
  let remainder = a;
  while (!isZero(remainder) && remainder.length >= b.length) {
    const degree = remainder.length - b.length;
    const coefficient = over(remainder.at(-1)!, b.at(-1)!);
    quotient[degree] = coefficient;
    const correction = [...Array<Q>(degree).fill(zero), ...pScale(b, neg(coefficient))];
    remainder = pAdd(remainder, correction);
  }
  return [trim(quotient), remainder];
}

export type RF = Readonly<{ n: Poly; d: Poly }>;
export function rf(n: Poly, d: Poly = pone): RF {
  if (isZero(d)) throw Error('La division par une expression identiquement nulle est impossible.');
  if (isZero(n)) return { n: pzero, d: pone };
  let a = n;
  let b = d;
  while (!isZero(b)) [a, b] = [b, pDivide(a, b)[1]];
  const nn = pDivide(n, a)[0];
  const dd = pDivide(d, a)[0];
  const scale = over(one, dd.at(-1)!);
  const result = { n: pScale(nn, scale), d: pScale(dd, scale) };
  for (const p of [result.n, result.d]) {
    if (p.length > 17 || p.some(x => String(x.n).length > 100 || String(x.d).length > 100)) {
      throw Error('Cette expression dépasse la taille algébrique prise en charge.');
    }
  }
  return result;
}
export const rz = rf(pzero);
export const ro = rf(pone);
export const rAdd = (a: RF, b: RF) => rf(pAdd(pMul(a.n, b.d), pMul(b.n, a.d)), pMul(a.d, b.d));
export const rNeg = (a: RF) => ({ n: pScale(a.n, q(-1)), d: a.d });
export const rMul = (a: RF, b: RF) => rf(pMul(a.n, b.n), pMul(a.d, b.d));
export const rDiv = (a: RF, b: RF) => rf(pMul(a.n, b.d), pMul(a.d, b.n));
export const rEq = (a: RF, b: RF) => pEq(a.n, b.n) && pEq(a.d, b.d);
