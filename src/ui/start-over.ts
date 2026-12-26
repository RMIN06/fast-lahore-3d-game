import { useAppStore } from '../state/app-store';
import { useConductStore } from '../state/conduct-store';
import { useMiniGameStore } from '../state/minigame-store';
import { usePlayerStore } from '../state/player-store';
import { useTaskStore } from '../state/task-store';
import { clearFx } from '../fx/screen';
import { departmentSpawn } from '../systems/campus-geometry';
import { loadedCampus } from '../world/campus';
import { outdoorGroundAt } from '../world/interiors';

/** The host needs a picture or two to put a game away. */
const GAME_ENDS_MS = 160;

/**
 * After WASTED: the game is left properly and the player stands in front of the
 * department again, with full confidence. `then` runs when the campus may be
 * seen again. Call it behind a dark screen.
 */
export function startOver(then: () => void): void {
  const games = useMiniGameStore.getState();
  if (games.active) games.exit();
  useConductStore.getState().again();
  useAppStore.getState().setOverlay(null);
  setTimeout(() => {
    // The host has cleaned up; no card "You left the game" after this.
    useMiniGameStore.setState({ last: undefined, menu: false });
    const task = useTaskStore.getState();
    if (task.seated) task.setSeated(undefined);
    const { profile } = useAppStore.getState();
    if (profile) {
      const { position, yaw } = departmentSpawn(
        loadedCampus.campus,
        profile.departmentId,
      );
      usePlayerStore.getState().requestTeleport({
        position: [position[0], outdoorGroundAt(...position), position[1]],
        yaw,
      });
    }
    clearFx(0);
    setTimeout(then, GAME_ENDS_MS);
  }, GAME_ENDS_MS);
}
