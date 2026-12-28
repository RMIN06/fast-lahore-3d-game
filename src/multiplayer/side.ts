import { create } from 'zustand';
import { z } from 'zod';
import { readKept, writeKept } from '../systems/keep';
import type { SharedGame } from './contract';
import { isIn } from './games/court';
import { SHARED_GAMES } from './games';
import { CHAT_LENGTH, plain, TEAM_NAME_LENGTH } from './net/notes';
import type { Note, Settings } from './net/notes';
import { PHRASES } from './protocol';
import type { Match, Offer } from './protocol';
import { useRoomStore, wire } from './store';

// What friends tell each other beside the room server: the start screen of the
// leader, who is still looking at the tutorial, typed chat, and who plays alone
// so that others may watch. Nothing of it is stored by the server.

/** What counts now is said this often, because a note may be lost. */
export const SAY_AGAIN_MS = 2500;
/** Not said for this long: it is over. */
export const FORGET_MS = 9000;
/** An offer that would run out while somebody still gets ready is made again. */
const RENEW_MS = 5000;
const RENEWALS = 5;
const CHAT_KEPT = 60;
/** A line of chat goes out twice: one packet may be dropped while three speak. */
const CHAT_AGAIN_MS = 700;
const CHAT_GAP_MS = 400;

export interface ChatLine {
  key: string;
  from: string;
  /** As he was called then: he may have left. */
  name: string;
  text: string;
  /** performance.now() */
  at: number;
}
/** A friend who plays alone. */
export interface Solo {
  match: Match;
  settings: Settings;
  heard: number;
}

export interface SideState {
  /** The start screen of this offer, or of the match that came out of it. */
  settings: { id: number; s: Settings } | undefined;
  /** Who looks at the tutorial now, you too. */
  films: Readonly<Record<string, boolean>>;
  /** Your own rows (`mine`), by "game row"; kept in this browser. */
  own: Readonly<Record<string, number>>;
  chat: readonly ChatLine[];
  /** Friends who play alone and can be watched, by player id. */
  solos: Readonly<Record<string, Solo>>;
  /** Your own game against the computer that the others may watch. */
  solo: { match: Match; settings: Settings } | undefined;
  /** What you watch: a friend's own game, or the match of the room ('room'). */
  watching: string | undefined;
  /** Who watches the match you are in or your own game. */
  viewers: readonly string[];

  /** Leader only: an option of the start screen. */
  choose: (row: string, option: number) => void;
  /** Leader only. */
  nameTeam: (team: 0 | 1, name: string) => void;
  /** Everybody for himself, also during the match. */
  chooseOwn: (game: string, row: string, option: number) => void;
  film: (on: boolean) => void;
  say: (text: string) => boolean;
  /** Without `settings` your own game has those you chose last. */
  playSolo: (game: string, mode: string, settings?: Settings) => void;
  changeSolo: (settings: Settings) => void;
  endSolo: () => void;
  watch: (whom: string) => void;
  stopWatching: () => void;
}

/** Whose words you do not want: the store of the voices says it (it needs a browser). */
export const ears = { muted: (() => false) as (id: string) => boolean };

const FIRST_NAMES: [string, string] = ['Team A', 'Team B'];
const OWN_KEY = 'friends-own-setup';
const SETUP_KEY = 'friends-setup';
const numbers = z.record(z.string(), z.number().int().min(0).max(30));
const keptSetup = z.record(
  z.string(),
  z.object({ rows: numbers, names: z.tuple([z.string(), z.string()]) }),
);

const gameOf = (id: string): SharedGame | undefined =>
  SHARED_GAMES.find((g) => g.id === id);

/** What stands on the start screen at first: as this leader had it the last time. */
export function firstSettings(game: string): Settings {
  const kept = readKept(SETUP_KEY, keptSetup, {})[game];
  const rows: Record<string, number> = {};
  for (const r of gameOf(game)?.setup ?? []) {
    if (r.mine) continue;
    const at = kept?.rows[r.id];
    rows[r.id] = at !== undefined && r.options[at] ? at : r.first;
  }
  const names = kept?.names.map((n) => plain(n).slice(0, TEAM_NAME_LENGTH));
  return {
    rows,
    names: [names?.[0] || FIRST_NAMES[0], names?.[1] || FIRST_NAMES[1]],
  };
}

