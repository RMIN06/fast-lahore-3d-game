import { create } from 'zustand';
import { RHYTHMS } from '../systems/duff';
import type { Rhythm } from '../systems/duff';
import { duffLevel, onDuffLevel, onStopDuff } from '../systems/duff-control';
import { LoopPlayer } from '../world/loop-player';
import { audioEngine } from './audio-store';

// The phone's duff: which rhythm plays and how loud. Off until the player
// starts one; the rhythms are worked out then.

interface DuffState {
  rhythm: string | undefined;
  on: boolean;
  /** Working out a rhythm: a second or so. */
  busy: boolean;
  /** Silent for now: prayer place, Quran, Jummah cue. */
  held: boolean;
  /** The rhythm did not arrive (no sound in this browser, or no answer). */
  failed: boolean;
  volume: number;
  play: (id?: string) => void;
  stop: () => void;
  step: (by: 1 | -1) => void;
  setVolume: (volume: number) => void;
  /** Seconds into the rhythm. */
  position: () => number;
}

const player = new LoopPlayer(audioEngine, 'ui');
/** A rhythm by its id; an unknown one is the first. */
export const rhythmOf = (id: string | undefined): Rhythm =>
  RHYTHMS.find((r) => r.id === id) ?? RHYTHMS[0]!;

export const useDuffStore = create<DuffState>((set, get) => {
  const loud = () => get().volume * 1.1 * duffLevel();
  let asked = 0;
  /** Brings what is heard in line with what is wanted. */
  const follow = async () => {
    const { on, rhythm } = get();
    const held = duffLevel() === 0;
    set({ held, failed: false });
    const turn = (asked += 1);
    if (!on || held) {
      set({ busy: false });
      player.halt(held ? 0.8 : 0.3);
      return;
    }
    set({ busy: true });
    const plays = await player.play(`rhythm-${rhythmOf(rhythm).id}`, loud);
    if (turn !== asked) return; // something newer was asked for
    set(plays ? { busy: false } : { busy: false, on: false, failed: true });
  };
  onDuffLevel(() => {
    if (!get().on) set({ held: duffLevel() === 0 });
    else if (duffLevel() === 0 || !player.playing) void follow();
    else player.volume(loud());
  });
  onStopDuff(() => get().stop());
  return {
    rhythm: undefined,
    on: false,
    busy: false,
    held: false,
    failed: false,
    volume: 0.6,
    play: (id) => {
      set((s) => ({ rhythm: rhythmOf(id ?? s.rhythm).id, on: true }));
      void follow();
    },
    stop: () => {
      set({ on: false });
      void follow();
    },
    step: (by) => {
      const at = RHYTHMS.indexOf(rhythmOf(get().rhythm));
      get().play(RHYTHMS[(at + by + RHYTHMS.length) % RHYTHMS.length]!.id);
    },
    setVolume: (volume) => {
      set({ volume });
      player.volume(loud(), 0.05);
    },
    position: () => player.position(),
  };
});
