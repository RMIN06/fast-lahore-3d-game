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
    grass: 7_000,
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
    grass: 16_000,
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
    grass: 31_000,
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
    grass: 50_000,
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
    grass: 85_000,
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
    grass: 140_000,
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

/**
 * The best step Automatic may try on this chip. The film pass from "Medium plus" on
 * needs a second version of every shader, and drawing into it costs a small chip that
 * shares its memory with the processor more than it has: a try only brings a stop.
 */
export const bestStep = (gpu: string): number =>
  /iris|uhd|hd graphics|vega|radeon\(tm\) graphics|adreno|swiftshader|llvmpipe/i.test(
    gpu,
  )
    ? STEPS.findIndex((s) => s.post) - 1
    : STEPS.length - 1;

const WINDOW_MS = 1500;
/** Frame rates Automatic can aim for. */
export const TARGETS = [30, 45, 60] as const;
export type TargetFps = (typeof TARGETS)[number];
/**
 * Frame times (ms) per target. Over `late` the same picture is drawn with fewer
 * pixels, over `slow` even then it goes a step down, over `rough` two steps at
 * once; steady frames at or under `fast` may try a better picture.
 */
export const PACE: Record<
  TargetFps,
  { fast: number; late: number; slow: number; rough: number }
> = {
  60: { fast: 17.4, late: 17.4, slow: 24, rough: 40 },
  45: { fast: 20, late: 23.5, slow: 28, rough: 46 },
  30: { fast: 26, late: 35, slow: 38, rough: 60 },
};
/** Fine steps inside each step: the resolution alone, as shares of its `scale`. */
export const SHARES = [1, 0.9, 0.8, 0.72] as const;
/** Fewer pixels have to bring at least this much, or the processor is the limit. */
const GAIN = 0.96;
/** Part of the picture time that does not depend on the pixels, a guess. */
const OTHER = 0.15;
/** Calm time before more pixels are tried; doubled after each try that failed. */
const SHARE_CALM_MS = 20_000;
const SHARE_WAIT_MOST = 320_000;
/** So long fewer pixels are not tried again where they brought nothing. */
const NO_GAIN_MS = 120_000;
/** A better step that is late within this time was too much. */
const TRIAL_MS = 20_000;

/**
 * How long a picture takes, from sorted frame times. The middle one alone is not
 * enough: a screen shows a picture of 20 ms after 16.7 or after 33.3 ms, and the
 * middle of those is still 16.7. So the mean counts too, without the longest few.
 */
export function pictureTime(sorted: readonly number[]): number {
  const count = Math.ceil(sorted.length * 0.97);
  let sum = 0;
  for (let i = 0; i < count; i += 1) sum += sorted[i]!;
  return Math.max(sorted[sorted.length >> 1]!, sum / count);
}
/** A slow spell has to last this many windows: other programs cause short ones. */
const SLOW_WINDOWS = 2;
/** A little late is no hurry: a short spell of another program lies in two windows. */
const LATE_WINDOWS = 3;
const CALM_MS = 7000;
const SETTLE_MS = 1200;

export interface GovernorOptions {
  step: number;
  /** Highest step this computer already failed at (remembered between visits). */
  ceiling?: number;
  /** Highest step that is ever tried here, see `bestStep`. */
  most?: number;
  target?: TargetFps;
}

/**
 * Feed it every frame's duration. `sample` answers with the new step when it
 * changes. A step that proved too slow is not tried again for a while, and the
 * wait doubles each time, so the picture never flickers between two settings.
 * Between two steps `share` changes the resolution alone, by the same rules.
 */
export class QualityGovernor {
  step: number;
  /** Place in SHARES; the driver looks at it after every sample. */
  share = 0;
  /** Off when the player chose the sharpness: then only steps change. */
  fine = true;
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
  private lateWindows = 0;
  /** Since the last step or share (ms). */
  private since = 0;
  /** Picture time and share before pixels were taken away, until it is known what that brought. */
  private before: { time: number; share: number } | undefined;
  private noGain = 0;
  private noGainWait = NO_GAIN_MS;
  /** Share that was tried upwards and has not proved itself yet. */
  private sharpTry = -1;
  private shareWait = SHARE_CALM_MS;
  private shareCalm = 0;
  private target: TargetFps;

  private readonly most: number;

  constructor({
    step,
    ceiling = STEPS.length,
    most = STEPS.length - 1,
    target = 60,
  }: GovernorOptions) {
    this.target = target;
    this.most = most;
    this.step = Math.min(most, clampStep(step));
    this.ceiling = Math.max(1, ceiling);
  }

  /** Aim for another frame rate; steps that were too slow before may fit now. */
  aim(target: TargetFps): void {
    if (target === this.target) return;
    if (target < this.target) {
      this.ceiling = STEPS.length;
      this.share = 0;
    }
    this.noGain = 0;
    this.shareWait = SHARE_CALM_MS;
    this.target = target;
    this.pause();
  }

