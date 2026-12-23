import { useEffect } from 'react';
import { useAppStore } from '../state/app-store';
import { useMiniGameStore } from '../state/minigame-store';
import { useTaskStore } from '../state/task-store';
import { clueById } from './data';
import { HINT_AFTER, HINT_NAMES, hintsReady, WARMTH_WORDS } from './hunt';
import type { Progress } from './hunt';
import { hintPicture } from './hint-pictures';
import { Pips } from './parts';
import { targetNow, useMysteryStore } from './store';
import { minutes, titleOf } from './words';
import type { Deed } from './schema';
import './mystery.css';

/** What to do at a place where no key helps. */
const HOW: Partial<Record<Deed, string>> = {
  look: 'Stand on the mark and look straight up.',
  still: 'Stand on the mark and do not move.',
  circle: 'Walk around it once, all the way.',
};

/** Asks for the next hint, or says when there will be one. */
function askHint() {
  const { hunt, hint } = useMysteryStore.getState();
  if (!hunt) return;
  if (hunt.hints >= 3)
    useTaskStore.getState().notify('You have all three hints for this one.');
  else if (hunt.hints < hintsReady(hunt.seconds)) hint();
  else
    useTaskStore
      .getState()
      .notify(
        `Look a little longer. The next hint comes in ${minutes(HINT_AFTER[hunt.hints]! - hunt.seconds)}.`,
      );
}

function HintLine({ hunt }: { hunt: Progress }) {
  if (hunt.hints >= 3) return <>All hints used</>;
  const ready = hunt.hints < hintsReady(hunt.seconds);
  return (
    <span data-ready={ready}>
      <kbd>H</kbd>{' '}
      {ready
        ? HINT_NAMES[hunt.hints]
        : `hint in ${minutes(HINT_AFTER[hunt.hints]! - hunt.seconds)}`}
    </span>
  );
}

/** The riddle in the corner while a hunt is on, with the phone that gets warm. */
export default function MysteryHud() {
  const hunt = useMysteryStore((s) => s.hunt);
  const folded = useMysteryStore((s) => s.folded);
  const warm = useMysteryStore((s) => s.warm);
  const share = useMysteryStore((s) => s.share);
  const buzzes = useMysteryStore((s) => s.buzzes);
  const hidden = useAppStore((s) => s.overlay !== null);
  const playing = useMiniGameStore((s) => Boolean(s.active));
  const on = Boolean(hunt) && !hidden && !playing;
  useEffect(() => {
    if (!on) return;
    const key = (e: KeyboardEvent) => {
      if (e.repeat) return;
      if (e.code === 'KeyH') askHint();
      if (e.code === 'KeyJ') useMysteryStore.getState().fold();
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [on]);
  const target = targetNow(hunt);
  if (!on || !hunt || !target) return null;
  const clue = target.box ? undefined : clueById.get(target.id);
  const riddle = target.box
    ? target.hunt.boxRiddle
    : target.hunt.steps[hunt.step]!.riddle;
  const how = clue && HOW[clue.do];
  return (
    <aside className="mystery-hud" data-testid="mystery-hud" data-warm={warm}>
      <header>
        <strong>{titleOf(hunt.id)}</strong>
        <Pips digits={target.hunt.steps.map((s) => s.digit)} step={hunt.step} />
      </header>
      {!folded && (
        <>
          <p className="mystery-hud__riddle" data-testid="mystery-riddle">
            {riddle}
          </p>
          {hunt.hints >= 1 && clue && (
            <p className="mystery-hud__easy">{clue.easy}</p>
          )}
          {hunt.hints >= 2 && (
            <img
              className="mystery-hud__picture"
              src={hintPicture(target.id)}
              alt="A blurred picture of the place"
            />
          )}
          {(hunt.hints >= 3 || target.box) && (
            <p className="mystery-hud__easy">
              There is a circle on your map <kbd>M</kbd>
            </p>
          )}
        </>
      )}
      {how && warm === 5 && (
        <p className="mystery-hud__how">
          {how}
          <i style={{ transform: `scaleX(${share})` }} />
        </p>
      )}
      <footer>
        <span
          className="mystery-hud__warm"
          key={warm > 0 ? buzzes : 'cold'}
          data-testid="mystery-warm"
        >
          {[1, 2, 3, 4, 5].map((n) => (
            <i key={n} data-on={n <= warm} />
          ))}
          <b>{WARMTH_WORDS[warm]}</b>
        </span>
        <HintLine hunt={hunt} />
        <span>
          <kbd>J</kbd> {folded ? 'show' : 'hide'}
        </span>
      </footer>
    </aside>
  );
}
