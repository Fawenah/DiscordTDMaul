# Game systems and maps

## Density checkpoint configuration - 2026-12-27

Raised the server-owned configured-wave ordinary creature ceiling from 200 to 600, including consistent mixture bounds, for real 120/300/600 single-simulation benchmarks. Default fifteen-wave content remains unchanged; optional bosses remain additional to the ordinary count. There is no client-supplied wave configuration or production debug command. A focused check spawns all 600 creatures through ordinary fixed steps with no leaks/errors and rejects invalid counts above the bound, fractions and nonfinite values. Stress fixtures use six entrances, 48 real towers, five species, high health and speed 0.1 to preserve exact populations during recording.

Node measurements at 600 creatures showed approximately 1.2 ms p95 simulation steps and 3.3 ms p95 snapshot generation in the final checkpoint; rendering was the clearer bottleneck. Retained existing shared goal-distance fields, combat scans and stat calculations. No gameplay balance or targeting changes. New density/fixture checks plus existing enemy-wave rules pass; full details and measurement limitations are in performance.md and the session log.

## 2026-12-27 — Wall blocker

Implemented `wall` / blocker role: cost 5, refund 3, 100 health, zero range/damage/attack rate/support effects. Uses normal ownership, occupancy, navigation and breach rules. No evolution definitions, card stat modifiers or item attachment, including universal items and direct reward targets. Generic seat gold/life rewards remain seat rewards. Walls count toward Bounty Chime's current live-building count but cannot receive auras themselves. Protocol is 9. New targeted wall tests cover price/refund, invalid placement, blockade destruction, zero enemy damage, generic-card exclusion and rejected item assignment. `npm run test:walls` also covers server permission/deduplication and client status mapping; six checks pass in 0.19 seconds. No full simulation runs were needed.

Owner: systems/maps workstream. Status: stage 2.1 progression implemented and verified headlessly; integration checks recorded by the overseer.

## Goals and rules

Cooperative maze TD for solo or friends. Seats own towers/gold/zones; occupants may leave and be replaced. Server owns movement, building, targeting, damage, waves, rewards, and lives.

Square grid, four-direction ground movement, 1x1 towers. Integer [x,y] cells are independent of isometric rendering. Enemies have continuous edge progress for smooth movement and explicit overlap handling.

First map: two serial zones, one spawn, one village goal. Seat 0 downstream. Lobby capacity 1 enables seat 0; capacity 2 enables 0/1. Capacity freezes at match start. Inactive zones stay traversable/unbuildable. Every route must cross seat 0.

Each walker reaching the goal consumes one shared life; the boss consumes three lives. Each escaped creature disappears exactly once. Lose at zero; win after final wave spawns and no enemies remain. Only explicit new match resets seat assets.

## Placement and economy

Validate control, phase, zone, ground type, occupancy, funds, and enemy overlap. Never build on spawn/goal/permanent walls. Reject placement overlapping a moving enemy's traversed edge/footprint as well as logical tile, so new towers cannot trap enemies inside meshes.

Complete blockage is legal. Selling/destruction clears occupancy and invalidates navigation immediately. Initial sell refund: 75% of purchase cost, rounded down.

Start with 80 gold per seat. Each killed creature immediately pays its bounty to the seat owning the tower that lands the final hit, including temporarily vacant seats. The default walker bounty is 2 gold; the current single-monster-type wave definition can override it with bounty (integer 0–1000). Nonlethal attacks, support effects, leaks, and tower destruction pay nothing. Each splash victim pays once; another tower cannot claim a dead creature. Earned bounties remain if the run later ends in defeat.

Each completed wave also pays a fixed equal 20-gold bonus per enabled seat, including temporarily vacant seats. Bonus and bounty payments occur only on authoritative state transitions, once. Defeat does not grant a completion bonus. Reconnect and takeover inherit the seat's earned funds; rematch resets them. Numeric balance lives in configuration and changes through playtests.

## Navigation and breach

When open routes exist, use shortest walking paths. One goal/movement class permits a shared reverse breadth-first distance field. Rebuild on occupancy changes, not per enemy per tick.

For enemies without open routes, calculate a weighted breach route with towers traversable at high positive cost and permanent walls impassable. Use Dijkstra or equivalent. Approach the first blocking tower, stop adjacent, and attack. Keep target until destroyed or an open route appears. Towers keep firing while attacked.

Invalidate ordinary/breach data on every occupancy change. Remove destroyed towers once and resume walking when possible. Deterministic neighbor order/entity-ID tie breaks prevent unstable targets. Cache by goal/occupancy revision.

