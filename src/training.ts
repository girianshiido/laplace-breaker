import { q, rEq, neg } from './exact.js';
import { type Expr, C, S, T, E, L, I, frac, pow, product, sum, trig, poleFactor } from './expression.js';
import { type Notation, escape, equationHTML, math, ILabel } from './render.js';
import { parseOperand } from './operand.js';
import { alone } from './fractions.js';
import { collectTime, timeTerms } from './time.js';

export type Direction = 'direct' | 'inverse';
export const directions = ['direct', 'inverse'] as const;
export type TrainingProgress = Record<Direction, number[]>;
interface Pair { title: string; time: Expr; spectral: Expr; advice: string }

const pairs: Pair[] = [
  { title: 'Une constante', time: C(3), spectral: frac(C(3), S), advice: 'Sors le coefficient constant, puis utilise la ligne 1 du formulaire.' },
  { title: 'Une rampe', time: product(C(2), T), spectral: frac(C(2), pow(S, 2)), advice: 'La rampe t correspond à l’inverse du carré de la variable de Laplace.' },
  { title: 'Une exponentielle décroissante', time: E(q(-3)), spectral: frac(C(1), poleFactor(q(-3))), advice: 'Dans le dénominateur, soustrais le taux de l’exponentielle.' },
  { title: 'Une somme de deux fonctions', time: sum(C(3), product(C(-2), T)), spectral: sum(frac(C(3), S), frac(C(-2), pow(S, 2))), advice: 'Applique la linéarité en conservant le signe et le coefficient de chaque terme.' },
  { title: 'Un pôle double', time: product(T, E(q(-2))), spectral: frac(C(1), pow(poleFactor(q(-2)), 2)), advice: 'Le carré d’un facteur décalé dans le dénominateur correspond à une rampe multipliée par une exponentielle.' },
  { title: 'Un sinus', time: trig('sin', q(3)), spectral: frac(C(3), sum(pow(S, 2), C(9))), advice: 'Le numérateur de la formule du sinus est la pulsation.' },
  { title: 'Un cosinus', time: product(C(2), trig('cos', q(2))), spectral: frac(product(C(2), S), sum(pow(S, 2), C(4))), advice: 'La variable de Laplace au numérateur est caractéristique du cosinus.' },
  { title: 'Un cosinus amorti', time: product(E(q(-1)), trig('cos', q(2))), spectral: frac(poleFactor(q(-1)), sum(pow(poleFactor(q(-1)), 2), C(4))), advice: 'Le même décalage apparaît dans la variable au numérateur et dans le carré au dénominateur.' },
];

const rows: [Expr, Expr][] = [
  [C(1), frac(C(1), S)],
  [T, frac(C(1), pow(S, 2))],
  [E(q(-2)), frac(C(1), poleFactor(q(-2)))],
  [product(T, E(q(-2))), frac(C(1), pow(poleFactor(q(-2)), 2))],
  [trig('sin', q(2)), frac(C(2), sum(pow(S, 2), C(4)))],
  [trig('cos', q(2)), frac(S, sum(pow(S, 2), C(4)))],
  [pairs[7].time, pairs[7].spectral],
];

export const trainingCount = pairs.length;

export function verifyTransform(direction: Direction, index: number, input: string, notation: Notation) {
  const pair = pairs[index];
  const matches = direction === 'direct'
    ? rEq(alone(parseOperand(input, notation.variable)), alone(pair.spectral))
    : collectTime([...timeTerms(parseOperand(input, 't')), ...timeTerms(pair.time).map(term => ({
      ...term, coefficient: neg(term.coefficient),
    }))]).length === 0;
  if (!matches) throw Error(pair.advice);
}

export function transformTraining(direction: Direction, index: number, completed: readonly number[], notation: Notation) {
  const direct = direction === 'direct';
  const pair = pairs[index];
  const solved = completed.includes(index);
  const domain = direct ? 'laplace' : 'time';
  const question = direct ? L(pair.time) : I(pair.spectral);
  const answer = direct ? pair.spectral : pair.time;
  const next = index + 1 < trainingCount ? index + 1 : pairs.findIndex((_, i) => !completed.includes(i));
  const controls = directions.map(value => '<button type="button" data-action="transform-direction" data-value="' + value + '" aria-pressed="' +
    (direction === value) + '">' + (value === 'direct' ? 'Transformée directe' : 'Transformée inverse') + '</button>').join('');
  const steps = pairs.map(({ title }, item) => '<button type="button" data-action="transform-index" data-value="' + item +
    '" aria-label="' + (item + 1) + '. ' + escape(title) + (completed.includes(item) ? ', vérifié' : '') + '"' +
    (index === item ? ' aria-current="step"' : '') + '>' + (item + 1) + (completed.includes(item) ? ' ✓' : '') + '</button>').join('');
  const formula = rows.map(([time, spectral]) => '<li>' + equationHTML({ left: L(time), right: spectral }, notation, 'laplace') + '</li>').join('');
  const placeholder = direct ? 'Ex. 2/(' + notation.variable + '+1)' : 'Ex. 2t+exp(-3t)';
  return '<section class="portal" aria-labelledby="transform-title"><h1 id="transform-title" tabindex="-1">Calculer des transformées</h1>' +
    '<p class="muted">Utilise le formulaire pour passer du temps au domaine de Laplace, ou pour retrouver l’original sur <var>t</var> ≥ 0.</p>' +
    '<div class="lesson-controls" aria-label="Sens de calcul">' + controls + '</div>' +
    '<div class="lesson-controls training-steps" aria-label="Exercices">' + steps + '</div>' +
    '<div class="training-grid"><article class="skill-card"><h2>' + pair.title + '</h2><p class="small muted">' + (index + 1) + ' / ' + trainingCount + '</p>' +
    '<div class="equation-readout">' + (solved ? equationHTML({ left: question, right: answer }, notation, domain) : math(question, notation)) + '</div>' +
    (solved
      ? '<p role="status" tabindex="-1">Expression vérifiée. ' + pair.advice + '</p>' +
        (next >= 0 ? '<button class="primary" type="button" data-action="transform-index" data-value="' + next + '">Exercice suivant</button>' :
          direct ? '<button class="primary" type="button" data-action="transform-direction" data-value="inverse">Calculer les inverses</button>' : '<a href="#campaign">Passer aux équations</a>')
      : '<form data-action="check-transform"><label class="field">' + (direct ? 'Ta transformée' : 'Ton original') +
        '<input type="text" name="answer" class="math-field" maxlength="100" required spellcheck="false" autocomplete="off" placeholder="' + placeholder + '"></label>' +
        (direct ? '<p class="small muted">Entoure un dénominateur composé de parenthèses.</p>' :
          '<p class="small muted">Utilise exp(at) ou e^(at), sin(bt), cos(bt) et des fractions exactes.</p>') +
        '<p class="dialog-error" role="status"></p><button class="primary" type="submit">Vérifier</button></form>') +
    '</article><details class="skill-card" open><summary>Formulaire</summary><p class="small">La linéarité permet de traiter chaque terme séparément. Lis les égalités de droite à gauche pour ' + ILabel + '.</p>' +
    '<ul class="training-formulas">' + formula + '</ul></details></div></section>';
}
