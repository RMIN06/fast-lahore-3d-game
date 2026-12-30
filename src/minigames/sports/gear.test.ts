import { describe, expect, test } from 'vitest';
import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { BALLS, Flight, STEP } from './flight';
import { Path } from './keeping';
import { Net, catchBall } from './net';
import { forSport } from './outfit';
import type { Sheet } from './net';
import { Workshop, trianglesOf } from './props';
import { atOnce } from '../../systems/slices';
import { joinParts } from '../../realism/cull/join-parts';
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
  for (let i = 2; i < n.p.length; i += 3)
    most = Math.max(most, Math.abs(n.p[i]!));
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
    const boxes = [{ center: [0, 0, 0], u: [1, 0], half: [1, 1, 1] } as const];
    const cut = cutWorld(game, 'south', ['goal_net'], boxes, 'test');
    expect(cut.triangles).toBe(1);
    // The list keeps its length: the cut triangle has three times the same corner.
    expect(Array.from(g.index!.array)).toEqual([0, 0, 0, 3, 4, 5]);
    cut.restore();
    expect(g.index).toBe(full);
    expect(Array.from(g.index!.array)).toEqual([0, 1, 2, 3, 4, 5]);
    expect(cutWorld(game, 'north', ['goal_net'], boxes, 'x').triangles).toBe(0);
  });

  test('also when several parts are drawn by one mesh', () => {
    const material = new MeshBasicMaterial({ name: 'cement' });
    const parts = ['south', 'north'].map((name, i) => {
      const part = new Group();
      part.name = `part:${name}`;
      part.add(new Mesh(new BoxGeometry().translate(i * 5, 0, 0), material));
      return part;
    });
    const joined = atOnce(joinParts(parts));
    const world = new Group(),
      game = new Group();
    world.add(...parts, joined, game);
    const { index } = (joined.children[0] as Mesh).geometry;
    const before = Array.from(index!.array);
    const cut = cutWorld(
      game,
      'south',
      ['cement'],
      [{ center: [0, 0, 0], u: [1, 0], half: [1, 1, 1] }],
      'test',
    );
    expect(cut.triangles).toBe(12);
    const gone = Array.from(index!.array).slice(0, 36);
    expect(gone.every((v, i) => v === gone[i - (i % 3)])).toBe(true);
    expect(Array.from(index!.array).slice(36)).toEqual(before.slice(36));
    cut.restore();
    expect(Array.from(index!.array)).toEqual(before);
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

describe('clothes for sport', () => {
  /** A box from lo to hi; skin and shirt as the people's mask has them. */
  const part = (lo: number[], hi: number[], skin = 0, shirt = 0) => {
    const size = hi.map((h, i) => h - lo[i]!) as [number, number, number];
    const g = new BoxGeometry(...size, 2, 8, 2);
    g.translate(
      ...(lo.map((l, i) => l + size[i]! / 2) as [number, number, number]),
    );
    const n = g.getAttribute('position').count;
    const mask = new Float32Array(n * 4);
    for (let i = 0; i < n; i += 1) mask.set([0.8, skin, shirt, 0], i * 4);
    return g.setAttribute('mask', new BufferAttribute(mask, 4));
  };
  const body = (...parts: BufferGeometry[]) => {
    const geometry = mergeGeometries(parts);
    return { geometry, ranges: [{ start: 0, count: geometry.index!.count }] };
  };
  const joint = (name: string, k: number) =>
    [
      name.endsWith('_l') ? -0.12 : 0.12,
      name.startsWith('calf') ? 0.5 : 0.94,
      0,
    ][k]!;
  const shirt = part([-0.5, 0.92, -0.2], [0.5, 1.5, 0.05], 0, 1);
  const trousers = part([-0.25, 0.05, -0.12], [0.25, 1.05, 0.1]);
  const sack = part([-0.15, 1, 0.09], [0.15, 1.44, 0.26]);
  const strap = part([0.09, 1.2, -0.16], [0.16, 1.54, 0.09]);

  test('nobody plays with a backpack on', () => {
    const plain = body(shirt, trousers);
    // Nothing to change: the shared body itself is used.
    expect(forSport(plain, joint).geometry).toBe(plain.geometry);
    const loaded = body(shirt, trousers, sack, strap);
    const { bag, ranges, geometry } = forSport(loaded, joint);
    expect(bag).toBe(true);
    expect(geometry).not.toBe(loaded.geometry);
    expect(ranges[0]!.count).toBe(plain.ranges[0]!.count);
  });

  test('without the straps the skin of the neck stays under the shirt', () => {
    const head = part([-0.12, 1.46, -0.1], [0.12, 1.78, 0.04], 1);
    const lowest = (g: BufferGeometry, side: boolean) => {
      const at = g.getAttribute('position'),
        skin = g.getAttribute('mask');
      let low = 9;
      for (let i = 0; i < at.count; i += 1)
        if (skin.getY(i) > 0.5 && Math.abs(at.getX(i)) > 0.1 === side)
          low = Math.min(low, at.getY(i));
      return low;
    };
    const { geometry } = forSport(body(shirt, head, sack, strap), joint);
    expect(lowest(geometry, true)).toBeCloseTo(1.43, 3);
    expect(lowest(geometry, false)).toBeCloseTo(1.46, 3); // the throat stays
    const plain = body(shirt, head);
    expect(forSport(plain, joint).geometry).toBe(plain.geometry);
  });

  test('under a long kameez the trousers are slimmer, below the hem as before', () => {
    const kameez = part([-0.5, 0.55, -0.2], [0.5, 1.5, 0.15], 0, 1);
    const dressed = body(kameez, trousers);
    const { bag, geometry, ranges } = forSport(dressed, joint);
    expect(bag).toBe(false);
    expect(ranges[0]!.count).toBeLessThan(dressed.ranges[0]!.count);
    const was = dressed.geometry.getAttribute('position'),
      now = geometry.getAttribute('position');
    let slimmer = 0;
    for (let i = kameez.getAttribute('position').count; i < now.count; i += 1) {
      const moved = Math.abs(now.getZ(i) - was.getZ(i));
      if (was.getY(i) < 0.5) expect(moved).toBe(0);
      else if (was.getY(i) < 0.7 && Math.abs(was.getZ(i)) > 0.09)
        slimmer = Math.max(slimmer, moved);
    }
    expect(slimmer).toBeGreaterThan(0.03);
  });
});
