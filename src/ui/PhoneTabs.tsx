import { useState } from 'react';
import { MINIGAMES } from '../minigames/registry';
import {
  minigameData,
  useMiniGameStore,
  venueHere,
} from '../state/minigame-store';
import { useClockStore, gameClock } from '../state/clock-store';
import { useAppStore } from '../state/app-store';
import { useTaskStore } from '../state/task-store';
import { useExtrasStore } from '../state/extras-store';
import { usePhoneStore } from '../state/phone-store';
import { friendMessages, placeLabel, whereIs } from '../systems/tasks';
import { clock, currentClass } from '../systems/timetable';
import { DAYS } from '../systems/time';
import { plainNames } from './plain-names';

// M10 phone tabs (GAMEPLAY_SPEC §5): Tasks, Timetable, Messages. Everything
// here is session state: finished tasks are not saved (no progression).

const CATEGORY = {
  learning: 'Learning',
  daily: 'Daily life',
  social: 'Social',
  faith: 'Faith',
  explore: 'Explore',
} as const;

const now = () => ({ day: gameClock.day, minutes: gameClock.minutes });

export function TasksTab() {
  useClockStore((s) => s.label); // re-render as time passes
  const live = useClockStore((s) => s.live);
  useTaskStore((s) => s.rev);
  const { engine, timetable, bump } = useTaskStore.getState();
  const setOverlay = useAppStore((s) => s.setOverlay);
  const active = engine.active;
  const hint = engine.hint();
  const tasks = engine.doc.tasks.filter((t) => !t.viaMessages);
  return (
    <div className="phone-tasks">
      {active ? (
        <section
          className="active-task"
          aria-label="Active task"
          data-testid="active-task"
        >
          <h3>{active.task.title}</h3>
          <p data-testid="active-task-step">{hint?.text}</p>
          <button
            className="leave"
            onClick={() => {
              engine.abandon();
              bump();
            }}
          >
            Abandon
          </button>
        </section>
      ) : (
        <p className="phone__lead">
          No active task. Pick one below; you can only do one at a time.
        </p>
      )}
      <ul className="task-list">
        {tasks.map((task) => {
          const a = engine.availability(task, { ...now(), timetable });
          const done = engine.completed.includes(task.id);
          return (
            <li
              key={task.id}
              data-testid={`task-${task.id}`}
              className={a.ok ? undefined : 'closed'}
            >
              <strong>
                {done ? '✓ ' : ''}
                {task.title}
              </strong>{' '}
              <small>
                {CATEGORY[task.category]} · {a.why}
              </small>
              <p>{task.description}</p>
              <button
                className={a.ok ? 'primary' : undefined}
                data-testid={`start-${task.id}`}
                disabled={!a.ok || active?.task.id === task.id}
                onClick={() => {
                  if (engine.start(task.id, { ...now(), timetable })) {
                    bump();
                    setOverlay(null);
                  }
                }}
              >
                {active?.task.id === task.id
                  ? 'In progress'
                  : done
                    ? 'Do again'
                    : 'Start'}
              </button>
            </li>
          );
        })}
      </ul>
      <p className="panel__hint">
        {live &&
          'It is Lahore time now. To do something at another hour, press T and choose the fast day. '}
        Finished tasks are ticked for this session only; nothing is kept or
        scored.
      </p>
    </div>
  );
}

export function TimetableTab({ department }: { department: string }) {
  useClockStore((s) => s.label);
  const timetable = useTaskStore((s) => s.timetable);
  const { day, minutes } = now();
  const next = currentClass(timetable, day, minutes);
  const days = [...new Set(timetable.map((c) => c.day))].sort(
    // Today first, then the days that follow it.
    (a, b) => ((a - day + 7) % 7) - ((b - day + 7) % 7),
  );
  return (
    <div className="phone-timetable">
      <p className="phone__lead">
        {department}. A sample timetable, not your real classes.
      </p>
      <table>
        <thead className="gone">
          <tr>
            <th>Time</th>
            <th>Course</th>
            <th>Room</th>
          </tr>
        </thead>
        {days.map((d) => (
          <tbody key={d} className={d === day ? 'today' : undefined}>
            <tr>
              <th colSpan={3} scope="rowgroup">
                {DAYS[d]}
                {d === day && <small> today</small>}
              </th>
            </tr>
            {timetable
              .filter((c) => c.day === d)
              .map((c) => (
                <tr
                  key={c.from}
                  className={c === next ? 'now' : undefined}
                  data-testid={d === day ? 'timetable-today' : undefined}
                >
                  <td>
                    {clock(c.from)}
                    <small>–{clock(c.to)}</small>
                  </td>
                  <td>
                    {c.course} <small>{c.courseCode}</small>
                  </td>
                  <td>{c.room}</td>
                </tr>
              ))}
          </tbody>
        ))}
      </table>
    </div>
  );
}

