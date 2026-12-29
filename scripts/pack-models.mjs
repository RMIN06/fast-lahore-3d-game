// Packs the finished models for the game: whole numbers instead of Draco (glTF's
// EXT_meshopt_compression with KHR_mesh_quantization). They open about fifteen times faster,
// without a decoder of their own to download, and take a third less memory on the graphics chip.
// Run it after an export from art/:  node scripts/pack-models.mjs [name …]   (people/teacher)
//
// - Places are whole numbers of 1/1024 m (finer for small things), counted from the same zero in
//   every model: corners that met before still meet, so no crack can open at a seam. They reach
//   the game as ordinary numbers in metres, and nothing in it has to know how they were packed.
// - Normals: three bytes. Colours: 16 bits, or 8 where they are only a soft shade.
// The script reads every file it made again and compares triangle by triangle.
// meshoptimizer comes with three-stdlib, draco3d with @react-three/drei.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { MeshoptEncoder } from 'meshoptimizer/meshopt_encoder.module.js';
import { DRACO, KINDS, MESHOPT, openModel } from './model-file.mjs';

const FOLDER = 'public/world/';
await MeshoptEncoder.ready;

/** Small things seen from near: a finer grid. */
const SMALL = /^(people\/|cat|furniture|vehicles|gate-)/;
/** Vertex colour is only shade there (src/realism/facade-materials.ts): 256 steps are enough. */
const SHADE = new Set(['block_brick', 'brick_f']);

/**
 * Values on a grid of `2 ** power`, written as numbers of 32 bits that all share one exponent:
 * they pack like whole numbers and unpack as ordinary ones.
 */
const grid = (power) => ({
  Values: Int32Array,
  type: 5126,
  filter: 'EXPONENTIAL',
  bytes: 4,
  power,
  into: (v) => {
    const n = Math.round(v * 2 ** -power);
    if (Math.abs(n) >= 2 ** 23)
      throw new Error(`${v} does not fit a grid of 2^${power}`);
    return (power << 24) | (n & 0xffffff);
  },
});
const whole = (Values, type, full, step = 1) => ({
  Values,
  type,
  filter: 'NONE',
  bytes: Values.BYTES_PER_ELEMENT,
  normalized: full > 1,
  into: (v) =>
    Math.min(full > 1 ? full : Infinity, Math.round((v * full) / step) * step),
});

/** How an attribute is stored; `stride` is a multiple of four bytes, as graphics chips want it. */
function storeOf(name, { values, size }, material, small) {
  if (name === 'POSITION')
    return { ...grid(small ? -14 : -10), size, stride: 12 };
  if (name.startsWith('TEXCOORD')) {
    // Pictures of a whole thing: a small part of a pixel. Tiles counted in metres: a millimetre.
    const far = values.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
    return { ...grid(far <= 4 ? -14 : -10), size, stride: 8 };
  }
  if (name === 'NORMAL')
    return { normal: true, type: 5120, size: 3, stride: 4 };
  if (name.startsWith('COLOR')) {
    // Three numbers of 16 bits would not fill four bytes; those few keep whole numbers of 32.
    if (size === 3) return { ...grid(-12), size, stride: 12 };
    return SHADE.has(material) || small === 'people'
      ? { ...whole(Uint8Array, 5121, 255), size, stride: 4 }
      : { ...whole(Uint16Array, 5123, 65535, 64), size, stride: 8 };
  }
  if (name.startsWith('JOINTS'))
    return { ...whole(Uint8Array, 5121, 1), size, stride: 4 };
  if (name.startsWith('WEIGHTS'))
    return { ...whole(Uint8Array, 5121, 255), size, stride: 4 };
  throw new Error(`no way to pack ${name}`);
}

/** The bytes of one attribute, one row of `stride` for every corner. */
function rowsOf({ values, size }, store, weights) {
  const count = values.length / size;
  if (store.normal) {
    // Directions on an octahedron, as the unpacker wants them, a byte for each side.
    const four = new Float32Array(count * 4);
    for (let i = 0; i < count; i += 1) {
      const [x, y, z] = values.subarray(i * 3, i * 3 + 3),
        long = Math.hypot(x, y, z) || 1;
      four.set([x / long, long ? y / long : 1, z / long, 0], i * 4);
    }
    return new Uint8Array(MeshoptEncoder.encodeFilterOct(four, count, 4, 8));
  }
  const step = store.stride / store.bytes,
    rows = new store.Values(count * step);
  for (let i = 0; i < count; i += 1) {
    for (let k = 0; k < size; k += 1)
      rows[i * step + k] = store.into(values[i * size + k]);
    if (!weights) continue;
    // Rounded weights must still add up to one.
    const four = rows.subarray(i * step, i * step + size),
      heaviest = four.indexOf(Math.max(...four));
    four[heaviest] += 255 - four.reduce((a, b) => a + b, 0);
  }
  return new Uint8Array(rows.buffer);
}

