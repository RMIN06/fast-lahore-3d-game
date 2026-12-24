import { Euler } from 'three';
import type { PerspectiveCamera } from 'three';
import { useCameraStore } from '../state/camera-store';
import { gameClock } from '../state/clock-store';
import { locationLabel, useWorldStore } from '../state/world-store';
import { addPhoto } from '../systems/photos';
import type { Photo } from '../systems/photos';
import { placeName } from '../world/places';
import { snap } from '../ui/phone/sound';

// A picture of the finished frame, for the album.

/** Longest side of a kept picture and of its small copy. */
const LONG = 1600,
  SMALL = 260;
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

/**
 * Keeps the finished frame as a picture. Call it after the frame was drawn
 * (`addAfterEffect`), while it is still in the canvas.
 */
export function takePicture(
  view: HTMLCanvasElement,
  eye: PerspectiveCamera,
  selfie: boolean,
): void {
  const part = windowOf(view);
  const w = part.w * view.width,
    h = part.h * view.height;
  const size = Math.min(1, LONG / Math.max(w, h));
  const { canvas, pen } = sheet(Math.round(w * size), Math.round(h * size));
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
  const turn = new Euler().setFromQuaternion(eye.quaternion, 'YXZ');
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
    selfie,
    width: canvas.width,
    height: canvas.height,
  } as const;
  void keep(canvas, info);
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
