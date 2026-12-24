import { useEffect } from 'react';
import { useAppStore } from '../../state/app-store';
import { gameInput } from '../../state/minigame-store';
import { freeMouse, takeMouse } from '../../state/mouse-lock';

/** Clicks beside the buttons must not catch the mouse again now. */
const onCanvas = (e: Event) => {
  if (e.target instanceof HTMLCanvasElement) e.stopPropagation();
};

/** The mouse is for the buttons while this stands on the screen. */
export function useFreeMouse() {
  useEffect(() => {
    const held = Boolean(document.pointerLockElement);
    freeMouse();
    // A key still down from walking must not walk on.
    gameInput.clear();
    window.addEventListener('click', onCanvas, true);
    // Also when a click from just before still takes it.
    document.addEventListener('pointerlockchange', freeMouse);
    return () => {
      document.removeEventListener('pointerlockchange', freeMouse);
      window.removeEventListener('click', onCanvas, true);
      const canvas = document.querySelector('canvas');
      const { screen, overlay } = useAppStore.getState();
      if (held && canvas && screen === 'game' && !overlay) takeMouse(canvas);
    };
  }, []);
}
