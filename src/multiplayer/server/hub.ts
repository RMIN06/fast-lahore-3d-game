import {
  ASLEEP_MS,
  CODE_LENGTH,
  CODE_LETTERS,
  MAX_EVENT,
  MAX_TEXT,
  MAX_VOICE,
  PROTOCOL,
  clientMessage,
  speakerByte,
} from '../protocol';
import type {
  ClientMessage,
  Refusal,
  Sample,
  ServerMessage,
  Who,
} from '../protocol';
import { Room } from './room';
import type { RoomData } from './room';

// Some rooms and the lines to their players. Knows nothing of Cloudflare and
// writes nothing about players into any log.

/** What a line has to remember while the server sleeps. */
export interface Note {
  /** First letter of the rooms here. */
  letter: string;
  /** Last sign of life; before the first message, when it was opened. */
  active: number;
  code?: string;
  id?: string;
  last?: Sample | undefined;
  who?: Who;
}
export interface Line {
  send: (data: string | Uint8Array) => void;
  close: (code: number, why: string) => void;
  keep: (note: Note) => void;
}
/** `data` undefined: the room is gone. */
export type SaveRoom = (code: string, data: RoomData | undefined) => void;

// ponytail: 23 hubs with 10 rooms each, so 230 rooms at once; a second letter
// of the code in the hub's name makes 23 times as many.
export const MAX_ROOMS = 10;
export const HELLO_MS = 10_000;
const MAX_SPEAKERS = 3;
/** Quiet for this long: the turn to speak is free again. */
const SPEAKING_MS = 400;
/** A sign of life is written down this often at most. */
const NOTE_MS = 60_000;

/** These change nothing that is stored; `leave` comes only once. */
const FREE: ReadonlySet<ClientMessage['t']> = new Set([
  'move',
  'say',
  'play',
  'here',
  'leave',
]);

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
  take(n: number, now: number): boolean {
    const gained = Math.max(0, (now - this.at) / 1000) * this.perSecond;
    this.left = Math.min(this.burst, this.left + gained);
    this.at = now;
    if (this.left < n) return false;
    this.left -= n;
    return true;
  }
}

class Guest {
  readonly messages = new Bucket(30, 60);
  readonly says = new Bucket(2, 2);
  /** What changes the room is written to the store, and that is dear. */
  readonly changes = new Bucket(1, 10);
  readonly voice = new Bucket(6 * 1024, 12 * 1024);
  /** What was dropped; when this is used up the line is closed. */
  readonly patience = new Bucket(15, 200);
  readonly nonsense = new Bucket(0.1, 10);
  constructor(readonly note: Note) {}
}

interface Open {
  room: Room;
  lines: Map<string, Line>;
  /** Who is heard now, and the time of the last sound. */
  speakers: Map<string, number>;
}

export class Hub {
  private readonly rooms = new Map<string, Open>();
  private readonly guests = new Map<Line, Guest>();

  constructor(
    private readonly save: SaveRoom,
    private readonly now: () => number = Date.now,
    private readonly reported: (guest: string, by: string) => void = () =>
      undefined,
  ) {}

  /** After a sleep: rooms from the store, lines that are still open. */
  restore(rooms: RoomData[], lines: [Line, Note][]) {
    for (const data of rooms) this.add(data).room.changed = false;
    for (const [line, note] of lines) {
      const open = note.code && this.rooms.get(note.code);
      const seat = open && note.id && open.room.seat(note.id);
      if (note.id && !seat) {
        line.close(1001, 'gone');
        continue;
      }
      this.guests.set(line, new Guest(note));
      if (!open || !seat) continue;
      open.lines.set(seat.id, line);
      seat.last = note.last ?? seat.last;
    }
    // The server itself was started again: those lines are lost.
    for (const { room, lines: here } of this.rooms.values())
      for (const seat of [...room.data.seats])
        if (!here.has(seat.id)) room.lost(seat.id, this.now());
    this.store();
  }

  open(line: Line, letter: string, who?: Who) {
    const guest = new Guest({
      letter,
      active: this.now(),
      ...(who && { who }),
    });
    this.guests.set(line, guest);
    line.keep(guest.note);
  }

