import * as THREE from 'three';
import { flat as pressed } from '../state/flat';
import { razed } from '../state/razed';
import { breathe } from '../systems/slices';
import { PLANT_KINDS, type PlantKind, type PlantSpot } from './manifest';
import { Mesher } from './plants-build';
import { SPECIES, type Species } from './plants-kinds';
import {
  bend,
  FAR,
  fullness,
  GONE,
  inWedge,
  lodOf,
  lowered,
  moveBy,
  MID,
  NEAR,
  orderFor,
  packShelves,
  reach,
  seeded,
  SIDES,
  sortForSides,
  wedge,
} from './plants-lod';
import {
  bakeMaterial,
  farMaterials,
  leafSheets,
  plantMaterial,
  shrinkMaterial,
} from './plants-material';

export { makeGrass, type GrassMesh } from './plants-grass';

/**
 * All plants of the campus. Every kind has a close model, larger ones a middle model,
 * and beyond that each plant is one card with a picture of the close model taken when
 * the world loads. All far plants, and all plant shadows, are one draw call each.
 */
export interface PlantField {
  group: THREE.Group;
  /** Picks models for the camera; cheap to call every frame. */
  update: (camera: THREE.Camera) => void;
  /** Changes density and distances while the game runs (0.35 to 1). */
  setDetail: (detail: number) => void;
  /** Resolves when the leaf textures are in and the plants show. */
  ready: Promise<void>;
  /**
   * Draws the pictures of the far plants beforehand; else the first frame does.
   * `build` gets the shaders for that ready.
   */
  picture?: (
    renderer: THREE.WebGLRenderer,
    build: (samples: THREE.Object3D) => Promise<void>,
  ) => Promise<void>;
  dispose: () => void;
}

interface Model {
  kind: PlantKind;
  variant: number;
  near: THREE.BufferGeometry;
  mid?: THREE.BufferGeometry;
  half: number;
  height: number;
  low: number;
}

/** Trees whose crowns keep rain off somebody who stands below. */
const ROOFS: readonly PlantKind[] = [
  'shade',
  'mango',
  'avenue',
  'weeping',
  'eucalyptus',
];
/** Start of the dice for size, turn and model of every plant. */
const DICE = 4242;
const models = new Map<string, Model>();
/** Models are the same for every game, so they are built once. */
function modelOf(kind: PlantKind, variant: number): Model {
  const key = `${kind}-${variant}`,
    known = models.get(key);
  if (known) return known;
  const s = SPECIES[kind],
    seed = PLANT_KINDS.indexOf(kind) * 31 + variant * 7 + 11;
  const make = (lod: number) => {
    const m = new Mesher(seed);
    s.build(m, lod, variant);
    return m.build();
  };
  const near = make(0),
    b = near.boundingBox!;
  const p = near.getAttribute('position');
  let half = 0;
  for (let i = 0; i < p.count; i++)
    half = Math.max(half, Math.hypot(p.getX(i), p.getZ(i)));
  const low = Math.max(0, b.min.y),
    model: Model = {
      kind,
      variant,
      near,
      mid: s.mid > s.near || s.box ? make(1) : undefined,
      half: half * 1.01,
      height: (b.max.y - low) * 1.01,
      low,
    };
  models.set(key, model);
  return model;
}

/** Which of its kind's models each plant gets, from the dice that also place it. */
const variantsOf = (list: PlantSpot[], rnd: () => number): number[] =>
  list.map((s) => Math.floor(rnd() * SPECIES[s.kind].variants));

/** Builds the models `makePlants` needs beforehand, with pauses for the page. */
export async function growModels(spots: PlantSpot[]): Promise<void> {
  leafSheets(); // on their way meanwhile
  const list = spots.filter((s) => SPECIES[s.kind]),
    variants = variantsOf(list, seeded(DICE));
  for (let i = 0; i < list.length; i++) {
    if (models.has(`${list[i]!.kind}-${variants[i]}`)) continue;
    modelOf(list[i]!.kind, variants[i]!);
    await breathe();
  }
}

