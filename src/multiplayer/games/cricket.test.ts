import { Vector3 } from 'three';
import { placeField, spotsOf } from '../../minigames/cricket/fields';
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
import { useCricketField } from './cricket-field';
import { useTurnStore } from './order';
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
  /** In no team: only looks on. */
  watching: boolean;
  /** Bats, but does not call for runs. */
  mute?: boolean;
  /** Hits to the friends in the field, not into the gap. */
  feeds?: boolean;
  /** When he has said something, for the last second. */
  said: number[];
  most: number;
  /** Score on the screen after every ball. */
  scores: Map<number, string>;
}
interface Options {
  /** From the match before. */
  kept?: unknown;
  /** Delay of the line, from and to (s). */
  lag?: readonly [number, number];
  seed?: number;
  /** What was chosen on the start screen. */
  rows?: Record<string, number>;
  names?: readonly [string, string];
  /** The computer comes first in its team: it bowls or bats at once. */
  botFirst?: boolean;
}

/** What a person does who has read the help. */
function hands(f: Friend) {
  const { game: g, robot: r } = f;
  if (f.idle) return;
  if (g.asking.step === 'ask')
    r.once('review', g.at, () => r.press(r.now + 0.5, 'KeyE'));
  if (!g.batting) {
    if (g.phase !== 'ready' || g['wait'] > 0) return;
    r.once('choose', g.at, () => {
      r.press(r.now, `Digit${1 + (g.at % 8)}`);
      r.look(...g.viewFor(batPlane(g.ground) - 5, -0.05));
    });
    // Like a person he looks whether the field stands before he holds.
    if (g['wait'] < -0.5 && !g['holdsUp']())
      r.once('bowl', g.at, () => r.charge(r.now + 0.1, 1.9));
    return;
  }
  if (!g['yours']) return;
  if (g.phase === 'ready' || g.phase === 'runup')
    r.once('aim', g.at, () => {
      let aim = 0,
        best = -9;
      for (let d = -80; d <= 80; d += 5) {
        const a = d * DEG;
        const near = Math.min(
          ...g.play.men.map((m) =>
            Math.abs(wrap(Math.atan2(-m.z, g.ground.crease - m.x) - a)),
          ),
        );
        const gap =
          Math.min(near, 0.25) + (reachOf(g.ground, a) > 38 ? 0.1 : 0);
        const m = g.play.men[g.at % 2]!;
        const off = wrap(Math.atan2(-m.z, g.ground.crease - m.x) - a);
        const v = f.feeds ? -Math.abs(off) : gap;
        if (v > best) {
          best = v;
          aim = a;
        }
      }
      r.look(g.yawFor(aim));
    });
  if (g.phase !== 'play') return;
  r.once('hit', g.at, () => r.press(r.now + g.play.moment - g.clock));
  if (f.mute) return;
  if (g.play.phase === 'live' && !g.play.running && g.play.spare() > 0.35)
    r.once('run', `${g.at}:${g.play.legs}`, () => r.press(r.now, 'KeyW'));
}

function room(
  friends: number,
  { lag = [0.06, 0.06], seed, rows, names, botFirst, kept }: Options = {},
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
      all
        .filter((_, i) => i % 2 === 1)
        .sort((a, b) => (botFirst ? +('bot' in b) - +('bot' in a) : 0)),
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

  const joins = (id: string, i: number, watching = false) => {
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
            .filter((f) => !f.watching && !(f.gone || (f.cut && f.id !== id)))
            .map((f) => f.id),
        ),
      nameOf: (m: Member) => ('id' in m ? m.id : 'Computer player'),
      lookOf: (m: Member) => ('id' in m ? DEFAULT_AVATAR : undefined),
      send: (e: unknown) => {
        expect(watching).toBe(false);
        const me = list.find((f) => f.id === id);
        if (me?.cut) return false;
        const parsed = cricketEvent.safeParse(e);
        expect(parsed.error).toBeUndefined();
        const text = JSON.stringify(e);
        if (me) {
          me.said = me.said.filter((t) => t > now - 1);
          me.said.push(now);
          me.most = Math.max(me.most, me.said.length);
        }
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
      ...(kept !== undefined && { kept }),
      watching,
    } satisfies SharedContext;
    robot.now = now;
    const friend: Friend = {
      id,
      robot,
      game: new SharedCricket(ctx),
      asleep: false,
      cut: false,
      gone: false,
      idle: false,
      watching,
      said: [],
      most: 0,
      scores: new Map(),
    };
    list.push(friend);
    return friend;
  };
  for (let i = 1; i <= friends; i += 1) joins(`p${i}`, i);

  return {
    list,
    /** Somebody comes to watch: from now on he hears what is said. */
    watches: () => joins('w', 9, true),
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
          if (sign?.next && f.game.log === '' && friends === 2 && !rows)
            expect(sign.next).toBe('the teams change sides in 12 balls');
          if (phase === 'result' || phase === 'end')
            f.scores.set(
              at,
              match!.innings.map((i) => `${i.side}${scoreOf(i)}`).join(),
            );
          each?.(f);
        }
        if (list.every((f) => f.gone || f.game.result())) return;
        expect(list.length).toBeGreaterThan(0);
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
    // The words may be others than in the game for one, the steps not.
    expect(row('level').options).toHaveLength(Object.keys(LEVELS).length);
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
    expect([...strip].join()).toMatch(
      /CS \(you\) bat first.*CS \(you\) made \d+.*EE bat now/,
    );
    // Both read the same words about it, each with the mark at his own team.
    const [x, y] = [a.game.result()!, b.game.result()!];
    const plain = (s: string) => s.split('. ')[0]!.replace(' (you)', '');
    expect(plain(x.summary)).toBe(plain(y.summary));
    expect(x.summary).toContain('CS (you)');
    expect(x.summary).not.toContain('EE (you)');
    expect(y.summary).toContain('EE (you)');
    expect(plain(x.summary)).toMatch(/^(CS|EE) win|^A tie/);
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

