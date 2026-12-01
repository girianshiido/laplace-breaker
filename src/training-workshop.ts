import { q, rEq, times } from './exact.js';
import { type Expr, type Path, C, S, at, children, frac, poleFactor, pow, product, replace, sum } from './expression.js';
import { extract, linearity } from './engine.js';
import { alone } from './fractions.js';
import { parseOperand } from './operand.js';
import { escape, math, type Notation } from './render.js';
import { timeTerms } from './time.js';

interface Snapshot { expression: Expr; explanation?: string }
export interface TransformWorkshop { steps: Snapshot[]; selected?: Path }
type Rule = 'linearity' | 'scalar';
const ruleLabels: Record<Rule, string> = { linearity: 'Scinder la somme', scalar: 'Sortir le coefficient' };
const rules = ['linearity', 'scalar'] as const;

export const startTransformWorkshop = (expression: Expr): TransformWorkshop => ({ steps: [{ expression }] });
const snapshot = (workshop: TransformWorkshop) => workshop.steps.at(-1)!;
const equation = (workshop: TransformWorkshop) => ({ left: snapshot(workshop).expression, right: C(0) });

function blocks(workshop: TransformWorkshop) {
  function locate(node: Expr, path: Path): { node: Expr; path: Path }[] {
    if (node.kind === 'L' || node.kind === 'I') return [{ node, path }];
    return children(node).flatMap((child, i) => locate(child, (path + '.' + i) as Path));
  }
  return locate(snapshot(workshop).expression, 'left');
}

export function selectTransformBlock(workshop: TransformWorkshop, path: Path): TransformWorkshop {
  return blocks(workshop).some(block => block.path === path) ? { ...workshop, selected: path } : workshop;
}

const active = (workshop: TransformWorkshop) => {
  const pending = blocks(workshop);
  return pending.find(block => block.path === workshop.selected) ?? pending[0];
};

export const transformWorkshopDone = (workshop: TransformWorkshop) => !active(workshop);
export function undoTransformWorkshop(workshop: TransformWorkshop): TransformWorkshop {
  return workshop.steps.length > 1 ? { steps: workshop.steps.slice(0, -1) } : workshop;
}

function record(workshop: TransformWorkshop, path: Path, result: Expr, explanation: string): TransformWorkshop {
  return { steps: [...workshop.steps, { expression: replace(equation(workshop), path, result).left, explanation }] };
}

export function rewriteTransformWorkshop(workshop: TransformWorkshop, rule: Rule): TransformWorkshop {
  const block = active(workshop);
  if (!block) throw Error('Toutes les transformées ont été calculées.');
  const result = rule === 'linearity' ? linearity(block.node) : extract(block.node);
  return record(workshop, block.path, result, rule === 'linearity'
    ? 'Par linéarité, on traite les termes séparément.'
    : 'Le coefficient constant multiplie la transformée du bloc.');
}

export function laplaceOf(e: Expr) {
  return alone(sum(...timeTerms(e).map(term => {
    if (term.shift?.n) throw Error('Les retards sont traités dans le parcours des signaux retardés.');
    const variable = poleFactor(term.rate);
    if (term.wave && term.frequency) {
      if (term.degree) throw Error('Ce calcul avec un polynôme et une oscillation dépasse le formulaire de cet atelier.');
      return frac(product(C(term.coefficient), term.wave === 'sin' ? C(term.frequency) : variable),
        sum(pow(variable, 2), C(times(term.frequency, term.frequency))));
    }
    let factorial = 1n;
    for (let k = 2; k <= term.degree; k++) factorial *= BigInt(k);
    return frac(C(times(term.coefficient, q(factorial))), pow(variable, term.degree + 1));
  })));
}

export function checkTransformBlock(workshop: TransformWorkshop, input: string, notation: Notation): TransformWorkshop {
  const block = active(workshop);
  if (block?.node.kind !== 'L' && block?.node.kind !== 'I') throw Error('Sélectionne une transformée à calculer.');
  const { node, path } = block;
  const direct = node.kind === 'L';
  const answer = parseOperand(input, direct ? notation.variable : 't');
  const expected = direct ? laplaceOf(node.child) : alone(node.child);
  const actual = direct ? alone(answer) : laplaceOf(answer);
  if (!rEq(expected, actual)) throw Error('Vérifie la ligne du formulaire adaptée au bloc sélectionné.');
  return record(workshop, path, answer, direct ? 'La transformée du bloc est vérifiée.' : 'L’original du bloc est vérifié.');
}

export function transformWorkshopMarkup(workshop: TransformWorkshop, notation: Notation) {
  const selected = active(workshop);
  const button = (action: string, label: string, value = '', extra = '') =>
    '<button type="button" data-action="' + action + '" data-value="' + value + '"' + extra + '>' + label + '</button>';
  const choices = blocks(workshop).map(({ path, node }) => button('workshop-select', math(node, notation), path,
    ' aria-pressed="' + (path === selected?.path) + '"')).join('');
  const available = rules.filter(rule => {
    if (!selected) return false;
    try {
      if (rule === 'linearity') linearity(selected.node);
      else extract(selected.node);
      return true;
    } catch { return false; }
  });
  const commands = available.map(rule => button('workshop-rule', ruleLabels[rule], rule)).join('');
  const panel = selected
    ? '<div class="lesson-controls transform-blocks" aria-label="Transformées à calculer">' + choices + '</div>' +
      '<div class="lesson-controls">' + commands + '</div>' +
      '<form data-action="check-transform-block"><label class="field">' +
      (selected.node.kind === 'L' ? 'Transformée du bloc sélectionné' : 'Original du bloc sélectionné') +
      '<input class="math-field" name="answer" required maxlength="100" autocomplete="off" spellcheck="false"></label>' +
      '<p class="dialog-error" role="status"></p><button class="primary" type="submit">Vérifier le bloc</button></form>'
    : '<p role="status" tabindex="-1">Calcul terminé. Tous les blocs ont été vérifiés.</p>';
  const history = workshop.steps.slice(1).map(step =>
    '<li><p>' + escape(step.explanation ?? '') + '</p><div class="equation-readout">' + math(step.expression, notation) + '</div></li>').join('');
  return '<div class="equation-readout workshop-calculation">' + math(snapshot(workshop).expression, notation) + '</div>' +
    panel + '<div class="lesson-controls">' +
    button('workshop-undo', 'Annuler la dernière étape', '', workshop.steps.length < 2 ? ' disabled' : '') +
    button('workshop-close', 'Revenir à l’exercice') + '</div>' +
    (history ? '<details class="workshop-history"><summary>Étapes du calcul</summary><ol>' + history + '</ol></details>' : '');
}
