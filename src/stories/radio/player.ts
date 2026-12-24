import { audioEngine } from '../../state/audio-store';
import { useDuffStore } from '../../state/duff-store';
import { usePlayerStore } from '../../state/player-store';
import { useWorldStore } from '../../state/world-store';
import { duffLevel, onDuffLevel, onStopDuff } from '../../systems/duff-control';
import { LoopPlayer } from '../../world/loop-player';
import { isPrayerPlace } from '../../world/quiet-places';
import { BREAKS } from './breaks';
import type { Break } from './breaks';

// Plays a break of the campus radio on the effects channel, so the volume in
// the settings and the menus' quiet hold for it too. One at a time, for the
// phone and for the studio.

/** How often it looks whether it may go on, and for the next single sound (ms). */
const EVERY = 250;

type Listener = () => void;

const praying = () => {
  const [x, , z] = usePlayerStore.getState().position;
  return isPrayerPlace(useWorldStore.getState().location.spaceId, x, z);
};

class RadioPlayer {
  playing: string | undefined;
  private readonly loop = new LoopPlayer(audioEngine, 'effects');
  private timer: ReturnType<typeof setInterval> | undefined;
  private readonly listeners = new Set<Listener>();
  private level = 1;
  private next = 0;

  subscribe = (fn: Listener) => {
    this.listeners.add(fn);
    return () => void this.listeners.delete(fn);
  };
  private tell() {
    this.listeners.forEach((fn) => fn());
  }

  /** Begins a break; it goes round until something else is asked for. */
  play(id: string): void {
    const what = BREAKS.find((b) => b.id === id);
    if (!what) return;
    this.stop();
    this.playing = id;
    this.tell();
    // Without sound in this browser the show goes on all the same.
    void this.loop.play(what.loop, what.gain * this.level);
    this.next = 0.6;
    this.timer = setInterval(() => {
      if (praying()) this.stop();
      else if (what.singles) this.single(what.singles);
    }, EVERY);
  }

  /** A cup, a bird: now and then, somewhere to the left or right. */
  private single({ names, every, gain }: NonNullable<Break['singles']>) {
    this.next -= EVERY / 1000;
    if (this.next > 0) return;
    this.next = every * (0.5 + Math.random());
    audioEngine.play(names[Math.floor(Math.random() * names.length)]!, {
      gain: gain * this.level * (0.6 + 0.4 * Math.random()),
      pan: Math.random() * 1.2 - 0.6,
      by: 'radio',
    });
  }

  /** Quieter while somebody speaks. */
  duck(level: number): void {
    this.level = level;
    const what = BREAKS.find((b) => b.id === this.playing);
    if (what) this.loop.volume(what.gain * level, 0.15);
  }

  stop(): void {
    clearInterval(this.timer);
    this.timer = undefined;
    this.loop.halt();
    if (this.playing === undefined) return;
    this.playing = undefined;
    this.tell();
  }
}

export const radio = new RadioPlayer();

// Never over the Quran, a prayer or the phone's own duff, and off at the title.
onDuffLevel(() => {
  if (duffLevel() === 0) radio.stop();
});
onStopDuff(() => radio.stop());
useDuffStore.subscribe((s, was) => {
  if (s.on && !was.on) radio.stop();
});
