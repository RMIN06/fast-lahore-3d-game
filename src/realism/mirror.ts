import * as THREE from 'three';
import type { Quality } from '../systems/quality';
import { air } from './atmosphere';

/**
 * The campus upside down, for the water on the ground (wet.ts reads it). One
 * small picture for all puddles and wet roads, drawn only while something is wet
 * and the eye can see ground, and not in every frame: the ripples hide that.
 */

/** Width of the picture, and it is new every n-th frame. 0: only the sky is mirrored. */
export function mirrorSize(q: Quality): { width: number; every: number } {
  if (q.scale < 0.8) return { width: 0, every: 1 };
  // Each new picture costs a small graphics chip about 10 ms, whatever is in it or how wide
  // it is. An old one still lies right on the ground: only what moves by itself lags a little.
  if (q.scale < 1) return { width: 352, every: 4 };
  if (!q.post) return { width: 512, every: 4 };
  return { width: q.mirror >= 1024 ? 1024 : 720, every: q.ao ? 1 : 2 };
}

/** What nobody misses upside down: rooms, marks, rain itself. */
const SKIP =
  /^(rain|task-markers|interiors|doorways|npc-stools|guide|world-game-marks)$/;
/** Farther than this only the sky is mirrored (m). */
const FAR = 170;

/** Where the ground in view is looked up: metres ahead, and how much each place counts. */
const AHEAD = [0, 2, 4, 6, 9, 13] as const,
  COUNTS = [1, 1, 1.5, 1.5, 1, 1] as const;
/** Heights that differ less are the same floor (m). */
const SAME = 0.06;
const found = new Float64Array(AHEAD.length);

/**
 * One mirror, but steps and terraces lie at several heights: it takes the floor
 * that fills most of the view, not the step one stands on. `before` keeps it
 * from jumping to and fro. (dx, dz): where one looks, flat, length 1.
 */
export function levelAhead(
  ground: (x: number, z: number) => number,
  x: number,
  z: number,
  dx: number,
  dz: number,
  below: number,
  before: number,
): number {
  AHEAD.forEach((d, i) => {
    found[i] = Math.max(0, ground(x + dx * d, z + dz * d));
  });
  const votes = (y: number) => {
    let sum = 0;
    for (let i = 0; i < found.length; i += 1)
      if (Math.abs(found[i]! - y) < SAME) sum += COUNTS[i]!;
    return sum;
  };
  let best = found[0]!,
    most = votes(best);
  for (const y of found) {
    const n = y < below ? votes(y) : 0;
    if (n > most) [best, most] = [y, n];
  }
  return before < below && votes(before) > most * 0.7 ? before : best;
}

export class GroundMirror {
  private target: THREE.WebGLRenderTarget | undefined;
  private readonly eye = new THREE.PerspectiveCamera();
  private readonly look = new THREE.Vector3();
  private readonly plane = new THREE.Plane();
  private readonly clip = new THREE.Vector4();
  private readonly q = new THREE.Vector4();
  private readonly up = new THREE.Vector3(0, 1, 0);
  private readonly at = new THREE.Vector3();
  private readonly hidden: THREE.Object3D[] = [];
  private frame = 0;
  /** The film pass draws into an image: other shaders, linear light. */
  private film = false;

  private picture(width: number, height: number, film: boolean) {
    const t = this.target;
    if (t && t.width === width && t.height === height && this.film === film)
      return t;
    t?.dispose();
    this.film = film;
    const made = new THREE.WebGLRenderTarget(width, height, {
      type: film ? THREE.HalfFloatType : THREE.UnsignedByteType,
      minFilter: THREE.LinearMipmapLinearFilter,
      magFilter: THREE.LinearFilter,
      generateMipmaps: true,
    });
    if (!film) {
      // three.js then uses the very shaders of the screen: nothing has to be
      // built when it begins to rain. Its colours are turned back in wet.ts.
      (made as { isXRRenderTarget?: boolean }).isXRRenderTarget = true;
      made.texture.colorSpace = THREE.SRGBColorSpace;
    }
    return (this.target = made);
  }

