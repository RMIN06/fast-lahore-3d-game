import type { VenueRef } from '../../../minigames/schema';

// Which heading of the Games app a game belongs under.

export const GROUPS = [
  { id: 'mystery', title: 'Mystery', short: 'Mystery' },
  { id: 'place', title: 'At a place', short: 'Places' },
  { id: 'class', title: 'In class', short: 'Class' },
  { id: 'around', title: 'Around campus', short: 'Campus' },
] as const;
export type Group = (typeof GROUPS)[number]['id'];

const LESSONS = new Set(['classroom', 'lab', 'seminar_hall', 'auditorium']);

export function groupOf(game: { id: string; venue?: VenueRef }): Group {
  if (/myster|treasure|clue|secret/i.test(game.id)) return 'mystery';
  const v = game.venue;
  if (v?.anywhere) return 'around';
  return v?.spaceKind && LESSONS.has(v.spaceKind) ? 'class' : 'place';
}
