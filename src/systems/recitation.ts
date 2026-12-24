// Listening to the Quran, ayah by ayah: each ayah is a recording of its own at
// the source, so the one that is heard can be marked in the text exactly.

/**
 * OFF until the permission is clear. UmmahAPI names no licence for the
 * recordings (they lie at quranicaudio.com, everyayah.com and mp3quran.net).
 * Everything is built and tested: once the owner has a written yes from them,
 * set this to `true` and the player appears in the Quran app.
 */
export const RECITATION_ON: boolean = false;

/** What an <audio> element does; tests give their own. */
export interface Sound {
  src: string;
  volume: number;
  preload: string;
  currentTime: number;
  play: () => Promise<void>;
  pause: () => void;
  addEventListener: (type: 'ended' | 'error', listener: () => void) => void;
  removeAttribute: (name: string) => void;
  load: () => void;
}

export interface Heard {
  surah: number;
  /** The ayah being recited, 1 = the first. */
  ayah: number;
  /** Going on by itself; also true while something holds it. */
  on: boolean;
  /** Waits for the player to leave a game or a washroom. */
  held: boolean;
  failed: boolean;
}

/** Why the recitation waits. */
export type Hold = 'game' | 'washroom';

export class Recitation {
  private sounds: [Sound, Sound];
  /** Which of the two plays; the other already loads the next ayah. */
  private turn = 0;
  private urls: string[] = [];
  private holds = new Set<Hold>();
  private state: Heard | undefined;

  constructor(
    make: () => Sound,
    private readonly changed: (heard: Heard | undefined) => void,
  ) {
    this.sounds = [make(), make()];
    this.sounds.forEach((s, i) => {
      s.preload = 'auto';
      s.addEventListener('ended', () => {
        if (i === this.turn) this.next();
      });
      s.addEventListener('error', () => {
        // The one that only loads ahead fails again when its turn comes.
        if (i === this.turn && this.state)
          this.set({ on: false, failed: true });
      });
    });
  }

  get heard() {
    return this.state;
  }

  start(surah: number, urls: string[], ayah = 1) {
    this.urls = urls;
    this.state = { surah, ayah, on: true, held: false, failed: false };
    this.cue(ayah);
  }

  toggle() {
    if (!this.state) return;
    if (this.state.failed)
      return this.start(this.state.surah, this.urls, this.state.ayah);
    this.set({ on: !this.state.on });
  }

  /** To another ayah of the same surah; past the last one it ends. */
  go(ayah: number) {
    if (!this.state || ayah < 1) return;
    if (ayah > this.urls.length) return this.stop();
    this.state = { ...this.state, ayah, failed: false };
    this.cue(ayah);
  }

  stop() {
    for (const s of this.sounds) {
      s.pause();
      s.removeAttribute('src');
      s.load();
    }
    this.state = undefined;
    this.urls = [];
    this.changed(undefined);
  }

  /** Silent in mini-games and washrooms; goes on afterwards by itself. */
  hold(why: Hold, held: boolean) {
    if (this.holds.has(why) === held) return;
    if (held) this.holds.add(why);
    else this.holds.delete(why);
    if (this.state) this.set({});
  }

  volume(level: number) {
    for (const s of this.sounds) if (s.volume !== level) s.volume = level;
  }

  private next() {
    if (this.state) this.go(this.state.ayah + 1);
  }

  private cue(ayah: number) {
    const url = this.urls[ayah - 1]!;
    this.sounds[this.turn]!.pause();
    const ahead = this.sounds[1 - this.turn]!;
    if (ahead.src === url) this.turn = 1 - this.turn;
    const now = this.sounds[this.turn]!;
    if (now.src !== url) now.src = url;
    now.currentTime = 0;
    const later = this.urls[ayah];
    if (later) this.sounds[1 - this.turn]!.src = later;
    this.set({});
  }

  private set(change: Partial<Heard>) {
    if (!this.state) return;
    this.state = { ...this.state, ...change, held: this.holds.size > 0 };
    const sound = this.sounds[this.turn]!;
    if (this.state.on && !this.state.held)
      sound.play().catch((e: unknown) => {
        // Paused again before it began: nothing went wrong.
        if ((e as Error).name === 'AbortError') return;
        if (this.state) this.set({ on: false, failed: true });
      });
    else sound.pause();
    this.changed(this.state);
  }
}
