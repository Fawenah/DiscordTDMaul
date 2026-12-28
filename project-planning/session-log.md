# Session log

## 2026-12-26 — Reset and planning

Primary agent coordinated three focused reviews: networking, systems/maps, client/art. Delegates returned proposals; coordinator integrated Markdown and reconciled defaults. Completed planning session, not a runnable game milestone.

### Completed

- Inspected tracked files/manifests, available tools, and reference minimap.
- Removed old client, both server implementations, shared source, manifests/lockfiles, installed dependencies, old environment/example config, and obsolete dependency-update config.
- Preserved Git history and reference image. Did not read/print environment secrets.
- Replaced template README and ignore rules; added coordinator/workstream ownership instructions.
- Recorded user-confirmed browser-first, Discord-later delivery.
- Documented milestones, takeover/reconnect, solo routing, breach behavior, map/editor design, visuals, deferred questions.
- Checked official Colyseus, Discord networking, and Three.js documentation.

### Limitations

No package manifest, runnable replacement, public endpoint, or implemented multiplayer behavior yet. No runtime tests apply to this documentation baseline. Removed tracked files remain recoverable in Git history; local ignored dependencies/environment configuration were deleted during the authorized reset.

### Next target

Milestone 1: runnable browser room with two seats, spectators, replication, reconnect, takeover. Start contracts/Colyseus spike, then independent systems/network/client tasks. Finish with startup instructions and verified multi-client smoke test.

### Validation

Passed: removed-artifact assertions, preserved-reference assertion, eight Markdown files/seven local links checked, Git diff whitespace check, and explicit whitespace checks including new untracked Markdown. No gameplay/external-network success is claimed.

## 2026-12-26 — Milestone 1: multiplayer foundation

### Completed

- Established a pinned npm/TypeScript workspace with Colyseus 0.18 server/SDK, Three.js, Vite, `tsx`, and repeatable build/test/format commands.
- Primary agent coordinated focused systems, networking, and client proposals. Delegates had no file tools; the coordinator integrated, reconciled, and tested their work. All delivered features below were implemented in the shared repo.
- Added protocol/state contracts, one versioned 12x20 serial map, shared validation/zone lookup/route search, and legal-blockade placement rules.
- Added private rooms, server-issued guest/resume credentials, downstream solo seat, spectators, atomic claims, reservation expiry, reconnect, release/leave, takeover, host transfer, and capacity controls.
- Added server-owned tower placement/selling, seat gold, runtime input validation, replay protection, rate/size/capacity limits, and idle-room expiration.
- Built a procedural isometric board, warm DOM lobby, invitation links, seat status/countdowns, hover/build/sell controls, keyboard coordinate inputs, zoom/reset, and connection recovery.
- Added root dev orchestration and a built same-origin application served by Node. No external service, paid tool, publication, or account creation was needed.

### Verification

- `npm test`: 14 passing tests, including a real WebSocket integration test with simultaneous seat claims, duplicate requests, reservation/reconnect, expiry/takeover, and stale credential denial.
- `npm run build`: full TypeScript check and production browser build pass. Vite reports a non-blocking large renderer bundle warning; splitting/loading the renderer can be considered after gameplay.
- Independent Chrome contexts passed shared placement/spectating, refresh, takeover with exact assets, inherited selling, solo downstream selection, invalid placement, and leave/recreate against both dev and built-server routes.
- Three browser tests pass, including actual pointer picking/building on the 3D board. Visually inspected the multiplayer screenshot. Browser screenshots/test outputs are ignored under test-results/.
- `npm run format:check` and `git diff --check` pass. Local documentation links resolve.
- A malformed bypass test fixture was corrected after the graph validator correctly found that its supposed bypass still crossed the solo zone. The corrected fixture proves bypass rejection.
- A dev URL prefix mismatch was found by real-client tests and resolved with a Vite-only proxy rewrite; production uses same-origin root matchmaking/WebSockets.

### Limits and next target

Milestone 1 is a working multiplayer building camp, not a combat game. No enemies/waves/lives/breach attacks, match reset, editor, or Discord integration yet. Sessions are memory-only and local Chrome contexts do not establish physical-device LAN or public internet interoperability. Native SDK recovery is disabled in favor of one app-owned resume flow. Touch/pan/cancel and comprehensive viewport coverage remain deferred.

Next: milestone 2. Move placement/economy into the headless simulation, add fixed-step movement/leaks, rerouting and breach attacks, tower combat, three waves, lives, victory/defeat/reset, and authoritative gameplay snapshots. Preserve the proven seat lifecycle and startup workflow.

## 2026-12-26 — Milestone 2: playable defense

### Completed

- Overseer coordinated focused algorithm/correctness, simulation-test, and rendering reviews. Delegates returned proposals without filesystem tools; the primary agent implemented and verified the integrated changes.
- Moved placement, money, selling, navigation, combat, and match progression out of LobbyModel into the transport-independent GameSimulation.
- Added fixed 50 ms steps, cached reverse ordinary/breach distance fields, stable targeting, cardinal movement, legal blockades, adjacent tower attacks/destruction, and rerouting after occupancy changes.
- Protected both endpoints of moving enemies from building. Opening another route interrupts a breach; multiple attackers cannot remove/reward the same entity twice.
- Added one walking creature, one ranged tower, three progressively stronger manual waves, shared lives, one-life escapes, equal seat rewards, victory/defeat, and clean terminal rematch while retaining seats.
- Integrated version-2 snapshots, 20 Hz stepping/10 Hz combat delivery, frozen active capacity after start, seated-host start/rematch, controller wave starts, late joining, and no-controller pause without elapsed-time catch-up.
- Fixed host handoff on entering spectator mode, so connected seated players can still start or rematch.
- Added persistent creature meshes, bounded interpolation buffers, health bars, hover range, pooled shot/breach effects, reduced-motion handling, match HUD, pause/error notices, outcomes, and rematch controls. Idle maps avoid continuous rendering.

### Validation

- `npm test`: 28 passing tests, covering the previous room/map behavior plus combat, moving-edge placement, ordinary-route preference, breach/destruction/resume, alternate-route opening, leak/reward once, final-life defeat precedence, reset, controller pause, host spectating handoff, and complete default solo/two-seat win/loss.
- A real WebSocket integration check exercises active-wave late join, spectator rejection, disconnect pause, and resume with the same lives/wave in addition to seat races and stale-token denial.
- Five full browser scenarios passed in development; all six scenarios have now passed against the built application, including real-time three-wave solo victory with combat refresh/rematch, mid-wave inherited defenses, undefended defeat/rematch, and the original lobby/pointer checks. The two host-transfer-related browser scenarios were rerun after the handoff fix and passed.
- The initial defeat UI test incorrectly accepted the pre-command between-waves state. It now waits for the wave to start before checking completion; the corrected run passed in 35.5 seconds.
- `npm run build`, `npm run format:check`, and Git whitespace checks pass. The known non-blocking renderer bundle-size warning remains.
- Visually inspected the active-combat screenshot. Gameplay screenshots are ignored under test-results/.

### Playtest baseline

Solo can win from four affordable towers at (2,12), (2,14), (2,16), (4,17). A defended two-seat team can complete all waves; an undefended team loses. This establishes functional balance for a short test, not final difficulty tuning.

### Limits and next target

The playable MVP is still local and in-memory. No public host, physical-device network test, Discord integration, map editor, durable saves, abilities, bosses, upgrades, or new paid tools/assets. Creature movement conservatively snaps at turns to avoid interpolating through walls. Broad mobile/accessibility and load testing remain future work.

Next: milestone 3, remote-play packaging and a real separate-network session. Review HTTPS/WSS hosting, origin/proxy handling, room-expiry recovery, and performance measurements before selecting/publishing a host. Do not disturb the current local startup path.

## 2026-12-26 — Planned run progression and tower variety

Requested scope: update the feature plan, not implement gameplay in this turn.

