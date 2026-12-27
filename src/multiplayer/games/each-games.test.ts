import { readFileSync } from 'node:fs';
import { importNavMesh, init } from 'recast-navigation';
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  onTestFinished,
  test,
  vi,
} from 'vitest';
import type { Session, Vec3 } from '../../minigames/types';
import { walkMap } from '../../state/npc-store';
import { usePlayerStore } from '../../state/player-store';
import { advanceWeather } from '../../state/weather-store';
import { roomContext } from '../../minigames/classroom/testing';
import { pointAlong, wayLength } from '../../minigames/world/routes';
import { rng } from '../../systems/npc';
import { initRapier } from '../../systems/physics';
import type { Rapier } from '../../systems/physics';
import { loadedCampus } from '../../world/campus';
import { createNpcSim } from '../../world/npc-world';
import { testContext } from '../../stories/kit/testing';
import { readKept, writeKept } from '../../systems/keep';
import { z } from 'zod';
import type { SharedContext } from '../contract';
import type { Match, Member } from '../protocol';
import { hiddenFriends } from '../scene/hidden';
import type { SharedEach } from './each';
import { startEach } from './each-games';

// Two friends in every game for one: the same start for both, and one table at the end.

/** The fall of the block is worked out by the browser; here it is simply there. */
vi.mock('../../minigames/bombfblock/wreck/show', () => ({
  Show: class {
    film = { hits: [] };
    failed = false;
    ready = true;
    share = 1;
    begin() {}
    set() {}
    dispose() {}
  },
}));
/** The real physics, for the games outside. */
let physics: Rapier | undefined;

const DT = 0.1;
const SEED = 7;

/** Two friends with a line between them; the second stands somewhere else. */
function friends(game: string, mode: string, space?: string) {
  const ids = ['p1', 'p2'];
  const match: Match = {
    id: 1,
    game,
    mode,
    sides: 'each',
    seed: SEED,
    teams: [ids.map((id) => ({ id })), []],
    captains: [null, null],
    host: 'p1',
  };
  const heard = new Map<string, (from: string, event: unknown) => void>();
  const all = ids.map((you, i) => {
    const base = testContext('friends').ctx;
    if (physics)
      Object.assign(base, {
        R: physics,
        world: new physics.World({ x: 0, y: -9.81, z: 0 }),
      });
    else {
      Object.assign(base.world, {
        removeCollider: () => undefined,
        castRay: () => null,
      });
      Object.assign(base.R, { Ray: class {} });
    }
    if (space) base.venue = roomContext(space).venue;
    const feet = base.player.feet();
    base.player.teleport([feet[0] + i * 2, feet[1], feet[2]]);
    const ctx: SharedContext = {
      ...base,
      random: rng(match.seed),
      match,
      you,
      isHost: () => you === 'p1',
      present: () => new Set(ids),
      nameOf: (m: Member) => ('id' in m && m.id === you ? 'You' : 'Friend'),
      lookOf: () => undefined,
      send: (event) => {
        for (const [id, fn] of heard) if (id !== you) fn(you, event);
        return true;
      },
      onEvent: (fn) => void heard.set(you, fn),
    };
    const session = startEach(ctx) as SharedEach;
    return {
      ctx,
      session,
      press: (code: string) => {
        ctx.input.down(code);
        ctx.input.up(code);
      },
      /** The game of this friend, out of the frame and of the wrap that loads it. */
      get game(): Session | undefined {
        let game: Session | undefined = session;
        for (;;) {
          const wrap = game as { inner?: Session; real?: Session } | undefined;
          if (wrap && 'inner' in wrap) game = wrap.inner;
          else if (wrap && 'real' in wrap && 'failed' in wrap) game = wrap.real;
          else return game;
        }
      },
      get points() {
        return session['mine'].n;
      },
    };
  });
  type Friend = (typeof all)[number];
  const [a, b] = all as [Friend, Friend];
  const step = async (dt = DT) => {
    for (const f of all) {
      f.session.update(dt);
      // The host component puts the player where a game wants him.
      const { teleport, requestTeleport } = usePlayerStore.getState();
      if (teleport) {
        f.ctx.player.teleport([...teleport.position]);
        requestTeleport(undefined);
      }
    }
    advanceWeather(dt);
    await Promise.resolve();
  };
  return {
    a,
    b,
    all,
    async open() {
      for (let i = 0; i < 400 && !(a.game && b.game); i += 1) {
        // Games load their own files.
        await new Promise((r) => setTimeout(r, 5));
        await step(i < 3 ? DT : 0.01);
      }
      expect(a.game).toBeDefined();
      expect(b.game).toBeDefined();
    },
    /** Until everybody has the table; `play` moves one friend. Gives the seconds. */
    async end(play: (f: Friend, t: number) => void = () => {}) {
      let t = 0;
      for (; t < 1500 && !(a.session.result() && b.session.result()); t += DT) {
        for (const f of all) if (!f.session['mine'].over) play(f, t);
        await step();
      }
      const table = a.session.result()?.details;
      expect(table?.[0]).toBe('Everybody:');
      expect(table).toHaveLength(3);
      for (const f of all) f.session.dispose();
      expect(hiddenFriends.size).toBe(0);
      return { seconds: t, table: table! };
    },
  };
}
type Friend = ReturnType<typeof friends>['a'];

