import { q } from './exact.js';
import { type Expr, C, S, T, E, L, I, frac, pow, product, sum, trig, delay, poleFactor } from './expression.js';
import { type Notation, escape, equationHTML, math, ILabel } from './render.js';
import { spectrumEqual, timeSineSpectrum } from './spectrum.js';
import { type TransformWorkshop, transformWorkshopDone, transformWorkshopMarkup, laplaceOf, parseTransformAnswer } from './training-workshop.js';

export type Direction = 'direct' | 'inverse';
export const directions = ['direct', 'inverse'] as const;
export type TrainingProgress = Record<Direction, number[]>;
interface Pair { title: string; time: Expr; spectral: Expr; advice: string }

const dampedArgument = poleFactor(q(-1));
const dampedDenominator = sum(pow(dampedArgument, 2), C(4));
const dampedCosine = product(E(q(-1)), trig('cos', q(2)));
const dampedSine = product(E(q(-1)), trig('sin', q(2)));

const pairs: Pair[] = [
  { title: 'Une constante', time: C(3), spectral: frac(C(3), S), advice: 'Sors le coefficient constant, puis utilise la ligne 1 du formulaire.' },
  { title: 'Une rampe', time: product(C(2), T), spectral: frac(C(2), pow(S, 2)), advice: 'La rampe t correspond à l’inverse du carré de la variable de Laplace.' },
  { title: 'Une exponentielle décroissante', time: E(q(-3)), spectral: frac(C(1), poleFactor(q(-3))), advice: 'Dans le dénominateur, soustrais le taux de l’exponentielle.' },
  { title: 'Une somme de deux fonctions', time: sum(C(3), product(C(-2), T)), spectral: sum(frac(C(3), S), frac(C(-2), pow(S, 2))), advice: 'Applique la linéarité en conservant le signe et le coefficient de chaque terme.' },
  { title: 'Un pôle double', time: product(T, E(q(-2))), spectral: frac(C(1), pow(poleFactor(q(-2)), 2)), advice: 'Le carré d’un facteur décalé dans le dénominateur correspond à une rampe multipliée par une exponentielle.' },
  { title: 'Un sinus', time: trig('sin', q(3)), spectral: frac(C(3), sum(pow(S, 2), C(9))), advice: 'Le numérateur de la formule du sinus est la pulsation.' },
  { title: 'Un cosinus', time: product(C(2), trig('cos', q(2))), spectral: frac(product(C(2), S), sum(pow(S, 2), C(4))), advice: 'La variable de Laplace au numérateur est caractéristique du cosinus.' },
  { title: 'Un cosinus amorti', time: dampedCosine, spectral: frac(dampedArgument, dampedDenominator), advice: 'Le même décalage apparaît dans la variable au numérateur et dans le carré au dénominateur.' },
  { title: 'Une rampe quadratique', time: pow(T, 2), spectral: frac(C(2), pow(S, 3)), advice: 'La transformée de t² contient 2 au numérateur, puisque 2! = 2.' },
  { title: 'Deux exponentielles', time: sum(product(C(q(3, 2)), E(q(-1))), product(C(q(-1, 2)), E(q(-3)))),
    spectral: sum(frac(C(q(3, 2)), poleFactor(q(-1))), frac(C(q(-1, 2)), poleFactor(q(-3)))),
    advice: 'Applique la linéarité et traite séparément les deux pôles et leurs coefficients.' },
  { title: 'Une oscillation amortie composée', time: sum(dampedCosine, dampedSine),
    spectral: sum(frac(dampedArgument, dampedDenominator), frac(C(2), dampedDenominator)),
    advice: 'Le dénominateur commun indique le même amortissement. Les numérateurs distinguent le sinus et le cosinus.' },
  { title: 'Un échelon retardé', time: delay('delayT', q(2), C(1)), spectral: delay('delayS', q(2), frac(C(1), S)),
    advice: 'Le retard de 2 multiplie la transformée de l’échelon par une exponentielle.' },
  { title: 'Une rampe retardée', time: delay('delayT', q(1), T), spectral: delay('delayS', q(1), frac(C(1), pow(S, 2))),
    advice: 'Décale à la fois le temps dans la rampe et l’échelon qui la déclenche.' },
  { title: 'Une impulsion rectangulaire', time: sum(delay('delayT', q(1), C(1)), product(C(-1), delay('delayT', q(3), C(1)))),
    spectral: sum(delay('delayS', q(1), frac(C(1), S)), product(C(-1), delay('delayS', q(3), frac(C(1), S)))),
    advice: 'Soustrais le second échelon pour ramener le signal à zéro après la fin de l’impulsion.' },
  { title: 'Deux pôles simples', time: sum(E(q(-1)), E(q(-2))),
    spectral: frac(sum(product(C(2), S), C(3)), product(poleFactor(q(-1)), poleFactor(q(-2)))),
    advice: 'Écris un terme par pôle, identifie leurs coefficients, puis utilise la linéarité.' },
  { title: 'Un pôle simple et un pôle double', time: sum(C(q(1, 4)), product(C(q(-1, 4)), E(q(-2))), product(C(q(-1, 2)), T, E(q(-2)))),
    spectral: frac(C(1), product(S, pow(poleFactor(q(-2)), 2))),
    advice: 'Le pôle double donne un terme en 1/(s+2) et un autre en 1/(s+2)².' },
  { title: 'Un pôle réel et un facteur quadratique', time: sum(E(q(-2)), trig('cos', q(1)), product(C(-1), trig('sin', q(1)))),
    spectral: frac(sum(product(C(2), pow(S, 2)), S, C(-1)), product(poleFactor(q(-2)), sum(pow(S, 2), C(1)))),
    advice: 'Utilise un numérateur du premier degré pour le facteur quadratique. Scinde-le ensuite pour reconnaître le sinus et le cosinus.' },
  { title: 'Un sinus multiplié par le temps', time: product(T, trig('sin', q(3))), spectral: timeSineSpectrum(q(3)),
    advice: 'Le produit par t correspond à l’opposé de la dérivée de la transformée. Repère le carré du dénominateur.' },
];

