import type { BoardHud, MiniGameHud } from '../minigames/types';
import type { Vec2 } from '../types/campus';

// The numbers behind the round mini-map: where a place of the campus lies on the
// dial, and when the dial is to be seen. No React, no canvas.
//
// The dial turns with the player: ahead is up. Yaw is that of three.js, 0 looks
// north and it grows to the left, so the map turns clockwise by the same angle.

/** Metres from the player to the rim. */
export const REACH = { foot: 60, car: 110 } as const;
/** Size of the drawn picture of the campus (px per metre). */
export const DRAWN = 3;
/** How fast the reach follows (1/s): getting in is a soft step back. */
const FOLLOW = 1.6;

export interface OnDial {
  /** From the middle, to the right and down (in the unit of `radius`). */
  x: number;
  y: number;
  /** It lies further away and was put on the rim. */
  far: boolean;
}

/** A place [x, z] seen by somebody at `from`; what is too far sticks to the rim. */
export function onDial(
  [x, z]: Readonly<Vec2>,
  from: Readonly<Vec2>,
  yaw: number,
  reach: number,
  radius: number,
  rim = radius,
): OnDial {
  const k = radius / reach,
    dx = (x - from[0]) * k,
    dz = (z - from[1]) * k,
    cos = Math.cos(yaw),
    sin = Math.sin(yaw);
  let right = dx * cos - dz * sin,
    down = dx * sin + dz * cos;
  const away = Math.hypot(right, down),
    far = away > rim;
  if (far) {
    right *= rim / away;
    down *= rim / away;
  }
  return { x: right, y: down, far };
}

/** Where the N stands on the rim. */
export const northOn = (yaw: number, rim: number): Vec2 => [
  Math.sin(yaw) * rim,
  -Math.cos(yaw) * rim,
];

/** The same direction as `yaw`, at most half a turn from `last`: nothing spins back at south. */
export function unwound(yaw: number, last: number): number {
  const turn = 2 * Math.PI;
  return yaw + Math.round((last - yaw) / turn) * turn;
}

/** The reach `dt` seconds later. */
export const reachAfter = (now: number, wanted: number, dt: number): number =>
  Math.abs(wanted - now) < 0.05
    ? wanted
    : wanted + (now - wanted) * Math.exp(-FOLLOW * dt);

/**
 * Moves the picture so that `from` lies in the middle of the dial. The picture has
 * its left upper corner at `corner` (metres) and hangs with it in the middle.
 */
export function sheetTransform(
  from: Readonly<Vec2>,
  corner: Readonly<Vec2>,
  yaw: number,
  reach: number,
  radius: number,
): string {
  const px = (corner[0] - from[0]) * DRAWN,
    pz = (corner[1] - from[1]) * DRAWN;
  return `rotate(${yaw.toFixed(4)}rad) scale(${(radius / reach / DRAWN).toFixed(4)}) translate(${px.toFixed(1)}px,${pz.toFixed(1)}px)`;
}

/** What decides whether the map is there. */
export interface Moment {
  /** The switch in the settings. */
  wanted: boolean;
  /** The campus stands and the player is in it. */
  ready: boolean;
  /** A menu, the phone, a talk, the large map. */
  covered: boolean;
  /** The phone is up as a camera, or friends take a group photo. */
  picture: boolean;
  /** The free camera of the development view. */
  free: boolean;
  /** Under the big tree: nothing on the screen but the place. */
  quiet: boolean;
  /** A film about how to play. */
  film: boolean;
  game?:
    | {
        /** The player walks (or drives) by themselves. */
        moves: boolean;
        ownsCamera: boolean;
        /** Its start card or its menu is open. */
        waits: boolean;
        hud?:
          | (Pick<MiniGameHud, 'classroom' | 'story' | 'world' | 'own'> & {
              board?: BoardHud;
            })
          | undefined;
      }
    | undefined;
}

/** On foot and at the wheel, also in games that lead over the campus; never over a panel. */
export function mapShown(m: Moment): boolean {
  if (!m.wanted || !m.ready || m.covered) return false;
  if (m.picture || m.free || m.quiet || m.film) return false;
  const { game } = m;
  if (!game) return true;
  if (!game.moves || game.waits) return false;
  const { hud } = game;
  // A table, a story and the sports on the TV screen have the corner themselves.
  if (hud?.board || hud?.story || hud?.own) return false;
  if (hud?.world?.photo || hud?.world?.brief) return false;
  // The run to the roll call looks over your shoulder with a camera of its own.
  return !game.ownsCamera || Boolean(hud?.classroom);
}
