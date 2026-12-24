import * as THREE from 'three';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { makeBirds } from './birds';
import { makeCat } from './cat';
import type { Manifest } from './manifest';
import { PARTS } from './parts';
import { makeLampGlow } from './lamp-glow';
import { mergeLamps, type LampPoint } from './lamps';
import { worldMaterial } from './materials';
import { breathe } from '../systems/slices';
import { download, fileUrl, loadFile } from '../world/packed';
import { growModels, makeGrass, makePlants, type PlantField } from './plants';
import { makeVehicles } from './vehicles';
import { makePools, type Pools } from './water';

/** Every outdoor part, each built by a Blender script in art/. Missing ones are skipped. */
export { PARTS };

export const gltfLoader = new GLTFLoader().setDRACOLoader(
  new DRACOLoader().setDecoderPath('/draco/'),
);

/** Flat things, and 5 cm window frames right on their wall, that never throw a visible shadow. */
const NO_SHADOW = new Set([
  'grass',
  'paving',
  'path',
  'tile_path',
  'zigzag',
  'zigzag_red',
  'path_blocks',
  'turf_light',
  'turf_dark',
  'paver',
  'lamp',
  'soil',
  'court',
  'line',
  'asphalt',
  'glass',
  'net',
  'grass_dry',
  'carpark',
  'concrete',
  'concrete_pale',
  'clay',
  'bare',
  'fence',
  'goal_net',
  'edging',
  'terrace',
  'court_green',
  'court_blue',
  'pool_floor',
  'signs',
  'window',
  'glass_lit',
  'tile_band',
  'tile_blue',
]);

/** Ground hides nothing behind it, so it is drawn after everything that stands on it: covered pixels cost nothing. */
const GROUND = new Set([
  'grass',
  'grass_dry',
  'paving',
  'path',
  'path_edge',
  'tile_path',
  'zigzag',
  'zigzag_red',
  'path_blocks',
  'paver',
  'carpark',
  'concrete',
  'concrete_pale',
  'clay',
  'bare',
  'soil',
  'terrace',
  'edging',
  'asphalt',
  'turf_light',
  'turf_dark',
  'court',
  'court_green',
  'court_blue',
  'line',
  'line_red',
  'pool_floor',
]);

const materials = new Map<string, THREE.MeshStandardMaterial>();
/** One shared material per name, so parts cost no extra programs or textures. */
export function sharedMaterial(
  name: string,
  aniso: number,
): THREE.MeshStandardMaterial {
  let m = materials.get(name);
  if (!m) materials.set(name, (m = worldMaterial(name, aniso)));
  return m;
}

export interface Part {
  name: string;
  group: THREE.Group;
  manifest: Manifest;
  /** Buildings swap between full detail and a very light model by distance. */
  lod?: {
    near: THREE.Object3D;
    far: THREE.Object3D;
    x: number;
    z: number;
    r: number;
  };
}

/** Metres from the wall at which a building switches; the gap stops flicker. */
const FAR_AT = 115,
  NEAR_AT = 105;

async function loadModel(name: string, aniso: number): Promise<THREE.Group> {
  const { scene } = await gltfLoader.parseAsync(
    await loadFile(`world/${name}.glb`),
    '',
  );
  scene.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const key = (o.material as THREE.Material).name;
    o.material = sharedMaterial(key, aniso);
    o.castShadow = !NO_SHADOW.has(key);
    o.receiveShadow = true;
    if (GROUND.has(key)) o.renderOrder = 1;
    o.matrixAutoUpdate = false;
    o.updateMatrix();
  });
  return scene;
}

export async function loadPart(
  name: string,
  aniso: number,
): Promise<Part | undefined> {
  try {
    const manifest = await download(
      fileUrl(`world/${name}.json`),
      async (res) => {
        if (!res.headers.get('content-type')?.includes('json'))
          throw new Error('not built yet');
        return (await res.json()) as Manifest;
      },
    );
    const [near, far] = await Promise.all([
      loadModel(name, aniso),
      manifest.far ? loadModel(`${name}-far`, aniso) : undefined,
    ]);
    const group = new THREE.Group();
    group.name = `part:${name}`;
    group.add(near);
    if (!far) return { name, group, manifest };
    far.visible = false;
    group.add(far);
    const ball = new THREE.Box3()
      .setFromObject(near)
      .getBoundingSphere(new THREE.Sphere());
    return {
      name,
      group,
      manifest,
      lod: { near, far, x: ball.center.x, z: ball.center.z, r: ball.radius },
    };
  } catch (e) {
    console.warn(`World part "${name}" is not available`, e);
    return undefined;
  }
}

export interface Gate {
  id: string;
  group: THREE.Group;
  open: readonly [number, number];
  /** The state both leaves have reached; nothing to do until it changes. */
  rest?: boolean;
}

/** Swings a gate a little further towards open or closed; call every frame. */
export function swingGate(gate: Gate, open: boolean, seconds: number): void {
  if (gate.rest === open) return;
  let still = true;
  ['leaf_l', 'leaf_r'].forEach((name, i) => {
    const leaf = gate.group.getObjectByName(name);
    const to = open ? gate.open[i]! : 0;
    if (!leaf || leaf.rotation.y === to) return;
    const left = to - leaf.rotation.y,
      move = seconds * 0.6;
    leaf.rotation.y =
      Math.abs(left) <= move ? to : leaf.rotation.y + Math.sign(left) * move;
    leaf.updateMatrix();
    still &&= leaf.rotation.y === to;
  });
  if (still) gate.rest = open;
  else delete gate.rest;
}

