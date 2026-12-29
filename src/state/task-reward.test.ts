import { beforeEach, expect, test } from 'vitest';
import { useConductStore } from './conduct-store';
import { pointsFor, rewardTask } from './task-reward';
import { useTaskStore } from './task-store';

const points = () => useConductStore.getState().progress.points;

beforeEach(() => {
  useConductStore.setState({
    progress: { missions: [], points: 0, bombs: 0 },
    wasted: false,
  });
  useTaskStore.getState().reset();
});

test('a task brings its points once, until the campus is left', () => {
  rewardTask('eat');
  rewardTask('eat');
  expect(points()).toBe(10);
  rewardTask('library-visit');
  expect(points()).toBe(30);
  useTaskStore.getState().reset();
  rewardTask('eat');
  expect(points()).toBe(40);
});

test('prayer is never a score', () => {
  const jummah = useTaskStore.getState().engine.task('jummah')!;
  expect(pointsFor(jummah)).toBe(0);
  rewardTask('jummah');
  expect(useConductStore.getState().progress).toMatchObject({
    points: 0,
    missions: [],
  });
});
