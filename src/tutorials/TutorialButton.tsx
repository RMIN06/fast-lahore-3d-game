import { useEffect } from 'react';
import type { MiniGameId } from '../minigames/schema';
import { offerTutorial } from './keys';
import { hasTutorial, useTutorialStore } from './store';
import './tutorial-button.css';

/**
 * "Watch tutorial", one quiet line with its key T; nothing at all for a game
 * without a tutorial. Colours come from the text around it.
 */
export function TutorialButton({
  id,
  className = '',
}: {
  id: MiniGameId;
  className?: string;
}) {
  const there = hasTutorial(id);
  useEffect(
    () =>
      there
        ? offerTutorial(() => useTutorialStore.getState().show(id))
        : undefined,
    [id, there],
  );
  if (!there) return null;
  return (
    <button
      type="button"
      className={`tutorial-button ${className}`}
      data-testid="watch-tutorial"
      onClick={() => useTutorialStore.getState().show(id)}
    >
      <svg viewBox="0 0 24 24" aria-hidden>
        <path d="M4 4.5h16a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-11a2 2 0 0 1 2-2Zm6 4v7l6-3.5Z" />
      </svg>
      Watch tutorial <kbd>T</kbd>
    </button>
  );
}
