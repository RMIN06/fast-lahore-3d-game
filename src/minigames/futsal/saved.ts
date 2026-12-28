import { z } from 'zod';
import { readKept } from '../../systems/keep';
import { VIEWS } from './control';
import type { View } from './control';

// What can be set before a match, and how you had it the last time. Small: the
// start screen for friends reads it before the game itself is loaded.

/** Seconds of a half, and what the menu calls it. */
export const HALVES = [45, 120, 300, 600] as const;
export const TIMES = ['2 x 45 s', '2 x 2 min', '2 x 5 min', '2 x 10 min'];
export const LEVELS = ['easy', 'normal', 'hard'] as const;
export const LEVEL_NAMES = ['Easy', 'Normal', 'Hard'];
export const VIEW_NAMES = ['From the side', 'Behind the player'];

// New with the view from the side: everybody begins on Easy once.
export const SETUP = 'futsal-setup-2';
export const setupSchema = z.object({
  time: z.number().int().min(0).max(3),
  level: z.number().int().min(0).max(2),
  view: z.number().int().min(0).max(1),
});
export const FIRST = { time: 1, level: 0, view: 0 };

export const savedSetup = () => readKept(SETUP, setupSchema, FIRST);
/** How you saw it last. */
export const savedView = (): View => VIEWS[savedSetup().view]!;