const rows: [Expr, Expr][] = [
  [C(1), frac(C(1), S)],
  [T, frac(C(1), pow(S, 2))],
  [E(q(-2)), frac(C(1), poleFactor(q(-2)))],
  [product(T, E(q(-2))), frac(C(1), pow(poleFactor(q(-2)), 2))],
  [trig('sin', q(2)), frac(C(2), sum(pow(S, 2), C(4)))],
  [trig('cos', q(2)), frac(S, sum(pow(S, 2), C(4)))],
  [dampedCosine, frac(dampedArgument, dampedDenominator)],
  [dampedSine, frac(C(2), dampedDenominator)],
  [pow(T, 2), frac(C(2), pow(S, 3))],
  [delay('delayT', q(1), C(1)), delay('delayS', q(1), frac(C(1), S))],
  [delay('delayT', q(2), T), delay('delayS', q(2), frac(C(1), pow(S, 2)))],
  [product(T, trig('sin', q(2))), timeSineSpectrum(q(2))],
];

export const trainingCount = pairs.length;
export const trainingQuestion = (direction: Direction, index: number) => direction === 'direct' ? L(pairs[index].time) : I(pairs[index].spectral);

export function verifyTransform(direction: Direction, index: number, input: string, notation: Notation) {
  const pair = pairs[index];
  const direct = direction === 'direct';
  const answer = parseTransformAnswer(input, direct, notation);
  const matches = spectrumEqual(direct ? answer : laplaceOf(answer), pair.spectral);
  if (!matches) throw Error(pair.advice);
}

