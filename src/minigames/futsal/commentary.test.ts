import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { createPhysicsWorld, initRapier } from '../../systems/physics';
import type { Rapier, World } from '../../systems/physics';
import { Commentary, goalSlot, LINES } from './commentary';
import type { Slot } from './commentary';
import type { FutsalEvent, Who } from './events';
import sheet from '../../world/commentary-sheet.json';
import { openMatch } from './testing';

const quiet = { say: () => undefined, hush: () => undefined };
const who = (team: 0 | 1, keeper = false): Who => ({
  name: 'Ali',
  team,
  you: false,
  keeper,
});
const US = who(0),
  THEM = who(1);

/** The slot a line stands in; no line stands in two. */
const slotOf = new Map<string, Slot>();
for (const tongue of ['en', 'ur'] as const)
  for (const [slot, texts] of Object.entries(LINES[tongue]))
    for (const text of texts) slotOf.set(text, slot as Slot);

/** Lets time go by and writes down what is said. */
function listen(
  c: Commentary,
  seconds: number,
  playing = false,
  run = 0,
): Slot[] {
  const heard: Slot[] = [];
  let was = c.caption;
  for (let t = 0; t < seconds; t += 0.05) {
    c.update(0.05, playing, run);
    if (c.caption && c.caption !== was) heard.push(slotOf.get(c.caption.text)!);
    was = c.caption;
  }
  return heard;
}
const fresh = (choice: 'en' | 'both' = 'en') => {
  const c = new Commentary(choice, quiet, () => 0.4);
  listen(c, 1);
  return c;
};
/** What one event makes them say when all is quiet. */
const after = (...events: FutsalEvent[]) => {
  const c = fresh();
  for (const e of events) c.hear(e);
  return listen(c, 12);
};

