import { departmentSpawn } from '../systems/campus-geometry';
import { loadedCampus } from '../world/campus';
import type { StartPlace } from '../world/start-files';
import { useAppStore } from './app-store';

/**
 * Where play may begin: at the player's place when a game is running, else in front of
 * every department (a new game) and where the saved game stopped.
 */
export function startPlaces(): StartPlace[] {
  const { screen, spawn, peekSave } = useAppStore.getState();
  if (screen === 'game' && spawn)
    return [{ x: spawn.position[0], z: spawn.position[2] }];
  const { campus } = loadedCampus;
  const places = campus.departments.map((d) => {
    const [x, z] = departmentSpawn(campus, d.id).position;
    return { x, z };
  });
  const save = peekSave();
  if (save?.ok)
    places.push({ x: save.save.position.x, z: save.save.position.z });
  return places;
}