Every valid map has a route with towers ignored. Enemies never destroy permanent walls. If navigation fails despite that invariant, pause/report the defect rather than silently removing enemies or leaking lives.

## Combat and waves

Four shared tower definitions cover direct attack, bounded splash attack, a continuous slow, and a same-seat attack-rate aura. One walker has health, speed, breach damage/interval. Target nearest eligible enemy, stable ID tie-break. Server resolves damage; projectile visuals are cosmetic.

Eleven waves vary count, health, and speed, with bosses at waves 5 and 10. Wave 5 mixes eight walkers with one 300-health boss. Players start only wave 1 manually; completing a nonfinal wave opens a 200-step (ten-second) break, after which the next wave begins automatically. Rewards remain selectable throughout the following wave; an unresolved choice is selected randomly when that following wave ends. Selecting early does not reset or shorten the clock. The room pauses all simulation steps without a connected controller. Fixed-step updates enable headless tests independent of rendering.

Stage 2.1 now includes seeded three-card ordinary drafts, boss rewards, and automatic intermissions. Boss reward offers replace the ordinary draft: three randomized choices include an item and an eligible tower variant while variants remain available. Cards and chosen paths belong to the seat for the current run. Flying, enemy regeneration, additional creature types, and a large content catalogue remain deferred.

## Map data contract

Versioned JSON is source of truth. Finalize these fields in milestone 1:

| Field                      | Meaning                                             |
| -------------------------- | --------------------------------------------------- |
| schemaVersion, id, name    | Format and stable identity                          |
| width, height, terrainRows | Rectangular cells; `.` ground, `#` wall             |
| supportedPlayerCounts      | Initially [1,2]                                     |
| buildZones                 | seatId and explicit owned [x,y] ground cells        |
| spawns                     | Unique marker ID, tile, assigned goalId             |
| goals                      | Unique marker ID and tile                           |
| decorations                | Optional presentation only; no navigation authority |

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

GameSimulation now owns all placement/economy and fixed 50 ms combat steps. Navigation caches reverse shortest-path fields (unit costs for ordinary walking, weighted Dijkstra for breaching) per tower occupancy change. Tower placement, selling, destruction, and reset invalidate navigation. Enemies commit grid edges; both endpoints are protected from building. Open paths take precedence over breaching; opening another route stops an attack. Multiple attackers remove a destroyed tower exactly once.

Implemented eleven waves with mixed boss waves 5 and 10, shared 12 lives, win/loss, 2-gold walker/20-gold boss final-hit bounties, equal 20-gold completion bonuses, and terminal-only rematch. Starting gold is 80. The watchtower costs 20/refunds 15, has health 100, range 3.2, and deals 8 damage per 0.65 seconds. The other three definitions and prices are documented in run-progression.md and shared contracts. Walkers increase from 6/22 HP to 9/30 HP to 12/40 HP; speeds now 4.5/4.8/5.1 cells per second (1.5x the original); later walkers reach 5.4 and the boss moves at 2.25. Breaches deal 50 damage every 0.5 seconds, destroying an ordinary 100-health tower on the second hit, roughly half a second after first contact. Watchtower stats and wave/breach tuning are configurable for headless tests, never client-supplied.

Verified map validation, full breach/destruction/resume, ordinary-route preference, alternate-route opening during attack, leak/reward once, last-life defeat precedence, moving-edge protection, detached state, rematch reset, and complete default solo/two-seat win/loss. Four downstream towers at (2,12), (2,14), (2,16), (4,17) provide a reproducible affordable opening; surviving all six waves requires progression and reinvestment. Headless checks win both solo and two-seat default runs by selecting upgrades and building additional defenses with earned gold. The server tests additionally preserve exact ownership/economy through combat reconnect/takeover and freeze all combat without controllers.

