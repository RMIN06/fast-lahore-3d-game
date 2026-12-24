# FAST Lahore 3D Campus Game: Codex workflow

> Old document from the first days of the project. The way we work today is in the root `AGENTS.md`.

Open this repository in Codex. Its normal session is the coordinator; the seven
project-scoped agents live in `.codex/agents/`.

## Handoffs

1. Planner defines scope, acceptance checks and file ownership for one milestone.
2. Implementer changes the assigned production files.
3. Tester and Reviewer run in parallel on the same candidate. Tester writes only
   assigned test files; Reviewer never writes. Give both the baseline and scope.
4. Resolve blockers. Use Code Enhancer only for a separately scoped,
   behavior-preserving improvement. Rerun affected checks after any changes.
5. Use Playtest & Performance for camera, player, NPC, campus, rendering or asset
   changes. Compare like-for-like against budgets in `docs/ARCHITECTURE.md`.
6. Quality Assurer cites final verification and calls GO, NO-GO or BLOCKED.
   The coordinator summarizes evidence and keeps commits, pushes and deployment
   off unless explicitly authorized.

Keep writers' paths separate; serialize or use isolated worktrees when ownership
would overlap. Use the root `AGENTS.md` as the project contract. Required baseline:
`npm run typecheck`, `npm run lint`, `npm test`, `npm run validate:campus`.
Use `npm run test:e2e` and `npm run build` as applicable; rebuild navmesh after
campus or interior changes. Report checks skipped and why.

## Start a milestone

For the Unreal planning pass and first proposed milestone, see the
[migration plan](UNREAL_MIGRATION.md) and [agent assignments](UNREAL_AGENT_ASSIGNMENTS.md).

> Use the project agents and follow docs/CODEX_AGENT_WORKFLOW.md for this task:
> [describe the feature or bug]. Start with Planner. Do not commit, push or deploy.

To check registration without edits, start a fresh Codex session in this folder,
then ask it to spawn the project `planner` agent and report back without edits.
