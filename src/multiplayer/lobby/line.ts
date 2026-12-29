import { lobbyServerMessage, PING, PING_MS } from './protocol';
import type { LobbyMessage, LobbyServerMessage } from './protocol';

// The line to the lobby. It comes back by itself, slowly: nobody waits for it, and
// the free plan has a number of connections for each day.

export interface LobbyEars {
  /** Open now: say who you are. */
  open: () => void;
  message: (m: LobbyServerMessage) => void;
  lost: () => void;
}
const waitMs = (tries: number) =>
  Math.min(300_000, 3000 * 2 ** tries) * (0.7 + 0.6 * Math.random());

export class LobbyLine {
  private socket: WebSocket | undefined;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private readonly beat: ReturnType<typeof setInterval>;
  private readonly urls: string[];
  private at = 0;
  private tries = 0;
  private over = false;
  private answered = true;

  constructor(
    url: string,
    private readonly ears: LobbyEars,
  ) {
    this.urls = url.split(',').map((u) => u.trim());
    this.beat = setInterval(() => this.ping(), PING_MS);
    this.open();
  }

  send(m: LobbyMessage): boolean {
    if (this.socket?.readyState !== WebSocket.OPEN) return false;
    this.socket.send(JSON.stringify(m));
    return true;
  }

  /** For good. */
  close() {
    this.over = true;
    clearInterval(this.beat);
    clearTimeout(this.timer);
    this.socket?.close();
  }

  private ping() {
    const { socket } = this;
    if (socket?.readyState !== WebSocket.OPEN) return;
    // The last one was not answered: the network is gone, the socket does not know it.
    if (!this.answered) return this.gone(socket);
    this.answered = false;
    socket.send(PING);
  }

  private open() {
    let socket: WebSocket;
    try {
      socket = new WebSocket(`${this.urls[this.at]}/lobby`);
    } catch {
      return this.close();
    }
    this.socket = socket;
    let opened = false;
    socket.onopen = () => {
      opened = true;
      this.answered = true;
      this.ears.open();
    };
    socket.onmessage = (e: MessageEvent<unknown>) => {
      if (socket !== this.socket) return;
      this.answered = true;
      const m = read(e.data);
      if (!m) return;
      this.tries = 0;
      this.ears.message(m);
    };
    socket.onclose = () => {
      if (!opened) this.at = (this.at + 1) % this.urls.length;
      this.gone(socket);
    };
  }

  private gone(socket: WebSocket) {
    if (socket !== this.socket || this.over) return;
    this.socket = undefined;
    socket.close();
    this.ears.lost();
    this.timer = setTimeout(() => this.open(), waitMs(this.tries));
    this.tries += 1;
  }
}

function read(data: unknown): LobbyServerMessage | undefined {
  try {
    return lobbyServerMessage.safeParse(JSON.parse(String(data))).data;
  } catch {
    return undefined;
  }
}
