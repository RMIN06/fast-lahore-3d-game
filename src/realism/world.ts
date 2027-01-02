import * as THREE from 'three';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { makeBirds } from './birds';
import { makeCat } from './cat';
import type { Manifest } from './manifest';
import { PARTS } from './parts';
import { strewLeaves } from './litter';
import { loadedCampus } from '../world/campus';
import { BUSH } from '../world/ground-map';
import { footMap, setFootShade, withoutVehicles } from './foot-shade';
import { makeLampGlow } from './lamp-glow';
import { lifts } from './lift';
import { mergeLamps, type LampPoint } from './lamps';
import { worldMaterial } from './materials';
import { joinFar } from './far-blocks';
import { joinPlain } from './plain';
import { breathe, inSlices } from '../systems/slices';
import { razed } from '../state/razed';
import { loadFile } from '../world/downloads';
import { growModels, makeGrass, makePlants, type PlantField } from './plants';
import { leafSheets } from './plants-material';
import { makeVehicles, type VehicleField } from './vehicles';
import { piecing } from './cull/campus-cull';
import { joinParts } from './cull/join-parts';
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
    /** Missing while the light model stands in for a building that is still on its way. */
    near?: THREE.Object3D;
    far: THREE.Object3D;
    x: number;
    z: number;
    r: number;
  };
  /** The full model of a building that play did not wait for. */
  later?: Promise<THREE.Group>;
}

/** Metres from the wall at which a building switches; the gap stops flicker. */
const FAR_AT = 115,
  NEAR_AT = 105,
  /** Through the windows of another building the light model does from here on. */
  FROM_ROOM = 35;

async function loadModel(name: string, aniso: number): Promise<THREE.Group> {
  const { scene } = await gltfLoader.parseAsync(
    await loadFile(`world/${name}.glb`),
    '',
  );
  // The leaves of a gate turn on their own.
  for (const part of name.startsWith('gate-') ? [...scene.children] : [scene])
    joinPlain(part, () => sharedMaterial('plain', aniso), NO_SHADOW);
  scene.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const key = (o.material as THREE.Material).name;
    o.material = sharedMaterial(key, aniso);
    o.castShadow = !NO_SHADOW.has(key);
    o.receiveShadow = true;
    // The base sheets lie under the lawns and pitches: last of all.
    if (GROUND.has(key)) o.renderOrder = o.name.endsWith('-ground') ? 1.5 : 1;
    o.matrixAutoUpdate = false;
    o.updateMatrix();
  });
  return scene;
}

const loadManifest = async (name: string): Promise<Manifest> =>
  JSON.parse(
    new TextDecoder().decode(await loadFile(`world/${name}.json`)),
  ) as Manifest;

const unavailable = (name: string) => (error: unknown) => {
  console.warn(`World part "${name}" is not available`, error);
  return undefined;
};

/**
 * Loads the models of a part. With `wait` false its light model is enough for now; a
 * promise says so later, if the full one has not come by then.
 */
async function loadModels(
  name: string,
  manifest: Manifest,
  aniso: number,
  wait: boolean | Promise<undefined>,
): Promise<Part> {
  if (manifest.model === false)
    return { name, group: new THREE.Group(), manifest };
  const full = loadModel(name, aniso);
  const group = new THREE.Group();
  group.name = `part:${name}`;
  if (!manifest.far) {
    group.add(await full);
    return { name, group, manifest };
  }
  full.catch(() => undefined); // looked at below, or by `World.rest`
  const far = await loadModel(`${name}-far`, aniso);
  const near = wait
    ? await (wait === true ? full : Promise.race([full, wait]))
    : undefined;
  if (near) group.add(near);
  far.visible = !near;
  group.add(far);
  const ball = new THREE.Box3()
    .setFromObject(near ?? far)
    .getBoundingSphere(new THREE.Sphere());
  const { x, z } = ball.center;
  return {
    name,
    group,
    manifest,
    lod: { ...(near && { near }), far, x, z, r: ball.radius },
    ...(near ? {} : { later: full }),
  };
}

export const loadPart = (
  name: string,
  aniso: number,
): Promise<Part | undefined> =>
  loadManifest(name)
    .then((manifest) => loadModels(name, manifest, aniso, true))
    .catch(unavailable(name));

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
  /** What the parts without a light model have in common, one mesh per material. */
  joined: THREE.Group;
  vehicles: VehicleField;
  /** `indoors`: the camera is inside a building. */
  update: (camera: THREE.Camera, indoors?: boolean) => void;
  /** What moves by itself; all else in the group stands still. */
  moves: ReadonlySet<THREE.Object3D>;
  /** Has anything that stands still come, gone or been moved since the last time somebody asked? */
  stirred: () => boolean;
  /** Change the amount of detail while the game runs. */
  apply: (q: WorldQuality) => void;
  /**
   * Brings in what play did not wait for: buildings some way off and the cat.
   * `prepare` gets each ready for the graphics chip before it shows.
   */
  rest: (prepare: (root: THREE.Object3D) => Promise<void>) => Promise<void>;
  dispose: () => void;
}

