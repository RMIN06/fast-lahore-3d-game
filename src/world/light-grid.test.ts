import { existsSync, readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import {
  decodeLight,
  emptyLight,
  encodeLight,
  heightOf,
  LAMP_FULL,
  LIGHT_GRID,
  NUMBERS,
  PICTURE,
  texel,
} from './light-grid';

const { nx, nz, layers } = LIGHT_GRID;
const count = nx * nz * layers;
const FILE = 'public/world/light.bin';

/** One point of the map as the shader reads it: eight numbers from 0 to 1. */
const read = (picture: Uint8Array, x: number, y: number, z: number) =>
  Array.from({ length: NUMBERS }, (_, k) => picture[texel(x, y, z, k)]! / 255);

function whole(file: Uint8Array): Uint8Array {
  const picture = emptyLight();
  for (let k = 0; k < NUMBERS; k += 1) decodeLight(file, k, picture);
  return picture;
}

test('what is written comes back, at its place in the picture', () => {
  const values = new Float32Array(count * 8),
    inside = new Uint8Array(count);
  const at = (x: number, y: number, z: number) => (y * nz + z) * nx + x;
  for (let i = 0; i < count; i += 1)
    // Every point another one, with steep changes between neighbours.
    values.set(
      [
        ((i * 7) % 50) / 100,
        ((i * 13) % 50) / 100 - 0.25,
        0.25,
        -((i % 31) / 124),
        (i % 11) / 40,
        ((i >> 5) % 9) / 40,
        ((i % 17) / 17) * LAMP_FULL,
        (i % 5) / 5,
      ],
      i * 8,
    );
  inside[at(100, 3, 200)] = 1;
  const picture = whole(encodeLight({ values, inside }));
  for (const [x, y, z] of [
    [0, 0, 0],
    [nx - 1, layers - 1, nz - 1],
    [17, 5, 201],
    [225, 4, 0],
  ] as const) {
    const v = values.subarray(at(x, y, z) * 8, at(x, y, z) * 8 + 8),
      got = read(picture, x, y, z);
    const near = (k: number, wanted: number) =>
      expect(Math.abs(got[k]! - wanted), `${x} ${y} ${z}, ${k}`).toBeLessThan(
        0.012,
      );
    near(0, v[0]! * 2);
    near(1, v[1]! * 2 + 0.5);
    near(2, v[2]! * 2 + 0.5);
    near(3, v[3]! * 2 + 0.5);
    near(4, v[4]! * 2);
    near(5, v[5]! * 2);
    near(6, Math.sqrt(v[6]! / LAMP_FULL));
    near(7, Math.sqrt(v[7]!));
  }
  // Rooms: a whole open sky and nothing else, so that nothing changes there.
  const room = read(picture, 100, 3, 200);
  expect(room[0]).toBe(1);
  expect(room[2]).toBe(1);
  expect(room.slice(4)).toEqual([0, 0, 0, 0]);
}, 30_000);

test('a file of another size is refused', () => {
  expect(() => decodeLight(new Uint8Array(12), 0, emptyLight())).toThrow(
    /light.bin/,
  );
});

test('the picture fits every graphics chip, and the heights grow', () => {
  expect(Math.max(PICTURE.width, PICTURE.height)).toBeLessThanOrEqual(4096);
  expect(heightOf(0)).toBeCloseTo(0.35);
  for (let i = 1; i < layers; i += 1)
    expect(heightOf(i)).toBeGreaterThan(heightOf(i - 1));
});

test('the baked file: open sky at the edge, shade and lamps in the middle', () => {
  expect(existsSync(FILE), 'run scripts/bake-light.ts').toBe(true);
  const picture = whole(new Uint8Array(readFileSync(FILE)));
  const [sky, , up] = read(picture, 0, 0, 0);
  expect(sky).toBeGreaterThan(0.95);
  expect(up).toBeGreaterThan(0.95);
  let shade = 0,
    lamps = 0,
    brick = 0,
    lawn = 0;
  for (let z = 0; z < nz; z += 1)
    for (let x = 0; x < nx; x += 1) {
      const p = read(picture, x, 1, z);
      if (p[0]! < 0.5) shade += 1;
      if (p[4]! > 0.1) brick += 1;
      if (p[5]! > 0.1) lawn += 1;
      if (p[6]! > 0.4) lamps += 1;
    }
  // Square metres of the campus.
  expect(shade).toBeGreaterThan(1000);
  expect(brick).toBeGreaterThan(1000);
  expect(lawn).toBeGreaterThan(1000);
  expect(lamps).toBeGreaterThan(500);
}, 30_000);
