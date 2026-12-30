import { useEffect, useRef, useState } from 'react';
import { z } from 'zod';
import { useAppStore } from '../state/app-store';
import { usePlayerStore } from '../state/player-store';
import { crowd, playerBody } from '../state/salam-store';
import { readKept, writeKept } from '../systems/keep';
import { fighting } from './hook';
import { whyNot } from './now';
import { useFightStore } from './store';
import './fight.css';

const KEYS = [
  ['R', 'punch'],
  ['C', 'kick'],
  ['Z', 'dodge'],
] as const;

const KEPT = 'fight-keys',
  keptSchema = z.object({ told: z.boolean() });
const LOOK_MS = 500,
  TOLD_MS = 8000;
/** A fight could start with somebody this near, this far off the look (m, rad). */
const CLOSE = 1.8,
  FRONT = 0.7;

/** Does another man stand within reach, where fists are not forbidden? */
function couldFight(): boolean {
  if (playerBody() !== 'male') return false;
  const { position, yaw } = usePlayerStore.getState();
  const [x, y, z] = position;
  for (const f of fighting.foes?.() ?? [])
    if (
      f.no === undefined &&
      Math.hypot(f.x - x, f.z - z) < CLOSE &&
      Math.abs(f.y - y) < 1
    )
      return whyNot('male', position) === undefined;
  for (const { npc } of crowd.people.values()) {
    if (npc.day.body !== 'male' || npc.day.archetype !== 'student') continue;
    const dx = npc.position[0] - x,
      dz = npc.position[2] - z;
    if (Math.hypot(dx, dz) > CLOSE || Math.abs(npc.position[1] - y) > 1)
      continue;
    const off = Math.atan2(-dx, -dz) - yaw;
    if (Math.abs(Math.atan2(Math.sin(off), Math.cos(off))) < FRONT)
      return whyNot('male', position) === undefined;
  }
  return false;
}

/** Punch, kick and dodge are told once: the first time a fight could start. */
function useFirstTelling(): boolean {
  const [told, setTold] = useState(
    () => readKept(KEPT, keptSchema, { told: false }).told,
  );
  const [shown, setShown] = useState(false);
  useEffect(() => {
    if (told) return;
    const timer = window.setInterval(() => {
      if (!couldFight()) return;
      writeKept(KEPT, { told: true });
      setTold(true);
      setShown(true);
    }, LOOK_MS);
    return () => window.clearInterval(timer);
  }, [told]);
  useEffect(() => {
    if (!shown) return;
    const timer = window.setTimeout(() => setShown(false), TOLD_MS);
    return () => window.clearTimeout(timer);
  }, [shown]);
  return shown;
}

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
  const first = useFirstTelling();
  if (!shown && first && !overlay)
    return (
      <div className="fight-hud">
        <p className="fight-keys" data-testid="fight-first">
          <span>If there is ever a fight:</span>
          {KEYS.map(([key, does]) => (
            <span key={key}>
              <kbd>{key}</kbd> {does}
            </span>
          ))}
        </p>
      </div>
    );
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
