# Art and client

Owner: client/art workstream. Status: planned; no replacement client implemented.

## Goals and direction

Make paths, legal building cells, enemies, and ownership readable. Deliver real 3D through a fixed isometric view with an original warm woodland setting. Make connected gameplay work with procedural geometry before detailed assets.

Recommend Three.js/orthographic camera at one fixed angle. Auto-frame the map; add zoom/pan/reset as needed. No initial rotation. Renderer maps logical cells to world positions and raycasts input back to cells; screen coordinates never determine rules.

Warm cream, moss green, muted teal, terracotta; rounded timber/stone towers; pennants; small settlements; ancient overgrown infrastructure. Film/game references guide atmosphere and scale; forms/locations remain original.

Initial meshes: tile slabs, short walls, cylinder/cone towers, simple creatures, trees outside lanes, village goal. Gentle lighting and restrained effects must preserve cell readability. No external assets, detailed animation system, or paid tools required.

Walls, ground, build zones, restricted approaches need distinct surfaces. Ownership uses labels/emblems plus colors. Spawn/goal markers stay visible above board. Decoration never conceals legal cells or paths.

## Interaction and HUD

DOM panels provide readable text, keyboard focus, and controls. Show room link, connection, seats/spectating, shared lives, wave/phase, current seat gold, build/sell/cancel, allowed wave controls. Selected towers show owner/health/range.

Placement preview shows footprint, legal status, and a short reason. After submission show pending feedback until server accepts/rejects. Previews never create authoritative towers or deduct money.

Seat panel shows available/reserved/occupied, occupant, zone, existing assets. Explain takeover inherits defenses/funds. Handle stale claims via server outcomes. Distinguish reconnecting controllers from intentional spectators.

Mouse selects tools/cells; Escape cancels. Avoid hover-only essential information. Visible focus, contrast, scalable text, labels beyond color, reduced decorative motion. Desktop browser first; touch and Discord mobile need separate tests.

## Editor and stages

Editor reuses board with terrain/zone painting, markers, erase, undo/redo, validation overlays, route preview, JSON import/export. Systems owns schema/validation; client owns interaction. Build after gameplay.

1. Milestone 1: readable board, join/seat/spectator UI, connection/takeover feedback; independent clients see identical ownership/test placements.
2. Milestone 2: enemy interpolation, combat/health/leaks/waves, placement errors; finish short solo/group match.
3. Milestone 4: create/save/reload/validate/play second map.
4. Milestones 5–6: embedded sizing and original models/lighting; preserve clarity.

## Current features and next tasks

None implemented; old client/assets removed.

- Agree cell/entity/seat state with systems/networking.
- Build read-only procedural board and DOM lobby in milestone 1.
- Test framing, cell picking, ownership, HUD at common desktop viewport sizes.
- Integrate authoritative interaction before detailed art.

Official references checked by coordinator 2026-12-26: [scene setup](https://threejs.org/manual/pages/creating-a-scene.html), [orthographic camera](https://threejs.org/docs/pages/OrthographicCamera.html). Orthographic projection keeps apparent object size constant across depth, useful for the grid.
