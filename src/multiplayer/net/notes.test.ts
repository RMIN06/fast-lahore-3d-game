import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MAX_VOICE } from '../protocol';
import { unpack } from '../voice/packet';
import { isNote, MAX_NOTE, NoteReader, NoteSender, packNote } from './notes';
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
});
