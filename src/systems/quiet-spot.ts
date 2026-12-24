import quiet from '../../data/details/quiet.json';
import type { Campus } from '../types/campus';
import type { Fixture } from './fixtures';

// The quiet spot: whoever sits down on a bench under the big tree hears the
// campus more softly and can open the Quran with one key.

/** Ids of the benches of the quiet spot (data/details/quiet.json). */
export function quietSeats(
  campus: Campus,
  fixtures: readonly Fixture[],
): ReadonlySet<string> {
  const area = campus.areas.find((a) => a.id === quiet.area)?.polygon;
  if (!area) throw new Error(`data/details/quiet.json: no area ${quiet.area}`);
  const x = area.reduce((sum, p) => sum + p[0], 0) / area.length,
    z = area.reduce((sum, p) => sum + p[1], 0) / area.length;
  return new Set(
    fixtures
      .filter(
        (f) =>
          f.kind === quiet.kind &&
          Math.hypot(f.position[0] - x, f.position[2] - z) < quiet.within,
      )
      .map((f) => f.id),
  );
}