describe('those who watch', () => {
  /** Presses everything, and nothing may come of it. */
  const plays = ({ robot: r }: Friend) =>
    r.once('any', Math.floor(r.now * 2), () => {
      const codes = ['Mouse0', 'Space', 'KeyW', 'KeyE', 'Digit3', 'KeyF'];
      r.press(r.now, codes[Math.floor(r.now * 2) % codes.length]);
    });

  test('one plays both innings alone against the computer, a friend sees all of it', () => {
    const r = room(1, { names: ['CS', 'EE'], seed: 5 });
    const w = r.watches();
    const differ = new Set<string>();
    const watches = watch(differ);
    const seen = { swing: 0, run: 0, throws: 0, bowl: 0 };
    r.run(900, (f) => {
      watches(f);
      if (f !== w) return;
      plays(f);
      const { play, phase, asking } = f.game;
      expect(f.game['yours'] || f.game['decides']).toBe(false);
      expect(asking.step).not.toBe('ask');
      if (phase !== 'play') return;
      seen.swing += Number(Boolean(play.stroke));
      seen.run += Number(play.running);
      seen.throws += Number(play.flying !== 0);
      seen.bowl += Number(play.phase === 'flight');
    });
    const log = same(r);
    expect([...differ]).toEqual([]);
    // Every ball ends on his screen, too, with the same score.
    expect([...r.list[0]!.scores.keys()]).toEqual([...log].map((_, i) => i));
    expect([...w.scores]).toEqual([...r.list[0]!.scores]);
    for (const n of Object.values(seen)) expect(n).toBeGreaterThan(0);
    // Who looks on has no team of his own, and no mark.
    expect(w.game.result()!.summary).toBe(
      r.list[0]!.game.result()!.summary.replaceAll(' (you)', ''),
    );
    r.dispose();
  }, 200_000);

  test('he comes in the middle of a match of four and is with them after some seconds', () => {
    const r = room(4, { seed: 8 });
    r.run(45);
    const w = r.watches();
    r.run(3.5, (f) => f === w && plays(f));
    const { log } = r.list[0]!.game;
    expect(log.length).toBeGreaterThan(1);
    expect(log.length - w.game.log.length).toBeLessThan(2);
    // Nobody waits for him, whatever he does.
    w.asleep = true;
    r.run(20);
    w.asleep = false;
    const differ = new Set<string>();
    r.run(40, watch(differ));
    const at = r.list.map((f) => f.game.at);
    expect(Math.max(...at) - Math.min(...at)).toBeLessThan(2);
    expect([...differ]).toEqual([]);
    r.dispose();
  }, 200_000);
});

describe('a friend comes in during the match', () => {
  test('the balls so far count, and all play it to the end together', () => {
    const before = room(3, { seed: 8 });
    before.run(60);
    const g = before.list[0]!.game;
    const kept = g.carriesOn(true) as { log: string };
    expect(kept.log.length).toBeGreaterThan(1);
    before.dispose();
    const r = room(4, { seed: 8, kept });
    expect(r.list.map((f) => f.game.log)).toEqual(
      Array.from({ length: 4 }, () => kept.log),
    );
    expect(r.list[0]!.game.at).toBe(kept.log.length);
    r.run(900);
    expect(same(r).startsWith(kept.log)).toBe(true);
    r.dispose();
  }, 200_000);
  test('nobody is interrupted in the middle of a ball', () => {
    const r = room(2, { seed: 8 });
    let asked = 0;
    r.run(40, ({ game }) => {
      if (game.phase !== 'play' && game.phase !== 'runup') return;
      if (game.log.length > game.at) return;
      asked += 1;
      expect(game.carriesOn(false)).toBeUndefined();
    });
    expect(asked).toBeGreaterThan(0);
    r.dispose();
  }, 200_000);
  test('a quick call is seen on every screen', () => {
    const r = room(4, { seed: 8 });
    r.run(3);
    r.list[2]!.game['shouts'].press('watch');
    r.run(0.3);
    for (const f of r.list) expect(f.game['shouts'].of('p3')).toBe('Careful!');
    r.dispose();
  }, 200_000);
});

