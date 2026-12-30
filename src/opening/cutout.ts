import {
  DataUtils,
  HalfFloatType,
  Light,
  NoToneMapping,
  WebGLRenderTarget,
} from 'three';
import type { Camera, Object3D, Scene, WebGLRenderer } from 'three';
import { CREAM, H, W } from './kit';
import type { Cut } from './kit';

// People cut out of the picture with a paper edge, like the ones in a scrapbook. The
// cards of the film are made with it once (src/dev/opening), the player's own at its start.

const pencil = (width: number, height: number) => {
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  return c.getContext('2d', { willReadFrequently: false })!;
};

/** The film curve of the game (three.js ACES) with a little more colour, for one pixel. */
function graded(c: Float32Array, exposure: number): void {
  const k = exposure / 0.6,
    [r, g, b] = [c[0]! * k, c[1]! * k, c[2]! * k];
  const curve = (v: number) =>
    Math.min(
      1,
      Math.max(
        0,
        (v * (v + 0.0245786) - 0.000090537) /
          (v * (0.983729 * v + 0.432951) + 0.238081),
      ),
    );
  const x = curve(0.59719 * r + 0.35458 * g + 0.04823 * b),
    y = curve(0.076 * r + 0.90834 * g + 0.01566 * b),
    z = curve(0.0284 * r + 0.13383 * g + 0.83777 * b);
  c[0] = 1.60475 * x - 0.53108 * y - 0.07367 * z;
  c[1] = -0.10208 * x + 1.10813 * y - 0.00605 * z;
  c[2] = -0.00327 * x - 0.07276 * y + 1.07602 * z;
  const grey = 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2];
  for (let i = 0; i < 3; i += 1) {
    const v = Math.min(1, Math.max(0, grey + (c[i]! - grey) * 1.25));
    c[i] = v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055;
  }
}

/** Only these things of the scene, on nothing; `size`: pixels for one of the 1280 by 720. */
export function photograph(
  gl: WebGLRenderer,
  scene: Scene,
  camera: Camera,
  only: readonly Object3D[],
  size = 1,
  exposure = gl.toneMappingExposure,
): HTMLCanvasElement {
  const width = Math.round(W * size),
    height = Math.round(H * size),
    // Light as it is, brighter than white too.
    target = new WebGLRenderTarget(width, height, {
      samples: 4,
      type: HalfFloatType,
    }),
    px = new Uint16Array(width * height * 4);
  const wanted = new Set<Object3D>();
  for (const o of only) {
    o.traverse((x) => wanted.add(x));
    for (let p: Object3D | null = o; p; p = p.parent) wanted.add(p);
  }
  const away: Object3D[] = [];
  const clear = (o: Object3D) => {
    if (o instanceof Light) return;
    if (!wanted.has(o)) {
      if (o.visible) away.push(o);
      o.visible = false;
    } else if (!only.includes(o)) o.children.forEach(clear);
  };
  const { fog, background } = scene,
    tone = gl.toneMapping,
    alpha = gl.getClearAlpha(),
    before = gl.getRenderTarget();
  try {
    scene.children.forEach(clear);
    scene.fog = null;
    scene.background = null;
    gl.toneMapping = NoToneMapping;
    gl.setClearAlpha(0);
    gl.setRenderTarget(target);
    gl.clear();
    gl.render(scene, camera);
    gl.readRenderTargetPixels(target, 0, 0, width, height, px);
  } finally {
    gl.setRenderTarget(before);
    gl.setClearAlpha(alpha);
    gl.toneMapping = tone;
    scene.fog = fog;
    scene.background = background;
    away.forEach((o) => (o.visible = true));
    target.dispose();
  }
  const g = pencil(width, height),
    out = g.createImageData(width, height),
    c = new Float32Array(3);
  for (let y = 0; y < height; y += 1)
    for (let x = 0; x < width; x += 1) {
      const from = ((height - 1 - y) * width + x) * 4,
        to = (y * width + x) * 4,
        a = Math.min(1, DataUtils.fromHalfFloat(px[from + 3]!));
      if (a < 0.004) continue;
      for (let i = 0; i < 3; i += 1)
        c[i] = DataUtils.fromHalfFloat(px[from + i]!) / a;
      graded(c, exposure);
      for (let i = 0; i < 3; i += 1) out.data[to + i] = c[i]! * 255;
      out.data[to + 3] = a * 255;
    }
  g.putImageData(out, 0, 0);
  return g.canvas;
}

/** The same shape with a paper edge all round and its shadow, cut to its size. */
export function edged(photo: HTMLCanvasElement, wide = 9): Cut {
  const { width, height } = photo,
    size = width / W,
    flat = pencil(width, height),
    g = pencil(width, height);
  flat.drawImage(photo, 0, 0);
  flat.globalCompositeOperation = 'source-in';
  flat.fillStyle = CREAM;
  flat.fillRect(0, 0, width, height);
  const ring = pencil(width, height);
  for (let i = 0; i < 28; i += 1)
    ring.drawImage(
      flat.canvas,
      Math.cos((i / 28) * 6.2832) * wide * size,
      Math.sin((i / 28) * 6.2832) * wide * size,
    );
  g.shadowColor = 'rgba(28,16,51,.55)';
  g.shadowOffsetX = g.shadowOffsetY = 14 * size;
  g.drawImage(ring.canvas, 0, 0);
  g.shadowColor = 'transparent';
  g.drawImage(photo, 0, 0);
  const [x, y, w, h] = boxOf(g);
  return trimmed(g.canvas, [x, y, w, h], size);
}
type Box = readonly [x: number, y: number, w: number, h: number];
function boxOf(g: CanvasRenderingContext2D): Box {
  const { width, height } = g.canvas,
    { data } = g.getImageData(0, 0, width, height);
  let [x0, y0, x1, y1] = [width, height, 0, 0];
  for (let y = 0; y < height; y += 1)
    for (let x = 0; x < width; x += 1)
      if (data[(y * width + x) * 4 + 3]! > 8) {
        x0 = Math.min(x0, x);
        x1 = Math.max(x1, x + 1);
        y0 = Math.min(y0, y);
        y1 = Math.max(y1, y + 1);
      }
  return x1 > x0 ? [x0, y0, x1 - x0, y1 - y0] : [0, 0, width, height];
}
export function trimmed(
  from: HTMLCanvasElement,
  [x, y, w, h]: Box,
  size: number,
): Cut {
  const g = pencil(w, h);
  g.drawImage(from, -x, -y);
  return {
    image: g.canvas,
    at: [x / size, y / size],
    size: [w / size, h / size],
  };
}
