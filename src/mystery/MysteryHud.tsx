import { useEffect } from 'react';
import { useAppStore } from '../state/app-store';
import { useMiniGameStore } from '../state/minigame-store';
import { boxById, clueById, itemById, ITEMS } from './data';
import { HELP_COSTS, isTold, nextHelp } from './hunt';
import type { Progress } from './hunt';
import { usePageClass } from './page-class';
import { Pips } from './parts';
import { targetNow, useMysteryStore } from './store';
import type { Doing } from './store';
import '../ui/start-card.css';
import './mystery.css';

/** The one line at the top: what to do now. */
function huntGoal(
  hunt: Progress,
  doing: Doing,
  near: number,
  here: boolean,
): string | undefined {
  const target = targetNow(hunt);
  if (!target || doing === 'watch') return undefined;
  if (doing === 'hold') return 'E puts it into your pocket';
  if (doing === 'search') return 'Hold E: move it aside';
  if (here) return 'It is here. Press E and search';
  if (near > 0.55) return 'Very close. Look for the glow';
  if (near > 0) return 'Follow your heartbeat';
  if (isTold(hunt))
    return `Go to: ${(clueById.get(target.id) ?? boxById.get(target.id))!.area}`;
  return target.box
    ? 'Find the box: it is at the place on the photo'
    : 'Where is this? Walk to the place on the photo';
}

function thingsGoal(
  doing: Doing,
  count: number,
  thing: string | undefined,
): string | undefined {
  if (doing === 'watch') return undefined;
  if (doing === 'hold') return 'E puts it into your pocket';
  if (count === ITEMS.length) return 'You have them all. Shabash!';
  return thing
    ? 'It glitters in the circle on your map (M)'
    : `Find what glitters: ${count} of ${ITEMS.length}`;
}

/** Words under a scene; they are read, then they go. */
function CaptionLine() {
  const caption = useMysteryStore((s) => s.caption);
  const id = caption?.id;
  const long = 3.2 + (caption?.text?.length ?? 0) * 0.055;
  useEffect(() => {
    if (id === undefined) return;
    const timer = window.setTimeout(() => {
      const s = useMysteryStore.getState();
      if (s.caption?.id === id && s.doing !== 'hold') s.hush();
    }, long * 1000);
    return () => window.clearTimeout(timer);
  }, [id, long]);
  if (!caption) return null;
  return (
    <p
      key={caption.id}
      className={`mystery-caption${caption.top ? ' is-top' : ''}`}
      role="status"
      data-testid="mystery-caption"
    >
      <b>{caption.title}</b>
      {caption.text && <span>{caption.text}</span>}
    </p>
  );
}

const leave = () => useMysteryStore.getState().leave();

/** What one sees while a photo or the search for hidden things is on. */
export default function MysteryHud() {
  const hunt = useMysteryStore((s) => s.hunt);
  const seeking = useMysteryStore((s) => s.seeking);
  const thing = useMysteryStore((s) => s.thing);
  const count = useMysteryStore((s) => s.items.length);
  const doing = useMysteryStore((s) => s.doing);
  const near = useMysteryStore((s) => s.near);
  const here = useMysteryStore((s) => s.here);
  const share = useMysteryStore((s) => s.share);
  const up = useMysteryStore((s) => s.up);
  const hidden = useAppStore((s) => s.overlay !== null);
  const playing = useMiniGameStore((s) => Boolean(s.active));
  const on = !hidden && !playing;
  const hunting = Boolean(hunt) && on;
  useEffect(() => {
    if (!hunting) return;
    const key = (e: KeyboardEvent) => {
      const s = useMysteryStore.getState();
      if (e.repeat || s.doing !== 'walk') return;
      if (e.code === 'KeyH') s.help();
      if (e.code === 'KeyJ') s.lift();
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [hunting]);
  const target = targetNow(hunt);
  const goal = hunt
    ? huntGoal(hunt, doing, near, here)
    : seeking || doing === 'hold'
      ? thingsGoal(doing, count, thing)
      : undefined;
  // The name of the place makes room for the goal, and for the words over a box.
  usePageClass('has-goal', on && (Boolean(goal) || doing === 'watch'));
  if (!on) return null;
  const help = hunt && nextHelp(hunt);
  const wanted = !hunt && thing ? itemById.get(thing) : undefined;
  return (
    <>
      {goal && (
        <p
          key={goal}
          className="goal-line"
          role="status"
          data-testid="mystery-goal"
        >
          {goal}
        </p>
      )}
      {doing === 'search' && (
        <i className="mystery-share" aria-hidden>
          <i style={{ transform: `scaleX(${share})` }} />
        </i>
      )}
      <CaptionLine />
      {(hunt || seeking) && (
        <aside className="mystery-hud" data-testid="mystery-hud">
          {hunt && target ? (
            <Pips
              digits={target.hunt.steps.map((s) => s.digit)}
              step={hunt.step}
            />
          ) : (
            <strong>
              {count} of {ITEMS.length}
            </strong>
          )}
          {wanted && <p className="mystery-hud__whisper">{wanted.whisper}</p>}
          {hunt && doing === 'walk' && (
            <p>
              <kbd>J</kbd> {up ? 'photo down' : 'photo up'}
            </p>
          )}
          {doing === 'walk' && help && (
            <p>
              <kbd>H</kbd>{' '}
              {help === 'clear' ? 'clear picture' : 'tell me the place'}{' '}
              <small>−{HELP_COSTS}</small>
            </p>
          )}
          {doing === 'walk' && (!hunt || isTold(hunt)) && (
            <p>
              <kbd>M</kbd> circle on the map
            </p>
          )}
          <button className="leave" onClick={leave} data-testid="mystery-leave">
            Leave <kbd>Esc</kbd>
          </button>
        </aside>
      )}
    </>
  );
}
