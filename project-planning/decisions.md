# Decisions and open questions

2026-12-28 Village Wars: add an independent `village-wars` mode/catalog entry reusing Five Quiet Valleys geometry. Simulation owns ring order, send prices/traits/caps, income, relays, eliminations and sender rewards. Protocol16 adds strict sendMonster(monsterType), optional enemy senderSeatId, root villageWars state and tick-based offer deadlines; transport accepts no client costs/targets/stats. Starting occupied/reserved seats form the sorted ring; disconnected seats stay, eliminated seats are skipped, solo loops to self. Relay retains remaining health and original sender, resets transient effects, and costs one life per goal including bosses. Existing defender kill gold remains. Start80gold, income10 every15s, ordinary sends5/10/15/20/25 and+1..5income, bosses100/175/250 with shared60s cooldown. Every20 sent deaths earns cards, bossdeath also earns spoils. FIFO offers get30seconds each, with random expiry and bounded-queue automatic resolution preserving earned rewards. Existing wave-income bonuses apply per income period. Last survivor wins; eliminated towers/effects are removed, income stops, terminal pending drafts clear. Values/defaults are an initial interpretation to playtest, not proven balance. Existing Team/Competitive rules remain. The wave workbench excludes this mode until its send experiment interface is implemented.

2026-12-28 follow-up: user supplied the four original sound pairs, completing the file-delivery blocker below. Runtime WAV copies are technically reviewed, trimmed/faded/level matched and enabled; originals and private DAT state stay in art-source, with DAT files ignored by Git. Audible mix review remains player feedback. Camera defaults to the occupied seat's zone and includes competitive lane endpoints, with a full-map toggle and spectator overview. Keep camera focus independent of build permissions so eliminated/finished seats retain their lane for inspection. Seat/map changes reset framing and zoom; ordinary state updates preserve the chosen view. Rules and protocol remain unchanged.

2026-12-28 presentation decision: begin with a bounded Watchtower/Stone Lobber/Leafling slice using original woodland miniatures, cosmetic motion and pooled effects in Three.js. Merge rigid tower assemblies with vertex colors while preserving aim/action pivots; keep creature instancing. Follow reduced-motion preferences and pause without visual catch-up. Sound uses generated one-shot WAVs only, gesture activation, persisted mute/volume, eight-voice cap and cooldowns. Four Sound clips were generated but could not be saved with the tools available in this session. Keep soundAssetsReady false and show the pending notice until the existing clips are downloaded and reviewed; do not substitute or regenerate them. No gameplay/protocol changes. See presentation.md for art scope and asset completion steps.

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

## Competitive survival and camera alignment - 2026-12-27

User confirmed last survivor wins, solo until elimination and stronger waves beyond15. Mode belongs to map metadata; team remains default. Competitive starts with occupied/reserved seats frozen as roster, unused lanes inactive. Each alive lane receives equal unscaled base waves and one boss, and leaks/life cards affect its own lives. Elimination stops lane activity/income/mutations but preserves visible assets. Outcomes resolve after the tick; simultaneous final losses have no winner. Takeover inherits an existing lane. No connected surviving controller pauses the match. Endless cycles repeat the final five templates with1.25xhealth growth per cycle, capped1million before species modifiers. Protocol14 adds mode/seatLives/winnerSeatIds and map catalog modes; totalWaves0 meansendless. Strict competitive lane metadata enforces own-zone routes and disconnected components; shippedmap also has nine wall columns exceedingrange8.

Camera request: replace45degree diagonal with approximately6.6degree yaw, retaining an elevated3D view. Fixed position is(3,26,26), aimed at mapcenter. Dynamic orthographic fit and Reset view use this pose on all maps, including the workbench; mouse-projection helpers match. Visual screenshot and actual outer-lane placement confirm the wide map remains readable/clickable.

## Difficulty tuning - 2026-12-28

User feedback: too easy, reduce damage potential and steepen health especially after bosses. First pass sets Watchtower7/Lobber10 base damage (previous8/12), common Quickhands4%, Stoutammunition6%, Watchfulcraft9%, Heavystones8%. Raritymultipliers/weights, prices, paidlevels, income, support and ability values unchanged. Base HP now22/30/38/44/50/70/82/96/112/130/185/215/250/290/335; bosses350/900/2000. Team count/boss scaling and equal competitive per-lane encounters retain their rules. Default Watchtower simulation damage derives from the shared catalogue; explicit test/checkpoint overrides remain.

