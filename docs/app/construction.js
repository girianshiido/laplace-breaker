import { rEq } from './exact.js';
import { C, S, Y, affine, affineEq, contains, frac, product, sum, terms } from './expression.js';
import { parseOperand } from './operand.js';
import { alone, inverseModel } from './fractions.js';
export function firstDerivative(input, variable) {
    const expression = parseOperand(input, variable, true);
    function substitute(e, value) {
        switch (e.kind) {
            case 'initial': return C(value);
            case 'sum': return sum(...e.terms.map(term => substitute(term, value)));
            case 'product':
                if (e.terms.filter(term => contains(term, 'initial', 'Y')).length > 1) {
                    throw Error('La formule doit être linéaire en Y et en y(0).');
                }
                return product(...e.terms.map(term => substitute(term, value)));
            case 'fraction':
                if (contains(e.bottom, 'initial', 'Y'))
                    throw Error('Le dénominateur doit être indépendant de Y et de y(0).');
                return frac(substitute(e.top, value), e.bottom);
            case 'power':
                if (contains(e.child, 'initial', 'Y'))
                    throw Error('La formule de dérivation ne contient pas de puissance de Y ou de y(0).');
                return e;
            default: return e;
        }
    }
    const mainTerm = product(S, Y);
    if (!affineEq(affine(substitute(expression, 0)), affine(mainTerm))) {
        throw Error('Lorsque y(0)=0, il faut retrouver le produit de la variable de Laplace par Y.');
    }
    if (!affineEq(affine(substitute(expression, 1)), affine(sum(mainTerm, C(-1))))) {
        throw Error('Vérifie le signe du terme en y(0) : la valeur initiale se soustrait.');
    }
    return expression;
}
export function writtenSplit(source, input, variable) {
    const expression = parseOperand(input, variable);
    const seen = new Set();
    const fractions = terms(expression);
    if (!fractions.length || fractions.length > 3)
        throw Error('Construis une somme d’au plus trois éléments simples.');
    for (const term of fractions) {
        if (term.kind !== 'fraction')
            throw Error('Écris chaque élément sous la forme d’une fraction.');
        const coefficient = alone(term.top);
        if (coefficient.n.length !== 1 || coefficient.d.length !== 1)
            throw Error('Le numérateur de chaque élément doit être constant.');
        const { root, order } = inverseModel(frac(C(1), term.bottom));
        const key = root.n + '/' + root.d + ':' + order;
        if (seen.has(key))
            throw Error('Regroupe les éléments de même pôle et de même ordre.');
        seen.add(key);
    }
    if (!rEq(alone(expression), alone(source)))
        throw Error('Les éléments simples ne redonnent pas la fraction initiale.');
    return sum(...fractions.map(term => {
        if (term.kind !== 'fraction')
            return term;
        const coefficient = alone(term.top).n[0];
        return coefficient.n ? frac(C(coefficient), term.bottom) : C(0);
    }));
}
