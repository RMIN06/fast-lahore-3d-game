// Rally scoring shared by badminton and table tennis (GAMEPLAY_SPEC §7).
// Pure logic: points, game end (win by two, optional cap), service order.

export interface RallyRules {
  /** Points needed to win (21 badminton, 11 table tennis; quick modes less). */
  target: number;
  /** Badminton caps at 30 (first to 30 wins even without a two-point lead). */
  cap?: number;
  /** Table tennis: server changes every N points (every point at deuce). */
  serveEvery?: number;
}

export interface Rally {
  score: [number, number];
  server: 0 | 1;
  over: boolean;
}

export const BADMINTON: RallyRules = { target: 21, cap: 30 };
export const TABLE_TENNIS: RallyRules = { target: 11, serveEvery: 2 };

export const newRally = (): Rally => ({
  score: [0, 0],
  server: 0,
  over: false,
});

export function winnerOf(r: Rally, rules: RallyRules): 0 | 1 | undefined {
  for (const side of [0, 1] as const) {
    const me = r.score[side],
      them = r.score[side === 0 ? 1 : 0];
    if (rules.cap && me >= rules.cap) return side;
    if (me >= rules.target && me - them >= 2) return side;
  }
  return undefined;
}

/** Award a point to `side`; updates the server and whether the game is over. */
export function point(r: Rally, rules: RallyRules, side: 0 | 1) {
  if (r.over) return;
  r.score[side] += 1;
  const total = r.score[0] + r.score[1];
  if (rules.serveEvery) {
    // Table tennis: change every serveEvery points; alternate at deuce.
    const deuce =
      r.score[0] >= rules.target - 1 && r.score[1] >= rules.target - 1;
    r.server = (
      deuce ? total % 2 : Math.floor(total / rules.serveEvery) % 2
    ) as 0 | 1;
  } else {
    // Badminton: the rally winner serves.
    r.server = side;
  }
  r.over = winnerOf(r, rules) !== undefined;
}

/**
 * A stroke: `error` is how far off the timing was (seconds; 0 is perfect,
 * undefined = no swing), `aim` −1…1 across the court. The window is how
 * forgiving the sport is. Returns whether it goes back in, and how hard it
 * is to return (0 easy … 1 unreturnable).
 */
export function stroke(
  error: number | undefined,
  aim: number,
  window: number,
): { inPlay: boolean; pressure: number; fault?: 'miss' | 'net' | 'out' } {
  if (error === undefined || Math.abs(error) > window)
    return { inPlay: false, pressure: 0, fault: 'miss' };
  const quality = 1 - Math.abs(error) / window;
  // Very late hits go into the net; very early ones fly long.
  if (quality < 0.2)
    return { inPlay: false, pressure: 0, fault: error > 0 ? 'net' : 'out' };
  if (Math.abs(aim) > 0.95 && quality < 0.5)
    return { inPlay: false, pressure: 0, fault: 'out' };
  return {
    inPlay: true,
    // A corner only hurts when the ball was met well.
    pressure: Math.min(1, quality * (0.6 + Math.abs(aim) * 0.4)),
  };
}

/** Does the opponent return a shot of this pressure? (seeded random) */
export const opponentReturns = (
  pressure: number,
  skill: number,
  random: () => number,
) => random() < Math.max(0.05, skill - pressure * 0.55);
