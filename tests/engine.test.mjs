import test from 'node:test';
import assert from 'node:assert/strict';
import { apply, initialState, oracle, fractionForWorkshop, inverseModel } from '../docs/app/engine.js';
import { levels, findLevel, families, generatedLevel } from '../docs/app/content.js';
import { at, children, serialize, C, E, I, T, product, sum, isC, affine, Y } from '../docs/app/expression.js';
import { equationTeX } from '../docs/app/render.js';
import { q, str, readQ, plus, neg, zero, eq } from '../docs/app/exact.js';
import { parseOperand } from '../docs/app/operand.js';
import { remember, fresh, stateOf, persist, load } from '../docs/app/save.js';

const expected = {
  FO01: [[-1, 0, '2']], FO02: [[0, 0, '2'], [-3, 0, '-2']], FO03: [[0, 0, '2'], [-2, 0, '-3']],
  FO04: [[0, 0, '2'], [-2, 0, '-1']], FO05: [[0, 1, '1'], [0, 0, '-1'], [-1, 0, '2']],
  FO06: [[-2, 0, '1'], [-3, 0, '-1']], FO07: [[-2, 0, '1'], [-2, 1, '1']],
  FO11: [], FO12: [[0, 0, '2']],
};
const fixedBasis = level => expected[level.id].map(([rate, degree, coefficient]) => ({ rate: q(rate), degree, coefficient: readQ(coefficient) }));
const byTerm = terms => terms.map(({ rate, degree, coefficient }) => `${str(rate)}:${degree}:${str(coefficient)}`).sort();
const operations = (kind, path, values) => ({ kind, paths: [path], values });
const global = (kind, input) => ({ kind, input, variable: 's' });
function nodes(e, path) {
  return [[path, e], ...children(e).flatMap((node, i) => nodes(node, path + '.' + i))];
}
function route(level, variant, target = fixedBasis(level)) {
  let state = initialState(level);
  function run(action) {
    state = apply(level, state, action).state;
    return state;
  }
  function find(check, reverse = false) {
    const { left, right } = state.equation;
    const items = [...nodes(left, 'left'), ...nodes(right, 'right')];
    return (reverse ? items.reverse() : items).find(([, node]) => check(node));
  }
  run({ kind: 'direct' });
  run(operations('linearity', 'left'));
  let block;
  while ((block = find(e => e.kind === 'L', variant === 'factor-first'))) {
    const [path, node] = block;
    run(operations(node.child.kind === 'product' ? 'scalar' : 'evaluate', path));
  }
  run(operations('substitute', find(e => e.kind === 'initial')[0]));
  if (level.a !== 1) run(operations('expand', 'left.0'));
  if (variant === 'scale-first') {
    run(global('multiply', 's'));
    run(operations('expand', 'left'));
    run(operations('simplify', 'right'));
  }
  if (variant === 'factor-first') run(operations('factor', 'left'));
  if (variant === 'normal' && level.id === 'FO04') {
    run(global('add', '1'));
    run(operations('simplify', 'left'));
  } else {
    const constant = state.equation.left.terms?.findIndex(term => !affine(term).a.n.some(c => c.n)) ?? -1;
    if (constant >= 0) run(operations('move', 'left.' + constant));
  }
  if (variant !== 'factor-first' && (state.equation.left.kind === 'sum')) run(operations('factor', 'left'));
  const coefficient = state.equation.left.terms[0];
  assert.notEqual(coefficient.kind, 'Y');
  run({ kind: 'divide', source: 'left.0' });
  run(operations('simplify', 'left'));
  try { run(operations('simplify', 'right')); } catch (e) { assert.match(e.message, /déjà/); }
  let needsSplit = false;
  const right = state.equation.right;
  if (!isC(right, 0)) {
    assert.equal(right.kind, 'fraction');
    needsSplit = right.top.kind !== 'q';
    try { inverseModel({ ...right, top: C(1) }); } catch { needsSplit = true; }
  }
  if (variant === 'inverse-first') run({ kind: 'inverse' });
  if (needsSplit) {
    const path = variant === 'inverse-first' ? 'right.0' : 'right';
    const workshop = fractionForWorkshop(at(state.equation, path), level);
    const values = workshop.slots.map(({ denominator, order }) => {
      const term = target.find(term => eq(neg(denominator[0]), term.rate) && order === term.degree + 1);
      return str(term?.coefficient ?? zero);
    });
    const wrong = values.map(value => str(plus(readQ(value), q(1))));
    assert.throws(() => apply(level, state, operations('split', path, wrong)), /ne redonnent pas/);
    run(operations('split', path, values));
  }
  if (variant !== 'inverse-first') run({ kind: 'inverse' });
  while ((block = find(e => e.kind === 'I'))) {
    const [path, { child }] = block;
    if (child.kind === 'sum') run(operations('linearity', path));
    else if (child.kind === 'fraction' && !isC(child.top, 1)) run(operations('scalar', path));
    else {
      if (isC(child, 0)) run(operations('identify', path));
      else {
        const { root, order } = inverseModel(child);
        if (order > 1) assert.throws(() => apply(level, state, operations('identify', path, [str(root), '0'])), /degré/);
        run(operations('identify', path, [str(root), String(order - 1)]));
      }
    }
  }
  run({ kind: 'validate' });
  return state;
}