export function MessagesTab() {
  useClockStore((s) => s.label);
  useTaskStore((s) => s.rev);
  const { engine, timetable, replied, reply, bump } = useTaskStore.getState();
  const setOverlay = useAppStore((s) => s.setOverlay);
  const roll = useAppStore((s) => s.profile?.rollNumber ?? '');
  const { day, minutes } = now();
  const messages = friendMessages(engine.doc, day, roll).filter(
    (m) => m.sentAt <= minutes,
  );
  const others = useExtrasStore((s) => s.messages);
  if (!messages.length && !others.length)
    return (
      <p className="phone__lead">
        No messages yet today. Friends write when they have time to meet.
      </p>
    );
  return (
    <ul className="messages">
      {others.map((m) => (
        <li key={m.id} data-testid={`message-${m.id}`}>
          <i className="messages__face" aria-hidden>
            ?
          </i>
          <strong>{m.from}</strong>
          <p className="bubble">{m.text}</p>
          {m.app && (
            <div className="messages__reply">
              <button
                className="primary"
                onClick={() => usePhoneStore.getState().openApp(m.app)}
              >
                Open
              </button>
            </div>
          )}
        </li>
      ))}
      {messages.map((m) => {
        const id = `${day}:${m.friendId}`;
        const place = placeLabel(engine.world, m.meet);
        const answer = replied[id];
        return (
          <li key={id} data-testid={`message-${m.friendId}`}>
            <i className="messages__face" aria-hidden>
              {m.name[0]}
            </i>
            <strong>{m.name}</strong> <small>{clock(m.sentAt)}</small>
            <p className="bubble">
              Free at {m.time}? Meet me at {place}.
            </p>
            {answer ? (
              <p className="bubble bubble--mine">
                {answer === 'accepted' ? 'You said yes.' : 'You said no.'}
              </p>
            ) : (
              <div className="messages__reply">
                <button
                  className="primary"
                  data-testid={`accept-${m.friendId}`}
                  onClick={() => {
                    if (
                      engine.start('meet-friend', {
                        day,
                        minutes,
                        timetable,
                        params: {
                          friend: m.friendId,
                          meet: m.meet,
                          time: m.time,
                        },
                      })
                    ) {
                      reply(id, 'accepted');
                      bump();
                      setOverlay(null);
                    }
                  }}
                >
                  Sure, see you there
                </button>
                <button onClick={() => reply(id, 'declined')}>
                  Can't today
                </button>
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** Mini-games (M11): start one where it is played. */
export function GamesTab() {
  useClockStore((s) => s.label);
  const setOverlay = useAppStore((s) => s.setOverlay);
  const [message, setMessage] = useState<string>();
  const games = minigameData().games;
  const world = useTaskStore((s) => s.engine).world;
  return (
    <div>
      <ul className="task-list">
        {games.map((g) => {
          const here = venueHere(g.id);
          const def = MINIGAMES[g.id];
          return (
            <li
              key={g.id}
              data-testid={`game-${g.id}`}
              className={here.venue ? undefined : 'closed'}
            >
              <strong>{g.title}</strong>{' '}
              <small>
                {plainNames(here.venue ? `Here: ${here.why}` : here.why)}
                {!here.venue &&
                  g.venue.space &&
                  ` (${whereIs(world, g.venue.space)})`}
              </small>
              <div className="phone__modes">
                {def.modes.map((m) => (
                  <button
                    key={m.id}
                    className={here.venue ? 'primary' : undefined}
                    data-testid={`play-${g.id}-${m.id}`}
                    disabled={!here.venue}
                    onClick={() => {
                      const why = useMiniGameStore.getState().start(g.id, m.id);
                      if (why) setMessage(why);
                      else setOverlay(null);
                    }}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </li>
          );
        })}
      </ul>
      {message && <p className="panel__hint">{message}</p>}
      <p className="panel__hint">
        Esc leaves a game at any time. Scores are for this session only.
      </p>
    </div>
  );
}
