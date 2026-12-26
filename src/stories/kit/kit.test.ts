import { readdirSync, readFileSync } from 'node:fs';
import { stripNotes } from '../../../scripts/strip-notes';
import { afterEach, describe, expect, test } from 'vitest';
import { gameClock, heldTime, useClockStore } from '../../state/clock-store';
import {
  heldWeather,
  weatherLook,
  weatherNow,
} from '../../state/weather-store';
import { lahoreTime } from '../../systems/time';
import { WEATHERS } from '../../systems/weather';
import { MINIGAMES } from '../../minigames/registry';
import { offerHere, storyOffers } from '../offers';
import { clearNear, groundAt, isClear, isPrayerPlace } from './ground';
import { spotOf } from './places';
import { placeSchema } from './schema';
import type { PlaceRef } from './schema';
import { momentOf, StoryTime } from './time';

const state = () => ({
  now: gameClock.now,
  live: gameClock.live,
  day: gameClock.day,
  minutes: gameClock.minutes,
  speed: gameClock.speed,
  paused: gameClock.paused,
  look: { ...weatherLook },
  weather: { ...weatherNow() },
});

describe('the hour of a story', () => {
  const time = new StoryTime();
  afterEach(() => time.release());

  test('finds the nearest day with that weekday and hour', () => {
    for (let k = 0; k < 40; k += 1) {
      const now = Date.UTC(2026, 11, 20) + k * 7_777_777;
      const then = momentOf(now, k % 7, (k * 97) % 1440);
      const t = lahoreTime(then);
      expect(t.day).toBe(k % 7);
      expect(Math.floor(t.minutes)).toBe((k * 97) % 1440);
      expect(Math.abs(then - now)).toBeLessThan(4.1 * 86_400_000);
    }
  });

  test.each([
    ['a fast day at double speed', false, 2, false],
    ['a stopped fast day', false, 1, true],
    ['Lahore time', true, 1, false],
  ] as const)('%s comes back exactly', (_name, live, speed, paused) => {
    gameClock.setLive(live);
    if (!live) {
      gameClock.setDay(1);
      gameClock.setTime(615.25);
    }
    gameClock.setSpeed(speed);
    gameClock.paused = paused;
    const before = state();
    time.hold(4, 17 * 60 + 5, WEATHERS.rain);
    expect(gameClock.day).toBe(4);
    expect(Math.floor(gameClock.minutes)).toBe(1025);
    expect(weatherNow().rain).toBe(WEATHERS.rain.rain);
    // A save written now keeps the player's own hour.
    expect(heldTime.current).toMatchObject({ day: before.day });
    for (let i = 0; i < 100; i += 1) {
      time.tick(0.5);
      gameClock.advance(0.5);
    }
    time.hold(2, 9 * 60); // the next scene
    expect(gameClock.day).toBe(2);
    time.release();
    const after = state();
    if (live) {
      // Real time goes on by itself.
      expect(after.minutes).toBeCloseTo(before.minutes, 0);
      after.minutes = before.minutes;
    }
    expect(after).toEqual(before);
    expect(heldTime.current).toBeUndefined();
    expect(heldWeather.current).toBeUndefined();
  });

  test('a clock chosen during a story waits for its end, and stays', () => {
    const { setLive } = useClockStore.getState();
    for (const live of [true, false]) {
      gameClock.setLive(!live);
      time.hold(3, 20 * 60);
      setLive(live);
      // The story keeps its hour and its pace.
      expect(Math.floor(gameClock.minutes)).toBe(20 * 60);
      expect(gameClock.live).toBe(true);
      time.hold(4, 9 * 60);
      time.release();
      expect(gameClock.live).toBe(live);
      expect(gameClock.paused).toBe(false);
    }
  });
});

describe('places and offers', () => {
  test('a free point is free, and keeps its distance', () => {
    const at = spotOf({ label: 'lawn', area: 'lawns-central' }).position;
    const p = clearNear(at, { from: 1.5, to: 5 })!;
    expect(isClear(p, 0.3)).toBe(true);
    expect(Math.hypot(p[0] - at[0], p[2] - at[2])).toBeGreaterThan(1.4);
    expect(p[1]).toBeCloseTo(groundAt(p[0], p[2], at[1]));
  });

  test('no text gets lost in the build, which empties notes', () => {
    for (const file of readdirSync('data/stories')) {
      const text = readFileSync(`data/stories/${file}`, 'utf8');
      expect(JSON.parse(stripNotes(text)), file).toEqual(JSON.parse(text));
    }
  });

  test('no story takes place where people pray', () => {
    // Every place in every story's data, whatever its shape.
    const found: PlaceRef[] = [];
    const walk = (x: unknown): void => {
      if (!x || typeof x !== 'object') return;
      const read = placeSchema.safeParse(x);
      if (read.success) found.push(read.data);
      else Object.values(x).forEach(walk);
    };
    Object.values(
      import.meta.glob<{ default: unknown }>('../../../data/stories/*.json', {
        eager: true,
      }),
    ).forEach((m) => walk(m.default));
    // The remade stories name rooms by their id: fewer places than before, so
    // the ids are looked for in all data and code of the stories.
    expect(found.length).toBeGreaterThan(5);
    const files = ['data/stories', 'src/stories'].flatMap((dir) =>
      readdirSync(dir, { recursive: true, encoding: 'utf8' })
        .filter((f) => /\.(json|tsx?)$/.test(f) && !/\.test\./.test(f))
        .map((f) => `${dir}/${f}`),
    );
    expect(files.length).toBeGreaterThan(20);
    for (const f of files)
      expect(readFileSync(f, 'utf8'), f).not.toMatch(
        /[A-Z]-\w+-\w*(PRAYER|WASH|MASJID)/,
      );
    for (const ref of found) {
      expect(ref.space ?? '').not.toMatch(/PRAYER|WASH|MASJID/);
      const [x, , z] = spotOf(ref).position;
      expect(isPrayerPlace(x, z, 2), JSON.stringify(ref)).toBe(false);
    }
  });

  test('every offer names a real story, mode and place', () => {
    for (const o of storyOffers()) {
      expect(MINIGAMES[o.game].modes.map((m) => m.id)).toContain(o.mode);
      const { position } = spotOf(o.at);
      const here = {
        spaceId: o.at.space,
        buildingId: o.at.space ? 'X' : undefined,
        position,
        day: o.days[0]!,
        minutes: 15 * 60,
      };
      expect(offerHere(here)?.game, o.game).toBe(o.game);
      expect(offerHere({ ...here, minutes: 3 * 60 })).toBeUndefined();
    }
  });
});
