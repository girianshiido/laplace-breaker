import { decomposeFraction, startDecomposition } from './decomposition.js';
import { centerNumerator } from './fractions.js';
import { q, times, readQ } from './exact.js';
import { C, I, children, delay, frac, poleFactor, pow, product, replace, sum } from './expression.js';
import { extract, linearity } from './engine.js';
import { spectrumEqual, spectralConstant, timeSineSpectrum } from './spectrum.js';
import { parseOperand } from './operand.js';
import { escape, math } from './render.js';
import { timeTerms } from './time.js';
const ruleLabels = { linearity: 'Scinder la somme', scalar: 'Sortir le coefficient', translate: 'Appliquer la translation', center: 'Scinder le numérateur' };
const rules = ['linearity', 'scalar', 'translate', 'center'];
export const startTransformWorkshop = (expression) => ({ steps: [{ expression }] });
const snapshot = (workshop) => workshop.steps.at(-1);
const equation = (workshop) => ({ left: snapshot(workshop).expression, right: C(0) });
function blocks(workshop) {
    function locate(node, path) {
        if (node.kind === 'L' || node.kind === 'I')
            return [{ node, path }];
        return children(node).flatMap((child, i) => locate(child, (path + '.' + i)));
    }
    return locate(snapshot(workshop).expression, 'left');
}
export function selectTransformBlock(workshop, path) {
    return blocks(workshop).some(block => block.path === path) ? { ...workshop, selected: path } : workshop;
}
const active = (workshop) => {
    const pending = blocks(workshop);
    return pending.find(block => block.path === workshop.selected) ?? pending[0];
};
export const transformWorkshopDone = (workshop) => !active(workshop);
export function undoTransformWorkshop(workshop) {
    return workshop.steps.length > 1 ? { steps: workshop.steps.slice(0, -1) } : workshop;
}
function record(workshop, path, result, explanation) {
    return { steps: [...workshop.steps, { expression: replace(equation(workshop), path, result).left, explanation }] };
}
function rewrite(node, rule) {
    if (rule === 'linearity')
        return linearity(node);
    if (rule === 'scalar')
        return extract(node);
    if (rule === 'center') {
        if (node.kind !== 'I')
            throw Error('Sélectionne une transformée inverse.');
        return I(centerNumerator(node.child));
    }
    if (node.kind === 'L' && node.child.kind === 'delayT')
        return delay('delayS', node.child.shift, { kind: 'L', child: node.child.child });
    if (node.kind === 'I' && node.child.kind === 'delayS')
        return delay('delayT', node.child.shift, { kind: 'I', child: node.child.child });
    throw Error('Sélectionne un bloc contenant un retard.');
}
export function rewriteTransformWorkshop(workshop, rule) {
    const block = active(workshop);
    if (!block)
        throw Error('Toutes les transformées ont été calculées.');
    const result = rewrite(block.node, rule);
    return record(workshop, block.path, result, rule === 'linearity'
        ? 'Par linéarité, on traite les termes séparément.'
        : rule === 'scalar' ? 'Le coefficient constant multiplie la transformée du bloc.'
            : rule === 'center' ? 'Le numérateur est scindé pour faire apparaître les termes en sinus et en cosinus.'
                : 'La translation relie l’échelon retardé au facteur exponentiel.');
}
export function workshopDecomposition(workshop) {
    const node = active(workshop)?.node;
    if (node?.kind !== 'I' || node.child.kind !== 'fraction')
        return;
    try {
        const initial = startDecomposition(node.child);
        if (node.child.top.kind === 'q' && initial.slots.slice(1).every(slot => slot.order > 1))
            return;
        return initial;
    }
    catch {
        return undefined;
    }
}
export function applyWorkshopDecomposition(workshop, values) {
    const block = active(workshop);
    if (block?.node.kind !== 'I')
        throw Error('Sélectionne une fraction à inverser.');
    return record(workshop, block.path, I(decomposeFraction(block.node.child, values)), 'La décomposition en éléments simples est vérifiée.');
}
export function laplaceOf(e) {
    return sum(...timeTerms(e).map(term => {
        const shifted = (body) => term.shift?.n ? delay('delayS', term.shift, body) : body;
        const variable = poleFactor(term.rate);
        if (term.wave && term.frequency) {
            if (term.wave === 'sin' && term.degree === 1)
                return shifted(timeSineSpectrum(term.frequency, term.rate, term.coefficient));
            if (term.degree)
                throw Error('Pour un produit avec une oscillation, cet atelier utilise la formule du sinus multiplié par t.');
            return shifted(frac(product(C(term.coefficient), term.wave === 'sin' ? C(term.frequency) : variable), sum(pow(variable, 2), C(times(term.frequency, term.frequency)))));
        }
        let factorial = 1n;
        for (let k = 2; k <= term.degree; k++)
            factorial *= BigInt(k);
        return shifted(frac(C(times(term.coefficient, q(factorial))), pow(variable, term.degree + 1)));
    }));
}
export function parseTransformAnswer(input, direct, notation) {
    if (direct)
        return parseOperand(input, notation.variable, false, q(0), true);
    if (input.length > 100)
        throw Error('Saisis une expression courte.');
    const source = input.replace(/[\s]/g, '').replaceAll('−', '-').replaceAll('×', '*')
        .replaceAll('{', '(').replaceAll('}', ')');
    let depth = 0;
    let start = 0;
    const terms = [];
    for (let i = 0; i < source.length; i++) {
        const symbol = source[i];
        if ((symbol === '+' || symbol === '-') && !depth && i > start && !'+-*/^'.includes(source[i - 1])) {
            terms.push(source.slice(start, i));
            start = i;
        }
        if (symbol === '(')
            depth++;
        if (symbol === ')')
            depth--;
    }
    terms.push(source.slice(start));
    return sum(...terms.map(term => {
        const step = /U\(t-(\d+(?:\/\d+)?)\)/.exec(term);
        if (!step || step.index === undefined)
            return parseOperand(term, 't');
        const before = term.slice(0, step.index);
        const after = term.slice(step.index + step[0].length);
        if ([...before].reduce((level, char) => level + (char === '(' ? 1 : char === ')' ? -1 : 0), 0)) {
            throw Error('Place U(t−τ) hors des parenthèses du terme retardé.');
        }
        const left = before.replace(/\*$/, '');
        const right = after.startsWith('/') ? '1' + after : after.replace(/^\*/, '');
        const body = !left || left === '+' || left === '-' ? left + (right || '1')
            : right ? left + '*' + right : left;
        const shift = readQ(step[1]);
        return delay('delayT', shift, parseOperand(body, 't', false, shift));
    }));
}
export function checkTransformBlock(workshop, input, notation) {
    const block = active(workshop);
    if (block?.node.kind !== 'L' && block?.node.kind !== 'I')
        throw Error('Sélectionne une transformée à calculer.');
    const { node, path } = block;
    const direct = node.kind === 'L';
    const answer = parseTransformAnswer(input, direct, notation);
    const expected = direct ? laplaceOf(node.child) : node.child;
    const actual = direct ? answer : laplaceOf(answer);
    if (!spectralConstant(actual) || !spectrumEqual(expected, actual))
        throw Error('Vérifie la ligne du formulaire adaptée au bloc sélectionné.');
    return record(workshop, path, answer, direct ? 'La transformée du bloc est vérifiée.' : 'L’original du bloc est vérifié.');
}
export function transformWorkshopMarkup(workshop, notation) {
    const selected = active(workshop);
    const button = (action, label, value = '', extra = '') => '<button type="button" data-action="' + action + '" data-value="' + value + '"' + extra + '>' + label + '</button>';
    const choices = blocks(workshop).map(({ path, node }) => button('workshop-select', math(node, notation), path, ' aria-pressed="' + (path === selected?.path) + '"')).join('');
    const available = rules.filter(rule => {
        if (!selected)
            return false;
        try {
            rewrite(selected.node, rule);
            return true;
        }
        catch {
            return false;
        }
    });
    const commands = available.map(rule => button('workshop-rule', ruleLabels[rule], rule)).join('') +
        (workshopDecomposition(workshop) ? button('workshop-decompose', 'Décomposer en éléments simples') : '');
    const panel = selected
        ? '<div class="lesson-controls transform-blocks" aria-label="Transformées à calculer">' + choices + '</div>' +
            '<div class="lesson-controls">' + commands + '</div>' +
            '<form data-action="check-transform-block"><label class="field">' +
            (selected.node.kind === 'L' ? 'Transformée du bloc sélectionné' : 'Original du bloc sélectionné') +
            '<input class="math-field" name="answer" required maxlength="100" autocomplete="off" spellcheck="false"></label>' +
            '<p class="dialog-error" role="status"></p><button class="primary" type="submit">Vérifier le bloc</button></form>'
        : '<p role="status" tabindex="-1">Calcul terminé. Tous les blocs ont été vérifiés.</p>';
    const history = workshop.steps.slice(1).map(step => '<li><p>' + escape(step.explanation ?? '') + '</p><div class="equation-readout">' + math(step.expression, notation) + '</div></li>').join('');
    return '<div class="equation-readout workshop-calculation">' + math(snapshot(workshop).expression, notation) + '</div>' +
        panel + '<div class="lesson-controls">' +
        button('workshop-undo', 'Annuler la dernière étape', '', workshop.steps.length < 2 ? ' disabled' : '') +
        button('workshop-close', 'Revenir à l’exercice') + '</div>' +
        (history ? '<details class="workshop-history"><summary>Étapes du calcul</summary><ol>' + history + '</ol></details>' : '');
}