const ATLAS = 2048;
interface Cell {
  x: number;
  y: number;
  w: number;
  h: number;
}
interface Atlas {
  target: THREE.WebGLRenderTarget;
  key: string;
}
const atlases = new WeakMap<THREE.WebGLRenderer, Atlas>();

/** Size in pixels of one view of a model. */
function viewSize(m: Model): { w: number; h: number } {
  const { pixels } = SPECIES[m.kind],
    w = m.half * 2,
    h = m.height,
    k = pixels / Math.max(w, h);
  return {
    w: Math.max(16, Math.ceil(w * k)),
    h: Math.max(16, Math.ceil(h * k)),
  };
}

/** Largest width and height of one model's row of views, drawn at double size. */
const STRIP_W = 4096,
  STRIP_H = 512;

/**
 * Takes the far pictures of `list`. Runs once, on the first frame. Each model is drawn from all
 * sides at double size into a small strip, then averaged down into its place in the atlas.
 */
function bake(
  renderer: THREE.WebGLRenderer,
  list: Model[],
  cells: Cell[],
  height: number,
): THREE.Texture {
  const key = list.map((m) => `${m.kind}${m.variant}`).join();
  const known = atlases.get(renderer);
  if (known?.key === key) return known.target.texture;
  known?.target.dispose();
  const plain = {
    minFilter: THREE.NearestFilter,
    magFilter: THREE.NearestFilter,
  } as const;
  const target = new THREE.WebGLRenderTarget(ATLAS, height, {
    minFilter: THREE.LinearMipmapLinearFilter,
    magFilter: THREE.LinearFilter,
    anisotropy: 2,
    depthBuffer: false,
  });
  const strip = new THREE.WebGLRenderTarget(STRIP_W, STRIP_H, plain);
  const scene = new THREE.Scene(),
    quad = new THREE.Scene(),
    camera = new THREE.Camera(),
    draw = bakeMaterial(),
    shrink = shrinkMaterial(strip.texture);
  const plate = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), shrink),
    body = new THREE.Mesh(
      new THREE.BufferGeometry() as THREE.InstancedBufferGeometry,
      draw,
    );
  plate.frustumCulled = body.frustumCulled = false;
  scene.add(body);
  quad.add(plate);
  const before = renderer.getRenderTarget(),
    auto = renderer.shadowMap.autoUpdate,
    clear = renderer.autoClear,
    color = renderer.getClearColor(new THREE.Color()),
    alpha = renderer.getClearAlpha();
  renderer.shadowMap.autoUpdate = false;
  renderer.setClearColor(0, 0);
  list.forEach((m, i) => {
    const { views } = SPECIES[m.kind],
      c = cells[i]!,
      g = new THREE.InstancedBufferGeometry(),
      cell = new Float32Array(views * 4),
      frame = new Float32Array(views * 4);
    g.index = m.near.index;
    for (const [n, a] of Object.entries(m.near.attributes))
      g.setAttribute(n, a);
    const w = ((c.w * 2) / STRIP_W) * 2,
      h = ((c.h * 2) / STRIP_H) * 2,
      one = w / views;
    for (let v = 0; v < views; v++) {
      cell.set([-1 + one * (v + 0.01), -1, one * 0.98, h], v * 4);
      frame.set([(v / views) * Math.PI * 2, m.half, m.height, m.low], v * 4);
    }
    g.setAttribute('cell', new THREE.InstancedBufferAttribute(cell, 4));
    g.setAttribute('frame', new THREE.InstancedBufferAttribute(frame, 4));
    g.instanceCount = views;
    body.geometry = g;
    renderer.autoClear = true;
    renderer.setRenderTarget(strip);
    renderer.render(scene, camera);
    target.viewport.set(c.x, c.y, c.w, c.h);
    target.texture.generateMipmaps = i === list.length - 1;
    (shrink.uniforms.uFrom!.value as THREE.Vector2).set(c.x, c.y);
    (shrink.uniforms.uMean!.value as THREE.Vector3)
      .fromArray(m.near.userData.mean as number[])
      .multiplyScalar(0.7);
    renderer.autoClear = false;
    renderer.setRenderTarget(target);
    renderer.render(quad, camera);
    // The live model keeps its buffers: only what was made here is freed.
    for (const n of Object.keys(m.near.attributes)) g.deleteAttribute(n);
    g.index = null;
    g.dispose();
  });
  renderer.setRenderTarget(before);
  renderer.shadowMap.autoUpdate = auto;
  renderer.autoClear = clear;
  renderer.setClearColor(color, alpha);
  strip.dispose();
  plate.geometry.dispose();
  draw.dispose();
  shrink.dispose();
  atlases.set(renderer, { target, key });
  return target.texture;
}

