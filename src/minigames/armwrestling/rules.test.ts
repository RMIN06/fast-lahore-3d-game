import { describe, expect, test } from 'vitest';
import { rng } from '../../systems/npc';
import { OPPONENTS, Round, ROUNDS_TO_WIN } from './rules';
import type { OpponentId } from './rules';

/** Somebody who plays: how exact the clicks are (s), and how fast the right hand is. */
interface Robot {
  spread: number;
  reaction: number;
}
const BEGINNER: Robot = { spread: 0.13, reaction: 0.45 };
const GOOD: Robot = { spread: 0.055, reaction: 0.28 };

function match(id: OpponentId, robot: Robot | undefined, seed: number) {
  const random = rng(seed),
    hand = rng(seed + 5000);
  const normal = () =>
    Math.sqrt(-2 * Math.log(1 - hand())) * Math.cos(2 * Math.PI * hand());
  const wins = [0, 0];
  let seconds = 0;
  while (Math.max(...wins) < ROUNDS_TO_WIN) {
    const r = new Round(OPPONENTS[id], random);
    let beat = r.beat,
      click = Infinity;
    while (!r.winner) {
      if (r.beat !== beat) {
        beat = r.beat;
        click =
          beat.kind === 'push' && robot
            ? beat.at + normal() * robot.spread
            : Infinity;
      }
      if (beat.t >= click) {
        r.push();
        click = Infinity;
      }
      r.update(
        1 / 60,
        Boolean(robot) && beat.kind === 'hold' && beat.t > robot!.reaction,
      );
      if (r.time > 120) throw new Error('a round without an end');
    }
    seconds += r.time;
    wins[r.winner > 0 ? 0 : 1]! += 1;
  }
  return { won: wins[0]! > wins[1]!, seconds };
}
const share = (id: OpponentId, robot: Robot | undefined, n = 200) => {
  let won = 0;
  for (let i = 0; i < n; i += 1) won += match(id, robot, i + 1).won ? 1 : 0;
  return won / n;
};

describe('arm wrestling', () => {
  test('one click for every ring: exact, close, wrong', () => {
    const r = new Round(OPPONENTS.easy, () => 0.9);
    r.update(1.01, false);
    expect(r.beat.kind).toBe('push');
    r.update(r.beat.at, false);
    expect(r.push()).toBe('perfect');
    expect(r.lean).toBeCloseTo(0.32);
    expect(r.push()).toBeUndefined();
    const e = new Round(OPPONENTS.easy, () => 0.9);
    e.update(1.01, false);
    expect(e.push()).toBe('early');
    expect(e.lean).toBeLessThan(0);
  });
  test('holding stops a push, and always holding makes tired', () => {
    const lost = (hold: (r: Round) => boolean) => {
      const r = new Round(OPPONENTS.strong, () => 0);
      r.update(1.01, hold(r));
      expect(r.beat.kind).toBe('hold');
      const { beat } = r;
      while (r.beat === beat && !r.winner) r.update(1 / 60, hold(r));
      return { lean: -r.lean, strength: r.strength };
    };
    const never = lost(() => false),
      right = lost((r) => r.attacked);
    expect(right.lean).toBeLessThan(never.lean / 3);
    const long = new Round(OPPONENTS.strong, () => 0.9);
    for (let i = 0; i < 240; i += 1) long.update(1 / 60, true);
    expect(long.strength).toBe(0);
  });
  test('robots play all three: easy can be won, strong is hard but fair', () => {
    const table = Object.fromEntries(
      (Object.keys(OPPONENTS) as OpponentId[]).map((id) => [
        id,
        { beginner: share(id, BEGINNER), good: share(id, GOOD) },
      ]),
    ) as Record<OpponentId, { beginner: number; good: number }>;
    const seen = JSON.stringify(table);
    expect(table.easy.beginner, seen).toBeGreaterThan(0.7);
    expect(table.easy.good, seen).toBeGreaterThan(0.97);
    expect(table.medium.good, seen).toBeGreaterThan(0.9);
    expect(table.medium.beginner, seen).toBeLessThan(0.8);
    expect(table.strong.good, seen).toBeGreaterThan(0.3);
    expect(table.strong.good, seen).toBeLessThan(0.7);
    expect(table.strong.beginner, seen).toBeLessThan(0.1);
  });
  test('exact play beats even the strong one; doing nothing always loses', () => {
    for (const id of Object.keys(OPPONENTS) as OpponentId[]) {
      expect(share(id, { spread: 0.01, reaction: 0.2 }, 40)).toBe(1);
      expect(share(id, undefined, 40)).toBe(0);
    }
  });
  test('a match takes a sensible time', () => {
    const t = Array.from(
      { length: 60 },
      (_, i) => match('strong', GOOD, i).seconds,
    );
    expect(Math.max(...t)).toBeLessThan(240);
    expect(t.reduce((a, b) => a + b) / t.length).toBeGreaterThan(20);
  });
});
