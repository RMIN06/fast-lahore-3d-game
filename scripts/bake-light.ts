import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';
import {
  Worker,
  isMainThread,
  parentPort,
  workerData,
} from 'node:worker_threads';
import * as THREE from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import { PLANT_KINDS, type Manifest } from '../src/realism/manifest';
import { PARTS } from '../src/realism/parts';
import { LEAF, Mesher, PETAL, SHELL } from '../src/realism/plants-build';
import { SPECIES } from '../src/realism/plants-kinds';
import { seeded } from '../src/realism/plants-lod';
import { mergeLamps } from '../src/realism/lamps';
import {
  encodeLight,
  heightOf,
  LAMP_FULL,
  LIGHT_GRID,
} from '../src/world/light-grid';
import { loadCampus } from '../src/world/campus-loader';
import { interiorLayouts } from '../src/world/interiors';
import { pointInPolygon } from '../src/systems/campus-geometry';
import { toLocal, toWorld } from '../src/systems/interior';
import { openModel } from './model-file.mjs';
import { readManifests } from './read-manifests';

// Bakes the light that never changes with the hour: for points all over the campus how much
// of the sky they see and from which side it comes, how much brick and lawn throws light at
// them, and what the lamps and the lit windows and doors give them at night. Rays through the
// finished models, with the crowns of the trees as a thin mist of leaves. The result is
// public/world/light.bin, read by src/realism/baked-light.ts for every material outdoors.
//
//   npx tsx scripts/bake-light.ts        after art/*.py, pack-models.mjs and build:outdoor
//
// It works for at most four minutes and then keeps what it has in reference/out/light.part;
// run it again until it says "light.bin". A change of the models or of this file starts anew.

const HANDS = 3;
/** Directions into the sky and down to the ground for every point. */
const UP = 40,
  DOWN = 16;
/** Nothing farther than this shades a point (m). */
const FAR = 70;
/** From this height on every second point will do: there the light changes slowly. */
const HIGH = 7;
const TIME = Number(process.env.SECONDS ?? 230) * 1000;
const { x0, z0, nx, nz, step, layers } = LIGHT_GRID;

/** What a ray meets. */
const OTHER = 0,
  BRICK = 1,
  LAWN = 2,
  /** Windows with light behind them: their own list. */
  LIT = 3;
const kindOf = (material: string): number =>
  /^(brick|block_brick|edging|path|path_edge|path_blocks|zigzag_red|terracotta)/.test(
    material,
  )
    ? BRICK
    : /^(grass|turf)/.test(material)
      ? LAWN
      : material === 'glass_lit'
        ? LIT
        : OTHER;
/** Thin or see-through: no shade worth a ray. */
const CLEAR = /^(fence|goal_net|net|net_green|net_orange|line|lamp)$/;

/** A warm surface at night: middle, direction, strength (area times brightness). */
type Glow = readonly [
  x: number,
  y: number,
  z: number,
  nx: number,
  ny: number,
  nz: number,
  power: number,
];

interface Scene {
  position: Float32Array;
  index: Uint32Array;
  /** Kind of every triangle. */
  kinds: Uint8Array;
  /** Leaves per cubic metre on the grid of `LEAVES`. */
  leaves: Float32Array;
  lamps: Float32Array;
  glows: Float32Array;
  /** 1 where a point lies well inside a building. */
  inside: Uint8Array;
  /** 1 for every column of points on the campus and just around it. */
  campus: Uint8Array;
}

/** Mist of leaves: cubes of a metre. */
const LEAVES = {
  nx: Math.ceil(nx * step),
  ny: 24,
  nz: Math.ceil(nz * step),
};

