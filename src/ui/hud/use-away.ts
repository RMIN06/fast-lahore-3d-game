import { useAppStore } from '../../state/app-store';
import { useCameraStore } from '../../state/camera-store';
import { useFaithStore } from '../../state/faith-store';

/** Something else has the screen: a menu, the phone as a camera, the quiet place. */
export function useAway(): boolean {
  const covered = useAppStore((s) => s.overlay !== null);
  const camera = useCameraStore((s) => s.up);
  const quiet = useFaithStore((s) => s.quiet);
  return covered || camera || quiet;
}