/** The option chosen in a row, as this player sees it. */
export function choiceOf(
  game: string,
  s: Settings,
  row: string,
): number | undefined {
  const r = gameOf(game)?.setup?.find((x) => x.id === row);
  if (!r) return undefined;
  const at = r.mine
    ? useSideStore.getState().own[`${game} ${row}`]
    : s.rows[row];
  return at !== undefined && r.options[at] ? at : r.first;
}

const NOTHING = {
  settings: undefined,
  films: {},
  chat: [],
  solos: {},
  solo: undefined,
  watching: undefined,
  viewers: [],
} satisfies Partial<SideState>;

/** "I watch nothing any more": no match has this number. */
const NO_MATCH = 0;
const viewed = new Map<string, number>();
/** Nobody of these looks on any more. */
function unview(gone: readonly string[]) {
  if (gone.filter((id) => viewed.delete(id)).length)
    useSideStore.setState({ viewers: [...viewed.keys()] });
}
const heardChat = new Set<string>();
let said = 0;
let lastSaid = -Infinity;
let soloCount = 0;

export const useSideStore = create<SideState>((set, get) => {
  const change = (next: (s: Settings) => Settings) => {
    const { offer, you, leader } = useRoomStore.getState();
    const { settings } = get();
    if (!offer || !settings || you !== leader || settings.id !== offer.id)
      return;
    const s = next(settings.s);
    set({ settings: { id: offer.id, s } });
    keep(offer.game, s);
    tellSettings();
  };
  return {
    ...NOTHING,
    own: readKept(OWN_KEY, numbers, {}),
    choose: (row, option) =>
      change((s) => ({ ...s, rows: { ...s.rows, [row]: option } })),
    nameTeam: (team, name) =>
      change((s) => {
        const names: [string, string] = [...s.names];
        names[team] =
          plain(name).slice(0, TEAM_NAME_LENGTH).trim() || FIRST_NAMES[team];
        return { ...s, names };
      }),
    chooseOwn: (game, row, option) => {
      const own = { ...get().own, [`${game} ${row}`]: option };
      set({ own });
      writeKept(OWN_KEY, own);
    },
    film: (on) => {
      const { offer, you } = useRoomStore.getState();
      if (!offer || !you || Boolean(get().films[you]) === on) return;
      set({ films: { ...get().films, [you]: on } });
      wire.sendNote({ k: 'film', id: offer.id, on }, 'film');
    },
    say: (text) => {
      const { status, you } = useRoomStore.getState();
      const line = plain(text).slice(0, CHAT_LENGTH).trim();
      const now = performance.now();
      if (status !== 'in' || !you || !line || now - lastSaid < CHAT_GAP_MS)
        return false;
      lastSaid = now;
      // Another number after the page was loaded again, so that nobody takes it for an old one.
      said = Math.max(said + 1, Date.now() % 1e9);
      const note: Note = { k: 'chat', n: said, text: line };
      wire.sendNote(note);
      setTimeout(() => wire.sendNote(note), CHAT_AGAIN_MS);
      addLine(you, said, line);
      return true;
    },
    playSolo: (game, mode, settings = firstSettings(game)) => {
      const { you, match } = useRoomStore.getState();
      const g = gameOf(game);
      if (!you || !g?.alone || (match && isIn(match, you))) return;
      soloCount += 1;
      set({
        watching: undefined,
        viewers: [],
        solo: {
          match: {
            // Never the number of a match of the room, and never the same as one before.
            id: -((Date.now() % 1e9) * 10 + (soloCount % 10)),
            game,
            mode,
            sides: g.sides,
            seed: Math.floor(Math.random() * 2 ** 31),
            teams: [[{ id: you }], [{ bot: 1 }]],
            captains: [you, null],
            host: you,
          },
          settings,
        },
      });
      viewed.clear();
      // The names of two teams are for games with friends.
      keep(game, { ...settings, names: firstSettings(game).names });
      tellSolo();
    },
    changeSolo: (settings) => {
      const { solo } = get();
      if (!solo) return;
      set({ solo: { ...solo, settings } });
      const { game } = solo.match;
      keep(game, { ...settings, names: firstSettings(game).names });
      tellSolo();
    },
    endSolo: () => {
      if (!get().solo) return;
      set({ solo: undefined, viewers: [] });
      wire.sendNote({ k: 'solo' }, 'solo');
    },
    watch: (watching) => {
      if (get().solo) return;
      set({ watching });
      tellView();
    },
    stopWatching: () => {
      if (!get().watching) return;
      set({ watching: undefined });
      wire.sendNote({ k: 'view', id: NO_MATCH }, 'view');
    },
  };
});