async function readScene(): Promise<Scene> {
  const root = new URL('../', import.meta.url),
    world = new URL('public/world/', root);
  const { campus } = loadCampus(
    JSON.parse(await readFile(new URL('data/campus.json', root), 'utf8')),
    { mode: 'site-plan' },
  );
  const manifests: Manifest[] = await readManifests(world);
  const position: number[] = [],
    index: number[] = [],
    kinds: number[] = [],
    glows: Glow[] = [];
  const a = new THREE.Vector3(),
    b = new THREE.Vector3(),
    c = new THREE.Vector3(),
    n = new THREE.Vector3();
  for (const part of PARTS) {
    const model = await openModel(
      await readFile(new URL(`${part}.glb`, world)),
    );
    for (const node of model.json.nodes) {
      if (node.mesh === undefined) continue;
      const [tx = 0, ty = 0, tz = 0] = node.translation ?? [];
      for (const primitive of model.json.meshes[node.mesh]!.primitives) {
        const name = model.json.materials[primitive.material!]!.name;
        if (CLEAR.test(name)) continue;
        const kind = kindOf(name),
          { index: list, attributes } = model.mesh(primitive),
          at = attributes.POSITION!.values;
        for (let i = 0; i < list.length; i += 3) {
          [a, b, c].forEach((p, k) => {
            const v = list[i + k]! * 3;
            p.set(at[v]! + tx, at[v + 1]! + ty, at[v + 2]! + tz);
          });
          const start = position.length / 3;
          position.push(...a.toArray(), ...b.toArray(), ...c.toArray());
          index.push(start, start + 1, start + 2);
          kinds.push(kind);
          if (kind !== LIT) continue;
          n.subVectors(b, a).cross(c.clone().sub(a));
          const area = n.length() / 2;
          if (area < 0.02) continue;
          n.normalize();
          glows.push([
            (a.x + b.x + c.x) / 3 + n.x * 0.15,
            (a.y + b.y + c.y) / 3 + n.y * 0.15,
            (a.z + b.z + c.z) / 3 + n.z * 0.15,
            n.x,
            n.y,
            n.z,
            area,
          ]);
        }
      }
    }
  }
  // Doors that people go through: the hall behind them is lit.
  const layouts = interiorLayouts(campus);
  for (const l of layouts)
    for (const { position: p, width, height, vestibule: v } of l.doors) {
      const middle = toWorld(l.frame, (v.u0 + v.u1) / 2, (v.v0 + v.v1) / 2),
        long = Math.hypot(p[0] - middle[0], p[1] - middle[1]) || 1,
        out = [(p[0] - middle[0]) / long, (p[1] - middle[1]) / long] as const;
      glows.push([
        p[0] + out[0] * 0.4,
        l.ground + height * 0.55,
        p[1] + out[1] * 0.4,
        out[0],
        0,
        out[1],
        width * height * 1.6,
      ]);
    }

  // The crowns: the same models as in the game (plants.ts), at their places and sizes.
  const leaves = new Float32Array(LEAVES.nx * LEAVES.ny * LEAVES.nz);
  const spots = manifests
    .flatMap((m) => m.plants)
    .filter((s) => SPECIES[s.kind]);
  const dice = seeded(4242),
    variants = spots.map((s) => Math.floor(dice() * SPECIES[s.kind].variants));
  /** Of each model: x, y, z and size of every leaf triangle. */
  const crowns = new Map<string, Float32Array>();
  spots.forEach((s, i) => {
    const species = SPECIES[s.kind],
      key = `${s.kind}-${variants[i]}`;
    let crown = crowns.get(key);
    if (!crown) {
      const mesher = new Mesher(
        PLANT_KINDS.indexOf(s.kind) * 31 + variants[i]! * 7 + 11,
      );
      species.build(mesher, 0, variants[i]!);
      const g = mesher.build(),
        p = g.getAttribute('position'),
        aux = g.getAttribute('aux'),
        list = g.index!,
        out: number[] = [];
      for (let t = 0; t < list.count; t += 3) {
        const [i0, i1, i2] = [list.getX(t), list.getX(t + 1), list.getX(t + 2)];
        const k = aux.getZ(i0);
        if (k !== LEAF && k !== SHELL && k !== PETAL) continue;
        a.fromBufferAttribute(p, i0);
        b.fromBufferAttribute(p, i1);
        c.fromBufferAttribute(p, i2);
        n.subVectors(b, a).cross(c.clone().sub(a));
        out.push(
          (a.x + b.x + c.x) / 3,
          (a.y + b.y + c.y) / 3,
          (a.z + b.z + c.z) / 3,
          // Half of a leaf card is clear.
          (n.length() / 2) * (k === SHELL ? 0.9 : 0.5),
        );
      }
      crowns.set(key, (crown = Float32Array.from(out)));
    }
    const size =
        s.s ?? species.size[0] + (species.size[1] - species.size[0]) * dice(),
      turn = s.r ?? (species.module ? 0 : dice() * Math.PI * 2);
    if (species.module) dice();
    const tall = species.module ? 1 : 0.94 + 0.12 * dice();
    dice();
    if (!species.module) dice();
    const [sin, cos] = [Math.sin(turn), Math.cos(turn)];
    for (let k = 0; k < crown.length; k += 4) {
      const x = crown[k]! * size,
        z = crown[k + 2]! * size;
      const cx = Math.floor(s.x + x * cos + z * sin - x0),
        cy = Math.floor((s.y ?? 0) + crown[k + 1]! * size * tall),
        cz = Math.floor(s.z - x * sin + z * cos - z0);
      if (
        cx < 0 ||
        cz < 0 ||
        cy < 0 ||
        cx >= LEAVES.nx ||
        cz >= LEAVES.nz ||
        cy >= LEAVES.ny
      )
        continue;
      leaves[(cy * LEAVES.nz + cz) * LEAVES.nx + cx]! +=
        crown[k + 3]! * size * size;
    }
  });

  // Rooms have their own light (rooms-light.ts): there nothing is to change.
  const inside = new Uint8Array(nx * nz * layers);
  for (const l of layouts) {
    const footprint = campus.buildings.find(
      (x) => x.id === l.buildingId,
    )!.footprint!;
    const top = Math.max(...l.floors.map((f) => f.top), 0);
    for (let iy = 0; iy < layers; iy += 1)
      for (let iz = 0; iz < nz; iz += 1)
        for (let ix = 0; ix < nx; ix += 1) {
          if (heightOf(iy) > top - 0.5) continue;
          const p: [number, number] = [x0 + ix * step, z0 + iz * step];
          const [u, v] = toLocal(l.frame, p),
            r = l.interior;
          if (
            u > r.u0 + 0.4 &&
            u < r.u1 - 0.4 &&
            v > r.v0 + 0.4 &&
            v < r.v1 - 0.4 &&
            pointInPolygon(p, footprint)
          )
            inside[(iy * nz + iz) * nx + ix] = 1;
        }
  }
  const around = campus.boundary.polygon!,
    ground = new Uint8Array(nx * nz);
  for (let iz = 0; iz < nz; iz += 1)
    for (let ix = 0; ix < nx; ix += 1)
      ground[iz * nx + ix] = [
        [0, 0],
        [7, 0],
        [-7, 0],
        [0, 7],
        [0, -7],
      ].some(([dx, dz]) =>
        pointInPolygon([x0 + ix * step + dx!, z0 + iz * step + dz!], around),
      )
        ? 1
        : 0;
  // Those of the cafe hang under its own roofs and are baked with the others.
  const lamps = mergeLamps(manifests.flatMap((m) => m.lamps));
  console.log(
    `${kinds.length} triangles, ${spots.length} plants, ${lamps.length} lamps, ${glows.length} lit windows and doors`,
  );
  return {
    position: Float32Array.from(position),
    index: Uint32Array.from(index),
    kinds: Uint8Array.from(kinds),
    leaves,
    lamps: Float32Array.from(lamps.flat()),
    glows: Float32Array.from(glows.flat()),
    inside,
    campus: ground,
  };
}

