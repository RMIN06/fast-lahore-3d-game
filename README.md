# FAST Lahore Campus

A free, single-player 3D walk through the FAST NUCES Lahore campus (Faisal Town), playable in a desktop browser.
Register a student, step out onto the campus and live one day of student life: classes, the library, the cafe, sports, and people with their own timetables.

> **Unofficial student project.** This game is fan-made. It is not made, approved or supported by FAST NUCES.
> Registration is pretend: the roll number and name you type stay in your own browser.

## What is in the game

- **The campus outdoors:** the garden by Gate-5, the central gardens, the open cafe, the sports ground, the parking and six blocks, with trees, flowers, grass, pools and lamps.
- **Inside the blocks:** corridors, stairs, classrooms, labs, the library, the auditorium and other rooms, with furniture and doors you can use.
- **Day and night:** the sun, sky, shadows and lamps follow the game clock. One real minute is one game hour at normal speed.
- **People:** students, teachers, guards and staff who follow a daily schedule. All of them are invented.
- **Tasks:** attend a class, borrow a book, submit an assignment, eat at a cafe, meet a friend and more. Finished tasks are not saved and there are no points or levels.
- **Mini-games:** futsal, cricket (batting), basketball, badminton, table tennis, chess, ludo, a library book hunt, a lab debugging puzzle and a class quiz.
- **Sound:** made in the browser by code. There are no recordings.

### How close is it to the real campus?

The site plan is traced from OpenStreetMap and Esri satellite imagery. The buildings and gardens were modelled in Blender while looking at photos.
Many details are guesses: room layouts, furniture, heights, timetables, opening hours, shop signs and menus.
Open points are listed in [docs/OPEN_QUESTIONS.md](docs/OPEN_QUESTIONS.md).

## Run it on your computer

