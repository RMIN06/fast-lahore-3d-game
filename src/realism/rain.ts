import * as THREE from 'three';
import { pools } from '../fx/water';
import type { RainHere } from '../fx/water';
import { roof, roofHeight } from '../systems/roof-map';
import type { RoofMap } from '../systems/roof-map';
import { air } from './atmosphere';
import { crowns, curtains, drips, drops } from './rain-drops';
import { look } from './rain-look';
import { Splashes } from './splashes';
import { AREA, DEPTH, TOP } from './wet';

/**
 * Rain round the player: drops of all sizes, curtains of it farther away, small
 * crowns where they land and water dripping from every edge. A picture of the
 * campus from above says how high everything is, so it stays dry under roofs,
 * trees and canopies, also when one looks out of a window.
 */
const DROPS = 5200,
  NEAR = 70,
  CROWNS = 1500,
  DRIPS = 420;
/** Pixels of the picture from above, and how far one walks before a new one. */
const PIXELS = 768,
  RENEW = 14;
/** Share of the wind that the drops take on. */
const LEAN = 0.5;
/** Drips are looked for this far around the eye (m). */
const EDGES = 20;

/** Where water runs off: the nearest edges, for the drops and for the ear. */
export interface Edge {
  x: number;
  /** Height of the edge and of the ground below it. */
  y: number;
  z: number;
  ground: number;
}

/**
 * Edges of roofs and crowns in the picture from above: a place that is much
 * lower than its neighbour. `trees`: x, z, half width; water leaves a tree from
 * its low branches, not from its top.
 */
export function edgesOf(
  map: RoofMap,
  eye: { x: number; z: number },
  trees: readonly (readonly number[])[],
  most: number,
  random: () => number = Math.random,
): Edge[] {
  const out: Edge[] = [],
    step = map.side / map.pixels,
    under = trees.filter(
      ([x, z, half]) => Math.hypot(x! - eye.x, z! - eye.z) < EDGES + half!,
    );
  let seen = 0;
  // Every second row: an edge is never only one pixel long.
  for (let z = eye.z - EDGES; z < eye.z + EDGES; z += step * 2) {
    let before = roofHeight(map, eye.x - EDGES, z);
    for (let x = eye.x - EDGES + step; x < eye.x + EDGES; x += step) {
      const here = roofHeight(map, x, z);
      if (here !== undefined && before !== undefined) {
        const fall = Math.abs(here - before),
          high = Math.max(here, before),
          ground = Math.min(here, before);
        if (fall > 1.6 && fall < 30) {
          const far = Math.hypot(x - eye.x, z - eye.z);
          // Near and low edges first: that is where one sees water drip.
          const chance = (far < 8 ? 1 : 8 / far) * (fall < 5 ? 1 : 0.35);
          if (random() < chance) {
            const tree = under.some(
              ([tx, tz, half]) => Math.hypot(tx! - x, tz! - z) < half! + 0.4,
            );
            const edge = {
              x: here < before ? x + step * 0.4 : x - step * 1.4,
              y: tree
                ? Math.min(high, ground + 2.1 + random() * 1.8)
                : high - 0.05,
              z,
              ground,
            };
            // A fair choice of `most` from all of them.
            seen += 1;
            if (out.length < most) out.push(edge);
            else {
              const i = Math.floor(random() * seen);
              if (i < most) out[i] = edge;
            }
          }
        }
      }
      before = here;
    }
  }
  return out;
}

export class Rain {
  readonly group = new THREE.Group();
  readonly splashes = new Splashes();
  /** Newest edges that drip; the ear looks for the nearest one. */
  edges: Edge[] = [];
  private readonly near = drops(true, NEAR);
  private readonly drops = drops(false, DROPS);
  private readonly far = [curtains(1), curtains(3)] as const;
  private readonly crowns = crowns(CROWNS);
  private readonly drips = drips(DRIPS);
  private readonly above = new THREE.OrthographicCamera(
    -AREA / 2,
    AREA / 2,
    AREA / 2,
    -AREA / 2,
    0,
    DEPTH,
  );
  private readonly height = new THREE.MeshDepthMaterial({
    depthPacking: THREE.RGBADepthPacking,
    side: THREE.DoubleSide,
  });
  private map: THREE.WebGLRenderTarget | undefined;
  private age = 0;
  private reading = false;
  private read1: RoofMap | undefined;
  private trees: readonly (readonly number[])[] | undefined;
  private readonly before = new THREE.Vector3();
  private readonly background = new THREE.Color();
  private readonly hidden: THREE.Object3D[] = [];

  constructor() {
    this.group.name = 'rain';
    this.group.visible = false;
    this.group.add(this.crowns, this.drips, ...this.far, this.drops, this.near);
    // Looking straight down, with north at the top of the picture.
    this.above.up.set(0, 0, -1);
  }

