import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { InputState } from '../../systems/input-map';
import { cricketCourt } from '../sports/courts';
import type { Venue } from '../venue';
import { FieldEditor } from './field-editor';
import { legal, loadOwn, spotsOf } from './fields';
import { groundOf } from './ground';

// The editor by keys alone; there is no page here. The mouse is tested in the
// browser (tests/cricket-field.spec.ts).

const ground = groundOf(cricketCourt({ y: 0 } as Venue));
const normal = spotsOf('normal', ground);

let editor: FieldEditor, input: InputState;
beforeEach(() => {
  const store = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => store.set(k, v),
  });
  input = new InputState();
  input.setContext('minigame');
  editor = new FieldEditor(ground);
  editor.start(normal);
});
afterEach(() => {
  editor.dispose();
  vi.unstubAllGlobals();
});
/** Holds the keys for so long; answers what the last frame said. */
function hold(codes: string[], seconds: number, fps = 60) {
  let said = 'open';
  for (const c of codes) input.down(c);
  for (let i = 0; i < Math.round(seconds * fps) && said === 'open'; i += 1)
    said = editor.update(1 / fps, input);
  for (const c of codes) input.up(c);
  return said;
}
const tap = (code: string) => hold([code], 1 / 60);

describe('by keys only', () => {
  test('from open to saved', () => {
    expect(editor.open).toBe(true);
    tap('Digit2');
    expect(editor.chosen).toBe(1);
    // Down on the plan is away from the batter, left is the off side.
    const [deg, m] = editor.field[1]!;
    hold(['KeyS'], 1);
    expect(editor.field[1]![1]).toBeGreaterThan(m + 7);
    hold(['KeyA'], 0.3);
    expect(editor.field[1]![0]).not.toBe(deg);
    expect(legal(editor.field, ground)).toBeNull();
    const field = editor.field;
    expect(tap('Space')).toBe('saved');
    expect(editor.open).toBe(false);
    expect(loadOwn(ground)).toEqual(field);
  });
  test('W goes to the batter, D to the leg side, arrows the same', () => {
    for (const [up, right] of [
      ['KeyW', 'KeyD'],
      ['ArrowUp', 'ArrowRight'],
    ] as const)
      for (const turns of [false, true]) {
        input.arrowsTurn = turns;
        editor.start(normal);
        tap('Digit2');
        const [x, z] = editor.places.now[1]!;
        hold([up], 0.5);
        hold([right], 0.5);
        expect(editor.places.now[1]![0]).toBeCloseTo(x + 4.5, 1);
        expect(editor.places.now[1]![1]).toBeCloseTo(z + 4.5, 1);
      }
  });
  test('E goes round the men, Shift is faster, frames do not matter', () => {
    for (let i = 0; i < 6; i += 1) tap('KeyE');
    expect(editor.chosen).toBe(1);
    const way = (codes: string[], fps: number) => {
      editor.start(normal);
      tap('Digit2');
      const [x] = editor.places.now[1]!;
      hold(codes, 0.5, fps);
      return x - editor.places.now[1]![0];
    };
    expect(way(['KeyS', 'ShiftLeft'], 60)).toBeGreaterThan(
      way(['KeyS'], 60) * 2,
    );
    expect(way(['KeyS'], 20)).toBeCloseTo(way(['KeyS'], 60), 1);
  });
  test('6 to 9 begin with a ready field', () => {
    tap('Digit6');
    expect(editor.field).toEqual(spotsOf('attack', ground));
    tap('Digit9');
    expect(editor.field).toEqual(spotsOf('leg', ground));
  });
});

test('a forbidden field is not saved and tells the reason', () => {
  tap('Digit2');
  editor.move(0, 0);
  expect(editor.faults).toEqual([
    { men: [1], why: 'Nobody may stand on the pitch' },
  ]);
  expect(tap('Space')).toBe('open');
  expect(loadOwn(ground)).toBeUndefined();
  editor.move(-12, -12);
  expect(tap('Space')).toBe('saved');
});
test('nobody can be moved off the ground', () => {
  editor.choose(4);
  hold(['KeyS', 'KeyD', 'ShiftLeft'], 6);
  expect(editor.faults.map((f) => f.why)).not.toContain(
    'Too close to the boundary',
  );
});
test('Esc keeps the old field', () => {
  hold(['KeyS'], 0.5);
  editor.leave();
  expect(editor.update(1 / 60, input)).toBe('left');
  expect(editor.open).toBe(false);
  expect(loadOwn(ground)).toBeUndefined();
});
test('nothing pressed here counts in the match', () => {
  const codes = ['Digit3', 'Digit8', 'KeyF', 'KeyE', 'Mouse0', 'Mouse2'];
  for (const c of codes) input.down(c);
  editor.update(1 / 60, input);
  for (const a of [
    'choice3',
    'choice8',
    'tackle',
    'interact',
    'primary',
    'secondary',
  ] as const)
    expect(input.consume(a), a).toBe(false);
});
