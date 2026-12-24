import { create } from 'zustand';
import { TRACKS } from '../systems/lofi';
import type { Track } from '../systems/lofi';
import {
  musicLevel,
  onMusicLevel,
  onStopMusic,
} from '../systems/music-control';
import type { MusicPlayer } from '../world/music-player';
import { audioEngine } from './audio-store';

// The phone's music: what plays and how loud. The player itself (and the
// pieces it works out) arrives when the first piece is started.

interface MusicState {
  track: string | undefined;
  on: boolean;
  /** Working out a piece: a second or so. */
  busy: boolean;
  /** Silent for now: prayer place, Quran, Jummah cue. */
  held: boolean;
  volume: number;
  play: (id?: string) => void;
  stop: () => void;
  step: (by: 1 | -1) => void;
  setVolume: (volume: number) => void;
  /** Seconds into the piece. */
  position: () => number;
}

let player: MusicPlayer | undefined;
async function getPlayer(): Promise<MusicPlayer> {
  const { MusicPlayer: Player } = await import('../world/music-player');
  return (player ??= new Player(() => {
    const { ctx } = audioEngine;
    const out = audioEngine.port('ui', false);
    return ctx && out ? { ctx, out } : undefined;
  }));
}
const trackOf = (id: string | undefined): Track =>
  TRACKS.find((t) => t.id === id) ?? TRACKS[0]!;

export const useMusicStore = create<MusicState>((set, get) => {
  const loud = () => get().volume * 0.8 * musicLevel();
  /** Brings what is heard in line with what is wanted. */
  const follow = async () => {
    const { on, track } = get();
    const held = musicLevel() === 0;
    set({ held });
    if (!on || held) {
      set({ busy: false });
      player?.halt(held ? 0.8 : 0.3);
      return;
    }
    set({ busy: true });
    const p = await getPlayer();
    if (!get().on || get().track !== track) return;
    const plays = await p.play(trackOf(track), loud());
    if (get().track === track) set({ busy: false });
    if (plays) p.volume(loud());
  };
  onMusicLevel(() => {
    if (!get().on) set({ held: musicLevel() === 0 });
    else if (musicLevel() === 0 || !player?.playing) void follow();
    else player.volume(loud());
  });
  onStopMusic(() => get().stop());
  return {
    track: undefined,
    on: false,
    busy: false,
    held: false,
    volume: 0.6,
    play: (id) => {
      set((s) => ({ track: id ?? s.track ?? TRACKS[0]!.id, on: true }));
      void follow();
    },
    stop: () => {
      set({ on: false });
      void follow();
    },
    step: (by) => {
      const at = TRACKS.indexOf(trackOf(get().track));
      get().play(TRACKS[(at + by + TRACKS.length) % TRACKS.length]!.id);
    },
    setVolume: (volume) => {
      set({ volume });
      player?.volume(loud(), 0.05);
    },
    position: () => player?.position() ?? 0,
  };
});
