import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest';
import { Object3D, Vector3 } from 'three';
import type { Venue } from '../venue';
import { Athlete, sample } from '../sports/athlete';
import type { Motion } from '../sports/athlete';
import { BAT_READY, CROUCH } from '../sports/motion';
import * as more from '../sports/motion-cricket-more';
import { Players } from '../sports/players';
import { Robot } from '../sports/robot';
import type { Brain } from '../sports/robot';
import type { Length, ShotName } from './batting';
import { footFor, gloveFor, MOTIONS, shaped, strokeFor } from './bodies';
import { cricket } from './game';
import type { Cricket } from './game';
import { JOINED } from './joined';

// The body only follows the ball: whatever is played, bat and hands are there
// when they have to be, and everybody stands again at the next ball.

const { clean, HELD, jarred, join, ONE_HAND_LEFT, WIND_UP } = more;
const shots = Object.keys(MOTIONS) as ShotName[];
const lengths: Length[] = ['full', 'good', 'short', 'toss'];
const off = { ...JOINED };
beforeAll(() => void vi.spyOn(Math, 'random').mockReturnValue(0.5));
afterAll(() => {
  Object.assign(JOINED, off);
  vi.restoreAllMocks();
});

const DT = 1 / 120;
const man = (stance = BAT_READY) => {
  const who = new Athlete(
    new Players().figure({ id: 'x', body: 'male', shirt: '#808080' }),
    stance,
  );
  if (stance === BAT_READY) who.holdThing(new Object3D());
  who.place(0, 0, 0, 0);
  for (let i = 0; i < 120; i += 1) who.update(DT);
  return who;
};
const inOrder = (m: Motion) => {
  for (const [key, rows] of Object.entries(m.tracks) as [string, number[][]][])
    for (let i = 1; i < rows.length; i += 1)
      expect(rows[i]![0]!, `${key} ${i}`).toBeGreaterThan(rows[i - 1]![0]!);
};

describe('strokes', () => {
  test('every shot has a motion, and the new ones their own', () => {
    for (const shot of shots) {
      const m = MOTIONS[shot];
      expect(m.contact).toBeLessThan(m.seconds);
      expect(m.contact, shot).toBeCloseTo(WIND_UP.front.contact, 6);
    }
    const own = [
      'back-foot punch',
      'flick',
      'slog sweep',
      'hook',
      'upper cut',
      'lofted drive',
    ] as const;
    expect(new Set(own.map((s) => MOTIONS[s])).size).toBe(own.length);
    expect(strokeFor('straight drive', 'short')).toBe(more.BAT_PUNCH);
  });

  test('from the wind-up to the ball no hand or foot jumps', () => {
    const a = new Vector3(),
      b = new Vector3();
    for (const shot of shots)
      for (const length of lengths)
        for (const grade of ['perfect', 'good', 'edge'] as const) {
          const wind = WIND_UP[footFor(length)];
          const to = shaped(strokeFor(shot, length), { grade, shot });
          inOrder(to);
          const who = man();
          who.windUp(wind, 0.2);
          for (let i = 0; i < 60; i += 1) who.update(DT);
          const m = join(wind, who.t, to, who.t);
          inOrder(m);
          who.playFor(m, 0.13);
          const at = ['foot_l', 'foot_r', 'hand_r', 'pelvis'].map((j) => ({
            j,
            p: who.solver.joints.get(j)!.at.clone(),
          }));
          let bad = '';
          while (who.busy) {
            who.update(DT);
            for (const o of at) {
              b.copy(who.solver.joints.get(o.j)!.at);
              const v = a.copy(b).sub(o.p).length() / DT;
              o.p.copy(b);
              if (v > 24 || b.y < 0) bad += `${o.j} ${v.toFixed(1)} `;
            }
          }
          expect(bad, `${shot} ${length} ${grade}`).toBe('');
          // Where the plain stroke meets the ball, this one does, too.
          who.meetPoint(to, a);
          who.meetPoint(m, b);
          expect(a.distanceTo(b), shot).toBeLessThan(0.02);
        }
  });

  test('a clean hit goes on for longer and higher than a bad one', () => {
    for (const shot of shots) {
      const m = MOTIONS[shot];
      const good = clean(m),
        bad = jarred(m);
      expect(good.seconds).toBeCloseTo(m.seconds + HELD, 6);
      expect(bad.seconds).toBeLessThanOrEqual(m.seconds);
      const way = (x: Motion) => {
        let l = 0;
        for (let t = x.contact; t < x.contact + 0.35; t += 0.01)
          l += Math.hypot(
            ...[1, 2, 3].map(
              (c) =>
                sample(x.tracks.dir!, t + 0.01, c) -
                sample(x.tracks.dir!, t, c),
            ),
          );
        return l;
      };
      if (shot !== 'block') expect(way(good), shot).toBeGreaterThan(way(bad));
    }
    const block = { grade: 'perfect', shot: 'block' } as const;
    expect(shaped(MOTIONS.block, block)).toBe(MOTIONS.block);
  });
});