const keep = (game: string, s: Settings) =>
  writeKept(SETUP_KEY, { ...readKept(SETUP_KEY, keptSetup, {}), [game]: s });

function addLine(from: string, n: number | string, text: string) {
  const key = `${from}:${n}`;
  if (heardChat.has(key)) return;
  heardChat.add(key);
  const { chat } = useSideStore.getState();
  const { peers } = useRoomStore.getState();
  const name = peers.find((p) => p.id === from)?.name ?? 'Somebody';
  const line = { key, from, name, text, at: performance.now() };
  useSideStore.setState({ chat: [...chat, line].slice(-CHAT_KEPT) });
}

/** Whom you watch may have stopped: his next game is a new question. */
function setSolos(solos: SideState['solos']) {
  const { watching } = useSideStore.getState();
  const over = watching && watching !== 'room' && !solos[watching];
  useSideStore.setState({ solos, ...(over && { watching: undefined }) });
}

/** The match that you watch, as far as it is known now. */
export function watchedMatch(): Match | undefined {
  const { watching, solos } = useSideStore.getState();
  if (!watching) return undefined;
  return watching === 'room'
    ? useRoomStore.getState().match
    : solos[watching]?.match;
}

// ------------------------------------------------------- what is said again

function tellSettings() {
  const { offer, match, you, leader } = useRoomStore.getState();
  const { settings } = useSideStore.getState();
  if (!settings) return;
  const mine =
    (offer?.id === settings.id && leader === you) ||
    (match?.id === settings.id && match.host === you);
  if (mine) wire.sendNote({ k: 'set', id: settings.id, s: settings.s }, 'set');
}
function tellSolo() {
  const { solo } = useSideStore.getState();
  if (solo)
    wire.sendNote({ k: 'solo', match: solo.match, s: solo.settings }, 'solo');
}
function tellView() {
  const match = watchedMatch();
  if (match) wire.sendNote({ k: 'view', id: match.id }, 'view');
}

function hear(from: string, note: Note) {
  const side = useSideStore.getState();
  const room = useRoomStore.getState();
  switch (note.k) {
    case 'set':
      if (from === room.leader || from === room.match?.host)
        if (note.id === room.offer?.id || note.id === room.match?.id)
          useSideStore.setState({ settings: { id: note.id, s: note.s } });
      return;
    case 'film':
      if (note.id === room.offer?.id)
        useSideStore.setState({ films: { ...side.films, [from]: note.on } });
      return;
    case 'chat':
      if (!ears.muted(from)) addLine(from, note.n, note.text);
      return;
    case 'solo': {
      const solos = { ...side.solos };
      if (note.match && note.s)
        solos[from] = {
          match: note.match,
          settings: note.s,
          heard: Date.now(),
        };
      else delete solos[from];
      return setSolos(solos);
    }
    case 'view': {
      const mine = side.solo?.match.id ?? room.match?.id;
      if (note.id !== mine) return unview([from]);
      const fresh = !viewed.has(from);
      viewed.set(from, Date.now());
      if (!fresh) return;
      useSideStore.setState({ viewers: [...viewed.keys()] });
      tellSettings();
    }
  }
}

let renewed = 0;
let runsOut = Infinity;
/** What you said to the offer of this game, which may only be made again. */
let answered: { game: string; yes: boolean } | undefined;

