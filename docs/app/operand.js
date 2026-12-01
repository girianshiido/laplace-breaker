import { readQ } from './exact.js';
import { C, S, Y, initial, initialSlope, frac, negative, pow, product, sum } from './expression.js';
/** Small expression grammar for operands in the Laplace domain. */
export function parseOperand(input, variable, allowInitial = false) {
    const normalized = allowInitial ? input.replace(/y\s*['′]\s*\(\s*0\s*\)/g, 'v0')
        .replace(/y\s*\(\s*0\s*\)/g, 'y0').replaceAll('y₀', 'y0') : input;
    const clean = normalized.trim().replaceAll('−', '-').replaceAll('×', '*').replaceAll('·', '*').replace(/²/g, '^2');
    const tokens = clean.match(/y0|v0|\d+|[A-Za-z]|[^\s]/g) ?? [];
    if (!tokens.length || clean.length > 100 || tokens.length > 32)
        throw Error('Saisis une expression courte.');
    let index = 0;
    const peek = () => tokens[index];
    const take = () => tokens[index++];
    const startsFactor = () => ['(', variable, 'Y', 'y0', 'v0'].includes(peek()) || /^\d+$/.test(peek() ?? '');
    function atom() {
        const token = take();
        if (token === variable)
            return S;
        if (allowInitial && token === 'y0')
            return initial;
        if (allowInitial && token === 'v0')
            return initialSlope;
        if (token === 'Y') {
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
                result = frac(result, factor());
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
