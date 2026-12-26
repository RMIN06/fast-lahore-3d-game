import { z } from 'zod';

/**
 * Which body plays somebody in the outdoor stories. Nobody with a prayer cap:
 * here eggs fly and people are laughed at.
 */
export const face = z.enum([
  'student_m1',
  'student_m2',
  'student_m4',
  'student_m5',
  'student_f2',
  'student_f3',
  'student_f4',
]);
