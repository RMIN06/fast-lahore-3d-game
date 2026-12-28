/**
 * Automatic picture quality. The game measures how long frames really take on
 * this computer and moves up or down one step at a time, so a weak laptop stays
 * smooth and a strong PC gets the full picture. Pure logic: no rendering here.
 */

export interface Quality {
  /** Render resolution as a share of CSS pixels (never above the screen's own). */
  scale: number;
  shadows: boolean;
  shadowMapSize: number;
  /** Sun shadows are redrawn every n-th frame; the world itself hardly moves. */
  shadowEvery: number;
  /** NPCs drawn at once (the simulation still runs up to 60 agents). */
  npcCap: number;
  /** Camera far plane while walking (m). */
  viewDistance: number;
  /** Plant density and detail distance, 0..1. */
  plants: number;
  /** Grass blades around the camera. */
  grass: number;
  /** Size of the pool reflection image, 0 = cheap sky reflection. */
  mirror: number;
  /** Bloom and film pass. */
  post: boolean;
  /** Light shafts, motion blur and soft backgrounds (src/realism/lens-pass.ts). */
  lens: boolean;
  /** Ambient occlusion in the corners. */
  ao: boolean;
  /** Anti-aliasing samples in the film pass. */
  msaa: number;
}

/** Cheapest first. Neighbours differ by roughly a quarter of the frame cost. */
export const STEPS: readonly Quality[] = [
  {
    scale: 0.6,
    shadows: false,
    shadowMapSize: 512,
    shadowEvery: 8,
    npcCap: 18,
    viewDistance: 260,
    plants: 0.35,
    grass: 0,
    mirror: 0,
    post: false,
    lens: false,
    ao: false,
    msaa: 0,
  },
  {
    scale: 0.75,
    shadows: true,
    shadowMapSize: 1024,
    shadowEvery: 6,
    npcCap: 24,
    viewDistance: 320,
    plants: 0.45,
    grass: 10_000,
    mirror: 0,
    post: false,
    lens: false,
    ao: false,
    msaa: 0,
  },
  {
    scale: 0.85,
    shadows: true,
    shadowMapSize: 1024,
    shadowEvery: 4,
    npcCap: 32,
    viewDistance: 420,
    plants: 0.6,
    grass: 22_000,
    mirror: 0,
    post: false,
    lens: false,
    ao: false,
    msaa: 0,
  },
  {
    scale: 1,
    shadows: true,
    shadowMapSize: 2048,
    shadowEvery: 3,
    npcCap: 40,
    viewDistance: 520,
    plants: 0.75,
    grass: 42_000,
    mirror: 0,
    post: false,
    lens: false,
    ao: false,
    msaa: 0,
  },
  {
    scale: 1,
    shadows: true,
    shadowMapSize: 2048,
    shadowEvery: 2,
    npcCap: 45,
    viewDistance: 600,
    plants: 0.85,
    grass: 70_000,
    mirror: 256,
    post: true,
    lens: false,
    ao: false,
    msaa: 2,
  },
  {
    scale: 1.25,
    shadows: true,
    shadowMapSize: 3072,
    shadowEvery: 2,
    npcCap: 52,
    viewDistance: 750,
    plants: 1,
    grass: 110_000,
    mirror: 512,
    post: true,
    lens: true,
    ao: false,
    msaa: 2,
  },
  {
    scale: 1.75,
    shadows: true,
    shadowMapSize: 4096,
    shadowEvery: 1,
    npcCap: 60,
    viewDistance: 900,
    plants: 1,
    grass: 180_000,
    mirror: 1024,
    post: true,
    lens: true,
    ao: true,
    msaa: 4,
  },
];

/** Below this strength of the main light (moon 0.55, rain 0.3, a clear noon 5.6) its shadows are faint. */
const FAINT_LIGHT = 1;

/**
 * Frames from one redraw of the shadows to the next. Between them only the shadows of people lag behind:
 * by moonlight or under rain clouds, and outside the windows of a room, nobody sees that.
 */
export const shadowFrames = (
  every: number,
  strength: number,
  inside: boolean,
): number => {
  if (inside) return every * 3;
  // Never more than 8: the shadow would fall too far behind a walking person.
  return strength < FAINT_LIGHT
    ? Math.max(every, Math.min(8, every * 2))
    : every;
};

/** Fixed steps behind the choices a player can make. */
export const FIXED = {
  smooth: 0,
  low: 1,
  medium: 3,
  high: 5,
  ultra: 6,
} as const;

/** What the player reads for each step, cheapest first. */
export const STEP_NAMES = [
  'Smooth',
  'Low',
  'Low plus',
  'Medium',
  'Medium plus',
  'High',
  'Ultra',
] as const;

export const clampStep = (step: number) =>
  Math.max(0, Math.min(STEPS.length - 1, Math.round(step)));

/** First guess from the graphics chip's name; measuring corrects it within seconds. */
export function guessStep(gpu: string): number {
  const name = gpu.toLowerCase();
  if (/swiftshader|llvmpipe|software|basic render|warp/.test(name)) return 0;
  if (/rtx (4|5)0[789]0|rx (7[89]|90)00|m[3-9] (max|ultra)/.test(name))
    return 6;
  if (/rtx|rx [5-9]\d00|gtx 1[06][678]0|arc a7|apple m\d/.test(name)) return 5;
  if (/gtx|geforce mx[3-5]|quadro|arc/.test(name)) return 4;
  if (/iris|vega|radeon.*graphics|adreno/.test(name)) return 2;
  if (/hd graphics|uhd/.test(name)) return 1;
  return 2;
}

