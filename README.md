# Woodland Maul (working title)

A multiplayer maze tower defense game, built for browsers first and a Discord Activity later. Players occupy seats, build defenses in their zones, and shape enemy routes through their mazes.

The implementation has a fifteen-wave team run for solo or map-supported groups up to six active players plus spectators, with upgrade cards, bosses at waves 5, 10 and 15, items, and tower evolution chains. Competitive survival supports up to five isolated lanes with individual lives and a last-survivor winner. **Village Wars** adds player-sent monsters, timed income and a surviving-neighbour ring on the same lane geometry. Git history and the [reference minimap](project-planning/wc3_maulTD_minimap_example_9players.jpg) remain.

Start with the [staged plan](project-planning/roadmap.md) and [decisions](project-planning/decisions.md). Workstream records:

- [Networking](project-planning/networking.md)
- [Game systems and maps](project-planning/game-systems.md)
- [Art and client](project-planning/art-and-client.md)
- [Session log](project-planning/session-log.md)
- [Run progression and tower variety](project-planning/run-progression.md)
- [Paid tower levels and local balance workbench](project-planning/balance-workbench.md)
- [Competitive survival and lane maps](project-planning/competitive-mode.md)

Implemented stack: TypeScript, Node.js, Colyseus, Vite, and Three.js. Create a camp with the selected map's supported player count, invite friends, spectate, and build/sell towers in your seat's zone. Fork in the Road supports one through six active seats; the original layouts support one or two. Refresh restores your seat; releasing it lets another player inherit its towers and gold. An unexpected disconnect reserves control for 60 seconds before takeover becomes available.

## Run locally

Use Node 24–26 and npm. Node v24.18.0 and npm 11.16.0 were used for validation.

```powershell
npm ci
npm run dev
```

Open http://localhost:5173. Create a camp, then open its invitation in another tab or browser. New connections spectate until they take an available seat. Credentials are stored per tab, so refreshing resumes that tab's player. Duplicating a tab can copy its credential; if the original is still connected, use **Join as a new spectator**.

The dev command runs Vite on port 5173 and the game server on 2567. Ctrl+C stops both. Browser HTTP/WebSocket requests go through Vite's `/multiplayer` proxy during development.

For friends on the same local network, open the **Network** URL printed by Vite on the host computer before creating the camp, then share that invitation. A `localhost` invitation only works on the host computer. The OS may need to allow Node on the private network. LAN access is supported by configuration but has not been tested from another physical device. Public internet hosting is a later milestone; nothing has been published.

## Play a match

The match screen fills the viewport. The top HUD shows lives, waves, enemies and your gold; the bottom dock holds tower buttons, build/inspect/sell tools and item storage. Click an existing tower to inspect it, or use **Inspect** to examine any tile without building. The contextual panel includes a sell button for your own tower. **Camp & friends** opens seats, invitations and capacity controls; **Evolutions**, **Run upgrades** and **Guide** open their own menus. Close a menu with its close button or Escape. Menus do not pause the match. **Grid tools** keeps keyboard coordinates available for testing and accessible placement.

Reward cards appear over the board. **Later** hides them so you can keep building; **Choose reward** reopens the same pending offer. The ten-second next-wave countdown remains in the HUD. Narrow screens scroll the build choices and item storage inside the dock rather than scrolling the whole page.

