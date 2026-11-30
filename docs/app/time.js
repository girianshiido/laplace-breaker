import { one, q, plus, times, str, zero } from './exact.js';
import { C, E, T, pow, product, sum } from './expression.js';
export function collectTime(terms) {
    const values = new Map();
    for (const term of terms) {
        const key = term.degree + ':' + str(term.rate);
        const coefficient = plus(values.get(key)?.coefficient ?? zero, term.coefficient);
        values.set(key, { ...term, coefficient });
    }
    return [...values.values()].filter(term => term.coefficient.n !== 0n);
}
function multiply(a, b) {
    return collectTime(a.flatMap(x => b.map(y => {
        const degree = x.degree + y.degree;
        if (degree > 16)
            throw Error('Le degré de la partie polynomiale est trop élevé.');
        return { rate: plus(x.rate, y.rate), degree, coefficient: times(x.coefficient, y.coefficient) };
    })));
}
export function timeTerms(e) {
    switch (e.kind) {
        case 'q': return collectTime([{ rate: zero, degree: 0, coefficient: e.value }]);
        case 'exp': return [{ rate: e.value, degree: 0, coefficient: one }];
        case 't': return [{ rate: zero, degree: 1, coefficient: one }];
        case 'sum': return collectTime(e.terms.flatMap(timeTerms));
        case 'product': return e.terms.map(timeTerms).reduce(multiply);
        case 'power': {
            const base = timeTerms(e.child);
            return Array.from({ length: e.degree }, () => base).reduce(multiply);
        }
        default: throw Error('Identifie d’abord les originaux de tous les blocs.');
    }
}
export function expressionForTime(basis) {
    return sum(...basis.map(({ degree, rate, coefficient }) => product(C(coefficient), degree ? pow(T, degree) : C(1), rate.n ? E(rate) : C(1))));
}
export function derivativeOf(basis) {
    return collectTime(basis.flatMap(term => {
        const exponentialPart = { ...term, coefficient: times(term.coefficient, term.rate) };
        return term.degree ? [
            { ...term, degree: term.degree - 1, coefficient: times(term.coefficient, q(term.degree)) },
            exponentialPart,
        ] : [exponentialPart];
    }));
}
