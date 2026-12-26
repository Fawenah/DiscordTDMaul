# Staged implementation plan

Status: milestones 0 and 1 complete; milestone 2 is next. Updated 2026-12-26.

## Product target

Friends follow a browser link, occupy map seats or spectate, build mazes in their zones, and defend a shared village. Replacement players inherit abandoned defenses and economy. The same game later runs inside Discord.

The first playable MVP has two seats, one tower, one walker, three waves, shared lives, breach attacks when blocked, and victory/defeat. Map creation and Discord delivery follow separately.

| Milestone | Deliverable | Exit check |
| --- | --- | --- |
| 0 — Complete: reset/plan | Remove prototype, document architecture/ownership | Old source/dependencies gone, reference retained, plans agree |
| 1 — Complete: multiplayer foundation | Fresh workspace, browser lobby, rooms/seats | Verified two clients/third spectator, refresh/reconnect/takeover |
| 2 — Playable defense | Isometric map, build/sell, combat, waves, lives, breach | Solo/two-player win/loss; replacement inherits exact assets |
| 3 — Remote playtest | Deployable service, secure public endpoint, connection errors | Separate-network players finish a match and reconnect |
| 4 — Map creator | Paint tools, validation, JSON import/export, route preview | Create and play a second map without changing game logic |
| 5 — Discord Activity | SDK adapter, authorized room mapping, proxy setup | Friends launch in Discord, share a room, play/reconnect |
| 6 — Content/atmosphere | Enemy abilities, fifth-wave bosses, tower choices, art | Additions preserve MVP checks and earn scope in playtests |

Milestones can span sessions. Each implementation session leaves the latest completed increment runnable. End at coherent boundaries rather than trying to consume a usage allowance. The current increment is a multiplayer building camp, not yet a playable tower defense match.

## Milestone 1: delivered foundation

All six steps below are implemented. The contracts use explicit authoritative snapshots over Colyseus room messages; automatic Schema patches are not needed for the current small lobby. Headless checks and independent browser contexts cover the exit criteria. See [session log](session-log.md) for evidence and limitations.

1. Establish an npm workspace, pinned compatible packages/lockfile, TypeScript checks, and startup commands.
2. Agree command/state contracts and map schema. Implement a validated two-zone map with downstream seat 0.
3. Add one Node/Colyseus server and a Vite/Three.js client. Keep simulation independent of transport/rendering.
4. Implement room creation, invitation link, spectating, seat claim/release, reservation, reconnect, takeover, and host transfer.
5. Show a procedural board and build zones. A server-owned test placement proves permissions/replication; this is not combat yet.
6. Document local startup, LAN access, tests, and limitations. Retain a repeatable multi-client smoke test.

Check simultaneous claims, stale reconnect after takeover, spectator rejection, out-of-zone rejection, and late-join reconstruction. Use server-issued resume credentials: display names and room codes are not player identity.

## Milestone 2: next — connected gameplay

Systems implements headless simulation, networking integrates its adapter, and client renders authoritative snapshots/input results. Deliver small runnable slices: movement/leaks; build/sell/reroute; tower/breach combat; three waves/win/loss/reset.

Verify no building over living enemies, tower destruction clears navigation, duplicate commands do not charge twice, and each escape costs exactly one life. Keep multiple goals, movement classes, upgrades, and bosses out of this slice.

## Proposed layout

```text
apps/client/              UI, Three.js rendering, platform adapters
apps/server/              rooms, sessions, admission, server entry
packages/contracts/      commands, protocol version, payload types
packages/simulation/     maps, validation, navigation, combat, economy
maps/                    versioned JSON assets
project-planning/        decisions, roadmap, workstream/session records
```

Use one root install/build/test workflow. Avoid duplicate servers, renderer logic on server, and transport imports in simulation. Shared types do not replace runtime validation.

## Agent schedule

The overseer agrees narrow contracts first. Networking can then implement rooms while systems builds map/validation and client builds the read-only board. Explicit file ownership prevents collisions. Integrate and verify the room before combat expansion.

For milestone 2: systems owns navigation/combat; networking owns authorization/snapshots; client owns input/HUD. For the editor: systems owns data/validation and client owns tools/overlays. Detailed art waits until the board plays.

Use agents only for useful independent tasks. Handoffs contain files changed, contract decisions, checks run, blockers, and next action. Update records instead of rediscovering context.

## Tools and hosting

Node/npm/Git are available. Proposed tools are free/open-source; no extra GUI program, tunnel, account, or paid host is required for local milestones 1–2. Blender can support later original models; procedural meshes suffice now.

Remote play needs a reachable backend with WebSocket support, HTTPS/WSS, and a running server process. Choose hosting in milestone 3 after checking current limits/costs. Static hosting alone cannot run our authoritative server. Installing tools does not authorize publishing or spending money.

Discord Activities are embedded web apps; their documented proxy/URL-mapping requirements make integration a delivery adapter, not a substitute for our server. Official sources checked 2026-12-26: [Activities overview](https://docs.discord.com/developers/activities/overview), [networking](https://docs.discord.com/developers/activities/development-guides/networking).
