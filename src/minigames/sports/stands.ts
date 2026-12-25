import cafeSeats from '../../../data/details/seats.json';
import south from '../../../data/details/south.json';
import sports from '../../../data/details/sports.json';
import { hash } from '../../systems/npc';
import type { Court } from './courts';
import { planOf } from './equipment';
import type { Place } from './watchers';

// Where people can watch a sport: on the team benches art/south.py draws, on
// garden benches near the court (seats.json) and standing where
// data/details/sports.json (`watch`) says.

export type Sport = keyof typeof sports.watch;

interface Watch {
  /** Groups who stand: metres along and across the court, how many. */
  stand?: { at: number[]; n: number; out?: number }[];
  /** Benches of seats.json up to this far from the middle of the court (m). */
  benches?: number;
  /** Single places on benches of the room: where, which way, how high. */
  sit?: { at: number[]; to: number[]; top: number }[];
  /** Share of the bench places that are taken. */
  full?: number;
}

const { shelter } = sports.drawnStands;
/** Shoulder to shoulder, with some air (m). */
const APART = 0.72;

const faces = (x: number, z: number, tx: number, tz: number) =>
  Math.atan2(-(tx - x), -(tz - z));

/** The seats of the blue team benches along the fence of one court. */
export function shelterSeats(
  { edge }: Pick<Court, 'edge'>,
  spec: readonly (readonly (string | number)[])[],
): { x: number; z: number; yaw: number }[] {
  const [nw, ne, se, sw] = [...edge] as [number, number][];
  const mx = edge.reduce((n, p) => n + p[0], 0) / edge.length,
    mz = edge.reduce((n, p) => n + p[1], 0) / edge.length;
  const sides = { n: [nw, ne], s: [sw, se], w: [nw, sw], e: [ne, se] } as const;
  return spec.flatMap(([side, t]) => {
    const [a, b] = sides[side as keyof typeof sides] as [
      [number, number],
      [number, number],
    ];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const d = [(b[0] - a[0]) / l, (b[1] - a[1]) / l] as const;
    const x = a[0] + (b[0] - a[0]) * (t as number),
      z = a[1] + (b[1] - a[1]) * (t as number);
    let n = [-d[1], d[0]] as const;
    if (n[0] * (mx - x) + n[1] * (mz - z) < 0) n = [-n[0], -n[1]] as const;
    const deep = shelter.in - shelter.seatBack;
    return shelter.places.map((k) => {
      const sx = x + n[0] * deep + d[0] * k,
        sz = z + n[1] * deep + d[1] * k;
      return { x: sx, z: sz, yaw: faces(sx, sz, sx + n[0], sz + n[1]) };
    });
  });
}

/** Everybody's place for one sport; the same ones every time. */
export function places(sport: Sport, court: Court): Place[] {
  const watch = sports.watch[sport] as Watch;
  const { center, u, v, y } = court;
  const full = watch.full ?? 0.8;
  const out: Place[] = [];
  let group = 0;
  const taken = (key: string) => (hash(`${sport}:${key}`) % 100) / 100 < full;

  const team = sport === 'futsal' || sport === 'basketball';
  if (team)
    shelterSeats(court, south[sport].shelters).forEach((s, i) => {
      if (taken(`team:${i}`))
        out.push({
          ...s,
          y: shelter.floor,
          seat: shelter.top,
          group: group + Math.floor(i / shelter.places.length),
        });
    });
  group += 10;

  if (watch.benches)
    cafeSeats.spots.forEach((s, i) => {
      const far = Math.hypot(s.x - center[0], s.z - center[1]);
      if (s.kind !== 'bench' || !s.top || far > watch.benches!) return;
      // Only benches from which one sees the court.
      const front =
        (-Math.sin(s.yaw) * (center[0] - s.x) -
          Math.cos(s.yaw) * (center[1] - s.z)) /
        far;
      if (front < 0.35 || Math.abs(s.y - y) > 0.4) return;
      const side = [Math.cos(s.yaw), -Math.sin(s.yaw)] as const;
      for (const k of [-0.36, 0.36])
        if (taken(`bench:${i}:${k}`))
          out.push({
            x: s.x + side[0] * k,
            z: s.z + side[1] * k,
            y: s.y,
            yaw: s.yaw,
            seat: s.top,
            group: group + i,
          });
    });
  group += 200;

  // Chairs that are put up for the game, and the high one of the referee.
  const { items = [] } = planOf(sport);
  const north = Math.atan2(-u[0], -u[1]);
  items.forEach(({ what, at, turn = 0 }, i) => {
    const high = what === 'highchair';
    if (!high && (what !== 'chair' || !taken(`chair:${i}`))) return;
    const [a, b] = at as [number, number];
    out.push({
      x: center[0] + u[0] * a + v[0] * b,
      z: center[1] + u[1] * a + v[1] * b,
      y: y + (high ? 0.965 : 0),
      yaw: north + (turn * Math.PI) / 180,
      seat: high ? 0.475 : 0.445,
      group: high ? 900 + i : 800,
    });
  });
  watch.sit?.forEach(({ at, to, top }) => {
    const [a, b] = at as [number, number];
    const dir = [
      u[0] * to[0]! + v[0] * to[1]!,
      u[1] * to[0]! + v[1] * to[1]!,
    ] as const;
    const x = center[0] + u[0] * a + v[0] * b,
      z = center[1] + u[1] * a + v[1] * b;
    out.push({
      x,
      z,
      y,
      yaw: faces(x, z, x + dir[0], z + dir[1]),
      seat: top,
      group: 700,
    });
  });

  watch.stand?.forEach(({ at, n }, g) => {
    const [a, b] = at as [number, number];
    // Along the side of the court, or across it behind an end.
    const along = Math.abs(b) / court.width > Math.abs(a) / court.length;
    for (let i = 0; i < n; i += 1) {
      const wobble = ((hash(`${sport}:${g}:${i}`) % 100) / 100 - 0.5) * 0.3;
      const k = (i - (n - 1) / 2) * APART;
      const pa = a + (along ? k : wobble),
        pb = b + (along ? wobble : k);
      const x = center[0] + u[0] * pa + v[0] * pb,
        z = center[1] + u[1] * pa + v[1] * pb;
      // They look at the game in front of them, not all at one point.
      const ta = along ? pa * 0.5 : 0;
      out.push({
        x,
        z,
        y,
        yaw: faces(x, z, center[0] + u[0] * ta, center[1] + u[1] * ta),
        group: group + g,
      });
    }
  });
  return out;
}
