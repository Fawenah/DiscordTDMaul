# Art and client

## Browser density rendering - 2026-12-27

Implemented opt-in bounded Board timing/resource diagnostics, an isolated actual-Board stress harness, opaque static terrain geometry merging, global instanced creature model parts, and one actual render per animation callback. The model helper preserves all eight species' materials/local transforms and boss scale; interpolation, bar/status heights, slow/freeze visuals, camera, grid input and reduced-motion behavior retain their existing rules. Instances grow geometrically, clear unused slots on empty frames/rematch, and dispose only owned buffers; EnemyModels remains sole owner of shared geometry/materials. Terrain originals are released after a successful merge; transparent, hidden or custom render-order surfaces retain their own draw path.

Measured with 48 towers and 0/120/300/600 actual monsters: final draw calls 212/239/250/362 versus 2632/3368/4444/6328 before. At 600, software WebGL p95 frame interval 270 -> 133.5 ms, render-submission CPU 233.4 -> 19.3 ms, and received snapshots 17 -> 50 in roughly five seconds. The intermediate batching-only regression is retained and explained in performance.md. This benchmark uses recorded authoritative states, excludes full HUD/network transport and does not promise device capacity.

Verified 14 focused geometry/fixture/density/enemy-wave checks in 1.38 seconds and four built Chrome scenarios in 24.7 seconds (Fork takeover/refresh/multiple entrances, Thin map refresh, all creature/boss silhouettes and briefing, Wall/refund/slow icons). Creature screenshot inspected; no page errors. Full typecheck/build passes. No complete-match or external-device test. Remaining optimization candidates require profiling active status overlays/full HUD and real GPUs before combat or stat-cache rewrites.

## State stream reconstruction - 2026-12-27

Implemented protocol 12 reception through the shared SnapshotReceiver. Each new connection owns a fresh receiver; ordered full/patch messages reconstruct the same complete Snapshot consumed by the UI and board. Sequence mismatches request a single full sync while waiting; incompatible protocol retains the refresh message. Existing maps, cards, item equipment, inspection and effects need no presentation/rule changes. Scenario tooling now decodes the same stream.

Verified built Chrome card/item checkpoints, missing/idle recovery, transport resume/boot change, shutdown, and Fork six-seat takeover/refresh/multiple entrances. Five browser scenarios passed initially; Fork completed all gameplay assertions but its diagnostic screenshot stalled at both 30- and 60-second limits. Made that screenshot opt-in with CAPTURE_GAME_SCREENSHOTS=1; the unchanged gameplay assertions then passed in 11.2 seconds with no page errors. No new visual assets or visual design claims. Full formatting/typecheck pass; no complete-match or external-device test.

## Card value previews and wave briefing - 2026-12-27

Tower-affecting run cards now end with matching currently built own tower types and concise before/after values: damage, attacks per second, range, slow, speed aura, or the legendary base-bounty bonus. Chosen evolution names are retained. The shared build-stat helper applies existing seat cards and caps; capped stats explicitly say At cap. Footers explain that values precede instance items and nearby auras. Walls, other seats and unrelated cash/life/wave-income cards are excluded. A separate preview cache refreshes these rows on construction, sale and progression changes without rebuilding focused reward buttons.

The wave controls also expose the authoritative theme and a Wave briefing dialog with the current/upcoming wave name, description, creature counts and boss identity. The welcome notice now describes fifteen waves and three bosses. Shared definitions provide creature labels.

Verified five focused pure-helper checks, integrated TypeScript typecheck, production Vite build, and one 4.3-second browser case covering footer placement, values, own Watchtower and removal after sale while the offer persists. Screenshot saved to test-results/card-value-previews.png. Broader wave behavior and integrated documentation are owned by the overseer; no complete match was replayed.

## Map-defined seats and ownership colors — 2026-12-27

Implemented map-driven player-count choices for both camp creation and host capacity changes. Changing maps preserves an already valid choice; otherwise the picker prefers two seats when supported, then the first supported count. The server snapshot supplies in-room counts and seat labels. Seat numbering now extends beyond the original two seats.

A shared nine-color palette supplies matching terrain, tower ownership, seat-card borders and legend swatches. The original green/terracotta colors and first two zone labels remain. The legend includes every map build zone, labels its player number, and marks inactive zones with the existing striped no-building surface. Additional zone boundaries use darker variants of their own color. Existing spawn and goal rendering already iterates all map markers.

