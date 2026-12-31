# FAST Lahore Campus

A free, single-player 3D walk through the FAST NUCES Lahore campus (Faisal Town), playable in a desktop browser.
Register a student, step out onto the campus and live one day of student life: classes, the library, the cafe, sports, and people with their own timetables.

> **Unofficial student project.** This game is fan-made. It is not made, approved or supported by FAST NUCES.
> Registration is pretend: the roll number and name you type stay in your own browser.

## What is in the game

- **The campus outdoors:** the garden by Gate-5, the central gardens, the open cafe, the sports ground, the parking and six blocks, with trees, flowers, grass, pools and lamps.
- **Inside the blocks:** corridors, stairs, classrooms, labs, offices, prayer areas, washrooms, the library, the auditorium and the large cafe of the F block, with furniture and doors you can use.
- **Real time:** the campus shows the time and weekday it is in Lahore right now, wherever you are. The sun, sky, shadows and lamps follow it. You can also choose a fast day of 24 minutes.
- **Real weather:** with real time comes the real weather in Lahore: clouds, fog, rain, thunder and wind. On the fast day you choose the weather.
- **People:** students, teachers, guards and staff who follow a daily schedule, keep to the paths and go indoors when it rains. Friends greet each other, shake hands, talk and laugh, students drink tea, read, write and type, and people pray in rows. All of them are invented.
- **Tasks:** attend a class, borrow a book, submit an assignment, eat at a cafe, meet a friend and more. Finished tasks are not saved and there are no points or levels.
- **Mini-games:** futsal, cricket (batting), basketball, badminton, table tennis, chess, carrom, a library book hunt, a lab debugging puzzle, a class quiz and about 20 more small games and stories, from street cricket to a motorbike that will not start.
- **Group photo:** stand with friends in the garden and choose who comes, the pose and more. The picture stays in your browser.
- **Sound:** made in the browser by code. Only the footsteps (CC0) and the salams (recorded by friends of the makers, with their permission) are recordings. There is no music, only a plain duff.

### How close is it to the real campus?

The site plan is traced from OpenStreetMap and Esri satellite imagery. The buildings and gardens were modelled in Blender while looking at photos.
Many details are guesses: room layouts, furniture, heights, timetables, opening hours, shop signs, menus and the place of a few outdoor things, such as the car ramp.
Open points are listed in [docs/OPEN_QUESTIONS.md](docs/OPEN_QUESTIONS.md).

## What you need to play

- A desktop or laptop computer with a keyboard and a mouse. Phones, tablets and gamepads are not supported.
- An up-to-date Chrome, Edge or Firefox with WebGL 2 and hardware acceleration turned on. If 3D graphics cannot start, the game says so.
- An internet connection for the first download (under 40 MB) and for the real weather. Without weather news the campus shows a usual day of the season.

You need no account. Who signs in with the university account goes on with the same progress on any computer. Without that your student, your place on campus and your settings stay in your own browser.

## Run it on your computer

