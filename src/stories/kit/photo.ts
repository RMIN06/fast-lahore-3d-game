import { PerspectiveCamera } from 'three';
import type { Vec3 } from '../../minigames/types';
import { SIGN } from './props';
import type { Stage, Step } from './stage';

// A photo of the scene as it stands: the camera belongs to the story for a
// moment, a flash, and the picture on white card. It stays in this game only.

/** The canvas of the game as it is on the screen in the next frame. */
export function* capture(
  s: Stage,
  width: number,
  height: number,
): Step<HTMLCanvasElement | undefined> {
  const screen = s.ctx.renderer?.domElement;
  if (!s.drawn || !screen) return undefined;
  const out = document.createElement('canvas');
  out.width = width;
  out.height = height;
  let done = false;
  // The page's next frame draws the game first and then comes here, while the
  // picture is still in the canvas.
  requestAnimationFrame(() => {
    const share = Math.min(screen.width / width, screen.height / height);
    const w = width * share,
      h = height * share;
    out
      .getContext('2d')
      ?.drawImage(
        screen,
        (screen.width - w) / 2,
        (screen.height - h) / 2,
        w,
        h,
        0,
        0,
        width,
        height,
      );
    done = true;
  });
  for (let waited = 0; !done && waited < 1.5;) waited += yield;
  return done ? out : undefined;
}

/** Puts a picture on white card with a line under it. */
export function polaroid(
  photo: HTMLCanvasElement,
  caption: string,
): HTMLCanvasElement {
  const card = document.createElement('canvas');
  const edge = 22,
    foot = 70;
  card.width = photo.width + edge * 2;
  card.height = photo.height + edge + foot;
  const g = card.getContext('2d');
  if (!g) return card;
  g.fillStyle = '#fbf8f0';
  g.fillRect(0, 0, card.width, card.height);
  g.filter = 'sepia(.18) saturate(1.12) contrast(1.04)';
  g.drawImage(photo, edge, edge);
  g.filter = 'none';
  g.fillStyle = '#39405e';
  g.font = `600 30px ${SIGN}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(caption, card.width / 2, edge + photo.height + foot / 2);
  return card;
}

/** The story's camera at a point, looking at another; the returned function gives it back. */
export function film(s: Stage, from: Vec3, at: Vec3, fov = 38): () => void {
  const { camera } = s.ctx;
  const lens = camera instanceof PerspectiveCamera ? camera : undefined;
  const before = lens?.fov;
  s.cast.names = false;
  s.camera = () => {
    camera.position.set(...from);
    camera.lookAt(...at);
    if (!lens || lens.fov === fov) return;
    lens.fov = fov;
    lens.updateProjectionMatrix();
  };
  let over = false;
  const stop = () => {
    if (over) return;
    over = true;
    s.camera = undefined;
    s.cast.names = true;
    if (!lens || before === undefined) return;
    lens.fov = before;
    lens.updateProjectionMatrix();
  };
  s.onEnd(stop);
  return stop;
}
