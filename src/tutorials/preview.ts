/**
 * Looks at the drawings without the game (dev server only, not in the build):
 *   /src/tutorials/preview.html?id=bombfblock            every step at six moments
 *   /src/tutorials/preview.html?id=bombfblock&step=2     one step at nine moments
 *   /src/tutorials/preview.html?id=bombfblock&step=2&t=1.5   one picture, big
 *   /src/tutorials/preview.html?id=bombfblock&step=2&play    moves
 *   /src/tutorials/preview.html?kit=people               pages of the kit (kit/gallery.ts)
 * `node scripts/tutorial-sheet.mjs <query> <file.jpg>` makes a picture of it.
 */
import { gallery } from './kit/gallery';
import type { Tutorial, TutorialStep } from './types';

const ask = new URLSearchParams(location.search);
const canvas = document.createElement('canvas');
document.body.append(canvas);
const c = canvas.getContext('2d')!;

/** One picture of the stage in a part of the page. */
function frame(
  step: Pick<TutorialStep, 'draw'>,
  t: number,
  back: string,
  x: number,
  y: number,
  size: number,
  note: string,
) {
  c.save();
  c.translate(x, y);
  c.scale(size, size);
  c.beginPath();
  c.rect(0, 0, 960, 540);
  c.clip();
  c.fillStyle = back;
  c.fillRect(0, 0, 960, 540);
  c.save();
  step.draw(c, t);
  c.restore();
  c.restore();
  c.fillStyle = '#000a';
  c.fillRect(x, y, c.measureText(note).width + 8, 15);
  c.fillStyle = '#fff';
  c.font = '11px sans-serif';
  c.textBaseline = 'top';
  c.textAlign = 'left';
  c.fillText(note, x + 4, y + 2);
}
const page = (w: number, h: number) => {
  canvas.width = w;
  canvas.height = h;
};

async function show() {
  const kit = ask.get('kit');
  if (kit !== null) {
    page(1440, 810);
    c.scale(1.5, 1.5);
    c.fillStyle = '#f4ead6';
    c.fillRect(0, 0, 960, 540);
    gallery[kit as keyof typeof gallery](c, Number(ask.get('t') ?? 0));
    return;
  }
  // Straight from its file: the list in store.ts may be older than a new file.
  const { default: tutorial } = (await import(
    /* @vite-ignore */ `./games/${ask.get('id')}.ts`
  )) as { default: Tutorial };
  const { steps, theme } = tutorial;
  const only = ask.get('step');
  if (only !== null) {
    const step = steps[Number(only) - 1]!;
    if (ask.has('play')) {
      page(1440, 810);
      const from = performance.now();
      const next = () => {
        const t = ((performance.now() - from) / 1000) % step.seconds;
        frame(step, t, theme.back, 0, 0, 1.5, t.toFixed(1));
        requestAnimationFrame(next);
      };
      next();
      return;
    }
    const t = ask.get('t');
    if (t !== null) {
      page(1440, 810);
      frame(step, Number(t), theme.back, 0, 0, 1.5, t);
      return;
    }
    page(1650, 930);
    for (let i = 0; i < 9; i += 1) {
      const s = ((i + 0.5) / 9) * step.seconds;
      frame(
        step,
        s,
        theme.back,
        (i % 3) * 550,
        Math.floor(i / 3) * 310,
        0.572,
        `${s.toFixed(1)} s`,
      );
    }
    return;
  }
  const many = 6,
    size = 0.34;
  page(many * 330, steps.length * 188);
  steps.forEach((step, row) => {
    for (let i = 0; i < many; i += 1) {
      const s = ((i + 0.5) / many) * step.seconds;
      frame(
        step,
        s,
        theme.back,
        i * 330,
        row * 188,
        size,
        `${row + 1}: ${s.toFixed(1)} s`,
      );
    }
  });
}
void show().then(
  () => (document.title = 'ready'),
  (error: unknown) => {
    document.title = 'ready';
    document.body.append(String(error));
    throw error;
  },
);
