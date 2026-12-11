import { checkTransformBlock, selectTransformBlock, startTransformWorkshop, transformWorkshopDone, rewriteTransformWorkshop, undoTransformWorkshop, applyWorkshopDecomposition, workshopDecomposition, } from './training-workshop.js';
import { transformTraining, trainingCount, trainingQuestion, verifyTransform } from './training.js';
import { containsDelay, spectralConstant, hasSpectralOffset, timeSineSpectrum } from './spectrum.js';
import { startDecomposition } from './decomposition.js';
import { mountWorkshop } from './workshop.js';
import { bindDrag } from './drag.js';
import { derivativeFormula } from './construction.js';
import { trigInverse } from './fractions.js';
import { challengeFor, lessons } from './academy.js';
import { modeLabels, modeDescription, record, skillLabels, validMode } from './mastery.js';
import { labDefaults, labID, readLabID, resolveLab } from './lab.js';
import { academy, laboratory, nav, progress, sectionOf } from './portal.js';
import { q } from './exact.js';
import { C, S, T, Y, y, negative, E, L, I, derivative, derivative2, pow, trig, delay, isDerivative, affine, independent, at, replace, parentOf, sideOf, children, contains, frac, isC, poleFactor, product, splitSign, sum, terms, } from './expression.js';
import { campaignLevels, worlds, isBoss, problem, findLevel } from './content.js';
import { labels, apply, oracle, fractionForWorkshop, inverseModel } from './engine.js';
import { load, remember, stateOf, fresh, persist, awardStars } from './save.js';
import { math, tex, escape, playMath, equationHTML, equationTeX, yLabel, ILabel, initialHTML, explain, functionLabel } from './render.js';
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
let section = 'campaign';
let transformDirection = 'direct';
let transformIndex = 0;
let transformWork;
let labSettings = { ...labDefaults, mode: save.mode, hints: save.mode !== 'expert' };
let selected = [];
let inspected;
let armed;
let suggested;
let hintDepth = 0;
let message = '';
let mood = '';
let flash = '';
let paletteOpen = false;
let problemOpen = true;
const toolPanels = { block: 'Bloc', equation: 'Deux membres', game: 'Partie' };
let toolPanel = 'block';
let saved = true;
let noticeTimer = 0;
let audio;
const session = () => save.sessions[level.id] ??= fresh();
const current = () => stateOf(level, session());
const notation = () => save.notation;
const mode = () => level?.lab?.settings.mode ?? save.mode;
const hasFormula = () => level?.lab?.settings.formula ?? true;
const hasHints = () => level?.lab?.settings.hints ?? mode() !== 'expert';
const assisted = () => mode() === 'guided' && hasHints() || session().hints > 0;
const generated = (id) => /^G[12]-/.test(id);
const localOps = ['linearity', 'scalar', 'evaluate', 'substitute', 'simplify', 'expand', 'factor', 'split', 'identify', 'reorder', 'move', 'common', 'factor-poles', 'cancel-factor', 'complete-square', 'center-numerator', 'translate'];
const short = { factor: 'Factoriser par Y', split: 'Éléments simples', identify: 'Identifier l’original', evaluate: 'Calculer', substitute: 'Remplacer', move: 'Transposer', linearity: 'Scinder la somme', scalar: 'Sortir le coefficient' };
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
    body.onchange = null;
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
    armed = undefined;
    suggested = undefined;
    hintDepth = 0;
    message = '';
    mood = '';
    flash = '';
}
function visit(next) {
    level = next;
    section = 'campaign';
    save.current = next?.id ?? '';
    if (next) {
        session();
        const recentGenerated = Object.keys(save.sessions).filter(id => generated(id) && id !== next.id);
        for (const id of recentGenerated.slice(0, Math.max(0, recentGenerated.length - (generated(next.id) ? 11 : 12)))) {
            delete save.sessions[id];
            delete save.stars[id];
            save.completed = save.completed.filter(item => item !== id);
        }
    }
    resetUi();
    problemOpen = true;
    toolPanel = 'block';
    paletteOpen = false;
    history.replaceState(null, '', next ? '#' + next.id : location.pathname + location.search);
    store();
    render();
    window.scrollTo(0, 0);
    app.querySelector('h1')?.focus({ preventScroll: true });
}
function showSection(next) {
    level = undefined;
    section = next;
    save.current = '';
    resetUi();
    history.replaceState(null, '', '#' + next);
    store();
    render();
    window.scrollTo(0, 0);
    app.querySelector('h1')?.focus({ preventScroll: true });
}
function hero() {
    const previousID = Object.keys(save.sessions).reverse().find(id => save.sessions[id].cursor &&
        save.sessions[id].steps[save.sessions[id].cursor - 1]?.state.domain !== 'complete');
    const previous = findLevel(previousID);
    const target = previous ?? campaignLevels.find(item => !save.completed.includes(item.id)) ?? campaignLevels[0];
    const n = notation();
    return `<section class="hero">
    <div><h1>Laplace Breaker</h1><p>Transforme une équation différentielle, isole l’inconnue et retrouve la solution en manipulant les expressions.</p>
    <div class="hero-actions"><a class="training-entry" href="#transforms">Calculer des transformées</a>${actionButton('level', previous ? 'Reprendre ' + (generated(target.id) ? 'l’exercice généré' : target.id) : 'Commencer ' + target.id, { value: target.id, className: 'primary' })}${actionButton('formula', 'Formulaire', { className: 'quiet' })}${actionButton('generate', 'Ouvrir le laboratoire')}</div></div>
    <div class="hero-art" aria-hidden="true"><div class="math-strip">${math(L(E(q(-2))), n)}<span>=</span>${math(frac(C(1), poleFactor(q(-2))), n)}</div><canvas id="signal"></canvas></div>
    </section>
    ${worlds.map(campaign).join('')}`;
}
function starsMarkup(score) {
    return `<span class="stars" role="img" aria-label="${score} sur 3 étoiles">${'★'.repeat(score)}<span aria-hidden="true">${'☆'.repeat(3 - score)}</span></span>`;
}
function campaign(world) {
    const n = notation();
    return `<section class="campaign-section" aria-labelledby="${world.id}">
    <div class="heading-row"><h2 id="${world.id}">${world.title}</h2><span class="muted small">${world.exercises.filter(item => save.completed.includes(item.id)).length} / ${world.exercises.length} résolus</span></div>
    <div class="levels">${world.exercises.map(item => {
        const boss = isBoss(item);
        const score = save.stars[item.id];
        return actionButton('level', `<span class="card-top"><span>${boss ? 'Défi de synthèse' : item.id}</span>
        ${score ? starsMarkup(score) : save.sessions[item.id]?.cursor ? '<span class="card-state small">En cours</span>' : ''}</span>
        <span class="card-title">${item.title}</span><span>${equationHTML(problem(item), n, 'time')}</span>`, { value: item.id, className: boss ? 'level-card boss-card' : 'level-card' });
    }).join('')}</div></section>`;
}
function token(e, path, unsigned = false, causal = false, fractionTerm = false) {
    const active = selected.includes(path);
    return `<button type="button" class="math-token${fractionTerm ? ' fraction-term' : ''}${active ? ' selected' : ''}${suggested === path ? ' hint-target' : ''}" data-action="pick" data-value="${path}" aria-pressed="${active}" aria-label="${escape(tex(e, notation()).replaceAll('\\left', '').replaceAll('\\right', ''))}">${playMath(e, notation(), path, { selected, unsigned, causal })}</button>`;
}
function side(eq, sideName, domain) {
    const expr = eq[sideName];
    if (sideName === 'left' && (domain === 'inverse' || domain === 'complete')) {
        return `<span class="math-token">${yLabel(notation(), domain)}</span>`;
    }
    if (sideName === 'right' && domain === 'inverse' && !contains(expr, 'I')) {
        return token(expr, sideName, false, true);
    }
    return terms(expr).map((term, i) => {
        const [minus] = splitSign(term);
        const fractionTerm = expr.kind === 'sum' && term.kind === 'fraction';
        const separatedMinus = i > 0 && minus;
        const path = expr.kind === 'sum' ? `${sideName}.${i}` : sideName;
        const sign = separatedMinus
            ? `<button type="button" class="operator-sign" data-term-sign="${path}" aria-label="Sélectionner le terme négatif" aria-pressed="${selected.includes(path)}">−</button>`
            : i ? '<span class="operator-sign" aria-hidden="true">+</span>' : '';
        return `<span class="addend">${sign}${token(term, path, separatedMinus, domain === 'inverse' && !contains(term, 'I'), fractionTerm)}</span>`;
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
        else if (x.child.kind === 'delayS')
            list.push('translate');
        else if (x.child.kind === 'fraction' && x.child.top.kind === 'q' && !isC(x.child.top, 1))
            list.push('scalar', 'identify');
        else
            list.push('identify');
    }
    else if (children(x).length) {
        const ready = !contains(x, 'L', 'initial', 'initialSlope', 'I');
        if (ready) {
            list.push('simplify');
            if (x.kind === 'sum')
                list.push('factor', 'reorder');
            if (x.kind === 'product' && x.terms.some(e => e.kind === 'sum') || x.kind === 'fraction' && x.top.kind === 'sum'
                || x.kind === 'delayS' && x.child.kind === 'sum')
                list.push('expand');
            const algebraic = state.domain === 'laplace' || !contains(x, 't', 'exp', 'sin', 'cos') && path.split('.').slice(0, -1)
                .some((_, i, parts) => at(state.equation, parts.slice(0, i + 1).join('.')).kind === 'I');
            if (algebraic && x.kind === 'sum' && contains(x, 'fraction') && !containsDelay(x))
                list.push('common');
            if (algebraic && x.kind === 'fraction' && !containsDelay(x))
                list.push('split', 'factor-poles', 'cancel-factor');
            else if (algebraic && contains(x, 'power') && !contains(x, 'Y'))
                list.push('factor-poles');
            if (algebraic && !contains(x, 'Y')) {
                try {
                    apply(level, state, { kind: 'complete-square', paths: [path] });
                    list.push('complete-square');
                }
                catch { /* Forme indisponible. */ }
            }
        }
        else if (x.kind === 'product' && x.terms.some(term => term.kind === 'sum'))
            list.push('expand');
    }
    const fraction = centerNumeratorPath(state.equation, path);
    if (fraction && (state.domain === 'laplace' || state.domain === 'inverse')) {
        try {
            apply(level, state, { kind: 'center-numerator', paths: [fraction] });
            list.push('center-numerator');
        }
        catch { /* Forme indisponible. */ }
    }
    if (initialConditionPath(state.equation, path))
        list.push('substitute');
    if (scalarOwner(state.equation, path))
        list.push('scalar');
    if (state.domain === 'laplace') {
        const parent = parentOf(path);
        if (parent === sideOf(path) && state.equation[parent].kind === 'sum')
            list.push('move');
        if (parent && at(state.equation, parent).kind === 'product') {
            try {
                apply(level, state, { kind: 'transfer-factor', paths: [path] });
                list.push('transfer-factor');
            }
            catch { /* Facteur indisponible. */ }
        }
        const outer = parent && parentOf(parent);
        if (outer && at(state.equation, outer).kind === 'L' && at(state.equation, parent).kind === 'sum')
            list.push('split-term');
    }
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
    return `<div class="context" data-inspected="${path ?? ''}"><div class="tool-heading"><h2>Sur un bloc</h2></div><p class="muted">${text}</p>
    <div class="context-buttons">${mode() === 'expert' ? '' : choices(state).map(op).join('')}</div>
    ${path ? `<div class="children" aria-label="Sous-expressions">${(parentOf(path) ? actionButton('pick', 'Bloc parent', { value: parentOf(path), className: 'quiet' }) : '')}
       ${parts.map((e, i) => actionButton('pick', math(e, notation()), { value: `${path}.${i}`, className: suggested === `${path}.${i}` ? 'hint-target' : '', title: x?.kind === 'fraction' ? (i ? 'Dénominateur' : 'Numérateur') : undefined })).join('')}</div>` : ''}
    ${armed ? actionButton('clear', 'Annuler la sélection de l’opération', { className: 'quiet' }) : ''}
    <details id="palette"${paletteOpen || mode() === 'expert' ? ' open' : ''}><summary>Toutes les règles locales</summary><div class="palette">${localOps.map(op).join('')}</div></details>
    </div>`;
}
function conditions(n) {
    return initialHTML(n, level.initial) + (level.second ? ' · ' + initialHTML(n, level.second.velocity, true) : '');
}
function conditionText() {
    return `y(0) = ${level.initial}` + (level.second ? ` et y′(0) = ${level.second.velocity}` : '');
}
function problemStatement(n) {
    return `${level.context ? `<p>${escape(level.context)}</p>` : ''}
    <p>${equationHTML(problem(level), n, 'time')} ${conditions(n)} <span class="small">sur t ≥ 0</span></p>`;
}
function arena(state) {
    const { equation, domain } = state;
    const resolved = domain === 'complete';
    const n = notation();
    return `<section class="workspace" aria-label="Équation à résoudre">
    <details class="problem" id="problem"${problemOpen ? ' open' : ''}><summary>Énoncé et conditions initiales</summary>
      ${problemStatement(n)}
    </details>
    <div class="arena ${flash}"><div class="arena-scroll" tabindex="0" aria-label="Équation active. Faire défiler horizontalement si nécessaire.">
    ${resolved ? `<div class="equation">${equationHTML(equation, n, domain)}</div>`
        : `<div class="equation play-equation"><div class="side" aria-label="Membre gauche">${side(equation, 'left', domain)}</div><span class="equal" aria-label="égale">=</span><div class="side" aria-label="Membre droit">${side(equation, 'right', domain)}</div></div>`}
    </div>
    ${!resolved ? `<div class="side-controls">
      ${actionButton('pick', 'Membre gauche', { value: 'left', className: selected.includes('left') ? 'tool selected' : 'tool' })}
      ${actionButton('pick', 'Membre droit', { value: 'right', className: selected.includes('right') ? 'tool selected' : 'tool' })}
    </div><p class="drag-caption" role="status"></p>` : ''}</div>
    <div class="utility" id="game-utility">
    ${actionButton('undo', 'Annuler', { disabled: !session().cursor })}
    ${actionButton('redo', 'Rétablir', { disabled: session().cursor === session().actions.length })}
    ${hasHints() ? actionButton('hint', 'Indice', { disabled: resolved }) : ''}
    ${hasFormula() ? actionButton('formula', 'Formulaire') : ''}
    ${actionButton('history', 'Étapes')}
    ${actionButton('restart', 'Rejouer', { disabled: !session().cursor })}
    ${level.lab ? actionButton('share', 'Partager') : ''}
    </div>
    <p class="feedback ${mood}" role="status">${escape(message || (resolved ? 'Équation et données initiales vérifiées exactement.' : level.description))}</p>
    </section>`;
}
function toolbar(state) {
    const { domain } = state;
    const transform = (symbol) => `<span class="wide-action">Appliquer </span>${symbol}`;
    const primary = domain === 'time' ? actionButton('direct', transform('ℒ'), { className: 'primary', title: labels.direct })
        : domain === 'laplace' ? actionButton('inverse', transform(ILabel), { className: 'primary', title: labels.inverse })
            : actionButton('validate', 'Vérifier', { className: 'primary', title: labels.validate });
    const panels = Object.entries(toolPanels).map(([id, name]) => `<button type="button" data-action="tool-panel" data-value="${id}" aria-pressed="${toolPanel === id}">${name}</button>`).join('');
    return `<aside class="tools" aria-label="Outils de manipulation">
    <div class="tool-bar"><div class="tool-switch" role="group" aria-label="Panneaux de commandes">${panels}</div>${primary}</div>
    <div class="global-section"><div class="tool-heading"><h2>Deux membres</h2></div><div class="global-tools">${globals.map(([op, symbol]) => actionButton('global', symbol, { value: op, title: labels[op], disabled: domain !== 'laplace' })).join('')}</div>
    ${domain === 'laplace' ? actionButton('swap', 'Échanger les membres', { className: 'quiet' }) : '<p class="global-help muted">Les opérations algébriques s’appliquent après la transformée directe.</p>'}</div>
    ${context(state)}</aside>`;
}
function result(state) {
    const n = notation();
    const index = campaignLevels.findIndex(item => item.id === level.id);
    const lab = level.lab;
    const next = index >= 0 ? (campaignLevels.slice(index + 1).find(item => !save.completed.includes(item.id)) ?? campaignLevels[index + 1]) : lab && (!lab.settings.count || lab.index + 1 < lab.settings.count)
        ? findLevel(labID({ ...lab, index: lab.index + 1 })) : undefined;
    return `<section class="result-card" aria-labelledby="result-title"><div><h2 id="result-title">Solution vérifiée</h2>
    ${starsMarkup(save.stars[level.id] ?? 1)}
    <div class="equation-readout">${equationHTML(state.equation, n, state.domain)}</div>
    <p class="muted">${n.causal ? 'Prolongement causal de la solution sur t ≥ 0.' : 'Solution du problème de Cauchy sur t ≥ 0.'}</p>
    <p class="small">${session().hints} indice${session().hints === 1 ? '' : 's'} · ${session().errors} erreur${session().errors === 1 ? '' : 's'}</p>
    <div class="dialog-actions">${actionButton('writing', 'Voir la résolution', { className: 'primary' })}
    ${actionButton('verification', 'Vérification')}${next ? actionButton('level', 'Exercice suivant', { value: next.id }) : index < 0 ? actionButton('generate', 'Nouvel exercice') : actionButton('home', 'Campagne')}</div>
    </div><figure><canvas id="solution-chart" role="img" aria-label="Courbe de la solution"></canvas><figcaption>${conditions(n)} · Courbe de la solution</figcaption></figure></section>`;
}
function game() {
    const state = current();
    if (mode() === 'guided' && hasHints() && !hintDepth && !selected.length && session().cursor <= 8 && state.domain !== 'complete')
        hint(false);
    const lab = level.lab;
    const domains = ['Temps initial', 'Laplace', 'Retour au temps'];
    const active = state.domain === 'time' ? 0 : state.domain === 'laplace' ? 1 : 2;
    return `<section class="game" data-domain="${state.domain}">
    <div class="game-top"><div class="title-group">${actionButton('home', '‹', { className: 'quiet', title: 'Revenir aux exercices' })}<div><span class="level-code">${lab ? 'Exercice ' + (lab.index + 1) + (lab.settings.count ? ' / ' + lab.settings.count : '') : level.id} · ${modeLabels[mode()]}</span><h1 tabindex="-1">${level.title}</h1></div></div><span class="save-state">${saved ? '✓ Sauvegardé' : 'Non enregistré'}</span>
    ${state.domain !== 'complete' ? actionButton('problem', 'Énoncé', { className: 'mobile-problem', title: 'Énoncé et conditions initiales' }) : ''}</div>
    <ol class="route" aria-label="Domaines de résolution">${domains.map((name, i) => `<li class="${i === active ? 'current' : i < active ? 'past' : ''}"${i === active ? ' aria-current="step"' : ''}>${name}</li>`).join('')}</ol>
    <div class="game-grid" data-panel="${toolPanel}">${arena(state)}${state.domain !== 'complete' ? toolbar(state) : ''}</div>
    ${state.domain === 'complete' ? result(state) : ''}</section>`;
}
function render() {
    const scroller = app.querySelector('.arena-scroll');
    const scroll = scroller?.scrollLeft ?? 0;
    const verticalScroll = scroller?.scrollTop ?? 0;
    const previousPanel = app.querySelector('.game-grid')?.dataset.panel;
    const previousContext = app.querySelector('.context');
    const panelScroll = previousContext?.scrollTop ?? 0;
    const active = document.activeElement;
    const action = active?.dataset.action;
    const value = active?.dataset.value;
    if (level)
        app.innerHTML = game();
    else {
        const content = section === 'academy' ? academy(save.mastery) : section === 'lab' ? laboratory(labSettings)
            : section === 'mastery' ? progress(save.mastery) : section === 'transforms'
                ? transformTraining(transformDirection, transformIndex, save.transforms[transformDirection], notation(), transformWork) : hero();
        app.innerHTML = nav(section) + content;
    }
    const next = app.querySelector('.arena-scroll');
    fitEquation();
    if (next && !flash) {
        next.scrollLeft = scroll;
        next.scrollTop = verticalScroll;
    }
    const panel = app.querySelector('.context');
    if (panel && !flash && previousPanel === toolPanel && panel.dataset.inspected === previousContext?.dataset.inspected) {
        panel.scrollTop = panelScroll;
    }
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
function fitEquation() {
    const scroller = app.querySelector('.arena-scroll');
    const board = scroller?.querySelector('.play-equation');
    if (!scroller || !board || board.classList.contains('dragging'))
        return;
    board.classList.remove('equation-stacked');
    const style = getComputedStyle(scroller);
    const available = scroller.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    board.classList.toggle('equation-stacked', board.offsetWidth > available + 1);
}
window.addEventListener('resize', () => { fitEquation(); setPlots(); });
void document.fonts.ready.then(fitEquation);
function practiced(kind, node) {
    switch (kind) {
        case 'derive':
        case 'evaluate':
            if (node?.kind === 'L' && node.child.kind === 'derivative2')
                return 'derivative2';
            return kind === 'derive' || node?.kind === 'L' && isDerivative(node.child) ? 'derivative' : 'direct';
        case 'substitute': return node?.kind === 'initialSlope' ? 'derivative2' : 'derivative';
        case 'split-at':
        case 'split-term':
        case 'linearity':
        case 'scalar': return 'linearity';
        case 'identify': return 'inverse';
        case 'translate': return 'translation';
        case 'split':
        case 'split-written': return 'fractions';
        case 'validate': return level?.second ? 'order2' : 'order1';
        case 'add':
        case 'subtract':
        case 'multiply':
        case 'divide':
        case 'move':
        case 'swap':
        case 'transfer-factor':
        case 'factor':
        case 'factor-poles':
        case 'common':
        case 'cancel-factor':
        case 'complete-square':
        case 'center-numerator':
        case 'simplify':
        case 'expand':
        case 'expand-clean': return 'algebra';
    }
}
function report(error, modal = false, skill) {
    const text = functionLabel(error instanceof Error ? error.message : String(error), notation());
    session().errors++;
    if (skill)
        record(save.mastery, skill, text, assisted());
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
    let skill;
    try {
        skill = practiced(action.kind, 'paths' in action && action.paths.length ? at(current().equation, action.paths[0]) : undefined);
        const step = remember(level, session(), action);
        if (skill)
            record(save.mastery, skill, null, assisted());
        if (modal)
            dialog.close();
        resetUi();
        const op = action.kind;
        if (step.state.domain === 'complete') {
            if (!save.completed.includes(level.id))
                save.completed.push(level.id);
            awardStars(save, level.id, session(), mode());
        }
        const animation = {
            direct: 'domain', inverse: 'domain', add: 'mirror', subtract: 'mirror', move: 'mirror', multiply: 'scale', divide: 'scale', 'transfer-factor': 'scale', factor: 'factor',
        };
        flash = 'flash-' + (animation[op] ?? 'local');
        mood = 'success';
        message = explain(op, notation(), step.operand ? plain(step.operand, notation()) : '');
        store();
        sound(op === 'validate');
        render();
    }
    catch (error) {
        report(error, modal, skill);
    }
}
function plain(e, n) {
    return tex(e, n).replace(/\\frac\{([^{}]*)\}\{([^{}]*)\}/g, '($1)/($2)').replaceAll('\\left', '').replaceAll('\\right', '').replaceAll('\\cdot ', '×').replaceAll('{', '').replaceAll('}', '').replaceAll('-', '−');
}
function pick(path) {
    toolPanel = 'block';
    const state = current();
    if (state.domain === 'laplace')
        path = signedAddend(state.equation, path) ?? path;
    if (armed) {
        selected = [path];
        inspected = path;
        const rule = armed;
        armed = undefined;
        useRule(rule);
        return;
    }
    const parent = parentOf(path);
    if (selected.length && parent && parentOf(selected[0]) === parent && at(current().equation, parent).kind === 'sum') {
        selected = selected.includes(path) ? selected.filter(value => value !== path) : [...selected, path];
    }
    else {
        selected = selected[0] === path && selected.length === 1 ? [] : [path];
    }
    inspected = selected.includes(path) ? path : selected.at(-1);
    render();
}
function isInitialCondition(node) {
    return node.kind === 'initial' || node.kind === 'initialSlope';
}
function initialConditionPath(equation, path) {
    const node = at(equation, path);
    if (isInitialCondition(node))
        return path;
    if (node.kind !== 'product')
        return;
    const index = node.terms.findIndex(isInitialCondition);
    if (index >= 0 && !node.terms.slice(index + 1).some(isInitialCondition))
        return `${path}.${index}`;
}
function centerNumeratorPath(equation, path) {
    if (at(equation, path).kind === 'fraction')
        return path;
    const parent = parentOf(path);
    if (parent && path === `${parent}.0` && at(equation, parent).kind === 'fraction')
        return parent;
}
function scalarOwner(equation, path) {
    const parent = parentOf(path);
    const transform = parent && parentOf(parent);
    if (!parent || !transform || !path.endsWith('.0'))
        return undefined;
    const scalar = at(equation, path);
    if (scalar.kind !== 'q')
        return undefined;
    const inner = at(equation, parent);
    const wrapper = at(equation, transform);
    if ((wrapper.kind !== 'L' && wrapper.kind !== 'I') || wrapper.child !== inner)
        return undefined;
    if (inner.kind === 'product')
        return transform;
    return wrapper.kind === 'I' && inner.kind === 'fraction' && !isC(scalar, 1) ? transform : undefined;
}
function signedAddend(equation, path) {
    const parent = parentOf(path);
    const side = sideOf(path);
    if (!parent || parentOf(parent) !== side || equation[side].kind !== 'sum')
        return undefined;
    const term = at(equation, parent);
    if (term.kind === 'product' && term.terms.length === 2 && isC(term.terms[0], -1) && term.terms[1].kind === 'q')
        return parent;
}
function gesture(paths, _board, sign, spectralDelay) {
    const grip = { path: paths[0] };
    if (!level || armed)
        return grip;
    const state = current();
    const eq = state.equation;
    const n = notation();
    function preview(path, neutral) {
        const source = sideOf(path);
        const equation = replace(eq, path, C(neutral));
        return { side: source, preview: math(equation[source], n) };
    }
    if (spectralDelay && state.domain === 'inverse') {
        const node = at(eq, spectralDelay);
        const parent = parentOf(spectralDelay);
        if (node.kind === 'delayS' && parent && at(eq, parent).kind === 'I') {
            const action = { kind: 'translate', paths: [parent] };
            return { path: parent, plan: { action, kind: 'extract', block: parent,
                    side: sideOf(spectralDelay), preview: math(replace(eq, spectralDelay, node.child)[sideOf(spectralDelay)], n),
                    caption: 'Glisse le facteur exponentiel hors de la transformée inverse.',
                    open: math(delay('delayS', node.shift, C(1)), n) } };
        }
    }
    if (sign) {
        const scope = parentOf(parentOf(sign));
        const node = at(eq, sign);
        return { path: scope, plan: { action: { kind: 'split-at', paths: [sign] }, kind: 'split', block: scope,
                caption: 'Glisse le signe un peu vers le haut ou vers le bas, puis relâche.', open: splitSign(node)[0] ? '−' : '+' } };
    }
    for (const picked of paths) {
        const signedTerm = state.domain === 'laplace' ? signedAddend(eq, picked) : undefined;
        const path = signedTerm ?? picked;
        const node = at(eq, path);
        const parent = parentOf(path);
        const owner = scalarOwner(eq, path);
        if (owner) {
            return { path, plan: { action: { kind: 'scalar', paths: [owner] }, kind: 'extract',
                    block: owner, ...preview(path, 1), caption: 'Glisse le coefficient hors de la transformée.', open: math(node, n) } };
        }
        if (state.domain !== 'laplace' || !parent)
            continue;
        const operation = at(eq, parent).kind === 'product' ? 'transfer-factor'
            : parent === sideOf(path) && eq[parent].kind === 'sum' ? 'move' : undefined;
        if (!operation)
            continue;
        const action = { kind: operation, paths: [path] };
        try {
            apply(level, state, action);
        }
        catch {
            continue;
        }
        return { path: signedTerm ?? (operation === 'transfer-factor' ? path : grip.path), plan: { action, kind: 'cross', block: path, ...preview(path, operation === 'move' ? 0 : 1),
                open: math(node, n), crossed: operation === 'move' ? math(negative(node), n) : math(frac(C(1), node), n),
                caption: operation === 'move' ? 'Dépose le terme de l’autre côté du signe égal.' : 'Dépose le facteur dans l’autre membre pour diviser.' } };
    }
    return grip;
}
bindDrag(app, gesture, pick, perform);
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
        toolPanel = 'block';
        render();
        return;
    }
    const state = current();
    const target = selected.length === 1 && (rule === 'scalar' ? scalarOwner(state.equation, selected[0])
        : rule === 'substitute' ? initialConditionPath(state.equation, selected[0])
            : rule === 'center-numerator' ? centerNumeratorPath(state.equation, selected[0]) : undefined);
    const paths = target ? [target] : [...selected];
    const node = at(state.equation, paths[0]);
    const n = notation();
    try {
        if (mode() === 'expert' && paths.length === 1 && (rule === 'split' || rule === 'evaluate' && node.kind === 'L' && isDerivative(node.child))) {
            const kind = rule === 'split' ? 'split-written' : 'derive';
            if (kind === 'split-written')
                fractionForWorkshop(node, level);
            const second = node.kind === 'L' && node.child.kind === 'derivative2';
            const help = kind === 'derive' ? (second ? 'Utilise y0 pour y(0) et v0 pour y′(0).' : 'Utilise y0 pour la valeur initiale y(0).') : 'Saisis une somme de fractions. Mets les numérateurs rationnels et les dénominateurs entre parenthèses.';
            open(labels[kind], `<div class="equation-readout">${math(node, n)}</div><p>${help}</p>
        <form><label class="field">Expression <input name="construction" class="math-field" maxlength="100" autocomplete="off" spellcheck="false" required></label>
        ${keys([n.variable, 'Y', 'y0', ...(second ? ['v0'] : []), '−', '+', '/', '(', ')', '²', '×'])}
        <p class="dialog-error" role="alert"></p><button class="primary" type="submit">Vérifier l’expression</button></form>`);
            bindMathKeys();
            body.querySelector('form').onsubmit = event => {
                event.preventDefault();
                const value = new FormData(event.currentTarget).get('construction');
                perform({ kind, paths, values: [String(value)], variable: n.variable }, true);
            };
            return;
        }
        if (rule === 'split' && paths.length === 1) {
            const initial = startDecomposition(node, level);
            open('Décomposition en éléments simples', '<div id="decomposition"></div>');
            mountWorkshop({ root: body.querySelector('#decomposition'), dialog, notation: n, initial,
                alternative: () => coefficientEntry(initial, values => perform({ kind: 'split', paths, values }, true)),
                onFinish: values => perform({ kind: 'split', paths, values, identification: true }, true) });
            return;
        }
        if (rule === 'identify' && paths.length === 1 && node.kind === 'I' && !isC(node.child, 0)) {
            const trigonometric = trigonometricModel(node.child);
            if (trigonometric) {
                if (trigonometric.cosine.n && trigonometric.sine.n)
                    throw Error('Sélectionne le numérateur et choisis Scinder le numérateur autour du centre.');
                identifyTrigonometric(node, paths, trigonometric.degree);
                return;
            }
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
        perform({ kind: rule === 'expand' ? 'expand-clean' : rule, paths });
    }
    catch (error) {
        report(error, false, practiced(rule, node));
    }
}
function identifyTrigonometric(node, paths, degree) {
    const prompt = degree
        ? 'Identifie la fonction trigonométrique, la puissance de t, le coefficient multiplicatif et l’exposant de l’enveloppe exponentielle.'
        : 'Identifie l’original sous la forme d’un sinus ou d’un cosinus, avec son amplitude et son enveloppe exponentielle.';
    open(labels.identify, `<div class="equation-readout">${math(node, notation())}</div>
    <p>${prompt}</p>
    <form><label class="field">Fonction
      <select name="wave" required><option value="">Choisir</option><option value="sin">Sinus</option><option value="cos">Cosinus</option></select>
    </label>
    <label class="field">Exposant a dans eᵃᵗ <input class="math-field" name="rate" maxlength="40" autocomplete="off" required></label>
    <label class="field">Pulsation ω <input class="math-field" name="frequency" maxlength="40" autocomplete="off" required></label>
    <label class="field">${degree ? 'Coefficient multiplicatif' : 'Amplitude'} <input class="math-field" name="amplitude" maxlength="40" autocomplete="off" required></label>
    ${degree ? '<label class="field">Degré de la puissance de t <input name="degree" inputmode="numeric" maxlength="2" autocomplete="off" required></label>' : ''}
    ${keys(['−', '/'])}<p class="dialog-error" role="alert"></p><button class="primary">Identifier</button></form>`);
    bindMathKeys();
    body.querySelector('form').onsubmit = event => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        perform({ kind: 'identify', paths, values: [...data.values()].map(String) }, true);
    };
}
function coefficientEntry(initial, accept) {
    const fields = initial.slots.map((_, index) => {
        const name = String.fromCharCode(97 + index);
        return `<label class="field">${name} <input class="math-field" name="${name}" maxlength="40" autocomplete="off" placeholder="Entier ou fraction" required></label>`;
    });
    open(labels.split, `<p>Saisis les coefficients exacts de la décomposition. Un terme absent a pour coefficient 0.</p>
    <div class="equation-readout">${equationHTML(initial.equation, notation(), 'laplace')}</div>
    <form id="workshop">${fields.join('')}
    ${keys(['−', '/'])}<details><summary>Méthode d’identification</summary><p>Mets le membre droit au même dénominateur, puis compare les numérateurs. Si un facteur est répété, compare aussi les coefficients des puissances restantes.</p></details>
    <p class="dialog-error" role="alert"></p><button class="primary" type="submit">Appliquer les coefficients</button></form>`);
    bindMathKeys();
    body.querySelector('form').onsubmit = event => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        accept([...data.values()].map(String));
    };
}
function showTrainingDecomposition() {
    const work = transformWork;
    if (!work)
        return;
    const initial = workshopDecomposition(work);
    if (!initial)
        return;
    const accept = (values) => {
        if (transformWork !== work)
            return;
        try {
            transformWork = applyWorkshopDecomposition(work, values);
            dialog.close();
            render();
        }
        catch (error) {
            const status = body.querySelector('[role=alert]');
            if (!status)
                throw error;
            status.textContent = error instanceof Error ? error.message : String(error);
        }
    };
    open('Décomposition en éléments simples', '<div id="decomposition"></div>');
    mountWorkshop({ root: body.querySelector('#decomposition'), dialog, notation: notation(), initial,
        alternative: () => coefficientEntry(initial, accept), onFinish: accept });
}
function exampleDecomposition() {
    const initial = startDecomposition(frac(sum(product(C(2), S), C(3)), product(poleFactor(q(-1)), poleFactor(q(-2)))), { id: '', title: '', description: '', a: 1, b: 2, forcing: { kind: 'exp', scale: 1, rate: -1 }, initial: 0 });
    open('Atelier d’identification', '<div id="decomposition"></div>');
    mountWorkshop({ root: body.querySelector('#decomposition'), dialog, notation: notation(), initial, onFinish: values => {
            record(save.mastery, 'fractions', null, false);
            store();
            render();
            open('Décomposition vérifiée', `<p>${values.map((value, i) => '<strong>' + 'abc'[i] + ' = ' + escape(value) + '</strong>').join(' et ')}</p>
      <button type="button" class="primary" id="return-to-lesson">Retour à la leçon</button>`);
            body.querySelector('#return-to-lesson').onclick = () => lesson('fractions');
        } });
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
function trigFormulas(n) {
    const offset = poleFactor(q(-1));
    const denominator = sum(pow(offset, 2), C(4));
    return ['sin', 'cos'].map(wave => ['inverse', wave === 'sin' ? 'Sinus amorti' : 'Cosinus amorti',
        equationHTML({ left: L(product(E(q(-1)), trig(wave, q(2)))), right: frac(wave === 'sin' ? C(2) : offset, denominator) }, n, 'laplace'),
        wave === 'sin' ? 'Le numérateur de la formule est la pulsation. Un changement de coefficient modifie l’amplitude.'
            : 'Le numérateur de la formule est la variable de Laplace décalée, celle qui figure au carré au dénominateur.']);
}
function formula(group = 'usual') {
    if (level && !hasFormula())
        return;
    const tabs = { usual: 'Formes usuelles', rules: 'Linéarité et dérivation', inverse: 'Inversion', algebra: 'Algèbre' };
    const n = notation();
    const v = n.variable;
    const rules = [
        ['usual', 'Constante', equationHTML({ left: L(C(1)), right: frac(C(1), S) }, n, 'laplace'), `Plus généralement, la transformée d’une constante c vaut c/${v}.`],
        ['usual', 'Exponentielle', equationHTML({ left: L(E(q(-2))), right: frac(C(1), poleFactor(q(-2))) }, n, 'laplace'), `Pour eᵃᵗ, le dénominateur est ${v} − a. La formule inverse se lit de droite à gauche.`],
        ['usual', 'Rampe', equationHTML({ left: L(T), right: frac(C(1), pow(S, 2)) }, n, 'laplace'), 'Le pôle en zéro est double.'],
        ['inverse', 'Pôle simple', equationHTML({ left: { kind: 'I', child: frac(C(1), poleFactor(q(-2))) }, right: E(q(-2)) }, { ...n, causal: false }, 'laplace'), n.causal ? 'Pour le prolongement causal, multiplie l’original par U(t).' : 'L’original est défini sur t ≥ 0.', 'identify'],
        ['inverse', 'Pôle répété', equationHTML({ left: L(product(T, E(q(-2)))), right: frac(C(1), pow(poleFactor(q(-2)), 2)) }, n, 'laplace'), `En général, 1/(${v} − a)ᵐ a pour original tᵐ⁻¹eᵃᵗ/(m−1)! sur t ≥ 0.`],
        ['rules', 'Inconnue', equationHTML({ left: L(y), right: Y }, n, 'laplace'), 'Cette égalité définit le symbole de l’inconnue transformée.'],
        ['rules', 'Dérivée première', equationHTML({ left: L(derivative), right: derivativeFormula() }, n, 'laplace'), 'La valeur initiale est prise à droite.'],
        ['rules', 'Dérivée seconde', equationHTML({ left: L(derivative2), right: derivativeFormula(true) }, n, 'laplace'), 'La position initiale est multipliée par la variable de Laplace. La vitesse initiale se soustrait directement.'],
        ...trigFormulas(n),
        ['inverse', 'Sinus multiplié par le temps',
            equationHTML({ left: L(product(T, trig('sin', q(2)))), right: timeSineSpectrum(q(2)) }, n, 'laplace'),
            `Pour la pulsation ω, le numérateur est 2ω${v} et le dénominateur est (${v}² + ω²)². Avec eᵃᵗ, remplace ${v} par ${v} − a. La formule s’obtient en dérivant la transformée du sinus par rapport à ${v} et en prenant l’opposé.`],
        ['inverse', 'Translation temporelle', equationHTML({
                left: I(delay('delayS', q(2), frac(C(1), poleFactor(q(-1))))),
                right: delay('delayT', q(2), E(q(-1))),
            }, n, 'time'), 'L’exponentielle indique le retard. Décale l’original et conserve toujours l’échelon U(t−τ).', 'translate'],
        ['rules', 'Linéarité', '', 'Sépare les termes d’une somme et sors les coefficients constants. La règle vaut aussi pour la transformée inverse.', 'linearity'],
        ['algebra', 'Éléments simples', '', 'Pour un pôle réel d’ordre m, prévois une fraction à numérateur constant pour chaque puissance du facteur, de 1 à m. Pour un facteur quadratique irréductible simple, écris un numérateur affine. Identifie les coefficients après mise au même dénominateur.', 'split'],
    ];
    open('Formulaire', `<div class="lesson-controls" aria-label="Rubriques du formulaire">${Object.entries(tabs).map(([id, name]) => `<button type="button" data-formula-group="${id}" aria-pressed="${group === id}" class="${group === id ? 'primary' : ''}">${name}</button>`).join('')}</div>
    ${group === 'usual' ? `<p>Sur le demi-axe positif, la transformée unilatérale est ${integralMarkup(n)}. Pour une fonction continue par morceaux et d’ordre exponentiel, elle existe lorsque Re(${v}) est assez grand.</p>` : ''}
    ${n.causal ? '<p class="muted">U(t) indique le prolongement par zéro. En particulier, y′(t)U(t) désigne le prolongement de la dérivée classique.</p>' : ''}
    <ul class="formula-list">${rules.filter(([key]) => key === group).map(([, title, expression, desc, operation]) => `<li><strong>${title}</strong>${expression ? `<div class="equation-readout">${expression}</div>` : ''}<p class="muted">${desc}</p>
      ${level && mode() !== 'expert' && operation && current().domain !== 'complete' ? `<button type="button" data-use-rule="${operation}">Utiliser cette règle</button>` : ''}</li>`).join('')}</ul>`);
    for (const button of body.querySelectorAll('[data-formula-group]'))
        button.onclick = () => {
            const target = button.dataset.formulaGroup;
            formula(target);
            body.querySelector('[data-formula-group="' + target + '"]')?.focus();
        };
    for (const button of body.querySelectorAll('[data-use-rule]'))
        button.onclick = () => {
            dialog.close();
            useRule(button.dataset.useRule);
        };
}
function integralMarkup(n) {
    return `<math><mrow><mi>ℒ</mi><mo>(</mo><mi>f</mi><mo>(</mo><mi>t</mi><mo>)</mo>${n.causal ? '<mi>U</mi><mo>(</mo><mi>t</mi><mo>)</mo>' : ''}<mo>)</mo><mo>=</mo><msubsup><mo>∫</mo><mn>0</mn><mi>∞</mi></msubsup><mi>f</mi><mo>(</mo><mi>t</mi><mo>)</mo><msup><mi>e</mi><mrow><mo>−</mo><mi>${n.variable}</mi><mi>t</mi></mrow></msup><mi mathvariant="normal">d</mi><mi>t</mi></mrow></math>`;
}
function settings() {
    const n = notation();
    open('Options', `<label class="field">Variable de Laplace <select id="variable"><option value="s"${n.variable === 's' ? ' selected' : ''}>s</option><option value="p"${n.variable === 'p' ? ' selected' : ''}>p</option></select></label>
    <label class="toggle"><input id="causal" type="checkbox"${n.causal ? ' checked' : ''}> Afficher explicitement l’échelon unité U(t)</label>
    <label class="field">Mode de résolution <select id="playmode">${Object.entries(modeLabels).map(([id, label]) => `<option value="${id}"${save.mode === id ? ' selected' : ''}>${label}</option>`).join('')}</select></label>
    <p class="muted" id="settings-mode-help">${modeDescription[save.mode]}</p>
    <label class="toggle"><input id="sound" type="checkbox"${save.sound ? ' checked' : ''}> Jouer les bruitages</label>
    <p class="muted">La notation s’applique à l’équation, au formulaire et à la rédaction.</p>`);
    body.onchange = event => {
        const target = event.target;
        if (target.id === 'variable')
            save.notation = { ...save.notation, variable: target.value === 'p' ? 'p' : 's' };
        if (target.id === 'causal' && target instanceof HTMLInputElement)
            save.notation = { ...save.notation, causal: target.checked };
        if (target.id === 'playmode') {
            save.mode = validMode(target.value);
            labSettings = { ...labSettings, mode: save.mode, hints: save.mode !== 'expert' };
            body.querySelector('#settings-mode-help').textContent = modeDescription[save.mode];
        }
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
        if (step.action.kind === 'split' && 'values' in step.action && step.action.values) {
            const entries = step.action.values.map((value, i) => `${String.fromCharCode(97 + i)} = ${value.trim()}`);
            return (step.action.identification ? 'On met au même dénominateur, puis on résout le système d’identification par substitution. ' : 'On identifie les coefficients de la décomposition. ') + entries.join(', ') + '.';
        }
        return explain(step.action.kind, n, step.operand ? plain(step.operand, n) : '');
    };
    const problemText = `On résout l’équation sur t ≥ 0 avec ${conditionText()}.`;
    open(title, `${level.context ? `<p>${escape(level.context)}</p>` : ''}<p>${problemText}</p><div class="equation-readout">${equationHTML(problem(level), n, 'time')}</div>
    ${snapshot.length ? `<ol class="history">${snapshot.map(step => `<li>
      <p>${escape(stepText(step))}</p>
      ${step.intermediate ? `<details${writing ? '' : ' open'}><summary>Avant réduction</summary><div class="equation-readout">${equationHTML(step.intermediate, n, step.state.domain)}</div></details>` : ''}
      ${step.action.kind === 'validate' ? '' : `<div class="equation-readout">${equationHTML(step.state.equation, n, step.state.domain)}</div>`}
      </li>`).join('')}</ol>` : '<p class="muted">Les transformations effectuées apparaîtront ici.</p>'}
    ${snapshot.length ? '<div class="dialog-actions"><button type="button" id="copy-tex">Copier en LaTeX</button><button type="button" id="get-tex">Télécharger le fragment LaTeX</button><button type="button" id="print">Imprimer</button></div>' : ''}`);
    const fragment = () => {
        const equation = (e, d) => `\\[\n${equationTeX(e, n, d)}\n\\]`;
        const sentence = (s) => s.replaceAll('≥', 'au moins').replaceAll('−', '-').replaceAll('×', '*').replaceAll('_', '\\_');
        const introduction = `On résout sur $t\\geq0$ avec $y(0)=${level.initial}$${level.second ? ` et $y'(0)=${level.second.velocity}$` : ''}.`;
        return [...(level.context ? [sentence(level.context)] : []), introduction, equation(problem(level), 'time'), ...snapshot.flatMap(step => [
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
    const acceleration = root.secondDerivative ? expressionForTime(root.secondDerivative) : undefined;
    const tested = {
        left: sum(product(C(level.a), acceleration ?? derivativeExpression), level.second?.damping ? product(C(level.second.damping), derivativeExpression) : C(0), level.b ? product(C(level.b), current().equation.right) : C(0)),
        right: problem(level).right,
    };
    open('Vérification', `<p>${typeof level.forcing === 'object' && level.forcing.kind === 'steps'
        ? 'On vérifie l’équation sur chaque intervalle ouvert de fonctionnement et les raccordements à chaque commutation.'
        : 'Sur t ≥ 0, on dérive la solution puis on la substitue dans l’équation différentielle.'}</p>
    <div class="equation-readout">${equationHTML({ left: derivative, right: derivativeExpression }, n, 'time')}</div>
    ${acceleration ? `<div class="equation-readout">${equationHTML({ left: derivative2, right: acceleration }, n, 'time')}</div>` : ''}
    <div class="equation-readout">${equationHTML(tested, n, 'time')}</div>
    <p>À droite de zéro, on retrouve les valeurs ${conditions(n)}.</p>`);
}
function launchLab(form) {
    const data = new FormData(form);
    const numberOfExercises = Number(data.get('count'));
    const settings = {
        family: data.get('family'), poles: data.get('poles'), initial: data.get('initial'), leading: data.get('leading'),
        mode: validMode(data.get('mode')), formula: data.has('formula'), hints: data.has('hints'), count: numberOfExercises,
    };
    const seedText = String(data.get('seed') ?? '');
    const seed = seedText ? Number(seedText) : crypto.getRandomValues(new Uint32Array(1))[0];
    const spec = readLabID(labID({ settings, seed, index: 0 }));
    if (!Number.isInteger(seed) || !spec) {
        form.querySelector('[role=alert]').textContent = 'Vérifie la compatibilité des pôles et du second membre, ainsi que la graine (entre 0 et 4 294 967 295).';
        return;
    }
    labSettings = settings;
    visit(resolveLab(spec));
}
function shareLab() {
    const lab = level.lab;
    const link = new URL('./', location.href);
    link.hash = labID({ ...lab, index: 0 });
    open('Partager cette série', `<p>Graine ${lab.seed}. Le lien ouvre le premier exercice avec les mêmes paramètres.</p>
    <label class="field">Lien de la série <input id="lab-link" type="url" readonly value="${escape(link.href)}"></label>
    <button class="primary" id="copy-lab" type="button">Copier le lien</button>`);
    const field = body.querySelector('#lab-link');
    const button = body.querySelector('#copy-lab');
    button.onclick = async () => {
        try {
            await navigator.clipboard.writeText(field.value);
            button.textContent = 'Lien copié';
        }
        catch {
            field.focus();
            field.select();
        }
    };
}
function lesson(skill, round = save.mastery[skill]?.attempts ?? 0) {
    const content = lessons[skill];
    const n = notation();
    const work = challengeFor(skill, n, round);
    if (!work) {
        const exercise = skill === 'order2' ? 'SO01' : 'FO04';
        open(skillLabels[skill], `<p>${content.objective}</p><p>${content.property}</p><button type="button" id="lesson-full" class="primary">Résoudre ${exercise}</button>`);
        body.querySelector('#lesson-full').onclick = () => { dialog.close(); visit(findLevel(exercise)); };
        return;
    }
    const guided = save.mode === 'guided';
    const fields = work.fields.map(field => `<label class="field">${escape(field.label)}
    <input class="math-field" name="${field.name}" maxlength="${field.expression ? 100 : 40}" autocomplete="off" spellcheck="false" required></label>`).join('');
    const curve = work.curve ? `<div class="lesson-controls"><button type="button" data-curve="positive" aria-pressed="true">Demi-axe positif</button>
    <button type="button" data-curve="causal" aria-pressed="false">Prolongement par zéro</button></div><canvas class="lesson-chart" role="img" aria-label="Courbe sur le demi-axe positif"></canvas>` : '';
    const practice = skill === 'fractions' ? '<button type="button" id="example-decomposition">Ouvrir l’atelier d’identification</button>' : '';
    const split = work.split ? '<button type="button" id="lesson-split">Scinder la transformée</button>' : '';
    const example = `<details class="lesson-example"${guided ? ' open' : ''}><summary>Propriété et exemple</summary><p>${content.property}</p><div class="equation-readout">${work.example}</div></details>`;
    open(skillLabels[skill], `<p>${content.objective}</p>${example}<p>${work.prompt}</p>
    <div class="equation-readout" id="lesson-question">${work.question}</div>${curve}${split}${practice}
    <form>${fields}${keys(work.fields.some(field => field.expression) ? [n.variable, 'Y', 'y0', ...(skill === 'derivative2' ? ['v0'] : []), '+', '−', '/', '(', ')', '²', '×'] : ['−', '/'])}
       <p class="lesson-result dialog-error" role="status"></p><button class="primary" type="submit">Vérifier</button>
       <button id="lesson-next" type="button" hidden>Autre exemple</button></form>`);
    bindMathKeys();
    let helpUsed = guided;
    body.querySelector('.lesson-example').ontoggle = event => {
        if (event.currentTarget.open)
            helpUsed = true;
    };
    if (work.curve) {
        const canvas = body.querySelector('canvas');
        const rate = work.curve.rate;
        const plot = (causal) => {
            canvas.ariaLabel = causal ? 'Prolongement par zéro de l’exponentielle' : 'Courbe sur le demi-axe positif';
            drawPlot(canvas, { id: '', title: '', description: '', a: 1, b: -rate, forcing: 0, initial: 1 }, [{ rate: q(rate), degree: 0, coefficient: q(1) }], causal);
        };
        plot(false);
        const buttons = [...body.querySelectorAll('[data-curve]')];
        for (const button of buttons)
            button.onclick = () => {
                helpUsed = true;
                for (const other of buttons)
                    other.setAttribute('aria-pressed', String(other === button));
                plot(button.dataset.curve === 'causal');
            };
    }
    const identification = body.querySelector('#example-decomposition');
    if (identification)
        identification.onclick = exampleDecomposition;
    const splitButton = body.querySelector('#lesson-split');
    if (splitButton)
        splitButton.onclick = () => {
            body.querySelector('#lesson-question').innerHTML = work.split;
            splitButton.disabled = true;
            helpUsed = true;
        };
    const form = body.querySelector('form');
    const output = form.querySelector('.lesson-result');
    const verify = form.querySelector('button[type=submit]');
    const again = form.querySelector('#lesson-next');
    again.onclick = () => lesson(skill, round + 1);
    form.onsubmit = event => {
        event.preventDefault();
        if (verify.disabled)
            return;
        const values = [...new FormData(form).values()].map(String);
        try {
            output.textContent = work.check(values);
            output.classList.add('success');
            record(save.mastery, skill, null, helpUsed);
            verify.disabled = true;
            again.hidden = false;
        }
        catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            output.textContent = message;
            record(save.mastery, skill, message, helpUsed);
        }
        store();
        render();
    };
}
function readyToInvert(e) {
    const [, term] = splitSign(e);
    if (isC(term, 0) || term.kind === 'delayS')
        return true;
    if (term.kind !== 'fraction')
        return false;
    if (trigonometricModel(term))
        return true;
    if (term.top.kind !== 'q')
        return false;
    try {
        inverseModel(frac(C(1), term.bottom));
        return true;
    }
    catch {
        return false;
    }
}
function trigonometricModel(e) {
    try {
        return trigInverse(e);
    }
    catch {
        return undefined;
    }
}
function needsSquare(e) {
    if (e.kind !== 'fraction' || e.bottom.kind !== 'sum'
        || e.bottom.terms.some(term => term.kind === 'power' && term.child.kind === 'sum'))
        return false;
    const model = trigonometricModel(e);
    return Boolean(model && (model.degree || model.rate.n));
}
function hint(manual = true) {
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
        const condition = paths.find(([, e]) => e.kind === 'initial' || e.kind === 'initialSlope');
        if (transformed) {
            const [target, e] = transformed;
            path = target;
            if (e.kind === 'L' && e.child.kind === 'sum') {
                text = 'Utilise la linéarité pour traiter les termes séparément.';
                detail = 'Tire un signe + ou − vers le haut ou le bas. Tu peux aussi sélectionner la transformée et choisir Scinder la somme.';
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
            detail = 'Sélectionne y(0) ou y′(0) dans l’équation, puis choisis Remplacer.';
        }
        else if (equation.left.kind === 'Y') {
            if (needsSquare(equation.right)) {
                path = 'right';
                text = trigonometricModel(equation.right)?.degree
                    ? 'Reconnais au dénominateur le carré d’un trinôme qui contient la pulsation.'
                    : 'Complète le carré au dénominateur pour faire apparaître l’amortissement et la pulsation.';
                detail = 'Sélectionne la fraction, puis choisis Compléter le carré.';
            }
            else if (terms(equation.right).every(readyToInvert)) {
                text = 'Applique la transformée inverse aux deux membres.';
            }
            else if (containsDelay(equation.right)) {
                path = 'right';
                text = 'Sépare la contribution de chaque retard dans le membre droit.';
                detail = 'Sélectionne le membre droit et choisis Réduire pour placer chaque facteur de retard devant sa fraction.';
            }
            else {
                try {
                    const { slots } = fractionForWorkshop(equation.right, level);
                    const repeated = slots.some(slot => slot.order > 1);
                    text = slots.some(slot => slot.numerator) ? 'Le dénominateur combine un pôle réel et un facteur quadratique.'
                        : repeated ? 'Le dénominateur contient un pôle répété.' : 'Le dénominateur contient plusieurs pôles simples.';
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
            const leftConstant = spectralConstant(left);
            const rightConstant = spectralConstant(equation.right);
            const constant = left.kind === 'sum' ? left.terms.findIndex(spectralConstant) : -1;
            if (constant >= 0 && !leftConstant) {
                path = `left.${constant}`;
                text = 'Regroupe les termes indépendants de Y dans le membre droit.';
                detail = 'Sélectionne le terme à déplacer et utilise Transposer, ou ajoute son opposé aux deux membres.';
            }
            else if (leftConstant && !rightConstant) {
                text = 'L’inconnue a été regroupée dans le membre droit.';
                detail = 'Utilise Échanger les membres pour poursuivre l’isolement.';
            }
            else if (!rightConstant) {
                path = 'right';
                text = 'Regroupe les termes en Y dans un seul membre.';
                detail = 'Soustrais le terme en Y du membre droit aux deux membres.';
            }
            else if (can('factor', 'left')) {
                path = 'left';
                text = 'Les termes de gauche ont l’inconnue transformée comme facteur commun.';
                detail = 'Sélectionne le membre gauche, puis Factoriser par Y.';
            }
            else if (left.kind === 'product' && left.terms.at(-1)?.kind === 'Y' && !hasSpectralOffset(left)) {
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
                detail = 'Tire un signe + ou − hors de la transformée inverse, ou choisis Scinder la somme.';
            }
            else if (expr.kind === 'delayS') {
                text = 'Le facteur exponentiel indique un retard.';
                detail = 'Glisse le facteur exponentiel hors du bloc, ou choisis Appliquer la translation.';
            }
            else if (needsSquare(expr)) {
                path = `${pending[0]}.0`;
                text = 'Complète le carré pour mettre le dénominateur sous la forme usuelle.';
                detail = 'Sélectionne la fraction à l’intérieur de la transformée inverse, puis Compléter le carré.';
            }
            else if (trigonometricModel(expr)) {
                const model = trigonometricModel(expr);
                if (model.degree) {
                    text = 'Un carré du facteur quadratique et un numérateur proportionnel à la variable décalée indiquent un sinus multiplié par t.';
                    detail = 'Sélectionne la transformée inverse, puis Identifier l’original. Le coefficient s’obtient en divisant par deux fois la pulsation.';
                }
                else if (model.cosine.n && model.sine.n) {
                    path = `${pending[0]}.0.0`;
                    text = 'Scinde le numérateur en un terme proportionnel à la variable décalée et un terme constant.';
                    detail = 'Sélectionne le numérateur, puis Scinder le numérateur autour du centre.';
                }
                else {
                    text = 'Identifie le sinus ou le cosinus et détermine son amplitude, sa pulsation et son enveloppe.';
                    detail = 'Sélectionne la transformée inverse, puis Identifier l’original.';
                }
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
    if (!manual) {
        suggested = path;
        return;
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
    const termSign = event.target.closest('[data-term-sign]')?.dataset.termSign;
    if (termSign) {
        pick(termSign);
        return;
    }
    const button = event.target.closest('button[data-action]');
    if (!button)
        return;
    const { action, value } = button.dataset;
    switch (action) {
        case 'home':
            visit(undefined);
            break;
        case 'workshop-start':
            transformWork = startTransformWorkshop(trainingQuestion(transformDirection, transformIndex));
            render();
            break;
        case 'workshop-close':
            transformWork = undefined;
            render();
            break;
        case 'workshop-select':
            if (transformWork && value) {
                transformWork = selectTransformBlock(transformWork, value);
                render();
            }
            break;
        case 'workshop-undo':
            if (transformWork) {
                transformWork = undoTransformWorkshop(transformWork);
                render();
            }
            break;
        case 'workshop-decompose':
            showTrainingDecomposition();
            break;
        case 'workshop-rule':
            if (transformWork && (value === 'linearity' || value === 'scalar' || value === 'translate' || value === 'center')) {
                transformWork = rewriteTransformWorkshop(transformWork, value);
                render();
            }
            break;
        case 'transform-direction':
            if (value !== 'direct' && value !== 'inverse')
                break;
            transformDirection = value;
            transformWork = undefined;
            transformIndex = Array.from({ length: trainingCount }, (_, index) => index)
                .find(index => !save.transforms[value].includes(index)) ?? 0;
            render();
            break;
        case 'transform-index': {
            const index = Number(value);
            if (Number.isInteger(index) && index >= 0 && index < trainingCount) {
                transformIndex = index;
                transformWork = undefined;
                render();
                app.querySelector('[name=answer]')?.focus({ preventScroll: true });
            }
            break;
        }
        case 'level':
            visit(findLevel(value));
            break;
        case 'generate':
            showSection('lab');
            break;
        case 'lesson':
            lesson(value);
            break;
        case 'share':
            shareLab();
            break;
        case 'formula':
            formula();
            break;
        case 'problem':
            open('Énoncé et conditions initiales', problemStatement(notation()));
            break;
        case 'tool-panel':
            if (value === 'block' || value === 'equation' || value === 'game') {
                toolPanel = value;
                render();
            }
            break;
        case 'pick': {
            const part = event.target.closest('[data-operator-grip]')?.getAttribute('data-operator-grip');
            const grip = event.target.closest('[data-grip]')?.getAttribute('data-grip');
            const owner = !armed && grip ? scalarOwner(current().equation, grip) : undefined;
            if (owner)
                perform({ kind: 'scalar', paths: [owner] });
            else if (part && part !== value)
                pick(part);
            else if (grip && isInitialCondition(at(current().equation, grip)))
                pick(grip);
            else if (grip && value && selected.includes(value) && grip.startsWith(value + '.')) {
                const path = grip.split('.').slice(0, value.split('.').length + 2).join('.');
                pick(path);
            }
            else
                pick(value);
            break;
        }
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
            if (hasHints())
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
app.addEventListener('submit', event => {
    const form = event.target;
    if (form.dataset.action === 'check-transform' || form.dataset.action === 'check-transform-block') {
        event.preventDefault();
        const input = String(new FormData(form).get('answer') ?? '');
        try {
            if (form.dataset.action === 'check-transform-block') {
                if (!transformWork)
                    return;
                transformWork = checkTransformBlock(transformWork, input, notation());
                if (!transformWorkshopDone(transformWork)) {
                    render();
                    app.querySelector('.training-grid [name=answer]')?.focus({ preventScroll: true });
                    return;
                }
            }
            else
                verifyTransform(transformDirection, transformIndex, input, notation());
            const completed = save.transforms[transformDirection];
            if (!completed.includes(transformIndex))
                completed.push(transformIndex);
            store();
            render();
            app.querySelector('.training-grid [role=status]')?.focus({ preventScroll: true });
        }
        catch (error) {
            form.querySelector('[role=status]').textContent = error instanceof Error ? error.message : String(error);
        }
        return;
    }
    if (form.dataset.action !== 'start-lab')
        return;
    event.preventDefault();
    launchLab(form);
});
app.addEventListener('change', event => {
    const select = event.target;
    const form = select.form;
    if (select.name !== 'mode' || form?.dataset.action !== 'start-lab')
        return;
    const currentMode = validMode(select.value);
    const hints = form.querySelector('[name=hints]');
    hints.checked = currentMode !== 'expert';
    form.querySelector('#lab-mode-help').textContent = modeDescription[currentMode];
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
function fromHash() {
    const hash = location.hash.slice(1);
    const target = sectionOf(hash);
    if (target)
        showSection(target);
    else
        visit(findLevel(hash));
}
window.addEventListener('hashchange', fromHash);
if (location.hash)
    fromHash();
else
    render();
if (loaded.recovered)
    notice('Une partie de la sauvegarde a été restaurée jusqu’à la dernière étape valide.');
