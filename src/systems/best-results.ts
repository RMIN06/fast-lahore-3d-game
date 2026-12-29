import { z } from 'zod';
import type { MiniGameResult } from '../minigames/types';
import { readKept, writeKept } from './keep';

// The best result of each sport and class game, one for each way to play it,
// kept in this browser. It is noted from their result; the two class games with
// a report card of their own note it when they show the card.

export interface Best {
  /** More is better. */
  value: number;
  /** What it was made with: "7–3", "34 runs from 12 balls". */
  text: string;
}
/** What the result card says: the best so far, and whether this game made it. */
export interface Noted {
  best: Best;
  isNew: boolean;
}

const NAME = 'sport-best';
const schema = z.record(
  z.string(),
  z.object({ value: z.number().finite(), text: z.string() }),
);

const SPORTS = new Set([
  'futsal',
  'cricket',
  'basketball',
  'badminton',
  'tabletennis',
]);
const CLASS = new Set([
  'paperthrow',
  'quiz',
  'presentation',
  'attendance',
  'labdebug',
  'bookhunt',
  'chairush',
]);
/** Does this game keep its best result here? */
export const keepsBest = (game: string) => SPORTS.has(game) || CLASS.has(game);

const count = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;

/** Undefined: nothing worth keeping (lost, level, no run, no basket). */
export function resultValue(
  game: string,
  mode: string,
  score: Record<string, number>,
): Best | undefined {
  if (!keepsBest(game)) return undefined;
  /** NaN when the game did not say it: no comparison below is true then. */
  const of = (name: string) => score[name] ?? NaN;
  const some = (value: number, text: string) =>
    value > 0 && Number.isFinite(value) ? { value, text } : undefined;

  if (game === 'paperthrow') {
    // Whoever was carried out keeps nothing; paper left over breaks a tie.
    const hits = of('hits'),
      left = of('left');
    return of('out') === 0
      ? some(
          hits && hits * 100 + left,
          `${hits} of ${of('all')} hit, ${count(left, 'sheet')} left`,
        )
      : undefined;
  }
  if (game === 'quiz')
    return some(of('correct'), `${of('correct')} of ${of('total')} right`);
  if (game === 'labdebug') {
    const fixed = of('fixed');
    return some(fixed, `${count(fixed, 'program')} running`);
  }
  if (game === 'bookhunt') {
    const found = of('found'),
      spare = of('secondsLeft');
    return some(
      found && found * 1000 + spare,
      found === of('total')
        ? `all ${found} books, ${spare} s to spare`
        : `${found} of ${of('total')} books`,
    );
  }
  if (game === 'presentation') {
    const stars = of('stars');
    return some(
      stars && stars * 100 - of('mistakes'),
      `${stars} of 3 stars`,
    );
  }
  if (game === 'attendance') {
    const spare = of('spare'),
      stars = of('stars');
    return some(
      stars * 1000 + spare,
      stars > 1 ? `present, ${spare} s to spare` : 'late, but present',
    );
  }
  // Calm practice has no hurry and no best.
  if (game === 'chairush')
    return mode === 'calm'
      ? undefined
      : some(of('rupees'), `Rs ${of('rupees')}, ${of('served')} served`);
  if (game === 'cricket') {
    if (mode === 'bowling') {
      const given = of('theirs');
      return of('won') === 1 && given >= 0
        ? { value: 0 - given, text: `won with ${count(given, 'run')} given` }
        : undefined;
    }
    const runs = of('runs'),
      balls = of('balls');
    return balls > 0
      ? some(runs, `${count(runs, 'run')} from ${count(balls, 'ball')}`)
      : undefined;
  }
  if (game === 'basketball' && mode === 'freethrows')
    return some(of('made'), `${of('made')} of ${of('attempts')}`);
  if (game === 'basketball' && mode === 'shootout')
    return some(of('points'), count(of('points'), 'point'));
  const you = of('you'),
    them = of('them');
  return some(you - them, `${you}–${them}`);
}

/**
 * Notes a finished game. Undefined when there is nothing to tell: no best yet,
 * or a better one that this browser could not keep.
 */
export function noteResult(
  game: string,
  mode: string,
  score: Record<string, number>,
): Noted | undefined {
  if (!keepsBest(game)) return undefined;
  const key = `${game}:${mode}`;
  const all = readKept<Record<string, Best>>(NAME, schema, {});
  const before = all[key];
  const now = resultValue(game, mode, score);
  if (now && (!before || now.value > before.value))
    return writeKept(NAME, { ...all, [key]: now })
      ? { best: now, isNew: true }
      : undefined;
  return before && { best: before, isNew: false };
}

/** After a draw the score of a futsal match is the one of its penalties. */
const BY_PENALTIES = /after the golden goal\. /;

/** The same for the result of a session. */
export const noteFinished = (
  game: string,
  mode: string,
  { summary, score }: MiniGameResult,
) =>
  noteResult(
    game,
    mode,
    game === 'futsal' && BY_PENALTIES.test(summary) ? {} : score,
  );
