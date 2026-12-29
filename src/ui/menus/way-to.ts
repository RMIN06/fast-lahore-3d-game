import { useEffect, useState } from 'react';
import { useGuideStore, walkRef } from '../../state/guide-store';
import { usePlayerStore } from '../../state/player-store';
import type { Point } from '../../systems/guide';
import { standingSpot } from '../../world/standing-spot';
import { loadedCampus } from '../../world/campus';
import { outdoorGroundAt } from '../../world/interiors';
import type { Vec2 } from '../../types/campus';
import { metresTo } from './places';
import type { Place } from './places';

/** Where one is led to, and the way there on the walking map. */
export interface WayTo {
  at: [number, number, number];
  way: readonly Point[];
}

const MOST = 6;

/** The walking map comes some seconds after the campus: true as soon as ways can be asked. */
export function useWaysKnown(): boolean {
  const [known, setKnown] = useState(() => Boolean(walkRef.find));
  useEffect(() => {
    if (known) return;
    const timer = setInterval(() => {
      if (walkRef.find) setKnown(true);
    }, 250);
    return () => clearInterval(timer);
  }, [known]);
  return known;
}

/** The first spot of a place one can walk to; undefined when there is no way at all. */
export function wayTo(place: Place): WayTo | undefined {
  const from = usePlayerStore.getState().position;
  const near = (p: Vec2) => metresTo({ at: p }, [from[0], from[2]]);
  // Of the doors of a building the nearest one; elsewhere the middle comes first.
  const doors =
    place.kind === 'block'
      ? [...place.doors].sort((a, b) => near(a) - near(b))
      : place.doors;
  for (const [x, z] of doors.slice(0, MOST)) {
    const at = standingSpot(loadedCampus.campus, [x, outdoorGroundAt(x, z), z]);
    const way = at && walkRef.find?.(from, at);
    if (at && way) return { at, way };
  }
  return undefined;
}

/** Leads the player there; false when nobody can walk to it. */
export function setWaypoint(place: Place, found = wayTo(place)): boolean {
  if (!found) return false;
  useGuideStore
    .getState()
    .lead(
      { position: found.at, yaw: usePlayerStore.getState().yaw },
      place.name,
    );
  return true;
}

export const lengthOf = (way: readonly Point[]): number =>
  way.reduce(
    (sum, p, i) =>
      i ? sum + Math.hypot(p[0] - way[i - 1]![0], p[2] - way[i - 1]![2]) : 0,
    0,
  );
