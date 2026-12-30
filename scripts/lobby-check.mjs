// Checks a running lobby: count, names, chat, limits, invitation, pause, leaving (docs/LOBBY.md).
// node scripts/lobby-check.mjs [ws://127.0.0.1:8788 | wss://fast-lahore-lobby.<name>.workers.dev]
import assert from 'node:assert';
const base = process.argv[2] ?? 'ws://127.0.0.1:8788';
// Only pages of the game get in.
const game = base.startsWith('wss')
  ? 'https://fast-lahore-3d-game.vercel.app'
  : 'http://127.0.0.1:5173';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const open = (first = true, hello = true) =>
  new Promise((ok, no) => {
    const s = new WebSocket(base + '/lobby', { headers: { Origin: game } }),
      log = [],
      raw = [];
    let closed;
    s.onmessage = (e) => {
      raw.push(e.data);
      if (String(e.data).startsWith('{')) log.push(JSON.parse(e.data));
    };
    s.onclose = (e) => {
      closed = e.code;
    };
    s.onerror = () => no(new Error('refused'));
    const me = {
      s,
      log,
      raw,
      get closed() {
        return closed;
      },
      say: (m) => s.send(JSON.stringify(m)),
      last: (t) => log.filter((m) => m.t === t).at(-1),
      until: async (t, f = () => true, ms = 6000) => {
        for (let i = 0; i < ms / 50; i += 1) {
          const m = log.findLast((x) => x.t === t && f(x));
          if (m) return m;
          await wait(50);
        }
        throw new Error(`no ${t}; got ${JSON.stringify(log.slice(-4))}`);
      },
    };
    s.onopen = () => {
      if (hello) me.say({ t: 'here', v: 1, first });
      ok(me);
    };
  });
const key = () => crypto.randomUUID(),
  done = (w) => console.log('ok', w);
const http = base.replace('ws', 'http');
assert.equal((await fetch(http + '/')).status, 200);
assert.equal(
  (await fetch(http + '/lobby', { headers: { Origin: game } })).status,
  426,
);
assert.equal(
  (
    await fetch(http + '/lobby', {
      headers: { Origin: 'https://evil.example' },
    })
  ).status,
  403,
);
done('only the game gets in');
const a = await open();
const n0 = (await a.until('count')).now;
const b = await open();
await a.until('count', (m) => m.now === n0 + 1);
done('count of all ' + JSON.stringify(a.last('count')));
a.say({ t: 'enter', name: 'Womp', key: key() });
const A = (await a.until('welcome')).you;
b.say({ t: 'enter', name: 'Womp', key: key() });
assert.equal((await b.until('no')).why, 'taken');
done('a name only once');
b.say({ t: 'enter', name: 'Dot', key: key() });
const w = await b.until('welcome');
assert(w.people.some((p) => p.name === 'Womp'));
await a.until('come');
done('both are in the list');
await wait(4300);
a.say({ t: 'say', text: 'Salam everybody' });
await b.until('line', (m) => m.line.text === 'Salam everybody');
done('chat arrives');
a.say({ t: 'say', text: 'Salam everybody' });
assert.equal((await a.until('no')).why, 'same');
await wait(1100);
a.say({ t: 'say', text: 'look at www.example.com' });
assert.equal((await a.until('no', (m) => m.why === 'link')).why, 'link');
done('the same line twice and links are refused');
a.say({ t: 'look', game: 'futsal' });
await b.until('look', (m) => m.id === A && m.game === 'futsal');
a.say({ t: 'look' });
await b.until('look', (m) => m.id === A && !m.game);
done('the sign "looks for players" goes up and down');
a.say({ t: 'invite', to: w.you, code: 'AKDVC', game: 'futsal' });
const inv = await b.until('invite');
assert.equal(inv.from.name, 'Womp');
assert.equal(inv.game, 'futsal');
b.say({ t: 'answer', to: A, yes: true });
assert.equal((await a.until('answer')).yes, true);
done('invitation and answer');
a.s.send('ping');
await wait(500);
assert(a.raw.includes('pong'));
done('sign of life without waking it');
const c = await open(false);
await c.until('count');
c.say({ t: 'enter', name: 'Late', key: key() });
const l = await c.until('welcome');
assert(l.lines.some((x) => x.text === 'Salam everybody'));
done('who comes later sees the last lines');
await wait(14000); // an object without work goes to sleep after about ten seconds; the lines stay open
c.say({ t: 'invite', to: w.you, code: 'AKDVC' });
await b.until('invite', (m) => m.from.name === 'Late');
done('works again after a pause of 14 s, names are kept');
await wait(14000);
b.say({ t: 'answer', to: l.you, yes: false });
await c.until('answer', (m) => m.from.name === 'Dot' && !m.yes);
done('an answer that comes after a pause still arrives');
b.s.close();
await a.until('gone', (m) => m.id === w.you);
await a.until('count', (m) => m.now === n0 + 1);
done('who leaves is gone from list and count');
const v = await open(true, false);
v.say({ t: 'here', v: 99, first: true });
assert.equal((await v.until('no')).why, 'version');
const j = await open(true, false);
j.s.send('nonsense');
await wait(800);
console.log('nonsense: line', j.closed ? 'closed ' + j.closed : 'still open');
done('wrong version is refused');
a.s.close();
c.s.close();
console.log('ALL OK');
process.exit(0);
