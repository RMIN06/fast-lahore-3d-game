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

/** The files of the figure that shows this look. */
export const figureFiles = ({
  body,
  hair,
}: Pick<Avatar, 'body' | 'hair'>): string[] =>
  ['clips', STUDENTS[body][hair]].map((name) => `world/people/${name}.glb`);
