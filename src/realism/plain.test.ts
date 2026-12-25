import {
  BoxGeometry,
  BufferAttribute,
  Color,
  Group,
  Mesh,
  MeshBasicMaterial,
} from 'three';
import { expect, test } from 'vitest';
import { plainLook } from './materials';
import { joinPlain } from './plain';

const thing = (name: string, x: number) => {
  const mesh = new Mesh(
    new BoxGeometry(1, 1, 1),
    new MeshBasicMaterial({ name }),
  );
  mesh.position.x = x;
  return mesh;
};

test('plain colours of a part become one mesh that looks the same', () => {
  const part = new Group();
  const paint = thing('paint', 9);
  paint.geometry.setAttribute(
    'color',
    new BufferAttribute(new Float32Array(24 * 3).fill(0.25), 3),
  );
  part.add(thing('yellow', 0), thing('iron', 5), paint);
  part.add(thing('brick', 0), thing('white', 0), thing('line', 0));
  const material = new MeshBasicMaterial({ name: 'plain' });
  const joined = joinPlain(part, () => material, new Set(['line']))!;
  // Brick has a picture, `white` is cut by a game, `line` throws no shadow.
  expect(
    part.children.map((o) => ((o as Mesh).material as MeshBasicMaterial).name),
  ).toEqual(['brick', 'white', 'line', 'plain']);
  const g = joined.geometry,
    color = g.getAttribute('color'),
    surface = g.getAttribute('surface');
  expect(g.getAttribute('position').count).toBe(72);
  expect(g.index!.count).toBe(108);
  const yellow = plainLook('yellow')!;
  expect(color.getX(0)).toBeCloseTo(new Color(yellow.color).r, 3);
  expect(color.getX(50)).toBeCloseTo(0.25, 3);
  expect(surface.getX(30)).toBeCloseTo(plainLook('iron')!.roughness, 2);
  expect(surface.getY(30)).toBeCloseTo(plainLook('iron')!.metalness, 2);
  // Places and directions are those of the model.
  g.computeBoundingBox();
  expect(g.boundingBox!.min.x).toBeCloseTo(-0.5);
  expect(g.boundingBox!.max.x).toBeCloseTo(9.5);
  const n = g.getAttribute('normal');
  expect(Math.hypot(n.getX(7), n.getY(7), n.getZ(7))).toBeCloseTo(1, 2);
});

test('the leaf of a gate keeps its hinge', () => {
  const leaf = new Group();
  leaf.position.set(4, 0, 2);
  leaf.rotation.y = 1;
  leaf.add(thing('iron', 1), thing('metal', 2));
  const joined = joinPlain(leaf, () => new MeshBasicMaterial(), new Set())!;
  joined.geometry.computeBoundingBox();
  const { min, max } = joined.geometry.boundingBox!;
  expect([min.x, max.x, min.z, max.z].map((x) => +x.toFixed(4))).toEqual([
    0.5, 2.5, -0.5, 0.5,
  ]);
});

test('one plain mesh alone stays as it is', () => {
  const part = new Group();
  part.add(thing('yellow', 0), thing('brick', 0));
  expect(joinPlain(part, () => new MeshBasicMaterial(), new Set())).toBe(
    undefined,
  );
  expect(part.children).toHaveLength(2);
});
