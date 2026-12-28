import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  test,
  vi,
} from 'vitest';
import type { Man } from '../../minigames/basketball/man';
import { campus, layouts } from '../../minigames/classroom/testing';
import type { Motion } from '../../minigames/sports/athlete';
import { venueOf } from '../../minigames/venue';
import { rng } from '../../systems/npc';
import type { Match } from '../protocol';
import { startBasketball } from './basketball';
import type { SharedDuel } from './basketball-duel';
import { duelPlayer } from './basketball-testing';
import { watchRoom } from './watch-room';

// What one SEES of a friend in one against one, over a line of 80 to 150 ms:
// he runs without a jump, every trick and shot is whole, and the ball is in the
// hand of the one who has it.

const venue = venueOf(campus, layouts, { area: 'area:basketball' })!;
const FRAME = 1 / 60;
beforeAll(() => {
  vi.stubGlobal('window', {});
});

function court(
  choice: Record<string, number> = {},
  teams?: Match['teams'],
  seed = 5,
) {
  const r = watchRoom<SharedDuel>(
    {
      id: 'basketball',
      mode: 'duel',
      seed,
      live: ['me'],
      choice,
      ctx: () => ({ venue }),
      ...(teams ? { teams } : {}),
    },
    (ctx) => startBasketball(ctx) as SharedDuel,
  );
  return { ...r, play: duelPlayer(r.now) };
}
type Court = ReturnType<typeof court>;
let last: Court | undefined;
const open = (...a: Parameters<typeof court>) => (last = court(...a));
beforeEach(() => {
  vi.spyOn(Math, 'random').mockImplementation(rng(7));
});
afterEach(() => last?.list.forEach((s) => s.game.dispose()));

const bodyAt = (g: SharedDuel, team: 0 | 1): Man => g['man'](g['sideOf'](team));

/** The motions of a body: which, from when to when they were seen, and how far. */
function motions(g: SharedDuel, team: 0 | 1) {
  const list: { m: Motion; from: number; to: number; whole: boolean }[] = [];
  let was: { m: Motion; t: number } | undefined;
  return {
    list,
    see() {
      const { who } = bodyAt(g, team);
      if (g.phase !== 'live') {
        was = undefined;
        return;
      }
      const { motion: m, t } = who;
      if (m && (was?.m !== m || t < was.t - 0.05))
        list.push({ m, from: t, to: t, whole: false });
      const now = m && list.at(-1);
      if (now) {
        now.to = Math.max(now.to, t);
        now.whole ||= t >= m.seconds - 0.1;
      }
      was = m && { m, t };
    },
  };
}

/** How often he changed hands. */
function crosses(g: SharedDuel, team: 0 | 1) {
  const list: string[] = [];
  let was: string | undefined;
  let far = 1;
  return {
    list,
    see() {
      const { h } = bodyAt(g, team);
      const now =
        g.phase === 'live' && h.pose === 'dribble' ? h.cross : undefined;
      if (now && (now !== was || h.crossed < far - 0.05)) list.push(now);
      was = now;
      far = h.crossed;
    },
  };
}

/** How the body of a team moves on this screen, and the ball in its hand. */
function looks(g: SharedDuel, team: 0 | 1) {
  const most = { step: 0, turn: 0, away: 0 };
  /** Pictures in which his speed jumped. */
  const jerks: string[] = [];
  /** And in which the ball jumped. */
  const hops: string[] = [];
  let was:
    | { n: number; x: number; z: number; yaw: number; vx: number; vz: number }
    | undefined;
  let ball: { x: number; y: number; z: number } | undefined;
  return {
    most,
    jerks,
    hops,
    see() {
      const m = bodyAt(g, team);
      if (g.phase !== 'live') {
        was = ball = undefined;
        return;
      }
      const { x, z } = m.at,
        { yaw } = m.who;
      if (was?.n === g.n) {
        const vx = (x - was.x) / FRAME,
          vz = (z - was.z) / FRAME;
        most.step = Math.max(most.step, Math.hypot(vx, vz));
        const jerk = Math.hypot(vx - was.vx, vz - was.vz);
        if (jerk > 2)
          jerks.push(`${jerk.toFixed(1)} at ${g['t'].toFixed(2)} ${m.h.pose}`);
        const d = yaw - was.yaw;
        most.turn = Math.max(
          most.turn,
          Math.abs(Math.atan2(Math.sin(d), Math.cos(d))) / FRAME,
        );
        was = { n: g.n, x, z, yaw, vx, vz };
      } else was = { n: g.n, x, z, yaw, vx: m.who.vx, vz: m.who.vz };
      if (g.owner !== m) {
        ball = undefined;
        return;
      }
      const { f } = g;
      if (ball) {
        const step = Math.hypot(f.x - ball.x, f.y - ball.y, f.z - ball.z);
        if (step / FRAME > 20)
          hops.push(
            `${(step / FRAME).toFixed(0)} at ${g['t'].toFixed(2)} ${m.h.pose} ${m.h.cross} ${m.who.motion?.contact} at ${m.who.t.toFixed(2)}, ${g['glue'].toFixed(2)}`,
          );
      }
      ball = { x: f.x, y: f.y, z: f.z };
      if (g['glue'] <= 0)
        most.away = Math.max(most.away, Math.hypot(f.x - x, f.z - z));
    },
  };
}
const kinds = (l: { m: Motion }[]) => l.map((e) => e.m.contact);
const whole = (l: { whole: boolean }[]) => l.filter((e) => e.whole).length;