/** The hidden parts of a game, for the comparison of two friends. */
const inside = <T>(f: Friend) => f.game as unknown as T;
const hud = (f: Friend) => f.game!.hud();
/** The rebuilt games take minutes and a mouse: their own tests play them, here only the end counts. */
const finish = (f: Friend, score: Record<string, number>) => {
  f.game!.result = () => ({ summary: 'The end', score });
};
/** Both finish with these scores; gives the table. */
async function ends(
  m: ReturnType<typeof friends>,
  a: Record<string, number>,
  b: Record<string, number>,
) {
  finish(m.a, a);
  finish(m.b, b);
  return (await m.end()).table;
}

// Two friends load a game at once: a browser waits for the whole file, but here
// the second one may get it half read ("start is not a function"). One after the
// other, before anything begins.
beforeAll(async () => {
  await import('../../minigames/classroom/sneak');
  await import('../../minigames/classroom/paperthrow');
  await import('../../minigames/classroom/attendance');
  await import('../../minigames/classroom/presentation');
  await import('../../minigames/classroom/surprise');
  await import('../../minigames/chairush/game');
  await import('../../minigames/parkingpuzzle/game');
  await import('../../minigames/bikerepair/game');
  await import('../../minigames/bombfblock/game');
  await import('../../minigames/world/rain/game');
  await import('../../minigames/world/photo/game');
  await import('../../minigames/world/fog/game');
  await import('../../minigames/world/race/game');
  await import('../../minigames/world/night/game');
  await import('../../stories/fypdemo/story');
  await import('../../stories/examweek/story');
  await import('../../stories/rumours/story');
  await import('../../stories/radio/story');
  await import('../../stories/farewell/story');
  await import('../../stories/societyweek/story');
}, 240_000);

afterEach(() => usePlayerStore.getState().requestTeleport(undefined));

