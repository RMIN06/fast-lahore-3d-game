import { readdirSync, readFileSync } from 'node:fs';
import {
  BufferGeometry,
  Int8BufferAttribute,
  InterleavedBuffer,
  InterleavedBufferAttribute,
  Mesh,
  Vector3,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { expect, test } from 'vitest';
import { modelsReady, readModel } from '../../scripts/model-file.mjs';
import { tidyNormals } from './models';

const FOLDER = 'public/world/';
const names = readdirSync(FOLDER, { recursive: true, encoding: 'utf8' })
  .map((f) => f.replaceAll('\\', '/'))
  .filter((f) => f.endsWith('.glb') && !/people\/(acts-|clips|socks)/.test(f));

test('every model is packed for the game: run `node scripts/pack-models.mjs` after an export', () => {
  const plain = names.filter((name) => {
    const file = readFileSync(FOLDER + name);
    return !file
      .subarray(20, 20 + file.readUInt32LE(12))
      .includes('EXT_meshopt_compression');
  });
  expect(names.length).toBeGreaterThan(30);
  expect(plain).toEqual([]);
});

test('places are counted in whole steps from one zero, so parts meet without a gap', async () => {
  await modelsReady();
  for (const name of ['courtyard.glb', 'block-A.glb', 'block-A-far.glb']) {
    const model = readModel(readFileSync(FOLDER + name));
    for (const primitive of model.json.meshes.flatMap((m) => m.primitives)) {
      const { index, attributes } = model.mesh(primitive),
        at = attributes.POSITION!.values;
      expect(at.every((v) => Number.isInteger(v * 1024))).toBe(true);
      expect(index.every((i) => i * 3 < at.length)).toBe(true);
      const n = attributes.NORMAL!.values;
      for (let i = 0; i < n.length; i += 300)
        expect(Math.hypot(n[i]!, n[i + 1]!, n[i + 2]!)).toBeCloseTo(1, 1);
    }
  }
});

test('normals of three bytes and an empty one become ordinary ones', () => {
  const g = new BufferGeometry();
  const rows = new InterleavedBuffer(
    new Int8Array([127, 0, 0, 0, 0, 127, 0, 0, 0, 0, -127, 0]),
    4,
  );
  g.setAttribute('normal', new InterleavedBufferAttribute(rows, 3, 0, true));
  tidyNormals(new Mesh(g));
  const n = g.getAttribute('normal');
  expect(n).not.toBeInstanceOf(InterleavedBufferAttribute);
  expect(new Vector3().fromBufferAttribute(n, 2).toArray()).toEqual([0, 0, -1]);
  g.setAttribute('position', new Int8BufferAttribute(new Int8Array(9), 3));
  expect(mergeGeometries([g, g.clone()])?.getAttribute('normal').count).toBe(6);
});
