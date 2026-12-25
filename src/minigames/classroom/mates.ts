import type { ActName } from '../../realism/acts';

// What the class of a game does with its hands while the lesson goes on. The
// acts are those of the campus (src/realism/acts/study.ts); a mate only needs
// the time and a habit, so nothing is stored and nobody moves in step.

export type Work = 'write' | 'type';

/** 0..1, the same for the same numbers. */
const chance = (slot: number, habit: number) => {
  const v = Math.sin(slot * 12.9898 + habit * 7823.3) * 43758.5453;
  return v - Math.floor(v);
};

/**
 * The act of somebody with this habit at this second; undefined: they look at
 * the board.
 */
export function actOf(
  work: Work,
  habit: number,
  time: number,
): ActName | undefined {
  const every = 7 + 9 * habit;
  const c = chance(Math.floor(time / every + habit * 50), habit);
  if (work === 'type') {
    // How somebody types stays the same.
    if (c < 0.68)
      return habit < 0.16
        ? 'study.typeOne'
        : habit < 0.42
          ? 'study.typeTwo'
          : 'study.type';
    return c < 0.92 ? 'study.mouse' : 'study.leanBack';
  }
  if (c < 0.36) return 'study.write';
  if (c < 0.54) return 'study.writeFast';
  return c < 0.64 ? 'study.think' : undefined;
}

/** Now and then two on one desk put their heads together. */
export function pairAct(
  side: 'L' | 'R',
  first: boolean,
  habit: number,
  time: number,
): ActName | undefined {
  const slot = time / 9 + habit * 50;
  if (chance(Math.floor(slot) + 31, habit) > 0.24) return undefined;
  return `study.${first ? 'whisper' : 'listen'}${side}`;
}
