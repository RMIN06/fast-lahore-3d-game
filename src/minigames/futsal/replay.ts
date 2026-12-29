import type { Object3D } from 'three';
import type { Athlete } from '../sports/athlete';
import type { Net } from '../sports/net';
import { Tape } from '../sports/tape';

// The last seconds of the match for the replay of a goal: all players and the
// referee, the ball and both nets. sports/tape.ts keeps them, sports/replay.ts
// shows them when one plays alone; a room still has the short repeat of party.ts.

export class MatchTape extends Tape {
  constructor(
    people: () => readonly Athlete[],
    ball: Object3D,
    nets: readonly Net[],
  ) {
    super({ people, things: [ball], nets }, 4);
  }

  /** The ball is known already; rooms still name it. */
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- see above
  override record(dt: number, _ball?: Object3D) {
    super.record(dt);
  }
  /** Everybody as they were `ago` seconds before the last picture. */
  ago(seconds: number) {
    this.show(this.to - seconds);
  }
}
