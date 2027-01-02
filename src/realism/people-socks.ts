import { BufferAttribute, BufferGeometry } from 'three';
import { readGlb } from './people-clips';

// Nobody prays with shoes on. art/people_socks.py makes plain socks for the few
// people who pray; here the shoes are left out of a finished body and the socks
// are added to it. Body, clothes, picture, bones and the single draw call stay
// as they are. Unit tested.

/** A body: its levels of detail are ranges of one geometry (people.ts). */
export interface Body {
  readonly geometry: BufferGeometry;
  readonly ranges: readonly { start: number; count: number }[];
}

/** Both socks at one level of detail, in metres and game axes. */
export interface Socks {
  position: Float32Array;
  normal: Int8Array;
  skinIndex: Uint8Array;
  skinWeight: Uint8Array;
  index: Uint16Array;
  /** Triangles of shoes that this level of the body had when the socks were made. */
  shoes: number;
}
/** By person; levels from fine to coarse. */
export type SockSet = ReadonlyMap<string, readonly Socks[]>;

/** Who was put together out of others (art/people_suit.py, people_maxi.py) has the socks of one of them. */
const SAME_FEET: Readonly<Record<string, string>> = {
  student_m6: 'student_m1',
  student_f5: 'student_f1',
};
export const socksFor = (
  all: SockSet,
  person: string,
): readonly Socks[] | undefined => all.get(SAME_FEET[person] ?? person);

interface Gltf {
  meshes: {
    name: string;
    primitives: {
      attributes: Record<
        'POSITION' | 'NORMAL' | 'JOINTS_0' | 'WEIGHTS_0',
        number
      >;
      indices: number;
    }[];
    extras: { shoes: number };
  }[];
  accessors: { bufferView: number; count: number }[];
  bufferViews: { byteOffset: number; byteLength: number }[];
  extras: { bones: string[]; scale?: number };
}

/** Unpack public/world/people/socks.glb; `names` are the bones of the shared skeleton. */
export function parseSocks(
  file: ArrayBuffer,
  names: readonly string[],
): SockSet {
  const { json, bin } = readGlb(file);
  const gltf = json as Gltf;
  const bytes = (accessor: number): ArrayBuffer => {
    const { byteOffset, byteLength } =
      gltf.bufferViews[gltf.accessors[accessor]!.bufferView]!;
    return file.slice(bin + byteOffset, bin + byteOffset + byteLength);
  };
  const bones = gltf.extras.bones.map((name) => {
    const i = names.indexOf(name);
    if (i < 0) throw new Error(`socks: no bone ${name}`);
    return i;
  });
  const scale = (gltf.extras.scale ?? 1) / 32767;
  const out = new Map<string, Socks[]>();
  for (const { name, primitives, extras } of gltf.meshes) {
    const [person, level] = name.split('-') as [string, string];
    const { attributes: a, indices } = primitives[0]!;
    const levels = out.get(person) ?? [];
    levels[Number(level)] = {
      position: Float32Array.from(
        new Int16Array(bytes(a.POSITION)),
        (v) => v * scale,
      ),
      normal: new Int8Array(bytes(a.NORMAL)),
      skinIndex: new Uint8Array(bytes(a.JOINTS_0)).map((b) => bones[b]!),
      skinWeight: new Uint8Array(bytes(a.WEIGHTS_0)),
      index: new Uint16Array(bytes(indices)),
      shoes: extras.shoes,
    };
    out.set(person, levels);
  }
  return out;
}

/** Shoes are the only thing near the ground that is this rough (art/people.py), out of 255. */
const SHOE = 0.55 * 255;
const LOW = 0.2;
/** Knitted cotton, out of 255. */
const ROUGH = 230;

/** Which vertices of a body belong to its shoes. */
export function shoesOf(geometry: BufferGeometry): (vertex: number) => boolean {
  const position = geometry.getAttribute('position').array;
  const mask = geometry.getAttribute('mask').array;
  return (v) =>
    Math.abs(mask[v * 4]! - SHOE) < 3 &&
    mask[v * 4 + 1] === 0 &&
    mask[v * 4 + 2] === 0 &&
    position[v * 3 + 1]! < LOW;
}

/** Hair and the cards it is made of (art/people.py), out of 255. */
const HAIR = 0.68 * 255;

/** Which vertices are hair. */
export function hairOf(geometry: BufferGeometry): (vertex: number) => boolean {
  const mask = geometry.getAttribute('mask').array;
  return (v) =>
    Math.abs(mask[v * 4]! - HAIR) < 3 &&
    mask[v * 4 + 1]! < 128 &&
    mask[v * 4 + 3]! < 128;
}

/** Undyed cloth of a scarf that is in the file of the body itself (art/people.py), out of 255. */
const SCARF = 0.88 * 255;
export function headCloth(
  geometry: BufferGeometry,
): (vertex: number) => boolean {
  const mask = geometry.getAttribute('mask').array;
  return (v) =>
    Math.abs(mask[v * 4]! - SCARF) < 2 &&
    mask[v * 4 + 1] === 0 &&
    mask[v * 4 + 2] === 0;
}

/** The same body in socks: the fourth number of `mask` tells the shader which part they are. */
export function withoutShoes(
  { geometry, ranges }: Body,
  socks: readonly Socks[],
): Body {
  const isShoe = shoesOf(geometry);
  const before = geometry.getAttribute('position').count;
  const added = socks.reduce((n, s) => n + s.position.length / 3, 0);
  const total = before + added;
  const out = new BufferGeometry();
  const grow = <T extends Float32Array | Int8Array | Uint8Array | Uint16Array>(
    name: string,
    array: T,
  ): T => {
    const { array: old, itemSize, normalized } = geometry.getAttribute(name);
    array.set(old);
    out.setAttribute(name, new BufferAttribute(array, itemSize, normalized));
    return array;
  };
  const position = grow('position', new Float32Array(total * 3));
  const normal = grow('normal', new Int8Array(total * 4));
  const mask = grow('mask', new Uint8Array(total * 4));
  const skinIndex = grow('skinIndex', new Uint8Array(total * 4));
  const skinWeight = grow('skinWeight', new Uint8Array(total * 4));
  if (geometry.hasAttribute('wear')) grow('wear', new Uint8Array(total * 4));
  grow('uv', new Uint16Array(total * 2)); // one point of the picture for all of it: no pattern

  const source = geometry.getIndex()!.array;
  const index: number[] = [];
  let v0 = before;
  const add = (piece: Socks) => {
    for (const i of piece.index) index.push(v0 + i);
    position.set(piece.position, v0 * 3);
    skinIndex.set(piece.skinIndex, v0 * 4);
    skinWeight.set(piece.skinWeight, v0 * 4);
    const n = piece.position.length / 3;
    for (let i = 0; i < n; i += 1) {
      normal.set(piece.normal.subarray(i * 3, i * 3 + 3), (v0 + i) * 4);
      mask[(v0 + i) * 4] = ROUGH;
      mask[(v0 + i) * 4 + 3] = 255;
    }
    v0 += n;
  };
  const cut = ranges.map(({ start, count }, level) => {
    const from = index.length;
    for (let i = start; i < start + count; i += 3) {
      const [a, b, c] = [source[i]!, source[i + 1]!, source[i + 2]!];
      if (isShoe(a) && isShoe(b) && isShoe(c)) continue;
      index.push(a, b, c);
    }
    add(socks[level]!);
    return { start: from, count: index.length - from };
  });
  out.setIndex(
    new BufferAttribute(
      total > 65535 ? new Uint32Array(index) : new Uint16Array(index),
      1,
    ),
  );
  return { geometry: out, ranges: cut };
}