describe('who does what', () => {
  /** Everybody is through the walk and the first ball is up. */
  const ready = (r: Room) => {
    for (let i = 0; i < 60; i += 1) {
      const { phase, taking } = r.list[0]!.game;
      if (phase === 'ready' && !taking) return;
      r.run(0.25);
    }
  };
  const rolesNow = (r: Room) =>
    r.list.map((f) => {
      const g = f.game;
      const k = g['myMan'];
      return g['yours']
        ? 'bat'
        : g.youRun
          ? 'run'
          : k === undefined
            ? 'wait'
            : k === g.play.bowler
              ? 'bowl'
              : k === g.play.keeper
                ? 'keep'
                : 'field';
    });

  test('2, 4, 6 and 8 friends: one bats, one runs, the others wait; one bowls, the others field', () => {
    for (const [n, want] of [
      [2, 'bat bowl'],
      [4, 'bat bowl field run'],
      [6, 'bat bowl field field run wait'],
      [8, 'bat bowl field field field run wait wait'],
    ] as const) {
      const r = room(n);
      ready(r);
      expect(rolesNow(r).sort().join(' ')).toBe(want);
      r.dispose();
    }
  }, 60_000);

  test('a friend keeps wicket when he asks for it, and all see him there', () => {
    const r = room(6);
    ready(r);
    const at = rolesNow(r).lastIndexOf('field');
    const f = r.list[at]!;
    const own = f.game['seatOfYou']!;
    f.game.wish(own[1], 'keep');
    r.run(0.3);
    expect(rolesNow(r)[at]).toBe('keep');
    for (const { game: g } of r.list) {
      const who = g['figures'][own[0]][own[1]]!;
      expect(g.bodies.men[g.play.keeper]).toBe(who);
      expect(g.bodies.keeper.root.visible).toBe(false);
      expect(new Set(g.bodies.men).size).toBe(7);
      // With pads and gloves, but without bat and helmet.
      expect(g.bodies.kit.get(who)!.map((o) => o.visible)).toEqual([
        false,
        false,
        true,
        true,
        true,
        true,
      ]);
    }
    // Somebody who comes later hears of it.
    const w = r.watches();
    r.run(14);
    expect(w.game['wishes'][own[0]][own[1]]).toBe('keep');
    f.game.wish(own[1], 'field');
    r.run(8);
    expect(rolesNow(r)[at]).not.toBe('keep');
    r.dispose();
  }, 60_000);

  test('only the captain says who bats and bowls; he hears who wants to', () => {
    const r = room(6);
    r.patch({ captains: ['p1', 'p2'] });
    ready(r);
    const captain = r.list[0]!,
      asks = r.list[4]!;
    const [team, place] = asks.game['seatOfYou']!;
    const role = captain.game.weBat ? 'bat' : 'bowl';
    asks.game.wish(place, role);
    r.run(0.2);
    expect(useTurnStore.getState().wanted).toBeUndefined();
    expect(captain.game['request']).toMatchObject({ who: place, role });
    expect(r.list[1]!.game['request']).toBeUndefined();
    captain.robot.press(captain.robot.now + 0.05, 'KeyE');
    r.run(0.3);
    expect(useTurnStore.getState().wanted).toBe(place);
    useTurnStore.setState({ wanted: undefined });
    // Nobody speaks for the other team, and only the captain for his own.
    const other = r.list[1]!.game;
    r.tell('p1', r.list[1]!, { k: 'wish', who: 7, role: 'keep' });
    r.tell('p5', r.list[1]!, { k: 'wish', who: 0, role: 'run' });
    expect(other['wishes'][team][0] ?? undefined).toBeUndefined();
    r.dispose();
  }, 60_000);

  test('the map and the list of roles beside the match', () => {
    const r = room(6);
    ready(r);
    const at = rolesNow(r).indexOf('field');
    const f = r.list[at]!;
    // All friends share one computer here, but the screen is only his.
    for (const o of r.list)
      if (o !== f) (o.game as unknown as { desk(): void }).desk = () => {};
    f.game['drawn'] = '';
    const { game: g, robot } = f;
    const store = useCricketField;
    const k = g['myMan']!;
    robot.press(robot.now + 0.05, 'KeyF');
    r.run(0.4);
    expect(store.getState().open).toBe('map');
    const { places, layouts, roles, mayDecide } = store.getState();
    expect(places).toHaveLength(7);
    expect(places.filter((p) => p.mine)).toEqual([
      expect.objectContaining({ id: f.id, bot: false }),
    ]);
    expect(places.filter((p) => !p.bot)).toHaveLength(3);
    expect(layouts.length).toBeGreaterThan(2);
    expect(roles).toHaveLength(3);
    expect(mayDecide).toBe(g['leads'](f.id, g['seatOfYou']![0]));
    // A place on the map: everybody sees him go there.
    const old = { ...g.play.men[k]! };
    store.setState({ wantPlace: { x: old.x - 3, z: old.z * 0.9 } });
    r.run(0.4);
    expect(store.getState().wantPlace).toBeUndefined();
    for (const o of r.list) {
      expect(o.game.play.men[k]!.x).toBeCloseTo(old.x - 3, 0);
      expect(o.game.play.men[k]!.z).toBeCloseTo(old.z * 0.9, 0);
    }
    store.setState({ wantLayout: 'defend' });
    r.run(0.4);
    expect(store.getState().layout).toBe('defend');
    const deep = placeField(g.ground, spotsOf('defend', g.ground))[k]!;
    expect(r.list[(at + 1) % 6]!.game.play.men[k]!.x).toBeCloseTo(deep[0], 0);
    // And the other screen.
    robot.press(robot.now + 0.05, 'KeyL');
    r.run(0.3);
    expect(store.getState().open).toBe('roles');
    store.setState({ wantRole: { id: f.id, role: 'keep' } });
    r.run(0.5);
    expect(rolesNow(r)[at]).toBe('keep');
    // The ball comes: nothing lies over the picture any more.
    r.run(12);
    expect(g.at + g.log.length).toBeGreaterThan(0);
    expect(store.getState().open).toBeUndefined();
    r.dispose();
    expect(store.getState().places).toEqual([]);
  }, 100_000);

  /**
   * Four friends; the batter calls and the one who runs says nothing, or only
   * the one who runs decides. Gives back how long after a call they ran (s).
   */
  const calls = (who: 'batter' | 'runner') => {
    const r = room(4, { seed: 12 });
    const differ = new Set<string>();
    const watches = watch(differ);
    const after: number[] = [];
    const said = new Map<string, number>();
    r.run(80, (f) => {
      const { game: g, robot } = f;
      watches(f);
      f.mute = who === 'runner' && g['yours'];
      if (g.phase !== 'play' || g.play.phase !== 'live') return;
      const { play } = g;
      const leg = `${g.at}:${play.legs}`;
      if (who === 'runner' && g.youRun && !play.running && play.spare() > 0.5)
        robot.once('go', leg, () => robot.press(robot.now, 'KeyW'));
      if (!g['yours']) return;
      // On the computer that decides this ball.
      if (g['shout'] && !said.has(leg)) said.set(leg, g['shout'].t);
      if (play.running)
        robot.once('runs', leg, () =>
          after.push(play.t - (said.get(leg) ?? play.t)),
        );
    });
    expect([...differ]).toEqual([]);
    r.dispose();
    return after;
  };
  test('the friend at the other end decides about the runs', () => {
    const ran = calls('runner');
    expect(ran.length).toBeGreaterThan(1);
    // Nobody called, he went.
    expect(Math.max(...ran)).toBe(0);
  }, 200_000);
  test('he says nothing: after a moment they do what the batter has called', () => {
    const ran = calls('batter');
    expect(ran.length).toBeGreaterThan(1);
    for (const s of ran) {
      expect(s).toBeGreaterThan(0.65);
      expect(s).toBeLessThan(0.9);
    }
  }, 200_000);
});

