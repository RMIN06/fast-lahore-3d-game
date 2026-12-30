import sheet from './voice-sheet.json';
import {
  CREAM,
  flood,
  GOLD,
  H,
  INK,
  paperOf,
  PINK,
  pop,
  say,
  SKY,
  slide,
  TEAL,
  VIOLET,
  W,
} from './kit';
import type { Cut, Pen } from './kit';

// The roll call: numbers of the register, and whoever is there answers. It is heard and
// seen while the campus loads, and goes on for as long as that takes; then number
// 00L-0420 is called, and nobody answers. Pure: the page orders the sounds from this
// plan, the worker (roll-worker.ts) draws it. Everybody in it is invented, no real roll number is used.

export type VoiceId = keyof typeof sheet.voices;
/** Where a voice stands in its file (bytes), its length (s), and how loud it is 25 times a second (0 to 9). */
export type Voice = readonly [
  from: number,
  bytes: number,
  seconds: number,
  levels: string,
];
export const VOICES = sheet.voices as unknown as Readonly<
  Record<VoiceId, Voice>
>;
export const VOICE_FILE = sheet.file;
export const secondsOf = (id: VoiceId): number => VOICES[id][2];

/** One sound: starts at `at` (s). `loop`: again and again for `long` seconds. `fade`: in and out (s). */
export interface Cue {
  at: number;
  /** A name of the sound library, or `voice:<id>` of the voice sheet. */
  name: string;
  gain?: number;
  rate?: number;
  pan?: number;
  loop?: boolean;
  long?: number;
  fade?: number;
}
export const voice = (id: VoiceId, at = 0, gain = 1): Cue => ({
  at,
  name: `voice:${id}`,
  gain,
});

export type CutId = 'a' | 'b' | 'c' | 'd' | 'e' | 'friend';
interface Item {
  text: string;
  size: number;
  /** Whoever answers; without it the number stands on the black page of the register. */
  cut?: CutId;
  paper?: readonly [string, string];
  colour?: string;
  turn?: number;
  voice?: VoiceId;
  /** Before the voice, after it, and at least (s). */
  before?: number;
  after?: number;
  least?: number;
  cues?: readonly Cue[];
}
/** An item at its time. */
export interface Placed extends Item {
  at: number;
  long: number;
}

const pen = (at: number, gain = 5): Cue => ({
  at,
  name: 'fx-class-tick',
  gain,
});
const drum: Cue = {
  at: 0,
  name: 'rhythm-courtyard',
  long: 0.4,
  gain: 3,
  rate: 0.95,
  fade: 0.004,
};
const PAPER = {
  a: [PINK, '#ff7d9b'],
  b: [TEAL, '#3ccabd'],
  c: [GOLD, '#ffc65c'],
  d: [SKY, '#7cc2ff'],
  e: [VIOLET, '#a77aff'],
  friend: ['#3a2a63', '#46357a'],
} as const;

const call = (n: number, id: VoiceId, after = 0.06): Item => ({
  text: `00L-${String(n).padStart(4, '0')}`,
  size: 190,
  voice: id,
  before: 0.05,
  after,
  cues: [pen(0), { at: 0.02, name: 'desk-slap', gain: 1.4 }],
});
const here = (
  cut: CutId,
  text: string,
  id: VoiceId,
  size = 120,
  after = 0.08,
): Item => ({
  text,
  size,
  cut,
  paper: PAPER[cut],
  voice: id,
  before: 0.02,
  after,
  cues: [drum],
});

/** What everybody hears first. */
export const FIRST: readonly Item[] = [
  call(1, 'n1'),
  here('a', 'PRESENT, SIR!', 'present-a'),
  call(2, 'n2'),
  here('b', 'PRESENT, SIR!', 'present-c'),
  call(3, 'n3'),
  here('c', 'YES, BOSS!', 'yes'),
  call(4, 'n4'),
  here('d', 'JEE!', 'jee', 170),
  call(5, 'n5'),
  here('e', 'HAAZIR!', 'haazir', 150),
];
/** Goes round while the campus is still on its way. */
export const MORE: readonly Item[] = [
  call(6, 'n6'),
  here('c', 'PRESENT, SIR…', 'present-b'),
  {
    text: 'WAKE UP.',
    size: 170,
    colour: PINK,
    turn: 0.03,
    voice: 'wake',
    before: 0.25,
    after: 0.25,
    cues: [{ at: 0.05, name: 'fx-class-bang', gain: 1.2 }],
  },
  call(8, 'n8'),
  here('a', 'PRESENT, SIR!', 'present-d'),
  call(9, 'n9'),
  here('d', 'PRESENT, SIR!', 'present-c'),
  call(10, 'n10'),
  here('e', 'YES, BOSS!', 'yes'),
  {
    text: 'SIR. NOT BOSS.',
    size: 150,
    colour: GOLD,
    turn: -0.03,
    voice: 'notboss',
    before: 0.25,
    after: 0.3,
    cues: [pen(0, 7), { at: 1, name: 'fx-class-giggle', gain: 3 }],
  },
  call(11, 'n11'),
  here('b', 'JEE!', 'jee', 170),
  call(12, 'n12'),
  here('a', 'PRESENT, SIR!', 'present-a'),
];
/** One is missing. Then the film begins. */
export const LAST: readonly Item[] = [
  {
    text: '00L-0420?',
    size: 215,
    colour: GOLD,
    voice: 'n420',
    before: 0.05,
    after: 0.75,
    cues: [pen(0), { at: 0.95, name: 'cricket-near', long: 0.8, gain: 3 }],
  },
  {
    ...here('friend', 'p-present, sir…', 'fake', 92, 0.25),
    before: 0.1,
    cues: [],
  },
  {
    text: 'YOU ARE 0007.',
    size: 150,
    turn: -0.03,
    voice: 'double7',
    before: 0.12,
    after: 0.3,
    cues: [
      pen(0, 7),
      { at: 0.02, name: 'fx-class-bang', gain: 1.2 },
      { at: secondsOf('double7'), name: 'fx-class-giggle', gain: 3 },
    ],
  },
  {
    text: '00L-0420!!',
    size: 210,
    colour: PINK,
    turn: 0.04,
    voice: 'n420b',
    before: 0.05,
    after: 0.4,
    least: 1.2,
    cues: [0, 0.25, 0.5, 0.625, 0.75, 0.875, 1, 1.1].map((at) => pen(at, 8)),
  },
];