/** What a point was found to be: `out` holds its light, or it is in a wall, or its neighbours decide. */
const FOUND = 1,
  WALL = 2,
  BETWEEN = 3;

/** Bakes one row of the map after the other, whichever nobody has begun, until the time is up. */
function bake(
  s: Scene,
  out: Float32Array,
  state: Uint8Array,
  rows: Int32Array,
  until: number,
): void {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(s.position, 3));
  geometry.setIndex(new THREE.BufferAttribute(s.index.slice(), 1));
  const tree = new MeshBVH(geometry, { maxLeafTris: 6 });
  const order = geometry.index!.array;
  const ray = new THREE.Ray();
  const from = ray.origin,
    way = ray.direction,
    hit = new THREE.Vector3();
  /** Share of light that the leaves let through on the way. */
  const through = (length: number): number => {
    let sum = 0;
    for (let d = 0.6; d < length; d += 1) {
      const y = Math.floor(from.y + way.y * d);
      if (y >= LEAVES.ny) break;
      const x = Math.floor(from.x + way.x * d - x0),
        z = Math.floor(from.z + way.z * d - z0);
      if (y < 0 || x < 0 || z < 0 || x >= LEAVES.nx || z >= LEAVES.nz) continue;
      sum += s.leaves[(y * LEAVES.nz + z) * LEAVES.nx + x]!;
    }
    return Math.exp(-0.5 * sum);
  };
  const seen = (x: number, y: number, z: number): number => {
    way.set(x - from.x, y - from.y, z - from.z);
    const length = way.length();
    if (length < 0.4) return 1;
    way.divideScalar(length);
    const first = tree.raycastFirst(ray, THREE.DoubleSide);
    return first && first.distance < length - 0.3 ? 0 : through(length);
  };
  const gold = Math.PI * (3 - Math.sqrt(5));
  for (let iz = 0; iz < nz; iz += 1) {
    if (Date.now() > until) return;
    if (Atomics.compareExchange(rows, iz, 0, 1) !== 0) continue;
    for (let ix = 0; ix < nx; ix += 1)
      for (let iy = 0; iy < layers; iy += 1) {
        const at = (iy * nz + iz) * nx + ix;
        if (s.inside[at]) continue;
        if (!s.campus[iz * nx + ix]) {
          out.set([0.5, 0, 0.25, 0, 0, 0, 0, 0], at * 8);
          state[at] = FOUND;
          continue;
        }
        if (iy >= HIGH && (ix % 2 || iz % 2)) {
          state[at] = BETWEEN;
          continue;
        }
        const px = x0 + ix * step,
          py = heightOf(iy),
          pz = z0 + iz * step;
        from.set(px, py, pz);
        // Neighbours look in other directions; smoothed later, that counts for all of them.
        const spin = ((ix * 5 + iz * 3 + iy * 7) % 16) * (Math.PI / 8) * 0.61;
        let sky = 0,
          sx = 0,
          sy = 0,
          sz = 0,
          brick = 0,
          lawn = 0,
          back = 0;
        const look = (wx: number, wy: number, wz: number, share: number) => {
          from.set(px, py, pz);
          way.set(wx, wy, wz);
          const first = tree.raycastFirst(ray, THREE.DoubleSide);
          const length = first && first.distance < FAR ? first.distance : FAR,
            clear = through(length);
          if (!first || first.distance >= FAR) {
            if (wy <= 0) return;
            sky += clear * share;
            sx += clear * share * wx;
            sy += clear * share * wy;
            sz += clear * share * wz;
            return;
          }
          const face = first.face!.normal,
            // A wall seen from behind: this point is inside something.
            behind = face.x * wx + face.y * wy + face.z * wz > 0;
          if (behind) back += share;
          const kind = s.kinds[order[first.faceIndex! * 3]! / 3]!;
          if ((kind !== BRICK && kind !== LAWN) || behind) return;
          // Is that surface out in the light itself?
          hit.copy(first.point).addScaledVector(face, 0.1);
          from.copy(hit);
          way.set(face.x * 0.5, 1, face.z * 0.5 - 0.35).normalize();
          const above = tree.raycastFirst(ray, THREE.DoubleSide);
          const lit =
            above && above.distance < FAR ? 0.12 : 0.12 + 0.88 * through(30);
          // The wall right behind a point throws nothing at itself.
          const own = Math.min(1, Math.max(0, (length - 0.6) / 1.9)),
            got = lit * clear * share * own;
          if (kind === BRICK) brick += got;
          else lawn += got;
        };
        for (let i = 0; i < UP; i += 1) {
          const y = (i + 0.5) / UP,
            r = Math.sqrt(1 - y * y),
            t = i * gold + spin;
          look(Math.cos(t) * r, y, Math.sin(t) * r, 0.5 / UP);
        }
        for (let i = 0; i < DOWN; i += 1) {
          const y = -(i + 0.5) / DOWN,
            r = Math.sqrt(1 - y * y),
            t = i * gold + spin;
          look(Math.cos(t) * r, y, Math.sin(t) * r, 0.5 / DOWN);
        }
        if (back > 0.3) {
          state[at] = WALL;
          continue;
        }
        from.set(px, py, pz);
        let lamp = 0;
        for (let i = 0; i < s.lamps.length; i += 3) {
          const dx = s.lamps[i]! - px,
            dy = s.lamps[i + 1]! - py,
            dz = s.lamps[i + 2]! - pz,
            d2 = dx * dx + dy * dy + dz * dz;
          if (d2 > 196) continue;
          const fade = (1 - d2 / 196) ** 2,
            up = dy / Math.sqrt(d2 + 1e-4);
          // As LAMP_GLSL in atmosphere.ts: little goes up past the hood.
          const hood = 0.3 + 0.7 * Math.min(1, Math.max(0, (up + 0.75) / 0.7));
          const strength =
            (fade * hood * hood * (0.25 + 0.75 * Math.max(up, 0))) / (d2 + 1.2);
          if (strength < 0.0008) continue;
          lamp +=
            strength *
            seen(s.lamps[i]!, s.lamps[i + 1]! - 0.35, s.lamps[i + 2]!);
        }
        let glow = 0;
        for (let i = 0; i < s.glows.length; i += 7) {
          const dx = px - s.glows[i]!,
            dy = py - s.glows[i + 1]!,
            dz = pz - s.glows[i + 2]!,
            d2 = dx * dx + dy * dy + dz * dz;
          if (d2 > 144) continue;
          const leave =
            (dx * s.glows[i + 3]! +
              dy * s.glows[i + 4]! +
              dz * s.glows[i + 5]!) /
            Math.sqrt(d2 + 1e-4);
          if (leave <= 0) continue;
          const strength =
            (s.glows[i + 6]! * leave * (1 - d2 / 144) ** 2) /
            (Math.PI * (d2 + 0.6));
          if (strength < 0.005) continue;
          from.set(px, py, pz);
          glow +=
            strength * seen(s.glows[i]!, s.glows[i + 1]!, s.glows[i + 2]!);
        }
        out.set([sky, sx, sy, sz, brick, lawn, lamp, glow], at * 8);
        state[at] = FOUND;
      }
    Atomics.store(rows, iz, 2);
  }
}

