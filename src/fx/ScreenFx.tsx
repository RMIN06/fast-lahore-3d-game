import { useEffect, useRef } from 'react';
import { fx, stepFx } from './screen';
import { fxPlay, fxWant } from './sound';
import './screen-fx.css';

/** Draws the film tricks of screen.ts over the picture, under the words. */
export function ScreenFx() {
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let frame = 0,
      last = performance.now(),
      filter = '';
    const draw = (now: number) => {
      frame = requestAnimationFrame(draw);
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      if (fx.heart.bpm) fxWant('heart');
      stepFx(dt, () =>
        fxPlay('fx-heart-beat', { gain: fx.heart.strength, vital: true }),
      );
      const el = root.current;
      if (!el) return;
      const { black, red, grey, edges, white, blur } = fx.now;
      const beat = fx.heart.pulse * 0.35 * fx.heart.strength;
      const set = (name: string, v: number) =>
        el.style.setProperty(name, v.toFixed(3));
      const any = black + red + edges + white + beat > 0.002;
      el.hidden = !any;
      if (any) {
        set('--black', black);
        set('--red', red);
        set('--edges', Math.min(1, edges + beat));
        set('--white', white);
      }
      const next =
        grey > 0.01 || blur > 0.05
          ? `grayscale(${grey.toFixed(2)}) blur(${blur.toFixed(1)}px)`
          : '';
      if (next !== filter) {
        filter = next;
        const canvas = document.querySelector<HTMLElement>('main canvas');
        if (canvas) canvas.style.filter = next;
      }
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, []);
  return (
    <div ref={root} className="screen-fx" aria-hidden hidden>
      <i className="screen-fx__red" />
      <i className="screen-fx__edges" />
      <i className="screen-fx__black" />
      <i className="screen-fx__white" />
    </div>
  );
}
