import {
  BufferGeometry,
  Group,
  HalfFloatType,
  InstancedMesh,
  Line,
  Material,
  Mesh,
  Points,
  ShaderMaterial,
  SkinnedMesh,
  Sprite,
  Texture,
  WebGLRenderTarget,
} from 'three';
import type {
  Camera,
  Fog,
  FogExp2,
  Object3D,
  Scene,
  WebGLRenderer,
} from 'three';
import { breathe } from '../systems/slices';

// three.js sends a picture to the graphics chip, and finishes a shader, the
// first time something using it is seen. Done during play that is a stutter in
// every new corner of the campus, so all of it happens behind the loading screen.

/** Every picture the materials below `root` use, each once, and those `more` knows of. */
export function texturesOf(
  root: Object3D,
  more: (m: Material) => object | undefined = () => undefined,
): Set<Texture> {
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
      Object.values(more(m) ?? {}).forEach((u) =>
        add((u as { value?: unknown } | undefined)?.value),
      );
    }
  });
  return found;
}

/** Is this something that is drawn with a shader? */
export const isDrawn = (
  o: Object3D,
): o is Object3D & { material: Material | Material[] } =>
  o instanceof Mesh ||
  o instanceof Points ||
  o instanceof Line ||
  o instanceof Sprite;

/**
 * Names of the shaders this thing needs: a material gets another shader for copies, bones and
 * what its geometry carries, and else shares it.
 */
export function shaderKeys(
  o: Object3D & { material: Material | Material[] },
): string[] {
  const { attributes } = (o as unknown as Mesh).geometry as BufferGeometry;
  const kind = [
    o instanceof InstancedMesh && (o.instanceColor ? 'colours' : 'copies'),
    o instanceof SkinnedMesh,
    attributes.color?.itemSize,
    Boolean(attributes.tangent),
  ].join();
  return [o.material].flat().map((m) => `${m.uuid} ${kind}`);
}

/** One object for every shader needed below `root`. */
export function shaderSamples(root: Object3D): Object3D[] {
  const found = new Map<string, Object3D>();
  root.traverse((o) => {
    if (!isDrawn(o)) return;
    for (const key of shaderKeys(o)) if (!found.has(key)) found.set(key, o);
  });
  return [...new Set(found.values())];
}

/** Asked for at once: three.js looks for the lights of the whole scene each time. */
const BATCH = 5;
const LONGEST_WAIT = 20_000;

/**
 * Shaders the driver may have in hand at a time while something else needs the processor,
 * too. It gives each one a thread; with dozens at once every other part of the browser
 * stood still for seconds, downloads and the registration form included.
 */
export const BESIDE = Math.max(
  2,
  Math.floor((globalThis.navigator?.hardwareConcurrency ?? 4) / 2),
);
/** A driver that never says that it is done is not waited for again. */
let silent = false;
const pause = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));

type Program = { isReady?: () => boolean };
/** Shaders the driver is still working on. */
const unfinished = (gl: WebGLRenderer): number =>
  ((gl.info?.programs ?? []) as unknown as Program[]).filter(
    (p) => !(p.isReady?.() ?? true),
  ).length;

/**
 * Asks for every shader of `root`, which need not be in `scene` yet. The driver builds
 * them side by side in the background: see `shadersReady`.
 */
export async function askShaders(
  gl: WebGLRenderer,
  scene: Scene,
  camera: Camera,
  root: Object3D,
  /** The film pass draws into an image, which needs its own shaders. */
  film: boolean,
  /** How many the driver may have in hand; asked each time. */
  atMost: () => number = () => Infinity,
  /** The haze they are for, when it is not the one of the scene yet. */
  haze?: Fog | FogExp2,
): Promise<void> {
  const image = film
    ? new WebGLRenderTarget(1, 1, { type: HalfFloatType })
    : undefined;
  const samples = shaderSamples(root);
  for (let i = 0; i < samples.length; i += BATCH) {
    const batch = new Group();
    batch.children = samples.slice(i, i + BATCH); // on loan: they keep their parents
    const before = gl.getRenderTarget();
    if (image) gl.setRenderTarget(image);
    const { fog } = scene;
    if (haze) scene.fog = haze;
    gl.compile(batch, camera, scene);
    scene.fog = fog;
    gl.setRenderTarget(before);
    await breathe();
    const from = performance.now();
    while (!silent && unfinished(gl) >= atMost()) {
      silent = performance.now() - from > LONGEST_WAIT;
      await pause(20);
    }
  }
  image?.dispose();
}

