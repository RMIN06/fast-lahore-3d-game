import { create } from 'zustand';
import type { MotionInput } from '../realism/people-motion';
import { ANSWER, tellGreeting, wordsOf } from '../systems/greetings';
import type { Greeting } from '../systems/greetings';
import type { Vec3 } from '../systems/npc';
import type { NpcState } from '../systems/npc-sim';
import { useAppStore } from './app-store';
import { usePlayerStore } from './player-store';

// The salam on the screen, and the people who can say one.

/** What a greeting needs to know of a drawn person. */
export interface CrowdPerson {
  npc: NpcState;
  /** Where the body looks now (three.js yaw). */
  yaw: number;
  motion: MotionInput;
}
/** The drawn people by id; src/game/Npcs.tsx hands in its own map once. */
export const crowd: { people: ReadonlyMap<string, CrowdPerson> } = {
  people: new Map(),
};

export interface GreetingLine {
  id: number;
  who: string;
  text: string;
  /** Friends among themselves: nothing to answer. */
  greeting: Greeting;
  answered: boolean;
}

interface GreetingState {
  line: GreetingLine | undefined;
  show: (who: string, greeting: Greeting) => void;
  /** Somebody says something to the player that is no greeting. */
  remark: (who: string, text: string, speaker: string, at: Vec3) => void;
  /** The player answers the salam on the screen. */
  answer: () => void;
  clear: () => void;
}

let count = 0;
export const useSalamStore = create<GreetingState>((set, get) => ({
  line: undefined,
  show: (who, greeting) =>
    set({
      line: {
        id: ++count,
        who,
        text: wordsOf(greeting),
        greeting,
        answered: false,
      },
    }),
  remark: (who, text, speaker, at) => {
    const { line } = get();
    // A salam that waits for its answer is more important.
    if (line && !line.answered && line.greeting.listener === 'player') return;
    set({
      line: {
        id: ++count,
        who,
        text,
        greeting: {
          kind: 'remark',
          speaker,
          listener: 'nobody',
          bodies: [playerBody(), playerBody()],
          at,
          voiced: false,
          whispered: false,
        },
        answered: false,
      },
    });
  },
  answer: () => {
    const { line } = get();
    if (!line || line.answered || line.greeting.listener !== 'player') return;
    set({
      line: { ...line, id: ++count, who: 'You', text: ANSWER, answered: true },
    });
    const { speaker, bodies, whispered } = line.greeting;
    tellGreeting({
      kind: 'answer',
      speaker: 'player',
      listener: speaker,
      bodies: [bodies[1], bodies[0]],
      at: usePlayerStore.getState().position,
      voiced: false,
      whispered,
    });
  },
  clear: () => set({ line: undefined }),
}));

export const playerBody = (): 'male' | 'female' =>
  useAppStore.getState().profile?.avatar.body ?? 'male';
