import { z } from 'zod';
import { readKept, writeKept } from '../../systems/keep';
import type { CommentaryVoice } from '../../world/commentary-voice';
import type { SetupHud } from '../types';
import { CHOICES, STYLES, tonguesOf } from './commentary';
import type { Caption, Choice, Style } from './commentary';
import type { Pick } from './pause';

// The commentary in the menus: which language and which voices, the same for
// every game and kept for the next visit.

/** Its name is older than futsal: what was chosen at cricket stays chosen. */
export const VOICE_KEY = 'cricket-commentary';
export const STYLE_KEY = 'commentary-style';

export const savedVoice = () =>
  readKept<Choice>(VOICE_KEY, z.enum(['both', 'en', 'ur', 'off']), 'both');
/** `ways`: the voices that are recorded for this game. */
export const savedStyle = (ways: readonly Style[]): Style => {
  const kept = readKept<Style>(
    STYLE_KEY,
    z.enum(['standard', 'funky']),
    'funky',
  );
  return ways.includes(kept) ? kept : (ways[0] ?? 'funky');
};

const ALL = Object.keys(CHOICES) as Choice[];
/** The people round the court stay behind the commentators (share). */
const CROWD = 0.28;

/** As much of a commentator as the menus need. */
interface Speaker {
  choice: Choice;
  caption: Caption | undefined;
  choose(choice: Choice): void;
  silence(): void;
}

/** Two rows before the match, two lines in the pause menu, and the voices. */
export class Booth {
  constructor(
    private readonly talk: Speaker,
    private readonly voice: CommentaryVoice,
    private readonly ways: readonly Style[],
  ) {
    this.fetch();
  }

  /** How loud the people beside the court may be. */
  get crowd() {
    return this.talk.choice === 'off' ? 1 : CROWD;
  }

  rows(): SetupHud['rows'] {
    const { talk, voice, ways } = this;
    return [
      {
        id: 'voice',
        label: 'Commentary',
        options: ['Both', 'English', 'Urdu', 'Off'],
        at: ALL.indexOf(talk.choice),
      },
      ...(ways.length > 1
        ? [
            {
              id: 'style',
              label: 'Voices',
              options: ways.map((w) => STYLES[w]),
              at: ways.indexOf(voice.style),
            },
          ]
        : []),
    ];
  }
  /** A choice of these rows; false when it was another row. */
  act(row: string | undefined, i: number): boolean {
    if (row === 'voice') this.language(i);
    else if (row === 'style') this.manner(i);
    else return false;
    return true;
  }
  /** For the pause menu; `again` writes it anew. */
  picks(again: () => void): Pick[] {
    const { talk, voice, ways } = this;
    const picks: Pick[] = [
      [
        `Commentary: ${CHOICES[talk.choice]}`,
        () => {
          this.language(ALL.indexOf(talk.choice) + 1);
          again();
        },
      ],
    ];
    if (ways.length > 1)
      picks.push([
        `Voices: ${STYLES[voice.style]}`,
        () => {
          this.manner(ways.indexOf(voice.style) + 1);
          again();
        },
      ]);
    return picks;
  }
  /** What is being said, on the strip. */
  write(screen: { talk(who: string, text: string): void }) {
    const said = this.talk.caption;
    screen.talk(said?.who ?? '', said?.text ?? '');
  }

  private language(i: number) {
    const next = ALL[i % ALL.length];
    if (!next) return;
    this.talk.choose(next);
    writeKept(VOICE_KEY, next);
    this.fetch();
  }
  private manner(i: number) {
    const next = this.ways[i % this.ways.length];
    if (!next) return;
    this.talk.silence();
    this.voice.style = next;
    writeKept(STYLE_KEY, next);
    this.fetch();
  }
  /** Only what is chosen; what was chosen before is given up. */
  private fetch() {
    this.voice.want(tonguesOf(this.talk.choice));
  }
  /** The game is over: voices that are still on their way are not needed. */
  leave() {
    this.voice.leave();
  }
}
