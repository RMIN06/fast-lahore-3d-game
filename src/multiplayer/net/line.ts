import { AWAY_MS, REFUSALS, serverMessage } from '../protocol';
import type { ClientMessage, ServerMessage } from '../protocol';
import { LINE_NAME } from '../protocol';
import { pass } from '../../account/store';

// One line to the room server that comes back by itself after a loss.

type Hello = Extract<ClientMessage, { t: 'create' | 'join' }>;

export interface LineEars {
  message: (m: ServerMessage) => void;
  /** First byte: the speaker (speakerByte). */
  voice: (packet: Uint8Array) => void;
  /** The connection is gone; it is being made again. */
  lost: () => void;
  /** It is over for good, and why in words for the player. */
  ended: (problem?: string) => void;
}

const NO_ANSWER = 'The rooms cannot be reached. Try again later.';
const TWICE = 'This room is open in another tab.';
const GONE = 'The connection was lost for too long.';
/** A server that is there answers sooner. */
const ANSWER_MS = 10_000;
/**
 * On the way back: a try that hangs since the net was gone must not hold up the next.
 * Every second try has the longer time, or a slow net would never get back in.
 */
const ANSWER_AGAIN_MS = 5000;
/**
 * A web socket says nothing when only the way behind the router is cut: it waits for
 * minutes. So after a silence the server is asked whether it can be reached, again
 * after a while as long as it is silent, and one that does not answer is lost.
 */
const SILENT_MS = 8000,
  ASK_AGAIN_MS = 30_000,
  ASKED_MS = 5000,
  WATCH_MS = 1000;
/** A first connection that is cut is tried again: so often, and not after this. */
const FIRST_RETRIES = 3;
const FIRST_MS = 15_000;
/** Soon back in the room when the net is there again; not all friends in the same moment. */
const waitMs = (tries: number) =>
  Math.min(3000, 500 * 2 ** tries) * (0.85 + 0.15 * Math.random());

export class RoomLine {
  private socket?: WebSocket | undefined;
  private timer?: ReturnType<typeof setTimeout> | undefined;
  private lostAt?: number | undefined;
  private tries = 0;
  private readonly began = Date.now();
  private readonly urls: string[];
  /** The address in use: the next one when this one does not open. */
  private at = 0;
  /** Welcomed once: from then on a loss is repaired. */
  private inside = false;
  private over = false;
  private heardAt = 0;
  private askedAt = 0;
  private watch?: ReturnType<typeof setInterval> | undefined;

  constructor(
    /** Ways to the same server, with commas between them (docs/MULTIPLAYER.md). */
    url: string,
    /** After the welcome it becomes the way back to the own place. */
    private hello: Hello,
    private readonly ears: LineEars,
  ) {
    this.urls = url.split(',');
    // A dead network closes a socket only after minutes.
    globalThis.addEventListener?.('offline', this.offline);
    globalThis.addEventListener?.('online', this.online);
    this.watch = setInterval(this.listen, WATCH_MS);
    this.open();
  }

  /** False when it cannot be sent now. */
  send(m: ClientMessage): boolean {
    if (!this.ready()) return false;
    this.socket!.send(JSON.stringify(m));
    return true;
  }

  sendBytes(sound: Uint8Array<ArrayBuffer>) {
    if (this.ready()) this.socket!.send(sound);
  }

  /** Bytes that wait to go out. */
  waiting = () => this.socket?.bufferedAmount ?? 0;

  close() {
    this.send({ t: 'leave' });
    this.stop();
  }

  private ready = () =>
    this.inside &&
    this.lostAt === undefined &&
    this.socket?.readyState === WebSocket.OPEN;

