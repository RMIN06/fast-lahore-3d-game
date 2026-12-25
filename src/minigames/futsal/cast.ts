import type { PersonId } from '../../realism/people';
import type { Skill } from './think';

// Who plays: invented students. Each opponent has one thing that he does
// better than the others, said before the match, so that one can watch for it.
// Only people in short shirts and trousers: a long kurta is no football kit.

export interface Player {
  name: string;
  note: string;
  person: PersonId;
  number: number;
  /** What he does better: times the skill of the level. */
  gift?: Partial<Record<keyof Skill, number>>;
  /** Times the speed of his shots. */
  hard?: number;
}

/** Keeper first, in the order of the places at the kick-off. You are number 10. */
export const OURS: readonly Player[] = [
  { name: 'Umer', note: 'keeper', person: 'student_m2', number: 1 },
  { name: 'Hassan', note: 'runs free', person: 'student_m4', number: 7 },
  { name: 'Asad', note: 'defends', person: 'student_m1', number: 4 },
  { name: 'Kamran', note: 'passes well', person: 'student_m2', number: 8 },
];
export const THEIRS: readonly Player[] = [
  {
    name: 'Bilal',
    note: 'keeper, quick on his feet',
    person: 'guard',
    number: 1,
  },
  {
    name: 'Hamza',
    note: 'fast on the left',
    person: 'student_m1',
    number: 11,
    gift: { run: 1.07, chase: 1.05 },
  },
  {
    name: 'Usman',
    note: 'shoots hard from far away',
    person: 'student_m2',
    number: 9,
    gift: { aim: 0.85 },
    hard: 1.12,
  },
  {
    name: 'Talha',
    note: 'sees every pass',
    person: 'student_m4',
    number: 6,
    gift: { pass: 0.5, doubt: 0.7 },
  },
  {
    name: 'Saad',
    note: 'tackles early',
    person: 'student_m1',
    number: 5,
    gift: { tackle: 0.75 },
  },
];

/** The two sides without you, for 3 or 5 players. */
export const sideOf = (team: 0 | 1, size: 3 | 5): readonly Player[] =>
  team === 0 ? OURS.slice(0, size - 1) : THEIRS.slice(0, size);

export const gifted = (skill: Skill, p: Player | undefined): Skill => {
  const s = { ...skill };
  if (p?.gift)
    for (const [k, by] of Object.entries(p.gift))
      s[k as keyof Skill] *= by as number;
  return s;
};
