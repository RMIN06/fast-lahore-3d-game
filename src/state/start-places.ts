import { departmentSpawn } from '../systems/campus-geometry';
import { loadedCampus } from '../world/campus';
import type { StartPlace } from '../world/start-files';
import { useAppStore } from './app-store';

/** In front of the player's department: where every new game begins. */
const departmentPlaces = (): StartPlace[] => {
  const { campus } = loadedCampus;
  return campus.departments.map((d) => {
    const [x, z] = departmentSpawn(campus, d.id).position;
    return { x, z };
  });
};

/**
 * Tells once in front of which department a new game has begun. A saved game may stand
 * anywhere, also where a block some way off is in plain sight, so it is not reported.
 * The returned function stops listening.
 */
export const onNewGame = (then: (place: StartPlace) => void): (() => void) => {
  const stop = useAppStore.subscribe(({ screen, spawn }) => {
    if (screen !== 'game' || !spawn) return;
    stop();
    const [x, , z] = spawn.position;
    if (departmentPlaces().some((p) => p.x === x && p.z === z)) then({ x, z });
  });
  return stop;
};

/**
 * Where play may begin: at the player's place when a game is running, else in front of
 * every department (a new game) and where the saved game stopped.
 */
export function startPlaces(): StartPlace[] {
  const { screen, spawn, peekSave } = useAppStore.getState();
  if (screen === 'game' && spawn)
    return [{ x: spawn.position[0], z: spawn.position[2] }];
  const places = departmentPlaces();
  const save = peekSave();
  if (save?.ok)
    places.push({ x: save.save.position.x, z: save.save.position.z });
  return places;
}