/** Cards of the far level or of the shadows, 16 numbers per plant. */
class Cards {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry>;
  private readonly data: THREE.InstancedInterleavedBuffer;
  count = 0;

  constructor(capacity: number, rows: number, material: THREE.Material) {
    const g = new THREE.InstancedBufferGeometry(),
      pos: number[] = [],
      index: number[] = [];
    for (let j = 0; j <= rows; j++) pos.push(-1, j / rows, 0, 1, j / rows, 0);
    for (let j = 0; j < rows; j++)
      index.push(j * 2, j * 2 + 1, j * 2 + 3, j * 2, j * 2 + 3, j * 2 + 2);
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute(
      'normal',
      new THREE.Float32BufferAttribute(
        pos.map((_, i) => (i % 3 === 1 ? 1 : 0)),
        3,
      ),
    );
    g.setIndex(index);
    this.data = new THREE.InstancedInterleavedBuffer(
      new Float32Array(Math.max(1, capacity) * 16),
      16,
    );
    this.data.setUsage(THREE.DynamicDrawUsage);
    ['iPos', 'iSize', 'iRect', 'iTint'].forEach((n, i) =>
      g.setAttribute(
        n,
        new THREE.InterleavedBufferAttribute(this.data, 4, i * 4),
      ),
    );
    this.mesh = new THREE.Mesh(g, material);
    this.mesh.frustumCulled = false;
  }
  add(from: Float32Array, i: number): void {
    const to = this.count++ * 16,
      at = i * 16,
      out = this.data.array as Float32Array;
    for (let k = 0; k < 16; k++) out[to + k] = from[at + k]!;
  }
  flush(): void {
    this.data.clearUpdateRanges();
    this.data.addUpdateRange(0, this.count * 16);
    this.data.needsUpdate = true;
    this.mesh.geometry.instanceCount = this.count;
  }
}

/** Counts models as they are filled, nearest plant first: they are drawn in that order. */
let turn = 0;

/** Instances of one model at one level. */
class Batch {
  readonly mesh: THREE.InstancedMesh;
  constructor(
    geometry: THREE.BufferGeometry,
    capacity: number,
    material: THREE.Material,
  ) {
    this.mesh = new THREE.InstancedMesh(geometry, material, capacity);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.instanceColor = new THREE.InstancedBufferAttribute(
      new Float32Array(capacity * 3),
      3,
    ).setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = true;
    this.mesh.count = 0;
  }
  /** `from`: its number in `matrix`, where that is another list. */
  add(matrix: Float32Array, color: Float32Array, i: number, from = i): void {
    if (!this.mesh.count) this.mesh.renderOrder = 0.1 + turn++ * 1e-3; // after the buildings: leaves behind a wall are never shaded
    const n = this.mesh.count++,
      m = this.mesh.instanceMatrix.array,
      c = this.mesh.instanceColor!.array;
    for (let k = 0; k < 16; k++) m[n * 16 + k] = matrix[from * 16 + k]!;
    for (let k = 0; k < 3; k++) c[n * 3 + k] = color[i * 3 + k]!;
  }
  flush(): void {
    this.mesh.visible = this.mesh.count > 0;
    if (!this.mesh.visible) return;
    for (const [a, size] of [
      [this.mesh.instanceMatrix, 16],
      [this.mesh.instanceColor!, 3],
    ] as const) {
      a.clearUpdateRanges();
      a.addUpdateRange(0, this.mesh.count * size);
      a.needsUpdate = true;
    }
  }
}

