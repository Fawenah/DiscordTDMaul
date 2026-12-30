# Networking and multiplayer

## Sequenced state updates - 2026-12-27

Implemented protocol 12 with full state after explicit sync, then per-room shared deltas on the existing 10 Hz combat/intermission cadence and command/lifecycle publications. A socket is excluded until synchronized; reconnect and late join receive complete baselines. Missing/out-of-order bases request a full state once while recovery is pending. Independent transport sequences do not reuse gameplay revisions. Enemies, towers and ground effects use ID-based field changes/additions/removals with array order retained. Root fields (map, seats, progression, events, etc.) replace only when changed. Field allowlists have compile-time coverage; no arbitrary object-path patching. Diagnostics retain historical counter names and add full-state/patch deliveries.

Verified 15 focused codec/server checks in 15.47 seconds, including real socket convergence after one dropped patch, late joins, seat races, spectator denial, reservation expiry, reconnect/takeover, progression pause and rematch. Build and six distinct browser scenarios passed (see session log for commands and screenshot limitation). The same six-client dense checkpoint measured 424.278 KiB/s aggregate TCP outbound versus 2795.68 KiB/s before, an 84.8% reduction; 20.073 simulation steps/second, 0.296 ms p95 simulation callback. All six reconstructed states matched. Saved comparison: deploy/load-optimized.json. Next remains actual container validation and external delivery/playtest; local measurements do not establish host capacity.

## Deployment preparation — 2026-12-27

Implemented: `config.ts` validates PORT, HOST, NODE_ENV and optional PUBLIC_ORIGIN. An explicitly configured HTTP(S) origin is matched exactly for both HTTP admission and WebSocket upgrades, allowing TLS termination at a reverse proxy without trusting forwarded headers. Without it, existing local same-host admission remains. Node smoke clients can omit Origin. Production entry startup requires the built client index; signal handling sends an explicit shutdown notice, marks health unready, then closes rooms and connections with a ten-second exit deadline. Each process factory has a fresh `instanceId` in uncached `/health`; idle camps send an explanatory notice before disconnection. Built HTML revalidates and only fingerprinted assets get year-long immutable caching. Restart still loses every in-memory camp; no persistence or automatic resume across restarts is claimed.

Opt-in `createGameServer({ collectDiagnostics: true })` returns `getDiagnostics()` with aggregate room counts, simulation step counts/durations (rolling 2,048-sample p50/p95 plus lifetime max), and snapshot JSON/delivery byte counts. These contain no participant identities, tokens or gameplay state. Snapshot logical delivery bytes are serialized JSON size multiplied by recipient count, excluding protocol framing/TLS/network overhead. Measurements are local calls, not a public metrics endpoint; normal operation avoids serialization for metrics.

Verified: `npm run typecheck`; `npx tsx --test apps/server/test/deployment.test.ts apps/server/test/map-selection.test.ts` passed 7/7 checks (8.69 seconds), including built cache headers, strict environment validation, HTTPS proxy-origin admission, forged forwarding rejection on HTTP/WebSocket, no-Origin SDK admission, shutdown readiness/notice, opt-in counters, idle notice and existing map-selection admission. Built-cache test skips explicitly if built assets do not exist; it ran and passed here. No full match or public deployment was run. Separate-network real-player checks remain milestone 3.

## Map-sized camps — 2026-12-27

Implemented: protocol 10 accepts integer capacities from 1 through 9, constrained by the selected map's supported player counts. LobbyModel derives stable seat controls from the map's validated, contiguous build-zone IDs. Seat 0 remains the downstream solo controller; Village glade and High meadow retain their existing names, and additional seats use Player N labels. Fork in the Road now supports six active controllers plus spectators within the existing twelve-connection limit. Capacity still freezes at match start, and lowering capacity cannot hide occupied, reserved or tower-bearing seats. Reconnect, reservation expiry, takeover, host permissions and per-seat command replay rules apply equally to higher seat IDs.

Verified: `npx tsx --test apps/server/test/multiseat.test.ts apps/server/test/map-selection.test.ts` passed 4/4 checks (2.25 seconds reported duration), including six real WebSocket controllers, a concurrent claim race for seat 5, spectator denial, foreign-tower sale denial, reservation/reconnect with exact assets, invalid creation capacities, registered-map selection and inherited map identity. The focused model check also verifies reservation-expiry takeover, stale credentials/controller rejection, zone permissions, safe capacity lowering/re-enabling and frozen in-match capacity. `npx tsx --test apps/server/test/model.test.ts` passed the 12 existing model checks (193 ms reported duration). This establishes local multiplayer behavior; no external-network or full-match playtest was run.

