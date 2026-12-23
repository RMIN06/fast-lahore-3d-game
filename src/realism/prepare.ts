import {
  HalfFloatType,
  Material,
  Mesh,
  ShaderMaterial,
  Texture,
  WebGLRenderTarget,
} from 'three';
import type { Camera, Object3D, Scene, WebGLRenderer } from 'three';

// three.js sends a picture to the graphics chip, and finishes a shader, the
// first time something using it is seen. Done during play that is a stutter in
// every new corner of the campus, so all of it happens behind the loading screen.

/** Every picture the materials below `root` use, each once. */
export function texturesOf(root: Object3D): Set<Texture> {
  const found = new Set<Texture>();
  const add = (value: unknown) => {
    if (value instanceof Texture && !value.isRenderTargetTexture)
      found.add(value);
  };
  root.traverse((o) => {
    if (!(o instanceof Mesh)) return;
    for (const m of [o.material].flat() as Material[]) {
      Object.values(m).forEach(add);
      if (m instanceof ShaderMaterial)
        Object.values(m.uniforms).forEach((u) => add(u.value));
    }
  });
  return found;
}

const LONGEST_WAIT = 20_000;
const breathe = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));

/** Uploads pictures and builds shaders of `root`, which need not be in `scene` yet. */
export async function prepare(
  gl: WebGLRenderer,
  scene: Scene,
  camera: Camera,
  root: Object3D,
  /** The film pass draws into an image, which needs its own shaders. */
  film: boolean,
): Promise<void> {
  // All shaders are handed over at once: the driver builds them side by side
  // while the pictures are uploaded.
  const before = gl.getRenderTarget();
  const image = film
    ? new WebGLRenderTarget(1, 1, { type: HalfFloatType })
    : undefined;
  if (image) gl.setRenderTarget(image);
  const shaders = gl.compileAsync(root, camera, scene);
  gl.setRenderTarget(before);

  for (const texture of texturesOf(root)) {
    const { image: picture } = texture as { image?: unknown };
    if (picture instanceof HTMLImageElement)
      await picture.decode().catch(() => undefined); // off the main thread
    gl.initTexture(texture);
    await breathe(); // the loading screen keeps moving
  }
  // Some drivers never report that they are done; play starts anyway.
  await Promise.race([shaders, breathe(LONGEST_WAIT)]);
  image?.dispose();
}
