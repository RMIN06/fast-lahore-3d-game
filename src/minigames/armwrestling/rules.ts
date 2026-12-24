// Arm wrestling, best of three rounds. A round is a row of beats. In a PUSH
// beat a ring closes round the hands and one click at the right moment pushes;
// in a HOLD beat the opponent pushes and the player holds against it. Holding
// costs strength, so it is only good while it is needed. Pure numbers: 0 is
// upright, 1 the opponent's hand on the table, −1 the player's.

export interface Opponent {
  /** Seconds a ring needs to close, and how much that varies. */
  ring: number;
  vary: number;
  /** How far off a click may be (s): perfect, good. */
  perfect: number;
  good: number;
  /** What a perfect and a good push gain, and a missed one loses. */
  gain: readonly [number, number];
  miss: number;
  /** The opponent's own push: chance of a beat, seconds, speed (1/s). */
  attack: number;
  seconds: number;
  force: number;
  /** Seconds between "holds against you" and the push. */
  warning: number;
}

/** Three opponents, easy to strong. */
export const OPPONENTS = {
  easy: {
    ring: 1.25,
    vary: 0.1,
    perfect: 0.075,
    good: 0.19,
    gain: [0.32, 0.2],
    miss: 0.06,
    attack: 0.32,
    seconds: 1,
    force: 0.34,
    warning: 0.75,
  },
  medium: {
    ring: 1.02,
    vary: 0.17,
    perfect: 0.055,
    good: 0.13,
    gain: [0.24, 0.1],
    miss: 0.22,
    attack: 0.42,
    seconds: 1.15,
    force: 0.8,
    warning: 0.6,
  },
  strong: {
    ring: 0.86,
    vary: 0.24,
    perfect: 0.042,
    good: 0.1,
    gain: [0.21, 0.07],
    miss: 0.28,
    attack: 0.51,
    seconds: 1.2,
    force: 1,
    warning: 0.55,
  },
} as const satisfies Record<string, Opponent>;
export type OpponentId = keyof typeof OPPONENTS;

export type Hit = 'perfect' | 'good' | 'early' | 'late';
export interface Beat {
  kind: 'rest' | 'push' | 'hold';
  /** Seconds since it began. */
  t: number;
  /** Push: the ring meets the hands. Hold: the warning ends. Rest: it is over. */
  at: number;
  hit?: Hit;
}

/** A fresh arm stops nearly the whole push, a tired one much less. */
const STOPS = 0.98,
  TIRED = 0.4;
const DRAIN = 0.3,
  REST = 0.32;
/** Both get tired: after this long every push counts more, so that a round ends. */
const LONG = 35;

export class Round {
  lean = 0;
  /** Strength left for holding, 0..1. */
  strength = 1;
  time = 0;
  beat: Beat = { kind: 'rest', t: 0, at: 1 };
  /** How the last push went; the game takes it away. */
  last: Hit | undefined;
  private attacks = 0;

  constructor(
    readonly opponent: Opponent,
    private readonly random: () => number,
  ) {}

  /** 1 the player has won, −1 lost, 0 goes on. */
  get winner(): -1 | 0 | 1 {
    return this.lean >= 1 ? 1 : this.lean <= -1 ? -1 : 0;
  }
  /** The opponent pushes at this moment. */
  get attacked() {
    return this.beat.kind === 'hold' && this.beat.t >= this.beat.at;
  }
  private get weight() {
    return 1 + Math.max(0, this.time - LONG) / 20;
  }
  private shift(by: number) {
    this.lean = Math.min(1, Math.max(-1, this.lean + by * this.weight));
  }

  /** The player pushes. One try for every ring. `since`: seconds after the last update. */
  push(since = 0): Hit | undefined {
    const { beat, opponent: o } = this;
    if (beat.kind !== 'push' || beat.hit || this.winner) return undefined;
    const t = beat.t + since,
      off = Math.abs(t - beat.at);
    beat.hit = this.last =
      off <= o.perfect
        ? 'perfect'
        : off <= o.good
          ? 'good'
          : t < beat.at
            ? 'early'
            : 'late';
    this.shift(
      beat.hit === 'perfect'
        ? o.gain[0]
        : beat.hit === 'good'
          ? o.gain[1]
          : -o.miss,
    );
    return beat.hit;
  }

  update(dt: number, holding: boolean) {
    if (this.winner) return;
    const { beat, opponent: o } = this;
    this.time += dt;
    beat.t += dt;
    if (this.attacked) {
      const stops = holding
        ? TIRED + (STOPS - TIRED) * this.strength ** 0.5
        : 0;
      this.shift(-o.force * (1 - stops) * dt);
    }
    this.strength = Math.min(
      1,
      Math.max(0, this.strength + (holding ? -DRAIN : REST) * dt),
    );
    if (this.winner) return;
    if (beat.kind === 'push') {
      if (!beat.hit && beat.t > beat.at + o.good) {
        beat.hit = this.last = 'late';
        this.shift(-o.miss);
      }
      if (beat.t > beat.at + o.good) this.next('rest');
    } else if (beat.kind === 'hold') {
      if (beat.t > beat.at + o.seconds) this.next('rest');
    } else if (beat.t > beat.at) this.next();
  }

  private next(kind?: 'rest') {
    const { opponent: o, random } = this;
    if (kind) {
      this.beat = { kind, t: 0, at: 0.3 + 0.45 * random() };
      return;
    }
    // Never three pushes of the opponent in a row.
    const attack = this.attacks < 2 && random() < o.attack;
    this.attacks = attack ? this.attacks + 1 : 0;
    this.beat = attack
      ? { kind: 'hold', t: 0, at: o.warning }
      : { kind: 'push', t: 0, at: o.ring + o.vary * (2 * random() - 1) };
  }
}

/** Best of three. */
export const ROUNDS_TO_WIN = 2;
