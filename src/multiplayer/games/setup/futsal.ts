import { z } from 'zod';
import { TIMES, VIEW_NAMES, savedSetup } from '../../../minigames/futsal/saved';
import { readKept } from '../../../systems/keep';
import type { SetupRow } from '../../contract';

// The start screen of futsal with friends. Small: it is loaded with the room.
// Its own rows begin as you have them in the game for one.

const VOICES = ['both', 'en', 'ur', 'off'] as const;
const STYLES = ['standard', 'funky'] as const;
/** The menu of the game for one keeps them under these names (commentary-setup.ts). */
const kept = <T extends string>(name: string, all: readonly T[], first: T) =>
  Math.max(0, all.indexOf(readKept(name, z.enum(all), first)));

export const setup: readonly SetupRow[] = [
  { id: 'time', label: 'Time', options: TIMES, first: 1 },
  {
    id: 'level',
    label: 'Computer players',
    options: ['Easy', 'Medium', 'Hard'],
    first: 1,
  },
  {
    id: 'view',
    label: 'View',
    options: VIEW_NAMES,
    get first() {
      return savedSetup().view;
    },
    mine: true,
  },
  {
    id: 'voice',
    label: 'Commentary',
    options: ['Both', 'English', 'Urdu', 'Off'],
    get first() {
      return kept('cricket-commentary', VOICES, 'both');
    },
    mine: true,
  },
  {
    id: 'style',
    label: 'Voices',
    options: ['Standard', 'Funky'],
    get first() {
      return kept('commentary-style', STYLES, 'funky');
    },
    mine: true,
  },
];
