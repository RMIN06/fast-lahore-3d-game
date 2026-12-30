import { describe, expect, test, vi } from 'vitest';
import campusJson from '../../../data/campus.json';
import minigamesJson from '../../../data/minigames.json';
import type { MiniGameContext, Session } from '../../minigames/types';
import { rng } from '../../systems/npc';
import { InputState } from '../../systems/input-map';
import { loadCampus } from '../../world/campus-loader';
import type { SharedContext } from '../contract';
import { outcomeOf } from '../../ui/cards/outcome';
import type { Match, Member } from '../protocol';
import { hiddenFriends } from '../scene/hidden';
import { placeAside, placeRound } from './aside';
import { ASIDE, GATHER, GRACE, LIMIT, SharedEach } from './each';
import type { EachGame } from './each';
import {
  eachEvent,
  finalLines,
  placeOf,
  pointsIn,
  tableOf,
} from './each-table';
import type { EachEvent } from './each-table';

const e = (n: number, over = false): EachEvent => ({ n, over });

describe('the table', () => {
  test('the best first, the same rank for the same score', () => {
    const rows = tableOf(
      ['p1', 'p2', 'p3', 'p4'],
      new Map([
        ['p1', e(2, true)],
        ['p2', e(4)],
        ['p3', e(2)],
      ]),
      new Set(['p1', 'p2']),
    );
    expect(rows.map((r) => [r.id, r.rank, r.state])).toEqual([
      ['p2', 1, 'plays'],
      ['p1', 2, 'done'],
      ['p3', 2, 'left'],
      ['p4', 4, 'left'],
    ]);
    expect(finalLines(rows, (id) => id.toUpperCase())).toEqual([
      '1. P2: 4 (not finished)',
      '2. P1: 2',
      '2. P3: 2 (left)',
      '4. P4: 0 (left)',
    ]);
  });
  test('the card says who of the friends was first', () => {
    const place = (a: EachEvent, b: EachEvent, here = ['p1', 'p2']) =>
      placeOf(
        tableOf(
          ['p1', 'p2'],
          new Map([
            ['p1', a],
            ['p2', b],
          ]),
          new Set(here),
        ),
        'p1',
        () => 'Friend',
      );
    const feel = (line: string) =>
      outcomeOf(`${line} · 3 of 5 right`, { correct: 3, stars: 1 }).feel;
    expect(place(e(4, true), e(2, true))).toBe('You won');
    expect(feel('You won')).toBe('won');
    expect(place(e(3, true), e(3, true))).toBe('Level with Friend');
    expect(feel('Level with Friend')).toBe('level');
    expect(place(e(2, true), e(4, true))).toBe('Friend is first');
    expect(feel('Friend is first')).toBe('done');
    // Nobody has a point, or the friend has gone: nothing to compare.
    expect(place(e(0, true), e(0, true))).toBe('');
    expect(place(e(3, true), e(1), ['p1'])).toBe('');
  });
  test('reads the score on the sign', () => {
    expect(['3 / 5', '12 pts', '2 / 5 books', ''].map(pointsIn)).toEqual([
      3, 12, 2, 0,
    ]);
  });
  test('takes nothing but numbers and a room', () => {
    for (const bad of [
      { n: -1, over: false },
      { n: 1.5, over: false },
      { n: 1, over: false, text: 'hello' },
      { n: 1, over: false, room: 'a b' },
    ])
      expect(eachEvent.safeParse(bad).success).toBe(false);
  });
});

/** The smallest game with a score: five questions, one key each. */
class Five implements Session {
  readonly freeMovement = false;
  readonly ownsCamera = false;
  private readonly list: typeof minigamesJson.quiz;
  private at = 0;
  private right = 0;
  constructor(private readonly ctx: MiniGameContext) {
    const from = Math.floor(ctx.random() * (minigamesJson.quiz.length - 5));
    this.list = minigamesJson.quiz.slice(from, from + 5);
  }
  update() {
    const q = this.list[this.at];
    if (!q) return;
    for (const n of [1, 2, 3, 4] as const)
      if (this.ctx.input.consume(`choice${n}`)) {
        this.right += Number(n - 1 === q.answer);
        this.at += 1;
        return;
      }
  }
  hud() {
    const q = this.list[this.at];
    return {
      score: `${this.right} / 5`,
      status: '',
      help: '',
      ...(q ? { question: { text: q.text, options: q.options } } : {}),
    };
  }
  result() {
    return this.at < 5
      ? undefined
      : { summary: `${this.right} of 5`, score: { correct: this.right } };
  }
  dispose() {}
}

