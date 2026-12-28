import type { Session } from '../../minigames/types';

// Somebody who looks on at a game that has no picture from outside: one line
// says so, and he may walk about. The room closes it with the match.

export class Onlooker implements Session {
  readonly freeMovement = true;
  readonly ownsCamera = false;
  update() {}
  hud() {
    return {
      score: 'Your friends play',
      status: 'This game cannot be watched. You hear how it ended.',
      help: 'Esc: stop watching',
      keys: [],
    };
  }
  result() {
    return undefined;
  }
  dispose() {}
}