  off(): void {
    air.uMirrorInfo.value.x = 0;
    air.uMirror.value = null;
  }

  /** `level`: height of the water. */
  update(
    gl: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    o: {
      level: number;
      width: number;
      every: number;
      film: boolean;
      skip: (o: THREE.Object3D) => boolean;
    },
  ): void {
    if (!o.width) return this.off();
    this.frame += 1;
    const known = air.uMirrorInfo.value.x > 0;
    if (known && this.frame % o.every) return;
    camera.updateMatrixWorld();
    // Looking up, or from high above: no ground near enough to mirror anything.
    camera.getWorldDirection(this.look);
    const above = camera.matrixWorld.elements[13]! - o.level;
    if (above < 0.05 || above > 14 || this.look.y > 0.62) return this.off();

    const { eye } = this;
    this.at.setFromMatrixPosition(camera.matrixWorld);
    this.look.add(this.at);
    // Both turned over at the water.
    eye.position.set(this.at.x, 2 * o.level - this.at.y, this.at.z);
    eye.up.set(0, 1, 0).transformDirection(camera.matrixWorld);
    eye.up.y *= -1;
    eye.lookAt(this.look.x, 2 * o.level - this.look.y, this.look.z);
    eye.near = camera.near;
    eye.far = Math.min(camera.far, FAR);
    eye.fov = camera.fov;
    eye.aspect = camera.aspect;
    eye.updateMatrixWorld();
    eye.updateProjectionMatrix();
    air.uMirrorAt.value
      .set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1)
      .multiply(eye.projectionMatrix)
      .multiply(eye.matrixWorldInverse);
    // Nothing from below the water: the near side of the view is the water itself
    // (Lengyel, "Oblique view frustum", as in three.js' Reflector).
    this.at.set(0, o.level - 0.02, 0);
    this.plane
      .setFromNormalAndCoplanarPoint(this.up, this.at)
      .applyMatrix4(eye.matrixWorldInverse);
    const { normal, constant } = this.plane,
      e = eye.projectionMatrix.elements;
    this.clip.set(normal.x, normal.y, normal.z, constant);
    this.q.set(
      (Math.sign(normal.x) + e[8]!) / e[0]!,
      (Math.sign(normal.y) + e[9]!) / e[5]!,
      -1,
      (1 + e[10]!) / e[14]!,
    );
    this.clip.multiplyScalar(2 / this.clip.dot(this.q));
    e[2] = this.clip.x;
    e[6] = this.clip.y;
    e[10] = this.clip.z + 1;
    e[14] = this.clip.w;
    eye.projectionMatrixInverse.copy(eye.projectionMatrix).invert();

    const picture = this.picture(
      o.width,
      Math.round(o.width / Math.max(0.6, camera.aspect)),
      o.film,
    );
    for (const top of scene.children)
      if (top.visible && (SKIP.test(top.name) || o.skip(top))) {
        top.visible = false;
        this.hidden.push(top);
      }
    const { shadowMap } = gl,
      before = {
        target: gl.getRenderTarget(),
        shadows: shadowMap.needsUpdate,
        matrices: scene.matrixWorldAutoUpdate,
        auto: gl.autoClear,
      };
    // Water in the picture itself mirrors only the sky.
    air.uMirrorInfo.value.x = 0;
    air.uMirror.value = null;
    shadowMap.needsUpdate = false;
    scene.matrixWorldAutoUpdate = false;
    gl.autoClear = true;
    gl.setRenderTarget(picture);
    gl.render(scene, eye);
    gl.setRenderTarget(before.target);
    gl.autoClear = before.auto;
    scene.matrixWorldAutoUpdate = before.matrices;
    shadowMap.needsUpdate = before.shadows;
    for (const top of this.hidden) top.visible = true;
    this.hidden.length = 0;
    air.uMirror.value = picture.texture;
    air.uMirrorInfo.value.set(
      1,
      o.film ? 0 : gl.toneMappingExposure,
      o.level,
      0,
    );
  }

  dispose(): void {
    this.off();
    this.target?.dispose();
    this.target = undefined;
  }
}
