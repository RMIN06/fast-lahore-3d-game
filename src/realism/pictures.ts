import {
  NoColorSpace,
  RepeatWrapping,
  SRGBColorSpace,
  Texture,
  TextureLoader,
} from 'three';
import type { WebGLRenderer } from 'three';
import { breathe } from '../systems/slices';
import { fileUrl } from '../world/packed';
import { upload } from './prepare';

// Surface pictures. Colours belong to the first sight of the campus; bumps and
// gloss are two thirds as much data again and may follow a moment later.

const loader = new TextureLoader();
const known = new Map<string, Texture>();
const colours: Promise<unknown>[] = [];
const details: { texture: Texture; url: string }[] = [];

/** What stands in until the picture is there: a flat surface, rather rough and not metal. */
const FLAT = { n: [128, 128, 255, 255], m: [255, 215, 0, 255] } as const;

/** One shared picture from public/world/tex: colour, bumps (normals) or gloss (occlusion, roughness, metal). */
export function picture(
  name: string,
  kind: 'c' | 'n' | 'm',
  aniso: number,
): Texture {
  const url = fileUrl(`world/tex/${name}-${kind}.webp`);
  let t = known.get(url);
  if (t) return t;
  if (kind === 'c')
    colours.push(
      new Promise((done) => {
        t = loader.load(url, done, undefined, done);
      }),
    );
  else {
    t = new Texture(new ImageData(new Uint8ClampedArray(FLAT[kind]), 1, 1));
    t.needsUpdate = true;
    details.push({ texture: t, url });
  }
  t!.wrapS = t!.wrapT = RepeatWrapping;
  t!.anisotropy = aniso;
  t!.colorSpace = kind === 'c' ? SRGBColorSpace : NoColorSpace;
  known.set(url, t!);
  return t!;
}

/** All colours asked for so far have arrived (or failed: the game starts without them). */
export const coloursReady = (): Promise<unknown> => Promise.all(colours);

const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));

/**
 * Loads the bumps and gloss and puts them on the graphics chip one at a time.
 * `rest` is the pause after each (ms): during play it keeps the picture smooth.
 */
export async function loadDetails(
  gl: WebGLRenderer,
  rest: () => number = () => 0,
): Promise<void> {
  const waiting = details.splice(0).map(({ texture, url }) => {
    const image = new Image();
    const ready = new Promise<boolean>((done) => {
      image.onload = () => done(true);
      image.onerror = () => done(false);
    });
    image.src = url;
    return { texture, image, ready };
  });
  const work = async (first: boolean) => {
    for (let next = waiting.shift(); next; next = waiting.shift()) {
      const { texture, image, ready } = next;
      if (await ready) await upload(gl, texture, image); // else it stays flat
      if (!rest()) await breathe();
      else if (first) await pause(rest());
      else return; // during play one at a time is enough
    }
  };
  await Promise.all([work(true), work(false), work(false)]);
}
