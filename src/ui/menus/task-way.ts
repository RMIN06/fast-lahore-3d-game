import { usePlayerStore } from '../../state/player-store';
import { useGuideStore, walkRef } from '../../state/guide-store';
import { taskData } from '../../state/task-store';
import { loadedCampus } from '../../world/campus';
import { standingSpot } from '../../world/standing-spot';
import { mapPlaces } from './places';
import { lengthOf, setWaypoint, wayTo } from './way-to';

/** Things in a room one can walk up to; a few are enough to find a free spot. */
const TRIES = 5;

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
    const place = places.find(
      (p) => p.id === (kind === 'space' ? `building:${id.split('-')[0]}` : key),
    );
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
