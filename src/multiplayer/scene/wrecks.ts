import * as driving from '../../driving/api';
import { driveEvents, TOUCH } from '../../driving/events';
import type { Crash } from '../../driving/events';
import type { Sharing, Stand, Wreck } from '../../driving/sharing';
import { FIRST_DELAY_MS } from '../net/track';
import { MOST_CARS } from '../net/notes';
import type { Note } from '../net/notes';
import type { Peer } from '../protocol';
import { useRoomStore, wire } from '../store';

// Vehicles look the same for all in a room: dents, smoke and fire, those that were
// pushed or lie on the ground, and glass that breaks. Whoever drives says what has
// happened, and every page shows it with its own code (src/driving/sharing.ts).
// Hedges need no word: each page lays them down under the vehicle it sees.

/** Looked at so often (ms). */
const LOOK_MS = 250;
/** Slower crashes nobody hears from afar, and glass stays whole (m/s). */
const HEARD = 5;
/** One crash for each of these (ms). */
const CRASH_MS = 250;
/** His vehicle was not seen here in this time: then its parking place says which it is (ms). */
const LATE_MS = 3000;
/** So long something waits until it can be shown (ms). */
const WAITS_MS = 120_000;

type Item =
  | { k: 'car'; w: Wreck }
  | { k: 'stand'; s: Stand; rests: boolean }
  | { k: 'home'; id: string }
  | { k: 'crash'; c: Crash };
type Waiting = Item & { from: string; at: number };

const idOf = (i: Item): string | undefined =>
  i.k === 'car'
    ? i.w.id
    : i.k === 'stand'
      ? i.s.id
      : i.k === 'home'
        ? i.id
        : '';

/** What a note says, one thing after the other. */
export function itemsOf(note: Note): Item[] {
  switch (note.k) {
    case 'car':
      return note.v.map((w) => ({ k: 'car', w }));
    case 'stand':
      return note.v.map(([id, x, y, z, yaw, lean]) => ({
        k: 'stand',
        s: { id, x, y, z, yaw, lean },
        rests: note.r,
      }));
    case 'home':
      return [{ k: 'home', id: note.id }];
    case 'crash': {
      const { x, y, z, nx, nz, v } = note;
      const what = note.w ? 'wall' : 'thing';
      return [
        {
          k: 'crash',
          c: { vehicle: '', driven: false, speed: v, x, y, z, nx, nz, what },
        },
      ];
    }
    default:
      return [];
  }
}

/** One of those who were there tells a newcomer how the vehicles are: the first of them. */
export function tellsNewcomers(
  you: string | undefined,
  peers: readonly Peer[],
  fresh: ReadonlySet<string>,
): boolean {
  const n = (id: string) => Number(id.slice(1));
  return (
    you !== undefined &&
    peers.every((p) => p.away || fresh.has(p.id) || n(p.id) > n(you))
  );
}

/** At most so many in one note. */
export const inPieces = <T>(all: readonly T[], most = MOST_CARS): T[][] =>
  Array.from({ length: Math.ceil(all.length / most) }, (_, i) =>
    all.slice(i * most, (i + 1) * most),
  );

const rows = (all: readonly Stand[]) =>
  all.map((s): [string, number, number, number, number, number] => [
    s.id,
    s.x,
    s.y,
    s.z,
    s.yaw,
    s.lean,
  ]);

export class Wrecks {
  private waiting: Waiting[] = [];
  private next = 0;
  private crashed = -Infinity;
  /** Somebody has come who knows nothing yet. */
  private all = false;
  private readonly stops: (() => void)[];

