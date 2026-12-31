import { isIn } from './games/court';
import { create } from 'zustand';
import { guestName } from '../account/store';
import { useAppStore } from '../state/app-store';
import type { RoomState, RoomWire } from './contract';
import { RoomLine } from './net/line';
import { isNote, NoteReader, NoteSender, Places } from './net/notes';
import type { HowToSend, Note } from './net/notes';
import { isNew, lookOnLine, Wardrobe, wearNote } from './net/wear';
import {
  BEAT_MS,
  MAX_EVENT,
  PROTOCOL,
  REFUSALS,
  codeSchema,
  nameSchema,
  speakerByte,
} from './protocol';
import type {
  ClientMessage,
  GroupSize,
  Peer,
  Sample,
  ServerMessage,
} from './protocol';
import { Turn } from './voice/turn';

// The room as the rest of the game sees it. Nothing here throws: what fails
// ends in `problem`, and the game goes on alone.

/** Missing in a published game without a room server. */
export const roomsUrl: string | undefined =
  (import.meta.env.VITE_ROOMS_URL as string | undefined) ||
  (import.meta.env.DEV ? 'ws://127.0.0.1:8787' : undefined);

/** Voice that has to wait is of no use any more. */
const MAX_WAITING = 16 * 1024;

/** A hidden tab draws nothing, so nobody plays there. After this the others go on alone. */
const HIDDEN_MS = 60_000;

let line: RoomLine | undefined;
let beat: ReturnType<typeof setInterval> | undefined;
let hiddenSince: number | undefined;
/** The match this player left or ended: said again until the server has heard it. */
let out: { id: number; done: boolean } | undefined;

const ALONE = {
  status: 'off',
  code: undefined,
  size: undefined,
  you: undefined,
  leader: undefined,
  peers: [],
  offer: undefined,
  match: undefined,
  wished: undefined,
  said: {},
} satisfies Partial<RoomState>;

// The way back to the own place also after loading the page again; the browser
// forgets it with the tab.
const tokenKey = (code: string) => `fast-lahore.room.${code}`;
const readToken = (code: string) => {
  try {
    return sessionStorage.getItem(tokenKey(code)) ?? undefined;
  } catch {
    return undefined;
  }
};
const keepToken = (code: string, token: string) => {
  try {
    sessionStorage.setItem(tokenKey(code), token);
  } catch {
    // Without storage there is no way back after loading the page again.
  }
};

const ears = <T extends unknown[]>() => {
  const all = new Set<(...args: T) => void>();
  return {
    tell: (...args: T) => all.forEach((fn) => fn(...args)),
    on: (fn: (...args: T) => void) => {
      all.add(fn);
      return () => void all.delete(fn);
    },
  };
};
const moves = ears<[id: string, samples: Sample[]]>();
const plays = ears<[from: string, event: unknown]>();
const voices = ears<[from: string, sound: Uint8Array]>();
const notes = ears<[from: string, note: Note]>();
/** When a piece of your own voice went out last. */
let spoke = -Infinity;
const readers = new Map<string, NoteReader>();
const places = new Places();
const sendBytes = (packet: Uint8Array) =>
  line?.sendBytes(packet as Uint8Array<ArrayBuffer>);
const sender: NoteSender = new NoteSender(
  sendBytes,
  () => Date.now() - spoke < 500,
  () => Date.now(),
  places,
  () => useRoomStore.getState().status === 'in',
);
const turn = new Turn((packet) => {
  if (line && line.waiting() < MAX_WAITING) sendBytes(packet);
}, places.full);
const wardrobe = new Wardrobe();
/** Nothing of one room goes into the next. */
const forgetLine = () => {
  sender.clear();
  turn.clear();
  places.clear();
  readers.clear();
  wardrobe.clear();
};
/** Your own clothes for all in the room. */
const sayWear = (again: boolean) => {
  const look = useAppStore.getState().profile?.avatar;
  if (line && look) sender.send(wearNote(look), 'wear', { again });
};

