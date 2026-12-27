# Decisions and open questions

Recorded 2026-12-26. Browser-first delivery is user confirmed. Implemented: grid, stack, seats, first map, presentation, shared lives, four tower types, eleven waves including two bosses, cards, automatic intermissions, items, ability evolution chains and path planning, breach behavior, and rematch. Further content and delivery defaults remain planned.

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
| Content | Five ground creature types, bosses at waves 5/10/15, four upgradeable towers plus a 5-gold Wall, fifteen waves, cards/items/ability evolutions | Three themed acts introduce fast, armored, regenerating and slow-resistant packs; two earlier boss rewards build toward the final boss |
| Card previews (2026-12-27) | Footer lists matching built own tower types and before/after seat-level values | Show short stat labels and caps, explicitly before items/auras; keep reward decisions quick to read |
| Maps | Versioned JSON/shared validator, registered server catalog and creation picker, then browser editor | Camps select a validated layout by ID; guests inherit it |
| Expanded maps (2026-12-27) | Map-defined capacities up to nine seats; Fork supports 1-6 | Active seats are a prefix starting at downstream seat 0; remaining zones stay walkable and unbuildable |
| Multiple entrances (2026-12-27) | Rotate the existing wave population across all spawns, including a single boss | Avoid multiplying encounter size with entrance count; each creature keeps its spawn's assigned goal, navigation caches per goal and resets on occupancy changes |
| Persistence | In-memory matches initially | Server restart ends matches; durable saves later |
| Art | Original procedural meshes first | Playable prototype without detailed-asset dependencies |

Colyseus was in the old attempt. Selecting it again means a fresh implementation with one server and a testable simulation boundary. The old setup does not establish that the library caused the problems. Validate it in a bounded room/reconnect spike; do not build competing stacks in parallel.

## Questions for early tests

2026-12-27 rendering decision: first density optimization targets measured rendering overhead. Merge opaque, static terrain by equivalent material; instance original creature model parts with shared geometry/material buckets; keep health/status overlays and interpolation; coalesce snapshot/resize/pointer rendering into at most one draw per animation callback. Do not equate fewer draw calls with better frame rate: the retained batching-only trial regressed until duplicate render submissions were removed. Stress fixtures use the real simulation and a server-owned configured-wave ceiling of 600 ordinary creatures plus an optional boss, without changing shipped wave populations or accepting client wave definitions. Local software/native reports are checkpoints, not supported-device capacity claims.

2026-12-27 transport decision: protocol 12 uses room-message full states on explicit sync and sequenced field deltas thereafter. The server encodes one shared update per room; sockets receive changes only after synchronization. Enemies, towers and ground effects use ID-based add/change/remove deltas with ordering preserved; other snapshot fields replace only when changed. Immutable map and bundled catalogue data are not repeatedly sent during combat. Client reconstruction keeps the renderer and authoritative simulation separate. A missing base causes a bounded full-sync request rather than applying a partial unknown state. Reconnect and mid-wave joins always receive a complete baseline; this is transport optimization, not durable persistence or changed gameplay.

These do not block milestone 1; defaults may change with evidence.

- Do serial zones feel cooperative, or should later maps branch into a shared final zone?
- How many simultaneous players are desired beyond the two-seat prototype? The nine-player reference is not a first-release capacity promise.
- Should mid-match joining enable more zones? Default: active capacity freezes at match start; arrivals spectate or take over vacant active seats. Changing capacity starts with a new match.
- Is a 60-second disconnected-seat reservation comfortable? Explicit leaving releases immediately.
- Kill economy (user confirmed): final-hit tower's seat receives the creature bounty immediately (default 2 gold). Every active seat also receives the existing 20-gold bonus on wave completion. Seats retain income through disconnect/takeover. Leaks pay nothing; each killed creature pays once.
- Camera movement? Default: fixed angle, zoom/pan/reset when needed, no rotation.
- Device scope? Desktop browser/mouse first; touch and Discord mobile require later tests.
- Rematch? Default: explicit reset keeps the room but resets all seat assets.

## Later design space

The user's [run progression feature](run-progression.md) is implemented as gameplay stage 2.1: watchtower, stone lobber, dew bell and wind chime; seat-owned three-card upgrades; seeded boss item/evolution choices; and shared ten-second automatic-wave breaks. Initial preparation and the first wave start remain untimed. Later waves cannot be sent early. Reward offers remain selectable through the following wave and resolve randomly at its end if unchosen. No-controller pause freezes combat and intermissions.

Boss waves replace ordinary drafts with three random choices, including an item and an eligible evolution when available. Each tower type has two branches: choosing one excludes both future offers for that type in this run and affects only that seat's existing/future towers. Future higher-tier definitions can require prior variant IDs; no higher tiers are present yet. Scoped rewards require currently built own compatible towers; four all-role generic cards and three universal items guarantee usable fallback pools. Selling/destruction removes newly unusable choices without rerolling eligible ones.

