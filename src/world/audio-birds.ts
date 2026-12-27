import type { Bird } from '../systems/audio-scene';

// Which recording of a bird is heard next, and how often. Pure and tested: a
// bird that calls in the same way twice within half a minute sounds like a
// machine, so every bird has several names in the library that take turns.

/**
 * Calls compared with the rules of the hour (systems/audio-scene.ts): the soft,
 * low voices more often, the sharp and the hoarse ones less.
 */
export const SHARE: Record<Bird, number> = {
  sparrow: 0.45,
  myna: 0.6,
  crow: 0.4,
  bulbul: 1.4,
  dove: 1.9,
  kite: 0.8,
  parakeet: 0.6,
};

const TURNS: Record<Bird, readonly string[]> = {
  sparrow: ['sparrow', 'sparrow-2', 'sparrow-3'],
  myna: ['myna', 'myna-2', 'myna-3'],
  crow: ['crow', 'crow-2', 'crow-3'],
  bulbul: ['bulbul', 'bulbul-2', 'bulbul-3'],
  dove: ['dove', 'dove-2', 'dove-3'],
  kite: ['kite'],
  parakeet: ['parakeet', 'parakeet-2'],
};
/** The names of a bird in the library. */
export const turnsOf = (bird: Bird): readonly string[] => TURNS[bird];

/**
 * A name rests this long (s). The engine never plays the take it played last,
 * so a take comes back after two turns at the earliest: half a minute.
 */
export const REST = 15.5;

export class BirdTurns {
  private readonly last = new Map<string, number>();

  /** The name to play now, the longest rested; undefined: all still rest. */
  next(bird: Bird, now: number): string | undefined {
    let name: string | undefined,
      since = now - REST;
    for (const turn of TURNS[bird]) {
      const at = this.last.get(turn) ?? -Infinity;
      if (at > since) continue;
      if (at === since && name) continue;
      since = at;
      name = turn;
    }
    if (name) this.last.set(name, now);
    return name;
  }
}

/** A cricket falls silent when somebody comes this near, and is heard up to there (m). */
export const SHY = 3,
  HEARD = 26;
/** It begins again only when one is this far away, and after this pause (s). */
const CALM = 5,
  PAUSE = 6;

interface Place {
  x: number;
  y: number;
  z: number;
}
/**
 * The one cricket near the player. It keeps its place in the grass while it is
 * within earshot, falls silent when one comes close, and begins again later.
 */
export class NearCricket {
  place: Place | undefined;
  private quietUntil = 0;

  /** 0..1, how loud it is now. `edges`: grassy places, nearest first. */
  update(feet: Place, edges: readonly Place[], now: number): number {
    const away = (p: Place) => Math.hypot(p.x - feet.x, p.z - feet.z);
    if (this.place && away(this.place) > HEARD) this.place = undefined;
    this.place ??= edges.find((e) => away(e) > CALM);
    if (!this.place) return 0;
    const d = away(this.place);
    if (d < SHY) this.quietUntil = now + PAUSE;
    else if (d < CALM && now < this.quietUntil) this.quietUntil = now + 1;
    return now < this.quietUntil ? 0 : 1;
  }
}
