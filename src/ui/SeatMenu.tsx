import { useEffect } from 'react';
import { SEAT_MENU } from '../minigames/classroom/games';
import { useAppStore } from '../state/app-store';
import { useMiniGameStore, venueHere } from '../state/minigame-store';
import { useTaskStore } from '../state/task-store';
import './seat-menu.css';

// Whoever sits down in a classroom can play there. Keys 1 to 5, or the mouse
// when it is free.

export default function SeatMenu() {
  const hidden = useAppStore((s) => s.overlay !== null);
  const talking = useTaskStore((s) => Boolean(s.dialogue));
  const here = !hidden && !talking && Boolean(venueHere('sneakphone').venue);
  useEffect(() => {
    if (!here) return;
    const key = (e: KeyboardEvent) => {
      const n = /^Digit([1-9])$/.exec(e.code)?.[1];
      const game = n && !e.repeat ? SEAT_MENU[Number(n) - 1] : undefined;
      if (game) useMiniGameStore.getState().start(game.id, game.mode);
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [here]);
  if (!here) return null;
  return (
    <aside className="seat-menu" data-testid="seat-menu">
      <h2>Bored in class?</h2>
      <ol>
        {SEAT_MENU.map((g, i) => (
          <li key={g.id}>
            <button
              data-testid={`seat-${g.id}`}
              onClick={() => useMiniGameStore.getState().start(g.id, g.mode)}
            >
              <kbd>{i + 1}</kbd>
              <strong>{g.title}</strong>
              <span>{g.text}</span>
            </button>
          </li>
        ))}
      </ol>
      <p>
        <kbd>E</kbd> stand up
      </p>
    </aside>
  );
}
