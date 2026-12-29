// What the classroom games show on the screen. The host reads this ten times a
// second (types.ts, MiniGameHud.classroom); src/ui/ClassHud.tsx draws it.

export interface Caption {
  id: number;
  who: string;
  text: string;
  /** Where the speaker is, seen by the player. */
  side: 'left' | 'right' | 'top';
  tone: 'say' | 'whisper' | 'shout' | 'sound';
}
export interface Card {
  kicker: string;
  title: string;
  lines: string[];
  keys?: { key: string; label: string }[] | undefined;
  stats?: { label: string; value: string }[] | undefined;
  /** Out of three. */
  stars?: number | undefined;
  /** The best kept in this browser, and whether this go made it. */
  best?: { isNew: boolean; text: string } | undefined;
  /** Buttons; the session's `act` gets the id. */
  actions: { id: string; label: string; key: string }[];
}
export interface Meter {
  id: string;
  label: string;
  /** 0..1 */
  value: number;
  tone: 'danger' | 'good' | 'calm';
}
export interface ClassroomHud {
  chips: { label: string; value: string; hot?: boolean | undefined }[];
  clock?: { left: number; total: number; label: string } | undefined;
  meters: Meter[];
  /** A small eye at the lower edge, 0 shut … 1 wide open: how much was noticed. */
  eye?: number | undefined;
  captions: Caption[];
  card?: Card | undefined;
  question?:
    | {
        text: string;
        options: string[];
        /** Share of the time that is left, 0..1. */
        left: number;
        picked?: number | undefined;
        right?: number | undefined;
        note?: string | undefined;
        /** Low and flat: the question also stands in the room. */
        slim?: boolean | undefined;
        /** 0..1: this share of the words cannot be read for a moment. */
        fog?: number | undefined;
        /** Answers that have been tried already. */
        struck?: readonly number[] | undefined;
      }
    | undefined;
  /** A short cheer or shout in the middle; `id` changes for a new one. */
  toast?: { id: number; text: string; good: boolean } | undefined;
  /** Marker that runs along a bar; hit it inside the window (presentation). */
  /** `rate`: how fast `at` grows (1/s), so that it can glide between looks. */
  beat?:
    | { at: number; rate: number; from: number; to: number; word: string }
    | undefined;
  /** The keys that work now. */
  keys: { key: string; label: string }[];
  /** Small panels leave the lower middle free (a phone is there). */
  compact?: boolean | undefined;
  /** There is something to read in the picture: short news stand on a plate. */
  reads?: boolean;
  /** A small ring in the middle: something is thrown there. */
  aim?: boolean | undefined;
  /** Red edge: somebody is looking. */
  watched?: number | undefined;
  /** Exact state, for tests. */
  state: string;
}

const LONGEST = 4;
/** Captions of the last seconds, and the cheer in the middle. */
export class Talk {
  readonly shown: (Caption & { left: number })[] = [];
  toast: { id: number; text: string; good: boolean; left: number } | undefined;
  private next = 1;

  say(
    who: string,
    text: string,
    side: Caption['side'] = 'top',
    tone: Caption['tone'] = 'say',
    seconds = 1.6 + text.length * 0.055,
  ) {
    // One voice says one thing at a time.
    const at = this.shown.findIndex((c) => c.who === who);
    if (at >= 0) this.shown.splice(at, 1);
    this.shown.push({ id: this.next++, who, text, side, tone, left: seconds });
    if (this.shown.length > LONGEST) this.shown.shift();
  }
  /** Takes the sounds away that stand there as words. */
  hush() {
    for (let i = this.shown.length - 1; i >= 0; i -= 1)
      if (this.shown[i]!.tone === 'sound') this.shown.splice(i, 1);
  }
  cheer(text: string, good = true, seconds = 1.1) {
    this.toast = { id: this.next++, text, good, left: seconds };
  }
  update(dt: number) {
    for (let i = this.shown.length - 1; i >= 0; i -= 1) {
      const c = this.shown[i]!;
      c.left -= dt;
      if (c.left <= 0) this.shown.splice(i, 1);
    }
    if (this.toast && (this.toast.left -= dt) <= 0) this.toast = undefined;
  }
  clear() {
    this.shown.length = 0;
    this.toast = undefined;
  }
}
