import { useEffect } from 'react';
import { useAppStore } from '../../state/app-store';
import { useCameraStore } from '../../state/camera-store';
import { gameInput, useMiniGameStore } from '../../state/minigame-store';
import { useTutorialStore } from '../../tutorials/store';
import { keepsKey } from '../../ui/arrow-focus';
import { useFriendsStore } from '../open';
import { useSideStore } from '../side';
import { useRoomStore } from '../store';
import { CHAT_KEY, isFree, typingKey } from './talk-rules';

// The keys of the line in which one writes to the friends (Talk.tsx).

/** What was typed and not sent yet, also when the line was closed. */
export const written = {
  draft: '',
  field: null as HTMLInputElement | null,
};

const closeLine = () => useFriendsStore.setState({ typing: false });

function send() {
  if (!written.draft.trim()) return closeLine();
  // Too soon after the last one: it stays in the line.
  if (!useSideStore.getState().say(written.draft)) return;
  written.draft = '';
  if (written.field) written.field.value = '';
}

/** Can the line be opened now? Not over the phone, a film, a camera or the panel. */
function mayType(): boolean {
  const { view } = useFriendsStore.getState();
  return (
    useRoomStore.getState().status === 'in' &&
    useAppStore.getState().screen === 'game' &&
    useAppStore.getState().overlay === null &&
    !useCameraStore.getState().up &&
    useTutorialStore.getState().open === undefined &&
    view !== 'panel' &&
    view !== 'start' &&
    !document.querySelector('.group-photo, .group-photo-look')
  );
}
function openLine() {
  if (!mayType()) return;
  gameInput.clear();
  const { view } = useFriendsStore.getState();
  useFriendsStore.setState({
    typing: true,
    view: view === 'phrases' ? undefined : view,
  });
}

/**
 * The key that opens the line, and all keys while it is open. Mounted with the
 * room, before any game, so that a game never hears what is typed.
 */
export function useTalkKeys(inside: boolean) {
  useEffect(() => {
    if (!inside) return;
    const down = (e: KeyboardEvent) => {
      if (useFriendsStore.getState().typing) {
        e.stopImmediatePropagation();
        const does = typingKey(e);
        if (!does) return written.field?.focus();
        e.preventDefault();
        if (e.repeat) return;
        if (does === 'send') send();
        else if (does === 'close') closeLine();
        return;
      }
      if (e.code !== CHAT_KEY || e.repeat || keepsKey(e)) return;
      if (e.ctrlKey || e.altKey || e.metaKey || !mayType()) return;
      if (!isFree(CHAT_KEY, useMiniGameStore.getState().active?.id)) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      openLine();
    };
    // A click into the picture goes on with the game, and is no shot.
    const press = (e: MouseEvent) => {
      if (!useFriendsStore.getState().typing) return;
      if (!(e.target instanceof HTMLCanvasElement)) return;
      e.stopImmediatePropagation();
      closeLine();
    };
    window.addEventListener('keydown', down, true);
    window.addEventListener('mousedown', press, true);
    return () => {
      window.removeEventListener('keydown', down, true);
      window.removeEventListener('mousedown', press, true);
      closeLine();
      written.draft = '';
    };
  }, [inside]);
}
