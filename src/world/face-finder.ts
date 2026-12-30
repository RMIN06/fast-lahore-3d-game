import { FaceLandmarker, ImageSegmenter } from '@mediapipe/tasks-vision';
import loader from '../../node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_internal.js?url';
import machine from '../../node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_internal.wasm?url';
import model from './face-finder.task?url';
import strands from './face-finder-hair.task?url';
import { FACE_POINTS } from '../systems/own-face';
import type { Found, Mask } from '../systems/own-head';
import { download, unpack } from './packed';

// Finds the points of a face in a picture (MediaPipe, Apache-2.0). It works in this
// browser, asks no server and sends nothing. It is large, so it is loaded only when a
// picture is looked at for the first time; what it found is kept (own-face.ts).

/** Downloads the packed copy that the build writes beside a file (vite.config.ts): 6 in place of 13 MB. */
const open = async (url: string) => {
  const packed =
    import.meta.env.PROD && typeof DecompressionStream !== 'undefined';
  return unpack(
    await download(packed ? `${url}.gz` : url, (r) => {
      if (!r.ok) throw new Error(`The face finder is missing: ${r.status}`);
      return r.arrayBuffer();
    }),
  );
};

/** The kept mask of the hair: as high as wide as the picture of the card. */
const MASK = { width: 124, height: 154 } as const;

const finders = async () => {
  const [code, mind, hair] = await Promise.all([
    open(machine),
    open(model),
    // Without it the figure keeps a haircut of the game.
    open(strands).catch(() => undefined),
  ]);
  return { code, mind, hair };
};
/** The processor and not the graphics card: the game draws meanwhile, and it is one picture. */
const base = (model: ArrayBuffer) => ({
  modelAssetBuffer: new Uint8Array(model),
  delegate: 'CPU' as const,
});

/** The first face of a picture and its hair; nothing: no face in it. */
export async function findPoints(
  picture: HTMLImageElement | HTMLCanvasElement,
): Promise<Found | undefined> {
  const { code, mind, hair } = await finders();
  const program = URL.createObjectURL(
    new Blob([code], { type: 'application/wasm' }),
  );
  const files = { wasmLoaderPath: loader, wasmBinaryPath: program };
  try {
    const finder = await FaceLandmarker.createFromOptions(files, {
      baseOptions: base(mind),
      runningMode: 'IMAGE',
      numFaces: 1,
    });
    let face;
    try {
      face = finder.detect(picture).faceLandmarks[0]?.slice(0, FACE_POINTS);
    } finally {
      finder.close();
    }
    if (!face) return undefined;
    return {
      points: face.flatMap(({ x, y }) => [x, y]),
      depth: face.map(({ z }) => -z),
      hair:
        hair && (await findHair(picture, files, hair).catch(() => undefined)),
    };
  } finally {
    URL.revokeObjectURL(program);
  }
}

async function findHair(
  picture: HTMLImageElement | HTMLCanvasElement,
  files: { wasmLoaderPath: string; wasmBinaryPath: string },
  model: ArrayBuffer,
): Promise<Mask | undefined> {
  const finder = await ImageSegmenter.createFromOptions(files, {
    baseOptions: base(model),
    runningMode: 'IMAGE',
    outputConfidenceMasks: true,
    outputCategoryMask: false,
  });
  try {
    let mask: Mask | undefined;
    finder.segment(picture, ({ confidenceMasks }) => {
      const seen = confidenceMasks?.at(-1);
      if (!seen) return;
      const from = seen.getAsFloat32Array();
      const data = new Uint8Array(MASK.width * MASK.height);
      for (let y = 0; y < MASK.height; y += 1)
        for (let x = 0; x < MASK.width; x += 1) {
          // The mean of what this point stands for.
          const [x0, x1] = [x, x + 1].map((v) =>
            Math.floor((v / MASK.width) * seen.width),
          );
          const [y0, y1] = [y, y + 1].map((v) =>
            Math.floor((v / MASK.height) * seen.height),
          );
          let [sum, n] = [0, 0];
          for (let r = y0!; r < Math.max(y1!, y0! + 1); r += 1)
            for (let c = x0!; c < Math.max(x1!, x0! + 1); c += 1) {
              sum += from[r * seen.width + c]!;
              n += 1;
            }
          data[y * MASK.width + x] = Math.round((sum / n) * 255);
        }
      mask = { ...MASK, data };
    });
    return mask;
  } finally {
    finder.close();
  }
}

/** Corners of the triangles between the points, for src/dev/face. */
export const finderTriangles = (): number[] => {
  const lines = FaceLandmarker.FACE_LANDMARKS_TESSELATION;
  // Three lines after each other are one triangle.
  return lines
    .filter((_, i) => i % 3 === 0)
    .flatMap((l, i) => [l.start, l.end, lines[i * 3 + 1]!.end]);
};
