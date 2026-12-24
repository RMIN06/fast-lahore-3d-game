import { afterEach, expect, test, vi } from 'vitest';
import { BLOCK_BOX, partsAtStart } from '../world/start-files';
import type { StartPlace } from '../world/start-files';
import { useAppStore } from './app-store';
import { onNewGame, startPlaces } from './start-places';

const before = useAppStore.getState();
afterEach(() => useAppStore.setState(before, true));

const begin = (x: number, z: number) =>
  useAppStore.setState({
    screen: 'game',
    spawn: { position: [x, 0, z], yaw: 0 },
  });

test('a new game tells its department once, a saved game nothing', () => {
  const place = startPlaces()[0]!;
  const told = vi.fn();
  onNewGame(told);
  begin(place.x, place.z);
  begin(place.x, place.z);
  expect(told.mock.calls).toEqual([[place]]);

  useAppStore.setState(before, true);
  const other = vi.fn();
  onNewGame(other);
  begin(place.x + 20, place.z);
  expect(other).not.toHaveBeenCalled();

  useAppStore.setState(before, true);
  onNewGame(other)();
  begin(place.x, place.z);
  expect(other).not.toHaveBeenCalled();
});

/** Does the line from a place to a point run through this rectangle on the ground? */
function crosses(
  from: StartPlace,
  [x, z]: readonly [number, number],
  [x0, z0, x1, z1]: readonly [number, number, number, number],
): boolean {
  let near = 0,
    far = 1;
  for (const [at, by, a, b] of [
    [from.x, x - from.x, x0, x1],
    [from.z, z - from.z, z0, z1],
  ] as const) {
    if (!by) {
      if (at < a || at > b) return false;
      continue;
    }
    const [s, t] = [(a - at) / by, (b - at) / by];
    near = Math.max(near, Math.min(s, t));
    far = Math.min(far, Math.max(s, t));
  }
  return near < far;
}

test('a block that may follow after the start of a new game stands behind another one', () => {
  for (const place of startPlaces()) {
    const full = partsAtStart([place]);
    const blocks = Object.entries(BLOCK_BOX);
    // The block with the department's door does not count: the player may look past it.
    const walls = blocks
      .filter(([part]) => full.has(part))
      .map(([, box]) => box)
      .filter(
        ([x0, z0, x1, z1]) =>
          place.x < x0 || place.x > x1 || place.z < z0 || place.z > z1,
      );
    for (const [name, [x0, z0, x1, z1]] of blocks.filter(
      ([part]) => !full.has(part) && part !== 'block-F', // never waited for
    ))
      for (const corner of [
        [x0, z0],
        [x0, z1],
        [x1, z0],
        [x1, z1],
      ] as const)
        expect(
          walls.some((box) => crosses(place, corner, box)),
          `${name} from ${place.x}, ${place.z}`,
        ).toBe(true);
  }
});