1. Choose **The Long Glade** (12×20), **The Long Glade (Thin)** (10×19), or **Fork In The Road** (27×36), select a supported number of active seats, then create a camp. Its creator gets **Village glade**, the downstream seat. Solo enables only this seat. The selected player count also sets difficulty: ordinary monster counts multiply by that number, including every species in mixed waves. Each boss remains singular with health multiplied by the same number. Empty seats, spectators and disconnects do not reduce difficulty, so you can select a multiplayer camp for a harder solo run. The host can adjust capacity before starting; it locks for the run. The map stays fixed for that camp, including refresh, takeover and rematch; joining guests inherit it. Fork supports six seats and six entrances into one village goal. Waves rotate the scaled population across every entrance without an additional entrance multiplier; each creature follows its entrance's assigned goal. The rotation resets on rematch.
2. Open **Camp & friends** to copy an invitation or take a seat. In a two-seat camp another player can take **High meadow**; Fork adds four more seats. Other connections can watch.
3. Click a tower button, then click a cell in your zone, or enter X/Y coordinates below the map. Each seat starts with 40 gold; defenses cost 10–25 gold and simple Walls cost 3. Buttons show current damage, attacks per second, range and effects, including seat cards and evolution. Item and nearby aura bonuses belong to individual built towers and appear in inspection.
4. The seated host clicks **Start match**. Active seats are now fixed until rematch. Any seated player clicks **Start wave 1** when ready. All later waves begin automatically after a **10-second intermission**.
5. Towers fire automatically. Creatures walk around towers when they can; a complete blockade makes them attack adjacent towers until they can get through. Permanent walls stay intact. Building over either end of a creature's current step is rejected.
6. Each ordinary creature kill immediately earns **2 gold for the seat whose tower lands the final hit**, including damage over time. Escaped creatures cost one shared life and give no gold. Bosses at waves 5, 10 and 15 carry larger bounties and cost three lives on escape. Survive fifteen waves to win; lose at zero lives. Completing a wave grants a **20-gold bonus to every active seat**, including vacant seats. **Sell** refunds 75% of the tower's price, rounded down.
7. After ordinary waves choose **one of three cards** for your seat; it upgrades existing and future matching towers for this run. After bosses at waves 5 and 10 choose an **item or tower evolution**; the final boss ends the team run. Boss offers always include an eligible evolution when one is available, including after rerolling or building a tower that unlocks one while the offer is open. Each seat has **three rerolls per run**, shared between ordinary cards and boss rewards; the reward panel shows how many remain. Rerolling preserves the deadline and does not reset the wave timer. You have until **the following wave ends** to choose, including during combat. An unchosen reward is selected randomly at that deadline. The 10-second wave break runs independently. Offers include generic rewards and rewards compatible with the towers that seat currently has built; selling the last tower of a type removes its unusable choices. Tower-affecting cards show matching built types and concise changes such as `Dmg: 7 → 7.42` at the bottom. These are level-1 tower values before items and nearby auras; capped values are labelled.
8. Item rewards enter visible **item storage**. Click an item, then click a compatible own tower with an empty slot. Cancel with Escape or the cancel button; invalid targets keep the item selected. Keyboard grid actions also support equipment. Items never equip automatically. To move an equipped item, **sell its tower**, returning that exact item to storage, then select and equip it elsewhere. Destruction loses the item. Evolution affects existing/future own towers of that type; choosing one branch excludes the other for this run.
9. Refresh to reconnect, or release a seat for a replacement to inherit its exact defenses, gold, cards, items, paths, and unresolved offer. Combat and reward countdowns pause when no seat has a connected controller, then resume without catching up on paused time.
10. After victory or defeat, the seated host can click **Start rematch**. It clears defenses, creatures, waves, economy and progression, gives the run a new reward seed, and preserves seats and the room invitation.

For a reproducible solo opening, build at grid cells **(2,12), (2,14), (2,16), (4,17)** before starting. This uses the initial 40 gold. Reinvest earned gold in additional defenses and select upgrades as the run progresses. Values are preliminary tuning. Tower attacks use distance and can fire across walls. Inspection shows base/current stats, equipped item, evolution, and aura source; bosses always show health bars. The HUD reports lives, wave, incoming creatures, kills, and escapes.

Build zones have outlined boundaries and distinct seat colours matching the legend, towers and seat cards. Green is Player 1 / Village glade, terracotta is Player 2 / High meadow; Fork adds four more colours. Striped grey tiles cannot be built on by anyone; raised stone tiles are permanent walls. Inactive zones are striped grey and remain walkable. Hover or use **Inspect at cell** to read the cell's zone or restriction.

Five ground creature types and three distinct bosses now appear across three themed acts. Open **Wave briefing** for the upcoming/current pack, its boss and a trait guide.

The first [woodland presentation slice](project-planning/presentation.md) adds leafy timber Watchtowers, mossy Stone Lobbers and seed-pod Leaflings, with aiming, walking, projectiles and soft impact feedback. Reduced-motion preferences suppress transient animation. Four soft woodland sound effects play after your first interaction; **Sound** saves mute/volume preferences. Runtime WAVs were checked for decoding, clipping and levels; listening feedback remains useful for the mix.

The camera centers and fits your seat's build zone, including competitive lane entrances and goals. Claiming or changing seats and refreshing restore your zone; elimination keeps your view on that lane. **Show full map** switches to an overview, and **Focus my zone** returns. Spectators see the full map. Scroll zoom and **Reset view** apply to the current view.

| Waves | Theme | Introductions and boss |
| --- | --- | --- |
| 1–5 | Meadow | Leaflings, fast/fragile Gale runners, mixed packs, armored Pebblebacks; Meadow Warden |
| 6–10 | Mosswood | Regenerating Mosslings, speed/recovery and armor/recovery combinations, denser packs; Moss Elder |
| 11–15 | Emberfall | Slow-resistant Emberlings, combined packs, all-five-species gauntlet; Ember Ancient |

