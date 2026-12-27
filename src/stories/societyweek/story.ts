import type { MiniGameContext, MiniGameHud } from '../../minigames/types';
import type { StoryStart } from '../defs';
import { SceneSession } from '../kit/scene';
import type { Stage } from '../kit/stage';
import type { Club } from './club';
import { societyData } from './data';
import type { SocietyData } from './data';
import { Planes } from './planes';
import { Poems } from './poems';
import { Puddles } from './puddles';

// Society week: three afternoons, three games. Paper planes on the cricket
// ground, a verse on the stage of the auditorium, paper boats after the rain.

const CLUBS: Record<string, new (s: Stage, data: SocietyData) => Club> = {
  planes: Planes,
  poems: Poems,
  puddles: Puddles,
};

export class SocietySession extends SceneSession {
  constructor(
    ctx: MiniGameContext,
    mode: string,
    private readonly box: { club?: Club } = {},
  ) {
    super(
      ctx,
      (s) => {
        const Kind = CLUBS[mode] ?? Planes;
        box.club = new Kind(s, societyData());
        return box.club.play_();
      },
      { hold: () => box.club?.hold(), go: () => box.club?.go?.() },
    );
  }
  get club(): Club {
    return this.box.club!;
  }
  override hud(): MiniGameHud {
    const { club } = this;
    const hud = super.hud();
    return {
      score: club.score(),
      status: club.status(),
      help: club.help,
      keys: club.keys(),
      ...(hud.goal ? { goal: hud.goal } : {}),
      world: club.world(),
    };
  }
}

export const start: StoryStart = (ctx, mode) => new SocietySession(ctx, mode);
