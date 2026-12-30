import {
  DEAD_MS,
  LINES_KEPT,
  MOST_LOBBY,
  lobbyMessage,
} from '../lobby/protocol';
import type {
  LobbyLineOfChat,
  LobbyMessage,
  LobbyServerMessage,
  Person,
  Why,
} from '../lobby/protocol';
import { badName, hasAddress, hasBadWord } from './words';

// The lobby: everybody who is online, one open chat, invitations to a room.
// Like hub.ts it knows nothing of Cloudflare and writes nothing into any log. The
// chat is never stored: the last lines of a player are in the memory of his own
// connection and are gone with it, or a little later.

/** What a connection remembers while the server sleeps (16 KB at most). */
export interface LobbyNote {
  /** The address, made unreadable (lobby-worker.ts); only for limits. */
  from: string;
  since: number;
  /** Has said "here", so it is counted. */
  here?: boolean;
  /** The same as long as the connection lives, also under another name. */
  me?: string;
  /** While he is in the list. */
  id?: string;
  name?: string;
  entered?: number;
  /** Looks for players for this game. */
  looks?: string;
  /** Whom he has invited and when: the answer may come after a sleep. */
  asked?: [who: string, at: number][];
  /** His own last lines. */
  lines: { id: number; text: string; at: number; hidden?: true }[];
  /** Who has reported him, and when. */
  reports: [who: string, at: number][];
}
export interface LobbySocket {
  send: (data: string) => void;
  close: (code: number, why: string) => void;
  keep: (note: LobbyNote) => void;
  /** When it last gave a sign of life by itself. */
  sign: () => number;
}
/** All that is ever written down: two numbers, and who is silent until when. */
export interface LobbyStore {
  day: string;
  today: number;
  silent: Record<string, number>;
}

export const MOST_HERE = 600;
/** A whole campus may have one address. */
export const MOST_OF_ONE = 80;
/** New connections of one address in a minute. */
export const MOST_JOINS = 60;
/** So many lines in so long a time. */
export const SAYS = 5,
  SAYS_MS = 30_000;
/** One reads first (ms). */
export const FIRST_MS = 4_000;
/** So many different people, in so long a time: silent for a while. */
export const REPORTS = 3,
  REPORTS_MS = 15 * 60_000,
  SILENT_MS = 30 * 60_000;
/** Only who has been here for a while can report (ms). */
export const REPORTER_MS = 20_000;
/** The same person is asked again after this. */
const ASK_AGAIN_MS = 30_000;
/** Open questions of one person. */
const MOST_ASKED = 12;
const SWEEP_MS = 60_000;

/** So many a second, and `burst` at once. */
class Bucket {
  private left: number;
  private at = 0;
  constructor(
    private readonly perSecond: number,
    private readonly burst: number,
  ) {
    this.left = burst;
  }
  take(now: number): boolean {
    const gained = Math.max(0, (now - this.at) / 1000) * this.perSecond;
    this.left = Math.min(this.burst, this.left + gained);
    this.at = now;
    if (this.left < 1) return false;
    this.left -= 1;
    return true;
  }
}

class Guest {
  readonly messages = new Bucket(1, 20);
  readonly names = new Bucket(1 / 20, 3);
  readonly invites = new Bucket(1 / 10, 5);
  readonly reports = new Bucket(1 / 60, 5);
  readonly looks = new Bucket(1 / 10, 4);
  constructor(readonly note: LobbyNote) {}
}

/** The day in Pakistan. */
export const dayOf = (now: number) =>
  new Date(now + 5 * 3_600_000).toISOString().slice(0, 10);

/** Sixteen letters that say nothing about the key they come from. */
export function idOf(key: string): string {
  let a = 0x811c9dc5,
    b = 0x9e3779b9;
  for (let i = 0; i < key.length; i += 1) {
    const c = key.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193);
    b = Math.imul(b ^ (c + (a >>> 13)), 0x85ebca6b);
  }
  const hex = (n: number) => (n >>> 0).toString(16).padStart(8, '0');
  return hex(a ^ (b >>> 15)) + hex(b ^ (a >>> 16));
}

export class Lobby {
  private readonly guests = new Map<LobbySocket, Guest>();
  private lines: (LobbyLineOfChat & { at: number })[] = [];
  private store: LobbyStore = { day: '', today: 0, silent: {} };
  private readonly joins = new Map<string, Bucket>();
  private swept = 0;
  private next = 0;

  constructor(
    private readonly save: (store: LobbyStore) => void,
    private readonly now: () => number = Date.now,
  ) {}

  /** After a sleep. */
  restore(
    store: LobbyStore | undefined,
    sockets: [LobbySocket, LobbyNote | null][],
  ) {
    if (store) this.store = store;
    for (const [socket, note] of sockets) {
      if (!note) continue;
      this.guests.set(socket, new Guest(note));
      if (note.id && note.name)
        for (const l of note.lines.filter((l) => !l.hidden))
          this.lines.push({ ...l, from: note.id, name: note.name });
    }
    this.lines.sort((a, b) => a.id - b.id);
    this.lines = this.lines.slice(-LINES_KEPT);
  }

