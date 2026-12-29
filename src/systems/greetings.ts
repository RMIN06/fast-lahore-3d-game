import type { Archetype, Vec3 } from './npc';
import { hash } from './npc';

// Who greets whom on the campus, when, and in which voice. Plain rules, no
// sound and no React: src/game/Greetings.tsx asks them a few times a second,
// src/world/voices.ts plays the recordings.

export const SALAM = 'Assalam-o-Alaikum';
export const ANSWER = 'Wa Alaikum Assalam';
/** Said between women who are friends. It is not a salam and nobody answers it with one. */
export const HELLO = 'Hello';
/** Answers a salam. No other part of the game listens to it. */
export const ANSWER_KEY = { code: 'KeyG', label: 'G' } as const;

/**
 * `notice`: somebody sees the player coming. `talk`: the player begins a
 * conversation. `friends`: two people meet. `answer`: the player answers. `remark`:
 * no greeting, only words, for example of somebody the player ran into.
 */
export type GreetingKind = 'notice' | 'talk' | 'friends' | 'answer' | 'remark';

export interface Greeting {
  kind: GreetingKind;
  /** Id of an NPC or of an actor of a task, or `player`. */
  speaker: string;
  listener: string;
  /** Of the speaker and of the listener; hands are only shaken when equal. */
  bodies: readonly ['male' | 'female', 'male' | 'female'];
  at: Vec3;
  /** False: only the text is shown, so a nod or a wave says it. */
  voiced: boolean;
  /** `Hello` was said instead of the salam; only between women who are friends. */
  hello?: boolean;
  /** In the library: hardly more than the lips. */
  whispered: boolean;
}

type Listener = (greeting: Greeting) => void;
const listeners = new Set<Listener>();
/** Hears of every greeting as it begins; returns the unsubscribe function. */
export function onGreeting(listener: Listener): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}
export function tellGreeting(greeting: Greeting): void {
  for (const l of listeners) l(greeting);
}

// ---- when the player runs into somebody ----

/** Who that is, on the screen. */
export const WHO: Record<Archetype, string> = {
  student: 'A student',
  faculty: 'A teacher',
  guard: 'The guard',
  cafe_staff: 'Cafe staff',
  librarian: 'The librarian',
  medical: 'Medical staff',
  shopkeeper: 'The shopkeeper',
  gardener: 'The gardener',
  cleaner: 'The cleaner',
};

/** Friendly, never rude; no name and nothing about faith. */
const BUMPED: Record<'male' | 'female' | 'elder' | 'guard', readonly string[]> =
  {
    male: [
      'Oye, aaram se!',
      'Arre bhai, dekh ke!',
      'Careful, yaar!',
      'Late ho kya? Go, go!',
      'Meri chai gir jaati!',
    ],
    female: [
      'Excuse me!',
      'Dekh ke chalein, please.',
      'Careful!',
      'Aaram se, please!',
    ],
    elder: ['Beta, aaram se.', 'Slowly, beta, slowly.', 'Dekh ke chalo, beta.'],
    guard: ['No running here, please.', 'Aaram se! Nobody is chasing you.'],
  };
/** What somebody says who was run into; `turn` counts up, so nothing comes twice in a row. */
export function bumpedWords(
  { archetype, body }: Pick<Speaker, 'archetype' | 'body'>,
  turn: number,
): string {
  const list =
    archetype === 'guard'
      ? BUMPED.guard
      : body === 'female'
        ? BUMPED.female
        : archetype === 'student'
          ? BUMPED.male
          : BUMPED.elder;
  return list[turn % list.length]!;
}

// ---- voices ----

/** What a voice has to suit. */
export type VoiceRole = 'elder' | 'teacher' | 'warm' | 'student';

/** One salam of src/world/voices-sheet.json (scripts/build-voices.py). */
export interface Cue {
  id: string;
  body: 'male' | 'female';
  /** Who says it, the best match first. */
  for: readonly string[];
  /** Seconds into the file, and how long. */
  at: number;
  length: number;
  /** Very short: said in passing, never to open a conversation. */
  passing?: boolean;
  /** Says "Hello" and no salam. */
  hello?: boolean;
}

/** The words of a greeting, for the line on the screen. */
export const wordsOf = ({ hello }: Pick<Greeting, 'hello'>): string =>
  hello ? HELLO : SALAM;

export interface Speaker {
  id: string;
  body: 'male' | 'female';
  archetype: Archetype;
  /** Which of the invented people they are (src/realism/people.json). */
  person?: string | undefined;
}

