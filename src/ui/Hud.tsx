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
import { useTutorialStore } from '../tutorials/store';
import { Feed } from './hud/NewsFeed';
import { KeyRing } from './hud/KeyRing';
import { Meters } from './hud/Meters';
import { Notices } from './hud/Notices';
import { AFTER_KEY_MS, FIRST_LOOK_MS } from './hud/presence';
import { recallKey, showAllFor } from './hud/store';
import { useAway } from './hud/use-away';
import { useHere } from './hud/use-here';
import './hud/hud.css';

// The HUD of the walk over the campus. Walking about, only the small map is there
// (MiniMap.tsx). Everything else has one corner, comes when it changes or matters,
// stays about 3.5 s and goes: the three bars top left with the task under them, the
// DC notices top right with the news under them, place and clock over the map, and
// what E does at the lower middle right, never over the player. Holding Tab calls
// all of it back.

const DAY_TYPE = {
  weekday: 'Class day',
  saturday: 'Light day',
  sunday: 'Quiet campus',
} as const;
const COMPASS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'] as const;
/** The key that is held to see everything. In the controls list: input-map.ts. */
export const RECALL_KEY = { code: 'Tab', label: 'Tab' } as const;

/** Compass bearing (degrees) the camera faces, from its yaw. */
const bearingOf = (yaw: number) =>
  ((((-yaw * 180) / Math.PI) % 360) + 360) % 360;

/** Holding the key shows everything; a field one writes in keeps its Tab. */
function useRecallKey(on: boolean) {
  useEffect(() => {
    if (!on) {
      recallKey(false, 0);
      return;
    }
    const writes = (e: KeyboardEvent) =>
      e.target instanceof HTMLElement &&
      (e.target.isContentEditable ||
        /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName));
    const down = (e: KeyboardEvent) => {
      if (e.code !== RECALL_KEY.code || writes(e)) return;
      // Otherwise the browser walks through its own buttons.
      e.preventDefault();
      if (!e.repeat) recallKey(true, AFTER_KEY_MS);
    };
    const up = (e: KeyboardEvent) => {
      if (e.code === RECALL_KEY.code) recallKey(false, AFTER_KEY_MS);
    };
    const away = () => recallKey(false, 0);
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', away);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', away);
      recallKey(false, 0);
    };
  }, [on]);
}

/** What E does, beside the middle of the picture: "E  Sit  Cafe table". */
function Prompt() {
  const focus = useTaskStore((s) => s.focus);
  const seated = useTaskStore((s) => s.seated);
  const overlay = useAppStore((s) => s.overlay);
  // The start card has an E of its own, and so has a game without walking.
  const game = useMiniGameStore((m) =>
    Boolean(m.card || (m.active && !m.active.freeMovement)),
  );
  if (overlay || game) return null;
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
      <KeyRing label="E" />
      <span className="gone"> · </span>
      <strong>{verb}</strong>
      <span className="gone"> — </span>
      <span>{plainNames(label ?? '')}</span>
    </p>
  );
}

/** One thing at a time: first look and walk, then use things, then the phone. */
const STEPS = [
  [
    ['', 'Click to look around'],
    ['W A S D', 'or arrows to walk'],
    ['Shift', 'run'],
  ],
  [
    ['E', 'use what is in front of you'],
    ['V', 'see yourself'],
  ],
  [
    ['P', 'your phone: tasks, games, map'],
    [RECALL_KEY.label, 'hold: see everything'],
    ['Esc', 'menu'],
  ],
] as const;
/** So long a step stays at least, and after it was done (ms). */
const STEP_MS = 7000,
  DONE_MS = 1600;
/** So far one has walked when one knows how (m). */
const WALKED = 5;

/** The controls, shown for the first seconds only; Esc lists them again. */
function ControlsHint({ ready }: { ready: boolean }) {
  const mode = usePlayerStore((s) => s.mode);
  const playing = useMiniGameStore((s) => Boolean(s.active));
  const driving = useDriveStore((s) => s.on);
  const [step, setStep] = useState(0);
  const last = step >= STEPS.length;
  useEffect(() => {
    if (!ready || last) return;
    const next = () => setStep((n) => n + 1);
    const timers = [setTimeout(next, step ? STEP_MS : 2 * STEP_MS)];
    // Whoever does it already need not read it to the end.
    const [x, , z] = usePlayerStore.getState().position;
    const stop =
      step === 0
        ? usePlayerStore.subscribe(({ position: p }) => {
            if (timers.length > 1 || Math.hypot(p[0] - x, p[2] - z) < WALKED)
              return;
            timers.push(setTimeout(next, DONE_MS));
          })
        : undefined;
    return () => {
      stop?.();
      timers.forEach(clearTimeout);
    };
  }, [ready, last, step]);
  // A game tells its own keys, and so does a vehicle.
  if (last || !ready || playing || driving) return null;
  return (
    <p className="controls-hint" data-testid="controls-hint" key={step}>
      {mode === 'free'
        ? 'Drag to orbit · scroll to zoom · right-drag to pan'
        : STEPS[step]!.map(([keys, does]) => (
            <span
              key={does}
              className={keys ? undefined : 'controls-hint__look'}
            >
              {keys && keys.split(' ').map((k) => <kbd key={k}>{k}</kbd>)}{' '}
              {does}
            </span>
          ))}
    </p>
  );
}