Fixed competitive health reset at repeated-act boundaries: cycleGrowth=max(1.25,lastTemplateHealth/firstTailHealth*1.4) rather than fixed1.25, so wave16 is469basehealth after335atwave15. Existing caps remain; growth is deterministic and bounded. Saved twelve isolated seeded comparisons before/after in balance-before/after-2026-12-28.json; they show opening viability and direction, not full-run balance. Reproduce current checkpoints with npm run balance:sample. Details/limitations in balance-tuning.md.

## Reward rerolls and pending boss choices - 2026-12-28

User requests: boss rewards must always include an evolution if eligible, and each player gets3rerolls usable on ordinary cards or boss spoils. Budget interpreted as3free uses per seat per run, shared across both reward kinds. NewofferID on reroll prevents stale-choice races; expirywave/kind/wave/intermission remain unchanged. Remaining budget inherits on reconnect/takeover and resets on rematch. Seed includes consumed-budget salt; initial offers with zero rerolls used retain their previous seeded distribution. Eligibility/rarity and boss item+evolution guarantees share one generator. Results can repeat when the pool is small.

Initial boss dealing already guaranteed an evolution; the gap was pending3validitems skipping refresh when new construction unlocked a variant. Construction now checks pending own offers; a newly eligible evolution replaces one item without moving the deadline or rerolling the other2choices. Removal retains the same guarantee if another variant remains. Ordinary offers stay stable when building new types. Chosen paths/current towers/prerequisites retain eligibility rules. Protocol15 adds rerollReward(offerId) and SeatProgression.rerollsRemaining; server validates strict shape/control/currentoffer and deduplicates normal commands.

2026-12-28 map adjustment: widen competitive lanes from6to7columns so both markers can align with the central fourth column. Keep15buildrows,9wallcolumns and outerborder; totalmap73x19. Lane starts1/17/33/49/65, spawn/goal x4/20/36/52/68 at y1/17. IDs/catalog/metadata and gameplay rules unchanged. Existing camps retain their creation-time map; use a new camp for the new layout.

2026-12-28 opening balance followup: firstfive too hard, particularly wave4. Pebbleback44baseHP combines1.35health/30%armor, requiring~85rawdirectdamage. New baseHP22/26/30/24/36 inwaves1-5; wave4 interval0.5to0.7, firstboss350to250. Keep speciestraits, counts, tower/card/economy and laterwaves as previouslytuned. A190gold mixeddefense funded by194normalgold availableafter3cleanwaves now clearswave4 withnocards in bothmodes; poorlayouts still leak. Saved first-pass sampler reports remain historical and are labelled; no fullrun balanceclaim.


2026-12-30 map adjustment: add two columns to every Five Quiet Valleys player area, from 7x15 to 9x15 (135 cells). Keep centered spawn/goal markers, 15 build rows, nine-column separators and outer borders. Board is now 83x19; lane starts 1/19/37/55/73, marker x coordinates 5/23/41/59/77. Village Wars inherits the shared geometry. Existing camps retain their creation-time layout; create a new camp after restarting the server. No tests or simulations requested for this change.


## Village Wars life stealing - 2026-12-30

User requested multiplayer life stealing and unchanged solo life loss. A match with at least two starting competitors transfers each leaked life to the original living sender, including bosses and later relays. Self-returning sends have no net effect; eliminated senders cannot receive lives or revive. Solo uses the starting roster, not selected capacity or connected-controller count. Gains may exceed starting lives; maxLives tracks the high-water mark for the existing HUD. Transfer precedes elimination/winner resolution. This supersedes the earlier Village Wars loss-only multiplayer rule. No protocol change is needed.


## Monster progression and tower minimum levels - 2026-12-30

Implemented protocol17: upgradeMonsters has no payload; upgradeTowerType carries only towerType and integer target level. All prices, stats, ownership, payments and reward eligibility remain simulation-owned. Per-seat minimumTowerLevels lives in progression; Village seat state carries monsterLevel, next upgrade cost, boss sends at this level and claimed current-level boss species. Sent creatures carry their level through relays and entity patches.