2026-12-27: protocol 9 recognizes Wall through the existing known-tower parser. Placement/economy rules remain in GameSimulation. One focused model test verifies spectator denial, wrong-zone rejection, the five-gold price and duplicate-command protection. No transport-specific Wall rules were added.

2026-12-27: protocol 8 adds camp map selection. GET /maps exposes detached summaries and the default ID from the validated simulation catalog. Room creation accepts only a registered mapId and supported seat capacity; omitted IDs retain the original layout. Unknown/path/object IDs reject, and join options cannot change an existing camp's map. LobbyModel constructs GameSimulation with the selected catalog map; rematch resets assets without changing it. Two targeted server checks cover API/real WebSocket admission, bounds, defaults, join inheritance and map retention through reset.

Owner: networking workstream. Status: milestones 1–2 and the stage 2.1 progression adapter implemented and verified locally.

## Goals and stack

Prove joining, spectating, reconnecting, and taking over seats before expanding content. Recommend TypeScript/Node.js/Colyseus for rooms, synchronization, and connection lifecycle, using WebSocket transport. Raw `ws` is a fallback only for a concrete blocker found in milestone 1; it requires us to own replication/lifecycle. Do not build both.

One process hosts independent in-memory rooms. Server restart ends matches initially. Simulation owns navigation/combat/economy; room adapters own admission/control/commands. Client displays state and sends intentions. Discord stays in a later platform adapter.

Initial targets: fixed 20 Hz simulation, approximately 10 Hz state delivery; measure before optimizing. Background tabs never advance the game clock. Clients interpolate visuals without deciding movement/damage.

## Rooms and seats

A room has an opaque ID, map/protocol versions, bounded connections, configured active seats, host permissions, phase, and one simulation. Invitations locate rooms, not identities. Guests get server-issued session/resume credentials; never log these secrets.

Stable seat IDs own gold/towers; framework connection IDs never own assets. One connection controls at most one seat or spectates. One seat has at most one controller.

| Seat state | Admission rule                                     |
| ---------- | -------------------------------------------------- |
| Available  | Claim atomically; preserve existing towers/economy |
| Occupied   | One connected controller; other claims fail        |
| Reserved   | Disconnected controller may resume for 60 seconds  |

Explicit release opens the seat immediately. Timeout releases control without resetting assets. Resume credentials cannot displace a later controller; use server-validated ownership generations or equivalent revocation. Test simultaneous claims and reconnect-versus-takeover races.

The lobby defaults the first player to downstream seat 0. Select active capacity before match start, then freeze it. Mid-match arrivals spectate or take vacant active seats. Never reassign zones on disconnect.

## Lifecycle

New and returning clients receive complete current state before interacting. Late joining requires no combat-history replay. Spectators cannot mutate gameplay.

Host configures lobby/starts match. Any active controller may start the first wave; subsequent waves start automatically after the simulation's ten-second intermission. Transfer host permissions on departure; host status grants no authority over simulation outcomes.

Stage 2.1 now replaces manual later-wave requests with a ten-second authoritative intermission and automatic advancement. [Run progression](run-progression.md) defines seat-owned offers/items/variant paths, stable IDs, validated one-time selections, random timeout choices, stale-controller rejection, and reconnect without rerolls or a new timer. An offer remains selectable during the following wave; unresolved choices are selected randomly when that wave ends. Starting the next wave does not resolve the offer. The no-controller pause rule freezes both clocks. Choosing a reward does not advance or restart either clock.

With another controller present, disconnected seats keep fighting/earning rewards. With no connected seat controllers, pause immediately; spectators alone do not keep combat running. Resume when a controller returns. Retain empty rooms for an initial configurable 10 minutes, then expire; also bound finished-room retention.

Simulation phases: lobby, betweenWaves, wave, victory, defeat. A separate pause flag records lack of controllers. Simulation owns transitions; room owns admission and the no-controller pause condition.

## Commands and state

Commands: claimSeat, releaseSeat, placeTower, sellTower, startMatch, startWave, chooseReward, equipItem, resetMatch. Protocol version 7 requires clients to refresh.

`chooseReward` carries only an offer ID, an offered choice ID, and an optional tower ID. Its exact payload shape and bounded identifiers are validated before dispatch; an explicitly undefined/null target, forged ownership, seed, deadline, or bonus field is rejected. The adapter derives the acting seat from its connected controller and delegates phase, offer, eligibility, path lock, item slot and target rules to GameSimulation. Successful and rejected selections use the same per-session command replay protection as building.

