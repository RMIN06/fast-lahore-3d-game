import { useEffect, useMemo, useRef, useState } from 'react';
import { MINIGAMES } from '../../minigames/registry';
import { useAppStore } from '../../state/app-store';
import { gameClock, useClockStore } from '../../state/clock-store';
import { useConductStore } from '../../state/conduct-store';
import { useGuideStore } from '../../state/guide-store';
import { usePhoneStore } from '../../state/phone-store';
import { pointsFor } from '../../state/task-reward';
import { useTaskStore } from '../../state/task-store';
import { daily } from '../../systems/daily';
import { clock } from '../../systems/timetable';
import { DAYS } from '../../systems/time';
import { loadedCampus } from '../../world/campus';
import { CampusMap } from '../CampusMap';
import { mapGoals } from '../map-model';
import { mapPlan } from './map-plan';
import { MenuPage } from './MenuPage';
import { useMenuStore } from './store';
import { dayCount, inOrder, taskRows } from './task-rows';
import type { TaskRow } from './task-rows';
import { leadToTask } from './task-way';
import { useWaysKnown } from './way-to';
import './tasks-page.css';

// Everything one can do on the campus today: what is open now, what opens later, what
// is done. Enter on a name does the next sensible thing; nothing here leads nowhere.

const close = () => useAppStore.getState().setOverlay(null);
const now = () => ({ day: gameClock.day, minutes: gameClock.minutes });

/** The small arch of the start screen; it lights up when something is done. */
const Lamp = ({ lit }: { lit: boolean }) => (
  <svg
    className={`lamp${lit ? ' is-lit' : ''}`}
    viewBox="0 0 16 22"
    aria-hidden
  >
    <path d="M1.500 20.500 V9.500 C1.500 5.500 6 5 8 1.500 C10 5 14.500 5.500 14.500 9.500 V20.500 Z" />
  </svg>
);

/** Where it is, on the map: the first place in the middle, all of them marked. */
function Place({ keys, running }: { keys: string; running: boolean }) {
  const [left, top, width, height] = useMemo(mapPlan, []);
  const at = useMemo(
    () => mapGoals(loadedCampus.campus, keys.split(','), 14),
    [keys],
  );
  if (!at[0]) return null;
  // Many places: the whole campus; one: closer.
  const mid = at.length > 3 ? [left + width / 2, top + height / 2] : at[0];
  const x = ((mid[0]! - left) / width) * 100,
    z = ((mid[1]! - top) / height) * 100;
  return (
    <div
      className="games-page__place"
      data-many={at.length > 3 || undefined}
      aria-hidden
    >
      <CampusMap large style={{ translate: `${-x}% ${-z}%` }}>
        {/* The map marks the running task itself. */}
        {(running ? [] : at).map(([px, pz]) => (
          <g
            key={`${px},${pz}`}
            className="map-goal"
            transform={`translate(${px} ${pz})`}
          >
            <circle className="map-goal__pulse" r={5} />
            <path d="M0 0 C-2 -4.500 -5 -6.500 -5 -10 a5 5 0 0 1 10 0 C5 -6.500 2 -4.500 0 0 Z" />
            <circle cy={-10} r={2} />
          </g>
        ))}
      </CampusMap>
    </div>
  );
}

const STATE = {
  running: 'You are at it',
  now: 'Open',
  later: 'Later today',
  another: 'Another day',
  done: 'Done',
};