export const useRoomStore = create<RoomState>((set, get) => {
  const enter = (
    name: string,
    first: { t: 'create'; size: GroupSize } | { t: 'join'; code: string },
  ) => {
    if (get().status !== 'off') return;
    const refuse = (problem: string) => set({ problem });
    if (!roomsUrl) return refuse('Playing with friends is not open yet.');
    const known = nameSchema.safeParse(name);
    if (!known.success)
      return refuse('Write a name with 1 to 20 letters first.');
    const look = useAppStore.getState().profile?.avatar;
    if (!look) return refuse('Start the game first.');
    const me = {
      v: PROTOCOL,
      name: known.data,
      look: lookOnLine(look),
    } as const;
    set({ ...ALONE, status: 'joining', problem: undefined });
    out = hiddenSince = undefined;
    clearInterval(beat);
    forgetLine();
    beat = setInterval(onBeat, BEAT_MS);
    line = new RoomLine(
      roomsUrl,
      first.t === 'create'
        ? { ...first, ...me }
        : { ...first, ...me, token: readToken(first.code) },
      {
        message: hear,
        voice: (packet) => {
          const from = get().peers.find((p) => speakerByte(p.id) === packet[0]);
          if (!from) return;
          const bytes = packet.subarray(1);
          places.hear(from.id, !isNote(bytes));
          if (!isNote(bytes)) return voices.tell(from.id, bytes);
          let reader = readers.get(from.id);
          if (!reader) readers.set(from.id, (reader = new NoteReader()));
          const note = reader.read(bytes);
          if (note?.k === 'wear') {
            wardrobe.hear(from.id, note);
            set({ peers: get().peers.map((p) => wardrobe.dress(p)) });
          } else if (note) notes.tell(from.id, note);
        },
        lost: () => set({ status: 'lost' }),
        ended: (problem) => {
          line = undefined;
          clearInterval(beat);
          forgetLine();
          set({ ...ALONE, problem });
        },
      },
    );
  };

  const hear = (m: ServerMessage) => {
    const { peers } = get();
    switch (m.t) {
      case 'welcome':
        keepToken(m.code, m.token);
        set({
          status: 'in',
          code: m.code,
          size: m.size,
          you: m.you,
          leader: m.leader,
          peers: m.peers.map((p) => wardrobe.dress(p)),
          offer: m.offer,
          match: m.match,
          problem: undefined,
        });
        sayWear(false);
        return sayOut();
      case 'peer': {
        const known = peers.find((p) => p.id === m.peer.id);
        const peer = wardrobe.dress(m.peer);
        const next = (p: Peer) => (p.id === peer.id ? peer : p);
        set({ peers: known ? peers.map(next) : [...peers, peer] });
        if (isNew(known, peer) && peer.id !== get().you) sayWear(true);
        return;
      }
      case 'gone':
        if (m.id === get().you)
          return line?.end('Nothing happened for a long time, so you left.');
        readers.delete(m.id);
        wardrobe.forget(m.id);
        places.forget(m.id);
        return set({ peers: peers.filter((p) => p.id !== m.id) });
      case 'leader':
        return set({ leader: m.id });
      case 'moved':
        return moves.tell(m.id, m.s);
      case 'said':
        return set({
          said: {
            ...get().said,
            [m.id]: { phrase: m.phrase, at: performance.now() },
          },
        });
      case 'offer':
        return set({ offer: m.offer });
      case 'wished':
        return set({ wished: { id: m.id, game: m.game } });
      case 'alone':
        return set({
          problem:
            'Nobody joined. Offer the game again when your friends are ready.',
        });
      case 'match':
        set({ match: m.match });
        return sayOut();
      case 'play':
        if (m.match === get().match?.id) plays.tell(m.from, m.e);
        return;
      case 'refused':
        return set({ problem: REFUSALS[m.why] });
    }
  };

  const send = (m: ClientMessage) => void line?.send(m);

  const sayOut = () => {
    const { match, you, leader } = get();
    if (!match || match.id !== out?.id) return;
    if (out.done && (match.host === you || leader === you))
      send({ t: 'done', match: match.id });
    else if (isIn(match, you)) send({ t: 'quit', match: match.id });
  };
  const goOut = (done: boolean) => {
    const { match } = get();
    if (!match) return;
    out = { id: match.id, done };
    sayOut();
  };

  const onBeat = () => {
    sayOut();
    const { match, you } = get();
    if (!document.hidden) {
      hiddenSince = undefined;
      if (match?.host === you && match && isIn(match, you)) send({ t: 'here' });
      return;
    }
    hiddenSince ??= Date.now();
    if (!match || !isIn(match, you) || match.id === out?.id) return;
    if (Date.now() - hiddenSince < HIDDEN_MS) return;
    goOut(false);
    set({ problem: 'You were away for long. Your friends play on.' });
  };

  return {
    ...ALONE,
    status: 'off',
    create: (size, name) => {
      if (guestName()) set({ problem: REFUSALS.guest });
      else enter(name, { t: 'create', size });
    },
    join: (text, name) => {
      const code = codeSchema.safeParse(text.trim().toUpperCase());
      if (code.success) enter(name, { t: 'join', code: code.data });
      else if (get().status === 'off') set({ problem: REFUSALS['no-room'] });
    },
    leave: () => {
      line?.close();
      line = undefined;
      clearInterval(beat);
      forgetLine();
      set({ ...ALONE, problem: undefined });
    },
    say: (phrase) => send({ t: 'say', phrase }),
    remove: (id) => send({ t: 'remove', id }),
    lead: (id) => send({ t: 'lead', id }),
    report: (id) => send({ t: 'report', id }),
    offerGame: (game, mode, sides, most) => {
      set({ problem: undefined });
      send({ t: 'offer', game, mode, sides, most });
    },
    arrange: ({ teams, captains, spare }) => {
      const { offer } = get();
      if (offer) send({ t: 'teams', offer: offer.id, teams, captains, spare });
    },
    wish: (game) => send({ t: 'wish', game }),
    begin: () => {
      const { offer } = get();
      if (offer) send({ t: 'begin', offer: offer.id });
    },
    answer: (yes) => {
      const { offer } = get();
      if (offer) send({ t: 'answer', offer: offer.id, yes });
    },
    pick: (pick) => {
      const { match } = get();
      if (match) send({ t: 'pick', match: match.id, pick });
    },
    quitMatch: () => goOut(false),
    endMatch: () => goOut(true),
  };
});

