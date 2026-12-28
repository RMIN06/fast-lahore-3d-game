import type { SetupRow } from '../../contract';
import type { MiniGameId } from '../../../minigames/schema';

// The start screen of the other games with friends. Small: it is loaded with the room.
export const setups: Readonly<
  Partial<Record<MiniGameId, readonly SetupRow[]>>
> = {};