  open(socket: LobbySocket, from: string) {
    const now = this.now();
    this.sweep(now);
    let joins = this.joins.get(from);
    if (!joins)
      this.joins.set(from, (joins = new Bucket(MOST_JOINS / 60, MOST_JOINS)));
    let same = 0;
    for (const g of this.guests.values()) if (g.note.from === from) same += 1;
    const guest = new Guest({ from, since: now, lines: [], reports: [] });
    this.guests.set(socket, guest);
    if (!joins.take(now) || same >= MOST_OF_ONE || this.guests.size > MOST_HERE)
      return this.refuse(socket, 'full');
    socket.keep(guest.note);
  }

  closed(socket: LobbySocket) {
    const guest = this.guests.get(socket);
    if (!guest) return;
    this.guests.delete(socket);
    const { id, here } = guest.note;
    if (id) this.all({ t: 'gone', id });
    if (here) this.count();
  }

  message(socket: LobbySocket, data: string) {
    const guest = this.guests.get(socket);
    if (!guest) return;
    const now = this.now();
    if (!guest.messages.take(now)) return this.drop(socket);
    const read =
      data.length <= MOST_LOBBY
        ? lobbyMessage.safeParse(parse(data))
        : undefined;
    if (!read?.success) {
      // The first word of another version is the only one that is answered.
      if (!guest.note.here) this.refuse(socket, 'version');
      return;
    }
    const m = read.data;
    if (m.t === 'here') return this.here(socket, guest, m.first, now);
    if (!guest.note.here) return this.refuse(socket, 'version');
    if (m.t === 'enter') return this.enter(socket, guest, m, now);
    if (!guest.note.id) return;
    if (m.t === 'quit') this.quit(socket, guest);
    else if (m.t === 'look') this.look(socket, guest, m.game, now);
    else if (m.t === 'say') this.say(socket, guest, m.text, now);
    else if (m.t === 'report') this.report(socket, guest, m.line, now);
    else this.between(socket, guest, m, now);
  }

  private here(socket: LobbySocket, guest: Guest, first: boolean, now: number) {
    if (guest.note.here) return;
    guest.note.here = true;
    socket.keep(guest.note);
    const day = dayOf(now);
    const newDay = this.store.day !== day;
    if (newDay) {
      this.store.day = day;
      this.store.today = 0;
    }
    if (first || newDay) {
      this.store.today += 1;
      this.write(now);
    }
    this.count();
  }

  private enter(
    socket: LobbySocket,
    guest: Guest,
    m: Extract<LobbyMessage, { t: 'enter' }>,
    now: number,
  ) {
    const { note } = guest;
    if (!guest.names.take(now)) return no(socket, 'fast');
    if (badName(m.name)) return no(socket, 'name');
    const id = (note.me ??= idOf(m.key));
    const like = (name: string) => name.toLowerCase().replace(/\s/g, '');
    for (const [other, g] of [...this.guests]) {
      if (other === socket || !g.note.id) continue;
      // The same tab again while its old line only seems to be open.
      if (g.note.id === id) this.refuse(other, 'twice');
      else if (like(g.note.name!) === like(m.name)) return no(socket, 'taken');
    }
    if (note.id) this.all({ t: 'gone', id: note.id });
    note.id = id;
    note.name = m.name;
    note.entered ??= now;
    // Another name is another sign.
    delete note.looks;
    socket.keep(note);
    this.all({ t: 'come', who: { id, name: m.name } }, socket);
    send(socket, {
      t: 'welcome',
      you: id,
      people: [...this.guests.values()].flatMap(({ note: n }) =>
        n.id ? [personOf(n)] : [],
      ),
      lines: this.lines.map(({ id, from, name, text }) => ({
        id,
        from,
        name,
        text,
      })),
    });
  }

  private quit(socket: LobbySocket, { note }: Guest) {
    this.all({ t: 'gone', id: note.id! });
    delete note.id;
    delete note.name;
    delete note.looks;
    socket.keep(note);
  }

  /** The sign "looks for players", up or down. */
  private look(
    socket: LobbySocket,
    guest: Guest,
    game: string | undefined,
    now: number,
  ) {
    const { note } = guest;
    if (note.looks === game) return;
    // Taking it down is always possible.
    if (game) {
      if ((this.store.silent[note.id!] ?? 0) > now) return no(socket, 'silent');
      if (!guest.looks.take(now)) return no(socket, 'fast');
      note.looks = game;
    } else delete note.looks;
    socket.keep(note);
    this.all({ t: 'look', id: note.id!, ...(game && { game }) });
  }

