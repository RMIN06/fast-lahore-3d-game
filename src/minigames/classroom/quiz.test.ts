import { runInNewContext } from 'node:vm';
import { describe, expect, test } from 'vitest';
import { rng } from '../../systems/npc';
import {
  COUNT,
  DEPARTMENTS,
  HONESTY,
  quizBank,
  quizFor,
  quizPoints,
  tipOf,
} from './quiz-rules';

const number = (text: string) =>
  Number(text.replace(/,/g, '').match(/-?\d+(\.\d+)?/)?.[0]);

describe('question bank', () => {
  test('enough for every department, no question twice', () => {
    const all = quizBank();
    for (const d of DEPARTMENTS)
      expect(all.filter((q) => q.department === d).length, d).toBeGreaterThan(
        9,
      );
    expect(new Set(all.map((q) => q.text)).size).toBe(all.length);
  });
  test.each(quizBank().filter((q) => q.check))('$text', (q) => {
    const value = runInNewContext(q.check!) as number;
    // The marked option has the right number, and it is the only one.
    const right = q.options.map((o) => Math.abs(number(o) - value) < 1e-6);
    expect(right.filter(Boolean).length).toBe(1);
    expect(right[q.answer]).toBe(true);
  });
});

test('a quiz mixes the own subject with general questions', () => {
  for (const d of ['cs', 'ee', 'civil', 'mgmt', 'unknown']) {
    const list = quizFor(d, rng(3));
    expect(list.length).toBe(COUNT);
    expect(list.filter((q) => q.department === 'all').length).toBe(3);
    for (const q of list) {
      const from = quizBank().find((b) => b.text === q.text)!;
      expect(q.options[q.answer]).toBe(from.options[from.answer]);
    }
  }
});

test('neighbours are as honest as they are meant to be', () => {
  const r = rng(8);
  const q = quizBank()[0]!;
  for (const h of HONESTY) {
    let right = 0;
    for (let i = 0; i < 3000; i += 1)
      right += Number(tipOf(q, h, r).option === q.answer);
    expect(right / 3000).toBeGreaterThan(h - 0.04);
    expect(right / 3000).toBeLessThan(h + 0.04);
  }
});

test('quick answers and rows of right ones are worth more', () => {
  expect(quizPoints(15, 18, 1)).toBeGreaterThan(quizPoints(2, 18, 1));
  expect(quizPoints(5, 18, 4)).toBeGreaterThan(quizPoints(5, 18, 1));
});
