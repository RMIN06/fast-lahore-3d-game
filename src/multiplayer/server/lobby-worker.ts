import { DurableObject } from 'cloudflare:workers';
import type {
  ObjectNamespace,
  ObjectState,
  RoomSocket,
} from 'cloudflare:workers';
import { PING, PONG } from '../lobby/protocol';
import { Lobby } from './lobby';
import type { LobbyNote, LobbySocket, LobbyStore } from './lobby';

// The thin layer between Cloudflare and the lobby (lobby.ts). A program of its
// own (lobby.jsonc), beside the rooms (worker.ts), which stay as they are: it can
// be switched on and off without touching them. docs/LOBBY.md

interface Env {
  LOBBY: ObjectNamespace;
  /** Addresses of the game, with commas between them. */
  ALLOWED_ORIGINS: string;
  /** 'off': nobody gets in, and nothing wakes the lobby. */
  OPEN?: string;
}

const LOCAL = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;
/** Only pages of the game, as with the rooms. */
function allowed(request: Request, env: Env): boolean {
  const origin = request.headers.get('Origin');
  if (LOCAL.test(new URL(request.url).origin))
    return origin === null || LOCAL.test(origin);
  return origin !== null && env.ALLOWED_ORIGINS.split(',').includes(origin);
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const { pathname } = new URL(request.url);
    if (pathname === '/') return new Response('Lobby of the campus game');
    if (pathname !== '/lobby')
      return new Response('Not found', { status: 404 });
    if (!allowed(request, env))
      return new Response('Not allowed', { status: 403 });
    if (env.OPEN === 'off') return new Response('Closed', { status: 503 });
    if (request.headers.get('Upgrade') !== 'websocket')
      return new Response('Only for the game', { status: 426 });
    return env.LOBBY.get(env.LOBBY.idFromName('campus'), {
      locationHint: 'apac',
    }).fetch(request);
  },
};

/** What the lobby needs of Cloudflare beyond the rooms (cloudflare.d.ts). */
interface LobbyState extends ObjectState {
  setWebSocketAutoResponse: (pair: unknown) => void;
  getWebSocketAutoResponseTimestamp: (socket: RoomSocket) => Date | null;
}
declare const WebSocketRequestResponsePair: new (
  request: string,
  response: string,
) => unknown;

const STORE = 'lobby:store';
const SALT = 'lobby:salt';

export class CampusLobby extends DurableObject<Env> {
  private readonly sockets = new Map<RoomSocket, LobbySocket>();
  private salt = '';
  private readonly lobby = new Lobby((store) => {
    void this.ctx.storage.put(STORE, store);
  });

  constructor(ctx: ObjectState, env: Env) {
    super(ctx, env);
    // A sign of life costs nothing and does not wake the lobby.
    (ctx as LobbyState).setWebSocketAutoResponse(
      new WebSocketRequestResponsePair(PING, PONG),
    );
    void ctx.blockConcurrencyWhile(async () => {
      const kept = await ctx.storage.list<unknown>({ prefix: 'lobby:' });
      this.salt = (kept.get(SALT) as string | undefined) ?? '';
      if (!this.salt) {
        this.salt = crypto.randomUUID();
        await ctx.storage.put(SALT, this.salt);
      }
      this.lobby.restore(
        kept.get(STORE) as LobbyStore | undefined,
        ctx
          .getWebSockets()
          .map((s) => [
            this.socketOf(s),
            s.deserializeAttachment() as LobbyNote | null,
          ]),
      );
    });
  }

  async fetch(request: Request): Promise<Response> {
    const from = await this.unreadable(
      request.headers.get('CF-Connecting-IP') ?? '',
    );
    const { 0: outside, 1: inside } = new WebSocketPair();
    this.ctx.acceptWebSocket(inside);
    this.lobby.open(this.socketOf(inside), from);
    return new Response(null, {
      status: 101,
      webSocket: outside,
    } as ResponseInit);
  }

  webSocketMessage(socket: RoomSocket, data: string | ArrayBuffer) {
    if (typeof data === 'string')
      this.lobby.message(this.socketOf(socket), data);
  }

  webSocketClose(socket: RoomSocket) {
    this.lobby.closed(this.socketOf(socket));
    this.sockets.delete(socket);
  }

  webSocketError(socket: RoomSocket) {
    this.webSocketClose(socket);
  }

  /** Only to count connections of one address; the address itself is kept nowhere. */
  private async unreadable(address: string): Promise<string> {
    const bytes = new TextEncoder().encode(this.salt + address);
    const sum = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
    return [...sum.slice(0, 6)].map((b) => b.toString(16)).join('.');
  }

  private socketOf(socket: RoomSocket): LobbySocket {
    const known = this.sockets.get(socket);
    if (known) return known;
    // A socket may close between two messages: that is reported on its own.
    const safely = (work: () => void) => {
      try {
        work();
      } catch {
        // Closed already.
      }
    };
    const made: LobbySocket = {
      send: (data) => safely(() => socket.send(data)),
      close: (code, why) => safely(() => socket.close(code, why)),
      keep: (note) => safely(() => socket.serializeAttachment(note)),
      sign: () =>
        (this.ctx as LobbyState)
          .getWebSocketAutoResponseTimestamp(socket)
          ?.getTime() ?? 0,
    };
    this.sockets.set(socket, made);
    return made;
  }
}