/** Joins corners that have become the same, leaves out triangles without a surface, and puts both in the order that packs best. */
function weld(index, columns, count) {
  const same = new Map(),
    first = [],
    to = new Uint32Array(count);
  const words = columns.map(({ rows, stride }) => ({
    list: new Uint32Array(rows.buffer, rows.byteOffset, rows.byteLength / 4),
    wide: stride / 4,
  }));
  for (let i = 0; i < count; i += 1) {
    let key = '';
    for (const { list, wide } of words)
      for (let k = 0; k < wide; k += 1)
        key += `${list[i * wide + k].toString(36)} `;
    let at = same.get(key);
    if (at === undefined) {
      same.set(key, (at = first.length));
      first.push(i);
    }
    to[i] = at;
  }
  const place = words[0]; // POSITION
  const spot = (v) =>
    [0, 1, 2].map((k) => place.list[first[v] * place.wide + k]).join(' ');
  const kept = [];
  for (let i = 0; i < index.length; i += 3) {
    const three = [to[index[i]], to[index[i + 1]], to[index[i + 2]]];
    if (new Set(three.map(spot)).size === 3) kept.push(...three);
  }
  const list = Uint32Array.from(kept),
    [turn, used] = MeshoptEncoder.reorderMesh(list, true, true);
  for (const column of columns) {
    const rows = new Uint8Array(used * column.stride);
    first.forEach((from, v) => {
      if (turn[v] === 0xffffffff) return;
      const start = from * column.stride;
      rows.set(
        column.rows.subarray(start, start + column.stride),
        turn[v] * column.stride,
      );
    });
    column.rows = rows;
  }
  return { index: list, count: used, lost: index.length - list.length };
}

/** Every triangle as text, whichever of its corners comes first. */
function trianglesOf({ index, attributes }) {
  const names = Object.keys(attributes).sort();
  const corner = (i) =>
    names
      .map((n) => {
        const { values, size } = attributes[n];
        return [...values.subarray(i * size, i * size + size)]
          .map((v) => v.toFixed(5))
          .join(' ');
      })
      .join('|');
  const all = [];
  for (let i = 0; i < index.length; i += 3) {
    const [a, b, c] = [
      corner(index[i]),
      corner(index[i + 1]),
      corner(index[i + 2]),
    ];
    all.push([`${a};${b};${c}`, `${b};${c};${a}`, `${c};${a};${b}`].sort()[0]);
  }
  return all.sort();
}

