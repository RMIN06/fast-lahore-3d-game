import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { Commentary, fourSlots, shotSlot, sixSlots } from './commentary';
import type { Choice } from './commentary';
import { canSay, LINES, NAMES } from './commentary-lines';
import type { Slot } from './commentary-lines';
import sheet from '../../world/commentary-sheet.json';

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

type Spoken = Record<
  string,
  { text: string; beats: { s: string; t: string }[] }[]
>;
const spoken = (tongue: 'en' | 'ur') =>
  JSON.parse(
    readFileSync(`scripts/commentary/${tongue}.json`, 'utf8'),
  ) as Spoken;

test('both languages have the same slots, and every line says how it is spoken', () => {
  expect(Object.keys(LINES.ur).sort()).toEqual(Object.keys(LINES.en).sort());
  for (const tongue of ['en', 'ur'] as const) {
    const source = spoken(tongue);
    for (const [slot, texts] of Object.entries(LINES[tongue])) {
      // Made with scripts/commentary-lines.mjs.
      expect(source[slot]!.map((l) => l.text)).toEqual(texts);
      expect(new Set(texts).size).toBe(texts.length);
      for (const { text, beats } of source[slot]!) {
        expect(text).toMatch(/^[\u0020-\u007e]{2,95}$/);
        expect(beats.length).toBeGreaterThan(0);
        for (const { s, t } of beats) {
          expect(t).toMatch(/^(low|calm|rise|hold|burst|fall|fast)$/);
          if (tongue === 'ur') expect(s).toMatch(/[\u0900-\u097f]/);
        }
      }
    }
  }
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

test('every kind of six has its own words', () => {
  const to = (deg: number) => ({ angle: (deg * Math.PI) / 180 });
  // About 20 m over the rope from the very middle, 14 m well hit, 8 m just so.
  expect(sixSlots(to(0), 20, false)).toEqual(['six-huge']);
  expect(sixSlots(to(0), 20, true)).toEqual(['six-huge']);
  expect(sixSlots(to(0), 14, true)).toEqual(['six-again']);
  expect(sixSlots(to(0), 8, false)).toEqual(['six-just']);
  expect(sixSlots(to(0), 14, false)[0]).toBe('six-straight');
  expect(sixSlots(to(30), 14, false)[0]).toBe('six-off');
  expect(sixSlots(to(-30), 14, false)[0]).toBe('six-leg');
  const four = (shot: Parameters<typeof shotSlot>[0], again = false) =>
    fourSlots({ grade: 'perfect', shot }, again)[0];
  expect(four('late cut')).toBe('four-cut');
  expect(four('sweep')).toBe('four-pull');
  expect(four('cover drive')).toBe('four-drive');
  expect(four('cover drive', true)).toBe('four-again');
  expect(fourSlots({ grade: 'edge', shot: 'pull' }, true)).toEqual([
    'four-lucky',
  ]);
});

test('of the words for a six, none comes back before four others were heard', () => {
  let n = 0;
  const c = new Commentary('ur', quiet, () => (n = (n * 7 + 0.37) % 1));
  const said: string[] = [];
  for (let i = 0; i < 40; i += 1) {
    c.say(['six-straight', 'six'], { now: true });
    said.push(...run(c, 8));
  }
  expect(said).toHaveLength(40);
  said.forEach((line, i) =>
    expect(said.slice(Math.max(0, i - 4), i)).not.toContain(line),
  );
  // Every line had its turn.
  expect(new Set(said).size).toBe(
    LINES.ur['six-straight'].length + LINES.ur.six.length,
  );
});

test('while the voices arrive, a line that can be heard goes first, but not twice', () => {
  const here = new Set(['won-2']);
  const mouth = {
    ...quiet,
    length: (_: string, id: string) => (here.has(id) ? 1 : undefined),
  };
  const c = new Commentary('en', mouth, () => 0);
  const next = () => {
    c.say('won', { now: true });
    return LINES.en.won.indexOf(run(c, 8)[0]!.split(': ')[1]!);
  };
  expect(next()).toBe(2);
  // The only one that is here was just heard: the others have their turn, in words.
  expect(next()).toBe(0);
  here.add('won-3');
  expect(next()).toBe(3);
});

test('a match begins with what stands first in the files', () => {
  const first = ['intro', 'intro+', 'toss', 'start', 'runup'];
  for (const [id, { cues }] of Object.entries(
    sheet as unknown as Record<string, { cues: Record<string, number[]> }>,
  )) {
    if (!id.startsWith('cricket')) continue;
    const names = Object.keys(cues);
    expect(names.slice(0, first.length)).toEqual(first.map((s) => `${s}-0`));
    // One line for every moment comes before the second of any.
    const slots = Object.keys(LINES.en).length;
    expect(names.slice(0, slots).every((n) => n.endsWith('-0'))).toBe(true);
    const all = Object.values(cues).reduce((sum, [, n]) => sum + n!, 0);
    expect(cues[names[slots]!]![0]! / all, id).toBeLessThan(0.25);
  }
});

test('the English words under a high ball are short enough to be said in time', () => {
  const packs = sheet as unknown as Record<
    string,
    { cues: Record<string, number[]> }
  >;
  for (const style of ['funky', 'standard'])
    LINES.en.under.forEach((text, i) =>
      expect(
        packs[`cricket-${style}-en`]!.cues[`under-${i}`]![2],
        `${style}: ${text}`,
      ).toBeLessThanOrEqual(0.9),
    );
});

test('without the floodlights nobody praises them', () => {
  const said = (lamps: boolean) => {
    const all = new Set<string>();
    for (const tongue of ['en', 'ur'] as const) {
      const c = new Commentary(tongue, quiet);
      c.lamps = lamps;
      for (let i = 0; i < 80; i += 1)
        for (const slot of ['intro', 'intro+', 'high', 'end+'] as const) {
          expect(c.say(slot, { now: true })).toBe(true);
          // The second man waits a moment before he answers.
          for (let k = 0; k < 20 && !c.caption; k += 1) c.update(0.05);
          all.add(c.caption!.text);
        }
    }
    return [...all].filter((t) => /lights/i.test(t));
  };
  expect(said(true).length).toBeGreaterThan(3);
  expect(said(false)).toEqual([]);
});
