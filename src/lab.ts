import { families, generatedLevel, type Family, type Level } from './content.js';
import { type Mode } from './mastery.js';

const modes = { g: 'guided', a: 'autonomous', e: 'expert' } as const;
type ModeCode = keyof typeof modes;
export interface LabSettings {
  family: Family | 'M'; poles: 'X' | 'S' | 'R'; initial: 'M' | 'Z' | 'N'; leading: 'M' | 'U' | 'N';
  mode: Mode; formula: boolean; hints: boolean; count: 0 | 1 | 3 | 5 | 10;
}
export interface LabSpec { settings: LabSettings; seed: number; index: number }
export const labDefaults: LabSettings = { family: 'M', poles: 'X', initial: 'M', leading: 'M', mode: 'autonomous', formula: true, hints: true, count: 5 };
const simple: Family[] = ['H', 'C', 'E'];
const repeated: Family[] = ['R', 'D'];
function available(settings: LabSettings): Family[] {
  const list = settings.poles === 'S' ? simple : settings.poles === 'R' ? repeated : [...simple, ...repeated];
  return settings.family === 'M' ? list : list.filter(family => family === settings.family);
}
export function labID({ settings, seed, index }: LabSpec): string {
  const mode = (Object.keys(modes) as ModeCode[]).find(code => modes[code] === settings.mode) ?? 'a';
  return 'G2-' + settings.family + settings.poles + settings.initial + settings.leading + mode +
    Number(settings.formula) + Number(settings.hints) + '-' + seed.toString(36) + '-' + settings.count + '-' + index;
}
export function readLabID(id: string): LabSpec | undefined {
  const parts = /^G2-([MHCRED])([XSR])([MZN])([MUN])([gae])([01])([01])-(0|[1-9a-z][0-9a-z]{0,6})-(0|1|3|5|10)-(0|[1-9]\d{0,6})$/.exec(id);
  if (!parts) return undefined;
  const [, family, poles, initial, leading, mode, formula, hints, hex, count, ordinal] = parts;
  const seed = parseInt(hex, 36);
  const index = Number(ordinal);
  const settings = { family, poles, initial, leading, mode: modes[mode as ModeCode], formula: formula === '1', hints: hints === '1', count: Number(count) } as LabSettings;
  if (seed > 0xffffffff || settings.count && index >= settings.count || !available(settings).length) return undefined;
  return { settings, seed, index };
}
export function resolveLab(spec: LabSpec): Level {
  const { settings, seed, index } = spec;
  const options = available(settings);
  if (!options.length) throw Error('Ce second membre ne convient pas à la famille de pôles choisie.');
  const batch = Math.floor(index / 10);
  let state = (seed ^ Math.imul(batch, 2654435761)) >>> 0;
  const random = () => state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
  const variants = new Set<string>();
  let level: Level | undefined;
  for (let attempt = 0; variants.size <= index % 10 && attempt < 512; attempt++) {
    const family = options[Math.floor(random() / 0x100000000 * options.length)];
    const proposal = generatedLevel(family, random());
    const a = settings.leading === 'U' ? 1 : settings.leading === 'N' ? 2 + proposal.a % 2 : proposal.a;
    const homogeneousCoefficient = family === 'H' ? 1 + Math.floor(random() / 0x100000000 * 16) : proposal.b;
    const b = typeof proposal.forcing === 'object' && family === 'D' && proposal.forcing.kind === 'exp' ? -a * proposal.forcing.rate : homogeneousCoefficient;
    const forcing = typeof proposal.forcing === 'object' && family === 'E' && proposal.forcing.kind === 'exp'
      ? { ...proposal.forcing, rate: -b - 1 } : proposal.forcing;
    const initial = settings.initial === 'Z' ? 0 : settings.initial === 'N' ? proposal.initial || -1 : proposal.initial;
    const signature = JSON.stringify([a, b, forcing, initial]);
    if (variants.has(signature)) continue;
    variants.add(signature);
    level = { ...proposal, a, b, forcing, initial, id: labID(spec), title: families[family], lab: spec };
  }
  if (!level || variants.size <= index % 10) throw Error('La série ne contient pas assez de variantes avec ces paramètres.');
  return level;
}