describe('in the classroom', () => {
  const card = (f: Friend) => hud(f).classroom?.card;
  /** Starts with the first button; never presses on the last card. */
  const go = (f: Friend) => {
    const c = card(f);
    if (c?.actions.some((x) => x.id === 'go')) f.game!.act!('go');
  };

  test.each(['khansi', 'achanak', 'radar'])(
    'sneakphone %s: one class, the same teacher',
    async (mode) => {
      const m = friends('sneakphone', mode, 'C-1-CS1');
      await m.open();
      type Sneak = { mind: { next: (p: number) => unknown }; teacher: unknown };
      const steps = m.all.map((f) => {
        // One has already used up some luck.
        if (f === m.b) f.ctx.random();
        return Array.from({ length: 5 }, () => inside<Sneak>(f).mind.next(0.2));
      });
      expect(steps[1]).toEqual(steps[0]);
      const { seconds, table } = await m.end(go);
      expect(seconds).toBeLessThan(150);
      expect(table[1]).not.toMatch(/not finished/);
    },
  );

  test('paperthrow: the same teacher at every desk', async () => {
    const m = friends('paperthrow', 'round', 'C-1-CS1');
    await m.open();
    type Paper = { mind: { next: (p: number) => unknown } };
    const steps = m.all.map((f) => {
      if (f === m.b) f.ctx.random();
      return [0, 1, 2, 3, 4].map(() => inside<Paper>(f).mind.next(0.2));
    });
    expect(steps[1]).toEqual(steps[0]);
    const table = await ends(m, { hits: 1 }, { hits: 0 });
    expect(table[1]).toMatch(/points$/);
  });

  test('presentation: the same talk for both', async () => {
    const m = friends('presentation', 'talk', 'C-1-CS1');
    await m.open();
    const [a, b] = m.all.map((f) => inside<{ topic: number }>(f).topic);
    expect(a).toBeGreaterThanOrEqual(0);
    expect(b).toBe(a);
    expect(await ends(m, { stars: 1 }, { stars: 3 })).toEqual([
      'Everybody:',
      '1. Friend: 3 stars',
      '2. You: 1 stars',
    ]);
  });

  test('surprise quiz: one paper for all, whatever each has written before', async () => {
    writeKept('sets', { quiz: { left: [1], last: 0 } });
    const m = friends('quiz', 'surprise', 'C-1-CS1');
    await m.open();
    type Quiz = { set: number; answers: { questions?: unknown } };
    expect(inside<Quiz>(m.b).set).toBe(inside<Quiz>(m.a).set);
    expect(inside<Quiz>(m.b).answers).toEqual(inside<Quiz>(m.a).answers);
    // Right answers count, not ticks.
    expect(await ends(m, { correct: 2 }, { correct: 7 })).toEqual([
      'Everybody:',
      '1. Friend: 7 points',
      '2. You: 2 points',
    ]);
  });

  test.each(['arrows', 'memory'])(
    'attendance %s: whoever is there in time is before the others',
    async (mode) => {
      walkMap.route = (x, y) => [x, y];
      try {
        const m = friends('attendance', mode, 'C-1-CS1');
        await m.open();
        expect(
          await ends(m, { present: 1, spare: 12 }, { present: 0 }),
        ).toEqual(['Everybody:', '1. You: 112 points', '2. Friend: 0 points']);
      } finally {
        walkMap.route = undefined;
      }
    },
  );
});