async function packModel(bytes, name) {
  const model = await openModel(bytes),
    { json } = model;
  if (json.extensionsUsed?.includes(MESHOPT)) return undefined;
  const small = name.startsWith('people/') ? 'people' : SMALL.test(name);
  /** One view for each kind of row of the whole file: long ones pack better than many short ones. */
  const views = new Map();
  const viewFor = (key, about) => {
    if (!views.has(key)) views.set(key, { ...about, parts: [], length: 0 });
    return views.get(key);
  };
  const accessors = [],
    done = new Map();
  const add = (view, rows, accessor) => {
    const at = view.length;
    view.parts.push(rows);
    view.length += rows.byteLength;
    accessors.push({ view, byteOffset: at, ...accessor });
    return accessors.length - 1;
  };
  // Pictures, bones and movements go over as they are.
  const keep = new Map();
  const kept = (i) => {
    if (!keep.has(i))
      keep.set(i, {
        plain: Buffer.from(model.view(i)),
        stride: json.bufferViews[i].byteStride,
      });
    return keep.get(i);
  };
  const movedAccessor = new Map();
  const move = (i) => {
    if (!movedAccessor.has(i)) {
      const { bufferView, ...rest } = json.accessors[i];
      accessors.push({ ...rest, view: kept(bufferView) });
      movedAccessor.set(i, accessors.length - 1);
    }
    return movedAccessor.get(i);
  };
  const wanted = [];
  let lost = 0,
    corners = 0;
  for (const primitive of json.meshes.flatMap((m) => m.primitives)) {
    const key = JSON.stringify([primitive.attributes, primitive.indices]);
    const known = done.get(key);
    if (known) {
      Object.assign(primitive, structuredClone(known));
      delete primitive.extensions?.[DRACO];
      continue;
    }
    const { index, attributes } = model.mesh(primitive),
      material = json.materials?.[primitive.material]?.name;
    const names = Object.keys(attributes).sort(
      (a, b) => (b === 'POSITION') - (a === 'POSITION'),
    );
    const columns = names.map((n) => {
      const store = storeOf(n, attributes[n], material, small);
      return {
        name: n,
        ...store,
        rows: rowsOf(attributes[n], store, n.startsWith('WEIGHTS')),
      };
    });
    const mesh = weld(index, columns, attributes.POSITION.values.length / 3);
    lost += mesh.lost / 3;
    corners += mesh.count;
    const out = {};
    for (const c of columns) {
      const box = {};
      if (c.name === 'POSITION') {
        const list = new Int32Array(c.rows.buffer);
        const of = (k, pick) => {
          let best;
          for (let i = k; i < list.length; i += 3) {
            const v = ((list[i] << 8) >> 8) * 2 ** c.power;
            best = best === undefined ? v : pick(best, v);
          }
          return best;
        };
        box.min = [0, 1, 2].map((k) => of(k, Math.min));
        box.max = [0, 1, 2].map((k) => of(k, Math.max));
      }
      out[c.name] = add(
        viewFor(`${c.name} ${c.stride} ${c.type}`, {
          stride: c.stride,
          mode: 'ATTRIBUTES',
          filter: c.normal ? 'OCTAHEDRAL' : c.filter,
          target: 34962,
        }),
        c.rows,
        {
          componentType: c.type,
          count: mesh.count,
          type: `VEC${c.size}`,
          ...(c.normal || c.normalized ? { normalized: true } : {}),
          ...box,
        },
      );
    }
    const wide = mesh.count > 65535,
      list = wide ? mesh.index : Uint16Array.from(mesh.index);
    primitive.indices = add(
      viewFor(`index ${wide}`, {
        stride: wide ? 4 : 2,
        mode: 'TRIANGLES',
        filter: 'NONE',
        target: 34963,
      }),
      new Uint8Array(list.buffer),
      { componentType: wide ? 5125 : 5123, count: list.length, type: 'SCALAR' },
    );
    primitive.attributes = out;
    delete primitive.extensions?.[DRACO];
    if (primitive.extensions && !Object.keys(primitive.extensions).length)
      delete primitive.extensions;
    done.set(key, { attributes: out, indices: primitive.indices });
    wanted.push([primitive, columns, mesh.index]);
  }
  for (const skin of json.skins ?? [])
    if (skin.inverseBindMatrices !== undefined)
      skin.inverseBindMatrices = move(skin.inverseBindMatrices);
  for (const { samplers } of json.animations ?? [])
    for (const s of samplers)
      [s.input, s.output] = [move(s.input), move(s.output)];
  for (const image of json.images ?? [])
    if (image.bufferView !== undefined) image.view = kept(image.bufferView);

  // Everything one after the other. The second buffer is not in the file: it only tells how long the unpacked rows are.
  const pieces = [];
  let at = 0,
    unpacked = 0;
  const lay = (data) => {
    const from = at,
      gap = -data.length & 3;
    pieces.push(data, Buffer.alloc(gap));
    at += data.length + gap;
    return from;
  };
  const all = [...views.values(), ...keep.values()];
  json.bufferViews = all.map((v) => {
    if (v.plain)
      return {
        buffer: 0,
        byteOffset: lay(v.plain),
        byteLength: v.plain.length,
        ...(v.stride ? { byteStride: v.stride } : {}),
      };
    const rows = new Uint8Array(v.length);
    v.parts.reduce((o, p) => (rows.set(p, o), o + p.length), 0);
    const count = rows.length / v.stride,
      data = Buffer.from(
        MeshoptEncoder.encodeGltfBuffer(rows, count, v.stride, v.mode),
      ),
      byteOffset = unpacked;
    unpacked += (rows.length + 3) & ~3;
    return {
      buffer: 1,
      byteOffset,
      byteLength: rows.length,
      ...(v.mode === 'ATTRIBUTES' ? { byteStride: v.stride } : {}),
      target: v.target,
      extensions: {
        [MESHOPT]: {
          buffer: 0,
          byteOffset: lay(data),
          byteLength: data.length,
          byteStride: v.stride,
          count,
          mode: v.mode,
          ...(v.filter === 'NONE' ? {} : { filter: v.filter }),
        },
      },
    };
  });
  json.accessors = accessors.map(({ view, byteOffset, ...rest }) => ({
    bufferView: all.indexOf(view),
    ...(byteOffset ? { byteOffset } : {}),
    ...rest,
  }));
  for (const image of json.images ?? []) {
    if (!image.view) continue;
    image.bufferView = all.indexOf(image.view);
    delete image.view;
  }
  json.buffers = [
    { byteLength: at },
    { byteLength: unpacked, extensions: { [MESHOPT]: { fallback: true } } },
  ];
  const others = (list) => (list ?? []).filter((e) => e !== DRACO);
  json.extensionsUsed = [
    ...others(json.extensionsUsed),
    MESHOPT,
    'KHR_mesh_quantization',
  ];
  json.extensionsRequired = [
    ...others(json.extensionsRequired),
    MESHOPT,
    'KHR_mesh_quantization',
  ];

  const text = Buffer.from(JSON.stringify(json)),
    head = Buffer.concat([text, Buffer.alloc(-text.length & 3, ' ')]),
    start = Buffer.alloc(20),
    middle = Buffer.alloc(8);
  start.write('glTF', 0);
  start.writeUInt32LE(2, 4);
  start.writeUInt32LE(28 + head.length + at, 8);
  start.writeUInt32LE(head.length, 12);
  start.write('JSON', 16);
  middle.writeUInt32LE(at, 0);
  middle.write('BIN\0', 4);
  const file = Buffer.concat([start, head, middle, ...pieces]);

  // Read it again: the same triangles, on the grid.
  const again = await openModel(file);
  for (const [primitive, columns, index] of wanted) {
    const attributes = Object.fromEntries(
      columns
        .filter((c) => !c.normal)
        .map((c) => {
          const rows = new KINDS[c.power ? 5122 + 3 : c.type](c.rows.buffer),
            step = c.stride / (c.power ? 4 : c.bytes),
            count = c.rows.length / c.stride,
            values = new Float32Array(count * c.size);
          for (let i = 0; i < count; i += 1)
            for (let k = 0; k < c.size; k += 1) {
              const v = rows[i * step + k];
              values[i * c.size + k] = c.power
                ? (((v | 0) << 8) >> 8) * 2 ** c.power
                : v / (c.normalized ? { 5121: 255, 5123: 65535 }[c.type] : 1);
            }
          return [c.name, { values, size: c.size }];
        }),
    );
    const mine = again.mesh(primitive);
    delete mine.attributes.NORMAL;
    const [a, b] = [trianglesOf({ index, attributes }), trianglesOf(mine)];
    if (a.length !== b.length || a.some((t, i) => t !== b[i]))
      throw new Error(`${name}: a triangle changed`);
  }
  return { file, lost, corners };
}

const names = process.argv.slice(2).map((n) => `${n}.glb`);
const all = readdirSync(FOLDER, { recursive: true })
  .map((f) => String(f).replaceAll('\\', '/'))
  // Movements have no shape.
  .filter((f) => f.endsWith('.glb') && !/people\/(acts-|clips|socks)/.test(f));
const size = (file) => gzipSync(file, { level: 9 }).length;
let from = 0,
  to = 0;
for (const name of names.length ? names : all) {
  const old = readFileSync(FOLDER + name),
    made = await packModel(old, name);
  if (!made) {
    console.log(name, 'is packed already');
    continue;
  }
  from += size(old);
  to += size(made.file);
  console.log(
    name.padEnd(24),
    String(size(old)).padStart(8),
    '->',
    String(size(made.file)).padStart(8),
    `${made.corners} corners${made.lost ? `, ${made.lost} triangles without a surface left out` : ''}`,
  );
  if (!process.env.TRY) writeFileSync(FOLDER + name, made.file);
}
console.log('as downloaded:', from, '->', to);
