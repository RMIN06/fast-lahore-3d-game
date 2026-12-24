import type { HeldName } from '../held/types';

// What an act is (docs/ACTS.md). An act is one clip that somebody performs
// while standing or sitting still: a handshake, a sip of tea, taking notes.

/** Each pack is one file, public/world/people/acts-<pack>.glb, and belongs to one branch. */
export const PACKS = ['photo', 'social', 'cafe', 'study'] as const;
export type Pack = (typeof PACKS)[number];
/** '<pack>.<name>', for example 'social.handshake'. */
export type ActName<P extends string = string> = `${P}.${string}`;

/** A thing in the hand while the act is shown. */
export interface HeldSpec {
  thing: HeldName;
  /**
   * 'table': it lies on the table before the person. `at` is then to the right,
   * above the top and (negative) ahead of the chair.
   */
  hand: 'l' | 'r' | 'table';
  /** Moves the thing in the frame of the hand (m), see docs/ACTS.md. */
  at?: readonly [x: number, y: number, z: number];
  /** Turns it (degrees about x, y, z, in this order). */
  turn?: readonly [x: number, y: number, z: number];
  /** Only between these seconds of the clip: picked up, put down again. */
  from?: number;
  until?: number;
}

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
   * These hands are at a table or a wall: on every body the wrists come to where the
   * clip has them (people-reach.ts). Clips are made for a top at TABLE_TOP; the wish
   * tells the real height.
   */
  reach?: 'l' | 'r' | 'lr';
}

export type ActRecord<P extends string = string> = Readonly<
  Record<ActName<P>, ActSpec>
>;