Verified `npm run typecheck` against the integrated workspace; changed client files formatted with Prettier. The overseer owns the focused expanded-map multiplayer/browser check. No full match replay or physical-device checks were run by this workstream.

## 2026-12-27 — Overhead status icons and Wall controls

Implemented shared, original CanvasTexture icons on camera-facing sprites above monsters: blue hourglass for slow, orange flame for burning and white snowflake for freeze. Concurrent statuses form a centered row above the health bar; freeze/slow can coexist. The shared status helper uses authoritative slow sources/timers and active ground fire/Fire Bell areas, so continuous fire is visible without a lingering burn timer. Text counts use the same helper and explain icon meanings. Three textures/materials are reused across creatures and disposed with the board; markers are static with reduced motion. The existing slow ring/freeze body cue remains, and the old redundant burning cone was removed.

Wall has a five-gold button, a low stone barricade model and plain blocker description. Button layout fits five choices responsively. No fake continuous effect, range ring, empty evolution section or item targets are shown for Walls. Client build-stat previews ignore all modifiers for Wall. Focused shared-camp browser check passed in 7.7 seconds, covering purchase/refund/rebuild, spectator restrictions, path-panel omission and live slow icons; screenshot inspected. Production build/typecheck and formatting pass. Burning/frozen coexistence and continuous fire are covered by two small helper checks; a full evolved-enemy match was not replayed.

2026-12-27: added a server-backed map picker to camp creation, with dimensions, supported seat counts, loading/error/retry feedback and the original map as default. Joining uses the camp's snapshot map regardless of the creation picker. Existing board framing, build-zone rendering, map heading and keyboard bounds follow the selected map. Targeted two-browser Thin-map creation/join/build/refresh scenario passes; production build/typecheck and visual inspection pass. No full match replay needed.

Owner: client/art workstream. Status: milestones 1–2 procedural client implemented and verified locally.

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

Implemented a Three.js orthographic isometric board with procedural terrain, walls, colored zones, spawn ring, cottage goal, and timber towers. Auto-framing, scroll zoom, reset, hover feedback, build/sell, and WebGL fallback are present. Pan and detailed art are not implemented yet. Escape cancels item targeting.

The DOM UI supports create/join links, names, solo/two-seat capacity, spectators, claim/release, reservation countdowns, inherited economy, copy invitation, refresh recovery, leave/rejoin, and reconnect controls. Keyboard coordinate inputs provide board actions without pointer picking. User names render as text, not HTML. No external fonts/assets are fetched.

Added original small woodland creatures, a bounded per-entity snapshot interpolation queue, creature/tower health bars, hover tower range, and a fixed pool of cosmetic shot/breach lines. Meshes persist across gameplay snapshots. Entity visuals reconcile from authoritative state; transient effects never decide kills/damage. Interpolation holds at missing data and snaps across turns to avoid cutting maze corners. Reduced-motion mode uses authoritative positions and omits attack effects. Idle boards avoid continuous rendering.

The HUD shows shared lives, wave/phase, live/incoming creatures, breach count, kills/leaks, host start, seated-player wave start, pause/errors, victory/defeat, and seated-host rematch. Capacity locks after start, finished-match building is disabled, and spectators cannot issue gameplay actions. Complete real-time browser victory/defeat, combat refresh, and mid-wave takeover are covered in the gameplay checks.

Verified three independent browser contexts sharing the board/transferring seats; solo starts downstream; invalid placement preserves gold; refresh restores identity/assets; leave/recreate works. Tests passed against Vite and the built app. Screenshot visually inspected at 1440px width. Touch, physical-device LAN, public internet, pan, and Discord sizing remain unverified/deferred.

