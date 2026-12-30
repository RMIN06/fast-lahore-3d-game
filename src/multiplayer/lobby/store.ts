import { create } from 'zustand';
import { useTaskStore } from '../../state/task-store';
import { lobbyUrl, useFriendsStore } from '../open';
import { useRoomStore } from '../store';
import { tell } from '../../ui/hud/store';
import { gameWords } from '../ui/words';
import { LobbyLine } from './line';
import { LINES_KEPT, LOBBY, WHY } from './protocol';
import type { LobbyLineOfChat, Person } from './protocol';

// The lobby as the screens see it. Nothing here throws: without the server the
// numbers are simply not there, and the game goes on.

export interface Invitation {
  from: Person;
  code: string;
  /** What he would like to play. */
  game: string | undefined;
}
interface LobbyState {
  /** Undefined: no lobby at the moment. */
  count: { now: number; today: number } | undefined;
  you: string | undefined;
  people: readonly Person[];
  lines: readonly LobbyLineOfChat[];
  muted: Readonly<Record<string, true>>;
  problem: string | undefined;
  /** Somebody asks you to play with him. */
  invitation: Invitation | undefined;
  /** Whom you have asked; no answer yet. */
  asked: Readonly<Record<string, true>>;
  /** The screen is open. */
  open: boolean;
  /** Lines since it was closed. */
  unread: number;
  enter: (name: string) => void;
  quit: () => void;
  say: (text: string) => void;
  report: (line: number) => void;
  mute: (id: string, on: boolean) => void;
  /** Into your room; without one it is made first, and its panel shows the link. */
  invite: (id: string, game?: string) => Promise<void>;
  /** "I look for players" for a game or 'any'; nothing takes the sign down. */
  look: (game: string | undefined) => void;
  answer: (yes: boolean) => Promise<void>;
  show: (open: boolean) => void;
}

/** An invitation waits so long. */
export const INVITED_MS = 45_000;
/** The sign comes down by itself: nobody waits for so long and has not gone. */
export const LOOKS_MS = 15 * 60_000;

let line: LobbyLine | undefined;
/** The name that was typed; said again when the line comes back. */
let name: string | undefined;
let waits: ReturnType<typeof setTimeout> | undefined;
let signs: ReturnType<typeof setTimeout> | undefined;

/** Random, for this tab only: the same place again after loading the page. */
const key = () => {
  const fresh = () => crypto.randomUUID();
  try {
    const kept = sessionStorage.getItem('fast-lahore.lobby') ?? fresh();
    sessionStorage.setItem('fast-lahore.lobby', kept);
    return kept;
  } catch {
    return fresh();
  }
};
/** Is it the first time today? Only the day is kept, and only in this browser. */
const firstToday = () => {
  try {
    const day = new Date(Date.now() + 5 * 3_600_000).toISOString().slice(0, 10);
    const first = localStorage.getItem('fast-lahore.lobby-day') !== day;
    localStorage.setItem('fast-lahore.lobby-day', day);
    return first;
  } catch {
    return false;
  }
};
const EMPTY = { you: undefined, people: [], lines: [], asked: {} };
const without = <T>(all: Readonly<Record<string, T>>, id: string) =>
  Object.fromEntries(Object.entries(all).filter(([k]) => k !== id));
/** Friends are drawn and the panel of the room is open (../open.ts). */
const friendsAreLoaded = async () => {
  await useFriendsStore.getState().open();
  return useFriendsStore.getState().on;
};
/** The name of the game that somebody looks players for; it may be unknown here. */
export const wordOf = (game: string) =>
  gameWords(game, '')?.title ?? 'any game';
const notify = (text: string) => useTaskStore.getState().notify(text);

