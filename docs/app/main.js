import { q } from './exact.js';
import { C, S, T, Y, y, E, L, derivative, initial, pow, affine, independent, at, parentOf, sideOf, children, contains, frac, isC, poleFactor, product, splitSign, sum, terms, } from './expression.js';
import { levels, problem, families, generatedLevel, findLevel } from './content.js';
import { labels, apply, oracle, fractionForWorkshop, inverseModel } from './engine.js';
import { load, remember, stateOf, fresh, persist } from './save.js';
import { math, tex, escape, equationHTML, equationTeX, yLabel, ILabel, initialHTML, explain, functionLabel, workshopHTML } from './render.js';
import { drawPlot } from './plot.js';
import { expressionForTime } from './time.js';
import { initPwa } from './pwa.js';
const app = document.querySelector('#app');
const dialog = document.querySelector('#dialog');
const body = document.querySelector('#dialog-body');
const status = document.querySelector('#notice');
const loaded = load();
const save = loaded.data;
let level = findLevel(save.current);
let selected = [];
let inspected;
let multi = false;
let armed;
let suggested;
let hintDepth = 0;
let message = '';
let mood = '';
let flash = '';
let paletteOpen = false;
let problemOpen = true;
let saved = true;
let noticeTimer = 0;
let audio;
const session = () => save.sessions[level.id] ??= fresh();
const current = () => stateOf(level, session());
const notation = () => save.notation;
const localOps = ['linearity', 'scalar', 'evaluate', 'substitute', 'simplify', 'expand', 'factor', 'split', 'identify', 'reorder', 'move', 'common', 'factor-poles', 'cancel-factor'];
const short = { factor: 'Factoriser par Y', split: 'Éléments simples', identify: 'Identifier l’original', evaluate: 'Calculer', substitute: 'Remplacer y(0)', move: 'Transposer', linearity: 'Scinder la somme', scalar: 'Sortir le coefficient' };
const globals = [['add', '+'], ['subtract', '−'], ['multiply', '×'], ['divide', '÷']];
function actionButton(action, text, options = {}) {
    const attr = (name, value) => value === undefined ? '' : ` ${name}="${escape(value)}"`;
    return `<button type="button" data-action="${action}"${attr('data-value', options.value)}${attr('class', options.className)}${attr('title', options.title)}${attr('aria-label', options.title)}${options.disabled ? ' disabled' : ''}>${text}</button>`;
}
function store() { saved = persist(save); }
function notice(text) {
    status.textContent = text;
    window.clearTimeout(noticeTimer);
    noticeTimer = window.setTimeout(() => { status.textContent = ''; }, 4300);
}
function sound(success = false) {
    if (!save.sound)
        return;
    try {
        audio ??= new AudioContext();
        void audio.resume().catch(() => undefined);
        const wave = audio.createOscillator();
        const volume = audio.createGain();
        wave.type = 'sine';
        wave.frequency.value = success ? 620 : 420;
        volume.gain.setValueAtTime(.055, audio.currentTime);
        volume.gain.exponentialRampToValueAtTime(.001, audio.currentTime + .13);
        wave.connect(volume).connect(audio.destination);
        wave.start();
        wave.stop(audio.currentTime + .14);
    }
    catch { /* The game remains playable without an audio device. */ }
}
function open(title, content) {
    document.querySelector('#dialog-title').textContent = title;
    body.innerHTML = content;
    if (!dialog.open)
        dialog.showModal();
    else
        dialog.scrollTop = 0;
}
document.querySelector('#close-dialog').onclick = () => dialog.close();
dialog.addEventListener('click', event => { if (event.target === dialog)
    dialog.close(); });