Stone shells indicate direct-hit armor, leafy sprouts indicate regeneration, and amber crests indicate slow resistance. Burning and fire patches bypass armor; freezes still fully stop resistant creatures. Shared species profiles and each wave's base health/speed determine final values. All creatures follow the maze and use the same severe blockade-breach rules. These encounters are preliminary playtest tuning.

Four upgradeable tower types and a simple Wall are implemented:

| Tower | Cost / refund | Effect |
| --- | --- | --- |
| Watchtower | 10 / 7 | 7 damage every 0.65 seconds; range 3.2 |
| Stone lobber | 25 / 18 | 10 damage every 1.4 seconds; range 3.5; splash radius 1.25, up to 8 targets |
| Dew bell | 15 / 11 | Slows nearby creatures by 25%; range 2.5; no damage |
| Wind chime | 20 / 15 | Nearby own-seat attack towers fire 10% faster; range 2.5; no damage |
| Wall | 3 / 2 | Blocks paths only; 100 health, no attacks, upgrades or item slots |

Copies of the same support effect do not stack. Auras affect only their seat's attack towers; slowed creatures naturally help the whole team. Sale or destruction removes the effect. Hover or use **Inspect at cell** to see current stats, aura source, and refund. Aura placement/hover previews highlight affected grid squares in gold, restricted to the source seat; other active tower ranges remain circles. Walls show no range preview. Gold rings mark boosted towers and splash impacts show their area. Monsters carry overhead status icons: **blue hourglass = slowed**, **orange flame = burning**, **snowflake = frozen**. Multiple active effects appear together. Ground fire and Fire Bell damage also show burning; the textual effect count/legend explains the icons.

Open **Evolutions** to see each tower's two branches, prerequisites, availability, selected path and locked alternative. Rapid Fire Watchtowers require having built your own Wind Chime. Fire Bells unlock burning Watchtowers and Cinder Lobbers; Ice Bells unlock Frost Lobbers. Bells retain slow, and evolved chimes retain attack-speed auras. Paths belong to seats and persist after selling prerequisite towers. The second boss lets you select a chained evolution; wave 11 exercises it.

Ordinary cards have common, uncommon, rare and epic tiers. Generic options include range, shared lives, immediate gold and wave income. Repeatable kill-income cards are removed: only one very rare legendary card grants **+1% of base kill bounty**. Fractional bonuses accumulate until they earn a whole coin. The Bounty banner item adds income only to kills credited to its equipped tower. Universal items give range or wave income. Full ability and income rules are in the [feature specification](project-planning/run-progression.md).

The [2026-12-28 balance pass](project-planning/balance-tuning.md) reduces base damage and damage/speed cards, increases health more sharply after bosses, and prevents competitive wave 16 from becoming weaker than wave 15. Use `npm run balance:sample -- --output balance-sample.json` for twelve isolated seeded comparisons, or `npm run workbench` for interactive tuning. These are preliminary values; full-run balance still needs playtesting.

Inspect an own tower to purchase individual levels, independently of seat-wide cards and evolutions. Upgrade prices grow by 1.6x: a Watchtower costs 10, 16, 26 and 41 gold for its first four purchases. Attack towers gain damage; Dew bells gain slow/range and Wind chimes gain aura strength/range. Levels stop at 20. Selling refunds 75% of build cost plus paid upgrade spending, rounded down. Build buttons show the minimum build level and its stats; card comparisons retain level-1 values before items and auras. The small upgrade button below each tower button raises that type's minimum by one level and shows the current total cost. It upgrades every owned tower below that minimum at the sum of individual upgrade costs, preserving higher-level towers. Future builds pay the base price plus all levels up to that minimum. Inspection still offers individual upgrades. The neighbouring **Walls →** button converts all your currently built Walls into that tower type in place, at its current minimum level. The total price is full construction cost minus each Wall's normal sale refund. Existing damage is preserved. You can then build new Walls at the regular Wall price and convert that next batch to a different type.

No reward or paid level improves tower health or repairs towers: complete blockades are severely punished. Movement varies by species; the opening Leaflings move 4.5 cells/second. A blocking tower or Wall takes 50 damage every 0.5 seconds per attacking creature. Walls receive no card or item modifiers and have no evolution paths. Protocol is now version 19; restart the server and refresh older clients. Map editing, remote hosting, and Discord delivery remain separate milestones.

