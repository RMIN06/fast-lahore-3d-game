import { useEffect, useRef, useState } from 'react';
import { gameClock, useClockStore } from '../state/clock-store';
import { usePlayerStore } from '../state/player-store';
import { useAppStore } from '../state/app-store';
import { useMiniGameStore } from '../state/minigame-store';
import { useNpcStore } from '../state/npc-store';
import { useSceneStore } from '../state/scene-store';
import { useTaskStore } from '../state/task-store';
import { locationLabel, useWorldStore } from '../state/world-store';
import { placeName } from '../world/places';
import { plainNames } from './plain-names';
import { SkyWindow } from './SkyWindow';
import { useDriveStore } from '../driving/store';
import { useFirstStepsStore } from '../state/first-steps-store';

const DAY_TYPE = {
  weekday: 'Class day',
  saturday: 'Light day',
  sunday: 'Quiet campus',
} as const;
const COMPASS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'] as const;
/** Marks round the compass drum, one every 15 degrees. */
const MARKS = Array.from({ length: 24 }, (_, i) => i * 15);
const NOTICE_MS = 4500;
const HINT_MS = 14_000;

/** Compass bearing (degrees) the camera faces, from its yaw. */
const bearingOf = (yaw: number) =>
  ((((-yaw * 180) / Math.PI) % 360) + 360) % 360;

/** Interaction prompt under the crosshair, read as "E · Sit — Cafe table". */
function Prompt() {
  const focus = useTaskStore((s) => s.focus);
  const seated = useTaskStore((s) => s.seated);
  const overlay = useAppStore((s) => s.overlay);
  // The start card has an E of its own, and so has a game without walking.
  const game = useMiniGameStore((m) =>
    Boolean(m.card || (m.active && !m.active.freeMovement)),
  );
  // E says salam to the student who waits for a new player.
  const guide = useFirstStepsStore((s) => s.near);
  if (overlay || game || guide) return null;
  const [verb, label] = seated
    ? ['Stand up', seated.label]
    : focus
      ? [focus.verb, focus.label]
      : [];
  if (!verb) return null;
  return (
    <p
      className="interact-prompt"
      data-testid="interact-prompt"
      data-focus={focus?.id ?? ''}
      key={`${verb}${label}`}
    >
      <kbd>E</kbd>
      <span className="gone"> · </span>
      <strong>{verb}</strong>
      <span className="gone"> — </span>
      <span>{plainNames(label ?? '')}</span>
    </p>
  );
}

/** Short-lived message (task complete, quiet zone, a shelf's label…). */
function Notice() {
  const notice = useTaskStore((s) => s.notice);
  const [shown, setShown] = useState<number>();
  useEffect(() => {
    if (!notice) return;
    setShown(notice.id);
    const timer = setTimeout(() => setShown(undefined), NOTICE_MS);
    return () => clearTimeout(timer);
  }, [notice]);
  if (!notice || shown !== notice.id) return null;
  return (
    <p
      className="task-notice"
      role="status"
      data-testid="task-notice"
      key={notice.id}
    >
      {plainNames(notice.text)}
    </p>
  );
}

const KEYS = [
  ['W A S D', 'or arrows to walk'],
  ['Shift', 'run'],
  ['E', 'use'],
  ['P', 'phone'],
  ['M', 'map'],
  ['Esc', 'menu'],
] as const;

/**
 * The controls, shown for the first seconds only; Esc lists them again. A new
 * student learns them one by one instead (src/ui/FirstSteps.tsx).
 */
function ControlsHint() {
  const mode = usePlayerStore((s) => s.mode);
  // Like the loading screen: on a slow line the hint would pass behind it.
  const standing = usePlayerStore((s) => s.ready);
  const world = useSceneStore((s) => s.worldReady);
  const people = useNpcStore((s) => s.status !== 'loading');
  const ready = standing && world && people;
  const playing = useMiniGameStore((s) => Boolean(s.active));
  const driving = useDriveStore((s) => s.on);
  const learnt = useFirstStepsStore((s) => s.ran);
  const [shown, setShown] = useState(true);
  useEffect(() => {
    if (!ready) return;
    const timer = setTimeout(() => setShown(false), HINT_MS);
    return () => clearTimeout(timer);
  }, [ready]);
  // A game tells its own keys, and so does a vehicle.
  if (!shown || !ready || playing || driving || learnt) return null;
  return (
    <p className="controls-hint" data-testid="controls-hint">
      {mode === 'free' ? (
        'Drag to orbit · scroll to zoom · right-drag to pan'
      ) : (
        <>
          <span className="controls-hint__look">Click to look around</span>
          {KEYS.map(([keys, does]) => (
            <span key={keys}>
              {keys.split(' ').map((k) => (
                <kbd key={k}>{k}</kbd>
              ))}{' '}
              {does}
            </span>
          ))}
        </>
      )}
    </p>
  );
}

