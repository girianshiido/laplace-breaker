import { type Q, type RF, q, eq, zero, one, neg, plus, times, over, readQ, rf, rEq, rAdd, rDiv, rMul, rNeg, pEval, pMul, pEq, isZero, str } from './exact.js';
import {
  type Equation, type Expr, type Path, type Affine, at, replace, sideOf, parentOf, serialize, same, contains,
  sum, product, terms, negative, splitSign, C, S, Y, y, initial, L, I, frac, E, isC,
  affine, affineEq, affineExpr, independent, rfExpr, polyExpr, poleFactor, timeTerms,
} from './expression.js';
import { type Level, problem, rate } from './content.js';
import { parseOperand } from './operand.js';

export type Domain = 'time' | 'laplace' | 'inverse' | 'complete';
export interface State { equation: Equation; domain: Domain; exclusions: RF[] }
export type Local = 'linearity' | 'scalar' | 'evaluate' | 'substitute' | 'simplify' | 'expand' | 'factor' | 'split' | 'identify' | 'reorder' | 'move';
export type Global = 'add' | 'subtract' | 'multiply' | 'divide';
export type Operation = Local | Global | 'direct' | 'inverse' | 'validate';
export type Action =
  | { kind: 'direct' | 'inverse' | 'validate' }
  | { kind: Local; paths: Path[]; values?: string[] }
  | { kind: Global; input: string; variable: 's' | 'p' }
  | { kind: Global; source: Path };
export interface Step { action: Action; state: State; operand?: Expr; intermediate?: Equation }
export const initialState = (level: Level): State => ({ equation: problem(level), domain: 'time', exclusions: [] });

export const labels: Record<Operation, string> = {
  direct: 'Appliquer la transformée de Laplace', inverse: 'Appliquer la transformée inverse',
  linearity: 'Scinder la somme', scalar: 'Sortir le coefficient', evaluate: 'Calculer la transformée',
  substitute: 'Remplacer la valeur initiale', simplify: 'Réduire', expand: 'Distribuer',
  factor: 'Factoriser par l’inconnue', split: 'Décomposer en éléments simples',
  identify: 'Identifier l’original', reorder: 'Réordonner', move: 'Transposer le terme',
  add: 'Ajouter aux deux membres', subtract: 'Soustraire aux deux membres',
  multiply: 'Multiplier les deux membres', divide: 'Diviser les deux membres',
  validate: 'Vérifier la solution',
};

export function poles(value: RF, level: Level): Q[] {
  const candidates = [zero, rate(level)];
  const roots = candidates.filter((root, index) =>
    candidates.findIndex(r => eq(r, root)) === index && !pEval(value.d, root).n);
  const productOfFactors = roots.reduce<readonly Q[]>((p, root) => pMul(p, [neg(root), one]), [one]);
  if (!pEq(productOfFactors, value.d)) throw Error('Cette fraction ne rentre pas dans le gabarit à pôles simples. Réduis ou rétablis une forme adaptée.');
  return roots;
}

function alone(e: Expr): RF {
  const value = affine(e);
  if (!independent(value)) throw Error('Cette expression doit être indépendante de l’inconnue.');
  return value.b;
}

function proportional(left: Affine, right: Affine) {
  if (!affineEq(left, right)) throw Error('Cette réécriture modifierait la valeur de l’expression.');
}

function localTarget(state: State, paths: Path[]): { path: Path; value: Expr; selection: number[] } {
  if (!paths.length || paths.length > 32 || new Set(paths).size !== paths.length) throw Error('Sélectionne les blocs à transformer.');
  const path = paths.length === 1 ? paths[0] : parentOf(paths[0]);
  if (!path || (paths.length > 1 && paths.some(p => parentOf(p) !== path))) {
    throw Error('Sélectionne des termes dans la même somme.');
  }
  const value = at(state.equation, path);
  if (paths.length > 1 && value.kind !== 'sum') throw Error('La sélection multiple porte sur des termes d’une même somme.');
  const selection = paths.length === 1 ? [] : paths.map(p => {
    at(state.equation, p);
    return Number(p.split('.').at(-1));
  });
  return { path, value, selection };
}

