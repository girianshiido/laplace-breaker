import { containsDelay, spectrum, spectrumEqual, spectrumExpr } from './spectrum.js';
import { derivativeFormula, firstDerivative, writtenSplit } from './construction.js';
import { q, eq, zero, one, neg, times, readQ, rf, rAdd, rDiv, rMul, rNeg, isZero } from './exact.js';
import { at, replace, sideOf, parentOf, serialize, same, contains, sum, product, terms, negative, splitSign, C, S, Y, y, delay, isDerivative, L, I, frac, pow, poleFactor, isC, affine, affineEq, independent, rfExpr, } from './expression.js';
import { problem } from './content.js';
import { timeTerms, collectTime, expressionForTime, derivativeOf, valueAtZero, hasJump } from './time.js';
import { alone, commonDenominator, factorPoles, cancelFactor, inverseModel, fractionForWorkshop, completeSquare, trigInverse, centerNumerator } from './fractions.js';
import { decomposeFraction } from './decomposition.js';
export { fractionForWorkshop, inverseModel } from './fractions.js';
import { parseOperand } from './operand.js';
export const initialState = (level) => ({ equation: problem(level), domain: 'time', exclusions: [] });
export const labels = {
    direct: 'Appliquer la transformée de Laplace', inverse: 'Appliquer la transformée inverse',
    linearity: 'Scinder la somme', scalar: 'Sortir le coefficient', evaluate: 'Calculer la transformée',
    substitute: 'Remplacer la valeur initiale', simplify: 'Réduire', expand: 'Distribuer',
    factor: 'Factoriser par l’inconnue', split: 'Décomposer en éléments simples',
    identify: 'Identifier l’original', reorder: 'Réordonner', move: 'Transposer le terme',
    add: 'Ajouter aux deux membres', subtract: 'Soustraire aux deux membres',
    multiply: 'Multiplier les deux membres', divide: 'Diviser les deux membres',
    derive: 'Construire la formule de dérivation', 'split-written': 'Construire les éléments simples',
    'transfer-factor': 'Diviser par ce facteur', 'split-term': 'Séparer ce terme', 'split-at': 'Scinder au niveau du signe', 'expand-clean': 'Développer et calculer',
    translate: 'Appliquer la translation',
    validate: 'Vérifier la solution', swap: 'Échanger les membres',
    'complete-square': 'Compléter le carré', 'center-numerator': 'Scinder le numérateur autour du centre',
    common: 'Mettre au même dénominateur', 'factor-poles': 'Factoriser le polynôme', 'cancel-factor': 'Simplifier par un facteur commun',
};
function proportional(left, right) {
    if (!affineEq(left, right))
        throw Error('Cette réécriture modifierait la valeur de l’expression.');
}
function localTarget(state, paths) {
    if (!paths.length || paths.length > 32 || new Set(paths).size !== paths.length)
        throw Error('Sélectionne les blocs à transformer.');
    const path = paths.length === 1 ? paths[0] : parentOf(paths[0]);
    if (!path || (paths.length > 1 && paths.some(p => parentOf(p) !== path))) {
        throw Error('Sélectionne des termes dans la même somme.');
    }
    const value = at(state.equation, path);
    if (paths.length > 1 && value.kind !== 'sum')
        throw Error('La sélection multiple porte sur des termes d’une même somme.');
    const selection = paths.length === 1 ? [] : paths.map(p => {
        at(state.equation, p);
        return Number(p.split('.').at(-1));
    });
    return { path, value, selection };
}
function evaluate(e) {
    if (e.kind !== 'L')
        throw Error('Sélectionne un bloc de transformée directe.');
    const child = e.child;
    switch (child.kind) {
        case 'q': return child.value.n ? frac(child, S) : C(0);
        case 'delayT': return delay('delayS', child.shift, evaluate(L(child.child)));
        case 't': return frac(C(1), pow(S, 2));
        case 'exp': return frac(C(1), poleFactor(child.value));
        case 'y': return Y;
        case 'derivative':
        case 'derivative2': return derivativeFormula(child.kind === 'derivative2');
        case 'sin':
        case 'cos': return frac(child.kind === 'sin' ? C(child.value) : S, sum(pow(S, 2), C(times(child.value, child.value))));
        default: throw Error('Utilise d’abord la linéarité ou extrais le coefficient constant.');
    }
}
export function linearity(e) {
    if (e.kind !== 'L' && e.kind !== 'I')
        throw Error('Sélectionne un bloc portant une transformée.');
    if (e.child.kind !== 'sum')
        throw Error('La linéarité sépare une somme. Elle ne transforme pas un produit en produit des transformées.');
    const wrap = e.kind === 'L' ? L : I;
    return sum(...e.child.terms.map(term => {
        const [sign, body] = splitSign(term);
        return sign ? negative(wrap(body)) : wrap(body);
    }));
}
export function extract(e) {
    if (e.kind !== 'L' && e.kind !== 'I')
        throw Error('Sélectionne une transformée contenant un coefficient constant.');
    const inner = e.child;
    const wrap = e.kind === 'L' ? L : I;
    if (inner.kind === 'product' && inner.terms[0].kind === 'q')
        return product(inner.terms[0], wrap(product(...inner.terms.slice(1))));
    if (e.kind === 'L' && inner.kind === 'q' && inner.value.n && !isC(inner, 1)) {
        return product(inner, L(C(1)));
    }
    if (e.kind === 'I' && inner.kind === 'fraction' && inner.top.kind === 'product' && inner.top.terms[0].kind === 'q') {
        const [coefficient, ...factors] = inner.top.terms;
        return product(coefficient, I(frac(product(...factors), inner.bottom)));
    }
    if (e.kind === 'I' && inner.kind === 'fraction' && inner.top.kind === 'q' && !isC(inner.top, 1)) {
        return product(inner.top, I(frac(C(1), inner.bottom)));
    }
    throw Error('Aucun facteur constant à extraire dans ce bloc.');
}
function expand(e) {
    if (e.kind === 'delayS' && e.child.kind === 'sum') {
        return sum(...e.child.terms.map(term => delay('delayS', e.shift, term)));
    }
    if (e.kind === 'product') {
        const index = e.terms.findIndex(t => t.kind === 'sum');
        if (index >= 0)
            return sum(...terms(e.terms[index]).map(term => product(...e.terms.map((t, i) => i === index ? term : t))));
    }
    if (e.kind === 'fraction' && e.top.kind === 'sum') {
        return sum(...e.top.terms.map(term => frac(term, e.bottom)));
    }
    throw Error('Sélectionne un produit avec une somme, ou une fraction dont le numérateur est une somme.');
}
function factor(e, selection) {
    if (e.kind !== 'sum')
        throw Error('Sélectionne une somme ou plusieurs termes contenant l’inconnue.');
    const chosen = e.terms.flatMap((term, index) => {
        if (selection.length ? !selection.includes(index) : !contains(term, 'Y'))
            return [];
        return [{ index, value: affine(term) }];
    });
    if (chosen.length < 2 || chosen.some(({ value }) => independent(value) || !isZero(value.b.n))) {
        throw Error('Sélectionne au moins deux termes dont l’inconnue est un facteur commun.');
    }
    const indexes = new Set(chosen.map(t => t.index));
    const coefficient = sum(...chosen.map(t => rfExpr(t.value.a)));
    return sum(...e.terms.flatMap((term, i) => i === chosen[0].index ? [product(coefficient, Y)] : indexes.has(i) ? [] : [term]));
}
function identify(e, values) {
    if (e.kind !== 'I')
        throw Error('Sélectionne un bloc de transformée inverse.');
    if (isC(e.child, 0))
        return C(0);
    let model;
    try {
        model = trigInverse(e.child);
    }
    catch { /* Pôle réel ou fraction à décomposer. */ }
    if (model) {
        if (model.cosine.n && model.sine.n)
            throw Error('Scinde d’abord le numérateur autour du centre pour isoler les deux originaux.');
        const wave = model.cosine.n ? 'cos' : 'sin';
        if (values[0] !== wave)
            throw Error(model.degree
                ? 'Avec le dénominateur au carré et le numérateur proportionnel à la variable décalée, reconnais le sinus multiplié par t.'
                : 'Pour un quadratique simple, un numérateur proportionnel à la variable décalée donne un cosinus, un numérateur constant donne un sinus.');
        if (!eq(readQ(values[1] ?? ''), model.rate))
            throw Error('Vérifie l’exposant de l’enveloppe exponentielle.');
        if (!eq(readQ(values[2] ?? ''), model.frequency))
            throw Error('La pulsation est la racine carrée de la constante sous le carré.');
        const amplitude = model[wave === 'cos' ? 'cosine' : 'sine'];
        if (!eq(readQ(values[3] ?? ''), amplitude))
            throw Error(model.degree
                ? 'Divise le coefficient de la variable décalée au numérateur par deux fois la pulsation.'
                : 'Vérifie l’amplitude. Pour le sinus, divise le numérateur par la pulsation.');
        if (model.degree && !eq(readQ(values[4] ?? ''), q(model.degree)))
            throw Error('Vérifie le degré de t dans la formule du sinus multiplié par t.');
        return expressionForTime([{ rate: model.rate, coefficient: amplitude, degree: model.degree, wave, frequency: model.frequency }]);
    }
    const { root, order } = inverseModel(e.child);
    const exponent = readQ(values[0] ?? '');
    if (!eq(exponent, root))
        throw Error('Le modèle eᵃᵗ correspond au facteur s−a. Vérifie le signe de a.');
    const degree = order - 1;
    if (degree && !eq(readQ(values[1] ?? ''), q(degree)))
        throw Error('Un pôle d’ordre m donne un facteur t de degré m−1.');
    const factorial = order === 3 ? 2 : 1;
    return expressionForTime([{ rate: exponent, degree, coefficient: q(1, factorial) }]);
}
function globalOperand(action, state) {
    return 'source' in action ? at(state.equation, action.source) : parseOperand(action.input, action.variable);
}
function global(state, action) {
    if (state.domain !== 'laplace')
        throw Error('Les opérations algébriques s’effectuent dans le domaine de Laplace.');
    const equation = state.equation;
    spectrum(equation.left);
    spectrum(equation.right);
    const operand = globalOperand(action, state);
    const delayed = containsDelay(equation.left) || containsDelay(equation.right) || containsDelay(operand);
    const operands = containsDelay(operand) ? undefined : affine(operand);
    let transform;
    let exclusions = state.exclusions;
    switch (action.kind) {
        case 'add':
            transform = e => sum(e, operand);
            break;
        case 'subtract':
            transform = e => sum(e, negative(operand));
            break;
        case 'multiply':
        case 'divide': {
            if (!operands)
                throw Error('Choisis un facteur rationnel sans retard pour multiplier ou diviser.');
            if (!independent(operands))
                throw Error('Le facteur doit être indépendant de l’inconnue : sa non-nullité ne serait pas garantie.');
            if (isZero(operands.b.n))
                throw Error('Le facteur ne peut pas être identiquement nul : l’égalité doit rester équivalente.');
            exclusions = [...exclusions, operands.b];
            transform = action.kind === 'multiply' ? e => product(operand, e) : e => frac(e, operand);
            break;
        }
    }
    const updated = { left: transform(equation.left), right: transform(equation.right) };
    if (serialize(updated).length > 12000)
        throw Error('L’équation est trop longue. Réduis un membre avant de poursuivre.');
    for (const side of ['left', 'right']) {
        if (delayed) {
            spectrum(updated[side]);
            continue;
        }
        const value = affine(equation[side]);
        const factor = operands;
        const expected = action.kind === 'add' || action.kind === 'subtract'
            ? { a: rAdd(value.a, action.kind === 'add' ? factor.a : rNeg(factor.a)), b: rAdd(value.b, action.kind === 'add' ? factor.b : rNeg(factor.b)) }
            : action.kind === 'multiply' ? { a: rMul(value.a, factor.b), b: rMul(value.b, factor.b) }
                : { a: rDiv(value.a, factor.b), b: rDiv(value.b, factor.b) };
        proportional(affine(updated[side]), expected);
    }
    return { action, state: { ...state, equation: updated, exclusions }, operand };
}
function move(state, action) {
    if (state.domain !== 'laplace' || action.paths.length !== 1)
        throw Error('Sélectionne un seul terme algébrique.');
    const equation = state.equation;
    const path = action.paths[0];
    const side = sideOf(path);
    const expr = at(equation, path);
    if (parentOf(path) !== side || equation[side].kind !== 'sum' || isC(expr, 0)) {
        throw Error('Une transposition porte sur un terme entier d’un membre de l’équation.');
    }
    const other = side === 'left' ? 'right' : 'left';
    const intermediate = { ...equation, [side]: sum(equation[side], negative(expr)), [other]: sum(equation[other], negative(expr)) };
    const result = { ...intermediate, [side]: sum(...terms(equation[side]).filter((_, i) => i !== Number(path.split('.').at(-1)))) };
    if (serialize(result).length > 12000)
        throw Error('L’équation est trop longue.');
    return { action, state: { ...state, equation: result }, operand: expr, intermediate };
}
function transferFactor(state, action) {
    if (state.domain !== 'laplace' || action.paths.length !== 1)
        throw Error('La division par un facteur se fait dans le domaine de Laplace.');
    const path = action.paths[0];
    const side = sideOf(path);
    const other = side === 'left' ? 'right' : 'left';
    const parent = parentOf(path);
    const summed = parent && parentOf(parent) === side && state.equation[side].kind === 'sum';
    if (!parent || parent !== side && !summed)
        throw Error('Sélectionne un facteur d’un membre ou de l’un de ses termes.');
    const source = at(state.equation, parent);
    if (source.kind !== 'product')
        throw Error('Le bloc sélectionné doit être un facteur.');
    const operand = at(state.equation, path);
    const value = alone(operand);
    if (isZero(value.n))
        throw Error('On ne peut pas diviser par un facteur nul.');
    const intermediate = { left: frac(state.equation.left, operand), right: frac(state.equation.right, operand) };
    const index = Number(path.split('.').at(-1));
    const simplified = product(...source.terms.filter((_, i) => i !== index));
    let member = simplified;
    if (summed) {
        const termIndex = Number(parent.split('.').at(-1));
        member = sum(...terms(state.equation[side]).map((term, i) => i === termIndex ? simplified : frac(term, operand)));
    }
    const result = { ...intermediate, [side]: member, [other]: intermediate[other] };
    if (serialize(result).length > 12000)
        throw Error('L’équation est trop longue.');
    return { action, operand, intermediate, state: { ...state, equation: result, exclusions: [...state.exclusions, value] } };
}
function splitTerm(state, action) {
    const path = action.paths[0];
    const parent = path && parentOf(path);
    const outer = parent && parentOf(parent);
    if (state.domain !== 'laplace' || action.paths.length !== 1 || !parent || !outer)
        throw Error('Sélectionne un terme dans une transformée de somme.');
    const transform = at(state.equation, outer);
    if (transform.kind !== 'L' || transform.child.kind !== 'sum')
        throw Error('Sélectionne un terme dans une transformée de somme.');
    const chosen = Number(path.split('.').at(-1));
    const picked = transform.child.terms[chosen];
    if (!picked)
        throw Error('Ce terme n’est plus disponible.');
    const [minus, body] = splitSign(picked);
    const rest = sum(...transform.child.terms.filter((_, i) => i !== chosen));
    const remaining = L(rest);
    const piece = minus ? negative(L(body)) : L(body);
    const equation = replace(state.equation, outer, chosen ? sum(remaining, piece) : sum(piece, remaining));
    if (serialize(equation).length > 12000)
        throw Error('L’équation est trop longue.');
    return { action, state: { ...state, equation } };
}
function splitAt(state, action) {
    const [cut] = action.paths;
    const parent = cut && parentOf(cut);
    const scope = parent && parentOf(parent);
    const index = Number(cut?.split('.').at(-1));
    if (action.paths.length !== 1 || !parent || !scope || !Number.isInteger(index) || index <= 0)
        throw Error('Saisis un signe entre deux termes de la somme.');
    const transform = at(state.equation, scope);
    const inner = at(state.equation, parent);
    if ((transform.kind !== 'L' && transform.kind !== 'I') || transform.child !== inner || inner.kind !== 'sum' || index >= inner.terms.length) {
        throw Error('Saisis un signe à l’intérieur d’une transformée de somme.');
    }
    const wrap = transform.kind === 'L' ? L : I;
    const tail = inner.terms.slice(index);
    const [minus] = splitSign(tail[0]);
    const right = wrap(sum(...(minus ? tail.map(negative) : tail)));
    const equation = replace(state.equation, scope, sum(wrap(sum(...inner.terms.slice(0, index))), minus ? negative(right) : right));
    if (serialize(equation).length > 12000)
        throw Error('L’équation est trop longue.');
    return { action, state: { ...state, equation } };
}
function numericProduct(e) {
    if (e.kind === 'sum')
        return sum(...e.terms.map(numericProduct));
    if (e.kind === 'fraction')
        return frac(numericProduct(e.top), e.bottom);
    if (e.kind !== 'product')
        return e;
    const coefficient = e.terms.reduce((value, term) => term.kind === 'q' ? times(value, term.value) : value, one);
    return coefficient.n ? product(C(coefficient), ...e.terms.filter(term => term.kind !== 'q')) : C(0);
}
export function oracle(level, e) {
    const basis = timeTerms(e);
    const derivative = derivativeOf(basis);
    const secondDerivative = level.second ? derivativeOf(derivative) : undefined;
    const initialValue = valueAtZero(basis);
    const residual = collectTime([
        ...(secondDerivative ?? derivative).map(term => ({ ...term, coefficient: times(q(level.a), term.coefficient) })),
        ...(level.second ? derivative.map(term => ({ ...term, coefficient: times(q(level.second.damping), term.coefficient) })) : []),
        ...basis.map(term => ({ ...term, coefficient: times(q(level.b), term.coefficient) })),
        ...timeTerms(problem(level).right).map(term => ({ ...term, coefficient: neg(term.coefficient) })),
    ]);
    if (!eq(initialValue, q(level.initial)))
        throw Error('La solution proposée ne satisfait pas y(0).');
    if (level.second && !eq(valueAtZero(derivative), q(level.second.velocity)))
        throw Error('La solution proposée ne satisfait pas y′(0).');
    if (hasJump(basis) || level.second && hasJump(derivative)) {
        throw Error(level.second ? 'La solution et sa dérivée doivent se raccorder au moment de chaque commutation.' : 'La solution doit rester continue au moment de chaque commutation.');
    }
    if (residual.length)
        throw Error('Après dérivation et substitution, le premier membre ne redonne pas le second membre.');
    return { basis, derivative, secondDerivative, initialValue };
}
export function apply(level, state, action) {
    const { equation, domain } = state;
    if (domain === 'complete')
        throw Error('Cette équation est déjà résolue. Annule la vérification pour reprendre les manipulations.');
    if (action.kind === 'direct') {
        if (domain !== 'time')
            throw Error('La transformée directe a déjà été appliquée.');
        return { action, state: { ...state, domain: 'laplace', equation: { left: L(equation.left), right: L(equation.right) }, exclusions: [rf([zero, one])] } };
    }
    if (action.kind === 'swap') {
        if (domain !== 'laplace')
            throw Error('Échange les membres dans le domaine de Laplace.');
        return { action, state: { ...state, equation: { left: equation.right, right: equation.left } } };
    }
    if (action.kind === 'inverse') {
        if (domain !== 'laplace' || equation.left.kind !== 'Y')
            throw Error('Isole d’abord l’inconnue transformée dans le membre gauche.');
        for (const { value } of spectrum(equation.right)) {
            if (!independent(value))
                throw Error('Le membre droit contient encore l’inconnue transformée.');
            if (!isZero(value.b.n) && value.b.n.length >= value.b.d.length)
                throw Error('La fraction est impropre. Les impulsions ne sont pas étudiées ici.');
        }
        return { action, state: { ...state, domain: 'inverse', equation: { left: y, right: I(equation.right) } } };
    }
    if (action.kind === 'validate') {
        if (domain !== 'inverse')
            throw Error('Applique la transformée inverse avant de vérifier la solution.');
        oracle(level, equation.right);
        return { action, state: { ...state, domain: 'complete' } };
    }
    if (!('paths' in action)) {
        if (!('input' in action) && !('source' in action))
            throw Error('Cette opération est inconnue.');
        return global(state, action);
    }
    if (action.kind === 'move')
        return move(state, action);
    if (action.kind === 'split-at')
        return splitAt(state, action);
    if (action.kind === 'split-term')
        return splitTerm(state, action);
    if (action.kind === 'transfer-factor')
        return transferFactor(state, action);
    const { path, value, selection } = localTarget(state, action.paths);
    if (selection.length && action.kind !== 'factor')
        throw Error('Sélectionne un bloc unique pour cette opération.');
    const insideInverse = path.split('.').slice(0, -1).some((_, i, parts) => at(equation, parts.slice(0, i + 1).join('.')).kind === 'I');
    if (['common', 'cancel-factor', 'factor-poles', 'split', 'split-written', 'complete-square', 'center-numerator'].includes(action.kind) && domain !== 'laplace' && !insideInverse) {
        throw Error('Sélectionne une expression algébrique du domaine de Laplace.');
    }
    let next;
    switch (action.kind) {
        case 'linearity':
            next = linearity(value);
            break;
        case 'scalar':
            next = extract(value);
            break;
        case 'evaluate':
            next = evaluate(value);
            break;
        case 'derive': {
            if (value.kind !== 'L' || !isDerivative(value.child))
                throw Error('Sélectionne la transformée de la dérivée.');
            next = firstDerivative(action.values?.[0] ?? '', action.variable ?? 's', value.child.kind === 'derivative2');
            break;
        }
        case 'substitute': {
            if (value.kind === 'initial')
                next = C(level.initial);
            else if (value.kind === 'initialSlope' && level.second)
                next = C(level.second.velocity);
            else
                throw Error('Sélectionne une condition initiale donnée dans l’énoncé.');
            break;
        }
        case 'simplify': {
            if (domain === 'inverse' && sideOf(path) === 'right' && !insideInverse && !contains(value, 'I')) {
                next = expressionForTime(timeTerms(value));
            }
            else
                next = spectrumExpr(value);
            break;
        }
        case 'expand':
            next = expand(value);
            break;
        case 'expand-clean':
            next = numericProduct(expand(value));
            break;
        case 'complete-square':
            next = completeSquare(value);
            break;
        case 'center-numerator':
            next = centerNumerator(value);
            break;
        case 'common':
            next = commonDenominator(value);
            break;
        case 'factor-poles':
            next = factorPoles(value, level);
            break;
        case 'cancel-factor':
            next = cancelFactor(value);
            break;
        case 'factor':
            next = factor(value, selection);
            break;
        case 'split':
            next = decomposeFraction(value, action.values ?? [], level);
            break;
        case 'split-written': {
            fractionForWorkshop(value, level);
            next = writtenSplit(value, action.values?.[0] ?? '', action.variable ?? 's');
            break;
        }
        case 'translate': {
            if (domain !== 'inverse' || value.kind !== 'I' || value.child.kind !== 'delayS') {
                throw Error('Sélectionne une transformée inverse contenant un facteur de retard devant une fraction.');
            }
            next = delay('delayT', value.child.shift, I(value.child.child));
            break;
        }
        case 'identify':
            next = identify(value, action.values ?? []);
            break;
        case 'reorder': {
            if (value.kind !== 'sum')
                throw Error('Sélectionne une somme de termes à réordonner.');
            next = sum(...value.terms.slice(1), value.terms[0]);
            break;
        }
        default: throw Error('Cette opération est inconnue.');
    }
    if (same(value, next))
        throw Error('Cette écriture est déjà sous cette forme.');
    if (insideInverse || (domain === 'laplace' && !contains(value, 'L', 'initial', 'initialSlope'))) {
        if (containsDelay(value) || containsDelay(next)) {
            if (!spectrumEqual(value, next))
                throw Error('Cette réécriture modifierait la valeur de l’expression.');
        }
        else
            proportional(affine(value), affine(next));
    }
    const updated = replace(equation, path, next);
    if (serialize(updated).length > 12000)
        throw Error('L’équation est trop longue. Réduis un membre avant de poursuivre.');
    return { action, state: { ...state, equation: updated } };
}