- Added run-progression.md for seat-owned three-card upgrades after ordinary waves, random boss items on individual own towers, and a shared five-second choice/automatic-wave window.
- Proposed a four-tower test roster: direct attack, splash attack, slow effect, and same-seat attack-rate aura, with distinct provisional prices.
- Defined run-only permanence, exact takeover ownership, timeout defaults, pending items, item slots/loss rules, seeded offers, stacking/caps, no-controller pause, and deadline/selection races. Recommendations are labeled separately from the requested direction.
- Added planned gameplay stage 2.1 before remote playtesting, split into runnable tower-role, card/timing, boss-item, and feel-testing slices. A six-wave prototype exercises the wave-5 item in wave 6.
- Updated roadmap, decisions, systems, networking, client, and README links. Current three-wave manual-start gameplay and all runtime files are unchanged by this planning update.

Validation: documentation links and Git whitespace checks; runtime tests are unnecessary for this documentation-only change.

## 2026-12-26 — Stage 2.1 A: four tower roles

Delivered a runnable tower-variety slice. Three waves still start manually; cards, five-second automatic timing, boss items, and six-wave progression remain future slices.

- Overseer owned shared contracts, server integration, combat, browser integration, and documentation. Two focused agents owned client files and new roster tests respectively, with no overlapping edits.
- Added watchtower (20 gold), stone lobber (35), dew bell (25), and wind chime (30). Splash has a bounded radius/eight-target cap. Slows do not stack; auras affect only own-seat attack towers and do not stack. Supports deal no damage. All refunds are floor(75% of price).
- Derived stats come from live sources rather than accumulating multipliers. Partial attack readiness survives aura changes. Sale/destruction immediately removes effects. Seats preserve exact typed defenses through reconnect/takeover.
- Protocol 3 requires explicit known tower types and rejects old versions, forged prices/stats, missing types, and unknown types. Server owns costs and combat values.
- Added palette, prices/descriptions, four silhouettes, range previews, slow/aura/splash feedback, and keyboard/hover inspection with authoritative stats, source, owner, and refund. Spectators can inspect.

Validation: `npm test` passes 39 tests; `npm run build`, `npm run format:check`, and `git diff --check` pass. All seven browser scenarios passed against the built app using Chrome, including full three-wave solo victory/combat refresh/rematch, active-wave takeover, defeat/rematch, prior lobby/pointer checks, and new mixed-roster controls/refunds/inspection/takeover. Visually inspected the mixed-roster screenshot. The known Three.js bundle-size warning remains. No deployment, external-device test, dependency installation, or paid assets were needed.

Next: stage 2.1 B, seeded three-card per-seat run upgrades with a shared five-second automatic intermission, timeout fallback, and paused clocks when no controllers remain. Then stage 2.1 C adds boss 5/items and a six-wave run. Current balance is provisional; a physical multiplayer feel test is still needed.

## 2026-12-26 — Tower controls and aura preview refinement

Replaced the tower dropdown with four individual buttons showing icons, names, prices, roles, and selection state. Buttons support keyboard activation and remain disabled for spectators. Clicking a tower switches to building that type.

Aura placement and existing-aura hover previews now highlight eligible grid squares in gold, matching the server's center-distance and same-seat rules. Source cells and occupied supports are excluded. Other tower ranges remain circular. Pooled highlight meshes avoid repeated geometry allocation and are cleaned up with the board.

Validation: production build/typecheck, formatting and whitespace checks pass. Four focused browser scenarios passed against the built app, covering shared building, spectator permissions, refresh/takeover, pointer placement, and button-based mixed defenses/refunds/inspection. Reran the roster scenario after adjusting the visual-check pointer to an empty cell. Visually inspected the screenshot showing the aura grid preview and four tower buttons. No gameplay or protocol changes; draft/timing work remains next.

## 2026-12-26 — Final-hit gold plus wave bonuses

Changed the economy per user request: each killed creature immediately pays its bounty to the seat owning the tower that lands the final hit. Default bounty is 2 gold; the current single-monster-type wave supports an optional integer bounty from 0 to 1000. Every active seat still gets the existing 20-gold completion bonus, including temporarily vacant seats. Leaks, nonlethal attacks, support effects, and breach damage pay no bounty. Earned bounties remain after a later defeat; rematch resets income.

The authoritative kill branch handles bounty payment, so splash victims pay once and dead creatures cannot pay another tower. Existing snapshots already carry seat gold; no new client command or protocol change. Added the rule to the client notice and documentation. Resume/takeover preserve funds earned while a seat was disconnected.

Overseer implemented/integrated combat, server/browser tests and documentation; one focused agent owned only the new kill-gold test file. Validation: all 47 server/simulation tests pass, including seven new bounty cases plus disconnected-seat/replay coverage. Production build/typecheck, formatting and Git whitespace checks pass. All three full gameplay browser scenarios pass against the built app: solo victory with live income/refresh/rematch, active-wave takeover, and undefended defeat/rematch. Updated previous fixed-gold expectations to include bounties. The known bundle-size warning remains. No deployment or dependency changes. Drafts and automatic timing remain next.

## 2026-12-26 — Build-zone boundaries and no-build surfaces

Addressed High meadow's similar ground/path colours. Active build zones now use stronger green (seat 0 / Player 1) and terracotta (seat 1 / Player 2), with dark outlines along their boundaries. Shared and inactive ground uses grey tiles with diagonal stripes; permanent walls are raised grey stone. Legend and empty-cell hover/keyboard inspection identify ownership and no-build restrictions. Solo marks High meadow inactive. No map permissions, gameplay rules, or protocol changed.

Validation: production build/typecheck, formatting, and whitespace checks pass. Five focused browser scenarios passed against the built app, including the new High meadow boundary scenario: its last buildable row accepts its owner's tower, the neighbouring shared-path row rejects it without spending gold, and inspection distinguishes foreign zones, walls, and inactive solo zones. Existing lobby, pointer placement, mixed-roster, refresh, takeover and spectator checks pass. Visually inspected the two-player screenshot. This small client task stayed with the overseer to avoid unnecessary delegation.

Next remains stage 2.1 B: three-card per-seat upgrades, five-second automatic intermissions, timeout defaults and paused-clock/reconnect tests. Then boss 5/items and a six-wave run, balance/remote playtesting, map creator, and Discord integration.

## 2026-12-26 — Run progression, evolution paths and revised reward/storage rules

Implemented a six-wave progression run and incorporated the user's timing, eligibility and inventory refinements before final delivery. The earlier five-second/first-choice/automatic-item proposals are superseded by these rules.

- Agreed shared contracts first. The overseer owned catalogs, contracts, browser integration, roadmap/decisions/specification/README and the final runnable check. Three focused agents owned simulation/tests/systems record, server/tests/networking record, and client/art record, with no overlapping edits.
- Ordinary waves offer three distinct seat-owned cards. Nine card types include three all-role generic bonuses (range, maximum health and repair); five items include three universal equivalents. Scoped rewards require current own matching towers. Selling or destruction replaces newly unusable offered choices while retaining eligible choices, offer identity and deadline.
- Waves start automatically after ten active seconds (200 fixed steps). Rewards remain selectable throughout the following wave and resolve randomly at that wave's end if missed. The server seeds each seat/offer independently. No-controller pause freezes combat, repair and intermission time without catch-up; one missing choice cannot hold up the team.
- Wave 5 mixes walkers with one boss; wave 6 exercises its reward. Boss rewards offer items and eligible evolutions. Each of four base tower types has two mutually exclusive seat paths, applying to current/future towers; choices survive takeover and exclude the opposite path from later offers. Prerequisite metadata/checks support future content; no higher-tier tree UI is included.
- Items have unique instances and one slot per tower. Reward items default to storage or can equip directly to a chosen compatible own empty slot. Storage requires explicit assignment, including after building a new tower. Selling returns the exact item instance to storage for reassignment; destruction loses it. There is no detach or direct transfer action. Invalid, foreign, occupied and replayed requests do not consume or duplicate assets.
- Added reward buttons, separate next-wave countdown/end-wave deadline, random-selection feedback, progression summaries, item storage/target controls, evolved/item-bearing tower markers and distinct boss visuals. Inspection shows derived bonuses, health repair and source effects. Protocol is 5; older clients must refresh.

