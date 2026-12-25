import { useEffect } from 'react';
import { useMiniGameStore } from '../state/minigame-store';
import { freeMouse } from '../state/mouse-lock';
import './start-card.css';

/** Before a game: one picture, one sentence, the keys, Start. No clock runs. */
export function StartCard() {
  const card = useMiniGameStore((s) => s.card);
  const title = useMiniGameStore((s) => s.active?.title);
  useEffect(() => {
    if (card) freeMouse();
  }, [card]);
  if (!card) return null;
  const { begin, exit } = useMiniGameStore.getState();
  return (
    <section
      className="start-card"
      role="dialog"
      aria-label={title}
      data-testid="start-card"
    >
      {card.picture && <img src={card.picture} alt="" />}
      <h2>{title}</h2>
      <p>{card.goal}</p>
      <dl>
        {card.keys.map(([key, does]) => (
          <div key={key}>
            <dt>
              <kbd>{key}</kbd>
            </dt>
            <dd>{does}</dd>
          </div>
        ))}
      </dl>
      <button data-testid="card-start" onClick={begin}>
        Start <kbd>E</kbd>
      </button>
      <button className="leave" onClick={exit}>
        Leave <kbd>Esc</kbd>
      </button>
    </section>
  );
}

/** Esc in a game: go on, once more, or out. */
export function GameEscMenu() {
  const open = useMiniGameStore((s) => s.menu);
  const title = useMiniGameStore((s) => s.active?.title);
  useEffect(() => {
    if (open) freeMouse();
  }, [open]);
  if (!open) return null;
  const { closeMenu, again, exit } = useMiniGameStore.getState();
  return (
    <section
      className="start-card start-card--menu"
      role="dialog"
      aria-label={`${title}: paused`}
      data-testid="game-esc"
    >
      <h2>{title}</h2>
      <button data-testid="esc-on" onClick={closeMenu}>
        Go on <kbd>1</kbd>
      </button>
      <button data-testid="esc-again" onClick={again}>
        Start again <kbd>2</kbd>
      </button>
      <button data-testid="esc-leave" className="leave" onClick={exit}>
        Leave <kbd>3</kbd>
      </button>
    </section>
  );
}

/** One line at the top: what to do now. */
export function GoalLine() {
  const goal = useMiniGameStore((s) =>
    s.card || s.menu ? undefined : s.hud?.goal,
  );
  if (!goal) return null;
  return (
    <p key={goal} className="goal-line" role="status" data-testid="goal-line">
      {goal}
    </p>
  );
}
