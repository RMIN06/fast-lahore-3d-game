import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_AVATAR } from '../../systems/save';
import { PROTOCOL, speakerByte } from '../protocol';
import { Hub } from '../server/hub';
import type { Line } from '../server/hub';
import { pack } from '../voice/packet';
import { Turn } from '../voice/turn';
import { isNote, NoteReader, NoteSender, Places } from './notes';
import type { Note } from './notes';

// Pages of a room with the real room server between them: how much of the voices
// is lost while a match is watched, and what comes through beside them.

/** One way, page to server or back (ms); each message a little different, in order. */
const WAY = 40;
const JITTER = 15;

const luck = (seed: number) => () => {
  seed = (seed * 1664525 + 1013904223) % 2 ** 32;
  return seed / 2 ** 32;
};

class Page {
  readonly places = new Places();
  readonly voices = new Map<string, number>();
  readonly got: { from: string; note: Note; at: number }[] = [];
  private readonly readers = new Map<string, NoteReader>();
  private spoke = -Infinity;
  private up = 0;
  private down = 0;
  id = '';
  spoken = 0;
  private readonly line: Line;
  readonly notes: NoteSender;
  private readonly turn: Turn;

  constructor(
    private readonly hub: Hub,
    private readonly random: () => number,
    code?: string,
  ) {
    this.line = {
      send: (data) => {
        if (typeof data === 'string') {
          const m = JSON.parse(data);
          if (m.t === 'welcome')
            Object.assign(this, { id: m.you, code: m.code });
          return;
        }
        this.down = Math.max(this.down, Date.now() + this.way());
        setTimeout(() => this.hear(data), this.down - Date.now());
      },
      close: () => expect.fail('the server closed a line'),
      keep: () => undefined,
    };
    hub.open(this.line, 'A');
    const me = { v: PROTOCOL, name: 'Ali', look: DEFAULT_AVATAR };
    hub.message(
      this.line,
      JSON.stringify(
        code ? { t: 'join', code, ...me } : { t: 'create', size: 8, ...me },
      ),
    );
    this.notes = new NoteSender(
      this.out,
      () => Date.now() - this.spoke < 500,
      () => Date.now(),
      this.places,
    );
    this.turn = new Turn(this.out, this.places.full);
  }
  code = '';
  private way = () => WAY + this.random() * JITTER;
  private out = (packet: Uint8Array) => {
    this.up = Math.max(this.up, Date.now() + this.way());
    setTimeout(() => this.hub.message(this.line, packet), this.up - Date.now());
  };
  private hear(data: Uint8Array) {
    const from = `p${data[0]}`;
    expect(speakerByte(from)).toBe(data[0]);
    this.places.hear(from, !isNote(data.subarray(1)));
    const bytes = data.subarray(1);
    if (!isNote(bytes)) {
      this.voices.set(from, (this.voices.get(from) ?? 0) + 1);
      return;
    }
    let reader = this.readers.get(from);
    if (!reader) this.readers.set(from, (reader = new NoteReader()));
    const note = reader.read(bytes);
    if (note) this.got.push({ from, note, at: Date.now() });
  }
  /** Talks for `on` ms and is quiet for `off` ms, by turns. */
  talk(on: () => number, off: () => number) {
    const piece = pack(
      0,
      [1, 2, 3].map(() => new Uint8Array(80)),
    );
    const word = (left: number) => {
      if (left <= 0) return void setTimeout(() => word(on()), off());
      this.spoken += 1;
      this.spoke = Date.now();
      this.turn.send(piece);
      setTimeout(() => word(left - 60), 60);
    };
    setTimeout(() => word(on()), 200 + this.random() * 500);
  }
}

