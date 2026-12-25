import { describe, expect, test } from 'vitest';
import { INPUT_MAP, InputState, resolveInput } from './input-map';

test('explore layer matches the GAMEPLAY_SPEC control table', () => {
  expect(resolveInput('explore', 'KeyW')).toBe('moveForward');
  expect(resolveInput('explore', 'ShiftLeft')).toBe('sprint');
  expect(resolveInput('explore', 'Space')).toBe('jump');
  expect(resolveInput('explore', 'KeyV')).toBe('toggleCamera');
  expect(resolveInput('explore', 'KeyE')).toBe('interact');
  expect(resolveInput('explore', 'Escape')).toBe('pause');
  expect(resolveInput('explore', 'Digit1')).toBeUndefined();
});

test('layers are separate: digits choose in dialogue, mouse acts in mini-games', () => {
  expect(resolveInput('dialogue', 'Digit3')).toBe('choice3');
  expect(resolveInput('dialogue', 'KeyW')).toBeUndefined();
  expect(resolveInput('minigame', 'Mouse0')).toBe('primary');
  expect(resolveInput('explore', 'Mouse0')).toBeUndefined();
});

test('every layer can always pause / exit with Escape', () => {
  for (const layer of Object.values(INPUT_MAP))
    expect(layer.Escape).toBe('pause');
});

test('held actions give movement axes; presses are edge-triggered', () => {
  const input = new InputState();
  input.down('KeyW');
  input.down('KeyD');
  expect(input.axes()).toEqual({ forward: 1, right: 1 });
  input.down('KeyS');
  expect(input.axes().forward).toBe(0);
  input.down('KeyV');
  input.down('KeyV'); // key repeat must not toggle twice
  expect(input.consume('toggleCamera')).toBe(true);
  expect(input.consume('toggleCamera')).toBe(false);
  input.up('KeyW');
  input.up('KeyS');
  expect(input.axes().forward).toBe(0);
});

test('releasing one of two keys bound to the same action keeps it held', () => {
  const input = new InputState();
  input.down('ShiftLeft');
  input.down('ShiftRight');
  input.up('ShiftLeft');
  expect(input.isHeld('sprint')).toBe(true);
  input.up('ShiftRight');
  expect(input.isHeld('sprint')).toBe(false);
});

test('changing context clears held keys so nothing leaks between layers', () => {
  const input = new InputState();
  input.down('KeyW');
  input.setContext('dialogue');
  expect(input.isHeld('moveForward')).toBe(false);
  expect(input.down('KeyW')).toBeUndefined();
});

test('arrow keys do the same as W A S D, on campus and in mini-games', () => {
  const pairs = [
    ['ArrowUp', 'KeyW'],
    ['ArrowDown', 'KeyS'],
    ['ArrowLeft', 'KeyA'],
    ['ArrowRight', 'KeyD'],
  ] as const;
  for (const layer of ['explore', 'minigame'] as const)
    for (const [arrow, letter] of pairs)
      expect(resolveInput(layer, arrow)).toBe(resolveInput(layer, letter));
  expect(resolveInput('menu', 'ArrowUp')).toBeUndefined();
  expect(resolveInput('dialogue', 'ArrowUp')).toBeUndefined();
});

test('letters and arrows mix: letting one go keeps walking', () => {
  const input = new InputState();
  input.down('KeyW');
  input.down('ArrowUp');
  input.down('ShiftLeft');
  input.up('KeyW');
  expect(input.axes().forward).toBe(1);
  expect(input.isHeld('sprint')).toBe(true);
  input.down('KeyD');
  expect(input.axes()).toEqual({ forward: 1, right: 1 });
  input.up('ArrowUp');
  expect(input.axes()).toEqual({ forward: 0, right: 1 });
  input.clear(); // the window lost the focus
  expect(input.axes()).toEqual({ forward: 0, right: 0 });
});

test('"Arrow keys turn": Left and Right turn, A and D still step sideways', () => {
  const input = new InputState();
  input.down('ArrowLeft');
  expect(input.axes().right).toBe(-1);
  expect(input.turn()).toBe(0);
  input.arrowsTurn = true; // also for a key that is already down
  expect(input.axes().right).toBe(0);
  expect(input.turn()).toBe(1);
  input.down('ArrowRight');
  expect(input.turn()).toBe(0);
  input.up('ArrowLeft');
  expect(input.turn()).toBe(-1);
  input.down('KeyA');
  input.down('ArrowUp');
  expect(input.axes()).toEqual({ forward: 1, right: -1 });
  input.setContext('menu');
  expect(input.down('ArrowLeft')).toBeUndefined();
});

