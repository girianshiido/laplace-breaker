import { at, parentOf, C, sum, product, negative, frac } from './expression.js';
import { playMath, math, escape } from './render.js';
import { parameter, powersReady, rewriteDecomposition } from './decomposition.js';
import { transformForMethod, verifySystem, rowHasVariable, writtenSides, isolatedSide, mergeableTerms, factorAction, actionLabel } from './equation-breaker/engine.js';
import { expressionTerms, canExpand, simpleTerm } from './equation-breaker/expression.js';
import { str } from './exact.js';
import { bindDrag } from './drag.js';
const letter = (index) => 'abcd'[index] ?? 'c';
const caption = '<p class="drag-caption" role="status"></p>';
const equal = '<span class="equal" aria-label="égale">=</span>';
function systemExpr(e) {
    switch (e.kind) {
        case 'constant': return C(e.value);
        case 'variable': return parameter(e.variable);
        case 'sum': return sum(...e.terms.map(systemExpr));
        case 'scale': return product(C(e.factor), systemExpr(e.body));
    }
}
export function mountWorkshop({ root, dialog, notation, initial, onFinish, alternative }) {
    const snapshots = [{ decomposition: initial }];
    const current = () => snapshots.at(-1);
    let pieces = [];
    let systemPieces = [];
    let originalRows;
    let feedback = '';
    let error = false;
    const controller = new AbortController();
    const { signal } = controller;
    let hitObserver;
    signal.addEventListener('abort', () => hitObserver?.disconnect(), { once: true });
    dialog.addEventListener('close', () => controller.abort(), { once: true });
    const text = (value, faulty = false) => { feedback = value; error = faulty; };
    function action(kind, label, disabled = false, primary = false) {
        return `<button type="button" data-work="${kind}"${primary ? ' class="primary"' : ''}${disabled ? ' disabled' : ''}>${escape(label)}</button>`;
    }
    function clickable(path, node) {
        const right = current().decomposition.equation.right;
        const parent = parentOf(path);
        if (right.kind === 'sum')
            return parent === 'right';
        if (right.kind !== 'fraction')
            return false;
        return right.top.kind === 'sum' ? parent === 'right.0' : path === 'right.0' && node.kind === 'product';
    }
    function algebraChoices() {
        const eq = current().decomposition.equation;
        const canJoin = pieces.length >= 2 && pieces.every(path => at(eq, path).kind === 'fraction');
        return [action('join', 'Même dénominateur', !canJoin),
            action('expand', 'Développer', pieces.length !== 1 || at(eq, pieces[0]).kind !== 'product'),
            action('factor', 'Factoriser la puissance commune', pieces.length < 2),
            action('identify', 'Identification', eq.right.kind !== 'fraction', true)].join('');
    }
    function rowMarkup(row, index) {
        const sides = writtenSides(row);
        function side(name) {
            return expressionTerms(sides[name]).map((term, i) => {
                const node = systemExpr(term);
                const position = { row: index, side: name, index: i };
                const pressed = systemPieces.some(p => p.row === index && p.side === name && p.index === i);
                const path = `${name}.${i}`;
                const simple = simpleTerm(term);
                const negative = simple ? simple.q.n < 0n : term.kind === 'scale' && term.factor.n < 0n;
                return (i && !negative ? '<span class="operator-sign">+</span>' : '') +
                    `<button type="button" class="math-token${pressed ? ' selected' : ''}" aria-pressed="${pressed}" data-row="${position.row}" data-value="${path}">${playMath(node, notation, path)}</button>`;
            }).join('');
        }
        return `<div class="equation system-row" data-system-row="${index}" aria-label="Ligne ${index + 1}"><div class="side">${side('left')}</div>${equal}<div class="side">${side('right')}</div></div>`;
    }
    function selection() {
        const position = systemPieces.at(-1);
        const rows = current().rows;
        if (!position || !rows)
            return undefined;
        const row = rows[position.row];
        const term = expressionTerms(writtenSides(row)[position.side])[position.index];
        const simple = simpleTerm(term);
        return { position, row, term, simple, rows };
    }
    function systemChoices() {
        const selected = selection();
        let controls = '';
        if (selected) {
            const { position: { row, side, index }, simple, term } = selected;
            if (systemPieces.length === 1) {
                controls += action('system-move', 'Transposer');
                if (canExpand(term))
                    controls += action('system-expand', 'Développer');
                const variable = simple?.variable;
                if (variable !== null && variable !== undefined) {
                    if (simple.q.n !== 0n && simple.q.n !== simple.q.d)
                        controls += action('system-divide', 'Diviser par ' + str(simple.q).replace('-', '−'));
                    if (isolatedSide(selected.row, variable) && selected.rows.some((other, i) => i !== row && rowHasVariable(other, variable))) {
                        controls += action('system-substitute-' + variable, 'Substituer ' + letter(variable), false, true);
                    }
                }
            }
            else if (mergeableTerms(selected.row, side, systemPieces.map(p => p.index)))
                controls += action('system-merge', 'Réduire les termes');
        }
        return controls + action('complete', 'Vérifier le système', false, true);
    }
    function attachFractionButtons() {
        const area = root.querySelector('.workshop-interactive');
        if (!area)
            return;
        const eq = current().decomposition.equation;
        const pairs = [...area.querySelectorAll('[data-grip]')].map(mark => {
            const path = mark.getAttribute('data-grip');
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'workshop-hit';
            button.dataset.workPiece = path;
            button.setAttribute('aria-label', mark.textContent || at(eq, path).kind);
            button.setAttribute('aria-pressed', String(pieces.includes(path)));
            area.append(button);
            return { mark, button };
        });
        const align = () => {
            const base = area.getBoundingClientRect();
            for (const { mark, button } of pairs) {
                const rect = mark.getBoundingClientRect();
                const height = Math.max(34, rect.height);
                button.style.left = rect.left - base.left + 'px';
                button.style.top = rect.top - base.top - (height - rect.height) / 2 + 'px';
                button.style.width = rect.width + 'px';
                button.style.height = height + 'px';
            }
        };
        align();
        hitObserver = new ResizeObserver(align);
        hitObserver.observe(area);
        const math = area.querySelector('math');
        if (math)
            hitObserver.observe(math);
    }
    function paint() {
        hitObserver?.disconnect();
        const { decomposition, rows } = current();
        const eq = decomposition.equation;
        root.innerHTML = rows
            ? `<p>Isole une inconnue, puis utilise « Substituer » pour la remplacer dans les autres lignes.</p>
         <div class="arena workshop-arena"><div class="arena-scroll">${rows.map(rowMarkup).join('')}</div>${caption}</div>
         <div class="lesson-controls">${systemChoices()}</div>`
            : `<p>Sélectionne les fractions, puis mets-les au même dénominateur. Développe le numérateur et factorise les termes de même degré.</p>
         <div class="equation-readout workshop-fraction" aria-label="Décomposition à construire">
           ${math(eq.left, notation)} <span class="equal" aria-hidden="true">=</span> <span class="workshop-interactive">${playMath(eq.right, notation, 'right', { mark: clickable, selected: pieces })}</span>
         </div><div class="lesson-controls">${algebraChoices()}</div>`;
        root.insertAdjacentHTML('beforeend', `<p class="dialog-error${error ? '' : ' workshop-feedback'}" role="status">${escape(feedback)}</p>
      <div class="dialog-actions">${action('undo', 'Annuler', snapshots.length < 2)}${alternative ? action('alternative', 'Saisir les coefficients') : ''}</div>`);
        attachFractionButtons();
    }
    function workPick(path) {
        const parent = parentOf(path);
        if (pieces.includes(path))
            pieces = pieces.filter(p => p !== path);
        else if (parent && pieces.length && parentOf(pieces[0]) === parent && at(current().decomposition.equation, parent).kind === 'sum')
            pieces.push(path);
        else
            pieces = [path];
        paint();
        Array.from(root.querySelectorAll('[data-work-piece]'))
            .find(button => button.dataset.workPiece === path)?.focus({ preventScroll: true });
    }
    function systemPick(p) {
        const exists = systemPieces.some(item => item.row === p.row && item.side === p.side && item.index === p.index);
        if (exists)
            systemPieces = systemPieces.filter(item => item.index !== p.index);
        else if (systemPieces[0]?.row === p.row && systemPieces[0].side === p.side)
            systemPieces.push(p);
        else
            systemPieces = [p];
        paint();
    }
    function fromPath(board, path) {
        const [side, index] = path.split('.');
        return { row: Number(board.dataset.systemRow), side: side, index: Number(index) };
    }
    function doSystem(systemAction) {
        try {
            const rows = transformForMethod(current().rows, systemAction, 'substitution');
            snapshots.push({ decomposition: current().decomposition, rows });
            systemPieces = [];
            let label = actionLabel(systemAction);
            if (systemAction.kind === 'substitute')
                label = 'On substitue ' + letter(systemAction.variable) + ' dans les autres lignes.';
            text(label);
        }
        catch (e) {
            text(e.message.replace(/\b([xyzw])\b/g, (_, v) => letter('xyzw'.indexOf(v))), true);
        }
        paint();
    }
    bindDrag(root, (paths, board) => {
        const primary = paths.at(-1);
        const { row, side, index } = fromPath(board, primary);
        const data = current().rows[row];
        const terms = expressionTerms(writtenSides(data)[side]);
        const term = terms[index];
        const preview = (replacement) => math(sum(...terms.flatMap((item, i) => i === index ? replacement ? [replacement] : [] : [systemExpr(item)])), notation);
        const node = systemExpr(term);
        const grip = { path: primary, plan: { action: { kind: 'written-move', row, side, term: index, merge: true },
                kind: 'cross', block: primary, side, preview: preview(), caption: 'Dépose le terme de l’autre côté du signe égal.', open: math(node, notation), crossed: math(negative(node), notation) } };
        if (paths[0] === primary + '.0' && term.kind === 'scale') {
            const simple = simpleTerm(term);
            if (simple?.variable !== null && simple?.variable !== undefined) {
                try {
                    const action = factorAction(row, data, side, simple.variable, 'coefficient', index);
                    grip.plan = { action, kind: 'cross', block: primary, side, preview: preview(parameter(simple.variable)), caption: 'Dépose le coefficient dans l’autre membre pour diviser.',
                        open: math(C(simple.q), notation), crossed: math(frac(C(1), C(simple.q)), notation) };
                }
                catch { /* Ce coefficient ne peut pas être saisi séparément. */ }
            }
        }
        return grip;
    }, (path, board) => systemPick(fromPath(board, path)), doSystem, signal);
    root.addEventListener('click', event => {
        const target = event.target;
        const button = target.closest('[data-work]');
        const command = button?.dataset.work;
        if (command) {
            try {
                if (command === 'alternative') {
                    controller.abort();
                    alternative?.();
                    return;
                }
                if (command === 'undo') {
                    if (snapshots.length > 1)
                        snapshots.pop();
                    pieces = [];
                    systemPieces = [];
                    text('Dernière transformation annulée.');
                }
                else if (command === 'identify') {
                    originalRows = powersReady(current().decomposition);
                    snapshots.push({ decomposition: current().decomposition, rows: originalRows });
                    pieces = [];
                    text('On identifie les coefficients de chaque puissance.');
                }
                else if (command === 'complete') {
                    const solution = verifySystem(current().rows, originalRows);
                    if (solution.kind !== 'unique')
                        throw Error('La décomposition doit donner une valeur unique pour chaque coefficient.');
                    controller.abort();
                    onFinish(solution.values.map(str));
                    return;
                }
                else if (command.startsWith('system-')) {
                    const { position: { row, side, index }, simple, row: source } = selection();
                    const operations = {
                        'system-move': { kind: 'written-move', row, side, term: index, merge: true },
                        'system-expand': { kind: 'expand', row, side, term: index },
                        'system-merge': { kind: 'merge', row, side, terms: systemPieces.map(p => p.index) },
                    };
                    const act = command === 'system-divide' ? factorAction(row, source, side, simple.variable, 'coefficient', index)
                        : command.startsWith('system-substitute-') ? { kind: 'substitute', row, variable: simple.variable, numeric: true } : operations[command];
                    doSystem(act);
                    return;
                }
                else {
                    const decomposition = rewriteDecomposition(current().decomposition, command, pieces);
                    snapshots.push({ decomposition });
                    pieces = [];
                    text(command === 'join' ? 'Les fractions sont réunies au même dénominateur.' : command === 'factor' ? 'La puissance commune est mise en facteur.' : 'Le produit est développé.');
                }
            }
            catch (e) {
                text(e.message, true);
            }
            paint();
            return;
        }
        const token = target.closest('[data-row][data-value]');
        if (token) {
            systemPick(fromPath(token.closest('[data-system-row]'), token.dataset.value));
            return;
        }
        const piece = target.closest('[data-work-piece]');
        if (piece && !current().rows)
            workPick(piece.dataset.workPiece);
    }, { signal });
    paint();
}
