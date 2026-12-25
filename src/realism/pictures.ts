import { NoColorSpace, RepeatWrapping, SRGBColorSpace, Texture } from 'three';
import type { WebGLRenderer } from 'three';
import { breathe } from '../systems/slices';
import { fetched, hasArrived } from '../world/downloads';
import { upload } from './prepare';

// Surface pictures. Every colour has a small first version (scripts/build-small-pictures.py):
// the campus opens with those, a quarter of the bytes. The full pictures, bumps and gloss
// follow and take their place one at a time.

/** Something finer that may follow a moment after the first sight. */
export interface Detail {
  files: readonly string[];
  /** Puts it to use. `rest` gives the pause (ms) that keeps play smooth between pieces of work. */
  use: (
    gl: WebGLRenderer,
    data: ArrayBuffer[],
    rest: () => number,
  ) => Promise<void>;
}

const known = new Map<string, Texture>();
const first: Promise<unknown>[] = [];
const details: Detail[] = [];

/** What stands in until the picture is there: a flat surface, rather rough and not metal. */
const FLAT = {
  c: [128, 128, 128, 255],
  n: [128, 128, 255, 255],
  m: [255, 215, 0, 255],
} as const;

/** The picture in a file's bytes. It stays readable at its address for a later graphics context. */
const imageOf = (data: ArrayBuffer): Promise<HTMLImageElement> =>
  new Promise((done, failed) => {
    const image = new Image();
    image.onload = () => done(image);
    image.onerror = () => failed(new Error('not a picture'));
    image.src = URL.createObjectURL(new Blob([data], { type: 'image/webp' }));
  });

/** Adds something for `loadDetails`, which the first sight does not wait for. */
export const addDetail = (detail: Detail): void => void details.push(detail);

/** The small first version of a colour picture. */
export const smallFile = (name: string) => `world/tex/small/${name}.webp`;

/** One shared picture from public/world/tex by its file name: small first, then in full. */
export function colourPicture(name: string, aniso: number): Texture {
  return known.get(name) ?? make(name, 'c', aniso);
}

/** One shared picture from public/world/tex: colour, bumps (normals) or gloss (occlusion, roughness, metal). */
export function picture(
  name: string,
  kind: 'c' | 'n' | 'm',
  aniso: number,
): Texture {
  const file = `${name}-${kind}`;
  const t = known.get(file) ?? make(file, kind, aniso);
  t.colorSpace = kind === 'c' ? SRGBColorSpace : NoColorSpace;
  return t;
}

/**
 * Reads along the slant of a surface: many for the colour, fewer for the bumps, one for the
 * gloss, where nobody sees them. On a laptop they cost more than all the rest of the ground.
 */
const SLANT = { c: 16, n: 4, m: 1 } as const;

function make(name: string, kind: 'c' | 'n' | 'm', aniso: number): Texture {
  const t = new Texture(new ImageData(new Uint8ClampedArray(FLAT[kind]), 1, 1));
  t.needsUpdate = true;
  t.wrapS = t.wrapT = RepeatWrapping;
  t.anisotropy = Math.min(aniso, SLANT[kind]);
  known.set(name, t);
  let full = false;
  if (kind === 'c')
    first.push(
      fetched(smallFile(name))
        .then(imageOf)
        .then((image) => {
          if (full) return;
          t.dispose(); // the stand-in has another size
          t.image = image;
          t.needsUpdate = true;
        })
        .catch(() => undefined), // the full one follows anyway
    );
  addDetail({
    files: [`world/tex/${name}.webp`],
    use: async (gl, [data]) => {
      const image = await imageOf(data!);
      full = true;
      await upload(gl, t, image);
    },
  });
  return t;
}

/** All first pictures asked for so far have arrived (or failed: the game starts without them). */
export const coloursReady = (): Promise<unknown> => Promise.all(first);

const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));

/** The browser hands out stored files within this time (ms); a slower one is still on the line. */
const PATIENCE = 400;

/**
 * Loads what is finer and puts it to use, one at a time. `rest` is the pause after each
 * (ms): during play it keeps the picture smooth. Call it again after new things joined.
 * `kept` resolves when all that needs no waiting is in place, `all` at the end.
 */
export function loadDetails(
  gl: WebGLRenderer,
  rest: () => number = () => 0,
): { kept: Promise<void>; all: Promise<void> } {
  const waiting = details.splice(0).map((detail) => {
    const data = Promise.all(detail.files.map(fetched));
    data.catch(() => undefined);
    return { ...detail, data };
  });
  let seen!: () => void;
  const kept = new Promise<void>((done) => (seen = done));
  const work = async () => {
    // Those that are here first, then in the order in which they come.
    while (waiting.length) {
      let i = waiting.findIndex((d) => d.files.every(hasArrived));
      if (i < 0) {
        const late = setTimeout(seen, PATIENCE);
        i = await Promise.race(
          waiting.map(({ data }, n) =>
            data.then(
              () => n,
              () => n,
            ),
          ),
        );
        clearTimeout(late);
      }
      const [next] = waiting.splice(i, 1);
      try {
        await next!.use(gl, await next!.data, rest);
      } catch {
        // It stays as it is: small, or flat.
      }
      if (rest()) await pause(rest());
      else await breathe();
    }
    seen();
  };
  return { kept, all: work() };
}
