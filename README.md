# FAST Lahore Campus Game — Planning Pack

## Run the app (M13: realism pass, owner review pending)

Requires Node 20.19+ (or Node 22.12+ on the Node 22 line) and npm.

```sh
npm ci
npx playwright install chromium
npm run dev
```

Open the local URL printed by Vite. The title screen offers **New game**, where you
register with a roll number, a department and a placeholder avatar, and
**Continue** for your local save. A new game starts outside your
department's block as a placeholder capsule player in the exterior greybox of the campus, built from `data/campus.json`.
The clock starts on Monday at 08:30. The sun, sky, shadows, fog, lamps, lit
windows, stars and moon follow the time of day.

- Click the view to look around with the mouse.
- **WASD** moves, **Shift** sprints and **Space** jumps.
- **V** switches between first and third person, and **Esc** releases the mouse.
- Walk in through the dark doorway on each block. Inside are generated
  (placeholder) corridors, rooms with door plates, and ramps to every floor and
  basement. The HUD shows the block, floor and room.
- In third person (**V**) you see your animated character, which walks, runs and
  jumps. The dev overlay can make it sit, kick or swing, and `/dev/characters`
  previews both avatars, every animation and each level of detail.
- **Esc** opens the pause menu (save, settings, time controls, exit to title). **P**
  opens the phone (map and stubs) and **M** the full campus map. The game
  autosaves every minute and when you leave.
- Students, faculty, guards, cafe and library staff and shopkeepers follow daily
  schedules: arriving through the gates, classes in their department's block,
  lunch queues at the cafe, the library, Jummah on Fridays, and leaving in the
  evening. The campus is busy at midday and empty except for the guards at night.
  Their numbers and hours are placeholders.
- **E** uses what is in front of you: sit on chairs, lab PCs and benches (E or
  a movement key stands up), open and close room doors, search library
  shelves, talk at counters and to people. A prompt under the crosshair says
  what E will do.
- **P → Tasks** lists the tasks: attending a class from your generated
  timetable (with a quick question), the library (find a book by shelf code,
  borrow it, study), the timed book hunt, a CS lab debugging exercise,
  submitting an assignment, office hours, photocopying, the Medical Centre, an
  Auditorium talk, a Seminar Hall session, eating at a cafe, Jummah, relaxing on
  a bench, parking via Gate-3 and a campus explorer checklist. One task at a
  time; markers float over the targets and the HUD shows the next step.
  **P → Messages** has friends inviting you to meet, and **P → Timetable** shows
  your week. Finished tasks are ticked for the session only: nothing is saved
  or scored.
- **P → Games** starts a mini-game where it is played:
  - futsal (3v3, 5v5, quick, or a penalty shootout) on the futsal court;
  - batting at the cricket ground;
  - basketball free throws or a 60-second shootout;
  - badminton on its court, and table tennis in the C block basement;
  - the library book hunt, a CS lab debugging puzzle and a class quiz.

  The left mouse kicks, swings or shoots (hold it for power), the right mouse
  passes, 1–9 answers, and **Esc** always leaves the game. Scores last only for
  the session.

- Sound starts with your first click or key press. Birds by day, crickets at
  night, cafe chatter, the library hush and court sounds depend on where you
  are and the time. Footsteps change with the ground, a bell marks each class
  slot, and a chime plays when the Masjid-side gate opens at Jummah. Everything
  is synthesised in the browser. Settings has master, ambience, effects and
  interface volumes.
- The blocks have brick or modern-panel facades (from campus data) and the
  ground is textured by surface. Each block has an entrance sign with its
  name, plus a notice board, and trees grow on the lawns. Development builds
  start with **Confidence colors** on, so placeholders stand out; turn it off
  in the dev overlay to see the release look.
- **T** opens the time panel: pause, speed (×0.5–×4), and set the day and time.
  At ×1, one real minute is one game hour.
- Buildings, the boundary wall and the closed gates block you.

The development overlay shows FPS, draw calls and triangles, plus the player's
camera mode, position and grounded state. It has toggles for **Confidence
colors** (placeholders show in red), **Labels**, **Collision shapes** and **Free
camera (orbit)**, which gives the M3 overview. Enable **Campus data** to list
the validation warnings. See [M13 status](docs/M13_VERIFICATION.md),
[M12 verification](docs/M12_VERIFICATION.md),
[M11 verification](docs/M11_VERIFICATION.md),
[M10 verification](docs/M10_VERIFICATION.md),
[M9 verification](docs/M9_VERIFICATION.md),
[M8 verification](docs/M8_VERIFICATION.md),
[M7 verification](docs/M7_VERIFICATION.md),
[M6 verification](docs/M6_VERIFICATION.md),
[M5 verification](docs/M5_VERIFICATION.md),
[M4 verification](docs/M4_VERIFICATION.md) and
[M3 verification](docs/M3_VERIFICATION.md).

Open `/dev/tracer` for local image calibration, polygon/gate/entry tracing,
confidence-colored world preview, undo and JSON export. The initial schematic
preview is in pixels and is explicitly not a measured campus. Use **Load campus
JSON** with `data/campus.json` to see the accepted metric site plan. See
[M2 status](docs/M2_STATUS.md).

