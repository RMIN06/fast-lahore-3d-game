import { describe, expect, it } from 'vitest';
import { rng } from '../../systems/npc';
import { bareContext } from '../board/testing';
import { Robot } from '../sports/robot';
import type { RobotOptions } from '../sports/robot';
import { StreetSession } from './game';
import {
  count,
  finished,
  Judge,
  newScore,
  REACH,
  ROUNDS,
  stroke,
  verdict,
  won,
} from './rules';

describe('house rules', () => {
  it('a wall on the full is out, after a bounce it is runs', () => {
    const full = new Judge();
    full.wall('far');
    expect(full.call).toMatchObject({ out: 'wall', runs: 0 });
    const four = new Judge();
    four.bounce();
    four.line();
    four.wall('side');
    expect(four.call).toBeUndefined(); // it still rolls
    four.wall('far');
    expect(four.call).toMatchObject({ runs: 4 });
  });
  it('the wall behind the bat does nothing', () => {
    const j = new Judge();
    j.wall('back');
    expect(j.call).toBeUndefined();
  });
  it('over the wall is out, wherever it bounced', () => {
    const j = new Judge();
    j.bounce();
    j.over();
    expect(j.call!.out).toBe('over');
  });
  it('caught, one hand one bounce, picked up', () => {
    const a = new Judge();
    a.taken(true);
    expect(a.call!.out).toBe('caught');
    const b = new Judge();
    b.bounce();
    b.taken(true);
    expect(b.call!.out).toBe('onehand');
    const c = new Judge();
    c.bounce();
    c.bounce();
    c.line();
    c.taken(true);
    expect(c.call).toMatchObject({ runs: 1 });
    expect(c.call!.out).toBeUndefined();
  });
  it('the first call stands', () => {
    const j = new Judge();
    j.bounce();
    j.lost();
    j.over();
    j.taken(true);
    expect(j.call).toMatchObject({ runs: 3 });
  });
  it('a round ends with the target, the balls or the wickets', () => {
    const r = ROUNDS[0]!;
    const s = newScore();
    for (let i = 0; i < 2; i += 1) count(s, { runs: 4, label: '', shout: '' });
    expect(won(s, r)).toBe(true);
    const t = newScore();
    for (let i = 0; i < 3; i += 1)
      count(t, { runs: 0, out: 'wall', label: '', shout: '' });
    expect(finished(t, r)).toBe(true);
    expect(won(t, r)).toBe(false);
    expect(verdict(3, 40)).toMatch(/all three/);
  });
});

describe('the bat', () => {
  const plain = () => 0.5;
  it('early goes up, late goes down and aside, too late meets nothing', () => {
    const good = stroke(0, 0, true, plain)!;
    expect(good.feel).toBe('middle');
    expect(stroke(-0.08, 0, true, plain)!.up).toBeGreaterThan(good.up + 0.15);
    expect(stroke(0.08, 0, true, plain)!.up).toBeLessThan(good.up);
    expect(stroke(0.08, 0, true, plain)!.side).toBeGreaterThan(0.1);
    expect(stroke(REACH + 0.01, 0, true, plain)).toBeUndefined();
  });
  it('a push is slower than a hit', () => {
    expect(stroke(0, 0, false, plain)!.speed).toBeLessThan(
      stroke(0, 0, true, plain)!.speed * 0.6,
    );
  });
});

