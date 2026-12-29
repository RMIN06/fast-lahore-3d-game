import { usePlayerStore } from '../../state/player-store';
import { useGuideStore, walkRef } from '../../state/guide-store';
import { taskData } from '../../state/task-store';
import { loadedCampus } from '../../world/campus';
import { standingSpot } from '../../world/standing-spot';
import { pointInPolygon } from '../../systems/campus-geometry';
import { centroid } from '../../systems/geometry-utils';
import type { Campus, Vec2 } from '../../types/campus';
import { mapPlaces } from './places';
import type { Place } from './places';
import { lengthOf, setWaypoint, wayTo } from './way-to';

/** Things in a room one can walk up to; a few are enough to find a free spot. */
const TRIES = 5;

/** An area that is no place of its own on the map, like the campus road. */
function ground(campus: Campus, id: string): Place | undefined {
  const plan = campus.areas.find((a) => a.id === id)?.polygon;
  if (!plan) return undefined;
  const at = centroid(plan);
  // A road bends, so its middle may lie in the grass: the middle between its two sides
  // does not. The outline runs up one side and down the other.
  const along = plan.slice(0, plan.length >> 1).map((p, i): Vec2 => {
    const q = plan[plan.length - 1 - i]!;
    return [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
  });
  return {
    id: `area:${id}`,
    // The nearest spot first, as with the doors of a block.
    kind: 'block',
    name: id,
    at,
    doors: [at, ...along].filter((p) => pointInPolygon(p, plan)),
  };
}

/**
 * Leads to the nearest of these places ("space:…", "area:…"): into the room when the
 * way goes there, else to the door of its block. False when there is no way at all.
 */
export function leadToTask(keys: readonly string[], title: string): boolean {
  const { campus } = loadedCampus;
  const { position: from, yaw } = usePlayerStore.getState();
  const places = mapPlaces(campus);
  const ways = keys.slice(0, 14).flatMap((key) => {
    const [kind, id = ''] = key.split(':');
    if (kind === 'space') {
      const things = taskData().fixtures.filter((f) => f.spaceId === id);
      for (const f of things.slice(0, TRIES)) {
        const at = standingSpot(campus, [...f.position]);
        const way = at && walkRef.find?.(from, at);
        if (at && way)
          return [
            {
              far: lengthOf(way),
              go: () => {
                useGuideStore.getState().lead({ position: at, yaw }, title);
                return true;
              },
            },
          ];
      }
    }
    const place =
      places.find(
        (p) =>
          p.id === (kind === 'space' ? `building:${id.split('-')[0]}` : key),
      ) ?? (kind === 'area' ? ground(campus, id) : undefined);
    const found = place && wayTo(place);
    return found
      ? [
          {
            far: lengthOf(found.way),
            go: () => setWaypoint({ ...place, name: title }, found),
          },
        ]
      : [];
  });
  return ways.sort((a, b) => a.far - b.far)[0]?.go() ?? false;
}
