// Node only: opens a finished model (.glb), packed with Draco (as Blender writes it) or with
// meshopt (as scripts/pack-models.mjs writes it), and gives its numbers as the game sees them.
// Used by the packer, the bakes and the tests, so that only one place knows both ways of packing.
import draco3d from 'draco3d';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

export const DRACO = 'KHR_draco_mesh_compression';
export const MESHOPT = 'EXT_meshopt_compression';

/** glTF component types and how many numbers each kind of value has. */
export const KINDS = {
  5120: Int8Array,
  5121: Uint8Array,
  5122: Int16Array,
  5123: Uint16Array,
  5125: Uint32Array,
  5126: Float32Array,
};
export const WIDTH = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
/** What a normalized whole number is divided by. */
export const FULL = { 5120: 127, 5121: 255, 5122: 32767, 5123: 65535 };

let D;
/** Resolves when both decoders are there; `readModel` needs them. */
export async function modelsReady() {
  await MeshoptDecoder.ready;
  D ??= await draco3d.createDecoderModule({});
}

/** The two chunks of a .glb. */
export function chunksOf(bytes) {
  const file = Buffer.from(
      bytes.buffer ?? bytes,
      bytes.byteOffset ?? 0,
      bytes.byteLength,
    ),
    length = file.readUInt32LE(12);
  return {
    json: JSON.parse(file.subarray(20, 20 + length).toString()),
    bin: file.subarray(28 + length),
  };
}

/** The bytes of a buffer view, unpacked where it is packed. */
export function viewOf(json, bin, index) {
  const view = json.bufferViews[index],
    packed = view.extensions?.[MESHOPT],
    { byteOffset = 0, byteLength } = packed ?? view,
    data = new Uint8Array(bin.subarray(byteOffset, byteOffset + byteLength));
  if (!packed) return data;
  const { count, byteStride, mode, filter } = packed,
    out = new Uint8Array(count * byteStride);
  MeshoptDecoder.decodeGltfBuffer(out, count, byteStride, data, mode, filter);
  return out;
}

/**
 * Opens a model. `mesh(primitive)` gives its corners: `values` as the game reads them (colours
 * and weights from 0 to 1), `size` numbers each, and the three corners of every triangle.
 * @returns {Promise<import('./model-file.d.mts').ModelFile>}
 */
export async function openModel(bytes) {
  await modelsReady();
  return readModel(bytes);
}

/** The same at once, after `modelsReady`. */
export function readModel(bytes) {
  const { json, bin } = chunksOf(bytes),
    views = new Map();
  const view = (i) => {
    if (!views.has(i)) views.set(i, viewOf(json, bin, i));
    return views.get(i);
  };
  const plain = (index) => {
    const a = json.accessors[index],
      Values = KINDS[a.componentType],
      size = WIDTH[a.type],
      data = view(a.bufferView),
      step =
        json.bufferViews[a.bufferView].byteStride ??
        size * Values.BYTES_PER_ELEMENT,
      all = new Values(
        data.buffer,
        data.byteOffset + (a.byteOffset ?? 0),
        // The last one may end before its padding does.
        ((a.count - 1) * step) / Values.BYTES_PER_ELEMENT + size,
      ),
      jump = step / Values.BYTES_PER_ELEMENT;
    return { a, all, size, jump };
  };
  const attribute = (index) => {
    const { a, all, size, jump } = plain(index),
      values = new Float32Array(a.count * size),
      full = a.normalized ? FULL[a.componentType] : 1;
    for (let i = 0; i < a.count; i += 1)
      for (let k = 0; k < size; k += 1)
        values[i * size + k] = all[i * jump + k] / full;
    return { values, size };
  };
  const fromDraco = (primitive, packed) => {
    const data = view(packed.bufferView),
      decoder = new D.Decoder(),
      buffer = new D.DecoderBuffer(),
      mesh = new D.Mesh();
    buffer.Init(new Int8Array(data), data.length);
    const status = decoder.DecodeBufferToMesh(buffer, mesh);
    if (!status.ok()) throw new Error(status.error_msg());
    const take = (bytesOf, fill) => {
      const at = D._malloc(bytesOf);
      fill(at);
      const out = D.HEAPU8.slice(at, at + bytesOf).buffer;
      D._free(at);
      return out;
    };
    const length = mesh.num_faces() * 12;
    const index = new Uint32Array(
      take(length, (at) => decoder.GetTrianglesUInt32Array(mesh, length, at)),
    );
    const attributes = {};
    for (const [name, id] of Object.entries(packed.attributes)) {
      const own = decoder.GetAttributeByUniqueId(mesh, id),
        size = own.num_components(),
        room = mesh.num_points() * size * 4;
      const values = new Float32Array(
        take(room, (at) =>
          decoder.GetAttributeDataArrayForAllPoints(
            mesh,
            own,
            D.DT_FLOAT32,
            room,
            at,
          ),
        ),
      );
      const { normalized, componentType } =
        json.accessors[primitive.attributes[name]];
      // Draco gives most of them from 0 to 1 already.
      if (normalized && !own.normalized())
        values.forEach((v, i) => (values[i] = v / FULL[componentType]));
      attributes[name] = { values, size };
    }
    [mesh, buffer, decoder].forEach((o) => D.destroy(o));
    return { index, attributes };
  };
  return {
    json,
    bin,
    view,
    mesh(primitive) {
      const packed = primitive.extensions?.[DRACO];
      if (packed) return fromDraco(primitive, packed);
      const { all } = plain(primitive.indices);
      return {
        index: Uint32Array.from(all),
        attributes: Object.fromEntries(
          Object.entries(primitive.attributes).map(([name, i]) => [
            name,
            attribute(i),
          ]),
        ),
      };
    },
  };
}
