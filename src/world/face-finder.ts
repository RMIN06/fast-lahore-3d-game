import { FaceLandmarker } from '@mediapipe/tasks-vision';
import loader from '../../node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_internal.js?url';
import machine from '../../node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_internal.wasm?url';
import model from './face-finder.task?url';
import { FACE_POINTS } from '../systems/own-face';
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

/** Points of the first face, x and y as shares of the picture in turn; nothing: no face in it. */
export async function findPoints(
  picture: HTMLImageElement | HTMLCanvasElement,
): Promise<number[] | undefined> {
  const [code, mind] = await Promise.all([open(machine), open(model)]);
  const program = URL.createObjectURL(
    new Blob([code], { type: 'application/wasm' }),
  );
  const finder = await FaceLandmarker.createFromOptions(
    { wasmLoaderPath: loader, wasmBinaryPath: program },
    {
      // The processor and not the graphics card: the game draws meanwhile, and it is one picture.
      baseOptions: {
        modelAssetBuffer: new Uint8Array(mind),
        delegate: 'CPU',
      },
      runningMode: 'IMAGE',
      numFaces: 1,
    },
  ).finally(() => URL.revokeObjectURL(program));
  try {
    const face = finder.detect(picture).faceLandmarks[0];
    return face?.slice(0, FACE_POINTS).flatMap(({ x, y }) => [x, y]);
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