for (const level of levels.filter(level => level.id in expected)) {
  test(level.id + ' · résolution complète et oracle indépendant', () => {
    const state = route(level, 'normal');
    assert.equal(state.domain, 'complete');
    assert.deepEqual(byTerm(oracle(level, state.equation.right).basis), byTerm(fixedBasis(level)));
  });
}
const reference = levels.find(level => level.id === 'FO04');
for (const variant of ['factor-first', 'scale-first']) {
  test('FO04 · ' + variant, () => {
    assert.equal(serialize(route(reference, variant).equation), serialize(route(reference, 'normal').equation));
  });
}
test('Notation sans effet sur le calcul, conventions causale et unilatérale', () => {
  const direct = apply(reference, initialState(reference), { kind: 'direct' }).state;
  const state = route(reference, 'normal');
  for (const variable of ['s','p']) {
    for (const causal of [true,false]) {
      const notion = { variable, causal };
      const latex = equationTeX(direct.equation, notion, direct.domain);
      assert.equal(latex.includes('U'), causal);
      assert.doesNotMatch(latex, /\\right\)\([sp]\)/);
      const final = equationTeX(state.equation, notion, state.domain);
      assert.equal(final.includes('y_c'), causal);
      assert.equal(final.includes('U'), causal);
      assert.deepEqual(parseOperand(variable + '+2', variable), parseOperand('s+2', 's'));
    }
  }
});
test('Refus sans mutation, calcul exact et signes négatifs', () => {
  const state = apply(reference, initialState(reference), { kind: 'direct' }).state;
  const separated = apply(reference, state, operations('linearity', 'left')).state;
  const before = serialize(separated);
  assert.throws(() => apply(reference, separated, operations('linearity', 'left.1')), /produit/);
  assert.equal(serialize(separated), before);
  const a = apply(reference, separated, operations('evaluate', 'right')).state;
  assert.equal(serialize(a.equation.left), serialize(separated.equation.left));
  assert.equal(at(a.equation, 'right').kind, 'fraction');
  assert.throws(() => parseOperand('s+window', 's'), /Utilise/);
  const level = { id: 'zero', a: 2, b: 4, forcing: 0, initial: 0 };
  assert.deepEqual(oracle(level, C(0)).basis, []);
  assert.throws(() => oracle(reference, sum(C(2), product(C(-1), E(q(-3))))), /premier membre/);
});
test('Facteurs globaux non nuls, condition initiale nulle et exactitude rationnelle', () => {
  const state = { domain: 'laplace', equation: { left: parseOperand('sY+2Y', 's'), right: parseOperand('4/s+1', 's') }, exclusions: [] };
  for (const operand of ['0', 's-s', 'Y', '1/0']) {
    assert.throws(() => apply(reference, state, global('divide', operand)), /nul|inconnue/);
    assert.throws(() => apply(reference, state, global('multiply', operand)), /nul|inconnue/);
  }
  const action = global('multiply', '(2s+1)/(s-2)');
  const next = apply(reference, state, action).state;
  assert.equal(next.exclusions.length, 1);
  const restricted = apply(reference, next, global('divide', '(2s+1)/(s-2)')).state;
  assert.equal(restricted.exclusions.length, 2);
  assert.deepEqual(apply(reference, restricted, operations('simplify', 'right')).state.equation.right,
    parseOperand('(s+4)/s', 's'));
});
test('Reprise d’une bifurcation, annulation et rétablissement', () => {
  const storage = new Map();
  globalThis.localStorage = { getItem: key => storage.get(key), setItem: (key, value) => storage.set(key, value) };
  const session = fresh();
  remember(reference, session, { kind: 'direct' });
  remember(reference, session, operations('evaluate', 'right'));
  const finished = stateOf(reference, session);
  session.cursor--;
  persist({ notation: { variable: 'p', causal: false }, current: reference.id, sound: false, sessions: { FO04: session }, completed: [] });
  const result = load();
  const recovered = result.data.sessions.FO04;
  assert.equal(recovered.cursor, 1);
  recovered.cursor++;
  assert.equal(serialize(stateOf(reference, recovered)), serialize(finished));
  recovered.cursor--;
  remember(reference, recovered, operations('linearity', 'left'));
  assert.equal(recovered.actions.length, 2);
  assert.equal(recovered.actions[1].kind, 'linearity');
  assert.equal(result.data.notation.variable, 'p');
});

test('FO05 · décomposer directement à l’intérieur de la transformée inverse', () => {
  const level = findLevel('FO05');
  assert.deepEqual(byTerm(oracle(level, route(level, 'inverse-first').equation.right).basis), byTerm(fixedBasis(level)));
});
test('Mise au même dénominateur, factorisation et simplification', () => {
  const level = findLevel('FO12');
  let state = { domain: 'laplace', equation: { left: Y, right: parseOperand('2+4/s', 's') }, exclusions: [] };
  state = apply(level, state, operations('common', 'right')).state;
  assert.equal(state.equation.right.top.kind, 'sum');
  state = { ...state, equation: { left: Y, right: parseOperand('(2*(s+2))/(s^2+2s)', 's') } };
  state = apply(level, state, operations('factor-poles', 'right')).state;
  assert.equal(state.equation.right.bottom.kind, 'product');
  state = apply(level, state, operations('cancel-factor', 'right')).state;
  assert.deepEqual(state.equation.right, parseOperand('2/s', 's'));
  assert.throws(() => apply(level, state, operations('cancel-factor', 'right')), /Aucun facteur/);
});
test('Factorisation de l’inconnue avant substitution et échange des deux membres', () => {
  let state = initialState(reference);
  for (const action of [{kind:'direct'}, operations('linearity','left'), operations('evaluate','left.0'), operations('scalar','left.2'), operations('evaluate','left.2.1')]) {
    state = apply(reference, state, action).state;
  }
  state = apply(reference, state, { kind: 'factor', paths: ['left.0', 'left.2'] }).state;
  assert.equal(at(state.equation, 'left.1.1').kind, 'initial');
  const next = apply(reference, state, { kind: 'swap' }).state;
  assert.deepEqual(next.equation.left, state.equation.right);
  assert.deepEqual(next.equation.right, state.equation.left);
});
function analyticBasis(level) {
  const { a, b, forcing, initial } = level;
  const r = q(-b, a);
  const term = (rate, degree, coefficient) => ({ rate, degree, coefficient });
  let basis;
  if (typeof forcing === 'number') {
    const particular = q(forcing, b);
    basis = [term(zero, 0, particular), term(r, 0, plus(q(initial), neg(particular)))];
  } else if (forcing.kind === 'ramp') {
    const slope = q(forcing.scale, b);
    const intercept = q(-a * forcing.scale, b * b);
    basis = [term(zero, 1, slope), term(zero, 0, intercept), term(r, 0, plus(q(initial), neg(intercept)))];
  } else {
    const exponent = q(forcing.rate);
    if (eq(exponent, r)) basis = [term(r, 0, q(initial)), term(r, 1, q(forcing.scale, a))];
    else {
      const amplitude = q(forcing.scale, a * forcing.rate + b);
      basis = [term(exponent, 0, amplitude), term(r, 0, plus(q(initial), neg(amplitude)))];
    }
  }
  return basis.filter(x => x.coefficient.n);
}
test('100 exercices générés reproductibles et réellement résolubles, avec coefficients rationnels', () => {
  for (const family of Object.keys(families)) {
    for (let i = 0; i < 20; i++) {
      const level = generatedLevel(family, Math.imul(i, 2654435761) >>> 0);
      assert.deepEqual(findLevel(level.id), level);
      const basis = analyticBasis(level);
      const state = route(level, 'normal', basis);
      assert.deepEqual(byTerm(oracle(level, state.equation.right).basis), byTerm(basis), level.id);
    }
  }
});
test('Rejet d’un signe de résonance erroné et vérification de la dérivée du produit', () => {
  const level = findLevel('FO07');
  assert.throws(() => oracle(level, sum(E(q(-2)), product(C(-1), T, E(q(-2))))), /premier membre/);
  const valid = sum(E(q(-2)), product(T, E(q(-2))));
  assert.deepEqual(byTerm(oracle(level, valid).derivative), ['-2:0:-1', '-2:1:-2']);
  const state = { domain: 'inverse', equation: { left: { kind: 'y' }, right: I(parseOperand('1/(s+2)^2', 's')) }, exclusions: [] };
  assert.throws(() => apply(level, state, operations('identify', 'right', ['2','1'])), /signe/);
  assert.throws(() => apply(level, state, operations('identify', 'right', ['-2','1/2'])), /degré/);
});

