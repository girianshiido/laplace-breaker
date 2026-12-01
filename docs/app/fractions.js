import { zero, one, q, eq, neg, over, plus, times, rf, rEq, rMul, isZero, pEq, pEval, pMul, pScale, pDivide } from './exact.js';
import { C, Y, affine, independent, frac, polyExpr, poleFactor, pow, product, sum } from './expression.js';
import { characteristic, forcingRate } from './content.js';
export function alone(e) {
    const value = affine(e);
    if (!independent(value))
        throw Error('Cette expression doit être indépendante de l’inconnue.');
    return value.b;
}
function squareRoot(value) {
    if (value.n < 0n)
        return;
    const root = (n) => {
        if (n < 2n)
            return n;
        let x = 1n << BigInt(Math.ceil(n.toString(2).length / 2));
        while (true) {
            const next = (x + n / x) / 2n;
            if (next >= x)
                return x;
            x = next;
        }
    };
    const n = root(value.n), d = root(value.d);
    if (n * n === value.n && d * d === value.d)
        return q(n, d);
}
function quadratic(p) {
    if (p.length !== 3)
        return;
    const rate = over(neg(p[1]), times(q(2), p[2]));
    const square = plus(over(p[0], p[2]), neg(times(rate, rate)));
    return { rate, square, leading: p[2] };
}
function squaredQuadratic(p) {
    if (p.length !== 5)
        return;
    const leading = p[4];
    const linear = over(p[3], times(q(2), leading));
    const constant = over(plus(over(p[2], leading), neg(times(linear, linear))), q(2));
    const base = [constant, linear, one];
    if (pEq(pScale(pMul(base, base), leading), p))
        return base;
}
function rationalRoots(p) {
    if (p.length === 2)
        return [over(neg(p[0]), p[1])];
    const model = quadratic(p);
    const offset = model && squareRoot(neg(model.square));
    return model && offset ? [plus(model.rate, offset), plus(model.rate, neg(offset))] : [];
}
function writtenRoots(e) {
    if (e.kind === 'product')
        return e.terms.flatMap(writtenRoots);
    if (e.kind === 'power')
        return writtenRoots(e.child);
    const value = alone(e);
    return value.d.length === 1 ? rationalRoots(value.n) : [];
}
function linearFactors(p, candidates) {
    let remainder = p;
    const poles = [];
    if (isZero(p))
        return { poles, remainder };
    for (const root of candidates) {
        if (poles.some(pole => eq(pole.root, root)))
            continue;
        const factor = [neg(root), one];
        let order = 0;
        while (remainder.length > 1) {
            const [quotient, rest] = pDivide(remainder, factor);
            if (!isZero(rest))
                break;
            remainder = quotient;
            order++;
        }
        if (order)
            poles.push({ root, order });
    }
    if (remainder.length === 2) {
        poles.push({ root: over(neg(remainder[0]), remainder[1]), order: 1 });
        remainder = [remainder[1]];
    }
    return { poles, remainder };
}
export function fractionForWorkshop(expression, level) {
    const value = alone(expression);
    if (value.n.length >= value.d.length || value.d.length < 3)
        throw Error('Choisis une fraction propre à décomposer, de dénominateur de degré au moins deux.');
    const candidates = level ? [forcingRate(level), ...rationalRoots(characteristic(level))]
        : [zero, ...(expression.kind === 'fraction' ? writtenRoots(expression.bottom) : []), ...rationalRoots(value.d)];
    const { poles, remainder } = linearFactors(value.d, candidates);
    const slots = poles.flatMap(({ root, order }) => Array.from({ length: order }, (_, i) => ({
        denominator: [neg(root), one], order: i + 1, numerator: 0,
    })));
    const block = quadratic(remainder);
    if (block && block.square.n > 0n && squareRoot(block.square) && poles.length) {
        slots.push({ denominator: remainder, order: 1, numerator: 1 }, { denominator: remainder, order: 1, numerator: 0 });
    }
    else if (remainder.length !== 1) {
        throw Error('Prépare un dénominateur à pôles réels ou combine un facteur linéaire et un quadratique irréductible. Un quadratique isolé se traite par complétion du carré.');
    }
    if (slots.length > 4 || slots.some(slot => slot.order > 3))
        throw Error('L’atelier accepte jusqu’à quatre coefficients et des pôles réels d’ordre au plus trois.');
    return { value, slots, factors: slots.map(({ denominator, order }) => pow(polyExpr(denominator), order)) };
}
export function completeSquare(e) {
    if (e.kind === 'fraction')
        return frac(e.top, completeSquare(e.bottom));
    const value = alone(e);
    const repeated = squaredQuadratic(value.n);
    const model = value.d.length === 1 && quadratic(repeated ?? value.n);
    if (!model)
        throw Error('Sélectionne un polynôme du second degré, un carré de trinôme ou la fraction qui le contient.');
    const centered = sum(pow(poleFactor(model.rate), 2), C(model.square));
    return repeated ? product(C(value.n[4]), pow(centered, 2)) : product(C(model.leading), centered);
}
export function trigInverse(e) {
    if (e.kind !== 'fraction')
        throw Error('Sélectionne une fraction.');
    const value = alone(e);
    const repeated = squaredQuadratic(value.d);
    const model = quadratic(repeated ?? value.d);
    const frequency = model && squareRoot(model.square);
    if (!model || !frequency?.n || value.n.length > 2)
        throw Error('Ce bloc ne correspond pas à une des formes trigonométriques du formulaire.');
    const linear = value.n[1] ?? zero;
    const atCenter = pEval(value.n, model.rate);
    if (repeated) {
        if (!linear.n || atCenter.n)
            throw Error('Pour reconnaître t·sin(ωt), le numérateur doit être proportionnel à la variable de Laplace décalée.');
        return { rate: model.rate, frequency, cosine: zero, sine: over(linear, times(q(2), frequency)), degree: 1 };
    }
    return { rate: model.rate, frequency, cosine: linear, sine: over(atCenter, frequency), degree: 0 };
}
export function centerNumerator(e) {
    if (e.kind !== 'fraction')
        throw Error('Sélectionne une fraction.');
    const model = trigInverse(e);
    if (!model.cosine.n || !model.sine.n)
        throw Error('Le numérateur correspond déjà à un seul original trigonométrique.');
    const value = alone(e);
    const bottom = completeSquare(polyExpr(value.d));
    return sum(frac(product(C(model.cosine), poleFactor(model.rate)), bottom), frac(C(times(model.sine, model.frequency)), bottom));
}
export function inverseModel(e) {
    if (e.kind !== 'fraction' || e.top.kind !== 'q' || !eq(e.top.value, one)) {
        throw Error('Prépare un numérateur égal à 1 en scindant la somme ou en sortant un coefficient constant.');
    }
    const value = alone(e);
    const order = value.d.length - 1;
    if (value.n.length !== 1 || !eq(value.n[0], one) || order < 1 || order > 3) {
        throw Error('Prépare un bloc de la forme 1/(s−a)ᵐ. Réduis la fraction ou décompose-la en éléments simples.');
    }
    const root = over(neg(value.d[order - 1]), q(order));
    const power = Array.from({ length: order }, () => [neg(root), one]).reduce(pMul, [one]);
    if (!pEq(power, value.d))
        throw Error('Ce bloc contient plusieurs pôles. Commence par le décomposer en éléments simples.');
    return { root, order };
}
function commonMultiple(a, b) {
    return pMul(a, rf(a, b).d);
}
export function commonDenominator(e) {
    if (e.kind !== 'sum')
        throw Error('Sélectionne la somme des termes à mettre au même dénominateur.');
    const values = e.terms.map(affine);
    const denominator = values.reduce((d, { a, b }) => commonMultiple(commonMultiple(d, a.d), b.d), [one]);
    if (denominator.length === 1)
        throw Error('Le dénominateur commun vaut déjà 1.');
    const multiplier = rf(denominator);
    const numerator = sum(...values.flatMap(({ a, b }) => [
        isZero(a.n) ? C(0) : product(polyExpr(rMul(a, multiplier).n), Y),
        polyExpr(rMul(b, multiplier).n),
    ]));
    return frac(numerator, polyExpr(denominator));
}
export function factorPoles(e, level) {
    if (e.kind === 'fraction')
        return frac(e.top, factorPoles(e.bottom, level));
    const value = alone(e);
    if (value.d.length !== 1 || value.n.length < 3)
        throw Error('Sélectionne un polynôme de degré au moins deux ou une fraction dont le dénominateur est un tel polynôme.');
    const { poles, remainder } = linearFactors(value.n, [forcingRate(level), ...rationalRoots(characteristic(level))]);
    if (!poles.length)
        throw Error('Aucun facteur linéaire connu n’a été trouvé pour ce polynôme.');
    return product(...poles.map(({ root, order }) => pow(poleFactor(root), order)), polyExpr(remainder));
}
export function cancelFactor(e) {
    if (e.kind !== 'fraction')
        throw Error('Sélectionne une fraction dont le numérateur et le dénominateur ont un facteur écrit en commun.');
    const factors = (node) => {
        if (node.kind === 'product')
            return node.terms.flatMap(factors);
        if (node.kind === 'power')
            return Array(node.degree).fill(node.child);
        return [node];
    };
    const top = factors(e.top);
    const bottom = factors(e.bottom);
    for (const [j, divisor] of bottom.entries()) {
        const value = alone(divisor);
        if (isZero(value.n) || value.n.length === 1 && value.d.length === 1)
            continue;
        const i = top.findIndex(term => {
            const a = affine(term);
            return independent(a) && rEq(a.b, value);
        });
        if (i < 0)
            continue;
        const n = product(...top.filter((_, k) => k !== i));
        const remaining = bottom.filter((_, k) => k !== j);
        return remaining.length ? frac(n, product(...remaining)) : n;
    }
    throw Error('Aucun facteur non constant commun n’est visible. Factorise d’abord si nécessaire.');
}
