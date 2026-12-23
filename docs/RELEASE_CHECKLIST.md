# Release checklist (M14)

Tick each item before a public release. Items marked **owner** need the project owner. They can't be completed by code or tests.

## Build and quality gates

- [ ] `npm ci` on a clean checkout
- [ ] `npm run typecheck`, `npm run lint`, `npm test`, `npm run validate:campus`
- [ ] `npm run build:navmesh`: the bake must match the committed file (the unit test fails otherwise)
- [ ] `npm run build` (the initial download stays under 40 MB: see `docs/M14_VERIFICATION.md`)
- [ ] `npm run test:e2e`: the full Playwright suite, including the 30-minute soak (`tests/soak.spec.ts`, run with `SOAK=1`)
- [ ] No console errors in the browser during a manual play-through of every milestone feature

## Performance (ARCHITECTURE §7)

- [ ] **owner:** 60 FPS at Medium on the reference laptop (CI measures software rendering only)
- [ ] **owner:** 30 FPS or more at Low on the reference laptop
- [ ] The dev overlay budgets hold outdoors (≤ 400 draw calls, ≤ 1.5M triangles) and indoors (≤ 250, ≤ 800k): see the e2e budget tests
- [ ] Load time to the title screen and into the game is within budget on a typical connection (see M14 verification)

## Legal (AGENTS.md rule 9, PRD)

- [ ] **owner:** Permission from FAST NUCES to depict the campus and use its name (OPEN_QUESTIONS)
- [ ] **owner:** The student map author agrees to its use as a design input (OPEN_QUESTIONS #17). They are credited on the Credits screen
- [ ] **owner:** Licence review of Esri World Imagery tracing for a public release (OPEN_QUESTIONS #36). Esri and OpenStreetMap attribution is shown in game (scene footer and Credits)
- [ ] OpenStreetMap ODbL attribution present (Credits, scene footer)
- [ ] Every shipped asset is in `docs/ASSET_LICENSES.md`. Models, sounds and most textures are own work; the rest is CC0 (Poly Haven, MakeHuman and MPFB, Quaternius) or Apache 2.0 (Draco decoder). No reference photo, video or map ships
- [ ] Nothing from `reference/` is in `public/` or the build (`git ls-files reference` shows only the student map; the build does not import it)
- [ ] **owner:** Jummah/Azaan cue: a licensed recording, or keep the procedural chime (OPEN_QUESTIONS #51)

## Deployment (Vercel)

- [ ] **owner:** Sign in to Vercel (`npx vercel login`) and link the project (`npx vercel link`). The project owner's account is needed; the repository holds no credentials
- [ ] `npx vercel deploy` (preview), then check the preview URL: title screen, new game, the 3D campus loads (WASM: Rapier, recast), and the navmesh is fetched from `/navmesh/campus.bin`
- [ ] `npx vercel deploy --prod` once the preview is checked. Deploy from a clean copy of the pushed commit (`git archive HEAD`), not from a folder with unfinished work
- [ ] `vercel.json` provides SPA rewrites (asset and navmesh paths excluded), long caching for hashed assets, and basic security headers

## Product checks

- [ ] No progression anywhere: no XP, levels, unlocks, achievements or persistent scores (unit and e2e tests check the save)
- [ ] No backend, accounts or network calls besides the static files
- [ ] Credits and Controls screens reachable from the title screen
- [ ] Placeholders are documented (`docs/OPEN_QUESTIONS.md`) and visible with Confidence colours in the dev build
