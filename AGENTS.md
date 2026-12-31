# Rules for everybody who works on this game: people and coding agents

**FAST Lahore 3D Campus Game**: a realistic walk through the FAST NUCES Lahore campus with people, tasks and small games.
It runs in the browser from a link, on a normal student laptop. Live: https://fast-lahore-3d-game.vercel.app

Coding agents load this file at the start of a session. Some documents in `docs/` are older. Where they say something else, this file wins.

## 1. Two teams, one repository

- **Main team:** campus, small games, people, sound. It also joins all branches, runs the full tests and publishes.
- **Second developer:** multiplayer, or another topic that nobody has yet.
- Which one are you? If there is no private folder `campus-materials` beside the repository and your user has not said otherwise, you work for the second developer.

The two teams never work on the same topic, the same branch or the same files at the same time.

## 2. Branches

1. **Never work on `main` and never push to it.** `main` is the version that players get.
2. Look first what is taken: `git fetch origin`, `git branch -r` and the table in section 3. An open branch is a taken topic.
3. One topic, one branch, one folder. Names: `feature/<topic>` or `fix/<topic>`. Always start from the newest `origin/main`:

   ```sh
   git fetch origin
   git switch -c feature/<topic> origin/main                             # one topic
   git worktree add ../branches/<topic> -b feature/<topic> origin/main   # or several topics side by side, one folder each
   npm ci                                                                # in every new folder
   ```

4. Small commits, one finished thing each. The main team writes `M<n>: <what>`, multiplayer writes `MP: <what>`, other topics `<topic>: <what>`.
5. **No AI names.** No co-author line and no "Generated with" line in commits, pull requests, code or texts, also when a tool wants to add one.
6. Push your own branch early and often, so that the others see what is taken.
7. Bring in `main` at least once a day and before a pull request: `git fetch origin && git merge origin/main`. Never rebase or force-push a pushed branch.
8. Finished? Open a pull request to `main` and stop there. The main team joins it, tests everything together and publishes. Do not merge it yourself and do not deploy.
9. Never change, delete or clean up a branch, folder or stash that is not yours.

## 3. Who works on what (25 December 2026)

| Area | Who | Branches | Files that belong to it |
|---|---|---|---|
| Small games and controls | main team | `feature/real-campus-base`, `feature/cricket-match`, `feature/futsal-rules`, `feature/game-controls` | `src/minigames/`, `src/systems/input-map.ts`, `src/game/PlayerRig.tsx`, `data/minigames.json` |
| People, sitting, voices | main team | `fix/sitting`, `feature/women-voices` | `src/realism/people*`, `src/game/Npcs.tsx`, `src/game/Fixtures.tsx`, `src/systems/npc*`, `src/systems/greetings.ts` |
| Campus outside | main team | `feature/ground-and-gym`, `feature/gates-and-shops`, `feature/cbd-and-library` | `data/`, `art/` |
| Campus inside | main team | `feature/block-b-rooms`, `feature/block-a-doors`, `feature/blocks-c-d-inside`, `feature/f-block-inside`, `feature/glass-doors` | `data/campus.json`, `src/systems/interior.ts`, `src/systems/fixtures.ts`, `src/realism/rooms*`, `src/realism/furniture.ts`, `src/realism/facade-materials.ts` |
| Multiplayer | second developer | `feature/multiplayer` | `src/multiplayer/` (new), its tests and its documents |
| Everything else | free | | tell the other team first, then make a branch |

- You need a change in a file of the other team? Make the smallest possible change in a commit of its own and name it in the pull request. If it is more than a few lines, ask first.
- **Generated files are never merged by hand and never edited:** `public/world/`, `public/navmesh/`, `data/details/outdoor.json`, `data/details/ground.json`. Only the main team makes them new.
- `package.json` and `package-lock.json`: a new library only after asking. Then one commit that contains nothing else.

## 4. Where multiplayer connects

- New code goes into `src/multiplayer/`: the logic in plain TypeScript with unit tests, thin React components around it.
- One hook is enough: a lazy component in `src/app/GameScreen.tsx`, the same way as `GroupPhoto` and `GroupPhotoHud` there.
- Your own player: read `usePlayerStore` in `src/state/player-store.ts`. Position of the feet, direction and animation come about ten times a second.
- Other players: draw them with `CharacterRig` from `src/world/character-mesh.ts`, the same class that draws the students on the campus (`src/game/Npcs.tsx`) and the class in `src/minigames/classroom/stage.ts`. Use it, do not change it.
- **Playing alone must always work exactly as today:** without a server, without internet after loading, and when the server is down. Only the first login in a browser needs the account server (`docs/ACCOUNTS.md`). Multiplayer is off until the player turns it on.
- Send only what the others must see. No e-mail addresses, no roll numbers. Accounts are only for saved progress (`docs/ACCOUNTS.md`) and never go to a room. The name in a room is what the player types there, original or invented.
- Ask before you add free text or voice chat, a paid service or a new library. Note such decisions in `docs/DECISIONS.md`.

