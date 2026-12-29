import type { FutsalEvent } from '../minigames/futsal/events';
import { playSound } from '../systems/audio-events';
import type { SoundId } from '../systems/audio-events';

// The people round the futsal court, as one hears them: they talk, hold their breath
// when somebody shoots, groan when it goes past and shout when it goes in. They listen
// to the same list of events as the commentators, and give way while one of them
// speaks (`speaking` in audio-engine.ts). Everything is heard at the ear: they stand
// on all sides.

/** Seconds from one piece of their talk to the next; each lasts six and ends softly. */
const HUM = 3.6;
/** How quickly they calm down after something has happened (s). */
const CALM = 11;
type Play = (id: SoundId, o: { strength: number; delay?: number }) => void;

export class Stands {
  private next = 0.4;
  /** How excited they are just now, 0..1. */
  heat = 0;
  /** `loud`: how loud they may be, 0..1. The home side is team 0. */
  constructor(
    private readonly loud: () => number,
    private readonly play: Play = playSound,
  ) {}

  private say(id: SoundId, strength: number, delay = 0) {
    this.play(id, { strength: Math.min(1, strength * this.loud()), delay });
  }

  /** `on`: the ball is in play. */
  update(dt: number, on: boolean): void {
    this.heat = Math.max(0, this.heat - dt / CALM);
    if ((this.next -= dt) > 0) return;
    this.next = HUM;
    this.say('crowd-hum', 0.42 + (on ? 0.1 : 0) + 0.45 * this.heat);
  }

  hear(e: FutsalEvent): void {
    switch (e.type) {
      case 'walkin':
        this.say('applause', 0.5, 0.3);
        break;
      case 'shot':
        this.heat = Math.min(1, this.heat + 0.25);
        break;
      case 'save':
        this.heat = Math.min(1, this.heat + 0.3);
        // A ball that is simply held is nothing to groan about.
        if (e.how === 'catch') this.say('applause', 0.3, 0.25);
        else this.say('crowd-ooh', 0.75, 0.06);
        break;
      case 'miss':
        this.heat = Math.min(1, this.heat + 0.3);
        this.say('crowd-ooh', e.way === 'post' ? 1 : 0.6, 0.05);
        break;
      case 'block':
        this.say('crowd-ooh', 0.35, 0.05);
        break;
      case 'tackle':
        if (e.slide && e.by.team === 0) this.say('applause', 0.3, 0.2);
        break;
      case 'goal':
        this.heat = 1;
        if (e.team === 0) this.say('crowd-roar', 1, 0.05);
        else {
          this.say('crowd-ooh', 0.6, 0.1);
          this.say('crowd-roar', 0.4, 0.3);
        }
        break;
      case 'golden-goal':
      case 'last-seconds':
        this.heat = 1;
        break;
      case 'full-time':
        if (e.shootout) break;
        this.say(
          e.score[0] > e.score[1] ? 'crowd-roar' : 'applause',
          e.score[0] > e.score[1] ? 0.9 : 0.6,
          0.5,
        );
        break;
      default:
    }
  }
}