/** The motion of somebody who was fooled and stumbles. */
const FALL = 0.5;
/** All of `did` is seen, only the last thing may still be on its way. */
function sameMotions(did: Motions, shown: Motions) {
  const seen = kinds(shown.list);
  // He stumbles at once here: what he had begun just before that is left out.
  const real = [...kinds(did.list)];
  for (let i = 0; i < real.length; i += 1)
    while (real[i] !== seen[i] && real.slice(i, i + 3).includes(FALL))
      real.splice(i, 1);
  expect(real.length).toBeGreaterThan(8);
  if (seen.length === real.length - 1) real.pop();
  expect(seen).toEqual(real);
  // One in ten may be cut where it was not: the next one came sooner here.
  expect(whole(shown.list)).toBeGreaterThanOrEqual(whole(did.list) * 0.85 - 1);
}
type Motions = ReturnType<typeof motions>;

describe('a friend on the other screen', () => {
  for (const seed of [5, 6, 8])
    test(`runs without a jump, every motion is whole, the ball stays in the hand, match ${seed}`, () => {
      const r = open({}, undefined, seed);
      const [a, b] = r.list.map((s) => s.game) as [SharedDuel, SharedDuel];
      const pairs = [
        { real: b, seen: a, team: 1 },
        { real: a, seen: b, team: 0 },
      ] as const;
      const all = pairs.map(({ real, seen, team }) => ({
        real,
        seen,
        team,
        looks: [looks(real, team), looks(seen, team)] as const,
        did: motions(real, team),
        shown: motions(seen, team),
        hands: [crosses(real, team), crosses(seen, team)] as const,
        way: [] as { t: number; n: number; x: number; z: number }[],
        off: [] as number[],
      }));
      // Both like to change hands, more than the hand at the keys does.
      const play: typeof r.play = (f) => {
        const { game: g, ctx } = f;
        if (g.owner === g.you && Math.floor(g['t'] * 60) % 50 === 49) {
          const [ms, view] = [r.now() * 1000, { yaw: 0, pitch: 0 }];
          ctx.input.down('Space', ms, view);
          ctx.input.up('Space', ms + 1, view);
        }
        r.play(f);
      };
      r.run(90, play, () => {
        for (const o of all) {
          for (const w of [...o.looks, o.did, o.shown, ...o.hands]) w.see();
          const m = bodyAt(o.real, o.team).at;
          if (o.real.phase === 'live')
            o.way.push({ t: o.real['time'], n: o.real.n, x: m.x, z: m.z });
          const { clock } = o.seen['wireOf'](o.team ? 'p2' : 'p1');
          let i = o.way.length - 1;
          while (i > 0 && o.way[i]!.t > clock.shown) i -= 1;
          const then = o.way[i];
          const here = bodyAt(o.seen, o.team).at;
          if (
            o.seen.phase === 'live' &&
            o.seen['t'] > 1 &&
            then?.n === o.seen.n
          )
            o.off.push(Math.hypot(here.x - then.x, here.z - then.z));
        }
      });
      expect(a.log.length).toBeGreaterThan(5);
      for (const o of all) {
        const [real, seen] = o.looks;
        sameMotions(o.did, o.shown);
        expect(o.hands[0].list.length).toBeGreaterThan(0);
        // All in their order; one or two are lost, when the ball is stolen in it.
        const [did, saw] = o.hands.map((h) => [...h.list]) as [
          string[],
          string[],
        ];
        let lost = 0;
        for (const how of did)
          if (saw[0] === how) saw.shift();
          else lost += 1;
        // (A change that was missed is made up for by a plain one.)
        expect(saw.filter((how) => how !== 'front')).toEqual([]);
        expect(saw.length).toBeLessThan(2);
        expect(lost).toBeLessThan(3);
        expect(seen.most.step).toBeLessThan(Math.max(9, real.most.step * 1.3));
        expect(seen.most.turn).toBeLessThan(18.1);
        // He himself starts and stops as hard as that now and then.
        expect(
          seen.jerks.length,
          `${seen.jerks.join(', ')} | ${real.jerks.join(', ')}`,
        ).toBeLessThan(real.jerks.length + 8);
        expect(seen.most.away).toBeLessThan(1);
        expect(seen.hops).toEqual([]);
        const off = [...o.off].sort((x, y) => x - y);
        expect(off[Math.floor(off.length / 2)]).toBeLessThan(0.05);
        expect(off[Math.floor(off.length * 0.98)]).toBeLessThan(0.6);
        // Not later than the line needs.
        const { clock } = o.seen['wireOf'](o.team ? 'p2' : 'p1');
        expect(o.seen['time'] - clock.shown).toBeLessThan(0.3);
      }
      // Less than half of what the server allows.
      expect(r.traffic.count / 2 / r.now()).toBeLessThan(15);
      expect(r.traffic.most).toBeLessThan(500);
    });
});

