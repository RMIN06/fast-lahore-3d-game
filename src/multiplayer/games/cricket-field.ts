import { create } from 'zustand';
import {
  atOf,
  faults,
  inside,
  placeName,
  RULES,
  spotOf,
} from '../../minigames/cricket/fields';
import { groundOf } from '../../minigames/cricket/ground';
import { cricketCourt } from '../../minigames/sports/courts';
import type { Venue } from '../../minigames/venue';

// The field map and the list of roles for cricket with friends: what is
// allowed, who does what, and the store between the match and the screen
// (CricketField.tsx). The match writes everything but the wishes, the screen
// writes only the wishes and closes itself. Metres as the match has them: x along the pitch, the
// batter at +x, z across.

export type Role = 'bat' | 'run' | 'wait' | 'bowl' | 'field' | 'keep';

export interface CricketFieldState {
  open: 'map' | 'roles' | undefined;
  places: readonly {
    id: string;
    name: string;
    x: number;
    z: number;
    mine: boolean;
    bot: boolean;
  }[];
  layouts: readonly { id: string; name: string }[];
  layout: string | undefined;
  roles: readonly { id: string; name: string; role: Role }[];
  /** What can still be asked for. */
  free: readonly Role[];
  /** The captain: he can also give a role to somebody else. */
  mayDecide: boolean;
  wantPlace?: { x: number; z: number } | undefined;
  wantLayout?: string | undefined;
  wantRole?: { id: string; role: Role } | undefined;
}

export const useCricketField = create<CricketFieldState>()(() => ({
  open: undefined,
  places: [],
  layouts: [],
  layout: undefined,
  roles: [],
  free: [],
  mayDecide: false,
}));
/** The player is done with the map or the list; what he wanted stays. */
export const closeField = () => useCricketField.setState({ open: undefined });

// ------------------------------------------------------------------ places

export type At = readonly [x: number, z: number];

/** The oval; only its height above the sea depends on the venue. */
export const GROUND = groundOf(cricketCourt({ y: 0 } as Venue));

/** Why nobody may stand there, in words for the player; undefined: he may. */
export function placeFault(
  x: number,
  z: number,
  others: readonly At[] = [],
): string | undefined {
  // The same rules as for a field of your own in the game for one.
  const [fault] = faults([spotOf(GROUND, [x, z])], GROUND);
  if (fault) return fault.why;
  return others.some((o) => Math.hypot(x - o[0], z - o[1]) < RULES.apart)
    ? 'Too close to another player'
    : undefined;
}
/** `others`: where the other fielders stand, if that matters too. */
export const placeAllowed = (
  x: number,
  z: number,
  others: readonly At[] = [],
): boolean => placeFault(x, z, others) === undefined;

/** Rings of the search, and the steps on each of them (m). */
const STEP = 0.25;
/** No forbidden spot is wider than this, also with others beside it (m). */
const SEARCH = 30;

/** The place itself if it is allowed, else the nearest one that is. */
export function nearestAllowed(
  x: number,
  z: number,
  others: readonly At[] = [],
): { x: number; z: number } {
  const [cx, cz] = inside(GROUND, [x, z]);
  if (placeAllowed(cx, cz, others)) return { x: cx, z: cz };
  for (let r = STEP; r <= SEARCH; r += STEP) {
    const n = Math.max(8, Math.ceil((2 * Math.PI * r) / STEP));
    let best: { x: number; z: number } | undefined,
      near = Infinity;
    for (let i = 0; i < n; i += 1) {
      const a = (i / n) * 2 * Math.PI;
      const at = { x: cx + Math.cos(a) * r, z: cz + Math.sin(a) * r };
      const far = Math.hypot(at.x - x, at.z - z);
      if (far >= near || !placeAllowed(at.x, at.z, others)) continue;
      near = far;
      best = at;
    }
    if (best) return best;
  }
  return { x: cx, z: cz };
}

/** One step with the keys: anywhere inside the boundary, also over the pitch. */
export function walkOnMap(
  [x, z]: At,
  up: number,
  right: number,
  metres: number,
): [number, number] {
  const long = Math.hypot(up, right);
  if (!long) return [x, z];
  return inside(GROUND, [
    x - (up / long) * metres,
    z - (right / long) * metres,
  ]);
}

/** "In front, off side · 24 m", as the batter sees it. */
export function placeText(x: number, z: number): string {
  const spot = spotOf(GROUND, [x, z]);
  return `${placeName(spot).plain} · ${Math.round(spot[1])} m`;
}

/**
 * The part of the ground the map shows, in metres. Up is towards the bowler,
 * as the fielder sees the ground before the ball: x goes down, z to the left.
 */
export const VIEW = (() => {
  const zs = GROUND.edge.map((p) => -p[1]),
    ys = GROUND.edge.map((p) => p[0]);
  const left = Math.min(...zs) - 2,
    top = Math.min(...ys) - 2;
  const low = Math.max(...ys, atOf(GROUND, [180, RULES.bat])[0]) + 2;
  return {
    left,
    top,
    width: Math.max(...zs) + 2 - left,
    height: low - top,
  };
})();
/** From a point on the page to the ground; `box` is where the map is drawn. */
export function underPointer(
  px: number,
  py: number,
  box: { left: number; top: number; width: number; height: number },
): [number, number] {
  const k = Math.min(box.width / VIEW.width, box.height / VIEW.height);
  const z = (px - box.left - box.width / 2) / k + VIEW.left + VIEW.width / 2;
  const y = (py - box.top - box.height / 2) / k + VIEW.top + VIEW.height / 2;
  return [y, -z];
}

// ------------------------------------------------------------------- roles

/** Who does what at the start, by place in the team. The computer keeps. */
export function rolesFor(teamSize: number, batting: boolean): Role[] {
  const first: Role[] = batting ? ['bat', 'run'] : ['bowl'];
  const rest: Role = batting ? 'wait' : 'field';
  return Array.from(
    { length: Math.max(0, Math.floor(teamSize)) },
    (_, i) => first[i] ?? rest,
  );
}
/**
 * Everybody one role further, so that each has his turn: the next one bowls;
 * the runner bats, the first who waits runs, and the batter waits at the end.
 */
export const rotate = (roles: readonly Role[]): Role[] =>
  roles.map((_, i) => roles[(i + roles.length - 1) % roles.length]!);

/** In the list: what he does. On a button: what he could do. */
export const ROLE_WORDS: Record<Role, { does: string; ask: string }> = {
  bat: { does: 'bats', ask: 'Bat' },
  run: { does: 'runs', ask: 'Run' },
  wait: { does: 'waits', ask: 'Wait' },
  bowl: { does: 'bowls', ask: 'Bowl' },
  keep: { does: 'keeps wicket', ask: 'Keep wicket' },
  field: { does: 'fields', ask: 'Field' },
};
const ORDER = Object.keys(ROLE_WORDS) as Role[];

/** The free roles for somebody who has `now`, each once, in a fixed order. */
export const rolesToAsk = (free: readonly Role[], now?: Role): Role[] =>
  ORDER.filter((r) => r !== now && free.includes(r));
/** The list from the batter or bowler down. */
export const byRole = <T extends { role: Role }>(roles: readonly T[]): T[] =>
  [...roles].sort((a, b) => ORDER.indexOf(a.role) - ORDER.indexOf(b.role));
