import type { Cross } from './hooper';
import type { ShotKind, Side, Timing } from './duel-rules';

// Everything worth a word in a basketball game goes through one place as one
// of these: the screen and the people round the court answer to it today,
// a commentator can later.

export type Moment =
  | { what: 'walk'; foe: string }
  | { what: 'check'; ball: Side }
  | { what: 'cross'; by: Side; how: Cross; fooled: boolean; fell: boolean }
  | { what: 'fake'; by: Side; bit: boolean }
  | { what: 'shot'; by: Side; kind: ShotKind; timing: Timing; outside: boolean }
  | {
      what: 'basket';
      by: Side;
      points: number;
      kind: ShotKind;
      timing: Timing;
      clean: boolean;
      you: number;
      them: number;
    }
  | { what: 'miss'; by: Side; kind: ShotKind; timing: Timing }
  | { what: 'block'; by: Side }
  | { what: 'steal'; by: Side }
  | { what: 'reach'; by: Side; why: 'far' | 'unlucky' | 'early' }
  | { what: 'rebound'; by: Side; own: boolean }
  | { what: 'clear'; by: Side }
  | { what: 'over'; won: boolean; you: number; them: number }
  /** Free throws and the shootout. */
  | {
      what: 'throw';
      made: boolean;
      clean: boolean;
      points: number;
      row: number;
    }
  | { what: 'rack'; number: number }
  | { what: 'time'; points: number };