/** Gives back the memory of the shapes below `root`. */
const free = (root: THREE.Object3D): void =>
  root.traverse((o) => {
    if (o instanceof THREE.Mesh || o instanceof THREE.Points)
      (o.geometry as THREE.BufferGeometry).dispose();
    if (o instanceof THREE.InstancedMesh) o.dispose();
  });

/** The part whose grass lies on `grass_dry` (art/south.py), not on the mown lawn. */
const ROUGH = 'south';
/** Most grass blades any quality step asks for; lower steps draw fewer of them. */
const MAX_GRASS = 140_000;

/**
 * Loads the parts and grows plants, grass and water from their manifests, side by side.
 * Parts that are not in `inFull` may come with their light model first (see `World.rest`),
 * and so may those for which `enough` resolves while their full model is on its way.
 */
export async function loadWorld(
  q: WorldQuality & { aniso: number },
  names: readonly string[] = PARTS,
  onPart?: (loaded: number, total: number, part?: Part) => void,
  inFull: ReadonlySet<string> = new Set(names),
  enough?: (name: string) => Promise<undefined>,
  /** Told of what needs no model, as soon as it is made: its shaders can be built meanwhile. */
  onMade?: (thing: THREE.Object3D) => void,
): Promise<World> {
  let count = 0;
  leafSheets(); // on their way meanwhile
  const found = await Promise.all(
    names.map((name) =>
      loadManifest(name).then(
        (manifest) => ({ name, manifest }),
        unavailable(name),
      ),
    ),
  );
  const described = found.filter((p) => p !== undefined);
  const models = Promise.all(
    names.map(async (name) => {
      const manifest = described.find((p) => p.name === name)?.manifest;
      const part =
        manifest &&
        (await loadModels(
          name,
          manifest,
          q.aniso,
          inFull.has(name) && (enough?.(name) ?? true),
        ).catch(unavailable(name)));
      onPart?.(++count, names.length, part);
      return part;
    }),
  );
  const group = new THREE.Group();
  group.name = 'realistic-world';
  const all = <
    K extends 'plants' | 'pools' | 'lawns' | 'lamps' | 'vehicles' | 'low',
  >(
    k: K,
  ) =>
    described.flatMap(
      (p) => (p.manifest[k] ?? []) as NonNullable<Manifest[K]>[number][],
    );
  // One file that fails to load must not keep the loading screen up.
  const missing = (what: string) => (error: unknown) =>
    console.warn(`Campus without ${what}:`, error);
  const leaves = Promise.all(
    described
      .flatMap((p) => p.manifest.gates ?? [])
      .map((g) =>
        loadModel(`gate-${g.id}`, q.aniso).then(
          (model): Gate => ({ ...g, group: model }),
          missing(`gate ${g.id}`),
        ),
      ),
  );
  strewLeaves(all('plants'), all('lawns'));
  await growModels(all('plants'));
  const plants: PlantField & { setDetail?: (n: number) => void } = makePlants(
    all('plants'),
    sharedMaterial('bark', q.aniso),
    q.plants,
  );
  await breathe();
  const grass = makeGrass(
    all('lawns'),
    MAX_GRASS,
    all('low'),
    described
      .filter((p) => p.name === ROUGH)
      .flatMap((p) => p.manifest.lawns ?? []),
  );
  grass.layers.set(1); // left out of the water mirror
  await breathe();
  const pools = makePools(all('pools'), q.mirror);
  await breathe();
  setFootShade(
    footMap(
      loadedCampus.campus.buildings.flatMap((b) =>
        b.footprint ? [b.footprint] : [],
      ),
      [
        // Vehicles drive away and have a shade of their own.
        ...withoutVehicles(
          described.flatMap((p) => p.manifest.solids),
          all('vehicles'),
        ),
        ...all('plants').map(({ kind, x, z, s = 1, r = 0 }) => {
          // Shrubs as wide as they are, trees by their trunk.
          const [a, b] = BUSH[kind] ?? [0.25, 0.25];
          return { x, z, w: 2 * a * s, d: 2 * b * s, r };
        }),
      ],
    ),
  );
  await breathe();
  const vehicles = makeVehicles(all('vehicles'), q.aniso);
  await breathe();
  const cat = makeCat(
    described.map((p) => p.manifest),
    async () =>
      (await gltfLoader.parseAsync(await loadFile('world/cat.glb'), '')).scene,
  );
  for (const thing of [plants.group, grass, pools.group, vehicles.group])
    onMade?.(thing);
  const loaded = (await models).filter((p) => p !== undefined);
  const gates = (await leaves).filter((g) => g !== undefined);
  // Blocks are cut into pieces later: first their shell is sorted (shell.ts).
  const open = loaded.filter((p) => !p.lod).map((p) => p.group),
    joined = (await inSlices(joinParts(open)))!,
    whole: THREE.Mesh[] = [];
  for (const part of [...open, joined]) {
    part.updateMatrixWorld(true);
    part.traverse((o) => {
      if (o instanceof THREE.Mesh && o.layers.mask) whole.push(o as THREE.Mesh);
    });
  }
  for (const mesh of whole) {
    await inSlices(piecing(mesh));
    await breathe();
  }
  const birds = makeBirds();
  group.add(
    ...loaded.map((p) => p.group),
    joined,
    ...gates.map((g) => g.group),
    plants.group,
    grass,
    pools.group,
    vehicles.group,
    birds,
    cat.group,
  );
  // Lamps of the cafe hang under its roofs: no glow there.
  const outside = described
    .filter((p) => p.name !== 'cafe')
    .flatMap((p) => p.manifest.lamps ?? []);
  group.add(makeLampGlow(outside, mergeLamps(outside)));
  // Light models are drawn together, except for a building whose full one is not here yet.
  const farBlocks = joinFar(
    new Map(loaded.flatMap((p) => (p.lod ? [[p.name, p.lod.far]] : []))),
  );
  group.add(farBlocks.group);
  let gone = false,
    stirs = true,
    vehicleChanges = 0,
    liftsSeen = lifts.count;
  const world: World = {
    group,
    parts: new Map(loaded.map((p) => [p.name, p])),
    plants,
    pools,
    grass,
    lamps: mergeLamps(all('lamps')),
    gates,
    joined,
    vehicles,
    moves: new Set([...gates.map((g) => g.group), birds, cat.group]),
    stirred: () => {
      const now =
        stirs ||
        vehicles.changes !== vehicleChanges ||
        lifts.count !== liftsSeen;
      stirs = false;
      liftsSeen = lifts.count;
      vehicleChanges = vehicles.changes;
      return now;
    },
    update: (camera, indoors = false) => {
      plants.update(camera);
      vehicles.update(camera);
      cat.update(camera);
      let swapped = false;
      for (const part of loaded) {
        const lod = part.lod,
          here = !razed.has(part.name.replace('block-', ''));
        if (part.group.visible !== here) {
          part.group.visible = here;
          swapped = true;
        }
        if (!lod?.near) continue;
        const d =
          Math.hypot(camera.position.x - lod.x, camera.position.z - lod.z) -
          lod.r +
          (indoors ? FROM_ROOM : 0);
        if (d > FAR_AT === lod.near.visible && (d > FAR_AT || d < NEAR_AT)) {
          lod.near.visible = d < NEAR_AT;
          swapped = true;
        }
        if (lod.far.visible) {
          lod.far.visible = false; // the full model has just come
          swapped = true;
        }
      }
      stirs ||= swapped;
      if (swapped)
        farBlocks.show(
          new Set(
            loaded
              .filter(
                ({ lod, group }) =>
                  group.visible && lod?.near && !lod.near.visible,
              )
              .map((p) => p.name),
          ),
        );
      pools.update(camera);
    },
    apply: (n) => {
      stirs = true;
      plants.setDetail?.(n.plants);
      pools.setMirror(n.mirror);
      grass.visible = n.grass > 0;
      (grass.geometry as THREE.InstancedBufferGeometry).instanceCount = n.grass;
    },
    rest: async (prepare) => {
      const add = async (part: Part) => {
        const near = await part.later!;
        await prepare(near);
        if (gone) return free(near);
        near.visible = false; // `update` swaps the two
        part.group.add(near);
        part.lod!.near = near;
        delete part.later;
      };
      await Promise.all([
        ...loaded.map((p) => p.later && add(p).catch(missing(p.name))),
        cat.ready.then(() => prepare(cat.group)).catch(missing('the cat')),
      ]);
    },
    // Shared materials and textures stay cached: the next game reuses them.
    dispose: () => {
      gone = true;
      pools.setMirror(0);
      plants.dispose();
      free(group);
      group.removeFromParent();
    },
  };
  world.apply(q);
  // Plants and vehicles stay invisible until their own files are in: keep the loading screen up for them.
  await Promise.all([
    plants.ready.catch(missing('plants')),
    vehicles.ready.catch(missing('vehicles')),
  ]);
  return world;
}
