import type { BoardHud, MiniGameHud } from '../minigames/types';
import type { Vec2 } from '../types/campus';

// The numbers behind the small map: where a place of the campus lies on it, how
// much it shows, the way drawn on it, and when it is to be seen. No React, no canvas.
//
// The map is a lying rectangle and turns with the player: ahead is up, and the
// player's mark stands low in it, so that more of what lies ahead is seen. Yaw is
// that of three.js, 0 looks north and it grows to the left, so the map turns
// clockwise by the same angle.

/**
 * Metres from the player's mark to the upper edge: standing, running, in a car that
 * stands and in one that is fast.
 */
export const REACH = { foot: 46, run: 62, car: 100, fast: 150 } as const;
/** Metres a second at which the map has stepped back all the way: on foot, at the wheel. */
const FULL_RUN = 6.5,
  FULL_DRIVE = 16;
/** Slower than this is standing or strolling: the map stays close (m/s). */
const STROLL = 2.2;
/** Size of the drawn picture of the campus (px per metre). */
export const DRAWN = 3;
/** How fast the reach follows (1/s): getting in is a soft step back. */
const FOLLOW = 1.6;
/** The mark of the player stands so far down the map (0 top, 1 bottom). */
export const MARK_AT = 0.7;
/** A room smaller than this needs no map (m²): one sees all of it. */
export const SMALL_ROOM = 30;

/** Pixels from the player's mark to each edge of the map. */
export interface MapBox {
  left: number;
  right: number;
  up: number;
  down: number;
}
/** The box of a map that is `width` by `height` pixels. */
export const boxOf = (width: number, height: number): MapBox => ({
  left: width / 2,
  right: width / 2,
  up: height * MARK_AT,
  down: height * (1 - MARK_AT),
});

export interface OnMap {
  /** From the player's mark, to the right and down (px). */
  x: number;
  y: number;
  /** It lies further away and was put on the edge. */
  far: boolean;
}

/**
 * A place [x, z] seen by somebody at `from`. What lies outside sticks to the edge,
 * `rim` pixels inside it, in its direction.
 */
export function onMap(
  [x, z]: Readonly<Vec2>,
  from: Readonly<Vec2>,
  yaw: number,
  reach: number,
  box: MapBox,
  rim = 0,
): OnMap {
  const k = box.up / reach,
    dx = (x - from[0]) * k,
    dz = (z - from[1]) * k,
    cos = Math.cos(yaw),
    sin = Math.sin(yaw);
  let right = dx * cos - dz * sin,
    down = dx * sin + dz * cos;
  const wide = right > 0 ? box.right - rim : box.left - rim,
    high = down > 0 ? box.down - rim : box.up - rim;
  const fits = Math.min(
    right === 0 ? Infinity : wide / Math.abs(right),
    down === 0 ? Infinity : high / Math.abs(down),
  );
  const far = fits < 1;
  if (far) {
    right *= fits;
    down *= fits;
  }
  return { x: right, y: down, far };
}

/** How much the map shows at this speed (m/s): the faster, the further ahead. */
export function reachFor(riding: boolean, speed: number): number {
  const [near, wide, full] = riding
    ? [REACH.car, REACH.fast, FULL_DRIVE]
    : [REACH.foot, REACH.run, FULL_RUN];
  const from = riding ? 0 : STROLL;
  const t = Math.max(0, Math.min(1, (speed - from) / (full - from)));
  return near + (wide - near) * t;
}

/** The speed `dt` seconds later, without the jumps of single steps. */
export const speedAfter = (was: number, measured: number, dt: number): number =>
  measured + (was - measured) * Math.exp(-2.5 * dt);

/** The ground a room covers (m²). */
export function areaOf(polygon: readonly Readonly<Vec2>[]): number {
  let twice = 0;
  polygon.forEach(([x, z], i) => {
    const [nx, nz] = polygon[(i + 1) % polygon.length]!;
    twice += x * nz - nx * z;
  });
  return Math.abs(twice) / 2;
}

/**
 * The way to the goal as the points of a line on the drawn picture: from where the
 * player is now along the rest of `way`. Without a way it is the straight line.
 * `way` holds [x, y, z] in metres.
 */
export function routeOnSheet(
  way: readonly (readonly [number, number, number])[] | undefined,
  from: Readonly<Vec2>,
  goal: Readonly<Vec2>,
  corner: Readonly<Vec2>,
): string {
  const at = (x: number, z: number) =>
    `${((x - corner[0]) * DRAWN).toFixed(0)},${((z - corner[1]) * DRAWN).toFixed(0)}`;
  if (!way || way.length < 2) return `${at(...from)} ${at(...goal)}`;
  // The stretch one is on: what lies behind is walked already.
  let leg = 0,
    off = Infinity;
  for (let i = 0; i + 1 < way.length; i += 1) {
    const a = way[i]!,
      b = way[i + 1]!,
      dx = b[0] - a[0],
      dz = b[2] - a[2],
      long = dx * dx + dz * dz,
      t = long
        ? Math.max(
            0,
            Math.min(1, ((from[0] - a[0]) * dx + (from[1] - a[2]) * dz) / long),
          )
        : 0,
      away = Math.hypot(a[0] + dx * t - from[0], a[2] + dz * t - from[1]);
    if (away < off) {
      off = away;
      leg = i;
    }
  }
  let line = at(...from);
  for (let i = leg + 1; i < way.length; i += 1)
    line += ` ${at(way[i]![0], way[i]![2])}`;
  return line;
}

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
 * Moves the picture so that `from` lies under the player's mark. The picture has
 * its left upper corner at `corner` (metres) and hangs with it at the mark; `radius`
 * is the distance in pixels from the mark to the upper edge.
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
  /** One stands in a small room: there is nothing to find on a map. */
  small?: boolean;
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
  if (m.picture || m.free || m.quiet || m.film || m.small) return false;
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
