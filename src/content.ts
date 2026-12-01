import { type LabSpec, readLabID, resolveLab } from './lab.js';
import { type Poly, q, over, neg } from './exact.js';
import { type Equation, C, T, E, trig, delay, derivative, derivative2, y, product, sum } from './expression.js';

export type Forcing = number | { kind: 'ramp'; scale: number } | { kind: 'exp'; scale: number; rate: number } | { kind: 'sin' | 'cos'; scale: number; frequency: number }
  | { kind: 'steps'; steps: { at: number; height: number }[] };
export interface Level { id: string; title: string; description: string; context?: string; a: number; b: number; forcing: Forcing; initial: number; second?: { damping: number; velocity: number }; lab?: LabSpec }
export const levels: Level[] = [
  { id: 'FO01', title: 'Retour au calme', description: 'Résoudre une équation homogène et identifier un original exponentiel.', a: 1, b: 1, forcing: 0, initial: 2 },
  { id: 'FO02', title: 'Mise en régime', description: 'Traiter une condition initiale nulle et décomposer une fraction à deux pôles.', a: 1, b: 3, forcing: 6, initial: 0 },
  { id: 'FO03', title: 'Sous zéro', description: 'Distribuer un coefficient dominant et traiter une condition initiale négative.', a: 2, b: 4, forcing: 8, initial: -1 },
  { id: 'FO04', title: 'Plusieurs trajectoires', description: 'Isoler la transformée par le chemin de ton choix.', a: 1, b: 2, forcing: 4, initial: 1 },
  { id: 'FO05', title: 'Rampe', description: 'Décomposer une fraction avec un pôle double en zéro.', a: 1, b: 1, forcing: { kind: 'ramp', scale: 1 }, initial: 1 },
  { id: 'FO06', title: 'Deux décroissances', description: 'Distinguer deux exponentielles associées à des pôles simples distincts.', a: 1, b: 2, forcing: { kind: 'exp', scale: 1, rate: -3 }, initial: 0 },
  { id: 'FO07', title: 'Résonance', description: 'Identifier un original lorsque le pôle de l’excitation coïncide avec celui de l’équation.', a: 1, b: 2, forcing: { kind: 'exp', scale: 1, rate: -2 }, initial: 1 },
  { id: 'FO11', title: 'Au repos', description: 'Traiter une donnée initiale et un second membre nuls.', a: 1, b: 1, forcing: 0, initial: 0 },
  { id: 'FO12', title: 'Point d’équilibre', description: 'Repérer les facteurs qui s’annulent et retrouver une solution constante.', a: 1, b: 2, forcing: 4, initial: 2 },
  { id: 'FO08', title: 'Forçage sinusoïdal', description: 'Décompose une fraction qui combine un facteur linéaire et un quadratique irréductible.', a: 1, b: 1, forcing: { kind: 'sin', scale: 1, frequency: 1 }, initial: 0 },
  { id: 'SO01', title: 'Deux modes de décroissance', description: 'Utilise la formule de la dérivée seconde et traite deux pôles simples.', a: 1, b: 2, forcing: 0, initial: 1, second: { damping: 3, velocity: 0 } },
  { id: 'SO02', title: 'Pôle double', description: 'Reconnais un original produit de t et d’une exponentielle.', a: 1, b: 4, forcing: 0, initial: 0, second: { damping: 4, velocity: 1 } },
  { id: 'SO03', title: 'Oscillations libres', description: 'Distingue sinus et cosinus et tiens compte de la vitesse initiale négative.', a: 1, b: 4, forcing: 0, initial: 1, second: { damping: 0, velocity: -2 } },
  { id: 'SO04', title: 'Oscillations amorties', description: 'Complète le carré pour reconnaître la pulsation et l’amortissement.', a: 1, b: 5, forcing: 0, initial: 1, second: { damping: 2, velocity: 0 } },
  { id: 'SO05', title: 'Mise en régime du second ordre', description: 'Combine une excitation constante et trois pôles simples.', a: 1, b: 2, forcing: 6, initial: 0, second: { damping: 3, velocity: 0 } },
  { id: 'SO06', title: 'Coefficient dominant', description: 'Distribue le coefficient dominant et traite une vitesse initiale négative.', a: 2, b: 4, forcing: 0, initial: 2, second: { damping: 6, velocity: -1 } },
  { id: 'SO07', title: 'Suivi d’une rampe', description: 'Repère le facteur commun et retrouve un original polynomial.', a: 1, b: 1, forcing: { kind: 'ramp', scale: 1 }, initial: 0, second: { damping: 0, velocity: 1 } },
  { id: 'SO08', title: 'Résonance trigonométrique', description: 'Reconnais le carré du facteur quadratique et explique la croissance de l’enveloppe de l’oscillation.', a: 1, b: 4, forcing: { kind: 'cos', scale: 1, frequency: 2 }, initial: 0, second: { damping: 0, velocity: 0 } },
  { id: 'SO10', title: 'Deux données initiales', description: 'Compare les contributions des deux données initiales dans une oscillation amortie.', a: 1, b: 5, forcing: 0, initial: 2, second: { damping: 2, velocity: -3 } },
  { id: 'SO11', title: 'Au repos, second ordre', description: 'Vérifie la solution nulle en tenant compte des deux conditions initiales.', a: 1, b: 2, forcing: 0, initial: 0, second: { damping: 3, velocity: 0 } },
  { id: 'BFO', title: 'Équilibre fractionnaire', description: 'Combine un coefficient dominant non unitaire, une donnée initiale négative et deux résidus rationnels.', a: 3, b: 2, forcing: 5, initial: -1 },
  { id: 'BFA', title: 'Excitation et régime libre', description: 'Décompose une fraction associant un pôle réel et un quadratique, puis retrouve les trois contributions temporelles.', a: 1, b: 1, forcing: { kind: 'cos', scale: 1, frequency: 1 }, initial: -1 },
  { id: 'BSO', title: 'Réponse critique à un échelon', description: 'Isole le régime permanent et les deux termes transitoires associés au même pôle.', a: 1, b: 4, forcing: 4, initial: 0, second: { damping: 4, velocity: -1 } },
  { id: 'BOS', title: 'Retour oscillant à l’équilibre', description: 'Sépare le régime permanent et les oscillations amorties avec deux conditions initiales.', a: 2, b: 10, forcing: 10, initial: 0, second: { damping: 4, velocity: -1 } },
  { id: 'FO09', title: 'Une commande différée', description: 'Applique la translation et décompose la fraction associée à la réponse retardée.', a: 1, b: 2, forcing: { kind: 'steps', steps: [{ at: 1, height: 3 }] }, initial: 0 },
  { id: 'FO10', title: 'Réponse libre et retard', description: 'Identifie séparément le régime libre et la réponse à la commande retardée.', a: 1, b: 2, forcing: { kind: 'steps', steps: [{ at: 1, height: 3 }] }, initial: 1 },
  { id: 'SO09', title: 'Oscillations après la commande', description: 'Complète le carré dans la fraction retardée et vérifie le raccordement des deux données.', a: 1, b: 2, forcing: { kind: 'steps', steps: [{ at: 3, height: 1 }] }, initial: 0, second: { damping: 2, velocity: 0 } },
  { id: 'BDL', title: 'Une commande qui s’arrête', description: 'Superpose deux réponses retardées pour modéliser une commande qui s’allume puis s’éteint.', a: 1, b: 2, forcing: { kind: 'steps', steps: [{ at: 1, height: 3 }, { at: 3, height: -3 }] }, initial: 0 },
  { id: 'AP01', title: 'Circuit RC sous rampe', description: 'Utilise le pôle double en zéro pour retrouver une tension qui suit la rampe.',
    context: 'La tension d’entrée d’un circuit RC croît linéairement. On note y(t) la tension aux bornes du condensateur. Il est initialement déchargé.',
    a: 1, b: 2, forcing: { kind: 'ramp', scale: 2 }, initial: 0 },
  { id: 'AP02', title: 'Circuit RLC apériodique critique', description: 'Reconnais que le coefficient du terme associé au pôle simple peut être nul.',
    context: 'Un circuit RLC série est soumis à une tension constante. On note y(t) la tension du condensateur. Elle part de sa valeur d’équilibre avec une pente négative.',
    a: 1, b: 1, forcing: 1, initial: 1, second: { damping: 2, velocity: -1 } },
  { id: 'AP03', title: 'Masse, ressort et amortisseur', description: 'Complète le carré et retrouve l’oscillation provoquée par une vitesse initiale non nulle.',
    context: 'Une masse reliée à un ressort et à un amortisseur passe par l’équilibre à l’instant initial. On note y(t) son déplacement signé.',
    a: 2, b: 10, forcing: 0, initial: 0, second: { damping: 4, velocity: 2 } },
  { id: 'BAP', title: 'Commutation dans un circuit RLC', description: 'Combine un régime libre oscillant et une réponse déclenchée à t = 2.',
    context: 'La tension d’entrée d’un circuit RLC passe de 0 à 2 à l’instant t = 2. On note y(t) la tension du condensateur, dont l’état initial est non nul.',
    a: 1, b: 2, forcing: { kind: 'steps', steps: [{ at: 2, height: 2 }] }, initial: 1, second: { damping: 2, velocity: -1 } },
];
export const worlds = [
  { id: 'first-order', title: 'Premier ordre', exercises: ['FO01', 'FO02', 'FO03', 'FO04', 'FO11', 'FO12', 'BFO'] },
  { id: 'first-order-advanced', title: 'Premier ordre avancé', exercises: ['FO05', 'FO06', 'FO07', 'FO08', 'BFA'] },
  { id: 'second-order', title: 'Second ordre', exercises: ['SO01', 'SO02', 'SO05', 'SO06', 'SO07', 'SO11', 'BSO'] },
  { id: 'oscillations', title: 'Les oscillations', exercises: ['SO03', 'SO04', 'SO10', 'SO08', 'BOS'] },
  { id: 'retards', title: 'Les signaux retardés', exercises: ['FO09', 'FO10', 'SO09', 'BDL'] },
  { id: 'applications', title: 'Applications', exercises: ['AP01', 'AP02', 'AP03', 'BAP'] },
].map(({ id, title, exercises }) => ({
  id, title, exercises: exercises.map(code => levels.find(level => level.id === code)!),
}));