/** Plays all rounds with this timing error (s) and way of hitting. */
function play(
  seed: number,
  wrong: (r: () => number) => number,
  hard: (r: () => number) => boolean,
) {
  const ctx = bareContext(seed);
  ctx.venue = { ...ctx.venue, length: 24.6, width: 6.9 };
  const s = new StreetSession(ctx),
    r = rng(seed + 100);
  let error = wrong(r);
  const calls: string[] = [];
  let before: unknown;
  for (let i = 0; i < 60 * 600 && s.phase !== 'done'; i += 1) {
    if (s.phase === 'round') s.phase = 'ready';
    const { contact, t, swing, call } = s.state;
    if (s.phase === 'runup') {
      s.aim = (r() - 0.5) * 0.9;
      error = wrong(r);
    }
    if (s.phase === 'flight' && t >= contact - swing + error) s.swing(hard(r));
    s.update(1 / 60);
    if (s.phase === 'called' && call !== before) before = call;
    if (s.phase === 'called' && s.state.call && calls.at(-1) !== '…') {
      calls.push(s.state.call.label, '…');
    } else if (s.phase !== 'called' && calls.at(-1) === '…') calls.pop();
  }
  const done = s.phase === 'done';
  const out = { rounds: s.roundsWon, runs: s.total, calls, done };
  s.dispose();
  expect(ctx.scene.children).toHaveLength(0);
  return out;
}

describe('street cricket session', () => {
  it('good timing wins rounds, no swing at all wins none', () => {
    const good = [1, 2, 3, 4].map((seed) =>
      play(
        seed,
        (r) => (r() - 0.5) * 0.08,
        (r) => r() < 0.7,
      ),
    );
    for (const g of good) expect(g.done).toBe(true);
    const rounds = good.reduce((n, g) => n + g.rounds, 0);
    expect(rounds, JSON.stringify(good)).toBeGreaterThanOrEqual(5);
    const idle = play(
      5,
      () => 9,
      () => true,
    );
    expect(idle.runs).toBe(0);
    expect(idle.rounds).toBe(0);
  }, 60_000);
});

describe('a click in the lane', () => {
  const venue = { ...bareContext(1).venue, length: 24.6, width: 6.9 };
  /** Bats with this spread of timing; every click at its own moment. */
  function bats(options: RobotOptions, seed: number, early = 0) {
    const robot = new Robot({ seed, reaction: 0.1, ...options });
    const game = new StreetSession(robot.context(venue, { seed }));
    const errors: number[] = [];
    const aims: number[] = [];
    robot.play(
      game,
      (r, g) => {
        const { contact, t, swing, phase, error, shotAim, call } = g.state;
        if (phase === 'round')
          r.once('round', g.round, () => r.press(r.now, 'Digit1'));
        if (phase === 'flight' && t > 0.45 * contact)
          r.once(`ball ${g.round}`, g.score.balls, () => {
            g.aim = r.miss();
            r.press(r.now + contact - swing - t - early, 'Space');
          });
        r.once('call', call, () => {
          if (error === undefined) return;
          errors.push(error);
          aims.push(shotAim);
        });
      },
      300,
    );
    const out = { errors, aims, runs: game.total, rounds: game.roundsWon };
    game.dispose();
    return out;
  }
  it('is judged at its own moment at 20, 30, 60 and uneven pictures', () => {
    for (const fps of [20, 30, 60, [20, 144]] as const) {
      const { errors, aims } = bats({ fps, reaction: 0 }, 3);
      expect(errors.length).toBeGreaterThan(5);
      // The ball may still turn a little when it bounces after the plan.
      const exact = errors.filter((e) => Math.abs(e) < 0.006).length;
      expect(exact / errors.length, String(fps)).toBeGreaterThan(0.9);
      expect(new Set(aims)).toEqual(new Set([0]));
    }
  }, 60_000);
  it('gives a good eye clearly more runs than a bad one, on any laptop', () => {
    const runs = (options: RobotOptions, early = 0) =>
      [1, 2, 3, 4, 5, 6].reduce((n, s) => n + bats(options, s, early).runs, 0);
    const slow = runs({ fps: 20, timing: 0.02, aim: 0.3 }),
      fast = runs({ fps: 60, timing: 0.02, aim: 0.3 }),
      bad = runs({ fps: 60, timing: 0.1, aim: 0.3 }, 0.12);
    if (process.env.SHOW) console.log(JSON.stringify({ slow, fast, bad }));
    expect(Math.abs(slow - fast)).toBeLessThan(0.3 * fast);
    expect(fast).toBeGreaterThan(bad * 1.5);
  }, 120_000);
});
