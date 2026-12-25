import { Vector3 } from 'three';
import type { Athlete, Motion } from '../sports/athlete';
import {
  ARMS_UP,
  BLOCK,
  BLOCK_LEFT,
  BREATHE,
  CLAPS,
  COME_ON,
  FADEAWAY,
  FIST,
  FLOATER,
  FLOATER_LEFT,
  HEAD_HANDS,
  HOW,
  JUMPER,
  LAYUP,
  LAYUP_LEFT,
  POINT,
  REBOUND,
  SHOE,
  SWEAT,
} from '../sports/motion-basketball';
import { clamp } from '../sports/stage';
import type { Outcome, ShotKind, Side, Zone } from './duel-rules';
import { BEST } from './duel-rules';
import { Hooper } from './hooper';

// One of the two in a duel: his body, what he is busy with, and his shot.

export interface Shot {
  kind: ShotKind;
  motion: Motion;
  /** The hand that lets it go. */
  hand: 0 | 1;
  /** Seconds since the button went down. */
  t: number;
  /** When it was let go (share of the bar); undefined while it is held. */
  at: number | undefined;
  /** The computer lets go here. */
  plan: number | undefined;
  metres: number;
  outside: boolean;
  zone: Zone;
  pressure: number;
  outcome: Outcome | undefined;
}

const JOY = [FIST, ARMS_UP, POINT, CLAPS] as const;
const SAD = [HEAD_HANDS, HOW, SWEAT] as const;
const FAIR = [CLAPS, BREATHE, SWEAT] as const;
const REST = [BREATHE, SHOE, SWEAT, COME_ON] as const;

export class Man {
  readonly h: Hooper;
  shot: Shot | undefined;
  /** Cannot do anything for this long (s): fooled, reached, landed. */
  stun = 0;
  /** Breath for a burst, 0..1. */
  wind = 1;
  /** Seconds until he may take or lose a ball again, and trick again. */
  shy = 0;
  calm = 0;
  /** Way of a layup: he runs there by himself. */
  readonly way = new Vector3();
  private last: Motion | undefined;

  constructor(
    readonly side: Side,
    readonly who: Athlete,
    private readonly random: () => number,
  ) {
    this.h = new Hooper(who);
  }

  get at() {
    return this.who.at;
  }
  get speed() {
    return Math.hypot(this.who.vx, this.who.vz);
  }
  /** At a jump for a shot of the other one: seconds into it, or undefined. */
  get blocks(): number | undefined {
    const { motion, t } = this.who;
    return motion === BLOCK || motion === BLOCK_LEFT ? t : undefined;
  }
  get rebounds(): number | undefined {
    return this.who.motion === REBOUND ? this.who.t : undefined;
  }
  /** Free to decide something. */
  get free() {
    return this.stun <= 0 && !this.shot && !this.who.busy;
  }

  reset() {
    this.shot = undefined;
    this.stun = this.shy = this.calm = 0;
    this.wind = 1;
    this.h.pose = 'free';
    this.h.cross = undefined;
    this.h.low = this.h.up = 0;
  }

  /** One of several motions, never the same twice. */
  private pick(list: readonly Motion[]): Motion {
    const open = list.filter((m) => m !== this.last);
    return (this.last =
      open[Math.floor(this.random() * open.length)] ?? list[0]!);
  }
  joy() {
    this.h.pose = 'free';
    this.h.act(this.pick(JOY));
  }
  sad() {
    this.h.pose = 'free';
    this.h.act(this.pick(SAD));
  }
  /** At the end the one who lost claps for the other, or gets his breath. */
  fair() {
    this.h.pose = 'free';
    this.h.act(this.pick(FAIR));
  }
  rest() {
    this.h.pose = 'free';
    this.h.act(this.pick(REST));
  }

  begin(
    kind: ShotKind,
    metres: number,
    outside: boolean,
    zone: Zone,
    pressure: number,
    plan?: number,
  ) {
    const left = this.h.side < 0;
    const motion = {
      jumper: JUMPER,
      fadeaway: FADEAWAY,
      layup: left ? LAYUP_LEFT : LAYUP,
      floater: left ? FLOATER_LEFT : FLOATER,
    }[kind];
    this.h.act(motion);
    this.h.pose = 'free';
    this.shot = {
      kind,
      motion,
      hand: left && kind !== 'jumper' && kind !== 'fadeaway' ? 0 : 1,
      t: 0,
      at: undefined,
      plan,
      metres,
      outside,
      zone,
      pressure,
      outcome: undefined,
    };
  }
  /** Seconds from the left to the right end of the bar. */
  get bar() {
    return this.shot ? this.shot.motion.contact / BEST : 1;
  }
  /** How much the ball lies in the one hand that lets it go. */
  get one() {
    const { shot, who } = this;
    return shot ? clamp((who.t - shot.motion.contact + 0.3) / 0.16, 0, 1) : 0;
  }

  update(dt: number) {
    this.stun = Math.max(0, this.stun - dt);
    this.shy = Math.max(0, this.shy - dt);
    this.calm = Math.max(0, this.calm - dt);
  }
}
