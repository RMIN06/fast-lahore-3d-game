# Realistic world: shared rules

Goal: the campus should look like the owner's photos, not like a toy. GTA 6 is only a bar for picture
quality; nothing is copied from it. It runs in a browser on an average student laptop (Iris Xe).

## Look first

- Photos and one video from the owner: `reference/user-photos/` (private, view only, never copy or trace).
- Written notes for every place: `reference/maps-gallery-notes.md`.
- Do not model real people, real portraits, real paintings or company adverts. Invented content only.

## Axes and heights

Campus metres: x east, z south, y up, origin at Gate-5. Blender point = `(x, -z, y)`.
Heights: ground 0, roads and paths 0.05-0.10, lawns 0.17, terraces and block floors 0.45.
Building letters: ids in `data/campus.json` stay as they are. Id `A` (faces Gate-5) is signed **BLOCK B** and
id `B` (east, along the road) is signed **BLOCK A** in reality. Other letters match.

Walkable heights: the physics ground is flat at y 0, except inside the outlines of `low` in a manifest (the garden of the CBD, y -0.45). Everything higher than 0.10 that people step on must be in the
manifest as `walk: [{ "polygon": [[x,z],...], "y": 0.45 }]`: one entry per terrace or landing and ONE PER STAIR STEP
(steps at most 0.17 high, at least 0.28 deep). Lawns are added at 0.17 automatically. Surfaces up to 0.10 need nothing.
Indoor ground floors sit at the level in `data/details/levels.json` (A, D, E = 0.45; B, C = 0.15, one doorstep; F = 1.2, eight steps), so a terrace,
its door threshold and the hall behind it are one level.

## How a part is made

1. Measurements and positions go in `data/details/<part>.json` (never coordinates in code). Mark guesses
   with `"confidence": "placeholder"`.
2. `art/<part>.py` imports `art/kit.py`, reads `campus.json` + its details file, builds meshes, calls
   `finish(part, manifest)`. That writes `public/world/<part>.glb` (one mesh per material, UVs in world scale,
   no textures inside) and `<part>.json` (lawns, plants, pools, lamps, solids: see `src/realism/manifest.ts`).
3. The web side matches materials by NAME (`src/realism/materials.ts`), grows plants, grass and water from the
   manifest (`plants.ts`, `water.ts`), and uses `solids` as colliders.

Build: `"/c/Program Files/Blender Foundation/Blender 5.3/blender.exe" -b --factory-startup -P art/<part>.py`
Quick look: same command with `SHOT=C:/.../x.png CAM=x,y,z,tx,ty,tz` in front (no export).
Real look (dev server on 5173 is already running, do not start or stop it):
`node scripts/shot.mjs <out.png> "parts=north,block-A&q=medium&cam=x,y,z,tx,ty,tz"`, or a game page:
`node scripts/shot.mjs <out.png> "/?..."`. Read the PNG, compare with the photo, fix, repeat. Put PNGs in the
session scratchpad, not in the repo.

Then `node scripts/pack-models.mjs <part>` packs the new model tighter, without a change to its shape (not for the cat and the people).

## Budgets (outdoors, medium quality)

At most 400 draw calls and 1.5 M triangles on screen in total, 40 MB download in total. Per part:
north 150k tris, courtyard 60k, cafe 60k, south 200k (cars and bikes are instanced or low poly), each block
60k (A may use 110k), plants 500k on screen, all people 200k on screen. Repeated far detail belongs in the
texture or shader, not in triangles. Skip faces nobody can see.

## Ownership: one writer per file

| Area             | Files                                                                                                                                                               |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| north            | `art/north.py`, `data/details/north.json`, `public/world/north.*`                                                                                                   |
| cafe + courtyard | `art/courtyard.py`, `art/cafe.py`, `data/details/courtyard.json`, `data/details/cafe.json`, outputs                                                                 |
| blocks           | `art/blocks.py`, `art/facade.py`, `data/details/blocks.json`, `public/world/block-*`                                                                                |
| south            | `art/south.py`, `data/details/south.json`, `public/world/south.*`                                                                                                   |
| extras           | `art/extras.py`, `data/details/extras.json`, `public/world/extras.*` (low brick building, signposts, cones, flags, banners; build after north, courtyard and south) |
| plants           | `src/realism/plants.ts` (may split into `plants-*.ts`), leaf textures                                                                                               |
| cat              | `art/cat.py`, `data/details/cat.json` (where it walks and rests), `src/realism/cat.ts` (body), `cat-mind.ts` (behaviour), `public/world/cat.glb`                    |
| people           | `art/human.py`, `src/realism/people.ts`, `src/world/character-mesh.ts`, `npc-meshes.ts`, `Npcs.tsx`, character parts of `PlayerRig.tsx`, `public/world/people/`     |
| rooms            | `src/game/Interiors.tsx`, `src/world/interior-meshes.ts`, `src/systems/interior.ts`, `src/realism/rooms*.ts`                                                        |
| furniture        | `art/furniture.py`, `src/realism/furniture.ts`, `src/world/fixture-meshes.ts`, `src/game/Fixtures.tsx`, `src/systems/fixtures.ts`                                   |
| quality          | `src/systems/quality*.ts`, `presets.ts`, `save.ts`, `src/ui/SettingsPanel.tsx`, `src/game/QualityDriver.tsx`                                                        |
| lead             | everything else: `App.tsx`, `Environment.tsx`, `CampusScene.tsx`, `RealWorld.tsx`, `world.ts`, `atmosphere.ts`, `water.ts`, `main.ts`, `campus.json`, shared docs   |

Shared by all: `art/kit.py` and `src/realism/materials.ts`. Only small ADDITIVE edits with the Edit tool (a new
material row, a new helper); re-read right before editing; never rename or change what others use.

## Always

- Do not commit, push, change branches, stash or reset git. Do not kill processes you did not start.
- TypeScript strict; plain logic in `src/systems/` with unit tests; no per-frame allocations.
- Other agents work at the same time: a type error in a file you do not own is not yours; leave it.
- Finish with `npx tsc --noEmit`, `npx eslint <your files>`, `npx vitest run <your tests>`.
- Assets that ship need a source and licence: list yours in your final report (the lead logs them).
- Allowed sources: own work, and the CC0 files already in `assets-src/`. No other downloads.
