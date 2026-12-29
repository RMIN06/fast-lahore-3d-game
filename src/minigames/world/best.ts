import { z } from 'zod';
import { readKept, writeKept } from '../../systems/keep';

// The best result of every game around the campus, kept in this browser.

const schema = z.record(z.string(), z.number().finite());

export const bestOf = (key: string): number | undefined =>
  readKept('world-best', schema, {})[key];

/** Notes a result; true when it is the best so far. `low`: less is better. */
export function noteBest(key: string, value: number, low = false): boolean {
  const all = readKept('world-best', schema, {});
  const before = all[key];
  if (before !== undefined && (low ? value >= before : value <= before))
    return false;
  writeKept('world-best', { ...all, [key]: value });
  return true;
}

/** Notes a result and says it: "New best: 34 runs" or "Your best: 41 runs". */
export function ownBest(key: string, value: number, unit: string): string {
  return value > 0 && noteBest(key, value)
    ? `New best: ${value} ${unit}`
    : `Your best: ${bestOf(key) ?? 0} ${unit}`;
}

/** The line of the score card: "Best: 230 points"; nothing before the first result. */
export function bestLine(
  key: string,
  words: (value: number) => string,
): { best?: string } {
  const value = bestOf(key);
  return value === undefined ? {} : { best: `Best: ${words(value)}` };
}

/** 83.4 -> "1:23.4" */
export function clockText(seconds: number, tenths = true): string {
  const total = tenths
    ? Math.round(seconds * 10) / 10
    : Math.floor(seconds + 1e-6);
  const m = Math.floor(total / 60),
    s = total - m * 60;
  return `${m}:${(tenths ? s.toFixed(1) : String(s)).padStart(tenths ? 4 : 2, '0')}`;
}
export const stars = (n: number) => '★'.repeat(n) + '☆'.repeat(3 - n);
