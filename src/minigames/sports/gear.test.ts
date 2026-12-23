import { describe, expect, test } from 'vitest';
import {
  BufferAttribute,
  BufferGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
} from 'three';
import { BALLS, Flight, STEP } from './flight';
import { Path } from './keeping';
import { Net, catchBall } from './net';
import type { Sheet } from './net';
import { Workshop, trianglesOf } from './props';
import { cutWorld } from './worldcut';

// Equipment, nets and the small helpers behind the five sports.

const flat = new MeshBasicMaterial();
const wall = (cols: number, rows: number) =>
  new Net(
    {
      cols,
      rows,
      at: (c, r, o) => {
        o[0] = c * 0.15;
        o[1] = 2 - r * 0.15;
        o[2] = 0;
        o[3] = o[0];
        o[4] = o[1];
      },
      held: (c, r) => (r === 0 || c === 0 || c === cols ? 1 : 0),
      pull: 16,
      calm: 2.4,
      tight: 0.7,
    },
    flat,
  );
/** How far the net hangs from its rest place at most. */
const bulge = (n: Net) => {
  let most = 0;
  for (let i = 2; i < n.p.length; i += 3) most = Math.max(most, Math.abs(n.p[i]!));
  return most;
};

describe('equipment', () => {
  test('all of it together stays far below 80 000 triangles', () => {
    const shop = new Workshop();
    const sum = (...list: Group[] | Mesh[]) =>
      list.reduce((n, o) => n + trianglesOf(o), 0);
    const white = 0xeeeeee;
    const cricket =
      sum(shop.ball('cricket')) +
      2 * sum(shop.bat(white)) +
      2 * sum(shop.wicket(0.1).group) +
      4 * sum(shop.pad(0.5, 1)) +
      4 * sum(shop.glove(1)) +
      2 * sum(shop.keeperGlove(1)) +
      2 * sum(shop.helmet(0.12, white));
    const total =
      cricket +
      sum(shop.ball('futsal')) +
      2 * sum(shop.ball('basketball')) +
      sum(shop.ring(0.23, 0.4)) +
      sum(shop.ball('tabletennis')) +
      sum(shop.table(0.76)) +
      2 * sum(shop.paddle()) +
      sum(shop.shuttle()) +
      2 * sum(shop.racket(white, white));
    expect(cricket).toBeGreaterThan(5_000);
    expect(total).toBeLessThan(80_000);
    shop.dispose();
  });
});

describe('nets', () => {
  test('bulge when hit, then hang still again and cost nothing', () => {
    const net = wall(12, 10);
    expect(net.asleep).toBe(true);
    net.poke(0.9, 1.2, 0, 0.25, 0, 0, 14);
    net.shake(0.9, 1.2, 0, 1.2, 0, 0, 5);
    expect(net.asleep).toBe(false);
    let most = 0;
    for (let i = 0; i < 30; i += 1) {
      net.update(1 / 60);
      most = Math.max(most, bulge(net));
    }
    expect(most).toBeGreaterThan(0.04);
    expect(most).toBeLessThan(0.9);
    for (let i = 0; i < 60 * 12 && !net.asleep; i += 1) net.update(1 / 60);
    expect(net.asleep).toBe(true);
    expect(bulge(net)).toBeLessThan(0.02);
    net.dispose();
  });
  test('move the same way at 30 and 120 frames', () => {
    const [a, b] = [wall(8, 8), wall(8, 8)];
    for (const n of [a, b]) n.shake(0.6, 1.4, 0, 1, 0, 0, 6);
    for (let i = 0; i < 15; i += 1) a.update(1 / 30);
    for (let i = 0; i < 60; i += 1) b.update(1 / 120);
    expect(Math.abs(bulge(a) - bulge(b))).toBeLessThan(0.02);
  });
  test('a goal net stops a hard shot within its depth', () => {
    const ball = new Flight(BALLS.futsal);
    const back: Sheet = { x: 0, y: 0, z: 1, nx: 0, ny: 0, nz: 1 };
    ball.place(0, 1, 0);
    ball.launch(0, 2, 16);
    let far = 0;
    for (let i = 0; i < 240; i += 1) {
      ball.step(STEP);
      catchBall(ball, [back], STEP);
      far = Math.max(far, ball.z);
    }
    expect(far).toBeLessThan(1.75);
    expect(ball.speed).toBeLessThan(5);
  });
});

describe('pieces the campus already shows', () => {
  test('are left out during a game and put back afterwards', () => {
    const g = new BufferGeometry();
    // Two triangles: one near the origin, one ten metres away.
    const xs = [0, 0.2, 0, 10, 10.2, 10];
    g.setAttribute(
      'position',
      new BufferAttribute(
        new Float32Array(xs.flatMap((x, i) => [x, i % 3 === 2 ? 0.2 : 0, 0])),
        3,
      ),
    );
    g.setIndex([0, 1, 2, 3, 4, 5]);
    const full = g.index;
    const material = new MeshBasicMaterial();
    material.name = 'goal_net';
    const world = new Group(),
      part = new Group(),
      game = new Group();
    part.name = 'part:south';
    part.add(new Mesh(g, material));
    world.add(part, game);
    const boxes = [
      { center: [0, 0, 0], u: [1, 0], half: [1, 1, 1] } as const,
    ];
    const cut = cutWorld(game, 'south', ['goal_net'], boxes, 'test');
    expect(cut.triangles).toBe(1);
    expect(Array.from(g.index!.array)).toEqual([3, 4, 5]);
    cut.restore();
    expect(g.index).toBe(full);
    expect(cutWorld(game, 'north', ['goal_net'], boxes, 'x').triangles).toBe(0);
  });
});

describe('going after a ball', () => {
  test('a runner meets a rolling ball ahead of it, not where it is now', () => {
    const ball = new Flight(BALLS.futsal);
    ball.place(0, ball.spec.radius, 0);
    ball.rolling = true;
    ball.launch(6, 0, 0);
    ball.rolling = true;
    const path = new Path(ball);
    path.plan(ball);
    const i = path.meet(4, 3, 4, 0.6);
    const x = path.at[i * 3]!;
    expect(x).toBeGreaterThan(1.5);
    expect(Math.hypot(x - 4, 3) / 4).toBeLessThanOrEqual(i * path.gap);
  });
});