Choosing an item without a target creates a unique stored item instance. `equipItem` carries that stored instance ID and one tower ID; strict shape/identifier validation and current-seat authorization happen before simulation eligibility checks. Building never equips storage automatically. Selling returns the same instance to its seat's storage; destruction loses it. Equipping consumes one stored instance into one compatible, empty, own-seat tower slot. Replays, foreign targets, occupied/incompatible slots and forged item definitions cannot consume or duplicate stored items.

Each room supplies a fresh noncryptographic unsigned 32-bit reward seed, unless test configuration supplies one. Complete snapshots carry the seed, per-seat progression, unresolved offers and their expiry wave, item storage, current tower variants/items/instance IDs and remaining fixed intermission ticks. Resume, late join and takeover receive that stored state rather than generating a new offer. Reward randomness is not an authentication mechanism.

Ability evolutions add authoritative seat-owned `builtTypes` history, path prerequisites, derived ability stats and active enemy/ground effects to complete snapshots. Successful own builds establish history; selling does not erase it. A different seat's builds cannot satisfy a prerequisite. Rematch clears history with the rest of progression. These remain simulation rules: clients cannot send history, path, ability, rarity or stat values through strict command payloads.

Gameplay requests carry protocol version/unique command ID. Validate shape/size, session, current control, phase, coordinates, terrain, occupancy, funds, and ownership. Deduplicate per session so retries cannot charge twice. Return accepted or a useful rejection code.

Execute room operations serially. Validate against current state, not previews. Complete blockage remains legal; simulation triggers breach attacks. Replicate seats, towers, enemies, health, gold, wave, lives, and phase. A current snapshot reconstructs essential state; transient presentation events never carry the only damage/ownership record.

## External play and Discord

Use HTTPS/WSS outside localhost. Validate origins/admission/input. Bound rooms, connections, messages, request rates, entities, and queued work. Log lifecycle/rejection categories without credentials. Measure tick time/bandwidth before scaling.

Discord later adds verified platform identity and authorized Activity-instance-to-room mapping. Client-supplied Discord IDs/instance IDs are not admission proof. Keep credentials server-side and verify the documented SDK/auth flow during implementation. Same game/server, separate launch/identity adapter.

## Current features and next tasks

Implemented one Colyseus server, private invite-only rooms, guest sessions, per-tab resume credentials, atomic seat control, 60-second reservations, explicit release/leave, takeover, host transfer, capacity selection, runtime input validation, command deduplication, and bounded room retention. See apps/server/src/model.ts and server.ts.

The room now steps simulation at 20 Hz, broadcasts combat and intermission snapshots at 10 Hz, and also sends snapshots on commands/lifecycle changes and every 500 ms for terminal transitions/reservations. This uses room messages rather than Schema replication. Reconnect opens a new connection with our server-issued credential; native SDK retries are disabled to avoid competing recovery paths. No-controller pause skips steps entirely, with no accumulated catch-up. Host authority follows a connected seated player if the host becomes a spectator, preventing start/rematch deadlocks.

Seats preserve towers/gold; selling refunds 75%. Bounds: 12 concurrent connections, 32 rooms, 128 retained guest sessions per room. Up to 4096 unique commands per guest session are retained without eviction so old IDs cannot become executable again; reaching the cap requires leaving/rejoining. Rooms without seat controllers expire after ten minutes.

Kill income is server-owned: final-hit tower seat gets the monster bounty immediately, and enabled seats still get the wave-completion bonus. Gold already travels in seat snapshots, so this needs no new client command or protocol version. Disconnected seats keep earning from their towers while another controller keeps combat active; resume/takeover inherit those funds. Replaying a command cannot repeat a kill or payment.

Verified model tests, real WebSocket integration (including simultaneous claims and reservation-expiry takeover), and three independent browser contexts. Refresh, release, inherited assets, and shared building passed through both the dev proxy and built same-origin server. External networks have not been tested.

