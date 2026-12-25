import type { Progress } from '../state/conduct-store';
import { MINIGAMES } from '../minigames/registry';

// Words and small sums for the confidence meter, the letter and the page
// "Progress" of the phone.

export const BOMBS_NEEDED = 4;

/** Missions that are not in the list of small games. */
const OTHER: Record<string, string> = {
  mystery: 'Mystery',
  bomb: 'Bomb F Block',
  bombfblock: 'Bomb F Block',
};
export function missionTitle(id: string): string {
  const game = (MINIGAMES as Partial<Record<string, { title: string }>>)[id];
  if (game) return game.title;
  if (OTHER[id]) return OTHER[id];
  const words = id.replace(/[-_:]+/g, ' ').trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

export const many = (n: number, one: string): string =>
  `${n} ${one}${n === 1 ? '' : 's'}`;

/** What WASTED took, one line each; empty: there was nothing yet. */
export function lostLines({ missions, points, bombs }: Progress): string[] {
  return [
    missions.length ? many(missions.length, 'mission') : '',
    points ? many(points, 'point') : '',
    bombs ? many(bombs, 'bomb') : '',
  ].filter(Boolean);
}

/** A mission gives its bomb once: played again, the sign must not promise one. */
export const wonText = (
  text: string,
  gain: { points: number; bombs: number },
): string =>
  gain.bombs > 0
    ? text
    : text.replace(
        /:? ?\+\d+ bombs?/,
        gain.points ? `: +${many(gain.points, 'point')}` : '',
      );

/** The last sentence of the letter. */
export function warning(notices: number, most: number): string {
  const left = most - notices;
  if (left <= 0) return 'This was the last one. Your file is closed.';
  return left === 1
    ? 'One more letter and everything is gone.'
    : `${left}\u00a0more letters and everything is gone.`;
}

/** 'W A S D' are four keys, 'Left mouse' is one. */
export const keyCaps = (keys: string): string[] => {
  const parts = keys.split(' ').filter(Boolean);
  return parts.length > 1 && parts.every((p) => p.length <= 2) ? parts : [keys];
};