/** By who they look like; where that says nothing, by what they do. */
const BY_PERSON: Record<string, VoiceRole> = {
  guard: 'elder',
  gardener: 'elder',
  teacher: 'teacher',
  cafe: 'warm',
  /** The student with a prayer cap and a full beard. */
  student_m3: 'elder',
  /** The heavier student. */
  student_m5: 'warm',
};
const BY_WORK: Record<Archetype, VoiceRole> = {
  guard: 'elder',
  shopkeeper: 'elder',
  librarian: 'teacher',
  faculty: 'teacher',
  medical: 'teacher',
  cafe_staff: 'warm',
  gardener: 'elder',
  cleaner: 'warm',
  student: 'student',
};
export const roleOf = (s: Speaker): VoiceRole =>
  BY_PERSON[s.person ?? ''] ?? BY_WORK[s.archetype];

/** The voice is at most this much higher or lower, so that few recordings make many people. */
export const PITCH_SPREAD = { male: 0.04, female: 0.03 } as const;

/** Share of people with another recording than the usual one of their role. */
const OTHERS = 0.4;

export interface OwnVoice {
  cue: Cue;
  /** Playback speed, and with it the pitch. */
  rate: number;
}

/**
 * What somebody may say for a greeting of this kind, the best first; always the
 * same for the same person. People who meet a friend say the short salam, others
 * keep it for when their usual recording was just heard. Half of the women say
 * "Hello" to a woman who is their friend, the others only when their salam was just
 * heard; `listener` is the body of who is greeted.
 */
export function voicesOf(
  s: Speaker,
  cues: readonly Cue[],
  kind: GreetingKind,
  listener?: Speaker['body'],
): OwnVoice[] {
  const own = voiceOf(
    s,
    cues.filter((c) => !c.passing && !c.hello),
  );
  const quick =
    kind === 'talk'
      ? undefined
      : voiceOf(
          s,
          cues.filter((c) => c.passing),
        );
  const women = s.body === 'female' && listener === 'female';
  const hello =
    kind === 'friends' && women
      ? voiceOf(
          s,
          cues.filter((c) => c.hello),
        )
      : undefined;
  const all =
    kind !== 'friends'
      ? [own, quick]
      : hash(`hello:${s.id}`) % 2
        ? [hello, quick, own]
        : [quick, own, hello];
  return all.filter((v) => v !== undefined);
}

/**
 * Somebody's voice among these: always the same one. The first recording made for their
 * role is the usual one, the others are theirs in two cases of five. Undefined where no
 * recording fits: a woman never speaks with a man's voice.
 */
export function voiceOf(
  s: Speaker,
  cues: readonly Cue[],
): OwnVoice | undefined {
  const role = roleOf(s);
  const fits = cues
    .filter((c) => c.body === s.body && c.for.includes(role))
    .sort((a, b) => a.for.indexOf(role) - b.for.indexOf(role));
  if (!fits.length) return undefined;
  const dice = (hash(`voice:${s.id}`) % 1000) / 1000;
  const other = fits.length > 1 && dice < OTHERS;
  const cue = other
    ? fits[1 + Math.floor((dice / OTHERS) * (fits.length - 1))]!
    : fits[0]!;
  const tone = (hash(`tone:${s.id}`) % 1001) / 500 - 1;
  return { cue, rate: 1 + tone * PITCH_SPREAD[s.body] };
}

// ---- where and when ----

/** Everything that decides whether a salam is in place now. */
export interface Scene {
  /** The campus is on the screen and nothing covers it. */
  playing: boolean;
  /** A panel over the game; also the phone with the Quran, prayers, duas or tasbeeh. */
  overlay: string | null;
  /** A mini-game or a story. */
  game: boolean;
  /** Taking a picture. */
  camera: boolean;
  /** The Quran is being recited, or the player sits at the quiet spot. */
  quran: boolean;
  /** Friday prayer and the talk before it. */
  jummah: boolean;
  /** Kind of room the player is in; `prayer` also for prayer places outside. */
  place: string | undefined;
}

export type Manner = 'aloud' | 'whisper' | 'silent';

/** Rooms where nobody greets: people pray there, or do not talk. */
const NO_SALAM = ['prayer', 'prayer_room', 'washroom'];

/** Friday on the campus: from when the Masjid fills until it is empty. */
export const JUMMAH_QUIET = [12 * 60 + 52, 13 * 60 + 40] as const;
export const duringJummah = (day: number, minutes: number): boolean =>
  day === 4 && minutes >= JUMMAH_QUIET[0] && minutes < JUMMAH_QUIET[1];