- Complete: pinned compatible server/client packages and proved rooms/reconnect/takeover.
- Complete: shared command contracts with runtime validation and per-tab guest identity documentation.
- Complete: simulation adapter, version-3 gameplay snapshots, seated-host start/rematch, any-controller wave start, frozen capacity, paused combat, and late-join reconstruction. Typed placement requires a known towerType; missing/unknown types, forged prices/stats, and old protocol versions are rejected. Only the server charges prices and derives stats. Snapshots include tower type/current stats/source and enemy slow state. Resume and takeover preserve mixed defenses exactly; replay cannot charge twice. Refresh older clients.
- Complete stage 2.1 adapter: strict authorized reward/storage commands, version-6 complete progression snapshots, fresh room seeds, 10 Hz intermission updates, and frozen no-controller clocks. Eleven focused model tests cover replay/stale/late/foreign-seat/forged selections, exact remaining-time resume/takeover, active-wave choices and expiry, item storage/targeting, sale/re-equip identity and stats, incompatible/occupied slots, path preservation, and rematch reset. A second real WebSocket scenario verifies countdown delivery, paused clock, reconnect, takeover, offer retention into combat and random selection at wave completion. These are local checks, not an external multiplayer playtest; current exact check results are recorded in the session log.
- Milestone 3: deploy/test separate networks and real disconnects.
- Milestone 5: Discord adapter/proxy mappings.

## Ability evolution iteration — 2026-12-26

Implemented: protocol-7 snapshots carry simulation-owned build history, evolution abilities and active effects through the existing adapter; no new gameplay commands or transport rules are needed. Focused command checks now reject forged build history, selected paths and ability values. The prerequisite fixture builds and sells a Wind chime before choosing Rapid Fire. A two-seat check verifies that a foreign chime or rejected placement cannot unlock the path, successful own build history survives selling and controller takeover, and only the new controller can consume the inherited reward. Rematch clears build history with paths/cards/storage.

Verified: `npx tsx --test apps/server/test/progression.test.ts` passed 13/13 checks (640 ms reported test duration). This includes existing item identity/storage, command replay, pause/resume and offer expiry coverage. Full WebSocket suites and real-time complete matches were intentionally not rerun for this iteration. Visual ability behavior and balance remain the systems/client workstreams' checks; remote-network validation remains milestone 3.

## Acceptance

No duplicate seat owners. Spectators/stale controllers cannot build. Release/timeout takeover preserves exact assets. Refresh resumes reserved control. Late join gets current board. Repeated commands do not repeat costs/rewards. Host departure does not stop remaining players. All-controller departure pauses, then expires abandoned rooms.

