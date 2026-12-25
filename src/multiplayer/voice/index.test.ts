import { afterAll, expect, it, vi } from 'vitest';
import { useRoomStore } from '../store';
import { startVoice, useVoiceStore } from './index';

vi.hoisted(() => {
  // Some of the imported parts listen to the window from the start.
  vi.stubGlobal('window', new EventTarget());
});
afterAll(() => vi.unstubAllGlobals());

it('a muted friend stays muted until the room is left', () => {
  useRoomStore.setState({ status: 'in' });
  const stop = startVoice();
  useVoiceStore.getState().mute('p2', true);
  // The world is built again, for example after a lost picture.
  stop();
  const again = startVoice();
  expect(useVoiceStore.getState().muted).toEqual({ p2: true });
  // Ids start anew in the next room, also when the voices had stopped before.
  again();
  useRoomStore.setState({ status: 'off' });
  expect(useVoiceStore.getState().muted).toEqual({});
});
