import { readLabID, resolveLab } from './lab.js';
import { q, over, neg } from './exact.js';
import { C, T, E, derivative, y, product, sum } from './expression.js';
export const levels = [
    { id: 'FO01', title: 'Retour au calme', description: 'Résoudre une équation homogène et identifier un original exponentiel.', a: 1, b: 1, forcing: 0, initial: 2 },
    { id: 'FO02', title: 'Mise en régime', description: 'Traiter une condition initiale nulle et décomposer une fraction à deux pôles.', a: 1, b: 3, forcing: 6, initial: 0 },
    { id: 'FO03', title: 'Sous zéro', description: 'Distribuer un coefficient dominant et traiter une condition initiale négative.', a: 2, b: 4, forcing: 8, initial: -1 },
    { id: 'FO04', title: 'Plusieurs trajectoires', description: 'Isoler la transformée par le chemin de ton choix.', a: 1, b: 2, forcing: 4, initial: 1 },
    { id: 'FO05', title: 'Rampe', description: 'Décomposer une fraction avec un pôle double en zéro.', a: 1, b: 1, forcing: { kind: 'ramp', scale: 1 }, initial: 1 },
    { id: 'FO06', title: 'Deux décroissances', description: 'Distinguer deux exponentielles associées à des pôles simples distincts.', a: 1, b: 2, forcing: { kind: 'exp', scale: 1, rate: -3 }, initial: 0 },
    { id: 'FO07', title: 'Résonance', description: 'Identifier un original lorsque le pôle de l’excitation coïncide avec celui de l’équation.', a: 1, b: 2, forcing: { kind: 'exp', scale: 1, rate: -2 }, initial: 1 },
    { id: 'FO11', title: 'Au repos', description: 'Traiter une donnée initiale et un second membre nuls.', a: 1, b: 1, forcing: 0, initial: 0 },
    { id: 'FO12', title: 'Point d’équilibre', description: 'Repérer les facteurs qui s’annulent et retrouver une solution constante.', a: 1, b: 2, forcing: 4, initial: 2 },
];
export const problem = (level) => ({
    left: sum(product(C(level.a), derivative), product(C(level.b), y)),
    right: forcingExpr(level.forcing),
});
export const rate = (level) => over(neg(q(level.b)), q(level.a));
function forcingExpr(forcing) {
    if (typeof forcing === 'number')
        return C(forcing);
    return product(C(forcing.scale), forcing.kind === 'ramp' ? T : E(q(forcing.rate)));
}
export const forcingRate = (level) => q(typeof level.forcing === 'object' && level.forcing.kind === 'exp' ? level.forcing.rate : 0);
export const families = { H: 'Homogène', C: 'Second membre constant', R: 'Rampe', E: 'Exponentielle', D: 'Résonance' };
export function generatedLevel(family, seed) {
    let state = seed >>> 0;
    const draw = (min, max) => {
        state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
        return min + Math.floor(state / 0x100000000 * (max - min + 1));
    };
    const a = draw(1, 3);
    const decay = draw(1, 5);
    const b = family === 'D' ? a * decay : draw(1, 7);
    const initial = draw(-4, 4);
    const amplitude = draw(1, 8) * (draw(0, 1) ? 1 : -1);
    let forcing;
    switch (family) {
        case 'H':
            forcing = 0;
            break;
        case 'C':
            forcing = amplitude;
            break;
        case 'R':
            forcing = { kind: 'ramp', scale: amplitude };
            break;
        case 'E':
            forcing = { kind: 'exp', scale: amplitude, rate: -b - 1 };
            break;
        case 'D':
            forcing = { kind: 'exp', scale: amplitude, rate: -decay };
            break;
    }
    return {
        id: 'G1-' + family + '-' + (seed >>> 0).toString(36), title: families[family], a, b, forcing, initial,
        description: 'Construis une résolution complète par transformée de Laplace.',
    };
}
export function findLevel(id) {
    if (typeof id !== 'string')
        return undefined;
    const fixed = levels.find(level => level.id === id);
    if (fixed)
        return fixed;
    const lab = readLabID(id);
    if (lab)
        return resolveLab(lab);
    const match = /^G1-([HCRED])-(0|[1-9a-z][0-9a-z]{0,6})$/.exec(id);
    if (!match)
        return undefined;
    const seed = parseInt(match[2], 36);
    return seed <= 0xffffffff ? generatedLevel(match[1], seed) : undefined;
}