  /**
   * One frame. `share` how much of the rain this computer can afford, `inside`
   * whether the eye is in a room, `skip` what is not a roof (people, birds, grass).
   */
  update(
    gl: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    delta: number,
    now: Readonly<RainHere>,
    share: number,
    inside: boolean,
    skip: (o: THREE.Object3D) => boolean,
  ): void {
    const eye = camera.position;
    look.uClock.value = (look.uClock.value + delta) % 4096;
    // Close to the ground the wind is weaker than above: rain leans, it does not lie.
    const lean = LEAN / (1 + Math.hypot(now.wind[0], now.wind[1]) * 0.045);
    look.uWind.value.set(now.wind[0], now.wind[1]).multiplyScalar(lean);
    look.uDrift.value.addScaledVector(look.uWind.value, delta);
    // The way since the last frame, smoothed; a jump to another place is no speed.
    const go = look.uEyeGo.value,
      k = Math.min(1, delta * 6);
    this.before.subVectors(eye, look.uEye.value).divideScalar(delta || 1);
    if (this.before.lengthSq() > 400) this.before.set(0, 0, 0);
    go.lerp(this.before, k);
    look.uEye.value.copy(eye);
    look.uPixel.value =
      (2 * Math.tan((camera.fov * Math.PI) / 360)) /
      Math.max(1, gl.domElement.height);
    air.uRain.value.set(now.rain, look.uClock.value, now.gust, inside ? 0 : 1);
    air.uPools.value.forEach((slot, i) => {
      const p = pools.list[i];
      if (p) slot.set(p.x, p.z, p.r, p.full);
      else slot.w = 0;
    });
    this.splashes.update();

    const falls = now.rain > 0.01,
      wet = falls || now.wet > 0.01;
    this.group.visible = wet;
    if (!wet) {
      air.uRoofAt.value.z = 0;
      return;
    }
    const many = Math.pow(now.rain, 0.8) * share;
    const count = (m: { geometry: THREE.BufferGeometry }, most: number) => {
      (m.geometry as THREE.InstancedBufferGeometry).instanceCount = Math.round(
        most * many,
      );
    };
    count(this.drops, DROPS);
    count(this.near, NEAR);
    count(this.crowns, CROWNS);
    const few = share < 0.7;
    this.far[0].visible = falls && few;
    this.far[1].visible = falls && !few;

    const at = air.uRoofAt.value;
    this.age += delta;
    // Rooms and far buildings come and go: a new picture now and then even when standing still.
    if (
      !this.map ||
      at.z === 0 ||
      this.age > 12 ||
      Math.hypot(eye.x - at.x, eye.z - at.y) > RENEW
    )
      this.look(gl, scene, eye, skip);
    // Read again as well when the picture moved on while the last one was read.
    const last = this.read1;
    if (
      !this.reading &&
      (!last ||
        last.at[0] !== at.x ||
        last.at[1] !== at.y ||
        (roof.want && !roof.map))
    )
      this.read(gl, scene);
  }

  /** Hands the picture to the rules that ask for it, without holding up a frame. */
  private read(gl: THREE.WebGLRenderer, scene: THREE.Scene): void {
    if (!this.map) return;
    const { x, y } = air.uRoofAt.value;
    const data = new Uint8Array(PIXELS * PIXELS * 4);
    this.reading = true;
    gl.readRenderTargetPixelsAsync(this.map, 0, 0, PIXELS, PIXELS, data)
      .then(() => {
        const map: RoofMap = {
          at: [x, y],
          side: AREA,
          pixels: PIXELS,
          top: TOP,
          depth: DEPTH,
          data,
        };
        this.read1 = roof.map = map;
        this.trees ??= scene.getObjectByName('plants')?.userData.crowns as
          number[][] | undefined;
        this.edges = edgesOf(map, look.uEye.value, this.trees ?? [], DRIPS);
        const { edges } = this.drips;
        this.edges.forEach((e, i) => edges.setXYZW(i, e.x, e.y, e.z, e.ground));
        edges.needsUpdate = true;
        (this.drips.geometry as THREE.InstancedBufferGeometry).instanceCount =
          this.edges.length;
      })
      .catch(() => undefined) // the next picture may be readable
      .finally(() => (this.reading = false));
  }

  private look(
    gl: THREE.WebGLRenderer,
    scene: THREE.Scene,
    eye: THREE.Vector3,
    skip: (o: THREE.Object3D) => boolean,
  ): void {
    this.age = 0;
    this.map ??= new THREE.WebGLRenderTarget(PIXELS, PIXELS, {
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
      generateMipmaps: false,
    });
    air.uRoof.value = null;
    air.uRoofAt.value.z = 0;
    this.above.position.set(eye.x, TOP, eye.z);
    this.above.lookAt(eye.x, 0, eye.z);
    this.above.updateMatrixWorld();
    const { hidden } = this;
    scene.traverseVisible((o) => {
      if (o === this.group || skip(o)) hidden.push(o);
    });
    hidden.forEach((o) => (o.visible = false));
    gl.getClearColor(this.background);
    const before = {
      target: gl.getRenderTarget(),
      alpha: gl.getClearAlpha(),
      auto: gl.autoClear,
      shadows: gl.shadowMap.needsUpdate,
      material: scene.overrideMaterial,
    };
    gl.shadowMap.needsUpdate = false;
    scene.overrideMaterial = this.height;
    gl.autoClear = true;
    gl.setClearColor(0xffffff, 1);
    gl.setRenderTarget(this.map);
    gl.render(scene, this.above);
    gl.setRenderTarget(before.target);
    gl.setClearColor(this.background, before.alpha);
    gl.autoClear = before.auto;
    gl.shadowMap.needsUpdate = before.shadows;
    scene.overrideMaterial = before.material;
    hidden.forEach((o) => (o.visible = true));
    hidden.length = 0;
    air.uRoof.value = this.map.texture;
    air.uRoofAt.value.set(eye.x, eye.z, 1, 0);
  }

  dispose(): void {
    air.uRoof.value = null;
    air.uRoofAt.value.z = 0;
    roof.map = undefined;
    this.map?.dispose();
    this.height.dispose();
    this.splashes.dispose();
    for (const m of [
      this.near,
      this.drops,
      ...this.far,
      this.crowns,
      this.drips,
    ]) {
      const { uStreaks } = m.material.uniforms;
      (uStreaks?.value as THREE.Texture | undefined)?.dispose();
      m.geometry.dispose();
      m.material.dispose();
    }
  }
}
