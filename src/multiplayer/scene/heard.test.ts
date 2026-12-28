import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useAppStore } from '../../state/app-store';
import { DEFAULT_AVATAR } from '../../systems/save';
import type { Peer, Sample } from '../protocol';
import { useRoomStore } from '../store';
import { lastOf } from './heard';

class FakeSocket {
  static OPEN = 1;
  static now: FakeSocket;
  readyState = 1;
  bufferedAmount = 0;
  onopen?: () => void;
  onclose?: (e: { reason: string }) => void;
  onmessage?: (e: { data: unknown }) => void;
  constructor() {
    FakeSocket.now = this;
    setTimeout(() => this.onopen?.());
  }
  send = () => undefined;
  close = () => undefined;
}
const hear = (m: unknown) =>
  FakeSocket.now.onmessage!({ data: JSON.stringify(m) });
const { body, skinTone, hair, outfitColor } = DEFAULT_AVATAR;
const friend = (last?: Sample): Peer => ({
  id: 'p2',
  name: 'Bilal',
  look: { body, skinTone, hair, outfitColor },
  away: false,
  ...(last && { last }),
});
const welcome = (code: string, last?: Sample) =>
  hear({
    t: 'welcome',
    you: 'p1',
    code,
    size: 5,
    token: 'x',
    leader: 'p2',
    peers: [friend(last)],
  });
const room = () => useRoomStore.getState();
const known = () => lastOf(room().peers[0]!);
const enter = () => {
  room().create(5, 'Ali');
  vi.advanceTimersByTime(1);
};

const feet: Sample = [900, 4, 0, 103, 1.8, 0];
const wheel: Sample = [3400, -1, 0.2, 105, -2.8, 10, 0x9c1a1c];

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('WebSocket', FakeSocket);
  vi.stubGlobal('document', { hidden: false });
  useAppStore.setState({
    profile: { rollNumber: 'x', departmentId: 'cs', avatar: DEFAULT_AVATAR },
  });
  enter();
});
afterEach(() => {
  room().leave();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('knows a friend who sat down in his car before anybody was drawn, and does not move', () => {
  welcome('KAAAA');
  expect(known()).toBeUndefined();
  hear({ t: 'moved', id: 'p2', s: [feet, wheel] });
  expect(known()).toEqual(wheel);
});

it('believes the welcome after a lost line, and what comes after it', () => {
  welcome('KAAAA', feet);
  expect(known()).toEqual(feet);
  hear({ t: 'moved', id: 'p2', s: [feet] });
  FakeSocket.now.onclose!({ reason: '' });
  vi.advanceTimersByTime(600);
  welcome('KAAAA', wheel);
  expect(known()).toEqual(wheel);
  hear({ t: 'moved', id: 'p2', s: [[4000, 8, 0, 100, 0, 0]] });
  expect(known()![0]).toBe(4000);
});

it('takes nothing along into the next room, where the ids are the same', () => {
  welcome('KAAAA');
  hear({ t: 'moved', id: 'p2', s: [wheel] });
  room().leave();
  enter();
  welcome('KBBBB');
  expect(known()).toBeUndefined();
});
