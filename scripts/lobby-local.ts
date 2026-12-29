// The lobby on this computer without wrangler: npx tsx scripts/lobby-local.ts [port]
// The same rules (src/multiplayer/server/lobby.ts); nothing is stored. For trying it
// alone: VITE_LOBBY_URL=ws://127.0.0.1:8788 npm run dev (docs/LOBBY.md).
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { PING, PONG } from '../src/multiplayer/lobby/protocol';
import { Lobby } from '../src/multiplayer/server/lobby';
import type { LobbySocket } from '../src/multiplayer/server/lobby';

interface Socket {
  readyState: number;
  send: (data: string) => void;
  close: (code: number, why: string) => void;
  on(what: 'message', fn: (data: Buffer, binary: boolean) => void): void;
  on(what: 'close' | 'error', fn: () => void): void;
}
interface Server {
  on(what: 'connection', fn: (s: Socket) => void): void;
}
// The WebSocket server that Playwright brings along, as in rooms-local.ts.
const { wsServer } = createRequire(import.meta.url)(
  'playwright-core/lib/utilsBundle',
) as { wsServer: new (o: object) => Server };

const port = Number(process.argv[2] ?? 8788);
const lobby = new Lobby(() => undefined);
const http = createServer((_, answer) => answer.writeHead(404).end());
new wsServer({ server: http, path: '/lobby' }).on('connection', (socket) => {
  let sign = Date.now();
  const line: LobbySocket = {
    send: (data) => {
      if (socket.readyState === 1) socket.send(data);
    },
    close: (code, why) => socket.close(code, why),
    keep: () => undefined,
    sign: () => sign,
  };
  lobby.open(line, 'here');
  socket.on('message', (data, binary) => {
    const text = data.toString();
    if (text === PING) {
      sign = Date.now();
      socket.send(PONG);
    } else if (!binary) lobby.message(line, text);
  });
  socket.on('close', () => lobby.closed(line));
  socket.on('error', () => undefined);
});
http.listen(port, '127.0.0.1', () => console.log(`Lobby on port ${port}`));
