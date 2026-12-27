import type { ShotName, Stroke } from './batting';
import { canSay, LINES, needText } from './commentary-lines';
import type { Slot } from './commentary-lines';
import { Commentator } from '../sports/commentary';
import type { Choice, Mouth } from '../sports/commentary';

// What the commentators say about cricket: the runs that are needed, and which
// words fit a shot. Who speaks and when: sports/commentary.ts.

export { CHOICES } from '../sports/commentary';
export type { Choice, Mouth } from '../sports/commentary';

export class Commentary extends Commentator<Slot> {
  constructor(
    choice: Choice,
    mouth: Mouth,
    random?: () => number,
    remember?: boolean,
  ) {
    super(LINES, choice, mouth, random, remember);
  }
  /** "7 needed from 5 balls." */
  need(runs: number, balls: number) {
    const tongue = this.tongueOf(false);
    if (!tongue || runs < 1 || balls < 1) return;
    const ids = canSay(runs, balls) ? [`need-${runs}-${balls}`] : [];
    this.add(
      { tongue, text: needText[tongue](runs, balls), ids },
      { fresh: 3 },
    );
  }
}

/** The word for a shot that comes with the hit. */
export const shotSlot = (shot: ShotName, up: number): Slot => {
  if (shot === 'block') return 'block';
  if (up > 0.3) return 'high';
  if (shot === 'cut' || shot === 'late cut' || shot === 'upper cut')
    return 'cut';
  if (shot === 'flick') return 'glance';
  if (shot === 'slog sweep') return 'sweep';
  if (shot === 'hook') return 'pull';
  if (shot === 'pull' || shot === 'sweep' || shot === 'glance') return shot;
  return 'drive';
};

const DEG = Math.PI / 180;
/** Metres over the rope: from here a six is a huge one, below a near thing. */
export const HUGE = 15,
  JUST = 9.5;

/** The words for a six: how far, where to, and whether the last ball was one too. */
export function sixSlots(
  { angle }: Pick<Stroke, 'angle'>,
  over: number,
  again: boolean,
): readonly Slot[] {
  if (over > HUGE) return ['six-huge'];
  if (again) return ['six-again'];
  if (over < JUST) return ['six-just'];
  const deg = angle / DEG;
  return [deg > 10 ? 'six-off' : deg < -10 ? 'six-leg' : 'six-straight', 'six'];
}
/** The words for a four, by the shot. */
export function fourSlots(
  { grade, shot }: Pick<Stroke, 'grade' | 'shot'>,
  again: boolean,
): readonly Slot[] {
  if (grade === 'edge') return ['four-lucky'];
  if (again) return ['four-again', 'four'];
  const kind = shotSlot(shot, 0);
  if (kind === 'cut') return ['four-cut', 'four'];
  if (kind === 'drive') return ['four-drive', 'four'];
  return ['four-pull', 'four'];
}
