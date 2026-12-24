import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { useClockStore } from './clock-store';
import {
  advanceWeather,
  followWeather,
  useWeatherStore,
  weatherAtOnce,
  weatherLook,
} from './weather-store';

const news = (at = Date.now()) => ({
  time: Math.floor(at / 1000),
  temperature_2m: 14,
  weather_code: 3,
  cloud_cover: 90,
  visibility: 9000,
  precipitation: 0,
  wind_speed_10m: 2,
  wind_direction_10m: 90,
});
const reply = (body: unknown) => new Response(JSON.stringify(body));

let stop: () => void = () => undefined;
beforeEach(() => {
  vi.useFakeTimers({ now: Date.UTC(2026, 11, 23, 8) });
  useClockStore.setState({ live: true });
  useWeatherStore.setState({ report: undefined, picked: 'fair' });
});
afterEach(() => {
  stop();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  useClockStore.setState({ live: false });
});

test('an answer without weather keeps the old report while it is fresh', async () => {
  const ask = vi.fn(() => Promise.resolve(reply(news())));
  vi.stubGlobal('fetch', ask);
  stop = followWeather();
  await vi.advanceTimersByTimeAsync(10);
  const { report } = useWeatherStore.getState();
  expect(report).toBeDefined();
  expect(ask.mock.calls[0]).toEqual([
    '/api/weather',
    { signal: expect.any(AbortSignal) as AbortSignal },
  ]);
  ask.mockImplementation(() => Promise.resolve(reply({ error: 'no weather' })));
  await vi.advanceTimersByTimeAsync(16 * 60_000);
  expect(ask).toHaveBeenCalledTimes(2);
  expect(useWeatherStore.getState().report).toBe(report);
  // Sooner again after a failure; an old report goes in the end.
  await vi.advanceTimersByTimeAsync(4 * 60_000);
  expect(ask).toHaveBeenCalledTimes(3);
  await vi.advanceTimersByTimeAsync(3 * 3600_000);
  expect(useWeatherStore.getState().report).toBeUndefined();
});

test('switching the clock while a request runs leaves one timer', async () => {
  const waiting: ((r: Response) => void)[] = [];
  const ask = vi.fn(() => new Promise<Response>((done) => waiting.push(done)));
  vi.stubGlobal('fetch', ask);
  stop = followWeather();
  for (let i = 0; i < 4; i += 1) {
    useClockStore.setState({ live: false });
    useClockStore.setState({ live: true });
  }
  expect(ask).toHaveBeenCalledTimes(5);
  waiting.forEach((done) => {
    done(reply(news()));
  });
  await vi.advanceTimersByTimeAsync(10);
  await vi.advanceTimersByTimeAsync(15 * 60_000);
  expect(ask).toHaveBeenCalledTimes(6);
});

test('the first picture has the real weather even when the news came behind the title page', () => {
  useClockStore.setState({ live: false });
  advanceWeather(0.016); // one hidden frame, before there is any news
  useWeatherStore.setState({ picked: 'rain' });
  advanceWeather(0.016);
  const { rain, wet } = weatherLook;
  weatherAtOnce();
  advanceWeather(0.016);
  expect(weatherLook.rain).toBeGreaterThan(rain + 0.2);
  expect(weatherLook.wet).toBeGreaterThan(wet + 0.4);
  // From then on it changes slowly again.
  const before = weatherLook.rain;
  useWeatherStore.setState({ picked: 'fair' });
  advanceWeather(0.016);
  expect(weatherLook.rain).toBeGreaterThan(before * 0.9);
});
