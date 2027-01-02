// Kept apart from the drawing of people, so that the student card can ask for the files of
// a figure before the program that draws it has arrived.

import type { PersonId } from '../realism/people';
import type { Avatar } from './save';

/** The avatar's hair choice picks one of four students per body. */
export const STUDENTS: Record<
  Avatar['body'],
  Record<Avatar['hair'], PersonId>
> = {
  male: {
    short: 'student_m1',
    long: 'student_m2',
    tied: 'student_m4',
    covered: 'student_m3',
  },
  female: {
    short: 'student_f1',
    long: 'student_f2',
    tied: 'student_f3',
    covered: 'student_f4',
  },
};

/** In fine clothes: a two-piece suit for him, a long wide maxi for her. */
export const SUITED: Record<Avatar['body'], PersonId> = {
  male: 'student_m6',
  female: 'student_f5',
};

/** Which of the students shows this look. */
export const studentOf = ({
  body,
  hair,
  wear,
}: Pick<Avatar, 'body' | 'hair' | 'wear'>): PersonId =>
  wear?.suit ? SUITED[body] : STUDENTS[body][hair];

/** The files of the figure that shows this look. */
export const figureFiles = (
  look: Pick<Avatar, 'body' | 'hair' | 'wear'>,
): string[] =>
  ['clips', studentOf(look)].map((name) => `world/people/${name}.glb`);
