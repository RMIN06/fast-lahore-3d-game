import { beforeEach, describe, expect, test } from 'vitest';
import { actClock } from '../../state/acts-store';
import {
  forgetGreetings,
  greetedAt,
  heardGreeting,
} from '../../state/greeting-store';
import type { Archetype, Vec3 } from '../npc';
import type { NpcState } from '../npc-sim';
import { yawTo } from './moment';
import { CIRCLE, HANDS, social } from './social';
import type { ActContext, ActWish, Neighbour } from './types';

// A small crowd around the picker: it is asked as src/game/Npcs.tsx asks it,
// four times a second, everybody with what the others did before.

interface Someone {
  id: string;
  at: Vec3;
  body?: 'male' | 'female';
  archetype?: Archetype;
  /** Appears at this second. */
  from?: number;
  seated?: boolean;
  queue?: 'cafe';
}
interface Scene {
  place?: string;
  doing?: ActContext['doing'];
  player?: Vec3;
  /** When the player spoke to everybody. */
  talkAt?: number;
  seconds: number;
}
interface Did {
  clock: number;
  id: string;
  wish: ActWish | undefined;
}
const STEP = 0.25;
/** Seconds of the one-shots, with room to spare. */
const SHOT = 3.6;
const LOOPS = ['explain', 'explainOne', 'listen', 'folded'];
const TOUCH = ['social.shake', 'social.shakeWarm', 'social.clap'];
const NOON = 12 * 60;

function play(people: Someone[], scene: Scene): Did[] {
  const log: Did[] = [];
  const last = new Map<string, { wish: ActWish | undefined; since: number }>();
  const player = scene.player ?? [500, 0, 500];
  for (let clock = 10; clock < 10 + scene.seconds; clock += STEP) {
    const here = people.filter((p) => clock >= 10 + (p.from ?? 0));
    const minutes = NOON + clock - 10;
    const npcOf = (p: Someone) =>
      ({
        day: { id: p.id, archetype: p.archetype ?? 'student', body: p.body },
        position: p.at,
        status: p.queue ? 'queue' : 'dwell',
        queue: p.queue && { counter: p.queue, slotTarget: p.at },
        arrivals: [{ kind: 'lunch', at: NOON + (p.from ?? -100) }],
      }) as unknown as NpcState;
    const near = (p: Someone): Neighbour[] =>
      here
        .filter((o) => o !== p)
        .map((o) => ({
          id: o.id,
          npc: npcOf(o),
          body: o.body ?? 'male',
          distance: Math.hypot(o.at[0] - p.at[0], o.at[2] - p.at[2]),
          bearing: yawTo(p.at, o.at),
          heading: last.get(o.id)?.wish?.yaw ?? 0,
          free: true,
          seated: o.seated ?? false,
          act: last.get(o.id)?.wish?.act,
        }))
        .filter((n) => n.distance < 3)
        .sort((a, b) => a.distance - b.distance);
    const lists = new Map(here.map((p) => [p.id, near(p)]));
    for (const list of lists.values())
      for (const n of list) n.nearest = lists.get(n.id)?.[0]?.id;
    const wishes = here.map((p) => {
      const before = last.get(p.id);
      const start = before?.wish?.start ?? before?.since ?? clock;
      const act = before?.wish?.act;
      const wish = social({
        npc: npcOf(p),
        id: p.id,
        body: p.body ?? 'male',
        doing: scene.doing ?? 'lunch',
        seated: p.seated ?? false,
        queue: p.queue,
        place: { kind: scene.place ?? 'lawn', indoors: false },
        clock,
        minutes,
        day: 0,
        habit: 0.4,
        playerDistance: Math.hypot(player[0] - p.at[0], player[2] - p.at[2]),
        playerBearing: yawTo(p.at, player),
        sinceTalk: clock - (scene.talkAt ?? -Infinity),
        neighbours: lists.get(p.id)!,
        last: before?.wish,
        since: before?.since ?? clock,
        ended:
          act !== undefined &&
          !LOOPS.includes(act.slice(7)) &&
          clock > start + SHOT,
      } as ActContext);
      return { p, wish };
    });
    for (const { p, wish } of wishes) {
      const before = last.get(p.id);
      const same =
        before &&
        before.wish?.act === wish?.act &&
        before.wish?.start === wish?.start;
      last.set(p.id, { wish, since: same ? before.since : clock });
      log.push({ clock, id: p.id, wish });
    }
  }
  return log;
}
/** Every time somebody begins an act. */
const begun = (log: Did[], id: string) => {
  const mine = log.filter((d) => d.id === id);
  return mine.filter(
    (d, i) =>
      d.wish?.act &&
      (d.wish.act !== mine[i - 1]?.wish?.act ||
        d.wish.start !== mine[i - 1]?.wish?.start),
  );
};
const acts = (log: Did[]) => new Set(log.flatMap((d) => d.wish?.act ?? []));
const pair = (
  a: Partial<Someone> = {},
  b: Partial<Someone> = {},
  apart = 0.95,
): Someone[] => [
  { id: 'ali', at: [0, 0, 0], ...a },
  { id: 'omar', at: [apart, 0, 0], from: 5, ...b },
];
beforeEach(forgetGreetings);