export function transformTraining(direction: Direction, index: number, completed: readonly number[], notation: Notation, workshop?: TransformWorkshop) {
  const direct = direction === 'direct';
  const pair = pairs[index];
  const solved = completed.includes(index);
  const domain = direct ? 'laplace' : 'time';
  const question = trainingQuestion(direction, index);
  const answer = direct ? pair.spectral : pair.time;
  const next = index + 1 < trainingCount ? index + 1 : pairs.findIndex((_, i) => !completed.includes(i));
  const controls = directions.map(value => '<button type="button" data-action="transform-direction" data-value="' + value + '" aria-pressed="' +
    (direction === value) + '">' + (value === 'direct' ? 'Transformée directe' : 'Transformée inverse') + '</button>').join('');
  const steps = pairs.map(({ title }, item) => '<button type="button" data-action="transform-index" data-value="' + item +
    '" aria-label="' + (item + 1) + '. ' + escape(title) + (completed.includes(item) ? ', vérifié' : '') + '"' +
    (index === item ? ' aria-current="step"' : '') + '>' + (item + 1) + (completed.includes(item) ? ' ✓' : '') + '</button>').join('');
  const formula = rows.map(([time, spectral]) => '<li>' + equationHTML({ left: L(time), right: spectral }, notation, 'laplace') + '</li>').join('');
  const placeholder = direct ? 'Ex. 2/(' + notation.variable + '+1)' : 'Ex. 2t+exp(-3t)';
  const nextButton = next >= 0 ? '<button class="primary" type="button" data-action="transform-index" data-value="' + next + '">Exercice suivant</button>' :
    direct ? '<button class="primary" type="button" data-action="transform-direction" data-value="inverse">Calculer les inverses</button>' : '<a href="#campaign">Passer aux équations</a>';
  const openWorkshop = '<button type="button" data-action="workshop-start">Calculer par étapes</button>';
  const free = '<div class="equation-readout">' +
    (solved ? equationHTML({ left: question, right: answer }, notation, domain) : math(question, notation)) + '</div>' +
    (solved
      ? '<p role="status" tabindex="-1">Expression vérifiée. ' + pair.advice + '</p><div class="lesson-controls">' + nextButton + openWorkshop + '</div>'
      : '<form data-action="check-transform"><label class="field">' + (direct ? 'Ta transformée' : 'Ton original') +
        '<input type="text" name="answer" class="math-field" maxlength="100" required spellcheck="false" autocomplete="off" placeholder="' + placeholder + '"></label>' +
        (direct ? '<p class="small muted">Entoure un dénominateur composé de parenthèses. Pour un retard, écris exp(−τ' + notation.variable + ').</p>' :
          '<p class="small muted">Utilise exp(at) ou e^(at), sin(bt), cos(bt) et des fractions exactes. Écris par exemple (t−1)U(t−1) pour une rampe retardée.</p>') +
        '<p class="dialog-error" role="status"></p><div class="lesson-controls"><button class="primary" type="submit">Vérifier</button>' + openWorkshop + '</div></form>');
  const exercise = workshop
    ? transformWorkshopMarkup(workshop, notation) + (transformWorkshopDone(workshop) ? nextButton : '')
    : free;
  return '<section class="portal" aria-labelledby="transform-title"><h1 id="transform-title" tabindex="-1">Calculer des transformées</h1>' +
    '<p class="muted">Utilise le formulaire pour passer du temps au domaine de Laplace, ou pour retrouver l’original sur <var>t</var> ≥ 0.</p>' +
    '<div class="lesson-controls" aria-label="Sens de calcul">' + controls + '</div>' +
    '<div class="lesson-controls training-steps" aria-label="Exercices">' + steps + '</div>' +
    '<div class="training-grid"><article class="skill-card"><h2>' + pair.title + '</h2><p class="small muted">' + (index + 1) + ' / ' + trainingCount + '</p>' +
    exercise +
    '</article><details class="skill-card" open><summary>Formulaire</summary><p class="small">La linéarité permet de traiter chaque terme séparément. Lis les égalités de droite à gauche pour ' + ILabel + '.</p>' +
    '<ul class="training-formulas">' + formula + '</ul></details></div></section>';
}
