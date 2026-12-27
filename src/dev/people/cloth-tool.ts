/**
 * Dev-only: numbers and contact sheets of the clothes, run by scripts/people-cloth.mjs
 * (how to call it stands there).
 */
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { deflateSync, crc32 } from 'node:zlib';
import { Color } from 'three';
import { PEOPLE } from '../../realism/people';
import type { PersonAsset, PersonId } from '../../realism/people';
import { readGlb } from '../../realism/people-clips';
import {
  openBodies,
  personFile,
  realClips,
} from '../../realism/people-fixture';
import { OWN_SCARF, SCARVES } from '../../realism/people-covered';
import { parseSocks, SHADE, withoutShoes } from '../../realism/people-socks';
import { ARMS_UP, axes, Inspector, Mannequin, MOMENTS } from './cloth';
import type { Dressed, Fault, Moment, View } from './cloth';

const clips = realClips();
const ALL = Object.keys(PEOPLE) as PersonId[];

export async function count(
  ids: PersonId[] = ALL,
  level = 0,
): Promise<Record<string, Record<string, Fault>>> {
  const open = await bodies();
  const table: Record<string, Record<string, Fault>> = {};
  for (const id of ids) {
    const inspector = new Inspector(new Mannequin(id, open(id), clips), level);
    const row: Record<string, Fault> = {};
    for (const m of MOMENTS) row[m.name] = inspector.count(m);
    table[id] = row;
    const list = Object.entries(row);
    const mean = (k: keyof Fault) =>
      (list.reduce((s, [, f]) => s + f[k], 0) / list.length).toFixed(1);
    const worst = [...list]
      .sort((a, b) => b[1].through + b[1].bare - a[1].through - a[1].bare)
      .slice(0, 4);
    console.warn(
      `${id.padEnd(11)} through ${mean('through').padStart(5)}  bare ${mean('bare').padStart(5)}  inside ${mean('inside').padStart(5)}  worst: ${worst.map(([n, f]) => `${n} ${f.through.toFixed(0)}+${f.bare.toFixed(0)}`).join(', ')}`,
    );
  }
  return table;
}

// ---------------------------------------------------------------- pictures

interface Texture {
  size: number;
  data: Uint8Array;
}
function texture(id: PersonId): Texture {
  const file = personFile(id);
  const { json, bin } = readGlb(file);
  const { images, bufferViews, textures, materials } = json as {
    materials: {
      pbrMetallicRoughness: { baseColorTexture: { index: number } };
    }[];
    textures: { extensions: { EXT_texture_webp: { source: number } } }[];
    images: { bufferView: number }[];
    bufferViews: { byteOffset?: number; byteLength: number }[];
  };
  const image =
    textures[materials[0]!.pbrMetallicRoughness.baseColorTexture.index]!
      .extensions.EXT_texture_webp.source;
  const view = bufferViews[images[image]!.bufferView]!;
  const webp = Buffer.from(file, bin + (view.byteOffset ?? 0), view.byteLength);
  const data = execFileSync(
    'ffmpeg',
    [
      '-loglevel',
      'error',
      '-i',
      '-',
      '-f',
      'rawvideo',
      '-pix_fmt',
      'rgba',
      '-',
    ],
    { input: webp, maxBuffer: 64e6 },
  );
  return { size: Math.sqrt(data.length / 4), data };
}

function png(path: string, w: number, h: number, rgb: Uint8Array): void {
  const chunk = (type: string, data: Buffer) => {
    const head = Buffer.alloc(8);
    head.writeUInt32BE(data.length, 0);
    head.write(type, 4, 'latin1');
    const tail = Buffer.alloc(4);
    tail.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), data])), 0);
    return Buffer.concat([head, data, tail]);
  };
  const raw = Buffer.alloc(h * (w * 3 + 1));
  for (let y = 0; y < h; y += 1)
    raw.set(rgb.subarray(y * w * 3, (y + 1) * w * 3), y * (w * 3 + 1) + 1);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr.set([8, 2, 0, 0, 0], 8);
  writeFileSync(
    path,
    Buffer.concat([
      Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
      chunk('IHDR', ihdr),
      chunk('IDAT', deflateSync(raw)),
      chunk('IEND', Buffer.alloc(0)),
    ]),
  );
}

const CELL = [300, 330] as const;

