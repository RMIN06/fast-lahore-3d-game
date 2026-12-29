import { beforeEach, expect, test } from 'vitest';
import { useGuideStore } from '../state/guide-store';
import { campusFurniture } from '../systems/fixtures';
import { SOLID } from '../systems/furniture-colliders';
import { loadedCampus } from '../world/campus';
import { interiorLayouts } from '../world/interiors';
import { CASES } from './data';
import { TABLE } from './props';
import { spotAt, whereIsAt } from './spots';
import { useMysteryStore } from './store';

const bridge = CASES.find((c) => c.id === 'paper-bridge')!;
const glue = bridge.facts.find((f) => f.id === 'glue')!;

beforeEach(() => useGuideStore.getState().stop());

test('the case of the paper bridge leads to its table and names the floor', () => {
  useMysteryStore.getState().openCase(bridge.id);
  const goal = useGuideStore.getState().goal!;
  expect(goal.title).toBe(`${glue.title} · ${whereIsAt(glue.at)}`);
  expect(goal.title).toContain('first floor');
  const spot = spotAt(glue.at);
  expect(goal.position[1]).toBeCloseTo(spot.floor, 1);
  expect(
    Math.hypot(
      goal.position[0] - spot.position[0],
      goal.position[2] - spot.position[2],
    ),
  ).toBeLessThan(1.5);
  // Once looked at, the arrow is gone.
  useMysteryStore.getState().note(glue.id);
  expect(useGuideStore.getState().goal).toBeUndefined();
  // And taking the case up again does not send one back.
  useMysteryStore.getState().openCase(bridge.id);
  expect(useGuideStore.getState().goal).toBeUndefined();
});

test('the table stands free: no furniture of the room touches it', () => {
  const { campus } = loadedCampus;
  const spot = spotAt(glue.at);
  expect(spot.position[1] - spot.floor).toBeCloseTo(TABLE.high, 2);
  const cos = Math.cos(spot.yaw),
    sin = Math.sin(spot.yaw);
  for (const i of campusFurniture(campus, interiorLayouts(campus))) {
    const size = SOLID[i.model];
    if (i.spaceId !== spot.spaceId || !size) continue;
    // All stand along the walls: a box in the axes of the table is enough.
    const dx = i.position[0] - spot.position[0],
      dz = i.position[2] - spot.position[2];
    const right = Math.abs(dx * cos - dz * sin),
      out = Math.abs(dx * sin + dz * cos);
    const deep = Math.max(Math.abs(size[1]), Math.abs(size[2]));
    expect(
      right > TABLE.wide / 2 + size[0] / 2 || out > TABLE.deep / 2 + deep,
      i.model,
    ).toBe(true);
  }
});