Items have one slot per tower and default to manual seat storage. Unique item instances can be assigned from storage to compatible own empty slots. Selling an equipped tower returns its item to storage; destruction loses it. There is no direct detach or tower-to-tower transfer. New builds never auto-equip stored items. Explicit invalid targets are rejected without consuming anything. Randomly selected deadline items go to storage. Waves 6 and 11 exercise the boss rewards. Rematch clears progression; takeover inherits it. Values and timing need real-player testing.

Ordinary cards have common/uncommon/rare/epic tiers at weights 60/25/12/3. Drafts contain three different base effects. Generic options are range, shared lives, immediate gold and wave income; damage and attack speed require own attack towers. Repeatable per-kill cards are removed. A unique legendary +1% BASE kill-bounty card has an independent 0.1% chance per eligible ordinary draft, once per run. Fractional income accumulates as centigold. Bounty banner rewards only its equipped tower's kills; universal item fallbacks give range or wave income. Tower-health/repair rewards stay removed: a blocking 100-health tower dies after two 50-damage hits at half-second intervals.

Evolutions grant abilities rather than generic stat upgrades. Rapid Fire needs historical own Wind Chime construction; Fire Bell unlocks Ember Watchtower/Cinder Lobber, and Ice Bell unlocks Frost Lobber. Fire/ice bells retain slow, and both evolved chimes retain speed aura. Wind branches add strongest own damage or kill-income auras; income counts current live own towers, not historical build/sell operations. Cross-tower prerequisites and history belong to the seat, persist after sale/takeover and reset on rematch. Eleven default waves with bosses at 5/10 make a prerequisite path and its dependent path reachable in one run. The collapsible path view shows requirements, availability, selections and locks. Full mechanics are in [run progression](run-progression.md).

Browser inventory uses visible item buttons followed by a click on a compatible own empty-slot tower, with Escape/Cancel and keyboard support. No coordinate dropdowns. Tower selection buttons display card/path-aware current build attributes; items and local aura effects appear on individual tower inspection.

User-confirmed iteration policy: run focused checks and short deterministic scenarios for routine work; do not replay all simulations or full real-time matches for every change. Isolated local card/boss/breach checkpoints recreate state through ordinary commands, avoiding production debug payloads or durable-save complexity. Broader regression remains available when failures or release readiness warrant it.

Additional enemy abilities, regeneration, flying, mixed waves, further bosses and content remain later work. Introduce abilities in isolated waves before mixing them.

Use original assets and setting. The supplied minimap informs structure without requiring an exact map copy. No music is planned for the MVP.

2026-12-27: Walls only block movement, cost 5 (refund 3), retain standard fragile 100 health and have no upgrades or item slots. Overhead hourglass/flame/snowflake icons identify simultaneous slowed/burning/frozen monsters; text counts share the same source logic, including ground fire and Fire Bell areas. Rendering stays client-side; combat and placement stay authoritative.

## Individual paid levels and local diagnostics - 2026-12-27

Paid upgrades target one owned tower rather than its seat/type. Start level 1; ceiling 20; next price ceil(buildPrice * 1.6^(level-1)). Attack damage/fire power is 1 + .2*(level-1), applied after existing modifiers without consuming card-cap headroom. Dew gains .15 range and .01 slow per level; Chime gains .15 range and .01 speed aura, retaining existing caps. Reject a purchase with no effective improvement. Walls cannot upgrade; no health, repair or occupancy changes. Refund floor(.75*(buildPrice+upgradeGoldSpent)); new builds start level 1. Levels/spending inherit with the seat, survive evolution and reset on rematch. Prices/benefits are initial tuning values. Protocol 13 carries level/spending and strict upgradeTower action; no client-supplied price/stats accepted.

Balance experiments use a separate loopback-only Vite/Node tool and the real GameSimulation, with optional bounded diagnostics excluded from multiplayer snapshots. Presets start at selected wave definitions with fresh progression, 1000 test gold before example defenses, deterministic seed and paused time. They do not reconstruct an earned run. Reset discards custom changes; JSON export is diagnostic, not a durable save or guaranteed replay. Effective damage excludes armor/overkill; lasting effects retain their source attribution. Actual income and combat ticks are measured; support uptime/maze benefit are future metrics. No production debug route or account is added. See balance-workbench.md.

## Selected-player wave scaling - 2026-12-27

User-confirmed difficulty rule supersedes earlier fixed-total population notes: base wave count and each mixed-species count are per selected player. Multiply by configured camp capacity, never occupied seats, connected controllers or entrances. Boss count stays one and its health multiplies by the same count, alongside existing species health modifiers. Ordinary health, spawn interval, bounty, boss leak damage and per-seat completion bonus are unchanged. This deliberately permits a solo controller to play a multiplayer-sized challenge. The existing pre-match capacity control updates previews; startMatch locks capacity, and rematch retains it unless changed again in the lobby.

GameSimulation caches scaled definitions from immutable base options during initialization/capacity changes, preventing repeated scaling on reset. Wave briefing and remaining-spawn counts use those definitions. No transport/schema change is needed: activeSeatCount already denotes configured capacity. The 600-creature configuration ceiling is per player; runtime totals are bounded by map-supported capacity. Fixed-density tooling divides input counts by its six selected players to preserve historical120/300/600 totals and48-tower layouts.
