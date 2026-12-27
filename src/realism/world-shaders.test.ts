import { readdirSync, readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { plainLook } from './materials';
import { WORLD_LOOKS } from './world-shaders';

interface Model {
  meshes: {
    primitives: { material: number; attributes: Record<string, number> }[];
  }[];
  materials: { name: string }[];
  accessors: { type: string }[];
}

test('the shaders asked for beforehand are those of the outdoor models', () => {
  const real = new Set(['plain 4']); // what joinPlain makes of the plain colours
  for (const name of readdirSync('public/world')) {
    if (!/^(block-|courtyard|cafe|north|south|extras|gate-).*\.glb$/.test(name))
      continue;
    const file = readFileSync(`public/world/${name}`);
    const { meshes, materials, accessors } = JSON.parse(
      file.subarray(20, 20 + file.readUInt32LE(12)).toString(),
    ) as Model;
    for (const { material, attributes } of meshes.flatMap(
      (m) => m.primitives,
    )) {
      const look = materials[material]!.name,
        colour = attributes.COLOR_0;
      // Simple colours are joined; paint and the artificial grass have looks of their own.
      if (plainLook(look) && !/^(paint|turf_.*)$/.test(look)) continue;
      if (look === 'paint' && !/^block/.test(name)) continue; // joined with others there
      real.add(
        colour === undefined
          ? look
          : `${look} ${accessors[colour]!.type === 'VEC4' ? 4 : 3}`,
      );
    }
  }
  const asked = WORLD_LOOKS.map((look) => look.join(' '));
  expect([...asked].sort()).toEqual([...real].sort());
});
