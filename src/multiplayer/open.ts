import { createElement, useEffect } from 'react';
import type { CSSProperties } from 'react';
import type { MiniGameId } from '../minigames/schema';
import { create } from 'zustand';
import { useAppStore } from '../state/app-store';
import { useCameraStore } from '../state/camera-store';
import { useMiniGameStore } from '../state/minigame-store';
import { usePlayerStore } from '../state/player-store';
import { useTaskStore } from '../state/task-store';
import { keepsKey } from '../ui/arrow-focus';

// The door to playing with friends, and the only part of it in the first
// download. Everything behind it is fetched when the player opens it.

interface FriendsState {
  /** The player opened it once: the rest is there and mounted. */
  on: boolean;
  view: 'panel' | 'phrases' | 'start' | undefined;
  /** The game of the view 'start'. */
  wish: { game: MiniGameId; mode: string } | undefined;
  /** Room code of an invite link that has not been used yet. */
  invited: string | undefined;
  /** How many are in the room, you too; 0 without a room. */
  there: number;
  open: () => Promise<void>;
  close: () => void;
}

const invited = () =>
  new URLSearchParams(window.location.search).get('room')?.toUpperCase() ||
  undefined;

/** The next reload must not ask again. */
function cleanAddress() {
  const url = new URL(window.location.href);
  url.searchParams.delete('room');
  window.history.replaceState(window.history.state, '', url);
}

export const useFriendsStore = create<FriendsState>((set, get) => ({
  on: false,
  view: undefined,
  wish: undefined,
  invited: invited(),
  there: 0,
  open: async () => {
    useAppStore.getState().setOverlay(null);
    try {
      // Asked for here, so that a lost line is one sentence and not a crash.
      if (!get().on)
        await Promise.all([
          import('./MultiplayerScene'),
          import('./MultiplayerHud'),
        ]);
    } catch {
      useTaskStore
        .getState()
        .notify('Playing with friends could not be loaded. Try again later.');
      return;
    }
    // The player may have gone back to the title or into a game meanwhile.
    if (mayOpen()) set({ on: true, view: 'panel' });
  },
  close: () => set({ view: undefined }),
}));

/** Walking about: no menu, no game with keys of its own, no camera. */
export const mayOpen = () =>
  useAppStore.getState().screen === 'game' &&
  useAppStore.getState().overlay === null &&
  !useMiniGameStore.getState().active &&
  !useCameraStore.getState().up &&
  !document.querySelector('.group-photo, .group-photo-look');

const place: CSSProperties = {
  top: 196,
  bottom: 'auto',
  left: 22,
  gap: 8,
  padding: '4px 6px 4px 12px',
  transform: 'none',
  pointerEvents: 'auto',
  cursor: 'pointer',
};
const word: CSSProperties = { fontSize: 15 };

/** The small button at the left edge, key O, and the way in from a link. */
export function FriendsButton() {
  const there = useFriendsStore((s) => s.there);
  const code = useFriendsStore((s) => s.invited);
  const panel = useFriendsStore((s) => s.view === 'panel');
  const busy = useAppStore((s) => s.overlay !== null);
  const playing = useMiniGameStore((s) => Boolean(s.active));
  const standing = usePlayerStore((s) => s.ready);

  useEffect(() => {
    if (!standing) return;
    const key = (e: KeyboardEvent) => {
      if (e.code !== 'KeyO' || e.repeat || keepsKey(e)) return;
      if (e.ctrlKey || e.altKey || e.metaKey || !mayOpen()) return;
      e.preventDefault();
      void useFriendsStore.getState().open();
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [standing]);

  useEffect(() => {
    if (!code || !standing) return;
    cleanAddress();
    void useFriendsStore.getState().open();
  }, [code, standing]);

  if (!standing || busy || playing || panel) return null;
  return createElement(
    'button',
    {
      type: 'button',
      // The game's own small sign; it steps aside for cameras like the others.
      className: 'guide-card',
      style: place,
      'data-testid': 'friends-button',
      'aria-label': there
        ? `Play with friends, ${there} in the room`
        : 'Play with friends',
      onClick: () => void useFriendsStore.getState().open(),
    },
    createElement(
      'strong',
      { style: word },
      there ? `Friends ${there}` : 'Friends',
    ),
    createElement('kbd', { 'aria-hidden': true }, 'O'),
  );
}
