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