describe('what a critic has found', () => {
  const ready = (r: Room) => {
    for (let i = 0; i < 80; i += 1) {
      const { phase, taking } = r.list[0]!.game;
      if (phase === 'ready' && !taking) return;
      r.run(0.25);
    }
  };
  /** The friends of a team, in its order. */
  const team = (r: Room, side: 0 | 1) =>
    r
      .match()
      .teams[side].map((m) => r.list.find((f) => 'id' in m && m.id === f.id)!);
  const bats = (r: Room) => r.list[0]!.game['roles'].side;

  test('the one who runs asks to wait: the next friend runs, on all screens', () => {
    const r = room(6);
    ready(r);
    const side = bats(r);
    const runs = r.list.find((f) => f.game.youRun)!;
    runs.game.wish(runs.game['seatOfYou']![1], 'wait');
    r.run(0.4);
    expect(runs.game.youRun).toBe(false);
    expect(team(r, side).filter((f) => f.game.youRun)).toHaveLength(1);
    expect(new Set(r.list.map((f) => f.game['runner'])).size).toBe(1);
    r.dispose();
  }, 60_000);

  test('batter and bowler ask for another part: the captain hears who comes in', () => {
    const r = room(6);
    r.patch({ captains: ['p1', 'p2'] });
    ready(r);
    for (const side of [0, 1] as const) {
      const { roles } = r.list[0]!.game;
      const first = side === roles.side ? roles.bat : roles.bowl;
      const men = team(r, side);
      const captain = men[0]!,
        who = men[first]!;
      useTurnStore.setState({ wanted: undefined });
      who.game.wish(first, side === roles.side ? 'run' : 'keep');
      r.run(0.3);
      const wanted =
        captain === who
          ? useTurnStore.getState().wanted
          : captain.game['request']?.who;
      expect(wanted).toBeDefined();
      expect(wanted).not.toBe(first);
    }
    useTurnStore.setState({ wanted: undefined });
    r.dispose();
  }, 60_000);

  test('an E from long ago is no yes, and nobody is put in to bowl who wanted to bat', () => {
    const r = room(4);
    r.patch({ captains: ['p1', 'p2'] });
    ready(r);
    const captain = r.list[0]!,
      asks = r.list[2]!;
    captain.robot.press(captain.robot.now + 0.05, 'KeyE');
    r.run(1);
    const role = captain.game.weBat ? 'bat' : 'bowl';
    const free = captain.game['roles'][role] === 1 ? 0 : 1;
    const from = free ? asks : captain;
    useTurnStore.setState({ wanted: undefined });
    // It is the captain's own computer that gets the wish.
    r.tell('p3', captain, { k: 'wish', who: 1, role });
    if (from === asks) {
      expect(captain.game['request']).toBeDefined();
      r.run(0.2);
      expect(useTurnStore.getState().wanted).toBeUndefined();
    }
    // The teams change: the old wish is worth nothing any more.
    useTurnStore.setState({ wanted: 1 });
    captain.game['request'] = { who: 1, role, until: 9999 };
    for (const f of r.list) f.game.log = '111111111111';
    r.run(0.3);
    expect(captain.game.weBat).toBe(role === 'bowl');
    expect(captain.game['request']).toBeUndefined();
    expect(useTurnStore.getState().wanted).toBeUndefined();
    r.dispose();
  }, 60_000);

  test('a wish without a line counts for nobody', () => {
    const r = room(4);
    ready(r);
    const f = r.list.find((x) => {
      const k = x.game['myMan'];
      return k !== undefined && k < x.game.play.keeper;
    })!;
    const [side, place] = f.game['seatOfYou']!;
    f.cut = true;
    f.game.wish(place, 'keep');
    expect(f.game['wishes'][side][place] ?? undefined).toBeUndefined();
    r.dispose();
  }, 60_000);

  test('old keys do nothing in another part: F opens no map, numbers choose no ball', () => {
    const r = room(4);
    ready(r);
    for (const f of r.list)
      if (f.game['youBowl'] === false) f.game['ctx'].input.down('Digit7');
    const bowler = r.list.find((f) => f.game['youBowl'])!;
    r.run(0.1);
    bowler.game.phase = 'result';
    bowler.robot.press(bowler.robot.now + 0.02, 'KeyF');
    bowler.game['wait'] = 9;
    r.run(0.3);
    expect(bowler.game['ctx'].input.consume('tackle')).toBe(false);
    for (const f of r.list) f.game.log = '111111111111';
    r.run(0.3);
    const next = r.list.find((f) => f.game['youBowl'])!;
    expect(next).not.toBe(bowler);
    expect(next.game['ctx'].input.consume('choice7')).toBe(false);
    r.dispose();
  }, 60_000);

  test('nobody of the computer stands in a friend', () => {
    const r = room(6);
    ready(r);
    const { game: g } = r.list[0]!;
    const k = r.list.find((f) => {
      const n = f.game['myMan'];
      return n !== undefined && n < g.play.keeper;
    })!;
    const man = k.game['myMan']!;
    // Where a man of the computer stands in the deep field.
    const deep = placeField(g.ground, spotsOf('defend', g.ground));
    const other = deep.findIndex((_, i) => i > 1 && i !== man);
    for (const f of r.list) f.idle = true;
    const at = deep[other]!;
    for (const f of r.list) {
      f.game['stands'].set(k.id, [at[0], at[1]]);
      f.game['given'] = spotsOf('defend', g.ground).map(([d, m]) => [d, m]);
      f.game.play = f.game['newPlay']();
    }
    for (const { game } of r.list) {
      const { men } = game.play;
      expect(men[man]!.x).toBeCloseTo(at[0], 1);
      const near = men
        .slice(0, game.play.keeper)
        .filter((_, i) => i !== man)
        .map((m) => Math.hypot(m.x - men[man]!.x, m.z - men[man]!.z));
      expect(Math.min(...near)).toBeGreaterThan(1.5);
    }
    r.dispose();
  }, 60_000);

  test('the sign: one short line with your own part, less while the ball is in play', () => {
    useTurnStore.setState({ wanted: undefined });
    const r = room(8);
    ready(r);
    const signs = () => r.list.map((f) => f.game.turnSign()!);
    const lines = signs().map((s) => s.now);
    const count = (what: RegExp) => lines.filter((l) => what.test(l)).length;
    expect(count(/^You wait$/)).toBe(2);
    expect(lines.filter((l) => /^You field$/.test(l))).toHaveLength(3);
    expect(lines.filter((l) => /^You run$/.test(l))).toHaveLength(1);
    expect(lines.filter((l) => /^You bowl$/.test(l))).toHaveLength(1);
    expect(lines.filter((l) => /^You bat$/.test(l))).toHaveLength(1);
    const fields = r.list.filter((_, i) => lines[i] === 'You field');
    for (const f of fields) expect(f.game.turnSign()!.you).toBeUndefined();
    for (let i = 0; i < 200 && r.list[0]!.game.phase !== 'play'; i += 1)
      r.run(0.1);
    expect(r.list[0]!.game.phase).toBe('play');
    for (const f of r.list)
      if (f.game.phase === 'play') {
        expect(f.game.turnSign()!.next).toBeUndefined();
        expect(f.game.turnSign()!.pick).toBeUndefined();
      }
    r.dispose();
  }, 60_000);

  test('eight friends, four of them run after the ball: the room takes all their words', () => {
    const r = room(8, { seed: 21, lag: [0.03, 0.09] });
    for (const f of r.list) f.feeds = true;
    r.run(70, (f) => {
      const { game: g, robot } = f;
      if (g['myMan'] === undefined) return;
      if (g.phase === 'play' && g.play.phase === 'live')
        robot.walk(Math.sin(g.at + g.play.t) > 0 ? 1 : -1, 0, true);
      else robot.walk();
    });
    expect(r.list[0]!.game.log.length).toBeGreaterThan(2);
    // The server lets 30 a second through, and the steps of the walk come on top.
    expect(Math.max(...r.list.map((f) => f.most))).toBeLessThan(18);
    r.dispose();
  }, 240_000);

  test('wild matches: roles, walks, calls, holes in the line and friends who go', () => {
    for (const [n, seed] of [
      [4, 1],
      [6, 2],
      [8, 3],
    ] as const) {
      const r = room(n, { seed, lag: [0.03, 0.35] });
      r.patch({ captains: ['p1', 'p2'] });
      const random = rng(seed * 97);
      const pick = <T>(list: readonly T[]) =>
        list[Math.floor(random() * list.length)]!;
      const differ = new Set<string>();
      const watches = watch(differ);
      const each = (f: Friend) => {
        watches(f);
        const { game: g, robot } = f;
        if (g['myMan'] !== undefined && !g['youBowl'])
          robot.once('go', Math.floor(robot.now * 2), () => {
            if (random() < 0.5)
              robot.walk(pick([-1, 0, 1]), pick([-1, 0, 1]), true);
            if (g.phase === 'play')
              robot.press(robot.now, pick(['Mouse0', 'Digit1', 'Digit2']));
          });
        else robot.walk();
        if (g.youRun && g.phase === 'play')
          robot.once('call', Math.floor(robot.now * 3), () => {
            if (random() < 0.3) robot.press(robot.now, pick(['KeyW', 'KeyS']));
          });
      };
      let left = 0,
        known = 0,
        since = 0;
      for (let k = 0; k < 400; k += 1) {
        r.run(1.5, each);
        const here = r.list.filter((f) => !f.gone);
        if (here.every((f) => f.game.result())) break;
        const log = Math.max(...here.map((f) => f.game.log.length));
        if (log > known || here.some((f) => f.game.phase === 'end'))
          [known, since] = [log, r.now()];
        expect(
          r.now() - since,
          `${n}/${seed} stands still at ball ${log}: ${here.map((f) => `${f.id} ${f.game.phase} ${f.game.at}`).join(', ')}`,
        ).toBeLessThan(60);
        for (const f of here) f.cut = false;
        const f = pick(here);
        const what = random();
        const seat = f.game['seatOfYou'];
        if (what < 0.12) f.cut = true;
        else if (what < 0.4 && seat)
          f.game.wish(
            seat[1],
            pick(['bat', 'run', 'wait', 'bowl', 'field', 'keep'] as const),
          );
        else if (what < 0.5) {
          const sign = f.game.turnSign();
          if (sign?.pick?.open)
            r.patch({
              picks: [
                ...(r.match().picks ?? []),
                { ...sign.pick.order, who: Math.floor(random() * (n / 2)) },
              ],
            });
        } else if (what > 0.985 && left < n - 2) {
          left += 1;
          f.gone = true;
          r.patch({
            teams: withoutPlayer(r.match().teams, f.id, 'two'),
            host:
              r.match().host === f.id
                ? here.find((x) => x !== f)!.id
                : r.match().host,
          });
        }
      }
      const log = same(r);
      console.info(
        `${n}/${seed}: ${log.length} balls, ${left} left, ${differ.size} corrected, ${Math.round(r.now())} s`,
      );
      r.dispose();
    }
  }, 900_000);
});

