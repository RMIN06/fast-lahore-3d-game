import { useEffect, useState } from 'react';
import { MINIGAMES } from '../minigames/registry';
import { useAppStore } from '../state/app-store';
import { useMiniGameStore } from '../state/minigame-store';
import { inPrayerPlace } from '../state/quiet';
import { useTaskStore } from '../state/task-store';
import { daily, onDaily, tellDaily } from '../systems/daily';
import type { Daily } from '../systems/daily';
import './daily-goal.css';

// The goal of the day (src/systems/daily.ts): one line on the start card and on the
// phone, one line in the news, and a word when it is reached. It never asks twice.

function useDaily(): Daily {
  const [now, setNow] = useState(daily);
  useEffect(() => onDaily(setNow), []);
  return now;
}

/** On the start card of its game and on the result card. */
export function DailyLine({ game }: { game: string | undefined }) {
  const { goal, done, best } = useDaily();
  if (goal.game !== game) return null;
  return (
    <p className={`daily${done ? ' is-done' : ''}`} data-testid="daily-goal">
      <b>{done ? 'Goal of the day: done' : 'Goal of the day'}</b>
      <span>{goal.text}</span>
      {best && <small>Best today: {best}</small>}
    </p>
  );
}

/** On the first page of the phone. */
export function DailyOnPhone() {
  const { goal, done, best } = useDaily();
  return (
    <p className="daily-phone" data-testid="daily-phone">
      Today in <b>{MINIGAMES[goal.game].title}</b>: {goal.text}
      {done ? ' ✓' : best ? ` · ${best}` : ''}
    </p>
  );
}

/** So long somebody walks about first, and so long the last news stands alone (ms). */
const CALM = 40_000;
const STAY = 3600;

/** Drives the line in the news, and says so when the goal is reached in a match. */
export function DailyNews() {
  const [won, setWon] = useState<Daily>();
  useEffect(() => {
    let calm = 0,
      seen = useTaskStore.getState().notice;
    const timer = window.setInterval(() => {
      const { notice, notify } = useTaskStore.getState();
      const busy =
        document.hidden ||
        useAppStore.getState().overlay !== null ||
        useMiniGameStore.getState().active !== undefined ||
        notice !== seen ||
        inPrayerPlace();
      seen = notice;
      calm = busy ? 0 : calm + 1000;
      if (calm < CALM) return;
      window.clearInterval(timer);
      if (!tellDaily()) return;
      const { goal } = daily();
      notify(`Goal of the day, ${MINIGAMES[goal.game].title}: ${goal.text}`);
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);
  useEffect(() => onDaily((now, reached) => reached && setWon(now)), []);
  useEffect(() => {
    if (!won) return;
    const timer = window.setTimeout(() => setWon(undefined), STAY);
    return () => window.clearTimeout(timer);
  }, [won]);
  if (!won) return null;
  return (
    <p className="daily-won" role="status" data-testid="daily-won">
      <b>Goal of the day: done</b>
      <span>{won.goal.text}</span>
    </p>
  );
}
