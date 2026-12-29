import { useEffect, useRef, useState } from 'react';
import { fxPlay } from '../fx/sound';
import { useConductStore } from '../state/conduct-store';
import type { Progress } from '../state/conduct-store';
import { BOMBS_NEEDED, wonText } from './conduct-words';
import { Bomb } from './conduct-parts';
import { Count } from './hud/CountUp';

const LAND_MS = 1050;
const GONE_MS = 5600;

/** What there was before the last reward, to show what came in. */
let had: Progress = useConductStore.getState().progress;
let has: Progress = had;
useConductStore.subscribe((s, was) => {
  if (s.won?.id !== was.won?.id) {
    had = was.progress;
    has = s.progress;
  }
});

/** Points and bombs fly from the middle of the picture into a small sign. */
export function WonSign({
  text,
  away,
  onOver,
}: {
  text: string;
  /** Something else has the screen: it goes on, unseen. */
  away: boolean;
  onOver: () => void;
}) {
  const over = useRef(onOver);
  over.current = onOver;
  const [gain] = useState(() => ({
    points: Math.max(0, has.points - had.points),
    bombs: Math.max(0, has.bombs - had.bombs),
    now: has,
    was: had,
  }));
  const [landed, setLanded] = useState(false);
  const flies = gain.points + gain.bombs > 0;
  useEffect(() => {
    const land = window.setTimeout(
      () => {
        setLanded(true);
        fxPlay('fx-ui-place', { vital: true });
      },
      flies ? LAND_MS : 200,
    );
    const end = window.setTimeout(() => over.current(), GONE_MS);
    return () => {
      window.clearTimeout(land);
      window.clearTimeout(end);
    };
  }, [flies]);
  const shown = landed ? gain.now : gain.was;
  if (away) return null;
  return (
    <>
      <div className="won" role="status" data-testid="won-sign">
        <p>{wonText(text, gain)}</p>
        <div className={landed && flies ? 'is-in' : undefined}>
          {(gain.bombs > 0 || shown.bombs > 0) && (
            <span>
              <Bomb />
              <Count value={shown.bombs} />/{BOMBS_NEEDED}
            </span>
          )}
          <span>
            <b className="point" aria-hidden />
            <Count value={shown.points} />
          </span>
        </div>
      </div>
      {flies && !landed && (
        <div className="won-fly" aria-hidden>
          {gain.bombs > 0 && <Bomb />}
          {gain.points > 0 && <strong>+{gain.points}</strong>}
        </div>
      )}
    </>
  );
}
