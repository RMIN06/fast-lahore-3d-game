import { Vector3 } from 'three';
import type { Athlete } from '../sports/athlete';
import { FUTSAL_READY } from '../sports/motion';
import { CLAP } from '../sports/motion-cricket';
import * as F from '../sports/motion-futsal';
import { Stage, clamp } from '../sports/stage';
import type { Pitch } from './pitch';
import { COVER } from '../sports/replay';
import type { MatchTape } from './replay';

// After a goal: the scorer runs away with his friends behind him, the others
// hang their heads, then the goal is shown once more from beside the net.

/** Seconds of joy, and of the goal shown again. */
export const JOY = 2.6,
  AGAIN = 2.6;
/** The replay: from so long before the end, so slowly. */
const FROM = 2,
  SLOW = 0.68;
/** The ball is seen in the net first. */
const NET = 0.55;

export interface Guest {
  who: Athlete;
  happy: boolean;
  /** Men hug men; everybody else claps. */
  man: boolean;
  keeper: boolean;
}

const p = new Vector3();

export class Party {
  t = 0;
  /** The second part has begun. */
  again = false;
  private ready = false;
  private readonly done = new Set<Guest>();
  private readonly target = new Vector3();
  private readonly cam = new Vector3();
  private readonly eye = new Vector3();
  private side: number;
  private readonly hero: Guest;
  private hugged = false;

  constructor(
    private readonly stage: Stage,
    private readonly pitch: Pitch,
    private readonly replay: MatchTape,
    private readonly moves: F.Variants,
    private readonly guests: readonly Guest[],
    hero: Guest,
    private readonly passer: Athlete | undefined,
    /** The goal the ball is in. */
    private readonly end: 1 | -1,
    private readonly ball: { x: number; y: number; z: number },
    /**
     * Alone: begins the slow replay (sports/replay.ts), false when there is none.
     * In a room everybody sees the short repeat of this file.
     */
    private readonly show?: () => boolean,
  ) {
    this.hero = hero;
    const { at } = hero.who;
    const a = stage.a(at.x, at.z),
      b = stage.b(at.x, at.z);
    // From the side on which he was not: his face is seen.
    this.side = b > 0 ? -1 : 1;
    // Away from the goal and towards a side line, with room for the camera.
    const { half } = pitch;
    const out = Math.sign(b) || 1;
    stage.p(
      clamp(a - end * 3.2, -half + 5, half - 5),
      clamp(b + out * 1.6, -pitch.lines.side + 2.4, pitch.lines.side - 2.4),
      0,
      this.target,
    );
    for (const g of guests) g.who.stand(FUTSAL_READY);
  }

  /** Between the goal in the net and the first run. */
  get live() {
    return !this.again && this.t < NET;
  }
  get over() {
    return this.again && this.t > AGAIN;
  }

  update(dt: number, skip: boolean) {
    this.t += dt;
    if (!this.again) {
      this.joy(dt);
      if (skip && this.t > 0.4) this.t = Math.max(this.t, JOY);
      if (this.show) {
        // The band slides over the joy, which goes on until it covers all.
        if (this.t < JOY - COVER || this.show()) return;
        this.again = true;
        this.t = AGAIN + 1;
        return;
      }
      if (this.t < JOY) return;
      this.again = true;
      this.t = 0;
      this.ready = false;
      // Hardly anything to show: a goal straight from the kick-off.
      if (this.replay.seconds < 0.8) this.t = AGAIN + 1;
      else this.clear();
      return;
    }
    if (skip) this.t = AGAIN + 1;
    const from = Math.min(FROM, this.replay.seconds);
    this.replay.ago(Math.max(0, from - this.t * SLOW));
  }

  /** The repeat is seen from the post at which no keeper lies or stands. */
  private clear() {
    this.replay.ago(0);
    this.side = this.freeSide;
  }
  /** The post at which no keeper lies or stands: −1 or 1. */
  get freeSide(): 1 | -1 {
    const { stage, pitch, end } = this;
    let side: 1 | -1 = this.side > 0 ? 1 : -1;
    for (const { who, keeper } of this.guests) {
      if (!keeper) continue;
      const { x, z } = who.root.position;
      const b = stage.b(x, z);
      if (end * stage.a(x, z) > pitch.half - 6 && Math.abs(b) > 0.4)
        side = b > 0 ? -1 : 1;
    }
    return side;
  }

