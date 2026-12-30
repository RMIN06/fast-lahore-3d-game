import * as THREE from 'three';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { patch } from './materials';
import type { Hides } from './cull/skyline';
import { inWedge, wedge } from './plants-lod';
import { loadFile } from '../world/downloads';
import { VEHICLE_SHADE } from './contact-shade';
import {
  VEHICLE_KINDS,
  type VehicleColour,
  type VehicleKind,
  type VehicleSpot,
} from './manifest';

/** Paint as seen on dusty cars, not showroom ones. */
export const PAINT: Record<VehicleColour, number> = {
  white: 0xd9d8d3,
  silver: 0xa3a6a8,
  black: 0x14151a,
  maroon: 0x4c141b,
  grey: 0x5a5e63,
  blue: 0x24406e,
  red: 0x9c1a1c,
};
/** Beyond this many metres the light model is drawn. */
const FAR: Record<VehicleKind, number> = {
  hatch: 34,
  sedan: 34,
  van: 34,
  suv: 34,
  bike: 20,
};
/** The lists are sorted again after the camera has moved this far. */
const STEP = 1.5;

/**
 * Sorts instances into near and far lists. `spots` holds x, z pairs; indices are
 * written into `near` and `far`. Returns how many are near. No allocations.
 */
export function splitByDistance(
  spots: Float32Array,
  x: number,
  z: number,
  limit: number,
  near: Uint16Array,
  far: Uint16Array,
): number {
  let n = 0,
    f = 0;
  for (let i = 0; i < spots.length / 2; i++) {
    const dx = spots[i * 2]! - x,
      dz = spots[i * 2 + 1]! - z;
    if (dx * dx + dz * dz < limit * limit) near[n++] = i;
    else far[f++] = i;
  }
  return n;
}

/**
 * Moves the vehicles in the view wedge (see `inWedge`) to the front of the first `count` of `ids`;
 * within both groups the order stays. Returns how many are in view. `spare`: as long as `ids`.
 */
export function viewFirst(
  ids: Uint16Array,
  count: number,
  spots: Float32Array,
  x: number,
  z: number,
  fx: number,
  fz: number,
  half: number,
  spare: Uint16Array,
  /** What houses hide counts as out of view. */
  line?: Hides,
): number {
  let n = 0,
    rest = 0;
  for (let i = 0; i < count; i++) {
    const k = ids[i]!;
    const vx = spots[k * 2]!,
      vz = spots[k * 2 + 1]!;
    if (
      inWedge(vx - x, vz - z, REACH, fx, fz, half) &&
      !line?.hides(vx - REACH, vz - REACH, vx + REACH, vz + REACH, HIGH)
    )
      ids[n++] = k;
    else spare[rest++] = k;
  }
  for (let i = 0; i < rest; i++) ids[n + i] = spare[i]!;
  return n;
}

/** Of no size and under the ground: nothing of it is seen. */
const NOWHERE = new THREE.Matrix4().makeScale(0, 0, 0).setPosition(0, -60, 0);

/** Longest half length of a vehicle (m), with some room for its shadow's soft edge. */
const REACH = 3;
/** Higher than any of them, also one that leans on a kerb (m). */
const HIGH = 3.5;

/**
 * How many of the first `count` instances are needed so that every one inside the view is among them.
 * The lists run from near to far, so a shadow box around the viewer needs only their beginning.
 */
export function lastInside(
  matrices: ArrayLike<number>,
  count: number,
  view: THREE.Frustum,
  ball: THREE.Sphere,
): number {
  ball.radius = REACH;
  for (let i = count - 1; i >= 0; i--) {
    ball.center.set(
      matrices[i * 16 + 12]!,
      matrices[i * 16 + 13]!,
      matrices[i * 16 + 14]!,
    );
    if (view.intersectsSphere(ball)) return i + 1;
  }
  return 0;
}

