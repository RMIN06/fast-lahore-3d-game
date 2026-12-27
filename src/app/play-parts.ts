// The parts of the screen and of the campus that GameScreen adds once the campus stands
// (its `lazy` ones): together about 0.2 MB. On a slow line they came after the finer
// pictures, seconds into play, so they are fetched just before those.

const PARTS: readonly (() => Promise<unknown>)[] = [
  () => import('../mystery/MysteryScene'),
  () => import('../mystery/MysteryHud'),
  () => import('../group-photo/GroupPhotoScene'),
  () => import('../group-photo/GroupPhotoHud'),
  () => import('../driving/Driving'),
  () => import('../driving/DrivingHud'),
  () => import('../fight/FightScene'),
  () => import('../fight/FightHud'),
  () => import('../ui/ConductHud'),
  () => import('../ui/HealthHud'),
  () => import('../ui/Accident'),
  () => import('../ui/MiniMap'),
];

/** Fetches them all. One that fails is asked for again when play begins. */
export const fetchPlayParts = (): Promise<unknown> =>
  Promise.allSettled(PARTS.map((load) => load()));
