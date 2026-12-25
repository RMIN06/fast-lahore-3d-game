import { Group, PerspectiveCamera } from 'three';
import { describe, expect, test } from 'vitest';
import campusJson from '../../../data/campus.json';
import type { MiniGameContext, Vec3 } from '../../minigames/types';
import { venueOf } from '../../minigames/venue';
import { InputState } from '../../systems/input-map';
import { rng } from '../../systems/npc';
import { DEFAULT_AVATAR } from '../../systems/save';
import { loadCampus } from '../../world/campus-loader';
import type { SharedContext } from '../contract';
import type { Match, Member } from '../protocol';
import { makeTeams } from '../server/teams';
import { SharedFutsal } from './futsal';
import {
  Age,
  FAST,
  GUESS,
  canReach,
  drivers,
  futsalEvent,
  glide,
  sizeOf,
  whole,
} from './futsal-wire';

const { campus } = loadCampus(campusJson, { mode: 'site-plan' });
const venue = venueOf(campus, [], { area: 'futsal' })!;

const names = (n: number) => Array.from({ length: n }, (_, i) => `p${i + 1}`);

describe('who moves which man', () => {
  for (let n = 1; n <= 8; n += 1)
    test(`${n} friends`, () => {
      const teams = makeTeams(names(n), 'two', 5);
      const match = { mode: '3v3', teams };
      const size = sizeOf(match);
      expect(size).toBe(n > 6 ? 5 : 3);
      const crew = drivers(match);
      expect(crew).toHaveLength(2 * size);
      expect(crew.filter(Boolean).sort()).toEqual(names(n));
      // Everybody in his own team, and in front before in goal.
      teams.forEach((team, t) => {
        const own = crew.slice(t * size, (t + 1) * size);
        const ids = team.flatMap((m) => ('id' in m ? m.id : []));
        expect(own.filter(Boolean).sort()).toEqual([...ids].sort());
        expect(own[0] !== undefined).toBe(ids.length === size);
        if (ids.length) expect(own.at(-1)).toBe(ids[0]);
      });
    });
  test('5 v 5 stays 5 v 5 with two friends', () => {
    expect(sizeOf({ mode: '5v5', teams: makeTeams(names(2), 'two', 1) })).toBe(
      5,
    );
  });
});

describe('numbers on the way', () => {
  test('hundredths, within limits and never minus zero', () => {
    expect(whole(1.234, 6000)).toBe(123);
    expect(whole(-99, 6000)).toBe(-6000);
    expect(Object.is(whole(-0.001, 10), 0)).toBe(true);
  });
  test('the age of a message is what it took longer than the quickest', () => {
    const age = new Age();
    expect(age.of(10, 100)).toBe(0);
    expect(age.of(11, 101.1)).toBeCloseTo(0.1, 1);
    expect(age.of(12, 102)).toBeCloseTo(0, 2);
    expect(age.of(13, 103.8)).toBe(GUESS);
    // His page was loaded again: his clock starts anew.
    expect(age.of(0, 104)).toBe(0);
  });
  test('gliding keeps up with a runner, closes a gap and never flies', () => {
    let at = 1;
    for (let i = 0; i < 60; i += 1) {
      const goal = (4 * i) / 60;
      at += glide(goal - at, 4, 1 / 60);
    }
    expect(Math.abs(at - 4)).toBeLessThan(0.1);
    expect(glide(50, 15, 0.1)).toBeCloseTo(FAST * 0.1);
  });
  test('a kick needs the ball; a quick ball may have rolled on', () => {
    expect(canReach(1.3, 0)).toBe(true);
    expect(canReach(2.4, 0)).toBe(false);
    expect(canReach(2.4, 9)).toBe(true);
    expect(canReach(3, 40)).toBe(false);
  });
});

interface Friend {
  id: string;
  game: SharedFutsal;
  input: InputState;
  feet: Vec3;
  yaw: number;
  frame: number;
  next: number;
  last: number;
  asleep: boolean;
  gone: boolean;
  /** 'lost' sends nothing; 'frozen' still takes everything, and it all comes in the end. */
  line: 'up' | 'lost' | 'frozen';
  match: Match;
  sent: { count: number; bytes: number; most: number };
}
type Listener = (from: string, e: unknown) => void;