- Complete: schema, two-zone map, validator, solo coverage check.
- Complete: movement/leaks, placement/economy, reroute, combat/breach, waves/win/loss/reset.
- Complete: authoritative permissions, late-join snapshots, pause/resume, exact asset takeover.
- Next: gather real multiplayer balance feedback; measure simulation cost before adding content.
- Complete stage 2.1 A: four typed tower definitions, variable costs/refunds, capped eight-target splash, 25% continuous slow, and 10% own-seat attack-rate aura. Support copies do not stack; evolved Fire Bell deals continuous damage. Derived snapshot stats are recomputed from live sources; fractional attack readiness preserves progress when an aura changes. Sale/destruction removes support effects. Ten focused roster tests exercise prices, scope, stacking, cooldown continuity, slow entry/exit/removal, breach removal, splash radius/cap, and exact kills/rewards.
- Complete stage 2.1 B/C: independent seeded seat drafts, ten-second automatic waves, following-wave reward deadlines, seeded random defaults, boss 5, seat item storage and mutually exclusive tower variants. The simulation owns exact offer validation and deadlines; transport owns controller authorization and command deduplication. Takeover preserves progression and rematch clears it with a new deterministic run seed.
- Next stage 2.1 D: playtest six-wave pacing, reward readability, difficulty, and economy with friends. More tower prerequisites can be expressed through each variant definition's requires list; the eight variants now use seat-owned historical build and selected-path prerequisites.
- Milestone 4: shared editor validation and second playable map.

Systems owns simulation/map rules and meaningful unit tests; networking owns control/sessions; client owns interaction/rendering. Agree shared changes with overseer before parallel edits.

## Run progression and ability evolution implementation ? 2026-12-26

Protocol 7 exposes required seat `builtTypes`, enemy `burnTicks`/`freezeTicks`/`chillTicks`, ground fire patches, and derived damage/income aura values/source IDs. History records only successful own builds, persists after sale/destruction/takeover, and clears on rematch. The eight retained variant IDs now describe abilities rather than generic stat upgrades. A chosen path permanently excludes its sibling; prerequisites are selected paths and historical built types belonging to the same seat.

| Variant ID / name | Ability / prerequisite |
| --- | --- |
| swift-watch / Rapid Fire Tower | Three shots per attack cycle, 0.1 seconds apart; historical own Wind chime required |
| long-watch / Ember Watchtower | Hits burn for 4 DPS over 3 seconds; Fire Bell selected |
| scatter-stone / Cinder Lobber | Impacts leave radius-equal-to-splash fire patches for 5 DPS over 3 seconds; Fire Bell selected |
| heavy-stone / Frost Lobber | Splash victims slowed 35% for 2 seconds; Ice Bell selected |
| deep-dew / Ice Bell | Retains basic slow; deterministic 25% chance each second to freeze for 0.5 seconds, then 3 seconds immunity |
| wide-dew / Fire Bell | Retains basic slow; continuously deals 6 DPS in range |
| storm-song / Bounty Chime | Retains speed aura; nearby own attack towers gain 1% base bounty per live own tower, capped 20% |
| far-song / War Chime | Retains speed aura; nearby own attack towers gain 20% damage |

Burst completion takes precedence over starting another cycle, including very fast attack intervals. Damage aura retains the production 5x base-damage cap. Own-seat aura copies use the strongest source only, with each speed/damage/income component evaluated independently. Enemy slow copies use the strongest value, with 50% maximum ordinary slow; freeze stops movement and breach attacks. Freeze rolls use a separate deterministic domain from reward RNG, and immunity bounds repeat control.

Burn copies refresh one effect, fire-patch copies apply one strongest patch, and Fire Bell copies apply one strongest bell. Distinct burn, patch and bell abilities stack. Patches are bounded to 64 and clear on wave completion/rematch; lingering burns/patches survive tower sale for their remaining duration. Every damage route shares final-hit accounting, so each victim credits exactly one originating seat. A sold/destroyed source supplies no tower-local item or aura bonus. All duration changes use fixed simulation steps and pause when the room does not step.

The default run now has 11 waves, with bosses at 5 and 10; the final wave exercises second-boss rewards. Wave 10 mixes sixteen 85-health walkers with a 650-health boss (35 gold, three leaked lives). Wave 11 has twenty-four 100-health walkers. These values are preliminary tuning, not a balance guarantee.

Forty ordinary card definitions cover ten base effects with common/uncommon/rare/epic tiers, weighted 60/25/12/3 and multipliers 1/1.5/2.5/4. The new universal Supply cache immediately grants 5/8/13/20 gold once. Other generic cards are range, shared lives and completion income. Ordinary per-kill income cards are removed entirely. The sole extra legendary definition, Bounty purse, grants +1% BASE bounty for the owning seat, once per run. It has an independent 0.1% chance per eligible ordinary draft, requires a live own attack tower, and never arises through ordinary rarity rolling or roster refresh. Total catalogue: 41 cards.

Percentage bounty bonuses from the legendary and Bounty Chime add against base bounty, excluding flat item bonuses. Integer centigold carries preserve fractions until a whole gold coin is earned; the private per-seat carry survives takeover and clears on rematch. No reward improves tower durability.

