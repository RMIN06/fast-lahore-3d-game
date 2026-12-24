import { useEffect } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { useAppStore } from '../state/app-store';
import { useSceneStore } from '../state/scene-store';

// Behind the loading screen, and behind the title and registration pages, the campus
// gets ready but nothing is drawn. Drawing would wait for each new shader in turn;
// left alone, the graphics driver builds all of them side by side.

/** A frame callback with a priority takes over drawing, and this one draws nothing. */
function Closed() {
  useFrame(() => undefined, 1);
  return null;
}

export function Curtain() {
  const playing = useAppStore((s) => s.screen === 'game');
  const ready = useSceneStore((s) => s.worldReady);
  const invalidate = useThree((s) => s.invalidate);
  // Before the start frames only come when asked for (see GameScreen): go on from here.
  useEffect(() => invalidate(), [invalidate, playing]);
  return playing && ready ? null : <Closed />;
}