  /** Ignore frames for a moment (loading, a menu, a hidden tab). */
  pause(ms = SETTLE_MS): void {
    this.settle = Math.max(this.settle, ms);
    this.frames.length = 0;
    this.spent = 0;
    this.slowWindows = 0;
    this.lateWindows = 0;
    this.stuck = 0;
    // Another place or view: what was measured before says nothing about it.
    this.before = undefined;
  }

  sample(ms: number): number | undefined {
    this.sinceFail += ms;
    this.since += ms;
    this.noGain -= ms;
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
    const time = pictureTime(sorted);
    const last = sorted[Math.floor(sorted.length * 0.9)]!;
    const span = this.spent;
    this.frames = [];
    this.spent = 0;

    const pace = PACE[this.target];
    const rough = time > pace.rough;
    this.slowWindows = time > pace.slow ? this.slowWindows + 1 : 0;
    this.lateWindows = time > pace.late ? this.lateWindows + 1 : 0;
    const calm = time <= pace.fast && last <= pace.slow;
    this.calm = calm ? this.calm + span : 0;
    this.shareCalm = calm ? this.shareCalm + span : 0;

    if (this.before) {
      const { time: was, share } = this.before;
      this.before = undefined;
      if (time > pace.fast && time > was * GAIN) {
        // The processor is the limit: a soft picture would be for nothing.
        this.noGain = this.noGainWait;
        this.noGainWait = Math.min(this.noGainWait * 2, 4 * NO_GAIN_MS);
        this.setShare(share);
        return was > pace.slow && this.step > 0
          ? this.move(this.step - 1)
          : undefined;
      }
      this.noGainWait = NO_GAIN_MS;
    }

    const trial = this.tried === this.step && this.since < TRIAL_MS;
    if (
      !rough &&
      (this.lateWindows >= LATE_WINDOWS || this.slowWindows >= SLOW_WINDOWS)
    ) {
      if (trial && this.step > 0) return this.fail(1);
      if (this.fine && this.noGain <= 0 && this.share < SHARES.length - 1) {
        if (this.sharpTry === this.share) {
          this.shareWait = Math.min(this.shareWait * 2, SHARE_WAIT_MOST);
          this.sharpTry = -1;
        }
        this.before = { time, share: this.share };
        this.setShare(this.enough(time));
        return undefined;
      }
    }
    if (this.step > 0 && (rough || this.slowWindows >= SLOW_WINDOWS)) {
      if (this.tried === this.step) return this.fail(rough ? 2 : 1);
      return this.move(this.step - (rough ? 2 : 1));
    }
    if (this.sinceFail > this.wait && this.ceiling < STEPS.length)
      this.ceiling += 1;
    // It held: the next try need not wait longer than the first.
    if (this.sharpTry === this.share && this.shareCalm >= SHARE_CALM_MS) {
      this.sharpTry = -1;
      this.shareWait = SHARE_CALM_MS;
    }
    if (this.held) return undefined;
    if (this.share > 0) {
      if (this.shareCalm >= this.shareWait) {
        this.setShare(this.share - 1);
        this.sharpTry = this.share;
      }
      return undefined;
    }
    if (
      this.calm >= CALM_MS &&
      this.step < this.most &&
      this.step + 1 < this.ceiling
    ) {
      this.tried = this.step + 1;
      return this.move(this.step + 1);
    }
    return undefined;
  }

  /** The step that was tried is too much: back, and not again for a while. */
  private fail(down: number): number {
    this.ceiling = this.step;
    this.sinceFail = 0;
    this.wait *= 2;
    return this.move(this.step - down);
  }

  /**
   * The first share that should be fast enough. In one go, because each change
   * makes the chip finish its work first, and that is one late picture.
   */
  private enough(time: number): number {
    const all = SHARES[this.share]! ** 2;
    const to = SHARES.findIndex(
      (s, i) =>
        i > this.share &&
        time * (OTHER + (1 - OTHER) * (s ** 2 / all)) < 970 / this.target,
    );
    return to < 0 ? SHARES.length - 1 : to;
  }

  private setShare(to: number): void {
    this.share = Math.min(SHARES.length - 1, to);
    this.quiet();
  }

  private move(to: number): number {
    this.step = clampStep(to);
    this.share = 0;
    this.sharpTry = -1;
    this.before = undefined;
    this.quiet();
    return this.step;
  }

  /** After every change: measure from the beginning. */
  private quiet(): void {
    this.calm = 0;
    this.shareCalm = 0;
    this.slowWindows = 0;
    this.lateWindows = 0;
    this.since = 0;
    this.settle = SETTLE_MS;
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
