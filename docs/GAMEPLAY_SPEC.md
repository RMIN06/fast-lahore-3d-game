# GAMEPLAY_SPEC

Tone: realistic simulation. No progression (no XP, levels, unlocks, achievements, persistent scores).

## 1. Registration and spawn
Fields: **Roll number** (required), **Display name** (optional), **Department** (required dropdown), **Avatar** (male/female + skin tone, hair, outfit color).
- Roll number is cosmetic and fictional. Soft-validate against the FAST pattern `^\d{2}L-\d{4}$` (e.g. `00L-0000`) and warn, do not block, if it differs.
- Nothing leaves the browser. Stored in `localStorage` under a versioned key.
- Department -> `Department.spawnAnchor` in `campus.json`: the player spawns outdoors at that department's main entrance, ground level, at the start time (default 08:30 on a weekday).
- **The very first visit** (nothing stored in this browser) begins with the opening, "The last night" (`src/opening/`): a film of about 70 seconds with nothing to press. On a phone in the dark the messages of a friend come in one after the other (about 6 seconds); while the campus still loads, the friend calls and a ring round the name closes. Night, storm, F Block: Chacha Rafiq with his torch, somebody who runs with the last box, hides from the light ("must be a cat"), puts the box down, runs to the red button and presses it. Black: "Four years earlier". On Monday, 11:04, a stranger asks for a block; both are lost, they talk, shake hands, "Remember me. And have a good time at FAST!", and the camera goes into the eyes of the player. Nobody walks to the block. A man sees it with Ali, a woman with Hira. Roman Urdu with English below. **Space does nothing. Esc** ends the messages at once; in the film Esc twice within three seconds goes on to the next part (night, morning, game), never past the whole story. Nothing of it is saved, and it comes once.
- **Best results:** each sport keeps the best result of every way to play it in this browser and tells it on the result card. Games that were left and games with friends do not count. Rules: `src/systems/best-results.ts`.
- Proposed mapping (confirm in OPEN_QUESTIONS): Computer Science and related programs -> C Block; Civil -> B Block; Electrical -> D Block; Management -> D Block (2nd floor is the Management floor).

## 2. Controls (desktop)
| Input | Action |
|---|---|
| WASD or arrows | Move. Both sets work together. With the setting "Arrow keys turn" (off at first), Left and Right turn the player while exploring and in games with free movement; A and D still step sideways |
| Mouse | Look (pointer lock) |
| Shift | Sprint (hold) |
| Space | Jump (small, disabled indoors) / context action where a mini-game says so |
| V | Toggle first/third person |
| E | Interact (doors, sit/stand, talk, use, start task) |
| Left mouse | Primary action in mini-games (kick, swing, shoot, serve) |
| Right mouse | Secondary action (pass, aim, block) |
| Hold Left mouse | Charge power in mini-games |
| F | Flashlight/phone light at night |
| P | Phone (map, timetable, messages, tasks) |
| M | Campus map (full screen) |
| T | Time panel (pause, speed, set time) |
| Esc | Pause menu / release pointer lock / exit mini-game |
| 1-9 | Dialogue options / menu choices |
| Arrow keys, Enter (phone, menus, talks) | Move between buttons, tabs and choices; press the chosen one. Text fields, lists and sliders keep their own arrow keys (Tab moves on), and so does anything inside `data-arrows="own"` |
Controls live in one table in `src/systems/input-map.ts`, layered by context (explore, dialogue, minigame, menu); inputs never conflict across layers. Rebinding is a stretch goal.

## 3. Cameras
- First person: eye height 1.65 m (male) / 1.58 m (female), head bob subtle, FOV 75.
- Third person: shoulder-follow, collision-aware spring arm, character visible, FOV 65.
- Switch is instant, preserves facing. Indoors the third-person arm shortens to avoid clipping walls.

## 4. Time and day/night
- By default the campus shows the real time and weekday in Lahore, wherever the player is.
- A "Fast day" can be chosen instead: 24 in-game hours = 24 real minutes (1 real minute = 1 in-game hour), adjustable in the time panel (pause, x0.5, x1, x2, x4, set time).
- With Lahore time comes the real weather in Lahore (clouds, fog, rain, wind); on the fast day the player picks it in the time panel. In the rain people wait indoors.
- Winter mornings (December to February, about 6:00 to 9:30) have a soft ground mist that thins out as the sun climbs: on the fast day when the weather is "fair", and on Lahore time only while the real weather could not be loaded. Real weather alone decides when there is any.
- Sunrise, sunset and the height of the sun are those of Lahore on today's date. Dusk/dawn transitions, stars/moon at night.
- Lights: lamp posts, corridor lights and window glow switch on at dusk; interiors keep consistent artificial lighting.
- Weekdays matter: Monday-Friday classes; Saturday light activity; Sunday campus quiet (guards only).
- **Jummah:** Fridays around 13:10 (per the campus map) the gate by the Masjid opens, a notice says so without a sound, and NPCs flow toward the Masjid. They reach the gate after it opens and are back before it closes; on the fast day they eat afterwards. At other times that gate is closed.
- Night: very few NPCs (guards, a few late students), cafes closed.

