import type { Motion, Tracks } from '../sports/athlete';

// What waiting people do with their hands: they look at the watch, put their
// hands on the hips, drum on the ledge, and carry their tea away when they have
// it. Metres and radians of a 1.75 m body, as in sports/motion.ts.

const still = (...v: number[]) => [[0, ...v]];
const act = (
  seconds: number,
  tracks: Tracks,
  fade: [number, number] = [0.35, 0.45],
): Motion => ({ seconds, contact: 0, fade, tracks });

/** The left wrist comes up and the head goes down to it. */
export const WATCH = act(2.4, {
  handL: still(-0.02, 1.2, -0.29),
  elbowL: still(-1, -0.35, 0.05),
  reach: still(1, 0),
  head: still(0.38, 0.1, 0),
  spine: still(0.06, 0, 0),
  curl: still(0.75, 0.3),
});

/** Both hands on the hips, the weight on one leg. */
export const HIPS = act(3.4, {
  handL: still(-0.205, 1.01, 0.0),
  handR: still(0.205, 1.01, 0.0),
  elbowL: still(-1, 0.05, 0.35),
  elbowR: still(1, 0.05, 0.35),
  reach: still(1, 1),
  hip: still(0.03, -0.012, 0),
  spine: still(0.02, 0, 0.05),
  head: [
    [0, 0, 0, 0],
    [0.9, 0.05, 0.2, 0],
    [1.3, 0.05, -0.2, 0],
    [1.7, 0.05, 0.18, 0],
    [2.1, 0.05, -0.1, 0],
    [2.7, 0, 0, 0],
  ],
  curl: still(0.5, 0.5),
});

/** Leans on the ledge and looks over what is cooking. */
export const PEEK = act(3, {
  spine: still(0.2, 0, 0),
  hip: still(0, -0.02, 0.05),
  handR: still(0.2, 1.02, -0.32),
  handL: still(-0.2, 1.02, -0.32),
  elbowR: still(0.9, -0.5, 0.4),
  elbowL: still(-0.9, -0.5, 0.4),
  reach: still(1, 1),
  curl: still(0.12, 0.12),
});

/** Come on! The hand goes up and asks. */
export const CALL = act(1.7, {
  handR: [
    [0, 0.3, 1.2, -0.2],
    [0.35, 0.3, 1.62, -0.24],
    [0.6, 0.42, 1.66, -0.2],
    [0.85, 0.26, 1.66, -0.24],
    [1.1, 0.42, 1.66, -0.2],
    [1.7, 0.3, 1.5, -0.24],
  ],
  elbowR: still(1, -0.6, 0.1),
  reach: still(0, 1),
  curl: still(0.3, 0.05),
});

/** The right hand lies flat under a saucer, for as long as one likes. */
export const CARRY = act(
  Infinity,
  {
    handR: still(0.2, 1.12, -0.3),
    elbowR: still(0.6, -1, 0.3),
    reach: still(0, 1),
    dir: still(1, 0, -0.45),
    face: still(0, 1, 0),
    curl: still(0.3, 0.08),
  },
  [0.3, 0.3],
);

export type Waiting = 'glad' | 'fine' | 'tired' | 'cross';
/** How somebody feels who has `share` of the patience left (1 all … 0 none). */
export const feeling = (share: number): Waiting =>
  share > 0.75
    ? 'glad'
    : share > 0.5
      ? 'fine'
      : share > 0.28
        ? 'tired'
        : 'cross';

const DOES: Record<Waiting, readonly Motion[]> = {
  glad: [PEEK],
  fine: [PEEK, WATCH],
  tired: [WATCH, HIPS],
  cross: [HIPS, CALL, WATCH],
};
const REST: Record<Waiting, number> = {
  glad: 7,
  fine: 5,
  tired: 2.4,
  cross: 0.9,
};

/** What a waiting person does next, and how long they stand still after it. */
export function next(share: number, n: number): { does: Motion; rest: number } {
  const mood = feeling(share),
    list = DOES[mood];
  return { does: list[n % list.length]!, rest: REST[mood] };
}