- Complete: shared cell/entity/seat contracts, procedural board, DOM lobby, authoritative interaction.
- Complete: creature interpolation, wave/lives HUD, damage/health feedback, terminal screens and rematch.
- Complete stage 2.1 A: four tower choices with prices/descriptions and distinct procedural silhouettes; selected range previews; bounded splash rings; blue slowed-creature rings and gold boosted-tower rings. Hover or keyboard inspection shows authoritative current/base stats, aura source, range, owner, and refund. Spectators can edit coordinates and inspect while mutation controls stay disabled.
- Interaction refinement: individual tower buttons replace the dropdown, with original CSS icons, price/role labels, pressed state, keyboard focus, and responsive two-column layout on narrow screens. Aura previews highlight eligible own-seat grid squares using server-equivalent center distance, excluding the source and occupied support cells; other ranges keep circles. Highlight meshes reuse geometry/materials and a growing pool, hidden on pointer leave and disposed with the board.
- Economy feedback: the seat's gold updates with authoritative final-hit income during combat. The rules notice explains the default 2-gold bounty for the killing tower's seat plus 20-gold completion bonus for every active seat. Browser economy checks account for current kills and verify refresh/takeover rather than assuming funds stay fixed throughout a wave.
- Build-zone clarity: stronger green/terracotta surfaces identify seats 1/2, outlined only along zone edges. Unbuildable paths use grey stone with diagonal stripes, and permanent walls use raised grey stone. Inactive zones use the no-build surface. The legend labels both players, paths, walls, and inactive High meadow in solo. Empty-cell inspection identifies zone ownership, shared paths, inactive zones, permanent walls, and out-of-map input. Rendering follows the map's explicit build-zone data and active capacity; placement rules are unchanged.
- Implemented stage 2.1 B/C client: [three-card choice panel](run-progression.md), ten-second automatic intermissions, choices available through the following wave, boss item/evolution rewards, and manual seat item storage/equipment. Preserve map access and keyboard controls during selection; no forced drag-and-drop or long reveal animations.
- Expand viewport and keyboard/touch checks; preserve readable ownership during combat.
- Add pan/cancel behavior before detailed art, when gameplay interaction needs it.

