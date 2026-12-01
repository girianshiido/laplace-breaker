import { families } from './content.js';
import { type LabSettings } from './lab.js';
import { lessons } from './academy.js';
import { errorLabels, masteryStatus, modeLabels, modeDescription, skillLabels, type Mastery, type Skill } from './mastery.js';
import { escape } from './render.js';

export type Section = 'campaign' | 'transforms' | 'academy' | 'lab' | 'mastery';
export const sectionLabels: Record<Section, string> = { transforms: 'Transformées', campaign: 'Campagne', academy: 'Académie', lab: 'Laboratoire', mastery: 'Maîtrise' };
export const skills = Object.keys(skillLabels) as Skill[];

export function sectionOf(hash: string): Section | undefined {
  return Object.hasOwn(sectionLabels, hash) ? hash as Section : undefined;
}
export function nav(section: Section) {
  return `<nav class="section-nav" aria-label="Parcours du jeu">${Object.entries(sectionLabels).map(([id, label]) =>
    `<a href="#${id}"${section === id ? ' aria-current="page"' : ''}>${label}</a>`).join('')}</nav>`;
}

export function academy(mastery: Mastery) {
  return `<section class="portal" aria-labelledby="academy-title"><h1 id="academy-title" tabindex="-1">Académie</h1>
    <p class="muted">Révise une propriété, puis applique-la à une nouvelle expression.</p>
    <div class="portal-grid">${skills.map(skill => `<button class="lesson-card" type="button" data-action="lesson" data-value="${skill}">
      <strong>${skillLabels[skill]}</strong><span>${lessons[skill].objective}</span>
      <small>${masteryStatus(mastery[skill])}</small></button>`).join('')}</div></section>`;
}
const field = (label: string, name: string, choices: Record<string, string>, selected: string) =>
  `<label class="field">${label}<select name="${name}">${Object.entries(choices).map(([key, text]) =>
    `<option value="${key}"${selected === key ? ' selected' : ''}>${text}</option>`).join('')}</select></label>`;

export function laboratory(settings: LabSettings) {
  return `<section class="portal" aria-labelledby="lab-title"><h1 id="lab-title" tabindex="-1">Laboratoire</h1>
    <p class="muted">Compose une série d’équations du premier ordre. La graine permet de retrouver la même série.</p>
    <form class="lab-form" data-action="start-lab">
      <div class="lab-grid">
        ${field('Second membre', 'family', { M: 'Tous', ...families }, settings.family)}
        ${field('Pôles', 'poles', { X: 'Tous', S: 'Simples', R: 'Répétés' }, settings.poles)}
        ${field('Donnée initiale', 'initial', { M: 'Mixte', Z: 'Nulle', N: 'Non nulle' }, settings.initial)}
        ${field('Coefficient de y′', 'leading', { M: 'Mixte', U: 'Unitaire', N: 'Non unitaire' }, settings.leading)}
        ${field('Mode', 'mode', modeLabels, settings.mode)}
        ${field('Nombre d’exercices', 'count', { 1: '1', 3: '3', 5: '5', 10: '10', 0: 'Illimité' }, String(settings.count))}
        <label class="field">Graine (facultative)<input type="text" name="seed" inputmode="numeric" pattern="[0-9]{1,10}" maxlength="10" placeholder="Aléatoire"></label>
      </div>
      <p class="muted" id="lab-mode-help">${modeDescription[settings.mode]}</p>
      <label class="toggle"><input type="checkbox" name="formula"${settings.formula ? ' checked' : ''}> Autoriser le formulaire</label>
      <label class="toggle"><input type="checkbox" name="hints"${settings.hints ? ' checked' : ''}> Autoriser les indices</label>
      <p class="dialog-error" role="alert"></p>
      <button class="primary" type="submit">Démarrer la série</button>
    </form></section>`;
}

export function progress(mastery: Mastery) {
  return `<section class="portal" aria-labelledby="mastery-title"><h1 id="mastery-title" tabindex="-1">Maîtrise</h1>
    <p class="muted">Le guidage et les indices demandés comptent comme aide. L’autonomie régulière exige au moins trois réussites sans aide et au moins la moitié des tentatives réussies sans aide.</p>
    <div class="portal-grid">${skills.map(skill => {
      const row = mastery[skill];
      const detail = Object.entries(errorLabels).flatMap(([kind, label]) => {
        const amount = row?.errors[kind as keyof typeof errorLabels];
        return amount ? [`${escape(label)} (${amount})`] : [];
      });
      return `<article class="skill-card"><h2>${skillLabels[skill]}</h2><p class="skill-status">${masteryStatus(row)}</p>
        <dl><div><dt>Tentatives</dt><dd>${row?.attempts ?? 0}</dd></div><div><dt>Sans aide</dt><dd>${row?.independent ?? 0}</dd></div><div><dt>Avec aide</dt><dd>${row?.assisted ?? 0}</dd></div></dl>
        ${detail.length ? `<p class="muted">Erreurs rencontrées · ${detail.join(', ')}</p>` : ''}
        ${row?.last ? `<p class="muted">Dernière tentative · ${new Date(row.last).toLocaleDateString('fr-FR')}</p>` : ''}
        <button type="button" data-action="lesson" data-value="${skill}">Pratiquer</button></article>`;
    }).join('')}</div></section>`;
}