Validation: all 83 server/simulation tests pass, including exact timing, active-wave choice, random expiry, eligibility refresh, damaged-tower health/repair, item identity through sale/re-equip, exclusive paths/prerequisites, mixed boss accounting, pause/resume/takeover and default six-wave solo/team reinvestment wins. Production build/typecheck, formatting and whitespace checks pass. All ten browser scenarios passed across the full regression and focused reruns: default six-wave solo victory/reinvestment/rematch, active-wave takeover, defeat/rematch, lobby and build permissions, pointer placement, zone boundaries, mixed towers, two-seat item/evolution independence, and the full reward/storage lifecycle. The latter verifies offers through the following wave, random expiry, no-controller pause, refresh/takeover, boss path selection, manual equipment, sale return and re-equipment of the same item instance. Its longer final-wave fixture required a forty-second completion wait; timed artifact capture was moved after reward actions. Visually inspected the updated boss/item/evolution screen. Physical separate-network play and balance remain unverified. The known renderer bundle-size warning remains. No dependencies, accounts, publishing or paid tools were needed.

Next: real-player balance and timing feedback, remote browser playtesting, map creator, then Discord delivery. More towers/tiers/enemy abilities remain future content.

## 2026-12-26 — Faster iteration, rarity cards and direct inventory controls

Bounded increment: replace durability rewards, add rarity/economy choices, show current build attributes, and equip items by selecting item then tower. The overseer agreed the protocol/catalog semantics and delegated separate simulation/contracts and client ownership. Root owned command-adapter coverage, short browser scenarios, reusable presets/scripts and integration documentation. No overlapping edits or extra networking delegate were needed.

- Protocol 6: ten card effects each have common/uncommon/rare/epic versions (40 definitions). Weights 60/25/12/3; values scale 1/1.5/2.5/4 with integer income/lives rounded. Draft three different base effects, then roll rarity independently. Existing valid choices keep their tier during eligibility refresh. Type-specific rank limits span all rarities.
- Removed tower-health and repair rewards and regeneration processing. Generic options now include range, shared lives, kill income and wave income; damage/speed require own attack towers. Shared lives grant once and cannot revive an ended match. Income remains seat-owned. Universal items give range, +1 owner-seat kill income or +5 wave income while equipped; stored items grant nothing.
- Default walkers and boss move 50% faster (4.5–5.4 and 2.25 cells/second). A blocking 100-health tower takes two 50-damage hits at half-second intervals. Full blockades have no durability upgrades to offset their cost.
- Tower buttons display card/path-aware damage, attacks per second, range and effects before instance items/nearby auras. Inventory uses visible buttons, then a click on a compatible own empty-slot tower. No tower-coordinate dropdowns. Invalid targets retain selection; Escape/Cancel/build/sell cancel it. Keyboard grid actions also equip. Selling returns the same item instance for reassignment, destruction loses it, and refresh/takeover preserve assets.
- New `npm run test:quick` targets reward/economy/breach plus server authorization; `npm run test:ui` builds and runs two short checkpoint browser scenarios. `npm run scenario -- cards`, `boss` or `breach` creates a repeatable paused camp with example defenses on an isolated loopback server at port 2568. Presets reconstruct checkpoints with ordinary commands, not production debug payloads or durable saves. Reward presets intentionally use test combat values. Restart to reset.

Verification: 17 targeted simulation/server tests pass in 0.58 seconds, including forty-card rarity definitions/weighted deterministic offers, ownership, lives, income, rapid breach, item identity and strict rarity command validation. Two short browser checkpoints pass in 15.6 seconds, covering rarity display, current tower summaries, item-then-board clicks, invalid targets, spectator denial, Escape, sale/re-equipment and refresh. Production build/typecheck, formatting and whitespace checks pass. Manually started and stopped the boss and complete-blockade preset launchers; inspected the updated interface screenshot. No complete six-wave or full regression suite was run for this increment, per the user's faster-iteration preference. Earlier full-match wins predate this tuning and are not a current balance guarantee. No tools, dependencies, publishing or accounts were added.

Next: use short checkpoints and human play to tune the faster pacing and reward strength, then prepare a remote playtest. Broader regression is reserved for relevant core changes, failures and release readiness.

## 2026-12-26 — Ability evolutions, prerequisite paths and bounded kill income

Implemented a bounded ability/economy increment. The overseer agreed protocol 7 and effect attribution first, then delegated simulation/contracts, client/path presentation, and focused server authorization checks with separate file ownership. Root owned browser integration, presets, scripts, current planning/specification and final checks.

- Replaced eight generic evolution bonuses with three-shot Rapid Fire, Ember burn, Cinder ground fire, Frost splash chill, Ice Bell freeze chance, Fire Bell continuous damage, Bounty Chime income aura and War Chime damage aura. Evolved bells retain slow and chimes retain speed aura. Fire Bell and ground fire stack as distinct abilities; overlapping copies within either effect use the strongest source. Status/patch timers are bounded fixed-step state, pauses freeze them, and rematch clears them. Delayed damage credits its source seat exactly once; a sold source cannot earn equipped-item or positional-aura income.
- Prerequisites belong to seats: historical Wind Chime construction unlocks Rapid Fire; selected Fire Bell unlocks Ember/Cinder; selected Ice Bell unlocks Frost. A current target base tower is still required. Build history and selected prerequisites survive sale, refresh and takeover. Branch selection locks the opposite path for that base type. A collapsible Evolution paths panel shows requirements, availability, selections, locks and dependent unlocks; it never grants an unoffered reward.
- Extended the default run to eleven waves, with bosses at 5 and 10, so players can acquire a prerequisite and then a dependent evolution before using both in wave 11. Later-wave values are preliminary. Added a seeded three-wave `paths` preset with two early bosses for short UI/manual iteration. Retained six-wave lifecycle fixtures are explicitly configured separately from the current run; they were not replayed for balance claims.
- Removed ordinary kill-income cards. Legendary Bounty purse has a separate 0.1% chance per eligible ordinary draft, grants +1% BASE bounty, and is selectable once per run. It adds with the strongest own Bounty Chime percentage rather than compounding bonuses. Centigold accumulates privately per seat until a whole coin is payable; takeover preserves it and rematch clears it. Bounty Chime adds 1% per current own live tower, capped at 20%, to nearby own attack-tower kills; build/sell cycling cannot permanently increase it.
- Bounty banner adds +1 only to final hits credited to its equipped attack tower. The three universal fallback items are Wide lens, Harvest charm and new Wayfarer compass. New Supply cache gives immediate gold instead of a snowballing kill bonus and preserves three always-usable ordinary choices even after range caps. Catalogue: forty ordinary tiered cards plus the unique legendary; six items.
- Added static burn/freeze/chill/ground-fire rendering and text effect counts. Tower buttons and inspection describe current abilities and retained effects. `npm run test:paths` targets the short elemental UI chain; `npm run scenario -- paths` recreates its initial checkpoint. No assets, dependencies, accounts or publishing were needed.

Verified **31 focused simulation/server tests** in 2.0 seconds: all abilities, timers, damage ownership, distinct fire stacking, bounded freeze, strongest own auras, live tower income scaling, percentage carry, item-local kills, rarity pools, permission/replay/forgery checks, build history and takeover/rematch. The short Fire Bell → Cinder Lobber browser scenario passed in 38.2 seconds, covering prerequisites, sale history, refresh, exclusive locks, current tower labels and live ground fire. The targeted card browser check passed in 3.3 seconds. Production build/typecheck, formatting and whitespace checks pass. Inspected the path/effect screenshot. Full simulations, complete real-time matches and external multiplayer playtests were deliberately not run; eleven-wave balance remains unverified.

Next: use the path checkpoint and real players to tune ability strength, freeze readability and later waves before remote delivery. Keep targeted verification as the default iteration workflow.

## 2026-12-27 — Camp map selection and Thin layout

Implemented a bounded map-selection increment. One focused systems delegate owned the thin JSON, simulation catalog/validation checks and systems record. The overseer owned protocol 8, server/model admission, creation picker, API/room/browser checks and integration records.

