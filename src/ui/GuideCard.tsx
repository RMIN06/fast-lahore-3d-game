import { useEffect } from 'react';
import { useAppStore } from '../state/app-store';
import { useGuideStore } from '../state/guide-store';
import { useMiniGameStore } from '../state/minigame-store';
import { useTaskStore } from '../state/task-store';
import { useDriveStore } from '../driving/store';
import { MINIGAMES } from '../minigames/registry';
import { metresText } from '../systems/guide';
import { KeyRing } from './hud/KeyRing';
import { useHere } from './hud/use-here';
import './guide.css';

/**
 * Where one is going and that X stops it. The small map has the way and the metres, so
 * the card steps back after a while; without the map it stays and tells the metres.
 */
export function GuideCard() {
  const goal = useGuideStore((s) => s.goal);
  const metres = useGuideStore((s) => s.metres);
  const turn = useGuideStore((s) => s.turn);
  const busy = useAppStore((s) => s.overlay !== null);
  const playing = useMiniGameStore((s) => Boolean(s.active));
  const map = useAppStore((s) => s.settings.miniMap ?? true);
  const on = Boolean(goal) && !busy && !playing;
  const here = useHere(goal?.title, { first: true, held: !map, stay: 7000 });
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
    <p
      className={`guide-card comes${here ? ' is-here' : ''}`}
      data-testid="guide"
      data-metres={metres}
    >
      <svg viewBox="0 0 24 24" aria-hidden>
        <path
          d="M12 3 L18.500 19 L12 15.500 L5.500 19 Z"
          style={{ transform: `rotate(${(turn * 180) / Math.PI}deg)` }}
        />
      </svg>
      <strong>{goal.title}</strong>
      <span className="guide-card__far">
        {metres ? metresText(metres) : '…'}
      </span>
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
  const playing = useMiniGameStore((s) => Boolean(s.active || s.last?.finished));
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
