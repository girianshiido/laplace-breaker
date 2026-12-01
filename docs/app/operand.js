import { readQ, q, over, neg } from './exact.js';
import { C, S, T, E, Y, trig, affine, independent, initial, initialSlope, frac, negative, pow, product, sum } from './expression.js';
/** Small expression grammar for operands in the Laplace domain. */
export function parseOperand(input, variable, allowInitial = false) {
    const normalized = allowInitial ? input.replace(/y\s*['′]\s*\(\s*0\s*\)/g, 'v0')
        .replace(/y\s*\(\s*0\s*\)/g, 'y0').replaceAll('y₀', 'y0') : input;
    const temporal = variable === 't';
    const source = temporal ? normalized.replaceAll('{', '(').replaceAll('}', ')') : normalized;
    const clean = source.trim().replaceAll('−', '-').replaceAll('×', '*').replaceAll('·', '*').replace(/²/g, '^2');
    const tokens = clean.match(/exp|sin|cos|y0|v0|\d+|[A-Za-z]|[^\s]/g) ?? [];
    if (!tokens.length || clean.length > 100 || tokens.length > 32)
        throw Error('Saisis une expression courte.');
    let index = 0;
    const peek = () => tokens[index];
    const take = () => tokens[index++];
    const startsFactor = () => ['(', variable, 'Y', 'y0', 'v0'].includes(peek()) || temporal && ['e', 'exp', 'sin', 'cos', 'U'].includes(peek()) || /^\d+$/.test(peek() ?? '');
    function timeRate() {
        if (take() !== '(')
            throw Error('Écris l’argument entre parenthèses, par exemple exp(−2t).');
        const start = index;
        let depth = 1;
        while (depth && index < tokens.length) {
            const token = take();
            if (token === '(')
                depth++;
            if (token === ')')
                depth--;
        }
        if (depth)
            throw Error('Ferme la parenthèse.');
        const { a, b } = affine(parseOperand(tokens.slice(start, index - 1).map(token => token === 't' ? 's' : token).join(' '), 's'));
        if (!independent({ a, b }) || b.d.length !== 1 || b.n.length > 2 || b.n[0].n) {
            throw Error('Écris un multiple de t dans l’argument de la fonction.');
        }
        return b.n[1] ?? q(0);
    }
    function atom() {
        const token = take();
        if (token === variable)
            return temporal ? T : S;
        if (temporal && (token === 'e' || token === 'exp')) {
            if (token === 'e' && take() !== '^')
                throw Error('Écris e^(at) ou exp(at).');
            const rate = token === 'e' && peek() === 't' ? (take(), q(1)) : timeRate();
            return rate.n ? E(rate) : C(1);
        }
        if (temporal && (token === 'sin' || token === 'cos')) {
            const rate = timeRate();
            if (!rate.n)
                return C(token === 'sin' ? 0 : 1);
            const wave = trig(token, rate.n < 0n ? neg(rate) : rate);
            return token === 'sin' && rate.n < 0n ? negative(wave) : wave;
        }
        if (temporal && token === 'U') {
            const rate = timeRate();
            if (rate.n !== rate.d)
                throw Error('Dans ce parcours, U(t) est l’échelon en zéro.');
            return C(1);
        }
        if (allowInitial && token === 'y0')
            return initial;
        if (allowInitial && token === 'v0')
            return initialSlope;
        if (!temporal && token === 'Y') {
            if (peek() === '(' && tokens[index + 1] === variable && tokens[index + 2] === ')')
                index += 3;
            return Y;
        }
        if (/^\d+$/.test(token ?? ''))
            return C(readQ(token));
        if (token === '(') {
            const result = addition();
            if (take() !== ')')
                throw Error('Ferme la parenthèse.');
            return result;
        }
        if (temporal)
            throw Error('Utilise t, des nombres, exp(at), sin(bt), cos(bt) et des parenthèses.');
        throw Error(`Utilise des entiers, ${variable}, Y(${variable}), des fractions et des parenthèses.`);
    }
    function factor() {
        if (peek() === '+' || peek() === '-')
            return take() === '-' ? negative(factor()) : factor();
        const base = atom();
        if (peek() !== '^')
            return base;
        take();
        const degree = take();
        if (!/^[1-6]$/.test(degree ?? ''))
            throw Error('Les exposants entiers de 1 à 6 sont acceptés.');
        return pow(base, Number(degree));
    }
    function multiplication() {
        let result = factor();
        while (peek() === '*' || peek() === '/' || startsFactor()) {
            if (peek() === '/') {
                take();
                const divisor = factor();
                if (temporal) {
                    const value = affine(divisor);
                    if (!independent(value) || value.b.n.length !== 1 || value.b.d.length !== 1) {
                        throw Error('Dans ce parcours, les diviseurs temporels sont des nombres.');
                    }
                    result = product(C(over(q(1), value.b.n[0])), result);
                }
                else
                    result = frac(result, divisor);
            }
            else {
                if (peek() === '*')
                    take();
                result = product(result, factor());
            }
        }
        return result;
    }
    function addition() {
        let result = multiplication();
        while (peek() === '+' || peek() === '-') {
            const subtract = take() === '-';
            const next = multiplication();
            result = sum(result, subtract ? negative(next) : next);
        }
        return result;
    }
    const result = addition();
    if (index !== tokens.length)
        throw Error('L’expression contient un symbole inattendu.');
    return result;
}
