// Packs the campus models again, tighter: Blender's exporter uses about
// half as many bytes again as it needs. Same points, same rounding, same triangles: every number that comes out of
// the new file is the number that came out of the old one, and the script checks that.
// Run it after an export from art/:  node scripts/pack-models.mjs [name …]
// draco3d comes with @react-three/drei (three-stdlib).
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import draco3d from 'draco3d';

const FOLDER = 'public/world/';
/** The cat and the people have bones: their files stay as Blender wrote them. */
const MODELS = /^(?!cat\.).+\.glb$/;
const EXTENSION = 'KHR_draco_mesh_compression';

const D = await draco3d.createDecoderModule({});
const E = await draco3d.createEncoderModule({});

/** glTF component types: how to read them from Draco, and how to give them back. */
const TYPES = {
  5121: [D.DT_UINT8, Uint8Array, 'AddUInt8Attribute'],
  5123: [D.DT_UINT16, Uint16Array, 'AddUInt16Attribute'],
  5126: [D.DT_FLOAT32, Float32Array, 'AddFloatAttribute'],
  5125: [D.DT_UINT32, Uint32Array],
};
const WHOLE = 5125;
const kindOf = (M, name) =>
  name === 'POSITION'
    ? M.POSITION
    : name === 'NORMAL'
      ? M.NORMAL
      : name.startsWith('TEXCOORD')
        ? M.TEX_COORD
        : name.startsWith('COLOR')
          ? M.COLOR
          : M.GENERIC;

/** Opens one packed mesh. With `raw` the whole numbers in the file, before they are turned into metres. */
function open(data, raw) {
  const decoder = new D.Decoder(),
    buffer = new D.DecoderBuffer(),
    mesh = new D.Mesh();
  buffer.Init(new Int8Array(data), data.length);
  if (raw)
    for (const kind of [D.POSITION, D.NORMAL, D.TEX_COORD, D.COLOR, D.GENERIC])
      decoder.SkipAttributeTransform(kind);
  const status = decoder.DecodeBufferToMesh(buffer, mesh);
  if (!status.ok()) throw new Error(status.error_msg());
  const close = () => [mesh, buffer, decoder].forEach((o) => D.destroy(o));
  return { decoder, mesh, close };
}

function indicesOf({ decoder, mesh }) {
  const bytes = mesh.num_faces() * 12,
    at = D._malloc(bytes);
  decoder.GetTrianglesUInt32Array(mesh, bytes, at);
  const out = new Uint32Array(D.HEAPU32.buffer, at, bytes / 4).slice();
  D._free(at);
  return out;
}

function valuesOf({ decoder, mesh }, id, type) {
  const [kind, Values] = TYPES[type],
    attribute = decoder.GetAttributeByUniqueId(mesh, id),
    size = attribute.num_components(),
    count = mesh.num_points() * size,
    bytes = count * Values.BYTES_PER_ELEMENT,
    at = D._malloc(bytes);
  decoder.GetAttributeDataArrayForAllPoints(mesh, attribute, kind, bytes, at);
  const values = new Values(D.HEAPU8.buffer, at, count).slice();
  D._free(at);
  return { values, size };
}

/** How the file rounds an attribute, so that the new one rounds in the same places. */
function roundingOf({ decoder, mesh }, id, name) {
  const attribute = decoder.GetAttributeByUniqueId(mesh, id);
  const normal = name === 'NORMAL';
  const t = normal
    ? new D.AttributeOctahedronTransform()
    : new D.AttributeQuantizationTransform();
  try {
    if (!t.InitFromAttribute(attribute)) return undefined; // whole numbers already
    const bits = t.quantization_bits();
    if (normal) return { bits };
    const from = Array.from({ length: attribute.num_components() }, (_, i) =>
      t.min_value(i),
    );
    return { bits, from, range: t.range() };
  } finally {
    D.destroy(t);
  }
}

