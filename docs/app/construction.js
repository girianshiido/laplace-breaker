import { rEq } from './exact.js';
import { C, S, Y, initial, initialSlope, affine, affineEq, contains, frac, negative, pow, product, sum, terms, polyExpr } from './expression.js';
import { parseOperand } from './operand.js';
import { alone, inverseModel, trigInverse } from './fractions.js';
export function derivativeFormula(second = false) {
    return second ? sum(product(pow(S, 2), Y), negative(product(S, initial)), negative(initialSlope))
        : sum(product(S, Y), negative(initial));
}
export function firstDerivative(input, variable, second = false) {
    const expression = parseOperand(input, variable, true);
    function substitute(e, value, slope) {
        switch (e.kind) {
            case 'initial': return C(value);
            case 'initialSlope': return C(slope);
            case 'sum': return sum(...e.terms.map(term => substitute(term, value, slope)));
            case 'product':
                if (e.terms.filter(term => contains(term, 'initial', 'initialSlope', 'Y')).length > 1) {
                    throw Error('La formule doit être linéaire en Y et dans les données initiales.');
                }
                return product(...e.terms.map(term => substitute(term, value, slope)));
            case 'fraction':
                if (contains(e.bottom, 'initial', 'initialSlope', 'Y'))
                    throw Error('Le dénominateur doit être indépendant de Y et des données initiales.');
                return frac(substitute(e.top, value, slope), e.bottom);
            case 'power':
                if (contains(e.child, 'initial', 'initialSlope', 'Y'))
                    throw Error('La formule ne contient pas de puissance de Y ou des données initiales.');
                return e;
            default: return e;
        }
    }
    const expected = derivativeFormula(second);
    const agrees = (value, slope) => affineEq(affine(substitute(expression, value, slope)), affine(substitute(expected, value, slope)));
    if (!agrees(0, 0))
        throw Error('Vérifie la puissance de la variable qui multiplie Y lorsque les données initiales sont nulles.');
    if (!agrees(1, 0))
        throw Error('Vérifie le signe et le coefficient du terme en y(0).');
    if (!agrees(0, 1))
        throw Error(second ? 'La vitesse initiale y′(0) se soustrait sans coefficient.'
            : 'La formule du premier ordre utilise seulement y(0).');
    return expression;
}
export function writtenSplit(source, input, variable) {
    const expression = parseOperand(input, variable);
    const seen = new Set();
    const fractions = terms(expression);
    if (!fractions.length || fractions.length > 4)
        throw Error('Construis une somme d’au plus quatre éléments simples.');
    for (const term of fractions) {
        if (term.kind !== 'fraction')
            throw Error('Écris chaque élément sous la forme d’une fraction.');
        const coefficient = alone(term.top);
        const denominator = frac(C(1), term.bottom);
        let key;
        try {
            const { root, order } = inverseModel(denominator);
            if (coefficient.n.length !== 1)
                throw Error('Le numérateur d’un élément à pôle réel doit être constant.');
            key = root.n + '/' + root.d + ':' + order;
        }
        catch (error) {
            let model;
            try {
                model = trigInverse(denominator);
            }
            catch {
                throw error;
            }
            if (coefficient.n.length > 2)
                throw Error('Le numérateur d’un élément quadratique doit être au plus affine.');
            key = model.rate.n + '/' + model.rate.d + ':' + model.frequency.n + '/' + model.frequency.d;
        }
        if (coefficient.d.length !== 1)
            throw Error('Écris un numérateur polynomial.');
        if (seen.has(key))
            throw Error('Regroupe les éléments de même dénominateur.');
        seen.add(key);
    }
    if (!rEq(alone(expression), alone(source)))
        throw Error('Les éléments simples ne redonnent pas la fraction initiale.');
    return sum(...fractions.map(term => {
        if (term.kind !== 'fraction')
            return term;
        const top = alone(term.top).n;
        return top.some(value => value.n) ? frac(polyExpr(top), term.bottom) : C(0);
    }));
}
