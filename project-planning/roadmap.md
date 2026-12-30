# Staged implementation plan

Status: milestones 0–2 complete. Stage 2.1 tower variety, cards, automatic timing, boss rewards and locked evolution paths are implemented; local integration checks pass. Remote playtest remains milestone 3. Updated 2026-12-26.

## Product target

Village Wars (2026-12-28): third mode implemented with five isolated lanes, continuous player sends instead of waves, 15-second income, sender-owned card/boss rewards, health-preserving monster relays, elimination cleanup and surviving-neighbour routing. Shared catalog/protocol16, strict send permissions/replication, compact desktop/mobile send controls and deterministic checks are in place. See [Village Wars](village-wars.md) for initial balance values, solo behavior and 30-second choice defaults. The wave workbench remains for Team/Competitive; send-based balance experiments can follow this first playable loop. Remote playtest remains milestone 3.

Woodland presentation slice (2026-12-28): Watchtower, Stone Lobber and Leafling have original cozy models, cosmetic attack/movement feedback and bounded projectile/impact pools. Creature instancing and reduced-motion handling are retained. Four supplied Sound effects are integrated with saved mute/volume preferences and capped gesture-activated playback; originals and private continuation files stay outside public assets. Technical audio checks pass; human listening feedback remains outstanding. The camera now fits the controlled seat's zone with an optional full-map overview; spectators retain the overview. See [presentation scope and remaining work](presentation.md). Review this slice before expanding to support towers, evolutions, bosses and environment dressing. Remote playtesting remains milestone 3.

Browser density optimization (2026-12-27): implemented isolated 120/300/600-monster checkpoints, optional bounded Board diagnostics, static terrain merging, instanced creature parts and one render per animation callback. Six hundred actual simulated creatures retain their fixed population; shipped waves keep existing counts. The software-rendered 600 checkpoint dropped from 6328 to 362 draw calls and 270 to 133.5 ms p95 frame interval. See [performance measurements](performance.md). Simulation was substantially cheaper than rendering in this checkpoint, so spatial combat indexing/stat caching remain deferred. Physical-device/full-HUD capacity and external playtesting remain outstanding.

Network traffic reduction (2026-12-27): protocol 12 implements a full state on join/resync followed by sequenced root/entity field changes. Existing renderer snapshots are reconstructed client-side; missing bases request full recovery. The same six-client dense checkpoint measured 424.278 KiB/s aggregate outbound versus 2795.68 KiB/s before (84.8% less), with approximately 20 Hz simulation. Container execution and real separate-network playtesting remain outstanding; snapshot bandwidth reduction is implemented and locally verified. Next: choose and validate a container runtime/host when available, or improve solo balance diagnostics while playtesting is delayed.

Remote-playtest preparation (2026-12-27): Docker/Podman-compatible build, local Compose and Caddy examples, validated production/proxy origin, boot-aware health and recovery notices, graceful shutdown, bounded diagnostics and a six-client load probe are implemented. Native checks pass; no container runtime is available to verify the image and no host has been provisioned. The probe exposed heavy repeated snapshot traffic, so measured bandwidth reduction is the next engineering task before longer hosted sessions. Milestone 3 remains incomplete until a real separate-network match succeeds.

Pre-playtest content increment (2026-12-27): tower cards show compact affected-type stat previews; fifteen waves progress through Meadow, Mosswood and Emberfall. Five ground species introduce speed, direct-hit armor, regeneration and slow resistance, with bosses at 5/10/15. Wave briefing and a monsters checkpoint support short testing. Mechanics and UI have targeted coverage; fifteen-wave balance remains a real-player playtest task.

Game interface pass implemented (2026-12-27), before remote playtesting: viewport-sized board, compact status/gold HUD, bottom build/inventory dock, contextual inspection and selling, and native overlay menus for seats/invitations, evolutions, upgrades, help and grid tools. Reward cards can be hidden and reopened while their server deadline continues. Next remains milestone 3: prepare remote delivery and test with real players; visual map editing and Discord follow later.

Interim map authoring implemented (2026-12-27): `npm run maps:convert` translates zero-based spreadsheet exports from `maps/rawMaps/*.txt` into validated JSON assets. Fork in the Road is registered and playable with one through six seats and six spawns. Transport/UI support map-defined capacities up to nine, with distinct seat colours and takeover. Wave populations rotate across entrances and retain assigned goals. The visual editor remains planned; six-seat balance and remote playtesting remain unverified.