/** One material for every vehicle: colour, gloss and "takes the paint" come from the vertices. */
function bodyMaterial(): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({
    name: 'vehicle',
    vertexColors: true,
    roughness: 1,
    metalness: 1,
    envMapIntensity: 1.15,
  });
  patch(m, 'vehicle', (s) => {
    s.vertexShader = s.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nattribute vec3 aLook; varying vec4 vLook;',
      )
      .replace(
        '#include <color_vertex>',
        `
        vColor = vec4(1.0);
        vColor.rgb = color.rgb;
        #ifdef USE_INSTANCING_COLOR
          vColor.rgb *= mix(vec3(1.0), instanceColor.rgb, aLook.z);
        #endif
        vLook = vec4(aLook, position.y);`,
      );
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nvarying vec4 vLook; float vDust;',
      )
      // Lahore dust: thick on the sills, a thin film on everything that faces up.
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vDust = smoothstep(0.55, 0.1, vLook.w) * (0.05 + 0.27 * nFbm(vW.xz * 3.0 + vW.y * 5.0)) + 0.02;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.36, 0.30, 0.235), vDust);`,
      )
      // Lacquer over the paint mirrors more sky than bare plastic.
      .replace(
        '#include <lights_physical_fragment>',
        `#include <lights_physical_fragment>
        material.specularColor = max(material.specularColor, vec3(0.085 * vLook.z));`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        'float roughnessFactor = mix(vLook.x, 0.95, min(1.0, vDust * 1.5));',
      )
      .replace(
        '#include <metalnessmap_fragment>',
        'float metalnessFactor = vLook.y * (1.0 - vDust);',
      )
      // The clear coat: a sharp mirror of sky and horizon over the soft shine of the paint.
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
        #ifdef USE_ENVMAP
        {
          float coat = vLook.z * (1.0 - min(1.0, vDust * 2.5)) * (0.045 + 0.75 * pow(1.0 - saturate(dot(normal, geometryViewDir)), 5.0));
          reflectedLight.indirectDiffuse *= 1.0 - coat;
          reflectedLight.indirectSpecular += coat * getIBLRadiance(geometryViewDir, normal, 0.05);
        }
        #endif`,
      );
  });
  return m;
}

/** Soft dark patch on the ground, so parked cars do not float in open shade. */
function shadeMaterial(): THREE.MeshBasicMaterial {
  const m = new THREE.MeshBasicMaterial({
    name: 'vehicle-shade',
    color: 0x000000,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  m.defines = { USE_UV: '' };
  m.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <map_fragment>',
        `
      vec2 q = abs(vUv * 2.0 - 1.0);
      // An oval with full sides: a car is no circle, and its shade has no corners.
      float r = pow(q.x * q.x * q.x + q.y * q.y * q.y, 1.0 / 3.0);
      diffuseColor.a = 0.72 * (1.0 - smoothstep(0.45, 1.0, r));`,
      )
      // Dark stays dark: fade out with distance instead of turning into pale haze.
      .replace(
        '#include <fog_fragment>',
        'gl_FragColor.a *= smoothstep(160.0, 60.0, 1.0 / gl_FragCoord.w);',
      );
  };
  m.fog = false;
  return m;
}

/** glTF carries (roughness, metalness) and (paint, -) as two uv sets; pack them into one attribute. */
function packLook(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const a = g.getAttribute('uv'),
    b = g.getAttribute('uv1'),
    look = new Float32Array(a.count * 3);
  for (let i = 0; i < a.count; i++)
    look.set([a.getX(i), 1 - a.getY(i), b.getX(i)], i * 3);
  g.setAttribute('aLook', new THREE.BufferAttribute(look, 3));
  g.deleteAttribute('uv');
  g.deleteAttribute('uv1');
  thinSeams(g);
  return g;
}

/** Widest gap between two panels (m); in the model they are up to twice that and pitch black. */
const SEAM = 0.006;

/**
 * The gaps round doors and bonnet as fine shadows in the colour of the car. The
 * model has them as strips of their own: rough, no paint, nearly black.
 */
