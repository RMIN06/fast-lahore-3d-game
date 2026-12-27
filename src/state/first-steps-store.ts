import { create } from 'zustand';
import { firstStepsSchema, nextStep } from '../systems/first-steps';
import type { Seen, Step } from '../systems/first-steps';
import { readKept, writeKept } from '../systems/keep';

// Where a new student is in the first steps (src/systems/first-steps.ts). The
// goal is on the screen in src/ui/FirstSteps.tsx, the student who invites is
// chosen and marked in src/game/FirstMark.tsx.

const NAME = 'first-steps';

const NOTHING: Seen = {
  walked: 0,
  turned: 0,
  talked: false,
  played: false,
  phone: false,
};

/** Has this browser not seen them to the end? */
export const firstStepsWait = (): boolean =>
  !readKept(NAME, firstStepsSchema, { done: false }).done;

interface FirstStepsState {
  step: Step;
  seen: Seen;
  /** They ran in this visit: the bar with all keys is not needed any more. */
  ran: boolean;
  /** The student who invites; undefined while nobody suits. */
  guide: { id: string; name: string } | undefined;
  /** How far away they are, and where to turn (radians, 0 is straight ahead). */
  metres: number;
  turn: number;
  /** E says salam to them now. */
  near: boolean;
  /** On the way to the game. */
  going: boolean;
  begin: () => void;
  /** Not for this player: nothing is shown and nothing is noted. */
  leave: () => void;
  see: (part: Partial<Seen>) => void;
}

export const useFirstStepsStore = create<FirstStepsState>((set, get) => ({
  step: 'done',
  seen: NOTHING,
  ran: false,
  guide: undefined,
  metres: 0,
  turn: 0,
  near: false,
  going: false,
  begin: () =>
    set({
      step: 'walk',
      seen: NOTHING,
      ran: true,
      guide: undefined,
      near: false,
      going: false,
    }),
  leave: () =>
    set({
      step: 'done',
      ran: false,
      guide: undefined,
      near: false,
      going: false,
    }),
  see: (part) => {
    const { step } = get();
    if (step === 'done') return;
    const seen = { ...get().seen, ...part };
    const next = nextStep(step, seen);
    set({ seen, step: next });
    if (next === 'done') writeKept(NAME, { done: true });
  },
}));
