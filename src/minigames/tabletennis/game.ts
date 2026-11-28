import { RallyGame, buildTable } from '../rally-game';
import { TABLE_TENNIS } from '../rally';
import type { MiniGameDef } from '../types';

// Table tennis in the C block basement: 1v1 against an NPC. Games to 11
// (win by two, serve changes every two points), or a quick game to 5.

export const tabletennis: MiniGameDef = {
  id: 'tabletennis',
  title: 'Table tennis',
  modes: [
    { id: 'game', label: 'Game to 11' },
    { id: 'quick', label: 'Quick game to 5' },
  ],
  start: (ctx, mode) =>
    new RallyGame(
      ctx,
      {
        name: 'tabletennis',
        rules: TABLE_TENNIS,
        reach: 1.9,
        flight: 0.75,
        arc: 0.35,
        hitHeight: 0.95,
        spread: 0.6,
        window: 0.22,
        skill: 0.8,
        ballRadius: 0.02,
        ballColor: '#f6a33a',
        camera: [1.8, 1.9],
        build: buildTable,
      },
      mode === 'quick' ? 5 : 11,
    ),
};