const at = { n: 0, over: false, at: [1, 0, 2] };

/** Friends with a quiz each, and a line between them. */
function friends(count: number, game: Partial<EachGame> = {}, eyes = false) {
  const ids = Array.from({ length: count }, (_, i) => `p${i + 1}`);
  const match: Match = {
    id: 1,
    game: 'quiz',
    mode: 'five',
    sides: 'each',
    seed: 5,
    teams: [ids.map((id) => ({ id })), []],
    captains: [null, null],
    host: 'p1',
  };
  const here = new Set(ids);
  const heard = new Map<string, (from: string, event: unknown) => void>();
  const place = vi.fn();
  const all = [...ids, ...(eyes ? ['eyes'] : [])].map((you) => {
    const input = new InputState();
    input.setContext('minigame');
    const line = { up: true, sent: 0 };
    const ctx = {
      input,
      random: rng(match.seed),
      data: minigamesJson,
      venue: { spaceId: `ROOM-${you}` },
      player: { feet: () => [1, 0, 2] },
      match,
      you,
      present: () => here,
      ...(you === 'eyes' ? { watching: true } : {}),
      nameOf: (m: Member) => ('id' in m && m.id === you ? 'You' : 'Friend'),
      send: (event: unknown) => {
        if (!line.up) return false;
        line.sent += 1;
        for (const [id, fn] of heard) if (id !== you) fn(you, event);
        return true;
      },
      onEvent: (fn: (from: string, event: unknown) => void) =>
        void heard.set(you, fn),
    } as unknown as SharedContext;
    const session = new SharedEach(ctx, {
      open: async (c): Promise<Session> => new Five(c),
      place,
      ...game,
    });
    return {
      session,
      line,
      press: (n: number) => {
        input.down(`Digit${n}`);
        input.up(`Digit${n}`);
      },
    };
  });
  const run = async (seconds: number, who = all) => {
    for (let t = 0; t < seconds; t += 0.1) {
      for (const f of who) f.session.update(0.1);
      await Promise.resolve();
    }
  };
  return { all, run, here, place };
}
type Friend = ReturnType<typeof friends>['all'][number];

/** Answers all five questions, `right` of them well. */
async function answer(f: Friend, right: number, run: () => Promise<void>) {
  for (let i = 0; i < 5; i += 1) {
    const { question } = f.session.hud();
    const known = minigamesJson.quiz.find((q) => q.text === question!.text)!;
    f.press(1 + (i < right ? known.answer : (known.answer + 1) % 4));
    await run();
  }
}

