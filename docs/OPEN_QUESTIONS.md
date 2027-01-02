# OPEN_QUESTIONS

## Unreal Gate-5 prototype

- Verify the exact Block B entrance and the location, doorway, dimensions, and fittings of ENG LAB-1. The student map associates the room with the ground floor. The Unreal room, entrance, prototype trail, and boundary wall dimensions are flagged placeholders. The Civil Engineering notice lists real program courses independently of any room or timetable assignment.

Codex: do not guess these. Use placeholders (`confidence: "placeholder"`), add the item to the relevant milestone notes, and keep going. Owner: answer in this file.

## Blockers for spatial accuracy
1. **Map orientation (assumed, verify).** Owner states the cricket ground is in the south of the campus, so the student map's top is south. Assumed: 180-degree rotation (map left = east, map right = west), not a mirror. Confirm against the satellite image in M2; if the layout only fits as a mirror, record it and update `meta.mapToWorld`.
2. **Satellite capture.** Provide a top-down screenshot at max zoom with the Google Maps scale bar visible, or confirm OSM footprints may be used.
3. **Gates.** The map shows Gate-3, Gate-5 and a Masjid-side gate (opens only for Jummah). Where are Gates 1, 2 and 4? Which gates do students actually use?
4. **Unlabeled structures on the map:** the orange/grey structure north of the Library (E block) at the top of the Highway side; two blue squares on the lawns (fountains or water features?); a small brown rectangle and a beige rectangle on the lawn near Block A; two light-green boxes beside the car-parking label; the small box at the top-right corner of Block D.
5. **Upper floors:** Block A (only ground-floor rooms are given) and Block E / Library (floors and layout unknown).
6. **Highway:** is the central grey path a pedestrian road, and does it carry vehicles at any time?

## Department and program list
7. Official department list for registration. The map shows Computer Science (C), Civil (B), Electrical and Management (D). Where do Software Engineering, AI, Data Science, Cyber Security and Business programs sit?
8. Roll number format: is `NNL-NNNN` correct for all batches?

## Interiors
9. Meaning of "(On Right)/(On Left)/(On Front)/(Middle)" in the map notes: relative to which stair or entry?
10. Where are stairs, lifts and washrooms in each block? (Only "Girls Washroom" and "Boys Washroom" in B ground floor are mentioned.)
11. Library details: reading halls, shelves layout, issue desk, discussion rooms.
12. Auditorium and seminar hall capacity and layout.
13. Cafe interiors (F-block cafe on ground floor; New Cafe near the badminton court).
14. Floor heights, corridor widths: any measurements or photos? (Defaults used: floor 3.6 m, basement 3.4 m, corridor 2.4 m.)

## Content and legal
15. Permission from FAST for using the campus likeness, name and logo in a public game.
16. Permission from Panora if any of their imagery is used beyond private reference.
17. Is the student map's author (Abdul Moiez, FAST CS'22) fine with it being used as a design input? Credit him in the credits screen.

## Gameplay
18. Class timetable template per department (or use a generic generated one).
19. Friend NPC names and personalities (or use generated defaults).
20. Preferred start time and day for new players (default Monday 08:30).

## M1 findings — 2026-10-25

21. **Tour Gate-2 identity and access.** The reachable Panora config labels scene `panorama_08304C62_13DE_37F4_41B1_0273D3A1D9E6` as "Campus Gate 2". Added G2 as an estimated, unlocated entity (source: tour). Confirm position, heading, student access and relationship to Gate-3/Gate-5. No equivalence inferred.
22. **Block A floor conflict.** Tour labels explicitly mention Block A basement corridors and first-floor corridors; the map-derived seed contains only ground-floor rooms. Confirm the block naming, real floor count and plans before adding floors or moving existing rooms.
23. **Library inventory conflict.** Tour scenes label a Library first floor, conference rooms, research room, entrances and study halls. The seed is a placeholder single ground-level hall. Confirm floor assignment and room plan; do not infer that the tour title "first floor" fixes the entire floor count.
24. **Unmapped tour scenes.** 34 scenes remain NEW/unresolved, including unnamed basement sections, gym, Love Garden, fountain plaza, examination hall, laboratories and cafes. The complete title/ID list and conservative mappings are in `reference/tour/locations.md`. Confirm building/floor and numbered-room identities. The fountain-plaza label alone does not identify either unlabeled blue square on the student map.
25. **Stair topology and headings.** Seed connectors are unpositioned and link only to their own floor; gate headings are absent. Supply actual stair/lift links, positions and gate headings during curation. Validation warns for these seed gaps and rejects them in curated data.
26. **PropGroup contract missing.** CAMPUS_SPEC refers to PropGroup but never defines its fields. The seed has no props. Agree on the placement/instancing contract before adding prop records; the M1 schema deliberately rejects nonempty undefined prop data.
27. **Reference detail coverage.** M1 collected 44 private tour thumbnail previews, with manifests and coverage for 132 seed locations. These are insufficient for accurate materials, signage and room layouts. Owner photos (5–10 useful views per location) are still needed; see `reference/photos/COVERAGE.md`. No owner photo collection was present.

