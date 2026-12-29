import { expect, test } from 'vitest';
import { CATCH, DIVE_RIGHT } from '../sports/motion';
import * as f from '../sports/motion-cricket-field';
import {
  SLIDE_STOP_LEFT,
  SLIDE_STOP_RIGHT,
} from '../sports/motion-cricket-more';
import {
  breaksAfter,
  catchMove,
  dropMove,
  guardFor,
  landsAt,
  lies,
  soft,
  stopMove,
} from './moves';
import type { Meets } from './moves';

const ball = (b: Partial<Meets>): Meets => ({
  side: 0,
  ahead: 0.3,
  high: 1.3,
  dives: false,
  behind: false,
  ...b,
});

test('a catch by its height, its side and where it comes from', () => {
  expect(catchMove(ball({}))).toBe(CATCH);
  expect(catchMove(ball({ high: 0.4 }))).toBe(f.CATCH_LOW);
  expect(catchMove(ball({ high: 2.1 }))).toBe(f.CATCH_HIGH);
  expect(catchMove(ball({ behind: true }))).toBe(f.CATCH_OVER);
  // As low as that nobody takes it over the shoulder.
  expect(catchMove(ball({ behind: true, high: 0.3 }))).toBe(f.CATCH_LOW);
  expect(catchMove(ball({ dives: true, side: 1.2 }))).toBe(f.FLY_RIGHT);
  expect(catchMove(ball({ dives: true, side: -1.2 }))).toBe(f.FLY_LEFT);
  expect(catchMove(ball({ dives: true, side: 0.2, ahead: 1.2 }))).toBe(
    f.FLY_FORWARD,
  );
});

test('a ball along the ground: slide, and headlong only when it is far', () => {
  expect(stopMove(ball({ side: 0.6 }))).toBe(SLIDE_STOP_RIGHT);
  expect(stopMove(ball({ side: -0.6, dives: true }))).toBe(SLIDE_STOP_LEFT);
  expect(stopMove(ball({ side: 1.2, dives: true }))).toBe(f.STOP_RIGHT);
  expect(stopMove(ball({ side: -1.2, dives: true }))).toBe(f.STOP_LEFT);
});

test('a dropped ball: the flight goes on, a standing man grabs after it', () => {
  expect(dropMove(f.FLY_LEFT)).toEqual({
    motion: f.DROPPED_DOWN_LEFT,
    goesOn: true,
  });
  expect(dropMove(DIVE_RIGHT).goesOn).toBe(false);
  expect(dropMove(CATCH)).toEqual({ motion: f.DROPPED, goesOn: false });
  expect(dropMove(undefined).motion).toBe(f.DROPPED);
  expect(soft(f.DROPPED)).toBe(true);
  expect(soft(f.FLY_LEFT)).toBe(false);
});

test('nobody turns round while he flies or lies', () => {
  const at = landsAt(f.FLY_RIGHT)!;
  expect(lies(f.FLY_RIGHT, 0.05)).toBe(false);
  expect(lies(f.FLY_RIGHT, at)).toBe(true);
  expect(lies(f.FLY_RIGHT, at + 1)).toBe(false);
  expect(lies(CATCH, 0.3)).toBe(false);
});

test('the bails fly after the take only when he breaks the wicket by hand', () => {
  expect(breaksAfter(f.TAKE_AND_BREAK)).toBe(f.BREAKS);
  expect(breaksAfter(CATCH)).toBe(0);
  expect(guardFor(true)).toBe(f.BAT_READY_SPIN);
  expect(guardFor(false)).toBe(f.BAT_READY_PACE);
});