describe('a quiz for each', () => {
  test('same questions, one table, and it ends when all are done', async () => {
    const { all, run, place } = friends(2);
    const [a, b] = all as [Friend, Friend];
    await run(1);
    expect(place.mock.calls.map((c) => c.slice(1)).sort()).toEqual([
      [0, { ...at, room: 'ROOM-p1' }],
      [1, { ...at, room: 'ROOM-p1' }],
    ]);
    expect(a.session.hud().question).toBeDefined();
    expect(b.session.hud().question).toEqual(a.session.hud().question);
    await answer(a, 4, () => run(0.2));
    await run(1);
    expect(a.session.result()).toBeUndefined();
    expect(a.session.hud().status).toBe('You are done. Waiting for Friend…');
    await answer(b, 2, () => run(0.2));
    await run(1);
    expect(a.session.result()!.details).toEqual([
      'Everybody:',
      '1. You: 4',
      '2. Friend: 2',
    ]);
    expect(b.session.result()!.details).toEqual([
      'Everybody:',
      '1. Friend: 4',
      '2. You: 2',
    ]);
  });

  test('only in a race the card names the first one', async () => {
    for (const race of [true, false]) {
      const { all, run } = friends(2, { race });
      const [a, b] = all as [Friend, Friend];
      await run(1);
      await answer(a, 4, () => run(0.2));
      await answer(b, 2, () => run(0.2));
      await run(1);
      expect([a, b].map((f) => f.session.result()!.summary)).toEqual(
        race
          ? ['You won · 4 of 5', 'Friend is first · 2 of 5']
          : ['4 of 5', '2 of 5'],
      );
    }
  });

  test('who only looks on sees the table and plays nothing', async () => {
    const { all, run, place } = friends(2, {}, true);
    const [a, b, eyes] = all as [Friend, Friend, Friend];
    await run(1);
    expect(place).toHaveBeenCalledTimes(2);
    expect(eyes.session.hud()).toMatchObject({ keys: [] });
    expect(eyes.session.hud().question).toBeUndefined();
    expect(eyes.session.freeMovement).toBe(true);
    await answer(a, 4, () => run(0.2));
    await run(1);
    expect(eyes.session.result()).toBeUndefined();
    await answer(b, 2, () => run(0.2));
    await run(1);
    expect(eyes.session.result()!.details).toEqual([
      'Everybody:',
      '1. Friend: 4',
      '2. Friend: 2',
    ]);
    expect(eyes.line.sent).toBe(0);
  });

  test('at most two scores a second, and the last one is not lost', async () => {
    const { all, run } = friends(2);
    const [a, b] = all as [Friend, Friend];
    await run(1);
    a.line.sent = 0;
    a.line.up = false;
    await answer(a, 5, () => run(0.1));
    await answer(b, 1, () => run(0.1));
    await run(3);
    expect(a.session.result()).toBeUndefined();
    a.line.up = true;
    await run(1);
    expect(a.line.sent).toBeLessThanOrEqual(2);
    expect(b.session.result()!.details).toContain('1. Friend: 5');
    expect(a.session.result()!.details).toContain('1. You: 5');
  });

  test('does not wait for somebody who has left', async () => {
    const { all, run, here } = friends(2);
    const [a] = all as [Friend, Friend];
    await run(1);
    await answer(a, 3, () => run(0.1));
    here.delete('p2');
    await run(1, [a]);
    expect(a.session.result()!.details).toContain('2. Friend: 0 (left)');
  });

  test('nobody waits for ever: not for the start, not for the end', async () => {
    const { all, run } = friends(2);
    const [a] = all as [Friend, Friend];
    await run(GATHER - 1, [a]);
    expect(a.session.hud().question).toBeUndefined();
    await run(2, [a]);
    expect(a.session.hud().question).toBeDefined();
    await run(LIMIT + GRACE, [a]);
    expect(a.session.result()!.details).toContain(
      '1. Friend: 0 (not finished)',
    );
  });

  test('scores and table ten times a second, not in every picture', async () => {
    const points = vi.fn(() => 0);
    const { all } = friends(1, { points });
    const { session } = all[0]!;
    const tables = new Set<unknown>();
    for (let i = 0; i < 120; i += 1) {
      session.update(1 / 60);
      tables.add(session['rows']);
      await Promise.resolve();
    }
    expect(tables.size).toBeLessThan(23);
    expect(points.mock.calls.length).toBeGreaterThan(10);
    expect(points.mock.calls.length).toBeLessThan(23);
  });

  test('friends on the same spot are not drawn while they play', async () => {
    const { all, run, here } = friends(3, { hides: true });
    await run(1);
    expect(hiddenFriends.has('p2')).toBe(true);
    here.delete('p3');
    await run(0.2, [all[0]!]);
    expect(hiddenFriends.has('p3')).toBe(true);
    await run(ASIDE + 0.2, [all[0]!]);
    expect(hiddenFriends.has('p3')).toBe(false);
    for (const f of all) f.session.dispose();
    expect(hiddenFriends.size).toBe(0);
  });
});

test('eight friends stand apart from each other in the open', () => {
  const { campus } = loadCampus(campusJson, { mode: 'site-plan' });
  const [x, z] = campus.areas.find((a) => a.id === 'basketball')!.polygon![0]!;
  const spots = Array.from({ length: 8 }, (_, i) =>
    placeRound(campus, [x, 0, z], i),
  );
  for (const [i, p] of spots.entries())
    for (const q of spots.slice(i + 1))
      expect(Math.hypot(p[0] - q[0], p[2] - q[2])).toBeGreaterThan(0.7);
});

test('after a game on one spot all stand apart, and nobody on the spot', () => {
  const { campus } = loadCampus(campusJson, { mode: 'site-plan' });
  const [x, z] = campus.areas.find((a) => a.id === 'basketball')!.polygon![0]!;
  const spots = Array.from({ length: 8 }, (_, i) =>
    placeAside(campus, [x, 0, z], i),
  );
  for (const [i, p] of spots.entries())
    for (const q of [[x, 0, z] as const, ...spots.slice(i + 1)])
      expect(Math.hypot(p[0] - q[0], p[2] - q[2])).toBeGreaterThan(0.7);
});
