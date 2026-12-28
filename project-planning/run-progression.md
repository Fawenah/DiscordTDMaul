# Run progression, evolution and item storage

Status: implemented; current integration checks are recorded in session-log.md. Balance values and reward rerolls updated 2026-12-28; see balance-tuning.md. Systems owns rules, networking owns authorized commands, client owns presentation, and the overseer integrates contracts and checks.

## Run and reward timing

A run has fifteen waves in three acts: Meadow (1–5), Mosswood (6–10), and Emberfall (11–15), with bosses at 5, 10 and 15. The first two bosses offer items/evolutions, allowing prerequisite chains to be used in the final act. Clearing the final boss and its pack wins without an unusable post-victory draft. Initial preparation is untimed: the seated host starts the match, then any seated player sends wave 1. Later waves start automatically after a shared **10-second intermission**, exactly 200 active 50 ms simulation steps. Choosing a reward never advances or resets this clock.

After an ordinary wave, each active seat receives three upgrade cards and selects one. The offer remains available through the intermission **and the entire following wave**. For example, wave-1 cards expire when wave 2 ends, not when wave 2 starts. At the deadline the server chooses one eligible offered reward randomly, then deals the next wave's offer. Random selection is seeded independently per seat/offer, so reconnecting does not reroll it. A final-wave deadline resolves before the run ends; there is no new unusable final draft. Defeat resolves outstanding offers once before the terminal outcome.

Boss rewards follow the same deadline. A wave ends only after all scheduled walkers and its boss have spawned and been killed or escaped. Killing the boss alone never ends a mixed wave.

Each seat starts with **three free rerolls per run**, shared between ordinary cards and boss rewards. The Reroll button shows remaining uses; Run upgrades also lists the budget. A reroll replaces the three choices using current eligibility, seeded rarity rolls and the same boss guarantees. Choices can repeat, particularly in small eligible pools. It never grants a reward, charges gold, advances the wave, resets the ten-second break or extends the offer deadline. It creates a new offer ID, so clicks on the previous offer reject without spending another use. Hidden/reopened offers and reconnect do not spend rerolls; seat takeover inherits the remainder. Rematch restores three. Spectators and eliminated/inactive competitors cannot reroll.

Every boss draft includes at least one usable item and, when available, at least one eligible tower evolution. This also applies to rerolls and pending-offer refreshes. Building a new tower or historical prerequisite while an item-only boss offer is open immediately inserts an eligible evolution, preserving two existing choices, offer identity and deadline. Selling a tower removes newly unusable choices and retains the evolution guarantee if another evolution remains available. A chosen path, missing prerequisites or lack of a currently built matching tower can legitimately leave no eligible evolution; in that case the draft contains usable items. Ordinary offers do not redraw merely because a new tower type is built.

All-controller absence freezes combat and intermission clocks without catch-up. One absent or unresponsive seat does not pause other players. Offers, earned rewards, storage and paths belong to seats; reconnect and takeover preserve them. Rematch clears all run assets and changes the reward seed.

## Eligible rewards and generic cards

Scoped cards, items and evolutions are offered only when the seat currently has a live compatible tower on the board. Attack-wide bonuses require an attack tower; type-specific rewards require that exact base type. Selling the last matching tower removes that type from future offers. If an open offer becomes unusable after sale or destruction, replace only the newly ineligible choices with eligible alternatives, keeping its identity, deadline and still-eligible choices. New construction affects eligibility for subsequent offers. Other seats' towers never unlock rewards for this seat.

Generic rewards are always available, including to a seat with no towers, and affect future builds or remain in item storage. Four all-role generic cards guarantee three distinct choices without requiring a specific tower roster. Values below are common-tier values:

| Card | Effect | Scope |
| --- | --- | --- |
| Far sight | +0.15 range | All own towers |
| Village heart | +1 shared life immediately | Shared village |
| Supply cache | +5 gold immediately | Seat treasury |
| Harvest ledger | +3 gold per completed wave | Seat income |
| Quick hands | +4% attack speed | Own attack towers; requires an attack tower |
| Stout ammunition | +6% damage | Own attack towers; requires an attack tower |
| Watchful craft | +9% damage | Own Watchtowers |
| Heavy stones | +8% damage | Own Stone lobbers |
| Lingering dew | +5 percentage points of slow | Own Dew bells |
| Steady wind | +3 percentage points of aura | Own Wind chimes |

Ordinary card effects have common/uncommon/rare/epic versions: weights 60/25/12/3, multipliers 1/1.5/2.5/4. Income and lives round to the nearest integer; other bonuses retain fractional values. For example, range is +0.15/+0.225/+0.375/+0.6, shared lives are +1/+2/+3/+4, immediate gold is +5/+8/+13/+20, and wave income is +3/+5/+8/+12. Draft three different base effects, then roll each rarity independently; never fill an offer with duplicate tiers of one effect. Refresh keeps valid choices and their rarity. Common IDs retain their names; other tier IDs use a hyphen suffix. The UI shows rarity labels/colors and exact numeric effects.