/** What the core of the rooms knows beside the rest of the game. */
export interface CoreWire extends RoomWire {
  sendNote: (note: Note, key?: string, how?: HowToSend) => void;
  /** When your own voice went out last (Date.now()). */
  spoke: () => number;
  /** Three others have the line: nothing else comes through. */
  full: () => boolean;
}
export const wire: CoreWire = {
  sendMoves: (s) => void line?.send({ t: 'move', s }),
  sendPlay: (e) => {
    const { match } = useRoomStore.getState();
    if (!line || !match) return false;
    if ((JSON.stringify(e) ?? '').length > MAX_EVENT) return false;
    return line.send({ t: 'play', match: match.id, e });
  },
  sendVoice: (sound) => {
    spoke = Date.now();
    if (line) turn.send(sound);
  },
  spoke: () => spoke,
  full: places.full,
  onMoves: moves.on,
  onPlay: plays.on,
  onVoice: voices.on,
  sendNote: (note, key, how) => {
    if (line) sender.send(note, key, how);
    else how?.done?.(false);
  },
  onNote: notes.on,
};

declare global {
  interface Window {
    /** Development only, for tests. */
    __room?: { store: typeof useRoomStore; wire: RoomWire };
  }
}
if (import.meta.env.DEV && typeof window !== 'undefined')
  window.__room = { store: useRoomStore, wire };
