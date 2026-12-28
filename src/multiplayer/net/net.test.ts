import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AWAY_MS, PROTOCOL } from '../protocol';
import type { Sample, ServerMessage } from '../protocol';
import { Bundler } from './bundle';
import { RoomLine } from './line';
import { DELAY_MS, Track } from './track';
import type { TrackPoint } from './track';

describe('bundles', () => {
  const at = (i: number, x: number): Sample => [i * 100, x, 0, 0, 0, 1];
  it('four a second with all samples while walking', () => {
    const b = new Bundler();
    const out = Array.from({ length: 100 }, (_, i) => b.add(at(i, i)));
    const sent = out.filter((s) => s !== undefined);
    expect(sent).toHaveLength(40);
    const all = sent.flat();
    expect(all).toEqual(all.map((_, i) => at(i, i)));
  });
  it('sends the end place once and then nothing', () => {
    const b = new Bundler();
    const sent = Array.from({ length: 100 }, (_, i) =>
      b.add(at(i, Math.min(i, 11))),
    ).flatMap((s) => s ?? []);
    expect(sent.at(-1)).toEqual(at(11, 11));
    expect(sent).toHaveLength(12);
    expect(b.add(at(101, 12))).toEqual([at(101, 12)]);
  });
});

describe('the way of a friend', () => {
  it('does not slide from the door into the middle of a car', () => {
    const track = new Track();
    const out: TrackPoint = { x: 0, y: 0, z: 0, yaw: 0, state: 'idle' };
    const hatch = 9;
    track.push(
      [
        [0, 0, 0, 1.4, 0, 0],
        [100, 0, 0, 1.4, 0, 0],
        [200, 0, 0, 0, 0, hatch, 0xffffff],
        [300, 0, 0, 0, 0, hatch, 0xffffff],
      ],
      1000,
    );
    for (let now = 1000; now < 1500; now += 10) {
      track.at(now, out);
      expect([0, 1.4]).toContain(out.z);
      expect(out.z).toBe(out.colour === undefined ? 1.4 : 0);
    }
  });
  const point = (): TrackPoint => ({ x: 0, y: 0, z: 0, yaw: 0, state: 'idle' });
  /** Walks 1.4 m/s; every 250 ms a bundle that is `late(i)` ms on the way. */
  const walk = (late: (i: number) => number) => {
    const track = new Track();
    const out = point();
    const post: { at: number; s: Sample[] }[] = [];
    for (let i = 0; i < 40; i += 1)
      post.push({
        at: i * 300 + 200 + late(i),
        s: [0, 1, 2].map((k) => {
          const t = i * 300 + k * 100;
          return [t, t * 0.0014, 0, 0, 0, 1];
        }),
      });
    const seen: { now: number; x: number }[] = [];
    for (let now = 0; now < 11_000; now += 16) {
      while (post[0] && post[0].at <= now) track.push(post.shift()!.s, now);
      if (track.at(now, out)) seen.push({ now, x: out.x });
    }
    return seen;
  };

  it('is steady and about 400 ms behind, also with an uneven net', () => {
    const seen = walk((i) => 60 + ((i * 37) % 80));
    for (let i = 60; i < seen.length; i += 1) {
      const speed = ((seen[i]!.x - seen[i - 1]!.x) / 16) * 1000;
      expect(speed).toBeGreaterThan(0.9);
      expect(speed).toBeLessThan(1.9);
      const behind = seen[i]!.now - seen[i]!.x / 0.0014;
      expect(behind).toBeGreaterThan(DELAY_MS);
      expect(behind).toBeLessThan(DELAY_MS + 160);
    }
  });
  it('jumps over a teleport and never slides', () => {
    const track = new Track();
    const out = point();
    track.push(
      [
        [0, 0, 0, 0, 0, 0],
        [100, 50, 0, 0, 0, 0],
      ],
      100,
    );
    for (let now = 100; now < 1000; now += 10) {
      track.at(now, out);
      expect([0, 50]).toContain(out.x);
    }
    expect(out.x).toBe(50);
  });
  it('waits at the old place when nothing was sent for a while', () => {
    const track = new Track();
    const out = point();
    track.push([[0, 1, 0, 0, 0, 0]], 0);
    track.at(0, out);
    track.at(9000, out);
    expect(out.x).toBe(1);
    track.push([[10_000, 1.1, 0, 0, 0, 1]], 10_000);
    track.at(10_000 + DELAY_MS - 200, out);
    expect(out.x).toBe(1);
    track.at(10_000 + DELAY_MS + 10, out);
    expect(out.x).toBeCloseTo(1.1);
  });
  it('turns the short way and stops the legs without news', () => {
    const track = new Track();
    const out = point();
    track.push(
      [
        [0, 0, 0, 0, 3.1, 1],
        [100, 0, 0, 0, -3.1, 1],
      ],
      100,
    );
    track.at(DELAY_MS + 50, out);
    expect(Math.cos(out.yaw)).toBeLessThan(-0.99);
    expect(out.state).toBe('walk');
    track.at(DELAY_MS + 1000, out);
    expect(out.state).toBe('idle');
  });
  it('knows nothing before the first sample, and starts anew with the page', () => {
    const track = new Track();
    const out = point();
    expect(track.at(0, out)).toBe(false);
    track.push([[60_000, 1, 0, 0, 0, 0]], 0);
    track.at(1000, out);
    track.push([[10, 2, 0, 0, 0, 0]], 2000);
    track.at(2000, out);
    expect(out.x).toBe(2);
  });
});

