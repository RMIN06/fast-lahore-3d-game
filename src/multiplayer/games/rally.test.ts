import { Group, PerspectiveCamera } from 'three';
import { beforeAll, describe, expect, test, vi } from 'vitest';
import campusJson from '../../../data/campus.json';
import { BADMINTON, TABLE_TENNIS } from '../../minigames/rally';
import type { MiniGameContext, Vec3 } from '../../minigames/types';
import { venueOf } from '../../minigames/venue';
import { InputState } from '../../systems/input-map';
import { rng } from '../../systems/npc';
import { DEFAULT_AVATAR } from '../../systems/save';
import { loadCampus } from '../../world/campus-loader';
import { interiorLayouts } from '../../world/interiors';
import type { SharedContext } from '../contract';
import type { Match, Member } from '../protocol';
import { hiddenFriends } from '../scene/hidden';
import { makeTeams, withoutPlayer } from '../server/teams';
import { SharedRally, rallyEvent, startRally } from './rally';
import { merge, playerAt, rallyOf, resultOf, turnsTo } from './rally-rules';

// Whole matches between computers that are only simulated: every friend has a
// session of his own, a line with a delay, and his own frame rate.

const { campus } = loadCampus(campusJson, { mode: 'site-plan' });
const venues = {
  badminton: venueOf(campus, [], { area: 'badminton' })!,
  tabletennis: venueOf(campus, interiorLayouts(campus), {
    space: 'C-B1-TABLETENNIS',
  })!,
};
type Sport = keyof typeof venues;

interface Friend {
  id: string;
  game: SharedRally;
  input: InputState;
  frame: number;
  next: number;
  last: number;
  /** Does not touch the mouse. */
  idle: boolean;
  /** Page in the background, or no line. */
  asleep: boolean;
  cut: boolean;
  gone: boolean;
  /** Score seen after every point. */
  scores: Map<number, string>;
  /** Longest time the ball stood in the air (s), and his click for a ball. */
  stood: number;
  stands: number;
  click: number;
  ball: string;
}

function room(friends: number, sport: Sport, lag: () => number = () => 0.15) {
  const ids = Array.from({ length: friends }, (_, i) => `p${i + 1}`);
  let match: Match = {
    id: 1,
    game: sport,
    mode: 'quick',
    sides: 'two',
    seed: 40 + friends,
    teams: makeTeams(ids, 'two', 40 + friends),
    host: 'p1',
  };
  let now = 0;
  const post: { at: number; to: Friend; from: string; text: string }[] = [];
  const list: Friend[] = [];
  const listeners = new Map<string, (from: string, e: unknown) => void>();
  const random = rng(friends);
  const places: Vec3[] = [];
  ids.forEach((id, i) => {
    const input = new InputState();
    input.setContext('minigame');
    const ctx = {
      scene: new Group(),
      camera: new PerspectiveCamera(),
      input,
      player: { teleport: (at: Vec3) => places.push(at), setYaw: () => {} },
      venue: venues[sport],
      random,
      listen: () => {},
      get match() {
        return match;
      },
      you: id,
      isHost: () => match.host === id,
      present: () =>
        new Set(
          list
            .filter((f) => f.id === id || !(f.gone || f.cut))
            .map((f) => f.id),
        ),
      nameOf: (m: Member) =>
        !('id' in m) ? 'Computer player' : m.id === id ? 'You' : m.id,
      lookOf: (m: Member) => ('id' in m ? DEFAULT_AVATAR : undefined),
      send: (e: unknown) => {
        const me = list.find((f) => f.id === id);
        if (me?.cut) return false;
        expect(rallyEvent.safeParse(e).error).toBeUndefined();
        for (const to of list) {
          if (to === me || to.cut || to.gone) continue;
          // One line for each friend: slow words hold up those behind them.
          const before = post.filter((p) => p.to === to).at(-1)?.at ?? 0;
          const at = Math.max(before, now + lag());
          post.push({ at, to, from: id, text: JSON.stringify(e) });
        }
        return true;
      },
      onEvent: (fn: (from: string, e: unknown) => void) => {
        listeners.set(id, fn);
      },
    } as unknown as MiniGameContext as SharedContext;
    list.push({
      id,
      input,
      game: startRally(sport)(ctx) as SharedRally,
      frame: [1 / 60, 1 / 30, 1 / 45, 1 / 24][i % 4]!,
      next: 0,
      last: 0,
      idle: false,
      asleep: false,
      cut: false,
      gone: false,
      scores: new Map(),
      stood: 0,
      stands: 0,
      click: 0,
      ball: '',
    });
  });

  /** Clicks as a person does: a little beside the right moment. */
  function play(f: Friend) {
    const { game, input } = f;
    input.up('Mouse0');
    if (f.idle) return;
    const ball = `${game.at}:${game.stroke}`;
    if (ball !== f.ball) {
      f.ball = ball;
      f.click = (random() + random() - 1) * 1.15 * game.sport.window;
    }
    const ready =
      game.phase === 'serve-you'
        ? game['t'] > 0.8
        : game.phase === 'to-you' &&
          game['t'] > (game['meet']?.time ?? Infinity) + f.click - f.frame / 2;
    if (ready) input.down('Mouse0');
  }

  return {
    list,
    places,
    now: () => now,
    patch: (change: Partial<Match>) => (match = { ...match, ...change }),
    match: () => match,
    leave(id: string) {
      list.find((f) => f.id === id)!.gone = true;
      const teams = withoutPlayer(match.teams, id, 'two');
      const host =
        match.host === id ? list.find((f) => !f.gone)!.id : match.host;
      match = { ...match, teams, host };
    },
    tell: (from: string, to: Friend, e: unknown) =>
      listeners.get(to.id)!(from, e),
    run(seconds: number, until?: () => boolean) {
      const end = now + seconds;
      while (now < end) {
        now += 1 / 240;
        for (let i = 0; i < post.length;) {
          const { at, to, from, text } = post[i]!;
          if (at > now) i += 1;
          else {
            post.splice(i, 1);
            if (!to.cut && !to.gone)
              listeners.get(to.id)!(from, JSON.parse(text));
          }
        }
        for (const f of list) {
          if (f.asleep || f.gone || now < f.next) continue;
          const dt = Math.min(0.25, now - f.last);
          f.last = now;
          f.next = now + f.frame;
          play(f);
          f.game.update(dt);
          f.stands = f.game['rate'] < 0.1 ? f.stands + dt : 0;
          f.stood = Math.max(f.stood, f.stands);
          if (f.game.phase === 'point')
            f.scores.set(f.game.at, f.game.hud().score);
        }
        if (until?.() || list.every((f) => f.gone || f.game.result())) return;
      }
    },
  };
}
type Room = ReturnType<typeof room>;

