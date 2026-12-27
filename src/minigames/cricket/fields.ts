import { z } from 'zod';
import { readKept, writeKept } from '../../systems/keep';
import { CRICKET } from '../sports/courts';
import type { State } from './ai';
import { DEG } from './batting';
import { KINDS } from './bowling';
import type { Ground } from './play';

// Where the fielders stand.

/** Runs a ball that are needed; undefined without a target. */
export const rate = (s: State) =>
  s.needed === undefined ? undefined : s.needed / Math.max(1, s.balls);

export type FieldName = 'attack' | 'normal' | 'defend' | 'leg' | 'own';
/** Place of a fielder: degrees as seen by the batter, metres from the bat. */
export type Spot = readonly [degrees: number, metres: number];
/** The five men of a field that the player has set. */
export type OwnField = readonly Spot[];

/** What key 9 goes through, in this order. */
export const FIELDS: readonly { id: FieldName; name: string }[] = [
  { id: 'attack', name: 'Close field' },
  { id: 'normal', name: 'Normal field' },
  { id: 'defend', name: 'Deep field' },
  { id: 'leg', name: 'Leg side field' },
  { id: 'own', name: 'Your own field' },
];
/**
 * With the ground the round has all fields, the player's own one once he has
 * saved it; without it the three that were always there.
 */
export function nextField(now: FieldName, ground?: Ground): FieldName {
  const list = FIELDS.filter(({ id }) =>
    id === 'own' ? ground && loadOwn(ground) : id !== 'leg' || ground,
  );
  const i = list.findIndex((f) => f.id === now);
  return list[(i + 1) % list.length]!.id;
}
const { fields } = CRICKET;
export const spotsOf = (f: FieldName, g: Ground): readonly Spot[] =>
  (f === 'own' && loadOwn(g)) ||
  (fields[
    f in fields ? (f as keyof typeof fields) : 'normal'
  ] as unknown as readonly Spot[]);

// ---------------------------------------------------------- what is allowed

/** All in metres. Leg side and deep men: see `faults`. */
export const RULES = {
  /** From the line of the boundary. */
  edge: 1.4,
  /** Half of the strip along the pitch and the way of the bowler. */
  lane: 1.6,
  /** So far behind his stumps the bowler starts. */
  run: 9,
  /** Between two men. */
  apart: 2.5,
  bat: 4,
  /** From here on a man stands deep (30 yards). */
  deep: 27.43,
  mostDeep: 4,
  mostBehind: 2,
};
/** Rounding of a saved field must not make it wrong (m). */
const SLACK = 0.05;

type At = readonly [x: number, z: number];
/** So far behind the stumps the keeper can stand, the usual place first. */
const BACKS = [...new Set(KINDS.map((k) => k.back))].sort((a, b) => b - a);
/**
 * The two men who have their place already, the usual one first: the keeper
 * comes up to the stumps for slow balls.
 */
export const fixedMen = (g: Ground): { name: string; at: readonly At[] }[] => [
  { name: 'keeper', at: BACKS.map((back) => [g.half + back, -0.3] as const) },
  { name: 'bowler', at: [[2.4 - g.half, -1.1]] },
];

/** From degrees and metres to the ground, wherever that is. */
export const atOf = (g: Ground, [deg, m]: Spot): [number, number] => [
  g.crease - Math.cos(deg * DEG) * m,
  -Math.sin(deg * DEG) * m,
];
export const spotOf = (g: Ground, [x, z]: At): Spot => [
  Math.round((Math.atan2(-z, g.crease - x) / DEG) * 100) / 100,
  Math.round(Math.hypot(x - g.crease, z) * 100) / 100,
];

/** The sides of the ground: inward normal, and how far out the line lies. */
function sides({ edge }: Ground) {
  let area = 0;
  edge.forEach((p, i) => {
    const q = edge[(i + 1) % edge.length]!;
    area += p[0] * q[1] - q[0] * p[1];
  });
  const s = Math.sign(area);
  return edge.map((p, i) => {
    const q = edge[(i + 1) % edge.length]!;
    const l = Math.hypot(q[0] - p[0], q[1] - p[1]);
    const x = (-(q[1] - p[1]) / l) * s,
      z = ((q[0] - p[0]) / l) * s;
    return { x, z, d: p[0] * x + p[1] * z };
  });
}
/** The nearest place that is far enough inside the boundary. */
export function inside(g: Ground, [x, z]: At): [number, number] {
  const list = sides(g);
  for (let i = 0; i < 12; i += 1)
    for (const n of list) {
      const short = RULES.edge - (x * n.x + z * n.z - n.d);
      if (short <= 0) continue;
      x += n.x * short;
      z += n.z * short;
    }
  return [x, z];
}

