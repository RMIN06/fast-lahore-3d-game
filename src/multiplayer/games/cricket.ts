import { cricket } from '../../minigames/cricket/game';
import type { Session } from '../../minigames/types';
import type { SharedContext } from '../contract';

/** Everybody bats alone for now; the two innings follow. */
export const startCricket = (ctx: SharedContext): Session =>
  cricket.start(ctx, ctx.match.mode);
