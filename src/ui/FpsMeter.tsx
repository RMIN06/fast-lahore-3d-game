import { useAppStore } from '../state/app-store';
import { useFps } from './use-fps';

function Meter() {
  const fps = useFps();
  return (
    <output
      className="fps-meter"
      aria-label="Frames per second"
      aria-live="off"
    >
      {fps ?? '–'} FPS
    </output>
  );
}

/** Small counter in the corner, switched on in Settings. */
export const FpsMeter = () =>
  useAppStore((s) => s.settings.showFps) ? <Meter /> : null;
