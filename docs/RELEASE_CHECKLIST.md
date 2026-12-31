# Release checklist (M14)

Tick each item before a public release. Items marked **owner** need the project owner. They can't be completed by code or tests. What was built for this version, and the results of the checks, are in `docs/M14_VERIFICATION.md`.

## Build and quality gates

- [ ] `npm ci` on a clean checkout
- [ ] `npm run typecheck`, `npm run lint`, `npm test`, `npm run validate:campus`
- [ ] `npm run build:outdoor`, then `npm run build:navmesh`, both after the last change to a model or the campus plan: the bake must match the committed file (the unit test fails otherwise)
- [ ] `npm run build`, then `npm run check:bundle`: the first download stays under 40 MB, with what a game loads later under 50 MB
- [ ] `npm run test:e2e`: the full Playwright suite, including the 30-minute soak (`tests/soak.spec.ts`, run with `npm run test:soak`)
- [ ] No console errors in the browser during a manual play-through of every milestone feature, once on real Lahore time and once on the fast day

## Performance (ARCHITECTURE §7)

- [ ] **owner:** 60 FPS at Medium on the reference laptop (CI measures software rendering only)
- [ ] **owner:** 30 FPS or more at Low on the reference laptop
- [ ] FPS measured at Smooth, Low, Medium, High and Ultra in the garden, the central gardens, the F cafe at lunch and the badminton courts, also in rain
- [ ] The dev overlay budgets hold outdoors (≤ 400 draw calls, ≤ 1.5M triangles) and indoors (≤ 250, ≤ 800k): see the e2e budget tests
- [ ] Load time to the title screen and into the game is within budget on a typical connection (see M14 verification)

## Legal (AGENTS.md rule 9, PRD)

- [ ] **owner:** Permission from FAST NUCES to depict the campus and use its name (OPEN_QUESTIONS)
- [ ] **owner:** The student map author agrees to its use as a design input (OPEN_QUESTIONS #17). They are credited on the Credits screen
- [ ] **owner:** Licence review of Esri World Imagery tracing for a public release (OPEN_QUESTIONS #36). Esri and OpenStreetMap attribution is shown in game (scene footer and Credits)
- [ ] OpenStreetMap ODbL attribution present (Credits, scene footer)
- [ ] Weather credit present (Credits, time panel): Open-Meteo, CC BY 4.0. Its free service is for non-commercial use, so the game stays without adverts and subscriptions
- [ ] Quran credit present under every text (Tanzil.net with link, quran.com, UmmahAPI)
- [ ] **owner:** Written answer from UmmahAPI about the translations (which Urdu one, and the rights to it and to Sahih International) and the recitations. The player stays off until then (`RECITATION_ON`). On 2026-12-24 the owner decided to publish all four translations before that answer has come; if a right holder objects, the translation is taken out
- [ ] **owner:** Someone who knows the Quran well has read several surahs in the app, and `npm run check:quran -- <file from tanzil.net>` finds no difference
- [ ] Every shipped asset is in `docs/ASSET_LICENSES.md`. Models, sounds and most textures are own work; the rest is CC0 (Poly Haven, MakeHuman and MPFB, Quaternius, recorded footsteps) or Apache 2.0 (Draco decoder). No reference photo, video or map ships
- [ ] The licences of the bundled libraries ship in `public/licences.txt` (link on the Credits screen). After a change of the libraries: `npm run build:licences`; the unit test compares it with the installed versions, but a library that is new in the build has to be added to the list in `scripts/build-licences.ts`
- [ ] No real person, name, number plate, brand, advert or event text can be seen in the game: signs, menus, posters and banners are plain or invented
- [ ] Nothing from `reference/` is in `public/` or the build (`git ls-files reference` shows only the student map; the build does not import it)
- [ ] **owner:** Jummah has a notice and no sound; does the owner want to add an Azaan recording they may use? (OPEN_QUESTIONS #51)

## Deployment (Vercel)

- [ ] **owner:** Sign in to Vercel (`npx vercel login`) and link the project (`npx vercel link`). The project owner's account is needed; the repository holds no credentials
- [ ] `npx vercel deploy` (preview), then check the preview URL: title screen, new game, the 3D campus loads (WASM: Rapier, recast), and the navmesh is fetched from `/navmesh/campus.bin`
- [ ] On the preview, `/api/weather` answers with the current weather, the time panel names it, and the game still starts when it does not answer. The function needs no key and no setting
- [ ] **owner:** Vercel, Settings, Environment Variables: add `UMMAH_API_KEY` (Sensitive, Production and Preview), then redeploy. On the preview `/api/quran?surah=112&translation=urdu` answers with 4 ayahs. It also answers without the key, with a lower limit
- [ ] `npx vercel deploy --prod` once the preview is checked. Deploy from a clean copy of the pushed commit (`git archive HEAD`), not from a folder with unfinished work
- [ ] `vercel.json` provides SPA rewrites (asset, navmesh and `/api/` paths excluded), long caching for hashed assets, and basic security headers

## Product checks

- [ ] No progression anywhere: no XP, levels, unlocks, achievements or persistent scores (unit and e2e tests check the save)
- [ ] Player data on a server only as `docs/ACCOUNTS.md` says, and no way into the game without the login. Otherwise the only network calls are the static files, `/api/weather` and `/api/quran`; both ask their service for the same things for everybody and pass on nothing about the player
- [ ] Real Lahore time is the setting at the start; a fast day can be chosen on the registration page, in Settings and in the time panel (T)
- [ ] The five weathers of the fast day (fine, cloudy, fog, rain, thunderstorm) look and sound right, outdoors and indoors
- [ ] People keep to the paths, and leave open places when it rains
- [ ] Settings: every picture quality, the frame rate aim, fine-tuning, "Show FPS while playing" and the volumes work and are kept after a reload
- [ ] Credits and Controls screens reachable from the title screen
- [ ] Placeholders are documented (`docs/OPEN_QUESTIONS.md`) and visible with Confidence colours in the dev build
- [ ] **owner:** A walk through the places that are still guesses (OPEN_QUESTIONS #61 to #77), or a decision to publish with them
