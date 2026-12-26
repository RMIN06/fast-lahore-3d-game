import type { MiniGameDef } from '../types';
import type { Level } from './think';
import { FutsalMatch } from './match';
import { Penalties } from './penalties';

// Futsal on the futsal court: matches against students and a penalty shootout.

export const futsal: MiniGameDef = {
  id: 'futsal',
  title: 'Futsal',
  modes: [
    { id: '3v3', label: '3 v 3 (choose the time)' },
    { id: '5v5', label: '5 v 5 (choose the time)' },
    { id: 'quick', label: 'Quick 3 v 3 (2 x 45 seconds)' },
    { id: 'penalties', label: 'Penalty shootout' },
  ],
  start(ctx, mode) {
    if (mode === 'penalties') return new Penalties(ctx);
    const shootout = (level: Level) => new Penalties(ctx, level);
    return mode === 'quick'
      ? new FutsalMatch(ctx, {
          size: 3,
          time: 0,
          extra: 120,
          shootout,
        })
      : new FutsalMatch(ctx, {
          size: mode === '5v5' ? 5 : 3,
          extra: 120,
          shootout,
        });
  },
};