/** A turning drum with the eight directions, seen from the front. */
function Compass() {
  const bearing = usePlayerStore((s) => Math.round(bearingOf(s.yaw) * 2) / 2);
  // Keep turning the short way round instead of spinning back at north.
  const turned = useRef(bearing);
  turned.current += ((bearing - turned.current + 540) % 360) - 180;
  return (
    <div className="hud-heading">
      <div className="compass" aria-hidden>
        <div
          className="compass__drum"
          style={{
            transform: `translateZ(-150px) rotateY(${-turned.current}deg)`,
          }}
        >
          {MARKS.map((at) => (
            <i
              key={at}
              className={
                at % 90 === 0 ? 'main' : at % 45 === 0 ? 'half' : undefined
              }
              style={{ transform: `rotateY(${at}deg) translateZ(150px)` }}
            >
              {at % 45 === 0 ? COMPASS[at / 45] : ''}
            </i>
          ))}
        </div>
      </div>
      <span data-testid="hud-compass" className="hud-compass">
        {COMPASS[Math.round(bearing / 45) % 8]} {Math.round(bearing)}°
      </span>
    </div>
  );
}

/** The blue enamel sign of the place you are in. It swings when you walk on. */
function PlaceSign() {
  const location = useWorldStore((s) => s.location);
  // The selector returns text, so this redraws only when the place changes.
  const outdoors = usePlayerStore((s) =>
    placeName(s.position[0], s.position[2]),
  );
  const name = location.buildingId ? locationLabel(location) : outdoors;
  // "Block C · CS Dept · Ground floor · …": the block is the headline.
  const [place, ...rest] = name.split(' · ');
  return (
    <span data-testid="hud-location" className="hud-location">
      <span key={place} className="place-sign">
        <b>{place}</b>
        {rest.length > 0 && (
          <>
            <span className="gone"> · </span>
            <small>{rest.join(' · ')}</small>
          </>
        )}
      </span>
    </span>
  );
}

/** HUD (GAMEPLAY_SPEC §5): time and weekday, compass, active task line. */
export function Hud() {
  const { label, speed, paused, dayType, live } = useClockStore();
  useTaskStore((s) => s.rev);
  const overlay = useAppStore((s) => s.overlay);
  const player = useAppStore(
    (s) => s.profile?.displayName ?? s.profile?.rollNumber,
  );
  const engine = useTaskStore((s) => s.engine);
  const learning = useFirstStepsStore(
    (s) => s.step !== 'done' && s.step !== 'phone',
  );
  const hint = engine.hint();
  const [day, time] = label.split(' ');
  return (
    <>
      <div
        className={`hud-clock${overlay && overlay !== 'time' ? ' hud-clock--back' : ''}`}
        aria-label="Game time"
      >
        <div className="hud-time">
          <SkyWindow minutes={gameClock.minutes} />
          <div>
            <strong data-testid="hud-clock">
              <span>{day}</span> {time}
            </strong>
            <span className="hud-day">
              {paused ? 'Clock paused' : DAY_TYPE[dayType]}
              {!paused && live && ' · Lahore time'}
              {!paused && speed !== 1 && ` · time ×${speed}`}
            </span>
          </div>
        </div>
        <Compass />
        <PlaceSign />
        <p className="hud-task" data-testid="task-line">
          {engine.active && hint ? (
            <>
              <b>{engine.active.task.title}</b>
              <span className="gone">: </span>
              <span>{hint.text}</span>
            </>
          ) : (
            <span>
              {learning ? 'Welcome' : 'Free time'}
              {player ? `, ${player}` : ''}.
              {!learning && ' Open your phone (P) for tasks.'}
            </span>
          )}
        </p>
      </div>
      <ControlsHint />
      <Prompt />
      <Notice />
    </>
  );
}