class FakeSocket {
  static OPEN = 1;
  static all: FakeSocket[] = [];
  /** What the next ones do. */
  static works = true;
  readyState = 1;
  bufferedAmount = 0;
  sent: string[] = [];
  onopen?: () => void;
  onclose?: (e: { reason: string }) => void;
  onmessage?: (e: { data: unknown }) => void;
  constructor(readonly url: string) {
    FakeSocket.all.push(this);
    setTimeout(() =>
      FakeSocket.works ? this.onopen?.() : this.onclose?.({ reason: '' }),
    );
  }
  send = (text: string) => this.sent.push(text);
  close = () => undefined;
}

describe('the line', () => {
  const look = {
    body: 'male',
    skinTone: '#d9a47c',
    hair: 'short',
    outfitColor: '#3a6ea5',
  } as const;
  const welcome: ServerMessage = {
    t: 'welcome',
    you: 'p1',
    code: 'KAAAA',
    size: 5,
    token: 'secret',
    leader: 'p1',
    peers: [],
  };
  const start = (url = 'ws://x') => {
    const ears = {
      message: vi.fn(),
      voice: vi.fn(),
      lost: vi.fn(),
      ended: vi.fn(),
    };
    const hello = {
      t: 'create',
      v: PROTOCOL,
      size: 5,
      name: 'A',
      look,
    } as const;
    return { ears, line: new RoomLine(url, hello, ears) };
  };
  const last = () => FakeSocket.all.at(-1)!;
  const hear = (m: unknown) => last().onmessage!({ data: JSON.stringify(m) });

  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('WebSocket', FakeSocket);
    FakeSocket.all = [];
    FakeSocket.works = true;
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('comes back with the token', () => {
    const { ears, line } = start();
    vi.advanceTimersByTime(1);
    expect(line.send({ t: 'say', phrase: 'yes' })).toBe(false);
    hear(welcome);
    expect(line.send({ t: 'say', phrase: 'yes' })).toBe(true);
    last().onclose!({ reason: '' });
    expect(ears.lost).toHaveBeenCalledOnce();
    expect(line.send({ t: 'say', phrase: 'yes' })).toBe(false);
    vi.advanceTimersByTime(600);
    expect(last().url).toBe('ws://x/room/KAAAA');
    expect(JSON.parse(last().sent[0]!)).toMatchObject({
      t: 'join',
      token: 'secret',
    });
    hear(welcome);
    expect(line.send({ t: 'say', phrase: 'yes' })).toBe(true);
  });
  it('gives up when the place is gone, with growing waits before', () => {
    const { ears } = start();
    vi.advanceTimersByTime(1);
    hear(welcome);
    FakeSocket.works = false;
    last().onclose!({ reason: '' });
    vi.advanceTimersByTime(AWAY_MS - 1000);
    expect(ears.ended).not.toHaveBeenCalled();
    vi.advanceTimersByTime(10_000);
    expect(ears.ended).toHaveBeenCalledOnce();
    expect(ears.lost).toHaveBeenCalledOnce();
    expect(FakeSocket.all.length).toBeLessThan(12);
  });
  it('tries again when the very first connection is cut', () => {
    FakeSocket.works = false;
    const { ears, line } = start();
    vi.advanceTimersByTime(1);
    FakeSocket.works = true;
    vi.advanceTimersByTime(600);
    expect(FakeSocket.all).toHaveLength(2);
    expect(JSON.parse(last().sent[0]!)).toMatchObject({ t: 'create' });
    hear(welcome);
    expect(line.send({ t: 'say', phrase: 'yes' })).toBe(true);
    expect(ears.lost).not.toHaveBeenCalled();
    expect(ears.ended).not.toHaveBeenCalled();
  });
  it('takes the other way when the first does not open, and keeps it', () => {
    FakeSocket.works = false;
    start('ws://x,ws://x:8443');
    vi.advanceTimersByTime(1);
    FakeSocket.works = true;
    vi.advanceTimersByTime(600);
    expect(last().url).toBe('ws://x:8443/new');
    hear(welcome);
    last().onclose!({ reason: '' });
    vi.advanceTimersByTime(600);
    expect(last().url).toBe('ws://x:8443/room/KAAAA');
  });
  it('a player who closes the panel is not connected later', () => {
    FakeSocket.works = false;
    const { line } = start();
    vi.advanceTimersByTime(1);
    line.close();
    vi.advanceTimersByTime(60_000);
    expect(FakeSocket.all).toHaveLength(1);
  });
  it('without a server it ends after a few tries in plain words', () => {
    FakeSocket.works = false;
    const { ears } = start();
    vi.advanceTimersByTime(4000);
    expect(FakeSocket.all).toHaveLength(4);
    expect(ears.ended).toHaveBeenCalledWith(
      'The rooms cannot be reached. Try again later.',
    );
  });
  it('does not fight with a second tab for the place', () => {
    const { ears } = start();
    vi.advanceTimersByTime(1);
    hear(welcome);
    last().onclose!({ reason: 'replaced' });
    vi.advanceTimersByTime(60_000);
    expect(FakeSocket.all).toHaveLength(1);
    expect(ears.lost).not.toHaveBeenCalled();
    expect(ears.ended).toHaveBeenCalledWith(
      'This room is open in another tab.',
    );
  });
  it('a refusal ends it, nonsense does not', () => {
    const { ears } = start();
    vi.advanceTimersByTime(1);
    last().onmessage!({ data: '{' });
    hear({ t: 'unknown' });
    expect(ears.ended).not.toHaveBeenCalled();
    hear({ t: 'refused', why: 'full', end: true });
    expect(ears.ended).toHaveBeenCalledWith('The room is full.');
  });
});
