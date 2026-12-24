import { create } from 'zustand';
import { useAppStore } from '../state/app-store';
import { useExtrasStore } from '../state/extras-store';
import type { MapCircle } from '../state/extras-store';
import { gameClock } from '../state/clock-store';
import { weatherNow } from '../state/weather-store';
import { playSound } from '../systems/audio-events';
import { sunTimes } from '../systems/time';
import { BOXES, CASES, CLUES, clueById, itemById, ITEMS, STORY } from './data';
import { judge, sentencesOf } from './detective';
import type { Verdict } from './detective';
import {
  badgeFor,
  betterBadge,
  begin,
  codeOf,
  dailyHunt,
  fixedHunt,
  lahoreDay,
  nextStep,
  takeHint,
} from './hunt';
import type { Badge, Hunt, Progress } from './hunt';
import {
  addPage,
  readMystery,
  soundCases,
  soundProgress,
  writeMystery,
} from './kept';
import type { CaseNotes, Kept } from './kept';
import { chime } from './sounds';
import { countOf, positionOf, spotAt } from './spots';
import type { When } from './schema';

// The running mystery: one hunt at a time, the notebook of the open case, the
// shelf and the cat's diary. Rules are in hunt.ts and detective.ts; everything
// here is kept in the browser after each change.

/** What the panel in front of the player shows. */
export type View =
  | { kind: 'found'; clue: string; digit: number; text: string; last: boolean }
  | { kind: 'count' }
  | { kind: 'box' }
  | { kind: 'prize'; title: string; text: string; badge: Badge; final: boolean }
  | { kind: 'helper'; id: string }
  | { kind: 'suspect'; id: string }
  | { kind: 'fact'; id: string }
  | { kind: 'item'; id: string }
  | { kind: 'cat' };

const dailies = new Map<string, Hunt>();
/** Any hunt by its id: 'story', 'final' or 'daily:<day>'. */
export function huntById(id: string): Hunt | undefined {
  if (id === 'story') return fixedHunt('story', STORY.hunt);
  if (id === 'final') return fixedHunt('final', STORY.final);
  const day = Number(/^daily:(\d+)$/.exec(id)?.[1] ?? NaN);
  if (!Number.isFinite(day)) return undefined;
  let hunt = dailies.get(id);
  if (!hunt)
    dailies.set(id, (hunt = dailyHunt(day, CLUES, BOXES, positionOf, countOf)));
  return hunt;
}

/** The words that lie in the box of a hunt. */
function prizeOf(id: string, badge: Badge): View {
  const fixed =
    id === 'story'
      ? STORY.hunt.prize
      : id === 'final'
        ? STORY.final.prize
        : undefined;
  return {
    kind: 'prize',
    title: fixed?.title ?? "Today's medal",
    text:
      fixed?.text ??
      'A small medal with today’s date and one line: “Somebody looked properly today.”\n\nTomorrow there are four new clues.',
    badge,
    final: id === 'final',
  };
}

export const today = (): number => lahoreDay(Date.now());

/** Is it dark, wet or foggy enough for the things that need it? */
export function whenNow(when: When): boolean {
  if (when === 'any') return true;
  if (when === 'night') {
    const { rise, set } = sunTimes();
    return gameClock.minutes > set + 15 || gameClock.minutes < rise - 15;
  }
  const weather = weatherNow();
  return when === 'rain'
    ? weather.rain > 0.12
    : weather.sight < 900 || weather.mist > 0.45;
}

interface MysteryState extends Kept {
  view: View | undefined;
  /** Waits inside the open box; it is shown once, however the box is left. */
  prize: View | undefined;
  /** What the player did last: the app opens there. */
  last: 'hunt' | 'case' | undefined;
  /** Riddle card folded away. */
  folded: boolean;
  /** 0..5, how near the running step is. */
  warm: number;
  /** 0..1 while standing still, looking up or walking around. */
  share: number;
  /** Knocks so far. */
  knocks: number;
  /** Counts the buzzes of the phone, for the picture of it. */
  buzzes: number;
  /** Counts how often the lanterns of the last evening were sent up. */
  sky: number;
  show: (view: View) => void;
  close: () => void;
  fold: () => void;
  tell: () => void;
  start: (id: string) => void;
  giveUp: () => void;
  tick: (seconds: number) => void;
  hint: () => void;
  /** The deed at the clue is done. */
  solve: () => void;
  knock: () => void;
  /** True when it opens. */
  tryCode: (code: string) => boolean;
  showPrize: () => void;
  find: (item: string) => void;
  openCase: (id: string | undefined) => void;
  note: (id: string) => void;
  accuse: (who: string, notes: [string, string]) => Verdict;
  meetCat: (place: string, photo?: string) => void;
  lanterns: () => void;
}

