import {
  BufferAttribute,
  InterleavedBufferAttribute,
  Mesh,
  type Object3D,
} from 'three';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

// Opens the models of public/world, packed by scripts/pack-models.mjs: whole numbers that
// unpack about fifteen times faster than Draco did, with a decoder that is part of the game's
// own code. models.test.ts sees to it that every model is packed that way.

/** Beside the page, where they never stop a picture; three files arrive at once at most. */
const HANDS = 2;
let ready = false;

/**
 * Normals come as three bytes and an empty one, which three.js takes for several attributes in
 * one buffer. As one of four bytes they can be joined, copied and turned like any other.
 */
export function tidyNormals(root: Object3D): void {
  root.traverse((o) => {
    if (!(o instanceof Mesh)) return;
    const { attributes } = (o as Mesh).geometry;
    const n = attributes.normal;
    if (!(n instanceof InterleavedBufferAttribute) || n.offset) return;
    attributes.normal = new BufferAttribute(
      n.data.array,
      n.data.stride,
      n.normalized,
    );
  });
}

const loader = new GLTFLoader()
  .setMeshoptDecoder(MeshoptDecoder)
  .register(() => ({
    name: 'tidy-normals',
    afterRoot: ({ scenes }) => {
      scenes.forEach(tidyNormals);
      return null;
    },
  }));

export const modelLoader = {
  /**
   * @example const { scene } = await modelLoader.parseAsync(await loadFile('world/north.glb'), '');
   */
  parseAsync: (...args: Parameters<GLTFLoader['parseAsync']>) => {
    if (!ready && typeof Worker !== 'undefined')
      // three's types do not know it yet.
      (MeshoptDecoder as { useWorkers?: (count: number) => void }).useWorkers?.(
        HANDS,
      );
    ready = true;
    return loader.parseAsync(...args);
  },
};