export interface WorldQuality {
  plants: number;
  grass: number;
  mirror: number;
}
export interface World {
  group: THREE.Group;
  parts: Map<string, Part>;
  plants: PlantField;
  pools: Pools;
  grass: THREE.Mesh;
  /** Night lamp positions, one per post. */
  lamps: LampPoint[];
  gates: Gate[];
  update: (camera: THREE.Camera) => void;
  /** Change the amount of detail while the game runs. */
  apply: (q: WorldQuality) => void;
  dispose: () => void;
}

/** Most grass blades any quality step asks for; lower steps draw fewer of them. */
const MAX_GRASS = 130_000;

/** Loads the parts and grows plants, grass and water from their manifests. */
export async function loadWorld(
  q: WorldQuality & { aniso: number },
  names: readonly string[] = PARTS,
  onPart?: (loaded: number, total: number, part?: Part) => void,
): Promise<World> {
  let count = 0;
  const loaded = (
    await Promise.all(
      names.map((n) =>
        loadPart(n, q.aniso).then((part) => {
          onPart?.(++count, names.length, part);
          return part;
        }),
      ),
    )
  ).filter((p) => p !== undefined);
  const group = new THREE.Group();
  group.name = 'realistic-world';
  const all = <K extends 'plants' | 'pools' | 'lawns' | 'lamps' | 'vehicles'>(
    k: K,
  ) =>
    loaded.flatMap(
      (p) => (p.manifest[k] ?? []) as NonNullable<Manifest[K]>[number][],
    );
  // One file that fails to load must not keep the loading screen up.
  const missing = (what: string) => (error: unknown) =>
    console.warn(`Campus without ${what}:`, error);
  const gates = (
    await Promise.all(
      loaded
        .flatMap((p) => p.manifest.gates ?? [])
        .map((g) =>
          loadModel(`gate-${g.id}`, q.aniso).then(
            (model): Gate => ({ ...g, group: model }),
            missing(`gate ${g.id}`),
          ),
        ),
    )
  ).filter((g) => g !== undefined);
  for (const gate of gates) group.add(gate.group);
  await growModels(all('plants'));
  const plants: PlantField & { setDetail?: (n: number) => void } = makePlants(
    all('plants'),
    sharedMaterial('bark', q.aniso),
    q.plants,
  );
  await breathe();
  const grass = makeGrass(all('lawns'), MAX_GRASS);
  grass.layers.set(1); // left out of the water mirror
  await breathe();
  const pools = makePools(all('pools'), q.mirror);
  await breathe();
  const vehicles = makeVehicles(all('vehicles'), q.aniso);
  await breathe();
  const cat = makeCat(
    loaded.map((p) => p.manifest),
    async () =>
      (await gltfLoader.parseAsync(await loadFile('world/cat.glb'), '')).scene,
  );
  group.add(
    ...loaded.map((p) => p.group),
    plants.group,
    grass,
    pools.group,
    vehicles.group,
    makeBirds(),
    cat.group,
  );
  // Lamps of the cafe hang under its roofs: no glow there.
  const outside = loaded
    .filter((p) => p.name !== 'cafe')
    .flatMap((p) => p.manifest.lamps ?? []);
  group.add(makeLampGlow(outside, mergeLamps(outside)));
  const world: World = {
    group,
    parts: new Map(loaded.map((p) => [p.name, p])),
    plants,
    pools,
    grass,
    lamps: mergeLamps(all('lamps')),
    gates,
    update: (camera) => {
      plants.update(camera);
      vehicles.update(camera);
      cat.update(camera);
      for (const { lod } of loaded) {
        if (!lod) continue;
        const d =
          Math.hypot(camera.position.x - lod.x, camera.position.z - lod.z) -
          lod.r;
        if (d > FAR_AT === lod.near.visible && (d > FAR_AT || d < NEAR_AT)) {
          lod.near.visible = d < NEAR_AT;
          lod.far.visible = !lod.near.visible;
        }
      }
      pools.update(camera);
    },
    apply: (n) => {
      plants.setDetail?.(n.plants);
      pools.setMirror(n.mirror);
      grass.visible = n.grass > 0;
      (grass.geometry as THREE.InstancedBufferGeometry).instanceCount = n.grass;
    },
    // Shared materials and textures stay cached: the next game reuses them.
    dispose: () => {
      pools.setMirror(0);
      plants.dispose();
      group.traverse((o) => {
        if (o instanceof THREE.Mesh || o instanceof THREE.Points)
          (o.geometry as THREE.BufferGeometry).dispose();
        if (o instanceof THREE.InstancedMesh) o.dispose();
      });
      group.removeFromParent();
    },
  };
  world.apply(q);
  // Plants and vehicles stay invisible until their own files are in: keep the loading screen up for them.
  await Promise.all([
    plants.ready?.catch(missing('plants')),
    vehicles.ready?.catch(missing('vehicles')),
    cat.ready.catch(missing('the cat')),
  ]);
  return world;
}