export interface Fault {
  /** Numbers of the men in the field that share it. */
  men: readonly number[];
  why: string;
}
/** Everything that is wrong with a field, the plainest first. */
export function faults(field: OwnField, g: Ground): Fault[] {
  const list: Fault[] = [];
  const men = field.map((s) => atOf(g, s));
  const walls = sides(g);
  men.forEach(([x, z], i) => {
    const say = (why: string) => list.push({ men: [i], why });
    if (walls.some((n) => x * n.x + z * n.z - n.d < RULES.edge - SLACK))
      say('Too close to the boundary');
    if (Math.hypot(x - g.crease, z) < RULES.bat - SLACK)
      say('Too close to the bat');
    else if (Math.abs(z) < RULES.lane - SLACK && x < g.half)
      if (x >= -g.half) say('Nobody may stand on the pitch');
      else if (x > -g.half - RULES.run) say('In the way of the bowler');
    for (const f of fixedMen(g))
      if (
        f.at.some((p) => Math.hypot(x - p[0], z - p[1]) < RULES.apart - SLACK)
      )
        say(`Too close to the ${f.name}`);
    for (let k = 0; k < i; k += 1)
      if (Math.hypot(x - men[k]![0], z - men[k]![1]) < RULES.apart - SLACK)
        list.push({ men: [k, i], why: 'Two men too close together' });
  });
  const all = (ok: (at: At, i: number) => boolean) =>
    men.flatMap((at, i) => (ok(at, i) ? [i] : []));
  // As in the laws. Five on the leg side are allowed: more there never are.
  const behind = all(([x, z]) => x > g.crease && z > 0);
  if (behind.length > RULES.mostBehind)
    list.push({
      men: behind,
      why: 'Only 2 men behind the bat on the leg side',
    });
  // Our own number: the laws count nine fielders, we have five.
  const deep = all((_, i) => field[i]![1] > RULES.deep);
  if (deep.length > RULES.mostDeep)
    list.push({ men: deep, why: 'Only 4 men may stand deep' });
  return list;
}
/** What is wrong with a field, in words for the player; null: nothing. */
export const legal = (field: OwnField, ground: Ground): string | null =>
  faults(field, ground)[0]?.why ?? null;

// ---------------------------------------------------------------- the own one

const KEY = 'cricket-field';
const ownSchema = z
  .array(z.tuple([z.number().min(-180).max(180), z.number().min(0).max(200)]))
  .length(CRICKET.fields.normal.length);
/** For a browser that keeps nothing: at least until the page is closed. */
let kept: OwnField | undefined;

/** The saved field, if there is one and it is legal. */
export function loadOwn(ground: Ground): OwnField | undefined {
  const own = kept ?? readKept<OwnField | null>(KEY, ownSchema, null);
  return own && !legal(own, ground) ? own : undefined;
}
export function saveOwn(field: OwnField): void {
  kept = writeKept(KEY, field) ? undefined : field;
}

/**
 * Where a man stands: in plain words, and what cricket calls it. + degrees are
 * the off side, all batters are right-handed.
 */
export function placeName([deg, m]: Spot): { plain: string; name: string } {
  const a = Math.abs(deg),
    off = deg > 0;
  const deep = m > RULES.deep,
    close = m < 13;
  const side = off ? 'off side' : 'leg side';
  const plain =
    a < 12
      ? `Straight${deep ? ', far out' : close ? ', close' : ''}`
      : `${a < 65 ? 'In front' : a < 105 ? 'Beside the bat' : 'Behind the bat'}, ${side}`;
  const name =
    a < 28
      ? `${deep ? 'Long' : close ? 'Silly mid' : 'Mid'}-${off ? 'off' : 'on'}`
      : a < 65
        ? off
          ? deep
            ? 'Deep cover'
            : 'Cover'
          : deep
            ? 'Deep mid-wicket'
            : 'Mid-wicket'
        : a < 105
          ? off
            ? 'Point'
            : 'Square leg'
          : off
            ? a < 145
              ? 'Gully'
              : 'Slip'
            : 'Fine leg';
  return { plain, name };
}

// ------------------------------------------------------------ on the ground

/** Where a field stands on this ground; nobody stands outside. */
export function placeField(
  g: Ground,
  spots: readonly Spot[],
): [number, number][] {
  return spots.map(([deg, m]) => {
    const dx = -Math.cos(deg * DEG),
      dz = -Math.sin(deg * DEG);
    const d = Math.min(m, reachOf(g, deg * DEG) - 1.4);
    return [g.crease + dx * d, dz * d];
  });
}
/** Metres from the bat to the boundary in a direction. */
export function reachOf(g: Ground, angle: number): number {
  const dx = -Math.cos(angle),
    dz = -Math.sin(angle);
  let best = Infinity;
  g.edge.forEach((p, i) => {
    const q = g.edge[(i + 1) % g.edge.length]!;
    const ex = q[0] - p[0],
      ez = q[1] - p[1];
    const den = dx * ez - dz * ex;
    if (Math.abs(den) < 1e-9) return;
    const px = p[0] - g.crease,
      pz = p[1];
    const t = (px * ez - pz * ex) / den,
      s = (px * dz - pz * dx) / den;
    if (t > 0 && s >= 0 && s <= 1) best = Math.min(best, t);
  });
  return best;
}

export function chooseField(s: State): FieldName {
  const r = rate(s);
  if (r === undefined) return s.balls <= 4 ? 'defend' : 'normal';
  return r > 1.7 ? 'defend' : r < 0.8 && s.balls > 4 ? 'attack' : 'normal';
}

/**
 * The captain has seen where the last boundaries went: the nearest man moves
 * there and leaves a gap somewhere else. `hits` in degrees, newest last.
 */
export function moveField(
  spots: readonly Spot[],
  hits: readonly { deg: number; high: boolean }[],
): Spot[] {
  const list = [...spots];
  const moved = new Set<number>();
  for (const h of hits.slice(-2).reverse()) {
    let who = -1,
      near = Infinity;
    list.forEach(([deg, m], i) => {
      if (m < 18 || moved.has(i)) return;
      const d = Math.abs(deg - h.deg) + (h.high && m < 36 ? 20 : 0);
      if (d < near) {
        near = d;
        who = i;
      }
    });
    if (who < 0) continue;
    moved.add(who);
    list[who] = [h.deg, h.high ? Math.max(50, list[who]![1]) : list[who]![1]];
  }
  return list;
}
