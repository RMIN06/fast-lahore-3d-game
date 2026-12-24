// The way to a place as the player walks it: how much is left, and where the
// marks on the ground lie. Pure; src/game/Guide.tsx asks the walking map for
// the way and draws it.

export type Point = readonly [number, number, number];

const gap = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[2] - b[2]);

/** The nearest point of the way: which stretch, how far along it, how far off. */
export function nearestOn(way: readonly Point[], at: Point) {
  let best = { leg: 0, t: 0, off: Infinity };
  for (let i = 0; i + 1 < way.length; i += 1) {
    const a = way[i]!,
      b = way[i + 1]!;
    // Another floor of the same stairwell is not the way.
    if (Math.min(Math.abs(a[1] - at[1]), Math.abs(b[1] - at[1])) > 2.6)
      continue;
    const dx = b[0] - a[0],
      dz = b[2] - a[2];
    const long = dx * dx + dz * dz;
    const t = long
      ? Math.max(
          0,
          Math.min(1, ((at[0] - a[0]) * dx + (at[2] - a[2]) * dz) / long),
        )
      : 0;
    const off = Math.hypot(a[0] + dx * t - at[0], a[2] + dz * t - at[2]);
    if (off < best.off) best = { leg: i, t, off };
  }
  return best;
}

/** Metres still to walk from the nearest point of the way. */
export function metresLeft(way: readonly Point[], at: Point): number {
  if (way.length < 2) return 0;
  const { leg, t } = nearestOn(way, at);
  let sum = gap(way[leg]!, way[leg + 1]!) * (1 - t);
  for (let i = leg + 1; i + 1 < way.length; i += 1)
    sum += gap(way[i]!, way[i + 1]!);
  return sum;
}

/**
 * Marks every `step` metres along the way in front of the player, written into
 * `out` as x, y, z, direction. Returns how many. `shift` (0..1) moves them on.
 */
export function marksAhead(
  way: readonly Point[],
  at: Point,
  out: Float32Array,
  { step = 1.3, skip = 1.6, shift = 0 } = {},
): number {
  if (way.length < 2) return 0;
  const room = Math.floor(out.length / 4);
  const { leg, t } = nearestOn(way, at);
  let n = 0;
  // Distance from the player's place on the way to the next mark.
  let next = skip + shift * step,
    walked = -gap(way[leg]!, way[leg + 1]!) * t;
  for (let i = leg; i + 1 < way.length && n < room; i += 1) {
    const a = way[i]!,
      b = way[i + 1]!;
    const long = gap(a, b);
    while (next < walked + long && n < room) {
      const s = (next - walked) / long;
      out[n * 4] = a[0] + (b[0] - a[0]) * s;
      out[n * 4 + 1] = a[1] + (b[1] - a[1]) * s;
      out[n * 4 + 2] = a[2] + (b[2] - a[2]) * s;
      out[n * 4 + 3] = Math.atan2(-(b[0] - a[0]), -(b[2] - a[2]));
      n += 1;
      next += step;
    }
    walked += long;
  }
  return n;
}

/** "85 m", in steps that do not flicker. */
export const metresText = (m: number) =>
  m < 20 ? `${Math.max(1, Math.round(m))} m` : `${Math.round(m / 5) * 5} m`;
