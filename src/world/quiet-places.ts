import { pointInPolygon } from '../systems/campus-geometry';
import { loadedCampus } from './campus';
import { interiorLayouts } from './interiors';

/** Prayer rooms, the Masjid and the prayer place outside, from campus data. */
export function isPrayerPlace(
  spaceId: string | undefined,
  x: number,
  z: number,
): boolean {
  const { campus } = loadedCampus;
  if (spaceId)
    return interiorLayouts(campus).some((l) =>
      l.floors.some((f) =>
        f.rooms.some((r) => r.spaceId === spaceId && r.kind === 'prayer_room'),
      ),
    );
  return campus.areas.some(
    (a) =>
      (a.kind === 'prayer' || a.kind === 'masjid') &&
      a.polygon &&
      pointInPolygon([x, z], a.polygon),
  );
}
