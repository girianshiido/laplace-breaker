import test from 'node:test';
import assert from 'node:assert/strict';
import { apply, initialState, oracle, fractionForWorkshop } from '../docs/app/engine.js';
import { levels } from '../docs/app/content.js';
import { at, children, serialize, C, E, product, sum } from '../docs/app/expression.js';
import { equationTeX } from '../docs/app/render.js';
import { q, str } from '../docs/app/exact.js';
import { parseOperand } from '../docs/app/operand.js';
import { remember, fresh, stateOf, persist, load } from '../docs/app/save.js';

const expected = {
  FO01: [[-1, 2]], FO02: [[0, 2], [-3, -2]], FO03: [[0, 2], [-2, -3]],
  FO04: [[0, 2], [-2, -1]], FO12: [[0, 2]],
};
const operations = (kind, path, values) => ({ kind, paths: [path], values });
const global = (kind, input) => ({ kind, input, variable: 's' });
function nodes(e, path) {
  return [[path, e], ...children(e).flatMap((node, i) => nodes(node, path + '.' + i))];
}
function route(level, variant) {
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
    const constants = {FO01:'left.1',FO02:'left.1',FO03:'left.1',FO04:'left.1',FO12:'left.1'};
    run(operations('move', constants[level.id]));
  }
  if (variant !== 'factor-first' && (state.equation.left.kind === 'sum')) run(operations('factor', 'left'));
  const coefficient = state.equation.left.terms[0];
  assert.notEqual(coefficient.kind, 'Y');
  run({ kind: 'divide', source: 'left.0' });
  run(operations('simplify', 'left'));
  try { run(operations('simplify', 'right')); } catch (e) { assert.match(e.message, /déjà/); }
  if (level.forcing && level.id !== 'FO12') {
    const workshop = fractionForWorkshop(state.equation.right, level);
    const values = workshop.roots.map(root => String(expected[level.id].find(([a]) => str(root) === String(a))[1]));
    assert.throws(() => apply(level, state, operations('split', 'right', values.map(value => String(Number(value) + 1)))), /ne redonnent pas/);
    run(operations('split', 'right', values));
  }
  run({ kind: 'inverse' });
  while ((block = find(e => e.kind === 'I'))) {
    const [path, { child }] = block;
    if (child.kind === 'sum') run(operations('linearity', path));
    else if (child.kind === 'fraction' && child.top.value.n !== 1n) run(operations('scalar', path));
    else {
      const rate = child.bottom.kind === 's' ? 0 : -Number(child.bottom.terms[1].value.n);
      run(operations('identify', path, [String(rate)]));
    }
  }
  run({ kind: 'validate' });
  return state;
}

for (const level of levels) {
  test(level.id + ' · résolution complète et oracle indépendant', () => {
    const state = route(level, 'normal');
    assert.equal(state.domain, 'complete');
    assert.deepEqual(oracle(level, state.equation.right).basis.map(pair => pair.map(value => Number(value.n))), expected[level.id]);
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