test('Laboratoire · série reproductible, paramètres respectés et exercices distincts', async () => {
  const { labDefaults, labID, readLabID, resolveLab } = await import('../docs/app/lab.js');
  const settings = { ...labDefaults, family: 'H', initial: 'Z', leading: 'U', poles: 'S', mode: 'expert', hints: false, count: 10 };
  for (const seed of [0, 123, 0xffffffff]) {
    const coefficients = [];
    for (let index = 0; index < 10; index++) {
      const spec = { settings, seed, index };
      const id = labID(spec);
      assert.deepEqual(readLabID(id), spec);
      const level = findLevel(id);
      assert.deepEqual(level, resolveLab(spec));
      assert.equal(level.a, 1);
      assert.equal(level.initial, 0);
      assert.equal(level.forcing, 0);
      coefficients.push(level.b);
    }
    assert.equal(new Set(coefficients).size, coefficients.length);
  }
  assert.equal(readLabID(labID({ settings: { ...settings, family: 'R' }, seed: 1, index: 0 })), undefined);
  assert.equal(readLabID(labID({ settings, seed: 1, index: 10 })), undefined);
});

test('Laboratoire · différents filtres produisent des équations complètes réellement résolubles', async () => {
  const { labDefaults, resolveLab } = await import('../docs/app/lab.js');
  for (const poles of ['S', 'R']) {
    for (const initial of ['Z', 'N']) {
      const settings = { ...labDefaults, poles, initial, leading: 'N', count: 5 };
      for (let index = 0; index < 5; index++) {
        const level = resolveLab({ settings, seed: 8165, index });
        assert.ok(level.a > 1);
        assert.equal(level.initial === 0, initial === 'Z');
        const basis = analyticBasis(level);
        assert.deepEqual(byTerm(oracle(level, route(level, 'normal', basis).equation.right).basis), byTerm(basis));
      }
    }
  }
});

test('Mode expert · valide les écritures équivalentes et interdit les erreurs de signe', async () => {
  const { firstDerivative, writtenSplit } = await import('../docs/app/construction.js');
  assert.doesNotThrow(() => firstDerivative('-y(0)+pY', 'p'));
  assert.doesNotThrow(() => firstDerivative('2*(sY-y0)/2', 's'));
  assert.throws(() => firstDerivative('sY+y0', 's'), /signe/);
  assert.throws(() => firstDerivative('sY-y0+y0*y0-y0', 's'), /linéaire/);
  const fraction = parseOperand('1/(s*(s+2))', 's');
  assert.doesNotThrow(() => writtenSplit(fraction, '-(1/2)/(s+2)+(1/2)/s', 's'));
  assert.throws(() => writtenSplit(fraction, '(1/2)/(s+2)+(1/2)/s', 's'), /ne redonnent pas/);
  assert.throws(() => writtenSplit(fraction, '1/(s*(s+2))', 's'), /plusieurs pôles/);
});

test('Académie et maîtrise · vérification des réponses, erreurs et reprise', async () => {
  const { challengeFor } = await import('../docs/app/academy.js');
  const { record, loadMastery, masteryStatus } = await import('../docs/app/mastery.js');
  const notation = { variable: 'p', causal: false };
  assert.match(challengeFor('direct', notation, 0).check(['1/(p+2)']), /Exact/);
  assert.match(challengeFor('fractions', notation, 1).check(['1/3', '-1/3']), /Exact/);
  assert.throws(() => challengeFor('inverse', notation, 1).check(['3', '1']), /signe/);
  const data = {};
  record(data, 'inverse', 'erreur de signe', false);
  record(data, 'inverse', null, true);
  for (let i = 0; i < 3; i++) record(data, 'inverse', null, false);
  assert.deepEqual(loadMastery(JSON.parse(JSON.stringify(data))), data);
  assert.equal(masteryStatus(data.inverse), 'Autonomie régulière');
});

test('Glisser un facteur applique une division explicite aux deux membres', () => {
  const level = findLevel('FO04');
  const state = { domain: 'laplace', equation: { left: parseOperand('(s+2)Y', 's'), right: C(3) }, exclusions: [] };
  const moved = apply(level, state, operations('transfer-factor', 'left.0'));
  assert.deepEqual(moved.state.equation.left, Y);
  assert.deepEqual(moved.state.equation.right, parseOperand('3/(s+2)', 's'));
  assert.equal(moved.intermediate.left.kind, 'fraction');
  assert.equal(moved.state.exclusions.length, 1);
  assert.throws(() => apply(level, state, operations('transfer-factor', 'left.1')), /indépendante/);
  const pending = { ...state, equation: { ...state.equation, left: product(C(-2), { kind: 'L', child: { kind: 'y' } }) } };
  const carried = apply(level, pending, operations('transfer-factor', 'left.0'));
  assert.equal(carried.state.equation.left.kind, 'L');
  assert.deepEqual(carried.state.equation.right, parseOperand('3/-2', 's'));
});

