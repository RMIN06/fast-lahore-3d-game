import { beforeEach, expect, test } from 'vitest';
import { Matrix4, Object3D, Vector3 } from 'three';
import { bend, moveBy } from '../realism/plants-lod';
import { flat, LIE, MOST, RISE } from './flat';
import type { Look } from './flat';

// Plants that a vehicle has pressed down, and that get up again.

const HERE: Look = { x: 0, z: -5, dx: 0, dz: 1 };
const AWAY: Look = { x: 0, z: -40, dx: 0, dz: 1 };
const run = (seconds: number, look: Look, held?: () => boolean) => {
  for (let i = 0; i < seconds * 20; i += 1) flat.update(0.05, look, held);
};
beforeEach(() =>
  flat.grow([
    { kind: 'rose', x: 0, z: 0 },
    { kind: 'marigold', x: 0.5, z: 0 },
    { kind: 'rose', x: 3, z: 0 },
    { kind: 'mango', x: 0, z: 0 },
    { kind: 'cycad', x: 8, z: 0 },
    { kind: 'petunia', x: 0, z: 0, y: 7 },
    { kind: 'hedge', x: 0.1, z: 0 },
  ]),
);

test('flat under the wheel, and only what is there', () => {
  flat.fence(6);
  const before = flat.count;
  expect(flat.at(0)).toBeUndefined();
  expect(flat.flatten(0, 0, 0.6, 1, 0)).toBe(2);
  expect(flat.count).not.toBe(before);
  run(1, HERE);
  expect(flat.at(0)).toMatchObject({ down: 1, yaw: 1 });
  expect(flat.isFlat(1)).toBe(true);
  // Beside it, a tree, a balcony, and a hedge that has a box of its own.
  for (const i of [2, 3, 5, 6]) expect(flat.at(i)).toBeUndefined();
  // The wheel behind it changes nothing, and nothing is drawn anew for it.
  const now = flat.count;
  expect(flat.flatten(0, 0, 0.6, 2, 0)).toBe(0);
  run(1, HERE);
  expect(flat.count).toBe(now);
});

test('they get up after a while, but not before the eyes', () => {
  flat.flatten(0, 0, 0.2, 0, 0);
  run(LIE - 1, AWAY);
  expect(flat.isFlat(0)).toBe(true);
  run(20, HERE);
  expect(flat.isFlat(0)).toBe(true);
  // Something stands on it.
  run(5, AWAY, () => true);
  expect(flat.isFlat(0)).toBe(true);
  run(RISE / 2, { ...HERE, dz: -1 });
  const half = flat.at(0)!.down;
  expect(half).toBeGreaterThan(0.2);
  expect(half).toBeLessThan(0.8);
  run(RISE, HERE);
  expect(flat.at(0)).toBeUndefined();
  expect(flat.lying).toBe(0);
});

test('one with a stem only shakes', () => {
  expect(flat.flatten(8, 0, 0.3, 0, 0)).toBe(1);
  let most = 0;
  for (let i = 0; i < 60; i += 1) {
    flat.update(1 / 60, HERE);
    most = Math.max(most, flat.at(4)?.down ?? 0);
  }
  expect(most).toBeGreaterThan(0.02);
  expect(most).toBeLessThan(0.2);
  expect(flat.at(4)).toBeUndefined();
});

test('never too many: the oldest gets up first', () => {
  flat.grow(
    Array.from({ length: MOST + 30 }, (_, i) => ({
      kind: 'rose' as const,
      x: i,
      z: 0,
    })),
  );
  for (let i = 0; i < MOST + 30; i += 1) flat.lay(i, 0);
  run(RISE + 0.5, HERE);
  expect(flat.lying).toBe(MOST);
  expect(flat.at(29)).toBeUndefined();
  expect(flat.isFlat(30)).toBe(true);
  flat.home();
  expect(flat.lying).toBe(0);
  expect(flat.at(60)).toBeUndefined();
});

test('the picture: low, laid along the way, its foot where it was', () => {
  const m = new Object3D();
  m.position.set(4, 0.2, -3);
  m.rotation.y = 0.7;
  m.scale.set(1.1, 0.9, 1.1);
  m.updateMatrix();
  const from = new Float32Array([
    ...new Array<number>(16).fill(0),
    ...m.matrix.elements,
  ]);
  const out = new Matrix4().fromArray(
    bend(from, 1, 1, 0, new Float32Array(16)),
  );
  const foot = new Vector3().applyMatrix4(out),
    top = new Vector3(0, 1, 0).applyMatrix4(out);
  [4, 0.2, -3].forEach((v, k) => expect(foot.toArray()[k]).toBeCloseTo(v, 5));
  expect(top.y - foot.y).toBeCloseTo(0.9 * 0.2, 5);
  // Yaw 0: along +x.
  expect(top.x - foot.x).toBeGreaterThan(0.4);
  expect(top.z - foot.z).toBeCloseTo(0, 5);
  // Upright it is the same matrix.
  bend(from, 1, 0, 2, new Float32Array(16)).forEach((v, k) =>
    expect(v).toBeCloseTo(from[16 + k]!, 5),
  );
});

test('a plant in a thrown pot goes with it, and no wheel lays it down', () => {
  const by = new Matrix4().makeRotationZ(1).setPosition(3, 1, 0);
  const at = new Matrix4().makeTranslation(5, 0.4, 2);
  const out = moveBy(by.elements, at.elements, 0, new Float32Array(16));
  by.multiply(at).elements.forEach((v, k) => expect(out[k]).toBeCloseTo(v, 5));
  const before = flat.count;
  flat.carry(0, by.elements);
  expect(flat.carried(0)).toBe(by.elements);
  expect(flat.lay(0, 0)).toBe(false);
  flat.stir();
  expect(flat.count).toBeGreaterThan(before);
  flat.carry(0, undefined);
  expect(flat.carried(0)).toBeUndefined();
  expect(flat.lay(0, 0)).toBe(true);
  flat.home();
});
