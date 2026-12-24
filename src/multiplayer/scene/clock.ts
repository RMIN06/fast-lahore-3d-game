import { PAUSING, useAppStore } from '../../state/app-store';
import { gameClock, useClockStore } from '../../state/clock-store';

/**
 * Everybody in a room has the real time in Lahore, whatever the settings and
 * the time panel say. The result gives the player's own clock back.
 */
export function shareClock(): () => void {
  const clock = useClockStore.getState;
  const { day, minutes, speed, live } = gameClock;
  // An open menu stops the clock by itself and starts it again.
  const paused =
    gameClock.paused && !PAUSING.includes(useAppStore.getState().overlay);
  clock().setLive(true);
  const stop = useClockStore.subscribe((s) => {
    if (!s.live) clock().setLive(true);
  });
  let left = false;
  return () => {
    if (left) return;
    left = true;
    stop();
    const { settings } = useAppStore.getState();
    const real = settings.clock !== 'fast';
    clock().setLive(real);
    if (real || live) return;
    clock().setTime(minutes, day);
    clock().setSpeed(speed);
    clock().setPaused(paused);
  };
}