describe('friends who meet', () => {
  test('greet once, at the same moment and with the same act, then talk', () => {
    for (let k = 0; k < 20; k += 1) {
      forgetGreetings();
      const [a, b] = pair({ id: `a${k}` }, { id: `b${k}` });
      const log = play([a!, b!], { seconds: 60 });
      const [one, two] = [a!, b!].map((p) =>
        begun(log, p.id).filter((d) => TOUCH.includes(d.wish!.act!)),
      );
      expect(one).toHaveLength(1);
      expect(two).toHaveLength(1);
      const [x, y] = [one![0]!, two![0]!];
      expect(x.wish).toMatchObject({
        act: y.wish!.act,
        start: y.wish!.start,
        with: b!.id,
      });
      expect(y.wish!.with).toBe(a!.id);
      // First they turn to each other.
      expect(x.wish!.start! - x.clock).toBeGreaterThan(0.8);
      expect(Math.cos(x.wish!.yaw! - y.wish!.yaw!)).toBeCloseTo(-1);
      expect([...acts(log)].some((act) => act.includes('explain'))).toBe(true);
    }
  });

  test('hands are never shaken between a man and a woman, whoever comes', () => {
    for (let k = 0; k < 60; k += 1) {
      forgetGreetings();
      const log = play(
        pair(
          { id: `a${k}`, body: k % 2 ? 'male' : 'female' },
          { id: `b${k}`, body: k % 2 ? 'female' : 'male' },
        ),
        { seconds: 90 },
      );
      for (const { wish } of log) {
        expect(TOUCH).not.toContain(wish?.act);
        expect(wish?.act).not.toBe('social.slap');
      }
      expect(['social.heart', 'social.nod']).toContain(
        begun(log, `b${k}`)[0]!.wish!.act,
      );
    }
  });

  test('women shake hands with women, without the clap of the young men', () => {
    const seen = new Set<string>();
    for (let k = 0; k < 40; k += 1) {
      forgetGreetings();
      const log = play(
        pair({ id: `a${k}`, body: 'female' }, { id: `b${k}`, body: 'female' }),
        { seconds: 9 },
      );
      acts(log).forEach((a) => seen.add(a));
    }
    expect(seen).toContain('social.shake');
    expect(seen).toContain('social.shakeWarm');
    expect(seen).not.toContain('social.clap');
  });

  test('too near or too far for the hands: the heart or a nod', () => {
    for (const apart of [HANDS[0] - 0.1, HANDS[1] + 0.1]) {
      forgetGreetings();
      const log = play(pair({}, {}, apart), { seconds: 12 });
      TOUCH.forEach((act) => expect(acts(log)).not.toContain(act));
      expect(begun(log, 'ali').length).toBeGreaterThan(0);
    }
    forgetGreetings();
    expect(acts(play(pair({}, {}, CIRCLE + 0.2), { seconds: 40 })).size).toBe(
      0,
    );
  });

  test('a hand is never held out to nobody, also when many come at once', () => {
    for (let k = 0; k < 60; k += 1) {
      forgetGreetings();
      const people: Someone[] = Array.from({ length: 5 }, (_, i) => ({
        id: `p${k}-${i}`,
        at: [
          Math.sin(k * 7.1 + i * 2.3) * 1.1,
          0,
          Math.cos(k * 3.7 + i * 1.9) * 1.1,
        ],
        body: (k + i) % 4 ? 'male' : 'female',
        from: [0, 0, 5, 5, 7][i]!,
      }));
      const log = play(people, { seconds: 40 });
      for (const { clock, id, wish } of log) {
        if (!wish?.act || !TOUCH.includes(wish.act)) continue;
        const other = log.find((d) => d.clock === clock && d.id === wish.with)!;
        expect(other.wish, `${id} at ${clock}`).toMatchObject({
          act: wish.act,
          start: wish.start,
          with: id,
        });
      }
    }
  });
});

describe('where', () => {
  test('not where people pray, read, learn or work, nor in a line', () => {
    for (const place of [
      'prayer',
      'masjid',
      'prayer_room',
      'library',
      'classroom',
      'lab',
      'washroom',
      'auditorium',
      'office',
    ])
      expect(acts(play(pair(), { seconds: 120, place })).size, place).toBe(0);
    for (const doing of ['class', 'library', 'prayer'] as const)
      expect(acts(play(pair(), { seconds: 120, doing })).size, doing).toBe(0);
    const line = pair({ queue: 'cafe' }, { queue: 'cafe' });
    expect(acts(play(line, { seconds: 120, place: 'cafe' })).size).toBe(0);
  });

  test('on lawns, courts and in the cafe', () => {
    for (const place of ['lawn', 'court', 'cafe', 'outdoors'])
      expect(acts(play(pair(), { seconds: 60, place })).size).toBeGreaterThan(
        1,
      );
  });
});