describe('the bench and the camera', () => {
  test('who waits sits outside the rope and sees the match as on television', () => {
    const r = room(6, { seed: 3 });
    // Past the walk and the first balls.
    r.run(40);
    const { ground } = r.list[0]!.game;
    const waits = r.list.find(({ game: g }) => g.tv)!;
    expect(r.list.filter((f) => f.game.tv)).toHaveLength(1);
    expect(waits.game['yours'] || waits.game.youRun).toBe(false);
    for (const { game: g } of r.list) {
      const [who] = [...g['waiting']];
      expect(g['waiting'].size).toBe(1);
      expect(who!.root.visible).toBe(true);
      const a = g.stage.a(who!.at.x, who!.at.z),
        b = g.stage.b(who!.at.x, who!.at.z);
      const [seat] = g['seating'];
      expect(Math.hypot(a - seat!.a, b - seat!.b)).toBeLessThan(0.3);
      const angle = Math.atan2(-b, ground.crease - a);
      const far = Math.hypot(ground.crease - a, b);
      expect(far).toBeGreaterThan(reachOf(ground, angle) + 0.5);
    }
    r.dispose();
  }, 300_000);

  test('the next batter runs in from the bench, nobody jumps', () => {
    const r = room(6, { seed: 3 });
    const far = jumps(r, 75);
    // Three bat in turn: somebody has come in by now.
    expect(r.list[0]!.game.at).toBeGreaterThan(4);
    expect(far).toEqual([]);
    r.dispose();
  }, 300_000);

  test('at the end the view is level again: the camera does not go under the player', () => {
    for (const friends of [1, 2]) {
      const r = room(friends);
      r.run(3);
      const { robot, game } = r.list[0]!;
      const { player } = robot.context(venue);
      // The mouse goes on turning the view of the walking player in a match.
      robot.look(1, 1.2);
      r.run(0.5);
      expect(player.pitch()).toBeGreaterThan(1);
      const yaw = player.yaw();
      game.dispose();
      expect(player.pitch()).toBe(0);
      expect(player.yaw()).toBeCloseTo(yaw, 5);
    }
  });
});

