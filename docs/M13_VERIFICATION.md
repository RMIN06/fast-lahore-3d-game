# M13 — Realism pass: done with own-work content; owner review pending

Date: 2026-11-29. **Not fully accepted:** the owner-dependent acceptance checks (below) are still open. Everything that can be done without the owner's photos and models is built and tested.

## What was built

| Item                 | Implementation                                                                                                                                                                                                         |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Shared material sets | `src/world/materials.ts`: generated brick (running bond with mortar), modern panels, and ground textures per surface (grass, turf, paving, concrete, asphalt, clay). One material each, shared by every block and area |
| Facades from data    | Blocks A–E (`brick_facade`) and F (`modern_facade`) use their material. World-scale UVs keep bricks the same size everywhere. The M5 window bands stay                                                                 |
| Signage              | An entrance sign at each block's main entry, with its id and label from campus.json ("C · CS Dept")                                                                                                                    |
| Decals and props     | A notice board beside each entrance (blank pinned paper, no invented notices) and trees on the lawns (a seeded grid clear of benches, paths and buildings). Instanced: each prop type is one or two draw calls         |
| Debug view           | Confidence colours start on in development builds and off in releases. Generated props and furniture turn red with the toggle                                                                                          |

## Acceptance

| Check (MILESTONES.md)                                   | Status                                                                                                                                                                                                                                                                                                                                  |
| ------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Side-by-side review with the Panora tour for each block | **Pending (owner).** The tour is private study material: it must not be copied into the game, and the comparison is the owner's review (OPEN_QUESTIONS #52)                                                                                                                                                                             |
| Placeholder list reduced and documented                 | **Documented, not reduced.** Removing placeholders needs real data: floor plans (#43), facade photos and signage (#52), furniture (#49), timetable and opening hours (#18, #46, #48). The new props are themselves marked as placeholders                                                                                               |
| Budget still holds                                      | **Passes.** `tests/realism.spec.ts`: the campus overview shows 66 draw calls and about 70k triangles, the department spawn about 68 calls and 110k triangles, all within 400 calls and 1.5M triangles, with no console errors. The interior budget tests (M7) and the NPC peak test (M9) still pass with the new materials (full suite) |

Not done, needing owner input: photo-informed colours and facade details, hero model swaps (gate, dome, cafe), and baked ambient occlusion for hero spaces.

Screenshots: `test-results/m13-department.png`, `m13-overview.png` and `m13-gate5.png`.
