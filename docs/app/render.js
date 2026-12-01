import { neg } from './exact.js';
import { C, isC, splitSign, contains } from './expression.js';
export const defaultNotation = { variable: 's', causal: true };
const htmlEscape = (s) => s.replace(/[&<>"']/g, x => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[x]);
export const escape = htmlEscape;
const wrap = (format, tag, value) => format === 'html' ? `<${tag}>${value}</${tag}>` : value;
const mi = (f, s) => wrap(f, 'mi', s);
const mn = (f, s) => wrap(f, 'mn', s);
const mo = (f, s) => wrap(f, 'mo', f === 'tex' && s === '−' ? '-' : s);
const row = (f, s) => f === 'html' ? wrap(f, 'mrow', s) : s;
const paren = (f, s) => row(f, f === 'html' ? mo(f, '(') + s + mo(f, ')') : `\\left(${s}\\right)`);
const frac = (f, a, b) => f === 'html' ? wrap(f, 'mfrac', row(f, a) + row(f, b)) : `\\frac{${a}}{${b}}`;
const sup = (f, a, b) => f === 'html' ? wrap(f, 'msup', row(f, a) + row(f, b)) : `{${a}}^{${b}}`;
const mathWrap = (s) => `<math xmlns="http://www.w3.org/1998/Math/MathML">${row('html', s)}</math>`;
const func = (f, name, arg) => mi(f, name) + paren(f, mi(f, arg));
const step = (f) => func(f, 'U', 't');
const multiply = (f) => f === 'html' ? mo(f, '·') : '\\cdot ';
function rational(f, value) {
    const magnitude = value.n < 0n ? neg(value) : value;
    const numerator = mn(f, String(magnitude.n));
    const result = magnitude.d === 1n ? numerator : frac(f, numerator, mn(f, String(magnitude.d)));
    return (value.n < 0n ? mo(f, '−') : '') + result;
}
function timeArgument(f, shift) {
    return mi(f, 't') + (shift?.n ? mo(f, '−') + rational(f, shift) : '');
}
function delayedStep(f, shift) {
    return mi(f, 'U') + paren(f, timeArgument(f, shift));
}
function delayFactor(f, variable, shift) {
    return sup(f, mi(f, 'e'), mo(f, '−') + (shift.n === shift.d ? '' : rational(f, shift)) + mi(f, variable));
}
function shifted(f, child, shift, render) {
    const hasInverse = contains(child, 'I');
    const body = isC(child, 1) ? '' : render(hasInverse ? undefined : shift);
    const substitution = f === 'tex' ? ' _{' + mi(f, 't') + '\\mapsto ' + timeArgument(f, shift) + '}'
        : '<msub><mrow><mo>[</mo>' + body + '<mo>]</mo></mrow><mrow><mi>t</mi><mo>↦</mo>' + timeArgument(f, shift) + '</mrow></msub>';
    const content = hasInverse ? f === 'tex' ? '\\left[' + body + '\\right]' + substitution : substitution
        : child.kind === 'sum' ? paren(f, body) : body;
    return content + delayedStep(f, shift);
}
function original(f, e, notation) {
    const body = expression(f, e, notation);
    if (!notation.causal || isC(e, 0) || contains(e, 'delayT'))
        return body;
    return (e.kind === 'sum' ? paren(f, body) : body) + step(f);
}
function expression(f, e, notation, offset) {
    const render = (child) => expression(f, child, notation, offset);
    const time = timeArgument(f, offset);
    const factorTime = offset?.n ? paren(f, time) : time;
    switch (e.kind) {
        case 'q': return rational(f, e.value);
        case 'parameter': return mi(f, 'abcd'[e.index] ?? '?');
        case 'exp': {
            const rate = e.value.n === e.value.d ? '' : e.value.n === -e.value.d ? mo(f, '−') : rational(f, e.value);
            return sup(f, mi(f, 'e'), rate + factorTime);
        }
        case 'sin':
        case 'cos': {
            const symbol = f === 'tex' ? '\\' + e.kind : e.kind;
            const frequency = e.value.n === e.value.d ? '' : rational(f, e.value);
            return mi(f, symbol) + paren(f, frequency ? frequency + factorTime : time);
        }
        case 'delayS': return delayFactor(f, notation.variable, e.shift) + (e.child.kind === 'sum' ? paren(f, render(e.child)) : isC(e.child, 1) ? '' : render(e.child));
        case 'delayT': return shifted(f, e.child, e.shift, amount => expression(f, e.child, notation, amount));
        case 's': return mi(f, notation.variable);
        case 't': return factorTime;
        case 'Y': {
            if (f !== 'html' || notation.variable !== 's')
                return func(f, 'Y', notation.variable);
            return '<mi>Y</mi><mrow><mo class="short-paren" stretchy="false">(</mo><mi>s</mi><mo class="short-paren" stretchy="false">)</mo></mrow>';
        }
        case 'y': return func(f, 'y', 't');
        case 'initial': return mi(f, 'y') + paren(f, mn(f, '0'));
        case 'initialSlope': return mi(f, f === 'html' ? 'y′' : "y'") + paren(f, mn(f, '0'));
        case 'derivative': return mi(f, f === 'html' ? 'y′' : "y'") + paren(f, mi(f, 't'));
        case 'derivative2': return mi(f, f === 'html' ? 'y″' : "y''") + paren(f, mi(f, 't'));
        case 'sum': return e.terms.map((term, i) => {
            const [negative, positive] = splitSign(term);
            return (negative ? mo(f, '−') : i ? mo(f, '+') : '') + render(positive);
        }).join('');
        case 'product': return e.terms.map((term, i) => {
            if (!i && isC(term, -1))
                return mo(f, '−');
            const [negative] = splitSign(term);
            const next = i && ((term.kind === 'q') || negative) && !isC(e.terms[i - 1], -1) ? multiply(f) : '';
            const content = term.kind === 'sum' || i && negative ? paren(f, render(term)) : render(term);
            return next + content;
        }).join('');
        case 'fraction': return frac(f, render(e.top), render(e.bottom));
        case 'power': return sup(f, (e.child.kind === 's' || e.child.kind === 't') ? render(e.child) : paren(f, render(e.child)), mn(f, String(e.degree)));
        case 'L':
        case 'I': {
            const symbol = mi(f, f === 'html' ? 'ℒ' : '\\mathcal L');
            return e.kind === 'L' ? symbol + paren(f, original(f, e.child, notation))
                : sup(f, symbol, mo(f, '−') + mn(f, '1')) + paren(f, render(e.child));
        }
    }
}
export function playMath(e, n, path, options = {}) {
    const f = 'html';
    function grip(content, id, node) {
        if (options.mark && !options.mark(id, node))
            return content;
        const pressed = options.selected?.includes(id) ?? false;
        return `<mrow data-grip="${id}"${options.keyboard ? ` tabindex="0" role="button" aria-pressed="${pressed}"` : ''} class="math-grip${pressed ? ' grip-selected' : ''}">${content}</mrow>`;
    }
    function draw(node, id, unsigned = false, causal = false, splitSigns = false, offset) {
        const child = (value, i, abs = false, cs = false) => draw(value, `${id}.${i}`, abs, cs, false, offset);
        let output;
        switch (node.kind) {
            case 'q':
                output = rational(f, unsigned && node.value.n < 0n ? neg(node.value) : node.value);
                break;
            case 'sum':
                output = node.terms.map((term, i) => {
                    const [negative] = splitSign(term);
                    const sign = negative ? '−' : i ? '+' : '';
                    const operator = splitSigns && i
                        ? `<mo class="sum-grip" data-sum-grip="${id}.${i}" lspace=".25em" rspace=".25em">${sign}</mo>` : sign ? mo(f, sign) : '';
                    return operator + child(term, i, negative, causal && !splitSigns && contains(node, 'delayT'));
                }).join('');
                break;
            case 'product':
                output = node.terms.map((term, i) => {
                    if (!i && isC(term, -1))
                        return grip(unsigned ? '' : mo(f, '−'), `${id}.0`, term);
                    const [negative] = splitSign(term);
                    const dot = i && (term.kind === 'q' || negative) && !isC(node.terms[i - 1], -1) ? multiply(f) : '';
                    let part = child(term, i, !i && unsigned);
                    if (term.kind === 'sum' || i && negative)
                        part = paren(f, part);
                    return dot + part;
                }).join('');
                break;
            case 'fraction': {
                const [negative] = splitSign(node.top);
                output = (negative && !unsigned ? mo(f, '−') : '') +
                    frac(f, child(node.top, 0, unsigned || negative), child(node.bottom, 1));
                break;
            }
            case 'power': {
                const base = child(node.child, 0);
                output = sup(f, node.child.kind === 's' || node.child.kind === 't' ? base : paren(f, base), mn(f, String(node.degree)));
                break;
            }
            case 'delayS': {
                const factor = `<mrow data-delay-grip="${id}" class="sum-grip">${delayFactor(f, n.variable, node.shift)}</mrow>`;
                output = factor + (node.child.kind === 'sum' ? paren(f, child(node.child, 0)) : isC(node.child, 1) ? '' : child(node.child, 0));
                break;
            }
            case 'delayT':
                output = shifted(f, node.child, node.shift, amount => draw(node.child, `${id}.0`, false, false, false, amount));
                break;
            case 'L':
            case 'I': {
                const symbol = `<mi data-operator-grip="${id}">ℒ</mi>`;
                output = (node.kind === 'L' ? symbol : sup(f, symbol, mo(f, '−') + mn(f, '1'))) +
                    paren(f, draw(node.child, `${id}.0`, false, node.kind === 'L' && n.causal, true));
                break;
            }
            default: output = expression(f, node, n, offset);
        }
        if (causal && !isC(node, 0) && !contains(node, 'delayT'))
            output = (node.kind === 'sum' ? paren(f, output) : output) + step(f);
        return grip(output, id, node);
    }
    return mathWrap(draw(e, path, options.unsigned, options.causal));
}
function temporal(f, e, notation) {
    if (!contains(e, 'I', 'delayT'))
        return original(f, e, notation);
    if (e.kind !== 'sum')
        return expression(f, e, notation);
    return e.terms.map((part, i) => {
        const [negative, positive] = splitSign(part);
        return (negative ? mo(f, '−') : i ? mo(f, '+') : '') + temporal(f, positive, notation);
    }).join('');
}
function equationMarkup(f, equation, notation, domain) {
    const timeResult = domain === 'inverse' || domain === 'complete';
    const causalY = f === 'tex' ? 'y_c' : '<msub><mi>y</mi><mi>c</mi></msub>';
    const left = timeResult && notation.causal ? causalY + paren(f, mi(f, 't')) : expression(f, equation.left, notation);
    const right = timeResult ? temporal(f, equation.right, notation) : expression(f, equation.right, notation);
    return left + mo(f, '=') + right;
}
export const math = (e, n, causalPart = false) => mathWrap(causalPart ? original('html', e, n) : expression('html', e, n));
export const tex = (e, n) => expression('tex', e, n);
export const equationHTML = (eq, n, domain) => mathWrap(equationMarkup('html', eq, n, domain));
export const equationTeX = (eq, n, domain) => equationMarkup('tex', eq, n, domain);
export const functionLabel = (label, n) => label.replace(/\bs\b/g, n.variable);
export const yLabel = (n, domain) => n.causal && (domain === 'inverse' || domain === 'complete')
    ? mathWrap('<msub><mi>y</mi><mi>c</mi></msub>' + paren('html', mi('html', 't'))) : math({ kind: 'y' }, n);
export const ILabel = mathWrap(sup('html', mi('html', 'ℒ'), mo('html', '−') + mn('html', '1')));
export const initialHTML = (n, value, slope = false) => equationHTML({ left: { kind: slope ? 'initialSlope' : 'initial' }, right: C(value) }, n, 'time');
export function explain(operation, n, operand = '') {
    const text = {
        direct: n.causal ? 'On applique la transformée de Laplace aux deux membres. Chaque terme sur t ≥ 0 est prolongé par zéro. Y est la transformée de y(t)U(t).' : 'On applique la transformée de Laplace aux deux membres sur t ≥ 0 et on note Y la transformée de y.',
        translate: 'Le facteur exponentiel devient un retard dans le temps. On décale l’original et on écrit l’échelon retardé.',
        'split-at': 'Par linéarité, on scinde la transformée au niveau du signe saisi.',
        'split-term': 'Par linéarité, on sépare le terme saisi du reste de la somme.',
        'expand-clean': 'On distribue le facteur et on calcule les produits numériques.',
        linearity: 'Par linéarité, la transformée d’une somme est la somme des transformées.',
        scalar: 'Par linéarité, on sort le coefficient constant de la transformée.',
        derive: 'On construit la transformée de la dérivée à l’aide des données initiales.',
        'split-written': 'On construit une somme d’éléments simples et on vérifie son équivalence.',
        evaluate: 'On applique la formule de transformée directe au bloc choisi.',
        substitute: 'On remplace la condition initiale sélectionnée par sa valeur.',
        add: `On ajoute ${operand} à chacun des deux membres.`,
        subtract: `On soustrait ${operand} à chacun des deux membres.`,
        multiply: `On multiplie les deux membres par ${operand}, sur un demi-plan commun où ce facteur est défini et non nul.`,
        'transfer-factor': `On divise les deux membres par ${operand} et on simplifie le facteur dans son membre d’origine.`,
        divide: `On divise les deux membres par ${operand}, sur un demi-plan commun où ce facteur est défini et non nul.`,
        move: `On soustrait le terme ${operand} aux deux membres, puis on réduit son membre d’origine.`,
        simplify: 'On réduit l’expression sélectionnée en conservant sa valeur.',
        swap: 'On échange le membre gauche et le membre droit de l’égalité.',
        common: 'On ramène les termes sélectionnés au même dénominateur, sans réduire le numérateur.',
        'complete-square': 'On complète le carré pour faire apparaître la variable décalée.',
        'center-numerator': 'On scinde le numérateur en un multiple de la variable décalée et un terme constant.',
        'factor-poles': 'On factorise le polynôme en faisant apparaître ses facteurs linéaires.',
        'cancel-factor': 'On simplifie un facteur commun au numérateur et au dénominateur, sur le demi-plan où il ne s’annule pas.',
        expand: 'On distribue le facteur sur chaque terme de la somme.',
        factor: 'On met l’inconnue transformée en facteur commun dans les termes sélectionnés.',
        split: 'On décompose la fraction en éléments simples. La mise au même dénominateur redonne la fraction initiale.',
        inverse: n.causal ? 'On applique la transformée inverse aux deux membres. Le membre gauche devient le prolongement causal de y, noté y_c.' : 'On applique la transformée inverse aux deux membres pour revenir à y(t) sur t ≥ 0.',
        identify: 'On identifie l’original à l’aide du formulaire.',
        reorder: 'On permute les termes de la somme.',
        validate: 'Sur t ≥ 0, on dérive la solution y puis on la substitue dans l’équation différentielle. L’équation et les données initiales sont vérifiées exactement.',
    };
    return text[operation] ?? '';
}
export function workshopHTML(e, factors, n) {
    const part = (coefficient, denominator) => frac('html', mi('html', coefficient), expression('html', denominator, n));
    return mathWrap(expression('html', e, n) + mo('html', '=') +
        factors.map((factor, i) => part(String.fromCharCode(65 + i), factor)).join(mo('html', '+')));
}
