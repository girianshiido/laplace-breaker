export function gcd(a, b) {
    while (b !== 0n)
        [a, b] = [b, a % b];
    return a < 0n ? -a : a;
}
export function q(n, d = 1) {
    const numerator = BigInt(n);
    const denominator = BigInt(d);
    if (!denominator)
        throw Error('Le dénominateur doit être non nul.');
    const divisor = gcd(numerator, denominator) * (denominator < 0n ? -1n : 1n);
    return { n: numerator / divisor, d: denominator / divisor };
}
export const zero = q(0);
export const one = q(1);
export const neg = (a) => ({ n: -a.n, d: a.d });
export const plus = (a, b) => q(a.n * b.d + b.n * a.d, a.d * b.d);
export const times = (a, b) => q(a.n * b.n, a.d * b.d);
export const over = (a, b) => q(a.n * b.d, a.d * b.n);
export const eq = (a, b) => a.n === b.n && a.d === b.d;
export const str = (a) => a.d === 1n ? String(a.n) : `${a.n}/${a.d}`;
export const number = (a) => Number(a.n) / Number(a.d);
export function readQ(input) {
    const text = input.trim().replaceAll('−', '-');
    if (!/^[+-]?\d{1,12}(?:\s*\/\s*[+-]?\d{1,12})?$/.test(text)) {
        throw Error('Saisis un entier ou une fraction exacte, par exemple −3/2.');
    }
    const [n, d = '1'] = text.split('/');
    return q(BigInt(n.trim()), BigInt(d.trim()));
}
export const pzero = [zero];
export const pone = [one];
export const ps = [zero, one];
export const isZero = (p) => p.length === 1 && p[0].n === 0n;
export function trim(p) {
    while (p.length > 1 && !p.at(-1).n)
        p.pop();
    return p;
}
export function pAdd(a, b) {
    return trim(Array.from({ length: Math.max(a.length, b.length) }, (_, i) => plus(a[i] ?? zero, b[i] ?? zero)));
}
export const pScale = (a, b) => trim(a.map(x => times(x, b)));
export function pMul(a, b) {
    if (isZero(a) || isZero(b))
        return pzero;
    const output = Array(a.length + b.length - 1).fill(zero);
    a.forEach((v, i) => b.forEach((w, j) => { output[i + j] = plus(output[i + j], times(v, w)); }));
    return trim(output);
}
export const pEq = (a, b) => a.length === b.length && a.every((v, i) => eq(v, b[i]));
export const pEval = (a, x) => a.reduceRight((v, w) => plus(w, times(v, x)), zero);
export function pDivide(a, b) {
    if (isZero(b))
        throw Error('Le polynôme diviseur est nul.');
    const quotient = Array(Math.max(1, a.length - b.length + 1)).fill(zero);
    let remainder = a;
    while (!isZero(remainder) && remainder.length >= b.length) {
        const degree = remainder.length - b.length;
        const coefficient = over(remainder.at(-1), b.at(-1));
        quotient[degree] = coefficient;
        const correction = [...Array(degree).fill(zero), ...pScale(b, neg(coefficient))];
        remainder = pAdd(remainder, correction);
    }
    return [trim(quotient), remainder];
}
export function rf(n, d = pone) {
    if (isZero(d))
        throw Error('La division par une expression identiquement nulle est impossible.');
    if (isZero(n))
        return { n: pzero, d: pone };
    let a = n;
    let b = d;
    while (!isZero(b))
        [a, b] = [b, pDivide(a, b)[1]];
    const nn = pDivide(n, a)[0];
    const dd = pDivide(d, a)[0];
    const scale = over(one, dd.at(-1));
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
export const rAdd = (a, b) => rf(pAdd(pMul(a.n, b.d), pMul(b.n, a.d)), pMul(a.d, b.d));
export const rNeg = (a) => ({ n: pScale(a.n, q(-1)), d: a.d });
export const rMul = (a, b) => rf(pMul(a.n, b.n), pMul(a.d, b.d));
export const rDiv = (a, b) => rf(pMul(a.n, b.d), pMul(a.d, b.n));
export const rEq = (a, b) => pEq(a.n, b.n) && pEq(a.d, b.d);
