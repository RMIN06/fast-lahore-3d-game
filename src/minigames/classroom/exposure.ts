import { within } from './cunning';
import type { Range } from './cunning';

// What gives the player of "Don't get caught" away besides the teacher's eyes:
// the light of the phone, the noise of a wrong key, and the class
// representative, who turns round now and then and tells. Pure logic.

/** From here on the light is seen on the wall, and somebody whispers. */
export const BRIGHT = 0.62;
/** Seconds hidden until a full light is gone. */
const DIMS = 2.4;
/** What a wrong arrow costs, and how fast it is forgotten (per s). */
const CLATTER = 0.6,
  FORGOTTEN = 0.03;

export class Exposure {
  /** How bright the phone makes the desk, 0..1. */
  light = 0;
  noise = 0;
  private warned = false;

  /** `seconds` the phone may be out without a break. */
  constructor(private readonly seconds: number) {}

  /** 'whisper' once when it gets bright; 'light' when the teacher sees it. */
  update(dt: number, out: boolean): 'whisper' | 'light' | undefined {
    this.noise = Math.max(0, this.noise - FORGOTTEN * dt);
    if (!out) {
      this.light = Math.max(0, this.light - dt / DIMS);
      if (this.light < BRIGHT * 0.7) this.warned = false;
      return undefined;
    }
    this.light += dt / this.seconds;
    if (this.light >= 1) {
      this.light = 0.4;
      return 'light';
    }
    if (this.warned || this.light < BRIGHT) return undefined;
    this.warned = true;
    return 'whisper';
  }

  /** A wrong key buzzes. True: the teacher has heard it. */
  clatter(): boolean {
    this.noise += CLATTER;
    if (this.noise < 1) return false;
    this.noise = 0.3;
    return true;
  }
}

/** The chair creaks for so long before the head comes round (s). */
export const CREAK = 0.6;
/** Seconds of a phone in full view until it is told. */
const TELLS = 0.5;

/** The class representative: a second pair of eyes with a time of its own. */
export class Watcher {
  state: 'calm' | 'creak' | 'round' = 'calm';
  /** How sure the CR is, 0..1. */
  sure = 0;
  private left: number;

  constructor(
    private readonly every: Range,
    private readonly stay: Range,
    private readonly random: () => number,
  ) {
    this.left = 6 + within(every, random);
  }

  /** `free`: the teacher writes; nobody turns round under the eyes of a teacher. */
  update(
    dt: number,
    free: boolean,
    phone: number,
  ): 'creak' | 'round' | 'back' | 'tells' | undefined {
    this.left -= dt;
    if (this.state === 'round' && phone > 0.15) {
      this.sure += dt / TELLS;
      if (this.sure >= 1) {
        this.rest(1.4);
        return 'tells';
      }
    }
    if (this.left > 0) return undefined;
    if (this.state === 'calm') {
      if (!free) return undefined;
      this.state = 'creak';
      this.left = CREAK;
      return 'creak';
    }
    if (this.state === 'creak') {
      this.state = 'round';
      this.sure = 0;
      this.left = within(this.stay, this.random);
      return 'round';
    }
    this.rest(1);
    return 'back';
  }
  private rest(times: number) {
    this.state = 'calm';
    this.sure = 0;
    this.left = times * within(this.every, this.random);
  }
}
