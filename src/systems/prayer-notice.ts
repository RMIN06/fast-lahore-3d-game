import type { Fixture } from './fixtures';
import { matFor } from './npc-prayer';
import { whereIs } from './tasks';
import type { TaskWorld } from './tasks';

/** A floor up or down counts like this many metres on the level. */
const PER_METRE_UP = 6;

/**
 * What a player reads at a mat that is not in their own prayer place, with the
 * nearest place that is. Nothing for the right place: there one simply prays.
 */
export function prayerNotice(
  world: TaskWorld,
  mat: Fixture,
  body: 'male' | 'female',
): string | undefined {
  const { campus, layouts, fixtures } = world;
  if (mat.kind !== 'prayer' || matFor(mat, layouts) === body) return undefined;
  const far = ({ position: [x, y, z] }: Fixture) =>
    Math.hypot(x - mat.position[0], z - mat.position[2]) +
    PER_METRE_UP * Math.abs(y - mat.position[1]);
  // The gate to the Masjid only opens for Jummah.
  const [own] = fixtures
    .filter(
      (f) =>
        f.kind === 'prayer' &&
        f.areaId !== 'masjid' &&
        matFor(f, layouts) === body,
    )
    .sort((a, b) => far(a) - far(b));
  const here =
    body === 'male'
      ? 'This prayer area is for the girls.'
      : 'These are the men’s rows.';
  if (!own) return here;
  const floor = layouts
    .find((l) => l.buildingId === own.buildingId)
    ?.floors.find((l) => l.floorId === own.floorId);
  const room = floor?.rooms.find((r) => r.spaceId === own.spaceId);
  // One of them lies on a landing, in no room: any room there names the floor.
  const [some] = floor?.rooms ?? [];
  const place = some
    ? `${room?.name ?? own.label}, ${whereIs(world, some.spaceId)}`
    : campus.areas.find((a) => a.id === own.areaId)?.label;
  return place ? `${here} The nearest place for you: ${place}.` : here;
}