You need [Node.js](https://nodejs.org) 20.19 or newer (on version 22: 22.12 or newer), and a browser that can run the game (see [What you need to play](#what-you-need-to-play)).

```sh
npm install
npm run dev
```

Open the address that appears in the terminal.
The real weather comes from a small function that runs only on the published site (`api/weather.ts`), so on your own computer you always see a usual day of the season. The Quran app works on your own computer too; its key is optional (`UMMAH_API_KEY` in `.env.local`).

To make and try the final version:

```sh
npm run build
npm run preview
```

## How to play

1. Choose **New game**, fill in the form, choose real Lahore time or a fast day, and press **Start**. You begin at the door of your department. On your first visit the game opens with a short film, "Proxy!", with your own figure in it. Esc or Space ends it at once; "Watch the intro" in the menu shows it again.
2. Walk where you like. A hint appears when you can use something: press **E**.
3. Press **P** for the phone. It has the map, your timetable, messages, tasks and games.
4. Press **T** to see the time and the weather, or to change to a fast day.
5. **Continue** on the title screen loads your last save. The game saves every minute and when you leave the page.

## Controls

Click the view to look around with the mouse.

| Key            | What it does                                                    |
| -------------- | --------------------------------------------------------------- |
| WASD or arrows | Walk                                                            |
| Shift (hold)   | Run                                                             |
| Space          | Jump                                                            |
| Mouse          | Look around                                                     |
| V              | Switch between first and third person                           |
| E              | Use what is in front of you: sit, talk, open a door             |
| 1 to 9         | Choose an answer in talks, quizzes and menus                    |
| P              | Phone: map, timetable, messages, tasks, games                   |
| M              | Campus map                                                      |
| T              | Time panel: real Lahore time, or a fast day with speed and hour |
| Esc            | Pause menu (save, settings, controls, exit). Leaves a mini-game |

With **Arrow keys turn** in Settings, Left and Right turn you round instead of stepping sideways. In the phone and in
menus the arrows move from button to button and Enter presses it.

Start a mini-game from **P → Games**. The keys for each game are shown on screen while you play:

| Game                    | Keys                                                                                                                                   |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| Futsal                  | W A S D or arrows move, Shift sprint, hold left mouse to shoot, right mouse pass, Space feint, F tackle (with Shift: slide), Esc pause |
| Penalty shootout        | Aim with the mouse, hold left mouse for power, let go to shoot. A and D or the arrows dive when you defend                             |
| Basketball              | W A S D move, hold left mouse to shoot, right mouse fake, Space crossover or jump, F steal, Shift burst, Esc pause                     |
| Cricket                 | Left mouse swings the bat as the ball reaches you                                                                                      |
| Badminton, table tennis | Left mouse, right mouse and Space are three strokes, A D aim, Esc pause                                                                |
| Chess                   | Click or drag a piece, or use the arrow keys and Enter. Right drag turns the view, wheel zooms                                         |
| Carrom                  | Aim with the mouse or the keys, hold left mouse or Space for power, let go to flick                                                    |
| Book hunt               | Walk along the shelves, E searches the one you face                                                                                    |
| Quiz, lab puzzle        | 1 to 9 or a click                                                                                                                      |

## Time and weather

| Choice                | Time                                                                                                                                           | Weather                                                               |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| Real Lahore time      | The hour and weekday in Lahore now, with the sun of today's date. The setting of players who began before the fast day became the first choice | The real weather in Lahore, renewed every 15 minutes                  |
| Fast day (24 minutes) | The setting for new players. One real minute is one game hour. In the time panel you can pause, change the speed and set a time                | You choose in the time panel: fine, cloudy, fog, rain or thunderstorm |

Choose on the registration page, in **Settings** or in the time panel (**T**).
At night in Lahore the campus is dark and almost empty. Choose the fast day to see it in daylight.
On a fine day in winter (December to February) the fast day begins with some mist on the ground.

The game asks only for the weather at the campus. It never asks where you are.

## Settings

Open **Settings** from the title screen, the pause menu or the phone.

| Picture quality         | What it means                                                                                                                            |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Automatic (recommended) | Measures your computer while you play, then raises or lowers the picture in small steps to stay smooth. This is the setting at the start |
| Smooth                  | The lightest picture, without sun shadows, for slow computers                                                                            |
| Low                     | Lower resolution, simple shadows, fewer plants and people, shorter view                                                                  |
| Medium                  | Full resolution, better shadows, more plants, grass and people                                                                           |
| High                    | Extra sharp, long view, pool reflections, soft glow and many plants and people                                                           |
| Ultra                   | The best picture, for computers with a strong graphics card                                                                              |

- **Automatic aims for** 30, 45 or 60 frames per second.
- **Show FPS while playing** puts a small counter in the corner. During a game, Settings also shows the speed you have now.
- **Fine-tune the picture** sets one thing apart from the rest: sharpness, shadows, trees and grass, people, view distance, or glow and reflections.
- **Time on campus** is real Lahore time or a fast day.
- **Volume** has a main slider and one each for ambience, effects and interface.

If the game is slow, choose **Automatic** or **Smooth** and close other programs.

## For developers

The game uses TypeScript, React, three.js (React Three Fiber), Rapier physics and recast-navigation.

| Folder     | What is inside                                                              |
| ---------- | --------------------------------------------------------------------------- |
| `src/`     | The game                                                                    |
| `api/`     | Two small functions for the published site: the weather, and the Quran text |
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
npm run build:licences  # after a change of the libraries: the licence texts in public/licences.txt
```

- `build:outdoor` collects everything solid outdoors (walls, steps, terraces, tree trunks) into `data/details/outdoor.json`, and notes what is paved, grass or planted in `data/details/ground.json`.
- `build:navmesh` makes the map that people use to find their way, in `public/navmesh/`.

The models come from Blender 5.3 scripts in `art/`. Some of these scripts also need free (CC0) source files that are not in this repository. See [docs/REALISM.md](docs/REALISM.md).

### Checks

```sh
npm run typecheck
npm run lint
npm test
npm run validate:campus
npm run check:bundle     # after npm run build: first download against 40 MB, everything against 50 MB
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
- **Weather:** [Weather data by Open-Meteo.com](https://open-meteo.com/) (CC BY 4.0), turned into clouds, fog and rain by the game.
- **Quran:** text from [Tanzil.net](https://tanzil.net) (CC BY 3.0), translations via [quran.com](https://quran.com), both through [UmmahAPI](https://ummahapi.com). **Arabic typeface:** Amiri Quran (SIL Open Font License 1.1).
- **People:** MakeHuman and MPFB (CC0). **Movement:** Quaternius, Universal Animation Library (CC0).
- **Photo textures of ground, wood and stone:** Poly Haven (CC0).
- **Sign lettering:** Inter by The Inter Project Authors (SIL Open Font License 1.1).
- **Code libraries:** three.js, React Three Fiber, drei, React, Zustand, Zod, Vite and recast-navigation (MIT), Rapier and Draco (Apache 2.0).
- **Buildings, gardens, vehicles, furniture and sounds:** made for this game, except the footsteps (CC0 recordings) and the salam voices (recorded for this game).

The full list with sources and licences is in [docs/ASSET_LICENSES.md](docs/ASSET_LICENSES.md).
FAST NUCES and its name belong to their owners.
