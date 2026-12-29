import { useState } from 'react';
import type { KeyboardEvent, PointerEvent } from 'react';
import { hsvToRgb, rgbToHsv, toHex, toRgb } from '../systems/wardrobe';
import type { Hsv } from '../systems/wardrobe';
import { clamp, wheelAt } from './look-choice';

/** One press of an arrow key: degrees round the wheel, and steps to its edge. */
const TURN = 6,
  OUT = 0.05;

/** Any colour: round the wheel the hue, outwards stronger, and below how light it is. */
export function ColourWheel({
  label,
  value,
  onPick,
}: {
  label: string;
  value: string;
  onPick: (colour: string) => void;
}) {
  const [at, setAt] = useState(() => rgbToHsv(toRgb(value)));
  // Grey and black have no hue of their own: the hand stays where it was put.
  const now = toHex(hsvToRgb(at)) === value ? at : rgbToHsv(toRgb(value));
  const put = (next: Hsv) => {
    setAt(next);
    onPick(toHex(hsvToRgb(next)));
  };
  const point = (e: PointerEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - box.left) / box.width) * 2 - 1;
    const y = ((e.clientY - box.top) / box.height) * 2 - 1;
    // A wheel that was turned black or white shows a colour again when it is touched.
    put({ ...wheelAt(x, y), v: now.v < 0.08 ? 0.7 : now.v });
  };
  const key = (e: KeyboardEvent) => {
    const step: Record<string, Partial<Hsv>> = {
      ArrowLeft: { h: (now.h + 360 - TURN) % 360 },
      ArrowRight: { h: (now.h + TURN) % 360 },
      ArrowUp: { s: clamp(now.s + OUT) },
      ArrowDown: { s: clamp(now.s - OUT) },
    };
    const to = step[e.code];
    if (!to) return;
    e.preventDefault();
    put({ ...now, ...to });
  };
  const angle = (now.h * Math.PI) / 180;
  const full = toHex(hsvToRgb({ ...now, v: 1 }));
  return (
    <div className="wheel">
      <div
        className="wheel__round"
        role="slider"
        tabIndex={0}
        data-arrows="own"
        aria-label={`${label}: colour wheel`}
        aria-valuemin={0}
        aria-valuemax={359}
        aria-valuenow={Math.round(now.h)}
        aria-valuetext={value}
        onKeyDown={key}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          point(e);
        }}
        onPointerMove={(e) => {
          if (e.currentTarget.hasPointerCapture(e.pointerId)) point(e);
        }}
      >
        <i
          style={{
            left: `${50 + 50 * now.s * Math.sin(angle)}%`,
            top: `${50 - 50 * now.s * Math.cos(angle)}%`,
            backgroundColor: value,
          }}
        />
      </div>
      <input
        type="range"
        min={0}
        max={100}
        value={Math.round(now.v * 100)}
        aria-label={`${label}: light or dark`}
        style={{ backgroundImage: `linear-gradient(90deg, #000, ${full})` }}
        onChange={(e) => put({ ...now, v: Number(e.target.value) / 100 })}
      />
    </div>
  );
}
