# Playing with friends

A room for 5 or 8 friends on the same campus, by code or invite link. One of them leads: the leader offers the games, can take somebody out of the room and can hand the lead on. Everything of the game for one works as before; the new thing is that the others are there.

## What travels, and what does not

- The game stays a static page on Vercel. Rooms live in a small program of their own on Cloudflare (`src/multiplayer/server/`, a Worker with Durable Objects). Without it, or without internet, the game is played alone as always.
- The room gets: the name typed in the panel, the look of the avatar, position and pose, ready phrases, typed talk, events of a game, and the voice while somebody talks. It never gets the roll number, the department or anything of the saved game, and it writes down nothing about players.
- There are no direct connections between players, so nobody sees the internet address of another. Voices are passed on and never recorded.
- `src/multiplayer/protocol.ts` holds every message with its Zod schema. Both sides check what arrives and drop the rest.

## How it is built

| Part                                          | Where                                                                              |
| --------------------------------------------- | ---------------------------------------------------------------------------------- |
| Messages, limits, phrases                     | `protocol.ts`                                                                      |
| Types between the parts                       | `contract.ts`                                                                      |
| Rules of a room, teams, limits                | `server/room.ts`, `server/teams.ts`, `server/hub.ts` (plain TypeScript with tests) |
| Cloudflare around it                          | `server/worker.ts`, `server/wrangler.jsonc`                                        |
| Connection, coming back, smooth movement      | `net/`, `store.ts`                                                                 |
| Bodies, names, seats, clock                   | `scene/`, `MultiplayerScene.tsx`                                                   |
| Start screen, panel, talk, small lines        | `ui/`, `MultiplayerHud.tsx`                                                        |
| Settings, watching, talk (what the notes say) | `side.ts`, `net/notes.ts`                                                          |
| Voice                                         | `voice/`                                                                           |
| Matches of the five team sports               | `match/`                                                                           |
| Shared games                                  | `games/`                                                                           |
| The door, the only part in the first download | `open.ts`                                                                          |

- **Clock:** in a room everybody has real Lahore time. The own clock comes back on leaving.
- **Crowd:** every computer moves its own students, so they differ from friend to friend. Friends walk through each other.
- **Games:** the leader offers, everybody says Ready or not now on the start screen (below). In a game of two teams the leader makes the teams, names the captains and starts; an empty place gets a computer player, and who finds no place (badminton and table tennis take two a side) plays on a second court at the same time (`server/teams.ts`, `ui/TeamBoard.tsx`). A computer that leaves hands its work to the next friend.
- **Turns:** a game with turns says who plays now and who is next (`turnSign`, `ui/TurnCard.tsx`): big for 2.5 seconds when your turn begins, then a small sign. A captain puts in somebody else with B: the message `pick` goes to the room server, which adds it to the match for all (`games/order.ts`).
- **More keys in a room:** Tab (held) the list of friends with place and doing, O the panel (also during a game), I writes to the friends, Y opens the start screen of an offered game, J watches a friend who plays alone. O offers a draw in chess, and I and O give change in chai rush; there the friends have no key, only the button.
- **Keys C and Z** belong to two things. In a room C opens the phrases and Z talks, as before; a fight then starts with R only. While a fight goes on, C kicks and Z jumps aside, and there is no talking by key (`friends` in `fight/hook.ts`). At the wheel C is the view, so there are no phrases there. Outside a room nothing changes.
- **Vehicles:** the pose of a friend says bike or kind of car; `scene/ride.ts` draws it. The parked car he took goes away for the others too, and stands where he leaves it (`takeAlong` and `standsHere` in `driving/drive.ts`).

## Smooth on a bad line

The server passes on what the page of a friend says about him, about four times a second. Everything between that is made here (`net/`):

