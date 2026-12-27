import { useEffect, useRef } from 'react';
import { useAppStore } from '../state/app-store';
import { fighting } from './hook';
import { useFightStore } from './store';
import './fight.css';

const KEYS = [
  ['R', 'punch'],
  ['C', 'kick'],
  ['Z', 'dodge'],
] as const;

/** The opponent's bar over his head, and the three keys while a fight goes on. */
export default function FightHud() {
  const s = useFightStore();
  const overlay = useAppStore((a) => a.overlay);
  const bar = useRef<HTMLDivElement>(null);
  const shown = s.on && !overlay;
  // FightScene moves it in every picture.
  useEffect(() => {
    fighting.bar = shown ? (bar.current ?? undefined) : undefined;
    return () => {
      fighting.bar = undefined;
    };
  }, [shown]);
  if (!shown) return null;
  return (
    <div className="fight-hud" data-testid="fight-hud">
      <div
        ref={bar}
        className={`fight-bar${s.warns ? ' warns' : ''}`}
        data-testid="fight-bar"
        role="meter"
        aria-label="Strength of the other one"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={s.left}
      >
        <b aria-hidden>{s.warns ? '!' : s.tame ? '✋' : '✊'}</b>
        <i>
          <span style={{ width: `${s.left}%` }} />
        </i>
      </div>
      <p className="fight-keys">
        {KEYS.map(([key, does]) => (
          <span
            key={key}
            className={s.warns && key === 'Z' ? 'now' : undefined}
          >
            <kbd>{key}</kbd> {does}
          </span>
        ))}
      </p>
    </div>
  );
}
