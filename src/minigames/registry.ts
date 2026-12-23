import { badminton } from './badminton/game';
import { basketball } from './basketball/game';
import { bookhunt } from './bookhunt/game';
import { chess } from './chess/game';
import { cricket } from './cricket/game';
import { futsal } from './futsal/game';
import { labdebug } from './labdebug/game';
import { ludo } from './ludo/game';
import { quiz } from './quiz/game';
import { tabletennis } from './tabletennis/game';
import {
  afterdark,
  fogfriend,
  ghostrace,
  kites,
  photohunt,
  raindash,
} from './world/defs';
import type { MiniGameId } from './schema';
import type { MiniGameDef } from './types';

/** Every mini-game module (GAMEPLAY_SPEC §7), by id. */
export const MINIGAMES: Record<MiniGameId, MiniGameDef> = {
  futsal,
  cricket,
  basketball,
  badminton,
  tabletennis,
  bookhunt,
  labdebug,
  quiz,
  chess,
  ludo,
  raindash,
  photohunt,
  fogfriend,
  ghostrace,
  kites,
  afterdark,
};
