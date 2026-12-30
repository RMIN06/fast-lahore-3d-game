import { clean } from './kit';
import type { Cut } from './kit';
import { drawRoll, rollPlan } from './roll';
import type { CutId, Placed } from './roll';

// Draws the roll call beside the page: it goes on in time while the page is busy for
// seconds with the campus.

export type RollMessage =
  | {
      canvas?: OffscreenCanvas;
      width?: number;
      height?: number;
      fonts?: readonly (readonly [family: string, file: ArrayBuffer])[];
      cuts?: Partial<Record<CutId, Cut>>;
      /** When it began, as a time of the wall clock (ms since 1970). */
      began?: number;
      /** When the campus was there, on the clock of the roll call (s). */
      ready?: number;
    }
  | { stop: true };

const me = self as unknown as {
  onmessage: (e: MessageEvent<RollMessage>) => void;
  requestAnimationFrame(f: () => void): number;
  fonts?: FontFaceSet;
  close(): void;
};
let canvas: OffscreenCanvas | undefined,
  g: OffscreenCanvasRenderingContext2D | null = null,
  cuts: Partial<Record<CutId, Cut>> = {},
  began: number | undefined,
  ready: number | undefined,
  plan: Placed[] = [],
  long = 0;

function draw() {
  me.requestAnimationFrame(draw);
  if (!g || !canvas) return;
  clean(g, canvas.width, canvas.height);
  const t =
    began === undefined
      ? -1
      : (performance.timeOrigin + performance.now() - began) / 1000;
  if (t > long && ready === undefined) {
    plan = rollPlan(t + 20);
    long = t + 10;
  }
  drawRoll(g, plan, t, cuts);
}
me.onmessage = ({ data }) => {
  if ('stop' in data) return me.close();
  if (data.canvas) {
    canvas = data.canvas;
    g = canvas.getContext('2d');
    me.requestAnimationFrame(draw);
  }
  if (canvas && data.width && data.height) {
    canvas.width = data.width;
    canvas.height = data.height;
  }
  for (const [family, file] of data.fonts ?? []) {
    const face = new FontFace(family, file, { weight: '300 900' });
    me.fonts?.add(face);
    void face.load();
  }
  if (data.cuts) cuts = { ...cuts, ...data.cuts };
  if (data.began !== undefined) began = data.began;
  if (data.ready !== undefined) {
    ready = data.ready;
    plan = rollPlan(ready, ready);
  }
};
