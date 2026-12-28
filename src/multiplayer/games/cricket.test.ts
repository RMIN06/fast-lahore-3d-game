import { beforeAll, describe, expect, test, vi } from 'vitest';
import campusJson from '../../../data/campus.json';
import { LEVELS, reachOf } from '../../minigames/cricket/ai';
import { lightRow } from '../../minigames/cricket/night';
import { FIELDING } from '../../minigames/cricket/play';
import { CHOICES, STYLES } from '../../minigames/sports/commentary';
import { savedVoice } from '../../minigames/sports/commentary-setup';
import { stylesOf } from '../../world/commentary-voice';
import { DEG, wrap } from '../../minigames/cricket/batting';
import { batPlane } from '../../minigames/cricket/bowling';
import { scoreOf } from '../../minigames/cricket/match';
import { Robot } from '../../minigames/sports/robot';
import { venueOf } from '../../minigames/venue';
import { rng } from '../../systems/npc';
import { DEFAULT_AVATAR } from '../../systems/save';
import { loadCampus } from '../../world/campus-loader';
import type { SharedContext } from '../contract';
import type { Match, Member } from '../protocol';
import { SharedCricket, cricketEvent } from './cricket';
import { OVERS, WICKETS, isOver, rolesOf, scoreAfter } from './cricket-rules';
import { setup } from './setup/cricket';
import { withoutPlayer } from '../server/teams';

// Whole matches between computers that are only simulated: every friend has a
// session of his own, hands of his own (Robot), a line with a delay, and his
// own frame rate.

const { campus } = loadCampus(campusJson, { mode: 'site-plan' });
const venue = venueOf(campus, [], { area: 'cricket-ground' })!;

interface Friend {
  id: string;
  game: SharedCricket;
  robot: Robot;
  /** Page in the background, no line, or gone for good. */
  asleep: boolean;
  cut: boolean;
  gone: boolean;
  /** Does nothing with his hands. */
  idle: boolean;
  /** Score on the screen after every ball. */
  scores: Map<number, string>;
}
interface Options {
  /** Delay of the line, from and to (s). */
  lag?: readonly [number, number];
  seed?: number;
  /** What was chosen on the start screen. */
  rows?: Record<string, number>;
  names?: readonly [string, string];
}

/** What a person does who has read the help. */
function hands(f: Friend) {
  const { game: g, robot: r } = f;
  if (f.idle) return;
  if (g.asking.step === 'ask')
    r.once('review', g.at, () => r.press(r.now + 0.5, 'KeyE'));
  if (!g.batting) {
    if (g.phase !== 'ready' || g['wait'] > 0) return;
    // Again when he had to stop.
    r.once('bowl', `${g.at}`, () => {
      r.press(r.now, `Digit${1 + (g.at % 8)}`);
      r.look(...g.viewFor(batPlane(g.ground) - 5, -0.05));
      r.charge(r.now + 0.7, 1.9);
    });
    return;
  }
  if (!g['yours']) return;
  if (g.phase === 'ready' || g.phase === 'runup')
    r.once('aim', g.at, () => {
      let aim = 0,
        best = -1;
      for (let d = -80; d <= 80; d += 5) {
        const a = d * DEG;
        const near = Math.min(
          ...g.play.men.map((m) =>
            Math.abs(wrap(Math.atan2(-m.z, g.ground.crease - m.x) - a)),
          ),
        );
        const v = Math.min(near, 0.25) + (reachOf(g.ground, a) > 38 ? 0.1 : 0);
        if (v > best) {
          best = v;
          aim = a;
        }
      }
      r.look(g.yawFor(aim));
    });
  if (g.phase !== 'play') return;
  r.once('hit', g.at, () => r.press(r.now + g.play.moment - g.clock));
  if (g.play.phase === 'live' && !g.play.running && g.play.spare() > 0.35)
    r.once('run', `${g.at}:${g.play.legs}`, () => r.press(r.now, 'KeyW'));
}

