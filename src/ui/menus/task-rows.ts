import type { ActiveTask, Clock, TaskEngine } from '../../systems/tasks';
import { friendMessages, placeLabel, toMinutes } from '../../systems/tasks';
import type { TaskDef } from '../../systems/task-schema';
import { clock, currentClass } from '../../systems/timetable';
import type { ClassSlot } from '../../systems/timetable';
import { DAYS } from '../../systems/time';

// The page "Tasks": what can be done now, later today and on another day, and what is
// done. Worked out from the clock, so that every row has a next step.

export type State = 'running' | 'now' | 'later' | 'another' | 'done';
export interface TaskRow {
  task: TaskDef;
  state: State;
  /** Also when it is done: one may do it again. */
  open: boolean;
  /** "until 16:00", "from 14:00", "Wed 11:00". */
  when: string;
  /** Where it begins: "Library (E block)". */
  place: string;
  /** The same as keys for the map and the way. */
  keys: string[];
  /** When it opens next, for the clock; undefined while it is open. */
  opens?: { day: number; minutes: number };
  /** A friend writes first: the way in is the message. */
  message?: boolean;
}

interface Now extends Clock {
  timetable: ClassSlot[];
  body?: 'male' | 'female' | undefined;
  rollNumber?: string;
  replied?: Record<string, string>;
}

const WEEK = 7;

/** The next time a task opens, today or in the week that follows. */
export function opensNext(
  task: TaskDef,
  { day, minutes, timetable }: Now,
): { day: number; minutes: number } | undefined {
  const w = task.window;
  if (!w) return undefined;
  for (let ahead = 0; ahead <= WEEK; ahead += 1) {
    const d = (day + ahead) % WEEK;
    const starts =
      w === 'timetable'
        ? timetable.filter((c) => c.day === d).map((c) => c.from - 10)
        : !w.days || w.days.includes(DAYS[d]!)
          ? [toMinutes(w.from)]
          : [];
    const next = starts
      .filter((m) => ahead > 0 || m > minutes)
      .sort((a, b) => a - b)[0];
    if (next !== undefined) return { day: d, minutes: next };
  }
  return undefined;
}

/** Three rooms with the same work are not three names on a small line. */
const placesText = (engine: TaskEngine, task: TaskDef, keys: string[]) => {
  if (task.category === 'explore') return `${keys.length} places`;
  const at = task.steps[0]?.at;
  if (at && !Array.isArray(at) && at.spaceKind) return 'Any CS lab';
  return keys
    .slice(0, 2)
    .map((k) => placeLabel(engine.world, k))
    .join(' or ');
};

export function taskRows(engine: TaskEngine, now: Now): TaskRow[] {
  const { day, minutes, timetable, body } = now;
  const running: ActiveTask | undefined = engine.active;
  return engine.doc.tasks
    .filter((t) => !t.body || !body || t.body === body)
    .map((task): TaskRow => {
      const mine = running?.task.id === task.id;
      const done = engine.completed.includes(task.id);
      if (task.viaMessages) {
        const wrote = friendMessages(engine.doc, day, now.rollNumber).filter(
          (m) => m.sentAt <= minutes && !now.replied?.[`${day}:${m.friendId}`],
        );
        const keys = mine
          ? (engine.hint()?.places ?? [])
          : wrote.slice(0, 1).map((m) => m.meet);
        return {
          task,
          state: mine
            ? 'running'
            : done
              ? 'done'
              : wrote.length
                ? 'now'
                : 'later',
          open: wrote.length > 0,
          when: wrote.length
            ? `${wrote[0]!.name}, ${wrote[0]!.time}`
            : 'When somebody writes',
          place: keys.length
            ? placesText(engine, task, keys)
            : 'Where your friend says',
          keys,
          message: true,
        };
      }
      const open = engine.availability(task, now).ok;
      const opens = open ? undefined : opensNext(task, now);
      const today = opens && opens.day === day && opens.minutes > minutes;
      const slot =
        task.window === 'timetable'
          ? (currentClass(timetable, day, minutes) ??
            timetable.find(
              (c) => c.day === opens?.day && c.from - 10 === opens.minutes,
            ))
          : undefined;
      const keys = mine
        ? (engine.hint()?.places ?? [])
        : engine.beginsAt(task, slot ? { class: `space:${slot.spaceId}` } : {});
      const w = task.window;
      return {
        task,
        state: mine
          ? 'running'
          : done
            ? 'done'
            : open
              ? 'now'
              : today
                ? 'later'
                : 'another',
        open,
        when: open
          ? !w
            ? 'Any time'
            : w === 'timetable'
              ? `${slot!.course}, ${clock(slot!.from)}`
              : `until ${w.to}`
          : opens
            ? today
              ? `from ${clock(opens.minutes)}`
              : `${DAYS[opens.day]} ${clock(opens.minutes)}`
            : '',
        place: placesText(engine, task, keys),
        keys,
        ...(opens ? { opens } : {}),
      };
    });
}

const ORDER: readonly { id: State; title: string }[] = [
  { id: 'running', title: 'You are at it' },
  { id: 'now', title: 'Now' },
  { id: 'later', title: 'Later today' },
  { id: 'another', title: 'Another day' },
  { id: 'done', title: 'Done' },
];
export const inOrder = (rows: readonly TaskRow[]) =>
  ORDER.map((s) => ({
    ...s,
    rows: rows.filter((r) => r.state === s.id),
  })).filter((s) => s.rows.length);

/** The day so far. Prayer is no score: it is not counted. */
export function dayCount(rows: readonly TaskRow[], completed: string[]) {
  const counted = rows.filter((r) => r.task.category !== 'faith');
  return {
    done: counted.filter((r) => completed.includes(r.task.id)).length,
    all: counted.length,
  };
}
