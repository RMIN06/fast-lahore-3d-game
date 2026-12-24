import { readFileSync } from 'node:fs';
import { BufferAttribute, BufferGeometry, MeshStandardMaterial } from 'three';
import { mergeLevels, peopleSource } from './people';
import type { PersonAsset } from './people';
import { parseClips } from './people-clips';
import type { ClipSet } from './people-clips';
import { parseSocks } from './people-socks';

// Test helper: the real animation file and a stand-in body (one small
// triangle fan per joint), so rigs can be tested without a browser.

const file = (path: string): ArrayBuffer => {
  const b = readFileSync(new URL(`../../public/${path}`, import.meta.url));
  return b.buffer.slice(
    b.byteOffset,
    b.byteOffset + b.byteLength,
  ) as ArrayBuffer;
};

export const personFile = (id: string) => file(`world/people/${id}.glb`);
export const realClips = (): ClipSet =>
  parseClips(file('world/people/clips.glb'));

/** One triangle at every joint, hanging on that joint alone. */
export function standIn(clips: ClipSet, size = 1): PersonAsset {
  const { joints, names } = clips.skeleton;
  const n = names.length;
  const part = () => {
    const g = new BufferGeometry();
    const position = new Float32Array(n * 9);
    const skin = new Uint16Array(n * 12);
    const weight = new Float32Array(n * 12);
    for (let i = 0; i < n * 3; i += 1) {
      const j = Math.floor(i / 3);
      for (let k = 0; k < 3; k += 1)
        position[i * 3 + k] = joints[j * 3 + k]! * size;
      skin[i * 4] = j;
      weight[i * 4] = 1;
    }
    const flat = (width: number, value: number) =>
      new BufferAttribute(new Float32Array(n * 3 * width).fill(value), width);
    g.setAttribute('position', new BufferAttribute(position, 3));
    g.setAttribute('normal', flat(3, 0));
    g.setAttribute('uv', flat(2, 0.5));
    g.setAttribute('color', flat(4, 0.5));
    g.setAttribute('skinIndex', new BufferAttribute(skin, 4));
    g.setAttribute('skinWeight', new BufferAttribute(weight, 4));
    g.setIndex([...Array(n * 3).keys()]);
    return g;
  };
  return {
    ...mergeLevels(
      [part(), part(), part()],
      names.map((_, i) => i),
    ),
    material: new MeshStandardMaterial(),
    joints: joints.map((v) => v * size),
    users: 0,
  };
}

/** Make rigs load the stand-in instead of files over the network. */
export function installStandIns(clips: ClipSet, size = 1): void {
  peopleSource.clips = () => Promise.resolve(clips);
  peopleSource.person = () => Promise.resolve(standIn(clips, size));
  peopleSource.socks = () =>
    Promise.resolve(parseSocks(personFile('socks'), clips.skeleton.names));
}