function room(
  friends: number,
  { lag = [0.06, 0.06], seed, rows, names }: Options = {},
) {
  const all: Member[] = Array.from({ length: friends }, (_, i) => ({
    id: `p${i + 1}`,
  }));
  if (friends % 2) all.push({ bot: 1 });
  let match: Match = {
    id: 1,
    game: 'cricket',
    mode: 'match',
    sides: 'two',
    seed: seed ?? 76 + friends,
    teams: [
      all.filter((_, i) => i % 2 === 0),
      all.filter((_, i) => i % 2 === 1),
    ],
    captains: [null, null],
    host: 'p1',
  };
  let now = 0;
  const post: { at: number; to: Friend; from: string; text: string }[] = [];
  const arrives = new Map<string, number>();
  const list: Friend[] = [];
  const listeners = new Map<string, (from: string, e: unknown) => void>();
  const random = rng(friends + match.seed);

  for (let i = 1; i <= friends; i += 1) {
    const id = `p${i}`;
    const robot = new Robot({
      seed: i + match.seed,
      timing: 0.04,
      aim: 0.03,
      fps: ([30, 24, [15, 60], 20] as const)[i % 4]!,
    });
    const ctx = {
      ...robot.context(venue, { seed: match.seed }),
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
      nameOf: (m: Member) => ('id' in m ? m.id : 'Computer player'),
      lookOf: (m: Member) => ('id' in m ? DEFAULT_AVATAR : undefined),
      send: (e: unknown) => {
        const me = list.find((f) => f.id === id);
        if (me?.cut) return false;
        const parsed = cricketEvent.safeParse(e);
        expect(parsed.error).toBeUndefined();
        const text = JSON.stringify(e);
        expect(text.length).toBeLessThan(4096);
        for (const to of list)
          if (to !== me && !to.cut && !to.gone) {
            // Late, but in order, as on the real line.
            const at = Math.max(
              arrives.get(to.id) ?? 0,
              now + lag[0] + random() * (lag[1] - lag[0]),
            );
            arrives.set(to.id, at);
            post.push({ at, to, from: id, text });
          }
        return true;
      },
      onEvent: (fn: (from: string, e: unknown) => void) => {
        listeners.set(id, fn);
      },
      ...(rows && { choice: (row: string) => rows[row] }),
      ...(names && { teamNames: names }),
    } satisfies SharedContext;
    list.push({
      id,
      robot,
      game: new SharedCricket(ctx),
      asleep: false,
      cut: false,
      gone: false,
      idle: false,
      scores: new Map(),
    });
  }

  return {
    list,
    now: () => now,
    patch: (change: Partial<Match>) => (match = { ...match, ...change }),
    match: () => match,
    tell: (from: string, to: Friend, e: unknown) =>
      listeners.get(to.id)!(from, e),
    run(seconds: number, each?: (f: Friend) => void) {
      const end = now + seconds;
      while (now < end) {
        now += 1 / 120;
        for (let i = 0; i < post.length; i += 1) {
          if (post[i]!.at > now) continue;
          const [{ to, from, text }] = post.splice(i--, 1) as [
            (typeof post)[0],
          ];
          if (!to.cut && !to.gone)
            listeners.get(to.id)!(from, JSON.parse(text));
        }
        for (const f of list) {
          if (f.asleep || f.gone || f.game.result()) {
            f.robot.now = now;
            continue;
          }
          while (f.robot.now < now) {
            hands(f);
            f.robot.frame(f.game);
          }
          const { phase, match, at } = f.game;
          const sign = f.game.turnSign();
          if (sign && f.game.log === '' && friends === 2 && !rows)
            expect(sign.next).toBe('the teams change sides in 12 balls');
          if (phase === 'result' || phase === 'end')
            f.scores.set(
              at,
              match!.innings.map((i) => `${i.side}${scoreOf(i)}`).join(),
            );
          each?.(f);
        }
        if (list.every((f) => f.gone || f.game.result())) return;
      }
    },
    dispose: () => list.forEach((f) => f.game.dispose()),
  };
}
type Room = ReturnType<typeof room>;

function same(r: Room) {
  const here = r.list.filter((f) => !f.gone);
  const { log, rules } = here[0]!.game;
  expect(isOver(log, rules)).toBe(true);
  for (const f of here) {
    const { game } = f;
    expect(game.log).toBe(log);
    // What stands on the last picture is the sum of the log.
    const m = scoreAfter(log, game['sides']);
    expect(game.match!.innings.map(scoreOf)).toEqual(m.innings.map(scoreOf));
    expect(game.result()!.score.runs).toBe(
      m.innings.find((i) => i.side === 'you')!.runs,
    );
  }
  return log;
}
/** Balls that somebody has seen end in another way than the log says. */
function watch(differ: Set<string>) {
  return ({ id, game }: Friend) => {
    const { log, at, saw: seen } = game;
    if (seen && log.length > at && seen !== log[at])
      differ.add(`${id} ${at}: ${seen}, not ${log[at]}`);
  };
}

