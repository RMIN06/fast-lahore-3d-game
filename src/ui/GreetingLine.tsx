import { useEffect } from 'react';
import { useFightStore } from '../fight/store';
import { useAppStore } from '../state/app-store';
import { useSalamStore } from '../state/salam-store';
import { useMiniGameStore } from '../state/minigame-store';
import { ANSWER, ANSWER_KEY, HELLO } from '../systems/greetings';
import './greeting-line.css';

/** How long a salam can be read and answered, and the answer after it (ms). */
const SALAM_MS = 5500,
  ANSWER_MS = 2500;

/** What somebody says in passing, also for those who play without sound. */
export function GreetingLine() {
  const line = useSalamStore((s) => s.line);
  const overlay = useAppStore((s) => s.overlay);
  const playing = useMiniGameStore((s) => Boolean(s.active));
  const fights = useFightStore((s) => s.on);
  const hidden =
    playing || fights || (overlay !== null && overlay !== 'dialogue');
  const open =
    line !== undefined &&
    !line.answered &&
    line.greeting.listener === 'player' &&
    !hidden;

  useEffect(() => {
    if (!line) return;
    const { clear } = useSalamStore.getState();
    const timer = window.setTimeout(
      clear,
      line.answered ? ANSWER_MS : SALAM_MS,
    );
    return () => window.clearTimeout(timer);
  }, [line]);

  useEffect(() => {
    if (!open) return;
    const key = (e: KeyboardEvent) => {
      if (e.code === ANSWER_KEY.code && !e.repeat)
        useSalamStore.getState().answer();
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [open]);

  if (!line || hidden) return null;
  const friends = line.greeting.kind === 'friends';
  return (
    <p
      key={line.id}
      className={`greeting${overlay ? ' greeting--talk' : ''}${friends ? ' greeting--aside' : ''}`}
      role="status"
      data-testid="greeting"
      data-kind={line.answered ? 'answer' : line.greeting.kind}
      data-voiced={line.greeting.voiced && !line.answered}
    >
      <span className="greeting__who">{line.who}:</span>{' '}
      <span lang={line.text === HELLO ? 'en' : 'ur-Latn'}>{line.text}</span>
      {open && (
        <span className="greeting__answer">
          <kbd>{ANSWER_KEY.label}</kbd> <span lang="ur-Latn">{ANSWER}</span>
        </span>
      )}
    </p>
  );
}
