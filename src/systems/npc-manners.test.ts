import { expect, test } from 'vitest';
import { bumpedWords } from './greetings';
import { Manners, Movement } from './npc-manners';
import type { Bystander, Comer } from './npc-manners';

const DT = 1 / 60;
const man = (
  x: number,
  z: number,
  more: Partial<Bystander> = {},
): Bystander => ({
  id: `man-${x}-${z}`,
  at: [x, 0, z],
  stays: false,
  prays: false,
  ...more,
});

/** The player goes straight along +x from -8 m; returns how near they came and what was seen. */
function goes(
  speed: number,
  who: Bystander,
  {
    free = () => true,
    seconds = 6,
  }: { free?: () => boolean; seconds?: number } = {},
) {
  const manners = new Manners();
  manners.free = free;
  let bumps = 0;
  manners.onBump = () => (bumps += 1);
  let nearest = Infinity,
    fastest = 0,
    looked = false;
  let was = [who.at[0], who.at[2]];
  for (let t = 0; t < seconds; t += DT) {
    const player: Comer = { x: -8 + speed * t, y: 0, z: 0, vx: speed, vz: 0 };
    manners.update(DT, [who], player, undefined);
    const m = manners.of(who.id);
    const at = [who.at[0] + (m?.x ?? 0), who.at[2] + (m?.z ?? 0)];
    nearest = Math.min(
      nearest,
      Math.hypot(at[0]! - player.x, at[1]! - player.z),
    );
    fastest = Math.max(
      fastest,
      Math.hypot(at[0]! - was[0]!, at[1]! - was[1]!) / DT,
    );
    looked ||= m?.eyes === 'player';
    was = at;
  }
  const end = manners.of(who.id);
  return {
    nearest,
    fastest,
    looked,
    bumps,
    away: Math.hypot(end?.x ?? 0, end?.z ?? 0),
  };
}

test('who stands in the way of a runner sees them, steps aside and comes back', () => {
  for (const z of [0, 0.3, -0.4]) {
    const seen = goes(5.5, man(0, z));
    expect(seen.nearest, `${z}`).toBeGreaterThan(0.5);
    expect(seen.fastest).toBeLessThan(3);
    expect(seen.looked).toBe(true);
    expect(seen.bumps).toBe(0);
    expect(seen.away).toBeLessThan(0.05);
  }
});

test('they make room for somebody who walks, without a word', () => {
  const seen = goes(1.6, man(0, 0.1), { seconds: 10 });
  expect(seen.nearest).toBeGreaterThan(0.45);
  expect(seen.fastest).toBeLessThan(1.6);
  expect(seen.bumps).toBe(0);
});

test('who is not in the way stays where they are', () => {
  expect(goes(5.5, man(0, 2)).nearest).toBeCloseTo(2, 1);
});

test('between two walls there is no room: run into, once', () => {
  const seen = goes(5.5, man(0, 0), { free: () => false });
  expect(seen.bumps).toBe(1);
  expect(seen.looked).toBe(true);
});

test('who sits or prays stays; who prays does not even look', () => {
  const sits = goes(5.5, man(0, 0.2, { stays: true }));
  expect(sits.fastest).toBe(0);
  const prays = goes(5.5, man(0, 0.2, { stays: true, prays: true }));
  expect(prays.looked).toBe(false);
  expect(prays.bumps).toBe(0);
});

test('a fast car is looked after for a moment, a slow one is not', () => {
  const manners = new Manners();
  const who = man(0, 5);
  const drive = (v: number) => {
    let seconds = 0;
    for (let t = 0; t < 12; t += DT) {
      manners.update(DT, [who], undefined, {
        x: -40 + v * t,
        y: 0,
        z: 0,
        vx: v,
        vz: 0,
      });
      if (manners.of(who.id)?.eyes === 'car') seconds += DT;
    }
    return seconds;
  };
  expect(drive(4)).toBe(0);
  const fast = drive(14);
  expect(fast).toBeGreaterThan(1.5);
  expect(fast).toBeLessThan(7);
});

test('the speed of the player is known from a place told ten times a second', () => {
  const move = new Movement();
  let worst = 0;
  for (let k = 0; k < 120; k += 1) {
    const told = Math.floor(k / 6) * 0.1 * 6;
    const now = move.update(DT, told, 0, 0);
    if (k < 40) continue;
    expect(now.vx).toBeGreaterThan(4.5);
    expect(now.vx).toBeLessThan(7.5);
    worst = Math.max(worst, Math.abs(now.x - k * DT * 6));
  }
  expect(worst).toBeLessThan(0.35);
  for (let k = 0; k < 30; k += 1) move.update(DT, 11.4, 0, 0);
  expect(Math.abs(move.now.vx)).toBeLessThan(0.1);
  // Put somewhere else: that was no run.
  expect(move.update(DT, 80, 0, 5).vx).toBe(0);
});

test('everybody has own words, never the same twice in a row', () => {
  for (const archetype of ['student', 'guard', 'faculty', 'gardener'] as const)
    for (const body of ['male', 'female'] as const)
      for (let n = 0; n < 6; n += 1)
        expect(bumpedWords({ archetype, body }, n)).not.toBe(
          bumpedWords({ archetype, body }, n + 1),
        );
});
