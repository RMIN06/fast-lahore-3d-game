# Decisions

## M0 — 2026-10-25

- Follow the decided React 18 / R3F stack. Install only dependencies used by M0; physics, navigation, audio, and campus schemas arrive in their owning milestones.
- Ground and cube are technical test primitives, not representations of campus entities. No campus facts or coordinates were added.
- `validate:campus` currently checks only seed JSON readability and object shape, explicitly reporting that M1 owns semantic validation. Do not interpret M0 passing as validated campus data.
- Expose `build:navmesh` now but fail with an actionable M9 notice rather than generate a misleading artifact.
- The development overlay is dynamically imported only in Vite development mode and removed from production builds. Its metrics update twice per second; the spin control uses Zustand.
- Keep only `reference/maps/student-map.png` eligible for Git. All other reference files remain private, including future files under `reference/maps/`.
- No deployment or Git commit is included in this scaffold task; the supplied planning pack was initially untracked.

## M1 — 2026-10-25

- Validate the supplied seed without rewriting map-derived entries. Preserve its documented provenance and metadata fields in a strict Zod schema; shared types are inferred from it. Boundary/gate nulls and absent gate headings reflect the actual seed. They are unresolved warnings in seed mode and errors in curated mode.
- Self-only stairs with null positions are explicit inventory placeholders. Missing reciprocal links warn only for that undeveloped seed case. Otherwise missing links are errors; curated data always requires links. No stairs or floor positions were invented.
- Geometry checks run on every supplied polygon, even in seed mode. Null geometry does not bypass schema, ID, reference, supplied-polygon or area errors. Use polygon-clipping for complete polygon intersection/difference tests, including concave boundaries and contained footprints; shared edges may touch without positive-area overlap. Test geometry is synthetic and lives in a fixture, not campus data.
- Floors are unique per building; entry IDs per building; connector IDs per floor. Gates, buildings, areas, departments, anchors and space IDs are globally unique. This matches the seed's recurring G/B1 floors and stairs-G connectors.
- No PropGroup contract exists in CAMPUS_SPEC. Accept the existing empty list; reject nonempty opaque prop data until the contract is agreed. Record the question rather than inventing a permanent schema.
- Audit explicit reference keys recursively in optional task/NPC documents, without implementing their behavior schemas or creating fictional content. Supported keys are documented in M1_VERIFICATION.md; later schemas must declare any additional reference-bearing fields.
- Load the validated seed into development diagnostics only at M1. World builders will consume curated campus.json in later milestones. No reference file is fetched or imported by the app.
- Tour host access succeeded. Use literal AST parsing of the observed 3DVista config and locale labels, never eval downloaded scripts. Extract explicit adjacency and hotspot playlist targets; do not use tour distances as measurements or playlist order as walking connectivity.
- Add only the unambiguous named Gate-2 discovery to the seed, with source tour, estimated confidence and null position. Map other scenes conservatively and report conflicts; no floor counts, numbered room matches, cafe locations or gate equivalences were guessed.
- Collect up to eight small thumbnail previews per uniquely mapped entity at no more than one request per 1.1 seconds. Keep all config, previews and reports under ignored reference directories; manifests mark unknown licenses and prohibit texture reuse. Previews are not counted as adequate detail photos.

## M2 — 2026-10-25 (in progress; source correction needed)

- Implement the independent tracer workflow while source geometry is being checked. Do not manufacture a metric campus by uniformly scaling the schematic to the expected acreage or assigning OSM labels without corroboration.
- The owner authorized searching OSM. Its current boundary fails the area check and separately identified D/F outlines and gate positions are missing. Keep this snapshot as private reference; no ODbL-derived geometry ships or overwrites the seed.
- Use an explicit site-plan validation stage for M2: exterior geometry/calibration is required, interior geometry remains a reported warning until M7. The complete-campus mode and all semantic checks remain available. This corrects M1's premature requirement that a first exterior export already contain every interior polygon and stair position.
- Preserve the established campus schema. Trace evidence uses existing meta.calibration fields; browser files remain local object URLs. Draft downloads and final accepted exports are separate actions. Only a validated CLI operation writes data/campus.json, with a backup and atomic replacement.
- The initial debug view shows seed pixel boxes rather than synthetic meter coordinates. Missing geometry remains missing. Placeholder is the tracing confidence default; the owner must explicitly choose stronger confidence from their evidence.
- Reuse the scaffold's dark palette and plain controls; no component library or stack changes. 21st context/search/review were attempted; catalog search was unauthorized (HTTP 401), so no external components were retrieved.

## M2 — 2026-11-20 (site plan traced and accepted)

- **Metric source.** Use a north-up Esri World Imagery z19 mosaic as the calibrated image and register the OpenStreetMap (ODbL) snapshot on it to identify buildings.
  - Google Maps imagery is not traced, because its terms prohibit it.
  - Scale comes from three great-circle reference distances on the tile georeference (map-ruler equivalent). OSM's own coordinates give an independent area check (42,482 m² vs 42,484 m²).
  - The mosaic and raw OSM files stay private.
- **Geometry sources.**
  - OSM outlines are used where they match the imagery: the boundary, A, B, E, badminton and the Masjid.
  - Imagery is traced where OSM is missing or stale: F, the cricket ground, courts, parking, lawns, paths and gates.
  - OSM's single "CS Block" L-shape is split into C (west wing) and D (south wing) along the wing's east wall line. Both are marked `estimated`.
  - Placeholder confidence is used for anything not identifiable in the imagery: New Cafe, Fresh Friez, Book PhotoCopy and Gate-2.