/** Gives points inside walls and rooms the light next to them, then evens out the grain of the rays. */
function finish(all: Float32Array, state: Uint8Array): Float32Array {
  let known = Uint8Array.from(state, (v) => (v === FOUND ? 1 : 0));
  const solid = Uint8Array.from(state, (v) =>
    v === FOUND || v === BETWEEN ? 0 : 1,
  );
  const steps = [
    [1, 0, 0],
    [-1, 0, 0],
    [0, 0, 1],
    [0, 0, -1],
    [1, 0, 1],
    [-1, 0, 1],
    [1, 0, -1],
    [-1, 0, -1],
    [0, 1, 0],
    [0, -1, 0],
  ] as const;
  const near = (
    ix: number,
    iy: number,
    iz: number,
    each: (at: number, weight: number) => void,
  ) => {
    for (const [dx, dy, dz] of steps) {
      const x = ix + dx,
        y = iy + dy,
        z = iz + dz;
      if (x < 0 || y < 0 || z < 0 || x >= nx || y >= layers || z >= nz)
        continue;
      each((y * nz + z) * nx + x, dy ? 0.35 : dx && dz ? 0.7 : 1);
    }
  };
  for (let round = 0; round < 60; round += 1) {
    const next = known.slice();
    let left = 0;
    for (let iy = 0; iy < layers; iy += 1)
      for (let iz = 0; iz < nz; iz += 1)
        for (let ix = 0; ix < nx; ix += 1) {
          const at = (iy * nz + iz) * nx + ix;
          if (known[at]) continue;
          let sum = 0;
          const mean = new Float32Array(8);
          near(ix, iy, iz, (from, w) => {
            if (!known[from]) return;
            sum += w;
            for (let k = 0; k < 8; k += 1) mean[k]! += all[from * 8 + k]! * w;
          });
          if (!sum) {
            left += 1;
            continue;
          }
          all.set(
            mean.map((v) => v / sum),
            at * 8,
          );
          next[at] = 1;
        }
    known = next;
    if (!left) break;
  }
  const out = all.slice();
  for (let iy = 0; iy < layers; iy += 1)
    for (let iz = 0; iz < nz; iz += 1)
      for (let ix = 0; ix < nx; ix += 1) {
        const at = (iy * nz + iz) * nx + ix;
        if (solid[at]) continue;
        let sum = 1.6;
        const mean = all.slice(at * 8, at * 8 + 8).map((v) => v * 1.6);
        near(ix, iy, iz, (from, w) => {
          if (solid[from]) return;
          const share = w * 0.6;
          sum += share;
          for (let k = 0; k < 8; k += 1) mean[k]! += all[from * 8 + k]! * share;
        });
        // Not the lamps: their pools are smooth already and should stay round and clear.
        for (let k = 0; k < 6; k += 1) out[at * 8 + k] = mean[k]! / sum;
      }
  return out;
}

