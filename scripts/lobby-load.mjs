// Many people in the lobby at once: do all lines arrive, and how soon? (docs/LOBBY.md)
// node scripts/lobby-load.mjs [ws://127.0.0.1:8788] [150]
// Only for a server on this computer: on the internet it would use up the free day.
import assert from 'node:assert';
const base = process.argv[2] ?? 'ws://127.0.0.1:8788';
const many = Number(process.argv[3] ?? 150);
assert(
  /^ws:\/\/(127\.0\.0\.1|localhost)(:|$)/.test(base),
  'only for a server on this computer',
);
const LISTEN_MS = 45_000;
/** One address may have 80 lines (MOST_OF_ONE): these are three homes. */
const PER_HOME = 50;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
/** The time in letters: a long number looks like a telephone and is refused. */
const LETTERS = 'bcdfghjklm';
const wordsOf = (ms) => [...String(ms)].map((d) => LETTERS[Number(d)]).join('');
const timeOf = (word) =>
  Number([...word].map((c) => LETTERS.indexOf(c)).join(''));
const people = [];
const late = [];
const refused = {};
let closed = 0,
  heard = 0;

const join = (i) =>
  new Promise((ok, no) => {
    const socket = new WebSocket(`${base}/lobby`, {
      headers: {
        Origin: 'http://127.0.0.1:5173',
        'CF-Connecting-IP': `10.0.0.${Math.floor(i / PER_HOME) + 1}`,
      },
    });
    const me = {
      socket,
      id: undefined,
      say: (m) => socket.send(JSON.stringify(m)),
    };
    const give = setTimeout(() => no(new Error(`${i} never came in`)), 20_000);
    socket.onopen = () => {
      me.say({ t: 'here', v: 1, first: true });
      me.say({ t: 'enter', name: `Load ${i}`, key: crypto.randomUUID() });
    };
    socket.onmessage = ({ data }) => {
      if (!String(data).startsWith('{')) return;
      const m = JSON.parse(data);
      if (m.t === 'welcome') {
        clearTimeout(give);
        me.id = m.you;
        ok(me);
      } else if (m.t === 'line') {
        const at = / at ([a-z]+)$/.exec(m.line.text)?.[1];
        if (!at) return;
        heard += 1;
        late.push(Date.now() - timeOf(at));
      } else if (m.t === 'no') refused[m.why] = (refused[m.why] ?? 0) + 1;
    };
    socket.onclose = () => (closed += 1);
    socket.onerror = () => no(new Error(`${i} was refused`));
  });

const began = Date.now();
for (let i = 0; i < many; i += 10)
  people.push(
    ...(await Promise.all(
      Array.from({ length: Math.min(10, many - i) }, (_, k) => join(i + k)),
    )),
  );
console.log(`${people.length} are in the list after ${Date.now() - began} ms`);
await wait(4500);

// Everybody writes about every 15 s, some look for players or invite.
let said = 0;
const stop = Date.now() + LISTEN_MS;
await Promise.all(
  people.map(async (me, i) => {
    await wait(Math.random() * 15_000);
    while (Date.now() < stop) {
      me.say({
        t: 'say',
        text: `${i} says ${(said += 1)} at ${wordsOf(Date.now())}`,
      });
      if (i % 10 === 0) me.say({ t: 'look', game: 'futsal' });
      if (i % 10 === 5)
        me.say({ t: 'invite', to: people[i - 1].id, code: 'AKDVC' });
      me.socket.send('ping');
      await wait(12_000 + Math.random() * 6000);
    }
  }),
);
await wait(3000);
late.sort((a, b) => a - b);
const at = (p) => late[Math.min(late.length - 1, Math.floor(late.length * p))];
console.log(
  `${said} lines to ${people.length}: ${heard} of ${said * people.length} arrived`,
);
console.log(`late (ms): half ${at(0.5)}, 95 of 100 ${at(0.95)}, most ${at(1)}`);
console.log('refused', refused, 'closed', closed);
assert.equal(closed, 0);
assert.equal(heard, said * people.length);
assert(at(0.95) < 1000, 'too slow');
console.log('ALL OK');
process.exit(0);
