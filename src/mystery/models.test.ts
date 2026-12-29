import { beforeAll, describe, expect, test, vi } from 'vitest';
import { Box3, Group, Mesh, MeshStandardMaterial, Vector3 } from 'three';
import type { Material, Object3D } from 'three';
import { ITEMS } from './data';
import {
  buildBox,
  buildClue,
  buildItem,
  buildLanterns,
  ITEM_MODELS,
  wheelTurn,
} from './models';
import { buildCover, STROKES } from './covers';
import type { HandGoal } from './covers';
import { mysterySamples, shaderKind } from './prepare';
import {
  buildEmptyTable,
  buildRoll,
  buildSamosa,
  buildToyCamera,
  PaperSwarm,
} from './props';
import { COVERS, SHOWN } from './schema';
import { TornPhoto } from './torn-photo';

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

const photo = () => {
  const group = new Group();
  group.add(...new TornPhoto(['a', 'b', 'c', 'd'], 'e', [1, 2, 3, 4]).pieces);
  // The strips of tape are made in play.ts.
  group.add(
    new Mesh(undefined, new MeshStandardMaterial({ transparent: true })),
  );
  return group;
};

describe.each(COVERS)('cover "%s"', (cover) => {
  test('a whole search moves it aside, with a sound for every stroke', () => {
    const thing = buildCover(cover);
    const goal = (): HandGoal => ({
      at: new Vector3(),
      curl: 0,
      twist: 0,
      wrist: 0,
    });
    const hands: [HandGoal, HandGoal] = [goal(), goal()];
    const heard: string[] = [];
    let furthest = 0;
    for (let i = 0; i <= 240; i += 1) {
      thing.move(i / 240, 1 / 60, hands, (s) => heard.push(s));
      for (const h of hands) furthest = Math.max(furthest, h.at.length());
    }
    expect(heard.length).toBeGreaterThanOrEqual(STROKES);
    expect(Number.isFinite(furthest)).toBe(true);
    // Arms are not longer than that from where one kneels.
    expect(furthest).toBeLessThan(1.3);
    thing.dispose();
    expect(thing.group.parent).toBeNull();
  });
});

test('the shader of every thing is prepared before play', () => {
  const kinds = (o: Object3D) => {
    const found = new Set<string>();
    o.traverse((m) => {
      if (m instanceof Mesh)
        for (const x of [m.material].flat() as Material[])
          found.add(shaderKind(m, x));
    });
    return [...found];
  };
  const prepared = new Set(kinds(mysterySamples()));
  const things: [string, Object3D][] = [
    ...ITEM_MODELS.map((id): [string, Object3D] => [id, buildItem(id).group]),
    ...SHOWN.map((show): [string, Object3D] => [show, buildClue(show).group]),
    ...COVERS.flatMap((cover) =>
      [true, false].map((box): [string, Object3D] => [
        cover,
        buildCover(cover, box).group,
      ]),
    ),
    ['table', buildEmptyTable().group],
    ['roll', buildRoll().group],
    ['samosa', buildSamosa().group],
    ['toy camera', buildToyCamera().group],
    ['confetti', new PaperSwarm('confetti', 3).group],
    ['butterflies', new PaperSwarm('butterflies', 3).group],
    ['photo', photo()],
    ['box', buildBox('key').group],
    ['box', buildBox('letter').group],
    ['box', buildBox('medal').group],
    ['lanterns', buildLanterns(2).group],
  ];
  const used = new Set<string>();
  for (const [name, o] of things)
    for (const kind of kinds(o)) {
      expect(prepared, `${name} needs its own sample`).toContain(kind);
      used.add(kind);
    }
  expect([...prepared].filter((kind) => !used.has(kind))).toEqual([]);
});

test('lanterns only rise', () => {
  const l = buildLanterns(12);
  expect(() => l.rise(10, 0, 0, 0)).not.toThrow();
  l.dispose();
});
