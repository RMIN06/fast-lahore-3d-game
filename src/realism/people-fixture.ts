import { readFileSync } from 'node:fs';
import draco3d from 'draco3d';
import { BufferAttribute, BufferGeometry, MeshStandardMaterial } from 'three';
import { mergeLevels, peopleSource } from './people';
import type { PersonAsset, PersonId } from './people';
import { parseClips, readGlb } from './people-clips';
import type { ClipSet } from './people-clips';
import { covered, isWoman, markCovered } from './people-covered';
import { parseSocks, parseVeils } from './people-socks';

// Test helper: the real animation file and a stand-in body (one small
// triangle fan per joint), so rigs can be tested without a browser.

const file = (path: string): ArrayBuffer => {
  const b = readFileSync(new URL(`../../public/${path}`, import.meta.url));
  return b.buffer.slice(
    b.byteOffset,
    b.byteOffset + b.byteLength,
  ) as ArrayBuffer;
};

/** `PEOPLE_DIR` (from public/) lets scripts/people-cloth.mjs look at an older set of files. */
export const personFile = (id: string) =>
  file(`${process.env.PEOPLE_DIR ?? 'world/people'}/${id}.glb`);
export const realClips = (): ClipSet =>
  parseClips(file('world/people/clips.glb'));

/** One triangle at every joint, hanging on that joint alone. It has no hair, so it may stand in for a woman. */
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
  const material = new MeshStandardMaterial();
  markCovered(material);
  return {
    ...mergeLevels(
      [part(), part(), part()],
      names.map((_, i) => i),
    ),
    material,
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
  peopleSource.veils = () =>
    Promise.resolve(parseVeils(personFile('veils'), clips.skeleton.names));
}

/** Reads finished people as the game has them, women with their scarf, but without the picture. */
export async function openBodies(
  clips: ClipSet,
): Promise<(id: PersonId) => PersonAsset> {
  const open = await openFiles(clips);
  const veils = parseVeils(personFile('veils'), clips.skeleton.names);
  return (id) => covered(id, open(id), isWoman(id) ? veils : undefined);
}

/** What is in the files themselves, before anybody is covered: only to test the loader. */
export async function openFiles(
  clips: ClipSet,
): Promise<(id: PersonId) => PersonAsset> {
  const draco = await draco3d.createDecoderModule({});
  return (id) => {
    const file = personFile(id);
    const { json, bin } = readGlb(file);
    const gltf = json as {
      nodes: { name: string; translation?: number[]; children?: number[] }[];
      skins: { joints: number[] }[];
      meshes: {
        name: string;
        primitives: {
          extensions: {
            KHR_draco_mesh_compression: {
              bufferView: number;
              attributes: Record<string, number>;
            };
          };
        }[];
      }[];
      bufferViews: { byteOffset?: number; byteLength: number }[];
    };
    const decoder = new draco.Decoder();
    const parts = [...gltf.meshes]
      .sort((a, b) => a.name.localeCompare(b.name))
      .map(({ primitives }) => {
        const packed = primitives[0]!.extensions.KHR_draco_mesh_compression;
        const view = gltf.bufferViews[packed.bufferView]!;
        const buffer = new draco.DecoderBuffer();
        buffer.Init(
          new Int8Array(file, bin + (view.byteOffset ?? 0), view.byteLength),
          view.byteLength,
        );
        const mesh = new draco.Mesh();
        decoder.DecodeBufferToMesh(buffer, mesh);
        const g = new BufferGeometry();
        for (const [from, to] of [
          ['POSITION', 'position'],
          ['NORMAL', 'normal'],
          ['TEXCOORD_0', 'uv'],
          ['COLOR_0', 'color'],
          ['JOINTS_0', 'skinIndex'],
          ['WEIGHTS_0', 'skinWeight'],
        ] as const) {
          const a = decoder.GetAttributeByUniqueId(
            mesh,
            packed.attributes[from]!,
          );
          const values = new draco.DracoFloat32Array();
          decoder.GetAttributeFloatForAllPoints(mesh, a, values);
          const array = Float32Array.from(
            { length: mesh.num_points() * a.num_components() },
            (_, i) => values.GetValue(i),
          );
          // Whole numbers of a normalized attribute, as three.js reads them.
          const most = array.reduce((m, v) => Math.max(m, v), 0);
          if (to === 'color' && most > 1)
            array.forEach(
              (v, i) => (array[i] = v / (most > 255 ? 65535 : 255)),
            );
          g.setAttribute(to, new BufferAttribute(array, a.num_components()));
        }
        const index: number[] = [];
        const face = new draco.DracoInt32Array();
        for (let f = 0; f < mesh.num_faces(); f += 1) {
          decoder.GetFaceFromMesh(mesh, f, face);
          index.push(face.GetValue(0), face.GetValue(1), face.GetValue(2));
        }
        g.setIndex(index);
        return g;
      });
    const { names } = clips.skeleton;
    const joints = new Float32Array(names.length * 3);
    const visit = (node: number, x: number, y: number, z: number) => {
      const {
        name,
        translation = [0, 0, 0],
        children = [],
      } = gltf.nodes[node]!;
      const at = [
        x + translation[0]!,
        y + translation[1]!,
        z + translation[2]!,
      ];
      const i = names.indexOf(name);
      if (i >= 0) joints.set(at, i * 3);
      for (const c of children) visit(c, at[0]!, at[1]!, at[2]!);
    };
    const inner = new Set(gltf.nodes.flatMap((n) => n.children ?? []));
    gltf.nodes.forEach((_, i) => {
      if (!inner.has(i)) visit(i, 0, 0, 0);
    });
    return {
      ...mergeLevels(
        parts,
        gltf.skins[0]!.joints.map((j) => names.indexOf(gltf.nodes[j]!.name)),
      ),
      material: new MeshStandardMaterial(),
      joints,
      users: 0,
    };
  };
}