export const campaignLevels = worlds.flatMap(world => world.exercises);
export const isBoss = (level: Level) => worlds.some(world => world.exercises.at(-1)?.id === level.id);

export const problem = (level: Level): Equation => ({
  left: sum(product(C(level.a), level.second ? derivative2 : derivative),
    level.second?.damping ? product(C(level.second.damping), derivative) : C(0),
    level.b ? product(C(level.b), y) : C(0)),
  right: forcingExpr(level.forcing),
});
export const characteristic = (level: Level): Poly => level.second
  ? [q(level.b), q(level.second.damping), q(level.a)] : [q(level.b), q(level.a)];
export const rate = (level: Level) => over(neg(q(level.b)), q(level.a));
function forcingExpr(forcing: Forcing) {
  if (typeof forcing === 'number') return C(forcing);
  if (forcing.kind === 'steps') return sum(...forcing.steps.map(({ at, height }) =>
    product(C(height), delay('delayT', q(at), C(1)))));
  const signal = forcing.kind === 'ramp' ? T : forcing.kind === 'exp' ? E(q(forcing.rate)) : trig(forcing.kind, q(forcing.frequency));
  return product(C(forcing.scale), signal);
}
export const forcingRate = (level: Level) => q(typeof level.forcing === 'object' && level.forcing.kind === 'exp' ? level.forcing.rate : 0);

