import { z } from 'zod';
import { keepsKey } from '../../ui/arrow-focus';

// Quick calls on the field: one key, one word over the head of the one who calls.
// The keys lie beside W A S D and mean nothing else in futsal and cricket.

export const CALLS = ['ball', 'run', 'watch', 'well'] as const;
export type Call = (typeof CALLS)[number];
export const callSchema = z.enum(CALLS);

const KEYS: Readonly<Record<string, Call>> = {
  KeyQ: 'ball',
  KeyR: 'run',
  KeyG: 'watch',
  KeyX: 'well',
};
type Field = 'futsal' | 'cricket';
export const WORDS: Readonly<Record<Field, Readonly<Record<Call, string>>>> = {
  futsal: {
    ball: 'Pass!',
    run: 'Run!',
    watch: 'Man on!',
    well: 'Well played!',
  },
  cricket: {
    ball: 'Yours!',
    run: 'Quick, run!',
    watch: 'Careful!',
    well: 'Well played!',
  },
};
/** The keys for the start screen. */
export const callKeys = (field: Field): [string, string][] => [
  [
    'Q R G X',
    `call: ${Object.values(WORDS[field])
      .map((w) => w.replace('!', '').toLowerCase())
      .join(', ')}`,
  ],
];

/** A word stays over the head for so long, and the next one waits (s). */
export const SEEN = 2.4,
  GAP = 0.7;

/** Who has called what, by man; and the keys of your own calls. */
export class Calls<Man> {
  private readonly said = new Map<Man, { text: string; until: number }>();
  private time = 0;
  private next = 0;
  constructor(
    private readonly field: Field,
    /** Undefined: you only look on. */
    private readonly yours: ((w: Call) => void) | undefined,
  ) {
    if (yours) globalThis.document?.addEventListener('keydown', this.onKey);
  }
  private readonly onKey = (e: KeyboardEvent) => {
    const w = KEYS[e.code];
    if (!w || e.repeat || keepsKey(e)) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    this.press(w);
  };
  press(w: Call) {
    if (this.time < this.next) return;
    this.next = this.time + GAP;
    this.yours?.(w);
  }
  hear(man: Man, w: Call) {
    const text = WORDS[this.field][w];
    this.said.set(man, { text, until: this.time + SEEN });
  }
  of(man: Man): string | undefined {
    const s = this.said.get(man);
    return s && s.until > this.time ? s.text : undefined;
  }
  update(dt: number) {
    this.time += dt;
  }
  dispose() {
    globalThis.document?.removeEventListener('keydown', this.onKey);
  }
}