  constructor(
    /** So much later than its news a friend is drawn here (ms). */
    private readonly delayOf: (id: string) => number | undefined,
    private readonly sharing: () => Sharing | undefined = driving.sharing,
    private readonly now: () => number = () => performance.now(),
  ) {
    this.stops = [
      wire.onNote((from, note) => this.hear(from, note)),
      driveEvents.onCrash((c) => this.crash(c)),
      driveEvents.onHome((id) => {
        this.forget(id);
        if (this.company()) wire.sendNote({ k: 'home', id });
      }),
      useRoomStore.subscribe((s, was) => {
        if (s.status !== 'in') return;
        // Back after a lost line: what happened here meanwhile nobody knows.
        if (was.status === 'lost') this.all = true;
        if (s.peers === was.peers) return;
        const before = new Map(was.peers.map((p) => [p.id, p.away]));
        const fresh = new Set(
          s.peers.flatMap((p) =>
            !p.away && before.get(p.id) !== false ? [p.id] : [],
          ),
        );
        if (fresh.size && tellsNewcomers(s.you, s.peers, fresh))
          this.all = true;
      }),
    ];
  }

  private company = () => useRoomStore.getState().peers.length > 0;

  private hear(from: string, note: Note): void {
    const at = this.now() + (this.delayOf(from) ?? FIRST_DELAY_MS);
    for (const item of itemsOf(note)) {
      const id = idOf(item);
      // Newer than what could not be shown yet; and it is not sent home any more.
      if (id)
        this.waiting = this.waiting.filter(
          (w) =>
            idOf(w) !== id ||
            w.at > this.now() ||
            (w.k !== item.k && w.k !== 'home'),
        );
      this.waiting.push({ ...item, from, at });
    }
  }
  private forget(id: string): void {
    this.waiting = this.waiting.filter((w) => idOf(w) !== id);
  }

  private crash(c: Crash): void {
    const heard = c.what === 'thing' ? TOUCH : HEARD; // a pole counts its hits
    if (!c.driven || c.what === 'bush' || c.speed < heard) return;
    const now = this.now();
    if (now - this.crashed < CRASH_MS || !this.company()) return;
    this.crashed = now;
    const short = (v: number) => Math.round(v * 100) / 100;
    wire.sendNote({
      k: 'crash',
      x: short(c.x),
      y: short(c.y),
      z: short(c.z),
      nx: short(c.nx),
      nz: short(c.nz),
      v: Math.min(20, short(c.speed)),
      w: c.what === 'wall',
    });
  }

  /** Every picture. */
  update(): void {
    const sharing = this.sharing();
    if (!sharing) return;
    const now = this.now();
    if (this.waiting.length)
      this.waiting = this.waiting.filter(
        (w) =>
          w.at > now ||
          (!this.show(sharing, w, now - w.at) && now - w.at < WAITS_MS),
      );
    if (now < this.next) return;
    this.next = now + LOOK_MS;
    this.tell(sharing);
  }

  /** @returns true when it is done */
  private show(sharing: Sharing, w: Waiting, age: number): boolean {
    switch (w.k) {
      case 'car':
        return sharing.take(w.from, w.w, age > LATE_MS);
      case 'stand':
        return sharing.put(w.s, w.rests);
      case 'home': {
        const how = sharing.home(w.id);
        // He may still be on his way out of it.
        return how === 'done' || (how === 'ridden' && age > LATE_MS);
      }
      case 'crash':
        driveEvents.seen(w.c);
        return true;
    }
  }

  private tell(sharing: Sharing): void {
    // Asked also when nobody is there: it is known then what is old.
    const { slide, rest } = sharing.stands();
    const { status } = useRoomStore.getState();
    if (status !== 'in' || !this.company()) return;
    const { all } = this;
    this.all = false;
    for (const v of inPieces(sharing.wrecks(all)))
      wire.sendNote({ k: 'car', v });
    // Of those that slide only the newest word counts.
    if (slide.length)
      wire.sendNote(
        { k: 'stand', v: rows(slide.slice(0, MOST_CARS)), r: false },
        'stand',
      );
    const still = all ? sharing.moved() : rest;
    for (const v of inPieces(rows(still)))
      wire.sendNote({ k: 'stand', v, r: true });
  }

  dispose(): void {
    this.stops.forEach((f) => f());
    this.waiting = [];
  }
}
