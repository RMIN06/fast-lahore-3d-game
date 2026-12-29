import { describe, expect, it } from 'vitest';
import { BAD, DRIVING, GOOD, line, MIXED, ON_FOOT, watch } from './bench';
import type { LineKind, Report } from './bench';
import { Bundler } from './bundle';
import { Track } from './track';

// How friends look over a bad line, in numbers. With the rules before 29 December
// 2026 (400 ms behind, no guess) the same bench gave, with BAD on foot: 570 ms
// behind in all, up to 101 m/s too fast in one picture, 6 such pictures a minute.

const walkOver = (parts: typeof ON_FOOT, kind: LineKind, seed: number) => {
  const bundler = new Bundler();
  let next = 0;
  return watch(
    parts,
    kind,
    {
      tell: (now, sample) => {
        if (now < next) return undefined;
        next = Math.max(next + 50, now);
        return bundler.add(sample());
      },
    },
    new Track(),
    seed,
    2,
  );
};
const LINES = { good: GOOD, bad: BAD, mixed: MIXED };
const runs = (name: string, parts: typeof ON_FOOT, kind: LineKind) => {
  const all = [1, 2, 3].map((seed) => walkOver(parts, kind, seed));
  for (const r of all) console.log(line(name, r));
  return (pick: (r: Report) => number) => Math.max(...all.map(pick));
};

describe('a friend over a bad line', () => {
  for (const [name, kind] of Object.entries(LINES)) {
    const good = name === 'good';
    it(`on foot, ${name}`, () => {
      const worst = runs(`foot ${name}`, ON_FOOT, kind);
      expect(worst((r) => r.lag)).toBeLessThan(good ? 280 : 440);
      expect(worst((r) => r.off)).toBeLessThan(0.07);
      expect(worst((r) => r.hurry)).toBeLessThan(3.5);
      expect(worst((r) => r.jumps)).toBeLessThan(good ? 1 : 8);
      expect(worst((r) => r.actLate)).toBeLessThan(120);
      expect(worst((r) => r.missed)).toBe(0);
      expect(worst((r) => r.messages)).toBeLessThan(4.2);
    });
    it(`at the wheel, ${name}`, () => {
      const worst = runs(`car ${name}`, DRIVING, kind);
      expect(worst((r) => r.lag)).toBeLessThan(good ? 280 : 440);
      expect(worst((r) => r.hurry)).toBeLessThan(6);
      expect(worst((r) => r.jumps)).toBeLessThan(2);
      expect(worst((r) => r.messages)).toBeLessThan(4.2);
    });
  }
});