/** Seconds between two saves of the running time. */
const SAVE_S = 15;
const NO_NOTES: CaseNotes = { notes: [], tries: 0 };
/** After this many wrong accusations the case is told. */
export const TRIES = 3;

/** The kept part of the state. */
const keptOf = (s: MysteryState): Kept => ({
  told: s.told,
  won: s.won,
  items: s.items,
  cases: s.cases,
  diary: s.diary,
  ...(s.hunt ? { hunt: s.hunt } : {}),
  ...(s.caseId ? { caseId: s.caseId } : {}),
});

const kept = readMystery();
const known = (id: string) => {
  const hunt = huntById(id);
  return Boolean(hunt?.steps.every((x) => clueById.has(x.clue)));
};
const running = soundProgress(kept.hunt, known);
const written = soundCases(kept.cases, (caseId, note) => {
  const c = CASES.find((x) => x.id === caseId);
  return !c || sentencesOf(c).some((s) => s.id === note);
});

export const useMysteryStore = create<MysteryState>((set, get) => {
  /** Changes what is kept, and writes it down. */
  const keep = (change: Partial<Kept>) => {
    set(change);
    writeMystery(keptOf(get()));
  };
  const notesOf = (id: string) => get().cases[id] ?? NO_NOTES;
  return {
    told: kept.told,
    won: kept.won,
    items: kept.items.filter((id) => itemById.has(id)),
    cases: written,
    diary: kept.diary,
    caseId: CASES.some((c) => c.id === kept.caseId) ? kept.caseId : undefined,
    hunt: running,
    view: undefined,
    prize: undefined,
    last: undefined,
    folded: false,
    warm: 0,
    share: 0,
    knocks: 0,
    buzzes: 0,
    sky: 0,
    show: (view) => {
      set({ view });
      useAppStore.getState().setOverlay('mystery');
    },
    close: () => {
      set({ view: undefined });
      if (useAppStore.getState().overlay === 'mystery')
        useAppStore.getState().setOverlay(null);
    },
    fold: () => set((s) => ({ folded: !s.folded })),
    tell: () => keep({ told: true }),
    start: (id) => {
      if (!huntById(id) || get().hunt) return;
      keep({ hunt: begin(id), told: true });
      set({ folded: false, knocks: 0, share: 0, last: 'hunt' });
      circle();
      messages();
      playSound('phone-message');
    },
    giveUp: () => {
      keep({ hunt: undefined });
      set({ warm: 0, share: 0 });
      circle();
    },
    tick: (seconds) => {
      const { hunt } = get();
      if (!hunt) return;
      const total = hunt.total + seconds;
      const change = {
        hunt: { ...hunt, seconds: hunt.seconds + seconds, total },
      };
      // Written down now and then only: the diary's photos are kept with it.
      if (Math.floor(total / SAVE_S) === Math.floor(hunt.total / SAVE_S))
        set(change);
      else keep(change);
    },
    hint: () => {
      const { hunt } = get();
      if (!hunt) return;
      keep({ hunt: takeHint(hunt) });
      circle();
    },
    solve: () => {
      const { hunt } = get();
      const now = hunt && huntById(hunt.id);
      const step = now?.steps[hunt!.step];
      if (!hunt || !now || !step) return;
      const text = step.letter ?? clueById.get(step.clue)!.found;
      keep({ hunt: nextStep(hunt) });
      set({ knocks: 0, share: 0, warm: 0 });
      circle();
      chime('found');
      get().show({
        kind: 'found',
        clue: step.clue,
        digit: step.digit,
        text,
        last: hunt.step === 3,
      });
    },
    knock: () => {
      const knocks = get().knocks + 1;
      chime(knocks < 3 ? 'knock' : 'hollow');
      set({ knocks });
      if (knocks >= 3) get().solve();
    },
    tryCode: (code) => {
      const { hunt, won } = get();
      const now = hunt && huntById(hunt.id);
      if (!hunt || !now || hunt.step !== 4 || code !== codeOf(now))
        return false;
      const badge = betterBadge(badgeFor(hunt.used), won[now.id]?.badge);
      keep({
        hunt: undefined,
        won: {
          ...won,
          [now.id]: {
            badge,
            seconds: Math.round(hunt.total),
          },
        },
      });
      set({ warm: 0, last: 'hunt', prize: prizeOf(now.id, badge) });
      circle();
      return true;
    },
    showPrize: () => {
      const { prize, show } = get();
      if (!prize) return;
      set({ prize: undefined });
      show(prize);
    },
    find: (id) => {
      const { items } = get();
      if (items.includes(id) || !itemById.has(id)) return;
      const all = [...items, id];
      keep({ items: all });
      chime('item');
      if (all.length === ITEMS.length) messages();
      get().show({ kind: 'item', id });
    },
    openCase: (caseId) => {
      keep({ caseId });
      set({ last: 'case' });
      circle();
    },
    note: (id) => {
      const { caseId, cases } = get();
      if (!caseId || notesOf(caseId).notes.includes(id)) return;
      const old = notesOf(caseId);
      keep({
        cases: { ...cases, [caseId]: { ...old, notes: [...old.notes, id] } },
      });
      chime('write');
      circle();
    },
    accuse: (who, notes) => {
      const { caseId, cases } = get();
      const c = CASES.find((x) => x.id === caseId);
      if (!c) return 'no-clash';
      const verdict = judge(c, who, notes);
      const old = notesOf(c.id);
      if (old.done) return verdict;
      const tries = old.tries + (verdict === 'right' ? 0 : 1);
      const done =
        verdict === 'right'
          ? ('solved' as const)
          : tries >= TRIES
            ? ('told' as const)
            : undefined;
      keep({
        cases: {
          ...cases,
          [c.id]: { ...old, tries, ...(done ? { done } : {}) },
        },
      });
      chime(verdict === 'right' ? 'found' : 'wrong');
      circle();
      return verdict;
    },
    meetCat: (place, photo) =>
      keep({ diary: addPage(get().diary, today(), place, photo) }),
    lanterns: () => set((s) => ({ sky: s.sky + 1 })),
  };
});