Official references checked by coordinator 2026-12-26: [Colyseus docs](https://docs.colyseus.io/), [ws alternative](https://github.com/websockets/ws), [Discord networking](https://docs.discord.com/developers/activities/development-guides/networking). Compatible package versions are pinned in package.json/package-lock.json; verify API changes before upgrades.


## Fixed scheduling and six-client baseline - 2026-12-27

The overseer's load probe exposed roughly 16 simulation callbacks/second on Windows with the old interval. The installed Colyseus fixed-timestep API now advances at 20Hz, capped at five catch-up steps after a hitch before dropping further backlog; model pause consumes scheduler time without advancing gameplay. Removed duplicate wave/intermission broadcasts from the 500ms lifecycle loop. Deployment checks passed 5/5, and the targeted pause/resume subset passed 3/3 after this change. Final dense-room load (six SDK clients, 48 towers, 120 creatures) measured 201 steps in 10.007 seconds, p95 step time 0.304ms, and 2.73MiB/s aggregate loopback TCP outbound. The server and clients shared one process; this is neither a hosting guarantee nor a full-match bandwidth forecast. Saved report and implications live in deploy/load-baseline.json and deploy/hosting-options.md.

## Paid-level command and state replication - 2026-12-27

Protocol 13 adds level/upgradeGold to towers and strict upgradeTower(towerId) parsing. Existing controller authorization/deduplication routes to GameSimulation; spectators, forged costs/stats and foreign ownership reject. Field deltas include the new fields. Three new server checks cover shape/permissions, replay-once spending, funds, resume/takeover and real SDK stream reconstruction. Seven combined server/codec/stream checks passed in 2.043 seconds. The local balance tool reuses strict command parsing on a separate loopback endpoint with origin/Host/size/generation restrictions; no production debug route added.

## Competitive roster and protocol14 - 2026-12-27

Simulation owns competitive rules. LobbyModel passes occupied/reserved seatIDs on start and consults simulation isSeatActive for no-controller pause, so an eliminated connected player cannot keep disconnected survivors running. Lane labels come from competitive map mode. Existing permissions/dedup/reservation/takeover stay in transport. Protocol14 carries mode/seatLives/winnerSeatIds through root-field deltas and map summaries expose mode. Two focused competitive model checks and codec reconstruction pass, including inactive-slot mutation denial, roster preservation, inherited assets and pause/resume. No public hosting or durable persistence added.

## Reward rerolls - 2026-12-28

Protocol15 adds strict rerollReward payload with only type+boundedofferId. Existing seat-controller routing delegates all budget/eligibility/deadline logic to simulation; clients cannot forge remainingcount/choices/seat. Three focused server checks pass: strictpayload and spectator/foreign/stale denial, replay-once spending, one shared3use card/boss budget, rematchreset, refresh/takeover and JSON patch reconstruction of newbudget/replacementoffer. Existing progression root deltas carry the field; no extra per-entity codec change required.

## Village Wars command adapter and replication - 2026-12-28

Implemented protocol 16 sendMonster parsing with exactly type and a known monsterType; client source, target, cost, income, health, speed and stats fields reject. Existing current-controller authorization and session replay protection route the derived seat ID to GameSimulation. Village Wars uses Lane labels. Simulation retains all target, roster, income, cooldown, reward, elimination and phase rules; the transport continues passing occupied/reserved start seats and consulting isSeatActive for pause.

Verified: npx tsx --test apps/server/test/village-wars.test.ts tests/unit/village-stream.test.ts passed 7/7 in 1.818 seconds. Coverage includes malicious payloads/current protocol; spectators, inactive/eliminated seats, wrong mode/phase, funds, normal/boss cooldown; replay-once charge/income; reserved roster admission; disconnected sender kill credit/reward deadline; exact income/cooldown/reward inheritance on resume and released-seat takeover; no-alive-controller pause. Real SDK check uses two controllers plus a late spectator and reconstructs source attribution, lane goal, gold and income from the stream. Dedicated JSON-wire codec fixture covers income clocks, boss cooldown, pending rewards, tick deadlines, sender field changes, relay goal changes, late full state and reset.

Additional bounded regression: npx tsx --test apps/server/test/model.test.ts apps/server/test/competitive.test.ts passed 12/14 in 0.230 seconds; both competitive checks passed. The two failures are the historical selected-player-scaling timing fixtures at model.test.ts lines 240 and 302, already recorded in session-log.md under the 2026-12-28 balance pass: they expect old two-seat wave completion timing/counts. They remain unchanged. No full match, external-network test or deployment performed. Next: integrated client/system build and bounded browser acceptance by overseer.


## Protocol17 upgrade intentions - 2026-12-30

Strict upgradeMonsters(type only) and upgradeTowerType(type,towerType,level2..20) parsing reject client cost/income/seat/stats and unsupported Walls/types/levels. LobbyModel only derives the controlled seat and routes actions to simulation; existing session deduplication remains. Sent enemy monsterLevel is allowlisted in entity deltas; existing progression and Village roots carry level/minimum/cooldown/spoils state. Four new model/codec checks cover shape, spectator rejection, exact once-only payment, affordability, old/new send levels, reset cooldown patches, resume and takeover. Existing real-SDK Village/recovery/stream checks passed in the57-case integration batch. No durable storage or publication.


## Wall conversion intent - 2026-12-30

Protocol18 adds only convertWalls(towerType); parser rejects Wall/unknown targets and client prices/refunds/levels/seat IDs/tower lists/stats. Existing controlled-seat authorization and deduplication route to simulation. Three focused model/codec cases cover spectator and foreign-seat isolation, one-time spending, replay after building a fresh Wall batch, new-command second destination, type/level/stat patches, resume/takeover and insufficient-funds atomicity. Existing tower entity type field already carries conversions; no extra replicated field or transport game rule added.


## Village card quota replication - 2026-12-30

Protocol19 exposes current-level cardRewards entries for every send type and removes aggregate cardProgress. Existing Village root replacement handles the nested state; no extra command/client-supplied progress or transport game rules added. New quota model/codec case proves earned/per-type state patches, reserve/resume/takeover persistence, unchanged offer/deadline after20additional cheap kills, and fresh current-level entries after monster upgrade. Existing strict permissions and actualSDK Village checks pass in the27-case focused batch.
## Frozen-roster seat admission - 2026-12-30

LobbyModel rejects post-start claims of simulation-inactive lanes with INACTIVE_LANE and an actionable message. This closes ownership without gameplay; simulation retains roster authority. Reserved starting lanes, reconnect, active-lane takeover and pre-start race behavior remain. New lane-admission tests cover both lane modes and rematch admission. Existing Competitive/Village assertions updated to expect rejection. Focused11-case server batch passes, including real SDK Village coverage. No protocol change.
