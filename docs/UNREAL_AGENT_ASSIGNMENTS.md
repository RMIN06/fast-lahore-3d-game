# Unreal milestone agent assignments

Follow the [project Codex workflow](CODEX_AGENT_WORKFLOW.md). These assignments cover browser feasibility and the Gate-5 milestone. Start with the WebAssembly sample. Begin campus work once that sample runs locally in a browser.

| Agent | Assignment | Ownership and handoff |
| --- | --- | --- |
| Planner | Define the Gate-5 route scope, delivery assumptions, zero-cost constraints, and the measurable acceptance checks. | Read-only. Hand scope, prerequisites, and file ownership to the coordinator. |
| Implementer | Verify the Unreal WebAssembly toolchain and package a browser sample. After the sample passes, create the isolated project, campus importer, route, collision, cameras, label, and confidence view. | Own production files and level assets under `unreal/`. Hand off the candidate and build instructions. |
| Tester | Test import transforms and validation, then verify clean packaged launch. For the browser candidate, test supported browsers, input, and first-playable load. | Own only the assigned Unreal test files, kept separate from production paths. Run alongside Reviewer on the same candidate and report commands and results. |
| Reviewer | Review data fidelity, import correctness, collision, licensing, package contents, and compliance with the zero-spend scope. | Read-only. Review the same candidate as Tester and report actionable findings. |
| Code Enhancer | If review identifies a separately scoped readability or duplication issue, make a behavior-preserving improvement after baseline checks. | Own only paths delegated for that improvement after Implementer releases them. Rerun affected checks. If no qualifying issue exists, record that the role was unnecessary. |
| Playtest & Performance | Walk the route from a clean package, check camera and collision, and capture outdoor and indoor performance at the documented settings. | Read-only. Report FPS, frame times, draw calls, hardware, and any unverified target. |
| Quality Assurer | Independently compare test, review, playtest, and licensing evidence with the milestone checks. | Read-only. Issue GO, NO-GO, or BLOCKED for the prototype and identify any decision still needed for migration or distribution. |

The coordinator owns the planning Markdown, sequences handoffs, and resolves overlapping file ownership. Run the required npm checks for the existing project. Run Unreal automation and packaging checks once a candidate exists. Browser playtests and navmesh checks apply when the selected candidate changes those systems. Record skipped checks with reasons. Commits, pushes, and deployment require explicit authorization.

## Local Gate-5 MVP handoff

The owner asked for a playable Unreal MVP after the browser feasibility test. The release gates still apply. The MVP focuses on one loop: start at Gate-5, find Block B's Eng Lab 1, and press E to finish a fictional check-in. A full exterior, a mini-game, and an NPC encounter were considered. The route tests campus fidelity, navigation, collision, and interaction in one short session with fewer dependencies.

- **Planner** defines the route, interaction, and acceptance checks. **Level Implementer** owns `unreal/CampusMVP/Tools/` and the generated map assets. **Runtime Implementer** owns `unreal/CampusMVP/Source/`. The coordinator owns project configuration, Editor automation, packaging, and documentation.
- **Tester** verifies the import mapping, build, cold startup, and input from the same candidate independently reviewed by **Reviewer**. Reviewer checks data provenance, collision, runtime logic, and the experimental release scope.
- **Playtest & Performance** checks that keyboard and mouse control the character, the room is reachable, and the check-in completes. Record measured FPS and frame time when available. **Quality Assurer** gives separate verdicts for a local playable MVP and a browser release. **Code Enhancer** handles a scoped behavior-preserving cleanup only if review identifies one.
