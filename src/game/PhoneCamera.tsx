import { useEffect, useMemo, useRef } from 'react';
import { addAfterEffect, useFrame, useThree } from '@react-three/fiber';
import type { PerspectiveCamera } from 'three';
import { Vector3 } from 'three';
import { FOV, lens as speed, useCameraStore } from '../state/camera-store';
import { physicsRef, useMiniGameStore } from '../state/minigame-store';
import { usePlayerStore } from '../state/player-store';
import { takePicture } from './take-picture';

// The phone's camera: its lens, the selfie view, and taking the picture. The
// picture is the finished 3D frame, so nothing of the interface is in it.

/** The phone's own lens, a little longer than the eye. */
const LENS = 58,
  SELFIE_LENS = 62;
const ARM = 0.95;

export function PhoneCamera() {
  const { camera, gl } = useThree();
  const up = useCameraStore((s) => s.up);
  const playing = useMiniGameStore((s) => Boolean(s.active));
  const taken = useRef(useCameraStore.getState().wanted);
  const lensNow = useRef<number>(FOV.first);
  const scratch = useMemo(
    () => ({ head: new Vector3(), way: new Vector3() }),
    [],
  );

  useEffect(() => {
    if (playing) useCameraStore.getState().lower();
  }, [playing]);
  useEffect(() => () => useCameraStore.getState().lower(), []);

  // Up: the mouse looks around at once. Down: the eye's own lens again.
  useEffect(() => {
    if (!up) return;
    const eye = camera as PerspectiveCamera;
    lensNow.current = eye.fov;
    try {
      void Promise.resolve(gl.domElement.requestPointerLock?.()).catch(
        () => undefined, // a click on the view does it later
      );
    } catch {
      // The same.
    }
    return () => {
      const { mode } = usePlayerStore.getState();
      if (mode !== 'free') eye.fov = FOV[mode];
      eye.updateProjectionMatrix();
      speed.look = 1;
    };
  }, [up, camera, gl]);

  // The body turns towards the camera when it is turned round.
  const mode = usePlayerStore((s) => s.mode);
  useEffect(() => {
    if (!up || mode !== 'third') return;
    const player = physicsRef.current?.player;
    player?.setYaw(player.yaw());
  }, [up, mode]);

  useFrame((_, delta) => {
    const { zoom } = useCameraStore.getState();
    if (!up) return;
    const eye = camera as PerspectiveCamera;
    const selfie = usePlayerStore.getState().mode === 'third';
    const want =
      (Math.atan(
        Math.tan(((selfie ? SELFIE_LENS : LENS) * Math.PI) / 360) / zoom,
      ) *
        360) /
      Math.PI;
    lensNow.current += (want - lensNow.current) * Math.min(1, delta * 14);
    if (Math.abs(lensNow.current - eye.fov) > 0.01) {
      eye.fov = lensNow.current;
      eye.updateProjectionMatrix();
    }
    speed.look = Math.tan((lensNow.current * Math.PI) / 360) / 0.767;
    const physics = physicsRef.current;
    if (!selfie || !physics) return;
    // At arm's length in front of the face, looking back at it.
    const { player, R, world } = physics;
    const feet = player.feet(),
      yaw = player.yaw(),
      pitch = Math.max(-0.5, Math.min(0.9, player.pitch() + 0.12));
    const { head, way } = scratch;
    head.set(feet[0], feet[1] + 1.52, feet[2]);
    way
      .set(
        -Math.sin(yaw + 0.22) * Math.cos(pitch),
        Math.sin(pitch),
        -Math.cos(yaw + 0.22) * Math.cos(pitch),
      )
      .normalize();
    const wall = world.castRay(
      new R.Ray(head, way),
      ARM + 0.15,
      true,
      undefined,
      undefined,
      player.collider,
    );
    const arm = Math.max(0.35, (wall ? wall.timeOfImpact : ARM + 0.15) - 0.15);
    eye.position.copy(head).addScaledVector(way, arm);
    eye.rotation.set(0, 0, 0);
    eye.lookAt(head);
  });

  // After the frame is finished its picture is still there to be copied.
  useEffect(
    () =>
      addAfterEffect(() => {
        const { wanted, up: raised } = useCameraStore.getState();
        if (wanted === taken.current) return;
        taken.current = wanted;
        if (!raised) return;
        takePicture(
          gl.domElement,
          camera as PerspectiveCamera,
          usePlayerStore.getState().mode === 'third',
        );
      }),
    [gl, camera],
  );
  return null;
}
