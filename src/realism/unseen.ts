import { Box3, Frustum, Matrix4, Sphere } from 'three';
import type {
  Camera,
  DirectionalLight,
  InstancedMesh,
  Mesh,
  Object3D,
  Scene,
  WebGLRenderer,
} from 'three';
import type { Outlook } from './outlook';

const ROOMS = 'interior:';
/** Drawn on the outside only; the sky is known by its stars. */
const OUTSIDE = new Set(['doorways', 'glass-doors']);
/** Indoors with no view out the shadows of the campus stay as they are, until the viewer is so far from where they were made (m). */
const SHADOWS_REACH = 10;
/** A vehicle is longer than a person is wide (m). */
const NEAR_WALL = 2.5;

/** Can the campus outside show in this picture? Written while it is drawn, read by Interiors. */
export const outsideShows = { now: true };

/** Rooms of a block that can leave out what one room does not see of the others (BlockView). */
export interface Narrowing {
  narrow(own: Outlook, hide: (o: Object3D) => void): void;
  whole(): void;
}

/**
 * Leaves out of the picture what walls hide from somebody inside a block: the campus, other
 * blocks and people in other rooms. They still throw their shadows, which keeps the sun out
 * of the rooms, and count as visible for everybody else: hidden only while three.js collects
 * what to draw for the player's own camera, never for mirrors and photographs.
 *
 * @returns undo
 */
