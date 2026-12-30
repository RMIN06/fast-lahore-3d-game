import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { usePictureStore } from '../state/picture-store';
import { goodMarks } from '../systems/own-face';
import type { Marks, Spot } from '../systems/own-face';
import { openPicture } from '../world/own-figure';

// The player's picture, large, with points on eyes, mouth, chin and cheek: where the
// game did not find them well they are pulled into place, and the figure beside it
// follows at once.

/** For a picture in which no face was found: about where one is on a card. */
const USUAL: Marks = {
  left: [0.4, 0.42],
  right: [0.6, 0.42],
  mouth: [0.5, 0.58],
  chin: [0.5, 0.69],
  half: 0.23,
};
type Point = 'left' | 'right' | 'mouth' | 'chin' | 'cheek';
const NAMES: Record<Point, string> = {
  left: 'Left eye',
  right: 'Right eye',
  mouth: 'Between the lips',
  chin: 'Chin',
  cheek: 'Edge of the cheek',
};
const POINTS = Object.keys(NAMES) as Point[];
/** One press of an arrow key, as a share of the picture. */
const STEP = 0.004;
/** Pulled points are taken over so often at the most (ms): each time the face is laid out anew. */
const EVERY = 120;

const middle = (m: Marks) => (m.left[0] + m.right[0]) / 2;
const placeOf = (m: Marks, p: Point): Spot =>
  p === 'cheek'
    ? [middle(m) + m.half, (m.left[1] + m.right[1] + m.mouth[1]) / 3]
    : m[p];
const moved = (m: Marks, p: Point, [x, y]: Spot): Marks =>
  p === 'cheek' ? { ...m, half: x - middle(m) } : { ...m, [p]: [x, y] };

export function FaceFit({
  picture,
  onDone,
}: {
  picture: string;
  onDone: () => void;
}) {
  const { marks, faceOn, mark, showFace } = usePictureStore();
  const [found, setFound] = useState<Marks>();
  const [now, setNow] = useState<Marks | undefined>(marks);
  const [held, setHeld] = useState<Point>();
  const frame = useRef<HTMLDivElement>(null);
  const waits = useRef<ReturnType<typeof setTimeout>>(undefined);
  const newest = useRef<Marks>(undefined);
  useEffect(() => {
    let live = true;
    void openPicture(picture).then(
      (o) => live && setFound(o.found ?? USUAL),
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [picture]);
  const give = () => {
    clearTimeout(waits.current);
    waits.current = undefined;
    if (newest.current) mark(newest.current);
    newest.current = undefined;
  };
  useEffect(() => () => clearTimeout(waits.current), []);
  const shown = now ?? found;
  const put = (p: Point, at: Spot) => {
    if (!shown) return;
    const next = moved(shown, p, at);
    if (!goodMarks(next)) return;
    setNow(next);
    newest.current = next;
    waits.current ??= setTimeout(give, EVERY);
  };
  const done = () => {
    give();
    onDone();
  };
  return createPortal(
    <div
      className="fit"
      role="dialog"
      aria-label="Fit the face"
      onKeyDown={(e) => {
        // Esc closes this, not the page under it.
        if (e.code === 'Escape' || e.code === 'Enter') e.stopPropagation();
        if (e.code === 'Escape') done();
      }}
    >
      <h2>Fit the face</h2>
      <p>Pull each point to its place. Your figure follows.</p>
      <div
        className="fit__frame"
        ref={frame}
        onPointerMove={(e) => {
          const box = frame.current?.getBoundingClientRect();
          if (held && box)
            put(held, [
              (e.clientX - box.left) / box.width,
              (e.clientY - box.top) / box.height,
            ]);
        }}
        onPointerUp={() => setHeld(undefined)}
      >
        <img src={picture} alt="" draggable={false} />
        {shown &&
          POINTS.map((p, i) => {
            const [x, y] = placeOf(shown, p);
            return (
              <button
                key={p}
                type="button"
                autoFocus={i === 0}
                className={`fit__point fit__point--${p}`}
                style={{ left: `${x * 100}%`, top: `${y * 100}%` }}
                aria-label={NAMES[p]}
                title={NAMES[p]}
                onPointerDown={(e) => {
                  frame.current?.setPointerCapture(e.pointerId);
                  setHeld(p);
                }}
                onKeyDown={(e) => {
                  const by = {
                    ArrowLeft: [-STEP, 0],
                    ArrowRight: [STEP, 0],
                    ArrowUp: [0, -STEP],
                    ArrowDown: [0, STEP],
                  }[e.code];
                  if (!by) return;
                  e.preventDefault();
                  put(p, [x + by[0]!, y + by[1]!]);
                }}
              />
            );
          })}
      </div>
      <label>
        <input
          type="checkbox"
          checked={faceOn}
          onChange={(e) => showFace(e.target.checked)}
        />
        My face on my figure
      </label>
      <div className="fit__foot">
        <button
          type="button"
          onClick={() => {
            newest.current = undefined;
            setNow(undefined);
            mark(undefined);
          }}
        >
          Find again
        </button>
        <button type="button" className="fit__done" onClick={done}>
          Done
        </button>
      </div>
    </div>,
    document.body,
  );
}