function resetUi() {
    selected = [];
    inspected = undefined;
    multi = false;
    armed = undefined;
    suggested = undefined;
    hintDepth = 0;
    message = '';
    mood = '';
    flash = '';
}
function visit(next) {
    level = next;
    save.current = next?.id ?? '';
    if (next) {
        session();
        const generated = Object.keys(save.sessions).filter(id => id.startsWith('G1-') && id !== next.id);
        for (const id of generated.slice(0, Math.max(0, generated.length - (next.id.startsWith('G1-') ? 11 : 12)))) {
            delete save.sessions[id];
            save.completed = save.completed.filter(item => item !== id);
        }
    }
    resetUi();
    problemOpen = true;
    paletteOpen = false;
    history.replaceState(null, '', next ? '#' + next.id : location.pathname + location.search);
    store();
    render();
    window.scrollTo(0, 0);
    app.querySelector('h1')?.focus({ preventScroll: true });
}
function hero() {
    const previousID = Object.keys(save.sessions).reverse().find(id => save.sessions[id].cursor &&
        save.sessions[id].steps[save.sessions[id].cursor - 1]?.state.domain !== 'complete');
    const previous = findLevel(previousID);
    const target = previous ?? levels.find(item => !save.completed.includes(item.id)) ?? levels[0];
    const n = notation();
    return `<section class="hero">
    <div><h1>Laplace Breaker</h1><p>Transforme une équation différentielle, isole l’inconnue et retrouve la solution en manipulant les expressions.</p>
    <div class="hero-actions">${actionButton('level', previous ? 'Reprendre ' + (target.id.startsWith('G1-') ? 'l’exercice généré' : target.id) : 'Commencer ' + target.id, { value: target.id, className: 'primary' })}${actionButton('formula', 'Formulaire', { className: 'quiet' })}${actionButton('generate', 'Exercice aléatoire')}</div></div>
    <div class="hero-art" aria-hidden="true"><div class="math-strip">${math(L(E(q(-2))), n)}<span>=</span>${math(frac(C(1), poleFactor(q(-2))), n)}</div><canvas id="signal"></canvas></div>
    </section>
    <section aria-labelledby="campaign"><div class="heading-row"><h2 id="campaign">Premier ordre</h2><span class="muted small">${levels.filter(item => save.completed.includes(item.id)).length} / ${levels.length} résolus</span></div>
    <div class="levels">${levels.map(item => actionButton('level', `<span class="card-top"><span>${item.id}</span><span class="card-state small">${save.completed.includes(item.id) ? '✓ Résolu' : save.sessions[item.id]?.cursor ? 'En cours' : ''}</span></span><span class="card-title">${item.title}</span><span>${equationHTML(problem(item), n, 'time')}</span>`, { value: item.id, className: 'level-card' })).join('')}</div></section>`;
}
function token(e, path, positive, causal = false) {
    const active = selected.includes(path);
    return `<button type="button" class="math-token${active ? ' selected' : ''}${suggested === path ? ' hint-target' : ''}" data-action="pick" data-value="${path}" aria-pressed="${active}" aria-label="${escape(tex(e, notation()).replaceAll('\\left', '').replaceAll('\\right', ''))}">${math(positive, notation(), causal)}</button>`;
}
function side(eq, sideName, domain) {
    const expr = eq[sideName];
    if (sideName === 'left' && (domain === 'inverse' || domain === 'complete')) {
        return `<span class="math-token">${yLabel(notation(), domain)}</span>`;
    }
    if (sideName === 'right' && domain === 'inverse' && !contains(expr, 'I')) {
        return token(expr, sideName, expr, true);
    }
    return terms(expr).map((term, i) => {
        const [negative, positive] = splitSign(term);
        const sign = negative ? '−' : i ? '+' : '';
        return `${sign ? `<span class="operator-sign" aria-hidden="true">${sign}</span>` : ''}${token(term, expr.kind === 'sum' ? `${sideName}.${i}` : sideName, positive, domain === 'inverse' && !contains(term, 'I'))}`;
    }).join('');
}
function choices(state) {
    if (!selected.length)
        return [];
    if (selected.length > 1)
        return ['factor'];
    const path = selected[0];
    const x = at(state.equation, path);
    const list = [];
    if (x.kind === 'L') {
        if (x.child.kind === 'sum')
            list.push('linearity');
        if (x.child.kind === 'product')
            list.push('scalar');
        list.push('evaluate');
    }
    else if (x.kind === 'I') {
        if (x.child.kind === 'sum')
            list.push('linearity');
        else if (x.child.kind === 'fraction' && x.child.top.kind === 'q' && !isC(x.child.top, 1))
            list.push('scalar', 'identify');
        else
            list.push('identify');
    }
    else if (x.kind === 'initial')
        list.push('substitute');
    else if (children(x).length) {
        const ready = !contains(x, 'L', 'initial', 'I');
        if (ready) {
            list.push('simplify');
            if (x.kind === 'sum')
                list.push('factor', 'reorder');
            if (x.kind === 'product' && x.terms.some(e => e.kind === 'sum') || x.kind === 'fraction' && x.top.kind === 'sum')
                list.push('expand');
            const algebraic = state.domain === 'laplace' || !contains(x, 't', 'exp') && path.split('.').slice(0, -1)
                .some((_, i, parts) => at(state.equation, parts.slice(0, i + 1).join('.')).kind === 'I');
            if (algebraic && x.kind === 'sum' && contains(x, 'fraction'))
                list.push('common');
            if (algebraic && x.kind === 'fraction')
                list.push('split', 'factor-poles', 'cancel-factor');
            else if (algebraic && contains(x, 'power') && !contains(x, 'Y'))
                list.push('factor-poles');
        }
        else if (x.kind === 'product' && x.terms.some(term => term.kind === 'sum'))
            list.push('expand');
    }
    if (state.domain === 'laplace' && parentOf(path) === sideOf(path) && state.equation[sideOf(path)].kind === 'sum')
        list.push('move');
    return list;
}
function context(state) {
    const path = inspected ?? selected.at(-1);
    const x = path ? at(state.equation, path) : undefined;
    const parts = x ? children(x) : [];
    const text = armed ? `${labels[armed]} · sélectionne la cible.`
        : selected.length > 1 ? `${selected.length} termes sélectionnés.`
            : selected.length ? 'Applique une règle au bloc sélectionné.' : 'Touche un terme ou un membre, puis choisis une opération.';
    const op = (key) => actionButton('rule', short[key] ?? labels[key], { value: key, className: armed === key ? 'tool selected' : 'tool' });
    return `<div class="context"><div class="tool-heading"><h2>Sur un bloc</h2></div><p class="muted">${text}</p>
    ${path ? `<div class="children" aria-label="Sous-expressions">${(parentOf(path) ? actionButton('pick', 'Bloc parent', { value: parentOf(path), className: 'quiet' }) : '')}
       ${parts.map((e, i) => actionButton('pick', math(e, notation()), { value: `${path}.${i}`, className: suggested === `${path}.${i}` ? 'hint-target' : '', title: x?.kind === 'fraction' ? (i ? 'Dénominateur' : 'Numérateur') : undefined })).join('')}</div>` : ''}
    <div class="context-buttons">${choices(state).map(op).join('')}</div>
    ${armed ? actionButton('clear', 'Annuler la sélection de l’opération', { className: 'quiet' }) : ''}
    <details id="palette"${paletteOpen ? ' open' : ''}><summary>Toutes les règles locales</summary><div class="palette">${localOps.map(op).join('')}</div></details>
    </div>`;
}
function arena(state) {
    const { equation, domain } = state;
    const resolved = domain === 'complete';
    const n = notation();
    return `<section class="workspace" aria-label="Équation à résoudre">
    <details class="problem" id="problem"${problemOpen ? ' open' : ''}><summary>Énoncé et donnée initiale</summary>
      <p>${equationHTML(problem(level), n, 'time')} ${initialHTML(n, level.initial)} <span class="small">sur t ≥ 0</span></p>
    </details>
    <div class="arena ${flash}"><div class="arena-scroll" tabindex="0" aria-label="Équation active. Faire défiler horizontalement si nécessaire.">
    ${resolved ? `<div class="equation">${equationHTML(equation, n, domain)}</div>`
        : `<div class="equation"><div class="side" aria-label="Membre gauche">${side(equation, 'left', domain)}</div><span class="equal" aria-label="égale">=</span><div class="side" aria-label="Membre droit">${side(equation, 'right', domain)}</div></div>`}
    </div>
    ${!resolved ? `<div class="side-controls">
      ${actionButton('pick', 'Membre gauche', { value: 'left', className: selected.includes('left') ? 'tool selected' : 'tool' })}
      ${actionButton('pick', 'Membre droit', { value: 'right', className: selected.includes('right') ? 'tool selected' : 'tool' })}
      ${actionButton('multi', multi ? '✓ Sélection multiple' : 'Sélection multiple', { className: multi ? 'tool selected' : 'tool', disabled: domain !== 'laplace' })}
    </div>` : ''}</div>
    <div class="utility">
    ${actionButton('undo', 'Annuler', { disabled: !session().cursor })}
    ${actionButton('redo', 'Rétablir', { disabled: session().cursor === session().actions.length })}
    ${actionButton('hint', 'Indice', { disabled: resolved })}
    ${actionButton('formula', 'Formulaire')}
    ${actionButton('history', 'Étapes')}
    ${actionButton('restart', 'Rejouer', { disabled: !session().cursor })}
    </div>
    <p class="feedback ${mood}" role="status">${escape(message || (resolved ? 'Équation et condition initiale vérifiées exactement.' : level.description))}</p>
    </section>`;
}
function toolbar(state) {
    const { domain } = state;
    const primary = domain === 'time' ? actionButton('direct', 'Appliquer ℒ', { className: 'primary', title: labels.direct })
        : domain === 'laplace' ? actionButton('inverse', `Appliquer ${ILabel}`, { className: 'primary', title: labels.inverse })
            : actionButton('validate', 'Vérifier', { className: 'primary', title: labels.validate });
    return `<aside class="tools" aria-label="Outils de manipulation">
    <div class="global-section"><div class="tool-heading"><h2>Deux membres</h2></div><div class="global-tools">${globals.map(([op, symbol]) => actionButton('global', symbol, { value: op, title: labels[op], disabled: domain !== 'laplace' })).join('')}</div></div>
    ${primary}${domain === 'laplace' ? actionButton('swap', 'Échanger les membres', { className: 'quiet' }) : ''}${context(state)}</aside>`;
}
function result(state) {
    const n = notation();
    const index = levels.findIndex(item => item.id === level.id);
    const next = index >= 0 ? levels[index + 1] : undefined;
    return `<section class="result-card" aria-labelledby="result-title"><div><h2 id="result-title">Solution vérifiée</h2>
    <div class="equation-readout">${equationHTML(state.equation, n, state.domain)}</div>
    <p class="muted">${n.causal ? 'Prolongement causal de la solution sur t ≥ 0.' : 'Solution du problème de Cauchy sur t ≥ 0.'}</p>
    <p class="small">${session().hints} indice${session().hints === 1 ? '' : 's'} · ${session().errors} erreur${session().errors === 1 ? '' : 's'}</p>
    <div class="dialog-actions">${actionButton('writing', 'Voir la résolution', { className: 'primary' })}
    ${actionButton('verification', 'Vérification')}${next ? actionButton('level', 'Exercice suivant', { value: next.id }) : index < 0 ? actionButton('generate', 'Nouvel exercice') : actionButton('home', 'Premier ordre')}</div>
    </div><figure><canvas id="solution-chart" role="img" aria-label="Courbe de la solution"></canvas><figcaption>${initialHTML(n, level.initial)} · Courbe de la solution</figcaption></figure></section>`;
}
function game() {
    const state = current();
    const domains = ['Temps initial', 'Laplace', 'Retour au temps'];
    const active = state.domain === 'time' ? 0 : state.domain === 'laplace' ? 1 : 2;
    return `<section class="game" data-domain="${state.domain}">
    <div class="game-top"><div class="title-group">${actionButton('home', '‹', { className: 'quiet', title: 'Revenir aux exercices' })}<div><span class="level-code">${level.id}</span><h1 tabindex="-1">${level.title}</h1></div></div><span class="save-state">${saved ? '✓ Sauvegardé' : 'Non enregistré'}</span></div>
    <ol class="route" aria-label="Domaines de résolution">${domains.map((name, i) => `<li class="${i === active ? 'current' : i < active ? 'past' : ''}"${i === active ? ' aria-current="step"' : ''}>${name}</li>`).join('')}</ol>
    <div class="game-grid">${arena(state)}${state.domain !== 'complete' ? toolbar(state) : ''}</div>
    ${state.domain === 'complete' ? result(state) : ''}</section>`;
}
function render() {
    const scroller = app.querySelector('.arena-scroll');
    const scroll = scroller?.scrollLeft ?? 0;
    const active = document.activeElement;
    const action = active?.dataset.action;
    const value = active?.dataset.value;
    app.innerHTML = level ? game() : hero();
    const next = app.querySelector('.arena-scroll');
    if (next && !flash)
        next.scrollLeft = scroll;
    if (action)
        Array.from(app.querySelectorAll('button[data-action]'))
            .find(el => el.dataset.action === action && el.dataset.value === value)?.focus({ preventScroll: true });
    const problemDetails = app.querySelector('#problem');
    problemDetails?.addEventListener('toggle', () => { problemOpen = problemDetails.open; });
    const palette = app.querySelector('#palette');
    palette?.addEventListener('toggle', () => { paletteOpen = palette.open; });
    setPlots();
    flash = '';
}
function setPlots() {
    const hero = app.querySelector('#signal');
    if (hero)
        drawPlot(hero, undefined, [], false);
    const chart = app.querySelector('#solution-chart');
    if (chart && level)
        drawPlot(chart, level, oracle(level, current().equation.right).basis, notation().causal);
}
window.addEventListener('resize', setPlots);
function report(error, modal = false) {
    const text = functionLabel(error instanceof Error ? error.message : String(error), notation());
    session().errors++;
    store();
    mood = 'error';
    message = text;
    if (modal) {
        const target = body.querySelector('.dialog-error');
        if (target) {
            target.textContent = text;
            return;
        }
    }
    render();
}
function perform(action, modal = false) {
    try {
        const step = remember(level, session(), action);
        if (modal)
            dialog.close();
        resetUi();
        const op = action.kind;
        if (step.state.domain === 'complete' && !save.completed.includes(level.id))
            save.completed.push(level.id);
        const animation = {
            direct: 'domain', inverse: 'domain', add: 'mirror', subtract: 'mirror', move: 'mirror', multiply: 'scale', divide: 'scale', factor: 'factor',
        };
        flash = 'flash-' + (animation[op] ?? 'local');
        mood = 'success';
        message = explain(op, notation(), step.operand ? plain(step.operand, notation()) : '');
        if (op === 'substitute')
            message = `On remplace y(0) par ${level.initial}.`;
        store();
        sound(op === 'validate');
        render();
    }
    catch (error) {
        report(error, modal);
    }
}
function plain(e, n) {
    return tex(e, n).replace(/\\frac\{([^{}]*)\}\{([^{}]*)\}/g, '($1)/($2)').replaceAll('\\left', '').replaceAll('\\right', '').replaceAll('\\cdot ', '×').replaceAll('{', '').replaceAll('}', '').replaceAll('-', '−');
}
function pick(path) {
    if (armed) {
        selected = [path];
        inspected = path;
        const rule = armed;
        armed = undefined;
        useRule(rule);
        return;
    }
    if (multi && selected.length && parentOf(selected[0]) === parentOf(path) && parentOf(path)) {
        selected = selected.includes(path) ? selected.filter(value => value !== path) : [...selected, path];
    }
    else {
        selected = !multi && selected[0] === path && selected.length === 1 ? [] : [path];
    }
    inspected = selected.includes(path) ? path : selected.at(-1);
    render();
}
function bindMathKeys(fieldQuery = '.math-field') {
    let focused = body.querySelector(fieldQuery);
    body.querySelectorAll(fieldQuery).forEach(input => input.onfocus = () => { focused = input; });
    body.querySelectorAll('[data-key]').forEach(button => button.onclick = () => {
        if (!focused)
            return;
        const cursor = focused.selectionStart ?? focused.value.length;
        focused.setRangeText(button.dataset.key, cursor, focused.selectionEnd ?? cursor, 'end');
        focused.focus();
    });
}
function keys(values) {
    return `<div class="context-buttons" aria-label="Clavier mathématique">${values.map(value => `<button type="button" data-key="${escape(value)}">${escape(value)}</button>`).join('')}</div>`;
}
function useRule(rule) {
    if (armed === rule && !selected.length) {
        armed = undefined;
        render();
        return;
    }
    if (!selected.length) {
        armed = rule;
        render();
        return;
    }
    const paths = [...selected];
    const state = current();
    const node = at(state.equation, paths[0]);
    const n = notation();
    try {
        if (rule === 'split' && paths.length === 1) {
            const workshop = fractionForWorkshop(node, level);
            const fields = workshop.factors.map((_, index) => {
                const name = String.fromCharCode(65 + index);
                return `<label class="field">${name} <input class="math-field" name="${name.toLowerCase()}" maxlength="40" autocomplete="off" placeholder="Entier ou fraction" required></label>`;
            });
            open(labels.split, `<p>Saisis les coefficients exacts de la décomposition. Un terme absent a pour coefficient 0.</p>
        <div class="equation-readout">${workshopHTML(node, workshop.factors, n)}</div>
        <form id="workshop">${fields.join('')}
        ${keys(['−', '/'])}<details><summary>Méthode d’identification</summary><p>Mets le membre droit au même dénominateur, puis compare les numérateurs. Si un facteur est répété, compare aussi les coefficients des puissances restantes.</p></details>
        <p class="dialog-error" role="alert"></p><button class="primary" type="submit">Appliquer les coefficients</button></form>`);
            bindMathKeys();
            body.querySelector('form').onsubmit = event => {
                event.preventDefault();
                const data = new FormData(event.currentTarget);
                perform({ kind: rule, paths, values: [...data.values()].map(String) }, true);
            };
            return;
        }
        if (rule === 'identify' && paths.length === 1 && node.kind === 'I' && !isC(node.child, 0)) {
            const repeated = inverseModel(node.child).order > 1;
            const model = repeated ? 'Détermine l’exposant a et le degré k de la puissance tᵏ dans l’original.' : `Détermine l’exposant a dans eᵃᵗ${n.causal ? 'U(t)' : ''}. Pour l’original constant, saisis 0.`;
            open(labels.identify, `<div class="equation-readout">${math(node, n)}</div><p>${model}</p>
        <form><label class="field">a <input class="math-field" name="value" maxlength="40" autocomplete="off" required></label>
        ${repeated ? '<label class="field">k <input name="degree" inputmode="numeric" maxlength="2" autocomplete="off" required></label>' : ''}
        ${keys(['−', '/'])}<p class="dialog-error" role="alert"></p><button class="primary">Identifier</button></form>`);
            bindMathKeys();
            body.querySelector('form').onsubmit = event => {
                event.preventDefault();
                const data = new FormData(event.currentTarget);
                perform({ kind: rule, paths, values: [...data.values()].map(String) }, true);
            };
            return;
        }
        perform({ kind: rule, paths });
    }
    catch (error) {
        report(error);
    }
}
function useGlobal(op) {
    const state = current();
    const n = notation();
    const paths = selected.filter(path => {
        try {
            return op === 'add' || op === 'subtract' || independent(affine(at(state.equation, path)));
        }
        catch {
            return false;
        }
    });
    open(labels[op], `<p>Choisis un bloc sélectionné ou saisis l’expression à appliquer de façon identique aux deux membres.</p>
    ${paths.length ? `<div class="context-buttons">${paths.map(path => `<button type="button" data-operand="${path}" title="Utiliser ce bloc">${math(at(state.equation, path), n)}</button>`).join('')}</div>` : ''}
    <form><label class="field">Expression <input name="operand" class="math-field" maxlength="100" placeholder="p. ex. ${n.variable}+2" spellcheck="false" autocomplete="off" required></label>
    ${keys([n.variable, 'Y', '−', '+', '/', '(', ')', '²', '×'])}
    <p class="dialog-error" role="alert"></p><button class="primary">Appliquer aux deux membres</button></form>`);
    bindMathKeys();
    body.querySelectorAll('[data-operand]').forEach(button => button.onclick = () => perform({ kind: op, source: button.dataset.operand }, true));
    body.querySelector('form').onsubmit = event => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        perform({ kind: op, input: String(data.get('operand')), variable: n.variable }, true);
    };
}
function formula() {
    const n = notation();
    const v = n.variable;
    const rules = [
        ['Constante', equationHTML({ left: L(C(1)), right: frac(C(1), S) }, n, 'laplace'), `Plus généralement, la transformée d’une constante c vaut c/${v}.`],
        ['Exponentielle', equationHTML({ left: L(E(q(-2))), right: frac(C(1), poleFactor(q(-2))) }, n, 'laplace'), `Pour eᵃᵗ, le dénominateur est ${v} − a. La formule inverse se lit de droite à gauche.`],
        ['Rampe', equationHTML({ left: L(T), right: frac(C(1), pow(S, 2)) }, n, 'laplace'), 'Le pôle en zéro est double.'],
        ['Pôle répété', equationHTML({ left: L(product(T, E(q(-2)))), right: frac(C(1), pow(poleFactor(q(-2)), 2)) }, n, 'laplace'), `En général, 1/(${v} − a)ᵐ a pour original tᵐ⁻¹eᵃᵗ/(m−1)! sur t ≥ 0.`],
        ['Inconnue', equationHTML({ left: L(y), right: Y }, n, 'laplace'), 'Cette égalité définit le symbole de l’inconnue transformée.'],
        ['Dérivée', equationHTML({ left: L(derivative), right: sum(product(S, Y), product(C(-1), initial)) }, n, 'laplace'), 'La valeur initiale est prise à droite. On transforme la dérivée de y sur le demi-axe positif.'],
        ['Linéarité', '', 'Sépare les termes d’une somme et sors les coefficients constants. La règle vaut aussi pour la transformée inverse.'],
        ['Éléments simples', '', 'Pour chaque pôle d’ordre m, prévois une fraction pour chacune des puissances du facteur, de 1 à m. Identifie les numérateurs après mise au même dénominateur.'],
    ];
    open('Formulaire', `<p>Sur le demi-axe positif, la transformée unilatérale est ${integralMarkup(n)}. Pour une fonction continue par morceaux et d’ordre exponentiel, elle existe lorsque Re(${v}) est assez grand.</p>
    ${n.causal ? '<p class="muted">U(t) indique le prolongement par zéro. En particulier, y′(t)U(t) désigne le prolongement de la dérivée classique.</p>' : ''}
    <ul class="formula-list">${rules.map(([title, expression, desc]) => `<li><strong>${title}</strong>${expression ? `<div class="equation-readout">${expression}</div>` : ''}<p class="muted">${desc}</p></li>`).join('')}</ul>`);
}
function integralMarkup(n) {
    return `<math><mrow><mi>ℒ</mi><mo>(</mo><mi>f</mi><mo>(</mo><mi>t</mi><mo>)</mo>${n.causal ? '<mi>U</mi><mo>(</mo><mi>t</mi><mo>)</mo>' : ''}<mo>)</mo><mo>=</mo><msubsup><mo>∫</mo><mn>0</mn><mi>∞</mi></msubsup><mi>f</mi><mo>(</mo><mi>t</mi><mo>)</mo><msup><mi>e</mi><mrow><mo>−</mo><mi>${n.variable}</mi><mi>t</mi></mrow></msup><mi mathvariant="normal">d</mi><mi>t</mi></mrow></math>`;
}
function settings() {
    const n = notation();
    open('Options', `<label class="field">Variable de Laplace <select id="variable"><option value="s"${n.variable === 's' ? ' selected' : ''}>s</option><option value="p"${n.variable === 'p' ? ' selected' : ''}>p</option></select></label>
    <label class="toggle"><input id="causal" type="checkbox"${n.causal ? ' checked' : ''}> Afficher explicitement l’échelon unité U(t)</label>
    <label class="toggle"><input id="sound" type="checkbox"${save.sound ? ' checked' : ''}> Jouer les bruitages</label>
    <p class="muted">La notation s’applique à l’équation, au formulaire et à la rédaction.</p>`);
    body.onchange = event => {
        const target = event.target;
        if (target.id === 'variable')
            save.notation = { ...save.notation, variable: target.value === 'p' ? 'p' : 's' };
        if (target.id === 'causal' && target instanceof HTMLInputElement)
            save.notation = { ...save.notation, causal: target.checked };
        if (target.id === 'sound' && target instanceof HTMLInputElement) {
            save.sound = target.checked;
            sound();
        }
        message = '';
        store();
        render();
    };
}
function showHistory(writing = false) {
    const n = notation();
    const data = session();
    const snapshot = data.steps.slice(0, data.cursor);
    const title = writing ? 'Résolution rédigée' : 'Étapes de résolution';
    const stepText = (step) => {
        if (step.action.kind === 'substitute')
            return `On remplace y(0) par ${level.initial} dans l’expression choisie.`;
        if (step.action.kind === 'split' && 'values' in step.action && step.action.values) {
            const entries = step.action.values.map((value, i) => `${String.fromCharCode(65 + i)} = ${value.trim()}`);
            return 'On identifie les coefficients de la décomposition. ' + entries.join(', ') + '.';
        }
        return explain(step.action.kind, n, step.operand ? plain(step.operand, n) : '');
    };
    const problemText = `On résout l’équation sur t ≥ 0 avec y(0) = ${level.initial}.`;
    open(title, `<p>${problemText}</p><div class="equation-readout">${equationHTML(problem(level), n, 'time')}</div>
    ${snapshot.length ? `<ol class="history">${snapshot.map(step => `<li>
      <p>${escape(stepText(step))}</p>
      ${step.intermediate ? `<details${writing ? '' : ' open'}><summary>Avant réduction</summary><div class="equation-readout">${equationHTML(step.intermediate, n, step.state.domain)}</div></details>` : ''}
      ${step.action.kind === 'validate' ? '' : `<div class="equation-readout">${equationHTML(step.state.equation, n, step.state.domain)}</div>`}
      </li>`).join('')}</ol>` : '<p class="muted">Les transformations effectuées apparaîtront ici.</p>'}
    ${snapshot.length ? '<div class="dialog-actions"><button type="button" id="copy-tex">Copier en LaTeX</button><button type="button" id="get-tex">Télécharger le fragment LaTeX</button><button type="button" id="print">Imprimer</button></div>' : ''}`);
    const fragment = () => {
        const equation = (e, d) => `\\[\n${equationTeX(e, n, d)}\n\\]`;
        const sentence = (s) => s.replaceAll('≥', 'au moins').replaceAll('−', '-').replaceAll('×', '*').replaceAll('_', '\\_');
        const introduction = `On résout sur $t\\geq0$ avec $y(0)=${level.initial}$.`;
        return [introduction, equation(problem(level), 'time'), ...snapshot.flatMap(step => [
                sentence(stepText(step)), ...(step.intermediate ? [equation(step.intermediate, step.state.domain)] : []),
                ...(step.action.kind === 'validate' ? [] : [equation(step.state.equation, step.state.domain)]),
            ])].join('\n\n') + '\n';
    };
    const copy = body.querySelector('#copy-tex');
    if (copy)
        copy.onclick = async () => {
            try {
                await navigator.clipboard.writeText(fragment());
                copy.textContent = 'Copié';
            }
            catch {
                copy.textContent = 'Copie indisponible';
            }
        };
    const download = body.querySelector('#get-tex');
    if (download)
        download.onclick = () => {
            const url = URL.createObjectURL(new Blob([fragment()], { type: 'text/plain;charset=utf-8' }));
            const anchor = document.createElement('a');
            anchor.download = `Laplace-Breaker-${level.id}.tex`;
            anchor.href = url;
            anchor.click();
            window.setTimeout(() => URL.revokeObjectURL(url), 1000);
        };
    const print = body.querySelector('#print');
    if (print)
        print.onclick = () => window.print();
}
function verification() {
    const n = notation();
    const root = oracle(level, current().equation.right);
    const derivativeExpression = expressionForTime(root.derivative);
    const tested = {
        left: sum(product(C(level.a), derivativeExpression), product(C(level.b), current().equation.right)),
        right: problem(level).right,
    };
    open('Vérification', `<p>Sur t ≥ 0, on dérive la solution puis on la substitue dans l’équation différentielle.</p>
    <div class="equation-readout">${equationHTML({ left: derivative, right: derivativeExpression }, n, 'time')}</div>
    <div class="equation-readout">${equationHTML(tested, n, 'time')}</div>
    <p>La valeur en zéro est ${initialHTML(n, level.initial)}. Chaque terme contenant une puissance positive de t s’annule en zéro.</p>`);
}
function generate() {
    open('Exercice aléatoire', `<form><label class="field">Type de second membre
    <select name="family">${Object.entries(families).map(([id, title]) => `<option value="${id}">${title}</option>`).join('')}</select>
    </label><button class="primary" type="submit">Générer</button></form>`);
    body.querySelector('form').onsubmit = event => {
        event.preventDefault();
        const family = new FormData(event.currentTarget).get('family');
        const seed = crypto.getRandomValues(new Uint32Array(1))[0];
        dialog.close();
        visit(generatedLevel(family, seed));
    };
}
function readyToInvert(e) {
    const [, term] = splitSign(e);
    if (isC(term, 0))
        return true;
    if (term.kind !== 'fraction' || term.top.kind !== 'q')
        return false;
    try {
        inverseModel(frac(C(1), term.bottom));
        return true;
    }
    catch {
        return false;
    }
}
function hint() {
    const state = current();
    const { equation } = state;
    const n = notation();
    const paths = [];
    function walk(node, path) {
        paths.push([path, node]);
        children(node).forEach((child, i) => walk(child, `${path}.${i}`));
    }
    walk(equation.left, 'left');
    walk(equation.right, 'right');
    let path;
    let text = '';
    let detail = '';
    if (state.domain === 'time')
        text = 'Applique la transformée directe aux deux membres.';
    else if (state.domain === 'laplace') {
        const transformed = paths.find(([, e]) => e.kind === 'L');
        const condition = paths.find(([, e]) => e.kind === 'initial');
        if (transformed) {
            const [target, e] = transformed;
            path = target;
            if (e.kind === 'L' && e.child.kind === 'sum') {
                text = 'Utilise la linéarité pour traiter les termes séparément.';
                detail = 'Sélectionne la transformée qui contient une somme, puis Scinder la somme.';
            }
            else if (e.kind === 'L' && e.child.kind === 'product') {
                text = 'Un coefficient constant peut sortir de la transformée.';
                detail = 'Sélectionne la transformée qui contient le produit, puis Sortir le coefficient.';
            }
            else {
                text = 'Utilise la formule directe adaptée au bloc.';
                detail = 'Sélectionne la transformée, puis Calculer.';
            }
        }
        else if (condition) {
            path = condition[0];
            text = 'Injecte la donnée initiale de l’énoncé.';
            detail = 'Ouvre les sous-expressions du bloc contenant y(0), puis sélectionne y(0) et Remplacer y(0).';
        }
        else if (equation.left.kind === 'Y') {
            if (terms(equation.right).every(readyToInvert)) {
                text = 'Applique la transformée inverse aux deux membres.';
            }
            else {
                try {
                    const { slots } = fractionForWorkshop(equation.right, level);
                    const repeated = slots.some(slot => slot.order > 1);
                    text = repeated ? 'Le dénominateur contient un pôle répété.' : 'Le dénominateur contient plusieurs pôles simples.';
                    detail = `Réduis le membre droit, puis ouvre l’atelier Éléments simples et saisis les ${slots.length} coefficients.`;
                    path = 'right';
                }
                catch {
                    text = 'Prépare les formes usuelles avant de revenir dans le domaine temporel.';
                    detail = 'Sélectionne le membre droit et réduis la fraction avant d’appliquer la transformée inverse.';
                }
            }
        }
        else {
            const can = (rule, path) => {
                try {
                    apply(level, state, { kind: rule, paths: [path] });
                    return true;
                }
                catch {
                    return false;
                }
            };
            const left = equation.left;
            const A = affine(left);
            const B = affine(equation.right);
            const constant = left.kind === 'sum' ? left.terms.findIndex(term => independent(affine(term))) : -1;
            if (constant >= 0 && !independent(A)) {
                path = `left.${constant}`;
                text = 'Regroupe les termes indépendants de Y dans le membre droit.';
                detail = 'Sélectionne le terme à déplacer et utilise Transposer, ou ajoute son opposé aux deux membres.';
            }
            else if (independent(A) && !independent(B)) {
                text = 'L’inconnue a été regroupée dans le membre droit.';
                detail = 'Utilise Échanger les membres pour poursuivre l’isolement.';
            }
            else if (!independent(B)) {
                path = 'right';
                text = 'Regroupe les termes en Y dans un seul membre.';
                detail = 'Soustrais le terme en Y du membre droit aux deux membres.';
            }
            else if (can('factor', 'left')) {
                path = 'left';
                text = 'Les termes de gauche ont l’inconnue transformée comme facteur commun.';
                detail = 'Sélectionne le membre gauche, puis Factoriser par Y.';
            }
            else if (left.kind === 'product' && left.terms.at(-1)?.kind === 'Y' && !A.b.n.some(c => c.n)) {
                path = 'left';
                text = 'Divise les deux membres par le coefficient de l’inconnue.';
                detail = 'Sélectionne le facteur dans Membre gauche ou saisis-le dans l’opération ÷.';
            }
            else {
                path = 'left';
                text = 'Réorganise le membre gauche pour isoler l’inconnue.';
                detail = 'Réduis ou distribue le membre gauche, puis divise par le coefficient de Y.';
            }
        }
    }
    else {
        const pending = paths.find(([, e]) => e.kind === 'I');
        if (!pending)
            text = 'Vérifie la solution dans l’équation et la condition initiale.';
        else if (pending[1].kind === 'I') {
            path = pending[0];
            const expr = pending[1].child;
            if (expr.kind === 'sum') {
                text = 'Scinde la transformée inverse de la somme.';
                detail = 'Sélectionne le bloc de transformée inverse et choisis Scinder la somme.';
            }
            else if (expr.kind === 'fraction' && expr.top.kind === 'q' && !isC(expr.top, 1)) {
                text = 'Ramène le numérateur à 1 en sortant le coefficient.';
                detail = 'Choisis Sortir le coefficient sur le bloc de transformée inverse.';
            }
            else if (readyToInvert(expr)) {
                text = 'Compare la fraction à 1/(s−a)ᵐ pour retrouver l’original.';
                detail = 'Sélectionne la transformée inverse, puis Identifier l’original.';
            }
            else {
                text = 'L’original n’est pas encore sous une forme usuelle.';
                detail = 'Réduis la fraction dans la transformée. Si plusieurs pôles subsistent, applique Éléments simples à la fraction dans la transformée.';
            }
        }
    }
    session().hints++;
    ++hintDepth;
    message = functionLabel(hintDepth > 1 && detail ? detail : text, n);
    suggested = hintDepth > 1 ? path : undefined;
    mood = '';
    store();
    render();
}
function restart() {
    open('Rejouer cet exercice ?', '<p>L’équation reviendra à son état initial. Les réussites déjà acquises seront conservées.</p><div class="dialog-actions"><button type="button" id="confirm-restart" class="primary">Rejouer</button><button type="button" id="cancel-restart">Annuler</button></div>');
    body.querySelector('#confirm-restart').onclick = () => {
        save.sessions[level.id] = fresh();
        dialog.close();
        visit(level);
    };
    body.querySelector('#cancel-restart').onclick = () => dialog.close();
}
app.addEventListener('click', event => {
    const button = event.target.closest('button[data-action]');
    if (!button)
        return;
    const { action, value } = button.dataset;
    switch (action) {
        case 'home':
            visit(undefined);
            break;
        case 'level':
            visit(findLevel(value));
            break;
        case 'generate':
            generate();
            break;
        case 'formula':
            formula();
            break;
        case 'pick':
            pick(value);
            break;
        case 'multi':
            multi = !multi;
            if (!multi)
                selected = selected.slice(-1);
            render();
            break;
        case 'rule':
            useRule(value);
            break;
        case 'global':
            useGlobal(value);
            break;
        case 'clear':
            armed = undefined;
            render();
            break;
        case 'direct':
        case 'inverse':
        case 'validate':
        case 'swap':
            perform({ kind: action });
            break;
        case 'undo':
        case 'redo':
            session().cursor += action === 'undo' ? -1 : 1;
            resetUi();
            message = action === 'undo' ? 'Étape annulée.' : 'Étape rétablie.';
            store();
            render();
            break;
        case 'hint':
            hint();
            break;
        case 'history':
            showHistory();
            break;
        case 'writing':
            showHistory(true);
            break;
        case 'verification':
            verification();
            break;
        case 'restart':
            restart();
            break;
    }
});
document.querySelector('#home').onclick = () => visit(undefined);
document.querySelector('#settings').onclick = settings;
function installHelp() {
    const agent = navigator.userAgent;
    const ios = /iPhone|iPad|iPod/.test(agent) || navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;
    let instructions;
    if (ios) {
        instructions = '<p>Dans Safari, touche <strong>Partager</strong>, puis <strong>Sur l’écran d’accueil</strong>. Si l’option apparaît, laisse <strong>Ouvrir comme app web</strong> activé, puis touche <strong>Ajouter</strong>.</p>';
    }
    else if (/Android/.test(agent)) {
        instructions = '<p>Dans Chrome, ouvre le menu <strong>⋮</strong>, puis <strong>Ajouter à l’écran d’accueil</strong> et <strong>Installer</strong>.</p>';
    }
    else {
        instructions = `${navigator.platform.includes('Mac') ? '<p>Dans Safari sur macOS Sonoma 14 ou ultérieur, choisis <strong>Fichier</strong>, puis <strong>Ajouter au Dock</strong>.</p>' : ''}
      <p>Dans Chrome, ouvre le menu <strong>⋮</strong>, puis <strong>Caster, enregistrer et partager</strong> et <strong>Installer la page en tant qu’appli</strong>.</p>`;
    }
    open('Installer Laplace Breaker', `${instructions}
    <p>Depuis un navigateur intégré, copie l’adresse et ouvre-la directement dans Safari ou Chrome.</p>
    <label class="field">Adresse du jeu <input type="url" id="install-address" readonly value="${escape(new URL('./', location.href).href)}"></label>
    <button id="copy-install-address" class="primary" type="button">Copier l’adresse</button>`);
    const address = body.querySelector('#install-address');
    const button = body.querySelector('#copy-install-address');
    button.onclick = async () => {
        try {
            await navigator.clipboard.writeText(address.value);
            button.textContent = 'Adresse copiée';
        }
        catch {
            address.focus();
            address.select();
        }
    };
}
initPwa({
    save: store, status: notice,
    installHelp,
});
const fromHash = () => findLevel(location.hash.slice(1));
window.addEventListener('hashchange', () => visit(fromHash()));
if (fromHash())
    visit(fromHash());
else
    render();
if (loaded.recovered)
    notice('Une partie de la sauvegarde a été restaurée jusqu’à la dernière étape valide.');