You need [Node.js](https://nodejs.org) 20.19 or newer (on version 22: 22.12 or newer), and a browser with WebGL and hardware acceleration turned on.

```sh
npm install
npm run dev
```

Open the address that appears in the terminal, choose **New game**, fill in the form and press **Start**.
**Continue** loads your last save. The game saves every minute and when you leave the page.

To make and try the final version:

```sh
npm run build
npm run preview
```

## Controls

The game needs a keyboard and a mouse. Click the view to look around.

| Key          | What it does                                                    |
| ------------ | --------------------------------------------------------------- |
| W A S D      | Walk                                                            |
| Shift (hold) | Run                                                             |
| Space        | Jump                                                            |
| Mouse        | Look around                                                     |
| V            | Switch between first and third person                           |
| E            | Use what is in front of you: sit, talk, open a door             |
| 1 to 9       | Choose an answer in talks, quizzes and menus                    |
| P            | Phone: map, timetable, messages, tasks, games                   |
| M            | Campus map                                                      |
| T            | Time panel: pause, speed, day and time                          |
| Esc          | Pause menu (save, settings, controls, exit). Leaves a mini-game |

Start a mini-game from **P → Games**. The keys for each game are shown on screen while you play:

| Game                    | Keys                                                                                           |
| ----------------------- | ---------------------------------------------------------------------------------------------- |
| Futsal                  | W A S D move, Shift sprint, hold left mouse to shoot, right mouse pass                         |
| Penalty shootout        | Aim with the mouse, hold left mouse for power, let go to shoot. A and D dive when you defend   |
| Basketball              | Aim with the mouse, hold left mouse for power, let go to shoot                                 |
| Cricket                 | Left mouse swings the bat as the ball reaches you                                              |
| Badminton, table tennis | Left mouse hits (timing matters), hold A or D to aim                                           |
| Chess                   | Click or drag a piece, or use the arrow keys and Enter. Right drag turns the view, wheel zooms |
| Ludo                    | Space or a click on the tray rolls, then click a token. Right drag turns the view, wheel zooms |
| Book hunt               | Walk along the shelves, E searches the one you face                                            |
| Quiz, lab puzzle        | 1 to 9 or a click                                                                              |

## Graphics settings

Open **Settings** from the title screen, the pause menu or the phone.

| Choice                  | What it means                                                                                                                            |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Automatic (recommended) | Measures your computer while you play, then raises or lowers the picture in small steps to stay smooth. This is the setting at the start |
| Low                     | Lower resolution, simple shadows, fewer plants and people, shorter view                                                                  |
| Medium                  | Full resolution, better shadows, more plants, grass and people                                                                           |
| High                    | Extra sharp, longest view of the three, pool reflections, soft glow and the most plants and people                                       |

If the game is slow, choose **Low** and close other programs.
The same panel has sliders for master, ambience, effects and interface volume.

## For developers

The game uses TypeScript, React, three.js (React Three Fiber), Rapier physics and recast-navigation.

| Folder     | What is inside                                                              |
| ---------- | --------------------------------------------------------------------------- |
| `src/`     | The game                                                                    |
| `data/`    | Campus plan, details of each area, tasks, talks and mini-game data          |
| `public/`  | Models, textures and the walking map that players download                  |
| `art/`     | Blender and Python scripts that make the models and textures                |
| `scripts/` | Build steps and checks                                                      |
| `tests/`   | Browser tests                                                               |
| `docs/`    | Plan, decisions, open questions and licences                                |
| `unreal/`  | A separate, early Unreal Engine prototype. The browser game does not use it |

### Build steps for the world

The finished files are already in the repository, so you only need these after a change:

```sh
npm run build:outdoor   # after a model in public/world/ was made again
npm run build:navmesh   # after build:outdoor, or after a change to the campus plan or the rooms
```

- `build:outdoor` collects everything solid outdoors (walls, steps, terraces, tree trunks) into `data/details/outdoor.json`.
- `build:navmesh` makes the map that people use to find their way, in `public/navmesh/`.

The models come from Blender 5.3 scripts in `art/`. Some of these scripts also need free (CC0) source files that are not in this repository. See [docs/REALISM.md](docs/REALISM.md).

### Checks

```sh
npm run typecheck
npm run lint
npm test
npm run validate:campus
npm run check:bundle     # after npm run build: total size against the 40 MB limit
npx playwright install chromium   # once, before the browser tests
npm run test:e2e
```

`npm run dev:frozen` runs the same game on port 5180 without live reload, which is better for measuring speed.
In development, a panel on the screen shows frames per second, draw calls and triangles, and has switches for labels, collision shapes and a free camera.
`/dev/tracer` (site plan tool) and `/dev/characters` (people preview) also exist only in development.

More to read: [architecture](docs/ARCHITECTURE.md), [gameplay](docs/GAMEPLAY_SPEC.md), [campus data](docs/CAMPUS_SPEC.md), [decisions](docs/DECISIONS.md) and the [release checklist](docs/RELEASE_CHECKLIST.md).

## Credits

- **Map data:** © OpenStreetMap contributors (ODbL 1.0). Outlines also traced from Esri World Imagery (Source: Esri, Maxar, Earthstar Geographics, and the GIS User Community).
- **Campus layout:** a map drawn by a FAST student was used as a starting point. The author is named on the Credits screen in the game.
- **People:** MakeHuman and MPFB (CC0). **Movement:** Quaternius, Universal Animation Library (CC0).
- **Photo textures of ground, wood and stone:** Poly Haven (CC0).
- **Sign lettering:** Inter by The Inter Project Authors (SIL Open Font License 1.1).
- **Code libraries:** three.js, React Three Fiber, drei, React, Zustand, Zod, Vite and recast-navigation (MIT), Rapier and Draco (Apache 2.0).
- **Buildings, gardens, vehicles, furniture and sounds:** made for this game.

The full list with sources and licences is in [docs/ASSET_LICENSES.md](docs/ASSET_LICENSES.md).
FAST NUCES and its name belong to their owners.
