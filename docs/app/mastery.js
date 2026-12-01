export const skillLabels = {
    causal: 'Causalité', direct: 'Transformée directe', linearity: 'Linéarité',
    derivative: 'Dérivée et donnée initiale', derivative2: 'Dérivée seconde', translation: 'Translation temporelle', inverse: 'Transformée inverse',
    algebra: 'Algèbre dans le domaine de Laplace', fractions: 'Éléments simples', order1: 'Premier ordre', order2: 'Second ordre',
};
export const modeLabels = { guided: 'Guidé', autonomous: 'Autonome', expert: 'Expert' };
export const modeDescription = {
    guided: 'Les blocs utiles sont signalés et les ateliers proposent des gabarits.',
    autonomous: 'Choisis tes opérations. Les indices restent accessibles sur demande.',
    expert: 'Construis la formule de dérivation et la décomposition. Les indices sont masqués par défaut.',
};
export const validMode = (mode) => mode === 'guided' || mode === 'expert' ? mode : 'autonomous';
export const errorLabels = {
    syntax: 'Saisie', sign: 'Signe', model: 'Choix de la règle ou du modèle', equivalence: 'Équivalence',
};
const blank = () => ({ attempts: 0, independent: 0, assisted: 0, errors: {}, last: 0 });
const count = (value) => typeof value === 'number' && Number.isFinite(value)
    ? Math.max(0, Math.min(1_000_000, Math.floor(value))) : 0;
export function loadMastery(raw) {
    if (typeof raw !== 'object' || raw === null)
        return {};
    const data = raw;
    const mastery = {};
    for (const skill of Object.keys(skillLabels)) {
        const item = data[skill];
        if (!item || typeof item !== 'object')
            continue;
        const attempts = count(item.attempts);
        const independent = Math.min(attempts, count(item.independent));
        const assisted = Math.min(attempts - independent, count(item.assisted));
        mastery[skill] = { attempts, independent, assisted, last: countTime(item.last), errors: {} };
        for (const kind of Object.keys(errorLabels)) {
            const total = Math.min(attempts, count(item.errors?.[kind]));
            if (total)
                mastery[skill].errors[kind] = total;
        }
    }
    return mastery;
}
const countTime = (time) => typeof time === 'number' && time >= 0 && time <= 8.64e15 ? time : 0;
export function record(mastery, skill, error, assisted) {
    const stat = mastery[skill] ??= blank();
    stat.attempts++;
    stat.last = Date.now();
    if (error === null) {
        if (assisted)
            stat.assisted++;
        else
            stat.independent++;
        return;
    }
    const kind = /signe|opposé/i.test(error) ? 'sign'
        : /saisis|symbole|parenthèse|syntaxe/i.test(error) ? 'syntax'
            : /équiv|même valeur|redonnent|satisfait|exact/i.test(error) ? 'equivalence' : 'model';
    stat.errors[kind] = (stat.errors[kind] ?? 0) + 1;
}
export function masteryStatus(stat) {
    if (!stat?.attempts)
        return 'À découvrir';
    if (stat.independent >= 3 && stat.independent * 2 >= stat.attempts)
        return 'Autonomie régulière';
    return stat.independent + stat.assisted ? 'En consolidation' : 'À retravailler';
}
