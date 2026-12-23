import places from '../../data/details/places.json';
import { pointInPolygon } from '../systems/campus-geometry';
import { loadedCampus } from './campus';

const NAMES = places.areas as Record<string, string | undefined>;

/** What people call the outdoor spot at (x, z), e.g. "Love Garden". */
export function placeName(x: number, z: number): string {
  const spot = places.spots.find((s) => Math.hypot(s.x - x, s.z - z) < s.r);
  if (spot) return spot.name;
  const yard = places.yards.find((y) =>
    pointInPolygon([x, z], y.polygon as [number, number][]),
  );
  if (yard) return yard.name;
  // Small areas (a court, the pool) lie on top of large ones: later entries win.
  const area = loadedCampus.campus.areas
    .filter(
      (a) => NAMES[a.id] && a.polygon && pointInPolygon([x, z], a.polygon),
    )
    .at(-1);
  return (area && NAMES[area.id]) ?? 'Campus';
}