Repeatable per-kill cards are removed. A separate **0.1% chance per eligible ordinary draft** can offer the unique Legendary Bounty purse: +1% of base kill bounty for that seat, selectable once per run. It requires a built damaging tower. This is a fixed percentage, not +1 gold per kill, and it does not multiply item payouts or other income bonuses. Small fractions accumulate as centigold until a whole coin can be paid; they are not rounded up per creature. Life, wave income and immediate gold retain three universally usable draft choices even when range is capped.

Cards apply immediately to existing and future matching own towers. Type-specific cards have five ranks shared across all rarities; generic cards remain repeatable within stat caps. Offers exclude capped modifiers. Life cards increase current and maximum shared lives once; resolving a missed life card after defeat cannot revive the match. There are no tower-health or regeneration rewards.

## Boss waves and evolution paths

Boss waves occur at 5, 10 and 15, mixed with themed escorts. The Meadow Warden has 250 base health, speed 2.25, 25% direct-hit armor and a 20-gold bounty. The Moss Elder has 900 base health, speed 2.4, 1% maximum-health regeneration per second and a 35-gold bounty. The Ember Ancient has 2000 base health, speed 2.5, 20% armor, 0.5% regeneration, 50% ordinary-slow resistance and a 50-gold bounty. Team boss health scales by selected players; competitive lanes each receive one base-health boss. Each costs three lives on escape. These are preliminary balance values. Wave 6 exercises the first reward and wave 11 onward the second.

Boss rewards replace the ordinary draft with three random choices drawn from eligible items and evolutions. Include at least one item and an eligible evolution when available. With no eligible evolutions, use eligible items. Three universal items keep the pool usable even without towers.

Each base tower has two branches. Selecting one locks that seat to it for the rest of the run: neither branch is offered again for that type. Evolution applies to existing and future own towers of that type, including item-bearing towers, without changing price. Cards, items and evolution coexist. Other seats choose independently.

| Tower | Path A | Path B |
| --- | --- | --- |
| Watchtower | Rapid Fire Tower: three-shot bursts, 0.1 seconds apart; requires historical own Wind Chime build | Ember Watchtower: 4 damage/second burn for 3 seconds; requires Fire Bell |
| Stone lobber | Cinder Lobber: impacts leave 5 damage/second patches for 3 seconds; requires Fire Bell | Frost Lobber: splash applies 35% slow for 2 seconds; requires Ice Bell |
| Dew bell | Ice Bell: retains slow, each second has 25% chance to freeze for 0.5 seconds with 3-second recovery | Fire Bell: retains slow and deals 6 damage/second in range |
| Wind chime | Bounty Chime: retains speed aura, nearby own attack towers gain 1% base kill bounty per live own tower (20% cap) | War Chime: retains speed aura, adds strongest 20% own attack-tower damage aura (5x damage cap retained) |

Prerequisites are seat-owned. Selected prerequisite paths and the history of tower types built survive sale, disconnect and takeover; they clear on rematch. The target base tower must still exist to receive its evolution offer. Building another player's prerequisite does not unlock it. The collapsible Evolution paths panel shows requirements, availability, selections and mutually exclusive locks. It is an inspection view; rewards are still chosen from boss offers.

Damage-over-time and ground fire retain their originating seat/tower attribution. A delayed kill pays once. Lingering damage can finish after the source is sold, but a sold/destroyed source cannot contribute equipped-item or positional-aura income. Ice cannot permanently freeze enemies; chance and recovery use deterministic simulation state, and pauses freeze all timers. Overlapping copies of the same continuous effect use the strongest source, with bounded ground-patch lifetimes/counts. Active burn, chill, freeze and ground fire are rendered and summarized in the interface.

## Items, storage and transfers

| Item | Effect | Compatible target |
| --- | --- | --- |
| Wide lens | +0.75 range | Any own tower |
| Bounty banner | +1 gold only on kills credited to this equipped tower | Own attack tower |
| Harvest charm | +5 gold per completed wave while equipped | Any own tower |
| Wayfarer compass | +0.4 range and +2 gold per completed wave | Any own tower |
| Sunstone | +50% damage | Own attack tower |
| Clockwork seed | +35% attack speed | Own attack tower |

Item reward buttons put items in seat storage. Click a visible stored item, then click a compatible own tower with an empty slot on the board. Escape, Cancel, or changing build/sell mode cancels selection; invalid targets retain selection without consuming anything. Coordinate controls provide a keyboard equivalent. No dropdown lists tower coordinates. Stored items do not auto-equip when a tower is built. The authoritative optional direct-target command remains supported for compatibility; the browser always uses storage followed by explicit equipment.