/** A host whose match four friends watch, and so many of the others who talk. */
function room(talkers: number, always: boolean, seconds = 60) {
  const random = luck(7 + talkers);
  const between = (a: number, b: number) => () => a + random() * (b - a);
  const hub = new Hub(() => undefined);
  const host = new Page(hub, random);
  const others = Array.from(
    { length: 5 },
    () => new Page(hub, random, host.code),
  );
  const [viewer] = others.slice(-1) as [Page];
  const speaking = others.slice(0, talkers);
  for (const p of speaking)
    p.talk(always ? () => 1e9 : between(800, 4000), between(500, 2500));
  let made = 0;
  const event = (k: string, length: number, key?: string) =>
    host.notes.send(
      {
        k: 'play',
        m: 1,
        from: 'p1',
        e: { k, n: (made += 1), x: 'x'.repeat(length) },
      },
      key,
    );
  const begin = Date.now();
  const said: number[] = [];
  const timers = [
    // As futsal: where everybody is ten times a second, and a shot now and then.
    setInterval(() => event('s', 700, 'p1 s'), 100),
    setInterval(() => event('shot', 60), 1500),
    // Those who watch say so, and the last of them writes.
    ...others.map((p) =>
      setInterval(
        () => p.notes.send({ k: 'view', id: 1 }, 'view', { again: true }),
        2500,
      ),
    ),
    setInterval(() => {
      viewer.notes.send({ k: 'chat', n: said.length, text: 'Salam' });
      said.push(Date.now());
    }, 4100),
  ];
  vi.advanceTimersByTime(seconds * 1000);
  timers.forEach(clearInterval);
  const end = Date.now();
  vi.advanceTimersByTime(4000);
  const plays = viewer.got.filter((g) => g.note.k === 'play');
  const times = [begin, ...plays.map((p) => p.at).filter((t) => t < end), end];
  const gaps = times.slice(1).map((t, i) => t - times[i]!);
  const spoken = speaking.reduce((n, p) => n + p.spoken, 0);
  // The viewer is nobody who talks, so he hears them all.
  const heard = speaking.reduce(
    (n, p) => n + (viewer.voices.get(p.id) ?? 0),
    0,
  );
  const lines = new Map<number, number>();
  for (const { note, at } of host.got)
    if (note.k === 'chat' && !lines.has(note.n)) lines.set(note.n, at);
  const waits = [...lines].map(([n, at]) => at - said[n]!);
  return {
    voiceLost: spoken ? Math.round((1 - heard / spoken) * 1000) / 10 : 0,
    playsASecond: Math.round((plays.length / seconds) * 10) / 10,
    longestGap: Math.max(...gaps),
    shots: plays.filter((p) => (p.note as { e: { k: string } }).e.k === 'shot')
      .length,
    chat: `${lines.size}/${said.length}`,
    chatWait: Math.max(0, ...waits),
  };
}

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

// Before the voices went first, the same minutes gave: 2 talkers 3.2 % of the voice
// lost, 3 talkers 22 %, three at once all the time 33 %, and of 14 lines of chat
// 14, 10, 6 and 0 came through.
describe('a watched match beside the voices', () => {
  it.each([
    { talkers: 0, always: false },
    { talkers: 1, always: false },
    { talkers: 1, always: true },
  ])('is as smooth as without them: $talkers, always $always', (r) => {
    const seen = room(r.talkers, r.always);
    expect(seen.voiceLost).toBeLessThan(1);
    expect(seen.playsASecond).toBeGreaterThan(7);
    expect(seen.longestGap).toBeLessThan(300);
    expect(seen).toMatchObject({ shots: 40, chat: '14/14' });
    expect(seen.chatWait).toBeLessThan(1000);
  });
  it.each([false, true])(
    'goes in pieces while two talk, always %s',
    (always) => {
      const seen = room(2, always);
      expect(seen.voiceLost).toBeLessThan(1);
      expect(seen.longestGap).toBeLessThan(2500);
      // No shot is lost, also when its first try was.
      expect(seen).toMatchObject({ shots: 40, chat: '14/14' });
      expect(seen.chatWait).toBeLessThan(1500);
    },
  );
  it('waits for a pause while three talk, and nothing but time is lost', () => {
    const seen = room(3, false);
    expect(seen.voiceLost).toBeLessThan(4);
    expect(seen.playsASecond).toBeGreaterThan(2);
    expect(seen).toMatchObject({ shots: 40, chat: '14/14' });
  });
  it('never cuts off three who all talk without a pause', () => {
    expect(room(3, true).voiceLost).toBeLessThan(1);
  });
});
