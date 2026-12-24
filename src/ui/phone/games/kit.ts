import { useCallback, useEffect, useRef, useState } from 'react';

// What the phone's games share: the keys, a sharp canvas, "how to play", and
// games that wait in the pocket while the phone is away.

export type Way = 'up' | 'down' | 'left' | 'right';
const WAYS: Record<string, Way | undefined> = {
  ArrowUp: 'up',
  KeyW: 'up',
  ArrowDown: 'down',
  KeyS: 'down',
  ArrowLeft: 'left',
  KeyA: 'left',
  ArrowRight: 'right',
  KeyD: 'right',
};
export interface GameKey {
  way: Way | undefined;
  code: string;
  shift: boolean;
  repeat: boolean;
  /** performance.now() of the press itself. */
  time: number;
}

const pocket = new Map<string, unknown>();
/** The game's own state object; it is still there when the phone opens again. */
export function useKept<T>(id: string, make: () => T): [T, (next: T) => void] {
  const [value, setValue] = useState<T>(() => {
    if (!pocket.has(id)) pocket.set(id, make());
    return pocket.get(id) as T;
  });
  const keep = useCallback(
    (next: T) => {
      pocket.set(id, next);
      setValue(next);
    },
    [id],
  );
  return [value, keep];
}

/**
 * Keys for the game: arrows and WASD as directions, everything else by code.
 * Return true when the key was used, so nothing else (scrolling, a focused
 * button) reacts to it.
 */
export function useGameKeys(handle: (key: GameKey) => boolean): void {
  const latest = useRef(handle);
  latest.current = handle;
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.altKey || e.metaKey) return;
      const used = latest.current({
        way: WAYS[e.code],
        code: e.code,
        shift: e.shiftKey,
        repeat: e.repeat,
        time: e.timeStamp || performance.now(),
      });
      if (!used) return;
      e.preventDefault();
      e.stopPropagation();
    };
    window.addEventListener('keydown', down, true);
    return () => window.removeEventListener('keydown', down, true);
  }, []);
}

/** Calls `draw(seconds, dt)` for every picture while `on`. */
export function useFrames(
  draw: (now: number, dt: number) => void,
  on = true,
): void {
  const latest = useRef(draw);
  latest.current = draw;
  useEffect(() => {
    if (!on) return;
    let frame = 0,
      last = performance.now();
    const next = (t: number) => {
      const now = Math.max(t, last);
      latest.current(now, Math.min(0.1, (now - last) / 1000));
      last = now;
      frame = requestAnimationFrame(next);
    };
    frame = requestAnimationFrame(next);
    return () => cancelAnimationFrame(frame);
  }, [on]);
}

/** A canvas as sharp as the screen; `scale` turns CSS pixels into dots. */
export function fit(canvas: HTMLCanvasElement): {
  pen: CanvasRenderingContext2D;
  width: number;
  height: number;
} {
  const box = canvas.getBoundingClientRect();
  // The phone is drawn larger on big screens (--ui), so measure what is seen.
  const width = canvas.clientWidth || 1,
    height = canvas.clientHeight || 1;
  const sharp = Math.min(
    3,
    Math.max(1, (box.width / width) * window.devicePixelRatio),
  );
  const w = Math.round(width * sharp),
    h = Math.round(height * sharp);
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  const pen = canvas.getContext('2d')!;
  pen.setTransform(w / width, 0, 0, h / height, 0, 0);
  return { pen, width, height };
}

/** Where the mouse is on an element: shares 0..1 of its width and height. */
export function share(e: { clientX: number; clientY: number }, on: Element) {
  const box = on.getBoundingClientRect();
  return {
    x: (e.clientX - box.left) / box.width,
    y: (e.clientY - box.top) / box.height,
  };
}

const known = new Set<string>();
export interface Manual {
  /** "How to play" covers the board: the game waits. */
  reading: boolean;
  read: (reading: boolean) => void;
}
/** Open the first time a game is played, and whenever "?" is pressed. */
export function useManual(id: string): Manual {
  const [reading, setReading] = useState(() => !known.has(id));
  const read = useCallback(
    (on: boolean) => {
      if (!on) known.add(id);
      setReading(on);
    },
    [id],
  );
  return { reading, read };
}