beforeAll(() => {
  vi.stubGlobal('window', undefined);
});

describe('the start screen', () => {
  test('offers what the game itself has', () => {
    const row = (id: string) => setup.find((r) => r.id === id)!;
    expect(row('overs').options).toEqual(OVERS.map(String));
    expect(row('wickets').options).toEqual(WICKETS.map(String));
    expect(row('level').options).toEqual(
      Object.values(LEVELS).map((l) => l.name),
    );
    expect(row('light').options).toEqual(lightRow(false).map((l) => l.label));
    expect(row('voice').options).toHaveLength(Object.keys(CHOICES).length);
    expect(row('style').options).toEqual(
      stylesOf('cricket').map((s) => STYLES[s]),
    );
    for (const r of setup) expect(r.options[r.first]).toBeDefined();
  });

  test('five overs, five wickets, hard, and the names of the teams', () => {
    const rows = { overs: 1, wickets: 1, level: 2, voice: 1, style: 0 };
    const r = room(2, { rows, names: ['CS', 'EE'], seed: 4 });
    const [a, b] = r.list as [Friend, Friend];
    const strip = new Set<string>();
    r.run(900, ({ game: g, id }) => {
      expect(g.match!.rules).toEqual({ overs: 5, wickets: 5 });
      expect(g.level).toBe('hard');
      expect(g.play.skill).toBe(FIELDING.hard);
      if (id === 'p1' && g['told']) strip.add(g['told'].word);
    });
    const log = same(r);
    expect(log.length).toBeGreaterThan(12);
    expect([...strip].join()).toMatch(/CS bat first.*CS made \d+.*EE bat now/);
    // Both read the same words about it.
    const [x, y] = [a.game.result()!, b.game.result()!];
    expect(x.summary.split('. ')[0]).toBe(y.summary.split('. ')[0]);
    expect(x.summary).toMatch(/^(CS|EE) win|^A tie/);
    expect(x.score.won! + y.score.won!).toBeLessThanOrEqual(1);
    expect(a.game.talk.choice).toBe('en');
    r.dispose();
  }, 200_000);

  test('the voices change in the middle, without the answers of the game for one', () => {
    const rows: Record<string, number> = { voice: 0 };
    const r = room(2, { rows });
    r.run(1);
    expect(r.list[0]!.game.talk.choice).toBe('both');
    rows.voice = 3;
    r.run(0.2);
    expect(r.list[0]!.game.talk.choice).toBe('off');
    expect(savedVoice()).toBe('both');
    r.dispose();
  });
});

/** Metres that somebody has jumped from one picture to the next, by phase. */
function jumps(r: Room, seconds: number, act?: (f: Friend) => void) {
  const was = new Map<
    string,
    { t: number; phase: string; x: number; z: number }
  >();
  const far: string[] = [];
  r.run(seconds, (f) => {
    act?.(f);
    const { game: g, robot } = f;
    // A repeat, a review and the first ball of an innings are cuts.
    const cuts = ['replay', 'review', 'walk', 'toss', 'break'];
    const phase = cuts.includes(g.phase) || g.taking ? 'cut' : 'on';
    g.stage.athletes.forEach((who, n) => {
      const key = `${f.id} ${n}`;
      const old = was.get(key);
      const now = {
        t: robot.now,
        phase: who.root.visible ? phase : 'cut',
        x: who.at.x,
        z: who.at.z,
      };
      was.set(key, now);
      if (!old || old.phase === 'cut' || now.phase === 'cut') return;
      const d = Math.hypot(now.x - old.x, now.z - old.z);
      if (d > 0.12 + 13 * (now.t - old.t))
        far.push(`${key} ball ${g.at} ${g.phase}: ${d.toFixed(1)} m`);
    });
  });
  return far;
}