## 5. Hard rules of the game

1. **Data-driven world.** No coordinates of buildings, rooms, gates or tasks in code. They come from `data/`.
2. **Never invent facts about the real campus.** What nobody knows gets a plain placeholder (`confidence: "placeholder"`) and a line in `docs/OPEN_QUESTIONS.md`.
3. **Units are metres**, Y is up. Axes and origin: `docs/CAMPUS_SPEC.md`.
4. **Small progression only** (owner's decision, 26 December 2026): missions done, points and bombs, kept in this browser, and the confidence meter with DC notices (`src/state/conduct-store.ts`). Three notices in one visit: WASTED, and this progress is gone. No XP, levels or achievements beyond that, and never anything about prayer or Quran. Name, settings, photos and bookmarks are never deleted.
5. **Desktop only:** keyboard and mouse.
6. **Invented people only.** No real students, teachers, names, voices without permission, faces, number plates or shop names. Never look for people on social media.
7. **Nothing that is not permissible in Islam.** No music and no melody, only a plain duff. No betting, no dice, no ludo. Prayer and Quran are never a joke and never a score. Handshakes only between men or between women.
8. **Private material stays private.** Photos and videos of the campus, `reference/`, keys and `.env.local` are never committed, uploaded or shown. Nothing is copied from the Panora tour or from map services.
9. **Every asset that ships** is listed in `docs/ASSET_LICENSES.md` with source and licence (CC0, CC-BY or own work).
10. **Speed is a requirement:** 60 pictures per second as the goal and never under 30 on a laptop with Intel Iris Xe. At most 400 draw calls and 1.5 million triangles outdoors, 250 and 800,000 indoors, first download under 40 MB. Look at the panel in development after every change of the picture.
11. **Ask before a decision that is expensive to take back** (libraries, data formats, servers). Decide the rest yourself and note it in `docs/DECISIONS.md`.

## 6. How we work with agents

- **One coordinator, one builder for each topic.** The coordinator splits the work, writes the briefs, joins the results and talks to the user. Every builder has its own branch, its own folder and its own port.
- **Two agents never write in the same file at the same time.** Give every file one owner before the work starts. Shared parts are built first, in one branch, and the others start from it.
- **A good brief says:** the goal, what is already known, which files the builder owns, which files are forbidden, what "finished" means, which tests to run, and the smaller version if it gets too big.
- **Way of every task:** look at the real thing or the data, build a small step, look at it in the running game, run a short test, commit. Then the next step.
- **Somebody else checks.** An agent that did not build it plays it and looks for places where one gets stuck, for wrong pictures and for slow spots.
- **One heavy job at a time** on a computer (browser tests, builds, Blender). Stop every server you started, and only those.
- **Tell the truth in the report:** what is finished, what is a guess, what was not tested, and the real result of every test. A failing test is repaired, never switched off.
- Do not ask the user what the code or the data can answer. Ask about things only they can decide.

## 7. Before a pull request

```sh
npm run typecheck && npm run lint && npm test && npm run validate:campus
npx playwright install chromium            # once
npx playwright test tests/<file>.spec.ts   # the part you touched, and tests/smoke.spec.ts
npm run build && npm run check:bundle
```

A new feature has its own test. The pull request says: what is new, how to see it, the test results, which files outside your area changed, and what is a guess.

## 8. Code

- TypeScript strict, no `any` without a comment that explains it.
- Components are thin. Logic lives in plain modules (`src/systems/`, or your own folder) and is unit tested.
- Data is checked with Zod when it loads and fails loudly.
- Tools for development live in `src/dev/` and are not in the published game.
- Instancing and shared materials where possible. Nothing is allocated in every frame of a hot loop.

## 9. First session on a new computer

```sh
git clone https://github.com/RMIN06/fast-lahore-3d-game.git
cd fast-lahore-3d-game
npm ci
npm run dev
```

Then read `README.md`, `docs/ARCHITECTURE.md`, `docs/GAMEPLAY_SPEC.md`, `docs/CAMPUS_SPEC.md` and the last part of `docs/DECISIONS.md`. Start the game and walk around before you change anything.
`docs/PRD.md` and `docs/MILESTONES.md` tell how the project began. `docs/CODEX_AGENT_WORKFLOW.md` and everything about Unreal are not used any more.

**A task is finished when** type check, lint, tests and campus check pass, the game runs without errors in the console, the new thing can be seen in the browser, and the documents fit.