For solo balance experiments, run `npm run workbench` and open the printed loopback address (normally http://127.0.0.1:2569). Load a seeded opening, boss or late-run setup, inspect/upgrade/build defenses, pause or run at up to 4x speed, compare wave/tower/seat results and export diagnostic JSON. Presets use a test budget and fresh progression; they do not represent money or cards earned in an ordinary run. See the [workbench guide](project-planning/balance-workbench.md) for formulas, controls and focused checks.

## Competitive survival

Select **Competitive** under **Game mode**, then **Five Quiet Valleys**. It supports one to five seats, each with a separate 9×15 build area and a spawn and goal aligned with its center column. Nine solid wall columns separate neighboring lanes; attacks and effects also obey lane ownership. The camera looks almost straight along the grid, with a slight angle and elevated 3D view; **Reset view** restores this framing.

Occupied or reserved seats at match start enter the competition; other lanes stay inactive. Each surviving lane receives the same base wave and one boss on boss waves. Leaks and life cards affect only that lane. Eliminated players can watch; another player can take over a surviving vacant lane. The last survivor wins, simultaneous final eliminations have no winner, and solo continues until elimination. After wave 15, increasingly strong waves continue rather than ending the run. Details and current limitations are in the [competitive guide](project-planning/competitive-mode.md).

## Village Wars

Select **Village Wars** under **Game mode**, then create a camp on **Five Quiet Villages** with one through five seats. Build defenses before the host starts. Play then runs continuously: there are no automatic waves or Start wave button. Only occupied/reserved starting seats enter the ring; empty slots stay inactive. Solo sends loop back to your own lane.

For multiplayer, choose at least two seats, share the invitation, and have each player take a lane **before** the host starts. The start button says **Start solo** while only one lane is claimed. Empty starting lanes show **Inactive this match** afterward; a newcomer can take over a released participating lane, but adding another competitor requires a new camp or a rematch.

Each player starts with **40 gold** and **10 income**, paid every **15 seconds**. Use the send tray to buy creatures aimed at the next surviving neighbour. Leaflings cost **5 gold** and add **1 income**; the next ordinary sends cost 10/15/20/25 and add 2/3/4/5. Three more expensive bosses share a cooldown that halves after each successful boss send: **60, 30, 15 seconds**, and so on down to **1 second**. Sends and towers spend the same gold; rejecting a send never charges or increases income. Defending final hits still earn kill gold.

In multiplayer, each escape transfers one life from the defender to the original living sender; a send returning to its owner has no net life cost. Solo escapes still cost one life. Creatures relay onward with their remaining health and original sender; eliminated senders cannot steal lives. Eliminated players lose all their towers, and the ring skips their lane. The last starting competitor survives to win; solo lasts until elimination. Each monster type earns **one card draft per monster level after 20 of your sends of that type are killed anywhere**, and the first death of each boss species sent at each monster level also earns boss spoils. Rewards queue, each displayed choice has **30 seconds**, and missed choices are random. Rerolls preserve that deadline. Existing wave-income cards and equipped items instead boost each income payment; kill-bounty items still apply to their equipped tower's kills.

Upgrade monsters in the send tray to raise your future sends to the next monster level. The first upgrade costs **1000 gold**, four times the current highest send price, and grants no income itself. Each level doubles base health, multiplies send price and income by 1.5 (rounded up), improves speed and existing traits within caps, and resets boss cooldown progression. Higher upgrades cost four times the newly scaled highest send price. Already-sent creatures retain their level and stats, including through relays.

The HUD shows monster level, upgrade price, target, payout countdown, income, current-level card quotas, boss cooldown and pending rewards. Each send button shows its type's progress out of 20 kills or Card earned. Reconnect/takeover preserve those values. See [Village Wars rules, values and initial defaults](project-planning/village-wars.md). Prices and strengths are preliminary. The wave balance workbench currently excludes this mode; `npm run test:village` runs its focused deterministic/permissions/replication checks.

## Create test map assets

Export spreadsheet tile rows into `maps/rawMaps/*.txt`, then run `npm run maps:convert` to generate validated JSON in `maps/`. See the [tile format and converter instructions](maps/rawMaps/README.md). Fork in the Road is registered for play with six build zones, six spawns and one goal. Further converted maps need an explicit catalog entry before appearing in selection. A visual map editor is still planned.

## Build and checks

Deployment preparation is documented in [deploy/README.md](deploy/README.md), with Docker/Podman-compatible packaging, validated production configuration, HTTPS/WSS proxy guidance, a [hosting proposal](deploy/hosting-options.md) and a repeatable `npm run load:six` loopback probe. Nothing is published. Native build/server/recovery checks pass; container execution still needs an installed engine. Camps live in memory and end on restart; recovery now explains expired camps and restarts, while temporary network loss retains bounded reconnect attempts.

```powershell
npm run build
npm start
```

This typechecks the full workspace, builds the browser client, and then serves the built application and multiplayer endpoint together at http://localhost:2567. The server runs TypeScript through the pinned `tsx` runtime. `PORT` and `HOST` environment variables override the default 2567/0.0.0.0 binding.

```powershell
npm test
npm run format:check
```

Tests cover map validation, permissions, seat races, reservation expiry, reconnect/takeover, command replay protection, real WebSocket gameplay, leaks/rewards, breach attacks, moving-cell protection, pause/resume, rematch, and complete solo/two-seat matches.

Protocol 12 sends full state on join/recovery and sequenced changes during play. The renderer still receives complete reconstructed snapshots. The same six-client dense checkpoint measured 84.8% less outbound traffic; see the [before/after reports](deploy/README.md). `npm run test:network` focuses on stream reconstruction, missing-base recovery, live reconnect/progression, seat races and six-seat permissions.

Browser density checks are available with `npm run stress:browser`: the actual board runs at 120, 300 and 600 simultaneous creatures, with a map-only reference, and writes frame timing, draw calls, simulation and payload measurements. `npm run test:render` covers the focused geometry/lifecycle/fixture checks. Static terrain and repeated creature parts are now batched, with one render per animation frame. The 600-creature software-rendered checkpoint reduced draw calls from 6328 to 362 and p95 frame interval from 270 to 133.5 ms. See [the performance guide and reports](project-planning/performance.md) for reproduction and limits; these are not physical-GPU capacity promises. Ordinary wave populations are unchanged.

For routine iteration, use **targeted checks** instead of rerunning every test or full real-time match:

```powershell
npm run test:quick
npm run test:network
$env:PLAYWRIGHT_CHANNEL = 'chrome'
npm run test:ui
npm run test:paths
npm run test:walls
```

`test:quick` covers ability, rarity, economy, breach and command rules in a few seconds. `test:ui` builds the current client and runs two short card/item checkpoints. `test:paths` tests a Fire Bell → Cinder Lobber chain with two early bosses in about forty seconds. Target one when iterating; these are alternatives to complete matches, not a checklist to run after every edit. Other changes can target a file or test name: `npx tsx --test --test-name-pattern="breach" packages/simulation/test/combat.test.ts`. Broader regression remains available for releases or changes that justify it.

For manual iteration, build once and launch a repeatable checkpoint:

```powershell
npm run build
npm run scenario -- boss
# Alternatives: cards, paths, breach or monsters
```

Open the printed link, join and take Village glade. These presets place example towers and recreate a seeded card draft, boss reward, two-boss path chain, or complete blockade. They are isolated on http://127.0.0.1:2568 and paused until claimed. Ctrl+C and restart to reset. Reward presets use intentionally strong test attack towers and a long following wave; they are for UI/rules checks, not balance. These are command-recreated checkpoints, not durable game saves or production debug controls. Rebuild after client changes; restarting reloads server/rule changes.

Browser checks use Playwright. With Chrome already installed, PowerShell can run:

```powershell
$env:PLAYWRIGHT_CHANNEL = 'chrome'
npm run test:browser
```

The Fork map's optional diagnostic screenshot requires `$env:CAPTURE_GAME_SCREENSHOTS = '1'`. Its gameplay assertions always run; software-rendered WebGL screenshot capture can stall independently of them.

Alternatively install Playwright's browser once with `npx playwright install chromium`, then omit the channel variable. To check the built application, run `npm run build`, set `$env:TEST_BASE_URL = 'http://localhost:2567'`, and run the same browser checks. Full browser matches run in real time, so allow a few minutes. Test output/screenshots go to ignored `test-results/`.

## Current limits

Matches live in one server's memory and end on restart. Camps support map-defined capacities up to nine active seats and twelve simultaneous connections, including spectators. The largest shipped map currently has six seats. Rooms with no connected seat controller expire after ten minutes, including spectator-only camps. Guest identity has no account recovery across devices. This is a local gameplay MVP; remote deployment and Discord delivery follow the roadmap. Wave tuning, six-seat balance and artwork are preliminary. A known non-blocking build warning concerns the size of the Three.js browser bundle.

