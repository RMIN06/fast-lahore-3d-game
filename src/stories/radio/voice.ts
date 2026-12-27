import { fxFetch, fxLoop, fxVoice } from '../../fx/sound';
import type { FxLoop, FxVoice } from '../../fx/sound';
import { recordings, wordsOf } from './calls';
import type { Call, LineId, Spoken } from './calls';

// The caller on the telephone. A recording if there is one; otherwise a murmur
// down the line, and the subtitles tell what is said. The game's clock leads:
// it knows the length of every line before it is heard, also without any sound.

/** Letters a second of somebody who is excited, and the pauses of three dots. */
const PACE = 15,
  DOTS = 0.32;
/** The pause for the sound button (s). */
export const PAUSE = 1;
const MOUTH = 12;
/** A recording later than this is not waited for: the murmur speaks (s). */
export const WAITS = 2;
/** So loud that the limiter of the desk leaves the voice alone. */
export const GAIN = 0.9;

const spokenFor = (text: string) =>
  text.length / PACE + (text.match(/\.\.\./g)?.length ?? 0) * DOTS;

/** Length and pause of a line that nobody has recorded. */
export function guess(text: string): Spoken {
  const [before = '', after] = text.split('|');
  const cue = 0.25 + spokenFor(before.trim());
  const rest = after?.trim() ? PAUSE + spokenFor(after.trim()) : 0;
  const long = cue + rest;
  let mouth = '';
  for (let i = 0; i < Math.ceil(long * MOUTH); i += 1) {
    const t = i / MOUTH;
    const quiet = after !== undefined && t > cue && t < cue + PAUSE;
    mouth += quiet
      ? '0'
      : String(
          Math.max(
            0,
            Math.round(4 + 3.5 * Math.sin(t * 17) + 1.5 * Math.sin(t * 7.3)),
          ),
        );
  }
  return { from: 0, long, ...(after !== undefined ? { cue } : {}), mouth };
}

export class Caller {
  /** Seconds since the line began. */
  t = 0;
  long = 0;
  cue: number | undefined;
  private text = '';
  private split = 0;
  private spoken: Spoken | undefined;
  private file: string | undefined;
  private sound: FxVoice | undefined;
  private murmur: FxLoop | undefined;
  private hiss: FxLoop | undefined;
  /** Rises with everything new, so that a late recording is not played. */
  private turn = 0;
  private playing = false;

  constructor(private readonly tone: Call['voice']) {}

  /** Fetches the recording of a call while the telephone rings. */
  static ahead(call: Call): void {
    const r = recordings()[call.id];
    if (r) void fxFetch(r.file);
  }

  begin(call: Call, id: LineId): void {
    this.quiet();
    const { text } = call.lines[id];
    const r = recordings()[call.id];
    const own = r?.lines[id];
    this.spoken = own ?? guess(text);
    this.file = own ? r?.file : undefined;
    this.text = wordsOf(text);
    this.split = text.includes('|')
      ? text.split('|')[0]!.trim().length
      : this.text.length;
    this.t = 0;
    this.long = this.spoken.long;
    this.cue = this.spoken.cue;
    this.hiss ??= fxLoop('fx-radio-line', { gain: 1 });
  }

  update(dt: number): void {
    if (!this.spoken) return;
    if (this.waits > 0) {
      // The line stands still until it is heard: its pause must not pass before.
      this.waits -= dt;
      if (this.waits > 0) return;
      this.turn += 1;
      this.mumble();
    }
    this.t += dt;
    if (this.t < this.long && !this.playing) this.play();
    if (this.sound && !this.sound.over && this.began !== undefined) {
      // The recording and the clock of the game stay together.
      const heard = this.began + this.sound.now();
      if (Math.abs(heard - this.t) < 1.5) this.t += (heard - this.t) * 0.2;
    }
    this.murmur?.set({
      gain: this.t < this.long ? 0.25 + 1.1 * this.mouth : 0,
    });
  }
  private began: number | undefined;
  /** Seconds left for the recording to come; 0: nothing is waited for. */
  private waits = 0;

  private play() {
    this.playing = true;
    const turn = ++this.turn;
    const { file, spoken, t } = this;
    if (!file || !spoken) return this.mumble();
    this.waits = WAITS;
    void fxVoice(file, {
      phone: true,
      gain: GAIN,
      from: spoken.from + t,
      long: Math.max(0.05, spoken.long - t),
    }).then((v) => {
      if (turn !== this.turn) return v?.stop(0.01);
      this.waits = 0;
      if (!v) return this.mumble();
      this.sound = v;
      this.began = t;
      // It took a moment to come: the line starts with it.
      this.t = t + v.now();
    });
  }
  private mumble() {
    this.murmur ??= fxLoop(`fx-radio-${this.tone}`, { gain: 0 });
  }

  /** 0..1 */
  get mouth(): number {
    const m = this.spoken?.mouth;
    if (!m || this.t >= this.long) return 0;
    return Number(m[Math.min(m.length - 1, Math.floor(this.t * MOUTH))]) / 9;
  }
  get over(): boolean {
    return this.t >= this.long;
  }
  get recorded(): boolean {
    return this.file !== undefined;
  }
  /** How many letters have been said. */
  get said(): number {
    const { cue, long, t, text, split } = this;
    const all = text.length;
    if (cue === undefined || split >= all)
      return Math.ceil(all * Math.min(1, t / (0.94 * (cue ?? long))));
    if (t < cue) return Math.ceil(split * Math.min(1, t / (0.95 * cue)));
    const on = cue + PAUSE * 0.9;
    return t < on
      ? split
      : split +
          Math.ceil(
            (all - split) * Math.min(1, (t - on) / (0.92 * (long - on))),
          );
  }
  get words(): string {
    return this.text;
  }

  /** The Esc menu is open: silence now, and go on from here later. */
  hold(): void {
    this.turn += 1;
    this.waits = 0;
    this.playing = false;
    this.sound?.stop();
    this.sound = undefined;
    this.murmur?.stop();
    this.murmur = undefined;
  }
  private quiet() {
    this.hold();
    this.began = undefined;
  }
  end(): void {
    this.quiet();
    this.spoken = undefined;
    this.hiss?.stop();
    this.hiss = undefined;
  }
}