  closed(line: Line) {
    const guest = this.guests.get(line);
    this.guests.delete(line);
    const open = this.rooms.get(guest?.note.code ?? '');
    const id = guest?.note.id;
    if (!open || !id) return;
    open.lines.delete(id);
    open.speakers.delete(id);
    open.room.lost(id, this.now());
    this.store();
  }

  message(line: Line, data: string | Uint8Array) {
    const guest = this.guests.get(line);
    if (!guest) return;
    const now = this.now();
    if (typeof data !== 'string') return this.voice(line, guest, data, now);
    if (!guest.messages.take(1, now)) return this.tooMuch(line, guest, now);
    const raw = data.length <= MAX_TEXT ? parse(data) : undefined;
    const read = clientMessage.safeParse(raw);
    if (!guest.note.id) {
      if (read.success) this.hello(line, guest, read.data, now);
      else
        this.refuse(
          line,
          raw instanceof Object && 'v' in raw && raw.v !== PROTOCOL
            ? 'version'
            : 'invalid',
        );
    } else if (read.success) this.inside(line, guest, read.data, now);
    else if (!guest.nonsense.take(1, now)) this.drop(line, 'nonsense');
    this.store();
  }

  /** Everything whose time has come. */
  tick() {
    const now = this.now();
    for (const [line, { note }] of [...this.guests]) {
      if (!note.id) {
        if (now >= note.active + HELLO_MS) this.end(line, 'silent');
      } else if (now >= note.active + ASLEEP_MS) {
        write(line, { t: 'gone', id: note.id, why: 'lost' });
        this.rooms.get(note.code!)?.room.leave(note.id, 'lost', now);
        this.end(line, 'asleep');
      }
    }
    for (const [code, { room }] of [...this.rooms]) {
      room.tick(now);
      if (!room.over(now)) continue;
      this.rooms.delete(code);
      this.save(code, undefined);
    }
    this.store();
  }

  /** When `tick` is needed next; Infinity: nobody is here. */
  next(): number {
    let at = Infinity;
    for (const { note } of this.guests.values())
      at = Math.min(at, note.active + (note.id ? ASLEEP_MS : HELLO_MS));
    for (const { room } of this.rooms.values()) at = Math.min(at, room.next());
    return at;
  }

  private add(data: RoomData): Open {
    const lines = new Map<string, Line>();
    const room = new Room(data, (to, message) => {
      const line = lines.get(to);
      if (!line) return;
      write(line, message);
      if (message.t === 'refused' && message.end) this.end(line, message.why);
    });
    const open: Open = { room, lines, speakers: new Map() };
    this.rooms.set(data.code, open);
    return open;
  }

  private store() {
    for (const [code, { room }] of this.rooms) {
      if (!room.changed) continue;
      room.changed = false;
      this.save(code, room.data);
    }
  }

  private hello(line: Line, guest: Guest, m: ClientMessage, now: number) {
    if (m.t !== 'create' && m.t !== 'join') return this.refuse(line, 'invalid');
    const { who } = guest.note;
    if (who === 'banned' || who === 'login') return this.refuse(line, who);
    // A guest plays under the ID of the game, whatever the page says.
    const visitor = who?.startsWith('Guest-') ? who : undefined;
    let open: Open | undefined;
    if (m.t === 'create') {
      if (visitor) return this.refuse(line, 'guest');
      if (this.rooms.size >= MAX_ROOMS) return this.refuse(line, 'busy');
      let code: string;
      do code = newCode(guest.note.letter);
      while (this.rooms.has(code));
      open = this.add(Room.data(code, m.size, now));
    } else open = this.rooms.get(m.code);
    if (!open) return this.refuse(line, 'no-room');
    const seat = open.room.enter(
      visitor ?? m.name,
      m.look,
      m.t === 'join' ? m.token : undefined,
      Boolean(visitor),
    );
    if (typeof seat === 'string') return this.refuse(line, seat);
    // The same player again while his old line only seems to be open.
    const old = open.lines.get(seat.id);
    if (old) this.end(old, 'replaced');
    open.lines.set(seat.id, line);
    guest.note.code = open.room.data.code;
    guest.note.id = seat.id;
    guest.note.last = seat.last;
    guest.note.active = now;
    line.keep(guest.note);
    open.room.greet(seat, now);
  }

