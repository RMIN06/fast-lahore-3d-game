import { beforeAll, describe, expect, test, vi } from 'vitest';
import { Box3, Mesh, Vector3 } from 'three';
import type { Object3D } from 'three';
import { ITEMS } from './data';
import {
  buildBox,
  buildClue,
  buildItem,
  buildLanterns,
  ITEM_MODELS,
  wheelTurn,
} from './models';
import { SHOWN } from './schema';

// Pictures are drawn on a canvas; here every drawing call simply does nothing.
beforeAll(() => {
  const ink: unknown = new Proxy(
    {},
    {
      get: () => () => ({ addColorStop: () => undefined }),
      set: () => true,
    },
  );
  vi.stubGlobal('document', {
    createElement: () => ({ width: 0, height: 0, getContext: () => ink }),
  });
});
const triangles = (o: Object3D) => {
  let sum = 0;
  o.traverse((m) => {
    if (!(m instanceof Mesh)) return;
    const g = (m as Mesh).geometry;
    sum += (g.index?.count ?? g.attributes.position!.count) / 3;
  });
  return sum;
};
const meshes = (o: Object3D) => {
  let sum = 0;
  o.traverse((m) => (sum += Number(m instanceof Mesh)));
  return sum;
};
const size = (o: Object3D) => {
  o.updateMatrixWorld(true);
  return new Box3().setFromObject(o).getSize(new Vector3());
};

test('every thing on the shelf has a model, and no model is left over', () => {
  expect([...ITEM_MODELS].sort()).toEqual(ITEMS.map((i) => i.id).sort());
});

describe.each(ITEMS.map((i) => i.id))('%s', (id) => {
  test('is small, light and sound', () => {
    const { group, dispose } = buildItem(id);
    const { x, y, z } = size(group);
    expect(Math.max(x, y, z)).toBeGreaterThan(0.12);
    expect(Math.max(x, y, z)).toBeLessThan(0.42);
    expect([x, y, z].every(Number.isFinite)).toBe(true);
    expect(triangles(group)).toBeLessThan(26_000);
    // Each mesh is a draw call, and a room has 250 of them for everything.
    expect(meshes(group)).toBeLessThanOrEqual(8);
    dispose();
  });
});

test.each(SHOWN)('clue "%s" can be built', (show) => {
  const { group, dispose } = buildClue(show);
  expect(group.children.length).toBeGreaterThan(0);
  dispose();
});

test('the box has four wheels and a lid; ten digits go once around', () => {
  const { parts } = buildBox('key');
  expect(Object.keys(parts).sort()).toEqual(
    ['lid', 'treasure', 'wheel0', 'wheel1', 'wheel2', 'wheel3'].sort(),
  );
  expect(wheelTurn(9) - wheelTurn(0)).toBeCloseTo(Math.PI * 1.8);
});

test('lanterns only rise', () => {
  const l = buildLanterns(12);
  expect(() => l.rise(10, 0, 0, 0)).not.toThrow();
  l.dispose();
});
