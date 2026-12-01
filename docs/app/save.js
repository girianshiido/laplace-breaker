import { directions, trainingCount } from './training.js';
import { loadMastery, validMode } from './mastery.js';
import { apply, initialState, labels } from './engine.js';
import { findLevel, levels } from './content.js';
import { defaultNotation } from './render.js';
export const key = 'laplace-breaker-v1';
export const fresh = () => ({ actions: [], cursor: 0, steps: [], errors: 0, hints: 0 });
const defaults = () => ({
    mode: 'autonomous', mastery: {}, notation: defaultNotation, sound: false, current: '', sessions: {}, completed: [], stars: {}, transforms: { direct: [], inverse: [] },
});
export function awardStars(save, id, session, mode) {
    const score = mode !== 'guided' && !session.hints && session.errors <= 1 ? 3
        : session.hints <= 2 && session.errors <= 3 ? 2 : 1;
    save.stars[id] = Math.max(save.stars[id] ?? 0, score);
}
export function remember(level, session, action) {
    if (session.cursor >= 350)
        throw Error('L’historique est plein. Annule quelques étapes ou recommence l’exercice.');
    const step = apply(level, stateOf(level, session), action);
    session.actions = [...session.actions.slice(0, session.cursor), action];
    session.steps = [...session.steps.slice(0, session.cursor), step];
    session.cursor++;
    return step;
}
export const stateOf = (level, session) => session.steps[session.cursor - 1]?.state ?? initialState(level);
function validAction(value) {
    if (!value || typeof value !== 'object')
        return false;
    const a = value;
    if (typeof a.kind !== 'string' || !Object.hasOwn(labels, a.kind))
        return false;
    const kind = a.kind;
    if (kind === 'direct' || kind === 'inverse' || kind === 'validate' || kind === 'swap')
        return true;
    const path = (p) => typeof p === 'string' && /^(left|right)(\.\d{1,2}){0,16}$/.test(p);
    if (['add', 'subtract', 'multiply', 'divide'].includes(kind)) {
        return path(a.source) || (typeof a.input === 'string' && a.input.length <= 100 && ['s', 'p'].includes(String(a.variable)));
    }
    if (a.variable !== undefined && a.variable !== 's' && a.variable !== 'p')
        return false;
    return Array.isArray(a.paths) && a.paths.length <= 32 && a.paths.every(path) &&
        (a.values === undefined || Array.isArray(a.values) && a.values.length <= 4 && a.values.every(v => typeof v === 'string' && v.length <= (kind === 'derive' || kind === 'split-written' ? 100 : 40)));
}
const count = (value) => Number.isInteger(value) ? Math.min(10000, Math.max(0, Number(value))) : 0;
export function load() {
    const data = defaults();
    try {
        const raw = localStorage.getItem(key);
        if (!raw)
            return { data, recovered: false };
        if (raw.length > 2000000)
            throw Error();
        const stored = JSON.parse(raw);
        if (stored.version !== 1)
            throw Error();
        data.notation = { variable: stored.notation?.variable === 'p' ? 'p' : 's', causal: stored.notation?.causal !== false };
        data.mode = validMode(stored.mode);
        for (const direction of directions) {
            const results = stored.transforms?.[direction];
            if (Array.isArray(results)) {
                data.transforms[direction] = [...new Set(results.filter((index) => typeof index === 'number' && Number.isInteger(index) && index >= 0 && index < trainingCount))];
            }
        }
        data.mastery = loadMastery(stored.mastery);
        data.sound = stored.sound === true;
        data.current = findLevel(stored.current)?.id ?? '';
        const gameIds = Object.keys(stored.sessions ?? {}).filter(id => /^G[12]-/.test(id)).slice(-12);
        if (/^G[12]-/.test(data.current) && !gameIds.includes(data.current))
            gameIds.push(data.current);
        const available = [...levels, ...gameIds.flatMap(id => findLevel(id) ?? [])];
        let recovered = false;
        for (const level of available) {
            const old = stored.sessions?.[level.id];
            if (!old || !Array.isArray(old.actions))
                continue;
            const session = fresh();
            for (const action of old.actions.slice(0, 350)) {
                if (!validAction(action)) {
                    recovered = true;
                    break;
                }
                try {
                    remember(level, session, action);
                }
                catch {
                    recovered = true;
                    break;
                }
            }
            session.cursor = Math.min(count(old.cursor), session.steps.length);
            session.errors = count(old.errors);
            session.hints = count(old.hints);
            data.sessions[level.id] = session;
            if (session.steps.some(step => step.state.domain === 'complete'))
                data.completed.push(level.id);
        }
        if (Array.isArray(stored.completed)) {
            for (const level of available)
                if (stored.completed.includes(level.id) && !data.completed.includes(level.id)) {
                    data.completed.push(level.id);
                }
        }
        for (const id of data.completed) {
            const score = stored.stars?.[id];
            data.stars[id] = Number.isInteger(score) && score >= 1 && score <= 3 ? score : 1;
        }
        return { data, recovered };
    }
    catch {
        return { data, recovered: true };
    }
}
export function persist(save) {
    try {
        const sessions = Object.fromEntries(Object.entries(save.sessions).map(([id, { actions, cursor, errors, hints }]) => [id, { actions, cursor, errors, hints }]));
        localStorage.setItem(key, JSON.stringify({ ...save, version: 1, sessions }));
        return true;
    }
    catch {
        return false;
    }
}