Six one-slot items: Sunstone (+50% attack damage), Clockwork seed (+35% attack speed), Wide lens (+0.75 range), Bounty banner (+1 gold on final hits by its equipped attack tower only), Harvest charm (+5 seat gold per completed wave), Wayfarer compass (+0.4 range and +2 seat gold per completed wave). Wide lens, Harvest charm and Wayfarer compass are universal role-compatible fallback items. Wave-income items count only while attached to live own towers; stored items do nothing.

Unique instance storage/equip/sale/destruction rules are unchanged. Sale returns the exact item instance for manual reattachment; destruction loses it. Explicit invalid/foreign/occupied/incompatible targets consume nothing. New builds never auto-equip. Snapshot state is detached. Offers, deadlines, tower paths and storage survive takeover; rematch resets all progression and effects.

## Targeted verification

Current increment: `npx tsx --test packages/simulation/test/abilities.test.ts packages/simulation/test/rarity.test.ts` — **18/18 pass**, latest runner duration about 3 seconds. These compact public-command checkpoints cover all eight ability branches, chained prerequisite selections, historical own builds, burst spacing, burn and patch lifetimes, orphaned final-hit credit, frost expiry, retained slow, deterministic bounded freeze, strongest own auras, live tower income scaling, additive distinct fire abilities, legendary fractional gold, banner-local final-hit income, tier catalogues, universal pools, offer retention, shared lives, completion income and rapid breach destruction. Full workspace `npm run typecheck` passes.

Retained progression fixtures were adapted to ability prerequisites and unchanged base stats. Its historical six-wave reinvestment fixture is now explicitly pinned to the first six configured waves; it is not evidence that the new eleven-wave run is balanced. Full simulation suites, complete real-time matches and remote playtests were deliberately not run for this increment. The overseer records final integration/UI checks separately.

Next: short manual path/equipment checkpoints and player feedback on ability readability, pacing and economy. Balance the eleven-wave run with real players before adding further content or claiming release readiness.

## Shipped map catalog — 2026-12-27

Implemented a private, eagerly validated catalog for `starter-glade` (12x20) and `starter-glade-thin` (10x20). `getMapSummaries()` returns detached selection metadata, `DEFAULT_MAP_ID` preserves the original map, and `getMap(mapId)` returns a detached map for each room. Only an omitted ID defaults; unknown IDs and non-string values reject rather than silently selecting another map. The exported `starterMap` remains a separate compatibility copy, so neither room mutation nor metadata mutation affects the private catalog.

The supplied thin map's terrain, spawn at (5,1), goal at (5,18), and valid build cells are preserved, including downstream seat 0's first-leg row 10. Its duplicate identity is now `starter-glade-thin` / **The Long Glade (Thin)**. Removed 24 invalid build-zone coordinates: x=9 wall cells and x=10 out-of-bounds cells, twelve from each seat. Both seats retain 48 valid cells. There were no marker overlaps in the inspected source. The supplied width is 10; it was not cropped again. Normal routes cross upstream before downstream, and blocking either complete seat zone prevents a route, including the required solo-zone guarantee.

Verified only the changed map surface: `npx tsx --test packages/simulation/test/map-catalog.test.ts packages/simulation/test/map.test.ts` — **10/10 pass**, approximately 202 ms. Checks cover both assets, route ordering, unavoidable zones, thin layout preservation, unknown lookup rejection, metadata, and detached room maps. Catalog files were formatted with Prettier. Integration and camp-selection UI verification remain overseer-owned; no full simulation or real-time match was run for this increment.


## Spreadsheet map assets - 2026-12-27

Implemented `npm run maps:convert`: parses bracketed comma-separated spreadsheet rows from maps/rawMaps, translates labels 1-9 to zero-based seat IDs, and derives terrain, zones, markers, dimensions and player counts. Reuses authoritative map validation for bounds, contiguous seats, marker IDs/references, reachability and unavoidable downstream solo zone. Raised schema build-zone bound from eight to nine to match the supplied legend; spawn/goal bounds remain eight. Conversion validates the full batch before writing formatted JSON; no catalog registration is automatic.

Generated fork-in-the-road.v1.json from the unchanged user text: 27x36, six zones, six spawns, one goal. All spawn paths pass through seat 0. Extra-seat transport/client support and multiple-spawn wave emission remain unimplemented; current simulation uses only the first spawn. The full editor stays on the roadmap. Authoring/CLI instructions are in maps/rawMaps/README.md.

