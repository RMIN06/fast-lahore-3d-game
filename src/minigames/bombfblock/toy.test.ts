import { Group, Mesh } from 'three';
import { describe, expect, test } from 'vitest';
import { COVER, COVERS, coverSkin, CoverUp, freeShare } from './covers';
import { bombData } from './data';
import { TIN, ToyBox, ToyKit } from './toy';

const triangles = (g: Group) => {
  let n = 0,
    meshes = 0;
  g.traverse((o) => {
    if (!(o instanceof Mesh)) return;
    meshes += 1;
    const geo = (o as Mesh).geometry;
    n += (geo.index?.count ?? geo.getAttribute('position').count) / 3;
  });
  return { n, meshes };
};

describe('the toy box', () => {
  test('is cheap: one mesh for everything that stands still', () => {
    const kit = new ToyKit(),
      all = new Group();
    new ToyBox(all, kit);
    const { n, meshes } = triangles(all);
    expect(meshes).toBe(3);
    expect(n).toBeLessThan(4500);
    kit.dispose();
  });
  test('its clock jumps once a second', () => {
    const kit = new ToyKit(),
      box = new ToyBox(new Group(), kit),
      hand = () => box.group.children[2]!.rotation.z;
    box.tick(4.5);
    const a = hand();
    box.tick(4.9);
    expect(hand()).toBe(a);
    box.tick(5.5);
    expect(hand()).toBeCloseTo(a - Math.PI / 6);
    kit.dispose();
  });
});

describe('the covers', () => {
  const lifts = bombData.hides.map(
    (h) => [h.id, h.cover, h.lift ?? 0] as const,
  );
  test.each(lifts)(
    '%s: a corner is to be seen, never the box',
    (_, kind, lift) => {
      // From where one comes, at the height of the eyes.
      for (const far of [4, 7, 12]) {
        const free = freeShare(COVER[kind].shade(lift), TIN, lift, [
          0,
          1.6,
          far,
        ]);
        expect(free, `${kind} at ${far} m`).toBeLessThanOrEqual(0.4);
        expect(free, `${kind} at ${far} m`).toBeGreaterThan(0.02);
      }
    },
  );
  test('every kind is used, and a box on a wall has its wall', () => {
    expect(new Set(bombData.hides.map((h) => h.cover)).size).toBe(
      COVERS.length,
    );
    for (const h of bombData.hides)
      expect(h.lift !== undefined).toBe(h.cover === 'pot');
  });
  test.each(COVERS)('%s: at most two meshes, and it makes way', (kind) => {
    const all = new Group(),
      skin = coverSkin(),
      c = new CoverUp(all, skin, kind, [0, 0, 0], 0, kind === 'pot' ? 0.6 : 0);
    const { n, meshes } = triangles(all);
    expect(meshes).toBeLessThanOrEqual(2);
    expect(n).toBeLessThan(1800);
    const loose = c.group.children.at(-1)!;
    c.open(0);
    expect(loose.position.length()).toBeLessThan(0.05);
    c.open(1);
    expect(
      loose.position.length() + Math.abs(loose.rotation.x + loose.rotation.z),
    ).toBeGreaterThan(0.3);
    c.dispose();
    expect(all.children).toHaveLength(0);
    skin.dispose();
  });
});