export const useLobbyStore = create<LobbyState>((set, get) => ({
  count: undefined,
  ...EMPTY,
  muted: {},
  problem: undefined,
  invitation: undefined,
  open: false,
  unread: 0,
  enter: (as) => {
    name = as;
    set({ problem: undefined });
    if (!line?.send({ t: 'enter', name: as, key: key() }))
      set({ problem: 'The lobby cannot be reached. Try again later.' });
  },
  quit: () => {
    name = undefined;
    line?.send({ t: 'quit' });
    set({ ...EMPTY, invitation: undefined, problem: undefined, unread: 0 });
  },
  say: (text) => {
    set({ problem: undefined });
    if (!line?.send({ t: 'say', text }))
      set({ problem: 'Not sent: the line to the lobby is gone.' });
  },
  report: (id) => void line?.send({ t: 'report', line: id }),
  mute: (id, on) =>
    set(({ muted }) => ({
      muted: on ? { ...muted, [id]: true } : without(muted, id),
    })),
  look: (game) => {
    clearTimeout(signs);
    if (get().people.find((p) => p.id === get().you)?.looks === game) return;
    set({ problem: undefined });
    if (!line?.send({ t: 'look', ...(game && { game }) })) return;
    if (game) signs = setTimeout(() => get().look(undefined), LOOKS_MS);
  },
  invite: async (id, game) => {
    const room = useRoomStore.getState();
    const as = name;
    if (room.status === 'joining' || !as) return;
    set(({ asked }) => ({
      problem: undefined,
      asked: { ...asked, [id]: true },
    }));
    const send = (code: string) =>
      line?.send({ t: 'invite', to: id, code, ...(game && { game }) });
    if (room.code) return void send(room.code);
    if (!(await friendsAreLoaded()))
      return set(({ asked }) => ({ asked: without(asked, id) }));
    // No room yet: make one, and send its code as soon as it is there.
    const stop = useRoomStore.subscribe((s) => {
      if (s.status === 'joining') return;
      stop();
      if (s.code) send(s.code);
      else
        set(({ asked }) => ({ problem: s.problem, asked: without(asked, id) }));
    });
    room.create(5, as);
  },
  answer: async (yes) => {
    const { invitation } = get();
    if (!invitation) return;
    clearTimeout(waits);
    set({ invitation: undefined });
    line?.send({ t: 'answer', to: invitation.from.id, yes });
    const as = name;
    if (yes) get().look(undefined);
    if (!yes || !as || !(await friendsAreLoaded())) return;
    const room = useRoomStore.getState();
    if (room.code === invitation.code) return;
    if (room.code) room.leave();
    useRoomStore.getState().join(invitation.code, as);
  },
  show: (open) => set({ open, unread: 0, problem: undefined }),
}));

/** The game stands: be counted. Gives back how to end it. */
export function startLobby(): () => void {
  if (!lobbyUrl || line) return () => undefined;
  const { setState: set, getState: get } = useLobbyStore;
  const mine = new LobbyLine(lobbyUrl, {
    open: () => {
      line?.send({ t: 'here', v: LOBBY, first: firstToday() });
      if (name) line?.send({ t: 'enter', name, key: key() });
    },
    lost: () => set({ count: undefined, ...EMPTY }),
    message: (m) => {
      if (m.t === 'count') set({ count: { now: m.now, today: m.today } });
      else if (m.t === 'welcome')
        set({
          you: m.you,
          people: m.people,
          lines: m.lines,
          problem: undefined,
        });
      else if (m.t === 'come')
        set(({ people }) => ({
          people: [...people.filter((p) => p.id !== m.who.id), m.who],
        }));
      else if (m.t === 'look') {
        const { people, you, muted } = get();
        const who = people.find((p) => p.id === m.id);
        if (!who) return;
        const now: Person = {
          id: who.id,
          name: who.name,
          ...(m.game && { looks: m.game }),
        };
        set({ people: people.map((p) => (p === who ? now : p)) });
        // Told to those in the list who do not play already.
        if (m.game && m.id !== you && !muted[m.id])
          tell(`${who.name} looks for players: ${wordOf(m.game)}`, 'friend');
      } else if (m.t === 'gone')
        set(({ people, asked, invitation }) => ({
          people: people.filter((p) => p.id !== m.id),
          asked: without(asked, m.id),
          invitation: invitation?.from.id === m.id ? undefined : invitation,
        }));
      else if (m.t === 'line')
        set(({ lines, open, unread, muted }) => ({
          lines: [...lines, m.line].slice(-LINES_KEPT),
          unread: open || muted[m.line.from] ? unread : unread + 1,
        }));
      else if (m.t === 'hide')
        set(({ lines }) => ({ lines: lines.filter((l) => l.id !== m.line) }));
      else if (m.t === 'noted') set({ problem: 'Thank you, it is noted.' });
      else if (m.t === 'invite') {
        if (get().muted[m.from.id]) return;
        // One at a time: the first one is answered first.
        if (get().invitation)
          return void line?.send({ t: 'answer', to: m.from.id, yes: false });
        set({ invitation: { from: m.from, code: m.code, game: m.game } });
        clearTimeout(waits);
        waits = setTimeout(() => void get().answer(false), INVITED_MS);
      } else if (m.t === 'answer') {
        set(({ asked }) => ({ asked: without(asked, m.from.id) }));
        if (m.yes) get().look(undefined);
        notify(
          m.yes
            ? `${m.from.name} is coming to your room.`
            : `${m.from.name} cannot play now.`,
        );
      } else {
        set({
          problem: WHY[m.why],
          ...(m.why === 'away' || m.why === 'fast' ? { asked: {} } : {}),
        });
        if (m.why === 'name' || m.why === 'taken' || m.why === 'twice')
          name = undefined;
        // It would be refused again and again.
        if (m.end && (m.why === 'version' || m.why === 'twice')) {
          mine.close();
          set({ count: undefined, ...EMPTY });
        }
      }
    },
  });
  line = mine;
  return () => {
    mine.close();
    line = undefined;
    name = undefined;
    clearTimeout(waits);
    clearTimeout(signs);
    set({ count: undefined, ...EMPTY, invitation: undefined, open: false });
  };
}