/** How a greeting of this kind may sound now. */
export function mannerOf(scene: Scene, kind: GreetingKind): Manner {
  // The salam opens the conversation; later in it nobody else speaks up.
  const talking = kind === 'talk' && scene.overlay === 'dialogue';
  if (!scene.playing || (scene.overlay !== null && !talking)) return 'silent';
  if (scene.game || scene.camera || scene.quran || scene.jummah)
    return 'silent';
  if (scene.place && NO_SALAM.includes(scene.place)) return 'silent';
  return scene.place === 'library' ? 'whisper' : 'aloud';
}

/** Does something forbid a voice that is already speaking? */
export const mustHush = (scene: Scene): boolean =>
  mannerOf({ ...scene, overlay: null }, 'notice') === 'silent' ||
  (scene.overlay !== null && scene.overlay !== 'dialogue');

/** People notice the player from this close (m), about face to face. */
export const NOTICE = 2.5;
const NPC_SEES = Math.cos((65 * Math.PI) / 180),
  PLAYER_SEES = Math.cos((50 * Math.PI) / 180);

/** 1: `yaw` (three.js, 0 looks along -z) looks straight from a to b; -1: away from it. */
export function looksAt(
  a: Readonly<Vec3>,
  yaw: number,
  b: Readonly<Vec3>,
): number {
  const dx = b[0] - a[0],
    dz = b[2] - a[2];
  const d = Math.hypot(dx, dz);
  return d < 0.05 ? 1 : (-Math.sin(yaw) * dx - Math.cos(yaw) * dz) / d;
}

interface Stands {
  position: Readonly<Vec3>;
  yaw: number;
}
const flat = (a: Stands, b: Stands) =>
  Math.abs(a.position[1] - b.position[1]) > 1
    ? Infinity
    : Math.hypot(a.position[0] - b.position[0], a.position[2] - b.position[2]);

/** The two are close and both see the other one. */
export const notices = (npc: Stands, player: Stands): boolean =>
  flat(npc, player) <= NOTICE &&
  looksAt(npc.position, npc.yaw, player.position) >= NPC_SEES &&
  looksAt(player.position, player.yaw, npc.position) >= PLAYER_SEES;

/** Two people have met: near enough to talk, looking at each other. */
export const MEET = 1.7;
/** They have to come from further apart than this (m). */
export const APART = 2.6;
export const meets = (a: Stands, b: Stands): boolean =>
  flat(a, b) <= MEET &&
  looksAt(a.position, a.yaw, b.position) >= NPC_SEES &&
  looksAt(b.position, b.yaw, a.position) >= NPC_SEES;
export const areApart = (a: Stands, b: Stands): boolean => flat(a, b) > APART;

/** Not everybody who passes knows the other one. */
export const areFriends = (a: string, b: string): boolean =>
  hash(a < b ? `friends:${a}|${b}` : `friends:${b}|${a}`) % 10 < 4;

// ---- pace ----

/** Seconds of peace after any greeting before somebody else begins one by themselves. */
export const PAUSE = 12;
/** Friends in the background wait longer: they are colour, not a chorus. */
export const FRIENDS_PAUSE = 25;
/** The same person greets again after this long (s). */
export const AGAIN = 5 * 60;
/** The same recording is not heard again for this long, whoever says it (s). */
export const REPEAT = 15;
/** Nobody speaks into the end of the last voice (s). */
const BREATH = 1.5;

/** Remembers who greeted when. Times are seconds of any one clock. */
export class GreetingPace {
  private last = -Infinity;
  private speaksUntil = -Infinity;
  private heard: string | undefined;
  /** When each recording was over, by its id. */
  private readonly ended = new Map<string, number>();
  private readonly people = new Map<string, number>();

  /** May this person greet now? */
  may(kind: GreetingKind, id: string, now: number): boolean {
    if (now - (this.people.get(id) ?? -Infinity) < AGAIN) return false;
    // Whoever is spoken to does not wait for the others.
    if (kind === 'talk') return true;
    return now - this.last >= (kind === 'friends' ? FRIENDS_PAUSE : PAUSE);
  }

  /** At most one voice at a time, and never the same recording twice in a row or soon again. */
  mayVoice(cue: string, now: number): boolean {
    return (
      now >= this.speaksUntil + BREATH &&
      cue !== this.heard &&
      now >= (this.ended.get(cue) ?? -Infinity) + REPEAT
    );
  }

  /** Somebody greets; `voice` when it is heard. A silent one lies between two equal voices. */
  greeted(
    ids: readonly string[],
    now: number,
    voice?: { cue: string; length: number },
  ): void {
    this.last = now;
    this.heard = voice?.cue;
    if (voice) {
      this.speaksUntil = now + voice.length;
      this.ended.set(voice.cue, this.speaksUntil);
    }
    if (this.people.size > 200)
      for (const [id, at] of this.people)
        if (now - at > AGAIN) this.people.delete(id);
    for (const id of ids) this.people.set(id, now);
  }
}
