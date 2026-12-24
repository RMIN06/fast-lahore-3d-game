import { Box3, Frustum, Matrix4 } from 'three';
import type { Camera, Mesh, Object3D, Scene, WebGLRenderer } from 'three';
import type { Outlook } from './outlook';

/** Can the campus outside show in this picture? Written while it is drawn, read by Interiors. */
export const outsideShows = { now: true };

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
    box = new Box3();
  const hide = (o: Object3D) => {
    if (!o.visible) return;
    o.visible = false;
    hidden.push(o);
  };
  /** Of the campus only what lies in the directions of the openings; what three.js never leaves out stays. */
  const narrow = (o: Object3D, own: Outlook) => {
    if (!o.visible) return;
    const { children } = o,
      mesh = o as Mesh & { isInstancedMesh?: boolean; isSkinnedMesh?: boolean };
    if (
      !children.length &&
      mesh.isMesh &&
      !mesh.isInstancedMesh &&
      !mesh.isSkinnedMesh &&
      mesh.frustumCulled
    ) {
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
    const room = `interior:${own.layout.buildingId}`;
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
        for (let k = 0; k < top.children.length; k += 1)
          if (top.children[k]!.name !== room) hide(top.children[k]!);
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
  };
}
