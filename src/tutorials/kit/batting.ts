import { circle, shade } from './paint';
import type { C, Point } from './paint';
import { person, skins } from './person';
import type { Look, Mood } from './person';
import { blend, change, poses, ready } from './poses';
import { bat } from './things';
import { clamp, ease, lerp } from './time';

// A batsman holds one thing with two hands, which no single pose can say. Here
// the bat leads: its grip goes along a line, the hands follow it.

/** drive along the ground, loft over the fielders, pull to the side, block. */
export type Shot = 'drive' | 'loft' | 'pull' | 'block';
export interface Batsman {
  x: number;
  /** The ground under the feet. */
  y: number;
  h: number;
  look?: Look;
  shot?: Shot;
  /** 0 stance, 0.35 bat back, 0.55 meets the ball, 1 the end of the swing. */
  k?: number;
  /** Time, for the little taps of the bat while he waits. */
  t?: number;
  mood?: Mood;
  /** The ball comes from the left. */
  flip?: boolean;
}

/** [k, grip x, grip up (both parts of the height), angle of the bat (90 = down)]. */
type Key = readonly [k: number, x: number, up: number, turn: number];
const START: readonly Key[] = [
  [0, 0.13, 0.43, 104],
  [0.35, -0.1, 0.62, 232],
];
const SWING: Record<Shot, readonly Key[]> = {
  drive: [
    [0.55, 0.2, 0.47, 76],
    [0.74, 0.27, 0.68, -30],
    [1, 0.14, 0.8, -112],
  ],
  loft: [
    [0.55, 0.21, 0.5, 62],
    [0.74, 0.22, 0.78, -58],
    [1, 0.02, 0.84, -152],
  ],
  pull: [
    [0.55, 0.2, 0.6, 14],
    [0.74, 0.12, 0.7, -62],
    [1, -0.04, 0.76, -170],
  ],
  block: [
    [0.55, 0.2, 0.48, 98],
    [1, 0.2, 0.48, 98],
  ],
};
const LONG = 0.42;
const lunge = change(ready, {
  lean: 16,
  twist: 12,
  legR: [-24, 5, 8],
  legL: [34, 5, 26],
});
const end = change(ready, {
  lean: 2,
  twist: 34,
  legR: [-20, 5, 14],
  legL: [24, 5, 10],
});

/**
 * Draws him with his bat. Gives back where the middle of the blade is, so that
 * the ball can start from there: at k = 0.55 that is the place of the hit.
 */
export function batsman(c: C, b: Batsman): Point {
  const k = clamp(b.k ?? 0),
    keys = [...START, ...SWING[b.shot ?? 'drive']];
  let i = 0;
  while (i < keys.length - 2 && k > keys[i + 1]![0]) i += 1;
  const from = keys[i]!,
    to = keys[i + 1]!,
    part = clamp((k - from[0]) / (to[0] - from[0]));
  const q = i === 0 ? ease.smooth(part) : i === 1 ? ease.in(part) : part;
  const tap = k === 0 && b.t !== undefined ? 5 * Math.sin(b.t * 6) : 0;
  const gx = lerp(from[1], to[1], q) * b.h,
    gy = -lerp(from[2], to[2], q) * b.h,
    turn = ((lerp(from[3], to[3], q) + tap) * Math.PI) / 180;
  const ux = Math.cos(turn),
    uy = Math.sin(turn);
  c.save();
  c.translate(b.x, b.y);
  if (b.flip) c.scale(-1, 1);
  const stance = change(ready, {
    twist: -10,
    legR: [-12, 7, 18],
    legL: [16, 7, 20],
  });
  const pose = poses(k, [
    [0, stance],
    [0.35, blend(stance, change(ready, { twist: -34, lean: 4 }), 0.8)],
    [0.55, lunge],
    [1, b.shot === 'block' ? lunge : end],
  ]);
  const look = b.look ?? {
    wear: 'sport',
    top: '#1aa6b4',
    bottom: '#176f86',
    shoes: '#fff',
    helmet: '#24356f',
  };
  const top: Point = [gx - ux * 0.045 * b.h, gy - uy * 0.045 * b.h];
  const blade = () => {
    c.save();
    c.translate(gx, gy);
    c.rotate(turn);
    bat(c, LONG * b.h);
    c.restore();
  };
  // Behind his back the bat is behind him.
  const back = k > 0.12 && k < 0.44;
  if (back) blade();
  person(c, {
    x: 0,
    y: 0,
    h: b.h,
    look,
    pose,
    turn: 38,
    mood: b.mood ?? 'plain',
    ...(b.t === undefined ? {} : { t: b.t }),
    hands: { right: [gx, gy], left: top },
  });
  if (!back) blade();
  const skin = look.skin ?? skins[1];
  for (const [x, y] of [top, [gx, gy]] as const)
    circle(
      c,
      x,
      y,
      0.03 * b.h,
      look.helmet ? '#f4f1ea' : skin,
      shade(skin, -0.5),
      1.6,
    );
  c.restore();
  const far = LONG * 0.68 * b.h;
  return [b.x + (b.flip ? -1 : 1) * (gx + ux * far), b.y + gy + uy * far];
}
