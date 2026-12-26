# Networking and multiplayer

Owner: networking workstream. Status: milestone 1 implemented and verified locally.

## Goals and stack

Prove joining, spectating, reconnecting, and taking over seats before expanding content. Recommend TypeScript/Node.js/Colyseus for rooms, synchronization, and connection lifecycle, using WebSocket transport. Raw `ws` is a fallback only for a concrete blocker found in milestone 1; it requires us to own replication/lifecycle. Do not build both.

One process hosts independent in-memory rooms. Server restart ends matches initially. Simulation owns navigation/combat/economy; room adapters own admission/control/commands. Client displays state and sends intentions. Discord stays in a later platform adapter.

Initial targets: fixed 20 Hz simulation, approximately 10 Hz state delivery; measure before optimizing. Background tabs never advance the game clock. Clients interpolate visuals without deciding movement/damage.

## Rooms and seats

A room has an opaque ID, map/protocol versions, bounded connections, configured active seats, host permissions, phase, and one simulation. Invitations locate rooms, not identities. Guests get server-issued session/resume credentials; never log these secrets.

Stable seat IDs own gold/towers; framework connection IDs never own assets. One connection controls at most one seat or spectates. One seat has at most one controller.

| Seat state | Admission rule |
| --- | --- |
| Available | Claim atomically; preserve existing towers/economy |
| Occupied | One connected controller; other claims fail |
| Reserved | Disconnected controller may resume for 60 seconds |

Explicit release opens the seat immediately. Timeout releases control without resetting assets. Resume credentials cannot displace a later controller; use server-validated ownership generations or equivalent revocation. Test simultaneous claims and reconnect-versus-takeover races.

The lobby defaults the first player to downstream seat 0. Select active capacity before match start, then freeze it. Mid-match arrivals spectate or take vacant active seats. Never reassign zones on disconnect.

## Lifecycle

New and returning clients receive complete current state before interacting. Late joining requires no combat-history replay. Spectators cannot mutate gameplay.

Host configures lobby/starts match. Any active controller may request a later wave when simulation permits it. Transfer host permissions on departure; host status grants no authority over simulation outcomes.

With another controller present, disconnected seats keep fighting/earning rewards. With no connected seat controllers, pause immediately; spectators alone do not keep combat running. Resume when a controller returns. Retain empty rooms for an initial configurable 10 minutes, then expire; also bound finished-room retention.

Simulation phases: lobby, betweenWaves, wave, victory, defeat. A separate pause flag records lack of controllers. Simulation owns transitions; room owns admission and the no-controller pause condition.

## Commands and state

Initial commands: claimSeat, releaseSeat, placeTower, sellTower, startMatch, startWave, resetMatch. Add upgrade only when implemented.

Gameplay requests carry protocol version/unique command ID. Validate shape/size, session, current control, phase, coordinates, terrain, occupancy, funds, and ownership. Deduplicate per session so retries cannot charge twice. Return accepted or a useful rejection code.

Execute room operations serially. Validate against current state, not previews. Complete blockage remains legal; simulation triggers breach attacks. Replicate seats, towers, enemies, health, gold, wave, lives, and phase. A current snapshot reconstructs essential state; transient presentation events never carry the only damage/ownership record.

## External play and Discord

Use HTTPS/WSS outside localhost. Validate origins/admission/input. Bound rooms, connections, messages, request rates, entities, and queued work. Log lifecycle/rejection categories without credentials. Measure tick time/bandwidth before scaling.

Discord later adds verified platform identity and authorized Activity-instance-to-room mapping. Client-supplied Discord IDs/instance IDs are not admission proof. Keep credentials server-side and verify the documented SDK/auth flow during implementation. Same game/server, separate launch/identity adapter.

## Current features and next tasks

Implemented one Colyseus server, private invite-only rooms, guest sessions, per-tab resume credentials, atomic seat control, 60-second reservations, explicit release/leave, takeover, host transfer, capacity selection, runtime input validation, command deduplication, and bounded room retention. See apps/server/src/model.ts and server.ts.

The room sends complete snapshots on change and every 500 ms for reservation countdowns. The planned 20 Hz simulation/10 Hz gameplay delivery will arrive with combat. This milestone uses room messages rather than Schema replication. Reconnect opens a new connection with our server-issued resume credential; native SDK retries are disabled to avoid competing recovery paths.

Seats preserve towers/gold; selling refunds 75%. Bounds: 12 concurrent connections, 32 rooms, 128 retained guest sessions per room. Up to 4096 unique commands per guest session are retained without eviction so old IDs cannot become executable again; reaching the cap requires leaving/rejoining. Rooms without seat controllers expire after ten minutes.

Verified model tests, real WebSocket integration (including simultaneous claims and reservation-expiry takeover), and three independent browser contexts. Refresh, release, inherited assets, and shared building passed through both the dev proxy and built same-origin server. External networks have not been tested.

- Complete: pinned compatible server/client packages and proved rooms/reconnect/takeover.
- Complete: shared command contracts with runtime validation and per-tab guest identity documentation.
- Milestone 2: integrate simulation and authoritative combat snapshots.
- Milestone 3: deploy/test separate networks and real disconnects.
- Milestone 5: Discord adapter/proxy mappings.

## Acceptance

No duplicate seat owners. Spectators/stale controllers cannot build. Release/timeout takeover preserves exact assets. Refresh resumes reserved control. Late join gets current board. Repeated commands do not repeat costs/rewards. Host departure does not stop remaining players. All-controller departure pauses, then expires abandoned rooms.

Official references checked by coordinator 2026-12-26: [Colyseus docs](https://docs.colyseus.io/), [ws alternative](https://github.com/websockets/ws), [Discord networking](https://docs.discord.com/developers/activities/development-guides/networking). Compatible package versions are pinned in package.json/package-lock.json; verify API changes before upgrades.