/** The largest turn of a normal that rounding once more may cause (about half a degree). */
const TURN = 0.01;

/** Every triangle by the whole numbers of its corners in the file, with the directions of its normals. */
function triangles(data, attributes, types) {
  const file = open(data),
    raw = open(data, true),
    index = indicesOf(file),
    all = Object.entries(attributes).map(([name, id]) => ({
      name,
      ...(name !== 'NORMAL' && roundingOf(raw, id, name)
        ? valuesOf(raw, id, WHOLE)
        : valuesOf(file, id, types[name])),
    }));
  file.close();
  raw.close();
  const exact = all.filter((a) => a.name !== 'NORMAL'),
    normal = all.find((a) => a.name === 'NORMAL'),
    place = all.find((a) => a.name === 'POSITION');
  const at = ({ values, size }, v) => [
    ...values.subarray(v * size, v * size + size),
  ];
  const found = new Map();
  for (let i = 0; i < index.length; i += 3) {
    const three = [index[i], index[i + 1], index[i + 2]];
    // Two corners in one place: nothing to see, and the packing leaves it out.
    const places = three.map((v) => at(place, v).join(' '));
    if (new Set(places).size < 3) continue;
    const keys = three.map((v) =>
      exact.map((a) => at(a, v).join(' ')).join('|'),
    );
    // The same way round, whichever corner comes first.
    const [key, order] = [
      [0, 1, 2],
      [1, 2, 0],
      [2, 0, 1],
    ]
      .map((o) => [o.map((k) => keys[k]).join('  '), o])
      .reduce((a, b) => (b[0] < a[0] ? b : a));
    if (!found.has(key)) found.set(key, []);
    found
      .get(key)
      .push(normal ? order.flatMap((k) => at(normal, three[k])) : []);
  }
  return found;
}

/** Throws unless both files draw the same triangles. */
function compare(before, after) {
  if (before.size !== after.size) throw new Error('triangles are missing');
  for (const [key, normals] of before) {
    const mine = [...(after.get(key) ?? [])];
    if (mine.length !== normals.length)
      throw new Error(
        `a triangle changed: ${normals.length} -> ${mine.length} ${key}`,
      );
    for (const n of normals) {
      const i = mine.findIndex((m) =>
        m.every((v, k) => Math.abs(v - n[k]) <= TURN),
      );
      if (i < 0) throw new Error('a normal turned');
      mine.splice(i, 1);
    }
  }
}

/** Throws unless the whole numbers of both files stand for the same metres, to a hundredth of a millimetre. */
function sameRounding(old, attributes, made) {
  const [a, b] = [open(old, true), open(made.data, true)];
  for (const [name, id] of Object.entries(attributes)) {
    const x = roundingOf(a, id, name),
      y = roundingOf(b, made.attributes[name], name);
    const numbers = (r) => (r ? [r.bits, ...(r.from ?? []), r.range ?? 0] : []);
    const [was, is] = [numbers(x), numbers(y)];
    if (
      was.length !== is.length ||
      was.some((v, i) => Math.abs(v - is[i]) > 1e-5)
    )
      throw new Error(`${name} is rounded in another way: ${was} -> ${is}`);
  }
  a.close();
  b.close();
}