- **Saying** (`bundle.ts`): your place is looked at 20 times a second, but a straight way needs only its ends. A start, a stop, a kick, a jump, a seat or a new way goes out at once (100 ms after the last news at the earliest, and only some of them in a row). Your page knows what the others guess (`ahead.ts`) and speaks up when they would be wrong by more than 16 cm (40 cm at the wheel). Standing still sends nothing.
- **Showing** (`track.ts`): friends are drawn a little in the past, as short as the line allows: 130 to 600 ms, found out from the last 32 bundles. Between two places the way is a curve without corners. When news is late, the friend goes on for 0.3 s with his speed, his curve and his brakes, then slows down. What the guess got wrong is taken back softly, at most 0.6 m/s and a third of his own speed faster than he goes. Farther than 4 m off he is put there at once.
- **Acts** happen at their moment on the way of the friend; a kick or a jump whose news came too late is still seen.
- **The words did not change.** Pages from before see newer friends as well as they saw the old ones, and the other way round.
- **A lost line** (`line.ts`): tries every 0.5 to 3 s for 45 s, with the same place, room and match. Then settings and own games are said again at once, by him and to him. The browser often does not notice when only the way behind the router is cut. So after 8 s of silence the server is asked once by a plain request, and again every 30 s of silence; when it does not answer twice, the line is made anew. The match goes on meanwhile with another host.
- **Arriving** (`scene/arrive.ts`): everybody comes in at the same door. Whoever stands on a friend then steps aside, to a place that goes by the number of the player: two who arrive together both step aside, and never to the same place.
- **Alive** (`scene/alive.ts`): a ready phrase comes with a wave, a hand on the heart or a nod, friends look at whoever talks, and at you when you stand beside them. Every page makes this itself, nothing is sent.

`net/bench.ts` is a line that delays, drops and mixes, and a friend whose true way is known. `net/bench.test.ts` measures. 150 ms one way, up to 60 ms more, 3 % lost, the worst of three runs:

| On foot                                               | before  | now     |
| ----------------------------------------------------- | ------- | ------- |
| Behind the truth in all                               | 570 ms  | 410 ms  |
| The same on a good line (40 ms)                       | 450 ms  | 250 ms  |
| Away from where he really is now, on average          | 1.43 m  | 1.04 m  |
| Fastest picture beyond his own speed                  | 101 m/s | 2.8 m/s |
| Pictures in a minute that are clearly too fast        | 6.3     | 2.5     |
| Pictures in a minute in which he slides back a little | 0       | 8.8     |
| A kick or jump late, beyond the time above            | 238 ms  | 42 ms   |
| Bytes in a second for each player                     | 272     | 234     |
| Messages in a second (hardest way, many corners)      | 3.2     | 3.7     |

At the wheel: 570 to 420 ms behind, 287 to 4.3 m/s too fast, 8 to 0 such pictures a minute, 378 to 267 bytes a second.

Counted on two real game pages (29 December 2026), place messages of one player in a minute: standing 0, standing and looking round 0, running with a corner every 4 s 282. The rules before give 0, 0 and 241 for the same way. A longer pause on a straight way (350 ms) was tried: up to a fifth fewer messages on the bench, but friends were seen about 100 ms later, so it stayed out.

What it cannot do: when the line hangs in the very moment somebody turns, he is drawn up to half a metre wrong for a moment.

## The start screen with friends

The offer of the room server is the start screen (`ui/Lobby.tsx`, rules in `ui/lobby-rules.ts`). It looks like the blue screen of the game for one and uses its parts (`Rows` and `KeysBoard` of `src/ui/GroundMenu.tsx`).

- `offer.joined` means Ready, `answer(false)` means not now. The leader is in it from the start; his screen opens by itself. When he leaves, the next leader says Ready first and can then start. The others see one line, "Ali starts Cricket. Y Join", and walk on until they press Y. Esc goes for a walk again while the others get ready.
- The rows come from `setup` of the shared game (`contract.ts`). The leader changes them and everybody sees it at once; a row with `mine` is for everybody himself. The first row is the way to play, when there is more than one: another way is the same offer made again.
- Two teams: the leader writes their names (up to 12 letters) and moves people.
- Everybody is seen as Ready, Watching the tutorial, Choosing or Not playing. The leader is told who is waited for and can start anyway. A game where everybody plays for himself begins when all have answered.
- The server ends an offer after its time. While somebody still watches the tutorial, the computer of the leader makes the same offer again, at most five times, and everybody's answer stays (`side.ts`).

