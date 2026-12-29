import { reward } from './conduct-store';
import { useTaskStore } from './task-store';

/** What a finished task brings. Prayer is never a score: it brings nothing here. */
const POINTS = { learning: 20, daily: 10, social: 10, explore: 30, faith: 0 };

export const pointsFor = (task: { category: keyof typeof POINTS }): number =>
  POINTS[task.category];

/** Once for each task until the campus is left, however often it is done again. */
const given = new WeakMap<object, Set<string>>();

export function rewardTask(id: string) {
  const { engine } = useTaskStore.getState();
  const task = engine.task(id);
  const points = task ? pointsFor(task) : 0;
  const had = given.get(engine) ?? new Set<string>();
  given.set(engine, had);
  if (!task || !points || had.has(id)) return;
  had.add(id);
  reward({
    mission: `task:${id}`,
    points,
    text: `${task.title}: +${points} points`,
  });
}
