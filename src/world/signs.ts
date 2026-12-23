import signs from '../../data/details/signs.json';

/** The letter on the building's real sign (ids A and B are swapped on site). */
export const signLetter = (buildingId: string): string =>
  (signs.letters as Record<string, string | undefined>)[buildingId] ??
  buildingId;