test('Atelier a et b · mise au même dénominateur, développement, identification, substitution', async () => {
  const { startDecomposition, rewriteDecomposition, powersReady } = await import('../docs/app/decomposition.js');
  const { transformForMethod, factorAction, verifySystem } = await import('../docs/app/equation-breaker/engine.js');
  const level = { id: '', a: 1, b: 2, forcing: { kind: 'exp', scale: 1, rate: -1 }, initial: 0 };
  let atWork = startDecomposition(parseOperand('(2s+3)/((s+1)*(s+2))', 's'), level);
  assert.throws(() => powersReady(atWork), /même dénominateur/);
  atWork = rewriteDecomposition(atWork, 'join', ['right.0', 'right.1']);
  assert.throws(() => powersReady(atWork), /Développe/);
  atWork = rewriteDecomposition(atWork, 'expand', ['right.0.0']);
  atWork = rewriteDecomposition(atWork, 'expand', ['right.0.2']);
  assert.throws(() => powersReady(atWork), /factorise/);
  atWork = rewriteDecomposition(atWork, 'factor', ['right.0.0', 'right.0.2']);
  assert.match(equationTeX(atWork.equation, { variable: 's', causal: false }, 'laplace'), /a\+b/);
  const initial = powersReady(atWork);
  assert.deepEqual(initial.map(row => [...row.coefficients, row.right].map(str)), [['1','1','2'], ['2','1','3']]);
  let rows = initial;
  const applyAction = a => rows = transformForMethod(rows, a, 'substitution');
  applyAction({ kind: 'written-move', row: 0, side: 'left', term: 1, merge: true });
  applyAction({ kind: 'substitute', row: 0, variable: 0, numeric: true });
  applyAction({ kind: 'expand', row: 1, side: 'left', term: 0 });
  applyAction({ kind: 'merge', row: 1, side: 'left', terms: [1, 2] });
  applyAction({ kind: 'written-move', row: 1, side: 'left', term: 0, merge: true });
  applyAction(factorAction(1, rows[1], 'left', 1, 'coefficient', 0));
  applyAction({ kind: 'substitute', row: 1, variable: 1, numeric: true });
  assert.deepEqual(verifySystem(rows, initial).values.map(str), ['1','1']);
});

test('Parcours 2y′ + 3y = 5 · tirer un terme, extraire, développer 2(sY−7), transposer', () => {
  const level = { id: '', a: 2, b: 3, forcing: 5, initial: 7 };
  let state = initialState(level);
  const run = action => state = apply(level, state, action).state;
  run({ kind: 'direct' });
  run(operations('split-term', 'left.0.0'));
  assert.equal(at(state.equation, 'left.0').kind, 'L');
  assert.equal(at(state.equation, 'left.1').kind, 'L');
  run(operations('scalar', 'left.0'));
  const early = apply(level, state, operations('transfer-factor', 'left.0.0'));
  assert.equal(at(early.state.equation, 'left.0').kind, 'L');
  assert.equal(at(early.state.equation, 'left.1').kind, 'fraction');
  run(operations('scalar', 'left.1'));
  run(operations('evaluate', 'right'));
  run(operations('evaluate', 'left.0.1'));
  run(operations('evaluate', 'left.1.1'));
  const initialPath = nodes(state.equation.left, 'left').find(([, e]) => e.kind === 'initial')[0];
  run(operations('substitute', initialPath));
  run(operations('expand-clean', 'left.0'));
  assert.deepEqual(at(state.equation, 'left.1'), C(-14));
  run(operations('move', 'left.1'));
  run({ kind: 'factor', paths: ['left.0', 'left.1'] });
  run(operations('transfer-factor', 'left.0'));
  assert.deepEqual(state.equation.left, Y);
  assert.deepEqual(state.equation.right, parseOperand('(5/s+14)/(2s+3)', 's'));
});

const newScenarios = {
  SO01: ['2', '-1'],
  SO02: ['-2', '1'],
  SO03: ['0', '1', '-1'],
  SO04: ['-1', '1', '1/2'],
  SO05: ['3', '-6', '3'],
  SO06: ['3', '-1'],
  SO07: ['0', '1'],
  SO10: ['-1', '2', '-1/2'],
  SO11: [],
  FO08: ['1/2', '-1/2', '1/2'],
};

function transformToCoefficient(level, written = false) {
  const session = fresh();
  const run = action => remember(level, session, action).state;
  const state = () => stateOf(level, session);
  const find = check => ['left', 'right'].flatMap(side => nodes(state().equation[side], side)).find(([, e]) => check(e));
  run({ kind: 'direct' });
  if (state().equation.left.child.kind === 'sum') run(operations('linearity', 'left'));
  let block;
  while ((block = find(e => e.kind === 'L'))) {
    const [path, { child }] = block;
    if (written && ['derivative', 'derivative2'].includes(child.kind)) {
      const formula = child.kind === 'derivative2' ? "p²Y-py(0)-y′(0)" : 'pY-y0';
      run({ ...operations('derive', path, [formula]), variable: 'p' });
    } else run(operations(child.kind === 'sum' ? 'linearity' : child.kind === 'product' ? 'scalar' : 'evaluate', path));
  }
  while ((block = find(e => e.kind === 'initial' || e.kind === 'initialSlope'))) run(operations('substitute', block[0]));
  const leading = level.second
    ? [level.a, level.second.damping, level.b].flatMap((value, i) => value ? [String(value) + (i === 0 ? 's^2' : i === 1 ? 's' : '')] : []).join('+')
    : `${level.a}s+${level.b}`;
  if (state().equation.left.kind === 'sum') {
    const constant = state().equation.left.terms.findIndex(term => !affine(term).a.n.some(c => c.n));
    if (constant !== -1) run(operations('move', 'left.' + constant));
  }
  const b = affine(state().equation.left).b;
  if (b.n.some(c => c.n)) run(global('subtract', b.n.map((v, i) => `(${str(v)})${i ? 's^' + i : ''}`).join('+')));
  try { run(operations('simplify', 'left')); } catch (e) { assert.match(e.message, /déjà/); }
  if (state().equation.left.kind === 'product' && state().equation.left.terms.some(e => e.kind === 'Y')) {
    run(operations('transfer-factor', 'left.0'));
  } else {
    run(global('divide', leading));
    run(operations('simplify', 'left'));
  }
  try { run(operations('simplify', 'right')); } catch (e) { assert.match(e.message, /déjà/); }
  return { run, state, find, session };
}

