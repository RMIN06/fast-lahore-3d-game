import { describe, expect, it, vi } from 'vitest';

// Not the real Cloudflare: only whether the thin layer lets the right ones in, and
// wakes up with what it knew.
vi.mock('cloudflare:workers', () => ({
  DurableObject: class {
    constructor(
      readonly ctx: unknown,
      readonly env: unknown,
    ) {}
  },
}));
const { default: worker, CampusLobby } = await import('./lobby-worker');

const GAME = 'https://fast-lahore-3d-game.vercel.app';
const ask = async (
  path: string,
  headers: Record<string, string>,
  open = 'on',
) => {
  const fetch = vi.fn(() => Promise.resolve(new Response('in')));
  const LOBBY = { idFromName: (name: string) => name, get: () => ({ fetch }) };
  const answer = await worker.fetch(
    new Request(`https://lobby.example${path}`, { headers }),
    { LOBBY, ALLOWED_ORIGINS: GAME, OPEN: open },
  );
  return [answer.status, fetch.mock.calls.length];
};

describe('the door of the lobby', () => {
  it('is open for the game only, and can be closed', async () => {
    const good = { Origin: GAME, Upgrade: 'websocket' };
    expect(await ask('/lobby', good)).toEqual([200, 1]);
    expect(await ask('/lobby', good, 'off')).toEqual([503, 0]);
    expect(await ask('/', {})).toEqual([200, 0]);
    expect(await ask('/room/KBCDF', good)).toEqual([404, 0]);
    expect(await ask('/lobby', { Origin: GAME })).toEqual([426, 0]);
    expect(await ask('/lobby', { Upgrade: 'websocket' })).toEqual([403, 0]);
    expect(
      await ask('/lobby', { ...good, Origin: 'https://other.example' }),
    ).toEqual([403, 0]);
  });
  it('knows its people again after a sleep', async () => {
    vi.stubGlobal('WebSocketRequestResponsePair', class {});
    let note: unknown = {
      from: 'x',
      since: Date.now(),
      here: true,
      id: '0123456789abcdef',
      name: 'Ayesha',
      entered: Date.now() - 60_000,
      lines: [],
      reports: [],
    };
    const heard: string[] = [];
    const socket = {
      send: (data: string | Uint8Array) => void heard.push(String(data)),
      close: vi.fn(),
      serializeAttachment: (value: unknown) => (note = value),
      deserializeAttachment: () => note,
    };
    const kept = new Map<string, unknown>();
    let ready: Promise<unknown> | undefined;
    const lobby = new CampusLobby(
      {
        storage: {
          list: () => Promise.resolve(new Map(kept)),
          put: (k: string, v: unknown) => Promise.resolve(void kept.set(k, v)),
        },
        getWebSockets: () => [socket],
        setWebSocketAutoResponse: vi.fn(),
        getWebSocketAutoResponseTimestamp: () => null,
        blockConcurrencyWhile: (work: () => Promise<unknown>) =>
          (ready = work()),
      } as never,
      {} as never,
    );
    await ready;
    lobby.webSocketMessage(socket, '{"t":"say","text":"Salam"}');
    expect(heard.join()).toContain('Salam');
    expect(JSON.stringify(note)).toContain('Salam');
    expect([...kept.keys()]).toEqual(['lobby:salt']);
    vi.unstubAllGlobals();
  });
});
