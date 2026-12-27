import { useEffect, useState } from 'react';
import { fxPlay, fxWant } from '../fx/sound';
import { useAppStore } from '../state/app-store';
import { useCameraStore } from '../state/camera-store';
import { useFaithStore } from '../state/faith-store';
import { gameWaits } from '../state/game-waits';
import {
  FULL,
  hurtByDriving,
  LOW,
  onHurt,
  recover,
  sideOf,
  useHealthStore,
} from '../state/health-store';
import type { Side } from '../state/health-store';
import { usePlayerStore } from '../state/player-store';
import './health.css';

const TICK_MS = 200;
/** The arc: from the left over the lowest point to the right, round the map. */
const R = 81,
  LONG = Math.PI * R,
  ARC = `M${74 - R} 74a${R} ${R} 0 0 0 ${2 * R} 0`;
const MARKS = [45, 90, 135]
  .map((deg) => {
    const c = Math.cos((deg * Math.PI) / 180),
      s = Math.sin((deg * Math.PI) / 180);
    return `M${74 + c * (R - 4)} ${74 + s * (R - 4)}L${74 + c * (R + 4)} ${74 + s * (R + 4)}`;
  })
  .join('');

/** Health at the rim of the mini-map, and a red edge where a hit came from. */
export default function HealthHud() {
  const health = useHealthStore((s) => Math.ceil(s.health));
  const overlay = useAppStore((s) => s.overlay);
  const camera = useCameraStore((s) => s.up);
  const quiet = useFaithStore((s) => s.quiet);
  const [edge, setEdge] = useState<{ id: number; side: Side }>();

  useEffect(() => {
    fxWant('accident');
    // For one visit only.
    useHealthStore.getState().wake();
    let shown = -Infinity;
    const offs = [
      hurtByDriving(),
      onHurt((h) => {
        const now = performance.now();
        // A fire hurts all the time: one edge after the other, not one each picture.
        if (h.by === 'fire' && now - shown < 600) return;
        shown = now;
        const { position, yaw } = usePlayerStore.getState();
        const side =
          h.by === 'fire' || !h.from ? 'all' : sideOf(h.from, position, yaw);
        setEdge((e) => ({ id: (e?.id ?? 0) + 1, side }));
        if (h.by === 'crash' || h.by === 'blast' || h.by === 'fall')
          fxPlay('fx-accident-hit', {
            gain: Math.min(1.3, 0.6 + h.amount / 60),
          });
      }),
    ];
    const timer = window.setInterval(() => {
      if (!gameWaits()) recover(TICK_MS / 1000);
    }, TICK_MS);
    return () => {
      offs.forEach((off) => off());
      window.clearInterval(timer);
      useHealthStore.getState().wake();
    };
  }, []);

  if (overlay || camera || quiet) return null;
  const state = health <= LOW ? 'bad' : health <= 55 ? 'low' : 'good';
  return (
    <>
      <div
        className="health"
        role="meter"
        aria-label="Health"
        aria-valuemin={0}
        aria-valuemax={FULL}
        aria-valuenow={health}
        data-testid="health"
        data-state={state}
        data-full={health >= FULL || undefined}
      >
        <svg viewBox="0 0 148 148" aria-hidden>
          <path className="health__rim" d={ARC} />
          <path className="health__lost" d={ARC} />
          <path
            className="health__left"
            d={ARC}
            strokeDasharray={`${LONG} ${LONG * 2}`}
            strokeDashoffset={LONG * (1 - health / FULL)}
          />
          <path className="health__marks" d={MARKS} />
          <path
            className="health__heart"
            d="M74 168c-9-7-15-11-15-18a8 8 0 0 1 15-4 8 8 0 0 1 15 4c0 7-6 11-15 18Z"
          />
        </svg>
      </div>
      {edge && (
        <i
          key={edge.id}
          className="health-edge"
          data-side={edge.side}
          aria-hidden
        />
      )}
    </>
  );
}