## Notes

What the room server does not know (settings, names of teams, who watches a tutorial, typed talk, who plays alone) goes as a **note** over the line of the voice: the server passes it on and does not read it (`net/notes.ts`). So the server stayed as it was. A note is checked with Zod where it arrives, and one that is not right is dropped. Whoever comes later gets the state told again.

## Watching

- A game with `alone` can be played against the computer while friends look on: "Play alone, friends can watch". "Practise alone" is the game for one with everything it has; nobody sees it.
- Friends get one line, "Watch Ali's cricket game", with J, and a button in the panel. The same goes for the match of the room when you said no or came later.
- Who watches has no turn and changes nothing. Esc stops, when nothing else is open. "Campus after dark", "Bomb F Block" and "Lost in the fog" cannot be watched. Who is watched reads "2 friends watch".

## Typed talk

Only between friends in a private room, for those without a microphone (owner's decision of 28 December 2026).

- **I** opens one line at the lower left, also during a game. Enter sends, Esc closes. While it is open no key reaches the game (`ui/typing.ts`).
- The last lines are seen for 8 seconds, all of them while the line is open. The ready phrases (C) are in the same list.
- Nothing is stored, not on the server and not in the browser: leaving the room forgets it.
- Text is shown as text only, links cannot be clicked. Muting somebody in the panel hides his lines too.

## What friends do not have yet

Cricket, futsal, badminton, table tennis, the free throws and the shootout, and Bomb F Block run the same match as for one player: the class for friends extends the one in `src/minigames/`, so what comes there later comes to friends too. What friends miss (28 December 2026):

- **Best results:** what is played in a room is not noted (`docs/DECISIONS.md`, 30 December 2026).
- **Coming in during a match** works in cricket and futsal only, and teams are chosen before the match.

What friends see of each other on the campus since 30 December 2026:

- **Round map:** a dot in the colour of each friend (`src/ui/minimap-friends.ts`), at the edge when he is farther away, pale when he is on another floor or away.
- **Vehicles** (`scene/wrecks.ts`, `src/driving/sharing.ts`): dents, broken glass, smoke, fire and the blast; motorbikes and cars that were pushed; glass of buildings that breaks in a crash. The page of the driver says it (notes `car`, `stand`, `crash`, `home`), every other page shows it with its own code. Hedges need no word: each page lays them down under the vehicle it sees. Whoever comes later is told everything by the friend who has been there longest.
- **Health** (`scene/harm.ts`): somebody who is hurt has a bar under his name and flinches; who is down lies on the ground until he wakes at the Medical Centre (note `well`).
- **Fights** (`scene/harm.ts`): the blows, the man who fights and the guard (notes `act` and `bout`), and the people who stop and look on (note `look`, only when one of them moves).
- **Fighting a friend** (`src/fight/fight.ts`, `hitBy`): R beside him begins it, then C kicks and Z jumps aside for both. The page of the one who strikes says `hit`; the page of the other one decides, because he may have jumped aside. Only between men, with the same places and times of peace as every fight, and never with somebody who sits, prays, drives, plays or has a menu open.

A page from before that day leaves these notes out and shows everything whole, as it did.

Seven more games for one are shared through the same hooks (`forFriends`, `fromFriend`): **book hunt** (one list, three more books for each friend, a wrong shelf costs all of them 5 s), **photo hunt** (one album, a photograph of 70 points or more counts for all), **chai rush** (one till and one goal; who leaves a friend hungry makes the others impatient), **bike repair** (one row of bikes), **parking puzzle** (one car park, everybody begins at another yard), **rain dash** (who is there keeps the office open 10 s longer) and **ghost race** (a ring before the jogger is 1 s less for all). Three stories are shared as well: **FYP demo** (one machine: a part is repaired once for all, a spark brings the judges sooner to everybody), **radio** (one audience hears the right buttons and the slips of all) and **rumours** (a wrong guess is crossed out for all, the right one begins to shimmer). Exam week, farewell and society week are still played side by side. The table shows what everybody did himself.

A vehicle that runs into a friend throws him up a little (`src/driving/bump.ts` says how hard, `scene/toss.ts` plays it on every page after the note `toss`, the body is `src/systems/bodies/knock.ts`).

Friends ride in one vehicle (`scene/passengers.ts`): E beside the slow car of a friend, three beside and behind the driver, one on a motorbike, E again to get out. Every page puts them into the vehicle as it is seen there; over the line goes only "sits with p3 on seat 1" in the sample that is there already (`scene/taken.ts`), so the rooms server stays as it is.

In the class games what one does helps or troubles the others (`forFriends` and `fromFriend` of a `Session`, carried by `games/each.ts`): one quiz paper that all tick, five lab programs that are split up, one registration on the phone where a question for the teacher (F) covers the friends and a caught friend makes the teacher look, one block of paper and one list of targets, a talk where a sentence that failed for one is crossed out for all, and a friend in the class who wins four seconds for those who still run.

"Lost in the fog" is one search for all (`games/fogfriend.ts`): the same Zain, a stranger who was asked is ruled out for everybody, a thing that was found shows everybody the way, and whoever finds Zain finds him for the group.

"Campus after dark" is one night for all (`games/afterdark.ts`): three boxes in any order and by anybody, also two friends at one box, and a generator that needs the pulls of all who are there. Everybody repeats all he knows, and it only ever grows.

In basketball one against one everybody moves his own body and sends it. Only the computer of whoever had the ball last says what becomes of it, every such word has a number, and the others ask it (`games/basketball-duel.ts`). With more than two friends the next pair comes on after every basket.

In cricket the umpire sees the same on all screens (`chance` in `games/cricket.ts`). Whoever lost his decision may ask for a review, and his word (`ask`) goes to everybody. The bowler sends the five places of his field, so his own field works too. He tells every change at once (`plan`), and with his first step that the field is closed. The host tells once a second how much time he has left (`clock`); at zero he runs in by himself, and if he is not there the host bowls for him a few seconds later.

A game says its keys in `keys` or in `help`. The bar shows only words with a key; all other words of `help` (your team, when you play) go to the card at the right (`notesOf` in `games/order.ts`).

Who only watches or waits stands beside the ground (`games/beside.ts`, `makeRoom` in `games/SharedGameHost.tsx`), on every page.

Everybody who is online, with an open chat: `docs/LOBBY.md` (online since 30 December 2026).

## Trying it on one computer

The room server needs no account for this. It is not in `package.json`, because the game itself does not need it.

```sh
npx wrangler@4.177.0 dev --config src/multiplayer/server/wrangler.jsonc --port 8787 --local
npm run dev
```

Open the game in two windows, press **O** and make a room in one of them. The browser tests `tests/multiplayer-*.spec.ts` start the server themselves; `WRANGLER` names the program when it is installed somewhere else.

## Opening it for players

1. A Cloudflare account (the free plan is enough to begin; it stops at its daily limit and costs nothing).
2. `npx wrangler@4.177.0 login`, then `npx wrangler@4.177.0 deploy --config src/multiplayer/server/wrangler.jsonc`. It prints the address of the room server.
3. On Vercel set `VITE_ROOMS_URL` to that address with `wss://` in front, then a comma and the same address with `:8443` at the end, and publish the game again: `wss://<address>,wss://<address>:8443`.

Why two ways: some internet lines in Pakistan cut the encrypted hello (ECH) that Chrome uses with Cloudflare on the normal port. On port 8443 Chrome does not use it. The game tries the normal way first and then the other, and keeps the one that worked.

Until step 3 the panel says that playing with friends is not open yet.
