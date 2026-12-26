import type { Tongue } from './commentary-lines';

/** What is needed is said in the last over: a whole sentence for every case. */
export const MOST_RUNS = 12,
  MOST_BALLS = 6;
export const canSay = (runs: number, balls: number) =>
  runs >= 1 &&
  balls >= 1 &&
  balls <= MOST_BALLS &&
  runs <= Math.min(MOST_RUNS, balls * 6);
export const needText: Record<Tongue, (runs: number, balls: number) => string> =
  {
    en: (r, b) =>
      b === 1
        ? `${r} needed off the last ball!`
        : `${r} needed from ${b} balls.`,
    ur: (r, b) =>
      b === 1
        ? `Aakhri gend par ${r} run chahiye!`
        : `${b} gendon par ${r} run chahiye.`,
  };
