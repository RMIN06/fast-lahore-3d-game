import { afterEach, describe, expect, test } from 'vitest';
import { gameClock, useClockStore } from '../state/clock-store';
import { useWeatherStore, weatherNow } from '../state/weather-store';
import { skyAt } from './sky';
import { season } from './time';
import {
  FAIR,
  morningMist,
  readWeather,
  towards,
  underWeather,
  usualWeather,
  WEATHERS,
} from './weather';

const NOW = Date.UTC(2026, 11, 24, 4, 0);
/** What the service answers, as in its documentation. */
const reply = (more: object = {}) => ({
  time: NOW / 1000 - 600,
  interval: 900,
  temperature_2m: 8.6,
  weather_code: 0,
  cloud_cover: 20,
  visibility: 24140,
  precipitation: 0,
  wind_speed_10m: 2,
  wind_direction_10m: 0,
  ...more,
});

describe('reading the report', () => {
  test('a clear morning', () => {
    const w = readWeather(reply(), NOW)!;
    expect(w).toMatchObject({
      name: 'Clear sky',
      temperature: 9,
      cloud: 0.2,
      rain: 0,
      thunder: false,
    });
    // Wind from the north blows to the south.
    expect(w.wind[0]).toBeCloseTo(0);
    expect(w.wind[1]).toBeCloseTo(2);
  });

  test('fog is fog even when the model still sees far', () => {
    const w = readWeather(reply({ weather_code: 45 }), NOW)!;
    expect(w.name).toBe('Fog');
    expect(w.sight).toBeLessThan(1000);
    // Nobody has to grope through the campus.
    const thick = readWeather(
      reply({ weather_code: 45, visibility: 20 }),
      NOW,
    )!;
    expect(thick.sight).toBeGreaterThan(90);
  });

  test('rain always comes out of clouds', () => {
    const w = readWeather(reply({ weather_code: 63, cloud_cover: 10 }), NOW)!;
    expect(w.rain).toBeGreaterThan(0.4);
    expect(w.cloud).toBeGreaterThanOrEqual(0.8);
    expect(readWeather(reply({ weather_code: 95 }), NOW)!.thunder).toBe(true);
  });

  test('unknown codes, missing values, old news and nonsense', () => {
    expect(readWeather(reply({ weather_code: 73 }), NOW)!.name).toBe(
      'Heavy rain',
    );
    expect(readWeather(reply({ visibility: null }), NOW)).toBeDefined();
    expect(readWeather(reply({ time: NOW / 1000 - 5 * 3600 }), NOW)).toBe(
      undefined,
    );
    expect(readWeather({ error: 'no weather' }, NOW)).toBeUndefined();
    expect(readWeather('<!doctype html>', NOW)).toBeUndefined();
  });
});

test('weather changes little by little and arrives', () => {
  let w: typeof FAIR = FAIR;
  w = towards(w, WEATHERS.fog, 0.1);
  expect(w.sight).toBeLessThan(FAIR.sight);
  expect(w.sight).toBeGreaterThan(WEATHERS.fog.sight);
  for (let i = 0; i < 200; i += 1) w = towards(w, WEATHERS.fog, 0.1);
  expect(w.sight).toBeCloseTo(WEATHERS.fog.sight, 0);
  expect(w.cloud).toBeCloseTo(WEATHERS.fog.cloud);
});

