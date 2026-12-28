// The room server on this computer without wrangler: npx tsx scripts/rooms-local.ts [port]
// The same rules (src/multiplayer/server/hub.ts); only the thin layer of Cloudflare
// is missing, and nothing is stored. For playing and testing on one computer.
import { createServer } from 'node:http';
import type { IncomingMessage } from 'node:http';
import { createRequire } from 'node:module';
import { codeSchema } from '../src/multiplayer/protocol';
import { anyLetter, Hub } from '../src/multiplayer/server/hub';
import type { Line } from '../src/multiplayer/server/hub';

interface Socket {
  readyState: number;
  send: (data: string | Uint8Array) => void;
  close: (code: number, why: string) => void;
  on(what: 'message', fn: (data: Buffer, binary: boolean) => void): void;
  on(what: 'close' | 'error', fn: () => void): void;
}
interface Server {
  on(what: 'connection', fn: (s: Socket, r: IncomingMessage) => void): void;
}
// The WebSocket server that Playwright brings along: no library of our own for it.
const { wsServer } = createRequire(import.meta.url)(
  'playwright-core/lib/utilsBundle',
) as { wsServer: new (o: object) => Server };

const port = Number(process.argv[2] ?? 8787);
const hubs = new Map<string, Hub>();
const hubOf = (letter: string) => {
  const hub = hubs.get(letter) ?? new Hub(() => undefined);
  hubs.set(letter, hub);
  return hub;
};

const http = createServer((_, answer) => answer.writeHead(404).end());
new wsServer({ server: http }).on('connection', (socket, request) => {
  const code = codeSchema.safeParse((request.url ?? '').replace('/room/', ''));
  const letter = code.success ? code.data[0]! : anyLetter();
  const hub = hubOf(letter);
  const line: Line = {
    send: (data) => {
      if (socket.readyState === 1) socket.send(data);
    },
    close: (number, why) => socket.close(number, why),
    keep: () => undefined,
  };
  hub.open(line, letter);
  socket.on('message', (data, binary) =>
    hub.message(line, binary ? new Uint8Array(data) : data.toString()),
  );
  socket.on('close', () => hub.closed(line));
  socket.on('error', () => undefined);
});
setInterval(() => hubs.forEach((hub) => hub.tick()), 1000);
http.listen(port, '127.0.0.1', () => console.log(`Rooms on port ${port}`));