## M2 source review — 2026-10-25

28. **OSM boundary discrepancy.** Owner authorized OSM research. Way 323166057 covers approximately 42,483 m², below the required 42,997.85 m² lower bound. Which campus edges or parcels are missing/stale? Provide a scaled satellite capture or corrected surveyed boundary. Do not stretch the polygon just to hit 12.5 acres.
29. **OSM block conflicts.** The snapshot independently names Civil, Library, Admin and CS outlines, but not D/F. The CS outline and surrounding arrangement do not directly match the seed's narrow C block. Confirm block identities against a current overhead view; OSM level/height tags were not imported.
30. **Metric origin and gates.** No named OSM node establishes Gate-5 or the other three gates. Confirm each location and observed heading, including tour-only Gate-2. M2's tracer is ready at `/dev/tracer`; accepted campus.json remains pending real tracing input.

## M2 site plan — 2026-11-20

Items 1, 2 and 28–30 are now answered by imagery: orientation is a 180° rotation (not a mirror); the walled boundary measures 42,484 m²; D and F were traced; Gate-5, Gate-3 and the Masjid-side gate were located. See `docs/M2_STATUS.md`. Please confirm or correct the items below.

31. **Official area vs the walled campus.** FAST publishes 12.5 acres, but the walled campus measures about 10.5 acres in both the imagery and OSM. Does 12.5 acres include land outside the wall (the Masjid, staff housing or other plots)? The area check was widened to ±20% so that M2 could pass. **Owner: confirm this decision.**
32. **Gate 2 and Gate-3.** Answered by the owner on 24 December: Gate 2 (cars, faculty) opens to the road north of F Block, Gate-3 (motorbikes, walking) lies in the south wall behind F Block. Still guesses: the exact place of Gate-3 along that wall (x 118), the look of both gates, the barrier and the side of the guard booth at Gate 2, the motorbikes along the wall on the left behind Gate-3, and its slope: "2 meters" is read as the length, about 0.1 m high (`slope` in `data/details/south.json`). Is Gate-5's position (the Love Garden west path at the north-west wall) right? **Video of 1 January 2027:** Gate-3 stands about 21 m further west (x 97, to about 6 m) and is built there, with a guard room, a barrier and motorbikes on both sides. Size of the guard room and outline of the paving are judged by eye. Where exactly is it along the wall?
33. **C/D boundary.** OSM draws Blocks C and D as one L-shaped outline. The split is drawn along the west wing's east wall line. Where does the CS block actually end and the Electrical & Management block begin?
34. **Placeholder shops and cafes.** New (Open) Cafe, Fresh Friez could not be identified in the imagery. Their positions come from the student map only. Please give their real locations (photos or a description). The juice corner and the tuck shop stand right of Gate 2, as the owner said on 24 December; that they lean on the boundary wall a few steps from the gate, their size, and the whole look of the tuck shop are guesses (`shops` in `data/details/south.json`). The juice corner follows the owner's photo, with a sign and a list of our own.
35. **Unlabelled building south of the Library.** OSM labels it "Cafeteria" (way 841040148). It is the unlabelled grey/orange structure on the student map, and the seed has no entity for it. What is it, and should it become a building or area? _25 December: the owner says the faculty gym is there; see 78, Ground and gym._
36. **Licensing of derived geometry.** Geometry is derived from OSM (ODbL, which requires attribution and share-alike for the database) and traced from Esri World Imagery. Review both licences before any public release (see `docs/ASSET_LICENSES.md`).
37. **Map-relative names.** The seed's "South lawns (below Block A)" is the lawn north of Block A (the "Love Garden"). The "north" and "south" fountain labels are map-relative too. Should these be renamed?

## M3 greybox — 2026-11-20

38. **Boundary wall height and gate widths.** The greybox uses placeholder values from `meta.defaults`: a 2.5 m wall and 6 m gate openings. What are the real wall height and the width of each gate?

## M4 player — 2026-11-20

