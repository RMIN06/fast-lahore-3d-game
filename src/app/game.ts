import { init as initNavmesh } from 'recast-navigation';
import { initRapier } from '../systems/physics';

// Everything that arrives after the title page (see App.tsx).
export { GameScreen } from './GameScreen';

/** Starts physics and walking maps early: they only need the processor for a moment. */
export const wakeUp = (): Promise<unknown> =>
  Promise.all([initRapier(), initNavmesh()]);