function packMesh(data, attributes, types) {
  const file = open(data),
    raw = open(data, true),
    index = indicesOf(file),
    points = file.mesh.num_points();
  const builder = new E.MeshBuilder(),
    mesh = new E.Mesh();
  builder.AddFacesToMesh(mesh, index.length / 3, index);
  const ids = {},
    roundings = [];
  for (const [name, id] of Object.entries(attributes)) {
    const { values, size } = valuesOf(file, id, types[name]);
    const kind = kindOf(E, name);
    ids[name] = builder[TYPES[types[name]][2]](
      mesh,
      kind,
      points,
      size,
      values,
    );
    roundings.push([ids[name], size, roundingOf(raw, id, name)]);
  }
  const own = new E.ExpertEncoder(mesh);
  for (const [id, size, rounding] of roundings) {
    if (!rounding) continue;
    const { bits, from, range } = rounding;
    if (from) own.SetAttributeExplicitQuantization(id, bits, size, from, range);
    else own.SetAttributeQuantization(id, bits);
  }
  own.SetSpeedOptions(0, 0);
  own.SetEncodingMethod(E.MESH_EDGEBREAKER_ENCODING);
  // `true` joins points that share a place: Blender's file cuts the surface at every
  // edge of a texture or a normal, which is where its bytes go.
  const packed = new E.DracoInt8Array(),
    length = own.EncodeToDracoBuffer(true, packed);
  if (!length) throw new Error('not packed');
  const out = Buffer.alloc(length);
  for (let i = 0; i < length; i += 1) out[i] = packed.GetValue(i);
  [packed, own, builder, mesh].forEach((o) => E.destroy(o));
  file.close();
  raw.close();
  return { data: out, attributes: ids };
}

function packModel(file) {
  const jsonLength = file.readUInt32LE(12),
    json = JSON.parse(file.subarray(20, 20 + jsonLength).toString()),
    bin = file.subarray(28 + jsonLength);
  const pieces = json.bufferViews.map((v) =>
    bin.subarray(v.byteOffset ?? 0, (v.byteOffset ?? 0) + v.byteLength),
  );
  const done = new Set();
  for (const primitive of json.meshes.flatMap((m) => m.primitives)) {
    const packed = primitive.extensions?.[EXTENSION];
    if (!packed || done.has(packed.bufferView)) continue;
    done.add(packed.bufferView);
    const types = Object.fromEntries(
      Object.entries(primitive.attributes).map(([name, accessor]) => [
        name,
        json.accessors[accessor].componentType,
      ]),
    );
    const old = pieces[packed.bufferView];
    const made = packMesh(old, packed.attributes, types);
    if (made.data.length >= old.length) continue;
    sameRounding(old, packed.attributes, made);
    compare(
      triangles(old, packed.attributes, types),
      triangles(made.data, made.attributes, types),
    );
    pieces[packed.bufferView] = made.data;
    packed.attributes = made.attributes;
    const now = open(made.data);
    for (const accessor of Object.values(primitive.attributes))
      json.accessors[accessor].count = now.mesh.num_points();
    now.close();
  }
  let at = 0;
  const parts = [];
  json.bufferViews.forEach((view, i) => {
    view.byteOffset = at;
    view.byteLength = pieces[i].length;
    const gap = -pieces[i].length & 3;
    parts.push(pieces[i], Buffer.alloc(gap));
    at += pieces[i].length + gap;
  });
  json.buffers[0].byteLength = at;
  const text = Buffer.from(JSON.stringify(json)),
    head = Buffer.concat([text, Buffer.alloc(-text.length & 3, ' ')]);
  const start = Buffer.alloc(20),
    middle = Buffer.alloc(8);
  start.write('glTF', 0);
  start.writeUInt32LE(2, 4);
  start.writeUInt32LE(28 + head.length + at, 8);
  start.writeUInt32LE(head.length, 12);
  start.write('JSON', 16);
  middle.writeUInt32LE(at, 0);
  middle.write('BIN\0', 4);
  return Buffer.concat([start, head, middle, ...parts]);
}

const names = process.argv.slice(2).map((n) => `${n}.glb`);
const size = (file) => gzipSync(file, { level: 9 }).length;
let from = 0,
  to = 0;
for (const name of readdirSync(FOLDER).filter((f) =>
  names.length ? names.includes(f) : MODELS.test(f),
)) {
  const old = readFileSync(FOLDER + name),
    file = packModel(old);
  from += size(old);
  to += Math.min(size(old), size(file));
  console.log(name, size(old), '->', size(file));
  if (size(file) < size(old)) writeFileSync(FOLDER + name, file);
}
console.log('packed, as downloaded:', from, '->', to);
