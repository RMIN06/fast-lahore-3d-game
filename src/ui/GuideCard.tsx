import { useEffect } from 'react';
import { useAppStore } from '../state/app-store';
import { useGuideStore } from '../state/guide-store';
import { useMiniGameStore } from '../state/minigame-store';
import { useTaskStore } from '../state/task-store';
import { useDriveStore } from '../driving/store';
import { MINIGAMES } from '../minigames/registry';
import type { MiniGameId } from '../minigames/schema';
import { metresText } from '../systems/guide';
import { KeyRing } from './hud/KeyRing';
import { useSide } from './side';
import './guide.css';

/** Where to turn and how far it still is; X puts the guide away. */
export function GuideCard() {
  const goal = useGuideStore((s) => s.goal);
  const metres = useGuideStore((s) => s.metres);
  const turn = useGuideStore((s) => s.turn);
  const busy = useAppStore((s) => s.overlay !== null);
  const playing = useMiniGameStore((s) => Boolean(s.active));
  const on = Boolean(goal) && !busy && !playing;
  useEffect(() => {
    if (!on) return;
    const key = (e: KeyboardEvent) => {
      if (e.code === 'KeyX' && !e.repeat) useGuideStore.getState().stop();
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [on]);
  if (!goal || !on) return null;
  return (
    <p className="guide-card" data-testid="guide" data-metres={metres}>
      <svg viewBox="0 0 24 24" aria-hidden>
        <path
          d="M12 3 L18.500 19 L12 15.500 L5.500 19 Z"
          style={{ transform: `rotate(${(turn * 180) / Math.PI}deg)` }}
        />
      </svg>
      <strong>{goal.title}</strong>
      <span>{metres ? metresText(metres) : '…'}</span>
      <small>
        <kbd>X</kbd> stop
      </small>
    </p>
  );
}

/** Dark for a moment while "Go now" moves the player. */
export function TravelFade() {
  const dark = useGuideStore((s) => s.dark);
  return <div className={`travel-fade${dark ? ' is-dark' : ''}`} aria-hidden />;
}

/** "E – Play Futsal" at a venue, while nothing nearer uses E. */
export function PlayPrompt() {
  const here = useGuideStore((s) => s.here);
  const taken = useTaskStore((s) => Boolean(s.focus || s.seated));
  const busy = useAppStore((s) => s.overlay !== null);
  const playing = useMiniGameStore((s) => Boolean(s.active || s.last));
  const rides = useDriveStore((s) => s.on);
  if (!here.length || taken || busy || playing || rides) return null;
  return (
    <p className="interact-prompt play-prompt" data-testid="play-prompt">
      <KeyRing label="E" />
      <strong>Play</strong>
      <span>{here.map((id) => MINIGAMES[id].title).join(' or ')}</span>
    </p>
  );
}

interface Choice {
  id: MiniGameId;
  mode: string;
  label: string;
}
/** Which game, which mode: numbers or the mouse. Opened with E at a venue. */
export function GameChooser() {
  const here = useGuideStore((s) => s.here);
  const setOverlay = useAppStore((s) => s.setOverlay);
  useEffect(() => {
    const all: Choice[] = here.flatMap((id) =>
      MINIGAMES[id].modes.map((m) => ({ id, mode: m.id, label: m.label })),
    );
    const key = (e: KeyboardEvent) => {
      const n = /^(?:Digit|Numpad)([1-9])$/.exec(e.code)?.[1];
      const choice = n && all[Number(n) - 1];
      if (choice) start(choice.id, choice.mode);
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [here]);
  const side = useSide<HTMLElement>();
  let n = 0;
  return (
    <section
      ref={side}
      className="panel game-chooser"
      role="dialog"
      aria-label="Play here"
      data-testid="game-chooser"
    >
      <h2>{here.length > 1 ? 'What do you play?' : 'How do you play?'}</h2>
      {here.map((id) => (
        <div key={id}>
          <h3>{MINIGAMES[id].title}</h3>
          <div className="menu">
            {MINIGAMES[id].modes.map((m) => {
              n += 1;
              return (
                <button
                  key={m.id}
                  className={n === 1 ? 'primary' : ''}
                  data-testid={`choose-${id}-${m.id}`}
                  onClick={() => start(id, m.id)}
                >
                  {n < 10 && <kbd>{n}</kbd>} {m.label}
                </button>
              );
            })}
          </div>
        </div>
      ))}
      {!here.length && <p>Nothing can be played right here.</p>}
      <button onClick={() => setOverlay(null)}>Not now</button>
    </section>
  );
}

function start(id: MiniGameId, mode: string) {
  const why = useMiniGameStore.getState().start(id, mode);
  useAppStore.getState().setOverlay(null);
  if (why) useTaskStore.getState().notify(why);
}
