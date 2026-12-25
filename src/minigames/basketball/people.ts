// The other side: invented first names, each with a way of playing. Numbers
// around 1 say how much better or worse than the level they are at something.

import type { PersonId } from '../../realism/people';

export interface Foe {
  name: string;
  /** His looks: somebody in shirt and trousers. */
  person: PersonId;
  number: number;
  /** Speed of the feet. */
  feet: number;
  /** Width of his good moment when he shoots. */
  shot: number;
  /** How often he goes to the ring instead of shooting. */
  drive: number;
  /** How well he jumps at shots, and how often he reaches for the ball. */
  block: number;
  hands: number;
  note: string;
}

export const FOES: readonly Foe[] = [
  {
    name: 'Zain',
    person: 'student_m4',
    number: 15,
    feet: 0.94,
    shot: 0.95,
    drive: 0.55,
    block: 1.35,
    hands: 0.7,
    note: 'tall, blocks everything. Fake first',
  },
  {
    name: 'Rehan',
    person: 'student_m1',
    number: 3,
    feet: 1.1,
    shot: 0.85,
    drive: 0.85,
    block: 0.7,
    hands: 1,
    note: 'very quick, always goes to the ring',
  },
  {
    name: 'Faizan',
    person: 'student_m2',
    number: 30,
    feet: 0.98,
    shot: 1.3,
    drive: 0.25,
    block: 0.9,
    hands: 0.8,
    note: 'shoots from far. Stay close to him',
  },
  {
    name: 'Daud',
    person: 'student_m1',
    number: 9,
    feet: 1.03,
    shot: 1,
    drive: 0.55,
    block: 0.8,
    hands: 1.8,
    note: 'steals the ball if you stand still',
  },
];