function evaluate(e: Expr): Expr {
  if (e.kind !== 'L') throw Error('Sélectionne un bloc de transformée directe.');
  const child = e.child;
  switch (child.kind) {
    case 'q': return child.value.n ? frac(child, S) : C(0);
    case 'y': return Y;
    case 'derivative': return sum(product(S, Y), negative(initial));
    default: throw Error('Utilise d’abord la linéarité ou extrais le coefficient constant.');
  }
}
function linearity(e: Expr): Expr {
  if (e.kind !== 'L' && e.kind !== 'I') throw Error('Sélectionne un bloc portant une transformée.');
  if (e.child.kind !== 'sum') throw Error('La linéarité sépare une somme. Elle ne transforme pas un produit en produit des transformées.');
  const wrap = e.kind === 'L' ? L : I;
  return sum(...e.child.terms.map(term => {
    const [sign, body] = splitSign(term);
    return sign ? negative(wrap(body)) : wrap(body);
  }));
}
function extract(e: Expr): Expr {
  if (e.kind !== 'L' && e.kind !== 'I') throw Error('Sélectionne une transformée contenant un coefficient constant.');
  const inner = e.child;
  const wrap = e.kind === 'L' ? L : I;
  if (inner.kind === 'product' && inner.terms[0].kind === 'q') return product(inner.terms[0], wrap(product(...inner.terms.slice(1))));
  if (e.kind === 'I' && inner.kind === 'fraction' && inner.top.kind === 'q' && !isC(inner.top, 1)) {
    return product(inner.top, I(frac(C(1), inner.bottom)));
  }
  throw Error('Aucun facteur constant à extraire dans ce bloc.');
}
function expand(e: Expr): Expr {
  if (e.kind === 'product') {
    const index = e.terms.findIndex(t => t.kind === 'sum');
    if (index >= 0) return sum(...terms(e.terms[index]).map(term => product(...e.terms.map((t, i) => i === index ? term : t))));
  }
  if (e.kind === 'fraction' && e.top.kind === 'sum') {
    return sum(...e.top.terms.map(term => frac(term, e.bottom)));
  }
  throw Error('Sélectionne un produit avec une somme, ou une fraction dont le numérateur est une somme.');
}
function factor(e: Expr, selection: number[]): Expr {
  if (e.kind !== 'sum') throw Error('Sélectionne une somme ou plusieurs termes contenant l’inconnue.');
  const entries = e.terms.map((term, index) => ({ index, value: affine(term) }));
  const chosen = entries.filter(({ value, index }) => selection.length ? selection.includes(index) : !independent(value));
  if (chosen.length < 2 || chosen.some(({ value }) => independent(value) || !isZero(value.b.n))) {
    throw Error('Sélectionne au moins deux termes dont l’inconnue est un facteur commun.');
  }
  const indexes = new Set(chosen.map(t => t.index));
  const coefficient = sum(...chosen.map(t => rfExpr(t.value.a)));
  return sum(...e.terms.flatMap((term, i) => i === chosen[0].index ? [product(coefficient, Y)] : indexes.has(i) ? [] : [term]));
}
function split(e: Expr, level: Level, values: readonly string[]): Expr {
  const value = alone(e);
  const roots = poles(value, level);
  if (roots.length !== 2 || value.n.length > 2) throw Error('Réduis d’abord à une fraction à deux pôles simples, de numérateur de degré au plus un.');
  if (values.length !== 2) throw Error('Renseigne les deux coefficients du gabarit.');
  const parts = roots.map((root, i) => frac(C(readQ(values[i])), poleFactor(root)));
  const result = sum(...parts);
  if (!rEq(value, alone(result))) throw Error('Les coefficients ne redonnent pas la fraction initiale. Vérifie le numérateur après mise au même dénominateur.');
  return result;
}
function identify(e: Expr, values: readonly string[]): Expr {
  if (e.kind !== 'I') throw Error('Sélectionne un bloc de transformée inverse.');
  if (isC(e.child, 0)) return C(0);
  const value = alone(e.child);
  if (e.child.kind !== 'fraction' || !isC(e.child.top, 1) || value.n.length !== 1 || !eq(value.n[0], one) || value.d.length !== 2) {
    throw Error('Prépare une fraction de la forme 1/(s−a) : scinde les sommes et sors les coefficients.');
  }
  const exponent = readQ(values[0] ?? '');
  if (!eq(exponent, neg(value.d[0]))) throw Error('Le modèle eᵃᵗ correspond à 1/(s−a). Vérifie le signe de a.');
  return exponent.n ? E(exponent) : C(1);
}