describe('your own man in the field', () => {
  const sign = (n: number) => (Math.abs(n) > 0.4 ? Math.sign(n) : 0);
  /** Runs where the ball goes, and clicks when it is there. */
  function chases(f: Friend, click = true) {
    const { game: g, robot } = f;
    const k = g['myMan'];
    const { play } = g;
    if (k === undefined || g.batting === false) return;
    if (g.phase !== 'play' || play.phase !== 'live') return robot.walk();
    if (play.holder === k || g['claims']) {
      robot.walk();
      if (click)
        robot.once('throw', g.at, () => robot.press(robot.now + 0.1, 'Digit2'));
      return;
    }
    const { x, z } = g.whereIs(k);
    // Not behind it but to where it will be, as everybody does.
    const { ball } = play;
    const soon = Math.min(1.5, Math.hypot(ball.x - x, ball.z - z) / 7);
    const [tx, tz] = play.lands ?? [
      ball.x + ball.vx * soon * 0.8,
      ball.z + ball.vz * soon * 0.8,
    ];
    const { u, v } = g.stage.court;
    const cam = g.ctx.camera.getWorldDirection(new Vector3());
    const a = cam.x * u[0] + cam.z * u[1],
      b = cam.x * v[0] + cam.z * v[1];
    const l = Math.hypot(a, b);
    const ahead = ((tx - x) * a + (tz - z) * b) / l,
      turn = Math.sign(u[0] * v[1] - u[1] * v[0]);
    const right = ((-(tx - x) * b + (tz - z) * a) / l) * turn;
    robot.walk(sign(ahead), sign(right), true);
    const near = Math.hypot(play.ball.x - x, play.ball.z - z);
    if (click && near < 1.5 && play.ball.y < 2.3)
      robot.once('grab', `${g.at} ${Math.floor(play.t * 3)}`, () =>
        robot.press(robot.now),
      );
  }

  test('runs, picks up and throws; everybody sees the same ball', () => {
    const r = room(6, { seed: 21, lag: [0.06, 0.12] });
    const differ = new Set<string>();
    const watches = watch(differ);
    const did = { go: 0, take: 0, throw: 0 };
    // Hit to where somebody stands, or there is nothing to pick up.
    for (const f of r.list) f.feeds = true;
    r.run(110, (f) => {
      watches(f);
      chases(f);
      const { play, at, phase } = f.game;
      if (phase !== 'result' || f !== r.list[0]) return;
      f.robot.once('count', at, () => {
        for (const i of play.inputs) if (i.do in did) did[i.do as 'go'] += 1;
      });
    });
    expect([...differ]).toEqual([]);
    expect(did.go).toBeGreaterThan(20);
    expect(did.take).toBeGreaterThan(1);
    expect(did.throw).toBeGreaterThan(0);
    r.dispose();
  }, 240_000);

  test('he runs and never clicks: the game goes on without him', () => {
    const r = room(6, { seed: 21 });
    r.run(80, (f) => chases(f, false));
    expect(r.list[0]!.game.log.length).toBeGreaterThan(3);
    r.dispose();
  }, 240_000);

  test('his figure moves at once on his own screen, and stays under his feet', () => {
    const r = room(6, { seed: 21, lag: [0.15, 0.2] });
    let most = 0,
      ran = 0;
    const was = new Map<string, { x: number; z: number; t: number }>();
    r.run(60, (f) => {
      chases(f);
      const { game: g } = f;
      const k = g['myMan'];
      if (k === undefined || !g['me'] || g.phase !== 'play') {
        was.delete(f.id);
        return;
      }
      const who = g.bodies.men[k]!;
      const at = { x: who.at.x, z: who.at.z, t: f.robot.now };
      const old = was.get(f.id);
      was.set(f.id, at);
      if (!old || at.t === old.t) return;
      ran += 1;
      const d = Math.hypot(at.x - old.x, at.z - old.z);
      most = Math.max(most, d - 0.12 - 12 * (at.t - old.t));
    });
    expect(ran).toBeGreaterThan(50);
    // Never further than a sprint can bring him.
    expect(most).toBe(0);
    r.dispose();
  }, 240_000);
});

