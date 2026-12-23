// Street cricket with a tape ball: the house rules, without pictures. Nobody
// runs: the walls count the runs. What happens to the ball is decided by where
// it really goes (game.ts); here is only what that means.

export const RUNS = { line: 1, side: 2, lost: 3, far: 4 } as const;

export type OutBy = 'bowled' | 'wall' | 'over' | 'caught' | 'onehand';
export type Wall = 'side' | 'far' | 'back';

export interface Call {
  runs: number;
  out?: OutBy;
  /** Shown big where it happened. */
  label: string;
  /** What a friend shouts. */
  shout: string;
}

const OUT: Record<OutBy, readonly [label: string, shout: string]> = {
  bowled: ['BOWLED!', 'Crate ko laga! Out hai, bhai!'],
  wall: ['WALL ON THE FULL: OUT', 'Seedha deewar pe! Out!'],
  over: ['OVER THE WALL: OUT', 'Out! And you fetch the ball.'],
  caught: ['CAUGHT!', 'Pakar liya! Go and field.'],
  onehand: ['ONE HAND, ONE BOUNCE: OUT', 'One tip, one hand! House rule!'],
};
const HIT: Record<keyof typeof RUNS, readonly [label: string, shout: string]> =
  {
    line: ['PAST THE LINE: 1', 'Chalo, one run.'],
    side: ['SIDE WALL: 2', 'Two! It touched the wall.'],
    lost: ['LOST BALL: 3', 'Lost ball! Everybody search.'],
    far: ['FAR WALL: 4', 'Char! Kya shot hai!'],
  };

/** Follows one ball after the bat has touched it. */
export class Judge {
  bounces = 0;
  best: keyof typeof RUNS | undefined;
  call: Call | undefined;

  private out(by: OutBy) {
    this.call ??= { runs: 0, out: by, label: OUT[by][0], shout: OUT[by][1] };
  }
  private end() {
    const { best } = this;
    this.call ??= best
      ? { runs: RUNS[best], label: HIT[best][0], shout: HIT[best][1] }
      : { runs: 0, label: 'No run', shout: 'Dot ball. Next!' };
  }
  private reach(what: keyof typeof RUNS) {
    if (this.call) return;
    if (!this.best || RUNS[what] > RUNS[this.best]) this.best = what;
  }

  bowled() {
    this.out('bowled');
  }
  bounce() {
    if (!this.call) this.bounces += 1;
  }
  /** Rolled or bounced over the chalk line. */
  line() {
    this.reach('line');
  }
  wall(which: Wall) {
    if (this.call) return;
    // Behind the bat the wall is only the keeper.
    if (which === 'back') return;
    if (this.bounces === 0) this.out('wall');
    else {
      this.reach(which);
      if (which === 'far') this.end();
    }
  }
  over() {
    this.out('over');
  }
  /** Among the boxes in the corner, where nobody finds it. */
  lost() {
    if (this.call) return;
    this.reach('lost');
    this.end();
  }
  /** Somebody has it: in the air, after one bounce with one hand, or picked up. */
  taken(inTheAir: boolean) {
    if (this.call) return;
    if (inTheAir && this.bounces === 0) this.out('caught');
    else if (inTheAir && this.bounces === 1) this.out('onehand');
    else this.end();
  }
  /** Missed, or it lies still. */
  dead() {
    this.end();
  }
}

export interface Round {
  name: string;
  target: number;
  balls: number;
  wickets: number;
  /** Speed of the ball (m/s), slowest and fastest. */
  pace: readonly [number, number];
  /** How far it may move sideways off the ground (m at the bat). */
  turn: number;
  /** Chance of a slower one that fools the eye. */
  slower: number;
  bowler: string;
}
export const ROUNDS: readonly Round[] = [
  {
    name: 'First round',
    target: 8,
    balls: 8,
    wickets: 3,
    pace: [12.5, 14],
    turn: 0.12,
    slower: 0,
    bowler: 'Kashif',
  },
  {
    name: 'Second round',
    target: 12,
    balls: 8,
    wickets: 3,
    pace: [14, 16.5],
    turn: 0.25,
    slower: 0.2,
    bowler: 'Waleed',
  },
  {
    name: 'Last round',
    target: 16,
    balls: 9,
    wickets: 3,
    pace: [15.5, 19],
    turn: 0.36,
    slower: 0.3,
    bowler: 'Tape-ball Tariq',
  },
];

export interface Score {
  runs: number;
  balls: number;
  wickets: number;
}
export const newScore = (): Score => ({ runs: 0, balls: 0, wickets: 0 });
export function count(s: Score, c: Call) {
  s.balls += 1;
  s.runs += c.runs;
  if (c.out) s.wickets += 1;
}
export const won = (s: Score, r: Round) => s.runs >= r.target;
export const finished = (s: Score, r: Round) =>
  won(s, r) || s.balls >= r.balls || s.wickets >= r.wickets;

export interface Stroke {
  /** Speed off the bat (m/s), angle to the side (rad, + is right of the bowler as you look) and upwards. */
  speed: number;
  side: number;
  up: number;
  /** How it felt. */
  feel: 'middle' | 'good' | 'thin';
}
/** Later or earlier than this and the bat meets nothing (s). */
export const REACH = 0.17;

/**
 * What the bat does with the ball. `error` = seconds after the right moment
 * (negative is early). An early swing gets under the ball and sends it up, a
 * late one squeezes it into the ground and to the side.
 */
export function stroke(
  error: number,
  aim: number,
  hard: boolean,
  random: () => number,
): Stroke | undefined {
  const e = Math.abs(error);
  if (e > REACH) return undefined;
  const wild = (random() - 0.5) * 2;
  const feel = e < 0.04 ? 'middle' : e < 0.095 ? 'good' : 'thin';
  const speed =
    (hard ? 25 : 12.5) * (1 - (e / REACH) ** 1.6 * 0.62) * (1 + 0.05 * wild);
  const up =
    (hard ? 0.035 : 0.0) +
    (error < 0 ? e * (hard ? 3.1 : 3.4) : -e * 1.1) +
    0.025 * wild;
  return {
    speed,
    side: aim + error * 1.9 + (feel === 'thin' ? 0.25 : 0.05) * wild,
    up,
    feel,
  };
}

export function verdict(roundsWon: number, runs: number): string {
  if (roundsWon === ROUNDS.length)
    return `You won all three rounds with ${runs} runs. The bat is yours until tomorrow`;
  if (roundsWon === 0) return `${runs} runs and no round. Now you field`;
  return `${roundsWon} of ${ROUNDS.length} rounds and ${runs} runs. Good fight`;
}
