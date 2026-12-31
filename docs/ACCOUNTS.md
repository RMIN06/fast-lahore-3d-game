# Accounts of players: progress on any computer

**State (31 December 2026): the server, its database and the Google client are online** (Cloudflare account of the rooms). The live game shows it as soon as the two settings of step 3 below are set on Vercel and it is published again. Without them it shows nothing of accounts.

A student signs in with Google, with the university account. The progress is kept under the roll number and is there on any computer. **Nobody plays without a login, as a student or as a guest** (owner's decision, 31 December 2026): New game, Continue and Play with friends come after it, also for a link to a room. Who has signed in once in a browser plays there for 30 days, also when the account server is down. A build without the two settings below has no login and works as before; so does the game on a developer's computer.

## What is kept and what is not

| Kept under the roll number                                                                                         | Never                                                        |
| ------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------ |
| The saved game: card, figure, place, hour, settings                                                                | E-mail address, name of the Google account                   |
| Everything the features keep (`src/systems/keep.ts`): missions, points, bombs, best results, mystery, set-ups, ... | Photos, own face, picture quality of the computer            |
|                                                                                                                    | Anything about prayer and Quran (`faith`): browser only      |
|                                                                                                                    | Voice, talk, rooms; friends in a room never see roll numbers |

The address `l000000@lhr.nu.edu.pk` is the roll number 00L-0000. Everybody else, also teachers and other campuses, comes in as a guest.

## Guests

Decided by the owner on 31 December 2026.

- "Play as guest" shows the rules first (`src/account/GuestRules.tsx`). Who agrees signs in with any Google account.
- The game gives an ID such as `Guest-48213`, the same one every time for this Google account. It stands on the card and is the name in every room; a guest cannot choose a name. Progress is kept under it as with a student.
- A guest plays alone and joins rooms. He cannot make one, and leads one only when no student is left in it. The room server looks at this itself, not only the page.
- **Ban:** a student who is in the same room can report a guest (list of the room, "Report"). Three different students, and the guest is out of the room at once and cannot sign in with this Google account any more. Students are never banned. A leader can still take anybody out of a room.
- Kept for it: the number of the Google account and of the reporting student, both made unreadable (hash), the ID and the time. Deleting the account keeps the reports.
- To lift a ban by hand: `wrangler d1 execute fast-lahore-players --remote --command "DELETE FROM reports WHERE guest = 'Guest-48213'; UPDATE guests SET banned_at = NULL WHERE id = 'Guest-48213'"`

**The rooms and the accounts:** the page shows its login to the room server, and that one asks the accounts through a binding that is not reachable from the internet. It hears "a student" with a sign that tells students apart, or the ID of a guest, never a roll number. When the accounts do not answer, the rooms go on.

**After the live game has the login:** set `"LOGIN": "on"` under `vars` in `src/multiplayer/server/wrangler.jsonc` and deploy the rooms again. Until then the rooms also take pages without a login, because the present live game has none. With a changed page a guest could use that.

The lobby (`docs/LOBBY.md`) is on another Cloudflare account and does not know of guests: there only the page keeps the ID as the name.

## How it goes

- A game that was in the browser before the login is not lost: with the same roll number it goes on, otherwise the player is asked.
- The browser is always the first place. The account gets a copy every 5 minutes when something is new, when the tab is hidden and when one goes back to the title screen. Without internet nothing is lost here; the copy goes out later.
- On the title screen the game asks the account once. Newer progress from another computer is loaded by itself.
- When both sides have something new, the player is asked which progress counts. The same when the card in this browser has another roll number.
- An older computer can never write over newer progress: every save says which state it goes on from (`rev`).
- Log out: the last progress is sent, then it leaves this browser. If it could not be sent, the game says so and asks once more.
- Delete account: everything under the roll number is gone. What is in this browser stays.
- WASTED takes the progress in the account, too, with the next copy.
- A login lasts 30 days. The server keeps only a hash of it.

`public/privacy.html` tells players the same in short; Google asks for such a page. Change it together with this one.

## Files

| What                                     | Where                                            |
| ---------------------------------------- | ------------------------------------------------ |
| Progress as one record, out and back     | `src/account/progress.ts`                        |
| Window of Google                         | `src/account/google.ts`, `public/signed-in.html` |
| When something is sent, loaded or asked  | `src/account/store.ts`                           |
| Lines in the main menu, rules for guests | `src/account/items.ts`, `GuestRules.tsx`         |
| Check of Google's word, roll number      | `src/account/server/token.ts`                    |
| Login, save, load, log out, delete       | `src/account/server/players.ts`                  |
| Cloudflare: the worker, settings, tables | `src/account/server/`                            |

There is no Google script in the game and no secret key anywhere. Google's word (an ID token) is checked on the server: signature, client ID, time, a number used once (`nonce`), and that the account belongs to the university.

## On a computer

```sh
VITE_PLAYERS_URL=http://127.0.0.1:8789 VITE_GOOGLE_CLIENT_ID=test npm run dev
VITE_PLAYERS_URL=http://127.0.0.1:8789 VITE_GOOGLE_CLIENT_ID=test npx playwright test tests/account.spec.ts
```

The test starts the real server with a database of its own and plays Google with a key of its own. Without the two variables it is skipped.

## Opening it for players

Steps 1 and 2 are done. They stand here for another account or another address.

1. **Google** (once): a project of its own for the game at console.cloud.google.com, audience External and published, a client of the kind "Web application". Its redirect addresses are the addresses of the game with `/signed-in.html`, each exactly, also with its port.
2. **Cloudflare:** `wrangler d1 create fast-lahore-players`; its id and the client ID go into `src/account/server/wrangler.jsonc`. Then `wrangler d1 execute fast-lahore-players --remote --file src/account/server/schema.sql --config src/account/server/wrangler.jsonc` and `wrangler deploy --config src/account/server/wrangler.jsonc`.
3. **Vercel**, environment variables for Production, then publish again (no secrets; why two addresses: `docs/MULTIPLAYER.md`):
   - `VITE_PLAYERS_URL` = `https://fast-lahore-players.fast-lahore-3d-game.workers.dev,https://fast-lahore-players.fast-lahore-3d-game.workers.dev:8443`
   - `VITE_GOOGLE_CLIENT_ID` = `840177964529-vf4mp6ejknr5rmi8cqf9m9b5os16ihfj.apps.googleusercontent.com`

**To close it:** delete the two variables on Vercel and publish again. The progress in the browsers stays.

## Free plan of Cloudflare

100,000 requests a day for all programs of the account together (the rooms are on the same one), 100,000 written rows a day, 5 GB. One hour of playing is about 12 saves. When a limit is reached the game goes on and saves in the browser.