function globalOperand(action: Extract<Action, { kind: Global }>, state: State): Expr {
  return 'source' in action ? at(state.equation, action.source) : parseOperand(action.input, action.variable);
}
function global(state: State, action: Extract<Action, { kind: Global }>): Step {
  if (state.domain !== 'laplace') throw Error('Les opérations algébriques s’effectuent dans le domaine de Laplace.');
  const equation = state.equation;
  affine(equation.left);
  affine(equation.right);
  const operand = globalOperand(action, state);
  const operands = affine(operand);
  let transform: (e: Expr) => Expr;
  let exclusions = state.exclusions;
  switch (action.kind) {
    case 'add': transform = e => sum(e, operand); break;
    case 'subtract': transform = e => sum(e, negative(operand)); break;
    case 'multiply': case 'divide': {
      if (!independent(operands)) throw Error('Le facteur doit être indépendant de l’inconnue : sa non-nullité ne serait pas garantie.');
      if (isZero(operands.b.n)) throw Error('Le facteur ne peut pas être identiquement nul : l’égalité doit rester équivalente.');
      exclusions = [...exclusions, operands.b];
      transform = action.kind === 'multiply' ? e => product(operand, e) : e => frac(e, operand);
      break;
    }
  }
  const updated = { left: transform(equation.left), right: transform(equation.right) };
  if (serialize(updated).length > 12000) throw Error('L’équation est trop longue. Réduis un membre avant de poursuivre.');
  for (const side of ['left', 'right'] as const) {
    const value = affine(equation[side]);
    const expected = action.kind === 'add' || action.kind === 'subtract'
      ? { a: rAdd(value.a, action.kind === 'add' ? operands.a : rNeg(operands.a)), b: rAdd(value.b, action.kind === 'add' ? operands.b : rNeg(operands.b)) }
      : action.kind === 'multiply' ? { a: rMul(value.a, operands.b), b: rMul(value.b, operands.b) }
        : { a: rDiv(value.a, operands.b), b: rDiv(value.b, operands.b) };
    proportional(affine(updated[side]), expected);
  }
  return { action, state: { ...state, equation: updated, exclusions }, operand };
}

function move(state: State, action: Extract<Action, { kind: Local }>): Step {
  if (state.domain !== 'laplace' || action.paths.length !== 1) throw Error('Sélectionne un seul terme algébrique.');
  const equation = state.equation;
  const path = action.paths[0];
  const side = sideOf(path);
  const other = side === 'left' ? 'right' : 'left';
  const expr = at(equation, path);
  if (parentOf(path) !== side || equation[side].kind !== 'sum' || isC(expr, 0)) {
    throw Error('Une transposition porte sur un terme entier d’un membre de l’équation.');
  }
  const mirrored = global(state, { kind: 'subtract', source: path });
  const result = replace(mirrored.state.equation, side, sum(...terms(equation[side]).filter((_, i) => i !== Number(path.split('.').at(-1)))));
  proportional(affine(result[side]), affine(mirrored.state.equation[side]));
  return { action, state: { ...state, equation: result }, operand: expr, intermediate: mirrored.state.equation };
}

export function oracle(level: Level, e: Expr) {
  const basis = uniqueForOracle(timeTerms(e));
  const initialValue = basis.reduce((acc, [, coefficient]) => plus(acc, coefficient), zero);
  const residual = uniqueForOracle([
    ...basis.map(([root, coefficient]): [Q, Q] => [root, times(plus(times(q(level.a), root), q(level.b)), coefficient)]),
    [zero, neg(q(level.forcing))],
  ]);
  if (!eq(initialValue, q(level.initial))) throw Error('La solution proposée ne satisfait pas la condition initiale.');
  if (residual.length) throw Error('Après dérivation et substitution, le premier membre ne redonne pas le second membre.');
  return { basis, initialValue };
}
function uniqueForOracle(items: Array<[Q, Q]>): Array<[Q, Q]> {
  const values = new Map<string, [Q, Q]>();
  for (const [root, coefficient] of items) {
    const key = str(root);
    values.set(key, [root, plus(values.get(key)?.[1] ?? zero, coefficient)]);
  }
  return [...values.values()].filter(([, coefficient]) => coefficient.n !== 0n);
}

