# The lobby: who is online, open chat, invitations

**State: online since 30 December 2026** as `fast-lahore-lobby` on the owner's own Cloudflare account (free plan). The rooms (`fast-lahore-rooms`) are on another account and share no limits with it. All checks of `scripts/lobby-check.mjs` passed on the internet. Without `VITE_LOBBY_URL` the game shows nothing of it. Playing alone and the rooms for friends do not depend on it.

Tested on 30 December 2026 with the real program `lobby-worker.ts` on Cloudflare's own software on this computer (`wrangler dev`): `scripts/lobby-check.mjs` passed, and `scripts/lobby-load.mjs` with **150 people who talk**: 451 lines in 45 seconds, all 67,650 copies arrived, half of them within 6 ms, 95 of 100 within 23 ms, the slowest after 49 ms, no line closed. Two browsers meet, talk and play in one room (`tests/multiplayer-lobby.spec.ts`).

## What it does

- Beside the map, over "Friends", stands **Online 12**. The number counts everybody who has the game open. The screen also says how many there were today. Both are plain numbers.
- One is **in the list only after typing a name** and agreeing to five short rules. A roll number, a link or "admin" is no name.
- **Look for players:** choose a game (or "any game") and everybody in the list sees the sign beside your name, on top of the list; it is also told once in the news. "Play together" invites you to exactly that game. The sign goes when you join somebody, or after 15 minutes.
- **One open chat** for all in the list, 160 letters a line.
- **Invite** somebody: a room is made (or yours is used) and its panel shows the code and the link, also for friends outside the game. The other one gets a card: **Y** join, **N** not now. No answer in 45 seconds is a no.
- **Mute** hides a person for you, until the page is closed. **Report** goes to the server: three different people within 15 minutes, and the person is silent for 30 minutes and the lines are gone for everybody.

## Where it is

| Part                                                      | File                                                    |
| --------------------------------------------------------- | ------------------------------------------------------- |
| Rules, limits, reports (plain TypeScript with tests)      | `src/multiplayer/server/lobby.ts`, `lobby.test.ts`      |
| Bad words in English, Urdu and Roman Urdu, links, numbers | `src/multiplayer/server/words.ts` (only on the server)  |
| Cloudflare around it                                      | `src/multiplayer/server/lobby-worker.ts`, `lobby.jsonc` |
| Messages, with a version number of their own              | `src/multiplayer/lobby/protocol.ts`                     |
| Line, store, screen                                       | `src/multiplayer/lobby/`                                |
| Server for one computer                                   | `scripts/lobby-local.ts`                                |

It is a **Worker of its own** (`fast-lahore-lobby`), not a part of the rooms (`fast-lahore-rooms`). So the rooms need no new deployment and nobody loses a room when the lobby is switched on or off.

## Limits

| What                                | Limit                                                                                                        |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| Lines of one person                 | 5 in 30 seconds, not the same one twice, the first one 4 seconds after coming in                             |
| Messages of one connection          | 1 a second, 20 at once; more closes the line                                                                 |
| Names of one connection             | 3, then one every 20 seconds                                                                                 |
| Invitations                         | 5, then one every 10 seconds; the same person after 30 seconds                                               |
| Signs "looks for players"           | 4, then one every 10 seconds; taking it down is always possible                                              |
| Reports                             | 5, then one a minute; only after 20 seconds in the list                                                      |
| Connections                         | 600 in all, 80 from one address, 60 new ones a minute from one address (a whole campus can have one address) |
| Lines somebody sees who comes later | the last 40                                                                                                  |

## What is kept

- **Chat: never stored.** The last five lines of a person are in the memory of his connection and are gone when it closes; the lobby itself keeps the last 40 in memory until it falls asleep.
- **Stored on the server:** the day, the number of today, and for people who are silent a random number with a time.
- **The internet address** is used only for the limits above, as a shortened salted hash in the memory of the connection. Nobody sees it, and it is not in the store. Logs of the Worker are off.
- **In the browser:** the date of the last visit (so that a day counts once) and a random number for the tab.

## Trying it on one computer

```sh
npx tsx scripts/lobby-local.ts          # lobby, port 8788
npx tsx scripts/rooms-local.ts          # rooms, port 8787, for invitations
VITE_LOBBY_URL=ws://127.0.0.1:8788 npm run dev
```

In PowerShell the last line is `$env:VITE_LOBBY_URL='ws://127.0.0.1:8788'; npm run dev`. The test is `tests/multiplayer-lobby.spec.ts`, with the same variable; without it the test is skipped.