describe('smooth', () => {
  test('nobody jumps from one ball to the next', () => {
    const r = room(4, { seed: 3 });
    expect(jumps(r, 110)).toEqual([]);
    expect(r.list[0]!.game.at).toBeGreaterThan(4);
    r.dispose();
  }, 100_000);

  test('a friend who takes another place is seen walking there', () => {
    const r = room(4, { seed: 2 });
    r.run(0.5);
    const here = r.list[0]!.game;
    const field = here['fielding'];
    const i = here['roles'].bowl === 0 ? 1 : 0;
    const m = r.match().teams[field][i]!;
    const f = r.list.find((x) => 'id' in m && x.id === m.id)!;
    // Nobody bowls before he is there.
    for (const x of r.list) x.idle = true;
    const other = r.list.find((x) => x !== f)!;
    const man = () => {
      const { at } = other.game['figures'][field][i]!;
      return [at.x, at.z] as const;
    };
    r.run(3.5);
    const from = man();
    f.robot.walk(0, 1);
    const far = jumps(r, 1.6);
    f.robot.walk(0, 0);
    const to = man();
    expect(Math.hypot(to[0] - from[0], to[1] - from[1])).toBeGreaterThan(4);
    expect(far).toEqual([]);
    r.dispose();
  }, 100_000);
});

