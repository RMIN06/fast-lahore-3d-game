import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, PointerEvent } from 'react';
import { useAppStore } from '../../state/app-store';
import { useClockStore } from '../../state/clock-store';
import { useExtrasStore } from '../../state/extras-store';
import { useGuideStore } from '../../state/guide-store';
import { usePlayerStore } from '../../state/player-store';
import { useTaskStore } from '../../state/task-store';
import { pointInPolygon } from '../../systems/campus-geometry';
import { metresText } from '../../systems/guide';
import type { Vec2 } from '../../types/campus';
import { loadedCampus } from '../../world/campus';
import { signLetter } from '../../world/signs';
import { CampusMap } from '../CampusMap';
import { mapGoals } from '../map-model';
import { plainNames } from '../plain-names';
import { useSide } from '../side';
import { mapFriends } from './map-friends';
import { mapPlan } from './map-plan';
import {
  keptView,
  KINDS,
  mapPlaces,
  nearestFirst,
  placeAt,
  ZOOM,
} from './places';
import type { Place, View } from './places';
import { cameFrom, goBack, useMenuStore } from './store';
import { useBack } from './use-back';
import { lengthOf, setWaypoint, useWaysKnown, wayTo } from './way-to';
import type { WayTo } from './way-to';
import { whereNow } from './where';
import './menus.css';
import './map.css';

// The large map: choose a kind and it goes to the nearest one, Left and Right to the
// next, Enter sets the waypoint. The way is the one the guide and the small map show.

const WALK = 1.45; // metres a second, as one walks here
const minutesText = (metres: number) => {
  const s = metres / WALK;
  return s < 55
    ? `${Math.max(5, Math.round(s / 5) * 5)} s on foot`
    : `${Math.round(s / 60)} min on foot`;
};
const points = (way: WayTo['way']) =>
  way.map((p) => `${p[0]},${p[2]}`).join(' ');
/** How close the map comes when it goes to a place. */
const CLOSE = 2.1;
/** Where one clicks for a spot of one's own (m). */
const REACH = 11;

function useAllPlaces(): Place[] {
  useTaskStore((s) => s.rev);
  const hint = useTaskStore((s) => s.engine).hint();
  const goals = hint?.places.join();
  return useMemo(() => {
    const { campus } = loadedCampus;
    const fixed = mapPlaces(campus, plainNames);
    const task = mapGoals(campus, goals?.split(',') ?? []).map(
      (at, i): Place => {
        const same = fixed.find((p) => p.at[0] === at[0] && p.at[1] === at[1]);
        return {
          id: `task:${i}`,
          kind: 'task',
          name: same?.name ?? 'Your task',
          at,
          doors: same?.doors ?? [at],
        };
      },
    );
    const friends = (mapFriends.read?.() ?? []).map((f): Place => ({
      id: `friend:${f.id}`,
      kind: 'friend',
      name: f.name,
      at: [f.at[0], f.at[1]],
      doors: [[f.at[0], f.at[1]]],
    }));
    return [...task, ...friends, ...fixed];
  }, [goals]);
}

