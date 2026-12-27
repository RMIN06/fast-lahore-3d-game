import { useAppStore } from '../state/app-store';
import type {
  GameCard,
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

  get freeMovement() {
    return this.inner?.freeMovement ?? true;
  }
  get ownsCamera() {
    return this.inner?.ownsCamera ?? false;
  }
  get quit() {
    return this.inner?.quit;
  }
  escape() {
    return this.inner?.escape?.() ?? false;
  }
  /** Behind the start card and the Esc menu. */
  whileCard(dt: number) {
    this.inner?.whileCard?.(dt);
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
  forFriends() {
    return this.inner?.forFriends?.() ?? [];
  }
  fromFriend(fact: number, name: string) {
    return this.inner?.fromFriend?.(fact, name) ?? false;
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
  {
    goal: 'Repair the machine before the judges reach your table.',
    keys: [
      ['Left click', 'red switch: off first, on at the end'],
      ['Hold left mouse', 'pull, turn or press a part'],
      ['Let go', 'in the green'],
      ['1 2 3', 'answer the judges'],
    ],
    picture: '/games/cards/fypdemo.webp',
  },
);

export const examweek = story(
  'examweek',
  'Exam week',
  [
    { id: 'go', label: 'Go on (or begin)' },
    { id: 'new', label: 'Start the week again' },
  ],
  () => import('./examweek/story'),
  {
    goal: 'Read at night, run in the morning, write what you remember.',
    keys: [
      ['Hold click', 'mark the book, write the exam'],
      ['Space', 'head up, slap, jump, slide'],
      ['E', 'drink chai'],
      ['Q', 'sleep when you have read enough'],
      ['A D', 'run past the others'],
      ['Click', 'catch flying papers'],
    ],
    picture: '/games/cards/examweek.webp',
  },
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
  {
    goal: 'Four prank calls, live on air. Answer while they talk, and press the right sound in the pause. Fill the meter.',
    keys: [
      ['1 2 3', 'Take a call'],
      ['1 2', 'Say this or that'],
      ['Z … M', 'Sound buttons, in the pause (or click them)'],
      ['Space', 'Skip the introduction'],
      ['Red button', 'Do not'],
    ],
    picture: '/games/cards/radio.webp',
  },
);

export const farewell = story(
  'farewell',
  'Farewell day',
  [{ id: 'walk', label: 'The last day' }],
  () => import('./farewell/story'),
  () => ({
    // The friends of the day are of the player's own kind.
    picture:
      useAppStore.getState().profile?.avatar.body === 'female'
        ? '/games/cards/farewell-women.webp'
        : '/games/cards/farewell.webp',
    goal: 'Colour, eggs and cake with your friends, a shirt to write on, one photo, and the last bus. Hit them before they hit you.',
    keys: [
      ['Mouse', 'Aim, wipe, wave'],
      ['Hold click', 'Throw (longer is farther), write'],
      ['W A S D', 'Walk and dodge, with Shift: run'],
      ['F', 'Hold it to duck'],
      ['E', 'Shirt finished, start the photo timer'],
      ['Space', 'Jump in the photo'],
    ],
  }),
);

const SOCIETY_CARDS: Record<string, GameCard> = {
  planes: {
    goal: 'Fold a paper plane, throw it, and fly behind it. The longest of three throws wins.',
    keys: [
      ['Drag', 'Fold: orange ring to the green mark'],
      ['Mouse', 'Aim'],
      ['Hold click', 'Throw: let go in the green'],
      ['A D', 'Turn in the air'],
      ['W S', 'Nose down or up'],
    ],
    picture: '/games/cards/societyweek.webp',
  },
  poems: {
    goal: 'Say your verse in time with the duff. If they do not like it, paper flies: get out of its way.',
    keys: [
      ['Space', 'Say the orange word when the ball lands'],
      ['A D', 'Step aside'],
      ['S', 'Duck'],
    ],
    picture: '/games/cards/societyweek-poems.webp',
  },
  puddles: {
    goal: 'Blow your paper boat through all the puddles, before the other three.',
    keys: [
      ['Mouse', 'Your mouth: behind the boat'],
      ['Hold click', 'Blow'],
      ['Let go', 'Breathe in'],
    ],
    picture: '/games/cards/societyweek-puddles.webp',
  },
};

export const societyweek = story(
  'societyweek',
  'Society week',
  [
    { id: 'planes', label: 'Paper planes' },
    { id: 'poems', label: 'Unfinished poems' },
    { id: 'puddles', label: 'Puddles' },
  ],
  () => import('./societyweek/story'),
  (mode) => SOCIETY_CARDS[mode] ?? SOCIETY_CARDS.planes!,
);
