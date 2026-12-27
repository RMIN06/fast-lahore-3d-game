import { initRapier } from '../systems/physics';

// Everything that arrives after the title page (see App.tsx).
export { GameScreen } from './GameScreen';
export { fetchPlayParts } from './play-parts';

/** Starts physics early: it only needs the processor for a moment. */
export const wakeUp = (): Promise<unknown> => initRapier();
