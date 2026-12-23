import places from '../../data/details/places.json';
import { loadedCampus } from '../world/campus';

/**
 * The map data calls the gardens "Central lawns (between A, C, D)"; the place sign, the
 * map and the tasks use the names of data/details/places.json. This puts those names
 * into any line that was made from the map data ("Bench (CBD gardens)").
 */
const NAMES = loadedCampus.campus.areas.flatMap(({ id, label }) => {
  const name = (places.areas as Record<string, string | undefined>)[id];
  return name && name !== label ? [[label, name] as const] : [];
});

export const plainNames = (text: string): string =>
  NAMES.reduce((line, [label, name]) => line.replaceAll(label, name), text);
