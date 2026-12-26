# Game systems and maps

Owner: systems/maps workstream. Status: milestone 1 map foundation implemented; combat not started.

## Goals and rules

Cooperative maze TD for solo or friends. Seats own towers/gold/zones; occupants may leave and be replaced. Server owns movement, building, targeting, damage, waves, rewards, and lives.

Square grid, four-direction ground movement, 1x1 towers. Integer [x,y] cells are independent of isometric rendering. Enemies have continuous edge progress for smooth movement and explicit overlap handling.

First map: two serial zones, one spawn, one village goal. Seat 0 downstream. Lobby capacity 1 enables seat 0; capacity 2 enables 0/1. Capacity freezes at match start. Inactive zones stay traversable/unbuildable. Every route must cross seat 0.

Each enemy reaching goal consumes one shared life and disappears exactly once. Lose at zero; win after final wave spawns and no enemies remain. Only explicit new match resets seat assets.

## Placement and economy

Validate control, phase, zone, ground type, occupancy, funds, and enemy overlap. Never build on spawn/goal/permanent walls. Reject placement overlapping a moving enemy's traversed edge/footprint as well as logical tile, so new towers cannot trap enemies inside meshes.

Complete blockage is legal. Selling/destruction clears occupancy and invalidates navigation immediately. Initial sell refund: 75% of purchase cost, rounded down.

Start with gold for four towers and a fixed equal wave-completion reward per enabled seat, including temporarily vacant seats. Pay rewards once; no kill gold initially. Numeric balance lives in configuration and changes through playtests.

## Navigation and breach

When open routes exist, use shortest walking paths. One goal/movement class permits a shared reverse breadth-first distance field. Rebuild on occupancy changes, not per enemy per tick.

For enemies without open routes, calculate a weighted breach route with towers traversable at high positive cost and permanent walls impassable. Use Dijkstra or equivalent. Approach the first blocking tower, stop adjacent, and attack. Keep target until destroyed or an open route appears. Towers keep firing while attacked.

Invalidate ordinary/breach data on every occupancy change. Remove destroyed towers once and resume walking when possible. Deterministic neighbor order/entity-ID tie breaks prevent unstable targets. Cache by goal/occupancy revision.

Every valid map has a route with towers ignored. Enemies never destroy permanent walls. If navigation fails despite that invariant, pause/report the defect rather than silently removing enemies or leaking lives.

## Combat and waves

One tower has range, interval, damage, health; one walker has health, speed, breach damage/interval. Target nearest eligible enemy, stable ID tie-break. Server resolves damage; initial projectile visuals may be cosmetic.

Three short waves vary count or health. Manual wave starts only after the previous wave ends. Room permissions choose who may request; simulation rejects invalid/duplicate transitions. Fixed-step updates enable headless tests independent of rendering.

Defer upgrades, flying, regeneration, mixed enemies, and bosses. Later introduce isolated abilities before mixed waves, then bosses every fifth wave.

## Map data contract

Versioned JSON is source of truth. Finalize these fields in milestone 1:

| Field | Meaning |
| --- | --- |
| schemaVersion, id, name | Format and stable identity |
| width, height, terrainRows | Rectangular cells; `.` ground, `#` wall |
| supportedPlayerCounts | Initially [1,2] |
| buildZones | seatId and explicit owned [x,y] ground cells |
| spawns | Unique marker ID, tile, assigned goalId |
| goals | Unique marker ID and tile |
| decorations | Optional presentation only; no navigation authority |

Origin [0,0] is top-left in editor/data view; x right, y down. Seats are contiguous downstream-first. Match config separately supplies lives, gold, tower stats, waves. Multiple marker entries are an extension point; first runtime/editor promises one spawn/goal only.

Hand-author one small map first, with non-buildable spawn/goal approaches. Choose dimensions while framing the board; the nine-player reference dictates neither dimensions nor exact terrain.

## Shared validation

Server/editor share one validator: schema version, bounded dimensions, rows/symbols, coordinates, unique IDs, spawn-goal references, nonoverlapping zones, contiguous seats, supported counts, and no buildable marker/wall cells. Bound file size and reject unsupported data before simulation.

Every spawn must reach assigned goal with towers ignored. Prove solo coverage by temporarily removing all seat-0 cells from the graph: no spawn may still reach goal. Together with normal reachability, this proves every route crosses that zone. Empty-map reachability alone does not establish solo coverage.

## Map creator

Build after connected gameplay. Reuse grid renderer/validator for ground/wall painting, zone painting, erase, spawn/goal tools, validation overlays, route preview, JSON import/export, undo/redo.

Acceptance: create a second valid map without changing simulation code, save/reload it, then play it. No public uploads, database, generator, or collaborative editing initially.

## Current features and next tasks

Implemented packages/simulation with a shared runtime validator, zone lookup, cardinal route search, and placement validation. maps/starter-glade.v1.json defines a 12x20 serial two-zone map. Validation proves every spawn route crosses the downstream zone, rejects malformed/oversized/overlapping data, and returns detached normalized data. Full tower blockage remains legal.

The server's transport-independent LobbyModel currently owns test tower placement, starting gold, and 75% sell refunds. Move gameplay economy/build rules into simulation with milestone 2. There are no enemies, movement/combat ticks, waves, lives, or breach attacks yet.

Verified six map/placement tests including cardinal routing, downstream ordering, solo-zone bypass rejection, invalid topology, and legal complete blockades. Server tests additionally cover shared economy and ownership across reconnect/takeover.

- Complete: schema, two-zone map, validator, solo coverage check.
- Milestone 2: movement/leaks, placement/economy, reroute, combat/breach, waves/win/loss/reset.
- Verify leak/reward once, rejected placement unchanged, no building over moving enemies, selling/destruction reopens routes, blocked enemies damage the correct tower.
- Integrate networking permissions/late-join snapshots; takeover preserves exact assets.
- Milestone 4: shared editor validation and second playable map.

Systems owns simulation/map rules and meaningful unit tests; networking owns control/sessions; client owns interaction/rendering. Agree shared changes with overseer before parallel edits.
