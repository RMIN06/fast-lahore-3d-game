import {
  BoxGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
} from 'three';
import type { Material } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { expect, test, vi } from 'vitest';
import { openShell, outsideBy, prepareShell } from './shell';
import type { Shape } from './shell';

/** A house of 20 x 10 m with rooms in its middle 10 m, and a door to the south. */
const shape: Shape = {
  outline: [
    [0, 0],
    [20, 0],
    [20, 10],
    [0, 10],
  ],
  layout: {
    frame: { origin: [0, 0], u: [1, 0], v: [0, 1] },
    interior: { u0: 0.5, u1: 10, v0: 0.5, v1: 9.5 },
    doors: [
      { vestibule: { u0: 4, u1: 6, v0: 9.5, v1: 10 } } as never,
    ] as Shape['layout']['doors'],
    terraces: [],
  },
};
const box = (w: number, d: number, x: number, z: number) =>
  new BoxGeometry(w, 3, d).translate(x, 1.5, z);
const own = new MeshStandardMaterial({ name: 'brick' });

/** The middles of the triangles that are drawn in their own colours. */
function seen(mesh: Mesh): number[][] {
  const { index, groups } = mesh.geometry;
  if (!Array.isArray(mesh.material)) return [];
  const [first] = groups;
  const at = mesh.geometry.getAttribute('position');
  const out: number[][] = [];
  for (let i = first!.start; i < first!.start + first!.count; i += 3)
    out.push(
      [at.getX.bind(at), at.getZ.bind(at)].map(
        (of) =>
          (of(index!.getX(i)) +
            of(index!.getX(i + 1)) +
            of(index!.getX(i + 2))) /
          3,
      ),
    );
  return out;
}

test('from inside, a terrace in the facade stays; the wall over it goes', () => {
  const terrace = {
    floorId: '1',
    base: 4,
    outward: [0, -1],
    balcony: [3, 9],
    spec: {
      edge: [
        [0, 0],
        [20, 0],
      ],
      recess: [4, 8],
      back: 1,
      height: 3,
      out: 1.5,
    },
  } as unknown as Shape['layout']['terraces'][number];
  const at = (y: number) => box(4, 0.8, 6, 0.4).translate(0, y, 0);
  const mesh = new Mesh(mergeGeometries([at(4), at(9)]), own);
  const undo = openShell(new Group().add(mesh), {
    ...shape,
    layout: { ...shape.layout, terraces: [terrace] },
  });
  expect(seen(mesh)).toHaveLength(12);
  undo();
});

test('distance from an outline', () => {
  expect(outsideBy(shape.outline, 10, 13)).toBeCloseTo(3);
  expect(outsideBy(shape.outline, 23, 14)).toBeCloseTo(5);
  expect(outsideBy(shape.outline, 10, 9)).toBeCloseTo(-1);
});

test('from inside, walls are gone; the porch and the wing without rooms stay', () => {
  const walls = box(0.3, 10, 0.15, 5);
  const porch = box(3, 3, 5, 12);
  const wing = box(5, 9, 17, 5);
  const mesh = new Mesh(mergeGeometries([walls, porch, wing]), own);
  mesh.castShadow = true;
  const order = [...mesh.geometry.index!.array].sort((a, b) => a - b);
  const door = new Mesh(
    box(2, 0.2, 5, 10),
    new MeshBasicMaterial({ name: 'doorway' }),
  );
  const pane = new Mesh(box(0.1, 1, 0, 5), own);
  const block = new Group().add(mesh, door, pane);

  const undo = openShell(block, shape);
  const drawn = seen(mesh);
  expect(drawn).toHaveLength(24); // two whole boxes
  expect(drawn.some(([x, z]) => x! < 7 && z! > 10)).toBe(true);
  expect(drawn.some(([x]) => x! > 14)).toBe(true);
  expect(drawn.some(([x]) => x! < 1)).toBe(false);
  // The rest still throws its shadow, and no triangle was lost.
  const [, hidden] = mesh.material as unknown as Material[];
  expect(hidden).toMatchObject({ visible: true, colorWrite: false });
  expect([...mesh.geometry.index!.array].sort((a, b) => a - b)).toEqual(order);
  // What throws no shadow is not drawn at all; the dark door box is not ours.
  expect((pane.material as Material).visible).toBe(false);
  expect((door.material as Material).name).toBe('doorway');

  undo();
  expect(mesh.material).toBe(own);
  expect(pane.material).toBe(own);
});

test('somebody may be inside before the block is prepared', async () => {
  const mesh = new Mesh(
    mergeGeometries([box(0.3, 10, 0.15, 5), box(3, 3, 5, 12)]),
    own,
  );
  const block = new Group().add(mesh);
  const undo = openShell(block, shape);
  expect(mesh.material).toHaveLength(2);
  await prepareShell(block, shape, () => Promise.resolve());
  expect(seen(mesh)).toHaveLength(12);
  undo();
  expect(mesh.material).toBe(own);
});

test('a big part is split in pieces, also when somebody walks in meanwhile', async () => {
  const big = () =>
    new Mesh(
      mergeGeometries([
        new BoxGeometry(0.3, 3, 10, 1, 40, 40).translate(0.15, 1.5, 5),
        box(3, 3, 5, 12),
      ]),
      own,
    );
  const order = (m: Mesh) => [...m.geometry.index!.array];
  const once = big();
  openShell(new Group().add(once), shape);
  // Every look at the clock is 10 ms later.
  let now = 0;
  const clock = vi
    .spyOn(performance, 'now')
    .mockImplementation(() => (now += 10));
  for (const early of [false, true]) {
    const mesh = big(),
      block = new Group().add(mesh);
    let rests = 0;
    await prepareShell(block, shape, () => {
      rests += 1;
      if (early && rests === 2) openShell(block, shape);
      else if (rests < 3) expect(mesh.geometry.groups).toEqual([]);
      return Promise.resolve();
    });
    expect(rests).toBeGreaterThan(3);
    expect(order(mesh)).toEqual(order(once));
  }
  clock.mockRestore();
});

test('a passage through the wing takes the walls away that cross it, on its floor only', () => {
  const across = box(1.9, 0.3, 17, 3),
    beside = box(0.3, 9, 19.8, 5),
    above = box(5, 0.3, 17, 3).translate(0, 4, 0);
  const mesh = new Mesh(mergeGeometries([across, beside, above]), own);
  const undo = openShell(new Group().add(mesh), {
    ...shape,
    passages: [
      {
        frame: shape.layout.frame,
        rect: { u0: 16, u1: 18, v0: 1, v1: 9 },
        y0: -0.2,
        y1: 3.5,
      },
    ],
  });
  const at = mesh.geometry.getAttribute('position');
  const [first] = mesh.geometry.groups,
    { array } = mesh.geometry.index!;
  const left = new Set(
    [...array.slice(first!.start, first!.start + first!.count)].map((i) =>
      at.getX(i) > 19.5 ? 'beside' : at.getY(i) > 3.6 ? 'above' : 'across',
    ),
  );
  expect([...left].sort()).toEqual(['above', 'beside']);
  undo();
});