const longOf = (i: Item): number =>
  Math.max(
    i.least ?? 0,
    (i.before ?? 0) + (i.voice ? secondsOf(i.voice) : 0) + (i.after ?? 0),
  );
const place = (items: readonly Item[], from: number): Placed[] => {
  let at = from;
  return items.map((item) => {
    const placed = { ...item, at, long: longOf(item) };
    at += placed.long;
    return placed;
  });
};
export const endOf = (plan: readonly Placed[]): number => {
  const last = plan.at(-1);
  return last ? last.at + last.long : 0;
};

/**
 * Everything up to at least `until` seconds. `ready`: when the campus and the film were
 * there; whoever speaks then may finish, and the last part follows. A number is never left without its answer.
 */
export function rollPlan(until: number, ready?: number): Placed[] {
  const plan = place(FIRST, 0);
  let end = endOf(plan);
  for (let i = 0; ; i += 1) {
    const next = MORE[i % MORE.length]!;
    // Never between a number and its answer.
    if (end >= (ready ?? until) && !next.cut) break;
    plan.push(...place([next], end));
    end = endOf(plan);
  }
  if (ready !== undefined) plan.push(...place(LAST, end));
  return plan;
}
/** The sounds of one item, in the time of the roll call. */
export const cuesOf = (p: Placed): Cue[] => [
  ...(p.cues ?? []).map((c) => ({ ...c, at: p.at + c.at })),
  ...(p.voice ? [voice(p.voice, p.at + (p.before ?? 0))] : []),
];
export const itemAt = (
  plan: readonly Placed[],
  t: number,
): Placed | undefined => {
  for (let i = plan.length - 1; i >= 0; i -= 1)
    if (plan[i]!.at <= t)
      return t < plan[i]!.at + plan[i]!.long ? plan[i] : undefined;
  return undefined;
};

/** How far the mouth of a voice is open (0 to 1), `t` seconds after it began. */
export function mouthOf(id: VoiceId, t: number): number {
  // Past the end charCodeAt is NaN.
  const c = VOICES[id][3].charCodeAt(Math.floor(t * 25));
  return c >= 48 ? (c - 48) / 9 : 0;
}

/** The page of the register: black, with its lines. */
export function register(g: Pen): void {
  flood(g, '#0b0614');
  g.fillStyle = 'rgba(255,246,229,.09)';
  for (let y = 60 - H; y < H * 2; y += 100) g.fillRect(-W, y, W * 3, 2);
  g.fillStyle = 'rgba(255,79,121,.5)';
  g.fillRect(120, -H, 3, H * 3);
}

export function drawRoll(
  g: Pen,
  plan: readonly Placed[],
  t: number,
  cuts: Partial<Record<CutId, Cut>>,
): void {
  const p = itemAt(plan, t);
  if (!p) return register(g);
  const u = t - p.at,
    cut = p.cut && cuts[p.cut];
  if (!p.cut || !p.paper) {
    register(g);
    say(g, p.text, W / 2, H / 2, {
      size: p.size,
      fill: p.colour ?? CREAM,
      turn: p.turn ?? 0,
      scale: 1 + 0.35 * Math.exp(-u * 22) + u * 0.03,
    });
    return;
  }
  paperOf(g, p.paper[0], p.paper[1], u, W / 2, 420);
  if (cut)
    slide(
      g,
      cut,
      u + 0.1,
      mouthOf(p.voice!, u - (p.before ?? 0)) > 0.35,
      0,
      0,
      1.25,
    );
  say(g, p.text, W / 2, 610, {
    size: p.size,
    fill: CREAM,
    edge: INK,
    wide: 24,
    drop: INK,
    turn: -0.04,
    scale: 0.8 + 0.2 * pop(u / 0.15),
  });
}
