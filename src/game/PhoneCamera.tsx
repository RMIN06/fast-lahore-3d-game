import { useEffect, useMemo, useRef } from 'react';
import { addAfterEffect, useFrame, useThree } from '@react-three/fiber';
import type { PerspectiveCamera } from 'three';
import { Euler, Vector3 } from 'three';
import { gameClock } from '../state/clock-store';
import { FOV, lens as speed, useCameraStore } from '../state/camera-store';
import { physicsRef, useMiniGameStore } from '../state/minigame-store';
import { usePlayerStore } from '../state/player-store';
import { locationLabel, useWorldStore } from '../state/world-store';
import { addPhoto } from '../systems/photos';
import type { Photo } from '../systems/photos';
import { placeName } from '../world/places';
import { snap } from '../ui/phone/sound';

// The phone's camera: its lens, the selfie view, and taking the picture. The
// picture is the finished 3D frame, so nothing of the interface is in it.

/** The phone's own lens, a little longer than the eye. */
const LENS = 58,
  SELFIE_LENS = 62;
/** Longest side of a kept picture and of its small copy. */
const LONG = 1600,
  SMALL = 260;
const ARM = 0.95;

/** The part of the 3D view inside the viewfinder, as shares of the canvas. */
function windowOf(canvas: HTMLCanvasElement) {
  const c = canvas.getBoundingClientRect();
  const w = document
    .querySelector('[data-viewfinder]')
    ?.getBoundingClientRect();
  if (!w || !c.width || !c.height) return { x: 0, y: 0, w: 1, h: 1 };
  const x = Math.max(0, (w.left - c.left) / c.width),
    y = Math.max(0, (w.top - c.top) / c.height);
  return {
    x,
    y,
    w: Math.min(1 - x, w.width / c.width),
    h: Math.min(1 - y, w.height / c.height),
  };
}

const jpeg = (canvas: HTMLCanvasElement, quality: number) =>
  new Promise<Blob>((done, fail) =>
    canvas.toBlob(
      (b) => (b ? done(b) : fail(new Error('No picture'))),
      'image/jpeg',
      quality,
    ),
  );
function sheet(width: number, height: number) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return { canvas, pen: canvas.getContext('2d')! };
}

export function PhoneCamera() {
  const { camera, gl } = useThree();
  const up = useCameraStore((s) => s.up);
  const playing = useMiniGameStore((s) => Boolean(s.active));
  const taken = useRef(useCameraStore.getState().wanted);
  const lensNow = useRef<number>(FOV.first);
  const scratch = useMemo(
    () => ({ head: new Vector3(), way: new Vector3(), turn: new Euler() }),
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
        const view = gl.domElement;
        const part = windowOf(view);
        const eye = camera as PerspectiveCamera;
        const w = part.w * view.width,
          h = part.h * view.height;
        const size = Math.min(1, LONG / Math.max(w, h));
        const { canvas, pen } = sheet(
          Math.round(w * size),
          Math.round(h * size),
        );
        pen.imageSmoothingQuality = 'high';
        pen.drawImage(
          view,
          part.x * view.width,
          part.y * view.height,
          w,
          h,
          0,
          0,
          canvas.width,
          canvas.height,
        );
        snap();
        const { location } = useWorldStore.getState();
        const turn = scratch.turn.setFromQuaternion(eye.quaternion, 'YXZ');
        const half = Math.tan((eye.fov * Math.PI) / 360) * part.h;
        const info = {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          at: Date.now(),
          clock: gameClock.label(),
          place: location.buildingId
            ? locationLabel(location).split(' · ').slice(0, 1).join() +
              (location.roomCode || location.roomName
                ? ` · ${location.roomCode ?? location.roomName}`
                : '')
            : placeName(eye.position.x, eye.position.z),
          eye: [eye.position.x, eye.position.y, eye.position.z],
          yaw: turn.y,
          pitch: turn.x,
          fov: (Math.atan(half) * 360) / Math.PI,
          aspect: canvas.width / canvas.height,
          selfie: usePlayerStore.getState().mode === 'third',
          width: canvas.width,
          height: canvas.height,
        } as const;
        void keep(canvas, info);
      }),
    [gl, camera, scratch],
  );
  return null;
}

let shown: string | undefined;
async function keep(
  canvas: HTMLCanvasElement,
  info: Omit<Photo, 'bytes' | 'picture' | 'small'>,
) {
  const little = sheet(
    Math.round(SMALL * Math.min(1, info.aspect)),
    Math.round(SMALL / Math.max(1, info.aspect)),
  );
  little.pen.imageSmoothingQuality = 'high';
  little.pen.drawImage(canvas, 0, 0, little.canvas.width, little.canvas.height);
  const [picture, small] = await Promise.all([
    jpeg(canvas, 0.88),
    jpeg(little.canvas, 0.8),
  ]);
  const kept = await addPhoto({
    ...info,
    picture,
    small,
    bytes: picture.size + small.size,
  });
  if (shown) URL.revokeObjectURL(shown);
  shown = URL.createObjectURL(small);
  useCameraStore.setState({ last: { url: shown, kept } });
}