const shared = (length: number) => new SharedArrayBuffer(length);

if (!isMainThread) {
  const { scene, all, state, rows, until } = workerData as {
    scene: Scene;
    all: Float32Array;
    state: Uint8Array;
    rows: Int32Array;
    until: number;
  };
  bake(scene, all, state, rows, until);
  parentPort!.postMessage('done');
} else {
  const until = Date.now() + TIME,
    count = nx * nz * layers,
    part = new URL('../reference/out/light.part', import.meta.url);
  const scene = await readScene();
  // What the light depends on: another campus, or another way to bake it, starts anew.
  const mark = createHash('sha256');
  for (const list of [
    scene.position,
    scene.kinds,
    scene.leaves,
    scene.lamps,
    scene.glows,
  ])
    mark.update(new Uint8Array(list.buffer, list.byteOffset, list.byteLength));
  mark
    .update(bake.toString())
    .update(JSON.stringify([LIGHT_GRID, UP, DOWN, HIGH]));
  const name = mark.digest();
  const all = new Float32Array(shared(count * 32)),
    state = new Uint8Array(shared(count)),
    rows = new Int32Array(shared(nz * 4));
  const bytes = [rows, state, all].map((l) => new Uint8Array(l.buffer));
  const before = await readFile(part).catch(() => undefined);
  if (before?.subarray(0, 32).equals(name)) {
    let at = 32;
    for (const list of bytes) {
      list.set(before.subarray(at, at + list.length));
      at += list.length;
    }
    rows.forEach((v, i) => (rows[i] = v === 2 ? 2 : 0));
  }
  await Promise.all(
    Array.from(
      { length: HANDS },
      () =>
        new Promise<void>((done, fail) => {
          const hand = new Worker(new URL(import.meta.url), {
            workerData: { scene, all, state, rows, until },
          });
          hand.once('message', () => done());
          hand.once('error', fail);
        }),
    ),
  );
  await mkdir(new URL('./', part), { recursive: true });
  await writeFile(part, Buffer.concat([name, ...bytes]));
  const done = rows.filter((v) => v === 2).length;
  if (done < nz) console.log(`${done} of ${nz} rows; run it again`);
  else {
    const values = finish(all, state),
      file = encodeLight({ values, inside: scene.inside });
    await writeFile(
      new URL('../public/world/light.bin', import.meta.url),
      file,
    );
    const most = Array.from({ length: 8 }, (_, k) => {
      let m = 0;
      for (let i = k; i < values.length; i += 8) m = Math.max(m, values[i]!);
      return m.toFixed(3);
    });
    console.log(
      `light.bin: ${nx} x ${nz} x ${layers} points, ${gzipSync(file, { level: 9 }).length} bytes as downloaded; brightest ${most.join(' ')} (lamps end at ${LAMP_FULL})`,
    );
  }
}
