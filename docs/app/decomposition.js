import { one, zero, isZero, pDivide, pEq, pMul, rf, readQ, rEq } from './exact.js';
import { at, parentOf, replace, terms, frac, sum, product, C, S, pow, polyExpr, same, isC } from './expression.js';
import { alone, fractionForWorkshop } from './fractions.js';
export const parameter = (index) => ({ kind: 'parameter', index });
function factored(p, slots) {
    const keys = slots.map(slot => slot.denominator);
    let remainder = p;
    const factors = [];
    for (const key of keys) {
        let order = 0;
        while (remainder.length > 1) {
            const [next, rest] = pDivide(remainder, key);
            if (!isZero(rest))
                break;
            remainder = next;
            order++;
        }
        if (order)
            factors.push(pow(polyExpr(key), order));
    }
    return product(...factors, polyExpr(remainder));
}
export function decompositionTerms(slots, factors, coefficients) {
    return slots.flatMap((slot, i) => {
        if (slot.numerator) {
            const top = sum(isC(coefficients[i], 0) ? C(0) : product(coefficients[i], S), coefficients[i + 1]);
            return isC(top, 0) ? [] : [frac(top, factors[i])];
        }
        if (i && slots[i - 1].numerator)
            return [];
        return isC(coefficients[i], 0) ? [] : [frac(coefficients[i], factors[i])];
    });
}
export function decomposeFraction(source, values, level) {
    const { value, slots, factors } = fractionForWorkshop(source, level);
    if (values.length !== slots.length)
        throw Error('Renseigne tous les coefficients du gabarit.');
    const result = sum(...decompositionTerms(slots, factors, values.map(value => C(readQ(value)))));
    if (!rEq(value, alone(result)))
        throw Error('Les coefficients ne redonnent pas la fraction initiale. Vérifie le numérateur après mise au même dénominateur.');
    return result;
}
export function startDecomposition(source, level) {
    const { value, slots, factors } = fractionForWorkshop(source, level);
    return {
        equation: { left: frac(polyExpr(value.n), factored(value.d, slots)),
            right: sum(...decompositionTerms(slots, factors, slots.map((_, index) => parameter(index)))) },
        size: slots.length, slots,
    };
}
function substitute(e, selectedIndex) {
    if (e.kind === 'parameter')
        return C(e.index === selectedIndex ? 1 : 0);
    switch (e.kind) {
        case 'product': return product(...e.terms.map(term => substitute(term, selectedIndex)));
        case 'sum': return sum(...e.terms.map(term => substitute(term, selectedIndex)));
        case 'fraction': return frac(substitute(e.top, selectedIndex), substitute(e.bottom, selectedIndex));
        case 'power': return pow(substitute(e.child, selectedIndex), e.degree);
        default: return e;
    }
}
function basis(e, size) {
    return Array.from({ length: size + 1 }, (_, index) => alone(substitute(e, index - 1)));
}
function reachable(decomposition, next) {
    const original = basis(decomposition.equation.right, decomposition.size);
    const updated = basis(next, decomposition.size);
    if (!original.every((f, i) => pEq(f.n, updated[i].n) && pEq(f.d, updated[i].d)))
        throw Error('Cette opération modifierait la fraction.');
}
function chosen(eq, paths) {
    if (paths.length < 2 || new Set(paths).size !== paths.length || !paths.every(p => p.startsWith('right.'))) {
        throw Error('Sélectionne au moins deux termes à regrouper.');
    }
    const parent = parentOf(paths[0]);
    if (at(eq, parent).kind !== 'sum' || paths.some(p => parentOf(p) !== parent)) {
        throw Error('Sélectionne des termes de la même somme.');
    }
    const positions = paths.map(p => Number(p.split('.').at(-1)));
    const list = terms(at(eq, parent));
    return { parent, positions, list, items: paths.map(p => at(eq, p)) };
}
function join(items, slots) {
    if (items.some(e => e.kind !== 'fraction'))
        throw Error('Sélectionne les fractions à mettre au même dénominateur.');
    const fractions = items.filter(e => e.kind === 'fraction');
    const divisors = fractions.map(e => alone(e.bottom));
    if (divisors.some(f => f.d.length !== 1 || isZero(f.n)))
        throw Error('Il faut des dénominateurs polynomiaux non nuls.');
    const common = divisors.reduce((p, d) => pMul(p, rf(p, d.n).d), [one]);
    return frac(sum(...fractions.map((f, i) => {
        const quotient = pDivide(common, divisors[i].n)[0];
        return product(f.top, factored(quotient, slots));
    })), factored(common, slots));
}
function factor(items) {
    const parts = [];
    let degree = 0;
    for (const item of items) {
        const factors = item.kind === 'product' ? item.terms : [item];
        const remaining = factors.filter(e => e.kind !== 's' && !(e.kind === 'power' && e.child.kind === 's'));
        const k = factors.reduce((power, e) => power + (e.kind === 's' ? 1 : e.kind === 'power' && e.child.kind === 's' ? e.degree : 0), 0);
        if (!k || degree && degree !== k)
            throw Error('Sélectionne des termes ayant la même puissance de la variable en facteur.');
        degree = k;
        parts.push(remaining);
    }
    return product(sum(...parts.map(p => product(...p))), pow(S, degree));
}
export function rewriteDecomposition(decomposition, rule, paths) {
    const eq = decomposition.equation;
    let next;
    if (rule === 'expand') {
        if (paths.length !== 1 || !paths[0].startsWith('right'))
            throw Error('Sélectionne un seul produit à développer.');
        const item = at(eq, paths[0]);
        if (item.kind !== 'product')
            throw Error('Sélectionne un produit.');
        const index = item.terms.findIndex(term => term.kind === 'sum' || term.kind === 'power' && term.child.kind === 'sum');
        if (index < 0)
            throw Error('Ce produit est déjà développé.');
        const block = item.terms[index];
        const expanded = block.kind === 'power' ? polyExpr(alone(block).n) : block;
        next = replace(eq, paths[0], sum(...terms(expanded).map(term => {
            const factors = item.terms.map((p, i) => i === index ? term : p);
            return product(...factors.filter(factor => factor.kind === 'q'), ...factors.filter(factor => factor.kind !== 'q'));
        })));
    }
    else {
        const { parent, positions, list, items } = chosen(eq, paths);
        const newTerm = rule === 'join' ? join(items, decomposition.slots) : factor(items);
        const first = Math.min(...positions);
        next = replace(eq, parent, sum(...list.flatMap((e, i) => i === first ? [newTerm] : positions.includes(i) ? [] : [e])));
    }
    if (same(eq.right, next.right))
        throw Error('Cette expression est déjà sous cette forme.');
    reachable(decomposition, next.right);
    return { ...decomposition, equation: next };
}
export function powersReady(decomposition) {
    const { left, right } = decomposition.equation;
    if (left.kind !== 'fraction' || right.kind !== 'fraction' || !pEq(alone(left.bottom).n, alone(right.bottom).n)) {
        throw Error('Mets toutes les fractions au même dénominateur.');
    }
    const seen = new Set();
    for (const term of terms(right.top)) {
        const degrees = new Set();
        for (const part of basis(term, decomposition.size)) {
            if (part.d.length !== 1)
                throw Error('Réduis le numérateur à un polynôme.');
            part.n.forEach((value, degree) => { if (value.n)
                degrees.add(degree); });
        }
        if (degrees.size > 1)
            throw Error('Développe les produits du numérateur.');
        const degree = [...degrees][0] ?? 0;
        if (degree && seen.has(degree))
            throw Error('Sélectionne les termes de même degré puis factorise la puissance commune.');
        seen.add(degree);
    }
    const [offset, ...coefficients] = basis(right.top, decomposition.size);
    if (!isZero(offset.n))
        throw Error('Il reste un terme indépendant des coefficients inconnus.');
    const target = alone(left.top).n;
    return Array.from({ length: decomposition.size }, (_, index) => {
        const degree = decomposition.size - index - 1;
        return { coefficients: coefficients.map(c => c.n[degree] ?? zero), right: target[degree] ?? zero };
    });
}