const WINDOW_MS = 1500;
/** Frame rates Automatic can aim for. */
export const TARGETS = [30, 45, 60] as const;
export type TargetFps = (typeof TARGETS)[number];
/**
 * Frame times (ms) per target. A median over `slow` steps down, over `rough`
 * two steps at once; steady frames at or under `fast` may try a better picture.
 */
export const PACE: Record<
  TargetFps,
  { fast: number; slow: number; rough: number }
> = {
  60: { fast: 18, slow: 24, rough: 40 },
  45: { fast: 20, slow: 28, rough: 46 },
  30: { fast: 26, slow: 38, rough: 60 },
};
/** A slow spell has to last this many windows: other programs cause short ones. */
const SLOW_WINDOWS = 2;
const CALM_MS = 7000;
const SETTLE_MS = 1200;

export interface GovernorOptions {
  step: number;
  /** Highest step this computer already failed at (remembered between visits). */
  ceiling?: number;
  target?: TargetFps;
}

/**
 * Feed it every frame's duration. `sample` answers with the new step when it
 * changes. A step that proved too slow is not tried again for a while, and the
 * wait doubles each time, so the picture never flickers between two settings.
 */
export class QualityGovernor {
  step: number;
  ceiling: number;
  private frames: number[] = [];
  private spent = 0;
  private settle = SETTLE_MS;
  private calm = 0;
  /** A film runs: a better picture has to wait, its shaders would stop it for seconds. */
  held = false;
  private stuck = 0;
  private tried = 0;
  private wait = 60_000;
  private sinceFail = 0;
  private slowWindows = 0;
  private target: TargetFps;

  constructor({ step, ceiling = STEPS.length, target = 60 }: GovernorOptions) {
    this.target = target;
    this.step = clampStep(step);
    this.ceiling = Math.max(1, ceiling);
  }

  /** Aim for another frame rate; steps that were too slow before may fit now. */
  aim(target: TargetFps): void {
    if (target === this.target) return;
    if (target < this.target) this.ceiling = STEPS.length;
    this.target = target;
    this.pause();
  }

  /** Ignore frames for a moment (loading, a menu, a hidden tab). */
  pause(ms = SETTLE_MS): void {
    this.settle = Math.max(this.settle, ms);
    this.frames.length = 0;
    this.spent = 0;
    this.slowWindows = 0;
    this.stuck = 0;
  }

  sample(ms: number): number | undefined {
    this.sinceFail += ms;
    if (this.settle > 0) {
      this.settle -= ms;
      return undefined;
    }
    // One long frame is loading or another program; several in a row are not.
    if (ms > 250) {
      this.stuck += 1;
      if (this.stuck < 4 || this.step === 0) return undefined;
      this.stuck = 0;
      return this.move(this.step - 2);
    }
    this.stuck = 0;
    this.frames.push(ms);
    this.spent += ms;
    if (this.spent < WINDOW_MS || this.frames.length < 12) return undefined;
    const sorted = this.frames.sort((a, b) => a - b);
    const median = sorted[sorted.length >> 1]!;
    const late = sorted[Math.floor(sorted.length * 0.9)]!;
    const span = this.spent;
    this.frames = [];
    this.spent = 0;

    const pace = PACE[this.target];
    const rough = median > pace.rough;
    this.slowWindows = median > pace.slow ? this.slowWindows + 1 : 0;
    if (this.step > 0 && (rough || this.slowWindows >= SLOW_WINDOWS)) {
      if (this.tried === this.step) {
        this.ceiling = this.step;
        this.sinceFail = 0;
        this.wait *= 2;
      }
      return this.move(this.step - (rough ? 2 : 1));
    }
    this.calm = median <= pace.fast && late <= pace.slow ? this.calm + span : 0;
    if (this.sinceFail > this.wait && this.ceiling < STEPS.length)
      this.ceiling += 1;
    if (
      !this.held &&
      this.calm >= CALM_MS &&
      this.step < STEPS.length - 1 &&
      this.step + 1 < this.ceiling
    ) {
      this.tried = this.step + 1;
      return this.move(this.step + 1);
    }
    return undefined;
  }

  private move(to: number): number {
    this.step = clampStep(to);
    this.calm = 0;
    this.slowWindows = 0;
    this.settle = SETTLE_MS;
    return this.step;
  }
}

/** v2: notes from v1 could hold a covered window's frame times. */
export const QUALITY_KEY = 'fast-lahore.quality.v2';
interface Remembered {
  gpu: string;
  step: number;
  ceiling: number;
}

/** Last good step for this graphics chip, or a guess on the first visit. */
export function startingPoint(
  gpu: string,
  stored: string | null,
): GovernorOptions {
  try {
    const data = JSON.parse(stored ?? 'null') as Partial<Remembered> | null;
    if (
      data?.gpu === gpu &&
      Number.isInteger(data.step) &&
      Number.isInteger(data.ceiling)
    )
      return { step: clampStep(data.step!), ceiling: data.ceiling! };
  } catch {
    // Damaged note: measure again.
  }
  return { step: guessStep(gpu) };
}

export const remember = (gpu: string, g: QualityGovernor): string =>
  JSON.stringify({
    gpu,
    step: g.step,
    ceiling: g.ceiling,
  } satisfies Remembered);

/** Frames per second in plain words, with what to do about it. */
export function advice(fps: number, automatic: boolean): string {
  if (fps < 25)
    return automatic
      ? 'Slow. Automatic is lowering the picture.'
      : 'Slow. Choose a lower picture, or Automatic.';
  if (fps < 45)
    return automatic
      ? 'Playable. Automatic keeps looking for the best balance.'
      : 'Playable. A lower picture would feel smoother.';
  return automatic
    ? 'Smooth. Automatic tries a better picture when there is room.'
    : 'Smooth. You can try a better picture.';
}
