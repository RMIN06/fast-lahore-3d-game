import { CRICKET } from '../sports/courts';
import type { State } from './ai';
import { DEG } from './batting';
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
];
export function nextField(now: FieldName): FieldName {
  const i = FIELDS.findIndex((f) => f.id === now);
  return FIELDS[(i + 1) % FIELDS.length]!.id;
}
const { fields } = CRICKET;
export const spotsOf = (f: FieldName, g: Ground): readonly Spot[] =>
  (f === 'own' && loadOwn(g)) ||
  (fields[
    f in fields ? (f as keyof typeof fields) : 'normal'
  ] as unknown as readonly Spot[]);

// Sockets: the field of your own (field-editor.ts) is built on these.

/** What is wrong with a field, in words for the player; null: nothing. */
export function legal(field: OwnField, ground: Ground): string | null {
  void [field, ground];
  return null;
}
/** The saved field, if there is one and it is legal. */
export function loadOwn(ground: Ground): OwnField | undefined {
  void ground;
  return undefined;
}
export function saveOwn(field: OwnField): void {
  void field;
}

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