/** Where the camera looks, in words: the N of the small map shows it without them. */
function Compass({ here }: { here: boolean }) {
  const bearing = usePlayerStore((s) => Math.round(bearingOf(s.yaw)));
  return (
    <div className={`hud-heading comes${here ? ' is-here' : ''}`}>
      <span data-testid="hud-compass" className="hud-compass">
        {COMPASS[Math.round(bearing / 45) % 8]} {bearing % 360}°
      </span>
    </div>
  );
}

/** The place you are in. It comes when you walk into another one. */
function PlaceSign() {
  const location = useWorldStore((s) => s.location);
  // The selector returns text, so this redraws only when the place changes.
  const outdoors = usePlayerStore((s) =>
    placeName(s.position[0], s.position[2]),
  );
  const name = location.buildingId ? locationLabel(location) : outdoors;
  // "Block C · CS Dept · Ground floor · …": the block is the headline.
  const [place, ...rest] = name.split(' · ');
  const here = useHere(name);
  return (
    <span
      data-testid="hud-location"
      className={`hud-location comes${here ? ' is-here' : ''}`}
      aria-hidden={!here}
    >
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

/** The task that runs, or free time; it comes when it changes. */
function Objective() {
  useTaskStore((s) => s.rev);
  const engine = useTaskStore((s) => s.engine);
  const player = useAppStore(
    (s) => s.profile?.displayName ?? s.profile?.rollNumber,
  );
  const hint = engine.hint();
  const active = engine.active && hint ? engine.active.task.title : undefined;
  const here = useHere(`${active}|${hint?.text}`, { stay: 6500 });
  return (
    <p
      className={`hud-task comes${here ? ' is-here' : ''}${active ? '' : ' is-free'}`}
      data-testid="task-line"
      aria-hidden={!here}
    >
      {active && hint ? (
        <>
          <b>{active}</b>
          <span className="gone">: </span>
          <span>{hint.text}</span>
        </>
      ) : (
        <>
          <b>Free time{player ? `, ${player}` : ''}</b>
          <span className="gone">. </span>
          <span>
            Your phone has tasks: <kbd>P</kbd>
          </span>
        </>
      )}
    </p>
  );
}

/** Day and time with the sky of the hour: called with the key. */
function Clock() {
  const { label, speed, paused, dayType, live } = useClockStore();
  const [day, time] = label.split(' ');
  const shown = useHere(`${paused} ${speed}`);
  // A stopped clock stays in view, so that nobody wonders why the sun stands still.
  const here = shown || paused;
  return (
    <>
      <div
        className={`hud-time comes${here ? ' is-here' : ''}`}
        aria-label="Game time"
        aria-hidden={!here}
      >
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
      <Compass here={here} />
    </>
  );
}

/** HUD (GAMEPLAY_SPEC §5): bars, notices, news, task, place, clock, prompts. */
export function Hud() {
  const away = useAway();
  // Like the loading screen: on a slow line the first look would pass behind it.
  const standing = usePlayerStore((s) => s.ready);
  const world = useSceneStore((s) => s.worldReady);
  const people = useNpcStore((s) => s.status !== 'loading');
  const ready = standing && world && people;
  // A game at a table and a film have keys of their own, Tab among them.
  const sits = useMiniGameStore((m) =>
    Boolean(m.active && !m.active.freeMovement),
  );
  const film = useTutorialStore((s) => s.open !== undefined);
  useRecallKey(standing && !away && !sits && !film);
  // The size of the words, from the settings.
  const scale = useAppStore((s) => s.settings.hudScale ?? 1);
  useEffect(() => {
    document.documentElement.style.setProperty('--hud-scale', String(scale));
    return () => {
      document.documentElement.style.removeProperty('--hud-scale');
    };
  }, [scale]);
  // Once, when the campus stands: this is where everything is.
  const looked = useRef(false);
  useEffect(() => {
    if (!ready || looked.current) return;
    looked.current = true;
    showAllFor(FIRST_LOOK_MS);
  }, [ready]);
  return (
    <>
      <div className={`hud-clock${away ? ' hud-clock--back' : ''}`}>
        <Meters />
        <Objective />
        <Notices />
        <Clock />
        <PlaceSign />
      </div>
      <ControlsHint ready={ready} />
      <Prompt />
      <Feed />
    </>
  );
}
