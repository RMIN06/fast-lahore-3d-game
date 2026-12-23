// The weather over the campus right now, for every player (docs/DECISIONS.md, "Real weather").
// The game asks this address instead of the weather service, so the service
// never sees a player. Vercel keeps the answer for a quarter of an hour, which
// is also how often the service has something new.

const SOURCE = 'https://api.open-meteo.com/v1/forecast';
/** The campus, always the same: nobody's own position is ever used. */
const CAMPUS = { latitude: '31.48', longitude: '74.30' };
const FIELDS = [
  'temperature_2m',
  'weather_code',
  'cloud_cover',
  'visibility',
  'precipitation',
  'wind_speed_10m',
  'wind_direction_10m',
];

const answer = (body: unknown, status: number, cache: string) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': cache },
  });

/** Good news of the last minutes, kept while this server runs. */
let last: { current: unknown; at: number } | undefined;
const KEEP_MS = 10 * 60_000,
  OLDEST_MS = 2 * 3600_000;

const good = (current: unknown) =>
  answer(
    current,
    200,
    'public, max-age=300, s-maxage=900, stale-while-revalidate=1800',
  );

export async function GET(request: Request): Promise<Response> {
  // Every other spelling of the address would be asked for and kept separately.
  if (new URL(request.url, 'https://campus.invalid').search)
    return answer({ error: 'not found' }, 404, 'public, s-maxage=86400');
  if (last && Date.now() - last.at < KEEP_MS) return good(last.current);
  try {
    const query = new URLSearchParams({
      ...CAMPUS,
      current: FIELDS.join(','),
      wind_speed_unit: 'ms',
      timeformat: 'unixtime',
    });
    const reply = await fetch(`${SOURCE}?${query}`, {
      signal: AbortSignal.timeout(6000),
    });
    if (!reply.ok) throw new Error(`weather service: ${reply.status}`);
    const { current } = (await reply.json()) as { current?: unknown };
    if (!current) throw new Error('weather service: no current values');
    last = { current, at: Date.now() };
    return good(current);
  } catch {
    if (last && Date.now() - last.at < OLDEST_MS)
      return answer(last.current, 200, 'public, s-maxage=120');
    // The game then shows the usual weather of the season. Not a 503: Vercel
    // does not keep those, so every player would ask the silent service again.
    return answer({ error: 'no weather' }, 200, 'public, s-maxage=120');
  }
}
