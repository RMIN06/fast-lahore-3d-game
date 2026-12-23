import { expect, test } from 'vitest';
import campusJson from '../../data/campus.json';
import { loadCampus } from '../world/campus-loader';
import {
  GameClock,
  MINUTES_PER_DAY,
  REAL_SECONDS_PER_GAME_DAY,
  formatTime,
  isGateHeld,
  isGateOpen,
  lahoreTime,
  parseTime,
  season,
  sunAt,
  sunTimes,
} from './time';

const campus = loadCampus(campusJson, { mode: 'site-plan' }).campus;

test('a full day takes exactly 24 real minutes at ×1', () => {
  expect(REAL_SECONDS_PER_GAME_DAY).toBe(24 * 60);
  const clock = new GameClock();
  const start = clock.minutes;
  for (let i = 0; i < 24 * 60 * 10; i += 1) clock.advance(0.1); // 24 min in 0.1 s ticks
  expect(clock.day).toBe(1);
  expect(clock.minutes).toBeCloseTo(start, 3);
});

test('new players start Monday 08:30', () => {
  expect(new GameClock().label()).toBe('Mon 08:30');
});

test('pause stops time; speeds scale it', () => {
  const clock = new GameClock();
  clock.paused = true;
  clock.advance(60);
  expect(clock.label()).toBe('Mon 08:30');
  clock.paused = false;
  clock.setSpeed(4);
  clock.advance(15); // 15 real s × 4 = 60 game minutes
  expect(clock.label()).toBe('Mon 09:30');
  clock.setSpeed(0.5);
  clock.advance(60);
  expect(clock.label()).toBe('Mon 10:00');
});

test('set time and day; weekdays roll over Sunday → Monday', () => {
  const clock = new GameClock();
  clock.setDay(6);
  clock.setTime(parseTime('23:59'));
  expect(clock.dayType).toBe('sunday');
  clock.advance(2); // 2 real seconds = 2 game minutes
  expect(clock.label()).toBe('Mon 00:01');
  expect(clock.dayType).toBe('weekday');
  clock.setDay(5);
  expect(clock.dayType).toBe('saturday');
  expect(() => clock.setDay(7)).toThrow();
  expect(() => parseTime('24:00')).toThrow();
  expect(formatTime(MINUTES_PER_DAY - 0.5)).toBe('23:59');
});

test('Masjid-side gate opens only for Friday Jummah (campus data); others stay closed', () => {
  const masjid = campus.gates.find((g) => g.id === 'G-MASJID')!;
  const gate5 = campus.gates.find((g) => g.id === 'G5')!;
  expect(isGateOpen(masjid, 4, parseTime('13:10'))).toBe(true);
  expect(isGateOpen(masjid, 4, parseTime('12:44'))).toBe(false);
  expect(isGateOpen(masjid, 4, parseTime('14:00'))).toBe(false);
  expect(isGateOpen(masjid, 3, parseTime('13:10'))).toBe(false);
  expect(isGateOpen(gate5, 4, parseTime('13:10'))).toBe(false);
});

test('the guard holds the gate for the last people, not for long and for nobody else', () => {
  const gate = campus.gates.find((g) => g.id === 'G-MASJID')!;
  const [x, z] = gate.position!;
  const held = (time: string, day = 4, at = x + 2) =>
    isGateHeld(gate, day, parseTime(time), [[at, 0, z]]);
  expect(held('14:03')).toBe(true);
  expect(held('12:40')).toBe(true);
  expect(held('14:15')).toBe(false);
  expect(held('14:03', 3)).toBe(false);
  expect(held('14:03', 4, x + 9)).toBe(false);
  expect(isGateHeld(gate, 4, parseTime('14:03'), [])).toBe(false);
});

const DAY_OF_YEAR = { spring: 80, june: 172, launch: 359 }; // 21 March, 21 June, 25 December

