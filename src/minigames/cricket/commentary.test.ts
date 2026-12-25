import { expect, test } from 'vitest';
import { Commentary, shotSlot } from './commentary';
import type { Choice } from './commentary';
import { canSay, LINES, NAMES } from './commentary-lines';
import type { Slot } from './commentary-lines';

const quiet = { say: () => undefined, hush: () => undefined };
const run = (c: Commentary, seconds: number) => {
  const heard: string[] = [];
  let last = '';
  for (let t = 0; t < seconds; t += 0.05) {
    c.update(0.05);
    const now = c.caption ? `${c.caption.who}: ${c.caption.text}` : '';
    if (now && now !== last) heard.push(now);
    last = now;
  }
  return heard;
};

test('both languages have the same slots, and Urdu has a script to read', () => {
  expect(Object.keys(LINES.ur).sort()).toEqual(Object.keys(LINES.en).sort());
  for (const list of Object.values(LINES.ur))
    for (const line of list) {
      expect(line.script).toMatch(/[\u0900-\u097f]/);
      expect(line.text).toMatch(/^[\u0020-\u007e]+$/);
    }
  for (const list of [...Object.values(LINES.en), ...Object.values(LINES.ur)])
    for (const line of list) expect(line.text.length).toBeLessThan(120);
});

test('with both on, one calls the ball and the other answers; then they swap', () => {
  const c = new Commentary('both', quiet, () => 0);
  c.turn();
  c.say('six', { now: true });
  c.say('six+', { fresh: 8 });
  expect(run(c, 9).map((l) => l.split(':')[0])).toEqual([NAMES.en, NAMES.ur]);
  c.turn();
  c.say('four', { now: true });
  c.say('four+', { fresh: 8 });
  expect(run(c, 9).map((l) => l.split(':')[0])).toEqual([NAMES.ur, NAMES.en]);
});

test('one language alone does both parts; off says nothing', () => {
  for (const [choice, who] of [
    ['en', [NAMES.en, NAMES.en]],
    ['ur', [NAMES.ur, NAMES.ur]],
    ['off', []],
  ] as [Choice, string[]][]) {
    const c = new Commentary(choice, quiet, () => 0);
    c.say('bowled', { now: true });
    c.say('wicket+', { fresh: 8 });
    expect(run(c, 9).map((l) => l.split(':')[0])).toEqual(who);
  }
});

test('never the same line twice in a row, and old news is dropped', () => {
  const c = new Commentary('en', quiet, () => 0.3);
  const said: string[] = [];
  for (let i = 0; i < 6; i += 1) {
    c.say('four', { now: true });
    said.push(...run(c, 6));
  }
  for (let i = 1; i < said.length; i += 1)
    expect(said[i]).not.toBe(said[i - 1]);
  c.say('six', { now: true });
  c.say('fast', { fresh: 0.5 });
  expect(run(c, 6)).toHaveLength(1);
});

test('the need is one whole sentence, in the last over only', () => {
  const asked: string[][] = [];
  const mouth = {
    say: (_: string, ids: readonly string[]) => (asked.push([...ids]), 1),
    hush: () => undefined,
  };
  for (const choice of ['en', 'ur'] as const) {
    const c = new Commentary(choice, mouth, () => 0);
    c.need(7, 5);
    c.update(0.05);
    expect(c.caption?.text).toMatch(/7.*5|5.*7/);
    c.silence();
    c.need(30, 20);
    c.update(0.05);
    expect(c.caption?.text).toMatch(/30.*20|20.*30/);
  }
  expect(asked).toEqual([['need-7-5'], ['need-7-5']]);
  expect(canSay(13, 2)).toBe(false);
});

test('every shot has its word', () => {
  const words: [Parameters<typeof shotSlot>, Slot][] = [
    [['block', 0], 'block'],
    [['big hit', 0.6], 'high'],
    [['late cut', 0], 'cut'],
    [['cover drive', 0], 'drive'],
    [['pull', 0], 'pull'],
  ];
  for (const [shot, slot] of words) expect(shotSlot(...shot)).toBe(slot);
});
