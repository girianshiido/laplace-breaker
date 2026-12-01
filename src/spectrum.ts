import { type Q, eq, zero, one, q, plus, times, str, isZero, rDiv } from './exact.js';
import {
  type Affine, type Expr, affine, affineAdd, affineMul, affineEq, affineExpr,
  C, contains, delay, frac, independent, poleFactor, pow, product, sum, negative, splitSign,
} from './expression.js';

interface Band { shift: Q; value: Affine }

function collect(bands: Band[]): Band[] {
  const values = new Map<string, Band>();
  for (const band of bands) {
    const key = str(band.shift);
    const previous = values.get(key);
    values.set(key, previous ? { ...band, value: affineAdd(previous.value, band.value) } : band);
  }
  return [...values.values()].filter(({ value }) => !independent(value) || !isZero(value.b.n));
}

export function spectrum(e: Expr): Band[] {
  if (!contains(e, 'delayS')) return collect([{ shift: zero, value: affine(e) }]);
  switch (e.kind) {
    case 'delayS': return spectrum(e.child).map(band => ({ ...band, shift: plus(band.shift, e.shift) }));
    case 'sum': return collect(e.terms.flatMap(spectrum));
    case 'product': return e.terms.map(spectrum).reduce((a, b) => collect(a.flatMap(x => b.map(y => ({
      shift: plus(x.shift, y.shift), value: affineMul(x.value, y.value),
    })))));
    case 'fraction': {
      if (contains(e.bottom, 'delayS')) throw Error('Le diviseur doit être une fraction rationnelle sans facteur de retard.');
      const divisor = affine(e.bottom);
      if (!independent(divisor) || isZero(divisor.b.n)) throw Error('Le diviseur doit être indépendant de l’inconnue et non nul.');
      return spectrum(e.top).map(({ shift, value }) => ({
        shift, value: { a: rDiv(value.a, divisor.b), b: rDiv(value.b, divisor.b) },
      }));
    }
    default: throw Error('Cette opération sur un facteur de retard sort du périmètre.');
  }
}

export function spectrumEqual(left: Expr, right: Expr) {
  const a = spectrum(left);
  const b = spectrum(right);
  return a.length === b.length && a.every(band => b.some(other => eq(band.shift, other.shift) && affineEq(band.value, other.value)));
}

export const spectrumExpr = (e: Expr) => sum(...spectrum(e).map(({ shift, value }) => {
  const expression = affineExpr(value);
  if (!shift.n) return expression;
  const [minus, body] = splitSign(expression);
  const shifted = delay('delayS', shift, body);
  return minus ? negative(shifted) : shifted;
}));
export const spectralConstant = (e: Expr) => spectrum(e).every(({ value }) => independent(value));
export const hasSpectralOffset = (e: Expr) => spectrum(e).some(({ value }) => !isZero(value.b.n));
export const containsDelay = (e: Expr) => contains(e, 'delayS');

export function timeSineSpectrum(frequency: Q, rate = zero, coefficient = one): Expr {
  const variable = poleFactor(rate);
  const quadratic = sum(pow(variable, 2), C(times(frequency, frequency)));
  return frac(product(C(times(times(q(2), frequency), coefficient)), variable), pow(quadratic, 2));
}
