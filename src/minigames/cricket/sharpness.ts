import { useAppStore } from '../../state/app-store';
import { LEAST as USUAL_LEAST, useSceneStore } from '../../state/scene-store';
import { presetOf } from '../../systems/presets';

// The cricket view is the hardest one for a small graphics chip: the ground fills the whole
// picture and every pixel of it counts. On a full 1080p screen a match draws a few pixels
// less, and gives them back at the end.

/** Pixels a match draws on small chips, 1632 x 918: the step "Low plus" on a 1080p screen. */
const PIXELS = 1.5e6;
/** Never less than this share: below it lines and the ball get soft. */
const LEAST = 0.85;
/** Where even that is too slow, Automatic may go down to here in a match. */
const LEAST_SLOW = 0.72;

/** Share of the screen's pixels for a window of this size, from the share it has now. */
export const matchScale = (
  scale: number,
  width: number,
  height: number,
): number =>
  Math.min(scale, Math.max(LEAST, Math.sqrt(PIXELS / (width * height))));

/** The scale of the graphics level, as QualityDriver sets it. */
const usual = (): number =>
  Math.min(
    window.devicePixelRatio || 1,
    presetOf(useAppStore.getState().settings).scale,
  );

/** Draws fewer pixels until the returned function is called. */
export function lighterPicture(): () => void {
  if (typeof window === 'undefined') return () => {}; // the tests play without a screen
  const { settings } = useAppStore.getState();
  // Whoever chose the sharpness, or a level for strong graphics cards, keeps it.
  if (settings.detail?.sharpness || presetOf(settings).post) return () => {};
  const scale = matchScale(usual(), window.innerWidth, window.innerHeight);
  if (scale >= usual()) return () => {};
  useSceneStore.setState({ scale, least: LEAST_SLOW });
  return () => useSceneStore.setState({ scale: usual(), least: USUAL_LEAST });
}
