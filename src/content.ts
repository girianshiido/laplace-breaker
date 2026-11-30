import { q, over, neg } from './exact.js';
import { type Equation, C, derivative, y, product, sum } from './expression.js';

export interface Level { id: string; title: string; description: string; a: number; b: number; forcing: number; initial: number }
export const levels: Level[] = [
  { id: 'FO01', title: 'Retour au calme', description: 'Résoudre une équation homogène et identifier un original exponentiel.', a: 1, b: 1, forcing: 0, initial: 2 },
  { id: 'FO02', title: 'Mise en régime', description: 'Traiter une condition initiale nulle et décomposer une fraction à deux pôles.', a: 1, b: 3, forcing: 6, initial: 0 },
  { id: 'FO03', title: 'Sous zéro', description: 'Distribuer un coefficient dominant et traiter une condition initiale négative.', a: 2, b: 4, forcing: 8, initial: -1 },
  { id: 'FO04', title: 'Plusieurs trajectoires', description: 'Isoler la transformée par le chemin de ton choix.', a: 1, b: 2, forcing: 4, initial: 1 },
  { id: 'FO12', title: 'Point d’équilibre', description: 'Repérer les facteurs qui s’annulent et retrouver une solution constante.', a: 1, b: 2, forcing: 4, initial: 2 },
];
export const problem = (level: Level): Equation => ({
  left: sum(product(C(level.a), derivative), product(C(level.b), y)),
  right: C(level.forcing),
});
export const rate = (level: Level) => over(neg(q(level.b)), q(level.a));