describe('cricket together', () => {
  let reviews = 0;
  for (const n of [1, 2, 3, 4, 5, 6, 7, 8])
    test(`${n} friends play a whole match and see the same balls`, () => {
      const r = room(n);
      const differ = new Set<string>(),
        shows = new Map<string, Set<number>>(
          r.list.map((f) => [f.id, new Set()]),
        );
      const watches = watch(differ);
      r.run(900, (f) => {
        watches(f);
        if (f.game.phase === 'review') shows.get(f.id)!.add(f.game.at);
      });
      const log = same(r);
      expect([...differ]).toEqual([]);
      // Whoever asked: all have seen the same pictures.
      const [first, ...others] = [...shows.values()].map((x) => [...x].join());
      for (const o of others) expect(o).toBe(first);
      reviews += first ? first.split(',').length : 0;
      // Everybody has had every ball on the screen.
      for (const f of r.list) expect(f.scores.size).toBe(log.length);
      console.info(
        `${n}: ${log}, ${r.list[0]!.game.result()!.summary}, ${Math.round(r.now())} s`,
      );
      r.dispose();
    }, 120_000);

  test('some of them have asked for a review', () => {
    expect(reviews).toBeGreaterThan(0);
  });

  test('many matches on a bad line with holes: one score at the end', () => {
    let balls = 0,
      other = 0;
    for (let seed = 1; seed <= 6; seed += 1) {
      const r = room(2 + (seed % 3), { seed, lag: [0.03, 0.4] });
      const differ = new Set<string>();
      const random = rng(seed);
      // One at a time has no line for a while.
      for (let k = 0; k < 6; k += 1) {
        r.run(4 + random() * 12, watch(differ));
        const f = r.list[Math.floor(random() * r.list.length)]!;
        f.cut = true;
        r.run(1 + random() * 6, watch(differ));
        f.cut = false;
      }
      r.run(900, watch(differ));
      balls += same(r).length * r.list.length;
      other += differ.size;
      r.dispose();
    }
    console.info(`${other} of ${balls} pictures of a ball had to be corrected`);
    expect(other).toBeLessThan(balls * 0.1);
  }, 400_000);

  test('the host leaves in the middle: the next one goes on', () => {
    const r = room(4);
    r.run(20);
    r.list[0]!.gone = true;
    r.patch({
      host: 'p2',
      teams: [[{ bot: 1 }, { id: 'p3' }], r.match().teams[1]],
    });
    const known = r.list[1]!.game.log.length;
    r.run(900);
    expect(same(r).length).toBeGreaterThan(known);
    r.dispose();
  }, 120_000);

  // The moment is one of the host's own screen, a few balls into the match.
  const bot = (g: SharedCricket, who: 'batter' | 'bowler') =>
    'bot' in rolesOf(g.room.match, g.log)[who];
  const MOMENTS: Record<string, (g: SharedCricket) => boolean> = {
    'before a ball': (g) => g.at > 1 && g.phase === 'ready',
    'in the run-up': (g) => g.at > 1 && g.phase === 'runup',
    'while the ball flies': (g) =>
      g.at > 1 && g.phase === 'play' && g.play.phase === 'flight',
    'while they run': (g) =>
      g.at > 1 && g.phase === 'play' && g.play.phase === 'live',
    'right after a ball': (g) => g.at > 1 && g.phase === 'result',
    'between the innings': (g) => g.phase === 'break',
    'while the computer is to bowl': (g) =>
      g.phase === 'ready' && bot(g, 'bowler'),
    'while the computer bats': (g) => g.phase === 'play' && bot(g, 'batter'),
    'while he bats himself': (g) => g.phase === 'play' && g['yours'],
    'while he bowls himself': (g) => g.phase === 'runup' && !g.batting,
  };
  for (const [moment, now] of Object.entries(MOMENTS))
    test(`three friends and a computer player, the host leaves ${moment}`, () => {
      // He says goodbye, or his line is cut and the room does not know it yet.
      for (const quits of [true, false]) {
        // In some matches the wickets fall before the moment comes.
        let r = room(3),
          seed = 79;
        while (!now(r.list[0]!.game)) {
          r.run(0.05);
          if (!r.list[0]!.game.result()) continue;
          r.dispose();
          expect((seed += 1)).toBeLessThan(90);
          r = room(3, { seed });
        }
        const host = r.list[0]!;
        host.gone = true;
        if (quits)
          r.patch({
            host: 'p2',
            teams: withoutPlayer(r.match().teams, 'p1', 'two'),
          });
        // Never a long silence: the next three balls are decided soon.
        const [, next, last] = r.list as [Friend, Friend, Friend];
        const from = next.game.log.length;
        while (next.game.log.length < from + 3 && !isOver(next.game.log)) {
          const known = next.game.log.length,
            since = r.now();
          while (next.game.log.length === known) {
            r.run(0.5);
            expect(r.now() - since).toBeLessThan(40);
          }
        }
        r.run(1);
        const { log } = next.game;
        expect(last.game.log.slice(0, log.length)).toBe(log);
        r.dispose();
      }
    }, 120_000);

  test('nobody is left waiting for a page that sleeps, even the host', () => {
    for (const who of [0, 1]) {
      const r = room(2);
      r.run(9);
      r.list[who]!.asleep = true;
      r.run(90);
      expect(r.list[1 - who]!.game.log.length).toBeGreaterThan(3);
      // He comes back and hears what he has missed.
      r.list[who]!.asleep = false;
      r.run(900);
      same(r);
      r.dispose();
    }
  }, 120_000);

  test('somebody who does nothing: the match goes on and ends', () => {
    for (const who of [0, 1]) {
      const r = room(2);
      r.list[who]!.idle = true;
      r.run(900);
      same(r);
      expect(r.now()).toBeLessThan(700);
      r.dispose();
    }
  }, 120_000);

  test('the bowler has all the time that his screen promises', () => {
    // He bowls first in one match and after the break in the other.
    for (const seed of [6, 1]) {
      const r = room(2, { seed });
      const [chief, bowler] = r.list as [Friend, Friend];
      // One clicks everything away; the other one watches and does nothing.
      chief.game['skips'] = () => !isOver(chief.game.log);
      bowler.idle = true;
      const left = new Map<number, number>();
      r.run(900, (f) => {
        const s = /your ball: (\d+) s/.exec(f.game.hud().status);
        if (f === bowler && s) left.set(f.game.at, Number(s[1]));
      });
      same(r);
      expect(left.size).toBeGreaterThan(0);
      expect(Math.max(...left.values())).toBeLessThan(2);
      r.dispose();
    }
  }, 120_000);

  test('a lost line: he comes back into the same match', () => {
    const r = room(3);
    r.run(12);
    r.list[1]!.cut = true;
    r.run(30);
    r.list[1]!.cut = false;
    r.run(900);
    same(r);
    r.dispose();
  }, 120_000);

  test('words of others out of turn, twice or without sense change nothing', () => {
    const r = room(4, { seed: 2 });
    r.run(1);
    const [, p2, p3] = r.list;
    const b = p3!.game.log.length;
    expect(b).toBe(0);
    // p1 bats and p2 bowls the first ball; p1 is the host, too.
    r.tell('p2', p3!, { k: 'ball', b, code: '5' });
    r.tell('p4', p3!, { k: 'bowl', b });
    r.tell('p9', p3!, { k: 'ball', b, code: '5' });
    r.tell('p1', p3!, { k: 'ball', b: b + 4, code: '5' });
    r.tell('p1', p3!, { k: 'ball', b, code: 'z' });
    r.tell('p2', p3!, { k: 'here', log: '555555' });
    r.tell('p1', p3!, 'hello');
    expect(p3!.game.log).toBe('');
    r.tell('p1', p3!, { k: 'ball', b, code: '1' });
    r.tell('p1', p3!, { k: 'ball', b, code: '1' });
    expect(p3!.game.log).toBe('1');
    expect(p2!.game.log).toBe('');
    r.dispose();
  });
});
