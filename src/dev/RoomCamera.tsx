import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import type { PerspectiveCamera } from 'three';
import { useSceneStore } from '../state/scene-store';
import { useRoomShot } from './room-start';

/** Dev only: holds the camera of a room shot and reports calls and triangles. */
export default function RoomCamera() {
  const shot = useRoomShot((s) => s.shot);
  const state = useRef({ settled: 0, done: false });
  useFrame(({ camera, gl, scene }, delta) => {
    if (!shot) return;
    const s = state.current;
    const view = camera as PerspectiveCamera;
    view.position.set(...shot.eye);
    view.lookAt(...shot.look);
    if (view.fov !== shot.fov) {
      view.fov = shot.fov;
      view.updateProjectionMatrix();
    }
    view.updateMatrixWorld();
    if (shot.solo) {
      const world = scene.getObjectByName('realistic-world');
      if (world) world.visible = false;
    }
    if (useSceneStore.getState().worldReady) s.settled += Math.min(delta, 0.1);
    if (s.done || s.settled < 2.5) return;
    s.done = true;
    // For probing from scripts.
    Object.assign(window, { roomScene: scene, roomGl: gl, roomEye: camera });
    // One plain frame, counted on its own.
    const { autoReset } = gl.info;
    gl.info.autoReset = false;
    gl.info.reset();
    gl.render(scene, camera);
    const { calls, triangles } = gl.info.render;
    gl.info.autoReset = autoReset;
    // The shells alone.
    let shellCalls = 0,
      shell = 0;
    scene.traverseVisible((o) => {
      if (!o.parent || !/^(core|rooms|upper)$/.test(o.parent.name)) return;
      const mesh = o as unknown as {
        count?: number;
        geometry?: { index: { count: number } | null };
      };
      shellCalls += 1;
      shell += ((mesh.geometry?.index?.count ?? 0) / 3) * (mesh.count ?? 1);
    });
    const box =
      document.getElementById('stats') ?? document.createElement('div');
    box.id = 'stats';
    box.style.cssText = 'position:fixed;left:-9999px';
    box.textContent = `calls ${calls} triangles ${triangles} | room shells: meshes ${shellCalls} triangles ${Math.round(shell)}`;
    document.body.append(box);
    document.title = 'ready';
  });
  return null;
}
