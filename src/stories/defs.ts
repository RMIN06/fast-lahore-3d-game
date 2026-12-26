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
    { id: 'old', label: 'Another one' },
  ],
  () => import('./rumours/story'),
  {
    picture: '/games/cards/rumours.webp',
    goal: 'Run after the whisper, and in every telling click the one thing that was added. You win when you catch the one who began it.',
    keys: [
      ['W A S D', 'Walk'],
      ['Shift', 'Run'],
      ['Mouse', 'Look round'],
      ['Click or E', 'Grab the whisper, or say: that one!'],
      ['F (hold)', 'See the photo of the telling before'],
    ],
  },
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
  [{ id: 'walk', label: 'The last day' }],
  () => import('./farewell/story'),
  {
    picture: '/games/cards/farewell.webp',
    goal: 'Colour, eggs and cake with your friends, a shirt to write on, one photo, and the last bus. Hit them before they hit you.',
    keys: [
      ['Hold click', 'Throw: longer is farther'],
      ['Mouse', 'Aim, write, wipe, wave'],
      ['W A S D', 'Run and dodge'],
      ['F', 'Duck'],
      ['Space', 'Jump in the photo'],
    ],
  },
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