Verified 11 focused converter/map checks in 0.18 seconds, workspace typecheck, actual batch conversion and changed-file formatting/whitespace checks. No full simulation, browser build or match replay was needed.


## Zero-based spreadsheet labels - 2026-12-27

Updated the raw-map converter to accept seat labels 0-8 directly, matching the revised user export and JSON seat IDs. Labels must remain contiguous from zero, and zone 0 is the mandatory downstream solo zone. Updated authoring examples and parser fixtures; regenerated Fork in the Road from the user-edited text without modifying that source. Nine-seat schema capacity and supported player counts are unchanged. Verified actual conversion, all five focused converter tests (0.17 seconds) and changed-file formatting.


## Multiple entrances and expanded camps - 2026-12-27

Registered Fork In The Road (27x36, six zones, six spawns, one goal). Simulation capacity now follows validated map counts instead of a 1|2 type. Creatures rotate across all entrances using a deterministic cursor; total wave population and one boss stay unchanged. Cursor persists between waves and resets on rematch. Every enemy carries its assigned goalId. Navigation caches one distance-field pair per goal and clears every cached field after building, selling or destroying a tower. Leaks check each creature's own goal. Protocol 10 covers the expanded capacity and enemy goal contract. All entrances remain active even with fewer seats; inactive zones remain walkable and unbuildable, and validation preserves unavoidable downstream seat 0 for solo.

Verified three new focused simulation cases: all six entrances and economy/rematch, two distinct goals with/without a breached Wall, and exactly one boss with unchanged population. Integrated map/model/socket checks passed 23/23 in 2.03 seconds; quick ability/rarity/progression subset passed 31/31 in 1.69 seconds. Updated older Thin catalog assertions to the user-supplied 10x19 layout without modifying map content.

A focused combat-file run passed nine cases but exposed two pre-existing gold-total assertions (99 vs 96; 177 vs 174). Repeating those two against the pre-change GameSimulation reproduced both results. Left those unrelated historical assertions unchanged; their expected totals need to account for automatic reward income. Six-seat balance and external-network playtesting remain outstanding.

## Fifteen-wave themed creature roster � 2026-12-27

Implemented three five-wave acts, with bosses exactly at 5, 10 and 15: Meadow introduces steady Leaflings, fast/fragile Gale runners, genuinely mixed packs, armored Pebblebacks and the Meadow Warden; Mosswood introduces regenerating Mosslings, increasingly dense combinations and the Moss Elder; Emberfall introduces slow-resistant Emberlings, combined swarms, all-five-species packs and the hybrid Ember Ancient. First wave retains six 22-health walkers at 4.5 cells/second. Final ordinary baseline is 150 health (before species multipliers); final boss is 1200 health. These are preliminary playtest values, not a balance claim. Populations remain fixed totals shared across entrances rather than multiplied per seat.

Species profiles are shared contracts. Simulation applies profile health/speed at spawn, armor only to direct tower attacks, recovery to living creatures capped at their maximum health, and resistance after the existing 50% ordinary-slow ceiling. Fire/burn/ground effects bypass armor; freezes remain fully effective against slow-resistant enemies. Recovery and durations advance only on simulation steps, so controller pause remains authoritative. Final-hit credit, leak damage, tower statistics and gold rules are unchanged. Final victory does not create an unusable reward offer; earlier boss rewards remain available at waves 5 and 10.

Wave metadata supplies short names, themes, descriptions, explicit species counts and optional boss species. Snapshot waveInfo previews the upcoming wave in the lobby/intermission and describes the current wave during combat or terminal states. Custom fixtures without species/metadata preserve their previous Leafling behavior, including custom bosses. Optional mixtures are validated and expanded in deterministic round-robin species order before existing entrance rotation. Unknown species, invalid/count-mismatched/duplicate mixtures, oversized metadata, excessive health and spawn intervals reject during construction.

Verified eight new focused enemy-wave checkpoints (0.21 seconds), covering all acts/boss positions, deterministic mixtures, species health/speed/armor, stepped capped recovery and lethal bounty credit, ordinary slowing, Fire Bell armor bypass, Ice Bell freezes against resistant enemies, six-entrance goal rotation, next/current wave metadata and no final reward. Combined ability/multi-spawn/new checks initially passed 23/24; the sole failure was the older catalogue expectation of eleven waves (actual fifteen). The overseer updated that stale fixture and verified 18 integrated enemy/multi-spawn/status/card checks (0.22 seconds). Workspace typecheck passed. No full match replay or balance simulation was run.