```sh
npm run typecheck
npm run lint
npm test
npm run validate:campus
npm run build:navmesh   # after any campus or interior change
npm run test:e2e
npm run build
npm run preview
```

`npm run format` formats the scaffold and `npm run format:check` checks it.
The browser tests cover:

- the M3 overview (draw-call and triangle budgets, floor counts, debug toggles,
  orbiting);
- the M4 player (walk, sprint, jump, the V camera switch, and the closed gate);
- M13 realism pass (textured blocks and ground, signs, trees; budget);
- M12 audio (ambience by place and time, footsteps by surface, the Jummah
  cue, the mixer);
- M11 mini-games (each plays to its end, Esc exits every mode, no leaked
  listeners, bodies or objects);
- M10 tasks (every task started from the phone and completed in game, a
  friend meetup from Messages, doors that block when shut, sit and stand);
- M9 NPCs (lunch-peak budget in the cafe, at most 60 agents, guards only at
  night, the navmesh viewer);
- M8 characters (every animation for both avatars, LODs, in-game states);
- M7 interiors (teleport to every room and check its label, interior budget,
  placeholder flag);
- M6 registration (roll warning, every department spawn, save/reload/Continue,
  menus);
- M5 time (clock rate, pause/speed/set-time, the Jummah gate, night readability,
  and the budget with shadows);
- the tracer.

Screenshots are saved to `test-results/m3-*.png`, `m4-*.png`, `m5-*.png`, `m6-*.png`, `m7-*.png`, `m8-*.png`, `m9-*.png`, `m10-*.png` and `m11-*.png`.

`validate:campus` runs Zod, ID/reference, polygon, containment, connector and area
checks. The supplied seed allows explicit warnings for unfinished geometry and
unlinked, unpositioned seed stairs. Curated `data/campus.json`, when present, must
pass M2 site-plan checks (exterior geometry and calibration). Complete interior
checks remain available with `--complete`. See [current validation details](docs/M2_STATUS.md)
and [the M1 baseline](docs/M1_VERIFICATION.md).

```sh
npm run validate:campus -- path/to/campus.json
npm run validate:campus -- path/to/seed.json --seed
npm run validate:campus -- path/to/export.json --site-plan
npm run apply:site-plan -- path/to/export.json
```

Task/NPC files are checked for campus references when present; their gameplay
schemas and content belong to later milestones. `build:navmesh` remains an M9
notice. The M2 site plan (boundary, six block footprints, gates, grounds, courts,
parking, lawns and paths) was traced from satellite imagery and OpenStreetMap
and applied with `apply:site-plan`. Its sources are logged in `docs/ASSET_LICENSES.md`.

M1 tour outputs are private under `reference/tour/` (graph, raw config, locations)
and `reference/photos/` (previews, manifests, coverage and contact sheet).
See [the M1 report](docs/M1_VERIFICATION.md) for findings and script usage.

The folder layout follows `docs/ARCHITECTURE.md`; empty folders contain `.gitkeep`.
Development tools are removed from production builds. No private reference material
is imported or copied into shipped output.

Written for Codex (coding agent). Planner: Claude. Owner: Muhammad Ibrahim.

## Layout of this pack

```
AGENTS.md                      -> copy to repo root
docs/                          -> copy to repo /docs
  PRD.md
  ARCHITECTURE.md
  CAMPUS_SPEC.md
  GAMEPLAY_SPEC.md
  MILESTONES.md
  TOUR_RECON.md
  REFERENCE_COLLECTION.md
  ASSET_PIPELINE.md
  OPEN_QUESTIONS.md
data/campus.seed.json          -> copy to repo /data
reference/maps/student-map.png -> copy to repo /reference/maps (only reference file that is committed)
```

## Source material

- Student-drawn campus map (not to scale): `reference/maps/student-map.png` — gives blocks, departments, rooms, gates, outdoor areas and relative layout.
- Panora 360° tour (Panora's page is marketing text only; it has no department list): https://www.panora.com.pk/work/fast-lahore (tour: https://tours.panoraproperties.com/FAST-LHR/index.htm) — gives scene topology and appearance, not metric geometry.
- Google Maps / satellite imagery — gives real footprints and scale (see CAMPUS_SPEC calibration).
- Official figure: campus is about 12.5 acres (about 50,600 m²), used as a sanity check on calibration.

## First prompt to give Codex

> Read AGENTS.md and every file in docs/ in the order AGENTS.md lists. Then execute milestone M0 from docs/MILESTONES.md only. When its acceptance checks pass, stop and summarize what you did and anything you had to assume.

Then repeat with M1, M2, and so on. Milestones M1 and M2 need small inputs from the owner (see OPEN_QUESTIONS.md).

## What the owner must still supply

1. (Done in M2, 2026-11-20) Satellite-based site plan traced from Esri World Imagery and OpenStreetMap. The owner should confirm the items in `docs/OPEN_QUESTIONS.md` #31–37 (area decision, Gate-2, C/D split, placeholder shops).
2. (Verified in M2) Map top = south, as a 180-degree rotation rather than a mirror.
3. Answers to the blockers in `docs/OPEN_QUESTIONS.md` (department list, gates 1/2/4, upper floors of A and E blocks).
4. Phone photos for places the tour does not cover.
5. Permission from FAST (and Panora, if their imagery is used beyond private reference) before public release.