Official references checked by coordinator 2026-12-26: [scene setup](https://threejs.org/manual/pages/creating-a-scene.html), [orthographic camera](https://threejs.org/docs/pages/OrthographicCamera.html). Orthographic projection keeps apparent object size constant across depth, useful for the grid.

## Run progression client — 2026-12-26

Implemented six-wave run presentation and a ten-second automatic intermission. Three individual cards show name, effect, and scope. Offers remain visible and selectable during the following wave, with its end as the deadline and a random choice if missed. The next-wave countdown follows authoritative ticks and visibly freezes during no-controller pause; during combat the UI shows the wave deadline rather than a misleading countdown. Only wave 1 keeps a manual start. Existing keyboard placement and map access remain available while selecting. Reward buttons rebuild when offer ID or available choices change, preserving focused cards across other snapshots.

Boss rewards display items and tower evolution choices. Item reward choices always enter storage. Visible inventory buttons select an item, then a board click equips it to an own compatible tower with an empty slot. There are no coordinate dropdowns. The sidebar lists every seat's card ranks, chosen paths, and last manual/random reward. Item storage lists each instance as a button with its effect. The selected button stays visibly pressed across ordinary snapshots; a targeting notice explains the action, with Cancel and Escape. Foreign, incompatible, occupied and empty targets preserve the selection and consume nothing. Switching to build, sell or another tower type cancels item mode; consumption, seat changes and rematches clear it. Keyboard grid actions and Inspect at cell also assign the selected item. Spectators see disabled item buttons. Board hover marks compatible owned empty targets green. Building never equips stored items automatically. Equipped items stay attached until sale returns them to storage; tower destruction loses them. Spectators inspect storage and the downstream seat's offer but cannot mutate either. Takeover and refresh reconstruct from snapshots; rematch clears the display.

Tower buttons adopt the acquired evolution name; inspection shows the path, equipped item, current/base health and range, and actual derived aura strength. No repair stat is shown because health/repair rewards have been removed. Evolved towers gain an original pennant and equipped towers a mint crystal marker. Boss creatures use a distinct warm-red body material, enlarged silhouette, and persistent health bar. Shared resources are disposed with the board; reduced-motion behavior is retained. Splash rings use authoritative event radius. Placement range previews include owned generic/specific card and path range bonuses capped at eight; built tower previews use authoritative derived stats.

Prior protocol-5 validation included full six-wave browser runs. For the revised client, production build/typecheck and two targeted checkpoint browser scenarios pass, including rarity labels, tower attributes, item-then-tower clicks, invalid targets, spectator restrictions, cancellation, sale/re-equipment and refresh. Full matches were deliberately not rerun. Exact integrated results are recorded in the session log. Balance, small-screen usability, physical devices, public hosting, and Discord remain later checks.

## Faster iteration and reward/inventory refinement — 2026-12-26

Implemented common/uncommon/rare/epic card labels, numeric tier effects from shared definitions, and distinct tier colors (with text labels). Progression summaries include rarity so collected tiers are distinguishable. Card/item descriptions now cover lives and seat income instead of tower durability. Tower selection buttons display current new-build damage, attacks per second, range, and splash/slow/aura effect. A shared client build-stat helper applies seat cards and evolution with simulation caps and supplies placement range previews. The explanatory line states these values precede instance items and nearby positional auras; built-tower inspection remains authoritative.

Validation: `npm run typecheck` passes with the revised contracts. Client files formatted with Prettier. The overseer owns targeted checkpoint browser checks; no complete real-time match suite was run for these UI changes. Touch and small-screen interaction remain future playtests.

## Ability evolutions and path planning — 2026-12-26

Implemented the protocol-7 client for ability-based branches: Rapid Fire/Ember Watchtower, Cinder/Frost Lobber, Ice/Fire Bell and Bounty/War Chime. Tower buttons retain their current build statistics and append the selected ability description; individual inspection includes authoritative aura damage/income, retained slow, Fire Bell damage and full selected-path mechanics. Shared item descriptions follow the revised single-tower bounty rules. Legendary card badges have a separate gold treatment and an explicit text label.

The collapsible **Evolution paths** panel lists both branches for all four tower types. It exposes selected, locked, missing-prerequisite and available states, lists exact base/build-history/path requirements and dependent unlocks, and explains that selection still happens only through boss rewards. It follows the controller's own seat; spectators can inspect a tower to view its seat's tree. Ordinary snapshots preserve the expanded panel and its DOM when eligibility has not changed. Historical Wind chime construction survives sale through server `builtTypes`; other prerequisites use the selected seat paths.

Added static original effect indicators: orange ember above burning creatures, an ice crystal around frozen creatures, pale-blue chilled rings and orange fire-patch discs. The textual live effect summary supplies counts and explains the visual legend. Ground-patch meshes are reused (the simulation limits patches to 64); marker geometry/materials are shared and disposed with the board. Reduced motion keeps static status information and disables existing transient attack motion; no assets or external tools were added.

Validation: changed client files formatted with Prettier and `npm run typecheck` passes with the integrated protocol-7 contracts. Overseer owns targeted checkpoint integration; no full match/browser suite was run by this workstream.


## Evolution tree display ? 2026-12-27

Replaced the sidebar list with a full-width collapsible evolution tree below the board and sidebar, as requested. Four illustrated base nodes each fork into two connected evolution nodes. Existing eligibility, selected and locked states remain seat-specific, with text labels and a legend. Cross-tower prerequisites are clickable links to the required base or evolution, with a highlighted destination. Selection remains in boss rewards. On narrow screens the tree uses one column of tower families and scrolls inside its own region. No simulation or protocol changes.

Verified production build/typecheck, existing short two-browser Wall/status check (6.8 seconds, including four evolution groups), and a direct 390px browser check of contained horizontal scrolling, placement below the board, eight branches and Fire Bell prerequisite navigation. Desktop screenshot inspected. No full match or simulation suite rerun.


## Viewport game interface - 2026-12-27

Replaced the scrolling match page with a viewport-sized game shell. Compact header/HUD displays village lives, wave, incoming/on-path counts, kills/escapes, connection and seat gold. Board receives the remaining height; bottom dock exposes tower buttons and attributes, build/inspect/sell/reset tools and item storage. Narrow screens scroll build choices and inventory internally. The welcome page keeps its existing layout. New game-ui.ts owns match markup and native menu wiring; game.css scopes the game layout.

Camp & friends, evolution tree, run upgrades, guide/legend and keyboard Grid tools now live in accessible native dialogs. Escape closes and restores focus; matches continue while menus are open. Contextual details pin on click, show authoritative tower stats/effects/items and offer own-tower sale; Inspect examines cells without building, including spectators and finished matches. Grid tools mirror inspection and command feedback inside the modal. Reward tray appears over the board, can be hidden with Later and reopened without rerolling or changing the server deadline. Intermission time stays in the HUD. Toasts expire, while connection status and errors remain available through their normal controls.

Verified seven distinct focused browser scenarios across two batches: desktop/390px no-overflow layout, every menu and Escape/focus return, contextual/grid inspection, spectator claim/release, reward hide/reopen/selection, both short card/item checkpoints, Wall/status integration, Fork six-seat takeover/reconnect/multiple entrances and Thin map retention. Initial five passed in 34.7 seconds; final UI/maps batch of four passed in 50.4 seconds (two UI cases repeated after final refinements). Desktop, narrow, reward and six-seat screenshots inspected. Production build/typecheck, formatting and whitespace checks pass. Broad browser suites were adapted to real menu controls but not run; no full match, balance or remote-device test.


## Creature silhouettes and fifteen-wave briefing - 2026-12-27

Added original static low-poly models shared by species: teal lean Gale runners with swept ears/tail, broad slate Pebbleback shells, sprouting green Mosslings, amber-crested Emberlings, and three bosses with branching antlers, mushroom caps or plated ember crests. Shared geometry/materials are disposed with the board. Existing active slow/burn/freeze rows and persistent boss health bars remain, raised above the taller boss silhouettes. Wave briefing lists current/upcoming named packs, counts, boss and a concise trait guide. Mobile wave controls wrap to keep briefing, countdown and reward reopening reachable.

Verified combined six-entrance creature fixture in Chrome, inspected live variants and briefing screenshots. Card footer screenshot inspected: readable tower names and Dmg/Atk/s/Range/Slow/Speed aura changes below the reward description, with caps and before-items/auras note. Unit checks cover rarity, existing cards, ownership, Walls, scopes, caps and sale refresh. Four targeted browser cases passed across card preview (4.3 seconds) and final creature/HUD/mobile/reward batch (3 cases, 19 seconds). Production build/typecheck and formatting pass. Fifteen-wave balance and physical-device readability remain real-player checks.

## Remote-play recovery interface - 2026-12-27

Implemented persistent recovery feedback for temporary network loss, missing/idle-expired camps, incompatible versions, unavailable resume credentials and announced server shutdown. Automatic reconnect remains bounded to 30 attempts at two-second intervals, displays attempt progress and retains existing 60-second seat resumption. A per-camp server boot ID detects a known restart; generic network failures never claim one. Idle/shutdown notices stop pointless retries and clear stale camp credentials. The recovery panel closes native menus so its actions remain reachable. Choose a new camp clears URL, room and stale tokens, preserves the player name and reloads maps; creation still requires the user's Create action. Raw SDK errors/credentials are not displayed.

Verified build/typecheck, one focused error-classifier unit check, and three real-server browser scenarios in 9.6 seconds: missing/idle camp recovery without automatic creation; transport interruption preserving player token and downstream seat followed by changed-boot detection; graceful shutdown closing an open menu and explaining lost in-memory run. Desktop shutdown screenshot inspected. Final text refinement removes stale welcome feedback and labels ended camps consistently; subsequent typecheck passed. No full match or remote-device test.

## Individual upgrades and local workbench - 2026-12-27

Pinned own-tower inspection now shows level, next price, compact effective stat changes and an Upgrade button with funds/cap/connection/terminal feedback. Walls/foreign/spectator/hover-only inspections cannot upgrade. Buttons bind the pinned tower ID. Sale shows investment-aware refund. New-build stats and card footer explicitly describe level-1 values; inspection reflects individual power including evolved fire descriptions.

A separate tools/balance-workbench UI supports presets/maps/seeds/seats, paused setup, speed control, normal build/inspect/upgrade/sell/cards/item interactions, wave/tower/seat result tables and JSON export. Clear test-budget/fresh-progression/reset limitations distinguish experiments from a normal run. Three final browser checks passed in 18.8 seconds: upgrades/refresh/takeover/refund/neighbour isolation, support/funds previews, and workbench boss/load/pause/4x/reset/export. Production build/typecheck passed. Next: use the workbench to tune; support-effect uptime and weaker-device visual testing remain future work.

## Difficulty selection explanation - 2026-12-27

Camp creation and the friends menu explain that selected player count scales monster numbers and boss health even with empty seats, and locks at match start. Existing wave briefing receives scaled species counts from the server. Fork browser checkpoint verifies36ordinary monsters for six selected seats with only two connected controllers, including prior takeover/refresh behavior. No renderer changes.

## Competitive interface and camera alignment - 2026-12-27

Added Team/Competitive selector filtering shipped maps, contextual mode guidance, own-lane life HUD and always-visible lane standings with eliminated wave/winner status. Inactive/eliminated seats have read-only gameplay controls; takeover/rematch retain their roles. Competitive waves display Endless; life reward descriptions refer to own lane. Workbench selected-seat life text supports competitive snapshots.

Changed Board.resetView camera from(18,23,18) to(3,26,26): roughly7degrees yaw rather than45degrees, with elevated3D view retained. Orthographic auto-fit, zoom, reset and raycast placement still use the same camera. Updated existing mouse projection helper. Visually inspected Five Quiet Valleys screenshot at1440x960; all five lanes fit with clear outer lanes. New short browser case builds via real clicks in lanes1and5 and verifies per-player elimination/inactive slots/winner. Existing card and boss/item-click cases also pass. Scope adds no camera rotation UI or simulation changes for camera adjustment.

## Tuning value presentation - 2026-12-28

Damage/card tuning flows through shared definitions into buttons, inspection, paid upgrades and reward footers; no new UI interaction. Focused browser checks verify Watchtower7to8.4 paid preview, takeover/refund/neighbour isolation, workbench current stats and card footer updates after sale. Updated stale footer wording assertion to current Level1 note. Existing browser numeric expectations aligned; no broad browser replay. See balance-tuning.md for values and sample limitations.

## Reward reroll controls - 2026-12-28

Reward panel has Reroll with remaining uses and help explaining3shared uses perrun/no deadline extension. Run upgrades displays remaining budget. Pending rerolls disable both the button and old choices, tied to the captured offerID; guards clear on updatedoffer/rejection/timeout/disconnect. Spectators/inactive/eliminated/terminal/disconnected/zero-budget cannot reroll. Hiding/reopening/refresh preserves budget. Preview fallback progression includes the new requiredfield. Workbench exposes the same action and budget through its local UI.

Two final built Chrome cases pass: ordinary doubleclick spends once, same deadline/countdown, hide/reopen/refresh and exhaustion; bossreroll keeps an evolution and summary remainder. No broad browser replay. Protocol15; refresh older clients. Exact verification in session-log.md.


## Cozy woodland presentation slice - 2026-12-28

Implemented original leafy timber Watchtower, mossy timber Stone Lobber and seed-pod Leafling. Towers expose aim/action pivots and merge rigid parts into three vertex-colored meshes each; the Watchtower lantern keeps restrained separate emission. Leaflings have deterministic small walk bob/squash, frozen/idle stop stride, and per-instance hit tints never modify shared materials. Other species keep their current models with facing/hit feedback. Board retains shared creature batches, camera, interpolation and one render per animation callback.

Replaced line shots/rings with pools capped at 28 projectiles and 12 bursts: arrows, arcing stones, restrained impact/defeat/build/paid-upgrade/breach rings and motes. Visual time freezes with pause/hidden state; reduced motion removes transient animation while status/health stay readable. Sound dialog stores mute/volume preferences. GameAudio gesture loading, eight-voice cap, cooldown/history/reconnect handling and competitive lane isolation are prepared. Four generated Sound effects could not be saved because the session lacked the supported download/nonterminal transfer tool. No clips were auditioned or substituted; soundAssetsReady remains false and UI clearly says files are pending. See presentation.md for retrieval/completion.

Three distinct focused browser cases passed: woodland combat/reduced-motion/settings refresh; existing boss item-to-tower click/sale flow; desktop/390px HUD/menu focus/seat controls including Sound. Final merged-model presentation and viewport batch passed 2/2 in 23.2s. Combat screenshots visually inspected. All 19 focused unit checks, build/typecheck, formatting and whitespace checks pass. Final native 600-creature sample: 376 draw calls, 4.3ms p95 frame interval, 3.9ms p95 render CPU, 30/30 snapshots, RTX 4090. These short isolated samples do not establish weaker-device/full-HUD capacity. Next: download/review actual effects, then review this first slice before support/evolution/boss/environment expansion.


## Seat-focused camera and supplied sound files - 2026-12-28

Board now centers and fits the controlled seat's zone using cell bounds plus competitive spawn/goal approaches. Original camera offset/angle is retained relative to that center. Claim/change/map transitions reset zoom; refresh reconstructs the own-zone view. Ordinary snapshots preserve scroll zoom and full-map choice. Show full map/Focus my zone exposes overview without changing build permissions. Spectators get full-map framing; terminal/eliminated seats retain focused inspection. Main passes owned seat separately from the permission-driven tool mode. Balance workbench benefits from selected-seat framing through the shared Board.

Four user-provided original WAV/DAT pairs were found in art-source, with the audio subfolder initially empty. Audio delegate preserved sources and prepared runtime WAV copies with conservative silence trimming, 3/15ms fades and matched -10dBFS peaks. Runtime files total 496132 bytes; PCM level/duration checks and real browser decoding/playback-start checks pass. DAT files stay outside public assets and are ignored by Git. Sound preferences now control actual runtime effects. No audible review is claimed because audio input is unavailable to this model; human mix feedback remains useful. Mapping and measurements are in art-source/audio/README.md.

Ten focused camera/audio checks passed. Browser checks passed for actual WAV loading/decoding/playback/mute/preferences (9.9s), prior boss item click/sale flow (14.5s), expanded competitive focus/overview/seat changes/refresh/terminal inspection (13.8s), and desktop/390px menus/layout (12.4s). Final competitive screenshot inspected: own lane centered with same angle, adjacent context may remain visible in wide screens. Production build/typecheck passed. No broad simulation or density rerun for this framing/audio increment. Exact commands and setup issues are in session-log.md.

## Village Wars client interface - 2026-12-28

Implemented the third camp mode with map filtering and send/economy/reward guidance. Village Wars uses individual lane lives, standings and mutation permissions, while replacing wave controls/briefing with an authoritative income countdown. An initially expanded, collapsible send tray keeps all eight monster buttons directly available in a horizontally scrolling row, with cost, permanent income gain and species traits. It displays the server-selected target, income/payment timer, shared boss cooldown, sent-kill card progress and pending reward count. Spectators, inactive/eliminated lanes, disconnected/paused/finished matches, insufficient gold and boss cooldown disable sending. The client submits only the monster type.

Rewards retain the existing offer UI and shared reroll guards. Village Wars shows remaining authoritative ticks as seconds, pending reward count and the sent-kill/boss source instead of wave deadlines. Lane-life and 15-second income descriptions adapt existing card/item text without changing catalogue rules. Existing build, inspection, inventory, camera and audio workflows are preserved.

Verified TypeScript check (`npm run typecheck`) after formatting the five changed/new client and browser files. Added focused real-server `tests/browser/village-wars.spec.ts` covering mode/map creation, two-seat targeting, initial income/timer, send cost/income/progress, spectator controls and 390px contained scrolling/board height. Browser execution awaits the integrated systems/server build; no full match or remote playtest is claimed. Overseer owns integrated build and final runnable/browser checks.

Village Wars follow-up: added a second focused real-server browser case using explicit fast-combat test options (1000 starting gold, high Watchtower damage/range and minimum attack interval). It builds source evolution prerequisites and a rival defender through Grid tools, sends a boss, checks sent-kill attribution/boss item-and-evolution choices/seconds deadline/shared cooldown, rerolls without deadline movement, selects the evolution, then sends 19 paced ordinary monsters to check the 20-kill ordinary-card threshold and selection. Formatting and TypeScript pass; browser execution remains assigned to the overseer.


Village Wars integration verified by overseer: built Chrome creation/send/per-seat target and390px containment passed; desktop/mobile screenshots inspected. A second real-server case passed26.5seconds with source-owned boss spoils, guaranteed evolution, preserved reroll tickdeadline/sharedcooldown and19additional sent deaths producing the ordinary20-killcard. Existing Competitive outer-lane/seat changes/winner and Team card UI checkpoints also pass. Mode-specific welcome notice replaces the old universal wave description, and guide text distinguishes per-period income cards from equipped-tower kill items. An integration encoding error was corrected and the build/Village browser checks repeated. Exact checks and historical unrelated test failures are in session-log.md. Prices/pressure remain preliminary.


## Village Wars life stealing guide - 2026-12-30

Updated the in-game guide to explain original-sender multiplayer life stealing, self-returning sends, solo life loss and eliminated-source denial. Existing authoritative seatLives replication and HUD render the new totals; simulation raises maxLives when gains exceed it. Production build/typecheck passes. No browser replay for this text and server-rules change.


## Monster and tower type upgrade controls - 2026-12-30

Village tray now shows own monster level and exact upgrade price, and scaled send prices/income/HP/speed plus trait tooltips and per-species current-level spoils status. Upgrade help states no income on purchase, future sends only and cooldown/spoils reset. Boss indicator shows remaining cooldown or duration after the next boss. Buttons follow current seat/phase/pause/funds.

Run upgrades contains a target-level picker and total upgrade price for each non-Wall tower type in all modes, with current minimum, affected tower count and full future construction cost. Selection remains stable across snapshots. Target increase upgrades all eligible owned instances through server action; buttons honor permissions and funds. Shared price helpers update dock build prices and minimum-level stats. Card previews retain level1 values; inspection retains individual upgrades and actual sale quotes. Added menu feedback for rejected purchases and replaced stale default sale15gold text with Sell tower. Guide and welcome descriptions now explain per-species/per-level spoils.

Four distinct built Chrome cases passed: bulk purchase/future build/inspect/refresh in Team, Competitive and Village, plus Village monster level/cooldown reset/scaled prices/unchanged upgrade income, spectator denial and390px layouts. Mobile screenshots were inspected; board remains usable and page has no overflow. A first30second Village browser timeout passed in10.6seconds when isolated with trace; final retest result recorded in session log. Broader gameplay/balance and physical-device review remain outstanding.


Final UI follow-up: corrected the new browser test to await the actual room invitation and spectator panel before proceeding, resolving its asynchronous creation race. Final built Chrome four-case upgrade-controls file passes4/4 in53.9seconds, including all three game modes and the monster/mobile case9.8seconds. Exact failure/retest history is in session-log.md.


## Minimum upgrades in the tower picker - 2026-12-30

Implemented compact standalone buttons below each non-Wall tower button, displaying next minimum level and exact aggregate cost (for example, up arrow Lv2 /20g). Clicking uses minimum+1 and preserves selected build type. Prices and affordability update from snapshots; spectators/eliminated/terminal seats and maximum level disable the button. Tooltip includes affected count and future full build cost; accessible label names the tower type, next level and price. Removed target selectors, old Run upgrades section and its unused CSS. Each tile and upgrade share a column in existing horizontal narrow-screen scrolling. Guide/README/current workbench note updated. Protocol and simulation rules remain unchanged. Exact build/browser checks in session-log.md.


## Compact Wall conversion controls - 2026-12-30

Added a compact Walls-to-tower button next to each non-Wall type's minimum upgrade below its build tile. Buttons display total current net price and provide count/type/current-minimum/refund/health/future-Wall tooltips plus descriptive accessible names. Disabled for no own Walls, insufficient funds or unavailable gameplay permissions. Both actions share a small grid row so the mobile dock retains height. Conversion preserves the selected build tool. Board tower rebuild key now includes type, so same-ID server patches immediately replace Wall meshes with the destination model. No persistent Wall conversion mode exists. New browser cases exercise4Walls to Watchtowers, four newly built Walls to Lobbers, later ordinary Wall price, inspection/refresh and desktop/390px layout. Final results and screenshots in session-log.md.


## Per-type card progress - 2026-12-30

Send buttons now show CardN/20 or Card earned at the current monster level; tray summary shows completed quotas out of8send types alongside total sent deaths and pending rewards. Type-specific tooltips include quota state; guide, welcome, reward notices and current docs explain one draft per type/level. Existing sends stay available after their card quota completes. Mobile screenshot inspected with readable wrapped progress and contained tray scrolling. Both built Chrome Village browser cases pass, including19/20without a draft,20thsame-type draft with three choices, earned state after another send, first-kill boss spoils/reroll deadline, spectator controls and390px layout. Exact validation in session log.
## Multiplayer start and inactive lane clarity - 2026-12-30

Empty post-start Competitive/Village lanes now display Inactive this match with recovery help rather than misleading Available status. Preparation shows claimed-lane count, join-before-start instructions and Start solo/Start with N players when capacity is underfilled. Active Village help explains the locked starting roster. Phase participates in seat render invalidation. Built Chrome independent-context tests verify pre-start Lane 2 admission and reciprocal targets, plus late Lane 2 lockout and released Lane 1 takeover. Screenshot visually inspected; no browser errors. Exact verification in session-log.md.

## Current lives only - 2026-12-30

HUD and lane standings now display the current count as N lives, without the changing maximum. Initial HUD markup and existing browser expectations match; the progress indicator uses current-count accessible value text. No rules or protocol change. Production build/typecheck and focused formatting pass.
