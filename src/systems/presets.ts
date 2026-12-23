import type { Settings } from './save';
import { FIXED, STEPS } from './quality';
import type { Quality } from './quality';

// Graphics choice (ARCHITECTURE §7): Low, Medium and High are fixed steps of the
// quality table; Automatic follows the step the governor measured as smooth.

export type Preset = Quality;

let automatic = 2;
/** Called by QualityDriver whenever the measured step changes. */
export const setAutomaticStep = (step: number): void => {
  automatic = step;
};

export const stepOf = (graphics: Settings['graphics']): number =>
  graphics === 'auto' ? automatic : FIXED[graphics];

export const presetOf = (graphics: Settings['graphics']): Preset =>
  STEPS[stepOf(graphics)]!;
