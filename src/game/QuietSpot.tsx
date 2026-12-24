import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { useAppStore } from '../state/app-store';
import { audioEngine } from '../state/audio-store';
import { useFaithStore } from '../state/faith-store';
import { useMiniGameStore } from '../state/minigame-store';
import { usePlayerStore } from '../state/player-store';
import {
  holdRecitation,
  recitationVolume,
  stopRecitation,
} from '../state/recitation-player';
import { taskData, useTaskStore } from '../state/task-store';
import { useWorldStore } from '../state/world-store';
import { quietSeats } from '../systems/quiet-spot';
import { loadedCampus } from '../world/campus';

// Sitting under the big tree the eyes come down to where a sitter's are and the
// campus grows softer. It also tells the recitation when to wait. Mounted after
// the player, whose camera it lowers.

/** From a standing person's eyes down to a sitting one's (m). */
const LOWER = 0.42;
/** The campus while it is quiet, and under a recitation. */
const QUIET = 0.3,
  UNDER_RECITATION = 0.22;
const LOOK_EVERY = 0.25;

export function QuietSpot() {
  const { seats, washrooms } = useMemo(() => {
    const { fixtures, layouts } = taskData();
    return {
      seats: quietSeats(loadedCampus.campus, fixtures),
      washrooms: new Set(
        layouts
          .flatMap((l) => l.floors.flatMap((f) => f.rooms))
          .filter((r) => r.kind === 'washroom')
          .map((r) => r.spaceId),
      ),
    };
  }, []);
  const state = useRef({ age: LOOK_EVERY, down: 0 });

  // Leaving the game ends both.
  useEffect(
    () => () => {
      stopRecitation();
      audioEngine.setCalm(1);
      useFaithStore.setState({ quiet: false });
    },
    [],
  );

  // Under the player's own camera work, so it must come after it (see GameScreen).
  useFrame(({ camera }, delta) => {
    const s = state.current;
    const { seated } = useTaskStore.getState();
    const quiet = Boolean(seated && seats.has(seated.id));
    const target = quiet ? LOWER : 0;
    // Getting up is quicker than settling down.
    s.down += (target - s.down) * Math.min(1, delta * (quiet ? 2.2 : 8));
    if (
      s.down > 0.002 &&
      usePlayerStore.getState().mode === 'first' &&
      !useMiniGameStore.getState().active?.ownsCamera
    )
      camera.position.y -= s.down;

    s.age += delta;
    if (s.age < LOOK_EVERY) return;
    s.age = 0;
    if (quiet !== useFaithStore.getState().quiet)
      useFaithStore.setState({ quiet });
    const { spaceId } = useWorldStore.getState().location;
    holdRecitation('game', Boolean(useMiniGameStore.getState().active));
    holdRecitation('washroom', Boolean(spaceId && washrooms.has(spaceId)));
    recitationVolume(useAppStore.getState().settings.volume);
    const { heard } = useFaithStore.getState();
    audioEngine.setCalm(
      heard?.on && !heard.held ? UNDER_RECITATION : quiet ? QUIET : 1,
    );
  });
  return null;
}