/** One person in one pose, lit simply; faults may be painted red. */
function paint(
  out: Uint8Array,
  W: number,
  X: number,
  Y: number,
  body: Dressed,
  P: Float32Array,
  view: View,
  tex: Texture,
  tint: Color,
  scarf: Color,
  faults?: Uint8Array,
  zoom = 1,
): void {
  const { right, top, near } = axes(view);
  const [w, h] = CELL;
  const scale = 165 * zoom;
  const S = 2; // samples per side
  const depth = new Float32Array(w * h * S * S).fill(-99);
  const colour = new Float32Array(w * h * S * S * 3).fill(-1);
  const n = P.length / 3;
  const N = new Float32Array(n * 3);
  const at = new Map<string, number>();
  const same = new Int32Array(n);
  let cx = 0,
    lo = 9,
    hi = -9,
    k = 0;
  const px = new Float32Array(n),
    py = new Float32Array(n),
    pz = new Float32Array(n);
  for (const v of body.index) {
    const [x, y, z] = [P[v * 3]!, P[v * 3 + 1]!, P[v * 3 + 2]!];
    px[v] = right[0] * x + right[1] * y + right[2] * z;
    py[v] = top[0] * x + top[1] * y + top[2] * z;
    pz[v] = near[0] * x + near[1] * y + near[2] * z;
    cx += px[v]!;
    lo = Math.min(lo, py[v]!);
    hi = Math.max(hi, py[v]!);
    k += 1;
    const key = `${body.position[v * 3]!.toFixed(4)},${body.position[v * 3 + 1]!.toFixed(4)},${body.position[v * 3 + 2]!.toFixed(4)},${body.mask[v * 4]}`;
    if (!at.has(key)) at.set(key, v);
    same[v] = at.get(key)!;
  }
  cx /= k;
  const cy = (lo + hi) / 2;
  const T = body.index.length / 3;
  for (let t = 0; t < T; t += 1) {
    const [a, b, c] = [0, 1, 2].map(
      (j) => same[body.index[t * 3 + j]!]! * 3,
    ) as [number, number, number];
    const e = [0, 1, 2].map((j) => P[b + j]! - P[a + j]!),
      f = [0, 1, 2].map((j) => P[c + j]! - P[a + j]!);
    const m = [
      e[1]! * f[2]! - e[2]! * f[1]!,
      e[2]! * f[0]! - e[0]! * f[2]!,
      e[0]! * f[1]! - e[1]! * f[0]!,
    ];
    for (const q of [a, b, c])
      for (let j = 0; j < 3; j += 1) N[q + j]! += m[j]!;
  }
  const lin = (v: number) => (v / 255) ** 2.2;
  for (let t = 0; t < T; t += 1) {
    const ids = [
      body.index[t * 3]!,
      body.index[t * 3 + 1]!,
      body.index[t * 3 + 2]!,
    ] as const;
    const X3 = ids.map((v) => ((px[v]! - cx) * scale + w / 2) * S) as [
      number,
      number,
      number,
    ];
    const Y3 = ids.map((v) => (h / 2 - (py[v]! - cy) * scale) * S) as [
      number,
      number,
      number,
    ];
    const area =
      (X3[1] - X3[0]) * (Y3[2] - Y3[0]) - (Y3[1] - Y3[0]) * (X3[2] - X3[0]);
    if (Math.abs(area) < 1e-9) continue;
    for (
      let y = Math.max(0, Math.ceil(Math.min(...Y3)));
      y <= Math.min(h * S - 1, Math.max(...Y3));
      y += 1
    )
      for (
        let x = Math.max(0, Math.ceil(Math.min(...X3)));
        x <= Math.min(w * S - 1, Math.max(...X3));
        x += 1
      ) {
        const u =
            ((X3[1] - x) * (Y3[2] - y) - (Y3[1] - y) * (X3[2] - x)) / area,
          v = ((X3[2] - x) * (Y3[0] - y) - (Y3[2] - y) * (X3[0] - x)) / area,
          q = 1 - u - v;
        if (u < 0 || v < 0 || q < 0) continue;
        const z = u * pz[ids[0]]! + v * pz[ids[1]]! + q * pz[ids[2]]!;
        const i = y * w * S + x;
        if (z <= depth[i]!) continue;
        const mixed = (arr: ArrayLike<number>, size: number, j: number) =>
          u * arr[ids[0] * size + j]! +
          v * arr[ids[1] * size + j]! +
          q * arr[ids[2] * size + j]!;
        const tx = Math.min(
            tex.size - 1,
            Math.floor((mixed(body.uv, 2, 0) / 65535) * tex.size),
          ),
          ty = Math.min(
            tex.size - 1,
            Math.floor((mixed(body.uv, 2, 1) / 65535) * tex.size),
          );
        const o = (ty * tex.size + tx) * 4;
        const on = body.mask[ids[0] * 4 + 3]! > 127;
        if (!on && tex.data[o + 3]! < 107) continue;
        depth[i] = z;
        const nn = [0, 1, 2].map(
          (j) =>
            u * N[same[ids[0]]! * 3 + j]! +
            v * N[same[ids[1]]! * 3 + j]! +
            q * N[same[ids[2]]! * 3 + j]!,
        );
        const len = Math.hypot(...nn) || 1;
        const flip = area > 0 ? -1 : 1; // seen from inside
        const d = (a: readonly number[]) =>
          (flip * (a[0]! * nn[0]! + a[1]! * nn[1]! + a[2]! * nn[2]!)) / len;
        const light =
          0.3 +
          0.25 * (0.5 + 0.5 * d([0, 1, 0])) +
          0.75 *
            Math.max(
              0,
              d([
                near[0] * 0.6 + right[0] * -0.5,
                0.62,
                near[2] * 0.6 + right[2] * -0.5,
              ]),
            );
        const m = mixed(body.mask, 4, 2) / 255;
        const veil = scarf.toArray();
        const dyed = body.mask[ids[0] * 4 + 3] === OWN_SCARF;
        const c = on
          ? (m > 0.05 ? veil.map((g) => (g * m) / SHADE) : SOCK).map(
              (g) => g * light,
            )
          : dyed
            ? veil.map(
                (g, j) => (g * lin(tex.data[o + j]!) * light) / BAKED[j]!,
              )
            : [tint.r, tint.g, tint.b].map(
                (g, j) =>
                  lin(tex.data[o + j]!) * (1 + (g / 0.72 - 1) * m) * light,
              );
        if (faults?.[t]) c.splice(0, 3, 1, 0.02, 0.02);

        colour.set(c, i * 3);
      }
  }
  for (let y = 0; y < h; y += 1)
    for (let x = 0; x < w; x += 1)
      for (let j = 0; j < 3; j += 1) {
        let s = 0;
        for (let a = 0; a < S; a += 1)
          for (let b = 0; b < S; b += 1) {
            const v = colour[((y * S + a) * w * S + x * S + b) * 3 + j]!;
            s += v < 0 ? 0.62 : v;
          }
        out[((Y + y) * W + X + x) * 3 + j] = Math.min(
          255,
          Math.round((s / (S * S)) ** (1 / 2.2) * 255),
        );
      }
}