describe('sky under the weather', () => {
  const noon = skyAt(12 * 60),
    night = skyAt(0);
  const saturation = (c: readonly number[]) => Math.max(...c) - Math.min(...c);

  test('a fine day stays as it is', () => {
    const fine = underWeather(noon, FAIR);
    expect(fine.strength).toBe(noon.strength);
    expect(fine.haze).toBe(noon.haze);
    expect(fine.zenith).toEqual(noon.zenith);
    expect(fine.fog).toBe(0);
  });

  test('under a closed cover: grey sky, soft light, hardly a shadow', () => {
    const grey = underWeather(noon, WEATHERS.cloudy);
    expect(saturation(grey.zenith)).toBeLessThan(saturation(noon.zenith) / 3);
    expect(grey.strength).toBeLessThan(noon.strength * 0.1);
    expect(grey.soft).toBe(1);
    expect(underWeather(night, WEATHERS.cloudy).stars).toBe(0);
  });

  test('fog ends the view where the report says', () => {
    const fog = underWeather(noon, WEATHERS.fog);
    // 98 % of the light is gone at that distance.
    expect(Math.exp(-fog.haze * WEATHERS.fog.sight)).toBeCloseTo(0.02, 2);
    expect(fog.fog).toBeGreaterThan(0);
  });

  test('rain is darker than a dry grey day', () => {
    const sum = (c: readonly number[]) => c.reduce((a, b) => a + b, 0);
    expect(sum(underWeather(noon, WEATHERS.storm).middle)).toBeLessThan(
      sum(underWeather(noon, WEATHERS.cloudy).middle),
    );
  });
});

describe('mist on winter mornings', () => {
  const CHRISTMAS = 359;
  const today = season.day;
  afterEach(() => {
    season.day = today;
    useClockStore.setState({ live: false });
    useWeatherStore.setState({ report: undefined, picked: 'fair' });
  });

  test('from about 6:00 to 9:30, thinner as the sun climbs, in December to February only', () => {
    for (const day of [335, CHRISTMAS, 15, 46, 59]) {
      expect(morningMist(6 * 60, day)).toBeGreaterThan(0.8);
      expect(morningMist(4 * 60, day)).toBe(0);
      expect(morningMist(9 * 60 + 50, day)).toBeLessThan(0.02);
      for (let m = 7 * 60; m < 12 * 60; m += 5)
        expect(morningMist(m + 5, day)).toBeLessThanOrEqual(
          morningMist(m, day),
        );
    }
    expect(morningMist(8 * 60 + 30, CHRISTMAS)).toBeGreaterThan(0.2);
    for (const day of [90, 172, 300, 334])
      expect(morningMist(7 * 60, day)).toBe(0);
    expect(usualWeather(13 * 60, CHRISTMAS)).toEqual(FAIR);
  });

  test('it never changes all at once', () => {
    for (let m = 0; m < 24 * 60; m += 0.25)
      expect(
        Math.abs(morningMist(m + 0.25, CHRISTMAS) - morningMist(m, CHRISTMAS)),
      ).toBeLessThan(0.01);
  });

  test('one still sees the way: soft, on the ground, under an open sky', () => {
    season.day = CHRISTMAS;
    const dawn = skyAt(7 * 60),
      mist = underWeather(dawn, usualWeather(7 * 60)),
      seen = (metres: number) => Math.exp(-mist.haze * metres);
    expect(seen(20)).toBeGreaterThan(0.7);
    expect(seen(50)).toBeGreaterThan(0.4);
    expect(seen(250)).toBeLessThan(0.1);
    expect(mist.fog).toBe(0);
    expect(mist.zenith[2]).toBeGreaterThan(mist.zenith[0]);
    // Real fog is much thicker, and mist adds nothing to it.
    expect(underWeather(dawn, WEATHERS.fog).haze).toBeGreaterThan(
      mist.haze * 2,
    );
  });

  test('the real weather alone decides when there is any, and so does a picked one', () => {
    season.day = CHRISTMAS;
    gameClock.setTime(7 * 60);
    expect(weatherNow().mist).toBe(1);
    useWeatherStore.setState({ picked: 'cloudy' });
    expect(weatherNow()).toBe(WEATHERS.cloudy);
    // On Lahore time, before the report has come and afterwards.
    useClockStore.setState({ live: true });
    expect(weatherNow().mist).toBe(1);
    const report = readWeather(reply(), NOW)!;
    useWeatherStore.setState({ report });
    expect(weatherNow()).toBe(report);
    expect(report.mist).toBe(0);
  });
});