## 5. HUD and phone
- HUD: walking about, only the small map (lower left) and the dot in the middle. Health, stamina, confidence, DC notices, news, task and place come when they change and go again; what E does stands beside the middle. Holding Tab shows everything, with day, time and direction. New parts write to `src/ui/hud/store.ts` (`tell`, `setStamina`, `setHunt`).
- Phone (P): **Map** (current position, block labels), **Timetable** (generated class schedule for the player's department), **Messages** (friend NPCs invite you to meet), **Tasks** (list of available/active tasks), **Settings shortcut**.

## 6. Tasks (all data-driven in `data/tasks.json`)
Each task: id, title, description, location anchor(s), time window, steps, completion condition. Completion is session state only.

**Educational / daily life**
- Attend a class: go to your timetable room, sit, a short NPC lecture with a quick multiple-choice question.
- Library visit: find a book by shelf code, borrow it at the desk, study at a desk (quiet zone rules).
- Library book hunt: timed search by call number (also a mini-game).
- CS lab session: sit at a lab PC, solve a short debugging puzzle.
- Submit an assignment at the Academic Office (F Block, 1st floor).
- Visit a faculty office (F Block, 1st floor) during office hours.
- Print/photocopy notes at the books and photocopy shop in the F Block cafe.
- Medical Centre visit (C Block, ground floor) - short scripted interaction.
- Attend a society event or talk in the Auditorium (C Block, ground floor).
- Seminar hall session (C Block, 2nd floor).

**Social / fun**
- Meet a friend: a friend NPC messages a time and place; show up and chat (dialogue tree), optional hangout actions (sit on lawn bench, grab a drink).
- Eat/drink: order at the F Block cafe, the open cafe, or Fresh Friez (Gate-5 side); sit and eat.
- Play mini-games at the courts and grounds (below).
- Pray at the Masjid; attend Jummah on Fridays.
- Relax on lawn benches, wander the Highway path, people-watch.
- Arrive by bike/car: enter via Gate-3 (motorbikes) or Gate-2 (cars) and park (Basement-2 student car parking, bike parking).
- Campus explorer: visit named landmarks (no rewards, just a checklist in the phone).

## 7. Mini-games
- **Futsal / football** (futsal court): 3v3 or 5v5 vs NPCs, two halves of 45 seconds, 2, 5 or 10 minutes, three levels, all chosen on one screen; penalty shootout variant. A ball wholly over the line is a kick-in, a corner or a goal clearance. Usual view from the side line, with the keys alone: W A S D or the arrows run, J pass (without the ball hold it to win it), hold K and let go to shoot (without the ball slide), Space trick, Shift sprint, L change player. View from behind: hold the left mouse and let go in the green to shoot at the mark (header or volley when the ball is in the air), right mouse pass to the named friend, Space trick, F tackle, Shift + F slide, E change player, Shift sprint. Penalties: W A S D or the mouse move a ring, hold K to shoot, A and D dive. Esc pause.
- **Cricket** (cricket ground): chase a target or defend one (2, 5 or 10 overs, three levels, target chosen or random), or a whole match with a toss. Everything is set on one screen before the teams walk in. Batting: a bar runs from the hand of the bowler; turn the arrow to the green side and click in the green: left is a four, right is a six; the wrong side is left to luck. W and S choose the foot before the hit and run or go back after it; Space blocks, Shift and click is the special stroke. A late thin edge can go to the keeper. Eight kinds of balls. Bowling: set the mark, hold for the run-up, let go in the green; every batter has a ball he likes least, and a tip names it. Key 9 changes the field, F draws your own with five men. The light is chosen before the match: as outside, a dark night or all floodlights on. After an appeal the umpire decides and may be wrong; who loses the decision can ask for a review. The landing spot shows from the run-up (hard: only at its end). Two invented commentators speak English and Urdu, both, one or none. Esc pauses: resume, restart, commentary, leave.
- **Basketball** (court): free-throw and 60-second shootout.
- **Badminton** (court): 1v1 vs NPC rally, simple timing/aim.
- **Table tennis** (C Block basement): 1v1 vs NPC.
- **Chess** (Student Centre, place not confirmed): against the computer, three strengths, all rules including threefold repetition and fifty moves. Hint, take-back, draw offer, resign. Mouse or keyboard alone; C switches between the seat and the top view.
- **Carrom** (Student Centre, at two of its tables, place not confirmed): against the computer at three levels or two players on one computer. White or black coins, the queen with its cover, fouls with due coins.
- **Chai rush** (F Block cafe, behind the counter): tea, samosas, parathas and cold drinks for people who lose patience, with exact change; a week of faster days, a Friday rush, or calm practice.
- **Free your motorbike** (bike parking, place not confirmed): a sliding puzzle with bikes and carts, each yard with a known shortest solution, undo and hints.
- **Street cricket** (bike parking, place not confirmed): tape ball in three short rounds with house rules: on the full to a wall is out, one hand after one bounce is out, a lost ball counts three.
- **The bike won't start** (bike parking, place not confirmed): kick a friend's dead motorbike, listen, look, repair it by hand, then ride a lap of honour.
- **Library book hunt**: described under tasks. **CS lab**: repair small programs against the clock. **Class quiz**: a paper on the desk, with a neighbour who may be wrong.
- **Class games**: **Don’t get caught** (use the phone while the teacher writes; two chances, every look is heard first), **Paper throw** (one seat, five targets), **Presentation day** (hold your nerve before the class), **Attendance rush** (run to the class before your name is called).
- **Campus stories** (phone, Games; or the offer at the place): project demo in Block D, exam week (three days, goes on later), Catch the whisper, campus radio with prank calls, society week, farewell day. Each holds its own hour and weather and puts the player's back at the end or at Esc. All people, societies and events are invented.
- **Mystery**: the pieces of a torn photo and twenty hidden things on the whole campus.
- **Bomb F Block**: a film scene with four comic toy boxes to find, an empty block, a safe line and a big fall. Uses the bombs earned elsewhere.
- **Driving**: E at any parked car or motorbike; C changes the view.
- **Around the campus** (from the phone anywhere, or offered when it fits; best results are kept in the browser): **Rain dash** (carry an assignment from cover to cover; a roof turns the umbrella back), **Picture hunt** (find the place of five pictures and take the same photograph), **Lost in the fog** (find a friend by voice and claps on a foggy evening, three rounds), **Ghost race** (three routes against your own best run), **Kites** (F-Block ground, three rivals, by day or at sunset), **Campus after dark** (four switch boxes repaired by hand, one torch).
**Start, goal and Esc:** a start card, one goal line at the top, and Esc with Go on, Start again and Leave. Every start or setup screen offers "Watch tutorial" (T), a short animated film. While playing, keycaps at the edge show the keys that work now.
**Confidence and progress:** each DC notice takes a third of the confidence; the third in one visit is WASTED and takes missions, points and bombs. Name, settings, photos and bookmarks stay.

Each mini-game is an isolated module under `src/minigames/<name>/` with a start/stop interface, its own input layer, and its own tests for rule logic.

## 8. NPCs
- Archetypes: student (various looks), faculty, guard, cafe staff, librarian, medical staff, shopkeeper, friends (named, 4-6, with dialogue trees).
- Schedules derive from the timetable and campus hours: arrive via gates, walk between blocks via the Highway and paths, attend classes, eat, hang out, play, pray, leave.
- Density by time: peak between classes (10:00-13:00), light at early morning/evening, minimal at night.
- Behavior near the player: avoid collisions, queue at the cafe/library desk, idle animations (talking groups, phone use, sitting).
- The F Block cafe is full from about 12:30 to 14:00: guests come one after the other, some stand in the line at the counter, friends sit at the same table on its real chairs, and people walk round the tables. A fixed share of the students of the day eats there, the others go to the open cafe and the lawns. Times and shares are placeholders (OPEN_QUESTIONS #46). On the fast day a step takes a minute, so guests have their classes in Block F then and half of them skip the line.
- Daily prayers: at Zuhr, Asr and Maghrib three to eight people who are near a prayer place stand in its first row, pray together (standing with folded hands, bowing, prostrating, sitting) and go on with their day. Women pray in the girls' areas, men in the others and under the big tree; nobody leaves a class for it, in the rain the tree stays empty, and on Fridays the men's prayer at noon is Jummah. A mat the player stands on is left to them, and the player prays with the same movements. They do not look at the player. Times are placeholders (OPEN_QUESTIONS #46): Zuhr shortly after 13:00, Asr and Maghrib after the sun of the season. On the fast day a prayer is shorter, and Jummah may only leave time to stand.
- Dialogue is scripted JSON trees; no live AI dependency in v1.

## 9. Audio
- Ambient layers by zone and time (birds in the day, crickets at night, Highway foot traffic, cafe chatter, library hush, corridor reverb, court sounds, ball impacts).
- Footsteps by surface (grass, paving, tile, stairs, carpet).
- Class bell; door sounds; UI sounds.
- **No instrumental music** (owner, 24 December 2026): no tunes, notes or instruments anywhere, and no option for them. The only exception is a plain duff: four calm rhythms in the phone app "Duff" (off until started, silent for Quran, prayer and Jummah), some of the pauses of the campus radio, and strokes when something is won or lost. Everything else is the sound of a real thing, a voice, a clap, a click or a knock. `src/systems/sound-rule.test.ts` holds the list.
- Sources: CC0/own recordings, plus procedural Web Audio for wind/room tone. The owner can record real campus ambience on a phone for authenticity; see ASSET_PIPELINE.

## 10. Characters
Two base bodies (male, female) with simple customization, a shared humanoid skeleton and animation set: idle, walk, run, jump, sit, stand-up, talk gestures, kick, swing (bat/racket), throw, wave, eat/drink. Characters are also reused for NPC archetypes via outfit/hair variants. See ASSET_PIPELINE.
