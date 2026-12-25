import { PAUSING, useAppStore } from '../../state/app-store';
import { gameClock, heldTime, useClockStore } from '../../state/clock-store';

const fast = () => useAppStore.getState().settings.clock === 'fast';

/**
 * Everybody in a room has the real time in Lahore, whatever the settings and
 * the time panel say. The result gives the player's own clock back. A story
 * shows its own hour meanwhile and goes first.
 */
export function shareClock(): () => void {
  const clock = useClockStore.getState;
  const { day, minutes, live } = heldTime.current ?? gameClock;
  const { speed } = gameClock;
  // An open menu stops the clock by itself and starts it again.
  const paused =
    gameClock.paused && !PAUSING.includes(useAppStore.getState().overlay);
  clock().setLive(true);
  const stop = useClockStore.subscribe((s) => {
    if (!s.live) clock().setLive(true);
  });
  // A save keeps the player's own hour. Only for the moment of saving: tasks and
  // stories wait for as long as time is held.
  const save = useAppStore.getState().saveNow;
  useAppStore.setState({
    saveNow: () => {
      if (live || !fast()) return save();
      const story = heldTime.current;
      heldTime.current = { day, minutes, live };
      try {
        return save();
      } finally {
        heldTime.current = story;
      }
    },
  });
  const giveBack = () => {
    clock().setTime(minutes, day);
    clock().setSpeed(speed);
    clock().setPaused(paused);
  };
  let left = false;
  return () => {
    if (left) return;
    left = true;
    stop();
    useAppStore.setState({ saveNow: save });
    clock().setLive(!fast());
    if (live || !fast()) return;
    if (!heldTime.current) return giveBack();
    Object.assign(heldTime.current, { day, minutes });
    const over = useClockStore.subscribe(() => {
      if (heldTime.current) return;
      over();
      if (fast()) giveBack();
    });
  };
}