The real Worker runs here without an account, too, and these two checks must end with `ALL OK`:

```sh
npx wrangler@4.177.0 dev --config src/multiplayer/server/lobby.jsonc --port 8788 --local
node scripts/lobby-check.mjs                            # every rule once, about 50 seconds
node scripts/lobby-load.mjs ws://127.0.0.1:8788 150     # 150 people who talk, about a minute; never against the internet
```

## Switching it on

In the folder of the repository, in this order:

1. `npx wrangler@4.177.0 login` and log in in the browser. Use the account that has the rooms, or another one (see "Free plan").
2. `npx wrangler@4.177.0 deploy --config src/multiplayer/server/lobby.jsonc`. It prints an address like `https://fast-lahore-lobby.<name>.workers.dev`.
3. `node scripts/lobby-check.mjs wss://fast-lahore-lobby.<name>.workers.dev` must end with `ALL OK`. Until then no player knows of the lobby, so a fault here hurts nobody.
4. On Vercel, project of the game, Settings, Environment Variables, for Production: `VITE_LOBBY_URL` = `wss://fast-lahore-lobby.<name>.workers.dev,wss://fast-lahore-lobby.<name>.workers.dev:8443` (without `/lobby` at the end). Why two: `docs/MULTIPLAYER.md`, "Opening it for players".
5. Publish the game again. The variable counts only for a new build.
6. Look: open the game in two browsers, "Online 2" must be there, then a name, a line, the sign "looks for players" and an invitation.

If the game gets another address, it must also stand in `ALLOWED_ORIGINS` in `lobby.jsonc`, and step 2 again.

## Switching it off

- **At once, for everybody:** `"OPEN": "off"` in `lobby.jsonc`, then step 2. The game asks again now and then, more and more seldom, and shows nothing.
- **For good:** delete `VITE_LOBBY_URL` on Vercel and publish again. Then `npx wrangler@4.177.0 delete --config src/multiplayer/server/lobby.jsonc`. This also deletes the two numbers.

## Free plan of Cloudflare

Looked up on 29 December 2026:

| What                        | Free for each day                                                                      |
| --------------------------- | -------------------------------------------------------------------------------------- |
| Requests to Workers         | 100,000                                                                                |
| Requests to Durable Objects | 100,000; a new connection is one, 20 incoming messages are one, outgoing ones are free |
| Duration of Durable Objects | 13,000 GB-s; an object that can sleep costs nothing meanwhile                          |
| Rows written                | 100,000                                                                                |
| Stored data                 | 5 GB in all                                                                            |

The day ends at 00:00 UTC, 5 in the morning in Lahore. After a limit Cloudflare answers with errors until then; the page describes no charge for the free plan.

Sources: [prices of Durable Objects](https://developers.cloudflare.com/durable-objects/platform/pricing/), [limits of Durable Objects](https://developers.cloudflare.com/durable-objects/platform/limits/), [limits of Workers](https://developers.cloudflare.com/workers/platform/limits/), [connections that sleep](https://developers.cloudflare.com/durable-objects/best-practices/websockets/).

**The limits are for the whole account, so the lobby and the rooms share them** when they are in one account. The lobby needs little: a visit is one connection, and a sign of life every 45 seconds. Even if each of those counted as a message (the pages do not say it clearly), 100 people for 5 hours would be about 2,000 requests. The rooms need far more, since everybody sends his place ten times a second. This is worked out, not measured.

## What it cannot do

- The word list catches common words and simple tricks. New spellings get through. Add them in `words.ts` and do step 2 again.
- Without accounts a silent person can come back in a new tab. And three friends together can silence somebody for half an hour.
- Nobody watches the chat. There is no list of reports to read, because nothing is stored.

## The owner decides

1. **Open chat between strangers at all?** So far the rule was "no chat with strangers" (`docs/DECISIONS.md`, 28 December 2026). The lobby can also run with list and invitations only; then the chat has to be taken out of the screen and the server.
2. **Counting everybody:** the number needs a connection as soon as the campus stands, also for those who play alone. Nothing about the player is sent, but Cloudflare sees the internet address, as Vercel does. The alternative: count only who opens the lobby.
3. **Same Cloudflare account as the rooms, or another one?** The same is simpler. With another one a flood in the lobby cannot stop the rooms.
4. **Who looks after it?** Somebody should read along in the first days and add words.
5. The numbers: three reports, 30 minutes, five lines in 30 seconds. They are guesses.
