import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MAX_VOICE } from '../protocol';
import { nameProblem } from '../ui/words';
import { unpack } from '../voice/packet';
import {
  GIVE_UP_MS,
  isNote,
  isRollNumber,
  MAX_NOTE,
  MOST_ROWS,
  NoteReader,
  NoteSender,
  packNote,
  Places,
} from './notes';
import type { Note } from './notes';

const chat = (text: string, n = 1): Note => ({ k: 'chat', n, text });
const event = (length: number): Note => ({
  k: 'play',
  m: 3,
  from: 'p2',
  e: { k: 's', x: 'y'.repeat(length) },
});

describe('notes on the line of the voices', () => {
  it('come out as they went in, also in parts', () => {
    const reader = new NoteReader();
    for (const note of [chat('Salam, کیسے ہو؟'), event(5000)]) {
      const packets = packNote(7, note);
      expect(packets.every((p) => p.length <= MAX_VOICE && isNote(p))).toBe(
        true,
      );
      expect(packets.map((p) => reader.read(p)).at(-1)).toEqual(note);
    }
  });
  it('are no voice for a page that does not know them', () => {
    expect(unpack(packNote(1, chat('hello'))[0]!)).toBeUndefined();
  });
  it('with a missing part are dropped, and the next one is read', () => {
    const reader = new NoteReader();
    const long = packNote(1, event(5000));
    expect(reader.read(long[0]!)).toBeUndefined();
    expect(reader.read(long[2]!)).toBeUndefined();
    expect(reader.read(packNote(2, chat('next'))[0]!)).toEqual(chat('next'));
  });
  it('that are too long or not a note are nothing', () => {
    expect(packNote(1, event(MAX_NOTE))).toEqual([]);
    const reader = new NoteReader();
    const odd = packNote(1, { k: 'chat', n: 1, text: '' } as Note)[0]!;
    expect(reader.read(odd)).toBeUndefined();
    expect(reader.read(new Uint8Array([1, 0, 0, 1, 123]))).toBeUndefined();
  });
  it('chat is one line of plain words', () => {
    const read = new NoteReader().read(packNote(1, chat('a\n\u202e b'))[0]!);
    expect(read).toEqual(chat('a b'));
  });
});

describe('a page that sends nonsense', () => {
  const part = (n: number, i: number, many: number, bytes = 2044) => {
    const p = new Uint8Array(4 + bytes).fill(32);
    p.set([n, i, 0, many]);
    return p;
  };
  /** What the reader holds of notes that are not finished. */
  const held = (r: NoteReader) =>
    (r as unknown as { parts: Uint8Array[] }).parts.reduce(
      (sum, p) => sum + p.length,
      0,
    );
  it('cannot fill the memory with parts', () => {
    const reader = new NoteReader();
    for (let i = 0; i < 254; i += 1) reader.read(part(1, i, 255));
    expect(held(reader)).toBe(0);
    for (let n = 0; n < 50; n += 1)
      for (let i = 0; i < 5; i += 1) reader.read(part(n, i, 6));
    expect(held(reader)).toBeLessThanOrEqual(MAX_NOTE);
    reader.read(part(9, 0, 2));
    // A part of another length of note, and one with no parts at all.
    expect(reader.read(part(9, 1, 3))).toBeUndefined();
    expect(reader.read(part(9, 0, 0))).toBeUndefined();
    expect(held(reader)).toBe(0);
  });
  it('cannot send more rows or players than a game has', () => {
    const read = (note: unknown) =>
      packNote(1, note as Note).reduce<{
        r: NoteReader;
        got?: Note | undefined;
      }>((s, p) => ({ r: s.r, got: s.r.read(p) }), { r: new NoteReader() }).got;
    const rows = (n: number) =>
      Object.fromEntries(
        Array.from({ length: n }, (_, i) => [
          `r${String.fromCharCode(97 + (i % 26), 97 + Math.floor(i / 26))}`,
          1,
        ]),
      );
    const s = (n: number) => ({ rows: rows(n), names: ['A', 'B'] });
    const solo = (players: number, n: number) => ({
      k: 'solo',
      s: s(n),
      match: {
        id: -1,
        game: 'cricket',
        mode: 'match',
        sides: 'two',
        seed: 1,
        teams: [
          [{ id: 'p2' }],
          Array.from({ length: players }, () => ({ bot: 1 })),
        ],
        captains: ['p2', null],
        host: 'p2',
      },
    });
    expect(read({ k: 'set', id: 1, s: s(MOST_ROWS) })).toBeDefined();
    expect(read({ k: 'set', id: 1, s: s(MOST_ROWS + 1) })).toBeUndefined();
    expect(read(solo(11, 5))).toBeDefined();
    expect(read(solo(11, MOST_ROWS + 1))).toBeUndefined();
    expect(read(solo(300, 5))).toBeUndefined();
  });
});

