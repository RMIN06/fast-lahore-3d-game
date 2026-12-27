import { useFightStore } from '../../fight/store';
import { duckDuff } from '../../systems/duff-control';
import { keepsKey } from '../../ui/arrow-focus';
import { useRoomStore, wire } from '../store';
import { closeDesk } from './desk';
import { Speaker } from './speaker';
import { holdToTalk, useVoiceStore } from './store';

export { useVoiceStore } from './store';

const TALK = 'KeyZ';

// Not in startVoice: a world that is built again must not unmute anybody.
useRoomStore.subscribe((s, was) => {
  if (s.status === 'off' && was.status !== 'off')
    useVoiceStore.setState({ muted: {} });
});

/**
 * Voices of the room and the key to talk, from now until the returned function
 * is called: `useEffect(startVoice, [])`. The microphone stays off.
 */
export function startVoice(): () => void {
  const speakers = new Map<string, Speaker>();
  let louder: (() => void) | undefined;

  const speaking = (id: string, on: boolean) => {
    const now = useVoiceStore.getState().speaking;
    if (Boolean(now[id]) === on) return;
    const next = { ...now, [id]: on };
    useVoiceStore.setState({ speaking: next });
    // The duff grows soft while somebody talks.
    if (Object.values(next).some(Boolean)) louder ??= duckDuff('voice');
    else {
      louder?.();
      louder = undefined;
    }
  };
  const forget = (id: string) => {
    speakers.get(id)?.close();
    speakers.delete(id);
  };
  const end = () => {
    for (const id of [...speakers.keys()]) forget(id);
    closeDesk();
    holdToTalk(false);
    useVoiceStore.getState().turnOff();
    useVoiceStore.setState({ speaking: {} });
  };

  const stops = [
    wire.onVoice((from, sound) => {
      if (useVoiceStore.getState().muted[from]) return;
      if (!useRoomStore.getState().peers.some((p) => p.id === from)) return;
      let speaker = speakers.get(from);
      if (!speaker) {
        speaker = new Speaker((on) => speaking(from, on));
        speakers.set(from, speaker);
      }
      speaker.hear(sound);
    }),
    useVoiceStore.subscribe((s, was) => {
      if (s.muted === was.muted) return;
      for (const id of [...speakers.keys()]) if (s.muted[id]) forget(id);
    }),
    useRoomStore.subscribe((s, was) => {
      if (s.status === 'off') {
        if (was.status !== 'off') end();
      } else if (s.peers !== was.peers)
        for (const id of [...speakers.keys()])
          if (!s.peers.some((p) => p.id === id)) forget(id);
    }),
  ];

  const down = (e: KeyboardEvent) => {
    if (e.code !== TALK || e.repeat || keepsKey(e)) return;
    // In a fight Z is the jump aside.
    if (useFightStore.getState().on) return;
    if (!e.ctrlKey && !e.metaKey && !e.altKey) holdToTalk(true);
  };
  const up = (e: KeyboardEvent) => {
    if (e.code === TALK) holdToTalk(false);
  };
  const away = () => holdToTalk(false);
  window.addEventListener('keydown', down);
  window.addEventListener('keyup', up);
  window.addEventListener('blur', away);

  return () => {
    window.removeEventListener('keydown', down);
    window.removeEventListener('keyup', up);
    window.removeEventListener('blur', away);
    for (const stop of stops) stop();
    end();
  };
}