/** The clue or box that the running hunt looks for now. */
export function targetNow(hunt: Progress | undefined):
  | {
      hunt: Hunt;
      id: string;
      box: boolean;
    }
  | undefined {
  const now = hunt && huntById(hunt.id);
  if (!hunt || !now) return undefined;
  const box = hunt.step >= 4;
  return { hunt: now, id: box ? now.box : now.steps[hunt.step]!.clue, box };
}

/** Radius of the search area on the map: the box's is there from the start (m). */
const CLUE_CIRCLE = 13,
  BOX_CIRCLE = 11;

/** People to ask and things to look at in the open case. */
const CASE_CIRCLE = 5;
function caseCircles(): MapCircle[] {
  const { caseId, cases } = useMysteryStore.getState();
  const c = CASES.find((x) => x.id === caseId);
  if (!c || cases[c.id]?.done) return [];
  const notes = cases[c.id]?.notes ?? [];
  return [
    ...c.facts.filter((f) => !notes.includes(f.id)),
    ...c.suspects.filter((p) => p.says.some((q) => !notes.includes(q.id))),
  ].map(({ at }) => {
    const [x, , z] = spotAt(at).position;
    return { x, z, r: CASE_CIRCLE };
  });
}

/** Puts the search areas on the map. The middle of a hunt's circle is never the place itself. */
export function circle(): void {
  const { hunt } = useMysteryStore.getState();
  const circles = caseCircles();
  const target = targetNow(hunt);
  if (hunt && target && (target.box || hunt.hints >= 3)) {
    const [x, , z] = positionOf(target.id);
    // The same shift every time: from the hunt and step.
    let seed = hunt.step + 1;
    for (const c of hunt.id) seed = (seed * 31 + c.charCodeAt(0)) % 6283;
    const r = target.box ? BOX_CIRCLE : CLUE_CIRCLE,
      off = r * 0.55;
    circles.push({
      x: x + Math.cos(seed / 1000) * off,
      z: z + Math.sin(seed / 1000) * off,
      r,
    });
  }
  useExtrasStore.setState({ circles });
}

/** The unknown number's messages on the phone. */
export function messages(): void {
  const { told, items, won, hunt } = useMysteryStore.getState();
  const from = STORY.message.from;
  useExtrasStore.setState({
    messages: [
      ...(items.length === ITEMS.length && !won.final
        ? [
            {
              id: 'mystery-final',
              from,
              text: STORY.final.message!,
              app: 'mystery',
              open: !hunt,
            },
          ]
        : []),
      ...(told
        ? [
            {
              id: 'mystery',
              from,
              text: STORY.message.text,
              app: 'mystery',
              open: !hunt && !won.story,
            },
          ]
        : []),
    ],
  });
}

/** Where the app opens: on the open case, unless a hunt runs or was the last thing. */
export function firstTab(): 'Hunt' | 'Cases' {
  const { hunt, last, caseId, cases } = useMysteryStore.getState();
  const open = caseId && !cases[caseId]?.done;
  return !hunt && (last === 'case' || (open && last !== 'hunt'))
    ? 'Cases'
    : 'Hunt';
}