describe('how often', () => {
  const friends: Someone[] = [
    { id: 'ali', at: [0.55, 0, 0] },
    { id: 'omar', at: [-0.27, 0, 0.47] },
    { id: 'zain', at: [-0.27, 0, -0.47] },
  ];
  const log = () => play(friends, { seconds: 900 });
  const LAUGHS = ['giggle', 'belly', 'laughHand', 'slap'].map(
    (a) => `social.${a}`,
  );

  test('a group laughs now and then, one first and the others after them', () => {
    const all = log();
    const laughs = friends.map((f) =>
      begun(all, f.id).filter((d) => LAUGHS.includes(d.wish!.act!)),
    );
    for (const list of laughs) {
      // Every one to three minutes, not all the time.
      expect(list.length).toBeGreaterThan(5);
      expect(list.length).toBeLessThan(19);
    }
    const first = laughs[0]!.map((d) => d.clock);
    let together = 0;
    laughs[1]!.forEach((d) => {
      const near = first.find((c) => Math.abs(c - d.clock) < 2);
      if (near !== undefined) together += near === d.clock ? 0 : 1;
    });
    expect(together).toBeGreaterThan(laughs[1]!.length / 2);
  });

  test('one talks and the others listen, and everybody gets a turn', () => {
    const all = log();
    const talk = (w?: ActWish) => /explain|point/.test(w?.act ?? '');
    const turns = new Map<string, number>();
    let two = 0;
    const clocks = [...new Set(all.map((d) => d.clock))];
    for (const c of clocks) {
      const now = all.filter((d) => d.clock === c && talk(d.wish));
      if (now.length > 1) two += 1;
      now.forEach((d) => turns.set(d.id, (turns.get(d.id) ?? 0) + 1));
    }
    // Only while a pointing arm of the last speaker comes down.
    expect(two / clocks.length).toBeLessThan(0.05);
    expect([...turns.keys()].sort()).toEqual(['ali', 'omar', 'zain']);
    for (const act of ['social.listen', 'social.folded', 'social.explainOne'])
      expect(acts(all)).toContain(act);
  });

  test('somebody alone notices the player now and then: near with the heart, far with a wave', () => {
    const one: Someone[] = [{ id: 'hamza', at: [0, 0, 0] }];
    const near = play(one, { seconds: 600, player: [0, 0, -2.5] });
    const mid = play(one, { seconds: 600, player: [0, 0, -5] });
    const far = play(one, { seconds: 600, player: [0, 0, -11] });
    const gone = play(one, { seconds: 600, player: [0, 0, -30] });
    expect(
      [...acts(near)].every((a) => /heart|nod/.test(a)) && acts(near).size,
    ).toBeTruthy();
    expect([...acts(mid)]).toEqual(['social.waveNear']);
    expect([...acts(far)]).toEqual(['social.waveFar']);
    expect(acts(gone).size).toBe(0);
    const times = begun(near, 'hamza').length;
    expect(times).toBeGreaterThan(3);
    expect(times).toBeLessThan(20);
  });
});

describe('with the voices', () => {
  test('whoever the player talks to answers, also in the library, but not in prayer', () => {
    const one: Someone[] = [{ id: 'sana', at: [0, 0, 0], body: 'female' }];
    const talk = (scene: Partial<Scene>) =>
      acts(play(one, { seconds: 4, player: [0, 0, -2], talkAt: 10, ...scene }))
        .size;
    expect(talk({ place: 'library', doing: 'work' })).toBe(1);
    expect(talk({ place: 'prayer', doing: 'prayer' })).toBe(0);
    expect(talk({ place: 'classroom', doing: 'class' })).toBe(0);
  });

  test('one line connects them: who says salam to the player shows it', () => {
    actClock.now = 10; // onGreeting(heardGreeting)
    heardGreeting({ speaker: 'ali', listener: 'player' });
    expect(greetedAt.size).toBe(1);
    const log = play([{ id: 'ali', at: [0, 0, 0] }], {
      seconds: 3,
      player: [0, 0, -2],
    });
    expect(begun(log, 'ali')[0]!.wish!.act).toMatch(/heart|nod/);
  });

  test('two friends whose salam is heard greet each other', () => {
    actClock.now = 10;
    heardGreeting({ speaker: 'ali', listener: 'omar' });
    const log = play(pair({}, { from: 0 }), { seconds: 6 });
    const [a] = begun(log, 'ali');
    const [b] = begun(log, 'omar');
    expect(TOUCH).toContain(a!.wish!.act);
    expect(a!.wish!.start).toBe(b!.wish!.start);
  });
});
