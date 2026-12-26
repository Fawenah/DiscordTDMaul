# Decisions and open questions

Recorded 2026-12-26. Browser-first delivery is user confirmed. Grid, stack, seat ownership, first map, and procedural presentation defaults are now implemented in milestone 1; combat/content defaults remain planned.

| Topic | Baseline | Reason |
| --- | --- | --- |
| Delivery | Browser first, then Discord Activity | User confirmed; prove multiplayer before embedded launch setup |
| Grid | Square, four-direction movement, 1x1 towers | Clear mazes, simple editing, no diagonal ambiguity |
| Presentation | Real 3D, fixed orthographic isometric camera | Visual direction with deterministic placement |
| Stack | TypeScript, Node.js, Colyseus, Vite, Three.js | Shared contracts, room lifecycle, state replication, browser 3D |
| First map | Two serial build zones, one spawn, one goal | Every route crosses the downstream zone |
| Solo | Seat 0 nearest the goal | Every creep crosses the player's zone |
| Objective | Shared lives; one life per escaped enemy | Simple first rule; village health can be a later mode |
| Blockades | Legal; enemies breach towers | Required by brief; permanent walls remain indestructible |
| Ownership | Seat owns gold/towers; connection controls seat | Replacements inherit defenses without resets |
| Content | One walker, one ranged tower, three short waves | Prove connected gameplay before abilities/bosses |
| Maps | Versioned JSON/shared validator, then browser editor | New layouts become data instead of code forks |
| Persistence | In-memory matches initially | Server restart ends matches; durable saves later |
| Art | Original procedural meshes first | Playable prototype without detailed-asset dependencies |

Colyseus was in the old attempt. Selecting it again means a fresh implementation with one server and a testable simulation boundary. The old setup does not establish that the library caused the problems. Validate it in a bounded room/reconnect spike; do not build competing stacks in parallel.

## Questions for early tests

These do not block milestone 1; defaults may change with evidence.

- Do serial zones feel cooperative, or should later maps branch into a shared final zone?
- How many simultaneous players are desired beyond the two-seat prototype? The nine-player reference is not a first-release capacity promise.
- Should mid-match joining enable more zones? Default: active capacity freezes at match start; arrivals spectate or take over vacant active seats. Changing capacity starts with a new match.
- Is a 60-second disconnected-seat reservation comfortable? Explicit leaving releases immediately.
- Should kills pay gold? Default: equal wave-completion rewards per active seat, avoiding last-hit competition.
- Camera movement? Default: fixed angle, zoom/pan/reset when needed, no rotation.
- Device scope? Desktop browser/mouse first; touch and Discord mobile require later tests.
- Rematch? Default: explicit reset keeps the room but resets all seat assets.

## Later design space

Add faster enemies, regeneration, flying, mixed waves, then a boss every fifth wave. Introduce abilities in isolated waves before mixing them. Tower variety and upgrades follow stable pathing/takeover/combat.

Use original assets and setting. The supplied minimap informs structure without requiring an exact map copy. No music is planned for the MVP.