39. **Block entrances.** Each block has one placeholder main entrance: A on its south side (courtyard), B west (Highway), C east (courtyard), D north (courtyard), E west (Highway) and F north (Gate-3 path), at the midpoint of the longest facade on that side. Where are the actual main and side doors of each block?

## M5 time and lighting — 2026-11-20

40. **Lamp posts and outdoor lights.** About 20 placeholder lamps are placed procedurally: outside each entrance, inside each gate, and every 22 m along the Highway and Gate-3 path. Where are the real lamp posts and wall lights? What time do they switch on?
41. **Campus hours.** Do gates open and close at fixed times, and is the campus open at night or on Sundays? Right now, only the Masjid-side gate has a schedule (Friday Jummah).

## M6 registration — 2026-11-20

42. **Avatar options.** The placeholder avatar offers 4 skin tones, 4 hair styles (short, long, tied, covered) and 6 outfit colours. Which options should the M8 characters support, for example uniforms or hijab and cap variants?

## M7 interiors — 2026-11-20

43. **Floor plans.** Every interior is a generated placeholder: corridor spines, room sizes, one stair ramp shaft per block, and no lifts. Plans, fire-exit maps or photos of any floor (especially stairs, washrooms and corridor directions) would replace the guesses. Which blocks have lifts?
44. **Block entrances inside.** Each block is entered only through its one placeholder main door. Which side doors exist, and does the vestibule/hall arrangement match the real entrance halls?

## M8 characters — 2026-11-20

45. **Character models.** The characters are procedural placeholders (own work). Will the owner supply male and female glTF models with a shared skeleton (ASSET_PIPELINE §5), or approve a specific CC0 source (for example MakeHuman exports or Quaternius) for download? Real clips would replace the procedural idle, walk, run, jump, sit, kick and swing.

## M9 NPCs — 2026-11-20

46. **Daily life on campus.** The NPC numbers and hours are placeholders: about 110 students on campus at once on a weekday, 8 faculty, the cafe open 07:30–21:00, the library 08:00–20:00, the medical room 08:00–17:00, and shops 08:00–20:00 (closed Sunday). What are the real opening hours of the cafe, library, medical room and shops, the class timings (slots, lunch break), and roughly how busy is the campus at different times? Is Saturday a teaching day? When are Zuhr, Asr and Maghrib prayed on campus, and who uses the prayer area in F-1? (The game guesses 13:03 for Zuhr, Asr when shadows are two heights longer than at noon, Maghrib at sunset, and men in F-1.)
47. **Staff and guards.** One guard is placed inside each gate around the clock. Where do guards actually stand (gate cabins?), and are there more posts? Fresh Friez is modelled as a street-side shop outside the wall near Gate-5. Is that correct, and are there more shops or kiosks?

## M10 interaction and tasks — 2026-11-20