  private say(socket: LobbySocket, { note }: Guest, text: string, now: number) {
    if ((this.store.silent[note.id!] ?? 0) > now) return no(socket, 'silent');
    if (now < note.entered! + FIRST_MS) return no(socket, 'fast');
    const recent = note.lines.filter((l) => l.at > now - SAYS_MS);
    if (recent.length >= SAYS) return no(socket, 'fast');
    if (recent.at(-1)?.text.toLowerCase() === text.toLowerCase())
      return no(socket, 'same');
    if (hasAddress(text)) return no(socket, 'link');
    if (hasBadWord(text)) return no(socket, 'words');
    // Rises also after a sleep, when all lines are forgotten.
    const id = (this.next = Math.max(this.next + 1, now));
    note.lines = [...note.lines, { id, text, at: now }].slice(-SAYS);
    socket.keep(note);
    const line = { id, from: note.id!, name: note.name!, text };
    this.lines = [...this.lines, { ...line, at: now }].slice(-LINES_KEPT);
    this.all({ t: 'line', line });
  }

  private report(socket: LobbySocket, guest: Guest, id: number, now: number) {
    const me = guest.note.id!;
    const line = this.lines.find((l) => l.id === id);
    if (!line || line.from === me) return;
    if (now < guest.note.entered! + REPORTER_MS || !guest.reports.take(now))
      return no(socket, 'fast');
    send(socket, { t: 'noted' });
    const [whose, him] =
      [...this.guests].find(([, g]) => g.note.id === line.from) ?? [];
    // Who has gone already loses his line at the first report.
    if (!whose || !him) return this.hide(id);
    const { note } = him;
    note.reports = note.reports.filter(
      ([who, at]) => who !== me && at > now - REPORTS_MS,
    );
    note.reports.push([me, now]);
    if (note.reports.length >= REPORTS) {
      note.reports = [];
      this.store.silent[line.from] = now + SILENT_MS;
      this.write(now);
      for (const l of this.lines.filter((l) => l.from === line.from))
        this.hide(l.id);
      for (const l of note.lines) l.hidden = true;
      no(whose, 'silent');
    }
    whose.keep(note);
  }
  private hide(id: number) {
    this.lines = this.lines.filter((l) => l.id !== id);
    this.all({ t: 'hide', line: id });
  }

  /** From one to one: an invitation, and the answer to it. */
  private between(
    socket: LobbySocket,
    guest: Guest,
    m: Extract<LobbyMessage, { t: 'invite' | 'answer' }>,
    now: number,
  ) {
    const from: Person = { id: guest.note.id!, name: guest.note.name! };
    if (m.to === from.id) return;
    const [to, him] =
      [...this.guests].find(([, g]) => g.note.id === m.to) ?? [];
    if (!to || !him) return no(socket, 'away');
    if (m.t === 'invite') {
      if ((this.store.silent[from.id] ?? 0) > now) return no(socket, 'silent');
      const asked = guest.note.asked ?? [];
      const last = asked.find(([who]) => who === m.to)?.[1] ?? -Infinity;
      if (now - last < ASK_AGAIN_MS || !guest.invites.take(now))
        return no(socket, 'fast');
      guest.note.asked = [
        ...asked.filter(([who]) => who !== m.to),
        [m.to, now] as [string, number],
      ].slice(-MOST_ASKED);
      socket.keep(guest.note);
      const { code, game } = m;
      send(to, { t: 'invite', from, code, ...(game && { game }) });
    } else {
      // Only an answer to a question.
      const asked = him.note.asked ?? [];
      if (!asked.some(([who]) => who === from.id)) return;
      him.note.asked = asked.filter(([who]) => who !== from.id);
      to.keep(him.note);
      send(to, { t: 'answer', from, yes: m.yes });
    }
  }

  private count() {
    let now = 0;
    for (const g of this.guests.values()) if (g.note.here) now += 1;
    this.all({ t: 'count', now, today: Math.max(now, this.store.today) });
  }

  /** To everybody who is counted; people and lines only to those in the list. */
  private all(m: LobbyServerMessage, but?: LobbySocket) {
    const text = JSON.stringify(m);
    for (const [socket, { note }] of this.guests)
      if (socket !== but && (m.t === 'count' ? note.here : note.id))
        socket.send(text);
  }

  private write(now: number) {
    const { silent } = this.store;
    for (const [id, until] of Object.entries(silent))
      if (until <= now) delete silent[id];
    this.save(this.store);
  }

  /** Lines whose other end has gone without a word. */
  private sweep(now: number) {
    if (now - this.swept < SWEEP_MS) return;
    this.swept = now;
    this.joins.clear();
    for (const [socket, { note }] of [...this.guests])
      if (Math.max(note.since, socket.sign()) < now - DEAD_MS)
        this.drop(socket);
  }
  private drop(socket: LobbySocket) {
    this.closed(socket);
    socket.close(1008, 'bye');
  }
  private refuse(socket: LobbySocket, why: Why) {
    send(socket, { t: 'no', why, end: true });
    this.closed(socket);
    socket.close(1000, why);
  }
}

const personOf = ({ id, name, looks }: LobbyNote): Person => ({
  id: id!,
  name: name!,
  ...(looks && { looks }),
});
const send = (socket: LobbySocket, m: LobbyServerMessage) =>
  socket.send(JSON.stringify(m));
const no = (socket: LobbySocket, why: Why) => send(socket, { t: 'no', why });

const parse = (text: string): unknown => {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
};
