import { readFileSync } from 'node:fs';
import { importNavMesh, init } from 'recast-navigation';
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  test,
  vi,
} from 'vitest';
import type { Session, Vec3 } from '../../minigames/types';
import { walkMap } from '../../state/npc-store';
import { usePlayerStore } from '../../state/player-store';
import { advanceWeather } from '../../state/weather-store';
import { roomContext } from '../../minigames/classroom/testing';
import { yawTo } from '../../minigames/kit';
import { pointAlong, wayLength } from '../../minigames/world/routes';
import { rng } from '../../systems/npc';
import { loadedCampus } from '../../world/campus';
import { createNpcSim } from '../../world/npc-world';
import type { StorySession } from '../../stories/kit/stage';
import { testContext } from '../../stories/kit/testing';
import { readKept, writeKept } from '../../systems/keep';
import { z } from 'zod';
import type { SharedContext } from '../contract';
import type { Match, Member } from '../protocol';
import { hiddenFriends } from '../scene/hidden';
import type { SharedEach } from './each';
import { startEach } from './each-games';

// Two friends in every game for one: the same start for both, and one table at the end.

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
    host: 'p1',
  };
  const heard = new Map<string, (from: string, event: unknown) => void>();
  const all = ids.map((you, i) => {
    const base = testContext('friends').ctx;
    Object.assign(base.world, { removeCollider: () => undefined });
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

  test('paperthrow: the same draught at every desk, and points that stay', async () => {
    const m = friends('paperthrow', 'round', 'C-1-CS1');
    await m.open();
    type Paper = { air: object; sit: (stop: number) => void; points: number };
    const airs = m.all.map((f) => {
      if (f === m.b) f.ctx.random();
      return [0, 1, 2, 3, 4].map((stop) => {
        inside<Paper>(f).sit(stop);
        return { ...inside<Paper>(f).air };
      });
    });
    expect(airs[1]).toEqual(airs[0]);
    m.all.forEach((f) => inside<Paper>(f).sit(0));
    // Whoever only looks out of the window: the time ends it, and points count.
    const { seconds, table } = await m.end((f) => {
      go(f);
      if (f === m.a) inside<Paper>(f).points = 30;
    });
    expect(seconds).toBeLessThan(260);
    expect(table[1]).toBe('1. You: 30 points');
  });

  test('presentation: the same talk, and it ends with the card', async () => {
    const m = friends('presentation', 'talk', 'C-1-CS1');
    await m.open();
    type Talk = {
      talkNow: unknown;
      mark: number;
      beat: { at: number };
      slide: number;
      phrase: number;
      stage: { view: { yaw: number } };
    };
    expect(inside<Talk>(m.b).talkNow).toEqual(inside<Talk>(m.a).talkNow);
    const beats = m.all.map(() => new Map<string, number>());
    const { table } = await m.end((f, t) => {
      go(f);
      const g = inside<Talk>(f);
      const [phase] = hud(f).classroom!.state.split('|');
      if (phase === 'talk')
        beats[m.all.indexOf(f)]!.set(`${g.slide}.${g.phrase}`, g.beat.at);
      if (phase === 'turn') f.press('KeyE');
      if (phase === 'hang' || phase === 'question') f.press('Digit1');
      // One speaks in time, the other one says nothing.
      if (f === m.a && phase === 'talk' && Math.abs(g.mark - g.beat.at) < 0.06)
        f.press('Space');
      g.stage.view.yaw = [-0.45, 0, 0.45, 0][Math.floor(t / 1.5) % 4]!;
    });
    expect(beats[0]!.size).toBeGreaterThan(5);
    expect(beats[1]).toEqual(beats[0]);
    expect(m.a.points).toBeGreaterThan(m.b.points);
    expect(table[1]).toMatch(/^1\. You: \d+ points$/);
  });

  test('surprise quiz: one subject for all, and the tips are the same', async () => {
    const m = friends('quiz', 'surprise', 'C-1-CS1');
    await m.open();
    type Quiz = {
      questions: unknown[];
      question: { answer: number };
      mates: { tip: unknown }[];
      index: number;
    };
    expect(inside<Quiz>(m.b).questions).toEqual(inside<Quiz>(m.a).questions);
    const tips = m.all.map(() => new Map<number, unknown>());
    const { seconds, table } = await m.end((f, t) => {
      go(f);
      const g = inside<Quiz>(f);
      const [phase] = hud(f).classroom!.state.split('|');
      if (phase !== 'ask') return;
      tips[m.all.indexOf(f)]!.set(
        g.index,
        g.mates.map((x) => x.tip),
      );
      const { answer } = g.question;
      if (Math.round(t * 10) % 20 === 0)
        f.press(`Digit${1 + (f === m.a ? answer : (answer + 1) % 4)}`);
    });
    expect(tips[0]!.size).toBe(8);
    expect(tips[1]).toEqual(tips[0]);
    expect(seconds).toBeLessThan(300);
    expect(m.a.points).toBeGreaterThan(m.b.points);
    expect(table[2]).not.toMatch(/not finished/);
  });

  test.each(['arrows', 'memory'])(
    'attendance %s: all run to the same room',
    async (mode) => {
      walkMap.route = (x, y) => [x, y];
      try {
        const m = friends('attendance', mode, 'C-1-CS1');
        await m.open();
        type Run = { room: { spaceId: string; center: number[]; y: number } };
        const rooms = m.all.map((f) => inside<Run>(f).room);
        expect(rooms[1]!.spaceId).toBe(rooms[0]!.spaceId);
        const { table } = await m.end((f, t) => {
          go(f);
          const [x, z] = rooms[0]!.center as [number, number];
          if (f === m.a && t > 12)
            f.ctx.player.teleport([x, rooms[0]!.y, z] as Vec3);
        });
        expect(m.a.points).toBeGreaterThan(100);
        expect(m.b.points).toBe(0);
        expect(table[1]).toMatch(/^1\. You: \d+ points$/);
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
    vi.stubGlobal('window', new EventTarget());
  });
  afterAll(() => {
    walkMap.query = undefined;
    vi.unstubAllGlobals();
  });
  /** Closes the page that explains the game. */
  const read = (f: Friend) => {
    if (hud(f).world?.brief) f.press('KeyE');
  };

  test.each(['gate-library', 'library-f', 'gate3-c'])(
    'raindash %s: the same way and the same rain',
    async (mode) => {
      const m = friends('raindash', mode);
      await m.open();
      type Rain = { from: Vec3; to: Vec3 };
      const ways = m.all.map(({ game }) => {
        const { from, to } = game as unknown as Rain;
        return { from, to };
      });
      expect(ways[1]).toEqual(ways[0]);
      const { seconds, table } = await m.end((f, t) => {
        read(f);
        if (f === m.a && t > 20) f.ctx.player.teleport([...ways[0]!.to]);
      });
      // The other one stood in the rain until all pages were wet.
      expect(seconds).toBeLessThan(120);
      expect(m.a.points).toBeGreaterThanOrEqual(100);
      expect(m.b.points).toBe(0);
      expect(table[1]).toMatch(/^1\. You: \d+ points$/);
    },
  );

  test('photohunt: the same five pictures, wherever a friend stands', async () => {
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

  test('afterdark: the same puzzle in every box', async () => {
    const m = friends('afterdark', 'night');
    await m.open();
    type Night = {
      boxes: { at: Vec3 }[];
      done: number;
      dark: boolean;
      goodbye: number;
      puzzle?: object;
      restore: () => void;
    };
    const seen = m.all.map(() => [] as string[]);
    const { table } = await m.end((f, t) => {
      read(f);
      const g = inside<Night>(f);
      const i = m.all.indexOf(f);
      if (!g.dark || g.goodbye) return;
      // One loses luck all the time, and stops before the last box.
      if (i) f.ctx.random();
      const next = g.boxes[g.done]!;
      if (i && g.done === 3) return;
      f.ctx.player.teleport([...next.at]);
      if (!g.puzzle) return f.press('KeyE');
      seen[i]!.push(JSON.stringify(g.puzzle));
      if (t > 30) g.restore();
    });
    const first = (all: string[]) => [...new Set(all)].slice(0, 1);
    expect(first(seen[1]!)).toEqual(first(seen[0]!));
    expect(m.a.points).toBeGreaterThan(400);
    expect(m.b.points).toBe(300);
    expect(table[1]).toMatch(/^1\. You: \d+ points$/);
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
      type Repair = {
        phase: string;
        round: number;
        job: { faults: unknown };
        bike: { hint(): { part: string } };
        press(part: string): void;
      };
      const jobs = m.all.map(() => new Map<number, unknown>());
      const { table } = await m.end((f, t) => {
        const g = inside<Repair>(f);
        jobs[m.all.indexOf(f)]!.set(g.round, g.job.faults);
        if (f === m.b) f.ctx.random();
        const enough = g.round === (f === m.a ? 2 : 1);
        if (g.phase === 'story') f.press('Digit1');
        // One goes home after three bikes; the other one stops at the second.
        else if (g.phase === 'end') f.press(enough ? 'Digit2' : 'Digit1');
        else if (g.phase === 'work' && !(f === m.b && enough))
          if (Math.round(t * 10) % 17 === 0) g.press(g.bike.hint().part);
      });
      expect(jobs[1]!.get(1)).toEqual(jobs[0]!.get(1));
      expect(table).toEqual([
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
  const stage = (f: Friend) => inside<StorySession>(f).stage;
  /** Goes where the story wants him and answers; notes every question. */
  function player(answer: (options: string[]) => number) {
    const asked: { text: string; options: string[] }[] = [];
    let line = -1,
      reply = 0;
    const play = (f: Friend) => {
      const s = stage(f);
      const { talk, prompts } = s.hud();
      if (talk) {
        if (talk.id !== line) {
          line = talk.id;
          asked.push({ text: talk.text, options: [...talk.options].sort() });
          reply = talk.options.length ? answer(talk.options) : 0;
        }
        return f.press(`Digit${reply + 1}`);
      }
      f.press(prompts.some(([k]) => k === '1') ? 'Digit1' : 'KeyE');
      const to =
        s.aim ?? s.cast.actors.find((a) => a.calls && !a.hidden)?.position;
      if (!to || prompts.length) return;
      const [x, y, z] = s.feet;
      const d = Math.hypot(to[0] - x, to[2] - z);
      const k = Math.min(1, 0.5 / Math.max(d, 0.01));
      if (d > 0.6 || Math.abs(to[1] - y) > 0.5)
        f.ctx.player.teleport([
          x + (to[0] - x) * k,
          d < 3 ? to[1] : y + (to[1] - y) * k,
          z + (to[2] - z) * k,
        ]);
      f.ctx.player.setYaw(yawTo([x, y, z], to));
    };
    return { play, asked };
  }
  /** Both to the end: one takes the first answer, the other one the last. */
  async function through(game: string, mode: string) {
    const m = friends(game, mode);
    await m.open();
    const first = player(() => 0),
      last = player((o) => o.length - 1);
    const counts = new Set<number>();
    const { seconds, table } = await m.end((f) => {
      (f === m.a ? first : last).play(f);
      if (f === m.a) counts.add(f.points);
    });
    // The points are told on the way, not only at the end.
    expect(counts.size).toBeGreaterThan(2);
    return { m, seconds, table, asked: [first.asked, last.asked] };
  }
  /** Questions of the exam and the judges: the same ones for both. */
  const same = (
    asked: { text: string; options: string[] }[][],
    known: (text: string) => boolean,
  ) => {
    const [a, b] = asked.map((x) => x.filter((q) => known(q.text)));
    expect(a!.length).toBeGreaterThan(0);
    expect(b).toEqual(a);
  };

  test.each(['chai', 'bus', 'plant'])(
    'fypdemo %s: the judges ask both the same',
    async (mode) => {
      const m = friends('fypdemo', mode);
      await m.open();
      const data = (await import('../../stories/fypdemo/data')).fypData();
      const { questions } = data.projects.find((p) => p.id === mode)!;
      const first = player(() => 0),
        other = player((o) => Math.min(1, o.length - 1));
      const { seconds } = await m.end((f) =>
        (f === m.a ? first : other).play(f),
      );
      same([first.asked, other.asked], (text) =>
        questions.some((q) => q.text === text),
      );
      expect(seconds).toBeLessThan(480);
      expect(m.a.points + m.b.points).toBeGreaterThan(0);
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
      const { asked, seconds, table } = await through('examweek', 'new');
      const data = (await import('../../stories/examweek/data')).examData();
      const papers = data.subjects.flatMap((x) => x.questions);
      same(asked, (text) => papers.some((q) => q.text === text));
      expect(seconds).toBeLessThan(1200);
      expect(table[1]).toMatch(/^1\. \w+: \d+ marks$/);
      expect(readKept('examweek', z.string(), '')).toBe('my own week');
      // Also when somebody goes away in the middle.
      const m = friends('examweek', 'go');
      await m.open();
      expect(stage(m.a).count()).toBe(0);
      writeKept('examweek', 'the week of the friends');
      m.all.forEach((f) => f.session.dispose());
      expect(readKept('examweek', z.string(), '')).toBe('my own week');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  test.each(['today', 'old'])(
    'rumours %s: the same rumour, and the source counts most',
    async (mode) => {
      const m = friends('rumours', mode);
      await m.open();
      const told = m.all.map(() => [] as string[]);
      const plays = m.all.map(() => player(() => 0));
      const { table } = await m.end((f) => {
        const i = m.all.indexOf(f);
        plays[i]!.play(f);
        if (stage(f).kicker) told[i]![0] = stage(f).kicker;
      });
      expect(told[1]).toEqual(told[0]);
      expect(plays[1]!.asked.length).toBe(plays[0]!.asked.length);
      expect(m.a.points).toBeGreaterThanOrEqual(8);
      expect(table[1]).toMatch(/points$/);
    },
  );

  test('radio: the same letters, cards and trouble', async () => {
    const { m, asked, seconds } = await through('radio', 'show');
    const { radioData } = await import('../../stories/radio/data');
    const { requests, cards, trouble } = radioData();
    same(asked, (text) =>
      [...requests, ...cards, ...trouble].some((x) => x.text === text),
    );
    expect(m.a.points).toBeGreaterThan(0);
    expect(seconds).toBeLessThan(360);
  });

  test('farewell: everybody reaches the five places', async () => {
    const { seconds, table } = await through('farewell', 'walk');
    expect(seconds).toBeLessThan(720);
    expect(table).toEqual([
      'Everybody:',
      '1. You: 5 places',
      '1. Friend: 5 places',
    ]);
  });

  test.each(['planes', 'poems', 'puddles'])(
    'societyweek %s: members, signs and guests count on the way',
    async (mode) => {
      const { m, seconds } = await through('societyweek', mode);
      expect(m.a.points).toBeGreaterThan(5);
      expect(m.b.points).toBeGreaterThan(5);
      expect(seconds).toBeLessThan(660);
    },
  );
});
