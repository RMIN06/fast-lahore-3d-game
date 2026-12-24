import type { LineKind } from './data';
import { poseOf } from './formation';
import type { Pose } from '../systems/photo-choices';

// The course of a group photo, without pictures or bodies: who is asked what,
// the countdown, one picture after the other, looking at them, goodbye.

export type Phase =
  /** They chat, one of them asks the player. */
  | 'waiting'
  /** Everybody goes to their place. */
  | 'gather'
  /** In place: the shutter starts the countdown. */
  | 'ready'
  | 'count'
  /** Laughing after a picture. */
  | 'after'
  /** All look at the picture; the player chooses what comes next. */
  | 'look'
  /** Thanks, and back to their talk. */
  | 'bye';
/** Who holds the phone: the player, a friend while the player stands in the group, or a selfie. */
export type Way = 'camera' | 'swap' | 'selfie';
export type Choice = Way | 'bye';

export type FlowEvent =
  | { kind: 'say'; line: LineKind }
  | { kind: 'phase'; phase: Phase; way: Way }
  /** A number of the countdown begins. */
  | { kind: 'tick'; left: number }
  | { kind: 'shot'; way: Way };

/** One second for each number. */
export const COUNT = 3;
/** Nobody is hurried, and nobody is waited for longer than this (s); between two pictures it goes fast. */
const GATHER = { least: 2.4, next: 0.6, most: 14 };
const AFTER = 2.6,
  BYE = 4.5;
/** A second asking is a new line only after this (s). */
const WAIT_LINE = 2.5;

export class PhotoFlow {
  phase: Phase = 'waiting';
  way: Way = 'camera';
  /** Seconds in this phase. */
  t = 0;
  /** Pictures of this meeting, all ways. */
  pictures = 0;
  /** They stand there already, only the pose is another. */
  private again = false;
  private waitLine = -Infinity;
  private clock = 0;
  private readonly out: FlowEvent[] = [];

  /** Until everybody has laughed it is still the pose of the picture just taken. */
  get pose(): Pose {
    return poseOf(this.pictures - (this.phase === 'after' ? 1 : 0));
  }
  /** The number on the screen, 0 outside the countdown. */
  get number(): number {
    return this.phase === 'count' ? Math.max(1, COUNT - Math.floor(this.t)) : 0;
  }
  /** Is a picture being made: may the phone be used? */
  get shooting(): boolean {
    return ['gather', 'ready', 'count', 'after'].includes(this.phase);
  }

  /** Around the moment of the picture nobody blinks. */
  get eyesOpen(): boolean {
    return (
      (this.phase === 'count' && this.t > COUNT - 0.6) ||
      (this.phase === 'after' && this.t < 0.6)
    );
  }

  /** What has happened since the last call. */
  take(): FlowEvent[] {
    return this.out.splice(0);
  }

  private go(phase: Phase) {
    this.phase = phase;
    this.t = 0;
    this.out.push({ kind: 'phase', phase, way: this.way });
  }
  private say(line: LineKind) {
    this.out.push({ kind: 'say', line });
  }

  /** E at the one who asks. */
  accept(): boolean {
    if (this.phase !== 'waiting') return false;
    this.way = 'camera';
    this.pictures = 0;
    this.again = false;
    this.go('gather');
    this.say('gather');
    return true;
  }

  /** The shutter. */
  press(): void {
    if (this.phase === 'ready') {
      this.go('count');
      this.out.push({ kind: 'tick', left: COUNT });
    } else if (
      this.phase === 'gather' &&
      this.clock - this.waitLine > WAIT_LINE
    ) {
      this.waitLine = this.clock;
      this.say('wait');
    }
  }

  /** Enough pictures; `now`: the phone was put away, even during the countdown. */
  finish(now = false): void {
    if (!this.shooting || (this.phase === 'count' && !now)) return;
    if (this.pictures > 0) {
      this.go('look');
      this.say('look');
    } else {
      this.say('none');
      this.go('bye');
    }
  }

  choose(choice: Choice): void {
    if (this.phase !== 'look') return;
    if (choice === 'bye') {
      this.say('thanks');
      this.go('bye');
      return;
    }
    this.way = choice;
    this.again = false;
    this.go('gather');
    this.say(
      choice === 'swap' ? 'join' : choice === 'selfie' ? 'selfie' : 'gather',
    );
  }

  /** Other places or poses were chosen: everybody moves before the next picture. */
  rearrange(): void {
    if (this.phase !== 'gather' && this.phase !== 'ready') return;
    this.again = true;
    this.go('gather');
  }

  /** The player has gone away, or a game has begun. */
  leave(): void {
    if (this.phase !== 'waiting') this.go('waiting');
  }

  /** `settled`: everybody stands in their place. */
  step(dt: number, settled: boolean): void {
    const before = this.t;
    this.t += dt;
    this.clock += dt;
    switch (this.phase) {
      case 'gather':
        if (
          (settled && this.t >= (this.again ? GATHER.next : GATHER.least)) ||
          this.t >= GATHER.most
        )
          this.go('ready');
        return;
      case 'count':
        for (let n = Math.floor(before) + 1; n <= this.t && n < COUNT; n += 1)
          this.out.push({ kind: 'tick', left: COUNT - n });
        if (this.t < COUNT) return;
        this.pictures += 1;
        this.out.push({ kind: 'shot', way: this.way });
        this.go('after');
        return;
      case 'after':
        if (this.t < AFTER) return;
        // A friend who took the picture gives the phone back.
        if (this.way === 'swap') this.finish();
        else {
          this.again = true;
          this.go('gather');
          this.say('again');
        }
        return;
      case 'bye':
        if (this.t >= BYE) this.go('waiting');
        return;
      default:
    }
  }
}