  private open() {
    const { hello } = this;
    clearTimeout(this.timer);
    let socket: WebSocket;
    const login = pass();
    try {
      socket = new WebSocket(
        `${this.urls[this.at]}/${hello.t === 'create' ? 'new' : `room/${hello.code}`}`,
        login ? [LINE_NAME, login] : [],
      );
    } catch {
      return this.end(NO_ANSWER);
    }
    this.socket = socket;
    socket.binaryType = 'arraybuffer';
    const failed = () => {
      if (socket === this.socket && !opened)
        this.at = (this.at + 1) % this.urls.length;
      this.failed(socket);
    };
    this.timer = setTimeout(
      failed,
      this.inside && this.tries % 2 === 0 ? ANSWER_AGAIN_MS : ANSWER_MS,
    );
    let opened = false;
    socket.onopen = () => {
      opened = true;
      socket.send(JSON.stringify(hello));
    };
    socket.onmessage = (e: MessageEvent<unknown>) => {
      if (socket === this.socket) this.hear(e.data);
    };
    socket.onclose = (e) => {
      // Coming back would throw the other tab out, and so on without end.
      if (socket === this.socket && e.reason === 'replaced') this.end(TWICE);
      else failed();
    };
  }

  private hear(data: unknown) {
    this.heardAt = Date.now();
    if (data instanceof ArrayBuffer) {
      if (data.byteLength > 1) this.ears.voice(new Uint8Array(data));
      return;
    }
    const m = read(data);
    if (!m) return;
    if (m.t === 'welcome') {
      clearTimeout(this.timer);
      this.inside = true;
      this.lostAt = undefined;
      this.tries = 0;
      const { v, name, look } = this.hello;
      this.hello = { t: 'join', v, name, look, code: m.code, token: m.token };
    }
    if (m.t === 'refused' && m.end) return this.end(REFUSALS[m.why]);
    this.ears.message(m);
  }

  private failed(socket: WebSocket) {
    if (socket !== this.socket || this.over) return;
    this.drop();
    if (!this.inside) {
      if (this.tries >= FIRST_RETRIES || Date.now() - this.began >= FIRST_MS)
        return this.end(NO_ANSWER);
    } else {
      if (this.lostAt === undefined) {
        this.lostAt = Date.now();
        this.ears.lost();
      }
      if (Date.now() - this.lostAt >= AWAY_MS) return this.end(GONE);
    }
    this.timer = setTimeout(() => this.open(), waitMs(this.tries));
    this.tries += 1;
  }

  /** Nothing was heard for a while: is the way to the server still there? */
  private readonly listen = () => {
    const now = Date.now();
    if (!this.ready() || now - this.heardAt < SILENT_MS) return;
    if (now - this.askedAt < ASK_AGAIN_MS) return;
    const { socket } = this;
    this.askedAt = now;
    const gone = () => {
      // Something came meanwhile, or it is another line by now.
      if (socket !== this.socket || this.heardAt >= now || !this.ready())
        return;
      this.failed(socket!);
    };
    this.ask().then((there) => {
      if (there) return;
      // One word may be lost: only two in a row mean something.
      this.ask().then((still) => {
        if (!still) gone();
      }, gone);
    }, gone);
  };
  /** Any answer will do, also that there is no such page. */
  private async ask(): Promise<boolean> {
    if (typeof fetch !== 'function') return true;
    const stop = new AbortController();
    const timer = setTimeout(() => stop.abort(), ASKED_MS);
    try {
      await fetch(this.urls[this.at]!.replace(/^ws/, 'http'), {
        mode: 'no-cors',
        cache: 'no-store',
        credentials: 'omit',
        signal: stop.signal,
      });
      return true;
    } catch {
      return false;
    } finally {
      clearTimeout(timer);
    }
  }

  private offline = () => {
    if (this.socket) this.failed(this.socket);
  };
  private online = () => {
    if (this.lostAt !== undefined && !this.over) {
      this.drop();
      this.open();
    }
  };

  private drop() {
    const old = this.socket;
    this.socket = undefined;
    clearTimeout(this.timer);
    old?.close();
  }

  /** For the store too: the room let the player go. */
  end(problem?: string) {
    if (this.over) return;
    this.stop();
    this.ears.ended(problem);
  }

  private stop() {
    this.over = true;
    clearInterval(this.watch);
    this.drop();
    globalThis.removeEventListener?.('offline', this.offline);
    globalThis.removeEventListener?.('online', this.online);
  }
}

function read(data: unknown): ServerMessage | undefined {
  try {
    return serverMessage.safeParse(JSON.parse(String(data))).data;
  } catch {
    return undefined;
  }
}