function same(r: Room, sport: Sport) {
  const here = r.list.filter((f) => !f.gone);
  const { log } = here[0]!.game;
  const rules =
    sport === 'badminton'
      ? { ...BADMINTON, target: 7 }
      : { ...TABLE_TENNIS, target: 5 };
  expect(rallyOf(log, rules).over).toBe(true);
  const scores = new Map<number, string>();
  for (const f of here) {
    expect(f.game.log).toBe(log);
    expect(f.game.result()?.summary).toBe(resultOf(rallyOf(log, rules), rules));
    for (const [p, s] of f.scores) {
      expect(s).toBe(scores.get(p) ?? s);
      scores.set(p, s);
    }
    f.game.dispose();
  }
  return log;
}

beforeAll(() => {
  vi.stubGlobal('window', {});
});

describe('the order', () => {
  test('1 to 8 players: everybody plays the same number of points, within one', () => {
    for (let n = 1; n <= 8; n += 1) {
      const ids = Array.from({ length: n }, (_, i) => `p${i + 1}`);
      const teams = makeTeams(ids, 'two', n);
      for (const team of [0, 1] as const) {
        const count = new Map(teams[team].map((m) => [m, 0]));
        for (let p = 0; p < 37; p += 1) {
          const m = playerAt(teams, team, p);
          count.set(m, count.get(m)! + 1);
          expect(turnsTo(teams[team].indexOf(m), teams[team].length, p)).toBe(
            0,
          );
        }
        const all = [...count.values()];
        expect(Math.max(...all) - Math.min(...all)).toBeLessThanOrEqual(1);
      }
    }
    expect(turnsTo(0, 4, 3)).toBe(1);
    expect(turnsTo(2, 4, 3)).toBe(3);
  });

  test('the word of the chief counts, and nothing comes after the end', () => {
    const rules = { ...TABLE_TENNIS, target: 5 };
    expect(merge('011', '00', rules)).toBe('001');
    expect(merge('0', '000001', rules)).toBe('00000');
  });
});