## Paid tower levels and optional balance metrics - 2026-12-27

Implemented simulation-owned paid levels, escalating costs, ownership/funds/useful-benefit checks, investment-aware refunds, and damage/support/fire scaling. Cards and evolutions preserve individual levels. Burns/patches retain power at creation/application after source sale; strongest-only overlap remains. No repair or health benefits; Walls excluded. New optional bounded recorder measures effective damage, source kills/income, leaks/lives, wave gold and combat ticks without altering multiplayer payloads. Normal simulation has collection disabled.

Verified integrated 51/51 focused checks covering levels, telemetry, workbench API, permissions/replay/takeover, abilities, rarity and progression. No full-match replay. Formula/control details and limitations: [balance workbench](balance-workbench.md). Next: seeded tuning; quantify support contribution before treating damage totals as rankings.

## Selected-player wave scaling - 2026-12-27

Base counts/mix entries now represent one selected player. Simulation initializes cached scaled waves from base options and rebuilds them only during lobby capacity changes/reset; all spawning, boss health and wave briefing consume the same definitions. Boss health scales linearly while boss count stays one; ordinary health and intervals remain unchanged. Current occupants never determine difficulty. Mixed species remain round-robin and entrances share the scaled population without adding another multiplier. Six-player solo challenge,1-6 populations, boss species multipliers, capacity locking, seat churn/pause/later waves/rematch and diagnostic accounting are covered by focused checks. No transport or schema additions. The local workbench automatically inherits this behavior. See session log for exact verification.

## Competitive lane survival - 2026-12-27

Implemented map-owned competitive rules with frozen competitor roster, independent seat lives/life-card maxima, per-lane base populations/bosses and lane-restricted direct/splash/status/fire effects. Eliminations purge enemies/effects/offers/spawns, stop income and deny actions while retaining visible towers. Last survivor wins only for initialroster>=2; solo runs until defeat and simultaneous final losses have no winner. After15waves, bounded stronger five-wave cycles continue. Team scaling/economy remains unchanged. Added strict lane-map validation and registered Five Quiet Valleys with exact five6x15 build areas and9wall-column separators. Guide:competitive-mode.md.

Seven new rules checks and four lane-map checks pass; integrated server roster/pause/stream checks and legacy map/catalog/codec subset pass. Broader evolved-effect combinations and real competitive balance remain future work. Final exact commands/results are in the session log.

## Damage and post-boss tuning - 2026-12-28

Implemented shared base damage7/10, reduced damage/speed cards and stronger campaign HP/bosses, with postboss jumps of40% and~42%. Competitive endless now scales cycle start from previous final template so wave16 cannot reset health downward; existing bounds and cadence remain. Root owns data, simulation default/loop tuning, sampler and new focused opening/boundary checks. Focused test delegate owns existing assertion alignment; unrelated historical scaling failures retained. Guide: balance-tuning.md.

Twelve isolated samples on both maps saved before/after: both openings still clear; wave5/competitivewave6 leak more. Later static presets were already overwhelmed, so no advanced/full-run balance claim. New normal80gold opening tests pass in team and competitive, alongside loop boundary, combat/paidlevel/preview subset42/42. Costs, income, paidlevel power, support and evolution abilities unchanged. Next: use actual maze/evolution layouts before tuning those additional levers.

## Guaranteed boss evolution and shared reroll budget - 2026-12-28

Implemented pending-offer repair on building and selling: boss drafts keep an eligible evolution even if initially only items were usable. Full3item drafts replace1item when a newly built scope/prerequisite enables evolution, preserving2choices/identity/deadline. Shared choice builder covers initial and rerolled cards/boss spoils with existing rarity, genericfallback and usable-item guarantees. Three rerolls per seat/run; stale/missing/exhausted/inactive requests spend nothing, rerolls issue freshIDs and preserve clocks. Reset restores3. No new combat or timing rules.

Six focused rules checks pass, including32seed boss guarantees, locked/ineligible scopes, live build/sell repairs, shared normal/boss budget, deterministic independent seats, clock invariance and eliminated-seat denial. Root integration adds server/reconstruction/preview/workbench and selected eligibility/prerequisite regressions. See session-log.md for exact commands. Existing six historical scaling assertions remain outside scope.

## Centered seven-column lanes - 2026-12-28

