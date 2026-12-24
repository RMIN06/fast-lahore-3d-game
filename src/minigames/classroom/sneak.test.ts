import { describe, expect, test } from 'vitest';
import { rng } from '../../systems/npc';
import {
  BLIND,
  KEPT,
  Mind,
  SHARP,
  newWatch,
  nerve,
  sight,
  tickWatch,
} from './mind';
import { EXACT, Parathas, START_WIDTH, worth } from './parathas';
import { SneakGame } from './sneak';
import { TEACHERS } from './teachers';
import { roomContext } from './testing';

const DT = 1 / 30;

describe('suspicion', () => {
  test('grows only when the phone is out and somebody looks', () => {
    const w = newWatch();
    w.wanted = true;
    for (let i = 0; i < 30; i += 1)
      expect(tickWatch(w, DT, 0, 1.5)).toBe(false);
    expect(w.suspicion).toBe(0);
    let t = 0;
    while (!tickWatch(w, DT, 1, 1)) t += DT;
    expect(t).toBeGreaterThan(0.7);
    expect(t).toBeLessThan(1.3);
    w.suspicion = 0.5;
    w.wanted = false;
    for (let i = 0; i < 90; i += 1) tickWatch(w, DT, 1, 1);
    expect(w.suspicion).toBeLessThan(0.2);
  });
  test('sight is sharp ahead, weak at the side and blind behind', () => {
    expect(sight(0, 5)).toBeGreaterThan(sight((SHARP + BLIND) / 2, 5));
    expect(sight(BLIND, 1)).toBe(0);
    expect(sight(0, 2)).toBeGreaterThan(sight(0, 9));
  });
  test('nerve pays the longer the phone is out', () => {
    expect(nerve(0)).toBe(1);
    expect(nerve(60)).toBe(4);
    expect(KEPT).toBeLessThan(1);
  });
});

test('every teacher turns, the first turns always come with a sign', () => {
  for (const who of TEACHERS) {
    const mind = new Mind(who.habits, rng(4));
    let sign = false,
      looks = 0;
    for (let i = 0; i < 400; i += 1) {
      const s = mind.next(i / 400);
      if (s.do === 'tell') sign = s.honest;
      if (s.do === 'look') {
        looks += 1;
        if (looks <= 2) expect(sign).toBe(true);
        sign = false;
      }
    }
    expect(looks).toBeGreaterThan(60);
  }
});

describe('Paratha Stack', () => {
  const until = (g: Parathas, x: number) => {
    for (let i = 0; i < 2000 && Math.abs(g.now.x - x) > 0.01; i += 1)
      g.update(1 / 240);
  };
  test('an exact drop keeps the width, a crooked one is cut, a miss starts again', () => {
    const g = new Parathas(rng(2));
    until(g, 0.5);
    expect(g.drop()).toBe('good');
    until(g, g.pile[1]!.x);
    expect(g.drop()).toBe('perfect');
    expect(g.now.w).toBeCloseTo(START_WIDTH, 2);
    until(g, g.pile[2]!.x + 0.1);
    expect(g.drop()).toBe('good');
    expect(g.now.w).toBeLessThan(START_WIDTH - 0.08);
    expect(g.crumbs.length).toBe(1);
    until(g, 1);
    expect(g.drop()).toBe('miss');
    expect(g.drop()).toBeUndefined();
    for (let i = 0; i < 60; i += 1) g.update(1 / 30);
    expect(g.height).toBe(0);
    expect(worth('perfect', 1)).toBeGreaterThan(worth('good', 0));
  });
});

/** Somebody who watches the teacher and reacts after a while. */
function play(mode: string, seed: number, reaction: number, careless = false) {
  const ctx = roomContext('C-1-CS1', seed);
  const game = new SneakGame(ctx, mode);
  // Pressed at what the last picture showed.
  let now = 0;
  const press = (code: string) => {
    ctx.input.down(code, now);
    ctx.input.up(code, now);
  };
  ctx.input.frame(now, 0);
  let danger = 0,
    calm = 0,
    stats = { points: 0, stars: 0, caught: 0 };
  for (let i = 0; i < 30 * 600 && !game.result(); i += 1) {
    const { state } = game.hud().classroom;
    const [phase, , doing, phone] = state.split('|');
    if (phase === 'class') {
      const bad = doing !== 'write';
      danger = bad ? danger + DT : 0;
      calm = bad ? 0 : calm + DT;
      const out = phone === 'out';
      if (!careless && out && danger > reaction) press('Mouse2');
      if (!out && (careless || calm > reaction + 0.3)) press('Mouse2');
      if (game.hud().classroom.keys[0]?.label.startsWith('reject'))
        press('KeyE');
      // A fair player: near the middle, not exactly on it.
      const g = (game as unknown as { game: Parathas }).game;
      const top = g.pile[g.pile.length - 1]!;
      if (Math.abs(g.now.x - top.x) < EXACT * (i % 3 ? 1 : 2.4)) press('Space');
    } else if (phase === 'end') press('Digit2');
    else if (phase !== 'caught' && i % 5 === 0) press('Space');
    now += DT * 1000;
    ctx.input.frame(now, DT);
    game.update(DT);
  }
  stats = game.result()!.score as typeof stats;
  game.dispose();
  expect(ctx.scene.children.length).toBe(0);
  return stats;
}

describe("don't get caught, played by a robot", () => {
  const seeds = [1, 2, 3, 4, 5, 6];
  const all = (mode: string, reaction: number, careless = false) =>
    seeds.map((s) => play(mode, s, reaction, careless));
  const mean = (list: { points: number }[]) =>
    list.reduce((n, s) => n + s.points, 0) / list.length;

  test.each(TEACHERS.map((t) => t.id))(
    '%s: careful players get through, careless ones do not',
    (id) => {
      const careful = all(id, 0.35),
        careless = all(id, 9, true);
      if (process.env.SHOW)
        console.log(id, JSON.stringify(careful), JSON.stringify(careless));
      expect(careful.reduce((n, s) => n + s.caught, 0)).toBeLessThanOrEqual(2);
      expect(careless.every((s) => s.caught === 3)).toBe(true);
      expect(mean(careful)).toBeGreaterThan(mean(careless));
      expect(careless.every((s) => s.stars <= 1)).toBe(true);
      expect(careful.every((s) => s.stars >= 1)).toBe(true);
    },
  );
  test('the day has three classes and one result', () => {
    const s = play('day', 9, 0.35);
    expect(s.stars).toBeLessThanOrEqual(9);
    expect(s.points).toBeGreaterThan(60);
  });
});
