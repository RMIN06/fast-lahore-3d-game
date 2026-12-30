import { Group, PerspectiveCamera } from 'three';
import { describe, expect, test, vi } from 'vitest';
import campusJson from '../../../data/campus.json';
import outdoor from '../../../data/details/outdoor.json';
import { resume } from '../../minigames/futsal/rules';
import { SKILLS } from '../../minigames/futsal/think';
import type { View } from '../../minigames/futsal/control';
import * as F from '../../minigames/sports/motion-futsal';
import type { MiniGameContext, Vec3 } from '../../minigames/types';
import { venueOf } from '../../minigames/venue';
import { InputState } from '../../systems/input-map';
import { rng } from '../../systems/npc';
import { DEFAULT_AVATAR } from '../../systems/save';
import { loadCampus } from '../../world/campus-loader';
import type { SharedContext } from '../contract';
import type { Match, Member } from '../protocol';
import { secondCourt } from '../server/teams';
import { SharedFutsal } from './futsal';
import { SPRINT } from './futsal-smooth';
import {
  FAST,
  canReach,
  drivers,
  futsalEvent,
  sizeOf,
  whole,
} from './futsal-wire';

const { campus } = loadCampus(campusJson, { mode: 'site-plan' });
const venue = venueOf(campus, [], { area: 'futsal' })!;

const MOTION_NAMES = new Map<unknown, string>(
  Object.entries(F).map(([n, m]) => [m, n]),
);
const names = (n: number) => Array.from({ length: n }, (_, i) => `p${i + 1}`);

describe('who moves which man', () => {
  for (let n = 1; n <= 8; n += 1)
    test(`${n} friends`, () => {
      const teams = secondCourt(names(n))!;
      const match = { mode: '3v3', teams };
      const size = sizeOf(match);
      // Alone against the computer it is a match of three, too.
      expect(size).toBe(n > 6 ? 5 : n === 2 ? 2 : 3);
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
    expect(sizeOf({ mode: '5v5', teams: secondCourt(names(2))! })).toBe(5);
  });
});