describe('gloves', () => {
  test('near: both hands; wide: a dive; at full stretch: one glove', () => {
    expect(gloveFor(0.2, 0.7)).toBe(more.KEEPER_TAKE);
    expect(gloveFor(0.9, 0.7)).toBe(more.GLOVE_DIVE_RIGHT);
    expect(gloveFor(-0.9, 0.7)).toBe(more.GLOVE_DIVE_LEFT);
    expect(gloveFor(1.4, 0.7)).toBe(more.ONE_HAND_RIGHT);
    expect(gloveFor(-1.4, 0.7)).toBe(ONE_HAND_LEFT);
  });
  test('the glove is at the ball, on either side', () => {
    for (const side of [1, -1])
      for (const far of [1.3, 1.6]) {
        const who = man(CROUCH);
        const m = gloveFor(side * far, 0.5);
        who.playFor(m, m.contact);
        who.aiming = true;
        who.aim.set(side * far, 0.45, -0.3);
        while (who.untilContact > 1e-6) who.update(DT);
        const hand = who.palm(side > 0 ? 1 : 0, new Vector3());
        expect(hand.distanceTo(who.aim), `${side * far}`).toBeLessThan(0.14);
      }
  });
});

describe('a whole match with these bodies', () => {
  /** Runs whenever there is any hope, so that it gets close. */
  const brain: Brain<Cricket> = (r, g) => {
    if (g.phase === 'menu') return void g.act('go');
    if (g.phase === 'toss')
      return r.once('ask', g.hud().question?.text, () =>
        r.press(r.now + 0.3, 'Digit1'),
      );
    if (g.batting) {
      if (g.phase !== 'play') return;
      const { moment } = g.play;
      r.once('hit', g.balls, () => {
        r.look(g.yawFor(((g.balls % 7) - 3) * 0.35));
        r.press(r.now + moment - g.clock, g.balls % 3 ? 'Mouse0' : 'Mouse2');
      });
      if (g.play.phase === 'live' && !g.play.running && g.play.spare() > -0.6)
        r.once('run', `${g.balls}:${g.play.legs}`, () =>
          r.press(r.now, 'KeyW'),
        );
      // Greedy: one more as soon as they are on their way.
      const { runners } = g.play;
      if (g.balls % 2 && g.play.running && runners[0].v > 5)
        r.once('two', g.balls, () => r.press(r.now, 'KeyW'));
    } else if (g.phase === 'ready' && !g.taking) {
      r.once('choose', g.balls, () =>
        r.press(r.now, `Digit${1 + (g.balls % 4)}`),
      );
      if (g['wait'] < -0.4 && !g['holdsUp']())
        r.once('bowl', g.balls, () => r.charge(r.now, 1.9));
    }
  };
  const play = (mode: string, seed: number, on: boolean) => {
    JOINED.bodies = on;
    const robot = new Robot({ seed, fps: 60, timing: 0.06 });
    const game = cricket.start(robot.context(venue, { seed }), mode) as Cricket;
    const seen = new Map<string, number>();
    const lying: string[] = [];
    const names = Object.entries({ ...more }) as [string, unknown][];
    const { bodies } = game;
    const name = (who: Athlete) => {
      const m = (
        bodies as unknown as { plays(a: Athlete): Motion | undefined }
      ).plays(who);
      return names.find(([, x]) => x === m)?.[0];
    };
    const last = new Map<Athlete, string | undefined>();
    const result = robot.play(
      game,
      (r, g) => {
        for (const who of [...bodies.men, ...bodies.pair]) {
          const n = name(who);
          if (n && last.get(who) !== n) seen.set(n, (seen.get(n) ?? 0) + 1);
          last.set(who, n);
          if (g.phase === 'ready' && n && /DIVE|SLIDE|HAND/.test(n))
            lying.push(n);
        }
        brain(r, g);
      },
      1500,
    ).result;
    const { innings } = game.match!;
    game.dispose();
    return { result, seen, lying, innings };
  };
  const venue = {
    id: 'x',
    label: 'x',
    y: 0,
    center: [0, 0],
  } as unknown as Venue;

  test('at the line: a turn, a sliding bat, or the whole body', () => {
    JOINED.bodies = true;
    const robot = new Robot({ seed: 1, fps: 60 });
    const game = cricket.start(
      robot.context(venue, { seed: 1 }),
      'batting',
    ) as Cricket;
    const { bodies } = game;
    robot.play(
      game,
      (r, g) => {
        if (g.play?.phase !== 'live') brain(r, g);
      },
      40,
    );
    const { crease } = game.ground;
    const who = bodies.pair[0]!;
    const comes = (wanted: number, flying: 0 | 1, in_: number) => {
      const r = { x: -crease, v: 6, end: 1 as const, legs: 0 };
      const play = {
        phase: 'live',
        wanted,
        legs: 0,
        flying,
        holder: -1,
        t: 0,
        due: Infinity,
      };
      Object.defineProperty(game, 'play', { value: play, configurable: true });
      if (flying) play.due = (2 * crease - 1) / r.v + in_;
      who.place(0, 0, 0, 0);
      const grounds = (
        bodies as unknown as { grounds(a: Athlete, r: unknown): void }
      ).grounds.bind(bodies);
      for (; r.x < crease; r.x += r.v * DT, play.t += DT) {
        grounds(who, r);
        if (who.busy) break;
      }
      const at = crease - r.x - r.v * who.untilContact;
      return { m: who.motion, at };
    };
    const turn = comes(2, 0, 0),
      slide = comes(1, 1, 0.9),
      dive = comes(1, 1, 0),
      easy = comes(1, 0, 0);
    expect(turn.m).toBe(more.CREASE_TURN);
    expect(slide.m).toBe(more.BAT_SLIDE);
    expect(dive.m).toBe(more.FULL_DIVE);
    expect(easy.m).toBeUndefined();
    // The bat comes down just behind the line.
    expect(1.49 - turn.at).toBeCloseTo(0.25, 1);
    expect(1.46 - slide.at).toBeCloseTo(0.25, 1);
    expect(2.02 - dive.at).toBeCloseTo(0.25, 1);
    game.dispose();
  });

  test('same score as before, the new motions come, nobody stays down', () => {
    const all = new Map<string, number>();
    for (const [mode, seed] of [
      ['batting', 1],
      ['bowling', 1],
    ] as const) {
      const before = play(mode, seed, false),
        after = play(mode, seed, true);
      expect(after.result, `${mode} ${seed}`).toEqual(before.result);
      expect(after.innings).toEqual(before.innings);
      // Without the new bodies only the new strokes have a new motion.
      const others = [...before.seen.keys()].filter(
        (n) =>
          !(Object.values(MOTIONS) as unknown[]).includes(
            more[n as keyof typeof more],
          ),
      );
      expect(others).toEqual([]);
      expect(after.lying).toEqual([]);
      for (const [n, k] of after.seen) all.set(n, (all.get(n) ?? 0) + k);
    }
    if (process.env.SHOW) console.log(Object.fromEntries(all));
    for (const n of ['STEP_FRONT', 'KEEPER_TAKE', 'BAT_SLIDE'])
      expect(all.get(n), n).toBeGreaterThan(0);
  }, 90_000);
});