describe('exact moments', () => {
  const START = 5000; // the page is open for a while already
  /** An input whose first frame ended at START. */
  const begun = () => {
    const input = new InputState();
    input.setContext('minigame');
    input.frame(START, 0.016);
    return input;
  };

  test('a press tells how long before the end of the frame it came, and its view', () => {
    const input = begun();
    input.down('Mouse0', START + 10, { yaw: 1.2, pitch: 0.3 });
    input.frame(START + 50, 0.05);
    const press = input.take('primary')!;
    expect(press.ago).toBeCloseTo(0.04, 9);
    expect(press).toMatchObject({ yaw: 1.2, pitch: 0.3 });
    expect(input.take('primary')).toBeUndefined();
  });

  test('the view is copied: moving the mouse later changes nothing', () => {
    const input = begun(),
      look = { yaw: 1, pitch: 0 };
    input.down('Mouse0', START + 1, look);
    look.yaw = 2;
    input.frame(START + 16, 0.016);
    expect(input.take('primary')!.yaw).toBe(1);
  });

  test('a tap between two frames is a press and a release of 5 ms', () => {
    const input = begun();
    input.down('Mouse0', START + 20);
    input.up('Mouse0', START + 25, { yaw: 0.5, pitch: 0 });
    input.frame(START + 50, 0.05);
    expect(input.isHeld('primary')).toBe(false);
    expect(input.take('primary')!.ago).toBeCloseTo(0.03, 9);
    const end = input.released('primary')!;
    expect(end.held).toBeCloseTo(0.005, 9);
    expect(end.ago).toBeCloseTo(0.025, 9);
    expect(end.yaw).toBe(0.5);
    expect(input.released('primary')).toBeUndefined();
  });

  test('holding over many frames counts from event to event', () => {
    const input = begun();
    input.down('Mouse0', START + 7);
    for (let i = 1; i <= 6; i += 1) input.frame(START + i * 50, 0.05);
    expect(input.heldFor('primary')).toBeCloseTo(0.293, 9);
    expect(input.released('primary')).toBeUndefined();
    input.up('Mouse0', START + 313);
    input.frame(START + 350, 0.05);
    expect(input.released('primary')!.held).toBeCloseTo(0.306, 9);
    expect(input.heldFor('primary')).toBe(0);
  });

  test('an old press counts only within `keep`, and is dropped after it', () => {
    const waited = (frames: number, keep: number) => {
      const input = begun();
      input.down('Mouse2', START + 10);
      for (let i = 1; i <= frames; i += 1) input.frame(START + i * 20, 0.02);
      const press = input.take('secondary', keep);
      expect(input.consume('secondary')).toBe(false);
      return press;
    };
    expect(waited(1, 0)!.ago).toBeCloseTo(0.01, 9);
    expect(waited(2, 0)).toBeUndefined();
    expect(waited(15, 0.35)!.ago).toBeCloseTo(0.29, 9);
    expect(waited(19, 0.35)).toBeUndefined();
  });

  test('of two clicks in one frame the first counts; a new one replaces an old one', () => {
    const input = begun();
    for (const at of [10, 30]) {
      input.down('Mouse0', START + at);
      input.up('Mouse0', START + at + 5);
    }
    input.frame(START + 50, 0.05);
    input.down('Mouse2', START + 60);
    input.up('Mouse2', START + 65);
    expect(input.take('primary')!.ago).toBeCloseTo(0.04, 9);
    expect(input.released('primary')!.ago).toBeCloseTo(0.035, 9);
    input.frame(START + 100, 0.05);
    input.down('Mouse2', START + 110);
    input.frame(START + 150, 0.05);
    expect(input.take('secondary', 1)!.ago).toBeCloseTo(0.04, 9);
  });

  test('a picture that takes too long: the press stays inside its game time', () => {
    const input = begun();
    input.down('Mouse0', START + 500);
    input.frame(START + 1000, 0.25); // the game goes on for 0.25 s only
    expect(input.take('primary')!.ago).toBeCloseTo(0.125, 9);
    // Without `dt` the same limit holds.
    input.frame(START + 3000);
    expect(input.time).toBeCloseTo(0.016 + 0.25 + 0.25, 9);
  });

  test('stamps from before the last frame or from the future stay sensible', () => {
    const input = begun();
    input.frame(START + 50, 0.05);
    input.down('Mouse0', START + 45); // told late by the browser
    input.down('Mouse2', START + 900);
    input.frame(START + 100, 0.05);
    expect(input.take('primary')!.ago).toBeCloseTo(0.055, 9);
    expect(input.take('secondary')!.ago).toBe(0);
  });

  test('works without stamps and without frames, as before', () => {
    const input = new InputState();
    input.setContext('minigame');
    input.down('Mouse0');
    expect(input.take('primary')).toEqual({ ago: 0, yaw: 0, pitch: 0 });
    input.up('Mouse0');
    expect(input.released('primary')).toEqual({
      ago: 0,
      held: 0,
      yaw: 0,
      pitch: 0,
    });
    input.frame(100, 0.1, { yaw: 2, pitch: 1 });
    input.down('KeyE');
    expect(input.take('interact')).toMatchObject({ yaw: 2, pitch: 1 });
  });

  test('two keys of one action are one press and one release', () => {
    const input = begun();
    input.down('ShiftLeft', START + 5);
    input.down('ShiftRight', START + 10);
    input.up('ShiftLeft', START + 12);
    input.frame(START + 20, 0.02);
    expect(input.released('sprint')).toBeUndefined();
    input.up('ShiftRight', START + 35);
    input.frame(START + 40, 0.02);
    expect(input.released('sprint')!.held).toBeCloseTo(0.03, 9);
  });

  test('losing the window or changing the layer fires nothing', () => {
    const input = begun();
    input.down('Mouse0', START + 5);
    input.frame(START + 20, 0.02);
    input.clear();
    input.up('Mouse0', START + 25);
    input.frame(START + 40, 0.02);
    expect(input.released('primary', 9)).toBeUndefined();
    expect(input.take('primary', 9)).toBeUndefined();
    expect(input.heldFor('primary')).toBe(0);
  });
});