/** Friends on simulated computers: a line with a delay, and frame rates of their own. */
function room(friends: number, { lag = 0.05, mode = 'quick' } = {}) {
  let match: Match = {
    id: 1,
    game: 'futsal',
    mode,
    sides: 'two',
    seed: 3,
    teams: [[], []],
    host: 'p1',
  };
  names(friends).forEach((id, i) => match.teams[(i % 2) as 0 | 1].push({ id }));
  if (friends % 2) match.teams[1].push({ bot: 1 });
  let now = 0;
  type Letter = { at: number; to: Friend; from: Friend; text: string };
  const post: Letter[] = [];
  let stuck: Letter[] = [];
  const list: Friend[] = [];
  const listeners = new Map<string, Listener>();

  const enter = (id: string): Friend => {
    const input = new InputState();
    input.setContext('minigame');
    const me: Omit<Friend, 'game'> = {
      id,
      input,
      feet: [0, 0, 0],
      yaw: 0,
      frame: [1 / 60, 1 / 30, 1 / 45, 1 / 20][Number(id.slice(1)) % 4]!,
      next: now,
      last: now,
      asleep: false,
      gone: false,
      line: 'up',
      match,
      sent: { count: 0, bytes: 0, most: 0 },
    };
    const desc = { setTranslation: () => desc, setRotation: () => desc };
    const ctx = {
      R: { ColliderDesc: { cuboid: () => desc } },
      world: { createCollider: () => ({}), removeCollider: () => {} },
      scene: new Group(),
      camera: new PerspectiveCamera(),
      input,
      player: {
        feet: () => me.feet,
        yaw: () => me.yaw,
        pitch: () => 0,
        teleport: (to: Vec3) => (me.feet = [...to]),
        setYaw: (yaw: number) => (me.yaw = yaw),
      },
      venue,
      random: rng(9),
      get match() {
        return me.match;
      },
      you: id,
      isHost: () => me.match.host === id,
      // Who has lost the line has not heard who else is away.
      present: () =>
        new Set(
          list
            .filter((f) => !f.gone && (f.line !== 'lost' || me.line === 'lost'))
            .map((f) => f.id),
        ),
      nameOf: (m: Member) => ('id' in m ? m.id : 'Computer player'),
      lookOf: (m: Member) => ('id' in m ? DEFAULT_AVATAR : undefined),
      send: (e: unknown) => {
        expect(futsalEvent.safeParse(e).error).toBeUndefined();
        if (me.line === 'lost') return false;
        const text = JSON.stringify(e);
        me.sent.count += 1;
        me.sent.bytes += text.length;
        me.sent.most = Math.max(me.sent.most, text.length);
        for (const to of list)
          if (to.id !== id && !to.gone)
            post.push({ at: now + lag, to, from: me as Friend, text });
        return true;
      },
      onEvent: (fn: Listener) => listeners.set(id, fn),
    } as unknown as MiniGameContext as SharedContext;
    const friend = Object.assign(me, { game: new SharedFutsal(ctx) });
    const old = list.findIndex((f) => f.id === id);
    if (old < 0) list.push(friend);
    else list[old] = friend;
    return friend;
  };
  names(friends).forEach(enter);

  return {
    list,
    enter,
    now: () => now,
    patch: (change: Partial<Match>) => {
      match = { ...match, ...change };
      for (const f of list) if (f.line === 'up') f.match = match;
    },
    /** The line is good again; the news of the server comes first. */
    back(f: Friend) {
      f.line = 'up';
      f.match = match;
      post.push(...stuck.map((l) => ({ ...l, at: now + lag })));
      stuck = [];
    },
    tell: (from: string, to: Friend, e: unknown) =>
      listeners.get(to.id)!(from, e),
    run(seconds: number, each?: (dt: number) => void) {
      const end = now + seconds;
      while (now < end - 1e-9) {
        now += 1 / 120;
        each?.(1 / 120);
        while (post.length && post[0]!.at <= now) {
          const letter = post.shift()!;
          const { to, from, text } = letter;
          if (to.gone || to.line === 'lost') continue;
          if (to.line === 'frozen' || from.line === 'frozen')
            stuck.push(letter);
          else listeners.get(to.id)!(from.id, JSON.parse(text));
        }
        for (const f of list) {
          if (f.asleep || f.gone || now < f.next) continue;
          const dt = Math.min(0.25, now - f.last);
          f.last = now;
          f.next = now + f.frame;
          f.game.update(dt);
        }
        if (list.every((f) => f.gone || f.game.result())) return;
      }
    },
  };
}

