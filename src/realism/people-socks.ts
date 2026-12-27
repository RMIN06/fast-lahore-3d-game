import { BufferAttribute, BufferGeometry } from 'three';
import { readGlb } from './people-clips';

// Nobody prays with shoes on. art/people_socks.py makes plain socks for the few
// people who pray; here the shoes are left out of a finished body and the socks
// are added to it. Body, clothes, picture, bones and the single draw call stay
// as they are. The scarves of the women (art/people_veils.py) are put on in the same
// way, but always and inside the loader (people-covered.ts). Unit tested.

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

/** A dupatta over the head at one level of detail. */
export interface Veil extends Omit<Socks, 'shoes'> {
  /** Soft shade in its folds, out of 255. */
  shade: Uint8Array;
  /** What it covers (m): pieces of woven cloth that are wholly above `bag` (a backpack), skin behind `behind` or between `chin` and `chest`, a collar above `collar`. */
  cut: {
    bag: number;
    behind: number;
    chin: number;
    chest: number;
    collar: number;
  };
}
export type VeilSet = ReadonlyMap<string, readonly Veil[]>;

interface Gltf {
  meshes: {
    name: string;
    primitives: {
      attributes: Record<
        'POSITION' | 'NORMAL' | 'JOINTS_0' | 'WEIGHTS_0',
        number
      > & { _SHADE?: number };
      indices: number;
    }[];
    extras: { shoes?: number; cut?: Veil['cut'] };
  }[];
  accessors: { bufferView: number; count: number }[];
  bufferViews: { byteOffset: number; byteLength: number }[];
  extras: { bones: string[]; scale?: number };
}

/** Unpack public/world/people/socks.glb; `names` are the bones of the shared skeleton. */
export const parseSocks = (
  file: ArrayBuffer,
  names: readonly string[],
): SockSet => parsePieces(file, names);
/** Unpack public/world/people/veils.glb. */
export const parseVeils = (
  file: ArrayBuffer,
  names: readonly string[],
): VeilSet => parsePieces(file, names);