Initial monster tuning: level1 base catalogue; each added level doubles base HP, multiplies base send cost/income by1.5 (round up), and multiplies speed by1.05 up to2x base. Existing armor/regen/slow resistance multiply by1.1 per level, capped75%/10% per second/90%; absent traits remain absent. Existing earned income, sent creatures, bounty, freeze and breach rules retain their values. Upgrade cost is4times the highest current rounded send cost, initially1000 then1500 then2252, with no income granted. Use existing billion-gold bound and defensive level40 ceiling; unavailable upgrade cost is null when it exceeds that purse bound.

Successive boss sends set shared cooldowns1200/600/300/150/75/38/20ticks, minimum1second. Failed sends do not advance the count. Purchasing a monster level clears the current cooldown and resets the count. Boss spoils are awarded once per original sender, boss species and level when sent, not once per death. Historical claims remain to stop duplicate delayed old-level spoils; ordinary sent-kill card progress still counts every kill.

Tower type upgrades choose a target2..20 above the stored minimum and atomically charge all owned below-target instances the sum of their existing individual prices. Preserve higher-level towers, health, items and other types/seats. Reject full purchase if unaffordable or an instance cannot reach that target under existing attribute-cap rules. With zero matching towers the minimum costs0 now; every subsequent build pays base construction plus all levels from1to the minimum, recording that spend for refunds. Manual instance upgrades remain. Minimums survive refresh/takeover and reset on rematch. User's current gold40 and catalogue prices (including Wall3) were preserved. Late-game balance remains a player-review task.


## Compact minimum-level controls - 2026-12-30

User requested moving minimum tower upgrades out of Run upgrades to the tower picker, with only the next level and current cost. Implemented a separate compact button below each upgradeable tower button. It submits current minimum+1 through the existing authoritative upgradeTowerType action. Remove target selection and the old menu section; retain current pricing, future paid construction and server rules/protocol17. Tooltip names affected towers and future build price; accessible label names type, next level and total cost. Walls have no upgrade button.


## Convert current Wall batches - 2026-12-30

User requested all current own Walls be convertible to any non-Wall tower type, crediting Wall sale value and leaving future Wall builds ordinary. Implemented convertWalls(towerType) in protocol18, with strict shape/control validation and simulation-owned atomic pricing. Destination uses that seat's current minimum build level, full build plus paid-level price, and chosen evolution; deduct each Wall's existing getTowerRefund value. Preserve occupied tiles, IDs and current damage so conversions do not repair blockades or reset enemy breach targets. Higher already-built towers and other seats remain separate. Update built-type history and pending reward eligibility like new construction. No persistent conversion setting: each command targets only the current Wall batch. UI adds a compact conversion button next to each type's minimum-level button, including total cost and tooltip count. Renderer rebuild key now includes type for same-ID conversion patches.


## Ordinary Village card quotas - 2026-12-30

User requested one ordinary card set per monster type per monster level to stop cheapest-send card farming. Retain the existing20-kill threshold, tracked independently per original sender, species and send-time level. Award exactly one three-choice ordinary draft on reaching20; cap that key at20 thereafter. Types do not share progress. New monster levels expose fresh quotas while historical keys remain capped, so delayed old sends can finish only their own original-level quota. Each boss species has an ordinary20-kill quota alongside its independent first-death boss spoils. Kill bounty, send income and total sent-kill counts retain their rules. Reconnect/takeover preserve quotas; rematch resets them. Protocol19 replaces the obsolete aggregate cardProgress with current-level cardRewards entries (monsterType,kills,claimed). Send buttons show per-type progress or Card earned, with overall current-level completed quota count. This supersedes repeatable every20-global-kills ordinary drafts.
## Inactive lane admission clarity - 2026-12-30

Retain the frozen Competitive/Village starting roster: empty lanes cannot become new competitors mid-match, while released participating lanes support takeover. Reproduced the reported disabled Lane 2 after starting with only Lane 1 claimed; pre-start Lane 2 admission works. Label unused lanes Inactive this match rather than Available, explain recovery, show claimed-lane counts and Start solo/Start with N players before an underfilled start. LobbyModel now rejects inactive-lane claims with INACTIVE_LANE, matching client and simulation eligibility instead of allowing ownership without gameplay. No simulation or protocol change; protocol remains19.
