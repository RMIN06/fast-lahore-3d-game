import { create } from 'zustand';
import { ears, hush } from '../side';
import { useRoomStore, wire } from '../store';
import { Gate, LEAD_FRAMES } from './gate';
import { askForMicrophone, canSpeak, release, speak } from './microphone';

// Your microphone and what you hear. Nothing is recorded or kept, and the
// microphone is only open between `turnOn` and `turnOff`.

export interface VoiceState {
  /** 'missing': no microphone, or a browser that cannot send a voice. */
  mic: 'off' | 'asking' | 'on' | 'blocked' | 'missing';
  mode: 'hold' | 'open';
  /** Your voice goes out right now. */
  talking: boolean;
  speaking: Readonly<Record<string, boolean>>;
  muted: Readonly<Record<string, boolean>>;
  turnOn: () => void;
  turnOff: () => void;
  setMode: (mode: 'hold' | 'open') => void;
  mute: (id: string, on: boolean) => void;
}

let held = false;
let close: (() => void) | undefined;
/** Counts the presses, so that an answer that comes too late opens nothing. */
let turn = 0;

/** The key to talk is down. */
export const holdToTalk = (down: boolean): void => void (held = down);

export const useVoiceStore = create<VoiceState>((set, get) => {
  const open = async () => {
    const mine = (turn += 1);
    const late = () => mine !== turn;
    let stream: MediaStream | undefined;
    try {
      if (!(await canSpeak())) {
        if (!late()) set({ mic: 'missing' });
        return;
      }
      if (late()) return;
      stream = await askForMicrophone();
      if (late()) return release(stream);
      const gate = new Gate();
      const stop = await speak(
        stream,
        (samples) => {
          const room = useRoomStore.getState();
          const talking =
            room.status === 'in' &&
            room.peers.length > 0 &&
            (get().mode === 'hold' ? held : gate.open(samples));
          if (talking !== get().talking) set({ talking });
          return talking;
        },
        (packet) => wire.sendVoice(packet),
        () => {
          if (late()) return;
          get().turnOff();
          set({ mic: 'missing' });
        },
        // Holding the key: nothing from before the key goes out.
        () => (get().mode === 'open' ? LEAD_FRAMES : 0),
      );
      if (late()) return stop();
      close = stop;
      set({ mic: 'on' });
    } catch (e) {
      if (stream) release(stream);
      if (late()) return;
      const no = e instanceof DOMException && e.name === 'NotAllowedError';
      set({ mic: no ? 'blocked' : 'missing' });
    }
  };
  return {
    mic: 'off',
    mode: 'hold',
    talking: false,
    speaking: {},
    muted: {},
    turnOn: () => {
      const { mic } = get();
      if (mic === 'on' || mic === 'asking') return;
      if (useRoomStore.getState().status === 'off') return;
      set({ mic: 'asking' });
      void open();
    },
    turnOff: () => {
      turn += 1;
      close?.();
      close = undefined;
      set({ mic: 'off', talking: false });
    },
    setMode: (mode) => set({ mode }),
    mute: (id, on) => {
      set((s) => ({ muted: { ...s.muted, [id]: on } }));
      if (on) hush(id);
    },
  };
});

// Who is muted is not read either.
ears.muted = (id) => Boolean(useVoiceStore.getState().muted[id]);