  private inside(line: Line, guest: Guest, m: ClientMessage, now: number) {
    const open = this.rooms.get(guest.note.code!);
    if (!open || m.t === 'create' || m.t === 'join') return;
    if (m.t === 'say' && !guest.says.take(1, now)) return;
    if (!FREE.has(m.t) && !guest.changes.take(1, now))
      return this.tooMuch(line, guest, now);
    if (m.t === 'play' && (JSON.stringify(m.e) ?? '').length > MAX_EVENT)
      return;
    if (m.t === 'move') guest.note.last = m.s.at(-1);
    this.alive(line, guest, now, m.t === 'move');
    open.room.hear(guest.note.id!, m, now);
    if (m.t === 'leave') this.end(line, 'left');
    if (m.t === 'report') this.report(open, guest.note, m.id);
  }

  /** Only students report, and only a guest who is here with them. */
  private report({ room }: Open, { who }: Note, id: string) {
    const seat = room.seat(id);
    const by = who?.startsWith('student:') && who.slice('student:'.length);
    if (by && seat?.guest) this.reported(seat.name, by);
  }
  /** Out of every room here, for good. */
  ban(guest: string) {
    for (const [line, { note }] of [...this.guests]) {
      if (note.who !== guest) continue;
      if (note.id)
        this.rooms.get(note.code!)?.room.leave(note.id, 'removed', this.now());
      this.refuse(line, 'banned');
    }
    this.store();
  }

  private voice(line: Line, guest: Guest, sound: Uint8Array, now: number) {
    const { id, code } = guest.note;
    const open = this.rooms.get(code ?? '');
    if (!id || !open) return this.refuse(line, 'invalid');
    if (!sound.length || sound.length > MAX_VOICE) {
      if (!guest.nonsense.take(1, now)) this.drop(line, 'nonsense');
      return;
    }
    // Tiny packets are work too.
    if (!guest.voice.take(Math.max(sound.length, 128), now))
      return this.tooMuch(line, guest, now);
    const { speakers, lines } = open;
    for (const [who, at] of speakers)
      if (now - at > SPEAKING_MS) speakers.delete(who);
    if (!speakers.has(id) && speakers.size >= MAX_SPEAKERS) return;
    speakers.set(id, now);
    this.alive(line, guest, now, false);
    const out = new Uint8Array(sound.length + 1);
    out[0] = speakerByte(id);
    out.set(sound, 1);
    for (const [who, other] of lines) if (who !== id) other.send(out);
  }

  private alive(line: Line, { note }: Guest, now: number, moved: boolean) {
    if (!moved && now - note.active < NOTE_MS) return;
    note.active = now;
    line.keep(note);
  }

  private tooMuch(line: Line, guest: Guest, now: number) {
    if (!guest.patience.take(1, now)) this.drop(line, 'too much');
  }

  private refuse(line: Line, why: Refusal) {
    write(line, { t: 'refused', why, end: true });
    this.end(line, why);
  }

  /** Close, and the place is kept as after any lost connection. */
  private drop(line: Line, why: string) {
    this.closed(line);
    this.forget(line);
    line.close(1008, why);
  }

  /** A dead line may stay "closing" over a sleep: then it must not get the place. */
  private forget(line: Line) {
    line.keep({ letter: '', active: this.now() });
  }

  /** Close a line that has no place any more. */
  private end(line: Line, why: string) {
    const note = this.guests.get(line)?.note;
    const open = this.rooms.get(note?.code ?? '');
    if (open && note?.id && open.lines.get(note.id) === line) {
      open.lines.delete(note.id);
      open.speakers.delete(note.id);
    }
    this.guests.delete(line);
    this.forget(line);
    line.close(1000, why);
  }
}

const write = (line: Line, message: ServerMessage) =>
  line.send(JSON.stringify(message));

const parse = (text: string): unknown => {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
};

export const anyLetter = () =>
  CODE_LETTERS[Math.floor(Math.random() * CODE_LETTERS.length)]!;
const newCode = (letter: string) =>
  letter + Array.from({ length: CODE_LENGTH - 1 }, anyLetter).join('');
