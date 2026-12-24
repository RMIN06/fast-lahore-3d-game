import type { Look } from '../systems/photo-choices';

// The look of a print: light and colour of the whole picture, the same for
// every point. Nothing is drawn on anybody and no face is changed.

/** Colours of the picture (red, green, blue, alpha in turn) are changed in place. */
export function develop(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  look: Look,
): void {
  if (look === 'natural') return;
  for (let i = 0, n = width * height; i < n; i += 1) {
    const at = i * 4;
    const r = data[at]!,
      g = data[at + 1]!,
      b = data[at + 2]!;
    const grey = 0.299 * r + 0.587 * g + 0.114 * b;
    if (look === 'warm') {
      data[at] = r * 1.07 + 7;
      data[at + 1] = g * 1.01 + 3;
      data[at + 2] = b * 0.87;
    } else if (look === 'mono') {
      const v = (grey - 128) * 1.1 + 130;
      data[at] = data[at + 1] = data[at + 2] = v;
    } else {
      // An old print: colours half gone, no real black, darker at the edges.
      const x = (((i % width) + 0.5) / width) * 2 - 1,
        y = ((Math.floor(i / width) + 0.5) / height) * 2 - 1;
      const edge = 1 - 0.13 * Math.max(0, x * x + y * y - 0.5);
      data[at] = (30 + (grey + (r - grey) * 0.42) * 0.86) * 1.05 * edge;
      data[at + 1] = (26 + (grey + (g - grey) * 0.42) * 0.83) * edge;
      data[at + 2] = (22 + (grey + (b - grey) * 0.42) * 0.7) * edge;
    }
  }
}