test('both languages have the same slots, and every line says how it is spoken', () => {
  type Spoken = Record<
    string,
    { text: string; beats: { s: string; t: string }[] }[]
  >;
  expect(Object.keys(LINES.ur).sort()).toEqual(Object.keys(LINES.en).sort());
  let all = 0;
  for (const tongue of ['en', 'ur'] as const) {
    const source = JSON.parse(
      readFileSync(`scripts/commentary/futsal-${tongue}.json`, 'utf8'),
    ) as Spoken;
    expect(Object.keys(source).sort()).toEqual(Object.keys(LINES.en).sort());
    for (const [slot, texts] of Object.entries(LINES[tongue])) {
      // Made with scripts/commentary-lines.mjs.
      expect(source[slot]!.map((l) => l.text)).toEqual(texts);
      expect(LINES.en[slot as Slot]).toHaveLength(texts.length);
      all += texts.length;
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
  expect(slotOf.size).toBe(all);
});

test('every recording belongs to a line, and no line is without one', () => {
  type Sheet = { file: string; cues: Record<string, [number, number, number]> };
  const packs = Object.entries(
    sheet as unknown as Record<string, Sheet>,
  ).filter(([id]) => id.startsWith('futsal-'));
  expect(packs.length).toBeGreaterThan(1);
  for (const [id, { file, cues }] of packs) {
    expect(file).toBe(`audio/commentary-${id}.bin`);
    const lines = LINES[id.endsWith('-en') ? 'en' : 'ur'];
    const names = Object.entries(lines).flatMap(([slot, texts]) =>
      texts.map((_, i) => `${slot}-${i}`),
    );
    expect(Object.keys(cues).sort(), id).toEqual(names.sort());
    // On a slow line the beginning of a match, and of the penalties, comes first.
    expect(Object.keys(cues).slice(0, 4), id).toEqual(
      ['welcome', 'welcome+', 'kickoff', 'pen-ready'].map((s) => `${s}-0`),
    );
    const data = readFileSync(`public/${file}`);
    let at = 0;
    for (const [name, [from, bytes, seconds]] of Object.entries(cues)) {
      expect(from, `${id} ${name}`).toBe(at);
      expect(data.toString('latin1', from, from + 4)).toBe('OggS');
      expect(seconds, `${id} ${name}`).toBeGreaterThan(0.3);
      expect(seconds, `${id} ${name}`).toBeLessThan(12);
      at += bytes;
    }
    expect(at, id).toBe(data.length);
  }
});

test('every goal has its own words', () => {
  const goal = (e: Partial<Parameters<typeof goalSlot>[0]> = {}) => ({
    team: 0 as const,
    own: false,
    metres: 6,
    score: [2, 0] as const,
    ...e,
  });
  expect(goalSlot(goal(), false, undefined)).toBe('goal-us');
  expect(goalSlot(goal(), false, 1)).toBe('goal-us');
  expect(goalSlot(goal(), false, 0)).toBe('goal-us-again');
  expect(goalSlot(goal({ team: 1 }), false, 1)).toBe('goal-them');
  expect(goalSlot(goal({ own: true }), false, 0)).toBe('goal-own');
  expect(goalSlot(goal({ score: [1, 1] }), false, 1)).toBe('goal-equal');
  expect(goalSlot(goal({ how: 'header' }), false, 1)).toBe(
    'goal-header-or-volley',
  );
  expect(goalSlot(goal({ metres: 13, how: 'volley' }), false, 1)).toBe(
    'goal-long',
  );
  expect(goalSlot(goal({ metres: 13 }), true, 0)).toBe('goal-late');
});

test('the right words for what happens', () => {
  const by = US,
    from = THEM;
  const shot = (metres: number): FutsalEvent => ({
    type: 'shot',
    by,
    how: 'laces',
    metres,
    verdict: 'none',
  });
  const save = (how: 'catch' | 'legs' | 'punch' | 'parry'): FutsalEvent => ({
    type: 'save',
    by,
    from,
    how,
  });
  const score = [1, 0] as const;
  const cases: [FutsalEvent[], Slot[]][] = [
    [[{ type: 'walkin' }], ['welcome', 'welcome+']],
    [[{ type: 'kickoff', team: 0, half: 1 }], ['kickoff']],
    [[{ type: 'kickoff', team: 1, half: 2 }], ['second-half']],
    [[shot(6)], ['shoot']],
    [[shot(14)], ['long-shot']],
    [[save('catch')], ['save-catch']],
    [[save('legs')], ['save-feet', 'save+']],
    [[save('punch')], ['save-dive', 'save+']],
    [[{ type: 'miss', by, way: 'post' }], ['post', 'miss+']],
    [[{ type: 'miss', by, way: 'wide' }], ['wide', 'miss+']],
    [[{ type: 'miss', by, way: 'over' }], ['over', 'miss+']],
    [[{ type: 'block', by, from }], ['block']],
    [[{ type: 'tackle', by, from, slide: false }], ['tackle']],
    [[{ type: 'tackle', by, from, slide: true }], ['slide']],
    [[{ type: 'feint', by, past: from }], ['feint']],
    [[{ type: 'feint', by }], []],
    [[{ type: 'foul', by, on: from }], ['foul']],
    [[{ type: 'restart', kind: 'corner', team: 0 }], ['corner']],
    [[{ type: 'restart', kind: 'kickin', team: 0 }], ['kick-in']],
    [[{ type: 'restart', kind: 'clearance', team: 0 }], []],
    [[{ type: 'four-seconds', team: 0 }], ['four-seconds']],
    [[{ type: 'halftime', score }], ['half-time', 'half-time+']],
    [[{ type: 'golden-goal' }], ['golden']],
    [[{ type: 'full-time', score, shootout: false }], ['won', 'end+']],
    [[{ type: 'full-time', score: [0, 1], shootout: false }], ['lost', 'end+']],
    [[{ type: 'full-time', score: [1, 1], shootout: false }], ['draw', 'end+']],
    [[{ type: 'full-time', score: [1, 1], shootout: true }], []],
    [
      [{ type: 'goal', team: 0, own: false, metres: 5, score }],
      ['goal-us', 'goal+'],
    ],
    [[{ type: 'goal', team: 0, own: true, score }], ['goal-own']],
  ];
  const used = new Set<Slot>();
  for (const [events, slots] of cases) {
    expect(after(...events), JSON.stringify(events)).toEqual(slots);
    slots.forEach((s) => used.add(s));
  }
  const c = fresh();
  c.spot(false, 2);
  expect(listen(c, 4)).toEqual(['pen-ready']);
  c.spot(true, 2);
  expect(listen(c, 6)).toEqual(['pen-last']);
  c.penalty({ type: 'goal', team: 1, own: false, score });
  expect(listen(c, 5)).toEqual(['pen-goal']);
  c.penalty(save('parry'));
  expect(listen(c, 5)).toEqual(['pen-saved']);
  c.penalty({ type: 'miss', by, way: 'post' });
  expect(listen(c, 5)).toEqual(['pen-missed']);
  // The last one is told to its end before the whole shootout is.
  c.penalty({ type: 'goal', team: 0, own: false, score });
  const end = listen(c, 1);
  c.end([4, 3], false);
  end.push(...listen(c, 12));
  expect(end).toEqual(['pen-goal', 'won', 'end+']);
  // The rest of the slots has a test of its own.
  const rest = Object.keys(LINES.en).filter(
    (s) => !used.has(s as Slot) && !s.startsWith('pen-'),
  );
  expect(rest.sort()).toEqual([
    'attack',
    'build',
    'goal-equal',
    'goal-header-or-volley',
    'goal-late',
    'goal-long',
    'goal-them',
    'goal-us-again',
    'last-seconds',
    'quiet',
  ]);
});

test('three passes of one side are worth a word, but not every six seconds twice', () => {
  const c = fresh();
  const pass = (by: Who) => c.hear({ type: 'pass', by, how: 'inside' });
  pass(US);
  pass(US);
  pass(THEM);
  pass(US);
  expect(listen(c, 3)).toEqual([]);
  pass(US);
  pass(US);
  expect(listen(c, 4.5)).toEqual(['build']);
  for (let i = 0; i < 3; i += 1) pass(US);
  expect(listen(c, 2.5)).toEqual([]);
  pass(US);
  expect(listen(c, 1)).toEqual(['build']);
});

test('a man who runs free: only when the line is over before he is there', () => {
  expect(listen(fresh(), 1, true, 0.8)).toEqual([]);
  expect(listen(fresh(), 1, true, 2.4)).toEqual(['attack']);
  // Once for a run.
  expect(listen(fresh(), 6, true, 2.4)).toEqual(['attack']);
});

test('a shot cuts in, and what comes of it cuts in again', () => {
  const c = fresh();
  c.hear({ type: 'foul', by: US, on: THEM });
  const heard = listen(c, 0.5);
  c.hear({ type: 'shot', by: US, how: 'laces', metres: 6, verdict: 'none' });
  heard.push(...listen(c, 0.5));
  c.hear({ type: 'save', by: THEM, from: US, how: 'parry' });
  heard.push(...listen(c, 0.5));
  // Nothing small while he speaks.
  c.hear({ type: 'tackle', by: THEM, from: US, slide: false });
  heard.push(...listen(c, 9));
  expect(heard).toEqual(['foul', 'shoot', 'save-dive', 'save+']);
});

test('the last seconds are called once in a half; a goal in them is a late one', () => {
  const c = fresh();
  c.hear({ type: 'kickoff', team: 0, half: 2 });
  listen(c, 6);
  const heard: Slot[] = [];
  for (let left = 10; left > 0; left -= 1) {
    c.hear({ type: 'last-seconds', left });
    heard.push(...listen(c, 1));
  }
  expect(heard).toEqual(['last-seconds']);
  c.hear({ type: 'goal', team: 1, own: false, score: [0, 1] });
  expect(listen(c, 9)).toEqual(['goal-late', 'goal+']);
  // In the first half it is not the end yet.
  const d = fresh();
  d.hear({ type: 'kickoff', team: 0, half: 1 });
  listen(d, 6);
  d.hear({ type: 'last-seconds', left: 5 });
  listen(d, 5);
  d.hear({ type: 'goal', team: 1, own: false, score: [0, 1] });
  expect(listen(d, 9)[0]).toBe('goal-them');
});

test('somebody says something when nothing happens for nine seconds', () => {
  const c = fresh();
  expect(listen(c, 7, true)).toEqual([]);
  expect(listen(c, 3, true)).toEqual(['quiet']);
  // Not while the ball is out.
  expect(listen(c, 20, false)).toEqual([]);
});

test('with both languages on they swap leads after a big moment', () => {
  const c = fresh('both');
  const leads: string[] = [];
  for (let i = 0; i < 4; i += 1) {
    c.hear({ type: 'goal', team: 0, own: false, metres: 5, score: [i + 1, 0] });
    c.update(0.05);
    leads.push(c.caption!.tongue);
    const heard = listen(c, 9);
    expect(heard).toEqual(['goal+']);
    c.hear({ type: 'kickoff', team: 1, half: 1 });
    c.clear();
    c.hear({ type: 'restart', kind: 'clearance', team: 0 });
  }
  expect(new Set(leads).size).toBe(2);
});

describe('a whole match', () => {
  let R: Rapier, world: World;
  beforeAll(async () => {
    R = await initRapier();
    world = createPhysicsWorld(R, [], {
      groundCenter: [0, 0],
      groundHalfSize: 1000,
    });
  });
  afterAll(() => world.free());

  test(
    'they speak, but never without a break, and nothing twice in a row',
    { timeout: 120_000 },
    () => {
      const seen = new Map<Slot, number>();
      for (const [seed, size] of [
        [1, 3],
        [2, 5],
      ] as const) {
        const { match: g, robot } = openMatch(
          R,
          world,
          { size, half: 120, level: 'normal', extra: 0, auto: true },
          { seed, fps: 30 },
        );
        const said: string[] = [];
        let was = g.talk.caption,
          spoken = 0,
          stretch = 0,
          longest = 0,
          silent = 0,
          still = 0;
        const { seconds, result } = robot.play(
          g,
          () => {},
          500,
          () => {
            const { talk } = g;
            if (talk.caption && talk.caption !== was) {
              said.push(talk.caption.text);
              const slot = slotOf.get(talk.caption.text)!;
              seen.set(slot, (seen.get(slot) ?? 0) + 1);
            }
            was = talk.caption;
            if (talk.busy) {
              spoken += 1 / 30;
              stretch += 1 / 30;
              still = 0;
            } else {
              stretch = 0;
              still += 1 / 30;
            }
            longest = Math.max(longest, stretch);
            silent = Math.max(silent, still);
          },
        );
        g.dispose();
        expect(result).toBeDefined();
        expect(said.length).toBeGreaterThan(seconds / 12);
        expect(spoken / seconds).toBeGreaterThan(0.25);
        expect(spoken / seconds).toBeLessThan(0.75);
        // Around 12 s; more only when a goal falls right before a whistle.
        expect(longest).toBeLessThan(35);
        expect(silent).toBeLessThan(16);
        said.forEach((line, i) => expect(line).not.toBe(said[i - 1]));
      }
      for (const slot of ['kickoff', 'build', 'shoot', 'second-half'] as const)
        expect(seen.get(slot), slot).toBeGreaterThan(0);
      expect(seen.get('half-time')).toBe(2);
      expect(seen.get('end+')).toBe(2);
    },
  );
});