test('Lahore time is right wherever the player is: UTC+5 all year, also over midnight', () => {
  const at = (iso: string) => lahoreTime(Date.parse(iso));
  expect(at('2026-12-25T03:30:00Z')).toEqual({
    day: 4, // a Friday
    minutes: 8 * 60 + 30,
    dayOfYear: 359,
  });
  expect(at('2026-12-31T19:30:30Z')).toEqual({
    day: 4,
    minutes: 30.5,
    dayOfYear: 1,
  });
  // Written with another offset it is still the same moment.
  expect(at('2026-07-05T23:15:00-04:00')).toEqual({
    day: 0,
    minutes: 8 * 60 + 15,
    dayOfYear: 187,
  });
});

test('the real clock follows Lahore, stops with the game, and ends when a time is chosen', () => {
  const clock = new GameClock();
  let now = Date.parse('2026-12-25T07:00:00Z');
  clock.now = () => now;
  clock.setSpeed(4);
  clock.setLive(true);
  expect(clock.label()).toBe('Fri 12:00');
  expect(clock.speed).toBe(1);
  expect(clock.minuteSeconds).toBe(60);
  expect(season.day).toBe(DAY_OF_YEAR.launch);
  now += 90_000;
  clock.advance(0.016); // one frame: the time comes from Lahore, not from frames
  expect(clock.minutes).toBeCloseTo(12 * 60 + 1.5);
  clock.paused = true;
  now += 600_000;
  clock.advance(0.016);
  expect(clock.minutes).toBeCloseTo(12 * 60 + 1.5);
  clock.paused = false;
  clock.advance(0.016);
  expect(clock.minutes).toBeCloseTo(12 * 60 + 11.5);
  // A fast day goes on from here.
  clock.setLive(false);
  clock.advance(1);
  expect(clock.minutes).toBeCloseTo(12 * 60 + 12.5);
  expect(clock.minuteSeconds).toBe(1);
  clock.setLive(true);
  clock.setTime(600);
  expect(clock.live).toBe(false);
  season.day = DAY_OF_YEAR.spring;
});

test('sunrise and sunset are those published for Lahore, within two minutes', () => {
  // sunrisesunsettime.org (1 January, 31 March), sunrisesunset.io (30 June, 4 December).
  for (const [day, rise, set] of [
    [1, '07:03', '17:10'],
    [90, '05:54', '18:21'],
    [181, undefined, '19:12'],
    [338, undefined, '17:00'],
  ] as const) {
    const sun = sunTimes(day);
    if (rise)
      expect(Math.abs(sun.rise - parseTime(rise)), `${day}`).toBeLessThan(2);
    expect(Math.abs(sun.set - parseTime(set)), `${day}`).toBeLessThan(2);
    expect(sunAt(sun.rise, day).elevationDeg).toBeCloseTo(-0.833);
    expect(sunAt(sun.set, day).elevationDeg).toBeCloseTo(-0.833);
  }
});

test('the sun rises in the east, is due south and highest at midday, sets in the west', () => {
  for (const [day, height] of [
    [DAY_OF_YEAR.launch, 35.1],
    [DAY_OF_YEAR.june, 82],
    [DAY_OF_YEAR.spring, 58.3],
  ] as const) {
    const { rise, set } = sunTimes(day);
    expect(sunAt(rise + 60, day).direction[0]).toBeGreaterThan(0); // +X is east
    expect(sunAt(set - 60, day).direction[0]).toBeLessThan(0);
    const noon = sunAt((rise + set) / 2, day);
    expect(noon.azimuthDeg).toBeCloseTo(180);
    expect(noon.direction[2]).toBeGreaterThan(0); // +Z is south
    expect(Math.abs(noon.elevationDeg - height)).toBeLessThan(0.7);
    expect(sunAt(0, day).elevationDeg).toBeLessThan(-30);
    for (let m = 0; m < MINUTES_PER_DAY; m += 60)
      expect(Math.hypot(...sunAt(m, day).direction)).toBeCloseTo(1);
  }
  // In winter it rises south of east.
  const { rise } = sunTimes(DAY_OF_YEAR.launch);
  expect(sunAt(rise, DAY_OF_YEAR.launch).azimuthDeg).toBeGreaterThan(110);
});