Friends follow a browser link, occupy map seats or spectate, build mazes in their zones, and defend a shared village. Replacement players inherit abandoned defenses and economy. The same game later runs inside Discord.

The implemented game has map-supported capacities up to six shipped seats, four upgradeable tower types plus Walls, fifteen themed waves including bosses at 5, 10 and 15, shared lives, final-hit gold plus completion bonuses, breach attacks, and victory/defeat. Stage 2.1 adds per-seat seeded card drafts, rarity tiers plus one rare legendary bounty card, ten-second automatic intermissions, direct inventory controls, and eight ability evolutions with seat-owned prerequisites. Tower durability rewards are removed and blockades rapidly lose towers. See [run progression](run-progression.md). Next is feel/balance using short checkpoints and remote playtesting; map creation and Discord delivery follow separately.

| Milestone | Deliverable | Exit check |
| --- | --- | --- |
| 0 — Complete: reset/plan | Remove prototype, document architecture/ownership | Old source/dependencies gone, reference retained, plans agree |
| 1 — Complete: multiplayer foundation | Fresh workspace, browser lobby, rooms/seats | Verified two clients/third spectator, refresh/reconnect/takeover |
| 2 — Complete: playable defense | Isometric map, build/sell, combat, waves, lives, breach | Solo/two-seat win/loss, combat reconnect/takeover, rematch verified |
| 2.1 — Implemented: run variety | Four towers, tiered cards, ability evolutions and prerequisite chains, items, automatic waves | Targeted ability/economy/permission checks and short two-boss UI chain verified; full fifteen-wave balance remains a playtest task |
| 3 — Remote playtest | Deployable service, secure public endpoint, connection errors | Separate-network players finish a match and reconnect |
| 4 — Map creator | Paint tools, validation, JSON import/export, route preview | Create and play a second map without changing game logic |
| 5 — Discord Activity | SDK adapter, authorized room mapping, proxy setup | Friends launch in Discord, share a room, play/reconnect |
| 6 — Further content/atmosphere | More enemy abilities, additional cards/items/towers, original art | Additions preserve progression checks and earn scope in playtests |

2026-12-27 increment: camp creation now selects between the original 12×20 Long Glade and the user's 10×20 Thin layout. A validated server catalog supplies names, dimensions and supported player counts; clients submit only a registered map ID. Refresh, join, takeover and rematch retain the selected layout. This provides a second playable map before the browser editor milestone; no editor UI is implied. Protocol is now 8.

2026-12-27 follow-up: added a 5-gold Wall blocker alongside the four upgradeable towers, plus overhead slow/burn/freeze icons and matching text feedback. Wall has no attacks, upgrades or item slots and obeys normal breach rules. Protocol is now 9. Six focused checks and one short multiplayer browser scenario passed; no full-match balance claim is implied.

Milestones can span sessions. Each implementation session leaves the latest completed increment runnable. End at coherent boundaries rather than trying to consume a usage allowance. The current increment is a playable fifteen-wave cooperative tower defense run with seat-owned progression and cross-tower evolution chains.

## Milestone 1: delivered foundation

All six steps below are implemented. The contracts use explicit authoritative snapshots over Colyseus room messages; automatic Schema patches are not needed for the current small lobby. Headless checks and independent browser contexts cover the exit criteria. See [session log](session-log.md) for evidence and limitations.

1. Establish an npm workspace, pinned compatible packages/lockfile, TypeScript checks, and startup commands.
2. Agree command/state contracts and map schema. Implement a validated two-zone map with downstream seat 0.
3. Add one Node/Colyseus server and a Vite/Three.js client. Keep simulation independent of transport/rendering.
4. Implement room creation, invitation link, spectating, seat claim/release, reservation, reconnect, takeover, and host transfer.
5. Show a procedural board and build zones. A server-owned test placement proves permissions/replication; this is not combat yet.
6. Document local startup, LAN access, tests, and limitations. Retain a repeatable multi-client smoke test.

Check simultaneous claims, stale reconnect after takeover, spectator rejection, out-of-zone rejection, and late-join reconstruction. Use server-issued resume credentials: display names and room codes are not player identity.

## Milestone 2: delivered — connected gameplay

Systems implements headless simulation, networking integrates its adapter, and client renders authoritative snapshots/input results. Deliver small runnable slices: movement/leaks; build/sell/reroute; tower/breach combat; three waves/win/loss/reset.

