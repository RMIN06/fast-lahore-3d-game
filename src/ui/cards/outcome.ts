// What the card after a game says first: won, lost, level or simply done, and the two
// or three numbers that matter. Worked out from the result the game gives anyway.

export type Feel = 'won' | 'lost' | 'level' | 'done';
export interface Outcome {
  feel: Feel;
  /** The big word. */
  head: string;
  numbers: { value: string; label: string }[];
}

type Score = Readonly<Record<string, number>>;

const HEADS: Record<Feel, string> = {
  won: 'You won',
  lost: 'You lost',
  level: 'A draw',
  done: 'Well played',
};
/** Nobody was on the other side. */
const ALONE_WON = 'You did it';
const ALONE_LOST = 'Not this time';

const one = (n: number, single: string, many: string) =>
  n === 1 ? single : many;

/** Labels of the numbers, the one that matters most first. */
const LABELS: readonly [name: string, label: (n: number) => string][] = [
  ['runs', (n) => one(n, 'run', 'runs')],
  ['balls', (n) => one(n, 'ball', 'balls')],
  ['correct', () => 'right'],
  ['fixed', (n) => one(n, 'program runs', 'programs run')],
  ['repaired', (n) => one(n, 'bike runs', 'bikes run')],
  ['solved', (n) => one(n, 'yard', 'yards')],
  ['hits', (n) => one(n, 'hit', 'hits')],
  ['throws', (n) => one(n, 'throw', 'throws')],
  ['saved', (n) => one(n, 'course saved', 'courses saved')],
  ['served', (n) => one(n, 'served', 'served')],
  ['rupees', () => 'rupees'],
  ['points', (n) => one(n, 'point', 'points')],
  ['total', (n) => one(n, 'point', 'points')],
  ['found', () => 'found'],
  ['strokes', (n) => one(n, 'stroke', 'strokes')],
  ['moves', (n) => one(n, 'move', 'moves')],
  ['perfect', () => 'in the fewest moves'],
  ['ustad', () => 'like an ustad'],
  ['row', () => 'best row'],
  ['spare', () => 'seconds to spare'],
  ['mistakes', (n) => one(n, 'mistake', 'mistakes')],
  ['caught', (n) => `${one(n, 'time', 'times')} caught`],
];
const MOST = 3;

function numbersOf(score: Score): Outcome['numbers'] {
  const them = score.them ?? score.other;
  const out: Outcome['numbers'] = [];
  const add = (n: number, label: string) =>
    out.push({ value: Math.round(n).toLocaleString('en-US'), label });
  const known = (name: string) => Number.isFinite(score[name]);
  if (known('you') && them !== undefined) {
    add(score.you!, 'you');
    add(them, 'them');
  } else if (known('runs') && known('theirs')) {
    add(score.runs!, 'you');
    add(score.theirs!, 'them');
  } else if (known('made') && known('attempts')) {
    add(score.made!, 'in');
    add(score.attempts!, one(score.attempts!, 'throw', 'throws'));
  } else if (known('won') && known('played') && score.played! > 0) {
    add(score.won!, 'won');
    add(score.played!, 'played');
  }
  // The total of a quiz is the number of its questions, not of its points.
  const questions = known('correct') && known('total');
  for (const [name, label] of LABELS) {
    if (out.length >= MOST) break;
    if (!known(name)) continue;
    if (name === 'runs' && known('theirs')) continue;
    if (name === 'points' && known('made') && !score.points) continue;
    // Nothing to be proud of, nothing to be told twice.
    if (
      ['perfect', 'ustad', 'mistakes', 'spare'].includes(name) &&
      !score[name]
    )
      continue;
    add(
      score[name]!,
      name === 'total' && questions ? 'questions' : label(score[name]!),
    );
  }
  return out;
}

const WON = /\byou(?:r team)? won\b|\bcheckmate: you won\b|\byou win\b/i,
  LOST = /\byou(?:r team)? los[te]\b|\bthey won\b/i,
  LEVEL = /\bdraw\b|\btie\b|\blevel\b/i;

/** A run that came to nothing. */
const FAILED = /^not today\b|does not count/i;
/** Nothing to look at: somebody thought better of it, or the game did not load. */
const NOTHING = /^another time\b|please try/i;
export const hasResult = (summary: string): boolean => !NOTHING.test(summary);

/** Won or lost: what the sentence says counts before the numbers. */
function feelOf(summary: string, score: Score): [Feel, alone: boolean] {
  if (FAILED.test(summary)) return ['lost', true];
  if (LOST.test(summary)) return ['lost', false];
  if (WON.test(summary)) return ['won', false];
  const { you, won, played, stars, present } = score;
  const them = score.them ?? score.other;
  if (you !== undefined && them !== undefined)
    return [you > them ? 'won' : you < them ? 'lost' : 'level', false];
  if (LEVEL.test(summary)) return ['level', false];
  if (won !== undefined && played !== undefined)
    return played === 0
      ? ['done', true]
      : [won * 2 > played ? 'won' : won ? 'done' : 'lost', false];
  if (score.runs !== undefined && won !== undefined)
    return [won ? 'won' : 'lost', false];
  if (won !== undefined) return [won ? 'won' : 'lost', true];
  if (present !== undefined) return [present ? 'won' : 'lost', true];
  if (stars !== undefined)
    return [stars >= 3 ? 'won' : stars > 0 ? 'done' : 'lost', true];
  if (score.correct !== undefined && score.total)
    return [
      score.correct === score.total ? 'won' : score.correct ? 'done' : 'lost',
      true,
    ];
  // One number of its own, and it is nothing.
  const own = ['made', 'points', 'repaired', 'solved', 'served', 'hits'].filter(
    (name) => score[name] !== undefined,
  );
  if (own.length && own.every((name) => !score[name])) return ['lost', true];
  return ['done', true];
}

export function outcomeOf(summary: string, score: Score = {}): Outcome {
  const [feel, alone] = feelOf(summary, score);
  const head =
    alone && feel === 'won'
      ? ALONE_WON
      : alone && feel === 'lost'
        ? ALONE_LOST
        : HEADS[feel];
  return { feel, head, numbers: numbersOf(score) };
}
