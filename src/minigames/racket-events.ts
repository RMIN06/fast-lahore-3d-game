import type { Side } from './rally-game';

// Everything worth a word in a match of badminton or table tennis. All of it
// passes `RallyGame.happens`: the screen uses it now, commentators can later.

export type HowWon =
  'smash' | 'winner' | 'missed' | 'net' | 'out' | 'cord' | 'ace';

export type RacketMoment =
  | { kind: 'begin'; foe: string; points: number }
  | { kind: 'serve'; side: Side; stroke: string }
  | {
      kind: 'stroke';
      side: Side;
      stroke: string;
      /** 0..1, how well it was met. */
      quality: number;
      /** Number of this stroke in the rally. */
      rally: number;
    }
  | {
      kind: 'point';
      side: Side;
      how: HowWon;
      /** The last stroke of the one who won it, or the mistake. */
      stroke: string;
      rally: number;
      score: readonly [number, number];
    }
  /** One more and the match is over. */
  | { kind: 'match-point'; side: Side; score: readonly [number, number] }
  | { kind: 'deuce'; score: readonly [number, number] }
  | { kind: 'end'; side: Side; score: readonly [number, number] };