export function thinSeams(g: THREE.BufferGeometry): void {
  const p = g.getAttribute('position'),
    color = g.getAttribute('color'),
    look = g.getAttribute('aLook'),
    index = g.getIndex();
  if (!index) return;
  const seam = (i: number) =>
    Math.abs(color.getX(i) - 0.012) < 0.002 &&
    Math.abs(look.getX(i) - 0.8) < 0.02 &&
    look.getZ(i) < 0.5;
  const at = (i: number) => new THREE.Vector3().fromBufferAttribute(p, i);
  // The corner across the strip is the nearest one. Corners in one place move together.
  const name = (q: THREE.Vector3) =>
    q
      .toArray()
      .map((k) => Math.round(k * 5000))
      .join();
  const across = new Map<string, { to: THREE.Vector3; wide: number }>();
  const mine = new Set<number>();
  for (let t = 0; t < index.count; t += 3) {
    const v = [0, 1, 2].map((k) => index.getX(t + k));
    if (!v.every(seam)) continue;
    for (const k of [0, 1, 2]) {
      mine.add(v[k]!);
      const a = at(v[k]!),
        b = at(v[(k + 1) % 3]!),
        wide = a.distanceTo(b);
      for (const [from, to] of [
        [a, b],
        [b, a],
      ] as const) {
        const known = across.get(name(from));
        if (!known || wide < known.wide) across.set(name(from), { to, wide });
      }
    }
  }
  for (const i of mine) {
    const from = at(i),
      other = across.get(name(from))!;
    color.setXYZ(i, 0.13, 0.13, 0.13);
    look.setZ(i, 0.8);
    if (other.wide <= SEAM || other.wide > 0.03) continue;
    from.lerp(other.to, (1 - SEAM / other.wide) / 2);
    p.setXYZ(i, from.x, from.y, from.z);
  }
}

/**
 * One vehicle on its own (a mini-game that moves it): nose along +X, wheels on
 * the ground. The caller owns and disposes both parts. Colour it with
 * InstancedMesh.setColorAt.
 */
export async function loadVehicle(kind: VehicleKind) {
  const draco = new DRACOLoader().setDecoderPath('/draco/');
  try {
    const { scene } = await new GLTFLoader()
      .setDRACOLoader(draco)
      .parseAsync(await loadFile('world/vehicles.glb'), '');
    const source = scene.getObjectByName(kind);
    let mine: THREE.BufferGeometry | undefined;
    scene.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      if (o === source) mine = packLook(o.geometry as THREE.BufferGeometry);
      else (o.geometry as THREE.BufferGeometry).dispose();
    });
    if (!mine) throw new Error(`vehicles.glb has no mesh "${kind}"`);
    return { geometry: mine, material: bodyMaterial() };
  } finally {
    draco.dispose();
  }
}

interface Row {
  /** Indices of `spots` in this row. */
  ids: readonly number[];
  limit: number;
  /** x, z of every instance. */
  at: Float32Array;
  matrices: Float32Array;
  colours: Float32Array;
  near: THREE.InstancedMesh;
  far: THREE.InstancedMesh;
  nearIds: Uint16Array;
  farIds: Uint16Array;
  /** The same, those in view first, as they lie on the graphics chip. */
  nearDrawn: Uint16Array;
  farDrawn: Uint16Array;
  /** How many the lists hold in all; the first ones, `mesh.count`, are in view. */
  nearAll: number;
  farAll: number;
}

export interface VehicleField {
  group: THREE.Group;
  /** Resolves when the models are in the scene. */
  ready: Promise<void>;
  update: (camera: THREE.Camera) => void;
  spots: readonly VehicleSpot[];
  /** Somebody drives away with it: it and its shade are no longer drawn here. */
  take: (index: number) => void;
  /** Leans one on its wheels (rad): sideways and nose up. A knock, an alarm. */
  rock: (index: number, roll: number, pitch: number) => void;
  /**
   * Somebody has pushed it: it is drawn here now, also when the campus is drawn
   * anew. `lean` (right side down) and `nod` (nose up) in rad, `y` its ground.
   */
  move: (
    index: number,
    x: number,
    z: number,
    yaw: number,
    lean: number,
    y?: number,
    nod?: number,
  ) => void;
  /** This one is at its place again. */
  back: (index: number) => void;
  /** All of them back in their places. */
  home: () => void;
  /** Goes up whenever one stands elsewhere than before. */
  changes: number;
  /** Somebody asks for `choose` in every picture (cull/campus-cull.ts); else `update` does. */
  chosen: boolean;
  /** Draws those in view that no house hides. */
  choose: (line?: Hides) => void;
}

