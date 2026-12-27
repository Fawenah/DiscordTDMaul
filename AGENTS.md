# Project collaboration

Read README.md, project-planning/roadmap.md, project-planning/decisions.md, and your workstream record before changes. This is a new implementation; do not restore the prototype as a shortcut.

## Coordination

The primary agent acts as overseer. The user authorizes focused parallel agents for this project. Delegate independent work with an explicit deliverable and file ownership. Use fewer agents for small tasks or unsettled contracts. Never have two agents edit the same file concurrently.

The overseer owns scope, shared contracts, integration, and the final runnable check. Agree protocol and map changes before dependent work. If a delegate lacks tools, it returns a proposal for integration; a proposal is not an implemented feature.

| Workstream | Intended ownership | Activity record |
| --- | --- | --- |
| Networking | apps/server transport, rooms, sessions, deployment | project-planning/networking.md |
| Systems/maps | packages/simulation, map rules/assets, validation | project-planning/game-systems.md |
| Client/art | apps/client, rendering, UI, editor interaction | project-planning/art-and-client.md |
| Overseer | root config, shared contracts, integration, roadmap | project-planning/session-log.md |

These directories now exist. Assign narrower ownership per task. The editor is a joint systems/client task after gameplay proves the schema. GameSimulation in packages/simulation owns placement, economy, navigation, combat, waves, and match state. LobbyModel only handles guests, seat control, command validation/deduplication, host permissions, and the no-controller pause condition. Keep game rules out of the transport layer.

## Session practice

- Choose one bounded milestone and its exit checks. Preserve the last working increment.
- Keep goals, implemented features, next tasks, and limitations current in workstream Markdown.
- Distinguish proposed, implemented, and verified work. Record exact checks and blockers in the session log.
- Implementation sessions target a runnable increment. A lobby is not yet a playable TD; localhost is not an external multiplayer test.
- Use focused delegation, summarized handoffs, and existing records to reduce duplicate work and token use.
- Test meaningful multiplayer failure modes: seat races, permissions, reconnect, path blocking, and map validation.
- Prefer focused checks for the changed rules/UI and deterministic checkpoints (`npm run test:quick`, `npm run test:ui`, `npm run test:paths`; manual `npm run scenario -- cards`, `boss`, `paths` or `breach`). Do not rerun full real-time matches or every simulation for routine iteration. Reserve broad regression for changes spanning core contracts, failures, or release readiness; record exactly which checks ran.
- Ask for tools when needed; prefer free/open-source options. Do not implicitly publish, spend money, or create accounts.

## Invariants

The server owns simulation and permissions. Seats own towers/gold. Spectators cannot mutate gameplay. Ground movement uses four-direction square cells. Full tower blockades trigger enemy attacks. Solo uses the downstream zone. Rendering and Discord integration stay outside simulation.