export const families = { H: 'Homogène', C: 'Second membre constant', R: 'Rampe', E: 'Exponentielle', D: 'Résonance' } as const;
export type Family = keyof typeof families;
export function generatedLevel(family: Family, seed: number): Level {
  let state = seed >>> 0;
  const draw = (min: number, max: number) => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return min + Math.floor(state / 0x100000000 * (max - min + 1));
  };
  const a = draw(1, 3);
  const decay = draw(1, 5);
  const b = family === 'D' ? a * decay : draw(1, 7);
  const initial = draw(-4, 4);
  const amplitude = draw(1, 8) * (draw(0, 1) ? 1 : -1);
  let forcing: Forcing;
  switch (family) {
    case 'H': forcing = 0; break;
    case 'C': forcing = amplitude; break;
    case 'R': forcing = { kind: 'ramp', scale: amplitude }; break;
    case 'E': forcing = { kind: 'exp', scale: amplitude, rate: -b - 1 }; break;
    case 'D': forcing = { kind: 'exp', scale: amplitude, rate: -decay }; break;
  }
  return {
    id: 'G1-' + family + '-' + (seed >>> 0).toString(36), title: families[family], a, b, forcing, initial,
    description: 'Construis une résolution complète par transformée de Laplace.',
  };
}
export function findLevel(id: unknown): Level | undefined {
  if (typeof id !== 'string') return undefined;
  const fixed = levels.find(level => level.id === id);
  if (fixed) return fixed;
  const lab = readLabID(id);
  if (lab) return resolveLab(lab);
  const match = /^G1-([HCRED])-(0|[1-9a-z][0-9a-z]{0,6})$/.exec(id);
  if (!match) return undefined;
  const seed = parseInt(match[2], 36);
  return seed <= 0xffffffff ? generatedLevel(match[1] as Family, seed) : undefined;
}
