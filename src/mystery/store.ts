import { create } from 'zustand';
import { useAppStore } from '../state/app-store';
import { useExtrasStore } from '../state/extras-store';
import type { MapCircle } from '../state/extras-store';
import { useInviteStore } from '../state/invite-store';
import { reward, useConductStore } from '../state/conduct-store';
import { takeMouse } from '../state/mouse-lock';
import { BOXES, CASES, CLUES, clueById, itemById, ITEMS, STORY } from './data';
import { judge, sentencesOf } from './detective';
import type { Verdict } from './detective';
import {
  badgeFor,
  betterBadge,
  begin,
  dailyHunt,
  fixedHunt,
  lahoreDay,
  isTold,
  nextStep,
  PIECES,
  pointsFor,
  takeHelp,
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
import { arrivedAt, leadToScene } from './lead';
import { stage } from './photo';
import { chime } from './sounds';
import { positionOf, spotAt } from './spots';

// The running mystery: one torn photo at a time, the twenty hidden things, the
// notebook of the open case and the cat's diary. Rules are in hunt.ts and
// detective.ts; everything here is kept in the browser after each change.

/** What the panel in front of the player shows. */
export type View =
  /** Before a photo or the search for hidden things: picture, sentence, keys. */
  | { kind: 'card'; id: string }
  /** Esc: go on, start again, leave. */
  | { kind: 'esc' }
  | {
      kind: 'prize';
      title: string;
      text: string;
      badge: Badge;
      points: number;
      final: boolean;
    }
  | { kind: 'helper'; id: string }
  | { kind: 'suspect'; id: string }
  | { kind: 'fact'; id: string }
  | { kind: 'cat' };

/** The card of the hidden things. */
export const THINGS = 'things';
/** Every so many hidden things bring some points; the last one a bomb. */
export const THINGS_STEP = 5,
  THINGS_POINTS = 25,
  ALL_POINTS = 100;
/** After a find nobody is called to another game for so long (ms). */
export const FIND_REST_MS = 20_000;

/** Words under a scene: what one found, and what is written on it. */
export interface Caption {
  id: number;
  title: string;
  text?: string;
  /** At the top of the picture: below is what one looks at. */
  top?: boolean;
}
/** What the player is doing, for the goal line and the keys. */
export type Doing =
  | 'walk'
  /** Kneels at the place; holding E moves the hands. */
  | 'search'
  /** Looks at something that goes by itself. */
  | 'watch'
  /** Holds a hidden thing; E puts it away. */
  | 'hold';

const dailies = new Map<string, Hunt>();
/** Any hunt by its id: 'story', 'final' or 'daily:<day>'. */
export function huntById(id: string): Hunt | undefined {
  if (id === 'story') return fixedHunt('story', STORY.hunt);
  if (id === 'final') return fixedHunt('final', STORY.final);
  const day = Number(/^daily:(\d+)$/.exec(id)?.[1] ?? NaN);
  if (!Number.isFinite(day)) return undefined;
  let hunt = dailies.get(id);
  if (!hunt) dailies.set(id, (hunt = dailyHunt(day, CLUES, BOXES, positionOf)));
  return hunt;
}

/** The words that lie in the box of a hunt. */
function prizeOf(id: string, badge: Badge, points: number): View {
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
      'A small medal with today’s date and one line: “Somebody looked properly today.”\n\nTomorrow another photo is torn.',
    badge,
    points,
    final: id === 'final',
  };
}

export const today = (): number => lahoreDay(Date.now());