const own = (f: Friend) => f.game['you'];
const shown = (f: Friend) => f.game['shown'].position;
/** Runs after the ball and shoots at the other goal, like somebody who plays. */
function chase(f: Friend, dt: number) {
  const { game } = f;
  const { stage, pitch, match } = game;
  if (match.phase !== 'play') return f.input.up('Mouse0');
  const ball = shown(f);
  const s = own(f).team === 0 ? 1 : -1;
  const goal = stage.p(s * pitch.half, 0);
  const far = Math.hypot(ball.x - f.feet[0], ball.z - f.feet[2]);
  const mine = game['owner'] === own(f);
  const [tx, tz] = mine ? [goal.x, goal.z] : [ball.x, ball.z];
  const dx = tx - f.feet[0],
    dz = tz - f.feet[2],
    d = Math.hypot(dx, dz) || 1;
  if (d > 0.3) {
    f.feet[0] += (dx / d) * 4 * dt;
    f.feet[2] += (dz / d) * 4 * dt;
  }
  f.yaw = Math.atan2(-(goal.x - f.feet[0]), -(goal.z - f.feet[2]));
  const near = Math.hypot(goal.x - f.feet[0], goal.z - f.feet[2]) < 9;
  if (far < 1.1 && near) f.input.down('Mouse0');
  else f.input.up('Mouse0');
  if (game['charger'].value > 0.6) f.input.up('Mouse0');
}
const scores = (r: ReturnType<typeof room>) =>
  r.list.filter((f) => !f.gone).map((f) => f.game.match.score.join('-'));

