import { STORY } from './data';
import type { When } from './schema';

export const titleOf = (id: string): string =>
  id === 'story'
    ? STORY.hunt.title
    : id === 'final'
      ? STORY.final.title
      : "Today's mystery";

/** 75 seconds are "1:15". */
export const minutes = (s: number): string =>
  `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

/** When a thing that is not always there can be found. */
export const WHEN_WORDS: Record<When, string> = {
  any: '',
  night: 'only when it is dark',
  rain: 'only while it rains',
  fog: 'only in fog',
};