describe('a match together', () => {
  for (const sport of ['badminton', 'tabletennis'] as const) {
    for (const n of [1, 2, 3, 8])
      test(`${sport}, ${n} friends, 150 ms: the same points everywhere`, () => {
        const r = room(n, sport);
        let strokes = 0;
        r.run(900, () => {
          for (const f of r.list) strokes = Math.max(strokes, f.game.stroke);
          return false;
        });
        const log = same(r, sport);
        // Everybody has seen every point, and no ball hung in the air.
        for (const f of r.list) {
          expect(f.scores.size).toBe(log.length);
          expect(f.stood).toBeLessThan(0.25);
        }
        expect(strokes).toBeGreaterThan(3);
      }, 60_000);

    test(`${sport}, an uneven line`, () => {
      const random = rng(5);
      const r = room(4, sport, () => 0.05 + random() ** 3 * 0.5);
      r.run(900);
      same(r, sport);
    }, 60_000);
  }

  test('both see the same ball, each from his own end', () => {
    const r = room(2, 'badminton', () => 0);
    const [one, two] = r.list.map((f) => f.game) as [SharedRally, SharedRally];
    expect(one.team).not.toBe(two.team);
    let balls = 0;
    r.run(40, () => {
      const [a, b] = [one['meet'], two['meet']];
      if (a && b && one.at === two.at && one.stroke === two.stroke) {
        balls += 1;
        expect(b.a).toBeCloseTo(-a.a, 4);
        expect(b.b).toBeCloseTo(-a.b, 4);
        expect(b.motion.contact).toBeGreaterThan(0);
      }
      return false;
    });
    expect(balls).toBeGreaterThan(100);
  });
});

test('everybody waits at a place of his own', () => {
  for (const sport of ['badminton', 'tabletennis'] as const) {
    const { places, list } = room(8, sport);
    expect(places).toHaveLength(8);
    places.forEach(([x, , z], i) =>
      places
        .slice(i + 1)
        .forEach((q) =>
          expect(Math.hypot(q[0] - x, q[2] - z)).toBeGreaterThan(0.7),
        ),
    );
    list.forEach((f) => f.game.dispose());
  }
});

describe('nobody waits for ever', () => {
  test('a friend who does nothing: the computer serves for him', () => {
    const r = room(2, 'tabletennis');
    r.list[1]!.idle = true;
    r.run(900);
    same(r, 'tabletennis');
  }, 60_000);

  test('the host leaves in the middle of a rally', () => {
    for (const n of [2, 5]) {
      const r = room(n, 'badminton');
      r.run(60, () => r.list[0]!.game.stroke === 2);
      r.leave('p1');
      r.run(900);
      same(r, 'badminton');
    }
  }, 60_000);

  test('a page that sleeps, and comes back', () => {
    for (const who of [0, 1]) {
      const r = room(2, 'badminton');
      r.run(60, () => r.list[0]!.game.at === 1);
      r.list[who]!.asleep = true;
      r.run(45);
      expect(r.list[1 - who]!.game.at).toBeGreaterThan(2);
      r.list[who]!.asleep = false;
      r.run(900);
      same(r, 'badminton');
    }
  }, 60_000);

  test('a lost line', () => {
    for (const who of [0, 1]) {
      const r = room(3, 'tabletennis');
      r.run(60, () => r.list[0]!.game.at === 1);
      r.list[who]!.cut = true;
      r.run(20);
      r.list[who]!.cut = false;
      r.run(900);
      same(r, 'tabletennis');
    }
  }, 60_000);
});

test('words out of turn, twice, late or without sense change nothing', () => {
  const r = room(4, 'badminton');
  r.run(20, () => r.list.every((f) => f.game.stroke === 1));
  const { teams } = r.match();
  const server = playerAt(teams, 0, 0),
    receiver = playerAt(teams, 1, 0);
  if (!('id' in server && 'id' in receiver)) throw new Error('no friends');
  const rest = r.list.filter((f) => f.id !== server.id && f.id !== receiver.id);
  const f = rest.at(-1)!;
  const foreign = rest.find((o) => o !== f)!.id;
  const miss = { k: 'miss', p: 0, n: 1, seen: 1 };
  if (foreign !== 'p1') r.tell(foreign, f, miss);
  if (server.id !== 'p1') r.tell(server.id, f, miss);
  r.tell('p9', f, miss);
  r.tell(receiver.id, f, { ...miss, p: 3 });
  r.tell(receiver.id, f, { ...miss, n: -1 });
  r.tell(receiver.id, f, { ...miss, more: 1 });
  r.tell(receiver.id, f, { k: 'here', log: '2' });
  r.tell(receiver.id, f, 'hello');
  expect(f.game.log).toBe('');
  r.tell(receiver.id, f, miss);
  expect(f.game.log).toBe('0');
  r.tell(receiver.id, f, miss);
  r.tell(receiver.id, f, { ...miss, n: 3 });
  expect(f.game.log).toBe('0');
  // The walking friends are back when the game is over.
  expect(hiddenFriends.size).toBeGreaterThan(0);
  r.list.forEach((o) => o.game.dispose());
  hiddenFriends.clear();
});