Verify no building over living enemies, tower destruction clears navigation, duplicate commands do not charge twice, and each escape costs exactly one life. Keep multiple goals, movement classes, upgrades, and bosses out of this slice.

Delivered: GameSimulation owns fixed-step rules and economy; Navigation caches open and breach distance fields; the server steps at 20 Hz and publishes combat state at 10 Hz; the client interpolates creatures and displays health, attacks, lives, waves, outcomes, and rematch controls. Capacity freezes after match start. No-controller pause discards elapsed time. Protocol is now version 2; clients from milestone 1 need a refresh.

## Milestone 2.1: delivered run variety

Slice A: watchtower, stone lobber, dew bell and wind chime, with distinct roles/prices, bounded splash, strongest-only slow/aura rules, buttons and inspection. Slice B: tiered three-card seat drafts, current/future tower modifiers, ten-second automatic intermissions, random end-of-following-wave defaults and no-controller clock pause. Slice C: eleven-wave run, bosses at 5/10, one-slot items, manual inventory, eight ability evolutions and prerequisite chains. The collapsible path panel shows selections, locks and missing requirements. The initial start remains untimed. Rematch clears progression; takeover preserves it exactly.

Slice D remains ongoing: feel/balance and real-player feedback. The [feature specification](run-progression.md) records implemented values, eligibility, ownership, stacking, item loss, and future prerequisite-tree extensions. Functional tests establish playable runs; they do not establish final balance or timing accessibility for every player.

Systems owns rewards/timing/abilities; networking owns authorized and idempotent selections; client owns cards, path planning and item targeting. The overseer agrees shared contracts first. Protocol 7 carries build history, enemy status timers and ground effects alongside progression. Routine checks target the changed subset, with card/boss/path/breach checkpoints rather than full real-time runs. Earlier complete-run evidence predates the new eleven-wave balance.

## Milestone 3: remote playtest

Package the already built same-origin application for a reachable HTTPS/WSS host. Review hosting limits/costs and connection limits, verify forwarded-host/origin behavior, provide useful room-expiry errors, measure room tick duration/bandwidth, and complete a physical separate-network session. Nothing has been published. Keep the current local workflow intact and ask before any action needing an external account, credentials, or spending.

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

## Paid levels and local balance workbench - 2026-12-27

Implemented individual tower levels and a separate local balance workbench. Protocol 13 adds tower level/paid spending and the authoritative upgrade command. Inspect an own non-Wall tower to buy a level; prices scale by 1.6, damage power grows additively by 20% per level, support towers gain bounded slow/aura and range, and level 20 is the ceiling. Levels never repair or increase health. Selling refunds 75% of build cost plus paid spending; cards/evolutions remain seat-owned and distinct. See [the formulas and workbench guide](balance-workbench.md).

The local workbench is implemented, not deployed: npm run workbench starts a loopback-only tool with seeded opening/boss/late presets, test gold and example defenses, pause/1x/2x/4x, normal gameplay commands, per-wave/tower/seat measurements and diagnostic export. Reset reconstructs the loaded preset, not a custom save. Fresh progression and test budgets are explicit. It uses the real simulation with optional bounded metrics; ordinary camps do not collect them. Support uptime and true multiplayer fairness remain unmeasured.

Next: use repeated seeded runs to tune costs, level benefits and the fifteen-wave curve, then validate with people. External multiplayer playtesting, container execution and Discord integration remain outstanding.

## Selected-player difficulty - 2026-12-27

Implemented ordinary wave/species count scaling by the chosen player count; bosses stay singular with proportional health. Difficulty freezes at match start, ignores current controllers/empty seats, and persists through rematch. The workbench uses the same rule. Next: use seeded configurations to tune the resulting multiplayer economy, encounter duration and boss strength; this change establishes the requested scaling rather than proving balance.

## Competitive survival and readable lane camera - 2026-12-27

Implemented separate competitive mode and Five Quiet Valleys (five6x15 build zones, owned spawn/goal per lane, nine wall columns between lanes). Mode selection, individual lives, elimination/last-survivor outcome, solo survival, endless stronger cycles beyond15 and lane standings are runnable. Team scaling remains distinct. See competitive-mode.md for roster, pause, rewards and limits. Camera now uses near-grid alignment (about7degrees yaw) rather than45degrees; elevated3D framing/zoom/reset remain. Final build and focused browser verification resumed successfully after the earlier usage interruption. Next: tune and playtest both modes; deployment/editor/Discord remain separate milestones.