/**
 * Asks for the shaders of one thing after the other, in the order they arrive: the
 * driver works on them while the next parts are still being unpacked. One that fails
 * does not stop the others.
 */
export function shaderQueue(
  gl: WebGLRenderer,
  scene: Scene,
  camera: Camera,
  /** Is there a film pass? Asked each time: the player may choose one meanwhile. */
  film: () => boolean,
  atMost?: () => number,
  haze?: Fog | FogExp2,
): (root: Object3D) => Promise<void> {
  const sky = async () => {
    // Reflections of the sky are part of nearly every shader: Environment makes
    // them in its first frame.
    for (let i = 0; i < 100 && !scene.environment; i += 1) await pause(20);
  };
  let asked = sky();
  return (root) =>
    (asked = asked
      .catch(() => undefined)
      .then(() => askShaders(gl, scene, camera, root, film(), atMost, haze)));
}

/** Resolves when the driver has built every shader asked for so far. */
export async function shadersReady(gl: WebGLRenderer): Promise<void> {
  const from = performance.now();
  // Some drivers never report that they are done; play starts anyway.
  while (performance.now() - from < LONGEST_WAIT) {
    if (!unfinished(gl)) return;
    await pause(20);
  }
}

/** Something to build for every shader the film passes draw with. */
export function passSamples(passes: readonly object[]): Group {
  const samples = new Group(),
    shape = new BufferGeometry();
  for (const own of passes.flatMap((pass) => Object.values(pass).flat()))
    if (own instanceof Material) samples.add(new Mesh(shape, own));
  return samples;
}

/** Asks for the shaders of things drawn into an image of their own, away from the campus. */
export function askAlone(
  gl: WebGLRenderer,
  camera: Camera,
  samples: Object3D,
): void {
  const image = new WebGLRenderTarget(1, 1),
    before = gl.getRenderTarget();
  gl.setRenderTarget(image);
  gl.compile(samples, camera); // without lights and haze
  gl.setRenderTarget(before);
  image.dispose();
}

/** The picture of a file, unpacked beside the main thread and turned the way three.js wants it. */
async function unpacked(url: string, flipped: boolean): Promise<ImageBitmap> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: ${response.status}`);
  return createImageBitmap(await response.blob(), {
    ...(flipped ? { imageOrientation: 'flipY' as const } : {}),
    premultiplyAlpha: 'none',
    colorSpaceConversion: 'none',
  });
}

/**
 * Puts a picture on the graphics chip. An <img> is unpacked once more at that moment, on
 * the main thread: a stop of 10 to 40 ms for each. The texture keeps its <img> for later
 * (a new game has a new graphics context), which holds much less memory.
 * `next` takes the place of the texture's picture. Frames drawn while it is unpacked still
 * show the old one; the change itself is one step, so no frame ever sends the <img>.
 */
export async function upload(
  gl: WebGLRenderer,
  texture: Texture,
  next?: HTMLImageElement,
): Promise<void> {
  const image = (next ?? texture.image) as unknown;
  const send = (picture: unknown) => {
    if (next) {
      texture.dispose(); // the old one may have another size
      texture.needsUpdate = true;
    }
    texture.image = picture;
    gl.initTexture(texture);
    texture.image = image;
  };
  if (
    typeof HTMLImageElement !== 'undefined' &&
    image instanceof HTMLImageElement &&
    typeof createImageBitmap === 'function'
  ) {
    const known = gl.properties.get(texture) as { __version?: number };
    if (!next && known.__version === texture.version) return;
    const bitmap = await unpacked(image.src, texture.flipY).catch(
      () => undefined,
    );
    if (bitmap) {
      send(bitmap);
      bitmap.close();
      return;
    }
  }
  send(image);
}

/** Pictures unpacked at the same time. */
const AT_ONCE = 4;

/** Uploads every picture of `root`, and those its shaders brought along (after `askShaders`). */
export async function uploadPictures(
  gl: WebGLRenderer,
  root: Object3D,
): Promise<void> {
  const waiting = [
    ...texturesOf(
      root,
      (m) => (gl.properties.get(m) as { uniforms?: object }).uniforms,
    ),
  ];
  const work = async () => {
    for (let t = waiting.shift(); t; t = waiting.shift()) {
      await upload(gl, t);
      await breathe();
    }
  };
  await Promise.all(Array.from({ length: AT_ONCE }, work));
}
