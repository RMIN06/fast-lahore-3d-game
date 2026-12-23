import { afterEach, expect, test } from 'vitest';
import { useDebugStore } from './debug-store';

const initial = useDebugStore.getState();
afterEach(() => useDebugStore.setState(initial, true));

const toggles = () => {
  const { confidenceColors, labels, colliders, navmesh } =
    useDebugStore.getState();
  return { confidenceColors, labels, colliders, navmesh };
};

test('every debug view is off by default: players see the realistic campus', () => {
  expect(toggles()).toEqual({
    confidenceColors: false,
    labels: false,
    colliders: false,
    navmesh: false,
  });
});

test('each debug toggle can be switched independently', () => {
  const { setToggle } = useDebugStore.getState();
  setToggle('confidenceColors', true);
  setToggle('labels', true);
  setToggle('colliders', true);
  setToggle('labels', false);
  expect(toggles()).toEqual({
    confidenceColors: true,
    labels: false,
    colliders: true,
    navmesh: false,
  });
});