describe('who watches', () => {
  test('comes in the middle, has the score, and sees every motion', () => {
    // One match has only some 25 motions of each: one more or less is luck.
    type Two = [number, number];
    const count: Two = [0, 0],
      all: Two = [0, 0],
      parts: Two = [0, 0],
      allParts: Two = [0, 0];
    for (const seed of [1, 2, 3, 4]) {
      const r = open({ points: 2 }, undefined, seed);
      const [a, b] = r.list.map((s) => s.game) as [SharedDuel, SharedDuel];
      r.run(35, r.play);
      const w = r.watch().game;
      r.run(4, r.play);
      expect(w.phase).not.toBe('walk');
      const did = [motions(a, 0), motions(b, 1)] as const,
        shown = [motions(w, 0), motions(w, 1)] as const;
      const seen = looks(w, 1);
      let logs = 0;
      r.run(60, r.play, () => {
        for (const o of [...did, ...shown, seen]) o.see();
        if (w.phase === 'live' && a.phase === 'live' && w.n === a.n) {
          logs += 1;
          expect(w.log).toBe(a.log);
        }
      });
      expect(logs).toBeGreaterThan(200);
      for (const i of [0, 1] as const) {
        const [real, now] = [did[i].list, shown[i].list];
        expect(now.length).toBeLessThanOrEqual(real.length + 1);
        count[i] += now.length;
        all[i] += real.length;
        parts[i] += whole(now);
        allParts[i] += whole(real);
      }
      expect(seen.most.step).toBeLessThan(10);
      expect(seen.most.away).toBeLessThan(1);
      const hud = w.hud();
      expect(hud.score).toMatch(/^Lions \d+ – \d+ Eagles$/);
      expect(hud.help).toContain('You watch');
      expect(hud.keys).toEqual([['Esc', 'stop watching']]);
      r.run(400, r.play);
      expect(a.result()).toBeDefined();
      expect(a.log.startsWith(w.log)).toBe(true);
      r.list.forEach((s) => s.game.dispose());
      last = undefined;
    }
    for (const i of [0, 1] as const) {
      expect(count[i]).toBeGreaterThan(all[i] * 0.85);
      expect(parts[i]).toBeGreaterThan(allParts[i] * 0.8);
    }
  }, 120_000);

  for (const level of [0, 2])
    test(`sees one play alone against the computer, level ${level}`, () => {
      const r = open(
        { level, points: 0 },
        [[{ id: 'p1' }], [{ bot: 1 }]],
        level + 4,
      );
      const a = r.list[0]!.game;
      expect(a.level).toBe(level ? 'hard' : 'easy');
      expect(a.match.to).toBe(7);
      const w = r.watch().game;
      const did = [motions(a, 0), motions(a, 1)] as const,
        shown = [motions(w, 0), motions(w, 1)] as const;
      r.run(70, r.play, () => {
        for (const o of [...did, ...shown]) o.see();
      });
      expect(w.log.length).toBeGreaterThan(2);
      expect(a.log.startsWith(w.log)).toBe(true);
      for (const i of [0, 1] as const)
        expect(shown[i].list.length).toBeGreaterThan(did[i].list.length * 0.8);
    });
});

test('who waits stands at the side, looks at the ball and has the camera from there', () => {
  const r = open({ points: 0 }, [
    [{ id: 'p1' }, { id: 'p3' }],
    [{ id: 'p2' }, { id: 'p4' }],
  ]);
  const p3 = r.list.find((s) => s.id === 'p3')!;
  let waits = 0;
  r.run(60, r.play, () => {
    const g = p3.game;
    if (g.active || g.phase !== 'live' || g['t'] < 1) return;
    waits += 1;
    const { stage, hoop } = g;
    const { position } = p3.ctx.camera;
    const half = stage.court.width / 2;
    expect(Math.abs(stage.b(position.x, position.z))).toBeGreaterThan(half - 1);
    expect(Math.abs(stage.a(position.x, position.z) - hoop.a)).toBeLessThan(9);
    const spare = g['lines'][0][1]!;
    expect(Math.abs(stage.b(spare.at.x, spare.at.z))).toBeGreaterThan(half - 2);
    expect(Math.abs(spare.who.look.x - g.f.x)).toBeLessThan(0.5);
    expect(g.hud().help).toContain('You watch');
  });
  expect(waits).toBeGreaterThan(200);
});
