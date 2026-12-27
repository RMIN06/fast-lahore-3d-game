import { expect, it } from 'vitest';
import { rowsOf } from '../../../ui/keys-parse';
import { rainKeys } from './keys';
import { newDash, newStorm, TURNS } from './rules';

const rows = (
  dash: Partial<ReturnType<typeof newDash>> = {},
  storm: Partial<ReturnType<typeof newStorm>> = {},
  tight = false,
) =>
  rowsOf(
    rainKeys({ ...newDash(), ...dash }, { ...newStorm(), ...storm }, tight),
  );

it('puts the key first that helps now', () => {
  expect(rows()[0]!.does).toBe('walk');
  const gust = rows({}, { warned: true })[0]!;
  expect(gust.hold).toBe(true);
  expect(gust.caps[0]!.cap.codes).toEqual(['Mouse0']);
  const over = rows({ over: true, toTurn: TURNS })[0]!;
  expect([over.id, over.does]).toEqual(['E', 'umbrella back: 3 ×']);
  // Under a roof nobody has to press anything.
  const dry = rows({ over: true, toTurn: 2, sheltered: true });
  expect(dry[0]!.does).toBe('walk');
  expect(dry.map((r) => r.does)).toContain('back sooner: 2 ×');
  expect(rows({}, { gustLeft: 1 }, true)[0]!.release).toBe(true);
  expect(rows({}, { burst: 5 })[0]!.does).toBe('to a blue ring');
  expect(rows({ down: 1 })).toEqual([]);
});