/** Close trees: the triangles lie in the buffer in several orders, and the one for the nearest tree's side is drawn. */
class CrownBatch extends Batch {
  private corners = 0;
  private stale = true;
  constructor(
    private readonly model: THREE.BufferGeometry,
    capacity: number,
    material: THREE.Material,
  ) {
    const g = new THREE.BufferGeometry(),
      from = model.index!;
    for (const [name, a] of Object.entries(model.attributes))
      g.setAttribute(name, a);
    const Numbers =
      from.array instanceof Uint32Array ? Uint32Array : Uint16Array;
    g.setIndex(
      new THREE.BufferAttribute(new Numbers(from.count * (SIDES + 1)), 1),
    );
    super(g, capacity, material);
  }
  /** Draws only the first `count` corners of the model. */
  setCount(count: number): void {
    this.corners = count;
    this.stale = true;
  }
  /** Sorting waits until such a tree is near: a change of detail stays a matter of a moment. */
  face(order: number): void {
    const g = this.mesh.geometry;
    if (this.stale) {
      this.stale = false;
      sortForSides(
        this.model.index!.array,
        this.model.getAttribute('position').array,
        this.corners,
        g.index!.array as Uint16Array | Uint32Array,
      );
      g.index!.needsUpdate = true;
    }
    g.setDrawRange(order * this.corners, this.corners);
  }
}

/** Trees with a middle model take it a little sooner: side by side at this distance the two look the same. */
const CLOSE_TREES = 0.85;

/** Shadows are drawn for plants this close to the camera (the sun's shadow box ends there). */
const SHADOW_REACH = 115;

/**
 * Grows the plants of the manifests. `bark` is kept for callers of the older version:
 * trunks now share the leaf material, which saves a draw call per kind.
 */