export function MapPage() {
  const page = useSide<HTMLElement>('fade', 140);
  const stage = useRef<HTMLDivElement>(null);
  const places = useAllPlaces();
  const time = useClockStore((s) => s.label);
  const goal = useGuideStore((s) => s.goal);
  const looking = useExtrasStore((s) => s.circles.length > 0);
  const [where] = useState(whereNow);
  const [here] = useState<Vec2>(() => {
    const [x, , z] = usePlayerStore.getState().position;
    return [x, z];
  });
  const kinds = useMemo(
    () =>
      KINDS.map((k) => ({
        ...k,
        all: nearestFirst(places, k.id, here),
      })).filter((k) => k.all.length),
    [places, here],
  );
  const [begin] = useState(() => {
    const { kind } = useMenuStore.getState();
    return kinds.some((k) => k.id === kind) ? kind : kinds[0]?.id;
  });
  const [chosen, setChosen] = useState<Place>();
  const [message, setMessage] = useState<string>();
  /** The kind that was clicked last. */
  const pressed = useRef<string>();

  // What the drawing measures on the screen at its smallest.
  const [left, top, width, height] = useMemo(mapPlan, []);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const fit = Math.min(size.w / width, size.h / height) || 1;
  const [view, setView] = useState<View>({
    x: left + width / 2,
    z: top + height / 2,
    scale: 1,
  });
  const keep = (next: View) =>
    setView(
      keptView(next, [left, top, width, height], [size.w / fit, size.h / fit]),
    );
  useLayoutEffect(() => {
    const el = stage.current;
    if (!el) return;
    const look = () => setSize({ w: el.clientWidth, h: el.clientHeight });
    look();
    const watch = new ResizeObserver(look);
    watch.observe(el);
    return () => watch.disconnect();
  }, []);

  const known = useWaysKnown();
  const found = useMemo(
    () => (chosen && known ? wayTo(chosen) : undefined),
    [chosen, known],
  );
  const led = useMemo(
    () =>
      goal && known
        ? wayTo({
            id: 'goal',
            kind: 'task',
            name: goal.title,
            at: [goal.position[0], goal.position[2]],
            doors: [[goal.position[0], goal.position[2]]],
          })
        : undefined,
    [goal, known],
  );
  const isGoal = Boolean(chosen && goal && goal.title === chosen.name);

  const choose = (place: Place | undefined, go = true) => {
    setMessage(undefined);
    setChosen(place);
    if (place && go)
      keep({
        x: place.at[0],
        z: place.at[1],
        scale: Math.max(CLOSE, view.scale),
      });
  };
  const chooseKind = (id: string) => {
    useMenuStore.setState({ kind: id });
    const first = kinds.find((k) => k.id === id)?.all[0];
    if (first && chosen?.kind !== id) {
      pressed.current = undefined;
      choose(first);
    }
  };
  const step = (by: number) => {
    const all = kinds.find((k) => k.id === chosen?.kind)?.all;
    if (!all || !chosen) return;
    const at = all.findIndex((p) => p.id === chosen.id);
    choose(all[(at + by + all.length) % all.length]);
  };
  const mark = (place = chosen) => {
    if (!place) return;
    if (goal && goal.title === place.name) {
      useGuideStore.getState().stop();
      setMessage('Waypoint gone.');
    } else if (!known) setMessage('One moment, the ways are still loading.');
    else if (setWaypoint(place))
      setMessage('Waypoint set. The rose line leads you.');
    else setMessage('There is no way to it from here.');
  };

  const from = cameFrom();
  useBack(goBack, from !== null);
  const act = useRef({ step, mark });
  act.current = { step, mark };
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.altKey || e.metaKey) return;
      const by = { ArrowLeft: -1, ArrowRight: 1, KeyA: -1, KeyD: 1 }[e.code];
      if (by) act.current.step(by);
      else if (e.code === 'KeyX') useGuideStore.getState().stop();
      else return;
      e.preventDefault();
      e.stopImmediatePropagation();
    };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, []);

  /** The spot of the campus under the mouse. */
  const spotAt = (e: { clientX: number; clientY: number }): Vec2 => {
    const box = stage.current!.getBoundingClientRect(),
      ui = box.width / size.w || 1;
    return [
      view.x + ((e.clientX - box.left) / ui - size.w / 2) / (fit * view.scale),
      view.z + ((e.clientY - box.top) / ui - size.h / 2) / (fit * view.scale),
    ];
  };
  const drag = useRef<{ at: Vec2; view: View; far: boolean }>();
  const [held, setHeld] = useState(false);
  const press = (e: PointerEvent) => {
    if (e.button !== 0) return;
    e.preventDefault();
    drag.current = { at: [e.clientX, e.clientY], view, far: false };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const move = (e: PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const ui =
      (stage.current?.getBoundingClientRect().width ?? 0) / size.w || 1;
    const dx = (e.clientX - d.at[0]) / ui,
      dz = (e.clientY - d.at[1]) / ui;
    if (Math.hypot(dx, dz) > 4 && !d.far) {
      d.far = true;
      setHeld(true);
    }
    if (d.far)
      keep({
        ...d.view,
        x: d.view.x - dx / (fit * d.view.scale),
        z: d.view.z - dz / (fit * d.view.scale),
      });
  };
  const release = (e: PointerEvent) => {
    const d = drag.current;
    drag.current = undefined;
    setHeld(false);
    if (!d || d.far) return;
    const at = spotAt(e);
    const place = placeAt(places, at, REACH);
    if (place) {
      choose(place, false);
      // Pointed at twice: that is where one wants to go.
      if (place.id === chosen?.id) mark(place);
      return;
    }
    const { polygon } = loadedCampus.campus.boundary;
    if (polygon && !pointInPolygon(at, polygon)) return choose(undefined);
    const own: Place = {
      id: 'own',
      kind: 'task',
      name: 'Your mark',
      at,
      doors: [at],
    };
    choose(own, false);
    if (!known) setMessage('One moment, the ways are still loading.');
    else if (!setWaypoint(own)) setMessage('There is no way to it from here.');
    else setMessage('Waypoint set. The rose line leads you.');
  };

  const scale = fit * view.scale;
  const drawn: CSSProperties = {
    width: width * fit,
    height: height * fit,
    transform: `translate(${size.w / 2 - (view.x - left) * scale}px, ${size.h / 2 - (view.z - top) * scale}px) scale(${view.scale})`,
    ['--shrink' as string]: String(Math.min(1, 1.45 / Math.sqrt(view.scale))),
  };
  return (
    <section
      ref={page}
      className="page map-overlay"
      role="dialog"
      aria-label="Campus map overlay"
    >
      <div
        ref={stage}
        className={`map-stage${held ? ' is-held' : ''}`}
        onPointerDown={press}
        onPointerMove={move}
        onPointerUp={release}
        onPointerCancel={() => {
          drag.current = undefined;
          setHeld(false);
        }}
        onWheel={(e) => {
          const at = spotAt(e),
            next = Math.min(
              ZOOM.most,
              Math.max(ZOOM.least, view.scale * Math.exp(-e.deltaY * 0.0014)),
            );
          // The spot under the mouse stays there.
          const k = view.scale / next;
          keep({
            x: at[0] + (view.x - at[0]) * k,
            z: at[1] + (view.z - at[1]) * k,
            scale: next,
          });
        }}
      >
        <CampusMap
          large
          style={drawn}
          ways={
            <>
              {led && <polyline className="map-way" points={points(led.way)} />}
              {found && !isGoal && (
                <polyline
                  className="map-way map-way--maybe"
                  points={points(found.way)}
                />
              )}
            </>
          }
        >
          {places
            .filter((p) => p.kind === 'friend')
            .map((p) => (
              <circle
                key={p.id}
                className="map-friend"
                cx={p.at[0]}
                cy={p.at[1]}
                r={3.4}
              />
            ))}
          {chosen && (
            <g
              className="map-chosen"
              transform={`translate(${chosen.at[0]} ${chosen.at[1]})`}
            >
              <circle r={9} />
            </g>
          )}
        </CampusMap>
      </div>
      <header className="map-bar">
        <h2>Campus map</h2>
        <p>
          <b>{where}</b> <span>{time}</span>
        </p>
      </header>
      <div className="map-legend glass">
        {kinds.map((k) => (
          <button
            key={k.id}
            aria-current={chosen?.kind === k.id}
            data-arrows={k.id === begin ? 'start' : undefined}
            data-testid={`kind-${k.id}`}
            onFocus={() => chooseKind(k.id)}
            onClick={(e) => {
              // The keyboard: Enter on what is chosen. The mouse: again is the next one.
              if (e.detail === 0) mark();
              else if (pressed.current === k.id) step(1);
              pressed.current = k.id;
            }}
          >
            <svg viewBox="0 0 24 24" aria-hidden>
              <path d={k.icon} />
            </svg>
            <span>{k.title}</span>
            <b>{k.all.length}</b>
          </button>
        ))}
        {looking && <p>In the yellow ring: look around there.</p>}
      </div>
      <div
        className="map-place glass"
        aria-live="polite"
        data-testid="map-place"
      >
        {chosen ? (
          <>
            <small>
              {KINDS.find((k) => k.id === chosen.kind && chosen.id !== 'own')
                ?.title ?? 'A spot of your own'}
            </small>
            <h3>
              {chosen.kind === 'block' && (
                <b>{signLetter(chosen.id.replace('building:', ''))}</b>
              )}
              {chosen.name}
            </h3>
            <p>
              {found
                ? `${metresText(lengthOf(found.way))}, ${minutesText(lengthOf(found.way))}`
                : known
                  ? 'No way on foot from here'
                  : 'Looking for the way …'}
            </p>
            <button
              className={isGoal ? '' : 'primary'}
              disabled={!found && !isGoal}
              data-testid="map-waypoint"
              onClick={() => mark()}
            >
              {isGoal ? 'Remove waypoint' : 'Set waypoint'}{' '}
              <kbd aria-hidden>Enter</kbd>
            </button>
          </>
        ) : (
          <p>Click a place, or anywhere on the campus.</p>
        )}
        {message && <p role="status">{message}</p>}
      </div>
      <footer className="map-bar map-bar--keys">
        <span>
          <kbd>↑</kbd>
          <kbd>↓</kbd> kind
        </span>
        <span>
          <kbd>←</kbd>
          <kbd>→</kbd> next one
        </span>
        <span>
          <kbd>Enter</kbd> waypoint
        </span>
        {goal && (
          <span>
            <kbd>X</kbd> remove it
          </span>
        )}
        <span>Wheel: closer. Drag: move.</span>
        <button
          aria-label={from ? 'Back' : 'Close the map'}
          data-sound="back"
          onClick={() =>
            from ? goBack() : useAppStore.getState().setOverlay(null)
          }
        >
          {from ? 'Back' : 'Close'} <kbd aria-hidden>{from ? 'Esc' : 'M'}</kbd>
        </button>
      </footer>
    </section>
  );
}