- **Boundary-area band widened from ±15% to ±20%.** This was approved by the contributor running M2, and the project owner should confirm it (OPEN_QUESTIONS #31).
  - The walled campus measures 10.5 acres; the published figure is 12.5 acres.
  - The check exists to catch a wrong scale, and ±20% still does. The boundary was not stretched to fit.
  - Changed in `src/systems/campus-validation.ts` (`BOUNDARY_AREA_MIN`/`MAX`), with a unit test of both edges.
- **Gate heading convention.** `heading` is the compass bearing (degrees clockwise from true north) a person faces when walking into campus through the gate.
- **Orientation.** The student map's top is south, and it is a 180° rotation of the real layout, not a mirror. `mapToWorld` is kept for schematic display only; metric positions come from `meta.calibration`.
- **No structural changes to the seed.** Seed labels, IDs and the room inventory are unchanged. Map-relative names (for example "South lawns", which lie north of A) are explained in `notes` rather than renamed.

## M3 — 2026-11-20

- **Greybox, not final looks.** Buildings are extruded floor by floor, with a thin gap that makes the floor count readable. Basements stay underground and are not drawn. Facades, materials and shadows belong to M5 and M13.
- **Additive schema fields** (optional, so existing data stays valid):
  - `buildings[].floorsConfidence` lets the data say that A's and E's floor counts are unknown. Without it, the M3 rule "A: unknown → placeholder" could not be shown.
  - `meta.defaults.boundaryWallHeight` (2.5 m) and `gateWidth` (6 m) are rendering placeholders. They live in data rather than code (OPEN_QUESTIONS #38).
- **Pure logic in `src/systems/campus-geometry.ts`** covers floor stacks, wall segments with gate openings, colliders and camera framing. The three.js geometry builders are in `src/world/campus-meshes.ts`, and `CampusScene.tsx` stays thin.
- **Colliders as data now, physics in M4.** `staticColliders()` returns simplified shapes built from footprints and wall segments, never from render meshes: building prisms and wall boxes. Rapier is not installed until M4, which owns movement and collision. A debug toggle draws the shapes.
- **Confidence colours are on by default** in the dev overlay, so placeholders (A and E floor counts, placeholder areas and gates) stay obvious. A block shows the weaker of its footprint confidence and its floor-count confidence. The inner campus ground stays neutral so traced areas remain visible.
- **Labels use drei `Html`** (DOM elements, no extra draw calls), so no font file has to be fetched.
- **The M0 test scene and its spin toggle were removed.** The smoke test now checks the M3 acceptance criteria instead.

## M4 — 2026-11-20

- **Rapier is used directly (`@dimforge/rapier3d-compat`), not through `@react-three/rapier`.**
  - It is the same physics engine that `@react-three/rapier` wraps.
  - Calling it directly keeps the controller and world in plain TypeScript (`src/systems/`). The "walk from Gate-5 to every block without passing through anything" check can then run as a fast headless unit test.
  - The R3F component only wires input and the camera.
- **Building colliders are side-wall triangle meshes generated from footprints**, not from render meshes, so concave footprints are exact. The boundary wall and the closed gate barriers are boxes.
  - Gates are closed for now: there are no off-campus areas (PRD §2).
  - Opening the Masjid gate at Jummah belongs to M5 and M12.
- **Player numbers** not given by GAMEPLAY_SPEC:
  - capsule radius 0.3 m, height 1.75 m;
  - walk 1.6 m/s, sprint 4.8 m/s, jump 3.6 m/s;
  - autostep 0.30 m, slopes up to 40°;
  - a 60 Hz fixed timestep.

  The eye height of 1.65 m comes from the spec.

- **Rapier's snap-to-ground is disabled.** In rapier3d-compat 0.21 it made a resting capsule sink through the ground slab; a regression test reproduces this. Gravity alone handles stepping down.
  - The controller also takes one world step on creation, because Rapier's scene queries don't see new colliders until then.
  - While sprinting the capsule settles up to about 7 cm into the ground slab, then recovers. Tests allow 10 cm; falling through would be metres.
- **Placeholder block entrances.** One `main` entrance per block, on the side the student map marks with entry points, at the midpoint of the longest facade there, marked `confidence: "placeholder"`. Entries gained optional `confidence` and `notes` fields.
- **The camera starts in first person.** The M3 orbit overview stays available as the dev overlay's "Free camera".

## M5 — 2026-11-20

- **Clock rate:** one game minute per real second at ×1 (24 real minutes per day, GAMEPLAY_SPEC §4).
  - Monday 08:30 is the start for new players until the owner answers OPEN_QUESTIONS #20.
  - A single shared clock is advanced in the render loop and published to React 4 times a second.
- **Simplified sun path:** rises at 06:00 due east, sets at 18:30 due west, with a 58° noon elevation (equinox at Lahore).
  - Seasonal variation is a stretch goal in the spec.
  - The moon is simply opposite the sun.
- **Gates follow campus data.** A gate with an `opens` rule is open only in that window: the Masjid-side gate, Fri 12:45–14:00. While open, its leaf hides and its collider is disabled. Gates without a rule stay closed (no off-campus areas).
- **Lamp posts are procedural placeholders** placed from campus data (entrances, gates, path edges), because no lamp positions exist and the PropGroup format is still undefined (OPEN_QUESTIONS #26, #40).
  - Lamp light is faked with additive ground pools rather than many real point lights, to keep within the frame budget.
- **Window bands are procedural** (one band per floor, panes 3 m apart) until the M13 realism pass. Shared walls get no windows.
- **One sun shadow map** (2048², an 80 m box following the player) rather than two cascades. It is simpler, and it holds the budget at about 40 draw calls. Cascades can be added in M14 if needed.
- **Night readability** comes from a moonlit blue ambient light, moonlight, lit windows and lamp pools. An e2e test checks that the night frame is darker than noon but not black.
- **Overlay checkboxes no longer swallow game keys.** Keyboard input is ignored only in text-entry fields.

## M6 — 2026-11-20

- **Spawn anchors** are derived from data: 3 m outside each department block's main entrance, facing it, with `confidence: "placeholder"`, because the entrances are placeholders. Anchors gained optional `confidence` and `notes` fields. Department-to-block mapping follows the seed: CS uses C, Civil uses B, EE and Management use D.
- **Save versions.** v1 is the shape ARCHITECTURE §6 describes (`timeOfDay` only). v2 (current) stores the weekday and minutes that M5 introduced, plus camera yaw and `savedAt`.
  - The key is versioned (`fast-lahore.save.v2`). Legacy keys are migrated forward and removed.
  - Unknown, future or corrupt saves never crash: the title screen reports them, and New game still works.
- **Autosave** runs every 60 s, when the page is hidden or closed, and on Exit to title, so "reload + Continue" works even without a manual save.
- **Settings** are stored separately (`fast-lahore.settings.v1`) and also inside each save.
  - Graphics presets change resolution and sun shadows only, for now.
  - Volume is stored ahead of M12 audio.
- **Overlays** (pause, settings, time, phone, map) share one state. Any open overlay switches input to the menu layer and releases the mouse. The pause menu and Settings also pause game time; the time panel, phone and map don't.
- **Avatar heights:** eye height comes from GAMEPLAY_SPEC (1.65 m male, 1.58 m female), and the capsule is 0.10 m taller than the eyes.
  - Skin tone, hair, and outfit options are a small placeholder set until the M8 character models.
  - Hair is stored but not yet visible.
- **Department list** is limited to the four departments in campus data (OPEN_QUESTIONS #7).

## M7 — 2026-11-20

- **Interiors are generated at load time from campus data, not stored.** No real floor plans exist.
  - Writing generated room polygons and stair positions into `data/campus.json` would make it look curated when it isn't. So the generator (`src/systems/interior.ts`) runs from the floor and room lists, footprint and entrance.
  - Its output is treated as **placeholder layout** everywhere: debug tint, docs and HUD context.
- **Layout recipe:** the largest building-aligned rectangle inside the footprint; a vestibule from the main door; an entrance hall with the stair shaft; and a corridor spine with rooms in strips on both sides (one side when narrow).
  - "left" and "right" from the map notes choose the strip, with `order` running along it.
  - "front", "middle" or no side are balanced across strips: the reference frame for those notes is unknown (OPEN_QUESTIONS #9).
  - Open-hall, parking and custom floors become one open room.
- **Stairs are stacked straight ramps (about 30°) in one shaft per block, with rails.** The rail beside the steps slopes with them, drawn and as a collider. No stair positions exist in the data, and ramps are robust with the M4 kinematic controller (steps up to 0.3 m, slopes up to 40°). Real stair geometry, and lifts if any, can replace them once plans or photos arrive (OPEN_QUESTIONS #10).
- **Basements need the ground to have holes.** The ground collider becomes a triangle mesh with holes under each interior rectangle. The facade collider gets a 3 m × 2.7 m opening at the main door; the rest of each block stays solid.
- **Door plates are a canvas texture atlas, one per block.** This avoids runtime font downloads and costs one draw call per block.
- **Interior rendering streams in** within 25 m of the door or while inside, and out beyond 60 m. Physics for all interiors stays loaded, because the colliders are cheap.
- **Entry transition:** a 0.45 s fade, hiding the block's exterior shell, and indoor ambient light.
- **Delivery order F, D, C, B, A, E** is enforced with `INTERIOR_BLOCKS` in `src/world/interiors.ts`, one commit per block. Blocks not yet listed stay solid.
- **Library (E):** its floors and layout are unknown (OPEN_QUESTIONS #5, #11, #23), so it gets the same placeholder treatment as an open hall. The "hero treatment" (real reading halls, shelves, issue desk) waits for owner input and the M13 realism pass.
- **Test tooling:**
  - The Vite dev server ignores `test-results/`, `playwright-report/`, `reference/` and `docs/`. A mid-run reload sent a long e2e test back to the title screen.
  - Interior e2e tests run on the Low preset in an 800 × 450 viewport, because headless software rendering is fill-rate bound.

## M8 — 2026-11-20

- **Procedural characters (own work) instead of waiting for owner models.**
  - Third-party downloads need explicit approval of a specific source.
  - A code-built skeleton with rigid-skinned primitives and procedural clips meets the acceptance checks, and owner glTF models can replace it in `CharacterRig` later (OPEN_QUESTIONS #45).
- **Animation runs in pure TypeScript** (`src/systems/character.ts`), not three.js `AnimationMixer`. This keeps it unit-testable: the foot-sliding test runs forward kinematics headless.
- **Walk and run use leg IK, with the phase driven by distance moved**, so feet stay planted at any speed. Gaits are sized to the leg's reach, including hip bounce.
- **One merged SkinnedMesh per LOD (one draw call),** sharing one skeleton, so NPC crowds in M9 stay within the draw-call budget.
- **First person uses the hidden-body policy.** First-person arms would need hand animation that real models will provide.
- **Sit, kick and swing are triggered from the dev overlay** until seats (M10) and mini-games (M11) exist.

## M9 — 2026-11-20

- **One multi-level navmesh, not outdoors plus one per floor with off-mesh links** (as MILESTONES and ARCHITECTURE suggested).
  - The M7 stair ramps are real walkable slopes in the collider geometry, so Recast connects every floor and basement through the ramps and doorways by itself. No hand-placed links can drift out of date.
  - A single `NavMeshQuery` and `Crowd` serve the whole campus, so a path from a gate to a third-floor room is one query.
  - Tests prove every one of the 106 rooms is reachable from Gate-5.
- **The bake uses the physics colliders as input** (`campusPhysics`), so the walls NPCs avoid are the walls the player collides with. The committed bake is checked against a hash of its input.
- **Agent radius 0.3 m with 0.15 m cells.** Coarser cells or a wider radius eroded the generated doorways shut (60 of 106 rooms became unreachable).
- **Crowd agents only near the player (≤ 60 within 90 m); everyone else is abstract,** moving along the same navmesh path at walking speed. Promotion and demotion keep position and goal, so nothing pops or teleports.
- **Jams are solved by yielding.** An agent blocked for 4 s walks abstractly along its path for 3 s and then rejoins the crowd. Head-on meetings on ramp landings otherwise deadlocked DetourCrowd. "Stuck" means no movement for 20 s, and the 24 h test requires 0.
- **Schedules run on game time; walking runs on real time.** People walk at a believable 1.3 m/s at any clock speed. At high speeds they may arrive late, but the schedule never waits on them.
- **Warm start:** an NPC spawning more than 15 game minutes late (a loaded save or a time jump) is placed straight into its current activity.
- **Queues fold into rows of 8**, and service takes 0.5 game minutes per person. A straight line of 40+ lunch-goers otherwise ran out of building F.
- **Random spots in a room stay inside the building footprint** (with a 1 m margin). The generated room rectangles can extend past the irregular footprint of F.
- **Shared NPC geometry:** one LOD set per look (body, skin, hair, outfit) and one material for all NPCs. Only LOD0 casts shadows. Seated NPCs get a plain instanced stool until furniture exists.
- **Opening hours, population and staff counts are placeholders** (OPEN_QUESTIONS #46): students 110, faculty 8, cafe 07:30–21:00 (second server 08:00–18:00), library 08:00–20:00, medical 08:00–17:00 on weekdays, shops 08:00–20:00 except Sunday.

## M10 — 2026-11-20

- **Fixtures are generated from room and area geometry, not stored in campus.json.** Seats, PCs, lecterns, library shelves (codes A1–F6), counters, desks, benches, prayer spaces, parking bays, bike racks and room doors come from `src/systems/fixtures.ts`, the way the M7 interiors do.
  - Real furniture plans don't exist, and `props` in campus.json has no agreed contract (CAMPUS_SPEC).
  - Everything generated is a placeholder (OPEN_QUESTIONS #49). Fixtures turn red with Confidence colours.
- **Tasks reference places and fixture kinds, never coordinates** (AGENTS.md rule 1). A step names a room, a room kind (with a name pattern), a building, an area, an area kind, a gate (within 8 m), or a parameter: `class` (from the timetable), `meet` (from a friend's message) or `here` (where the previous step happened).
- **Task data is validated like the campus.** `npm run validate:campus` and the unit tests check the schema (strict: no progression fields), that every reference resolves, that every use/sit step has a fixture to use, that dialogue trees are sound, and that every branch outcome exists.
- **Interaction is a look cone, not a pixel-exact ray.** E uses the nearest thing within 2.2 m and about 35° of where you face, on your floor. A physics ray rejects things behind walls. You don't have to aim at a chair's exact pixel.
- **Room doors start open.** E opens or closes them, and a shut door blocks the player. NPCs open shut doors as they reach them, and the doors swing shut again after 3 s. The navmesh ignores doors (like gates), so NPC routes never change.
- **Sitting:** E on a seat, PC, bench or prayer space puts you on it (sit pose). E or any movement key stands you up.
- **One task at a time; completion is session state only.** Finished tasks are ticked in the phone until you leave the game, and nothing is written to the save (a unit test checks the save format; the e2e test checks localStorage).
- **Sit durations use game minutes; time limits use real seconds** (paused time excluded). The book hunt gives you 180 s.
- **The book hunt, lab puzzle and class quiz are tasks now.** The lab puzzle and quiz are multiple-choice dialogue questions, and the book hunt is a timed shelf search. M11 turns them into mini-game modules. Playing the court and ground mini-games is an M11 task.
- **Gates stay closed to the player (M4), so:**
  - The Masjid is reachable only through the Masjid-side gate at Jummah. Praying at the Masjid is therefore the Jummah task.
  - Fresh Friez (outside the wall at Gate-5) is not offered for eating; you can eat at the F block cafe or the New Cafe (OPEN_QUESTIONS #50).
- **Walking away from a conversation (Esc)** leaves the step pending: press E on the person or counter to start again. Auto-starting talks (lectures, seminars) don't reopen by themselves.
- **Friend meetups have no deadline.** The friend waits at the spot until you arrive or abandon the task.
- **Timetable slots, office hours and event days are placeholders:** classes at 08:30, 10:00, 11:30, 14:00 and 15:30, three or four a day; office hours 10:00–16:00; society talks Tue/Thu 14:00–16:00; seminar Wednesday 11:00–13:00 (OPEN_QUESTIONS #18, #48).
- **Furniture streams with the interiors:** one instanced mesh per building and kind, visible only while that interior is active. Drawing all of it at once cost about 280k triangles from anywhere on campus.
- **Furniture has no colliders yet.** You can walk through chairs and shelves until the M13 props pass. NPC routes are unchanged as a result.

## M11 — 2026-11-29

- **One contract for every mini-game.** Each is a module under `src/minigames/<name>/`. A session has `update(dt)`, `hud()`, `result()` and `dispose()`, and the pure rules live in their own files (`futsal/rules.ts`, `rally.ts`, `cricket/rules.ts`, `basketball/rules.ts`, `rounds.ts`), unit tested.
- **Leaks are measured, not assumed.** `MiniGameRunner` counts physics bodies, colliders and scene objects before start and after exit, and the dev overlay shows the report. Sessions build everything through a `Kit` that removes it on dispose. The e2e tests also count every DOM listener on the page before and after.
- **Input layer.** While a game runs, the `minigame` layer is active: movement, left/right mouse (now wired from mouse buttons), 1–9 and E. **Esc always exits the game** (never the pause menu), and pausing menus freeze the session.
- **Held-still games still step physics** (the player is stepped with no movement), because the physics world advances with the player controller.
- **Games start from the phone (Games tab) at their venue.** Venues are data (`data/minigames.json`): the futsal court, the cricket ground, the basketball and badminton courts, the C block table-tennis room, the library, any CS lab (lab puzzle) and any classroom (quiz). Validation checks every venue.
- **Simplifications** (kept honest in the HUD and docs):
  - **Futsal:** had boards around the court instead of kick-ins (until M17, see below). NPC players are steering agents (not navmesh or physics bodies), and the ball and goals are Rapier physics.
  - **Penalty shootout:** you shoot (mouse aim plus power) and keep goal for their kicks (A/D to dive). Saves are decided by the rules (keeper reach against aim), with the ball animating the result.
  - **Futsal:** has boards around the court instead of kick-ins. NPC players are steering agents (not navmesh or physics bodies), and the ball and goals are Rapier physics.
  - **Penalty shootout:** you shoot (mouse aim plus power) and keep goal for their kicks (A/D to dive). Saves are decided by the rules (keeper reach against aim), with the ball animating the result. (Changed 25 December 2026: see "M17 controls of the small games".)
  - **Cricket:** you bat only, and the delivery follows a scripted path.
  - **Badminton and table tennis:** the shuttle and ball fly on scripted arcs between hit points, and the opponent's returns are seeded odds based on how hard your shot was.
  - **Basketball:** real ball physics against a rim of small colliders and a backboard.
- **Quick modes** (45-second futsal halves, badminton to 7, table tennis to 5) exist next to the full rules (5-minute halves, 21 and 11), for short sessions and for the tests.
- **The book hunt, lab puzzle and class quiz are now proper mini-games** (timed, scored per session). The M10 tasks keep their single-question versions.
- **Mini-game scores are session-only**: nothing is saved or carried over (AGENTS.md rule 6).

## M12 — 2026-11-29

- **All audio is synthesised at runtime with Web Audio (own work); no audio files ship.**
  - Recordings would need a licensed source, which needs owner approval.
  - Synthesis keeps the audio payload at 0 MB (budget 40 MB).
  - Layers: birds (scheduled chirps), crickets (pulsed tone), wind (filtered noise with a slow sweep), chatter and Highway murmur (band-passed noise with uneven swells), library hush, room tone, and court bounces.
  - One-shots: footsteps per surface, kicks, swings, ball impacts, doors (creak and thunk), UI clicks, and the class bell.
- **Pure logic, thin engine.** `src/systems/audio.ts` decides the mix (place × time of day × campus activity), the footstep surface and the cue events, and is unit tested. `src/world/audio-engine.ts` only renders.
- **The Jummah cue follows the data.** It fires when the Masjid-side gate's `opens` rule in campus.json opens it (Fridays 12:45): a notice on the screen and half a minute without the duff, no sound (the three-tone chime of M12 was taken out on 24 December 2026, see M16).
  - A real Azaan would need a recording used with permission; synthesising a voice was rejected as inappropriate (OPEN_QUESTIONS #51).
- **The class bell rings at each timetable slot start** (placeholder slots, OPEN_QUESTIONS #18) on teaching days.
- **Footsteps follow the ground.** The surface comes from the area underneath (grass/turf, paving/concrete, asphalt, clay), or indoors from the room (tile, the library's carpet), and stair shafts sound as stairs. A step plays per stride walked on the ground.
- **Audio starts on the first click or key press** (browser autoplay rules). Indoors, effects get a generated reverb.
- **Mixer:** master volume plus ambience, effects and interface buses in Settings. The new `settings.audio` field is optional, so older saves still load.

## M13 — 2026-11-29

- **Own-work generated materials** (`src/world/materials.ts`). Brick and modern-panel facades follow each block's `features` in campus.json. Ground textures follow each area's `surface` (grass, turf, paving, concrete, asphalt, clay). All textures are generated in code, so no image files ship. World-scale box-projected UVs keep a brick the same size on every block.
- **Photo-informed tuning, hero models and baked AO are not done.** They need the owner's photos or models, and the Panora tour is private study material that must not be ripped (AGENTS.md rule 9). Material colours are generic for the material, not matched to the real campus (OPEN_QUESTIONS #52).
- **Confidence colours are on by default only in development builds.** A release build shows the realistic materials, and the dev overlay toggle still flags placeholders (AGENTS.md rule 2). Furniture, trees and notice boards turn red with the toggle.
- **Props from data:**
  - Entrance signs use each block's id and label from campus.json, at its main entry.
  - A freestanding notice board stands beside each entrance, with blank paper: no invented notices.
  - Trees go on the lawns (a seeded grid, clear of benches, paths and buildings).
  - Tree and board positions are placeholders. Each prop type is one or two instanced draw calls.

## Unreal planning — 2026-12-06

- The game must be free for fellow FAST students and the project has a $0 spending limit.
- The owner confirmed that students must be able to open the game directly in their browser. The existing web build is the release baseline. A local Unreal WebAssembly sample comes first, followed by an isolated Gate-5 prototype if the sample succeeds. See [UNREAL_MIGRATION.md](UNREAL_MIGRATION.md).
- After the sample showed browser startup and missed the startup budgets, the owner requested a local playable Unreal MVP. Scope it to Gate-5, a route to Block B, and a fictional Eng Lab 1 check-in. Keep the existing release gates for any future migration.

## Realistic campus — 2026-12-23

- **The owner asked for a realistic look and a launch on 25 December 2026.** three.js stays the engine and Blender makes the art, so students still open the game with a link. "GTA 6" is only a bar for picture quality; nothing is copied from it. Unreal stays a later option.
- **The world is built from parts** (`docs/REALISM.md`): `art/<part>.py` in Blender reads `data/campus.json` and `data/details/<part>.json`, then writes `public/world/<part>.glb` and a manifest with lawns, plants, pools, lamps, solids and walkable tops. The browser matches materials by name and grows plants, grass and water itself.
- **Owner photos are for looking only.** They stay in `reference/` (private), and nothing in the game is traced or copied from them. No real person, portrait or advert is modelled.
- **Automatic quality** (`src/systems/quality.ts`). Seven steps change resolution, shadows, plants, grass, reflections, people and effects. A governor measures frame times: it steps down when the median frame is slower than 24 ms and tries one step up after 7 calm seconds. A step that failed is not tried again for a minute, and the wait doubles. The first step is guessed from the graphics chip's name, and the last good one is remembered. Automatic is the new default; Low, Medium and High are fixed steps of the same table.
- **One light source per moment.** The sun and moon share one directional light. It fades to zero at sunset before it changes direction, so shadows never jump. Reflections come from the same sky and refresh every 12 game minutes.
- **Lamps are computed in the shader** from the eight nearest posts instead of real three.js lights, which would recompile every material. They cost nothing by day.
- **Collisions follow the pictures.** `npm run build:outdoor` collects solids, terraces, steps, lawns and tree trunks into `data/details/outdoor.json`; physics and the navmesh both read it. A test fails when the file is older than the parts. Run `npm run build:navmesh` afterwards.
- **Block letters on screen follow the real signs.** The student map calls the building facing Gate-5 "A" and the one along the road "B"; the owner and the photographed signs say the opposite. Ids in the data stay; `data/details/signs.json` holds the shown letters. Rooms stay in the building where the map draws them.
- **Entrances of A, D and E moved to the portals seen in photos** (confidence `estimated`), and their ground floor is 0.45 m above the ground because of the steps in front of them.
- **`npm run dev:frozen`** runs the same app without file watching, for speed checks and screenshots while files are being edited.
- **Replaces the M13 look.** The procedural facades, props and block people of M13 are gone. Outdoor areas, block exteriors, furniture, vehicles and people are models built in Blender by the scripts in `art/`; see `docs/REALISM.md`.
- **Same data, same rules.** `data/campus.json`, tasks, dialogues and schedules still drive the game. Added details live in `data/details/`; guesses are listed in `docs/OPEN_QUESTIONS.md`.
- **A missing model never stops the game.** It is left out with a warning in the console.
- **Continue is checked against today's campus.** A saved position inside something new moves to the nearest free spot, or to the department's start.
- **Sounds are computed once, in a Web Worker,** group by group, and kept as buffers (about 90 MB in memory, 0 MB download). Sources have positions from `campus.json`, `data/details/` and the model manifests. The mix in `src/systems/audio.ts` is now only the on/off gate and the readout. No voice and no Azaan is synthesised.
- People leave early enough: one game minute is about 1.3 m of walking, so each person sets off by the length of the path and late students walk faster. Class starts (08:30, 10:00, 14:00, 15:30) are placeholders, not FAST's timetable. When the F-Block cafe is too far, lunch moves to the New Cafe or the lawns.
- Daylight and automatic quality never switch shadow casting on or off, and the film pass stays once it is on: both would rebuild every shader and freeze the game for seconds. Shadows fade instead, and the film's shaders are built in the background.
- Large furniture blocks the player, not the other people (their walking map leaves furniture out). Only the boxes of the player's own floor exist at a time.
- **The hall behind Gate-5 has a stair and a gallery, and the first floor opens off it.** `src/systems/grand-stair.ts` works out flights, landing, gallery, rails and the higher hall walls once from `stairs` in `data/details/interiors.json`; the colliders, the navmesh and the drawing (`src/realism/rooms-stairs.ts`) all use that result. A block with such a stair may have one more floor, level with the gallery (`height` of the ground floor in `campus.json`); its corridor starts on both sides of the gallery. Anything else is refused by name.
- **Block signed B follows the owner's description of 23 December.** Coming from Gate-5: right leads to the badminton courts, far left to the library, just before that a right turn passes the washrooms to a garden exit, and straight on is the centre of the courtyard. So the block has five doors (`washroom-side`, `left-side` and `right-side` besides the two portals). A door with `"through": true` in `data/campus.json` opens a passage at the end of a row of rooms instead of a hall. The washrooms are next to their exit. There is no prayer room indoors: people pray on mats under the big tree outside (area `prayer-tree`, kind `prayer`, one row of mats along the last edge of its outline). Upstairs: Admission Office, a head's office and staff offices. The block has 19 rooms, the campus 119. Room order, sizes (`share`: length along the corridor) and the staff offices are placeholders. Offices are named by role, never after a real person.
- **Picture quality is the player's choice, as in phone games.** Automatic (with a target of 30, 45 or 60 FPS), five fixed levels from Smooth to Ultra, and seven parts to fine-tune (`src/systems/presets.ts`). Settings shows the current FPS and advises to go lower or higher. Automatic needs two slow measurements before it lowers the picture, and ignores a window that is covered or not in use, because browsers slow those down on purpose.
- **Everything is prepared behind the loading screen.** `src/realism/prepare.ts` compiles all shaders in the background and uploads all textures before play starts, including one sample of each indoor material and the furniture. Before that the game froze for about 8 seconds at the start and 5 seconds near the first building.
- **The campus gets ready while the player fills in the form** (24 December). On the finished site the game screen is already mounted behind the title and registration pages (`useHeadStart` in `src/app/App.tsx`): it loads the parts, asks for the shaders, uploads the pictures and plans the people's day, in pieces of about 10 ms (`src/systems/slices.ts`), without the player, sound or a running clock. "Start" and "Continue" take over that same screen. Not in the browser's data-saver mode, and not on the development server, where every browser test would build the campus twice. An error on the quiet is kept and tried again after "Start".
- **Nothing is drawn behind the loading screen** (`src/game/Curtain.tsx`, `curtainOpen`). Drawing waits for one shader after the other; left alone, the driver builds all of them side by side. What only a drawn frame can do still happens before the loading screen opens: it waits for a few frames without a jerk, and a long stop does not count as waiting.
- **People keep to the paths.** `npm run build:outdoor` also writes `data/details/ground.json`, a map of what lies on the ground every 30 cm: paved, soft (grass, soil) or planted. The navmesh leaves out planted ground and marks paved ground as its own area, which costs less to walk on (`preferPaths` in `src/systems/navmesh.ts`). Planned routes and the crowd use the same costs. A test walks the morning and lunch crowd: under 3 % of their steps may be on grass, under 0.5 % between plants.
- **The campus shows real Lahore time; a fast day is a choice** (owner, 23 December). `GameClock` has a live mode: day and minute come from the computer's clock in UTC+5, wherever the player is. "Fast day" keeps the old day of 24 minutes with its speeds and "Set time". The choice is `settings.clock`, in Settings, on the registration page and in the time panel (T). People walk at the same speed on both clocks, so on Lahore time they leave home minutes before class, not hours (`setMinute` in `src/systems/npc-sim.ts`). Tasks where the player sits still take as long as on the fast day. Browser tests choose the fast day.
- **The sun follows the date.** `sunAt` computes the real position over Lahore, within two minutes of published sunrise and sunset; lamps, bird calls and the clock window follow it. Unit tests use a fixed day in March (`season`).
- **The sky is blue with heap clouds**, as in the owner's photos: noise in the sky shader, lit from the sun's side, moved by a slow wind (`uCloud`). After sunset a warm band stays where the sun went down (`uGlow`). Shade by day gets more light than a blue sky alone would give, for the light that walls and ground throw back.
- **A slow line does not hold up the start.** The title page is a small program of its own; the game (`src/app/game.ts`), physics and the campus files arrive behind it, buildings first and people last. The build packs the large models (`src/world/packed.ts`), gives the address of every campus file a mark of its content (`fileUrl`; without it a player who comes back within the five minutes of the browser's cache could mix files from before and after an update) and stores the physics library's machine code as a file. Bumps and gloss of surfaces may follow during play (`src/realism/pictures.ts`). First visit at 3.7 Mbit/s: title after 1 s, playing 17 s after "Start" (before: about 35 s).
- **Real weather goes with real time.** `api/weather.ts`, a small Vercel function, asks Open-Meteo (free, no key, CC BY 4.0; allowed because the game has no adverts or subscriptions) for the current weather at the campus and Vercel keeps the answer for 15 minutes. So the service never sees a player's address, and all players together cause about a hundred requests a day. `src/systems/weather.ts` turns the report into clouds, fog, rain, thunder and wind, and `underWeather` changes the sky and the light. Without an answer (offline, development, service down) the campus shows a usual day. On the fast day the player picks the weather in the time panel. The credit stands next to the weather there and in Credits. Fog never gets thicker than 95 m of sight, so that nobody loses the way.
- **Rain knows the roofs.** `src/realism/rain.ts` takes a small depth picture of the surroundings from above and lets no drop fall below it, so it is dry under canopies, trees and indoors. Wet ground is one change in the shared light shader (`uWeather`). People with a place under the open sky have a second one in a room nearby (`dry` in `src/systems/npc.ts`) and go there while it rains.
- **The places follow the owner's third set of photos** (23 December, 27 pictures, private). Garden, main road with raised walkways, lane beside the block, central gardens with the big tree and its prayer strip, library corner, F Block hall and cafe and the C Block classrooms were compared picture by picture and rebuilt. Numbers judged by eye are marked in the data; what a photo did not settle is in OPEN_QUESTIONS #62 to #67.
- **Birds are one draw call.** `src/realism/birds.ts` draws ten kites in slow circles and a small flock over the gardens; the vertex shader moves them, so they cost no work on the processor.
- **F Block's upper floors are a ring.** The owner's list (faculty offices, CS Department Office and a prayer area on floor 1; F201 to F210 and both prayer areas on floor 2; F301 to F310 and labs 13 to 18 on floor 3; washrooms on every floor) does not fit along one corridor in a block 56 by 40 m. `corridor_ring` in `src/systems/interior.ts` leads one corridor round a core of rooms, so every door opens to a corridor and only four core classrooms have no window. The room ids keep their old names (`F-2-NB201`), so saved games and the timetable still find them; only the labels changed.
- **Closed rooms can stand in an open hall.** A space with `side: "back"` takes the strip across the far end (`BACK_DEPTH`): the cafe's kitchen and washrooms. `structures.F.shift` keeps columns, lamps and counter where the photos show them.
- **Prayer rooms face west wherever the room points.** `prayerRoom` in `src/systems/fixtures.ts` takes the wall nearest to the qibla, lays rows of mats towards it, and leaves the door free. The girls' rows on F Block's second floor stand behind boards in the hall (below). Outdoors the mats are part of the courtyard model and `art/seats.py` reads the places from the same data.
- **The brick portal of F Block is a second way in.** On an open ground floor a door may lead straight into the big room (`room` on a door of the layout, worked out in `generateInterior`), as long as it does not meet a walled room, the glass front or the stairs; anything else is still refused by name. Four metres behind such a door stay free of columns. The passage is only 0.6 m deep, so its leaves are folded back outside (`open_doorway(..., out=True)` in `art/blocks.py`), and the arch glass and its sill leave the middle of the portal free.
- **A prayer area can be a corner of the hall.** A space with `side: "hall"` on a `corridor_ring` floor gets no walls and no door: `generateInterior` gives it the corner of the hall at the two outside walls away from the stairs, and `boards` closes its two inner sides with loose wooden boards 2 m high (solid for the player and the navmesh, drawn as `screen_wood`), open for 1.4 m beside the outside wall. The girls' prayer area on F Block's second floor is built that way, as the owner described it. Its old place between F208 and the washrooms stays walled and empty (`shut`), so no other room or door moved; a number missing in `order` keeps its place in the same way. A game saved inside the old room goes on in the corridor beside it (`standingSpot`).
- **Nobody prays with shoes on.** All eight students, because a player can be any of them (`personFor` in `src/world/character-mesh.ts`) and three of them pray on the campus (`WORSHIPPERS` in `src/world/npc-meshes.ts`), have dark socks in one small file (`art/people_socks.py`, 174 KB). `src/realism/people-socks.ts` leaves the shoes out of the finished body, told by their roughness, and adds the socks in all three levels of detail: same body, clothes, picture and one draw call. The soles are at the top of a mat (1.5 cm), because people stand at the height of the floor under it. After a new export of one of these people `art/people_socks.py` must run again; a unit test notices when it did not.
- **Trousers under a long shirt move with the shirt.** When the hips bent (praying, sitting), the trousers came through the kameez, as dark patches. `under_tunic` in `art/people_wear.py` gives the hidden part of the trousers the bone weights of the shirt over it and pulls it 2.2 cm in, fading out at the hem. The shade of the shirt is no longer baked into that cloth. So far `student_m3` and `student_f4` are built that way; the other long shirts (`student_f1`, `student_f2`, `student_f3`, `gardener`) get it with their next export.

## M15 walking sounds — 2026-12-24

- **Footsteps are the only recordings in the game.** The owner found the computed steps absurd and too loud. `scripts/build-footsteps.py` turns CC0 recordings into one small MP3 with all takes; it is fetched after the start and cut apart in `src/world/footstep-takes.ts`. Until then, and if it cannot be loaded, the computed steps play at the same low level.
- **A step sounds when a foot lands.** In third person and for other people the gait cycle of the drawn body decides (`CONTACTS` in `src/systems/footsteps.ts`, checked against the clips); in first person it is an even stride. Pushing against or sliding along a wall is not walking. Only the three nearest people are heard, up to 11 m.
- **Steps have their own bus and slider** (`audio.footsteps`, optional, 50 %): nothing below 130 Hz and about a third of the room's echo, so neither a thump nor a hall makes them loud.

## M15 classroom games — 2026-12-24

- **Classroom games fill the room with their own class.** `ClassStage` (`src/minigames/classroom/stage.ts`) hides the timetable's people of that one room, seats its own students on the room's real chairs, and puts back seat, camera, people and page on exit. The code, the HUD and the sounds load with the first start. A teacher sees only what the head is turned to, so the turn on screen is the rule and not a picture of it.
- **Quiz answers are checked twice**: by hand, and every sum again by a test that calculates it (`check` in `data/classroom/quiz.json`). Teachers, classmates and names in the register are invented.

## M15 phone — 2026-12-24

- **The phone is where everything starts.** `src/ui/phone/Phone.tsx` is a home screen with app tiles; apps (`apps.ts`) and phone games (`games/phone-games.ts`) are one entry each and are loaded when opened. The Games app lists every game, also new ones of `data/minigames.json`, and takes the player there: "Show the way" follows the people's walking map (`src/game/Guide.tsx`), "Go now" uses the same free standing spots (`src/minigames/arrival.ts`). Standing at a venue, E starts the game when nothing nearer uses E. Results are kept for the visit only.
- **Pictures, chat and duff of the phone.** Pictures are a copy of the finished 3D frame and stay in the browser's IndexedDB, at most 60 or 40 MB; `src/systems/photos.ts` tells other features what is in a picture (`onPhoto`, `framed`). The class group is written by hand (`src/systems/class-chat.ts`), with invented people. The rhythms of the Duff app are written down in `src/systems/duff.ts` and worked out in code; `holdDuff` and `duckDuff` in `src/systems/duff-control.ts` silence or soften them, and the duff is always silent where people pray.

## M15 Quran and prayer on the phone — 2026-12-24

- **The Quran on the phone.** The text, translations and duas come only from UmmahAPI (the owner's choice) and are shown letter for letter; nobody types, shortens or corrects them in this project. `api/quran.ts` is the second server function: a strict list of allowed addresses, the key added on the server, complete answers only, kept for a month at Vercel. The app shows an answer only when every ayah of the surah has arrived; otherwise a message. The Basmalah is the source's ayah 1:1, set before a surah where the source says so (`bismillah_pre`). Only the Uthmani script is offered: the source's IndoPak text needs a private typeface (codes U+E003 to U+E022) and would lose marks. `npm run check:quran` reads all 6236 ayahs and can compare them with a file from tanzil.net.
- **UmmahAPI key.** The game works without it. For the higher limit the Vercel owner adds it once: Vercel, the project, Settings, Environment Variables, name `UMMAH_API_KEY`, the key as value, marked Sensitive, for Production and Preview, then Redeploy. On this computer it stands in `.env.local`. Never give it a name that begins with `VITE_`: those end up in the game's code.
- **Recitation is built but off** (`RECITATION_ON` in `src/systems/recitation.ts`) until UmmahAPI and the hosts of the recordings have allowed it in writing. It plays ayah by ayah, so the marked ayah is exactly the one that is heard.
- **Prayer times are worked out in the game** (`src/systems/prayer-times.ts`): Karachi method, Hanafi Asr, within a minute of UmmahAPI's. The same module holds the hours at which people on the campus pray together (`congregationTimes`, `JUMMAH_BEGINS`), so the students (`npc-prayer.ts`) and the prayer app can never disagree; the app shows both. No points, prizes, sounds or notices without being asked for in these apps; the reminder is off at the start, and silent when switched on. Bookmarks, the last place, the count and the choices stay in the browser (`keep.ts`).
- **Quiet spot:** the benches the garden already has under the big tree (`data/details/quiet.json`), beside the prayer mats and not on them.

## M15 campus stories — 2026-12-24

- **Stories are scripts.** A campus story (`src/stories/<id>/story.ts`) is a generator: every `yield` waits for a frame, `yield* s.say(...)`, `s.ask(...)`, `s.go(...)` say what happens. The kit in `src/stories/kit` brings people, props, places by data id, the talk panel and the scene cards, and is one mini-game session to the rest of the game. All texts are in `data/stories/*.json` with a schema each. `playThrough` in `src/stories/kit/testing.ts` plays a whole story in a unit test, so every one is known to end, to say nothing unfinished and to leave nothing behind.
- **A story borrows the clock.** `StoryTime` holds an hour and weather for its scenes and puts the player's own back; `heldTime` keeps the player's hour for a save written meanwhile, and lets the task clock wait. Exam week keeps its numbers after every step (`keep.ts`), nothing else of a story is saved.

## M15 arrow keys — 2026-12-24

- **Arrow keys are a second set of walking keys** (owner, 24 December), bound in `src/systems/input-map.ts` beside W A S D. The setting "Arrow keys turn" (`settings.arrowKeysTurn`, off at first) makes Left and Right turn instead, but only where the player walks freely; games that place the player keep the arrows for aiming, diving and the board.
- **In the phone and in menus the arrows move the focus** (`src/ui/arrow-focus.ts`): to the nearest button that way, or they scroll where there is only text. Text fields, lists and sliders keep their own arrows, so Tab leads out of them. Left and Right choose inside a group of radio buttons, Up and Down leave it. A phone game keeps the arrows by putting `data-arrows="own"` on a parent element; `data-arrows="start"` marks where the focus begins.

## M15 campus life games — 2026-12-24

- **Small games start where they are played.** `spot` in `data/minigames.json` names a games table, a counter or a place of `data/details/games.json`; `src/minigames/spots.ts` turns it into the E prompt. New games are downloaded when somebody plays them (`src/minigames/lazy.ts`), so the first load does not grow. The carrom table is placed last in `lounge()`, so nothing else in the Student Centre moved.
- **The rules decide, not the pictures.** Carrom, chai rush, street cricket, the parking puzzle and the bike repair each have a plain `rules.ts` with tests. The yards of the parking puzzle are made and counted by a solver (`MAKE_YARDS=1 npx vitest run src/minigames/parkingpuzzle`); the broken motorbike is a small model of spark, petrol and air, so every fault answers a kick the way a real one would.

## M15 mystery — 2026-12-24

- **The mystery points at things, it has no coordinates.** Every clue, box, small thing, suspect and cat place in `data/mystery/` names a bench, shelf, lamp or room that other data already describes, plus a small step beside it (`src/mystery/places.ts`). `places.test.ts` walks to each of them on the navmesh from Gate-5, looks at it with a ray, and refuses prayer places, washrooms and staff rooms; `hunt.test.ts` plays the hunts of the next 400 days. The daily hunt comes from the Lahore date alone, so everybody has the same one without a server. Progress stays in the browser (`keep.ts`).
- **Features that load later hook in through `src/state/extras-store.ts`**: things to use with E (`extras.targets`), circles on the map and messages on the phone. The mystery (scene, corner card, panels, phone app) is loaded after the campus and builds its things only when the player is near them.

## M15 world games — 2026-12-24

- **Six games around the campus live in `src/minigames/world/`** (Rain dash, Picture hunt, Lost in the fog, Ghost race, Kites, Campus after dark). The phone lists small definitions only; the code of a game is fetched when it starts. All share one flow (`flow.ts`: explanation, game, result), one screen (`src/ui/world/`) and places by id in `data/world-games.json`; they are offered through the invite card when weather, hour or place fits (`offers.ts`).
- **A game never changes the real weather, clock or lights.** It sets an override (`src/state/pretend.ts`) that the sky, lamps, rain, sounds and rooms read first. Ending the game, Esc, or going to the title drops the override, so the real state is there again exactly. The torch of Campus after dark is one uniform in the shared light shader, not a new light: no shader is built again and weak laptops keep their speed.

## M16 no music — 2026-12-24

- **The owner's rule: no instrumental music in the game and no option for it; only the duff is allowed.** `src/systems/sound-rule.test.ts` lists every allowed sound and fails when a tune, scale or instrument comes back.
- What a sound may be: a real thing (whistle, bicycle bell, class bell, birds), a voice or clap, one short click or knock, or a plain frame drum without bells (`src/world/audio-synth-duff.ts`). The three-tone chime at the Masjid-side gate is gone as well: Jummah has a notice and quiet, and nothing in its place.
- **No duff where people pray, over the Quran or while Jummah begins** (`src/state/quiet.ts`): rhythms and the radio are silent, and a soft click takes the place of strokes for won and lost.
- Settings that no longer exist fall away when a save is read, so older saves still load.

## M16 no ludo — 2026-12-24

- **The owner's rule: no ludo and no other game of dice,** because many scholars do not allow them. `src/minigames/dice-rule.test.ts` fails when one comes back.
- The table where ludo was played has a carrom board now: `also` in a `spot` of `data/minigames.json` names further tables with the same game, and the game starts at the one the player is next to.
- What a case of the mystery no longer has falls out of the kept notes when they are read; everything else in the record stays.

## M16 respect — 2026-12-24

- **Prayer times are left free.** `src/systems/prayer-times.ts` holds both rules: `atJummah` (Fridays 12:45 to 14:00, while the gate to the Masjid is open: no offer, no invitation of a friend, no lunch talk) and `AFTER_MAGHRIB` (evening scenes of the stories wait until 25 minutes after sunset). Every offer goes through `invite-store.ts`, so new ones keep to it by themselves.
- **Men and women pray on their own mats.** `matFor` in `npc-prayer.ts` decides whose mat it is, for the students and for the player; `prayer-notice.ts` names the nearest right place. Walking past stays possible. No game or story text has men and women touching.

## M16 how people move and pray — 2026-12-24

- **The prayer is still computed per body** (`src/realism/people-prayer.ts`), now with all its parts: raising the hands, a level back in the bow, forehead and nose both on the mat (the lean of the head is solved from the face of each body), sitting on the left foot laid flat with the right one on its toes, the finger, the greeting to both sides. How far thick legs fold is measured from the body. A group shares one clock: everybody begins each movement together, `pace` stretches only how long a body takes for it, at the cost of the wait after it. Whoever comes late raises the hands alone and falls in at the next standing.
- **Everybody moves in their own style** (`src/realism/people-style.ts`): weight, height, age and the person's own seed give pace, step length, swing of arms and hips, lean, stance, and the time for sitting down, getting up and praying. It is worked out from the recorded clips, so nothing more is loaded. The legs are placed again after each change, so feet do not slide, and the ground covered per cycle follows the step.
- **A style never touches an act's hands, a kick, a stroke or a jump**: two people still meet in a handshake and the sports keep their timing.
- **How fast somebody walks belongs to the crowd** (`brisk` in `src/systems/npc-sim.ts`), set once they are drawn; who would come too late still hurries.

## M16 livelier people: the base — 2026-12-24

- **An act is one clip that somebody performs on the spot** (docs/ACTS.md). Four packs (`social`, `cafe`, `study`, `photo`) each have their own files for clips, acts, pickers and things in the hand. A pack is fetched when it is first wanted, never by the title page.
- **Pickers have no state.** Two people agree on a handshake because both work out the same moment from their ids and the shared clock (`momentOf`), so nothing has to be passed between them.

## M16 clothes — 2026-12-24

- **All cloth between waist and knee follows one soft rule.** `lap_weights` in `art/people_wear.py` gives shirt, apron and the trousers under them the same bone weights at the same height, so one layer cannot come through the other, and a kameez lies over the lap instead of sinking into it. Trousers that are never seen under the shirt are cut away. This replaces the older rule of M15, where only the hidden trousers followed the shirt. The tunics of `student_f1` and `student_f3` now reach the knee.
- **Faults of clothes are measured, not guessed.** `node scripts/people-cloth.mjs count out.json` draws every person in 62 positions (clips, the whole prayer, raised arms) from 12 sides and counts the square centimetres of an inner layer that come through; `sheet` makes the pictures. `src/realism/people-cloth.test.ts` keeps the numbers low. After a new export of a body run it, then `art/people_veils.py` and `art/people_socks.py`.
- **Whoever prays has the head covered.** Since 27 December every woman has it covered everywhere, so the extra dupatta for praying is gone (see "M23 women").
- **`student_m5` is a heavier man with a friendly, everyday face.** He walks, sits, plays and prays like everybody else, and is one of the worshippers.

## M16 salam voices — 2026-12-24

- **People greet with real voices.** `src/systems/greetings.ts` decides who, when and in which voice; `src/world/voices.ts` plays `public/audio/voices.mp3` (fetched when the first person comes near). At most one voice at a time, 12 s between greetings, 5 minutes for the same person, no recording twice in a row: somebody whose recording was just heard uses the very short salam for passing by (`passing` in the sheet; friends who meet use it first, a conversation never opens with it), or the text only. Silent in the phone, menus, games, prayer places, washrooms, during Jummah and a recitation; a whisper in the library. Women greet with the text until a woman's recording is there (they have three since M17, below).
- **A new recording is one line** in `VOICES` of `scripts/build-voices.py` (very short ones also in `PASSING`); then run the script on the private folder. `onGreeting` tells other parts (waves, nods, handshakes) who greets whom, how, and whether it was heard. G answers a salam while it is on the screen.

## M16 group photo in the garden — 2026-12-24

- **Invented friends on the lawn beside the fountain ask for a group photo** (`src/group-photo/`, people and hours in `data/group-photo.json`). Place, hours, places of everybody (`formation.ts`) and the course of the photo (`flow.ts`) are plain functions with tests: women stand together on one side, at least 0.95 m from the nearest man, and only men who stand side by side have an arm round each other. The friends are not part of the crowd; they come from their own chunk when the player is near at the right hour, and are freed when the player leaves.
- **It is the phone's camera, not a mini-game.** The photo replaces the shutter of `camera-store` while it lasts, and the plain picture goes into the present album. The print with place and date is made in the browser when it is shown and is kept only if the player saves the file. Nothing is uploaded.
- **The choices are one record in the settings** (`src/systems/photo-choices.ts`: poses, who is in it, place of the player, look of the print); one that cannot be read is forgotten without harm to the save. Men and women stand apart and only men touch whatever is chosen, because the choices go into `formation.ts` and cannot place anybody: 600 random mixes are tested. A look changes the light and colour of the whole picture, never a face, and only on the print; the album keeps the plain picture.
- **The photo keeps out of everything else.** It gives the keys back only if they are still its own (a game
  may have begun), lowers the phone only if it raised it, waits while a menu is open when a friend has the
  phone, and does not begin at prayer or class time.

## M16 first load — 2026-12-24

- **What the first place needs comes first.** `rankOf` in `src/world/start-files.ts` gives every campus file a rank: small pictures, blocks near the possible first places, furniture, the walking map, then the blocks further away, people and the sharp pictures. One queue in `src/world/downloads.ts` fetches twelve files at a time in that order and never asks for a file twice. What play can begin without waits until everything it needs has arrived. The downloads start on the title page and go on while somebody plays.
- **Blocks more than 50 m from the first place start as their light model** (`-far.glb`) and get the full one when it is there. Close to the player nothing is exchanged in front of the eyes: only the pictures become sharper. `BLOCK_BOX` holds the measured outlines of the blocks, and a test compares them with the model files.
- **Pictures come twice: a half-size preview, then the full one.** `scripts/build-small-pictures.py` makes the previews in `public/world/tex/small/` (1.1 MB together); run it again after a change to a picture in `public/world/tex/`. The full pictures go to the graphics chip one at a time.
- **The bar on the loading screen counts bytes that have arrived.** The sizes come from the build (`GAME_BYTES`). A development server does not know them; there the steps move the bar.
- **Play does not wait for the people.** When they take more than 0.8 s longer than the campus, it begins without them. `src/state/first-look.ts` then keeps everybody out of the first view until the player has turned or walked, for ten seconds at most, so that nobody appears out of nothing.
- **The campus models are packed once more after Blender** (`node scripts/pack-models.mjs [name …]`, after every export from `art/`). Blender's Draco files cut the surface at every edge of a texture; joined again they are a quarter smaller (3.99 to 2.96 MB as downloaded) with the same rounding. The script stops when a triangle, a colour or a texture place differs, or a normal turns by more than about half a degree. The cat and the people have bones and stay as they are.
- **After "Start" of a new game only the blocks near the chosen department are waited for in full.** The others stand behind a nearer block there, which a test checks. A saved game may stand anywhere, so it still waits for the blocks near every place.
- **Short waits only where they can bring something.** `secondsLeft` counts everything that shares the line; before, play waited up to 3 s for blocks and people that could not come in that time. The walking map's program follows its map, and the shaders of rooms and people are asked for at once.

## M16 small faults — 2026-12-24

- **Everything that gives the mouse back does it through `freeMouse`** (`src/state/mouse-lock.ts`). While the browser holds the mouse it keeps Esc to itself; the game sees only that the mouse came back. When it was not `freeMouse`, it was Esc, and it does what the key does: it leaves the game, lowers the phone or opens the menu.
- **A save or a setting is never refused because it is newer.** `tidy` in `src/systems/save.ts` leaves out what this version does not know and puts the default where a value is unknown. Only a save without a place, an hour or a roll number, or one of a newer save version, is refused.
- **The clock chosen during a story counts after it.** While a story holds the hour, `setLive` changes only the player's own clock in `heldTime`.
- **Leaves are cut out of the rooms somebody can see**, also from outside through an open door, but only below the roof (`src/realism/leaves-out.ts`).
- **Esc has one owner.** `PlayerRig` alone answers it, also in a conversation; two listeners closed the
  conversation and opened the pause menu with one press.
- **A hidden thing is one draw call for each paint.** The cassette had 18, enough to take Block B over its 250.

## M16 tea and food in the cafe — 2026-12-24

- **What stands on a cafe table belongs to the person who sits there** (`spreadOf` in `src/systems/acts/cafe.ts`), so an empty chair never has a plate. Clips are one-shots that begin and end in quiet sitting: cup and spoon are taken from their place and put back on it. `src/realism/people-fit.ts` bends the arms once per body, so that every person meets the same table and their own mouth.
- **How far a meal is gets remembered** (a WeakMap per person), unlike a greeting, which two people work out from the clock: the day may run at any speed, and in real time a lunch lasts half an hour. Food goes to the mouth with the right hand.

- **Friends stand in circles, and only men with men and women with women shake hands** (`src/systems/npc.ts`, `src/systems/acts/social.ts`). At lunch and in the evening two to four friends stand 0.95 m apart outside; before Jummah nobody lingers. A man and a woman greet with a nod or the hand on the heart. Greetings and laughter stay outside, in corridors and cafes, never in prayer places, class or library.

## M16 studying: library, class and labs — 2026-12-24

- **Students sit on the real chairs, in fewer and fuller classes** (`src/systems/npc-rooms.ts`): about 11 to a class instead of 1 to 5, the same number of people in all, some rooms free. A chair is booked for a time; a teacher goes between lectern, board and the front of the class.
- **Hands meet the table on every body** (`reach` in an act, `src/realism/people-reach.ts`): a clip turns joints, so on a smaller body the hands would end inside the desk. The arms are bent once more to where the clip has the wrists, at the height of the real top. Books and notebooks lie on that top (`hand: 'table'`).

## M16 polish of people — 2026-12-24

- **Hems lie on the prayer mat.** While somebody is in socks, the vertex shader of `people.ts` keeps cloth above the floor (`onMat`), for every body and at no cost per frame. `scripts/people-cloth.mjs` does the same and reads its prayer moments from `PRAYER_POSES`, so they stay right when the prayer clip changes.
- **Hands rest on the clothes when sitting on a chair.** `people-lap.ts` lifts them once per body, measured on the clothes of that body.
- **All women may pray in the rows** (`WORSHIPPERS`).
- **On the fast day (one second per minute) only the prayer tree fills at Zuhr.** The way to the prayer rooms takes 65 to 280 game minutes there; nobody could have lunch as well. On Lahore time, the normal clock, the rooms have their rows.
- **Prayer mats are 1.28 m long, like a real one for these bodies**, and every mat, also under the tree, is placed by a point 0.3 m from its foot end. Heels, knees, palms and forehead are on it; only the fingertips of the men reach 6 cm past it. Rows stay 1.34 m apart.
- **From inside a block only its walls and roof are hidden** (`src/realism/shell.ts`). Porches, arcades, winding stairs and wings without rooms stay in the view through its doors; before, they jumped up when one stepped out.

## Playing with friends — 2026-12-25

- **Rooms run on Cloudflare, the game stays on Vercel** (`docs/MULTIPLAYER.md`). A Worker with Durable Objects keeps open lines for little money: many rooms share one object, messages from players count one twentieth, messages to players nothing. Vercel's functions are not made for lines that stay open.
- **Private rooms only, for 5 or 8, by code or link.** No list of rooms and no strangers, no typed chat. Names are free: original or invented, as the player likes. The roll number is never offered as a name and never sent.
- **Positions are taken ten times a second and sent four times a second**, and not at all while somebody stands still. The others are shown about 0.4 s behind, which nobody sees while walking and which hides uneven lines.
- **The voice goes over the same line as everything else**, as Opus packets of the browser (WebCodecs). A voice service would add a second account, a secret key and a bill by the gigabyte; direct connections would show the players' internet addresses to each other. Hold Z to talk, or always open; the microphone is off until it is turned on. `vercel.json` allows the microphone for the game's own page.
- **One computer decides, the others follow.** In cricket the batter's computer decides his ball, in futsal the host's computer runs the match. The room server knows only teams and turns of messages, so a new game needs no change on it. This trusts friends: a changed game could cheat in a private room.
- **The mini-games are not copied.** Friends play the sessions of `src/minigames/` through a host of their own (`src/multiplayer/games/SharedGameHost.tsx`). The few doors in cricket, futsal and the sports stage do nothing in a game for one.
- **Cricket for two teams** is the cricket match of M17 with two overs and three wickets for each side. One friend bats and one of the other team bowls; the legal balls are shared evenly, in order, and a wicket costs the team one but does not end a turn. Every computer works out the same ball from the same clicks (`Play`), and the result of the batter's computer counts. After a time limit the computer bowls or bats, so nobody waits for somebody who is gone.
- **Badminton and table tennis:** one friend of each team plays, and after every point the next ones come on. The stroke is decided where it is made, hit or miss where the ball arrives. The flight of the ball hides the delay of the line.
- **The other games are played side by side** with the same luck and one table of scores that is gone after the game: quiz, lab puzzle, book hunt, basketball and street cricket. Chess, carrom, arm wrestling, the stories and the games of the campus stay games for one for now.
- **Nothing is added to `package.json`.** The tool that runs the room server is called by its version with `npx`.

## M17 exact clicks — 2026-12-25

- **A click counts at its own moment, not at the next picture.** `InputState` keeps the event's time stamp and the view; `frame()` puts both on the clock of the game. `take(action, keep)` gives `ago`, `yaw` and `pitch`, `released(action, keep)` also `held`. A game that goes from t to t + dt judges the press at t + dt - ago. `consume` and `isHeld` work as before.
- **An early press may wait** (`keep`): the game asks only while it could use the press. An older press is dropped, so nothing from the run-up plays the ball.
- **`Charger.fire` replaces `Charger.update`** game by game; the old one goes when the last game has moved over.
- **Space belongs to the game when it places the player.** One it did not use is no jump afterwards.
- **A game may set the player's speeds** (`Session.pace`, walking and Shift). Without it the campus speeds hold.
- **`src/minigames/sports/robot.ts` plays games in unit tests** through the real input, with reaction time and errors that are the same at every frame rate. It is not in the published game.

## M17 voices of women — 2026-12-25

- **Women greet with recordings of women, men with those of men,** never the other way round. Teachers and staff mostly say the full salam, students and cafe staff the short one; the pitch changes by at most 3 % per woman (4 % for men).
- **"Hello" is not a salam** (`hello` in the sheet): only a woman who is a student says it, only to a woman who is her friend, about half of them before their salam. The line on the screen says "Hello" then, and there is nothing to answer.
- **No recording is heard again within 15 s of its end** (`REPEAT`), also when another voice was in between. Whoever would repeat it greets with the text.

## M17 futsal with lines and a clock — 2026-12-25

- **The painted line decides, not the fence** (`src/minigames/futsal/lines.ts`). The ball is out when all of it is over the line, on the ground or in the air, checked at every step of the ball (1/240 s), so the frame rate does not matter. The fence behind the line only stops it.
- **A restart is walked to.** The nearest player of the side fetches the ball and puts it down; then four seconds count. After them the other side has it. The others stay 3 m away.
- **A shot on its way counts after the whistle**; a drawn match goes on with a golden goal and then the penalties.
- **What the computer players think is pure code** (`think.ts`): places, passing lanes and the chance of a shot, looked at about three times a second. Levels change speed, reaction and aim, never the rules.
- **The aim mark is the target of the kick**: `strike` solves the launch that brings the ball there.

## M17 sitting — 2026-12-25

- **Hips come down to the real seat** (`src/realism/people-seat.ts`): the clips are made for one chair and one body. The height of each seat is measured in the finished models (`src/systems/seats.ts`, `top` in `data/details/seats.json`), the thickness of each sitting body is in `SITTING`. The feet stay on the floor and the knees find their place; short legs come up on the balls of the feet. Praying and squatting are not touched. After a new body or chair `people-seat.test.ts` says which number is wrong.
- **Nobody is shown on a chair that is not drawn** (`src/state/seats.ts`): one rule for the people of the campus, of tasks and of stories. The gallery of F Block shows tables and chairs of the cafe within 25 m.
- **People get up first and walk then**, and sit down only within 5 cm of the seat (`src/systems/npc-sim.ts`).

## M17 cricket match — 2026-12-25

- **A ball is worked out in plain TypeScript, not in the picture** (`src/minigames/cricket/play.ts`): flight, bat, fielders, throws and runners go in fixed steps of 1/240 s in the pitch's own frame. The same clicks give the same ball at every frame rate, a replay is the same ball played again, and unit tests play thousands.
- **The right moment to click is when the ball is at the bat.** ±0.045 s is perfect and goes exactly where one aims, ±0.09 s good (up to 15° beside it), ±0.145 s an edge. The bat catches up by itself: the swing is wound up before the ball arrives.
- **The view is the aim** (1.7 times the mouse), read from the moment of the click. All sides are open; the shot (drive, cut, pull, sweep, glance) follows from direction and length, and one that does not suit the ball has a smaller window.
- **The fence close to the bat gives one run**, the far boundary four or six (`NEAR`, 38 m). On the real ground the fence is 4 to 18 m from the striker on some sides.
- **Levels were set with robots** (80 matches of five overs each): a beginner wins most matches on easy, a normal player about half on normal, an expert does not always win.

- **A good shot has to pay** (after the play test). The ball leaves the bat harder, the grass slows it more, a fast ball cannot be stopped at full stretch, a man at full run needs a moment to turn and throw, and the deep man no longer stands straight behind the bowler. No run is given that was not run. A perfect shot along the ground on normal: straight about 1, into a gap 2 to 3, at a man 0.
- **Levels were set with robots** (40 matches of five overs each). Runs an over on normal: a beginner 5, good timing without aim 5, good timing into the gaps 12; on hard 4, 5 and 9 to 10. The two-over targets are 14 to 20 to chase, and 11 to 15, 18 to 23 or 21 to 27 to defend.

## M17 controls of the small games — 2026-12-25

- **What you see is where it goes.** Penalties and the rally games draw a ring where the ball will go. In penalties the ball flies exactly there: height counts, and more than three quarters of the power lifts the ball, over the bar if you aim high. In badminton and table tennis a well timed stroke lands at the ring, a badly timed one beside it.
- **Keepers react** (`futsal/penalty.ts`). The other keeper dives 0.14 to 0.26 s after the kick, always to the right side, and reaches as far as the time allows. For their kicks you see the ball first and then dive; whoever goes more than 0.12 s before the kick is sent the wrong way.
- **Aim and power freeze when the button is let go** (basketball, penalties, paper throw), although the ball leaves a little later.
- **The ground sets the speed of the bowling view, not shadows or blades of grass** (measured with GPU timers at 1080p medium: whole campus 18 of 21 ms, dry grass and soil 8). Bumps are now read 4 times along the slant and gloss once (colour stays at 8), and the base sheets under the lawns are drawn last, so covered pixels cost nothing: a fifth less for the whole campus. A cricket match also draws at most 1.5 million pixels (never under 0.85 of the screen) unless the player set the sharpness or a level with glow (`src/minigames/cricket/sharpness.ts`).
- **Lane cricket: the best moment is when the ball is at the bat** (0.04 s before, was 0.12 s). Space, left and right click all count at their own moment.
- **A stroke in a rally that comes far too early is no longer the end of the point:** the game says "Too early" and the right one still counts. The opponents return more balls than before, because exact clicks made the player stronger. A corner is only hard to return when the ball was met well, and the badminton window is 0.26 s (was 0.32).
- **The age of the picture is not taken off a click.** Players move ahead of a ball they see coming, so on a slow laptop it would reward late clicks, and the same click would count differently at 20 and at 60 pictures per second.
- **Games that are aimed take the mouse when they start.** If it is free again, for example after the pause menu, the first click only takes it and does not kick. Where the browser refuses the mouse, every click counts.
- **Mouse speed is a setting** (25 to 300 %), for the view and for aiming.

## M17 CBD, library, glass doors — 2026-12-25

- **Glass main doors open for whoever is within 3.2 m and never block.** `src/systems/entrance-doors.ts` (state), `src/realism/glass-doors.ts` (one draw call for all of them, none when out of view). The blocks are listed in `swingDoors` of `data/details/interiors.json`; `art/blocks.py` reads the same list and leaves out its fixed leaves there. All six blocks are in it; a block that is added must be exported again.
- **`hallAt` in `campus.json`** keeps the entrance hall of the library behind its old facade, so nothing inside moved when the door did.
- **The garden of the CBD lies 45 cm lower than the campus** (this replaces the short ramp behind the steps). `low` in `data/details/courtyard.json` gives the outline and the depth. `art/courtyard.py` builds everything as before and lowers it at the end (`sink` in `art/cbd.py`); terraces, steps, ramp and wall come after that. The part's manifest carries the outline as `low`, `npm run build:outdoor` copies it into `outdoor.json`, and `baseHeightAt` in `src/world/outdoor.ts` is the only function that knows the height of bare ground: physics, walking map, trunks, seats, sounds and starting points ask it or read numbers made with it. The flat ground has a hole there, like under the blocks. No block, door, road or area moved.

## M17 rooms of the blocks signed B, C and D — 2026-12-25

- **Rooms keep their ids when they move.** Stories, tasks, clues and saves name rooms by id, so only `side`, `half`, `order` and `share` changed. New keys of a room are in docs/CAMPUS_SPEC.md.
- **Lockers, service window, carved door and mat are data** (`lockers`, `receptions`, `carvedDoors` in `data/details/interiors.json`). Lockers are drawn with the wall, so they cost no draw call, and have one box in the player physics.
- **Block D has a simple open atrium** through two floors with wooden rails and a skylight, not the eight-sided one with a lattice; the stairs stay straight.

## M17 passages between the blocks — 2026-12-25

- **A passage is one entry in the data** (`links` of a building). It only names the two floors and the signs; `src/systems/links.ts` works out from both layouts where the corridors meet, and the block with the entry builds the piece between the walls. A passage that would lead nowhere or need stairs stops the loading with a plain error.
- **30 cm between the floors are two steps of 15 cm.** People and the player take a step without a jump, and the walking map joins both floors.
- **The other block is drawn only when a straight line leads through every opening** (`src/realism/rooms-links.ts`), and then only the one floor behind the passage. So the draw calls of two blocks do not add up in the corridors and rooms.
- **The Seminar Hall keeps its 130 places.** The passage on the second floor takes 2.4 m from that side, so the shares of the office, the hall, CS-13 and CS-14 changed.
- **A passage may turn a corner** (`bend`): from the end of a corridor beside the outside wall to the wall of the other block. The one from the block signed B to Block C lies inside the outline of the wing that is already in the outside model, so no wall outside has to change.

## M17 F Block inside — 2026-12-25

- **The book shop is a `back` room of the cafe floor** (kind `shop`, `doorAt` = place of its door along the front). Washrooms and kitchen moved up so that it stands in the far corner beside the kitchen, as in the owner's video. The photocopy task, clue, box, cat and suspect use its counter. The area `book-photocopy` outside stays until the shops outside are rebuilt.
- **The photo hunt has the brick gate of F Block instead of the outdoor book shop**: its pictures are drawn outdoors only.
- **A lab with `capacity` in `data/campus.json` gets exactly that many computers**, half on each side of a 1.2 m walkway, on 0.78 m desks (`lab_desk`). Other labs stay as they were.
- **Glass fronts have a look** (`front` in `data/details/interiors.json`): `glazing`, `counter` (book shop) and `frosted` (offices of F). `glassDoors` says which leaves go with them.
- **Tall windows of F's upper halls begin at 1.05 m**, above the brown strip, as in the videos; not down to the floor.

## M17 the campus halves joined — 2026-12-25

- **What walls hide is not drawn** (`src/realism/outlook.ts`, `src/realism/unseen.ts`). Window panes are painted, so from inside a block the campus outside only shows through an entrance. Sight goes from cell to cell through doorways, glass fronts and floor openings; without a view out the campus and the other blocks are left out of the picture, and so are people in rooms that cannot be seen. Everything still throws its shadow, which keeps the sun out of the rooms. The rule is always on the safe side: doors count as open, and a gap that leads nowhere known counts as a view out. **A passage between two blocks is a way into the next block, not a view out** (`outlooksOf`): sight goes on through its rooms, and the other block is left out only when none of them can be seen. **A new opening to the outside must be an entrance or a gap in the walls of the layout, and a window with a real view needs a change there.**
- **With an entrance in sight, only what lies behind its opening is drawn** (`Outlook.outThere`): parts of the campus and people outside are left out when no direction through the opening reaches them. Of parked vehicles each one is asked, because all car parks share a mesh; plants stay as they are.
- **The way between the corner rooms of Block D is as far along the wall as the Highway door** (Old Auditorium 10.5 m deep, Electrical Engineering 8.7 m; both sizes are guesses). A window at the end of a corridor gives way to a door there.

## M17 ground, gym and arm wrestling — 2026-12-25

- **Arm wrestling is a game of beats** (`src/minigames/armwrestling`): one click when a ring closes round the hands pushes, holding the right button (or F) stops the other one's push and costs strength. After 35 seconds every push counts more, so that a round always ends. Robots in `rules.test.ts` keep the three opponents apart. Men wrestle with men, women with women, and nothing is at stake.
- **The volleyball net is cut out of the picture during a cricket match** (`VOLLEYBALL_NET` in `sports/courts.ts`), like the drawn wicket; nothing has to be built twice.
- **More doors for the blocks signed A and D are `porch` portals** in `data/details/blocks.json`: a wall may now have several portals (`portals_by_edge` in `art/blocks.py`), `depth` gives a landing with steps on three sides, `lights` a narrow window on each side. The parapet and the tile bands go on above such a door.
- **A door at the end of a corridor opens as wide as the corridor**, not as wide as its passage: before, its collision opening reached some centimetres into the rooms beside it.
- **Close trees are drawn from the front to the back** (`sortForSides` in `src/realism/plants-lod.ts`): every close model keeps its leaves in seven orders and draws the one for the side the player stands on. The picture is the same to the last pixel. They also change to the middle model 15 % sooner. Tried and dropped: drawing the depth of the trees first (12 more draw calls, slower, and soft leaf edges changed).

## M17 gates and shops — 2026-12-25

- **Gate 2 and Gate-3 changed places** in `data/campus.json`, in the order of the list: Gate 2 comes first, because people's ways start from the first gate. The road from Gate 2 to the Highway has the id `gate2-road` now, the way in from Gate-3 is the new area `gate3-road`. Clock and saved games name neither.
- **Gate 2 has a barrier instead of closed leaves** (`gates.open` in `data/details/north.json`); its leaves stand open on the street side, where nobody can walk into them. The player still cannot leave through it.
- **Juice corner and tuck shop stand against the boundary wall, right of Gate 2**, not between F Block and the wall where the student map draws two boxes: the owner says "right of the gate", and his photo shows a shop in a rendered wall with paving in front. The old photocopy shop can so be taken away on its own.
- **A shop can have its own words**: `dialogue` of an area in `data/campus.json` names the file in `data/dialogue` that its counter opens when no task is waiting.
- **The outdoor book and photocopy shop is gone** (area `book-photocopy`): the shop is the room `F-G-BOOKSHOP` in the F Block cafe. Task, clue, box, cat, suspect and photo hunt were moved there together with the room.

## M17 terraces and curved stair of F Block — 2026-12-25

- **The terraces of F are outdoors.** Who stands on one is outside: the whole facade is drawn, and the hall is seen through its open door. `terraces` in `data/details/interiors.json` holds the measures for the block model, the colliders and the rules; `src/systems/terrace.ts` explains the fields. The way out is a passage from the hall, as at the entrances.
- **The curved stair is data too** (`curves` in the same file, `src/systems/curved-stair.ts`): the drawing and the colliders come from the same line. It stands in the first opening of the hall and is an extra way; the main stairs stay.
- **Plain colours outside share one mesh per part** (`src/realism/plain.ts`, material `plain`): the picture stays the same, with about 20 draw calls less. Meshes that a game takes pieces out of (`ALONE` there) keep their own.
- **From a room, blocks further than about 70 to 80 m away use their light model**, 35 m nearer than outdoors.
- **The light models of all blocks are drawn as one mesh per material** (`src/realism/far-blocks.ts`); which of them show is a matter of the index. Six draw calls instead of up to 28.
- **Terrace doors count as openings for what shows from inside** (`src/realism/outlook.ts`), like the entrances; so do the openings in the floors between the storeys. Somebody out on a terrace is outside, and nothing is left out there.
- **Close and middle plants have a fragment shader of their own** (`LEAF_PIXEL` in `src/realism/plants-material.ts`): it knows one sun, and takes the light of the sky and the lamps, the haze and the wetness from the corners of a leaf card. A second sun, a spot light or a point light would not reach the plants: add it there. Measured with GPU timers, old and new in turn. Tried and dropped: cards cut to six corners (no gain), a third fewer cards (2 to 3 ms, but holes in the crowns), leaf pictures without slanted reads (1 to 1.4 ms, but blurred hedge tops). Grass, leaf corners and two-sided leaves cost next to nothing.

## M17 inside of Block D, second part — 2026-12-25

- **The things of the mystery have their shaders built before they appear** (`src/mystery/prepare.ts`). A clue is built when the player comes near and freed when they leave, so its shader was built in the middle of a walk: one picture of a full second at the tea glass. One unseen sample for each kind of material now stays for as long as the mystery lasts, and nothing is put into the world before these are ready. A test compares the samples with all things.
- **Second staircase of Block D** (`exitStairs` in `data/details/interiors.json`, `ExitStairs` in `src/systems/interior.ts`). The end of the lower corridor rises to the floor above and comes out before the Highway door. It is one more ramp of the layout (`layout.exit`), so collision, walking map and saved places need nothing of their own; the floor above gets a railed hole. A flight between two walls has a rail on both and no open side. A corner room whose way is taken by the opening gets its door on the open hall (`doorAt`). From the road and from the rooms beside the stairs both floors are drawn.
- **Eight-sided openings** (`"1/octagon"` in `atriums` of `data/details/interiors.json`). An opening stays a rectangle with a `corner` that is cut off, so everything that only asks "is this over the opening" still works. Rails, edge, floor and ceiling in the corners and the skylight follow the eight sides; for walking the corners are strips of floor that end on the slanting edge, where the rail stands. Such an opening also stands free of the outside wall, with a gallery all round.
- **The half level at the entrance of Block D is not built.** Every part of the game knows a floor as one height for the whole block: which floor somebody is on follows from the height alone (`floorAt`, used for drawing, sound, furniture, doors and saved places), and walls belong to a floor by the height of their foot. A hall 1.7 m between two floors would need an exception in all of these. Moving the whole floors instead would break the three passages to Block C (at most 0.32 m between the floors) and the windows of the outside model. It needs floors with parts of different heights first.
- **Big halls are furnished from a table** (`data/details/halls.json`, `src/systems/halls.ts`). Rooms get their furniture from a layout for their kind; the halls of the library, C and D are no such rooms, so their pieces are listed one by one in metres of the building. The table also names the ways people walk, and a test keeps them free, because the walking map does not know furniture.
- **Keepers of the shops** have their person, cloth and, where needed, their place in `data/details/keepers.json`; the other people still get their look by chance.
- **`within` of a game's spot** (`data/minigames.json`) limits only the line "E Play": the phone and "take me there" still know the whole room.

## M18 classroom games: a living class — 2026-12-25

- **Rules first, room second.** "Five questions", the lab puzzle and the book hunt keep their rules, ids and keys in `rounds.ts` / `rounds-game.ts` and are on the screen at once. The room (`classroom/class-quiz.ts`, `classroom/lab-class.ts`, `bookhunt/library.ts`) is a view that is fetched when the game starts and only reads the rules. If it cannot be fetched, the game still works.
- **After the last answer the room stays 2.6 to 2.8 s**, so that the reaction is seen. The answer itself counts at once, as before.
- **The class works.** `ClassStage` has `work` (`write` or `type`), `play`, `react` and `glance`; the acts are those of the packs `study`, `social` and `crowd`. Two who whisper are always two men or two women. The seated camera is at 1.34 to 1.36 m, so that a full class does not hide the board.
- **Things on desks are one mesh** for the whole room (`clutter.ts`), own shapes. Only people whose model surely wears no backpack get a bag beside the chair.
- **The question stands in the room:** in handwriting on the board, with its answers on the projector screen; code stands on the player's own monitor. The panel is a flat strip with the answer buttons.
- **The clock on the back wall** shows the time of the game while a class game runs (`clock.ts`). The clock of the furniture itself still stands.
- **Library:** the letters of the shelves and the call numbers belong to the game and are not the real ones of the campus library. The large signs on the shelves are there only during the hunt. In the story of the exam week the hunt has no such room yet.
- **Difficulty is unchanged** in "Don't get caught", "Paper throw" and "Presentation day": in the paper throw nobody was added who could stop a paper, and the three parts of the audience are measured from the same chairs as before.

## M18 people and things round the small games — 2026-12-25

- **Every sport has people who watch** (`src/minigames/sports/watchers.ts`). Their eyes follow the ball, most of them are for the player, and they clap, cheer or hold their heads after a point. They are there only while a game runs; the people of the campus are not drawn in the same places meanwhile.
- **Places and things beside the courts are data** (`watch` and `things` in `data/details/sports.json`): benches that are already drawn, standing groups, scoreboards, boundary rope, shamiana, bags and bottles. All of it is a placeholder: nobody has said that the real courts have a scoreboard. `stands.test.ts` keeps people and things off the playing areas and people apart from each other.
- **A group is only men or only women**, as people stand together on the campus. At the arm wrestling table everybody is like the players.
- **Boards show the real score** of the game, drawn again only when it changes. Shirts have numbers (`src/minigames/sports/bib.ts`), no names and no brands.
- **The scalp has the shade of the hair** (`src/realism/people-scalp.ts`). The coarser bodies have thinner hair, and the skin under it looked like bald spots. The vertices of the scalp are marked when a body is loaded; the models stay as they are.
- **A slow line:** arm wrestling begins when both bodies have arrived (at most 20 s), the crowd of every game is asked for after the players, and the published game fetches the code of the small games ahead, 15 s after the campus is there (`src/minigames/ahead.ts`).
- **What a crowd costs:** four of them cast a shadow, bodies start at the middle model except where they stand right before the camera, and bodies behind the camera move only about twice a second. The things of one sport are one mesh.
- **Chess and carrom have somebody across the table** (`src/minigames/board/rival.ts`): an invented person who looks at the board, thinks, looks up, and whose hand really brings the piece or flicks the striker. A piece the arm cannot reach moves without the hand. The strength of the play is unchanged; the name in the panel replaces the word "Computer". The camera sits a little lower and further back, so that the face is in the picture; C still shows the board from above.
- **Friends at the table** sit only where the room has space (`friends.ts`). Whoever would be nearer than 0.9 m to the camera, or show only hands at the edge, is left out.
- **The chess clock shows the time really used** by each side and ends no game. Powder on the carrom board is wiped away where discs slide; it changes nothing in the physics.
- **Chai rush:** what was served stands on a ledge until the guest goes. Hands and heads show how much patience is left; the patience itself is the same as before.
- **Parking and repair:** the solid motorbike model is taken apart in the shader (`parkingpuzzle/bike.ts`): wheels, bars and stand move, still one draw call. The friend and the people who watch are invented.

## M18 cricket by the owner's wishes — 2026-12-25

- **Perfect is a promise.** Right side and green: a left click is always four along the ground, a right click always six (`Stroke.sure`). Fielders cannot stop these. The wrong side is decided by one number per ball (`setup.aid.luck`): miss, catch, thick edge for one, lucky four. The replay has the same number.
- **The bar runs from the release** and is in the green when the ball is at the bat. The level changes the width of the green and the speed of the ball; the hard level has no green side on the ground.
- **Menus free the mouse.** Every game that starts with a question shows it in the middle and can be clicked. Esc pauses cricket; the other games still end with Esc.
- **The crowd is voices and hands only**, made by the code (`audio-synth-crowd.ts`): hum, roar, "ooh" and the appeal. The only instrument is the plain duff.
- **Entrance** (`cricket/entrance.ts`): flight behind the questions, both teams walk in, coin toss in a whole match. A click skips the walk; Restart goes straight to the first ball. No handshake, because the captains can be a man and a woman.

## M19 cricket, second round — 2026-12-25

- **The landing spot and a short hint show from the first step of the run-up.** The ball is drawn before he runs in, so nothing is guessed. On the hard level both wait until the last half second, and there is no hint.
- **The bat starts with the click.** It waits high at the back and needs 0.13 s to the ball.
- **The screen is the board of a ground:** score on number plates at the lower left, keys as pictures over the bar, field at the lower right. The panel at the side is only for screen readers in this game (`own` in `MiniGameHud`).
- **Commentary** (`cricket/commentary.ts`, lines in `commentary-lines.ts`): Edward (English) and Zubair (Urdu) are invented; no voice or saying of a real commentator is copied. With both on, one calls the ball and the other answers, and they swap after every ball. The words stand on the screen; recordings are optional (`src/world/commentary-voice.ts`), and without them everything works in silence. The choice stays in the browser.
- **Weak balls** (`weak` in `people.ts`): the timing of a batter is a quarter worse against the ball he likes least, in the right place. After two in a row he waits for it, and the tip changes.
- **The trail shows the kind of ball**, but the googly has the colour of leg spin and the slower ball that of a fast one.
- **Handshake after all:** two men shake hands; when the captains are a man and a woman, both put a hand on the heart.
- **Before the first ball of an innings** the batters walk in and the fielders run out (3.4 s, a click skips it).
- **The voices are made by a computer** (`scripts/commentary-lines.mjs`, `scripts/build-commentary.py`), offline and only once; the game carries two finished files (about 2.8 MB each) and fetches only the chosen language when a match begins. A real recording can replace any single line. The crowd is a little quieter while somebody speaks.
- **One screen before the match** (`src/ui/GroundMenu.tsx`): bowlers, overs, target and commentary together, your player beside it, the last choice is kept. `hud.setup` describes it and `act('row:choice')` / `act('go')` answers. Pause and toss have the same look: the blue of your side, the slant of a bowler's arm, the seam of the ball.
- **The match on the screen is one strip** along the lower edge, as on television (score, both batters, bowler, this over, what is needed). The bar is the pitch with a ball running along it. The keys are shown in the first over only.
- **Second set of voices:** the owner found the first ones flat and wrong. English is now `bm_fable`; Urdu is `hm_omega`, read from Devanagari and made 14 % deeper. Both sound close to a microphone. No voice of a real commentator is copied.
- **The words flow:** the line of the shot ends open and the result follows at once; the second man waits 0.6 s; quiet balls get few words or none. "7 needed from 5 balls" is one whole sentence for up to 12 runs and 6 balls, not put together from pieces.
- **The crowd is at 30 %** of what it was (`CROWD` in `game.ts`), and half of that while somebody speaks.
- **Third set of voices, with feeling:** the owner chose the deep Urdu voice and a livelier English one, and wanted joy that fits the moment. English is spoken by Indic-Mio (asked to be happy); its voice pattern is our own computer voice `am_fenrir`, never a person. `scripts/feeling.py` then lifts both voices by what happened (`FEEL` in `build-commentary.py`): the voice rises, moves more, and the great word is drawn out. A huge six gets all of it, a single nothing.
- **Fourth set of voices, spoken beat by beat:** the owner found the third set flat and lifeless. Every line now has beats (`scripts/commentary/en.json`, `ur.json`): low, calm, fast, rising, held, shouted, falling. Both men are spoken by Kokoro with length, pitch and strength set for every beat, so a line goes from a whisper to a shout. Indic-Mio is no longer used, and `scripts/feeling.py` is gone.
- **The commentators follow the ball** (`cricket/live.ts`): while it is in the air or a fielder runs, a short line is called ("Up it goes...", "Will he catch it?"), only if it ends before the result, once for each moment of a ball.
- **Six kinds of six, five kinds of four:** huge, just over, straight, leg side, off side, two in a row (`sixSlots`, `fourSlots`). The kind is measured, not drawn by lot: the nearer the click to the very middle of the green, the further the ball really flies (about 8, 14 or 20 m over the rope). A line comes back only after at least half of the lines for that moment were heard.

## M20 futsal like cricket — 2026-12-26

- **One screen before the match** (`FutsalMatch.settings`): players, time, level, and the opponents with one note each (`futsal/cast.ts`). The note is true: Hamza runs faster, Usman shoots harder, Talha passes better, Saad tackles sooner. `3v3`, `5v5` and `quick` open the same screen with another choice made; penalties have a small one of their own. Esc pauses.
- **The bar decides the shot** (`futsal/plays.ts`): green is exact, a little more scatters, red goes over the bar. A shot just beside the post still finds the goal on easy and normal. The height of the ball chooses header, volley or foot; nobody has to know a key for it.
- **Two new ways to win the ball or keep it:** Space is a feint that can send the man in front the wrong way (less often on hard, and less often when repeated); Shift + F is a slide. A slide that meets the man before the ball is a free kick for him.
- **The camera turns by itself** towards ball and goal when the mouse has rested for a second, never while you aim. It stands higher and nearer, and comes closer in front of the goal. The roof of a team bench steps aside when the camera is behind it (`shelters.ts`).
- **A goal is shown twice:** the scorer's run, then the last two seconds slowly from beside the net (`replay.ts` keeps joints, not a film). A click skips either. No prostration among the celebrations: prayer is not a game. Men hug men; for a woman everybody claps.
- **One list of events** (`futsal/events.ts`): kick-off, pass, shot, save, goal and so on pass once through `tell`, with an optional `onEvent`. The words on the screen come from it; a commentary can listen to the same list.
- **Nobody plays in a long kurta:** the bodies are chosen in `cast.ts`. The referee wears black, runs along the side line and only shows what `rules.ts` and `lines.ts` have decided.
- **Edward and Zubair call the futsal too** (`futsal/commentary.ts`, lines in `scripts/commentary/futsal-*.json`): the same two invented men, 209 lines in each language. They listen to the one list of events. A shot, save or goal cuts in; small things are said only when nobody speaks.
- **Two reviews before joining** found faults that no test had seen: the click that skips the entrance also kicked the ball away; a goal run over the line went to the last one who had kicked; a click held early froze the player in the basketball shootout on screens with more than 60 pictures a second. All three are repaired, the last one with a test.

## M20 basketball, badminton and table tennis like cricket — 2026-12-26

- **The same frame for every ground game** (`sports/tv.ts`, `duel.ts`, `pause.ts`, `GroundMenu.tsx`): one screen before the game, a short entrance with a handshake (hand on the heart between a man and a woman), a strip along the lower edge, keys as pictures, Esc pauses. A click skips entrance and repeat.
- **Basketball has 1 v 1** (`basketball/duel.ts`): dribble, burst, crossover, fake, block, steal, layup and rebound against one of four opponents. A ball won inside the arc must go out first, except on the easy level. In the shootout the last ball counts when it left the hand in time.
- **Badminton and table tennis have three strokes for each ball** (`rally-game.ts`): the clever one is marked green, the bar shows early and late. The opponent gets used to a stroke that is repeated.
- **Everybody plays in track pants** (`sports/trackpants.ts`), laid over the trousers of the model. Shirt and bib have the same colour, so that nothing looks torn where the cloth shows through.

## M20 two kinds of commentary — 2026-12-26

- **The owner wants both sets of voices to choose from:** "Funky" is the set spoken beat by beat, "Standard" the calmer one. The menu shows the choice only when recordings of both are there (`stylesOf`). Funky ships first.
- **More dialogues:** at least seven for every moment of the match. A line comes back only from the third that was heard longest ago, also in the next match.
- **One file for each game, kind and language** (`audio/commentary-<game>-<kind>-<language>.bin`): every line is its own small Opus file inside it and is unpacked only when it is spoken. Together they are half as large as before, and the long unpacking at the start is gone.

## M21 small games, second life: the shared parts — 2026-12-26

- **Confidence and DC notices** (`src/state/conduct-store.ts`): the owner wants consequences. Every notice takes a third of the confidence, the third one is WASTED and takes the progress (missions, points, bombs). Notices count for one visit. This replaces the old rule "no progression"; name, settings, photos and bookmarks stay untouched.
- **A start card and an Esc menu for every remade game** (`MiniGameDef.card`, `src/ui/StartCard.tsx`): the host shows them and holds the game; a game without a card behaves as before. `hud().goal` is the one line at the top.
- **Film tricks in one place** (`src/fx/screen.ts`): black, red, grey, dark edges, shaking, slow motion, heartbeat. The host clears them after every game. Horror scenes and shaking can be switched off in the settings; no light flashes more than three times a second.
- **Sounds of a topic live in a file of their own** (`src/fx/sounds/<topic>.ts`) and are found by the library without a list.

## M21 small games, second life: each game — 2026-12-26

- **Everything is played with hands and bodies**, not with buttons on a panel. The old question-and-answer versions of rumours, farewell, the night puzzles and the torn photo are gone; their places and people stay.
- **Mystery:** a torn photo in pieces hidden on the campus replaces the riddles. H costs 10 points. Things of rain, night and fog can always be found now. Old saves with all 20 things get no second bomb.
- **Class quiz and CS lab:** the quiz is a paper on the desk, pass at 5 of 10; a look at the neighbour only rules out one box. Lab programs run in a small Python of our own, pass at 3 of 5.
- **Don't get caught and Paper throw:** darkness is made by turning lights down while drawing (`gloom.ts`), without new lights or shaders. In the dark only face and scarf of the teacher are lit, never the shape of the body. A notice comes only the second time (until 27 December the third). With horror scenes switched off both games stay bright.
- **Presentation and Attendance:** voices are computed murmurs. Campus people are hidden during the race. The crowd that celebrates is only of the player's gender.
- **Driving** (`src/driving/`): any parked car or motorbike with E. Vehicles never enter buildings or prayer areas, never leave the campus, and brake by themselves before people. The ramp to the basement is a fade.
- **Campus rumours is now Catch the whisper, Farewell day is played by hand;** both use `src/stories/live`. No prayer caps where eggs fly or people are laughed at.
- **Campus radio:** the cabin is an invented prop. A prank call is spoken only when all its lines are recorded, otherwise it is written. Speech only, a plain duff, no melody.
- **Exam week and project demo:** marks come from what the player has read; in the demo the power must be off before a repair. No DC notices in either.
- **Bomb F Block:** the owner asked for it, for the game only. The block is empty, everybody stands behind a safe line before the count can start, the reason (a cheap demolition offer) is invented. The fall is worked out in a worker and played back; the real block is only hidden, generated files stay untouched.
- **The bike won't start, Campus after dark:** hand work. The switch boxes are placeholders. The shadow of the torch is drawn every second frame, outside the lights of the scene.
- **Rain:** one mirror on the ground at medium and higher quality, drawn every second frame; none at low.
- **Size limits:** first download 40 MB, everything together 50 MB (`npm run check:bundle`).
- **Browser tests on GitHub's Mac computers** (branch `feature/browser-tests`): Linux and Windows machines there have no graphics chip and are far too slow. Exact moments are still checked on a real laptop.

## M21 small games, second life: after the newcomer tests and the code checks — 2026-12-26

- **Leaving gives the place back:** who leaves Bomb F Block, Rain dash, After dark, Catch the whisper or Farewell day without a result stands where they stood before. The older campus games stay as they were.
- **Nothing sounds while a menu is open:** effects, engines and voices are silent in every menu and during WASTED; rain and birds go on. One switch in the audio engine for all games.
- **Keys and clicks count only when no card and no menu is open** (`src/minigames/free/pointing.ts`). Start and "Go on" take the mouse again if the browser has given it once in this visit.
- **Bomb F Block:** the four bombs are used, and the reward is given, together at the big blast. The ruins are one smooth net, at most 0.5 m up for every metre, because a player climbs 40 degrees.
- **Exam week:** the reward comes with the third mark. The pictures of the night are prepared behind the start card, not in one go.
- **Hidden things:** no invitations for 20 seconds after a find. The reward for all 20 is given again on the next visit if WASTED took it.
- **Rain dash:** three stars need at most one fall, two stars at most four; paper soaks faster while the umbrella is inside out.
- **Presentation day:** the class rises from front to back without the deep bow. **Attendance rush:** no dark blink at block doors.
- **Catch the whisper:** giant things count only where one really sees them, not in the box round them.
- **What can be used** (`findFocus`): the distance is asked first, then whether somebody sits there. It took up to a fifth of the time before.
- **Speed measured alone** on the laptop with Intel Iris Xe, medium quality: 60 pictures per second in nearly every new game, 48 in a storm on foot, 55 in Attendance rush, 58 in Rain dash.

## M22 buildings after the photos — 2026-12-26

- **F Block, brick portal:** sizes measured in the photos. The glass arch fills about four fifths of the front, one metre of brick at each side, and the inner block steps back in four layers (`data/details/blocks.json`, `pier` and `block`). The front is 0.6 m higher than before.
- **Colours are matched to the photos by numbers** (red to green to blue), not by eye: F Block darker and redder, the other blocks a warm brown, cream walls a little warmer. Glass of F Block is darker.
- **Size of the bricks stays:** three rows are as high as the blue band, in the photos and in the game.
- **Sun on the blue tiles** may shine but never turns them white.
- **Room windows of F Block** stand 18 cm deep instead of 34: their black frames came through the glass outside.
- **Blocks A to E** keep their shape: piers, bands, windows and portals were compared with the photos and fit.
- **Two voice sets for futsal and cricket:** Funky and Standard, chosen in the commentary menu; Funky stays the default. Standard is VoxCPM2 (Apache-2.0), both men invented. Every line was recorded on GitHub machines and compared with its text by speech recognition; lines with long pauses were recorded again and stray sounds behind the last word cut. The credits say that the voices are computer voices.

## M23 commentary on a slow line — 2026-12-27

- **Only the chosen voices are fetched** (`src/world/voice-stream.ts`), from the moment the setup screen opens, beside the queue of the campus files. Another choice, or leaving the game, gives up what is still on its way.
- **A line is spoken as soon as it has arrived.** The files begin with what a match begins with, then one line for every moment, then the second ones (`python -I scripts/build-commentary.py order`); the sound of every line is unchanged.
- **A cut or silent connection goes on by itself where it stopped;** until then the words stand on the screen. A page that stood still for a while is not taken for a silent connection.

## M23 cricket: appeals and reviews — 2026-12-27

- **The umpire can be wrong,** seldom and only in close cases. Whoever loses the decision may ask once an innings (twice in ten overs); a review is kept when the decision changes or it is the umpire's call. The pictures show only the ball as it was played.
- **A ball is counted once, after the last word.** While the umpire or a player thinks, nothing is added.
- **A click always goes on:** from the result to the next ball without the replay, from the review to its last word. The bowler is there within two and a half seconds.
- **The right moment stands at the bat** as a ring that closes; the bar is large only on the easy level.
- **W and S are the feet until the ball is hit, then they run.** Holding a key over the hit does not send anybody off.
- Cricket, light and field: the light is a row of the start screen, by day a night match too. Lines about floodlights are only spoken when these are on. Your own field stands from the first ball when you bowl; key 9 offers it as well.

## Multiplayer on the version of 26 December — 2026-12-26

- **Team sports with friends keep the match code they were tested with** (`src/multiplayer/match/`: cricket, futsal, basketball, badminton, table tennis), on the common parts in `src/minigames/sports/`. The rebuilt matches of `src/minigames/` are for one player so far; their 1v1, referee, replay and commentary do not come to friends yet. This replaces "the mini-games are not copied" for these five; all other games are still the sessions of `src/minigames/`.
- **Voice:** pieces of sound are laid one behind the other and never on top of each other. A late line makes the wait longer (0.18 to 0.6 s) and only silence is left out to catch up. Measured online with two windows on one laptop and 25 s of speech: before, 738 of 1,223 pieces lay on others; afterwards none, with two short holes and 0.33 s of wait.
- **Friends begin at the same moment**, so they see no start card. The aim and the keys stand on the card of the offer and on a card in the first 14 seconds.
- **The leader makes the teams** and starts (AR's wish, 27 December). Nothing starts by itself any more, except after three minutes.
- **Five friends in a game for four:** the fifth plays against the computer on a second court at the same time. The leader decides who.
- **Badminton and table tennis:** all four stand on the court. In badminton each has a half, in table tennis partners hit in turns, as in the real rules.
- **Fielding in cricket** is a small version: a friend walks to his place before the ball, his man runs by himself, and one click makes the hands sure and the throw quick. Free running after the ball would need the ball to be decided on more than one computer.
- **Light:** by day the choices are "As outside", "Night, dark" and "Night, all lights on"; after dark "Dark" and "All lights on". The light of all floodlights together is the torch that every material knows already, hung high over the ground, so no shader grows.
- **Your own field** has five men and a keeper. Not allowed: more than two behind the bat on the leg side (as in the laws), more than four deep (our own number), and men too close to each other, the bat or the boundary.
- **A late edge goes to the keeper on every level.** Easy has a wide window for hits, and its edge began only when the ball had passed the stumps. Now it ends at the stumps.

## M23 tutorials and keys — 2026-12-27

- **Every small game has an animated tutorial** (`src/tutorials/games/<id>.ts`), drawn by code, loaded only when somebody opens it. "Watch tutorial" or T on the start or setup screen; nobody has to see it. Each step is a loop of 4 to 9 seconds, drawn from the time alone, so it can be paused, repeated and tested.
- **The keys are drawn as keycaps** on a sign at the edge of the picture (`src/ui/KeysBar.tsx`). It shows only what works now, and a real press lights its cap. After 14 seconds it folds; the key with the question mark opens and folds it.
- **The words on the start card and the keys in the code belong together:** change both.

## M23 futsal: easier keys and passes — 2026-12-27

- **The view from the side line is the usual one and needs the keys alone:** W A S D or the arrows run, J passes or wins the ball, K shoots or slides. The view from behind with the mouse stays as a choice.
- **A pass goes to the friend in the direction of the keys,** without a direction to the one who is most free. On Easy the others only reach a pass when it comes nearly to their feet (0.4 of their usual reach, 0.75 on Normal, all of it on Hard).
- **Help by level stands in one table** (`HELP` in `src/minigames/futsal/control.ts`): time before they attack you, tackles, shots that never go over the bar on Easy.
- **Penalties:** W A S D move a ring, the ball goes there; hold K and let go in the green; A and D dive. On Easy the other keeper starts 0.13 s later.

## M23 women — 2026-12-27

- **Every woman has her head covered, always and everywhere** (owner's rule): on the campus, in classes, games, stories, among spectators, on the avatar page and as the player's own figure. Loose clothes that cover everything: long kameez, wide shalwar, sleeves to the wrist.
- **The kameez hangs straight** from chest and shoulder blades to the hips (`straight` in `art/people_wear.py`), on all four women: no waist and nothing of the shape of back or chest.
- **The hem is moved by both legs together** (`fit.own` in `lap_weights`): half of the cloth follows its own leg, half the other one, so it does not wrap round a lifted thigh.
- **The four female bodies have no hair at all.** `student_f1` to `student_f3` were built again with a hijab in their own file, as `student_f4` had already; the backpack, the jeans and the scarf over one shoulder are gone. The extra file `veils.glb` (151 KB) and its code are no longer needed.
- **One door, and it is closed when in doubt.** `loadPerson` (`src/realism/people.ts`) gives a woman back only after `covered` (`src/realism/people-covered.ts`) has found a scarf and no hair in all three levels of detail. If her file does not come, `student_f4` takes her place, or nobody. There is no uncovered body in the game that could be shown for a moment.
- **A new female body** has to be built with `hair=None` and `hijab=...` in `art/people_data.py` and added to `COVERED_BODIES`; without that it is refused and the tests fail.
- **The scarf has its own colour,** one of eight quiet ones: always the same for the same person in the same clothes, never close to the colour of the kameez. It travels in the bone texture behind cloth and skin (`SCARF_AT`).
- **The avatar page** says "Scarf" instead of "Hair" for women: Hijab, Wide hijab, Long hijab, Hijab and glasses. The saved values are the old ones, so old games go on.
- **Proof:** `people-covered.test.ts` looks at each woman in every movement, the whole prayer and with raised arms, from 18 sides: no hair, and no skin but face and hands. `tests/covered.spec.ts` reads every drawn picture of the running game.

## M23 running — 2026-12-27

- **The legs of the running people are planned, not recorded.** `run_legs` in `art/clip_kit.py` places the feet first: landing on the heel, flat sole, rolling over the ball. Then come the height of the hips and the knees. The recorded run was a crouch on the toes. Arms and chest still come from the recording.
- **Three running clips:** Jog at 2.8 m/s, Run at 4.8 m/s and the new Sprint at 6.5 m/s (`RUNS` in `art/people_clips.py`). `PersonMotion` mixes the two nearest ones by speed. The other 15 clips are unchanged.
- **Walking goes over into jogging between 1.9 and 2.4 m/s** (`JOG_FROM`, `JOG_FULL` in `src/realism/people-motion.ts`): half walking and half jogging lets the feet slide, so that stretch is short.
- **Footsteps** of running sound at 3 % and 53 % of the cycle, where the soles land (`CONTACTS` in `src/systems/footsteps.ts`). A step is at most 2.05 m long.
- **Proof:** `src/realism/people-run.test.ts` measures sliding, knees and hips on two men and two women. A standing foot slides less than 0.1 m/s, and less than 0.18 m/s between jogging and running, where two landings are mixed.

## M23 voices and laughing — 2026-12-27

- **Radio callers packed again** (`python scripts/build-radio.py <folder>`): 20,000 bits a second in blocks of 20 ms instead of 12,000 in 60 ms, and nothing above 8 kHz, because the telephone cuts at 3.1 kHz. The error in the telephone range fell from 4.8 to 3.4 dB (five lines). Peaks are turned down by a limiter instead of bent. All callers lie at -21 LUFS, with peaks below -2.9 dB.
- **`rickshaw` and `samosa` are no longer made deeper by a trick:** both were recorded again with a deep computer voice. These two are packed at 19,000 bits a second, because all callers together may be 1.8 MB.
- **Callers play at 0.9 instead of 1.25,** so the limiter of the desk hardly touches them. All callers together may be 1.8 MB (was 1.5).
- **One throat for everybody who laughs** (`src/fx/laugh-voice.ts`), calculated, nobody real: 4 to 5 "ha" a second, never in time, falling pitch, two or three groups with a breath between, ends in air. All sound names stayed; new are `fx-laugh-snort`, `fx-laugh-chuckle` and `fx-laugh-four`.
- **Exam week laughs at five funny moments:** the two who collide, the copier, the friend who wakes up, a wrong answer (then "Shh!"), after the last exam. Never while a mark is shown, never where people pray.
- **Calmer:** alarm clock, papers, pen, claps, crickets of the night and the radio, breath in the rush.
- **The friends' salams are unchanged.**

## M23 calmer sounds — 2026-12-27

- **Rule** (`src/world/sound-calm.test.ts`): between 2 and 6 kHz a loop has at most -34 LUFS and a single sound at most -25. 17 exceptions stand in the test, each with a limit and a reason (rain, horns, the blast).
- **Insects** lie at 2,600 to 3,600 Hz and -44 LUFS, before at 4,000 to 5,000 Hz and -38. One group of a near cricket is heard at a time, with rests of 1.2 to 4 s; it is silent when a person comes within 3 m.
- **Nature does not repeat soon:** its eight loops are 31 to 37 s long. The same recording of a bird comes back after 31 s at the earliest, and a kind of bird rests 15.5 s.
- **Wet ground outside** (not grass) puts a soft wet sound under each step.
- **No recordings of their own for running:** a run is played 3 dB louder and brighter, a landing doubled.

## M23 small games remade — 2026-12-27

- **Chai rush, signs:** a sign has its key and one word, and only what can be used now is bright. The words on the pots (milk, + leaves, wait, pour!, too late) say the next step. A test puts every place and sign through the lens at four shapes of screen: at least 3 % inside the edge, letters at least 14 pixels at 1280 x 720.
- **Chai rush, hands:** every action has one movement of at most 0.6 s. The rules count at the key, not at the end of the movement; the next key shortens a running movement to 0.12 s.
- **Chai rush, sizes:** tea glasses are drawn 1.35 times and samosas 1.2 times as big as real ones, so that they can be read. Rules, times and prices are unchanged.
- **Rain dash: a roof brings the umbrella back.** An umbrella that turned over folds back by itself after 1.2 s without a break in a block or under any roof, standing or running, not while lying on the ground. Three presses of E still work and are quicker. A tree keeps the file dry but does not repair the umbrella (the owner said "inside a block or under a roof"). A bent one straightens three times as fast under a roof, and for 1.5 s after leaving it the wind bends it at half speed.
- **Rain dash, roof or tree:** the picture from above shows both, and many roofs of the model lie below trees. So `src/minigames/world/rain/roofs.ts` asks the finished models of the campus, which hold no plants. New roofs in the models count by themselves.
- **Lost in the fog plays in the evening:** the sun stands 4, 4.5 and 5 degrees under the horizon in the three rounds (`sunAt` for the season), so all lamps are on. The game paints its own blue fog over the grey one of the weather; halos and the beam of the torch are two draw calls, no new light. People stand only outdoors, at least 1.5 m from every building, and under a lamp where there is room.
- **Lost in the fog, help gets less:** a light at the edge shows the side of a call (15 degrees off at most in round 1, 35 in round 2, none in round 3); "Closer" and captions come by themselves only in round 1. Key 1 keeps the player's own choice for captions. If something stands between in round 1, the light leads along the free path.
- **Lost in the fog, on the way:** three things of Zain's give 10 points each and make the next light exact, so a round can give 130 points. Of the strangers who point the way two in three are right, the copycat never. Everybody looks for Zain, women too, and he only waves to them (`docs/OPEN_QUESTIONS.md` 89).
- **Don't get caught** (owner): two chances instead of three. No bar, no red edge, no words that follow the teacher; a small eye shows only how much was noticed. Every look, half turn and walk has a sound at least 0.45 s before (Sir Khamosh 1.15 s); hiding takes 0.26 s.
- **Don't get caught, the class** stiffens at half of the turns and sometimes for nothing; with the first teacher always, and never for nothing. Each walk has its own speed (0.7 to 1.6 m/s) and may stop on the way. "My class" uses the habits of Sir Khamosh until this mission has been done in this browser, for women with Ma'am Saaya's figure.
- **Don't get caught, volume at 0:** the sounds stand on the screen as words ("(steps)"). There is no setting of its own for captions.
- **Don't get caught, the second time:** the DC scene (`classroom/dc-scene.ts`, 14 s; with scary scenes off 4 s and bright), then the known letter, once, also after E or Esc. Other games can call it. Once per lesson each: the teacher at the wall after a flicker, a breath behind the chair, 1.2 s without light. The eyes of the two hard teachers count 1.1 times.
- **Bomb F Block, boxes:** comic toys only (smiling clock, spring, lamp, star "BOOM!"), four draw calls each. Nothing in the game shows or explains anything real, and the block is always empty.
- **Bomb F Block, hiding:** four of twelve places are drawn by chance, each box half under or behind a cover. The arrow leads to the area and goes out within 18 m; then beeps and a meter help, and after 30 s the arrow comes back. The first box keeps its arrow.
- **Bomb F Block, guard:** a little faster (1.85 m/s) and sees further (13.5 m). After two boxes he coughs and looks back. After two catches he gets easier (1.7 m/s, 12 m).
- **Bomb F Block, red button:** when everybody is out, the view goes to the table by itself and the player stays there until E. Before, held running keys carried people past the table. With calm motion on, one walks there. The lamp is orange while waiting and green when the button works.
- **Bomb F Block, ruins:** the dust clears within about six seconds. The cup stands on a small heap of bricks with a warm glow, and the result comes after one look at it.
- **Bomb F Block, cars:** one may drive while searching for the boxes and on the way to the safe line, nowhere else. Every car or motorbike that stands there can be taken with E; no extra car is placed, because all parking places are taken. Within 3 m of a box E means the box.
- **Bomb F Block, guard and cars:** the guard walks only while the boxes are put down, and there driving is closed. So he needs no rule for cars.
- **Bomb F Block, safe line:** the button waits until the car one came with stands behind the tape, among the people or at least 70 m from the block. After 25 seconds it goes on anyway, because a car may be stuck or burnt out.
- **Bomb F Block, accident:** one stands again at the start of the step, with the boxes found so far. During films nobody can be hurt.
- **Cars in small games** go through `src/minigames/free/car.ts`: it passes E on, brakes for the runners of the game, and gives everything back.

## M23 arm wrestling: strength one can see — 2026-12-27

- **The rules did not change.** `strain.ts` turns what happens in the round into back, hips, head, breath and face; `wrestlers.ts` solves the arm after the body, so the elbow stays on its pad and the hands stay together. A test holds this in more than 200 positions for men and for women.
- **`wrestlers.ts` uses `BodySolver` directly** and no longer `sports/athlete.ts`: nobody walks here, and the other sports can change their athlete freely.
- **The display hangs over the hands** (`sign.ts`): who is ahead, PUSH or HOLD, your strength, and what is left of the other one's push. The rules know no strength of the other one, so none is shown.
- **Only the picture runs slowly after the slam,** never the rules, and not with less movement asked for in the system: then there is no tilt and no shake either.
- **The stone table does not jump, two glasses of tea on it do:** the table is part of the campus model.
- **Faces** have only eyes, lids, a jaw and the colour of the skin; there are no muscles in the models.

## M23 driving, damage, health, mini-map (part 3) — 2026-12-27

- **Pushed vehicles:** a hit from 1.2 m/s on moves a parked vehicle; at most six slide at once, the next one stands like a wall. They stay pictures in their row (no draw call) and stay where they are for the visit. One that blocks a gate, a door or the ramp goes home when the player is more than 40 m away from it and from its place.
- **Motorbikes** fall from a push of 2.5 m/s on, to 72°, or lean on what stands beside them. Who gets on lifts them up. On foot one steps over them.
- **Basement:** vehicles that stand there are pieces of furniture and cannot be drawn elsewhere, so they stay hard. Only those somebody has driven there are pushed.
- **Bushes (part 3):** 39 hedge boxes, found from the data, give way from 2 m/s on and take 1.5 m/s from a car and 3 m/s from a motorbike, once per hedge. Flowers, low palms and clipped balls lie down under the wheels; cycads, columns and topiary only shake. At most 120 lie; they get up after 60 s when nobody looks or everybody is 15 m away, and never under a vehicle. People on foot are still stopped, and the navmesh is unchanged. Nothing is saved.
- **Damage of vehicles:** 0 to 100 for one visit, never saved. Dents are pushed in while drawing, the shadow stays whole. At most three damaged ones get a model besides the driven one.
- **Fire:** a warning of 7 s, then it waits up to 6 s for people; if somebody is still within 9 m it goes out without a blast. Never within 25 m of a place of prayer or of people who pray or sit, never in a basement, never in a game that did not ask for driving. One fire at a time. A blast lights no other vehicle.
- **Mini-map:** drawn from `data/details/ground.json` and `data/campus.json` only. It turns with the player, N walks round the rim. Hidden at tables, in stories, TV sports, films, menus, under the big tree and with a camera up. Setting `miniMap`, missing means on. In a basement it shows B1 or B2, not B: B is the sign of the Admin Block.
- **Health** is for one visit and never saved. At 0 comes an accident with a WASTED of its own: missions, points and notices stay, and one wakes up at the Medical Centre. The WASTED of the third notice is unchanged and wins when both come at once.
- **A crash is told once** for each thing that is hit (`src/driving/events.ts`), with the name of the parking place, so that damage stays with a vehicle that is taken and left again.

## M23 punch, kick, dodge (part 4) — 2026-12-27

- **Punch, kick, dodge (R, C, Z)** only between men, and only students who stand or walk. At women, teachers, guards, staff and people who sit or pray the fist does not start. Not within 15 m of a place of prayer, not at the times of prayer, not in classes, library, Medical Centre, games or vehicles.
- **One fight, one notice** ("Hit a student"), however many blows. It comes when the guard stands between the two, or when the player has run 45 m away. Who hit nobody gets none.
- **No blood, nobody lies still:** at the end of his strength the other one sits on the ground for four seconds, gets up and leaves.
- **The plan of the day is never changed:** a fight is a way beside it, like the jump away from a car.
- **The view changes to third person** at the first blow and back three seconds after the fight, because the own body is hidden in first person.
- **All movements are own work;** the CC0 punches of the plan were not needed.

## M23 driving: windows, flames, wet ground — 2026-12-27

- **A window breaks on the side that was hit.** The others crack only with heavy damage (from 60) or in the explosion.
- **The picture in the wet ground is new every fourth frame** on medium and low (before: every second and every third). Each new one costs a small graphics chip about 10 ms, whatever is in it. High is unchanged.
- **Flames come by the clock, not by the frame,** so that a slow computer shows as many.
- **Nothing that moves with a vehicle is written into a buffer in every picture:** wheels and shadows are objects, the glow of the lamps and the motorbikes are uniforms. The graphics chip waited for each such buffer. At night in the rain (Intel, medium, 1280 x 720): car 56 to 59 pictures a second instead of 36 to 40, motorbike 58 to 59 instead of 35 to 39. A test in `src/driving/model.test.ts` watches over it.

## M23 class games: the class comes in piece by piece — 2026-12-27

- **`ClassStage.fill` gives all seats at once, but one face after the other gets ready**, one piece in each frame (`arrive`): people with the same face share the body without the bag. Behind the start card; whoever starts at once sees the rest come within half a second. `stage.here` tells when it is complete.
- **Shaders are built with `renderer.compile` and asked for once a frame** (`build`) while the things of the game are hidden. Before, the first picture waited for them, up to 2.5 s.
- **All class games call `warmOnCard`.** The start card is drawn first, then the class is made.
- **At most six classmates cast a shadow, in Paper throw the three nearest.** Before, all of them did: the switch was set before the body was loaded, and was lost.
- **Attendance rush: the lens gives way to plants** (`rush-view.ts`): closer down to 1.3 m, then up to 0.7 m higher, then 0.4 m to the side. Plants are not hidden. The sizes of the leaves are a table, compared with the models in a test.
- **Nothing that moves in every frame is an `InstancedMesh`** in these games: writing its buffer makes the graphics chip wait. The eleven arrows of Attendance rush are small meshes now (same place, no limit of 60: from about 73 to 147-208 pictures a second), also the dots of the throw.
- **`warm` draws hidden things too**, once, into a tiny picture: a ring or a light that is seen for the first time in the middle of a game stopped it for 0.3 s.

## M24 the first five minutes — 2026-12-28

- **New players begin with the fast day** (owner's decision). Before, an evening visit began on a dark and empty campus. Lahore time stays a choice. Whoever has a saved game or stored settings keeps their clock.
- **Only the very first visit begins at 11:04** (`FIRST_START`) and looks away from the door: between two classes 5 to 9 people are in sight at every department. Every other new game begins at 08:30 in front of the door as before.
- **Best results of the sports are kept in this browser** (owner's decision; the small progression of rule 4 stays as it is: no levels, no ranking, no accounts). One record for each way to play, whatever the level or the number of overs, because the results do not tell them. A futsal match that penalties decided does not count as a win by goals.

## M24 faster first loading — 2026-12-28

Measured with the built game, a new browser profile and 4.5 Mbit/s (Intel laptop, median of 3), from "Start" until the campus opens: at once 28.4 s before and 19.7 s now; after 15 s on the registration page 14.9 s before and 1.6 s now; a second visit 6.3 s and 5.9 s. **On a fast line (50 Mbit/s) the gain is small:** at once 18.6 and 22.6 s before, 18.4 to 18.8 s now; after 15 s on the registration page 4.9 and 5.2 s before, 4.5 and 4.6 s now. There the graphics chip that builds the shaders is the limit, not the line. One stop of about 0.3 s remains in the first moment after opening.

- **The shaders of the campus are asked for while it is still on its way** (`world-shaders.ts`), with samples of its materials, and surfaces that look alike share one shader. Before, about 80 were asked for only when the models were there: 11 to 13 s.
- **Until everything is unpacked the shaders get half of the processor** (`BESIDE`), or the line stands still beside them.
- **Parts of the program come before the finer pictures** (`play-parts.ts`, `fetchBetween`). A test compares the list with `GameScreen.tsx`.
- **A quick "Start" no longer stops the downloads in their order.**
- **Late people are planned in small steps** while the player already walks.
- Tried without a gain: other numbers of shaders at a time, finer pictures that wait for the driver. Not built: shaders without their part for rain first. It is the biggest cost left, but the picture in the rain could suffer.

## M25 the last night: the opening — 2026-12-28

- **The start is a film one only watches** (owner's decision after trying a version that one played: no running, no placing of boxes, no walk to a block, fast messages, no skipping by mistake).
- **The start tells a story** (owner's decision). The goal, the salam and the quick game of the first try are gone; faster loading, the fast day, the first visit at 11:04 and the best results stay.
- **It is a mode of Bomb F Block** (`lastnight`), not a game of its own: guard, boxes, button and places are the same and come with the same download. It is in no list of games.
- **It shows how Story Mode will end** (four boxes, the button). The button is pressed, but nothing is seen to fall.
- **The places of the shots are searched, not written down:** for each shot of the run the game looks for the part of the way where a camera sees the runner, and for the hiding place for something low that is wide enough, with a free view from behind. So they follow the data when the campus changes. The last picture ends in the eyes of the player.
- **The messages keep their time while the campus loads:** the browser moves them on its own (opacity and transform only), their sounds are ordered ahead, and until the last one is over the graphics driver builds only a few shaders at a time (`messagesOn`). Before, one message stood still for 4 to 9 seconds. Measured on Intel Iris Xe, published build: no stop during the messages, and loading takes as long as before (16.8 s after 17.7 s, first visit).
- **Automatic picture quality gets no better during the film** (`QualityGovernor.held`), only quicker. Going up to "Medium plus" builds every shader anew; without a stored shader cache that stopped the film for 13 to 20 seconds (measured on Intel Iris Xe, development server).
- **Everything is drawn once behind the black** before the film begins. On the way to the morning there are stops of up to 0.6 s behind "Four years earlier" (Intel laptop, development server).
- **At most one lightning in 1.4 s**, as everywhere in the game.
- **The save is written before the opening** and not during it: whoever closes the page in the night finds the first morning with Continue, and does not see the opening again.
- **Three students still wait at the first place** (`npcWaits`), so that the morning is not empty.

## MP friends play for and against each other — 2026-12-28

- **A friends' game is always the class of the single player game**, extended through small `protected` hooks whose defaults change nothing alone. A new version of a game is so the new version for friends as well.
- **Basketball one against one:** the next pair plays after every basket; the computer takes a missing side. One page at a time keeps the ball and says what happens to it, the others ask.
- **Campus after dark, Lost in the fog and the class games** repeat what is done, and that only grows. Nobody is the server, and a lost message comes again.
- **Alone the class games are as before.** With friends: twenty sheets of paper for all, a longer registration on the phone (0.6 more for each friend), and F to ask the teacher.
- **Friends in one car:** the page of each player puts the passengers into the vehicle as it is seen there. On the line it is a sitting player with one number more, so the rooms server did not change.
- **In the friends' night cricket the lamps are on.**
- **Book hunt, photo hunt, chai rush, bike repair, parking puzzle, rain dash, ghost race, FYP demo, radio and rumours are shared too.** What a friend did is a number that is sent again and again, so a lost message does no harm. The numbers for them (3 books, 10 s, 1 s) are guesses until friends have played.

## MP rooms like the game for one — 2026-12-28

- **A game in a room begins on the same blue screen as the game for one** (owner's decision). The leader sets it, everybody sees it live, can watch the tutorial and says Ready. What only concerns the own eyes and ears (camera, voices) everybody chooses for himself.
- **Typed chat between the friends of a private room** (owner's decision; before, there was none). It is not stored anywhere, and a person can be muted. No chat with strangers.
- **Friends can watch.** Who does not play sees the match of the others, and "Play alone, friends can watch" shows the own game against the computer. Who watches cannot do anything in the game.
- **All of this is notes on the line of the voices** (`src/multiplayer/net/notes.ts`): the room server hands those bytes to everybody, so it did not have to change. A note may be lost, so what counts is said again. An old page takes a note for a broken piece of voice and drops it.
- **The settings of a match come from its host as its first event.** Without them the game begins after five seconds with the usual ones.
- **The server lets an offer run out after one or three minutes.** While somebody still looks at the tutorial the page of the leader makes it again, and who was ready stays ready.
- **Voices go before notes.** The server lets only three speakers through at a time, so a watched match is sent less often while two talk and waits while three talk. A chat line that did not get through within 8 seconds says "not sent". When three talk without any pause, chat waits; only a change of the server could help there.
- **Who walked away is not kept in the room by notes:** after 8 minutes without a key or the mouse, or with a hidden page, nothing is said again and watching ends.
- **Basketball between friends: a ball may be kept for 20 seconds,** then the other side gets it, and who stands with it for 1.5 seconds dribbles, so that it can be stolen. Before, a match could stand still for ever. Both numbers are a guess (`LIMIT` and `STANDS` in `basketball-duel.ts`); alone against the computer nothing changed.

## MP beside the ground, thrown up, and the lobby — 2026-12-29

- **Who watches or waits stands beside the ground**, on the places of the invented crowd (`games/beside.ts`). Whoever stands on the pitch while friends play there is brought to its edge with one line of explanation, before he presses anything. The picture is dark for a moment, so that nobody is seen jumping.
- **A car throws a friend up a little; nobody is hurt.** The page of the driver decides that he was hit and says it as a note (`toss`), so the room server did not change. The others play it 0.4 s later, because they see the car so much later. Below 2 m/s it is a step aside. The push goes far to the side, so that the car drives past him and not through him. After a fall nothing hits him for 3 seconds. Not hit: who sits, prays, plays a match or is in a vehicle. The numbers in `src/driving/bump.ts` are a guess.
- **An old page does not know the note:** there the friend is only seen moving by himself, as before.
- **In chess in a small window the talk stands at the top**, between the clock and the confidence: the left edge is full of keys.
- **The lobby is a Worker of its own** (`docs/LOBBY.md`), off until `VITE_LOBBY_URL` is set. It is the first chat with strangers, therefore: rules before the first word, no links and numbers, a word list on the server, mute, and silence after three reports. Nothing of the chat is stored.

## Bodies move with weight — 2026-12-29

- **A new motion begins where the body is** and the difference dies away (inertialised change) instead of two clips that are mixed. Setting off, stopping and turning have no frozen or gliding moment any more.
- **A foot that carries is held to its place on the ground,** whatever the clip does; legs and hips follow. Whoever stands wrongly takes a small step. On the straight stairs inside every foot has its own step and the steps are shorter (`soleAt` in `src/world/footing.ts`). The big hall stair and the curved one have a ramp under the feet as before.
- **People up to 22 m away are posed 30 times a second** (before: 15), farther ones 10 times (before: 8). Cost per person and picture on the development laptop: near 26 µs (before 16), middle 8 µs (before 2.5), far 1.6 µs (before 1.1).
- **Athletes take walk and run from a small table of the recorded clips** (`src/minigames/sports/gait-table.ts`, made by `src/dev/people/gait-bake.ts`), not from formulas. Basketball, badminton and table tennis keep the bodies of before to the last digit: `stage.feel = 'plain'`.
- **Whoever is run into is tossed up a little, lands or rolls and stands up, never hurt** (`rig.knock`, `src/systems/bodies/knock.ts`). At most 5 m/s and about 0.9 m high, whatever hits him.
- **No motion matching:** with four gaits and few turns it would choose among almost nothing; it needs many more recordings first.
- **Clothes do not swing by themselves.** Springs for hems and scarf ends were tried and taken out again: in a run the shirt came through the scarf. The scarf has to lie as it does now; swinging clothes need more room between the layers of the bodies first.

## Graphics: the picture one step better — 2026-12-29

- **No new files are downloaded.** Grain on ground and walls, the noise and the light on skin are made in code when the game starts.
- **Grain only in the last nine metres before the eye** (`src/realism/grain.ts`): there the pictures of the materials are too coarse, further away nobody sees it.
- **Four layers of noise lie ready in one picture** (`uLayers` in `atmosphere.ts`), so `nFbm` reads one texel in the big shaders and not four. Patterns made with it look a little different from before; `puddleAt` is not made with it and is unchanged.
- **Colour: a little more strength for weak colours, after the film curve** (`src/realism/grade.ts`), the same with and without the film pass.
- **The sports ground is grass and not forest soil,** with the picture of the lawn. How dry it is and where, is a guess from the photos.
- **Grass: half of the tufts stand in a small field near the feet.** How many there are was cut back on the cheaper steps after measuring.
- **Light shafts, motion blur and soft background only on "High" and "Ultra"** (`src/realism/lens-pass.ts`), one pass that is skipped when nothing is asked for. A game asks with `smear` or `focusOn` (`src/fx/lens.ts`) in every picture. Today only fast driving does.
- **Motion blur and soft background are off for people whose computer asks for less motion,** and there is a switch in the settings.
- **The mirror of wet ground, pools and polished floors existed already** and stayed. Screen-space reflection was not tried: the mirror already shows more than that could.
- **Leaves never fill the picture behind a car** (`src/realism/clear-view.ts`): leaves, twigs and high branches nearer to the camera than the vehicle dissolve in a fixed pattern of points, on foot in third person only the last metre. Trunks, low plants and all shadows stay. With the own eyes and the free camera nothing changes.

## Futsal feels like the big football games — 2026-12-29

- **The keys stay, holding them gives more:** J tapped plays to the feet, J held plays into the run (the ring runs ahead to the place). K let go early bends the ball with the inside of the foot, later it is hit with the laces and dips. Space while J or K is held lifts the ball.
- **What you do with the ball is never decided for you.** Before, the computer could pass it on in the very picture in which you got it.
- **The goal of a match is 3.40 m wide and 2.30 m high** (`FUTSAL_GOAL`, before 3.00 and 2.05; owner: "a little bigger"). The match draws its own frames and hides those of the campus. Outside a match the campus still has the old size: its part is baked (`art/south.py`, `data/details/south.json`).
- **What a room sends is unchanged.** The page of the leader decides every goal; a friend with an old page plays along and only sees the smaller goal. A bent shot is worked out from the kind of kick, so nothing new is sent.
- **A kick of a guest that the leader cannot play at once is tried again for 0.3 s** (`OWED`), and after a pause of the page the clock of the others catches up at up to five times the speed.
- **How well it plays is measured:** `QUALITY=8 npx vitest run --reporter=verbose src/minigames/futsal/quality.test.ts` lets the computer play against itself and counts passes, shots, goals and crowding; `LEVELS=8` does the same for the three levels (`level.test.ts`).
- **The picture stands still for 0.02 to 0.05 s when a shot is hit hard**, only alone: in a room the time of the others goes on.

## Cricket: field lock, time limit and new screen — 2026-12-29

- **The field is closed from the first step of the run-up until the ball is dead** (owner's wish). Before that the bowler waits at his mark until everybody stands. There were four causes: alone, nobody waited for men who still walked after a change; in rooms the new field came only with the run-up, the men arrived when the ball left the hand, and a late word still moved a man in the middle of the run-up.
- **The keeper takes his place when the ball is chosen,** up for spin and back for pace, and not when it leaves the hand. The batter can read that from him, as in real cricket.
- **Time:** 20 s before an over, 8 s between balls, at least 12 s after a change, 20 s with the field plan open. A clock over the score shows it to everybody, red in the last 5 s. At zero the field stands as it is and the bowler runs in by himself with a fair ball. A paused game does not count. The computer bowls after 0.3 s. The numbers are a guess (`time-limit.ts`).
- **In rooms the clock of the host counts.** Three new words: `plan` (the field as it stands, and that it is closed), `clock` and `sets` (somebody looks at his map). The old words did not change. A page from before does not know them and leaves them out: it still plays, but sees a new field as late as before.
- **A captain who changes a role at the very moment of the run-up calls it off** for everybody: the order of the server decides.
- **The screen is a strip on the lower edge** with the seam of the ball. The bar for the right moment runs on it and not over the batter; results come in from the right edge, because the friends of a room stand at the left. The clock and the confidence of the campus are hidden during a match.
- **The pitch is painted in the browser** (`pitch.ts`), nothing is downloaded. The clay strip is made up for the match: on the campus there is a slab. It is only there while a game runs.

## Real sounds — 2026-12-29

- **Recordings take the place of computed sounds of the same name** (`src/world/audio-recorded.ts`): same name, same loudness, same moment, so no game had to change for it. The computed sound stays and is heard until the recording has arrived, or when it never comes.
- **One small file for each group** (`public/audio/sfx-*.bin`), fetched when the group is wanted. Together about 5 MB. The limit of all files together went from 50 to 60 MB (`scripts/check-bundle.ts`).
- **Only CC0 and CC BY**, with title, author, licence and address in `scripts/sfx-credits.json`, `docs/ASSET_LICENSES.md` and `public/licences.txt`.
- **The calm rule holds for recordings too:** the sheet knows how loud each one is between 2 and 6 kHz, and a test compares it with the same limits.
- **A hit begins with its first sample**, cut in the browser after unpacking, because every decoder leaves another gap in front.
- **An engine has two sounds:** one that turns over at rest and one that pulls. The second was recorded at changing speed and brought to one speed.
- **Kept as computed sounds:** birds other than the crow, the cricket close by, tyres that squeal, table tennis, the ring and net of basketball, room tones, everything with a rhythm. No recording was found that is free, fits Lahore and is clearly better.
- **Beds that come from one side are mono, and crowds are unpacked at half the rate**, as the computed ones were: `tests/audio.spec.ts` allows 130 MB of unpacked sound.
- **The crowd gives way to the commentators** while they speak. In futsal the people round the court now react.

## Feel: one front from the title to play — 2026-12-29

- **One form everywhere: "the side".** The blue of the ground games' start screen with its stitched red seam stands at the left edge of every page: title, registration, loading, pause, settings, map, time, start card and Esc menu. A page that follows a page only changes its words; the blue stays. Tiles, arches, signs on chains and enamel plates in the menus are gone. The key signs of the single games keep their own materials, because they belong to those games.
- **Yellow means one thing: the next step.** At most one action is yellow, and it comes first. What cannot be used yet is not shown (Continue without a save).
- **Times:** a press 0.05 s, a change 0.14 s, a page 0.28 s. A page that leaves is a copy without focus or names (`src/ui/side.ts`), so the next page and play never wait for it. With reduced motion there is none.
- **The picture behind the menus is one camera** that walks nearer from page to page and is not built anew.
- **Colours, times and slabs are variables** at the head of `src/app/styles.css`. The old names point to the new ones, so that signs in other areas fit without a change there.
- **The first keys come in three steps** (look and walk, then E and V, then phone and Esc), and the display steps back while a page is open.
- **The last night, second cut:** the same story and texts, about ten seconds shorter. The camera has a weight (a spring without swinging) and is in the movement right after a cut. The messages are on a phone. The film ends in the eyes of the player and its bars open into play, without black.
- **The last night is never lost to a slow computer:** it waits as long as the walking map is being made (up to four minutes; before, 25 seconds) and asks up to six times for its file. It is given up only when there is no place for it.

## Games around the campus, "next level" (29 December 2026, games-world)

- The screen of the world games and of a fight uses the dusk tokens of `src/ui/look.css`. Start card, result card and the board signs belong to other parts and were not touched.
- A game says which line of its score card warns (`WorldHud.urgent`) and what the own best is (`WorldHud.best`). Countdowns tick in their last seconds with the plain tick of the start, no melody.
- Own best, kept in this browser (`world-best`): now also the fewest moves of each parking yard (only moves one made oneself), runs of street cricket, bikes repaired in one visit, and the time of Bomb F Block.
- Enter on a result plays the same game again (world games and bike yard games), except when a button has the keyboard or friends are on (Enter is for talking there).
- Street cricket tells the house rules in the first round only; later rounds show the target. The status line says how many runs are still needed.

## Cricket: bodies, crowd, evening — 2026-12-29

- **Pictures only.** Who reaches a ball, who holds it and who is out is decided as before (`play.ts`). `moves.ts` chooses the move that fits: a catch low, high, over the shoulder or at full stretch to three sides, a stop headlong or sliding, a ball that jumps out of the hands. One small change in the logic: a man who dropped a ball cannot pick it up in the same instant (0.55 s), which was the time he needed already for the next try.
- **The keeper breaks the wicket by hand** when somebody runs for his end: the bails fly 0.15 s after the catch. The decision still falls at the catch.
- **Three moments are slow** (`moments.ts`): a clean six at the bat, a catch at full stretch, a run-out by a step. Only for whoever plays alone; with friends the clock is one for all. Not with "reduced motion". It does not give away whether the catch is held.
- **By day a match alone begins in the late afternoon** (16:02, sun between long shadows, lamps on). Later the trees put the whole ground into the shade. "As outside" and the night are still there, and friends keep their three lights.
- **The front row has chairs.** People get up at a six (nine of ten), at a wicket (six) and at a four (a third), some early and some late. Between the balls some wave, look at the phone or walk over to others. After the first half and at the end some go home along the rope; they stop at the last group, because behind them is the wall.
- **The mown stripes are one see-through sheet** over the grass of the campus (`grass.ts`): one draw call, no texture.

## Slow replays and one goal a day — 2026-12-29

- **A replay shows what was drawn, it does not play the ball again.** `src/minigames/sports/tape.ts` keeps the last seconds as numbers (every joint, the ball, stumps, nets) in memory that is taken once; `sports/replay.ts` shows them slowly from two places. So hands, ball and net are the same as in the match, whatever the rules of the game are.
- **Only alone.** Rooms play as before: futsal with its short repeat, cricket with the ball played again. How a room could show the same replay to all stands at the head of `sports/replay.ts`: the leader sends only the moment and the angles, for every page has its own tape.
- **Any key ends it at once and is not heard by the match.** F keeps a picture in Photos, O switches replays off, the pause menu switches them on again. After a review in cricket there is none, because everybody has just seen it.
- **Left out:** the penalties after a draw.
- **One goal a day** (`data/daily.json`, `src/systems/daily.ts`) comes from the date in Pakistan, without a server. Only the best of today is kept, and it is forgotten tomorrow: no streak, no points, no reminder. The news names it once a day, after 40 s of calm walking and never in a prayer place. What is played with friends does not count.

## Menus of the campus: glass, tiles, one step back — 2026-12-29

- **The blue side with the seam belongs to the ground games now.** All other menus are rounded cards in the colours of `src/ui/look.css`. Marigold is the one next step and the focus, rose is the way, white is what is chosen. `src/ui/side.ts` knows both families, so a card never counts as the side of a match.
- **The pause menu is a wall of tiles over the blurred game** (`src/ui/menus/PauseMenu.tsx`). Every tile has a key, and M, P, T and O are the keys of the walk, so the menu teaches them. The focus is one frame that glides; the mouse takes it along. The pictures are the real map, three start cards of the games that ship anyway, and drawings: no new file is downloaded.
- **Esc is one step back, no longer out of everything.** From a page that was opened in the pause menu it leads to its tile; a menu that was opened with its own key in the game closes at once. Which menu stands behind is kept in `src/ui/menus/store.ts`, not in the save.
- **On a slider Up and Down go to the next row.** Before, they changed the value, and one was caught on it. Left and Right change it.
- **The settings stay one long list with its parts at the left,** because all of it can be searched and read at once. A reset puts back a part or everything, but never the clock: that is the day one is in, not a taste.
- **A waypoint can be any place** (`lead` in `src/state/guide-store.ts`). To a building the way leads to its nearest door; gardens and courts to their middle, or to the rim when the middle is full. A click on free ground is a mark of one's own. All places come from `data/campus.json`. The minutes on foot are counted with 1.45 m/s (a guess).
- **Friends of a room are on the large map** while it is open: the rooms lend their list (`src/ui/menus/map-friends.ts`).
- **In the Games app "Show the way" and "Go now" are there at once,** without "Take me there" before them.

## Running, stopping, turning and the eye behind the player — 2026-12-29

- **The free walk has weight, and still answers the key in the same step** (`FreeWalk`, `WALK_FEEL` in `src/systems/player-controller.ts`). A quarter of the wanted speed is there at once, walking pace after 0.25 s, a full run after 0.45 s. Letting go brakes on 0.13 m from a walk and 0.5 m from a run. The numbers are by feel.
- **At speed the way bends instead of jumping:** 11 rad/s at walking pace, 5.5 rad/s at a full run, and up to 30 % of the pace is lost in a quarter turn. Straight back (more than 130 degrees) is a planted foot that brakes hard, then a push off: no loop to the side, also with the player's own eyes.
- **A game with a pace of its own keeps the old way exactly** (`MoveInput.pace`: full speed at once, body turned at once): futsal, cricket, the fight and every other game that sets `pace`. Only the walk over the campus changed.
- **Speed against a wall wears off** (12 % a step) and is not taken away at once: the first touch of a stair needs the push, or the capsule does not climb it.
- **The body turns to the way it goes** (`faceWay`: at most 10 rad/s), on a planted foot already to where the keys want to go. Head and shoulders are ahead of the hips as before (`people.ts`).
- **Leaning is small and comes from the bend of the way itself**, not from how fast the body is turned: 0.014 rad per m/s² to the side, at most 0.1 rad (before 0.055 and 0.26, from the turn of the body, which flipped at every A or D). Forward and back are a little less as well.
- **Whoever runs hard turns the shoulders against the hips, lifts the knees and bends the elbows** (`PersonStyle.drive`, `applyStyle`): 0.07 rad at the hips, 0.13 rad at the chest, 5 cm more at the foot behind and 11 cm on its way to the front, elbows a third further. The feet on the ground stay where the clips put them. Young people have a drive near 1, old ones and guards less; the plain style has 0, so the athletes of the ground games and their gait table are as before. No new clips.
- **Whoever brakes hard takes short quick steps, and the arms need 0.2 s from walking to running and back.** Before, the hands jumped at up to 15 m/s when one stopped; now 3 m/s.
- **The pictures lie between two steps of the physics** (`PlayerController.feetAt`, `FixedStepper.share`): body and camera are drawn at the place between the last two steps, so 60 steps against 30 to 75 pictures a second do not jerk. What the game works with (focus, rooms, friends, the saved place) is still the real place of the step.
- **The eye follows on springs that never swing** (`src/systems/follow-camera.ts`): 0.035 s over the ground, 0.09 s in height (stairs), where one looks is never smoothed. At a full run it stands 0.45 m further back and the lens is 4 degrees wider (2 with one's own eyes); to the side it looks up to 0.4 m ahead. Before a wall the arm comes in within three hundredths of a second and is never more than 0.1 m longer than the free way; it goes out slowly. Beside a wall the shoulder comes in, too.
- **With one's own eyes only the edges of steps are rounded** (0.04 s); there is no bobbing of the head.
- **The lens is given back plain** to whoever takes the camera (a game, a vehicle), unless they have set their own already.

## The HUD of the walk — 2026-12-29

- **Walking about, only the small map is on the screen.** Every other part has one corner, comes when it changes or matters (180 ms, 8 px), stays about 3.5 s and goes (400 ms): the three bars top left with the task under them, the DC notices top right with the news under them, the place over the map, and day, time and direction only when called. This is how the big open-world games behave; no picture, sign or word of them is used.
- **Holding Tab calls everything back** (`src/ui/Hud.tsx`, in the controls list as "Show clock, place, task and bars"). Tab was free everywhere in the walk; a field one writes in keeps its Tab, and no menu loses it, because the key is only read while no menu is open.
- **The map is a lying rectangle in the lower left corner**, the player's mark at 70 % of its height, so more is seen ahead. It shows 46 m ahead standing, up to 62 m running, 100 m in a car and up to 150 m in a fast one. A rose line is the way (from the walking map of the people; a dashed straight line where no way is known, as inside) and a number says the metres. In a room under 30 m² it is away. It is still one picture moved by CSS twenty times a second; React draws nothing while one walks.
- **Somebody is after the player:** `setHunt()` in `src/ui/hud/store.ts` turns the frame of the map red, draws the place they search, and the next DC mark becomes an outline (somebody has noticed), filled when the notice is written, beating when they lose you. A fight already sets "noticed". The games that hunt (the guard, Don't get caught) only have to call it.
- **The three tiles of confidence are now a marigold bar** beside health (rose) and stamina (turquoise). Each has its own sign, low values are striped and beat once a second: nothing is told by colour alone. The tiles stay in the phone. Stamina has no game behind it yet: `setStamina()` is ready for the running.
- **What E does stands at the lower middle right** in white words with the key, never over the player; the first keys stand beside the map, a salam beside the prompt.
- **A number that changes pops to 1.08, counts for 0.6 s and a small "+40" floats off** (`src/ui/hud/CountUp.tsx`). The counting writes the text itself, so React draws once.
- **The news** (`tell()` in the same store) takes what `notify()` of the tasks said in the middle of the picture: at the right edge, at most four lines, and the same line again counts up.
- **The card with the name of the goal goes after 7 s**, because the map has the way and the metres; Tab brings it back, X always stops it. Without the map (switched off) it stays and tells the metres.
- **Boards and menus of the table games** (`minigame-hud.css`) are dusk glass now instead of the blue of the ground games. The signs with the keys keep the material of each game.
- **Two new settings:** `hudScale` (0.8 to 1.6, size of the words) and `hudAlways` (everything stays). Both are on the settings page under "On screen".
- **Tests that looked for the old places were changed with the wish:** `tests/minimap.spec.ts` (the map may not leave the screen at any edge; more parts are checked for lying on each other) and the unit tests of the map (rectangle instead of dial). `tests/hud.spec.ts` is new.

## The new start screen (29 December 2026)

The owner chose from three concepts: the first picture and the loading of A, the menu of B, the card of C.

- **Four pages, one day:** FAST LAHORE behind the domes, the arcade with the menu, Gate 3 with the student card, and your name in the sky while a day goes by. Every page opens out of the picture of the one before (`src/ui/title/travel.ts`). Any key or click ends a movement; the next page answers under it already.
- **The first picture comes once per visit.** Any key or click goes on. From the game one comes back to the menu at once.
- **Pictures fill the window, words fit into it:** both are drawn on a sheet of 1600 x 900 (`stage.ts`).
- **All pictures and clips come from the game's own figures and campus.** Only the chosen arch plays. No pattern lies behind the menu.
- **"Play with friends" opens the room as soon as one stands on the campus** (`with-friends.ts`), with the saved game or after the card.
- **"Delete save" is in the menu and asks once more.**
- **Typefaces:** Protest Strike for titles and names, Figtree for small text; both are files of the game.
- **The campus gets ready behind the pages only while nobody presses anything** (`src/ui/title/quiet.ts`): building it stops the page for moments, and every press has to answer at once.
- **Less movement in the system settings:** still pictures, no ways between the pages.
- **Tests go through `toMenu()`** in `tests/helpers.ts`; the order in the menu changed with the wish.

## Rooms on a bad line — 2026-12-29

- **Short delay and a guess instead of a long wait.** Friends were drawn 400 ms in the past on every line, and still jumped when one message was late. Now the delay follows the line (130 to 600 ms) and a late message is bridged by a guess that is taken back softly. A wrong guess of some decimetres for a moment is better than a friend who freezes and leaps.
- **The page of the player decides when news is needed**, because it knows what the others guess. So there is less data, and a kick or a stop is still told sooner. The messages, the server and the pages from before stay as they are.
- **Waves, nods and looks are made on every page** from what it knows already. No handshake: for that two must want it, and only men with men or women with women.
- **The server is asked by a plain request after a silence**, because it has no word for "are you there" and is not changed. It costs one request in 30 s of silence for each player.

## Next level: "Don't get caught" is very hard — 2026-12-29

- **The owner wants it extremely tough; the rule is that every catch is the player's own fault.** Whatever can see the phone has a sound at least 0.45 s before, hiding takes 0.26 s, and only eyes can catch: light, a wrong arrow, the CR and a caught friend stop at 0.88 of the suspicion. A unit test plays somebody with 220 ms who misses no sound: never seen by any teacher.
- **Two sounds, one of them honest:** the marker stops before every look and also for a bluff; a shoe turns 0.12 s later only when a look follows. Beginners hide every time and lose time, listeners stay on the phone.
- **The teacher learns:** three times out at the same moment (0.2 s) after turning back, and the next look falls just after that moment. Second and third looks, half turns that reach the class, walks with their own speed and stops.
- **The page needs attention:** five courses, eleven arrows. A held key alone saves nothing; wrong or late throws the bar back one mark and buzzes.
- **Suspicion hardly falls** (0.012 per s, before 0.13) and starts at 0.2 after the first catch. The room gets darker and quieter with it. After a catch a card says what was heard, when the hand let go and what had been noticed before.
- **Measured, not guessed:** `sneak-players.ts` plays the real game with three kinds of players; `ODDS=150 npx vitest run src/minigames/classroom/sneak-odds.test.ts` writes the table to `reference/out/odds.txt`. All numbers of the difficulty are in `strict.ts` and `courses.ts`. With 200 games each, first / second / last teacher: careless 0 / 0 / 0 %, good 22 / 10 / 2 %, near perfect 59 / 50 / 19 %. The players are models: how real people do is not known yet.
- **"Easy" is gone:** 100 s for all three. The first teacher only has no false stiffening of the class and two looks without tricks at the beginning.

## Cars and bikes, second round — 2026-12-29

- **Tyres let go softly from jogging pace on (2.6 to 5.2 m/s):** front and back axle have a hold of their own, weight moves to the front when braking and to the back with gas. The handbrake frees the back axle. Below that the car simply follows its wheels, so parking is easy. The numbers are chosen by feel, not measured on a real car.
- **The back axle of a slow car follows its nose.** Only so do the lines of the reversing view lie where the car really goes (within 20 cm in the test, for every kind of car).
- **The two head lamps use the light of the torch,** so no new lamp is counted in the picture. A broken lamp gives no light on its side.
- **In a pause the lamps of car and instruments stay as they were.**
- **Gaps between the panels of a car** are at most 6 mm wide and a dark shade of its paint. This is done when the model is loaded (`thinSeams` in `src/realism/vehicles.ts`); the model file is unchanged.

## A livelier campus — 2026-12-29

- **On Lahore time the lessons have a change of rooms:** they end at 9:50 and 11:20, the next bell is at 10:00 and 11:30. People leave one after the other, most are there in time, about one in seven comes at the last moment and runs. How many and how late is a guess.
- **Friends who go the same way walk side by side and in step** (`npc-sim.ts`), men with men and women with women, one behind the other where it is narrow. Whoever is ahead waits. Everybody goes alone to the own chair, and nobody is called away from a prayer.
- **Friends on the lawns visit the next circle more often** (`npc-friends.ts`: up to four visits of 3.4 to 5 minutes, before two of 4 to 6), because those who leave together no longer say goodbye to each other.
- **Good manners are a layer over the plan of the day** (`npc-manners.ts`): looking up, stepping aside for a runner, a push and a friendly word when the player runs into somebody, eyes that follow a fast car. Plan and ways do not change, so nobody gets lost by it. People at prayer do not move and do not look.
- **Staff at work:** a guard walks from gate to gate, gardeners go from bed to bed, cleaners sweep the halls between two doors (`npc-staff.ts`). Which guard goes where is a guess (invented people).
- **When it rains** each one notices it a little later than the next, and most of them run for a roof.
- **Birds on the lawns** hop, peck and fly up when somebody comes near (`npc-birds.ts`); gone at night and in the rain.
- **Nobody is drawn on top of the limit of the graphics step** (`npcCap`). What the crowd costs and what looks wrong in it is counted, not judged by eye: `npx vitest run src/systems/npc-life.test.ts`.

## Repairs of the owner's list — 2026-12-30

- **Bomb F Block can be lost.** Finding and planting have a clock each, worked out from the length of the ways, and shorter with every evening that was won (down to 70 %). From the first box on a guard looks for the player; three times caught ends the evening. All numbers are in `bombfblock/clock.ts` and `seeker.ts` and are chosen by feel. Friends share the clock of the host; since 30 December 2026 the guard looks for them, too. A player with an older version simply sees no clock.
- **The motorbike leans at most 24 degrees** (before 41) and with a soft spring, so it is not the true physics of a fast bend any more.
- **The mouse wheel zooms** (`src/state/zoom.ts`). On foot and driving it moves the camera, which still stops at walls. In games that lead their own camera it only changes the lens, so nothing about the game itself changes. Every one remembers its own.
- **One board of carrom is a game.** It ends by itself three seconds after the last coin; the match to 25 over several boards is gone.
- **The paper bridge has a table of its own** in the Drawing Labs (invented for the case, not a fact about the campus). Taking the case leads there.

## Outside beside the photos (30 December 2026)

- **Night:** the moon is brighter and soft, and `around` in `src/systems/sky.ts` adds an even light from all sides, so that faces turned away from the lamps can be read. It fades out before sunrise. Lamps reach 18 m.
- **Lit windows** show a plain room behind the glass (ceiling lamps, walls, shelves), drawn by the shader without extra triangles. Which windows are lit is random.
- **`fittings`** in `data/details/blocks.json` holds pipes, cables, boxes, cameras and lamps on the walls of blocks A and F (ids). Their places are read off the photos by eye; the south half of F's front repeats the north half.
- Brick has soot, damp and salt; paths and car park are less red; the parked cars have more dark colours, as in the photos.

## 30 December 2026: the wardrobe

- **Colours:** 24 for shirts and dresses, 24 for scarves, 12 for trousers, and a wheel of our own for any other. A colour is kept as `#rrggbb` and checked (`src/systems/wardrobe.ts`). Older saves have no clothes in them and look as before.
- **Prints** (stripes, checks, polo bands, block print, flowers, dots, embroidery) are drawn by the shader from the standing body. They need no picture, no download and no extra draw call.
- **Haya before looks:** what a woman wears is moved away from every colour that looks like skin, and her scarf also from the colour of her dress, whatever was chosen (`wearable` in `people-covered.ts`, tested with colours from the whole wheel on every skin). All dresses stay as long and as loose as they were.
- **Rooms:** the server and older players know six colours and refuse anything else. They still get the nearest of the six; the real clothes follow in a note between the players, which older pages drop.
- **Own picture:** 206 × 256 pixels, drawn anew, so that place and camera are not in it. It has its own key in this browser, is not in the save and is in no message. It is shown on the card and on the first page of the phone.
- **Lists:** the department list is the browser's own `select` in the look of the card (`appearance: base-select`, Chrome and Edge). Firefox and Safari still show their own list in the card's colours. Scarf and cut are buttons now.

## Futsal and cricket in a room (30 December 2026)

- **Replay for all.** A tape is never sent. In futsal the leader sends one line, `goal`: how long before the line the foot was at the ball. Every page finds on its own tape when the ball crossed the line, so all see the same pictures equally long after the leader. One key alone ends nothing: when all have pressed one (`skip`), it ends for all. If the leader plays again, it ends everywhere. In cricket every page shows its own replay of the same ball; the next ball ends it.
- **A friend comes in, and one more match** (`src/multiplayer/again.ts`). The room server cannot change the teams of a match. So the leader's page ends it at the next break, offers the same game again, the pages say yes by themselves, and the new match takes over score, half and clock (futsal) or the balls so far (cricket). The waiting friend comes in after 25 seconds at the latest. No new server is needed. A page from before this day does not say yes by itself: after 7 seconds it is an ordinary offer, and the match begins from zero.
- **The computer bowls only when its field stands.** Before, its ball was told first and the page that told it waited up to 4 seconds for its own men to walk. After the host had left, the ball was over for the batter before this page had shown it.
- **A slow line** is tested with two real pages and 150 ms between them (`tests/multiplayer-far.spec.ts`): your own step, shot, bat and run may not wait for the line, and nobody may jump.
- **Left out:** changing the team during a match. It is possible on the start screen.
- New messages are new kinds, never new fields of old ones: older pages leave them out.

## 30 December 2026: clothes that move a little, and joins between movements

- **Hems swing** (`src/realism/people-cloth.ts`): the free part of a kameez or an apron below the waist, and the loose legs of a shalwar below that hem. They trail behind the legs, swing on after a stop, open a little in a turn and stir in the wind. This replaces "clothes do not swing by themselves" from before.
- **Cloth only goes away from the body and level with the ground,** at most 6 cm, never towards the body and never up. How far is told by the place on the resting body, so all layers of one place go together. That is why nothing underneath can come through, which was the fault of the first try with springs. It costs no draw call, no attribute and no picture: two free numbers of `wear` and two free texels behind the bones.
- **Still on purpose:** the head scarf in every pose, short shirts, jeans and the uniform (they hang too short or too tight), and everybody who sits, prays, falls or is further away than 22 m. No man has hair long enough to swing and no woman shows any. There is no jacket and no loose dupatta end in the bodies. Players in the ground games have a body of their own and stay as they were.
- **A knee never folds backwards** (`reachArm`): down the stairs it did for one picture at some steps.
- **Down the stairs the body follows the foot on its way to the step;** before, it dropped when the foot was already there.
- **A foot that is let go sets off from rest** (`people-feet.ts`), so the first step no longer snaps to the front.
- **Whoever sits down puts the feet to the chair one after the other,** and the hands stay on top of the cloth on the way down and up (`people-lap.ts`).

## 30 December 2026: old trees, a full car park, worn lawns

- **Close-standing trees** come from a plan, not from single places: `data/details/green.json` names areas and kinds, `npm run build:green` puts them only on loose ground, away from walls, benches and other trunks, and writes `public/world/green.json`. After it: `npm run build:outdoor` and `npm run build:navmesh`. It is a part without a model of its own (`model: false`).
- **Car park:** 118 cars and 200 motorbikes, two of three cars white, silver or black. The rows stay full at night: a parked car has a box, a number in the rooms and a place in the driving code, so taking some away by the hour is a change of its own.
- **Leaves and worn grass** are one picture of the campus from above (1024 x 1024, drawn at the start from the trees, the lawn edges and `wear` in green.json). The ground shaders read it and draw single leaves near the eye. No download, no draw call.
- **Rain channels** beside the car park: `drains` in `data/details/south.json`.

## Cards and pages in one look — 2026-12-30

- **One family:** every card and page is written on the evening of the start screen (`--evening`, `--letters`, `--text` in `look.css`), without a box. The blue side with the seam stays with the ground games.
- **The choice of a place, the result and the start card** are in `src/ui/cards`. Each game lives in the arch: students of the start screen, an own drawing (`drawn.tsx`) or the picture of the game.
- **Won, lost, level or done** is worked out from the sentence and the numbers of the result (`outcome.ts`). A game that was left has no card any more, only one line for 3.6 seconds that takes no key and does not free the mouse.
- **Tasks bring points** (learning 20, exploring 30, the others 10), each one once until the campus is left. The amounts are a guess. **Jummah brings none and is not counted** in the progress of the day, and women do not see it on this page.
- **A closed task can be reached:** the page sets the clock to the hour it opens (this changes to the fast day, because Lahore time cannot be moved).
- **On a slow line** the letters and the first picture come before the program of the campus and all other pictures (`first-seen.ts`), but nothing waits longer than 6 seconds.

## 30 December 2026: the way to friends

- **One press makes a room** and puts the invite link into the clipboard; a link opens a card on which Enter joins. From the pause menu that is Esc, "Friends", Enter. Nobody is put into a room without that press, because friends see the name and the place.
- **Friends have a colour** (by the number of the player, eight of them), the same in the list, in the talk and beside the name over the head. The list stands on the campus for five seconds when somebody comes or goes, and with Tab. Place and doing come from the positions that were sent anyway: the room server needs nothing new.
- **Go there** puts you beside a friend, never on his spot, not while one of you is in a vehicle and not out of a game.
- **Games are offered from anywhere** with one press in the panel. Whoever does not lead asks, and one Y of the leader offers it to all; before, the leader had to choose once more.
- **News of friends** at the right edge: here, gone, line lost, back, leads, plays. A new place only after 7 seconds there and at most every 45 seconds for one friend (a guess).
- **Names over heads** fade from 28 to 50 m and step back closer than 3 m, so that they do not cover a face.
- **Lobby:** the sign "looks for players" (docs/LOBBY.md). Its protocol grew without a new number, because it has never been online. Invitations are now remembered in the connection: before, an answer that came after the server had slept was lost.
- **The address `/`** of both servers answers 200, so that the browser log shows no error. For the rooms this counts from the next deployment; until then the old one works as before.

## Light, air and nights, second round — 2026-12-30

- **The moon is not where the real one stands.** It crosses the north, because the real one is behind the fronts of the campus all night. Its light, the light from all sides and the exposure are chosen so that brick, paths and faces can be read; the sky itself is as dark as before.
- **Fronts are lit from below at night** (`src/realism/wall-wash.ts`): fans of warm light every 5.4 m and a brighter part round every entrance of `data/campus.json`, all in the shader of the walls. The photos show floodlights on Block B, but not where each lamp is: the places are a guess.
- **Every entrance has a light over its steps.** It uses the eight lamp slots that are there, so nothing is added to the picture. Lamps outdoors are 1.8 times as strong as before (`OUTDOORS`); rooms and games keep their own.
- **More windows are lit** (about two rooms in five behind plain glass), chosen by chance.
- **Days are hazy as in the photos:** paler sky near the ground, more haze, misty mornings that clear before noon, redder evenings with pink clouds. The numbers are read off the photos by eye.
- **Shadows have an edge of about a quarter of a metre** on every quality step, with the same number of reads.
- **The foot of walls, hedges, benches and posts is dark** (`src/realism/foot-shade.ts`): one picture of the campus from above, worked out while loading from outlines, solids and plants, read once by the ground. Parked cars keep their own shade.

## 30 December 2026: the campus outside is drawn faster

- **Pieces** (`src/realism/cull/pieces.ts`): the big joined meshes of the campus are cut into pieces of some hundred triangles when they are loaded. Only pieces in view are drawn, with one call more per mesh (`WEBGL_multi_draw`). Shape, material and shader stay as they are.
- **Houses hide what is behind them** (`skyline.ts`, `walls.ts`): worked out from the numbers of the very picture that is drawn, always on the safe side, so nothing comes too late when one turns. Shadows, mirrors and photographs are not touched.
- **Shadows of what stands still are kept** (`still-shadows.ts`) in a picture of their own. It is drawn anew when the shadow box moves on, the sun has turned, something was moved, and every 1.5 seconds; people and driven vehicles are drawn on top each time. Its parts wait for a picture in which shadows are due anyway, or walking had shadows in nearly every picture.
- **No long picture:** the shader of the sky's reflection is kept instead of being built anew every 12 minutes of the day, and the place of the group photo is looked for in small pieces.
- **In the evening two of three cars drive home** (`data/details/evening.json`, `src/driving/evening.ts`): each has its own hour between 16:40 and 20:30 and is back between 7:00 and 8:20, the same for everybody. How many and when is a guess after the photos of evenings. A car goes while the player looks elsewhere. Motorbikes, cars that were driven or pushed, and those of a hiding place stay; during a game nothing changes.

## The other games in a room, as good as alone (30 December 2026)

- **Bomb F Block has its guard with friends, too** (`src/multiplayer/games/bomb-seeker.ts`). There is one for all, led by the page of the match's host; he comes at the gate after the first box. Every page says itself when it stands in his light (`thief`), so nobody is caught by a picture that is 150 ms old. He runs after one, and the others are free meanwhile: luring him away is part of the game.
- **Being caught in a room costs only the way back.** Three catches do not end the evening there, because one friend could end it for all. The shared clock ends it.
- **Once more with R** works in every game of a room that has no second court, also in the games where everybody plays for himself. It uses `again.ts` of futsal and cricket. Coming in during a match stays with those two: the others are short.
- **The card at the end** says won or lost from the own side (`ownScore` in `court.ts`). Who only looks on gets neither.
- **Ghost race and rain dash** say first who of the friends was best (`race` in `each-games.ts`): you won, level, or who is first. In the other games of this kind friends work together, so nobody wins there.
- **Best results alone stay as they are:** what is played in a room is not noted among them.
- The kites tick and warn in the last 15 seconds, as the games alone do.
- New messages (`seek`, `thief`) are new kinds. A page from before this day leaves them out and has no guard.
- **Setting off at a run** the legs take up the real speed at once (`PICK_UP`), and the last 4 % of a leg's length are stretched slowly (`SNAP`), so that no knee snaps.
- **After a jump** the deep crouch of the clip is not played any more: the body goes on down as fast as it fell, into the knees, over feet that stay (`land` in `people.ts`).
- **Turning back at a run** the body gathers its turn (`Facing`) and goes round on the ball of the foot that is down; the free foot is lifted over the ground.

## 30 December 2026: 60 pictures a second in Automatic

- **Fine steps inside each step** (`SHARES` in `src/systems/quality.ts`): when the picture comes later than 60 times a second, Automatic first draws fewer pixels (90, 80, 72 %) and only then takes a step down. If fewer pixels bring less than 4 %, the processor is the limit and the full resolution comes back. After 20 calm seconds more pixels are tried; each failed try doubles the wait (at most 320 s).
- **The mean counts, not only the middle picture:** a screen shows a picture of 20 ms after 16.7 or after 33.3 ms, and the middle of those still says 16.7.
- **Small chips (Iris, UHD, Vega) never try the film pass** (`bestStep`): a try built a second version of every shader, and the pass stayed on for the rest of the visit, also at lower steps. On other chips a try that failed is taken back.
- **A better step that is late in its first 20 seconds is given back** instead of being drawn with fewer pixels.
- **Matches** do not go below 72 % of the screen's pixels in each direction. A sharpness chosen by the player and the fixed choices are never touched.
- **The new size is set before the picture is drawn** (`QualityDriver.tsx`), or the canvas is empty for one picture.
- **Halls, prayers, bodies and cars** are worked out in pieces of a few milliseconds while the game runs (`rooms-view.ts`, `src/systems/soon.ts`). A hall that is not finished keeps its dark door glass; closer than 10 m it is finished at once.

### Repairs from the complete tests (30 December 2026)

- **The things of a small game stay out of the picture behind its start card until the driver has their shaders** (`MiniGameHost.tsx`). Built at first sight they stopped the card and its tutorial for seconds. Whoever starts sooner sees them at once.
- **A film without a background gives its decoder back** when it leaves the page (`SeeThrough.tsx`).
- The tests count no listeners that React puts on a picture or film, because they go with the element. "Ten games one after the other" proves it with what the browser still holds.

## Friends see what happens to each other (30 December 2026)

- **Every page tells only what it has caused itself.** Who drives says how his car is bent and what he has pushed; who fights says where the man stands. The others show it with the code they have already, and never tell it on. So nothing goes round in circles.
- **The worse state wins** when two pages know different things about one car. A repair is said on its own (`home`).
- **A burning car of a friend goes up when his page says so,** never where a player sits. When his word is lost, it burns out quietly after a few seconds more.
- **No new kind of message for the server:** all of it goes as notes, so the rooms server stays as it is.
- **Friends can fight each other** (owner's order of the same day). A blow costs what the blow of a man of the campus costs: 8 for the fist, 14 for the foot. No guard comes and there is no notice: three notices end the progress, and nobody shall lose it by playing with a friend. After 8 seconds without a blow it is over; when one is down, there is none for 15 seconds.

## A smooth round (30 December 2026)

- **What a small game takes out of the campus** (stumps, the block, goals, nets) is taken out of the joined meshes, too (`worldcut.ts`). Since the parts were joined for fewer draw calls, both wickets had stood in one place.
- **Cars and motorbikes climb stairs** whose steps are lower than 30 cm and that rise no more than three quarters of a metre on a metre (`climb` in `src/driving/motion.ts`). Terraces, walls, prayer places and the houses stay closed as before.
- **A blast leaves soot** on the ground, on walls and on stalls within 6 m (`src/driving/scorch.ts`): the faces that stand there are drawn once more, dark. It stays four minutes; the six newest are kept. Friends see it, because the blast itself is told to them. The stalls do not break.
- **Leaves between the futsal camera and the court are not drawn** while the match is seen from the side (`sideview.ts`).
- **The worn ground at the bowler's wicket has its own height in the walking map** (`art/south.py`); people sank 17 cm into it.
- **Arm wrestling with friends:** before the pairs are known there is one line at the top and no sign over the hands.
- **New things wait for their own shader** (`src/realism/fresh.ts`): what a game, a car or the birds bring is drawn as soon as the driver has built its shader, at most 6 seconds later. Until now the whole picture stopped for it, 3.3 seconds at the start of futsal with friends. This replaces the waiting behind the start card.
- **Slim poles give way** (owner's order of the same day; `src/driving/poles.ts`): lamps with their banners and flags, signposts, floodlights, flagpoles and the volleyball net. The first hit stops the vehicle and dents it, and the pole leans; the next one bends it; the third lays it down (from 50 km/h two are enough, never one) and the vehicle goes on with about half its speed. The light of a fallen lamp is out. It is mended after five minutes when nobody is near, at once with a new start and when a match clears the ground. Friends see the same, because each hit is told to them. Walls, trees, goals, gates and posts that carry a roof stay hard.

## A figure that takes after one's own picture (30 December 2026)

- **What is taken from the picture** (`src/systems/look-from-picture.ts`): the tone of the skin, colour and length of the hair, a beard, the colour of the shirt. The game finds the face itself, without a library and without the internet. Everything can be changed by hand afterwards; hair colour and clear glasses are new choices under "Face".
- Man or woman is never guessed, and a woman stays covered. (The photograph was not on the face at first; see the next chapter.)
- **The picture stays in this browser.** Friends get the colours only, in the note about clothes that was there before (`wear`). An older version leaves out what it does not know.
- Glasses are not read from the picture: it is too unsure.

## The player's own face on the player's own figure (30 December 2026)

- **Owner's order of the same day:** whoever plays and adds a picture has exactly that face on the own figure, on the card, on the campus, in the first film and in the sports. This changes rule 6 for this one figure only: the people of the campus and the friends in a room keep invented faces.
- **How:** the face finder MediaPipe gives 468 points in the picture (`src/world/face-finder.ts`). The same points were measured on the eight bodies (`src/dev/face`, `src/realism/face-points.json`). Every small triangle between them goes from the picture to its place on the head (`src/systems/own-face.ts`), the skin gets the tone of the body, and the shader lays it over skin and eyes from the front (`src/realism/own-face.ts`). Hair, scarf and glasses of the figure stay.
- **Library** (owner's yes): `@mediapipe/tasks-vision` 0.10.17, which drei brought along already. Not 1.x: those versions report their use to Google. This one asks no server; a test watches that.
- **The picture stays in this browser** and is sent to nobody. The finder (13 MB, packed 6) is downloaded only when somebody adds a picture, and only once: the points are kept beside the picture. The first download does not grow; the limit of all files together went from 60 to 64 MB for it (`scripts/check-bundle.ts`).
- **Friends do not see the face yet,** only the colours. That needs a place that keeps pictures; the owner wants to talk about a database with the second developer.
- The kept picture is now 618 by 768 points, a smaller one from before still works. A box under the card takes the face off again.
- A picture from the side or with sunglasses gives a worse face; the card asks for one from the front.

## Head and hair of the picture, too (30 December 2026)

- **Owner's order:** the face was not alike enough, and the hair has to match as well. The picture was only painted on a head that is the same for everybody.
- **The head is shaped after the picture** (`src/systems/own-head.ts`). The finder also says how deep each point lies. The photographed head is turned and sized until it fits the head of the body; what is left over is the difference between the two people, and the head is moved by 70 percent of it, at most 2 cm. Jaw, nose, brow and length of the face come from there. The back of the head stays: no picture shows it.
- **Hair:** a second model of MediaPipe (`hair_segmenter`, 0.8 MB, loaded only with a picture) says where hair is. Outline, hairline and strands come from the picture. **Sides and back are a guess,** an ordinary short cut, because a picture from the front does not show them. The ready-made hair of the body is not drawn then. Women stay covered: no hair is looked for.
- A beard of the body goes when the picture has none. Under a cap or a helmet no hair is seen.
- **Light:** the haze of a selfie, a tint of the sky and the shadow on one side are taken out, so that the light of the game is the only one. The card has a softer lamp on the player.
- Points, depth and the outline of the hair are kept in this browser beside the picture. A picture from before is looked at once more. Nothing of it is sent.

## Windows of the cars, and light things that fly (30 December 2026)

- **The left windows were never broken.** Every car was drawn with cracked glass on its left side, because the shader got a 1 there from the start (`src/driving/model.ts`). Now glass is whole until something hits it.
- **Light things give way** (owner's order of the same day; `src/driving/light.ts`): dustbins, traffic cones, plant pots with their plants, menu boards, the loose posts at the pool, the wheelbarrow and the chairs of the cafe. They are thrown by the speed and the direction of the hit, turn over, land and lie there, and can be hit again. The vehicle drives on with hardly less speed; no dent, no broken glass, nobody is hurt.
- **Which boxes are such things** is told by their size, as with the poles: the boxes in `data/details/outdoor.json` have no names.
- **Stone urns, tables, umbrellas, benches, cupboards, kerbs, walls and trees stay hard.** Slim poles keep their three hits.
- **They stand again** after five minutes when nobody is near, at once with a new start and when a match clears the ground. A chair comes back as soon as somebody wants to sit on it.
- **Friends see it without a word to the server:** every page throws what the vehicle of a friend touches there, as with the hedges. Somebody who joins later sees the things at their old places.

## The new opening "Proxy!" (31 December 2026)

- **Owner's choice** among three films of the evening before; it takes the place of "The last night", whose code is gone (it stays in the history, M25). Order: real voices for "Present, sir!" and "This is the wrong class.".
- **Voices:** computer voices (VoxCPM2), designed from a written description, of invented people; no real person is recorded or copied. Each recording was compared with its text by speech recognition. Not recorded yet, so only read on the screen: the teacher's numbers and his other remarks in the roll call, "p-present, sir", "Oye! Meri chai!", and with a woman as the hero "Baji! Ball!" and "Sorry!" (`silent` in the list of the recordings). They are one small file, `public/audio/intro-voices.bin`; the word on the screen and the mouth of the speaker come with the voice (`PersonRig.mouth`).
- **The runner is the player's own figure,** with clothes and own face; the picture stays in the browser. Nobody touches a woman: the cup changes hands without a touch, and the batsman calls "Baji!".
- **While the campus loads there is no phone any more, but the attendance.** A worker draws it, so that it goes on in time while the page builds the campus. It waits as long as it must and always ends with the missing number.
- **Time:** the film follows the clock of the sound card (`src/opening/sound.ts`). On a slow computer pictures are left out; it is never slower than its sound. In a hidden tab both stand still.
- **Before the first shot every shot was drawn three times** behind the roll call, so that no shader is built in the film.
- **The classroom is no room of the campus.** It is built for the film and stands on the empty cricket ground while it is seen. Gate, garden, fountain, road and ground are the real ones, by their ids (`data/opening.json`).
- **One press of Esc or Space ends it.** Who has seen this film or the one before does not see it again by itself; "Watch the intro" in the menu shows it to whoever has a save.
- **No blur of speed:** lines like in a comic instead. The pass for a blur does not run on small graphics chips.

## Accounts of players (31 December 2026)

- **Owner's decision, both owners agree:** progress is saved under the roll number and goes on on any computer. The rule "no accounts" is changed for this; rooms still get neither an address nor a roll number.
- **Sign in with Google, university accounts only.** The roll number is in the address, so nobody can take the number of somebody else. Codes by e-mail were left out: free mail services send too few a day.
- **Guests** (owner's decision): with any Google account, after the rules, under an ID of the game. They join rooms and make none. Three reports of different students ban the Google account; students are never banned.
- **Cloudflare D1** for the database: free, and beside the rooms. A small program of its own (`src/account/server`), so that a mistake there never stops a room.
- **The browser stays the first place of everything.** The account gets a copy. After the login the game also goes on when the server is down.
- **Nobody plays without the login** (decided by the owner after the first test: with New game one could go around it). This changes the rule that playing alone needs no server: the first login in a browser needs it. Without the two settings of `docs/ACCOUNTS.md` the game has no login.
- **Not saved:** the e-mail address, photos, the own face, anything about prayer and Quran.
- **No library and no script of Google:** a small window of its own and one page (`public/signed-in.html`). The checks are written with what the browser and Cloudflare have.

## Interiors after photos and video (1 January 2027)

- **Owner's rule:** where a photo or the walk through the campus on video clearly shows a place, the game follows it, also against an older answer. What they do not settle stays as it was and is listed in `docs/OPEN_QUESTIONS.md` (#97 to #100).
- **One room can have its own look:** `buildings.<block>` in `data/details/interiors.json` takes a kind (`corridor`), a kind on one floor (`corridor@G`) or the id of a room. The most exact one wins.
- **New kinds of furnished rooms** (`seating` in `data/campus.json`): `machines` and `round_tables`. All models are own work (`art/furniture.py`).
- **The library is entered through the rounded end,** under the LIBRARY letters. The entry `main` of E has no `hallAt` any more: the passage runs straight into the hall.
- **A passage between two blocks can start behind an outside door** (`porch` in `src/systems/links.ts`). Its arches are real openings (`open` in the window style `arcade`), so the campus is drawn while somebody looks through them; that view costs about 600,000 triangles.
- **Moved after the video:** Gate-3 (x 118 to 97), the porch with the curved stair (from the library to the block signed A, `portico` in `data/details/blocks.json`) and the car ramp (from the car park to the north side of F). `car_ramp` in `data/details/south.json` now has `centre`, `along` and `turn` in campus metres; the long ramp before the terrace of F was the car ramp all along, so the terrace has none of its own any more.

## Second round of the interiors, clothes, movement and loading (2 January 2027)

- **Every room and corridor was looked at again** beside the photos and the walk on video (214 pictures). What the second developer answered: the entrance level of D is only a hall, its classes are on the floors below and above, and its upper floor joins C on the right; the block signed A has the same openings on its upper floors; the room with the dark blue carpet is the seminar hall in C.
- **Two-piece suit for men and long maxi for women** (order of the second developer). New choices beside the ones that were there (`art/people_suit.py`, `art/people_maxi.py`). They are own bodies with the same faces, so an own picture fits on them as well. The maxi is wide, reaches the shoes and always goes with the head covered. Nobody wears them in sport, and nobody else on the campus wears them yet.
- **Feet stay on the ground down stairs and kerbs** (up to 0.3 m), where they hopped from step to step before; a real ledge is still a fall. A jump counts when it is pressed 0.12 s before landing or 0.1 s after a ledge. Speeds and the rules of the games are as before.
- **No fixed HDRI picture.** The campus is already lit by an image of its own sky, made new as the day goes on (`src/game/Environment.tsx`). A photo of a sky would stand still while sun, weather and night change, and is a large download. Instead the lamps in the blocks are brighter by day and the floors reflect them more.
- **The look of rain is loaded only with rain** (`src/state/rain-look.ts`). Wet walls, puddles and their mirror were 60 % of what the graphics driver builds for each surface, on dry days as well. When rain comes during a dry visit they are built beside the game, two at a time, and appear together when all are there. Until then the puddles of a game are drawn as plain dark water (`src/realism/plain-pools.ts`), because they count. Building all of it at once froze the picture for 17 s, so nobody waits for it. On the second developer's laptop (Intel UHD) they are there after about 85 s, with one stop of about 1.2 s and one of 0.5 s on the way, measured in the development server.
- **Blocks are cut into pieces a little in every picture** (`piecing` in `src/realism/cull/campus-cull.ts`), which took up to 45 ms at once before.
