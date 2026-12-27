import { driver } from '../driving/hook';
import { useDriveStore } from '../driving/store';
import { useGroupPhotoStore } from '../group-photo/store';
import { useMysteryStore } from '../mystery/store';
import { useAppStore } from '../state/app-store';
import { useCameraStore } from '../state/camera-store';
import { gameClock } from '../state/clock-store';
import { useFaithStore } from '../state/faith-store';
import { gameWaits } from '../state/game-waits';
import { useMiniGameStore } from '../state/minigame-store';
import { usePlayerStore } from '../state/player-store';
import { pretend } from '../state/pretend';
import { useTaskStore } from '../state/task-store';
import { useWorldStore } from '../state/world-store';
import { useTutorialStore } from '../tutorials/store';
import { loadedCampus } from '../world/campus';
import { interiorLayouts } from '../world/interiors';
import { distanceTo, mayFight } from './where';
import type { Place } from './where';

// Fills in where the player is and what goes on, for `mayFight`.

type Ground = readonly (readonly [number, number])[];
let places: Ground[] | undefined;
/** Every place where people pray: the Masjid, the one under the trees, the rooms. */
export function prayerGrounds(): readonly Ground[] {
  if (places) return places;
  const { campus } = loadedCampus;
  places = [
    ...campus.areas.flatMap((a) =>
      (a.kind === 'prayer' || a.kind === 'masjid') && a.polygon
        ? [a.polygon]
        : [],
    ),
    ...interiorLayouts(campus).flatMap((l) =>
      l.floors.flatMap((f) =>
        f.rooms.filter((r) => r.kind === 'prayer_room').map((r) => r.polygon),
      ),
    ),
  ];
  return places;
}
/** Metres to the nearest of them, on whatever floor. */
export const toPrayer = (x: number, z: number): number =>
  prayerGrounds().reduce((d, p) => Math.min(d, distanceTo(p, x, z)), Infinity);

let kinds: Map<string, string> | undefined;
function roomKind(spaceId: string | undefined): string | undefined {
  if (!spaceId) return undefined;
  kinds ??= new Map(
    interiorLayouts(loadedCampus.campus).flatMap((l) =>
      l.floors.flatMap((f) => f.rooms.map((r) => [r.spaceId, r.kind] as const)),
    ),
  );
  return kinds.get(spaceId);
}

export function placeNow(
  body: Place['body'],
  feet: readonly [number, number, number],
): Place {
  const app = useAppStore.getState();
  const games = useMiniGameStore.getState();
  const faith = useFaithStore.getState();
  const mystery = useMysteryStore.getState();
  return {
    body,
    room: roomKind(useWorldStore.getState().location.spaceId),
    prayer: toPrayer(feet[0], feet[2]),
    day: gameClock.day,
    minutes: gameClock.minutes,
    quran: faith.quiet || Boolean(faith.heard?.on),
    busy:
      app.overlay !== null ||
      gameWaits() ||
      pretend.empty ||
      usePlayerStore.getState().mode === 'free' ||
      Boolean(games.active || games.card) ||
      Boolean(useTutorialStore.getState().open) ||
      useCameraStore.getState().up ||
      useGroupPhotoStore.getState().phase !== 'waiting' ||
      Boolean(mystery.view || mystery.hunt || mystery.seeking),
    rides: Boolean(driver.seat) || useDriveStore.getState().on,
    seated: Boolean(useTaskStore.getState().seated),
  };
}
export const whyNot = (
  body: Place['body'],
  feet: readonly [number, number, number],
): string | undefined => mayFight(placeNow(body, feet));