The user's supplied Thin file is 10×20; its terrain, spawn/goal and valid build cells were preserved, including downstream zone row 10. Assigned unique ID starter-glade-thin and name The Long Glade (Thin). Removed 24 stale zone coordinates: twelve per seat on the new wall/outside the narrowed map. Both layouts validate and require travel through upstream then downstream; solo cannot bypass seat 0.

Added a private validated catalog with detached map lookups and summaries. GET /maps supplies metadata/default selection. Creation accepts a registered map ID and valid seat count; missing IDs default to the original 12×20 layout. Invalid/path/object IDs reject. Clients cannot replace maps via join options or gameplay commands. Selected maps survive refresh, takeover and rematch. The picker shows dimensions/seat support with loading/retry handling, and existing board framing/keyboard limits use snapshot dimensions.

Verified 12 focused checks (map validation/catalog plus model and real WebSocket map admission), all passing in 1.7 seconds. A two-browser creation/join/placement/refresh scenario passed in 5.0 seconds; inspected its Thin-board screenshot. Production build/typecheck, formatting and whitespace checks pass. No full simulations or match replay, dependencies, publishing or tools were needed. Map editing remains a future milestone.

## 2026-12-27 — Monster status icons and five-gold Walls

Implemented both requested features directly after two focused delegates hit a usage limit before making changes. No delegate proposal was treated as implemented work. The overseer owned contracts, systems, client, focused checks and workstream records for this bounded increment.

Added Wall (`wall`, blocker role): price 5/refund 3, standard 100 health, zero range/attacks/effects, no cards/evolutions/item slots. Generic seat gold/lives remain independent rewards. Walls obey normal zone/occupancy/permission/pathfinding rules and rapidly breach like other towers; they count as live buildings for Bounty Chime. The client shows a separate button, stone barricade, blocker inspection and no range preview/evolution group/item target. Protocol 9 prevents older clients silently misinterpreting the new tower type.

Added original overhead icon rows: blue hourglass slowed, orange flame burning, white snowflake frozen. Multiple statuses coexist, including slow under freeze. A shared client helper derives icons and text counts from authoritative timers/sources, with burning also reflecting live ground patches and Fire Bell range. Camera-facing sprite textures/materials are shared and disposed with the board, creature removal drops its icon group, and reduced motion retains static icons. Replaced the redundant old burn cone; kept slow/freeze body cues.

Verification: `npm run test:walls` equivalent focused files passed **6/6 in 0.19 seconds**, covering cost/refund, placement, rapid blockade destruction without attack damage, immunity to generic tower cards and item targeting, server ownership/replay, simultaneous status expiry and continuous-fire status detection. The short two-browser Wall/status scenario passed in **7.7 seconds**, verifying purchase/sale/rebuild, spectator denial, four evolution groups and live overhead slow icons. Screenshot visually inspected. Production build/typecheck, formatting and whitespace checks pass. No full simulation suite or complete match replay; no map JSON, dependencies, external assets or publishing changed.


## 2026-12-27 ? Branching evolution tree

Implemented a bounded client presentation increment directly. Moved the collapsible Evolution paths display below the board/sidebar per user steering. Each of four base towers connects to two evolution branches, preserving current seat eligibility and permanent path locks. Linked prerequisite labels navigate to and highlight the required tower/evolution. Included state legend, tower icons and a contained, keyboard-scrollable narrow-screen layout. No rule, contract or map changes.

Verification: production build/typecheck passed (existing large-bundle advisory remains). Existing short two-browser Wall/status scenario passed in 6.8 seconds, retaining four path groups; desktop screenshot visually inspected. A direct 390px Chrome check passed: tree below board, no document horizontal overflow, four roots/eight branches, and prerequisite link targets Fire Bell. Changed-file formatting check passed. No full simulations or complete matches rerun.


## 2026-12-27 - Spreadsheet map converter

Completed a bounded interim map-authoring increment directly: npm run maps:convert, pure parser, focused tests and instructions. Supports spreadsheet wall/terrain/spawn/goal tokens and one-based player labels 1-9. Existing map validation checks geometry and solo-path invariants before output. Schema now allows nine zones; no protocol or gameplay changes. The unchanged user example produced maps/fork-in-the-road.v1.json (27x36, six zones, six spawns, one village goal). All inputs validate before batch output; output is deterministic and formatted.

Verified: 11/11 focused tests via npx tsx --test tests/unit/raw-map.test.ts packages/simulation/test/map.test.ts (0.18 seconds), npm run typecheck, actual converter runs, changed-file Prettier and git diff --check. No full simulations, client builds or multiplayer matches. Generated asset intentionally remains outside the shipped catalog: two-seat transport/UI and first-spawn-only wave emission need a separate increment before this six-seat test map is playable. Visual map editor remains planned.


## 2026-12-27 - Zero-based raw map seats

Per revised user export, changed converter labels from 1-9 with subtraction to direct seat IDs 0-8. Updated instructions and existing tests; regenerated the six-seat Fork in the Road JSON. Source text preserved. Actual conversion, five focused parser/map tests (0.17 seconds), formatting and whitespace checks pass. No build, full simulation or browser run needed for this bounded parser correction.


## 2026-12-27 - Playable six-seat Fork map

Completed one integrated milestone with two focused delegates: networking owned server/model and its checks; client owned apps/client and presentation; overseer owned protocol 10, simulation/navigation, catalog, simulation/browser integration checks and planning records. Shared numeric capacity/MAX_SEATS=9 contract agreed before dependent edits. Fork In The Road is selectable with one through six active seats; other maps retain their own supported counts. Seat assets, permissions, reconnect and takeover apply to every seat. Twelve total connections remain the room limit.

Wave totals are shared in deterministic entrance rotation, including one boss. Per-enemy goal IDs and per-goal navigation support distinct goal destinations too. Tower occupancy changes invalidate all goal fields; blockades still rapidly breach. Rematch resets entrance rotation. Client capacity menus follow map metadata; zone/tower/seat/legend colours distinguish all nine supported seats. Inactive zones are striped and unbuildable. Updated converter documentation and README to describe the now-playable Fork map and explicit registration for future maps.

Verified: production build/typecheck passed (known bundle-size advisory only). Combined focused new multi-spawn/catalog, map admission, six-seat model/socket and existing model checks passed 23/23 in 2.03 seconds. test:quick passed 31/31 in 1.69 seconds. Browser Thin selection/refresh check passed in 4.6 seconds with the current 10x19 map. New Fork two-browser checkpoint passed in 26 seconds: six seat options/cards/colours, spectator denial, upstream build, release/takeover, refresh and host handoff, six live monsters at different entrances; screenshot inspected. First Fork browser attempt incorrectly expected the reconnecting player to remain host, then corrected to use the established connected-controller handoff rule. Changed-file formatting and whitespace checks passed.

Known existing check failures: combat.test.ts has two gold-total assertions (99 != 96 and 177 != 174). Verified both also fail using pre-change GameSimulation; nine other combat cases passed. No full test suite, complete eleven-wave browser match, external-network test or six-seat balance claim. Next: tune population/economy for forked lanes with real players; account for automatic card income in the old combat assertions, then proceed to remote playtesting.


## 2026-12-27 - Game interface MVP pass

Completed the agreed pre-playtest interface increment. Focused CSS delegate owned game.css; focused browser delegate owned tests/browser menu adaptations and new game-ui checks; overseer owned markup/behavior, Board inspect mode, integration and records. Preserved previous multi-seat work. Match now fills the viewport with compact HUD, large board and bottom build/inventory dock. Seats/invitations, evolution tree, run summary, help/legend and keyboard coordinates use native overlay menus. Added read-only Inspect, pinned tower details with own-tower sale, modal command feedback, temporary status toasts, and hide/reopen pending rewards without affecting server timing. No simulation, permission, protocol or economy changes in this UI increment.