48. **Academic calendar details.** The timetable is generated (#18): five slots a day starting 08:30, 10:00, 11:30, 14:00 and 15:30, with lunch 12:50–14:00, generic course names and rooms from the department's blocks. Also placeholders: faculty office hours (10:00–16:00), when the Academic Office accepts submissions (09:00–16:00), society events in the Auditorium (Tue/Thu afternoons) and seminars in the Seminar Hall (Wednesday late morning). What are the real ones?
49. **Furniture and fixtures.** Seats, lab PCs, lecterns, library shelves (codes A1–F6), the library issue desk, cafe counter and tables, office counters, benches, prayer spaces and parking bays are all placed by a generator. Room furniture layouts, the library's shelf layout and call-number scheme, and where counters and benches really are would replace them.
50. **Access outside the wall.** The player can't leave through the gates. The Masjid is reachable only when its gate opens at Jummah, and Fresh Friez not at all. Is there a prayer room inside the campus, is the Masjid used for other prayers by students, and is Fresh Friez served through a window from inside Gate-5? Does the Masjid have a part for women? The game shows only the men's rows, so its Jummah task is for male players.

## M12 audio — 2026-11-29

51. **Azaan and campus sounds.** At Jummah the game shows a notice when the Masjid-side gate opens and plays no sound (the chime was a tune and was taken out on 24 December 2026). There is no Azaan in the game. Does the owner want one, and can they provide a recording that may be used (also of the class bell and campus ambience)? Is the Jummah opening time (12:45 in campus.json) right?

## M13 realism pass — 2026-11-29

52. **Photos and models for the realism pass.** Facades are generic brick (A–E) and modern panels (F) from the `features` in campus.json. Colours, window patterns, roofs, signage design, tree positions and species, notice-board locations and the furniture are all generated placeholders. Can the owner share photos of each block's facade, entrances and signage (or approve using specific reference photos as colour references only), and any hero models (gate, dome, cafe)? Is the side-by-side review against the Panora tour to be done by the owner?

## Realistic campus — 2026-12-23

53. **Blocks A and B.** On screen the building facing Gate-5 is now "Block B" and the one along the road "Block A", as the owner and the signs say. The student map lists the CS labs and the Student Centre in the Gate-5 building and the civil classrooms in the road building. Is that still right, or do the room lists belong to the other building too?
54. **Step heights.** The ground floors of the two garden portals and the library are set 0.45 m above the ground, from the number of steps in photos. The other three blocks have one 0.15 m doorstep, a guess. Please measure one stair.
55. **Rooms without photos.** All rooms are furnished as realistic guesses. Photos of real classrooms, labs, the library, the F-Block cafe and the auditorium would replace them.
56. **Permission.** Using the university's name, building likeness and signs in a public game needs the owner's decision, and possibly the university's consent, before launch (see also #36).
57. **Gates and boundary (north).** The design of Gate-5, its sign, the guard cabin and the forecourt are guesses, as are the radio mast in the west, everything outside the wall, the tree belts, the hedge along the south-east lawn and the exact place of the birdhouse tree. The Fresh Friez kiosk is drawn about 11 m west of its `campus.json` spot, which is right in front of the gate. The guyed radio mast now stands behind the library, on the line of the garden path, as two photos from Block C's upper window show; how far behind it (108, 67) and how high (36 m) is judged by eye. Where does it really stand?
58. **Sports ground and parking (south).** The cricket pitch lies where the satellite picture shows it since 25 December. The minaret, the bike shade, the service road and lawns round F Block, the car rows, fence openings and floodlight positions are estimates from photos.
59. **Open Cafe and central gardens.** The cafe building's plan, furniture, poles, signs and menus are invented, as are the marble plinth, the side path to Block D, the library steps, and the exact benches, lawns and planting. Is there an outdoor way from the cafe yard to the west end of the central gardens? The traced outlines of the two blocks touch there, so the game has none.
60. **Chess and carrom.** Where do students really play chess and carrom? Both games are set in the Student Centre as a guess (`"confidence": "placeholder"` in `data/minigames.json`). To move one, change its `space` id there; a room without a games table gets a folding table.
61. **Entrance hall behind Gate-5 (block signed B, id A).** The stair (15 steps, landing, 7 steps left and right), the gallery at 3.5 m, the hall's 6.9 m height, the dome's place and the windows over the landing are judged by eye from the owner's video of 23 December, not measured (`stairs.A` in `data/details/interiors.json`, `"confidence": "estimated"`). The real hall has a glazed door on each side of the stair; the game has one courtyard door in the middle, reached from both sides below the landing. The owner described the rooms and the ways out (23 December): right to the badminton courts, far left to the library, just before that right to the washrooms and a garden exit, straight on to the courtyard; prayer is outside, under the big tree. The order and sizes of the rooms, the split of the washrooms, the seven staff offices, the meeting room and the exact places of the side exits are guesses.
62. **Main road and shortcut.** The raised walkways beside the road, their trees, lamps, pots, bins, benches and the green canopy follow the owner's road photos, but numbers, widths and exact places are guesses, as are the course of the shaded brick path from Gate-5 to the open cafe and the plants beside it. What does the green canopy shelter? **Video of 1 January 2027:** the green canopy shelters steel water coolers, near the corner of the library (about x 65, z 70.5). Built at z 63.8, where no tree stands in front of them (`coolers` in `data/details/north.json`). Which place is right?
63. **Lane beside the block signed for the CS courtyard (id D).** The concrete lane, its fence, motorbikes, AC units and bushes follow one photo. Which side of the block is it, and is there a door on that side?
64. **Prayer place under the big tree.** The tree, the bare earth, the paved strip and its mats are placed in one of the four central gardens from the owner's words and photos. Which way do the mats point, and how large is the strip?
65. **Places not found yet.** From three photos it is not clear where two things stand, so both are built at a guessed place (`"confidence": "placeholder"`): the curved car ramp down to the basement parking (`car_ramp` in `data/details/south.json`, first in the empty corner of the car park, now moved, see the end) and the low brick building with a sloping tin roof and a green bench (`data/details/extras.json`; it stands on the unlabelled building of #35). Signposts, traffic cones, flags and plain banners on the lamps follow photos too, at guessed places. Where do they really stand? The ramp is closed by a barrier; people reach the parking floors by the stairs. (The side of F Block with two stacked balconies: see F Block outside, below.) **Video of 1 January 2027:** the car ramp lies on the north side of Block F and is built there. Judged by eye: width, slope, where the turn begins. The space between facade and road is narrower in our plan than in the video, so the road is up to 1 m narrower beside it. Photo set3-22 shows a lower turn with an open light well and leaning fins: where does that lie? It is not built. The lowered barrier is ours.
66. **Houses outside the west wall.** The bright houses close behind the wall at the badminton courts are invented; only their colours follow a photo.
67. **F Block outside.** The side with two stacked balconies between two tall arched glass walls, the raised terrace and the long ramp is built on the north side (Gate-3 path) as the most likely place (`balconySide` and `terrace` in `data/details/blocks.json`, `"confidence": "placeholder"`). Is that the right side? Judged by eye from photos, not measured: the ground floor 1.2 m above the yard, the number of steps (8), the length and slope of the ramps, and the size of the set-back top floor. Guesses without a photo: the steps at the east end of the terrace and the second ramp of the brick entrance, drawn as a mirror of the first. The brick entrance opens straight into the cafe hall (entry `west`); its place in the middle of the portal is estimated, and whether the hall behind it is really the cafe is a guess. Since 25 December the second tall arch on the north side opens too (entry `terrace`): the owner says that the arch of F Block is open. Which of the two arches the owner means is read from the video; both open now. The door stands 0.9 m off the middle of the arch, because the columns inside need that room. The two terraces upstairs can be walked on since 25 December. That there are such terraces, their tiles, the brown lower wall, the rail and the palms in red pots come from the owner's videos; their size, the place of the door, the number of palms and lamps, and that they are the balconies of this side are estimates. In the videos stairs end on the terrace itself; here the hall opens onto it. On which floors are they really? **Video of 1 January 2027:** the side with the balconies is the north side, as built.
68. **F Block inside.** Which rooms are on which floor is the owner's list of 23 December. Where each room lies on its floor, the sizes, the ring of corridors, the number of faculty offices, the places of the washrooms and prayer areas, and the kitchen and washrooms behind the cafe are guesses (`"confidence": "placeholder"` in `data/campus.json`). The girls' prayer area on the second floor is a corner of the hall behind plain brown boards, as the owner said; which corner, its size (7 by 7 m) and where one goes in are guesses, and what really lies between F208 and the washrooms is not known, so that place is closed. The book and photocopy shop (`F-G-BOOKSHOP`, 7 by 9.2 m, 25 December) stands in the far corner of the cafe as in the owner's video; its size, the shelves, copiers and desks inside, the ice cream freezer and the fast food desk beside it are estimates. A photo of the floor plan on the wall or a short walk with the camera along each floor would settle them. The curved stair from the hall to the first floor is seen in the owner's video; the corner it stands in, the way it turns, the 21 steps and all sizes are estimates. Where exactly does it start?
69. **Block signed A inside.** The prayer area on the upstairs landing (green and yellow mats), the opening beside the stairs and the prayer corner in the Girls Common Room follow the owner's words and video; their sizes and exact places are guesses.
70. **Lawn west of F Block and night lights.** The rope line with its yellow and black posts and the single black lanterns follow the owner's photos of the lawn; their ends, gaps and number are guesses. The three foxtail palms there follow the photos in kind and size; the place of the middle one and how many still stand (one looks dried up in two photos) are guesses. The lights at the low brick building, in the lane beside block D, over the basement parking sign and behind F Block are invented, so that one can see the way at night.
71. **Quiet spot.** Three benches under the crown of the big tree beside the prayer place are used as the quiet spot (`data/details/quiet.json`, `"confidence": "placeholder"`). Do benches really stand there, and is it a fitting place beside the prayer mats?
72. **Qibla and mats.** The qibla from the campus is 260° (10° south of west). The mats in the game face exactly west (270°), as the rooms do. How do the real mats lie?
73. **Places of the campus stories.** Demo day stands in Block D's open seating, the radio table in the F Block cafe, exams are written in CS-1, society tables are on the central lawns, the poems evening on the south lawns, the regatta on the cricket ground, the paper planes in the auditorium: all chosen because there is room, not because it is known to happen there. Where are project demos, exams and society week really held? People, societies, radio and events in the stories are invented. To move one, change its place in `data/stories/*.json`.
74. **Places of the new small games.** The carrom table in the Student Centre, and the free half of the bike yard for street cricket, the parking puzzle and the friend's broken motorbike, are guesses (`"confidence": "placeholder"` in `data/minigames.json` and `data/details/games.json`). Where do students really play these?

## Mystery — 2026-12-24

75. **Hiding places.** The clues use what stands in the game today, and part of that is itself a guess (see #57, #59, #62, #65). If a bench, sign or birdhouse moves, its clue moves along; if one is removed, `src/mystery/places.test.ts` names the clue that lost its place. Riddles that count something (steps, arches, posts) read the number from the game's data, not from the real campus.
76. **The story of the first batch.** Zaryab, Areej, Junaid, Sehrish, the suspects and the helpers are invented. Is the university fine with an invented first batch, and should the story name FAST at all (see #56)?

77. **Breaker boxes in Campus after dark.** The four grey boxes near blocks A, C, D and the library exist only while the game runs. Their places are invented (`night.breakers` in `data/world-games.json`, `"confidence": "placeholder"`), as is the guard's name. Is there a real electricity room or box that should be used?

## Praying people — 2026-12-24

78. **Points of the prayer on which practice differs.** The figures show one common form; nothing here is a ruling. Please have somebody who knows look at these:
    - _Raising the hands:_ only at the beginning, men to the ears, women to the shoulders. Some also raise them before and after bowing.
    - _Folded hands:_ men a little above the navel, women on the chest, the right hand over the left. Some hold them below the navel or on the chest, some leave them at the sides.
    - _Women:_ as before in the game they keep the arms closer and bow a little less deep (about 72° instead of 83°). They sit like the men, on the left foot with the right one upright; many are taught to sit with both feet out to the right, others make no difference at all.
    - _Prostration:_ the knees go down before the hands. Some put the hands down first. Men's elbows stay up but close to the body, because the mats of a row lie close together.
    - _The finger:_ raised for a few seconds in the last sitting and laid down again. Some keep it up until the greeting, some move it.
    - _Last sitting:_ on the left foot, also at the end; some sit on the floor there.
    - _Greeting:_ the head turns to the right, then to the left. Some turn only once.
    - Two cycles are shown for every prayer (one on a fast day), not the real number.

78. **Garden photo.** The friends stand on the central lawn a few metres from the fountain (`data/group-photo.json`, `"confidence": "placeholder"`), and their free periods are invented. ~~May students stand on this grass?~~ Yes, they may (24 December 2026). Still a guess: which lawn is the usual one for group photos, and the hours.

78. **Garden photo.** The friends stand on the central lawn a few metres from the fountain (`data/group-photo.json`, `"confidence": "placeholder"`), and their free periods are invented. May students stand on this grass, and where do they really take their group photos?

## Studying — 2026-12-24

78. **Size and habits of a class.** About 11 students to a class, one in six tired enough to put the head down, one in six typing with one finger, one in four with two: all guesses. How full are the classes and labs on an ordinary Monday, and is eating, sleeping or whispering in the library ever seen or allowed?

## Cricket match — 2026-12-25

79. **House rules and field of the cricket ground.** The three fields (`cricket.fields` in `data/details/sports.json`, `"confidence": "placeholder"`), five fielders with a keeper, five wickets and one run for the near fence are invented. How do students really play here: how many a side, and what does the fence count?

## CBD, library and glass doors — 25 December 2026

79. **The lower garden of the CBD.** The owner's word: three steps go up from the CBD to the Highway. So the garden lies 45 cm lower than the road and the floors round the blocks (`low` in `data/details/courtyard.json`). Guesses: the 45 cm (three steps of 15 cm); that the concrete round the blocks and all doors are level with the road; one step more at the terraces of the blocks signed B and D (5 instead of 4); the three steps before Block C and those from the washroom exit to the prayer place; the ramp without steps beside Block D (1 in 12); the low brick wall round the garden. How many steps are there really at each of these places, and is there a ramp?
80. **Library entrance.** "A little to the left of the window, under the stairs" (owner). The wall, the size of the porch and its single curved stair are placeholders (`data/campus.json` E `main`, `data/details/blocks.json` E `portico`). Does this stair lead up to the first floor of the library, and is the door in the middle? **Video of 1 January 2027:** the door is under the LIBRARY letters in the rounded end, and is built there. The brick porch with the curved stair belongs to the block signed A, at its corner towards the library (back wall about from 68.1, 45.0 to 74.5, 43.0). It still stands at the library: the real door under it would open into a lab of the present plan.
81. **Glass main doors.** Glass double doors with long horizontal handles are the owner's word ("mostly"). All entrances of the blocks signed A to E have them; a photo of the block signed A shows something brown. Which entrances have wooden doors? In reality one pushes them; in the game they open by themselves.

## Block signed B inside — 2026-12-25

79. **Rooms of the block signed B.** The Student Centre is at the badminton end on the courtyard side, the other labs follow the student map, and the plates LAB-05 (left) and LAB-03 (right) at the badminton door follow the owner's video. The map has a lab 5 in the basement of Block D too, so both exist in the game. Guessed: widths, the Admin Office behind the reception, CS LAB-1 in the corridor instead of its closed wing.

## Blocks C and D inside — 2026-12-25

80. **Which door the new rooms have.** Known: the Seminar Hall (130 people, benches) comes after a teacher's office on the left upstairs in C; the old auditorium with wooden chairs is on the left before the Highway exit of D; the carved door leads to the auditorium of C; signs name an Executive Center (2nd floor) and the Electrical Engineering department in D. Guessed: the exact doors, widths, furniture and wall colours of all of them, and that the wood-panelled faculty offices are on the 2nd floor of D.
81. **Washrooms of C and D.** One was seen at the end of the upper corridor of C. The split into two rooms, and those in the basement of D, are guesses.
82. **Halls of C and D.** The wall of the academic office window in C, the length and place of the lockers in D, the posters (invented pictures) the size of the eight-sided railed openings in D, their number (two on each upper floor) and the star pattern of the skylight are guesses. In reality the entrance of D to the courtyard lies on a half level between two floors; in the game it is level with the ground floor (see `docs/DECISIONS.md`).

## Passages between the blocks — 2026-12-25

83. **Where one crosses from Block C to Block D.** Known (owner and video): from the corridor of C over a low step into D, upstairs and in the basement. Guessed: the place along the corridor (it follows from where the corridor of D ends in the model), the width, two low steps of 15 cm instead of one, the sign boards, and that the second floor is joined as well. On the ground floor there is no passage in the game. CS-6, CS-7 and the washrooms on the first floor of C, and the rooms on the left of the second floor, became a little narrower for it.
84. **The white passage from the block signed B to Block C.** Known (owner and videos): it starts at the offices upstairs, is plain white with a row of pointed windows on the left, and goes up about eleven steps with wooden rails to the upper corridor of C. In the game it leaves the end of the office corridor, runs beside the courtyard and enters the hall of C on the first floor over two low steps, because the first floors of both blocks have nearly the same height here. Its course, width, number of windows and the missing stairs are guesses. Which floor of C does it reach really, the first or the second? **Video of 1 January 2027:** there is an open walkway with arches below it, on the ground floor; built as `a-c-g`, width and number of arches judged by eye.

## Ground and gym — 2026-12-25

78. **Around the cricket ground.** The real pitch is about 14 m long; a match needs 20 m between the wickets, so the bowler's stumps stand on worn ground 6.4 m behind its north-east end. The place of the volleyball net inside the ground is a guess (`cricket.volleyball` in `data/details/south.json`).
79. **Garden corner with pots.** The satellite picture shows a clump of trees at the south-east side of the car park, about 20 m east of the basketball court; pots cannot be made out. Rows, kinds and number of the pots are guesses (`nursery` in `south.json`). Is it there, and is it fenced?
80. **Faculty gym.** The long hall between library and Gate-3 road follows the satellite picture in place and outline. Not known: its height, walls and windows, where along the west wall the door is, how many steps go down, and the real sign (`gym` in `data/details/extras.json`; the sign says only FACULTY GYM). The steps can only be seen from the rail, because nobody walks below the ground in the game.
81. **Arm-wrestling table.** Table, benches, mark and exact place beside the way to the gym are guesses (`armwrestling` in `extras.json`, area `gym-yard` in `campus.json`, which must stay round the table).
82. **Doors of the block signed A.** The student map marks doors at the gate end, near the library and on the Highway; which wall each is in and the exact places are guesses (`data/campus.json` B `gate-side`, `library-side`, `highway-side`, `"confidence": "placeholder"`). The library-side door opens into the narrow way between the two blocks. Are these the right walls, and is one of them locked?
83. **Highway exit of Block D.** Glass door, narrow windows beside it and the landing follow the owner's video. Its place on the end wall is a guess. In reality wide steps climb to this door from a lower corridor inside; in the game the ground floor lies level with the door, and three steps lead down outside. Since 25 December wide steps also climb to it from the end of the lower corridor (`exitStairs.D` in `data/details/interiors.json`). Guessed there: one straight flight of 21 steps (the video shows about ten, a landing with a star, and three more), its length of 5.6 m, the 1.2 m before the door, and that the ground floor passes beside the opening. For it the Old Auditorium became 20 cm shorter and has its door towards the seating hall, the Electrical Engineering office became 30 cm shorter, and the washrooms of the lower corridor moved from its end to its start.

## Big halls on the ground floor — 2026-12-25

85. **What stands in the halls of the library, C and D.** The entrance hall of the library is furnished like the reading hall in the owner's photo (long tables, carrels, dark sofas, shelves), with a returns desk and boards; the length of that hall and the place of each thing are guesses. More beds behind screens, a waiting area and cabinets in the Medical Centre, and benches and study tables in the west half of the hall of Block D, are guesses too (`data/details/halls.json`). What is really there?

## Small games, second life — 2026-12-26

86. **Ramp to the basement car park.** Where cars drive down is a guess; the game fades to the parking level there. Where is it really, and is it one ramp or two? **Video of 1 January 2027:** it is on the north side of Block F, see #65.
87. **Switch boxes.** The four boxes of Campus after dark stand at guessed places on the outside walls.

## Buildings after the photos — 2026-12-26

88. **North side of F Block, left part.** No photo shows the wall left of the balconies. The game repeats a bay with a balcony there, as on the front (placeholder). What is there really?

## Small games remade — 2026-12-27

89. **Voice for a woman friend in Lost in the fog.** The plan has Areeba for a woman player, with the high voice of the cat seller. Does that voice sound right for a friend who calls, or is a recording needed? Until then everybody looks for Zain, and he only waves.
90. **DC office in Don't get caught.** Corridor, room, desk and clerk are invented (placeholder). Where is the real office, and may the scene look like it?
91. **Tea at the arm-wrestling table.** The two glasses of tea are invented (placeholder), as are the place and the form of the table (see "Arm-wrestling table" above).
92. **Hiding places in Bomb F Block.** Four new places (beside the futsal court, in the yard of the gym, next to the door of E Block, beside Gate 2) and all covers (cartons, buckets, cloths, crates, cones, flower pots) are made up for the game (placeholder).

## Driving, part 3 — 2026-12-27

93. **Deep hedge box in the courtyard garden** (2.25 m). It is treated as a hard planter (placeholder). What stands there really?

## Trees, car park and lawns, 2026-12-30

94. **Close-standing trees** (`data/details/green.json`). The kinds and how much of the walls they hide follow the photos; every single place and size is a guess (placeholder).
95. **Worn tracks, rain channels and the red and grey ends of the walk at F Block** (`wear` in green.json, `drains` and `zigzag_walks` in south.json). Lines and widths are guesses (placeholder).
96. **Rows of AC units** at Blocks A, C and D. That they stand on the ground along the wall is seen in the photos; their number is a guess (placeholder).

## Interiors after the owner's photos and video, 2027-01-01

97. **Same look for the classrooms of F.** F-203 was photographed; F-201 to 206 and F-301 to 306 got the same look. Its second door and the computer stand are left out. The size of the railed opening on the 2nd floor and the number of columns in the basement parking are judged by eye.
98. **Labs of the block signed A.** All civil engineering machines stand in the one room "Civil Labs"; the lab with round tables is Eng Lab 2, found by following the walk in the video. Which machine is in which lab?
99. **OBE Office and signs in D.** The sign is in the lower corridor; the size of the room is a guess. The sign "Electrical Engineering Department" points towards C: where is the department?
100. **Photos without a sure place,** so nothing was built after them: Classroom 04, Entrance Lobby 03 and 04, the first and second floor of the block signed A, the library upstairs, the classrooms and the 2nd floor of D, the classrooms of C, the corridors on the 3rd floor of F, the lower part of the parking, the Medical Centre and the Student Centre.

## Second round of the interiors — 2027-01-02

101. **Seminar hall in C.** Dark blue carpet, rows and windows follow the photo. The number of desks in a row, the exact size of the room and the form of the windows (narrow pointed arches in the photo, round ones in the game) are guesses (placeholder).
102. **Small lobby with the eight-sided opening** in the block signed B. That it exists is seen in the video; its exact place along the corridor is a guess (placeholder).
103. **Technical Office and the names of some labs.** The signs are in the video, which door belongs to which sign is not always clear (placeholder).
104. **Landings of the stairs in F.** The video shows grey and beige chequered tiles; the game has the tiles of the corridor there.