describe('round the campus', () => {
  beforeAll(async () => {
    await init();
    const bytes = readFileSync(
      new URL('../../../public/navmesh/campus.bin', import.meta.url),
    );
    const { navMesh } = importNavMesh(new Uint8Array(bytes));
    walkMap.query = createNpcSim(navMesh, loadedCampus.campus).query;
    physics = await initRapier();
  });
  afterAll(() => {
    walkMap.query = undefined;
    physics = undefined;
  });
  /** Closes the page that explains the game. */
  const read = (f: Friend) => {
    if (hud(f).world?.brief) f.press('KeyE');
  };

  test.each(['gate-library', 'library-f', 'gate3-c'])(
    'raindash %s: whoever arrives has the points of the way',
    async (mode) => {
      const m = friends('raindash', mode);
      await m.open();
      expect(await ends(m, { points: 240 }, { points: 90 })).toEqual([
        'Everybody:',
        '1. You: 240 points',
        '2. Friend: 90 points',
      ]);
    },
  );

  test('bombfblock: the boom counts, and every time the guard was faster', async () => {
    const m = friends('bombfblock', 'boom');
    await m.open();
    type Bomb = { hide(): void; hidden: { at: Vec3 }[] };
    const [one, two] = m.all.map((f) => {
      if (f === m.b) f.ctx.random();
      const g = inside<Bomb>(f);
      if (!g.hidden.length) g.hide();
      return g.hidden.map((h) => h.at);
    });
    expect(one!.length).toBeGreaterThan(0);
    expect(two).toEqual(one);
    expect(await ends(m, { points: 50, caught: 1 }, { caught: 3 })).toEqual([
      'Everybody:',
      '1. You: 90 points',
      '2. Friend: 0 points',
    ]);
  });

  test('photohunt: the same five pictures, wherever a friend stands', async () => {
    vi.stubGlobal('window', new EventTarget());
    onTestFinished(() => void vi.unstubAllGlobals());
    // Read once before: two friends who ask at the same moment get half a file
    // from the test runner. A browser waits until it is whole.
    await import('../../minigames/world/photo/game');
    await import('../../minigames/world/race/game');
    const m = friends('photohunt', 'round');
    m.b.ctx.player.teleport([60, 0, 60]);
    await m.open();
    type Hunt = {
      spots: { title: string; at: Vec3; yaw: number }[];
      round: { scores: number[] };
    };
    const spots = m.all.map((f) => inside<Hunt>(f).spots.map((s) => s.title));
    expect(new Set(spots[0]).size).toBe(5);
    expect(spots[1]).toEqual(spots[0]);
    const { table } = await m.end((f) => {
      read(f);
      const { spots: all, round } = inside<Hunt>(f);
      const spot = all[round.scores.length];
      if (f !== m.a || !spot) return;
      f.ctx.player.teleport([...spot.at]);
      f.ctx.player.setYaw(spot.yaw);
      f.ctx.input.down('Mouse0');
      f.ctx.input.up('Mouse0');
    });
    expect(m.a.points).toBeGreaterThan(200);
    expect(table[2]).toBe('2. Friend: 0 points');
  });

  test('fogfriend: the voices stand at the same places in every round', async () => {
    const m = friends('fogfriend', 'rounds');
    await m.open();
    type Fog = {
      round: number;
      callers: { who: { at: Vec3 } }[];
      used: number;
    };
    const places = m.all.map(() => new Map<number, Vec3[]>());
    const { seconds, table } = await m.end((f) => {
      read(f);
      const { round, callers, used } = inside<Fog>(f);
      const mine = places[m.all.indexOf(f)]!;
      if (round < 0 || !callers.length) return;
      if (!mine.has(round))
        mine.set(
          round,
          callers.map((c) => [...c.who.at]),
        );
      // One finds him after ten seconds, the other one never does.
      if (f === m.a && used > 10) {
        f.ctx.player.teleport([...callers[0]!.who.at]);
        f.press('KeyE');
      }
    });
    expect(places[0]!.size).toBe(3);
    expect(places[1]).toEqual(places[0]);
    expect(m.a.points).toBeGreaterThan(200);
    expect(seconds).toBeLessThan(500);
    expect(table[2]).toBe('2. Friend: 0 points');
  });

  test.each(['gate5-f', 'garden-loop', 'gate3-cafe'])(
    'ghostrace %s: the same jogger, and rings count on the way',
    async (mode) => {
      const m = friends('ghostrace', mode);
      await m.open();
      type Race = { way: Vec3[]; own: boolean; rival: unknown; gates: [] };
      expect(inside<Race>(m.a).own).toBe(false);
      expect(inside<Race>(m.b).rival).toEqual(inside<Race>(m.a).rival);
      const { way, gates } = inside<Race>(m.a);
      const long = wayLength(way);
      const run = m.all.map(() => 0);
      const { seconds, table } = await m.end((f) => {
        read(f);
        const i = m.all.indexOf(f);
        const { state } = hud(f).world!;
        if (!/^play/.test(state) || / time 0\.00/.test(state)) return;
        // One runs to the end, the other one gives up in the middle.
        run[i] = Math.min(run[i]! + 0.48, long * (i ? 0.7 : 1));
        f.ctx.player.teleport(pointAlong(way, run[i]).at);
      });
      expect(m.a.points).toBeGreaterThan(m.b.points);
      expect(m.b.points).toBeGreaterThanOrEqual(100);
      expect(m.b.points).toBeLessThan(gates.length * 100);
      expect(m.a.points).toBeGreaterThan(gates.length * 100);
      expect(seconds).toBeLessThan(330);
      expect(table[1]).toMatch(/^1\. You: \d+ points$/);
    },
  );

  test('afterdark: the same boxes, and time is worth points', async () => {
    const m = friends('afterdark', 'night');
    await m.open();
    type Night = { boxes: { at: Vec3 }[] };
    const [a, b] = m.all.map((f) => inside<Night>(f).boxes.map((x) => x.at));
    expect(a!.length).toBeGreaterThan(2);
    expect(b).toEqual(a);
    const table = await ends(
      m,
      { time: 200, mistakes: 0 },
      { time: 400, mistakes: 2 },
    );
    expect(table).toEqual([
      'Everybody:',
      '1. You: 400 points',
      '2. Friend: 190 points',
    ]);
  });
});

