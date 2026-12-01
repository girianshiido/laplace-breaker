import { eq, q, readQ, rEq } from './exact.js';
import { C, S, T, E, L, I, Y, derivative, derivative2, delay, frac, pow, product, sum, poleFactor } from './expression.js';
import { equationHTML, math, workshopHTML } from './render.js';
import { parseOperand } from './operand.js';
import { derivativeFormula, firstDerivative } from './construction.js';
import { alone } from './fractions.js';
export const lessons = {
    causal: { objective: 'Distinguer une fonction sur le demi-axe positif de son prolongement causal.', property: 'U(t) vaut zéro pour t < 0 et un pour t > 0. Masquer U(t) change la présentation sur le demi-axe positif. Un échelon retardé garde son rôle dans le signal.' },
    direct: { objective: 'Construire la transformée d’une exponentielle.', property: 'Pour une exponentielle de taux a, le dénominateur est la variable de Laplace moins a.' },
    linearity: { objective: 'Scinder une somme et conserver les coefficients, y compris les signes.', property: 'La transformée d’une somme est la somme des transformées. Les coefficients constants peuvent sortir de la transformée.' },
    derivative: { objective: 'Construire la transformée de la dérivée et vérifier la place de la valeur initiale.', property: 'Multiplie la transformée de l’inconnue par la variable de Laplace, puis soustrais la valeur à droite en zéro.' },
    derivative2: { objective: 'Construire la transformée de la dérivée seconde puis appliquer les deux données initiales.', property: 'La position initiale est multipliée par la variable de Laplace. La vitesse initiale se soustrait directement.' },
    translation: { objective: 'Retrouver un original décalé dans le temps.', property: 'On lit le retard dans le facteur exponentiel. On décale la fonction et on conserve l’échelon U(t−τ).' },
    inverse: { objective: 'Reconnaître l’exposant et la puissance de t dans un original.', property: 'Le signe de a vient du facteur écrit avec une soustraction. Pour un pôle d’ordre m, la puissance de t est m−1 et son coefficient inclut 1/(m−1)!.' },
    algebra: { objective: 'Isoler l’inconnue transformée en conservant l’équivalence.', property: 'Une addition, soustraction, multiplication ou division licite s’applique aux deux membres. Un diviseur doit être non nul sur le domaine de calcul.' },
    fractions: { objective: 'Écrire une identité exacte entre une fraction et ses éléments simples.', property: 'La mise au même dénominateur donne une identité de numérateurs. Un pôle d’ordre m donne un terme pour chacune des puissances du facteur, de 1 à m.' },
    order2: { objective: 'Résoudre une équation du second ordre et vérifier les deux conditions initiales.', property: 'La transformée de la dérivée seconde fait intervenir la position et la vitesse initiales. Après inversion, vérifie aussi la dérivée en zéro.' },
    order1: { objective: 'Enchaîner transformée, calculs algébriques, inversion et vérification.', property: 'Traite la donnée initiale, isole l’inconnue transformée, décompose si nécessaire, puis vérifie la solution dans l’équation en t.' },
};
const scalar = (label, name) => ({ label, name });
const expression = (label) => ({ label, name: 'expression', expression: true });
export function challengeFor(skill, n, round) {
    const r = 2 + round % 5;
    const v = n.variable;
    const shown = (e, causal = false) => math(e, n, causal);
    const formula = (left, right) => equationHTML({ left, right }, n, 'laplace');
    const require = (given, expected, error) => {
        if (!eq(readQ(given), expected))
            throw Error(error);
    };
    const equivalent = (input, expected) => {
        if (!rEq(alone(parseOperand(input, v)), alone(expected)))
            throw Error('Les deux expressions ne sont pas équivalentes. Vérifie le signe et le dénominateur.');
    };
    switch (skill) {
        case 'causal': return {
            prompt: 'Considère le prolongement causal g de cette exponentielle. Donne g(−1) et la limite à droite en 0.',
            question: shown(E(q(-r)), n.causal), example: 'Sur le demi-axe positif, l’exponentielle vaut 1 en t=0. Le prolongement met chaque point de t<0 à zéro.',
            curve: { rate: -r }, fields: [scalar('g(−1)', 'negative'), scalar('Limite à droite en 0', 'right')],
            check: values => {
                require(values[0], q(0), 'À gauche de zéro, le prolongement causal s’annule.');
                require(values[1], q(1), 'À droite de zéro, l’exponentielle tend vers 1.');
                return 'Exact. La limite à droite vaut 1 et le prolongement est nul à gauche.';
            },
        };
        case 'direct': return {
            prompt: 'Saisis la fraction qui donne cette transformée.',
            question: shown(L(E(q(-r)))), example: formula(L(E(q(1))), frac(C(1), poleFactor(q(1)))),
            fields: [expression('Transformée')],
            check: values => { equivalent(values[0], frac(C(1), poleFactor(q(-r)))); return 'Exact. Le dénominateur est ' + v + ' + ' + r + '.'; },
        };
        case 'linearity': {
            const first = product(C(r), T);
            const second = C(1 - r);
            return {
                prompt: 'Scinde la transformée puis trouve les coefficients de la rampe et de la constante.',
                question: shown(L(sum(first, second))),
                split: shown(sum(product(C(r), L(T)), product(second, L(C(1))))),
                example: formula(L(sum(T, C(1))), sum(L(T), L(C(1)))),
                fields: [scalar('Coefficient de 1/' + v + '²', 'ramp'), scalar('Coefficient de 1/' + v, 'constant')],
                check: values => {
                    require(values[0], q(r), 'Conserve le coefficient de t quand tu appliques la linéarité.');
                    require(values[1], q(1 - r), 'Vérifie le signe de la constante dans la somme.');
                    return 'Exact. Les deux coefficients sortent de la transformée en gardant leur signe.';
                },
            };
        }
        case 'derivative': return {
            prompt: 'Construis la formule générale, en utilisant y0 pour y(0).',
            question: shown(L(derivative)), example: formula(Y, L({ kind: 'y' })),
            fields: [expression('Formule')],
            check: values => { firstDerivative(values[0], v); return 'Exact. La donnée initiale se soustrait, même lorsqu’elle est négative.'; },
        };
        case 'derivative2': return {
            prompt: 'Écris la formule générale avec y0 et v0 pour y(0) et y′(0). Puis donne le coefficient de ' + v + ' et la constante quand y(0)=−' + r + ' et y′(0)=' + (r - 1) + '.',
            question: shown(L(derivative2)), example: formula(L(derivative2), derivativeFormula(true)),
            fields: [expression('Formule générale'), scalar('Coefficient de ' + v, 'linear'), scalar('Constante', 'constant')],
            check: values => {
                firstDerivative(values[0], v, true);
                require(values[1], q(r), 'Soustraire une position initiale négative donne un coefficient positif.');
                require(values[2], q(1 - r), 'La constante est l’opposé de la vitesse initiale.');
                return 'Exact. La position et la vitesse initiales interviennent à des degrés différents.';
            },
        };
        case 'translation': return {
            prompt: 'Écris les paramètres de l’original sous la forme U(t−τ)(t−τ)ᵏexp(a(t−τ)).',
            question: shown(I(delay('delayS', q(r), frac(C(1), pow(poleFactor(q(-r - 1)), 2))))),
            example: formula(I(delay('delayS', q(1), frac(C(1), poleFactor(q(-2))))), delay('delayT', q(1), E(q(-2)))),
            fields: [scalar('Retard τ', 'delay'), scalar('Exposant a', 'root'), scalar('Puissance k', 'degree')],
            check: values => {
                require(values[0], q(r), 'Lis le retard dans l’exposant du facteur de translation.');
                require(values[1], q(-r - 1), 'Le taux a s’obtient à partir du facteur du dénominateur.');
                require(values[2], q(1), 'Le pôle double correspond à une puissance 1.');
                return 'Exact. Le facteur de retard décale à la fois l’original et l’échelon.';
            },
        };
        case 'inverse': return {
            prompt: 'L’original est de la forme tᵏ eᵃᵗ. Donne a et k.',
            question: shown(I(frac(C(1), pow(poleFactor(q(-r)), 2)))),
            example: formula(I(frac(C(1), poleFactor(q(1)))), E(q(1))),
            fields: [scalar('Exposant a', 'root'), scalar('Degré k', 'degree')],
            check: values => {
                require(values[0], q(-r), 'Vérifie le signe de a dans le facteur ' + v + ' − a.');
                require(values[1], q(1), 'Un pôle double donne un facteur t de degré 1.');
                return 'Exact. Le pôle est double, et le taux de l’exponentielle est négatif.';
            },
        };
        case 'algebra': return {
            prompt: 'Isole Y. Plusieurs écritures équivalentes sont acceptées.',
            question: formula(sum(product(poleFactor(q(-r)), Y), C(-1)), frac(C(2), S)),
            example: formula(product(C(3), Y), C(6)) + ' donne ' + formula(Y, C(2)),
            fields: [expression('Expression de Y')],
            check: values => {
                equivalent(values[0], frac(sum(S, C(2)), product(S, poleFactor(q(-r)))));
                return 'Exact. Tu peux ajouter 1, puis diviser par ' + v + ' + ' + r + '.';
            },
        };
        case 'fractions': {
            const factors = [S, poleFactor(q(-r))];
            const source = frac(C(1), product(...factors));
            return {
                prompt: 'Calcule les deux coefficients du gabarit. Les fractions sont acceptées.',
                question: workshopHTML(source, factors, n),
                example: 'Après mise au même dénominateur, le numérateur est A(' + v + ' + ' + r + ') + B' + v + '.',
                fields: [scalar('A', 'a'), scalar('B', 'b')],
                check: values => {
                    const result = sum(frac(C(readQ(values[0])), factors[0]), frac(C(readQ(values[1])), factors[1]));
                    if (!rEq(alone(source), alone(result)))
                        throw Error('Les coefficients ne redonnent pas le numérateur 1.');
                    return 'Exact. A + B = 0 et ' + r + 'A = 1.';
                },
            };
        }
        case 'order1':
        case 'order2': return undefined;
    }
}
