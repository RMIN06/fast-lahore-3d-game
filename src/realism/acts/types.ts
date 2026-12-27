import type { SoundId } from '../../systems/audio-events';
import type { HeldName } from '../held/types';
import type { MeetSpec } from '../people-meet';

// What an act is (docs/ACTS.md). An act is one clip that somebody performs
// while standing or sitting still: a handshake, a sip of tea, taking notes.

/** Each pack is one file, public/world/people/acts-<pack>.glb, and belongs to one branch. */
export const PACKS = [
  'photo',
  'social',
  'cafe',
  'study',
  'crowd',
  'fight',
] as const;
export type Pack = (typeof PACKS)[number];
/** '<pack>.<name>', for example 'social.handshake'. */
export type ActName<P extends string = string> = `${P}.${string}`;

/** A thing in the hand while the act is shown. */
export interface HeldSpec {
  thing: HeldName;
  /**
   * 'seat': not in a hand but on the table (or the ground) in front of this
   * person: x to the right, y up from the floor, -z ahead.
   * 'table': the same, but y up from the top of the table, whatever its height.
   */
  hand: 'l' | 'r' | 'seat' | 'table';
  /** Moves the thing in the frame of the hand (m), see docs/ACTS.md. */
  at?: readonly [x: number, y: number, z: number];
  /** Turns it (degrees about x, y, z, in this order). */
  turn?: readonly [x: number, y: number, z: number];
  /** Only between these seconds of the clip: picked up, put down again. */
  from?: number;
  until?: number;
}

export interface ActSound {
  id: SoundId;
  at: number;
  /** 0..1 (0.6). */
  strength?: number;
}

/** What the hands of an act must meet exactly. */
export type Touches = 'table' | 'mouth';

export interface ActSpec {
  /** Name of the clip in the pack's file. */
  clip: string;
  posture: 'stand' | 'sit';
  /** Goes on until something else is wanted; otherwise it plays once and ends by itself. */
  loop: boolean;
  /** Seconds to fade in, and out again (0.4). */
  fade?: number;
  held?: HeldSpec | readonly HeldSpec[];
  /** The mouth moves as in speech. */
  talk?: boolean;
  /**
   * The hands must meet a cafe table and the own mouth, or only the mouth: the
   * arms are bent anew for every body (people-fit.ts).
   */
  touches?: Touches;
  /** Heard close to the player at these seconds of the clip (noises.ts). */
  sounds?: readonly ActSound[];
  /** Hands that touch the other one (`ActWish.with`), whatever the two bodies measure. */
  meet?: readonly MeetSpec[];
  /**
   * These hands are at a table or a wall: on every body the wrists come to where the
   * clip has them (people-reach.ts). Clips are made for a top at TABLE_TOP; the wish
   * tells the real height.
   */
  reach?: 'l' | 'r' | 'lr';
}

export type ActRecord<P extends string = string> = Readonly<
  Record<ActName<P>, ActSpec>
>;
