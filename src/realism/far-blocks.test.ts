import {
  BoxGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
} from 'three';
import { expect, test } from 'vitest';
import { joinFar } from './far-blocks';

const brick = new MeshBasicMaterial({ name: 'brick' }),
  glass = new MeshBasicMaterial({ name: 'glass' });
const block = (x: number, ...of: MeshBasicMaterial[]) => {
  const g = new Group();
  g.position.x = x;
  for (const m of of)
    g.add(new Mesh(m === brick ? new BoxGeometry() : new PlaneGeometry(), m));
  return g;
};

test('one mesh per material shows exactly the buildings asked for', () => {
  const far = joinFar(
    new Map([
      ['A', block(10, brick, glass)],
      ['B', block(20, brick)],
      ['C', block(30, brick, glass)],
    ]),
  );
  const [walls, panes] = far.group.children as Mesh[];
  expect(far.group.children).toHaveLength(2);
  /** Where the triangles stand that are drawn now. */
  const seen = (mesh: Mesh) => {
    if (!mesh.visible) return [];
    const { index, drawRange, attributes } = mesh.geometry;
    const at = new Set<number>();
    for (let i = 0; i < drawRange.count; i += 1)
      at.add(
        Math.round(attributes['position']!.getX(index!.getX(i)) / 10) * 10,
      );
    return [...at].sort((a, b) => a - b);
  };
  expect(seen(walls!)).toEqual([]);
  far.show(new Set(['A', 'C']));
  expect([seen(walls!), seen(panes!)]).toEqual([
    [10, 30],
    [10, 30],
  ]);
  far.show(new Set(['B']));
  expect([seen(walls!), seen(panes!)]).toEqual([[20], []]);
  far.show(new Set(['A', 'B', 'C']));
  expect(seen(walls!)).toEqual([10, 20, 30]);
  expect(walls!.geometry.drawRange.count).toBe(3 * 36);
});