/** The parked vehicles of the campus that is on the screen now. */
export const parkedField: { current?: VehicleField | undefined } = {};
/** Those somebody drove away with stay away, also when the campus is drawn anew. */
const taken = new Set<string>();
/** Where the pushed ones are now. */
interface Place {
  x: number;
  y: number;
  z: number;
  r: number;
  lean: number;
  nod: number;
}
const places = new Map<string, Place>();
const nameOf = (s: VehicleSpot) => `${s.kind}:${s.x}:${s.z}`;
/** The visit is over: everything stands where it was. */
export function vehiclesHome(): void {
  if (!taken.size && !places.size) return;
  parkedField.current?.home();
  taken.clear();
  places.clear();
}

/** Parked cars and motorbikes: 2 draw calls per kind (near and far) plus one for the shade under them. */
export function makeVehicles(
  spots: readonly VehicleSpot[],
  aniso: number,
): VehicleField {
  const group = new THREE.Group();
  group.name = 'vehicles';
  const rows: Row[] = [];
  const last = new THREE.Vector3(1e9, 0, 0),
    eye = new THREE.Vector3(),
    ahead = new THREE.Vector3(),
    spare = new Uint16Array(spots.length),
    order = new Uint16Array(spots.length);
  let viewer: THREE.Camera | undefined,
    half = Math.PI;
  if (!spots.length)
    return {
      group,
      ready: Promise.resolve(),
      update: () => {},
      spots,
      take: () => {},
      rock: () => {},
      move: () => {},
      back: () => {},
      home: () => {},
      changes: 0,
      chosen: false,
      choose: () => {},
    };

  // Everything shares one bounding sphere, so culling stays right while the lists change.
  const box = new THREE.Box3();
  for (const s of spots) box.expandByPoint(new THREE.Vector3(s.x, 0, s.z));
  const sphere = box.expandByScalar(3).getBoundingSphere(new THREE.Sphere());
  const o = new THREE.Object3D(),
    tint = new THREE.Color(),
    view = new THREE.Frustum(),
    lensView = new THREE.Matrix4(),
    ball = new THREE.Sphere();

  const flat = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const shade = new THREE.InstancedMesh(flat, shadeMaterial(), spots.length);
  /** The vehicle where it stands now, into `o.matrix`. */
  const stand = (s: VehicleSpot, roll = 0, pitch = 0) => {
    const p = places.get(nameOf(s));
    o.position.set(p?.x ?? s.x, p?.y ?? s.y ?? 0.05, p?.z ?? s.z);
    o.rotation.set(
      (p?.lean ?? 0) + roll,
      p?.r ?? s.r,
      (p?.nod ?? 0) + pitch,
      'YXZ',
    );
    // On its side it lies on bars and pegs, not in the ground.
    if (p) o.position.y += 0.1 * Math.min(1, Math.abs(p.lean));
    o.scale.setScalar(1);
    o.updateMatrix();
    if (taken.has(nameOf(s))) o.matrix.copy(NOWHERE);
  };
  const putShade = (i: number) => {
    const s = spots[i]!,
      p = places.get(nameOf(s));
    o.position.set(p?.x ?? s.x, (p?.y ?? s.y ?? 0.05) + 0.012, p?.z ?? s.z);
    o.rotation.set(0, p?.r ?? s.r, 0, 'YXZ');
    o.scale.set(VEHICLE_SHADE[s.kind][0], 1, VEHICLE_SHADE[s.kind][1]);
    o.updateMatrix();
    if (taken.has(nameOf(s))) o.matrix.copy(NOWHERE);
    shade.setMatrixAt(i, o.matrix);
    shade.instanceMatrix.needsUpdate = true;
  };
  spots.forEach((_, i) => putShade(i));
  shade.boundingSphere = sphere;
  shade.matrixAutoUpdate = false;
  shade.name = 'vehicle-shade';
  group.add(shade);
  o.scale.setScalar(1);

  const draw = (
    mesh: THREE.InstancedMesh,
    ids: Uint16Array,
    count: number,
    inView: number,
    row: Row,
  ) => {
    const m = mesh.instanceMatrix.array,
      c = mesh.instanceColor!.array;
    for (let i = 0; i < count; i++) {
      const k = ids[i]!;
      for (let j = 0; j < 16; j++) m[i * 16 + j] = row.matrices[k * 16 + j]!;
      for (let j = 0; j < 3; j++) c[i * 3 + j] = row.colours[k * 3 + j]!;
    }
    mesh.count = inView;
    mesh.visible = count > 0;
    mesh.instanceMatrix.needsUpdate = true;
    mesh.instanceColor!.needsUpdate = true;
  };

  /** One has moved: the lists stay, the pictures are written again. */
  let moved = false;
  /** Puts those in view first and writes the list, if it is another one than before. */
  const list = (
    mesh: THREE.InstancedMesh,
    ids: Uint16Array,
    drawn: Uint16Array,
    count: number,
    row: Row,
    line: Hides | undefined,
    anew: boolean,
  ) => {
    for (let i = 0; i < count; i++) order[i] = ids[i]!;
    const inView = viewFirst(
      order,
      count,
      row.at,
      eye.x,
      eye.z,
      ahead.x,
      ahead.z,
      half,
      spare,
      line,
    );
    let same = !anew && mesh.count === inView;
    for (let i = 0; i < count && same; i++) same = drawn[i] === order[i];
    if (same) return;
    for (let i = 0; i < count; i++) drawn[i] = order[i]!;
    draw(mesh, drawn, count, inView, row);
  };
  /** Which vehicles this picture needs. Same lists as before: nothing is written. */
  const choose = (line?: Hides) => {
    if (!viewer) return;
    viewer.getWorldPosition(eye);
    viewer.getWorldDirection(ahead);
    const lens = viewer as THREE.PerspectiveCamera;
    half = lens.isPerspectiveCamera
      ? wedge(lens.fov / lens.zoom, lens.aspect, ahead.y)
      : Math.PI;
    ahead.setY(0).normalize();
    for (const row of rows) {
      list(row.near, row.nearIds, row.nearDrawn, row.nearAll, row, line, moved);
      list(row.far, row.farIds, row.farDrawn, row.farAll, row, line, moved);
    }
    moved = false;
  };
  const update = (camera: THREE.Camera) => {
    if (!rows.length) return;
    viewer = camera;
    camera.getWorldPosition(eye);
    if (eye.distanceToSquared(last) < STEP * STEP) {
      if (!field.chosen) choose();
      return;
    }
    last.copy(eye);
    for (const row of rows) {
      const n = splitByDistance(
        row.at,
        eye.x,
        eye.z,
        row.limit,
        row.nearIds,
        row.farIds,
      );
      const f = row.at.length / 2 - n,
        away = (i: number) =>
          (row.at[i * 2]! - eye.x) ** 2 + (row.at[i * 2 + 1]! - eye.z) ** 2;
      row.farIds.subarray(0, f).sort((a, b) => away(a) - away(b));
      row.nearAll = n;
      row.farAll = f;
    }
    if (!field.chosen) choose();
  };

  const draco = new DRACOLoader().setDecoderPath('/draco/');
  const ready = loadFile('world/vehicles.glb')
    .then((data) => new GLTFLoader().setDRACOLoader(draco).parseAsync(data, ''))
    .then((gltf) => {
      const material = bodyMaterial();
      material.userData.aniso = aniso; // no textures here; kept so quality changes can see what was asked for
      for (const kind of VEHICLE_KINDS) {
        const ids = spots.flatMap((s, i) => (s.kind === kind ? [i] : []));
        const mine = ids.map((i) => spots[i]!);
        if (!mine.length) continue;
        const mesh = (name: string, all: () => number) => {
          const source = gltf.scene.getObjectByName(name);
          if (!(source instanceof THREE.Mesh))
            throw new Error(`vehicles.glb has no mesh "${name}"`);
          const m = new THREE.InstancedMesh(
            packLook(source.geometry as THREE.BufferGeometry),
            material,
            mine.length,
          );
          m.instanceColor = new THREE.InstancedBufferAttribute(
            new Float32Array(mine.length * 3),
            3,
          );
          m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
          m.name = name;
          m.castShadow = m.receiveShadow = true;
          m.matrixAutoUpdate = false;
          m.boundingSphere = sphere;
          // Those behind the viewer throw shadows as well. The shared sphere spans every car park: ask per vehicle.
          let inView = 0;
          m.onBeforeShadow = (_r, _o, _c, lens) => {
            inView = m.count;
            view.setFromProjectionMatrix(
              lensView.multiplyMatrices(
                lens.projectionMatrix,
                lens.matrixWorldInverse,
              ),
            );
            m.count = lastInside(m.instanceMatrix.array, all(), view, ball);
          };
          m.onAfterShadow = () => {
            m.count = inView;
          };
          group.add(m);
          return m;
        };
        const row: Row = {
          ids,
          limit: FAR[kind],
          at: new Float32Array(mine.flatMap((s) => [s.x, s.z])),
          matrices: new Float32Array(mine.length * 16),
          colours: new Float32Array(mine.length * 3),
          near: mesh(kind, () => row.nearAll),
          far: mesh(`${kind}_far`, () => row.farAll),
          nearIds: new Uint16Array(mine.length),
          farIds: new Uint16Array(mine.length),
          nearDrawn: new Uint16Array(mine.length),
          farDrawn: new Uint16Array(mine.length),
          nearAll: 0,
          farAll: 0,
        };
        mine.forEach((s, i) => {
          stand(s);
          o.matrix.toArray(row.matrices, i * 16);
          const p = places.get(nameOf(s));
          if (p) row.at.set([p.x, p.z], i * 2);
          tint.setHex(PAINT[s.colour]).toArray(row.colours, i * 3);
        });
        rows.push(row);
      }
      last.x = 1e9;
      draco.dispose();
    });
  ready.catch((e: unknown) => console.warn('Vehicles are not available', e));
  const write = (index: number, m: THREE.Matrix4) => {
    for (const row of rows) {
      const i = row.ids.indexOf(index);
      if (i < 0) continue;
      m.toArray(row.matrices, i * 16);
      // For near and far the next time the lists are sorted.
      const s = spots[index]!,
        p = places.get(nameOf(s));
      row.at[i * 2] = p?.x ?? s.x;
      row.at[i * 2 + 1] = p?.z ?? s.z;
    }
    moved = true;
    field.changes += 1;
  };
  const field: VehicleField = {
    group,
    ready,
    update,
    spots,
    changes: 0,
    chosen: false,
    choose,
    take(index) {
      const s = spots[index];
      if (!s) return;
      taken.add(nameOf(s));
      putShade(index);
      write(index, NOWHERE);
    },
    rock(index, roll, pitch) {
      const s = spots[index];
      if (!s || taken.has(nameOf(s))) return;
      stand(s, roll, pitch);
      write(index, o.matrix);
    },
    move(index, x, z, yaw, lean, y, nod = 0) {
      const s = spots[index];
      if (!s) return;
      const name = nameOf(s);
      let p = places.get(name);
      if (!p)
        places.set(name, (p = { x: 0, y: 0, z: 0, r: 0, lean: 0, nod: 0 }));
      p.x = x;
      p.y = y ?? s.y ?? 0.05;
      p.z = z;
      p.r = yaw;
      p.lean = lean;
      p.nod = nod;
      putShade(index);
      field.rock(index, 0, 0);
    },
    back(index) {
      const s = spots[index];
      if (!s) return;
      taken.delete(nameOf(s));
      places.delete(nameOf(s));
      putShade(index);
      field.rock(index, 0, 0);
    },
    home() {
      spots.forEach((_, i) => field.back(i));
    },
  };
  parkedField.current = field;
  return field;
}