describe('in the bike yard and at the cafe', () => {
  test('parkingpuzzle: the same yard, and every free bike counts', async () => {
    const m = friends('parkingpuzzle', 'first');
    await m.open();
    type Yard = {
      phase: string;
      solved: Map<number, number>;
      game: { puzzle: unknown; at: number[]; hint(): Hint | undefined };
      push(k: number, by: number): boolean;
    };
    type Hint = { vehicle: number; to: number };
    expect(inside<Yard>(m.b).game.puzzle).toEqual(
      inside<Yard>(m.a).game.puzzle,
    );
    const { seconds, table } = await m.end((f) => {
      const g = inside<Yard>(f);
      if (g.solved.size >= (f === m.a ? 3 : 1)) return;
      if (g.phase === 'won') return f.press('Digit1');
      if (g.phase !== 'play') return;
      const h = g.game.hint()!;
      g.push(h.vehicle, Math.sign(h.to - g.game.at[h.vehicle]!));
    });
    expect(seconds).toBeLessThan(310);
    expect(table).toEqual([
      'Everybody:',
      '1. You: 3 yards',
      '2. Friend: 1 yards',
    ]);
  });

  test.each(['friends', 'mystery'])(
    'bikerepair %s: the same bikes in the same order',
    async (mode) => {
      const m = friends('bikerepair', mode);
      await m.open();
      type Repair = { round: number; next(): { faults: unknown } };
      const jobs = m.all.map((f) =>
        [0, 1, 2].map((round) => {
          const g = inside<Repair>(f);
          if (f === m.b) f.ctx.random();
          g.round = round;
          return g.next().faults;
        }),
      );
      expect(jobs[1]).toEqual(jobs[0]);
      expect(await ends(m, { repaired: 3 }, { repaired: 1 })).toEqual([
        'Everybody:',
        '1. You: 3 bikes',
        '2. Friend: 1 bikes',
      ]);
    },
  );

  test('chairush: the same first guests, one day, and the money counts', async () => {
    const m = friends('chairush', 'friday');
    await m.open();
    type Rush = {
      phase: string;
      counter: {
        customers: {
          guest: { id: string };
          order: unknown;
          place: number;
          state: string;
          given: boolean[];
          due: number;
          back: number;
        }[];
        shelf: unknown[];
        paying?: { due: number; back: number };
      };
      use(id: string): void;
    };
    const guests = m.all.map(() => new Map<string, unknown>());
    const { seconds, table } = await m.end((f) => {
      const g = inside<Rush>(f);
      if (g.phase === 'morning') return f.press('Digit1');
      const { counter } = g;
      const mine = guests[m.all.indexOf(f)]!;
      for (const c of counter.customers)
        if (!mine.has(c.guest.id)) mine.set(c.guest.id, [...(c.order as [])]);
      if (f === m.b) return;
      // One has everything ready; the other one never serves.
      const { paying } = counter;
      if (paying) {
        const due = paying.due - paying.back;
        return g.use(`cash${[100, 50, 20, 10].find((v) => v <= due)!}`);
      }
      const c = counter.customers.find((x) => x.state === 'waiting');
      if (!c) return;
      (c.order as unknown[]).forEach((food, i) => (counter.shelf[i] = food));
      g.use(`place${c.place}`);
    });
    const first = guests.map((g) => [...g][0]);
    expect(first[1]).toEqual(first[0]);
    expect(seconds).toBeLessThan(300);
    expect(m.a.points).toBeGreaterThan(200);
    expect(table[2]).toBe('2. Friend: 0 rupees');
  });
});

