import { DurableObject } from 'cloudflare:workers';
import type {
  ObjectNamespace,
  ObjectState,
  RoomSocket,
} from 'cloudflare:workers';
import { codeSchema, LINE_NAME } from '../protocol';
import type { Who } from '../protocol';
import { Hub, anyLetter } from './hub';
import type { Line, Note } from './hub';
import type { RoomData } from './room';

// The thin layer between Cloudflare and the rooms (hub.ts).

interface Env {
  HUBS: ObjectNamespace;
  /** Addresses of the game, with commas between them. */
  ALLOWED_ORIGINS: string;
  /** The accounts (src/account/server). Not there: nobody is asked who he is. */
  PLAYERS?: {
    who: (session: string) => Promise<Exclude<Who, undefined>>;
    report: (guest: string, by: string) => Promise<boolean>;
  };
  /** 'on': nobody gets in without a login. Only after the game itself asks for one. */
  LOGIN?: string;
}

/** Set by this program only, never by a page. */
const WHO = 'X-Who';
async function whoIs(request: Request, env: Env): Promise<Who> {
  const [, pass] = (request.headers.get('Sec-WebSocket-Protocol') ?? '').split(
    /,\s*/,
  );
  const unknown = env.LOGIN === 'on' ? 'login' : undefined;
  if (!env.PLAYERS || !pass) return unknown;
  try {
    const who = await env.PLAYERS.who(pass);
    return who === 'login' ? unknown : who;
  } catch {
    // The rooms go on when the accounts are down.
    return undefined;
  }
}

const LOCAL = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;

/**
 * Only pages of the game may use the rooms. A program that is not a browser can
 * write any origin it likes; the limits in hub.ts are for those.
 */
function allowed(request: Request, env: Env): boolean {
  const origin = request.headers.get('Origin');
  // On the internet the address of the server is never this computer.
  if (LOCAL.test(new URL(request.url).origin))
    return origin === null || LOCAL.test(origin);
  return origin !== null && env.ALLOWED_ORIGINS.split(',').includes(origin);
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const { pathname } = new URL(request.url);
    // The game asks here whether the way to the server is free (net/line.ts).
    if (pathname === '/') return new Response('Rooms of the campus game');
    const code = codeSchema.safeParse(pathname.replace('/room/', ''));
    if (pathname !== '/new' && !code.success)
      return new Response('Not found', { status: 404 });
    if (!allowed(request, env))
      return new Response('Not allowed', { status: 403 });
    if (request.headers.get('Upgrade') !== 'websocket')
      return new Response('Only for the game', { status: 426 });
    const letter = code.success ? code.data[0]! : anyLetter();
    const hub = env.HUBS.get(env.HUBS.idFromName(letter), {
      locationHint: 'apac',
    });
    const inner = new Request(`https://hub/${letter}`, request);
    inner.headers.set(WHO, (await whoIs(request, env)) ?? '');
    return hub.fetch(inner);
  },
};

const ROOM = 'room:';

export class RoomHub extends DurableObject<Env> {
  private readonly lines = new Map<RoomSocket, Line>();
  private alarmAt = Infinity;
  private readonly hub = new Hub(
    (code, data) => {
      void (data
        ? this.ctx.storage.put(ROOM + code, data)
        : this.ctx.storage.delete(ROOM + code));
    },
    Date.now,
    (guest, by) => {
      const said = this.env.PLAYERS?.report(guest, by).then((banned) => {
        if (banned) this.hub.ban(guest);
      });
      if (said) this.ctx.waitUntil(said.catch(() => undefined));
    },
  );

  constructor(ctx: ObjectState, env: Env) {
    super(ctx, env);
    void ctx.blockConcurrencyWhile(async () => {
      const rooms = await ctx.storage.list<RoomData>({ prefix: ROOM });
      this.hub.restore(
        [...rooms.values()],
        ctx
          .getWebSockets()
          .map((s) => [this.lineOf(s), s.deserializeAttachment() as Note]),
      );
      await this.arm();
    });
  }

  async fetch(request: Request): Promise<Response> {
    const { 0: outside, 1: inside } = new WebSocketPair();
    this.ctx.acceptWebSocket(inside);
    this.hub.open(
      this.lineOf(inside),
      new URL(request.url).pathname.slice(1),
      (request.headers.get(WHO) || undefined) as Who,
    );
    await this.arm();
    return new Response(null, {
      status: 101,
      webSocket: outside,
      // A browser closes the line when its word is not answered.
      ...(request.headers.has('Sec-WebSocket-Protocol') && {
        headers: { 'Sec-WebSocket-Protocol': LINE_NAME },
      }),
    } as ResponseInit);
  }

  async webSocketMessage(socket: RoomSocket, data: string | ArrayBuffer) {
    this.hub.message(
      this.lineOf(socket),
      typeof data === 'string' ? data : new Uint8Array(data),
    );
    await this.arm();
  }

  async webSocketClose(socket: RoomSocket) {
    this.hub.closed(this.lineOf(socket));
    this.lines.delete(socket);
    await this.arm();
  }

  webSocketError(socket: RoomSocket) {
    return this.webSocketClose(socket);
  }

  async alarm() {
    this.alarmAt = Infinity;
    this.hub.tick();
    await this.arm();
  }

  /** One alarm for all deadlines. One that rings too early only sets the next. */
  private async arm() {
    const next = this.hub.next();
    if (next >= this.alarmAt) return;
    this.alarmAt = next;
    await this.ctx.storage.setAlarm(next);
  }

  private lineOf(socket: RoomSocket): Line {
    const known = this.lines.get(socket);
    if (known) return known;
    // A socket may close between two messages: that is reported on its own.
    const safely = (work: () => void) => {
      try {
        work();
      } catch {
        // Closed already.
      }
    };
    const line: Line = {
      send: (data) => safely(() => socket.send(data)),
      close: (code, why) => safely(() => socket.close(code, why)),
      keep: (note) => safely(() => socket.serializeAttachment(note)),
    };
    this.lines.set(socket, line);
    return line;
  }
}
