import { type Q, one, q, plus, times, neg, str, zero, eq } from './exact.js';
import { type Expr, C, E, T, trig, delay, pow, product, sum } from './expression.js';

export interface TimeTerm {
  rate: Q;
  degree: number;
  coefficient: Q;
  wave?: 'sin' | 'cos';
  frequency?: Q;
  shift?: Q;
}

export function collectTime(terms: TimeTerm[]): TimeTerm[] {
  const values = new Map<string, TimeTerm>();
  for (const term of terms) {
    const key = [term.degree, str(term.rate), term.wave, term.frequency && str(term.frequency), term.shift?.n ? str(term.shift) : '0'].join(':');
    const coefficient = plus(values.get(key)?.coefficient ?? zero, term.coefficient);
    values.set(key, { ...term, coefficient });
  }
  return [...values.values()].filter(term => term.coefficient.n !== 0n);
}
function constant(term: TimeTerm) { return !term.degree && !term.rate.n && !term.wave && !term.shift?.n; }

function multiply(a: TimeTerm[], b: TimeTerm[]): TimeTerm[] {
  return collectTime(a.flatMap(x => b.map(y => {
    if (x.shift?.n && !constant(y) || y.shift?.n && !constant(x)) {
      throw Error('Seul un coefficient constant peut multiplier extérieurement un bloc temporel retardé.');
    }
    const degree = x.degree + y.degree;
    if (degree > 16) throw Error('Le degré de la partie polynomiale est trop élevé.');
    if (x.wave && y.wave) throw Error('Les produits de deux fonctions trigonométriques ne sont pas utilisés ici.');
    const wave = x.wave ? x : y;
    return { rate: plus(x.rate, y.rate), degree, coefficient: times(x.coefficient, y.coefficient),
      wave: wave.wave, frequency: wave.frequency, shift: x.shift ?? y.shift };
  })));
}
export function timeTerms(e: Expr): TimeTerm[] {
  switch (e.kind) {
    case 'q': return collectTime([{ rate: zero, degree: 0, coefficient: e.value }]);
    case 'exp': return [{ rate: e.value, degree: 0, coefficient: one }];
    case 'sin': case 'cos': return [{ rate: zero, degree: 0, coefficient: one, wave: e.kind, frequency: e.value }];
    case 'delayT': return timeTerms(e.child).map(term => ({ ...term, shift: plus(term.shift ?? zero, e.shift) }));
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
export function expressionForTime(basis: TimeTerm[]): Expr {
  return sum(...temporalGroups(basis).map(({ shift, terms }) => delay('delayT', shift,
    sum(...terms.map(({ degree, rate, coefficient, wave, frequency }) => product(
      C(coefficient), degree ? pow(T, degree) : C(1), rate.n ? E(rate) : C(1),
      wave && frequency ? trig(wave, frequency) : C(1)
    ))))));

}
export function derivativeOf(basis: TimeTerm[]): TimeTerm[] {
  return collectTime(basis.flatMap(term => {
    const parts = [{ ...term, coefficient: times(term.coefficient, term.rate) }];
    if (term.degree) parts.push({
      ...term, degree: term.degree - 1, coefficient: times(term.coefficient, q(term.degree)),
    });
    if (term.wave && term.frequency) parts.push({
      ...term, wave: term.wave === 'sin' ? 'cos' : 'sin',
      coefficient: times(term.coefficient, term.wave === 'sin' ? term.frequency : neg(term.frequency)),
    });
    return parts;
  }));
}
function temporalGroups(basis: TimeTerm[]) {
  const groups = new Map<string, { shift: Q; terms: TimeTerm[] }>();
  for (const term of basis) {
    const shift = term.shift ?? zero;
    const key = str(shift);
    if (!groups.has(key)) groups.set(key, { shift, terms: [] });
    groups.get(key)!.terms.push(term);
  }
  return [...groups.values()];
}

export function valueAtZero(basis: TimeTerm[], shift = zero): Q {
  return basis.filter(term => eq(term.shift ?? zero, shift) && term.degree === 0 && term.wave !== 'sin')
    .reduce((acc, term) => plus(acc, term.coefficient), zero);
}

export function hasJump(basis: TimeTerm[]) {
  return temporalGroups(basis).some(({ shift, terms }) => shift.n && valueAtZero(terms, shift).n);
}
