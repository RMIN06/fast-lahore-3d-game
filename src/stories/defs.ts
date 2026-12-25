import type {
  MiniGameContext,
  MiniGameDef,
  MiniGameHud,
  Session,
} from '../minigames/types';

// The stories in the Games list. Each one arrives when it is started, so the
// list costs the first load only these few lines.

/** What a story's own module exports. */
export type StoryStart = (ctx: MiniGameContext, mode: string) => Session;

/** Stands in for a story until its module has arrived. */
class Arriving implements Session {
  readonly freeMovement = true;
  private inner?: Session;
  private failed = false;
  private gone = false;

  constructor(
    ctx: MiniGameContext,
    mode: string,
    load: () => Promise<{ start: StoryStart }>,
  ) {
    load().then(
      ({ start }) => {
        if (this.gone) return;
        try {
          this.inner = start(ctx, mode);
        } catch (error) {
          console.error('The story could not start', error);
          this.failed = true;
        }
      },
      () => {
        this.failed = true;
      },
    );
  }

  get ownsCamera() {
    return this.inner?.ownsCamera ?? false;
  }
  update(dt: number) {
    this.inner?.update(dt);
  }
  hud(): MiniGameHud {
    return (
      this.inner?.hud() ?? {
        score: 'Opening…',
        status: '',
        help: 'Esc leaves the story',
      }
    );
  }
  result() {
    return this.failed
      ? {
          summary: 'This story could not be opened. Please try again.',
          score: {},
        }
      : this.inner?.result();
  }
  act(id: string) {
    this.inner?.act?.(id);
  }
  whileCard(dt: number) {
    this.inner?.whileCard?.(dt);
  }
  get pace() {
    return this.inner?.pace;
  }
  dispose() {
    this.gone = true;
    this.inner?.dispose();
  }
}

const story = (
  id: string,
  title: string,
  modes: MiniGameDef['modes'],
  load: () => Promise<{ start: StoryStart }>,
  card?: MiniGameDef['card'],
): MiniGameDef => ({
  id,
  title,
  modes,
  ...(card ? { card } : {}),
  start: (ctx, mode) => new Arriving(ctx, mode, load),
});

export const fypdemo = story(
  'fypdemo',
  'Final-year project demo',
  [
    { id: 'chai', label: 'Chai queue counter' },
    { id: 'bus', label: 'Bus finder' },
    { id: 'plant', label: 'Plant robot' },
  ],
  () => import('./fypdemo/story'),
);

export const examweek = story(
  'examweek',
  'Exam week',
  [
    { id: 'go', label: 'Go on (or begin)' },
    { id: 'new', label: 'Start the week again' },
  ],
  () => import('./examweek/story'),
);

export const rumours = story(
  'rumours',
  'Campus rumours',
  [
    { id: 'today', label: 'The rumour of today' },
    { id: 'old', label: 'An older one' },
  ],
  () => import('./rumours/story'),
);

export const radio = story(
  'radio',
  'Campus radio',
  [{ id: 'show', label: 'Go on air' }],
  () => import('./radio/story'),
);

export const farewell = story(
  'farewell',
  'Farewell day',
  [{ id: 'walk', label: 'The last walk' }],
  () => import('./farewell/story'),
);

export const societyweek = story(
  'societyweek',
  'Society week',
  [
    { id: 'planes', label: 'Paper planes' },
    { id: 'poems', label: 'Unfinished poems' },
    { id: 'puddles', label: 'Puddles' },
  ],
  () => import('./societyweek/story'),
);