describe('numbers on the way', () => {
  test('hundredths, within limits and never minus zero', () => {
    expect(whole(1.234, 6000)).toBe(123);
    expect(whole(-99, 6000)).toBe(-6000);
    expect(Object.is(whole(-0.001, 10), 0)).toBe(true);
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
  pitch: number;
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
function room(
  friends: number,
  {
    lag = 0.05,
    uneven = 0,
    mode = 'quick',
    view = 'behind',
    fps,
    more,
  }: {
    lag?: number;
    /** At most this much more, another time for each letter; their order stays. */
    uneven?: number;
    mode?: string;
    view?: View;
    fps?: number;
    more?: Partial<SharedContext>;
  } = {},
) {
  const late = rng(77);
  let match: Match = {
    id: 1,
    game: 'futsal',
    mode,
    sides: 'two',
    seed: 3,
    teams: [[], []],
    captains: [null, null],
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

  const enter = (id: string, special?: Partial<SharedContext>): Friend => {
    const input = new InputState();
    input.setContext('minigame');
    const me: Omit<Friend, 'game'> = {
      id,
      input,
      feet: [0, 0, 0],
      yaw: 0,
      pitch: 0,
      frame: fps
        ? 1 / fps
        : [1 / 60, 1 / 30, 1 / 45, 1 / 20][Number(id.slice(1)) % 4]!,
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
        pitch: () => me.pitch,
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
        for (const to of list) {
          if (to.id === id || to.gone) continue;
          const before = post.filter((l) => l.to === to).at(-1)?.at ?? 0;
          const at = Math.max(before, now + lag + uneven * late());
          post.push({ at, to, from: me as Friend, text });
        }
        post.sort((a, b) => a.at - b.at);
        return true;
      },
      onEvent: (fn: Listener) => listeners.set(id, fn),
      ...more,
      ...special,
    } as unknown as MiniGameContext as SharedContext;
    const friend = Object.assign(me, { game: new SharedFutsal(ctx, view) });
    const old = list.findIndex((f) => f.id === id);
    if (old < 0) list.push(friend);
    else list[old] = friend;
    return friend;
  };
  for (const id of names(friends)) enter(id);
  /**
   * Somebody in no team. Of the states of the host only every third one gets
   * through to him, and what he sends would be a mistake.
   */
  const watcher = (): Friend => {
    const w = enter('w1', { watching: true, send: () => false });
    let n = 0;
    const listen = listeners.get('w1')!;
    listeners.set('w1', (from, e) => {
      if ((e as { k: string }).k !== 's' || (n += 1) % 3 === 0) listen(from, e);
    });
    return w;
  };

  return {
    list,
    enter,
    watcher,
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
          f.input.frame(now * 1000, dt, { yaw: f.yaw, pitch: f.pitch });
          f.game.update(dt);
        }
        if (list.every((f) => f.gone || f.game.result())) return;
      }
    },
  };
}

const own = (f: Friend) => f.game['you'];
const shown = (f: Friend) => f.game['shown'].position;
const tap = (f: Friend, code: string) => {
  f.input.down(code);
  f.input.up(code);
};
/** Runs after the ball, shoots, passes, tackles and takes kick-ins, like somebody who plays. */
function chase(f: Friend, dt: number) {
  const { game } = f;
  const { stage, pitch, match } = game;
  const { phase, restart } = match;
  if (phase !== 'play' && phase !== 'restart') return f.input.up('Mouse0');
  const me = own(f);
  const ball = shown(f);
  const goal = stage.p(game['dir'](me.team) * pitch.half, 0);
  const far = Math.hypot(ball.x - f.feet[0], ball.z - f.feet[2]);
  const mine = game['owner'] === me;
  const [tx, tz] = mine ? [goal.x, goal.z] : [ball.x, ball.z];
  const dx = tx - f.feet[0],
    dz = tz - f.feet[2],
    d = Math.hypot(dx, dz) || 1;
  const theirs = phase === 'restart' && restart?.team !== me.team;
  if (d > 0.3 && !theirs) {
    f.feet[0] += (dx / d) * 4 * dt;
    f.feet[2] += (dz / d) * 4 * dt;
  }
  f.yaw = Math.atan2(-(goal.x - f.feet[0]), -(goal.z - f.feet[2]));
  if (theirs) return;
  if (phase === 'restart') {
    if (restart!.ready && far < 1.2 && !me.kicking) tap(f, 'Mouse2');
    return;
  }
  const other = game['owner'] && game['owner'].team !== me.team;
  if (other && far < 1.2) tap(f, 'KeyF');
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
      const past: { x: number; y: number; z: number }[] = [];
      r.run(200, (dt) => {
        for (const f of r.list) chase(f, dt);
        const [host, ...others] = r.list;
        const { x, y, z } = shown(host!);
        if (past.push({ x, y, z }) > 42) past.shift();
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
          // It is drawn as it was a moment ago, together with the men.
          const { x, y, z } = shown(f);
          if (past.every((b) => Math.hypot(b.x - x, b.y - y, b.z - z) > 1.5))
            ball += 1;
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
        expect(f.sent.most).toBeLessThan(1500);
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
      // A man runs 4 m/s and is seen about 0.15 s late: 0.6 m. How the match goes
      // moves this between 0.45 and 0.9 m with the same code.
      if (n > 1) expect(Number(at(0.95))).toBeLessThan(1);
      expect(ball / (looks || 1)).toBeLessThan(0.05);
      r.list.forEach((f) => f.game.dispose());
    }, 400_000);

  /** Play goes on, and all men but the friends' stand far away. */
  function clear(r: ReturnType<typeof room>) {
    const g = r.list[0]!.game;
    resume(g.match);
    g['owner'] = g['holder'] = g['taker'] = undefined;
    g['carried'] = g['homing'] = false;
    let n = 0;
    for (const m of g.men)
      if (!r.list.some((f) => own(f).n === m.n)) {
        g.stage.p(n * 1.2 - 15, 7.6, 0, m.who.at);
        m.goal.copy(m.who.at);
        m.cool = 9;
        n += 1;
      }
  }
  const stand = (f: Friend, a: number, b: number) => {
    const spot = f.game.stage.p(a, b);
    f.feet = [spot.x, spot.y, spot.z];
  };
  const facing = (f: Friend, a: number, b: number) => {
    const to = f.game.stage.p(a, b);
    f.yaw = Math.atan2(-(to.x - f.feet[0]), -(to.z - f.feet[2]));
  };

  test('two friends on one spot step out of each other, and only by themselves', () => {
    const r = room(2);
    r.run(2);
    const [host, guest] = r.list;
    const lay = () => {
      clear(r);
      host!.game.drop(12, -6);
    };
    const apart = () =>
      Math.hypot(
        host!.feet[0] - guest!.feet[0],
        host!.feet[2] - guest!.feet[2],
      );
    r.run(1, () => {
      lay();
      stand(host!, 0, 0);
      stand(guest!, 5, 0);
    });
    // Whoever is alone on his spot is not moved.
    const spot = host!.game.stage.p(0, 0);
    expect(host!.feet[0]).toBe(spot.x);
    stand(guest!, 0, 0);
    r.run(1.5, lay);
    expect(apart()).toBeGreaterThan(0.5);
    expect(apart()).toBeLessThan(1);
    // One who runs on into the other does not get through him.
    let least = 9;
    r.run(1.5, (dt) => {
      lay();
      const [x, , z] = guest!.feet;
      const d = apart();
      guest!.feet[0] += ((host!.feet[0] - x) / d) * 4 * dt;
      guest!.feet[2] += ((host!.feet[2] - z) / d) * 4 * dt;
      least = Math.min(least, apart());
    });
    expect(least).toBeGreaterThan(0.3);
  });

  test('a guest shoots: the ball flies on both and the goal counts on both', () => {
    const r = room(2);
    r.run(2);
    const [host, guest] = r.list;
    const g = host!.game;
    const s = g['dir'](own(guest!).team);
    const lay = () => {
      clear(r);
      stand(host!, -s * 5, 5);
      stand(guest!, s * (g.pitch.half - 5), 0);
      facing(guest!, s * g.pitch.half, 0);
      g.drop(s * (g.pitch.half - 4.4), 0);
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
    expect(guest!.game.hud().score).toBe('You 1 – 0 Them');
    expect(host!.game.hud().score).toBe('You 0 – 1 Them');
    expect(guest!.game['goalWord']).toBe('You scored!');
    expect(host!.game['goalWord']).toBe('p2');
  });

  test('a guest passes to the friend he looks at', () => {
    const r = room(4);
    r.run(2);
    const [host, guest, , mate] = r.list;
    const g = host!.game;
    expect(own(mate!).team).toBe(own(guest!).team);
    const lay = () => {
      clear(r);
      stand(host!, -8, -6);
      stand(r.list[2]!, -9, -6);
      stand(guest!, 0, 0);
      stand(mate!, 6, 5);
      facing(guest!, 6, 5);
      g.drop(0.6, 0);
    };
    r.run(3, lay);
    tap(guest!, 'Mouse2');
    r.run(0.04, lay);
    const n = own(mate!).n;
    let got = false;
    r.run(1.8, () => {
      got ||= g['owner']?.n === n;
    });
    expect(got).toBe(true);
    expect(guest!.game['owner']?.n).toBe(n);
  });

  test('five a side, a guest passes to a computer player of his team', () => {
    const r = room(2, { mode: '5v5' });
    r.run(8);
    const [host, guest] = r.list;
    const g = host!.game;
    const { team } = own(guest!);
    const s = g['dir'](team);
    const mate = g.men.find((m) => m.team === team && !m.keeper && !m.you)!;
    r.run(1.5, () => {
      clear(r);
      stand(host!, -s * 9, -6);
      stand(guest!, 0, 0);
      facing(guest!, 6 * s, 4);
      g.stage.p(6 * s, 4, 0, mate.who.at);
      mate.goal.copy(mate.who.at);
      mate.cool = 0;
      g.drop(s * 0.6, 0);
    });
    tap(guest!, 'Mouse2');
    let got = false;
    r.run(2, () => (got ||= g.feet === mate));
    expect(got).toBe(true);
  });

  test('a pass of a guest is never lost, also right after his page stood still', () => {
    let played = 0,
      got = 0,
      all = 0;
    for (const freeze of [0, 0.3, 0.65])
      for (let k = 0; k < 4; k += 1) {
        const r = room(2, {
          mode: '5v5',
          view: 'side',
          lag: 0.06,
          uneven: 0.09,
          fps: [60, 30, 45, 24][k],
        });
        r.run(6);
        const [host, guest] = r.list;
        const g = host!.game,
          you = own(guest!);
        const s = g['dir'](you.team);
        const mate = g.men.find(
          (m) => m.team === you.team && !m.keeper && !m.you && m.n !== you.n,
        )!;
        r.run(1.2, () => {
          clear(r);
          g.stage.p(-s * 9, -6, 0, own(host!).who.at);
          g.stage.p(-s * 2, -1, 0, you.who.at);
          g.stage.p(6 * s, 2, 0, mate.who.at);
          mate.goal.copy(mate.who.at);
          mate.cool = 0;
          g.drop(-s * 1.6, -1);
        });
        // He runs with it, his page stands still, and he passes at once.
        guest!.input.down('KeyA');
        r.run(0.3 + k * 0.07);
        if (freeze) {
          guest!.asleep = true;
          r.run(freeze);
          guest!.asleep = false;
          r.run(0.05);
        }
        const { passes } = g.tally;
        const had = guest!.game['owner'] === you;
        tap(guest!, 'KeyJ');
        let arrived = false;
        r.run(2.2, () => {
          const { owner } = g;
          arrived ||=
            owner !== undefined && owner.n !== you.n && owner.team === you.team;
        });
        guest!.input.up('KeyA');
        if (!had) continue;
        all += 1;
        if (g.tally.passes > passes) played += 1;
        if (arrived) got += 1;
        r.list.forEach((f) => f.game.dispose());
      }
    console.log(`${all} passes, ${played} played, ${got} arrived`);
    expect(all).toBeGreaterThan(8);
    expect(played).toBe(all);
    expect(got).toBeGreaterThanOrEqual(all - 2);
  });

  test('on an uneven line every man is nearly where he is for the host', () => {
    const far: number[] = [];
    for (const start of [8, 15, 22, 30]) {
      const r = room(2, {
        mode: '5v5',
        view: 'side',
        lag: 0.02,
        uneven: 0.08,
        fps: 30,
      });
      const [host, guest] = r.list as [Friend, Friend];
      const keys = ['KeyW', 'KeyA', 'KeyS', 'KeyD'];
      let t = 0,
        was = 0;
      r.run(start + 12, (dt) => {
        t += dt;
        for (const f of r.list) {
          const { phase, restart } = f.game.match;
          if (phase !== 'restart' || !restart!.ready || restart!.left > 2)
            continue;
          if (f.game['taker'] === own(f)) tap(f, 'KeyJ');
        }
        if (t < start) return;
        const k = Math.floor(t / 1.5) % 4;
        if (k !== was) {
          host.input.up(keys[was]!);
          guest.input.up(keys[(was + 3) % 4]!);
          host.input.down(keys[k]!);
          guest.input.down(keys[(k + 3) % 4]!);
          was = k;
        }
        if (r.list.some((f) => f.game.match.phase !== 'play')) return;
        guest.game.men.forEach(({ who }, i) => {
          const { at } = host.game.men[i]!.who;
          far.push(Math.hypot(who.at.x - at.x, who.at.z - at.z));
        });
      });
      r.list.forEach((f) => f.game.dispose());
    }
    far.sort((a, b) => a - b);
    const at = (share: number) => far[Math.floor(far.length * share)]!;
    console.log(
      `uneven line: half under ${at(0.5).toFixed(2)} m, 95% under ${at(0.95).toFixed(2)} m`,
    );
    expect(far.length).toBeGreaterThan(10_000);
    // Without the way ahead: 0.54 and 0.78 m.
    expect(at(0.5)).toBeLessThan(0.4);
    expect(at(0.95)).toBeLessThan(0.72);
  }, 60_000);

  test('a guest takes the ball away with F', () => {
    const r = room(2);
    r.run(2);
    const [host, guest] = r.list;
    const g = host!.game;
    const lay = () => {
      clear(r);
      stand(host!, 0, 0);
      stand(guest!, 1.4, 0);
      facing(guest!, 0, 0);
      g.drop(0.6, 0);
      g['owner'] = g.men[own(host!).n];
    };
    r.run(1.5, lay);
    tap(guest!, 'KeyF');
    let took = false;
    r.run(0.4, () => (took ||= g['owner']?.n === own(guest!).n));
    expect(took).toBe(true);
    expect(guest!.game['owner']).toBe(own(guest!));
  });

  for (const kind of ['kickin', 'corner', 'free'] as const)
    test(`a guest takes a ${kind}: he goes there, kicks, and play goes on`, () => {
      const r = room(2);
      r.run(2);
      const [host, guest] = r.list;
      const g = host!.game;
      const { team } = own(guest!);
      const { lines } = g.pitch;
      const s = g['dir'](team);
      const a = kind === 'corner' ? s * lines.end : 2,
        b = kind === 'free' ? 1 : lines.side;
      clear(r);
      stand(guest!, a - s * 0.5, b - 0.6);
      g['award'](kind, team, a, b);
      r.run(0.4);
      const { match } = guest!.game;
      expect(match.restart).toMatchObject({ kind, team });
      expect(guest!.game.hud().status).toMatch(/for you$|yellow ring$/);
      expect(host!.game.hud().status).toMatch(/for them$/);
      let ready = 0;
      r.run(6, () => {
        if (match.restart?.ready) ready += 1 / 120;
        facing(guest!, 0, 0);
        if (ready > 0.5 && ready < 0.52) tap(guest!, 'Mouse2');
      });
      expect(g.tally.late).toBe(0);
      expect(ready).toBeGreaterThan(0.5);
      expect(ready).toBeLessThan(1.5);
      expect(g.tally[kind]).toBeGreaterThan(0);
    });

  test('nobody takes a kick-in: after four seconds it is theirs', () => {
    const r = room(4);
    r.run(2);
    const g = r.list[0]!.game;
    for (const f of r.list) stand(f, -14, 0);
    g['award']('kickin', 0, 5, g.pitch.lines.side);
    r.run(14, () => r.list.forEach((f) => stand(f, -14, 0)));
    expect(g.tally.late).toBe(1);
    expect(g.match.restart?.team ?? 1).toBe(1);
  });

  for (const near of [true, false])
    test(`a friend is the keeper and ${near ? 'stands in goal: he throws the clearance' : 'is away: the ball waits on its place, then it is theirs'}`, () => {
      const r = room(6);
      r.run(2);
      const g = r.list[0]!.game;
      const man = g.men[0]!;
      const f = r.list.find((o) => own(o).n === 0)!;
      expect(man.keeper && man.you).toBe(true);
      const a = -g['dir'](0) * (near ? g.pitch.half - 1 : 0);
      r.run(1, () => {
        resume(g.match);
        stand(f, a, 0);
        g.drop(0, 5);
      });
      g['award']('clearance', 0, -g['dir'](0) * g.pitch.lines.end, 0);
      let held = false;
      r.run(near ? 5 : 16, () => {
        stand(f, a, 0);
        held ||= f.game['holder'] === own(f);
      });
      expect(held).toBe(near);
      if (near) expect(g.tally.late).toBe(0);
      else expect(g.tally.late).toBeGreaterThan(0);
    });

  test('who asks for the ball is heard by the leader', () => {
    const r = room(4);
    r.run(2);
    const g = r.list[0]!.game;
    const [, , third] = r.list;
    r.run(1, () => {
      clear(r);
      stand(third!, 6, 5);
      stand(r.list[0]!, 0, 0);
      g.drop(0.5, 0);
      g['owner'] = own(r.list[0]!);
    });
    tap(third!, 'Mouse2');
    r.run(0.3);
    expect(g['calling'](g.men[own(third!).n]!)).toBe(true);
    r.run(1.6);
    expect(g['calling'](g.men[own(third!).n]!)).toBe(false);
  });

  test('a quick call is heard by all, and "Pass!" by the men of the computer as well', () => {
    const r = room(4);
    r.run(2);
    const [host, , third] = r.list;
    third!.game['calls'].press('ball');
    r.run(0.3);
    for (const f of r.list) {
      const man = f.game.men[own(third!).n]!;
      expect(f.game['calls'].of(man), f.id).toBe('Pass!');
    }
    expect(host!.game['calling'](host!.game.men[own(third!).n]!)).toBe(true);
  });

  test('a friend comes in: the next match goes on with score, half and clock', () => {
    const before = room(2);
    before.run(8, (dt) => before.list.forEach((f) => chase(f, dt)));
    const g = before.list[0]!.game;
    g.match.score = [3, 1];
    g.match.half = 2;
    g.match.phase = 'play';
    // Nobody is interrupted while the ball is in play.
    expect(g.carriesOn(false)).toBeUndefined();
    const kept = g.carriesOn(true) as { clock: number };
    // Only the leader needs to know it.
    const r = room(3);
    r.enter('p1', { kept });
    r.run(3);
    for (const f of r.list) {
      expect(f.game.match.score).toEqual([3, 1]);
      expect(f.game.match.half).toBe(2);
      expect(Math.abs(f.game.match.clock - kept.clock)).toBeLessThan(4);
    }
  });

  test('half-time and the end are told on every screen, a draw brings the golden goal', () => {
    const r = room(2);
    r.run(3);
    const seen = r.list.map(() => new Set<string>());
    const g = r.list[0]!.game;
    r.run(200, () => {
      g.match.score = [1, 1];
      r.list.forEach((f, i) => {
        const { status } = f.game.hud();
        seen[i]!.add(status.split(' · ')[0]!).add(f.game['message']);
      });
    });
    for (const s of seen)
      for (const what of [
        '1st half',
        '2nd half',
        'Level! The next goal wins',
        'Golden goal',
      ])
        expect(s).toContain(what);
    for (const f of r.list) {
      expect([...seen[0]!].join()).toMatch(/Half-time/);
      expect(f.game.match.ends).toBe(-1);
      expect(f.game.result()).toBeDefined();
    }
  });

  test('seen from the side: both teams run, shoot, trick and slide with the keys', () => {
    const r = room(2, { view: 'side' });
    r.run(2);
    const [host, guest] = r.list;
    const g = host!.game;
    const you = own(guest!);
    const s = g['dir'](you.team);
    const spot = (f: Friend, a: number, b: number) => {
      const { at } = own(f).who;
      f.game.stage.p(a, b, 0, at);
    };
    // The camera stands on the side without trees: the second team goes left.
    for (const f of r.list) expect(f.game['tv'].side).toBe(-1);
    r.run(1.2, () => {
      clear(r);
      spot(host!, -s * 9, 5);
      spot(guest!, 0, 0);
      g.drop(s * 0.4, 0);
    });
    const from = g.stage.a(you.who.at.x, you.who.at.z) * s;
    guest!.input.down('KeyA');
    r.run(1.2);
    expect(guest!.game['owner']).toBe(you);
    expect(g['owner']?.n).toBe(you.n);
    expect(g.stage.a(you.who.at.x, you.who.at.z) * s).toBeGreaterThan(from + 2);
    // A trick is seen on the other screen.
    guest!.input.down('Space');
    r.run(0.25);
    guest!.input.up('Space');
    expect(g.men[you.n]!.who.motion).toBe(you.who.motion);
    r.run(1);
    guest!.input.down('KeyK');
    r.run(0.55);
    guest!.input.up('KeyK');
    guest!.input.up('KeyA');
    r.run(0.4);
    expect(g.tally.shots).toBe(1);
    r.run(1.5);
    expect(new Set(scores(r)).size).toBe(1);
    // Without the ball K is a slide: it takes the ball from the other one.
    r.run(1, () => {
      clear(r);
      spot(host!, 3 * s, 0);
      spot(guest!, 0, 0);
      g.drop(s * 2.6, 0);
      g['owner'] = g.men[own(host!).n];
    });
    guest!.input.down('KeyA');
    r.run(0.35, () => (g['owner'] = g.men[own(host!).n]));
    tap(guest!, 'KeyK');
    r.run(0.2);
    expect(you.slide).toBeGreaterThan(0);
    expect(g.men[you.n]!.slide).toBeGreaterThan(0);
    guest!.input.up('KeyA');
  });

  test('a friend who holds no key stays where he is, with J he goes for the ball', () => {
    const r = room(2, { view: 'side' });
    r.run(2);
    clear(r);
    const [host, guest] = r.list;
    const g = host!.game;
    g.stage.p(1.5, 2, 0, own(guest!).who.at);
    g.drop(4, 3);
    const from = own(guest!).who.at.clone();
    r.run(1.5);
    expect(own(guest!).who.at.distanceTo(from)).toBeLessThan(0.1);
    clear(r);
    g.drop(4, 3);
    guest!.input.down('KeyJ');
    let least = 9;
    r.run(4, () => {
      least = Math.min(least, g['distance'](g.men[own(guest!).n]!));
    });
    expect(least).toBeLessThan(1);
  });

  for (const view of ['side', 'behind'] as const)
    test(`${view}: nobody on the screen of a guest jumps, and what friends do is seen`, () => {
      // Breath and commentary take chance from here: the same match every time.
      const chance = vi
        .spyOn(Math, 'random')
        .mockImplementation(rng(Number(process.env.CHANCE ?? 5)));
      const r = room(4, { lag: 0.08, uneven: 0.07, fps: 60, view });
      const [host, guest] = r.list;
      const { game } = guest!;
      const { men } = game;
      const was = men.map((m) => m.who.at.clone());
      const ball = shown(guest!).clone();
      const did = new Set<string>(),
        saw = new Set<string>();
      const long = new Map<string, { from: number; now: number }>();
      const steps: number[] = [];
      let most = 0,
        quickest = 0,
        seen = -1,
        c = -1;
      r.run(75, (dt) => {
        for (const f of r.list)
          if (view === 'behind') chase(f, dt);
          else if (Math.floor(r.now() * 2) % 2) f.input.down('KeyJ');
          else f.input.up('KeyJ');
        for (const [f, all] of [
          [host!, did],
          [guest!, saw],
        ] as const)
          for (const m of f.game.men) {
            const { motion, t, waiting } = m.who;
            if (!motion || motion.seconds < 0.5 || waiting) continue;
            // What begins at the very end is still on its way.
            if (m.n === own(guest!).n || (f === host && r.now() > 74)) continue;
            const what = `${m.n} ${MOTION_NAMES.get(motion) ?? '?'}`;
            // Twelve words a second: what a kick cuts off sooner is never told.
            if (f === host) {
              const l = long.get(what);
              const from = l && r.now() - l.now < 0.02 ? l.from : r.now();
              long.set(what, { from, now: r.now() });
              if (t < 0.2 || r.now() - from < 0.1) continue;
            }
            all.add(what);
          }
        if (guest!.last === seen) return;
        const took = guest!.last - seen;
        seen = guest!.last;
        // To the places for a kick-off everybody is put.
        const put = game['c'] !== c;
        c = game['c'];
        men.forEach((m, i) => {
          const d = m.who.at.distanceTo(was[i]!) / took;
          was[i]!.copy(m.who.at);
          // Whoever dived stands up beside his feet, and they go there at once.
          const rises = (game['rose'][i] ?? 0) > game['time'];
          if (put || rises || m === own(guest!)) return;
          steps.push(d);
          most = Math.max(most, d);
        });
        const d = shown(guest!).distanceTo(ball) / took;
        ball.copy(shown(guest!));
        if (!put && game.match.phase === 'play')
          quickest = Math.max(quickest, d);
      });
      steps.sort((a, b) => a - b);
      const nearly = steps[Math.floor(steps.length * 0.995)]!;
      console.log(
        `${view}: men at most ${most.toFixed(1)} m/s, 99.5% under ${nearly.toFixed(1)}, ball ${quickest.toFixed(0)} m/s, ${did.size} motions, not seen: ${[...did].filter((d) => !saw.has(d)).join()}`,
      );
      chance.mockRestore();
      expect(nearly).toBeLessThan(SPRINT * 1.05);
      // Slides and jumps at the ball are quicker than a sprint.
      expect(most).toBeLessThan(view === 'side' ? SPRINT * 1.15 : FAST * 1.02);
      expect(quickest).toBeLessThan(45);
      expect(did.size).toBeGreaterThan(10);
      expect([...did].filter((d) => !saw.has(d))).toEqual([]);
    });

  test('a keeper has caught your shot: the ball stays in his hands, wherever the leader has it', () => {
    const r = room(2, { mode: '5v5' });
    r.run(3);
    const [host, guest] = r.list as [Friend, Friend];
    resume(host.game.match);
    const keeper = host.game.men.find((m) => m.keeper && m.team === 0)!;
    host.game['owner'] = undefined;
    host.game['holder'] = keeper;
    host.game['holding'] = 5;
    r.run(0.6);
    const g = guest.game;
    expect(g['holder']?.n).toBe(keeper.n);
    expect(g['inHand']?.n).toBe(keeper.n);
    // Your own kick still counts here, and on this screen he stands elsewhere.
    g['ownUntil'] = g['time'] + 1;
    const mark = g['ballTrack'].newest!;
    mark.x += 3.2;
    const before = shown(guest).clone();
    const h = [0, 0, -1, keeper.n, -1, 0, 0, 0];
    g['learnBall']({ h } as unknown as Parameters<(typeof g)['learnBall']>[0]);
    let most = 0;
    for (let i = 0; i < 6; i += 1) {
      g.update(1 / 60);
      most = Math.max(most, shown(guest).distanceTo(before));
    }
    expect(most).toBeLessThan(0.6);
  });

  test('V: the other camera for yourself alone, and play goes on', () => {
    const r = room(2, { view: 'side' });
    r.run(3);
    const [host, guest] = r.list;
    const at = own(guest!).who.at.clone();
    guest!.game.otherCamera();
    expect(guest!.game.side).toBe(false);
    expect(host!.game.side).toBe(true);
    expect(
      Math.hypot(guest!.feet[0] - at.x, guest!.feet[2] - at.z),
    ).toBeLessThan(0.05);
    // He looks at the goal that he attacks.
    const { half } = guest!.game.pitch;
    const yaw = guest!.yaw;
    facing(guest!, guest!.game['dir'](1) * half, 0);
    expect(Math.cos(guest!.yaw - yaw)).toBeGreaterThan(0.99);
    r.run(1);
    expect(guest!.game.freeMovement).toBe(true);
    guest!.game.otherCamera();
    r.run(0.5);
    expect(guest!.game.side).toBe(true);
    expect(own(guest!).who.at.distanceTo(at)).toBeLessThan(1);
    for (const f of r.list)
      expect(f.game['keys']().map((k) => k.key)).toContain('V');
    expect(guest!.game.hud().help).toContain('V: camera');
  });

  test('V of the host: only his camera, and the match he leads goes on', () => {
    const r = room(2, { mode: '5v5', view: 'side' });
    r.run(4);
    const [host, guest] = r.list as [Friend, Friend];
    const { clock } = host.game.match;
    host.game.otherCamera();
    r.run(3, (dt) => chase(host, dt));
    expect(host.game.side).toBe(false);
    expect(guest.game.side).toBe(true);
    expect(host.game['leading']).toBe(true);
    expect(guest.game.match.clock).toBeLessThan(clock - 1);
    host.game.otherCamera();
    r.run(1);
    expect(host.game.side).toBe(true);
    host.game.men.forEach((m, i) =>
      expect(
        m.who.at.distanceTo(guest.game.men[i]!.who.at),
        `man ${i}`,
      ).toBeLessThan(1.2),
    );
  });

  for (const view of ['side', 'behind'] as const)
    test(`${view}: a button that is still down after the joy of a goal is no shot, for nobody`, () => {
      // The joy and the slow repeat are only there with a picture.
      const r = room(2, {
        view,
        more: { renderer: { domElement: { height: 720 } } as never },
      });
      for (let i = 0; i < 60; i += 1)
        if (r.list.some((f) => f.game['intro'] || !f.game['started'])) r.run(1);
      r.run(1);
      const [host] = r.list;
      resume(host!.game.match);
      r.run(0.5);
      host!.game['scored'](0);
      for (let i = 0; i < 60; i += 1)
        if (!r.list.every((f) => f.game['party'])) r.run(0.1);
      r.run(0.3);
      expect(r.list.every((f) => f.game['party'])).toBe(true);
      const key = view === 'side' ? 'KeyK' : 'Mouse0';
      for (const f of r.list) f.input.down(key);
      const most = r.list.map(() => 0);
      let after = 0;
      r.run(14, () => {
        if (
          r.list.some((f) => f.game['party'] ?? f.game.match.phase === 'goal')
        )
          return;
        after += 1;
        r.list.forEach((f, i) => {
          const c = view === 'side' ? f.game['power'] : f.game['charger'];
          most[i] = Math.max(most[i]!, c.value);
        });
      });
      expect(after).toBeGreaterThan(60);
      expect(most).toEqual([0, 0]);
    });

  test('the match is what was chosen on the start screen', () => {
    const own_: Record<string, number> = {
      time: 3,
      level: 2,
      view: 1,
      voice: 3,
    };
    const r = room(2, {
      mode: '3v3',
      more: {
        choice: (row) => own_[row],
        teamNames: ['Lions', 'Eagles'],
      },
    });
    r.run(3);
    const [host, guest] = r.list;
    for (const f of r.list) {
      expect(f.game.match.halfSeconds).toBe(600);
      expect(f.game.match.clock).toBeGreaterThan(590);
      expect(f.game.talk.choice).toBe('off');
      expect(f.game.men.every((m) => m.skill === SKILLS.hard)).toBe(true);
    }
    expect(host!.game.hud().score).toMatch(/^Lions \(you\) 0 . 0 Eagles$/);
    expect(guest!.game.hud().score).toMatch(/^Eagles \(you\) 0 . 0 Lions$/);
    // The own rows may change at any moment.
    own_.view = 0;
    own_.voice = 1;
    r.run(0.3);
    for (const f of r.list) {
      expect(f.game.side).toBe(true);
      expect(f.game.talk.choice).toBe('en');
    }
  });

  test('somebody who watches comes in the middle, sees the match as it is and changes nothing', () => {
    const r = room(2, { mode: '5v5', view: 'behind' });
    r.run(20, (dt) => r.list.forEach((f) => chase(f, dt)));
    const w = r.watcher();
    const feet = [...w.feet];
    r.run(2, (dt) => r.list.slice(0, 2).forEach((f) => chase(f, dt)));
    const [host] = r.list;
    const g = host!.game;
    const { half } = g.pitch;
    let far = -99,
      jump = 0,
      c = -1,
      seen = -1;
    const was = w.game.men.map((m) => m.who.at.clone());
    r.run(25, (dt) => {
      r.list.slice(0, 2).forEach((f) => chase(f, dt));
      for (const k of ['KeyW', 'KeyJ', 'KeyK', 'Space']) tap(w, k);
      if (w.last === seen) return;
      const took = w.last - seen;
      seen = w.last;
      const put = w.game['c'] !== c;
      c = w.game['c'];
      w.game.men.forEach((m, i) => {
        const d = m.who.at.distanceTo(was[i]!) / took;
        was[i]!.copy(m.who.at);
        const rises = (w.game['rose'][i] ?? 0) > w.game['time'];
        if (!put && !rises) jump = Math.max(jump, d);
      });
      const eye = w.game['ctx'].camera.position;
      far = Math.max(far, Math.abs(g.stage.a(eye.x, eye.z)) - half);
      expect(g.stage.b(eye.x, eye.z)).toBeLessThan(0);
    });
    expect(far).toBeLessThan(0);
    expect(jump).toBeLessThan(FAST * 1.02);
    expect(w.feet).toEqual(feet);
    expect(w.sent.count).toBe(0);
    r.run(1);
    expect(w.game.match.half).toBe(g.match.half);
    expect(Math.abs(w.game.match.clock - g.match.clock)).toBeLessThan(1);
    // A goal is seen, also when the word of it was lost.
    g['award']('kickin', 0, 0, g.pitch.lines.side);
    r.run(1);
    resume(g.match);
    const goals = w.game.match.score[0];
    g['scored'](0);
    r.run(1);
    expect(w.game.match.score[0]).toBe(goals + 1);
    expect(w.game['goalTime']).toBeGreaterThan(0);
    expect(w.game.hud().score).toMatch(/^Team A \d+ . \d+ Team B$/);
    expect(w.game.hud().help).toContain('You watch');
    r.run(4);
    expect(w.game['c']).toBe(g['c']);
    // V brings him nearer.
    w.game.otherCamera();
    expect(w.game['tv'].near).toBe(1);
    expect(w.game.side).toBe(true);
  });

  test('alone against the computer: two teams of the same size, and he may score', () => {
    const r = room(1, { mode: '3v3' });
    r.run(3);
    const g = r.list[0]!.game;
    for (const t of [0, 1]) {
      const team = g.men.filter((m) => m.team === t);
      expect(team).toHaveLength(3);
      expect(team.filter((m) => m.keeper)).toHaveLength(1);
    }
    expect(own(r.list[0]!).keeper).toBe(false);
    r.run(60, (dt) => chase(r.list[0]!, dt));
    expect(g.tally.shots).toBeGreaterThan(0);
  });

  test('E changes nobody, and the help does not offer it', () => {
    const r = room(2);
    r.run(3);
    for (const f of r.list) {
      const { n } = own(f);
      tap(f, 'KeyE');
      r.run(0.3);
      expect(own(f).n).toBe(n);
      expect(f.game.hud().help).not.toMatch(/change player/);
    }
  });

  for (const ready of [false, true])
    test(`the host leaves while a kick-in ${ready ? 'lies ready' : 'is being fetched'}: play goes on`, () => {
      const r = room(3);
      r.run(3);
      const [host, second] = r.list;
      const g = host!.game;
      g['award']('kickin', 1, 4, g.pitch.lines.side);
      r.run(8, () => {
        if (
          g.match.restart?.kind === 'kickin' &&
          g.match.restart.ready === ready
        )
          host!.gone = true;
      });
      expect(host!.gone).toBe(true);
      r.patch({ host: 'p2' });
      let played = 0;
      r.run(14, (dt) => {
        if (second!.game.match.phase === 'play') played += dt;
      });
      expect(second!.game['leading']).toBe(true);
      expect(played).toBeGreaterThan(1);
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
    r.run(260);
    expect(new Set(scores(r)).size).toBe(1);
    expect(r.list.every((f) => f.game.result())).toBe(true);
  });

  for (const [from, long, led] of [
    [0.2, 3.5, false],
    [0.2, 6, false],
    [13, 3.5, false],
    [13, 4.5, true],
    [13, 6, true],
  ] as const)
    test(`from ${from} s on one picture of the host takes ${long} s: ${led ? 'the guest leads meanwhile' : 'he still leads'}, and after it the guest has news at once`, () => {
      const r = room(2, { lag: 0.02, uneven: 0.03, mode: '5v5', fps: 60 });
      const [host, guest] = r.list as [Friend, Friend];
      r.run(from);
      host.next = r.now() + long;
      let took = false;
      r.run(long + 0.1, () => (took ||= guest.game['leading']));
      expect(took).toBe(led);
      const back = r.now();
      let was = guest.game['ballTrack'].newest?.at;
      let since = back,
        most = 0;
      const gaps: number[] = [];
      r.run(6, () => {
        const { newest } = guest.game['ballTrack'];
        if (newest?.at !== was) {
          most = Math.max(most, r.now() - since);
          since = r.now();
          was = newest?.at;
        }
        guest.game.men.forEach((m, i) => {
          if (m === own(guest)) return;
          const h = host.game.men[i]!.who.at;
          gaps.push(Math.hypot(h.x - m.who.at.x, h.z - m.who.at.z));
        });
      });
      gaps.sort((x, y) => x - y);
      expect(most).toBeLessThan(0.3);
      expect(gaps[Math.floor(gaps.length * 0.95)]).toBeLessThan(0.8);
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
      r.back(guest!);
      r.run(1.5);
      // A goal may fall meanwhile; his own three are gone.
      const goals = host!.game.match.score.join('-');
      expect(scores(r)).toEqual([goals, goals]);
      expect(host!.game.match.score[1]).toBeLessThan(3);
      expect(r.list.map((f) => f.game['leading'])).toEqual([true, false]);
    });

  // What the owner saw on the screen of his friend: leaves before the camera,
  // and a man who ran by himself.
  for (const view of ['side', 'behind'] as const)
    for (const keys of [false, true])
      test(`seen ${view === 'side' ? 'from the side' : 'from behind'}, ${keys ? 'with' : 'without'} keys: no tree before anybody, and nobody runs by himself`, () => {
        const r = room(2, { view, uneven: 0.07 });
        r.run(2);
        const g = r.list[0]!.game;
        const { lines, half } = g.pitch;
        let near = 99,
          out = -9;
        const alone = r.list.map(() => 0);
        const before = r.list.map((f) => own(f).who.at.clone());
        const look = (dt: number) => {
          r.list.forEach((f, i) => {
            const { stage, men, match, ctx } = f.game as unknown as {
              stage: SharedFutsal['stage'];
              men: SharedFutsal['men'];
              match: SharedFutsal['match'];
              ctx: SharedContext;
            };
            const eye = ctx.camera.position;
            for (const [x, z] of outdoor.trunks)
              near = Math.min(near, Math.hypot(eye.x - x!, eye.z - z!));
            const me = own(f);
            const { x, z } = me.who.at;
            out = Math.max(
              out,
              Math.abs(stage.a(x, z)) - half - 4,
              Math.abs(stage.b(x, z)) - lines.side - 2.2,
            );
            const free = men.every(
              (m) =>
                m === me || Math.hypot(m.who.at.x - x, m.who.at.z - z) > 0.8,
            );
            if (match.phase === 'play' && free)
              alone[i]! += Math.hypot(x - before[i]!.x, z - before[i]!.z);
            before[i]!.copy(me.who.at);
            if (keys) {
              const code = ['KeyW', 'KeyA', 'KeyS', 'KeyD'];
              const way = Math.floor(r.now() / 1.4 + i) % 4;
              code.forEach((k, n) =>
                n === way ? f.input.down(k) : f.input.up(k),
              );
              if (view === 'behind') chase(f, dt);
            }
          });
        };
        for (const team of [0, 1] as const)
          for (const [kind, a, b] of [
            ['kickin', 3, lines.side],
            ['corner', lines.end, -lines.side],
            ['corner', -lines.end, lines.side],
            ['clearance', -g['dir'](team) * lines.end, 0],
          ] as const) {
            if (g.match.phase !== 'over') g['award'](kind, team, a, b);
            r.run(5, look);
          }
        expect(near).toBeGreaterThan(5);
        expect(out).toBeLessThan(0);
        if (!keys) for (const way of alone) expect(way).toBeLessThan(0.3);
        r.list.forEach((f) => f.game.dispose());
      });

  test('friends who do nothing: the computer players go for the ball', () => {
    const r = room(2, { mode: '5v5' });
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
    const man = host!.game.men.at(-1)!;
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
    expect(r.list[0]!.game['started']).toBe(true);
    expect(r.list[0]!.game.match.clock).toBeGreaterThan(39);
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
    const kick = { k: 'shot', c: g['c'], to: [1500, 0, 100], v: 1600 };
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
      g: [9, 0, 1, 100, 0, 0, 0, 1, 1],
      b: [0, 0, 0, 0, 0, 0, 0, 0, 0],
      h: [0, 0, -1, -1, -1, 0, 0, 0],
      r: null,
      m: Array.from({ length: 6 }, () => [0, 0, 0, 0, 0, 0, 0, 0]),
      s: [],
      e: [],
    };
    expect(futsalEvent.safeParse(state).success).toBe(true);
    r.tell('p3', guest!, state);
    expect(guest!.game.match.score).toEqual(score);
  });
});

