import { afterEach, beforeEach, expect, test, vi } from 'vitest';

// The one small server function (api/weather.ts), with a pretended weather service.

const current = { time: 1_798_178_400, temperature_2m: 9.2, weather_code: 45 };
const service = vi.fn();
const ask = async (address = '/api/weather') => {
  const { GET } = await import('../../api/weather');
  return GET(new Request(`https://game.test${address}`));
};

beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers({ now: Date.UTC(2026, 11, 25, 6) });
  vi.stubGlobal('fetch', service);
  service.mockReset();
  service.mockImplementation(async () => Response.json({ current }));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

test('hands on the weather and lets it be kept for a quarter of an hour', async () => {
  const reply = await ask();
  expect(reply.status).toBe(200);
  expect(await reply.json()).toEqual(current);
  expect(reply.headers.get('cache-control')).toContain('s-maxage=900');
});

test('a made-up address never reaches the weather service', async () => {
  expect((await ask('/api/weather?x=1')).status).toBe(404);
  expect(service).not.toHaveBeenCalled();
});

test('many players at once are one question to the service', async () => {
  await ask();
  await ask();
  expect(service).toHaveBeenCalledTimes(1);
});

test('when the service is silent the last news is used, later none', async () => {
  await ask();
  service.mockImplementation(async () => new Response('', { status: 500 }));
  vi.advanceTimersByTime(30 * 60_000);
  expect(await (await ask()).json()).toEqual(current);
  vi.advanceTimersByTime(3 * 3600_000);
  const reply = await ask();
  // 200, because Vercel keeps no 503 and would ask again for every player.
  expect(reply.status).toBe(200);
  expect(await reply.json()).toEqual({ error: 'no weather' });
  expect(reply.headers.get('cache-control')).toContain('s-maxage=120');
});