export function leaveOutUnseen(
  gl: WebGLRenderer,
  scene: Scene,
  camera: Camera,
  outlooks: readonly Outlook[],
  rooms: ReadonlyMap<string, Narrowing> = new Map(),
): () => void {
  const hidden: Object3D[] = [],
    view = new Frustum(),
    lens = new Matrix4(),
    box = new Box3(),
    place = new Matrix4(),
    ball = new Sphere();
  const hide = (o: Object3D) => {
    if (!o.visible) return;
    o.visible = false;
    hidden.push(o);
  };
  /** Parked cars share one mesh over all car parks: is one of them in a direction that shows? */
  const oneShows = (mesh: InstancedMesh, own: Outlook): boolean => {
    const { geometry, instanceMatrix, count } = mesh;
    if (!geometry.boundingSphere) geometry.computeBoundingSphere();
    for (let i = 0; i < count; i += 1) {
      place.fromArray(instanceMatrix.array, i * 16);
      ball
        .copy(geometry.boundingSphere!)
        .applyMatrix4(place)
        .applyMatrix4(mesh.matrixWorld);
      const { x, z } = ball.center,
        r = ball.radius;
      if (
        view.intersectsSphere(ball) &&
        own.outThere(x - r, z - r, x + r, z + r)
      )
        return true;
    }
    return false;
  };
  /** Vehicles that can be driven: they may stand in a basement or outside. */
  const parked = (root: Object3D, own: Outlook) => {
    const { children } = root;
    for (let i = 0; i < children.length; i += 1) {
      const one = children[i]!,
        mesh = one as InstancedMesh;
      let shows = false;
      if (mesh.isInstancedMesh) {
        const m = mesh.instanceMatrix.array;
        for (let k = 0; k < mesh.count * 16 && !shows; k += 16)
          // Those not in use are shrunk to nothing.
          shows =
            m[k + 5] !== 0 &&
            own.sees(m[k + 12]!, m[k + 13]! + 0.6, m[k + 14]!, NEAR_WALL);
      } else {
        const p = one.position;
        shows = own.sees(p.x, p.y + 0.6, p.z, NEAR_WALL);
      }
      if (!shows) hide(one);
    }
  };
  /** Of the campus only what lies in the directions of the openings; what three.js never leaves out stays. */
  const narrow = (o: Object3D, own: Outlook) => {
    if (!o.visible) return;
    const { children } = o,
      mesh = o as Mesh & { isInstancedMesh?: boolean; isSkinnedMesh?: boolean };
    if (
      !children.length &&
      mesh.isMesh &&
      !mesh.isSkinnedMesh &&
      mesh.frustumCulled
    ) {
      if (mesh.isInstancedMesh) {
        if (!oneShows(o as InstancedMesh, own)) hide(o);
        return;
      }
      const { geometry } = mesh;
      if (!geometry.boundingBox) geometry.computeBoundingBox();
      box.copy(geometry.boundingBox!).applyMatrix4(mesh.matrixWorld);
      if (!own.outThere(box.min.x, box.min.z, box.max.x, box.max.z)) hide(o);
    }
    for (let i = 0; i < children.length; i += 1) narrow(children[i]!, own);
  };
  const show = () => {
    for (let i = 0; i < hidden.length; i += 1) hidden[i]!.visible = true;
    hidden.length = 0;
  };
  let own: Outlook | undefined;
  const whole = (view: Narrowing) => view.whole(),
    narrowRooms = (view: Narrowing) => view.narrow(own!, hide);
  /** Where the sun aimed when the shadows were made, and whether they are older than they should be. */
  const aim = { x: Infinity, z: Infinity, old: false };
  const before = scene.onBeforeRender,
    after = scene.onAfterRender,
    { shadowMap } = gl,
    shadows = shadowMap.render;
  scene.onBeforeRender = (_gl, _scene, eye) => {
    if (eye !== camera) {
      rooms.forEach(whole);
      return;
    }
    outsideShows.now = true;
    const { x, z } = eye.position;
    view.setFromProjectionMatrix(
      lens.multiplyMatrices(eye.projectionMatrix, eye.matrixWorldInverse),
    );
    own = undefined;
    for (let i = 0; i < outlooks.length && !own; i += 1) {
      const o = outlooks[i]!;
      if (!o.near(x, z)) continue;
      o.look(eye.position, view);
      if (o.inside) own = o;
    }
    if (!own) return;
    outsideShows.now = own.outside;
    rooms.forEach(narrowRooms);
    const room = `${ROOMS}${own.layout.buildingId}`;
    for (let i = 0; i < scene.children.length; i += 1) {
      const top = scene.children[i]!;
      if (top.name === 'npcs')
        for (let k = 0; k < top.children.length; k += 1) {
          const one = top.children[k]!,
            p = one.position;
          if (one.name.startsWith('npc:') && !own.sees(p.x, p.y + 0.9, p.z))
            hide(one);
        }
      else if (top.name === 'driving') parked(top, own);
      else if (top.name === 'realistic-world') {
        if (own.outside) narrow(top, own);
        else hide(top);
      } else if (own.outside) continue;
      else if (top.name === 'interiors')
        for (let k = 0; k < top.children.length; k += 1) {
          const one = top.children[k]!;
          if (
            one.name !== room &&
            !own.showsBlock(one.name.slice(ROOMS.length))
          )
            hide(one);
        }
      else if (OUTSIDE.has(top.name) || top.children[0]?.name === 'stars')
        hide(top);
    }
  };
  scene.onAfterRender = () => {
    rooms.forEach(whole);
  };
  // Comes right after the collecting, in the same call of `render`.
  shadowMap.render = (lights, of, eye) => {
    show();
    const sun = lights[0] as DirectionalLight | undefined;
    // Other passes with a lamp of their own are none of our business.
    if (eye === camera && sun?.isDirectionalLight) {
      const { x, z } = sun.target.position;
      if (own && !own.outside) {
        if (Math.hypot(x - aim.x, z - aim.z) < SHADOWS_REACH) {
          aim.old ||= shadowMap.needsUpdate;
          shadowMap.needsUpdate = false;
        }
      } else if (aim.old) shadowMap.needsUpdate = true;
      if (shadowMap.needsUpdate) {
        aim.x = x;
        aim.z = z;
        aim.old = false;
      }
    }
    shadows.call(shadowMap, lights, of, eye);
  };
  return () => {
    show();
    scene.onBeforeRender = before;
    scene.onAfterRender = after;
    shadowMap.render = shadows;
    outsideShows.now = true;
  };
}