interface MysteryState extends Kept {
  view: View | undefined;
  /** A photo that was left; Start goes on with it. */
  resting: Progress | undefined;
  /** The search for hidden things is on; `thing` is the one looked for. */
  seeking: boolean;
  thing: string | undefined;
  /** What the player did last: the app opens there. */
  last: 'hunt' | 'case' | 'things' | undefined;
  /** The photo is held up to the eyes. */
  up: boolean;
  doing: Doing;
  /** 0..1, how near the place is, in tenths. */
  near: number;
  /** One can search here. */
  here: boolean;
  /** 0..1 of the search. */
  share: number;
  caption: Caption | undefined;
  /** Counts how often the lanterns of the last evening were sent up. */
  sky: number;
  show: (view: View) => void;
  close: () => void;
  lift: () => void;
  tell: () => void;
  /** Shows the start card. */
  ask: (id: string) => void;
  /** Start on the card; `fresh` begins again from the first piece. */
  start: (id: string, fresh?: boolean) => void;
  /** Out, without losing anything. */
  leave: () => void;
  tick: (seconds: number) => void;
  /** H: the picture gets clear, then the place is told. */
  help: () => void;
  /** The search at a place is done: the next piece, or the roll of tape. */
  solve: () => void;
  /** The box is open and its surprise is over: reward and words. */
  finish: () => void;
  say: (title: string, text?: string, top?: boolean) => void;
  hush: () => void;
  seek: (thing?: string) => void;
  /** True when it was a new one. */
  find: (item: string) => boolean;
  /** The reward for all hidden things. */
  reap: () => void;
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
  ...((s.hunt ?? s.resting) ? { hunt: s.hunt ?? s.resting! } : {}),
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
    // Nobody is thrown into a hunt: it waits until one goes on with it.
    hunt: undefined,
    resting: running,
    view: undefined,
    seeking: false,
    thing: undefined,
    last: undefined,
    up: false,
    doing: 'walk',
    near: 0,
    here: false,
    share: 0,
    caption: undefined,
    sky: 0,
    show: (view) => {
      set({ view });
      useAppStore.getState().setOverlay('mystery');
    },
    close: () => {
      set({ view: undefined });
      // Only a search that goes on takes the mouse. After leaving, the next key is
      // often P, and a mouse that comes and goes at once would count as an Esc.
      if (stage.current && (get().hunt || get().seeking))
        takeMouse(stage.current.gl.domElement);
      if (useAppStore.getState().overlay === 'mystery')
        useAppStore.getState().setOverlay(null);
    },
    lift: () => set((s) => ({ up: !s.up })),
    tell: () => keep({ told: true }),
    ask: (id) => {
      if (id === THINGS || huntById(id)) get().show({ kind: 'card', id });
    },
    start: (id, fresh = false) => {
      const { hunt, resting } = get();
      if (id === THINGS) {
        if (hunt) get().leave();
        set({ seeking: true, last: 'things', doing: 'walk' });
        circle();
        return;
      }
      if (!huntById(id)) return;
      // Only one photo at a time: another one that waits is given up.
      const old = hunt ?? resting;
      const now = !fresh && old?.id === id ? old : begin(id);
      set({ resting: undefined, seeking: false, last: 'hunt', ...WALKING });
      keep({ hunt: now, told: true });
      circle();
      messages();
    },
    leave: () => {
      const { hunt, resting } = get();
      set({
        hunt: undefined,
        resting: hunt ?? resting,
        seeking: false,
        thing: undefined,
        ...WALKING,
      });
      writeMystery(keptOf(get()));
      circle();
      messages();
    },
    tick: (seconds) => {
      const { hunt } = get();
      if (!hunt) return;
      const total = hunt.total + seconds;
      const next = { ...hunt, seconds: hunt.seconds + seconds, total };
      const told = isTold(next) && !isTold(hunt);
      // Written down now and then only: the diary's photos are kept with it.
      if (Math.floor(total / SAVE_S) === Math.floor(hunt.total / SAVE_S))
        set({ hunt: next });
      else keep({ hunt: next });
      if (told) circle();
    },
    help: () => {
      const { hunt } = get();
      if (!hunt) return;
      keep({ hunt: takeHelp(hunt) });
      circle();
    },
    solve: () => {
      const { hunt } = get();
      if (!hunt || hunt.step >= PIECES) return;
      keep({ hunt: nextStep(hunt) });
      set({ near: 0, here: false, share: 0 });
      circle();
    },
    finish: () => {
      const { hunt, won } = get();
      const now = hunt && huntById(hunt.id);
      if (!hunt || !now || hunt.step < PIECES) return;
      const before = won[now.id];
      const badge = badgeFor(hunt.used);
      // A photo one has already put together is played for fun.
      const points = before ? 0 : pointsFor(hunt.used);
      const first = !useConductStore
        .getState()
        .progress.missions.includes('mystery');
      set({ resting: undefined, ...WALKING });
      keep({
        hunt: undefined,
        won: {
          ...won,
          [now.id]: {
            badge: betterBadge(badge, before?.badge),
            seconds: Math.round(hunt.total),
          },
        },
      });
      circle();
      messages();
      reward({
        mission: 'mystery',
        points,
        bombs: 1,
        text: first
          ? `Mission done:${points ? ` +${points} points,` : ''} +1 bomb`
          : points
            ? `Photo complete: +${points} points`
            : 'Photo complete once more',
      });
      get().show(prizeOf(now.id, badge, points));
    },
    say: (title, text, top) =>
      set((s) => ({
        caption: {
          id: (s.caption?.id ?? 0) + 1,
          title,
          ...(text ? { text } : {}),
          ...(top ? { top } : {}),
        },
      })),
    hush: () => set({ caption: undefined }),
    seek: (thing) => {
      set({ thing });
      circle();
    },
    find: (id) => {
      const { items, thing } = get();
      if (items.includes(id) || !itemById.has(id)) return false;
      const all = [...items, id];
      keep({ items: all });
      useInviteStore.getState().rest(FIND_REST_MS);
      if (thing === id) set({ thing: undefined });
      circle();
      if (all.length === ITEMS.length) {
        messages();
        get().reap();
      } else if (all.length % THINGS_STEP === 0)
        reward({
          points: THINGS_POINTS,
          text: `${all.length} hidden things: +${THINGS_POINTS} points`,
        });
      return true;
    },
    reap: () =>
      reward({
        mission: 'hidden-things',
        points: ALL_POINTS,
        bombs: 1,
        text: `All ${ITEMS.length} hidden things: +${ALL_POINTS} points, +1 bomb`,
      }),
    openCase: (caseId) => {
      keep({ caseId });
      set({ last: 'case' });
      circle();
      if (caseId && !notesOf(caseId).done)
        leadToScene(caseId, notesOf(caseId).notes);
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
      arrivedAt(id);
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

/** Nothing held up, nothing searched. */
const WALKING = {
  up: false,
  doing: 'walk',
  near: 0,
  here: false,
  share: 0,
  caption: undefined,
} as const;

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
  const box = hunt.step >= PIECES;
  return { hunt: now, id: box ? now.box : now.steps[hunt.step]!.clue, box };
}

/** Radius of the search areas on the map (m). */
const CLUE_CIRCLE = 13,
  THING_CIRCLE = 10;

/**
 * All things are on the shelf, but their mission is not done: WASTED took it, or
 * they were found before there were missions. They never lie out there again.
 */
export const isOwed = (): boolean =>
  useMysteryStore.getState().items.length === ITEMS.length &&
  !useConductStore.getState().progress.missions.includes('hidden-things');

// Back to the title with a photo in the hand: it waits, as after "Leave".
useAppStore.subscribe((now, was) => {
  if (was.screen !== 'game' || now.screen === 'game') return;
  const { hunt, seeking, leave } = useMysteryStore.getState();
  if (hunt || seeking) leave();
});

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

/** An area around a place that is not its middle: always the same shift. */
function areaAround(at: readonly number[], name: string, r: number): MapCircle {
  let seed = 7;
  for (const c of name) seed = (seed * 31 + c.charCodeAt(0)) % 6283;
  return {
    x: at[0]! + Math.cos(seed / 1000) * r * 0.55,
    z: at[2]! + Math.sin(seed / 1000) * r * 0.55,
    r,
  };
}

/** Puts the search areas on the map. */
export function circle(): void {
  const { hunt, seeking, thing, items } = useMysteryStore.getState();
  const circles = caseCircles();
  const target = targetNow(hunt);
  if (hunt && target && isTold(hunt))
    circles.push(
      areaAround(positionOf(target.id), `${hunt.id}:${hunt.step}`, CLUE_CIRCLE),
    );
  if (seeking)
    for (const i of ITEMS)
      if (thing ? i.id === thing : !items.includes(i.id))
        circles.push(areaAround(spotAt(i.at).position, i.id, THING_CIRCLE));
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

/** Where the app opens: on what the player did last. */
export function firstTab(): 'Hunt' | 'Shelf' | 'Cases' {
  const { hunt, last, caseId, cases, seeking } = useMysteryStore.getState();
  if (hunt) return 'Hunt';
  if (seeking || last === 'things') return 'Shelf';
  const open = caseId && !cases[caseId]?.done;
  return last === 'case' || (open && last !== 'hunt') ? 'Cases' : 'Hunt';
}
