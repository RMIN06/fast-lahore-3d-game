import { useEffect, useRef } from 'react';
import { prefersStill } from '../motion';
import { backdrop } from './backdrop-zoom';
import { createDepthView } from './depth-view-gl';
import type { DepthView } from './depth-view-gl';
import depth from './depth.webp';
import view from './view.webp';

/** Where the camera walks to: the lit doorway of Block B in the picture. */
const DOOR = [0.683, 0.4] as const;
const FRAME_MS = 1000 / 31;
/** How long the camera needs to walk to a new distance (seconds). */
const WALK = 1.6;

/**
 * Block B at blue hour, behind the title and registration: a picture made by the
 * game's own engine (title/capture.mjs) that moves in depth with the mouse. Without
 * WebGL or with reduced motion the still picture is shown.
 */
export function Backdrop({ zoom = 1.05 }: { zoom?: number }) {
  const host = useRef<HTMLDivElement>(null);
  const target = useRef(zoom);
  target.current = zoom;

  useEffect(() => {
    // A canvas of its own for every start: a closed 3D view leaves a dead canvas.
    const node = document.createElement('canvas');
    node.className = 'backdrop__live';
    host.current!.append(node);
    const lost = () => node.classList.remove('backdrop__live--on');
    node.addEventListener('webglcontextlost', lost);
    const still = prefersStill();
    let scene: DepthView | undefined;
    let frame = 0,
      last = 0,
      live = true;
    let from = backdrop.zoom,
      to = target.current;
    const start = performance.now();
    let since = start;
    const mouse = { x: 0, y: 0 },
      eye = { x: 0, y: 0 };
    const size = () => {
      const scale = Math.min(1, 1600 / window.innerWidth);
      scene?.resize(
        Math.round(window.innerWidth * scale),
        Math.round(window.innerHeight * scale),
      );
      if (still) paint(start + WALK * 1000);
    };
    const paint = (now: number) => {
      const seconds = (now - start) / 1000;
      // Each page asks for its own distance: the walk goes on from where it is.
      if (to !== target.current) {
        from = backdrop.zoom;
        to = target.current;
        since = now;
      }
      const k = Math.min(1, (now - since) / 1000 / WALK);
      const eased = still ? 1 : 1 - Math.pow(1 - k, 3);
      backdrop.zoom = from + (to - from) * eased;
      eye.x += (mouse.x - eye.x) * 0.06;
      eye.y += (mouse.y - eye.y) * 0.06;
      const sway = still ? 0 : 1;
      scene?.draw({
        x: eye.x * 0.02 + Math.sin(seconds * 0.23) * 0.007 * sway,
        y: eye.y * 0.01 + Math.sin(seconds * 0.31) * 0.003 * sway,
        zoom: backdrop.zoom,
        aim: DOOR,
        time: still ? 0 : seconds,
      });
    };
    const loop = (now: number) => {
      frame = requestAnimationFrame(loop);
      if (document.hidden || now - last < FRAME_MS - 2) return;
      last = now;
      paint(now);
    };
    const point = (event: PointerEvent) => {
      mouse.x = (event.clientX / window.innerWidth) * 2 - 1;
      mouse.y = 1 - (event.clientY / window.innerHeight) * 2;
    };
    createDepthView(node, view, depth)
      .then((made) => {
        if (!live) return made?.dispose();
        scene = made;
        if (!scene) return;
        size();
        node.classList.add('backdrop__live--on');
        if (still) return;
        window.addEventListener('pointermove', point);
        frame = requestAnimationFrame(loop);
      })
      .catch(() => {
        // The still picture underneath is enough.
      });
    window.addEventListener('resize', size);
    return () => {
      live = false;
      cancelAnimationFrame(frame);
      window.removeEventListener('pointermove', point);
      window.removeEventListener('resize', size);
      scene?.dispose();
      node.remove();
    };
  }, []);

  return (
    <div className="backdrop" aria-hidden ref={host}>
      <img className="backdrop__still" src={view} alt="" />
    </div>
  );
}