function renew(offer: Offer) {
  const { you, leader, peers, offerGame } = useRoomStore.getState();
  const { films } = useSideStore.getState();
  if (you !== leader || renewed >= RENEWALS) return;
  if (Date.now() < runsOut - RENEW_MS) return;
  const waits = peers.some(
    (p) =>
      !p.away &&
      films[p.id] &&
      !offer.joined.includes(p.id) &&
      !offer.declined.includes(p.id),
  );
  if (!waits && !films[you!]) return;
  renewed += 1;
  offerGame(offer.game, offer.mode, offer.sides, offer.most);
}

function onTimer() {
  const { status, offer, peers } = useRoomStore.getState();
  if (status !== 'in' || !peers.length) return;
  const side = useSideStore.getState();
  tellSettings();
  tellSolo();
  tellView();
  if (offer) {
    const { you } = useRoomStore.getState();
    // Also that it is closed: that word may be lost, or came for the offer before.
    const on = side.films[you!];
    if (on !== undefined)
      wire.sendNote({ k: 'film', id: offer.id, on }, 'film');
    renew(offer);
  }
  const now = Date.now();
  const alive = Object.entries(side.solos).filter(
    ([, s]) => now - s.heard < FORGET_MS,
  );
  if (alive.length !== Object.keys(side.solos).length)
    setSolos(Object.fromEntries(alive));
  unview([...viewed].flatMap(([id, at]) => (now - at >= FORGET_MS ? id : [])));
}

// Also when this is fetched in the middle of a room in which nothing changes.
let timer =
  useRoomStore.getState().status === 'off'
    ? undefined
    : setInterval(onTimer, SAY_AGAIN_MS);

useRoomStore.subscribe((s, was) => {
  const side = useSideStore.getState();
  if (s.status === 'off') {
    if (was.status === 'off') return;
    clearInterval(timer);
    timer = undefined;
    viewed.clear();
    heardChat.clear();
    answered = undefined;
    return useSideStore.setState(NOTHING);
  }
  timer ??= setInterval(onTimer, SAY_AGAIN_MS);
  if (s.offer !== was.offer && s.offer) {
    const { offer } = s;
    runsOut = Date.now() + offer.left;
    if (offer.id !== was.offer?.id) {
      const again = was.offer?.game === offer.game && was.leader === s.leader;
      if (!again) {
        renewed = 0;
        answered = undefined;
      }
      const own = s.leader === s.you;
      const before = again ? side.settings?.s : undefined;
      useSideStore.setState({
        films: again ? side.films : {},
        settings: own
          ? { id: offer.id, s: before ?? firstSettings(offer.game) }
          : before && { id: offer.id, s: before },
      });
      if (own) tellSettings();
      else if (
        again &&
        answered?.game === offer.game &&
        !offer.joined.includes(s.you!)
      )
        s.answer(answered.yes);
    }
    const yes = offer.joined.includes(s.you!);
    if (yes || offer.declined.includes(s.you!))
      answered = { game: offer.game, yes };
    else if (offer.id === was.offer?.id) answered = undefined;
  }
  // The first leader has left, and his settings never came here.
  if (s.offer && s.leader === s.you && s.leader !== was.leader) {
    const { id, game } = s.offer;
    if (useSideStore.getState().settings?.id !== id)
      useSideStore.setState({ settings: { id, s: firstSettings(game) } });
    tellSettings();
  }
  if (s.said !== was.said)
    for (const [id, said] of Object.entries(s.said))
      if (said && said !== was.said[id] && !ears.muted(id))
        addLine(id, `said${said.at}`, PHRASES[said.phrase]);
  if (s.match !== was.match) {
    const { match } = s;
    if (match?.id !== was.match?.id) {
      viewed.clear();
      useSideStore.setState({ viewers: [], films: {} });
    }
    // The match with friends comes before everything else.
    if (match && isIn(match, s.you)) {
      side.endSolo();
      side.stopWatching();
    } else if (!match && side.watching === 'room') side.stopWatching();
  }
  if (s.peers !== was.peers) {
    const here = new Set(s.peers.map((p) => p.id));
    unview([...viewed.keys()].filter((id) => !here.has(id)));
    const solos = Object.entries(side.solos).filter(([id]) => here.has(id));
    if (solos.length !== Object.keys(side.solos).length)
      setSolos(Object.fromEntries(solos));
  }
});
wire.onNote(hear);