export function apply(level: Level, state: State, action: Action): Step {
  const { equation, domain } = state;
  if (domain === 'complete') throw Error('Cette équation est déjà résolue. Annule la vérification pour reprendre les manipulations.');
  if (action.kind === 'direct') {
    if (domain !== 'time') throw Error('La transformée directe a déjà été appliquée.');
    return { action, state: { ...state, domain: 'laplace', equation: { left: L(equation.left), right: L(equation.right) }, exclusions: [rf([zero, one])] } };
  }
  if (action.kind === 'inverse') {
    if (domain !== 'laplace' || equation.left.kind !== 'Y') throw Error('Isole d’abord l’inconnue transformée dans le membre gauche.');
    const value = alone(equation.right);
    if (!isZero(value.n) && value.n.length >= value.d.length) throw Error('La fraction est impropre. Les impulsions ne sont pas étudiées ici.');
    return { action, state: { ...state, domain: 'inverse', equation: { left: y, right: I(equation.right) } } };
  }
  if (action.kind === 'validate') {
    if (domain !== 'inverse') throw Error('Applique la transformée inverse avant de vérifier la solution.');
    oracle(level, equation.right);
    return { action, state: { ...state, domain: 'complete' } };
  }
  if (!('paths' in action)) {
    if (!('input' in action) && !('source' in action)) throw Error('Cette opération est inconnue.');
    return global(state, action);
  }
  if (action.kind === 'move') return move(state, action);
  const { path, value, selection } = localTarget(state, action.paths);
  if (selection.length && action.kind !== 'factor') throw Error('Sélectionne un bloc unique pour cette opération.');
  let next: Expr;
  switch (action.kind) {
    case 'linearity': next = linearity(value); break;
    case 'scalar': next = extract(value); break;
    case 'evaluate': next = evaluate(value); break;
    case 'substitute': {
      if (value.kind !== 'initial') throw Error('Sélectionne le bloc de la condition initiale y(0).');
      next = C(level.initial);
      break;
    }
    case 'simplify': {
      const insideInverse = path.split('.').slice(0, -1).some((_, i, parts) => at(equation, parts.slice(0, i + 1).join('.') as Path).kind === 'I');
      if (domain === 'inverse' && sideOf(path) === 'right' && !insideInverse && !contains(value, 'I')) {
        next = sum(...timeTerms(value).map(([root, coefficient]) => root.n ? product(C(coefficient), E(root)) : C(coefficient)));
      } else next = affineExpr(affine(value));
      break;
    }
    case 'expand': next = expand(value); break;
    case 'factor': next = factor(value, selection); break;
    case 'split': next = split(value, level, action.values ?? []); break;
    case 'identify': next = identify(value, action.values ?? []); break;
    case 'reorder': {
      if (value.kind !== 'sum') throw Error('Sélectionne une somme de termes à réordonner.');
      next = sum(...value.terms.slice(1), value.terms[0]);
      break;
    }
    default: throw Error('Cette opération est inconnue.');
  }
  if (same(value, next)) throw Error('Cette écriture est déjà sous cette forme.');
  if (action.kind === 'factor' || action.kind === 'split' || (domain === 'laplace' && !contains(value, 'L', 'initial'))) {
    proportional(affine(value), affine(next));
  }
  const updated = replace(equation, path, next);
  if (serialize(updated).length > 12000) throw Error('L’équation est trop longue. Réduis un membre avant de poursuivre.');
  return { action, state: { ...state, equation: updated } };
}

export function fractionForWorkshop(expression: Expr, level: Level) {
  const value = alone(expression);
  const roots = poles(value, level);
  if (roots.length !== 2 || value.n.length > 2) throw Error('Choisis une fraction propre à deux pôles simples, après réduction.');
  return { value, roots, factors: roots.map(poleFactor) };
}
