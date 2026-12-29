import arriveBack from './arch/bg-arrive.webp';
import lateBack from './arch/bg-late.webp';
import meetBack from './arch/bg-meet.webp';
import playBack from './arch/bg-play.webp';
import readBack from './arch/bg-read.webp';
import evening from './arch/evening.webp';
import arrive from './film/arrive.webm';
import arriveStill from './film/arrive.webp';
import crowd from './film/crowd.webm';
import crowdStill from './film/crowd.webp';
import kick from './film/kick.webm';
import kickStill from './film/kick.webp';
import late from './film/late.webm';
import lateStill from './film/late.webp';
import meet from './film/meet.webm';
import meetStill from './film/meet.webp';
import phone from './film/phone.webm';
import phoneStill from './film/phone.webp';
import six from './film/six.webm';
import sixStill from './film/six.webp';
import sneak from './film/sneak.webm';
import sneakStill from './film/sneak.webp';
import gate from './gate/front.webp';

// What happens inside each arch of the menu. All pictures are made from the game itself.
// Places are in a window of 360 x 640.

interface Figure {
  film: string;
  still: string;
  /** Left and bottom edge, height. */
  x: number;
  y: number;
  h: number;
  /** Goes round without a break; otherwise it begins again after a short rest. */
  loop?: boolean;
  /** Walks through the window behind the others. */
  passes?: boolean;
  /** Stands far away inside the window. */
  far?: boolean;
}
export interface Scene {
  back: string;
  figures: readonly Figure[];
  /** A ball that leaves the window: at the viewer, or high over the roof. */
  ball?: 'at-you' | 'away';
  /** The ground runs under the feet. */
  runs?: boolean;
  /** What else flies through the air. */
  air?: 'papers' | 'birds' | 'leaves';
  /** The whole arch feels this moment of the scene (ms). */
  hit?: number;
}

export const SCENES = {
  late: {
    back: lateBack,
    figures: [
      { film: late, still: lateStill, x: -34, y: 22, h: 440, loop: true },
    ],
    runs: true,
    air: 'papers',
  },
  arrive: {
    back: arriveBack,
    figures: [{ film: arrive, still: arriveStill, x: 62, y: 10, h: 500 }],
    air: 'birds',
  },
  meet: {
    back: meetBack,
    figures: [{ film: meet, still: meetStill, x: -20, y: 14, h: 470 }],
  },
  six: {
    back: readBack,
    figures: [
      { film: crowd, still: crowdStill, x: 60, y: 96, h: 190, far: true },
      { film: six, still: sixStill, x: -10, y: 8, h: 500 },
    ],
    ball: 'away',
    hit: 560,
  },
  kick: {
    back: playBack,
    figures: [{ film: kick, still: kickStill, x: 10, y: 14, h: 480 }],
    ball: 'at-you',
    hit: 800,
  },
  read: {
    back: meetBack,
    figures: [
      { film: phone, still: phoneStill, x: 70, y: 8, h: 500, loop: true },
    ],
    air: 'leaves',
  },
  guard: {
    back: lateBack,
    figures: [
      {
        film: sneak,
        still: sneakStill,
        x: 0,
        y: 46,
        h: 380,
        loop: true,
        passes: true,
      },
      { film: phone, still: phoneStill, x: 150, y: 6, h: 480, loop: true },
    ],
  },
} satisfies Record<string, Scene>;
export type SceneId = keyof typeof SCENES;

const warm: HTMLImageElement[] = [];
/** The pictures of the menu and the gate arrive while one looks at the first picture. */
export function fetchAhead() {
  if (warm.length) return;
  const all = Object.values<Scene>(SCENES).flatMap((scene) => [
    scene.back,
    ...scene.figures.map((figure) => figure.still),
  ]);
  for (const src of new Set([evening, ...all, gate])) {
    const image = new Image();
    image.src = src;
    // Ready to be drawn, not only here.
    void image.decode().catch(() => undefined);
    warm.push(image);
  }
}
