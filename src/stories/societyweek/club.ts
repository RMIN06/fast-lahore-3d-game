import type { Vector3 } from 'three';
import type { MiniGameHud, Vec3, WorldHud } from '../../minigames/types';
import type { ActName } from '../../realism/acts';
import { reward } from '../../state/conduct-store';
import type { Actor } from '../kit/cast';
import { clearNear } from '../kit/ground';
import { beside } from '../kit/props';
import type { Script, Stage } from '../kit/stage';

// What the three games of society week share: people who react, words in the
// middle of the screen, a frame of its own for the scene, and the reward.

/** One of the three games, as the session sees it. */
export interface Club {
  play_(): Script;
  /** The card or the Esc menu is open. */
  hold(): void;
  /** The game goes on. */
  go?(): void;
  score(): string;
  status(): string;
  help: string;
  /** What works now. */
  keys(): NonNullable<MiniGameHud['keys']>;
  world(): WorldHud;
}

interface Doing {
  who: Actor;
  act: ActName;
  wait: number;
  left: number;
}

/** People do something for a while and then go back to standing or sitting. */
export class Acting {
  private readonly now: Doing[] = [];
  constructor(s: Stage) {
    s.each((dt) => this.update(dt));
  }
  play(who: Actor, act: ActName, seconds: number, wait = 0): void {
    const old = this.now.find((d) => d.who === who);
    if (old) Object.assign(old, { act, wait, left: seconds });
    else this.now.push({ who, act, wait, left: seconds });
  }
  busy(who: Actor): boolean {
    return this.now.some((d) => d.who === who);
  }
  private update(dt: number) {
    for (let i = this.now.length - 1; i >= 0; i -= 1) {
      const d = this.now[i]!;
      if ((d.wait -= dt) > 0) continue;
      d.who.motion.act = d.act;
      if ((d.left -= dt) > 0 && !d.who.walking) continue;
      d.who.motion.act = undefined;
      this.now.splice(i, 1);
    }
  }
}

export type Tone = 'good' | 'bad' | 'plain';
/** A word in the middle of the screen for a moment. */
export class Words {
  now: { text: string; tone: Tone; key: number } | undefined;
  private left = 0;
  private count = 0;
  constructor(s: Stage) {
    s.each((dt) => {
      if (this.now && (this.left -= dt) <= 0) this.now = undefined;
    });
  }
  say(text: string, tone: Tone = 'plain', seconds = 1.6): void {
    this.now = { text, tone, key: ++this.count };
    this.left = seconds;
  }
}

/** The scene's own frame: x to the right, z backwards, from `at` looking `yaw`. */
export class Frame {
  constructor(
    readonly at: Vec3,
    readonly yaw: number,
  ) {}
  world(x: number, y: number, z: number): Vec3 {
    return beside(this.at, this.yaw, x, -z, y);
  }
  /** A free place near a point of the frame, for a pair of feet. */
  free(x: number, z: number, to = 1.4): Vec3 {
    const p = this.world(x, 0, z);
    return clearNear(p, { to, open: false }) ?? p;
  }
}

/** Turns the view so that what it looked at stands beside the start card. */
export function aside(eye: Vector3, look: Vector3, angle: number): void {
  const x = look.x - eye.x,
    z = look.z - eye.z,
    c = Math.cos(angle),
    n = Math.sin(angle);
  look.x = eye.x + c * x + n * z;
  look.z = eye.z - n * x + c * z;
}

export const missionDone = (): void =>
  reward({
    mission: 'societyweek',
    points: 10,
    bombs: 1,
    text: 'Mission done: +1 bomb',
  });