for (const [id, expected] of Object.entries(newScenarios)) {
  test(id + ' · scénario complet jusqu’à la vérification exacte', async () => {
    const { trigInverse } = await import('../docs/app/fractions.js');
    const level = findLevel(id);
    const { run, state, find, session } = transformToCoefficient(level, id === 'SO06');
    assert.equal(state().equation.left.kind, 'Y');
    if (['SO01', 'SO05', 'SO06', 'FO08'].includes(id)) run(operations('split', 'right', expected));
    if (['SO04', 'SO10'].includes(id)) {
      run(operations('complete-square', 'right'));
      assert.match(equationTeX(state().equation, { variable: 'p', causal: false }, 'laplace'), /p\+1/);
    }
    run({ kind: 'inverse' });
    let count = 0;
    let block;
    while ((block = find(e => e.kind === 'I'))) {
      assert.ok(++count <= 12, 'La résolution doit progresser après chaque inversion.');
      const [path, { child }] = block;
      if (child.kind === 'sum') { run(operations('linearity', path)); continue; }
      if (isC(child, 0)) { run(operations('identify', path)); continue; }
      let model;
      try { model = trigInverse(child); } catch { /* Pôle réel. */ }
      if (model) {
        if (model.cosine.n && model.sine.n) { run(operations('center-numerator', path + '.0')); continue; }
        const wave = model.cosine.n ? 'cos' : 'sin';
        const scale = id === 'FO08' ? '1/2' : expected[wave === 'cos' ? 1 : 2].replace('-', '');
        const values = [wave, id === 'FO08' ? '0' : expected[0], id === 'FO08' ? '1' : '2', scale];
        assert.throws(() => apply(level, state(), operations('identify', path, [...values.slice(0, 3), '99'])), /amplitude/);
        run(operations('identify', path, values));
      } else if (!isC(child.top, 1)) run(operations('scalar', path));
      else {
        const { root, order } = inverseModel(child);
        run(operations('identify', path, [str(root), String(order - 1)]));
      }
    }
    run({ kind: 'validate' });
    assert.equal(state().domain, 'complete');
    if (id === 'SO11') assert.ok(isC(state().equation.right, 0));
    if (id === 'SO07') assert.equal(state().equation.right.kind, 't');
    if (id === 'SO10') {
      globalThis.localStorage = { getItem: () => saved, setItem: (_, value) => saved = value };
      let saved;
      try {
        persist({ mode: 'autonomous', notation: { variable: 's', causal: true }, mastery: {}, sound: false,
          current: id, completed: [id], sessions: { [id]: session } });
        const reloaded = load();
        assert.equal(reloaded.recovered, false);
        assert.equal(stateOf(level, reloaded.data.sessions[id]).domain, 'complete');
      } finally { delete globalThis.localStorage; }
    }
  });
}

test('Second ordre · vérifie la vitesse en zéro indépendamment de l’équation', async () => {
  const { trig } = await import('../docs/app/expression.js');
  const { firstDerivative } = await import('../docs/app/construction.js');
  assert.throws(() => oracle(findLevel('SO03'), trig('cos', q(2))), /y′\(0\)/);
  assert.throws(() => firstDerivative('s²Y-sy0+v0', 's', true), /vitesse initiale/);
  assert.throws(() => firstDerivative('s²Y-y0-v0', 's', true), /coefficient/);
});

test('FO08 · identification tactile des coefficients avec un dénominateur quadratique', async () => {
  const { startDecomposition, rewriteDecomposition, powersReady } = await import('../docs/app/decomposition.js');
  const level = findLevel('FO08');
  const { state } = transformToCoefficient(level);
  let d = startDecomposition(state().equation.right, level);
  const rule = (name, ...paths) => d = rewriteDecomposition(d, name, paths);
  rule('join', 'right.0', 'right.1');
  rule('expand', 'right.0.0');
  rule('expand', 'right.0.2');
  rule('expand', 'right.0.2');
  rule('expand', 'right.0.4');
  const coefficientsOf = e => e.kind === 'product' ? e.terms : [e];
  const degree = e => coefficientsOf(e).reduce((n, item) => n + (item.kind === 's' ? 1 : item.kind === 'power' ? item.degree : 0), 0);
  for (const power of [2, 1]) {
    const paths = d.equation.right.top.terms.flatMap((e, index) => degree(e) === power ? ['right.0.' + index] : []);
    if (paths.length > 1) rule('factor', ...paths);
  }
  const rows = powersReady(d);
  assert.deepEqual(rows.map(row => row.coefficients.map(str)), [['1','1','0'], ['0','1','1'], ['1','0','1']]);
  assert.deepEqual(rows.map(row => str(row.right)), ['0','0','1']);
});

test('Extraction d’un facteur dans ℒ(2t) et au numérateur de ℒ⁻¹(2/s)', async () => {
  const { L, S, frac } = await import('../docs/app/expression.js');
  const level = findLevel('FO02');
  const direct = apply(level, { domain: 'laplace', equation: { left: L(product(C(2), T)), right: C(0) }, exclusions: [] },
    operations('scalar', 'left')).state;
  assert.equal(serialize(direct.equation.left), serialize(product(C(2), L(T))));
  const inverse = apply(level, { domain: 'inverse', equation: { left: Y, right: I(frac(C(2), S)) }, exclusions: [] },
    operations('scalar', 'right')).state;
  assert.equal(serialize(inverse.equation.right), serialize(product(C(2), I(frac(C(1), S)))));
});

