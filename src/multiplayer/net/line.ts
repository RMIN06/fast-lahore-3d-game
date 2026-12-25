import { AWAY_MS, REFUSALS, serverMessage } from '../protocol';
import type { ClientMessage, ServerMessage } from '../protocol';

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
/** A first connection that is cut is tried again: so often, and not after this. */
const FIRST_RETRIES = 3;
const FIRST_MS = 15_000;
const waitMs = (tries: number) => Math.min(8000, 500 * 2 ** tries);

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
    try {
      socket = new WebSocket(
        `${this.urls[this.at]}/${hello.t === 'create' ? 'new' : `room/${hello.code}`}`,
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
    this.timer = setTimeout(failed, ANSWER_MS);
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
