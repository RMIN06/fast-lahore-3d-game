import type { MiniGameDef } from '../types';
import { Duel } from './duel';
import { Shooting } from './shooting';

/** Basketball: one against one, free throws or a 60-second shootout. */
export const basketball: MiniGameDef = {
  id: 'basketball',
  title: 'Basketball',
  modes: [
    { id: 'duel', label: '1 v 1' },
    { id: 'freethrows', label: 'Free throws' },
    { id: 'shootout', label: '60-second shootout' },
  ],
  start: (ctx, mode) =>
    mode === 'freethrows' || mode === 'shootout'
      ? new Shooting(ctx, mode)
      : new Duel(ctx),
};
