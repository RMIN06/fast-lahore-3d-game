import type { BibLook } from '../../../minigames/sports/bib';

/** Shirts of your team and of the others, and of their keepers. */
export const TEAM_COLORS = ['#2f6fb0', '#8f352c'] as const;
export const KEEPER_COLORS = ['#c8a53a', '#4a7d5b'] as const;

/** Number and colour on chest and back; the keeper wears number 1. */
export const kitOf = (
  team: 0 | 1,
  keeper: boolean,
  number: number,
): BibLook => ({
  color: (keeper ? KEEPER_COLORS : TEAM_COLORS)[team],
  number: keeper ? 1 : number,
});