function parsePieces(
  file: ArrayBuffer,
  names: readonly string[],
): Map<string, (Socks & Veil)[]> {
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
  const out = new Map<string, (Socks & Veil)[]>();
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
      shoes: extras.shoes ?? 0,
      shade:
        a._SHADE === undefined
          ? new Uint8Array()
          : new Uint8Array(bytes(a._SHADE)),
      cut: extras.cut ?? { bag: 9, behind: 9, chin: -9, chest: 9, collar: 9 },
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
/** Woven cloth of trousers and bags. */
const WOVEN = 0.86 * 255;

/** The lowest point (m) of the connected piece a vertex belongs to; corners at one place are one. */
function lowestOf(
  geometry: BufferGeometry,
  among: (vertex: number) => boolean,
): (vertex: number) => number {
  const position = geometry.getAttribute('position').array;
  const index = geometry.getIndex()!.array;
  const first = new Map<string, number>();
  const root = new Map<number, number>();
  const point = (v: number) => {
    const key = `${position[v * 3]!},${position[v * 3 + 1]!},${position[v * 3 + 2]!}`;
    if (!first.has(key)) first.set(key, v);
    return first.get(key)!;
  };
  const find = (v: number): number => {
    let at = v;
    for (let up = root.get(at); up !== undefined; up = root.get(at)) at = up;
    return at;
  };
  const join = (a: number, b: number) => {
    const [p, q] = [find(point(a)), find(point(b))];
    if (p !== q) root.set(p, q);
  };
  for (let i = 0; i < index.length; i += 3) {
    if (!among(index[i]!)) continue;
    join(index[i]!, index[i + 1]!);
    join(index[i]!, index[i + 2]!);
  }
  const low = new Map<number, number>();
  for (const v of first.values()) {
    const r = find(v);
    low.set(r, Math.min(low.get(r) ?? 9, position[v * 3 + 1]!));
  }
  return (v) => low.get(find(point(v))) ?? -9;
}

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

/** Which vertices a dupatta over the head covers or takes the place of. */
function hiddenBy(
  geometry: BufferGeometry,
  { cut }: Veil,
): (vertex: number) => boolean {
  const position = geometry.getAttribute('position').array;
  const mask = geometry.getAttribute('mask').array;
  const woven = (v: number) =>
    Math.abs(mask[v * 4]! - WOVEN) < 2 && mask[v * 4 + 2]! < 128;
  const lowest = cut.bag < 9 ? lowestOf(geometry, woven) : undefined;
  return (v) => {
    const y = position[v * 3 + 1]!;
    const skin = mask[v * 4 + 1]! > 127;
    if (skin)
      return (
        y > cut.chest &&
        Math.abs(position[v * 3]!) < 0.13 &&
        (y < cut.chin || position[v * 3 + 2]! > cut.behind)
      );
    if (Math.abs(mask[v * 4]! - HAIR) < 3) return true;
    if (y > cut.collar && mask[v * 4 + 2]! > 127)
      return Math.abs(position[v * 3]!) < 0.1;
    return lowest !== undefined && woven(v) && lowest(v) > cut.bag;
  };
}

/**
 * The shade of a scarf is kept in the third number of `mask`, out of this: under a half,
 * so that nobody takes the scarf for a dyed shirt (bibs, sport). The shader of people.ts
 * makes it whole again.
 */
export const SHADE = 0.49;

/** The same body in socks. */
export function withoutShoes(body: Body, socks: readonly Socks[]): Body {
  const isShoe = shoesOf(body.geometry);
  return rebuilt(body, socks, () => isShoe);
}

/**
 * The same body with a scarf over the head. Hair and what else the scarf takes the place
 * of are gone for good, points included: no code after this can draw them.
 */
export function withVeil(body: Body, veils: readonly Veil[]): Body {
  const { geometry } = body;
  return compact(
    rebuilt(body, veils, (level) => hiddenBy(geometry, veils[level]!)),
  );
}

/** Leaves out the points that no triangle uses. */
function compact({ geometry, ranges }: Body): Body {
  const index = geometry.getIndex()!.array;
  const to = new Int32Array(geometry.getAttribute('position').count).fill(-1);
  const kept: number[] = [];
  const small = Array.from(index, (v) => {
    if (to[v]! < 0) to[v] = kept.push(v) - 1;
    return to[v]!;
  });
  const out = new BufferGeometry();
  for (const [name, a] of Object.entries(geometry.attributes)) {
    const { array, itemSize, normalized } = a as BufferAttribute;
    const less = array.slice(0, kept.length * itemSize);
    kept.forEach((v, i) => {
      for (let k = 0; k < itemSize; k += 1)
        less[i * itemSize + k] = array[v * itemSize + k]!;
    });
    out.setAttribute(name, new BufferAttribute(less, itemSize, normalized));
  }
  out.setIndex(
    new BufferAttribute(
      kept.length > 65535 ? new Uint32Array(small) : new Uint16Array(small),
      1,
    ),
  );
  return { geometry: out, ranges };
}

/**
 * The body without the triangles that `gone` names at each level, and with one new piece
 * at each. The fourth number of `mask` tells the shader which part is new; the third is
 * the shade of a scarf and zero for socks.
 */
function rebuilt(
  { geometry, ranges }: Body,
  pieces: readonly (Omit<Socks, 'shoes'> & { shade?: Uint8Array })[],
  gone: (level: number) => (vertex: number) => boolean,
): Body {
  const before = geometry.getAttribute('position').count;
  const added = pieces.reduce((n, s) => n + s.position.length / 3, 0);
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
  grow('uv', new Uint16Array(total * 2)); // one point of the picture for all of it: no pattern

  const source = geometry.getIndex()!.array;
  const index: number[] = [];
  let v0 = before;
  const add = (piece: (typeof pieces)[number]) => {
    for (const i of piece.index) index.push(v0 + i);
    position.set(piece.position, v0 * 3);
    skinIndex.set(piece.skinIndex, v0 * 4);
    skinWeight.set(piece.skinWeight, v0 * 4);
    const n = piece.position.length / 3;
    for (let i = 0; i < n; i += 1) {
      normal.set(piece.normal.subarray(i * 3, i * 3 + 3), (v0 + i) * 4);
      mask[(v0 + i) * 4] = ROUGH;
      mask[(v0 + i) * 4 + 2] = Math.round((piece.shade?.[i] ?? 0) * SHADE);
      mask[(v0 + i) * 4 + 3] = 255;
    }
    v0 += n;
  };
  const cut = ranges.map(({ start, count }, level) => {
    const from = index.length;
    const hidden = gone(level);
    for (let i = start; i < start + count; i += 3) {
      const [a, b, c] = [source[i]!, source[i + 1]!, source[i + 2]!];
      if (hidden(a) && hidden(b) && hidden(c)) continue;
      index.push(a, b, c);
    }
    add(pieces[level]!);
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
