import { one, q, eq, neg, over, rf, rEq, rMul, isZero, pEq, pMul, pDivide } from './exact.js';
import { C, Y, affine, independent, frac, polyExpr, poleFactor, pow, product, sum } from './expression.js';
import { rate, forcingRate } from './content.js';
export function alone(e) {
    const value = affine(e);
    if (!independent(value))
        throw Error('Cette expression doit être indépendante de l’inconnue.');
    return value.b;
}
function linearFactors(p, level) {
    const candidates = [forcingRate(level), rate(level)];
    let remainder = p;
    const poles = [];
    if (isZero(p))
        return { poles, remainder };
    for (const root of candidates.filter((root, index) => !index || !eq(root, candidates[0]))) {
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
    const { poles, remainder } = linearFactors(value.d, level);
    if (remainder.length !== 1 || value.d.length > 4)
        throw Error('Le gabarit traite jusqu’à trois termes issus de pôles réels simples ou répétés.');
    const slots = poles.flatMap(({ root, order }) => Array.from({ length: order }, (_, i) => ({ root, order: i + 1 })));
    return { value, slots, factors: slots.map(({ root, order }) => pow(poleFactor(root), order)) };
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
    const { poles, remainder } = linearFactors(value.n, level);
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
