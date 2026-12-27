// When a footstep sounds and how loud it is: pure rules, unit tested. The
// recordings are played by src/world/audio-engine.ts; src/game/AudioDriver.tsx
// asks for the player's steps and src/world/audio-director.ts for the steps of
// the people around.

export type Gait = 'walk' | 'run';

/**
 * Where in the gait cycle of the recorded movements a foot takes the weight
 * (left, right; 0..1, the left foot is furthest forward at 0). Measured on the
 * real clips, and the test measures them again.
 */
export const CONTACTS: Record<Gait, readonly [number, number]> = {
  walk: [0.97, 0.46],
  run: [0.03, 0.53],
};
/** Faster than this is running (m/s), as in systems/character.ts. */
const RUNS_FROM = 3;
/** Slower than this the feet only shuffle. */
const WALKS_FROM = 0.35;

/** True when the cycle passed `at` on its way from `from` to `to` (all 0..1). */
export function passed(from: number, to: number, at: number): boolean {
  const way = to - from - Math.floor(to - from);
  const until = at - from - Math.floor(at - from);
  return until > 0 && until <= way;
}

/** Tells from a gait cycle when a foot lands. */
export class PhaseSteps {
  private last = -1;

  /** Call once a frame; `phase` is undefined while the person does not walk. */
  update(phase: number | undefined, gait: Gait): boolean {
    const from = this.last;
    this.last = phase ?? -1;
    // The first picture of a walk only says where the cycle begins.
    if (phase === undefined || from < 0 || from === phase) return false;
    const [a, b] = CONTACTS[gait];
    return passed(from, phase, a) || passed(from, phase, b);
  }
}

/** Ground one step covers (m): longer the faster someone goes. */
export const stepLength = (speed: number) =>
  Math.min(2.05, Math.max(0.5, 0.34 + 0.2625 * speed));

export interface OwnMove {
  /** Ground really covered since the last frame (m). */
  moved: number;
  /** Ground the keys asked for, and how much of it was made in that direction. */
  asked: number;
  made: number;
  dt: number;
  grounded: boolean;
  seated: boolean;
  /** Gait cycle of the visible body; undefined in first person. */
  phase: number | undefined;
}

/** Less than this share of the asked way: pushed against or along a wall. */
const BLOCKED = 0.6;
/** Off the ground this long is a jump or a fall, not a kerb (s). */
const AIRBORNE = 0.12;

/** The player's own steps. */
export class OwnSteps {
  private readonly body = new PhaseSteps();
  private speed = 0;
  private asked = 0;
  private made = 0;
  private walked = 0;
  private air = 0;

  /** The gait of the foot that lands in this frame, if one does. */
  update(m: OwnMove): Gait | undefined {
    const k = 1 - Math.exp(-m.dt / 0.08);
    this.asked += (m.asked - this.asked) * k;
    this.made += (m.made - this.made) * k;
    this.air = m.grounded ? 0 : this.air + m.dt;
    // A teleport or a seat is a new start.
    if (m.seated || m.moved > 2 || this.air > AIRBORNE) return this.rest();
    if (m.dt > 0) this.speed += (m.moved / m.dt - this.speed) * k;
    // Without a key nobody walks, whatever still moves the body.
    if (m.asked === 0 && this.asked < 1e-3) return this.rest();
    if (this.speed < WALKS_FROM || this.made < BLOCKED * this.asked)
      return this.rest();
    const gait: Gait = this.speed > RUNS_FROM ? 'run' : 'walk';
    if (m.phase !== undefined) {
      this.walked = 0;
      return this.body.update(m.phase, gait) ? gait : undefined;
    }
    this.body.update(undefined, gait);
    this.walked += m.moved;
    const length = stepLength(this.speed);
    if (this.walked < length) return undefined;
    this.walked = Math.min(this.walked - length, length / 2);
    return gait;
  }

  /** The next walk begins with half a step. */
  private rest(): undefined {
    this.body.update(undefined, 'walk');
    this.walked = 0.5 * stepLength(1.6);
    return undefined;
  }
}

/** Only so many other people are heard walking, and only this near (m). */
export const OTHERS = 3;
export const OTHERS_FROM = 1.5;
export const OTHERS_TO = 11;

/**
 * Marks the nearest walkers: fills `into` with their indexes, nearest first,
 * and returns how many there are. `distance` gives metres, or Infinity for
 * someone who cannot be heard.
 */
export function nearestFew(
  count: number,
  distance: (i: number) => number,
  into: number[],
  most = OTHERS,
): number {
  let n = 0;
  for (let i = 0; i < count; i += 1) {
    const d = distance(i);
    if (d >= OTHERS_TO) continue;
    let at = n;
    while (at > 0 && distance(into[at - 1]!) > d) at -= 1;
    if (at >= most) continue;
    n = Math.min(n + 1, most);
    for (let j = n - 1; j > at; j -= 1) into[j] = into[j - 1]!;
    into[at] = i;
  }
  return n;
}

/** Any take but the last one. */
export function nextTake(count: number, last: number, random: number): number {
  if (count < 2) return 0;
  if (last < 0 || last >= count) return Math.floor(random * count) % count;
  const pick = Math.floor(random * (count - 1)) % (count - 1);
  return pick >= last ? pick + 1 : pick;
}

/** Small differences that keep steps from sounding like a machine. */
export interface StepSound {
  gain: number;
  rate: number;
  cutoff: number;
}
/** Walking is soft, running a little firmer, a landing firmer still. */
export function stepSound(
  how: Gait | 'land',
  r: () => number,
  into: StepSound = { gain: 1, rate: 1, cutoff: 20000 },
): StepSound {
  const db = (how === 'walk' ? 0 : how === 'run' ? 3 : 4) + (r() - 0.5) * 3;
  into.gain = Math.pow(10, db / 20);
  into.rate =
    (how === 'walk' ? 1 : how === 'run' ? 1.05 : 0.94) *
    (1 + (r() - 0.5) * 0.1);
  into.cutoff = (how === 'walk' ? 5200 : 7500) * (1 + (r() - 0.5) * 0.3);
  return into;
}
