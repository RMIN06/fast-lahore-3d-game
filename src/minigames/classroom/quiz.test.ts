import { runInNewContext } from 'node:vm';
import { describe, expect, test } from 'vitest';
import { rng } from '../../systems/npc';
import { nextSet } from '../sets';
import { bundlesOf, pass, waits } from './quiz-pass';
import { boxAt, under } from './quiz-paper';
import { Answers, COUNT, SETS, paperOf, quizSets, starsOf } from './quiz-rules';

const number = (text: string) =>
  Number(text.replace(/,/g, '').match(/-?\d+(\.\d+)?/)?.[0]);

describe('question bank', () => {
  test('six papers of ten, no question twice', () => {
    const all = quizSets().flatMap((s) => s.questions);
    expect(quizSets().length).toBe(SETS);
    expect(all.length).toBe(SETS * COUNT);
    expect(new Set(all.map((q) => q.text)).size).toBe(all.length);
  });
  test.each(
    quizSets()
      .flatMap((s) => s.questions)
      .filter((q) => q.check),
  )('$text', (q) => {
    const value = runInNewContext(q.check!) as number;
    // The marked option has the right number, and it is the only one.
    const right = q.options.map((o) => Math.abs(number(o) - value) < 1e-6);
    expect(right.filter(Boolean).length).toBe(1);
    expect(right[q.answer]).toBe(true);
  });
});

test('a dealt paper has the same right words in other places', () => {
  const r = rng(3);
  const places = new Set<number>();
  for (const set of quizSets()) {
    const paper = paperOf(set, r);
    expect(new Set(paper.map((q) => q.text)).size).toBe(COUNT);
    for (const q of paper) {
      const from = set.questions.find((b) => b.text === q.text)!;
      expect(q.options[q.answer]).toBe(from.options[from.answer]);
      places.add(q.answer);
    }
  }
  expect(places.size).toBe(4);
});

test('never the same paper twice in a row, and all six come', () => {
  const r = rng(11);
  let last = -1;
  const seen = new Set<number>();
  for (let i = 0; i < 60; i += 1) {
    const n = nextSet('test-quiz', SETS, r);
    expect(n).not.toBe(last);
    last = n;
    seen.add(n);
    if (i === SETS - 1) expect(seen.size).toBe(SETS);
  }
});

test('writing, changing and asking a neighbour', () => {
  const a = new Answers(paperOf(quizSets()[0]!, rng(2)));
  const right = a.questions[0]!.answer,
    wrong = (right + 1) % 4;
  expect(a.write(0, wrong)).toBe(true);
  expect(a.write(0, wrong)).toBe(false);
  expect(a.write(0, right)).toBe(true);
  expect(a.struck[0]).toEqual([wrong]);
  expect([a.done, a.right, a.full]).toEqual([1, 1, false]);
  expect(a.empty(0)).toBe(1);
  // A neighbour never rules out the right box, and says only one.
  for (let q = 1; q < COUNT; q += 1) {
    expect(a.rule(q, rng(q))).not.toBe(a.questions[q]!.answer);
    expect(a.rule(q, rng(q))).toBeUndefined();
    a.write(q, a.questions[q]!.answer);
  }
  expect([a.full, a.right, a.empty(3)]).toEqual([true, COUNT, undefined]);
  expect([4, 5, 7, 9].map(starsOf)).toEqual([0, 1, 2, 3]);
});

test('a click on a box or its words ticks that box', () => {
  for (let q = 0; q < COUNT; q += 1)
    for (let o = 0; o < 4; o += 1) {
      const p = boxAt(q, o);
      expect(under(p.page, p.x, p.y)).toEqual({ question: q, option: o });
      expect(under(p.page, p.x + 0.15, p.y)).toEqual({
        question: q,
        option: o,
      });
    }
  expect(under(0, 0.5, 0.05)).toBeUndefined();
});

test('papers reach everybody and come back, and wait at the player', () => {
  const seats = [-3, -2, -1, 1, 2].map((x, col) => ({
    id: String(x),
    x,
    z: 4,
    row: 0,
    col,
  })) as unknown as Parameters<typeof bundlesOf>[0];
  const [left, right] = bundlesOf(seats, 0);
  expect(left!.seats.map((s) => s.x)).toEqual([-1, -2, -3]);
  expect(right!.seats.map((s) => s.x)).toEqual([1, 2]);
  const b = left!;
  b.hold = 2;
  b.on = true;
  const got: number[] = [];
  const run = (way: 1 | -1) => {
    for (let i = 0; i < 200; i += 1) {
      const n = pass(b, 1 / 30, way);
      if (n !== undefined) got.push(n);
    }
  };
  run(1);
  expect([waits(b), got]).toEqual([true, [1, 2]]);
  b.hold = undefined;
  run(1);
  expect([b.at, got]).toEqual([3, [1, 2, 3]]);
  b.on = true;
  run(-1);
  expect([b.at, got.slice(3)]).toEqual([0, [3, 2, 1]]);
});