Verification: production build/typecheck passed; existing Three.js chunk-size advisory remains. Initial targeted browser batch passed five cases in 34.7 seconds (two new HUD/reward cases, two iteration checkpoints, Wall/status). Final HUD/map batch passed four in 50.4 seconds, covering final desktop/mobile layout and inspect behavior plus both registered map workflows, including six-seat takeover/host handoff/reconnect and all entrances. Seven distinct short browser cases verified overall. Screenshots visually reviewed. Full repository formatting and whitespace checks pass. Existing broad browser tests were adapted for hidden modal controls but intentionally not replayed; no full-match simulations, external network playtest or new dependencies. Existing two historical combat gold-total assertion failures from the previous increment remain outside this UI change.

Next: remote-host packaging and real 3-6-player playtesting; evaluate map readability, equipment and reward pacing with people before expanding content. Physical touch devices and low-height browser behavior remain playtest work.


## 2026-12-27 - Card comparisons and themed fifteen-wave run

Completed a bounded pre-playtest content increment using three focused agents. Systems owned game.ts/waves.ts, enemy-rule checks and its record; card client owned main.ts, preview helper, footer styles and focused preview checks; creature visual delegate owned board.ts/enemy-visuals.ts. Overseer agreed protocol11/species/waveInfo contracts first, integrated fixtures, wave briefing markup, documentation, mobile wrapping and runnable checks.

Tower-affecting cards now end with eligible built own type names and concise effective seat-stat deltas, accounting for current card ranks, rarity and caps. Walls and unrelated economy/life rewards are excluded. Explicit note states previews precede instance items and nearby auras. Separate cache refreshes these footers when the built roster or seat progression changes without rerolling offers.

Fifteen named waves progress through Meadow, Mosswood and Emberfall. Five ground species introduce fast/fragile runners, direct-hit armor, capped regeneration and slow resistance. Bosses at 5/10/15 have distinct profiles and silhouettes; first two retain usable item/evolution rewards, final victory ends the run without a draft. Fire bypasses armor and freezes still stop resistant creatures. Spawn populations still rotate across every entrance without multiplication, retaining assigned goals. Wave briefing shows the current/upcoming composition and traits. Added optional-map monsters checkpoint: npm run scenario -- monsters.

Verification: 18/18 focused enemy/multi-spawn/card-preview/status checks passed in 0.22 seconds; test:quick passed 31/31 in 2.07 seconds after updating the catalogue expectation from eleven to fifteen waves and checking the third boss. Card-preview browser passed in 4.3 seconds, including live footer removal after sale without offer replacement. Final creature and desktop/390px HUD/reward browser batch passed 3/3 in 19 seconds. Reviewed card, variant and briefing screenshots. Production build/typecheck, full formatting and whitespace checks pass; existing bundle-size advisory remains. No full match replay, broad suite, remote test or new dependency. Fifteen-wave balance remains unverified pending playtesting; existing historical gold-total assertions were not rerun or altered.


## 2026-12-27 - Remote-playtest preparation

Implemented a bounded deployment-preparation increment with two focused delegates. Networking owned server config, origin handling, lifecycle notices, bounded opt-in diagnostics and focused server checks. Client owned boot-aware reconnect/recovery and focused UI checks. Overseer owned additive health/notice contracts (protocol11 retained), Dockerfile/.dockerignore, loopback Compose/Caddy examples, .env.example, repeatable load:six command, saved measurement, hosting research and integration records. No accounts, paid resources, public endpoints or publishing were created.

Production configuration validates binding/origin and requires built assets. Browser admission behind TLS proxies uses the explicitly configured public origin without trusting arbitrary forwarding headers. Boot-instance health is uncached and returns503 during shutdown. HTML revalidates; hashed assets cache immutably. Idle/shutdown notices explain lost camps. Client distinguishes expired rooms, stale/active credentials, incompatible versions and network failures; bounded retries preserve temporary-disconnect identity. New camp returns to creation without silently starting a room.

The load probe starts only its own loopback server and six real SDK clients, claims all seats, builds48 towers and emits120 mixed creatures. Initial10-second measurements exposed native/clock50ms scheduling at roughly16Hz on this Windows host. A follow-up fixed20Hz scheduler with bounded5-step hitch catch-up and paused no-op consumption corrected it; the final10.007-second report measured201 steps,0.304ms p95 step time,100 snapshots/600 deliveries,2795.68KiB/s aggregate TCP outbound (~2.73MiB/s), and151.83MiB total process RSS including clients. Report saved at deploy/load-baseline.json. The sustained dense-load extrapolation9.60GiB/hour motivates reducing static/full snapshot repetition before longer hosted sessions; it is not a forecast of an entire match.

Verification: final production build/typecheck passed (known bundle advisory remains); final deployment/error-classifier targeted subset6/6 in8.67seconds; three actual-server recovery browser cases3/3 in9.2seconds. Delegate also verified three targeted pause/resume checks after scheduler change. Full formatting and whitespace checks pass. No broad match replay, external-network test or container execution. Docker/Podman were absent; user asked their tradeoffs and received a sourced comparison, with no runtime installation performed. Container files are prepared and reviewed but cannot be marked built/run until an engine is available.

Concrete deployment guide and hosting proposal are in deploy/. Official pricing/limits checked2026-12-27: free/sleeping services can prove connectivity, while paid always-on compute adds usage charges; one replica is required for in-memory rooms. Milestone3 remains incomplete pending container validation, publication authorization and a real separate-network match. Next engineering work: measure smaller snapshot/state updates, then select an explicit hosting/spending limit.

## 2026-12-27 - Local network traffic optimization

Completed the next bounded milestone in the local Windows workspace after the scheduled run lacked access to it. Two focused delegates owned shared codec/unit checks and SDK test/scenario migration respectively; overseer owned protocol 12 exports, room/client integration, diagnostics/load comparison, documentation and final checks. Preserved all existing uncommitted deployment preparation. No simulation/gameplay rules changed.

Full states now initialize synchronized sockets; subsequent shared room frames contain only changed root fields and ID-based entity additions/field changes/removals. Array ordering, explicit nulls, nested stats, status effects, combat events, progression and rematch clearing roundtrip. Compile-time field coverage prevents silent schema additions being omitted. A missing sequence base requests full recovery; fresh/reconnected/mid-wave sockets receive complete baselines. Client renderer continues consuming complete reconstructed snapshots. Local checkpoint runner and SDK tests consume the same stream; npm run test:network exposes the focused regression subset.

Verification: npm run build passed including workspace typecheck (existing Three.js chunk advisory remains). npx tsx --test tests/unit/state-stream.test.ts apps/server/test/state-stream.test.ts apps/server/test/network.test.ts apps/server/test/multiseat.test.ts apps/server/test/map-selection.test.ts apps/server/test/deployment.test.ts passed 15/15 in 15.47 seconds. Covers codec immutability, ordering, nulls/rematch, late join, intentionally missed patch/full recovery, seat races/permissions, reservation expiry, reconnect/takeover, pause/progression, map admission, origins and graceful shutdown.