test('Le signe moins précède la fraction et son numérateur reste manipulable', async () => {
  const { playMath } = await import('../docs/app/render.js');
  const { frac, S, poleFactor } = await import('../docs/app/expression.js');
  const notation = { variable: 's', causal: false };
  const term = frac(C(-3), poleFactor(q(-2)));
  const block = playMath(term, notation, 'right.1');
  assert.match(block, /<mo>−<\/mo><mfrac><mrow><mrow data-grip="right\.1\.0"[^>]*><mn>3<\/mn>/);
  assert.equal((block.match(/<mo>−<\/mo>/g) ?? []).length, 1);
  const sumBlock = playMath(sum(frac(C(2), S), term), notation, 'right');
  assert.equal((sumBlock.match(/<mo>−<\/mo>/g) ?? []).length, 1);
  assert.doesNotMatch(playMath(frac(C(2), S), notation, 'right.0'), /<mo>−<\/mo>/);
});

test('Campagne · chaque exercice apparaît une fois et chaque parcours se termine par un défi', async () => {
  const { worlds, isBoss, campaignLevels } = await import('../docs/app/content.js');
  assert.equal(worlds.length, 6);
  assert.equal(campaignLevels.length, new Set(campaignLevels.map(level => level.id)).size);
  assert.equal(campaignLevels.length, levels.length);
  assert.ok(worlds.every(world => world.exercises.every((level, i) => isBoss(level) === (i === world.exercises.length - 1))));
});

for (const [id, values] of Object.entries({
  BFO: ['5/2', '-7/2'], BFA: ['-3/2', '1/2', '1/2'],
  BSO: ['1', '-1', '-3'], BOS: ['1', '-1', '-3'],
  AP01: ['-1/2', '1', '1/2'], AP02: ['1', '0', '-1'], AP03: null,
})) {
  test(id + ' · défi de synthèse entièrement résoluble', async () => {
    const { trigInverse } = await import('../docs/app/fractions.js');
    const { run, state, find } = transformToCoefficient(findLevel(id));
    if (values) run(operations('split', 'right', values));
    else run(operations('complete-square', 'right'));
    run({ kind: 'inverse' });
    for (let steps = 0; steps < 20; steps++) {
      const match = find(e => e.kind === 'I');
      if (!match) {
        run({ kind: 'validate' });
        assert.equal(state().domain, 'complete');
        return;
      }
      const [path, { child }] = match;
      if (child.kind === 'sum') { run(operations('linearity', path)); continue; }
      let model;
      try { model = trigInverse(child); } catch { /* Pôle réel. */ }
      if (model) {
        if (model.cosine.n && model.sine.n) { run(operations('center-numerator', path + '.0')); continue; }
        const wave = model.cosine.n ? 'cos' : 'sin';
        run(operations('identify', path, [wave, str(model.rate), str(model.frequency), str(model.cosine.n ? model.cosine : model.sine)]));
      } else if (!isC(child.top, 1)) run(operations('scalar', path));
      else {
        const { root, order } = inverseModel(child);
        run(operations('identify', path, [str(root), String(order - 1)]));
      }
    }
    assert.fail('L’inversion doit se terminer.');
  });
}

test('Étoiles · meilleure note conservée et anciennes réussites reprises', async () => {
  const { awardStars } = await import('../docs/app/save.js');
  let saved = JSON.stringify({ version: 1, completed: ['FO01'] });
  globalThis.localStorage = { getItem: () => saved, setItem: (_, value) => saved = value };
  try {
    const { data } = load();
    assert.equal(data.stars.FO01, 1);
    awardStars(data, 'FO01', fresh(), 'guided');
    assert.equal(data.stars.FO01, 2);
    awardStars(data, 'FO01', fresh(), 'expert');
    awardStars(data, 'FO01', { ...fresh(), hints: 4 }, 'autonomous');
    assert.equal(data.stars.FO01, 3);
    persist(data);
    assert.equal(load().data.stars.FO01, 3);
  } finally { delete globalThis.localStorage; }
});

test('Tirer un signe scinde exactement à cet endroit, en direct et en inverse', async () => {
  const { L, I, frac, S, negative } = await import('../docs/app/expression.js');
  const { playMath } = await import('../docs/app/render.js');
  const level = findLevel('FO02');
  const f = C(2), g = negative(T), h = E(q(-1));
  const sumBlock = L(sum(f, g, h));
  const direct = { domain: 'laplace', equation: { left: sumBlock, right: C(0) }, exclusions: [] };
  assert.match(playMath(sumBlock, { variable: 's', causal: true }, 'left'), /data-sum-grip="left\.0\.1"[^>]*>−/);
  const split = path => apply(level, direct, operations('split-at', path)).state.equation.left;
  assert.equal(serialize(split('left.0.1')), serialize(sum(L(f), negative(L(sum(T, negative(h)))))));
  assert.equal(serialize(split('left.0.2')), serialize(sum(L(sum(f, g)), L(h))));
  assert.throws(() => split('left.0.0'), /signe/);
  const inverse = { domain: 'inverse', equation: { left: C(0), right: I(sum(frac(C(1), S), frac(C(2), S))) }, exclusions: [] };
  const result = apply(level, inverse, operations('split-at', 'right.0.1')).state.equation.right;
  assert.equal(serialize(result), serialize(sum(I(frac(C(1), S)), I(frac(C(2), S)))));
});