export function TasksPage({ back }: { back: () => void }) {
  useClockStore((s) => s.label);
  const rev = useTaskStore((s) => s.rev);
  const { engine, timetable, replied, bump } = useTaskStore.getState();
  const body = useAppStore((s) => s.profile?.avatar.body);
  const rollNumber = useAppStore((s) => s.profile?.rollNumber ?? '');
  const points = useConductStore((s) => s.progress.points);
  const known = useWaysKnown();
  const { day, minutes } = now();
  const rows = useMemo(
    () =>
      taskRows(engine, { day, minutes, timetable, body, rollNumber, replied }),
    // `rev`: the engine changes inside.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [engine, rev, day, minutes, timetable, body, rollNumber, replied],
  );
  const groups = inOrder(rows);
  const [at, setAt] = useState(groups[0]!.rows[0]!.task.id);
  const [begin] = useState(at);
  const [message, setMessage] = useState<string>();
  const list = useRef<HTMLDivElement>(null);
  const row = rows.find((r) => r.task.id === at)!;
  const count = dayCount(rows, engine.completed);
  const goal = daily();

  useEffect(() => {
    list.current
      ?.querySelector<HTMLElement>(`[data-testid="list-${begin}"]`)
      ?.focus({ preventScroll: true });
  }, [begin]);

  const start = ({ task }: TaskRow) => {
    if (!engine.start(task.id, { ...now(), timetable, body })) {
      setMessage('It has just closed.');
      return;
    }
    bump();
    close();
  };
  const show = (r: TaskRow) => {
    if (leadToTask(r.keys, r.task.title)) close();
    else
      setMessage(
        known
          ? 'There is no way there from here on foot.'
          : 'The way is not known yet. One moment.',
      );
  };
  /** The clock goes to the hour it opens: the fast day, for Lahore cannot be moved. */
  const wait = ({ opens, task }: TaskRow) => {
    if (!opens) return;
    if (gameClock.live) useAppStore.getState().setSettings({ clock: 'fast' });
    useClockStore.getState().setTime(opens.minutes, opens.day);
    setMessage(
      `It is ${DAYS[opens.day]}, ${clock(opens.minutes)} now. ${task.title} is open.`,
    );
  };
  const messages = () => {
    usePhoneStore.getState().openApp('messages');
    useAppStore.getState().setOverlay('phone');
  };
  /** Enter on a name. */
  const next = (r: TaskRow) => {
    if (r.state === 'running') show(r);
    else if (r.message) messages();
    else if (r.open) start(r);
    else wait(r);
  };

  const { task, state, open, opens } = row;
  const hint = state === 'running' ? engine.hint() : undefined;
  const worth = pointsFor(task);
  return (
    <MenuPage
      title="Tasks"
      veil
      className="games-page tasks-page"
      back={back}
      foot={
        <p className="page__say">
          {state === 'running'
            ? 'Enter: show me the way.'
            : row.message
              ? 'Enter: read the messages.'
              : open
                ? 'Enter: start it.'
                : 'Enter: set the clock to its hour.'}
        </p>
      }
      aside={
        <article className="games-page__card" data-testid="task-card">
          <Place
            key={row.keys.join()}
            keys={row.keys.join()}
            running={state === 'running'}
          />
          <div>
            <h3>{task.title}</h3>
            <small>
              {row.place} · {STATE[state]}
              {state !== 'running' && `, ${row.when}`}
            </small>
            {hint ? (
              <p className="tasks-page__step" data-testid="task-card-step">
                <b>
                  Step {engine.active!.index + 1} of{' '}
                  {engine.active!.steps.length}
                </b>
                {hint.text}
              </p>
            ) : (
              <p>{task.description}</p>
            )}
            {worth > 0 && (
              <p className="tasks-page__worth">
                <b>+{worth}</b> points
                {state === 'done' && ', and they are yours'}
              </p>
            )}
            <div className="games-page__do">
              {state !== 'running' && !row.message && open && (
                <button
                  className="primary"
                  data-testid={`page-start-${task.id}`}
                  onClick={() => start(row)}
                >
                  {state === 'done' ? 'Do it again' : 'Start'}
                </button>
              )}
              {!open && opens && state !== 'running' && (
                <button
                  className="primary"
                  data-testid="task-wait"
                  onClick={() => wait(row)}
                >
                  Go to {DAYS[opens.day]}, {clock(opens.minutes)}
                </button>
              )}
              {row.message && state !== 'running' && (
                <button
                  className="primary"
                  data-testid="task-messages"
                  onClick={messages}
                >
                  Read the messages
                </button>
              )}
              {row.keys.length > 0 && (
                <button
                  className={state === 'running' ? 'primary' : ''}
                  data-testid="task-way"
                  onClick={() => show(row)}
                >
                  Show the way
                </button>
              )}
              {state === 'running' && (
                <button
                  data-testid="task-stop"
                  onClick={() => {
                    engine.abandon();
                    useGuideStore.getState().stop();
                    bump();
                  }}
                >
                  Stop it
                </button>
              )}
            </div>
            {message && <p role="status">{message}</p>}
          </div>
        </article>
      }
    >
      <div className="page__list" ref={list}>
        <header className="tasks-page__day" data-testid="day-progress">
          <p>
            <b>{count.done}</b> of {count.all} done today
            <span>{points} points</span>
          </p>
          <div>
            {Array.from({ length: count.all }, (_, i) => (
              <Lamp key={i} lit={i < count.done} />
            ))}
          </div>
          <button
            className={goal.done ? 'is-done' : ''}
            data-testid="day-goal"
            onClick={() =>
              useMenuStore.setState({ page: 'games', game: goal.goal.game })
            }
          >
            <Lamp lit={goal.done} />
            <span>
              <b>Goal of the day: {goal.goal.text}</b>
              <small>
                {MINIGAMES[goal.goal.game].title}
                {goal.done
                  ? ', done'
                  : goal.best
                    ? `, best today ${goal.best}`
                    : ''}
              </small>
            </span>
          </button>
        </header>
        {groups.map((g) => (
          <section key={g.id} aria-label={g.title}>
            <h3>{g.title}</h3>
            {g.rows.map((r) => (
              <button
                key={r.task.id}
                data-testid={`list-${r.task.id}`}
                data-state={r.state}
                aria-current={r.task.id === at}
                onFocus={() => {
                  setAt(r.task.id);
                  if (r.task.id !== at) setMessage(undefined);
                }}
                onClick={(e) => {
                  if (e.detail === 0) next(r);
                }}
                onDoubleClick={() => next(r)}
              >
                <Lamp lit={engine.completed.includes(r.task.id)} />
                <span>
                  {r.task.title}
                  <small>{r.place}</small>
                </span>
                <em>{r.when}</em>
              </button>
            ))}
          </section>
        ))}
      </div>
    </MenuPage>
  );
}