export function makePlants(
  spots: PlantSpot[],
  _bark: THREE.Material,
  detail: number,
): PlantField {
  const group = new THREE.Group(),
    list = spots.filter((s) => SPECIES[s.kind]),
    n = list.length,
    rnd = seeded(DICE);
  group.name = 'plants';
  group.visible = false;
  const material = plantMaterial(),
    { far, shadow, atlas } = farMaterials();

  // Which models are needed, and where their far pictures go.
  const used: Model[] = [],
    indexOf = new Map<string, number>(),
    which = new Uint16Array(n);
  const variants = variantsOf(list, rnd);
  list.forEach((s, i) => {
    const v = variants[i]!,
      key = `${s.kind}-${v}`;
    if (!indexOf.has(key)) {
      indexOf.set(key, used.length);
      used.push(modelOf(s.kind, v));
    }
    which[i] = indexOf.get(key)!;
  });
  const pictured = used.filter((m) => SPECIES[m.kind].views > 0),
    packed = packShelves(
      pictured.map((m) => {
        const { w, h } = viewSize(m);
        return { w: w * SPECIES[m.kind].views, h };
      }),
      ATLAS,
    ),
    height = Math.max(
      256,
      2 ** Math.ceil(Math.log2(Math.max(1, packed.height))),
    );

  // Everything about a plant that never changes.
  const matrix = new Float32Array(n * 16),
    color = new Float32Array(n * 3),
    cards = new Float32Array(n * 16),
    place = new Float32Array(n * 4),
    level = new Uint8Array(n).fill(GONE);
  const o = new THREE.Object3D(),
    perModel = used.map(() => 0);
  let boxes = 0;
  list.forEach((s, i) => {
    const m = used[which[i]!]!,
      k: Species = SPECIES[s.kind],
      size = s.s ?? k.size[0] + (k.size[1] - k.size[0]) * rnd();
    perModel[which[i]!]!++;
    o.position.set(s.x, s.y ?? 0, s.z);
    // Hedge modules may be turned end for end: both faces join seamlessly.
    o.rotation.y =
      (s.r ?? (k.module ? 0 : rnd() * Math.PI * 2)) +
      (k.module && rnd() < 0.5 ? Math.PI : 0);
    o.scale.set(size, size * (k.module ? 1 : 0.94 + 0.12 * rnd()), size);
    o.updateMatrix();
    o.matrix.toArray(matrix, i * 16);
    const light = 0.86 + 0.26 * rnd(),
      warm = k.module ? 0 : rnd() * 0.14 - 0.05,
      [r, g, b] = s.c ?? [1, 1, 1],
      t = [light * (1 + warm) * r, light * g, light * (1 - warm) * b] as const;
    if (k.module) t.forEach((v, j) => (color[i * 3 + j] = 0.5 + 0.5 * v));
    else color.set(t, i * 3);
    place.set([s.x, s.z, m.half * size, 0], i * 4);
    if (k.box) {
      boxes++;
      return;
    }
    const c = packed.places[pictured.indexOf(m)]!;
    cards.set(
      [
        s.x,
        (s.y ?? 0) + m.low * size,
        s.z,
        o.rotation.y,
        m.half * size,
        m.height * o.scale.y,
        k.crown[1],
        k.crown[0],
        c.x / ATLAS,
        c.y / height,
        c.w / k.views / ATLAS,
        c.h / height,
        color[i * 3]!,
        color[i * 3 + 1]!,
        color[i * 3 + 2]!,
        k.views,
      ],
      i * 16,
    );
  });

  // For games in the rain: x, z and half the width of every such crown.
  group.userData.crowns = list.flatMap((s, i) =>
    ROOFS.includes(s.kind) ? [[s.x, s.z, place[i * 4 + 2]!]] : [],
  );

  const near = used.map(
      (m, i) =>
        new (SPECIES[m.kind].box ? Batch : CrownBatch)(
          m.near,
          perModel[i]!,
          material,
        ),
    ),
    mid = used.map((m, i) => m.mid && new Batch(m.mid, perModel[i]!, material));
  const farCards = new Cards(n - boxes, 1, far),
    shade = new Cards(
      n - boxes,
      2,
      new THREE.MeshBasicMaterial({
        colorWrite: false,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
  farCards.mesh.receiveShadow = true;
  shade.mesh.castShadow = true;
  // They ask for themselves what is near. Counted as "may be left out", they belong to what stands still (cull/still-shadows.ts).
  const everywhere = new THREE.Sphere(new THREE.Vector3(), 1e5);
  shade.mesh.frustumCulled = true;
  shade.mesh.geometry.boundingSphere = everywhere;
  shade.mesh.customDepthMaterial = shadow;
  // Hedge shadows come from plain boxes.
  const block = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0),
    shade.mesh.material,
    Math.max(1, boxes),
  );
  block.castShadow = true;
  block.boundingSphere = everywhere;
  const blockAt = new Float32Array(n * 16);
  list.forEach((s, i) => {
    const b = SPECIES[s.kind].box;
    if (!b) return;
    const m = new THREE.Matrix4()
      .fromArray(matrix, i * 16)
      .scale(new THREE.Vector3(...b));
    m.toArray(blockAt, i * 16);
  });
  const batches = [...near, ...mid.filter((b) => b !== undefined)];
  group.add(...batches.map((b) => b.mesh), farCards.mesh, shade.mesh, block);
  group.traverse((q) => {
    q.matrixAutoUpdate = false;
  });

  // Passes with a foreign material (ambient occlusion) would see solid cards: leave plants out there.
  for (const { mesh } of batches) {
    let keep = 0;
    mesh.onBeforeRender = (_r, _s, _c, _g, used) => {
      keep = mesh.count;
      if (used !== material) mesh.count = 0;
    };
    mesh.onAfterRender = () => {
      mesh.count = keep;
    };
  }
  farCards.mesh.onBeforeRender = (renderer, _s, _c, _g, used) => {
    atlas.value ??= bake(renderer, pictured, packed.places, height);
    farCards.mesh.geometry.instanceCount = used === far ? farCards.count : 0;
  };
  // Shadow helpers exist only for the sun: no cost in the picture itself.
  shade.mesh.onBeforeShadow = () => {
    shade.mesh.geometry.instanceCount = atlas.value ? shade.count : 0;
  };
  shade.mesh.onBeforeRender = () => {
    shade.mesh.geometry.instanceCount = 0;
  };
  let blocks = 0;
  block.onBeforeShadow = () => {
    block.count = blocks;
  };
  block.onBeforeRender = () => {
    block.count = 0;
  };

  // Nearest first: leaves behind other leaves then fail the depth test instead of being shaded.
  const order = new Uint32Array(n).map((_, i) => i),
    away = new Float32Array(n),
    byDistance = (a: number, b: number) => away[a]! - away[b]!;
  farCards.mesh.renderOrder = 0.5; // after the close plants, before the ground
  // One that lies flat under a vehicle: its matrix, that of its shadow and its card.
  pressed.grow(list);
  const bent = new Float32Array(16),
    bentBlock = new Float32Array(16),
    bentCard = new Float32Array(16);
  let far0 = reach(detail),
    dirty = true;
  const sortedAt = new THREE.Vector3(Infinity, 0, 0),
    eye = new THREE.Vector3(Infinity, 0, 0),
    view = new THREE.Vector3(1, 0, 0),
    at = new THREE.Vector3(),
    dir = new THREE.Vector3();
  const setDetail = (d: number) => {
    far0 = reach(d);
    dirty = true;
    used.forEach((m, i) => {
      const solid = m.near.userData.solid as number,
        all = m.near.index!.count;
      const batch = near[i]!;
      // Whole triangles only.
      if (batch instanceof CrownBatch)
        batch.setCount(
          solid + Math.floor(((all - solid) * fullness(d)) / 6) * 6,
        );
    });
  };

  /** Blocks that a game has taken away, as last drawn. */
  let blocksGone = 0;
  /** Plants that lie flat, as last drawn. */
  let pressedSeen = pressed.count;
  const update = (camera: THREE.Camera) => {
    if (!group.visible) return;
    camera.updateWorldMatrix(true, false);
    at.setFromMatrixPosition(camera.matrixWorld);
    camera.getWorldDirection(dir);
    if (razed.count !== blocksGone) {
      blocksGone = razed.count;
      dirty = true;
    }
    if (pressed.count !== pressedSeen) {
      pressedSeen = pressed.count;
      dirty = true;
    }
    if (!dirty && at.distanceToSquared(eye) < 4 && dir.dot(view) > 0.99) return;
    // The order hardly changes within a step, and not at all while only looking around.
    if (at.distanceToSquared(sortedAt) > 1) {
      sortedAt.copy(at);
      for (let i = 0; i < n; i++)
        away[i] = (place[i * 4]! - at.x) ** 2 + (place[i * 4 + 1]! - at.z) ** 2;
      order.sort(byDistance);
    }
    dirty = false;
    eye.copy(at);
    view.copy(dir);
    const lens = camera as THREE.PerspectiveCamera,
      half = lens.isPerspectiveCamera
        ? wedge(lens.fov / lens.zoom, lens.aspect, dir.y)
        : Math.PI;
    const flat = Math.hypot(dir.x, dir.z) || 1,
      fx = dir.x / flat,
      fz = dir.z / flat;
    for (const b of batches) b.mesh.count = 0;
    farCards.count = shade.count = blocks = turn = 0;
    for (let q = 0; q < n; q++) {
      const i = order[q]!,
        thrown = pressed.carried(i);
      if (thrown) moveBy(thrown, matrix, i, bent);
      const dx = (thrown ? bent[12]! : place[i * 4]!) - at.x,
        dz = (thrown ? bent[14]! : place[i * 4 + 1]!) - at.z,
        r = place[i * 4 + 2]!,
        d = Math.hypot(dx, dz, Math.max(0, at.y - r * 2)),
        m = which[i]!,
        s = SPECIES[used[m]!.kind];
      const l = (level[i] = lodOf(
        Math.max(0, d - r * 0.5),
        level[i]!,
        s.near * far0 * (s.mid ? CLOSE_TREES : 1),
        s.mid * far0,
        s.gone * far0,
      ));
      if (l === GONE) continue;
      if (
        blocksGone &&
        razed.plant(place[i * 4]!, matrix[i * 16 + 13]!, place[i * 4 + 1]!)
      )
        continue;
      const low = pressed.at(i);
      let stands: Float32Array = matrix,
        card = cards,
        from = i;
      if (thrown) {
        // In its pot, wherever that lies.
        stands = bent;
        from = 0;
        if (!s.box) {
          card = bentCard;
          for (let k = 0; k < 16; k++) card[k] = cards[i * 16 + k]!;
          card[0] = bent[12]!;
          card[1] = Math.max(0, bent[13]! - 0.3);
          card[2] = bent[14]!;
          card[5]! *= 0.5;
        }
      } else if (low) {
        stands = bend(matrix, i, low.down, low.yaw, bent);
        from = 0;
        if (!s.box) {
          card = bentCard;
          for (let k = 0; k < 16; k++) card[k] = cards[i * 16 + k]!;
          card[5]! *= lowered(low.down);
        }
      }
      if (d < SHADOW_REACH) {
        if (s.box) {
          const to = blocks++ * 16,
            out = block.instanceMatrix.array,
            shape = thrown
              ? moveBy(thrown, blockAt, i, bentBlock)
              : low
                ? bend(blockAt, i, low.down, low.yaw, bentBlock)
                : blockAt;
          for (let k = 0; k < 16; k++) out[to + k] = shape[from * 16 + k]!;
        } else shade.add(card, from);
      }
      if (!inWedge(dx, dz, r, fx, fz, half)) continue;
      if (l === NEAR) {
        const batch = near[m]!,
          a = i * 16;
        if (!batch.mesh.count && batch instanceof CrownBatch)
          batch.face(
            orderFor(
              -(dx * matrix[a]! + dz * matrix[a + 2]!),
              -(dx * matrix[a + 8]! + dz * matrix[a + 10]!),
              r * matrix[a + 5]!,
            ),
          );
        batch.add(stands, color, i, from);
      } else if (l === MID || s.box) mid[m]!.add(stands, color, i, from);
      else if (l === FAR) farCards.add(card, from);
    }
    for (const b of batches) b.flush();
    farCards.flush();
    shade.flush();
    block.instanceMatrix.clearUpdateRanges();
    block.instanceMatrix.addUpdateRange(0, blocks * 16);
    block.instanceMatrix.needsUpdate = true;
  };

  setDetail(detail);
  const ready = leafSheets().ready.then(() => {
    group.visible = n > 0;
  });
  return {
    group,
    update,
    setDetail,
    ready,
    picture: async (renderer, build) => {
      await ready;
      const draw = bakeMaterial(),
        shrink = shrinkMaterial(new THREE.Texture()),
        shape = new THREE.BufferGeometry();
      await build(
        new THREE.Group().add(
          new THREE.Mesh(shape, draw),
          new THREE.Mesh(shape, shrink),
        ),
      );
      atlas.value ??= bake(renderer, pictured, packed.places, height);
      draw.dispose(); // `bake` has its own, with the same shaders
      shrink.dispose();
    },
    dispose: () => {
      for (const b of batches) b.mesh.dispose();
      for (const b of near) b.mesh.geometry.dispose();
      block.dispose();
      farCards.mesh.geometry.dispose();
      shade.mesh.geometry.dispose();
      far.dispose();
      shadow.dispose();
    },
  };
}