## First difficulty tuning pass - 2026-12-28

Implemented lower Watchtower/Lobber base damage, smaller damage/attack-speed cards, steeper post-boss health progression and stronger bosses. Fixed competitive repeated-act health dropping after wave15; subsequent cycles now start at least40% above the preceding final ordinary template until capped. Normal80gold openings remain clearable in both modes. Added a fast isolated-wave sampler with saved before/after evidence and limitations. See balance-tuning.md. Next: test evolved/player-built mazes in the interactive workbench and gather full-run feedback before further economy, ability or paid-level adjustments.

## Boss evolution guarantee and reward rerolls - 2026-12-28

Implemented three free rerolls per seat per run, shared by ordinary and boss rewards, with remaining-count UI and workbench support. Deadlines/wave timers stay fixed and seat takeover preserves the budget; rematch resets three. Boss offers guarantee an eligible evolution initially, on reroll and when building unlocks one during a pending item-only offer. Protocol15 carries the action and remaining budget. Focused rules/permission/stream/UI checks pass; details in run-progression.md. No content/timing/economy expansion in this increment.

2026-12-28 lane layout update: Five Quiet Valleys now has five7x15 build areas on a73x19 board, with spawn/goal on each center column. Nine-column wall separators and mode rules remain. Geometry/permissions/opening and outer-lane click checks pass. Current layout is documented in competitive-mode.md.

2026-12-28 opening correction from playtest feedback: eased waves2-5, especially armoredwave4 (24baseHP,0.7sspawns) and firstboss250HP. Laterwaves retain hardercurve. A normal-income190gold defense clearswave4 without leaks/cards in bothmodes. Continue tuning against player feedback; see balance-tuning.md.


2026-12-30 lane expansion: implemented two additional columns per player area on Five Quiet Valleys and the shared Village Wars layout (9x15 each, 83x19 board). Centered markers and nine-column separators retained. Geometry assertions and coordinate fixtures updated; tests and simulations intentionally not run at user request. Next: review the wider areas in a new camp.


2026-12-30 Village Wars life stealing: implemented original-sender life gains on multiplayer leaks, including bosses and relays, with unchanged solo loss. Self-returning sends have no net life effect; eliminated senders cannot revive. Focused rules/server/codec checks and production build pass; multiplayer balance remains player-review work.


2026-12-30 progression increment: implemented repeatable paid Village monster levels, success-based halving boss cooldowns and three species-specific boss spoils per send level. Added target-level bulk upgrades for owned tower types in all modes with paid minimum-level future builds. Protocol17 and exact costs/stats/permissions/replication are integrated. Current README/Village/workbench guides document defaults. Focused rules/model/codec/workbench and browser checks verify behavior; sustained late-game pressure/economy balance remains unverified. Next: playtest the race between monster levels, income and tower investment.


2026-12-30 minimum-level UI follow-up: moved type minimum upgrades from Run upgrades to compact buttons directly below tower buttons. Each click buys only the next minimum level, with current aggregate cost shown and full construction price in the tooltip. Target selectors removed; existing server pricing/permissions remain. Next: review dock usability during play.


2026-12-30 Wall conversion increment: implemented compact per-type conversion of all current own Walls, full current-minimum build price minus Wall refunds, atomic spending and in-place/damage-preserving transformation. Later Walls remain ordinary and may be converted into a different type. Protocol18/permissions/replication/rendering integrated; focused checks are in session-log.md. Next: review the faster Wall-first maze workflow in play.


2026-12-30 anti-farming follow-up: implemented one ordinary draft per sent monster type per monster level after20matching deaths, independent by sender. Historical quotas persist through monster upgrades and takeover; old sends retain original-level credit. UI shows per-type current-level progress/earned status; protocol19 and focused checks pass. Next: review ordinary-card pacing with the new progression limits.
2026-12-30 multiplayer admission follow-up: reproduced solo-start Lane 2 lockout and verified two-browser claims before start. Implemented inactive-lane labels/help, claimed-lane counts, explicit Start solo/partial-roster labels and server rejection of inactive-lane claims. Existing frozen roster/takeover behavior remains. Build,11 focused server checks and2 independent-context browser cases pass; exact results in session-log.md. External multiplayer remains unverified.

2026-12-30 interface simplification: lives text now shows only the current count in the HUD and lane standings. Build/typecheck passes; gameplay rules remain unchanged.
