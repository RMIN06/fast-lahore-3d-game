import { expect, test } from 'vitest';
import campusJson from '../../../data/campus.json';
import { loadCampus } from '../../world/campus-loader';
import { loadTasks } from '../../world/tasks-data';
import { TaskEngine } from '../../systems/tasks';
import { timetable } from '../../systems/timetable';
import { dayCount, inOrder, opensNext, taskRows } from './task-rows';

const campus = loadCampus(campusJson, { mode: 'site-plan' }).campus;
const { doc, fixtures, layouts } = loadTasks(campus);
const slots = timetable(campus, layouts, 'cs', '23L-1234');
const engineNow = () => new TaskEngine(doc, { campus, layouts, fixtures });
const at = (day: number, h: number, body: 'male' | 'female' = 'male') => ({
  day,
  minutes: h * 60,
  timetable: slots,
  body,
});
const row = (rows: ReturnType<typeof taskRows>, id: string) =>
  rows.find((r) => r.task.id === id)!;

test('every task has a next step at any hour of the week', () => {
  const engine = engineNow();
  for (let day = 0; day < 7; day += 1)
    for (let h = 0; h < 24; h += 1)
      for (const r of taskRows(engine, at(day, h))) {
        const why = `${r.task.id} on day ${day} at ${h}`;
        // Start it, set the clock for it, or read the messages.
        expect(r.open || r.opens || r.message, why).toBeTruthy();
        expect(r.when, why).not.toBe('');
        if (!r.message) expect(r.keys.length, why).toBeGreaterThan(0);
      }
});

test('the clock can be set to the hour a task opens, and then it is open', () => {
  const engine = engineNow();
  for (const task of doc.tasks) {
    const next = opensNext(task, at(6, 23));
    if (!next) continue;
    const now = { ...at(next.day, 0), minutes: next.minutes };
    expect(engine.availability(task, now).ok, task.id).toBe(true);
  }
});

test('now, later today and another day', () => {
  const rows = taskRows(engineNow(), at(2, 9));
  expect(row(rows, 'library-visit')).toMatchObject({
    state: 'now',
    when: 'until 20:00',
  });
  expect(row(rows, 'seminar')).toMatchObject({
    state: 'later',
    when: 'from 11:00',
  });
  expect(row(rows, 'auditorium-event')).toMatchObject({
    state: 'another',
    when: 'Thu 14:00',
  });
  expect(row(rows, 'explorer').place).toBe('13 places');
});

test('a running task stands first, a finished one last', () => {
  const engine = engineNow();
  engine.start('relax', at(2, 9));
  engine.completed.push('eat');
  const groups = inOrder(taskRows(engine, at(2, 9)));
  expect(groups[0]).toMatchObject({ id: 'running' });
  expect(groups[0]!.rows[0]!.task.id).toBe('relax');
  expect(groups.at(-1)!.rows.map((r) => r.task.id)).toEqual(['eat']);
});

test('prayer is no score, and only shown to those who can go there', () => {
  const engine = engineNow();
  const men = taskRows(engine, at(4, 13)),
    women = taskRows(engine, at(4, 13, 'female'));
  expect(row(men, 'jummah').state).toBe('now');
  expect(women.some((r) => r.task.id === 'jummah')).toBe(false);
  expect(dayCount(men, ['jummah', 'eat'])).toEqual({
    done: 1,
    all: men.length - 1,
  });
});
