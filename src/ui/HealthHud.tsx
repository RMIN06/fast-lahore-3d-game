import { useEffect, useState } from 'react';
import { fxPlay, fxWant } from '../fx/sound';
import { useAppStore } from '../state/app-store';
import { useCameraStore } from '../state/camera-store';
import { useFaithStore } from '../state/faith-store';
import { gameWaits } from '../state/game-waits';
import {
  hurtByDriving,
  onHurt,
  recover,
  sideOf,
  useHealthStore,
} from '../state/health-store';
import type { Side } from '../state/health-store';
import { usePlayerStore } from '../state/player-store';
import './health.css';

const TICK_MS = 200;

/**
 * What health needs beside its bar (hud/Meters.tsx): it comes back with rest, and a
 * red edge shows where a hit came from.
 */
export default function HealthHud() {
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

  if (overlay || camera || quiet || !edge) return null;
  return (
    <i
      key={edge.id}
      className="health-edge"
      data-side={edge.side}
      aria-hidden
    />
  );
}
