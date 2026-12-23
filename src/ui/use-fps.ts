import { useEffect, useState } from 'react';

const EVERY_MS = 500;

/** Frames per second the screen really shows, measured twice a second. */
export function useFps(): number | undefined {
  const [fps, setFps] = useState<number>();
  useEffect(() => {
    let frames = 0,
      since = performance.now(),
      handle = 0;
    const tick = () => {
      const now = performance.now();
      frames += 1;
      if (now - since >= EVERY_MS) {
        setFps(Math.round((frames * 1000) / (now - since)));
        frames = 0;
        since = now;
      }
      handle = requestAnimationFrame(tick);
    };
    handle = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(handle);
  }, []);
  return fps;
}