Built Chrome browser subset (TEST_BASE_URL=http://localhost:2567, PLAYWRIGHT_CHANNEL=chrome): recovery.spec.ts (three), iteration.spec.ts (two), and maps.spec.ts Fork case. Five passed initially; Fork reached its final diagnostic screenshot after all gameplay assertions and failed capture at 30 seconds, then again with a 60-second limit. Screenshot now requires CAPTURE_GAME_SCREENSHOTS=1; errors assertion always runs. Targeted Fork rerun passed in 11.2 seconds (12.3 seconds including runner). Six distinct functional browser scenarios verified overall; this screenshot limitation is recorded rather than claimed fixed. No broad/full-match regression replay.

npm run load:six -- --output deploy/load-optimized.json repeated the same six SDK clients, 48 towers, 120 mixed creatures, three-second warmup and ten-second measurement. New sample: 10.014 seconds, 201 steps (20.073 Hz), 0.296 ms p95 simulation callback, 100 patches delivered 600 times with zero full-state resends in the window. All six clients reconstructed identical state. Actual TCP outbound 4350528 bytes / 424.278 KiB/s aggregate versus baseline 2795.68 KiB/s (84.8% less); per client 70.713 KiB/s. Dense-load extrapolation 1.457 versus 9.598 GiB/hour. Process CPU/RSS include SDK clients; no TLS, browser rendering, internet latency or hosting capacity conclusion. Original baseline retained; deployment guide/hosting proposal link both reports.

Formatting and whitespace checks pass. No dependencies, accounts, installs, paid resources or publishing. Container execution remains unverified without an engine; external-network playtesting remains required. Next: validate chosen runtime/hosting when available, or add solo balance diagnostics while real-player testing is delayed.

## 2026-12-27 - Browser density checkpoints and rendering optimization

Completed a bounded profiling/optimization increment with two focused delegates: stress harness/fixture ownership and instanced model helper/tests/read-only integration review. Overseer owned Board diagnostics/integration, static terrain batching, configured-wave bound/test, render coalescing, npm scripts, reports, documentation and final checks. Existing uncommitted deployment/network changes preserved; no dependencies, accounts, installs or publication.

Added npm run stress:browser with actual Board rendering at 0/120/300/600 creatures, 48 real towers, five species and six entrances. Uses one real deterministic simulation per density, prewarms ordinary steps until all creatures spawn, then records updates. Raised server-owned configured-wave/mix ceiling from 200 to 600 ordinary creatures plus an optional boss; default fifteen waves and client admission remain unchanged. Initial fixture attempts with health10000/speed0.3 lost creatures before/during recording; corrected to health100000/speed0.1 and asserted every recorded/rendered population. No synthetic concatenation or private game-state mutation. Diagnostics are opt-in, bounded timing buffers; no production debug UI or endpoint.

Saved deploy/browser-stress-before.json on Chrome159/Windows/Node24.18.0, SwiftShader,1440x900,pixelratio1,3-second warmup plus5-second samples: 0/120/300/600 draw calls2632/3368/4444/6328 and p95 frame intervals60.1/180/210.1/270ms. At600, simulation p951.254ms versus render submission233.4ms; rendering was the clearest initial bottleneck. Chose batching instead of speculative combat/stat rewrites.

Implemented static opaque terrain merging by equivalent material with baked transforms, global instanced creature parts sharing original geometry/materials and all species transforms/boss scale, geometrically growing buffers with unused-slot clearing, and correct shared-resource ownership. Health/status overlays and interpolation retain their path. Batching-only trial cut600 draw calls to368 but regressed p95 frame interval to885.8ms; kept deploy/browser-stress-batched.json. Coalesced snapshot/pointer/resize requests so one animation callback submits at most one actual render; a short600-only repeat validated the correction before the final matrix.

Final same-settings deploy/browser-stress-after.json: 0/120/300/600 draw calls212/239/250/362; p95 frame intervals58.5/83.4/104.3/133.5ms. At600 this is94.3% fewer draw calls, p95 render submission19.3ms versus233.4ms, geometry resources382 versus2737, and all50 requested updates versus17 before over roughly5seconds. Final600 simulation p951.159ms, snapshot3.277ms, encoded JSON351.435KiB/s/client. Traffic is payload only, not TCP. Replay advances per delivered callback, so overloaded baseline advances less simulated time; fixed counts are verified but endpoint positions/events can differ. Limitations documented in reports/performance.md; report limitation text clarified after measurement without changing numeric samples.

Verified native graphics selector separately using `npm run stress:browser -- --counts 600 --seconds 3 --graphics native --output deploy/browser-stress-native.json`. ANGLE selected NVIDIA GeForce RTX4090/D3D11: 600 monsters, p95 frame interval10.2ms, render CPU3.1ms, all30 updates in3.003seconds. No native baseline, weaker-device, mobile, full-HUD, network or ability-heavy capacity claim.

Verification: npx tsx --test tests/unit/enemy-batches.test.ts tests/unit/terrain-batches.test.ts tests/unit/stress-fixture.test.ts packages/simulation/test/density.test.ts packages/simulation/test/enemy-waves.test.ts passed14/14 in1.38seconds. Covers all8species transform/material parity and boss scale, buffer growth/removal/empty frames, disposal ownership, static triangle/vertex/color parity, real fixed-density recordings, configured cap rejection and existing enemy mechanics. npm run build/typecheck passed (existing bundle advisory remains). Built Chrome tests/browser/monster-waves.spec.ts tests/browser/wall-status.spec.ts tests/browser/maps.spec.ts passed4/4 in24.7seconds: Fork takeover/refresh/multiple entrances, Thin map refresh, species/boss/briefing, Wall/refunds/slow icons. Creature screenshot visually inspected; no page errors. No full match replay or broad regression.

Focused repeat commands: npm run test:render; npm run stress:browser -- --counts 600 --seconds 3. Full formatting/whitespace checks pass. Next: profile full HUD/active effects and lower-powered devices with the same checkpoints; use measured evidence before spatial combat indexing, overlay batching or aura/stat caching. Container execution and external multiplayer playtesting remain outstanding.

## 2026-12-27 - Paid tower levels and local balance workbench

Completed both authorized increments with three focused delegates: systems owned simulation/metrics and checks; client owned tower inspection/style and upgrade browser checks; workbench owned its separate script/tools UI and focused checks. Overseer agreed contracts/protocol13, implemented strict server routing and real-stream permission checks, integrated builds, documentation and final verification. No shared file was edited concurrently.

Individual towers can buy scaling-cost levels with effective stat previews and investment-aware sale refunds. Cards/evolutions remain seat-wide. No health/repair benefits or Wall upgrades. Local npm run workbench provides deterministic paused opening/boss/late presets, normal gameplay interactions, up to 4x fixed-step speed, bounded wave/tower/seat metrics and diagnostic export. Presets have test money and fresh progression; reset reconstructs the preset rather than saving a custom layout. The tool is loopback-only and separate from production camps. Guide: balance-workbench.md.

Verification: final production build/typecheck passed (known bundle-size advisory remains). Combined npx tsx --test packages/simulation/test/tower-upgrades.test.ts packages/simulation/test/balance.test.ts apps/server/test/tower-upgrades.test.ts tests/unit/balance-workbench.test.ts packages/simulation/test/abilities.test.ts packages/simulation/test/rarity.test.ts apps/server/test/progression.test.ts passed 51/51 in 2.238 seconds. Earlier server/stream subset (apps/server/test/tower-upgrades.test.ts tests/unit/state-stream.test.ts apps/server/test/state-stream.test.ts) passed 7/7 in 2.043 seconds. Final Chrome tower-upgrades.spec.ts and balance-workbench.spec.ts passed 3/3 in 18.8 seconds, covering purchase isolation, refunds, refresh/takeover, support/funds, deterministic reset, paused ticks, speed and export. Existing two short card/boss iteration browser checks also passed. An initial browser assertion expected the wrong word order in build-button text; corrected that assertion and reran successfully. No product failure remained.

No broad/full-match replay, new dependencies, runtime install, deployment or external multiplayer test. Existing historical combat gold-total assertions were not rerun or altered. Fifteen-wave balance remains unverified; metrics do not measure support uptime/maze contribution. Next: repeated seeded tuning followed by real-player validation. Container execution and physical/remote device checks remain outstanding.

Final repository formatting and whitespace checks pass. No code changes followed the successful build and browser verification beyond formatting.

## 2026-12-27 - Selected-player wave difficulty

Implemented user-requested difficulty scaling: each base ordinary count/mixed-species count multiplies by selected camp capacity, bosses remain singular with proportional health, and current controllers do not affect either. Existing lobby capacity edits update previews; capacity locks at match start and persists through rematch. GameSimulation caches derived definitions from unscaled options to avoid cumulative scaling, and uses them for spawning, briefing and rewards. Ordinary health, spawn interval, bounties, leak damage and per-seat completion bonus are unchanged. No protocol change.

Overseer owned simulation, client explanatory copy, focused rules/model/browser checks, integration and records. Focused fixture delegate owned density/performance fixtures and the six-client load script. Their per-player inputs preserve exactly120/300/600 stress populations and the48-tower/six-player layout; no full benchmark rerun. Updated balance diagnostics assertions to account for two-player populations, preserving overkill/armor/actual-income and per-seat completion-bonus checks. Initial targeted failures were stale fixed-count expectations; corrected and reran successfully.

Verification: production build/typecheck passed (existing bundle advisory remains). Final focused command npx tsx --test packages/simulation/test/wave-scaling.test.ts packages/simulation/test/enemy-waves.test.ts packages/simulation/test/multi-spawn.test.ts apps/server/test/wave-scaling.test.ts packages/simulation/test/balance.test.ts tests/unit/balance-workbench.test.ts packages/simulation/test/density.test.ts tests/unit/stress-fixture.test.ts passed27/27 in1.597seconds. Built Chrome tests/browser/maps.spec.ts --grep 'Fork camp' passed1/1 in13seconds, confirming six-player scaling despite only two controllers and retaining zone/takeover/refresh/entrance checks. No full match replay, broad regression, deployment or new dependencies. Balance of longer/larger multiplayer waves and income still needs tuning/playtesting.

## 2026-12-27 - Competitive integration resumed; near-grid camera

Resumed the previous competitive increment after its usage-limit interruption, alongside the user's camera request. Systems/map/client delegates had implemented rules, strict five-lane map and mode/HUD controls; overseer completed protocol14/transport roster/pause, catalogue adaptation, final runnable checks and documentation. Confirmed user choice: last-survivor winner, solo until elimination, per-lane base waves/bosses and increasingly strong survival beyond15. Shared contracts and rules are documented in competitive-mode.md; team mode remains available.

Camera changed from(18,23,18) to(3,26,26), aimed at center, reducing diagonal yaw from45degrees to about6.6degrees while retaining elevation/automatic fitting/zoom/reset. Updated existing browser click projection. Added short competitive browser coverage using actual placement clicks in both outer lanes, mode selection, own lives, inactive lanes, elimination and final winner. Screenshot test-results/five-lanes-camera.png visually inspected at1440x960. No extra agents used for this small continuation.

Verification: npm run build passed including workspace typecheck (known bundle-size advisory remains). npx tsx --test packages/simulation/test/competitive.test.ts apps/server/test/competitive.test.ts packages/simulation/test/competitive-map.test.ts packages/simulation/test/map-catalog.test.ts tests/unit/state-stream.test.ts passed20/20 in0.415seconds. Earlier23/23 map/roster/codec/team-scaling checks passed before interruption. Built Chrome tests/browser/iteration.spec.ts passed its two card/boss/item-click scenarios (4.4s/10.9s); tests/browser/competitive.spec.ts passed1/1 in7.7seconds runner. Initial newbrowsercase failed before interaction because exact accessible label included optiontext; corrected the test selector and reran successfully. No application failure remained. Production build preceded only test/documentation edits.

No broad suite, full real-time match, external multiplayer, container, installation or deployment. Competitive balance, narrow-screen lane readability and extra evolved-effect combinations remain unverified. Earlier historical gold-total assertions were not rerun or altered. Next: tune via workbench, then real-player testing.

## 2026-12-28 - Damage and wave difficulty tuning

Completed a bounded first tuning pass from player feedback: Watchtower8to7, StoneLobber12to10; common damage/speed cards reduced roughly20-25%; stronger health curve in later acts and bosses350/900/2000. Wave6 basehealth58to70, wave11 100to185, wave15 150to335. Fixed competitive repetition causing a post-wave15 health drop: cycleGrowth derives from final/firsttail health and1.4transition, giving469basehealth atwave16 with currenttemplates. Prices, income, paidlevels, support, abilityDPS, raritydistribution and wavecounts/timing unchanged. Simulation Watchtower default now uses shareddefinition.

Root owned data/simulation changes, new sampler/tuning checks, docs/integration. One delegate owned existing test expectation alignment with explicit non-overlapping ownership. Preserved previous competitive/camera work. Added npm run balance:sample and saved12isolated seeded samples before/after on LongGlade/onecompetitivelane, using real commands and no private-state injection. Both openings remain6kills/0leaks; some midgame setups leak more, while static late setups were already overwhelmed. Reports explicitly omit earned progression, player mazes, items/evolutions and reinvestment; not evidence of final full-run balance. Guide:balance-tuning.md.

Verification: npm run build/typecheck passed (existing bundle advisory remains). Final npx tsx --test packages/simulation/test/tuning.test.ts packages/simulation/test/competitive.test.ts packages/simulation/test/tower-upgrades.test.ts packages/simulation/test/roster.test.ts packages/simulation/test/enemy-waves.test.ts apps/server/test/tower-upgrades.test.ts tests/unit/reward-preview.test.ts passed42/42 in1.802seconds. New opening tests use ordinary80gold; survival boundary test advances deterministic fixed steps in~0.35seconds, not a real-time full match. Sampler before and after each ran12single-wave checkpoints in~1second. Built Chrome paid-upgrade case passed11.7seconds, workbench case2.6seconds, card-preview case4.9seconds (6.1runner). Initial card-preview browser assertion expected old pre-paid-level footer wording; corrected its string and reran successfully. Updated sharedvalues appear in actual browser UI. No production code changes followed the build.

Delegate exploratory78-check subset exposed six preexisting selected-player-scaling failures in model timing(2), abilities income/source fixtures(3) and an obsolete full-run kill-total assertion(1); retained them rather than expanding this balance task. Clean targeted subset33/33 then integrated42/42 passed. No broad suite rerun, real-time full match, external multiplayer, new dependency or deployment. Full-run difficulty/evolution/economy fairness remains unverified. Next: play the harder curve and export representative maze/progression layouts for targeted tuning.

## 2026-12-28 - Boss draft guarantee and three rerolls

Completed both reward requests. Primary coordinated contracts/integration/docs/workbench; focused systems delegate owned game.ts/newruleschecks, networking owned model.ts/newserverchecks, client owned reward UI/newbrowserchecks and preview fixture. Explicit non-overlapping ownership. Protocol15 adds rerollReward(offerId), required rerollsRemaining and sharedconstant3. Three free rerolls per seat/run shared across cards/bosses; same deadline/intermission, newID per reroll, server-owned deterministic choices/eligibility, inherited budget and rematchreset. Bossinitial/reroll/refresh guarantees eligibleevolution. Fixed actual gap: valid3item pending offer ignored newlyeligibleevolution afterconstruction; now replaces1choice and preserves2/id/expiry. No ordinary-build rerolling or combat/economy change.

Verification: final production build/typecheck passed after last client pending-choice guard (known bundle advisory remains). npx tsx --test packages/simulation/test/reward-rerolls.test.ts apps/server/test/reward-rerolls.test.ts tests/unit/reward-preview.test.ts tests/unit/balance-workbench.test.ts tests/unit/state-stream.test.ts passed21/21 in1.518seconds. Selected progression/rarity tests (selling-last-scope, bosspaths/prerequisites, emptyseatfallbacks, deterministicrarity, 200stepintermission, breakselection) passed8/8 in0.330seconds. Six newrules checks include32seedbossguarantee, build/sellrepair and lockedpaths, sharedbudget/reset/stale/independence and elimination; three newserverchecks cover shape/permissions/replay/seatinheritance/codec. Build caught missing rerollsfield in preview fallback; added shareddefault and rebuilt successfully.

Final built Chrome tests/browser/reward-rerolls.spec.ts passed2/2 in10.6seconds (ordinary5.1s, boss4.5s), after final pending-choice guard: duplicateclick spends once, deadlines/countdown unchanged, remainingbudget survives hide/reopen/refresh, exhaustiondisable, boss evolution retained and summary count. Earlier pre-guard two-case pass was intentionally repeated after that code change. Workbench/API supports rerolls; its existing4unitchecks passed. No full match, deployment, new dependencies or broad browser regression. Delegate exploratory broader44tests reproduced six previously documented scaling-era assertion failures; left unchanged. Next: playtest choice variety and the harder curve, rather than expand rewards further.

## 2026-12-28 - Seven-column competitive lanes

Expanded all five buildareas from6x15to7x15(105cells/seat), centered each spawn/goal on its fourthcolumn and preserved9wallcolumn separators. Boardwidth68to73, height19. Updated currentguide/README, mapgeometry tests, serverfixture coordinates and browserprojection (now derivesdimensions). Historical balance reports left intact with a geometry note. Small task handled by primary without delegation; existing unrelated changes preserved.

Verification: npx tsx --test packages/simulation/test/competitive-map.test.ts apps/server/test/competitive.test.ts packages/simulation/test/tuning.test.ts passed8/8 in0.439seconds; validates exact105tiles/seat, centeredmarkers, isolation/validation/ownership, pause/takeover and normalopening. npm run build/typecheck passed(existingbundleadvisory). Built Chrome tests/browser/competitive.spec.ts passed1/1 in7.3seconds, including realbuildclicks in bothouterlanes and winnerfeedback. No broad/fullmatch replay, renderer/rules/protocol changes or deployment. Existing camps keep their creation-time map; a new camp uses the widened layout.

## 2026-12-28 - Ease first five waves after feedback

Primary handled small tuning followup without delegation. Wave2health30to26, wave3 38to30, wave4 44to24 and spawninterval0.5to0.7, wave5escort50to36 and MeadowWarden350to250. Wave1remains22. Preserved counters/traits, tower/card stats, reward/economy, teamcapacity scaling and allwaves6onward. Diagnosed wave4 effective direct-hit requirement~85due to1.35health/30%armor. Several isolated headless probes compared ordinary190gold layouts (no progression buffs); selected widercadence/health gives achievable clean mixeddefenses, rather than weakening armor acrossallwaves.

Added one meaningful regression to tuning.test.ts: budget comes from starting80plus normal first3kill/completion income(194), sixWatchtowers/Lobber/Dew/twoWalls cost190, and wave4mustclear12/0leaks in bothmodes. Competitiveprechange12leaks to0; LongGlade adjustedcoverageprechange11leaks to0. Less effective layouts maystillleak; no claim allopeningbuilds succeed. Currenttuning guide/spec updated, historicalreports explicitly labelled as predatingcorrection.

Verification: npx tsx --test packages/simulation/test/tuning.test.ts packages/simulation/test/enemy-waves.test.ts passed11/11 in0.466seconds; covers openingbudget, newwave4, laterendlesshealthboundary, speciescombat/mixtures and wavebriefing. npm run build/typecheck passed(existingbundleadvisory). No browserreplay for data-only change, fullrealtime match, newdependencies or deployment. Next: play openingandfirstboss with ordinary evolvingbuilds; latercurve intentionally retains prior tuning.


## 2026-12-28 - Cozy woodland presentation vertical slice

Primary integrated Board/model/motion/effect contracts, main sound preferences, bounded effect pools, docs and final checks. Focused delegates owned tower-models/enemy-visuals and model checks; creature-motion/enemy-batches and motion checks plus one new browser case; GameAudio and audio unit checks. Shared rules/protocol/map files were untouched. Models are original woodland shapes using broad user art direction: leafy timber Watchtower, mossy throwing machine and seed-pod Leafling. Three meshes per tower after measured consolidation; shared creature batches retained. Pooled 28 projectiles/12 bursts replace old line/ring effects, with cosmetic trajectories, recoil, walk poses, hit tint, build/upgrade/defeat/breach cues and reduced-motion/pause handling. Sound menu persists mute/volume. No new dependencies or external publication.

Sound plugin generated four successful nonmusical effects. The environment had neither download_file nor the supported Node/nonterminal stdin save tool. Following the Sound saving workflow, no signed links were sent through shell commands, no clips regenerated/substituted, and no WAV/.dat was saved or auditioned. Current game remains silent, with an explicit pending-files notice and soundAssetsReady false; playback engine is implemented and mock-tested only. Completion/retrieval directions and scope in presentation.md. This is the remaining blocker for the sound part, not a fully delivered audio pass.

Verification: final `npx tsx --test tests/unit/combat-effects.test.ts tests/unit/creature-motion.test.ts tests/unit/enemy-batches.test.ts tests/unit/woodland-models.test.ts tests/unit/game-audio.test.ts` passed 19/19 in 0.305s. `npm run build`/typecheck passed (existing Three.js bundle advisory), focused Prettier and `git diff --check` pass. A documentation line-ending change briefly failed whitespace checking; normalized the three appended records and the final check passed. Built Chrome first two browser cases (presentation plus existing boss item click) passed in 22.4s; after merging rigid tower parts, presentation plus desktop/narrow HUD menus passed in 23.2s. Three distinct scenarios; no full match or broad simulation replay. Combat screenshots inspected; narrow case asserts no overflow and menu focus return. Audio playback/assets not verified.

Density checks: `npm run stress:browser -- --counts 600 --seconds 3 --graphics native --output deploy/browser-stress-presentation.json`. Initial unmerged report: 1000 draw calls/8.4ms p95 frame interval/6.0ms p95 render CPU; final merged: 376 calls/4.3ms/3.9ms, 306 geometries, 30 of 30 updates over 3.003 seconds, 600 enemies fixed. Reports retained under deploy/browser-stress-presentation[-unmerged].json. RTX 4090/native ANGLE 1440x900 sample excludes full HUD/transport and proves no weaker-device capacity. Repeated only because the first measurement exposed extra draw calls and model code changed. Next: finish sound delivery/review and review this first art slice in play; later support/evolution/boss/environment work remains proposed. Remote playtest still outstanding.


## 2026-12-28 - Complete sound delivery and focus the camera on each seat

User supplied WAV/DAT originals and requested camera centering per player zone. Primary owned camera helper/Board/main/UI, focused camera tests, actual browser audio instrumentation, integration/docs. Audio delegate owned runtime WAV preparation/source mapping/audio checks; motion delegate owned competitive and iteration browser projection updates. Preserved all preceding uncommitted presentation work. No shared rule, protocol, transport or map changes.

Camera fits own cell edges plus competitive spawn/goal approaches, keeps the established (3,26,26) offset relative to zone center, and accounts for building height and viewport aspect. Seat/map changes reset framing/zoom; normal snapshots preserve it. Added Show full map/Focus my zone; spectators always get full map, while eliminated and finished seats retain own-zone inspection. Main now passes seat identity independently of build permissions. Pure checks cover all shipped map families, wide/narrow aspect ratios, endpoints, source-map immutability, zoom and grid-raycast correctness.

Sound originals were actually in art-source rather than its empty audio subfolder. Delegate preserved all originals, technically reviewed PCM, conservatively trimmed/faded/level matched runtime copies, and wrote exact mapping in art-source/audio/README.md. Four runtime WAVs total 496132 bytes. DAT state remains outside public files and is Git-ignored. Enabled gesture audio and replaced pending notice. Native browser instrumentation observes the original AudioContext decoder and source.start calls (no substitute audio): four 200 responses/decodes after interaction, placement/combat playback starts, master mute/volume, no starts while muted and preferences surviving refresh. Audio input is unavailable to this model, so quality review is technical; human listening remains outstanding.

Verification: `npx tsx --test tests/unit/board-camera.test.ts tests/unit/game-audio.test.ts` passed 10/10 in 0.411s. `npm run build`/typecheck passed with existing Three.js bundle advisory. Initial Playwright auto-dev startup timed out at its 30s health check; starting native `npm start` and setting TEST_BASE_URL=http://127.0.0.1:2567 resolved test setup. Built Chrome presentation and existing boss item/sale browser cases passed in 9.9s/14.5s. Expanded competitive case initially hit the 30s limit, then a targeted 45s trace identified the pinned inspection overlay intercepting a far-corner overview click. Updated the test to close details through its actual button before using that covered cell; no forced click or app permission change. Targeted competitive then passed in 13.8s (15.0s runner), exercising outer-lane builds, overview, seat 5?3?5 changes, refresh and focused inspection after elimination/winner. Desktop/390px viewport/menu case passed in 12.4s (13.5s runner). Four distinct successful browser scenarios; no full match, broad simulation or density suite replay. Competitive screenshot inspected. Focused formatting and final whitespace checks pass.

Remaining: human listening/perceived balance feedback, review the cozy art slice, then support/evolution/boss/environment expansion as previously planned. External multiplayer playtest remains outstanding.
