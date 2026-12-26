import { STORY } from './data';

export const titleOf = (id: string): string =>
  id === 'story'
    ? STORY.hunt.title
    : id === 'final'
      ? STORY.final.title
      : "Today's mystery";

/** 75 seconds are "1:15". */
export const minutes = (s: number): string =>
  `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
