import type { Detail, Settings } from './save';
import { FIXED, STEPS } from './quality';
import type { Quality } from './quality';

// Graphics choice (ARCHITECTURE §7): the named choices are fixed steps of the
// quality table; Automatic follows the step the governor measured as smooth.
// Single details (shadows, plants, ...) can be set apart from the rest.

export type Preset = Quality;
export type GraphicsSettings = Pick<Settings, 'graphics' | 'detail'>;

let automatic = 2;
/** Called by QualityDriver whenever the measured step changes. */
export const setAutomaticStep = (step: number): void => {
  automatic = step;
};

export const stepOf = (graphics: Settings['graphics']): number =>
  graphics === 'auto' ? automatic : FIXED[graphics];

/** The values each detail takes over from the step of its own level. */
const PARTS: Record<keyof Detail, readonly (keyof Quality)[]> = {
  sharpness: ['scale'],
  shadows: ['shadows', 'shadowMapSize', 'shadowEvery'],
  plants: ['plants', 'grass'],
  people: ['npcCap'],
  distance: ['viewDistance'],
  effects: ['mirror', 'post', 'ao', 'msaa'],
};

const cache = new Map<string, Preset>();

/** The same object comes back for the same choice, so effects can depend on it. */
export function presetOf({ graphics, detail = {} }: GraphicsSettings): Preset {
  const step = stepOf(graphics);
  const own = (Object.keys(PARTS) as (keyof Detail)[]).filter((k) => detail[k]);
  if (!own.length) return STEPS[step]!;
  const key = `${step} ${own.map((k) => `${k}:${detail[k]}`).join(' ')}`;
  let preset = cache.get(key);
  if (!preset) {
    preset = { ...STEPS[step]! };
    for (const k of own) {
      const from = STEPS[FIXED[detail[k]!]]!;
      for (const part of PARTS[k])
        Object.assign(preset, { [part]: from[part] });
    }
    cache.set(key, preset);
  }
  return preset;
}
