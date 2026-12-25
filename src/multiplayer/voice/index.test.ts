import { afterEach, expect, it, vi } from 'vitest';
import { useRoomStore } from '../store';
import { startVoice, useVoiceStore } from './index';

afterEach(() => vi.unstubAllGlobals());

it('a muted friend stays muted until the room is left', () => {
  vi.stubGlobal('window', new EventTarget());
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