it('a roll number is known by the same rule as in the names of players', () => {
  for (const text of [
    '23L-1234',
    'l231234',
    '23 l 1234',
    'CS',
    'Team A',
    '2024',
  ])
    expect(isRollNumber(text)).toBe(
      nameProblem(text) === 'Do not use your roll number.',
    );
  expect(isRollNumber('23L-1234')).toBe(true);
});

describe('the sender', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());
  it('stays under what the server takes, and newer news replaces older', () => {
    let bytes = 0;
    const got: Uint8Array[] = [];
    const sender = new NoteSender(
      (p) => {
        bytes += Math.max(128, p.length);
        got.push(p);
      },
      () => false,
    );
    for (let i = 0; i < 100; i += 1) {
      sender.send(event(900 + i), 'p2 s');
      vi.advanceTimersByTime(100);
    }
    expect(bytes).toBeLessThan(6 * 1024 * 10 + 6000);
    expect(bytes).toBeGreaterThan(40_000);
    vi.advanceTimersByTime(1000);
    expect(new NoteReader().read(got.at(-1)!)).toEqual(event(999));
  });

  /** A line that three others may keep for themselves, and what came out of it. */
  const busy = () => {
    const places = new Places();
    const reader = new NoteReader();
    const out: (Note | undefined)[] = [];
    let open = true;
    const sender = new NoteSender(
      (p) => out.push(reader.read(p)),
      () => false,
      Date.now,
      places,
      () => open,
    );
    return {
      sender,
      out,
      places,
      kinds: () => out.map((n) => n?.k),
      line: (on: boolean) => void (open = on),
      talk: (many: number, ms: number) => {
        for (let t = 0; t < ms; t += 50) {
          for (let i = 0; i < many; i += 1) places.hear(`p${i + 2}`, true);
          vi.advanceTimersByTime(50);
        }
      },
    };
  };
  it('lets chat and settings go before a game, whose oldest events are left out first', () => {
    const { sender, out, talk } = busy();
    talk(3, 100);
    for (let i = 0; i < 100; i += 1)
      sender.send({ k: 'play', m: 1, from: 'p1', e: i });
    const told = vi.fn();
    sender.send(chat('Salam'), undefined, { done: told });
    sender.send({ k: 'film', id: 1, on: true }, 'film');
    expect(out).toEqual([]);
    vi.advanceTimersByTime(5000);
    expect(out.slice(0, 2).map((n) => n?.k)).toEqual(['chat', 'film']);
    const events = out.flatMap((n) => (n?.k === 'play' ? [n.e] : []));
    expect(events).toEqual(Array.from({ length: 78 }, (_, i) => i + 22));
    expect(told.mock.calls).toEqual([[true]]);
  });
  it('says again what three others may have pushed out, and it is read once', () => {
    const { sender, places, out, talk } = busy();
    const told = vi.fn();
    sender.send(chat('Salam'), undefined, { done: told });
    // They began while it was on its way.
    talk(3, 1000);
    expect(told).not.toHaveBeenCalled();
    expect(out).toEqual([chat('Salam')]);
    places.clear();
    vi.advanceTimersByTime(1000);
    expect(told.mock.calls).toEqual([[true]]);
    expect(out).toEqual([chat('Salam'), undefined]);
  });
  it('tells when a line of chat could not be sent', () => {
    for (const cut of [false, true]) {
      const { sender, out, line, talk } = busy();
      const told = vi.fn();
      if (cut) line(false);
      else talk(3, 100);
      sender.send(chat('Salam'), undefined, { done: told });
      talk(cut ? 0 : 3, GIVE_UP_MS + 200);
      expect(told.mock.calls).toEqual([[false]]);
      expect(out).toEqual([]);
      vi.advanceTimersByTime(5000);
      expect(out).toEqual([]);
    }
    const { sender } = busy();
    const told = vi.fn();
    sender.send(event(MAX_NOTE), undefined, { done: told });
    expect(told.mock.calls).toEqual([[false]]);
  });
  it('keeps what is only said again for a quiet moment, but not for ever', () => {
    const { sender, kinds, talk } = busy();
    talk(2, 100);
    sender.send({ k: 'view', id: 1 }, 'view', { again: true });
    talk(2, 2000);
    sender.send({ k: 'view', id: 1 }, 'view', { again: true });
    expect(kinds()).toEqual([]);
    talk(2, 2200);
    expect(kinds()).toEqual(['view']);
  });
});