Expanded Five Quiet Valleys to7x15buildcells per seat(105each), total73x19. Spawn/goal align with each lane's central fourthcolumn;9wallcolumns keep minimumcrosslane distance10. Updated geometry/isolation/marker checks and fixture coordinates; browser projection now derives dimensions from catalogue. Eight focused map/model/opening/healthboundary checks pass plus the outer-lane browsercase. Saved earlier balance comparisons retain their historical6columnlayout and are labelled accordingly. No rule/schema change.

## Opening-wave easing - 2026-12-28

Adjusted firstfive from feedback: health22/26/30/24/36, wave4 spawning0.7s ratherthan0.5, firstboss250. Armor creates a bigger direct-damage spike than baseHP suggests; preserved its trait and reduced its introductorywave HP. Added a focused wave4 test with190gold mixedbuild, budget derived from firstthree normalwave payouts, no card/item/evolution assistance. Clears all12 in LongGlade and a competitive lane; previous identical competitivebuild leaked12 and prior LongGlade layout11. Normal80gold wave1 and laterendlessboundary still pass. No changesafterwave5. Broader build/multiplayer balance remains playtestwork.


## Village Wars continuous sending rules - 2026-12-28

Implemented simulation-owned Village Wars on the shared isolated-lane schema. Match start freezes a sorted occupied/reserved roster and enters continuous wave phase with wave zero; there are no scheduled spawns, wave rewards or wave completion. Seats start with normal 80 gold (test overrides supported), receive base income 10 every 300 simulation steps, and add existing wave-income cards/equipped items to each payment. Successful catalogue sends charge once, immediately grow income and spawn into the next living lane; normal sends wait two ticks, bosses share a 1200-tick per-seat cooldown, and a global 600-enemy cap rejects without charging. Gold and effective income saturate at one billion.

Leaks cost one individual life including bosses. The same enemy identity and immutable original sender travel around the surviving roster, including returning to the sender and solo self-relays. Remaining health persists; movement, target, attack readiness and burn/chill/freeze state reset. Eliminations remove towers, equipment storage, ground effects, tower/send cooldowns and offers, and reroute every surviving enemy in that lane, including enemies processed earlier in that same step. Relayed enemies never move again in that step. Last survivor wins only when the initial roster had multiple seats; solo continues until zero lives. Controller pause remains external: clocks advance only on simulation steps.

Every twentieth sent creature killed anywhere gives its living sender an ordinary draft; a boss death additionally gives that sender boss spoils. Defender final-hit gold remains unchanged. FIFO rewards use existing live-tower eligibility, guaranteed eligible evolutions, item storage and three shared rerolls. Each displayed offer has its own 600-tick deadline, preserved by rerolls; choice or random timeout immediately advances the queue. At most 128 waiting rewards plus one visible reward are retained; saturation automatically awards the oldest visible draft before accepting the next earned reward. The 3000-kill checkpoint verifies all 150 ordinary rewards are ultimately awarded, with no overwrite/drop. Other modes expose null Village state and reject send commands.

Verified: `npx tsx --test packages/simulation/test/village-wars.test.ts packages/simulation/test/competitive.test.ts` ? 16/16 pass (nine Village checks plus seven existing competitive checks, ~0.48 seconds). `npx tsx --test --test-name-pattern "Rapid Fire|Ember Watchtower|Frost splash|Fire Bell retains|Ice Bell|War Chime|Bounty Chime" packages/simulation/test/abilities.test.ts` ? 7/7 pass (~1.07 seconds). `npm run typecheck` passes. Changed simulation/tests formatted with Prettier.

An exploratory full abilities-file run passed ten cases and failed three historical cases: orphaned-burn final-hit timeout, legendary bounty 202 versus expected 101, and banner bounty 300 versus expected 150. All three reproduce unchanged against a temporary copy of HEAD GameSimulation; baseline copies were removed and unrelated expectations retained. No full match, balance run, or remote multiplayer test performed. Network/controller pause and browser validation remain overseer/network/client integration work.


Overseer integration follow-up: terminal Village outcomes now clear waiting reward queues as well as visible offers, and inactive/eliminated seats report zero effective income. Added a public-command regression with the20thsentboss earning both drafts, then a later leak ending the match while spoils are waiting. Village rules now10/10; combined npm run test:village19/19. Four integrated browser scenarios and17focused competitive/codec checks pass. Values remain initial tuning rather than multiplayer balance evidence.


## Nine-column lane areas - 2026-12-30