/** As in the shader of src/realism/people.ts. */
const SOCK = [0.045, 0.047, 0.055];
const BAKED = new Color('#d9cbb8').toArray();

/** The bodies of the game; with PRAYING=1 in socks. */
async function bodies(): Promise<(id: PersonId) => PersonAsset> {
  const open = await openBodies(clips);
  if (!process.env.PRAYING) return open;
  const { names } = clips.skeleton;
  const socks = parseSocks(personFile('socks'), names);
  return (id) => {
    const body = open(id);
    return { ...body, ...withoutShoes(body, socks.get(id)!) };
  };
}

/** Rows: people and moments; columns: views. */
export async function sheet(
  path: string,
  ids: PersonId[],
  names: string[],
  views: View[],
  perRow = 4,
  marks = false,
  level = 0,
  zoom = 1,
): Promise<void> {
  const open = await bodies();
  const cells: { id: PersonId; moment: Moment }[] = ids.flatMap((id) =>
    names
      .flatMap((n) => [...MOMENTS, ARMS_UP].filter((m) => m.name === n))
      .map((moment) => ({ id, moment })),
  );
  const [w, h] = CELL;
  const across = Math.min(perRow, cells.length) * views.length;
  const down = Math.ceil(cells.length / perRow);
  const W = across * w;
  const out = new Uint8Array(W * down * h * 3).fill(205);
  let who: { id: PersonId; inspector: Inspector; tex: Texture } | undefined;
  cells.forEach(({ id, moment }, i) => {
    if (who?.id !== id)
      who = {
        id,
        inspector: new Inspector(new Mannequin(id, open(id), clips), level),
        tex: texture(id),
      };
    if (marks) who.inspector.count(moment);
    const P = who.inspector.who.pose(moment);
    views.forEach((view, k) =>
      paint(
        out,
        W,
        ((i % perRow) * views.length + k) * w,
        Math.floor(i / perRow) * h,
        who!.inspector.body,
        P,
        view,
        who!.tex,
        new Color(PEOPLE[id].tint[0]!),
        new Color(SCARVES[ALL.indexOf(id) % SCARVES.length]),
        marks ? who!.inspector.faults : undefined,
        zoom,
      ),
    );
  });
  png(path, W, down * h, out);
}

export async function run(args: string[]): Promise<void> {
  const [what, ...rest] = args;
  const list = (s?: string) =>
    !s || s === 'all' ? ALL : (s.split(',') as PersonId[]);
  if (what === 'count') {
    const table = await count(list(rest[1]), Number(rest[2] ?? 0));
    if (rest[0]) writeFileSync(rest[0], JSON.stringify(table));
  } else if (what === 'sheet') {
    const [
      path,
      who,
      moments,
      turns = '0,90,180',
      perRow = '2',
      marks = '',
      level = '0',
      zoom = '1',
    ] = rest;
    await sheet(
      path!,
      list(who),
      moments === 'all' ? MOMENTS.map((m) => m.name) : moments!.split(';'),
      turns.split(',').map((t) => ({ turn: Number(t), up: 6 })),
      Number(perRow),
      marks === 'marks',
      Number(level),
      Number(zoom),
    );
  } else throw new Error('count or sheet?');
}
