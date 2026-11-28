// Cricket batting vs a bowling NPC (GAMEPLAY_SPEC §7): timing-based swing,
// two overs (12 balls), three wickets. Pure logic.

export const BALLS = 12;
export const WICKETS = 3;

export type Outcome =
  | { runs: 0 | 1 | 2 | 4 | 6; out?: undefined; label: string }
  | { runs: 0; out: 'bowled' | 'caught'; label: string };

/**
 * What a swing does. `error` = swing time minus the ideal moment (seconds;
 * negative is early); undefined = no swing (left alone). `random` adds the
 * fielding luck.
 */
export function battingOutcome(
  error: number | undefined,
  random: () => number,
): Outcome {
  const r = random();
  if (error === undefined) {
    // Left alone: sometimes it was on the stumps.
    return r < 0.35
      ? { runs: 0, out: 'bowled', label: 'Bowled! (no shot)' }
      : { runs: 0, label: 'Left alone' };
  }
  const e = Math.abs(error);
  if (e <= 0.05)
    return r < 0.5 ? { runs: 6, label: 'SIX!' } : { runs: 4, label: 'FOUR!' };
  if (e <= 0.1)
    return r < 0.4
      ? { runs: 4, label: 'Four' }
      : { runs: 2, label: 'Two runs' };
  if (e <= 0.18)
    return r < 0.6
      ? { runs: 1, label: 'Single' }
      : { runs: 2, label: 'Two runs' };
  if (e <= 0.28) {
    if (r < 0.18)
      return {
        runs: 0,
        out: 'caught',
        label: error < 0 ? 'Caught (too early)' : 'Caught (edged)',
      };
    return r < 0.6
      ? { runs: 0, label: 'Dot ball' }
      : { runs: 1, label: 'Single' };
  }
  return r < 0.5
    ? {
        runs: 0,
        out: 'bowled',
        label: error < 0 ? 'Bowled (far too early)' : 'Bowled (far too late)',
      }
    : { runs: 0, label: 'Swing and a miss' };
}

export interface Innings {
  runs: number;
  wickets: number;
  balls: number;
  log: string[];
}

export const newInnings = (): Innings => ({
  runs: 0,
  wickets: 0,
  balls: 0,
  log: [],
});

export function play(i: Innings, o: Outcome) {
  if (inningsOver(i)) return;
  i.balls += 1;
  i.runs += o.runs;
  if (o.out) i.wickets += 1;
  i.log.push(o.label);
}

export const inningsOver = (i: Innings) =>
  i.balls >= BALLS || i.wickets >= WICKETS;

/** "1.4" style overs. */
export const overs = (balls: number) => `${Math.floor(balls / 6)}.${balls % 6}`;

export const inningsSummary = (i: Innings) =>
  i.wickets >= WICKETS
    ? `All out for ${i.runs} (${overs(i.balls)} overs)`
    : `${i.runs}/${i.wickets} from ${overs(i.balls)} overs`;