describe('each man alone', () => {
  for (const [what, who, view] of [
    ['even pictures', undefined, 'side'],
    ['the page of the guest stands still now and then', 'p2', 'side'],
    ['the page of the host stands still now and then', 'p1', 'side'],
    ['the page of the guest stands still, from behind', 'p2', 'behind'],
  ] as const)
    test(`${what}: every man is where he is for the host`, () => {
      const r = room(2, {
        lag: 0.02,
        uneven: 0.03,
        mode: '5v5',
        view,
        fps: 30,
      });
      const [host, guest] = r.list as [Friend, Friend];
      let there: [number, number][] = [];
      const each: number[][] = host.game.men.map(() => []);
      let seen = -1,
        pause = 9,
        old = 0;
      r.run(75, (dt) => {
        const now = r.now();
        for (const f of r.list)
          if (view === 'behind') chase(f, dt);
          else {
            const keys = ['KeyW', 'KeyA', 'KeyS', 'KeyD'];
            const k = Math.floor(now / 1.5 + (f === host ? 0 : 1)) % 4;
            keys.forEach((code, i) =>
              i === k ? f.input.down(code) : f.input.up(code),
            );
          }
        // A picture is taken, or the computer is busy: for 0.4 to 1.1 s.
        const f = r.list.find((o) => o.id === who);
        if (f) {
          pause += dt;
          const long = 0.4 + (Math.floor(now / 6) % 4) * 0.23;
          if (now % 6 > 5.99 && pause > 3) {
            pause = 0;
            f.next = now + long;
          }
        }
        const { game } = host;
        there = game.men.map((m) => [m.who.at.x, m.who.at.z]);
        if (!/play|restart/.test(guest.game.match.phase)) return;
        // What a clock beside his page would see: his picture is an old one.
        guest.game.men.forEach((m, i) => {
          const [hx, hz] = there[i]!;
          if (m !== own(guest))
            old = Math.max(old, Math.hypot(hx - m.who.at.x, hz - m.who.at.z));
        });
        if (guest.last === seen) return;
        seen = guest.last;
        guest.game.men.forEach((m, i) => {
          if (m === own(guest)) return;
          const { x, z } = m.who.at;
          const [hx, hz] = there[i]!;
          const gap = Math.hypot(hx - x, hz - z);
          each[i]!.push(gap);
        });
      });
      each.forEach((l, i) => {
        if (!l.length) return;
        l.sort((a, b) => a - b);
        // A sprint of 5.5 m/s, a fifth of a second ago; more while a pause is made good.
        expect(
          l[Math.floor(l.length * 0.95)],
          `man ${i}, 95 % under`,
        ).toBeLessThan(who === 'p1' ? 1 : 0.8);
        expect(l.at(-1), `man ${i}, at most`).toBeLessThan(1.5);
      });
      // Here and not in the game was the gap of 5 m of a test in the browser.
      if (who === 'p2') expect(old).toBeGreaterThan(2);
    }, 400_000);
});