describe('stories', () => {
  test.each(['chai', 'bus', 'plant'])(
    'fypdemo %s: the judges ask both the same',
    async (mode) => {
      const m = friends('fypdemo', mode);
      await m.open();
      const [a, b] = m.all.map((f) => inside<{ asked: { text: string } }>(f));
      expect(a!.asked.text).not.toBe('');
      expect(b!.asked).toEqual(a!.asked);
      expect(
        await ends(m, { answer: 2, sparks: 0 }, { answer: 1, sparks: 4 }),
      ).toEqual(['Everybody:', '1. You: 3 points', '2. Friend: 1 points']);
    },
  );

  test('examweek: a new week for all, and your own one is still there', async () => {
    const page = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => page.get(k) ?? null,
      setItem: (k: string, v: string) => void page.set(k, v),
      removeItem: (k: string) => void page.delete(k),
    });
    try {
      writeKept('examweek', 'my own week');
      const m = friends('examweek', 'new');
      await m.open();
      // The game writes its week down on the way.
      writeKept('examweek', 'the week of the friends');
      expect(await ends(m, { marks: 24 }, { marks: 11 })).toEqual([
        'Everybody:',
        '1. You: 24 marks',
        '2. Friend: 11 marks',
      ]);
      expect(readKept('examweek', z.string(), '')).toBe('my own week');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  test.each(['today', 'old'])(
    'rumours %s: the same rumour, and stars count most',
    async (mode) => {
      const m = friends('rumours', mode);
      await m.open();
      m.b.ctx.random();
      expect(hud(m.b).story?.kicker).toBe(hud(m.a).story?.kicker);
      expect(
        await ends(m, { stars: 5, caught: 2 }, { stars: 2, caught: 3 }),
      ).toEqual(['Everybody:', '1. You: 52 points', '2. Friend: 23 points']);
    },
  );

  test.each([
    ['radio', 'show', { listeners: 90 }, { listeners: 40 }, '90 listeners'],
    [
      'farewell',
      'walk',
      { hits: 6, eggs: 2, prizes: 3 },
      { hits: 9, eggs: 1 },
      '23 points',
    ],
  ])('%s: the table tells what counts', async (game, mode, a, b, first) => {
    const m = friends(game, mode);
    await m.open();
    const table = await ends(m, a as never, b as never);
    expect(table[1]).toBe(`1. You: ${first}`);
  });

  test.each(['planes', 'poems', 'puddles'])(
    'societyweek %s: both play it to the table',
    async (mode) => {
      const m = friends('societyweek', mode);
      await m.open();
      expect(hud(m.b).help).toBe(hud(m.a).help);
      expect(await ends(m, {}, {})).toHaveLength(3);
    },
  );
  test.each([
    ['planes', { metres: 8.2 }, { metres: 8.7 }, '87', '82'],
    ['poems', { wahs: 3 }, { wahs: 5 }, '5', '3'],
    // The fourth place is not better than the first.
    [
      'puddles',
      { place: 4, seconds: 90 },
      { place: 1, seconds: 60 },
      '600',
      '570',
    ],
  ])(
    'societyweek %s: the better one wins',
    async (mode, a, b, first, second) => {
      const m = friends('societyweek', mode);
      await m.open();
      expect(await ends(m, a, b)).toEqual([
        'Everybody:',
        `1. Friend: ${first} points`,
        `2. You: ${second} points`,
      ]);
    },
  );
});