Each item occurrence has a unique instance ID. Storage and equipped state are mutually exclusive. A tower has one item slot. There is no detach, replacement or direct tower-to-tower transfer command. To move an equipped item, **sell its tower**, returning that exact item instance to storage, then equip it to another compatible own tower. Destruction loses the equipped item. Selling refunds only the tower's normal value. Cards and evolution remain on the seat.

Foreign targets, occupied slots, incompatible types and stale item IDs are rejected without consuming anything. Replayed commands never grant or equip twice. Stored items remain usable after the seat sells all compatible towers and can be equipped after a compatible rebuild. Rematch clears storage and equipped items.

## Base towers, economy and modifier rules

All four upgradeable base types and Walls use square 1x1 footprints and destructible health. Starting gold is 80. Costs/refunds are Watchtower 20/15, Stone lobber 35/26, Dew bell 25/18, Wind chime 30/22, Wall 5/3. Base health is 100. Watchtower deals 7 damage every 0.65 seconds at range 3.2; Stone lobber deals 10 every 1.4 seconds at range 3.5 with radius-1.25 splash capped at eight targets; Dew bell slows by 25% within 2.5 cells; Wind chime gives +10% attack rate to nearby own attack towers within 2.5 cells. Walls only block movement: no range, attacks, card modifiers, item slots or evolution. They count as live owned buildings for Bounty Chime's building count, but cannot receive its aura. They breach as quickly as other 100-health towers.

Walker kills pay 2 gold immediately to the final-hit tower's seat. Bounty banner adds +1 only for its equipped tower's kills. The Legendary card and strongest eligible own Bounty Chime add percentages of base bounty, with centigold carry; their percentages add rather than compound. Each current own live tower contributes 1% to Bounty Chime income, capped at 20%. Selling reduces that count immediately; repeated build/sell does not permanently grow it. Other seats never receive the effect. Completing a wave pays every active seat 20 bonus gold plus its wave-income cards and equipped wave-income items. Stored/destroyed items grant nothing. Bosses carry their own bounties. Leaks and nonlethal damage pay nothing. A defeat does not pay a completion bonus. Earned gold and fractional carry survive seat takeover.

Complete blockades must be costly. Each attacking creature deals 50 tower damage every 0.5 seconds; an unmodified 100-health tower dies within one second of contact. No card, item or evolution improves tower durability or repairs it.

Derived stats are recomputed from base stats, seat card ranks, chosen path, equipped item and strongest eligible own-seat aura. Percentage bonuses add within each stat. Production caps: damage 5x base, attack-rate bonus +300%, range 8 cells, slow 50%, aura strength 100%, splash radius 3 cells and eight splash victims. Attack intervals never fall below 50 ms; fractional readiness survives rate changes. Duplicate auras/slows use the strongest source. Removing sources removes effects immediately. Auras never transfer seat modifiers to foreign towers; slowing a shared enemy naturally helps the team. Tower buttons show seat-wide build stats before instance items and nearby auras; inspect a built tower for those effects.

## Authoritative state and checks

Protocol 9 adds Wall to the tower roster; snapshots include the selected camp map, per-seat card ranks keyed by tier, chosen paths, build history, live offers with expiresAfterWave, stored item instances, last manual/random reward, shared intermission ticks, run seed, tower item instance/path, derived aura stats, enemy status timers and ground effects. Overhead hourglass/flame/snowflake icons reflect simultaneous active statuses, including continuous fire areas. The healthRegen snapshot field remains zero for compatibility; no regeneration rule runs. Matches remain in memory; no durable or account progression is implied.

Commands are chooseReward(offerId, choiceId, towerId?), rerollReward(offerId) and equipItem(itemId, towerId), authorized against the current seat controller. Protocol 15 includes each seat's rerollsRemaining alongside its progression. Clients cannot supply stats, definitions, deadlines, seeds, reroll budgets or another seat ID. Offers remain valid during the following wave; end-wave resolution is atomic before new offers. Late, duplicate and former-controller requests cannot grant extra rewards or spend additional rerolls. No-controller pause applies to all active simulation time.

The client separates next-wave countdown from the end-wave reward deadline, keeps cards usable during combat, explains random defaults and storage, labels current/base stats and sources, and supports keyboard selection and item targeting. Spectators inspect but cannot mutate. Map controls stay available during choices.

Use targeted checks for iteration: `npm run test:quick` for abilities/rarity/economy/breach and command authorization, `npm run test:ui` for two short real-browser checkpoints, or `npm run test:paths` for the two-boss elemental chain. `npm run scenario -- cards`, `boss`, `paths` or `breach` recreates local manual checkpoints with example defenses, using ordinary commands on an isolated loopback server. Full real-time matches and broad regression remain available when warranted, rather than running after every change. Exact checks run are in session-log.md.

Next: real-player balance and timing feedback, remote browser playtesting, map creator, then Discord delivery. More enemy abilities, additional tiers, chain-attack items and detailed art should earn scope through playtests.