const delayedRoutes = ['FO09', 'FO10', 'SO09', 'BDL', 'BAP'].map(id => ({ id, distribute: false }));
delayedRoutes.push({ id: 'BAP', distribute: true });
for (const { id, distribute } of delayedRoutes) {
  const title = distribute ? 'BAP · distribue le facteur de retard avant d’inverser et valide les raccordements'
    : id + ' · la chaîne complète traite le retard et valide les raccordements';
  test(title, async () => {
    const { trigInverse } = await import('../docs/app/fractions.js');
    const { delay } = await import('../docs/app/expression.js');
    const level = findLevel(id);
    const { run, state, find } = transformToCoefficient(level);
    run({ kind: 'inverse' });
    if (distribute) {
      run(operations('linearity', 'right'));
      const [path] = find(e => e.kind === 'I' && e.child.kind === 'delayS');
      run(operations('split', path + '.0.0', ['1', '-1', '-2']));
      const delayed = at(state().equation, path + '.0');
      const expected = sum(...delayed.child.terms.map(term => delay('delayS', q(2), term)));
      run(operations('expand-clean', path + '.0'));
      assert.equal(serialize(at(state().equation, path + '.0')), serialize(expected));
      run(operations('linearity', path));
    }
    let count = 0;
    for (let steps = 0; steps < 40; steps++) {
      const match = find(e => e.kind === 'I');
      if (!match) {
        run({ kind: 'validate' });
        assert.equal(count, id === 'BDL' || distribute ? 2 : 1);
        assert.equal(state().domain, 'complete');
        assert.match(equationTeX(state().equation, { variable: 'p', causal: false }, 'complete'), /U\\left\(t-/);
        return;
      }
      const [path, { child }] = match;
      if (child.kind === 'sum') { run(operations('linearity', path)); continue; }
      if (child.kind === 'delayS') {
        count++;
        run(operations('translate', path));
        if (distribute) continue;
        const values = id === 'SO09' ? ['1/2', '-1/2', '-1'] : id === 'BAP' ? ['1', '-1', '-2'] : ['3/2', '-3/2'];
        run(operations('split', path + '.0.0', values));
        continue;
      }
      let model;
      try { model = trigInverse(child); } catch { /* Pôle réel. */ }
      if (model) {
        if (model.cosine.n && model.sine.n) { run(operations('center-numerator', path + '.0')); continue; }
        const wave = model.cosine.n ? 'cos' : 'sin';
        run(operations('identify', path, [wave, str(model.rate), str(model.frequency), str(model.cosine.n ? model.cosine : model.sine)]));
      } else if (!isC(child.top, 1)) run(operations('scalar', path));
      else {
        const { root, order } = inverseModel(child);
        run(operations('identify', path, [str(root), String(order - 1)]));
      }
    }
    assert.fail('L’inversion doit se terminer.');
  });
}

test('SO08 · reconnaît le carré du quadratique puis vérifie la résonance', async () => {
  const { trig } = await import('../docs/app/expression.js');
  const level = findLevel('SO08');
  const { run, state } = transformToCoefficient(level);
  const expanded = state().equation.right;
  const spectral = parseOperand('s/(s^2+4)^2', 's');
  assert.deepEqual(affine(expanded), affine(spectral));
  run(operations('complete-square', 'right'));
  assert.equal(serialize(state().equation.right), serialize(spectral));
  run({ kind: 'inverse' });
  assert.throws(() => run(operations('identify', 'right', ['cos', '0', '2', '1/4', '1'])), /sinus/);
  assert.throws(() => run(operations('identify', 'right', ['sin', '0', '2', '1/2', '1'])), /deux fois/);
  assert.throws(() => run(operations('identify', 'right', ['sin', '0', '2', '1/4', '0'])), /degré/);
  run(operations('identify', 'right', ['sin', '0', '2', '1/4', '1']));
  const expected = product(C(q(1, 4)), T, trig('sin', q(2)));
  assert.equal(serialize(state().equation.right), serialize(expected));
  run({ kind: 'validate' });
  assert.equal(state().domain, 'complete');
  assert.throws(() => oracle(level, product(C(q(1, 2)), T, trig('sin', q(2)))), /second membre/);
});

test('Sinus multiplié par t · reconnaît le carré développé avec amortissement et rejette un faux carré', async () => {
  const { trigInverse } = await import('../docs/app/fractions.js');
  const { laplaceOf } = await import('../docs/app/training-workshop.js');
  const { spectrumEqual } = await import('../docs/app/spectrum.js');
  const equivalent = parseOperand('-6(s+1)/(s^4+4s^3+24s^2+40s+100)', 's');
  const time = parseOperand('-t*exp(-t)*sin(3t)', 't');
  const model = trigInverse(equivalent);
  assert.deepEqual([model.degree, str(model.rate), str(model.frequency), str(model.sine)], [1, '-1', '3', '-1']);
  assert.ok(spectrumEqual(laplaceOf(time), equivalent));
  assert.throws(() => trigInverse(parseOperand('s/(s^4+8s^2+15)', 's')), /trigonométrique/);
  assert.throws(() => trigInverse(parseOperand('1/(s^2+4)^2', 's')), /proportionnel/);
});

test('Une discontinuité de y ou, au second ordre, de y′ invalide le raccordement', async () => {
  const { delay, trig } = await import('../docs/app/expression.js');
  const first = findLevel('FO09');
  assert.throws(() => oracle(first, delay('delayT', q(1), C(1))), /continue/);
  const second = findLevel('SO09');
  const ramp = delay('delayT', q(3), product(E(q(-1)), trig('sin', q(1))));
  assert.throws(() => oracle(second, ramp), /raccorder/);
});

test('Transformées directes et inverses · chaque exercice accepte une réponse exacte', async () => {
  const { verifyTransform, trainingCount } = await import('../docs/app/training.js');
  const notation = { variable: 's', causal: false };
  const direct = ['3/s', '2/s^2', '1/(s+3)', '(3s-2)/s^2', '1/(s+2)^2',
    '3/(s^2+9)', '2s/(s^2+4)', '(s+1)/(s^2+2s+5)', '2/s^3', '3/(2*(s+1))-1/(2*(s+3))', '(s+3)/(s^2+2s+5)', 'exp(-2s)/s', 'exp(-s)/s^2', '(exp(-s)-exp(-3s))/s',
    '(2s+3)/((s+1)*(s+2))', '1/(s*(s+2)^2)', '(2s^2+s-1)/((s+2)*(s^2+1))', '6s/(s^2+9)^2'];
  const inverse = ['3U(t)', '2t', 'e^{-3t}', '3-2t', 'exp(-2t)t', '-sin(-3t)', '4cos(2t)/2',
    'exp(-t)cos(2t)', 't^2', '3/2exp(-t)-1/2exp(-3t)', 'exp(-t)*(cos(2t)+sin(2t))', 'U(t-2)', '(t-1)U(t-1)', 'U(t-1)-U(t-3)',
    'exp(-t)+exp(-2t)', '1/4-exp(-2t)/4-t*exp(-2t)/2', 'exp(-2t)+cos(t)-sin(t)', 't*sin(3t)'];
  assert.equal(direct.length, trainingCount);
  direct.forEach((answer, i) => verifyTransform('direct', i, answer.replaceAll('s', 'p'), { ...notation, variable: 'p' }));
  inverse.forEach((answer, i) => verifyTransform('inverse', i, answer, notation));
  assert.throws(() => verifyTransform('direct', 2, '1/(s-3)', notation), /soustrais/);
  assert.throws(() => verifyTransform('inverse', 4, 'exp(-2t)', notation), /pôle|carré/);
});

test('Académie · signe de la vitesse initiale et paramètres de translation', async () => {
  const { challengeFor } = await import('../docs/app/academy.js');
  const n = { variable: 'p', causal: false };
  const derivative = challengeFor('derivative2', n, 0);
  assert.match(derivative.check(['p²Y-py0-v0', '2', '-1']), /Exact/);
  assert.throws(() => derivative.check(['p²Y-py0-v0', '2', '1']), /opposé/);
  const translation = challengeFor('translation', n, 0);
  assert.match(translation.check(['2', '-3', '1']), /Exact/);
  assert.throws(() => translation.check(['-2', '-3', '1']), /retard/);
});

test('Atelier direct · séparation, extraction, vérification et annulation', async () => {
  const { trainingQuestion } = await import('../docs/app/training.js');
  const { startTransformWorkshop, rewriteTransformWorkshop, checkTransformBlock, selectTransformBlock,
    undoTransformWorkshop, transformWorkshopDone } = await import('../docs/app/training-workshop.js');
  const n = { variable: 'p', causal: false };
  let work = startTransformWorkshop(trainingQuestion('direct', 3));
  work = rewriteTransformWorkshop(work, 'linearity');
  const scinded = work;
  work = selectTransformBlock(work, 'left.1.1');
  work = rewriteTransformWorkshop(work, 'scalar');
  assert.equal(serialize(undoTransformWorkshop(work)), serialize(scinded));
  work = selectTransformBlock(work, 'left.1.2');
  assert.throws(() => checkTransformBlock(work, '1/p', n), /formulaire/);
  work = checkTransformBlock(work, '1/p^2', n);
  assert.equal(transformWorkshopDone(work), false);
  work = checkTransformBlock(work, '3/p', n);
  assert.equal(transformWorkshopDone(work), true);
  assert.equal(work.steps.length, 5);
});

test('Atelier inverse · sortir un numérateur constant et retrouver deux exponentielles', async () => {
  const { trainingQuestion } = await import('../docs/app/training.js');
  const { startTransformWorkshop, rewriteTransformWorkshop, checkTransformBlock, transformWorkshopDone } =
    await import('../docs/app/training-workshop.js');
  const n = { variable: 's', causal: true };
  let work = startTransformWorkshop(trainingQuestion('inverse', 9));
  work = rewriteTransformWorkshop(work, 'linearity');
  work = rewriteTransformWorkshop(work, 'scalar');
  work = checkTransformBlock(work, 'e^(-t)', n);
  work = checkTransformBlock(work, 'exp(-3t)/2', n);
  assert.equal(transformWorkshopDone(work), true);
});

test('Translation dans l’atelier · valide le retard et le décalage de la fonction', async () => {
  const { trainingQuestion, verifyTransform } = await import('../docs/app/training.js');
  const { startTransformWorkshop, rewriteTransformWorkshop, checkTransformBlock, transformWorkshopDone } =
    await import('../docs/app/training-workshop.js');
  const n = { variable: 'p', causal: false };
  assert.throws(() => verifyTransform('inverse', 12, 'tU(t-1)', n), /Décale/);
  assert.throws(() => verifyTransform('direct', 12, 'e^(-s)/p^2', n), /variable p/);
  let work = startTransformWorkshop(trainingQuestion('direct', 12));
  work = rewriteTransformWorkshop(work, 'translate');
  work = checkTransformBlock(work, '1/p²', n);
  assert.ok(transformWorkshopDone(work));
  work = startTransformWorkshop(trainingQuestion('inverse', 12));
  work = rewriteTransformWorkshop(work, 'translate');
  work = checkTransformBlock(work, 't', n);
  assert.match(serialize(work.steps.at(-1).expression), /delayT/);
});

test('Transformée inverse · identifie les coefficients exacts et inverse les termes', async () => {
  const { trainingQuestion } = await import('../docs/app/training.js');
  const { applyWorkshopDecomposition, checkTransformBlock, startTransformWorkshop, transformWorkshopDone,
    rewriteTransformWorkshop, workshopDecomposition } = await import('../docs/app/training-workshop.js');
  const notation = { variable: 's', causal: false };
  const inverse = index => startTransformWorkshop(trainingQuestion('inverse', index));

  assert.equal(workshopDecomposition(inverse(4)), undefined);
  assert.throws(() => applyWorkshopDecomposition(inverse(14), ['2', '1']), /ne redonnent pas/);
  const cases = [
    { index: 14, values: ['1', '1'], answers: ['exp(-t)', 'exp(-2t)'] },
    { index: 15, values: ['1/4', '-1/4', '-1/2'], answers: ['1/4', 'exp(-2t)/4', 't*exp(-2t)/2'] },
    { index: 16, values: ['1', '1', '-1'], answers: ['exp(-2t)', 'cos(t)', 'sin(t)'] },
  ];
  for (const { index, values, answers } of cases) {
    const workshop = inverse(index);
    assert.equal(workshopDecomposition(workshop)?.slots.length, values.length);
    let work = rewriteTransformWorkshop(applyWorkshopDecomposition(workshop, values), 'linearity');
    work = checkTransformBlock(work, answers[0], notation);
    if (index === 16) {
      work = rewriteTransformWorkshop(work, 'center');
      work = rewriteTransformWorkshop(work, 'linearity');
    }
    for (const answer of answers.slice(1)) work = checkTransformBlock(work, answer, notation);
    assert.equal(transformWorkshopDone(work), true);
  }
});
