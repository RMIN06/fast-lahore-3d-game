import { useEffect, useRef, useState } from 'react';
import { cardOf } from '../../minigames/cards';
import { MINIGAMES } from '../../minigames/registry';
import type { MiniGameId } from '../../minigames/schema';
import { useAppStore } from '../../state/app-store';
import { useGuideStore } from '../../state/guide-store';
import { useMiniGameStore } from '../../state/minigame-store';
import { useTaskStore } from '../../state/task-store';
import { DailyLine } from '../DailyGoal';
import { useSide } from '../side';
import { useSheet } from '../title/stage';
import { bestText } from './best';
import { CardArch } from './CardArch';
import './cards.css';

interface Choice {
  id: MiniGameId;
  mode: string;
  label: string;
}

/**
 * E at a place: which game, and how. It looks like the start screen, because it is one:
 * large names at the left, and what is chosen lives in the arch at the right.
 */
export function PlaceChoice() {
  const here = useGuideStore((s) => s.here);
  const setOverlay = useAppStore((s) => s.setOverlay);
  const [choices] = useState<Choice[]>(() =>
    here.flatMap((id) =>
      MINIGAMES[id].modes.map((m) => ({ id, mode: m.id, label: m.label })),
    ),
  );
  const games = [...new Set(choices.map((c) => c.id))];
  const [at, setAt] = useState(0);
  const now = choices[at];
  const page = useSide<HTMLElement>('fade', 150, useSheet<HTMLElement>());

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.repeat || e.ctrlKey || e.altKey || e.metaKey) return;
      const n = /^(?:Digit|Numpad)([1-9])$/.exec(e.code)?.[1];
      const choice = n && choices[Number(n) - 1];
      if (choice) start(choice);
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [choices]);

  const best = now && bestText(now.id, now.mode);
  const goal = now && cardOf(MINIGAMES[now.id], now.mode)?.goal;
  return (
    <section
      ref={page}
      className="cards-page choice"
      role="dialog"
      aria-label="Play here"
      data-testid="game-chooser"
      data-games={games.length > 2 ? 'many' : games.length}
    >
      <div className="cards-veil" />
      {now && (
        <div className="choice__arch" key={now.id}>
          <CardArch game={now.id} />
        </div>
      )}
      <div className="cards-words">
        <p className="cards-ask">
          {games.length > 1 ? 'What do you play?' : 'How do you play?'}
        </p>
        <div className="choice__list">
          {games.map((id) => (
            <div
              key={id}
              className={`choice__game${now?.id === id ? ' is-on' : ''}`}
            >
              <h2>{MINIGAMES[id].title}</h2>
              <div className="choice__ways">
                {choices.map((c, i) =>
                  c.id === id ? (
                    <Way
                      key={c.mode}
                      choice={c}
                      n={i + 1}
                      on={i === at}
                      onChoose={() => setAt(i)}
                    />
                  ) : null,
                )}
              </div>
            </div>
          ))}
        </div>
        <div className="choice__tell" key={goal ?? 'none'}>
          {goal && <p>{goal}</p>}
          {!now && <p>Nothing can be played right here.</p>}
          {best && (
            <p className="choice__best" data-testid="choice-best">
              Your best <b>{best}</b>
            </p>
          )}
          <DailyLine game={now?.id} />
        </div>
        <button className="cards-back" onClick={() => setOverlay(null)}>
          Not now <kbd aria-hidden>Esc</kbd>
        </button>
      </div>
    </section>
  );
}

function Way({
  choice,
  n,
  on,
  onChoose,
}: {
  choice: Choice;
  n: number;
  on: boolean;
  onChoose: () => void;
}) {
  const ref = useRef<HTMLButtonElement>(null);
  return (
    <button
      ref={ref}
      className={`choice__way${on ? ' is-on' : ''}`}
      data-testid={`choose-${choice.id}-${choice.mode}`}
      onFocus={onChoose}
      // The mouse and the keys choose the same way; there is only ever one.
      onPointerMove={() => ref.current?.focus({ preventScroll: true })}
      onClick={() => start(choice)}
    >
      {n < 10 && <kbd>{n}</kbd>}
      <span>{choice.label}</span>
    </button>
  );
}

function start({ id, mode }: Choice) {
  const why = useMiniGameStore.getState().start(id, mode);
  useAppStore.getState().setOverlay(null);
  if (why) useTaskStore.getState().notify(why);
}
