import type { MiniGameDef } from '../types';
import { FutsalMatch } from './match';
import { Penalties } from './penalties';

// Futsal on the futsal court: matches against students and a penalty shootout.

export const futsal: MiniGameDef = {
  id: 'futsal',
  title: 'Futsal',
  modes: [
    { id: '3v3', label: '3 v 3 (5-minute halves)' },
    { id: '5v5', label: '5 v 5 (5-minute halves)' },
    { id: 'quick', label: 'Quick 3 v 3 (45-second halves)' },
    { id: 'penalties', label: 'Penalty shootout' },
  ],
  start(ctx, mode) {
    if (mode === 'penalties') return new Penalties(ctx);
    return new FutsalMatch(
      ctx,
      mode === '5v5' ? 5 : 3,
      mode === 'quick' ? 45 : 300,
    );
  },
};