describe('the field is locked before the run-up', () => {
  /** Where the field has everybody, on this screen. */
  const homes = (g: SharedCricket) =>
    g.play.men.map((m) => m.home.map((n) => Math.round(n * 10) / 10));
  /**
   * From the first step until the ball is dead nobody gets another place and
   * nobody still walks to his own; gives back the places by ball and friend.
   */
  function locks(r: Room) {
    const seen = new Map<string, Map<string, string>>();
    const wrong: string[] = [];
    const each = ({ id, game: g }: Friend) => {
      // He has stopped on the way: the next run-up is a new one.
      if (g.phase === 'ready') seen.get(`${g.at}`)?.delete(id);
      if (g.phase !== 'runup' && g.phase !== 'play') return;
      const key = `${g.at}`;
      const all = seen.get(key) ?? new Map<string, string>();
      seen.set(key, all);
      const now = JSON.stringify([homes(g), g['keep'] ?? null]);
      const was = all.get(id);
      if (was === undefined) {
        all.set(id, now);
        if (!g.bodies.settled) wrong.push(`${id} ${key}: still walking`);
      } else if (was !== now) {
        all.set(id, now);
        wrong.push(`${id} ${key} ${g.phase}: ${was} is now ${now}`);
      }
    };
    const differ = () =>
      [...seen].filter(([, all]) => new Set(all.values()).size > 1);
    return { each, wrong, differ, seen, r };
  }

  // The host bowls first with one seed, his guest with the other.
  test.each([
    ['the host', 5],
    ['a guest', 6],
  ] as const)(
    '%s changes the field for every ball: all see it before he runs in',
    (who, seed) => {
      const r = room(2, { seed, lag: [0.05, 0.3] });
      const l = locks(r);
      const bowler = r.list[who === 'the host' ? 0 : 1]!;
      const early = new Map<number, string>();
      r.run(110, (f) => {
        l.each(f);
        const { game: g, robot } = f;
        if (f !== bowler || !g['youBowl']) return;
        if (g.phase === 'ready' && !g.taking)
          robot.once('nine', g.at, () => robot.press(robot.now, 'Digit9'));
        // And in the middle of the run-up, when it is too late.
        if (g.phase === 'runup')
          robot.once('late', g.at, () => {
            early.set(g.at, g['field']);
            robot.press(robot.now, 'Digit9');
          });
        if (g.phase === 'play' && early.has(g.at))
          expect(g['field']).toBe(early.get(g.at));
      });
      expect(bowler.game.at).toBeGreaterThan(3);
      expect(early.size).toBeGreaterThan(2);
      expect(l.wrong).toEqual([]);
      expect(l.differ()).toEqual([]);
      r.dispose();
    },
    200_000,
  );

  test('friends who still walk when he runs in: their late words are for the next ball', () => {
    const r = room(6, { seed: 5, lag: [0.1, 0.4] });
    const l = locks(r);
    r.run(90, (f) => {
      l.each(f);
      const { game: g, robot } = f;
      const k = g['myMan'];
      // Always on the move before the ball, up to the last moment.
      if (k !== undefined && k < g.play.keeper && g.phase === 'ready')
        robot.walk(Math.sin(robot.now) > 0 ? 1 : -1, 1);
      else robot.walk();
    });
    expect(r.list[0]!.game.at).toBeGreaterThan(3);
    expect(l.wrong).toEqual([]);
    expect(l.differ()).toEqual([]);
    r.dispose();
  }, 240_000);

  test('a late word in the middle of the run-up moves nobody and changes no keeper', () => {
    const r = room(6, { seed: 5 });
    const l = locks(r);
    const said = new Set<string>();
    r.run(60, (f) => {
      const { game: g } = f;
      l.each(f);
      if (g.phase !== 'runup' && g.phase !== 'play') return;
      const key = `${f.id} ${g.at} ${g.phase}`;
      if (said.has(key)) return;
      said.add(key);
      const who = r.list.find((x) => {
        const k = x.game['myMan'];
        return x !== f && k !== undefined && k < g.play.keeper;
      });
      if (!who) return;
      r.tell(who.id, f, { k: 'stand', at: [-20, 8] });
      r.tell(who.id, f, {
        k: 'wish',
        who: who.game['seatOfYou']![1],
        role: 'keep',
      });
    });
    expect(said.size).toBeGreaterThan(12);
    expect(l.wrong).toEqual([]);
    r.dispose();
  }, 240_000);

  test('the computer bowls: its field stands before it runs in, too', () => {
    // Its team bowls first and it has the first over, whatever happens in the
    // match: nothing here depends on how long somebody stays in.
    const r = room(3, { seed: 80, lag: [0.05, 0.3], botFirst: true });
    const l = locks(r);
    const balls = new Set<number>();
    r.run(45, (f) => {
      l.each(f);
      if (f.game.phase === 'runup' && 'bot' in f.game['roles'].bowler)
        balls.add(f.game.at);
    });
    expect(balls.size).toBeGreaterThan(2);
    expect(l.wrong).toEqual([]);
    expect(l.differ()).toEqual([]);
    r.dispose();
  }, 240_000);

  test('the bowler waits for a friend at his map, but not longer than his time', () => {
    const r = room(6, { seed: 5 });
    for (let i = 0; i < 400; i += 1) {
      const { phase, taking } = r.list[0]!.game;
      if (phase === 'ready' && !taking) break;
      r.run(0.1);
    }
    const b = r.list.find((f) => f.game['youBowl'])!;
    const f = r.list.find((x) => {
      const k = x.game['myMan'];
      return k !== undefined && k < x.game.play.keeper;
    })!;
    for (const o of r.list)
      if (o !== b) r.tell(f.id, o, { k: 'sets', b: 0, on: true });
    r.tell(f.id, b, { k: 'sets', b: 0, on: true });
    r.run(6);
    expect(b.game.phase).toBe('ready');
    expect(b.game['word']).toBe(`${f.id} still chooses a place…`);
    // Everybody sees the same time.
    const left = r.list.map((x) => x.game['clockFor']!.left);
    expect(Math.max(...left) - Math.min(...left)).toBeLessThan(0.3);
    r.run(Math.max(...left) + 1.5);
    expect(b.game.phase).not.toBe('ready');
    r.dispose();
  }, 60_000);

  test('nobody clicks: at zero the ball is bowled, and the host has the clock', () => {
    const r = room(2, { seed: 6 });
    const bowler = r.list[1]!;
    bowler.idle = true;
    let fair = 0;
    const most = new Map<number, number>();
    r.run(100, ({ game: g }) => {
      if (g !== bowler.game || !g['youBowl']) return;
      const left = g['clockFor']?.left;
      if (left !== undefined)
        most.set(g.at, Math.max(most.get(g.at) ?? 0, left));
      if (g.phase === 'play' && !g.play.setup.delivery.noball) fair += 1;
      if (g.phase === 'play') expect(g.play.setup.delivery.noball).toBe(false);
    });
    expect(fair).toBeGreaterThan(10);
    expect(most.get(0)).toBeGreaterThan(18);
    expect(most.get(1)).toBeLessThanOrEqual(8.1);
    r.dispose();
  }, 200_000);
});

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
    }, 300_000);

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
  }, 300_000);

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
    }, 300_000);

  test('the computer bowls for whoever has left only when its field stands', () => {
    // Else the ball is over at the batter's while they still walk here, and
    // this page never shows it.
    const r = room(3, { seed: 79 });
    const host = r.list[0]!;
    while (host.game.at < 2 || host.game.phase !== 'play') r.run(0.05);
    const from = host.game.at;
    host.gone = true;
    r.patch({
      host: 'p2',
      teams: withoutPlayer(r.match().teams, 'p1', 'two'),
    });
    const told = new Map<string, number>();
    let most = 0,
      balls = 0;
    r.run(900, ({ id, game: g }) => {
      if (id !== 'p2' || !bot(g, 'bowler') || g.log.length !== g.at) return;
      const key = String(g.at);
      if (g.phase === 'ready' && g['deliveries'].has(g.at)) {
        if (!told.has(key)) told.set(key, r.now());
      } else if (g.phase === 'runup' && told.has(key)) {
        most = Math.max(most, r.now() - told.get(key)!);
        told.delete(key);
        balls += 1;
      }
    });
    expect(balls).toBeGreaterThan(2);
    // The last step to the place (CATCHES_UP), and a slow picture.
    expect(most).toBeLessThan(0.7);
    const log = same(r);
    for (const f of r.list.slice(1))
      for (let b = from + 1; b < log.length; b += 1)
        expect(f.scores.has(b), `${f.id} has not seen ball ${b}`).toBe(true);
    r.dispose();
  }, 300_000);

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
  }, 300_000);

  test('somebody who does nothing: the match goes on and ends', () => {
    for (const who of [0, 1]) {
      const r = room(2);
      r.list[who]!.idle = true;
      r.run(900);
      same(r);
      expect(r.now()).toBeLessThan(700);
      r.dispose();
    }
  }, 300_000);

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
  }, 300_000);

  test('a lost line: he comes back into the same match', () => {
    const r = room(3);
    r.run(12);
    r.list[1]!.cut = true;
    r.run(30);
    r.list[1]!.cut = false;
    r.run(900);
    same(r);
    r.dispose();
  }, 300_000);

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
