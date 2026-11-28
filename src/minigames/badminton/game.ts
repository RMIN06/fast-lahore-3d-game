import { RallyGame, buildBadmintonCourt } from '../rally-game';
import { BADMINTON } from '../rally';
import type { MiniGameDef } from '../types';

// Badminton on the badminton court: a 1v1 rally against an NPC. Rally
// scoring to 21 (win by two, capped at 30), or a quick game to 7.

export const badminton: MiniGameDef = {
  id: 'badminton',
  title: 'Badminton',
  modes: [
    { id: 'game', label: 'Game to 21' },
    { id: 'quick', label: 'Quick game to 7' },
  ],
  start: (ctx, mode) =>
    new RallyGame(
      ctx,
      {
        name: 'badminton',
        rules: BADMINTON,
        reach: 4.5,
        flight: 1.2,
        arc: 3,
        hitHeight: 1.9,
        spread: 2,
        window: 0.32,
        skill: 0.82,
        ballRadius: 0.04,
        ballColor: '#ffffff',
        camera: [3.5, 3.2],
        build: buildBadmintonCourt,
      },
      mode === 'quick' ? 7 : 21,
    ),
};
