import { CanvasTexture, PerspectiveCamera, SRGBColorSpace } from 'three';
import type { Scene, WebGLRenderer } from 'three';

/** A wish for a photo of the cat; the scene takes it in its next frame. */
export const photo: {
  wanted?: ((picture: string | undefined) => void) | undefined;
} = {};

export const takePhoto = (): Promise<string | undefined> =>
  new Promise((resolve) => {
    photo.wanted = resolve;
  });

/** The running picture, for everything that takes photos of the campus. */
export const stage: { current?: { gl: WebGLRenderer; scene: Scene } } = {};

/**
 * What a camera sees, cut to `w` × `h`. Drawn between two frames, so nothing of
 * it is seen on the screen.
 */
export function snapshot(
  gl: WebGLRenderer,
  scene: Scene,
  camera: PerspectiveCamera,
  w: number,
  h: number,
): HTMLCanvasElement {
  const source = gl.domElement;
  camera.aspect = source.width / source.height;
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
  gl.render(scene, camera);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const cutH = Math.min(source.height, (source.width * h) / w),
    cutW = (cutH * w) / h;
  canvas
    .getContext('2d')!
    .drawImage(
      source,
      (source.width - cutW) / 2,
      (source.height - cutH) / 2,
      cutW,
      cutH,
      0,
      0,
      w,
      h,
    );
  return canvas;
}

/** A camera at `at` that looks at `to`; the tools for the place pictures use it too. */
export function cameraAt(
  at: readonly [number, number, number],
  to: readonly [number, number, number],
  fov: number,
): PerspectiveCamera {
  const camera = new PerspectiveCamera(fov, 1, 0.05, 900);
  camera.position.set(...at);
  camera.lookAt(...to);
  return camera;
}

/** Paper of an instant photo and the picture on it (px). */
const CARD_W = 540,
  CARD_H = 600,
  EDGE = 34;
/**
 * The player from behind, as an instant photo, seen from `eye`. The own body is
 * hidden while one looks through its eyes; for this picture it is there.
 */
export function selfPortrait(
  gl: WebGLRenderer,
  scene: Scene,
  feet: readonly [number, number, number],
  eye: readonly [number, number, number],
): CanvasTexture {
  const body = scene.getObjectByName('player-body'),
    seen = body?.visible;
  if (body) body.visible = true;
  const wide = CARD_W - EDGE * 2;
  const picture = snapshot(
    gl,
    scene,
    cameraAt(eye, [feet[0], feet[1] + 0.98, feet[2]], 62),
    wide,
    wide,
  );
  if (body) body.visible = Boolean(seen);
  const canvas = document.createElement('canvas');
  canvas.width = CARD_W;
  canvas.height = CARD_H;
  const ink = canvas.getContext('2d')!;
  ink.fillStyle = '#f8f4e8';
  ink.fillRect(0, 0, CARD_W, CARD_H);
  ink.drawImage(picture, EDGE, EDGE);
  ink.fillStyle = '#23407c';
  ink.font = 'italic 600 38px Georgia, serif';
  ink.textAlign = 'center';
  ink.fillText('just now', CARD_W / 2, CARD_H - 42);
  const map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace;
  return map;
}
