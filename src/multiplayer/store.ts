import { create } from 'zustand';
import { useAppStore } from '../state/app-store';
import type { RoomState, RoomWire } from './contract';
import { RoomLine } from './net/line';
import {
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

// The room as the rest of the game sees it. Nothing here throws: what fails
// ends in `problem`, and the game goes on alone.

/** Missing in a published game without a room server. */
export const roomsUrl: string | undefined =
  (import.meta.env.VITE_ROOMS_URL as string | undefined) ||
  (import.meta.env.DEV ? 'ws://127.0.0.1:8787' : undefined);

/** Voice that has to wait is of no use any more. */
const MAX_WAITING = 16 * 1024;

let line: RoomLine | undefined;

const ALONE = {
  status: 'off',
  code: undefined,
  size: undefined,
  you: undefined,
  leader: undefined,
  peers: [],
  offer: undefined,
  match: undefined,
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
    const me = { v: PROTOCOL, name: known.data, look } as const;
    set({ ...ALONE, status: 'joining', problem: undefined });
    line = new RoomLine(
      roomsUrl,
      first.t === 'create'
        ? { ...first, ...me }
        : { ...first, ...me, token: readToken(first.code) },
      {
        message: hear,
        voice: (packet) => {
          const from = get().peers.find((p) => speakerByte(p.id) === packet[0]);
          if (from) voices.tell(from.id, packet.subarray(1));
        },
        lost: () => set({ status: 'lost' }),
        ended: (problem) => {
          line = undefined;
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
        return set({
          status: 'in',
          code: m.code,
          size: m.size,
          you: m.you,
          leader: m.leader,
          peers: m.peers,
          offer: m.offer,
          match: m.match,
          problem: undefined,
        });
      case 'peer': {
        const known = peers.some((p) => p.id === m.peer.id);
        const next = (p: Peer) => (p.id === m.peer.id ? m.peer : p);
        return set({ peers: known ? peers.map(next) : [...peers, m.peer] });
      }
      case 'gone':
        if (m.id === get().you)
          return line?.end('Nothing happened for a long time, so you left.');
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
      case 'match':
        return set({ match: m.match });
      case 'play':
        if (m.match === get().match?.id) plays.tell(m.from, m.e);
        return;
      case 'refused':
        return set({ problem: REFUSALS[m.why] });
    }
  };

  const send = (m: ClientMessage) => void line?.send(m);

  return {
    ...ALONE,
    status: 'off',
    create: (size, name) => enter(name, { t: 'create', size }),
    join: (text, name) => {
      const code = codeSchema.safeParse(text.trim().toUpperCase());
      if (code.success) enter(name, { t: 'join', code: code.data });
      else if (get().status === 'off') set({ problem: REFUSALS['no-room'] });
    },
    leave: () => {
      line?.close();
      line = undefined;
      set({ ...ALONE, problem: undefined });
    },
    say: (phrase) => send({ t: 'say', phrase }),
    remove: (id) => send({ t: 'remove', id }),
    lead: (id) => send({ t: 'lead', id }),
    offerGame: (game, mode, sides) => {
      set({ problem: undefined });
      send({ t: 'offer', game, mode, sides });
    },
    begin: () => {
      const { offer } = get();
      if (offer) send({ t: 'begin', offer: offer.id });
    },
    answer: (yes) => {
      const { offer } = get();
      if (offer) send({ t: 'answer', offer: offer.id, yes });
    },
    quitMatch: () => {
      const { match } = get();
      if (match) send({ t: 'quit', match: match.id });
    },
    endMatch: () => {
      const { match } = get();
      if (match) send({ t: 'done', match: match.id });
    },
  };
});

export const wire: RoomWire = {
  sendMoves: (s) => void line?.send({ t: 'move', s }),
  sendPlay: (e) => {
    const { match } = useRoomStore.getState();
    if (!line || !match) return false;
    if ((JSON.stringify(e) ?? '').length > MAX_EVENT) return false;
    return line.send({ t: 'play', match: match.id, e });
  },
  sendVoice: (sound) => {
    if (line && line.waiting() < MAX_WAITING)
      line.sendBytes(sound as Uint8Array<ArrayBuffer>);
  },
  onMoves: moves.on,
  onPlay: plays.on,
  onVoice: voices.on,
};

declare global {
  interface Window {
    /** Development only, for tests. */
    __room?: { store: typeof useRoomStore; wire: RoomWire };
  }
}
if (import.meta.env.DEV && typeof window !== 'undefined')
  window.__room = { store: useRoomStore, wire };
