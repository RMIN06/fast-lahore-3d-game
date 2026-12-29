import { Box3, Frustum, Matrix4, Sphere } from 'three';
import type {
  Camera,
  InstancedMesh,
  Mesh,
  Object3D,
  Scene,
  WebGLRenderer,
} from 'three';
import type { Outlook } from './outlook';

const ROOMS = 'interior:';

/** Can the campus outside show in this picture? Written while it is drawn, read by Interiors. */
export const outsideShows = {
  now: true,
  /** The openings of the block the player's camera is in: what the campus is seen through (cull/campus-cull.ts). */
  through: undefined as Outlook | undefined,
};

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
  const before = scene.onBeforeRender,
    { shadowMap } = gl,
    shadows = shadowMap.render;
  scene.onBeforeRender = (_gl, _scene, eye) => {
    if (eye !== camera) return;
    outsideShows.now = true;
    outsideShows.through = undefined;
    const { x, z } = eye.position;
    view.setFromProjectionMatrix(
      lens.multiplyMatrices(eye.projectionMatrix, eye.matrixWorldInverse),
    );
    let own: Outlook | undefined;
    for (let i = 0; i < outlooks.length && !own; i += 1) {
      const o = outlooks[i]!;
      if (!o.near(x, z)) continue;
      o.look(eye.position, view);
      if (o.inside) own = o;
    }
    if (!own) return;
    outsideShows.now = own.outside;
    outsideShows.through = own;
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
    }
  };
  // Comes right after the collecting, in the same call of `render`.
  shadowMap.render = (lights, of, eye) => {
    show();
    shadows.call(shadowMap, lights, of, eye);
  };
  return () => {
    show();
    scene.onBeforeRender = before;
    shadowMap.render = shadows;
    outsideShows.now = true;
    outsideShows.through = undefined;
  };
}