describe('one pitch, several computers', () => {
  for (const n of [1, 2, 3, 6, 8])
    test(`${n} friends play a whole match and agree on the score`, () => {
      const r = room(n);
      const far: number[] = [];
      let ball = 0,
        looks = 0;
      r.run(200, (dt) => {
        for (const f of r.list) chase(f, dt);
        const [host, ...others] = r.list;
        if (host!.game.match.phase !== 'play') return;
        for (const f of others) {
          if (f.game.match.phase !== 'play') continue;
          f.game.men.forEach((m, i) => {
            const o = host!.game.men[i]!;
            far.push(
              Math.hypot(m.who.at.x - o.who.at.x, m.who.at.z - o.who.at.z),
            );
          });
          looks += 1;
          if (shown(f).distanceTo(shown(host!)) > 1.5) ball += 1;
        }
      });
      const [first] = r.list;
      for (const f of r.list) {
        expect(f.game.match.score).toEqual(first!.game.match.score);
        const { score } = f.game.result()!;
        const [a, b] = first!.game.match.score;
        expect(score).toEqual(
          own(f).team ? { you: b, them: a } : { you: a, them: b },
        );
        expect(f.sent.most).toBeLessThan(1000);
        expect(f.sent.count / r.now()).toBeLessThan(16);
      }
      far.sort((a, b) => a - b);
      const at = (share: number) =>
        (far[Math.floor(far.length * share)] ?? 0).toFixed(2);
      console.log(
        `${n}: ${scores(r)[0]}, men apart ${at(0.5)} m, 95% under ${at(0.95)} m, ball far off ${((100 * ball) / (looks || 1)).toFixed(1)}%, ` +
          r.list
            .slice(0, 2)
            .map((f) => `${Math.round(f.sent.bytes / r.now())} B/s`)
            .join(' and '),
      );
      if (n > 1) expect(Number(at(0.95))).toBeLessThan(0.7);
      expect(ball / (looks || 1)).toBeLessThan(0.1);
      r.list.forEach((f) => f.game.dispose());
    }, 120_000);

  test('a guest shoots: the ball flies on both and the goal counts on both', () => {
    const r = room(2);
    r.run(2);
    const [host, guest] = r.list;
    const g = host!.game;
    // The others are out of the way; the guest is in front of the open goal.
    const lay = () => {
      const { stage, pitch } = g;
      const s = own(guest!).team === 0 ? 1 : -1;
      const spot = stage.p(s * (pitch.half - 5), 0);
      guest!.feet = [spot.x, stage.court.y, spot.z];
      guest!.yaw = stage.yaw + (s > 0 ? 0 : Math.PI);
      for (const m of g.men)
        if (m !== own(host!) && m !== g.men[5]) {
          stage.p(-s * (pitch.half - 1), 0, 0, m.who.at);
          m.goal.copy(m.who.at);
        }
      stage.p(-s * 5, 5, 0, spot);
      host!.feet = [spot.x, stage.court.y, spot.z];
      stage.p(s * (pitch.half - 4.4), 0, 0.1, spot);
      g.ball.place(spot.x, spot.y, spot.z);
      g['holder'] = undefined;
    };
    r.run(1.5, lay);
    expect(guest!.game['distance'](own(guest!))).toBeLessThan(1.3);
    guest!.input.down('Mouse0');
    r.run(0.5, lay);
    guest!.input.up('Mouse0');
    r.run(0.4);
    expect(g.ball.speed).toBeGreaterThan(4);
    expect(guest!.game.ball.speed).toBeGreaterThan(4);
    r.run(1.2);
    expect(scores(r)).toEqual(['0-1', '0-1']);
    expect(guest!.game.hud().status).toBe('GOAL! You scored');
    expect(guest!.game.hud().score).toBe('You 1 – 0 Them');
    expect(host!.game.hud().status).toBe('Goal for them by p2');
  });

  test('the host leaves: the same score and clock go on', () => {
    const r = room(3);
    r.run(15, (dt) => r.list.forEach((f) => chase(f, dt)));
    const [host, second, third] = r.list;
    const before = scores(r)[0];
    const { clock } = host!.game.match;
    host!.gone = true;
    r.patch({
      host: 'p2',
      teams: [
        [{ bot: 2 }, { id: 'p3' }],
        [{ id: 'p2' }, { bot: 1 }],
      ],
    });
    r.run(0.3);
    expect(scores(r)).toEqual([before, before]);
    expect(Math.abs(second!.game.match.clock - clock + 0.3)).toBeLessThan(0.4);
    r.run(200, (dt) => [second!, third!].forEach((f) => chase(f, dt)));
    expect(second!.game.result()).toBeDefined();
    expect(third!.game.match.score).toEqual(second!.game.match.score);
  });

  test('the page of the host sleeps: a friend leads until he is back', () => {
    const r = room(3);
    r.run(6);
    const [host, ...others] = r.list;
    host!.asleep = true;
    r.run(10);
    const [second, ...more] = others.filter((f) => f.game['leading']);
    expect(more).toEqual([]);
    const { clock } = second!.game.match;
    expect(clock).toBeLessThan(45 - 6);
    host!.asleep = false;
    r.run(2);
    expect(r.list.map((f) => f.game['leading'])).toEqual([true, false, false]);
    expect(host!.game.match.clock).toBeLessThan(clock);
    expect(new Set(scores(r)).size).toBe(1);
    r.run(200);
    expect(new Set(scores(r)).size).toBe(1);
    expect(r.list.every((f) => f.game.result())).toBe(true);
  });

  // What the server does: a closed line names another host at once, a silent
  // one after ten seconds, and a short loss it may not even see.
  for (const n of [2, 3])
    for (const [line, seconds, named] of [
      ['lost', 7, 0],
      ['lost', 7.5, undefined],
      ['lost', 30, 0],
      ['frozen', 12, 10],
    ] as const)
      test(`${n} friends, the line of the host is ${line} for ${seconds} s, ${named === undefined ? 'unseen' : `another host after ${named} s`}: the match of the others counts`, () => {
        const r = room(n, { mode: '3v3' });
        r.run(6);
        const [host, ...others] = r.list;
        host!.line = line;
        if (named !== undefined) {
          r.run(named);
          r.patch({ host: 'p2' });
        }
        r.run(seconds - (named ?? 0) - 1);
        const [leads, ...more] = others.filter((f) => f.game['leading']);
        expect(more).toEqual([]);
        leads!.game.match.score[1] += 5;
        r.run(1);
        const [a, b] = leads!.game.match.score;
        r.back(host!);
        r.run(1.5);
        expect(new Set(scores(r)).size).toBe(1);
        // Somebody may have scored since.
        expect(host!.game.match.score[0] - a).toBeOneOf([0, 1]);
        expect(host!.game.match.score[1] - b).toBeOneOf([0, 1]);
        expect(r.list.filter((f) => f.game['leading'])).toHaveLength(1);
        const clocks = r.list.map((f) => f.game.match.clock);
        expect(Math.max(...clocks) - Math.min(...clocks)).toBeLessThan(0.5);
      });

  for (const line of ['lost', 'frozen'] as const)
    test(`a guest whose line was ${line} comes back to the match of the host`, () => {
      const r = room(2, { mode: '3v3' });
      r.run(6);
      const [host, guest] = r.list;
      guest!.line = line;
      r.run(8);
      guest!.game.match.score[1] += 3;
      r.run(1);
      const { score } = host!.game.match;
      const goals = score.join('-');
      r.back(guest!);
      r.run(1.5);
      expect(scores(r)).toEqual([goals, goals]);
      expect(r.list.map((f) => f.game['leading'])).toEqual([true, false]);
    });

  test('friends who do nothing: the computer players go for the ball', () => {
    const r = room(2);
    r.run(2);
    const { game } = r.list[0]!;
    let still = 0,
      longest = 0;
    r.run(20, (dt) => {
      if (game.match.phase !== 'play') return;
      still = game.ball.speed < 0.2 ? still + dt : 0;
      longest = Math.max(longest, still);
    });
    expect(longest).toBeLessThan(5);
  });

  test('a silent friend is moved by the computer and gets his man back', () => {
    const r = room(2);
    r.run(3);
    const [host, guest] = r.list;
    const man = host!.game.men[5]!;
    expect(man.you).toBe(true);
    guest!.asleep = true;
    r.run(5);
    expect(man.you).toBe(false);
    guest!.asleep = false;
    r.run(1);
    expect(man.you).toBe(true);
    // Also with a page that was loaded again and knows nothing.
    guest!.game.dispose();
    const back = r.enter('p2');
    r.run(2);
    expect(back.game.match.clock).toBeCloseTo(host!.game.match.clock, 0);
    expect(back.game['leading']).toBe(false);
    expect(man.you).toBe(true);
    expect(man.who.at.distanceTo(own(back).who.at)).toBeLessThan(0.7);
  });

  test('a host who loads his page again does not start a new match', () => {
    const r = room(2);
    r.run(12);
    r.list[0]!.game.dispose();
    const back = r.enter('p1');
    r.run(1);
    expect(back.game.match.clock).toBeLessThan(45 - 10);
    expect(r.list.map((f) => f.game['leading'])).toEqual([true, false]);
  });

  test('nobody waits for ever for a friend whose game does not load', () => {
    const r = room(2);
    r.list[1]!.asleep = true;
    r.run(8);
    expect(r.list[0]!.game.hud().status).toBe('Waiting for your friends…');
    r.run(6);
    expect(r.list[0]!.game.hud().status).toMatch(/^1st half/);
  });

  test('words that make no sense, or come from the wrong one, change nothing', () => {
    const r = room(4);
    r.run(4);
    const [host, guest] = r.list;
    const g = host!.game;
    const man = g.men[g['crew'].indexOf('p2')]!;
    const { x, z } = man.who.at;
    const me = { k: 'me', t: 9000, c: g['c'], p: [0, 0, 0, 0, 0] };
    r.tell('p9', host!, me);
    r.tell('p2', host!, { ...me, p: [0, 0, 0, 0, 99_999] });
    r.tell('p2', host!, { ...me, c: 0 });
    r.tell('p2', host!, 'hello');
    // Far away from the ball nobody can kick it.
    g.ball.place(x + 6, g.ball.y, z);
    const kick = { k: 'kick', c: g['c'], shot: true, d: 0, v: 1600, u: 200 };
    r.tell('p2', host!, kick);
    expect(man.kicking).toBe(false);
    // Nor does he fly across the pitch.
    r.tell('p2', host!, { ...me, p: [-1500, 0, 0, 0, 0] });
    g.update(0.1);
    expect(Math.hypot(man.who.at.x - x, man.who.at.z - z)).toBeLessThan(1.4);
    // Only the leader says how the match stands.
    const { score } = guest!.game.match;
    const state = {
      k: 's',
      n: 1e6,
      t: 1,
      c: 1,
      g: [9, 0, 1, 100, 0, 0, 0, 1],
      b: [0, 0, 0, 0, 0, 0, 0, 0, 0],
      h: [0, 0, -1, -1, -1],
      m: Array.from({ length: 6 }, () => [0, 0, 0, 0, 0, 0, 0]),
      s: [],
    };
    expect(futsalEvent.safeParse(state).success).toBe(true);
    r.tell('p3', guest!, state);
    expect(guest!.game.match.score).toEqual(score);
  });
});