Implemented the requested two-column expansion for every lane: 9x15 build areas (135 cells each) on an 83x19 board. Nine-column separators remain; spawn/goal use the fifth column. Shared Village Wars geometry inherits the expansion. Updated map, camera and Village catalogue expectations plus server/browser fixture coordinates for the shifted lanes. Tests and simulations were not run at user request; balance and interactive verification of the wider layout remain unverified. Next: review in a newly created camp after server restart.


## Village Wars life stealing - 2026-12-30

Implemented multiplayer leak transfers from the defender to the original living sender, before elimination is resolved. Actual lost lives are credited, including the final life and boss leaks. Starting roster determines multiplayer; empty seats and controller disconnects do not change it. Self-returning creatures have no net life effect. Eliminated sources cannot revive; their remaining creatures still damage defenders. Gains can exceed starting life totals, with maxLives raised to the new high-water mark. Solo retains ordinary/boss one-life loss and defeat at zero.

Added four focused regressions for ordinary/boss multi-lane transfers and self returns, two-player final-life victory credit, eliminated-source denial, and a solo roster with empty extra seats. npm run test:village passes 23/23; the earlier Village/competitive batch passed 20/20 before the final two-player regression was added. Production build/typecheck passes. No browser/full-match/balance replay. Next: review life-stealing pressure with players.


## Monster levels and type-wide tower levels - 2026-12-30

Implemented both progression systems in GameSimulation with shared pure pricing/scaling helpers. Village upgrades cost4x highest current send price and grant no income; only future own sends use the new level. Base HP doubles; prices/income1.5x with rounding; speed1.05x and existing traits1.1x with documented caps. Old sends retain level/stats through relays. Successive boss sends halve the shared cooldown to1second; paid monster level resets availability/count. Boss spoils are first death per sender/species/send-level, including delayed old kills, while every kill still counts for ordinary cards.

All modes support atomic upgradeTowerType to an integer target above the seat's minimum, charging the exact sum of individual purchases for below-target towers. Higher towers, other types/seats and current health stay unchanged. Future builds pay base plus all minimum-level spending; refunds include it. No matching towers defers all cost to construction. Existing caps/level20 and individual controls remain. New per-seat state resets on rematch and is inherited by transport takeover.

Ten new simulation regressions cover economy/income, actual armor in combat, old/new sends and relay identity, cooldown sequence and failure invariance, boss species/send-level claims, mode/inactive/reset rejection, all-mode mixed-level tower purchase equivalence, affordability/validation atomicity, paid future builds/refunds/preview stats, no repair under breach and eliminated-seat denial. Integrated focused batch57/57 passed; exact command and browser evidence in session log. No full match or late-game balance/performance claim.


## In-place Wall batch conversion - 2026-12-30

GameSimulation.convertWalls converts the complete current own Wall batch to one target type atomically. Use current target minimum level and evolution; charge full target construction/paid levels minus each Wall's ordinary refund. Converted tower upgradeGold stores the full target level spending for future sales. Reject invalid/Wall targets, empty batches, invalid/inactive/eliminated/terminal seats and insufficient funds without partial changes. Preserve IDs, cells and health; occupancy and breach target identity stay valid through full blockades. Add target build history and refresh pending offers once after the batch. Future Wall construction stays ordinary. Optional balance diagnostics update the registered type for the retained IDs. Five new rules cases cover all modes, the requested4+4batches, all4destination types and minimum/refund accounting, failure atomicity, live breach damage/target continuity and inactive/eliminated denial. Exact integrated verification in session log.


## One ordinary draft per type and level - 2026-12-30

Implemented bounded per-seat maps keyed by send-time monster level and species. Increment matching attributed deaths up to20, queue one ordinary draft at the threshold, and never increment/award that key again. Total sentKilled still records all actual kills. New levels naturally have fresh keys; delayed old sends complete only old progress. Existing boss-spoils quotas and FIFO/reroll/deadline logic remain independent. Reset clears maps; eliminated sources cannot accrue progress through existing active-seat guard.

Three new deterministic rules cases prove distinct types/senders,19+19mixed kills producing no draft, first20and further40same-type cap, new-level eligibility with delayed old20th/21stkills, and rematch reset. Replaced the obsolete3000Leafling/150draft expectation with3000Leafling/one-draft anti-farming coverage. Existing FIFO and terminal fixtures now earn20Leafling kills before a separate boss death. Income-card test samples fresh seeded runs instead of depending on repeatable cheap drafts. New model/codec quota case covers resume/takeover and new-level state; integrated npm run test:village passes27/27. Exact checks in session log.
