import { describe, expect, test } from 'vitest';
import { CASES } from './data';
import { contradictions, fitting, judge } from './detective';

test('there are at least three cases', () => {
  expect(CASES.length).toBeGreaterThanOrEqual(3);
});

describe.each(CASES.map((c) => [c.id, c] as const))('%s', (_, c) => {
  test('exactly one suspect fits, and it is the culprit', () => {
    expect(fitting(c)).toEqual([c.culprit]);
  });

  test('every contradiction involves the culprit, and there is one', () => {
    const pairs = contradictions(c);
    expect(pairs.length).toBeGreaterThan(0);
    for (const [a, b] of pairs) expect([a.by, b.by]).toContain(c.culprit);
  });

  test('only words that the case explains are used, and ids are unique', () => {
    const people = new Set(['*', ...c.suspects.map((s) => s.id)]);
    const said = [...c.facts, ...c.suspects.flatMap((s) => s.says)];
    expect(new Set(said.map((s) => s.id)).size).toBe(said.length);
    for (const q of said.flatMap((s) => s.claims)) {
      expect(people).toContain(q.who);
      expect(Object.keys(c.slots)).toContain(q.slot);
      expect(Object.keys(c.places)).toContain(q.place);
    }
  });

  test('an accusation needs the right person and a real contradiction', () => {
    const [a, b] = contradictions(c)[0]!;
    expect(judge(c, c.culprit, [a.id, b.id])).toBe('right');
    const other = c.suspects.find((s) => s.id !== c.culprit)!.id;
    expect(judge(c, other, [a.id, b.id])).toBe('wrong-person');
    expect(judge(c, c.culprit, [a.id, a.id])).toBe('no-clash');
  });
});