  private joy(dt: number) {
    const { hero, target } = this;
    const away = (x: number, z: number, who: Athlete) =>
      Math.atan2(-(x - who.at.x), -(z - who.at.z));
    for (const g of this.guests) {
      const { who } = g;
      if (g === hero) {
        const left = Math.hypot(target.x - who.at.x, target.z - who.at.z);
        if (this.t < 0.2) who.push(dt, 0, 0, 6);
        else if (!this.done.has(g)) {
          who.stand(F.ARMS_WIDE);
          who.go(dt, target.x, target.z, 5, 16);
          who.face(dt, away(target.x, target.z, who), 9);
          if (left < 1.1 || this.t > 1.35) {
            this.done.add(g);
            who.stand(FUTSAL_READY);
            who.play(
              this.moves.pick(
                'party',
                g.man
                  ? [F.KNEE_SLIDE, F.LEAP, F.POINT_PASSER, F.KEEPER_FIST]
                  : [F.LEAP, F.POINT_PASSER],
              ),
            );
          }
        } else {
          // On the knees he slides on for a while.
          who.push(dt, 0, 0, who.motion === F.KNEE_SLIDE ? 3.4 : 12);
          const { passer } = this;
          if (who.motion === F.POINT_PASSER && passer)
            who.face(dt, away(passer.at.x, passer.at.z, who), 6);
          else if (who.motion !== F.KNEE_SLIDE)
            who.face(dt, away(this.cam.x, this.cam.z, who), 5);
        }
        who.look.copy(this.ready ? this.cam : this.ball);
        continue;
      }
      who.look.set(hero.who.at.x, hero.who.at.y + 1.4, hero.who.at.z);
      if (g.happy && !g.keeper) {
        const d = Math.hypot(
          hero.who.at.x - who.at.x,
          hero.who.at.z - who.at.z,
        );
        const near = 1.15 + (this.hugged ? 0.35 : 0);
        if (d > near && !who.busy) {
          who.go(
            dt,
            hero.who.at.x - ((hero.who.at.x - who.at.x) / d) * near * 0.95,
            hero.who.at.z - ((hero.who.at.z - who.at.z) / d) * near * 0.95,
            this.t < 0.3 ? 0 : 4.7,
          );
        } else who.push(dt, 0, 0, 14);
        who.face(dt, away(hero.who.at.x, hero.who.at.z, who), 8);
        if (this.t > 0.9 && d < near + 0.3 && !this.done.has(g)) {
          this.done.add(g);
          const hug =
            !this.hugged &&
            g.man &&
            hero.man &&
            hero.who.motion !== F.KNEE_SLIDE;
          if (hug) this.hugged = true;
          who.play(hug ? F.HUG : CLAP);
        }
        continue;
      }
      // The others leave him alone, and the picture free.
      const dx = who.at.x - hero.who.at.x,
        dz = who.at.z - hero.who.at.z,
        gap = Math.hypot(dx, dz) || 1;
      const off = !g.happy && gap < 3.2 && this.t > 0.3 ? 2.2 : 0;
      who.push(dt, (dx / gap) * off, (dz / gap) * off, 7);
      if (off) who.face(dt, Math.atan2(-dx, -dz), 6);
      const wait = 0.25 + (this.guests.indexOf(g) % 4) * 0.22;
      if (this.t < wait || who.busy || this.done.has(g)) continue;
      this.done.add(g);
      who.play(
        g.happy
          ? F.KEEPER_FIST
          : this.moves.pick('sad', [
              F.HANDS_ON_HEAD,
              F.HANDS_ON_HIPS,
              F.WAVE_OFF,
            ]),
      );
    }
  }

  /** True: jump to the new view instead of gliding. */
  view(at: Vector3, look: Vector3): boolean {
    const { stage, pitch, hero, ball, end } = this;
    const cut = !this.ready;
    this.ready = true;
    if (this.again) {
      // Beside the net, low, with the shot coming at the camera.
      stage.p(
        end * (pitch.half - 0.9),
        this.side * (pitch.lines.post + 2.1),
        1.7,
        at,
      );
      if (cut) this.eye.copy(ball);
      stage.p(end * (pitch.half - 4.5), 0, 0.7, look);
      look.lerp(p.set(ball.x, ball.y, ball.z), 0.45);
      return cut;
    }
    // In front of the place he runs to.
    const { target } = this;
    if (cut) {
      const { at: from } = hero.who;
      const dx = target.x - from.x,
        dz = target.z - from.z,
        d = Math.hypot(dx, dz) || 1;
      this.cam.set(
        target.x + (dx / d) * 3.9 - (dz / d) * 0.8,
        stage.court.y + 1.35,
        target.z + (dz / d) * 3.9 + (dx / d) * 0.8,
      );
      pitch.keepInside(this.cam, 0.4);
      this.cam.y = stage.court.y + 1.35;
    }
    at.copy(this.cam);
    look.set(hero.who.at.x, stage.court.y + 1, hero.who.at.z);
    return cut;
  }
}
